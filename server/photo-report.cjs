'use strict';

// Render once at preview. The server publishes those bytes, never a new
// rendering of the draft. No network, ambient date or client-supplied markup.
const { PDFDocument, StandardFonts, PageSizes, rgb } = require('pdf-lib');

const topics = [
  ['Facilities and welfare', 'Potable water', 'Toilet', 'Messroom'],
  ['Site controls', 'Housekeeping', 'Risk assessment', 'Excavation'],
  ['Emergency and PPE', 'Assembly point', 'PPE records', 'Fire equipment checklist']
];
const metrics = [
  ['Employees','employees'], ['Subcontractors','subcontractors'], ['Inspections','inspections'],
  ['Reports','reports'], ['Toolbox talks','toolbox_talks'], ['Training hours','training_hours'],
  ['Overtime >72h','overtime'], ['Warnings','warnings'], ['Injuries','injuries'], ['Days lost','days_lost']
];
const columns = [
  ['No.',24], ['Date Reported',43], ['Description',111], ['Photo',88], ['Location',58],
  ['Likelihood',49], ['Severity',39], ['Risk Rating',48], ['Remedial Actions',104],
  ['Lead Responsibilities',72], ['Target Date',46], ['Completed Date',51], ['Status',59]
];
const likelihood = ['Rare', 'Unlikely', 'Possible', 'Likely', 'Almost'];
const severity = ['Insignificant', 'Minor', 'Significant', 'Serious', 'Disaster'];
const bands = ['Very low', 'Low', 'Medium', 'High', 'Very high'];
const hex = s => rgb(...s.match(/../g).map(n => parseInt(n,16)/255));
const tint = ['d6f1e3','ebf3d0','fff0b7','ffd4a2','ffc8c8'].map(hex);
const navy = hex('143653'), ink = hex('172f43'), muted = hex('496273'), teal = hex('007367');
const rule = hex('ccdae0'), pale = hex('f2f6f8'), blue = hex('27648b'), white = hex('ffffff');
const missing = 'Unavailable';
const value = v => v === null || v === undefined || v === '' ? missing : String(v);
const invalid = message => Object.assign(new Error(message), {status:422,publicMessage:message});
const formatDate = s => s ? new Date(s).toLocaleDateString('en-GB', {
  day:'2-digit', month:'short', year:'numeric', timeZone:'UTC'
}) : missing;
const period = (a,b) => a && b ? formatDate(a) + ' to ' + formatDate(b) : 'Period unavailable';

function siteScore(ratings,rule) {
  const values = topics.flatMap(group => group.slice(1).map(key => ratings[key]));
  const rated = values.map(Number).filter(n => [1,3,5].includes(n));
  if (rule !== 'mean_applicable') return 'Scoring rule unconfirmed';
  if (values.some(v => v !== 'N/A' && ![1,3,5].includes(Number(v)))) return 'Unassessed topics';
  if (!rated.length) return 'No applicable topics';
  return (2 * rated.reduce((a,b) => a+b) / rated.length).toFixed(1) + ' / 10';
}

function statusLabel(status) {
  return value(status).replace(/_/g,' ').replace(/^./,ch => ch.toUpperCase());
}

