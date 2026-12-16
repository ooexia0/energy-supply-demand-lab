/* A province is always modelled independently. Data are in 100 million kWh. */
(function(root){
'use strict';
const labels={capital:'省会单点',equal:'多城等权',people:'人口加权',trend:'仅用趋势',auto:'逐月择优',custom:'自定权重'};
const names={sum:'五省区合计',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const methods=Object.keys(labels),fixed=methods.slice(0,4);
const weights=['capital','equal','people','custom'];
const sum=(xs,f)=>xs.reduce((a,q,i)=>a+(typeof f==='function'?f(q,i):f?q[f]:q),0);
const clip=(x,a,b)=>Math.min(b,Math.max(a,x));
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const positive=x=>finite(x)&&x>0;
const round=(x,n)=>Number(x.toFixed(n));
const ym=i=>(2009+Math.floor(i/12))+'-'+String(i%12+1).padStart(2,'0');
const idx=t=>(+t.slice(0,4)-2009)*12+Number(t.slice(-2))-1;
const rate=(a,b)=>100*(a/b-1);
function validate(d){
  if(d.metStart!=='2009-01'||d.metEnd!=='2026-11'||d.asOf!=='2026-10'||d.regions.map(r=>r.id).join()!=='gd,gx,yn,gz,hn')throw Error('城市气象资料和用电时点需要同步');
  const cities=new Set();
  for(const r of d.regions){
    if(r.sites.length<2||!r.sites[0].station||!(sum(r.sites,'people')<r.people))throw Error('城市覆盖范围异常');
    for(const q of r.sites){
      if(cities.has(q.name)||!positive(q.people)||!positive(q.lat)||!positive(q.lon)||q.dd.length!==215||
        q.dd.some(a=>a.length!==3||!a.every(finite)||a[1]<0||a[2]<0))throw Error('城市重复或度日资料缺失');
      cities.add(q.name);
    }
    let count=0;
    for(const [i,q] of r.records.entries()){
      if(!positive(q.a)||!positive(q.trend)||!finite(q.cal)||!finite(q.resid)||q.ym<'2010'||(i&&r.records[i-1].ym>=q.ym)||q.ym> d.asOf)throw Error('估计资料有误');
      if(q.ym>='2023'){
        if(!positive(q.platform)||!positive(q.replay)||q.refs.length!==6||q.refs.some(t=>t>=q.ym)||+q.ym.slice(-2)<3)throw Error('滚动回测月份未对齐');
        count++;
      }
    }
    if(count!==38||!positive(r.ytd)||r.future.length!==13||r.future.some((q,i)=>q.ym!==ym(214+i+(i>1?1:0))||!finite(q.cal)||(i<11?!positive(q.base):q.base!==null)))throw Error('跨年试算窗口有误');
  }
  if(cities.size!==27)throw Error('站点数有误');
  return d;
}
function shares(r,k,custom){
  if(!weights.includes(k))throw Error('城市权重类型无效');
  let v=k==='custom'?custom:null;
  if(v==null)v=r.sites.map((q,i)=>k==='capital'?Number(i===0):k==='equal'?1:q.people);
  if(!Array.isArray(v)||v.length!==r.sites.length||v.some(x=>!finite(x)||x<0||x>1e10)||!positive(sum(v)))throw Error('每城请填0到100亿之间的数，合计须大于0');
  const total=sum(v);return v.map(x=>x/total);
}
function weighted(r,w){
  return r.sites[0].dd.map((a,i)=>a.map((_,k)=>sum(r.sites,(_q,j)=>_q.dd[i][k]*w[j])));
}
// Fit each slope with past data only. No current weather or demand enters a pre-month decision.
function calibration(records,dd){
  const pool=[];
  for(const q of records){
    const i=idx(q.ym),[,c,h]=dd[i],[,b,l]=dd[i-12];
    pool.push({res:q.resid,x:q.cal,hot:Math.max(c,b)>=15-1e-10,cold:Math.max(h,l)>=60-1e-10,dc:c-b,dh:h-l});
  }
  const holidays=pool.filter(q=>Math.abs(q.x)>.15),hot=pool.filter(q=>q.hot),cold=pool.filter(q=>q.cold);
  const beta=holidays.length<4?-.008:clip(sum(holidays,q=>q.x*q.res)/(2+sum(holidays,q=>q.x*q.x)),-.045,0);
  const calc=(xs,f,p,m)=>xs.length<8?0:clip(sum(xs,q=>q[f]*(q.res-beta*q.x))/(p+sum(xs,q=>q[f]**2)),0,m);
  return {n:pool.length,hot:hot.length,cold:cold.length,c:calc(hot,'dc',250,.006),h:calc(cold,'dh',600,.0035),k:beta,end:records.at(-1).ym};
}
const corrected=(x,f,dc,dh,dk)=>x*clip(1+f.c*dc+f.h*dh+f.k*dk,.75,1.30);
function climate(dd,t){
  const i=idx(t),avg=k=>sum(Array.from({length:10},(_,j)=>dd[i-12*(j+1)][k]))/10;
  return {dc:avg(1)-dd[i-12][1],dh:avg(2)-dd[i-12][2],last:ym(i-12),first:ym(i-120)};
}
function model(r,key,custom){
  const w=shares(r,key,custom),dd=weighted(r,w),history=[];
  const tests=[];
  for(const q of r.records){
    if(q.ym>='2023'){
      const f=calibration(history,dd),v=climate(dd,q.ym),i=idx(q.ym);
      const normal=round(q.trend*round(corrected(1,f,v.dc,v.dh,q.cal),9),6);
      const replay=round(corrected(q.trend,f,dd[i][1]-dd[i-12][1],dd[i][2]-dd[i-12][2],q.cal),6);
      if(!positive(normal)||!positive(replay))throw Error('气象修正值无效');
      if(key==='capital'&&(Math.abs(q.platform-normal)>.00001||Math.abs(q.replay-replay)>.00001))throw Error('未能复现省会模型 '+r.name+' '+q.ym);
      tests.push({ym:q.ym,actual:q.a,trend:round(q.trend,6),normal,replay,...v,fit:f});
    }
    history.push(q);
  }
  const p=calibration(history,dd);
  const f={...p,c:round(p.c*100,4)/100,h:round(p.h*100,4)/100,k:round(p.k*100,3)/100};
  const six=tests.slice(-6),g=sum(six,'actual')/sum(six,q=>tests.find(t=>idx(t.ym)===idx(q.ym)-12).actual);
  const future=[];
  for(const [j,q] of r.future.entries()){
    const prior=q.base??future[j-11].value;
    const v=(j>10||j===2)?null:climate(dd,q.ym);
    const factor=v?round(corrected(1,f,v.dc,v.dh,q.cal),9):1;
    future.push({ym:q.ym,prior,value:prior*g*factor,trend:prior*g,factor,dc:v?.dc??null,dh:v?.dh??null});
  }
  const nov=future[0],i=idx(nov.ym);
  const updated=corrected(nov.value,f,dd[i][1]-dd[i-12][1]-nov.dc,dd[i][2]-dd[i-12][2]-nov.dh,0);
  return {key,w,dd,tests,future,updated,fit:f,g};
}
function score(rows,k,ref='capital'){
  const n=rows.length,all=sum(rows,'actual');
  if(!n||!positive(all))throw Error('没有可比较月份');
  const gap=q=>Math.abs(q[k]-q.actual);
  return {n,wape:sum(rows,gap)/all*100,bias:rate(sum(rows,k),all),mae:sum(rows,gap)/n,
    wins:rows.filter(q=>gap(q)+1e-7<Math.abs(q[ref]-q.actual)).length};
}
function decide(rows,window=10){
  if(![6,10,20].includes(window)||rows.length<window)throw Error('决策窗口不完整');
  const ref=rows.slice(-window),base=score(ref,'capital').wape;
  // Same rule as the earlier economic test: eligibility before ranking, baseline on ties.
  const stats=fixed.map(k=>{
    const a=score(ref,k),gain=base-a.wape;
    return {key:k,...a,gain,ok:gain>=.1-1e-9&&a.wins>=Math.ceil(.6*window)};
  });
  const key=stats.filter(q=>q.ok).sort((a,b)=>a.wape-b.wape)[0]?.key||'capital';
  return {key,stats,first:ref[0].ym,last:ref.at(-1).ym,months:ref.map(q=>q.ym)};
}
function roll(r,custom){
  const variants=Object.fromEntries(weights.map(k=>[k,model(r,k,custom)]));
  const base=variants.capital;
  const history=base.tests.map((t,i)=>{
    const row={ym:t.ym,actual:t.actual,trend:t.trend};
    for(const k of weights){row[k]=variants[k].tests[i].normal;row[k+'Real']=variants[k].tests[i].replay}
    return row;
  });
  const tests=history.slice(10).map((q,j)=>{
    const past=history.slice(0,j+10),decision=decide(past);
    const slow=decide(past.slice(0,-1),6),fast=decide(past,6);
    const locked=j%10?null:decision.key;
    return {...q,decision,auto:q[decision.key],auto6:q[fast.key],delayed6:q[slow.key],locked};
  });
  let fixedYear;
  for(const q of tests){fixedYear=q.locked||fixedYear;q.annual=q[fixedYear];q.yearModel=fixedYear}
  const next=decide(history),choice=next.key;
  const future=base.future.map((q,i)=>{
    const a={ym:q.ym};
    for(const k of weights)a[k]=variants[k].future[i].value;
    a.trend=q.trend;
    if(i>10)a.trend=base.future[i-11].trend*base.g;
    a.auto=a[choice];return a;
  });
  const updated=Object.fromEntries(weights.map(k=>[k,variants[k].updated]));
  updated.trend=future[0].trend;updated.auto=updated[choice];
  return {id:r.id,name:r.name,r,variants,history,tests,next,future,updated};
}
function group(fits,id){
  if(id!=='sum'){
    const a=fits.find(q=>q.id===id);
    if(!a)throw Error('地区无效');
    return a;
  }
  const stack=(key,keys)=>fits[0][key].map((q,j)=>{
    if(fits.some(a=>a[key][j].ym!==q.ym))throw Error('地区时间未对齐');
    return {ym:q.ym,...Object.fromEntries(keys.map(k=>[k,sum(fits,r=>r[key][j][k])]))};
  });
  return {id,name:names[id],r:{ytd:sum(fits,a=>a.r.ytd),prev:sum(fits,a=>a.r.prev)},
    tests:stack('tests',[...methods,'actual','auto6','delayed6','annual',...weights.map(k=>k+'Real')]),
    future:stack('future',methods),updated:Object.fromEntries(methods.map(k=>[k,sum(fits,r=>r.updated[k])]))};
}
function sample(q,year='all',period='all'){
  return q.tests.filter(a=>(year==='all'||a.ym.slice(0,4)===year)&&(period==='all'||(period==='warm'?[6,7,8,9].includes(+a.ym.slice(-2)):![6,7,8,9].includes(+a.ym.slice(-2)))));
}
function project(q,k){
  const nov=q.future[0][k],dec=q.future[1][k],current=q.r.ytd+nov+dec,next=sum(q.future.slice(2),k);
  return {nov,dec,current,next,updated:q.updated[k],now:current+q.updated[k]-nov,thisRate:rate(current,q.r.prev),nextRate:rate(next,current)};
}
// Region-month absolute errors before and after provinces offset one another.
function balance(fits,k,year='all',period='all'){
  const subsets=fits.map(f=>sample(f,year,period));
  const rows=subsets[0].map((q,j)=>{
    const a=subsets.map(t=>t[j]),actual=sum(a,'actual');
    const over=sum(a,t=>Math.max(0,t[k]-t.actual)),under=sum(a,t=>Math.max(0,t.actual-t[k]));
    return {ym:q.ym,actual,over,under,net:over-under,gross:over+under,offset:Math.min(over,under)};
  });
  return {rows,pooled:100*sum(rows,'gross')/sum(rows,'actual'),wape:100*sum(rows,q=>Math.abs(q.net))/sum(rows,'actual'),offset:sum(rows,'offset')};
}
function annualCheck(fit){
  const past=fit.tests.filter(q=>q.ym<'2026'),after=fit.tests.filter(q=>q.ym>='2026');
  const chosen=decide(past,20);
  return {chosen,late:score(after,chosen.key),capital:score(after,'capital')};
}
const api={annualCheck,balance,validate,names,labels,methods,fixed,weights,idx,ym,rate,shares,sum,model,score,decide,roll,group,sample,project};
if(typeof module==='object'&&module.exports)module.exports=api;
root.CitiesCore=api;
})(typeof window==='object'?window:globalThis);
