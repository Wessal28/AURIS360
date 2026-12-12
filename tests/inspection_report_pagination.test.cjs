'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function runtime(failLater=false){
 const requests=[],rows=Array.from({length:1201},(_,i)=>({id:'inspection-'+String(i+1).padStart(4,'0'),company_id:'fictional-company',reference_no:'PAGE-REF-'+String(i+1).padStart(4,'0'),inspection_type:'workplace',inspection_date:'2026-05-31',site:'Fictional paged site',status:'open'}));
 const c={console,URL,URLSearchParams,Date,Intl,Map,Set,document:{getElementById:()=>null},location:{href:'https://fictional.example.test/',origin:'https://fictional.example.test'},prof:{id:'fictional-reviewer',company_id:'fictional-company',role:'admin'},co:{id:'fictional-company',name:'Fictional Pagination Ltd'},ccid:()=> 'fictional-company',activeRole:()=> 'admin',isSA:()=>false,canAccessPage:()=>true,AurisModuleRegistry:{get:key=>({key,name:'Fictional '+key})},api:async query=>{const values=new URLSearchParams(query.split('?')[1]),offset=Number(values.get('offset')||0);requests.push(query);assert.equal(values.get('company_id'),'eq.fictional-company');if(offset&&failLater)throw Error('Fictional second page unavailable');return rows.slice(offset,offset+Number(values.get('limit')));}};
 c.window=c;vm.createContext(c);const core=fs.readFileSync('auris-core.js','utf8'),start=core.indexOf('async function apiAllRows('),end=core.indexOf('// Shared reciprocal relationship service',start);assert.ok(start>=0&&end>start);vm.runInContext(core.slice(start,end),c);
 for(const file of ['module-report-preview.js','module-print-catalogue.js','operational-print-catalogue.js'])vm.runInContext(fs.readFileSync(file,'utf8'),c);
 return {api:c.AurisPrintCatalogue,requests};
}
test('actual inspection catalogue and shared reader include rows beyond1000 through stable scoped API pages',async()=>{
 const h=runtime(),report=await h.api.capture('inspection','all',{paper:'A4'});assert.match(report.sourceLabel,/1201 saved records/);assert.match(report.html,/PAGE-REF-1201/);assert.deepEqual(h.requests.map(query=>Number(new URLSearchParams(query.split('?')[1]).get('offset'))),[0,500,1000]);assert.ok(h.requests.every(query=>query.includes('order=id.asc')&&query.includes('company_id=eq.fictional-company')));
});
test('failed later API page rejects the inspection report instead of returning partial content',async()=>{
 const h=runtime(true);await assert.rejects(h.api.capture('inspection','all',{paper:'A4'}),/second page unavailable/);assert.deepEqual(h.requests.map(query=>Number(new URLSearchParams(query.split('?')[1]).get('offset'))),[0,500]);
});