// A4 design points; keep the same line breaks on A3. All drawing coordinates
// below have their origin in the upper left. Measure actual WinAnsi advances
// because PDF text operators do not automatically kern adjacent letters.
const W = 842, L = 25, R = 817, WIDTH = R-L, BOTTOM = 547;
async function canvas(doc, paper) {
  const [height,width] = PageSizes[paper], scale = width/W;
  const fonts = await Promise.all([StandardFonts.Helvetica,StandardFonts.HelveticaBold].map(f=>doc.embedFont(f)));
  const advances = [new Map(), new Map()];
  function measure(text,size,bold=false) {
    const map = advances[+bold];
    let total = 0;
    for (const ch of text) {
      if (!map.has(ch)) {
        try { map.set(ch, fonts[+bold].widthOfTextAtSize(ch,1)); }
        catch { throw invalid('The report font cannot display U+'+ch.codePointAt(0).toString(16).toUpperCase()+'. Use supported characters before preview.'); }
      }
      total += map.get(ch);
    }
    return total*size;
  }
  function wrap(raw,max,size,bold=false) {
    const lines = [];
    for (const paragraph of String(raw).normalize('NFC').split(/\r\n?|\n/)) {
      let line = '';
      for (let word of paragraph.trim().split(/\s+/)) {
        if (line && measure(line+' '+word,size,bold)>max) {
          lines.push(line);
          line = '';
        }
        if (measure(word,size,bold)>max) {
          let prefix = '';
          for (const ch of word) {
            if (measure(prefix+ch,size,bold)>max) { lines.push(prefix); prefix=''; }
            prefix += ch;
          }
          word = prefix;
        }
        line += (line ? ' ' : '')+word;
      }
      lines.push(line);
    }
    return lines;
  }
  let page,footer=false;
  function add() {
    if (doc.getPageCount()>=250) throw invalid('Report exceeds 250 pages. Split the inspection before preview.');
    page = doc.addPage([width,height]);
  }
  function rect(x,y,w,h,color) {
    page.drawRectangle({x:x*scale,y:height-(y+h)*scale,width:w*scale,height:h*scale,color});
  }
  function text(str,x,y,size=9,bold=false,color=ink,align='left',max=WIDTH) {
    const len = measure(str,size,bold);
    const start = x - (align==='center' ? len/2 : align==='right' ? len : 0);
    if (len>max+0.01 || start<L-0.1 || start+len>R+0.1 || y+size>(footer?height/scale-8:BOTTOM))
      throw invalid('Report field exceeds printable area. Check template and field lengths.');
    page.drawText(str,{x:start*scale,y:height-(y+size)*scale,size:size*scale,font:fonts[+bold],color});
  }
  function image(img,x,y,w,h) {
    const k = Math.min(w/img.width,h/img.height);
    const iw = img.width*k, ih = img.height*k;
    page.drawImage(img,{x:(x+(w-iw)/2)*scale,y:height-(y+(h+ih)/2)*scale,width:iw*scale,height:ih*scale});
  }
  function stars(n,x,y) {
    if (![1,3,5].includes(n)) return;
    for (let k=0;k<n;k++) {
      page.drawSvgPath('M5 0 L6.5 3.4 L10 3.8 L7.4 6.2 L8.1 10 L5 8 L1.9 10 L2.6 6.2 L0 3.8 L3.5 3.4 Z',
        {x:(x+k*11)*scale,y:height-y*scale,scale:scale*.88,color:teal});
    }
  }
  function row(y,widths,cells,{fill=white,fg=ink,bold=false,size=9,h=22,center=false}={}) {
    const lines = cells.map((v,i)=>wrap(value(v).replace(/\s+/g,' '),widths[i]-12,size,bold));
    const lead = size+2;
    h = Math.max(h,Math.max(...lines.map(a=>a.length))*lead+8);
    let x = L;
    lines.forEach((block,i)=>{
      const w = widths[i];
      rect(x,y,w-0.7,h-0.7,fill);
      const top = y+(h-block.length*lead)/2;
      block.forEach((s,j)=>text(s,center?x+w/2:x+6,top+j*lead,size,bold,fg,center?'center':'left',w-12));
      x+=w;
    });
    return y+h;
  }
  return {add,rect,text,wrap,image,stars,row,addFooter:p=>{page=p;footer=true;}};
}

