/* 五省区逐月电量与同一时标的顶峰能力筛查。所有功率为万千瓦，电量为亿千瓦时。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const S=node?require('./research-scenarios'):root.ResearchScenarios;
const C=node?require('./peak-calibration'):root.PeakCalibration;
const exchange=()=>node?require('./interchange'):root.Interchange;
const {names,provinces,shift,year}=R;
const codes={gd:'44',gx:'45',yn:'53',gz:'52',hn:'46'};
const technologies={gas:'气电',coal:'煤电',nuclear:'核电',hydro:'水电',wind:'风电',solar:'光伏'};
const caps={gas:'gasCapWanKw',coal:'coalCapWanKw',nuclear:'nuclearCapWanKw',hydro:'hydroCapWanKw',wind:'windCapWanKw',solar:'solarCapWanKw'};
const cases={mild:['常温平水',0,0,'normal'],hot:['高温',45,0,'normal'],cold:['寒潮',0,30,'normal'],
  dry:['偏枯',0,0,'T5yr'],low:['枯水',0,0,'T10yr'],compound:['高温叠加特枯',45,0,'T20yr']};
const settings=()=>({reserve:5,battery:false,projects:[],responses:[],overrides:[]});
const sum=(a,f=x=>x)=>a.reduce((s,x)=>s+f(x),0);
const min=(a,k)=>a.reduce((b,x)=>x[k]<b[k]?x:b);
const max=(a,k)=>a.reduce((b,x)=>x[k]>b[k]?x:b);
const month=t=>typeof t==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(t);
const days=t=>new Date(Date.UTC(year(t),+t.slice(5),0)).getUTCDate();
const eps=1e-7;
const gap=v=>v< -eps?-v:0;
const label=(v,n=2)=>Number.isFinite(v)?(Math.abs(v)<.5*10**-n?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const has=(x,k)=>Object.prototype.hasOwnProperty.call(x,k);
function check(ok,m){if(!ok)throw Error(m)}
function fields(obj,keys){
  check(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>has(obj,k)),'请核对迎峰方案字段');
}
function range(v,lo,hi,what,integer=false){
  check(Number.isFinite(v)&&v>=lo&&v<=hi&&(!integer||Number.isInteger(v)),what+'应为 '+lo+' 至 '+hi+(integer?' 之间的整数':' 之间的数值'));
}
function validateResponse(x){
  fields(x,['id','from','to','power','rate','start','duration','days','mode','back','hours']);
  check(month(x.from)&&month(x.to)&&x.from<=x.to,'请核对响应起止月份');
  check(['shift','cut'].includes(x.mode),'请选择移峰或可中断负荷');
  range(x.power,0,10000,'响应容量');range(x.rate,0,100,'兑现率');range(x.days,1,31,'月内最多响应天数',true);
  range(x.start,0,23,'启动时刻',true);range(x.duration,1,8,'响应时长',true);
  range(x.back,0,23,'回补开始时刻',true);range(x.hours,1,12,'回补时长',true);
  check(x.start+x.duration<=24,'响应窗口须在当天结束');
  if(x.mode==='shift')check(x.back+x.hours<=24&&(x.start+x.duration<=x.back||x.back+x.hours<=x.start),'移峰与回补窗口应在同一天且互不重叠');
}
function validate(s){
  fields(s,['reserve','battery','projects','responses','overrides',...(has(s,'calibration')?['calibration']:[]),...(has(s,'exchange')?['exchange']:[]),...(has(s,'relief')?['relief']:[])]);
  range(s.reserve,0,25,'备用比例');
  check(typeof s.battery==='boolean','储能设置无效');
  for(const [key,n] of [['projects',60],['responses',5],['overrides',180]]){
    check(Array.isArray(s[key])&&s[key].length<=n,'迎峰设置数量超限');
    for(const x of s[key])check(x&&provinces.includes(x.id),'请选择南方五省区');
  }
  for(const x of s.projects){
    fields(x,['id','name','type','cap','start','delay']);
    check(typeof x.name==='string'&&x.name.trim()&&x.name.length<=40&&!/[\x00-\x1f<>]|^\s*[=+\-@]/.test(x.name),'请填写有效的项目名称，最多 40 个字');
    check(month(x.start)&&has(technologies,x.type),'请核对投产月份和电源类型');
    range(x.cap,.01,20000,'新增容量');range(x.delay,0,36,'投产推迟月数',true);
  }
  check(new Set(s.projects.map(x=>x.id+'/'+x.name.trim())).size===s.projects.length,'同一省区的电源项目名称不能重复');
  check(new Set(s.responses.map(x=>x.id)).size===s.responses.length,'每省区只设一组需求响应');
  for(const x of s.responses)validateResponse(x);
  for(const x of s.overrides){
    fields(x,['id','ym','peak','water','hydro','netE','netP']);
    check(month(x.ym),'请核对月度参数的适用月份');
    if(x.water!==null&&x.hydro!==null)check(x.hydro*4*days(x.ym)<=x.water*10000+eps,'水电发电量不足以每天维持所填顶峰能力四小时');
    check(['peak','water','hydro','netE','netP'].some(k=>x[k]!==null),'月度参数至少填一项');
    for(const k of ['peak','water','hydro','netE','netP'])if(x[k]!==null)range(x[k],k==='peak' ? .01 : k.startsWith('net') ? -50000 : 0,50000,'月度参数');
  }
  check(new Set(s.overrides.map(x=>x.id+x.ym)).size===s.overrides.length,'同一省区、月份的月度参数重复');
  if(has(s,'calibration'))C.validate(s);
  if(has(s,'exchange'))exchange().validate(s.exchange);
  if(has(s,'relief')){
    check(Array.isArray(s.relief)&&s.relief.length>0&&s.relief.length<=120,'广东保供措施条数无效');
    const seen=new Set();
    for(const row of s.relief){
      fields(row,['ym','coalPct','gasHours','battery','response']);
      check(month(row.ym)&&!seen.has(row.ym),'广东保供月份有误或重复');
      seen.add(row.ym);
      if(row.coalPct!==null)range(row.coalPct,0,100,'广东煤电可用率');
      if(row.gasHours!==null)range(row.gasHours,0,744,'广东气电燃料小时');
      check(typeof row.battery==='boolean','广东储能设置无效');
      if(row.response!==null){
        validateResponse(row.response);
        check(row.response.id==='gd'&&row.response.from===row.ym&&row.response.to===row.ym,'保供响应仅适用于指定月的广东');
      }
    }
  }
  return s;
}
function validateBook(items,book){
  check(Array.isArray(items)&&items.length<=book.items.length,'迎峰设置数量与方案不符');
  const used=new Set();
  for(const item of items){
    fields(item,['id','plan']);
    check(book.items.some(x=>x.id===item.id)&&!used.has(item.id),'迎峰设置的方案编号无效或重复');
    used.add(item.id);validate(item.plan);
  }
}
function preset(o,key){
  check(has(cases,key),'未知气象水情情景');
  const [,summer,winter,hydroPreset]=cases[key];
  return {...o,summer,winter,hydroPreset};
}
function sample(cut,id){
  const mid=Array.from({length:12},(_,i)=>shift(cut,i+1)).find(t=>t.endsWith('-07'));
  return {project:{id,name:'气电延期示例',type:'gas',start:shift(mid,-1),cap:100,delay:3},
    response:{id,from:shift(mid,-1),to:shift(mid,2),power:50,rate:80,start:18,duration:3,days:5,mode:'shift',back:11,hours:4}};
}
const cache=new WeakMap();
let loading;
async function load(){
  if(!loading)loading=Promise.all(['data/forecast/source-hourly.json','assets/public-data/generation.json'].map(async key=>{
    const resp=await fetch('./'+key);check(resp.ok,'无法读取 '+key);return resp.json();
  })).then(([hourly,generation])=>({hourly,generation})).catch(e=>{loading=null;throw e});
  return loading;
}
// 仅保留月内相对形状。原表时标含闰日，末月只有 30 天，不把原日期移作预测日期。
function profiles(data,id){
  if(!cache.has(data))cache.set(data,{});
  const saved=cache.get(data);
  if(saved[id])return saved[id];
  const h=data.hourly,series=h.curves[id],out={};
  check(h.first==='2024-01-01'&&h.last==='2024-12-30'&&h.scale===10000&&series,'负荷和风光曲线版本不符');
  const n=series.load.length;
  check(n===8760&&['load','onshore','solar'].every(k=>series[k].length===n&&series[k].every(v=>Number.isFinite(v)&&
    (k==='load'?v>0:v>=0&&v<=h.scale))),'负荷与风光时序缺失或超出范围');
  const ratio=Math.max(...series.load)/(sum(series.load)/n);
  let offset=0;
  for(let m=1;m<=12;m++){
    const key=String(m).padStart(2,'0'),count=Math.min(n-offset,days('2024-'+key)*24);
    const get=k=>Float64Array.from(series[k].slice(offset,offset+count),v=>v/h.scale);
    const demand=get('load'),wind=get('onshore'),solar=get('solar');
    const mean=sum(demand)/count;
    out[key]={n:count,ratio,load:demand.map(v=>v/mean-1),wind,solar,windCF:sum(wind)/count,solarCF:sum(solar)/count};
    offset+=count;
  }
  saved[id]=out;return out;
}
function waterHistory(data,id,cut){
  const g=data.generation.frequencies.monthly,values=g.metrics.hydro[codes[id]];
  const last=[g.periods.at(-1),cut].sort()[0],end=year(last)-(last.endsWith('-12')?0:1);
  const start=end-4,totals={};
  for(let m=1;m<=12;m++){
    const key=String(m).padStart(2,'0');
    let volume=0,dayCount=0;
    for(let y=start;y<=end;y++){
      const ym=y+'-'+key,i=g.periods.indexOf(ym);
      check(i>=0&&Number.isFinite(values?.[i])&&values[i]>=0,names[id]+' 缺少 '+ym+' 水电发电量');
      volume+=values[i];dayCount+=days(ym);
    }
    totals[key]=volume/dayCount;
  }
  return {start,end,totals};
}
function prepare(r,o,bench,api,data,id){
  const cut=r.common,reg=bench.regionsShortTerm.find(z=>z.id===id),base=bench.regionsMidLong.find(z=>z.id===(id==='hn'?'HI':id.toUpperCase()))?.base2025;
  check(reg&&base,'缺少 '+names[id]+' 电力平衡参数');
  const pb=reg.peakBalance,full=base.wholeSocietyPeakLoad2025WanKw,grid=base.dispatchPeakLoad2025WanKw;
  check(grid>0&&grid<=full&&base.totalDemandYiKwh>0,'负荷标定基准无效');
  const f=S.calculate(r,o,id,cut),months=S.monthly(f,o);
  const linked={id,asOf:cut,summer:o.summer,history:[],months:months.slice(0,12).map(m=>({ym:m.ym,mm:m.ym.slice(5),forecastYiKwh:m.value}))};
  const state={...Object.fromEntries(S.supplyKeys.map(k=>[k,o[k]])),linked,returnPreset:'normal',manualDeltaT:0,growthPct:(f.list[0].growth-1)*100};
  const basin=bench.extremeFits14Stations[pb.primaryBasin];
  check(o.hydroPreset==='normal'||Number.isFinite(basin?.gevDrySeasonDeficitPct?.returnLevels?.[o.hydroPreset]?.gevEstimate),'缺少流域偏枯参数');
  const old=api.computeShortTerm12mAndPeakBalance(reg,bench.extremeFits14Stations[reg.station],basin,state);
  check(!old.blocked&&old.supplyBreakdown,'原迎峰平衡缺少可用参数');
  const curve=profiles(data,id),water=waterHistory(data,id,cut);
  const factor=(full*8760/(base.totalDemandYiKwh*10000)-1)/(curve['01'].ratio-1);
  check(Number.isFinite(factor)&&factor>0,'负荷形状无法校准');
  const hydroDrop=pb.hydroCapWanKw>0?1-old.supplyBreakdown.firmHydro/(pb.hydroCapWanKw*.66):0;
  return {id,cut,pb,months,curve,water,factor,dispatch:grid/full,hydroDrop,basin:basin.stationName,old,
    importPower:old.supplyBreakdown.firmCrossProv,missing:f.missing};
}
// 仅录入基准装机以外的增量电源。按月初投产，当月完整计入。
function capacity(z,s,ym,delayed){
  const out=Object.fromEntries(Object.entries(caps).map(([k,v])=>[k,z.pb[v]]));
  for(const p of s.projects)if(p.id===z.id&&shift(p.start,delayed?p.delay:0)<=ym)out[p.type]+=p.cap;
  return out;
}
function preparePlan(s,r){
  validate(s);
  const ready=C.prepare(s,r);
  return s.exchange?{...ready,ledger:exchange().compile(s.exchange,r)}:ready;
}
function monthInput(z,s,q){
  const ym=q.ym,mm=ym.slice(5),nDays=days(ym),hours=nDays*24,ref=z.curve[mm];
  const manual=s.overrides.find(x=>x.id===z.id&&x.ym===ym);
  const avg=q.value*10000/hours,whole=ref.load.map(v=>avg*(1+v*z.factor));
  check(whole.every(v=>v>0),'校准后负荷无效，请核对月表');
  const wholePeak=Math.max(...whole);
  const {fix,applied}=C.forMonth(z,s,q,manual,wholePeak*z.dispatch);
  const ratio=fix?.peak!=null?fix.peak/wholePeak:z.dispatch;
  const grid=whole.map(v=>v*ratio);
  const water=fix?.water??z.water.totals[mm]*nDays*(1-z.hydroDrop);
  const wanted=fix?.hydro??z.old.supplyBreakdown.firmHydro;
  const hydro=Math.min(wanted,water*10000/(4*nDays));
  const h=z.pb.hydroCapWanKw;
  check(water<=h*hours/10000+eps&&wanted<=h+eps&&hydro*4*nDays<=water*10000+eps,
    names[z.id]+' '+ym+' 水电参数超过装机或每日电量可支撑的四小时顶峰上限');
  const netE=fix?.netE??z.importPower*520/10000,netP=fix?.netP??z.importPower;
  return {ym,ref,grid,wholePeak,applied,manual,hydroLimited:wanted>hydro+eps,gridPeak:Math.max(...grid),nDays,hours,water,hydro,fix,
    ...(s.ledger?exchange().apply(s.ledger.get(ym),z.id,netE,netP):{netE,netP}),demand:q.value};
}
function supply(z,m,s,o,api,late){
  const c=capacity(z,s,m.ym,late),h=m.hours,ref=m.ref,k=1+s.reserve/100;
  check(z.pb.hydroCapWanKw>0,'缺少水电装机基准');
  const hydroRatio=c.hydro/z.pb.hydroCapWanKw;
  // 手工出力仅对基准装机生效。增量机组按其独立投产进度和原可用率计算。
  const p=m.applied?.params||{},pb=z.pb;
  function thermal(type,available,fuel){
    const cap=c[type],base=pb[caps[type]];
    const share=(power,pct)=>({
      firm:power*Math.min(pct/100,(fuel??744)/4),
      limit:api.capMonthlyEnergy(m.ym,power,0,pct,fuel).limit
    });
    if(p[type]==null||!base)return share(cap,available);
    const old=share(base,p[type]*100/base),added=share(cap-base,available);
    return {firm:old.firm+added.firm,limit:old.limit+added.limit};
  }
  const co=thermal('coal',o.coalAvailablePct,o.coalFuelHours),ga=thermal('gas',92,o.gasFuelHours);
  const coal=co.limit,gas=ga.limit;
  const units={water:m.water*hydroRatio,nuclear:c.nuclear*Math.min(h*.94,690)/10000,
    wind:c.wind*h*ref.windCF/10000,solar:c.solar*h*ref.solarCF/10000,net:m.netE};
  const firm={coal:co.firm,gas:ga.firm,hydro:m.hydro*hydroRatio,nuclear:c.nuclear*.94,net:m.netP};
  if(p.nuclear!=null){
    const base=pb.nuclearCapWanKw,added=c.nuclear-base;
    firm.nuclear=p.nuclear+added*.94;
    units.nuclear=(Math.min(p.nuclear*h,base*690)+added*Math.min(h*.94,690))/10000;
  }
  const fixed=sum(Object.values(firm)),cap=new Float64Array(ref.n),margin=new Float64Array(ref.n);
  const wind=new Float64Array(ref.n),pv=new Float64Array(ref.n);
  function renewable(type,series,eveningLimit){
    const base=pb[caps[type]],extra=c[type]-base,limit=p[type];
    const output=cf=>limit==null?c[type]*cf:Math.min(limit,base*cf)+extra*cf;
    if(limit!=null)units[type]=sum(ref[type],output)/ref.n*h/10000;
    for(let i=0;i<ref.n;i++)series[i]=output(Math.min(ref[type][i],i%24>=18&&i%24<22?eveningLimit/100:1));
  }
  renewable('wind',wind,o.windPeakPct);renewable('solar',pv,o.eveningPvPct);
  for(let i=0;i<ref.n;i++){
    cap[i]=fixed+wind[i]+pv[i];margin[i]=cap[i]-m.grid[i]*k;
  }
  const non=sum(Object.values(units));
  return {c,firm,units,cap,margin,wind,pv,coal,gas,non,total:non+coal+gas};
}
// 只在申报窗口内出现含备用缺口时启动，先选最紧的样本日。回补会重新参与全天校核。
function respond(m,source,response){
  const delta=new Float64Array(m.ref.n);
  if(!response||response.from>m.ym||response.to<m.ym||!response.power||!response.rate)
    return {delta,events:0,removed:0,returned:0,cut:0};
  const {start,duration,power,rate,back,hours,mode}=response;
  const candidates=[];
  for(let d=0;d<m.ref.n;d+=24){
    const first=d+start,last=first+duration,lowest=Math.min(...source.margin.subarray(first,last));
    if(lowest< -eps)candidates.push({d,lowest,amount:Math.min(power*rate/100,Math.min(...m.grid.subarray(first,last)))});
  }
  const used=candidates.sort((a,b)=>a.lowest-b.lowest||a.d-b.d).slice(0,Math.min(response.days,m.nDays));
  for(const {d,amount} of used){
    for(let h=start;h<start+duration;h++)delta[d+h]-=amount;
    if(mode==='shift')for(let h=back;h<back+hours;h++)delta[d+h]+=amount*duration/hours;
  }
  const removed=sum(used,x=>x.amount*duration)/10000,returned=mode==='shift'?removed:0;
  return {delta,events:used.length,removed,returned,cut:removed-returned};
}
// 只用当天 10—16 时扣除备用后的富余能力充电，18—22 时按缺口比例放电。
// 不跨日转移电量，不假设月初满电，月度电量平衡只增加往返损耗。
function storage(m,margin,power){
  const battery=new Float64Array(m.ref.n);
  let charge=0,release=0;
  if(power>0)for(let d=0;d<margin.length;d+=24){
    let room=0,need=0;
    for(let j=d+10;j<d+16;j++)room+=Math.min(power,Math.max(0,margin[j]));
    for(let j=d+18;j<d+22;j++)need+=Math.min(power,gap(margin[j]));
    if(need<=eps||room<=eps)continue;
    const deliver=Math.min(power*4,need,room*.9);
    for(let j=d+10;j<d+16;j++)battery[j]=-Math.min(power,Math.max(0,margin[j]))*deliver/.9/room;
    for(let j=d+18;j<d+22;j++)battery[j]=Math.min(power,gap(margin[j]))*deliver/need;
    release+=deliver;charge+=deliver/.9;
  }
  return {battery,charge:charge/10000,release:release/10000,loss:(charge-release)/10000};
}
function evaluate(z,m,source,s,response,details){
  const k=1+s.reserve/100;
  const dr=respond(m,source,response),load=m.grid.map((v,i)=>v+dr.delta[i]);
  const plain=source.cap.map((p,i)=>p-load[i]*k);
  const store=storage(m,plain,s.battery?z.pb.bess4hCapWanKw*.8:0);
  const margin=plain.map((x,i)=>x+store.battery[i]);
  let worst=0,top=0,evening=18,deficit=0,tight=0,lack=0,rebound=0;
  for(let i=0;i<margin.length;i++){
    const hour=i%24;
    if(margin[i]<margin[worst])worst=i;
    if(hour>=18&&hour<22&&margin[i]<margin[evening])evening=i;
    if(load[i]>load[top])top=i;
    if(margin[i]< -eps)tight++;
    const short=gap(source.cap[i]+store.battery[i]-load[i]);
    if(short>eps)lack++;
    deficit=Math.max(deficit,short);
    if(dr.delta[i]>0)rebound=Math.max(rebound,gap(margin[i]));
  }
  const scale=m.nDays/(m.ref.n/24);
  const loss=store.loss*scale,demand=m.demand-dr.cut+loss;
  const thermal=Math.max(0,demand-source.non),firstGas=Math.min(source.gas,.35*thermal);
  const coal=Math.min(source.coal,thermal-firstGas);
  const gas=Math.min(source.gas,thermal-coal);
  const pending=gap(source.total-demand),excess=gap(demand-source.non);
  check(demand>0&&Math.abs(source.non+gas+coal+pending-excess-demand)<eps,'月度电量核对不一致');
  const out={source:source.total,coal,gas,non:source.non,additionalGas:Math.max(0,gas-firstGas),pending,excess,demand,
    peak:load[top],peakHour:top%24,balance:margin[worst],reserve:load[worst]*(k-1),supply:source.cap[worst]+store.battery[worst],
    atLoad:load[worst],hour:worst%24,day:1+Math.floor(worst/24),index:worst,evening:margin[evening],deficit,tight,lack,
    short:gap(margin[worst]),events:dr.events,removed:dr.removed,returned:dr.returned,cut:dr.cut,rebound,
    charge:store.charge*scale,release:store.release*scale,loss,batteryAt:store.battery[worst]};
  if(details)Object.assign(out,{load,delta:dr.delta,battery:store.battery,margin});
  return out;
}
function classification(a){
  if(a.pending>eps&&a.deficit>eps)return '电力电量均不足';
  if(a.pending>eps&&a.short>eps)return '电量与备用不足';
  if(a.pending>eps)return '电量待替代';
  if(a.deficit>eps)return '顶峰能力不足';
  if(a.short>eps)return '备用不足';
  return '满足假设要求';
}
// 广东单月措施只提高可用率或燃料小时下限，仍受指定出力、装机和煤耗小时约束。
function thermalOptions(o,relief){
  return relief?{...o,coalAvailablePct:Math.max(o.coalAvailablePct,relief.coalPct??0),
    gasFuelHours:Math.max(o.gasFuelHours,relief.gasHours??0)}:o;
}
function scenarioMonth(z,m,s,o,api,detail){
  const relief=z.id==='gd'?s.relief?.find(x=>x.ym===m.ym):null;
  if(relief){
    o=thermalOptions(o,relief);
    if(relief.battery&&!s.battery)s={...s,battery:true};
  }
  const missing=s.projects.filter(p=>p.id===z.id&&p.start<=m.ym&&shift(p.start,p.delay)>m.ym);
  const on=supply(z,m,s,o,api,false),late=missing.length?supply(z,m,s,o,api,true):on;
  const response=relief?.response??s.responses.find(x=>x.id===z.id);
  const base={...s,battery:false};
  const planned=evaluate(z,m,on,base,null,detail);
  const delayed=late===on?planned:evaluate(z,m,late,base,null,detail);
  const after=response||s.battery?evaluate(z,m,late,s,response,detail):delayed;
  const j=delayed.index;
  const row={...(relief?{relief}:{}),ym:m.ym,whole:m.wholePeak,grid:m.gridPeak,demand:m.demand,unit:late.units,firm:late.firm,
    ...(m.exchange?{exchange:m.exchange}:{}),hydroLimited:m.hydroLimited,netE:m.netE,netP:m.netP,coalLimit:late.coal,gasLimit:late.gas,windAt:late.wind[after.index],solarAt:late.pv[after.index],
    planned,delayed,after,status:classification(after),applied:m.applied,override:!!m.manual,missing:missing.map(p=>p.name),
    delayedCap:sum(missing,p=>p.cap),lostPower:on.cap[j]-late.cap[j],lostEnergy:on.total-late.total,
    newPending:delayed.pending-planned.pending,help:delayed.short-after.short,delayImpact:planned.balance-delayed.balance};
  if(detail){
    const start=after.index-after.hour;
    row.hours=Array.from({length:24},(_,h)=>{
      const i=start+h;
      return {h,grid:m.grid[i],change:after.delta[i],load:after.load[i],on:on.cap[i],supply:late.cap[i],
        wind:late.wind[i],solar:late.pv[i],battery:after.battery[i],planned:planned.margin[i],delayed:delayed.margin[i],margin:after.margin[i]};
    });
  }
  return row;
}
function summarise(rows){
  const out={};
  for(const stage of ['planned','delayed','after']){
    const list=rows.map(x=>x[stage]);
    const worst=min(list,'balance'),peak=max(list,'peak'),index=list.indexOf(worst);
    out[stage]={worst:rows[index].ym,hour:worst.hour,balance:worst.balance,peak:peak.peak,peakMonth:rows[list.indexOf(peak)].ym,
      deficit:max(list,'deficit').deficit,pending:sum(list,x=>x.pending),tight:list.filter(x=>x.short>eps).length,
      short:worst.short,gaps:list.filter(x=>x.pending>eps).length,shortHours:sum(list,x=>x.tight),loss:sum(list,x=>x.loss)};
  }
  return out;
}

function run(r,o,bench,api,data,s=settings(),only='',detail=''){
  s=preparePlan(s,r);
  check(!only||provinces.includes(only),'只支持南方五省区');
  const cut=r.common,areas=[];
  for(const id of only?[only]:provinces){
    const z=prepare(r,o,bench,api,data,id),rows=z.months.map(q=>
      scenarioMonth(z,monthInput(z,s,q),s,o,api,id===detail||detail==='region'));
    areas.push({id,rows,summary:summarise(rows),cut,water:z.water,basin:z.basin,drop:z.hydroDrop,missing:z.missing,
      capacity:z.pb,dispatch:z.dispatch,climate:z.old.inflowDeficitPct});
  }
  const start=areas[0].rows[0].ym,end=areas[0].rows.at(-1).ym;
  return {cut,start,end,areas};
}
// 同一目标月同一参考时刻相加，只比较同步负荷，不把各省独立的交换电力假设相加。
function together(r,o,bench,api,data,s){
  s=preparePlan(s,r);
  const curves=[];
  for(const id of provinces){
    const z=prepare(r,o,bench,api,data,id);
    const rows=z.months.map(q=>{
      const m=monthInput(z,s,q);
      const {after}=scenarioMonth(z,m,s,o,api,true);
      return {ym:q.ym,load:after.load,peak:after.peak};
    });
    curves.push(rows);
  }
  return curves[0].map(({ym,load},j)=>{
    const series=curves.map(area=>area[j]);
    check(series.every(a=>a.ym===ym&&a.load.length===load.length),'省区时标不一致');
    let peak=-Infinity,index=0;
    for(let i=0;i<load.length;i++){
      const p=sum(series,a=>a.load[i]);
      if(p>peak){index=i;peak=p}
    }
    return {ym,peak,hour:index%24,parts:series.map(a=>a.load[index]),sumPeak:sum(series,a=>a.peak)};
  });
}
function detailAt(row){
  const amount=row.after.batteryAt;
  return {...row.firm,wind:row.windAt,solar:row.solarAt,battery:amount};
}
function results(report){
  const out={};
  for(const a of report.areas)for(const row of a.rows){
    const prefix=names[a.id]+' '+row.ym+' 压力测试 ';
    if(row.relief){
      for(const [key,v] of Object.entries({煤电上限:row.coalLimit,气电上限:row.gasLimit,煤电计入:row.after.coal,
        气电计入:row.after.gas,储能放电:row.after.release,响应次数:row.after.events}))out[prefix+'广东保供 '+key]=v;
    }
    if(row.exchange){
      out[prefix+'送受电 净受入电量']=row.netE;
      out[prefix+'送受电 净受入电力']=row.netP;
    }
    if(row.applied){
      const detail={统调峰值:row.grid,净受入电量:row.netE,净受入电力:row.netP,水电量:row.unit.water,水电顶峰:row.firm.hydro,
        煤电能力:row.firm.coal,气电能力:row.firm.gas,核电能力:row.firm.nuclear,风电量:row.unit.wind,光伏电量:row.unit.solar,
        煤电上限:row.coalLimit,气电上限:row.gasLimit,同月系数:row.applied.anchor?.multiplier??1};
      for(const [k,v] of Object.entries(detail)){
        check(Number.isFinite(v),'校准结果不完整');out[prefix+'校准 '+k]=v;
      }
    }
    for(const [k,v] of Object.entries({最大负荷:row.whole,延期影响:row.lostPower,减少可供电量:row.lostEnergy,按期余量:row.planned.balance,
      延期余量:row.delayed.balance,按期待替代:row.planned.pending,延期待替代:row.delayed.pending,
      措施后最大负荷:row.after.peak,措施后余量:row.after.balance,顶峰不足:row.after.deficit,待替代:row.after.pending,
      备用需求:row.after.reserve,最紧小时:row.after.hour,样本日序:row.after.day,响应移出:row.after.removed,回补:row.after.returned,储能损耗:row.after.loss})){
      check(Number.isFinite(v),'压力测试存在无效结果');out[prefix+k]=v;
    }
  }
  return out;
}
const columns=['省区','年月','统调最大负荷（万千瓦）','水电发电量（亿千瓦时）','水电顶峰能力（万千瓦）','净受入电量（亿千瓦时）','净受入电力（万千瓦）'];
const fixes=['peak','water','hydro','netE','netP'];
const overrideRow=x=>[names[x.id],x.ym,...fixes.map(k=>x[k])];
function template(report,s){
  const lines=[columns];
  for(const a of report.areas)for(const r of a.rows){
    const known=s.overrides.find(x=>x.id===a.id&&x.ym===r.ym);
    lines.push(overrideRow(known||{id:a.id,ym:r.ym}));
  }
  return R.encode(lines);
}
function decode(text,report){
  const [header,...rows]=R.parseCSV(R.encode([R.columns])+text.replace(/^\uFEFF/,''));
  check(header?.length===columns.length&&header.every((v,i)=>v===columns[i]),'请保留迎峰月度参数模板表头');
  const items=[];
  for(const [i,r] of rows.entries()){
    const title='第 '+(i+2)+' 行';
    check(r.length===columns.length,title+'列数不符');
    if(!r.slice(2).some(Boolean))continue;
    const id=provinces.find(k=>names[k]===r[0]),ym=r[1];
    check(id&&month(ym)&&ym>=report.start&&ym<=report.end,title+'省区或月份不在当前预测范围内');
    const entry={id,ym};
    fixes.forEach((k,j)=>{
      const raw=r[j+2];
      check(!raw||/^-?\d+(\.\d+)?$/.test(raw),title+'请使用十进制数字');
      entry[k]=raw===''?null:Number(raw);
    });
    items.push(entry);
  }
  check(items.length,'请至少填写一个月度参数');
  validate({...settings(),overrides:items});
  return items;
}
function replaceRows(s,rows){
  const ids=new Set(rows.map(x=>x.id+x.ym));
  return validate({...s,overrides:s.overrides.filter(x=>!ids.has(x.id+x.ym)).concat(rows)});
}
function casesFor(r,o,bench,api,data,s,id){
  return Object.entries(cases).map(([key,[title]])=>{
    const opt=preset(o,key),a=run(r,opt,bench,api,data,s,id).areas[0];
    return {key,title,summer:opt.summer,winter:opt.winter,drop:a.drop,...a.summary.after};
  });
}
function csv(report,s,o,title,edition,comparison,region){
  const rows=[['五省区迎峰风险推演','规划研究假设，不作为调度实绩'],['方案',title,'资料版本',edition,'共同截止月',report.cut,'预测期',report.start,report.end],
    ['电量单位','亿千瓦时','功率单位','万千瓦','时刻','CEpower 原样本时标，区间左闭右开'],
    ['月度预测',S.methods[o.method],'夏季制冷度日增量',o.summer,'冬季采暖度日增量',o.winter,'水情',S.water[o.hydroPreset],'备用比例（%）',s.reserve,'储能',s.battery?'计入':'关闭'],
    ['平台参数',JSON.stringify(o)],['边界说明','跨省计划的净额已含送受差，不再另加年度线损。缺省交换电力取夏季假设，月电量按 520 小时折算。正数受入、负数送出。'],
    ['时序','CEpower 2025 情景样本，非目标年逐时实况。水电按资料期前五个完整年度同月日均值折算。'],
    [],['省区','年月','全社会最大负荷估计','响应前统调峰值','措施后统调峰值','原预测电量','情景电量','水电','核电','风电','光伏','净受入','煤电上限','气电上限','煤电计入','气电计入','其中气电补充','待替代电量','待消纳电量','按期最小余量','延期最小余量','措施后最小余量','不含备用的最大功率不足','最紧样本日序','最紧时刻','最紧时刻可用能力','负荷','所需备用','含备用不足样本小时','顶峰不足样本小时','晚峰最小余量','延期容量','延期少计顶峰能力','延期减少可供电量','按期待替代','延期待替代','延期增加待替代','响应天数','移出或中断电量','回补电量','回补时段最大缺额','储能充电量','储能放电量','储能损耗','参数来源','受四小时水电电量约束','提示']];
  for(const a of report.areas)for(const z of a.rows){
    const v=z.after;
    rows.push([names[a.id],z.ym,z.whole,z.grid,v.peak,z.demand,v.demand,z.unit.water,z.unit.nuclear,z.unit.wind,z.unit.solar,z.unit.net,z.coalLimit,z.gasLimit,
      v.coal,v.gas,v.additionalGas,v.pending,v.excess,z.planned.balance,z.delayed.balance,v.balance,v.deficit,v.day,v.hour,v.supply,v.atLoad,v.reserve,v.tight,v.lack,v.evening,
      z.delayedCap,z.lostPower,z.lostEnergy,z.planned.pending,z.delayed.pending,z.newPending,v.events,v.removed,v.returned,v.rebound,v.charge,v.release,v.loss,z.exchange?'跨省'+exchange().modes[z.exchange.mode]+'计划':z.applied?(z.override?'校准及单月调整':'校准记录'):z.override?'有单月调整':'模型假设',z.hydroLimited?'是':'否',z.status]);
  }
  rows.push([],['增量电源','项目','类型','容量','原计划月','推迟月数','调整投产月']);
  for(const x of s.projects)rows.push([names[x.id],x.name,technologies[x.type],x.cap,x.start,x.delay,shift(x.start,x.delay)]);
  rows.push([],['需求侧措施','起月','止月','类型','容量','兑现率（%）','开始时刻','时长','每月天数上限','回补开始时刻','回补时长']);
  for(const x of s.responses)rows.push([names[x.id],x.from,x.to,x.mode==='shift'?'移峰':'中断',x.power,x.rate,x.start,x.duration,x.days,x.mode==='shift'?x.back:null,x.mode==='shift'?x.hours:null]);
  rows.push([],columns,...s.overrides.map(overrideRow),[],['省区','流域参考点','水电样本起年','水电样本止年','水电折减（%）','统调与全社会峰值比','提示']);
  for(const a of report.areas)rows.push([names[a.id],a.basin,a.water.start,a.water.end,100*a.drop,a.dispatch,a.missing.join('。')]);
  if(s.calibration){
    rows.push([],['校准资料原表','历史系统峰值仅作统调口径的代理试算。来源日期晚于版本及超期月度输入不计入。'],C.columns,...s.calibration.map(C.line),
      [],['省区','年月','本月校准项（含按计划投产）','历史峰值月份','历史峰值','历史电量','历史模型峰值','同月系数','校准前统调峰值','实际采用的统调峰值','净受入电力','净受入电量','煤电可用','气电可用','核电可用','水电顶峰','最紧时风电','最紧时光伏']);
    for(const a of report.areas)for(const q of a.rows){
      const v=q.applied,t=v?.anchor;
      rows.push([names[a.id],q.ym,v?v.keys.map(k=>C.defs[k][0]).join('、'):'无',t?.ym,t?.observed,t?.energy,t?.model,t?.multiplier,
        v?.original??q.whole*a.dispatch,q.grid,q.netP,q.netE,q.firm.coal,q.firm.gas,q.firm.nuclear,q.firm.hydro,q.windAt,q.solarAt]);
    }
  }
  if(s.exchange)exchange().append(rows,s,report);
  if(s.relief){
    rows.push([],['广东单月保供措施','煤电可用率下限（%）','气电燃料小时下限','增用储能','当月响应设置','煤电量上限','气电量上限','储能放电','储能损耗']);
    for(const v of s.relief){
      const q=report.areas.find(a=>a.id==='gd')?.rows.find(x=>x.ym===v.ym);
      rows.push([v.ym,v.coalPct,v.gasHours,v.battery?'是':'否',v.response?JSON.stringify(v.response):'沿用原设置',
        q?.coalLimit,q?.gasLimit,q?.after.release,q?.after.loss]);
    }
  }
  if(report.reference){
    const ref=report.reference;
    rows.push([],['对照方案',ref.title],['对照参数',JSON.stringify(ref.params)],['对照推演设置',JSON.stringify(ref.assumptions)],
      ['省区','年月','当前统调峰值','对照统调峰值','当前余量','对照余量','余量变化','当前待替代','对照待替代','待替代变化']);
    for(const [i,a] of report.areas.entries())for(const [j,z] of a.rows.entries()){
      const t=ref.areas[i].rows[j],v=z.after,u=t.after;
      check(z.ym===t.ym&&a.id===ref.areas[i].id,'对照方案地区或月份不匹配');
      rows.push([names[a.id],z.ym,v.peak,u.peak,v.balance,u.balance,v.balance-u.balance,v.pending,u.pending,v.pending-u.pending]);
    }
  }
  rows.push([],['气象水情比较','省区','最紧月份','时刻','含备用最小余量','最大功率不足','待替代电量','含备用不足月数']);
  for(const x of comparison)rows.push([x.title,names[region],x.worst,x.hour,x.balance,x.deficit,x.pending,x.tight]);
  rows.push([],['五省区同步负荷','样本时刻','合计',...provinces.map(k=>names[k])]);
  for(const x of report.combined||[])rows.push([x.ym,x.hour,x.peak,...x.parts]);
  rows.push([],['省区','月份','最紧样本日序','时刻','原负荷','响应与回补','措施后负荷','按期可用出力','延期可用出力','风电','光伏','储能净放电','按期余量','延期余量','措施后余量']);
  for(const a of report.areas)for(const x of a.rows)for(const q of x.hours||[])rows.push([names[a.id],x.ym,x.after.day,q.h,q.grid,q.change,q.load,q.on,q.supply,q.wind,q.solar,q.battery,q.planned,q.delayed,q.margin]);
  return R.encode(rows.map(row=>row.map(x=>typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x)));
}
const api={thermalOptions,template,decode,replaceRows,casesFor,csv,columns,overrideRow,codes,technologies,cases,caps,settings,validate,validateBook,sample,preset,load,run,together,detailAt,results,classification,days,label};
if(node)module.exports=api;else root.PeakRisk=api;
})(globalThis);
