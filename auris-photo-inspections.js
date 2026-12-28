/* Photo Inspection pilot. Editor drafts, selected files and private URLs live in this tab only.
 * The server authorises each operation and publishes the exact prepared PDF. */
(function (host) {
  'use strict';
  const topics = ['Potable water', 'Toilet', 'Messroom', 'Housekeeping', 'Risk assessment', 'Excavation', 'Assembly point', 'PPE records', 'Fire equipment checklist'];
  const metrics = {employees:'Employees', subcontractors:'Subcontractors', inspections:'Inspections', reports:'Reports', toolbox_talks:'Toolbox talks', training_hours:'Training hours', overtime:'Overtime >72h', warnings:'Warnings', injuries:'Injuries', days_lost:'Days lost'};
  const categories = ['Access','Electrical','Equipment','Fire','Housekeeping','PPE','Work at height','Other'];
  const channels = {email:'Email', whatsapp:'WhatsApp', in_app:'My Work'};
  const uuid = () => crypto.randomUUID();
  const today = () => {
    const now = new Date();
    return new Date(now.getTime()-now.getTimezoneOffset()*60000).toISOString().slice(0,10);
  };
  const blank = () => ({date:today(),location:'',notes:'',photos:[],findings:[],reviews:[],ratings:{},metrics:{},period_start:'',period_end:'',recipients:[]});
  const action = description => ({id:uuid(),description,owner_id:'',due_date:''});
  const count = (n, noun) => n+' '+noun+(n===1?'':'s');
  const approved = b => b.findings.filter(f=>f.confirmed);
  const tasks = b => approved(b).flatMap(f=>f.actions);
  const member = (project,id) => project.people.find(p=>p.id===id);
  function risk(f, template) {
    if (!f.likelihood || !f.severity) return 'Select both values';
    const n = f.likelihood*f.severity;
    const band = (template.thresholds||[5,10,15,20]).filter(v=>n>=v).length;
    return n+' · '+['Very low','Low','Medium','High','Very high'][band];
  }
  function validate(b,p) {
    const errors=[];
    if (!b.location.trim() || !b.date) errors.push('Enter the location and inspection date in Capture.');
    if ((b.period_start||b.period_end||Object.keys(b.metrics).length) && (!b.period_start || !b.period_end || b.period_end<b.period_start))
      errors.push('Select a valid reporting period for the site statistics.');
    if (Object.values(b.metrics).some(n=>!Number.isFinite(n)||n<0)) errors.push('Use non-negative site statistics.');
    b.findings.forEach((f,i)=>{
      if (!f.confirmed) return;
      if (!f.observation.trim() || !f.hazard.trim() || !categories.includes(f.category) || !f.likelihood || !f.severity)
        errors.push('Check the observation, hazard, category and risk inputs for finding '+(i+1)+'.');
      if (f.actions.some(a=>!a.description.trim()||!a.due_date||!member(p,a.owner_id)?.can_own))
        errors.push('Check the action wording, owners and due dates for finding '+(i+1)+'.');
    });
    if (!b.recipients.length) errors.push('Choose at least one report recipient.');
    b.recipients.forEach(r=>{
      const person=member(p,r.user_id);
      if (!person?.can_receive || r.channels.some(c=>!person[c+'_ok'])) errors.push('Review the selected recipients and available channels.');
    });
    return [...new Set(errors)];
  }
  function applySuggestion(b,s,selected,disposition,target) {
    const proposals=s.actions.filter((_,i)=>selected.includes(i));
    const merge=disposition==='merged';
    const f=merge ? b.findings.find(x=>x.id===target) : {
      id:uuid(),photo_ids:[],observation:'',hazard:'',category:s.category,context:'',location:b.location,
      likelihood:null,severity:null,confirmed:false,actions:[]
    };
    if (!f) throw Error('Choose a finding to merge into.');
    if ((!merge && b.findings.length>=100) || f.actions.length+proposals.length>20) throw Error('A report supports 100 findings and 20 actions per finding.');
    const fields={};
    for (const k of ['observation','hazard','context']) {
      fields[k]=[f[k],s[k]].filter(Boolean).join('\n');
      if (fields[k].length>1500) throw Error('Shorten the finding before merging these notes.');
    }
    Object.assign(f,fields,{confirmed:false});
    if (!f.photo_ids.includes(s.photo_id)) f.photo_ids.push(s.photo_id);
    f.actions.push(...proposals.map(action));
    if (!merge) b.findings.push(f);
    b.reviews.push({suggestion_id:s.id,disposition,finding_id:f.id});
    return f;
  }
  function privateUrl(raw) {
    try {
      const u=new URL(raw);
      return u.protocol==='https:' && !u.username && !u.password ? u.href : '';
    } catch { return ''; }
  }

  // Only create text nodes for record data, including provider messages.
  function el(tag,attrs,...content) {
    const n=document.createElement(tag);
    for (const [k,v] of Object.entries(attrs||{})) {
      if (typeof v==='function') n.addEventListener(k,v);
      else if (v!==false && v!=null) n.setAttribute(k,v===true?'':String(v));
    }
    n.append(...content.flat(Infinity).filter(x=>x!=null && typeof x!=='boolean'));
    return n;
  }
  const box=(cls,...c)=>el('div',{class:'pi-'+cls},...c);
  const row=(...c)=>box('row',...c);
  const group=(...c)=>box('group',...c);
  const card=(...c)=>box('card',...c);
  const line=(...c)=>box('line',...c);
  const hint=(...c)=>el('p',{class:'pi-hint'},...c);
  const title=(...c)=>el('h3',null,...c);
  const badge=(text,ok=false)=>el('span',{class:ok?'pi-pill pi-green':'pi-pill'},text);
  const anchor=(name,url,click)=>privateUrl(url)
      ? el('a',{class:'pi-btn',href:privateUrl(url),target:'_blank',rel:'noopener noreferrer',click},name)
      : hint('This file link is unavailable. Refresh to retry.');
  const option=(value,text)=>el('option',{value},text);
  function field(label,record,k,change,opts={}) {
    const {choices,multiline,number,...attrs}=opts;
    const input=choices ? el('select',attrs,choices.map(v=>Array.isArray(v)?option(...v):option(v,v))) :
      multiline ? el('textarea',{rows:2,...attrs}) : el('input',attrs);
    input.value=record[k]??'';
    input.addEventListener(choices?'change':'input',()=>{
      const v=number ? (input.value===''?null:Number(input.value)) : input.value;
      if (record[k]===v) return;
      record[k]=v;
      change(v);
    });
    return el('label',{class:'pi-field'},label,input);
  }
  const check=(label,checked,change,attrs={})=>el('label',{class:'pi-check'},
    el('input',{type:'checkbox',checked,change:e=>change(e.target.checked),...attrs}),label);

  function mount(root,ctx) {
    const {projects}=ctx;
    const writable=projects.filter(p=>p.can_edit);
    const creatable=writable.filter(p=>p.can_create);
    let live=true,busy=false,asking=false,version=0,issued=0,site='',id='',body=null,step=0;
    let dirty=false,preview=null,pollTimer,polls=0,jobs=[],jobError='',refreshing=false;
    const attachments=new Map(), choices=new Map();
    const valid=()=>live && root.isConnected && ctx.valid();
    const current=()=>projects.find(p=>p.site_id===site);
    const shell=box('shell');
    const feedback=el('div',{class:'pi-feedback',tabindex:-1,role:'status'});
    const content=box('content');
    shell.addEventListener('click',event=>{
      if (!valid()) {event.preventDefault();event.stopImmediatePropagation();}
    },true);
    shell.append(feedback,content);
    root.replaceChildren(shell);

    function notice(text='',error=false) {
      feedback.textContent=text;
      feedback.setAttribute('role',error?'alert':'status');
      if (error) feedback.focus();
    }
    function focus(key='top') {
      const node=Array.from(content.querySelectorAll('[data-pi]')).find(x=>x.dataset.pi===key);
      if (!node) return;
      node.focus({preventScroll:true});
      if (key==='top' || node.getBoundingClientRect().top<125 || node.getBoundingClientRect().bottom>window.innerHeight-70)
        node.scrollIntoView({block:key==='top'?'start':'center'});
    }
    function display(...nodes) {
      if (!valid()) return;
      content.replaceChildren(...nodes.filter(Boolean));
    }
    const heading=text=>el('h2',{'data-pi':'top',tabindex:-1},text);
    async function operation(run) {
      if (!valid()||busy||asking) return;
      const origin=document.activeElement;
      let problem;
      busy=true;
      content.inert=true;
      shell.setAttribute('aria-busy','true');
      notice();
      try { await run(); }
      catch (e) { problem=e.message||'This request failed. Try again.'; }
      finally {
        busy=false;
        if (valid()) {
          content.inert=false;
          shell.removeAttribute('aria-busy');
          if (problem) notice(problem,true);
          else if (origin?.isConnected && content.contains(origin)) origin.focus({preventScroll:true});
          else focus(content.dataset.nextFocus||'top');
          delete content.dataset.nextFocus;
        }
      }
    }
    function button(text,run,kind='',attrs={}) {
      return el('button',{type:'button',class:'pi-btn '+(kind?'pi-'+kind:''),click:()=>operation(run),...attrs},text);
    }
    const primary=(text,run,attrs)=>button(text,run,'primary',attrs);
    async function call(op,args={}) {
      if (!valid()) throw Error('Reopen this inspection in the selected company.');
      if (navigator.onLine===false) throw Error('You are offline. Keep this tab open and retry when connected.');
      const result=await ctx.call(op,args);
      if (!valid()) throw Error('Session changed.');
      return result;
    }
    async function ask(title,message,confirmText,cancelText='Keep editing',danger=true) {
      if (asking||!valid()) return false;
      asking=true;
      const previous=document.activeElement;
      // A global confirm overlay would be inert inside the inspection's modal.
      const dialog=el('dialog',{class:'pi-question','aria-label':title});
      const choice=(text,value,cls)=>el('button',{type:'button',class:'pi-btn '+cls,click:()=>dialog.close(value)},text);
      dialog.append(el('h3',null,title),el('p',null,message),group(
        choice(cancelText,'no',''),choice(confirmText,'yes',danger?'pi-danger':'pi-primary')));
      shell.append(dialog);
      try {
        await new Promise(resolve=>{
          dialog.addEventListener('close',resolve,{once:true});
          dialog.addEventListener('cancel',e=>e.stopPropagation());
          dialog.showModal();
        });
        if (dialog.returnValue!=='yes' && valid() && previous?.isConnected) previous.focus({preventScroll:true});
        return valid() && dialog.returnValue==='yes';
      } finally {dialog.remove();asking=false;}
    }
    const discard=()=>!dirty||ask('Unsaved inspection changes','Discard this tab’s unsaved edits and pending photos? Your last saved draft will be kept.','Discard changes');
    function release(a) { if (a?.local) URL.revokeObjectURL(a.local); }
    function reset() {
      clearTimeout(pollTimer);
      attachments.forEach(release);
      attachments.clear(); choices.clear();
      body=null;id='';site='';version=issued=step=polls=0;dirty=false;preview=null;jobs=[];jobError='';
    }
    const leave=async()=>{if (await discard()) {reset();ctx.back();}};
    const back=()=>button('Back',leave);
    const unload=e=>{if (valid()&&(busy||dirty)) {e.preventDefault();e.returnValue='';}};
    host.addEventListener('beforeunload',unload);
    function dispose() {
      live=false;
      shell.querySelector('.pi-question[open]')?.close('no');
      reset();
      host.removeEventListener('beforeunload',unload);
      shell.remove();
    }
    dispose.dirty=()=>dirty||busy;
    dispose.canLeave=async()=>{
      if (busy||asking) {notice('Finish the current operation before leaving.',true);return false;}
      return discard();
    };

    function section(label,items,render,empty) {
      return card(title(label),items.length ? items.map(render):hint(empty));
    }
    async function register() {
      if (!await discard()) return;
      if (navigator.onLine===false && creatable.length) {
        reset();
        display(card(heading('Photo inspections'),
          hint('You can start an inspection offline. Keep this tab open until you reconnect and save the draft.'),
          group(back(),button('Retry',register),primary('New photo inspection',create))));
        return;
      }
      notice('Loading photo inspections…');
      const {drafts,reports,actions}=await call('list');
      reset();notice();
      display(row(heading('Photo inspections'),group(back(),!!creatable.length && primary('New photo inspection',create))),
        writable.length && section('Inspection drafts',drafts,d=>{
          const project=projects.find(p=>p.site_id===d.site_id);
          const sent=d.version===d.issued_version;
          return line(box('stack',el('strong',null,d.location||'No location yet'),hint(project?.name,' · ',d.date,' · ',sent?'Revision '+d.revision+' issued':'Draft '+d.version)),
            project?.can_edit && button(sent?'Start revision':'Resume draft',()=>open(d.id)));
        },'Save a draft to resume your inspection here.'),
        section('Inspection reports',reports,r=>line(box('stack',el('strong',null,r.reference,' · Revision ',r.revision),
          hint(r.project,' · ',r.issued_at?.slice(0,10),' · ',r.issuer)),button('Open report',()=>detail('report',r.id))),'No issued reports for you yet.'),
        section('Assigned actions',actions,a=>line(box('stack',el('strong',null,a.description),hint(a.status)),button('View task',()=>detail('action',a.id))),'No assigned inspection actions.'));
    }
    async function detail(op,key,reportKey) {
      notice('Loading…');
      const record=await call(op,{id:key});
      reset();notice();
      const isReport=op==='report';
      const refresh=()=>detail(op,key,reportKey);
      const returnToList=()=>ctx.report_id||ctx.action_id?leave():register();
      display(row(heading(record.reference+(isReport?' · Revision '+record.revision:' · Assigned action')),
        group(button('Back',reportKey?()=>detail('report',reportKey):returnToList),button('Refresh',refresh))),
        isReport ? card(title('Issued report'),hint('The PDF preserves the findings and action status at issue. Current progress appears below.'),anchor('Open report PDF',record.url)) :
          card(title(record.description),badge(record.status),hint(record.observation),
            box('gallery',(record.photos||[]).map((photo,i)=>photoView(photo.id,i,photo.url))),
            primary('Open in Master Action Plan',()=>ctx.openAction(record.id))),
        isReport && section('Live action progress',record.actions,a=>line(
          box('stack',el('strong',null,a.description),hint(a.status,a.completion_date?' · Completed '+a.completion_date:'')),
          group(button('View evidence',()=>detail('action',a.id,key)),button('Open action',()=>ctx.openAction(a.id)))),'No actions linked.'),
        isReport && !!record.deliveries?.length && section('Delivery status',record.deliveries,d=>line(
          box('stack',el('strong',null,d.name),hint(d.scope,' · ',channels[d.channel]||d.channel)),badge(d.state),
          d.state==='failed' && button('Retry delivery',async()=>{
            if (!await ask('Retry notification','Retry only the failed '+(channels[d.channel]||d.channel)+' notification for '+d.name+'?','Retry','Cancel',false)) return;
            await call('retry',{id:d.id});
            await refresh();
          }))));
    }
    function create() {
      reset();
      site=creatable.length===1?creatable[0].site_id:'';
      body=blank(); id=uuid();
      draw();
    }
    async function open(key) {
      if (!await discard()) return;
      notice('Opening saved inspection…');
      const record=await call('get',{id:key});
      const project=projects.find(p=>p.site_id===record.site_id);
      if (!project?.can_edit) throw Error('You do not have permission to edit this inspection.');
      reset();
      site=record.site_id;id=record.id;version=record.version;issued=record.issued_version;
      body=Object.assign(blank(),record.body);
      jobs=record.jobs||[];
      for (const a of record.photos||[]) attachments.set(a.id,{url:a.url,state:'Uploaded'});
      if (version===issued) {
        body.recipients=[];
        notice('Preparing a new revision. Select recipients again. Earlier reports remain unchanged.');
      } else notice();
      draw();schedule();
    }
    function mark() {
      dirty=true;preview=null;
      const project=content.querySelector('[data-pi="project"]');
      if (project) project.disabled=true;
      const label=content.querySelector('.pi-save-state');
      if (label) label.textContent='Unsaved changes';
    }
    function status(a,value) {
      a.state=value;
      const n=content.querySelector('[data-upload="'+body.photos.findIndex(p=>attachments.get(p.id)===a)+'"]');
      if (n) n.textContent=value;
    }
    async function persist(data) {
      const record=await call('save',{id,site_id:site,version,body:data});
      if (record.id!==id||record.site_id!==site||!record.version) throw Error('The draft save was not confirmed. Reopen your saved inspection.');
      version=record.version;
      for (const p of record.photos||[]) if (attachments.has(p.id)) attachments.get(p.id).url=p.url;
      if (record.jobs) jobs=record.jobs;
    }
    async function save() {
      if (!current()?.can_edit) throw Error('Choose a project in Capture.');
      if (!dirty && version) return;
      notice('Saving draft…');
      const pending=body.photos.filter(p=>attachments.get(p.id)?.file);
      // Obtain an inspection identity before uploading. Never persist dangling references.
      if (!version && pending.length) await persist({...body,photos:[],findings:[],reviews:[]});
      let failed=false;
      for (const p of pending) {
        const a=attachments.get(p.id);
        if (!valid()) return;
        status(a,'Uploading…');
        try {
          const stored=await ctx.upload({id,site_id:site,photo_id:p.id},a.file);
          if (!valid()) return;
          if (stored.id!==p.id) throw Error('Photo upload was not confirmed.');
          a.url=stored.url;
          a.file=null;release(a);a.local=null;
          status(a,'Uploaded');
        } catch(e) {
          if (!valid()) return;
          failed=true;
          status(a,'Upload failed. '+e.message);
        }
      }
      if (failed) throw Error('Some photos could not upload. Retry or remove them in Capture. Your changes are still in this tab.');
      await persist(body);
      dirty=false;notice('Draft saved.');
    }

    // Analysis jobs never replace the editable draft, even after a retry or stale response.
    const pendingJob=j=>j.state==='running'||j.state==='queued';
    const linked=j=>body.photos.some(p=>p.id===j.photo_id);
    function schedule() {
      clearTimeout(pollTimer);
      if (valid() && body && jobs.some(j=>linked(j)&&pendingJob(j)) && polls<24)
        pollTimer=setTimeout(async()=>{
          if (!valid()||!body) return;
          if (busy||asking||document.hidden) return schedule();
          polls++;
          try {await refreshJobs();}
          catch {jobError='Could not refresh analysis. Continue manually or check again.';updateSuggestions();}
        },4000);
    }
    function updateSuggestions() {
      const node=content.querySelector('.pi-suggestions');
      if (node && !node.contains(document.activeElement)) node.replaceChildren(...suggestions());
    }
    async function refreshJobs() {
      if (!id || refreshing) return;
      refreshing=true;
      const record=body;
      try {
        const result=await call('jobs',{id});
        if (record!==body) return;
        jobs=result.jobs||[];jobError='';
        updateSuggestions();schedule();
      } finally {refreshing=false;}
    }
    async function analyse(photos) {
      await save();
      polls=0;step=1;jobError='';
      for (const p of photos) {
        try {
          const job=await call('analyse',{id,photo_id:p.id});
          jobs.push({...job,photo_id:p.id});
        } catch(e) {
          if (!valid()) return;
          jobError=e.message+' Continue manually or retry from Capture.';
        }
      }
      draw();schedule();
    }
    function photoView(key,i,url) {
      const a=attachments.get(key);
      const src=a?.local||privateUrl(url||a?.url);
      const unavailable=()=>hint('Photo '+(i+1)+' unavailable. Refresh the evidence links.');
      if (!src) return unavailable();
      return el('a',{href:src,target:'_blank',rel:'noopener noreferrer',class:'pi-image'},
        el('img',{src,alt:'Open photo '+(i+1),loading:'lazy',referrerpolicy:'no-referrer',error:e=>e.target.parentNode?.replaceWith(unavailable())}));
    }
    function forgetPhoto(key) {
      release(attachments.get(key));attachments.delete(key);
      const oldIds=new Set(jobs.filter(j=>j.photo_id===key).flatMap(j=>j.suggestions||[]).map(s=>s.id));
      body.reviews=body.reviews.filter(r=>!oldIds.has(r.suggestion_id));
      jobs=jobs.filter(j=>j.photo_id!==key);
      for (const f of body.findings) if (f.photo_ids.includes(key)) {
        f.photo_ids=f.photo_ids.filter(k=>k!==key);
        f.confirmed=false;
      }
    }
    function picker(text,camera=false,replacing=null) {
      const input=el('input',{type:'file',accept:'image/jpeg,image/png,image/webp',capture:camera?'environment':null,multiple:!camera&&!replacing,
        change:e=>{
          const files=[...e.target.files];e.target.value='';
          if (!files.length) return;
          operation(async()=>{
            const p=current();
            if (files.length+body.photos.length-(replacing?1:0)>p.max_files) throw Error('Choose up to '+p.max_files+' photos for this project.');
            if (files.some(f=>!['image/jpeg','image/png','image/webp'].includes(f.type)||!f.size||f.size>p.max_mb*1024*1024))
              throw Error('Choose JPEG, PNG or WebP files up to '+p.max_mb+' MB each.');
            if (replacing && !await ask('Replace photo','This removes its links to findings. Check and confirm the affected findings again.','Replace photo')) return;
            for (const file of files) {
              const photo={id:uuid(),note:''};
              attachments.set(photo.id,{file,local:URL.createObjectURL(file),state:'Pending upload'});
              if (replacing) {forgetPhoto(replacing.id);body.photos.splice(body.photos.indexOf(replacing),1,photo);}
              else body.photos.push(photo);
            }
            mark();draw('photos');
          });
        }});
      return el('label',{class:'pi-btn pi-picker'+(camera?' pi-primary':'')},text,input);
    }
    async function refreshPhotos() {
      const r=await call('get',{id});
      for (const a of r.photos||[]) if (attachments.has(a.id)) attachments.get(a.id).url=a.url;
      draw('photos');
    }
    function capture() {
      const p=current();
      const choose=field('Project',{site},'site',v=>{site=v;draw('project');},{
        'data-pi':'project',disabled:dirty||!!version,choices:[['','Select a project'],...(version?writable:creatable).map(p=>[p.site_id,p.name])]});
      if (!p) return [card(choose)];
      return [card(row(title('Inspection details'),badge(ctx.name||'Inspector')),
        box('grid',choose,field('Inspection date',body,'date',mark,{type:'date',required:true}),
          field('Location',body,'location',mark,{placeholder:'Building, area or work zone',maxlength:200,required:true})),
        field('Inspector notes',body,'notes',mark,{multiline:true,maxlength:1500,placeholder:'Add relevant context for this visit.'})),
        card(row(el('h3',{tabindex:-1,'data-pi':'photos'},'Photo evidence'),badge(body.photos.length+' / '+p.max_files)),
          hint('JPEG, PNG or WebP up to '+p.max_mb+' MB each. Save the draft to upload photos.'),
          group(picker('Take photo',true),picker('Choose photos'),version>0 && button('Refresh evidence links',refreshPhotos)),
          box('gallery',body.photos.map((photo,i)=>{
            const a=attachments.get(photo.id);
            const pending=jobs.some(j=>j.photo_id===photo.id&&pendingJob(j));
            return box('tile',photoView(photo.id,i),el('span',{'data-upload':i,role:'status'},a?.state||'Unavailable'),
              field('Photo '+(i+1)+' notes',photo,'note',mark,{maxlength:500}),
              group(picker('Replace',false,photo),
                button('Remove',async()=>{
                  if (!await ask('Remove photo','Remove photo '+(i+1)+' from the draft and unlink it from any findings? Check affected findings before issue.','Remove photo')) return;
                  forgetPhoto(photo.id);body.photos.splice(i,1);mark();draw('photos');
                },'danger'),
                a?.file && a.state.startsWith('Upload failed') && button('Retry upload',saveAndShow),
                p.ai_enabled && button(pending?'Analysing…':jobs.some(j=>j.photo_id===photo.id)?'Analyse again':'Analyse',()=>analyse([photo]),'',{disabled:pending})));
          })),
          p.ai_enabled ? group(button('Analyse photos',()=>analyse(body.photos.filter(a=>!jobs.some(j=>j.photo_id===a.id&&pendingJob(j)))),'',{disabled:!body.photos.length||body.photos.every(a=>jobs.some(j=>j.photo_id===a.id&&pendingJob(j)))}),
            hint('Saves your draft first. Continue with manual findings while analysis runs.')) :
            hint('Analysis is unavailable for this project. Add findings manually in Review.'))];
    }
    function suggestions() {
      const results=[];
      const readable=jobs.filter(linked);
      if (!readable.length&&!jobError) return results;
      results.push(row(title('Photo analysis'),button('Check results',async()=>{polls=0;await refreshJobs();draw('results');})));
      if (jobError) results.push(el('p',{role:'alert'},jobError));
      for (const job of readable) {
        const i=body.photos.findIndex(p=>p.id===job.photo_id);
        const label='Photo '+(i+1);
        if (pendingJob(job)) results.push(hint(label+' · Analysis '+job.state+'. You can continue manually.'));
        else if (job.state==='failed') results.push(row(hint(label+' · '+(job.reason||'Analysis failed.')),current().ai_enabled&&button('Retry analysis',()=>analyse([body.photos[i]]))));
        else if (!job.suggestions?.length) results.push(hint(label+' · '+(job.reason||'No suggestions returned. Check the evidence manually.')));
        else for (const s of job.suggestions) {
          const review=body.reviews.find(r=>r.suggestion_id===s.id);
          if (review) {
            results.push(hint(label+' · '+review.disposition+' · '+s.observation));
            continue;
          }
          if (!choices.has(s.id)) choices.set(s.id,{selected:s.actions.map((_,i)=>i),target:''});
          const pick=choices.get(s.id);
          const apply=disposition=>{
            const f=applySuggestion(body,s,pick.selected,disposition,pick.target);
            mark();draw('obs-'+f.id);
          };
          results.push(box('pair',photoView(job.photo_id,i),box('suggestion',
            row(title(label+' · Suggested finding'),badge(s.category)),
            el('strong',null,'Visible observation'),el('p',null,s.observation),
            el('strong',null,'Potential hazard'),el('p',null,s.hazard),s.context && hint('Check on site · ',s.context),
            s.uncertainty && hint('Uncertainty · ',s.uncertainty),
            s.actions.map((a,j)=>check(a,pick.selected.includes(j),on=>{pick.selected=on?[...pick.selected,j]:pick.selected.filter(x=>x!==j);})),
            group(primary('Accept',()=>apply('accepted')),button('Edit',()=>apply('edited')),
              button('Dismiss',()=>{body.reviews.push({suggestion_id:s.id,disposition:'dismissed',finding_id:null});mark();draw('results');})),
            !!body.findings.length && group(field('Merge into',pick,'target',()=>{},{choices:[['','Select a finding'],...body.findings.map((f,k)=>[f.id,'Finding '+(k+1)+' · '+f.observation.slice(0,35)])]}),
              button('Merge',()=>apply('merged'))))));
        }
      }
      return results;
    }
    function finding(f,i) {
      const p=current();
      const changed=()=>{
        for (const r of body.reviews) if (r.finding_id===f.id && r.disposition==='accepted') r.disposition='edited';
        mark();
        if (f.confirmed) {
          f.confirmed=false;
          confirmed.querySelector('input').checked=false;
        }
      };
      const confirmed=check('Include this confirmed finding in the report',f.confirmed,on=>{f.confirmed=on;mark();});
      const rating=badge(risk(f,p.template));
      const rate=()=>{changed();rating.textContent=risk(f,p.template);};
      const levels=labels=>({number:true,choices:[['','Select'],...labels.map((l,k)=>[k+1,(k+1)+' · '+l])]});
      const reviewedIds=new Set(body.reviews.filter(r=>r.finding_id===f.id).map(r=>r.suggestion_id));
      const sourcePhotos=new Set(jobs.filter(job=>job.suggestions?.some(s=>reviewedIds.has(s.id))).map(job=>job.photo_id));
      const source=reviewedIds.size?'From analysis':'Manual';
      const owners=[['','Choose owner'],...p.people.filter(person=>person.can_own).map(person=>[person.id,person.name])];
      return card(row(group(title('Finding '+(i+1)),badge(source)),button('Remove finding',async()=>{
        if (!await ask('Remove finding','Remove this finding and its draft actions? Existing issued reports and actions remain unchanged.','Remove finding')) return;
        body.findings.splice(i,1);
        for (const r of body.reviews) if (r.finding_id===f.id) {r.disposition='dismissed';r.finding_id=null;}
        mark();draw('add-finding');
      },'danger')),
        box(body.photos.length?'pair':'stack',
          !!body.photos.length && box('stack',el('strong',null,'Linked evidence'),
            body.photos.map((photo,j)=>{
              const linked=f.photo_ids.includes(photo.id);
              const isSource=sourcePhotos.has(photo.id);
              return box('evidence',linked && photoView(photo.id,j),
                check('Photo '+(j+1)+(isSource?' · Analysis source':'')+(photo.note?' · '+photo.note:''),linked,on=>{
                  f.photo_ids=on?[...f.photo_ids,photo.id]:f.photo_ids.filter(key=>key!==photo.id);
                  changed();draw('evidence-'+f.id+'-'+j);
                },{'data-pi':'evidence-'+f.id+'-'+j,disabled:isSource}));
            })),
          box('stack',field('Visible observation',f,'observation',changed,{multiline:true,maxlength:1500,'data-pi':'obs-'+f.id}),
            field('Potential hazard',f,'hazard',changed,{multiline:true,maxlength:1500}),
            box('grid',field('Category',f,'category',changed,{choices:[['','Select category'],...categories]}),
              field('Location',f,'location',changed,{maxlength:200})),
            field('Context checked on site',f,'context',changed,{multiline:true,maxlength:1500}),
            box('grid',field('Likelihood',f,'likelihood',rate,levels(['Rare','Unlikely','Possible','Likely','Almost'])),
              field('Severity',f,'severity',rate,levels(['Insignificant','Minor','Significant','Serious','Disaster']))),
            group(el('strong',null,'Risk rating'),rating,hint('Matrix '+p.template.matrix_version)))),
        title('Remedial actions'),
        !!issued && !!f.actions.length && hint('Use Master Action Plan for changes to issued tasks. Keep existing owners, wording and due dates aligned with the current action.'),
        f.actions.map((a,k)=>box('task',field('Action '+(k+1),a,'description',changed,{multiline:true,maxlength:1000,'data-pi':'action-'+a.id}),
          box('grid',field('Action owner',a,'owner_id',changed,{choices:owners}),field('Due date',a,'due_date',changed,{type:'date'}),
            button('Remove action',()=>{f.actions.splice(k,1);changed();draw('add-'+f.id);},'danger')))),
        button('Add action',()=>{const a=action('');f.actions.push(a);changed();draw('action-'+a.id);},'',{'data-pi':'add-'+f.id,disabled:f.actions.length>=20}),
        box('confirm',confirmed));
    }
    function review() {
      const add=()=>{
        const f={id:uuid(),photo_ids:[],observation:'',hazard:'',category:'',context:'',location:body.location,
          likelihood:null,severity:null,confirmed:false,actions:[]};
        body.findings.push(f);mark();draw('obs-'+f.id);
      };
      return [row(title('Review findings'),primary('Add finding',add,{'data-pi':'add-finding',disabled:body.findings.length>=100})),
        hint('Check the evidence, rate each finding and assign actions. Edits clear confirmation. Only confirmed findings and their actions appear in the report.'),
        el('div',{class:'pi-suggestions',tabindex:-1,'data-pi':'results'},suggestions()),
        ...body.findings.map(finding),
        !body.findings.length && card(hint('No findings added. You can also issue an inspection with no findings.')),
        el('details',{class:'pi-card'},el('summary',null,'Site ratings and manual statistics'),
          hint('Leave missing values blank. Unassessed topics remain separate from N/A.'),
          box('grid',topics.map(k=>field(k,body.ratings,k,v=>{if (!v) delete body.ratings[k];else if (v!=='N/A') body.ratings[k]=Number(v);mark();},
            {choices:[['','Unassessed'],['1','1 · Not compliant'],['3','3 · Partial'],['5','5 · Compliant'],['N/A','N/A']]}))),
          title('Manual statistics'),box('grid',field('Period start',body,'period_start',mark,{type:'date'}),field('Period end',body,'period_end',mark,{type:'date'})),
          box('grid',Object.entries(metrics).map(([k,label])=>field(label,body.metrics,k,v=>{if (v===null) delete body.metrics[k];mark();},{type:'number',min:0,step:k==='training_hours'?'any':1,number:true}))))];
    }

    function recipient(person) {
      const r=body.recipients.find(x=>x.user_id===person.id);
      const key='recipient-'+person.id;
      return line(check(person.name,!!r,on=>{
        if (on) body.recipients.push({user_id:person.id,channels:[]});
        else body.recipients=body.recipients.filter(x=>x!==r);
        mark();draw(key);
      },{'data-pi':key,disabled:!r&&body.recipients.length>=25}),
      r && group(['email','whatsapp'].map(c=>{
        const selected=r.channels.includes(c);
        const allowed=person[c+'_ok'];
        return check(channels[c]+(allowed?'':' unavailable'),selected,on=>{
          r.channels=on?[...r.channels,c]:r.channels.filter(k=>k!==c);
          mark();draw(key+c);
        },{'data-pi':key+c,disabled:!selected&&!allowed});
      })));
    }
    function summary() {
      const p=current();
      const owners=new Set(tasks(body).map(a=>a.owner_id));
      const names=[...owners].filter(k=>!body.recipients.some(r=>r.user_id===k)).map(k=>{
        const person=member(p,k), channel=person?.owner_channel;
        const external=channel && channel!=='in_app'?' · '+channels[channel]+(person[channel+'_ok']?'':' unavailable'):'';
        return hint(person?.name||'Owner required',' · Assigned actions in My Work',external);
      });
      return box('stack',el('strong',null,'Report recipients'),
        body.recipients.map(r=>hint(member(p,r.user_id)?.name||'Unavailable recipient',' · ',['My Work',...r.channels.map(c=>channels[c])].join(', '))),
        el('strong',null,'Action-only access'),names.length?names:hint('No additional owners'));
    }
    async function prepare() {
      await save();
      if (version===issued) throw Error('This version was already issued. Change your draft before preparing another revision.');
      preview=null;
      notice('Preparing the private PDF…');
      const r=await call('preview',{id,version});
      if (!privateUrl(r.url)||!r.id||r.findings!==approved(body).length||r.actions!==tasks(body).length)
        throw Error('The preview could not be matched to this draft. Refresh the saved draft before issuing.');
      preview={...r,version};
      notice('Report prepared. Open the PDF and review it before sending.');
      draw('preview');
    }
    async function send() {
      const p=preview;
      if (!p?.opened||dirty||version!==p.version||!current()?.can_issue||validate(body,current()).length) return;
      const message=p.reference+' · Revision '+p.revision+' includes '+count(p.findings,'finding')+' and '+count(p.actions,'action')+'. Publish to '+count(body.recipients.length,'recipient')+' and notify action owners?';
      if (!await ask('Issue this inspection report?',message,'Issue and send','Back to review',false)) return;
      if (preview!==p||dirty||version!==p.version) throw Error('The draft changed. Prepare a new preview.');
      notice('Waiting for the server to confirm issue…');
      const result=await call('issue',{id,version,preview_id:p.id});
      if (!result.id) throw Error('Issue was not confirmed. Check the reports list before retrying.');
      reset();
      display(card(heading('Report issued'),hint(p.reference,' · Revision ',p.revision),group(button('Photo inspections',register),primary('Open issued report',()=>detail('report',result.id)))));
      await detail('report',result.id);
      notice('Report issued. Check the delivery status below.');
    }
    function delivery() {
      const p=current();
      const people=p.people.filter(x=>x.can_receive);
      const stale=body.recipients.filter(r=>!people.some(person=>person.id===r.user_id));
      const errors=validate(body,p);
      const excluded=body.findings.length-approved(body).length;
      const template=preview?.template||p.template;
      return [
        card(row(title('Report recipients'),badge(body.recipients.length+' / 25')),
          hint('Each recipient gets the full report in My Work. Choose any additional channels below. Photos and findings stay in AURIS 360.'),
          people.length ? people.map(recipient):hint('No eligible recipients for this project.'),
          stale.map(r=>line('Recipient no longer available',button('Remove recipient',()=>{body.recipients=body.recipients.filter(x=>x!==r);mark();draw();})))),
        card(row(title('Preview and send'),badge(template.name+' · v'+template.version)),
          hint(p.name,' · ',body.location,' · ',body.date,' · ',template.paper,' landscape'),
          group(badge(count(approved(body).length,'confirmed finding'),true),badge(count(tasks(body).length,'action'),true)),
          excluded>0 && hint(count(excluded,'unconfirmed finding')+' excluded. Check Review before sending.'),
          !approved(body).length && hint('This report will have no findings.'),
          summary(),
          errors.length ? el('ul',{class:'pi-errors'},errors.map(s=>el('li',null,s))) : null,
          !p.can_issue && hint('Only an authorised issuer can send this report.'),
          group(button(preview?'Refresh preview':'Preview report',prepare,'',{disabled:!!errors.length})),
          preview && box('confirm',el('strong',{'data-pi':'preview',tabindex:-1},preview.reference,' · Revision ',preview.revision),
            hint('The PDF preserves this version. Any edits require another preview.'),
            group(anchor('Open preview PDF',preview.url,event=>{
              if (!valid()||dirty||!preview) {event.preventDefault();return;}
              preview.opened=true;
              const sendBtn=content.querySelector('[data-pi="send"]');
              if (sendBtn && p.can_issue) sendBtn.disabled=false;
            }),p.can_issue && primary('Send report',send,{'data-pi':'send',disabled:!preview.opened}))))];
    }
    async function saveAndShow() {
      try {await save();}
      finally {if (valid()) draw('save');}
    }
    function draw(next='top') {
      if (!valid()) return;
      const p=current();
      const labels=['Capture','Review','Send'];
      const go=i=>{step=i;draw();};
      const openDetails=content.querySelector('details[open]');
      display(row(heading('Photo inspection'),group(button('Inspections',register),
        version>0&&button('Reload draft',()=>open(id)))),
        el('nav',{class:'pi-steps','aria-label':'Inspection steps'},labels.map((text,i)=>
          button(text,()=>go(i),'',{'aria-label':text,'aria-current':step===i?'step':null,disabled:!p&&i>0}))),
        ...(step===0?capture():step===1?review():delivery()),
        box('footer',el('span',{class:'pi-save-state',role:'status'},dirty?'Unsaved changes':version?'Saved draft '+version:'New inspection'),
          group(step>0&&button('Back',()=>go(step-1)),button('Save draft',saveAndShow,'',{'data-pi':'save',disabled:!p}),
            step<2 && primary(step===0?'Review findings':'Preview and send',()=>go(step+1),{disabled:!p}))));
      if (openDetails && step===1) content.querySelector('details').open=true;
      if (busy) content.dataset.nextFocus=next;else focus(next);
    }
    const start=()=>ctx.report_id ? detail('report',ctx.report_id) : ctx.action_id ? detail('action',ctx.action_id) : register();
    display(card(heading('Photo inspections'),group(back(),button('Retry',start))));
    operation(start);
    return dispose;
  }
  if (typeof module!=='undefined' && module.exports) module.exports={blank,risk,validate,applySuggestion,privateUrl,mount};
  else host.AurisPhotoInspections={mount};
})(typeof window!=='undefined'?window:globalThis);
