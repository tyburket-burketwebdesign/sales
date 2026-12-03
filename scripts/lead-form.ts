// Progressive enhancement for every form with [data-lead-form].
// Without JavaScript the form still posts to /api/lead and redirects to /thank-you/.
// With JavaScript: photos upload straight to Vercel Blob, then the lead is sent as JSON.
import { upload } from '@vercel/blob/client';

const MAX_FILES = 5;
const MAX_MB = 10;

// Remember where the visitor came from for the whole visit.
try {
  const params = new URLSearchParams(location.search);
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid']) {
    const v = params.get(key);
    if (v) sessionStorage.setItem(key, v);
  }
  if (!sessionStorage.getItem('landing_page')) sessionStorage.setItem('landing_page', location.pathname);
  if (!sessionStorage.getItem('referrer') && document.referrer) sessionStorage.setItem('referrer', document.referrer);
} catch { /* storage can be blocked; the form still works */ }

function tracking() {
  const out: Record<string, string> = {};
  try {
    for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'landing_page', 'referrer']) {
      const v = sessionStorage.getItem(key);
      if (v) out[key] = v;
    }
  } catch { /* ignore */ }
  return out;
}

function safeName(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/-+/g, '-').slice(-80);
}

for (const form of document.querySelectorAll<HTMLFormElement>('form[data-lead-form]')) {
  const status = form.querySelector<HTMLElement>('[data-status]');
  const button = form.querySelector<HTMLButtonElement>('button[type="submit"]');
  const fileInput = form.querySelector<HTMLInputElement>('input[type="file"][data-upload]');
  const fileList = form.querySelector<HTMLElement>('[data-file-list]');

  const say = (msg: string, isError = false) => {
    if (!status) return;
    status.textContent = msg;
    status.dataset.error = String(isError);
  };

  fileInput?.addEventListener('change', () => {
    const files = Array.from(fileInput.files ?? []);
    if (fileList) fileList.textContent = files.length ? files.map((f) => f.name).join(', ') : '';
    if (files.length > MAX_FILES) say(`Choose up to ${MAX_FILES} photos.`, true);
    else if (files.some((f) => f.size > MAX_MB * 1024 * 1024)) say(`Each photo has to be under ${MAX_MB} MB.`, true);
    else say('');
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!form.reportValidity()) return;

    const files = Array.from(fileInput?.files ?? []);
    if (files.length > MAX_FILES) return say(`Choose up to ${MAX_FILES} photos.`, true);
    if (files.some((f) => f.size > MAX_MB * 1024 * 1024)) return say(`Each photo has to be under ${MAX_MB} MB.`, true);

    const original = button?.textContent ?? '';
    if (button) { button.disabled = true; button.textContent = 'Sending...'; }

    try {
      const photo_urls: string[] = [];
      for (const [i, file] of files.entries()) {
        say(`Uploading photo ${i + 1} of ${files.length}...`);
        const blob = await upload(`estimate-photos/${Date.now()}-${safeName(file.name)}`, file, {
          access: 'public',
          handleUploadUrl: '/api/upload',
        });
        photo_urls.push(blob.url);
      }

      say('Sending your request...');
      const data = Object.fromEntries(new FormData(form).entries());
      const payload = { ...data, photo_urls, page_url: location.href, page_title: document.title, ...tracking() };

      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.ok) throw new Error(json.error || 'send_failed');

      window.location.href = `/thank-you/?form=${encodeURIComponent(String(data.form_name ?? 'estimate'))}`;
    } catch (err) {
      console.error(err);
      say('Your request did not go through. Call or text (407) 907-8308, or try again.', true);
      if (button) { button.disabled = false; button.textContent = original; }
    }
  });
}
