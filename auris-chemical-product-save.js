/* Chemical product save retains the editor for its separate SDS decision. */
var chemSaveBusy=false,chemUncertainCreateContext=null,chemPendingFollowups={};
async function chemSave(){
  if(chemSaveBusy)return;
  try{chemAssertEditor();}catch(error){return toast(error.message,false);}
  if(!chemEditId&&chemUncertainCreateContext===chemRecordContext)return toast('The previous creation was not confirmed. Check the chemical register and reopen the saved product before retrying.',false);
  if(!workflowCanMutate('chemical','chemicals'))return;
  if(!isMgr()){toast('Only managers/admins can save chemicals',false);return;}
  var product=document.getElementById('chem3product')?.value?.trim();
  if(!product){toast('Please enter product name',false);return;}
  var g=function(id){var el=document.getElementById(id);return el?el.value||null:null;};
  var r=chemRiskFromForm();
  if(['high','critical'].includes(r.level)&&!g('chem3controls')){toast('Please enter existing exposure controls for high/critical chemical risk.',false);return;}
  var reviewDate=g('chem3review');
  if(!reviewDate){var d=new Date();d.setFullYear(d.getFullYear()+1);reviewDate=d.toISOString().slice(0,10);}
  var previous=chemEditId?(chemData.find(function(x){return x.id===chemEditId;})||{}):{};
  var body={company_id:chemRecordContext.companyId,product_name:product,supplier:g('chem3supplier'),manufacturer:g('chem3manufacturer'),sds_file_name:g('chem3sds-file'),sds_file_url:previous.sds_file_url||null,sds_file_path:previous.sds_file_path||null,sds_file_mime:previous.sds_file_mime||null,sds_revision_date:g('chem3sds-date')||null,signal_word:g('chem3signal'),hazard_identification:g('chem3hazards'),hazard_statements:chemSplitList(g('chem3hcodes')),hazard_pictograms:chemHazardPictogramPayload(g),exposure_routes:chemSplitList(g('chem3routes')),exposure_consequences:g('chem3consequences'),first_aid:g('chem3firstaid'),handling_storage:g('chem3handling'),ppe_required:g('chem3ppe'),location:g('chem3location'),department:g('chem3dept'),process_use:g('chem3use'),quantity_stored:g('chem3qty'),persons_exposed:parseInt(g('chem3persons'))||0,exposure_frequency:g('chem3frequency')||null,exposure_duration:g('chem3duration')||null,task_type:g('chem3task')||null,existing_controls:g('chem3controls'),risk_score:r.score,risk_level:r.level,recommendations:g('chem3recommendations'),status:g('chem3status')||'active',review_date:reviewDate,updated_at:new Date().toISOString()};
  var shouldCreateAction=['high','critical'].includes(r.level)&&previous.risk_level!==r.level;
  var savedChemId=null,savedChemRef=null,savedRow=null,saveContext=chemRecordContext;
  var saveInputSnapshot={};document.querySelectorAll('#chem3form3view input[id],#chem3form3view select[id],#chem3form3view textarea[id]').forEach(function(input){if(!input.id.startsWith('ccu-'))saveInputSnapshot[input.id]=input.type==='checkbox'?input.checked:input.value;});
  function assertSaveCurrent(){chemAssertEditor();if(chemRecordContext!==saveContext)throw new Error('The chemical editor changed. Reopen the intended record before saving.');}
  function saveState(state,details){if(chemRecordContext===saveContext&&typeof window.ccuProductSaveState==='function')return window.ccuProductSaveState(state,Object.assign({editorContext:saveContext,companyId:saveContext.companyId,inputSnapshot:saveInputSnapshot},details||{}));}
  chemSaveBusy=true;
  try{
    if(saveState('saving')===false)return;
    var saveCompany=String(ccid()||''),saveUser=String(prof?.id||''),saveEditId=chemEditId,savePendingFile=chemPendingSdsFile;
    var uploaded=await chemUploadPendingSds();
    if(saveCompany!==String(ccid()||'')||saveUser!==String(prof?.id||'')||saveEditId!==chemEditId)throw new Error('The company, account or chemical changed during SDS upload. Reopen the intended chemical before saving.');
    assertSaveCurrent();
    if(uploaded)Object.assign(body,uploaded);
    if(chemEditId){
      var updateBody=Object.assign({},body);
      delete updateBody.company_id;
      var updated=await api('/chemical_register?id=eq.'+encodeURIComponent(chemEditId)+'&company_id=eq.'+encodeURIComponent(chemRecordContext.companyId),{m:'PATCH',p:'return=representation',b:updateBody});
      assertSaveCurrent();
      if(!Array.isArray(updated)||updated.length!==1||String(updated[0].id)!==String(saveEditId)||String(updated[0].company_id)!==String(saveContext.companyId))throw new Error('Chemical update was not confirmed. Your entries are retained; reload the intended record before retrying an uncertain save.');
      var original=chemData.find(function(x){return x.id===chemEditId;})||{};
      var saved=Object.assign({},original,updateBody,updated?.[0]||{});
      chemData=chemData.map(function(x){return x.id===chemEditId?saved:x;});
      savedRow=saved;
      savedChemId=chemEditId;
      savedChemRef=saved.chemical_ref||saved.id?.slice(0,8)||product;
      toast('Chemical updated');
    }
    else{
      body.created_by=prof?.id;
      chemUncertainCreateContext=saveContext;
      var res=await api('/chemical_register',{m:'POST',p:'return=representation',b:body});
      assertSaveCurrent();
      if(!Array.isArray(res)||res.length!==1||!res[0].id||String(res[0].company_id)!==String(saveContext.companyId))throw new Error('Chemical creation was not confirmed. Your entries are retained; check the register before retrying an uncertain save.');
      chemUncertainCreateContext=null;
      savedRow=Object.assign({},body,res[0]);savedChemId=res[0].id;chemEditId=savedChemId;
      chemData=chemData.filter(function(x){return String(x.id)!==String(savedChemId);}).concat([savedRow]);
    }
    var followupKey=saveContext.companyId+':'+savedChemId;
    if(shouldCreateAction)chemPendingFollowups[followupKey]={company_id:saveContext.companyId,title:'Review chemical exposure controls: '+product.substring(0,60),source_type:'chemical',source_module:'chemical',source_id:savedChemId,action_type:'corrective',description:'Review chemical exposure controls for '+product+' ('+r.level+' risk). '+(body.recommendations||body.existing_controls||'Confirm controls, PPE, storage, training and exposure monitoring.'),priority:r.level==='critical'?'critical':'high',status:'open',created_by:saveUser};
    // Keep the confirmed ID before reference allocation, so a failed reference request cannot insert a duplicate on retry.
    if(!savedRow.chemical_ref){
      var ref=await nextCompanyRef('chemical_register','chemical_ref','CHEM-');
      assertSaveCurrent();
      var referenced=await api('/chemical_register?id=eq.'+encodeURIComponent(savedChemId)+'&company_id=eq.'+encodeURIComponent(saveContext.companyId),{m:'PATCH',p:'return=representation',b:{chemical_ref:ref}});
      assertSaveCurrent();
      if(!Array.isArray(referenced)||referenced.length!==1||String(referenced[0].id)!==String(savedChemId)||String(referenced[0].company_id)!==String(saveContext.companyId))throw new Error('Product was saved, but its reference update was not confirmed. Keep this editor open and retry; the saved product ID is retained.');
      savedRow=Object.assign({},savedRow,referenced[0]);savedChemRef=savedRow.chemical_ref||ref;
      chemData=chemData.map(function(x){return String(x.id)===String(savedChemId)?savedRow:x;});
    }
    assertSaveCurrent();
    if(chemPendingFollowups[followupKey]){
      try{
        var linkedActions=await api('/action_tracker?select=id,company_id,source_id,source_module,source_type&company_id=eq.'+encodeURIComponent(saveContext.companyId)+'&source_module=eq.chemical&source_type=eq.chemical&source_id=eq.'+encodeURIComponent(savedChemId)+'&limit=2');
        assertSaveCurrent();
        function exactAction(action){return action&&action.id&&String(action.company_id)===String(saveContext.companyId)&&String(action.source_id)===String(savedChemId)&&action.source_module==='chemical'&&action.source_type==='chemical';}
        if(!Array.isArray(linkedActions)||!linkedActions.every(exactAction))throw Error('The linked corrective action lookup was not confirmed.');
        if(!linkedActions.length){var actionBody=Object.assign({},chemPendingFollowups[followupKey],{source_ref:'Chemical - '+(savedChemRef||product)});var createdAction=await api('/action_tracker',{m:'POST',p:'return=representation',b:actionBody});assertSaveCurrent();if(!Array.isArray(createdAction)||createdAction.length!==1||!exactAction(createdAction[0]))throw Error('The corrective action creation was not confirmed.');}
        delete chemPendingFollowups[followupKey];
      }catch(ex){assertSaveCurrent();console.warn('Chemical MAP action failed',ex);toast('Product saved; its corrective action needs attention. Retry product save to recheck the link.',false);}
    }
    assertSaveCurrent();
    if(chemPendingSdsFile===savePendingFile)chemPendingSdsFile=null;
    document.getElementById('chem3form3ref').textContent=displayRecordRef(savedRow,'chemical_ref','CHEM-DRAFT');
    chemRefreshSdsPreview();
    saveState('saved',{id:savedChemId,row:savedRow,productSnapshot:body,followupPending:!!chemPendingFollowups[followupKey]});
    return savedRow;
  }catch(e){try{assertSaveCurrent();}catch(_){return;}saveState('error',{id:savedChemId||chemEditId,message:e.message});toast(actionErrorMessage('Save chemical','Chemical Control',e.message),false);}
  finally{chemSaveBusy=false;}
}
