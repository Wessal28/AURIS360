'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/user-administration.js'),legacyReset=require('../api/admin-reset-password.js');
const actorId='11111111-1111-4111-8111-111111111111',targetId='22222222-2222-4222-8222-222222222222';
const companyId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',otherCompany='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
function fixture(options={}){
 const actor={id:actorId,company_id:companyId,role:'admin',status:'active',...options.actor};
 const target={id:targetId,company_id:companyId,role:'employee',status:'active',full_name:'Fictional Worker',email:'worker@example.test',phone:'+23051234567',permissions:{access_v1:{people:{edit:false}}},...options.target};
 const profiles=new Map([[actor.id,actor],[target.id,target]]),calls=[];
 const reply=(data,status=200)=>new Response(JSON.stringify(data),{status});
 const fetch=async(url,init={})=>{
  const parsed=new URL(url),path=parsed.pathname,method=init.method||'GET',body=init.body?JSON.parse(init.body):null;
  calls.push({path,method,body,query:parsed.searchParams,headers:init.headers});
  if(path==='/auth/v1/user')return reply(options.invalidSession?{message:'Invalid session'}:{id:actor.id,factors:options.factors||[]},options.invalidSession?401:200);
  if(path==='/rest/v1/rpc/auris_mfa_status')return reply({required:options.mfaRequired||false},options.mfaStatus||200);
  if(path==='/rest/v1/profiles'){
   const id=parsed.searchParams.get('id')?.replace(/^eq\./,''),company=parsed.searchParams.get('company_id')?.replace(/^eq\./,'');
   let rows=[...profiles.values()].filter(p=>(!id||p.id===id)&&(!company||p.company_id===company));
   const email=parsed.searchParams.get('email')?.replace(/^eq\./,'');if(email)rows=rows.filter(p=>p.email===email);
   if(method==='PATCH'){
    if(options.emptyWrite)return reply([]);
    if(!options.ignoreWrite)rows.forEach(p=>Object.assign(p,body));
   }
   return reply(structuredClone(rows));
  }
  if(path==='/auth/v1/admin/users/'+targetId||path==='/auth/v1/admin/users/'+actorId){
   if(options.authFailure)return reply({message:'Account service refused the change'},503);
   return reply({id:path.split('/').at(-1)});
  }
  if(path==='/auth/v1/recover')return reply({});
  throw Error('Unexpected request '+method+' '+path);
 };
 return {actor,target,profiles,calls,fetch,claims:options.claims||{sub:actorId,aal:'aal2'},writes:()=>calls.filter(c=>c.method!=='GET'&&c.path!=='/rest/v1/rpc/auris_mfa_status')};
}
async function invoke(f,body,route=handler,request={}){
 const previousFetch=global.fetch,previous={},vars={SUPABASE_URL:'https://fixture.supabase.co',SUPABASE_SERVICE_KEY:'synthetic-server-key',SUPABASE_ANON_KEY:'synthetic-public-key'};
 global.fetch=f.fetch;for(const [name,value]of Object.entries(vars)){previous[name]=process.env[name];process.env[name]=value;}
 const res={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
 try{await route({method:'POST',headers:{authorization:'Bearer fixture.'+Buffer.from(JSON.stringify(f.claims)).toString('base64url')+'.verified'},body,...request},res);return res;}
 finally{global.fetch=previousFetch;for(const name of Object.keys(vars))if(previous[name]===undefined)delete process.env[name];else process.env[name]=previous[name];}
}
const mutation=(action,extra={})=>({action,user_id:targetId,...extra});
const actions=['update_user','deactivate_user','reactivate_user','delete_user','reset_password','set_password'];

test('every account operation rejects inactive, non-admin and granularly denied actors before any write',async()=>{
 for(const action of actions)for(const actor of [{status:'inactive'},{status:'suspended'},{role:'hse_manager'},{role:'employee'},{permissions:{access_v1:{users:{view:false}}}},{permissions:{access_v1:{users:{[action==='delete_user'?'delete':'edit']:false}}}}]){
  const f=fixture({actor}),r=await invoke(f,mutation(action,{password:'SyntheticTemporary1!'}));assert.equal(r.code,403,action+' '+JSON.stringify(actor));assert.equal(f.writes().length,0);
 }
});
test('foreign, unassigned and protected platform accounts cannot be mutated by company admins',async()=>{
 for(const action of actions)for(const target of [{company_id:otherCompany},{company_id:null},{role:'sephs_admin'}]){
  const f=fixture({target}),r=await invoke(f,mutation(action,{password:'SyntheticTemporary1!'}));assert.ok([403,404].includes(r.code));assert.equal(f.writes().length,0);
 }
});
test('SEPHS administrators can manage a foreign company employee but cannot mutate another platform administrator',async()=>{
 const f=fixture({actor:{role:'sephs_admin'},target:{company_id:otherCompany}}),r=await invoke(f,mutation('deactivate_user'));assert.equal(r.code,200);assert.equal(f.target.status,'inactive');
 const protectedAccount=fixture({actor:{role:'sephs_admin'},target:{role:'sephs_admin'}});assert.equal((await invoke(protectedAccount,mutation('set_password',{password:'SyntheticTemporary1!'}))).code,403);assert.equal(protectedAccount.writes().length,0);
});
test('self status/password/deletion operations and self privilege changes are blocked',async()=>{
 for(const action of actions.filter(a=>a!=='update_user')){
  const f=fixture(),r=await invoke(f,{action,user_id:actorId,password:'SyntheticTemporary1!'});assert.equal(r.code,403);assert.equal(f.writes().length,0);
 }
 for(const changes of [{role:'sephs_admin'},{role:'employee'},{status:'inactive'},{company_id:otherCompany}]){
  const f=fixture(),r=await invoke(f,{action:'update_user',user_id:actorId,...changes});assert.ok(r.code>=400);assert.equal(f.writes().length,0);
 }
 const own=fixture();assert.equal((await invoke(own,{action:'update_user',user_id:actorId,role:'admin',status:'active',full_name:'New Administrator Name'})).code,200);
});
test('profile edits synchronize Auth login and use an allowlist without replacing permissions',async()=>{
 const f=fixture(),before=structuredClone(f.target.permissions),r=await invoke(f,mutation('update_user',{full_name:'Updated Worker',email:'NEW@example.test',phone:'+230 5987 6543',role:'supervisor',status:'active',department:'Operations',permissions:{all:true},must_change_password:false,person_id:actorId}));assert.equal(r.code,200);
 const auth=f.calls.find(c=>c.path==='/auth/v1/admin/users/'+targetId);assert.equal(auth.body.email,'new@example.test');assert.equal(auth.body.email_confirm,true);assert.equal(auth.body.phone,'+23059876543');assert.equal(auth.body.user_metadata.role,'supervisor');assert.equal(auth.body.user_metadata.full_name,'Updated Worker');
 assert.equal(f.target.email,'new@example.test');assert.equal(f.target.phone,'+23059876543');assert.equal(f.target.role,'supervisor');assert.deepEqual(f.target.permissions,before);assert.equal(f.target.person_id,undefined);assert.equal(f.target.must_change_password,undefined);
 assert.ok(f.writes().every(c=>c.headers.Authorization==='Bearer synthetic-server-key'));assert.ok(!JSON.stringify(r.body).includes('synthetic-server-key'));
});
test('invalid role/status/contact changes and privilege escalation fail before any writes',async()=>{
 for(const change of [{role:'sephs_admin'},{role:'invented-role'},{status:'deleted'},{email:'bad-address'},{phone:'123'},{company_id:otherCompany}]){
  const f=fixture(),r=await invoke(f,mutation('update_user',change));assert.ok(r.code>=400);assert.equal(f.writes().length,0);
 }
});
test('deactivation and legacy deletion retain records while blocking Auth and profile access',async()=>{
 for(const action of ['deactivate_user','delete_user']){
  const f=fixture(),r=await invoke(f,mutation(action));assert.equal(r.code,200);assert.equal(f.target.status,'inactive');
  assert.equal(f.writes()[0].path,'/rest/v1/profiles');assert.equal(f.writes()[1].body.ban_duration,'876000h');assert.ok(f.writes().every(c=>c.method!=='DELETE'));assert.ok(f.profiles.has(targetId));
 }
 const restricted=fixture({actor:{permissions:{access_v1:{users:{delete:false,edit:true}}}}});assert.equal((await invoke(restricted,mutation('delete_user'))).code,403);assert.equal(restricted.writes().length,0);
});
test('reactivation restores Auth and profile status and verifies the saved status',async()=>{
 const f=fixture({target:{status:'inactive'}}),r=await invoke(f,mutation('reactivate_user'));assert.equal(r.code,200);assert.equal(f.target.status,'active');assert.equal(f.writes()[0].body.ban_duration,'none');
 for(const options of [{emptyWrite:true},{ignoreWrite:true}]){
  const uncertain=fixture({...options,target:{status:'inactive'}}),result=await invoke(uncertain,mutation('reactivate_user'));assert.equal(result.code,502);assert.equal(result.body.code,'account_save_uncertain');
 }
});
test('email recovery uses the persisted target address and cannot email an arbitrary or foreign address',async()=>{
 const f=fixture(),r=await invoke(f,mutation('reset_password',{email:'attacker@example.test'}));assert.equal(r.code,200);assert.equal(f.writes()[0].path,'/auth/v1/recover');assert.equal(f.writes()[0].body.email,'worker@example.test');
 const arbitrary=fixture();assert.equal((await invoke(arbitrary,{action:'reset_password',email:'attacker@example.test'})).code,404);assert.equal(arbitrary.writes().length,0);
 const foreign=fixture({target:{company_id:otherCompany}});assert.equal((await invoke(foreign,{action:'reset_password',email:'worker@example.test'})).code,404);assert.equal(foreign.writes().length,0);
 const synthetic=fixture({target:{email:'worker@auris.local'}});assert.equal((await invoke(synthetic,mutation('reset_password'))).code,400);assert.equal(synthetic.writes().length,0);
});
test('temporary password and legacy endpoint enforce the same boundary and never return credentials',async()=>{
 for(const route of [handler,legacyReset]){
  const f=fixture(),password=' SyntheticTemporary1! ',r=await invoke(f,mutation('set_password',{password}),route);assert.equal(r.code,200);assert.equal(f.writes()[0].body.must_change_password,true);assert.equal(f.writes()[1].body.password,password);assert.equal(f.writes()[1].body.user_metadata.must_change_password,true);assert.ok(!JSON.stringify(r.body).includes(password));
  for(const actor of [{status:'inactive'},{role:'hse_manager'},{permissions:{access_v1:{users:{edit:false}}}}]){
   const denied=fixture({actor});assert.equal((await invoke(denied,mutation('set_password',{password}),route)).code,403);assert.equal(denied.writes().length,0);
  }
 }
 for(const password of ['short','x'.repeat(129)]){const f=fixture();assert.equal((await invoke(f,mutation('set_password',{password}))).code,400);assert.equal(f.writes().length,0);}
});
test('invalid sessions and malformed identifiers never reach a service mutation',async()=>{
 const invalid=fixture({invalidSession:true});assert.equal((await invoke(invalid,mutation('deactivate_user'))).code,401);assert.equal(invalid.writes().length,0);
 for(const user_id of ['not-a-uuid',targetId+'&company_id=neq.'+companyId]){const f=fixture();assert.equal((await invoke(f,mutation('deactivate_user',{user_id}))).code,400);assert.equal(f.writes().length,0);}
 const absent=fixture();assert.equal((await invoke(absent,mutation('deactivate_user'),handler,{headers:{}})).code,401);assert.equal(absent.calls.length,0);
});
test('an Auth error never reports an account mutation as successful',async()=>{
 const f=fixture({authFailure:true}),r=await invoke(f,mutation('deactivate_user'));assert.equal(r.code,503);assert.equal(r.body.ok,undefined);assert.equal(f.target.status,'inactive');assert.ok(f.writes().every(c=>c.method!=='DELETE'));
});
test('MFA is checked with the validated actor JWT before privileged requests',async()=>{
 const weak=fixture({mfaRequired:true,claims:{sub:actorId,aal:'aal1'}}),denied=await invoke(weak,mutation('set_password',{password:'SyntheticTemporary1!'}));assert.equal(denied.code,403);assert.equal(denied.body.code,'mfa_required');assert.equal(weak.writes().length,0);
 const verified=fixture({mfaRequired:true}),saved=await invoke(verified,mutation('deactivate_user'));assert.equal(saved.code,200);
 const gate=verified.calls.find(c=>c.path==='/rest/v1/rpc/auris_mfa_status');assert.ok(verified.calls.indexOf(gate)>verified.calls.findIndex(c=>c.path==='/auth/v1/user'));assert.ok(verified.calls.indexOf(gate)<verified.calls.indexOf(verified.writes()[0]));assert.equal(gate.headers.apikey,'synthetic-public-key');assert.ok(gate.headers.Authorization.startsWith('Bearer fixture.'));
 const enrolled=fixture({factors:[{status:'verified',factor_type:'totp'}],claims:{sub:actorId,aal:'aal1'}});assert.equal((await invoke(enrolled,mutation('deactivate_user'))).code,403);assert.equal(enrolled.writes().length,0);
 const wrongIdentity=fixture({claims:{sub:targetId,aal:'aal2'}});assert.equal((await invoke(wrongIdentity,mutation('deactivate_user'))).code,401);assert.equal(wrongIdentity.writes().length,0);
});
test('unavailable MFA policy fails closed before account mutation',async()=>{
 const unavailable=fixture({mfaStatus:503});assert.equal((await invoke(unavailable,mutation('deactivate_user'))).code,503);assert.equal(unavailable.writes().length,0);
 const previous=process.env.AURIS_REQUIRE_ADMIN_MFA;process.env.AURIS_REQUIRE_ADMIN_MFA='true';
 try{const missing=fixture({mfaStatus:404});assert.equal((await invoke(missing,mutation('deactivate_user'))).code,503);assert.equal(missing.writes().length,0);}
 finally{if(previous===undefined)delete process.env.AURIS_REQUIRE_ADMIN_MFA;else process.env.AURIS_REQUIRE_ADMIN_MFA=previous;}
});

test('trusted creation preserves a bounded job title without an Auth-trigger profile',async()=>{
 const f=fixture(),baseFetch=f.fetch,newUser='33333333-3333-4333-8333-333333333333',personId='44444444-4444-4444-8444-444444444444';let committed;
 f.fetch=async(url,init={})=>{
  const parsed=new URL(url),body=init.body?JSON.parse(init.body):null;
  if(parsed.pathname==='/rest/v1/rpc/admin_link_user_person'){
   f.calls.push({path:parsed.pathname,method:init.method,body,headers:init.headers});
   if(!body.p_preview){committed=body.p_profile;assert.equal(body.p_user_id,newUser);assert.equal(body.p_profile._new_account,true);}
   return new Response(JSON.stringify({ok:true,user_id:body.p_preview?null:newUser,person_id:personId}),{status:200});
  }
  if(parsed.pathname==='/auth/v1/admin/users'&&init.method==='POST'){
   assert.equal(committed,undefined,'Auth creation must precede the service-only profile commit');
   f.calls.push({path:parsed.pathname,method:init.method,body,headers:init.headers});return new Response(JSON.stringify({id:newUser}),{status:200});
  }
  if(parsed.pathname==='/rest/v1/profiles'&&parsed.searchParams.get('id')==='eq.'+newUser)return new Response(JSON.stringify(committed?[{id:newUser,company_id:companyId,person_id:personId,...committed}]:[]),{status:200});
  if(parsed.pathname==='/rest/v1/people')return new Response(JSON.stringify([{id:personId,company_id:companyId}]),{status:200});
  return baseFetch(url,init);
 };
 const r=await invoke(f,{action:'create_user',company_id:companyId,email:'new-admin@example.test',full_name:'Fictional New Administrator',role:'admin',password:'SyntheticTemporary1!',job_title:'  HSE Director  '});
 assert.equal(r.code,200);assert.equal(r.body.user_id,newUser);assert.equal(committed.job_title,'HSE Director');assert.equal(committed.company_id,undefined);assert.equal(committed.role,'admin');
 assert.ok(!JSON.stringify(r.body).includes('SyntheticTemporary1!'));
});

test('invalid job titles are denied before Auth creation or the linking RPC',async()=>{
 for(const jobTitle of ['x'.repeat(201),{role:'admin'},['Director']]){
  const f=fixture(),r=await invoke(f,{action:'create_user',company_id:companyId,email:'new-admin@example.test',full_name:'Fictional New Administrator',role:'admin',password:'SyntheticTemporary1!',job_title:jobTitle});
  assert.equal(r.code,400);assert.equal(f.writes().length,0);assert.match(r.body.error,/job title/i);
 }
});
