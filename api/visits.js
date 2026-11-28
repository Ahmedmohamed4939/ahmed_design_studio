// Visits: public counter + password-protected stats (Vercel serverless + Upstash Redis REST)
// Env: ADMIN_PASSWORD, UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN
//   (or the Vercel KV names KV_REST_API_URL / KV_REST_API_TOKEN)
const URL_BASE = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;

function cairoDay(offsetDays) {
  const d = new Date();
  if (offsetDays) d.setUTCDate(d.getUTCDate() + offsetDays);
  try {
    return d.toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' });
  } catch (e) {
    return d.toISOString().slice(0, 10);
  }
}

async function pipe(cmds) {
  const r = await fetch(URL_BASE + '/pipeline', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmds)
  });
  if (!r.ok) throw new Error('redis ' + r.status);
  const j = await r.json();
  return j.map(function (x) { return x && x.result; });
}

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};

  const configured = !!(URL_BASE && TOKEN);

  // ---- stats (admin, password required) ----
  if (body.stats) {
    const pass = process.env.ADMIN_PASSWORD;
    if (!pass) return res.status(500).json({ error: 'server not configured' });
    if (body.password !== pass) return res.status(401).json({ error: 'wrong password' });
    if (!configured) return res.status(200).json({ ok: false, configured: false });

    const days = [];
    for (let i = 6; i >= 0; i--) days.push(cairoDay(-i));
    const today = days[days.length - 1];
    try {
      const cmds = [['GET', 'v:total'], ['GET', 'v:day:' + today]];
      days.forEach(function (d) { cmds.push(['GET', 'v:day:' + d]); });
      cmds.push(['PFCOUNT', 'v:uniq:' + today]);
      cmds.push(['PFCOUNT', 'v:uniq:all']);
      cmds.push(['PFCOUNT'].concat(days.map(function (d) { return 'v:uniq:' + d; })));

      const r = await pipe(cmds);
      const total = Number(r[0] || 0);
      const todayViews = Number(r[1] || 0);
      const weekViews = days.reduce(function (acc, d, i) { return acc + Number(r[2 + i] || 0); }, 0);
      return res.status(200).json({
        ok: true, configured: true,
        total: total, today: todayViews, week: weekViews,
        uniqToday: Number(r[9] || 0),
        uniqAll: Number(r[10] || 0),
        uniqWeek: Number(r[11] || 0),
        days: days.map(function (d, i) { return { day: d, views: Number(r[2 + i] || 0) }; })
      });
    } catch (e) {
      return res.status(200).json({ ok: false, error: String((e && e.message) || e) });
    }
  }

  // ---- public hit ----
  if (!configured) return res.status(200).json({ ok: false, configured: false });
  const id = String(body.id || '').slice(0, 40) || 'anon';
  const day = cairoDay(0);
  try {
    await pipe([
      ['INCR', 'v:total'],
      ['INCR', 'v:day:' + day],
      ['PFADD', 'v:uniq:' + day, id],
      ['PFADD', 'v:uniq:all', id],
      ['EXPIRE', 'v:day:' + day, 60 * 60 * 24 * 400],
      ['EXPIRE', 'v:uniq:' + day, 60 * 60 * 24 * 400]
    ]);
    return res.status(200).json({ ok: true });
  } catch (e) {
    return res.status(200).json({ ok: false, error: String((e && e.message) || e) });
  }
};
