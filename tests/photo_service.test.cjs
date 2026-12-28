'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const sharp=require('sharp');
const service=require('../server/photo-service.cjs');
const api=require('../api/photo-inspections.js');
const {handle,checkInput}=api._test;
const worker=require('../server/photo-worker.cjs');
const {validateSnapshot}=require('../server/photo-validation.cjs');
const uid=()=>crypto.randomUUID();
const company_id=uid(),site_id=uid(),actor=uid(),id=uid(),photo_id=uid(),owner_id=uid();
const request=(op,args={})=>({body:{op,company_id,...args},headers:{}});
const draft=()=>({date:'2026-12-02',location:'Workshop',photos:[],findings:[],reviews:[],recipients:[]});
function env(t,settings){
  const original=process.env;
  process.env={...settings};
  t.after(()=>{process.env=original;});
}
function setup(t,delegate,allowed=async()=>true) {
  t.mock.method(service,'enabled',()=>true);
  t.mock.method(service,'authenticate',async()=>({actor,allowed,aiAllowed:async()=>true}));
  t.mock.method(service,'command',(u,c)=>{
    assert.equal(u,actor);assert.equal(c,company_id);return delegate;
  });
}
test('pilot off returns no discovery data and worker cannot be invoked by a user',async t=>{
  env(t,{CRON_SECRET:'cron'});
  t.mock.method(global,'fetch',()=>assert.fail('no network needed'));
  assert.deepEqual(await handle(request('projects')),{projects:[]});
  assert.deepEqual(await handle(request('list')),{drafts:[],actions:[],reports:[]});
  await assert.rejects(handle(request('get',{id})),{status:403});
  const cron=require('../api/process-photo-inspections');
  const res={setHeader(){},status(code){this.code=code;return this;},json(x){return x;}};
  await cron({headers:{}},res);
  assert.equal(res.code,401);
  assert.deepEqual(await cron({headers:{authorization:'Bearer cron'}},res),{enabled:false});
});
test('strict browser inputs reject worker commands, forged actor, risk, delivery overrides and invalid evidence',()=>{
  for(const [op,args] of [['claim_job',{}],['prepare',{}],['projects',{p_actor:actor}],['issue',{id,preview_id:uid(),version:1,enabled_owner_channels:['email']}],
    ['get',{id:'../'}],['save',{id,version:0,site_id,body:{...draft(),date:'2026-02-29'}}]]) {
    assert.throws(()=>checkInput(request(op,args).body),{status:400});
  }
  const f={id:uid(),confirmed:true,photo_ids:[],actions:[],observation:'Box',hazard:'Obstacle',category:'Access',likelihood:2,severity:3};
  const input=findings=>checkInput(request('save',{id,version:0,site_id,body:{...draft(),findings}}).body);
  input([f]);
  for(const change of [{risk:2},{photo_ids:[photo_id]},{severity:0},{likelihood:6},{category:'Invalid'}])assert.throws(()=>input([{...f,...change}]),{status:400});
  const snapshot={template:{},body:{...draft(),findings:[{...f,risk:6,band:'Low'}]}};
  validateSnapshot(snapshot);
  snapshot.body.findings[0].risk=4;
  assert.throws(()=>validateSnapshot(snapshot),/Risk rating/);
});
test('caller session and active MFA gate precede all service-only commands',async t=>{
  env(t,{SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_KEY:'service-fixture',SUPABASE_ANON_KEY:'anon-fixture',AURIS_PHOTO_INSPECTIONS:'true'});
  const req=request('projects');
  await assert.rejects(handle(req),{status:401});
  const token=aal=>'Bearer header.'+Buffer.from(JSON.stringify({sub:actor,aal})).toString('base64url')+'.fixture';
  let commands=0;
  t.mock.method(global,'fetch',async(url,options)=>{
    if(url.endsWith('/photo_inspection_command')){
      commands++;assert.equal(options.headers.apikey,'service-fixture');
      assert.deepEqual(JSON.parse(options.body),{p_actor:actor,p_company_id:company_id,p_op:'projects',p_args:{}});
      return Response.json({projects:[]});
    }
    assert.equal(options.headers.apikey,'anon-fixture');assert.equal(options.headers.Authorization,req.headers.authorization);
    if(url.endsWith('/user'))return Response.json({id:actor});
    if(url.endsWith('/auris_mfa_status'))return Response.json({required:true});
    assert.ok(url.endsWith('/user_access_allowed'));return Response.json(true);
  });
  req.headers.authorization=token('aal1');
  await assert.rejects(handle(req),{status:403});assert.equal(commands,0);
  req.headers.authorization=token('aal2');
  assert.deepEqual(await handle(req),{projects:[]});assert.equal(commands,1);
});
test('an action owner does not receive the report list or report file',async t=>{
  setup(t,async op=>{assert.equal(op,'list');return {drafts:[id],reports:[id],actions:[owner_id]};},async key=>key==='actions');
  assert.deepEqual(await handle(request('list')),{reports:[],drafts:[],actions:[owner_id]});
  await assert.rejects(handle(request('report',{id})),{status:403});
});
test('private storage signs exact paths only and keeps a short read expiry',async t=>{
  env(t,{SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_KEY:'fixture'});
  const file=company_id+'/'+id+'/'+photo_id+'.jpg';
  let mismatch=false;
  t.mock.method(global,'fetch',async(url,{body})=>{
    const path=new URL(url).pathname.replace('/storage/v1','');
    assert.deepEqual(JSON.parse(body),path.includes('/upload/')?{}:{expiresIn:300});
    const link=path+(mismatch?'x':'')+'?token=testing';
    return Response.json({url:link,signedURL:link});
  });
  assert.match(await service.signed(file),/object\/sign\/photo-inspections/);
  assert.match(await service.signed(file,true),/object\/upload\/sign\/photo-inspections/);
  await assert.rejects(service.signed('../'+file),/Invalid file/);
  mismatch=true;await assert.rejects(service.signed(file),/Private file/);
});
test('camera image is rotated, metadata stripped, and attached only after digest verification',async t=>{
  const raw=await sharp({create:{width:40,height:30,channels:3,background:'#ccc'}}).withMetadata({orientation:6}).jpeg().toBuffer();
  const args={id,photo_id,size:raw.length,digest:crypto.createHash('sha256').update(raw).digest('hex'),ext:'jpg'};
  let written=0,attached;
  setup(t,async(op,input)=>{
    if(op==='get')return {site_id};
    if(op==='projects')return {projects:[{site_id,can_edit:true,max_mb:2}]};
    assert.equal(op,'attach');attached=input;return {id:photo_id,path:input.path};
  });
  t.mock.method(service,'signed',async path=>path);
  t.mock.method(service,'read',async()=>raw);
  t.mock.method(service,'put',async(p,buf,type)=>{
    written++;assert.equal(type,'image/jpeg');
    const metadata=await sharp(buf).metadata();
    assert.equal(metadata.width,30);assert.equal(metadata.height,40);assert.equal(metadata.exif,undefined);
  });
  await assert.rejects(handle(request('attach',{...args,digest:'0'.repeat(64)})),/did not match/);
  assert.equal(written,0);
  const link=await handle(request('upload',args));
  const result=await handle(request('attach',args));
  assert.equal(link.url,attached.original_path);
  assert.equal(result.url,attached.path);assert.equal(result.id,photo_id);assert.equal(written,1);
});
test('offline provider cannot block draft receipt or be advertised as an owner channel',async t=>{
  env(t,{});
  setup(t,async op=>{
    if(op==='projects')return {projects:[{ai_enabled:true,people:[{owner_channel:'email',email_ok:true}]}]};
    if(op==='save')return {version:2,id,site_id,photos:[{id:photo_id,path:'private'}]};
    return {body:{...draft(),recipients:[{user_id:actor,channels:['email']}]}};
  });
  const {projects}=await handle(request('projects'));
  assert.equal(projects[0].ai_enabled,false);assert.equal(projects[0].people[0].owner_channel,'in_app');
  const saved=await handle(request('save',{id,site_id,body:draft(),version:1}));
  assert.equal(saved.version,2);assert.deepEqual(saved.photos,[]);
  await assert.rejects(handle(request('issue',{id,version:2,preview_id:uid()})),{status:409});
});
test('real PDF preview is reused on repeat, and issue and report reference the same stored object',async t=>{
  env(t,{});
  const body=draft();
  const snapshot={reference:'PI-0001',project:'Test',revision:1,issuer:'Test User',submitted_date:body.date,
    template:{paper:'A4',name:'Example',version:'01',form_ref:'R 19.01',matrix_version:'v1',thresholds:[5,10,15,20]},body};
  let rendered=0,preview;
  setup(t,async(op,args)=>{
    if(op==='snapshot')return {site_id,snapshot,preview};
    if(op==='prepare')return preview={id:args.preview_id,path:args.path,snapshot:args.snapshot};
    if(op==='get')return {body};
    if(op==='issue'){
      assert.deepEqual(args,{id,version:1,preview_id:preview.id,enabled_owner_channels:[]});
      return {id:preview.id};
    }
    assert.equal(op,'report');assert.equal(args.id,preview.id);return {path:preview.path,id:preview.id};
  });
  t.mock.method(service,'put',async(path,buf,type)=>{
    assert.equal(type,'application/pdf');assert.equal(buf.subarray(0,4).toString(),'%PDF');rendered++;
  });
  t.mock.method(service,'signed',async path=>'private:'+path);
  const first=await handle(request('preview',{id,version:1}));
  assert.deepEqual(await handle(request('preview',{id,version:1})),first);
  const {id:report}=await handle(request('issue',{id,version:1,preview_id:first.id}));
  assert.equal((await handle(request('report',{id:report}))).url,first.url);
  assert.equal(rendered,1);
});
test('analysis rejects invented evidence, ratings, or owner assignment and supports insufficient evidence',()=>{
  const suggestion={photo_id,observation:'Box',hazard:'Possible obstruction',category:'Access',context:'Confirm route',uncertainty:'Limited view',actions:['Check access']};
  const parse=changes=>worker.suggestions({reason:'',suggestions:[{...suggestion,...changes}]},photo_id);
  assert.ok(parse({}).suggestions[0].id);
  for(const field of [{photo_id:uid()},{owner_id},{risk:3},{category:'Other text'}])assert.throws(()=>parse(field));
  assert.equal(worker.suggestions({reason:'No usable image',suggestions:[]},photo_id).suggestions.length,0);
});
test('policy deferrals, disabled messages and ambiguous sends stay distinct, notice contains no findings',async t=>{
  env(t,{APP_BASE_URL:'https://example.invalid',CRON_SECRET:'cron',RESEND_API_KEY:'demo',EMAIL_FROM:'sender@example.invalid'});
  let policy={allowed:false},result,attempts=0;
  const call=async(op,args)=>{
    if(op==='claim_delivery')return {id,attempt:1,user_id:actor,company_id,channel:'email',scope:'action',address:'example@example.invalid',description:'INTERNAL'};
    assert.equal(op,'finish_delivery');result=args;
  };
  t.mock.method(service,'request',async()=>Response.json(policy));
  t.mock.method(global,'fetch',async(url,{body})=>{
    attempts++;assert.doesNotMatch(body,/INTERNAL/);assert.match(body,/goto=work/);
    return new Response('',{status:502});
  });
  await worker.processDelivery(call,'email');assert.equal(result.state,'failed');
  policy={allowed:true,deliver_after:new Date(Date.now()+3600000).toISOString()};
  await worker.processDelivery(call,'email');assert.equal(result.state,'deferred');assert.equal(attempts,0);
  policy={allowed:true};
  await worker.processDelivery(call,'email');assert.equal(result.state,'unknown');assert.equal(attempts,1);
});

