const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function runtime(){const c={Date,URL,URLSearchParams,escH:value=>String(value==null?'':value).replace(/&/g,'&amp;').replace(/</g,'&lt;'),api:()=>assert.fail('Presentation must not write or fetch'),location:{search:''}};c.window=c;vm.createContext(c);for(const file of ['chemical-review-status.js','auris-chemical-list-workspace.js','auris-chemical-records.js','chemical-print-reports.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c);return c;}
test('list, saved detail and register report share independent assessment and SDS wording',()=>{
 const c=runtime(),current={companyId:'a'},base={id:'chemical',company_id:'a',product_name:'Fictional cleaner',status:'active',review_date:'2030-01-01',sds_revision_date:'2018-01-01',sds_file_name:'source.pdf'};
 for(const [product,rows,loaded] of [[base,[],true],[{...base,sds_revision_date:null,sds_file_name:null},[],true],[base,[{id:'pending',chemical_id:'chemical',company_id:'a',validation_status:'pending'}],true],[base,[{id:'current',chemical_id:'chemical',company_id:'a',validation_status:'current'}],true],[base,[],false]]){
  const model=c.AurisChemicalStatus.evidence(product,rows,{companyId:'a',loaded}),projected=c.AurisChemicalListWorkspace.project([product],current,{sdsSnapshot:{rows,loaded}})[0],detail=c.chemEvidenceHtml(product,{rows,error:!loaded},current);
  assert.equal(projected.review,model.assessment.label);assert.equal(projected.sds_validation,model.validation);assert.equal(projected.sds_evidence,model.evidenceLabel);
  for(const written of [model.assessment.label,model.document,model.validation,model.age.state,model.emergencyLabel])assert.ok(detail.includes(written),'Detail must include '+written);
  if(loaded){const report=c.AurisChemicalPrint.register({products:[product],sds:rows},{format:'summary'},{company:'a'});assert.match(report.html,/Assessment review/);assert.ok(report.html.includes(model.evidenceLabel));assert.ok(report.html.includes(model.assessment.label));}
 }
});
test('detail never labels timestamp-only, duplicated, changed or limited SDS summaries reviewed',()=>{
 const c=runtime(),product={id:'chemical',company_id:'a'},s={id:'one',company_id:'a',chemical_id:'chemical',validation_status:'current',emergency_summary_reviewed_at:'2026-01-01'},full={...s,reviewer_id:'reviewer',validated_at:'2026-01-01',source_reference:'Source SDS',revision_date:'2026-01-01',language_code:'en',jurisdiction:'MU',emergency_summary_reviewed_by:'reviewer',emergency_summary:{hazards:'Hazards',first_aid:'First aid',ppe:'PPE',storage:'Storage'}};
 assert.match(c.chemSdsHtml({rows:[full]}),/Reviewed emergency summary recorded/);
 for(const result of [{rows:[s]},{rows:[full,{...full,id:'two'}]},{rows:[{...full,material_change:true}]},{rows:[full],limited:true}]){assert.doesNotMatch(c.chemSdsHtml(result),/Reviewed emergency summary recorded/);assert.match(c.chemEvidenceHtml(product,result,{companyId:'a'}),/DRAFT/);}
});
