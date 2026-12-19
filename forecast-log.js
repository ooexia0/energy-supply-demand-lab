/* 入档时固定数值和参数。核对只读取当期实绩，不再用新资料推算历史预测。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const F=node?require('./rolling-forecast'):root.RollingForecast;
const S=node?require('./research-scenarios'):root.ResearchScenarios;
const review=node?require('./forecast-review'):root.ForecastReview;
const pkg=()=>node?require('./study-package'):root.LabStudyPackage;
const supply=()=>node?require('./supply-review'):root.SupplyReview;
const {provinces,year,shift,pair}=R;
const names={cn:R.names.cn,sum:'五省区合计',...R.names},ids=Object.keys(names);
const methods=['normal','trend','base','blend'];
const modelNames={value:'留档方案',normal:'原气温法',trend:'近六期趋势',base:'上年同期',blend:'滚动组合'};
const factors=['normal','selection','manual','ambient','project','added'];
const factorLabels=['原气温法','方法变化','手动调幅','冷暖偏移','项目净修正','额外负荷'];
const format='lab-forecast-log-v1',max=160,limit=12*1024*1024;
const sum=F.sum,abs=Math.abs;
const close=(a,b)=>abs(a-b)<1e-6;
const copy=v=>JSON.parse(JSON.stringify(v));
const number=v=>Number.isFinite(v)&&abs(v)<1e10;
const positive=v=>number(v)&&v>0;
const hash=v=>typeof v==='string'&&/^[0-9a-f]{64}$/.test(v);
const month=v=>typeof v==='string'&&/^20\d\d-(0[2-9]|1[0-2])$/.test(v);
const date=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const string=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(v);
function check(ok,m){if(!ok)throw Error(m)}
function fields(x,keys){
  check(x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&
    keys.every(k=>Object.hasOwn(x,k)),'预测台账字段不完整或格式不兼容');
}
const day=stamp=>new Date(Date.parse(stamp)+8*3600000).toISOString().slice(0,10);
const time=stamp=>new Date(Date.parse(stamp)+8*3600000).toISOString().slice(0,19).replace('T',' ');
const start=ym=>(pair(ym)?shift(ym,-1):ym)+'-01';
const order=(a,b)=>a.body.created.localeCompare(b.body.created)||a.id.localeCompare(b.id);
const methodFor=(options,id)=>id==='cn'?options.national:options.method;
const issue=(b,ym)=>b.type==='trial'?'研究试算':day(b.created)<start(ym)?'事前预测':
  day(b.created)<shift(ym,1)+'-01'?'当期估计':'事后补算';
function protect(x){
  if(x&&typeof x==='object'&&!Object.isFrozen(x)){
    for(const v of Object.values(x))protect(v);
    Object.freeze(x);
  }
  return x;
}
// 留档时锁定相同预测底表下的上版进度。甲可用采用值减全部项目净修正直接还原。
function eventDeltas(o,id){
  const deltas=new Map();
  for(const e of o.projectRevisions||[]){
    if(id!=='sum'&&id!==e.region)continue;
    const calc=node?require('./tracking-impact'):root.LabTrackingImpact;
    for(const m of calc.calculate(e.params).months){
      const period=m.month.endsWith('-01')?shift(m.month,1):m.month;
      deltas.set(period,(deltas.get(period)||0)+m.delta/10000);
    }
  }
  return deltas;
}
function validate(entry){
  fields(entry,['id','body']);
  const b=entry.body;
  fields(b,['created','study','version','scheme','note','type','base','edition','through','model','code','inputs','options','regions',...(b&&Object.hasOwn(b,'supply')?['supply']:[])]);
  check(hash(entry.id)&&hash(b.code)&&hash(b.inputs),'预测版本摘要无效');
  check(typeof b.created==='string'&&Number.isFinite(Date.parse(b.created))&&
    new Date(b.created).toISOString()===b.created&&date(day(b.created)),'留档时间无效');
  check(['formal','trial'].includes(b.type)&&string(b.note,300)&&string(b.model,80)&&b.model.trim(),'留档类别或备注无效');
  pkg().validateStudy({name:b.study,version:b.version,purpose:'',notes:''});
  check(string(b.scheme,30)&&b.scheme.trim()&&!/^[=+\-@]|[<>]/.test(b.scheme),'留档方案名无效');
  check(month(b.base)&&date(b.through)&&(['latest','base'].includes(b.edition)||date(b.edition)),'预测资料日期无效');
  check(b.type!=='formal'||b.edition==='latest'&&b.through<=day(b.created),'正式预测须使用留档时可用的最新资料');
  S.validate(b.options);
  if(b.options.projectRevisions)check(b.options.projectRevisions.every(e=>e.asOf<=b.through),'项目依据晚于本次留档的资料日');
  fields(b.regions,ids);
  for(const id of ids){
    const a=b.regions[id];
    fields(a,['cut','ytd','prior','rows','sectors']);
    check(Array.isArray(a.sectors)&&a.sectors.length<=20&&a.sectors.every(k=>string(k,70)&&k.trim())&&
      new Set(a.sectors).size===a.sectors.length&&(!a.sectors.length||['cn','gx','hn'].includes(id)),'行业名称不完整或地区不匹配');
    check(month(a.cut)&&a.cut>=b.base&&positive(a.ytd)&&positive(a.prior)&&Array.isArray(a.rows),'预测地区或截止期无效');
    if(b.type==='formal')check(shift(a.cut,1)+'-01'<=day(b.created),'正式留档不能使用尚未结束月份的实绩');
    const dates=F.horizon(a.cut),deltas=eventDeltas(b.options,id);
    check(a.rows.length===dates.length,'留档的预测期数不完整');
    for(const [i,x] of a.rows.entries()){
      const amended=deltas.has(x.ym);
      fields(x,['ym','value',...methods,'manual','ambient','project','added','jan','by','sectors',...(amended?['priorCase']:[])]);
      if(amended)check(positive(x.priorCase)&&close(x.value-x.priorCase,deltas.get(x.ym)),'上版进度与留档项目用电差额不符');
      check(x.ym===dates[i]&&['value',...methods].every(k=>positive(x[k]))&&
        ['manual','ambient','project','added'].every(k=>number(x[k]))&&x.added>=0,'预测月份或电量无效');
      check(close(x.value,x[methodFor(b.options,id)]+x.manual+x.ambient+x.project+x.added),'预测值与各项修正不一致');
      check(pair(x.ym)?positive(x.jan)&&x.jan<x.value:x.jan===null,'1—2 月分配无效');
      if(x.sectors!==null)check(a.sectors.length&&Array.isArray(x.sectors)&&x.sectors.length===a.sectors.length&&
        x.sectors.every(positive)&&close(sum(x.sectors)+x.added,x.value),'行业分项与总量不一致');
      if(id==='sum'){
        check(Array.isArray(x.by)&&x.by.length===5&&x.by.every(positive)&&close(sum(x.by),x.value),'五省区留档分项与合计不一致');
      }else check(x.by===null,'单地区不能附加分省合计');
    }
  }
  const south=b.regions.sum;
  check(south.cut===provinces.map(k=>b.regions[k].cut).sort()[0],'五省区未使用共同截止期');
  for(const [j,k] of provinces.entries()){
    const a=b.regions[k];
    if(a.cut===south.cut)check(a.rows.every((x,i)=>close(x.value,south.rows[i].by[j])),'合计与相同起报期的分省预测不一致');
  }
  if(Object.hasOwn(b,'supply'))supply().validate(b);
  return entry;
}
async function verify(list){
  check(Array.isArray(list)&&list.length<=max,'每份台账最多留存 '+max+' 个版本，请分批归档');
  const seen=new Set();
  for(const e of list){
    validate(e);
    check(!seen.has(e.id),'同一文件中有重复预测版本');seen.add(e.id);
    check(await pkg().digest(e.body)===e.id,'预测版本内容与摘要不一致，请使用原文件');
  }
}
function region(r,o,id){
  const p=S.calculate(r,o,id),cut=p.asOf,deltas=eventDeltas(o,id);
  const ref=Object.fromEntries(methods.map(k=>[k,F.totals(r,id,0,k,cut).rows]));
  const jan=S.monthly(p,o).find(q=>q.ym.endsWith('-01')).value;
  const parts=id==='sum'?null:review.parts(r,p)[0];
  const rows=p.rows.map((x,i)=>{
    const raw=Object.fromEntries(methods.map(k=>[k,ref[k][i].value]));
    return {ym:x.ym,value:x.value,...(deltas.has(x.ym)?{priorCase:x.value-deltas.get(x.ym)}:{}),...raw,manual:x.original-raw[methodFor(o,id)],ambient:x.ambient,
      project:x.project,added:x.added,jan:pair(x.ym)?jan:null,
      sectors:parts&&parts.rows[i][1]!=null?parts.rows[i].slice(5):null,by:id==='sum'?p.list.map(fc=>fc.rows[i].value):null};
  });
  return {cut,ytd:p.ytd,prior:p.prior,rows,sectors:parts?parts.header.slice(5):[]};
}
// 时间由页面在留档时取得。使用北京时间进行跨日判定，预测针对 1—2 月时以元旦为开始日。
async function capture(r,options,meta,manifest,clock=()=>new Date()){
  const optionsCopy=copy(options);
  S.validate(optionsCopy);
  const known=[shift(r.base,1)+'-01',...r.source.national.rows.map(x=>x.published).filter(Boolean),
    ...r.chosen.map(x=>x.published)].sort().at(-1);
  const b={study:meta.study,version:meta.version,scheme:meta.scheme,note:meta.note.trim(),type:meta.type,
    base:r.base,edition:r.edition,through:known,model:pkg().model,options:optionsCopy};
  check(b.type!=='formal'||b.edition==='latest','历史资料版本仅供试算。请切换到最新资料后正式留档');
  if(optionsCopy.projectRevisions){
    check(r.edition==='latest','含单项修正的方案须使用最新资料留档。历史复演请选择原始方案。');
    b.through=[known,...optionsCopy.projectRevisions.map(e=>e.asOf)].sort().at(-1);
  }
  b.code=await pkg().program(manifest,!!optionsCopy.projectRevisions);
  b.inputs=await pkg().digest({source:r.source,chosen:r.chosen.map(x=>x.fields)});
  b.regions=Object.fromEntries(ids.map(id=>[id,region(r,optionsCopy,id)]));
  if(meta.supply){
    b.supply=copy(meta.supply);
    b.through=[b.through,b.supply.through].sort().at(-1);
  }
  b.created=clock().toISOString();
  const entry={body:b,id:await pkg().digest(b)};
  return protect(validate(entry));
}
async function save(entries){
  await verify(entries);
  check(entries.length,'还没有留档的预测版本');
  const body={format,entries};
  const text=JSON.stringify({...body,sha256:await pkg().digest(body)});
  check(new TextEncoder().encode(text).length<=limit,'台账超过 12 MB，请分批保存');
  return text;
}
async function read(text){
  check(typeof text==='string'&&new TextEncoder().encode(text).length<=limit,'请选择 12 MB 以内的预测台账');
  let x;
  try{x=JSON.parse(text.replace(/^\uFEFF/,''))}catch{throw Error('无法读取预测台账，请检查 JSON 文件')}
  if(x?.format===pkg().format)throw Error('这是研究包，请从研究情景页恢复。单独并入预测请使用台账 JSON');
  fields(x,['format','entries','sha256']);
  check(x.format===format&&Array.isArray(x.entries)&&x.entries.length,'请选择本平台导出的预测台账');
  check(await pkg().digest({format,entries:x.entries})===x.sha256,'台账校验失败，文件可能不完整或已被修改');
  await verify(x.entries);
  return protect(x.entries.slice().sort(order));
}
function merge(current,more){
  const values=new Map(current.map(e=>[e.id,e]));
  for(const row of more)values.set(row.id,row);
  check(values.size<=max,'合并后超过 '+max+' 个版本，当前台账保持不变');
  return protect([...values.values()].sort(order));
}

// 首次录入与所选版本分别取数。全国 12 月若按累计差分，必须用当时可见的 11 月累计。
function actuals(r,events){
  const index=new Map(),memo=new Map(),breakdown=new Map();
  for(const x of events){
    if(!['用电','分项'].includes(x.kind)||r.edition==='base'||r.edition!=='latest'&&x.published>r.edition)continue;
    const key=x.id+x.ym,table=x.kind==='用电'?index:breakdown;
    if(!table.has(key))table.set(key,[]);
    table.get(key).push(x);
  }
  for(const table of [index,breakdown])for(const list of table.values())list.sort((a,b)=>a.published.localeCompare(b.published));
  function local(id,ym,first){
    const rows=index.get(id+ym)||[],x=first?rows[0]:rows.at(-1);
    if(!x){
      const q=r.areas[id].map.get(ym);
      if(!q||first||ym>r.base)return null;
      return {value:F.volume(q),ytd:q.ytd,published:q.published||'',origin:q.origin||'归档月表',residual:!!q.residual,archive:true};
    }
    let value=F.volume(x),published=x.published,origin=x.origin,residual=false;
    if(!pair(ym)&&x.actual===null){
      const prev=shift(ym,-1);
      const base=prev<=r.base?r.areas[id].map.get(prev):(index.get(id+prev)||[]).filter(q=>!first||q.published<=x.published).at(-1);
      check(base&&x.ytd>base.ytd,'全国 12 月累计差分基数无效');
      value=x.ytd-base.ytd;residual=true;
      if(base.published>published)published=base.published;
      origin+='（全年减前 11 月累计）';
    }
    return {value,ytd:x.ytd,published,origin,residual,archive:false};
  }
  return (id,ym)=>{
    const key=id+ym;
    if(memo.has(key))return memo.get(key);
    const parts=(id==='sum'?provinces:[id]).map(k=>({id:k,first:local(k,ym,true),latest:local(k,ym,false)}));
    const combined=k=>{
      if(parts.some(v=>!v[k]))return null;
      if(parts.length===1)return parts[0][k];
      return {value:sum(parts,x=>x[k].value),ytd:sum(parts,x=>x[k].ytd),published:parts.map(x=>x[k].published).sort().at(-1),
        origin:'五省区逐省相加',archive:parts.some(v=>v[k].archive)};
    };
    const group=r.source.sector.groups.find(g=>g.id===id);
    const splits=breakdown.get(key)||[],archived=group?.history.find(x=>x.ym===ym&&(!pair(ym)||x.kind==='pair'));
    const sectors={names:group?.names,first:splits[0],latest:splits.at(-1)||archived};
    const value={parts,first:combined('first'),latest:combined('latest'),sectors};memo.set(key,value);return value;
  };
}
function totals(a){
  const current=a.ytd+sum(a.rows.filter(x=>year(x.ym)===year(a.cut)),x=>x.value);
  const next=sum(a.rows.filter(x=>year(x.ym)>year(a.cut)),x=>x.value);
  return {current,next};
}
function explain(x,actual=0){
  return [x.normal-actual,x.value-x.manual-x.ambient-x.project-x.added-x.normal,x.manual,x.ambient,x.project,x.added];
}
function assess(entries,r,events,id,basis='latest',today=day(new Date().toISOString())){
  check(ids.includes(id)&&['first','latest'].includes(basis),'请选择有效地区及实绩口径');
  const actual=actuals(r,events),seen=new Set(),result=[];
  for(const e of entries.slice().sort(order)){
    const b=e.body,a=b.regions[id];
    for(const [i,x] of a.rows.entries()){
      const obs=actual(id,x.ym),match=obs[basis],measured=match?.value??null;
      const error=match?x.value-measured:null;
      const status=issue(b,x.ym),key=a.cut+'/'+x.ym;
      // 同一资料截止期、同一目标只保留最早正式留档，两种资料核对口径共用同一选择。
      const duplicate=status==='事前预测'&&seen.has(key);
      if(status==='事前预测')seen.add(key);
      const missing=obs.parts.filter(q=>!q[basis]).map(q=>names[q.id]);
      const future=match&&(match.published>today||shift(x.ym,1)+'-01'>today);
      const state=duplicate?'同起点后续版':future?'尚未到实绩日':status;
      const eligible=status==='事前预测'&&!duplicate&&!future;
      const revision=obs.first&&obs.latest?obs.latest.value-obs.first.value:null;
      result.push({id,entry:e.id,created:b.created,scheme:b.scheme,method:methodFor(b.options,id),cut:a.cut,lead:i+1,
        ym:x.ym,x,obs,sectorNames:a.sectors,basis,actual:measured,error,relative:match?100*error/measured:null,revision,state,eligible,missing,
        causes:match?explain(x,measured):null});
    }
  }
  return result;
}
function pendingLabel(q){
  if(q.actual!==null)return '已匹配';
  if(q.basis==='first'&&q.obs.latest)return '缺首次记录';
  return q.id==='sum'&&q.missing.length<5?'待补'+q.missing.join('、'):'待补实绩';
}
function metrics(rows,k='value'){
  const n=rows.length;
  if(!n)return {n:0,wape:null,bias:null,mae:null,mape:null};
  const total=sum(rows,q=>q.actual),err=q=>q.x[k]-q.actual;
  const absolute=sum(rows,q=>abs(err(q)));
  return {n,wape:100*absolute/total,bias:100*sum(rows,err)/total,mae:absolute/n,
    mape:100*sum(rows,q=>abs(err(q))/q.actual)/n};
}
// 每个目标只纳入一次。固定提前期时比较同一期数，否则取资料截止期最近的合格记录。
function scores(rows,mode='single',lead=0,periods=0){
  const seen=new Map();
  for(const q of rows){
    if(!q.eligible||q.actual===null||pair(q.ym)!==(mode==='pair')||lead&&q.lead!==lead)continue;
    if(!seen.has(q.ym)||seen.get(q.ym).cut<q.cut)seen.set(q.ym,q);
  }
  const chosen=[...seen.values()].sort((a,b)=>a.ym.localeCompare(b.ym)).slice(-periods);
  return {chosen,stats:Object.keys(modelNames).map(k=>({k,...metrics(chosen,k)}))};
}
// 采用同一批事前留档、同一实绩口径和同一提前期。没有真实实绩时不计成绩。
function projectScores(chosen){
  const samples=chosen.filter(q=>q.eligible&&Number.isFinite(q.actual)&&Number.isFinite(q.x.priorCase))
    .map(q=>({...q,x:{...q.x,noProject:q.x.value-q.x.project}}));
  const labels={noProject:'甲 · 未单列项目',priorCase:'乙 · 沿用上版进度',value:'丙 · 采用本次进度'};
  const report=list=>{
    const improved=list.filter(q=>abs(q.x.value-q.actual)+1e-8<abs(q.x.priorCase-q.actual)).length;
    return {n:list.length,improved,stats:Object.entries(labels).map(([k,label])=>({label,...metrics(list,k)}))};
  };
  return {samples,all:report(samples),changed:report(samples.filter(q=>!close(q.x.priorCase,q.x.value)))};
}
function compare(rows,selected,against){
  const a=rows.filter(q=>q.entry===selected),b=new Map(rows.filter(q=>q.entry===against).map(q=>[q.ym,q]));
  return a.map(q=>{
    const old=b.get(q.ym);
    if(!old)return {...q,previous:null,delta:null,impacts:null};
    const v=explain(old.x);
    return {...q,previous:old.x.value,delta:q.x.value-old.x.value,impacts:explain(q.x).map((x,i)=>x-v[i])};
  });
}
function sectors(q){
  if(!q.sectorNames.length)return null;
  if(!q.x.sectors)return {reason:'留档时缺少可比行业预测。'};
  const data=q.obs.sectors[q.basis];
  if(q.actual===null||!data)return {reason:'尚缺同一期的用电总量或行业分项，补齐后自动核对。'};
  if(JSON.stringify(q.obs.sectors.names)!==JSON.stringify(q.sectorNames))return {reason:'当前行业口径与留档不一致。'};
  const gap=sum(data.values)-q.actual;
  if(abs(gap)>(q.id==='cn'?2.001:.030001))return {reason:'分项与所选总量的差额超出容差，请核对修订日期和口径。'};
  const items=q.sectorNames.map((name,i)=>({name,forecast:q.x.sectors[i],actual:data.values[i],error:q.x.sectors[i]-data.values[i]}));
  return {items,gap,added:q.x.added,published:data.published||'',origin:data.origin||data.url||'归档分项'};
}
function annual(entry,id,rows){
  const a=entry.body.regions[id],y=year(a.cut),forecast=totals(a);
  return [y,y+1].map(yr=>{
    const target=rows.find(q=>q.entry===entry.id&&q.id===id&&q.ym===yr+'-12');
    const actual=target?target.obs[target.basis]?.ytd??null:a.ytd;
    const value=yr===y?forecast.current:forecast.next;
    return {year:yr,value,actual,error:actual===null?null:value-actual,settled:!target};
  });
}
function byProvince(q){
  if(!q||q.id!=='sum')return [];
  return q.obs.parts.map((part,i)=>{
    const v=part[q.basis];
    return {id:part.id,value:q.x.by[i],first:part.first,latest:part.latest,actual:v?.value??null,
      error:v?q.x.by[i]-v.value:null,origin:v?.origin||''};
  });
}
const safe=v=>typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v;
function csv(entries,r,events,options){
  const {basis,id,selected,against,mode,lead,periods}=options;
  const list=assess(entries,r,events,id,basis),picked=scores(list,mode,lead,periods);
  const selectedRows=compare(list,selected,against);
  const version=key=>entries.find(e=>e.id===key)?.body;
  const v=version(selected);
  check(v,'请先选择预测版本');
  const included=new Set(picked.chosen.map(x=>x.entry+'/'+x.ym));
  const rows=[['预测台账与实绩核对','单位','亿千瓦时','偏差方向','预测减实绩'],
    ['本次核对地区',names[id],'实绩口径',basis==='first'?'首次记录':'所选资料版本','资料版本',r.edition],
    ['当前留档',selected,'对照留档',against||'无','核对时间',time(new Date().toISOString())],
    ['事前评价',mode==='pair'?'1—2 月合计':'可比单月','提前统计期',lead||'最近起报期','样本窗口',periods||'全部'],
    ['同起点同目标取最早正式留档，统计期开始后留档的预测不计入。五省区合计未另计线损。'],
    [],['版本摘要','留档时间（北京时间）','用途','研究','研究版本','方案','备注','用电归档','资料选择','最新资料日期','模型版本','程序摘要','输入摘要','全国方法','分省方法','全部参数']];
  for(const {id:uid,body:b} of entries)rows.push([uid,time(b.created),b.type==='formal'?'正式':'试算',
    b.study,b.version,b.scheme,b.note,b.base,b.edition,b.through,b.model,b.code,b.inputs,S.methods[b.options.national],
    S.methods[b.options.method],JSON.stringify(b.options)]);
  rows.push([],['预测版本','地区','用电截至','提前统计期数','预测期','留档性质','核对状态','方案预测','首次实绩','首次日期','当前实绩','当前日期',
    '实绩修订量','核对实绩','偏差','偏差率（%）','纳入所选评价','原气温法偏差',...factorLabels.slice(1),'上年同期法','六期趋势','原气温法','滚动组合','实绩来源']);
  for(const q of list)rows.push([q.entry,names[id],q.cut,q.lead,F.label(q.ym),q.state,pendingLabel(q),q.x.value,
    q.obs.first?.value,q.obs.first?.published,q.obs.latest?.value,q.obs.latest?.published,q.revision,q.actual,q.error,q.relative,
    included.has(q.entry+'/'+q.ym)?'是':'否',...(q.causes||Array(6).fill(null)),q.x.base,q.x.trend,q.x.normal,q.x.blend,q.obs[q.basis]?.origin]);
  rows.push([],['同样本方法比较','期数','加权绝对百分比误差（%）','平均绝对百分比误差（%）','平均绝对误差','偏差率（%）']);
  for(const x of picked.stats)rows.push([modelNames[x.k],x.n,x.wape,x.mape,x.mae,x.bias]);
  const project=projectScores(picked.chosen);
  if(project.samples.length){
    rows.push([],['项目进度核对','原模型未单列项目','沿用上版进度','采用本次进度','核对实绩','提前统计期']);
    for(const q of project.samples)rows.push([q.ym,q.x.noProject,q.x.priorCase,q.x.value,q.actual,q.lead]);
    rows.push([],['样本范围','情景','期数','平均绝对误差','偏差率（%）','本次较上版改善期数']);
    for(const [scope,z] of [['全部可比期',project.all],['进度改变预测值的统计期',project.changed]])
      for(const v of z.stats)rows.push([scope,v.label,v.n,v.mae,v.bias,z.improved]);
  }
  rows.push([],['当次留档预测期','当次方案','对照方案','预测变化',...factorLabels.map(k=>k+'变化')]);
  for(const q of selectedRows)rows.push([F.label(q.ym),q.x.value,q.previous,q.delta,...(q.impacts||Array(6).fill(null))]);
  rows.push([],['查看版年份','年电量','全年实绩','偏差','说明']);
  for(const a of annual(entries.find(e=>e.id===selected),id,list))rows.push([a.year,a.value,a.actual,a.error,a.settled?'留档时已完结':'全年按 12 月累计核对']);
  if(v.regions[id].sectors.length){
    rows.push([],['留档版本','统计期','分项','预测','实绩','偏差','分项资料日期','来源']);
    for(const q of list){
      const z=sectors(q);if(!z?.items)continue;
      for(const x of z.items)rows.push([q.entry,F.label(q.ym),x.name,x.forecast,x.actual,x.error,z.published,z.origin]);
      rows.push([q.entry,F.label(q.ym),'未分配至行业的额外净增量','','',z.added],[q.entry,F.label(q.ym),'分项实绩合计减总量','','',z.gap]);
    }
  }
  if(id==='sum'){
    rows.push([],['留档版本','统计期','省区','按共同期留档','首次实绩','当前实绩','核对实绩','偏差','来源']);
    for(const q of list)for(const z of byProvince(q))rows.push([q.entry,F.label(q.ym),names[z.id],z.value,z.first?.value,z.latest?.value,z.actual,z.error,z.origin]);
  }
  rows.push([],['当前版本分月预测','统计期','自然月','留档值','说明']);
  for(const k of ids)for(const x of v.regions[k].rows){
    if(pair(x.ym)){
      rows.push([names[k],F.label(x.ym),shift(x.ym,-1),x.jan,'分配估算，仅按合计核对'],[names[k],F.label(x.ym),x.ym,x.value-x.jan,'分配估算，仅按合计核对']);
    }else rows.push([names[k],x.ym,x.ym,x.value,'单月']);
  }
  return R.encode(rows.map(row=>row.map(safe)));
}
const api={names,ids,modelNames,factorLabels,format,max,limit,day,time,issue,protect,validate,verify,capture,
  save,read,merge,actuals,totals,explain,assess,metrics,scores,projectScores,compare,byProvince,sectors,annual,pendingLabel,csv};
if(node)module.exports=api;else root.ForecastLog=api;
})(globalThis);
