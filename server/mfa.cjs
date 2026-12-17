// Shared server helper, outside api/ so it cannot become a public function route.
// Call only after the same Bearer JWT has been validated by Supabase Auth.
async function requireMfa({base, key, token, user, fetchImpl = fetch}) {
  let claims;
  try { claims = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8')); }
  catch { throw Object.assign(new Error('Invalid session'), {status: 401}); }
  if (claims.sub !== user.id) throw Object.assign(new Error('Invalid session identity'), {status: 401});
  const enrolled = (user.factors || []).some(f => f.status === 'verified');
  const response = await fetchImpl(base + '/rest/v1/rpc/auris_mfa_status', {method: 'POST', redirect: 'error', signal: AbortSignal.timeout(12000), headers: {apikey: key, Authorization: 'Bearer ' + token, 'Content-Type': 'application/json'}, body: '{}'});
  let required = enrolled;
  if (response.ok) {
    const policy = await response.json(); required = required || policy.required;
  } else if (response.status !== 404) {
    throw Object.assign(new Error('Account security policy could not be verified'), {status: 503});
  } else if (process.env.AURIS_REQUIRE_ADMIN_MFA === 'true') {
    // Missing mandatory policy is a failed deployment, never a bypass.
    throw Object.assign(new Error('Required account security policy is not installed'), {status: 503});
  }
  if (required && claims.aal !== 'aal2') throw Object.assign(new Error('Two-step verification is required'), {status: 403, code: 'mfa_required'});
}
module.exports = {requireMfa};