test('only verified Resend and WhatsApp callbacks reach the inspection delivery ledger',async t=>{
  const secret=crypto.randomBytes(32);
  env(t,{AURIS_PHOTO_INSPECTIONS:'true',SUPABASE_URL:'https://example.invalid',SUPABASE_SERVICE_KEY:'fixture',
    RESEND_WEBHOOK_SECRET:'whsec_'+secret.toString('base64'),WHATSAPP_APP_SECRET:secret.toString('hex')});
  const calls=[];
  t.mock.method(global,'fetch',async(url,{method,body})=>{
    if(method==='PATCH')return Response.json([]);
    assert.ok(url.endsWith('/rpc/photo_inspection_command'));
    calls.push(JSON.parse(body));return Response.json({});
  });
  const res={status(code){this.code=code;return this;},json(x){return x;}};
  const email=JSON.stringify({type:'email.delivered',data:{email_id:id}});
  const ts=String(Math.floor(Date.now()/1000));
  const signature=crypto.createHmac('sha256',secret).update('msg1.'+ts+'.'+email).digest('base64');
  const meta=JSON.stringify({entry:[{changes:[{value:{statuses:[{id,status:'failed'}]}}]}]});
  const mac=crypto.createHmac('sha256',secret.toString('hex')).update(meta).digest('hex');
  for(const [handler,body,headers] of [
    [require('../api/resend-webhook'),email,{'svix-id':'msg1','svix-timestamp':ts,'svix-signature':'v1,'+signature}],
    [require('../api/whatsapp-webhook'),meta,{'x-hub-signature-256':'sha256='+mac}]
  ]){
    await handler({method:'POST',headers,body:body+' '},res);
    assert.equal(res.code,401);
    await handler({method:'POST',headers,body},res);
    assert.equal(res.code,200);
  }
  assert.deepEqual(calls.map(c=>c.p_args),[
    {channel:'email',provider_ref:id,state:'delivered'},{channel:'whatsapp',provider_ref:id,state:'failed'}]);
  assert.ok(calls.every(c=>c.p_op==='delivery_event'&&c.p_actor===null&&c.p_company_id===null));
});
