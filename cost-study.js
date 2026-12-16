/* 统一实物约束后比较保供增量成本。所有默认价格仅供教学。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const K=node?require('./peak-risk'):root.PeakRisk;
const X=node?require('./interchange'):root.Interchange;
const U=node?require('./endurance'):root.Endurance;
const {provinces,names}=R,eps=1e-7;
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const sum=(xs,f=x=>x)=>xs.reduce((n,x)=>n+f(x),0);
const map=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const clean=x=>Math.abs(x)<eps?0:x;
const scopes={sum:'五省区合计',gd:'广东本地及购售电'};
const rules={show:'提示各省变化',protect:'各省缺口电量和峰值均不得增加'};
const rates={
  coal:['标煤（元/吨标煤）',1000,1e5],gas:['天然气（元/立方米）',2.6,1000],
  coalOM:['煤电变动运维',0,100],gasOM:['气电变动运维',0,100],
  yn:['云南送粤',.30,100],gz:['贵州送粤',.38,100],other:['其他省区送粤',.35,100],
  outside:['区外购入',.42,100],sale:['外送折价（送端）',.35,100],
  wear:['储能放电折旧',.08,100],stock:['储能库存折价',.4,100],
  shift:['移峰补偿',1,100],cut:['中断补偿',2.8,100]
};
const targets={
  energy:['至少少缺电（亿千瓦时）',1e5],peak:['峰值缺口至少下降（万千瓦）',1e6],
  hours:['累计缺口最多（小时）',744,true],first:['开始连续满足负荷至少（小时）',744],
  reserve:['含备用不足上限（万千瓦）',1e6,true],budget:['增量预算上限（万元）',1e10,true]
};
const parts={coal:'煤电',gas:'气电',buy:'购电',sell:'售电抵扣',wear:'储能放电',stock:'储能库存',shift:'移峰',cut:'中断'};
const keys=Object.keys(parts);
function defaults(teaching=false){
  return {scope:'sum',rule:'show',energy:teaching?4:0,peak:teaching?100:0,hours:teaching?155:null,first:0,
    reserve:null,budget:null,...map(Object.keys(rates),k=>rates[k][1]),source:'教学假设，价格和目标均待研究人员核实'};
}
function validate(p){
  const spec=defaults();
  check(p&&typeof p==='object'&&!Array.isArray(p)&&Object.keys(p).length===Object.keys(spec).length&&
    Object.keys(spec).every(k=>Object.hasOwn(p,k)),'请核对保供成本参数字段');
  check(typeof p.scope==='string'&&Object.hasOwn(scopes,p.scope)&&typeof p.rule==='string'&&Object.hasOwn(rules,p.rule),'请核对成本范围和分省要求');
  check(typeof p.source==='string'&&p.source.trim()&&p.source.length<=180&&!/[\x00-\x1f]/.test(p.source),'请填写价格与目标说明，限 180 字以内');
  for(const [k,[label,limit,optional]] of Object.entries({...targets,...map(Object.keys(rates),k=>[rates[k][0],rates[k][2]])})){
    const v=p[k];
    if(v===null&&optional)continue;
    check(Number.isFinite(v)&&v>=0&&v<=limit&&(!['first','hours'].includes(k)||Number.isInteger(v)),label+'取值应在 0 至 '+limit+' 之间，小时数须为整数');
  }
  return p;
}
// 缺口以实际供电为准。移峰已回补，中断的负荷逐小时加回，不让少用电形成虚假的保供收益。
function metrics(series){
  const n=series.findIndex(x=>x>eps);
  return {total:sum(series)/1e4,peak:Math.max(...series),hours:series.filter(x=>x>eps).length,first:n<0?series.length:n};
}
function volumes(t,plan,r){
  const {ym,days}=t.p,miss=Array(24*days).fill(0),short=miss.slice();
  const zones=map(provinces,id=>{
    const a=t.results[id].days,z=t.zones[id],cut=z.dr?.mode==='cut';
    const hourly=a.flatMap(d=>d.hourly);
    check(hourly.length===miss.length,'保供窗口内有缺失时刻');
    const supply=hourly.map((x,i)=>{
      const extra=cut?Math.max(0,x.load-x.adjusted):0;
      miss[i]+=x.missing+extra;
      short[i]+=extra?Math.max(x.missing+extra,extra*(1+z.reserve)-x.margin):x.short;
      return x.missing+extra;
    });
    const dr=sum(a,d=>d.dr.removed);
    return {...metrics(supply),...map(['used','gasUsed','coal','gas','discharge','charge','loss'],k=>sum(a,d=>d[k])),
      stock:a[0].initial-a.at(-1).soc,shift:cut?0:dr,cut:cut?dr:0,net:z.net};
  });
  const ledger=X.compile(plan.exchange,r).get(ym),full=!!ledger?.active&&ledger.mode==='full';
  const factor=1e4*days/K.days(ym);
  const routes=full?ledger.rows.map(x=>({from:x.from,to:x.to,label:X.route(x),send:x.energy*factor,receive:X.delivery(x).e*factor})):[];
  return {...metrics(miss),short:Math.max(...short),zones,full,routes,reserve:t.reserve,
    warnings:t.warnings,example:t.example,interrupted:sum(provinces,id=>zones[id].cut)/1e4};
}
// 购电按受端，售电按送端。五省区内交易单列备查，合计时仅计区外净支出。
function trade(row,scope,p){
  const {from,to,send,receive}=row;
  const inside=id=>scope==='sum'?id!=='out':id==='gd';
  const buy=!inside(from)&&inside(to),sell=inside(from)&&!inside(to);
  const key=buy?(from==='out'?'outside':from==='yn'||from==='gz'?from:'other'):sell?'sale':null;
  return {key,value:buy?receive*p[key]:sell?-send*p[key]:0};
}
function price(x,p,scope=p.scope){
  const ids=scope==='sum'?provinces:['gd'],cost=map(keys,()=>0);
  for(const id of ids){
    const z=x.zones[id];
    cost.coal+=z.used*p.coal+z.coal*p.coalOM;
    cost.gas+=z.gasUsed*p.gas+z.gas*p.gasOM;
    for(const k of ['wear','stock','shift','cut'])cost[k]+=(k==='wear'?z.discharge:z[k])*p[k];
  }
  for(const row of x.routes){
    const v=trade(row,scope,p);
    if(v.key)cost[v.key==='sale'?'sell':'buy']+=v.value;
  }
  return {...cost,total:sum(keys,k=>cost[k])};
}
function stable(x){
  return Array.isArray(x)?x.map(stable):x&&typeof x==='object'?map(Object.keys(x).sort(),k=>stable(x[k])):x;
}
function common(plan){
  // 仅允许措施、需求响应、储能与送受电安排不同。其余项目、校准和月度参数不可混算。
  const {battery,responses,exchange,relief,...fixed}=plan;
  return JSON.stringify(stable(fixed));
}
function collect(t,env,list,baseKey,label){
  const {r,o,api,bench,data}=env,base=list.find(x=>x.key===baseKey&&!x.disabled);
  check(base,'缺少同条件对照方案');
  const signature=common(base.plan);
  const rows=list.map(({key,label,plan,disabled})=>{
    if(disabled)return {key,label,disabled};
    if(common(plan)!==signature)return {key,label,disabled:'备用、项目、校准或月度参数不同，请先统一'};
    const a=U.reference(t,K.run(r,o,bench,api,data,plan,'','region'),plan,r);
    return {key,label,...volumes(a,plan,r)};
  });
  const original=rows.find(x=>x.key===baseKey);
  for(const x of rows)if(!x.disabled){
    if(x.full!==original.full||(!x.full&&provinces.some(id=>x.zones[id].net.some((n,i)=>Math.abs(n-original.zones[id].net[i])>eps)))){
      x.disabled='缺少同口径的全量送受电表，净额变化无法计价';
    }
  }
  const areas=map(provinces,id=>{
    const {stock,arrival,gas,flow,prior}=t.zones[id];
    return {stock,arrival,gas,flow,prior};
  });
  return {rows,baseKey,label,window:{...t.p,start:t.start,areas},edition:t.edition,cut:t.cut,example:rows.some(x=>x.example),
    warnings:[...new Set(rows.flatMap(x=>x.warnings||[]))],summer:o.summer,winter:o.winter,water:o.hydroPreset};
}
// 研究包回读与页面共用这一入口。当前方案给出统一库存和时段，对照只决定增量的起点。
function live(t,env,items,reference,active){
  const settings=JSON.stringify(stable(env.o));
  const choices=items.filter(x=>x.plan&&JSON.stringify(stable(x.settings))===settings);
  const label=items.find(x=>x.key===active)?.label||'当前方案';
  if(choices.length>1){
    const ref=choices.find(x=>x.key===reference)||choices.find(x=>x.key!==active);
    return collect(t,env,choices,ref.key,'已存方案 · 窗口取自'+label);
  }
  const V=node?require('./relief'):root.ReliefStudy;
  const v=V.compare(env,t.p.ym,{...V.defaults(),situation:'current'});
  const trial=collect(t,env,v.list,'base','按当前天气试算 · '+label);
  trial.warnings.push(...v.notes);
  return trial;
}
function assess(data,p){
  validate(p);
  const base=data.rows.find(x=>x.key===data.baseKey&&!x.disabled);
  check(base,'无可用对照方案');
  const ref=price(base,p);
  const rows=data.rows.map(x=>{
    if(x.disabled)return {...x};
    const cost=price(x,p),change=map(keys,k=>clean(cost[k]-ref[k])),delta=clean(cost.total-ref.total);
    const saved=clean(base.total-x.total),peakGain=clean(base.peak-x.peak);
    const worse=provinces.filter(id=>x.zones[id].total>base.zones[id].total+eps||x.zones[id].peak>base.zones[id].peak+eps);
    const reasons=[];
    const gap=(n,label,unit)=>{if(n>eps)reasons.push(label+(n<.001?'不足 0.001':+n.toFixed(3))+unit)};
    gap(p.energy-saved,'少缺电目标还差',' 亿千瓦时');
    gap(p.peak-peakGain,'峰值降幅还差',' 万千瓦');
    if(p.hours!==null)gap(x.hours-p.hours,'累计缺口超出',' 小时');
    gap(p.first-x.first,'连续满足负荷还差',' 小时');
    if(p.reserve!==null)gap(x.short-p.reserve,'含备用不足超出',' 万千瓦');
    if(p.rule==='protect'&&worse.length)reasons.push(worse.map(id=>names[id]).join('、')+'缺口增加');
    const meets=!reasons.length;
    if(p.budget!==null)gap(delta-p.budget,'预算超出',' 万元');
    const senders=[...new Set(x.routes.filter(a=>a.from!=='out'&&x.zones[a.from].total>eps&&
      a.send>(base.routes.find(b=>a.from===b.from&&a.to===b.to)?.send||0)+eps).map(a=>a.from))];
    return {...x,cost,change,delta,saved,peakGain,worse,senders,meets,reasons,unit:saved>0?delta/(saved*1e4):null,ok:!reasons.length};
  });
  const qualified=rows.filter(x=>x.ok).sort((a,b)=>a.delta-b.delta||a.total-b.total||a.peak-b.peak);
  const best=qualified.filter(x=>Math.abs(x.delta-qualified[0].delta)<eps);
  const failed=rows.filter(x=>!x.disabled&&!x.ok),blocked=rows.filter(x=>x.disabled);
  const minimum=rows.filter(x=>x.meets).reduce((a,b)=>!a||a.delta>b.delta?b:a,null);
  return {data,p,base,rows:[...qualified,...failed,...blocked],qualified,best,failed,blocked,minimum};
}
// 每个方案均保留计算量，研究包核对时可以识别价格、入选结果及对照变化。
function values(result){
  const out={'成本比较 方案数':result.rows.length,'成本比较 达标数':result.qualified.length};
  for(const x of result.rows){
    const k='保供成本 '+x.key+' ';
    out[k+'可比']=Number(!x.disabled);
    if(x.disabled)continue;
    const labels={total:'窗口缺口电量',peak:'最大缺口',hours:'缺口小时',first:'起始连续小时',short:'含备用不足',saved:'少缺电量',peakGain:'峰值降幅',delta:'增量成本'};
    for(const [f,label] of Object.entries(labels))out[k+label]=x[f];
    for(const f of keys)out[k+parts[f]]=x.change[f];
    out[k+'达标']=Number(x.ok);out[k+'最低']=Number(result.best.includes(x));
    if(x.unit!==null)out[k+'单位成本']=x.unit;
  }
  return out;
}
function csv(result){
  const {data,p,rows,base,best}=result,w=data.window;
  const out=[
    ['保供措施成本效益与组合优选',data.label,scopes[p.scope],'对照',base.label,'研究试算，非正式报价或实绩'],
    ['资料版本',data.edition,'共同截止月',data.cut,'目标月',w.ym,'起始样本日',w.start,'天数',w.days,'备用（%）',base.reserve],
    ['制冷度日',data.summer,'采暖度日',data.winter,'水情',data.water,'含教学送受电表',data.example?'是':'否'],
    ['计价假设',p.source],['连续条件',w.source],
    ['减供起日',w.stressFrom,'减供天数',w.stressDays,'到煤保留（%）',w.coalPct,'日供气保留（%）',w.gasPct,'小时流量保留（%）',w.flowPct],
    ['煤耗（克标煤/千瓦时）',w.coalUse,'气耗（立方米/千瓦时）',w.gasUse,'储能',U.modes[w.storage],'期初荷电（%）',w.soc,'往返效率（%）',w.efficiency],
    ['连续响应天数上限',w.consecutive,'恢复天数',w.rest,'连调保留率（%）',w.retention],
    ['统一实物量','期初存煤（万吨标煤）','日到煤（万吨标煤）','日供气（万立方米）','小时流量（万立方米/小时）','已用响应天数'],
    ...provinces.map(id=>{const z=w.areas[id];return [names[id],z.stock,z.arrival,z.gas,z.flow,z.prior]}),
    ['分省要求',rules[p.rule]],...Object.entries(targets).map(([k,[name]])=>[name,p[k]??'不限']),
    ['价格参数','未单列单位的价格均为元/千瓦时'],...Object.entries(rates).map(([k,[name]])=>[name,p[k]]),
    ['核算方法','只比较变动成本。省间电费不计入区域合计。购入按计划受端，售出按送端。充电燃料已计入煤气，储能净耗按库存折价。'],
    ['缺口口径','可中断量逐时加回缺口。移峰按实调量补偿一次。单位成本为增量万元除以少缺电量万千瓦时，少缺电量不为正时留空。'],
    ['最低增量成本方案',best.map(x=>x.label).join('、')||'无达标方案'],
    ['暂不设预算上限时的最低增量（万元）',result.minimum?.delta??'无方案满足保供目标'],
    ...data.warnings.map(x=>['待核对',x]),
    ['方案','结果','缺口电量（亿千瓦时）','峰值缺口（万千瓦）','累计缺口小时','开始连续满足小时','含备用不足（万千瓦）',
      '中断量（亿千瓦时）','少缺电量（亿千瓦时）','峰值降幅（万千瓦）','增量成本（万元）','元/少缺一千瓦时','缺口增加省区','未达标原因',
      ...keys.map(k=>parts[k]+'增量（万元）'),'五省区合计增量（万元）','广东增量（万元）','增送省区自身有缺口，待核实']
  ];
  for(const x of rows)out.push(x.disabled?[x.label,'未参评',...Array(11).fill(''),x.disabled]:
    [x.label,best.includes(x)?'达标最低':x.ok?'达标':'未达标',x.total,x.peak,x.hours,x.first,x.short,x.interrupted,x.saved,x.peakGain,x.delta,x.unit,
      x.worse.map(id=>names[id]).join('、'),x.reasons.join('。'),...keys.map(k=>x.change[k]),
      ...['sum','gd'].map(scope=>clean(price(x,p,scope).total-price(base,p,scope).total)),x.senders.map(id=>names[id]).join('、')]);
  out.push([],['方案','省区','缺口电量（亿千瓦时）','峰值缺口（万千瓦）','用煤（万吨标煤）','用气（万立方米）',
    '煤电（万千瓦时）','气电（万千瓦时）','充电（万千瓦时）','放电（万千瓦时）','充电损失（万千瓦时）','期初减期末可放电量（万千瓦时）','移峰量（万千瓦时）','中断量（万千瓦时）']);
  for(const x of rows)if(!x.disabled)for(const id of provinces){
    const z=x.zones[id];
    out.push([x.label,names[id],z.total,z.peak,z.used,z.gasUsed,z.coal,z.gas,z.charge,z.discharge,z.loss,z.stock,z.shift,z.cut]);
  }
  out.push([],['方案','交易方向','送端（万千瓦时）','受端（万千瓦时）','区域计价项','区域净支付（万元）','广东计价项','广东净支付（万元）']);
  for(const x of rows)if(!x.disabled)for(const r of x.routes){
    out.push([x.label,r.label,r.send,r.receive,...['sum','gd'].flatMap(scope=>{
      const v=trade(r,scope,p);return [v.key?rates[v.key][0]:'不计入',v.value];
    })]);
  }
  return R.encode(out.map(row=>row.map(v=>Number.isFinite(v)?+v.toFixed(8):typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v)));
}
const api={scopes,rules,rates,targets,parts,defaults,validate,volumes,price,trade,collect,live,assess,values,csv};
if(node)module.exports=api;else root.CostStudy=api;
})(typeof window!=='undefined'?window:globalThis);
