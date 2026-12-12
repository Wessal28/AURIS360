const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

const copy=value=>JSON.parse(JSON.stringify(value));
const inspectionId='f2400000-0000-4000-8000-000000000001';
const decode=value=>String(value).replace(/&quot;/g,'"').replace(/&#39;|&#x27;/g,"'").replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&');

// Parse the actual dialog markup, so assertions exercise the same controls and
// event handlers used in the app without depending on an installed browser.
class Element{
  constructor(tag,doc){this.tagName=tag.toUpperCase();this.doc=doc;this.children=[];this.listeners={};this.attributes={};this.dataset={};this.style={};this.disabled=false;this.hidden=false;this._value='';this._selectedOption=null;this._hasValue=false;this._text='';}
  appendChild(child){child.remove();this.children.push(child);child.parentElement=this;if(this.tagName==='SELECT'&&child.tagName==='OPTION'&&!this._selectedOption)this._selectedOption=child;return child;}
  append(...nodes){nodes.forEach(node=>this.appendChild(node));}
  prepend(node){node.remove();this.children.unshift(node);node.parentElement=this;}
  replaceChildren(...nodes){this.children.forEach(node=>node.parentElement=null);this.children=[];this._text='';this._selectedOption=null;this.append(...nodes);}
  before(node){if(!this.parentElement)return;node.remove();const parent=this.parentElement;parent.children.splice(parent.children.indexOf(this),0,node);node.parentElement=parent;}
  remove(){if(this.parentElement)this.parentElement.children=this.parentElement.children.filter(node=>node!==this);this.parentElement=null;}
  get options(){return this.tagName==='SELECT'?this.all().filter(node=>node.tagName==='OPTION'):undefined;}
  get selectedOptions(){return this.tagName==='SELECT'?this.options.filter(node=>node===this._selectedOption):undefined;}
  get value(){
    if(this.tagName==='SELECT')return this.options.find(node=>node===this._selectedOption)?.value||'';
    if(this.tagName==='OPTION'&&!this._hasValue)return this.textContent;
    return this._value;
  }
  set value(value){
    if(this.tagName==='SELECT'){this._selectedOption=this.options.find(node=>node.value===String(value))||null;return;}
    this._value=String(value??'');this._hasValue=true;
  }
  get isConnected(){return this===this.doc.body||!!this.parentElement?.isConnected;}
  all(){return this.children.flatMap(node=>[node,...node.all()]);}
  set textContent(value){this.replaceChildren();this._text=String(value??'');}
  get textContent(){return this._text+this.children.map(node=>node.textContent).join('');}
  set innerHTML(value){
    this.replaceChildren();this._html=String(value);const stack=[this];
    for(const token of this._html.match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g)||[]){
      if(token.startsWith('<!--'))continue;
      if(token.startsWith('</')){stack.pop();continue;}
      if(!token.startsWith('<')){stack.at(-1)._text+=decode(token);continue;}
      const tag=/^<([\w-]+)/.exec(token)?.[1];if(!tag)continue;
      const node=this.doc.createElement(tag);
      for(const match of token.slice(tag.length+1,-1).matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g))node.setAttribute(match[1],decode(match[2]??match[3]??match[4]??''));
      stack.at(-1).appendChild(node);
      if(!/^(input|br|hr|img|meta|link)$/i.test(tag)&&!token.endsWith('/>'))stack.push(node);
    }
  }
  get innerHTML(){return this._html||'';}
  setAttribute(name,value){
    this.attributes[name]=String(value);
    if(name==='id')this.id=String(value);
    if(name==='class')this.className=String(value);
    if(name==='value')this.value=String(value);
    if(name==='disabled')this.disabled=true;
    if(name==='hidden')this.hidden=true;
    if(name.startsWith('data-'))this.dataset[name.slice(5).replace(/-([a-z])/g,(_m,c)=>c.toUpperCase())]=String(value);
  }
  getAttribute(name){return this.attributes[name]??null;}
  removeAttribute(name){delete this.attributes[name];if(name==='disabled')this.disabled=false;}
  matches(selector){
    const attribute=/\[([^=\]]+)(?:="([^"]*)")?\]/.exec(selector);
    if(attribute&&(this.getAttribute(attribute[1])===null||(attribute[2]!==undefined&&this.getAttribute(attribute[1])!==attribute[2])))return false;
    const plain=selector.replace(/\[[^\]]+\]/g,'');
    if(plain.startsWith('#'))return this.id===plain.slice(1);
    if(plain.startsWith('.'))return String(this.className||'').split(/\s+/).includes(plain.slice(1));
    return !plain||this.tagName===plain.toUpperCase();
  }
  querySelectorAll(selector){const choices=selector.split(',').map(value=>value.trim());return this.all().filter(node=>choices.some(choice=>node.matches(choice)));}
  querySelector(selector){return this.querySelectorAll(selector)[0]||null;}
  addEventListener(name,callback){(this.listeners[name]??=[]).push(callback);}
  async trigger(name,event={}){for(const callback of [...(this.listeners[name]||[])])await callback({target:this,preventDefault(){},stopPropagation(){},...event});}
  focus(){this.doc.activeElement=this;}
}

