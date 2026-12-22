import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'fs';

const PAGE = 'https://muse.ai/s/lmwq-lrsmy-l-bw-ysm-oxi6xoxjq8nqse/2sX5Q8cZfkvy9Rdrt9V49hzaXxMxVxcG-HO2__7tB3c';
const BASES = [
  'https://muse.ai/s/lmwq-lrsmy-l-bw-ysm-oxi6xoxjq8nqse/blobs/',
  'https://muse.ai/s/lmwq-lrsmy-l-bw-ysm-oxi6xoxjq8nqse/2sX5Q8cZfkvy9Rdrt9V49hzaXxMxVxcG-HO2__7tB3c/blobs/',
];
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36' };

const manifest = JSON.parse(readFileSync('works-manifest.json', 'utf8'));
mkdirSync('dist/works', { recursive: true });

// Visit the public page first to collect any cookies it sets.
let cookie = '';
try {
  const r = await fetch(PAGE, { headers: UA, redirect: 'follow' });
  const setCookies = r.headers.getSetCookie ? r.headers.getSetCookie() : [];
  cookie = setCookies.map(c => c.split(';')[0]).join('; ');
  console.log('page status', r.status, 'cookies', setCookies.length, 'final', r.url);
  await r.text();
} catch (e) { console.log('page fetch error', e.message); }

const headers = { ...UA, ...(cookie ? { Cookie: cookie } : {}), Referer: PAGE };

async function tryDownload(base, blob) {
  const r = await fetch(base + blob, { headers, redirect: 'follow' });
  const buf = Buffer.from(await r.arrayBuffer());
  const isJpeg = buf.length > 5000 && buf[0] === 0xff && buf[1] === 0xd8;
  return { status: r.status, type: r.headers.get('content-type'), buf, isJpeg };
}

// Probe bases with the first work.
let base = null;
for (const b of BASES) {
  try {
    const t = await tryDownload(b, manifest[0].blob);
    console.log('probe', b, '->', t.status, t.type, t.buf.length, 'jpeg', t.isJpeg);
    if (t.isJpeg) { base = b; writeFileSync(`dist/works/${manifest[0].id}.jpg`, t.buf); break; }
  } catch (e) { console.log('probe error', b, e.message); }
}
if (!base) { console.error('FATAL: no blob base worked'); process.exit(1); }

let ok = 1, total = 0; const failed = [];
for (const w of manifest.slice(1)) {
  let done = false;
  for (let attempt = 0; attempt < 3 && !done; attempt++) {
    try {
      const t = await tryDownload(base, w.blob);
      if (t.isJpeg) { writeFileSync(`dist/works/${w.id}.jpg`, t.buf); total += t.buf.length; ok++; done = true; }
      else console.log('bad', w.id, t.status, t.type, t.buf.length);
    } catch (e) { console.log('err', w.id, e.message); }
  }
  if (!done) failed.push(w.id);
}
console.log(`downloaded ${ok}/${manifest.length} artworks, ${total} bytes, failed: ${failed.join(',') || 'none'}`);
if (failed.length) process.exit(1);

copyFileSync('index.html', 'dist/index.html'); // logo + favicon are embedded as data URIs
console.log('build complete');
