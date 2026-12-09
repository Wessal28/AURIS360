const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function helper(){const c={};vm.runInNewContext(fs.readFileSync('auris-source-recovery.js','utf8'),c);return c.AurisSourceRecovery;}
test('source errors distinguish setup, access, connection and unknown failures without leaking backend names',()=>{
 const h=helper();for(const [error,kind] of [[{status:403,message:'permission denied on private_table'},'access'],[{code:'PGRST205',message:'Could not find private_table in schema cache'},'setup'],[{message:'Failed to fetch private_table'},'connection'],[{status:500,message:'private_table internal details'},'request']]){assert.equal(h.kind(error),kind);assert.equal(h.detail(error).kind,kind);assert.doesNotMatch(h.message(error,'Replacement certificates'),/private_table|PGRST205|internal details/);assert.match(h.message(error,'Replacement certificates'),/could not be loaded/);}
});
test('API failures retain status and PostgREST code without changing successful response values',async()=>{
 const core=fs.readFileSync('auris-core.js','utf8'),start=core.indexOf('async function api(path'),end=core.indexOf('\n// Read every page',start);
 const c={window:{},console:{error(){},warn(){}},aurisRequireRuntimeConfiguration(){},KEY:'key',SB:'https://example.invalid',tok:'token',prof:{},apiCompanyScopeIssue:()=>'',auditApiMutation(){},fetch:async()=>({status:403,ok:false,text:async()=>JSON.stringify({message:'denied',code:'42501'})})};vm.createContext(c);vm.runInContext(core.slice(start,end),c);
 await assert.rejects(c.api('/source'),e=>e.status===403&&e.code==='42501'&&e.message==='denied');c.fetch=async()=>({status:200,ok:true,text:async()=>JSON.stringify([{id:'same'}])});assert.equal((await c.api('/source'))[0].id,'same');
});
