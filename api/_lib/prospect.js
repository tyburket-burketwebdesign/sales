/* Paid-listing prospecting: finds businesses that already pay for leads (HomeAdvisor, Angi, Thumbtack,
 * Google Local Services Ads, Google Ads), matches each to its Google Maps listing, checks the website,
 * and drops a fresh list into the rep's Custom Lists. Searches run through SerpApi (SERPAPI_KEY). */
const C = require('./core.js');
const sql = C.sql;

const TOWNS = {
  FLS: ['Fort Myers', 'Cape Coral', 'Naples', 'Punta Gorda', 'Port Charlotte', 'North Port', 'Venice', 'Sarasota', 'Bonita Springs', 'Estero', 'Lehigh Acres', 'Englewood', 'Marco Island', 'Fort Myers Beach', 'Nokomis', 'Arcadia', 'Miami', 'Fort Lauderdale', 'Boca Raton', 'West Palm Beach', 'Homestead', 'Hollywood'],
  FLN: ['Jacksonville', 'St. Augustine', 'Orange Park', 'Gainesville', 'Ocala', 'Tallahassee', 'Daytona Beach', 'Palm Coast', 'Fernandina Beach', 'Jacksonville Beach', 'Lake City', 'Ormond Beach', 'DeLand', 'Panama City', 'Pensacola', 'Fort Walton Beach', 'Destin', 'Middleburg'],
  FL: ['Tampa', 'Orlando', 'Fort Myers', 'Jacksonville', 'Sarasota', 'Lakeland', 'Clearwater', 'Daytona Beach', 'Naples', 'Ocala'],
  PA: ['Altoona', 'State College', 'Johnstown', 'Harrisburg', 'Hollidaysburg', 'Bedford', 'Huntingdon', 'Lewistown', 'Indiana', 'Somerset', 'Greensburg', 'Pittsburgh', 'Carlisle', 'Chambersburg', 'Williamsport', 'Bellefonte', 'Clearfield', 'Tyrone']
};
const STATE = { FLS: 'FL', FLN: 'FL', FL: 'FL', PA: 'PA' };
const INDUSTRIES = ['roofing', 'plumbing', 'air conditioning', 'electrician', 'pavers', 'pool service', 'screen enclosure', 'pressure washing', 'landscaping',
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

/* ================= Daily 25 for Listing Calls ================= */
const OWNER_RX = [
  /(?:owner|founder|co-founder|president|ceo|proprietor|operator)\s*[:,\-–]?\s*(?:is\s+)?([A-Z][a-z]+(?:\s[A-Z]\.?)?\s[A-Z][a-zA-Z'\-]+)/,
  /([A-Z][a-z]+(?:\s[A-Z]\.?)?\s[A-Z][a-zA-Z'\-]+)\s*[,\-–|]\s*(?:the\s)?(?:owner|founder|co-founder|president|ceo|owner\s*&\s*operator)/i,
  /(?:founded|started|owned|operated)\s+(?:in\s+\d{4}\s+)?by\s+([A-Z][a-z]+(?:\s[A-Z]\.?)?\s[A-Z][a-zA-Z'\-]+)/,
  /meet\s+([A-Z][a-z]+(?:\s[A-Z][a-zA-Z'\-]+)?)\s*[,\-–]?\s*(?:the\s)?(?:owner|founder)/i
];
const NOT_NAMES = /^(Our|The|Your|This|Free|Call|Contact|Roofing|Plumbing|Home|About|Read|Learn|Get|Best|Licensed|Local|Family|Florida|Pennsylvania|Google|Angi|Thumbtack|Home Advisor)\b/;
const STOPW = new Set(('our the your resources blog pros pro son sons co team services service roofing roofer roofers construction home homes contact read more family owned local business company group inc llc free estimate estimates call us about meet learn florida pennsylvania quality best expert experts certified licensed insured customer customers plumbing electric hvac pool lawn paver pavers solutions repair repairs restoration exteriors general contractor contractors view all news privacy policy terms').split(' '));
function personName(n) {
  n = String(n || '').trim().replace(/\s+/g, ' ');
  if (!/^[A-Z][a-z]{1,15}(?: [A-Z]\.?)? [A-Z][a-zA-Z'\-]{1,20}$/.test(n)) return '';
  if (n.split(' ').some(w => STOPW.has(w.toLowerCase().replace(/\.$/, '')))) return '';
  return n;
}
function ownerIn(html) {
  if (!html) return '';
  const ld = html.match(/"founder"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]{4,40})"/i) || html.match(/"founder"\s*:\s*"([^"]{4,40})"/i);
  if (ld && personName(ld[1])) return personName(ld[1]);
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
  for (const rx of OWNER_RX) { const re = new RegExp(rx.source, rx.flags.includes('g') ? rx.flags : rx.flags + 'g'); let m; while ((m = re.exec(text))) { const n = personName(m[1]); if (n && !NOT_NAMES.test(n)) return n; } }
  return '';
}
/* first-name patterns ("Hi, I'm Mike, the owner") are good enough for the opener */
const FIRST_RX = [
  /(?:my name is|i'?m|i am)\s+([A-Z][a-z]{2,14})(?:\s+[A-Z][a-zA-Z'\-]+)?[^.]{0,60}?\b(?:owner|founder|own and operate|started)/,
  /\bowner\s*(?:\/\s*operator)?\s*[:,\-–]\s*([A-Z][a-z]{2,14})\b/
];
const FIRST_STOP = /^(Our|The|Your|This|Call|Contact|Home|About|Free|Licensed|Local|Family|Florida|Here|Not|Proud|Owner|Founder)$/;
function firstIn(html) {
  if (!html) return '';
  const text = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ');
  for (const rx of FIRST_RX) { const m = text.match(rx); if (m && !FIRST_STOP.test(m[1]) && !STOPW.has(m[1].toLowerCase())) return m[1]; }
  return '';
}
/* industry fit: business name or their own website talks about the trade */
const IND_KW = { roofing: /roof/i, plumbing: /plumb|drain|water heater|sewer/i, 'air conditioning': /\bac\b|a\/c|air cond|hvac|heating|cooling|air\b/i, electrician: /electric/i,
  pavers: /paver|hardscap|brick|patio/i, 'pool service': /pool/i, 'screen enclosure': /screen|enclosure|lanai|aluminum/i, 'pressure washing': /pressure|power ?wash|soft ?wash|exterior clean|roof clean|\bwash/i,
  landscaping: /landscap|lawn|sod|yard/i, 'pest control': /pest|termite|exterminat|bug/i, painting: /paint/i, fencing: /fenc/i, flooring: /floor|tile|carpet|hardwood/i,
  remodeling: /remodel|renovat|kitchen|bath|construct/i, concrete: /concrete|cement|slab|driveway/i, 'tree service': /tree|arbor|stump/i, 'garage door': /garage/i, gutters: /gutter/i };
function indFit(industry, name, html) {
  const rx = IND_KW[String(industry || '').toLowerCase()]; if (!rx) return true;
  if (rx.test(name || '')) return true;
  if (!html) return null;
  const t = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  const g = new RegExp(rx.source, 'gi'); return (t.match(g) || []).length >= 3;
}
/* Florida Sunbiz: officers / managers of the LLC or corporation (free public record) */
const SB_TITLES = ['OWNER', 'P', 'PRES', 'PRESIDENT', 'CEO', 'MGR', 'MGRM', 'AMBR', 'MBR', 'MANAGER', 'MEMBER', 'D', 'DIRECTOR', 'VP', 'T', 'S', 'AR'];
const sbNorm = s => String(s || '').toUpperCase().replace(/&/g, 'AND').replace(/[^A-Z0-9 ]+/g, '').replace(/\b(THE|LLC|L L C|INC|INCORPORATED|CORP|CORPORATION|CO|COMPANY|PA|LTD)\b/g, '').replace(/\s+/g, '');
const sbText = h => String(h || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ');
function sbPerson(last, first) {
  if (!last || !first || /\b(LLC|INC|CORP|SERVICES|AGENT|COMPANY|GROUP|REGISTERED)\b/i.test(last + ' ' + first)) return '';
  const cap = w => w.toLowerCase().replace(/(^|[\s'\-])([a-z])/g, (m, a, b) => a + b.toUpperCase());
  const f = first.trim().split(/\s+/)[0];
  return personName(cap(f) + ' ' + cap(last.trim())) || '';
}
async function sunbizOwner(bizName) {
  const q = String(bizName || '').replace(/^the\s+/i, '').replace(/[,.]?\s*\b(llc|inc|corp|co)\b\.?/gi, '').replace(/[^A-Za-z0-9 &'\-]/g, ' ').replace(/\s+/g, ' ').trim();
  if (q.length < 4) return null;
  const list = await C.fetchQuick('https://search.sunbiz.org/Inquiry/CorporationSearch/SearchResults?inquiryType=EntityName&searchTerm=' + encodeURIComponent(q), 6000);
  if (!list) return null;
  const want = sbNorm(q); let hit = null;
  const re = /<a href="([^"]*SearchResultDetail[^"]*)"[^>]*>([^<]+)<\/a>[\s\S]*?<td[^>]*>[^<]*<\/td>\s*<td[^>]*>([^<]*)<\/td>/gi; let m;
  while ((m = re.exec(list))) {
    const nm = sbNorm(m[2].replace(/&amp;/g, '&').replace(/&#39;/g, "'")), active = /active/i.test(m[3]) && !/inact/i.test(m[3]);
    if (nm === want || (want.length >= 10 && nm.startsWith(want))) { if (active) { hit = m[1]; break; } if (!hit) hit = m[1]; }
  }
  if (!hit) return null;
  const url = (hit.startsWith('http') ? '' : 'https://search.sunbiz.org') + hit.replace(/&amp;/g, '&');
  const t = sbText(await C.fetchQuick(url, 6000)); if (!t) return null;
  const people = []; const pr = /Title\s+([A-Z ,]{1,20}?)\s*\n\s*\n?\s*([A-Z][A-Z'\-]+(?: [A-Z][A-Z'\-]+)?),\s*([A-Z][A-Z'\- ]+)/g; let x;
  while ((x = pr.exec(t))) { const n = sbPerson(x[2], x[3]); if (n) people.push({ n, t: x[1].trim().split(/[ ,]+/)[0] }); }
  people.sort((a, b) => (SB_TITLES.indexOf(a.t) + 99) % 99 - (SB_TITLES.indexOf(b.t) + 99) % 99);
  if (people.length) return { name: people[0].n, src: 'Florida Sunbiz (' + people[0].t + ')' };
  const ag = t.match(/Registered Agent Name\s*&\s*Address\s*\n\s*([A-Z][A-Z'\-]+(?: [A-Z][A-Z'\-]+)?),\s*([A-Z][A-Z'\- ]+)/);
  const an = ag && sbPerson(ag[1], ag[2]);
  return an ? { name: an, src: 'Florida Sunbiz (registered agent)' } : null;
}
/* on demand, one search: "Business" owner on Google (LinkedIn titles, news, about snippets) */
async function googleOwner(b) {
  const j = await serp({ engine: 'google', q: '"' + String(b.name || '').replace(/"/g, '') + '" ' + String(b.town || '').replace(/,.*$/, '') + ' owner', num: 10 });
  const rows = (j.organic_results || []).map(r => (r.title || '') + ' — ' + (r.snippet || ''));
  if (j.knowledge_graph) rows.unshift(JSON.stringify(j.knowledge_graph));
  for (const r of rows) {
    const li = r.match(/^([A-Z][a-z]+(?: [A-Z]\.)? [A-Z][a-zA-Z'\-]+)\s*[-–|]\s*(?:Owner|Founder|President|CEO|Co-Owner|Owner\/Operator)/);
    if (li && personName(li[1])) return { name: personName(li[1]), src: 'Google search' };
    const n = ownerIn(r.replace(/"/g, ' ')); if (n) return { name: n, src: 'Google search' };
  }
  /* second try: the Florida state filing as Google shows it ("Title MGR DOE, JOHN") */
  if (/^FL/.test(b.terr || 'FL')) {
    const q = String(b.name || '').replace(/^the\s+/i, '').replace(/[,.]?\s*\b(llc|inc|corp)\b\.?/gi, '').replace(/"/g, '').trim();
    const k = await serp({ engine: 'google', q: 'site:search.sunbiz.org "' + q + '"', num: 5 }).catch(() => ({}));
    for (const r of (k.organic_results || [])) {
      const t = (r.snippet || '') + ' ' + ((r.rich_snippet && JSON.stringify(r.rich_snippet)) || '');
      const m = t.match(/Title\s+(MGR|AMBR|MBR|P|PRES|CEO|President|Manager|Member)\s+([A-Z][A-Z'\-]+),\s*([A-Z][A-Z'\-]+)/);
      if (m) { const n = sbPerson(m[2], m[3]); if (n) return { name: n, src: 'Florida Sunbiz filing (' + m[1] + ')' }; }
      const ag = t.match(/Registered Agent Name\s*&(?:amp;)?\s*Address\s+([A-Z][A-Z'\-]+),\s*([A-Z][A-Z'\-]+)/);
      if (ag) { const n = sbPerson(ag[1], ag[2]); if (n) return { name: n, src: 'Florida Sunbiz filing (registered agent)' }; }
    }
  }
  return null;
}
async function findOwner(b, slugName) {
  const by = String(slugName || '').match(/\bby\s+([a-z]+(?:\s[a-z]+){0,2})$/i);
  if (by) return { name: by[1].replace(/\b\w/g, x => x.toUpperCase()), src: 'listing profile' };
  if (!b.website) return null;
  const base = (/^https?:/.test(b.website) ? b.website : 'https://' + b.website).replace(/\/+$/, '');
  const home = await C.fetchQuick(base, 3500);
  let n = ownerIn(home); if (n) return { name: n, src: 'website' };
  const about = (String(home || '').match(/href=["']([^"']*(?:about|team|our-story|meet)[^"']*)["']/i) || [])[1];
  const url = about ? (/^https?:/.test(about) ? about : base + (about.startsWith('/') ? '' : '/') + about) : base + '/about';
  n = ownerIn(await C.fetchQuick(url, 3500)); if (n) return { name: n, src: 'website' };
  return null;
}

async function listingCfg(email) {
  let all = {}; try { all = JSON.parse(((await sql`SELECT v FROM kv WHERE k='listing_cfg'`)[0] || {}).v || '{}'); } catch (e) {}
  return Object.assign({ count: 25, enabled: true, territory: '' }, all[email] || {});
}
async function runDaily(rep, opts) {
  opts = opts || {};
  const t0 = Date.now(), budget = 46000;
  const cfg = await listingCfg(rep.email);
  if (cfg.territory && !opts.keepTerritory) rep = Object.assign({}, rep, { territory: cfg.territory });
  const todayKey = new Date().toLocaleString('en-CA', { timeZone: 'America/New_York' }).slice(0, 10);
  let prev = null;
  if (opts.more) { try { prev = JSON.parse(((await sql`SELECT v FROM kv WHERE k=${'listing_daily_' + rep.email}`)[0] || {}).v || 'null'); } catch (e) {} if (!prev || prev.date !== todayKey) prev = null; }
  if (prev && prev.territory) rep = Object.assign({}, rep, { territory: prev.territory });
  const terr = C.territoryFor(rep), st = STATE[terr] || 'FL', towns = TOWNS[terr] || TOWNS.FL;
  const rk = 'daily_rot_' + rep.email;
  let rot = { i: Math.floor(Math.random() * INDUSTRIES.length), t: 0 }; try { const v = (await sql`SELECT v FROM kv WHERE k=${rk}`)[0]; if (v) rot = JSON.parse(v.v); } catch (e) {}
  const industry = prev ? prev.industry : (opts.industry || INDUSTRIES[rot.i % INDUSTRIES.length]);
  const target = Math.max(5, Math.min(60, Number(opts.target || (prev && prev.target) || cfg.count) || 25)); const used = []; const cands = []; const seen = {}; let searches = 0; const errors = [];
  /* skip list: anyone already called, DNC, clients, marked not-on-platform, or handed out in the last 30 days */
  const skip = {};
  (await sql`SELECT DISTINCT phone FROM dnc`).forEach(r => skip[r.phone] = 1);
  (await sql`SELECT phone FROM clients WHERE phone <> ''`).forEach(r => skip[r.phone] = 1);
  (await sql`SELECT phone FROM lp_check WHERE none`).forEach(r => skip[r.phone] = 1);
  try { JSON.parse(((await sql`SELECT v FROM kv WHERE k='daily_given'`)[0] || {}).v || '[]').forEach(p => skip[p] = 1); } catch (e) {}
  const out = prev ? prev.list.slice() : [];
  if (prev) prev.list.forEach(b => skip[b.phone] = 1);
  let ti = prev && prev.ti != null ? prev.ti : rot.t; const used0 = prev ? (prev.towns || []).slice() : [];
  while (out.length < target + 7 && used0.length + used.length < towns.length && Date.now() - t0 < budget - 12000) {
    const batch = [towns[ti % towns.length], towns[(ti + 1) % towns.length], towns[(ti + 2) % towns.length]]; ti += 3; used.push(...batch);
    const jobs = [];
    batch.forEach(town => {
      jobs.push(serp({ engine: 'google', q: 'site:homeadvisor.com/rated "' + industry + '" "' + town + ', ' + st + '"', num: 20 }).then(r => fromOrganic('HomeAdvisor', r, town)).catch(e => ({ err: e.message })));
      jobs.push(serp({ engine: 'google', q: 'site:angi.com/companylist ' + industry + ' "' + town + '"', num: 20 }).then(r => fromOrganic('Angi', r, town)).catch(e => ({ err: e.message })));
      jobs.push(serp({ engine: 'google', q: 'site:thumbtack.com ' + industry + ' "' + town + ', ' + st + '"', num: 20 }).then(r => fromOrganic('Thumbtack', r, town)).catch(e => ({ err: e.message })));
    });
    searches += jobs.length;
    const res = await Promise.all(jobs);
    const fresh = [];
    res.forEach(r => { if (r && r.err) errors.push(r.err); if (Array.isArray(r)) r.forEach(c => {
      const k = toks(c.name).join(' ') + '|' + String(c.town).toLowerCase();
      if (seen[k]) { seen[k].platforms.add(c.platform); seen[k].urls[c.platform] = seen[k].urls[c.platform] || c.url; return; }
      c.platforms = new Set([c.platform]); c.urls = { [c.platform]: c.url }; seen[k] = c; cands.push(c); fresh.push(c); }); });
    for (let i = 0; i < fresh.length && out.length < target + 7 && Date.now() - t0 < budget - 4000; i += 20) {
      const got = await Promise.all(fresh.slice(i, i + 20).map(c => resolve(c, st).then(m => m && Object.assign(m, { platforms: Array.from(c.platforms), urls: c.urls, slug: c.name }))));
      got.forEach(m => { if (m && !skip[m.phone] && !out.some(x => x.phone === m.phone)) out.push(m); });
    }
  }
  /* never re-serve numbers already called */
  if (out.length) {
    const called = {}; (await sql`SELECT DISTINCT phone FROM calls WHERE phone = ANY(${out.map(o => o.phone)})`).forEach(r => called[r.phone] = 1);
    for (let i = out.length - 1; i >= 0; i--) if (called[out[i].phone]) out.splice(i, 1);
  }
  const final = out.slice(0, target + 7);
  final.forEach(b => { if (b.slug === undefined) return; const by = String(b.slug || '').match(/\bby\s+([a-z]+(?:\s[a-z]+){1,2})$/i); const n = by && personName(by[1].replace(/\b\w/g, x => x.toUpperCase()).split(' ').slice(0, 2).join(' ')); if (n) { b.owner = n; b.ownerSrc = 'listing profile'; } });
  const list = final.map(b => b.src === 'listing' ? b : ({ name: b.name, phone: b.phone, town: b.town, addr: b.addr || '', website: b.website || '', rating: b.rating || 0, reviews: b.reviews == null ? -1 : b.reviews, maps: b.maps || '',
    industry, src: 'listing', platform: b.platforms[0], platforms: b.platforms, profiles: b.urls, owner: b.owner || '', ownerSrc: b.ownerSrc || '', contact: b.owner || '',
    vcheck: b.vcheck || '', vnote: b.vnote || '', status: '', note: '' }));
  const today = new Date().toLocaleString('en-CA', { timeZone: 'America/New_York' }).slice(0, 10);
  const rec = { date: today, at: prev ? prev.at : new Date().toISOString(), industry, towns: used0.concat(used), territory: terr, searches: searches + (prev ? prev.searches || 0 : 0), list, enriched: false, target, ti };
  await sql`INSERT INTO kv (k, v) VALUES (${'listing_daily_' + rep.email}, ${JSON.stringify(rec)}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  for (const b of list) {
    const plats = b.platforms.filter(p => ['HomeAdvisor', 'Angi', 'Thumbtack'].includes(p)).join(',');
    if (plats) await sql`INSERT INTO lp_check (phone, platforms, none, rep, ts) VALUES (${b.phone}, ${plats}, false, 'prospector', now()) ON CONFLICT (phone) DO UPDATE SET platforms=${plats}, none=false`;
  }
  try {
    const given = JSON.parse(((await sql`SELECT v FROM kv WHERE k='daily_given'`)[0] || {}).v || '[]');
    const nx = list.map(b => b.phone).concat(given).slice(0, 3000);
    await sql`INSERT INTO kv (k, v) VALUES ('daily_given', ${JSON.stringify(nx)}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  } catch (e) {}
  if (!opts.industry) await sql`INSERT INTO kv (k, v) VALUES (${rk}, ${JSON.stringify({ i: prev ? rot.i : rot.i + 1, t: ti })}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  return { rep: rep.email, industry, towns: used, searches, found: cands.length, count: list.length, target, short: list.length < target, owners: list.filter(b => b.owner).length, ms: Date.now() - t0, errors: errors.slice(0, 2) };
}
async function lowCheck() {
  const a = await serpAccount().catch(() => null); if (!a) return null;
  const left = Number(a.plan_searches_left != null ? a.plan_searches_left : a.total_searches_left) || 0, per = Number(a.searches_per_month) || 0;
  await sql`INSERT INTO kv (k, v) VALUES ('serp_usage', ${JSON.stringify({ left, per, plan: a.plan_name, at: new Date().toISOString() })}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  const warned = ((await sql`SELECT v FROM kv WHERE k='serp_warned'`)[0] || {}).v;
  const month = new Date().toISOString().slice(0, 7);
  if (left <= Math.max(50, per * 0.2) && warned !== month) {
    const to = process.env.MAIL_TO || process.env.OWNER_EMAIL;
    if (to) await C.sendMail(to, 'Prospector: ' + left + ' SerpApi searches left this month', '<p>The daily Listing Calls lists have used most of the SerpApi plan (' + (per - left) + ' of ' + per + ').</p><p>Upgrade at serpapi.com to keep 25 fresh leads a day coming for every rep.</p>').catch(() => {});
    await sql`INSERT INTO kv (k, v) VALUES ('serp_warned', ${month}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  }
  return { left, per };
}
async function dailyReps() {
  const rows = await sql`SELECT email, name, role, COALESCE(territory,'') AS territory FROM users WHERE COALESCE(active,1)=1 AND pass <> '' ORDER BY role DESC`;
  const out = []; for (const r of rows) { if ((await listingCfg(r.email)).enabled) out.push(r); } return out;
}
/* second pass (own 60s window): confirm each business on its website, find the owner, trim to 25 */
async function enrichDaily(email, opts) {
  const k = 'listing_daily_' + email;
  const rec = JSON.parse(((await sql`SELECT v FROM kv WHERE k=${k}`)[0] || {}).v || 'null');
  if (!rec) return rec;
  rec.list.forEach(b => { if (b.owner && !personName(b.owner)) { b.owner = ''; b.ownerSrc = ''; b.contact = ''; } });
  if (rec.enriched && !(opts && opts.force)) { await sql`INSERT INTO kv (k, v) VALUES (${k}, ${JSON.stringify(rec)}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`; return rec; }
  const digits = x => String(x || '').replace(/\D/g, '');
  /* Sunbiz blocks server requests (Cloudflare), so state records are checked on demand through Google instead */
  const FL = false;
  const done = await Promise.all(rec.list.map(async b => {
    let home = '';
    const owner = async (pages) => {
      if (b.owner) return;
      for (const [h, src] of pages) { const n = ownerIn(h); if (n) { b.owner = n; b.ownerSrc = src; b.contact = n; return; } }
      for (const [h, src] of pages) { const n = firstIn(h); if (n) { b.owner = n; b.ownerSrc = src; b.contact = n; b.ownerFirst = true; break; } }
      /* a full name from the state record beats a first name from the site */
      if ((!b.owner || b.ownerFirst) && FL) { const s2 = await sunbizOwner(b.name).catch(() => null); if (s2 && (!b.owner || s2.name.split(' ')[0] === b.owner)) { b.owner = s2.name; b.ownerSrc = s2.src; b.contact = s2.name; b.ownerFirst = false; } }
    };
    if (!b.website) { Object.assign(b, { vcheck: 'nosite', vnote: 'No website: confirm the name when they answer' }); await owner([]); b.fit = indFit(rec.industry, b.name, ''); return b; }
    const base = (/^https?:/.test(b.website) ? b.website : 'https://' + b.website).replace(/\/+$/, '');
    home = await C.fetchQuick(base, 5000);
    if (!home) { Object.assign(b, { vcheck: 'unreachable', vnote: 'Website did not load: confirm the name on the call' }); await owner([]); b.fit = indFit(rec.industry, b.name, ''); return b; }
    const ph = digits(b.phone).slice(-10), page = digits(home);
    const nameHit = toks(b.name).filter(w => w.length > 3).some(w => home.toLowerCase().indexOf(w) > -1);
    if (ph && page.indexOf(ph) > -1) Object.assign(b, { vcheck: 'phone', vnote: 'Phone number confirmed on their own website' });
    else if (nameHit) Object.assign(b, { vcheck: 'name', vnote: 'Business name confirmed on their website' });
    else return null;
    b.fit = indFit(rec.industry, b.name, home);
    const pages = [[home, 'website']];
    if (!b.owner && !ownerIn(home)) {
      const links = []; const lr = /href=["']([^"'#]*(?:about|team|our-story|meet|owner|who-we-are|contact)[^"'#]*)["']/gi; let lm;
      while ((lm = lr.exec(home)) && links.length < 3) { const u = /^https?:/.test(lm[1]) ? lm[1] : base + (lm[1].startsWith('/') ? '' : '/') + lm[1]; if (links.indexOf(u) < 0 && u.indexOf(base.replace(/^https?:\/\/(www\.)?/, '')) > -1) links.push(u); }
      if (!links.length) links.push(base + '/about');
      (await Promise.all(links.map(u => C.fetchQuick(u, 4500)))).forEach(h => pages.push([h, 'website about page']));
    }
    await owner(pages);
    return b;
  }));
  const rank = { phone: 0, name: 1, nosite: 2, unreachable: 3 };
  /* on-trade first, then owner name, then how well we verified the number */
  rec.list = done.filter(Boolean).sort((a, b) => (a.fit === false ? 1 : 0) - (b.fit === false ? 1 : 0) || (b.owner ? 1 : 0) - (a.owner ? 1 : 0) || rank[a.vcheck] - rank[b.vcheck]).slice(0, rec.target || 25);
  rec.enriched = true;
  await sql`INSERT INTO kv (k, v) VALUES (${k}, ${JSON.stringify(rec)}) ON CONFLICT (k) DO UPDATE SET v = EXCLUDED.v`;
  return rec;
}
module.exports.enrichDaily = enrichDaily;
module.exports.listingCfg = listingCfg;
module.exports.sunbizOwner = sunbizOwner;
module.exports.googleOwner = googleOwner;
module.exports.ownerIn = ownerIn;
module.exports.firstIn = firstIn;
module.exports.runDaily = runDaily;
module.exports.lowCheck = lowCheck;
module.exports.dailyReps = dailyReps;
