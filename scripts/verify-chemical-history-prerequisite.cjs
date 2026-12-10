// Disposable in-memory PostgreSQL only; no connection string or remote database.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
async function main(){
 const driver=process.argv[2];if(!driver)throw Error('Pass the installed @electric-sql/pglite module path.');
 const {PGlite}=require(path.resolve(driver)),db=new PGlite(),root=path.resolve(__dirname,'..');
 const sql=fs.readFileSync(path.join(root,'outputs/AURIS360-chemical-history-prerequisite-check-20261210.sql'),'utf8');
 const source=fs.readFileSync(path.join(root,'auris-chemical-records.js'),'utf8'),declaration=source.split(/\r?\n/).find(line=>line.startsWith('var CHEM_RECORD_HISTORY=')),ctx={};assert.ok(declaration);vm.runInNewContext(declaration,ctx);
 async function check(){const results=await db.exec(sql);return results.flatMap(r=>r.rows||[]).find(r=>r.chemical_history_prerequisites).chemical_history_prerequisites;}
 try{
  await db.exec('create role authenticated; create role anon;');
  const missing=await check();assert.equal(missing.sources.length,3);assert.ok(missing.sources.every(s=>!s.installed&&s.missing_columns.length>0));assert.deepEqual(missing.policies,[]);assert.deepEqual(missing.triggers,[]);
  for(const [table,fields] of ctx.CHEM_RECORD_HISTORY){
   const names=[...new Set([...fields.split(','),'created_at'])];await db.exec('create table public.'+table+' ('+names.map(n=>n+' text').join(',')+'); alter table public.'+table+' enable row level security; grant select on public.'+table+' to authenticated; create policy fixture_read on public.'+table+' for select to authenticated using (true);');
  }
  const ready=await check();assert.ok(ready.sources.every(s=>s.installed&&s.row_security&&s.authenticated_select&&!s.anonymous_select&&s.missing_columns.length===0));assert.equal(ready.policies.length,3);assert.equal(ready.helpers.company_access,false);
  await db.exec('alter table public.chemical_use_approvals drop column sds_review_required;');
  const partial=await check();assert.deepEqual(partial.sources.find(s=>s.name==='public.chemical_use_approvals').missing_columns,['sds_review_required']);assert.equal(partial.sources.find(s=>s.name==='public.chemical_inventory_events').missing_columns.length,0);
  console.log('Chemical metadata diagnostic passed in disposable PostgreSQL: absent, complete, exact missing column, RLS and role grants; no remote database used.');
 }finally{await db.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;});
