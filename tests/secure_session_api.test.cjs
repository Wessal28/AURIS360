const test = require('node:test'), assert = require('node:assert/strict');
const handler = require('../api/auth-session.js');
const jwt = 'fixture.' + Buffer.from(JSON.stringify({sub:'account-a',aal:'aal1'})).toString('base64url') + '.signature';
function request(body,headers={}) { return {method:'POST',headers:{host:'auris.fixture.test',origin:'https://auris.fixture.test','content-type':'application/json',...headers},body}; }
function response() { return {headers:{},statusCode:200,setHeader(k,v){this.headers[k]=v;return this;},status(n){this.statusCode=n;return this;},json(v){this.body=v;return this;}}; }
function provider(data,status=200) { return {ok:status<400,status,json:async()=>data}; }
async function withProvider(fn) {
 const prior={fetch:global.fetch,url:process.env.SUPABASE_URL,key:process.env.SUPABASE_ANON_KEY};
 process.env.SUPABASE_URL='https://db.fixture.test';process.env.SUPABASE_ANON_KEY='public-key';
 try { await fn(); } finally { global.fetch=prior.fetch;for(const [key,value] of [['SUPABASE_URL',prior.url],['SUPABASE_ANON_KEY',prior.key]])if(value===undefined)delete process.env[key];else process.env[key]=value; }
}
test('secure cookie is host-only, inaccessible to script and absent from JSON',async()=>withProvider(async()=>{
 const requests=[];global.fetch=async(url,opts)=>{requests.push({url,opts});return provider(url.endsWith('/user')?{id:'account-a'}:{access_token:jwt,refresh_token:'rotated-refresh-credential',user:{id:'account-a'},expires_in:3600});};
 const res=response();await handler(request({action:'establish',access_token:jwt,refresh_token:'initial-refresh-credential'}),res);
 assert.equal(res.statusCode,200);assert.match(res.headers['Set-Cookie'],/^__Host-auris360-refresh=rotated-refresh-credential;/);
 for(const flag of ['HttpOnly','Secure','SameSite=Lax','Path=/'])assert.ok(res.headers['Set-Cookie'].includes(flag));
 assert.doesNotMatch(res.headers['Set-Cookie'],/Domain=/i);assert.equal(res.body.refresh_token,undefined);assert.equal(res.body.cookie_session,true);assert.equal(requests.length,2);assert.match(res.headers['Cache-Control'],/no-store/);
}));
test('cross-site, absent-origin and non-JSON cookie operations fail before upstream calls',async()=>withProvider(async()=>{
 let calls=0;global.fetch=async()=>{calls++;throw Error('must not call provider');};
 for(const headers of [{origin:'https://attacker.test'},{origin:undefined},{'sec-fetch-site':'cross-site'},{'content-type':'text/plain'}]){
  const res=response();await handler(request({action:'clear'},headers),res);assert.equal(res.statusCode,403);assert.equal(res.headers['Set-Cookie'],undefined);
 }assert.equal(calls,0);
}));
test('unrelated access and refresh identities cannot establish a cookie',async()=>withProvider(async()=>{
 global.fetch=async url=>provider(url.endsWith('/user')?{id:'account-a'}:{access_token:jwt,refresh_token:'other-credential',user:{id:'account-b'}});
 const res=response();await handler(request({action:'establish',access_token:jwt,refresh_token:'initial-refresh-credential'}),res);assert.equal(res.statusCode,403);assert.equal(res.headers['Set-Cookie'],undefined);
}));
test('establishing an MFA session preserves AAL2 and refuses a provider assurance downgrade',async()=>withProvider(async()=>{
 const strong='fixture.'+Buffer.from(JSON.stringify({sub:'account-a',aal:'aal2'})).toString('base64url')+'.signature';
 for(const access_token of [jwt,strong]){
  global.fetch=async url=>provider(url.endsWith('/user')?{id:'account-a'}:{access_token,refresh_token:'rotated-refresh',user:{id:'account-a'}});
  const res=response();await handler(request({action:'establish',access_token:strong,refresh_token:'initial-refresh'}),res);
  assert.equal(res.statusCode,access_token===strong?200:403);assert.equal(!!res.headers['Set-Cookie'],access_token===strong);if(access_token===strong)assert.equal(res.body.access_token,strong);
 }
}));
test('restore reads only HttpOnly credential and rotates it without leaking it',async()=>withProvider(async()=>{
 global.fetch=async(url,options)=>{assert.match(url,/grant_type=refresh_token/);assert.deepEqual(JSON.parse(options.body),{refresh_token:'stored-refresh'});return provider({access_token:jwt,refresh_token:'new-refresh',user:{id:'account-a'}});};
 const res=response();await handler(request({action:'restore'},{cookie:'__Host-auris360-refresh=stored-refresh'}),res);assert.equal(res.statusCode,200);assert.equal(res.body.refresh_token,undefined);assert.match(res.headers['Set-Cookie'],/new-refresh/);
}));
test('transient restore failure preserves cookie; revoked credential clears it',async()=>withProvider(async()=>{
 for(const status of [503,400]){global.fetch=async()=>provider({},status);const res=response();await handler(request({action:'restore'},{cookie:'__Host-auris360-refresh=stored-refresh'}),res);assert.equal(res.statusCode,status===503?502:401);assert.equal(!!res.headers['Set-Cookie'],status===400);}
}));
test('duplicate cookies fail closed and clear expires the cookie',async()=>{
 assert.equal(handler._test.readCookie(request({}, {cookie:'__Host-auris360-refresh=a; __Host-auris360-refresh=b'})),'');
 const res=response();await handler(request({action:'clear'}),res);assert.equal(res.statusCode,200);assert.match(res.headers['Set-Cookie'],/Max-Age=0/);
});
