type Env = { API: Fetcher; SITE_PASSWORD?: string };

/** The username and password from a Basic header, or null. Pasted spaces and a capitalised username are forgiven. */
function credentials(header: string | null) {
  const encoded = /^Basic +(\S+)$/i.exec(header ?? '')?.[1];
  if (!encoded) return null;
  try {
    const [username = '', ...rest] = atob(encoded).split(':');
    return `${username.trim().toLowerCase()}:${rest.join(':').trim()}`;
  } catch { return null; }
}

// Everything the app loads is its own, so anything injected or framing the login page is refused.
// blob: is a photo or recording still in this browser's memory. Camera, microphone and location stay with TradeGrid's own pages, and the browser still asks each person.
const PAGE_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  // Search engines stay out of the test site. Remove this line for the public launch.
  'X-Robots-Tag': 'noindex, nofollow',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self)',
};

const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).join();

/**
 * Runs before every file and API call on Cloudflare Pages. It asks for the shared site password, then sends
 * /api to the private API Worker, so the browser only ever sees one origin. With no password set, the site is closed.
 */
export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const text = (body: string, status: number, headers = {}) => new Response(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
  const url = new URL(request.url);
  // Every deployment also gets its own address (abc123.tradegrid-staging.pages.dev). Sign-in cookies and the provider's
  // callback belong to the main address, so signing in from there can never finish. Move before asking for a password.
  const main = url.hostname.replace(/^[^.]+\.(?=[^.]+\.pages\.dev$)/, '');
  if (main !== url.hostname) return text('', 302, { Location: `https://${main}${url.pathname}${url.search}` });
  const password = env.SITE_PASSWORD?.trim();
  if (!password || password.length < 24) return text('Closed: SITE_PASSWORD must be set to at least 24 characters.', 503);
  // Comparing digests keeps the response time from revealing how much of a guess was right.
  if (await digest(credentials(request.headers.get('Authorization')) ?? '') !== await digest(`tradegrid:${password}`)) {
    return text('Password required. Reload and enter the username tradegrid with the shared site password. This is not your TradeGrid or Auth0 login.', 401, { 'WWW-Authenticate': 'Basic realm="TradeGrid", charset="UTF-8"' });
  }
  const { pathname } = url;
  if (pathname !== '/api' && !pathname.startsWith('/api/')) {
    const page = await next();
    const res = new Response(page.body, page);
    for (const [name, value] of Object.entries(PAGE_HEADERS)) res.headers.set(name, value);
    return res;
  }
  const headers = new Headers(request.headers);
  headers.delete('Authorization');
  // Sign-in answers with redirects and cookies that must reach the browser, not be followed here.
  return env.API.fetch(new Request(request, { headers, redirect: 'manual' }));
};
