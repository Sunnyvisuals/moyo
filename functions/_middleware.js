/* Runs before every request.
   - Home and /projets: once the admin has saved projects in KV, the static lists (built from the seed)
     are replaced on the fly with the current ones, so the pages stay complete without JavaScript.
   - In the preview of the admin, the pages are made with what is not published yet (_lib/preview.js).
   - Adds a few security headers everywhere, and keeps /admin out of search engines. */
import { fresh, pick } from './_lib/fresh.js';
import { draftOf, preview } from './_lib/preview.js';
import { legalOf } from './_lib/legal.js';

const PAGES = { '/': 'home', '/index.html': 'home', '/projets': 'all', '/projets/': 'all', '/projets.html': 'all', '/confidentialite': 'legal', '/confidentialite.html': 'legal' };

/* What a page may load and who may show it. The pages carry their own scripts and styles; nothing runs from elsewhere.
   The site: its own files, and, in a project, the frames of other services once the visitor asks. The admin: shown by no one. */
const BASE = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; media-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' data: blob:; frame-src 'self' https:; object-src 'none'; base-uri 'self'; form-action 'self'";
const CSP = { site: BASE + "; frame-ancestors 'self'", admin: BASE + "; frame-ancestors 'none'" };

export async function onRequest(ctx) {
  const { request, env, next } = ctx, url = new URL(request.url);
  // https everywhere (a local test server stays as it is)
  if (url.protocol === 'http:' && !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(url.hostname)) { url.protocol = 'https:'; return Response.redirect(url.toString(), 301); }
  if (url.searchParams.has('projet') && PAGES[url.pathname]) return Response.redirect(new URL('/projets/' + encodeURIComponent(url.searchParams.get('projet')), url.origin).toString(), 301); // older addresses
  const draft = await draftOf(request, env, url), drawn = draft && await preview(ctx, url, draft);
  // a page is rebuilt from what is published (fresh, legal): the browser may not keep its copy on the word of the static file, which does not change when one publishes
  const built = request.method === 'GET' && !/\.(?!html$)[a-z0-9]+$/i.test(url.pathname) && !url.pathname.startsWith('/api/');
  let ask = request; if (built && (request.headers.has('If-None-Match') || request.headers.has('If-Modified-Since'))) { const q = new Headers(request.headers); q.delete('If-None-Match'); q.delete('If-Modified-Since'); ask = new Request(request, { headers: q }); }
  let res = drawn || await next(ask);
  // the pictures that come with the site exist in AVIF, three times lighter, for the browsers that read it
  if (/^\/proj\/[\w-]+\.jpg$/.test(url.pathname) && env.ASSETS) {
    if ((request.headers.get('Accept') || '').includes('image/avif')) { const a = await env.ASSETS.fetch(new Request(new URL(url.pathname.replace(/jpg$/, 'avif'), url.origin), { method: 'GET' })); if (a.ok) { res = new Response(a.body, a); res.headers.set('Content-Type', 'image/avif'); } }
    res = new Response(res.body, res); res.headers.append('Vary', 'Accept');
  }
  const page = request.method === 'GET' && PAGES[url.pathname];
  const isHTML = (res.headers.get('Content-Type') || '').includes('text/html');

  if (page && isHTML && res.ok && !drawn) res = await fresh(res, page, env);
  if (page === 'all' && isHTML && res.ok && !drawn) res = await pick(res, url, env);

  // a form posted without JavaScript (functions/_lib/auth.js backTo): say what happened on the page it lands on, in its language
  const en = /^\/en(\/|$)/.test(url.pathname), home = page === 'home' || url.pathname === '/en' || url.pathname === '/en/';
  if (home && isHTML && res.ok && (url.searchParams.has('envoye') || url.searchParams.has('erreur'))) {
    const ok = url.searchParams.has('envoye');
    res = new HTMLRewriter()
      .on('#ctStatus', { element: el => { el.setInnerContent(ok ? (en ? 'Message sent. Thank you!' : 'Message envoyé. Merci !') : (en ? 'The message could not be sent. Check the fields and try again.' : 'Le message n’a pas pu partir. Vérifiez les champs et réessayez.')); if (!ok) el.setAttribute('class', 'f-status err'); } })
      .transform(res);
  }
  const sub = isHTML && res.ok && url.searchParams.get('inscription');
  if (sub === 'ok' || sub === 'erreur') res = new HTMLRewriter()
    .on('#subMsg', { element: el => { el.setInnerContent(sub === 'ok' ? (en ? 'Thank you, see you soon.' : 'Merci, à très vite.') : (en ? 'The sign-up did not go through. Check the address and try again.' : 'L’inscription n’a pas abouti. Vérifiez l’adresse et réessayez.')); } })
    .transform(res);

  // no link to the legal notice while it is not online (functions/_lib/legal.js)
  if (isHTML && !url.pathname.startsWith('/admin') && !(await legalOf(env)).online) res = new HTMLRewriter().on('a[data-i="fLegal"]', { element: el => { el.remove(); } }).transform(res);

  res = new Response(res.body, res);
  const h = res.headers;
  h.set('X-Content-Type-Options', 'nosniff');
  h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains'); // https only, remembered a year
  h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  if (url.pathname.startsWith('/fonts/') && res.ok) h.set('Cache-Control', 'public, max-age=31536000, immutable');
  if (url.pathname.startsWith('/proj/') && res.ok) h.set('Cache-Control', 'public, max-age=86400');
  if (isHTML) {
    const admin = url.pathname.startsWith('/admin');
    h.set('X-Frame-Options', admin ? 'DENY' : 'SAMEORIGIN'); // the site can be framed by itself (the preview), the admin by no one
    h.set('Content-Security-Policy', admin ? CSP.admin : CSP.site);
    h.set('Cache-Control', drawn ? 'no-store' : 'no-cache');
    h.delete('ETag'); h.delete('Last-Modified'); // see `built`: always the version of the moment
    if (drawn || url.searchParams.has('en-ligne')) h.set('X-Robots-Tag', 'noindex, nofollow');
  }
  if (url.pathname.startsWith('/admin') || url.pathname.startsWith('/api/')) h.set('X-Robots-Tag', 'noindex, nofollow');
  return res;
}
