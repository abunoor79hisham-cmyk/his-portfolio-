import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'fs';

const PAGE = 'https://muse.ai/s/lmwq-lrsmy-l-bw-ysm-oxi6xoxjq8nqse/2sX5Q8cZfkvy9Rdrt9V49hzaXxMxVxcG-HO2__7tB3c';
const SLUGPART = 'lmwq-lrsmy-l-bw-ysm-oxi6xoxjq8nqse';
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36', 'Accept-Language': 'en-US,en;q=0.9' };

const manifest = JSON.parse(readFileSync('works-manifest.json', 'utf8'));
mkdirSync('dist/works', { recursive: true });

let cookie = '';
let pageHtml = '';
let finalUrl = PAGE;
try {
  const r = await fetch(PAGE, { headers: { ...UA, Accept: 'text/html' }, redirect: 'follow' });
  const setCookies = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  cookie = setCookies.map(c => c.split(';')[0]).join('; ');
  finalUrl = r.url;
  pageHtml = await r.text();
  console.log('page status', r.status, 'cookies', setCookies.length, 'final', finalUrl, 'htmlLen', pageHtml.length, 'type', r.headers.get('content-type'));
} catch (e) { console.log('page fetch error', e.message); }

const headers = { ...UA, ...(cookie ? { Cookie: cookie } : {}), Referer: PAGE };

function snippets(text, label) {
  for (const kw of ['blobs', 'actions/', 'getpage', '/api/', 'invoke']) {
    let idx = 0, shown = 0;
    while (shown < 3) {
      const i = text.indexOf(kw, idx);
      if (i < 0) break;
      const s = text.slice(Math.max(0, i - 90), i + 130).replace(/\s+/g, ' ');
      console.log('SNIP', label, kw, JSON.stringify(s));
      idx = i + kw.length; shown++;
    }
  }
}
snippets(pageHtml, 'html');

// Extract and inspect JS/CSS asset URLs from the page.
const assetUrls = [...pageHtml.matchAll(/(?:src|href)="([^"]+)"/g)].map(m => m[1]);
console.log('assets', JSON.stringify(assetUrls.slice(0, 30)));
for (const a of assetUrls.filter(u => /\.m?js(\?|$)/.test(u)).slice(0, 6)) {
  try {
    const u = new URL(a, finalUrl).href;
    const r = await fetch(u, { headers });
    const t = await r.text();
    console.log('asset', u, r.status, r.headers.get('content-type'), t.length);
    snippets(t, 'js');
  } catch (e) { console.log('asset error', a, e.message); }
}

async function tryDownload(url) {
  const r = await fetch(url, { headers: { ...headers, Accept: 'image/*,*/*' }, redirect: 'follow' });
  const buf = Buffer.from(await r.arrayBuffer());
  const isJpeg = buf.length > 5000 && buf[0] === 0xff && buf[1] === 0xd8;
  return { status: r.status, type: r.headers.get('content-type'), buf, isJpeg, final: r.url, head: buf.slice(0, 120).toString('utf8').replace(/\s+/g, ' ') };
}

// 1) Try action endpoints; a getpage response may carry fresh/signed work URLs.
const actionCandidates = [
  PAGE + '/actions/getpage',
  'https://muse.ai/s/' + SLUGPART + '/actions/getpage',
  PAGE + '/api/actions/getpage',
  'https://muse.ai/s/' + SLUGPART + '/api/actions/getpage',
  PAGE + '/actions',
  'https://muse.ai/s/' + SLUGPART + '/actions',
];
let discovered = new Map(); // work id -> absolute url
for (const url of actionCandidates) {
  for (const body of ['{}', '{"args":{}}', '{"action":"getpage","args":{}}']) {
    try {
      const r = await fetch(url, { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Accept: 'application/json' }, body, redirect: 'follow' });
      const t = await r.text();
      console.log('action', url, body, '->', r.status, r.headers.get('content-type'), t.length, JSON.stringify(t.slice(0, 200)));
      if (r.ok && t.includes('blobs')) {
        const data = JSON.parse(t);
        const works = data.works || (data.data && data.data.works) || (data.result && data.result.works) || [];
        for (const w of works) if (w.url) discovered.set(w.id, new URL(w.url, finalUrl.endsWith('/') ? finalUrl : finalUrl + '/').href);
        if (discovered.size) console.log('discovered work urls', discovered.size, [...discovered.values()][0]);
      }
      if (discovered.size) break;
    } catch (e) { console.log('action error', url, e.message); }
  }
  if (discovered.size) break;
}

// 2) Probe blob bases (encoded id and decoded path variants).
const first = manifest[0];
const decoded = Buffer.from(first.blob, 'base64url').toString('utf8');
const bases = [
  'https://muse.ai/s/' + SLUGPART + '/blobs/',
  PAGE + '/blobs/',
  'https://muse.ai/s/' + SLUGPART + '/api/blobs/',
  PAGE + '/api/blobs/',
];
let urlFor = null;
if (discovered.size) {
  const t = await tryDownload(discovered.get(first.id) || [...discovered.values()][0]);
  console.log('probe discovered ->', t.status, t.type, t.buf.length, 'jpeg', t.isJpeg, t.final);
  if (t.isJpeg) { urlFor = w => discovered.get(w.id); writeFileSync(`dist/works/${first.id}.jpg`, t.buf); }
}
if (!urlFor) {
  for (const b of bases) {
    for (const suffix of [first.blob, decoded]) {
      try {
        const t = await tryDownload(b + suffix);
        console.log('probe', b + suffix, '->', t.status, t.type, t.buf.length, 'jpeg', t.isJpeg, 'final', t.final, t.isJpeg ? '' : JSON.stringify(t.head));
        if (t.isJpeg) {
          const useDecoded = suffix === decoded;
          urlFor = w => b + (useDecoded ? Buffer.from(w.blob, 'base64url').toString('utf8') : w.blob);
          writeFileSync(`dist/works/${first.id}.jpg`, t.buf);
          break;
        }
      } catch (e) { console.log('probe error', b, e.message); }
    }
    if (urlFor) break;
  }
}
if (!urlFor) { console.error('FATAL: no artwork URL pattern worked (see SNIP/action/probe lines above)'); process.exit(1); }

let ok = 1, total = 0; const failed = [];
for (const w of manifest.slice(1)) {
  let done = false;
  for (let attempt = 0; attempt < 3 && !done; attempt++) {
    try {
      const t = await tryDownload(urlFor(w));
      if (t.isJpeg) { writeFileSync(`dist/works/${w.id}.jpg`, t.buf); total += t.buf.length; ok++; done = true; }
      else console.log('bad', w.id, t.status, t.type, t.buf.length);
    } catch (e) { console.log('err', w.id, e.message); }
  }
  if (!done) failed.push(w.id);
}
console.log(`downloaded ${ok}/${manifest.length} artworks, ${total} bytes, failed: ${failed.join(',') || 'none'}`);
if (failed.length) process.exit(1);

copyFileSync('index.html', 'dist/index.html');
console.log('build complete');
