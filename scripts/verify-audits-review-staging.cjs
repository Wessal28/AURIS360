'use strict';
// Read-only API prerequisites; valid workflow mutations are verified separately
// inside reviewed staging ROLLBACK SQL and disposable PostgreSQL fixtures.
const fs=require('node:fs'),path=require('node:path');
const{config,transport,runtimeConfig,reportFile}=require('./verify-training-review-staging.cjs');
const UUID=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i,ZERO='00000000-0000-0000-0000-000000000000';
const roles=['manager','admin','company_admin','sephs_admin','hse_manager','hse_officer','site_manager','auditor'];
const SOURCES={
 inspections:'id,company_id,inspection_type,reference_no,review_status,reviewer_profile_id,recurrence_interval,recurrence_origin_id,next_due_date,equipment_asset_id',
 audit_findings:'id,company_id,inspection_id,finding_type,status,linked_action_id,verification_evidence',
 checklist_templates:'id,company_id,inspection_type',
 prestart_inspections:'id,company_id,decision',
 inspection_escalation_policy:'company_id,enabled,due_soon_days,level_1_overdue_days,level_2_overdue_days,level_3_overdue_days,updated_at',
 action_tracker:'id,company_id,source_module,source_type,source_id,status',
 people:'id,company_id,status'
};
const CHILDREN={inspection_items:'id,inspection_id',inspection_actions:'id,inspection_id'};
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
async function verify(options={}){
 const report={version:1,suite:'Audits & Inspections authenticated read-only prerequisites',started_at:new Date().toISOString(),status:'running',checks:[],limitations:[],mutation_scope:'none; scoped authenticated/anonymous GETs and the existing read-only reviewer-list RPC',cleanup:{status:'not_required',remaining:[]}};
 const file=options.reportPath===undefined?reportFile(options.args||[]):options.reportPath;
 const pass=(label,details={})=>report.checks.push({label,status:'pass',read_only:true,...details});
 try{
  const settings=config(options.env||process.env),request=transport(options.fetch||global.fetch);
  const runtime=runtimeConfig(await request(settings.app+'/api/runtime-config',{headers:{'x-vercel-protection-bypass':settings.bypass},text:true},'Audits preview runtime'));
  ensure(runtime.environment==='preview'&&runtime.supabaseUrl?.replace(/\/$/,'')===settings.db,'Audits checks require the exact isolated preview/staging boundary.');pass('Exact preview and staging project verified');
  const auth=await request(settings.db+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:settings.key,'Content-Type':'application/json'},body:JSON.stringify(settings.accounts.primary)},'Audits staging sign-in');
  ensure(auth?.access_token&&UUID.test(auth.user?.id||''),'Audits staging identity was not confirmed.');
  const headers={apikey:settings.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'};
  const profiles=await request(settings.db+'/rest/v1/profiles?id=eq.'+auth.user.id+'&select=id,company_id,role,status,companies:companies!profiles_company_id_fkey(id,name)',{headers},'Audits dedicated profile');
  const profile=Array.isArray(profiles)&&profiles.length===1?profiles[0]:null;
  ensure(profile?.id===auth.user.id&&profile.status==='active'&&roles.includes(profile.role)&&UUID.test(profile.company_id||'')&&profile.companies?.id===profile.company_id&&profile.companies.name==='AURIS360 Staging Test','Only the exact dedicated active Audits staging manager is permitted.');pass('Exact dedicated active staging manager verified');
  let parentIds=[];
  for(const[table,fields]of Object.entries(SOURCES)){
   const rows=await request(settings.db+'/rest/v1/'+table+'?select='+fields+'&company_id=eq.'+profile.company_id+'&limit=2',{headers},'Audits scoped '+table);
   ensure(Array.isArray(rows)&&rows.every(row=>row.company_id===profile.company_id&&(table==='inspection_escalation_policy'||UUID.test(row.id||''))),'Audits source did not confirm the exact company scope: '+table);
   if(table==='inspections')parentIds=rows.map(row=>row.id);
   pass('Scoped '+table+' source and required columns available',{sample_state:rows.length?'populated':'empty'});
  }
  const selected=parentIds.length?parentIds:[ZERO],parentFilter='inspection_id=in.('+selected.join(',')+')';
  for(const[table,fields]of Object.entries(CHILDREN)){
   const rows=await request(settings.db+'/rest/v1/'+table+'?select='+fields+'&'+parentFilter+'&limit=2',{headers},'Audits parent-scoped '+table);
   ensure(Array.isArray(rows)&&rows.every(row=>UUID.test(row.id||'')&&parentIds.includes(row.inspection_id)),'Audits child source did not confirm its exact saved parent scope: '+table);
   pass('Parent-scoped '+table+' source available',{sample_state:rows.length?'populated':'empty'});
  }
  const reviewers=await request(settings.db+'/rest/v1/rpc/list_inspection_reviewers',{method:'POST',headers,body:JSON.stringify({p_company_id:profile.company_id})},'Audits read-only reviewer list');
  ensure(Array.isArray(reviewers)&&reviewers.every(row=>UUID.test(row.id||'')&&typeof row.enabled==='boolean'),'Audits reviewer list did not return its supported shape.');pass('Read-only reviewer-list RPC available',{sample_state:reviewers.length?'populated':'empty'});
  for(const table of [...Object.keys(SOURCES),...Object.keys(CHILDREN)]){
   const policy=table==='inspection_escalation_policy',filter=Object.hasOwn(CHILDREN,table)?parentFilter:'company_id=eq.'+profile.company_id;
   let rows,error;try{rows=await request(settings.db+'/rest/v1/'+table+'?select='+(policy?'company_id':'id')+'&'+filter+'&limit=1',{headers:{apikey:settings.key}},'Audits anonymous '+table);}catch(caught){error=caught;}
   ensure(Array.isArray(rows)&&rows.length===0||error&&[401,403].includes(error.status)&&error.code==='42501','Anonymous Audits visibility was not denied: '+table);pass('Anonymous '+table+' read is denied');
  }
  report.limitations.push({label:'HTTP exposure does not establish trigger bodies, reviewer decisions, recurrence, finding closure or reminder idempotency. Separate preservation and reviewed staging rollback SQL cover those boundaries.',status:'separate_verification'},{label:'No valid workflow mutation, notification producer, delivery worker, scheduler, reviewer grant, profile or access change is attempted. No restricted-role or second-tenant live identity is exercised.',status:'not_tested'},{label:'Only populated/empty samples are retained. Record IDs, reviewer/employee names, checklist contents and evidence are excluded. Native and print checks remain separate.',status:'separate_verification'});
  report.status='passed_with_limitations';
 }catch(error){report.status='failed';report.error=error.message||'Audits staging acceptance failed.';}
 report.completed_at=new Date().toISOString();
 if(file){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');}return report;
}
module.exports={verify,SOURCES,CHILDREN};
if(require.main===module)verify({args:process.argv.slice(2)}).then(report=>{console.log('Audits staging acceptance: '+report.status+'; '+report.checks.length+' read-only checks; no persistent fixtures');if(report.error)console.error(report.error);if(report.status==='failed')process.exitCode=1;}).catch(()=>{console.error('Audits staging acceptance could not retain its report.');process.exitCode=1;});