function drawRatings(c,top,snapshot,findings) {
  const {rect,text,row,wrap}=c, {template,body}=snapshot, ratings=body.ratings||{};
  text('Site rating',L,top,14,true,navy);
  const score = siteScore(ratings,template.score_rule);
  text('Site score   '+score,R,top+2,11,true,teal,'right',300);
  const widths = [181,83,181,83,181,83];
  let y = row(top+23,widths,topics.flatMap(g=>[g[0],'Rating']),{fill:navy,fg:white,bold:true});
  for (let i=1;i<=3;i++) {
    y = row(y,widths,topics.flatMap(g=>[g[i],ratings[g[i]] || 'Unassessed']),{h:23,fill:i%2?pale:white});
    topics.forEach((g,k)=>c.stars(ratings[g[i]],L+k*264+203,y-16));
  }
  text('1   Not compliant       3   Partially compliant       5   Compliant       N/A   Not applicable       Unassessed   No rating recorded',L,y+5,8.8,false,muted);
  if (template.score_rule==='mean_applicable')
    text('Score out of 10 = twice the mean of rated topics. N/A is excluded. Unassessed topics prevent scoring.',L,y+18,8.5,false,muted);

  y+=52;
  const actions = findings.flatMap(f=>f.actions||[]);
  const status = new Map();
  for (const a of actions) {
    const key = statusLabel(a.status);
    status.set(key,(status.get(key)||0)+1);
  }
  const blocks = [
    ['Actions at issue',Array.from(status,([k,n])=>k+'   '+n+'   ('+Number((100*n/actions.length).toFixed(1))+'%)'), 'No actions'],
    ['Previous ratings',Object.entries(snapshot.trends?.ratings||{}).map(([k,n])=>k+'   '+value(n)+' / 10')],
    ['Toolbox talks (manual history)',Object.entries(snapshot.trends?.toolbox_talks||{}).map(([k,n])=>k+'   '+value(n))]
  ];
  const lines = blocks.map(([,items,fallback])=>items.length?items.flatMap(v=>wrap(v,246,9.5)):[fallback||missing]);
  const blockH = 31+Math.max(2,...lines.map(a=>a.length))*12;
  blocks.forEach(([title],i)=>{
    const x=L+264*i;
    rect(x,y,258,blockH,pale);
    text(title,x+6,y+5,9.5,true,navy);
    lines[i].forEach((s,j)=>text(s,x+6,y+21+j*12,9.5));
  });
  y += blockH+17;
  return y;
}

function matrix(c,y,template,bandIndex) {
  const {rect,text}=c;
  text('Risk matrix',L,y,14,true,navy);
  text('Likelihood × severity     /     '+value(template.matrix_version),R,y+3,9,true,muted,'right',540);
  y+=24;
  ['Likelihood / Severity',...severity.map((s,i)=>s+' '+(i+1))].forEach((s,i)=>{
    rect(L+132*i,y,131,23,navy);
    text(s,L+132*i+66,y+6,9,true,white,'center',125);
  });
  for (let l=5;l>=1;l--) {
    y+=24;
    rect(L,y,131,23,pale);
    text(likelihood[l-1]+' '+l,L+66,y+6,9,true,navy,'center');
    for (let s=1;s<=5;s++) {
      const n=l*s,i=bandIndex(n);
      rect(L+132*s,y,131,23,tint[i]);
      text(n+'  ·  '+bands[i],L+132*s+66,y+6,9,true,ink,'center');
    }
  }
}

