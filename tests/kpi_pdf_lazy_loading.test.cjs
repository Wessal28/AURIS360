'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('KPI preparation loads the optional importer before declaring readiness and retains its explicit review action',async()=>{
 const scripts=[],handlers={},nodes={},page={dataset:{}},button={dataset:{},addEventListener(type,fn){handlers[type]=fn;}},modals=[];let writes=0;
 const context={console,Promise,document:{readyState:'complete',createElement(tag){if(tag==='script')return {dataset:{}};return {addEventListener(){},remove(){},isConnected:true};},head:{appendChild(script){scripts.push(script);}},body:{appendChild(modal){modals.push(modal);}},getElementById(id){if(id==='page-kpi')return page;if(id==='kpi-x-import-pdf')return button;if(id==='kpi-pdf-file')return {focus(){}};if(id==='year-sel')return {value:'2026'};return nodes[id]||null;},querySelector(){return null;}},MutationObserver:class{constructor(){}observe(){}},isMgr:()=>true,ccid:()=> 'fixture-company',api:async()=>{writes++;}};context.window=context;context.globalThis=context;vm.createContext(context);
 vm.runInContext(fs.readFileSync('auris-module-registry.js','utf8'),context);vm.runInContext(fs.readFileSync('auris-module-extraction.js','utf8'),context);context.AurisPlatformServices=Object.fromEntries(['auth','api','rbac','audit'].map(key=>[key,{isReady:()=>true}]));
 let ready=false;const pending=context.AurisModuleExtraction.prepare('kpi',{services:context.AurisPlatformServices}).then(()=>{ready=true;});await tick();assert.equal(scripts.length,1);assert.match(scripts[0].src,/^kpi-pdf-import\.js\?/);assert.equal(ready,false);assert.equal(context.kpiPdfOpen,undefined);
 vm.runInContext(fs.readFileSync('kpi-pdf-import.js','utf8'),context);scripts[0].onload();await pending;assert.equal(ready,true);assert.equal(typeof context.kpiPdfOpen,'function');assert.equal(typeof handlers.click,'function');assert.equal(button.hidden,false);assert.equal(writes,0);assert.equal(modals.length,0);
 handlers.click();assert.equal(modals.length,1);assert.match(modals[0].innerHTML,/Nothing is created until you review and confirm it/);assert.equal(writes,0);
 await context.AurisModuleExtraction.prepare('kpi',{services:context.AurisPlatformServices});assert.equal(scripts.length,1);
});
