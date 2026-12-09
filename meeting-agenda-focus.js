(function(root){
'use strict';
var mode='quarter',lastFocus='quarter',period=Math.floor(new Date().getMonth()/3),lastYear=null;
function project(series,getRows,year,view,index,company){
 if(!company)return [];
 var span=view==='month'?1:3,start=index*span,end=start+span,output=[];
 (series||[]).filter(function(item){return item.active!==false&&String(item.company_id||'')===String(company||'');}).forEach(function(item){(getRows(item,year)||[]).forEach(function(row){var month=Number(String(row.dateKey||'').slice(5,7))-1;if(!row.removed&&Number(String(row.dateKey||'').slice(0,4))===Number(year)&&month>=start&&month<end)output.push(Object.assign({},row,{seriesId:String(item.id),title:item.title||'Meeting schedule'}));});});
 return output.sort(function(a,b){return a.dateKey.localeCompare(b.dateKey)||a.title.localeCompare(b.title)||String(a.key).localeCompare(String(b.key));});
}
function scope(){return [typeof ccid==='function'?ccid():'',typeof prof!=='undefined'?prof?.id:'',typeof activeRole==='function'?activeRole():'',typeof mtgRoadmapYear==='undefined'?'':mtgRoadmapYear].join('|');}
function make(tag,label,cls){var node=document.createElement(tag);if(label!==undefined)node.textContent=label;if(cls)node.className=cls;return node;}
function enhance(){
 var host=document.getElementById('mtg-roadmap-container');if(!host||typeof mtgRoadmapYear==='undefined'||typeof root.mtgAgendaRows!=='function'||typeof mtgAgendaLoadError!=='undefined'&&mtgAgendaLoadError)return;
 var year=Number(mtgRoadmapYear),captured=scope();if(lastYear!==year){if(lastYear!==null)period=0;lastYear=year;}
 var annual=make('div',undefined,'meeting-annual-view');while(host.firstChild)annual.appendChild(host.firstChild);
 var tools=make('nav',undefined,'meeting-focus-tools');tools.setAttribute('aria-label','Meeting agenda period');
 ['month','quarter','annual'].forEach(function(value){var button=make('button',value==='annual'?'Annual overview':value==='quarter'?'Quarter':'Month','btn btn-sm');button.type='button';button.setAttribute('aria-pressed',String(mode===value));button.addEventListener('click',function(){if(!valid())return;var month=(mode==='annual'?lastFocus:mode)==='quarter'?period*3:period;mode=value;if(value!=='annual'){period=value==='quarter'?Math.floor(month/3):month;lastFocus=value;}root.mtgRenderRoadmap();});tools.appendChild(button);});
 var label=make('strong',undefined,'meeting-focus-label'),focused=make('section',undefined,'meeting-focused-view');focused.setAttribute('aria-label','Focused meeting occurrences');
 function valid(){return host.isConnected&&tools.isConnected&&host.contains(tools)&&scope()===captured;}
 function navigate(step){if(!valid())return;period+=step;root.mtgRenderRoadmap();}
 if(mode!=='annual'){
  var max=mode==='month'?11:3;period=Math.max(0,Math.min(max,period));
  var previous=make('button','Previous '+mode,'btn btn-sm'),next=make('button','Next '+mode,'btn btn-sm');previous.type=next.type='button';previous.disabled=period===0;next.disabled=period===max;previous.addEventListener('click',function(){navigate(-1);});next.addEventListener('click',function(){navigate(1);});tools.appendChild(previous);tools.appendChild(next);
  label.textContent=mode==='quarter'?'Q'+(period+1)+' · '+year:new Date(year,period,1).toLocaleDateString('en-GB',{month:'long',year:'numeric'});tools.appendChild(label);
  var rows=project(typeof mtgSeriesData==='undefined'?[]:mtgSeriesData,root.mtgAgendaRows,year,mode,period,typeof ccid==='function'?ccid():'');
  if(!rows.length)focused.appendChild(make('p','No scheduled occurrences in this period. Choose another period or Annual overview.'));
  var list=make('ol');rows.forEach(function(row){var item=make('li'),date=make('time',new Date(row.dateKey+'T12:00:00').toLocaleDateString('en-GB',{day:'2-digit',month:'long',year:'numeric'}));date.dateTime=row.dateKey;item.appendChild(date);item.appendChild(make('strong',row.title));
   var status=row.status==='completed'?'Completed & shared':row.minutesId?'Draft minutes':row.past?'Overdue (no minutes)':'Upcoming';item.appendChild(make('span',status,'meeting-focus-status'));
   var button=make('button',row.minutesId?'Open minutes':'Open occurrence','btn btn-sm');button.type='button';button.setAttribute('aria-label',button.textContent+' · '+row.title+' · '+row.dateKey+' · '+status);button.addEventListener('click',function(){if(valid())root.mtgOpenOccurrence(row.seriesId,row.key);});item.appendChild(button);list.appendChild(item);
  });focused.appendChild(list);
 }
 annual.hidden=mode!=='annual';focused.hidden=mode==='annual';host.appendChild(tools);host.appendChild(focused);host.appendChild(annual);
}
var render=root.mtgRenderRoadmap;if(render)root.mtgRenderRoadmap=function(){var result=render.apply(this,arguments);enhance();return result;};
var today=root.mtgRoadmapToday;if(today)root.mtgRoadmapToday=function(){var now=new Date();period=(mode==='annual'?lastFocus:mode)==='month'?now.getMonth():Math.floor(now.getMonth()/3);lastYear=now.getFullYear();return today.apply(this,arguments);};
root.AurisMeetingFocus=Object.freeze({project:project,enhance:enhance});
})(typeof window!=='undefined'?window:globalThis);