// The layout follows the client's four separate distributions. Only supplied
// aggregates are authoritative; totals never imply a fabricated breakdown.
function charts(c,top,snapshot,newPage) {
  const {rect,text,wrap}=c;
  const series = [
    ['Injuries by entity','by_entity'],['Injury categories','by_category'],
    ['Days lost by entity','days_by_entity'],['Injuries by body part','by_body_part']
  ].map(([title,key])=>{
    const rows = Object.entries(snapshot.accidents?.[key]||{}).map(([label,n])=>({
      label:wrap(label,174,9), n:Number.isFinite(n) && n>=0?n:null
    }));
    return {title,rows,max:Math.max(1,...rows.map(r=>r.n||0))};
  });
  function start(y) {
    text('Accident statistics',L,y,13,true,navy);
    text('Closed or resolved internal injuries with a named reporter, by site area     /     '+period(snapshot.body.period_start,snapshot.body.period_end),R,y+3,9,false,muted,'right',595);
    series.forEach(({title,rows},i)=>{
      const x=L+198*i;
      rect(x,y+23,191,1,rule);
      text(title,x,y+31,10,true,navy);
      if (!rows.length) text(missing,x,y+53,9,false,muted);
    });
    return y+52;
  }
  let y = start(top);
  const count = Math.max(...series.map(s=>s.rows.length));
  for (let j=0;j<count;j++) {
    const h = Math.max(...series.map(s=>s.rows[j]?.label.length||0))*11+19;
    if (y+h>BOTTOM) y=start(newPage());
    series.forEach(({rows,max},i)=>{
      const item=rows[j];
      if (!item) return;
      const x=L+198*i;
      item.label.forEach((s,k)=>text(s,x,y+11*k,9));
      const barY=y+item.label.length*11+3;
      rect(x,barY,122,7,pale);
      if (item.n) rect(x,barY,122*item.n/max,7,blue);
      text(value(item.n),x+185,barY-2,9,true,blue,'right',61);
    });
    y+=h;
  }
  return y+(count?0:20);
}

function summary(c,snapshot,top,newPage) {
  const {row,text,wrap}=c, {template:t,body:b}=snapshot, roles=t.roles||{};
  text('Project and inspection',L,top,14,true,navy);
  text(b.period_start&&b.period_end?'Reporting period   '+period(b.period_start,b.period_end):'Reporting period unavailable',R,top+4,9,true,teal,'right',430);
  let y=top+25;
  const group = (labels,fields,widths=labels.map(()=>WIDTH/labels.length))=>{
    y=row(y,widths,labels,{fill:navy,fg:white,size:9,bold:true,h:21});
    y=row(y,widths,fields,{fill:pale,size:10,h:26});
  };
  group(['Project start','Project end','Inspection date','Report submitted'],
    [t.start_date,t.end_date,b.date,snapshot.submitted_date].map(formatDate));
  group(['Location','Scope','Issuer'],[b.location,t.scope,snapshot.issuer],[244,340,208]);
  group(['Safety and Health Officer','Contracts Manager','Site Manager','Main Contractor'],
    [roles.safety_officer,roles.contracts_manager,roles.site_manager,roles.main_contractor]);
  y = y+210>BOTTOM ? newPage() : y+20;
  text('Site statistics',L,y,13,true,navy);
  text('Manual entries for this project     /     '+period(b.period_start,b.period_end),R,y+3,9,false,muted,'right',505);
  const widths=metrics.map(()=>WIDTH/metrics.length);
  y=row(y+22,widths,metrics.map(m=>m[0]),{size:8.5,fill:blue,fg:white,bold:true,h:25,center:true});
  y=row(y,widths,metrics.map(([,k])=>b.metrics?.[k]),{size:10,fill:pale,bold:true,h:30,center:true});
  y=charts(c,y+20,snapshot,newPage);
  if (b.notes) {
    const lines=wrap(b.notes,WIDTH,9.5);
    if (y+44+Math.min(lines.length,4)*12>BOTTOM) y=newPage()-16;
    text('Inspection notes',L,y+16,12,true,navy);
    y+=38;
    for (const s of lines) {
      if (y+12>BOTTOM) {y=newPage();text('Inspection notes continued',L,y,12,true,navy);y+=22;}
      text(s,L,y,9.5);
      y+=12;
    }
  }
}

