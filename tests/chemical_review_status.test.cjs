const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('chemical-review-status.js','utf8');
function runtime(){const c={Date};vm.createContext(c);vm.runInContext(source,c);return c.AurisChemicalStatus;}
const product={id:'chemical-a',company_id:'company-a',review_date:'2030-01-01',sds_revision_date:'2018-01-01',sds_file_name:'recorded.pdf'};
const current={id:'sds-a',company_id:'company-a',chemical_id:'chemical-a',validation_status:'current',revision_date:'2026-01-01',created_at:'2026-01-02',reviewer_id:'reviewer',validated_at:'2026-01-03',source_reference:'Manufacturer SDS',language_code:'en',jurisdiction:'MU',emergency_summary_reviewed_at:'2026-01-04',emergency_summary_reviewed_by:'reviewer',emergency_summary:{hazards:'Reviewed hazards',first_aid:'Reviewed first aid',ppe:'Reviewed PPE',storage:'Reviewed storage'}};
test('assessment, file availability, age and recorded validation stay independent',()=>{
 const api=runtime(),model=api.evidence(product,[current],{companyId:'company-a',loaded:true,now:new Date('2026-12-12')});
 assert.equal(model.assessment.label,'Current');assert.equal(model.document,'Reference only');assert.equal(model.age.state,'Stale');assert.equal(model.validation,'Recorded Current');assert.match(model.evidenceLabel,/File: Reference only\nRecorded Current\nAge: Stale/);assert.equal(model.reviewed,true);
 const unknown=api.evidence(product,[current],{companyId:'company-a',loaded:false});assert.equal(unknown.validation,'Unavailable');assert.equal(unknown.reviewed,false);assert.equal(unknown.current,null);assert.match(unknown.emergencyLabel,/DRAFT/);
});
test('strict reviewed label needs exactly one scoped current SDS, complete evidence and a human reviewed summary',()=>{
 const api=runtime(),options={companyId:'company-a',loaded:true};assert.equal(api.evidence(product,[current],options).reviewed,true);
 for(const key of ['reviewer_id','validated_at','source_reference','revision_date','language_code','jurisdiction','emergency_summary_reviewed_at','emergency_summary_reviewed_by'])assert.equal(api.evidence(product,[{...current,[key]:null}],options).reviewed,false,key);
 for(const key of ['hazards','first_aid','ppe','storage'])assert.equal(api.evidence(product,[{...current,emergency_summary:{...current.emergency_summary,[key]:'  '}}],options).reviewed,false,key);
 for(const validation_status of ['pending','validated','superseded','invalid'])assert.equal(api.evidence(product,[{...current,validation_status}],options).reviewed,false,validation_status);
 assert.equal(api.evidence(product,[{...current,material_change:true}],options).reviewed,false);assert.equal(api.evidence(product,[current,{...current,id:'second'}],options).reviewed,false);assert.equal(api.evidence(product,[current],{...options,complete:false}).reviewed,false);
});
test('foreign, unscoped and different chemical evidence never changes status or releases a summary',()=>{
 const api=runtime(),options={companyId:'company-a',loaded:true},foreign=[{...current,id:'foreign',company_id:'company-b'},{...current,id:'other-product',chemical_id:'chemical-b'},{...current,id:'unscoped',company_id:null}];
 const empty=api.evidence(product,foreign,options);assert.equal(empty.versions.length,0);assert.equal(empty.validation,'No validation record');assert.equal(empty.reviewed,false);assert.equal(api.evidence(product,[current],{companyId:'company-b',loaded:true}).loaded,false);
 const mixed=api.evidence(product,[...foreign,current],options);assert.equal(mixed.versions.length,1);assert.equal(mixed.reviewed,true);
});
test('latest evidence order is deterministic and does not alter saved rows or human decisions',()=>{
 const api=runtime(),rows=[current,{...current,id:'newer',validation_status:'pending',created_at:'2026-12-01'}],before=JSON.stringify(rows),model=api.evidence(product,rows,{companyId:'company-a',loaded:true});
 assert.equal(model.latest.id,'newer');assert.equal(model.validation,'Recorded Pending');assert.equal(model.source.id,'sds-a');assert.equal(model.reviewed,true);assert.equal(JSON.stringify(rows),before);
 assert.match(api.validation({...current,reviewer_id:null}),/Validation evidence incomplete/);assert.match(api.validation({...current,material_change:true}),/Material change review required/);
});
