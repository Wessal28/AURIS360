'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const sharp=require('sharp');
const {PDFDocument,PDFName,PageSizes}=require('pdf-lib');
const parse=require('pdf-parse');
const {renderReport}=require('../server/photo-report.cjs');

function fixture() {
  return {
    reference:'PI-2026-057', revision:2, issuer:'Author A', submitted_date:'2026-08-09',
    project:'Warehouse rehearsal', template:{
      paper:'A4', name:'Sample form', version:'01', form_ref:'R 19.01', matrix_version:'5x5 v2',
      roles:{safety_officer:'Zoë',contracts_manager:'Officer B',site_manager:'Manager C',main_contractor:'Contractor D'},
      start_date:'2026-06-01', end_date:'2026-10-01', scope:'Bay 2',
      thresholds:[5,10,15,20], score_rule:'mean_applicable'
    },
    body:{
      date:'2026-08-08',location:'West workshop',period_start:'2026-08-01',period_end:'2026-08-08',
      ratings:{'Potable water':3,Toilet:5,Messroom:3,Housekeeping:1,'Risk assessment':3,
        Excavation:'N/A','Assembly point':3,'PPE records':5,'Fire equipment checklist':5},
      metrics:{employees:40,training_hours:0,injuries:2}, findings:[]
    }
  };
}

function finding() {
  return {confirmed:true, category:'Access',observation:'Carton on path', hazard:'Obstruction',
    context:'Marked route',location:'Bay A',likelihood:3,severity:2,risk:6,band:'Low',
    photo_ids:[],actions:[{description:'Move carton',owner_name:'Owner A',due_date:'2026-08-16',status:'open'}]};
}

async function inspect(snapshot,photos) {
  const bytes=await renderReport(snapshot,photos);
  assert.ok(Buffer.isBuffer(bytes));
  const pages=(await PDFDocument.load(bytes)).getPages();
  const output=await parse(Uint8Array.from(bytes));
  assert.equal(output.numpages,pages.length);
  const text=output.text.replace(/\s+/g,' ');
  pages.forEach((page,i)=>{
    const [height,width]=PageSizes[snapshot.template.paper];
    assert.equal(page.getWidth(),width);
    assert.equal(page.getHeight(),height);
    assert.ok(text.includes('Page '+(i+1)+' of '+pages.length));
  });
  for (const label of ['Warehouse rehearsal','PI-2026-057','Revision 2','Version 01','R 19.01'])
    assert.equal(text.split(label).length-1,pages.length,label);
  return {pages,text};
}

test('empty inspection includes the full landscape structure, absent figures and genuine zeroes',async()=>{
  const s=fixture();
  const {pages,text}=await inspect(s);
  assert.equal(pages.length,3);
  assert.match(text,/08 Aug 2026.*09 Aug 2026/);
  assert.ok(text.includes('Zoë'));
  assert.ok(text.includes('Manual entries for this project'));
  assert.match(text,/40Unavailable.*0Unavailable.*2Unavailable/);
  assert.ok(text.includes('No confirmed findings'));
  assert.ok(text.includes('No actions'));
  assert.ok(text.includes('Site score 7.0 \/ 10'));
  assert.ok(text.includes('25 · Very high'));
  assert.deepEqual(await renderReport(s),await renderReport(s),'no ambient time, file references or random identifiers');
});

