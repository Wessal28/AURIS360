// Fictional preview using production form markup, row renderers, editor and presentation scripts.
(function(){
'use strict';
var raMatrixSnapshot=null,RL_CFG={'Low':['#e1f4ec','#155b45'],'Medium':['#fff1c7','#755300'],'High':['#ffe0c4','#8b4000'],'Very High':['#ffd5d5','#8f2424']};
function escH(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function tenantPeople(){return [{first_name:'Alex',last_name:'Example'},{first_name:'Sam',last_name:'Example'}];}
function raUpdateQualityPanel(){var el=document.getElementById('ra-quality-panel');if(el)el.innerHTML='<div><strong>67%</strong><p>Required checks: scope and hazard scores remain governed by the existing save workflow.</p></div>';}
function raRiskLevelFromFactors(severity, likelihood, snapshot){
  var s=parseInt(severity,10),p=parseInt(likelihood,10);
  if(!Number.isInteger(s)||!Number.isInteger(p)||s<1||s>5||p<1||p>5)return '';
  var matrix=[
    ['Very Low','Very Low','Low','Low','Medium'],
    ['Very Low','Low','Low','Medium','High'],
    ['Low','Low','Medium','High','High'],
    ['Low','Medium','High','High','Very High'],
    ['Medium','High','High','Very High','Very High']
  ];
  var selectedMatrix=arguments.length>2?snapshot:raMatrixSnapshot;
  if(selectedMatrix)matrix=AurisRiskLibrary.validateMatrix(selectedMatrix).cells;
  return matrix[p-1][s-1]||raRiskLevelFromScore(s*p);
}

function raRsSelect(n,prefix){
  var labels=raMatrixSnapshot?AurisRiskLibrary.validateMatrix(raMatrixSnapshot).severity:['Negligible','Minor','Moderate','Major','Extreme'];
  var h='<select title="Severity — selected matrix criteria" class="'+prefix+'rs" style="padding:3px 4px;border:1px solid var(--border);border-radius:4px;font-size:11px;width:112px" data-auris-generated-onchange="g0123"><option value="">Not assessed</option>';
  for(var i=1;i<=5;i++)h+='<option value="'+i+'"'+(i===n?' selected':'')+'>'+i+' · '+escH(labels[i-1])+'</option>';
  return h+'</select>';
}

function raRopSelect(n,prefix){
  var labels=raMatrixSnapshot?AurisRiskLibrary.validateMatrix(raMatrixSnapshot).likelihood:['Rare','Unlikely','Possible','Likely','Almost Certain'];
  var h='<select title="Likelihood — selected matrix criteria" class="'+prefix+'rop" style="padding:3px 4px;border:1px solid var(--border);border-radius:4px;font-size:11px;width:112px" data-auris-generated-onchange="g0123"><option value="">Not assessed</option>';
  for(var i=1;i<=5;i++)h+='<option value="'+i+'"'+(i===n?' selected':'')+'>'+i+' · '+escH(labels[i-1])+'</option>';
  return h+'</select>';
}

function raCalcRL(sel){
  var row=sel.closest('tr');if(!row)return;
  var isResidual=sel.classList.contains('r-rs')||sel.classList.contains('r-rop');
  var prefix=isResidual?'r-':'';
  var s=Number(row.querySelector('.'+prefix+'rs')?.value||0);
  var p=Number(row.querySelector('.'+prefix+'rop')?.value||0);
  var rr=s&&p?s*p:0;
  var rlEl=row.querySelector('.'+prefix+'rl');
  if(!rlEl)return;
  var lvl=rr?raRiskLevelFromFactors(s,p):'';
  var cfg=RL_CFG[lvl]||['#f3f4f6','#6B7280'];
  rlEl.innerHTML=rr?'<span style="background:'+cfg[0]+';color:'+cfg[1]+';padding:2px 6px;border-radius:4px;font-size:10px;font-weight:700;display:block;text-align:center">'+rr+'<br><span style="font-size:9px">'+lvl+'</span></span>':'<span class="ra-unassessed">Not assessed</span>';
  rlEl.setAttribute('data-score',rr||'');rlEl.setAttribute('data-level',lvl);
  raUpdateQualityPanel();
}

function raActionOwnerSelect(value){
  var names=tenantPeople().map(function(person){return [person.first_name,person.last_name].filter(Boolean).join(' ');}).filter(Boolean);
  var external=value&&!names.includes(value);
  return '<select class="ra-action-by" aria-label="Action owner"><option value="">Select person</option>'
    +names.map(function(name){return '<option value="'+escH(name)+'"'+(name===value?' selected':'')+'>'+escH(name)+'</option>';}).join('')
    +'<option value="__external__"'+(external?' selected':'')+'>External person</option></select>'
    +'<input class="ra-action-external" type="text" placeholder="External person name" value="'+escH(external?value:'')+'"'+(external?'':' hidden')+'>';
}

function raBindActionOwner(row){
  var select=row.querySelector('.ra-action-by'),external=row.querySelector('.ra-action-external');
  if(select&&external)select.addEventListener('change',function(){external.hidden=select.value!=='__external__';});
}

// -- Baseline / HIRA Row -------------------------------------------------------

function raTaskAddRow(r){
  r=r||{};
  var body=document.getElementById('ra-task-body');if(!body)return;
  var num=body.querySelectorAll('tr').length+1;
  var s=Number(r.rs||0),p=Number(r.rop||0);
  var rs=Number(r.res_s||0),rp=Number(r.res_p||0);
  var rr=s&&p?s*p:0,rrr=rs&&rp?rs*rp:0;
  var rlLvl=raRiskLevelFromFactors(s,p);
  var rrlLvl=raRiskLevelFromFactors(rs,rp);
  var rlCfg=RL_CFG[rlLvl]||['#f3f4f6','#6B7280'];
  var rrlCfg=RL_CFG[rrlLvl]||['#f3f4f6','#6B7280'];
  var tr=document.createElement('tr');
  tr.style.borderBottom='1px solid #f0f0f0';
  tr.innerHTML='<td><div class="ra-row-num">'+num+'</div><input class="ra-action-key" type="hidden" value="'+escH(r.action_key||('ra-row-'+(globalThis.crypto?.randomUUID?.()||Date.now()+'-'+num)))+'"></td>'
    +'<td style="padding:5px 8px"><textarea class="ra-task-step" style="width:100%;min-height:50px;padding:4px;border:1px solid var(--border);border-radius:4px;font-size:11px;resize:vertical" placeholder="Task / step description...">'+escH(r.task||r.step||'')+'</textarea></td>'
    +'<td style="padding:5px 8px"><textarea class="ra-hazard" style="width:100%;min-height:50px;padding:4px;border:1px solid var(--border);border-radius:4px;font-size:11px;resize:vertical" placeholder="Hazard...">'+escH(r.hazard||'')+'</textarea><button type="button" class="btn btn-sm ra-expand-row">Expand row</button></td>'
    +'<td style="padding:5px 8px"><textarea class="ra-harm" style="width:100%;min-height:50px;padding:4px;border:1px solid var(--border);border-radius:4px;font-size:11px;resize:vertical" placeholder="Harm...">'+escH(r.harm||'')+'</textarea></td>'
    +'<td style="padding:5px 8px"><textarea class="ra-controls" style="width:100%;min-height:50px;padding:4px;border:1px solid var(--border);border-radius:4px;font-size:11px;resize:vertical" placeholder="Existing controls...">'+escH(r.controls||'')+'</textarea>'
    +'<button class="btn btn-sm" style="margin-top:3px;font-size:9px;padding:2px 5px;color:#185FA5" data-auris-generated-onclick="g0124"><i class="ti ti-sparkles" style="font-size:9px"></i>Suggest</button></td>'
    +'<td class="ra-score-cell">'+raRsSelect(s,'')+'</td>'
    +'<td class="ra-score-cell">'+raRopSelect(p,'')+'</td>'
    +'<td class="rl ra-risk-badge-cell" data-score="'+(rr||'')+'" data-level="'+rlLvl+'">'+(rr?'<span style="background:'+rlCfg[0]+';color:'+rlCfg[1]+';padding:2px 5px;border-radius:4px;font-size:10px;font-weight:700;display:block;text-align:center">'+rr+'<br><span style="font-size:9px">'+rlLvl+'</span></span>':'<span class="ra-unassessed">Not assessed</span>')+'</td>'
    +'<td style="padding:5px 8px"><textarea class="ra-further-controls" style="width:100%;min-height:50px;padding:4px;border:1px solid var(--border);border-radius:4px;font-size:11px;resize:vertical" placeholder="Further actions / additional controls...">'+escH(r.further_controls||r.further_actions||r.additional_controls||'')+'</textarea>'
    +'<input class="ra-hoc" type="hidden" value="'+escH(r.hoc_level||r.hierarchy||'')+'"/><input class="ra-legal" type="hidden" value="'+escH(r.legal_ref||r.legal||'')+'"/></td>'
    +'<td class="ra-score-cell">'+raRsSelect(rs,'r-')+'</td>'
    +'<td class="ra-score-cell">'+raRopSelect(rp,'r-')+'</td>'
    +'<td class="r-rl ra-risk-badge-cell" data-score="'+(rrr||'')+'" data-level="'+rrlLvl+'">'+(rrr?'<span style="background:'+rrlCfg[0]+';color:'+rrlCfg[1]+';padding:2px 5px;border-radius:4px;font-size:10px;font-weight:700;display:block;text-align:center">'+rrr+'<br><span style="font-size:9px">'+rrlLvl+'</span></span>':'<span class="ra-unassessed">Not assessed</span>')+'</td>'
    +'<td>'+raActionOwnerSelect(r.action_by||r.responsible||r.owner||'')+'</td>'
    +'<td><input class="ra-target-date" type="date" value="'+escH(r.target_date||r.due_date||'')+'"/></td>'
    +'<td style="padding:4px;text-align:center"><button class="btn btn-sm" style="color:var(--red);padding:2px 6px" data-auris-generated-onclick="g0125"><i class="ti ti-x" style="font-size:10px"></i></button></td>';
  body.appendChild(tr);
  raBindActionOwner(tr);
  setTimeout(raUpdateQualityPanel,0);
}
Object.assign(window,{prof:{id:'fictional-user',full_name:'Alex Example'},ccid:()=> 'fictional-company',isMgr:()=>true,raAllData:[],raEditingId:null,raCalcRL,raTaskAddRow,raRiskLevelFromFactors,raUpdateQualityPanel,raLibCompanyQuery:()=>'',getVal:id=>document.getElementById(id)?.value||'',toast:message=>document.getElementById('qa-feedback').textContent=message,
raFormTab:function(tab,button){document.querySelectorAll('[id^="ra-ftab-"]').forEach(node=>node.classList.toggle('active',node===button));document.querySelectorAll('[id^="ra-ftview-"]').forEach(node=>node.style.display=node.id==='ra-ftview-'+tab?'block':'none');raUpdateQualityPanel();},loadRA:()=>{},raShowList:()=>{},raLoadList:()=>{},raFilterList:()=>{},raOpen:()=>{},raSave:()=>{},api:async()=>[{id:'fictional-control',hazard_type:'Moving parts',hierarchy_level:'Engineering',control_description:'Verify machine guards before starting work.'}]});
function script(src){return new Promise((resolve,reject)=>{var node=document.createElement('script');node.src=src;node.onload=resolve;node.onerror=reject;document.body.appendChild(node);});}
async function start(){
 var response=await fetch('../../index.html'),parsed=new DOMParser().parseFromString(await response.text(),'text/html'),form=parsed.getElementById('ra-form3view');
 if(!form)throw Error('Checked-in risk form missing');document.getElementById('page-risk').replaceChildren(form);form.style.display='block';
 form.querySelectorAll('[id^="ra-ftview-"]').forEach(node=>node.style.display=node.id==='ra-ftview-info'?'block':'none');
 ['baseline','hira','dynamic'].forEach(kind=>document.getElementById('ra-'+kind+'-form').style.display='none');document.getElementById('ra-task-form').style.display='block';
 var set=(id,value)=>{document.getElementById(id).value=value;};
 document.getElementById('ra-form3title').textContent='Pump inspection and isolation';document.getElementById('ra-form3ref').textContent='Fictional reference TRA-QA-001';document.getElementById('ra-type-label').textContent='Task-based risk assessment';
 document.getElementById('ra-delete-btn').hidden=true;document.getElementById('ra-selected-matrix-label').textContent='AURIS360 default matrix · fictional assessment';
 set('ra-title','Pump inspection and isolation');set('ra-activity','Inspect the fictional workshop pump before planned maintenance');set('ra-workshop','Fictional workshop A');set('ra-date','2026-12-09');set('ra-review-date','2027-12-09');set('ra-scope','Isolate the pump, confirm zero energy and inspect its guards. This preview contains no real operational record.');
 ['ra-assessed-by','ra-approved-by','ra-reviewed-by'].forEach(id=>{document.getElementById(id).innerHTML='<option>Alex Example</option><option>Sam Example</option>';});
 var utilities=document.createElement('div');utilities.className='auris-risk-library-tools';['Company templates','Create risk matrix','Import matrix','Choose risk matrix','Save as company template'].forEach(label=>{var button=document.createElement('button');button.type='button';button.className='rax-btn';button.textContent=label;button.onclick=()=>toast('This fictional preview does not save templates or matrices.');utilities.appendChild(button);});form.prepend(utilities);
 document.getElementById('ra-workflow-bar').textContent='Draft → Submitted → Approved / Active → Archived';document.getElementById('ra-form3guide').innerHTML='<div>Define scope, inspect hazards and apply the configured risk matrix.</div>';
 raTaskAddRow({task:'Isolate pump',hazard:'Unexpected movement from stored energy',harm:'Crush injury',controls:'Fixed guard and isolation procedure',further_controls:'Verify zero energy before opening the guard',rs:4,rop:3,res_s:4,res_p:1,action_by:'Alex Example',target_date:'2026-12-20'});
 raTaskAddRow({task:'Inspect work area',hazard:'Oil on access route',harm:'Slip injury',controls:'Daily housekeeping',rs:2,rop:3,res_s:2,res_p:1,action_by:'Sam Example'});
 await script('../../risk-assessment-upgrade.js');
 document.querySelectorAll('[id^="ra-ftab-"]').forEach(button=>button.addEventListener('click',()=>window.raFormTab(button.id.slice(8),button)));
 document.addEventListener('click',event=>{var expand=event.target.closest('.ra-expand-row');if(expand)window.raxOpenHazardRow(expand.closest('tr'));if(event.target.closest('[data-auris-module-onclick="c0034"]'))window.raxCloseDrawer();if(event.target.closest('[data-auris-onclick="h0371"],[data-auris-onclick="h0372"]'))toast('Preview only: nothing was saved or submitted.');});
 document.addEventListener('change',event=>{if(event.target.matches('.rs,.rop,.r-rs,.r-rop'))raCalcRL(event.target);});
 await script('../../risk-assessment-compact.js');
}
start().catch(error=>document.getElementById('page-risk').textContent='Preview failed: '+error.message);
})();
