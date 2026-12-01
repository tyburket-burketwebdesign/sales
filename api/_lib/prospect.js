/* Paid-listing prospecting: finds businesses that already pay for leads (HomeAdvisor, Angi, Thumbtack,
 * Google Local Services Ads, Google Ads), matches each to its Google Maps listing, checks the website,
 * and drops a fresh list into the rep's Custom Lists. Searches run through SerpApi (SERPAPI_KEY). */
const C = require('./core.js');
const sql = C.sql;

const TOWNS = {
  FLS: ['Fort Myers', 'Cape Coral', 'Naples', 'Punta Gorda', 'Port Charlotte', 'North Port', 'Venice', 'Sarasota', 'Bonita Springs', 'Estero', 'Lehigh Acres', 'Englewood', 'Marco Island', 'Fort Myers Beach', 'Nokomis', 'Arcadia', 'Miami', 'Fort Lauderdale', 'Boca Raton', 'West Palm Beach', 'Homestead', 'Hollywood'],
  FLN: ['Jacksonville', 'St. Augustine', 'Orange Park', 'Gainesville', 'Ocala', 'Tallahassee', 'Daytona Beach', 'Palm Coast', 'Fernandina Beach', 'Jacksonville Beach', 'Lake City', 'Ormond Beach', 'DeLand', 'Panama City', 'Pensacola', 'Fort Walton Beach', 'Destin', 'Middleburg'],
  FL: ['Tampa', 'Orlando', 'Fort Myers', 'Jacksonville', 'Sarasota', 'Lakeland', 'Clearwater', 'Daytona Beach', 'Naples', 'Ocala'],
  PA: ['Altoona', 'State College', 'Johnstown', 'Hollidaysburg', 'Bedford', 'Huntingdon', 'Lewistown', 'Indiana', 'Somerset', 'Tyrone']
};
const STATE = { FLS: 'FL', FLN: 'FL', FL: 'FL', PA: 'PA' };
const INDUSTRIES = ['roofing', 'plumbing', 'HVAC', 'electrician', 'pavers', 'pool service', 'screen enclosure', 'pressure washing', 'landscaping',
  'pest control', 'painting', 'fencing', 'flooring', 'remodeling', 'concrete', 'tree service', 'garage door', 'gutters'];
const LABEL = { HomeAdvisor: 'On HomeAdvisor (rated profile)', Angi: 'On Angi', Thumbtack: 'On Thumbtack', LSA: 'Google Guaranteed (Local Services Ads)', GoogleAds: 'Running Google Ads' };

