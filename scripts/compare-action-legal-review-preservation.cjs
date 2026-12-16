'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),migration='supabase/migrations/20261216010000_legal_gap_action_identity.sql';
const source=()=>fs.readFileSync(path.join(root,migration),'utf8');
const body=name=>{const s=source(),marker='as $function$',match=new RegExp('create(?: or replace)? function public\\.'+name+'\\(').exec(s),start=match?.index??-1,mark=s.indexOf(marker,start),open=mark+marker.length,end=s.indexOf('$function$;',open);assert(start>=0&&mark>start&&end>open,'Known reviewed function body '+name);return s.slice(open,end);};
const digest=s=>crypto.createHash('sha256').update(s).digest('hex');
function inventory(value){const x=value.inventory||value.action_legal_review_inventory||value;assert(Array.isArray(x.tables)&&Array.isArray(x.routines),'Expected read-only Action/Legal inventory');return x;}
function compare(beforeValue,afterValue){
 const before=inventory(beforeValue),after=inventory(afterValue),newSignatures={
  'public.guard_legal_gap_identity_history()':{name:'guard_legal_gap_identity_history',definer:true,return_type:'trigger'},
  'public.save_legal_gap(uuid,timestamp with time zone,jsonb,text,uuid)':{name:'save_legal_gap',definer:false,return_type:'jsonb'}
 };
 assert.equal(after.tables.length,before.tables.length);assert.equal(after.routines.length,before.routines.length);
 assert.deepEqual(after.schema_acls,before.schema_acls,'Existing schema grants');assert.equal(after.caller_row_security,before.caller_row_security,'Caller row security');
 let preservedTables=0,preservedFields=0;
 for(const old of before.tables){const current=after.tables.find(x=>x.table===old.table);assert(current,'Retained table '+old.table);assert.equal(old.installed,true,'Required original table '+old.table);assert.equal(current.installed,true);
  for(const key of ['columns','row_security','force_row_security','acl','policies','constraints','indexes'])assert.deepEqual(current[key],old[key],old.table+' '+key);
  if(old.table!=='relationship_module_registry'){
   for(const key of ['count','all_fields_md5','field_md5'])assert.deepEqual(current[key],old[key],old.table+' '+key);
   preservedTables++;preservedFields+=old.columns.length;
  }
  const extra=(current.triggers||[]).filter(t=>!(old.triggers||[]).some(o=>o.name===t.name));
  for(const t of old.triggers||[])assert.deepEqual(current.triggers.find(n=>n.name===t.name),t,'Existing trigger '+old.table+'.'+t.name);
  if(old.table==='compliance_gaps'&&!(old.triggers||[]).some(t=>t.name==='legal_gap_identity_history')){
   assert.equal(extra.length,1);const t=extra[0];assert.equal(t.name,'legal_gap_identity_history');assert.equal(t.enabled,'O');assert.equal(t.definer,true);assert.equal(digest(t.body),digest(body('guard_legal_gap_identity_history')));assert.match(t.definition,/AFTER INSERT OR UPDATE ON public\.compliance_gaps FOR EACH ROW EXECUTE FUNCTION guard_legal_gap_identity_history\(\)/);
  }else assert.deepEqual(extra,[],'No unrelated trigger added to '+old.table);
 }
 const allowed=new Set(['legal:compliance_gaps','action:action_tracker']),oldRegistry=before.registry_row_md5||{},nextRegistry=after.registry_row_md5||{};
 for(const[key,value]of Object.entries(oldRegistry))assert.equal(nextRegistry[key],value,'Original registry row '+key);
 const added=Object.keys(nextRegistry).filter(k=>!Object.hasOwn(oldRegistry,k));assert(added.every(k=>allowed.has(k)),'Only missing reviewed endpoint registry rows added');
 const oldRegistryTable=before.tables.find(t=>t.table==='relationship_module_registry'),newRegistryTable=after.tables.find(t=>t.table==='relationship_module_registry');
 assert.equal(Number(newRegistryTable.count),Number(oldRegistryTable.count)+added.length,'Registry count matches only added endpoints');
 for(const row of before.registry||[])assert.deepEqual((after.registry||[]).find(x=>x.module_key===row.module_key&&x.table_name===row.table_name),row,'Original endpoint configuration retained');
 for(const row of after.registry||[])if(added.includes(row.module_key+':'+row.table_name)){
  assert.equal(row.id_column,'id');assert.equal(row.enabled,true);
  assert.equal(row.ref_column,row.module_key==='legal'?'gap_ref':'action_ref');
 }
 for(const old of before.routines){const current=after.routines.find(x=>x.signature===old.signature);assert(current,'Retained routine inventory '+old.signature);
  const spec=newSignatures[old.signature];if(!spec||old.installed){assert.deepEqual(current,old,'Existing routine '+old.signature);continue;}
  assert.equal(current.installed,true);assert.equal(current.definer,spec.definer);assert.equal(current.return_type,spec.return_type);assert.deepEqual(current.config,['search_path=pg_catalog, public']);
  assert.equal(digest(current.body),digest(body(spec.name)),'Reviewed new body '+old.signature);assert.equal(current.anonymous_execute,false);assert.equal(current.authenticated_execute,!spec.definer);
 }
 return{result:'passed',original_business_tables_preserved:preservedTables,original_columns_preserved:preservedFields,old_field_id_time_hashes_equal:true,existing_security_and_helpers_preserved:true,new_routines:2,new_gap_identity_history_trigger:true,registry_added_only:added,migration_sha256:digest(source()),limits:['Before/after setup fingerprints establish their captured boundary only. They do not prove deployment, role behavior, workflow execution, notification delivery or printer output.']};
}
if(require.main===module){try{const[a,b,out]=process.argv.slice(2);if(!a||!b)throw Error('Usage: node scripts/compare-action-legal-review-preservation.cjs before.json after.json [proof.json]');const proof=compare(JSON.parse(fs.readFileSync(a,'utf8')),JSON.parse(fs.readFileSync(b,'utf8')));if(out)fs.writeFileSync(out,JSON.stringify(proof,null,2)+'\n');console.log(JSON.stringify(proof,null,2));}catch(e){console.error(e.message);process.exitCode=1;}}
module.exports={compare,inventory};
