const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('actual index script order wires lexical core config/session through getter adapter',async()=>{
 const html=fs.readFileSync('index.html','utf8'),helper=fs.readFileSync('auris-private-files.js','utf8'),core=fs.readFileSync('auris-core.js','utf8'),events={},calls=[];let scans=0;
 assert.ok(html.indexOf('src="auris-private-files.js?')<html.indexOf('id="auris-core-runtime"'));
 const c={URL,WeakMap,Date,console,setTimeout,clearTimeout,location:{hostname:'staging.example.test'},__AURIS_RUNTIME_CONFIG__:{environment:'preview',supabaseUrl:'https://lexical.supabase.co',supabaseAnonKey:'lexical-public-key'},document:{readyState:'loading',documentElement:{},addEventListener:(name,fn)=>{events[name]=fn;},querySelectorAll:()=>{scans++;return [];}},fetch:async(url,request)=>{calls.push({url,request});return {ok:true,json:async()=>({signedURL:new URL(url).pathname.replace('/storage/v1','')+'?token=temporary'})};}};c.window=c;vm.createContext(c);
 // Load the real helper before core, as index.html does. Neither arbitrary links
 // nor DOM startup may consult absent configuration or session window fields.
 vm.runInContext(helper,c);assert.equal(c.AurisPrivateFiles.parse('https://example.test/ordinary-link'),null);events.DOMContentLoaded();assert.equal(scans,0);
 await assert.rejects(c.AurisPrivateFiles.resolve('https://lexical.supabase.co/storage/v1/object/public/documents/company/report.pdf'),/runtime is not ready/);assert.equal(calls.length,0);
 // Execute actual core bootstrap/adapter, preserving its const/let semantics.
 // Later app routing functions are stubbed only to expose the lexical profile.
 vm.runInContext(core.slice(0,core.indexOf('const RL='))+"\nfunction ccid(){return prof?.company_id||'';}function activeRole(){return prof?.role||'employee';}",c);
 for(const name of ['SB','KEY','prof','tok'])assert.equal(Object.prototype.hasOwnProperty.call(c,name),false,name+' must remain lexical');
 assert.equal(scans,0,'configuration alone must not hydrate unauthenticated UI');
 assert.equal(c.AurisPrivateFiles.parse('https://example.test/ordinary-link'),null);
 await assert.rejects(c.AurisPrivateFiles.resolve('https://lexical.supabase.co/storage/v1/object/public/documents/company/report.pdf'),/Sign in/);assert.equal(calls.length,0);
 vm.runInContext("tok='lexical-access-token';prof={id:'actor',company_id:'company',role:'employee',status:'active'};",c);
 c.AurisPrivateFiles.hydrate(c.document);assert.equal(scans,1);
 const url=await c.AurisPrivateFiles.resolve('https://lexical.supabase.co/storage/v1/object/public/documents/company/report.pdf');
 assert.match(url,/lexical\.supabase\.co\/storage\/v1\/object\/sign\/documents\/company\/report.pdf/);
 assert.equal(calls[0].request.headers.apikey,'lexical-public-key');assert.equal(calls[0].request.headers.Authorization,'Bearer lexical-access-token');
 for(const name of ['SB','KEY','prof','tok'])assert.equal(c[name],undefined,'adapter must never copy lexical credentials onto window');
 vm.runInContext("tok=null;prof=null;",c);c.AurisPrivateFiles.hydrate(c.document);assert.equal(scans,1,'signed-out hydration must stop');
});
