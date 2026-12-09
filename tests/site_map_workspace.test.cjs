const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('site-map-workspace.js','utf8');
function runtime(url='https://example.test/plan.png'){
  let image,canvas,panel=null,positioned=0,clicks=0;
  const calls=[],saved={id:'plan-1',image_url:url,markers:[{site_id:'site-1',x:35,y:62,linked_plan_id:'child-1'}]};
  function node(tag){return {tag,children:[],dataset:{},events:{},attrs:{},hidden:false,textContent:'',appendChild(n){this.children.push(n);return n;},setAttribute(k,v){this.attrs[k]=v;},replaceChildren(){this.children=[];},addEventListener(k,fn){(this.events[k]??=[]).push(fn);}};}
  const host={querySelector(selector){if(selector==='[data-sitemap-canvas]')return canvas;if(selector==='[data-sitemap-canvas] img')return image;if(selector==='.sm-image-state')return panel;}};
  function draw(url){
    if(image)image.isConnected=false;
    panel=null;canvas=node('div');canvas.before=n=>panel=n;
    if(!url){image=null;return;}
    image=node('img');image.isConnected=true;image.complete=false;image.naturalWidth=0;image.attrs.src=url;
    image.closest=()=>canvas;image.getAttribute=k=>image.attrs[k];
    image.removeAttribute=k=>delete image.attrs[k];
    image.setAttribute=(k,v)=>{image.attrs[k]=v;if(k==='src'){image.complete=false;image.naturalWidth=0;}};
  }
  const c={document:{getElementById:id=>id==='sitemap-canvas'?host:null,createElement:node},siteMapState:{layout:saved},toast:message=>calls.push(message),smRenderCanvas(){draw(saved.image_url);},smSelectSite(){},smPositionSelectedSite(){positioned++;},smPositionRecord(){positioned++;},smCanvasClick(){clicks++;},smPlanImageFailed(){throw Error('old unsafe handler used');}};
  c.window=c;vm.createContext(c);vm.runInContext(source,c);c.smRenderCanvas();
  function load(){image.complete=true;image.naturalWidth=800;for(const fn of image.events.load||[])fn({currentTarget:image});}
  function fail(target=image){target.complete=true;target.naturalWidth=0;for(const fn of target.events.error||[])fn({currentTarget:target});}
  return {c,calls,saved,load,fail,get image(){return image;},get canvas(){return canvas;},get panel(){return panel;},get positioned(){return positioned;},get clicks(){return clicks;}};
}
test('loading and failed plan images block positioning without touching saved markers or associations',()=>{
  const h=runtime(),before=JSON.stringify(h.saved);
  assert.equal(h.canvas.dataset.imageState,'loading');assert.equal(h.c.AurisSiteMapWorkspace.ready(),false);
  h.c.smPositionSelectedSite();h.c.smPositionRecord('event','event-1');h.c.smCanvasClick({});
  assert.equal(h.positioned,0);assert.equal(h.clicks,0);
  h.fail();assert.equal(h.canvas.dataset.imageState,'failed');assert.equal(h.panel.hidden,false);
  assert.match(h.panel.children[0].textContent,/locations list/);assert.doesNotMatch(h.panel.children[0].textContent,/replace|upload/i);
  h.c.smPositionSelectedSite();assert.equal(h.positioned,0);assert.equal(JSON.stringify(h.saved),before);
});
test('successfully loaded image enables existing placement and keeps coordinates intact',()=>{
  const h=runtime(),before=JSON.stringify(h.saved);h.load();
  assert.equal(h.c.AurisSiteMapWorkspace.ready(),true);assert.equal(h.canvas.dataset.imageState,'ready');assert.equal(h.panel.hidden,true);
  h.c.smPositionSelectedSite();h.c.smPositionRecord('event','event-1');h.c.smCanvasClick({});
  assert.equal(h.positioned,2);assert.equal(h.clicks,1);assert.equal(JSON.stringify(h.saved),before);
});
for(const url of ['data:image/png;base64,aGVsbG8=','https://example.test/plan.png?token=signed%2Bvalue&expires=123']){
  test('retry preserves the complete source: '+(url.startsWith('data:')?'embedded image':'signed URL'),()=>{
    const h=runtime(url);h.fail();h.panel.children[1].events.click[0]();
    assert.equal(h.image.getAttribute('src'),url);assert.equal(h.saved.image_url,url);assert.equal(h.canvas.dataset.imageState,'loading');
    h.load();assert.equal(h.c.AurisSiteMapWorkspace.ready(),true);
  });
}
test('late failure from a replaced plan cannot invalidate the active plan',()=>{
  const h=runtime(),old=h.image;h.c.smRenderCanvas();h.load();h.fail(old);
  assert.equal(h.canvas.dataset.imageState,'ready');assert.equal(h.c.AurisSiteMapWorkspace.ready(),true);
  h.c.smPlanImageFailed({currentTarget:old});assert.equal(h.canvas.dataset.imageState,'ready');
});
test('a missing image never exposes an invented canvas or permits position saves',()=>{
  const h=runtime('');
  assert.equal(h.canvas.dataset.imageState,'missing');assert.match(h.panel.children[0].textContent,/No plan image/);
  assert.equal(h.c.AurisSiteMapWorkspace.ready(),false);h.c.smPositionSelectedSite();assert.equal(h.positioned,0);
});
