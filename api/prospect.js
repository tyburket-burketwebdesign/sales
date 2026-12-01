/* Daily paid-listing prospector (Vercel cron). Builds a fresh list for every active rep. */
const P = require('./_lib/prospect.js');
module.exports = async function handler(req, res) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers['authorization'] || '';
    if (auth !== 'Bearer ' + process.env.CRON_SECRET) return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  try { return res.status(200).json({ ok: true, data: await P.runAll() }); }
  catch (e) { return res.status(200).json({ ok: false, error: e.message }); }
};
