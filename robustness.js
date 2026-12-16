/* 保供方案稳健性分析。沿用连续保供的实物约束，在固定样本上逐情景重算。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const K=node?require('./peak-risk'):root.PeakRisk;
const X=node?require('./interchange'):root.Interchange;
const U=node?require('./endurance'):root.Endurance;
const W=node?require('./cost-study'):root.CostStudy;
const {names,provinces}=R,eps=1e-7;
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const areas={west:'云南、贵州',all:'五省区',...Object.fromEntries(provinces.map(id=>[id,names[id]]))};
const routes={gz:'贵州送粤',yn:'云南送粤',both:'云南、贵州送粤'};
const buying={gz:'贵州送粤',yn:'云南送粤',other:'其他省区送粤',outside:'区外购入'};
const criteria={relative:'逐情景比较改善幅度',both:'同时守住原缺口上限'};
const fields={coal:['标煤价格上下浮动（%）',20,100],gas:['气价上下浮动（%）',30,100],
  buy:['购电价格上下浮动（%）',25,100],inflow:['来水进一步减少（%）',10,100],
  sensitivity:['来水每降 1% 对应水电量降幅（%）',.8,5],line:['送端能力下降（%）',5,100]};
const priceKeys=Object.keys(W.rates);
function defaults(){
  return {...Object.fromEntries(Object.entries(fields).map(([k,[,v]])=>[k,v])),area:'west',route:'gz',purchase:'yn',criterion:'relative',
    source:'教学假设，按当前月度出力和通道上限试算'};
}
function validate(s){
  const spec=defaults();
  check(s&&typeof s==='object'&&!Array.isArray(s)&&Object.keys(s).length===Object.keys(spec).length&&
    Object.keys(spec).every(k=>Object.hasOwn(s,k)),'请核对稳健性参数字段');
  for(const [k,[name,,max]] of Object.entries(fields)){
    check(Number.isFinite(s[k])&&s[k]>=0&&s[k]<=max,name+'应在 0 至 '+max+' 之间');
  }
  check(s.inflow*s.sensitivity<=100,'水电量降幅不能超过 100%');
  for(const [k,list] of Object.entries({area:areas,route:routes,purchase:buying,criterion:criteria})){
    check(typeof s[k]==='string'&&Object.hasOwn(list,s[k]),'请核对地区、送电方向、购电价格和达标要求');
  }
  check(typeof s.source==='string'&&s.source.trim()&&s.source.length<=180&&!/[\x00-\x1f]/.test(s.source),'请填写压力情景假设，限 180 字以内');
  return s;
}
const targetIds=s=>s.area==='all'?provinces:s.area==='west'?['yn','gz']:[s.area];
const senders=s=>s.route==='both'?['yn','gz']:[s.route];
// 保持原日内形状，不把受限电量转移到其他时段。四小时晚峰和其余时段的安排沿用连续保供算法。
function restrict(x,percent){
  check(x.limit!=null,'缺少'+X.route(x)+'送端上限');
  const daily=x.energy*1e4/K.days(x.ym),peak=Math.min(x.power,daily/4),off=(daily-4*peak)/20;
  const demand=Math.max(x.power,off>x.limit+eps?daily/24:off);
  const limit=x.limit*(1-percent/100);
  const scale=demand>limit?limit/demand:1;
  return {...x,limit,power:Math.min(limit,x.power*scale),energy:x.energy*scale,checkE:null,checkP:null};
}
function checkRoute(plan,r,ym,s){
  const m=X.compile(plan.exchange,r).get(ym);
  if(!m?.active||m.mode!=='full')return '未采用当月全量送受电表';
  for(const from of senders(s)){
    const x=m.rows.find(x=>x.from===from&&x.to==='gd');
    if(!x)return '缺少'+names[from]+'送粤计划';
    if(x.limit==null)return '缺少'+names[from]+'送粤的送端上限';
  }
  return '';
}
// 只提取连续保供读取的目标月字段，避免缓存所有月的逐时数组。
function compact(report,ym){
  return {cut:report.cut,areas:report.areas.map(a=>{
    const q=a.rows.find(x=>x.ym===ym);
    check(q?.delayed?.load&&q.delayed.margin,'缺少所选月份的五省区负荷曲线');
    const {unit,firm,relief,coalLimit,gasLimit,netE,netP,exchange,delayed:{load,margin}}=q;
    return {id:a.id,capacity:a.capacity,rows:[{ym,unit,firm,relief,coalLimit,gasLimit,netE,netP,exchange,delayed:{load,margin}}]};
  })};
}
function physical(report,original,w,r,s,dry,line){
  const {ym}=w,ids=targetIds(s),from=senders(s),changes=[],water=[];
  let plan=original,ledger;
  if(line){
    const exchange=original.exchange.map(x=>{
      if(x.ym!==ym||x.to!=='gd'||!from.includes(x.from))return x;
      const next=restrict(x,s.line),before=X.delivery(x),after=X.delivery(next);
      changes.push({from:x.from,limit:x.limit,cap:next.limit,power:x.power,next:next.power,energy:x.energy,sent:next.energy,
        received:before.e,actual:after.e,arrival:after.p,lost:(before.e-after.e)*w.days/K.days(ym)});
      return next;
    });
    X.validate(exchange);ledger=X.compile(exchange,r).get(ym);plan={...original,exchange};
  }
  const areas=report.areas.map(a=>{
    const q=a.rows[0],factor=dry&&ids.includes(a.id)?1-s.inflow*s.sensitivity/100:1;
    const energy=q.unit.water*factor,power=Math.min(q.firm.hydro,energy*1e4/(4*K.days(ym)));
    const net=line?X.apply(ledger,a.id,q.netE,q.netP):q;
    // 连续保供从调节前的余量还原风光。水电和交换顶峰变化必须同步更新，避免把水电减发误作风光增加。
    const diff=power-q.firm.hydro+net.netP-q.netP;
    const row={...q,unit:{...q.unit,water:energy,net:net.netE},firm:{...q.firm,hydro:power,net:net.netP},
      netE:net.netE,netP:net.netP,delayed:{load:q.delayed.load,margin:q.delayed.margin.map(n=>n+diff)}};
    if(dry&&ids.includes(a.id))water.push({id:a.id,before:q.unit.water,after:energy,peak:q.firm.hydro,power});
    return {...a,rows:[row]};
  });
  const t=U.run({areas,cut:report.cut},plan,w,r);
  return {...W.volumes(t,plan,r),changes,water};
}
// 对同一物理情景，只改变一项单价。达标方案增量成本 = 截距 + 相对对照的计价量 × 单价。
// 与全部满足实物目标的方案比较，再和预算可行区间求交。较低的成本不会因同一预算而失去可行性。
function bands(result,key){
  check(priceKeys.includes(key),'请选择有效单价');
  const {p,base}=result,cap=W.rates[key][2];
  const qty=x=>{
    const ids=p.scope==='gd'?['gd']:provinces;
    const volume={coal:'used',gas:'gasUsed',coalOM:'coal',gasOM:'gas',wear:'discharge',stock:'stock',cut:'cut',shift:'shift'}[key];
    if(volume)return ids.reduce((n,id)=>n+x.zones[id][volume],0);
    return x.routes.reduce((n,route)=>n+(W.trade(route,p.scope,p).key===key?(key==='sale'?-route.send:route.receive):0),0);
  };
  const candidates=result.rows.filter(x=>x.meets).map(x=>{
    const change=qty(x)-qty(base),slope=Math.abs(change)<1e-8?0:change;
    return {key:x.key,label:x.label,slope,offset:x.delta-slope*p[key]};
  });
  const ranges=[];
  for(const a of candidates){
    let lo=0,hi=cap,lower=[],upper=[],valid=true;
    const cut=(m,b,reason)=>{
      if(Math.abs(m)<1e-10){if(b< -eps)valid=false;return}
      const v=b/m;
      if(m>0){
        if(v<hi-1e-10){hi=v;upper=[reason]}else if(Math.abs(v-hi)<=1e-10)upper.push(reason);
      }else{
        if(v>lo+1e-10){lo=v;lower=[reason]}else if(Math.abs(v-lo)<=1e-10)lower.push(reason);
      }
    };
    for(const b of candidates)if(a!==b)cut(a.slope-b.slope,b.offset-a.offset,b.label);
    if(p.budget!==null)cut(a.slope,p.budget-a.offset,'预算上限');
    if(!valid||lo>hi+1e-10)continue;
    lo=Math.max(0,Math.min(lo,cap));hi=Math.min(cap,Math.max(hi,lo));
    ranges.push({...a,lo,hi,lower,upper,current:result.best.some(x=>x.key===a.key)});
  }
  return {key,cap,price:p[key],ranges:ranges.sort((a,b)=>a.lo-b.lo||a.hi-b.hi),
    unchanged:candidates.length>0&&candidates.every(x=>Math.abs(x.slope)<1e-10),eligible:candidates.length};
}
// 用上一轮已筛选的方案编号与对照。未另存的本地试算须使用同一批默认候选。
function context(data,env,items){
  let choices=items;
  if(data.baseKey==='base'&&!items.some(x=>x.key==='base')){
    const V=node?require('./relief'):root.ReliefStudy;
    choices=V.compare(env,data.window.ym,{...V.defaults(),situation:'current'}).list;
  }
  const plans=new Map(choices.filter(x=>x.plan).map(x=>[x.key,x.plan]));
  const list=data.rows.filter(x=>!x.disabled);
  check(list.every(x=>plans.has(x.key)),'方案已变更，请回到保供成本页重新计算');
  const reports=new Map(),cache=new Map();
  function prepare(key){
    if(!reports.has(key)){
      const {r,o,bench,api,data:source}=env;
      const model=K.run(r,o,bench,api,source,plans.get(key),'','region');
      reports.set(key,compact(model,data.window.ym));
    }
    return reports.get(key);
  }
  function missing(s){
    for(const x of list){
      const msg=checkRoute(plans.get(x.key),env.r,data.window.ym,s);
      if(msg)return x.label+' · '+msg;
    }
    return '';
  }
  function simulate(s,dry,line){
    if(!dry&&!line)return data;
    const id=JSON.stringify([dry&&[s.area,s.inflow,s.sensitivity],line&&[s.route,s.line]]);
    if(cache.has(id))return cache.get(id);
    const rows=data.rows.map(x=>x.disabled?x:{key:x.key,label:x.label,
      ...physical(prepare(x.key),plans.get(x.key),data.window,env.r,s,dry,line)});
    const out={...data,rows,warnings:[...new Set([...data.warnings,...rows.flatMap(x=>x.warnings||[])])]};
    if(cache.size>=6)cache.delete(cache.keys().next().value);
    cache.set(id,out);
    return out;
  }
  return {data,missing,simulate};
}
function cases(p,s){
  const levers=[['coal',s.coal],['gas',s.gas],[s.purchase,s.buy]].filter(([k,n])=>n>0&&p[k]>0);
  const result=[{id:'base',label:'原条件',prices:{}}];
  for(const [key,n] of levers){
    const label=({coal:'煤价',gas:'气价'})[key]||buying[key]+'电价';
    for(const direction of [-1,1]){
      const value=p[key]*(1+direction*n/100);
      result.push({id:key+(direction>0?'Up':'Down'),label:label+(direction>0?'升':'降')+n+'%',prices:{[key]:value}});
    }
  }
  const dry=s.inflow*s.sensitivity>0,line=s.line>0;
  if(dry)result.push({id:'dry',label:'来水偏枯',dry,prices:{}});
  if(line)result.push({id:'line',label:'送电受限',line,prices:{}});
  if(dry&&line)result.push({id:'joint',label:'偏枯叠加受限',dry,line,prices:{}});
  if(levers.length&&(dry||line||levers.length>1)){
    const prices=Object.fromEntries(levers.map(([key,n])=>[key,p[key]*(1+n/100)]));
    result.push({id:'stress',label:dry||line?'供给收紧及涨价':'价格同时上涨',dry,line,prices});
  }
  return result;
}
function analyze(ctx,p,s){
  validate(s);W.validate(p);
  const data=ctx.data,base=data.rows.find(x=>x.key===data.baseKey&&!x.disabled);
  check(base,'缺少比较所需的原措施');
  const capE=base.total-p.energy,capP=base.peak-p.peak;
  const missing=s.line?ctx.missing(s):'';
  const tests=cases(p,s).map(c=>{
    const above=Object.keys(c.prices).filter(k=>c.prices[k]>W.rates[k][2]);
    const issues=above.map(k=>W.rates[k][0]+'上浮后超过单价上限');
    if(c.line&&missing)issues.push(missing);
    if(issues.length)return {...c,disabled:issues.join('。')};
    const raw=ctx.simulate(s,!!c.dry,!!c.line),ref=raw.rows.find(x=>x.key===data.baseKey);
    const rates={...p,...c.prices};
    if(s.criterion==='both'){
      rates.energy=Math.max(p.energy,ref.total-capE);
      rates.peak=Math.max(p.peak,ref.peak-capP);
    }
    const result=W.assess(raw,rates);
    for(const x of result.rows)if(!x.disabled){
      x.overE=Math.max(0,x.total-capE);x.overP=Math.max(0,x.peak-capP);
      x.over=x.overE>eps||x.overP>eps;
      x.premium=x.ok?Math.max(0,x.delta-result.best[0].delta):null;
    }
    return {...c,result,byKey:new Map(result.rows.map(x=>[x.key,x]))};
  });
  const done=tests.filter(c=>c.result),skipped=tests.filter(c=>!c.result),initial=done[0].result;
  const ranked=data.rows.filter(x=>!x.disabled).map(({key,label})=>{
    const entries=done.map(c=>({id:c.id,label:c.label,x:c.byKey.get(key),best:c.result.best.some(x=>x.key===key)}));
    const max=k=>entries.reduce((a,b)=>a.x[k]>=b.x[k]?a:b);
    const pass=entries.filter(a=>a.x.ok).length;
    return {key,label,pass,won:entries.filter(a=>a.best).length,over:entries.filter(a=>a.x.over).length,
      robust:pass===tests.length&&tests.length>1,entries,worstCost:max('delta'),worstEnergy:max('total'),worstPeak:max('peak'),
      failed:entries.filter(a=>!a.x.ok).map(a=>a.label)};
  }).sort((a,b)=>b.pass-a.pass||a.worstCost.x.delta-b.worstCost.x.delta||a.worstEnergy.x.total-b.worstEnergy.x.total);
  const all=ranked.filter(x=>x.robust);
  const best=all.filter(a=>Math.abs(a.worstCost.x.delta-all[0].worstCost.x.delta)<eps);
  return {s,p,data,tests,done,skipped,ranked,all,best,initial,capE,capP};
}
function values(out){
  const result={'稳健性 情景数':out.tests.length,'稳健性 已算数':out.done.length,'稳健性 全部达标方案数':out.all.length};
  for(const c of out.done){
    const key='稳健性 '+c.label+' ';
    result[key+'达标数']=c.result.qualified.length;
    for(const x of c.result.rows)if(!x.disabled){
      const k=key+x.key+' ';
      result[k+'缺口电量']=x.total;result[k+'峰值缺口']=x.peak;result[k+'增量成本']=x.delta;
      result[k+'达标']=Number(x.ok);result[k+'最低']=Number(c.result.best.includes(x));result[k+'超原目标']=Number(x.over);
    }
  }
  for(const x of out.ranked){
    const k='稳健性 方案 '+x.key+' ';
    result[k+'达标数']=x.pass;result[k+'最坏增量成本']=x.worstCost.x.delta;result[k+'优选']=Number(out.best.includes(x));
  }
  for(const k of priceKeys)for(const x of bands(out.initial,k).ranges){
    const label='临界价格 '+W.rates[k][0]+' '+x.key+' ';
    result[label+'下限']=x.lo;result[label+'上限']=x.hi;
  }
  return result;
}
const joined=list=>list.map(x=>x.label).join('、');
const place=ids=>ids.map(k=>names[k]).join('、');
function csv(out){
  const {p,s,data,initial,tests,ranked,best,all}=out,w=data.window;
  const rows=[
    ['保供方案稳健性与敏感性分析',data.label,W.scopes[p.scope],criteria[s.criterion],'同一窗口的研究试算，情景数不代表概率'],
    ['对照',initial.base.label,'目标月',w.ym,'起始样本日',w.start,'天数',w.days,'共同截止月',data.cut,'资料版本',data.edition],
    ['价格依据',p.source,'压力情景依据',s.source,'实物条件',w.source,'含教学计划',data.example?'是':'否'],
    ['气象水情',data.water,'制冷度日',data.summer,'采暖度日',data.winter,'备用（%）',initial.base.reserve],
    ['分省要求',W.rules[p.rule],'原缺口电量上限（亿千瓦时）',out.capE,'原峰值缺口上限（万千瓦）',out.capP],
    ...Object.entries(W.targets).map(([k,[label]])=>[label,p[k]??'不限']),
    ['来水地区',areas[s.area],'送电方向',routes[s.route],'购电价格',buying[s.purchase]],
    ...Object.entries(fields).map(([k,[label]])=>[label,s[k]]),
    ['单价（未列单位的为元/千瓦时）',...priceKeys.map(k=>W.rates[k][0])],['原条件',...priceKeys.map(k=>p[k])],
    ['减供起日',w.stressFrom,'减供天数',w.stressDays,'到煤保留（%）',w.coalPct,'日供气保留（%）',w.gasPct,'小时流量保留（%）',w.flowPct],
    ['煤耗（克标煤/千瓦时）',w.coalUse,'气耗（立方米/千瓦时）',w.gasUse,'储能',U.modes[w.storage],'期初荷电（%）',w.soc,'往返效率（%）',w.efficiency],
    ['连续响应天数上限',w.consecutive,'恢复天数',w.rest,'连调保留率（%）',w.retention],
    ['统一实物量','期初存煤（万吨标煤）','日到煤（万吨标煤）','日供气（万立方米）','小时流量（万立方米/小时）','已用响应天数'],
    ...provinces.map(id=>{const z=w.areas[id];return [names[id],z.stock,z.arrival,z.gas,z.flow,z.prior]}),
    ['优选规则','所有指定情景均达标后，按各方案最大增量成本从低到高比较。未核实的供给条件不作达标处理。'],
    ['指定情景',tests.length,'已算',out.done.length,'全部达标的方案数',all.length,'优选',joined(best)||'无'],
    ...out.skipped.map(x=>['未测情景',x.label,x.disabled]),
    ...initial.blocked.map(x=>['未参评方案',x.label,x.disabled]),
    ...[...new Set(out.done.flatMap(c=>c.result.data.warnings))].map(x=>['核对提示',x]),
    [],['方案','达标情景数','情景内最低次数','超原缺口上限次数','全部达标','最大增量成本（万元）','对应情景','最大剩余电量缺口（亿千瓦时）','对应情景','最大峰值缺口（万千瓦）','对应情景','未达标情景'],
    ...ranked.map(x=>[x.label,x.pass,x.won,x.over,x.robust?'是':'否',x.worstCost.x.delta,x.worstCost.label,
      x.worstEnergy.x.total,x.worstEnergy.label,x.worstPeak.x.peak,x.worstPeak.label,x.failed.join('、')]),
    [],['情景','方案','是否达标','增量成本（万元）','较情景最低多支出（万元）','同情景对照电量缺口','同情景对照峰值缺口',
      '少缺电量（亿千瓦时）','峰值降幅（万千瓦）','剩余电量缺口（亿千瓦时）','峰值缺口（万千瓦）','超原电量上限','超原峰值上限',
      '缺口小时','起始连续小时','含备用不足（万千瓦）','缺口增加省区','增送待核省区','未达标原因','煤价','气价',buying[s.purchase]+'电价',
      '五省区增量（万元）','广东增量（万元）','适用电量降幅下限','适用峰值降幅下限','电量改善余量（亿千瓦时）','峰值改善余量（万千瓦）']
  ];
  for(const {label,result:q} of out.done)for(const x of q.rows)if(!x.disabled){
    rows.push([label,x.label,q.best.includes(x)?'达标最低':x.ok?'达标':'未达标',x.delta,x.premium,q.base.total,q.base.peak,x.saved,x.peakGain,
      x.total,x.peak,x.overE,x.overP,x.hours,x.first,x.short,place(x.worse),place(x.senders),x.reasons.join('。'),q.p.coal,q.p.gas,q.p[s.purchase],
      ...Object.keys(W.scopes).map(k=>W.price(x,q.p,k).total-W.price(q.base,q.p,k).total),q.p.energy,q.p.peak,x.saved-q.p.energy,x.peakGain-q.p.peak]);
  }
  rows.push([],['原条件临界价格','单价项目','当前单价','最低成本方案','价格下限','价格上限','下限约束','上限约束','增量计价量','截距（万元）','模型单价上限']);
  for(const [scope,label] of Object.entries(W.scopes)){
    const res=scope===p.scope?initial:W.assess(data,{...p,scope});
    for(const k of priceKeys){
      const b=bands(res,k),head=[label,W.rates[k][0],b.price];
      if(!b.ranges.length)rows.push([...head,'无可行区间']);
      for(const x of b.ranges)rows.push([...head,x.label,x.lo,x.hi,x.lower.join('、')||'非负单价',x.upper.join('、')||'模型上限',x.slope,x.offset,b.cap]);
    }
  }
  rows.push([],['情景','地区','原水电量（亿千瓦时/月）','试算水电量（亿千瓦时/月）','原顶峰（万千瓦）','试算顶峰（万千瓦）']);
  for(const c of out.done)for(const x of c.result.base.water||[])rows.push([c.label,names[x.id],x.before,x.after,x.peak,x.power]);
  rows.push([],['情景','方案','方向','送端原上限（万千瓦）','送端新上限','原计划电力','受限后电力','原送电量（亿千瓦时/月）',
    '受限后送电量','原受入电量','受限后受入电量','受端电力（万千瓦）','窗口少受电量（亿千瓦时）']);
  for(const c of out.done)for(const x of c.result.rows)for(const q of x.changes||[]){
    rows.push([c.label,x.label,names[q.from]+'送粤',q.limit,q.cap,q.power,q.next,q.energy,q.sent,q.received,q.actual,q.arrival,q.lost]);
  }
  rows.push([],['情景','方案','省区','缺口电量（亿千瓦时）','峰值缺口（万千瓦）','较同情景对照电量变化','较同情景对照峰值变化','用煤（万吨标煤）','用气（万立方米）']);
  for(const c of out.done)for(const x of c.result.rows)if(!x.disabled)for(const id of provinces){
    const a=x.zones[id],b=c.result.base.zones[id];
    rows.push([c.label,x.label,names[id],a.total,a.peak,a.total-b.total,a.peak-b.peak,a.used,a.gasUsed]);
  }
  return R.encode(rows.map(row=>row.map(x=>Number.isFinite(x)?+x.toFixed(9):typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x)));
}
const api={csv,fields,areas,routes,buying,criteria,defaults,validate,compact,physical,restrict,context,analyze,bands,values};
if(node)module.exports=api;else root.Robustness=api;
})(typeof window!=='undefined'?window:globalThis);
