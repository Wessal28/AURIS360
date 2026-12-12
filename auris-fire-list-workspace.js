(function(root){
'use strict';

var types={fire_certificate:'Fire Certificate',fire_precaution:'Fire Precaution Certificate',occupation_permit:'Occupation Permit (Fire)',temporary:'Temporary Fire Certificate',other:'Other'};
var statuses={valid:'Valid',expiring_soon:'Expiring soon',expired:'Expired',suspended:'Suspended',pending_renewal:'Pending renewal',archived:'Archived',not_assessed:'Expiry not recorded'};
function session(){
  var services=root.AurisPlatformServices;
  if(!services||!services.ready(['auth','rbac'])||!services.auth.isAuthenticated())throw new Error('Sign in and select a company to view fire certificates.');
  services.rbac.requireAccess('fire');
  var identity=services.auth.current(),profile=identity.profile||{},company=identity.company&&identity.company.id||profile.company_id;
  if(!company||!profile.id)throw new Error('Sign in and select a company to view fire certificates.');
  return {companyId:String(company),userId:String(profile.id),role:String(identity.role||''),name:String(profile.full_name||profile.name||profile.email||'')};
}
function assertSession(expected){var current=session();if(current.companyId!==expected.companyId||current.userId!==expected.userId||current.role!==expected.role)throw new Error('Your account, company or access changed. Reload the fire certificate register.');return current;}
function filters(input){input=input||{};return {search:String(input.search||'').slice(0,300),type:String(input.type||'').slice(0,80),status:String(input.status||'').slice(0,80),attention:String(input.attention||'').slice(0,80)};}
function statusApi(){if(!root.AurisFireStatus)throw Error('Fire certificate status is unavailable. Reload Fire Certificates.');return root.AurisFireStatus;}
function dateState(value,now){return statusApi().dateState(value,now);}
function typeLabel(value){return types[String(value||'').toLowerCase()]||String(value||'Not recorded').replace(/_/g,' ');}
function statusLabel(value){return statuses[String(value||'').toLowerCase()]||String(value||'Not recorded').replace(/_/g,' ');}
function relatedCount(rows,id,companyId){return (Array.isArray(rows)?rows:[]).filter(function(row){return row&&String(row.certificate_id||'')===String(id)&&(!companyId||String(row.company_id||'')===String(companyId));}).length;}
function project(rows,current,options,now){
  options=options||{};now=now||new Date();var f=filters(options.filters),search=f.search.toLowerCase(),inspections=options.inspections||[],equipment=options.equipment||[];
  return (Array.isArray(rows)?rows:[]).filter(function(row){return row&&row.id&&current.companyId&&String(row.company_id||'')===current.companyId;}).map(function(row){
    var code=String(row.cert_type||'fire_certificate').toLowerCase(),stored=String(row.status||'valid').toLowerCase(),model=statusApi().describe(row,now),expiry=model.expiry,status=model.key,renewalPending=model.renewalPending,inspectionCount=relatedCount(inspections,row.id,current.companyId),equipmentCount=relatedCount(equipment,row.id,current.companyId),statusText=model.validity,attention=stored==='archived'?'—':expiry.expired?'Expired':stored==='suspended'?'Suspended':renewalPending?'Renewal pending':expiry.soon?'Expiring soon':expiry.missing?'Missing expiry':'—';
    var sources=options.sources||root.fireDataSources||{};if(sources.inspections&&sources.inspections.loaded!==true)inspectionCount=sources.inspections.denied?'Not accessible':'Unavailable';if(sources.equipment&&sources.equipment.loaded!==true)equipmentCount=sources.equipment.denied?'Not accessible':'Unavailable';
    var hay=[row.cert_number,row.premises_name,row.address,row.occupancy_type,row.issuing_authority,row.conditions,row.notes,code,typeLabel(code),status,statusText,attention].join(' ').toLowerCase();
    if(f.type&&code!==f.type.toLowerCase())return null;if(f.status&&status!==f.status.toLowerCase()&&!(f.status==='pending_renewal'&&renewalPending))return null;
    if(f.attention&&!(f.attention==='expired'&&expiry.expired||f.attention==='expiring_soon'&&expiry.soon||f.attention==='renewal_pending'&&renewalPending||f.attention==='missing_expiry'&&expiry.missing||f.attention==='suspended'&&status==='suspended'))return null;
    if(search&&!hay.includes(search))return null;
    return {id:String(row.id),company_id:String(row.company_id),source_table:'fire_certificates',reference:row.cert_number||('FIRE-'+String(row.id).slice(0,8).toUpperCase()),title:row.premises_name||'Unnamed premises',type:typeLabel(code),address:row.address||'',occupancy:row.occupancy_type||'Not recorded',authority:row.issuing_authority||'Not recorded',issue_date:dateState(row.issue_date,now).date,expiry_date:expiry.date,expiry:expiry.expired?'Expired':expiry.soon?'Due soon':expiry.missing?'Not scheduled':'Current',days_left:expiry.days,expiry_timing:model.timing,renewal:model.renewal,renewal_date:dateState(row.renewal_date,now).date,inspections:inspectionCount,equipment:equipmentCount,status:statusText,validity_display:model.display,attention:attention,updated_at:row.updated_at||row.created_at||''};
  }).filter(Boolean);
}
function definition(){return {rowKey:'id',views:['list','card','board','calendar','activity'],defaultView:'list',defaultSort:'expiry_date',titleField:'title',subtitleField:'reference',groupField:'status',dateField:'expiry_date',activityField:'updated_at',fields:[
  {key:'reference',label:'Certificate reference',required:true,groupable:false,action:'open'},{key:'title',label:'Premises / site',required:true,groupable:false,action:'open'},
  {key:'type',label:'Certificate type',hidden:true},{key:'address',label:'Address',hidden:true},{key:'occupancy',label:'Occupancy',hidden:true},{key:'authority',label:'Issuing authority',hidden:true},
  {key:'issue_date',label:'Issue date',type:'date',groupable:false,hidden:true},{key:'expiry_date',label:'Expiry date',type:'date',groupable:false},{key:'expiry_timing',label:'Expiry timing',groupable:false,hidden:true},
  {key:'validity_display',label:'Validity',groupable:false},{key:'renewal',label:'Renewal'},{key:'renewal_date',label:'Renewal submission date',type:'date',groupable:false,hidden:true},{key:'inspections',label:'Inspections',type:'number',groupable:false,hidden:true},{key:'equipment',label:'Fire equipment',type:'number',groupable:false,hidden:true},
  {key:'status',label:'Validity group',type:'badge',hidden:true,tones:{Valid:'success','Expiring soon':'warning',Expired:'danger',Suspended:'danger','Expiry not recorded':'warning',Archived:'neutral'}},{key:'attention',label:'Attention',type:'badge',groupable:false,hidden:true,tones:{Expired:'danger','Expiring soon':'warning','Renewal pending':'warning','Missing expiry':'warning',Suspended:'danger','—':'success'}},{key:'updated_at',label:'Updated',type:'datetime',groupable:false,hidden:true}
]};}
function mount(host,rows,options){
  options=options||{};var current=session();if(!root.AurisViewEngine)throw new Error('The shared fire certificate register is unavailable. Reload the application.');var projected=project(rows,current,options);root.AurisFireRecordUI?.syncWorkspace();
  return root.AurisViewEngine.mount(host,projected,{moduleKey:'fire-certificates',label:'Fire Certificate Register',toolbarStyle:'compact',definition:definition(),context:function(){return assertSession(current);},filters:filters(options.filters),actions:[{key:'open',label:'View certificate',icon:'ti-eye'},{key:'edit',label:'Edit certificate',icon:'ti-pencil',when:function(){return options.canEdit===true;}}],onApplyFilters:function(value){assertSession(current);if(typeof options.onApplyFilters==='function')options.onApplyFilters(filters(value));},onAction:async function(key,row,button){
    assertSession(current);var selected=projected.find(function(item){return item.id===row.id&&item.company_id===row.company_id&&item.source_table===row.source_table;});if(!selected)throw new Error('This certificate is outside the current register. Reload to retry.');if(root.navigator&&root.navigator.onLine===false)throw new Error('Reconnect before opening the fire certificate.');var callback=key==='open'?options.openRecord:key==='edit'&&options.canEdit===true?options.editRecord:null;if(typeof callback!=='function')throw new Error('This fire certificate action is unavailable. Reload the register.');root.AurisFireRecordUI?.remember(selected.id,current,button);await callback(selected.id,current);
  }});
}
root.AurisFireListWorkspace=Object.freeze({version:'1.0.0',session:session,assertSession:assertSession,mount:mount,project:project,definition:definition,filters:filters,dateState:dateState});
})(typeof window!=='undefined'?window:globalThis);
