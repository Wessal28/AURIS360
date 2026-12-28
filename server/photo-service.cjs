'use strict';
const { requireMfa } = require('./mfa.cjs');
const { ensure, id } = require('./photo-validation.cjs');
const bucket='photo-inspections';
const baseURL=()=>String(process.env.SUPABASE_URL||'').replace(/\/$/,'');
const enabled=()=>process.env.AURIS_PHOTO_INSPECTIONS==='true';
function capabilities() {
  const e=process.env;
  return {
    ai: !!(e.OPENAI_API_KEY && e.PHOTO_VISION_MODEL && e.CRON_SECRET),
    email: !!(e.CRON_SECRET && e.APP_BASE_URL && (e.RESEND_API_KEY && e.EMAIL_FROM || e.SMTP_HOST && e.SMTP_USER && e.SMTP_PASS)),
    whatsapp: !!(e.CRON_SECRET && e.APP_BASE_URL && e.WHATSAPP_ACCESS_TOKEN && e.WHATSAPP_APP_SECRET && e.PHOTO_WHATSAPP_TEMPLATE)
  };
}
async function request(path, {token,method='GET',data,raw,type,timeout=12000}={}) {
  const base=baseURL(), service=process.env.SUPABASE_SERVICE_KEY;
  ensure(base&&service,'Inspection service is not configured.',503);
  const response=await fetch(base+path,{
    method,redirect:'error',signal:AbortSignal.timeout(timeout),
    headers:{apikey:token?(process.env.SUPABASE_ANON_KEY||service):service,Authorization:'Bearer '+(token||service),
      ...(data?{'Content-Type':'application/json'}:{}),...(type?{'Content-Type':type,'x-upsert':'false'}:{})},
    body:data?JSON.stringify(data):raw
  });
  if (!response.ok) {
    const code=response.status;
    const messages={401:'Please sign in again.',403:'Access to this inspection is restricted.',404:'The inspection or its setup is unavailable.',409:'The inspection changed. Reopen it and preview the latest version.',400:'Check the inspection details, recipients and assignments.',422:'Check the required fields, evidence and action owners.'};
    ensure(false,messages[code]||'The inspection service could not complete the request.',messages[code]?code:503);
  }
  return response;
}
async function authenticate(req) {
  const token=/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'')?.[1];
  ensure(token,'Please sign in.',401);
  const user=await (await request('/auth/v1/user',{token})).json();
  id(user.id);
  await requireMfa({base:baseURL(), key:process.env.SUPABASE_ANON_KEY||process.env.SUPABASE_SERVICE_KEY,token,user});
  return {
    actor:user.id,
    async get(path) {
      return (await request('/rest/v1'+path,{token})).json();
    },
    async allowed(module_key,access_action='view'){
      return (await (await request('/rest/v1/rpc/user_access_allowed',{method:'POST',token,data:{module_key,access_action}})).json())===true;
    },
    async aiAllowed(){
      const rows=await (await request('/rest/v1/profiles?select=role&id=eq.'+user.id+'&status=eq.active',{token})).json();
      return ['sephs_admin','admin','hse_manager','hse_officer'].includes(rows[0]?.role);
    }
  };
}
function command(actor=null,company=null) {
  return async (op,args={})=>(await request('/rest/v1/rpc/photo_inspection_command',{
    method:'POST',data:{p_op:op,p_args:args,p_actor:actor,p_company_id:company},timeout:20000
  })).json();
}
function storagePath(path) {
  ensure(typeof path==='string'&&/^[\da-f-]{36}\/[\da-f-]{36}\/[\da-f-]{36}(\.source)?\.(jpg|png|webp|pdf)$/.test(path),'Invalid file reference.');
  return bucket+'/'+path;
}
async function signed(path,upload=false){
  const route='/object/'+(upload?'upload/':'')+'sign/'+storagePath(path);
  const reply=await (await request('/storage/v1'+route,{method:'POST',data:upload?{}:{expiresIn:300}})).json();
  const url=new URL(baseURL()+'/storage/v1'+(upload?reply.url:reply.signedURL));
  ensure(url.origin===new URL(baseURL()).origin&&url.searchParams.has('token')&&url.pathname==='/storage/v1'+route,'Private file access failed.',503);
  return url.href;
}
async function read(path,limit=20*1024*1024) {
  const r=await request('/storage/v1/object/authenticated/'+storagePath(path));
  ensure(Number(r.headers.get('content-length')||0)<=limit,'Image exceeds the project file size limit.');
  const content=Buffer.from(await r.arrayBuffer());
  ensure(content.length>0&&content.length<=limit,'Image is missing or too large.');
  return content;
}
async function put(path,raw,type) {
  await request('/storage/v1/object/'+storagePath(path),{method:'POST',raw,type,timeout:25000});
}
async function remove(path) {
  storagePath(path);
  await request('/storage/v1/object/'+bucket,{method:'DELETE',data:{prefixes:[path]}});
}
async function normalise(image,ext) {
  const sharp=require('sharp');
  const src=sharp(image,{failOn:'warning',limitInputPixels:50000000});
  const info=await src.metadata();
  ensure(info.format===(ext==='jpg'?'jpeg':ext) && (info.pages||1)===1,'Choose a still JPEG, PNG or WebP image.');
  return src.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true})
    .flatten({background:'#fff'}).jpeg({quality:85}).toBuffer();
}
module.exports={enabled,capabilities,authenticate,command,signed,read,put,remove,request,normalise};
