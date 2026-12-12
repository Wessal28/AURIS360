/* Full current frontend; fictional Auth/REST only; explicit assets; loopback only. */
'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const ids={company:'22222222-2222-4222-8222-222222222222',user:'11111111-1111-4111-8111-111111111111',a:'33333333-3333-4333-8333-333333333331',b:'33333333-3333-4333-8333-333333333332',risk:'66666666-6666-4666-8666-666666666666'};
function createServer(){
 const company={id:ids.company,name:'Fictional Work Review Ltd',logo_url:'/assets/brand/auris360-icon-512.png'},user={id:ids.user,email:'fictional-work@example.test'};
 const actor={...user,company_id:ids.company,companies:company,full_name:'Fictional Work Reviewer',role:'admin',status:'active'};
 const work=(id,ref,title,start,end,extra={})=>({id,company_id:ids.company,ref_number:ref,title,planned_start:start,planned_end:end,status:'planned',priority:'high',risk_level:'medium',work_type:'maintenance',location:'Fictional workshop',department:'Maintenance',description:'Fictional work-order QA. No real operational records.',supervisor_id:'44444444-4444-4444-8444-444444444444',supervisor_name:'Example, Ada',team_members:'Ada Example',requires_ra:false,requires_permit:false,created_at:'2026-06-01T09:00:00Z',updated_at:'2026-06-01T09:00:00Z',...extra});
 const now=new Date(),monday=new Date(now);monday.setDate(now.getDate()-(now.getDay()||7)+1);const day=date=>date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0');
 const tables={profiles:[actor],companies:[company],people:[{id:'44444444-4444-4444-8444-444444444444',company_id:ids.company,first_name:'Ada',last_name:'Example',full_name:'Ada Example',status:'active',person_type:'employee',job_title:'Supervisor'}],work_schedule:[work(ids.a,'WO-QA-001','Fictional ventilation service','2026-06-10','2026-06-11'),work(ids.b,'WO-QA-002','Fictional current-week pump check',day(monday),day(monday),{priority:'medium',status:'in_progress'}),work('33333333-3333-4333-8333-333333333333','WO-QA-003','Fictional completed lighting check',day(monday),day(monday),{priority:'low',status:'completed'}),work('33333333-3333-4333-8333-333333333334','WO-QA-004','Fictional undated survey',null,null,{priority:'critical'}),work('99999999-9999-4999-8999-999999999999','PRIVATE-OTHER','OTHER COMPANY MUST NOT APPEAR','2026-06-10','2026-06-11',{company_id:'88888888-8888-4888-8888-888888888888'})],work_schedule_links:[],risk_assessments:[],permits:[],inspections:[],toolbox_talks:[],tools_register:[]};
 tables.risk_assessments.push({id:ids.risk,company_id:ids.company,ra_ref:'GRA-QA-001',title:'Fictional linked assessment',activity:'Ventilation service',ra_type:'baseline',status:'draft',revision:1,hazards:[],updated_at:'2026-06-01T09:00:00Z'});
 const state={ids,actor,company,tables,requests:[],writeLedger:[],delayIds:new Map(),delayWrites:0,failNextWrite:false,sequence:0};
 const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,'http://127.0.0.1'),name=url.pathname.slice(1),origin='http://127.0.0.1:'+server.address().port;
  state.requests.push({method:req.method,path:url.pathname,query:url.search});
  const send=(code,type,body,extra={})=>{res.writeHead(code,{'Content-Type':type,'Cache-Control':'no-store','Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self' data:; worker-src 'none'; object-src 'none'",...extra});res.end(body);};
  try{
   if(name==='api/runtime-config')return send(200,'text/javascript','window.__AURIS_RUNTIME_CONFIG__=Object.freeze('+JSON.stringify({environment:'preview',supabaseUrl:origin+'/fictional-backend',supabaseAnonKey:'fictional-public-key'})+');');
   if(name.startsWith('fictional-backend/')){
    if(name==='fictional-backend/auth/v1/token'&&req.method==='POST')return send(200,'application/json',JSON.stringify({access_token:'fictional-work-access',refresh_token:'fictional-work-refresh',expires_at:Date.now()/1000+3600,user}));
    if(name==='fictional-backend/auth/v1/user')return send(200,'application/json',JSON.stringify(user));
    const table=name.split('/')[3],rows=tables[table]||(tables[table]=[]);let selected=rows.filter(row=>{for(const[key,value]of url.searchParams){if(key==='or'&&!value.slice(1,-1).split(',').some(clause=>{const m=clause.match(/^([a-z_]+)\.eq\.(.*)$/);return m&&String(row[m[1]]??'')===m[2];}))return false;if(value.startsWith('eq.')&&String(row[key]??'')!==value.slice(3))return false;if(value.startsWith('neq.')&&String(row[key]??'')===value.slice(4))return false;if(value.startsWith('ilike.')&&!String(row[key]??'').toLowerCase().includes(value.slice(6).replaceAll('*','').toLowerCase()))return false;}return true;});
    const exact=url.searchParams.get('id')?.slice(3),wait=exact?state.delayIds.get(exact)||0:0;if(wait)await new Promise(done=>setTimeout(done,wait));
    if(req.method==='GET'){
     const offset=Number(url.searchParams.get('offset')||0),limit=Number(url.searchParams.get('limit')||5000),total=selected.length;selected=selected.slice(offset,offset+limit);return send(200,'application/json',JSON.stringify(selected),{'Content-Range':offset+'-'+(offset+selected.length-1)+'/'+total});
    }
    let input='';for await(const chunk of req)input+=chunk;const body=input?JSON.parse(input):null;
    state.writeLedger.push({method:req.method,table,query:url.search,body:structuredClone(body)});
    if(state.delayWrites)await new Promise(done=>setTimeout(done,state.delayWrites));
    if(state.failNextWrite&&table==='work_schedule'){state.failNextWrite=false;return send(503,'application/json',JSON.stringify({message:'Fictional recoverable save failure'}));}
    if(req.method==='POST'){const records=(Array.isArray(body)?body:[body]).filter(Boolean).map(item=>({...item,id:item.id||'55555555-5555-4555-8555-'+String(++state.sequence).padStart(12,'0')}));rows.push(...records);selected=records;}
    else if(req.method==='PATCH')selected.forEach(row=>Object.assign(row,body||{}));
    else if(req.method==='DELETE'){tables[table]=rows.filter(row=>!selected.includes(row));}
    return req.headers.prefer?.includes('return=minimal')?send(204,'application/json',''):send(200,'application/json',JSON.stringify(selected));
   }
   if(req.method!=='GET')return send(405,'text/plain','Only the fictional backend accepts writes.');
   if(!name||name==='index.html')return send(200,'text/html; charset=utf-8',read('index.html').replace('</body>','<script src="/tests/fixtures/work-review.js"></script></body>'));
   const context={self:{}};vm.runInNewContext(read('sw-assets.js'),context);const assets=new Set(context.self.AURIS_SW_ASSET_MANIFEST.assets.map(file=>file.replace(/^\//,'')));
   for(const match of read('index.html').matchAll(/(?:href|src)="([^"#]+)"/g))if(!/^(?:https?:|data:|blob:)/.test(match[1]))assets.add(match[1].split(/[?#]/)[0].replace(/^\//,''));
   assets.add('tests/fixtures/work-review.js');assets.add('sw.js');
   if(!assets.has(name))return send(404,'text/plain','Not an allowlisted frontend asset.');
   const file=path.resolve(root,name);if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return send(404,'text/plain','Missing frontend asset.');
   const type={'.js':'text/javascript','.css':'text/css','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2','.woff':'font/woff','.webmanifest':'application/manifest+json','.json':'application/json'}[path.extname(file)]||'application/octet-stream';return send(200,type,fs.readFileSync(file));
  }catch(error){send(500,'application/json',JSON.stringify({message:error.message}));}
 });server.keepAliveTimeout=1000;server.fixtureState=state;return server;
}
module.exports={createServer,ids};
if(require.main===module){const server=createServer();server.listen(30879,'127.0.0.1',()=>console.log('Fictional Work review: http://127.0.0.1:30879/\nSign in: fictional-work@example.test / any fictional password. No real account or remote writes.'));}
