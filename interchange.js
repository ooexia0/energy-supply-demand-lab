/* 送端计划、受端核对与五省区边界。只计算指定方向，不推断实际交换。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const C=node?require('./peak-calibration'):root.PeakCalibration;
const ids=R.provinces,places=[...ids,'out'],names={...R.names,out:'区外'};
const modes={add:'增量',full:'全量'};
const columns=['年月','口径','送端','受端','送出电量（亿千瓦时）','送出电力（万千瓦）','电量损耗率（%）','电力损耗率（%）','送端上限（万千瓦）','核对受入电量（亿千瓦时）','核对受入电力（万千瓦）','资料日期','来源与口径'];
const fields=['ym','mode','from','to','energy','power','lossE','lossP','limit','checkE','checkP','date','source'];
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const days=ym=>new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5),0)).getUTCDate();
const key=x=>x.ym+'/'+[x.from,x.to].sort().join('/');
const route=x=>names[x.from]+' → '+names[x.to];
const inRange=(v,max)=>Number.isFinite(v)&&v>=0&&v<=max;
const eps=1e-7,zero=x=>Math.abs(x)<eps?0:x;
function delivery(x){
  const e=x.energy*(1-x.lossE/100),p=x.power*(1-x.lossP/100);
  return {e,p,de:x.checkE==null?null:zero(x.checkE-e),dp:x.checkP==null?null:zero(x.checkP-p)};
}
function validate(rows,report,r){
  check(Array.isArray(rows)&&rows.length>0&&rows.length<=1800,'请提供 1 至 1800 条分月送受电计划');
  const seen=new Set(),type=new Map();
  for(const [i,x] of rows.entries()){
    const at='第 '+(i+2)+' 行，';
    check(x&&typeof x==='object'&&Object.keys(x).length===fields.length&&fields.every(f=>Object.hasOwn(x,f)),at+'请核对送受电字段');
    check(typeof x.ym==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(x.ym),at+'年月请用 YYYY-MM');
    check(!report||(x.ym>=report.start&&x.ym<=report.end),at+'超出当前预测期');
    check(places.includes(x.from)&&places.includes(x.to)&&x.from!==x.to,at+'送受端应为两个不同地区');
    check(x.mode==='add'||x.mode==='full',at+'口径应为增量或全量');
    check(!type.has(x.ym)||type.get(x.ym)===x.mode,at+'同月只能采用一种口径，请先撤回该月旧计划');
    check(!seen.has(key(x)),at+'同月同一对送受端只能填一条，双向交易请先核成单一净方向');
    seen.add(key(x));type.set(x.ym,x.mode);
    check(inRange(x.energy,50000)&&inRange(x.power,50000),at+'请分别填写非负送出电量和电力，最大 50000');
    check([x.lossE,x.lossP].every(v=>inRange(v,100)&&v<100),at+'两项损耗率都应在 0% 至 100% 之间，不含 100%');
    check(x.limit===null||inRange(x.limit,50000)&&x.power<=x.limit&&x.energy<=x.limit*days(x.ym)*24/10000+eps,
      at+'送出电力或月均功率超过送端上限');
    check([x.checkE,x.checkP].every(v=>v===null||inRange(v,50000)),at+'受端核对值应为非负数或留空');
    const {de,dp,e,p}=delivery(x);
    check(Math.abs(de)<=.005+eps&&Math.abs(dp)<=.005+eps,at+route(x)+' 受端不符，按损耗率应收 '+e.toFixed(2)+' 亿千瓦时、'+p.toFixed(2)+' 万千瓦');
    check(typeof x.date==='string'&&/^20\d\d-\d\d-\d\d$/.test(x.date)&&Number.isFinite(Date.parse(x.date))&&new Date(x.date).toISOString().slice(0,10)===x.date&&x.date<=C.today(),at+'请核对资料日期，不能晚于今天');
    check(!r||x.date<=C.cutoff(r),at+'晚于所选资料版本');
    check(typeof x.source==='string'&&x.source&&x.source.trim()===x.source&&x.source.length<=360&&!/[\x00-\x1f<>\uFFFD]|^[=+\-@]/.test(x.source),at+'请填来源与口径，最多 360 字，勿用公式');
  }
  return rows;
}
const line=x=>[x.ym,modes[x.mode],names[x.from],names[x.to],...fields.slice(4).map(k=>x[k]??'')];
const encode=rows=>R.encode([columns,...rows.map(line)]);
const template=report=>R.encode([columns,...report.areas[0].rows.map(q=>[q.ym,'增量','云南','广东',...Array(9).fill('')])]);
function decode(text,r,report){
  const [header,...body]=R.parseCSV(R.encode([R.columns])+text.replace(/^\uFEFF/,''));
  check(header?.length===columns.length&&columns.every((v,i)=>header[i]===v),'请保留送受电模板表头和单位');
  const out=[];
  for(const [i,row] of body.entries()){
    check(row.length===columns.length,'第 '+(i+2)+' 行列数不符');
    if(row.slice(4).every(v=>!v))continue;
    const [ym,mode,from,to]=row,area=v=>places.find(id=>names[id]===v);
    const x={ym,mode:Object.keys(modes).find(k=>modes[k]===mode),from:area(from),to:area(to),date:row[11],source:row[12]};
    for(let j=4;j<=10;j++){
      const v=row[j];check(!v||/^\d+(\.\d+)?$/.test(v),'第 '+(i+2)+' 行请核对'+columns[j]+'，只填非负十进制数');
      x[fields[j]]=v?Number(v):null;
    }
    out.push(x);
  }
  return validate(out,report,r);
}
function replace(plan,rows,report,r){
  validate(rows,report,r);
  const byKey=new Map((plan.exchange||[]).map(x=>[key(x),x]));
  const oldModes=new Map((plan.exchange||[]).map(x=>[x.ym,x.mode]));
  for(const row of rows){
    check(!oldModes.has(row.ym)||oldModes.get(row.ym)===row.mode,row.ym+' 口径不同，请先撤回该月旧计划');
    const old=byKey.get(key(row));
    if(old)check(old.date<=row.date,'请先核对 '+row.ym+' '+route(old)+'，旧资料不能覆盖较新计划');
    byKey.set(key(row),{...row});
  }
  const exchange=validate([...byKey.values()].sort((a,b)=>key(a).localeCompare(key(b))));
  const months=new Set(rows.map(x=>x.ym));
  if(r)check(!exchange.some(x=>months.has(x.ym)&&x.date>C.cutoff(r)),'同月已有晚于所选版本的计划，请先核对版本');
  return {...plan,exchange};
}
function remove(plan,ym){
  const {exchange,...rest}=plan,left=(exchange||[]).filter(x=>ym&&x.ym!==ym);
  return left.length?{...rest,exchange:left}:rest;
}
// 按全年日历分摊，尾差给该季最后一个月，再截取预测窗口。
function seasonal(input,report){
  const {year,start,end,share,energy,wet,dry,...common}=input;
  check(Number.isInteger(year)&&year>=2000&&year<=2099&&[start,end].every(v=>Number.isInteger(v)&&v>0&&v<=12),'请核对年度和丰期起止月份');
  check(inRange(share,100)&&inRange(energy,50000),'丰期电量占比填 0 至 100，年电量填 0 至 50000');
  const months=Array.from({length:12},(_,i)=>year+'-'+String(i+1).padStart(2,'0'));
  const isWet=m=>start<=end?m>=start&&m<=end:m>=start||m<=end;
  const out=[];
  for(const flag of [true,false]){
    const part=months.filter(ym=>isWet(+ym.slice(5))===flag),n=part.reduce((s,t)=>s+days(t),0);
    check(n,'丰期和枯期均需保留至少一个月');
    const total=energy*(flag?share:100-share)/100;
    let used=0,elapsed=0;
    for(const ym of part){
      elapsed+=days(ym);
      const upto=Math.round(1e6*total*elapsed/n)/1e6;
      out.push({...common,ym,energy:+(upto-used).toFixed(6),power:flag?wet:dry,checkE:null,checkP:null});
      used=upto;
    }
  }
  validate(out);
  return validate(out.filter(x=>x.ym>=report.start&&x.ym<=report.end).sort((a,b)=>a.ym.localeCompare(b.ym)));
}
function example(report,date){
  const year=+report.end.slice(0,4);
  return [
    ['yn','gd',1290,68,3200,1700,3600,5],
    ['yn','gx',220,64,500,260,660,3],
    ['gz','gd',460,58,900,640,1400,4],
    ['gd','hn',55,55,100,90,260,3],
    ['out','gd',210,55,420,330,560,4]
  ].flatMap(([from,to,energy,share,wet,dry,limit,lossE])=>seasonal({year,from,to,mode:'full',energy,start:5,end:10,share,wet,dry,limit,lossE,lossP:lossE,date,
    source:'教学假设 · 五省区丰枯季算例，非协议、实绩或可用能力'},report));
}
function blank(){
  return {inE:0,inP:0,outE:0,outP:0,netE:0,netP:0};
}
function compile(rows,r){
  const out=new Map();
  for(const x of rows||[]){
    if(!out.has(x.ym))out.set(x.ym,{mode:x.mode,rows:[],active:true,areas:Object.fromEntries(ids.map(k=>[k,blank()])),lossE:0,lossP:0,externalE:0,externalP:0});
    const m=out.get(x.ym),a=m.areas[x.from],b=m.areas[x.to],{e,p}=delivery(x);
    m.rows.push(x);
    if(r&&x.date>C.cutoff(r))m.active=false;
    if(a){a.outE+=x.energy;a.outP+=x.power;a.netE-=x.energy;a.netP-=x.power}
    if(b){b.inE+=e;b.inP+=p;b.netE+=e;b.netP+=p}
    if(a&&b){m.lossE+=x.energy-e;m.lossP+=x.power-p}
    else if(b){m.externalE+=e;m.externalP+=p}
    else{m.externalE-=x.energy;m.externalP-=x.power}
  }
  return out;
}
function apply(m,id,baseE,baseP){
  if(!m?.active)return {netE:baseE,netP:baseP};
  const a=m.areas[id],add=m.mode==='add';
  return {netE:zero(a.netE+(add?baseE:0)),netP:zero(a.netP+(add?baseP:0)),exchange:{mode:m.mode,baseE,baseP}};
}
// 仅在最紧样本时点试送一小时。按受端不足、剩余送达能力、固定地区顺序排序。
function support(rows,areas,ym){
  const need={},spare={},moves=[];
  for(const a of areas){
    need[a.id]=Math.max(0,-a.margin);
    spare[a.id]=Math.max(0,Math.min(a.margin,a.energyRoom*10000));
  }
  const links=rows.filter(x=>x.from!=='out'&&x.to!=='out'&&x.limit!==null);
  const head=x=>Math.max(0,Math.min(x.limit-x.power,x.limit*days(ym)*24-x.energy*10000));
  const rank=x=>Math.min(head(x),spare[x.from])*(1-x.lossP/100);
  for(const id of [...ids].sort((a,b)=>need[b]-need[a])){
    if(need[id]<=eps)continue;
    for(const x of links.filter(x=>x.to===id).sort((a,b)=>rank(b)-rank(a)||ids.indexOf(a.from)-ids.indexOf(b.from))){
      const rate=1-x.lossP/100,send=Math.min(head(x),spare[x.from],need[id]/rate);
      if(send<=eps)continue;
      const receive=send*rate;
      moves.push({from:x.from,to:id,send,receive,loss:send-receive,room:head(x)});
      spare[x.from]-=send;need[id]=zero(need[id]-receive);
    }
  }
  return {moves,remaining:Object.values(need).reduce((s,v)=>s+v,0),help:moves.reduce((s,x)=>s+x.receive,0)};
}
function analyse(report,plan,r){
  const ledger=compile(plan.exchange,r);
  check(report.areas.length===ids.length,'区域平衡需同时加载五省区');
  return report.areas[0].rows.map(({ym},j)=>{
    const month=ledger.get(ym),m=month?.active?month:null,mode=m?.mode||'';
    const a=report.areas.map(area=>({id:area.id,q:area.rows[j]})),sum=f=>a.reduce((n,x)=>n+f(x.q),0);
    const n=a[0].q.after.margin?.length;
    check(n&&a.every(({q})=>q.ym===ym&&q.after.margin.length===n),'请使用同一时标下五省区逐时结果');
    let short=-1,index=0,min=Infinity;
    for(let i=0;i<n;i++){
      const gap=sum(q=>Math.max(0,-q.after.margin[i]));
      if(gap>short+eps){short=gap;index=i}
      min=Math.min(min,sum(q=>q.after.margin[i]));
    }
    const areas=a.map(({id,q})=>({id,...(m?.areas[id]||blank()),actualE:q.netE,actualP:q.netP,
      baseE:q.exchange?.baseE??q.netE,baseP:q.exchange?.baseP??q.netP,margin:q.after.margin[index],
      energyRoom:q.after.source-q.after.demand,pending:q.after.pending,powerRoom:q.after.balance,tightDay:q.after.day,tightHour:q.after.hour}));
    const relief=support(m?.rows||[],areas,ym);
    const netE=sum(q=>q.netE),netP=sum(q=>q.netP),lossE=m?.lossE||0,lossP=m?.lossP||0,externalE=m?.externalE||0,externalP=m?.externalP||0;
    const diffE=zero(netE-externalE+lossE),diffP=zero(netP-externalP+lossP);
    check(mode!=='full'||(!diffE&&!diffP),ym+' 送受电未配平');
    const local=sum(q=>q.after.source-q.netE),demand=sum(q=>q.after.demand);
    return {ym,mode,areas,netE,netP,lossE,lossP,externalE,externalP,diffE,diffP,local,demand,
      balance:zero(local+externalE-lossE-demand),pending:sum(q=>q.after.pending),min,
      short:zero(short),day:1+Math.floor(index/24),hour:index%24,...relief,
      inactive:month?.active===false,rows:month?.rows||[]};
  });
}
function append(out,plan,report){
  if(!plan.exchange)return;
  out.push([],['跨省送受电计划','区内线损计一次，区外交接按区内一侧计量。全量按月替换，增量叠加。'],[...columns,'采用状态','计算受入电量','计算受入电力']);
  for(const x of plan.exchange){
    const q=report.areas[0].rows.find(z=>z.ym===x.ym),{e,p}=delivery(x);
    out.push([...line(x),!q?'期外保留':q.exchange?'已采用':'资料版本较晚，整月停用',e,p]);
  }
}
function csv(months,plan,report,title,cutoff){
  const out=[['五省区跨省送受电与区域供需平衡',/^\s*[=+@-]/.test(title)?"'"+title:title,'资料截至',cutoff,'用电资料截止月',report.cut],
    ['研究试算','电量为亿千瓦时，电力为万千瓦。正数净受入，负数净送出。仅全量月份报告区域综合余量。'],
    ['月份','口径','区内电量损耗','区外净受电量','五省净电量','待核电量差额','区内电力损耗','区外净受电力','五省净电力','待核电力差额','本地可供上限','措施后需求','区域电量余量','分省待替代合计','同步最小余量','不足最大样本日序','小时','同刻分省不足合计','试送到达','该时点剩余不足']];
  for(const m of months){
    const full=m.mode==='full';
    out.push([m.ym,modes[m.mode]||(m.inactive?'资料版本较晚':'独立设定'),m.lossE,m.externalE,m.netE,m.diffE,m.lossP,m.externalP,m.netP,m.diffP,m.local,m.demand,
      full?m.balance:'',m.pending,full?m.min:'',m.short?m.day:'',m.short?m.hour:'',m.short,m.help,m.remaining]);
  }
  out.push([],['月份','省区','计划收到电量','计划送出电量','原分省净电量','采用净电量','计划收到电力','计划送出电力','原分省净电力','采用净电力','同刻含备用余量','月度待替代']);
  for(const m of months)for(const a of m.areas)out.push([m.ym,names[a.id],a.inE,a.outE,a.baseE,a.actualE,a.inP,a.outP,a.baseP,a.actualP,m.short?a.margin:'',a.pending]);
  out.push([],['送端外送条件核对','按各省自身最紧时点，不能将各省不足直接相加。增量月包含原分省设定。'],
    ['月份','口径','送端','计划送出电量','月电量余量','计划送出电力','最紧时含备用余量','样本日序','小时','核对重点']);
  for(const m of months)for(const a of m.areas)if(a.outE||a.outP)
    out.push([m.ym,modes[m.mode],names[a.id],a.outE,a.energyRoom,a.outP,a.powerRoom,a.tightDay,a.tightHour,senderStatus(a)]);
  out.push([],['仅在各月不足合计最大时点试送一小时，不回写供需结果'],['月份','方向','通道可增送','试送电力','损耗','送达电力']);
  for(const m of months)for(const x of m.moves)out.push([m.ym,route(x),x.room,x.send,x.loss,x.receive]);
  const result=out.map(row=>row.map(v=>Number.isFinite(v)?+v.toFixed(6):v));
  append(result,plan,report);
  return R.encode(result);
}
function senderStatus(a){
  const e=a.energyRoom< -eps,p=a.powerRoom< -eps;
  return e&&p?'电量和顶峰均需核对':e?'需核对月度电量':p?'需核对顶峰及备用':'满足本方案假设';
}
const api={senderStatus,names,modes,places,columns,line,key,route,delivery,validate,encode,template,decode,replace,remove,seasonal,example,compile,apply,support,analyse,append,csv};
if(node)module.exports=api;else root.Interchange=api;
})(globalThis);
