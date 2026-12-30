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
    const base = (process.env.APP_BASE || 'https://crm.burketwebdesign.com').replace(/\/$/, '');
    const kick = (q) => Promise.race([fetch(base + '/api/prospect?' + q, { headers: auth ? { authorization: auth } : {} }).catch(() => null), new Promise(r => setTimeout(r, 1500))]);
    if (req.query && req.query.rep) {
      const rep = (await PR.dailyReps()).find(r => r.email === String(req.query.rep).toLowerCase());
      if (!rep) return res.status(200).json({ ok: false, error: 'no such rep' });
      const stage = String(req.query.stage || 'build'), n = Number(req.query.n || 0), q = 'rep=' + encodeURIComponent(rep.email);
      let have = null; try { have = JSON.parse(((await C.sql`SELECT v FROM kv WHERE k=${'listing_daily_' + rep.email}`)[0] || {}).v || 'null'); } catch (e) {}
      const fresh = have && have.date === today;
      if (stage === 'enrich' || req.query.enrich) { const r = fresh ? await PR.enrichDaily(rep.email) : null; return res.status(200).json({ ok: true, data: { rep: rep.email, count: r && r.list.length } }); }
      let r;
      if (stage === 'more' && fresh) r = await PR.runDaily(rep, { more: true, keepTerritory: true, territory: have.territory });
      else if (fresh) r = { rep: rep.email, skipped: 'already built', short: have.list.length < (have.target || 25) && !have.enriched };
      else r = await PR.runDaily(rep);
      /* chain: top up while short (twice max), then enrich */
      if (r.short && n < 2 && r.searches !== 0) await kick(q + '&stage=more&n=' + (n + 1));
      else await kick(q + '&stage=enrich');
      return res.status(200).json({ ok: true, data: r });
    }
    const reps = await PR.dailyReps();
    const runs = await Promise.all(reps.map(r => fetch(base + '/api/prospect?rep=' + encodeURIComponent(r.email), { headers: auth ? { authorization: auth } : {} })
      .then(x => x.json()).then(j => j.data || j).catch(e => ({ rep: r.email, error: e.message }))));
    const usage = await PR.lowCheck();
    await C.sql`INSERT INTO kv (k, v) VALUES ('prospect_last', ${JSON.stringify({ at: new Date().toISOString(), runs, usage })}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
    return res.status(200).json({ ok: true, data: { runs, usage } });
  } catch (e) { return res.status(200).json({ ok: false, error: e.message }); }
};
