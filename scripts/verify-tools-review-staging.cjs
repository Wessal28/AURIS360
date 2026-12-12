'use strict';
// Authenticated source/column availability only. Workflow writes are verified in
// the separately reviewed, authenticated ROLLBACK-only staging SQL.
const fs=require('node:fs'),path=require('node:path');
const{config,transport,runtimeConfig,reportFile}=require('./verify-training-review-staging.cjs');
const UUID=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const roles=['manager','admin','company_admin','sephs_admin','hse_manager','hse_officer','site_manager','auditor'];
const SOURCES={
 tools_register:'id,company_id,is_vehicle,status,category,assigned_to,assigned_to_name,inspection_frequency,distribution_board_reference',
 tool_inspections:'id,company_id,tool_id,inspection_type,overall_result,status,tools_failure_requires_release,tools_failure_recorded_at',
 tool_checklist_templates:'id,company_id',
 equipment_assurance_profiles:'id,company_id,equipment_id,acceptance_status,acceptance_authority,acceptance_date,critical_block',
 equipment_movements:'id,company_id,equipment_id,movement_type,linked_movement_id,status',
 equipment_assurance_records:'id,company_id,equipment_id,validation_status,result,release_status,tools_released_at',
 equipment_maintenance_events:'id,company_id,equipment_id,status,release_status,tools_released_at',
 equipment_defects:'id,company_id,equipment_id,status',
 people:'id,company_id,status',
 work_schedule:'id,company_id,status',
 work_schedule_links:'id,company_id,work_order_id,link_type,record_id',
 action_tracker:'id,company_id,source_module,source_type,source_id,status'
};
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
async function verify(options={}){
 const report={version:1,suite:'Tools & Equipment authenticated read-only prerequisite acceptance',started_at:new Date().toISOString(),status:'running',checks:[],limitations:[],mutation_scope:'none; authenticated and anonymous scoped GETs only after staging sign-in',cleanup:{status:'not_required',remaining:[]}};
 const file=options.reportPath===undefined?reportFile(options.args||[]):options.reportPath;
 const pass=(label,details={})=>report.checks.push({label,status:'pass',read_only:true,...details});
 try{
  const settings=config(options.env||process.env),request=transport(options.fetch||global.fetch);
  const runtime=runtimeConfig(await request(settings.app+'/api/runtime-config',{headers:{'x-vercel-protection-bypass':settings.bypass},text:true},'Tools preview runtime'));
  ensure(runtime.environment==='preview'&&runtime.supabaseUrl?.replace(/\/$/,'')===settings.db,'Tools checks require the exact isolated preview/staging boundary.');pass('Exact preview and staging project verified');
  const auth=await request(settings.db+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:settings.key,'Content-Type':'application/json'},body:JSON.stringify(settings.accounts.primary)},'Tools staging sign-in');
  ensure(auth?.access_token&&UUID.test(auth.user?.id||''),'Tools staging identity was not confirmed.');
  const headers={apikey:settings.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'};
  const profiles=await request(settings.db+'/rest/v1/profiles?id=eq.'+auth.user.id+'&select=id,company_id,role,status,companies:companies!profiles_company_id_fkey(id,name)',{headers},'Tools dedicated profile');
  const profile=Array.isArray(profiles)&&profiles.length===1?profiles[0]:null;
  ensure(profile?.id===auth.user.id&&profile.status==='active'&&roles.includes(profile.role)&&UUID.test(profile.company_id||'')&&profile.companies?.id===profile.company_id&&profile.companies.name==='AURIS360 Staging Test','Only the exact dedicated active Tools staging manager is permitted.');pass('Exact dedicated active staging manager verified');
  for(const[table,fields]of Object.entries(SOURCES)){
   const rows=await request(settings.db+'/rest/v1/'+table+'?select='+fields+'&company_id=eq.'+profile.company_id+'&limit=2',{headers},'Tools scoped '+table);
   ensure(Array.isArray(rows)&&rows.every(row=>UUID.test(row.id||'')&&row.company_id===profile.company_id),'Tools source did not confirm the exact company scope: '+table);
   pass('Scoped '+table+' source and required columns available',{sample_state:rows.length?'populated':'empty'});
  }
  for(const table of Object.keys(SOURCES)){
   let rows,error;try{rows=await request(settings.db+'/rest/v1/'+table+'?select=id&company_id=eq.'+profile.company_id+'&limit=1',{headers:{apikey:settings.key}},'Tools anonymous '+table);}catch(caught){error=caught;}
   ensure(Array.isArray(rows)&&rows.length===0||error&&[401,403].includes(error.status)&&error.code==='42501','Anonymous Tools visibility was not denied: '+table);pass('Anonymous '+table+' read is denied');
  }
  report.limitations.push({label:'HTTP availability does not prove trigger definitions, issue/return eligibility, failure restrictions or release decisions. Those require the reviewed preservation receipts and authenticated staging ROLLBACK-only SQL.',status:'separate_verification'},{label:'No business write, RPC, file, notification, profile, permission, grant or guard mutation is attempted. No restricted-role or second-tenant live identity is exercised.',status:'not_tested'},{label:'Only sample populated/empty states are retained. Business IDs, names, checklist answers and evidence contents are excluded. Browser and print acceptance are separate.',status:'separate_verification'});
  report.status='passed_with_limitations';
 }catch(error){report.status='failed';report.error=error.message||'Tools staging acceptance failed.';}
 report.completed_at=new Date().toISOString();
 if(file){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');}return report;
}
module.exports={verify,SOURCES};
if(require.main===module)verify({args:process.argv.slice(2)}).then(report=>{console.log('Tools staging acceptance: '+report.status+'; '+report.checks.length+' checks; no persistent fixtures');if(report.error)console.error(report.error);if(report.status==='failed')process.exitCode=1;}).catch(()=>{console.error('Tools staging acceptance could not retain its report.');process.exitCode=1;});
