const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('auris-people-multiselect.js','utf8');
const model=fs.readFileSync('tests/header_report_integration.test.cjs','utf8').split('class Node{')[1].split('\nfunction runtime(){')[0];
function runtime(id='pf-team'){
 const Node=vm.runInNewContext('class Node{'+model+';Node',{assert});
 Node.prototype.append=function(...nodes){nodes.forEach(n=>this.appendChild(n));};Node.prototype.after=function(node){this.parentElement.insertBefore(node,this.parentElement.children[this.parentElement.children.indexOf(this)+1]);};
 Object.defineProperties(Node.prototype,{type:{get(){return this.attrs.type||'';},set(value){this.attrs.type=value;}},firstElementChild:{get(){return this.children[0];}},lastElementChild:{get(){return this.children.at(-1);}},selectedOptions:{get(){return this.multiple?this.options.filter(o=>o.selected):this.options.filter(o=>o.value===this.value);}}});
 const doc=new Node('document'),body=new Node('body');doc.appendChild(body);doc.body=body;doc.readyState='loading';doc.createElement=tag=>new Node(tag);doc.getElementById=id=>body.querySelector('#'+id);Node.prototype.focus=function(){doc.activeElement=this;};
 const parent=body.appendChild(new Node()),select=parent.appendChild(new Node('select'));select.id=id;select.multiple=true;
 function option(name,value,chosen=false,disabled=false){const node=new Node('option');node.textContent=name;node.value=value;node.selected=chosen;node.disabled=disabled;select.appendChild(node);return node;}
 const a=option('Alex Example','person-a',true),b=option('Sam Example','person-b'),saved=option('Visitor (saved)','legacy visitor',true);
 const observers=[],c={document:doc,Map,Event:class{constructor(type,options){this.type=type;Object.assign(this,options);}},MutationObserver:class{constructor(fn){this.fn=fn;observers.push(this);}observe(target){this.target=target;}},getComputedStyle:node=>({display:node.style.display||'block'})};c.window=c;c.globalThis=c;vm.createContext(c);vm.runInContext(source,c);
 c.AurisPeopleMultiSelect.enhance(select);const host=parent.querySelector('.aps-widget'),search=host.querySelector('input[type="search"]');
 return {c,doc,body,parent,select,a,b,saved,host,search,option,Node,notify(){observers.filter(o=>o.target===select).forEach(o=>o.fn());},init(){doc.dispatchEvent({type:'DOMContentLoaded'});}};
}
test('checkbox selection preserves the same native select, values, handlers and saved/manual option',()=>{
 for(const id of ['pf-team','wsf-team','tp-participants','ps-team']){
  const h=runtime(id),events=[];h.select.addEventListener('input',()=>events.push('input'));h.select.addEventListener('change',()=>events.push('change'));
  const check=h.host.querySelectorAll('input[type="checkbox"]')[1];check.checked=true;check.dispatchEvent({type:'change'});
  assert.equal(h.doc.getElementById(id),h.select);assert.deepEqual(Array.from(h.select.selectedOptions,o=>o.value),['person-a','person-b','legacy visitor']);assert.deepEqual(events,['input','change']);assert.equal(h.select.options.at(-1),h.saved);
  h.c.AurisPeopleMultiSelect.refresh();assert.equal(h.parent.querySelectorAll('.aps-widget').length,1);
 }
});
test('search filters display only, retains selections, and renders labels as text',()=>{
 const h=runtime();h.option('<img src=x onerror=alert(1)>','literal');h.notify();h.search.value='sam';h.search.dispatchEvent({type:'input'});
 assert.deepEqual(Array.from(h.host.querySelectorAll('.aps-option'),l=>!!l.hidden),[true,false,true,true]);assert.deepEqual(Array.from(h.select.selectedOptions,o=>o.value),['person-a','legacy visitor']);assert.equal(h.host.querySelectorAll('img').length,0);assert.equal(h.host.querySelector('.aps-search-label').htmlFor,h.search.id);
});
test('locked source/options cannot be changed; rebuilt options replace rows without restoring old selections',()=>{
 const h=runtime(),checks=()=>h.host.querySelectorAll('input[type="checkbox"]');h.select.disabled=true;h.notify();assert.equal(h.search.disabled,true);assert.ok(checks().every(check=>check.disabled));checks()[1].checked=true;checks()[1].dispatchEvent({type:'change'});assert.equal(h.b.selected,false);
 h.select.disabled=false;h.select.replaceChildren();const fresh=h.option('Different company person','new-person');h.notify();assert.equal(checks().length,1);assert.equal(checks()[0].checked,false);assert.equal(h.host.querySelectorAll('.aps-person').length,0);assert.equal(h.select.options[0],fresh);
});
test('selected-person remove works with normal button activation and returns focus without losing other values',()=>{
 const h=runtime(),button=h.host.querySelector('.aps-person');h.host.dispatchEvent({type:'focusin',target:button});assert.equal(h.host.querySelector('.aps-person'),button,'Focusing a chip must not destroy it before click');button.click();assert.equal(h.a.selected,false);assert.equal(h.saved.selected,true);assert.equal(h.doc.activeElement,h.search);
});
test('programmatic selection and disabled option changes are reflected without mutating the source',()=>{
 const h=runtime();h.a.selected=false;h.b.selected=true;h.saved.disabled=true;h.c.AurisPeopleMultiSelect.refresh();const checks=h.host.querySelectorAll('input[type="checkbox"]');assert.equal(checks[0].checked,false);assert.equal(checks[1].checked,true);assert.equal(checks[2].disabled,true);assert.equal(h.select.options.length,3);
});
test('native validation still blocks the source control and announces its message at the searchable UI',()=>{
 const h=runtime();h.select.validationMessage='Select a participant';let prevented=0;h.select.dispatchEvent({type:'invalid',preventDefault(){prevented++;}});assert.equal(prevented,1);assert.equal(h.doc.activeElement,h.search);assert.equal(h.host.querySelector('.aps-status').textContent,'Select a participant');assert.equal(h.a.selected,true);
});
test('permit form context hides surrounding creation actions only while the actual form is open',()=>{
 const h=runtime(),page=h.body.appendChild(new h.Node());page.id='page-permit';const form=page.appendChild(new h.Node());form.id='ptw-form3view';form.style.display='block';h.init();assert.equal(page.classList.contains('aps-permit-form-open'),true);form.style.display='none';h.init();assert.equal(page.classList.contains('aps-permit-form-open'),false);
 const css=fs.readFileSync('auris-people-multiselect.css','utf8');assert.match(css,/\.aps-permit-form-open #ptw-new-btn/);assert.match(css,/\.aps-permit-form-open>\.page-header \[data-layout-action=primary\]/);
});
test('permit choices retain their labels and click action while replacing source placeholders with local vector icons',()=>{
 const h=runtime(),selector=h.body.appendChild(new h.Node());selector.id='ptw-type-selector';const card=selector.appendChild(new h.Node());card.className='ptw-type-card';card.dataset.type='electrical_isolation';card.innerHTML='<div>?</div><div>Electrical Isolation</div>';let clicks=0,prevented=0;card.addEventListener('click',()=>clicks++);h.init();
 assert.ok(card.querySelector('svg'));assert.equal(card.querySelector('svg').getAttribute('aria-hidden'),'true');assert.equal(card.lastElementChild.textContent,'Electrical Isolation');assert.equal(card.getAttribute('aria-label'),'Electrical Isolation');assert.equal(card.getAttribute('role'),'button');assert.equal(card.tabIndex,0);
 for(const key of ['Enter',' '])card.dispatchEvent({type:'keydown',key,preventDefault(){prevented++;}});assert.equal(clicks,2);assert.equal(prevented,2);h.init();card.dispatchEvent({type:'keydown',key:'Enter',preventDefault(){}});assert.equal(clicks,3,'Reinitialisation must not duplicate keyboard handlers');
});
