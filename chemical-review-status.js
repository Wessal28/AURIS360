(function(root){
'use strict';
function written(value){return String(value==null?'':value).replace(/_/g,' ').replace(/\b[a-z]/g,function(c){return c.toUpperCase();});}
function assessment(value,now){
 var date=value?new Date(value):null;if(!date||Number.isNaN(date.getTime()))return {date:'',missing:true,expired:false,soon:false,days:null,label:'Not scheduled'};
 var today=new Date(now||new Date()),due=new Date(date);today.setHours(0,0,0,0);due.setHours(0,0,0,0);var days=Math.ceil((due-today)/86400000);
 return {date:date.toISOString().slice(0,10),missing:false,expired:days<0,soon:days>=0&&days<=30,days:days,label:days<0?'Overdue':days<=30?'Due soon':'Current'};
}
function age(value,now){var d=assessment(value,now);if(d.missing)return {state:'Missing',date:'',stale:true};var cutoff=new Date(now||new Date());cutoff.setFullYear(cutoff.getFullYear()-5);var stale=new Date(value)<cutoff;return {state:stale?'Stale':'Current',date:d.date,stale:stale};}
function provenance(s){return !!(s&&s.reviewer_id&&s.validated_at&&s.source_reference&&s.revision_date&&s.language_code&&s.jurisdiction);}
function validation(s){if(!s)return 'No validation record';var label='Recorded '+written(s.validation_status||'pending');if(s.material_change)return label+' · Material change review required';if(['validated','current'].includes(s.validation_status)&&!provenance(s))return label+' · Validation evidence incomplete';return label;}
function sort(rows){return rows.slice().sort(function(a,b){return String(b.created_at||'').localeCompare(String(a.created_at||''))||String(b.revision_date||'').localeCompare(String(a.revision_date||''))||String(a.id).localeCompare(String(b.id));});}
function evidence(product,rows,options){
 options=options||{};product=product||{};var company=String(options.companyId||product.company_id||''),loaded=options.loaded===true&&!!company&&String(product.company_id||'')===company;
 var versions=loaded?sort((Array.isArray(rows)?rows:[]).filter(function(s){return s&&String(s.company_id||'')===company&&String(s.chemical_id||'')===String(product.id||'');})):[];
 var currents=versions.filter(function(s){return s.validation_status==='current'&&!s.material_change;}),current=currents.length===1?currents[0]:null,latest=versions[0]||null,source=current||latest,summary=current&&current.emergency_summary||{};
 var reviewed=!!(loaded&&options.complete!==false&&current&&provenance(current)&&current.emergency_summary_reviewed_at&&current.emergency_summary_reviewed_by&&['hazards','first_aid','ppe','storage'].every(function(key){return String(summary[key]||'').trim();}));
 var document=String(product.sds_file_url||latest&&latest.file_url||'').trim()?'Available':String(product.sds_file_name||latest&&latest.file_name||'').trim()?'Reference only':'Missing',review=assessment(product.review_date,options.now),revision=age(product.sds_revision_date,options.now),validationLabel=loaded?validation(latest):'Unavailable';
 return {loaded:loaded,versions:versions,latest:latest,source:source,current:current,currentCount:currents.length,reviewed:reviewed,summary:reviewed?summary:{},document:document,validation:validationLabel,assessment:review,age:revision,evidenceLabel:'File: '+document+'\n'+validationLabel+'\nAge: '+revision.state,emergencyLabel:reviewed?'Reviewed emergency summary recorded':'DRAFT — competent emergency-summary review is not established'};
}
root.AurisChemicalStatus=Object.freeze({version:'1.0.0',assessment:assessment,age:age,provenance:provenance,validation:validation,evidence:evidence});
})(typeof window!=='undefined'?window:globalThis);
