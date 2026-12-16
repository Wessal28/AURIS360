const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {requireMfa}=require('../server/mfa.cjs');
const token=(aal='aal1',sub='user-a')=>'header.'+Buffer.from(JSON.stringify({aal,sub})).toString('base64url')+'.signature';
const result=(body,status=200)=>({ok:status<400,status,json:async()=>body});
test('validated low-assurance JWT cannot bypass enrolled or mandatory account policy',async()=>{
 for(const [user,policy] of [[{id:'user-a',factors:[{status:'verified'}]},{required:false}],[{id:'user-a'},{required:true}]]){
  await assert.rejects(requireMfa({base:'https://db.fixture.test',key:'public',token:token(),user,fetchImpl:async()=>result(policy)}),e=>e.status===403&&e.code==='mfa_required');
  await requireMfa({base:'https://db.fixture.test',key:'public',token:token('aal2'),user,fetchImpl:async()=>result(policy)});
 }
});
test('policy failures and identity mismatches fail closed',async()=>{
 await assert.rejects(requireMfa({base:'https://db.fixture.test',key:'public',token:token('aal2','other-user'),user:{id:'user-a'},fetchImpl:async()=>{throw Error('must not call');}}),e=>e.status===401);
 await assert.rejects(requireMfa({base:'https://db.fixture.test',key:'public',token:token(),user:{id:'user-a'},fetchImpl:async()=>result({},503)}),e=>e.status===503);
});
test('compatible pre-migration rollout still enforces already verified factors',async()=>{
 await requireMfa({base:'https://db.fixture.test',key:'public',token:token(),user:{id:'user-a'},fetchImpl:async()=>result({},404)});
 await assert.rejects(requireMfa({base:'https://db.fixture.test',key:'public',token:token(),user:{id:'user-a',factors:[{status:'verified'}]},fetchImpl:async()=>result({},404)}),e=>e.status===403);
});
function browser(responses){
 const requests=[],c={SB:'https://db.fixture.test',KEY:'public',atob,URL,Promise,JSON,Error,Object,fetch:async(url,options)=>{requests.push({url,options});return responses.shift();}};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync(require.resolve('../auris-account-security.js'),'utf8'),c);return {c,requests};
}
test('unenrolled users retain sign-in before mandatory activation and AAL2 sessions pass',async()=>{
 for(const [aal,required] of [['aal1',false],['aal2',true]]){
  const h=browser([result({id:'user-a',factors:[]}),result({required})]);const session={access_token:token(aal)};
  assert.equal(await h.c.AurisAccountSecurity.ensure(session),session);assert.equal(h.requests.length,2);
 }
});
test('browser MFA policy cannot silently downgrade a provider or database failure',async()=>{
 const h=browser([result({id:'user-a',factors:[]}),result({message:'Unavailable'},503)]);
 await assert.rejects(h.c.AurisAccountSecurity.ensure({access_token:token()}),/Unavailable/);
});
