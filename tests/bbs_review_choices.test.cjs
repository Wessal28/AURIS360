'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('bbs-observations.js','utf8');

function runtime(){
  const fields={},writes=[],notices=[];
  const hook='window.BbsTest={BBS:BBS,entityStatuses:entityStatuses,searchEntity:searchEntity,renderObserve:renderObserve,renderConfigGroup:renderConfigGroup,configPayload:configPayload,validateConfigJson:validateConfigJson,validateObservation:validateObservation,configGroups:CONFIG_GROUPS,quiet:function(){loadData=async function(){};render=function(){};window.bbsOpenObservation=function(){};},remember:rememberConfigInputs,bindConfig:bindConfig};';
  const c={console,Date,Set,Array,JSON,Object,Promise,Math,prof:{id:'actor',company_id:'company-a',role:'admin'},co:{id:'company-a'},ccid:()=> 'company-a',activeRole:()=> 'admin',toast:message=>notices.push(message),document:{readyState:'loading',addEventListener(){},getElementById:id=>fields[id]||null,querySelectorAll:()=>[]},api:async(path,options)=>{if(options){writes.push({path,options});return [{...options.b,id:path==='/safety_observations'?'observation-a':'child-a'}];}return [];}};
  c.window=c;vm.createContext(c);vm.runInContext(source.replace('function register(){',hook+'function register(){'),c);c.BbsTest.quiet();c.BbsTest.BBS.data={programmes:[],items:[],observations:[],details:[],responses:[],observationBarriers:[],feedback:[],configVersions:[]};
  return {c,fields,writes,notices,field:(id,value)=>fields[id]={id,value:value??'',checked:false,addEventListener(){}},test:c.BbsTest};
}

test('programme and library filters include their authoritative states and preserve historic status values',()=>{
  const h=runtime();
  h.test.BBS.data.programmes=[{status:'retired',name:'Historic programme'}];
  assert.deepEqual(Array.from(h.test.entityStatuses('programmes'),pair=>pair[0]),['all','draft','review','published','active','paused','completed','evaluated','archived','retired']);
  assert.equal(h.test.entityStatuses('programmes').find(pair=>pair[0]==='review')[1],'In review');
  assert.deepEqual(Array.from(h.test.entityStatuses('items'),pair=>pair[0]),['all','draft','validated','published','active','retired']);
  h.test.BBS.tab='programmes';
  for(const status of ['draft','review','published','active','paused','completed','evaluated','archived','retired']){
    h.test.BBS.filters.status=status;assert.equal(h.test.searchEntity({status,name:'Fixture'}),true);assert.equal(h.test.searchEntity({status:'other',name:'Fixture'}),false);
  }
});

test('new observations offer unanswered work-status and severity choices and drafts keep them null',async()=>{
  const h=runtime(),html=h.test.renderObserve();
  assert.match(html,/Select the observed work status/);assert.match(html,/Select potential severity/);
  assert.doesNotMatch(html,/value="continued_safely" selected|value="low" selected/);
  h.field('bbs-o-mode','identified');h.field('bbs-o-type','planned');h.field('bbs-o-subject','none');h.field('bbs-o-referral','none');
  await h.c.bbsSaveObservation(false);
  const core=h.writes.find(row=>row.path==='/safety_observations').options.b,details=h.writes.find(row=>row.path==='/bbs_observation_details').options.b;
  assert.equal(core.severity,null);assert.equal(core.immediate_action_taken,null);assert.equal(core.stopped_work,null);assert.equal(details.work_status,null);assert.equal(details.potential_severity,null);assert.equal(details.workflow_status,'draft');
});

test('submission requires each explicit choice and retains the existing critical referral validation',()=>{
  const h=runtime();h.field('bbs-o-location','Site');h.field('bbs-o-task','Task');h.field('bbs-o-facts','').checked=true;
  assert.throws(()=>h.test.validateObservation([],true),error=>error.fieldId==='bbs-o-work-status');
  h.field('bbs-o-work-status','continued_safely');assert.throws(()=>h.test.validateObservation([],true),error=>error.fieldId==='bbs-o-severity');
  h.field('bbs-o-severity','low');h.field('bbs-o-risk','At-risk finding');h.field('bbs-barrier-0','').checked=true;h.field('bbs-o-referral','none');h.field('bbs-o-feedback-status','not_given');
  assert.throws(()=>h.test.validateObservation([{result:'at_risk',critical_flag:true}],true),/immediate response and routing/);
  h.fields['bbs-o-referral'].value='hazard';assert.doesNotThrow(()=>h.test.validateObservation([{result:'at_risk',critical_flag:true}],true));
});