test('unreviewed suggestions and notes never leak, one approved finding may carry several tasks and photos',async()=>{
  const s=fixture();
  s.template.paper='A3';
  s.template.thresholds=[4,6,12,20];
  const f=finding();
  f.band='Medium';
  f.photo_ids=['landscape','portrait'];
  f.actions.push({description:'Confirm access',owner_name:'Owner B',status:'closed',completion_date:'2026-08-08',due_date:'2026-08-09'});
  s.body.findings=[{...f,confirmed:false,observation:'DO NOT PUBLISH',photo_ids:['private']},f];
  s.jobs=[{actions:['DRAFT ONLY']}];
  s.body.photos=[{id:'landscape',note:'INTERNAL NOTE'}];
  const photos=new Map();
  for(const [key,width,height] of [['landscape',32,16],['portrait',10,40]]) {
    photos.set(key,await sharp({create:{width,height,channels:3,background:'#137345'}}).jpeg().toBuffer());
  }
  const {pages,text}=await inspect(s,photos);
  assert.equal(pages.length,3);
  const xObjects=pages[2].node.Resources().lookup(PDFName.of('XObject'));
  assert.deepEqual(xObjects.entries().map(([,v])=>{
    const dict=pages[2].doc.context.lookup(v).dict;
    return ['Width','Height'].map(name=>dict.lookup(PDFName.of(name)).asNumber());
  }),[[32,16],[10,40]]);
  assert.doesNotMatch(text,/DO NOT PUBLISH|DRAFT ONLY|INTERNAL NOTE/);
  for(const phrase of ['1 confirmed finding / 2 actions','Photo 1 of 2','Photo 2 of 2','Task 2 of 2',
      'Owner A','Owner B','Closed 1 (50%)','Open 1 (50%)','6 · Medium','Move carton','Confirm access'])
    assert.ok(text.includes(phrase),phrase);
});

test('all headings repeat in sequence across A4 continuations, long words and task endings survive',async()=>{
  const s=fixture();
  s.body.findings=Array.from({length:16},(_,i)=>({...finding(),observation:'Entry-'+String(i).padStart(2,'0')}));
  s.body.findings[3].hazard='x'.repeat(1400)+' END-HAZARD';
  s.body.findings[3].actions[0].description='Complete this task. '.repeat(45)+'END-TASK';
  s.body.notes='Detail\n'.repeat(72)+'END-NOTES';
  const {pages,text}=await inspect(s);
  assert.ok(pages.length>=6);
  const register=text.split('Photographic findings register').slice(1);
  assert.ok(register.length>=3);
  for (const page of register) {
    assert.ok(page.replace(/\s/g,'').includes('No.DateReportedDescriptionPhotoLocationLikelihoodSeverityRiskRatingRemedialActionsLeadResponsibilitiesTargetDateCompletedDateStatus'));
  }
  for (const token of ['END-HAZARD','END-TASK','END-NOTES','Entry-00','Entry-15']) assert.ok(text.includes(token));
  assert.equal(text.split('Entry-').length,17);
});

test('the site score never assumes a rule or treats N/A or unassessed as a rating',async()=>{
  const s=fixture();
  s.accidents={by_entity:{'Bay crew':2},by_category:{'Ankle injury':1},by_body_part:{Foot:1}};
  s.trends={ratings:{June:5.2},toolbox_talks:{July:8}};
  delete s.body.ratings.Housekeeping;
  const {text}=await inspect(s);
  assert.match(text,/Unassessed topics/);
  assert.match(text,/Bay crew.*Ankle injury.*Foot/);
  assert.match(text,/June 5.2 \/ 10.*July 8/);
  assert.doesNotMatch(text,/Site score [\d.]+ \/ 10/);
  s.body.ratings=Object.fromEntries([...Object.keys(s.body.ratings),'Housekeeping'].map(k=>[k,'N/A']));
  assert.match((await inspect(s)).text,/No applicable topics/);
  s.template.score_rule=null;
  assert.match((await inspect(s)).text,/Scoring rule unconfirmed/);
});

test('missing evidence, inconsistent ratings, unsupported text and invalid paper fail before publication',async()=>{
  const s=fixture(),f=finding();
  s.body.findings=[f];
  f.photo_ids=['missing'];
  await assert.rejects(renderReport(s),/missing its photo/);
  f.photo_ids=[];
  f.risk=10;
  await assert.rejects(renderReport(s),/risk matrix/);
  f.risk=6; f.band='High';
  await assert.rejects(renderReport(s),/risk matrix/);
  f.band='Low';
  f.observation='Unsupported glyph 📝';
  await assert.rejects(renderReport(s),/cannot display/);
  s.template.paper='Letter';
  await assert.rejects(renderReport(s),/A3 or A4/);
});
