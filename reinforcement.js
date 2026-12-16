/* 分省缺口归因和增量资源试算。原措施逐时出力保持不变，新增资源单独记账。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const K=node?require('./peak-risk'):root.PeakRisk;
const U=node?require('./endurance'):root.Endurance;
const V=()=>node?require('./relief'):root.ReliefStudy;
const D=node?require('./robustness'):root.Robustness;
const {provinces,names}=R,eps=1e-7;
const check=(v,m)=>{if(!v)throw Error(m)};
const {min,max,abs}=Math,zero=n=>abs(n)<eps?0:n;
const sum=(list,fn=x=>x)=>list.reduce((a,x)=>a+fn(x),0);
const map=(keys,fn)=>Object.fromEntries(keys.map(k=>[k,fn(k)]));
const kinds={coal:'煤电',gas:'气电',store:'储能',shift:'移峰响应'},keys=Object.keys(kinds);
const fields={coal:['煤电有效出力上限（万千瓦）',400,10000],gas:['气电有效出力上限（万千瓦）',400,10000],
  store:['另备储能功率（万千瓦）',400,10000],shift:['另签移峰容量（万千瓦）',400,10000],
  fuel:['窗口追加标煤（万吨）',2.5,1000],supply:['每日追加供气（万立方米）',1500,100000],
  duration:['储能时长（小时）',4,24],rate:['响应兑现率（%）',80,100],
  start:['移出起点（整点）',18,23],back:['移入起点（整点）',1,23],hours:['移出、移入各几小时',4,12],days:['新增响应最多天数',4,31]};
const causes={load:'原始负荷',response:'移峰净变化',net:'净受入减少',fixed:'其他电源减发',coal:'煤电减发',gas:'气电减发',
  battery:'储能净放电减少',spill:'富余电量变化'};
function defaults(out){
  const key=out.best[0]?.key??out.ranked.find(x=>x.key!==out.data.baseKey)?.key??out.data.baseKey;
  return {plan:String(key),area:'gd',scope:out.skipped.length?'base':'all',
    ...map(Object.keys(fields),k=>fields[k][1]),source:'教学假设，新增燃料、储能和响应均需另行核实'};
}
function validate(s){
  const fixed=['area','plan','scope','source',...Object.keys(fields)];
  check(s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length===fixed.length&&fixed.every(k=>Object.hasOwn(s,k)),'补强参数字段不完整');
  check(provinces.includes(s.area)&&typeof s.plan==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(s.plan),'请选择补强省区和方案');
  check(['base','all'].includes(s.scope),'请选择原条件或所有情景');
  check(typeof s.source==='string'&&s.source.trim()&&s.source.length<=180&&!/[\x00-\x1f]/.test(s.source),'请填写新增资源依据，限 180 字以内');
  for(const [k,[label,,m]] of Object.entries(fields)){
    const n=s[k];check(Number.isFinite(n)&&n>=0&&n<=m&&(!['hours','start','back','days'].includes(k)||Number.isInteger(n)),label+'应在 0 至 '+m+' 之间，起止时间、响应时长和天数取整数');
  }
  check(s.hours>=1&&max(s.start,s.back)+s.hours<=24&&abs(s.start-s.back)>=s.hours,'移峰时段不能重叠或跨日');
  check(s.duration>0||!s.store,'请填写正的储能时长，或将储能功率设为零');
  return s;
}
// 只重放选定方案及同情景对照。按上轮实际生效的水电量和出力调整，避免重复折减来水。
function replay(env,plan,out,c,expected){
  const w=out.data.window,{r,o,bench,api,data}=env;
  if(c.line){
    const senders=expected.changes.map(x=>x.from);
    plan={...plan,exchange:plan.exchange.map(x=>x.ym===w.ym&&x.to==='gd'&&senders.includes(x.from)?D.restrict(x,out.s.line):x)};
  }
  const model=D.compact(K.run(r,o,bench,api,data,plan,'','region'),w.ym);
  for(const item of expected.water||[]){
    const q=model.areas.find(a=>a.id===item.id).rows[0];
    q.unit={...q.unit,water:item.after};
    q.delayed.margin=q.delayed.margin.map(n=>n+item.power-q.firm.hydro);
    q.firm={...q.firm,hydro:item.power};
  }
  const t=U.run(model,plan,w,r);
  const zones=map(provinces,id=>{
    const z=t.zones[id],days=t.results[id].days,cut=z.dr?.mode==='cut';
    const h=days.flatMap(d=>d.hourly.map(x=>{
      const lost=cut?max(0,x.load-x.adjusted):0;
      return {...x,net:z.net[x.hour],loss:lost,gap:x.missing+lost,
        unmet:lost?max(x.missing+lost,lost*(1+z.reserve)-x.margin):x.short};
    }));
    const ex=expected.zones[id];
    check(abs(sum(h,x=>x.gap)/1e4-ex.total)<1e-6&&abs(max(...h.map(x=>x.gap))-ex.peak)<1e-6,names[id]+'逐时结果与成本页不一致，请重新核对方案');
    return {z,h,days};
  });
  return {zones,gap:zones.gd.h.map((_,i)=>sum(provinces,id=>zones[id].h[i].gap)),
    unmet:zones.gd.h.map((_,i)=>sum(provinces,id=>zones[id].h[i].unmet))};
}
// 缺口 = 调整后负荷 + 充电 - 供给 - 放电 + 富余 + 中断量，按同一小时作差。
function attribution(x,b){
  const d={load:x.load-b.load,response:x.adjusted-x.load+x.loss-(b.adjusted-b.load+b.loss),
    net:b.net-x.net,fixed:(b.fixed-b.net)-(x.fixed-x.net),coal:b.coal-x.coal,gas:b.gas-x.gas,
    battery:b.release-x.release+x.charge-b.charge,spill:x.spill-b.spill};
  check(abs(sum(Object.values(d))-(x.gap-b.gap))<1e-6,'缺口分项未配平');
  return d;
}
function context(out,env,items){
  if(out.data.baseKey==='base'&&!items.some(x=>x.key==='base')){
    items=V().compare(env,out.data.window.ym,{...V().defaults(),situation:'current'}).list;
  }
  const plans=new Map(items.filter(x=>x.plan).map(x=>[x.key,x.plan])),cache=new Map();
  function get(c,key){
    const name=key+'/'+Number(!!c.dry)+Number(!!c.line);
    if(!cache.has(name)){
      check(plans.has(key),'找不到同条件方案');
      if(cache.size>=12)cache.delete(cache.keys().next().value);
      cache.set(name,replay(env,plans.get(key),out,c,c.byKey.get(key)));
    }
    return cache.get(name);
  }
  return {out,get};
}
function prepare(context,c,key,id){
  const ref=c.result.base,x=c.byKey.get(key),p=c.result.p,old=ref.zones[id],w=context.out.data.window;
  const a=context.get(c,key),b=context.get(c,ref.key),local=a.zones[id],other=b.zones[id];
  const regionLimit=ref.peak-p.peak,energyLimit=ref.total-p.energy;
  const rows=local.h.map((v,i)=>{
    const u=other.h[i],delta=attribution(v,u),excess=max(0,v.gap-old.peak);
    const need=max(excess,a.gap[i]-regionLimit,i<p.first?v.gap:0,p.reserve===null?0:a.unmet[i]-p.reserve);
    return {i,day:v.day,hour:v.hour,before:v.gap,ref:u.gap,diff:zero(v.gap-u.gap),delta,excess:zero(excess),
      need:min(v.missing,need),regional:a.gap[i],short:a.unmet[i],spill:v.spill,load:v.adjusted,
      coal:max(0,local.z.coalP-v.coal),gas:max(0,local.z.gasP-v.gas)};
  });
  if(p.hours!==null){
    // 其余省区已经无缺口的时刻，才可能靠本省新增资源消除全区缺口小时。
    const gaps=rows.filter(h=>h.regional-h.need>eps);
    const fixes=gaps.filter(h=>h.regional-local.h[h.i].missing<=eps)
      .sort((l,r)=>(l.regional-l.need)-(r.regional-r.need));
    for(const h of fixes.slice(0,max(0,gaps.length-p.hours)))h.need=local.h[h.i].missing;
  }
  const peakFloor=max(...rows.map(h=>h.excess)),energyFloor=max(sum(rows,h=>h.excess),(x.zones[id].total-old.total)*1e4,0);
  const rest=max(0,max(energyFloor,(x.total-energyLimit)*1e4)-sum(rows,h=>h.need));
  if(rest>eps){
    const added=U.shave(rows.map(h=>max(0,local.h[h.i].missing-h.need)),Infinity,rest);
    rows.forEach((h,i)=>h.need+=added[i]);
  }
  const days=local.days.map((d,i)=>{
    const origin=other.days[i],block=rows.slice(i*24,i*24+24);
    return {day:i+1,fuel:max(0,local.z.coalE-d.coal),supply:max(0,local.z.gasE-d.gas),
      coal:d.used,refCoal:origin.used,end:d.end,refEnd:origin.end,gas:d.gasUsed,refGas:origin.gasUsed,
      flags:d.flags.map(k=>U.issues[k]||k),peak:max(...block.map(h=>h.before)),refPeak:max(...block.map(h=>h.ref)),
      extra:sum(block,h=>h.excess),hours:block.filter(h=>h.excess>eps).length};
  });
  return {ref,x,p,w,id,rows,days,peakFloor,energyFloor,peakNeed:max(...rows.map(h=>h.need)),
    fullNeed:sum(rows,h=>h.need),regionLimit,energyLimit,reserve:local.z.reserve,local,base:b};
}
const prices=(p,w)=>({coal:p.coal*w.coalUse/1e6+p.coalOM,gas:p.gas*w.gasUse+p.gasOM,store:p.wear+p.stock,shift:p.shift});
function order(p,w){
  const unit=prices(p,w);
  return keys.slice().sort((a,b)=>unit[a]-unit[b]);
}
// 在既有出力上补足目标差额，保留原方案已用燃料、荷电和响应量。供给不足时优先压低最大剩余功率。
function distribute(left,put,lo,hi,power,budget,limit){
  if(power<=eps||budget<=eps)return 0;
  let amount=0,top=0;
  for(let i=lo;i<hi;i++){
    const n=min(left[i],power,limit?limit[i]:Infinity);
    amount+=n;top=max(top,left[i]);put[i]=n;
  }
  if(amount>budget+eps){
    let low=0,high=top;
    for(let pass=0;pass<41;pass++){
      const mid=(low+high)/2;
      let used=0;
      for(let i=lo;i<hi;i++)used+=min(put[i],max(0,left[i]-mid));
      if(used>budget)low=mid;else high=mid;
    }
    amount=0;
    for(let i=lo;i<hi;i++){put[i]=min(put[i],max(0,left[i]-high));amount+=put[i]}
  }
  for(let i=lo;i<hi;i++)left[i]=max(0,left[i]-put[i]);
  return amount;
}
function dispatch(m,s,cap,priority,detail=false){
  const {w,rows,days,id,p,ref,local}=m,n=rows.length;
  const left=rows.map(h=>h.need),empty=()=>new Float64Array(n);
  const used=map(keys,empty),back=empty(),q=map(keys,()=>0);
  for(const k of priority){
    if(!cap[k])continue;
    if(k==='store'){
      q.store=distribute(left,used.store,0,n,cap.store,cap.store*s.duration*w.soc/100);
    }else if(k==='shift'){
      let count=0,streak=0,wait=0;
      for(let d=0;d<days.length&&count<s.days;d++){
        if(wait){wait--;streak=0;continue}
        const at=d*24+s.start,to=d*24+s.back;
        let room=Infinity;
        for(let i=to;i<to+s.hours;i++){
          const h=rows[i];
          room=min(room,max(0,ref.zones[id].peak-h.before),max(0,m.regionLimit-h.regional));
        }
        const power=cap.shift*s.rate/100*(w.retention/100)**streak;
        const moved=distribute(left,used.shift,at,at+s.hours,power,room*s.hours,m.load);
        if(moved<=eps){streak=0;continue}
        for(let i=to;i<to+s.hours;i++)back[i]=moved/s.hours;
        count++;streak++;q.shift+=moved;
        if(streak>=w.consecutive)wait=w.rest;
      }
    }else{
      let coal=s.fuel*1e6/w.coalUse;
      for(let d=0;d<days.length;d++){
        const e=k==='coal'?min(coal,days[d].fuel):min(s.supply/w.gasUse,days[d].supply);
        const gen=distribute(left,used[k],24*d,24*(d+1),cap[k],e,m[k]);
        q[k]+=gen;if(k==='coal')coal-=gen;
      }
    }
  }
  let energy=0,localPeak=0,peak=0,short=0,hours=0,first=n,residual=0;
  const hourly=detail?[]:null;
  for(let i=0;i<n;i++){
    const h=rows[i],v=local.h[i],supply=used.coal[i]+used.gas[i]+used.store[i],moved=used.shift[i]-back[i];
    const aid=supply+moved;
    const after=v.loss+max(0,v.missing-v.spill-aid);
    const lack=max(after,-v.margin+(v.loss-moved)*(1+m.reserve)-supply);
    const region=max(0,h.regional+after-h.before),reserve=max(0,h.short+lack-v.unmet);
    residual+=max(0,after-ref.zones[id].peak);
    energy+=after;localPeak=max(localPeak,after);peak=max(peak,region);short=max(short,reserve);
    if(region>eps){hours++;if(first===n)first=i}
    if(detail)hourly.push({...h,coal:used.coal[i],gas:used.gas[i],store:used.store[i],shift:used.shift[i],back:back[i],after,region,reserve});
  }
  const localE=energy/1e4,total=m.x.total-m.x.zones[id].total+localE;
  const worse=provinces.filter(k=>{
    const e=k===id?localE:m.x.zones[k].total,power=k===id?localPeak:m.x.zones[k].peak;
    return e>ref.zones[k].total+eps||power>ref.zones[k].peak+eps;
  });
  const reasons=[];
  if(worse.length)reasons.push(worse.map(k=>names[k]).join('、')+'缺口增加');
  if(total>m.energyLimit+eps)reasons.push('区域少缺电量未达标');
  if(peak>m.regionLimit+eps)reasons.push('区域峰值降幅不足');
  if(p.hours!==null&&hours>p.hours)reasons.push('缺口小时超限');
  if(first<p.first)reasons.push('连续供电时长不足');
  if(p.reserve!==null&&short>p.reserve+eps)reasons.push('含备用不足超限');
  return {q,total,peak,localE,localPeak,hours,first,short,worse,reasons,hourly,residual};
}
function priced(c,x,a,id,w){
  const p=c.result.p,unit=prices(p,w),cost=map(keys,k=>a.q[k]*unit[k]),add=sum(Object.values(cost));
  const delta=x.delta+(p.scope==='sum'||id==='gd'?add:0),reasons=[...a.reasons];
  if(p.budget!==null&&delta>p.budget+eps)reasons.push('预算超限');
  return {...a,add,delta,reasons,ok:!reasons.length,cost,coalUsed:a.q.coal*w.coalUse/1e6,gasUsed:a.q.gas*w.gasUse};
}
const size=c=>sum(keys,k=>c[k]);
const empty=()=>map(keys,()=>0);
function levels(limit,peak){
  const values=[0,limit*.25,limit*.5,limit*.75,limit];
  if(peak>eps&&peak<limit-eps&&!values.some(x=>abs(x-peak)<eps))values.push(peak);
  return [...new Set(values)].sort((a,b)=>a-b);
}
function solve(ctx,s){
  validate(s);
  const {out}=ctx,w=out.data.window,key=out.ranked.find(x=>String(x.key)===s.plan)?.key;
  check(key!=null,'原补强方案不在本次可比清单中，请重新选择');
  const all=s.scope==='all',tests=all?out.done:[out.done[0]],missing=all?out.skipped:[];
  const models=new Map(),list=tests.map(c=>{
    const id=Number(!!c.dry)*2+Number(!!c.line);
    if(!models.has(id)){
      const m=prepare(ctx,c,key,s.area);
      for(const k of ['load','coal','gas'])m[k]=m.rows.map(x=>x[k]);
      models.set(id,m);
    }
    const m=models.get(id),priority=order(c.result.p,w);
    return {c,m,priority,code:id+priority.join('/'),x:c.byKey.get(key)};
  });
  const peak=max(...list.map(a=>a.m.peakNeed));
  const grids=map(keys,k=>levels(s[k],k==='shift'&&s.rate?peak*100/s.rate:peak));
  const levelsCount=keys.reduce((n,k)=>n*grids[k].length,1);
  const memo=new Map();
  function evaluate(cap,detail=false){
    const cache=new Map(),results=[];
    let maxCost=0,pass=0,excess=0,overEnergy=0,residual=0,maxTotal=-Infinity;
    const maxUse=map(keys,()=>0);
    for(const {c,m,x,priority,code} of list){
      if(!cache.has(code))cache.set(code,dispatch(m,s,cap,priority,detail));
      const a=priced(c,x,cache.get(code),s.area,w);
      for(const k of keys)maxUse[k]=max(maxUse[k],a.q[k]);
      if(a.ok)pass++;
      maxCost=max(maxCost,a.add);maxTotal=max(maxTotal,a.delta);
      residual=max(residual,a.residual);
      excess=max(excess,a.localPeak-m.ref.zones[s.area].peak);
      overEnergy=max(overEnergy,a.localE-m.ref.zones[s.area].total);
      if(detail)results.push({c,m,x,a});
    }
    return {cap,maxUse,pass,residual,ok:!missing.length&&pass===list.length,maxCost,maxTotal,power:size(cap),excess:zero(excess),overEnergy:zero(overEnergy),results};
  }
  const rank=(a,b)=>abs(a.maxCost-b.maxCost)>eps?a.maxCost-b.maxCost:a.power-b.power;
  const space=[];
  for(const coal of grids.coal)for(const gas of grids.gas)for(const store of grids.store)for(const shift of grids.shift){
    const capacity={coal,gas,store,shift};
    const candidate=evaluate(capacity);
    space.push(candidate);
    if([coal,gas,store,shift].filter(n=>n>0).length<=1)memo.set(keys.find(k=>capacity[k]>0)||'base',candidate);
  }
  const valid=space.filter(x=>x.ok).sort(rank);
  const least=[...valid].sort((a,b)=>abs(a.power-b.power)>eps?a.power-b.power:rank(a,b))[0];
  const cheapest=valid[0];
  const single=map(keys,k=>{
    const by=space.filter(x=>x.cap[k]&&keys.every(j=>k===j||!x.cap[j]));
    return by.find(x=>x.ok)||memo.get(k)||memo.get('base');
  });
  const before=memo.get('base');
  const best=cheapest||space.slice().sort((a,b)=>b.pass-a.pass||zero(a.excess-b.excess)||zero(a.overEnergy-b.overEnergy)||zero(a.residual-b.residual)||rank(a,b))[0];
  const selected=evaluate(best.cap,true);
  const byType=new Map();
  for(const candidate of valid){
    const type=keys.filter(k=>candidate.maxUse[k]>eps).map(k=>kinds[k]).join('＋')||'无需补强';
    if(!byType.has(type))byType.set(type,candidate);
  }
  const reports=selected.results;
  const first=reports[0];
  const prov=map(provinces,id=>{
    const rows=reports.map(({c,x,a})=>{
      const ref=c.result.base.zones[id],zone=x.zones[id];
      return {scene:c.label,peak:zone.peak-ref.peak,energy:zone.total-ref.total,
        afterP:(s.area===id?a.localPeak:zone.peak)-ref.peak,afterE:(s.area===id?a.localE:zone.total)-ref.total};
    });
    return {rows,count:rows.filter(x=>x.peak>eps||x.energy>eps).length,remain:rows.filter(x=>x.afterP>eps||x.afterE>eps).length,
      ...map(['peak','energy','afterP','afterE'],k=>max(...rows.map(x=>x[k])))};
  });
  return {s,key,space,byType,settings:out.s,price:out.p,label:first.x.label,ref:first.m.ref.label,scope:out.p.scope,w,missing,grids,levelsCount,count:valid.length,
    before,cheapest,least,single,selected,reports,prov,peak,
    powerFloor:max(...reports.map(y=>y.m.peakFloor)),energyFloor:max(...reports.map(y=>y.m.energyFloor)),
    fullNeed:max(...reports.map(y=>y.m.fullNeed)),example:out.data.example,cut:out.data.cut,edition:out.data.edition};
}
function values(q){
  const rec={'补强 达标组合数':q.count,'补强 候选数':q.levelsCount,'补强 功率下限':q.powerFloor,'补强 电量下限':q.energyFloor,
    '补强 符合条件':Number(q.selected.ok),'补强 最高新增成本':q.selected.maxCost};
  for(const k of keys)rec['补强 '+k]=q.selected.cap[k];
  for(const {c,a} of q.reports){
    const title='补强 '+c.label+' ';
    for(const f of ['total','peak','localE','localPeak','hours','first','short','delta','add','coalUsed','gasUsed'])rec[title+f]=a[f];
    rec[title+'达标']=Number(a.ok);
  }
  return rec;
}
function csv(q){
  const {s,w,selected:best,price:p}=q,cols=['煤电','气电','储能','移峰响应'],region=names[s.area];
  const config=x=>keys.map(k=>x.cap[k]),plans=x=>[...config(x),x.pass,x.ok?'是':'否',x.maxCost,x.maxTotal,x.excess,x.overEnergy,...keys.map(k=>x.maxUse[k])];
  const rows=[
    ['分省保供缺口归因与措施补强',region,q.label,'对照',q.ref,q.example?'含教学计划':'研究试算','非运行安排'],
    ['目标月',w.ym,'共同截止月',q.cut,'资料版本',q.edition,'起始样本日',w.start,'连续天数',w.days,'检验范围',s.scope==='all'?'所有指定情景':'仅原条件'],
    ['增量资源来源',s.source,'压力假设',q.settings.source,'计价依据',p.source,'连续条件',w.source],
    ['成本范围',p.scope==='sum'?'五省区合计':'广东本地及购售电','预算上限（万元）',p.budget??'不限','分省要求','各省区缺口电量和峰值均不增加'],
    ['煤耗（克标煤/千瓦时）',w.coalUse,'气耗（立方米/千瓦时）',w.gasUse,'期初荷电（%）',w.soc,'连调天数',w.consecutive,'恢复天数',w.rest,'连续保留率（%）',w.retention],
    ...Object.entries(fields).map(([k,[label]])=>[label,s[k]]),
    ['缺口分解','以同情景同一小时为对照。正值表示缺口扩大。超过对照峰值的部分单列，作为压低峰值的最少补强要求。'],
    ['计量单位','功率为万千瓦，缺口电量为亿千瓦时，小时分解与补强调用电量为万千瓦时，费用为万元。'],
    ['结论',best.ok?(best.power?'候选中最高新增费用最低':'无需补强'):'未找到全部达标配置，仅展示差额','已算情景',q.reports.length,'未测',q.missing.length,'候选组合',q.levelsCount,'达标组合',q.count],
    ...q.missing.map(c=>['未测情景',c.label,c.disabled]),
    ['本省功率下限',q.powerFloor,'本省需改善电量下限（万千瓦时）',q.energyFloor,'计入区域目标后的最大请求量（万千瓦时）',q.fullNeed],
    [],['比较项',...cols,'达标次数','达标','最高新增费用','最高总增量','峰值仍超对照','电量仍超对照',...cols.map(x=>x+'最多调用电量')],
    ['补强前',...plans(q.before)],[best.ok?'费用优选':'差额示例',...plans(best)],...(q.least?[['合计容量最小',...plans(q.least)]]:[]),
    ...keys.filter(k=>s[k]>0).map(k=>[kinds[k]+'单项',...plans(q.single[k])]),...[...q.byType].map(([k,x])=>[k,...plans(x)]),
    [],['情景','省区','补强前电量较对照变化','补强后电量较对照变化','补强前峰值较对照变化','补强后峰值较对照变化'],
    ...provinces.flatMap(id=>q.prov[id].rows.map(x=>[x.scene,names[id],x.energy,x.afterE,x.peak,x.afterP])),
    [],['情景','补强前区域缺口电量','补强后区域缺口电量','补强前区域峰值','补强后区域峰值','补强前缺口小时','补强后缺口小时',
      '本省对照电量缺口','本省补强前电量缺口','本省补强后电量缺口','本省对照峰值','本省补强前峰值','本省补强后峰值',
      '措施原增量','新增费用','补强后总增量','追加标煤（万吨）','追加用气（万立方米）',...cols.map(k=>k+'调用电量'),...cols.map(k=>k+'费用'),
      '区域缺口电量上限','区域峰值上限','补强后含备用不足','核对结果'],
    ...q.reports.map(({c,m,x,a})=>[c.label,x.total,a.total,x.peak,a.peak,x.hours,a.hours,m.ref.zones[s.area].total,x.zones[s.area].total,a.localE,
      m.ref.zones[s.area].peak,x.zones[s.area].peak,a.localPeak,x.delta,a.add,a.delta,a.coalUsed,a.gasUsed,...keys.map(k=>a.q[k]),
      ...keys.map(k=>a.cost[k]),m.energyLimit,m.regionLimit,a.short,a.reasons.join('。')||'达标']),
    [],['情景','样本日','当日对照峰值','当日补强前峰值','超过对照窗口峰值小时数','超峰电量','对照耗煤（万吨）','原措施耗煤','对照日末存煤','原措施日末存煤',
      '对照耗气（万立方米）','原措施耗气','原措施约束','新增用煤（万吨）','新增用气（万立方米）'],
    ...q.reports.flatMap(({c,m,a})=>m.days.map(d=>{
      const day=a.hourly.slice((d.day-1)*24,d.day*24);
      return [c.label,w.start+d.day-1,d.refPeak,d.peak,d.hours,d.extra,d.refCoal,d.coal,d.refEnd,d.end,d.refGas,d.gas,d.flags.join('、'),
        sum(day,x=>x.coal)*w.coalUse/1e6,sum(day,x=>x.gas)*w.gasUse];
    })),
    [],['情景','样本日','小时起点','对照缺口','补强前缺口','同刻变化',...Object.values(causes),'超过对照窗口峰值','含区域目标请求量',
      '新增煤电','新增气电','新增放电','移出','回补','补强后缺口','补强前区域缺口','补强后区域缺口'],
    ...q.reports.flatMap(({c,a})=>a.hourly.map(h=>[c.label,w.start+h.day-1,h.hour,h.ref,h.before,h.diff,...Object.values(h.delta),
      h.excess,h.need,h.coal,h.gas,h.store,h.shift,h.back,h.after,h.regional,h.region])),
    [],['候选序号',...cols,'达标次数','达标','最高新增费用','最高总增量','峰值仍超对照','电量仍超对照',...cols.map(x=>x+'最多调用电量')],
    ...q.space.map((x,i)=>[i+1,...plans(x)])
  ];
  return R.encode(rows.map(row=>row.map(x=>Number.isFinite(x)?+x.toFixed(8):typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x)));
}
const api={csv,keys,kinds,causes,fields,validate,defaults,replay,attribution,context,prepare,dispatch,prices,levels,solve,values};
if(node)module.exports=api;else root.Reinforcement=api;
})(typeof window!=='undefined'?window:globalThis);
