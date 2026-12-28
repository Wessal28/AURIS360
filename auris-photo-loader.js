/* Only load the bridge on relevant pages, and the form when opened. */
(function(root){
  'use strict';
  let epoch=0;
  const load=method=>async(...args)=>{
    const current=epoch;
    try {
      await import('./auris-photo-bridge.js?v=photo-1');
      if(current===epoch)return root.AurisPhotoBridge[method](...args);
    } catch {
      if(method==='open'&&current===epoch)toast('Unable to load Photo Inspection. Refresh and retry.',false);
    }
    return false;
  };
  root.AurisPhotoBridge={reset:()=>++epoch,isOpen:()=>false,inspection:load('inspection'),work:load('work'),open:load('open')};
})(window);
