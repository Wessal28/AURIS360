const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function runtime(){
 let company='a',role='hse_manager',handler=async()=>[];const requests=[],c={console,structuredClone,setTimeout,clearTimeout,prof:{id:'u'},ccid:()=>company,activeRole:()=>role,document:{readyState:'loading',addEventListener(){},getElementById(){return null;},querySelectorAll(){return [];}}};c.window=c;c.api=c.apiAllRows=async url=>{requests.push(url);return handler(url);};vm.createContext(c);
 vm.runInContext(fs.readFileSync('auris-source-recovery.js','utf8'),c);vm.runInContext(fs.readFileSync('noise-management.js','utf8').replace('function registerModule(){','window.testNoise={N,loadData,operationalStatus};function registerModule(){'),c);
 return {c,requests,setHandler:fn=>handler=fn,company:v=>company=v,role:v=>role=v};
}
test('Noise targeted retry only reads failed datasets and preserves available records',async()=>{
 const h=runtime();let failed=true;h.setHandler(async url=>{if(url.startsWith('/noise_mgmt_maps?')&&failed)throw Object.assign(Error('private collection unavailable'),{status:403});return [{id:url.startsWith('/noise_mgmt_sources?')?'source-a':'ok',company_id:'a'}];});await h.c.testNoise.loadData(true);
 assert.deepEqual(Array.from(h.c.testNoise.N.errors),['maps']);const existing=h.c.testNoise.N.data.sources;assert.match(h.c.testNoise.operationalStatus(),/Noise maps could not be loaded.*access or session/);assert.doesNotMatch(h.c.testNoise.operationalStatus(),/private collection|noise_mgmt/);
 h.requests.length=0;failed=false;await h.c.noiseRetryUnavailable();assert.equal(h.requests.length,1);assert.match(h.requests[0],/^\/noise_mgmt_maps\?/);assert.equal(h.c.testNoise.N.data.sources,existing);assert.equal(h.c.testNoise.N.errors.length,0);
});
test('Noise stale company responses cannot overwrite newer scope or retain restricted health data after a role change',async()=>{
 const h=runtime();let release;h.setHandler(url=>url.startsWith('/noise_mgmt_maps?')?new Promise(resolve=>release=resolve):Promise.resolve([{id:'old',company_id:'a'}]));const old=h.c.testNoise.loadData(true);
 h.company('b');h.role('employee');h.requests.length=0;h.setHandler(async()=>[{id:'new',company_id:'b'},{id:'foreign',company_id:'a'}]);await h.c.testNoise.loadData(true);
 assert.equal(h.c.testNoise.N.company,'b');assert.equal(h.c.testNoise.N.role,'employee');assert.equal(h.c.testNoise.N.data.sources.length,1);assert.equal(h.c.testNoise.N.data.sources[0].id,'new');assert.equal(h.c.testNoise.N.data.health.length,0);assert.ok(!h.requests.some(url=>url.startsWith('/noise_mgmt_health_statuses?')));
 release([{id:'stale',company_id:'a'}]);await old;assert.equal(h.c.testNoise.N.company,'b');assert.equal(h.c.testNoise.N.data.maps[0].id,'new');
});
test('Noise successful empty sources differ from setup, access and network failures',async()=>{
 const h=runtime();h.setHandler(async url=>{if(url.startsWith('/noise_mgmt_maps?'))throw Object.assign(Error('missing sensitive_name'),{code:'42P01'});if(url.startsWith('/noise_mgmt_config_records?'))throw Error('Failed to fetch');return [];});await h.c.testNoise.loadData(true);
 const html=h.c.testNoise.operationalStatus();assert.match(html,/Noise maps could not be loaded.*administrator.*setup/);assert.match(html,/Configuration could not be loaded.*connection/);assert.match(html,/Unavailable sources are not empty registers/);assert.doesNotMatch(html,/sensitive_name|noise_mgmt|No noise sources/);assert.equal(h.c.testNoise.N.data.sources.length,0);assert.ok(!h.c.testNoise.N.errors.includes('sources'));
});
