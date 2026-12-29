type Env = { API: Fetcher; SITE_PASSWORD?: string };

const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).join();

/**
 * Runs before every file and API call on Cloudflare Pages. It asks for the shared site password, then sends
 * /api to the private API Worker, so the browser only ever sees one origin. With no password set, the site is closed.
 */
export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const text = (body: string, status: number, headers = {}) => new Response(body, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
  if (!env.SITE_PASSWORD || env.SITE_PASSWORD.length < 24) return text('Closed: SITE_PASSWORD must be set to at least 24 characters.', 503);
  const expected = `Basic ${btoa(`tradegrid:${env.SITE_PASSWORD}`)}`;
  // Comparing digests keeps the response time from revealing how much of a guess was right.
  if (await digest(request.headers.get('Authorization') ?? '') !== await digest(expected)) {
    return text('Password required', 401, { 'WWW-Authenticate': 'Basic realm="TradeGrid", charset="UTF-8"' });
  }
  const { pathname } = new URL(request.url);
  if (pathname !== '/api' && !pathname.startsWith('/api/')) return next();
  const headers = new Headers(request.headers);
  headers.delete('Authorization');
  // Sign-in answers with redirects and cookies that must reach the browser, not be followed here.
  return env.API.fetch(new Request(request, { headers, redirect: 'manual' }));
};
