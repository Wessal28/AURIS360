(function(root) {
  'use strict';
  var pending, stub;
  function complete(api) { return api && api !== stub && ['ensure','manage','status'].every(function(key) { return typeof api[key] === 'function'; }); }
  function ready() {
    if (complete(root.AurisAccountSecurity)) return Promise.resolve(root.AurisAccountSecurity);
    if (pending) return pending;
    var operation = new Promise(function(resolve, reject) {
      var script = root.document.createElement('script'), timer, finished = false;
      function fail() {
        if (finished) return;finished = true;
        root.clearTimeout(timer);script.remove();root.AurisAccountSecurity = stub;
        var message = 'Account verification could not load. Check your connection and try again.';
        reject(Object.assign(new Error(message), {workspaceMessage: message}));
      }
      script.src = root.location.origin + '/auris-account-security.js?v=20261216-1';
      script.onload = function() {
        if (finished) return;
        root.clearTimeout(timer);
        if (!complete(root.AurisAccountSecurity)) { fail();return; }
        finished = true;
        resolve(root.AurisAccountSecurity);
      };
      script.onerror = fail;
      timer = root.setTimeout(fail, 15000);
      root.document.head.appendChild(script);
    });
    pending = operation.catch(function(error) { pending = null;throw error; });
    return pending;
  }
  function invoke(method, args) { return ready().then(function(api) { return api[method].apply(api, args); }); }
  stub = {
    ensure: function() { return invoke('ensure', arguments); },
    status: function() { return invoke('status', arguments); },
    manage: function() { return invoke('manage', arguments).catch(function(error) { if (typeof root.toast === 'function') root.toast(error.message, false); }); }
  };
  // Always publish the boundary synchronously. Failed loading cannot turn the
  // core's optional-module check into a skipped account verification.
  root.AurisAccountSecurity = stub;
})(window);
