const test=require('node:test'),assert=require('node:assert/strict'),runtime=require('./helpers/view-harness.cjs');

test('separate record links navigate natively but stale sessions block navigation',async()=>{
  const r=runtime();let callbacks=0,blocked=false;
  r.mount({actions:[{key:'view',label:'View',href:row=>'https://example.com/?record='+row.id}],onAction:()=>callbacks++});
  const link=r.element('[data-view-action="view"]');assert.equal(link.tagName,'A');assert.equal(link.attrs.target,'_blank');assert.equal(link.attrs.rel,'noopener');
  await link.fire('click',{preventDefault:()=>{blocked=true;}});assert.equal(blocked,false);assert.equal(callbacks,0);
  r.identity.companyId='other';await link.fire('click',{preventDefault:()=>{blocked=true;}});assert.equal(blocked,true);assert.match(r.element('[data-view-feedback]').textContent,/changed/);
  r.identity.companyId='co-a';
  assert.throws(()=>r.mount({actions:[{key:'view',label:'View',href:()=> 'javascript:alert(1)'}]}),/HTTP/);
});
test('icon actions keep an accessible name while rendering a compact glyph',()=>{
  const r=runtime();r.mount({actions:[{key:'open',label:'Open inspection report',icon:'ti-eye'}]});
  assert.match(r.host.innerHTML,/class="ave-icon-action" aria-label="Open inspection report"/);
  assert.match(r.host.innerHTML,/<i class="ti ti-eye" aria-hidden="true"><\/i>/);
  assert.doesNotMatch(r.host.innerHTML,/>Open inspection report<\/button>/);
});
test('datetime fields retain local hours, minutes and timezone while date-only and invalid values stay honest',()=>{
  const r=runtime(),timestamp='2026-09-08T08:45:00+04:00';r.def.fields.push({key:'start',label:'Start',type:'datetime'});r.rows[0].start=timestamp;r.mount();
  const expected=new Date(timestamp).toLocaleString(undefined,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',timeZoneName:'short'});
  assert.ok(r.host.innerHTML.includes(expected));r.rows[0].start='2026-09-08';r.mount();assert.match(r.host.innerHTML,/2026-09-08 \(time not recorded\)/);
  r.rows[0].start='<script>bad</script>';r.mount();assert.match(r.host.innerHTML,/&lt;script&gt;bad/);assert.doesNotMatch(r.host.innerHTML,/<script>/);
});
test('datetime sorting compares instants across offsets rather than rendered time strings',()=>{
  const r=runtime();r.def.fields.push({key:'start',label:'Start',type:'datetime'});
  const rows=[{id:'late',company_id:r.identity.companyId,start:'2026-09-08T08:00:00Z'},{id:'early',company_id:r.identity.companyId,start:'2026-09-08T10:00:00+04:00'}];
  const m=r.window.AurisViewEngine.model(rows,r.def,{sortBy:'start'},r.identity);assert.deepEqual(Array.from(m.rows,x=>x.id),['early','late']);
});
test('print preparation retains clickable record text, removes workspace controls and releases scroll bounds',()=>{
  const r=runtime(),replaced=[],removed=[],regions=[{style:{}},{style:{}}];
  const links=['PTW-2026-001','<script>Work description</script>'].map(textContent=>({textContent,replaceWith:node=>replaced.push(node)}));
  const controls=[{remove:()=>removed.push('toolbar')},{remove:()=>removed.push('actions')}];
  const workspace={querySelectorAll:selector=>selector==='.ave-link'?links:selector.includes('.ave-toolbar')?controls:regions};
  const clone={ownerDocument:{createElement:tag=>({tag})},querySelectorAll:selector=>{assert.equal(selector,'.auris-view-engine');return [workspace];}};
  assert.equal(r.window.AurisViewEngine.preparePrint(clone),clone);assert.deepEqual(replaced.map(x=>x.textContent),['PTW-2026-001','<script>Work description</script>']);assert.ok(replaced.every(x=>x.tag==='span'&&!x.innerHTML));assert.equal(removed.length,2);assert.ok(regions.every(x=>x.style.maxHeight==='none'&&x.style.overflow==='visible'&&x.style.display==='block'));
});
test('columns persist, required fields remain and malformed stored columns are discarded',()=>{
  const r=runtime();r.mount();const status=r.element('[data-view-column="status"]');status.checked=false;status.fire('change');
  assert.doesNotMatch(r.host.innerHTML,/<th scope="col">Status/);r.mount();assert.doesNotMatch(r.host.innerHTML,/<th scope="col">Status/);
  assert.equal(r.element('[data-view-column="title"]').disabled,true);
  const model=r.window.AurisViewEngine.model(r.rows,r.def,{columns:['bad']},r.identity);
  assert.deepEqual(Array.from(model.state.columns),['title']);
  r.click('[data-view-reset-columns]');assert.match(r.host.innerHTML,/<th scope="col">Status/);
});
test('saved view restores mode, sort, columns and filters before owner render',()=>{
  const r=runtime();let applied;
  r.mount({filters:{search:'first'},onApplyFilters:filters=>{applied=filters;r.mount();}});
  r.change('[data-view-mode]','board');r.change('[data-view-sort]','due');r.click('[data-view-direction]');
  r.element('[data-view-name]').value='Review';r.click('[data-view-save]');
  r.change('[data-view-mode]','list');r.change('[data-view-sort]','title');
  r.change('[data-view-saved]','0');
  assert.equal(applied.search,'first');assert.equal(r.element('[data-view-mode]').value,'board');
  assert.equal(r.element('[data-view-sort]').value,'due');assert.match(r.host.innerHTML,/Descending/);
});
test('storage denial keeps controls functional and tells the user settings are temporary',()=>{
  const r=runtime();r.window.localStorage.setItem=()=>{throw Error('blocked');};r.mount();
  r.change('[data-view-mode]','card');assert.equal(r.element('[data-view-mode]').value,'card');
  assert.match(r.element('[data-view-feedback]').textContent,/until the application reloads/);
  r.mount();assert.equal(r.element('[data-view-mode]').value,'card');
});
test('preferences cannot collide across company or user identifiers',()=>{
  const r=runtime();r.identity.companyId='co/a';r.mount();r.change('[data-view-mode]','card');
  r.identity.companyId='co_a';r.mount();assert.equal(r.element('[data-view-mode]').value,'list');
  r.identity.companyId='co/a';r.identity.userId='user-b';r.mount();assert.equal(r.element('[data-view-mode]').value,'list');
});
test('stale sessions cannot trigger row actions or save settings',async()=>{
  for(const key of ['companyId','userId','role']){
    const r=runtime();let calls=0;r.mount({onAction:()=>calls++});r.identity[key]='changed';
    await r.click('[data-view-action="open"]');assert.equal(calls,0);assert.match(r.element('[data-view-feedback]').textContent,/changed/);
    r.element('[data-view-name]').value='Unsafe';r.click('[data-view-save]');assert.equal(r.values.size,0);
  }
});
test('pending actions block duplicate dispatch and errors appear inside current list',async()=>{
  const r=runtime();let reject,calls=0;r.mount({onAction:()=>{calls++;return new Promise((a,b)=>{reject=b;});}});
  const pending=r.click('[data-view-action="open"]');await r.click('[data-view-action="open"]');assert.equal(calls,1);
  reject(new Error('Could not open record'));await pending;
  assert.match(r.element('[data-view-feedback]').textContent,/Could not open record/);assert.equal(r.element('[data-view-action="open"]').disabled,false);
});
test('late failures cannot paint errors over a newer render',async()=>{
  const r=runtime();let reject;r.mount({onAction:()=>new Promise((a,b)=>{reject=b;})});
  const pending=r.click('[data-view-action="open"]');r.mount();reject(Error('Obsolete'));await pending;
  assert.equal(r.element('[data-view-feedback]').hidden,true);
});
test('unscoped rows fail closed, prototype-like group names and record text are safe',()=>{
  const r=runtime();r.rows.push({id:'foreign',company_id:'co-b',title:'Secret'},{id:'unscoped',title:'Unknown'});
  r.rows[0].status='__proto__';r.rows[0].title='<img src=x onerror=alert(1)>';r.mount();
  assert.match(r.host.innerHTML,/&lt;img/);assert.doesNotMatch(r.host.innerHTML,/<img|Secret|Unknown/);
  r.change('[data-view-mode]','board');assert.match(r.host.innerHTML,/__proto__/);
  r.identity.companyId='';assert.equal(r.mount().rows.length,0);
});
test('control re-renders retain keyboard focus and table scroll',()=>{
  const r=runtime();r.mount();r.element('.ave-table-wrap').scrollLeft=250;
  r.click('[data-view-direction]');assert.equal(r.element('.ave-table-wrap').scrollLeft,250);
  assert.equal(r.document.activeElement,r.element('[data-view-direction]'));
});
test('Agenda label retains the saved calendar layout and stable long calendar dates',()=>{
  const r=runtime();r.def.viewLabels={calendar:'Agenda'};r.def.dateField='due';r.def.fields.find(field=>field.key==='due').dateDisplay='long';
  r.rows[0].due='2026-05-31';r.rows[1].due='';r.mount({toolbarStyle:'compact'});
  assert.match(r.host.innerHTML,/<option value="calendar"[^>]*>Agenda<\/option>/);
  r.change('[data-view-mode]','calendar');r.mount();
  assert.equal(r.element('[data-view-mode]').value,'calendar');
  assert.match(r.host.innerHTML,/<time>31 May 2026<\/time>/);assert.match(r.host.innerHTML,/<time>No date<\/time>/);
  assert.doesNotMatch(r.host.innerHTML,/<time>2026-05-31<\/time>/);
});
test('custom layout labels are escaped and other modules retain their original calendar labels and dates',()=>{
  const r=runtime();r.def.viewLabels={calendar:'<img onerror=alert(1)>'};r.def.dateField='due';r.mount();
  assert.match(r.host.innerHTML,/&lt;img onerror=alert\(1\)&gt;/);assert.doesNotMatch(r.host.innerHTML,/<img/);
  r.change('[data-view-mode]','calendar');assert.match(r.host.innerHTML,/<time>2026-09-01<\/time>/);
  const plain=runtime();plain.mount();assert.match(plain.host.innerHTML,/<option value="calendar"[^>]*>Calendar<\/option>/);
});
