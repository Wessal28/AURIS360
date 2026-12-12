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
test('learner evidence has a separate attachment action and an explicitly named cancellable review decision',async()=>{
 const h=runtime(),nodes=[],previews=[],prompts=[],stages=[];
 function element(tag){const node={tag,children:[],style:{},textContent:'',listeners:{},appendChild(child){this.children.push(child);return child;},append(...children){this.children.push(...children);},addEventListener(type,fn){this.listeners[type]=fn;},scrollIntoView(){},remove(){this.removed=true;},get isConnected(){return !this.removed;}};nodes.push(node);return node;}
 const page=element('section');page.id='page-training';const list=element('section');list.id='train-view-followup';
 const record={id:'record-one',company_id:'client',person_name:'Learner',training_topic:'Noise',certificate_url:'/evidence.pdf',attendance_status:'attended',passed:null,evidence_review_status:'pending'};
 Object.assign(h.c,{document:{createElement:element,getElementById:id=>nodes.find(node=>node.id===id&&!node.removed)},lcuSwitch(){},isMgr:()=>true,api:async(path,options)=>{h.calls.push({path,options});return [record];},appPrompt:async options=>{prompts.push(options);return null;},trainingPreviewAttachment:(...args)=>previews.push(args),AurisTrainingReview:{assuranceHtml:(kind,row)=>{stages.push({kind,row});return '<p>Evidence stages</p>';}},toastActionError:(_action,_module,error)=>{throw error;}});
 await h.c.TrainingWorkflow.viewRecord(record.id);
 const buttons=nodes.filter(node=>node.tag==='button');assert.ok(buttons.some(node=>node.textContent==='Record evidence review'));assert.ok(!buttons.some(node=>node.textContent==='Review supporting evidence'));
 buttons.find(node=>node.textContent==='Preview supporting attachment').listeners.click();assert.equal(previews[0][0],record.certificate_url);
 buttons.find(node=>node.textContent==='Record evidence review').listeners.click();await Promise.resolve();await Promise.resolve();assert.equal(prompts.length,1);assert.equal(h.calls.length,1);assert.equal(h.calls[0].options,undefined);assert.equal(stages[0].kind,'record');assert.equal(stages[0].row,record);
});
