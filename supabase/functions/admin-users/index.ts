// Replace the previously external function with this compatibility forwarder.
// All authorization stays in the versioned application API; no service-role
// credential is used or forwarded from this Edge Function.
const CANONICAL_ORIGIN = 'https://auris360.app';
function configuredOrigin(value) {
  try {
    const url = new URL(value || '');
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash || url.port) return null;
    return url.origin;
  } catch { return null; }
}
export function createHandler({appOrigin, trustedPreviewOrigin = '', fetchImpl = fetch, timeoutMs = 20000}) {
  const destination = configuredOrigin(appOrigin), preview = configuredOrigin(trustedPreviewOrigin);
  const trustedPreview = preview && new URL(preview).hostname.endsWith('.vercel.app') ? preview : null;
  const configured = destination && (destination === CANONICAL_ORIGIN || destination === trustedPreview);
  return async function handle(request) {
    const origin = request.headers.get('origin');
    const trustedCaller = !origin || origin === CANONICAL_ORIGIN || origin === destination;
    const headers = new Headers({'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Vary': 'Origin'});
    if (trustedCaller && origin) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info');
    }
    const reply = (status, body) => new Response(JSON.stringify(body), {status, headers});
    if (!configured) return reply(503, {error: 'Account administration compatibility service is not configured'});
    if (!trustedCaller) return reply(403, {error: 'Origin is not allowed'});
    if (request.method === 'OPTIONS') return new Response(null, {status: 204, headers});
    if (request.method !== 'POST') return reply(405, {error: 'POST only'});
    const authorization = request.headers.get('authorization') || '';
    if (!/^Bearer [^\s]{1,8192}$/.test(authorization)) return reply(401, {error: 'Sign in required'});
    if (!(request.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) return reply(415, {error: 'JSON request required'});
    let body;
    try {
      const text = await request.text();
      if (new TextEncoder().encode(text).byteLength > 16384) return reply(413, {error: 'Request is too large'});
      body = JSON.parse(text);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, {error: 'Invalid account request'});
    } catch { return reply(400, {error: 'Invalid JSON request'}); }
    try {
      const response = await fetchImpl(destination + '/api/user-administration', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: {'Content-Type': 'application/json', Authorization: authorization}, body: JSON.stringify(body)
      });
      // Redirects are never followed, including by injected/test transports.
      if (response.status >= 300 && response.status < 400) return reply(502, {error: 'Account administration service redirected unexpectedly'});
      if (!(response.headers.get('content-type') || '').toLowerCase().includes('application/json')) return reply(502, {error: 'Account administration returned an invalid response'});
      const result = await response.json();
      return reply(response.status, result);
    } catch { return reply(502, {error: 'Account administration service is unavailable. Please retry.'}); }
  };
}
if (typeof Deno !== 'undefined') {
  Deno.serve(createHandler({appOrigin: Deno.env.get('AURIS_APP_ORIGIN'), trustedPreviewOrigin: Deno.env.get('AURIS_TRUSTED_PREVIEW_ORIGIN')}));
}
