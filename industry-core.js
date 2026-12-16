/* All electricity in 亿千瓦时. Percentage features and model adjustments are in percentage points. */
(function(root){
'use strict';
const names={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const sectors=['第一产业','第二产业','第三产业','城乡居民'];
const models={normal:'趋势与常年气温',iva:'加入工业增加值',fusion:'再加产品产量'};
const sum=(rows,key)=>rows.reduce((v,r)=>v+(key?r[key]:r),0);
const avg=xs=>sum(xs)/xs.length;
const clamp=(v,n)=>Math.max(-n,Math.min(n,v));
const rate=(v,b)=>b>0?100*(v/b-1):null;
const prior=d=>(Number(d.slice(0,4))-1)+d.slice(4);
const positive=x=>Number.isFinite(x)&&x>0;
function shift(ym,n) {
  const x=Number(ym.slice(0,4))*12+Number(ym.slice(-2))-1+n;
  return Math.floor(x/12)+'-'+String(1+x%12).padStart(2,'0');
}
function validTimeline(rows,allowFeb=false) {
  if(!rows.length||rows.some((q,i)=>!/^\d{4}-(0[2-9]|1[012])$/.test(q.ym)||(!allowFeb&&q.ym.endsWith('-02'))||
      (i&&rows[i-1].ym>=q.ym)))throw Error('统计期缺失、重复或顺序有误');
}
function validate(d){
  if(d.asOf!=='2026-10'||d.regions.map(q=>q.id).join()!==Object.keys(names).join())throw Error('五省区统计期或顺序不完整');
  for(const r of d.regions){
    validTimeline(r.facts);validTimeline(r.records);
    if(r.facts.length!==56||r.records.length!==38||r.facts.at(-1).ym!==d.asOf||r.records.at(-1).ym!==d.asOf||
       r.forecast.ym!==shift(d.asOf,1)||!positive(r.forecast.normal))throw Error('用电量与经济数据月份未对齐');
    if(r.facts.some(x=>!Number.isFinite(x.iva)||!positive(x.output))||
       r.records.some((x,i)=>!positive(x.base)||!positive(x.actual)||!positive(x.normal)||x.ym!==r.facts[i+18].ym))throw Error('用电量或经济数据有误');
  }
  validTimeline(d.gx,true);
  if(d.gx.some(q=>q.values.length!==4||!q.values.every(positive)||Math.abs(sum(q.values)-q.total)>.020001))throw Error('广西月表分项未通过核对');
  return d;
}
function features(reg){
  const map=new Map(reg.facts.map(q=>[q.ym,q]));
  return reg.facts.filter(q=>map.has(prior(q.ym))).map(q=>({...q,product:rate(q.output,map.get(prior(q.ym)).output)}));
}
function signal(inputs,ym,lag) {
  if(lag!==1&&lag!==2)throw Error('经济指标滞后期应为1或2个月');
  const cutoff=shift(ym,-lag);
  const six=inputs.filter(r=>r.ym<=cutoff).slice(-6);
  if(six.length!==6)throw Error('可比前期不足六个月，'+ym);
  const diff=k=>avg(six.slice(-2).map(x=>x[k]))-avg(six.slice(0,4).map(x=>x[k]));
  const a=diff('iva'),b=diff('product');
  return {cutoff,dates:six.map(q=>q.ym),end:six.at(-1).ym,ivaDelta:a,productDelta:b,
          x:clamp(a/5,2),z:clamp(b/20,2)};
}
// Fixed ridge penalty, no intercept. A flat indicator path implies no correction.
function fit(pool) {
  let xx=12,zz=12,xz=0,xy=0,zy=0;
  for(const {x,z,y} of pool) {
    xx+=x*x;zz+=z*z;xz+=x*z;xy+=x*y;zy+=z*y;
  }
  const det=xx*zz-xz*xz;
  return {single:xy/xx,industrial:(xy*zz-zy*xz)/det,product:(zy*xx-xy*xz)/det};
}
function adjust(normal,s,beta,a=0,b=0){
  if(!Number.isFinite(a)||!Number.isFinite(b)||Math.abs(a)>10||Math.abs(b)>40)throw Error('工业增速调整限 ±10，产量增速调整限 ±40 个百分点');
  const x=clamp((s.ivaDelta+a)/5,2),z=clamp((s.productDelta+b)/20,2);
  const rawI=beta.industrial*x,rawP=beta.product*z;
  const pp=clamp(rawI+rawP,3);
  return {iva:normal*(1+clamp(beta.single*x,3)/100),fusion:normal*(1+pp/100),pp,rawI,rawP};
}
function roll(reg,lag=1,scenario={}) {
  const inputs=features(reg),pool=[],tests=[];
  let next;
  for(const q of [...reg.records,reg.forecast]){
    const s=signal(inputs,q.ym,lag);
    const beta=fit(pool);
    const isNext=q===reg.forecast;
    const change=adjust(q.normal,s,beta,isNext?scenario.iva??0:0,isNext?scenario.product??0:0);
    const item={...q,...s,...change,beta,trained:pool.length,trainEnd:pool.at(-1)?.ym??null};
    if(isNext){next=item;break}
    if(q.ym>='2024-03')tests.push(item);
    // Append the label only after making this month's prediction.
    pool.push({ym:q.ym,x:s.x,z:s.z,y:clamp(rate(q.actual,q.normal),15)});
  }
  return {id:reg.id,name:reg.name,tests,next,inputs};
}
function combined(fits) {
  if(!fits.length)throw Error('未选择地区');
  const add=arr=>{
    if(!arr.length||arr.some(q=>!q||q.ym!==arr[0].ym||q.end!==arr[0].end))throw Error('地区样本没有对齐');
    const q={ym:arr[0].ym,end:arr[0].end,dates:arr[0].dates,trained:arr[0].trained};
    for(const k of ['normal','iva','fusion','actual','base']){
      if(k==='actual'&&arr.every(a=>a[k]==null))continue;
      if(!arr.every(a=>positive(a[k])))throw Error('模型样本有空缺');
      q[k]=sum(arr,k);
    }
    q.pp=rate(q.fusion,q.normal);
    return q;
  };
  if(fits.some(r=>r.tests.length!==fits[0].tests.length))throw Error('各省样本期数不一致');
  return {id:'sum',name:'五省区合计',tests:fits[0].tests.map((_,i)=>add(fits.map(f=>f.tests[i]))),next:add(fits.map(f=>f.next))};
}
function score(fit,yr='all'){
  const rows=fit.tests.filter(r=>yr==='all'||r.ym.slice(0,4)===yr);
  if(!rows.length)throw Error('没有共同检验月份');
  const out={n:rows.length,rows,volume:sum(rows,'actual'),wins:0,ties:0};
  for(const k of Object.keys(models)){
    out[k]=sum(rows.map(r=>Math.abs(r[k]-r.actual)))/out.volume*100;
  }
  for(const r of rows){
    const delta=Math.abs(r.fusion-r.actual)-Math.abs(r.normal-r.actual);
    if(delta< -1e-9)out.wins++;
    if(Math.abs(delta)<=1e-9)out.ties++;
  }
  out.diff=out.normal-out.fusion;
  return out;
}
function sectorChange(prev,now) {
  if(!prev||!now||prior(now.ym)!==prev.ym||!positive(prev.total)||!positive(now.total))throw Error('需要相邻年度相同月份的完整数据');
  const delta=now.total-prev.total;
  const row=(name,b,a)=>({name,b,a,delta:a-b,rate:rate(a,b),pull:(a-b)/prev.total*100,
     share:Math.abs(delta)<1e-8?null:(a-b)/delta*100});
  const rows=sectors.map((n,i)=>row(n,prev.values[i],now.values[i]));
  const gap=row('总量与分项差',prev.total-sum(prev.values),now.total-sum(now.values));
  gap.rate=null;
  return {ym:now.ym,rows,gap,total:row('全社会',prev.total,now.total)};
}
function comparable(rows){
  const map=new Map(rows.map(v=>[v.ym,v]));
  return rows.filter(v=>map.has(prior(v.ym))).map(v=>sectorChange(map.get(prior(v.ym)),v));
}
// The local four-component benchmark has its own total and never substitutes for the five-province panel.
function sectorBench(rows) {
  const clean=rows.filter(v=>v.ym.slice(-2)>'02');
  const map=new Map(clean.map(v=>[v.ym,v]));
  const pairs=clean.filter(v=>map.has(prior(v.ym)));
  return pairs.flatMap(v=>{
    const six=pairs.filter(r=>r.ym<v.ym).slice(-6);
    if(six.length!==6)return [];
    const prev=map.get(prior(v.ym)),ago=six.map(q=>map.get(prior(q.ym)));
    const parts=v.values.map((_,i)=>{
      const base=sum(ago.map(x=>x.values[i]));
      return base>0?prev.values[i]*sum(six.map(x=>x.values[i]))/base:null;
    });
    if(parts.includes(null))return [];
    return [{ym:v.ym,actual:v.total,total:prev.total*sum(six,'total')/sum(ago,'total'),parts,
      split:sum(parts),used:six.map(a=>a.ym)}];
  });
}
const header='月份,全社会,第一产业,第二产业,第三产业,城乡居民';
function parseSector(str){
  const lines=str.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(s=>s.trim());
  const normalize=s=>s.replaceAll('，',',').replaceAll('\t',',').split(',').map(c=>c.trim().replace(/^"([^"]*)"$/,'$1'));
  if(lines.length<3||lines.length>361||normalize(lines[0]).join(',')!==header)throw Error('请保留模板表头，填入2至360行月度数据');
  const seen=new Set();
  const rows=lines.slice(1).map((line,i)=>{
    const [ym,...cells]=normalize(line);
    const err=msg=>{throw Error('第'+(i+2)+'行'+msg)};
    if(!/^(19|20)\d\d-(0[1-9]|1[012])$/.test(ym)||seen.has(ym))err('月份无效或重复');
    seen.add(ym);
    if(cells.length!==5||!cells.every(c=>/^\d+(?:\.\d+)?$/.test(c)&&Number.isFinite(+c)&&+c<=1000000))err('须有5个非负数，缺失月份请整行留出');
    const [total,...values]=cells.map(Number);
    if(!positive(total)||Math.abs(total-sum(values))>.030001)err('总量无效或与分项之和相差超过0.03亿千瓦时');
    return {ym,total,values};
  }).sort((a,b)=>a.ym.localeCompare(b.ym));
  if(!comparable(rows).length)throw Error('至少提供一组相邻年度同月值');
  return rows;
}
const api={names,sectors,models,validate,roll,combined,score,comparable,sectorBench,parseSector,header,rate,sum,features,signal,adjust};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.IndustryCore=api;
})(globalThis);
