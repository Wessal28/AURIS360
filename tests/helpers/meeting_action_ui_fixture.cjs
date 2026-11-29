const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const base=path.resolve(__dirname,'../..');
const clone=value=>JSON.parse(JSON.stringify(value));
function harness(recommendations,initialActions,options={}){
 const events={},windowEvents={},requests=[],calls=[],messages=[];let company='company-a',role='manager',access=true,page='page-meetings';
 const form={dataset:{editVersion:'version-a',seriesId:'',scheduledDate:'',timezone:'Asia/Dubai'},style:{display:'block'},events:{},isConnected:true,addEventListener(name,handler){this.events[name]=handler;}};
 const modal={dataset:{},style:{display:''},events:{},isConnected:true,addEventListener(name,handler){this.events[name]=handler;}};
 const narrative={id:'mom3notes',value:'Saved discussion',type:'textarea'},title={id:'mom3title',value:'Fixture minutes',type:'text'};
 const rows=(recommendations||[]).filter(rec=>rec&&rec._kind!=='mom_meta'&&rec._kind!=='__meta'&&!Object.hasOwn(rec,'__meta')).map(rec=>{
  const fields={'.mom3rec-desc':{className:'mom3rec-desc',value:rec.desc||'',type:'text'},'.mom3rec-resp':{className:'mom3rec-resp',value:rec.resp||'',type:'text'},'.mom3rec-date':{className:'mom3rec-date',value:rec.date||'',type:'date'},'.mom3rec-status':{className:'mom3rec-status',value:rec.status||'open',type:'hidden'},'.meeting-map-state':{textContent:'Loading…',dataset:{}},'.meeting-action-issue':{textContent:''},'.meeting-manage-action':{disabled:true}};
  const row={dataset:{},fields,isConnected:true,querySelector:selector=>fields[selector]||null};
  fields['.meeting-manage-action'].closest=selector=>selector==='.meeting-manage-action'?fields['.meeting-manage-action']:selector==='[data-meeting-action-row]'?row:null;return row;
 });
 const body={querySelectorAll:()=>rows};
 const controls=()=>[title,narrative,...rows.flatMap(row=>Object.values(row.fields).filter(field=>'value' in field))];
 form.querySelectorAll=selector=>selector==='[data-meeting-action-row]'?rows:selector==='input,select,textarea'?controls():[];
 modal.querySelectorAll=selector=>selector==='[data-meeting-action-row]'?rows:[];
 const minutes={id:'minutes-a',company_id:'company-a',title:'Fixture minutes',status:'completed',recommendations:clone(recommendations||[])};
 const actions=clone(initialActions||[]);
 const c={Date,Intl,Map,Set,crypto:require('node:crypto').webcrypto,console,prof:{id:'user-a',role},ccid:()=>company,activeRole:()=>role,canAccessPage:()=>access,isMgr:()=>true,
  mtgEditingMomId:minutes.id,mtgSavingMom:false,mtgMinutesData:[],
  document:{visibilityState:'visible',addEventListener:(name,handler)=>events[name]=handler,getElementById:id=>({'mtg-mom3form':form,'mom3rec-body':body,mom3notes:narrative,mom3title:title}[id]||null),querySelector:selector=>selector==='#app .page.active'?{id:page}:selector==='#page-meetings.active'&&page==='page-meetings'?{id:page}:null},
  addEventListener:(name,handler)=>windowEvents[name]=handler,
  momGetAttendees:()=>'',momGetApologies:()=>'',mtgSplitRecommendationPayload:value=>({recs:(Array.isArray(value)?value:[]).filter(rec=>rec?._kind!=='mom_meta')}),
  toast:(message,ok)=>messages.push({message,ok}),
  api:async(url,request)=>{requests.push({url,request});if(request?.m)throw Error('The status UI must never write');if(options.request)return options.request(url,c,actions);return clone(actions);},
  showPage:async key=>{calls.push(['page',key]);if(options.navigation)return options.navigation(c);page='page-'+key;return {};},
  mapEdit:async(id,expected)=>calls.push(['map',id,clone(expected)])};
 c.window=c;vm.createContext(c);vm.runInContext(fs.readFileSync(path.join(base,'meeting-action-status.js'),'utf8')+'\n'+fs.readFileSync(path.join(base,'meeting-reliability.js'),'utf8'),c);
 rows.forEach((row,index)=>c.mtgSetActionRowIdentity(row,recommendations.filter(rec=>rec&&rec._kind!=='mom_meta'&&rec._kind!=='__meta'&&!Object.hasOwn(rec,'__meta'))[index]));
 const click=(host,row=rows[0])=>host.events.click({target:row.fields['.meeting-manage-action'],preventDefault(){}});
 return {c,rows,form,modal,minutes,actions,events,windowEvents,requests,calls,messages,narrative,title,open:()=>c.mtgStartActionEditor(minutes),attach:()=>c.mtgAttachActions(minutes,modal,'company-a','user-a'),manageEditor:row=>click(form,row),manageViewer:row=>click(modal,row),changeCompany:value=>company=value,changeRole:value=>role=value,changeUser:value=>c.prof.id=value,changeAccess:value=>access=value,changePage:value=>page=value,focus:()=>windowEvents.focus?.({type:'focus'}),restore:()=>{page='page-meetings';events['auris:navigation-restored']?.({type:'auris:navigation-restored',detail:{module:'meetings'}});}};
}
function action(id='action-a',extra={}){return {id,company_id:'company-a',source_module:'meeting',source_type:'meeting',source_id:'minutes-a',meeting_recommendation_key:'key-a',action_ref:'MAP-'+id,description:'Recorded follow-up',responsible:'Owner',assigned_to_name:'Owner',target_date:'2026-12-01',status:'open',...extra};}
const flush=()=>new Promise(resolve=>setImmediate(resolve));
module.exports={harness,action,flush};
