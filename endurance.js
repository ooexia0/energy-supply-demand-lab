/* 只在选中月份的连续样本日复核统调平衡。不重用上一轮已调节的负荷、储能或响应。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const K=node?require('./peak-risk'):root.PeakRisk;
const X=node?require('./interchange'):root.Interchange;
const {provinces,names}=R,eps=1e-7;
const check=(ok,m)=>{if(!ok)throw Error(m)};
const pos=n=>n>eps?n:0;
const sum=(xs,fn=x=>x)=>xs.reduce((n,x)=>n+fn(x),0);
const max=(xs,k)=>xs.reduce((a,b)=>b[k]>a[k]?b:a);
const eq=(x,y)=>Math.abs(x-y)<1e-5;
const hour=h=>String(h).padStart(2,'0')+':00';
const position=x=>x?'第 '+x.day+' 天 '+hour(x.hour):'期内未出现';
const areas=fn=>Object.fromEntries(provinces.map(id=>[id,fn(id)]));
const issues={coal:'存煤约束',gas:'日气量约束',flow:'小时供气受限',battery:'储能电量不足',rest:'响应恢复期',quota:'响应次数用尽',fade:'连续响应衰减'};
const modes={plan:'沿用方案',on:'五省区均计入',off:'全部停用'};
function defaults(ym){
  return {ym,days:7,start:0,stressFrom:2,stressDays:4,coalDays:2,coalPct:25,gasPct:60,flowPct:80,
    coalUse:300,gasUse:.19,soc:75,efficiency:90,storage:'plan',consecutive:2,rest:1,retention:90,
    areas:areas(()=>({stock:null,arrival:null,gas:null,flow:null,prior:0})),source:'研究假设 · 待核实库存与供气记录'};
}
const exact=(o,sample)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===Object.keys(sample).length&&Object.keys(sample).every(k=>Object.hasOwn(o,k));
function validate(p){
  const spec=defaults('');
  check(exact(p,spec)&&exact(p.areas,spec.areas),'请核对连续保供设置字段');
  check(typeof p.ym==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(p.ym),'请核对连续保供月份');
  const limit=Math.min(K.days(p.ym),p.ym.endsWith('-12')?30:31);
  function range(n,lo,hi,label,integer=false){
    check(Number.isFinite(n)&&n>=lo&&n<=hi&&(!integer||Number.isInteger(n)),label+'应为 '+lo+' 至 '+hi+(integer?' 的整数':''));
  }
  range(p.days,1,limit,'连续天数',true);
  range(p.start,0,limit-p.days+1,'起始样本日',true);
  range(p.stressFrom,1,p.days,'减供起始日',true);
  range(p.stressDays,0,p.days-p.stressFrom+1,'减供天数',true);
  range(p.coalDays,0,365,'期初存煤折算天数');
  for(const k of ['coalPct','gasPct','flowPct','soc','retention'])range(p[k],0,100,'比例');
  range(p.efficiency,1,100,'储能往返效率');range(p.coalUse,1,1000,'发电标煤耗');range(p.gasUse,.01,1,'发电气耗');
  range(p.consecutive,1,31,'连续响应上限',true);range(p.rest,0,31,'恢复天数',true);
  check(typeof p.storage==='string'&&Object.hasOwn(modes,p.storage),'请核对储能范围');
  check(typeof p.source==='string'&&p.source&&p.source.trim()===p.source&&p.source.length<=240&&!/[\x00-\x1f<>]|^[=+\-@]/.test(p.source),'请填写有效来源或研究假设，限 240 字');
  for(const id of provinces){
    const a=p.areas[id];check(exact(a,spec.areas[id]),names[id]+'资源参数字段不全');
    for(const k of ['stock','arrival','gas','flow'])if(a[k]!==null)range(a[k],0,1e7,names[id]+'燃料条件');
    range(a.prior,0,31,names[id]+'此前已响应天数',true);
  }
  return p;
}
// 把有限日能量优先分配给缺口较大的时段，不超过每小时功率和剩余需求。
function shave(needs,cap,budget){
  const upper=needs.map(x=>Math.min(cap,pos(x)));
  if(!cap||budget<=eps)return needs.map(()=>0);
  if(sum(upper)<=budget)return upper;
  let lo=0,hi=Math.max(...needs);
  for(let i=0;i<48;i++){
    const h=(lo+hi)/2;
    if(sum(needs,x=>Math.min(cap,Math.max(0,x-h)))>budget)lo=h;else hi=h;
  }
  return needs.map(x=>Math.min(cap,pos(x-hi)));
}
const idxPeak=h=>h>=18&&h<22;
// 交换功率用于四小时晚峰，日均电量用于约束全日。逐笔在两端同步分配。
function exchanges(ledger,rows,n){
  const out=areas(()=>Array(24).fill(0)),warnings=[];
  function add(id,e,p){
    const off=(e-4*p)/20;
    out[id]=out[id].map((v,h)=>v+(idxPeak(h)?p:off));
  }
  for(const id of provinces){
    const q=rows[id];
    if(q.exchange?.mode==='full')continue;
    const e=(q.exchange?.baseE??q.netE)*1e4/n,peak=q.exchange?.baseP??q.netP;
    add(id,e,peak);
  }
  if(ledger?.active)for(const x of ledger.rows){
    const e=x.energy*1e4/n,d=X.delivery(x),received=d.e*1e4/n;
    let peak=Math.min(x.power,e/4),got=Math.min(d.p,received/4,peak);
    if(x.limit!=null&&e-4*peak>20*x.limit+eps){peak=e/24;got=received/24}
    if(received-4*got>e-4*peak+eps)got=peak*(1-x.lossE/100);
    if(!eq(peak,x.power)||!eq(got,d.p))warnings.push(X.route(x)+' 按日电量与通道上限调整分时形状');
    if(x.from!=='out')add(x.from,-e,-peak);
    if(x.to!=='out')add(x.to,received,got);
  }
  for(const id of provinces)check(eq(sum(out[id]),rows[id].netE*1e4/n),names[id]+'交换电量未配平');
  if(!ledger?.active||ledger.mode!=='full')warnings.push('当月未采用全量送受电表，五地按原净额分别核算，不能据此认定区域交换已配平。');
  return {out,warnings};
}
function chooseStart(rows,count,days){
  const scores=Array.from({length:count},(_,i)=>sum(provinces,id=>{
    const margin=rows[id].delayed.margin;
    let v=0;for(let h=0;h<24;h++)v+=pos(-margin[i*24+h]);
    return v;
  }));
  let best=0,value=-1;
  for(let i=0;i+days<=count;i++){
    const total=sum(scores.slice(i,i+days));if(total>value+eps){best=i;value=total}
  }
  return best+1;
}
function prepare(report,s,p,r){
  validate(p);
  const n=K.days(p.ym),rows={},capacities={};
  for(const id of provinces){
    const a=report.areas.find(x=>x.id===id),q=a?.rows.find(x=>x.ym===p.ym);
    check(q?.delayed?.load&&q.delayed.margin,'请选择五省区共同预测期内的月份');
    rows[id]=q;capacities[id]=a.capacity;
  }
  const count=Math.min(n,rows.gd.delayed.load.length/24);
  const start=p.start||chooseStart(rows,count,p.days);
  check(start+p.days-1<=count,'所选窗口超出本月连续样本，请调整起日或天数');
  const ledger=X.compile(s.exchange,r).get(p.ym),ex=exchanges(ledger,rows,n);
  const zones=areas(id=>{
    const q=rows[id],v=q.delayed,a=p.areas[id],f=q.firm;
    check(v.load.length===rows.gd.delayed.load.length,'五省区样本长度不一致');
    const battery=p.storage==='on'||(p.storage==='plan'&&(s.battery||q.relief?.battery));
    const power=battery?capacities[id].bess4hCapWanKw*.8:0;
    const dr=q.relief?.response||s.responses.find(x=>x.id===id&&x.from<=p.ym&&x.to>=p.ym);
    const coalE=q.coalLimit*1e4/n,gasE=q.gasLimit*1e4/n,coalDay=coalE*p.coalUse/1e6;
    const days=Array.from({length:p.days},(_,j)=>{
      const index=(start+j-1)*24,load=Array.from(v.load.slice(index,index+24));
      const other=load.map((val,h)=>{
        // 从未调用储能、响应的出力中还原当时的风光。水核和送受电按日能量另行分配。
        const windSun=pos(v.margin[index+h]+val*(1+s.reserve/100)-f.coal-f.gas-f.hydro-f.nuclear-f.net);
        return windSun+Math.min(f.nuclear,q.unit.nuclear*1e4/n/24)+ex.out[id][h];
      });
      const hydro=shave(load.map((l,h)=>l-other[h]),f.hydro,q.unit.water*1e4/n);
      return {load,fixed:other.map((x,h)=>x+hydro[h]),hydro:sum(hydro)};
    });
    return {id,days,coalP:f.coal,gasP:f.gas,coalE,gasE,stock:a.stock??coalDay*p.coalDays,arrival:a.arrival??coalDay,
      gas:a.gas??gasE*p.gasUse,flow:a.flow??f.gas*p.gasUse,power,batteryE:power*4,dr:dr||null,
      prior:a.prior,reserve:s.reserve/100,net:ex.out[id],water:q.unit.water*1e4/n};
  });
  if(count<n)ex.warnings.push('当月只有 '+count+' 个完整样本日，不以重复日补齐。');
  return {start,count,zones,warnings:ex.warnings,example:!!ledger?.rows.some(x=>x.source.startsWith('教学假设'))};
}
// 按日先煤后气填补剩余需求。按一小时检验备用，未调用的备用不作实际燃料消耗。
function thermal(load,fixed,z,b){
  const need=load.map((v,h)=>pos(v-fixed[h]));
  const coal=shave(need,z.coalP,b.coalE),left=need.map((x,h)=>pos(x-coal[h]));
  const gas=shave(left,b.gasP,b.gasE);
  const coalLeft=pos(b.coalE-sum(coal)),gasLeft=pos(b.gasE-sum(gas));
  const extra=(h,c,g)=>Math.min(pos(z.coalP-coal[h]),c)+Math.min(pos(b.gasP-gas[h]),g);
  const raw=load.map((v,h)=>fixed[h]+coal[h]+gas[h]-v);
  return {coal,gas,coalLeft,gasLeft,extra,raw,
    margin:raw.map((w,h)=>w+extra(h,coalLeft,gasLeft)-load[h]*z.reserve),
    coalNeed:Math.min(z.coalE,sum(need,v=>Math.min(z.coalP,v))),
    gasNeed:Math.min(z.gasE,sum(left,v=>Math.min(b.gasP,v))),
    flowLimited:b.gasP<z.gasP-eps&&b.gasE>eps&&left.some((v,h)=>v>b.gasP+eps&&eq(gas[h],b.gasP))};
}
function callResponse(load,margin,dr,state,p){
  const out={load:load.slice(),removed:0,returned:0,amount:0,reason:'',streak:0,
    wait:Math.max(0,state.wait-1),used:state.used,trigger:false};
  if(!dr||!dr.power||!dr.rate)return out;
  const {start,duration,mode,power,rate,back,hours}=dr;
  if(!margin.slice(start,start+duration).some(v=>v< -eps))return out;
  out.trigger=true;
  if(state.used>=dr.days){out.reason='quota';return out}
  if(state.wait>0){out.reason='rest';return out}
  const actual=power*rate/100*(p.retention/100)**state.streak;
  const value=Math.min(actual,...load.slice(start,start+duration));
  if(actual<power*rate/100-eps)out.reason='fade';
  if(value<=eps)return out;
  out.amount=value;out.streak=state.streak+1;out.used++;
  if(out.streak>=p.consecutive)out.wait=p.rest;
  for(let h=start;h<start+duration;h++)out.load[h]-=value;
  out.removed=value*duration;
  if(mode==='shift'){
    for(let h=back;h<back+hours;h++)out.load[h]+=out.removed/hours;
    out.returned=out.removed;
  }
  return out;
}
function oneDay(z,sample,state,p,day,stress,controls){
  const {load,fixed}=sample,factor=stress?p.coalPct/100:1;
  const arrival=z.arrival*factor,available=state.stock+arrival;
  const gasIn=z.gas*(stress?p.gasPct/100:1),flow=z.flow*(stress?p.flowPct/100:1);
  const b={coalE:Math.min(z.coalE,available*1e6/p.coalUse),gasE:Math.min(z.gasE,gasIn/p.gasUse),gasP:Math.min(z.gasP,flow/p.gasUse)};
  const first=thermal(load,fixed,z,b);
  const dr=callResponse(load,first.margin,controls?z.dr:null,state,p);
  const t=dr.amount?thermal(dr.load,fixed,z,b):first;
  const flags=[];
  if(t.coalNeed>b.coalE+eps)flags.push('coal');
  if(t.gasNeed>b.gasE+eps)flags.push('gas');
  if(t.flowLimited)flags.push('flow');
  if(dr.reason)flags.push(dr.reason);
  const power=controls?z.power:0,eta=p.efficiency/100;
  let soc=state.soc,c=t.coalLeft,g=t.gasLeft;
  const hourly=load.map((n,h)=>({day,hour:h,load:n,adjusted:dr.load[h],reserve:dr.load[h]*z.reserve,
    fixed:fixed[h],coal:t.coal[h],gas:t.gas[h],charge:0,release:0,soc:state.soc}));
  // 仅在日间余量可用时充电。先用非火电剩余，新增煤气发电同步扣燃料，不挪用当天已预留的负荷用量。
  const peakReserve=Math.max(...hourly.map(x=>x.reserve));
  for(const x of hourly.slice(10,16)){
    const cRoom=Math.min(pos(z.coalP-x.coal),pos(c-peakReserve));
    const gRoom=Math.min(pos(b.gasP-x.gas),pos(g-peakReserve));
    const room=pos(t.raw[x.hour]+cRoom+gRoom-x.reserve);
    x.charge=Math.min(power,room,pos(z.batteryE-soc)/eta);
    const extra=pos(x.charge-pos(t.raw[x.hour])),co=Math.min(cRoom,extra),ga=pos(extra-co);
    x.coal+=co;x.gas+=ga;c=pos(c-co);g=pos(g-ga);
    soc+=x.charge*eta;
  }
  const needs=t.raw.map((v,h)=>idxPeak(h)?pos(-v):0);
  const release=shave(needs,power,soc);
  if(sum(needs,v=>Math.min(power,v))>soc+eps)flags.push('battery');
  const held=pos(soc-sum(release));
  soc=state.soc;
  for(const x of hourly){
    x.release=release[x.hour];
    soc+=eta*x.charge-x.release;x.soc=pos(soc);
    const raw=x.fixed+x.coal+x.gas+x.release-x.adjusted-x.charge;
    x.missing=pos(-raw);
    const reserveP=Math.min(pos(z.coalP-x.coal),c)+Math.min(pos(b.gasP-x.gas),g)+
      (idxPeak(x.hour)?Math.min(pos(power-x.release),held):0);
    x.margin=raw+reserveP-x.reserve;x.short=pos(-x.margin);
    x.spill=pos(raw);
    check(x.soc<=z.batteryE+eps&&soc>=-eps&&x.coal<=z.coalP+eps&&x.gas<=b.gasP+eps&&
      !(x.charge>eps&&x.release>eps)&&x.short+eps>=x.missing,'储能、小时出力或备用校验不通过');
  }
  const coal=sum(hourly,x=>x.coal),gas=sum(hourly,x=>x.gas);
  const used=coal*p.coalUse/1e6,gasUsed=gas*p.gasUse,end=pos(available-used);
  const charge=sum(hourly,x=>x.charge),discharge=sum(release);
  check(used<=available+eps&&gasUsed<=gasIn+eps&&coal<=b.coalE+eps&&gas<=b.gasE+eps,'燃料消耗超过当日可用量');
  check(eq(sum(load)-dr.removed+dr.returned,sum(dr.load))&&eq(state.soc+charge*eta-discharge,soc),'移峰或储能电量不平');
  const next={stock:end,soc:pos(soc),streak:dr.streak,wait:dr.wait,used:dr.used};
  return {day,stress,hourly,flags,arrival,stock:state.stock,used,end,gasIn,gasUsed,flow,coal,gas,
    initial:state.soc,soc:next.soc,charge,discharge,loss:charge*(1-eta),dr,hydro:sample.hydro,next};
}
function totals(hourly){
  const largest=max(hourly,'missing'),first=hourly.find(x=>x.missing>eps),reserve=hourly.find(x=>x.short>eps);
  return {peak:largest.missing,peakAt:largest.missing?{day:largest.day,hour:largest.hour}:null,
    total:sum(hourly,x=>x.missing)/1e4,short:max(hourly,'short').short,
    tight:hourly.filter(x=>x.short>eps).length,hours:hourly.filter(x=>x.missing>eps).length,
    first:first?{day:first.day,hour:first.hour}:null,firstReserve:reserve?{day:reserve.day,hour:reserve.hour}:null};
}
function sequence(z,p,curtail=true,controls=true){
  let state={stock:z.stock,soc:controls?z.batteryE*p.soc/100:0,streak:0,wait:0,used:z.prior};
  const days=z.days.map((sample,i)=>{
    const n=i+1,stress=curtail&&n>=p.stressFrom&&n<p.stressFrom+p.stressDays;
    const d=oneDay(z,sample,state,p,n,stress,controls);
    state=d.next;
    return {...d,...totals(d.hourly)};
  });
  return summary(days);
}
function summary(days){
  const hourly=days.flatMap(d=>d.hourly);
  const firstFlags=Object.fromEntries(Object.keys(issues).map(k=>[k,days.find(d=>d.flags.includes(k))?.day??null]));
  return {days,...totals(hourly),firstFlags};
}
// 每一小时先汇总分省不足，再找最大值。不用富余省份抵消其他省份的不足。
function combine(zones,p){
  return summary(Array.from({length:p.days},(_,i)=>{
    const list=provinces.map(id=>zones[id].days[i]);
    const hourly=Array.from({length:24},(_,h)=>({day:i+1,hour:h,
      missing:sum(list,d=>d.hourly[h].missing),short:sum(list,d=>d.hourly[h].short)}));
    return {day:i+1,stress:list[0].stress,flags:[...new Set(list.flatMap(d=>d.flags))],hourly,...totals(hourly)};
  }));
}
function assess(active,normal,bare,p){
  let firstAdded=null,lastImpact=0;
  const days=active.days.map((d,i)=>{
    const ref=normal.days[i],unassisted=bare.days[i];
    const impact=d.hourly.find((x,h)=>x.missing>ref.hourly[h].missing+eps);
    if(impact){
      if(!firstAdded)firstAdded={day:d.day,hour:impact.hour};
      lastImpact=d.day;
    }
    return {...d,normal:ref.total,delta:d.total-ref.total,relief:unassisted.total-d.total,added:!!impact};
  });
  const after=p.stressFrom+p.stressDays;
  const recovered=firstAdded&&after<=p.days&&lastImpact<p.days?Math.max(after,lastImpact+1):null;
  return {...active,days,firstAdded,recovered,
    continuous:active.first?(active.first.day-1)*24+active.first.hour:p.days*24,
    normalTotal:normal.total,normalPeak:normal.peak,normalHours:normal.hours,bareTotal:bare.total,barePeak:bare.peak,bareHours:bare.hours,
    delta:active.total-normal.total,relief:bare.total-active.total};
}
// 以常态补给组的逐日耗用为参照。煤可跨日存放，气量和流量同时核对，不把小时流量另加到日气量。
function replenishment(v,normal,z,p){
  let consumed=0,arrived=0,required=0,paid=0;
  for(const [i,d] of v.days.entries()){
    const ref=normal.days[i];
    consumed+=ref.used;arrived+=d.arrival;
    required=Math.max(required,consumed-arrived);
    const due=pos(required-z.stock);
    d.moreCoal=pos(due-paid);paid=due;
    d.moreGas=pos(ref.gasUsed-d.gasIn);
    d.moreFlow=pos(max(ref.hourly,'gas').gas*p.gasUse-d.flow);
    d.refCoal=ref.used;d.refGas=ref.gasUsed;
  }
  v.requiredStock=required;v.moreCoal=paid;v.moreGas=sum(v.days,d=>d.moreGas);
  v.moreFlow=max(v.days,'moreFlow').moreFlow;
  v.coalBy=v.days.find(d=>d.moreCoal)?.day??null;
  v.gasBy=v.days.find(d=>d.moreGas||d.moreFlow)?.day??null;
}
function run(report,s,p,r){
  const stage=prepare(report,s,p,r);
  const trial=(cut,use)=>{const a=areas(id=>sequence(stage.zones[id],p,cut,use));return {...a,sum:combine(a,p)}};
  const active=trial(true,true),normal=trial(false,true),bare=trial(true,false);
  const results=Object.fromEntries([...provinces,'sum'].map(id=>[id,assess(active[id],normal[id],bare[id],p)]));
  for(const id of provinces)replenishment(results[id],normal[id],stage.zones[id],p);
  return {...stage,p,results,cut:report.cut,edition:r.edition,reserve:s.reserve};
}
const issuesText=d=>d.flags.map(k=>issues[k]).join('、')||'—';
function recovery(a,p){
  if(!a.firstAdded)return '未见新增缺口';
  if(p.stressFrom+p.stressDays>p.days)return '未覆盖恢复期';
  return a.recovered?'第 '+a.recovered+' 天起':'期内未恢复';
}
// 方案间保持相同的样本起点、实物补给和期初库存。各自的装机和燃料利用小时仍约束出力。
function reference(t,report,s,r){
  const params={...t.p,start:t.start,areas:areas(id=>{
    const {stock,arrival,gas,flow,prior}=t.zones[id];
    return {stock,arrival,gas,flow,prior};
  })};
  return run(report,s,params,r);
}
// 统一窗口和实物条件，只保留各组合汇总，避免在页面缓存多份逐时明细。
function plans(t,env,list){
  const {r,o,api,bench,data}=env;
  return list.map(item=>{
    if(item.disabled)return {label:item.label,disabled:item.disabled};
    const report=K.run(r,o,bench,api,data,item.plan,'','region');
    const trial=reference(t,report,item.plan,r),q=trial.results.sum;
    return {label:item.label,total:q.total,peak:q.peak,short:q.short,hours:q.hours,added:q.firstAdded,delta:q.delta,
      peakAt:q.peakAt,continuous:q.continuous,coal:trial.results.gd.firstFlags.coal,gdPeak:trial.results.gd.peak};
  });
}
const columns=['方案','窗口缺口电量','最大负荷缺口','最大含备用不足','累计缺口小时','首次新增缺口','最大缺口时刻','广东存煤首次受限','广东最大缺口'];
const line=x=>x.disabled?[x.label,x.disabled]:[x.label,x.total,x.peak,x.short,x.hours,position(x.added),position(x.peakAt),x.coal??'—',x.gdPeak];
function values(t){
  const out={};
  for(const [id,z] of Object.entries(t.results)){
    const k='连续保供 '+(names[id]||'五省区')+' ';
    for(const field of ['continuous','total','short','peak','hours','tight','normalTotal','bareTotal','delta','relief'])
      out[k+({continuous:'连续满足小时',total:'缺口电量',short:'含备用不足',peak:'最大缺口',hours:'缺口小时',tight:'不足小时',
        normalTotal:'常态补给缺口',bareTotal:'无储能响应缺口',delta:'补给影响',relief:'储能响应减缺口'})[field]]=z[field];
    out[k+'首次新增小时序']=z.firstAdded?(z.firstAdded.day-1)*24+z.firstAdded.hour+1:0;
    for(const [key,d] of Object.entries(z.firstFlags))out[k+issues[key]+'首日序']=d||0;
    if(id!=='sum'){
      const end=z.days.at(-1);
      out[k+'末日存煤']=end.end;out[k+'期末储能']=end.soc;
      out[k+'补充标煤']=z.moreCoal;out[k+'补充气量']=z.moreGas;out[k+'增供气流量']=z.moreFlow;
      out[k+'耗气量']=sum(z.days,d=>d.gasUsed);out[k+'响应调用天数']=sum(z.days,d=>d.dr.amount?1:0);
    }
  }
  return out;
}
function csv(t,label,comparison=null,alternatives=[]){
  const {p,results:a,zones}=t;
  const out=[['连续多日保供能力评估',label,t.example?'教学假设，非实绩':'条件试算，非实际调度'],
    ['目标月',p.ym,'起始样本日',t.start,'连续天数',p.days,'共同截止月',t.cut,'资料版本',t.edition,'备用比例（%）',t.reserve],
    ['来源及假设',p.source],['样本选取',p.start?'指定起始日':'自动选择累计含备用不足最高的连续窗口','未填库存时按满额日煤量折算天数',p.coalDays],
    ['供煤供气减供起日',p.stressFrom,'减供天数',p.stressDays,'到煤保留（%）',p.coalPct,'日供气保留（%）',p.gasPct,'小时流量保留（%）',p.flowPct],
    ['煤耗（克标煤/千瓦时）',p.coalUse,'气耗（立方米/千瓦时）',p.gasUse,'储能',modes[p.storage],'期初荷电（%）',p.soc,'往返效率（%）',p.efficiency],
    ['连续响应天数上限',p.consecutive,'强制恢复天数',p.rest,'连续调用保留率（%）',p.retention],
    ['口径','电力为万千瓦，缺口电量为亿千瓦时，储能与响应电量为万千瓦时，煤为万吨标煤，气为万立方米。时刻采用参考样本日。'],
    ['对照','常态补给与减供使用相同天气与方案。无储能响应使用相同减供条件。缺口含外送责任，不含备用。新增指同一小时较常态补给扩大。'],
    ...t.warnings.map(x=>['提示',x]),[],['省区','期初可用存煤','常态日到煤','常态日供气','小时供气上限','煤电可用','气电可用','日煤电上限（亿千瓦时）','日气电上限（亿千瓦时）','储能功率','可放容量（万千瓦时）','此前已响应天数','响应参数']];
  for(const id of provinces){
    const z=zones[id];
    out.push([names[id],z.stock,z.arrival,z.gas,z.flow,z.coalP,z.gasP,z.coalE/1e4,z.gasE/1e4,z.power,z.batteryE,z.prior,z.dr?JSON.stringify(z.dr):'未启用']);
  }
  out.push([],['地区','连续满足负荷小时','首次负荷缺口','首次含备用不足','首次新增缺口','减供影响消退','最大负荷缺口','最紧时刻','最大含备用不足','缺口小时','含备用不足小时','常态补给缺口电量','减供后缺口电量','净增加电量','无储能响应缺口电量','储能响应净缓解电量',...Object.values(issues).map(x=>x+'首日序')]);
  for(const id of ['sum',...provinces]){
    const v=a[id];out.push([names[id]||'五省区',v.continuous,position(v.first),position(v.firstReserve),position(v.firstAdded),recovery(v,p),v.peak,v.peakAt?position(v.peakAt):'',v.short,
      v.hours,v.tight,v.normalTotal,v.total,v.delta,v.bareTotal,v.relief,...Object.values(v.firstFlags)]);
  }
  if(comparison){
    out.push([],['同窗口方案比较',comparison.label,'起始样本、各省期初存煤、供煤供气实物条件相同'],
      ['地区','对照缺口电量','所选缺口电量','净缓解电量','对照最大缺口','所选最大缺口','对照缺口小时','所选缺口小时']);
    for(const id of ['sum',...provinces]){
      const b=comparison.t.results[id],v=a[id];
      out.push([names[id]||'五省区',b.total,v.total,b.total-v.total,b.peak,v.peak,b.hours,v.hours]);
    }
  }
  if(alternatives.length)out.push([],['同窗口多方案复算','按所选方案的期初存煤、日到煤、日供气和小时流量统一起点。'],columns,...alternatives.map(line));
  out.push([],['参照常态耗用的补给需求','按常态组逐日耗用测算，不等于消除缺口。流量增量不得重复计入日气量。'],
    ['省区','维持常态用煤所需期初存煤','首次需补煤日序','累计补煤','首次需补气或提流量日序','累计补气','最大流量增量（万立方米/小时）']);
  for(const id of provinces){
    const v=a[id];out.push([names[id],v.requiredStock,v.coalBy,v.moreCoal,v.gasBy,v.moreGas,v.moreFlow]);
  }
  out.push([],['地区','试算日','样本日','补给','最大缺口','含备用不足','缺口小时','缺口电量','常态缺口电量','补给影响','储能响应净缓解','受限情况','期初存煤','到煤','耗煤','期末存煤','日供气','耗气','供气流量上限','期初可放','充电','放电','损耗','期末可放','调用功率','移出或中断','回补','待恢复天数','累计调用天数含期前','常态耗煤','常态耗气','本日需补煤','本日需补气','本日需提流量']);
  for(const id of ['sum',...provinces])for(const d of a[id].days){
    out.push([names[id]||'五省区',d.day,t.start+d.day-1,d.stress?'减供':'常态',d.peak,d.short,d.hours,d.total,d.normal,d.delta,d.relief,issuesText(d),
      d.stock,d.arrival,d.used,d.end,d.gasIn,d.gasUsed,d.flow,d.initial,d.charge,d.discharge,d.loss,d.soc,d.dr?.amount,d.dr?.removed,d.dr?.returned,d.dr?.wait,d.dr?.used,d.refCoal,d.refGas,d.moreCoal,d.moreGas,d.moreFlow]);
  }
  out.push([],['省区','试算日','样本日','时刻','统调负荷','响应后负荷','备用','非煤气出力及净受入','其中净受入','煤电','气电','充电','放电','期末可放（万千瓦时）','余量（含备用）','负荷缺口','含备用不足','剩余出力']);
  for(const id of provinces)for(const d of a[id].days)for(const x of d.hourly){
    out.push([names[id],d.day,t.start+d.day-1,hour(x.hour),x.load,x.adjusted,x.reserve,x.fixed,zones[id].net[x.hour],x.coal,x.gas,x.charge,x.release,x.soc,x.margin,x.missing,x.short,x.spill]);
  }
  return R.encode(out.map(row=>row.map(v=>Number.isFinite(v)?+v.toFixed(7):typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v)));
}
function validateBook(list,plans){
  check(Array.isArray(list)&&list.length>0&&list.length<=(plans?.length||0),'连续保供需要对应的迎峰研究方案');
  const seen=new Set();
  for(const v of list){
    check(exact(v,{id:0,params:{}})&&plans.some(x=>x.id===v.id)&&!seen.has(v.id),'连续保供方案缺失或重复');
    validate(v.params);seen.add(v.id);
  }
}
const api={plans,columns,line,reference,validateBook,defaults,validate,run,prepare,values,csv,position,recovery,replenishment,issues,issuesText,modes,shave,sequence,assess,combine};
if(node)module.exports=api;else root.Endurance=api;
})(globalThis);
