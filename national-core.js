/* 全国全社会用电量。电量为亿千瓦时，增速为百分值，调整量为百分点。 */
(function(root){
'use strict';
const methods={base:'上年同期',trend:'近六期趋势',normal:'趋势与常年气温',neutral:'前期与预测期气温修正',pace:'累计增速',parts:'分产业推算'};
const names=['第一产业','第二产业','第三产业','城乡居民'];
const sum=(a,k)=>a.reduce((v,q)=>v+(k?q[k]:q),0);
const rate=(a,b)=>b>0?100*(a/b-1):null;
const positive=x=>Number.isFinite(x)&&x>0;
const previous=ym=>String(Number(ym.slice(0,4))-1)+ym.slice(4);
const period=ym=>ym.endsWith('-02')?ym.slice(0,4)+'年1—2月':ym.slice(0,4)+'年'+Number(ym.slice(-2))+'月';
const idx=a=>new Map(a.map(q=>[q.ym,q]));
const close=(x,y)=>Math.abs(x-y)<.00001;
function validate(d){
  if(d.asOf!=='2026-10'||d.rows.length!==53||d.vintages.length!==4||d.tests.length!==28||
    d.splits.length!==2||Object.keys(d.stations).length!==10||sum(Object.values(d.stations))!==100)throw Error('全国用电量数据版本或统计范围有误');
  const map=idx(d.rows);
  for(const [i,q] of d.rows.entries()){
    const m=i%11+2,ym=(2022+Math.floor(i/11))+'-'+String(m).padStart(2,'0');
    if(q.ym!==ym||q.kind!==(m===2?'pair':m===12?'residual':'month'))throw Error('统计期缺失、乱序或重复');
    if(![q.ytd,q.levels].every(v=>v.length===5&&v.every(positive)&&Math.abs(sum(v.slice(1))-v[0])<=2))throw Error('总量或分项无效');
    const prev=d.rows[i-1];
    if(m===2&&!q.ytd.every((v,j)=>v===q.levels[j])||
       m>2&&!q.ytd.every((v,j)=>v>prev.ytd[j])||
       m===12&&!q.levels.every((v,j)=>v===q.ytd[j]-prev.ytd[j])||
       m>2&&m<12&&q.gap!==q.ytd[0]-prev.ytd[0]-q.levels[0])throw Error('当月和累计未核对 '+ym);
    if(!Number.isFinite(q.ytdRate)||m!==12&&!Number.isFinite(q.rate))throw Error('公布增速缺失');
    for(const url of [q.url,q.monthUrl||q.url])if(!/^https:\/\/(www\.nea\.gov\.cn|xbj\.nea\.gov\.cn|economy\.neamco\.com)\/[a-zA-Z0-9_./-]+$/.test(url))throw Error('资料链接有误');
  }
  const full=d.rows.filter(q=>q.ym>='2024-03'&&q.kind!=='pair');
  d.tests.forEach((r,i)=>{
    if(r.ym!==full[i].ym||r.actual!==full[i].levels[0]||map.get(previous(r.ym)).levels[0]!==r.base||
        ![r.predTrend,r.predNormal,r.normal.factor].every(positive)||r.normal.last>=r.ym||r.trendMonths.length!==6||
        r.trendMonths.some(k=>k>=r.ym||!map.has(k)||!map.has(previous(k))))throw Error('回测基数或预测时点有误');
  });
  for(const [i,v] of d.vintages.entries()){
    if(v.cutoff!==(2023+i)+'-10'||Object.keys(v.weather).length!==10||
       Object.entries(v.weather).some(([ym,q])=>!positive(q.factor)||q.last>v.cutoff||q.last!==previous(ym)))throw Error('气象参考期错误');
  }
  if(d.splits.some(q=>!positive(q.jan)||!positive(q.feb)||!close(q.janPct,100*q.jan/(q.jan+q.feb*28/q.days))))throw Error('春节分配样本错误');
  return d;
}
function defaults(d){
  return {method:'neutral',tail:0,annual:0,share:Math.round(sum(d.splits,'janPct')/d.splits.length*100)/100};
}
function settings(d,input){
  const s={...defaults(d),...input};
  if(!Object.hasOwn(methods,s.method)||![s.tail,s.annual,s.share].every(Number.isFinite)||
      Math.abs(s.tail)>10||Math.abs(s.annual)>10||s.share<40||s.share>65)throw Error('增速调整范围为 ±10 个百分点，1月占比为40%至65%');
  return s;
}
// Only earlier months are supplied. All series share the same reference month.
function factors(rows,refs){
  const map=idx(rows),last=rows.at(-1),yearAgo=map.get(previous(last.ym));
  const months=rows.filter(q=>q.kind!=='pair'&&map.has(previous(q.ym))).slice(-6);
  if(!yearAgo||months.length!==6)throw Error('有效月份不足');
  const trend=sum(months.map(q=>q.levels[0]))/sum(months.map(q=>map.get(previous(q.ym)).levels[0]));
  if(refs.length!==6||refs.some((r,i)=>r.ym!==months[i].ym||r.actual!==months[i].levels[0]||
      r.base!==map.get(previous(r.ym)).levels[0]||!positive(r.adjustment)))throw Error('历史气温修正缺失或统计期有误');
  const neutral=sum(refs,'actual')/sum(refs.map(x=>x.base*x.adjustment));
  return {cutoff:last.ym,months:months.map(q=>q.ym),trend,neutral,pace:last.ytd[0]/yearAgo.ytd[0],
    parts:last.ytd.slice(1).map((x,i)=>x/yearAgo.ytd[i+1])};
}
function estimate(method,levels,fx,weather,shift=0){
  const base=levels[0];
  const factor=method==='base'?1:method==='pace'?fx.pace:method==='neutral'?fx.neutral:fx.trend;
  if(method==='parts'){
    const parts=levels.slice(1).map((x,i)=>x*(fx.parts[i]+shift/100));
    return {value:sum(parts),trend:sum(parts),weather:0,parts};
  }
  const trend=base*(factor+shift/100);
  const value=(method==='normal'||method==='neutral')?trend*weather:trend;
  return {value,trend,weather:value-trend,parts:null};
}
function project(d,input={},cutoff=d.asOf){
  const s=settings(d,input),year=Number(cutoff.slice(0,4)),v=d.vintages.find(r=>r.cutoff===cutoff);
  if(!v)throw Error('缺少该年10月的气象参数');
  const past=d.rows.filter(q=>q.ym<=cutoff),map=idx(past),fx=factors(past,v.refMonths);
  const history=past.at(-1).ytd[0],prior=map.get((year-1)+'-12').ytd[0],rows=[];
  for(let i=0;i<13;i++){
    const m=i<2?i+11:i,ym=(year+Number(i>=2))+'-'+String(m).padStart(2,'0'),priorYm=previous(ym);
    const ref=map.get(priorYm),carry=rows.find(r=>r.ym===priorYm);
    const levels=ref?.levels||(carry?[carry.value,...(carry.parts||[])]:null);
    if(!levels||!positive(levels[0]))throw Error('缺少基期用电量 '+priorYm);
    const weather=carry||m===2?1:v.weather[ym]?.factor;
    if(!positive(weather))throw Error('缺少历年同期气温');
    const est=estimate(s.method,levels,fx,weather,i<2?s.tail:s.annual);
    if(!positive(est.value))throw Error('请核对推算参数');
    rows.push({ym,priorYm,base:levels[0],source:carry?'上年预测值':m===2?'前两月累计':m===12?'全年减前11月':'上年单月值',
      ...est,growth:rate(est.value,levels[0])});
  }
  const current=history+sum(rows.slice(0,2),'value'),next=sum(rows.slice(2),'value');
  const jan=rows[2].value*s.share/100,feb=rows[2].value-jan;
  const monthly=rows.flatMap(r=>r.ym.endsWith('-02')?[jan,feb].map((value,i)=>({ym:(year+1)+'-0'+(i+1),value,base:null,
    source:'按前两月合计分配',growth:null,trend:null,weather:null})): [r]);
  const monthsGap=history-sum(past.filter(r=>r.ym.startsWith(year+'-')).map(q=>q.levels[0]));
  return {year,cutoff,settings:s,fx,rows,monthly,jan,feb,history,prior,current,next,monthsGap,currentRate:rate(current,prior),nextRate:rate(next,current)};
}
function roll(d,year='all',direct=false){
  return d.tests.filter(t=>(year==='all'||t.ym.startsWith(year+'-'))&&(!direct||!t.ym.endsWith('-12'))).map(t=>{
    const past=d.rows.filter(q=>q.ym<t.ym);
    const fx=factors(past,t.refMonths),base=idx(past).get(previous(t.ym));
    const values=Object.fromEntries(Object.keys(methods).map(k=>[k,estimate(k,base.levels,fx,t.normal.factor).value]));
    if(!close(values.trend,t.predTrend)||!close(values.normal,t.predNormal)||fx.months.join()!==t.trendMonths.join())throw Error('两处回测使用的基期有差异');
    return {...values,ym:t.ym,actual:t.actual,cutoff:fx.cutoff,kind:t.ym.endsWith('-12')?'全年减前11月':'当月公布值',
      first:t.normal.first,last:t.normal.last,months:fx.months};
  });
}
function score(rows,method){
  if(!rows.length||!Object.hasOwn(methods,method))throw Error('检验范围无效');
  const volume=sum(rows,'actual'),errors=rows.map(q=>q[method]-q.actual);
  return {n:rows.length,wape:sum(errors.map(Math.abs))/volume*100,bias:sum(errors)/volume*100,
     mae:sum(errors.map(Math.abs))/rows.length,peak:Math.max(...errors.map(Math.abs))};
}
function replay(d,method){
  const map=idx(d.rows);
  return d.vintages.slice(0,-1).map(v=>{
    // Fix forecasts first. Actuals are looked up only for scoring.
    const p=project(d,{method},v.cutoff),year=p.year;
    const tailReal=map.get(year+'-12').ytd[0]-p.history;
    const scope=map.has((year+1)+'-12')?'12':'10';
    const nextReal=map.get((year+1)+'-'+scope).ytd[0];
    const tail=p.current-p.history,next=sum(p.rows.slice(2,scope==='10'?11:13),'value');
    return {cutoff:v.cutoff,tailReal,tail,tailBias:rate(tail,tailReal),current:p.current,currentReal:p.history+tailReal,
      scope:(year+1)+(scope==='10'?'年1—10月':'年全年'),next,nextReal,nextBias:rate(next,nextReal)};
  });
}
function target(d,model,percent){
  if(!Number.isFinite(percent)||percent<0||percent>15)throw Error('全年目标增速限0%至15%');
  const year=model.prior*(1+percent/100),tail=year-model.history;
  const last=model.prior-idx(d.rows).get((model.year-1)+'-10').ytd[0];
  return {percent,year,tail,rate:rate(tail,last),diff:year-model.current};
}
const api={target,methods,names,validate,defaults,project,roll,score,replay,period,rate,sum};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.NationalCore=api;
})(globalThis);
