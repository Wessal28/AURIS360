'use strict';
const crypto=require('node:crypto');
const svc=require('../server/photo-service.cjs');
const {ensure,keys,id,draft,validateSnapshot}=require('../server/photo-validation.cjs');
const operations={
  projects:'',list:'',get:'id',save:'id site_id version body',upload:'id photo_id ext size digest',attach:'id photo_id ext size digest',
  analyse:'id photo_id',jobs:'id',preview:'id version',issue:'id version preview_id',report:'id',action:'id',retry:'id'
};
function checkInput(data) {
  const {op,company_id,...args}=data;
  ensure(typeof op==='string'&&Object.hasOwn(operations,op),'Unknown photo inspection operation.');
  id(company_id);
  keys(args,operations[op]);
  for(const k of operations[op].split(' ').filter(Boolean)) {
    ensure(Object.hasOwn(args,k),'Missing inspection information.');
    if(k==='id'||k.endsWith('_id')) id(args[k]);
    if(k==='version') ensure(Number.isSafeInteger(args.version)&&args.version>=0);
  }
  if(op==='save') draft(args.body);
  return {op,company_id,args};
}
function checkChannels(body) {
  const caps=svc.capabilities();
  for(const person of body.recipients||[]) for(const channel of person.channels)
    ensure(caps[channel],'That delivery channel is unavailable. Review the recipients.',409);
}
async function withPhotos(result) {
  if(!result.photos) return result;
  const photos=await Promise.all(result.photos.map(async p=>({id:p.id,url:await svc.signed(p.path)})));
  return {...result,photos};
}
async function upload(op,a,call,company,actor) {
  const [record,{projects}]=await Promise.all([call('get',{id:a.id}),call('projects')]);
  const project=projects.find(p=>p.site_id===record.site_id);
  ensure(project?.can_edit,'Photo uploads are restricted.',403);
  ensure(['jpg','png','webp'].includes(a.ext) && Number.isSafeInteger(a.size) && a.size>0 && a.size<=project.max_mb*1048576 &&
    typeof a.digest==='string'&&/^[a-f0-9]{64}$/.test(a.digest),'Check the image type and file size.');
  const already=record.photos?.find(p=>p.id===a.photo_id);
  if(already) return {id:already.id,url:await svc.signed(already.path),attached:true};
  // Bind the private write-once path to the authorised request, even on retry.
  const nonce=crypto.createHash('sha256').update(JSON.stringify([actor,company,a.id,a.photo_id,a.digest])).digest('hex')
    .slice(0,32).replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12})$/,'$1-$2-4$3-8$4-$5');
  const prefix=company+'/'+a.id+'/'+nonce, original=prefix+'.source.'+a.ext, image=prefix+'.jpg';
  if(op==='upload') return {url:await svc.signed(original,true)};
  const raw=await svc.read(original,a.size);
  ensure(raw.length===a.size && crypto.createHash('sha256').update(raw).digest('hex')===a.digest,'The uploaded image did not match the selected file.');
  const jpeg=await svc.normalise(raw,a.ext);
  try {await svc.put(image,jpeg,'image/jpeg');}
  catch(e) {
    // A previous attempt may have uploaded the exact file but lost its receipt.
    if(![400,409].includes(e.status)||!(await svc.read(image)).equals(jpeg))throw e;
  }
  const result=await call('attach',{id:a.id,photo_id:a.photo_id,path:image,original_path:original});
  if(result.path!==image) await Promise.allSettled([svc.remove(image),svc.remove(original)]);
  return {id:result.id,url:await svc.signed(result.path)};
}
async function preview(args,call,auth) {
  const record=await call('snapshot',{id:args.id,version:args.version});
  validateSnapshot(record.snapshot);
  let result=record.preview;
  if(!result){
    const {renderReport}=require('../server/photo-report.cjs');
    if(record.site_id && record.snapshot.body.period_start && await auth.allowed('events','export') && await auth.allowed('events.register','export')) {
      const {aggregates}=require('../server/photo-aggregates.cjs');
      const get=path=>auth.get(path+'&company_id=eq.'+args.company_id);
      Object.assign(record.snapshot,await aggregates(record.snapshot.body,record.site_id,get,args.company_id));
    }
    const assets=new Map(),needed=new Set(record.snapshot.body.findings.flatMap(f=>f.photo_ids));
    for(const photo of record.photos||[]) if(needed.has(photo.id)) assets.set(photo.id,await svc.read(photo.path));
    ensure(assets.size===needed.size,'Evidence is missing. Review the linked photos.',409);
    const pdf=await renderReport(record.snapshot,assets);
    const preview_id=crypto.randomUUID();
    const path=args.company_id+'/'+args.id+'/'+preview_id+'.pdf';
    await svc.put(path,pdf,'application/pdf');
    try {
      result=await call('prepare',{id:args.id,version:args.version,preview_id,path,snapshot:record.snapshot});
    } catch(e) {
      // Never delete on ambiguous timeouts. The commit may have succeeded.
      if([400,403,409,422].includes(e.status)) await svc.remove(path).catch(()=>{});
      throw e;
    }
    if(result.path!==path)await svc.remove(path).catch(()=>{});
  }
  const {reference,revision,template,body}=result.snapshot;
  return {id:result.id,url:await svc.signed(result.path),reference,revision,template,findings:body.findings.length,
    actions:body.findings.reduce((n,f)=>n+f.actions.length,0)};
}
async function handle(req) {
  const {op,company_id,args}=checkInput(req.body||{});
  if(!svc.enabled()){
    if(op==='projects') return {projects:[]};
    if(op==='list')return {drafts:[],reports:[],actions:[]};
    ensure(false,'The photo inspection service is not enabled.',403);
  }
  const auth=await svc.authenticate(req);
  const call=svc.command(auth.actor,company_id);
  const mode=op==='save'&&args.version===0?'create':['save','upload','attach','analyse','retry'].includes(op)?'edit':op==='issue'?'approve':'view';
  const [inspection,actions]=await Promise.all([auth.allowed('inspection.custom',mode),auth.allowed('actions')]);
  ensure(op==='action'?actions:op==='list'?inspection||actions:inspection,'Your role does not have access to this inspection.',403);
  if(op==='projects') {
    const {projects}=await call('projects');
    const caps=svc.capabilities(), ai=caps.ai&&await auth.aiAllowed();
    for(const p of projects) {
      p.ai_enabled=!!(ai&&p.ai_enabled);
      for(const person of p.people) {
        person.email_ok=!!(person.email_ok&&caps.email);
        person.whatsapp_ok=!!(person.whatsapp_ok&&caps.whatsapp);
        if(!person[person.owner_channel+'_ok'] || (person.owner_channel==='whatsapp'&&!process.env.PHOTO_WHATSAPP_ACTION_TEMPLATE))
          person.owner_channel='in_app';
      }
    }
    return {projects};
  }
  if(op==='list') {
    const result=await call('list');
    return {reports:inspection?result.reports:[],drafts:inspection?result.drafts:[],actions:actions?result.actions:[]};
  }
  if(op==='upload'||op==='attach') return upload(op,args,call,company_id,auth.actor);
  if(op==='analyse'){
    ensure(svc.capabilities().ai && await auth.aiAllowed(),'Image analysis is unavailable. You can complete the inspection manually.',403);
    return call(op,{...args,model:process.env.PHOTO_VISION_MODEL,prompt_version:'photo-v1'});
  }
  if(op==='preview')return preview({...args,company_id},call,auth);
  if(op==='issue') {
    const caps=svc.capabilities();
    args.enabled_owner_channels=['email','whatsapp'].filter(k=>caps[k]&&(k!=='whatsapp'||!!process.env.PHOTO_WHATSAPP_ACTION_TEMPLATE));
    const record=await call('get',{id:args.id});
    if(record.issued_version!==args.version) {
      checkChannels(record.body);
      if(record.body.findings.some(f=>f.confirmed&&f.actions.length))ensure(actions&&await auth.allowed('actions','create'),'Permission to create actions is required.',403);
    }
  }
  const result=await call(op,args);
  if(op==='report'){
    const {path,...detail}=result;
    return {...detail,url:await svc.signed(path)};
  }
  // A committed draft must return its version even when the signing service is offline.
  if(op==='save')return {...result,photos:[]};
  return ['get','action'].includes(op)?withPhotos(result):result;
}
module.exports=async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).json({error:'POST only'});
  try{return res.status(200).json(await handle(req));}
  catch(e){return res.status(e.status||503).json({error:e.publicMessage||'Could not complete this inspection request. Check your connection and try again.'});}
};
module.exports._test={handle,checkInput,preview};
