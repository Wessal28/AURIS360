(function(){
'use strict';

var KPI_X_MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var KPI_X_COLUMNS=[
  {key:'type',label:'Type',className:'kpi-x-col-type'},
  {key:'target',label:'Target',className:'kpi-x-col-target'},
  {key:'actual',label:'Actual / YTD',className:'kpi-x-col-actual'},
  {key:'variance',label:'Variance',className:'kpi-x-col-variance'},
  {key:'trend',label:'Recorded trend',className:'kpi-x-col-trend'},
  {key:'owner',label:'Owner',className:'kpi-x-col-owner'},
  {key:'status',label:'Status',className:'kpi-x-col-status'}
];
var kpiXState={tab:'dashboard',status:'all',objective:'all',owner:'all',frequency:'all',search:'',period:'monthly'};
var kpiXLegacy={};
var kpiXHistory={key:'',kpis:[],indicators:[],monthly:[],error:'',generation:0};
var kpiXHistoryPending=null;

function kpiXLoadHistory(year,companyId,refresh){
  var key=String(companyId||'')+':'+year;
  if(kpiXHistoryPending&&kpiXHistoryPending.key===key)return kpiXHistoryPending.request;
  if(!refresh&&kpiXHistory.key===key&&!kpiXHistory.error)return Promise.resolve();
  var generation=++kpiXHistory.generation;
  if(!companyId){
    kpiXHistory={key:key,kpis:[],indicators:[],monthly:[],error:'Select a company to compare years.',generation:generation};
    return Promise.resolve();
  }
  var scope='&company_id=eq.'+encodeURIComponent(companyId),years='('+[year-1,year-2].join(',')+')';
  var request=(async function(){
    try{
      // Monthly results carry their own reporting year. A KPI definition can be
      // reused across years, so its definition year must not restrict this read.
      var read=typeof apiAllRows==='function'?apiAllRows:api;
      var loaded=await Promise.all([
        read('/kpis_v2?select=*'+scope+'&order=id.asc'),
        read('/kpi_indicators?select=*'+scope+'&order=id.asc'),
        read('/kpi_monthly_data?select=*'+scope+'&year=in.'+years+'&order=id.asc')
      ]);
      if(!loaded.every(Array.isArray)||loaded.some(function(rows){return rows.some(function(row){return String(row.company_id)!==String(companyId);});}))throw Error('The historical results do not belong to the selected company.');
      if(generation!==kpiXHistory.generation||String(ccid())!==String(companyId)||kpiXSelectedYear()!==year)return;
      kpiXHistory={key:key,kpis:loaded[0],indicators:loaded[1],monthly:loaded[2].filter(function(row){return Number(row.year)===year-1||Number(row.year)===year-2;}),error:'',generation:generation};
    }catch(error){
      if(generation!==kpiXHistory.generation||String(ccid())!==String(companyId)||kpiXSelectedYear()!==year)return;
      kpiXHistory={key:key,kpis:[],indicators:[],monthly:[],error:'Previous-year results could not be loaded. Reload to retry.',generation:generation};
    }
  })();
  kpiXHistoryPending={key:key,request:request};
  request.finally(function(){if(kpiXHistoryPending&&kpiXHistoryPending.request===request)kpiXHistoryPending=null;});
  return request;
}

function kpiXComparisonData(){
  var year=kpiXSelectedYear(),key=String((typeof ccid==='function'?ccid():null)||'')+':'+year;
  if(!window.AurisKpiYearComparison)return null;
  if(kpiXHistory.key!==key)return null;
  return AurisKpiYearComparison.build({year:year,cutoff:kpiXCompilationMonth(),current:{kpis:kpiKPIs,indicators:kpiIndicators,monthly:kpiMonthlyData},history:kpiXHistory});
}
function kpiXEnsureHistory(){
  var year=kpiXSelectedYear(),companyId=typeof ccid==='function'?ccid():null,key=String(companyId||'')+':'+year;
  if(kpiXHistory.key===key||kpiXHistoryPending&&kpiXHistoryPending.key===key)return;
  var request=kpiXLoadHistory(year,companyId);
  request.then(function(){
    if(String((typeof ccid==='function'?ccid():null)||'')+':'+kpiXSelectedYear()!==key)return;
    var dashboard=document.querySelector('#kpi-x-dashboard > .kpi-x-comparison');
    var reports=document.querySelector('#kpi-x-reports-view > .kpi-x-comparison');
    if(dashboard)dashboard.outerHTML=kpiXComparisonHtml(5);
    if(reports)reports.outerHTML=kpiXComparisonHtml();
  });
}
function kpiXComparisonValue(value,unit){return value==null?'—':kpiXEsc((Number.isInteger(value)?String(value):String(Math.round(value*100)/100))+(unit?' '+unit:''));}
function kpiXComparisonHtml(limit){
  if(!window.AurisKpiYearComparison)return '';
  var data=kpiXComparisonData(),year=kpiXSelectedYear(),cutoff=kpiXCompilationMonth(),period=cutoff?'January–'+KPI_X_MONTHS[cutoff-1]:'No compiled month',title='<div class="kpi-x-panel-title">Year-on-year KPI comparison <span class="kpi-x-panel-sub">'+kpiXEsc(period)+' · same period each year</span></div>';
  if(kpiXHistory.key===String((typeof ccid==='function'?ccid():null)||'')+':'+year&&kpiXHistory.error)return '<section class="kpi-x-panel kpi-x-comparison">'+title+'<p class="kpi-x-comparison-note">'+kpiXEsc(kpiXHistory.error)+'</p></section>';
  if(!data){kpiXEnsureHistory();return '<section class="kpi-x-panel kpi-x-comparison">'+title+'<p class="kpi-x-comparison-note">Loading previous-year results…</p></section>';}
  if(!data.rows.length)return '<section class="kpi-x-panel kpi-x-comparison">'+title+'<p class="kpi-x-comparison-note">No KPI indicators are available for the selected year.</p></section>';
  var rows=limit?data.rows.slice().sort(function(a,b){return Number(b.delta!=null)-Number(a.delta!=null);}).slice(0,limit):data.rows,prior=year-1,earlier=year-2;
  var body=rows.map(function(row){
    var previous=row.prior[prior],twoYears=row.prior[earlier],delta=row.delta==null?'—':(row.delta>0?'+':'')+row.delta+(row.unit?' '+row.unit:''),percent=row.percent==null?'':(' ('+(row.percent>0?'+':'')+row.percent+'%)');
    var badge=function(item){return item.illustrative?'<span class="kpi-x-illustrative">Illustrative</span>':'';};
    var change=row.direction==='illustrative'?'Illustrative comparison':row.direction==='no_comparison'?'No comparison':row.direction==='unchanged'?'Unchanged':row.direction==='improved'?'Improved':row.direction==='declined'?'Declined':'Changed';
    return '<tr><th scope="row"><strong>'+kpiXEsc(row.code)+' '+kpiXEsc(row.kpi)+'</strong><small>'+kpiXEsc(row.indicator)+'</small></th><td>'+kpiXComparisonValue(row.current,row.unit)+badge({illustrative:row.currentIllustrative})+'</td><td>'+kpiXComparisonValue(previous.value,row.unit)+badge(previous)+'</td><td>'+kpiXComparisonValue(twoYears.value,row.unit)+badge(twoYears)+'</td><td><span class="kpi-x-change '+kpiXEsc(row.direction)+'">'+kpiXEsc(delta+percent)+'</span><small>'+kpiXEsc(change)+'</small></td></tr>';
  }).join('');
  var note='Values use each indicator’s YTD method and only recorded months through the same cutoff. A blank year or missing result is not zero.';
  if(!data.comparable)note+=' No comparable prior-year result is available; recorded values are shown for each year.';
  if(data.illustrative)note+=' Illustrative/unverified figures are labelled and must not be treated as audit evidence.';
  return '<section class="kpi-x-panel kpi-x-comparison">'+title+'<p class="kpi-x-comparison-note">'+kpiXEsc(note)+'</p><div class="kpi-x-comparison-scroll"><table><thead><tr><th>KPI / indicator</th><th>'+year+'</th><th>'+prior+'</th><th>'+earlier+'</th><th>Change vs '+prior+'</th></tr></thead><tbody>'+body+'</tbody></table></div>'+(limit&&data.rows.length>limit?'<div class="kpi-x-comparison-footer">Showing '+rows.length+' of '+data.rows.length+' indicators. <button type="button" class="kpi-x-btn" data-auris-module-onclick="d0019" data-auris-module-args="'+encodeURIComponent(JSON.stringify(['reports']))+'">View all in Reports</button></div>':'')+'</section>';
}

function kpiXColumnStorageKey(){var company=typeof ccid==='function'?ccid():(typeof prof!=='undefined'&&prof&&prof.company_id),user=typeof prof!=='undefined'&&prof&&prof.id;return 'auris360:kpi-scorecard-columns:'+(company||'company')+':'+(user||'user');}
function kpiXColumnPreferences(){var defaults={};KPI_X_COLUMNS.forEach(function(column){defaults[column.key]=true;});try{var saved=JSON.parse(localStorage.getItem(kpiXColumnStorageKey())||'{}');KPI_X_COLUMNS.forEach(function(column){if(typeof saved[column.key]==='boolean')defaults[column.key]=saved[column.key];});}catch(e){}return defaults;}
function kpiXSaveColumnPreferences(preferences){try{localStorage.setItem(kpiXColumnStorageKey(),JSON.stringify(preferences));}catch(e){if(typeof console!=='undefined')console.warn('KPI column preferences could not be saved',e);}}
function kpiXCanManage(){return typeof isMgr==='function'&&isMgr();}

function kpiXEsc(value){
  if(typeof escH==='function')return escH(value==null?'':String(value));
  return String(value==null?'':value).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});
}
function kpiXNum(value){var n=parseFloat(value);return isNaN(n)?null:n;}
function kpiXRound(value,digits){var p=Math.pow(10,digits==null?1:digits);return Math.round(value*p)/p;}
function kpiXOwner(k){return k.kpi_owner||k.owner||k.responsible||'Unassigned';}
function kpiXInitials(value){return String(value||'?').split(/\s+/).filter(Boolean).slice(0,2).map(function(x){return x.charAt(0).toUpperCase();}).join('')||'?';}
function kpiXSelectedYear(){var el=document.getElementById('year-sel');return parseInt(el&&el.value,10)||new Date().getFullYear();}
function kpiXReportingMonth(){var year=kpiXSelectedYear(),now=new Date();if(year<now.getFullYear())return 12;if(year>now.getFullYear())return 0;return now.getMonth()+1;}
function kpiXCompilationMonth(configuration){var year=kpiXSelectedYear(),now=new Date();if(year<now.getFullYear())return 12;if(year>now.getFullYear())return 0;var config=configuration||window.kpiConfigPublished,cycles=(config&&config.cycles)||{};return cycles.current_period_excluded===false?now.getMonth()+1:now.getMonth();}
function kpiXFrequency(k){return String((k&&k.frequency)||'monthly').toLowerCase();}
function kpiXIsAnnual(k){return /^annual(?:ly)?$/.test(kpiXFrequency(k));}
function kpiXPlannedMonths(k){
  var months=Array.isArray(k&&k.planned_months)?k.planned_months.map(function(value){return parseInt(value,10);}).filter(function(value,index,list){return value>=1&&value<=12&&list.indexOf(value)===index;}):[];
  return months.sort(function(a,b){return a-b;});
}
function kpiXValidatePlannedEntry(kpi,month,indicatorId){
  var planned=kpiXPlannedMonths(kpi),existing=((typeof kpiMonthlyData!=='undefined'&&kpiMonthlyData[indicatorId])||{})[month];
  if(planned.length&&planned.indexOf(Number(month))<0&&!(existing&&existing.actual!=null))throw new Error('Select a planned reporting month for this KPI.');
}
function kpiXAnnualRecordedMonth(indicatorId){
  var data=(typeof kpiMonthlyData!=='undefined'&&kpiMonthlyData[indicatorId])||{},recorded=0;
  Object.keys(data).forEach(function(key){var month=parseInt(key,10),row=data[key];if(month>=1&&month<=12&&row&&row.actual!=null)recorded=Math.max(recorded,month);});
  return recorded;
}
function kpiXAnnualEntryMonth(indicatorId,kpi){var planned=kpiXPlannedMonths(kpi);return kpiXAnnualRecordedMonth(indicatorId)||(planned.length?planned[0]:kpiXReportingMonth());}
function kpiXIsDue(k,month){var planned=kpiXPlannedMonths(k),frequency=kpiXFrequency(k);if(planned.length)return planned.indexOf(Number(month))>=0;if(/^annual(?:ly)?$/.test(frequency))return month===12;if(frequency.indexOf('biannual')>=0)return month===6||month===12;if(frequency.indexOf('quarter')>=0)return month%3===0;return true;}
function kpiXDueMonth(k,month,indicatorId){var planned=kpiXPlannedMonths(k),frequency=kpiXFrequency(k);if(planned.length){for(var p=planned.length-1;p>=0;p--)if(planned[p]<=month)return planned[p];return 0;}if(/^annual(?:ly)?$/.test(frequency)){var annualMonth=kpiXAnnualEntryMonth(indicatorId);return annualMonth&&month>=annualMonth?annualMonth:0;}if(frequency.indexOf('biannual')>=0)return month>=6?(month>=12?12:6):0;if(frequency.indexOf('quarter')>=0)return Math.floor(month/3)*3;return month;}
function kpiXRows(indicatorId){
  var data=(typeof kpiMonthlyData!=='undefined'&&kpiMonthlyData[indicatorId])||{};
  return Object.keys(data).map(function(key){return data[key];}).sort(function(a,b){return (a.month||0)-(b.month||0);});
}
function kpiXLatestRow(indicatorId,month){
  var data=(typeof kpiMonthlyData!=='undefined'&&kpiMonthlyData[indicatorId])||{};
  if(month&&data[month])return data[month];
  for(var m=month==null?12:month;m>=1;m--)if(data[m])return data[m];
  return null;
}
function kpiXPreviousRow(indicatorId,month){
  var data=(typeof kpiMonthlyData!=='undefined'&&kpiMonthlyData[indicatorId])||{};
  for(var m=(month==null?12:month)-1;m>=1;m--)if(data[m])return data[m];
  return null;
}
function kpiXDirection(ind){
  var op=String(ind.target_operator||'gte').toLowerCase();
  if(op==='lte'||op==='lt'||op==='zero'||op==='zero_tolerance'||op==='trend_down')return {arrow:'↓',label:'Lower is better'};
  if(op==='eq'||op==='between')return {arrow:'↔',label:op==='between'?'Remain in range':'Meet exact target'};
  return {arrow:'↑',label:op==='trend_up'?'Increasing trend':'Higher is better'};
}
function kpiXTargetText(ind){
  var op=String(ind.target_operator||'gte').toLowerCase(),target=kpiXNum(ind.target_value),max=kpiXNum(ind.target_value_max);
  var unit=ind.unit||'';
  if(op==='zero'||op==='zero_tolerance')return '0'+(unit?' '+unit:'')+' (zero tolerance)';
  if(op==='between')return (target==null?'—':target)+'–'+(max==null?'—':max)+(unit?' '+unit:'');
  if(op==='trend_up')return 'Improving ↑'+(target==null?'':' from '+target)+(unit?' '+unit:'');
  if(op==='trend_down')return 'Reducing ↓'+(target==null?'':' from '+target)+(unit?' '+unit:'');
  var symbol={eq:'=',gte:'≥',lte:'≤',gt:'>',lt:'<'}[op]||'≥';
  return symbol+(target==null?'—':target)+(unit?' '+unit:'');
}
function kpiXEvaluate(ind,actual,previous,configuration){
  actual=kpiXNum(actual);previous=kpiXNum(previous);
  if(actual==null)return {status:'data_missing',score:null,variance:null};
  var op=String(ind.target_operator||'gte').toLowerCase(),target=kpiXNum(ind.target_value),max=kpiXNum(ind.target_value_max);
  var ok=false,near=false,score=0,variance=target==null?null:kpiXRound(actual-target,1);
  if(op==='zero'||op==='zero_tolerance'){
    ok=actual===0;near=false;score=ok?100:0;variance=actual;
  }else if(op==='trend_up'||op==='trend_down'){
    if(previous==null)return {status:'not_started',score:null,variance:null};
    ok=op==='trend_up'?actual>=previous:actual<=previous;
    near=!ok&&Math.abs(actual-previous)<=Math.max(Math.abs(previous)*.1,1);
    score=ok?100:near?85:Math.max(0,100-Math.abs(actual-previous)/Math.max(Math.abs(previous),1)*100);
    variance=kpiXRound(actual-previous,1);
  }else if(op==='between'){
    if(target==null||max==null)return {status:'not_started',score:null,variance:null};
    ok=actual>=Math.min(target,max)&&actual<=Math.max(target,max);
    var gap=actual<target?target-actual:actual>max?actual-max:0;
    near=!ok&&gap<=Math.max(Math.abs(max-target)*.1,1);
    score=ok?100:near?85:Math.max(0,100-gap/Math.max(Math.abs(max-target),1)*100);
  }else if(target==null){return {status:'not_started',score:null,variance:null};
  }else if(op==='eq'){
    ok=actual===target;
    near=!ok&&Math.abs(actual-target)<=Math.max(Math.abs(target)*.1,.01);
    score=ok?100:near?85:Math.max(0,100-Math.abs(actual-target)/Math.max(Math.abs(target),1)*100);
  }else if(op==='lte'||op==='lt'){
    ok=op==='lte'?actual<=target:actual<target;
    near=!ok&&actual<=target+Math.max(Math.abs(target)*.1,1);
    score=ok?100:target===0?0:Math.max(0,target/Math.max(actual,.0001)*100);
  }else{
    ok=op==='gt'?actual>target:actual>=target;
    near=!ok&&actual>=target-Math.max(Math.abs(target)*.1,1);
    score=ok?100:target===0?0:Math.max(0,actual/target*100);
  }
  score=kpiXRound(Math.min(100,Math.max(0,score)),0);
  var config=configuration||window.kpiConfigPublished,rules=(config&&config.targets)||{},atRisk=kpiXNum(rules.at_risk_percent);
  atRisk=atRisk==null?85:atRisk;
  var status=ok?'on_track':score>=atRisk?'at_risk':'off_track';
  if((op==='zero'||op==='zero_tolerance')&&rules.zero_tolerance_override!==false&&actual!==0)status='off_track';
  return {status:status,score:score,variance:variance};
}
function kpiXIndicatorSnapshot(ind,month,configuration){
  var row=((typeof kpiMonthlyData!=='undefined'&&kpiMonthlyData[ind.id])||{})[month];
  if(!row)return {row:null,status:month>kpiXReportingMonth()?'not_due':month>kpiXCompilationMonth(configuration)?'in_progress':'data_missing',score:null,actual:null,variance:null};
  var previous=kpiXPreviousRow(ind.id,month),actual=row.actual;
  var result=kpiXEvaluate(ind,actual,previous&&previous.actual,configuration);
  result.row=row;result.actual=kpiXNum(actual);return result;
}
function kpiXKpiSnapshot(k,month,configuration){
  var indicators=(typeof kpiIndicators!=='undefined'?kpiIndicators:[]).filter(function(ind){return String(ind.kpi_id)===String(k.id);});
  if(!indicators.length)return {status:'not_started',score:null,indicators:[]};
  var snapshots=indicators.map(function(ind){var dueMonth=kpiXDueMonth(k,month,ind.id),snap=dueMonth?kpiXIndicatorSnapshot(ind,dueMonth,configuration):{status:'not_due',score:null,row:null,actual:null,variance:null};snap.indicator=ind;return snap;});
  var config=configuration||window.kpiConfigPublished,statuses=snapshots.map(function(x){return x.status;}),rules=(config&&config.targets)||{},calcs=(config&&config.calculations)||{};
  var status=statuses.indexOf('off_track')>=0?'off_track':statuses.indexOf('data_missing')>=0?'data_missing':statuses.indexOf('at_risk')>=0?'at_risk':statuses.indexOf('in_progress')>=0?'in_progress':statuses.every(function(x){return x==='not_due';})?'not_due':statuses.every(function(x){return x==='not_started';})?'not_started':'on_track';
  var scores=snapshots.map(function(x){return x.score;}).filter(function(x){return x!=null;});
  var score=scores.length?(calcs.aggregation==='worst'?Math.min.apply(null,scores):scores.reduce(function(a,b){return a+b;},0)/scores.length):null;
  if(rules.critical_override===false&&score!=null&&statuses.indexOf('data_missing')<0){var on=kpiXNum(rules.on_track_percent);on=on==null?95:on;var risk=kpiXNum(rules.at_risk_percent);risk=risk==null?85:risk;status=score>=on?'on_track':score>=risk?'at_risk':'off_track';}
  return {status:status,score:score==null?null:kpiXRound(score,0),indicators:snapshots};
}
// Compare loaded reporting snapshots without swapping globals, updating caches or writing data.
function kpiXPreviewConfiguration(configuration){
  var live=window.kpiConfigPublished,kpis=typeof kpiKPIs!=='undefined'?kpiKPIs:null;
  if(!live||!configuration||!Array.isArray(kpis)||typeof kpiIndicators==='undefined'||!Array.isArray(kpiIndicators)||typeof kpiMonthlyData==='undefined'||!kpiMonthlyData)throw new Error('KPI reporting data is not loaded.');
  var beforeMonth=kpiXCompilationMonth(live),afterMonth=kpiXCompilationMonth(configuration),statuses=0,scores=0;
  kpis.forEach(function(k){var before=kpiXKpiSnapshot(k,beforeMonth,live),after=kpiXKpiSnapshot(k,afterMonth,configuration);if(before.status!==after.status)statuses++;if(before.score!==after.score)scores++;});
  return {available:true,kpis_evaluated:kpis.length,status_changes:statuses,score_changes:scores,reporting_year:kpiXSelectedYear(),published_month:beforeMonth,draft_month:afterMonth,generated_at:new Date().toISOString()};
}
window.kpiXPreviewConfiguration=kpiXPreviewConfiguration;
function kpiXCompute(month){
  if(month==null)month=kpiXCompilationMonth();
  (typeof kpiKPIs!=='undefined'?kpiKPIs:[]).forEach(function(k){var snap=kpiXKpiSnapshot(k,month);k._kpiX=snap;k._computed_status=snap.status;});
}
function kpiXStatusLabel(status){return {on_track:'On Track',at_risk:'At Risk',off_track:'Off Track',data_missing:'Data Missing',in_progress:'In Progress',not_started:'Not Started',not_due:'Not Due'}[status]||'Not Started';}
function kpiXStatusHtml(status){
  var icon={on_track:'ti-circle-check',at_risk:'ti-alert-triangle',off_track:'ti-circle-x',data_missing:'ti-help-circle',in_progress:'ti-progress',not_started:'ti-clock',not_due:'ti-calendar-time'}[status]||'ti-clock';
  return '<span class="kpi-x-status '+kpiXEsc(status)+'"><i class="ti '+icon+'"></i>'+kpiXEsc(kpiXStatusLabel(status))+'</span>';
}
function kpiXObjectiveScore(kpis){var scores=kpis.map(function(k){return k._kpiX&&k._kpiX.score;}).filter(function(score){return score!=null;});return scores.length?kpiXRound(scores.reduce(function(a,b){return a+b;},0)/scores.length,0):null;}
function kpiXMetrics(){
  kpiXCompute();
  var kpis=typeof kpiKPIs!=='undefined'?kpiKPIs:[],total=kpis.length;
  var count=function(status){return kpis.filter(function(k){return k._computed_status===status;}).length;};
  var scores=kpis.map(function(k){return k._kpiX&&k._kpiX.score;}).filter(function(x){return x!=null;});
  return {total:total,scored:scores.length,on_track:count('on_track'),at_risk:count('at_risk'),off_track:count('off_track'),data_missing:count('data_missing'),achievement:scores.length?kpiXRound(scores.reduce(function(a,b){return a+b;},0)/scores.length,0):null};
}
function kpiXAchievementText(metrics){return metrics.achievement==null?'Not calculated':metrics.achievement+'%';}
function kpiXAchievementBasis(metrics){return metrics.scored?'Average of scored KPIs · '+metrics.scored+'/'+metrics.total:'No reported results';}
function kpiXReportingSummary(metrics){
  if(!metrics.total)return 'No KPIs are available for the selected year.';
  var summary=!metrics.scored?'No scored results are available for this reporting cutoff. Achievement cannot yet be assessed. ':metrics.off_track?metrics.off_track+' KPI'+(metrics.off_track===1?' is':'s are')+' off track. Corrective action and root-cause explanation should be prioritised. ':metrics.at_risk?metrics.at_risk+' KPI'+(metrics.at_risk===1?' needs':'s need')+' early intervention. ':'No KPI currently has an Off Track or At Risk status. ';
  summary+=metrics.scored+' of '+metrics.total+' KPIs have calculated scores. Having a score does not mean every required indicator is complete. ';
  if(metrics.data_missing)summary+=metrics.data_missing+' KPI'+(metrics.data_missing===1?' is':'s are')+' missing required data. ';
  if(metrics.scored<metrics.total)summary+='Unscored KPIs may be not due, awaiting results or missing calculation inputs.';
  return summary.trim();
}
function kpiXVarianceText(ind,snapshot){
  if(!snapshot||snapshot.actual==null)return '—';
  var op=String(ind.target_operator||'gte'),target=kpiXNum(ind.target_value),unit=ind.unit||'';
  if(op==='trend_up'||op==='trend_down')return (snapshot.variance>0?'+':'')+snapshot.variance+(unit?' '+unit:'');
  if(op==='between')return snapshot.status==='on_track'?'In range':'Outside range';
  if(target==null)return '—';
  var value=kpiXRound(snapshot.actual-target,1);
  return (value>0?'+':'')+value+(unit?' '+unit:'');
}
function kpiXSpark(ind){
  var label='Recorded results for '+kpiXSelectedYear()+' (Jan–Dec). Includes open or future recorded periods; raw values, not a performance score.';
  var vals=[];for(var m=1;m<=12;m++){var row=((kpiMonthlyData[ind.id]||{})[m]);vals.push(row&&kpiXNum(row.actual));}
  var clean=vals.filter(function(v){return v!=null;});if(clean.length<2)return '<span title="'+kpiXEsc(label+' At least two recorded results are needed for a trend.')+'" style="color:#94a3b8">—</span>';
  var min=Math.min.apply(null,clean),max=Math.max.apply(null,clean),range=Math.max(max-min,1),points=[];
  vals.forEach(function(v,i){if(v!=null)points.push((3+i*6.1).toFixed(1)+','+(21-(v-min)/range*17).toFixed(1));});
  var last=clean[clean.length-1],prev=clean[clean.length-2],color=last>=prev?'#0f9f70':'#dc2626';
  return '<svg class="kpi-x-spark" role="img" aria-label="'+kpiXEsc(label)+'" viewBox="0 0 74 24"><title>'+kpiXEsc(label)+'</title><polyline points="'+points.join(' ')+'" fill="none" stroke="'+color+'" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
}
function kpiXFilteredKpis(){
  var rows=(typeof kpiKPIs!=='undefined'?kpiKPIs:[]).slice();
  return rows.filter(function(k){
    if(kpiXState.status==='attention'){
      if(['off_track','at_risk','data_missing'].indexOf(k._computed_status)<0)return false;
    }else if(kpiXState.status!=='all'&&k._computed_status!==kpiXState.status)return false;
    if(kpiXState.objective!=='all'&&String(k.objective_id)!==String(kpiXState.objective))return false;
    if(kpiXState.owner!=='all'&&kpiXOwner(k)!==kpiXState.owner)return false;
    if(kpiXState.frequency!=='all'&&String(k.frequency||'monthly').toLowerCase()!==kpiXState.frequency)return false;
    if(kpiXState.search&&String((k.code||'')+' '+(k.name||'')+' '+kpiXOwner(k)).toLowerCase().indexOf(kpiXState.search)<0)return false;
    return true;
  });
}
function kpiXRefreshFilters(){
  var objective=document.getElementById('kpi-x-objective'),owner=document.getElementById('kpi-x-owner');
  if(objective){objective.innerHTML='<option value="all">All Objectives</option>'+kpiObjectives.map(function(o){return '<option value="'+kpiXEsc(o.id)+'">'+kpiXEsc((o.code||'')+' '+o.name)+'</option>';}).join('');objective.value=kpiXState.objective;}
  if(owner){var owners=[];kpiKPIs.forEach(function(k){var value=kpiXOwner(k);if(owners.indexOf(value)<0)owners.push(value);});owner.innerHTML='<option value="all">All KPI Owners</option>'+owners.sort().map(function(x){return '<option>'+kpiXEsc(x)+'</option>';}).join('');owner.value=kpiXState.owner;}
}
function kpiXMetricCard(label,value,sub,status,icon){return '<button type="button" class="kpi-x-metric" data-status="'+status+'" data-auris-module-onclick="d0001" data-auris-module-args="'+encodeURIComponent(JSON.stringify([status]))+'"><span class="kpi-x-metric-icon"><i class="ti '+icon+'"></i></span><span class="kpi-x-metric-label">'+kpiXEsc(label)+'</span><strong class="kpi-x-metric-value">'+kpiXEsc(value)+'</strong><span class="kpi-x-metric-sub">'+kpiXEsc(sub)+'</span></button>';}
function kpiXTrendSvg(){
  var monthScores=[],compilationMonth=kpiXCompilationMonth();
  for(var month=1;month<=12;month++){
    var scores=[];if(month<=compilationMonth)kpiIndicators.forEach(function(ind){var snap=kpiXIndicatorSnapshot(ind,month);if(snap.score!=null)scores.push(snap.score);});
    monthScores.push(scores.length?kpiXRound(scores.reduce(function(a,b){return a+b;},0)/scores.length,0):null);
  }
  var points=[];monthScores.forEach(function(v,i){if(v!=null)points.push((22+i*39).toFixed(1)+','+(152-v*1.16).toFixed(1));});
  var futureX=Math.min(452,Math.max(22,22+compilationMonth*39));
  return '<div class="kpi-x-trend-wrap"><svg class="kpi-x-trend" viewBox="0 0 470 180" preserveAspectRatio="none" role="img" aria-label="KPI achievement trend; missing months are marked and future months are shaded"><rect x="'+futureX+'" y="20" width="'+(452-futureX)+'" height="132" fill="#f1f5f9"><title>Months after the compiled reporting period</title></rect><g stroke="#e2e8f0" stroke-width="1"><line x1="22" y1="152" x2="452" y2="152"/><line x1="22" y1="94" x2="452" y2="94"/><line x1="22" y1="36" x2="452" y2="36"/><line x1="22" y1="47.6" x2="452" y2="47.6" stroke="#94a3b8" stroke-dasharray="5 4"><title>Target: 90%</title></line></g><polyline points="'+points.join(' ')+'" fill="none" stroke="#0f8a64" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'+monthScores.map(function(v,i){return v==null?(i<compilationMonth?'<circle cx="'+(22+i*39).toFixed(1)+'" cy="150" r="3" fill="#94a3b8"><title>'+KPI_X_MONTHS[i]+': no reported result; target 90%</title></circle>':''):'<circle cx="'+(22+i*39).toFixed(1)+'" cy="'+(152-v*1.16).toFixed(1)+'" r="3" fill="#0f8a64"><title>'+KPI_X_MONTHS[i]+': '+v+'% actual; target 90%</title></circle>';}).join('')+'<g fill="#64748b" font-size="9" text-anchor="middle">'+KPI_X_MONTHS.map(function(m,i){return '<text x="'+(22+i*39).toFixed(1)+'" y="174">'+m+'</text>';}).join('')+'</g></svg>'+(points.length?'':'<p class="kpi-x-trend-empty">No results have been reported for this period.</p>')+'</div>';
}
function kpiXRenderDashboard(){
  var box=document.getElementById('kpi-x-dashboard');if(!box)return;
  var metrics=kpiXMetrics(),attention=kpiKPIs.filter(function(k){return ['off_track','at_risk','data_missing'].indexOf(k._computed_status)>=0;}).sort(function(a,b){return ({off_track:0,data_missing:1,at_risk:2}[a._computed_status])-({off_track:0,data_missing:1,at_risk:2}[b._computed_status]);});
  var missing=metrics.data_missing,exceptions=metrics.at_risk+metrics.off_track,rules=(window.kpiConfigPublished&&window.kpiConfigPublished.targets)||{},statusBasis=rules.critical_override===false?'KPI status uses score thresholds; missing required data still takes precedence.':'KPI status uses the highest-priority indicator status.';
  var objectiveRows=kpiObjectives.map(function(obj){var rows=kpiKPIs.filter(function(k){return k.objective_id===obj.id;}),score=kpiXObjectiveScore(rows),color=score>=95?'#0f8a64':score>=85?'#f59e0b':'#dc2626';return '<div class="kpi-x-objective-row'+(score==null?' no-data':'')+'" data-auris-module-onclick="d0002" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(obj.id)]))+'" style="cursor:pointer"><strong>'+kpiXEsc(obj.name)+'</strong>'+(score==null?'<span class="kpi-x-objective-empty">No reported results</span>':'<span class="kpi-x-bar"><i style="width:'+score+'%;background:'+color+'"></i></span><strong>'+score+'%</strong>')+'</div>';}).join('');
  var priority=attention.slice(0,6).map(function(k,i){
    var due=k.due_date||k.review_date||'',owner=kpiXOwner(k),priorityLabel=k._computed_status==='off_track'?'High':k._computed_status==='data_missing'?'Data needed':'Review';
    var args=encodeURIComponent(JSON.stringify([kpiXEsc(k.id)])),unassigned=owner==='Unassigned',editable=kpiXCanManage()&&(!window.KpiGovernedWorkflow||KpiGovernedWorkflow.canEdit(k));
    var ownerNote=unassigned&&!editable?' · Owner can be assigned when the definition is editable':'';
    return '<div class="kpi-x-priority-row"><span class="kpi-x-priority-rank">'+(i+1)+'</span><span class="kpi-x-priority-summary"><strong>'+kpiXEsc(k.name)+'</strong><small>Owner: '+kpiXEsc(owner)+' · Due: '+kpiXEsc(due||'Not set')+' · Priority: '+priorityLabel+kpiXEsc(ownerNote)+'</small></span><span class="kpi-x-priority-side">'+kpiXStatusHtml(k._computed_status)+'<span class="kpi-x-priority-actions">'+(unassigned&&editable?'<button type="button" class="kpi-x-priority-open" data-kpi-priority-assign="'+kpiXEsc(k.id)+'">Assign</button>':'')+'<button type="button" class="kpi-x-priority-open" data-auris-module-onclick="'+(k._computed_status==='data_missing'?'d0024':'d0003')+'" data-auris-module-args="'+args+'">'+(k._computed_status==='data_missing'?'Update result':'Open KPI')+'</button></span></span></div>';
  }).join('')||'<div class="kpi-x-empty">No KPI currently requires attention.</div>';
  box.innerHTML='<div id="kpi-metrics" class="kpi-x-metrics">'+
    kpiXMetricCard('Overall Achievement',kpiXAchievementText(metrics),missing?kpiXAchievementBasis(metrics)+' · '+missing+' KPI result'+(missing===1?' is':'s are')+' missing':kpiXAchievementBasis(metrics),'all','ti-target-arrow')+
    kpiXMetricCard('On Track',metrics.on_track,'KPIs meeting target','on_track','ti-trending-up')+
    kpiXMetricCard('At Risk',metrics.at_risk,'Within the warning band','at_risk','ti-alert-triangle')+
    kpiXMetricCard('Off Track',metrics.off_track,'Corrective action required','off_track','ti-circle-x')+
    kpiXMetricCard('Data Missing',metrics.data_missing,'Required period not reported','data_missing','ti-help-circle')+'</div>'+
    '<div class="kpi-x-alert"><i class="ti ti-alert-triangle" style="font-size:19px"></i><span><strong>'+(missing?'Performance status cannot yet be confirmed. Results are missing for '+missing+' KPI'+(missing===1?'':'s')+'.':exceptions+' KPI'+(exceptions===1?'':'s')+' Off Track or At Risk.')+'</strong> '+kpiXEsc(statusBasis)+'</span><button class="kpi-x-btn" data-auris-module-onclick="'+(missing?'d0006':'d0004')+'">'+(missing?'Complete Missing Results':'Review Exceptions')+' <i class="ti ti-arrow-right"></i></button></div>'+
    '<div class="kpi-x-grid"><section class="kpi-x-panel"><div class="kpi-x-panel-title">Overall Performance Trend <span class="kpi-x-panel-sub">Actual achievement · target 90%</span></div>'+kpiXTrendSvg()+'</section><section class="kpi-x-panel"><div class="kpi-x-panel-title">Performance by Objective <span class="kpi-x-panel-sub">Average of reported KPI scores</span></div>'+objectiveRows+'</section><section class="kpi-x-panel"><div class="kpi-x-panel-title">Priority Attention</div><div class="kpi-x-priority">'+priority+'</div></section></div>'+
    '<div class="kpi-x-grid two"><section class="kpi-x-panel"><div class="kpi-x-panel-title">Management Interpretation <button class="kpi-x-btn" style="height:29px" data-auris-module-onclick="d0005">Open scorecard</button></div><div style="font-size:12px;line-height:1.6;color:#475569">'+kpiXEsc(kpiXReportingSummary(metrics))+'</div></section><section class="kpi-x-panel"><div class="kpi-x-panel-title">Data Quality</div><div class="kpi-x-quality"><div><strong>'+metrics.scored+'/'+metrics.total+'</strong><span>KPIs with scores</span></div><div><strong style="color:#dc2626">'+missing+'</strong><span>Missing required data</span></div><div><strong>'+kpiXAchievementText(metrics)+'</strong><span>Achievement</span></div></div></section></div>'+kpiXComparisonHtml(5);
  box.querySelectorAll('[data-kpi-priority-assign]').forEach(function(button){button.addEventListener('click',function(){
    var k=kpiKPIs.find(function(item){return String(item.id)===String(button.dataset.kpiPriorityAssign);});
    if(!k||window.KpiGovernedWorkflow&&!KpiGovernedWorkflow.canEdit(k)){kpiXOpenDrawer(button.dataset.kpiPriorityAssign);return;}
    kpiXEditKpi(k.id);
    setTimeout(function(){var modal=document.getElementById('kpi-edit-modal'),owner=document.getElementById('kpi-resp');if(modal&&modal.style.display!=='none'&&owner)owner.focus();},0);
  });});
}
function kpiXRenderScorecard(report){
  var container=document.getElementById('kpi-objectives-container');if(!container)return;
  kpiXCompute();var filtered=report&&report.all?kpiKPIs.slice():kpiXFilteredKpis(),preferences=kpiXColumnPreferences(),columns=KPI_X_COLUMNS.filter(function(column){return preferences[column.key];}),columnCount=columns.length+1;
  var chooser='<div class="kpi-x-table-toolbar"><span><strong>'+filtered.length+'</strong> KPI'+(filtered.length===1?'':'s')+' shown</span><div class="kpi-x-column-control"><button type="button" class="kpi-x-column-button" data-kpi-column-toggle aria-haspopup="true" aria-expanded="false" aria-label="Choose scorecard columns" title="Choose scorecard columns"><i class="ti ti-adjustments-horizontal"></i></button><div class="kpi-x-column-menu" data-kpi-column-menu hidden><strong>Visible columns</strong><small>Objective / KPI / Indicator is always shown</small>'+KPI_X_COLUMNS.map(function(column){return '<label><input type="checkbox" data-kpi-column="'+column.key+'"'+(preferences[column.key]?' checked':'')+'><span>'+kpiXEsc(column.label)+'</span></label>';}).join('')+'</div></div></div>';
  var html=chooser+'<div class="kpi-x-table-wrap"><table class="kpi-x-table"><colgroup><col class="kpi-x-col-name">'+columns.map(function(column){return '<col class="'+column.className+'">';}).join('')+'</colgroup><thead><tr><th>Objective / KPI / Indicator</th>'+columns.map(function(column){return '<th data-kpi-col="'+column.key+'">'+kpiXEsc(column.label)+'</th>';}).join('')+'</tr></thead><tbody>';
  function cells(values){return columns.map(function(column){return '<td data-kpi-col="'+column.key+'">'+values[column.key]+'</td>';}).join('');}
  kpiObjectives.forEach(function(obj){
    var objKpis=filtered.filter(function(k){return String(k.objective_id)===String(obj.id);});if(!objKpis.length)return;
    var objScore=kpiXObjectiveScore(objKpis);
    html+='<tr class="objective"><td colspan="'+columnCount+'"><div class="kpi-x-objective-heading"><span><span class="kpi-x-hierarchy-code">'+kpiXEsc(obj.code||'')+'</span>'+kpiXEsc(obj.name)+' <span class="kpi-x-objective-score'+(objScore==null?' no-data':'')+'">'+(objScore==null?'No reported results':objScore+'%')+'</span></span>'+(kpiXCanManage()?'<button type="button" class="kpi-x-row-edit" data-kpi-edit-objective="'+kpiXEsc(obj.id)+'" aria-label="Edit objective '+kpiXEsc(obj.name)+'" title="Edit objective"><i class="ti ti-pencil"></i></button>':'')+'</div></td></tr>';
    objKpis.forEach(function(k){
      var status=k._computed_status,inds=kpiIndicators.filter(function(ind){return String(ind.kpi_id)===String(k.id);});
      html+='<tr class="kpi-row" data-auris-module-onclick="d0003" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><td><div class="kpi-x-hierarchy kpi"><span class="kpi-x-hierarchy-code">'+kpiXEsc(k.code||'')+'</span><strong>'+kpiXEsc(k.name)+'</strong></div></td>'+cells({type:'<span class="kpi-x-type">KPI</span><small>'+kpiXEsc(k.frequency||'Monthly')+'</small>',target:'—',actual:k._kpiX.score==null?'—':'<strong>'+k._kpiX.score+'%</strong><small>Achievement</small>',variance:'—',trend:'—',owner:'<span class="kpi-x-owner">'+kpiXInitials(kpiXOwner(k))+'</span>'+kpiXEsc(kpiXOwner(k)),status:kpiXStatusHtml(status)})+'</tr>';
      inds.forEach(function(ind){
        var compilationMonth=kpiXCompilationMonth(),dueMonth=kpiXDueMonth(k,compilationMonth,ind.id),snap=dueMonth?kpiXIndicatorSnapshot(ind,dueMonth):{status:'not_due',actual:null,variance:null},latest=kpiXLatestRow(ind.id,dueMonth||compilationMonth),ytd=latest&&latest.ytd!=null?latest.ytd:(latest&&latest.actual),classification=ind.indicator_type||ind.classification||ind.type||'Indicator';
        html+='<tr class="kpi-x-indicator-row" data-auris-module-onclick="d0003" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><td><div class="kpi-x-hierarchy indicator"><span class="kpi-x-hierarchy-code">'+kpiXEsc(ind.code||'•')+'</span><span>'+kpiXEsc(ind.name)+'</span></div></td>'+cells({type:'<span class="kpi-x-type">'+kpiXEsc(classification)+'</span>',target:'<strong>'+kpiXEsc(kpiXTargetText(ind))+'</strong>',actual:snap.actual==null?kpiXEsc(kpiXStatusLabel(snap.status)):'<strong>'+kpiXEsc(kpiXRound(snap.actual,2))+'</strong><small>YTD '+kpiXEsc(ytd==null?'—':kpiXRound(ytd,2))+'</small>',variance:kpiXEsc(kpiXVarianceText(ind,snap)),trend:kpiXSpark(ind),owner:kpiXEsc(kpiXOwner(k)),status:kpiXStatusHtml(snap.status)})+'</tr>';
      });
    });
  });
  html+='</tbody></table></div>';
  if(report)return html;
  container.innerHTML=filtered.length?html:!kpiObjectives.length?'<div class="kpi-x-empty"><strong>No objectives set up for '+kpiXEsc(kpiXSelectedYear())+'.</strong><span>Create the first company objective before adding a KPI.</span>'+(kpiXCanManage()?'<button class="kpi-x-btn primary" data-auris-module-onclick="d0077"><i class="ti ti-plus"></i>New Objective</button>':'<small>Ask an HSE manager or administrator to create an objective.</small>')+'</div>':'<div class="kpi-x-empty">No KPI matches the selected filters.</div>';
  var toggle=container.querySelector('[data-kpi-column-toggle]'),menu=container.querySelector('[data-kpi-column-menu]');
  if(toggle&&menu)toggle.addEventListener('click',function(event){event.stopPropagation();menu.hidden=!menu.hidden;toggle.setAttribute('aria-expanded',String(!menu.hidden));});
  container.querySelectorAll('[data-kpi-column]').forEach(function(input){input.addEventListener('change',function(){preferences[input.getAttribute('data-kpi-column')]=input.checked;kpiXSaveColumnPreferences(preferences);kpiXRenderScorecard();});});
  container.querySelectorAll('[data-kpi-edit-objective]').forEach(function(button){button.addEventListener('click',function(event){event.preventDefault();event.stopPropagation();kpiXEditObjective(button.getAttribute('data-kpi-edit-objective'));});});
}
function kpiXAggregateRows(ind,months){
  var rows=months.map(function(m){return ((kpiMonthlyData[ind.id]||{})[m]);}).filter(Boolean);if(!rows.length)return null;
  var vals=rows.map(function(r){return kpiXNum(r.actual);}).filter(function(v){return v!=null;});if(!vals.length)return null;
  var method=ind.ytd_method||'sum',value=method==='average'?vals.reduce(function(a,b){return a+b;},0)/vals.length:method==='last'?vals[vals.length-1]:method==='max'?Math.max.apply(null,vals):method==='min'?Math.min.apply(null,vals):vals.reduce(function(a,b){return a+b;},0);
  return {actual:kpiXRound(value,2),month:months[months.length-1]};
}
function kpiXCanEnterMonthly(kpi){var governed=window.KpiGovernedWorkflow;return governed&&typeof governed.canEnterMonthly==='function'?governed.canEnterMonthly(kpi):kpiCanEdit();}
function kpiXRenderMonthly(report){
  var table=document.getElementById('kpi-monthly-table'),body=document.getElementById('kpi-monthly-body');if(!table||!body)return;kpiXCompute();
  var period=kpiXState.period,groups=period==='quarterly'?[[1,2,3],[4,5,6],[7,8,9],[10,11,12]]:period==='biannual'?[[1,2,3,4,5,6],[7,8,9,10,11,12]]:period==='annual'?[KPI_X_MONTHS.map(function(_,i){return i+1;})]:KPI_X_MONTHS.map(function(_,i){return [i+1];}),labels=period==='quarterly'?['Q1','Q2','Q3','Q4']:period==='biannual'?['H1','H2']:period==='annual'?['Annual']:KPI_X_MONTHS;
  var reportHead='<tr><th class="kpi-x-sticky-1">Code</th><th class="kpi-x-sticky-2">KPI</th><th class="kpi-x-sticky-3">Measurement Indicator</th><th>Unit</th><th>Direction</th><th>Target</th>'+labels.map(function(x){return '<th style="text-align:center">'+x+'</th>';}).join('')+'<th>YTD</th><th>Variance</th><th>Recorded trend</th><th>Status</th><th>Actions</th></tr>';
  if(!report)table.querySelector('thead').innerHTML=reportHead;
  var reportKpis=report&&report.all?kpiKPIs.slice():kpiXFilteredKpis(),html='',monthNow=kpiXReportingMonth(),compilationMonth=kpiXCompilationMonth();
  kpiObjectives.forEach(function(obj){var rows=reportKpis.filter(function(k){return String(k.objective_id)===String(obj.id);});if(!rows.length)return;html+='<tr><td colspan="'+(11+groups.length)+'" style="background:#eff8f5!important;color:#087252;font-weight:800">'+kpiXEsc((obj.code||'')+'. '+obj.name)+'</td></tr>';rows.forEach(function(k){var inds=kpiIndicators.filter(function(ind){return String(ind.kpi_id)===String(k.id);});inds.forEach(function(ind,index){var currentDueMonth=kpiXDueMonth(k,compilationMonth,ind.id),current=currentDueMonth?kpiXIndicatorSnapshot(ind,currentDueMonth):{status:'not_due',actual:null,variance:null},direction=kpiXDirection(ind);html+='<tr data-kpi-id="'+kpiXEsc(k.id)+'"><td class="kpi-x-sticky-1">'+(index===0?kpiXEsc(k.code||''):'')+'</td><td class="kpi-x-sticky-2">'+(index===0?'<strong>'+kpiXEsc(k.name)+'</strong>':'')+'</td><td class="kpi-x-sticky-3">'+kpiXEsc(ind.name)+'</td><td>'+kpiXEsc(ind.unit||'count')+'</td><td>'+direction.arrow+'</td><td><strong>'+kpiXEsc(kpiXTargetText(ind))+'</strong></td>';
      groups.forEach(function(months){var lastMonth=months[months.length-1],annualMonth=kpiXIsAnnual(k)?kpiXAnnualEntryMonth(ind.id,k):0,dueMonths=months.filter(function(m){return kpiXIsAnnual(k)?m===annualMonth:kpiXIsDue(k,m);}),entryMonth=dueMonths.length?dueMonths[dueMonths.length-1]:lastMonth,future=!dueMonths.length||entryMonth>monthNow,open=!future&&entryMonth>compilationMonth,applicable=dueMonths.length>0,row=applicable?(period==='monthly'?((kpiMonthlyData[ind.id]||{})[entryMonth]):kpiXAggregateRows(ind,months)):null,evaluation=!applicable?{status:'not_due'}:row?kpiXEvaluate(ind,row.actual,(kpiXPreviousRow(ind.id,months[0])||{}).actual):{status:future?'not_due':open?'in_progress':'data_missing'};var text=!applicable?'N/A':future?'Not Due':row?kpiXRound(row.actual,2):open?'In Progress':'No Data',editable=applicable&&!future&&dueMonths.length===1&&kpiXCanEnterMonthly(k);html+='<td class="kpi-x-cell '+evaluation.status+(editable?' editable':'')+'" '+(editable?'role="button" tabindex="0" data-kpi-month-entry="true" data-indicator-id="'+kpiXEsc(ind.id)+'" data-kpi-id="'+kpiXEsc(k.id)+'" data-month="'+entryMonth+'" aria-label="Enter '+(kpiXIsAnnual(k)?'annual':kpiXFrequency(k)==='biannual'?'twice yearly':'monthly')+' data for '+kpiXEsc(ind.name)+', '+kpiXEsc(labels[groups.indexOf(months)])+'"':'')+'>'+kpiXEsc(text)+'</td>';});
      var latest=kpiXLatestRow(ind.id,compilationMonth),ytd=latest&&latest.ytd!=null?latest.ytd:(latest&&latest.actual);html+='<td><strong>'+(ytd==null?'—':kpiXEsc(kpiXRound(ytd,2)))+'</strong></td><td>'+kpiXEsc(kpiXVarianceText(ind,current))+'</td><td>'+kpiXSpark(ind)+'</td><td>'+kpiXStatusHtml(current.status)+'</td><td><button class="kpi-x-icon-btn" data-auris-module-onclick="d0003" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><i class="ti ti-dots"></i></button></td></tr>';});});});
  if(report)return '<table class="kpi-x-monthly-report"><thead>'+reportHead+'</thead><tbody>'+html+'</tbody></table>';
  body.innerHTML=html||'<tr><td colspan="20" class="kpi-x-empty">No KPI data is available.</td></tr>';
  kpiXRenderCycleBanner();
}
function kpiXActivateMonthlyEntry(event){
  var cell=event.target&&event.target.closest?event.target.closest('[data-kpi-month-entry="true"]'):null;if(!cell)return;
  if(event.type==='keydown'&&event.key!=='Enter'&&event.key!==' ')return;
  if(event.type==='keydown')event.preventDefault();
  kpiOpenEntry(cell.getAttribute('data-indicator-id'),cell.getAttribute('data-kpi-id'),Number(cell.getAttribute('data-month')));
}
function kpiXInstallMonthlyInteractions(){
  var table=document.getElementById('kpi-monthly-table');if(!table)return;
  var scroll=table.parentElement;if(scroll){scroll.classList.add('kpi-x-month-scroll');scroll.setAttribute('tabindex','0');scroll.setAttribute('aria-label','Monthly KPI data table. Scroll vertically or horizontally to view all periods.');}
  if(table.dataset.kpiMonthEntryBound)return;table.dataset.kpiMonthEntryBound='true';
  table.addEventListener('click',kpiXActivateMonthlyEntry);table.addEventListener('keydown',kpiXActivateMonthlyEntry);
}
function kpiXRenderCycleBanner(){
  var host=document.getElementById('kpi-x-cycle');if(!host)return;var month=kpiXReportingMonth()||1,dueIndicators=kpiIndicators.filter(function(ind){var k=kpiKPIs.find(function(item){return String(item.id)===String(ind.kpi_id);});return kpiXIsDue(k,month);}),total=dueIndicators.length,complete=dueIndicators.filter(function(ind){var k=kpiKPIs.find(function(item){return String(item.id)===String(ind.kpi_id);}),resultMonth=kpiXIsAnnual(k)?kpiXAnnualRecordedMonth(ind.id):month;return !!(resultMonth&&((kpiMonthlyData[ind.id]||{})[resultMonth]));}).length,pct=total?Math.round(complete/total*100):100,missing=Math.max(0,total-complete);
  host.innerHTML='<i class="ti ti-info-circle"></i><strong>'+KPI_X_MONTHS[month-1]+' '+kpiXSelectedYear()+' reporting cycle</strong><span>'+complete+' of '+total+' indicators completed</span><span>• '+missing+' pending</span><span class="kpi-x-cycle-progress"><i style="width:'+pct+'%"></i></span><strong>'+pct+'%</strong><button class="kpi-x-btn" style="height:29px;margin-left:auto" data-auris-module-onclick="d0006">Review overdue</button>';
}
function kpiXRenderActions(){
  var host=document.getElementById('kpi-x-actions-view');if(!host)return;kpiXCompute();var affected=kpiKPIs.filter(function(k){return ['at_risk','off_track'].indexOf(k._computed_status)>=0;});host.innerHTML='<div class="kpi-x-panel"><div class="kpi-x-panel-title">KPI Recovery & Improvement Actions <span class="kpi-x-panel-sub">Uses the existing Master Action Plan workflow</span></div>'+ (affected.length?affected.map(function(k){return '<div class="kpi-x-priority-row"><span class="kpi-x-priority-rank"><i class="ti ti-alert-triangle"></i></span><span><strong>'+kpiXEsc(k.name)+'</strong><small style="display:block;color:#64748b">Owner: '+kpiXEsc(kpiXOwner(k))+' · '+kpiXStatusLabel(k._computed_status)+'</small></span><button class="kpi-x-btn primary" style="height:31px" data-auris-module-onclick="d0007" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><i class="ti ti-plus"></i>Create Action</button></div>';}).join(''):'<div class="kpi-x-empty">No KPI currently requires a recovery action.</div>')+'</div>';
}
function kpiXRenderReportsBase(){
  var host=document.getElementById('kpi-x-reports-view');if(!host)return;var m=kpiXMetrics(),month=kpiXCompilationMonth(),basis=month?'Compiled through '+KPI_X_MONTHS[month-1]+' '+kpiXSelectedYear():'No compiled month in '+kpiXSelectedYear();host.innerHTML='<div class="kpi-x-grid two"><section class="kpi-x-panel"><div class="kpi-x-panel-title">Management Performance Report</div><p style="font-size:12px;color:#475569;line-height:1.6">Print the scorecard, follow-up table or year-on-year comparison separately, with company branding and reporting scope. CSV actuals, variance and status use the same compiled period as the scorecard.</p><p class="kpi-x-csv-note" style="font-size:12px;color:#475569;line-height:1.6">CSV text that could be read as a formula receives a leading tab; saved KPI data is unchanged. Behaviour varies between spreadsheet applications. Keep that prefix when importing or re-saving the file.</p><p class="kpi-x-report-basis" style="font-size:12px;color:#475569;line-height:1.6"><strong>'+kpiXEsc(basis)+'</strong>. Raw recorded trend charts can include open or future recorded periods.</p><div style="display:flex;gap:8px;flex-wrap:wrap"><button class="kpi-x-btn primary" data-auris-module-onclick="d0008"><i class="ti ti-printer"></i>Print options</button><button type="button" class="kpi-x-btn" data-kpi-print="scorecard">Print scorecard</button><button type="button" class="kpi-x-btn" data-kpi-print="monthly">Print follow-up</button><button type="button" class="kpi-x-btn" data-kpi-print="comparison">Print comparison</button><button class="kpi-x-btn" data-auris-module-onclick="d0009"><i class="ti ti-download"></i>Export CSV</button></div></section><section class="kpi-x-panel"><div class="kpi-x-panel-title">Year Summary <span class="kpi-x-panel-sub">'+kpiXEsc(kpiXAchievementBasis(m))+'</span></div><div class="kpi-x-quality"><div><strong>'+kpiXAchievementText(m)+'</strong><span>Achievement</span></div><div><strong>'+m.on_track+'</strong><span>On Track</span></div><div><strong style="color:#dc2626">'+m.off_track+'</strong><span>Off Track</span></div></div></section></div>';
}
function kpiXRenderReports(){
  kpiXRenderReportsBase();
  var host=document.getElementById('kpi-x-reports-view'),comparison=kpiXComparisonHtml();if(host&&comparison)host.innerHTML+=comparison;
}
function kpiXRenderConfig(){
  var host=document.getElementById('kpi-x-config-view');if(!host)return;
  var wasRetryFocused=!!document.activeElement&&document.activeElement===host.querySelector('[data-kpi-config-retry]');
  function visible(){var page=document.getElementById('page-kpi');return document.getElementById('kpi-x-config-view')===host&&!host.hidden&&(!host.style||host.style.display!=='none')&&(!page||!page.hidden&&(!page.style||page.style.display!=='none'));}
  if(typeof window.kpiConfigRender==='function'){
    try{
      window.kpiConfigRender();
      if(wasRetryFocused&&visible()){var heading=host.querySelector('h2,h3');if(heading){heading.setAttribute('tabindex','-1');heading.focus({preventScroll:true});}}
      return;
    }catch(e){/* Display a local recovery state without exposing raw error details. */}
  }
  host.innerHTML='<section class="kpi-x-panel kpi-x-empty kpi-x-config-unavailable"><div role="alert"><h2>Configuration editor unavailable</h2><p>The configuration editor could not be displayed. Its controls are unavailable in this view.</p></div><p>Retrying only tries to display the editor. It does not save, validate or publish settings.</p><p>If this continues, finish any other unsaved work before reloading the application.</p><button type="button" class="kpi-x-btn" data-kpi-config-retry>Retry editor</button></section>';
  var retry=host.querySelector('[data-kpi-config-retry]');
  if(retry){retry.addEventListener('click',function(){if(visible()&&host.contains(retry))kpiXRenderConfig();});if(wasRetryFocused&&visible())retry.focus({preventScroll:true});}
}
function kpiXRefreshCreationActions(){var allowed=typeof isMgr==='function'&&isMgr(),objective=document.getElementById('kpi-x-new-objective'),kpi=document.getElementById('kpi-x-new-kpi'),importPdf=document.getElementById('kpi-x-import-pdf');if(objective)objective.hidden=!allowed;if(importPdf)importPdf.hidden=!allowed;if(kpi){kpi.disabled=!allowed||!kpiObjectives.length;kpi.title=!allowed?'Only authorised managers and administrators can create KPIs.':!kpiObjectives.length?'Create an objective before adding a KPI.':'Create KPI';}}
function kpiXRefreshHeader(){var label=document.getElementById('kpi-co-label');if(label)label.textContent='Company performance';kpiXRefreshCreationActions();}
function kpiXOpenNewObjective(){if(!(typeof isMgr==='function'&&isMgr())){if(typeof toast==='function')toast('Only authorised managers and administrators can create objectives.',false);return;}if(typeof openObjModal!=='function'){if(typeof toast==='function')toast('The objective editor is unavailable. Refresh the page and try again.',false);return;}if(openObjModal(null)===false)return;var year=document.getElementById('obj-year');if(year)year.value=String(kpiXSelectedYear());}
function kpiXOpenNewKpi(){if(!(typeof isMgr==='function'&&isMgr())){if(typeof toast==='function')toast('Only authorised managers and administrators can create KPIs.',false);return;}if(!kpiObjectives.length){if(typeof toast==='function')toast('Create an objective before adding a KPI.',false);kpiXOpenNewObjective();return;}openKpiAddModal();}
function kpiXEditObjective(objectiveId){if(!kpiXCanManage()){if(typeof toast==='function')toast('Only authorised managers and administrators can edit objectives.',false);return;}if(typeof openObjModal!=='function'){if(typeof toast==='function')toast('The objective editor is unavailable. Refresh the page and try again.',false);return;}openObjModal(objectiveId);}
function kpiXEditKpi(kpiId){if(!kpiXCanManage()){if(typeof toast==='function')toast('Only authorised managers and administrators can edit KPIs.',false);return;}var k=kpiKPIs.find(function(item){return String(item.id)===String(kpiId);});if(!k||typeof openKpiAddModal!=='function'){if(typeof toast==='function')toast('The KPI editor is unavailable. Refresh the page and try again.',false);return;}var drawer=document.getElementById('kpi-x-drawer');if(drawer)drawer.remove();openKpiAddModal(k.id,k.objective_id);}
function kpiXRenderAll(){kpiXRefreshHeader();kpiXRefreshFilters();kpiXRenderDashboard();kpiXRenderScorecard();kpiXRenderMonthly();kpiXRenderActions();kpiXRenderReports();kpiXRenderConfig();}
function kpiXSwitchTab(tab){
  kpiXState.tab=tab;sessionStorage.setItem('auris-kpi-active-tab',tab);document.querySelectorAll('#page-kpi .kpi-x-view').forEach(function(view){var active=view.getAttribute('data-kpi-view')===tab;view.hidden=!active;view.style.display=active?'block':'none';});document.querySelectorAll('#page-kpi .kpi-tab').forEach(function(btn){btn.classList.toggle('active',btn.getAttribute('data-tab')===tab);});var title=document.querySelector('#page-kpi .kpi-x-title'),label={dashboard:'Dashboard',scorecard:'KPI Scorecard',monthly:'Monthly Follow-up',actions:'Action Plans',reports:'Reports',configuration:'Configuration'}[tab]||'KPI Scorecard';if(title)title.textContent='Objectives & KPIs / '+label;var filters=document.getElementById('kpi-x-filters'),importPdf=document.getElementById('kpi-x-import-pdf'),newObjective=document.getElementById('kpi-x-new-objective'),newKpi=document.getElementById('kpi-x-new-kpi'),submit=document.getElementById('kpi-x-submit-month'),exportButton=document.getElementById('kpi-x-export'),showCreate=['dashboard','scorecard'].indexOf(tab)>=0;if(filters)filters.style.display=['scorecard','monthly'].indexOf(tab)>=0?'grid':'none';if(importPdf)importPdf.style.display=showCreate?'':'none';if(newObjective)newObjective.style.display=showCreate?'':'none';if(newKpi)newKpi.style.display=showCreate?'':'none';if(submit){submit.style.display=tab==='monthly'?'':'none';submit.innerHTML='<i class="ti ti-circle-check"></i>Review month';}if(exportButton)exportButton.style.display=['dashboard','scorecard','reports'].indexOf(tab)>=0?'':'none';kpiXRefreshHeader();
  if(tab==='dashboard')kpiXRenderDashboard();else if(tab==='scorecard')kpiXRenderScorecard();else if(tab==='monthly')kpiXRenderMonthly();else if(tab==='actions')kpiXRenderActions();else if(tab==='reports')kpiXRenderReports();else if(tab==='configuration')kpiXRenderConfig();
}
function kpiXInstall(){
  var page=document.getElementById('page-kpi');if(!page||page.dataset.kpiXInstalled)return;page.dataset.kpiXInstalled='1';page.classList.add('kpi-x-page');
  var header=page.querySelector('.kpi-page-header'),tabs=page.querySelector('.kpi-tab')&&page.querySelector('.kpi-tab').parentElement,metrics=document.getElementById('kpi-metrics'),overview=document.getElementById('kpi-tab-overview'),monthly=document.getElementById('kpi-tab-monthly');if(!header||!tabs||!overview||!monthly)return;
  var selectedYear=(document.getElementById('year-sel')&&document.getElementById('year-sel').value)||String(new Date().getFullYear());
  header.className='kpi-x-header';header.innerHTML='<div><div class="kpi-x-title">Objectives & KPIs</div><div class="kpi-x-company" id="kpi-co-label"></div></div><div class="kpi-x-actions"><select id="year-sel" aria-label="Reporting year" data-auris-module-onchange="d0010" style="height:38px;border:1px solid #d9e1ea;border-radius:9px;padding:0 10px;background:#fff"><option>2024</option><option>2025</option><option>2026</option><option>2027</option><option>2028</option></select><button id="kpi-x-new-kpi" class="kpi-x-btn primary" data-auris-module-onclick="d0011"><i class="ti ti-plus"></i>New KPI</button><details class="kpi-x-more"><summary class="kpi-x-btn"><i class="ti ti-dots"></i>More</summary><div class="kpi-x-more-menu"><button type="button" class="kpi-x-btn" data-kpi-print="auto"><i class="ti ti-printer"></i>Print reports</button><button id="kpi-x-import-pdf" class="kpi-x-btn" type="button"><i class="ti ti-file-upload"></i>Import PDF</button><button id="kpi-x-new-objective" class="kpi-x-btn" data-auris-module-onclick="d0077"><i class="ti ti-target-arrow"></i>New Objective</button><button id="kpi-x-submit-month" class="kpi-x-btn" data-auris-module-onclick="d0012"><i class="ti ti-circle-check"></i>Review month</button><button id="kpi-x-export" class="kpi-x-btn" data-auris-module-onclick="d0009"><i class="ti ti-download"></i>Export Report</button></div></details></div>';document.getElementById('year-sel').value=selectedYear;
  var filter=document.createElement('div');filter.id='kpi-x-filters';filter.className='kpi-x-filters';filter.setAttribute('aria-label','KPI filters');filter.innerHTML='<div class="kpi-x-field"><label for="kpi-x-search">Search</label><input id="kpi-x-search" placeholder="Search KPIs..." data-auris-module-oninput="d0013"></div><div class="kpi-x-field"><label for="kpi-x-objective">Objective</label><select id="kpi-x-objective" data-auris-module-onchange="d0014"><option value="all">All Objectives</option></select></div><div class="kpi-x-field"><label for="kpi-x-owner">KPI Owner</label><select id="kpi-x-owner" data-auris-module-onchange="d0015"><option value="all">All KPI Owners</option></select></div><div class="kpi-x-field"><label for="kpi-x-status">Status</label><select id="kpi-x-status" data-auris-module-onchange="d0016"><option value="all">All Statuses</option><option value="attention">Needs attention (Off Track / At Risk / Data Missing)</option><option value="on_track">On Track</option><option value="at_risk">At Risk</option><option value="off_track">Off Track</option><option value="data_missing">Data Missing</option></select></div><div class="kpi-x-field"><label for="kpi-x-frequency">Frequency</label><select id="kpi-x-frequency" data-auris-module-onchange="d0017"><option value="all">All Frequencies</option><option value="monthly">Monthly</option><option value="quarterly">Quarterly</option><option value="biannual">Twice yearly</option><option value="annual">Annual</option></select></div><button class="kpi-x-btn" data-auris-module-onclick="d0018"><i class="ti ti-refresh"></i>Reset</button>';
  tabs.className='kpi-x-tabs';tabs.innerHTML=[['dashboard','Dashboard'],['scorecard','KPI Scorecard'],['monthly','Monthly Follow-up'],['actions','Action Plans'],['reports','Reports'],['configuration','Configuration']].map(function(item){return '<button class="kpi-tab" data-tab="'+item[0]+'" data-auris-module-onclick="d0019" data-auris-module-args="'+encodeURIComponent(JSON.stringify([item[0]]))+'">'+item[1]+'</button>';}).join('');
  if(metrics)metrics.remove();
  var dashboard=document.createElement('div');dashboard.id='kpi-x-dashboard';dashboard.className='kpi-x-view';dashboard.setAttribute('data-kpi-view','dashboard');tabs.insertAdjacentElement('afterend',dashboard);
  tabs.insertAdjacentElement('afterend',filter);
  overview.classList.add('kpi-x-view');overview.setAttribute('data-kpi-view','scorecard');monthly.classList.add('kpi-x-view');monthly.setAttribute('data-kpi-view','monthly');
  var monthlyCard=monthly.querySelector('.card');if(monthlyCard){var oldHead=monthlyCard.firstElementChild;if(oldHead)oldHead.remove();var cycle=document.createElement('div');cycle.id='kpi-x-cycle';cycle.className='kpi-x-cycle';monthlyCard.insertAdjacentElement('beforebegin',cycle);var toolbar=document.createElement('div');toolbar.className='kpi-x-month-toolbar';toolbar.innerHTML='<div><strong>Monthly Data Entry & Validation — <span id="kpi-monthly-year">'+kpiXSelectedYear()+'</span></strong><small style="display:block;color:#64748b;margin-top:2px">Select a single due reporting period to enter its value. Summaries covering several due periods are read only; use Monthly for each entry.</small></div><div class="kpi-x-period"><button class="active" data-period="monthly" data-auris-module-onclick="d0020">Monthly</button><button data-period="quarterly" data-auris-module-onclick="d0021">Quarterly</button><button type="button" data-period="biannual">Twice yearly</button><button data-period="annual" data-auris-module-onclick="d0022">Annual</button></div>';toolbar.querySelector('[data-period="biannual"]').addEventListener('click',function(){kpiXSetPeriod('biannual',this);});monthlyCard.insertAdjacentElement('afterbegin',toolbar);var workflow=document.createElement('div');workflow.className='kpi-x-workflow';workflow.innerHTML='<span class="active"><i class="ti ti-shield-check"></i>Governed per KPI</span><span>Use Review month for result approval. Open a KPI for its separate definition workflow.</span>';monthlyCard.appendChild(workflow);}
  [['kpi-x-actions-view','actions'],['kpi-x-reports-view','reports'],['kpi-x-config-view','configuration']].forEach(function(item){var el=document.createElement('div');el.id=item[0];el.className='kpi-x-view';el.setAttribute('data-kpi-view',item[1]);monthly.insertAdjacentElement('afterend',el);});
  kpiXInstallMonthlyInteractions();kpiXEnhanceEntryModal();kpiXEnhanceKpiModal();var savedTab=sessionStorage.getItem('auris-kpi-active-tab');kpiXSwitchTab(['dashboard','scorecard','monthly','actions','reports','configuration'].indexOf(savedTab)>=0?savedTab:'scorecard');
}
function kpiXEnhanceEntryModal(){
  var modal=document.getElementById('kpi-entry-modal'),comment=document.getElementById('entry-comment'),actual=document.getElementById('entry-actual');if(!modal||!comment||document.getElementById('entry-root-cause'))return;var label=comment.parentElement&&comment.parentElement.querySelector('label');if(label)label.textContent='Performance explanation';comment.placeholder='Explain the result and factors affecting performance...';if(actual&&actual.parentElement)actual.parentElement.insertAdjacentHTML('beforebegin','<div class="kpi-x-annual-period" id="kpi-x-annual-period" hidden><label class="form3label" for="kpi-x-annual-month">Reporting month</label><select id="kpi-x-annual-month"></select><small id="kpi-x-annual-month-note"></small></div>');comment.parentElement.insertAdjacentHTML('afterend','<div class="kpi-x-exception-fields"><div><label class="form3label" for="entry-root-cause">Root cause</label><textarea id="entry-root-cause" placeholder="What caused this result?"></textarea></div><div><label class="form3label" for="entry-evidence">Evidence reference</label><input type="text" id="entry-evidence" placeholder="Document, inspection, incident or action reference"></div></div><div class="kpi-x-preview" id="kpi-x-entry-preview"><div>Target<strong>—</strong></div><div>Variance<strong>—</strong></div><div>Status<strong>—</strong></div></div>');
}
function kpiXPlannedMonthCount(frequency){return {quarterly:4,biannual:2,annual:1}[String(frequency||'').toLowerCase()]||0;}
function kpiXDefaultPlannedMonths(frequency){return {quarterly:[3,6,9,12],biannual:[6,12],annual:[12]}[String(frequency||'').toLowerCase()]||[];}
function kpiXSelectedPlannedMonths(){return Array.from(document.querySelectorAll('#kpi-x-planned-months input:checked')).map(function(input){return parseInt(input.value,10);}).sort(function(a,b){return a-b;});}
function kpiXSetPlannedMonths(months){
  var selected=Array.isArray(months)?months.map(Number):[];
  document.querySelectorAll('#kpi-x-planned-months input').forEach(function(input){input.checked=selected.indexOf(parseInt(input.value,10))>=0;});
  kpiXRenderPlannedMonthControl(false);
}
function kpiXRenderPlannedMonthControl(reset){
  var frequency=document.getElementById('kpi-freq'),host=document.getElementById('kpi-x-planned-months'),note=document.getElementById('kpi-x-planned-month-note');if(!frequency||!host)return;
  var expected=kpiXPlannedMonthCount(frequency.value);host.hidden=!expected;
  if(reset&&expected)kpiXSetPlannedMonths(kpiXDefaultPlannedMonths(frequency.value));
  var selected=kpiXSelectedPlannedMonths();
  if(note)note.textContent=expected?(selected.length+' of '+expected+' due month'+(expected===1?'':'s')+' selected. Only these months accept results; missed due months remain editable.'):'Monthly KPIs accept a result every month.';
}
function kpiXPlannedMonthsValue(frequency){
  var expected=kpiXPlannedMonthCount(frequency);if(!expected)return [];
  var selected=kpiXSelectedPlannedMonths();
  if(selected.length!==expected)throw new Error('Select exactly '+expected+' planned reporting month'+(expected===1?'':'s')+' for this KPI frequency.');
  return selected;
}
function kpiXEnhanceKpiModal(){
  var modal=document.getElementById('kpi-edit-modal'),status=document.getElementById('kpi-status'),frequency=document.getElementById('kpi-freq');if(!modal||!status)return;
  status.disabled=true;status.title='Status is calculated from indicator results';var label=status.parentElement&&status.parentElement.querySelector('label');if(label)label.textContent='Calculated status';
  if(frequency&&!frequency.querySelector('option[value="biannual"]'))frequency.querySelector('option[value="annual"]')?.insertAdjacentHTML('beforebegin','<option value="biannual">Twice yearly</option>');
  if(frequency&&!document.getElementById('kpi-x-planned-months')){
    var frequencyRow=frequency.closest('.form3row')||frequency.parentElement;
    frequencyRow.insertAdjacentHTML('afterend','<fieldset id="kpi-x-planned-months" class="kpi-x-planned-months" hidden><legend>Planned reporting months</legend><div>'+KPI_X_MONTHS.map(function(month,index){return '<label><input type="checkbox" value="'+(index+1)+'"><span>'+month+'</span></label>';}).join('')+'</div><small id="kpi-x-planned-month-note"></small></fieldset>');
    frequency.addEventListener('change',function(){kpiXRenderPlannedMonthControl(true);});
    document.getElementById('kpi-x-planned-months').addEventListener('change',function(){kpiXRenderPlannedMonthControl(false);});
  }
  if(!document.getElementById('kpi-description')){
    var row=status.closest('.form3row')||status.parentElement;
    row.insertAdjacentHTML('afterend','<section class="kpi-x-editor-meta" aria-label="KPI details and governance"><label class="full">Description<textarea id="kpi-description" maxlength="4000" placeholder="Purpose, scope and expected outcome"></textarea></label><label>Data provider<select id="kpi-data-provider"><option value="">Select person...</option></select></label><label>Data source<select id="kpi-data-source" required><option value="">Select data source...</option><option value="Manual">Manual entry</option><option value="AURIS module">AURIS module</option><option value="Evidence / document">Evidence / document</option></select></label><label>Reviewer<select id="kpi-reviewer"><option value="">Select person...</option></select></label><label>Approver<select id="kpi-approver"><option value="">Select person...</option></select></label><label class="full">Approval state<input id="kpi-approval-status" value="draft" readonly aria-readonly="true"><small>Read-only here. Submission, review and approval will be controlled by the governed KPI workflow.</small></label><div id="kpi-x-editor-draft-note" class="kpi-x-editor-draft-note full" hidden></div></section>');
  }
  if(!modal.dataset.kpiDraftBound){
    modal.dataset.kpiDraftBound='true';
    modal.addEventListener('input',kpiXCaptureEditorDraft);
    modal.addEventListener('change',kpiXCaptureEditorDraft);
    modal.addEventListener('click',function(){setTimeout(kpiXCaptureEditorDraft,0);});
  }
}
async function kpiXRefreshEditorPeople(){
  var modal=document.getElementById('kpi-edit-modal'),context=modal&&modal._kpiDefinitionContext;
  var ids=['kpi-resp','kpi-data-provider','kpi-reviewer','kpi-approver'];
  var selects=ids.map(function(id){return document.getElementById(id);}).filter(function(el){return el&&el.tagName==='SELECT';});
  if(!selects.length)return;
  var selected={};selects.forEach(function(el){selected[el.id]=el.value;el.disabled=true;el.setAttribute('aria-busy','true');});
  if(window.KpiEditorDrafts)KpiEditorDrafts.refresh(modal);
  try{
    if(typeof loadPeopleCache==='function')await loadPeopleCache();
    if(context&&typeof kpiDefinitionCheckContext==='function')kpiDefinitionCheckContext(context);
    if(typeof fillPplDrops==='function')fillPplDrops();
  }catch(error){
    console.warn('KPI person selectors could not be refreshed:',error);
  }finally{
    if(context&&modal._kpiDefinitionContext!==context)return;
    if(context){try{kpiDefinitionCheckContext(context);}catch(error){return;}}
    var available=typeof tenantPeople==='function'?tenantPeople():[];
    selects.forEach(function(el){
      var value=selected[el.id]||'';
      if(value&&typeof setSelectValueWithFallback==='function')setSelectValueWithFallback(el.id,value);
      else el.value=value;
      if(!available.length&&!value){var option=document.createElement('option');option.value='';option.textContent='No active people available for this company';option.disabled=true;option.selected=true;el.innerHTML='';el.appendChild(option);}
      el.disabled=!!(modal&&(modal._kpiDefinitionBusy||modal._kpiDefinitionWritten||modal._editorDraft?.draft.candidate()));el.removeAttribute('aria-busy');
      el.title=available.length?'Select an active person for this company':'Add or activate a person in the People module first';
    });
    if(window.KpiEditorDrafts)KpiEditorDrafts.refresh(modal);
  }
}
function kpiXEditorDraftKey(kpiId){
  var company='company',user='user';try{company=typeof ccid==='function'?(ccid()||company):(prof&&prof.company_id)||company;}catch(e){}try{user=(prof&&prof.id)||user;}catch(e){}
  return 'auris-kpi-editor-draft:'+company+':'+user+':'+kpiXSelectedYear()+':'+(kpiId||'new');
}
function kpiXCaptureEditorDraft(){if(window.KpiEditorDrafts)KpiEditorDrafts.capture(document.getElementById('kpi-edit-modal'));}
function kpiXRestoreEditorDraft(kpiId){if(window.KpiEditorDrafts)KpiEditorDrafts.begin(document.getElementById('kpi-edit-modal'));}
function kpiXClearEditorDraft(kpiId){try{var key=kpiXEditorDraftKey(kpiId);sessionStorage.removeItem(key);sessionStorage.removeItem(key+':'+(typeof activeRole==='function'?String(activeRole()):''));}catch(e){}}
function kpiXOpenDrawerLegacy(kpiId){
  var k=kpiKPIs.find(function(x){return String(x.id)===String(kpiId);});if(!k)return;var old=document.getElementById('kpi-x-drawer');if(old)old.remove();var month=kpiXReportingMonth(),snapshot=kpiXKpiSnapshot(k,month),inds=kpiIndicators.filter(function(ind){return ind.kpi_id===k.id;});var drawer=document.createElement('div');drawer.id='kpi-x-drawer';drawer.className='kpi-x-drawer';drawer.onclick=function(e){if(e.target===drawer)drawer.remove();};drawer.innerHTML='<section class="kpi-x-drawer-card"><header class="kpi-x-drawer-head"><div><small style="color:#0f8a64;font-weight:800">'+kpiXEsc(k.code||'KPI')+'</small><h3>'+kpiXEsc(k.name)+'</h3><div style="margin-top:7px">'+kpiXStatusHtml(snapshot.status)+'</div></div><button class="kpi-x-icon-btn" data-auris-module-onclick="d0023"><i class="ti ti-x"></i></button></header><div class="kpi-x-drawer-body"><h4>Details</h4><div class="kpi-x-kv"><span>Description</span><span>'+kpiXEsc(k.description||k.purpose||'No description provided')+'</span></div><div class="kpi-x-kv"><span>KPI Owner</span><span>'+kpiXEsc(kpiXOwner(k))+'</span></div><div class="kpi-x-kv"><span>Data provider</span><span>'+kpiXEsc(k.data_owner||k.data_provider||'Not assigned')+'</span></div><div class="kpi-x-kv"><span>Frequency</span><span>'+kpiXEsc(k.frequency||'Monthly')+'</span></div><div class="kpi-x-kv"><span>Data source</span><span>'+kpiXEsc(k.data_source||'Manual / linked module not configured')+'</span></div><h4>Measurement Indicators</h4>'+inds.map(function(ind){var dueMonth=kpiXDueMonth(k,month,ind.id),snap=dueMonth?kpiXIndicatorSnapshot(ind,dueMonth):{status:'not_due',actual:null};return '<div style="padding:10px;border:1px solid #e2e8f0;border-radius:8px;margin-bottom:8px"><strong style="font-size:12px">'+kpiXEsc(ind.name)+'</strong><div class="kpi-x-kv"><span>Target</span><span>'+kpiXEsc(kpiXTargetText(ind))+'</span></div><div class="kpi-x-kv"><span>Current result</span><span>'+(snap.actual==null?kpiXStatusLabel(snap.status):kpiXEsc(snap.actual+' '+(ind.unit||'')))+'</span></div><div class="kpi-x-kv"><span>Status</span><span>'+kpiXStatusLabel(snap.status)+'</span></div>'+kpiXSpark(ind)+'</div>';}).join('')+'<h4>Governance</h4><div class="kpi-x-kv"><span>Reviewer</span><span>'+kpiXEsc(k.reviewer||'Not assigned')+'</span></div><div class="kpi-x-kv"><span>Approver</span><span>'+kpiXEsc(k.approver||'Not assigned')+'</span></div><div class="kpi-x-kv"><span>Approval state</span><span>'+kpiXEsc(k.approval_status||'Draft')+'</span></div></div><footer class="kpi-x-drawer-actions"><button class="kpi-x-btn primary" data-auris-module-onclick="d0024" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><i class="ti ti-chart-bar"></i>Open Monthly Data</button>'+(['at_risk','off_track'].indexOf(snapshot.status)>=0?'<button class="kpi-x-btn" data-auris-module-onclick="d0007" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><i class="ti ti-plus"></i>Create Action</button>':'')+'</footer></section>';document.body.appendChild(drawer);
}
function kpiXOpenDrawer(kpiId){
  var k=kpiKPIs.find(function(item){return String(item.id)===String(kpiId);});if(!k)return;
  var old=document.getElementById('kpi-x-drawer');if(old)old.remove();
  var month=kpiXReportingMonth(),snapshot=kpiXKpiSnapshot(k,month),inds=kpiIndicators.filter(function(ind){return String(ind.kpi_id)===String(k.id);}),drawer=document.createElement('div');
  drawer.id='kpi-x-drawer';drawer.className='kpi-x-drawer';
  drawer.innerHTML='<section class="kpi-x-drawer-card" role="dialog" aria-modal="true" aria-label="KPI details"><header class="kpi-x-drawer-head"><div><small style="color:#0f8a64;font-weight:800">'+kpiXEsc(k.code||'KPI')+'</small><h3>'+kpiXEsc(k.name)+'</h3><div style="margin-top:7px">'+kpiXStatusHtml(snapshot.status)+'</div></div><button type="button" class="kpi-x-icon-btn" data-kpi-drawer-close aria-label="Close KPI details"><i class="ti ti-x"></i></button></header><div class="kpi-x-drawer-body"><h4>Details</h4><div class="kpi-x-kv"><span>Description</span><span>'+kpiXEsc(k.description||k.purpose||'No description provided')+'</span></div><div class="kpi-x-kv"><span>KPI Owner</span><span>'+kpiXEsc(kpiXOwner(k))+'</span></div><div class="kpi-x-kv"><span>Data provider</span><span>'+kpiXEsc(k.data_owner||k.data_provider||'Not assigned')+'</span></div><div class="kpi-x-kv"><span>Frequency</span><span>'+kpiXEsc(k.frequency||'Monthly')+'</span></div><div class="kpi-x-kv"><span>Data source</span><span>'+kpiXEsc(k.data_source||'Manual / linked module not configured')+'</span></div><h4>Measurement Indicators</h4>'+inds.map(function(ind){var dueMonth=kpiXDueMonth(k,month,ind.id),snap=dueMonth?kpiXIndicatorSnapshot(ind,dueMonth):{status:'not_due',actual:null};return '<div class="kpi-x-indicator-card"><strong>'+kpiXEsc(ind.name)+'</strong><div class="kpi-x-kv"><span>Target</span><span>'+kpiXEsc(kpiXTargetText(ind))+'</span></div><div class="kpi-x-kv"><span>Current result</span><span>'+(snap.actual==null?kpiXStatusLabel(snap.status):kpiXEsc(snap.actual+' '+(ind.unit||'')))+'</span></div><div class="kpi-x-kv"><span>Status</span><span>'+kpiXStatusLabel(snap.status)+'</span></div>'+kpiXSpark(ind)+'</div>';}).join('')+'<h4>Governance</h4><div class="kpi-x-kv"><span>Reviewer</span><span>'+kpiXEsc(k.reviewer||'Not assigned')+'</span></div><div class="kpi-x-kv"><span>Approver</span><span>'+kpiXEsc(k.approver||'Not assigned')+'</span></div><div class="kpi-x-kv"><span>Approval state</span><span>'+kpiXEsc(k.approval_status||'Draft')+'</span></div></div><footer class="kpi-x-drawer-actions">'+(kpiXCanManage()?'<button type="button" class="kpi-x-btn" data-kpi-edit-kpi="'+kpiXEsc(k.id)+'"><i class="ti ti-pencil"></i>Edit KPI</button>':'')+'<button class="kpi-x-btn primary" data-auris-module-onclick="d0024" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><i class="ti ti-chart-bar"></i>Open Monthly Data</button>'+(['at_risk','off_track'].indexOf(snapshot.status)>=0?'<button class="kpi-x-btn" data-auris-module-onclick="d0007" data-auris-module-args="'+encodeURIComponent(JSON.stringify([kpiXEsc(k.id)]))+'"><i class="ti ti-plus"></i>Create Action</button>':'')+'</footer></section>';
  drawer.addEventListener('click',function(event){var close=event.target.closest('[data-kpi-drawer-close]'),edit=event.target.closest('[data-kpi-edit-kpi]');if(close){drawer.remove();return;}if(edit){event.preventDefault();event.stopPropagation();kpiXEditKpi(edit.getAttribute('data-kpi-edit-kpi'));}});
  document.body.appendChild(drawer);
}
function kpiXCreateAction(kpiId){
  var existing=document.getElementById('kpi-x-action-modal');
  if(existing){kpiXActionMessage(existing,'A recovery action window is already open. Finish or close it before opening another.');return;}
  var k=kpiKPIs.find(function(x){return String(x.id)===String(kpiId);}),context=kpiXActionContext(),drawer=document.getElementById('kpi-x-drawer'),launcher=document.activeElement;
  if(!k||!context.company||!context.user||(k.company_id&&String(k.company_id)!==context.company)){
    kpiXMonthlyNavigationError(drawer,'This KPI is unavailable for the selected company or account. Refresh the scorecard before creating an action.');return;
  }
  if(drawer)drawer.remove();
  var due=new Date();due.setDate(due.getDate()+30);var modal=document.createElement('div');modal.id='kpi-x-action-modal';modal.className='kpi-x-drawer';modal.innerHTML='<section class="kpi-x-action-card" role="dialog" aria-modal="true" aria-label="Create KPI recovery action"><header class="kpi-x-drawer-head"><div><small>KPI RECOVERY ACTION</small><h3>Create action</h3><p>'+(k?kpiXEsc((k.code||'')+' · '+k.name):kpiXEsc(kpiId))+'</p></div><button type="button" class="kpi-x-icon-btn" data-kpi-action-close aria-label="Close recovery action"><i class="ti ti-x"></i></button></header><div class="kpi-x-drawer-body"><div class="kpi-x-action-form"><label>Action title<input id="kpi-x-action-title" value="'+kpiXEsc('Recover KPI '+(k?((k.code||'')+' - '+k.name):kpiId))+'"></label><label>Priority<select id="kpi-x-action-priority"><option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option></select></label><label class="full">Required action<textarea id="kpi-x-action-description" placeholder="Describe the corrective or improvement action required"></textarea></label><label>Owner<input id="kpi-x-action-owner" value="'+kpiXEsc(k?kpiXOwner(k):'')+'"></label><label>Target date<input id="kpi-x-action-due" type="date" value="'+due.toISOString().slice(0,10)+'"></label></div><div class="kpi-x-action-note"><i class="ti ti-link"></i>This action will be saved in the Master Action Plan and linked to the KPI, while you remain in Objectives &amp; KPIs.</div></div><footer class="kpi-x-drawer-actions"><button type="button" class="kpi-x-btn" data-kpi-action-close><i class="ti ti-arrow-left"></i>Close</button><button type="button" class="kpi-x-btn primary" data-kpi-action-save><i class="ti ti-device-floppy"></i>Save action</button></footer></section>';
  modal._kpiAction={company:context.company,user:context.user,kpiId:String(k.id),sourceRef:(k.code||'')+' - '+k.name,launcher:launcher,busy:false,saved:null};
  modal.addEventListener('click',function(event){
    if(event.target.closest('[data-kpi-action-close]')){event.preventDefault();kpiXCloseAction(modal);return;}
    var save=event.target.closest('[data-kpi-action-save]');if(save){event.preventDefault();kpiXSaveAction(kpiId,modal,save);}
  });
  document.body.appendChild(modal);
  modal.querySelector('#kpi-x-action-title').focus();
}
function kpiXActionContext(){
  var company='',user='';try{company=String((typeof ccid==='function'?ccid():(typeof prof!=='undefined'&&prof&&prof.company_id))||'');user=String((typeof prof!=='undefined'&&prof&&prof.id)||'');}catch(error){}
  return {company:company,user:user};
}
function kpiXActionIsCurrent(modal){
  var state=modal&&modal._kpiAction,current=kpiXActionContext();
  return !!state&&document.getElementById('kpi-x-action-modal')===modal&&state.company===current.company&&state.user===current.user&&
    kpiKPIs.some(function(k){return String(k.id)===state.kpiId&&(!k.company_id||String(k.company_id)===state.company);});
}
function kpiXActionMessage(modal,text){
  var message=modal.querySelector('[data-kpi-action-message]');
  if(!message){message=document.createElement('p');message.className='kpi-x-action-message';message.setAttribute('data-kpi-action-message','true');message.setAttribute('role','alert');message.setAttribute('tabindex','-1');modal.querySelector('.kpi-x-drawer-body').prepend(message);}
  message.textContent=text;message.focus();
}
function kpiXActionBusy(modal,busy){
  var state=modal._kpiAction;state.busy=busy;modal.setAttribute('aria-busy',String(busy));
  modal.querySelectorAll('input,select,textarea,button').forEach(function(control){control.disabled=busy||!!state.saved&&!control.closest('[data-kpi-action-close]');});
  var save=modal.querySelector('[data-kpi-action-save]');save.innerHTML=busy?'<i class="ti ti-loader-2"></i>Saving...':state.saved?'<i class="ti ti-check"></i>Action saved':'<i class="ti ti-device-floppy"></i>Save action';
}
function kpiXCloseAction(modal){
  var state=modal._kpiAction;if(state.busy)return;
  var launcher=state.launcher,current=kpiXActionIsCurrent(modal);modal.remove();
  if(current&&launcher&&launcher.isConnected)launcher.focus();
}
async function kpiXSaveAction(kpiId,modal,save){
  var state=modal&&modal._kpiAction;if(!state||state.busy||state.saved)return;
  if(String(kpiId)!==state.kpiId||!kpiXActionIsCurrent(modal)){kpiXActionMessage(modal,'The company, account or KPI has changed. Close this window and reopen the KPI before saving.');return;}
  function value(id){return modal.querySelector('#kpi-x-action-'+id).value.trim();}
  var title=value('title'),description=value('description'),due=value('due'),owner=value('owner'),priority=value('priority');
  if(!title||!description||!due){kpiXActionMessage(modal,'Action title, required action and target date are required. Your entries have been retained.');return;}
  kpiXActionBusy(modal,true);var posted=false;
  try{
    var yr=new Date().getFullYear(),ref=typeof nextCompanyRef==='function'?await nextCompanyRef('action_tracker','action_ref','MAP-KPI-'+yr+'-'):'MAP-KPI-'+yr+'-'+String(Date.now()).slice(-6);
    if(!kpiXActionIsCurrent(modal))throw new Error('The company, account or KPI has changed. Close this window and reopen the KPI before saving.');
    var body={company_id:state.company,action_ref:ref,title:title,description:description,action_type:'corrective',priority:priority,status:'open',source_type:'kpi',source_module:'kpi',source_table:'kpis',source_id:state.kpiId,source_ref:state.sourceRef,start_date:new Date().toISOString().slice(0,10),target_date:due,assigned_to_name:owner||null,responsible:owner||null,requires_verification:true,created_by:state.user,updated_at:new Date().toISOString()};
    posted=true;
    var out=await api('/action_tracker',{m:'POST',p:'return=representation',b:body}),saved=out&&out[0];
    if(!saved||!saved.id)throw new Error('The action service returned no confirmed record.');
    // Persistence has succeeded. Optional links or display failures must never enable a second POST.
    state.saved={id:saved.id,ref:saved.action_ref||ref};
    if(!kpiXActionIsCurrent(modal)){kpiXActionMessage(modal,'Action '+state.saved.ref+' saved for the original company. Close this window and reopen that company to review it.');return;}
    if(typeof relationshipCreate==='function'){
      try{await relationshipCreate({module:'kpi',table:'kpis',id:state.kpiId,ref:body.source_ref},{module:'action',table:'action_tracker',id:String(saved.id),ref:state.saved.ref},'action_for',{company_id:state.company});}
      catch(linkError){kpiXActionMessage(modal,'Action '+state.saved.ref+' was saved with its KPI source reference, but the additional relationship link could not be confirmed. Do not create it again; review it in Master Action Plan.');return;}
    }
    if(!kpiXActionIsCurrent(modal)){kpiXActionMessage(modal,'Action '+state.saved.ref+' saved for the original company. Close this window and reopen that company to review it.');return;}
    kpiXActionBusy(modal,false);kpiXCloseAction(modal);
    try{kpiXRenderActions();}catch(renderError){if(typeof toast==='function')toast('Action '+state.saved.ref+' saved. Refresh Action Plans to view it.');return;}
    if(typeof toast==='function')toast('Action '+state.saved.ref+' created with its KPI source reference.');
  }catch(error){
    kpiXActionMessage(modal,(posted?'Save could not be confirmed. Check Master Action Plan for this action before retrying. ':'Action not saved: ')+(error.message||error));
  }finally{kpiXActionBusy(modal,false);}
}
function kpiXMonthlyNavigationError(drawer,text){
  var host=drawer&&drawer.querySelector('.kpi-x-drawer-body');
  if(!host){if(typeof toast==='function')toast(text,false);return false;}
  var message=drawer.querySelector('[data-kpi-monthly-message]');
  if(!message){message=document.createElement('p');message.className='kpi-x-empty';message.setAttribute('data-kpi-monthly-message','true');message.setAttribute('role','alert');message.setAttribute('tabindex','-1');host.prepend(message);}
  message.textContent=text;message.focus();return false;
}
function kpiXGoMonthly(kpiId){
  var drawer=document.getElementById('kpi-x-drawer'),k=kpiKPIs.find(function(item){return String(item.id)===String(kpiId);}),body=document.getElementById('kpi-monthly-body');
  if(!k)return kpiXMonthlyNavigationError(drawer,'This KPI is no longer available in the selected company and year. Refresh the scorecard and try again.');
  if(!kpiObjectives.some(function(obj){return String(obj.id)===String(k.objective_id);}))return kpiXMonthlyNavigationError(drawer,'The objective for this KPI is unavailable. Refresh the scorecard before opening monthly data.');
  if(!kpiIndicators.some(function(ind){return String(ind.kpi_id)===String(k.id);}))return kpiXMonthlyNavigationError(drawer,'Add a measurement indicator to this KPI before opening monthly data. Ask an authorised manager if you cannot edit it.');
  if(!body||!document.getElementById('kpi-monthly-table'))return kpiXMonthlyNavigationError(drawer,'The monthly table is unavailable. Refresh the page and try again.');
  kpiXClearFilters();kpiXSyncFilterControls();kpiXSwitchTab('monthly');
  // Rendering is synchronous. Scope the target to this table, with no delayed callback into a later tab/company.
  var row=Array.prototype.find.call(body.querySelectorAll('tr[data-kpi-id]'),function(item){return item.getAttribute('data-kpi-id')===String(k.id);});
  if(!row)return kpiXMonthlyNavigationError(drawer,'The monthly row could not be displayed. Refresh the scorecard and try again.');
  if(drawer)drawer.remove();row.setAttribute('tabindex','-1');row.focus({preventScroll:true});row.scrollIntoView({behavior:'smooth',block:'center',inline:'start'});return true;
}
function kpiXSyncFilterControls(){['search','status','objective','owner','frequency'].forEach(function(key){var el=document.getElementById('kpi-x-'+key);if(el)el.value=kpiXState[key];});}
function kpiXClearFilters(){kpiXState.status='all';kpiXState.objective='all';kpiXState.owner='all';kpiXState.frequency='all';kpiXState.search='';}
function kpiXRenderFilteredView(){if(kpiXState.tab==='monthly')kpiXRenderMonthly();else kpiXRenderScorecard();}
// Dashboard counts cover the whole selected year; their drill-downs must not inherit hidden table filters.
function kpiXOpenStatus(status){kpiXClearFilters();kpiXState.status=status||'all';kpiXSyncFilterControls();kpiXSwitchTab('scorecard');var select=document.getElementById('kpi-x-status');if(select)select.focus();}
function kpiXFilterObjective(id){kpiXClearFilters();kpiXState.objective=id||'all';kpiXSyncFilterControls();kpiXSwitchTab('scorecard');var select=document.getElementById('kpi-x-objective');if(select)select.focus();}
// Ordinary table filters remain combined and do not navigate away from Monthly Follow-up.
function kpiXFilterStatus(status){kpiXState.status=status||'all';var select=document.getElementById('kpi-x-status');if(select)select.value=kpiXState.status;kpiXRenderFilteredView();}
function kpiXSetObjective(value){kpiXState.objective=value;kpiXRenderFilteredView();}
function kpiXSetOwner(value){kpiXState.owner=value;kpiXRenderFilteredView();}
function kpiXSetFrequency(value){kpiXState.frequency=value;kpiXRenderFilteredView();}
function kpiXSetSearch(value){kpiXState.search=String(value||'').trim().toLowerCase();kpiXRenderFilteredView();}
function kpiXResetFilters(){kpiXClearFilters();kpiXSyncFilterControls();kpiXRenderFilteredView();}
function kpiXSetPeriod(period,button){kpiXState.period=period;document.querySelectorAll('.kpi-x-period button').forEach(function(x){x.classList.toggle('active',x===button);});kpiXRenderMonthly();}
function kpiXReviewExceptions(){kpiXOpenStatus('attention');}
function kpiXReviewMissing(){kpiXOpenStatus('data_missing');}
async function kpiXSubmitMonth(){if(window.KpiMonthlyReview)return window.KpiMonthlyReview.open();if(typeof toast==='function')toast('Monthly review is still loading. Please retry.',false);}
// Spreadsheet-oriented CSV: guard formula-like text only at the export boundary.
// A quoted leading tab follows OWASP's Excel-resistant guidance; CSV consumers vary.
// Only actual/variance columns may preserve strict finite numeric text (never names).
function kpiXCsvCell(value,numericColumn){
  var text=String(value==null?'':value);
  var numeric=numericColumn&&/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(text)&&isFinite(Number(text));
  var probe=text.replace(/^[\s\u0000-\u001f\u007f]+/,'');
  if(!numeric&&(/^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(probe)||/^\s*[\u0000-\u001f\u007f]/.test(text)))text='\t'+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
function kpiXExportCsv(){
  kpiXCompute();var rows=[['Objective','KPI Code','KPI','Indicator','Direction','Unit','Target','Current Actual','Variance','KPI Owner','Frequency','Status']];var month=kpiXCompilationMonth();kpiObjectives.forEach(function(obj){kpiKPIs.filter(function(k){return k.objective_id===obj.id;}).forEach(function(k){kpiIndicators.filter(function(ind){return ind.kpi_id===k.id;}).forEach(function(ind){var dueMonth=kpiXDueMonth(k,month,ind.id),snap=dueMonth?kpiXIndicatorSnapshot(ind,dueMonth):{status:'not_due',actual:null,variance:null};rows.push([obj.name,k.code||'',k.name,ind.name,kpiXDirection(ind).label,ind.unit||'count',kpiXTargetText(ind),snap.actual==null?'':snap.actual,kpiXVarianceText(ind,snap),kpiXOwner(k),k.frequency||'monthly',kpiXStatusLabel(snap.status)]);});});});var csv=rows.map(function(row,rowIndex){return row.map(function(value,column){return kpiXCsvCell(value,rowIndex>0&&(column===7||column===8));}).join(',');}).join('\r\n');var blob=new Blob([csv],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='AURIS360-KPI-Scorecard-'+kpiXSelectedYear()+'.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},500);
}
function kpiXKpiForIndicator(indicatorId){var ind=kpiIndicators.find(function(item){return String(item.id)===String(indicatorId);});return ind&&kpiKPIs.find(function(item){return String(item.id)===String(ind.kpi_id);});}
function kpiXHydrateEntryEnhancements(indicatorId,kpiId,month){
  var comment=document.getElementById('entry-comment'),root=document.getElementById('entry-root-cause'),evidence=document.getElementById('entry-evidence'),actual=document.getElementById('entry-actual'),period=document.getElementById('kpi-x-annual-period'),select=document.getElementById('kpi-x-annual-month'),note=document.getElementById('kpi-x-annual-month-note'),kpi=kpiKPIs.find(function(item){return String(item.id)===String(kpiId);});
  if(comment){var parsed=kpiXParseComment(comment.value);comment.value=parsed.explanation;if(root)root.value=parsed.root;if(evidence)evidence.value=parsed.evidence;}
  if(actual){actual.addEventListener('input',kpiXUpdateEntryPreview);kpiXUpdateEntryPreview();}
  if(!period||!select||!note)return;
  if(!kpiXIsAnnual(kpi)){period.hidden=true;select.onchange=null;return;}
  var reportingMonth=kpiXReportingMonth(),recordedMonth=kpiXAnnualRecordedMonth(indicatorId),planned=kpiXPlannedMonths(kpi),selectedMonth=recordedMonth||(planned[0]||month||reportingMonth);
  period.hidden=false;select.innerHTML='';
  for(var m=1;m<=reportingMonth;m++){if(planned.length&&planned.indexOf(m)<0)continue;var option=document.createElement('option');option.value=String(m);option.textContent=KPI_X_MONTHS[m-1]+' '+kpiXSelectedYear();option.disabled=!!recordedMonth&&m!==recordedMonth;select.appendChild(option);}
  select.value=String(selectedMonth);
  select.disabled=!!recordedMonth;
  note.className=selectedMonth<reportingMonth?'late':'current';
  note.textContent=recordedMonth?'This annual result is already assigned to '+KPI_X_MONTHS[recordedMonth-1]+'. Clear it before choosing another month.':selectedMonth<reportingMonth?'Late annual entry: the selected reporting month will be retained in the audit trail.':'Choose any elapsed month for this once-per-year result.';
  select.onchange=function(){var selected=parseInt(select.value,10);if(!selected||selected>reportingMonth)return;kpiXLegacy.openEntry(indicatorId,kpiId,selected);kpiXHydrateEntryEnhancements(indicatorId,kpiId,selected);};
}
function kpiXUpdateEntryPreview(){
  var ind=kpiIndicators.find(function(x){return x.id===kpiEntryIndicatorId;}),actual=document.getElementById('entry-actual'),preview=document.getElementById('kpi-x-entry-preview');if(!ind||!actual||!preview)return;var previous=kpiXPreviousRow(ind.id,kpiEntryMonth),result=kpiXEvaluate(ind,actual.value,previous&&previous.actual);preview.innerHTML='<div>Target<strong>'+kpiXEsc(kpiXTargetText(ind))+'</strong></div><div>Variance<strong>'+kpiXEsc(kpiXVarianceText(ind,{actual:kpiXNum(actual.value),variance:result.variance,status:result.status}))+'</strong></div><div>Status<strong>'+kpiXStatusHtml(result.status)+'</strong></div>';
}
function kpiXParseComment(value){var text=String(value||''),root='',evidence='',explanation=text;var rootMatch=text.match(/Root cause:\s*([^\n]+)/i),evidenceMatch=text.match(/Evidence:\s*([^\n]+)/i);if(rootMatch)root=rootMatch[1].trim();if(evidenceMatch)evidence=evidenceMatch[1].trim();explanation=text.replace(/\n?Root cause:[^\n]*/i,'').replace(/\n?Evidence:[^\n]*/i,'').trim();return {explanation:explanation,root:root,evidence:evidence};}
function kpiXInstallHooks(){
  if(typeof window.kpiLoadAll==='function'){kpiXLegacy.loadAll=window.kpiLoadAll;window.kpiLoadAll=async function(entryContext){
    var year=kpiXSelectedYear(),companyId=typeof ccid==='function'?ccid():null;
    var historyLoad=entryContext?Promise.resolve():kpiXLoadHistory(year,companyId,true);
    await kpiXLegacy.loadAll.apply(this,arguments);
    if(entryContext&&entryContext.indicatorId)kpiEntryCheckContext(entryContext);
    if(typeof window.kpiConfigLoad==='function')await window.kpiConfigLoad();
    await historyLoad;
    if(entryContext&&entryContext.indicatorId)kpiEntryCheckContext(entryContext);
    if(year!==kpiXSelectedYear()||String(companyId)!==String(typeof ccid==='function'?ccid():null))return;
    kpiXCompute();kpiXRenderAll();
  };}
  if(typeof window.kpiUpdateMetrics==='function'){kpiXLegacy.updateMetrics=window.kpiUpdateMetrics;window.kpiUpdateMetrics=function(){kpiXCompute();kpiXRefreshFilters();kpiXRenderDashboard();kpiXRenderActions();kpiXRenderReports();kpiXRenderConfig();};}
  if(typeof window.kpiRenderOverview==='function'){kpiXLegacy.renderOverview=window.kpiRenderOverview;window.kpiRenderOverview=kpiXRenderScorecard;}
  if(typeof window.kpiRenderMonthly==='function'){kpiXLegacy.renderMonthly=window.kpiRenderMonthly;window.kpiRenderMonthly=kpiXRenderMonthly;}
  if(typeof window.kpiFmtTarget==='function'){kpiXLegacy.fmtTarget=window.kpiFmtTarget;window.kpiFmtTarget=kpiXTargetText;}
  if(typeof window.kpiGetProgress==='function'){kpiXLegacy.getProgress=window.kpiGetProgress;window.kpiGetProgress=function(ind,actual){return kpiXEvaluate(ind,actual,null).score;};}
  if(typeof window.kpiOpenEntry==='function'){kpiXLegacy.openEntry=window.kpiOpenEntry;window.kpiOpenEntry=function(indicatorId,kpiId,month){try{kpiXValidatePlannedEntry(kpiXKpiForIndicator(indicatorId),month,indicatorId);}catch(error){if(typeof toast==='function')toast(error.message,false);return false;}var result=kpiXLegacy.openEntry.apply(this,arguments);if(result!==false)kpiXHydrateEntryEnhancements(indicatorId,kpiId,month);return result;};}
  if(typeof window.kpiSaveEntry==='function'){
    kpiXLegacy.saveEntry=window.kpiSaveEntry;
    window.kpiSaveEntry=async function(){
      var modal=document.getElementById('kpi-entry-modal');
      if(!modal||modal._kpiXEntryBusy)return {saved:false,complete:false};
      if(modal._kpiEntryUncertain){kpiEntryFeedback('Close this form and reload to review the stored result. Your entered text is retained for copying.');return {saved:false,complete:false};}
      if(modal._kpiEntryCleared){kpiEntryFeedback('This value was cleared. Close this form and reload before entering another result.');return {saved:false,complete:false};}
      if(modal._kpiEntrySaved){kpiEntryFeedback('This value is already saved. Close this form and reload to check the summary before entering it again.');return {saved:true,complete:false};}
      modal.querySelector('[data-kpi-entry-message]')?.remove();
      var context=modal._kpiEntryContext,comment=document.getElementById('entry-comment'),original=comment.value;
      var controls=Array.from(modal.querySelectorAll('input,select,textarea,button')).map(function(node){return {node:node,disabled:node.disabled,readOnly:node.readOnly};});
      modal._kpiXEntryBusy=true;modal._kpiEntryDisabled=controls;
      controls.forEach(function(item){item.node.disabled=true;});
      // Disabled buttons lose focus in browsers; keep keyboard users inside the pending form.
      document.getElementById('entry-modal-title').focus();
      try{
        kpiEntryCheckContext(context);
        var indicatorId=kpiEntryIndicatorId,selectedMonth=kpiEntryMonth,selectedYear=kpiEntryYear,reportingMonth=kpiXReportingMonth(),
          ind=kpiIndicators.find(function(x){return x.id===indicatorId;}),kpi=kpiXKpiForIndicator(indicatorId),
          recordedMonth=kpiXIsAnnual(kpi)?kpiXAnnualRecordedMonth(indicatorId):0,actual=document.getElementById('entry-actual'),
          root=document.getElementById('entry-root-cause'),evidence=document.getElementById('entry-evidence'),
          previous=ind&&kpiXPreviousRow(ind.id,selectedMonth),status=ind&&actual?kpiXEvaluate(ind,actual.value,previous&&previous.actual).status:'not_started';
        kpiXValidatePlannedEntry(kpi,selectedMonth,indicatorId);
        if(recordedMonth&&recordedMonth!==selectedMonth)throw new Error('This annual KPI already has a result in '+KPI_X_MONTHS[recordedMonth-1]+'. Clear that result before selecting another reporting month.');
        if(['at_risk','off_track'].indexOf(status)>=0&&(!comment.value.trim()||!root.value.trim()))throw new Error('Performance explanation and root cause are required for an At Risk or Off Track result.');
        var result=await kpiXLegacy.saveEntry.call(this,{deferClose:true});
        if(!result||result.saved!==true||result.complete!==true)return result||{saved:false,complete:false};
        kpiEntryCheckContext(context);
        kpiXRenderAll();toast('Value saved!');closeKpiModal('kpi-entry-modal');
        return result;
      }catch(error){
        kpiEntryFeedback((modal._kpiEntrySaved?'Value saved, but the summary or follow-up could not be completed. Close this form and reload to check the result; do not enter it again. ':'')+String(error&&error.message||error));
        return {saved:!!modal._kpiEntrySaved,complete:false};
      }finally{
        comment.value=original;modal._kpiXEntryBusy=false;
        kpiEntryRestoreControls(controls,modal._kpiEntrySaved||modal._kpiEntryUncertain);
        if(!modal._kpiEntrySaved&&!modal._kpiEntryUncertain)modal._kpiEntryDisabled=null;
      }
    };
  }
  if(typeof window.kpiSaveKPI==='function'){kpiXLegacy.saveKpi=window.kpiSaveKPI;window.kpiSaveKPI=async function(){return await kpiXLegacy.saveKpi.apply(this,arguments);};}
  if(typeof window.kpiAddIndicatorRow==='function'){kpiXLegacy.addIndicatorRow=window.kpiAddIndicatorRow;window.kpiAddIndicatorRow=function(){var result=kpiXLegacy.addIndicatorRow.apply(this,arguments);var rows=document.querySelectorAll('.ind-op-input'),select=rows.length?rows[rows.length-1]:null;if(select&&!select.querySelector('option[value="zero"]'))select.insertAdjacentHTML('beforeend','<option value="zero">= 0 · zero tolerance</option><option value="trend_up">↑ improving trend</option><option value="trend_down">↓ reducing trend</option>');return result;};}
  if(typeof window.openKpiAddModal==='function'){kpiXLegacy.openKpiAddModal=window.openKpiAddModal;window.openKpiAddModal=function(){var args=arguments;kpiXEnhanceKpiModal();var result=kpiXLegacy.openKpiAddModal.apply(this,args);if(result===false)return false;setTimeout(function(){var modal=document.getElementById('kpi-edit-modal');if(!modal||modal.style.display==='none'||modal._kpiDefinitionBusy||modal._kpiDefinitionWritten||kpiEditKpiId!==(args[0]||null))return;document.querySelectorAll('.ind-op-input').forEach(function(select){if(!select.querySelector('option[value="zero"]'))select.insertAdjacentHTML('beforeend','<option value="zero">= 0 · zero tolerance</option><option value="trend_up">↑ improving trend</option><option value="trend_down">↓ reducing trend</option>');});kpiXEnhanceKpiModal();var kpiId=args[0],status=document.getElementById('kpi-status'),k=kpiKPIs.find(function(item){return String(item.id)===String(kpiId);});if(status&&k){var derived=kpiXKpiSnapshot(k,kpiXReportingMonth()).status;status.value=['data_missing','in_progress','not_due'].indexOf(derived)>=0?'not_started':derived;}kpiXSetPlannedMonths(k&&kpiXPlannedMonths(k).length?kpiXPlannedMonths(k):kpiXDefaultPlannedMonths(document.getElementById('kpi-freq')?.value));kpiXRestoreEditorDraft(kpiId);kpiXRefreshEditorPeople();},0);return result;};}
}

window.kpiXSwitchTab=kpiXSwitchTab;window.kpiXOpenStatus=kpiXOpenStatus;window.kpiXFilterStatus=kpiXFilterStatus;window.kpiXFilterObjective=kpiXFilterObjective;window.kpiXSetObjective=kpiXSetObjective;window.kpiXSetOwner=kpiXSetOwner;window.kpiXSetFrequency=kpiXSetFrequency;window.kpiXSetSearch=kpiXSetSearch;window.kpiXResetFilters=kpiXResetFilters;window.kpiXSetPeriod=kpiXSetPeriod;window.kpiXReviewExceptions=kpiXReviewExceptions;window.kpiXReviewMissing=kpiXReviewMissing;window.kpiXSubmitMonth=kpiXSubmitMonth;window.kpiXExportCsv=kpiXExportCsv;window.kpiXOpenDrawer=kpiXOpenDrawer;window.kpiXCreateAction=kpiXCreateAction;window.kpiXGoMonthly=kpiXGoMonthly;window.kpiXOpenNewObjective=kpiXOpenNewObjective;window.kpiXOpenNewKpi=kpiXOpenNewKpi;window.kpiXEditObjective=kpiXEditObjective;window.kpiXEditKpi=kpiXEditKpi;window.kpiXPlannedMonthsValue=kpiXPlannedMonthsValue;

window.KpiEditorDraftFields=Object.freeze({key:kpiXEditorDraftKey,selectedMonths:kpiXSelectedPlannedMonths,setMonths:kpiXSetPlannedMonths,defaultMonths:kpiXDefaultPlannedMonths});

// Print sources reuse the live layout builders without changing the visible view.
window.AurisKpiReportSource={
 state:function(){return {tab:kpiXState.tab,period:kpiXState.period};},
 async capture(kind,all){
  var year=kpiXSelectedYear(),company=String(typeof ccid==='function'?ccid():'');
  kpiXCompute();
  if(kind==='comparison'){
   var key=company+':'+year;
   await kpiXLoadHistory(year,company,true);
   if(String(ccid())!==company||kpiXSelectedYear()!==year)throw Error('The company or year changed. Reopen print options.');
   if(kpiXHistory.key!==key)throw Error('Comparison is unavailable. Reload and try again.');
   if(kpiXHistory.error)throw Error(kpiXHistory.error);
  }
  var globalScope=!company&&typeof isSA==='function'&&isSA();
  if(kpiKPIs.some(function(k){return !globalScope&&k.company_id&&String(k.company_id)!==company||k.year&&Number(k.year)!==year;}))throw Error('KPI data is still changing. Wait for the selected company and year to finish loading.');
  kpiXCompute();var rows=all?kpiKPIs.slice():kpiXFilteredKpis(),html;
  if(kind==='scorecard')html=kpiXRenderScorecard({all:all});
  else if(kind==='monthly')html=kpiXRenderMonthly({all:all});
  else if(kind==='comparison'){
   var data=kpiXComparisonData();if(!data)throw Error('Comparison is unavailable. Reload and try again.');
   // Comparison is the complete Reports table; its scope is always the full year.
   rows=kpiKPIs.slice();html=kpiXComparisonHtml();
  }else throw Error('Select a report type.');
  if(!html)throw Error('The report layout is unavailable. Open the KPI module and try again.');
  return {html:html,year:year,company:company,cutoff:kpiXCompilationMonth(),period:kpiXState.period,
   filters:all||kind==='comparison'?'All KPIs':Object.keys(kpiXState).filter(function(k){return ['status','objective','owner','frequency','search'].includes(k)&&kpiXState[k]&&kpiXState[k]!=='all';}).map(function(k){var value=kpiXState[k];if(k==='objective'){var obj=kpiObjectives.find(function(o){return String(o.id)===String(value);});value=obj?obj.name:value;}if(k==='status')value=value==='attention'?'Needs attention':kpiXStatusLabel(value);return k.charAt(0).toUpperCase()+k.slice(1)+': '+value;}).join(' · ')||'All KPIs',
   kpis:rows.map(function(k){return {status:k._computed_status};})};
 }
};
var kpiPrintLoader;
window.kpiPrint=function(kind){
 if(window.AurisKpiPrint)return window.AurisKpiPrint.open(kind);
 if(!kpiPrintLoader)kpiPrintLoader=new Promise(function(resolve,reject){var script=document.createElement('script');script.src='/kpi-print-reports.js?v=20261020-1';script.onload=resolve;script.onerror=function(){script.remove();kpiPrintLoader=null;reject(Error('Print tools could not load. Please retry.'));};document.head.appendChild(script);});
 return kpiPrintLoader.then(function(){if(!window.AurisKpiPrint){kpiPrintLoader=null;throw Error('Print tools are unavailable. Please retry.');}window.AurisKpiPrint.open(kind);}).catch(function(e){if(typeof toast==='function')toast(e.message,false);});
};
document.addEventListener('click',function(event){var button=event.target.closest&&event.target.closest('[data-kpi-print]');if(button)window.kpiPrint(button.dataset.kpiPrint);});

function kpiXBoot(){
  if(typeof window.kpiObjectives==='undefined')window.kpiObjectives=[];
  if(typeof window.kpiKPIs==='undefined')window.kpiKPIs=[];
  if(typeof window.kpiIndicators==='undefined')window.kpiIndicators=[];
  if(typeof window.kpiMonthlyData==='undefined')window.kpiMonthlyData={};
  kpiXInstall();kpiXInstallHooks();document.addEventListener('click',function(event){var menu=document.querySelector('[data-kpi-column-menu]'),control=event.target.closest&&event.target.closest('.kpi-x-column-control');if(menu&&!menu.hidden&&!control){menu.hidden=true;var toggle=document.querySelector('[data-kpi-column-toggle]');if(toggle)toggle.setAttribute('aria-expanded','false');}});
  var label=document.getElementById('kpi-co-label');if(label)label.textContent='Company performance';
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',kpiXBoot);else kpiXBoot();
})();
