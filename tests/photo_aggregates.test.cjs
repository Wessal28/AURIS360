'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {aggregates}=require('../server/photo-aggregates.cjs');

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const company=uuid(1),site=uuid(2),area=uuid(3);
const period={period_start:'2026-06-01',period_end:'2026-06-30'};
const record={
  companies:{id:company,active:true,module_access:['events','inspection']},
  id:uuid(4),company_id:company,site_id:site,area_id:area,event_date:'2026-06-01T00:00:00Z',
  event_type:'injury',injury_type:'first_aid',body_part:'arm_hand',lost_time_days:0,
  confidentiality:'internal',reporter_mode:'named',status:'resolved'
};
const child={id:area,name:'Bay 2',parent_site_id:site,company_id:company,active:true};

test('incident distributions use exact project, period, named internal records and authorised site areas only',async()=>{
  const queries=[];
  const results=[
    [record],
    [{...record,companies:{...record.companies,module_access:null},id:uuid(5),status:'closed',lost_time_days:3,injury_type:'lti',
      event_date:'2026-06-30T23:59:59.999Z',body_part:'leg_foot'}],
    [{...record,id:uuid(6),injury_type:'near_miss'}],
    [],[child]
  ];
  const a=await aggregates(period,site,async path=>{queries.push(path);return results.shift();},company);
  assert.equal(queries.length,5);
  for (const path of queries.slice(0,4)) {
    assert.ok(path.startsWith('/events?'));
    assert.ok(path.includes('companies!inner(id,active,module_access)&companies.active=eq.true'));
    assert.ok(decodeURIComponent(path).includes('&companies.or=(module_access.is.null,module_access.cs.{events})'));
    assert.ok(path.includes('&site_id=eq.'+site));
    assert.ok(path.includes('&event_date=gte.2026-06-01T00:00:00.000Z&event_date=lt.2026-07-01T00:00:00.000Z'));
    assert.ok(path.includes('&status=in.(closed,resolved)&confidentiality=eq.internal&reporter_mode=eq.named'));
    assert.doesNotMatch(path,/description|department|person|reported_by|select=\*/);
  }
  assert.ok(queries[1].includes('&id=gt.'+record.id));
  assert.ok(queries[4].includes('&parent_site_id=eq.'+site+'&id=in.('+area+')'));
  assert.deepEqual(a,{accidents:{
    by_category:{'First aid':1,'Lost time injury':1},
    by_entity:{'Bay 2':2},days_by_entity:{'Bay 2':3},
    by_body_part:{'Arm / hand / finger':1,'Leg / foot / toe':1}
  }});
  assert.doesNotMatch(JSON.stringify(a),/00000000/);
});

test('empty, incomplete, inaccessible, private or mixed-scope event reads cannot be reported as zero or a partial breakdown',async()=>{
  const failures=[
    {companies:null}, {companies:{...record.companies,active:false}},
    {companies:{...record.companies,module_access:['inspection']}},
    {companies:{...record.companies,id:uuid(7)}},
    {company_id:uuid(8)}, {site_id:uuid(9)}, {event_date:'2026-07-01T00:00:00Z'},
    {event_date:'2026-05-31T23:59:59Z'}, {status:'draft'}, {status:'cancelled'},
    {confidentiality:'restricted'}, {reporter_mode:'anonymous'}, {event_type:'near_miss'}
  ];
  for (const patch of failures) {
    const rows=[[record,{...record,id:uuid(8),...patch}],[],[child]];
    assert.deepEqual(await aggregates(period,site,async()=>rows.shift(),company),{});
  }
  for (const get of [async()=>[],async()=>[record],async()=>null,async()=>{throw Error('denied');}])
    assert.deepEqual(await aggregates(period,site,get,company),{});
  let called=false;
  for (const [b,s,c] of [[{},site,company],[{...period,period_end:'2026-02-31'},site,company],[period,'bad',company],[period,site,null]])
    assert.deepEqual(await aggregates(b,s,async()=>{called=true;},c),{});
  assert.equal(called,false);
});

test('no arbitrary injury strings or foreign labels, no lost-days sum from missing values',async()=>{
  async function readArea(areaRecord,days) {
    const rows=[[{...record,body_part:'PRIVATE',injury_type:'PRIVATE',lost_time_days:days}],[],[areaRecord]];
    return (await aggregates(period,site,async()=>rows.shift(),company)).accidents;
  }
  const a=await readArea({...child,parent_site_id:uuid(10)},3);
  assert.deepEqual(a,{by_category:{Unclassified:1},by_body_part:{Unclassified:1}});
  const b=await readArea(child,null);
  assert.deepEqual(b.by_entity,{'Bay 2':1});
  assert.equal(b.days_by_entity,undefined);
  assert.deepEqual((await readArea(child,0)).days_by_entity,{'Bay 2':0});
});
