/* Factual OH entry. No agent-specific approved criteria/protocol registry is wired to these legacy forms. */
(function(){
  'use strict';
  var $=function(id){return document.getElementById(id);};
  var value=function(id){return String($(id)?.value??'');};
  var fields=['agent','value','unit','duration','twa','stel','oel-twa','oel-stel','oel-source','method'];
  var specifics={noise:['lex8h','peak-dbc'],silica:['silica-type','silica-pct'],heat_stress:['wbgt','heat-intensity'],vibration:['vib-type','ahv','vib-points']};
  var active='',drafts={},scope='',record='';
  var unavailable='Comparison unavailable: no approved, dated agent/source profile is connected to this form. Record factual measurements only. A qualified occupational hygienist must validate the agent, unit, sampling fraction, averaging period, method and source before assessment.';
  function ids(type){return fields.concat(specifics[type]||[]);}
  function capture(type){var out={};ids(type).forEach(function(id){if($('expf-'+id))out[id]=value('expf-'+id);});return out;}
  function renderSpecific(type){
    var html={noise:'<label>LEX,8h (dB(A)) <input type="number" id="expf-lex8h" step="0.1"></label><label>Peak noise (dB(C)) <input type="number" id="expf-peak-dbc" step="0.1"></label>',silica:'<label>Sampling fraction <select id="expf-silica-type"><option value="">Select fraction...</option><option value="respirable">Respirable</option><option value="inhalable">Inhalable</option></select></label><label>SiO2 in bulk sample (%) <input type="number" id="expf-silica-pct" step="0.1" min="0" max="100"></label><p>Record sampling fraction and averaging period in the monitoring method. These are factual sampling details, not an approved comparison profile.</p>',heat_stress:'<label>WBGT (°C) <input type="number" id="expf-wbgt" step="0.1"></label><label>Work intensity <select id="expf-heat-intensity"><option value="">Select intensity...</option><option value="light">Light</option><option value="moderate">Moderate</option><option value="heavy">Heavy</option><option value="very_heavy">Very heavy</option></select></label>',vibration:'<label>Vibration type <select id="expf-vib-type"><option value="">Select type...</option><option value="hav">Hand-arm</option><option value="wbv">Whole-body</option></select></label><label>A(8) (m/s²) <input type="number" id="expf-ahv" step="0.01"></label><label>Exposure points <input type="number" id="expf-vib-points" step="1"></label>'};
    if($('expf-type-specific'))$('expf-type-specific').innerHTML='<div class="card">'+(html[type]||'')+'<p role="status">'+unavailable+'</p></div>';
  }
  window.ohExposureReset=function(row){active='';drafts={};scope=String(ccid());record=String(row?.id||'');if(row){var type=row.monitoring_type||'';drafts[type]={'lex8h':row.noise_lex8h??'','peak-dbc':row.noise_peak_dbc??'',wbgt:row.wbgt_value??'',ahv:row.vibration_ahv??'','vib-points':row.vibration_exposure_points??''};}};
  window.expUpdateTypeForm=function(){
    var type=value('expf-type');
    if(scope!==String(ccid())||record!==String(ohExpEditId||''))window.ohExposureReset();
    if(active&&active!==type)drafts[active]=capture(active);
    var restore=active===type?capture(type):active?drafts[type]||{}:Object.assign({},capture(type),drafts[type]||{});
    renderSpecific(type);
    ids(type).forEach(function(id){var el=$('expf-'+id);if(el)el.value=restore[id]??'';});
    active=type;
    expCalcRisk();
  };
  window.expCalcRisk=function(){if($('exp-risk-panel'))$('exp-risk-panel').textContent='Unassessed. '+unavailable;};
  var exposureKeys={'type':'monitoring_type','agent':'agent','value':'measurement_value','unit':'measurement_unit','duration':'exposure_duration_hrs','twa':'twa_8hr','stel':'stel','oel-twa':'oel_twa','oel-stel':'oel_stel','oel-source':'oel_source','method':'monitoring_method','lex8h':'noise_lex8h','peak-dbc':'noise_peak_dbc','wbgt':'wbgt_value','ahv':'vibration_ahv','vib-points':'vibration_exposure_points'};
  function same(a,b){return String(a??'')===String(b??'');}
  window.ohExposureAssessment=function(){
    if(scope&&scope!==String(ccid()))throw new Error('Company changed. Reopen the exposure form before saving.');
    var row=ohExpData.find(function(x){return x.id===ohExpEditId;}),historical=row&&[row.exceedance_pct,row.risk_level,row.exceeded_oel].some(function(v){return v!==null&&v!==undefined;});
    if(historical&&Object.keys(exposureKeys).some(function(id){return $('expf-'+id)&&!same(value('expf-'+id),row[exposureKeys[id]]);}))throw new Error('This record contains a historical assessment. Its measurement and criteria are retained. Create a separate factual measurement; qualified review is required before reassessment.');
    if(!historical&&value('expf-status')==='closed')throw new Error('An approved compatible source profile is required before final assessment or closure. Keep factual measurements unassessed.');
    var measured=['value','twa','stel','lex8h','peak-dbc','wbgt','ahv'].some(function(id){return $('expf-'+id)&&value('expf-'+id)!=='';});
    if(['value','twa','stel','duration','lex8h','peak-dbc','wbgt','ahv'].some(function(id){var raw=value('expf-'+id);return $('expf-'+id)&&raw!==''&&(!Number.isFinite(Number(raw))||Number(raw)<0);}))throw new Error('Review the measurement values. Enter finite, non-negative factual values; no conversion has been applied.');
    if(measured&&(!value('expf-unit').trim()||!value('expf-method').trim()))throw new Error('Enter the explicit measurement unit and monitoring method, including sampling fraction and averaging period where applicable.');
    var units={noise:['db(a)','db(c)'],dust:['mg/m3','mg/m³'],silica:['mg/m3','mg/m³'],chemical:['ppm','mg/m3','mg/m³'],heat_stress:['°c wbgt','wbgt °c','°c'],vibration:['m/s2','m/s²']};
    if(!historical&&measured&&units[value('expf-type')]&&!units[value('expf-type')].includes(value('expf-unit').trim().toLowerCase()))throw new Error('The unit is incompatible or ambiguous for the selected monitoring type. Review the recorded unit; no conversion has been applied.');
    return historical?{exceedance_pct:row.exceedance_pct??null,risk_level:row.risk_level??null,exceeded_oel:row.exceeded_oel??null}:{exceedance_pct:null,risk_level:null,exceeded_oel:null};
  };
  window.ohAudiometryCondition=function(){var el=$('audf-hp-worn');if(!el||!['true','false'].includes(el.value))throw new Error('Explicitly select whether hearing protection was worn at the time of test.');return el.value==='true';};
  window.spiCalc=function(){
    var number=function(id){var raw=value(id);return raw!==''&&Number.isFinite(Number(raw))&&Number(raw)>0?Number(raw):null;};
    var fvc=number('spi-fvc-meas'),fev=number('spi-fev1-meas');
    [['fvc',fvc,number('spi-fvc-pred')],['fev1',fev,number('spi-fev1-pred')]].forEach(function(x){if($('spi-'+x[0]+'-pct'))$('spi-'+x[0]+'-pct').textContent=x[1]&&x[2]?Math.round(x[1]/x[2]*100)+'%':'—';if($('spi-'+x[0]+'-status'))$('spi-'+x[0]+'-status').textContent='Unassessed';});
    if($('spi-ratio-meas'))$('spi-ratio-meas').value=fvc&&fev?(fev/fvc*100).toFixed(1):'';
    if($('spi-ratio-pct'))$('spi-ratio-pct').textContent=fvc&&fev?(fev/fvc*100).toFixed(1)+'%':'—';
    if($('spi-ratio-status'))$('spi-ratio-status').textContent='Unassessed';
    if($('spi-interpretation'))$('spi-interpretation').textContent=(!fvc||!fev?'Awaiting measured FVC and FEV1. ':'')+'Automated interpretation unavailable: no validated clinical protocol, reference equation, intended population and version is connected to this form. Recorded measurements and arithmetic ratios require qualified clinical review.';
  };
  window.ohSpirometryAssessment=function(){
    var row=ohSpiData.find(function(x){return x.id===ohSpiEditId;}),keys={'spi-fvc-pred':'fvc_predicted','spi-fvc-meas':'fvc_measured','spi-fev1-pred':'fev1_predicted','spi-fev1-meas':'fev1_measured','spif-bd-fev1':'post_bd_fev1','spif-bd-fvc':'post_bd_fvc','spif-rev-pct':'reversibility_pct'};
    if(row?.pattern&&Object.keys(keys).some(function(id){return !same(value(id),row[keys[id]]);}))throw new Error('Historical interpretation is retained. Create a separate test for changed measurements; a qualified validated protocol is required for reinterpretation.');
    return row?.pattern||null;
  };
})();
