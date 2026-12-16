const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const read=f=>fs.readFileSync(f,'utf8');
const groups={operational:['events','observation','inspection','permit','workschedule','risk','moc'],specialist:['contractor','atex','fire','emergency','ppe','noise','esg','ohealth'],governance:['people','documents','sop','swms','users','admin','approvals','audit','master-data','integrations','settings'],platform:['dashboard','executive','ai-insights','work','investigation','engagement','sitemap']};
function registry(){const c={};c.globalThis=c;vm.runInNewContext(read('auris-module-registry.js'),c);return c.AurisModuleRegistry;}
function runtime(){const c={console,Promise,Error,queueMicrotask},scripts=[],pending=[],pages={},unready=new Set();c.globalThis=c;c.AurisPlatformServices=Object.fromEntries(['auth','api','rbac','audit','notifications'].map(name=>[name,{isReady:()=>!unready.has(name)}]));c.document={createElement:()=>({dataset:{}}),head:{appendChild(s){scripts.push(s);pending.push(s);}},getElementById:id=>pages[id]||(pages[id]={dataset:{}}),querySelector:()=>null};vm.createContext(c);vm.runInContext(read('auris-module-registry.js'),c);vm.runInContext(read('auris-module-extraction.js'),c);return {c,scripts,pending,pages,unready,prepare:key=>c.AurisModuleExtraction.prepare(key,{services:c.AurisPlatformServices}),next(ok=true){const s=pending.shift();assert.ok(s,'A script is awaiting completion');if(ok)s.onload();else s.onerror();return s;}};}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
async function finish(h,p){for(let i=0;i<12;i++){await tick();while(h.pending.length)h.next();}return p;}
test('all registry modules including hidden aliases have frozen authenticated extraction contracts',()=>{const r=registry();assert.equal(r.list().length,41);for(const m of r.list()){assert.ok(m.extraction,m.key);for(const service of ['auth','api','rbac'])assert.ok(m.extraction.services.includes(service),m.key+' '+service);assert.equal(Object.isFrozen(m.extraction.assets),true,m.key);}for(const key of ['investigation','engagement']){assert.equal(r.get(key).hidden,true);assert.equal(r.get(key).extraction.group,'platform');}});
test('each report group loads preview then engine then its owning catalogue after existing upgrades',()=>{const r=registry();for(const [group,keys]of Object.entries(groups))for(const key of keys){const assets=Array.from(r.get(key).extraction.assets),suffix=['module-report-preview.js','module-print-catalogue.js',group+'-print-catalogue.js'];const start=assets.indexOf(suffix[0]);assert.deepEqual(assets.slice(start,start+3),suffix,key);if(key==='inspection')assert.equal(assets[start+3],'inspection-print-reports.js');assert.equal(new Set(assets).size,assets.length,key);}assert.deepEqual(Array.from(r.get('contractor').extraction.assets).slice(0,2),['contractor-assessment-workspace.js','contractor-management-upgrade.js']);assert.equal(r.get('sop').extraction.assets[0],'sop-video-upgrade.js');assert.equal(r.get('swms').extraction.assets[0],'swms-upgrade.js');});
test('modern print modules retain their specialised formats and Training prepares its report API',()=>{const r=registry(),expected={actions:['module-report-preview.js','action-print-reports.js'],chemical:['chemical-review-status.js','auris-chemical-product-save.js','chemical-control-upgrade.js','module-report-preview.js','chemical-print-reports.js'],tools:['tools-equipment-upgrade.js','module-report-preview.js','tools-print-reports.js','equipment-inspection-picker.js'],fleet:['module-report-preview.js','fleet-print-reports.js'],training:['training-matrix.js','learning-competency-upgrade.js','training-review-assurance.js','training-review-workspace.js','elearning-course-path.js','training-print-reports.js','auris-people-multiselect.js'],legal:['legal-compliance-upgrade.js','auris-legal-assurance.js','module-report-preview.js','legal-assessment-viewer.js','auris-legal-review-workspace.js'],meetings:['meeting-occurrences.js','module-report-preview.js','meeting-agenda-focus.js'],kpi:['kpi-pdf-import.js']};for(const [key,assets]of Object.entries(expected))assert.deepEqual(Array.from(r.get(key).extraction.assets),assets,key);assert.match(read('kpi-module-upgrade.js'),/script\.src='\/kpi-print-reports\.js\?v=20261020-1'/);});
test('existing group names, notification prerequisites and upgrades remain intact',()=>{const r=registry();for(const [key,group]of Object.entries({contractor:'people',emergency:'emergency',fire:'emergency',esg:'governance',ohealth:'assets-health',people:'people',sop:'governance',swms:'governance',inspection:'assurance'}))assert.equal(r.get(key).extraction.group,group,key);for(const key of ['training','contractor','emergency','legal','ohealth'])assert.ok(r.get(key).extraction.services.includes('notifications'),key);});
test('catalogue assets remain lazy and are not requested merely by registering all modules',()=>{const h=runtime();assert.equal(h.scripts.length,0);const html=read('index.html');for(const name of ['module-report-preview.js','module-print-catalogue.js',...Object.keys(groups).map(k=>k+'-print-catalogue.js')])assert.doesNotMatch(html,new RegExp('<script[^>]+src=["\'][^"\']*'+name.replaceAll('.','\\.')+'(?:\\?|["\'])'),name);});
test('runtime waits for each prerequisite before requesting the catalogue and uses new print cache tags',async()=>{
  const h=runtime(),expected=['contractor-assessment-workspace.js','contractor-management-upgrade.js','module-report-preview.js','module-print-catalogue.js','specialist-print-catalogue.js'];
  let ready=false;
  const p=h.prepare('contractor').then(()=>{ready=true;});
  for(const [index,name]of expected.entries()){
    await tick();assert.equal(h.scripts.length,index+1);assert.equal(h.pending.length,1);assert.equal(h.pending[0].dataset.aurisModuleAsset,name);assert.equal(ready,false);
    await tick();assert.equal(h.scripts.length,index+1,'Wait for '+name+' before requesting its dependant');
    h.next();
  }
  await p;
  for(const script of h.scripts){assert.equal(script.async,false);assert.match(script.src,/developer-review-20261210-1/);}
  for(const script of h.scripts.slice(2))assert.match(script.src,/remaining-module-print-20261022-1/);
  assert.equal(ready,true);assert.equal(h.pages['page-contractor'].dataset.aurisExtracted,'true');assert.equal(h.pages['page-contractor'].dataset.aurisExtractionGroup,'people');
  await h.prepare('contractor');assert.equal(h.scripts.length,expected.length,'Reopening the module reuses every successful prerequisite');
});
test('review helpers remain lazy and complete before their module loaders run',async()=>{
  const expected={audit:{first:'audit-trail-workspace.js'},ohealth:{first:'auris-ohealth-assessment.js'},moc:{last:'moc-form-workspace.js'},inspection:{last:'review-operational-forms.js'},permit:{last:'review-operational-forms.js'},tools:{last:'equipment-inspection-picker.js'}};
  const html=read('index.html'),r=registry();
  for(const [key,placement]of Object.entries(expected)){
    const h=runtime(),manifest=r.get(key),assets=Array.from(manifest.extraction.assets);
    if(placement.first)assert.equal(assets[0],placement.first,key);
    if(placement.last)assert.equal(assets.at(-1),placement.last,key);
    for(const name of Object.values(placement))assert.doesNotMatch(html,new RegExp('<script[^>]+src=["\'][^"\']*'+name.replaceAll('.','\\.')+'(?:\\?|["\'])'),name+' must load with its owning module');
    let loads=0;
    h.c[manifest.loader]=()=>{loads++;};
    vm.runInContext(read('auris-module-runtime.js'),h.c);
    const activation=h.c.AurisModuleRuntime.activate(key);
    assert.equal(h.scripts.length,0,'Registering '+key+' does not fetch assets synchronously');
    for(const [index,name]of assets.entries()){
      await tick();assert.equal(loads,0,'The '+key+' loader must wait for '+name);assert.equal(h.pending.length,1);assert.equal(h.pending[0].dataset.aurisModuleAsset,name);assert.equal(h.scripts.length,index+1);
      await tick();assert.equal(h.scripts.length,index+1);h.next();
    }
    await activation;assert.equal(loads,1);assert.equal(h.pages['page-'+key].dataset.aurisExtracted,'true');
  }
});
test('shared preview and engine are loaded once across concurrent modules and owning catalogues are reused',async()=>{const h=runtime(),a=h.prepare('atex'),b=h.prepare('fire'),c=h.prepare('people');await finish(h,Promise.all([a,b,c]));for(const name of ['module-report-preview.js','module-print-catalogue.js','specialist-print-catalogue.js','governance-print-catalogue.js'])assert.equal(h.scripts.filter(s=>s.dataset.aurisModuleAsset===name).length,1,name);assert.equal(h.scripts.length,4);await h.prepare('emergency');assert.equal(h.scripts.length,4);});
test('service readiness fails before any optional script fetch and does not disable other modules',async()=>{const h=runtime();h.unready.add('auth');await assert.rejects(h.prepare('dashboard'),/Required platform services.*HSE Control Centre/);assert.equal(h.scripts.length,0);h.unready.delete('auth');await finish(h,h.prepare('dashboard'));assert.equal(h.scripts.length,3);h.unready.add('notifications');await assert.rejects(h.prepare('emergency'),/Required platform services.*Emergency Management/);assert.equal(h.scripts.length,3);});
test('failed catalogue requests retry without re-running successfully loaded shared assets',async()=>{const h=runtime(),p=h.prepare('atex');await tick();h.next();await tick();h.next();await tick();const error=assert.rejects(p,/Module asset failed to load: specialist-print-catalogue.js/);h.next(false);await error;assert.equal(h.c.AurisModuleExtraction.status('atex').assets[2].loaded,false);const retry=h.prepare('atex');await tick();assert.equal(h.pending.length,1);assert.equal(h.pending[0].dataset.aurisModuleAsset,'specialist-print-catalogue.js');h.next();await retry;assert.equal(h.scripts.filter(s=>s.dataset.aurisModuleAsset==='module-print-catalogue.js').length,1);});
test('a first Training visit prepares the actual print API before the shared header can dispatch it',async()=>{const h=runtime();h.c.window=h.c;const p=h.prepare('training');for(let i=0;i<h.c.AurisModuleRegistry.get('training').extraction.assets.length;i++){await tick();while(h.pending.length){const script=h.pending[0];if(script.dataset.aurisModuleAsset==='training-print-reports.js')vm.runInContext(read('training-print-reports.js'),h.c,{filename:'training-print-reports.js'});h.next();}}await p;assert.equal(typeof h.c.AurisTrainingPrint.open,'function');assert.equal(h.scripts.filter(s=>s.dataset.aurisModuleAsset==='training-print-reports.js').length,1);});
test('Chemical helpers stay lazy and the first prepare executes their actual APIs before the upgrade only once',async()=>{
  const h=runtime(),c=h.c,expected=['chemical-review-status.js','auris-chemical-product-save.js','chemical-control-upgrade.js','module-report-preview.js','chemical-print-reports.js'],executed=[],messages=[];
  c.window=c;const baseLoad=()=>assert.fail('Preparing assets must not load company data');c.loadChemical=baseLoad;
  c.chemAssertEditor=()=>{throw Error('Reopen the intended chemical editor');};c.toast=message=>messages.push(message);
  assert.equal(c.AurisChemicalStatus,undefined);assert.equal(c.chemSave,undefined);assert.equal(h.scripts.length,0);
  let ready=false;const first=h.prepare('chemical').then(()=>{ready=true;}),concurrent=h.prepare('chemical');let statusApi,saveApi;
  for(const [index,name]of expected.entries()){
    await tick();assert.equal(h.scripts.length,index+1);assert.equal(h.pending.length,1);assert.equal(h.pending[0].dataset.aurisModuleAsset,name);assert.equal(ready,false);
    if(name!=='module-report-preview.js')assert.match(h.pending[0].src,/chemical-review-20261212-1/,name+' uses the current Chemical cache tag');
    await tick();assert.equal(h.scripts.length,index+1,'A dependant must wait for '+name+' to execute');
    if(name==='chemical-control-upgrade.js'){
      assert.equal(typeof c.AurisChemicalStatus.evidence,'function');assert.equal(typeof c.chemSave,'function');
      statusApi=c.AurisChemicalStatus;saveApi=c.chemSave;
      assert.equal(c.AurisChemicalStatus.evidence({id:'chemical',company_id:'company'},[],{companyId:'company',loaded:false}).validation,'Unavailable');
      await c.chemSave();assert.deepEqual(messages,['Reopen the intended chemical editor'],'The actual product save retains its editor guard before the upgrade runs');
      assert.equal(c.loadChemical,baseLoad);
    }
    vm.runInContext(read(name),c,{filename:name});executed.push(name);h.next();
  }
  await Promise.all([first,concurrent]);assert.deepEqual(executed,expected);assert.equal(ready,true);
  assert.notEqual(c.loadChemical,baseLoad,'The actual upgrade installs only after both helpers are ready');
  assert.equal(typeof c.ccuSaveSdsVersion,'function');assert.equal(typeof c.AurisChemicalPrint.open,'function');assert.equal(h.pages['page-chemical'].dataset.aurisExtracted,'true');
  c.chemPendingFollowups['retained-after-first-prepare']={saved:true};
  await h.prepare('chemical');assert.equal(h.scripts.length,expected.length,'Concurrent and later prepares reuse successful assets');
  assert.equal(c.AurisChemicalStatus,statusApi);assert.equal(c.chemSave,saveApi);assert.equal(c.chemPendingFollowups['retained-after-first-prepare'].saved,true,'Reopening must not reset product-save state by executing its helper again');
  for(const name of expected)assert.equal(h.scripts.filter(script=>script.dataset.aurisModuleAsset===name).length,1,name);
  for(const name of expected.slice(0,2))assert.equal(new RegExp('<script[^>]+src=["\'][^"\']*'+name.replaceAll('.','\\.')+'(?:\\?|["\'])').test(read('index.html')),false,name+' must execute with its owning module');
});
