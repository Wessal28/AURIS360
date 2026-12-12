'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {runtime,ids}=require('./helpers/tools_review_runtime.cjs');
const loaders={toolsLoadRegister:{host:'tools-register-list',caches:['toolsAllData']},toolsLoadPersonal:{host:'tools-personal-list',caches:[]},toolsLoadInspections:{host:'tools-insp-list',caches:['toolsInspectionData']},toolsLoadLiftingAccessories:{host:'tools-lifting-list',caches:['toolsLiftingData']},toolsLoadRCD:{host:'tools-rcd-list',caches:['toolsRcdData','toolsRcdTests']},toolsLoadStatutory:{host:'tools-stat-list',caches:[]}};
const turns=async predicate=>{for(let i=0;!predicate()&&i<100;i++)await Promise.resolve();assert.equal(predicate(),true,'The intended actual-source request must be pending');};
for(const [loader,spec]of Object.entries(loaders)){
 test(loader+' ignores late results and late failures after a company switch',{timeout:10000},async()=>{
  for(const fail of [false,true]){let hold=false;const pending=[],h=runtime({api:async(path,request,next)=>hold&&path.includes('company_id=eq.company-a')?new Promise((resolve,reject)=>pending.push({path,resolve:async()=>resolve(await next(path,request)),reject})):next(path,request)});
   try{await h.load();hold=true;const old=h.c[loader]();await turns(()=>pending.length>0);hold=false;h.state.companyId='company-b';const newStart=h.requests.length;await h.c[loader]();const host=h.get('#'+spec.host),text=host.textContent,children=host.children.length;assert.equal(!!host.querySelector('.loading-msg'),false,loader);assert.equal(h.requests.slice(newStart).every(call=>call.path.includes('company_id=eq.company-b')),true,'Every new source request uses the selected company');const requestsAfterNew=h.requests.length;
    for(let i=0;i<pending.length;i++){if(fail&&i===0)pending[i].reject(Error('Previous company failed'));else await pending[i].resolve();}await old;assert.equal(host.textContent,text);assert.equal(host.children.length,children);assert.equal(!!host.querySelector('.loading-msg'),false);for(const name of spec.caches)assert.equal(h.c[name].length,0,name);if(loader==='toolsLoadRCD')assert.equal(h.requests.length,requestsAfterNew,'Stale first response must not launch another inspection read');
   }finally{h.dispose();}
  }
 });
}
test('RCD discards a pending second response when the authenticated user changes',{timeout:10000},async()=>{
 let hold=false,release;const h=runtime({equipment:{category:'electrical',statutory_type:'RCD'},api:async(path,request,next)=>hold&&path.startsWith('/tool_inspections?')?new Promise(resolve=>release=async()=>resolve(await next(path,request))):next(path,request)});
 try{await h.load();h.c.toolsRcdData=[];h.c.toolsRcdTests=[];hold=true;const pending=h.c.toolsLoadRCD();await turns(()=>!!release);h.state.userId='different-user';await release();await pending;assert.equal(h.c.toolsRcdData.length,0);assert.equal(h.c.toolsRcdTests.length,0);assert.equal(h.get('#tools-rcd-list').innerHTML.includes('Loading'),true);}finally{h.dispose();}
});
test('the latest Personal Custody request wins in the same company',{timeout:10000},async()=>{
 let hold=false;const pending=[],h=runtime({api:async(path,request,next)=>hold&&path.startsWith('/tools_register?')?new Promise((resolve,reject)=>pending.push({resolve:async()=>resolve(await next(path,request)),reject})):next(path,request)});
 try{await h.load();hold=true;const first=h.c.toolsLoadPersonal(),latest=h.c.toolsLoadPersonal();await turns(()=>pending.length===2);await pending[1].resolve();await latest;const html=h.get('#tools-personal-list').innerHTML;pending[0].reject(Error('Previous filter failed'));await first;assert.equal(html.includes('No personal tool assignments'),true);assert.equal(h.get('#tools-personal-list').innerHTML,html);}finally{h.dispose();}
});
test('Personal Custody replaces the old company employee filter and retains text-only custody',{timeout:10000},async()=>{
 const personB='f2600000-0000-4000-8000-000000000091',h=runtime({data:{people:[{id:ids.person,company_id:'company-a',first_name:'Fictional',last_name:'A'},{id:personB,company_id:'company-b',first_name:'Fictional',last_name:'B'}],tools_register:[{id:ids.equipment,company_id:'company-b',name:'Fictional text custody item',category:'hand_tool',assigned_to:null,assigned_to_name:'Historical crew holder'}]}});
 try{await h.load();await h.c.toolsLoadPersonal();const filter=h.get('#tools-personal-filter');filter.value=ids.person;h.state.companyId='company-b';await h.c.toolsLoadPersonal();assert.deepEqual(Array.from(filter.options,option=>option.value),['',personB]);assert.equal(filter.value,'');const request=h.requests.filter(call=>call.path.startsWith('/tools_register?')).at(-1);assert.equal(request.path.includes('company_id=eq.company-b'),true);assert.equal(request.path.includes('assigned_to=not.is.null'),false,'Text custody must not be removed by an ID-only query');assert.equal(h.get('#tools-personal-list').textContent.includes('Historical crew holder'),true);}finally{h.dispose();}
});
