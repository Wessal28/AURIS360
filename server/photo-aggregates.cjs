'use strict';

// The caller checks Incident Management and register export permission and
// supplies an authenticated, company-filtered PostgREST GET. No service key
// or raw incident text is used to build the four report distributions.
const {id}=require('./photo-validation.cjs');
const categories=new Map([
  ['fatality','Fatality'], ['lti','Lost time injury'], ['medical_treatment','Medical treatment'],
  ['first_aid','First aid'], ['restricted_work','Restricted work']
]);
const parts=new Map([
  ['head','Head / face'],['eye','Eye'],['neck','Neck'],['back','Back / spine'],['chest','Chest / torso'],
  ['arm_hand','Arm / hand / finger'],['leg_foot','Leg / foot / toe'],['skin','Skin'],
  ['respiratory','Respiratory'],['multiple','Multiple']
]);
function startOfDay(s) {
  if (typeof s!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return NaN;
  const t=Date.parse(s);
  return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===s?t:NaN;
}
function distribution(records,label,amount=()=>1) {
  const totals=new Map();
  for (const row of records) {
    const key=label(row);
    totals.set(key,(totals.get(key)||0)+amount(row));
  }
  return Object.fromEntries([...totals].sort(([a],[b])=>a.localeCompare(b,'en')));
}

async function aggregates(body,site_id,get,company_id) {
  try {
    id(company_id);
    id(site_id);
    // AURIS event_date is the saved incident calendar date (timestamptz).
    // Use half-open UTC bounds so times on the final date are included.
    const from=startOfDay(body.period_start), last=startOfDay(body.period_end);
    if (!(from<=last)) return {};
    const until=last+86400000;
    // user_access_allowed checks the person's permissions. Check the active
    // company's own module list as well. NULL retains the existing default.
    const query='/events?select=id,company_id,site_id,area_id,event_date,event_type,injury_type,body_part,lost_time_days,status,confidentiality,reporter_mode'
      +',companies!inner(id,active,module_access)&companies.active=eq.true&companies.or=(module_access.is.null,module_access.cs.%7Bevents%7D)'
      +'&site_id=eq.'+site_id+'&event_date=gte.'+new Date(from).toISOString()+'&event_date=lt.'+new Date(until).toISOString()
      +'&status=in.(closed,resolved)&confidentiality=eq.internal&reporter_mode=eq.named&event_type=eq.injury&order=id.asc&limit=500';
    const records=[];
    let cursor='';
    // Probe the next page even for a short page. An installation may have
    // a lower row limit. Never publish an incomplete or mixed-scope series.
    for (let page=0;;page++) {
      if (page>=12) return {};
      const rows=await get(query+(cursor?'&id=gt.'+cursor:''));
      if (!Array.isArray(rows)) return {};
      if (!rows.length) break;
      for (const row of rows) {
        const when=Date.parse(row.event_date);
        const company=row.companies;
        if (company?.id!==company_id || company.active!==true ||
            !(company.module_access===null || Array.isArray(company.module_access)&&company.module_access.includes('events')) ||
            id(row.id)<=cursor || row.company_id!==company_id || row.site_id!==site_id ||
            !(when>=from&&when<until) || row.event_type!=='injury' || !['closed','resolved'].includes(row.status) ||
            row.confidentiality!=='internal' || row.reporter_mode!=='named') return {};
        cursor=row.id;
        if (row.injury_type!=='near_miss') records.push(row);
      }
    }
    if (!records.length) return {};
    const accidents={
      by_category:distribution(records,r=>categories.get(r.injury_type)||'Unclassified'),
      by_body_part:distribution(records,r=>parts.get(r.body_part)||'Unclassified')
    };
    // area_id references sites. Never expose free-text departments, names
    // from incident narratives, or identifiers of other projects.
    const areas=[...new Set(records.map(r=>r.area_id).filter(Boolean))];
    if (!areas.length || areas.length>30) return {accidents};
    const labels=new Map();
    try {
      const rows=await get('/sites?select=id,company_id,parent_site_id,name,active&active=eq.true'
        +'&parent_site_id=eq.'+site_id+'&id=in.('+areas.map(id).join(',')+')');
      for (const row of rows) {
        if (row.company_id!==company_id || row.parent_site_id!==site_id || !row.active ||
            !areas.includes(row.id) || typeof row.name!=='string' || !row.name.trim() || row.name.length>120)
          return {accidents};
        labels.set(row.id,row.name.trim());
      }
    } catch { return {accidents}; }
    if (labels.size!==areas.length || new Set(labels.values()).size!==areas.length) return {accidents};
    const area=row=>labels.get(row.area_id)||'Unassigned area';
    accidents.by_entity=distribution(records,area);
    if (records.every(r=>Number.isSafeInteger(r.lost_time_days)&&r.lost_time_days>=0))
      accidents.days_by_entity=distribution(records,area,r=>r.lost_time_days);
    return {accidents};
  } catch {
    // Denied, unsupported or unavailable incident data must never make a
    // manual inspection impossible, or appear as a period with zero injuries.
    return {};
  }
}

module.exports={aggregates};
