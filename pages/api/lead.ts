import type { APIRoute } from 'astro';

// Receives every website form and forwards it to the Zapier catch hook.
// The hook URL stays on the server (env var ZAPIER_HOOK_URL), so it never shows up in the page source.
export const prerender = false;

const FIELDS = [
  'form_name', 'first_name', 'last_name', 'phone', 'email', 'address', 'city', 'service',
  'project_size', 'timeline', 'message', 'page_url', 'page_title',
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'landing_page', 'referrer',
] as const;

const clean = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export const POST: APIRoute = async ({ request, redirect }) => {
  const contentType = request.headers.get('content-type') ?? '';
  const wantsJson = (request.headers.get('accept') ?? '').includes('application/json') || contentType.includes('application/json');

  let raw: Record<string, unknown> = {};
  try {
    if (contentType.includes('application/json')) raw = await request.json();
    else raw = Object.fromEntries((await request.formData()).entries());
  } catch {
    return reply(400, 'bad_request');
  }

  // Honeypot: real people never fill this hidden field. Pretend it worked.
  if (clean(raw.company_website)) return done();

  const lead: Record<string, unknown> = {};
  for (const f of FIELDS) lead[f] = clean(raw[f]);
  lead.form_name ||= 'estimate_form';
  lead.full_name = [lead.first_name, lead.last_name].filter(Boolean).join(' ');
  lead.photo_urls = Array.isArray(raw.photo_urls)
    ? raw.photo_urls.filter((u): u is string => typeof u === 'string' && /^https:\/\/[a-z0-9.-]+\.blob\.vercel-storage\.com\//i.test(u)).slice(0, 5)
    : [];
  lead.photo_count = (lead.photo_urls as string[]).length;
  lead.photos = (lead.photo_urls as string[]).join('\n'); // easy to drop into an email body in Zapier
  lead.submitted_at = new Date().toISOString();
  lead.submitted_at_local = new Date().toLocaleString('en-US', { timeZone: 'America/New_York' });

  if (!lead.first_name || (!lead.phone && !lead.email)) return reply(422, 'missing_fields');

  const hook = process.env.ZAPIER_HOOK_URL ?? import.meta.env.ZAPIER_HOOK_URL;
  if (!hook) {
    console.error('ZAPIER_HOOK_URL is not set');
    return reply(500, 'not_configured');
  }

  try {
    const res = await fetch(hook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead) });
    if (!res.ok) throw new Error(`Zapier responded ${res.status}`);
  } catch (err) {
    console.error('Lead forward failed', err);
    return reply(502, 'send_failed');
  }

  return done();

  function done() {
    return wantsJson ? json(200, { ok: true }) : redirect('/thank-you/', 303);
  }
  function reply(status: number, error: string) {
    return wantsJson ? json(status, { ok: false, error }) : redirect(`/contact/?error=${error}`, 303);
  }
};

function json(status: number, body: object) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}
