const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const upgrade=fs.readFileSync('risk-assessment-upgrade.js','utf8');
const editorAsset=fs.readFileSync('risk-hazard-editor.js','utf8');
function bindEditor(c){
 c.window=c;c.confirm=c.confirm||(()=>true);vm.createContext(c);vm.runInContext(editorAsset,c);
 const editor=c.AurisRiskHazardEditor.create({company:c.company,currentId:c.currentId,me:c.me,e:c.e,field:c.field,openDrawer:c.openDrawer,empty:c.empty,getVal:c.getVal,get closeCheck(){return c.drawerCloseCheck;},set closeCheck(value){c.drawerCloseCheck=value;}});
 c.raxOpenHazardRow=editor.open;c.raxFindRowControls=editor.findControls;
}
function runtime(){
 let company='fictional-a',record='ra-a',html='',closed=0;
 const node=value=>({value:value||'',textContent:'',innerHTML:'<option value="4">4 · Matrix criterion</option>',disabled:false,handlers:{},addEventListener(type,fn){this.handlers[type]=fn;}});
 const sources={};for(const [selector,value] of Object.entries({'.ra-task-step':'Inspect pump','.ra-hazard':'Moving parts','.ra-harm':'Injury','.ra-controls':'Guard','.ra-further-controls':'Isolate','.ra-hoc':'Engineering','.ra-legal':'Ref','.ra-target-date':'2026-12-20','.rs':'4','.rop':'4','.r-rs':'4','.r-rop':'2','.ra-action-by':'Alex','.ra-action-external':''}))sources[selector]=node(value);
 sources['.ra-row-num']={textContent:'2'};
 const row={isConnected:true,events:[],querySelector:s=>sources[s]||null,dispatchEvent(event){this.events.push(event.type);}},nodes={'ra-selected-matrix-label':{textContent:'Fictional custom matrix revision 3'}};
 const calculations=[],previews=[],messages=[];
 const c={window:{},document:{getElementById:id=>nodes[id]||null},company:()=>company,currentId:()=>record,me:()=>({id:'fictional-user'}),e:s=>String(s),toast:s=>messages.push(s),
 field:(label,id,type,opts)=>'<label for="'+id+'">'+label+'</label><'+(type==='textarea'?'textarea':type==='select'?'select':'input')+' id="'+id+'">'+(opts||'')+'</'+(type==='textarea'?'textarea':type==='select'?'select':'input')+'>',
 openDrawer(title,body,footer){html=body+footer;for(const match of html.matchAll(/id="([^"]+)"/g))nodes[match[1]]=node();},
 raRiskLevelFromFactors(s,p){previews.push([s,p]);return 'Custom matrix band';},raCalcRL(source){calculations.push(source);},raUpdateQualityPanel(){},raxCloseDrawer(){closed++;},raxFindRowControls(){},Event:class{constructor(type){this.type=type;}}};
 bindEditor(c);return {c,row,sources,nodes,calculations,previews,messages,html:()=>html,closed:()=>closed,company:v=>company=v,record:v=>record=v};
}
test('expanded row keeps matrix criteria and independently previews initial and residual risk',()=>{
 const r=runtime();r.c.raxOpenHazardRow(r.row);
 for(const label of ['Task and hazard','Consequences and existing controls','Initial score','Additional controls','Residual score','Action owner and target date'])assert.ok(r.html().includes(label));
 assert.match(r.html(),/Fictional custom matrix revision 3/);assert.match(r.html(),/4 · Matrix criterion/);
 assert.equal(r.nodes['rax-row-score'].textContent,'Score 16 · Custom matrix band');
 assert.equal(r.nodes['rax-row-r-score'].textContent,'Score 8 · Custom matrix band');
 // A residual severity equal to the initial severity is valid; the existing matrix decides the band.
 assert.equal(r.nodes['rax-row-r-rs'].value,'4');assert.deepEqual(r.previews,[[4,4],[4,2]]);
});
test('row edits remain staged until Apply, preserve owner/date, and recalculate the same source row',()=>{
 const r=runtime();r.c.raxOpenHazardRow(r.row);r.nodes['rax-row-1'].value='Updated hazard';r.nodes['rax-row-r-rop'].value='1';
 assert.equal(r.sources['.ra-hazard'].value,'Moving parts');r.nodes['rax-row-save'].handlers.click();
 assert.equal(r.sources['.ra-hazard'].value,'Updated hazard');assert.equal(r.sources['.r-rop'].value,'1');assert.equal(r.sources['.r-rs'].value,'4');
 assert.equal(r.sources['.ra-action-by'].value,'Alex');assert.equal(r.sources['.ra-target-date'].value,'2026-12-20');
 assert.deepEqual(r.calculations,[r.sources['.rs'],r.sources['.r-rs']]);assert.deepEqual(r.row.events,['input']);assert.equal(r.closed(),1);
});
test('locked, removed, or changed-company rows cannot be modified through a stale drawer',()=>{
 for(const change of [r=>r.sources['.ra-hazard'].disabled=true,r=>r.row.isConnected=false,r=>r.company('fictional-b'),r=>r.record('ra-b')]){
  const r=runtime();r.c.raxOpenHazardRow(r.row);r.nodes['rax-row-1'].value='Must not apply';change(r);r.nodes['rax-row-save'].handlers.click();assert.equal(r.sources['.ra-hazard'].value,'Moving parts');assert.equal(r.calculations.length,0);assert.match(r.messages[0],/changed|read only/);
 }
 const r=runtime();r.sources['.ra-hazard'].disabled=true;r.c.raxOpenHazardRow(r.row);assert.equal(r.html(),'');assert.match(r.messages[0],/read only/);
});
test('compact summaries use source values and risk badges without mutating the saved model or invoking services',()=>{
 const r=runtime(),source=fs.readFileSync('risk-assessment-compact.js','utf8');
 r.sources['.rl']={textContent:'16 Custom initial band'};r.sources['.r-rl']={textContent:'8 Custom residual band'};
 const context={window:{},document:{},requestAnimationFrame(){},getComputedStyle(){}};vm.createContext(context);vm.runInContext(source,context);
 const before=JSON.stringify(r.sources),summary=context.window.AurisRiskCompact.rowSummary(r.row);
 assert.equal(summary.hazard,'Moving parts');assert.equal(summary.initial,'16 Custom initial band');assert.equal(summary.residual,'8 Custom residual band');assert.equal(summary.readOnly,false);assert.equal(JSON.stringify(r.sources),before);
  r.sources['.rl']={textContent:'16Custom initial band',dataset:{score:'16',level:'Custom initial band'}};assert.equal(context.window.AurisRiskCompact.rowSummary(r.row).initial,'16 · Custom initial band');
 assert.match(source,/compact=true,rowMode=true/);assert.doesNotMatch(source,/\bfetch\(|\bapi\(|\braCollectRows\s*=|\braSave\s*=/);
});
test('row editor retains configured hierarchy choices rather than accepting arbitrary free text',()=>{
 const r=runtime();r.sources['.ra-hoc'].tagName='SELECT';r.sources['.ra-hoc'].innerHTML='<option value="engineering">Engineering control</option><option value="isolation">Isolation</option>';
 r.sources['.ra-hoc'].value='isolation';r.c.raxOpenHazardRow(r.row);
 assert.match(r.html(),/<select id="rax-row-5"><option value="engineering">Engineering control<\/option><option value="isolation">Isolation<\/option><\/select>/);
 assert.equal(r.nodes['rax-row-5'].value,'isolation');r.nodes['rax-row-save'].handlers.click();assert.equal(r.sources['.ra-hoc'].value,'isolation');
});
test('focused HIRA editor includes category and preserves every source field until Apply',()=>{
 const r=runtime();r.sources['.ra-hcat']={value:'Chemical',tagName:'SELECT',innerHTML:'<option value="">Choose category</option><option>Chemical</option><option>Biological</option>'};r.sources['.ra-who']={value:'Operators'};
 r.c.raxOpenHazardRow(r.row);const category=r.html().match(/for="([^"]+)">Hazard category/)[1],people=r.html().match(/for="([^"]+)">People exposed/)[1];
 assert.equal(r.nodes[category].value,'Chemical');assert.equal(r.nodes[people].value,'Operators');r.nodes[category].value='Biological';r.nodes[people].value='Operators and cleaners';
 assert.equal(r.sources['.ra-hcat'].value,'Chemical');r.nodes['rax-row-save'].handlers.click();assert.equal(r.sources['.ra-hcat'].value,'Biological');assert.equal(r.sources['.ra-who'].value,'Operators and cleaners');assert.equal(r.sources['.ra-action-by'].value,'Alex');assert.equal(r.sources['.ra-target-date'].value,'2026-12-20');
 const c={window:{},document:{},requestAnimationFrame(){}};vm.createContext(c);vm.runInContext(fs.readFileSync('risk-assessment-compact.js','utf8'),c);assert.equal(c.window.AurisRiskCompact.rowSummary(r.row).category,'Biological');
});
test('changed source fields or matrix snapshots cannot be overwritten through an already open editor',()=>{
 for(const invalidate of [r=>r.sources['.ra-controls'].value='New source control',r=>r.c.raMatrixSnapshot={version:2},r=>r.c._authSessionGeneration=2]){
  const r=runtime();r.c.raMatrixSnapshot={version:1};r.c._authSessionGeneration=1;r.c.raxOpenHazardRow(r.row);r.nodes['rax-row-1'].value='Pending edit';invalidate(r);r.nodes['rax-row-save'].handlers.click();assert.equal(r.sources['.ra-hazard'].value,'Moving parts');assert.equal(r.calculations.length,0);assert.match(r.messages[0],/assessment changed/);
 }
 const r=runtime();r.c.raMatrixSnapshot={version:1};r.c.raxOpenHazardRow(r.row);r.c.raMatrixSnapshot={version:2};r.nodes['rax-row-rs'].handlers.change();assert.match(r.nodes['rax-row-score'].textContent,/context changed/);
});
test('Cancel and Escape closure retain the staged row when discard is declined and restore the opener after confirmation',()=>{
 const r=runtime();let removed=0,focused=0,confirmed=0;r.nodes['rax-drawer-bg']={classList:{remove(){removed++;}}};r.c.drawerTrigger={isConnected:true,focus(){focused++;}};
 const start=upgrade.indexOf('window.raxCloseDrawer=');vm.runInContext(upgrade.slice(start,upgrade.indexOf('\nfunction field(',start)),r.c);
 r.c.raxOpenHazardRow(r.row);r.nodes['rax-row-1'].value='Unapplied hazard';r.c.confirm=()=>{confirmed++;return false;};assert.equal(r.c.raxCloseDrawer(),false);assert.equal(removed,0);assert.equal(focused,0);assert.equal(r.sources['.ra-hazard'].value,'Moving parts');
 r.c.confirm=()=>{confirmed++;return true;};assert.equal(r.c.raxCloseDrawer(),true);assert.equal(removed,1);assert.equal(focused,1);assert.equal(confirmed,2);assert.equal(r.sources['.ra-hazard'].value,'Moving parts');assert.equal(r.calculations.length,0);
});
test('missing residual factors remain Not assessed when initial factors change',()=>{
 const r=runtime();r.sources['.r-rs'].value='';r.sources['.r-rop'].value='';r.c.raxOpenHazardRow(r.row);r.nodes['rax-row-rs'].value='5';r.nodes['rax-row-rop'].value='4';r.nodes['rax-row-rs'].handlers.change();assert.equal(r.nodes['rax-row-r-score'].textContent,'Not assessed');assert.equal(r.nodes['rax-row-r-rs'].value,'');assert.equal(r.nodes['rax-row-r-rop'].value,'');
});
function libraryRuntime(){
 let company='a',record='ra-a',user='user-a',role='manager',open=true;const nodes={},requests=[];
 class Node{
  constructor(id){this.id=id;this.isConnected=true;this.value='';this.children=[];this.handlers={};this.dataset={};nodes[id]=this;}
  set innerHTML(value){this.html=value;this.children.forEach(child=>child.isConnected=false);this.children=[];for(const match of value.matchAll(/id="([^"]+)"/g)){const child=new Node(match[1]);child.parent=this;this.children.push(child);}for(const match of value.matchAll(/data-control-index="([^"]+)"/g)){const child=new Node('control-button-'+match[1]);child.dataset.controlIndex=match[1];child.parent=this;this.children.push(child);}}
  get innerHTML(){return this.html||'';}
  closest(){return drawer;}
  contains(node){return node===this||this.children.some(child=>child.contains(node));}
  addEventListener(type,handler){this.handlers[type]=handler;}
  querySelectorAll(){return this.children.filter(child=>child.dataset.controlIndex!==undefined);}
 }
 const drawer={classList:{contains:()=>open}},target=new Node('rax-row-library');new Node('rax-row-0').value='Moving parts';new Node('rax-row-1').value='Existing control';new Node('rax-row-2').value='isolation';nodes['rax-row-2'].tagName='SELECT';nodes['rax-row-2'].options=[{value:'isolation'},{value:'engineering'}];
 const c={document:{getElementById:id=>nodes[id]},company:()=>company,currentId:()=>record,me:()=>({id:user}),activeRole:()=>role,raLibCompanyQuery:()=> '&company_id=eq.'+company,api:url=>new Promise((resolve,reject)=>requests.push({url,resolve,reject})),e:value=>String(value),field:(label,id)=>'<input id="'+id+'">',getVal:id=>nodes[id].value,empty:()=> 'No matching controls'};
 bindEditor(c);return {c,nodes,target,requests,entries:[['Hazard','.ra-hazard'],['Existing controls','.ra-controls'],['Hierarchy','.ra-hoc']],company:v=>company=v,record:v=>record=v,user:v=>user=v,role:v=>role=v,open:v=>open=v,replace:()=>new Node('rax-row-library')};
}
const controls=[{hazard_type:'Moving parts',hierarchy_level:'engineering',control_description:'Fit a suitable guard'}];
test('pending control-library results are discarded after scope changes, drawer replacement or closure',async()=>{
 for(const invalidate of [r=>r.company('b'),r=>r.record('ra-b'),r=>r.user('user-b'),r=>r.role('reader'),r=>r.target.isConnected=false,r=>r.replace(),r=>r.open(false)]){
  const r=libraryRuntime(),pending=r.c.raxFindRowControls(r.entries);assert.match(r.requests[0].url,/company_id=eq.a/);invalidate(r);r.requests[0].resolve(controls);await pending;
  assert.match(r.target.innerHTML,/Loading controls/);assert.equal(r.nodes['rax-control-results'],undefined);assert.equal(r.nodes['rax-row-1'].value,'Existing control');
 }
});
test('newer library requests supersede older results and stale Add handlers cannot edit replacement rows',async()=>{
 const r=libraryRuntime(),old=r.c.raxFindRowControls(r.entries),latest=r.c.raxFindRowControls(r.entries);
 r.requests[1].resolve(controls);await latest;const results=r.nodes['rax-control-results'],button=results.children[0];assert.match(results.innerHTML,/Fit a suitable guard/);
 r.requests[0].resolve([{...controls[0],control_description:'Older control'}]);await old;assert.match(results.innerHTML,/Fit a suitable guard/);assert.doesNotMatch(results.innerHTML,/Older control/);
 r.role('reader');button.handlers.click();assert.equal(r.nodes['rax-row-1'].value,'Existing control');
 r.role('manager');r.replace();button.handlers.click();assert.equal(r.nodes['rax-row-1'].value,'Existing control');
});
test('current library choice applies to its staged row while unknown hierarchy values preserve the existing selection',async()=>{
 const r=libraryRuntime(),pending=r.c.raxFindRowControls(r.entries);r.requests[0].resolve([{...controls[0],hierarchy_level:'unknown-level'}]);await pending;
 r.nodes['rax-control-results'].children[0].handlers.click();assert.equal(r.nodes['rax-row-1'].value,'Existing control\nFit a suitable guard');assert.equal(r.nodes['rax-row-2'].value,'isolation');
});
test('compact disclosures preserve the same status and approval control nodes and reopen in full mode',()=>{
 const source=fs.readFileSync('risk-assessment-compact.js','utf8');
 class Node{
  constructor(){this.children=[];this.classList={contains:className=>this.className===className,toggle:(name,value)=>this.compact=value};}
  appendChild(node){if(node.parentElement)node.parentElement.children.splice(node.parentElement.children.indexOf(node),1);this.children.push(node);node.parentElement=this;return node;}
  insertBefore(node,before){this.children.splice(this.children.indexOf(before),0,node);node.parentElement=this;}
 }
 const page=new Node(),statusRow=new Node(),status=new Node(),approval=new Node();status.value='pending_review';status.handlers={change:()=> 'Existing workflow callback'};page.appendChild(statusRow);statusRow.appendChild(status);
 const c={compact:false,document:{createElement:()=>new Node(),getElementById:()=>null},schedule(){}};vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('function element('),source.indexOf('function fullTable(')),c);
 vm.runInContext(source.slice(source.indexOf('function setMode('),source.indexOf('function mount(')),c);
 const details=c.disclosure(statusRow,'Workflow and approval controls','rax-compact-workflow');details.appendChild(approval);const originalHandler=status.handlers.change;
 assert.equal(details.open,true);assert.equal(details.children[1],statusRow);assert.equal(statusRow.children[0],status);
 page.querySelectorAll=()=>[details];c.setMode(page,true);assert.equal(details.open,false);assert.equal(status.value,'pending_review');assert.equal(status.handlers.change,originalHandler);assert.equal(details.children[2],approval);
 c.setMode(page,false);assert.equal(details.open,true);assert.equal(statusRow.children[0],status);assert.equal(details.children[2],approval);
});
