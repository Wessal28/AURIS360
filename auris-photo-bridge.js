/* Photo Inspection shares the account, company selection and MAP routes. No persistent client cache. */
(function(root){
  'use strict';
  let active,epoch=0;
  function scope(){
    const user_id=prof?.id,company_id=rolloutCompanyId(),role=activeRole(),generation=epoch;
    if(!user_id||!company_id||!tok)return null;
    function valid(){return generation===epoch&&prof?.id===user_id&&company_id===rolloutCompanyId()&&role===activeRole()&&!!tok;}
    function check(){if(!valid())throw Error('Company or account changed. Open Photo Inspection again.');}
    async function call(op,args={}) {
      check();
      const response=await fetch('/api/photo-inspections',{method:'POST',redirect:'error',cache:'no-store',
        headers:{Authorization:'Bearer '+tok,'Content-Type':'application/json'},signal:AbortSignal.timeout(65000),
        body:JSON.stringify({...args,company_id,op})});
      const data=await response.json();
      check();
      if(!response.ok)throw Object.assign(Error(data.error||'Inspection request failed.'),{status:response.status});
      return data;
    }
    async function upload({id,photo_id},file) {
      const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
      const ext={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[file.type];
      const input={id,photo_id,ext,size:file.size,digest};
      const upload=await call('upload',input);
      if(upload.attached)return upload;
      const url=new URL(upload.url);
      if(url.origin!==new URL(SB).origin||!url.pathname.startsWith('/storage/v1/object/upload/sign/photo-inspections/'+company_id+'/'+id+'/'))
        throw Error('Invalid private upload destination.');
      check();
      const r=await fetch(url,{method:'PUT',body:file,signal:AbortSignal.timeout(90000),redirect:'error',credentials:'omit',
        headers:{'Content-Type':file.type,'x-upsert':'false'}});
      // A duplicate private path can only attach after the server verifies the exact content digest.
      if(!r.ok&&![400,409].includes(r.status))throw Error('Could not store the photo. Retry the upload.');
      return call('attach',input);
    }
    return {name:prof.full_name||'',company_id,user_id,call,upload,valid};
  }
  function close(){
    const state=active;
    active=null;
    if(!state)return;
    state.dispose?.();
    state.dialog.close();
    state.dialog.remove();
    if(state.opener?.isConnected)state.opener.focus({preventScroll:true});
  }
  async function leave(){
    const state=active;
    if(!state)return true;
    if(state.dispose&&!await state.dispose.canLeave())return false;
    if(active!==state)return false;
    close();
    return true;
  }
  function reset(){
    ++epoch;close();
    const tab=document.getElementById('photo-inspection-entry');
    if(tab)tab.hidden=true;
    document.getElementById('photo-work')?.replaceChildren();
  }
  async function open(args={},projects=[]) {
    const ctx=scope();
    if(!ctx||active)return false;
    const dialog=document.createElement('dialog'),panel=document.createElement('div'),dismiss=document.createElement('button');
    const state=active={dialog,opener:document.activeElement};
    dialog.className='photo-inspection-dialog';
    dialog.setAttribute('aria-label','Photo inspection');
    dismiss.type='button';dismiss.textContent='Close';dismiss.className='btn btn-outline';
    dismiss.addEventListener('click',leave);
    dialog.addEventListener('cancel',e=>{if(e.target===dialog){e.preventDefault();leave();}});
    dialog.append(dismiss,panel);
    document.body.append(dialog);dialog.showModal();
    const valid=()=>active===state&&ctx.valid();
    const back=()=>{if(valid())close();};
    async function openAction(id){
      if(!valid())return;
      const expected=mapSourceContext();
      close();
      try {
        await mapSourceNavigate('actions',expected,async guard=>{
          guard();await mapOpenDetail(id,{guard});guard();
        });
      } catch {toast('The action could not be opened. Check your access and retry.',false);}
    }
    try {
      if(!root.AurisPhotoInspections){
        panel.textContent='Loading Photo Inspection…';
        await import('./auris-photo-inspections.js?v=photo-1');
        if(!valid())return false;
        panel.replaceChildren();
      }
      state.dispose=root.AurisPhotoInspections.mount(panel,{...ctx,...args,projects,valid,back,openAction});
      return true;
    } catch {
      if(valid()){close();toast('Unable to load Photo Inspection. Refresh and try again.',false);}
      return false;
    }
  }
  async function inspection(){
    const tab=document.getElementById('photo-inspection-entry'),ctx=scope();
    if(!tab)return;
    tab.hidden=true;tab.onclick=null;
    if(!ctx)return;
    try{
      const {projects}=await ctx.call('projects');
      if(!ctx.valid()||!projects.length)return;
      tab.hidden=false;
      tab.onclick=()=>ctx.valid()&&open({},projects);
    }catch(e){if(e.status!==403&&ctx.valid())console.warn('Photo Inspection availability could not be verified.');}
  }
  async function work(){
    const container=document.getElementById('photo-work'),ctx=scope();
    if(!container)return;
    container.replaceChildren();
    if(!ctx)return;
    try {
      const data=await ctx.call('list');
      if(!ctx.valid())return;
      for(const [key,title] of [['reports','Inspection reports'],['actions','Assigned inspection actions']]){
        if(!data[key]?.length)continue;
        const group=document.createElement('details'),heading=document.createElement('summary');
        heading.textContent=title+' ('+data[key].length+')';group.append(heading);
        for(const item of data[key]){
          const row=document.createElement('div'),label=document.createElement('span'),button=document.createElement('button');
          const report=key==='reports';
          label.textContent=report?[item.reference,item.project,'Revision '+item.revision,item.issued_at.slice(0,10),item.issuer].join(' · '):item.description+' · '+item.status;
          button.type='button';button.className='btn btn-outline';button.textContent=report?'Open report':'View task';
          button.addEventListener('click',()=>ctx.valid()&&open(report?{report_id:item.id}:{action_id:item.id}));
          row.append(label,button);group.append(row);
        }
        container.append(group);
      }
    } catch(e) {
      if(!ctx.valid()||e.status===403)return;
      const retry=document.createElement('button');retry.className='btn btn-outline';retry.textContent='Retry inspection reports';
      retry.onclick=work;container.replaceChildren(retry);
    }
  }
  root.AurisPhotoBridge={inspection,work,open,reset,leave,isOpen:()=>!!active};
})(window);
