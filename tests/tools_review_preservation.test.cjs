'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),read=f=>fs.readFileSync(path.join(root,f),'utf8'),sha=s=>crypto.createHash('sha256').update(s).digest('hex');
const {compare}=require('../scripts/compare-tools-equipment-review-preservation.cjs');
function pair(){
 const inventory=structuredClone(require('./fixtures/tools-review-live-shapes-20261212.json').environments.production.inventory);
 inventory.checked_by='fictional_owner';inventory.timezone='UTC';inventory.policy_md5='fictional-policy';inventory.table_acl_md5='fictional-acl';
 for(const table of inventory.tables){table.rows=0;table.ids_updated_at_md5='d41d8cd98f00b204e9800998ecf8427e';table.fingerprint_fields=['id'];table.captured_old_columns={production:structuredClone(table.content_columns)};table.captured_old_columns_md5={production:'d41d8cd98f00b204e9800998ecf8427e'};}
 const before={environment:'production',sql:{sha256:sha(read('outputs/AURIS360-tools-equipment-review-preservation-20261212.sql'))},query:'fictional-before',source_csv:{sha256:'fictional-before-csv'},inventory};
 const after=structuredClone(before);after.query='fictional-after';after.source_csv.sha256='fictional-after-csv';
 const columns=[['tools_register','distribution_board_reference','text',false,null],['tool_inspections','tools_failure_requires_release','boolean',true,'false'],['tool_inspections','tools_failure_recorded_at','timestamp with time zone',false,null],['equipment_maintenance_events','tools_released_at','timestamp with time zone',false,null],['equipment_assurance_records','tools_released_at','timestamp with time zone',false,null]];
 for(const[table,column,type,not_null,defaultValue]of columns){after.inventory.columns.push({table,column,type,not_null,default:defaultValue});after.inventory.tables.find(t=>t.table===table).content_columns.push(column);}
 const source=read('outputs/AURIS360-tools-equipment-review-setup-20261212.sql');
 const signatures={tools_equipment_actor:'uuid,text,text',tools_equipment_readiness_blocks:'uuid,uuid,boolean,boolean'};
 for(const match of source.matchAll(/create or replace function public\.(\w+)\([\s\S]*?\bas (\$\w*\$)([\s\S]*?)\2;/gi)){
  const name=match[1],signature='public.'+name+'('+(signatures[name]||'')+')';
  const saved={signature,installed:true,definition:match[0],security_definer:true,returns_set:false,argument_defaults:0,settings:[name.startsWith('guard_work_')?'search_path=pg_catalog, public':'search_path=pg_catalog, public, pg_temp'],return_type:name==='tools_equipment_actor'?'uuid':name==='tools_equipment_readiness_blocks'?'text[]':'trigger',authenticated_execute:false,anon_execute:false};
  const index=after.inventory.routines.findIndex(r=>r.signature===signature);if(index<0)after.inventory.routines.push(saved);else after.inventory.routines[index]=saved;
 }
 for(const match of source.matchAll(/^\s*(?:execute ')?create trigger (\w+) ([\s\S]*?) on public\.(\w+) for each row execute function public\.(\w+)\(\)/gim))after.inventory.triggers.push({table_name:match[3],tgname:match[1],tgenabled:'O',definition:'CREATE TRIGGER '+match[1]+' '+match[2]+' ON public.'+match[3]+' FOR EACH ROW EXECUTE FUNCTION public.'+match[4]+'()'});
 after.inventory.missing_columns=[];
 return{before,after};
}
test('complete synthetic old-column receipt pair accepts only the exact reviewed additions',()=>{
 const{before,after}=pair(),proof=compare(before,after);assert.equal(proof.result,'passed');assert.equal(proof.bindings_verified,22);assert.equal(proof.preserved_tables.length,14);assert.ok(proof.functions.filter(f=>!f.previously_installed).every(f=>f.existing_owner_acl_unchanged===null));
});
test('preservation rejects changed content, policy, Fleet helper, creator column and private helper exposure',()=>{
 for(const mutate of[
  a=>{a.inventory.tables[0].captured_old_columns_md5.production='0'.repeat(32);},
  a=>{a.inventory.policies[0].using_expression='true';},
  a=>{a.inventory.helpers[0].definition+=' -- changed';},
  a=>{a.inventory.columns.find(c=>c.table==='tool_inspections'&&c.column==='created_by').not_null=true;},
  a=>{a.inventory.routines.find(r=>r.signature.startsWith('public.tools_equipment_actor(')).authenticated_execute=true;},
  a=>{a.inventory.routines.find(r=>r.signature.startsWith('public.tools_equipment_readiness_blocks(')).definition=a.inventory.routines.find(r=>r.signature.startsWith('public.tools_equipment_readiness_blocks(')).definition.replace('begin','begin\n null;');},
  a=>{a.inventory.triggers.find(t=>t.tgname==='tools_movement_guard').tgenabled='D';}
 ]){const{before,after}=pair();mutate(after);assert.throws(()=>compare(before,after));}
});
test('baseline projection must include every original field and exact immutable diagnostic provenance',()=>{
 let{before,after}=pair();before.inventory.tables[0].content_columns.push('unexpected_original_field');assert.throws(()=>compare(before,after),/baseline covers/);
 ({before,after}=pair());after.sql.sha256='superseded';assert.throws(()=>compare(before,after),/Exact enriched diagnostic/);
});
