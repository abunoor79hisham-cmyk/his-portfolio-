// Local-only build: decode works-b64/<id>.b64 into dist/works/<id>.jpg.
// No network access. Node stdlib only.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'fs';

const manifest = JSON.parse(readFileSync('works-manifest.json', 'utf8'));
mkdirSync('dist/works', { recursive: true });

let ok = 0;
const missing = [];
for (const w of manifest) {
  const src = `works-b64/${w.id}.b64`;
  if (!existsSync(src)) { missing.push(w.id); continue; }
  const buf = Buffer.from(readFileSync(src, 'utf8').trim(), 'base64');
  const isJpeg = buf.length > 1000 && buf[0] === 0xff && buf[1] === 0xd8;
  if (!isJpeg) { missing.push(w.id); console.log(`bad jpeg id ${w.id}`); continue; }
  writeFileSync(`dist/works/${w.id}.jpg`, buf);
  ok++;
}
console.log(`decoded ${ok}/${manifest.length} artworks`);
if (missing.length) {
  console.log(`missing ids: ${missing.join(',')}`.slice(0, 69));
  process.exit(1);
}
writeFileSync('dist/silhouette.webp', Buffer.from(readFileSync('silhouette.b64','utf8').trim(),'base64'));
copyFileSync('index.html', 'dist/index.html');
console.log('build complete');
