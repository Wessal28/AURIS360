'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const {compare}=require('../scripts/compare-audits-inspections-review-preservation.cjs');
const schema=require('./fixtures/audits-review-live-shapes-20261212.json'),contract=require('./fixtures/audits-review-policy-contract-20261212.json');
const history=new Set(['notification_queue','notification_events','user_notifications']);
function pair(){
 const inventory=structuredClone(schema.environments.production.inventory);
 inventory.checked_by='fictional_owner';inventory.timezone='UTC';
 for(const t of inventory.tables.filter(t=>t.installed)){
  t.rows=1;t.ids_updated_at_md5='fictional-identity-time';t.fingerprint_scope=history.has(t.table)?'identity_time_only_volatile':'all_columns';
  t.column_value_md5=history.has(t.table)?null:Object.fromEntries(t.content_columns.map(c=>[c,'fictional-'+c]));t.full_content_md5=history.has(t.table)?null:'fictional-content';
 }
 const before={environment:'production',sql:{sha256:sha(read('outputs/AURIS360-audits-inspections-review-compact-preflight-20261212.sql'))},query:'fictional-before',source_csv:{sha256:'fictional-before-csv'},inventory};
 const after=structuredClone(before);after.query='fictional-after';after.source_csv.sha256='fictional-after-csv';
 const policyFields=[['company_id','uuid',true,null],['enabled','boolean',true,'true'],['due_soon_days','integer',true,'7'],['level_1_overdue_days','integer',true,'1'],['level_2_overdue_days','integer',true,'7'],['level_3_overdue_days','integer',true,'21'],['updated_at','timestamp with time zone',true,'now()']];
 const addedTable=after.inventory.tables.find(t=>t.table==='inspection_escalation_policy');
 Object.assign(addedTable,{installed:true,rls:true,force_rls:false,rows:0,anon:{select:false,insert:false,update:false,delete:false},authenticated:{select:true,insert:true,update:true,delete:false},content_columns:policyFields.map(c=>c[0]).sort()});
 for(const[column,type,not_null,defaultValue]of policyFields)after.inventory.columns.push({table:'inspection_escalation_policy',column,type,not_null,default:defaultValue});
 const roles=inventory.policies.find(p=>p.table_name==='inspections'&&p.polname==='tenant_all').roles;
 for(const p of contract.policies){const{role_scope,...metadata}=p;after.inventory.policies.push({...metadata,roles});}
 for(const c of contract.constraints)if(!after.inventory.constraints.some(old=>old.table===c.table&&old.name===c.name))after.inventory.constraints.push(structuredClone(c));
 const source=read('outputs/AURIS360-audits-inspections-review-setup-20261212.sql');
 for(const m of source.matchAll(/create or replace function public\.(\w+)\([\s\S]*?\bas (\$\w*\$)([\s\S]*?)\2;/gi)){
  const fn=m[1];if(after.inventory.routines.some(r=>r.installed&&r.signature.replace(/^public\./,'').startsWith(fn+'(')))continue;
  const producer=fn==='process_inspection_due_reminders',signature='public.'+fn+'('+(producer?'date,integer':'')+')';
  const routine={signature,installed:true,definition:m[0],security_definer:true,return_type:producer?'jsonb':'trigger',returns_set:false,settings:[producer?'search_path=public':'search_path=pg_catalog, public, pg_temp'],authenticated_execute:false,anon_execute:false,service_role_execute:producer};
  const index=after.inventory.routines.findIndex(r=>r.signature===signature);if(index<0)after.inventory.routines.push(routine);else after.inventory.routines[index]=routine;
 }
 for(const m of source.matchAll(/^\s*execute 'create trigger (\w+) ([\s\S]*?) on public\.(\w+) for each row execute function public\.(\w+)\(\)/gim))if(!after.inventory.triggers.some(t=>t.table_name===m[3]&&t.tgname===m[1]))after.inventory.triggers.push({table_name:m[3],tgname:m[1],tgenabled:'O',definition:'CREATE TRIGGER '+m[1]+' '+m[2]+' ON public.'+m[3]+' FOR EACH ROW EXECUTE FUNCTION public.'+m[4]+'()'});
 after.inventory.missing_columns=[];
 return{before,after};
}
test('schema-only synthetic preservation accepts exact reviewed additions without private row hashes',()=>{
 const{before,after}=pair(),proof=compare(before,after);assert.equal(proof.result,'passed');assert.equal(proof.functions.length,13);assert.equal(proof.bindings_verified,7);assert.equal(proof.field_contracts_verified,25);assert.ok(proof.functions.filter(f=>!f.previously_installed).every(f=>f.existing_owner_acl_unchanged===null));
});
test('preservation rejects old content, policy grouping, helper body, binding and private-right drift',()=>{
 const mutations=[
  a=>{a.inventory.tables.find(t=>t.table==='inspections').column_value_md5.items='changed';},
  a=>{a.inventory.policies.find(p=>p.polname==='audits_escalation_access').using_expression=null;},
  a=>{a.inventory.policies.find(p=>p.polname==='audits_escalation_access').using_expression="(user_access_allowed('inspection'::text, 'view'::text) AND true OR true)";},
  a=>{a.inventory.helpers[0].definition+=' -- changed';},
  a=>{a.inventory.routines.find(r=>r.signature==='public.guard_audit_action_identity()').definition=a.inventory.routines.find(r=>r.signature==='public.guard_audit_action_identity()').definition.replace(/LANGUAGE plpgsql/i,'LANGUAGE plpgsql STABLE');},
  a=>{a.inventory.routines.find(r=>r.signature==='public.guard_audit_action_identity()').authenticated_execute=true;},
  a=>{a.inventory.routines.find(r=>r.signature.startsWith('public.process_inspection_due_reminders(')).authenticated_execute=true;},
  a=>{a.inventory.triggers.find(t=>t.tgname==='audits_action_identity_guard').tgenabled='D';}
 ];
 for(const mutate of mutations){const{before,after}=pair();mutate(after);assert.throws(()=>compare(before,after));}
});
test('volatile notification history is reported without accepting security drift or incomplete original-field coverage',()=>{
 let{before,after}=pair();const queue=after.inventory.tables.find(t=>t.table==='notification_queue');queue.rows++;queue.ids_updated_at_md5='worker-progress';const proof=compare(before,after);assert.equal(proof.notification_history_snapshots.find(t=>t.table==='notification_queue').identity_time_snapshot_unchanged,false);
 ({before,after}=pair());after.inventory.tables.find(t=>t.table==='notification_queue').authenticated.delete=false;assert.throws(()=>compare(before,after));
 ({before,after}=pair());delete before.inventory.tables.find(t=>t.table==='inspections').column_value_md5.items;assert.throws(()=>compare(before,after),/every original field/);
 ({before,after}=pair());after.sql.sha256='superseded';assert.throws(()=>compare(before,after),/Exact compact diagnostic/);
});
