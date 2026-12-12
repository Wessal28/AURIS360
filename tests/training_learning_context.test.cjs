const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('learning-competency-upgrade.js','utf8');
const loadingSource=source.slice(source.indexOf('var learningDataGeneration='),source.indexOf('\nfunction metric('));
const flush=()=>new Promise(resolve=>setImmediate(resolve));
function runtime(){
 const calls=[],renders=[],switches=[];let company='company-a',profile={id:'user-a',role:'manager'},effective='manager';
 const Q={tab:'studio',courseReturnTab:'studio',courses:[],enrolments:[],plans:[],records:[],competencies:[],certificates:[],governance:[],assessments:[],providers:[],relationships:[]};
 const c={Q,me:()=>profile,ccid:()=>company,activeRole:()=>effective,cf:()=> '&company_id=eq.'+company,renderCustom:()=>renders.push(structuredClone(Q)),lcuSwitch:tab=>switches.push(tab),ensureShell(){},baseLoad:async()=>{},baseElcBack(){},api:(path,options)=>new Promise(resolve=>calls.push({path,options,company,user:profile.id,role:effective,resolve})),console};c.window=c;vm.createContext(c);vm.runInContext(loadingSource,c);
 function resolve(calls,label){calls.forEach(call=>call.resolve([{id:label,company_id:call.company}]));}
 async function finish(start,label){resolve(calls.slice(start,start+6),label);await flush();const rpc=calls[start+6];assert.ok(rpc.path.startsWith('/rpc/'));rpc.resolve([]);await flush();resolve(calls.slice(start+7,start+11),label);await flush();}
 return {c,Q,calls,renders,switches,resolve,finish,company:value=>company=value,user:value=>profile={...profile,id:value},role:value=>profile={...profile,role:value},effective:value=>effective=value};
}
test('a slower old-company core response cannot start its RPC, overwrite current caches or render',async()=>{
 const h=runtime(),old=h.c.loadData();assert.equal(h.calls.length,6);h.company('company-b');const current=h.c.loadData();await h.finish(6,'company-b-record');assert.equal(await current,true);h.resolve(h.calls.slice(0,6),'company-a-record');assert.equal(await old,false);
 assert.equal(h.calls.length,17);assert.equal(h.renders.length,1);for(const key of ['courses','enrolments','plans','records','competencies','certificates','governance','assessments','providers','relationships'])assert.equal(h.Q[key][0].id,'company-b-record');assert.equal(h.calls.filter(call=>call.path.startsWith('/rpc/')).length,1);assert.equal(h.calls[12].options.b.p_company_id,'company-b');
});
test('same-company rapid reloads commit only the newest generation',async()=>{
 const h=runtime(),old=h.c.loadData(),current=h.c.loadData();await h.finish(6,'newest');assert.equal(await current,true);h.resolve(h.calls.slice(0,6),'older');assert.equal(await old,false);assert.equal(h.Q.courses[0].id,'newest');assert.equal(h.renders.length,1);
});
test('a new company load clears previously committed custom-view records before its first response',async()=>{
 const h=runtime(),first=h.c.loadData();await h.finish(0,'company-a-record');await first;h.company('company-b');const next=h.c.loadData();assert.equal(h.Q.courses.length,0);assert.equal(h.Q.relationships.length,0);assert.equal(h.renders.at(-1).plans.length,0);assert.equal(h.Q.reportCompany,'');await h.finish(11,'company-b-record');assert.equal(await next,true);assert.equal(h.Q.courses[0].id,'company-b-record');
});
test('user, profile role and effective role changes stop pending RPC follow-up reads before any cache commit',async()=>{
 for(const change of ['user','role','effective']){const h=runtime(),pending=h.c.loadData();h.resolve(h.calls.slice(0,6),'old-scope');await flush();assert.equal(h.calls.length,7);assert.equal(h.Q.courses.length,0);h[change]('changed');h.calls[6].resolve([]);assert.equal(await pending,false);assert.equal(h.calls.length,7);assert.equal(h.renders.length,0);assert.equal(h.Q.courses.length,0);}
});
test('a context change while extra records are pending prevents every cache assignment and rendering',async()=>{
 const h=runtime(),pending=h.c.loadData();h.resolve(h.calls.slice(0,6),'old-core');await flush();h.calls[6].resolve([]);await flush();assert.equal(h.calls.length,11);h.company('company-b');h.resolve(h.calls.slice(7),'old-extra');assert.equal(await pending,false);assert.equal(h.Q.courses.length,0);assert.equal(h.Q.relationships.length,0);assert.equal(h.renders.length,0);
});
test('loadTraining reserves its generation before awaiting the base loader and stale callers cannot start reads or switch',async()=>{
 const h=runtime(),base=[];h.c.baseLoad=()=>new Promise(resolve=>base.push(resolve));const start=source.indexOf('window.loadTraining=async function(){'),end=source.indexOf('\ntry{',start);vm.runInContext(source.slice(start,end),h.c);
 const old=h.c.loadTraining(),current=h.c.loadTraining();assert.equal(h.calls.length,0);base[0]();assert.equal(await old,false);assert.equal(h.calls.length,0);base[1]();await flush();await h.finish(0,'newest');assert.equal(await current,true);assert.deepEqual(h.switches,['studio']);assert.equal(h.Q.reportCompany,'company-a');
});
test('cancelling a course editor cannot switch after its data request becomes stale',async()=>{
 const h=runtime(),start=source.indexOf('window.elcBack=function(){'),end=source.indexOf('\nfunction options(',start);vm.runInContext(source.slice(start,end),h.c);const old=h.c.elcBack();h.user('user-b');h.resolve(h.calls.slice(0,6),'old-editor');await old;assert.equal(h.switches.length,0);assert.equal(h.calls.length,6);assert.equal(h.renders.length,0);
});
