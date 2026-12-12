'use strict';
// Read-only scoped sources and provably invalid named RPC probes. No audit fixtures.
const fs=require('node:fs'),path=require('node:path');
const{config,transport,runtimeConfig,reportFile}=require('./verify-training-review-staging.cjs');
const UUID=/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const roles=['manager','admin','sephs_admin','hse_manager','hse_officer','site_manager','auditor'];
const SOURCES={
 tools_register:'id,company_id,is_vehicle,status,category,assigned_to,assigned_to_name,inspection_frequency',
 tool_inspections:'id,company_id,tool_id,inspection_type,overall_result,created_at,fleet_edit_revision,status',
 equipment_defects:'id,company_id,equipment_id,status',
 equipment_maintenance_events:'id,company_id,equipment_id,release_status,fleet_released_at,external_job_number,service_interval_days,service_interval_km,service_interval_hours,completed_meter,next_due_date,next_due_meter,service_schedule_override_reason',
 fleet_inspection_edit_audit:'id,company_id,inspection_id,changed_at',
 fleet_service_schedule_audit:'id,company_id,maintenance_event_id,changed_at',
 fuel_consumption:'id,company_id,equipment_id,quantity,unit,carbon_kg,factor_value,factor_unit,factor_source,factor_version,factor_source_url,factor_scope,factor_confirmed,document_reference',
 events:'id,company_id,vehicle_reg,status',
 action_tracker:'id,company_id,source_module,source_type,source_id,status'
};
const ensure=(condition,message)=>{if(!condition)throw Error(message);};
async function verify(options={}){
 const report={version:1,suite:'Fleet authenticated read-only prerequisite acceptance',started_at:new Date().toISOString(),status:'running',checks:[],limitations:[],mutation_scope:'none; only null-target/date/checklist invalid RPC probes',cleanup:{status:'not_required',remaining:[]}};
 const file=options.reportPath===undefined?reportFile(options.args||[]):options.reportPath;
 const pass=(label,details={})=>report.checks.push({label,status:'pass',read_only:true,...details});
 try{
  const settings=config(options.env||process.env),request=transport(options.fetch||global.fetch);
  const runtime=runtimeConfig(await request(settings.app+'/api/runtime-config',{headers:{'x-vercel-protection-bypass':settings.bypass},text:true},'Fleet preview runtime'));
  ensure(runtime.environment==='preview'&&runtime.supabaseUrl?.replace(/\/$/,'')===settings.db,'Fleet checks require the exact isolated preview/staging boundary.');pass('Exact preview and staging project verified');
  const auth=await request(settings.db+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:settings.key,'Content-Type':'application/json'},body:JSON.stringify(settings.accounts.primary)},'Fleet staging sign-in');
  ensure(auth?.access_token&&UUID.test(auth.user?.id||''),'Fleet staging identity was not confirmed.');
  const headers={apikey:settings.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'};
  const profiles=await request(settings.db+'/rest/v1/profiles?id=eq.'+auth.user.id+'&select=id,company_id,role,status,companies:companies!profiles_company_id_fkey(id,name)',{headers},'Fleet dedicated profile');
  const profile=Array.isArray(profiles)&&profiles.length===1?profiles[0]:null;
  ensure(profile?.id===auth.user.id&&profile.status==='active'&&roles.includes(profile.role)&&UUID.test(profile.company_id||'')&&profile.companies?.id===profile.company_id&&profile.companies.name==='AURIS360 Staging Test','Only the exact dedicated active Fleet staging manager is permitted.');pass('Exact dedicated active staging manager verified');
  for(const[table,fields]of Object.entries(SOURCES)){
   const rows=await request(settings.db+'/rest/v1/'+table+'?select='+fields+'&company_id=eq.'+profile.company_id+'&limit=2',{headers},'Fleet scoped '+table);
   ensure(Array.isArray(rows)&&rows.every(row=>UUID.test(row.id||'')&&row.company_id===profile.company_id),'Fleet source did not confirm the exact company scope: '+table);
   pass('Scoped '+table+' source and required columns available',{sample_state:rows.length?'populated':'empty'});
  }
  const create={p_company_id:profile.company_id,p_vehicle_id:null,p_inspection_date:null,p_inspector_name:null,p_checklist:null,p_defects:null,p_actions:null};
  const edit={p_company_id:profile.company_id,p_id:null,p_expected:null,p_inspection_date:null,p_inspector_name:null,p_checklist:null,p_defects:null,p_actions:null};
  async function denied(name,args,requestHeaders,code,statuses,label){
   let error;try{await request(settings.db+'/rest/v1/rpc/'+name,{method:'POST',headers:requestHeaders,body:JSON.stringify(args)},label);}catch(caught){error=caught;}
   ensure(error&&error.code===code&&statuses.includes(error.status),label+' did not return the exact confirmed denial.');pass(label,{http_status:error.status,sqlstate:error.code});
  }
  await denied('record_fleet_monthly_check',create,headers,'P0001',[400],'Named seven-argument monthly RPC rejects null date/checklist before any save');
  await denied('update_fleet_monthly_check',edit,headers,'42501',[403],'Named eight-argument edit RPC rejects a null inspection without a mutation');
  for(const[name,args]of[['record_fleet_monthly_check',create],['update_fleet_monthly_check',edit]])await denied(name,args,{apikey:settings.key,'Content-Type':'application/json'},'42501',[401,403],'Anonymous '+name+' execution is denied');
  for(const table of Object.keys(SOURCES)){
   let rows,error;try{rows=await request(settings.db+'/rest/v1/'+table+'?select=id&company_id=eq.'+profile.company_id+'&limit=1',{headers:{apikey:settings.key}},'Fleet anonymous '+table);}catch(caught){error=caught;}
   ensure(Array.isArray(rows)&&rows.length===0||error&&[401,403].includes(error.status)&&error.code==='42501','Anonymous Fleet visibility was not denied: '+table);pass('Anonymous '+table+' read is denied');
  }
  report.limitations.push({label:'No valid inspection, edit, service/release, incident, fuel or vehicle mutation is attempted. Writes and immutable audit history require the separately reviewed authenticated staging ROLLBACK-only SQL.',status:'separate_verification'},{label:'No restricted-role or second-tenant live identity is exercised. No profile, permission, grant, guard, file storage or notification change is made.',status:'not_tested'},{label:'Only sample populated/empty states are retained; business IDs, readings, fuel quantities, estimates and evidence contents are excluded from this report. Browser and print acceptance are separate.',status:'separate_verification'});
  report.status='passed_with_limitations';
 }catch(error){report.status='failed';report.error=error.message||'Fleet staging acceptance failed.';}
 report.completed_at=new Date().toISOString();
 if(file){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');}return report;
}
module.exports={verify,SOURCES};
if(require.main===module)verify({args:process.argv.slice(2)}).then(report=>{console.log('Fleet staging acceptance: '+report.status+'; '+report.checks.length+' checks; no persistent fixtures');if(report.error)console.error(report.error);if(report.status==='failed')process.exitCode=1;}).catch(()=>{console.error('Fleet staging acceptance could not retain its report.');process.exitCode=1;});