function register(c,body,findings,images,bandIndex,newPage) {
  const {text,wrap,rect,image}=c;
  const actions=findings.reduce((sum,f)=>sum+(f.actions?.length||0),0);
  let continuation=false;
  function heading() {
    let y=newPage();
    text('Photographic findings register'+(continuation?' continued':''),L,y,14,true,navy);
    text(findings.length+' confirmed finding'+(findings.length===1?'':'s')+'    /    '+actions+' action'+(actions===1?'':'s'),R,y+3,9.5,true,teal,'right',320);
    text('Status at publication. For current progress and verification, open the linked action in Master Action Plan.',L,y+21,9,false,muted);
    y+=41;
    rect(L,y,WIDTH,32,navy);
    let x=L;
    for (const [label,w] of columns) {
      const lines=wrap(label,w-7,8,true);
      lines.forEach((s,i)=>text(s,x+w/2,y+(32-10*lines.length)/2+10*i,8,true,white,'center',w-7));
      x+=w;
    }
    continuation=true;
    return y+32;
  }
  let y = heading();
  const startY=y;
  if (!findings.length) {
    rect(L,y,WIDTH,48,pale);
    text('No confirmed findings for this inspection.',W/2,y+17,11,true,muted,'center');
    return;
  }
  const lead=10.6, fontSize=8.4;
  findings.forEach((f,index)=>{
    const number=String(index+1).padStart(2,'0');
    const tasks=f.actions||[],ids=f.photo_ids||[];
    const band=bandIndex(f.risk);
    const description=[f.category,f.observation,f.hazard && 'Hazard: '+f.hazard,f.context && 'Verification: '+f.context].filter(Boolean).join('\n');
    for (let n=0;n<Math.max(1,tasks.length,ids.length);n++) {
      const a=tasks[n],img=images.get(ids[n]);
      const data=['',formatDate(body.date),n?'':description,'',f.location||body.location,
        f.likelihood,f.severity,f.risk+'\n'+bands[band],
        a?(tasks.length>1?'Task '+(n+1)+' of '+tasks.length+'\n':'')+a.description:(n?'':'None recorded'),
        a?.owner_name||'',a?formatDate(a.due_date):'',a?.completion_date?formatDate(a.completion_date):'—',a?statusLabel(a.status):''];
      const lines=data.map((v,i)=>wrap(v,columns[i][1]-8,fontSize,i===7));
      const lineCount=Math.max(...lines.map(block=>block.length));
      for (let offset=0;offset<lineCount;) {
        const showPhoto=!!img && offset===0;
        const min=showPhoto?82:42;
        // Keep ordinary rows intact. If even a fresh page cannot hold one
        // record, use the remaining space and label each continuation.
        const need=Math.max(min,(lineCount-offset)*lead+12);
        if (y>startY && (y+min>BOTTOM || (y+need>BOTTOM && startY+need<=BOTTOM))) y=heading();
        const count=Math.min(lineCount-offset,Math.floor((BOTTOM-y-12)/lead));
        const h=Math.max(min,count*lead+12);
        rect(L,y,WIDTH,h,index%2?pale:white);
        let x=L;
        for (let i=0;i<columns.length;i++) {
          const w=columns[i][1];
          if (i===7 && !offset) rect(x,y,w,h,tint[band]);
          rect(x,y,0.45,h,rule);
          if (i===0) {
            text(number,x+w/2,y+6,8.4,true,navy,'center');
            if (n||offset) text('cont.',x+w/2,y+18,7,false,muted,'center');
          } else if (i===3 && showPhoto) {
            image(img,x+4,y+6,w-8,56);
            text('Photo '+(n+1)+' of '+ids.length,x+w/2,y+65,7.6,false,muted,'center');
          } else {
            const centered=[1,5,6,7,10,11].includes(i);
            lines[i].slice(offset,offset+count).forEach((s,j)=>{
              text(s,x+(centered?w/2:4),y+6+j*lead,fontSize,i===7,ink,centered?'center':'left',w-8);
            });
          }
          x+=w;
        }
        rect(R-0.45,y,0.45,h,rule);
        y+=h;
        rect(L,y-0.55,WIDTH,0.55,rule);
        offset+=count;
      }
    }
  });
}

