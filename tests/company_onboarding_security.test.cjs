'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const core=fs.readFileSync('auris-core.js','utf8'),linking=fs.readFileSync('people-user-linking.js','utf8');
const companyId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',userId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',personId='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
function source(name){const match=new RegExp('^(?:async )?function '+name+'\\(','m').exec(core);assert.ok(match,name);const tail=core.slice(match.index);for(const end of tail.matchAll(/^}\s*$/gm)){const candidate=tail.slice(0,end.index+end[0].length);try{new vm.Script(candidate);return candidate;}catch{}}throw Error(name);}
function fixture(options={}){
 const nodes={},calls=[],notices=[],notifications=[],refreshes=[];let closed=false;
 const values={'ob-co-name':'Fictional New Customer','ob-co-industry':'Energy','ob-co-email':'contact@example.test','ob-co-contact':'Fictional Contact','ob-co-tier':'professional','ob-admin-name':'Fictional New Administrator','ob-admin-email':'NEW.ADMIN@example.test','ob-admin-role':options.role||'admin','ob-admin-title':'HSE Director','ob-admin-pw':'SyntheticTemporary1!'};
 for(const [id,value]of Object.entries(values))nodes[id]={id,value};nodes['ob-next-btn']={disabled:false,innerHTML:''};
 const sites=[{value:'Head Office',dataset:{site:'0'}}];
 const c={console,String,Array,Object,Map,Set,Date,Promise,encodeURIComponent,document:{getElementById:id=>nodes[id]||null,querySelectorAll:selector=>selector==='.ob-site-name'?sites:[],querySelector:selector=>({value:selector.includes('type')?'office':'Fictional address'})},adminCompaniesData:[{id:'old-company',name:'Existing Customer'}],_obCompanyId:null,DEFAULT_CLIENT_MODULES:['dashboard','kpi'],ccid:()=> 'old-company',activeRole:()=>c.getSession().profile.role,isSA:()=>c.getSession().profile.role==='sephs_admin',obNormText:v=>String(v||'').trim(),obValidateStep1:()=>true,obValidateStep2:()=>true,obValidateStep3:()=>true,escH:v=>String(v||''),location:{origin:'https://preview.example.test'},toast:(message,ok)=>notices.push({message,ok}),queueNotification:async value=>notifications.push(value),closeOnboarding:()=>{closed=true;},adminLoadAll:async()=>refreshes.push('all'),adminLoadCompanies:async()=>refreshes.push('companies'),AurisUserAccess:{allowed:()=>true},authQ:()=>{throw Error('Public signup must not be called');},authOnSignIn:()=>{throw Error('The administrator session must not be replaced');},localStorage:{setItem(){throw Error('Session storage must not be changed');}},api:async(path,init={})=>{
  calls.push({path,init});
  if(path.startsWith('/profiles?select=id,email,full_name'))return [];
  if(path==='/companies')return [{id:companyId}];
  if(path==='/sites'||path==='/notification_settings')return [];
  if(path.startsWith('/profiles?id=eq.'))return options.savedProfiles||[{id:userId,company_id:companyId,role:options.role||'admin'}];
  throw Error('Unexpected REST call '+path);
 },fetch:async(path,init)=>{
  calls.push({path,init,payload:JSON.parse(init.body)});
  if(options.beforeAccountReply)options.beforeAccountReply(c);
  return {ok:!options.accountError,json:async()=>options.accountError?{error:'Synthetic administrator denial'}:options.accountResult||{ok:true,user_id:userId,person_id:personId,existing:false}};
 }};
 c.document.createElement=()=>({});c.document.head={appendChild:node=>{nodes[node.id]=node;}};
 c.window=c;vm.createContext(c);vm.runInContext("let prof={id:'platform-actor',role:'sephs_admin',status:'active',company_id:null},tok='original-platform-session';function getSession(){return {profile:prof,token:tok};}function setProfile(value){prof=value;}",c);
 vm.runInContext(linking,c);c.peopleUserLinkLoad=async()=>c.AurisPeopleUserLink;
 vm.runInContext(source('adminFnCall'),c);vm.runInContext(source('obCreate'),c);
 return {c,nodes,calls,notices,notifications,refreshes,get closed(){return closed;}};
}
test('company onboarding uses protected creation and retains the platform administrator session',async()=>{
 const f=fixture(),before=JSON.stringify(f.c.getSession());await f.c.obCreate();
 const account=f.calls.find(call=>call.path==='/api/user-administration');assert.ok(account);assert.equal(account.init.headers.Authorization,'Bearer original-platform-session');
 assert.deepEqual(JSON.parse(JSON.stringify(account.payload)),{action:'create_user',email:'new.admin@example.test',password:'SyntheticTemporary1!',full_name:'Fictional New Administrator',role:'admin',company_id:companyId,job_title:'HSE Director'});
 assert.equal(JSON.stringify(f.c.getSession()),before);assert.equal(f.closed,true);assert.equal(f.notifications.length,1);
 assert.ok(f.calls.every(call=>!call.path.startsWith('/profiles')||!call.init.m));
 assert.match(f.calls.find(call=>call.path.startsWith('/profiles?id=eq.')).path,new RegExp('company_id=eq\\.'+companyId));
});
test('company onboarding preserves the selected supported operational role',async()=>{
 const f=fixture({role:'hse_officer'});await f.c.obCreate();assert.equal(f.calls.find(call=>call.payload).payload.role,'hse_officer');assert.equal(f.closed,true);
});
test('missing or foreign account evidence stops onboarding before welcome and completion',async()=>{
 for(const options of [{accountResult:{ok:true,user_id:'invalid',person_id:personId}},{accountResult:{ok:true,user_id:userId}},{savedProfiles:[]},{savedProfiles:[{id:userId,company_id:'different-company',role:'admin'}]},{savedProfiles:[{id:userId,company_id:companyId,role:'employee'}]},{accountError:true}]){
  const f=fixture(options);await f.c.obCreate();assert.equal(f.closed,false);assert.equal(f.notifications.length,0);assert.equal(f.nodes['ob-next-btn'].disabled,false);assert.ok(f.notices.some(n=>n.ok===false));assert.equal(f.c.getSession().token,'original-platform-session');
 }
});
test('inactive or non-platform callers cannot create company or account records',async()=>{
 for(const profile of [{id:'actor',role:'admin',status:'active'},{id:'actor',role:'sephs_admin',status:'inactive'}]){
  const f=fixture();f.c.setProfile(profile);await f.c.obCreate();assert.equal(f.calls.length,0);assert.equal(f.closed,false);
 }
});
test('an administrator change during account creation cannot complete another session onboarding',async()=>{
 const f=fixture({beforeAccountReply:c=>c.setProfile({id:'changed-actor',role:'sephs_admin',status:'active'})});await f.c.obCreate();assert.equal(f.closed,false);assert.equal(f.notifications.length,0);assert.ok(f.notices.some(n=>/changed/.test(n.message)));
});
