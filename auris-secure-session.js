(function(root) {
  'use strict';
  var current = null, pending = Promise.resolve(), generation = 0;
  function removeLegacy() { try { root.localStorage.removeItem('auris360_session'); } catch (_) {} }
  async function request(action, value) {
    var response = await root.fetch('/api/auth-session', {method: 'POST', credentials: 'same-origin', cache: 'no-store',
      headers: {'Content-Type': 'application/json'}, body: JSON.stringify(Object.assign({action: action}, value || {}))});
    var result = await response.json().catch(function() { return {}; });
    if (!response.ok) throw Object.assign(new Error(result.error || 'Secure session unavailable'), {status: response.status});
    return result;
  }
  function clean(value) {
    if (!value) return null;
    var result = Object.assign({}, value); delete result.refresh_token;
    result.cookie_session = true;
    result.expires_at = result.expires_at || Date.now()/1000 + (result.expires_in || 3600);
    return result;
  }
  function assurance(token) {
    try { return JSON.parse(root.atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).aal; } catch (_) { return null; }
  }
  function enqueue(work) {
    var operation = pending.catch(function() {}).then(work);
    pending = operation;
    return operation;
  }
  async function establish(value, version) {
    var secured;
    try { secured = await request('establish', {access_token: value.access_token, refresh_token: value.refresh_token}); }
    catch (error) { if (version === generation) current = null; throw error; }
    if (version !== generation) return null;
    current = clean(secured); removeLegacy(); return current;
  }
  function save(value) {
    var version = ++generation;
    current = clean(value);
    if (!value?.refresh_token) return Promise.resolve(current);
    // Serialize writes: logout or a newer login must never be overwritten by
    // a slower in-flight cookie exchange.
    return enqueue(function() {
      if (version !== generation) return null;
      return establish(value, version);
    });
  }
  function restore(config) {
    var version = generation;
    return enqueue(async function() {
    if (version !== generation) return null;
    if (current) return current;
    var old;
    try { old = JSON.parse(root.localStorage.getItem('auris360_session') || 'null'); } catch (_) {}
    if (old?.refresh_token && old.access_token && (!old.expires_at || old.expires_at > Date.now()/1000)) return establish(old, version);
    // Expired legacy sessions may refresh once, without storing renewed tokens.
    if (old?.refresh_token) {
      var r = await root.fetch(config.base + '/auth/v1/token?grant_type=refresh_token', {method: 'POST', headers: {apikey: config.key, 'Content-Type': 'application/json'}, body: JSON.stringify({refresh_token: old.refresh_token})});
      if (r.ok) { var renewed = await r.json(); if (version !== generation) return null; return establish(renewed, version); }
      if (r.status !== 400 && r.status !== 401) throw Object.assign(new Error('Session service temporarily unavailable'), {status: r.status});
    }
    if (version !== generation) return null;
    try { var result = await request('restore'); if (version !== generation) return null; current = clean(result); removeLegacy(); return current; }
    catch (error) { if (version !== generation) return null; if (error.status === 401) { removeLegacy(); return null; } throw error; }
    });
  }
  function clear() {
    generation++; current = null; removeLegacy();
    enqueue(function() { return request('clear'); });
    pending.catch(function() {});
    return pending;
  }
  function refresh() {
    var version = generation;
    return enqueue(async function() {
      if (version !== generation) return null;
      var result = await request('restore');
      if (version !== generation) return null;
      if (assurance(current?.access_token) === 'aal2' && assurance(result.access_token) !== 'aal2') throw Object.assign(new Error('Your verified session changed. Please sign in again.'), {status: 401, code: 'assurance_changed'});
      current = clean(result); return current;
    });
  }
  root.AurisSecureSession = {save: save, get: function() { return current; }, restore: restore, clear: clear, refresh: refresh};
})(window);
