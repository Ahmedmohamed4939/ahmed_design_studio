// Save content.json to GitHub (Vercel serverless)
// Env: GITHUB_TOKEN (fine-grained, Contents: read+write), REPO (user/repo), ADMIN_PASSWORD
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
  if (body.ping) return res.json({ ok: true });

  const content = body.content;
  if (!content || typeof content !== 'object') return res.status(400).json({ error: 'missing content' });

  try {
    const api = 'https://api.github.com/repos/' + repo + '/contents/content.json';
    const h = { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    const cur = await fetch(api, { headers: h });
    let sha;
    if (cur.ok) sha = (await cur.json()).sha;
    else if (cur.status !== 404) return res.status(502).json({ error: 'github read failed ' + cur.status });

    const payload = {
      message: 'admin: update site content',
      content: Buffer.from(JSON.stringify(content, null, 2), 'utf8').toString('base64')
    };
    if (sha) payload.sha = sha;

    const put = await fetch(api, { method: 'PUT', headers: h, body: JSON.stringify(payload) });
    if (!put.ok) {
      const t = await put.text();
      return res.status(502).json({ error: 'github write failed ' + put.status, detail: t.slice(0, 300) });
    }
    return res.json({ ok: true });
  } catch (e) {
    return res.status(500).json({ error: String(e && e.message || e) });
  }
};
