/* 月度水电。每个预测月仅使用截止期内的实绩，候选模型和选模窗口均按同一提前月数滚动。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const K=node?require('./peak-risk'):root.PeakRisk;
const C=node?require('./peak-calibration'):root.PeakCalibration;
const {provinces,names,shift,year}=R;
const version='水电月预测V1';
const methods={short:'只修正下月',auto:'滚动择优',base:'五年同月',recent:'前期发电修正',rain:'发电与降水修正'};
const cases={dry:'偏枯',central:'中性',wet:'偏丰'};
const gauges={basin_lancang:'澜沧江',basin_jinsha:'金沙江下游',basin_hongshui:'红水河',basin_wujiang:'乌江'};
const basins={gd:[],gx:['basin_hongshui'],yn:['basin_lancang','basin_jinsha'],gz:['basin_wujiang','basin_hongshui'],hn:[]};
const basinsText=id=>basins[id].map(k=>gauges[k]).join('、')||'未配本地流域点';
const month=x=>typeof x==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(x);
const delta=(a,b)=>12*(year(b)-year(a))+(+b.slice(5))-(+a.slice(5));
const num=Number.isFinite,days=K.days;
const sum=(a,fn=x=>x)=>a.reduce((n,x,i)=>n+fn(x,i),0);
const mean=a=>sum(a)/a.length;
const limit=(x,min,max)=>Math.max(min,Math.min(x,max));
const range=(end,count)=>Array.from({length:count},(_,i)=>shift(end,i+1-count));
const cache=(map,k,fn)=>{if(!map.has(k))map.set(k,fn());return map.get(k)};
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
function quantile(sorted,p){
  const at=(sorted.length-1)*p,l=Math.floor(at);
  return sorted[l]+(at-l)*(sorted[Math.ceil(at)]-sorted[l]);
}
// 代表点只取历史观测。完整自然月和1991—2020年同月常年值均需齐备。
function parseWeather(csv){
  const [header,...rows]=R.parseCSV(R.encode([R.columns])+csv.replace(/^\uFEFF/,''));
  const cols=['station_id','year_month','observed_days','precip_mm','group'].map(k=>header?.indexOf(k));
  check(cols.every(i=>i>=0),'降水月表字段不全');
  const stations=Object.fromEntries(Object.keys(gauges).map(k=>[k,{series:new Map(),normal:{}}]));
  const seen=new Set();
  for(const row of rows){
    const [id,ym,count,precip,group]=cols.map(i=>row[i]);
    if(!Object.hasOwn(gauges,id)||group!=='hydro_basin')continue;
    check(/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(ym)&&!seen.has(id+ym),'流域代表点月份无效或重复');
    seen.add(id+ym);
    if(+count!==days(ym)||!/^\d+(\.\d+)?$/.test(precip)||!num(+precip))continue;
    stations[id].series.set(ym,+precip);
  }
  for(const st of Object.values(stations))for(let i=1;i<=12;i++){
    const mm=String(i).padStart(2,'0');
    const series=Array.from({length:30},(_,j)=>st.series.get((1991+j)+'-'+mm));
    if(series.every(num)&&sum(series)>0)st.normal[mm]=mean(series);
  }
  const complete=Object.values(stations).map(z=>[...z.series.keys()].sort().at(-1));
  return {stations,last:complete.every(Boolean)?complete.sort()[0]:null};
}
let loading;
function loadWeather(){
  if(!loading)loading=fetch('./data/weather/monthly-degree-days.csv').then(r=>{
    check(r.ok,'本地降水月表不可用');return r.text();
  }).then(parseWeather).catch(e=>{loading=null;return {last:null,stations:{},error:e.message}});
  return loading;
}
function rainAt(weather,id,cut,n){
  if(!basins[id].length)return null;
  const dates=range(cut,n),parts=[];
  for(const key of basins[id]){
    const st=weather?.stations?.[key];
    if(!st||dates.some(t=>!num(st.series.get(t))||!num(st.normal[t.slice(5)])))return null;
    parts.push(sum(dates,t=>st.series.get(t))/sum(dates,t=>st.normal[t.slice(5)])-1);
  }
  return mean(parts);
}
// 标准化后的岭回归。截距不惩罚，常量列置零。按实际提前月数直接估计，不传入目标月实况。
function fit(rows,x){
  if(!x||rows.length<18)return null;
  const n=rows.length,m=x.length;
  const mu=x.map((_,j)=>sum(rows,q=>q.x[j])/n),center=sum(rows,q=>q.y)/n;
  const sd=mu.map((v,j)=>Math.sqrt(sum(rows,q=>(q.x[j]-v)**2)/n));
  const z=(v,j)=>sd[j]<1e-8?0:(v-mu[j])/sd[j];
  const a=x.map((_,i)=>Array.from({length:m+1},(_,j)=>i===j?n/3:0));
  for(const q of rows){
    const f=q.x.map(z);
    for(let i=0;i<m;i++){
      for(let j=0;j<m;j++)a[i][j]+=f[i]*f[j];
      a[i][m]+=f[i]*(q.y-center);
    }
  }
  for(let i=0;i<m;i++){
    const d=a[i][i];
    for(let j=i;j<=m;j++)a[i][j]/=d;
    for(let k=0;k<m;k++)if(k!==i){
      const factor=a[k][i];
      for(let j=i;j<=m;j++)a[k][j]-=factor*a[i][j];
    }
  }
  return center+sum(x.map(z),(v,i)=>v*a[i][m]);
}
function metrics(rows,read=q=>q.value){
  const usable=rows.filter(q=>num(q.actual)&&num(read(q)));
  const n=usable.length,den=sum(usable,q=>q.actual),ae=sum(usable,q=>Math.abs(read(q)-q.actual));
  return {n,mae:n?ae/n:null,wape:den>0?100*ae/den:null,bias:n?sum(usable,q=>read(q)-q.actual)/n:null};
}
function create(g,weather){
  check(g?.unit==='亿千瓦时','水电月表应以亿千瓦时为单位');
  const f=g.frequencies.monthly,ts=f.periods;
  check(ts.length&&ts.every((t,i)=>month(t)&&(!i||t>ts[i-1])),'水电月份无效或重复');
  const index=new Map(ts.map((t,i)=>[t,i])),last=ts.at(-1);
  const first=(year(ts[0])+(ts[0].endsWith('-01')?4:5))+'-12';
  const features=new Map(),profiles=new Map(),raws=new Map(),points=new Map(),choices=new Map();
  function observed(id,ym){
    const v=f.metrics.hydro[K.codes[id]]?.[index.get(ym)];
    return num(v)&&v>=0?v:null;
  }
  function profile(id,cut,ym){
    const end=year(cut)-(cut.endsWith('-12')?0:1);
    return cache(profiles,id+end+ym.slice(5),()=>{
      const dates=Array.from({length:5},(_,i)=>(end-4+i)+ym.slice(4));
      if(dates.some(t=>!num(observed(id,t))))return null;
      const vals=dates.map(t=>observed(id,t)/days(t)).sort((a,b)=>a-b);
      return {end,daily:sum(dates,t=>observed(id,t))/sum(dates,days),p20:quantile(vals,.2),p50:quantile(vals,.5),p80:quantile(vals,.8)};
    });
  }
  function generationRatio(id,cut,n){
    const dates=range(cut,n),refs=dates.flatMap(t=>[shift(t,-12),shift(t,-24),shift(t,-36)]);
    if([...dates,...refs].some(t=>!num(observed(id,t))))return null;
    const expected=sum(refs,t=>observed(id,t))/sum(refs,days)*sum(dates,days);
    return expected>0?sum(dates,t=>observed(id,t))/expected-1:null;
  }
  function input(id,cut){
    return cache(features,id+cut,()=>{
      const power=[1,3,12].map(n=>generationRatio(id,cut,n));
      const rain=[1,3].map(n=>rainAt(weather,id,cut,n));
      return {power,rain};
    });
  }
  function point(id,cut,ym){
    return cache(points,id+cut+ym,()=>{
      const p=profile(id,cut,ym);
      if(!p||p.daily<=0)return null;
      const base=p.daily*days(ym),prior=input(id,cut);
      const monthly=range(p.end+'-12',12).map(t=>profile(id,cut,t)?.daily);
      const season=monthly.every(num)?p.daily/mean(monthly)-1:null;
      const recent=prior.power.every(num)&&num(season)?[...prior.power,season]:null;
      const rain=recent&&prior.rain.every(num)?[...recent,...prior.rain]:null;
      return {base,p,season,prior,recent,rain};
    });
  }
  function raw(id,cut,ym){
    return cache(raws,id+cut+ym,()=>{
      const z=point(id,cut,ym);
      if(!z)return null;
      const h=delta(cut,ym),pairs={recent:[],rain:[]};
      for(let u=first;u<=shift(cut,-h);u=shift(u,1)){
        const t=shift(u,h),v=observed(id,t),q=point(id,u,t);
        if(!num(v)||!q)continue;
        for(const k of ['recent','rain'])if(q[k])pairs[k].push({x:q[k],y:v/q.base-1});
      }
      const forecast={base:z.base},counts={};
      for(const k of ['recent','rain']){
        const pred=fit(pairs[k],z[k]);
        forecast[k]=num(pred)?Math.max(0,z.base*(1+pred)):null;
        counts[k]=pairs[k].length;
      }
      return {...z,h,counts,forecast};
    });
  }
  // 过去24个已结束的目标月中，对比同一起报期、同提前月数下两法的成对误差。
  function choose(id,cut,h,now){
    return cache(choices,id+cut+'/'+h,()=>{
      const tests=[];
      for(const t of range(cut,24)){
        const origin=shift(t,-h),v=observed(id,t);
        if(origin<first||!num(v))continue;
        const q=raw(id,origin,t);
        if(q)tests.push({...q.forecast,actual:v});
      }
      let picked='base';
      const comparisons=[];
      for(const key of ['recent','rain']){
        if(!num(now[key]))continue;
        const common=tests.filter(q=>num(q[key])&&num(q[picked]));
        const ref=metrics(common,q=>q[picked]),candidate=metrics(common,q=>q[key]);
        const pass=ref.n>=12&&ref.mae>0&&candidate.mae<=ref.mae*.95;
        comparisons.push({key,against:picked,n:ref.n,reference:ref.mae,mae:candidate.mae,pass});
        if(pass)picked=key;
      }
      return {picked,comparisons};
    });
  }
  function forecast(id,origin,ym,method='auto',cap=null){
    check(provinces.includes(id)&&month(origin)&&month(ym)&&origin<ym&&Object.hasOwn(methods,method),'请选择有效的预测方法、省区和起报月份');
    const cut=origin>last?last:origin;
    if(cut<first)return null;
    const z=raw(id,cut,ym);
    if(!z)return null;
    const v=z.forecast,auto=choose(id,cut,z.h,v);
    const requested=method==='short'?(z.h===1?'rain':'base'):method==='auto'?auto.picked:method;
    const used=num(v[requested])?requested:num(v.recent)?'recent':'base';
    const top=cap==null?Infinity:cap*24*days(ym)/10000;
    check(top>0,'请核对水电基准装机');
    const central=Math.min(top,v[used]),n=days(ym);
    const dry=limit(central+(z.p.p20-z.p.p50)*n,0,top),wet=limit(central+(z.p.p80-z.p.p50)*n,0,top);
    return {id,origin,ym,cut,h:z.h,method,used,auto: auto.picked,comparisons:auto.comparisons,counts:z.counts,
      base:v.base,recent:v.recent,rain:v.rain,dry,central,wet,cap:top,capped:top<v[used]||top<central+(z.p.p80-z.p.p50)*n,
      startYear:z.p.end-4,endYear:z.p.end,prior:z.prior,season:z.season,
      seasonName:z.season===null?'资料不全':z.season>=.15?'高发月':z.season<=-.15?'低发月':'平发月'};
  }
  function project(report,method='short'){
    return report.areas.map(a=>{
      const list=a.rows.map(q=>forecast(a.id,report.cut,q.ym,method,a.capacity.hydroCapWanKw));
      check(list.every(Boolean),names[a.id]+'历史水电资料不足，无法构造五年同月基准');
      return {id:a.id,list};
    });
  }
  function testPeriod(id,origin,ym,method){
    const periods=R.pair(ym)?[shift(ym,-1),ym]:[ym];
    const rows=periods.map(t=>forecast(id,origin,t,method));
    if(!rows.every(Boolean))return null;
    const isFull=k=>rows.every(x=>num(x[k]));
    const total=k=>isFull(k)?sum(rows,q=>q[k]):null;
    return {id,origin,ym,method,base:total('base'),value:total('central'),dry:total('dry'),wet:total('wet'),
      recent:total('recent'),rain:total('rain'),used:[...new Set(rows.map(x=>x.used))].join('/'),
      useRain:rows.some(x=>x.used==='rain'),season:rows.length===2?'合计期':rows[0].seasonName};
  }
  return {last,first,weather,observed,forecast,project,testPeriod};
}
const autoRow=x=>x.key==='water'&&x.source.startsWith(version+'｜');
function proposed(s,r,projection,scenario,scope='sum',onlyMonth=''){
  check(Object.hasOwn(cases,scenario)&&(scope==='sum'||provinces.includes(scope)),'请核对省区及水电情景');
  check(!onlyMonth||month(onlyMonth),'水电预测月份无效');
  const date=C.today(),rows=[],skipped=[],notes=new Map();
  for(const a of projection)if(scope==='sum'||a.id===scope)for(const z of a.list){
    if(onlyMonth&&z.ym!==onlyMonth)continue;
    const {id,ym}=z,value=+z[scenario].toFixed(8);
    const manual=s.overrides.find(q=>q.id===id&&q.ym===ym);
    const saved=(s.calibration||[]).filter(q=>q.id===id&&q.ym===ym);
    const firm=manual?.hydro??saved.find(x=>x.key==='hydro')?.value;
    const key=id+ym;
    let reason='';
    if(manual?.water!=null)reason='保留分月水电量';
    else if(saved.some(q=>q.key==='inflow'))reason='保留来水与弹性';
    else if(saved.some(q=>q.key==='water'&&!autoRow(q)))reason='保留原水电量资料';
    else if(firm!=null&&firm*4*days(ym)>value*10000+1e-7)reason='与指定顶峰能力冲突';
    if(reason){skipped.push({id,ym,reason});notes.set(key,reason);continue}
    const pct=v=>num(v)?(v*100).toFixed(2)+'%':'缺测';
    const weather=z.used==='rain'?'，ERA5 '+basinsText(id)+'，近1/3月降水距平 '+z.prior.rain.map(pct).join('/'):'';
    const source=version+'｜'+cases[scenario]+'｜'+methods[z.method]+'采用'+methods[z.used]+'，起报 '+z.origin+'，水电截至 '+z.cut+
      '，Ember '+z.startYear+'—'+z.endYear+' 同月基准，近1/3/12月发电偏差 '+z.prior.power.map(pct).join('/')+weather+
      '，偏枯/中性/偏丰 '+[z.dry,z.central,z.wet].map(v=>v.toFixed(3)).join('/')+' 亿千瓦时，资料日期为试算日';
    const previous=saved.find(autoRow);
    if(previous&&previous.source===source&&previous.value===value){notes.set(key,'已采用同一结果');continue}
    rows.push({id,ym,key:'water',value,date,source,name:'',delay:0});
    notes.set(key,previous?'更新本轮预测':'可采用');
  }
  return {rows,skipped,notes,canApply:r.edition==='latest'&&rows.length>0};
}
function clear(s,id='sum'){
  const {calibration,...other}=s;
  const left=(calibration||[]).filter(x=>!autoRow(x)||(id!=='sum'&&x.id!==id));
  return left.length?{...other,calibration:left}:other;
}
// 与供需回放使用同一组起报月份。分月预测分别求值，1—2月在核对时合并。
function substitute(raw,engine,method){
  check(engine&&Object.hasOwn(methods,method),'请先加载水电量和预测方法');
  return raw.map(x=>{
    const q=engine.testPeriod(x.id,x.origin,x.ym,method);
    return {...x,hydroBase:x.hydro,hydro:num(x.hydro)&&q?q.value:null,waterMethod:method,
      waterUsed:q?q.used.split('/').map(k=>methods[k]).join('、'):'资料不足',waterSeason:q?.season};
  });
}
function replay(engine,r,lead,method='short'){
  const A=node?require('./adaptive-forecast'):root.AdaptiveForecast;
  const list=[];
  for(const id of provinces)for(const x of A.trace(r,id,r.common)){
    if(x.lead!==lead||x.ym>r.common)continue;
    const q=engine.testPeriod(id,x.origin,x.ym,method);
    const targets=R.pair(x.ym)?[shift(x.ym,-1),x.ym]:[x.ym];
    const obs=targets.map(t=>engine.observed(id,t));
    if(q&&obs.every(num))list.push({...q,actual:sum(obs),lead});
  }
  for(const ym of [...new Set(list.map(q=>q.ym))]){
    const rows=list.filter(q=>q.ym===ym);
    if(rows.length!==provinces.length)continue;
    check(rows.every(q=>q.origin===rows[0].origin),'五省区水电起报期不一致');
    list.push({id:'sum',ym,origin:rows[0].origin,method,lead,used:'sum',season:R.pair(ym)?'合计期':'省区加总',
      ...Object.fromEntries(['base','actual','value','dry','wet'].map(k=>[k,sum(rows,q=>q[k])]))});
  }
  return list;
}
function scores(rows,id,season='single'){
  const list=rows.filter(q=>q.id===id&&(season==='pair'?R.pair(q.ym):!R.pair(q.ym)&&(season==='single'||q.season===season)));
  const base=metrics(list,q=>q.base),selected=metrics(list);
  return {id,list,base,selected,change:num(selected.wape)&&num(base.wape)?selected.wape-base.wape:null,
    better:list.filter(q=>Math.abs(q.actual-q.value)<Math.abs(q.actual-q.base)-1e-6).length,
    rain:list.filter(x=>x.useRain).length};
}
function usedText(x){
  return x.used==='sum'?'分省相加':x.used.split('/').map(k=>methods[k]).join('、');
}
function annual(projection){
  const result=[];
  for(const y of new Set(projection[0].list.map(q=>year(q.ym)))){
    const years=projection.map(a=>{
      const local=a.list.filter(q=>year(q.ym)===y);
      const months=local.length;
      return {id:a.id,year:y,months,period:months===12?y+' 年全年':local[0].ym+' 至 '+local.at(-1).ym,
        ...Object.fromEntries(['base','dry','central','wet'].map(k=>[k,sum(local,v=>v[k])]))};
    });
    check(years.every(q=>q.months===years[0].months),'各省区水电量汇总月份不一致');
    if(years.length===provinces.length)result.push({...years[0],id:'sum',
      ...Object.fromEntries(['base','dry','central','wet'].map(k=>[k,sum(years,v=>v[k])]))});
    result.push(...years);
  }
  return result;
}
// 同样本比较每个候选方法；缺匹配站点或缺测时沿用可计算的较简单方法。
function compareMethods(engine,r,lead=1){
  return ['base','recent','rain','auto'].flatMap(method=>{
    const rows=replay(engine,r,lead,method);
    return ['sum',...provinces].map(id=>({id,method,...scores(rows,id)}));
  });
}
function csv(projection,history,scenario,notes,results,comparison=[]){
  const z=projection[0].list[0];
  const out=[['南方五省区水电发电量预测',version,'起报期',z.origin,'水电资料截止',z.cut,'预测方法',methods[z.method],'选定情景',cases[scenario]],
    ['口径','基准装机范围，未计单列新增水电。偏枯与偏丰为同月发电量压力情景，未估计来水概率。电量单位为亿千瓦时。'],
    ['来源','Ember 中国分省发电量','降水','Open-Meteo 历史月表（ERA5 / ERA5-Land，CC BY 4.0），1991—2020 常年值，仅用完整月份'],
    [],['省区','目标月','自然月提前数','发电季节','五年同月','前期发电修正','发电与降水修正','偏枯','中性','偏丰','所选情景值','实际采用方法','触及装机上限','分月处理',
      '基准起年','基准止年','近1月发电偏差（%）','近3月发电偏差（%）','近12月发电偏差（%）','流域代表点','近1月降水距平（%）','近3月降水距平（%）','前期发电训练样本','含降水训练样本','滚动择优结果']];
  const pct=v=>num(v)?100*v:null;
  for(const a of projection)for(const q of a.list){
    out.push([names[a.id],q.ym,q.h,q.seasonName,q.base,q.recent,q.rain,q.dry,q.central,q.wet,q[scenario],methods[q.used],
      q.capped?'是':'否',notes?.get(q.id+q.ym)||'',q.startYear,q.endYear,...q.prior.power.map(pct),basinsText(q.id),...q.prior.rain.map(pct),
      q.counts.recent,q.counts.rain,methods[q.auto]]);
  }
  out.push([],['按自然年汇总','地区','纳入月数','五年同月','偏枯','中性','偏丰','偏丰减偏枯']);
  for(const a of annual(projection))out.push([a.period,a.id==='sum'?'五省区合计':names[a.id],a.months,a.base,a.dry,a.central,a.wet,a.wet-a.dry]);
  if(comparison.length){
    out.push([],['提前1期可比单月','方法','样本数','水电加权绝对误差率（%）','平均绝对误差','平均偏差','其中使用降水的期数']);
    for(const v of comparison)out.push([v.id==='sum'?'五省区合计':names[v.id],methods[v.method],v.selected.n,v.selected.wape,v.selected.mae,v.selected.bias,v.id==='sum'?null:v.rain]);
  }
  if(results?.length){
    out.push([],['迎峰试算','省区','全期水电量（含单列增量）','最紧月份','最小余量（万千瓦）','待替代电量','受四小时电量限制月份','保留原参数月份']);
    for(const item of results)for(const a of item.areas)out.push([item.label,names[a.id],a.water,a.worst,a.balance,a.pending,a.limited,a.skipped]);
  }
  const area=id=>id==='sum'?'五省区合计':names[id];
  out.push([],['历史回放','按各期截止月独立训练。以完整统计期衡量提前期。单月与1—2月合计分列，历史回放不计事前成绩。'],
    ['地区','提前统计期','样本范围','样本数','五年同月误差率（%）','所选方法误差率（%）','误差率变化（百分点）','平均绝对误差','平均偏差','误差缩小期数','使用降水期数']);
  for(const lead of [...new Set(history.map(q=>q.lead))]){
    const casesAt=history.filter(q=>q.lead===lead);
    for(const id of ['sum',...provinces])for(const k of ['single','pair']){
      const a=scores(casesAt,id,k);
      out.push([area(id),lead,k==='single'?'可比单月':'1—2月合计',a.selected.n,a.base.wape,a.selected.wape,a.change,a.selected.mae,a.selected.bias,a.better,id==='sum'?null:a.rain]);
    }
  }
  out.push([],['地区','起报期','目标期','提前统计期','季节','实际采用方法','五年同月','水电预测','水电实绩','基准偏差','预测偏差']);
  for(const q of history)out.push([area(q.id),q.origin,R.pair(q.ym)?q.ym.slice(0,4)+' 年 1—2 月':q.ym,q.lead,q.season,usedText(q),q.base,q.value,q.actual,q.base-q.actual,q.value-q.actual]);
  return R.encode(out);
}
// 每个情景均先在副本上计算，不改用户方案。
function simulate(r,o,bench,api,data,s,report,projection){
  const result=(label,areas,skipped=[])=>({label,areas:areas.map(a=>({id:a.id,water:sum(a.rows,q=>q.unit.water),
    worst:a.summary.after.worst,balance:a.summary.after.balance,pending:a.summary.after.pending,
    limited:a.rows.filter(x=>x.hydroLimited).length,skipped:skipped.filter(q=>q.id===a.id).length}))});
  const compare=[result('当前方案',report.areas)];
  if(r.edition!=='latest')return compare;
  for(const [key,label] of Object.entries(cases)){
    const batch=proposed(s,r,projection,key);
    const next=batch.rows.length?K.run(r,o,bench,api,data,C.replace(s,batch.rows)):report;
    compare.push(result(label,next.areas,batch.skipped));
  }
  return compare;
}
const api={annual,compareMethods,substitute,replay,scores,csv,simulate,version,methods,cases,gauges,basins,basinsText,parseWeather,loadWeather,rainAt,metrics,create,autoRow,proposed,clear};
if(node)module.exports=api;else root.HydroForecast=api;
})(globalThis);
