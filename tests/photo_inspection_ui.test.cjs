'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {blank,validate,applySuggestion,risk,privateUrl}=require('../auris-photo-inspections.js');
const {draft}=require('../server/photo-validation.cjs');
const uuid=()=>crypto.randomUUID();
function fixture(){
  const b=blank(), owner=uuid(),person=uuid(), photo=uuid();
  const p={people:[{id:owner,can_own:true},{id:person,can_receive:true,email_ok:true}]};
  b.photos.push({id:photo,note:'Example'});
  b.location='Example bay'; b.recipients=[{user_id:person,channels:['email']}];
  const s={id:uuid(),photo_id:photo,observation:'Box on floor',hazard:'Obstruction',category:'Access',context:'Confirm route',actions:['Remove','Check']};
  return {b,p,owner,person,s};
}

test('manual completion can omit photos, metrics and analysis without inventing data',()=>{
  const {b,p,owner}=fixture();
  b.photos=[];
  assert.deepEqual(validate(b,p),[]);
  const f={id:uuid(),category:'Access',observation:'Object on route',location:b.location,context:'',hazard:'Trip',photo_ids:[],likelihood:2,severity:3,confirmed:true,
    actions:[{id:uuid(),description:'Inspect area',owner_id:owner,due_date:b.date}]};
  b.findings.push(f);
  draft(b);
  assert.deepEqual(validate(b,p),[]);
  assert.equal(risk(f,{}),'6 · Low');
  assert.equal(risk(f,{thresholds:[2,5,12,22]}),'6 · Medium');
  f.likelihood=null;
  assert.match(validate(b,p).join(' '),/risk inputs/);
  assert.match(risk(f,{}),/both/);
});
test('AI selections create editable unconfirmed findings, preserving proposed actions and earlier decisions',()=>{
  const {b,s,p}=fixture();
  const proposal=structuredClone(s);
  const f=applySuggestion(b,s,[1],'edited');
  assert.equal(f.confirmed,false);
  assert.equal(f.severity,null);
  assert.equal(f.likelihood,null);
  assert.deepEqual(f.photo_ids,[s.photo_id]);
  assert.deepEqual(f.actions.map(a=>a.description),['Check']);
  const key=f.actions[0].id;
  f.actions[0].description='Verify route on site';
  f.observation='Reworded';f.confirmed=true;
  assert.match(validate(b,p).join(' '),/owners/);
  const other=uuid();
  b.photos.push({id:other,note:''});
  applySuggestion(b,{...s,id:uuid(),photo_id:other},[0],'merged',f.id);
  assert.equal(f.confirmed,false);
  assert.equal(b.findings.length,1);
  assert.equal(f.actions[0].id,key);
  assert.equal(f.actions[0].description,'Verify route on site');
  assert.equal(f.observation,'Reworded\nBox on floor');
  assert.deepEqual(f.photo_ids,[s.photo_id,other]);
  assert.deepEqual(b.reviews.map(r=>r.disposition),['edited','merged']);
  assert.deepEqual(s,proposal);
  assert.deepEqual(validate(b,p),[]);
  draft(b);
  const before=structuredClone(b);
  assert.throws(()=>applySuggestion(b,{...s,observation:'A'.repeat(1500)},[],'merged',f.id),/Shorten/);
  assert.deepEqual(b,before);
});
test('recipients are distinct from owners, channels are opt-in, and manual zero needs reporting dates',()=>{
  const {b,p,owner,person}=fixture();
  b.recipients=[];
  assert.match(validate(b,p).join(' '),/at least one/);
  b.recipients=[{user_id:owner,channels:[]}];
  assert.match(validate(b,p).join(' '),/recipients/);
  b.recipients=[{user_id:person,channels:['whatsapp']}];
  assert.match(validate(b,p).join(' '),/channels/);
  b.recipients[0].channels=[];
  b.metrics.injuries=0;
  assert.match(validate(b,p).join(' '),/reporting period/);
  b.ratings={'Potable water':3,'Fire equipment checklist':'N/A'};
  b.period_start=b.period_end=b.date;
  assert.deepEqual(validate(b,p),[]);
  draft(b);
});
test('script, cleartext, data and credential-bearing links cannot become PDF or photo URLs',()=>{
  for (const raw of ['javascript:alert(1)','data:text/html,test','https://a:b@example.test','http://example.test','/partial',undefined]) assert.equal(privateUrl(raw),'');
  assert.equal(privateUrl('https://example.test/file?id=2'),'https://example.test/file?id=2');
});
