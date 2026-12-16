/* 归档参数固定，近六期趋势、基期、冷暖指标和投产计划随当前资料版本计算。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register.js'):root.MonthlyRegister;
const adaptive=()=>node?require('./adaptive-forecast.js'):root.AdaptiveForecast;
const {names,provinces,year,shift,next,prev,pair}=R;
const sum=(xs,key)=>xs.reduce((a,x)=>a+(key?key(x):x),0);
const by=(a,b)=>a.ym.localeCompare(b.ym);
const rate=(a,b)=>b>0?100*(a/b-1):null;
const clamp=v=>Math.max(.75,Math.min(1.3,v));
const volume=x=>x&&(pair(x.ym)?x.ytd:x.actual);
const block=t=>pair(t)?[shift(t,-1),t]:[t];
const label=t=>pair(t)?t.slice(0,4)+' 年 1—2 月':t;
function horizon(t){
  const end=(year(t)+1)+'-12',periods=[];
  for(let m=next(t);m<=end;m=next(m))periods.push(m);
  return periods;
}
function six(area,t){
  const rows=area.data.filter(q=>q.ym<=t&&!pair(q.ym)&&area.map.has(prev(q.ym))).slice(-6);
  if(rows.length!==6)throw Error(area.name+' 缺少连续可比较的六期用电资料');
  const round=v=>Math.round((v+1e-9)*100)/100;
  return rows.map(q=>({ym:q.ym,actual:round(q.actual),base:round(volume(area.map.get(prev(q.ym))))}));
}
function station(reg,id,site){
  const src=reg.source, climate=src.climate.regions.find(q=>q.id===id);
  const city=site&&src.cities.regions.find(r=>r.id===id)?.sites.find(s=>s.name===site);
  const history=city?city.dd:climate.dd,begin=city?src.cities.metStart:src.climate.start;
  const target=site||(id==='cn'?'十城加权':src.cities.regions.find(q=>q.id===id).sites[0].name);
  const entries=new Map(history.map((z,i)=>[shift(begin,i),city?[z[1],z[2]]:z.slice(0,2)]));
  for(const item of reg.areas[id].current)if(item.kind==='气温'&&item.site===target)entries.set(item.ym,item.dd);
  return entries;
}
function coeff(reg,id){
  const [c,h,k]=reg.source.climate.regions.find(q=>q.id===id).fit;
  return {c:c/100,h:h/100,k:k/100};
}
function festival(reg,t){
  if(!t.endsWith('-03'))return 0;
  const f={...reg.source.climate.festivals,'2028':[null,null,null,0]};
  return f[year(t)]&&f[year(t)-1]?f[year(t)][3]-f[year(t)-1][3]:null;
}
function normal(reg,dd,p,t){
  if(pair(t))return 1;
  const prior=dd.get(prev(t)),old=Array.from({length:10},(_,j)=>dd.get(shift(t,-12*(j+1))));
  if(!prior||old.some(z=>!z))return null;
  const cal=festival(reg,t);
  if(cal===null&&p.k!==0)return null;
  const diff=j=>sum(old,x=>x[j])/10-prior[j];
  return +clamp(1+p.c*diff(0)+p.h*diff(1)+p.k*cal).toFixed(9);
}
function nationalFactor(reg,dd,p,sample){
  const refs=[];
  for(const q of sample){
    const cur=dd.get(q.ym),old=dd.get(prev(q.ym)),cal=festival(reg,q.ym);
    if(!cur||!old||cal===null)return null;
    refs.push(q.base*clamp(1+p.c*(cur[0]-old[0])+p.h*(cur[1]-old[1])+p.k*cal));
  }
  return sum(sample,x=>x.actual)/sum(refs);
}
function predict(reg,id,asOf,extra=0,method='normal',custom=null){
  const area=reg.areas[id],t=asOf||area.asOf;
  if(!area.map.has(t)||t<reg.base||!Number.isFinite(extra)||Math.abs(extra)>10)throw Error('请检查有效资料期和增速调整范围');
  if(method==='blend')return adaptive().predict(reg,id,t,extra);
  if(!['trend','normal','base'].includes(method))throw Error('未知的预测方法');
  const sample=six(area,t),dd=custom?.dd||station(reg,id),p=custom?.fit||coeff(reg,id);
  const raw=sum(sample,x=>x.actual)/sum(sample,x=>x.base);
  const neutral=id==='cn'&&method==='normal'?nationalFactor(reg,dd,p,sample):null;
  const growth=(method==='base'?1:neutral??raw)+extra/100;
  const missing=[],rows=[],carry=new Map();
  if(id==='cn'&&method==='normal'&&neutral===null)missing.push('近六期气温未齐，前期趋势未作气温修正');
  for(const ym of horizon(t)){
    const prior=prev(ym),carried=carry.has(prior);
    const base=carried?carry.get(prior):volume(area.map.get(prior));
    if(!(base>0))throw Error(area.name+' 缺少同期基数 '+prior);
    let factor=1,source=carried?'上年预测递推':pair(ym)?'上年 1—2 月累计':area.map.get(prior)?.residual?'上年累计差分':'上年同月';
    if(!carried&&!pair(ym)&&method==='normal'){
      factor=normal(reg,dd,p,ym);
      if(factor===null){
        missing.push(ym+' 缺同期气温或日历资料，未作温度与日历修正');
        factor=1;source+=' · 未修正';
      }
    }
    const trend=base*growth,value=trend*factor;
    if(!(value>0&&Number.isFinite(value)))throw Error('参数调整导致预测无效');
    rows.push({ym,prior,base,trend,weather:value-trend,value,source,factor,carried});
    carry.set(ym,value);
  }
  const y=year(t),ytd=area.map.get(t).ytd,prior=area.map.get((y-1)+'-12')?.ytd;
  const current=ytd+sum(rows.filter(x=>year(x.ym)===y),x=>x.value);
  const future=sum(rows.filter(x=>year(x.ym)>y),x=>x.value);
  return {id,name:names[id],asOf:t,ytd,prior,current,future,growth,sample,extra,method,rows,missing};
}
function totals(reg,id='sum',extra=0,method='normal',cutoff){
  const t=cutoff||(id==='sum'?reg.common:reg.areas[id].asOf);
  const list=(id==='sum'?provinces:[id]).map(k=>predict(reg,k,t,extra,method));
  const add=k=>sum(list,v=>v[k]);
  const rows=list[0].rows.map((r,i)=>{
    const out={...r};
    for(const k of ['value','trend','base','weather'])out[k]=sum(list,v=>v.rows[i][k]);
    if(list.some(v=>v.rows[i].source.endsWith('未修正')))out.source=out.source.split(' · ')[0]+' · 有未修正项';
    return out;
  });
  return {list,id,asOf:t,ytd:add('ytd'),prior:add('prior'),current:add('current'),future:add('future'),rows,
    missing:[...new Set(list.flatMap(q=>q.missing))]};
}
// Actual month vs prior year under the same weather coefficients. January and February are one release.
function climate(reg,id,t){
  const a=reg.areas[id],prior=volume(a.map.get(prev(t))),now=volume(a.map.get(t));
  const dd=station(reg,id),p=coeff(reg,id),ms=block(t);
  if(!prior||!now||ms.some(m=>!dd.has(m)||!dd.has(prev(m))))return null;
  const delta=i=>sum(ms,m=>dd.get(m)[i]-dd.get(prev(m))[i])/ms.length;
  const cool=prior*p.c*delta(0),heat=prior*p.h*delta(1);
  return {prior,now,cool,heat,change:now-prior,rest:now-prior-cool-heat};
}
function city(reg,id,t,key,C){
  const r=reg.source.cities.regions.find(z=>z.id===id),s=r.sites.map(x=>station(reg,id,x.name));
  const w=C.shares(r,key),dd=new Map(),missing=[];
  for(let month=reg.source.cities.metStart;month<=t;month=shift(month,1)){
    const gap=r.sites.filter((x,i)=>w[i]&&!s[i].has(month));
    if(gap.length){missing.push(...gap.map(v=>v.name+' '+month));continue}
    dd.set(month,[0,1].map(j=>sum(s.map((m,i)=>w[i]?w[i]*m.get(month)[j]:0))));
  }
  const fit=C.model(r,key).fit;
  return {missing,fc:predict(reg,id,t,0,'normal',{dd,fit})};
}
function industrial(reg,id,C){
  const a=reg.areas[id],r=reg.source.industry.regions.find(x=>x.id===id);
  const facts=r.facts.concat(a.current.filter(x=>x.kind==='工业'&&x.ym<=a.asOf)).sort(by);
  const end=facts.at(-1).ym,cut=pair(a.asOf)?shift(a.asOf,-2):a.asOf;
  const need=[];
  for(let m=next(reg.base);m<=cut;m=next(m))if(!pair(m)&&!facts.some(q=>q.ym===m))need.push(m);
  if(need.length)return {id,need,end};
  const records=r.records.slice();
  for(const q of a.data.filter(q=>q.ym>reg.base&&!pair(q.ym))){
    const ref=shift(q.ym,-1);
    const fc=predict(reg,id,ref).rows[0];
    records.push({ym:q.ym,actual:q.actual,base:fc.base,normal:fc.value});
  }
  const estimate=predict(reg,id,a.asOf),first=estimate.rows.find(x=>!pair(x.ym));
  const forecast={ym:first.ym,base:first.base,normal:first.value};
  return {id,end,need,estimate:C.roll({...r,facts,records,forecast}).next};
}

function sectors(reg,id,C){
  const g=reg.source.sector.groups.find(q=>q.id===id);
  const a=reg.areas[id],rows=g.history.slice(),need=[];
  for(let t=next(reg.base);t<=a.asOf;t=next(t)){
    const observation=a.parts.find(q=>q.ym===t);
    if(!observation){need.push(t);continue}
    rows.push({ym:t,values:observation.values,total:volume(a.map.get(t)),kind:pair(t)?'pair':'month'});
  }
  if(need.length)return {need,names:g.names};
  const ratios=C.factors(rows),fc=predict(reg,id),old=new Map(rows.map(z=>[z.ym,z])),carry=new Map(),forecasts=[];
  for(const point of fc.rows){
    const t=point.ym,prior=prev(t),ref=old.get(prior),proxy=pair(t)&&ref?.kind!=='pair';
    let inputs=ref?.values||carry.get(prior);
    if(proxy){
      const before=old.get((year(prior)-1)+'-12');
      if(!before||!ref)return {need:[prior+' 冬季分项'],names:g.names};
      inputs=ref.values.map((z,i)=>z+before.values[i]);
    }
    if(!inputs)return {need:[prior],names:g.names};
    const raw=inputs.map((x,i)=>x*ratios.values[i]);
    const values=C.allocate(raw,point.value);
    carry.set(t,raw);forecasts.push({ym:t,values,total:point.value,proxy});
  }
  return {need,forecasts,names:g.names,latest:rows.at(-1),ratios};
}
// Project changes are evaluated by stripping the same plan from both the trend and the base.
function projects(reg,C,extra=0,method='normal',util=70,settings={}){
  if(!Number.isFinite(util)||util<0||util>100)throw Error('利用水平应在 0 至 100 之间');
  const delay=settings.delay??0;
  if(!Number.isInteger(delay)||delay<0||delay>24)throw Error('投产推迟月数应为 0 至 24 的整数');
  const forecast=settings.forecast||totals(reg,settings.id||'sum',extra,method,settings.cutoff);
  const plans=C.preset(reg.source.project,'plan').map(x=>({...x,use:util,
    start:x.start>forecast.asOf?shift(x.start,delay):x.start}));
  const rows=forecast.list.map(fc=>{
    const items=plans.filter(x=>x.region===fc.id);
    const amount=t=>sum(items,p=>sum(block(t),m=>C.energy(p,m)));
    const h=fc.sample,netBase=sum(h,z=>z.base-amount(prev(z.ym))),netCur=sum(h,z=>z.actual-amount(z.ym));
    if(netBase<=0||netCur<=0)throw Error('项目电量超出趋势样本');
    const factor=(method==='base'?1:netCur/netBase)+extra/100;
    // 组合的各月修正不同。扣除已投产项目后按同一组已检验权重重算。
    const stripped=method==='blend'&&items.length?adaptive().estimate(reg,fc.id,fc.asOf,extra,amount).rows:null;
    const carry=new Map(),details=[];
    for(const point of fc.rows){
      const ref=point.carried?carry.get(point.prior):point.base-amount(point.prior);
      const rest=method==='blend'?(stripped?stripped[details.length].blend:point.value):ref*point.factor*factor;
      if(!(rest>0))throw Error('项目电量已超过省级同期基数');
      carry.set(point.ym,rest);
      const full=amount(point.ym),diff=point.value-rest;
      const included=Math.abs(diff)<1e-10?0:diff;
      details.push({ym:point.ym,base:point.value,full,included,net:full-included,result:rest+full});
    }
    const after=details.filter(z=>year(z.ym)>year(fc.asOf));
    const totals=Object.fromEntries(['base','full','included','net','result'].map(k=>[k,sum(after,x=>x[k])]));
    return {id:fc.id,name:fc.name,count:items.length,details,...totals};
  });
  return {rows,plans,forecast,total:Object.fromEntries(['base','full','included','net','result'].map(k=>[k,sum(rows,x=>x[k])]))};
}
function review(reg){
  const rows=[];
  for(const id of R.ids){
    const a=reg.areas[id],t=a.asOf,latest=a.map.get(t),prior=a.map.get(prev(t));
    const climateReady=block(t).every(m=>station(reg,id).has(m));
    const group=reg.source.sector.groups.find(g=>g.id===id);
    const need=[];
    if(group)for(let k=next(reg.base);k<=t;k=next(k))if(!a.parts.some(q=>q.ym===k))need.push(k);
    const industry=[];
    if(id!=='cn')for(let k=next(reg.base);k<=t;k=next(k))if(!pair(k)&&!a.current.some(q=>q.kind==='工业'&&q.ym===k))industry.push(k);
    rows.push({id,t,latest,prior,climateReady,need:group?need:null,industry:id==='cn'?null:industry});
  }
  return rows;
}
// 按每批资料第一次可用时的快照，核对前一统计期推算的下一期基准。
// 归档不含逐期发布日期时不能声称是事前预测，历史修订不重写首次实绩。
function playback(source,events,edition,id){
  if(!events.length||edition==='base')return [];
  const group=id==='sum'?provinces:[id];
  const dates=[...new Set(events.filter(x=>group.includes(x.id)&&x.kind==='用电'&&
    (edition==='latest'||x.published<=edition)).map(x=>x.published))].sort();
  const base=R.load(source,[]),out=[];
  let last=base,prior=base.base;
  for(const date of dates){
    const now=R.load(source,events,date),end=id==='sum'?now.common:now.areas[id].asOf;
    if(end<=prior)continue;
    const p=totals(last,id,0,'normal',prior);
    for(const q of p.rows.filter(x=>x.ym<=end)){
      const actual=sum(group,k=>volume(now.areas[k].map.get(q.ym)));
      out.push({asOf:prior,ym:q.ym,date,actual,value:q.value,diff:q.value-actual,kind:q.source});
    }
    prior=end;last=now;
  }
  return out;
}
const api={coeff,playback,predict,totals,station,city,industrial,climate,projects,sectors,review,horizon,six,volume,label,sum,rate};
if(node)module.exports=api;else root.RollingForecast=api;
})(globalThis);
