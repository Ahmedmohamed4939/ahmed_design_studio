// Upload an image to GitHub images/ (Vercel serverless)
// Env: same as api/save.js. Body: {password, filename, data} where data = base64 (no prefix)
module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.REPO;
  const pass = process.env.ADMIN_PASSWORD;
  if (!token || !repo || !pass) return res.status(500).json({ error: 'server not configured' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { return res.status(400).json({ error: 'bad json' }); } }
  if (!body || body.password !== pass) return res.status(401).json({ error: 'wrong password' });

  let name = String(body.filename || '').toLowerCase().replace(/[^a-z0-9.\-_]/g, '-');
  if (!/\.(jpe?g|png|webp|gif|avif)$/.test(name)) return res.status(400).json({ error: 'bad file type' });
  const data = body.data;
  if (!data || typeof data !== 'string') return res.status(400).json({ error: 'missing data' });
  if (data.length > 14 * 1024 * 1024) return res.status(413).json({ error: 'image too large (max ~10MB)' });

  const file = 'images/up-' + Date.now() + '-' + name;
  try {
    const api = 'https://api.github.com/repos/' + repo + '/contents/' + file;
    const h = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const put = await fetch(api, {
      method: 'PUT', headers: h,
      body: JSON.stringify({ message: 'admin: upload image ' + name, content: data })
    });
    if (!put.ok) {
      const t = await put.text();
      return res.status(502).json({ error: 'github write failed ' + put.status, detail: t.slice(0, 300) });
    }
    return res.json({ ok: true, file: file });
  } catch (e) {
    return res.status(500).json({ error: String(e && e.message || e) });
  }
};
