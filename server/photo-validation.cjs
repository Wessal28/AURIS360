'use strict';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const categories = ['Access','Electrical','Equipment','Fire','Housekeeping','PPE','Work at height','Other'];
const topics = ['Potable water','Toilet','Messroom','Housekeeping','Risk assessment','Excavation','Assembly point','PPE records','Fire equipment checklist'];
const metrics = ['employees','subcontractors','inspections','reports','toolbox_talks','training_hours','overtime','warnings','injuries','days_lost'];
function ensure(ok, message='Invalid inspection details.', status=400) {
  if (!ok) throw Object.assign(new Error(message),{status, publicMessage:message});
}
function keys(item, allowed) {
  ensure(item && typeof item === 'object' && !Array.isArray(item) &&
    Object.keys(item).every(k=>allowed.split(' ').includes(k)), 'Unexpected inspection field.');
}
function id(value) {
  ensure(typeof value==='string' && uuid.test(value), 'Invalid record reference.');
  return value;
}
function text(value, max, required=false) {
  ensure(typeof value==='string' && (!required || value.trim()) && value.length<=max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value), 'A required field is empty or exceeds its text limit.');
  return value;
}
function date(value) {
  ensure(typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0,10)===value, 'Enter a valid calendar date.');
}
function list(items,max,key) {
  ensure(Array.isArray(items) && items.length<=max, 'Inspection exceeds the allowed item count.');
  const all = items.map(item=>id(key ? item?.[key] : item).toLowerCase());
  ensure(new Set(all).size===items.length,'Duplicate record in this inspection.');
  return new Set(all);
}
function draft(body) {
  keys(body,'date location notes photos findings reviews ratings metrics period_start period_end recipients');
  if(body.date) date(body.date);
  text(body.location??'',200); text(body.notes??'',1500);
  if(body.period_start) date(body.period_start);
  if(body.period_end) date(body.period_end);
  if(body.period_start && body.period_end) ensure(body.period_end>=body.period_start,'Check the reporting period.');
  const photos=list(body.photos,30,'id');
  for(const p of body.photos){keys(p,'id note');text(p.note??'',500);}
  const findings=list(body.findings,100,'id'), tasks=new Set();
  for(const f of body.findings) {
    keys(f,'id photo_ids observation hazard category context location likelihood severity confirmed actions');
    ensure(typeof f.confirmed==='boolean');
    for (const field of ['observation','hazard','context']) text(f[field]??'',1500);
    text(f.location??'',200);
    ensure(!f.category||categories.includes(f.category),'Select a listed hazard category.');
    for(const input of [f.likelihood,f.severity]) ensure(input==null||input===''||[1,2,3,4,5].includes(input),'Choose likelihood and severity from 1 to 5.');
    for(const ref of list(f.photo_ids,30)) ensure(photos.has(ref),'A finding refers to a removed photo.');
    for(const ref of list(f.actions,20,'id')) {
      ensure(!tasks.has(ref),'Each task must have its own reference.'); tasks.add(ref);
    }
    for(const a of f.actions) {
      keys(a,'id description owner_id due_date');
      text(a.description??'',1000); if(a.owner_id) id(a.owner_id); if(a.due_date) date(a.due_date);
    }
  }
  list(body.reviews||[],500,'suggestion_id');
  for(const r of body.reviews||[]) {
    keys(r,'suggestion_id disposition finding_id');
    ensure(['accepted','edited','dismissed','merged'].includes(r.disposition));
    if(r.disposition!=='dismissed') ensure(findings.has(id(r.finding_id).toLowerCase()),'Link the reviewed suggestion to a finding.');
  }
  keys(body.metrics||{},metrics.join(' '));
  for(const n of Object.values(body.metrics||{})) ensure(n==null||n===''||(Number.isFinite(n)&&n>=0&&n<=1e9),'Enter valid non-negative statistics.');
  ensure(body.ratings==null||typeof body.ratings==='object'&&!Array.isArray(body.ratings));
  for(const [k,v] of Object.entries(body.ratings||{})) ensure(topics.includes(k)&&[1,3,5,'N/A','',null].includes(v),'Unknown site rating.');
  list(body.recipients||[],25,'user_id');
  for(const r of body.recipients||[]) {
    keys(r,'user_id channels');
    ensure(Array.isArray(r.channels)&&r.channels.every(c=>['email','whatsapp'].includes(c))&&new Set(r.channels).size===r.channels.length);
  }
}
function validateSnapshot(snapshot) {
  const {body,template}=snapshot;
  date(body.date);text(body.location,200,true);
  if(Object.values(body.metrics||{}).some(x=>x!==''&&x!=null)) {
    ensure(body.period_start&&body.period_end,'Select a reporting period for the entered statistics.');
  }
  const thresholds=template.thresholds||[5,10,15,20];
  ensure(thresholds.length===4 && thresholds.every((n,i)=>Number.isInteger(n)&&n>(thresholds[i-1]||0)&&n<=25),'Check the project matrix configuration.');
  for(const f of body.findings) {
    ensure(f.confirmed===true && categories.includes(f.category),'Only confirmed, categorised findings can be published.');
    text(f.observation,1500,true);text(f.hazard,1500,true);
    ensure([f.likelihood,f.severity].every(n=>[1,2,3,4,5].includes(n)),'Confirm both likelihood and severity.');
    const risk=f.likelihood*f.severity;
    ensure(f.risk===risk && f.band===['Very low','Low','Medium','High','Very high'][thresholds.filter(n=>risk>=n).length],'Risk rating does not match the configured matrix.');
    for(const a of f.actions){text(a.description,1000,true);id(a.owner_id);date(a.due_date);}
  }
}
module.exports={ensure,id,keys,text,categories,draft,validateSnapshot};
