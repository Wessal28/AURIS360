const test=require('node:test'),assert=require('node:assert/strict');
const handler=require('../api/ai.js');
const token='header.'+Buffer.from(JSON.stringify({sub:'account-a',aal:'aal2'})).toString('base64url')+'.signature';
test('AI privileges come from the exact active database profile, never editable account metadata',async()=>{
 const prior={fetch:global.fetch,url:process.env.SUPABASE_URL,key:process.env.SUPABASE_ANON_KEY};
 process.env.SUPABASE_URL='https://db.fixture.test';process.env.SUPABASE_ANON_KEY='public-key';
 try{
  for(const [profile,status] of [[{id:'account-a',role:'employee',status:'active'},403],[{id:'account-a',role:'admin',status:'inactive'},403],[{id:'other-user',role:'admin',status:'active'},403],[{id:'account-a',role:'hse_manager',status:'active'},400]]){
   const calls=[];global.fetch=async url=>{calls.push(url);if(url.endsWith('/auth/v1/user'))return {ok:true,json:async()=>({id:'account-a',user_metadata:{role:'sephs_admin'},app_metadata:{role:'admin'}})};if(url.includes('/rpc/auris_mfa_status'))return {ok:true,json:async()=>({required:true})};if(url.includes('/rest/v1/profiles'))return {ok:true,json:async()=>[profile]};throw Error('Provider call must not happen for this request');};
   const res={status(code){this.code=code;return this;},json(body){this.body=body;return this;}};
   await handler({method:'POST',headers:{authorization:'Bearer '+token},body:{}},res);assert.equal(res.code,status);assert.ok(calls.some(url=>url.includes('select=id,role,status')));
  }
 }finally{global.fetch=prior.fetch;if(prior.url===undefined)delete process.env.SUPABASE_URL;else process.env.SUPABASE_URL=prior.url;if(prior.key===undefined)delete process.env.SUPABASE_ANON_KEY;else process.env.SUPABASE_ANON_KEY=prior.key;}
});
