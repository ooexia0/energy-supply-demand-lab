/* 第 51—53 轮。人工证据与研究台账分开保存，核对结果不改写归档和预测。 */
(function(root,factory){
  const node=typeof module==='object'&&module.exports;
  const api=factory(root,node?require('./stage-governance.js'):null,node?require('./monthly-register.js').columns:null);
  if(node)module.exports=api;else root.LabStageQuality=api;
})(globalThis,function(root,local,nodeColumns){
'use strict';
const names={cn:'全国',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const titles={51:'月表差异与纠偏复核',52:'逐期出处与发布日期',53:'增量更新与质量监控'};
const choices={
  51:{wait:'继续核实',keep:'保留列报值',month:'建议修订单月值',total:'建议修订累计值'},
  52:{source:'仅登记出处，未核实发布日期',initial:'登记首次发布资料',revision:'登记修订版资料'}
};
const arr=x=>Array.isArray(x)?x:[],object=x=>x&&typeof x==='object'&&!Array.isArray(x),str=x=>typeof x==='string'?x.trim():'';
const check=(v,m)=>{if(!v)throw Error(m)};
const date=d=>typeof d==='string'&&/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const ym=t=>typeof t==='string'&&/^20\d\d-(0[1-9]|1[012])$/.test(t);
const month=(t,n)=>{const i=Number(t.slice(0,4))*12+Number(t.slice(5,7))-1+n;return Math.floor(i/12)+'-'+String(i%12+1).padStart(2,'0')};
const label=t=>t?.endsWith('-02')?t.slice(0,4)+'年1—2月':t||'—';
const finite=Number.isFinite,round=x=>finite(x)?+x.toFixed(6):null;
const fmt=x=>finite(x)?x.toLocaleString('zh-CN',{maximumFractionDigits:6}):'—';
const signed=x=>(x>0?'+':'')+fmt(x);
const key=x=>x.id+'|'+x.period;
const big=x=>x.flagged&&Math.abs(x.delta)>=10;
const proposal=x=>['month','total'].includes(x?.kind);
const plain=(x,n,what,min=1)=>{
  const v=str(x);
  check(v.length>=min&&v.length<=n&&!/[\u0000-\u001f]|^[=+@-]|^(?:待核|未知|暂无|无|不详|待补|待查|未核实|未列|测试|示例|N\/A|—)$/i.test(v),'请填写有效的'+what+'。');
  return v;
};
function basis(n,row){
  const fields=x=>[x.id,x.period,x.type,x.actual,x.ytd,x.ref,x.published,x.monthURL];
  const anchored=n===51||row.type==='累计差分';
  return JSON.stringify([fields(row),anchored&&row.previous?fields(row.previous):null]);
}
// 仅测算建议值对本月、下月核对差额的影响。不得将推算值视为独立单月实绩。
function estimate(row,kind,value){
  check(row.flagged&&row.previous&&row.type==='单月列报','仅可为有差额的独立单月列报登记纠偏建议。');
  check(proposal({kind}),'请选择纠偏项目。');
  const raw=String(value??'').trim(),v=Number(raw);
  check(/^\d+(?:\.\d{1,6})?$/.test(raw)&&v>0&&v<=10000000,'建议值应为正数，单位为亿千瓦时，最多保留六位小数。');
  const actual=kind==='month'?v:row.actual,ytd=kind==='total'?v:row.ytd;
  check(v!==(kind==='month'?row.actual:row.ytd),'建议值与原值相同。可登记保留列报值。');
  check(ytd>Math.max(actual,row.previous.ytd),'建议值不满足累计递增或本月电量小于累计电量的条件。');
  const later=row.following;
  if(later)check(later.ytd>ytd,'建议的累计值与下期累计值冲突，请先核对相邻月份。');
  const impact=kind==='total'&&!!later;
  return {value:v,delta:round(ytd-row.previous.ytd-actual),
    nextDelta:impact&&later.type==='单月列报'?round(later.ytd-ytd-later.actual):null,
    nextEstimate:impact&&later.type==='累计差分'?round(later.ytd-ytd):null};
}
function entry(n,row,input,day=today()){
  const obj=object(input)?input:{},kind=str(obj.kind);
  check(Object.hasOwn(choices[n]||{},kind),'请选择核对结论。');
  if(n===51)check(row.flagged&&row.type==='单月列报','该期不属于月表差额复核范围。');
  const reviewer=plain(obj.reviewer,40,'复核人'),reviewed=str(obj.reviewed);
  check(date(reviewed)&&reviewed<=day&&reviewed.slice(0,7)>row.period&&(!date(row.published)||reviewed>=row.published),'复核日须在统计月结束后，且不早于本版资料日期、不晚于今天。');
  const note=plain(obj.note,240,kind==='wait'?'待查原因':'核对说明',2);
  const proof=kind==='wait'?{publisher:'',source:''}:{publisher:plain(obj.publisher,80,'原发布单位',2),source:plain(obj.source,240,'原始链接或文件与页表位置',4)};
  if(kind!=='wait'){
    const locator=proof.source;
    check(/^https?:\/\/[^\s"'<>\\]+$/i.test(locator)||(!/^[a-z]+:/i.test(locator)&&/[\u4e00-\u9fffA-Za-z]/.test(locator)),'请使用公开链接或写明文件名及页表位置。');
  }
  const issued=['wait','source'].includes(kind)?'':str(obj.issued);
  if(!['wait','source'].includes(kind))check(date(issued)&&issued.slice(0,7)>row.period&&issued<=reviewed,'原资料发布日期须在统计月结束后，且不晚于复核日。');
  if(kind==='initial'&&date(row.published))check(issued<=row.published,'首次发布日期晚于原记录资料日期，请先核对版次，修订版请另选登记项。');
  if(kind==='source')check(!str(obj.issued),'如已核实发布日期，请明确是首次发布还是修订版。');
  if(kind==='wait')check(![obj.publisher,obj.source,obj.issued].some(x=>str(x)),'继续核实只登记待查原因。需登记证据时请另选核对结论。');
  if(!proposal({kind}))check(obj.value==null||String(obj.value).trim()==='','仅纠偏建议可填写建议值。');
  const v=proposal({kind})?estimate(row,kind,obj.value).value:null;
  return {kind,reviewer,reviewed,note,...proof,issued,value:v,version:basis(n,row)};
}
function registered(n,row,raw,day){
  if(!raw)return {};
  if(raw.version!==basis(n,row))return {expired:true};
  try{return {record:entry(n,row,raw,day)}}catch{return {expired:true}}
}
function traceState(x){
  const a=x.trace;
  if(x.traceExpired)return '登记待重核';
  if(a?.kind==='revision')return '已登记修订版';
  if(a?.kind==='source')return '已登记出处';
  if(a?.kind==='initial')return x.published&&x.published!==a.issued?'日期不一致':'已登记首次发布';
  if(!x.published)return '待补逐期日期';
  return x.bad.length?'原记录待查':'原表已列日期';
}
function reviewState(x){
  if(x.reviewExpired)return '登记待重核';
  return choices[51][x.review?.kind]||(x.flagged?'待复核':'—');
}
// 只在相同统计期、原值、来源及相邻累计依据下引用人工登记。变更后保留旧证据供查阅。
function accounts(env,storage={},day=today()){
  const G=local||root.LabStageGovernance;
  check(G?.auditLedger&&G?.inventory,'请重新加载第 47 轮资料核对组件。');
  const audit=G.auditLedger(env,.01,day),inventory=G.inventory(env,audit),src=env.source||env.r?.source;
  const urls=new Map(arr(src?.national?.rows).map(t=>[t.ym,t.monthUrl||'']));
  const rows=audit.details.map(x=>({...x,monthURL:x.id==='cn'&&x.source==='归档'?urls.get(x.period)||'':''}));
  const map=new Map(rows.map(x=>[key(x),x]));
  const originals=new Map(rows.map(x=>[key(x),{...x}]));
  for(const x of rows){
    if(!ym(x.period))continue;
    if(!x.period.endsWith('-02'))x.previous=originals.get(x.id+'|'+month(x.period,-1));
    if(!x.period.endsWith('-12'))x.following=originals.get(x.id+'|'+month(x.period,1));
  }
  const stale=[];
  for(const n of [51,52]){
    const db=object(storage[n]?.records)?storage[n].records:{};
    for(const [k,item] of Object.entries(db)){
      const x=map.get(k),field=n===51?'review':'trace';
      const state=x?registered(n,x,item,day):{expired:true};
      if(state.expired){
        stale.push({n,k});
        if(x)x[field+'Expired']=true;
      }else if(x&&state.record)x[field]=state.record;
    }
  }
  const flags=rows.filter(x=>x.flagged).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta)||b.period.localeCompare(a.period));
  const undated=rows.filter(x=>!x.published),manualDates=undated.filter(x=>x.trace?.kind==='initial');
  const index=rows.slice().sort((a,b)=>Number(!!a.published)-Number(!!b.published)||b.period.localeCompare(a.period)||a.id.localeCompare(b.id));
  return {audit,inventory,rows,index,flags,undated,manualDates,stale,day,env};
}
function changes(r,events,day=today()){
  const dict=new Map();
  for(const ev of arr(events)){
    if(!ev?.key||!date(ev.published))continue;
    if(!dict.has(ev.key))dict.set(ev.key,[]);
    dict.get(ev.key).push(ev);
  }
  const units={用电:'亿千瓦时',气温:'℃·日',分项:'亿千瓦时',工业:'%及原单位'};
  const desc=x=>{
    if(!x)return '';
    if(x.kind==='用电')return '单月 '+(x.actual??(x.ym.endsWith('-02')?'合并':'按累计差分'))+' / 累计 '+x.ytd;
    if(x.kind==='工业')return '规上工业同比 '+x.iva+' / 产品产量 '+x.output;
    return (x.kind==='气温'?x.dd:x.values)?.join(' / ')||'';
  };
  return arr(r.chosen).map(x=>{
    const prev=(dict.get(x.key)||[]).filter(z=>z.published<x.published).sort((a,b)=>b.published.localeCompare(a.published))[0];
    const status=!date(x.published)||x.published>day?'日期异常':!prev?'首次补录':desc(prev)!==desc(x)?'数值修订':prev.origin!==x.origin?'来源调整':'日期更新';
    return {id:x.id,kind:x.kind,period:x.ym,site:x.site||'',unit:units[x.kind],status,
      prior:desc(prev),priorDate:prev?.published||'',priorSource:prev?.origin||'',now:desc(x),issued:x.published,ref:x.origin};
  }).sort((a,b)=>b.issued.localeCompare(a.issued)||a.id.localeCompare(b.id));
}
// 月份结束只表示可以跟进，不推定资料已发布。月度用电和分项首两月合并，工业只核 3—12 月，气象对照逐站逐月。
function gaps(env,day=today()){
  const r=env.r,src=env.source||r.source;
  const limit=date(r.edition)&&r.edition<day?r.edition:day;
  const closed=month(limit,-1),list=[],lines=[];
  const add=(id,kind,base,site='')=>{
    if(!ym(base))return;
    const occupied=new Set(arr(r.areas[id].current).filter(x=>x.kind===kind&&(x.site||'')===site&&date(x.published)&&x.published<=limit).map(x=>x.ym));
    const missing=[];
    for(let m=month(base,1);m<=closed;m=month(m,1)){
      if(kind!=='气温'&&m.endsWith('-01')||kind==='工业'&&m.endsWith('-02'))continue;
      if(!occupied.has(m))missing.push(m);
    }
    const last=[...occupied,base].sort().at(-1);
    for(const m of missing)list.push({id,kind,site,period:m,last,why:m<last?'中间缺期':'统计期已结束，关注发布'});
    lines.push({id,kind,site,base,last,n:missing.length});
  };
  for(const id of Object.keys(r.areas)){
    add(id,'用电',r.base);
    const g=arr(src.sector?.groups).find(q=>q.id===id);
    if(g)add(id,'分项',g.history.at(-1)?.ym);
    if(id!=='cn'){
      const industry=arr(src.industry?.regions).find(q=>q.id===id);
      if(industry)add(id,'工业',industry.facts.at(-1)?.ym);
      const sites=arr(src.cities?.regions).find(q=>q.id===id)?.sites;
      for(const site of arr(sites))add(id,'气温',src.cities.metEnd,site.name);
    }else add(id,'气温',src.climate?.metEnd,'十城加权');
  }
  return {closed,lines,list};
}

// 只对照已打包的月表来源文件。不能从归档文件修改时间推算原始发布日期。
const originals={national:'data/forecast/national-electricity.csv',south:'data/forecast/south-five-monthly.csv'};
function sourceIndex(csv){
  check(typeof csv==='string'&&csv.length<3000000,'原始月表未载入');
  const lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/),header=lines[0].split(',');
  check(header[0]==='period'&&new Set(header).size===header.length,'原始月表列名异常');
  const out=new Map();
  lines.slice(1).forEach((line,i)=>{
    if(!line.trim())return;
    const parts=[...line.matchAll(/(?:^|,)("(?:[^"]|"")*"|[^,"]*)(?=,|$)/g)].map(m=>m[1]);
    check(parts.join(',')===line&&parts.length===header.length,'原始月表行列数异常');
    const fields=Object.fromEntries(parts.map((v,j)=>[header[j],v.startsWith('"')?v.slice(1,-1).replaceAll('""','"'):v]));
    check(ym(fields.period)&&!out.has(fields.period),'原始月表统计期异常或重复');
    out.set(fields.period,{...fields,line:i+2});
  });
  return out;
}
function sourceCompare(x,tables){
  const national=x.id==='cn',name=national?'national':'south',t=tables[name];
  const amount=national?'total':x.id,total=national?'ytd':x.id+'_ytd',divisor=national?1:10000;
  const base={file:originals[name],line:'',unit:national?'亿千瓦时':'万千瓦时',amount,total};
  if(x.source!=='归档')return {...base,file:'当前补录',amount:'单月电量',total:'累计电量',unit:'亿千瓦时',state:'补录另核',note:'按补录的资料日期及来源核实'};
  if(!t?.get)return {...base,state:'未读取',note:'原始月表不可用或格式异常'};
  const src=t.get(x.period);
  if(!src)return {...base,state:'待复核',note:'原始月表缺少该期'};
  const numeric=v=>/^\d+(?:\.\d+)?$/.test(v??'')&&Number(v)>0?Number(v)/divisor:null;
  const monthly=numeric(src[amount]),ytd=numeric(src[total]),differences=[];
  const matches=(p,q)=>finite(p)&&finite(q)&&Math.abs(p-q)<.00000051;
  if(!matches(ytd,x.ytd))differences.push('累计值');
  if(x.type==='单月列报'){
    if(!matches(monthly,x.actual))differences.push('单月值');
  }else if(src[amount]!=='')differences.push('单月口径');
  let previous='',prior=null;
  if(x.type==='累计差分'||x.type==='单月列报'&&x.previous?.source==='归档'){
    const last=t.get(month(x.period,-1));previous=last?.line||'';
    prior=numeric(last?.[total]);
    if(!finite(ytd)||!finite(prior)||!matches(prior,x.previous?.ytd)||(x.type==='累计差分'&&!matches(ytd-prior,x.actual)))differences.push('累计差分依据');
  }
  if(national){
    if(!date(src.published)||src.published!==x.published)differences.push('资料日期');
    if(!str(src.url)||src.url!==x.ref||(src.month_url||'')!==(x.monthURL||''))differences.push('来源链接');
  }
  return {...base,line:src.line,previous,prior,monthly,ytd,raw:src[amount],rawYtd:src[total],day:src.published||'',url:src.url||'',monthURL:src.month_url||'',
    state:differences.length?'待复核':'归档相符',note:differences.length?'检查'+differences.join('、'):
      national?'原表数值、口径、资料日期和链接相符':'按万千瓦时转亿千瓦时核对，逐期出处及日期另查'};
}
// 94—95 轮。将月表分项、另一张表的同月总量、同一统计期的发布线索分别列出。
// 来源表的更新日、年度材料和同月转载均不能自动成为原月表的首次发布日期。
const references={southEvidence:'data/econ/south-monthly-sources.json',annual:'data/econ/annual-review.json'};
const parts=['第一产业','第二产业','第三产业','城乡居民'];
const safeLink=url=>typeof url==='string'&&/^https?:\/\/[a-z0-9.-]+(?=\/|$)[^\s<>"'\\]*$/i.test(url);
function splitDelta(x,src,tables){
  if(x.id!=='cn'||!x.flagged||x.compare.state!=='归档相符'||x.previous?.source!=='归档')return null;
  const raw=tables.national?.get(x.period),prev=tables.national?.get(month(x.period,-1));
  const pick=ym=>arr(src?.national?.rows).find(t=>t.ym===ym),now=pick(x.period),prior=pick(x.previous.period);
  if(!raw||!prev||!now||!prior||x.previous.period!==prev.period||sourceCompare(x.previous,tables).state!=='归档相符')return null;
  const read=(r,k,n)=>/^\d+(?:\.\d+)?$/.test(r[k]??'')&&finite(n)&&Number(r[k])===n;
  const values=[];
  for(const [i,k] of ['primary','secondary','tertiary','resident'].entries()){
    const cum='ytd_'+k;
    if(!read(raw,k,now.levels?.[i+1])||!read(raw,cum,now.ytd?.[i+1])||!read(prev,cum,prior.ytd?.[i+1]))return null;
    values.push(round(Number(raw[cum])-Number(prev[cum])-Number(raw[k])));
  }
  const residual=round(x.delta-values.reduce((s,t)=>s+t,0)),maximum=Math.max(...values.map(Math.abs));
  const top=maximum?parts.filter((_,i)=>Math.abs(values[i])===maximum).join('、'):'';
  return {values,residual,top};
}
function sourceClues(x,doc,cut){
  if(doc?.indicator!=='全社会用电量'||doc.unit!=='亿千瓦时'||!object(doc.sources))return [];
  const cumulative=x.period.slice(0,4)+'-01_'+x.period.slice(-2),result=[];
  for(const obs of arr(doc.observations)){
    if(obs?.province!==x.place||!Object.hasOwn(doc.sources,obs.source))continue;
    const summed=obs.periodId===cumulative,one=obs.periodId===x.period&&x.type==='单月列报';
    if(!summed&&!one)continue;
    const s=doc.sources[obs.source];
    if(!date(s?.date)||s.date.slice(0,7)<=x.period||s.date>cut||!str(s.title)||!safeLink(s.url))continue;
    const qty=summed?x.ytd:x.actual,series=summed?'累计':'单月';
    const resultText=finite(obs.value)&&obs.value>0&&finite(qty)?series+' '+fmt(obs.value)+'，与月表相差 '+signed(round(obs.value-qty)):
      finite(obs.yoy)&&obs.value==null?series+'同比 '+fmt(obs.yoy)+'%，仅有增速':'';
    if(!resultText)continue;
    result.push({source:s.title,date:s.date,url:s.url,period:obs.periodId,text:resultText});
  }
  return result;
}
function diagnose(x,a,tables){
  const src=a.env.source||a.env.r?.source,cut=date(a.audit.edition)&&a.audit.edition<a.day?a.audit.edition:a.day;
  const d={parts:null,sector:null,annual:null,leads:[],next:null,updated:''};
  if(x.source!=='归档')return d;
  d.updated=x.id!=='cn'&&date(src?.monthly?.sourceUpdated)?src.monthly.sourceUpdated:'';
  if(x.compare.state!=='归档相符')return d;
  if(x.flagged&&x.following?.source==='归档'&&x.following.type==='单月列报'&&finite(x.following.delta)&&sourceCompare(x.following,tables).state==='归档相符'){
    // 仅固定其余数值，反算把这期累计调至差额为零时的下一期差额。
    d.next=round(x.delta+x.following.delta);
  }
  if(x.id==='cn'){
    d.parts=splitDelta(x,src,tables);
    return d;
  }
  d.leads=sourceClues(x,tables.southEvidence,cut);
  if(x.type==='单月列报'){
    const group=arr(src?.sector?.groups).find(g=>g.id===x.id);
    const matches=arr(group?.history).filter(t=>t.ym===x.period&&t.kind==='month');
    const t=matches.length===1?matches[0]:null;
    if(finite(t?.total)&&t.total>0&&str(group.source)){
      d.sector={name:group.source,value:t.total,gap:round(t.total-x.actual),diff:finite(x.change)?round(t.total-x.change):null};
    }
  }
  if(x.period.endsWith('-12')&&tables.annual?.unit==='亿千瓦时'){
    const matches=arr(tables.annual.rows).filter(t=>t?.region===x.place&&String(t.year)===x.period.slice(0,4));
    const v=matches.length===1?matches[0]:null;
    if(v&&str(v.sourceName)&&safeLink(v.sourceUrl)&&/^\d+(?:\.\d+)?$/.test(v.reported)&&Number(v.reported)>0){
      d.annual={name:v.sourceName,value:v.reported,gap:round(Number(v.reported)-x.ytd),url:v.sourceUrl};
    }
  }
  return d;
}
const amountDue=x=>x.flagged&&x.review?.kind!=='keep';
const dateDue=x=>!x.published&&x.trace?.kind!=='initial';
const hasClue=x=>!!x.evidence?.leads.length;
const majorDue=x=>big(x)&&amountDue(x);
const route=(n,x)=>'#load/lab/'+n+'/'+x.id+'/'+x.period;
function coverage(a){
  const rows=a.rows,items=test=>rows.filter(test).length;
  return {priority:items(majorDue),delta:items(amountDue),missing:items(dateDue),
    both:items(x=>dateDue(x)&&amountDue(x)),residual:items(x=>x.type==='累计差分'),
    leads:items(hasClue),leadDates:items(x=>dateDue(x)&&hasClue(x)),sector:items(x=>x.evidence?.sector),
    annual:items(x=>x.evidence?.annual),split:items(x=>x.evidence?.parts)};
}
function guidance(x){
  const d=x.evidence,advice=[];
  if(x.compare?.state==='待复核'||x.compare?.state==='未读取')advice.push('先核对归档文件及行列');
  if(amountDue(x)){
    if(d?.parts?.top)advice.push('先核对'+d.parts.top+'本月列报及前后两期累计的范围与版次');
    else if(d?.sector)advice.push('对照分项表当月总量，追查前后两期累计的修订依据');
    else advice.push('核对单月、上月累计与本月累计的统计范围和版次');
    if(finite(d?.next))advice.push('复核调整本期累计对下期的影响');
  }
  if(dateDue(x))advice.push(hasClue(x)?'沿同期资料核实首发文件、日期及是否修订':'按地区、统计期和指标代码查找首发文件及日期');
  if(x.type==='累计差分')advice.push('查找独立单月原文，未取得前保留差分标记');
  if(x.bad.length||x.reviewExpired||x.traceExpired||traceState(x)==='日期不一致')advice.push('复查资料与当前版本是否对应');
  return advice.join('。')||'保留本版记录';
}
async function loadOriginals(ctx){
  const tables={};
  await Promise.all(Object.entries({...originals,...references}).map(async([k,path])=>{
    try{
      const data=await ctx.read(path);
      tables[k]=Object.hasOwn(originals,k)?sourceIndex(data):JSON.parse(data.replace(/^\uFEFF/,''));
    }catch{tables[k]=null}
  }));
  return tables;
}
function attachSources(a,tables){
  let matched=0,issues=0,missing=0;
  a.referenceGaps=[];
  if(!Array.isArray(tables.southEvidence?.observations)||!object(tables.southEvidence?.sources)||tables.southEvidence?.indicator!=='全社会用电量'||tables.southEvidence?.unit!=='亿千瓦时')a.referenceGaps.push('五省区月度资料');
  if(!Array.isArray(tables.annual?.rows)||tables.annual?.unit!=='亿千瓦时')a.referenceGaps.push('年度复核表');
  for(const x of a.rows){
    x.compare=sourceCompare(x,tables);
    x.evidence=diagnose(x,a,tables);
    if(x.compare.state==='归档相符')matched++;
    if(x.compare.state==='待复核')issues++;
    if(x.compare.state==='未读取')missing++;
  }
  a.checked={matched,issues,missing,total:matched+issues+missing};
  return a;
}
function matchTable(a){
  const rows=a.index.map(x=>{
    const t=x.compare;
    return [x.place,label(x.period),x.type,t.state,t.note,t.file,t.line,t.previous,t.unit,t.amount,t.total,t.raw,t.rawYtd,round(t.monthly),round(t.ytd),round(t.prior),
      x.actual,x.ytd,x.ref,t.day,t.url,t.monthURL];
  });
  return [['地区','统计期','口径','内部核对','说明','归档文件','原始行号','差分上期行号','原表单位','单月列','累计列','原表单月','原表累计','换算单月（亿千瓦时）','换算累计（亿千瓦时）','上期累计（亿千瓦时）',
    '工作台单月或差分（亿千瓦时）','工作台累计（亿千瓦时）','工作台依据','原始表列日期','原始表列链接','原始表单月另列链接'],...rows];
}
function matchSummary(a){
  const y=a.checked;
  return pane('月表与归档文件对照',note('按地区和统计期核对 '+y.total+' 条原归档记录，'+y.matched+' 条相符，'+y.issues+' 条需复核，'+y.missing+' 条未读取。仅核对本地归档间的对应关系。发布机构、首次发布日期及修订版仍需逐项核实。',!!(y.issues||y.missing))+
    actions(btn('compare','导出原始行列对照表')+'<a href="./'+originals.national+'" download>全国原始月表</a><a href="./'+originals.south+'" download>五省区原始月表</a>'));
}
function matchEvidence(row){
  const t=row.compare,desc=t.line?'　·　第 '+t.line+' 行　·　'+t.amount+' / '+t.total+(t.previous?'　·　上期第 '+t.previous+' 行':''):'';
  return note(t.state+'　'+t.file+desc+'　'+t.note,t.state==='待复核'||t.state==='未读取')+
    (t.line?table(['原表单位','原始单月','原始累计','换算单月（亿千瓦时）','换算累计（亿千瓦时）'],[[t.unit,t.raw||'—',t.rawYtd||'—',fmt(t.monthly),fmt(t.ytd)]]):'');
}
// 与统一更新中心使用完全相同的列。只给统计期、类别、地区和站点，缺失值与出处不代填。
function missingTemplate(b,columns){
  check(Array.isArray(columns)&&columns.length===13&&columns[0]==='类别'&&columns[12]==='来源','请回统一数据更新中心下载现行模板。');
  const rows=b.progress.list.slice().sort((x,y)=>x.period.localeCompare(y.period)||x.id.localeCompare(y.id)||x.kind.localeCompare(y.kind));
  return [columns.slice(),...rows.map(x=>[x.kind,names[x.id],x.period,'','','','',x.site,'','','','',''])];
}
function actionFor(x){
  const notes=[];
  if(x.flagged&&x.review?.kind!=='keep')notes.push(proposal(x.review)?'核实纠偏建议':x.review?.kind==='wait'?'继续核实差额':'核对列报与累计');
  if(x.bad.length)notes.push(...x.bad);
  if(x.compare?.state==='待复核')notes.push('归档行列不符');
  if(!x.published&&x.trace?.kind!=='initial')notes.push('追溯首次发布日期');
  if(x.reviewExpired||x.traceExpired)notes.push('旧登记待重核');
  if(x.type==='累计差分')notes.push('查找单月独立发布资料');
  if(traceState(x)==='日期不一致')notes.push('复核首次与本版日期口径');
  return notes.join('、');
}
function monitor(account,events){
  const {env,day,rows}=account,updates=changes(env.r,events,day),progress=gaps(env,day);
  const tasks=rows.map(x=>({x,reason:actionFor(x)})).filter(o=>o.reason);
  tasks.sort((a,b)=>Number(majorDue(b.x))-Number(majorDue(a.x))||(amountDue(b.x)?Math.abs(b.x.delta):0)-(amountDue(a.x)?Math.abs(a.x.delta):0)||b.x.period.localeCompare(a.x.period)||a.x.id.localeCompare(b.x.id));
  return {updates,progress,tasks};
}
const num=(name,value,unit='条')=>({name,value,unit});
function brief(n,a,b){
  const {audit,rows,undated,flags,stale}=a,title=titles[n];
  const source='全国与五省区全社会用电月表及当前采用的补录，五省区共同期 '+audit.common+'，资料版本 '+edition(audit.edition);
  if(n===51){
    const major=flags.filter(big).length,first=flags[0],kept=flags.filter(x=>x.review?.kind==='keep').length,fix=flags.filter(x=>proposal(x.review)).length;
    return {title,source,summary:'共核对 '+rows.length+' 条用电月表记录，'+flags.length+' 条的差额绝对值达到 0.01 亿千瓦时，其中 '+major+' 条达到 10 亿千瓦时。'+
      (first?'差额绝对值最大的是'+first.place+' '+label(first.period)+'，累计差分减去单月列报为 '+signed(first.delta)+' 亿千瓦时。':'')+'已登记保留列报值 '+kept+' 条、纠偏建议 '+fix+' 条。',
      metrics:[num('达到筛选值',flags.length),num('达到 10 亿千瓦时',major),num('保留列报值',kept),num('纠偏建议',fix),num('未定结论',flags.length-kept-fix)],
      limits:'差额可能来自统计范围、修订或取整。人工结论仅供复核，纠偏建议不写回底表。'};
  }
  if(n===52){
    const added=a.manualDates.length,residual=rows.filter(x=>x.type==='累计差分').length;
    return {title,source,summary:'全国及五省区 '+rows.length+' 条月表记录中，原表 '+undated.length+' 条未列逐期资料日期。其中 '+added+' 条已补登记首次发布证据。另有 '+residual+' 条单月值由累计差分推算。',
      metrics:[num('原表日期缺项',undated.length),num('缺项中补登记首次发布日期',added),num('缺项中仍需追溯首次日期',undated.length-added),num('累计差分推算',residual),num('待重核登记',stale.filter(x=>x.n===52).length)],
      limits:'逐期资料日期可能对应修订版。手工登记未改变台账日期或回测可见范围，无法据此还原当时全部可得资料。'};
  }
  const {updates,progress,tasks}=b,changed=updates.filter(x=>x.priorDate).length,issues=a.inventory.filter(x=>x.problems||!x.consistent).length;
  const matched=a.checked,status=coverage(a);
  const comparison=matched?'归档内部核对相符 '+matched.matched+' 条，需复核 '+matched.issues+' 条，未读取 '+matched.missing+' 条。':'';
  const items='其中 '+status.priority+' 项差额达到 10 亿千瓦时，'+status.both+' 项同时待核差额和首次发布日期。'+(status.leadDates?'有 '+status.leadDates+' 项可查同一统计期的资料日期，尚未核实首发版本。':'');
  return {title,source:source+'。另核对分项、工业、气象资料与归档版本。',
    summary:'截至 '+progress.closed+' 月末，按当前版台账有 '+progress.list.length+' 个增量条目需跟进。当前采用 '+updates.length+' 条补录，其中 '+changed+' 条有更早版本。用电月表有 '+tasks.length+' 个地区与统计期组合需复核。'+items+comparison,
    metrics:[num('增量跟进',progress.list.length,'项'),num('当前采用补录',updates.length),num('其中有前版',changed),num('用电复核待办',tasks.length,'项'),num('归档字段或版本待查',issues,'张'),num('补录日期异常',updates.filter(x=>x.status==='日期异常').length),
      ...(matched?[num('归档内部相符',matched.matched),num('原始文件待复核',matched.issues),num('原始记录未读取',matched.missing)]:[]),num('大额差额待核',status.priority,'项'),num('差额及首发日期均待核',status.both,'项'),num('首发待核中有日期线索',status.leadDates,'项')],
    limits:'跟进范围由已结束月份与本版台账确定，按地区、类别、站点和统计期计数，不表示发布逾期。人工登记仅改变复核状态。归档文件内部一致性不代表已向原发布单位核实。'};
}
function edition(x){return x==='latest'?'最新可用版':x==='base'?'归档版':x||'待核'}
const e=x=>String(x??'').replace(/[<>&"']/g,m=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[m]));
const note=(s,warn=false)=>'<p class="'+(warn?'lr-alert':'lr-note')+'">'+e(s)+'</p>';
const pane=(name,body)=>'<section class="lr-section"><h3>'+e(name)+'</h3>'+body+'</section>';
const more=(title,body)=>'<details><summary>'+e(title)+'</summary>'+body+'</details>';
const cards=items=>'<div class="lr-cards">'+items.map(([a,b,c])=>'<div><small>'+e(a)+'</small><strong>'+e(b)+'</strong><span>'+e(c)+'</span></div>').join('')+'</div>';
const actions=s=>'<div class="lr-actions">'+s+'</div>';
const btn=(id,title,primary=false,disabled=false,target='')=>'<button type="button" data-qty="'+e(id)+'" data-target="'+e(target)+'"'+(primary?' class="lr-primary"':'')+(disabled?' disabled':'')+'>'+e(title)+'</button>';
const options=(k,name,values,selected,filter=false)=>'<label>'+e(name)+'<select data-q-'+(filter?'filter':'entry')+'="'+k+'">'+Object.entries(values)
  .map(([value,label])=>'<option value="'+e(value)+'"'+(value===selected?' selected':'')+'>'+e(label)+'</option>').join('')+'</select></label>';
const input=(k,title,value,type='text',size=80)=>'<label>'+e(title)+'<input data-q-entry="'+k+'" type="'+type+'" value="'+e(value)+'"'+(type==='text'?' maxlength="'+size+'"':'')+(type==='number'?' min="0.000001" step="0.000001"':'')+'></label>';
const table=(head,rows,display=e)=>rows.length?'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+head.map(v=>'<th scope="col">'+e(v)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>'<td>'+display(v,i,row)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':note('当前条件下没有记录。');
const link=(url,alias)=>/^https?:\/\/[a-z0-9.-]+(?=\/|$)[^\s<>"'\\]*$/i.test(url||'')?
  '<a href="'+e(url)+'" target="_blank" rel="noopener noreferrer">'+e(alias||url)+'</a>':e(url||'未列');
const stat='<p role="status" aria-live="polite" data-q-message></p>';
function rowSource(x){
  const id=x.id,base=x.source==='归档'&&id!=='cn'?'指标代码':'资料依据';
  return '<p>'+base+'　'+link(x.ref)+'　'+(x.monthURL?'单月另见 '+link(x.monthURL,'单月资料')+'　':'')+
    '资料日期　'+e(x.published||'未列')+'</p>';
}
function cluePanel(x){
  const d=x.evidence;
  if(!d)return '';
  const p=d.parts,s=d.sector,y=d.annual;
  let info='';
  if(p)info+=table([...parts,'未分配差额','合计'],[[...p.values,p.residual,x.delta].map(signed)])+
    note('各分项均按本期累计减上期累计再减本期列报计算。未分配差额为总差额减四项之和。分项差额只能定位需复核的栏目。');
  if(!p&&x.id==='cn'&&x.flagged&&x.source==='归档')info+=note('本期或上期分项与归档未能对应，暂不展示分项分解。',true);
  if(s)info+=note('同月分项表（'+s.name+'）总量 '+fmt(s.value)+'，分项表减单月列报为 '+signed(s.gap)+'，分项表减累计差分为 '+signed(s.diff)+'。两表可能取自同一来源。');
  if(y)info+='<p>'+link(y.url,'年度复核表 · '+y.name)+'　全年 '+e(y.value)+'，较 12 月累计相差 '+e(signed(y.gap))+'。仅对照全年总量。</p>';
  if(finite(d.next))info+=note('相邻期影响试算　若只调整本期累计使本期差额归零，下期差额将由 '+signed(x.following.delta)+' 变为 '+signed(d.next)+'。此处未修改原值。');
  if(d.leads.length)info+=table(['参考资料','资料所列日期','覆盖范围及与月表的比较'],
    d.leads.map(l=>[l,l.date,l.text]),(v,i)=>i===0?link(v.url,v.source):e(v))+
    note('以上仅为同一统计期的查证线索，尚未核实首次发布版本。资料所列日期不填入原表，不进入历史回放。');
  if(!x.published&&d.updated)info+=note('汇编表更新于 '+d.updated+'。'+(dateDue(x)?'本期首次发布日期仍需单独核实。':'首发日已另行登记，原表日期保留为空。'));
  return '<h4>交叉核对与下一步</h4>'+info+note(guidance(x)+'。');
}
const taskFilters={
  all:['全部待办',()=>true],large:['优先核对大额',majorDue],delta:['差额待核',amountDue],date:['首发日期待查',dateDue],
  both:['两项均待核',x=>amountDue(x)&&dateDue(x)],clues:['有同期日期线索',x=>dateDue(x)&&hasClue(x)],
  residual:['仅有累计差分',x=>x.type==='累计差分']
};
function taskSelection(b,f={}){
  const test=Object.hasOwn(taskFilters,f.status)?taskFilters[f.status][1]:taskFilters.all[1];
  return b.tasks.filter(({x})=>(!f.region||f.region===x.id)&&(!f.year||x.period.slice(0,4)===f.year)&&test(x));
}
function taskPanel(a,b,f,list,page,pages){
  const counts=coverage(a),years=[...new Set(a.rows.map(x=>x.period.slice(0,4)))].sort().reverse();
  const select=Object.fromEntries(Object.entries(taskFilters).map(([k,[name,test]])=>[k,name+' · '+b.tasks.filter(t=>test(t.x)).length]));
  const rows=list.slice(page*12,page*12+12).map(({x,reason})=>[x.place,label(x.period),amountDue(x)?signed(x.delta):'—',reason,
    [x.evidence?.parts?.top?'绝对差额较大项为'+x.evidence.parts.top:'',hasClue(x)?'同期有日期线索':'',x.evidence?.sector?'分项表可对照':'',x.evidence?.annual?'年度表可对照':''].filter(Boolean).join('、')||'—',x]);
  const to=(x,n,t)=>'<a href="'+e(route(n,x))+'">'+e(t)+'</a>';
  return pane('月表资料复核　·　'+list.length+' 项',
    note('按地区和统计期合并待办。差额待核 '+counts.delta+' 项，首次发布日期待查 '+counts.missing+' 项，其中 '+counts.both+' 项重叠。另有 '+counts.residual+' 项由累计差分推算。各项可能交叉，合计按去重后的 '+b.tasks.length+' 项计算。')+
    note('首发日期待查记录中有 '+counts.leadDates+' 项具备同期资料日期线索。已找到分项表可对照的省区单月记录 '+counts.sector+' 项、年度表可对照的省区累计记录 '+counts.annual+' 项。旁证不改变原表。')+
    (a.referenceGaps?.length?note('部分旁证未能读取，请重试。缺失资料为'+a.referenceGaps.join('、')+'。',true):'')+
    '<div class="lr-controls">'+options('status','待办类型（数字为全部地区和年份）',select,f.status||'all',true)+options('region','地区',{'':'全部地区',...names},f.region,true)+
    options('year','统计年',{'':'全部年份',...Object.fromEntries(years.map(y=>[y+'年',y+'年']))},f.year?f.year+'年':'',true)+'</div>'+
    actions(btn('export','导出筛选待办',true,!list.length)+btn('complete','导出全部月表核对记录')+
      '<span>第 '+(page+1)+' / '+pages+' 页</span>'+btn('prev','上一页',false,page===0)+btn('next','下一页',false,page>=pages-1))+
    '<div data-q-task-message role="status" aria-live="polite"></div>'+
    table(['地区','统计期','待核差额（亿千瓦时）','待办','可查依据','定位本期'],rows,(x,i)=>i!==5?e(x):
      [amountDue(x)?to(x,51,'核对差额'):'',dateDue(x)||!amountDue(x)?to(x,52,'追溯来源'):''].filter(Boolean).join('　'))+
    note('按大额优先、其余按差额绝对值排序。登记保留列报值后，缺少首次发布日期的记录仍保留。'));
}
function tracePanel(x,a){
  const region=a.env.source?.monthly?.regions?.find(z=>z.id===x.id);
  const latest=region&&!x.published?more('同地区资料线索，使用前请核对统计期与范围',
    '<p>'+e(region.source)+'　'+e(region.ref)+'　'+link(region.url,'打开资料')+'</p>'+note('上述资料只供查找，不自动认定为本期出处。')):'';
  const prev=x.previous;
  return '<h4>'+e(x.place+'　'+label(x.period)+'　'+x.type)+'</h4>'+
    table(['单月列报','上期累计','本期累计','累计差分','差分减单月','来源类型'],[[
      x.type==='单月列报'?fmt(x.actual):'—',fmt(prev?.ytd),fmt(x.ytd),fmt(x.change),
      x.type==='单月列报'?signed(x.delta):'—',x.source]])+
    (x.type==='累计差分'?note('该月仅有差分推算值。请核对本期与前期两份资料，另查独立单月数据。',true):'')+
    matchEvidence(x)+cluePanel(x)+rowSource(x)+(prev?'<h4>上期　'+e(label(prev.period))+'</h4>'+rowSource(prev):'')+latest;
}
function entryPanel(n,x,a){
  const rec=(n===51?x.review:x.trace)||{},expired=n===51?x.reviewExpired:x.traceExpired;
  const explain=n===51?'有依据时可登记保留列报值或建议修订单月、累计值。选择“继续核实”只填写复核人、复核日和待查原因。':
    '请区分首次发布与修订版。仅查到出处时保留日期空缺，统计月末、下载日或底表更新日不可代替发布日期。';
  return '<div data-q-panel tabindex="-1">'+pane(n===51?'登记复核结论　·　亿千瓦时':'登记原始证据　·　亿千瓦时',
    tracePanel(x,a)+note(explain)+(expired?note('原登记与当前记录不匹配。可先导出登记表保留旧证据，再重新核实。',true):'')+
    '<div class="lr-controls">'+options('kind','登记事项',choices[n],rec.kind||(n===51?'wait':'source'))+
    input('reviewer','复核人',rec.reviewer,'text',40)+input('reviewed','复核日期',rec.reviewed||a.day,'date')+
    (n===51?input('value','建议新值（仅修订时填）',rec.value,'number'):'')+'</div>'+
    '<div class="lr-controls">'+input('publisher','原发布单位',rec.publisher)+input('source','原始链接或文件名及页表位置',rec.source,'text',240)+input('issued','原资料发布日期',rec.issued,'date')+'</div>'+
    '<label>核对说明或待查原因<textarea maxlength="240" data-q-entry="note">'+e(rec.note)+'</textarea></label>'+
    '<div data-q-effect>'+(rec.value!=null?note(effect(x,rec.kind,rec.value)):'')+'</div>'+stat+
    actions(btn('save','登记到当前工作台',true)+btn('cancel','放弃未登记修改')+
      (rec.kind||expired?btn('remove','撤销本项登记'):'')+btn('records','导出登记表'))+
    note('登记留在当前标签页。跨刷新保留请点击“纳入研究包”并下载完整文件。原始月表、资料日期与预测不随登记改变。'))+'</div>';
}
function effect(x,kind,value){
  const s=estimate(x,kind,value);
  return '建议值试算　本期差额 '+signed(x.delta)+' → '+signed(s.delta)+' 亿千瓦时。'+
    (finite(s.nextDelta)?'相邻下期差额 '+signed(x.following.delta)+' → '+signed(s.nextDelta)+' 亿千瓦时。':
     finite(s.nextEstimate)?'下期差分推算值将变为 '+fmt(s.nextEstimate)+' 亿千瓦时。':'');
}
function filtered(n,a,f){
  return (n===51?a.flags:a.index).filter(x=>{
    if(f.region&&f.region!==x.id||f.year&&f.year!==x.period.slice(0,4))return false;
    if(n===51)return !f.status||f.status==='large'&&big(x)||f.status==='parts'&&!!x.evidence?.parts||f.status==='todo'&&(!x.review||x.review.kind==='wait')||
      f.status==='proposal'&&proposal(x.review)||f.status==='keep'&&x.review?.kind==='keep'||f.status==='stale'&&x.reviewExpired;
    return !f.status||f.status==='leads'&&hasClue(x)||f.status==='archive'&&['待复核','未读取'].includes(x.compare?.state)||f.status==='absent'&&!x.published||f.status==='todo'&&!x.published&&x.trace?.kind!=='initial'||
      f.status==='manual'&&!!x.trace||f.status==='residual'&&x.type==='累计差分'||f.status==='stale'&&x.traceExpired||
      f.status==='conflict'&&traceState(x)==='日期不一致';
  });
}
function heading(n,a){
  const {flags,undated,rows,manualDates}=a;
  if(n===51)return cards([['差额达到筛选值',flags.length+' 条','按差额绝对值降序排列'],['其中至少 10 亿千瓦时',flags.filter(big).length+' 条','优先复核，不改变原口径'],
    ['已登记保留',flags.filter(x=>x.review?.kind==='keep').length+' 条','依据原资料保留列报值'],['已提纠偏建议',flags.filter(x=>proposal(x.review)).length+' 条','建议值未代入计算']])+
    note('差额＝本期累计－上期累计－独立单月列报值，单位为亿千瓦时。按绝对值至少 0.01 筛选。1—2 月合计及累计反推的单月值单列，不作差额判断。');
  return cards([['用电月表',rows.length+' 条','含首两月合计及差分推算'],['原表未列逐期日期',undated.length+' 条','按原记录统计'],['其中补登记首次日期',manualDates.length+' 条','人工证据仍需复核'],
    ['累计差分推算',rows.filter(x=>x.type==='累计差分').length+' 条','缺独立单月观测']])+
    note('先列原表未给日期的记录，再按统计期从近到远显示。已列日期仍需对照原文。补充证据与原表并列，不能自动用于历史回测。');
}
function queue(n,a,f,list,page,pages,selected){
  const flag=n===51;
  const status=flag?{'':'全部差额',large:'至少 10 亿千瓦时',parts:'可按四分项分解',todo:'未定结论',proposal:'纠偏建议',keep:'保留列报值',stale:'登记待重核'}:
    {'':'全部记录',archive:'归档不符或未读取',leads:'同期有日期线索',absent:'原表未列日期',todo:'缺项中待追溯首次日期',manual:'已登记证据',residual:'累计差分推算',conflict:'首次与本版日期不同',stale:'登记待重核'};
  const years=[...new Set(a.rows.map(x=>x.period.slice(0,4)))].sort().reverse().map(y=>[y+'年',y+'年']);
  const header=flag?['地区','统计期','单月列报','累计差分','差额','复核进度','操作']:['地区','统计期','口径','原表资料日期','登记发布日期','追溯进度','操作'];
  const rows=list.slice(page*12,page*12+12).map(x=>[x.place,label(x.period),...(flag?[fmt(x.actual),fmt(x.change),signed(x.delta),reviewState(x)]:
    [x.type,x.published||'未列',x.trace?.issued||'—',traceState(x)]),key(x)]);
  return pane((flag?'差额清单':'逐期来源清单')+'　·　'+list.length+' 条',
    '<div class="lr-controls">'+options('region','地区',{'':'全部地区',...names},f.region,true)+
    options('year','统计年',{'':'全部年份',...Object.fromEntries(years)},f.year?f.year+'年':'',true)+
    options('status',flag?'筛选条件':'证据情况',status,f.status,true)+'</div>'+
    actions(btn('export','导出筛选明细',false,!list.length)+btn('records','导出登记表')+'<span>第 '+(page+1)+' / '+pages+' 页</span>'+
      btn('prev','上一页',false,page===0)+btn('next','下一页',false,page>=pages-1))+
    '<div data-q-top></div>'+table(header,rows,(v,i)=>i===6?btn('choose',v===selected?'当前项':'核对',v===selected,false,v):e(v)));
}

const rawHead=['地区','统计期','月表口径','独立单月值','本期累计','上期累计','累计差分','差分减列报','原资料日期','原来源或指标代码','另列单月来源','上期来源','上期资料日期'];
const rawRow=x=>[x.place,label(x.period),x.type,x.type==='单月列报'?x.actual:'',x.ytd,x.previous?.ytd??'',round(x.change),x.type==='单月列报'?x.delta:'',x.published||'',x.ref,x.monthURL,x.previous?.ref||'',x.previous?.published||''];
const savedHead=['登记类别','建议值','原发布单位','核对依据','登记发布日期','说明','复核人','复核日'];
function savedRow(n,r){
  return [choices[n][r?.kind]||'',finite(r?.value)?r.value:'',...['publisher','source','issued','note','reviewer','reviewed'].map(k=>str(r?.[k]))];
}
function detailRows(n,list){
  return [[...rawHead,'进度',...savedHead,'试算本期差额','试算下期差额','试算下期差分推算值'],...list.map(x=>{
    const item=n===51?x.review:x.trace,s=proposal(item)?estimate(x,item.kind,item.value):null;
    return [...rawRow(x),n===51?reviewState(x):traceState(x),...savedRow(n,item),s?.delta??'',s?.nextDelta??'',s?.nextEstimate??''];
  })];
}
function storedRows(n,a,records){
  return [['原记录编号','登记状态',...savedHead,'登记时的原始依据（含关联期）'],...Object.entries(records).map(([k,x])=>
    [k,a.stale.some(y=>y.n===n&&y.k===k)?'登记待重核':'当前记录',...savedRow(n,x),str(x?.version)])];
}
const taskRows=b=>[['地区','统计期','类别','站点','现有末期','跟进原因','办理入口'],...b.progress.list.map(x=>
  [names[x.id],x.kind==='气温'?x.period:label(x.period),x.kind,x.site,x.kind==='气温'?x.last:label(x.last),x.why,'#data/updates'])];
// 保留原待办前列，后接可重算分项、另表对照与逐期查证位置。
const extraHead=['优先级','电量单位','归档文件','归档行','上期归档行','归档内部核对','汇编表更新日','第一产业差额','第二产业差额','第三产业差额','城乡居民差额','未分配差额','绝对差额最大的分项',
  '下期原差额','仅调整本期累计使本期差额归零后的下期差额','分项表来源','分项表总量','分项表减单月','分项表减累计差分','年度资料来源','年度公布量','年报减12月累计','年度资料链接',
  '同期旁证','旁证日期（未核实首发）','对照说明（电量为亿千瓦时）','旁证链接','登记首次发布日期','登记首次发布依据','核对动作','差额明细','来源明细'];
function extraRow(x){
  const t=x.compare||{},d=x.evidence||{},p=d.parts,s=d.sector,y=d.annual,clues=arr(d.leads),manual=x.trace?.kind==='initial'?x.trace:null;
  const join=k=>[...new Set(clues.map(l=>l[k]))].join('、');
  return [majorDue(x)?'优先':actionFor(x)?'常规':'无待办','亿千瓦时',t.file,t.line,t.previous,t.state,d.updated,...(p?.values||['','','','']),p?.residual,p?.top,
    x.following?.type==='单月列报'?x.following.delta:'',d.next,s?.name,s?.value,s?.gap,s?.diff,y?.name,y?.value,y?.gap,y?.url,
    join('source'),join('date'),join('text'),join('url'),manual?.issued,manual?.source,guidance(x),x.flagged?route(51,x):'',route(52,x)].map(v=>v??'');
}
const verifyRows=b=>[['复核事项',...rawHead,'差额结论','证据状态','复核入口',...extraHead],...b.tasks.map(({x,reason})=>
  [reason,...rawRow(x),reviewState(x),traceState(x),reason?(amountDue(x)?'#load/lab/51':'#load/lab/52'):'',...extraRow(x)])];
const completeRows=(a,b)=>verifyRows({tasks:[...b.tasks,...a.index.filter(x=>!actionFor(x)).map(x=>({x,reason:''}))]});
const updateRows=b=>[['当前版类别','地区','指标类别','统计期','站点','单位','前期资料日期','前版值','前版来源','采用日期','采用值','采用来源'],...b.updates.map(x=>
  [x.status,names[x.id],x.kind,x.kind==='气温'?x.period:label(x.period),x.site,x.unit,x.priorDate,x.prior,x.priorSource,x.issued,x.now,x.ref])];
function download(ctx,title,rows){
  check(rows.length>1,'当前没有可导出的记录。');
  ctx.csv(title+'.csv',rows.map(row=>row.map(v=>typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v)));
}
function progressPage(a,b,f,list,page,pages){
  const {updates,progress,tasks}=b,increment=taskRows(b),versions=updateRows(b),memo=brief(53,a,b);
  const outstanding=tasks.filter(t=>majorDue(t.x)).length;
  const summary=Object.entries(names).map(([id,name])=>{
    const scope=progress.list.filter(x=>x.id===id);
    return [name,label(a.env.r.areas[id]?.asOf),...['用电','分项','工业','气温'].map(k=>
      progress.lines.some(t=>t.id===id&&t.kind===k)?scope.filter(x=>x.kind===k).length:'—'),tasks.filter(t=>t.x.id===id).length];
  });
  const inv=a.inventory.map(t=>[t.title,t.asOf||'—',t.period||'—',t.n,t.problems,t.consistent?'归档月相同':'需复核']);
  return cards([['可跟进至',progress.closed,'仅按已结束月份列示'],['增量待跟进',progress.list.length+' 项','用电、分项、工业及气象'],['当前采用的补录',updates.length+' 条',memo.metrics[2].value+' 条有前版'],['用电复核待办',tasks.length+' 项','其中 '+outstanding+' 项涉及大额差异']])+
    pane('各地区资料进度',table(['地区','用电末期','待跟进用电','分项','工业','气象站月','用电复核'],summary)+
      note('“—”表示该地区未纳入相应补录范围。用电和分项按 1—2 月合计统计，工业按 3—12 月单月，气象按站点逐月。复核待办按地区及统计期去重。资料跟进与复核分列。')+
      actions(btn('fill','下载缺项补录模板',true,progress.list.length===0)+btn('gaps','导出增量待办',false,progress.list.length===0)+btn('tasks','导出用电复核待办',false,tasks.length===0)+
        '<a href="#data/updates">统一数据更新中心</a><a href="#load/updates">选择资料版本</a>')+
      note('缺项模板按所选版次列出已结束月份。用最新版本填数，补齐来源和资料日期后，在统一数据更新中心选择“数据补录”。可选择一个本地 CSV 定时检查，应用前需人工确认。')+stat)+
    pane('增量待跟进',note(memo.limits)+table(increment[0],increment.slice(1,21),v=>v==='#data/updates'?'<a href="#data/updates">核对补录</a>':e(v))+
      (progress.list.length>20?note('先列 20 项，完整记录见增量待办。'):'')+
      more('各指标及站点末期',table(['地区','类别','站点','归档末期','现有末期','待跟进'],progress.lines.map(t=>[names[t.id],t.kind,t.site||'—',t.base,t.last,t.n]))))+
    taskPanel(a,b,f,list,page,pages)+
    pane('本版补录与修订对照',actions(btn('updates','导出补录对照',false,!updates.length))+
      (memo.metrics[5].value?note('有 '+memo.metrics[5].value+' 条采用记录的资料日期异常。跟进清单不将异常记录计为已到数。请回统一数据更新中心核对。',true):'')+
      note('对照相同地区、统计期、指标和站点已采用的上一版，按本版资料日期倒序显示前 20 条。气象依次为制冷与采暖度日。')+
      table(versions[0],versions.slice(1,21))+
      more('七张归档底表的字段核对',table(['资料表','归档月','资料末期','条目或序列数','字段待查数','版本'],inv)));
}
async function mount(host,ctx){
  const n=ctx.round;check(Object.hasOwn(titles,n),'请选择第 51 至 53 轮资料核对。');
  if(!local&&!root.LabStageGovernance)await root.LabEnsureScripts(['stage-governance.js']);
  const [env,tables]=await Promise.all([ctx.research(),loadOriginals(ctx)]);if(host.isConnected===false)return;
  const day=today(),storage={};
  for(const stage of (n===53?[51,52]:[n]))storage[stage]=ctx.get(stage);
  let records=object(storage[n]?.records)?storage[n].records:{},a=attachSources(accounts(env,storage,day),tables),b=null;
  if(n===53){
    const current=root.LabRolling?.packageContext?.()||{};
    b=monitor(a,[...arr(env.publicRows||current.publicRows),...arr(env.local||current.local)]);
  }
  let f={region:'',year:'',status:''},list=[],page=0,selected='',dirty=false;
  const target=/^#load\/lab\/(51|52)\/([a-z]{2})\/(20\d\d-\d\d)$/.exec(root.location?.hash||'');
  let missingTarget=false;
  if(target&&Number(target[1])===n){
    const initial={region:target[2],year:target[3].slice(0,4),status:''};
    const id=target[2]+'|'+target[3],i=filtered(n,a,initial).findIndex(x=>key(x)===id);
    if(i>=0){f=initial;page=Math.floor(i/12);selected=id}else missingTarget=true;
  }
  const read=k=>host.querySelector('[data-q-entry="'+k+'"]')?.value??'';
  const alert=(s,warn=false)=>{
    for(const selector of ['[data-q-message]','[data-q-top]','[data-q-task-message]']){
      const box=host.querySelector(selector);
      if(box){box.textContent=s;box.className=warn?'lr-alert':'lr-note'}
    }
  };
  const pick=()=>list.find(x=>key(x)===selected);
  const focus=()=>host.querySelector('[data-q-panel]')?.focus?.();
  const links=actions([47,51,52,53].filter(i=>i!==n).map(i=>ctx.link(i,titles[i]||'数据质量与模型证据')).join('')+'<a href="#data/updates">统一数据更新中心</a>');
  function draw(publish=false){
    const stale=a.stale.filter(x=>n===53||x.n===n).length;
    let body=note('本版采用 '+edition(a.audit.edition)+'，五省区共同统计至 '+a.audit.common+'。摘要按本版全部记录统计，筛选只改变明细。')+
      (stale?note('有 '+stale+' 条登记与当前版次或原值不一致，未计入人工复核结果。切回对应版本核对，或导出原登记后重新登记。',true):'');
    if(n===53){
      list=taskSelection(b,f);
      const pages=Math.max(1,Math.ceil(list.length/12));
      page=Math.max(0,Math.min(page,pages-1));
      body+=progressPage(a,b,f,list,page,pages);
    }
    else{
      list=filtered(n,a,f);
      const pages=Math.max(1,Math.ceil(list.length/12));
      page=Math.max(0,Math.min(page,pages-1));
      const visible=list.slice(page*12,page*12+12);
      if(!visible.some(x=>key(x)===selected))selected=visible.length?key(visible[0]):'';
      if(missingTarget)body+=note('所选地区与统计期在当前版本没有匹配项，请重新选择。',true);
      body+=heading(n,a)+queue(n,a,f,list,page,pages,selected)+(!missingTarget&&pick()?entryPanel(n,pick(),a):stat);
    }
    host.innerHTML=body+matchSummary(a)+links;
    if(publish)ctx.publish(n,brief(n,a,b));
  }
  function change(next){
    const update={records:next},nextAccount=attachSources(accounts(env,{...storage,[n]:update},day),tables);
    ctx.set(n,update);
    storage[n]=update;records=next;a=nextAccount;dirty=false;ctx.editing?.(false);
    draw(true);
  }
  host.oninput=ev=>{
    if(!ev.target.dataset?.qEntry)return;
    if(!dirty)ctx.editing?.(true);
    dirty=true;alert('有未登记的修改，请先登记或放弃后再切换记录及导出。',true);
    const effectBox=host.querySelector('[data-q-effect]');
    if(effectBox){
      let s='';
      if(n===51&&proposal({kind:read('kind')})&&read('value')){
        try{s=effect(pick(),read('kind'),read('value'))}catch(err){s=err.message}
      }
      effectBox.innerHTML=s?note(s):'';
    }
  };
  host.onchange=ev=>{
    const el=ev.target,k=el.dataset?.qFilter;
    if(!k){if(el.dataset?.qEntry)host.oninput(ev);return}
    if(!['region','year','status'].includes(k))return;
    if(dirty){el.value=k==='year'&&f.year?f.year+'年':f[k];alert('请先登记修改或放弃未登记修改。',true);return}
    missingTarget=false;f[k]=k==='year'?el.value.slice(0,4):el.value;selected='';page=0;draw();
  };
  host.onclick=ev=>{
    const btn=ev.target.closest?.('button[data-qty]'),cmd=btn?.dataset.qty;
    if(!cmd||btn.disabled)return;
    try{
      if(dirty&&!['save','cancel'].includes(cmd))throw Error('请先登记修改或放弃未登记修改。');
      if(cmd==='choose'){missingTarget=false;selected=btn.dataset.target;draw();focus();return}
      if(cmd==='prev'||cmd==='next'){page+=cmd==='prev'?-1:1;draw();return}
      if(cmd==='cancel'){dirty=false;ctx.editing?.(false);draw();alert('未登记修改已放弃。');return}
      if(cmd==='save'){
        const row=pick();check(row,'请先选择当前期。');
        const raw=Object.fromEntries(['kind','value','reviewed','reviewer','publisher','issued','source','note'].map(k=>[k,read(k)]));
        const record=entry(n,row,raw,day);
        change({...records,[selected]:record});
        alert(row.place+' '+label(row.period)+' 已登记。请纳入研究包并保存文件。');return;
      }
      if(cmd==='remove'){
        if(!root.confirm?.('撤销本期工作台登记？归档原值和已下载文件保持不变。'))return;
        const next={...records};delete next[selected];change(next);alert('已撤销本期工作台登记。');return;
      }
      if(cmd==='export')download(ctx,titles[n]+'_筛选明细',n===53?verifyRows({tasks:list}):detailRows(n,list));
      if(cmd==='complete')download(ctx,'全部月表核对记录',completeRows(a,b));
      if(cmd==='records')download(ctx,titles[n]+'_人工登记',storedRows(n,a,records));
      if(cmd==='fill')download(ctx,'月度缺项补录模板_'+b.progress.closed,missingTemplate(b,nodeColumns||root.MonthlyRegister?.columns));
      if(cmd==='compare')download(ctx,'月表原始行列对照',matchTable(a));
      if(cmd==='gaps')download(ctx,'月度增量跟进',taskRows(b));
      if(cmd==='tasks')download(ctx,'月表复核待办',verifyRows(b));
      if(cmd==='updates')download(ctx,'补录修订对照',updateRows(b));
      alert('已请求下载核对表。请确认文件已保存。');
    }catch(err){alert(err.message,true)}
  };
  draw(true);
  if(target&&selected&&!missingTarget)focus();
}
return {mount,accounts,coverage,taskSelection,completeRows,entry,estimate,gaps,changes,monitor,brief,filtered,detailRows,taskRows,verifyRows,updateRows,sourceIndex,sourceCompare,attachSources,matchTable,missingTemplate};
});
