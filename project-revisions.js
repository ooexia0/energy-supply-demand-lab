/* 研究情景的单项目修正。台账与试算使用万千瓦时，月度模型使用亿千瓦时。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const impact=()=>node?require('./tracking-impact'):root.LabTrackingImpact;
const core=()=>node?require('./project-core'):root.ProjectCore;
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const own=(v,k)=>Object.prototype.hasOwnProperty.call(v,k);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const text=(v,n)=>typeof v==='string'&&v.trim()&&v.length<=n&&!/[<>\x00-\x1f]/.test(v);
const same=(v,keys)=>object(v)&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k));
const date=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const sum=(a,fn)=>a.reduce((s,x)=>s+fn(x),0);
const bases={none:'尚未计入',prior:'已按上版计入',manual:'逐月核实已含量',catalog:'替换同编号公开计划'};
const horizons={pending:'原规划已含量待核',prior:'原规划已含上版',none:'原规划未含该事件'};
const key=e=>e.id+'/'+e.params.year;
const allowed=(e,edition)=>edition==='latest'||(edition!=='base'&&edition>=e.asOf);
function record(p,asOf,params,eventId){
  const e=p.events.find(x=>x.id===eventId)||p.events[0];
  const src=e?.sources?.find(v=>v.url&&v.published<=asOf);
  check(src&&date(e.published)&&e.published<=asOf,'请选择具有公开原文和披露日期的进展。');
  return {id:p.id,region:p.region,name:p.name,legacy:p.legacyId||'',asOf,event:e.id,
    published:e.published,fact:e.summary,url:src.url,params:JSON.parse(JSON.stringify(params)),
    coverage:'',included:[],planning:'pending',reason:''};
}
function validate(entries){
  const seen=new Set(),sites=new Map(),reverse=new Map();
  check(Array.isArray(entries)&&entries.length>0&&entries.length<=200,'项目修正清单为空或过长。');
  for(const e of entries){
    check(same(e,['id','region','name','legacy','asOf','event','published','fact','url','params','coverage','included','planning','reason']),'项目修正记录不完整。');
    check(text(e.id,75)&&/^(gd|gx|yn|gz|hn)-[a-z0-9-]+$/.test(e.id)&&e.region===e.id.slice(0,2)&&
      text(e.name,100)&&text(e.event,120)&&/^[a-z0-9-]+$/.test(e.event)&&text(e.fact,800)&&
      typeof e.legacy==='string'&&/^[0-9-]{0,50}$/.test(e.legacy),'项目归属或公开事实无效。');
    check(date(e.asOf)&&date(e.published)&&e.published<=e.asOf,'项目披露时间晚于所选资料日。');
    let url;
    try{url=new URL(e.url)}catch{}
    check(text(e.url,1300)&&url?.protocol==='https:'&&!url.username&&!url.password,'项目原文须使用有效的公开链接。');
    check(text(e.reason,180)&&own(bases,e.coverage)&&own(horizons,e.planning),'请核实已含量并填写采纳依据。');
    const p=e.params;
    check(object(p)&&Number.isInteger(p.year)&&p.year>=2000&&p.year<=2100,'项目试算年份无效。');
    const keys=['mode','year','oldStart','newStart'];
    if(p.mode==='launch'){
      keys.push('annual','utilization','ramp','peakDate','peakMW','gridPct','simultaneousPct');
      check(Array.isArray(p.ramp)&&p.ramp.length>=1&&p.ramp.length<=120&&
        (p.peakDate===''||date(p.peakDate))&&['peakMW','gridPct','simultaneousPct'].every(k=>
          p[k]===null||(Number.isFinite(p[k])&&p[k]>=0&&p[k]<=(k==='peakMW'?1e7:100))),'请核对爬坡期和峰时负荷参数。');
    }else{
      keys.push('runningMW','residualMW');
      if(p.mode==='outage')keys.push('oldEnd','newEnd');
    }
    check(same(p,keys)&&date(p.newStart)&&(p.oldStart===''||date(p.oldStart))&&
      (p.mode!=='outage'||date(p.newEnd)&&(p.oldStart?date(p.oldEnd):p.oldEnd==='')),'项目起止日或参数不完整。');
    impact().calculate(p);
    check(!seen.has(key(e)),'同一项目同一年度只能保留一项修正。');
    seen.add(key(e));
    check(!sites.has(e.id)||sites.get(e.id)===e.legacy,'同一项目的原计划编号不一致。');
    sites.set(e.id,e.legacy);
    if(e.legacy){
      check(!reverse.has(e.legacy)||reverse.get(e.legacy)===e.id,'同一公开计划不能关联多个项目。');
      reverse.set(e.legacy,e.id);
    }
    check(e.coverage!=='catalog'||e.legacy&&p.mode==='launch','项目与公开计划不对应。');
    check(e.coverage!=='prior'||p.oldStart,'上版未填起始日，不能认定已按上版计入。');
    check(Array.isArray(e.included)&&e.included.length===(e.coverage==='manual'?12:0)&&
      e.included.every(v=>Number.isFinite(v)&&Math.abs(v)<=1e9&&(p.mode==='launch'?v>=0:v<=0)),
      '须逐月填写已含量。投产填非负数，检修、退出填非正数。');
  }
}
function replace(o,e){
  validate([e]);
  const next={...o,projectRevisions:[...(o.projectRevisions||[]).filter(x=>key(x)!==key(e)),e]};
  validate(next.projectRevisions);
  return next;
}
function without(o,e){
  const next={...o};
  const kept=(o.projectRevisions||[]).filter(x=>e&&key(x)!==key(e));
  if(kept.length)next.projectRevisions=kept;else delete next.projectRevisions;
  return next;
}
function match(e,plans){
  if(!e.legacy||e.params.mode!=='launch')return null;
  return plans.find(p=>p.id===e.legacy&&p.region===e.region)||null;
}
function lines(e,plans){
  const plan=match(e,plans);
  if(e.coverage==='catalog'&&!plan)throw Error('公开计划尚未启用。请先核对项目口径。');
  const report=impact().calculate(e.params);
  return report.months.map((x,i)=>{
    // 统一方案中的同编号计划按该方案真实采用值替换，已从趋势扣除的部分不再扣第二次。
    const embedded=plan?core().energy(plan,x.month)*10000:
      e.coverage==='prior'?x.old:e.coverage==='manual'?e.included[i]:0;
    return {...x,embedded,net:x.new-embedded,catalog:!!plan};
  });
}
function active(r,o){
  return (o.projectRevisions||[]).filter(e=>allowed(e,r.edition));
}
function amounts(r,o,id,plans){
  const monthly=new Map();
  for(const e of active(r,o)){
    if(e.region!==id)continue;
    if(e.legacy&&e.params.mode==='launch'&&o.includeProjects&&!match(e,plans))throw Error(e.name+'未找到对应的公开计划，请复核编号。');
    for(const item of lines(e,plans)){
      const prev=monthly.get(item.month)||0;
      monthly.set(item.month,prev+item.net/10000);
    }
  }
  return monthly;
}
function period(monthly,ym){
  const last=monthly.get(ym)||0;
  if(!ym.endsWith('-02'))return {net:last,jan:0};
  const jan=monthly.get(ym.slice(0,4)+'-01')||0;
  return {net:jan+last,jan};
}
// 固定本次假设，仅检验项目本身的持续影响。供区约束与规划已含量不从时间差推断。
function outlook(e,year){
  const r=impact().calculate({...e.params,year,peakDate:''});
  return {year,old:r.old,new:r.new,delta:r.delta,net:e.planning==='pending'?null:e.planning==='prior'?r.delta:r.new};
}
function reconcile(r,o,e,S){
  check(r.edition==='latest','当前正在回看历史资料，请切换到最新资料后再核对项目。');
  const clean=without(o,e);
  const area=e.region,cut=r.common;
  const selected=S.calculate(r,o,area,cut);
  const before=S.calculate(r,clean,area,cut);
  const base=S.calculate(r,{...without(o),includeProjects:false},area,cut);
  const plans=clean.includeProjects?before.plans:[];
  const raw=lines(e,plans);
  const series=(fc,options)=>new Map(S.monthly(fc,options).map(m=>[m.ym,m.value]));
  const a=series(base,{...without(o),includeProjects:false}),b=series(before,clean),current=series(selected,o);
  const rows=raw.map(x=>{
    const ym=x.month,open=b.has(ym);
    if(!open)return {...x,open};
    const prior=b.get(ym)+(x.old-x.embedded)/10000;
    const next=b.get(ym)+x.net/10000;
    return {...x,open,base:a.get(ym),current:current.get(ym),prior,next,
      change:(next-current.get(ym))*10000};
  });
  const available=rows.filter(m=>m.open);
  const total=k=>sum(available,x=>x[k]);
  return {rows,cut,open:available.length,base:total('base'),prior:total('prior'),next:total('next'),current:total('current'),
    net:total('change'),delta:total('delta'),included:total('embedded'),fromPlan:!!match(e,plans),
    summer:sum(available.filter(x=>[6,7,8].includes(Number(x.month.slice(5)))),x=>x.change),
    previous:o.projectRevisions?.find(x=>key(e)===key(x))||null};
}
const api={validate,key,bases,horizons,record,replace,without,active,allowed,match,lines,amounts,period,outlook,reconcile};
if(node)module.exports=api;else root.ProjectRevisions=api;
})(globalThis);