async function renderReport(snapshot,photos=new Map()) {
  const {template,body,reference,project,revision}=snapshot;
  const paper=template.paper||'A4';
  if (!['A4','A3'].includes(paper)) throw invalid('Select A3 or A4 landscape.');
  const doc=await PDFDocument.create({updateMetadata:false});
  const title='Safety, Health and Environment Report';
  doc.setTitle(title+' | '+reference+' | Revision '+revision);
  doc.setCreator('AURIS 360');
  const c=await canvas(doc,paper);
  const {text,rect,wrap,image}=c;
  const thresholds=template.thresholds||[5,10,15,20];
  if (thresholds.length!==4||!thresholds.every((n,i)=>Number.isInteger(n)&&n>(thresholds[i-1]||0)&&n<=25))
    throw invalid('Invalid risk matrix thresholds.');
  const bandIndex=n=>thresholds.filter(cut=>n>=cut).length;
  const images=new Map();
  const findings=body.findings.filter(f=>f.confirmed===true);
  for (const f of findings) {
    if (![f.likelihood,f.severity].every(n=>Number.isInteger(n)&&n>=1&&n<=5) ||
        f.risk!==f.likelihood*f.severity || (f.band && f.band.toLowerCase()!==bands[bandIndex(f.risk)].toLowerCase()))
      throw invalid('Finding does not match the confirmed risk matrix.');
    for (const id of f.photo_ids||[]) {
      if (!photos.has(id)) throw invalid('A confirmed finding is missing its photo.');
      if (!images.has(id)) images.set(id,await doc.embedJpg(Uint8Array.from(photos.get(id))));
    }
  }
  let logo;
  if (template.logo_base64) {
    const bytes=Buffer.from(template.logo_base64,'base64');
    if (bytes.length>500000) throw invalid('Template logo exceeds the size limit.');
    const source=require('sharp')(bytes,{limitInputPixels:4000000});
    if (!['png','jpeg'].includes((await source.metadata()).format)) throw invalid('Use a PNG or JPEG logo.');
    logo=await doc.embedPng(await source.rotate().resize(450,180,{fit:'inside',withoutEnlargement:true}).png().toBuffer());
  }
  const projectLines=wrap(project,490,11,true);
  const refLines=wrap(reference+'   /   Revision '+revision,280,9.5,true);
  const top=67+Math.max(projectLines.length,refLines.length)*14;
  if (top>150) throw invalid('Project or reference exceeds the running header.');
  function newPage() {
    c.add();
    text('AURIS 360',L,22,11,true,teal);
    rect(96,19,1,18,rule);
    text(title,108,17,17,true,navy);
    const right=R-(logo?86:0);
    text(template.form_ref||'Photo inspection',right,15,10,true,navy,'right',200);
    text('Version '+value(template.version),right,29,8.5,false,muted,'right',200);
    if (logo) image(logo,R-76,13,76,28);
    projectLines.forEach((s,i)=>text(s,L,46+i*14,11,true,ink));
    refLines.forEach((s,i)=>text(s,R,47+i*14,9.5,true,muted,'right'));
    rect(L,top-15,WIDTH,1.4,teal);
    return top;
  }
  summary(c,snapshot,newPage(),newPage);
  const y=drawRatings(c,newPage(),snapshot,findings);
  matrix(c,y+168>BOTTOM?newPage():y,template,bandIndex);
  register(c,body,findings,images,bandIndex,newPage);
  doc.getPages().forEach((page,i)=>{
    c.addFooter(page);
    rect(L,558,WIDTH,0.7,rule);
    text((template.name||'AURIS 360')+'   /   '+paper+' landscape',L,566,8.5,false,muted,'left',620);
    text('Page '+(i+1)+' of '+doc.getPageCount(),R,566,8.5,true,navy,'right');
  });
  return Buffer.from(await doc.save());
}

module.exports={renderReport};
