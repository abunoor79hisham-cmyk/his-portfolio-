import { put, head } from '@vercel/blob';

const PATH = 'visitors/count.json';

export default async function handler(req, res) {
  try {
    let count = 0;
    try {
      const meta = await head(PATH);
      const r = await fetch(meta.url + '?t=' + Date.now());
      const data = await r.json();
      count = Number(data.count) || 0;
    } catch (e) { /* first visit: no counter file yet */ }

    const peek = req.query && req.query.peek === '1';
    if (!peek) {
      count += 1;
      await put(PATH, JSON.stringify({ count }), {
        access: 'public',
        addRandomSuffix: false,
        allowOverwrite: true,
        contentType: 'application/json',
        cacheControlMaxAge: 0,
      });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).json({ count });
  } catch (e) {
    return res.status(200).json({ count: null, error: String(e && e.message || e) });
  }
}
