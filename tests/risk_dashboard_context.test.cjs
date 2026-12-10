'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const upgrade=fs.readFileSync('risk-assessment-upgrade.js','utf8');
const library=fs.readFileSync('auris-risk-library.js','utf8');
function section(start,end){const a=upgrade.indexOf(start),b=upgrade.indexOf(end,a);assert.ok(a>=0&&b>a,start);return upgrade.slice(a,b);}
const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));

function runtime(){
  const state={html:'',heading:'',notes:[],toggles:[],titles:[],savedUpdates:0,routes:[]};
  const node=()=>({children:[],textContent:'',addEventListener(name,fn){this[name]=fn;},appendChild(child){this.children.push(child);},after(child){state.notes.push(child.textContent);}});
  const heading={set textContent(value){state.heading=value;}},head={querySelector:()=>heading,appendChild:child=>state.toggles.push(child)};
  const map={before:child=>state.notes.push(child.textContent),after:child=>state.notes.push(child.textContent),querySelectorAll:()=>cells().map(cell=>({getAttribute:()=>cell.aria,set title(value){state.titles.push(value);}}))};
  const panel={querySelector:selector=>selector==='.rax-panel-head'?head:selector==='.rax-heatmap'?map:null};
  const target={get innerHTML(){return state.html;},set innerHTML(value){state.html=value;state.notes=[];state.toggles=[];state.titles=[];}};
  const register={innerHTML:'Original register'};
  const c={console,Date,JSON,Array,Object,Number,records:[],RX:{heatMode:'residual',saved:'mine',actions:[]},e:escape,ref:row=>row.id,title:row=>row.title||row.id,owner:()=> 'Assessor',status:value=>String(value||''),pill:level=>'<span>'+escape(level)+'</span>',empty:(title,detail)=>'<p>'+escape(title+' '+detail)+'</p>',dueSoon:()=>false,data:()=>c.records,updateSavedButtons:()=>state.savedUpdates++,raxSwitch:view=>{state.routes.push(view);return true;},document:{readyState:'loading',addEventListener(){},getElementById:id=>id==='rax-dashboard-body'?target:id==='ra-list'?register:null,querySelector:()=>panel,createElement:node}};
  c.window=c;vm.createContext(c);vm.runInContext(library,c);
  vm.runInContext(section('function rowHtml(','function renderMyWorkLegacy('),c);
  function cells(){return [...state.html.matchAll(/<button class="([^"]*rax-cell[^"]*)"[^>]*data-auris-module-args="([^"]*)"[^>]*aria-label="([^"]*)"><b>(\d+)<\/b><small>(\d+) hazards<\/small><\/button>/g)].map(match=>({className:match[1],factors:JSON.parse(decodeURIComponent(match[2])),aria:match[3],product:Number(match[4]),count:Number(match[5])}));}
  return {c,state,register,cells};
}
function fixtures(h){
  const low=h.c.AurisRiskLibrary.defaultMatrix();low.name='Fictional Low matrix';low.cells=low.cells.map(row=>row.map(()=> 'Low'));
  return [
    {id:'default-high',risk_matrix_snapshot:null,rows:[{rs:4,rop:3,rr:12,res_s:4,res_p:3,res_rr:12}]},
    {id:'custom-low',risk_matrix_snapshot:low,rows:[{rs:4,rop:3,rr:12,res_s:4,res_p:3,res_rr:12}]},
    {id:'unknown-band',rows:[{rs:4,rop:3,rr:12,res_s:4,res_p:3,res_rr:12}]},
    {id:'unassessed-residual',risk_matrix_snapshot:null,rows:[{rs:5,rop:5,rr:25,res_s:0,res_p:0,res_rr:0}]}
  ];
}

