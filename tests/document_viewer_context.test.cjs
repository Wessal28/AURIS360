const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('auris-core.js','utf8');
function harness(){
 const nodes=Object.fromEntries(['dc-viewer-title','dc-viewer-meta','dc-viewer-body','dc-viewer-modal'].map(id=>[id,{style:{},innerHTML:'',textContent:''}])),timers=[],requests=[],fetches=[];
 const c={document:{getElementById:id=>nodes[id]},dcInlinePdfBlob:()=>null,dcMimeFromName:()=> 'text/plain',aurisSafeMediaUrl:url=>url,dcLooksLikeVideo:()=>false,dcSetViewerActionsForVideo(){},dcViewerGeneration:0,dcStopPdfPreview(){c.dcViewerGeneration++;},dcFormatSize:()=>'',escH:s=>s,toast(){},ccid:()=> 'A',dashLoadScope:()=> 'A|reviewer',actionErrorMessage:()=> 'Load failed',setTimeout:fn=>timers.push(fn),fetch:url=>new Promise((resolve,reject)=>fetches.push({url,resolve,reject})),api:path=>new Promise(resolve=>requests.push({path,resolve}))};
 c.window=c;vm.createContext(c);vm.runInContext(source.slice(source.indexOf('function dcOpenViewer(doc)'),source.indexOf('// Supabase Storage setup helper')),c);
 return {c,nodes,timers,requests,fetches,open(id){c.dcOpenViewer({id,title:id,file_url:'https://example.test/'+id+'.txt',file_mime:'text/plain'});}};
}
test('opening an attachment invalidates an older pending saved-document lookup',async()=>{
 const h=harness(),pending=h.c.dcViewDocById('saved-a');h.open('attachment-b');h.requests[0].resolve([{id:'saved-a',company_id:'A',file_url:'https://example.test/a.txt',file_mime:'text/plain'}]);await pending;assert.equal(h.nodes['dc-viewer-title'].textContent,'attachment-b');
});
test('late text preview success and failure cannot replace a newer or closed viewer',async()=>{
 for(const failure of [false,true]){const h=harness();h.open('old');h.timers.shift()();h.open('latest');const current=h.nodes['dc-viewer-body'].innerHTML;if(failure)h.fetches[0].reject(Error('offline'));else h.fetches[0].resolve({text:async()=> 'obsolete contents'});await new Promise(resolve=>setImmediate(resolve));assert.equal(h.nodes['dc-viewer-title'].textContent,'latest');assert.equal(h.nodes['dc-viewer-body'].innerHTML,current);}
 const h=harness();h.open('old');h.timers.shift()();h.c.dcCloseViewer();h.fetches[0].resolve({text:async()=> 'obsolete contents'});await new Promise(resolve=>setImmediate(resolve));assert.equal(h.nodes['dc-viewer-modal'].style.display,'none');assert.equal(h.nodes['dc-viewer-body'].innerHTML,'');
});
