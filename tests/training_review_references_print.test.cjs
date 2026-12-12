const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=file=>fs.readFileSync(file,'utf8');
const ids=['b7000000-0000-4000-8000-000000000001','b7000000-0000-4000-8000-000000000002','b7000000-0000-4000-8000-000000000003'];
const plans=ids.map((id,i)=>({id,company_id:'client',year:2026,training_topic:['LOTO','Noise','Fire'][i],training_ref:i<2?'LEGACY-SHARED':null,planned_date:'2026-09-01',status:'planned'}));
class FixedDate extends Date{constructor(...args){super(...(args.length?args:['2026-12-20T12:00:00Z']));}}
function runtime(){
 const calls=[],c={Date:FixedDate,Intl,URL,Map,console,co:{id:'client',name:'Client',timezone:'Asia/Dubai'},prof:{id:'reviewer',role:'manager',company_id:'client'},ccid:()=> 'client',location:{href:'https://example.test/',origin:'https://example.test'},document:{getElementById:()=>null},AurisTrainingReportState:()=>({tab:'sessions',company:'client',year:2026,filters:{}}),apiAllRows:async path=>{calls.push(path);return structuredClone(plans);},api:async path=>{calls.push(path);return structuredClone(plans);}};
 c.window=c;vm.createContext(c);for(const file of ['auris-training-plan-list-workspace.js','training-workflow.js','training-print-reports.js'])vm.runInContext(read(file),c);return {c,calls,helper:c.AurisTrainingPlanListWorkspace,print:c.AurisTrainingPrint};
}
test('same-prefix identifiers and duplicate saved references remain unique across filters and read-only views',async()=>{
 const h=runtime(),before=JSON.stringify(plans),current={companyId:'client'};
 const projected=h.helper.project(plans,current,{},new Date('2026-12-20T12:00:00Z'));
 assert.equal(new Set(projected.map(row=>row.reference)).size,3);assert.deepEqual(projected.map(row=>row.id),ids);
 assert.equal(projected[0].planned_timing,'110 days overdue');assert.equal(projected[0].days_to_planned,-110);assert.ok(!h.helper.definition().fields.some(field=>field.key==='days_to_planned'),'Raw negative offsets cannot reappear through saved or selected display columns');
 assert.match(projected[0].reference,/LEGACY-SHARED/);assert.ok(projected.every((row,i)=>row.reference.endsWith(ids[i])));
 assert.equal(h.helper.project(plans,current,{filters:{search:ids[1]}},new Date('2026-12-20T12:00:00Z'))[0].reference,projected[1].reference);
 let fields;Object.assign(h.c,{isMgr:()=>false,tpTypeLabel:x=>x,tpProviderFromRecord:()=>'',aurisReadOnlyRecordModal:(_kind,_title,_row,values)=>{fields=values;},toastActionError:(_a,_b,error)=>{throw error;},api:async()=>[structuredClone(plans[0])],document:{getElementById:()=>({classList:{add(){}},addEventListener(){},querySelector:()=>({setAttribute(){}})})}});
 await h.c.TrainingWorkflow.viewPlan(ids[0]);assert.equal(fields.find(x=>x[0]==='Reference')[1],projected[0].reference);assert.equal(fields.find(x=>x[0]==='Planned date')[1],'2026-09-01');assert.equal(fields.find(x=>x[0]==='Planned date timing')[1],'110 days overdue');assert.equal(JSON.stringify(plans),before);
});
test('calendar timing uses the configured tenant date, validates civil dates and ignores daylight-saving hour lengths',()=>{
 const h=runtime(),boundary=new Date('2026-12-11T21:00:00Z');
 assert.equal(h.helper.calendarDay(boundary),'2026-12-12');assert.equal(h.helper.dateState('2026-12-11',boundary).label,'1 day overdue');assert.equal(h.helper.dateState('2026-12-12',boundary).label,'Due today');
 h.c.co.timezone='America/Los_Angeles';assert.equal(h.helper.calendarDay(boundary),'2026-12-11');assert.equal(h.helper.dateState('2026-12-12',boundary).label,'In 1 day');
 h.c.co.timezone='America/New_York';assert.equal(h.helper.dateState('2026-03-09',new Date('2026-03-08T05:00:00Z')).days,1);
 assert.equal(h.helper.dateState('2026-02-30',boundary).missing,true);assert.equal(h.helper.calendarDay(null),'');assert.equal(h.helper.calendarDay('2026-12-12'),'2026-12-12');
 assert.equal(h.helper.timingFor({...plans[0],status:'completed'},boundary).label,'Completed');assert.equal(h.helper.timingFor({...plans[0],status:'cancelled'},boundary).label,'Cancelled');
 h.c.aurisActivityDay=()=> '2026-12-15';assert.equal(h.helper.dateState('2026-12-14',boundary).label,'1 day overdue','The existing tenant calendar service supplies today');
});
test('company reports retain canonical references and date timing and echo every chosen scope field',async()=>{
 const h=runtime(),s=await h.print.capture('plan',{scope:'company',year:2026,paper:'A4'},h.print.context()),html=h.print.documentHtml(s);
 for(const plan of plans)assert.ok(s.html.includes(h.helper.referenceFor(plan)));assert.match(s.html,/01\/09\/2026\n110 days overdue/);assert.ok(h.calls.every(path=>path.includes('company_id=eq.client')&&path.includes('order=id.asc')));
 assert.equal(s.period,'Reporting year 2026 · plan year');assert.equal(s.filterScope,'Company records · screen filters not applied');assert.ok(s.columns.includes('Planned date / timing'));
 for(const label of ['Report type:','Period:','Filter scope:','Selected columns:'])assert.ok(html.includes(label));assert.match(html,/Reporting year 2026/);assert.match(html,/Company records · screen filters not applied/);
});
function currentHost(rows,columns){
 const table={attributes:[],style:{removeProperty(){}},className:'',querySelectorAll(selector){if(selector==='thead tr:first-child th')return this.rows[0].cells;if(selector==='tbody tr')return this.rows.slice(1);return [];},get outerHTML(){return '<table><thead><tr>'+this.rows[0].cells.map(x=>'<th>'+x.textContent+'</th>').join('')+'</tr></thead><tbody>'+this.rows.slice(1).map(row=>'<tr>'+row.cells.map(x=>'<td>'+x.textContent+'</td>').join('')+'</tr>').join('')+'</tbody></table>';}};
 function row(values){const result={cells:[]};result.cells=values.map(value=>({textContent:value,colSpan:1,remove(){result.cells=result.cells.filter(cell=>cell!==this);}}));return result;}
 table.rows=[row(columns),...rows.map(row)];return {querySelector:()=>null,cloneNode:()=>({querySelector:selector=>selector==='table'?table:null})};
}
test('current-list preview preserves filtered row order and selected columns without rereading company records',async()=>{
 const h=runtime(),reference=h.helper.referenceFor(plans[1]),host=currentHost([[reference,'01/09/2026 · 110 days overdue','Open']],[ 'Training reference','Planned date / timing','Actions']);
 h.c.AurisTrainingReportState=()=>({tab:'sessions',company:'client',year:2026,filters:{search:'Noise',status:'planned',attention:'planned_overdue'}});h.c.document={querySelector:selector=>selector==='#tp-table'?host:null};
 const s=await h.print.capture('plan',{scope:'current',paper:'A3'},h.print.context()),html=h.print.documentHtml(s);
 assert.equal(h.calls.length,0);assert.equal(s.count,1);assert.deepEqual(Array.from(s.columns),['Training reference','Planned date / timing']);assert.ok(s.html.includes(reference));assert.ok(!s.html.includes(plans[0].id));assert.ok(!s.html.includes('Actions'));
 assert.equal(s.period,'Reporting year 2026 · plan year');assert.match(s.filterScope,/Search: Noise · Status: planned · Attention: planned_overdue/);assert.match(html,/Selected columns:<\/strong> Training reference, Planned date \/ timing/);assert.match(html,/110 days overdue/);
});
function evidenceRuntime(options={}){
 const h=runtime(),nodes=[],previews=[],prompts=[],stages=[],frames=[],captures=[],restores=[],focusCalls=[],toasts=[],state={company:'client',role:'manager'};
 let doc;
 function element(tag){const node={tag,dataset:{},attributes:{},children:[],style:{},textContent:'',listeners:{},className:'',appendChild(child){child.remove();child.parent=this;this.children.push(child);return child;},append(...children){children.forEach(child=>this.appendChild(child));},addEventListener(type,fn){this.listeners[type]=fn;},setAttribute(key,value){this.attributes[key]=String(value);},getAttribute(key){return this.attributes[key]??null;},scrollIntoView(){},remove(){if(this.parent)this.parent.children=this.parent.children.filter(child=>child!==this);this.parent=null;},get isConnected(){return this===doc.body||!!this.parent?.isConnected;},getClientRects(){return this.isConnected?[{}]:[];},focus(settings){doc.activeElement=this;focusCalls.push({node:this,settings});},all(){return this.children.flatMap(child=>[child,...child.all()]);},querySelectorAll(selector){if(selector.includes('search')||selector.includes('filter'))return [];return this.all().filter(child=>selector.startsWith('.')&&child.className.split(/\s+/).includes(selector.slice(1)));},querySelector(selector){return this.querySelectorAll(selector)[0]||null;}};node.classList={contains:name=>node.className.split(/\s+/).includes(name),add:name=>{node.className+=' '+name;}};nodes.push(node);return node;}
 doc={createElement:element,getElementById:id=>nodes.find(node=>node.id===id&&node.isConnected)||null,querySelector:selector=>nodes.find(node=>node.isConnected&&selector==='.'+node.className)||null,activeElement:null};doc.body=element('body');doc.activeElement=doc.body;
 const main=element('main');main.className='main';main.scrollTop=125;doc.body.appendChild(main);
 const page=element('section');page.id='page-training';page.className='active';main.appendChild(page);const list=element('section');list.id='train-view-followup';page.appendChild(list);
 const current=element('button');current.textContent='New route focus';page.appendChild(current);
 const record={id:'record-one',company_id:'client',person_name:'Learner',training_topic:'Noise',certificate_url:'/evidence.pdf',attendance_status:'attended',passed:null,evidence_review_status:'pending'};
 const returnToRegister=()=>{},parentOrigin={savedRegisterOrigin:true};
 Object.assign(h.c,{document:doc,ccid:()=>state.company,activeRole:()=>state.role,requestAnimationFrame:callback=>frames.push(callback),isMgr:()=>state.role==='manager',api:async(path,request)=>{h.calls.push({path,options:request});if(path==='/rpc/review_training_evidence'){if(options.failRpc)throw Error('Review submission failed');record.evidence_review_status='reviewed';return {...record};}return [record];},appPrompt:prompt=>new Promise((resolve,reject)=>{prompts.push({options:prompt,resolve(value){doc.activeElement=doc.body;resolve(value);},reject(error){doc.activeElement=doc.body;reject(error);}});}),trainingPreviewAttachment:(...args)=>previews.push(args),AurisTrainingReview:{assuranceHtml:(kind,row)=>{stages.push({kind,row});return '<p>Evidence stages</p>';}},toast:message=>toasts.push(message),toastActionError:(_action,_module,error)=>{throw error;}});
 // Execute the real route capture/restore helpers, including their intent,
 // account/company/role, active-page and deferred-frame guards. No mock guard
 // decides whether a stale cancellation may restore focus.
 const routeSource=read('training-review-workspace.js'),routeStart=routeSource.indexOf('function page(){'),routeEnd=routeSource.indexOf('function shell(){',routeStart);assert.ok(routeStart>=0&&routeEnd>routeStart);
 h.c.__reviewCaptures=captures;h.c.__reviewRestores=restores;
 vm.runInContext('(function(){var root=window,intent=0,tab="records",sections={records:"followup"},labels={records:"Training Records"},baseState=function(){return {tab:tab};};'+routeSource.slice(routeStart,routeEnd)+'root.AurisTrainingRoute={captureOrigin:function(){var origin=capture();root.__reviewCaptures.push(origin);return origin;},restoreOrigin:function(origin){root.__reviewRestores.push(origin);restore(origin,origin?.intent);}};root.lcuSwitch=function(value){intent++;tab=value;};})();',h.c);
 async function flush(){for(let i=0;i<12;i++)await Promise.resolve();while(frames.length)frames.shift()();}
 async function open(){await h.c.TrainingWorkflow.viewRecord(record.id,returnToRegister,parentOrigin);return doc.getElementById('training-workflow-panel');}
 function start(){const host=doc.getElementById('training-workflow-panel'),opener=host.all().find(node=>node.tag==='button'&&node.textContent==='Record evidence review');opener.focus();opener.listeners.click();return {host,opener};}
 return {...h,nodes,previews,prompts,stages,frames,captures,restores,focusCalls,toasts,state,doc,page,current,record,parentOrigin,returnToRegister,flush,open,start,rpcCalls:()=>h.calls.filter(call=>call.path==='/rpc/review_training_evidence')};
}
test('learner evidence has a separate attachment action and decision cancellation returns focus without any RPC',async()=>{
 const h=evidenceRuntime(),host=await h.open(),buttons=host.all().filter(node=>node.tag==='button');assert.ok(buttons.some(node=>node.textContent==='Record evidence review'));assert.ok(!buttons.some(node=>node.textContent==='Review supporting evidence'));
 buttons.find(node=>node.textContent==='Preview supporting attachment').listeners.click();assert.equal(h.previews[0][0],h.record.certificate_url);
 const {opener}=h.start();assert.equal(h.captures.at(-1).focus,opener,'Capture the evidence-review opener before the first prompt awaits');assert.equal(h.prompts.length,1);assert.equal(h.prompts[0].options.title,'Evidence review');
 h.prompts[0].resolve(null);assert.equal(h.doc.activeElement,h.doc.body,'Shared prompt dismissal loses its own focus');await h.flush();
 assert.equal(h.doc.activeElement,opener);assert.equal(host.isConnected,true);assert.equal(h.restores.length,1);assert.equal(h.prompts.length,1);assert.equal(h.rpcCalls().length,0);assert.equal(h.calls.length,1);assert.equal(h.calls[0].options,undefined);assert.equal(h.stages[0].kind,'record');assert.equal(h.stages[0].row,h.record);
});
test('evidence-note cancellation or an empty note returns to the original review action without submitting a decision',async()=>{
 for(const note of [null,'','   ']){const h=evidenceRuntime();await h.open();const {host,opener}=h.start();h.prompts[0].resolve('reviewed');await h.flush();assert.equal(h.prompts.length,2);h.prompts[1].resolve(note);await h.flush();assert.equal(h.doc.activeElement,opener);assert.equal(host.isConnected,true);assert.equal(h.restores.length,1);assert.equal(h.rpcCalls().length,0);assert.equal(h.record.evidence_review_status,'pending');}
});
test('failed evidence submission retains its original panel with feedback and restores the review action',async()=>{
 const h=evidenceRuntime({failRpc:true});await h.open();const {host,opener}=h.start();h.prompts[0].resolve('reviewed');await h.flush();h.prompts[1].resolve('Evidence checked');await h.flush();
 assert.equal(h.rpcCalls().length,1);assert.equal(h.rpcCalls()[0].options.b.p_note,'Evidence checked');assert.equal(host.isConnected,true);assert.equal(h.doc.activeElement,opener);assert.equal(h.restores.length,1);assert.match(host.querySelector('.training-workflow-feedback').textContent,/Review submission failed/);
});
test('cancelled decision or note cannot steal focus after section, account, company, role or page changes',async()=>{
 for(const step of ['decision','note'])for(const change of ['section','user','company','role','page','dismiss']){
  const h=evidenceRuntime();await h.open();const {host,opener}=h.start();if(step==='note'){h.prompts[0].resolve('reviewed');await h.flush();}
  if(change==='section')h.c.lcuSwitch('sessions');else if(change==='user')h.c.prof.id='other-user';else if(change==='company')h.state.company='other-company';else if(change==='role')h.state.role='employee';else if(change==='page')h.page.className='inactive';else host.remove();
  h.prompts.at(-1).resolve(null);h.current.focus();const count=h.focusCalls.length;await h.flush();
  assert.equal(h.doc.activeElement,h.current,step+' '+change);assert.notEqual(h.doc.activeElement,opener);assert.equal(h.focusCalls.length,count);assert.equal(h.rpcCalls().length,0);assert.equal(h.restores.length,change==='dismiss'?0:1,'Only the original connected host requests guarded restoration');
 }
});
test('an identity change before an evidence-note response blocks the RPC and cannot restore old focus',async()=>{
 for(const change of ['company','user']){const h=evidenceRuntime();await h.open();h.start();h.prompts[0].resolve('reviewed');await h.flush();if(change==='company')h.state.company='other-company';else h.c.prof.id='other-user';h.prompts[1].resolve('Old context evidence');h.current.focus();await h.flush();assert.equal(h.rpcCalls().length,0);assert.equal(h.doc.activeElement,h.current);}
});
test('successful evidence review replaces the panel while preserving its original register origin and return callback',async()=>{
 const h=evidenceRuntime();await h.open();const {host}=h.start();h.prompts[0].resolve('reviewed');await h.flush();h.prompts[1].resolve('Evidence checked');await h.flush();const replacement=h.doc.getElementById('training-workflow-panel');
 assert.equal(h.rpcCalls().length,1);assert.equal(host.isConnected,false);assert.notEqual(replacement,host);assert.equal(replacement.trainingOrigin,h.parentOrigin);assert.equal(replacement.trainingReturn,h.returnToRegister);assert.equal(h.restores.length,0,'Successful replacement uses its existing parent origin instead of restoring a removed action');assert.equal(h.toasts.length,1);
});
