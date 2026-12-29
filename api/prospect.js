/* Daily Listing Calls builder (Vercel cron, weekdays 7 AM ET).
 * Without ?rep= it fans out one call per rep so each gets its own 60-second window. */
const C = require('./_lib/core.js');
const PR = require('./_lib/prospect.js');
module.exports = async function handler(req, res) {
  /* public, numbers only: how many SerpApi searches are left this month (for the usage reminder) */
  if (req.query && req.query.usage) {
    try { const a = await PR.serpAccount(); return res.status(200).json({ ok: true, left: a ? Number(a.plan_searches_left != null ? a.plan_searches_left : a.total_searches_left) : null, per: a ? a.searches_per_month : null, plan: a ? a.plan_name : null }); }
    catch (e) { return res.status(200).json({ ok: false }); }
  }
  const auth = req.headers['authorization'] || '';
  if (process.env.CRON_SECRET && auth !== 'Bearer ' + process.env.CRON_SECRET) return res.status(401).json({ ok: false, error: 'unauthorized' });
  try {
    await C.ensureSchema();
    const today = new Date().toLocaleString('en-CA', { timeZone: 'America/New_York' }).slice(0, 10);
    if (req.query && req.query.rep) {
      const rep = (await PR.dailyReps()).find(r => r.email === String(req.query.rep).toLowerCase());
      if (!rep) return res.status(200).json({ ok: false, error: 'no such rep' });
      const have = ((await C.sql`SELECT v FROM kv WHERE k=${'listing_daily_' + rep.email}`)[0] || {}).v;
      if (have && JSON.parse(have).date === today) return res.status(200).json({ ok: true, data: { rep: rep.email, skipped: 'already built' } });
      if (req.query.enrich) { const r = await PR.enrichDaily(rep.email); return res.status(200).json({ ok: true, data: { rep: rep.email, count: r && r.list.length } }); }
      return res.status(200).json({ ok: true, data: await PR.runDaily(rep) });
    }
    /* always the public domain: preview/deployment URLs sit behind Vercel's login page */
    const base = (process.env.APP_BASE || 'https://crm.burketwebdesign.com').replace(/\/$/, '');
    const reps = await PR.dailyReps();
    const runs = await Promise.all(reps.map(r => fetch(base + '/api/prospect?rep=' + encodeURIComponent(r.email), { headers: auth ? { authorization: auth } : {} })
      .then(x => x.json()).then(j => j.data || j).catch(e => ({ rep: r.email, error: e.message }))));
    await Promise.all(reps.map(r => fetch(base + '/api/prospect?enrich=1&rep=' + encodeURIComponent(r.email), { headers: auth ? { authorization: auth } : {} }).catch(() => null)));
    const usage = await PR.lowCheck();
    await C.sql`INSERT INTO kv (k, v) VALUES ('prospect_last', ${JSON.stringify({ at: new Date().toISOString(), runs, usage })}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
    return res.status(200).json({ ok: true, data: { runs, usage } });
  } catch (e) { return res.status(200).json({ ok: false, error: e.message }); }
};
