/* 同起点逐期检验。只取该期及以前的统计数据，原始发布版本不全，结果属于历史模拟。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const F=node?require('./rolling-forecast'):root.RollingForecast;
const {year,prev,shift,next,pair,provinces,names}=R;
const {sum,volume,rate}=F;
const before=t=>shift(t,pair(t)?-2:-1);
const bound=(x,l,h)=>Math.min(h,Math.max(l,x));
const mean=xs=>sum(xs)/xs.length;
const candidates=['trend','normal','smooth','economy','sector'];
const labels={trend:'近六期趋势',normal:'原气温法',smooth:'多期趋势与冷暖修正',economy:'工业指标修正',sector:'分项加总',blend:'滚动组合',base:'沿用上年同期'};
const cache=new WeakMap();
function memo(r,k,make){
  if(!cache.has(r))cache.set(r,new Map());
  const m=cache.get(r);
  if(!m.has(k))m.set(k,make());
  return m.get(k);
}
function data(r,id){
  return memo(r,id,()=>{
    const area=r.areas[id],climate=r.source.climate.regions.find(x=>x.id===id);
    const industry=r.source.industry.regions.find(x=>x.id===id);
    const group=r.source.sector.groups.find(x=>x.id===id);
    const facts=new Map(),power=new Map(),parts=new Map(),fits=[];
    for(const x of climate.records){
      if(x.fit)fits.push(x.fit);
      if(!pair(x.ym))facts.set(x.ym,x);
      power.set(x.ym,x.a);
      if(!power.has(prev(x.ym)))power.set(prev(x.ym),x.b);
    }
    for(const x of area.data)power.set(x.ym,volume(x));
    for(const x of [...(industry?.facts||[]),...area.current.filter(q=>q.kind==='工业')])facts.set(x.ym,x);
    for(const x of [...(group?.history||[]),...area.parts]){
      // 广西和海南的 2 月单月不能当作 1—2 月累计。
      if(!pair(x.ym)||x.kind==='pair'||x.kind==='分项')parts.set(x.ym,x.values);
    }
    const months=[...power.keys()].filter(t=>!pair(t)&&power.has(prev(t))).sort();
    return {r,id,area,climate,industry,group,facts,power,parts,fits,months,dd:F.station(r,id)};
  });
}
function fitAt(d,t){
  const fit=t>=d.r.base?d.climate.fit:d.fits.filter(z=>z[4]<=t).at(-1);
  if(!fit||fit[4]>t)throw Error('缺少截至 '+t+' 可用的气温参数');
  return {c:fit[0]/100,h:fit[1]/100,k:fit[2]/100,end:fit[4]};
}
function cal(d,t){
  if(!t.endsWith('-03'))return 0;
  const f=d.r.source.climate.festivals,v=y=>f[y]?.[3]??(y===2028?0:null);
  const a=v(year(t)),b=v(year(t)-1);
  return a==null||b==null?null:a-b;
}
function delta(d,p,t,observed,cut){
  if(pair(t))return 0;
  const base=d.dd.get(prev(t)),z=cal(d,t);
  if(!base||prev(t)>cut||z==null)return null;
  const m=observed?[t]:Array.from({length:10},(_,i)=>shift(t,-12*(i+1)));
  if(m.some(v=>v>cut||!d.dd.has(v)))return null;
  const diff=i=>mean(m.map(v=>d.dd.get(v)[i]))-base[i];
  return bound(p.c*diff(0)+p.h*diff(1)+p.k*z,-.25,.30);
}
// 滞后一期的工业增加值和产品产量同比，不能用待预测期实际值。单项缺数时不外推。
function economic(d,months,cut,adjusted){
  const signal=t=>{
    const a=d.facts.get(t),b=d.facts.get(prev(t));
    if(!Number.isFinite(a?.iva))return null;
    return [bound(a.iva,-30,30),a.output>0&&b?.output>0?bound(rate(a.output,b.output),-60,60):null];
  };
  const current=months.at(-1);
  const now=signal(current);
  if(!now||current!==(pair(cut)?shift(cut,-2):cut))return null;
  const history=[];
  for(const t of months.slice(-25)){
    const prevMonth=before(t);
    const a=signal(pair(prevMonth)?shift(prevMonth,-2):prevMonth);
    if(a&&adjusted.has(t))history.push({a,y:bound(100*(adjusted.get(t)-1),-25,25)});
  }
  const effects=[];
  for(let j=0;j<now.length;j++){
    const h=history.filter(q=>Number.isFinite(q.a[j]));
    if(h.length<12||!Number.isFinite(now[j]))continue;
    const mx=mean(h.map(x=>x.a[j])),my=mean(h.map(x=>x.y));
    const xx=sum(h,q=>(q.a[j]-mx)**2);
    if(xx<1e-6)continue;
    const slope=sum(h,q=>(q.a[j]-mx)*(q.y-my))/(xx*2);
    effects.push({name:j?d.industry.product+'产量':'规上工业增加值',value:now[j],n:h.length,
      effect:bound(slope*(now[j]-mx),-3,3)});
  }
  return effects.length?{ym:current,effects,add:mean(effects.map(x=>x.effect))/100}:null;
}
function inputs(d,t,subtract=()=>0){
  const p=fitAt(d,t),months=d.months.filter(m=>m<=t),adjusted=new Map();
  const qty=m=>d.power.get(m)-subtract(m);
  for(const m of months.slice(-25)){
    const w=delta(d,p,m,true,t);
    if(w!==null)adjusted.set(m,qty(m)/qty(prev(m))/(1+w));
  }
  function ratio(n,normal){
    const h=months.slice(-n);
    if(h.length!==n||normal&&h.some(q=>!adjusted.has(q)))return null;
    return sum(h,qty)/sum(h,m=>normal?qty(m)/adjusted.get(m):qty(prev(m)));
  }
  const h=months.slice(-6);
  const round=v=>Math.round((v+1e-9)*100)/100;
  const raw=sum(h,m=>round(d.power.get(m))-subtract(m))/sum(h,m=>round(d.power.get(prev(m)))-subtract(prev(m)));
  const neutral=ratio(6,true),standard=d.id==='cn'&&neutral?neutral:raw;
  const multi=mean([3,6,12].map(n=>ratio(n,true)??ratio(n,false)).filter(Number.isFinite));
  const eco=economic(d,months,t,adjusted);
  const partGrowth=d.group&&h.every(m=>d.parts.has(m)&&d.parts.has(prev(m)))?
    d.group.names.map((_,i)=>bound(sum(h,m=>d.parts.get(m)[i])/sum(h,m=>d.parts.get(prev(m))[i]),.7,1.5)):null;
  return {t,p,raw,standard,multi,neutral,eco,partGrowth,qty};
}
function weights(history,active){
  const recent=history.filter(x=>!pair(x.ym)&&active.every(k=>x.available.includes(k))).slice(-12);
  const score=active.map(k=>recent.length<6?1:1/(.01+sum(recent,x=>Math.abs(x[k]-x.actual))/sum(recent,x=>x.actual)));
  return {n:recent.length,values:Object.fromEntries(active.map((k,i)=>[k,.25/active.length+.75*score[i]/sum(score)]))};
}
// 每个起报期的权重只用此前已经公布实绩的单步误差。递推的基数继承自身方法的预测。
function project(d,t,history,dates,extra=0,subtract,selected){
  const input=inputs(d,t,subtract),{raw,standard,multi,eco,partGrowth,p,qty}=input;
  const carry=new Map(),parts=new Map(),rows=[];
  const decay=i=>Math.exp(-i/3);
  for(const [i,ym] of dates.entries()){
    const prior=prev(ym),last=carry.get(prior),carried=!!last;
    const base=last?.blend??qty(prior);
    if(!(base>0))throw Error(names[d.id]+' 缺少有效的同期电量 '+prior);
    const w=carried?0:delta(d,p,ym,false,t),wx=w??0;
    const cold=+(1+wx).toFixed(9),add=eco&&!pair(ym)?eco.add*decay(i):0;
    // 分项先分别外推，再对照总量。首两月缺合计时停用该候选。
    const prevParts=carried?parts.get(prior):d.parts.get(prior);
    const values=prevParts&&partGrowth?prevParts.map((v,j)=>v*partGrowth[j]):null;
    if(values)parts.set(ym,values);
    const structure=values?sum(values)/sum(prevParts):null;
    const available=['trend','normal','smooth'];
    if(eco&&!pair(ym))available.push('economy');
    if(values)available.push('sector');
    const mix=selected?.[i]?.mix??weights(history,available),v=mix.values;
    const economicImpact=(v.economy||0)*add,structureImpact=(v.sector||0)*((structure??multi)-multi);
    const trendFactor=v.trend*raw+v.normal*standard+(1-v.trend-v.normal)*multi;
    const climateImpact=(v.normal*standard+(v.smooth+(v.economy||0))*multi)*wx;
    const growth=trendFactor+economicImpact+structureImpact+extra/100;
    const trend=base*growth,weather=base*climateImpact,blend=trend+weather;
    if(!(blend>0&&Number.isFinite(blend)))throw Error('组合预测超出有效范围，请核对参数');
    const get=k=>last?last[k]:base;
    const row={ym,prior,base,carried,available,mix,values,trend,weather,blend,
      growth,trendImpact:base*(trendFactor-1),economic:base*economicImpact,structure:base*structureImpact,
      manual:base*extra/100,baseModel:get('baseModel'),normal:get('normal')*standard*cold,trendModel:get('trendModel')*raw,
      smooth:get('smooth')*multi*cold,economy:get('economy')*(multi+add)*cold,sector:get('sector')*(structure??multi),
      missing:w===null,fitEnd:p.end};
    rows.push(row);carry.set(ym,row);
  }
  return {input,rows};
}

function trace(r,id,t){
  return memo(r,'trace/'+id+'/'+t,()=>{
    if(id==='sum'){
      const pools=provinces.map(k=>trace(r,k,t));
      return pools[0].map((x,i)=>{
        const all=pools.map(list=>list[i]);
        if(all.some(y=>y.ym!==x.ym||y.origin!==x.origin))throw Error('分省检验期不一致');
        const out={origin:x.origin,ym:x.ym,lead:x.lead,available:candidates.filter(k=>all.every(y=>y.available.includes(k)))};
        for(const k of ['actual','base','blend',...candidates])out[k]=sum(all,q=>q[k]);
        return out;
      });
    }
    const d=data(r,id),rows=[],observed=[];
    for(let m='2024-02';m<t;m=next(m)){
      const dates=F.horizon(m).filter(x=>x<=t);
      const test=project(d,m,observed,dates);
      test.rows.forEach((q,i)=>{
        const item={origin:m,ym:q.ym,lead:i+1,actual:d.power.get(q.ym),base:q.baseModel,
          normal:q.normal,trend:q.trendModel,smooth:q.smooth,economy:q.economy,sector:q.sector,
          blend:q.blend,available:q.available,fitEnd:q.fitEnd,mix:q.mix};
        rows.push(item);
        if(i===0)observed.push(item);
      });
    }
    return rows;
  });
}
function estimate(r,id,t,extra=0,subtract){
  const d=data(r,id);
  const make=()=>{
    const history=trace(r,id,t).filter(x=>x.lead===1);
    const selected=subtract?estimate(r,id,t,extra).rows:null;
    return project(d,t,history,F.horizon(t),extra,subtract,selected);
  };
  return subtract?make():memo(r,'estimate/'+id+'/'+t+'/'+extra,make);
}
function predict(r,id,t,extra){
  const {rows}=estimate(r,id,t,extra),a=r.areas[id],y=year(t);
  const ytd=a.map.get(t).ytd,prior=a.map.get((y-1)+'-12')?.ytd;
  const forecast=rows.map(q=>({...q,value:q.blend,factor:q.blend/q.trend,
    source:q.carried?'上年组合预测递推':pair(q.ym)?'上年 1—2 月累计':a.map.get(q.prior)?.residual?'上年累计差分':'上年同月'}));
  const missing=rows.filter(q=>q.missing).map(q=>names[id]+' '+q.ym+' 缺少同期气温或日历，取消当期气温修正');
  return {id,name:names[id],asOf:t,ytd,prior,current:ytd+sum(rows.filter(q=>year(q.ym)===y),q=>q.blend),
    future:sum(rows.filter(q=>year(q.ym)>y),q=>q.blend),growth:rows[0].growth,sample:F.six(a,t),
    extra,method:'blend',rows:forecast,missing};
}
function score(list,k){
  const denom=sum(list,x=>x.actual);
  return {n:list.length,wape:denom?100*sum(list,x=>Math.abs(x[k]-x.actual))/denom:null,
    bias:denom?100*sum(list,x=>x[k]-x.actual)/denom:null};
}
// 与起报步长和统计口径一致的相对误差。1—2 月合计绝不与单月混算。
function interval(list,k,lead,combined){
  const h=list.filter(x=>x.lead===lead&&pair(x.ym)===combined),errors=[];
  let covered=0,checked=0;
  function width(){
    if(errors.length<10)return null;
    const sorted=errors.slice().sort((a,b)=>a-b);
    return sorted[Math.ceil(.8*(sorted.length+1))-1];
  }
  for(const x of h){
    const w=width(),e=Math.abs(x.actual/x[k]-1);
    if(w!=null){checked++;if(e<=w)covered++}
    errors.push(e);
  }
  return {n:errors.length,checked,covered,width:width()};
}
function diagnostics(r,id,t){
  const d=data(r,id),a=estimate(r,id,t);
  const windows=[3,6,12].map(n=>{
    const start=shift(t,1-n),ms=[];
    for(let m=start;m<=t;m=shift(m,1)){
      if(m.endsWith('-01')||pair(m)&&m===start)continue;
      if(d.power.has(m)&&d.power.has(prev(m)))ms.push(m);
    }
    const count=sum(ms,q=>pair(q)?2:1);
    return {n,count,start,ms,now:sum(ms,q=>d.power.get(q)),last:sum(ms,q=>d.power.get(prev(q)))};
  });
  const q=a.rows.find(x=>!pair(x.ym));
  return {id,windows,mix:q.mix,ym:q.ym,eco:a.input.eco,calibrated:a.input.neutral!==null,
    parts:!!a.input.partGrowth,station:d.climate.station};
}
// 历史 1 月份额先按实际天数调整，再按春节影响日分布插值。控制在研究方案允许范围内。
function spring(r,id,y){
  const date=r.source.climate.festivals[y]?.[0]||(y===2028?'2028-01-26':null);
  if(!date)return null;
  const days=y=>new Date(Date.UTC(y,2,0)).getUTCDate();
  function span(s){
    const period=[0,0,0],phase=[[0,0,0],[0,0,0],[0,0,0]];
    for(let i=-8;i<=12;i++){
      const m=new Date(Date.parse(s)+i*86400000).getUTCMonth();
      const w=i<-2?(9+i)/7*.65:i<=6?1:(13-i)/7*.70;
      period[m]+=w;phase[i<-2?0:i<=6?1:2][m]++;
    }
    const day=i=>new Date(Date.parse(s)+i*86400000).toISOString().slice(5,10);
    return {period,phase,dates:[[-8,-3],[-2,6],[7,12]].map(([a,b])=>day(a)+' 至 '+day(b))};
  }
  const sample=data(r,id).climate.spring,when=span(date);
  const h=sample.map(x=>({x:span(x.date).period[0],y:x.jan/(x.jan+x.feb)-31/(31+days(x.year))}));
  if(h.length<3)return null;
  const mx=mean(h.map(x=>x.x)),my=mean(h.map(x=>x.y));
  const slope=sum(h,q=>(q.x-mx)*(q.y-my))/Math.max(1e-8,sum(h,q=>(q.x-mx)**2));
  const share=bound(Math.round(200*(31/(31+days(y))+my+slope*(when.period[0]-mx)))/2,35,65);
  return {date,share,...when,n:h.length};
}
const api={labels,before,predict,trace,estimate,diagnostics,interval,score,spring};
if(node)module.exports=api;else root.AdaptiveForecast=api;
})(globalThis);
