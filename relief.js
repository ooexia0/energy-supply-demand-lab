/* 五省区跨省保供方案。用同月同天气重算每个组合，不叠加单项效果。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const S=node?require('./research-scenarios'):root.ResearchScenarios;
const K=node?require('./peak-risk'):root.PeakRisk;
const C=node?require('./peak-calibration'):root.PeakCalibration;
const X=node?require('./interchange'):root.Interchange;
const {provinces,names}=R;
const cases={current:'沿用当前气温水情',...Object.fromEntries(Object.entries(K.cases).map(([k,v])=>[k,v[0]]))};
const programs=[
  ['base','维持原措施',''],['yn','云南减送','y'],['gz','贵州增送','g'],['pair','云南减送、贵州增送','yg'],
  ['coal','广东提高煤电可用率','c'],['gas','广东增加气源','f'],['storage','广东储能','b'],['response','广东需求响应','r'],
  ['thermal','广东煤电与气电','cf'],['local','广东本地综合措施','cfbr'],
  ['pairFuel','跨省调整＋煤气电','ygcf'],['pairStore','跨省调整＋煤气电＋储能','ygcfb'],['joint','跨省与本地综合措施','ygcfbr']
];
const defaults=()=>({situation:'compound',ynE:20,ynP:450,gzE:20,gzP:500,coalPct:95,gasHours:285,
  power:300,rate:80,mode:'shift',days:8,start:18,duration:4,back:10,hours:6});
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const gap=n=>n< -1e-7?-n:0;
const same=n=>Math.abs(n)<1e-7?0:n;
const sum=(rows,f)=>rows.reduce((n,x)=>n+f(x),0);
const day=i=>1+Math.floor(i/24);
const moment=(d,h)=>'样本第 '+d+' 天 '+String(h).padStart(2,'0')+':00';
const when=x=>x.short?moment(x.day,x.hour):'无不足';
const climate=(o,k)=>k==='current'?{...o}:K.preset(o,k);
function response(p,ym){
  const {power,rate,start,duration,days,mode,back,hours}=p;
  return {id:'gd',from:ym,to:ym,power,rate,start,duration,days,mode,back,hours};
}
function validate(p,ym){
  check(p&&Object.keys(defaults()).every(k=>Object.hasOwn(p,k))&&Object.keys(defaults()).length===Object.keys(p).length,'请填写完整的试算参数');
  check(Object.hasOwn(cases,p.situation),'请选择气象与水情');
  for(const k of ['ynE','ynP','gzE','gzP'])check(Number.isFinite(p[k])&&p[k]>=0&&p[k]<=50000,'送端调整量请填 0 至 50000，方向由措施确定');
  check(Number.isFinite(p.coalPct)&&Number.isFinite(p.gasHours),'请填写煤电可用率与气电燃料小时');
  K.validate({...K.settings(),relief:[{ym,coalPct:p.coalPct,gasHours:p.gasHours,battery:true,response:response(p,ym)}]});
}
// 同月已有专项设置时，保留未选项目。响应按同月一套计算。
function localPlan(s,ym,p,flags){
  if(!/[cfbr]/.test(flags))return s;
  const list=s.relief||[],old=list.find(x=>x.ym===ym)||{ym,coalPct:null,gasHours:null,battery:false,response:null};
  const next={...old};
  if(flags.includes('c'))next.coalPct=Math.max(old.coalPct||0,p.coalPct);
  if(flags.includes('f'))next.gasHours=Math.max(old.gasHours||0,p.gasHours);
  if(flags.includes('b'))next.battery=true;
  if(flags.includes('r'))next.response=response(p,ym);
  return {...s,relief:list.filter(x=>x.ym!==ym).concat(next)};
}
function transfer(key,ledger,p,q,ym){
  const reduce=key==='yn',wantE=p[key+'E'],wantP=p[key+'P'];
  const source=ledger?.rows.find(x=>x.from===key&&x.to==='gd');
  const reason=!ledger?'缺少本月全量计划':!ledger.active?'该月计划晚于资料版本':
    ledger.mode!=='full'?'增量表不能作为全量计划':!source?'缺少'+names[key]+'送广东计划':
    !reduce&&source.limit===null?'贵州送端上限未填':'';
  const unit={key,wantE,wantP,source,reason,blocked:!!reason&&!!(wantE||wantP),usedE:0,usedP:0,creditE:0,creditP:0};
  if(reason)return unit;
  const hours=K.days(ym)*24;
  // 送端电力按全月固定额占用，须在最紧时刻仍有备用。不得预支储能或负荷响应。
  const spareP=Math.max(0,Math.min(q.delayed.balance,q.after.balance));
  const spareE=Math.max(0,Math.min(q.delayed.source-q.delayed.demand,q.after.source-q.after.demand));
  const lineP=reduce?source.power:Math.max(0,source.limit-source.power);
  const lineE=reduce?source.energy:Math.max(0,source.limit*hours/10000-source.energy);
  const usedE=Math.min(wantE,lineE,reduce?Infinity:spareE);
  const usedP=Math.min(wantP,lineP,reduce?Infinity:spareP);
  const sign=reduce?-1:1;
  const note=[];
  if(usedP+1e-7<wantP)note.push(reduce?'减送电力不超过原计划':lineP<=spareP?'受通道送端功率上限限制':'受贵州最紧时刻余量限制');
  if(usedE+1e-7<wantE)note.push(reduce?'减送电量不超过原计划':lineE<=spareE?'受通道月电量上限限制':'受贵州月电量余量限制');
  let changed=null;
  if(usedE||usedP){
    const prefix=source.source.startsWith('教学假设')?'教学假设 · 保供试算 · ':'保供试算 · ';
    changed={...source,energy:source.energy+sign*usedE,power:source.power+sign*usedP,checkE:null,checkP:null,
      source:(prefix+source.source).slice(0,360).trim()};
  }
  return {...unit,changed,spareP,spareE,lineP,lineE,usedE,usedP,note:note.join('，'),
    creditE:sign*usedE*(1-source.lossE/100),creditP:sign*usedP*(1-source.lossP/100)};
}
function at(report,id,ym){
  const area=report.areas.find(x=>x.id===id),row=area?.rows.find(x=>x.ym===ym);
  check(row?.after.margin,'请在五省区共同预测期内选择月份');
  return row;
}
function evaluate(rows,reserve,full){
  const values=provinces.map(id=>rows[id].after),n=values[0].margin.length;
  check(values.every(v=>v.margin.length===n&&v.load.length===n),'五省区样本时标不一致');
  let short=0,deficit=0,index=0,tight=0,lack=0,defIndex=0,min=Infinity;
  const hourly=[];
  for(let i=0;i<n;i++){
    const demand=sum(values,x=>gap(x.margin[i]+x.load[i]*reserve/100));
    const missing=sum(values,x=>gap(x.margin[i]));
    min=Math.min(min,sum(values,x=>x.margin[i]));
    if(missing>short){short=missing;index=i}
    if(demand>deficit){deficit=demand;defIndex=i}
    if(missing)tight++;
    if(demand)lack++;
    hourly.push({short:missing,deficit:demand});
  }
  const netE=sum(provinces,id=>rows[id].netE),netP=sum(provinces,id=>rows[id].netP);
  if(full)check(Math.abs(netE-full.externalE+full.lossE)<1e-6&&Math.abs(netP-full.externalP+full.lossP)<1e-6,'送受两端或损耗未配平');
  return {short,deficit,index,tight,lack,day:day(index),hour:index%24,defIndex,min:full?min:null,
    pending:sum(values,v=>v.pending),hourly,lossE:full?.lossE??null,lossP:full?.lossP??null,
    netE,netP,energy:full?sum(values,v=>v.source-v.demand):null};
}
// 同组比较只更换选中的条件。共用未受影响的省区，广东对每一组合重新计算。
function compare(env,ym,p){
  validate(p,ym);
  const {r,o,bench,api,data,s}=env,opt=climate(o,p.situation);
  const run=(plan,id='')=>K.run(r,opt,bench,api,data,plan,id,id||'region');
  const initial=run(s),baseRows=Object.fromEntries(provinces.map(id=>[id,at(initial,id,ym)]));
  const original=X.compile(s.exchange,r).get(ym),full=!!original?.active&&original.mode==='full';
  const yn=transfer('yn',original,p,baseRows.yn,ym),gz=transfer('gz',original,p,baseRows.gz,ym);
  const examples=!!original?.rows.some(x=>x.source.startsWith('教学假设'));
  const cache=new Map(),list=[];
  for(const [key,label,flags] of programs){
    const routes=[yn,gz].filter(x=>flags.includes(x.key[0]));
    const reason=routes.filter(x=>x.blocked).map(x=>x.reason);
    if(reason.length){list.push({key,label,flags,disabled:[...new Set(reason)].join('，')});continue}
    const changed=routes.filter(x=>x.changed);
    const originalOrNew=changed.length?X.replace(s,changed.map(x=>x.changed),initial,r):s;
    const plan=localPlan(originalOrNew,ym,p,flags);
    const rows={...baseRows};
    if(changed.length||/[cfbr]/.test(flags))rows.gd=at(run(plan,'gd'),'gd',ym);
    for(const {key:id} of changed){
      if(!cache.has(id))cache.set(id,at(run(plan,id),id,ym));
      rows[id]=cache.get(id);
    }
    const ledger=full?X.compile(plan.exchange,r).get(ym):null;
    const m=evaluate(rows,s.reserve,ledger);
    const ref=list[0]||m;
    const areas=provinces.map(id=>{
      const v=rows[id].after,before=baseRows[id].after;
      return {id,short:v.short,deficit:v.deficit,pending:v.pending,balance:v.balance,atWorst:v.margin[m.index],
        day:v.day,hour:v.hour,powerGain:same(before.short-v.short),energyGain:same(before.pending-v.pending),
        netE:rows[id].netE,netP:rows[id].netP};
    });
    const worse=areas.filter(x=>x.powerGain<0||x.energyGain<0||x.deficit>baseRows[x.id].after.deficit+1e-7).map(x=>x.id);
    const gd=rows.gd.after,gd0=baseRows.gd.after;
    const item={key,label,flags,plan,areas,worse,...m,
      powerGain:same(ref.short-m.short),loadGain:same(ref.deficit-m.deficit),energyGain:same(ref.pending-m.pending),
      atOriginal:m.hourly[ref.index].short,
      coal:gd.coal,gas:gd.gas,coalChange:same(gd.coal-gd0.coal),gasChange:same(gd.gas-gd0.gas),
      coalRoom:rows.gd.coalLimit,gasRoom:rows.gd.gasLimit,
      coalP:rows.gd.firm.coal,gasP:rows.gd.firm.gas,loss:gd.loss,charge:gd.charge,release:gd.release,
      removed:gd.removed,returned:gd.returned,cut:gd.cut,events:gd.events,rebound:gd.rebound,
      note:routes.map(x=>x.note).filter(Boolean).join('，')};
    list.push(item);
  }
  const valid=list.filter(x=>!x.disabled);
  const best=k=>valid.reduce((a,b)=>b[k]<a[k]-1e-7?b:a).key;
  const notes=[];
  const adjusted=original?.rows.some(x=>/^(教学假设 · )?保供试算 · /.test(x.source));
  if(adjusted)notes.push('当前计划已含保供调整。减送和增送均以当前值为起点，若要比较原计划，请先切换到同天气对照。');
  if(!full)notes.push('未使用本月全量送受电表。省间调整需核对两端，当前可先比较广东本地措施。');
  if(s.battery||baseRows.gd.relief?.battery)notes.push('原方案已计广东储能，不再重复增加容量。');
  if(baseRows.gd.relief?.response||s.responses.some(x=>x.id==='gd'&&x.from<=ym&&x.to>=ym))
    notes.push('所选响应替换广东当月已有响应，不叠加。其他月份的设置保留。');
  const pinned=provinces.filter(id=>{
    const q=baseRows[id];
    return q.applied?.keys.some(k=>['peak','inflow','water','hydro','coal','gas'].includes(k))||
      s.overrides.some(x=>x.id===id&&x.ym===ym&&['peak','water','hydro'].some(k=>x[k]!=null));
  });
  if(pinned.length)notes.push(pinned.map(id=>names[id]).join('、')+'有分月校准或指定值，相关参数优先于统一气象、水情、煤电假设。');
  if(p.mode==='shift')notes.push('移峰等量回补。回补时段重新核对，不把移峰量算作节电。');
  return {ym,p:{...p},opt,base:s,list,yn,gz,full,examples,adjusted,notes,bestPower:best('short'),bestEnergy:best('pending'),
    cut:r.common,edition:C.cutoff(r),water:provinces.map(id=>({id,energy:baseRows[id].unit.water,power:baseRows[id].firm.hydro,demand:baseRows[id].demand}))};
}
function demo(env,ym,p){
  const report={start:ym,end:ym};
  const plan=X.replace(K.settings(),X.example(report,C.cutoff(env.r)),report,env.r);
  const out=compare({...env,o:S.initial(),s:plan},ym,p);
  out.demo=true;return out;
}
function pick(result,key){
  const x=result.list.find(x=>x.key===key);
  check(x&&!x.disabled,'请选择可比较的方案');return x;
}
function hours(result,key){
  const a=result.list[0],b=pick(result,key),start=Math.floor((b.short?b.index:a.index)/24)*24;
  return Array.from({length:24},(_,hour)=>{
    const o=a.hourly[start+hour],v=b.hourly[start+hour];
    return {hour,before:o.short,after:v.short,gain:same(o.short-v.short),oldLoad:o.deficit,newLoad:v.deficit};
  });
}
function csv(result,key,scheme){
  const {p,ym,opt,base,list}=result,x=pick(result,key);
  const lines=[
    ['跨省保供方案比较',result.examples?'含教学假设 · 非实绩':'研究假设 · 非调度方案',result.demo?'教学算例':scheme],
    ['目标月',ym,'共同截止月',result.cut,'资料版本截至',result.edition,'气象水情',cases[p.situation],'选中方案',x.label],
    ['单位','功率为万千瓦，电量为亿千瓦时。正的缓解量表示不足减少。各方案按同一气象水情独立计算，单项效果不相加。'],
    ['曲线口径','CEpower 参考样本日序。各省先扣备用再逐时加总不足，月份间电力不能相加。仅作规划筛查。'],
    ...((base.overrides||[]).filter(z=>z.ym===ym).map(z=>['本月分省参数',names[z.id],JSON.stringify(z)])),
    ...((base.calibration||[]).filter(z=>z.ym===ym||C.project(z)||C.history(z)).map(z=>['相关校准记录（保留原日期）',names[z.id],JSON.stringify(z)])),
    ['原措施储能',base.battery?'全区计入':'全区未统一计入'],['原广东专项设置',JSON.stringify(base.relief?.find(v=>v.ym===ym)||null)],
    ['原需求响应',JSON.stringify(base.responses)],['原增量电源',JSON.stringify(base.projects)],
    ['共同气象及供需假设',JSON.stringify(opt)],['保供试算设置',JSON.stringify(p)],['备用比例（%）',base.reserve],
    ...result.notes.map(t=>['说明',t]),
    [],['省区','目标月全社会需求','水电量','水电顶峰'],...result.water.map(t=>[names[t.id],t.demand,t.energy,t.power]),
    [],['送端措施','原送出电量','原送出电力','拟调整电量','拟调整电力','实际采用电量调整幅度','实际采用电力调整幅度','广东净电量变化','广东净电力变化','电量损耗率（%）','电力损耗率（%）','送端上限','送端月电量余量','送端电力余量','限制','原资料日期','原资料来源'],
    ...[result.yn,result.gz].map(t=>[names[t.key]+(t.key==='yn'?'减送':'增送'),t.source?.energy,t.source?.power,t.wantE,t.wantP,
      t.blocked?null:t.usedE,t.blocked?null:t.usedP,t.blocked?null:t.creditE,t.blocked?null:t.creditP,t.source?.lossE,t.source?.lossP,
      t.source?.limit,t.spareE,t.spareP,t.reason||t.note,t.source?.date,t.source?.source]),
    [],['组合','状态或限制','最大同刻含备用不足','缓解量','最大同刻不含备用缺口','缓解量','分省待替代合计','缓解量','含备用不足样本小时','不含备用缺口样本小时','最紧样本时刻','原最紧时刻剩余不足','区域最小同步余量','区域月电量余量','区内电量损耗','区内电力损耗','风险加重省区']];
  for(const a of list)lines.push(a.disabled?[a.label,a.disabled]:[a.label,a.note||'已试算',a.short,a.powerGain,a.deficit,a.loadGain,a.pending,a.energyGain,a.tight,a.lack,when(a),a.atOriginal,a.min,a.energy,a.lossE,a.lossP,a.worse.map(id=>names[id]).join('、')]);
  lines.push([],['组合','省区','净受入电量','净受入电力','最小余量','含备用不足','缓解量','不含备用缺口','待替代电量','缓解量','本省最紧时刻','五省同刻不足最大时的本省余量']);
  for(const a of list)for(const v of a.areas||[])lines.push([a.label,names[v.id],v.netE,v.netP,v.balance,v.short,v.powerGain,v.deficit,v.pending,v.energyGain,moment(v.day,v.hour),a.short?v.atWorst:null]);
  lines.push([],['组合','广东煤电上限','煤电计入','煤电变化','气电上限','气电计入','气电变化','煤电顶峰','气电顶峰','储能充电','放电','损耗','响应天数','移出或中断','回补','中断电量','回补时段最大不足']);
  for(const a of list)if(!a.disabled)lines.push([a.label,a.coalRoom,a.coal,a.coalChange,a.gasRoom,a.gas,a.gasChange,a.coalP,a.gasP,a.charge,a.release,a.loss,a.events,a.removed,a.returned,a.cut,a.rebound]);
  if(x.short||list[0].short)lines.push([],[x.short?'所选方案最紧样本日序':'原措施最紧样本日序',x.short?x.day:list[0].day],['时刻','原含备用不足','措施后含备用不足','缓解量','原不含备用缺口','措施后不含备用缺口'],
    ...hours(result,key).map(h=>[h.hour,h.before,h.after,h.gain,h.oldLoad,h.newLoad]));
  lines.push([],['原措施当月送受电计划'],X.columns,...(base.exchange||[]).filter(t=>t.ym===ym).map(X.line));
  lines.push([],['所选方案当月送受电计划'],X.columns,...(x.plan.exchange||[]).filter(t=>t.ym===ym).map(X.line));
  return R.encode(lines.map(row=>row.map(v=>Number.isFinite(v)?+v.toFixed(6):typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v)));
}
const api={cases,defaults,programs,compare,demo,pick,hours,csv,when,moment,localPlan,evaluate};
if(node)module.exports=api;else root.ReliefStudy=api;
})(globalThis);
