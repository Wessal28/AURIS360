'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync('auris-core.js','utf8')+'\n'+fs.readFileSync('contractor-assessment-workspace.js','utf8');
function between(start,end){const a=core.indexOf(start),b=core.indexOf(end,a);assert.ok(a>=0&&b>a);return core.slice(a,b);}
test('static contractor assessment actions recover safely before their first lazy asset loads',async()=>{
  const messages=[],c={toast:message=>messages.push(message),Promise};vm.createContext(c);
  vm.runInContext(between('// Contractor assessments load','// -- AUTHORISATION TO WORK'),c);
  await c.cpaLoad();c.cpaNew();await c.cevLoad();c.cevNew();assert.equal(messages.length,4);
  const waiting=c.cpaLoad;vm.runInContext(fs.readFileSync('contractor-assessment-workspace.js','utf8'),c);assert.notEqual(c.cpaLoad,waiting);
});
function assessment(){
  const nodes={},writes=[],messages=[];
  const node=(value='')=>({value,checked:false,textContent:'',style:{},after(){}});
  const c={document:{getElementById:id=>nodes[id]||null,createElement:()=>({setAttribute(){},textContent:''})},ccid:()=> 'company-a',prof:{id:'actor'},cpaEditingId:null,cpaAnswersTouched:false,conPAData:[],toast:(msg)=>messages.push(msg),api:async(url,opts)=>{writes.push({url,body:opts.b});},cpaFormBack(){},toastActionError(){},console};
  vm.createContext(c);
  vm.runInContext(between('const CPA_QUESTIONS=','function cpaBuildSections(){').replace('var cpaAnswersTouched=false;',''),c);
  vm.runInContext(between('function cpaCalcScore(','async function cpaLoad('),c);
  vm.runInContext(between('async function cpaSave(){','async function cpaDeleteRow('),c);
  const questions=vm.runInContext('CPA_QUESTIONS',c);
  for(const id of ['cpaf-contractor','cpaf-date','cpaf-assessor','cpaf-result','cpaf-conditions','cpaf-comments','cpa-total-score','cpa-score-display','cpa-answer-progress'])nodes[id]=node();
  nodes['cpaf-contractor'].value='contractor-a';nodes['cpaf-result'].value='pending';
  for(const q of questions)for(const suffix of ['y','n','na'])nodes['cpa-'+q.field+'-'+suffix]=node();
  return {c,nodes,writes,messages,questions,answer(index,value){for(const suffix of ['y','n','na'])nodes['cpa-'+questions[index].field+'-'+suffix].checked=suffix===value;}};
}
test('partial contractor answers cannot become a final assessment or automatic approval',async()=>{
  const h=assessment();h.answer(0,'y');h.c.cpaCalcScore();
  assert.equal(h.nodes['cpaf-result'].value,'pending');assert.match(h.nodes['cpa-answer-progress'].textContent,/1\/13 answered/);
  h.nodes['cpaf-result'].value='approved';await h.c.cpaSave();assert.equal(h.writes.length,0);assert.match(h.messages.at(-1),/Answer all/);
  h.nodes['cpaf-result'].value='pending';await h.c.cpaSave();assert.equal(h.writes[0].body.result,'pending');assert.equal(h.writes[0].body.has_insurance,null);assert.equal(h.writes[1].body.status,'pending');
});
test('final N/A assessment requires an explanation; an entirely excluded scope is not scored as approval',async()=>{
  const h=assessment();h.questions.forEach((_,i)=>h.answer(i,i===1?'na':'y'));h.nodes['cpaf-result'].value='approved';h.c.cpaAnswersTouched=true;
  await h.c.cpaSave();assert.equal(h.writes.length,0);assert.match(h.messages.at(-1),/Explain/);
  h.nodes['cpaf-comments'].value='Insurance scope: covered by owner policy; checked against this work package.';await h.c.cpaSave();assert.equal(h.writes[0].body.has_insurance,null);assert.equal(h.writes[0].body.score,100);
  const empty=assessment();empty.questions.forEach((_,i)=>empty.answer(i,'na'));empty.nodes['cpaf-result'].value='approved';await empty.c.cpaSave();assert.equal(empty.writes.length,0);assert.match(empty.messages.at(-1),/No applicable items/);
});
test('metadata-only edits retain historical answers, score and result without interpreting null as N/A',async()=>{
  const h=assessment();h.c.cpaEditingId='existing';h.c.conPAData=[{id:'existing',has_registration:true,has_insurance:null,score:76,result:'conditional'}];h.nodes['cpaf-result'].value='conditional';h.nodes['cpaf-comments'].value='Corrected assessor notes';
  h.c.cpaCalcScore(false);await h.c.cpaSave();assert.equal(h.writes.length,1);assert.equal(h.writes[0].body.has_registration,true);assert.equal(h.writes[0].body.has_insurance,null);assert.equal(h.writes[0].body.score,76);assert.equal(h.writes[0].body.result,'conditional');assert.equal(h.writes[0].body.assessor_comments,'Corrected assessor notes');
});
test('risk dropdowns use the selected snapshot criteria, including custom company wording',()=>{
  const c={raMatrixSnapshot:null,AurisRiskLibrary:{validateMatrix:x=>x},escH:x=>String(x)};vm.createContext(c);vm.runInContext(between('function raCriterionLabels(','function raCalcRL('),c);
  assert.match(c.raRsSelect(1),/Negligible/);assert.doesNotMatch(c.raRsSelect(1),/Fatality/);
  c.raMatrixSnapshot={severity:['S one','S two','S three','S four','S five'],likelihood:['P one','P two','P three','P four','P five']};
  assert.match(c.raRsSelect(4),/S four/);assert.match(c.raRopSelect(2),/P two/);assert.doesNotMatch(c.raRopSelect(2),/Unlikely/);
});
test('inspection category progress distinguishes unanswered and N/A without changing original answers',()=>{
  const c={document:{}};c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync('review-operational-forms.js','utf8'),c);
  const row=(category,value)=>({dataset:{category},querySelector:()=>value?{value}:null});const rows=[row('PPE','good'),row('PPE',null),row('PPE','na'),row('Fire','insufficient')];
  const stats=JSON.parse(JSON.stringify(c.AurisOperationalFormReview.categorySummary(rows)));
  assert.deepEqual(stats,[{name:'PPE',total:3,answered:2,notApplicable:1},{name:'Fire',total:1,answered:1,notApplicable:0}]);assert.equal(rows[1].querySelector(),null);
});