async function serp(params) {
  const key = process.env.SERPAPI_KEY;
  if (!key) throw new Error('SERPAPI_KEY is not set.');
  const u = 'https://serpapi.com/search.json?' + new URLSearchParams(Object.assign({ api_key: key, gl: 'us', hl: 'en' }, params)).toString();
  const r = await fetch(u); const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('SerpApi: ' + (j.error || r.status));
  return j;
}
async function serpAccount() {
  const key = process.env.SERPAPI_KEY; if (!key) return null;
  const r = await fetch('https://serpapi.com/account.json?api_key=' + encodeURIComponent(key)); return r.ok ? r.json() : null;
}
const unslug = s => decodeURIComponent(String(s || '')).replace(/-reviews?$/i, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
const cleanTitle = t => String(t || '').split(/\s[|–—-]\s|\s\|\s/)[0].replace(/\b(reviews?|homeadvisor|angi|thumbtack)\b.*$/i, '').trim();
const generic = n => !n || n.length < 3 || /^(top|best|the \d|\d+ best|find|hire|compare|local|near me)/i.test(n);

function fromOrganic(platform, res, town) {
  const out = [];
  for (const o of res.organic_results || []) {
    const link = String(o.link || ''); let name = '', where = town, m;
    if (platform === 'HomeAdvisor' && (m = link.match(/homeadvisor\.com\/rated\.([^.\/?#]+)\.\d+/i))) name = cleanTitle(o.title) || m[1].replace(/([a-z])([A-Z])/g, '$1 $2');
    else if (platform === 'Angi' && (m = link.match(/angi\.com\/companylist\/us\/([a-z]{2})\/([^\/]+)\/([^\/?#]+?)-?\d*\.htm/i))) { name = unslug(m[3]); where = unslug(m[2]); }
    else if (platform === 'Thumbtack' && (m = link.match(/thumbtack\.com\/([a-z]{2})\/([^\/]+)\/[^\/]+\/([^\/?#]+)\/service/i))) { name = unslug(m[3]); where = unslug(m[2]); }
    if (!generic(name)) out.push({ name, town: where, platform, url: link });
  }
  return out;
}
function fromGoogle(res, town) {
  const out = [];
  const lsa = (res.local_ads && (res.local_ads.ads || res.local_ads.places)) || [];
  lsa.forEach(a => { const n = cleanTitle(a.title); if (!generic(n)) out.push({ name: n, town, platform: 'LSA', phone: a.phone || '' }); });
  (res.ads || []).forEach(a => { const n = cleanTitle(a.title); if (!generic(n)) out.push({ name: n, town, platform: 'GoogleAds', domain: C.domainOf(a.link || a.displayed_link || '') }); });
  return out;
}
const toks = s => String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/)
  .filter(w => w.length > 1 && !['llc', 'inc', 'co', 'the', 'and', 'of', 'company', 'corp', 'services', 'service', 'pro', 'pros'].includes(w));

const geoCache = {};
async function resolve(c, st) {
  const where = c.town + ' ' + st;
  if (!geoCache[where]) geoCache[where] = C.geocodeCity(where).catch(() => null);
  const loc = await geoCache[where];
  let res = [];
  try { res = loc ? await C.placesBiased(c.name + ' ' + c.town, loc.lat, loc.lng, 50000) : await C.placesSearch(c.name + ' ' + where); } catch (e) { c._err = e.message; return null; }
  c._top = res.slice(0, 3).map(b => b.name + ' / ' + (b.phone || 'no phone'));
  const want = toks(c.name); let best = null, score = 0;
  for (const b of res.slice(0, 6)) {
    const have = new Set(toks(b.name));
    let s = want.length ? want.filter(w => have.has(w) || have.has(w.replace(/s$/, ''))).length / want.length : 0;
    if (want.join('') && want.join('') === toks(b.name).join('')) s = 1;           /* "tajroofing" vs "TAJ Roofing" */
    if (!new RegExp('\\b' + st + '\\b|' + (st === 'FL' ? 'Florida' : 'Pennsylvania'), 'i').test(String(b.addr || ''))) continue;   /* wrong state */
    if (c.domain && C.domainOf(b.website) === c.domain) s = 1;
    if (c.phone && C.normPhone(b.phone) === C.normPhone(c.phone)) s = 1;
    if (s > score && C.normPhone(b.phone) && b.status !== 'CLOSED_PERMANENTLY') { best = b; score = s; }
  }
  if (!best || score < 0.6) return null;
  return { name: best.name, phone: C.normPhone(best.phone), website: best.website || '', rating: best.rating, reviews: best.reviews, addr: best.addr, maps: best.maps, town: c.town };
}

async function runForRep(rep, opts) {
  opts = opts || {};
  const terr = C.territoryFor(rep), st = STATE[terr] || 'FL', towns = TOWNS[terr] || TOWNS.FL;
  const rk = 'prospect_rot_' + rep.email;
  let rot = { i: 0, t: 0 }; try { rot = JSON.parse(((await sql`SELECT v FROM kv WHERE k=${rk}`)[0] || {}).v || '{"i":0,"t":0}'); } catch (e) {}
  const industry = opts.industry || INDUSTRIES[rot.i % INDUSTRIES.length];
  const nTowns = Math.max(1, Math.min(6, Number(opts.towns) || 3));
  const pick = Array.from({ length: nTowns }, (_, k) => towns[(rot.t + k) % towns.length]);
  /* 4 searches per town: HomeAdvisor, Angi, Thumbtack, and the plain Google results (Local Services Ads + Sponsored) */
  const jobs = [];
  pick.forEach(town => {
    jobs.push(serp({ engine: 'google', q: 'site:homeadvisor.com/rated "' + industry + '" "' + town + ', ' + st + '"', num: 20 }).then(r => fromOrganic('HomeAdvisor', r, town)).catch(e => ({ err: e.message })));
    jobs.push(serp({ engine: 'google', q: 'site:angi.com/companylist ' + industry + ' "' + town + '"', num: 20 }).then(r => fromOrganic('Angi', r, town)).catch(e => ({ err: e.message })));
    jobs.push(serp({ engine: 'google', q: 'site:thumbtack.com ' + industry + ' "' + town + ', ' + st + '"', num: 20 }).then(r => fromOrganic('Thumbtack', r, town)).catch(e => ({ err: e.message })));
    jobs.push(serp({ engine: 'google', q: industry + ' contractor ' + town + ' ' + st, location: town + ', ' + (st === 'FL' ? 'Florida' : 'Pennsylvania') + ', United States' }).then(r => fromGoogle(r, town)).catch(e => ({ err: e.message })));
  });
  const results = await Promise.all(jobs);
  const errors = results.filter(r => r && r.err).map(r => r.err);
  const cands = []; const seenName = {};
  results.forEach(r => { if (Array.isArray(r)) r.forEach(c => { const k = toks(c.name).join(' ') + '|' + c.town; if (seenName[k]) { seenName[k].platforms.add(c.platform); return; } c.platforms = new Set([c.platform]); seenName[k] = c; cands.push(c); }); });
  /* match to Google Maps, 10 at a time */
  const matched = [];
  await sql`INSERT INTO kv (k, v) VALUES (${'prospect_cands_' + rep.email}, ${JSON.stringify(cands.slice(0, 40).map(c => ({ name: c.name, town: c.town, platforms: Array.from(c.platforms), phone: c.phone || '', domain: c.domain || '' })))}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  for (let i = 0; i < cands.length && i < 60; i += 10) {
    const got = await Promise.all(cands.slice(i, i + 10).map(c => resolve(c, st).then(m => m && Object.assign(m, { platforms: Array.from(c.platforms) }))));
    got.forEach(m => m && matched.push(m));
  }
  /* drop anyone already worked, on DNC, a client, marked not-on-platform, or already in this rep's lists */
  const phones = [...new Set(matched.map(m => m.phone))]; const skip = {};
  if (phones.length) {
    (await sql`SELECT DISTINCT phone FROM calls WHERE phone = ANY(${phones})`).forEach(r => skip[r.phone] = 1);
    (await sql`SELECT phone FROM dnc WHERE phone = ANY(${phones})`).forEach(r => skip[r.phone] = 1);
    (await sql`SELECT phone FROM clients WHERE phone = ANY(${phones})`).forEach(r => skip[r.phone] = 1);
    (await sql`SELECT phone FROM lp_check WHERE none AND phone = ANY(${phones})`).forEach(r => skip[r.phone] = 1);
  }
  let lists = []; try { lists = JSON.parse(((await sql`SELECT v FROM kv WHERE k=${'lists_' + rep.email}`)[0] || {}).v || '[]'); } catch (e) {}
  lists.forEach(l => (l.list || []).forEach(b => skip[b.phone] = 1));
  const uniq = {}; const fresh = matched.filter(m => !skip[m.phone] && !uniq[m.phone] && (uniq[m.phone] = 1));
  const checked = await C.verifyLeads(fresh, industry);
  const list = checked.map(b => ({ name: b.name, phone: b.phone, town: b.town, addr: b.addr || '', industry, website: b.website || '', rating: b.rating || 0, reviews: b.reviews == null ? -1 : b.reviews,
    why: b.platforms.map(p => LABEL[p] || p).join(' + ') + (b.vcheck === 'phone' ? ' · ✓ phone verified on their site' : b.vcheck === 'name' ? ' · ✓ name verified' : ''), platforms: b.platforms, vcheck: b.vcheck }));
  for (const b of list) {
    const plats = b.platforms.filter(p => ['HomeAdvisor', 'Angi', 'Thumbtack'].includes(p)).join(',');
    if (plats) await sql`INSERT INTO lp_check (phone, platforms, none, rep, ts) VALUES (${b.phone}, ${plats}, false, 'prospector', now()) ON CONFLICT (phone) DO UPDATE SET platforms=${plats}, none=false`;
  }
  if (list.length) {
    const title = 'Paid-lead buyers · ' + industry.replace(/^\w/, x => x.toUpperCase()) + ' · ' + pick[0] + ' area · ' + new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/New_York' });
    lists.unshift({ id: C.uid(), title, region: terr, by: 'Prospector', ts: new Date().toISOString(), list });
    await sql`INSERT INTO kv (k, v) VALUES (${'lists_' + rep.email}, ${JSON.stringify(lists.slice(0, 20))}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  }
  if (!opts.industry) await sql`INSERT INTO kv (k, v) VALUES (${rk}, ${JSON.stringify({ i: rot.i + 1, t: rot.t + nTowns })}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  return { rep: rep.email, territory: terr, industry, towns: pick, searches: jobs.length, found: cands.length, matched: matched.length, added: list.length, errors: errors.slice(0, 3) };
}

async function runAll(opts) {
  await C.ensureSchema();
  let cfg = {}; try { cfg = JSON.parse(((await sql`SELECT v FROM kv WHERE k='settings'`)[0] || {}).v || '{}').prospect || {}; } catch (e) {}
  if (cfg.enabled === false && !(opts && opts.force)) return { skipped: 'turned off in Settings' };
  const reps = (await sql`SELECT email, name, role, COALESCE(territory,'') AS territory FROM users WHERE COALESCE(active,1)=1 AND role <> 'owner'`)
    .filter(u => !(cfg.skip || []).includes(u.email));
  /* stay inside the SerpApi plan: each rep run costs 4 searches per town */
  const per = 4 * (cfg.towns || 3);
  const acct = await serpAccount().catch(() => null);
  const left = acct ? Number(acct.plan_searches_left != null ? acct.plan_searches_left : acct.total_searches_left) || 0 : 9999;
  const canRun = reps.slice(0, Math.max(0, Math.floor(left / per)));
  const runs = await Promise.all(canRun.map(r => runForRep(r, { towns: cfg.towns || 3 }).catch(e => ({ rep: r.email, error: e.message }))));
  reps.slice(canRun.length).forEach(r => runs.push({ rep: r.email, error: 'skipped: only ' + left + ' SerpApi searches left this month' }));
  const out = { at: new Date().toISOString(), runs };
  await sql`INSERT INTO kv (k, v) VALUES ('prospect_last', ${JSON.stringify(out)}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  return out;
}

async function debugResolve(email, n) {
  const cands = JSON.parse(((await sql`SELECT v FROM kv WHERE k=${'prospect_cands_' + email}`)[0] || {}).v || '[]').slice(0, n || 6);
  const out = [];
  for (const c of cands) { c.platforms = new Set(c.platforms); const m = await resolve(c, 'FL'); out.push({ name: c.name, town: c.town, plats: Array.from(c.platforms), err: c._err, top: c._top, match: m && m.name }); }
  return out;
}
module.exports = { debugResolve, runAll, runForRep, serpAccount, INDUSTRIES, TOWNS };
