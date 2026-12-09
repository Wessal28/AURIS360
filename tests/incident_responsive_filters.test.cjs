const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('incident-management-upgrade.js','utf8');
// Reuse the small DOM model; execute the actual enhancer against the original controls.
const model=fs.readFileSync('tests/header_report_integration.test.cjs','utf8').split('class Node{')[1].split('\nfunction runtime(){')[0];
function runtime(){
 const Node=vm.runInNewContext('class Node{'+model+';Node',{assert});
 Node.prototype.contains=function(node){for(let current=node;current;current=current.parentElement)if(current===this)return true;return false;};
 const document=new Node('document');document.createElement=t=>new Node(t);document.getElementById=id=>document.querySelector('#'+id);
 document.innerHTML='<div id="ims-view-register"><div class="ims-dash-toolbar"><select id="ev-filter-site"><option value="">All Sites</option><option value="north">North</option></select><select id="ev-filter-department"><option value="">All Business Units</option><option value="ops">Operations</option></select><select id="ev-filter-type"><option value="">All types</option><option value="vehicle">Vehicle</option></select><select id="ev-filter-range"><option value="all">All dates</option><option value="month">This month</option></select><input id="ev-search"><select id="ev-filter-severity"><option value="">All severities</option><option value="high">High</option></select><select id="ev-filter-status"><option value="">All statuses</option><option value="open">Open</option></select><button>New Incident</button></div></div>';
 const calls=[],observers=[],c={document,imsLoadRegister:()=>calls.push('reload'),MutationObserver:class{constructor(fn){observers.push(fn);}observe(){}}};vm.createContext(c);
 vm.runInContext(source.slice(source.indexOf('function enhanceRegisterFilters(){'),source.indexOf('function ensureShell(){')),c);
 return {document,c,calls,observers};
}
test('responsive filters retain original controls, handlers and values across disclosure changes',()=>{
 const h=runtime(),site=h.document.getElementById('ev-filter-site'),search=h.document.getElementById('ev-search');let updates=0;site.addEventListener('change',()=>updates++);site.value='north';search.value='Long fictional incident label';
 h.c.enhanceRegisterFilters();const toolbar=h.document.querySelector('.ims-dash-toolbar'),more=toolbar.querySelector('details');
 for(let i=0;i<10;i++){more.open=!!(i%2);h.c.enhanceRegisterFilters();assert.equal(h.document.getElementById('ev-filter-site'),site);assert.equal(site.value,'north');assert.equal(search.value,'Long fictional incident label');}
 assert.equal(toolbar.querySelectorAll('details').length,1);assert.match(toolbar.textContent,/Site: North/);assert.match(more.querySelector('summary').textContent,/1 active/);
 site.dispatchEvent({type:'change'});assert.equal(updates,1);
 for(const control of toolbar.querySelectorAll('input,select'))assert.ok(toolbar.querySelectorAll('label').some(label=>label.htmlFor===control.id));
});
test('reset clears every existing filter including hidden secondary controls and reloads once',()=>{
 const h=runtime();h.c.enhanceRegisterFilters();for(const id of ['ev-search','ev-filter-site','ev-filter-department','ev-filter-type','ev-filter-severity','ev-filter-status'])h.document.getElementById(id).value='selected';h.document.getElementById('ev-filter-range').value='month';
 const toolbar=h.document.querySelector('.ims-dash-toolbar');toolbar.querySelectorAll('button').find(b=>b.textContent==='Reset filters').click();
 assert.deepEqual(h.calls,['reload']);for(const input of toolbar.querySelectorAll('input,select'))assert.equal(input.value,input.id==='ev-filter-range'?'all':'');assert.match(toolbar.textContent,/No filters applied/);
});
test('company-driven option rebuilds refresh the active summary without changing other filters',()=>{
 const h=runtime(),site=h.document.getElementById('ev-filter-site');site.value='north';h.c.enhanceRegisterFilters();const toolbar=h.document.querySelector('.ims-dash-toolbar');assert.match(toolbar.textContent,/Site: North/);
 site.innerHTML='<option value="">All Sites</option>';site.value='';h.document.getElementById('ev-search').value='Retained query';h.observers.forEach(fn=>fn());
 assert.doesNotMatch(toolbar.textContent,/Site: North/);assert.match(toolbar.textContent,/Search incidents: Retained query/);assert.equal(h.document.getElementById('ev-search').value,'Retained query');assert.deepEqual(h.calls,[]);
});
