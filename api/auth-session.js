// Only the refresh credential is persisted, in a host-only HttpOnly cookie.
// Access tokens remain in memory for the existing RLS-protected browser APIs.
const COOKIE = '__Host-auris360-refresh';
const MAX_AGE = 60 * 60 * 24 * 7;
function cookie(value, age = MAX_AGE) {
  return COOKIE + '=' + encodeURIComponent(value) + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + age;
}
function readCookie(req) {
  const values = String(req.headers.cookie || '').split(';').map(v => v.trim()).filter(v => v.startsWith(COOKIE + '='));
  if (values.length !== 1) return '';
  try { return decodeURIComponent(values[0].slice(COOKIE.length + 1)); } catch { return ''; }
}
function sameOrigin(req) {
  try {
    const origin = new URL(req.headers.origin);
    const host = String(req.headers.host || '').toLowerCase();
    return origin.protocol === 'https:' && origin.host.toLowerCase() === host &&
      !origin.username && !origin.password && (!req.headers['sec-fetch-site'] || req.headers['sec-fetch-site'] === 'same-origin');
  } catch { return false; }
}
function publicSession(data) {
  return {access_token: data.access_token, cookie_session: true,
    expires_at: Number(data.expires_at) || Math.floor(Date.now()/1000) + Number(data.expires_in || 3600),
    user_id: data.user?.id, user: data.user};
}
function tokenClaims(token) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')); } catch { return {}; }
}
module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Vary', 'Origin, Cookie');
  if (req.method !== 'POST') return res.status(405).json({error: 'POST only'});
  if (!sameOrigin(req) || !String(req.headers['content-type'] || '').startsWith('application/json')) return res.status(403).json({error: 'Same-origin JSON request required'});
  const input = typeof req.body === 'object' && req.body || {};
  if (Buffer.byteLength(JSON.stringify(input)) > 16384) return res.status(413).json({error: 'Session request is too large'});
  if (input.action === 'clear') { res.setHeader('Set-Cookie', cookie('', 0)); return res.status(200).json({ok: true}); }
  if (!['establish', 'restore'].includes(input.action)) return res.status(400).json({error: 'Unknown session action'});
  const base = String(process.env.SUPABASE_URL || '').replace(/\/$/, '');
  const key = process.env.SUPABASE_ANON_KEY;
  if (!base || !key) return res.status(503).json({error: 'Secure session service is not configured'});
  try {
    let data;
    if (input.action === 'establish') {
      if (typeof input.access_token !== 'string' || typeof input.refresh_token !== 'string' || !/^[A-Za-z0-9_.-]{1,4096}$/.test(input.refresh_token)) return res.status(400).json({error: 'A valid session is required'});
      const check = await fetch(base + '/auth/v1/user', {headers: {apikey: key, Authorization: 'Bearer ' + input.access_token}, redirect: 'error', signal: AbortSignal.timeout(12000)});
      if (!check.ok) return res.status(check.status === 401 || check.status === 403 ? 401 : 502).json({error: 'Session could not be verified'});
      const user = await check.json();
      // Bind the supplied refresh token to the same authenticated account by
      // exchanging it, rather than trusting an unrelated client token pair.
      const rotated = await fetch(base + '/auth/v1/token?grant_type=refresh_token', {method: 'POST', headers: {apikey: key, 'Content-Type': 'application/json'}, body: JSON.stringify({refresh_token: input.refresh_token}), redirect: 'error', signal: AbortSignal.timeout(12000)});
      if (!rotated.ok) return res.status(rotated.status === 400 || rotated.status === 401 ? 401 : 502).json({error: 'Session could not be secured'});
      data = await rotated.json();
      if (data.user?.id !== user.id) return res.status(403).json({error: 'Session identity mismatch'});
      // Auth validated the submitted token and produced the rotated token. A
      // verified MFA session must not silently become a weaker cookie session.
      if (tokenClaims(input.access_token).aal === 'aal2' && tokenClaims(data.access_token).aal !== 'aal2') return res.status(403).json({error: 'Verified session assurance could not be preserved'});
    } else {
      const refresh = readCookie(req);
      if (!refresh) return res.status(401).json({error: 'Sign in to continue'});
      const response = await fetch(base + '/auth/v1/token?grant_type=refresh_token', {method: 'POST', headers: {apikey: key, 'Content-Type': 'application/json'}, body: JSON.stringify({refresh_token: refresh}), redirect: 'error', signal: AbortSignal.timeout(12000)});
      if (!response.ok) {
        if (response.status === 400 || response.status === 401) { res.setHeader('Set-Cookie', cookie('', 0)); return res.status(401).json({error: 'Session expired. Please sign in again.'}); }
        return res.status(502).json({error: 'Session service temporarily unavailable'});
      }
      data = await response.json();
    }
    if (!data.access_token || !data.refresh_token || !data.user?.id) return res.status(502).json({error: 'Incomplete session response'});
    res.setHeader('Set-Cookie', cookie(data.refresh_token));
    return res.status(200).json(publicSession(data));
  } catch { return res.status(502).json({error: 'Secure session service temporarily unavailable. Please retry.'}); }
};
module.exports._test = {cookie, readCookie, sameOrigin, publicSession};
