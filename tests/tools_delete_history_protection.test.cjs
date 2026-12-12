const test=require('node:test'),assert=require('node:assert/strict');
const {runtime,ids}=require('./helpers/tools_review_runtime.cjs');
const setup=(t,options)=>{const h=runtime(options);t.after(()=>h.dispose());return h;};
const mutations=h=>h.requests.filter(call=>['POST','PATCH','DELETE'].includes(call.request.m));
const archived={status:'out_of_service',notes:'[ARCHIVED] Fictional duplicate'};
test('active equipment is retired even when its notes already contain an archive marker',async t=>{
 const h=setup(t,{equipment:{status:'active',notes:'[ARCHIVED] Older marker'}});await h.load();await h.c.toolsDeleteFromList(ids.equipment);const patch=mutations(h).find(call=>call.request.m==='PATCH');assert.equal(!!patch,true);assert.equal(patch.request.b.status,'out_of_service');assert.equal(patch.path.includes('company_id=eq.company-a'),true);assert.equal(mutations(h).some(call=>call.request.m==='DELETE'),false);assert.equal(h.data.tools_register[0].id,ids.equipment);assert.equal(h.messages.some(([message])=>/history remains available/.test(message)),true);
});
test('linked defect history prevents permanent deletion and retains the exact equipment record',async t=>{
 const h=setup(t,{equipment:archived,data:{equipment_defects:[{id:'f2600000-0000-4000-8000-000000000090',company_id:'company-a',equipment_id:ids.equipment,status:'closed'}]}});await h.load();await h.c.toolsDeleteFromList(ids.equipment);assert.equal(mutations(h).length,0);assert.equal(h.data.tools_register[0].id,ids.equipment);assert.equal(h.messages.some(([message])=>/cannot be permanently deleted.*defect record/i.test(message)),true);
});
test('unavailable linked history fails closed before permanent deletion',async t=>{
 let reject=false;const h=setup(t,{equipment:archived,api:async(path,request,next)=>reject&&path.startsWith('/equipment_defects?')?Promise.reject(Error('Linked history unavailable')):next(path,request)});await h.load();reject=true;await h.c.toolsDeleteFromList(ids.equipment);assert.equal(mutations(h).length,0);assert.equal(h.data.tools_register[0].id,ids.equipment);assert.equal(h.messages.some(([message])=>message.includes('Linked history unavailable')),true);
});
test('the existing foreign-key presentation helper keeps known safety history failures readable',t=>{
 const h=setup(t);assert.equal(h.c.toolsHandleLinkedDeleteError(Error('violates foreign key constraint equipment_defects_equipment_id_fkey')),true);assert.equal(h.messages.some(([message])=>/cannot be permanently deleted.*defect record/i.test(message)),true);assert.equal(h.messages.some(([message])=>/foreign key constraint/i.test(message)),false);
});
test('only confirmed scoped archived equipment is permanently removed',async t=>{
 const h=setup(t,{equipment:archived,data:{tool_inspections:[],equipment_assurance_profiles:[]}});await h.load();await h.c.toolsDeleteFromList(ids.equipment);const deletes=mutations(h).filter(call=>call.request.m==='DELETE');assert.equal(deletes.length,1);assert.equal(deletes[0].path.includes('id=eq.'+ids.equipment),true);assert.equal(deletes[0].path.includes('company_id=eq.company-a'),true);assert.equal(deletes[0].request.p,'return=representation');assert.equal(h.data.tools_register.length,0);
});
test('late destructive confirmation cannot affect a new company, role, permission or section',async()=>{
 for(const change of ['company','role','permission','section']){let release;const h=runtime({confirm:async()=>new Promise(resolve=>release=()=>resolve(true))});try{await h.load();const pending=h.c.toolsDeleteFromList(ids.equipment);for(let i=0;!release&&i<100;i++)await Promise.resolve();assert.equal(typeof release,'function');if(change==='company')h.state.companyId='company-b';else if(change==='role')h.state.role='employee';else if(change==='permission')h.state.blocked.add('tools.delete');else await h.c.teuSwitch('rcd-testing');release();await pending;assert.equal(mutations(h).length,0,change);assert.equal(h.data.tools_register[0].status,'active',change);}finally{h.dispose();}}
});
test('a mismatched archive confirmation preserves the record and blocks blind repetition',async t=>{
 const h=setup(t,{api:async(path,request,next)=>{const rows=await next(path,request);return request.m==='PATCH'&&path.startsWith('/tools_register?')?[{...rows[0],company_id:'company-b'}]:rows;}});await h.load();await h.c.toolsDeleteFromList(ids.equipment);await h.c.toolsDeleteFromList(ids.equipment);assert.equal(mutations(h).filter(call=>call.request.m==='PATCH').length,1);assert.equal(h.data.tools_register[0].id,ids.equipment);assert.equal(h.messages.some(([message])=>/identity did not match/.test(message)),true);
});