function savedInspection(overrides={}){
  return {id:inspectionId,company_id:'company-a',tool_id:'vehicle-a',inspection_type:'periodic',inspection_date:'2026-10-18',inspected_by_name:'Saved Inspector',overall_result:'pass',checklist_results:[{item:'Saved first check',result:'ok',note:''},{item:'Saved optional check',result:'na',note:'Not fitted on this vehicle'}],defects_found:'Saved defect details',actions_taken:'Saved actions',next_inspection_date:'2026-11-17',notes:'Fleet monthly check',signed_off:false,created_by:'original-author',created_at:'2026-10-18T09:00:00.000Z',...overrides};
}


const simpleMatches=Element.prototype.matches;
Element.prototype.matches=function(selector){
  return selector.split(',').some(part=>{const chain=part.trim().split(/\s+(?![^[]*\])/);let node=this;if(!simpleMatches.call(node,chain.pop()))return false;while(chain.length){const next=chain.pop();node=node.parentElement;while(node&&!simpleMatches.call(node,next))node=node.parentElement;if(!node)return false;}return true;});
};
Element.prototype.closest=function(selector){let node=this;while(node){if(node.matches(selector))return node;node=node.parentElement;}return null;};
Element.prototype.contains=function(node){return node===this||this.all().includes(node);};
Element.prototype.getClientRects=function(){return this.isConnected&&!this.hidden&&this.style.display!=='none'?[{width:300,height:30}]:[];};
Element.prototype.scrollIntoView=function(){this.scrolled=true;};Element.prototype.scrollTo=function(x,y){this.scrollLeft=x;this.scrollTop=y;};
Element.prototype.removeEventListener=function(name,callback){this.listeners[name]=(this.listeners[name]||[]).filter(fn=>fn!==callback);};
Element.prototype.hasAttribute=function(name){return Object.hasOwn(this.attributes,name);};
Element.prototype.dispatchEvent=function(event){this.trigger(event.type,event);return true;};
Element.prototype.trigger=async function(name,event={}){const e={target:this,currentTarget:this,type:name,preventDefault(){},stopPropagation(){},...event};for(const callback of [...(this.listeners[name]||[])])await callback(e);if(this['on'+name])await this['on'+name](e);};
Object.defineProperty(Element.prototype,'classList',{get(){const node=this;return {contains:k=>String(node.className||'').split(/\s+/).includes(k),add:k=>change(k,true),remove:k=>change(k,false),toggle:(k,on)=>change(k,on??!String(node.className||'').split(/\s+/).includes(k))};function change(k,on){const old=node.className||'',values=new Set(old.split(/\s+/).filter(Boolean));if(on)values.add(k);else values.delete(k);node.className=Array.from(values).join(' ');node.attributes.class=node.className;if(old!==node.className)for(const observer of node.doc.observers||[])if(observer.target===node)observer.records.push({type:'attributes',attributeName:'class',oldValue:old,target:node});return on;}}});
function runtime(options={}){
  const state={companyId:'company-a',userId:'user-a',role:'manager',name:'Fictional Inspector',blocked:new Set()};
  const requests=[],peopleRequests=[],messages=[],events=[],frames=[],stores=new Map();
  const initialRecord=copy(options.record||savedInspection()),vehicle={id:'vehicle-a',company_id:'company-a',is_vehicle:true,category:'vehicle',registration_number:'FLEET-001',name:'Fictional vehicle',status:'active',...options.vehicle};
  const doc={observers:[],createElement:tag=>new Element(tag,doc),getElementById:id=>doc.body.all().find(node=>node.id===id)||null,addEventListener(){},removeEventListener(){}};
  doc.body=new Element('body',doc);doc.querySelector=s=>doc.body.querySelector(s);doc.querySelectorAll=s=>doc.body.querySelectorAll(s);
  doc.body.innerHTML='<div id="app"><main class="main"><section id="page-fleet" class="page active"><select id="fleet-section-select"><option value="vehicles">Vehicles</option><option value="inspections">Inspections</option><option value="fuel">Fuel</option></select><input id="fleet-search"><select id="fleet-status-filter"><option value=""></option><option value="active">Active</option></select><select id="fleet-check-filter"><option value=""></option><option value="attention">Attention</option><option value="restricted">Restricted</option></select><input id="fleet-fuel-month" value="2026-11"><div id="fleet-list"></div><div id="fleet-inspection-register"><div id="fleet-inspection-list"></div></div><div id="fleet-fuel-register"><div id="fleet-fuel-list"></div></div><div id="fleet-source-status"></div><div id="fleet-m3total"></div><div id="fleet-m3active"></div><div id="fleet-m3overdue"></div><div id="fleet-m3fuel"></div><div id="fleet-m3co2"></div><div id="fleet-m3scope"></div><div id="fleet-m3active-note"></div><div id="fleet-m3overdue-note"></div><div id="fleet-m3fuel-note"></div><div id="fleet-m3co2-note"></div></section><section id="page-esg" class="page"></section></main></div>';
  const profile={status:'active'};for(const [field,key] of Object.entries({id:'userId',company_id:'companyId',role:'role',full_name:'name'}))Object.defineProperty(profile,field,{get:()=>state[key]});
  const allowed=(_profile,module,action)=>!state.blocked.has(module+'.'+action);
  const c={Date,Intl,Map,Set,URL,URLSearchParams,console,document:doc,navigator:{onLine:true},location:{href:'https://example.test',search:''},
    fleetVehicles:[vehicle],fleetInspections:[copy(initialRecord)],fleetFuel:[],fleetServices:[],fleetIncidents:[],fleetDefects:[],fleetAudits:[],fleetCurrentSection:'vehicles',fleetLoadGeneration:0,
    fleetSourceState:Object.fromEntries(['vehicles','inspections','fuel','services','events','defects','audits'].map(k=>[k,{loaded:true}])),
    TOOL_INSPECTION_CHECKLISTS:{vehicle:['Tyres and wheels','Brakes and steering']},
    ccid:()=>state.companyId,prof:profile,co:{name:'Fictional company'},rolePreview:null,escH:value=>String(value??''),cf:()=>'&company_id=eq.'+state.companyId,
    toast:(message,ok)=>messages.push([String(message),ok]),toastActionError:(_action,_module,error)=>messages.push([String(error.message),false]),setupFriendlyMessage:(label,message)=>label+': '+message,
    AurisUserAccess:{allowed,sectionAllowed:(_p,module,section)=>!state.blocked.has(module+'.'+section+'.view'),tables:{}},
    AurisPlatformServices:{ready:()=>true,auth:{isAuthenticated:()=>true,current:()=>({profile,company:{id:state.companyId},role:state.role})},rbac:{requireAccess:module=>{if(!allowed(profile,module,'view'))throw Error('Module access denied');}}},
    AurisViewEngine:{mount:(host,rows,config)=>{events.push({type:'mount',rows:copy(rows)});return {host,rows,config};}},
    appConfirmAction:async args=>options.confirm?await options.confirm(args):true,
    requestAnimationFrame:fn=>{frames.push(fn);return frames.length;},cancelAnimationFrame(){},
    Event:class{constructor(type,init){this.type=type;Object.assign(this,init);}},deepLinkRecordUrl:args=>'https://example.test/?module='+args.module+'&record='+args.id,
    canAccessPage:module=>allowed(profile,module,'view'),assetPrintSaved:()=>{},AurisFleetPrint:{inspection:async()=>{},vehicle:async()=>{}}
  };
  c.MutationObserver=class{constructor(callback){this.callback=callback;this.records=[];doc.observers.push(this);}observe(target){this.target=target;}takeRecords(){return this.records.splice(0);}disconnect(){this.target=null;this.records=[];}};
  let payload;
  async function defaultApi(path,request={}){
    const table=path.match(/^\/([^?]+)/)?.[1],query=new URL(path,'https://example.test').searchParams;
    if(request.m&&request.m!=='GET'){
      if(path==='/rpc/record_fleet_monthly_check'||path==='/rpc/update_fleet_monthly_check'){payload=copy(request.b);const callback=path.includes('update_')?(options.updateRpc||options.rpc):options.rpc;return callback?await callback(payload):inspectionId;}
      const row={...(table==='tools_register'?vehicle:(c.fleetServices.find(row=>String(row.id)===query.get('id')?.replace(/^eq\./,''))||{})),...copy(request.b),id:query.get('id')?.replace(/^eq\./,'')||'f2400000-0000-4000-8000-000000000002'};
      stores.set(table+'|'+row.id,row);return [copy(row)];
    }
    if(table==='people')return typeof options.people==='function'?await options.people():copy(options.people||[]);
    if(table==='tool_inspections'){
      if(query.get('id')&&payload){const row={id:inspectionId,company_id:payload.p_company_id,tool_id:payload.p_vehicle_id||initialRecord.tool_id,inspection_date:payload.p_inspection_date,inspection_type:'periodic',inspected_by_name:payload.p_inspector_name,overall_result:payload.p_checklist.some(item=>item.result==='fail')?'fail':'pass',checklist_results:copy(payload.p_checklist),defects_found:payload.p_defects,actions_taken:payload.p_actions};return options.read?await options.read(row):[row];}
      var selected=query.get('id')?c.fleetInspections.find(row=>String(row.id)===query.get('id').replace(/^eq\./,''))||initialRecord:initialRecord;return options.loadRecord&&query.get('id')?await options.loadRecord(copy(selected)):[copy(selected)];
    }
    const id=query.get('id')?.replace(/^eq\./,'');if(id&&stores.has(table+'|'+id))return [copy(stores.get(table+'|'+id))];
    if(table==='tools_register')return [copy(vehicle)];
    return [];
  }
  c.api=async(path,request={})=>{const entry={path,request:copy(request)};if(path.startsWith('/people?'))peopleRequests.push(entry);else requests.push(entry);return options.api?await options.api(path,request,defaultApi):defaultApi(path,request);};
  c.apiAllRows=async path=>c.api(path);c.window=c;vm.createContext(c);
  const source=fs.readFileSync('auris-core.js','utf8'),roleStart=source.indexOf('const RL='),roleEnd=source.indexOf('function canAdministerControlledRecord(',roleStart);vm.runInContext(source.slice(roleStart,roleEnd),c);
  vm.runInContext(fs.readFileSync('auris-fleet-list-workspace.js','utf8'),c);
  vm.runInContext(fs.readFileSync('auris-fleet-records.js','utf8'),c);
  const start=source.indexOf('function fleetUI(){'),end=source.indexOf('\n//',source.indexOf('function fleetOpenVehicleForm(',start)+40);assert.ok(start>0&&end>start);vm.runInContext(source.slice(start,end),c);
  c.realLoadFleet=c.loadFleet;if(!options.realLoad)c.loadFleet=async()=>{events.push({type:'refresh',modalOpen:!!doc.getElementById('fleet-check-modal')});if(options.refresh)await options.refresh();return true;};
  c.showPage=(key)=>{doc.querySelectorAll('.page').forEach(node=>node.classList.remove('active'));doc.getElementById('page-'+key)?.classList.add('active');c.showPage.activeRequest={key};return options.navigation?options.navigation(key):Promise.resolve({ok:true});};
  c.esgFuelNew=async opts=>options.esg?options.esg(opts):true;
  const modal=()=>doc.getElementById('fleet-check-modal'),save=()=>modal()?.querySelector('.fleet-check-save');
  const fill=()=>{const form=modal(),checks=form.querySelectorAll('.fleet-check-item'),notes=form.querySelectorAll('.fleet-check-note');checks[0].value='fail';notes[0].value='Tyre is damaged';checks[1].value='na';notes[1].value='Vehicle is immobilised';form.querySelector('#fleet-check-date').value='2026-11-23';form.querySelector('#fleet-check-defects').value='Retain this defect';form.querySelector('#fleet-check-actions').value='Repair before release';};
  const entries=()=>modal().querySelectorAll('input,select,textarea').map(node=>({id:node.id||null,label:node.dataset.label||null,value:node.value}));
  return {c,state,requests,peopleRequests,messages,events,doc,vehicle,initialRecord,modal,save,fill,entries,open:()=>c.fleetMonthlyCheck(vehicle.id),openSaved:(row=initialRecord)=>c.fleetMonthlyCheck(vehicle.id,copy(row)),edit:()=>c.fleetEditInspection(inspectionId),view:()=>c.fleetOpenInspectionRecord(inspectionId),flushFrames:()=>{for(let i=0;frames.length&&i<50;i++)frames.shift()();},dispose:()=>{doc.observers.forEach(o=>o.disconnect());frames.length=0;doc.body.replaceChildren();}};
}
module.exports={runtime,Element,savedInspection,inspectionId,copy};
