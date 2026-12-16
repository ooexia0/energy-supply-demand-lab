/* 跨省送受电复盘。留档为只读基准，双端抄表和归因依据按资料日期保留修订。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const I=node?require('./indicator-register'):root.IndicatorRegister;
const X=node?require('./interchange'):root.Interchange;
const J=node?require('./forecast-log'):root.ForecastLog;
const labels=['协议送出','实际送出','实际收到','来水影响','通道受限影响','临时互济影响'];
const columns=['年月','送端','受端',...labels.map(x=>x+'（亿千瓦时）'),'电力时点（北京时间）',...labels.map(x=>x+'（万千瓦）'),'资料日期','双端数据来源','归因依据','协议内确认执行电量（亿千瓦时）','协议内确认执行电力（万千瓦）'];
const codes=['ym','from','to','contractE','sentE','receivedE','waterE','limitE','aidE','time','contractP','sentP','receivedP','waterP','limitP','aidP','published','source','evidence','confirmedE','confirmedP'];
const units={E:'亿千瓦时',P:'万千瓦'};
const area=v=>X.places.find(k=>X.names[k]===v);
const num=Number.isFinite;
const zero=n=>Math.abs(n)<1e-8?0:n;
const diff=(a,b)=>num(a)&&num(b)?zero(a-b):null;
const sum=(rows,k)=>zero(rows.reduce((s,x)=>s+(x[k]??0),0));
const check=(ok,m)=>{if(!ok)throw Error(m)};
const validDate=v=>/^20\d\d-\d\d-\d\d$/.test(v)&&num(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const safe=v=>v.length<=360&&!/[\x00-\x1f<>\uFFFD]|^[=+\-@]/.test(v);
const width=columns.length;
const name=x=>X.names[x.from]+' → '+X.names[x.to];
const line=x=>codes.map(k=>k==='from'||k==='to'?X.names[x[k]]:String(x[k]??''));
const encode=items=>R.encode([columns,...items.map(x=>x.fields||line(x))]);
function parse(rows,existing=[],today=I.today()){
  check(Array.isArray(rows)&&rows.length+existing.length<=6000,'单份研究包最多保存 6000 行送受电实绩');
  const current=new Map(existing.map(x=>[x.key,x]));
  return rows.map((row,i)=>{
    const fail=(ok,msg)=>check(ok,'第 '+(i+2)+' 行，'+msg);
    fail(Array.isArray(row)&&row.length===width&&row.every(v=>typeof v==='string'&&v.trim()===v),'请核对字段和列数');
    const [ym,from,to]=row;
    const x={ym,from:area(from),to:area(to),time:row[9],published:row[16],source:row[17],evidence:row[18],fields:row.slice()};
    fail(/^20\d\d-(0[1-9]|1[0-2])$/.test(ym)&&ym<=I.closed(today),'实绩仅接收已结束的自然月，月份格式 YYYY-MM');
    fail(x.from&&x.to&&x.from!==x.to,'请填两个不同的送受地区');
    fail(validDate(x.published)&&x.published>=ym+'-'+new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5),0)).getUTCDate()&&x.published<=today,'资料日期须在月末至今日之间');
    fail(x.source&&safe(x.source)&&safe(x.evidence),'请填写双端数据来源，来源和依据各限 360 字，不能含公式');
    fail(!x.source.startsWith('教学假设'),'教学算例不能作为实绩导入');
    let observed=false,reported=false;
    for(const kind of ['E','P']){
      const start=kind==='E'?3:10;
      const values=row.slice(start,start+6).map((v,j)=>{
        if(!v)return null;
        fail(/^[+-]?\d+(\.\d+)?$/.test(v)&&v.length<30&&Math.abs(+v)<=50000&&(j>2||+v>=0),'请核对'+columns[start+j]+'，送受量须非负，影响量可正可负，绝对值上限 50000');
        return +v;
      });
      const [contract,sent,received,water,limit,aid]=values;
      const cause=[water,limit,aid].some(num);
      const raw=row[kind==='E'?19:20],confirmed=raw?Number(raw):null;
      fail(!raw||(/^\d+(\.\d+)?$/.test(raw)&&raw.length<30&&num(sent)&&num(contract)&&confirmed<=sent&&(contract>0||confirmed===0)),
        '协议内确认执行量须有对应协议，且不能超过实际送出。零协议的确认量请填 0 或留空');
      if(values.some(num)){
        fail(num(sent)&&num(received),units[kind]+'的实际送出和实际收到必须成对填写，未执行请两端填 0');
        fail(received<=sent,'实际收到不能大于实际送出，请核对两端范围和计量时点');
        fail(!cause||num(contract),'填写影响量时须提供协议送出基数，计划外互济可填 0');
        fail(!num(limit)||limit<=0,'通道受限按减少送出填负值或零，恢复增送请另核');
        x[kind]={contract,sent,received,water,limit,aid,confirmed};
        observed=true;reported=reported||cause;
      }
    }
    fail(observed,'请至少填报一组双端电量或电力');
    fail(x.P?validDate(x.time.slice(0,10))&&x.time.startsWith(ym+'-')&&/^20\d\d-\d\d-\d\d ([01]\d|2[0-3]):[0-5]\d$/.test(x.time):!x.time,
      '电力需填写当月同一北京时间 YYYY-MM-DD HH:mm，仅填电量时请留空时点');
    fail(!reported||x.evidence,'填报来水、通道或互济影响时必须注明归因依据');
    x.key=X.key(x);
    const old=current.get(x.key);
    fail(!old||x.published>old.published,'同月同一对地区已记录，修订须用更晚的资料日期，不可重复或对开填报');
    fail(!old||(!old.E||x.E)&&(!old.P||x.P),'修订须保留该月已经填报的电量和电力，整行替换');
    current.set(x.key,x);
    return x;
  });
}
function decode(text,existing=[],today=I.today()){
  const [head,...rows]=R.parseCSV(R.encode([R.columns])+text.replace(/^\uFEFF/,''));
  check(head?.length===width&&columns.every((s,i)=>head[i]===s),'请使用送受电实绩模板，保留列名和单位');
  const filled=rows.filter(r=>r.length!==width||r.slice(3).some(Boolean));
  check(filled.length,'请至少填写一条双端实绩');
  return parse(filled,existing,today);
}
function selected(items,edition,basis='latest',today=I.today()){
  const chosen=new Map();
  for(const x of items){
    if(edition==='base'||x.published>today||(edition!=='latest'&&x.published>edition))continue;
    const prev=chosen.get(x.key);
    if(!prev||(basis==='first'?x.published<prev.published:x.published>prev.published))chosen.set(x.key,x);
  }
  return [...chosen.values()];
}
// 只有已留存且在当时整月生效的全量表可作对照，不把增量当全部交换。
function schedule(entry){
  const frame=entry?.body.supply;
  const result=new Map();
  if(!frame?.plan.exchange)return result;
  const months=new Set(frame.areas.gd.map(x=>x.ym));
  for(const [ym,m] of X.compile(frame.plan.exchange)){
    if(months.has(ym)&&m.mode==='full'&&m.rows.every(x=>x.date<=frame.asOf))result.set(ym,m.rows);
  }
  return result;
}
function template(plans,ym){
  const rows=plans.get(ym)||[{ym,from:'yn',to:'gd'}];
  return encode(rows.map(({ym,from,to})=>({ym,from,to})));
}
function status(entry,ym){
  if(!entry)return '仅核协议';
  if(entry.body.supply?.plan.exchange?.some(x=>x.ym===ym&&x.source.startsWith('教学假设')))return '含教学计划';
  if(entry.body.type==='trial')return '研究试算';
  const d=J.day(entry.body.created);
  return d<ym+'-01'?'事前留档':d.slice(0,7)===ym?'当期留档':'事后留档';
}
const factors=['revision','water','limit','aid','other','loss'];
// 以实绩行方向为准。若留档方向相反，交换计量端并取负，损耗仍为正值。
function compareRoute(plan,record,kind,full){
  const x=record||plan,reverse=!!(record&&plan&&record.from!==plan.from);
  const base=plan?(kind==='E'?plan.energy:plan.power):0;
  const end=plan?X.delivery(plan)[kind==='E'?'e':'p']:0;
  const start=full?(reverse?-end:base):null,finish=full?(reverse?-base:end):null;
  const v=record?.[kind],a={ym:x.ym,from:x.from,to:x.to,plan,record,reverse,start,finish,
    label:!v?'待补实绩':reverse?'方向反转':full&&!plan?'留档未列':v.contract===null?'待补协议':v.contract===0?'协议为零':!num(v.confirmed)?'待核协议内执行量':'已核对'};
  if(!v)return a;
  const {contract,sent,received,water,limit,aid}=v;
  const revision=diff(contract,start),execution=diff(sent,contract),sendGap=diff(sent,start),receiveGap=diff(received,finish);
  const loss=diff(diff(start,finish),sent-received);
  const other=diff(execution??sendGap,(water??0)+(limit??0)+(aid??0));
  const values={...a,...v,rate:contract>0&&num(v.confirmed)?100*v.confirmed/contract:null,
    ratio:contract>0?100*sent/contract:null,revision,execution,sendGap,receiveGap,loss,other};
  if(full)check(Math.abs(factors.reduce((total,k)=>total+(values[k]??0),0)-receiveGap)<1e-6,'双端偏差分解未配平');
  return values;
}
function region(rows,kind,obs){
  const areas=R.provinces.map(id=>{
    let plan=0,actual=0;
    const parts=Object.fromEntries(factors.map(k=>[k,null]));
    for(const x of rows){
      const send=id===x.from;
      if(!send&&id!==x.to)continue;
      plan+=send?-x.start:x.finish;
      actual+=send?-x.sent:x.received;
      for(const k of factors){
        if(!num(x[k])||send&&k==='loss')continue;
        parts[k]=(parts[k]??0)+(send?-x[k]:x[k]);
      }
    }
    const official=kind==='E'?obs.get(id):null;
    const change=zero(actual-plan);
    check(Math.abs(Object.values(parts).reduce((n,v)=>n+v,0)-change)<1e-6,'省区净受入偏差未配平');
    return {id,plan:zero(plan),actual:zero(actual),change,...parts,official,unmatched:diff(official?.value,actual)};
  });
  let external=0,loss=0,baseExternal=0,baseLoss=0;
  for(const x of rows){
    if(x.from==='out'){external+=x.received;baseExternal+=x.finish}
    else if(x.to==='out'){external-=x.sent;baseExternal-=x.start}
    else{loss+=x.sent-x.received;baseLoss+=x.start-x.finish}
  }
  const change=sum(areas,'change');
  check(Math.abs(change-(external-baseExternal-loss+baseLoss))<1e-6,'区域偏差与区外交换、区内损耗不一致');
  return {areas,change,external,loss,baseExternal,baseLoss};
}
function monthly(plans,records,kind,obs=new Map()){
  const full=!!plans?.length,byKey=new Map((plans||[]).map(p=>[X.key(p),{plan:p}]));
  for(const record of records){
    const slot=byKey.get(record.key);
    if(slot)slot.record=record;
    else byKey.set(record.key,{record});
  }
  const rows=[...byKey.values()].map(({plan,record})=>compareRoute(plan,record,kind,full));
  const matched=rows.filter(x=>num(x.sent)),agreed=matched.filter(x=>num(x.contract));
  const times=[...new Set(matched.map(x=>x.record.time))];
  const aligned=kind==='E'||times.length===1;
  const ready=rows.length>0&&matched.length===rows.length&&aligned;
  const total=ready&&agreed.length===rows.length?sum(agreed,'contract'):null;
  // 只计明确属于原协议的送出量。临时增送与其他来源不补齐缺失的协议执行记录。
  const confirmed=num(total)&&agreed.every(x=>x.contract===0||num(x.confirmed))?sum(agreed,'confirmed'):null;
  const rate=total>0&&num(confirmed)?100*confirmed/total:null;
  const ratio=total>0?100*sum(agreed,'sent')/total:null;
  const reason=!rows.length?'暂无记录':matched.length<rows.length?'双端实绩未齐':!aligned?'电力时点不一致':!full?'无生效全量留档':'';
  const regional=ready&&full?region(rows,kind,obs):null;
  return {kind,unit:units[kind],rows,matched:matched.length,agreed:agreed.length,aligned,ready,rate,ratio,confirmed,reason,regional,
    time:kind==='P'&&aligned?times[0]:'',total,sent:ready?sum(matched,'sent'):null,received:ready?sum(matched,'received'):null};
}
function review(plans,items,edition='latest',basis='latest',observations=[],today=I.today()){
  const byMonth=new Map([...plans.keys()].map(ym=>[ym,[]]));
  for(const x of selected(items,edition,basis,today)){
    if(!byMonth.has(x.ym))byMonth.set(x.ym,[]);
    byMonth.get(x.ym).push(x);
  }
  const nets=new Map();
  for(const x of selected(observations.filter(x=>x.code==='netE'),edition,basis,today)){
    if(!nets.has(x.ym))nets.set(x.ym,new Map());
    nets.get(x.ym).set(x.id,x);
  }
  return [...byMonth.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([ym,records])=>({
    ym,planned:plans.has(ym),closed:ym<=I.closed(today),records,
    E:monthly(plans.get(ym),records,'E',nets.get(ym)),P:monthly(plans.get(ym),records,'P')
  }));
}
// 研究包对所选资料版本重新计算。只摘要有实绩的月，时间推移不会让未填月份产生结果。
function checks(items,edition,forecasts=[],observations=[]){
  const active=selected(items,edition),net=selected(observations.filter(x=>x.code==='netE'),edition);
  const out=[];
  function append(id,months){
    for(const m of months)for(const kind of ['E','P']){
      const q=m[kind];
      if(!q.matched)continue;
      const pairs=q.rows.map(x=>[x.from,x.to,x.rate??null,x.ratio??null,x.receiveGap??null,...factors.map(k=>x[k]??null)]);
      const areas=q.regional?.areas.map(a=>[a.id,a.actual,a.change,a.unmatched,...factors.map(k=>a[k])])||null;
      out.push([id,m.ym,kind,q.rate,q.ratio,q.time,q.regional?.change??null,pairs,areas]);
    }
  }
  append('',review(new Map(),active,edition));
  const periods=new Set(active.map(x=>x.ym));
  for(const entry of forecasts){
    const plans=schedule(entry);
    for(const ym of plans.keys())if(!periods.has(ym))plans.delete(ym);
    if(plans.size)append(entry.id,review(plans,active.filter(x=>plans.has(x.ym)),edition,'latest',net));
  }
  return out;
}
function csv(months,label,edition,basis,entry){
  const out=[['跨省送受电协议执行与偏差复盘',label,'资料版本',edition,'实绩口径',basis==='first'?'首次记录':'按所选版本最新记录'],
    ['说明','实绩减留档。电量为亿千瓦时，电力为万千瓦。空白表示待核或不适用。因方向反转而换端的留档以负数列示。'],
    ['范围','只有留档为整月生效的全量计划、所列双端数据齐全时才汇总地区。电力还需同一时点。不同月的电力不相加。'],
    [],['年月','单位','已核方向','所列方向','协议送出','实际送出','实际收到','实送与协议比（%）','协议内确认执行','协议执行率（%）','区外净受入变化','区内损耗变化','区域净受入变化','汇总条件','电力时点','留档性质']];
  for(const m of months)for(const k of ['E','P']){
    const q=m[k],g=q.regional;
    out.push([m.ym,q.unit,q.matched,q.rows.length,q.total,q.sent,q.received,q.ratio,q.confirmed,q.rate,diff(g?.external,g?.baseExternal),
      diff(g?.loss,g?.baseLoss),g?.change,q.reason||'已配平',q.time,edition==='教学算例'?'教学假设':m.planned?status(entry,m.ym):'仅核协议']);
  }
  out.push([],['年月','单位','方向','状态','留档送出','留档收到','协议送出','实际送出','实际收到','实送与协议比（%）','协议内确认执行','协议执行率（%）','实送减协议','协议减留档','来水','通道受限','临时互济','其余待核','损耗变化对受端影响','实际收到减留档',
    '电力时点','资料日期','双端来源','归因依据','留档计划日期','留档计划来源']);
  for(const m of months)for(const k of ['E','P'])for(const x of m[k].rows){
    out.push([m.ym,units[k],name(x),x.label,x.start,x.finish,x.contract,x.sent,x.received,x.ratio,x.confirmed,x.rate,x.execution,
      ...factors.map(f=>x[f]),x.receiveGap,k==='P'?x.record?.time:'',x.record?.published,x.record?.source,x.record?.evidence,x.plan?.date,x.plan?.source]);
  }
  out.push([],['年月','单位','省区','留档净受入','实际净受入','实绩减留档','协议调整','来水','通道受限','临时互济','其余待核','损耗变化影响','独立净受入电量','独立值减双端汇总','独立资料日期','独立来源']);
  for(const m of months)for(const k of ['E','P'])for(const a of m[k].regional?.areas||[])
    out.push([m.ym,units[k],R.names[a.id],a.plan,a.actual,a.change,...factors.map(f=>a[f]),a.official?.value,a.unmatched,a.official?.published,a.official?.origin]);
  return R.encode(out.map(row=>row.map(v=>num(v)?+v.toFixed(6):typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v)));
}
// 内置算例只在复盘视图中使用，不能写入正式台账、研究方案或实绩。
function example(){
  const ym='2026-11',date='2026-12-08',source='教学假设 · 非协议或实绩';
  const rows=[
    ['yn','gd',100,2000,5,[98,90,84.6,-6,-3,2],[1950,1800,1692,-100,-80,50]],
    ['yn','gx',15,300,4,[15,15,14.4],[300,300,288]],
    ['gz','gd',30,600,4,[30,35,33.6,null,null,5],[600,700,672,null,null,100]],
    ['gd','hn',4,80,3,[4,4,3.88],[80,80,77.6]],
    ['out','gd',10,210,3,[10,10,9.7],[210,210,203.7]],
    ['gx','gd',0,0,3,[0,2,1.94,null,null,2],[0,50,48.5,null,null,50]]
  ];
  const plans=new Map([[ym,rows.slice(0,5).map(([from,to,energy,power,rate])=>({from,to,ym,energy,power,mode:'full',
    lossE:rate,lossP:rate,limit:null,checkE:null,checkP:null,source,date:'2026-10-28'}))]]);
  const reading=([contract,sent,received,water=null,limit=null,aid=null])=>({contract,sent,received,water,limit,aid});
  const confirmedE=[88,15,30,4,10,0],confirmedP=[1750,300,600,80,210,0];
  const items=rows.map(([from,to,,,,e,p],i)=>({ym,from,to,key:X.key({ym,from,to}),source,published:date,
    evidence:'教学假设 · 来水、受限和互济按送端增减量分别列示',time:ym+'-18 19:00',E:{...reading(e),confirmed:confirmedE[i]},P:{...reading(p),confirmed:confirmedP[i]}}));
  return review(plans,items,'latest','latest',[],date);
}
const api={checks,columns,codes,units,factors,parse,decode,selected,encode,schedule,status,template,review,csv,example,name};
if(node)module.exports=api;else root.ExchangeReview=api;
})(globalThis);
