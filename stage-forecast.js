/* 第 34—37 轮。独立研究计算，不改写归档月表、正式预测或用户方案。 */
(function(root){
'use strict';
const provinces=['gd','gx','yn','gz','hn'];
const names={sum:'五省区合计',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南',cn:'全国'};
const methods={same:'上年同期',six:'近六期趋势',trend:'趋势与基数修正',weather:'加冷暖度日',fusion:'再加滞后工业指标',auto:'分步滚动组合'};
const candidates=Object.keys(methods).filter(k=>k!=='auto');
const finite=Number.isFinite, positive=n=>finite(n)&&n>0;
const sum=(list,fn=x=>x)=>list.reduce((s,x,i)=>s+fn(x,i),0);
const mean=(a,f)=>sum(a,f)/a.length;
const bound=(v,a,b)=>Math.min(b,Math.max(a,v));
const check=(q,msg)=>{if(!q)throw Error(msg)};
const map=(list,f)=>Object.fromEntries(list.map(k=>[k,f(k)]));
const year=t=>+t.slice(0,4),month=t=>+t.slice(5);
const shift=(t,n)=>{const i=year(t)*12+month(t)-1+n;return Math.floor(i/12)+'-'+String(i%12+1).padStart(2,'0')};
const prev=t=>shift(t,-12),pair=t=>t.endsWith('-02'),period=t=>pair(t)?year(t)+'年1—2月':t;
const next=t=>shift(t,t.endsWith('-12')?2:1);
const sequence=(from,to)=>{const a=[];for(let m=next(from);m<=to;m=next(m))a.push(m);return a};
const dates=t=>pair(t)?[shift(t,-1),t]:[t];
const days=t=>new Date(Date.UTC(year(t),month(t),0)).getUTCDate();
const length=t=>days(t)+(pair(t)?31:0);
const volume=x=>x&&(pair(x.ym)?x.ytd:x.actual);
// 仅用来限定回放时点，缺失的日期不能当作已查到的发布日期。
const issueDate=x=>x.published||shift(x.ym,1)+'-'+days(shift(x.ym,1));
const targetStart=t=>(pair(t)?shift(t,-1):t)+'-01';
const issuedBefore=(x,date)=>issueDate(x)<=date;
const validDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
// 评分、组合学习与留出筛选使用同一套时点规则。月前起报用日期重算，避免沿用原有标签。
function timingIssue(x){
  if(!validDate(x.asOf)||!validDate(x.actualAsOf)||x.asOf.slice(0,7)<=x.origin||x.actualAsOf.slice(0,7)<=x.ym||
    (x.published&&x.published!==x.actualAsOf)||(x.originPublished&&x.originPublished!==x.asOf))return '日期待核';
  if(x.ym<=x.origin||x.actualAsOf<=x.asOf)return '起报时目标已可见';
  if(x.editionDate&&x.actualAsOf>x.editionDate)return '晚于所选资料日期';
  if([x.fitEnd,x.industrialEnd,...(x.learnMonths||[])].some(t=>t&&t>x.origin)||
    (x.signalDate&&(!validDate(x.signalDate)||x.signalDate.slice(0,7)<=x.industrialEnd||x.signalDate>x.asOf)))return '模型或学习样本越界';
  return '';
}
const scorable=x=>!x.residual&&positive(x.actual)&&((!x.asOf&&!x.origin)||!timingIssue(x));
const beforeStart=x=>x.asOf<targetStart(x.ym);
const daysAhead=x=>(Date.parse(targetStart(x.ym))-Date.parse(x.asOf))/86400000;
const evidence=z=>z.disclosed?'台账列报':'按次月末推定';
const median=a=>{const b=a.slice().sort((x,y)=>x-y),i=Math.floor(b.length/2);return b.length%2?b[i]:(b[i]+b[i-1])/2};
const pct=(a,b)=>positive(b)?100*(a/b-1):null;
const getCut=(r,id)=>id==='sum'?r.common:r.areas[id].asOf;
const weekdays=new Map();
function work(t){
  if(!weekdays.has(t)){
    let n=0;for(const m of dates(t))for(let d=1;d<=days(m);d++){
      const i=new Date(Date.UTC(year(m),month(m)-1,d)).getUTCDay();if(i>0&&i<6)n++;
    }
    weekdays.set(t,n/length(t));
  }
  return weekdays.get(t);
}
const design={recent:50,base:25,weekday:0,split:'calendar',jan:50};
const models={cdd:0,hdd:0,iva:0};
function checked(x,spec){
  for(const [key,[lo,hi,int]] of Object.entries(spec))check(finite(x[key])&&x[key]>=lo&&x[key]<=hi&&(!int||Number.isInteger(x[key])),'参数超出允许范围，请核对输入');
}
function inputs(x={}){
  const a={...design,...models,...x};
  checked(a,{recent:[0,100],base:[0,100],weekday:[0,100],jan:[35,65],cdd:[-300,300],hdd:[-300,300],iva:[-20,20]});
  check(['calendar','manual','days'].includes(a.split),'请选择春节分配方式');
  return a;
}
// 月表补录按版内最早可用值评分。各起报日的历史基数、工业和气温输入则采用当日已知的最新版本。
// 原始归档没有完整初值序列，保留其列报或推定日期。全国 12 月只有累计时需同时取得 11 月累计。
function replayBook(r,id){
  const a=r.areas[id],groups=new Map();
  for(const x of r.versionsForReplay||[]){
    if(x.id!==id||x.kind==='分项'||r.edition==='base'||(r.edition!=='latest'&&x.published>r.edition))continue;
    if(!groups.has(x.key))groups.set(x.key,[]);
    groups.get(x.key).push(x);
  }
  for(const list of groups.values())list.sort((u,v)=>u.published.localeCompare(v.published));
  const earliest=row=>groups.get(row?.key)?.[0]||row;
  function at(row,date){
    if(!row)return null;
    const list=groups.get(row.key);
    if(!list)return row.published&&row.published>date?null:row;
    for(let i=list.length-1;i>=0;i--)if(list[i].published<=date)return list[i];
    return null;
  }
  function value(row,date){
    const x=at(row,date);
    if(!x||x.kind!=='用电'||!x.ym.endsWith('-12')||x.actual!==null)return x;
    const prior=at(a.map.get(shift(x.ym,-1)),date);
    if(!prior||!positive(x.ytd-prior.ytd))return null;
    return {...x,actual:x.ytd-prior.ytd,residual:true};
  }
  function initial(row){
    const x=earliest(row);
    if(!x||!groups.has(row.key))return row;
    let date=x.published;
    if(x.ym.endsWith('-12')&&x.actual===null){
      const last=earliest(a.map.get(shift(x.ym,-1)));
      if(last?.published>date)date=last.published;
    }
    const y=value(row,date);
    return y?{...y,published:date}:null;
  }
  function view(cut){
    const first=initial(a.map.get(cut));
    check(first,'起报所需的累计电量资料不完整');
    const date=issueDate(first);
    if(!groups.size)return {...a,date};
    const data=a.data.map(x=>x.ym>cut?x:value(x,date)||{ym:x.ym});
    const current=a.current.map(x=>at(x,date)).filter(Boolean);
    return {date,data,current};
  }
  return {initial,view,count:row=>groups.get(row?.key)?.length||1};
}
// 所有计算按起报期重建。早期电量仅用截至该期的历史记录内所附同期值还原，禁止引用下一期的同期数。
function snapshot(r,id,cut,live=false,book){
  const area=r.areas[id],cl=r.source.climate.regions.find(x=>x.id===id);
  check(area&&cl&&area.map.has(cut)&&cut<=area.asOf,'当前预测期没有可核对的用电资料');
  const rows=live?area:(book||replayBook(r,id)).view(cut);
  const date=live?(r.edition==='latest'?'9999-12-31':r.edition==='base'?r.source.monthly.sourceUpdated:r.edition):
    rows.date;
  const active=x=>x.ym<=cut&&(!x.published||x.published<=date);
  const energies=new Map(),dd=new Map(),iva=new Map(),ivaDates=new Map();
  const useIndustry=x=>{iva.set(x.ym,x.iva);ivaDates.set(x.ym,x.published||null)};
  for(const row of cl.records.filter(active)){
    if(positive(row.a))energies.set(row.ym,row.a);
    if(positive(row.b)&&!energies.has(prev(row.ym)))energies.set(prev(row.ym),row.b);
    if(finite(row.iva))useIndustry(row);
  }
  for(const row of rows.data){
    if(active(row)&&positive(volume(row)))energies.set(row.ym,volume(row));
    else if(row.ym<=cut)energies.delete(row.ym);
  }
  const industry=r.source.industry.regions.find(x=>x.id===id);
  for(const x of industry?.facts||[]){
    // 同月工业数据若有明确的较晚发布日期，不能从气象底表的无日期副本提前取用。
    if(x.ym<=cut&&x.published&&x.published>date)iva.delete(x.ym);
    else if(active(x)&&finite(x.iva))useIndustry(x);
  }
  for(const [i,a] of cl.dd.entries()){
    const m=shift(r.source.climate.start,i);
    if(m>cut)break;
    if(finite(a?.[0])&&finite(a?.[1]))dd.set(m,a.slice(0,2));
  }
  const station=id==='cn'?'十城加权':r.source.cities.regions.find(x=>x.id===id)?.sites[0]?.name;
  for(const x of rows.current.filter(active)){
    if(x.kind==='工业'&&finite(x.iva))useIndustry(x);
    if(x.kind==='气温'&&x.site===station)dd.set(x.ym,x.dd);
  }
  const history=[...energies.keys()].filter(t=>!pair(t)&&!t.endsWith('-01')&&positive(energies.get(prev(t)))).sort();
  check(history.length>=6,'至少需要六个可比的单月观测值');
  const series=[...iva.keys()].sort();
  const signal=m=>{
    // 工业值用目标前已结束的最近单月。3 月前没有 1—2 月单月工业数据，可追溯至 12 月。
    const end=m>cut?cut:shift(m,-1),t=series.filter(z=>z<=end&&!pair(z)).at(-1);
    if(!t||t<shift(end,-2))return null;
    return {ym:t,value:iva.get(t),published:ivaDates.get(t)};
  };
  const met=(t,future=false)=>{
    const list=[];
    for(const m of dates(t)){
      const before=dd.get(prev(m));
      if(!before)return null;
      const past=future?Array.from({length:10},(_,i)=>dd.get(shift(m,-12*(i+1)))):[dd.get(m)];
      if(past.some(x=>!x))return null;
      list.push([0,1].map(j=>({prior:before[j],now:mean(past,x=>x[j])})));
    }
    return [0,1].map(j=>({prior:mean(list,x=>x[j].prior),now:mean(list,x=>x[j].now)}));
  };
  return {id,cut,date,cl,area,energies,history,signal,met};
}
// 带收缩的标准化多元回归。每次起报重估系数。活跃约束下逐坐标更新，不允许升温/降温需求系数为负。
function fit(samples,n){
  if(samples.length<12)return null;
  const mx=Array.from({length:n},(_,j)=>mean(samples,s=>s.f[j])),my=mean(samples,s=>s.y);
  const sd=mx.map((v,j)=>Math.sqrt(mean(samples,s=>(s.f[j]-v)**2)));
  const rows=samples.map(s=>({x:mx.map((v,j)=>sd[j]>1e-8?(s.f[j]-v)/sd[j]:0),y:s.y-my}));
  const b=mx.map(()=>0);
  for(let k=0;k<32;k++)for(let j=0;j<n;j++){
    const z=mean(rows,q=>q.x[j]*(q.y-sum(b,(v,i)=>i===j?0:v*q.x[i])))/1.25;
    b[j]=bound(z,0,sd[j]*(j<2?.3:1.5));
  }
  return {beta:b.map((v,j)=>sd[j]>1e-8?v/sd[j]:0),mean:mx,n:samples.length,start:samples[0].ym,end:samples.at(-1).ym};
}
function train(d,a){
  const history=d.history.slice(-36).map(ym=>{
    const prior=prev(ym),v=d.energies.get(ym),base=d.energies.get(prior);
    const met=d.met(ym),lag=d.signal(ym);
    const weekday=100*(work(ym)-work(prior))*a.weekday/100;
    const y=100*Math.log((v/length(ym))/(base/length(prior)))-weekday;
    return {ym,base,v,y,f:met?[met[0].now-met[0].prior,met[1].now-met[1].prior,lag?.value]:null};
  });
  const temp=history.filter(x=>x.f),econ=temp.filter(x=>finite(x.f[2]));
  const climateFit=fit(temp,2),fullFit=fit(econ,3);
  const six=history.slice(-6);
  const raw=sum(six,q=>q.v)/sum(six,q=>q.base);
  const trend=(estimate)=>{
    const h=history.slice(-12).map(x=>{
      const weather=estimate&&x.f?estimate.beta[0]*x.f[0]+estimate.beta[1]*x.f[1]:0;
      const econ=estimate?.beta.length===3&&finite(x.f?.[2])?estimate.beta[2]*(x.f[2]-estimate.mean[2]):0;
      return {...x,z:x.y-weather-econ};
    });
    const mid=median(h.map(q=>q.z)),spread=Math.max(3,3*1.4826*median(h.map(q=>Math.abs(q.z-mid))));
    for(const q of h)q.adjusted=bound(q.z,mid-spread,mid+spread);
    const rates=[3,6,12].map(n=>{
      const l=h.slice(-n);
      return sum(l,q=>q.base*q.adjusted)/sum(l,q=>q.base);
    });
    return {h,rates,growth:a.recent/100*rates[0]+(1-a.recent/100)*(rates[1]+rates[2])/2};
  };
  return {raw,climateFit,fullFit,plain:trend(null),warm:trend(climateFit),both:trend(fullFit),history};
}
function share(r,d,ym,a){
  const y=year(ym),festival=r.source.climate.festivals[y]?.[0],natural=31/length(ym);
  const observations=d.cl.spring.filter(z=>z.year+'-02'<=d.cut&&(!z.published||z.published<=(d.date||issueDate({ym:d.cut})))&&positive(z.jan)&&positive(z.feb));
  if(a.split==='manual')return {ratio:a.jan/100,n:0,festival,basis:'手动份额'};
  if(a.split==='days'||!festival||observations.length<3)return {ratio:natural,n:observations.length,festival,basis:'按天数分配'};
  const impact=date=>{
    let z=0;
    for(let k=-8;k<=12;k++){
      const m=new Date(Date.parse(date)+k*86400000).getUTCMonth();
      if(m===0)z+=k< -2?.6:k>6?.7:1;
    }
    return z;
  };
  const h=observations.map(z=>[impact(z.date),z.jan/(z.jan+z.feb)-31/length(z.year+'-02')]);
  const x=mean(h,z=>z[0]),y0=mean(h,z=>z[1]);
  const slope=sum(h,z=>(z[0]-x)*(z[1]-y0))/Math.max(1e-8,sum(h,z=>(z[0]-x)**2));
  const ratio=bound(natural+y0+Math.min(0,slope)*(impact(festival)-x),.35,.65);
  return {ratio,n:h.length,festival,basis:'春节影响日',from:observations[0].year,to:observations.at(-1).year};
}
function predict(r,id,cut,params={},live=false,book){
  const a=inputs(params),d=snapshot(r,id,cut,live,book),trained=train(d,a),forecast=new Map();
  const lag=d.signal(next(cut)),signal=trained.fullFit&&lag;
  const end=(year(cut)+1)+'-12',rows=[];
  const midpoint=median(trained.history.map(x=>x.y));
  for(const [i,ym] of sequence(cut,end).entries()){
    const prior=prev(ym),carry=forecast.get(prior),base=d.energies.get(prior);
    if(!carry&&!positive(base))continue;
    const peak=trained.history.find(z=>z.ym===prior);
    const anomaly=peak?bound(peak.y-midpoint,-10,10):0;
    const met=carry?null:d.met(ym,true),li=signal?lag:null;
    const wd=a.weekday*(work(ym)-work(prior));
    const temp=j=>{
      const m=month(ym),shock=j===0?(m>=6&&m<=9?a.cdd:0):(m===12||m<=2?a.hdd:0);
      if(carry&&carry.met)return Math.max(0,carry.met[j].now+shock)-carry.met[j].now;
      return met?Math.max(0,met[j].now+shock)-met[j].prior:0;
    };
    function make(k,trend,fit,economy){
      const anchor=carry?carry.neutral[k]:base;
      if(!positive(anchor))return null;
      const day=anchor*length(ym)/length(prior);
      const rate=trend.growth;
      const raw=day*Math.exp(rate/100);
      const corrected=raw*Math.exp(-anomaly*a.base/10000);
      const calendar=corrected*Math.exp(wd/100);
      const cold=fit?fit.beta[0]*temp(0):0,heat=fit?fit.beta[1]*temp(1):0;
      const industrial=economy&&li?bound(fit.beta[2]*(li.value+a.iva-fit.mean[2]),-4,4)*Math.exp(-i/3):0;
      const weather=bound(cold+heat,-20,20);
      const value=calendar*Math.exp((weather+industrial)/100),warm=calendar*Math.exp(weather/100);
      const neutral=carry||!fit||!met?calendar:calendar*Math.exp(bound(fit.beta[0]*(met[0].now-met[0].prior)+fit.beta[1]*(met[1].now-met[1].prior),-20,20)/100);
      return {anchor,day:day-anchor,pace:raw-day,anomaly:corrected-raw,weekday:calendar-corrected,
        dry:calendar,climate:warm-calendar,economy:value-warm,value,neutral};
    }
    const t=make('trend',trained.plain,null,false);
    const c=trained.climateFit&&(carry||met)?make('weather',trained.warm,trained.climateFit,false):null;
    const f=trained.fullFit&&li&&(carry||met)?make('fusion',trained.both,trained.fullFit,true):null;
    const v=f||c||t;
    const simple=(carry?carry.same:base),six=(carry?carry.six:base)*trained.raw;
    const row={ym,origin:cut,lead:i+1,carried:!!carry,prior,same:simple,six,trend:t.value,weather:c?.value??null,
      fusion:f?.value??null,neutral:{trend:t.neutral,weather:c?.neutral, fusion:f?.neutral},
      method:f?'fusion':c?'weather':'trend',detail:v,trendDetail:t,met,split:pair(ym)?share(r,d,ym,a):null};
    forecast.set(ym,row); rows.push(row);
  }
  return {id,cut,rows,trained,lag,station:d.cl.station};
}
function score(rows,key){
  // 差分推算值保留在历史基数和回放清单中，不作为独立目标计算误差。
  return scoreKnown(rows.filter(q=>scorable(q)&&positive(q[key])),key);
}
function scoreKnown(h,key){
  if(!h.length)return {n:0,wape:null,bias:null,mae:null};
  const den=sum(h,x=>x.actual),abs=sum(h,x=>Math.abs(x[key]-x.actual));
  return {n:h.length,wape:100*abs/den,bias:100*sum(h,x=>x[key]-x.actual)/den,mae:abs/h.length};
}
// 同一提前期、同一统计口径的已实现误差形成权重，至少六个共同观测后按精度调整。
function combine(q,past,date){
  const pool=candidates.filter(k=>positive(q[k]));
  check(pool.length>0,'无可用候选预测，不能形成组合');
  const h=past.filter(x=>x.lead===q.lead&&pair(x.ym)===pair(q.ym)&&x.ym<=q.origin&&x.origin<q.origin&&
    issuedBefore(x,date)&&(!x.asOf||x.asOf<=date)&&scorable(x)&&
    pool.every(k=>positive(x[k]))).sort((a,b)=>a.ym.localeCompare(b.ym)).slice(-12);
  const quality=pool.map(k=>h.length<6?1:1/(1+scoreKnown(h,k).wape));
  const weights=map(pool,k=>quality[pool.indexOf(k)]/sum(quality));
  return {auto:sum(pool,k=>q[k]*weights[k]),weights,n:h.length,learnEnd:h.at(-1)?.ym,learnMonths:h.map(x=>x.ym)};
}
function replay(r,id,cut){
  const a=r.areas[id],hist=[],book=replayBook(r,id);
  for(const x of a.data){
    if(x.ym<'2024-02'||x.ym>=cut)continue;
    const pred=predict(r,id,x.ym,{},false,book),initial=book.initial(x);
    const time=issueDate(initial);
    for(const q of pred.rows){
      if(q.ym>cut||q.lead>11)continue;
      const selected=a.map.get(q.ym),y=book.initial(selected),actual=volume(y);
      if(!positive(actual))continue;
      const mix=combine(q,hist,time),start=targetStart(q.ym);
      hist.push({origin:x.ym,ym:q.ym,lead:q.lead,actual,residual:!!y.residual,published:y.published,fitEnd:pred.trained.fullFit?.end,
        asOf:time,actualAsOf:issueDate(y),disclosed:!!initial.published,start,preStart:time<start,industrialEnd:pred.lag?.ym,
        originPublished:initial.published,fitStart:pred.trained.fullFit?.start,fitN:pred.trained.fullFit?.n||0,signalDate:pred.lag?.published,
        originVersions:book.count(x),targetVersions:book.count(selected),currentActual:volume(selected),
        currentPublished:selected.published,currentResidual:!!selected.residual,
        editionDate:r.edition==='base'?r.source.monthly.sourceUpdated:r.edition==='latest'?null:r.edition,
        ...map(candidates,k=>q[k]),...mix});
    }
  }
  return hist;
}
function ranking(rows,lead,kind,window,allow=()=>true){
  const h=rows.filter(x=>x.lead===lead&&(kind==='pair'?pair(x.ym):kind==='summer'?month(x.ym)>=6&&month(x.ym)<=9:!pair(x.ym)));
  const residual=h.filter(x=>x.residual);
  const available=h.filter(x=>allow(x)&&scorable(x)&&Object.keys(methods).every(k=>positive(x[k])));
  const common=available.slice(-window);
  const ranked=Object.keys(methods).map(key=>({key,...scoreKnown(common,key)})).sort((a,b)=>a.wape-b.wape);
  const eligible=common.length>=6;
  const winners=eligible?ranked.filter(x=>x.wape<=ranked[0].wape+1e-8).map(x=>x.key):[];
  return {rows:common,residual,excluded:h.length-residual.length-available.length,ranked,winners};
}
function monthRows(group,field='trendDetail'){
  return group.rows.flatMap(q=>dates(q.ym).map(m=>{
    const ratio=q.split?(month(m)===1?q.split.ratio:1-q.split.ratio):1;
    const detail=q[field];
    return {ym:m,period:q.ym,ratio,carried:q.carried,method:q.method,
      ...map(['anchor','day','pace','anomaly','weekday','dry','climate','economy','value'],k=>detail[k]*ratio)};
  }));
}
function combined(r,id,settings,field){
  const ids=id==='sum'?provinces:[id],cut=getCut(r,id);
  const list=ids.map(k=>predict(r,k,cut,settings,true)),blocks=list.map(x=>monthRows(x,field));
  const rows=blocks[0].map((z,i)=>{
    check(blocks.every(x=>x[i]?.ym===z.ym),'各省区预测期不一致，无法加总');
    return {...z,...map(['anchor','day','pace','anomaly','weekday','dry','climate','economy','value'],k=>sum(blocks,b=>b[i][k]))};
  });
  check(rows.length===12+12-month(cut),'缺少必要的上年同期基数');
  const y=year(cut),ytd=sum(ids,k=>r.areas[k].map.get(cut).ytd);
  const current=ytd+sum(rows.filter(x=>year(x.ym)===y),x=>x.value),future=sum(rows.filter(x=>year(x.ym)===y+1),x=>x.value);
  return {id,cut,list,rows,ytd,current,future,rate:pct(future,current)};
}
// 缺少 1—2 月合计分项时，只列可对照的 3—12 月。不得用 2 月单月替代。
function sectors(r,id,cut){
  const g=r.source.sector.groups.find(x=>x.id===id);
  if(!g)return null;
  const records=new Map();
  for(const x of [...g.history,...r.areas[id].parts])if(x.ym<=cut&&(!pair(x.ym)||x.kind==='pair'||x.kind==='分项')&&
    x.values.length===g.names.length&&x.values.every(positive))records.set(x.ym,x.values);
  const h=[...records.keys()].filter(t=>!pair(t)&&records.has(prev(t))).sort().slice(-6);
  if(h.length!==6)return null;
  const rates=g.names.map((_,i)=>bound(sum(h,t=>records.get(t)[i])/sum(h,t=>records.get(prev(t))[i]),.7,1.5));
  return {names:g.names,rates,h,records};
}
const planDefaults={use:70,ramp:6,delay:0,overlap:0,ai:0,pue:1.25,charge:0,evUse:15,trucks:0,kwh:260,industry:0,include:false};
function increment(r,id,base,params={}){
  const p={...planDefaults,...params},cut=base.cut;
  checked(p,{use:[0,100],ramp:[1,36,true],delay:[0,24,true],overlap:[0,100],ai:[0,100000],pue:[1,3],
    charge:[0,100000],evUse:[0,100],trucks:[0,5e6,true],kwh:[0,2500],industry:[0,1e4]});
  check(typeof p.include==='boolean','请核对项目口径');
  const start=p.start||shift(cut,1);
  check(/^[0-9]{4}-(0[1-9]|1[0-2])$/.test(start)&&start>cut&&start<=base.rows.at(-1).ym,'新增项目起始月需在预测期内');
  const c=sectors(r,id,cut),byPeriod=new Map();
  for(const q of base.rows)byPeriod.set(q.period,(byPeriod.get(q.period)||0)+q.value);
  const carried=new Map(),parts=[],skips=[];
  if(c)for(const [ym,target] of byPeriod){
    const prior=prev(ym),lag=c.records.get(prior)||carried.get(prior);
    if(!lag){skips.push(ym);continue}
    const raw=lag.map((v,j)=>v*c.rates[j]),values=raw.map(x=>target*x/sum(raw));
    carried.set(ym,values);
    parts.push({ym,prior,values,lag,target,carried:prior>cut});
  }
  const details=c?c.names.map((name,i)=>{
    const value=sum(parts,q=>q.values[i]),ref=sum(parts,q=>q.lag[i]);
    return {name,ref,value,delta:value-ref,growth:pct(value,ref),rate:(c.rates[i]-1)*100};
  }):[];
  // 项目口径单独试算。公共计划只计省内、预测期后新投产部分，已经投产的存量回到原序列。
  const date=r.edition==='latest'?'9999-12-31':r.edition==='base'?r.source.monthly.sourceUpdated:r.edition;
  const publicRows=id==='gd'?r.source.project.plan.filter(x=>x.start>cut&&x.issued<=date):[];
  const ramp=(m,t)=>bound(((year(m)-year(t))*12+month(m)-month(t)+1)/p.ramp,0,1);
  const rows=base.rows.map(x=>{
    const m=x.ym,d=days(m),hours=24*d,load=ramp(m,shift(start,p.delay)),util=p.use/100;
    const available=sum(publicRows,q=>q.cap/1e4*d/365*util*ramp(m,shift(q.start,p.delay)));
    const plan=p.include?available:0;
    const ai=p.ai*p.pue*hours/1e5*util*load,ev=p.charge*hours/1e5*p.evUse/100*load;
    const trucks=p.trucks*p.kwh*d/1e8*load,industry=p.industry*d/365*load;
    const gross=plan+ai+ev+trucks+industry,duplicate=gross*p.overlap/100,net=gross-duplicate;
    return {ym:m,base:x.value,available,plan,ai,ev,trucks,industry,gross,duplicate,net,result:x.value+net};
  });
  return {cut,rows,parts,details,skips,publicRows,c,tally:map(['base','plan','ai','ev','trucks','industry','gross','duplicate','net','result'],k=>sum(rows,x=>x[k]))};
}
const fmt=(n,d=2)=>finite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const change=(n,d=2)=>finite(n)?(n>=.5*10**-d?'+':'')+fmt(Math.abs(n)<.5*10**-d?0:n,d):'—';
const metric=(name,value,unit='亿千瓦时')=>({name,value,unit});
const panel=(title,body)=>'<section class="lr-section"><h3>'+title+'</h3>'+body+'</section>';
const note=txt=>'<p class="lr-note">'+txt+'</p>',alert=txt=>'<p class="lr-alert">'+txt+'</p>';
const fold=(title,body)=>'<details><summary>'+title+'</summary>'+body+'</details>';
const esc=x=>String(x??'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const option=(key,title,items,current)=>'<label>'+esc(title)+'<select name="'+key+'">'+Object.entries(items).map(([v,title])=>'<option value="'+esc(v)+'"'+(v===String(current)?' selected':'')+'>'+esc(title)+'</option>').join('')+'</select></label>';
const number=(k,title,v,lo,hi,step='any')=>'<label>'+esc(title)+'<input type="number" name="'+k+'" min="'+lo+'" max="'+hi+'" value="'+esc(v)+'" step="'+step+'" required></label>';
const row=parts=>'<div class="lr-controls">'+parts.join('')+'</div>';
const table=(head,rows)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+head.map(v=>'<th scope="col">'+esc(v)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((v,i)=>i?'<td>'+esc(v)+'</td>':'<th scope="row">'+esc(v)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
const cards=items=>'<div class="lr-cards">'+items.map(([title,n,u])=>'<div><small>'+esc(title)+'</small><strong>'+esc(n)+'</strong><span>'+esc(u)+'</span></div>').join('')+'</div>';
const choose=(v,withSum=true)=>option('id','研究范围',withSum?names:map([...provinces,'cn'],k=>names[k]),v);
const link=(u,txt)=>/^https:\/\/[a-z0-9.-]+\//i.test(u)?'<a href="'+esc(u)+'" rel="noopener noreferrer" target="_blank">'+esc(txt)+'</a>':esc(txt);
function bars(items,unit){
  const peak=Math.max(...items.map(x=>Math.abs(x[1])).filter(finite),1e-9);
  return '<div role="group" aria-label="'+esc(unit)+'">'+items.map(([name,value])=>{
    const n=Math.abs(value)/peak*50;
    return '<div style="display:grid;grid-template-columns:6em minmax(0,1fr) 6em;gap:8px;align-items:center;margin:.45rem 0;font-size:13px;font-variant-numeric:tabular-nums"><span>'+esc(name)+'</span>'+
      '<span style="height:.9rem;border-radius:3px;position:relative;background:linear-gradient(to right,#eef3f5 49.8%,#8eaaae 49.8% 50.2%,#eef3f5 50.2%)">'+
      (finite(value)?'<span style="position:absolute;height:100%;left:'+(value<0?50-n:50)+'%;width:'+n+'%;background:'+(value<0?'#a55030':'#117468')+';border-radius:3px"></span>':'')+
      '</span><strong style="font-size:13px;text-align:right">'+change(value)+'</strong></div>';
  }).join('')+'</div>';
}
const details34='近 3、6、12 个可比单月按上年同期电量加权。先按天数归一，再将异常增速限制在近 12 期中位数上下 3 倍稳健标准差内，最小容许幅度为 3 个百分点。上年同期增速偏离历史中位数的部分按设定比例反向修正，先限定在正负 10 个百分点内，再折算电量。';
const baseSource='全社会用电量月表、冷暖度日及规模以上工业增加值归档，补录按所选版本读取';
const fallback='试验结果单独保存，不自动替换原研究方案。';
const sourceLine=(r,fc)=>names[fc.id]+' · 用电截至 '+fc.cut+' · '+(r.edition==='latest'?'当前版本':r.edition==='base'?'归档版本':esc(r.edition))+(fc.id==='sum'?' · 按五省区共同截止月汇总，不含另列的西电东送线损':'');
function forecast34(r,p){
  const fc=combined(r,p.id,p,'trendDetail'),y=year(fc.cut)+1;
  const jan=fc.rows.find(x=>x.ym===y+'-01').value,feb=fc.rows.find(x=>x.ym===y+'-02').value;
  const normal=combined(r,p.id,{...p,base:0},'trendDetail');
  const body=cards([[y+'年预测',fmt(fc.future),'亿千瓦时'],['较上年增速',change(fc.rate),'% · 上年含预测'],['基数修正影响',change(fc.future-normal.future),'亿千瓦时 · 对照关闭修正'],['1月占前两月',fmt(100*jan/(jan+feb)),'% · 两月总量守恒']])+
    panel('春节错期与分月分配',table(['地区','春节日期','1月占比','1月电量','2月电量','1—2月合计','分配依据'],fc.list.map(g=>{
      const z=g.rows.find(x=>pair(x.ym)),v=z.trendDetail.value,s=z.split;
      return [names[g.id],s.festival||'未收录',fmt(100*s.ratio)+'%',fmt(v*s.ratio),fmt(v*(1-s.ratio)),fmt(v),s.basis+(s.from?' · '+s.from+'—'+s.to+'年，'+s.n+'个样本':'')];
    }))+note('1—2 月按合计值预测，单月由假设拆分。使用春节日期前 8 天至节后 12 天的影响日分布和历史分月份额，早期样本较少，可切换按天数或手动分配。周一至周五天数只作工作日近似，未计调休。'))+
    panel('近期趋势与基数调整',table(['地区','近3期','近6期','近12期','合成趋势','限幅期数'],fc.list.map(g=>{
      const s=g.trained.plain;
      return [names[g.id],...s.rates.map(x=>change(x)+'%'),change(s.growth)+'%',s.h.filter(q=>Math.abs(q.z-q.adjusted)>1e-9).length];
    }))+note('表中为日均用电量的对数同比增速。近 3 期权重 '+p.recent+'%，其余权重平分给近 6 期和近 12 期。'+details34)+
    fold('查看趋势样本及异常修正',table(['省区','统计月','实际电量','上年同期','修正前增速（%）','限幅后（%）'],fc.list.flatMap(g=>g.trained.plain.h.map(q=>[names[g.id],q.ym,fmt(q.v),fmt(q.base),change(q.z),change(q.adjusted)])))))+
    panel('分月预测与变化来源（亿千瓦时）',table(['月份','同期基数','天数','趋势','基数修正','周内结构','预测值','基数来源'],fc.rows.map(z=>
      [z.ym,fmt(z.anchor),change(z.day),change(z.pace),change(z.anomaly),change(z.weekday),fmt(z.value),z.carried?'预测递推':pair(z.period)?'合计拆分':'同期电量'])))+
    note(sourceLine(r,fc)+'。'+fallback);
  const csv=[['月份','统计期','同期基数','天数影响','近期趋势','基数修正','周内结构','预测值','1—2月拆分份额','递推'],...fc.rows.map(z=>[z.ym,period(z.period),z.anchor,z.day,z.pace,z.anomaly,z.weekday,z.value,pair(z.period)?z.value/(jan+feb):'',z.carried?'是':'否'])];
  return {body,csv,report:{title:'月度用电与春节错期',summary:names[p.id]+y+'年试算用电量 '+fmt(fc.future)+' 亿千瓦时，较上年变化 '+change(fc.rate)+'%，1—2 月合计 '+fmt(jan+feb)+' 亿千瓦时。',metrics:[metric(y+'年用电量',fc.future),metric('1月预测',jan),metric('2月预测',feb)],source:sourceLine(r,fc)+'。全社会用电量月表和春节日期归档。',limits:'首两月按合计预测，拆分不作为单月实绩。'+fallback}};
}
function forecast35(r,p,prior){
  const settings={...prior,...p},fc=combined(r,p.id,settings,'detail'),y=year(fc.cut)+1;
  const neutral=combined(r,p.id,{...settings,...models},'detail'),delta=fc.future-neutral.future;
  const each=fc.rows.map((x,i)=>({...x,impact:x.value-neutral.rows[i].value}));
  const avg=each.filter(z=>year(z.ym)===y),climate=sum(avg,z=>z.climate),economy=sum(avg,z=>z.economy);
  const displayShift=each.some(z=>Math.abs(z.impact)>1e-8);
  const unavailable=fc.list.flatMap(g=>g.rows.filter(x=>x.method!=='fusion').map(x=>names[g.id]+' '+period(x.ym)+'采用'+methods[x.method]));
  const body=cards([[y+'年融合预测',fmt(fc.future),'亿千瓦时'],['情景净变化',change(delta),'亿千瓦时 · 与偏移量全为零对比'],
    ['冷暖修正量',change(climate),'亿千瓦时 · 相对同期气象'],['工业修正量',change(economy),'亿千瓦时 · 相对历史中枢']])+
    (unavailable.length?alert('气象或工业资料不足。'+esc(unavailable.slice(0,4).join('、'))+'等 '+unavailable.length+' 项已降级。'):'')+
    panel(displayShift?'气象、工业假设对逐月用电量的影响（亿千瓦时）':'相对趋势的冷暖与工业修正（亿千瓦时）',bars(each.map(z=>[z.ym,displayShift?z.impact:z.climate+z.economy]),'用电量变化')+
      note('对照列按起报时点前十年同期平均冷暖度日和已知工业指标计算。6—9 月增加制冷度日，12 月至次年 2 月增加采暖度日。工业偏移用于起报时点最近一个可用工业增速，影响逐期衰减。图中正值表示用电量增加。')+
      table(['月份','日均趋势调整后','冷暖修正','工业修正','情景用电量','对照值','较对照变化'],each.map(x=>[x.ym,fmt(x.dry),change(x.climate),change(x.economy),fmt(x.value),fmt(x.value-x.impact),change(x.impact)])))+
    panel('各地估计系数与可用资料',table(['地区','代表站点','最近工业月','工业增加值同比（%）','估计期末','样本数','制冷系数','采暖系数','工业系数'],fc.list.map(g=>{
      const f=g.trained.fullFit||g.trained.climateFit;
      return [names[g.id],g.station,g.lag?.ym||'缺资料',fmt(g.lag?.value),f?.end||'—',f?.n||0,fmt(f?.beta[0],4),fmt(f?.beta[1],4),fmt(f?.beta[2],4)];
    }))+note('因变量为日均用电量对数同比（%）。冷暖系数对应每增加 1 个度日，工业系数对应增加 1 个百分点。系数由最近最多 36 个可比单月的标准化岭回归估计，并限制为非负数。零值表示本样本下未识别出稳定的正向作用。')+
    fold('核对常年值与基期气象',table(['地区','统计期','同期制冷','常年制冷','同期采暖','常年采暖','模型'],fc.list.flatMap(g=>g.rows.map(x=>[
      names[g.id],period(x.ym),fmt(x.met?.[0].prior),fmt(x.met?.[0].now),fmt(x.met?.[1].prior),fmt(x.met?.[1].now),x.carried?'沿用中性预测基数':methods[x.method]])))))+
    note(sourceLine(r,fc)+'。首两月使用两个月平均度日修正总量。跨年递推以不含临时情景偏移的基数为准，仅计算目标期新增气象假设。'+fallback);
  return {body,csv:[['月份','日均趋势调整后','冷暖修正','工业修正','情景用电量','对照值','较对照变化'],...each.map(x=>[x.ym,x.dry,x.climate,x.economy,x.value,x.value-x.impact,x.impact])],
    report:{title:'气象与工业指标融合预测',summary:names[p.id]+y+'年情景用电量 '+fmt(fc.future)+' 亿千瓦时，调节气象和工业假设后相对对照变化 '+change(delta)+' 亿千瓦时。',metrics:[metric('融合预测',fc.future),metric('情景净变化',delta),metric('冷暖修正',climate),metric('工业修正',economy)],source:sourceLine(r,fc)+'。'+baseSource,limits:'工业增加值作为经济活动代理，气温使用代表站。系数反映历史相关性。'+fallback}};
}
function forecast36(r,p,prior){
  const base=combined(r,p.id,prior,'detail'),a=increment(r,p.id,base,p);
  const items=r.source.project.track.filter(x=>x.region===p.id);
  const header=['月份','融合基准','公开计划','另计算力','充换电','重卡','工业电气化','重叠扣除','净增量','调整后电量'];
  const columns=['base','plan','ai','ev','trucks','industry','duplicate','net','result'];
  const tally=a.tally;
  const body=cards([['预测期总量',fmt(tally.base),'亿千瓦时 · '+a.rows.length+' 个月'],['新增项目毛电量',fmt(tally.gross),'亿千瓦时'],['估计已覆盖',fmt(tally.duplicate),'亿千瓦时'],['净增用电',change(tally.net),'亿千瓦时']])+
    panel('分行业或分项电量（亿千瓦时）',a.c?
      note('使用 '+a.c.h[0]+' 至 '+a.c.h.at(-1)+' 中最近六个可比单月的分项同比，按融合基准总量归一。以下 '+a.parts.length+' 个可核对统计期已剔除口径不一致月份。'+(a.skips.length?'未计入 '+a.skips.map(period).join('、')+'，该地区 2 月单月不能作为 1—2 月合计。':''))+
      table(['分项','对应基数','分配后电量','增量','变化（%）','近六期趋势（%）'],a.details.map(x=>[x.name,fmt(x.ref),fmt(x.value),change(x.delta),change(x.growth),change(x.rate)]))+
      fold('分期核对合计',table(['统计期',...a.c.names,'融合基准'],a.parts.map(x=>[period(x.ym),...x.values.map(v=>fmt(v)),fmt(x.target)]))):
      alert('该地区没有可连续核对的分项月表，未按其他地区结构拆分。可选择广西查看行业，海南查看工业与非工业，全国查看三次产业和居民。'))+
    panel('分月增量与重复口径核对（亿千瓦时）',table(header,a.rows.map(z=>[z.ym,...columns.map(k=>fmt(z[k],4))]))+
      note('本页以融合预测为基准。另计算力按 IT 功率、PUE 和使用水平折算，充换电按站端输入功率与利用率折算，重卡按车数和日均充电量折算。工业电气化按满产年增量均摊。所有新增项随投产进度爬坡。')+
      note('请剔除车端与站端、公开项目与另计负荷之间的交叉。重叠比例只扣除已进入基准的估计份额。未读取原研究方案中已另行叠加的项目净负荷。'))+
    (a.publicRows.length?panel('广东公开计划 · 投产月按研究假设处理',note('按本页申报假设，公开计划在预测期内折算毛电量 '+fmt(sum(a.rows,x=>x.available),4)+' 亿千瓦时，'+(p.include?'已加入项目毛电量。':'当前仅供对照，选择“纳入广东试算”后重算可加入项目毛电量。'))+table(['项目','资料日期','假设投产月','年电量上限（万千瓦时）','处理方式'],a.publicRows.map(x=>[x.name,x.issued,shift(x.start,p.delay),fmt(x.cap),p.include?'计入试算':'仅备查']))+
      note(a.publicRows.map(x=>link(x.url,x.name)).join('　')+'。只有截止月后计划投产的项目可加入试算。')):'')+
    (items.length?fold('本省区跟踪线索 · 未自动计入',items.map(x=>'<p>'+link(x.url,x.name)+'　'+esc(x.note)+'</p>').join('')):'')+
    note(sourceLine(r,base)+'。分项表解释基准电量，项目表为另列增量。'+fallback);
  return {body,csv:[header,...a.rows.map(x=>[x.ym,...columns.map(k=>x[k])]),[],['可比分项','对应基数','分配电量','增量','变化（%）'],...a.details.map(z=>[z.name,z.ref,z.value,z.delta,z.growth]),
    [],['统计期',...(a.c?.names||[]),'融合基准'],...a.parts.map(x=>[period(x.ym),...x.values,x.target])],
    report:{title:'分行业与新兴负荷增量',summary:names[p.id]+' '+a.rows[0].ym+' 至 '+a.rows.at(-1).ym+'，按所填假设净增用电量 '+fmt(tally.net,4)+' 亿千瓦时。',metrics:[metric('融合基准',tally.base),metric('估计覆盖量',tally.duplicate),metric('项目净增量',tally.net),metric('调整后电量',tally.result)],source:sourceLine(r,base)+'。归档分项月表、投产计划及本次输入。',limits:(a.c?'仅使用同口径分项。':'未取得可比行业月表。')+'投产进度和利用率均为假设，重叠部分需核对。'}};
}
const groups={single:'3—12 月单月',summer:'6—9 月单月',pair:'1—2 月合计'};
// 回测共用说明和逐期核对字段。报告中的“提前期”按统计期计，另列相对目标首日的自然日差。
const specification=[
  ['参数或资料','回放采用的规则'],
  ['回放范围','自 2024 年 1—2 月合计起逐期回放。跨过首两月合计计 1 期，评分最多提前 11 期。'],
  ['趋势与基数','最近 3、6、12 个可比单月权重 50%、25%、25%。同期异常增速按 25% 回调，周内结构系数为 0。'],
  ['气象与工业','最近至多 36 个可比单月内至少 12 期才能拟合。气温取此前 10 年相应月份均值。工业信号最远回溯 2 个月。'],
  ['组合权重','同地区、同提前期、同类型，使用已知的最近 12 期共同误差。少于 6 期等权，达到 6 期后按 1 /（1 + WAPE 百分数）归一。'],
  ['补录修订','同一月份以当前资料范围内最早可追溯的电量日期起报，目标按版内最早可追溯值评分。后续起报用当日已知的最新版本。'],
  ['适用边界','原始归档缺完整初值和修订日期。版内最早值不等于首次发布值。气象与工业资料仍可能含事后修订。']
];
const replayColumns=['距目标首日天数','工业拟合首期','工业拟合样本数','工业信号资料日','起报电量版本数','目标电量版本数','所选版目标资料日','所选版目标类型','所选版目标电量（亿千瓦时）','所选版减评分依据（亿千瓦时）'];
const replayCells=x=>[daysAhead(x),x.fitStart||'',x.fitN,x.industrialEnd?(x.signalDate||'未列'):'未使用',
  x.originVersions,x.targetVersions,x.currentPublished||'未列',x.currentResidual?'累计差分':pair(x.ym)?'首两月合计':'单月列报',x.currentActual,x.currentActual-x.actual];
function methodReview(rows){
  const changed=rows.filter(x=>x.targetVersions>1||x.currentActual!==x.actual||x.currentResidual!==x.residual);
  const dated=rows.filter(x=>x.signalDate&&x.industrialEnd).length;
  const h=['起报期','目标期','起报日期','距目标首日天数','工业信号期','信号资料日','拟合样本','评分依据','所选版目标','修订差额'];
  const detail=x=>[period(x.origin),period(x.ym),x.asOf,daysAhead(x),x.industrialEnd||'未使用',x.industrialEnd?(x.signalDate||'未列'):'—',x.fitN,fmt(x.actual,4),fmt(x.currentActual,4),change(x.currentActual-x.actual,4)];
  return fold('核对回测参数、资料版本和修订影响',table(specification[0],specification.slice(1))+
    note('以下为当前可比样本。天数为目标首日减起报资料日期，正值表示提前，负值表示已进入目标期。电量单位为亿千瓦时。')+
    (rows.length?table(h,rows.map(detail))+note('其中 '+changed.length+' 期目标有多个版本或数值、口径变化。修订差额不计入预测误差。最近工业信号有资料日期的为 '+dated+' 期。电量日期齐全也不能证明当时已取得全部输入。'):
      note('当前筛选条件下没有可比样本。')));
}
function forecast37(r,p){
  checked(p,{lead:[1,11,true],window:[3,36,true]});
  check(Object.hasOwn(groups,p.kind),'请选择检验口径');
  const summary=[...provinces,'cn'].map(id=>{
    const cut=id==='cn'?getCut(r,id):r.common,history=replay(r,id,cut);
    return {id,cut,history,...ranking(history,p.lead,p.kind,p.window)};
  });
  const a=summary.find(x=>x.id===p.id);
  const title=a.winners.map(k=>methods[k]).join('、')||'样本不足';
  const future=predict(r,p.id,a.cut,{},true).rows.find(x=>x.lead===p.lead);
  const expected=future&&combine(future,a.history,r.edition==='base'?r.source.monthly.sourceUpdated:r.edition==='latest'?'9999-12-31':r.edition);
  const matches=future&&(p.kind==='pair'?pair(future.ym):p.kind==='summer'?month(future.ym)>=6&&month(future.ym)<=9:!pair(future.ym));
  const wins=[3,6,12].map(n=>ranking(a.history,p.lead,p.kind,n));
  const limits='按当期及此前统计资料逐期重估。补录目标以版内最早可追溯值评分。归档缺少完整初值与修订时间，结果为历史模拟，不能视作当时实际发布的预测。'+(a.residual.length?'本提前期和统计分组中，单列 '+a.residual.length+' 组累计差分目标，未用于评分和组合权重学习。':'');
  const separate=summary.flatMap(z=>z.residual.map(x=>[names[z.id],x.origin,x.ym,x.lead,x.actual,x.published||'待核']));
  const separateHead=['地区','起报期','目标期','提前期数','差分推算电量（亿千瓦时）','资料日期'];
  const head=['地区','起报期','目标期','提前期数','工业模型估计期末','组合学习末期','学习样本数','实际电量',...Object.values(methods),...candidates.map(k=>methods[k]+'权重'),
    '起报资料可用日','起报资料日期依据','目标期首日','目标开始前起报','目标资料发布日期','最近工业月','组合学习目标期',...replayColumns];
  const body=cards([['共同检验样本',a.rows.length,'期 · '+groups[p.kind]],['最低 WAPE',fmt(a.ranked[0].wape),'% · 绝对误差合计占实绩'],['滚动组合偏差',change(a.ranked.find(x=>x.key==='auto').bias),'% · 正值表示偏高']])+
    panel('分省区和全国 · 同起点比较',table(['地区','最近目标期','共同期数','较低误差方法','最低 WAPE（%）','组合 WAPE（%）'],summary.map(z=>[
      names[z.id],z.rows.at(-1)?.ym||'—',z.rows.length,z.winners.map(k=>methods[k]).join('、')||'暂不优选',fmt(z.ranked[0].wape),fmt(z.ranked.find(x=>x.key==='auto').wape)]))+
    note('五省区使用共同截止期 '+r.common+'，全国使用本地全国台账截止期 '+r.areas.cn.asOf+'。每个地区只在全部候选均可计算的目标期比较。提前期按统计期计，跨过 1—2 月合计只算一期。')+
    (a.winners.length?note(esc(names[p.id])+'本窗口最低误差方法为'+esc(title)+'。历史优选仅供研究，使用其他窗口时结论可能变化。'):
      alert('共同样本不足 6 期，不给出优选结论。首两月只比较合计，不能据此推断单月拆分精度。')))+
    panel(names[p.id]+' · 预测误差与样本量',table(['方法','样本数','WAPE（%）','相对偏差（%）','平均绝对误差（亿千瓦时）','近3期 WAPE','近6期 WAPE','近12期 WAPE'],
      a.ranked.map(z=>[methods[z.key],z.n,fmt(z.wape),change(z.bias),fmt(z.mae),...wins.map(v=>{const q=v.ranked.find(y=>y.key===z.key);return fmt(q.wape)+'（'+q.n+'期）'})]))+
      note('先剔除累计差分目标，再向前取最近可比期数。按实绩合计归一，WAPE 统计绝对误差，偏差统计有方向的误差。本地模拟中有 '+a.excluded+' 个目标期因资料时间矛盾或候选不齐未进入共同口径。')+
      note('提前期按统计期计算。起报资料的可用日早于目标首日的有 '+a.rows.filter(z=>z.preStart).length+' 期，其中有明确起报资料日期的 '+a.rows.filter(z=>z.preStart&&z.disclosed).length+' 期。缺日期按次月末推定。第 54 轮可单独核对起报时点和样本外偏差校正。')+
      table(['起报期','可用日','日期依据','目标期','目标首日前','实际电量',...Object.values(methods),'权重学习末期'],a.rows.map(z=>[period(z.origin),z.asOf,evidence(z),period(z.ym),z.preStart?'是':'否',fmt(z.actual),...Object.keys(methods).map(k=>fmt(z[k])),z.learnEnd||'无观测'])))+
    methodReview(a.rows)+
    (separate.length?panel('累计差分目标单列',note('下表列出所选提前期及分组的全部推算目标，保留原始回放，既不计入评分，也不参与后续组合权重学习。已知的历史值仍可作同期基数。')+table(separateHead,separate)):'')+
    (future&&matches?panel('分步组合试算 · '+period(future.ym),table(['方法','试算电量（亿千瓦时）','滚动权重（%）'],[...candidates.map(k=>[methods[k],fmt(future[k]),fmt(expected.weights[k]*100)]),['滚动组合',fmt(expected.auto),'100.00']])+
      note('由同提前期、同统计口径的最近 '+expected.n+' 期已实现误差确定权重。少于六期采用等权，样本充足后按 1 /（1 + WAPE 百分数）归一。')):note('下一目标期不属于选定口径，未将其他季节的历史排名用于该期。'))+
    note(limits+' 不读取当前的人工增速、气温、行业及项目偏移。组合训练区分单月和首两月合计，6—9 月筛选只影响展示。');
  const scoreRows=summary.flatMap(z=>z.ranked.map(t=>[names[z.id],methods[t.key],t.n,t.wape,t.bias,t.mae,z.winners.includes(t.key)?'本窗口最低':'']));
  return {body,csv:[['地区','方法','期数','WAPE（%）','相对偏差（%）','平均绝对误差（亿千瓦时）','评价'],...scoreRows,[],head,...summary.flatMap(z=>z.rows.map(t=>[names[z.id],t.origin,t.ym,t.lead,t.fitEnd,t.learnEnd,t.n,t.actual,...Object.keys(methods).map(k=>t[k]),...candidates.map(k=>t.weights[k]),t.asOf,evidence(t),t.start,t.preStart?'是':'否',t.published||'待核',t.industrialEnd||'无',t.learnMonths.join('、'),...replayCells(t)])),[],['累计差分目标单列，未参与评分与组合权重学习'],separateHead,...separate,[],...specification],
    report:{title:'分省滚动回测与优选',summary:names[p.id]+'提前 '+p.lead+' 期，'+groups[p.kind]+'的共同检验样本为 '+a.rows.length+' 期，起报资料早于目标首日的有 '+a.rows.filter(beforeStart).length+' 期。'+(a.winners.length?'最低 WAPE 为 '+fmt(a.ranked[0].wape)+'%，对应'+title+'。':'样本不足，暂不优选。'),
      metrics:[metric('共同检验样本',a.rows.length,'期'),...a.ranked.filter(x=>finite(x.wape)).map(x=>metric(methods[x.key]+' WAPE',x.wape,'%'))],source:baseSource+'。'+names[p.id]+'用电截至 '+a.cut+'。',limits}};
}
function defaults(round,r,o={}){
  const id=Object.hasOwn(names,o.region)?o.region:'sum';
  if(round===34)return {id,...design,jan:o.janShare??50};
  if(round===35)return {id,...models,cdd:o.summer??0,hdd:o.winter??0};
  if(round===36)return {id:'gd',...planDefaults,use:o.util??70,delay:o.delay??0,include:!!o.includeProjects,start:shift(r.areas.gd.asOf,1)};
  return {id:id==='sum'?'gd':id,lead:1,window:12,kind:'single'};
}
function parameters(round,r,p){
  check(Object.hasOwn(names,p.id)&&(round<36||p.id!=='sum'),'请选择有效地区');
  if(round===34)return row([choose(p.id),number('recent','最近3期权重（%）',p.recent,0,100),
    number('base','基数异常修正比例（%）',p.base,0,100),number('weekday','周内结构系数（%）',p.weekday,0,100),
    option('split','首两月分配',{calendar:'春节影响日校正',manual:'手动设置',days:'按自然日'},p.split),number('jan','手动模式1月占比（%）',p.jan,35,65)]);
  if(round===35)return row([choose(p.id),number('cdd','夏季制冷度日增量（℃·日/月）',p.cdd,-300,300),number('hdd','冬季采暖度日增量（℃·日/月）',p.hdd,-300,300),number('iva','工业增速偏移（百分点）',p.iva,-20,20)]);
  if(round===36)return row([choose(p.id,false),option('include','广东公开计划',{false:'仅列示',true:'纳入广东试算'},p.include),
    number('use','算力及计划利用率（%）',p.use,0,100),number('delay','延后月数',p.delay,0,24,1),number('ramp','达产月数',p.ramp,1,36,1),
    number('overlap','基准已覆盖比例（%）',p.overlap,0,100)])+
    fold('输入另计项目规模与投产时间',row(['<label>计划投产月<input name="start" type="month" value="'+esc(p.start)+'" required></label>',
    number('ai','另计算力 IT 负荷（兆瓦）',p.ai,0,100000),number('pue','数据中心 PUE',p.pue,1,3),
    number('charge','充换电站端功率（兆瓦）',p.charge,0,100000),number('evUse','站端利用率（%）',p.evUse,0,100),
    number('trucks','另计重卡数量（辆）',p.trucks,0,5e6,1),number('kwh','每车日充电量（千瓦时）',p.kwh,0,2500),
    number('industry','工业电气化年增量（亿千瓦时）',p.industry,0,1e4)]));
  return row([choose(p.id,false),option('lead','提前期数',map(Array.from({length:11},(_,i)=>i+1),i=>i+' 期'),p.lead),
    option('kind','目标期类型',groups,p.kind),option('window','最多比较期数',{3:'近3期',6:'近6期',12:'近12期',24:'近24期',36:'近36期'},p.window)]);
}
const flow={34:'月度趋势与春节错期',35:'气象和工业指标融合',36:'分项与项目增量',37:'滚动回测与优选'};
function build(round,r,p,trend={},met={}){
  check(Object.hasOwn(flow,round),'未知预测页面');
  const params=parameters(round,r,p);
  const a=map(Object.keys(design),k=>trend?.[k]??design[k]);
  const b=map(Object.keys(models),k=>met?.[k]??models[k]);
  const output=round===34?forecast34(r,p):round===35?forecast35(r,p,a):round===36?forecast36(r,p,{...a,...b}):forecast37(r,p);
  const upstream=round===35?a:round===36?{...a,...b}:null;
  const hint=upstream?note('沿用月度设置，近 3 期权重 '+a.recent+'%，基数修正 '+a.base+'%，周内结构系数 '+a.weekday+'%。'+
    (round===36?'制冷、采暖度日偏移分别为 '+b.cdd+'、'+b.hdd+' ℃·日，工业增速偏移 '+b.iva+' 个百分点。':'')):'';
  const title=flow[round];
  const html='<div data-stage-forecast><form class="lr-section" data-sf-form><h3>'+title+'</h3>'+params+hint+
    '<div class="lr-actions"><button type="submit" class="lr-primary">按新参数重算</button><button type="button" data-sf="reset">恢复初值</button>'+
    '<button type="button" data-sf="csv">导出核对表</button><button type="button" data-sf="report">加入简报素材</button></div>'+
    '<p class="lr-note" data-sf-status role="status"></p></form>'+output.body+'</div>';
  const values={...p,...(upstream||{})};
  const csv=[[title,names[p.id]],['资料与时点',output.report.source],['使用边界',output.report.limits],['参数',JSON.stringify(values)],[],...output.csv];
  return {html,csv,report:output.report};
}
async function mount(host,ctx){
  const round=ctx.round,{r,o}=await ctx.research();
  if(host.isConnected===false)return;
  const initial=defaults(round,r,o);
  const param=(key,defaultSet)=>{
    const stored=ctx.get(key);
    return map(Object.keys(defaultSet),k=>stored?.[k]??defaultSet[k]);
  };
  function show(p,save=false,message=''){
    const output=build(round,r,p,param(34,defaults(34,r,o)),param(35,defaults(35,r,o)));
    if(save)ctx.set(round,{...p});
    host.innerHTML=output.html+'<nav class="lr-actions">'+Object.keys(flow).filter(k=>+k!==round).map(k=>ctx.link(+k,flow[k])).join(' ')+(round===37?' '+ctx.link(54,'核对回测样本'):'')+'</nav>';
    if(round<=36)ctx.forecastPlot?.(output.csv,output.report);
    const form=host.querySelector('[data-sf-form]');
    if(!form)return;
    const status=form.querySelector('[data-sf-status]');
    const say=(msg,err=false)=>{status.textContent=msg;status.className=err?'lr-alert':'lr-note'};
    let dirty=false;
    say(message);
    form.oninput=form.onchange=()=>{dirty=true;say('参数已变更。重算后再导出或纳入成果。')};
    form.onsubmit=e=>{
      e.preventDefault();
      try{
        const next={};
        for(const el of form.elements)if(el.name){
          const k=el.name;
          next[k]=typeof initial[k]==='number'?(el.value===''?NaN:Number(el.value)):typeof initial[k]==='boolean'?el.value==='true':el.value;
        }
        if(round===36&&next.id!==p.id&&next.start===p.start&&next.start<=getCut(r,next.id))next.start=shift(getCut(r,next.id),1);
        show(next,true,'已按本次参数重算。');
      }catch(ex){say(ex.message,true)}
    };
    form.onclick=async e=>{
      const act=e.target.closest?.('button')?.dataset.sf;if(!act)return;
      try{
        if(act==='reset'){show(initial,true,'已恢复初值。');return}
        if(dirty)throw Error('请先按本次参数重算。');
        if(act==='csv'){
          await ctx.csv(flow[round]+'_'+names[p.id]+'.csv',output.csv);
          say('已准备核对表。');
        }else if(act==='report'){
          ctx.set(round,{...p});
          await ctx.publish(round,output.report);say('已加入简报素材。');
        }
      }catch(ex){say(ex.message,true)}
    };
  }
  try{show(param(round,initial))}catch(e){show(initial,false,'原有设置已不适用，已按初值展示。'+e.message)}
}
const ui={fmt,change,metric,panel,note,alert,fold,esc,option,number,row,table,cards,bars};
const api={mount,defaults,build,snapshot,train,predict,combined,replay,ranking,combine,increment,sectors,score,inputs,share,
  names,methods,groups,period,ui,timingIssue,beforeStart,daysAhead,specification,replayColumns,replayCells,methodReview};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabStageForecast=api;
})(typeof window!=='undefined'?window:globalThis);
