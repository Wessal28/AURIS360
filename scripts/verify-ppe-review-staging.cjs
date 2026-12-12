'use strict';
// Read-only PPE source checks and provably invalid RPC probes only. No immutable fixtures.
const fs=require('node:fs'),path=require('node:path');
const {config,transport,runtimeConfig,reportFile}=require('./verify-training-review-staging.cjs');
const UUID=/^[a-f\d]{8}-[a-f\d]{4}-[1-5][a-f\d]{3}-[89ab][a-f\d]{3}-[a-f\d]{12}$/i;
const roles=['sephs_admin','admin','manager','hse_manager','site_manager'];
const ensure=(value,message)=>{if(!value)throw Error(message);};
async function verify(options={}){
 const report={version:1,suite:'PPE authenticated read-only prerequisite acceptance',started_at:new Date().toISOString(),status:'running',checks:[],limitations:[],mutation_scope:'none; only null-target zero-quantity invalid RPC probes',cleanup:{status:'not_required',remaining:[]}};
 const file=options.reportPath===undefined?reportFile(options.args||[]):options.reportPath;
 const pass=(label,details={})=>report.checks.push({label,status:'pass',read_only:true,...details});
 try{
  const settings=config(options.env||process.env),request=transport(options.fetch||global.fetch);
  const runtime=runtimeConfig(await request(settings.app+'/api/runtime-config',{headers:{'x-vercel-protection-bypass':settings.bypass},text:true},'PPE preview runtime'));
  ensure(runtime.environment==='preview'&&runtime.supabaseUrl?.replace(/\/$/,'')===settings.db,'PPE checks require the exact isolated preview/staging boundary.');pass('Exact preview and staging project verified');
  const auth=await request(settings.db+'/auth/v1/token?grant_type=password',{method:'POST',headers:{apikey:settings.key,'Content-Type':'application/json'},body:JSON.stringify(settings.accounts.primary)},'PPE staging sign-in');
  ensure(auth?.access_token&&UUID.test(auth.user?.id||''),'PPE staging identity was not confirmed.');
  const headers={apikey:settings.key,Authorization:'Bearer '+auth.access_token,'Content-Type':'application/json'};
  const profiles=await request(settings.db+'/rest/v1/profiles?id=eq.'+auth.user.id+'&select=id,company_id,role,status,companies:companies!profiles_company_id_fkey(id,name)',{headers},'PPE dedicated profile');
  const profile=Array.isArray(profiles)&&profiles.length===1?profiles[0]:null;
  ensure(profile?.id===auth.user.id&&profile.status==='active'&&roles.includes(profile.role)&&UUID.test(profile.company_id||'')&&profile.companies?.id===profile.company_id&&profile.companies.name==='AURIS360 Staging Test','Only the exact dedicated active staging manager is permitted.');pass('Exact dedicated active staging manager verified');
  for(const table of ['ppe_catalogue','ppe_issuance','ppe_inspections','ppe_replacements','ppe_stock_movements']){
   const fields={ppe_catalogue:'id,company_id,quantity_total,quantity_available,quantity_issued,quantity_condemned',ppe_replacements:'id,company_id,inspection_id,new_issuance_id',ppe_stock_movements:'id,company_id,ppe_id,available_before,available_after,total_before,total_after'}[table]||'id,company_id';
   const rows=await request(settings.db+'/rest/v1/'+table+'?select='+fields+'&company_id=eq.'+profile.company_id+'&limit=2',{headers},'PPE scoped '+table);
   ensure(Array.isArray(rows)&&rows.every(row=>UUID.test(row.id||'')&&row.company_id===profile.company_id),'PPE source did not confirm the exact company scope: '+table);
   pass('Scoped '+table+' source and required columns available',{sample_state:rows.length?'populated':'empty'});
  }
  const args={p_company_id:profile.company_id,p_ppe_id:null,p_movement_type:'receipt',p_quantity_delta:0,p_reason:'Read-only invalid PPE prerequisite probe',p_source_reference:null};
  async function denied(requestHeaders,code,statuses,label){
   let error;try{await request(settings.db+'/rest/v1/rpc/record_ppe_stock_movement',{method:'POST',headers:requestHeaders,body:JSON.stringify(args)},label);}catch(caught){error=caught;}
   ensure(error&&error.code===code&&statuses.includes(error.status),label+' did not return the exact confirmed denial.');pass(label,{http_status:error.status,sqlstate:error.code});
  }
  await denied(headers,'22023',[400],'Named six-argument stock RPC rejects null target and zero quantity');
  await denied({apikey:settings.key,'Content-Type':'application/json'},'42501',[401,403],'Anonymous stock RPC execution is denied');
  for(const table of ['ppe_catalogue','ppe_issuance','ppe_inspections','ppe_replacements','ppe_stock_movements']){
   let rows,error;try{rows=await request(settings.db+'/rest/v1/'+table+'?select=id&company_id=eq.'+profile.company_id+'&limit=1',{headers:{apikey:settings.key}},'PPE anonymous '+table);}catch(caught){error=caught;}
   ensure(Array.isArray(rows)&&rows.length===0||error&&[401,403].includes(error.status)&&error.code==='42501','Anonymous PPE visibility was not denied: '+table);pass('Anonymous '+table+' read is denied');
  }
  report.limitations.push({label:'No valid stock, catalogue, issuance, inspection or replacement mutation is attempted. Atomic writes and immutable history require the separately reviewed authenticated staging ROLLBACK-only SQL.',status:'separate_verification'},{label:'No restricted-role or second-tenant live identity is exercised here. No profile, permission, grant, guard, file storage or notification change is made.',status:'not_tested'},{label:'Source checks return only company-scoped samples to the verifier; no business balances or IDs are written to this report. Browser interactions, physical PPE and printing remain separate checks.',status:'separate_verification'});
  report.status='passed_with_limitations';
 }catch(error){report.status='failed';report.error=error.message||'PPE staging acceptance failed.';}
 report.completed_at=new Date().toISOString();
 if(file){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(report,null,2)+'\n');}
 return report;
}
module.exports={verify};
if(require.main===module)verify({args:process.argv.slice(2)}).then(report=>{console.log('PPE staging acceptance: '+report.status+'; '+report.checks.length+' checks; no persistent fixtures');if(report.error)console.error(report.error);if(report.status==='failed')process.exitCode=1;}).catch(()=>{console.error('PPE staging acceptance could not retain its report.');process.exitCode=1;});
