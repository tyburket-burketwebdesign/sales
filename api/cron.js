/* Daily cron (12:00 UTC / 8 AM ET): email sequences, recurring commissions, no-show chasing,
 * daily owner report, Monday weekly summaries, and monthly commission statements on the 1st. */
const C = require('./_lib/core.js');
const sql = C.sql;

module.exports = async function handler(req, res) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers['authorization'] || '';
    if (auth !== 'Bearer ' + process.env.CRON_SECRET) return res.status(401).json({ ok: false, error: 'unauthorized' });
  }
  const out = { seqSent: 0, recurring: 0, noshow: 0, report: false, weekly: false, statements: 0, errors: [] };
  const mailTo = process.env.MAIL_TO || process.env.OWNER_EMAIL;
  try {
    await C.ensureSchema();

    /* ---- 1. advance due email sequences ---- */
    const due = await sql`SELECT s.*, u.name AS rep_name FROM seqs s JOIN users u ON u.email = s.rep
                          WHERE s.status='active' AND s.next_at <= now() AND s.step < 3 LIMIT 40`;
    for (const s of due) {
      try {
        const nextStep = s.step + 1;
        const t = C.seqTemplates(s, s.rep_name)[nextStep - 1];
        if (!t) { await sql`UPDATE seqs SET status='done' WHERE id=${s.id}`; continue; }
        await C.sendProspectMail(s.to_email, t.subject, t.html);
        await sql`INSERT INTO emails_log (seq_id, phone, to_email, rep, step, subject) VALUES (${s.id}, ${s.phone}, ${s.to_email}, ${s.rep}, ${nextStep}, ${t.subject})`;
        if (nextStep >= 3) await sql`UPDATE seqs SET step=3, status='done' WHERE id=${s.id}`;
        else await sql`UPDATE seqs SET step=${nextStep}, next_at = now() + make_interval(days => ${C.SEQ_GAPS[nextStep]}::int) WHERE id=${s.id}`;
        out.seqSent++;
      } catch (e) { out.errors.push('seq ' + s.id + ': ' + e.message); }
    }

    /* ---- 2. (retired) recurring accrual replaced by the KPI bonus plan ---- */

    /* ---- 3. no-show chasing: meeting date passed, still marked 'set' ---- */
    const stale = await sql`SELECT * FROM meetings WHERE status='set' AND meet_date IS NOT NULL AND meet_date < CURRENT_DATE AND alerted=false LIMIT 25`;
    for (const m of stale) {
      try {
        await C.sendMail(m.rep, 'Chase this meeting: ' + (m.business || m.phone),
          '<p>The meeting with <b>' + (m.business || m.phone) + '</b> (' + m.phone + ') was scheduled for ' + m.meet_date + ' and is still marked as set.</p>' +
          '<p>If it happened, mark it Showed in the Meetings tab. If they ghosted, call them today and reschedule. No-shows that get a same-week call back still close.</p>');
        await sql`UPDATE meetings SET alerted=true WHERE id=${m.id}`;
        out.noshow++;
      } catch (e) { out.errors.push('meeting ' + m.id + ': ' + e.message); }
    }

    /* ---- 4. daily owner report ---- */
    if (mailTo) {
      try {
        const y = await sql`
          SELECT u.name,
            count(c.*) FILTER (WHERE c.ts::date = CURRENT_DATE - 1)::int AS dials,
            count(c.*) FILTER (WHERE c.ts::date = CURRENT_DATE - 1 AND c.outcome IN ('callback','warm','not_interested','meeting','gatekeeper'))::int AS convos,
            count(c.*) FILTER (WHERE c.ts::date = CURRENT_DATE - 1 AND c.outcome = 'meeting')::int AS meetings
          FROM users u LEFT JOIN calls c ON c.rep = u.email GROUP BY u.name`;
        const em = (await sql`SELECT count(*)::int AS n FROM emails_log WHERE ts::date = CURRENT_DATE - 1`)[0].n;
        const act = (await sql`SELECT count(*)::int AS n FROM seqs WHERE status='active'`)[0].n;
        const pend = (await sql`SELECT count(*)::int AS n FROM deals WHERE status='pending'`)[0].n;
        const owed = (await sql`SELECT COALESCE(sum(amount),0)::numeric AS t FROM ledger WHERE status='earned'`)[0].t;
        if (y.some(r => r.dials > 0) || em > 0 || pend > 0) {
          const rows = y.map(r => '<tr><td style="padding:6px 12px"><b>' + r.name + '</b></td><td style="padding:6px 12px">' + r.dials + ' dials</td><td style="padding:6px 12px">' + r.convos + ' convos</td><td style="padding:6px 12px">' + r.meetings + ' meetings</td></tr>').join('');
          await C.sendMail(mailTo, 'SDR Hub daily report',
            '<h2 style="color:#0e2235">Yesterday at a glance</h2>' +
            '<table style="border-collapse:collapse;font-family:Arial">' + rows + '</table>' +
            '<p>' + em + ' emails sent · ' + act + ' sequences active</p>' +
            (pend ? '<p><b>' + pend + ' deal' + (pend === 1 ? '' : 's') + ' waiting on your approval.</b></p>' : '') +
            '<p>Commissions earned and unpaid: <b>$' + Number(owed).toFixed(2) + '</b></p>');
          out.report = true;
        }
      } catch (e) { out.errors.push('report: ' + e.message); }
    }

    const today = new Date();

    /* ---- 5. Monday weekly summaries (owner trend + SDR self-report) ---- */
    if (today.getUTCDay() === 1) {
      try {
        const wk = await sql`
          SELECT u.email, u.name,
            count(c.*) FILTER (WHERE c.ts > now() - interval '7 days')::int AS dials,
            count(c.*) FILTER (WHERE c.ts > now() - interval '7 days' AND c.outcome IN ('callback','warm','not_interested','meeting','gatekeeper'))::int AS convos,
            count(c.*) FILTER (WHERE c.ts > now() - interval '7 days' AND c.outcome='meeting')::int AS meetings,
            count(c.*) FILTER (WHERE c.ts > now() - interval '14 days' AND c.ts <= now() - interval '7 days')::int AS prev_dials
          FROM users u LEFT JOIN calls c ON c.rep = u.email GROUP BY u.email, u.name`;
        const mrr = (await sql`SELECT COALESCE(sum(monthly),0)::numeric AS m FROM deals WHERE status='approved' AND kind='recurring' AND cancelled_ts IS NULL`)[0].m;
        const wkEm = (await sql`SELECT count(*)::int AS n FROM emails_log WHERE ts > now() - interval '7 days'`)[0].n;
        const rows = wk.map(r => {
          const trend = r.prev_dials ? Math.round((r.dials - r.prev_dials) / r.prev_dials * 100) : 0;
          return '<tr><td style="padding:6px 12px"><b>' + r.name + '</b></td><td style="padding:6px 12px">' + r.dials + ' dials (' + (trend >= 0 ? '+' : '') + trend + '% vs last week)</td><td style="padding:6px 12px">' + r.meetings + ' meetings</td></tr>';
        }).join('');
        if (mailTo) await C.sendMail(mailTo, 'SDR Hub weekly summary',
          '<h2 style="color:#0e2235">The week in review</h2><table style="border-collapse:collapse;font-family:Arial">' + rows + '</table>' +
          '<p>' + wkEm + ' sequence emails sent · Client MRR on the books: <b>$' + Number(mrr).toFixed(0) + '/mo</b></p>');
        for (const r of wk) {
          if (r.email === (process.env.OWNER_EMAIL || '').toLowerCase()) continue;
          if (!r.dials) continue;
          const rate = r.dials ? Math.round(r.convos / r.dials * 100) : 0;
          await C.sendMail(r.email, 'Your week in the hub',
            '<p>Last 7 days: <b>' + r.dials + ' dials</b>, ' + rate + '% connect rate, <b>' + r.meetings + ' meetings booked</b>.</p>' +
            '<p>' + (r.dials >= 250 ? 'That is a full week of real work. Keep the streak.' : 'The target is 50 a day. More dials, more meetings, more commission. This week is unwritten.') + '</p>');
        }
        out.weekly = true;
      } catch (e) { out.errors.push('weekly: ' + e.message); }
    }

    /* ---- 6. monthly commission statements on the 1st ---- */
    if (today.getUTCDate() === 1) {
      try {
        const reps = await sql`SELECT DISTINCT rep FROM ledger`;
        for (const r of reps) {
          const items = await sql`SELECT * FROM ledger WHERE rep=${r.rep} AND ts >= date_trunc('month', now()) - interval '1 month' AND ts < date_trunc('month', now()) ORDER BY ts`;
          if (!items.length) continue;
          const total = items.reduce((s2, l) => s2 + Number(l.amount), 0);
          const paid = items.filter(l => l.status === 'paid').reduce((s2, l) => s2 + Number(l.amount), 0);
          const lines = items.map(l => '<tr><td style="padding:5px 12px">' + l.label + '</td><td style="padding:5px 12px">' + l.type.replace('_', ' ') + '</td><td style="padding:5px 12px">$' + Number(l.amount).toFixed(2) + '</td><td style="padding:5px 12px">' + l.status + '</td></tr>').join('');
          const html = '<h2 style="color:#0e2235">Commission statement</h2>' +
            '<table style="border-collapse:collapse;font-family:Arial;border:1px solid #e3e9f0">' + lines + '</table>' +
            '<p>Total: <b>$' + total.toFixed(2) + '</b> · Paid so far: $' + paid.toFixed(2) + '</p>';
          await C.sendMail(r.rep, 'Commission statement - ' + new Date(Date.now() - 5 * 86400000).toLocaleString('en-US', { month: 'long', year: 'numeric' }), html);
          if (mailTo && r.rep !== (process.env.OWNER_EMAIL || '').toLowerCase()) await C.sendMail(mailTo, 'Statement sent: ' + r.rep, html);
          out.statements++;
        }
      } catch (e) { out.errors.push('statements: ' + e.message); }
    }

    /* ---- 6b. pull customers and invoices from Wave ---- */
    if (process.env.WAVE_TOKEN) { try { out.wave = await C.waveSync(sql); } catch (e) { out.errors.push('wave: ' + e.message); } }

    /* ---- 7. CRM morning digest for the owner: overdue invoices, tasks due, renewals ---- */
    try {
      const inv = await sql`SELECT i.number, i.amount, c.name, (current_date - i.due) AS days FROM invoices i JOIN clients c ON c.id=i.client_id WHERE i.status='open' AND i.due < current_date ORDER BY i.due`;
      const tks = await sql`SELECT t.title, to_char(t.due,'Mon DD') AS d, COALESCE(c.name,'') AS client, t.assignee FROM tasks t LEFT JOIN clients c ON c.id=t.client_id WHERE t.status='open' AND t.due <= current_date ORDER BY t.due LIMIT 30`;
      const ren = await sql`SELECT name, mrr, to_char(COALESCE(renewal_date, start_date + make_interval(months => GREATEST(term_months,1))),'Mon DD') AS d FROM clients
        WHERE status IN ('active','onboarding') AND COALESCE(renewal_date, start_date + make_interval(months => GREATEST(term_months,1))) BETWEEN current_date AND current_date + 14`;
      if (mailTo && (inv.length || tks.length || ren.length)) {
        const li = a => '<ul>' + a.join('') + '</ul>';
        const html = '<h2 style="color:#0e2235;font-family:Arial">CRM today</h2>' +
          (inv.length ? '<h3>Overdue invoices</h3>' + li(inv.map(r => '<li><b>' + r.name + '</b> ' + (r.number ? '#' + r.number + ' ' : '') + '$' + Number(r.amount) + ', ' + r.days + ' days late</li>')) : '') +
          (tks.length ? '<h3>Tasks due or late</h3>' + li(tks.map(r => '<li>' + r.title + (r.client ? ' (' + r.client + ')' : '') + ', due ' + r.d + '</li>')) : '') +
          (ren.length ? '<h3>Renewals in the next 2 weeks</h3>' + li(ren.map(r => '<li><b>' + r.name + '</b> $' + Number(r.mrr) + '/mo, renews ' + r.d + '</li>')) : '') +
          '<p>Open the CRM to work these.</p>';
        await C.sendMail(mailTo, 'CRM today: ' + [inv.length && inv.length + ' overdue', tks.length && tks.length + ' tasks', ren.length && ren.length + ' renewals'].filter(Boolean).join(', '), html);
        out.crm = true;
      }
    } catch (e) { out.errors.push('crm: ' + e.message); }
  } catch (e) { out.errors.push(e.message); }
  res.status(200).json({ ok: true, data: out });
};
