/* 供需实绩回测。历史回放按起报期截断，正式核对仅读取当时留存的月表。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const A=node?require('./adaptive-forecast'):root.AdaptiveForecast;
const F=node?require('./rolling-forecast'):root.RollingForecast;
const I=node?require('./indicator-register'):root.IndicatorRegister;
const K=node?require('./peak-risk'):root.PeakRisk;
const C=node?require('./peak-calibration'):root.PeakCalibration;
const J=()=>node?require('./forecast-log'):root.ForecastLog;
const P=()=>node?require('./study-package'):root.LabStudyPackage;
const {provinces,names,shift,pair}=R;
const model='south-balance-1';
const methods={blend:'滚动组合',trend:'近六期趋势',normal:'气温修正',base:'上年同期'};
const machines=['unitCap','peakCap'];
const codes=['gridPeak','localP','hydroP','netP','hydroE','netE','inflow'];
const specs=Object.fromEntries(I.definitions.map(x=>[x.code,x]));
const num=Number.isFinite;
const diff=(a,b)=>num(a)&&num(b)?a-b:null;
const neg=x=>num(x)?-x:null;
const sum=(xs,read=x=>x)=>xs.length&&xs.every(x=>num(read(x)))?xs.reduce((s,x)=>s+read(x),0):null;
const equal=(a,b)=>num(a)&&num(b)&&Math.abs(a-b)<1e-6;
const date=s=>typeof s==='string'&&/^20\d\d-\d\d-\d\d$/.test(s)&&num(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const first=t=>t.endsWith('-01');
const range=(a,b)=>{const list=[];for(let t=a;t<=b;t=shift(t,1))list.push(t);return list};
function check(ok,why){if(!ok)throw Error(why)}
function exact(x,keys){
  check(x&&typeof x==='object'&&!Array.isArray(x)&&keys.length===Object.keys(x).length&&keys.every(k=>Object.hasOwn(x,k)),'供需留档字段不完整');
}
function projects(frame,id){
  const list=frame.plan.projects.concat((frame.plan.calibration||[]).filter(x=>C.project(x)&&x.date<=frame.asOf)
    .map(x=>({id:x.id,name:x.name,type:x.key.slice(4),cap:x.value,start:x.ym,delay:x.delay})));
  return list.filter(x=>x.id===id);
}
// 以各自月最大统调负荷出现的时刻核对，不能把最小余量时刻的供给移至最大负荷时刻。
async function freeze(r,o,plan,bench,api,data,manifest={}){
  const asOf=C.cutoff(r);
  const through=[r.source.monthly.sourceUpdated,...[...(plan.calibration||[]),...(plan.exchange||[])].filter(x=>x.date<=asOf).map(x=>x.date)].sort().at(-1);
  const frame={model,asOf,through,plan:JSON.parse(JSON.stringify(plan)),areas:{}};
  for(const id of provinces){
    const a=K.run(r,o,bench,api,data,plan,id,id).areas[0],units=projects(frame,id);
    frame.areas[id]=a.rows.map(q=>{
      const v=q.after,j=v.load.indexOf(v.peak),p=q.applied?.params;
      check(j>=0&&num(v.margin[j]),'缺少月最高负荷时刻的电力平衡数据');
      const localP=v.margin[j]+v.peak*(1+plan.reserve/100)-q.netP;
      // 与迎峰模型同口径，求新增机组在预测月峰时每万千瓦装机计入的可用功率。
      const factor={},power=K.thermalOptions(o,q.relief);
      const at=24*(Date.UTC(2024,+q.ym.slice(5)-1,1)-Date.UTC(2024,0,1))/86400000+j;
      const evening=j%24>=18&&j%24<22;
      const hydroAdded=units.filter(x=>x.type==='hydro'&&shift(x.start,x.delay)<=q.ym).reduce((n,x)=>n+x.cap,0);
      const scale=data.hourly.scale;
      for(const {type} of units)if(!Object.hasOwn(factor,type)){
        if(type==='coal')factor.coal=Math.min(power.coalAvailablePct/100,(power.coalFuelHours??744)/4);
        if(type==='gas')factor.gas=Math.min(.92,power.gasFuelHours/4);
        if(type==='nuclear')factor.nuclear=.94;
        if(type==='hydro')factor.hydro=q.firm.hydro/(a.capacity.hydroCapWanKw+hydroAdded);
        if(type==='wind')factor.wind=Math.min(data.hourly.curves[id].onshore[at]/scale,evening?o.windPeakPct/100:1);
        if(type==='solar')factor.solar=Math.min(data.hourly.curves[id].solar[at]/scale,evening?o.eveningPvPct/100:1);
      }
      let slope=null;
      if(p?.inflow!=null){
        const base=a.capacity.hydroCapWanKw;
        const added=hydroAdded;
        slope=a.water.totals[q.ym.slice(5)]*K.days(q.ym)*(1+added/base)*p.sensitivity/100;
      }
      return {ym:q.ym,demand:q.demand,hydroE:q.unit.water,netE:q.netE,gridPeak:v.peak,hour:j%24,
        localP,factor,hydroP:q.firm.hydro,netP:q.netP,margin:v.margin[j],inflow:p?.inflow??null,slope};
    });
  }
  frame.digest=await P().digest({bench,hourly:data.hourly,hydro:data.generation.frequencies.monthly.metrics.hydro,
    periods:data.generation.frequencies.monthly.periods,code:['peak-risk.js','peak-calibration.js','supply-review.js',...(plan.exchange?['interchange.js']:[])].map(k=>manifest[k]||k)});
  return frame;
}
function validate(b){
  const f=b.supply;
  exact(f,['model','asOf','through','digest','plan','areas']);
  check(f.model===model&&typeof f.digest==='string'&&/^[a-f0-9]{64}$/.test(f.digest),'供需模型或摘要无效');
  check(date(f.asOf)&&date(f.through)&&f.through<=b.through,'供需资料日期无效');
  if(b.type==='formal')check(f.asOf<=J().day(b.created),'供需版本晚于留档日期');
  K.validate(f.plan);exact(f.areas,provinces);
  const group=b.regions.sum,dates=range(shift(group.cut,1),(R.year(group.cut)+1)+'-12');
  for(const [idx,id] of provinces.entries()){
    const list=f.areas[id],types=[...new Set(projects(f,id).map(p=>p.type))];
    check(Array.isArray(list)&&list.length===dates.length,'供需月表长度有误');
    for(const [i,q] of list.entries()){
      exact(q,['ym','demand','gridPeak','hydroE','netE','netP','hydroP','localP','hour','margin','inflow','slope','factor']);
      exact(q.factor,types);
      check(types.every(k=>num(q.factor[k])&&q.factor[k]>=0&&q.factor[k]<=1+1e-9),'机组峰时出力系数错误');
      check(q.ym===dates[i]&&Number.isInteger(q.hour)&&q.hour>=0&&q.hour<24,'供需月份或小时有误');
      check(['demand','gridPeak','hydroE','netE','netP','hydroP','localP','margin'].every(k=>num(q[k])&&Math.abs(q[k])<1e9)&&
        q.demand>0&&q.gridPeak>0&&q.hydroP>=0&&q.hydroE>=0,'供需留档数值有误');
      check(q.inflow===null?q.slope===null:num(q.inflow)&&q.inflow>=-100&&q.inflow<=300&&num(q.slope)&&q.slope>=0,'来水折算参数不完整');
      check(equal(q.margin,q.localP+q.netP-q.gridPeak*(1+f.plan.reserve/100)),'最高负荷时刻余量不一致');
      if(!first(q.ym)){
        const same=group.rows.find(x=>x.ym===q.ym);
        check(equal(q.demand+(pair(q.ym)?list[i-1].demand:0),same?.by[idx]),'供需月表与共同期用电量留档不一致');
      }
    }
  }
  for(const x of [...(f.plan.calibration||[]),...(f.plan.exchange||[])])if(x.date<=f.asOf)check(x.date<=f.through,'校准或送受电资料日期与留档不一致');
}
function metrics(items){
  const list=items.filter(num);
  if(!list.length)return {n:0,mae:null,bias:null,high:0,low:0};
  return {n:list.length,mae:sum(list,Math.abs)/list.length,bias:sum(list)/list.length,
    high:list.filter(x=>x>1e-6).length,low:list.filter(x=>x< -1e-6).length};
}
function measure(forecast,actual){
  const pairs=forecast.map((x,i)=>[x,actual[i]]).filter(a=>a.every(num));
  const m=metrics(pairs.map(([a,b])=>a-b)),scale=sum(pairs,x=>Math.abs(x[1]));
  return {...m,wape:scale>0?100*m.mae*m.n/scale:null};
}
function hydroAt(g,id,t){
  const f=g.frequencies.monthly;
  return f.metrics.hydro[K.codes[id]]?.[f.periods.indexOf(t)]??null;
}
function block(t){return pair(t)?[shift(t,-1),t]:[t]}
function priorHydro(g,id,origin,t){
  const end=R.year(origin)-(origin.endsWith('-12')?0:1);
  return sum(block(t),month=>{
    const dates=Array.from({length:5},(_,j)=>(end-j)+month.slice(4));
    const total=sum(dates,d=>hydroAt(g,id,d));
    return total===null?null:total/sum(dates,K.days)*K.days(month);
  });
}
// 按完整统计期回放。共同期和目标期固定，缺值不能用零或邻省补齐。
function replay(r,g,lead=1){
  check(Number.isInteger(lead)&&lead>=1&&lead<=22,'提前期须为 1 至 22 个统计期');
  check(g.unit==='亿千瓦时','请核对水电量单位');
  const rows=[];
  for(const id of provinces){
    for(const q of A.trace(r,id,r.common)){
      if(q.lead!==lead||q.ym>r.common)continue;
      const hydro=priorHydro(g,id,q.origin,q.ym),observed=sum(block(q.ym),ym=>hydroAt(g,id,ym));
      const methodsAt=Object.fromEntries(Object.keys(methods).map(k=>[k,q[k]]));
      rows.push({id,ym:q.ym,origin:q.origin,lead,actual:q.actual,hydro,observed,...methodsAt});
    }
  }
  return rows;
}
function selectReplay(raw,method='blend',mode='single',window=0){
  check(Object.hasOwn(methods,method)&&['single','pair'].includes(mode),'回测口径无效');
  const waterMethod=raw[0]?.waterMethod;
  const pool=raw.filter(x=>pair(x.ym)===(mode==='pair'));
  const dates=[...new Set(pool.map(x=>x.ym))].sort().slice(-window);
  const by=[],regional=[];
  for(const ym of dates){
    const slice=pool.filter(x=>x.ym===ym);
    check(slice.length===5&&new Set(slice.map(x=>x.id)).size===5&&slice.every(x=>x.origin===slice[0].origin),'回测起报期不一致');
    const record=x=>{
      const de=diff(x[method],x.actual),he=diff(x.hydro,x.observed);
      return {...x,forecast:x[method],de,he,error:diff(de,he)};
    };
    by.push(...slice.map(record));
    const cols=['actual','hydro','observed',...(waterMethod?['hydroBase']:[]),...Object.keys(methods)];
    regional.push(record({id:'sum',ym,origin:slice[0].origin,lead:slice[0].lead,...Object.fromEntries(cols.map(k=>[k,sum(slice,x=>x[k])]))}));
  }
  function stats(id){
    const list=id==='sum'?regional:by.filter(x=>x.id===id);
    const common=list.filter(x=>num(x.error));
    const metric=(k,m)=>measure(common.map(x=>x[k]),common.map(x=>x[m]));
    return {id,list,common,demand:metric('forecast','actual'),water:metric('hydro','observed'),net:metrics(common.map(x=>x.error)),
      ...(waterMethod?{waterBase:metric('hydroBase','observed'),netBase:metrics(common.map(q=>q.de-q.hydroBase+q.observed))}:{}),
      dominant:common.filter(x=>Math.abs(x.de)>Math.abs(x.he)).length,
      methods:Object.keys(methods).map(k=>({k,...metric(k,'actual'),balance:metrics(common.map(x=>x[k]-x.actual-x.he)),
        offset:common.filter(x=>(x[k]-x.actual)*x.he>0).length}))};
  }
  return {method,mode,window,dates,waterMethod,rows:by,areas:['sum',...provinces].map(stats)};
}
function template(entry,which='sum',target=''){
  const frame=entry.body.supply;
  check(frame,'该版没有供需月表，请选择新留档');
  const out=[I.columns];
  for(const id of provinces){
    if(which!=='sum'&&which!==id)continue;
    for(const q of frame.areas[id]){
      if(target&&q.ym!==target&&!(pair(target)&&q.ym===shift(target,-1)))continue;
      for(const code of codes)out.push([code,specs[code].name,names[id],q.ym,'',specs[code].unit,'','']);
      for(const p of projects(frame,id))for(const k of machines)out.push([k,specs[k].name+'·'+p.name.trim(),names[id],q.ym,'','万千瓦','','']);
    }
  }
  return R.encode(out);
}
function canUse(x,edition,today){
  return x.published<=today&&edition!=='base'&&(edition==='latest'||x.published<=edition);
}
function reference(rows,edition,basis,today){
  const found=new Map();
  for(const x of rows){
    if(!canUse(x,edition,today))continue;
    const old=found.get(x.key);
    if(!old||(basis==='first'?x.published<old.published:x.published>old.published))found.set(x.key,x);
  }
  return (id,ym,k,name='')=>found.get('ref/'+k+'/'+id+'/'+ym+(name?'/'+name:''))||null;
}
function preflight(entries,observations,items){
  const set=new Set(),units=new Set();
  for(const {body:b} of entries)if(b.supply)for(const id of provinces){
    for(const q of b.supply.areas[id])set.add(id+q.ym);
    for(const p of projects(b.supply,id))units.add(id+'/'+p.name.trim());
  }
  for(const x of items){
    check(codes.includes(x.code)||machines.includes(x.code),'本页只接收供需实绩，请使用专用模板');
    check(set.has(x.id+x.ym),'请核对留档的省区和月份，未找到 '+names[x.id]+' '+x.ym);
    if(machines.includes(x.code))check(units.has(x.id+'/'+x.plant),'未找到同省同名机组，请保留模板中的项目名');
  }
  const combined=observations.concat(items);
  for(const basis of ['first','latest']){
    const ref=reference(combined,'latest',basis,I.today());
    for(const x of items){
      const hydro=ref(x.id,x.ym,'hydroP'),local=ref(x.id,x.ym,'localP');
      if(x.plant){
        const cap=ref(x.id,x.ym,'unitCap',x.plant),peak=ref(x.id,x.ym,'peakCap',x.plant);
        check(!cap||!peak||peak.value<=cap.value,x.plant+' 峰前投产容量不得大于月末投产容量');
      }
      check(!hydro||!local||hydro.value<=local.value,names[x.id]+' '+x.ym+' 水电可用能力超过本地可用能力合计');
    }
  }
}
// 对同一目标月，先取各起报期第一份事前正式留档，再取资料截止期最近者。按月与合并统计期分别判定。
function winners(entries,today){
  const pick=new Map();
  for(const e of entries){
    const b=e.body;
    if(!b.supply||b.type!=='formal'||J().day(b.created)>today)continue;
    for(const q of b.supply.areas.gd)for(const energy of [false,true]){
      const t=q.ym;
      if(energy&&first(t))continue;
      const start=energy&&pair(t)?shift(t,-1):t;
      if(J().day(b.created)>=start+'-01')continue;
      const k=(energy?'e':'p')+t,prev=pick.get(k),cut=b.regions.sum.cut;
      if(!prev||cut>prev.cut||cut===prev.cut&&(b.created<prev.created||b.created===prev.created&&e.id<prev.id)){
        pick.set(k,{id:e.id,created:b.created,cut});
      }
    }
  }
  return pick;
}
function state(b,start,selected,end=start){
  if(b.type==='trial')return '研究试算';
  const day=J().day(b.created);
  if(day<start+'-01')return selected?'事前预测':'其他事前版本';
  return day.slice(0,7)<=end?'当期估计':'事后补算';
}
function snapshot(q,obs,rate){
  const forecast=q.margin,actual=obs.gridPeak&&obs.localP&&obs.netP?
    obs.localP.value+obs.netP.value-obs.gridPeak.value*(1+rate/100):null;
  const grid=diff(q.gridPeak,obs.gridPeak?.value),hydro=diff(q.hydroP,obs.hydroP?.value);
  const local=diff(q.localP,obs.localP?.value),net=diff(q.netP,obs.netP?.value);
  const load=num(grid)?-grid*(1+rate/100):null;
  const other=diff(local,hydro),error=diff(forecast,actual);
  if(num(error))check(equal(load+local+net,error),'峰时电力余量分解不平');
  return {forecast,actual,error,load,grid,hydro,local,other,net};
}
function energyAt(qs,obs,consumption){
  const consumptionError=diff(sum(qs,x=>x.demand),consumption?.value);
  const water=sum(qs,x=>x.hydroE),hydroActual=sum(obs,x=>x.hydroE?.value);
  const flow=sum(qs,x=>x.netE),exchangeActual=sum(obs,x=>x.netE?.value);
  const forecast=sum(qs,x=>x.demand-x.hydroE-x.netE);
  const actual=diff(diff(consumption?.value,hydroActual),exchangeActual);
  const hydro=diff(hydroActual,water),net=diff(exchangeActual,flow);
  // 用留档当时的弹性与水电基数，只估算来水偏差对应的水电量部分。
  const inflow=sum(qs.map((x,i)=>num(x.slope)&&obs[i].inflow?x.slope*(obs[i].inflow.value-x.inflow):null));
  const error=diff(forecast,actual);
  if(num(error))check(equal(consumptionError+hydro+net,error),'月度电量分解不平');
  return {demand:sum(qs,x=>x.demand),consumption,consumptionError,water,hydroActual,flow,exchangeActual,
    forecast,actual,error,hydro,net,inflow,remaining:diff(hydro,inflow)};
}
function ledger(entries,r,events,observations,basis='latest',today=I.today()){
  check(['latest','first'].includes(basis),'实绩口径无效');
  const selected=winners(entries,today),ref=reference(observations,r.edition,basis,today),usage=J().actuals(r,events.filter(x=>x.published<=today));
  const output=[];
  for(const e of entries){
    const b=e.body,f=b.supply;
    if(!f)continue;
    for(const id of provinces){
      const units=projects(f,id),list=f.areas[id];
      const values=list.map(q=>Object.fromEntries(codes.map(k=>[k,ref(id,q.ym,k)])));
      for(const [i,x] of list.entries()){
        const t=x.ym,obs=values[i],closed=shift(t,1)+'-01'<=today;
        const chosen=selected.get('p'+t)?.id===e.id,energyChosen=selected.get('e'+t)?.id===e.id;
        const power=snapshot(x,obs,f.plan.reserve);
        const bad=!!(obs.hydroP&&obs.localP&&obs.hydroP.value>obs.localP.value);
        if(bad){power.hydro=null;power.other=null}
        let energy=null;
        if(!first(t)){
          const start=pair(t)?i-1:i,observed=usage(id,t)[basis];
          const valid=observed&&closed&&(!observed.published||observed.published<=today);
          energy=energyAt(list.slice(start,i+1),values.slice(start,i+1),valid?observed:null);
        }
        const plants=units.map(unit=>{
          const expected=shift(unit.start,unit.delay),value=t>=expected?unit.cap:0;
          const reading=ref(id,t,'unitCap',unit.name.trim()),atPeak=ref(id,t,'peakCap',unit.name.trim());
          const error=diff(value,reading?.value),factor=x.factor[unit.type];
          const invalid=!!(reading&&atPeak&&atPeak.value>reading.value);
          const impact=!invalid&&atPeak?(value-atPeak.value)*factor:null;
          return {...unit,expected,value,reading,atPeak,error,factor,impact,invalid};
        });
        power.project=sum(plants,v=>v.impact);
        power.rest=diff(power.local,power.project);
        output.push({entry:e.id,created:b.created,scheme:b.scheme,cut:b.regions.sum.cut,ym:t,id,x,obs,rate:f.plan.reserve,energy,power,plants,bad,
          eligible:chosen&&closed,energyEligible:energyChosen&&closed,state:state(b,t,chosen),
          energyState:first(t)?'合并至 2 月':state(b,pair(t)?shift(t,-1):t,energyChosen,t)});
      }
    }
  }
  return output;
}
function scores(rows,id){
  const list=rows.filter(x=>x.id===id);
  const monthly=list.filter(x=>x.eligible);
  const periods=list.filter(x=>x.energyEligible&&x.energy);
  const demand=measure(periods.map(x=>x.energy.demand),periods.map(x=>x.energy.consumption?.value));
  const peak=measure(monthly.map(x=>x.x.gridPeak),monthly.map(x=>x.obs.gridPeak?.value));
  return {id,demand,peak,margin:metrics(monthly.map(x=>x.power.error)),
    energy:metrics(periods.filter(x=>!pair(x.ym)).map(x=>x.energy.error)),
    pair:metrics(periods.filter(x=>pair(x.ym)).map(x=>x.energy.error))};
}
function encode(lines){
  return R.encode(lines.map(list=>list.map(x=>typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x)));
}
function replayCSV(result){
  const water=result.waterMethod?(node?require('./hydro-forecast'):root.HydroForecast).methods[result.waterMethod]:null;
  const out=[['五省区历史回测','历史数据回放，未计入正式预测成绩'],
    ['用电数据','本地月度归档及选定资料','水电数据','Ember 中国分省发电量','统计期',result.mode==='single'?'可比单月':'1—2 月合计'],
    ['相互抵消期数','用电、水电同时高估或同时低估时，两项对扣除后电量的影响相反。风险判断还需要峰值、可用出力和送受电等资料。'],['用电方法',methods[result.method],water?'水电方法':'水电基准',water||'起报期前五个完整年度同月日均值','单位','亿千瓦时'],
    ['偏差','预测减实绩','比较范围','全社会用电量减水电发电量，含需跨省受入及其他电源满足的部分'],
    [],['范围','资料截至','提前统计期','目标期','预测用电','实际用电',water?'所选水电预测':'水电基准','水电实绩','用电影响','水电影响','扣除水电后的偏差']];
  for(const a of result.areas)for(const q of a.list)out.push([J().names[a.id],q.origin,q.lead,F.label(q.ym),q.forecast,q.actual,q.hydro,q.observed,q.de,neg(q.he),q.error]);
  out.push([],['同样本比较','用电方法','期数','用电加权绝对误差率（%）','水电加权绝对误差率（%）','扣除水电后平均绝对误差','两项偏差相互抵消期数','用电量平均偏差','水电量平均偏差','用电影响绝对值较大期数（仅所选方法）']);
  for(const a of result.areas)for(const m of a.methods)out.push([J().names[a.id],methods[m.k],m.n,m.wape,a.water.wape,m.balance.mae,m.offset,m.bias,a.water.bias,m.k===result.method?a.dominant:null]);
  if(water){
    out.push([],['对比五年同月基准','同样本期数','基准水电误差率（%）','所选水电误差率（%）','按基准扣除后平均绝对误差','按所选方法扣除后平均绝对误差']);
    for(const a of result.areas)out.push([J().names[a.id],a.net.n,a.waterBase.wape,a.water.wape,a.netBase.mae,a.net.mae]);
    out.push([],['省区','起报','目标期','五年同月水电量','水电预测','实绩','实际采用方法','发电季节']);
    for(const q of result.rows)out.push([J().names[q.id],q.origin,F.label(q.ym),q.hydroBase,q.hydro,q.observed,q.waterUsed,q.waterSeason]);
  }
  return encode(out);
}
function ledgerCSV(rows,entry,basis,edition){
  const sel=rows.filter(x=>x.entry===entry.id),b=entry.body;
  check(b.supply&&sel.length,'请选择包含供需月表的留档');
  const prefix=x=>[names[x.id],x.ym];
  const out=[['五省区供需实绩核对','偏差为预测减实绩','电量单位','亿千瓦时','电力单位','万千瓦'],
    ['留档编号',entry.id,'方案',b.scheme,'北京时间',J().time(b.created),'共同起报期',b.regions.sum.cut,'供需底表与程序',b.supply.digest],
    ['实绩口径',basis==='first'?'首次记录':'所选资料版本','资料版本',edition,'备用比例（%）',b.supply.plan.reserve],
    ['比较方法','两侧各取本月统调负荷最高时点，按相同备用率复核，储能计入本地能力。空白项为资料尚未齐备或不适用。'],
    [],['省区','月份','留档性质','留档峰值','实绩峰值','峰值偏差','参考样本小时','留档本地可用能力','实绩本地可用能力','留档水电能力','实绩水电能力','留档净受入电力','实绩净受入电力','留档余量','实绩折算余量','余量偏差','负荷及备用影响','本地能力影响','其中水电','其中其他','净受入影响','余量纳入评价','提示']];
  for(const q of sel){
    const {x,obs,power:p}=q;
    out.push([...prefix(q),q.state,x.gridPeak,obs.gridPeak?.value,p.grid,x.hour,x.localP,obs.localP?.value,x.hydroP,obs.hydroP?.value,
      x.netP,obs.netP?.value,p.forecast,p.actual,p.error,p.load,p.local,p.hydro,p.other,p.net,q.eligible&&num(p.error)?'是':'否',q.bad?'水电超过本地能力，暂不拆分':'']);
  }
  out.push([],['供需电量核对','统计期','留档性质','预测用电','实际用电','预测水电','实际水电','预测净受入','实际净受入','预测扣除后电量','实际扣除后电量','偏差','用电影响','水电影响','其中来水折算','其中水电其余差额','净受入影响','纳入评价','用电资料日期','用电来源']);
  for(const q of sel)if(q.energy){
    const z=q.energy;
    out.push([names[q.id],F.label(q.ym),q.energyState,z.demand,z.consumption?.value,z.water,z.hydroActual,z.flow,z.exchangeActual,z.forecast,z.actual,
      z.error,z.consumptionError,z.hydro,z.inflow,z.remaining,z.net,q.energyEligible&&num(z.error)?'是':'否',z.consumption?.published,z.consumption?.origin]);
  }
  out.push([],['机组核对','月份','机组','类型','原计划月','调整投产月','留档应投','月末实投','月末应投减实投','月末资料日期','月末来源','峰前实投','峰时出力系数','进度影响（万千瓦）','峰前资料日期','峰前来源','提示']);
  for(const q of sel)for(const p of q.plants)out.push([...prefix(q),p.name,K.technologies[p.type],p.start,p.expected,p.value,p.reading?.value,p.error,p.reading?.published,p.reading?.origin,p.atPeak?.value,p.factor,p.impact,p.atPeak?.published,p.atPeak?.origin,p.invalid?'峰前容量大于月末容量':'']);
  out.push([],['本地能力另一种拆分','月份','本地能力影响','其中投产进度估算','其余差额','说明']);
  for(const q of sel)if(q.plants.length)out.push([...prefix(q),q.power.local,q.power.project,q.power.rest,'按原出力系数估计。与按电源类型的拆分不能相加。']);
  out.push([],['逐月实绩来源','月份','指标','留档值','实绩','单位','资料日期','来源']);
  for(const q of sel)for(const k of codes)out.push([...prefix(q),specs[k].name,q.x[k],q.obs[k]?.value,specs[k].unit,q.obs[k]?.published,q.obs[k]?.origin]);
  out.push([],['各版事前评价','指标','有效期数','平均绝对误差','平均偏差','加权绝对误差率（%）']);
  for(const id of provinces){
    const s=scores(rows,id);
    for(const [k,label] of Object.entries({peak:'统调峰值',margin:'峰时余量',energy:'扣除水电和净受入后电量',pair:'1—2 月扣除后电量'})){
      const v=s[k];out.push([names[id],label,v.n,v.mae,v.bias,v.wape]);
    }
  }
  out.push([],['实际纳入的版本','月份','编号','共同截止期','峰值偏差','余量偏差','扣除后电量偏差（2 月含 1 月）']);
  for(const q of rows)if(q.eligible&&num(q.power.grid)||q.energyEligible&&num(q.energy?.error))out.push([...prefix(q),q.entry,q.cut,
    q.eligible?q.power.grid:null,q.eligible?q.power.error:null,q.energyEligible?q.energy?.error:null]);
  return encode(out);
}
const api={model,methods,codes,specs,freeze,projects,validate,measure,metrics,replay,selectReplay,template,preflight,ledger,scores,ledgerCSV,replayCSV};
if(node)module.exports=api;else root.SupplyReview=api;
})(globalThis);
