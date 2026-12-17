(function(root) {
  'use strict';
  var busy = null;
  function assurance(token) {
    try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal; } catch (_) { return null; }
  }
  function subject(token) {
    try { return JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub; } catch (_) { return null; }
  }
  function handoffFailure(message) {
    return Object.assign(new Error(message), {mfaCancelled: true, mfaFailure: true, workspaceMessage: message});
  }
  async function call(session, path, body, method) {
    var response = await fetch(SB + path, {method: method || (body ? 'POST' : 'GET'), cache: 'no-store',
      headers: {apikey: KEY, Authorization: 'Bearer ' + session.access_token, 'Content-Type': 'application/json'},
      body: body ? JSON.stringify(body) : undefined});
    var data = await response.json().catch(function() { return {}; });
    if (!response.ok) throw Object.assign(new Error(data.msg || data.error_description || data.message || 'Account verification unavailable'), {status: response.status});
    return data;
  }
  async function status(session) {
    var user = await call(session, '/auth/v1/user');
    var factors = (user.factors || []).filter(function(f) { return f.status === 'verified' && f.factor_type === 'totp'; });
    var policy;
    try { policy = await call(session, '/rest/v1/rpc/auris_mfa_status', {}); }
    catch (error) {
      // Compatible deployment order: the application is installed before the
      // prepared policy migration. Already-enrolled users still require MFA.
      if (error.status !== 404) throw error;
      policy = {required: factors.length > 0, policy_installed: false};
    }
    return {user: user, factors: factors, required: policy.required || factors.length > 0, policy: policy};
  }
  function promptFactor(session, factor, enrollment, cancellable) {
    return new Promise(function(resolve, reject) {
      var dialog = document.createElement('dialog'); dialog.className = 'auris-account-security';
      dialog.setAttribute('aria-labelledby', 'auris-mfa-title');
      dialog.innerHTML = '<form><h2 id="auris-mfa-title">'+(enrollment ? 'Set up two-step verification' : 'Verify your sign-in')+'</h2>' +
        '<p class="auris-mfa-instructions"></p><img class="auris-mfa-qr" alt="Authenticator setup QR code" hidden>' +
        '<label class="auris-mfa-key-label" hidden>Setup key<input class="auris-mfa-key" readonly autocomplete="off"></label>' +
        '<label>Authenticator code<input class="auris-mfa-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label>' +
        '<p role="alert" class="auris-mfa-error"></p><div class="auris-mfa-actions"><button type="button" class="btn auris-mfa-cancel">'+(cancellable ? 'Cancel' : 'Sign out')+'</button><button type="submit" class="btn btn-primary">Verify code</button></div></form>';
      var instructions = dialog.querySelector('.auris-mfa-instructions');
      instructions.textContent = enrollment ? 'Add this account to your authenticator app, then enter its six-digit code. Keep access to your authenticator; contact the platform owner if you lose it.' : 'Enter the six-digit code from your authenticator app.';
      if (enrollment) {
        var image = dialog.querySelector('.auris-mfa-qr');
        if (typeof enrollment.qr_code === 'string' && enrollment.qr_code.trim().startsWith('<svg')) { image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(enrollment.qr_code); image.hidden = false; }
        dialog.querySelector('.auris-mfa-key').value = enrollment.secret || '';
        dialog.querySelector('.auris-mfa-key-label').hidden = false;
      }
      var submitting = false;
      function close(error, value) { dialog.close(); dialog.remove(); if (error) reject(error); else resolve(value); }
      function cancel(event) { event.preventDefault(); if (submitting) return; close(Object.assign(new Error(cancellable ? 'Verification cancelled' : 'Sign in cancelled'), {mfaCancelled: true})); }
      dialog.addEventListener('cancel', cancel);
      dialog.querySelector('.auris-mfa-cancel').addEventListener('click', cancel);
      dialog.querySelector('form').addEventListener('submit', async function(event) {
        event.preventDefault(); if (submitting) return;
        var code = dialog.querySelector('.auris-mfa-code').value.trim();
        if (!/^\d{6}$/.test(code)) return;
        submitting = true; dialog.querySelector('button[type=submit]').disabled = true;
        try {
          var challenge = await call(session, '/auth/v1/factors/' + encodeURIComponent(factor.id) + '/challenge', {});
          var verified = await call(session, '/auth/v1/factors/' + encodeURIComponent(factor.id) + '/verify', {challenge_id: challenge.id, code: code});
          if (assurance(verified.access_token) !== 'aal2') throw new Error('Additional verification was not confirmed. Please retry.');
          if (!subject(session.access_token) || subject(verified.access_token) !== subject(session.access_token)) throw new Error('Verification returned a different account. Please sign in again.');
          if (root.AurisSecureSession.get()?.access_token !== session.access_token) throw Object.assign(new Error('Your sign-in changed. Please sign in again.'), {mfaCancelled: true});
          var secured;
          try { secured = await root.AurisSecureSession.save(verified); }
          catch (_) { close(handoffFailure('Your verified session could not be secured. Please sign in again.')); return; }
          if (!secured) { close(Object.assign(new Error('Your sign-in changed. Please sign in again.'), {mfaCancelled: true})); return; }
          if (assurance(secured.access_token) !== 'aal2' || subject(secured.access_token) !== subject(session.access_token)) {
            root.AurisSecureSession.clear();close(handoffFailure('Your verified session could not be secured. Please sign in again.'));return;
          }
          close(null, secured);
        } catch (error) { if (error.mfaCancelled) close(error); else dialog.querySelector('.auris-mfa-error').textContent = error.message; }
        finally { submitting = false; if (dialog.isConnected) dialog.querySelector('button[type=submit]').disabled = false; }
      });
      document.body.appendChild(dialog); dialog.showModal(); dialog.querySelector('.auris-mfa-code').focus();
    });
  }
  async function ensure(session, setup) {
    var state = await status(session);
    if (!setup && (!state.required || assurance(session.access_token) === 'aal2')) return session;
    var factor = state.factors[0], enrollment;
    if (!factor) {
      // Only remove this user's unfinished TOTP enrollment; verified factors
      // are never removed by the application.
      var unfinished = (state.user.factors || []).filter(function(f) { return f.status === 'unverified' && f.factor_type === 'totp'; });
      for (var f of unfinished) await call(session, '/auth/v1/factors/' + encodeURIComponent(f.id), null, 'DELETE');
      factor = await call(session, '/auth/v1/factors', {factor_type: 'totp', friendly_name: 'AURIS360 authenticator', issuer: 'AURIS360'});
      enrollment = factor.totp;
    }
    return promptFactor(session, factor, enrollment, !!setup);
  }
  async function manage() {
    if (busy) return busy;
    var session = root.AurisSecureSession.get(); if (!session) return;
    busy = ensure(session, true).then(function(result) { tok = result.access_token; _authSession = result; authScheduleRefresh(result); toast('Two-step verification confirmed'); })
      .catch(function(error) {
        if (error.mfaFailure) { if (typeof root.doLogout === 'function') root.doLogout(); toast(error.message, false); }
        else if (!error.mfaCancelled) toast(error.message, false);
      }).finally(function() { busy = null; });
    return busy;
  }
  root.AurisAccountSecurity = {ensure: ensure, manage: manage, status: status, assurance: assurance};
})(window);
