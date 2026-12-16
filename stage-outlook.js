/* 第 54—57 轮。复用第 37 轮评分和预测口径，研究假设不改写台账与原方案。 */
(function(root){
'use strict';
const local=typeof module==='object'&&module.exports;
const engine=()=>local?require('./stage-forecast.js'):root.LabStageForecast;
const provinces=['gd','gx','yn','gz','hn'],ids=[...provinces,'cn'];
const titles={54:'回测样本与模型评价',55:'春节错期与首两月用电拆分',56:'气象经济融合与敏感性',57:'分省模型选择与联合需求情景'};
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const select=(k,o)=>check(Object.hasOwn(o,k),'请选择列表内的参数');
const positive=v=>Number.isFinite(v)&&v>0;
const sum=(list,f)=>list.reduce((s,x)=>s+f(x),0);
const map=(list,f)=>Object.fromEntries(list.map(k=>[k,f(k)]));
const pct=(a,b)=>100*(a/b-1);
const nextYear=cut=>Number(cut.slice(0,4))+1;
const ym=(y,m)=>y+'-'+String(m).padStart(2,'0');
const pair=t=>t.endsWith('-02');
const forecastMonths=cut=>{
  check(/^\d{4}-(0[1-9]|1[0-2])$/.test(cut),'请先核对共同统计期');
  const result=[];
  for(let t=cut;t!==nextYear(cut)+'-12';){
    const m=+t.slice(5);t=m===12?ym(nextYear(t),1):ym(nextYear(t)-1,m+1);
    result.push(t);
  }
  return result;
};
const available=(r,id)=>id==='cn'?r.areas.cn.asOf:r.common;
const historyLimit='使用归档资料作历史模拟。缺少逐期初值和完整修订版本，不据此认定实际发布精度。';
const baseInfo='全社会用电量月表、代表站冷暖度日及工业增加值同比，采用已应用的资料版本。';
const noLoss='五省区加总不含另列的西电东送线损。';
const boundary='情景计算不替换正式预测。';
const shifts={cdd:20,hdd:0,iva:0,scope:'all'};
const own=(v,keys)=>map(keys,k=>v[k]);
function defaults(round,r,prior={}){
  if(round===54)return {id:'cn',kind:'single',lead:1,window:12,gate:'period'};
  if(round===55)return {split:'calendar',...map(ids,k=>50)};
  if(round===56)return {...shifts};
  check(round===57,'未知需求专题');
  const months=forecastMonths(r.common);
  return {period:months.find(t=>t.endsWith('-07')&&t.startsWith(nextYear(r.common)+'-'))||months[0],
    source:prior[56]?'linked':'manual',spring:prior[55]?'linked':'calendar',...shifts,...map(provinces,k=>'fusion')};
}
const applied=(p,k)=>{
  check(p&&['all',...ids].includes(p.scope),'尚未取得有效气象经济参数，请先在第 56 轮应用');
  engine().inputs(own(p,['cdd','hdd','iva']));
  return p.scope==='all'||p.scope===k?own(p,['cdd','hdd','iva']):{cdd:0,hdd:0,iva:0};
};
const splitOptions=(p,id)=>{
  check(p&&['calendar','manual','days'].includes(p.split),'请先在第 55 轮确认首两月参数');
  const a={split:p.split,jan:p[id]};
  engine().inputs(a);return a;
};
const within=(x,kind)=>kind==='pair'?pair(x.ym):kind==='summer'?['06','07','08','09'].includes(x.ym.slice(5)):!pair(x.ym);
const periodType=q=>q.residual?'累计差分':pair(q.ym)?'首两月合计':'单月列报';
// 首末时间固定时，先按完整回放确定窗口，再剔除差分。两种评分均不向权重学习传入差分实绩。
function audit(r,p){
  const F=engine();select(p.kind,F.groups);
  const gate=p.gate??'period';select(gate,gates);
  const allow=x=>!exclusion(x,gate);
  check(ids.includes(p.id)&&Number.isInteger(p.lead)&&p.lead>=1&&p.lead<=11&&[3,6,12,24,36].includes(p.window),'请核对地区、提前期和窗口');
  const all=ids.map(id=>{
    const cut=available(r,id),rows=F.replay(r,id,cut);
    return {id,cut,rows,residual:rows.filter(x=>x.residual)};
  });
  const current=all.find(q=>q.id===p.id);
  const horizons=Array.from({length:11},(_,i)=>{
    const lead=i+1,scope=current.rows.filter(x=>x.lead===lead&&within(x,p.kind));
    const fixed=F.ranking(scope.slice(-p.window),lead,p.kind,p.window,allow);
    const rolling=F.ranking(scope,lead,p.kind,p.window,allow);
    return {lead,fixed,rolling};
  });
  return {all,current,horizons,focused:horizons[p.lead-1]};
}
// 第 75—78 轮。只以当次起报时可见的前序误差形成试算，不改变原组合和保供输入。
const gates={period:'统计期（含目标期内起报）',pre:'早于目标首日（含推定日期）',dated:'早于目标首日且两期电量均有日期'};
const observed=x=>x.disclosed&&!!x.originPublished&&!!x.published&&!engine().timingIssue(x);

function exclusion(z,gate){
  if(z.residual)return '累计差分';
  if(!positive(z.actual)||!positive(z.auto))return '目标或组合缺值';
  const timing=engine().timingIssue(z);if(timing)return timing;


  if(gate!=='period'&&!engine().beforeStart(z))return '起报已进入目标期';
  if(gate==='dated'&&!observed(z))return '电量日期不全';
  return '';
}
function validateShadow(rows,gate='period'){
  select(gate,gates);
  const history=[],pools=new Map();
  for(const q of [...rows].sort((a,b)=>a.origin.localeCompare(b.origin)||a.lead-b.lead)){
    const key=q.lead+'-'+(pair(q.ym)?'pair':'single'),pool=pools.get(key)||[];
    // 当前预测不参与自身校正。只用已结束且在起报截止日已知的同提前期检验值。
    const prior=pool.filter(t=>t.origin<q.origin&&t.ym<=q.origin&&t.actualAsOf<=q.asOf).slice(-12);
    const n=prior.length,learned=n>=6;
    let factor=1,low=null,high=null,band=null,covered=null;
    if(learned){
      const logs=prior.map(x=>Math.log(x.actual/x.auto)).sort((a,b)=>a-b);
      const median=(logs[Math.floor((n-1)/2)]+logs[Math.floor(n/2)])/2;
      factor=Math.max(.97,Math.min(1.03,Math.exp(median*n/(n+12))));
      const errors=prior.map(x=>Math.abs(Math.log(x.actual/x.adj))).sort((a,b)=>a-b);
      band=errors[Math.ceil(.8*(n+1))-1];
    }
    const adj=q.auto*factor,reason=exclusion(q,gate);
    if(learned&&positive(adj)){
      low=adj*Math.exp(-band);high=adj*Math.exp(band);
      if(!reason)covered=q.actual>=low&&q.actual<=high;
    }
    const t={...q,preStart:engine().beforeStart(q),reason,learned,prior:prior.map(x=>x.ym),nPrior:n,factor,adj,low,high,covered};
    history.push(t);
    if(!reason){pool.push(t);pools.set(key,pool)}
  }
  return history;
}
function evaluate(rows,lead,kind){
  const F=engine(),available=rows.filter(x=>x.lead===lead&&within(x,kind));
  const eligible=available.filter(x=>!x.reason),last=eligible.slice(-6);
  const raw=F.score(last,'auto'),adjusted=F.score(last,'adj');
  const gain=last.length?raw.wape-adjusted.wape:null;
  const bands=last.filter(x=>x.covered!=null),miss=bands.filter(x=>!x.covered);
  const coverage=bands.length?100*(1-miss.length/bands.length):null;
  const verdict=!last.length?'无可比期':last.length<6||bands.length<6?'样本不足':Math.abs(gain)<1e-8?'持平':gain>0?'下降':'上升';
  return {lead,eligible:eligible.length,last,raw,adjusted,gain,bands:bands.length,miss:miss.length,coverage,verdict};
}
function review(all,p){
  const gate=p.gate??'period';
  const library=all.map(series=>{
    const rows=validateShadow(series.rows,gate);
    const cells=Array.from({length:11},(_,k)=>evaluate(rows,k+1,p.kind));
    return {id:series.id,rows,cells,pick:cells[p.lead-1]};
  });
  const current=library.find(x=>x.id===p.id);
  const cells=library.flatMap(x=>x.cells);
  const tally=map(['下降','上升','持平','样本不足','无可比期'],v=>cells.filter(x=>x.verdict===v).length);
  return {library,current,tally,gate};
}
function auditDisplay(all,p){
  const {ui,names,groups,period}=engine(),{fmt,change,metric,table,panel,fold,note,alert}=ui;
  const {library,current,tally,gate}=review(all,p);
  const intro=names[p.id]+'提前 '+p.lead+' 期',scope=groups[p.kind],pick=current.pick;
  const fields=['地区','回放组数','差分单列','两期电量有日期','目标首日前（含推定）','首日前且两期有日期','筛选后'];
  const counts=library.map(x=>{
    const reported=x.rows.filter(q=>!q.residual),n=reported.filter(observed).length;
    return [names[x.id],x.rows.length,x.rows.length-reported.length,n,reported.filter(q=>!exclusion(q,'pre')).length,
      reported.filter(q=>!exclusion(q,'dated')).length,x.rows.filter(q=>!q.reason).length];
  });
  counts.push(['合计',...fields.slice(1).map((_,i)=>sum(counts,x=>x[i+1]))]);
  const comparison=['地区','提前期','可比期','留出期','校正期','原组合 WAPE（%）','校正 WAPE（%）','改善（百分点）','校正误差','区间覆盖率（%）','区间外期数'];
  const summary=(id,x)=>[names[id],x.lead,x.eligible,x.last.length,x.bands,x.raw.wape,x.adjusted.wape,x.gain,x.verdict,x.coverage,x.miss];
  const show=([a,b,c,d,e,f,g,h,i,j,k])=>[a,b,c,d,e,fmt(f,3),fmt(g,3),change(h,3),i,fmt(j,1),e?k:'—'];
  const label=x=>x.reason||(!x.learned?'历史不足，沿用基准':x.covered?'区间内':x.actual<x.low?'实际低于下限':'实际高于上限');
  const detail=['起报期','资料可用日','日期依据','目标期','校正样本','原组合','校正值','实绩','校正误差','下限','上限','复核'];
  const example=x=>[period(x.origin),x.asOf,x.disclosed?'电量台账':'次月末推定',period(x.ym),x.nPrior,fmt(x.auto),fmt(x.adj),fmt(x.actual),change(x.adj-x.actual),fmt(x.low),fmt(x.high),label(x)];
  const scopeText='滚动留出按'+scope+'、'+gates[gate]+'筛选。每个地区、每个提前期取最近至多六个可比目标期。';
  const boundaryText='补录目标按版内最早可追溯值评分。已进入目标期的回放不能视为月前预测。日期仅核对用电月表，气象与工业数据缺少完整逐期初值。经验区间不保证未来覆盖率。校正仅作对照，不用于第 57 轮。';
  const statement='全国与五省区共 66 个地区与提前期组合，其中 '+tally['下降']+' 个误差下降、'+tally['上升']+' 个上升、'+tally['持平']+' 个持平、'+tally['样本不足']+' 个样本不足、'+tally['无可比期']+' 个无可比期。';
  const after=pick.last.filter(x=>!x.preStart).length,missing=pick.last.filter(x=>!observed(x)).length;
  const result=pick.last.length?intro+'滚动留出 '+pick.last.length+' 期，原组合 WAPE 为 '+fmt(pick.raw.wape,3)+'%，校正后为 '+fmt(pick.adjusted.wape,3)+'%，'+
    (pick.verdict==='样本不足'?'有效校正期不足，暂不判断改进。':'误差'+pick.verdict+'。')+(after?'按资料可用日判断，'+after+' 期起报时已进入目标期。':'')+(missing?'有 '+missing+' 期缺电量日期，以次月末推定。':''):
    intro+'没有符合时间要求的可比目标期。';
  const worst=pick.last.filter(x=>x.covered===false).sort((a,b)=>Math.abs(b.adj-b.actual)-Math.abs(a.adj-a.actual))[0];
  const next=worst?alert(period(worst.ym)+' 实绩'+(worst.actual<worst.low?'低于下限':'高于上限')+'，偏离校正值 '+fmt(Math.abs(worst.actual-worst.adj))+' 亿千瓦时。建议先查当期实绩修订、起报时可用的气象资料和工业信号，不直接作因果判断。'):'';
  const html=panel('第 75 轮 · 起报资料何时可用',
    note('全量回放按“'+gates[gate]+'”核对时间。目标期首日对 1—2 月取 1 月 1 日。电量资料缺发布日期时按次月最后一天推定，推定日期不作发布凭证。')+
    table(fields,counts)+note('上表含全部提前期和统计类型。“筛选后”剔除差分目标及日期矛盾。本页固定窗口、最近可比期和滚动留出执行同一起报条件。原组合逐期权重仍按各次起报时可见的历史误差确定。'))+
    panel('第 76 轮 · 逐次起报的偏差校正',
      note('每次仅看本地区、同提前期、同统计类型在起报时已知的最近 12 期组合误差。用实绩相对原组合的对数比中位数校正，乘以样本数与“样本数加 12”之比后转回电量，校正幅度限制在 ±3%。不到 6 期沿用原组合。')+
      note(scopeText+'首两月合计单独学习，夏季筛选仅用于评价。校正和原组合比较同一批目标期。'+boundaryText))+
    panel('第 77 轮 · 分省区与分提前期留出检验',
      note(result)+table(comparison,library.map(x=>show(summary(x.id,x.pick))))+
      fold(names[p.id]+'全部提前期',table(comparison,current.cells.map(x=>show(summary(current.id,x)))))+
      note('改善量为原组合 WAPE 减校正 WAPE，正值表示下降。留出不足 6 期或并非每期都能校正时只列误差，不判定优劣。'+statement))+
    panel('第 78 轮 · '+intro+'的误差区间核对（亿千瓦时）',
      (pick.last.length?table(detail,pick.last.map(example)):alert('本组没有可比记录，未回退到其他地区或提前期。可增加提前期或另选起报时间条件。'))+
      (pick.bands?note('目标覆盖率 80%，'+pick.bands+' 期具有可计算区间，实际覆盖 '+fmt(pick.coverage,1)+'%，区间外 '+pick.miss+' 期。'):
      note('本组没有可核对的区间。少于 6 个已知历史误差时不生成区间。'))+
      next+note('校正误差按校正值减实绩计算。将当时已知的前序样本外绝对对数误差排序，取“样本数加 1”乘 80% 向上取整对应的位次，围绕当次校正值生成上下限。导出核对表可逐行检查历史月份和时间条件。'));
  const metrics=[metric(intro+'留出样本',pick.last.length,'期'),metric(intro+'可校正样本',pick.bands,'期')];
  if(pick.last.length)metrics.push(metric(intro+'基准 WAPE',pick.raw.wape,'%'),metric(intro+'偏差校正 WAPE',pick.adjusted.wape,'%'),metric(intro+'WAPE 改善',pick.gain,'个百分点'));
  if(pick.bands)metrics.push(metric(intro+'80%区间覆盖率',pick.coverage,'%'),metric(intro+'区间外目标',pick.miss,'期'));
  const shape=['地区','起报期','资料截止日','起报日期依据','目标期','目标首日','目标首日前','目标资料日期','目标资料日期依据','提前期','统计类型','筛选结果','本组留出','实绩或差分','原组合','校正试算','校正误差','校正比例（%）','经验下限','经验上限','区间核对','校正样本数','校正学习月份','原组合学习月份','工业拟合末期','工业信号期',...engine().replayColumns];
  const csv=[['滚动留出',scopeText],['边界',boundaryText],['统计',statement],fields,...counts,[],comparison,
    ...library.flatMap(x=>x.cells.map(c=>summary(x.id,c))),[],shape];
  for(const {id,rows,cells} of library){
    const kept=new Set(cells.flatMap(x=>x.last));
    for(const x of rows)csv.push([names[id],x.origin,x.asOf,x.disclosed?'列报':'推定',x.ym,x.start,x.preStart?'是':'否',x.actualAsOf,x.published?'列报':'推定',
      x.lead,periodType(x),x.reason||'可参与对应组',kept.has(x)?'是':'否',x.actual,x.auto,x.adj,x.reason?null:x.adj-x.actual,x.learned?100*(x.factor-1):null,
      x.low,x.high,label(x),x.nPrior,x.prior.join('、'),x.learnMonths.join('、'),x.fitEnd||'',x.industrialEnd||'',...engine().replayCells(x)]);
  }
  csv.push([],...engine().specification);
  return {html,csv,metrics,result,limits:scopeText+boundaryText};
}
function render54(r,p){
  const F=engine(),{methods,names,groups,period}=F;
  const {metric,note,fold,fmt,cards,panel,table,alert}=F.ui;
  const {all,current,horizons,focused:{fixed,rolling}}=audit(r,p);
  const shadow=auditDisplay(all,p),gate=p.gate??'period',criterion=gates[gate];
  const n=sum(all,z=>z.rows.length),rem=sum(all,z=>z.residual.length);
  const windowName=a=>a.rows.length?period(a.rows[0].ym)+' 至 '+period(a.rows.at(-1).ym):'无可比观测';
  const best=a=>a.winners.map(k=>methods[k]).join('、')||'样本不足，暂不优选';
  const span=a=>[a.rows.length,best(a),a.winners.length?fmt(a.ranked[0].wape,4):'—'];
  const head=['提前期','固定窗口期数','固定窗口最低误差方法','WAPE（%）','可比期数','最近可比期最低误差方法','WAPE（%）'];
  const matrix=horizons.map(z=>[z.lead,...span(z.fixed),...span(z.rolling)]);
  const removed=all.flatMap(z=>z.residual.map(x=>[names[z.id],period(x.origin),period(x.ym),x.lead,x.actual,x.published||'待核']));
  const h1=['地区','起报期','目标期','提前期','累计差分（亿千瓦时）','归档日期'];
  const kHead=['方法','固定窗口 WAPE（%）','最近可比期 WAPE（%）','最近可比期偏差（%）'];
  const values=rolling.ranked.map(z=>[methods[z.key],fixed.ranked.find(t=>t.key===z.key).wape,z.wape,z.bias]);
  const sel=new Set(rolling.rows),fixedRows=new Set(fixed.rows);
  const body=cards([['全国及五省区回放',n,'组起报与目标期'],['推算值单列',rem,'组 · 不计评分或权重'],['具备列报值',n-rem,'组 · 含首两月合计'],[names[p.id]+'选中样本',rolling.rows.length,'期 · 提前 '+p.lead+' 期']])+
    panel(names[p.id]+' · '+groups[p.kind]+' · 提前 '+p.lead+' 期',
      note('本页统一按“'+criterion+'”筛选。固定窗口先截取最近 '+p.window+' 个目标期，再剔除差分、日期不符及模型缺项，保留 '+windowName(fixed)+' 中的 '+fixed.rows.length+' 期。最近可比期先剔除，再向前补足至多 '+p.window+' 期，覆盖 '+windowName(rolling)+'。')+
      table(kHead,values.map(([k,...v])=>[k,...v.map(x=>fmt(x,4))]))+
      (rolling.winners.length?note('最近可比期内最低误差方法为'+best(rolling)+'。样本增减可改变排序，不能将不同窗口的误差下降解释为模型改进。'):alert('共同样本不足 6 期，暂不优选。首两月合计不能衡量 1 月、2 月的单月误差。'))+
      note('WAPE 用全部绝对误差之和除以实绩合计。偏差为预测合计相对实绩合计的变化，正值表示高估。'))+
    F.methodReview(rolling.rows)+
    panel('提前 1—11 期的排序变化',table(head,matrix)+note('跨过 1—2 月合计只算一期。两列均使用剔除差分目标后的学习权重。只比较六种方法均有预测的目标期。'))+
    panel('全量回放范围',table(['地区','截止期','回放组合','累计差分','单月列报','首两月合计'],all.map(q=>[names[q.id],q.cut,q.rows.length,q.residual.length,q.rows.filter(x=>!x.residual&&!pair(x.ym)).length,q.rows.filter(x=>!x.residual&&pair(x.ym)).length]))+
      (removed.length?fold('展开全部累计差分目标',table(h1,removed)):'')+note('差分目标按全年累计减前 11 月累计还原。同一目标月对应多个起报期。保留这些组合用于追溯，已知差分值仍可作模型基数。'+historyLimit));
  const csv=[head,...matrix,[],kHead,...values,[],h1,...removed,[],['地区','起报期','目标期','类型','提前期','首末时间固定入选','最近可比期入选','目标值','权重样本','权重学习末期',...Object.values(methods)],
    ...current.rows.map(x=>[names[p.id],x.origin,x.ym,periodType(x),x.lead,fixedRows.has(x)?'是':'否',sel.has(x)?'是':'否',x.actual,x.n,x.learnEnd||'',...Object.keys(methods).map(k=>x[k])])];
  return {body:body+shadow.html,csv:[...csv,[],...shadow.csv],summary:'按“'+criterion+'”筛选，'+names[p.id]+'提前 '+p.lead+' 期，'+groups[p.kind]+'固定窗口有 '+fixed.rows.length+' 期可比，向前选取后有 '+rolling.rows.length+' 期。'+(rolling.winners.length?'最低误差方法为'+best(rolling)+'，WAPE 为 '+fmt(rolling.ranked[0].wape,4)+'%。':'样本不足，暂不优选。')+' '+shadow.result,
    metrics:[metric('全国及五省区回放',n,'组'),metric('差分目标单列',rem,'组'),metric('当前可比样本',rolling.rows.length,'期'),...rolling.ranked.filter(q=>Number.isFinite(q.wape)).map(q=>metric(methods[q.key]+' WAPE',q.wape,'%')),...shadow.metrics],
    source:baseInfo+names[p.id]+'截至 '+current.cut+'。',limits:'累计差分不计评分及组合权重学习。'+historyLimit+shadow.limits};
}
// 滚动核对历史 1 月份额，每年只使用此前可分月的春节样本。总电量保持不变。
function spring(r,p){
  const F=engine();
  const rows=ids.map(id=>{
    const cut=available(r,id),target=ym(nextYear(cut),2);
    const opts=splitOptions(p,id),forecast=F.predict(r,id,cut,opts,true);
    const q=forecast.rows.find(x=>x.ym===target);
    check(positive(q?.detail?.value),'首两月缺基数，请核对'+F.names[id]+'用电台账');
    const d=F.snapshot(r,id,cut,true),calendar=F.share(r,d,target,{split:'calendar'}),natural=F.share(r,d,target,{split:'days'});
    const years=d.cl.spring.filter(z=>z.year+'-02'<=cut&&(!z.published||z.published<=d.date)&&positive(z.jan)&&positive(z.feb)).sort((a,b)=>a.year-b.year);
    const tests=years.slice(3).map(z=>{
      const past={...d,cut:ym(z.year-1,12),date:ym(z.year-1,12)+'-31'},when=ym(z.year,2);
      const calendars={source:{climate:{festivals:{[z.year]:[z.date]}}}};
      const pred=F.share(calendars,past,when,{split:'calendar'});
      const byDays=F.share(calendars,past,when,{split:'days'}),actual=z.jan/(z.jan+z.feb);
      return {year:z.year,n:pred.n,date:z.date,actual,pred:pred.ratio,byDays:byDays.ratio};
    });
    const total=q.detail.value,jan=total*q.split.ratio;
    return {id,cut,method:q.method,date:q.split.festival||'未收录',years,tests,share:q.split,total,jan,feb:total-jan,
      neutral:calendar.ratio,natural:natural.ratio,change:jan-total*calendar.ratio};
  });
  const local=rows.filter(x=>x.id!=='cn');
  const total=sum(local,z=>z.total),jan=sum(local,z=>z.jan);
  return {rows,total,jan,feb:total-jan,change:sum(local,z=>z.change)};
}
function render55(r,p){
  const {names,methods,ui}=engine(),{metric,panel,table,note,fmt,cards,change,bars,fold}=ui;
  const x=spring(r,p),year=nextYear(r.common);
  const head=['地区','春节','首两月合计','1 月','2 月','1 月占比（%）','1 月较春节法增减','采用依据'];
  const lines=x.rows.map(z=>[names[z.id],z.date,z.total,z.jan,z.feb,z.share.ratio*100,z.change,z.share.basis]);
  const head2=['地区','历年样本数','自然日 1 月占比（%）','春节法 1 月占比（%）','可回放年数','自然日误差（百分点）','春节法误差（百分点）','总量模型'];
  const rows=x.rows.map(z=>{
    const error=k=>z.tests.length?100*sum(z.tests,a=>Math.abs(a[k]-a.actual))/z.tests.length:null;
    return [names[z.id],z.years.length,z.natural*100,z.neutral*100,z.tests.length,error('byDays'),error('pred'),methods[z.method]];
  });
  const head3=['地区','春节','此前样本','1 月实际占比（%）','自然日（%）','春节法（%）'];
  const years=x.rows.flatMap(z=>z.tests.map(t=>[names[z.id],t.date,t.n,t.actual*100,t.byDays*100,t.pred*100]));
  const metrics=[metric('1—2 月合计',x.total),metric('1 月',x.jan),metric('2 月',x.feb),metric('1 月相对春节法变化',x.change)];
  const limits='首两月合计按中性气象经济假设计算，拆分不改变总量。历史分月样本少，误差只衡量份额。'+noLoss;
  const body=cards(metrics.map(q=>[q.name,fmt(q.value),q.unit]))+
    panel(year+' 年首两月分配（亿千瓦时）',table(head,lines.map(([k,d,a,b,c,e,f,g])=>[k,d,fmt(a),fmt(b),fmt(c),fmt(e),change(f),g]))+
      note('春节法按节前 8 天至节后 12 天在 1 月的分布估计份额。缺日期或不足三个历史样本时按天数分配。手动模式可逐省调整。五省区不与全国相加。')+
      bars(x.rows.filter(z=>z.id!=='cn').map(z=>[names[z.id],z.change]),'1月相对春节法的电量变化（亿千瓦时）')+
      note('图中正值为转入 1 月的电量，2 月等额调减。'+limits))+
    panel('历年分月实绩能支持多精细的判断',table(head2,rows.map(([k,n,a,b,t,c,d,m])=>[k,n,fmt(a),fmt(b),t,fmt(c),fmt(d),m]))+
      note('用各年之前的样本估计该年 1 月份额，至少需要 3 个更早年份。误差为份额的平均绝对偏差。全国与分省各用本地资料的最新可比期，不能据此推断合计用电量精度。')+
      (years.length?fold('查看分年拆分回放',table(head3,years.map(([k,d,n,...a])=>[k,d,n,...a.map(v=>fmt(v))]))):''));
  return {body,metrics,limits,csv:[head,...lines,[],head2,...rows,[],head3,...years],
    summary:year+' 年首两月五省区合计 '+fmt(x.total)+' 亿千瓦时，其中 1 月 '+fmt(x.jan)+' 亿千瓦时、2 月 '+fmt(x.feb)+' 亿千瓦时。1 月比春节法变化 '+change(x.change)+' 亿千瓦时。',
    source:baseInfo+'归档春节日期及首两月分月实绩。五省区截至 '+r.common+'，全国截至 '+available(r,'cn')+'。'};
}
// 各算一次基准、只调天气、只调工业与同时调节。交互项保留，避免两项重复解释。
function sensitivity(r,p){
  const F=engine();
  const rows=ids.map(id=>{
    const a=applied(p,id),cut=available(r,id),year=nextYear(cut);
    const run=shocks=>F.predict(r,id,cut,shocks,true);
    const base=run({}),weather=run({...a,iva:0}),economy=run({iva:a.iva}),both=run(a);
    const months=both.rows.flatMap((x,i)=>{
      const list=[base,weather,economy,both].map(v=>v.rows[i]);
      check(list.every(t=>t?.ym===x.ym&&positive(t.detail.value)&&t.method===x.method),'四组预测可比性不足，请核对台账');
      return (pair(x.ym)?[x.ym.slice(0,4)+'-01',x.ym]:[x.ym]).map(month=>{
        const ratio=x.split?(month.endsWith('-01')?x.split.ratio:1-x.split.ratio):1;
        const [b,w,e,q]=list.map(t=>t.detail.value*ratio);
        return {month,method:x.method,base:b,met:w-b,iva:e-b,joint:q-w-e+b,delta:q-b,result:q};
      });
    });
    const remaining=months.filter(t=>t.month.startsWith(year+'-'));
    check(remaining.length===12,'次年预测月份不完整，请核对同期基数');
    const total=map(['base','met','iva','joint','delta','result'],k=>sum(remaining,x=>x[k]));
    return {id,cut,year,months,total,applied:a,station:base.station,lag:base.lag,fit:base.trained.fullFit||base.trained.climateFit};
  });
  const local=rows.filter(x=>x.id!=='cn');
  const months=local[0].months.map((x,i)=>({month:x.month,...map(['base','met','iva','joint','delta','result'],k=>sum(local,z=>z.months[i][k]))}));
  const total=map(['base','met','iva','joint','delta','result'],k=>sum(local,z=>z.total[k]));
  return {rows,months,total};
}
function render56(r,p){
  const {names,methods,ui}=engine(),{metric,note,panel,fold,table,cards,bars,fmt,change,alert}=ui;
  const x=sensitivity(r,p),a=x.total,y=nextYear(r.common);
  const head=['地区','年度','基准电量','仅调整气象','仅调整工业','交互项','净变化','情景电量'];
  const raw=v=>[v.base,v.met,v.iva,v.joint,v.delta,v.result];
  const display=v=>[fmt(v.base),change(v.met),change(v.iva),change(v.joint,4),change(v.delta),fmt(v.result)];
  const h2=['地区','代表站','工业资料期','样本数','制冷系数','采暖系数','工业系数','降级统计月'];
  const data=x.rows.map(z=>[names[z.id],z.station,z.lag?.ym||'未获取',z.fit?.n||0,...[0,1,2].map(i=>z.fit?.beta[i]??null),z.months.filter(t=>t.method!=='fusion').length]);
  const warnings=data.filter(z=>z[7]>0).map(z=>z[0]);
  const scope=p.scope==='all'?'五省区和全国':names[p.scope];
  const summary=scope+'采用制冷度日偏移 '+change(p.cdd)+'、采暖度日偏移 '+change(p.hdd)+' ℃·日/月，工业增加值增速偏移 '+change(p.iva)+' 个百分点。';
  const area=p.scope==='cn'?x.rows.find(z=>z.id==='cn'):null,focus=area?.total||a,unit=area?'全国':'五省区合计',year=area?.year||y;
  const metrics=[metric(unit+'基准',focus.base),metric('气象单独影响',focus.met),metric('工业单独影响',focus.iva),metric('交互项',focus.joint),metric('净变化',focus.delta),metric(unit+'情景',focus.result)];
  const limits='制冷假设仅作用于 6—9 月，采暖假设仅作用于 12 月和首两月。工业信号随提前期衰减。回归反映历史相关性。'+noLoss;
  const months=area?.months||x.months;
  const body=cards([['基准电量',fmt(focus.base),year+' 年 · '+unit],['情景电量',fmt(focus.result),'亿千瓦时'],['净变化',change(focus.delta),'亿千瓦时'],['相对变化',change(pct(focus.result,focus.base),3),'% · 相对基准']])+
    panel('同一模型四组试算（亿千瓦时）',note(summary)+table(head,x.rows.map(z=>[names[z.id],z.year,...display(z.total)]).concat([['五省区合计',y,...display(a)]]))+
      note('对照采用此前十年同期平均冷暖度日及最近可用工业信号。净变化等于气象单独影响、工业单独影响和交互项之和。'+limits)+
      (warnings.length?alert(warnings.join('、')+'部分月份未获得完整融合条件，按可用资料改用气象或趋势模型。'):'')+
      (p.scope==='cn'?alert('全国假设不分摊到五省区，若用于保供推演请改选省区或全范围。'):''))+
    panel(unit+'逐月变化（亿千瓦时）',bars(months.map(z=>[z.month,z.delta]),'相对基准变化')+table(['月份',...head.slice(2)],months.map(t=>[t.month,...display(t)])))+
    fold('核对工业时点和估计系数',table(h2,data.map(([k,s,t,n,c,h,i,m])=>[k,s,t,n,fmt(c,4),fmt(h,4),fmt(i,4),m]))+
      note('系数以日均用电量对数同比的百分点计，分别对应 1 个冷暖度日或 1 个工业增速百分点。零系数表示样本中未识别稳定正向影响，空栏表示缺少估计条件。'));
  return {body,metrics,limits,csv:[head,...x.rows.map(z=>[names[z.id],z.year,...raw(z.total)]),['五省区合计',y,...raw(a)],[],h2,...data,[],['地区','月份','模型',...head.slice(2)],...x.rows.flatMap(z=>z.months.map(t=>[names[z.id],t.month,methods[t.method],...raw(t)]))],
    summary:summary+year+' 年'+unit+'用电量比基准变化 '+change(focus.delta)+' 亿千瓦时，其中气象单独影响 '+change(focus.met)+' 亿千瓦时，工业单独影响 '+change(focus.iva)+' 亿千瓦时。',
    source:baseInfo+'五省区截至 '+r.common+'，全国截至 '+available(r,'cn')+'。偏移量为研究假设。'};
}
function joint(r,p,prior={}){
  const F=engine();
  check(forecastMonths(r.common).includes(p.period),'所选月份已不在当前预测范围内');
  check(['linked','manual'].includes(p.source)&&['linked','calendar'].includes(p.spring),'请选择参数来源');
  const settings=p.source==='linked'?prior[56]:p;
  check(settings&&settings.scope!=='cn','请在第 56 轮应用有效的分省参数，或改为本页设置。全国假设不分摊到五省区。');
  if(p.spring==='linked')check(prior[55],'请在第 55 轮应用有效的首两月参数，或改为春节法。');
  const target=p.period.replace(/-01$/,'-02');
  const date=r.edition==='base'?r.source.monthly.sourceUpdated:r.edition==='latest'?'9999-12-31':r.edition;
  const monthRatio=z=>!z.split?1:p.period.endsWith('-01')?z.split.ratio:1-z.split.ratio;
  const rows=provinces.map(id=>{
    const met=applied(settings,id),split=p.spring==='linked'?splitOptions(prior[55],id):{split:'calendar'};
    const method=p[id];select(method,F.methods);
    const future=options=>F.predict(r,id,r.common,options,true).rows.find(z=>z.ym===target);
    const base=future({}),adjusted=future({...met,...split});
    check(base&&adjusted,'缺少'+F.names[id]+'同期基数');
    const history=F.replay(r,id,r.common);
    const rank=F.ranking(history,base.lead,pair(target)?'pair':'single',12);
    const learned=F.combine(base,history,date),pool=Object.keys(learned.weights);
    const value=x=>method==='auto'?sum(pool,k=>x[k]*learned.weights[k]):x[method];
    check(method!=='auto'||pool.every(k=>positive(adjusted[k])),'基准与情景的组合候选不一致，请更换模型');
    const u=value(base),v=value(adjusted);
    check(positive(u)&&positive(v),F.names[id]+'所选模型缺少估计条件，请选择趋势法或分步滚动组合');
    // 对照和情景使用同一预测方法和权重。首两月拆分变化另列，避免重复计算。
    const b=u*monthRatio(base),a=v*monthRatio(adjusted),shock=(v-u)*monthRatio(base);
    const changed=v*(monthRatio(adjusted)-monthRatio(base));
    return {id,lead:base.lead,method,rank,learned,met,share:monthRatio(adjusted),base:b,adjusted:a,shock,changed,delta:a-b,pct:pct(a,b)};
  });
  const total=map(['base','adjusted','shock','changed','delta'],k=>sum(rows,x=>x[k]));
  total.pct=pct(total.adjusted,total.base);
  const demand={period:p.period,...map(['pct','base','adjusted'],key=>Object.fromEntries(rows.map(z=>[z.id,z[key]])))};
  return {rows,demand,total,settings,split:pair(target)?(p.spring==='linked'?prior[55].split:'calendar'):null};
}
function render57(r,p,prior){
  const {ui,names,methods}=engine(),{metric,note,table,panel,bars,fmt,change,cards,alert,fold}=ui;
  const {rows,demand,total,settings,split}=joint(r,p,prior);
  const raw=z=>[z.base,z.shock,z.changed,z.adjusted,z.delta,z.pct];
  const display=z=>[fmt(z.base),change(z.shock,3),change(z.changed,3),fmt(z.adjusted),change(z.delta,3),change(z.pct,3)];
  const head=['地区','模型','基准电量','气象经济影响','拆分影响','情景电量','增减电量','较基准（%）'];
  const h2=['地区','提前期','共同样本','最低误差方法','所选方法 WAPE（%）','组合样本数','组合学习末期'];
  const selected=rows.map(z=>[names[z.id],z.lead,z.rank.rows.length,z.rank.winners.map(k=>methods[k]).join('、')||'样本不足',
    z.rank.ranked.find(q=>q.key===z.method).wape,z.learned.n,z.learned.learnEnd||'—']);
  const weights=Object.keys(methods).filter(k=>k!=='auto'),h3=['地区',...weights.map(k=>methods[k]+'（%）')];
  const weightRows=rows.map(z=>[names[z.id],...weights.map(k=>100*(z.learned.weights[k]||0))]);
  const label=settings.scope==='all'?'五省区':names[settings.scope];
  const assume=label+'制冷、采暖度日相对常年分别偏移 '+change(settings.cdd)+'、'+change(settings.hdd)+' ℃·日/月，工业增速偏移 '+change(settings.iva)+' 个百分点。';
  const splitMode={calendar:'春节法',manual:'手动份额',days:'自然日'};
  const source=baseInfo+'共同截止期 '+r.common+'。'+(p.source==='linked'?'沿用第 56 轮。':'采用本页假设。')+assume+
    (split?'首两月按'+splitMode[split]+'分配，基准采用春节法。':'');
  const limits=noLoss+'相对当月基准的变化不代表同比或最高负荷变化。只向相同月份的保供推演提供电量变化，勿重复施加高温等冲击。'+historyLimit;
  const metrics=[metric('基准电量',total.base),metric('情景电量',total.adjusted),metric('情景增量',total.delta),metric('合计相对变化',total.pct,'%'),
    ...rows.map(z=>metric(names[z.id]+'相对变化',z.pct,'%'))];
  const body=cards(metrics.slice(0,4).map((q,i)=>[q.name,i<2?fmt(q.value):change(q.value,3),q.unit]))+
    panel(p.period+' · 分省月电量（亿千瓦时）',note(source)+
      table(head,rows.map(z=>[names[z.id],methods[z.method],...display(z)]).concat([['五省区合计','按电量汇总',...display(total)]]))+
      bars(rows.map(z=>[names[z.id],z.pct]),'较基准变化（%）')+
      note('气象经济影响按基准月份额计算，拆分影响按情景合计电量分摊。两者相加等于本月增减。上年同期、近六期趋势、趋势与基数修正不响应气象和工业偏移，气象法只响应冷暖偏移。')+
      alert(limits))+
    panel('按同一提前期核对模型表现',table(h2,selected.map(([k,l,n,a,e,m,t])=>[k,l,n,a,fmt(e,3),m,t]))+
      note('用同口径最近至多 12 个可比目标期评价各模型。1—2 月只比较合计。少于 6 期不推荐模型，超过第 11 个提前期没有本轮回测依据。所选方法可独立调整，不随样本排序自动更换。')+
      fold('分步组合权重（仅选择组合时生效）',table(h3,weightRows.map(([k,...v])=>[k,...v.map(x=>fmt(x))]))+
        note('只用起报时可取得的历史误差，少于六个同口径样本时对可用模型等权。情景沿用基准权重。')));
  const csv=[head,...rows.map(z=>[names[z.id],methods[z.method],...raw(z)]),['五省区合计','按电量汇总',...raw(total)],[],h2,...selected,[],h3,...weightRows,[],
    ['地区','制冷度日偏移','采暖度日偏移','工业增速偏移','当月占首两月比例（%）'],...rows.map(z=>[names[z.id],z.met.cdd,z.met.hdd,z.met.iva,split?z.share*100:''])];
  return {body,metrics,source,limits,csv,demand,
    summary:p.period+' 五省区试算电量 '+fmt(total.adjusted)+' 亿千瓦时，较同月基准变化 '+change(total.delta)+' 亿千瓦时，变动幅度 '+change(total.pct,3)+'%。'};
}
function fields(round,r,p){
  const {ui,names,methods,groups}=engine(),{row,note,option,number}=ui;
  const choose=(k,title,values)=>option(k,title,values,p[k]);
  if(round===54)return row([choose('id','核对地区',map(ids,k=>names[k])),choose('kind','目标期类型',groups),
    choose('lead','提前统计期数',map(Array.from({length:11},(_,i)=>i+1),i=>i+' 期')),
    choose('window','排名最多比较期数',map([3,6,12,24,36],i=>i+' 期')),choose('gate','排名与留出起报条件',gates)]);
  if(round===55)return row([choose('split','首两月分配',{calendar:'春节影响日',days:'按自然日',manual:'分省手动份额'})])+
    note('下列 1 月占比仅在手动模式下生效。选择其他方式时保留输入。')+
    row(ids.map(id=>number(id,names[id]+' 1 月占比（%）',p[id],35,65)));
  const weather=row([choose('scope','调整范围',round===56?{all:'全国和五省区',...map(ids,k=>names[k])}:{all:'五省区',...map(provinces,k=>names[k])}),
    number('cdd','制冷度日偏移（℃·日/月）',p.cdd,-300,300),number('hdd','采暖度日偏移（℃·日/月）',p.hdd,-300,300),
    number('iva','工业增速偏移（百分点）',p.iva,-20,20)]);
  const hint=note('默认增加 20 ℃·日/月制冷度日，仅作教学试算。6—9 月调整制冷，12 月及 1—2 月调整采暖。各项偏移设为零可查看中性基准。');
  if(round===56)return hint+weather;
  return row([choose('period','推演月份',map(forecastMonths(r.common),t=>t)),
    choose('source','气象经济条件',{manual:'本页设置',linked:'沿用已应用的第 56 轮'}),
    choose('spring','首两月分配',{calendar:'春节影响日',linked:'沿用已应用的第 55 轮'})])+
    row(provinces.map(k=>choose(k,names[k]+'模型',methods)))+
    note('选择“本页设置”时才使用下列输入。沿用第 56 轮时请在下方结果中核对实际使用的条件。')+weather+hint;
}
function build(round,r,p,prior={}){
  const {esc}=engine().ui;
  const state=own(p,Object.keys(defaults(round,r,prior)));
  if(round===54)state.gate??='period';
  if(round===57){check(['all',...provinces].includes(state.scope),'请选择五省区范围');applied(state,'gd')}
  const output=round===54?render54(r,state):round===55?render55(r,state):round===56?render56(r,state):render57(r,state,prior);
  const controls=fields(round,r,state),params=JSON.stringify(state);
  if(output.demand)state.demand=output.demand;
  const title=titles[round],{metrics,summary,limits,source}=output;
  const report={title,summary,metrics,limits,source};
  const csv=[[title],['采用资料',source],['使用边界',limits],['试算参数',params],[],...output.csv];
  const submit=round===57?'应用并传至供需推演':'应用并加入简报素材';
  const html='<form class="lr-section" data-so-form><h3>'+esc(title)+'</h3>'+controls+
    '<div class="lr-actions"><button class="lr-primary" type="submit">'+submit+'</button>'+
    '<button type="button" data-so="preview">仅重算预览</button><button type="button" data-so="csv">导出核对表</button>'+
    '<button type="button" data-so="reset">恢复初值</button></div>'+
    '<p class="lr-note" role="status" data-so-status></p></form>'+output.body;
  return {state,report,csv,html};
}
async function mount(host,ctx){
  if(!engine()&&root.LabEnsureScripts)await root.LabEnsureScripts(['stage-forecast.js']);
  check(engine()?.ui,'预测模块暂未就绪，请核对本地版本');
  const {r}=await ctx.research();
  if(host.isConnected===false)return;
  const round=ctx.round,prior={};
  if(round===57)for(const key of [55,56]){
    const saved=ctx.get(key),receipt=ctx.results?.(true)?.[key];
    if(saved&&receipt&&!receipt.stale&&(key!==56||saved.scope!=='cn'))prior[key]=saved;
  }
  const initial=defaults(round,r,prior),saved=ctx.get(round);
  const nav='<nav class="lr-actions">'+[37,54,55,56,57,58].filter(k=>k!==round).map(k=>ctx.link(k,titles[k]||(k===37?'分省滚动回测':'转入供需推演'))).join(' ')+'</nav>';
  function paint(result,msg){
    host.innerHTML=result.html+nav;
    const form=host.querySelector('[data-so-form]');
    if(!form)return;
    const status=form.querySelector('[data-so-status]');
    const say=(t,error=false)=>{status.className=error?'lr-alert':'lr-note';status.textContent=t};
    let dirty=false;
    say(msg);
    form.oninput=form.onchange=()=>{dirty=true;say('输入已变化。应用后才更新简报素材和下游参数。')};
    function update(save){
      const next={};
      for(const el of form.elements)if(el.name&&Object.hasOwn(initial,el.name)){
        next[el.name]=typeof initial[el.name]==='number'?(el.value===''?NaN:Number(el.value)):el.value;
      }
      const out=build(round,r,next,prior);
      if(save&&host.isConnected!==false){
        ctx.set(round,out.state);ctx.publish(round,out.report);
      }
      paint(out,save?(round===57?'分省月度电量变化已传至第 58 轮并加入简报素材。请在供需推演中选择承接。':'已加入简报素材，下载前请纳入研究包。'):'仅预览，尚未应用。');
    }
    form.onsubmit=e=>{
      e.preventDefault();
      try{update(true)}catch(err){say(err.message,true)}
    };
    form.onclick=e=>{
      const action=e.target.closest?.('button')?.dataset.so;
      if(!action)return;
      try{
        if(action==='reset'){paint(build(round,r,initial,prior),'已恢复初值预览，尚未应用。');return}
        if(action==='preview'){update(false);return}
        if(action==='csv'){
          check(!dirty,'请先按本次输入重算或应用。');
          ctx.csv(titles[round]+'.csv',result.csv);say('已准备当前结果的核对表。');
        }
      }catch(err){say(err.message,true)}
    };
  }
  const p=map(Object.keys(initial),k=>saved?.[k]??initial[k]);
  try{
    const stale=ctx.results?.(true)?.[round]?.stale;
    paint(build(round,r,p,prior),stale?'原有结果已过期，请核对本次重算结果后重新应用。':saved?'已按保存的参数重算。修改后请重新应用。':'当前为初值预览。应用后可加入简报素材，保留文件还需纳入研究包。');
  }catch(err){
    if(!saved)throw err;
    paint(build(round,r,initial,prior),'原设置已不适用，当前仅预览初值。'+err.message);
  }
}
const api={mount,defaults,build,audit,spring,sensitivity,joint,validateShadow,evaluate,review};
if(local)module.exports=api;else root.LabStageOutlook=api;
})(typeof window!=='undefined'?window:globalThis);