test('all configuration groups remain available and advanced values preserve unknown nested data',async()=>{
  const h=runtime();assert.equal(h.test.configGroups.length,14);
  h.test.BBS.configGroup='General';h.test.BBS.data.configVersions=[{id:'before',version_no:3,name:'Saved configuration',status:'published',payload:{General:{enabled:true,nested:{existing:'retained'}},'Programmes':{policy:'retained'},minimum_group_size:5}}];
  const html=h.test.renderConfigGroup();assert.match(html,/<details class="bbs-advanced-config"><summary>Advanced configuration/);assert.match(html,/data-bbs-config-key="enabled"/);assert.match(html,/Saved version 3/);
  h.field('bbs-c-json',JSON.stringify({enabled:false,nested:{existing:'retained'}}));h.field('bbs-c-name','Draft update');h.field('bbs-c-effective','2026-12-10');h.field('bbs-c-reason','Clarified stored setting');
  await h.c.bbsSaveConfig(false);
  const saved=h.writes.find(row=>row.path==='/bbs_config_versions').options.b;
  assert.equal(saved.status,'draft');assert.equal(saved.version_no,4);assert.equal(saved.payload.General.enabled,false);assert.equal(saved.payload.General.nested.existing,'retained');assert.equal(saved.payload.Programmes.policy,'retained');assert.equal(saved.payload.minimum_group_size,5);
});

test('configuration rejects malformed or unsafe JSON before persistence and retains entered text',async()=>{
  const h=runtime();h.test.BBS.configGroup='General';h.field('bbs-c-json','{"enabled":');h.field('bbs-c-reason','Reason');
  await h.c.bbsSaveConfig(true);assert.equal(h.writes.length,0);assert.equal(h.fields['bbs-c-json'].value,'{"enabled":');
  h.fields['bbs-c-json'].value='{"__proto__":{"polluted":true}}';await h.c.bbsSaveConfig(false);assert.equal(h.writes.length,0);assert.match(h.notices.at(-1),/unsupported property/);
  h.fields['bbs-c-json'].value='[]';await h.c.bbsSaveConfig(false);assert.equal(h.writes.length,0);assert.match(h.notices.at(-1),/JSON object/);
  h.fields['bbs-c-json'].value='{"limit":1e999}';await h.c.bbsSaveConfig(false);assert.equal(h.writes.length,0);assert.match(h.notices.at(-1),/must be finite/);
});

test('known numeric settings keep their existing zero fallbacks through save and reopen',async()=>{
  for(const [group,input,key,fallback,nonzero] of [
    ['Permissions & Privacy','bbs-c-group','minimum_group_size',5,7],
    ['Quality Workflow','bbs-c-sla','review_sla_hours',48,36]
  ]){
    const h=runtime();h.test.BBS.configGroup=group;
    for(const [id,value] of Object.entries({'bbs-c-modes':'identified, confidential','bbs-c-group':'0','bbs-c-observed':'optional','bbs-c-photo':'minimise','bbs-c-ranking':'disabled','bbs-c-sla':'0','bbs-c-self':'blocked','bbs-c-return':'Insufficient context','bbs-c-reason':'Preserve existing configuration semantics'}))h.field(id,value);
    await h.c.bbsSaveConfig(true);
    const first=h.writes.find(row=>row.path==='/bbs_config_versions').options.b;
    assert.equal(first.payload[key],fallback);
    assert.match(h.test.renderConfigGroup(),new RegExp('id="'+input+'" type="number" value="'+fallback+'"'));
    h.fields[input].value=String(nonzero);await h.c.bbsSaveConfig(false);
    const second=h.writes.filter(row=>row.path==='/bbs_config_versions').at(-1).options.b;
    assert.equal(second.payload[key],nonzero);
    assert.match(h.test.renderConfigGroup(),new RegExp('id="'+input+'" type="number" value="'+nonzero+'"'));
  }
});

test('configuration-area navigation restores unfinished values without saving a version',()=>{
  const h=runtime();h.test.BBS.configGroup='General';h.field('bbs-c-json','{"local_note":"Unfinished draft"}').id='bbs-c-json';h.field('bbs-c-name','Working name').id='bbs-c-name';
  h.c.document.querySelectorAll=selector=>selector.includes('bbs-c-')?Object.values(h.fields):[];
  h.c.bbsConfigGroup('Programmes');h.fields['bbs-c-json'].value='{"other_area":true}';h.fields['bbs-c-name'].value='Other area';h.c.bbsConfigGroup('General');
  h.test.bindConfig();assert.equal(h.fields['bbs-c-json'].value,'{"local_note":"Unfinished draft"}');assert.equal(h.fields['bbs-c-name'].value,'Working name');assert.equal(h.writes.length,0);
});