test('mixed matrices aggregate neutral factor counts without assigning universal numeric bands',()=>{
  const h=runtime();h.c.records=fixtures(h);const before=JSON.stringify(h.c.records);h.c.renderDashboard();
  const cells=h.cells();assert.equal(cells.length,25);assert.ok(cells.every(cell=>cell.className==='rax-cell neutral'));
  assert.equal(cells.find(cell=>String(cell.factors)==='3,4').count,3);
  assert.equal(cells.find(cell=>String(cell.factors)==='5,5').count,0);
  assert.ok(cells.every(cell=>!/critical|very.high|\bhigh\b|\bmedium\b|\blow\b/i.test(cell.aria)));
  assert.equal(h.state.heading,'Residual factor counts');assert.match(h.state.notes.join(' '),/combine recorded assessment matrices/);assert.match(h.state.notes.join(' '),/does not assign a shared risk band/);
  assert.match(h.state.html,/Unassessed: 1/);assert.equal(JSON.stringify(h.c.records),before);
});

test('initial and residual toggle counts only explicit factors and identifies the displayed mode',()=>{
  const h=runtime();h.c.records=fixtures(h);h.c.renderDashboard();h.state.toggles[0].click();
  assert.equal(h.state.heading,'Initial factor counts');assert.equal(h.cells().find(cell=>String(cell.factors)==='5,5').count,1);assert.match(h.state.html,/Unassessed: 0/);assert.ok(h.state.titles.every(title=>title.startsWith('Initial Factor product ')));
  h.state.toggles[0].click();assert.equal(h.state.heading,'Residual factor counts');assert.equal(h.cells().find(cell=>String(cell.factors)==='5,5').count,0);assert.match(h.state.html,/Unassessed: 1/);
});

test('residual summaries use recorded matrix context or saved bands, never current-editor thresholds',()=>{
  const h=runtime(),rows=fixtures(h);h.c.raMatrixSnapshot=h.c.AurisRiskLibrary.defaultMatrix();
  assert.equal(h.c.residualSummary(rows[0]).level,'High');assert.equal(h.c.residualSummary(rows[1]).level,'Low');
  assert.equal(h.c.residualSummary(rows[2]).level,'Band not recorded');
  assert.equal(h.c.residualSummary({...rows[2],risk_matrix_snapshot:{name:'Incomplete'}}).level,'Band not recorded');
  const recorded={...rows[1],rows:[{res_s:4,res_p:3,res_rr:12,res_rl:'Recorded contextual band'}]};assert.equal(h.c.residualSummary(recorded).level,'Recorded contextual band');
  for(const row of [{rs:5,rop:5,rr:25},{res_s:4,res_rr:12,res_rl:'High'},{res_p:3,res_rr:12,res_rl:'High'}]){
    const result=h.c.residualSummary({risk_matrix_snapshot:null,rows:[row]});assert.equal(result.score,0);assert.equal(result.level,'Not assessed');
  }
});

test('cancelled JSA navigation leaves the heat-cell filter, register and saved view untouched',()=>{
  const h=runtime();h.c.records=fixtures(h);h.c.raxSwitch=view=>{h.state.routes.push(view);return false;};
  h.c.raxHeatCell(3,4);assert.deepEqual(h.state.routes,['register']);assert.equal(h.c.RX.saved,'mine');assert.equal(h.state.savedUpdates,0);assert.equal(h.register.innerHTML,'Original register');
});

test('a heat-cell drill-through retains each matching assessment matrix rating',()=>{
  const h=runtime();h.c.records=fixtures(h);const before=JSON.stringify(h.c.records);h.c.raxHeatCell(3,4);
  assert.equal(h.c.RX.saved,'all');assert.equal(h.state.savedUpdates,1);assert.match(h.register.innerHTML,/default-high/);assert.match(h.register.innerHTML,/custom-low/);assert.match(h.register.innerHTML,/unknown-band/);assert.doesNotMatch(h.register.innerHTML,/unassessed-residual/);
  assert.match(h.register.innerHTML,/>High<\/span>/);assert.match(h.register.innerHTML,/>Low<\/span>/);assert.match(h.register.innerHTML,/>Band not recorded<\/span>/);assert.equal(JSON.stringify(h.c.records),before);
});
