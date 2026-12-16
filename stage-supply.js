/* 第30—33轮。只读取分省补强结果，在独立副本中按小时核对资源；实绩配对不使用教学值。 */
(function(root){
'use strict';
const eps=1e-7,{max,min,abs,ceil}=Math;
const total=(rows,f)=>rows.reduce((s,x)=>s+f(x),0);
const maximum=(rows,f)=>rows.reduce((s,x)=>max(s,f(x)),0);
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const fmt=(v,d=2)=>Number.isFinite(v)?v.toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const place={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const schemes={selected:'第29轮所选配置',coal:'单用煤电',gas:'单用气电',store:'单用储能',shift:'单用移峰响应',noCoal:'禁用新增煤电后重新筛选'};
const modeNames={before:'补强前',planned:'补强计划',actual:'按兑现条件'};
const at=(i,w)=>i==null?'无需求':i<0?'窗口前 '+(-i)+' 小时':'样本第 '+(Number(w.start)+Math.floor(i/24))+' 天 '+String(i%24).padStart(2,'0')+' 时';
const numFields={
  initial:['预置标煤（万吨）',0,1000],arrival:['煤到位日（窗口第几天）',1,31,true],
  hour:['煤到位小时',0,23,true],lead:['煤运准备时间（小时）',0,744,true],order:['新增到货（万吨）',0,1000],
  daily:['日增供气（万立方米）',0,1e5],flow:['增供流量（万立方米/小时）',0,1e5],
  soc:['实际期初荷电率（%）',0,100],charge:['可充功率（万千瓦）',0,1e4],eta:['往返效率（%）',1,100],
  response:['本次响应兑现率（%）',0,100],backup:['另备替代功率（万千瓦）',0,1e4],quota:['替代日额度（万千瓦时）',0,24e4]
};
function defaults(q){
  return {scheme:'selected',initial:0,arrival:1,hour:0,lead:48,order:q.s.fuel,daily:q.s.supply,
    flow:q.s.gas*q.w.gasUse,soc:q.w.soc,charge:q.s.store,eta:q.w.efficiency,response:q.s.rate,backup:0,quota:0};
}
function validate(p,fields){
  for(const [k,[name,lo,hi,int]] of Object.entries(fields)){
    check(Number.isFinite(p[k])&&p[k]>=lo&&p[k]<=hi&&(!int||Number.isInteger(p[k])),name+'应为 '+lo+' 至 '+hi+(int?' 的整数':''));
  }
}
function select(q,y,scheme,Z){
  check(Object.hasOwn(schemes,scheme),'请选择有效资源配置');
  if(scheme==='selected')return {cap:q.selected.cap,plan:y.a.hourly};
  check(Z&&typeof Z.dispatch==='function','本轮需要分省补强模块');
  const choice=scheme==='noCoal'?q.space.filter(x=>!x.cap.coal).sort((a,b)=>b.pass-a.pass||a.excess-b.excess||a.maxCost-b.maxCost||a.power-b.power)[0]:q.single[scheme];
  check(choice&&(scheme==='noCoal'||choice.cap[scheme]>0),'此资源未启用，请先在分省补强中调整上限');
  const price=Z.prices(y.c.result.p,q.w);
  const priority=Object.keys(price).sort((a,b)=>price[a]-price[b]);
  return {cap:choice.cap,plan:Z.dispatch(y.m,q.s,choice.cap,priority,true).hourly};
}
// 预置燃煤和新增到货分开计量，均不能突破原方案追加标煤上限。燃料按实际供电量扣减。
function deliver(q,y,p,Z=root.Reinforcement){
  validate(p,numFields);
  const {w,s}=q,{m}=y,{cap,plan}=select(q,y,p.scheme,Z),n=plan.length;
  check(n>0&&n===w.days*24&&n===m.local.h.length,'缺少完整逐时资源轨迹');
  check(p.initial<=s.fuel+eps,'预置标煤超过补强可用上限');
  const eta=p.eta/100,energy=cap.store*s.duration,dayCap=min(s.supply,p.daily),arrive=24*(p.arrival-1)+p.hour;
  const shipment=min(p.order,max(0,s.fuel-p.initial));
  const ratio=s.rate?min(1,p.response/s.rate):0,chargeP=min(cap.store,p.charge);
  const initial=energy*p.soc/100;
  let stock=p.initial,soc=initial,cumulative=0,deadline=null,gasLeft=0,replacement=0;
  const rows=plan.map((h,i)=>{
    const z=m.local.h[i];
    const fuel=h.coal*w.coalUse/1e6,gasNeed=h.gas*w.gasUse;
    cumulative+=fuel;
    if(cumulative>p.initial+eps&&deadline===null)deadline=i;
    if(i===arrive)stock+=shipment;
    if(i%24===0){gasLeft=dayCap;replacement=p.quota}
    const coal=min(h.coal,stock*1e6/w.coalUse);
    stock=max(0,stock-coal*w.coalUse/1e6);
    const flow=min(gasNeed,p.flow),gasTaken=min(flow,gasLeft);
    gasLeft=max(0,gasLeft-gasTaken);
    const gas=gasTaken/w.gasUse,shift=h.shift*ratio,back=h.back*ratio;
    // 仅用原方案已满足备用后的未利用电量。禁止与计划放电同小时补电，回补先占用余量。
    const room=h.store>eps?0:max(0,min(chargeP,z.spill-back,z.margin-back*(1+m.reserve)));
    const input=min(room,max(0,(energy-soc)/eta)),startSoc=soc;
    soc+=input*eta;
    const store=min(h.store,soc);
    soc=max(0,soc-store);
    const shortage=max(0,h.coal-coal+h.gas-gas+h.store-store+h.shift-shift);
    const substitute=min(shortage,p.backup,replacement);
    replacement=max(0,replacement-substitute);
    const gen=coal+gas+store+substitute-input,moved=shift-back;
    const actual=z.loss+max(0,z.missing-z.spill-gen-moved);
    const unmet=max(actual,(z.loss-moved)*(1+m.reserve)-gen-z.margin);
    const region=max(0,h.regional-h.before+actual),regionShort=max(0,h.short-z.unmet+unmet);
    const plannedShort=max(h.after,(z.loss-h.shift+h.back)*(1+m.reserve)-h.coal-h.gas-h.store-z.margin);
    return {i,day:h.day,hour:h.hour,before:h.before,planned:h.after,actual,regionBefore:h.regional,regionPlanned:h.region,
      region,regionShort,regionShortBefore:h.short,regionShortPlanned:h.reserve,beforeShort:z.unmet,plannedShort,unmet,
      fuel,cumulative,stock,coal,plannedCoal:h.coal,gasNeed,gasTaken,gas,flowShort:gasNeed-flow,dayShort:flow-gasTaken,
      room,input,startSoc,soc,store,plannedStore:h.store,shift,plannedShift:h.shift,back,shortage,substitute,
      outstanding:max(0,shortage-substitute),lostShift:max(0,h.shift-shift),
      load:z.load,net:z.net,hydro:min(max(0,z.fixed-z.net),m.local.z.days[h.day-1].hydro/24),
      headroom:max(0,z.spill+gen+moved-z.missing)};
  });
  // 倒推每小时之前至少要留存的可放电量。可充上限不是已经充入的电量。
  let minSoc=0,impossible=false;
  for(let i=n-1;i>=0;i--){
    const h=rows[i];
    h.nextSoc=minSoc;
    minSoc=max(0,minSoc+h.plannedStore-h.room*eta);
    if(minSoc>energy+eps)impossible=true;
  }
  const deficit=max(0,minSoc-initial),preHours=deficit<=eps?0:chargeP>eps&&!impossible?ceil(deficit/(chargeP*eta)-1e-9):null;
  const days=Array.from({length:w.days},(_,d)=>{
    const h=rows.slice(d*24,d*24+24),last=h[h.length-1];
    return {day:d+1,coal:total(h,x=>x.fuel),end:last.stock,gas:total(h,x=>x.gasNeed),gasTaken:total(h,x=>x.gasTaken),
      flow:maximum(h,x=>x.gasNeed),dailyBreach:max(0,total(h,x=>x.gasNeed)-dayCap),flowBreach:max(0,maximum(h,x=>x.gasNeed)-p.flow),
      input:total(h,x=>x.input),start:h[0].startSoc,release:total(h,x=>x.store),close:last.soc,
      next:last.nextSoc,recover:max(0,last.nextSoc-last.soc),lostShift:total(h,x=>x.lostShift),
      shortage:total(h,x=>x.shortage),remaining:total(h,x=>x.outstanding)};
  });
  const amount=rows[n-1].cumulative;
  return {cap,rows,days,deadline,orderBy:deadline===null?null:deadline-p.lead,amount,shipment,arrive,dayCap,
    coalMissing:max(0,amount-p.initial-shipment),coalLate:total(rows,x=>x.i<arrive?x.fuel:0)>p.initial+eps,
    gasDaily:maximum(days,x=>x.gas),flow:maximum(days,x=>x.flow),gasShort:total(rows,x=>x.gasNeed-x.gasTaken),
    minSoc,preHours,impossible,energy,initial,deficit,firstRelease:rows.find(x=>x.plannedStore>eps)?.i??null,
    shiftPeak:maximum(rows,x=>x.lostShift),shiftLoss:total(rows,x=>x.lostShift),backup:maximum(rows,x=>x.shortage),
    quota:maximum(days,x=>x.shortage),outstanding:total(rows,x=>x.outstanding),missingPower:maximum(rows,x=>x.outstanding),
    originalPeak:maximum(rows,x=>x.planned),actualPeak:maximum(rows,x=>x.actual),
    regionEnergy:total(rows,x=>x.region)/1e4,regionPeak:maximum(rows,x=>x.region)};
}
const inverseFields={cap:['容许峰值缺口（万千瓦）',0,1e5],temp:['每升温 1℃ 增加负荷（万千瓦）',0,1e4],
  elastic:['水电量对来水的弹性',0,5],unit:['拟延期机组有效出力（万千瓦）',0,1e4],
  extraT:['升温（℃）',0,20],drop:['来水再减（%）',0,100],delay:['延期天数',0,31,true],cut:['净受入减少（%）',0,100]};
function critical(rows,p){
  validate(p,inverseFields);
  check(rows.length>0,'无可核对的小时');
  const breached=rows.findIndex(h=>h.actual>p.cap+eps);
  const factors=[
    {id:'temp',title:'升温',unit:'℃',rate:()=>p.temp,max:20,assumed:p.extraT},
    {id:'drop',title:'来水减少',unit:'%',rate:h=>h.hydro*p.elastic/100,max:p.elastic?min(100,100/p.elastic):100,assumed:p.drop},
    {id:'cut',title:'净受入减少',unit:'%',rate:h=>max(0,h.net)/100,max:100,assumed:p.cut}
  ];
  check(p.drop*p.elastic<=100,'来水减少与弹性乘积不得超过 100%');
  check(p.delay<=rows.length/24,'延期天数超出本窗口');
  // 临界值是仍可守住给定上限的最大单项扰动，严格大于该值才超限。
  const list=factors.map(f=>{
    let bound=Infinity,index=null,seen=false;
    for(const h of rows){
      const k=f.rate(h);
      if(k<=eps)continue;
      seen=true;
      const b=(p.cap-h.actual+h.headroom)/k;
      if(b<bound-eps){bound=b;index=h.i}
    }
    const incremental=h=>f.rate(h)*f.assumed;
    const state=breached>=0?'当前已超限':!seen?'缺少有效暴露量':bound>f.max+eps?'范围内未超限':'临界';
    return {...f,index:breached>=0?breached:index,state,critical:state==='临界'?max(0,bound):null,incremental};
  });
  // 项目假定窗口起点可发。按整日延期，找出第一个会改变判定的日序。
  const h=rows.find(v=>v.actual+max(0,p.unit-v.headroom)>p.cap+eps);
  list.push({id:'delay',title:'投产延期',unit:'天',index:breached>=0?breached:h?.i??null,max:rows.length/24,assumed:p.delay,
    critical:h&&breached<0?h.day-1:null,state:breached>=0?'当前已超限':!p.unit?'未设机组':'',
    incremental:x=>x.day<=p.delay?p.unit:0});
  if(!list[3].state)list[3].state=h?'临界':'范围内未超限';
  const shock=(x,n)=>x.actual+max(0,n-x.headroom);
  for(const f of list)f.peak=maximum(rows,x=>shock(x,f.incremental(x)));
  const combined=rows.map(x=>({i:x.i,base:x.actual,headroom:x.headroom,peak:shock(x,total(list,f=>f.incremental(x)))}));
  return {breached,list,combined,peak:maximum(combined,x=>x.peak),hours:combined.filter(x=>x.peak>p.cap+eps).length};
}
function calendar(rows,mode,region,limit){
  check(Object.hasOwn(modeNames,mode)&&['local','region'].includes(region)&&Number.isFinite(limit)&&limit>=0,'请核对日历范围和缺口线');
  check(rows.length>0&&rows.length%24===0,'风险日历需要完整的逐日记录');
  const map=region==='local'?{before:['before','beforeShort'],planned:['planned','plannedShort'],actual:['actual','unmet']}:
    {before:['regionBefore','regionShortBefore'],planned:['regionPlanned','regionShortPlanned'],actual:['region','regionShort']};
  const [field,short]=map[mode];
  const h=rows.map(x=>{
    const n=x[field],r=x[short];
    return {i:x.i,day:x.day,hour:x.hour,gap:n,short:r,level:n>limit+eps?3:n>eps?2:r>eps?1:0};
  });
  const spells=[];
  for(const x of h)if(x.level===3){
    const last=spells.at(-1);
    if(last&&last.end+1===x.i){last.end=x.i;last.duration++;last.peak=max(last.peak,x.gap);last.energy+=x.gap}
    else spells.push({start:x.i,end:x.i,duration:1,peak:x.gap,energy:x.gap});
  }
  const summary=xs=>({peak:maximum(xs,x=>x.gap),energy:total(xs,x=>x.gap)/1e4,short:maximum(xs,x=>x.short),
    hours:xs.filter(x=>x.level>=2).length,breach:xs.filter(x=>x.level===3).length,reserve:xs.filter(x=>x.level===1).length});
  const days=Array.from({length:h.length/24},(_,i)=>({day:i+1,...summary(h.slice(24*i,24*i+24))}));
  return {h,days,spells,...summary(h),longest:maximum(spells,s=>s.duration)};
}
const columns=['省区','事件类型','留档编号','起报时间','运行时刻','预测缺口（万千瓦）','实际缺口（万千瓦）','实绩来源'];
// 记录只驻留本次页面。严格区分缺失值与零，跨版本重复运行时刻须分批比较。
function parsePairs(text,now=Date.now()){
  check(typeof text==='string'&&text.length<2e6,'请分批导入，每批小于 200 万字符');
  const lines=text.replace(/^\uFEFF/,'').split(/\r\n?|\n/).filter(s=>s.trim());
  check(lines.length>1&&lines.length<=10001,'请提供表头及 1 至 10000 条逐时记录');
  const delim=lines[0].includes('\t')?'\t':',';
  function cells(row){
    const result=[];let str='',quote=false,closed=false;
    for(let i=0;i<row.length;i++){
      const c=row[i];
      if(quote&&c==='"'&&row[i+1]==='"'){str+='"';i++}
      else if(quote&&c==='"'){quote=false;closed=true}
      else if(!quote&&c===delim){result.push(str.trim());str='';closed=false}
      else if(c==='"'&&!str&&!closed)quote=true;
      else{check(!closed&&c!=='"','请核对 CSV 字段引号');str+=c}
    }
    check(!quote,'每条记录限一行');result.push(str.trim());return result;
  }
  check(JSON.stringify(cells(lines.shift()))===JSON.stringify(columns),'请保留下载模板的列名及顺序');
  const seen=new Set(),origin=new Map();
  const timestamp=s=>{
    check(/^20\d\d-\d\d-\d\d \d\d:[0-5]\d$/.test(s),'时间须为 YYYY-MM-DD HH:mm，采用北京时间');
    const t=Date.parse(s.replace(' ','T')+':00Z');
    check(Number.isFinite(t)&&new Date(t).toISOString().slice(0,16).replace('T',' ')===s,'日期或小时无效');
    return t-8*3600000;
  };
  return lines.map((line,i)=>{
    try{
      const a=cells(line);
      check(a.length===columns.length&&a.every(x=>x&&x.length<=240&&!/^[=+\-@]|[\x00-\x1f]/.test(x)),'缺列、空值或文本格式不合要求，零缺口请明确填写 0');
      const [area,event,id,issue,hour,x,y,source]=a;
      check(Object.values(place).includes(area),'省区只填广东、广西、云南、贵州、海南');
      check(hour.endsWith(':00'),'运行时刻须为整点');
      const time=timestamp(hour);
      check(timestamp(issue)<time,'起报必须早于运行时刻');
      check(time+3600000<=now,'只能核对已结束的小时');
      check([x,y].every(n=>/^\d+(\.\d+)?$/.test(n)&&+n<=100000),'缺口必须为 0 至 100000 的非负数');
      const key=area+'/'+hour,batch=area+'/'+id;
      check(!seen.has(key),'同省同一运行时刻重复，请按起报版本分批导入');
      check(!origin.has(batch)||origin.get(batch)===issue,'同一省区留档编号对应多个起报时间');
      origin.set(batch,issue);seen.add(key);
      return {area,event,id,issue,hour,time,pred:+x,obs:+y,source};
    }catch(e){throw Error('第 '+(i+2)+' 行，'+e.message)}
  });
}
function score(rows,limit){
  check(Number.isFinite(limit)&&limit>=0&&limit<=100000,'预警线应在 0 至 100000 万千瓦之间');
  const n=rows.length;
  if(!n)return null;
  const result={n,hit:0,miss:0,falseAlarm:0,quiet:0};
  let sq=0,bias=0,ae=0;
  for(const x of rows){
    const e=x.pred-x.obs;
    sq+=e*e;bias+=e;ae+=abs(e);
    result[x.obs>limit?(x.pred>limit?'hit':'miss'):(x.pred>limit?'falseAlarm':'quiet')]++;
  }
  const {hit,miss,falseAlarm}=result;
  return {...result,mae:ae/n,bias:bias/n,rmse:Math.sqrt(sq/n),recall:hit+miss?hit/(hit+miss):null,
    falseRate:hit+falseAlarm?falseAlarm/(hit+falseAlarm):null};
}

// 页面只保留当前标签页需要的参数。实绩记录不进入通用研究包。
function ui(ctx){
  const e=ctx.esc;
  const cards=xs=>'<div class="lr-cards">'+xs.map(([k,x,u])=>'<div><small>'+e(k)+'</small><strong>'+e(x)+'</strong><span>'+e(u)+'</span></div>').join('')+'</div>';
  const table=(heads,rows)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+heads.map(h=>'<th scope="col">'+e(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+e(x??'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const select=(k,label,items,value)=>'<label>'+e(label)+'<select name="'+k+'">'+Object.entries(items).map(([a,b])=>'<option value="'+e(a)+'"'+(a===value?' selected':'')+'>'+e(b)+'</option>').join('')+'</select></label>';
  const field=(k,[label,lo,hi,int],p)=>'<label>'+e(label)+'<input type="number" name="'+k+'" step="'+(int?1:'any')+'" min="'+lo+'" max="'+hi+'" required value="'+e(p[k])+'"></label>';
  const numbers=(def,p)=>Object.entries(def).map(([k,d])=>field(k,d,p)).join('');
  const buttons=(...xs)=>'<div class="lr-actions">'+xs.map(([k,t])=>'<button type="button" data-supply="'+k+'">'+e(t)+'</button>').join('')+'</div>';
  const section=(label,body)=>'<section class="lr-section"><h3>'+e(label)+'</h3>'+body+'</section>';
  const note=(txt,bad=false)=>'<p class="'+(bad?'lr-alert':'lr-note')+'">'+e(txt)+'</p>';
  return {e,cards,table,select,numbers,field,buttons,section,note};
}
const metric=(name,value,unit)=>({name,value,unit});
const title={30:'保供资源兑现与准备时限',31:'供需风险临界条件反推',32:'逐时供需风险日历',33:'历史事件与实绩核验'};
function exportData(ctx,name,rows){
  ctx.csv(name+'.csv',rows.map(row=>row.map(v=>Number.isFinite(v)?+v.toFixed(8):typeof v==='string'&&/^\s*[=+\-@]/.test(v)?"'"+v:v??'')));
}
function dayText(day,w){return '第 '+(day+w.start-1)+' 天'}
function resources({q,z,p,all,u}){
  const {cards,table,note,section}=u,w=q.w;
  const meta=[
    ['需追加标煤',fmt(z.amount,4),'万吨标煤'],
    ['最大日增供需求',fmt(z.gasDaily),'万立方米 / 日 · 所需'],
    ['最高小时供气量',fmt(z.flow),'万立方米 / 小时 · 所需'],
    ['兑现后仍缺的替代能力',fmt(z.missingPower),'万千瓦 · 相对补强计划']
  ];
  const first=z.deadline===null?(z.amount>eps?'预置量可覆盖全程':'无新增用煤'):at(z.deadline,w);
  const summary=(z.deadline===null?first+'，无需追加运输。':'追加标煤最晚在'+first+'到位，按 '+p.lead+' 小时准备，最迟在'+at(z.orderBy,w)+'启动。')+
    (z.coalLate?'到位晚于首次需求。':'')+(z.coalMissing>eps?'总量仍差 '+fmt(z.coalMissing,4)+' 万吨标煤。':'');
  const detail=[
    ['标煤','预置 '+fmt(p.initial,4)+' 万吨，'+at(z.arrive,w)+'到货 '+fmt(z.shipment,4)+' 万吨',first,'缺供对应 '+fmt(total(z.rows,x=>x.plannedCoal-x.coal))+' 万千瓦时'],
    ['天然气','日量 '+fmt(z.dayCap)+'，小时流量 '+fmt(p.flow),'日峰值 '+fmt(z.gasDaily)+'，小时峰值 '+fmt(z.flow),'未供气量 '+fmt(z.gasShort)+' 万立方米'],
    ['另备储能','期初可放 '+fmt(z.initial)+' 万千瓦时','首次放电 '+at(z.firstRelease,w),z.preHours===null?'仅提前准备仍不足':'窗口前至少充电 '+z.preHours+' 小时'],
    ['新增移峰','兑现率 '+fmt(p.response,1)+'%','最大折减 '+fmt(z.shiftPeak)+' 万千瓦','少移出 '+fmt(z.shiftLoss)+' 万千瓦时'],
    ['另备替代','功率 '+fmt(p.backup)+' 万千瓦，日额度 '+fmt(p.quota)+' 万千瓦时','至少 '+fmt(z.backup)+' 万千瓦、'+fmt(z.quota)+' 万千瓦时 / 日','仍未替代 '+fmt(z.outstanding)+' 万千瓦时']
  ];
  const days=z.days.map(d=>[dayText(d.day,w),fmt(d.coal,4),fmt(d.end,4),fmt(d.gas),fmt(d.flow),fmt(d.dailyBreach),fmt(d.flowBreach),fmt(d.gasTaken),fmt(d.remaining)]);
  const battery=z.days.map(d=>[dayText(d.day,w),fmt(d.start),fmt(d.input),fmt(d.release),fmt(d.close),fmt(d.next),fmt(d.recover),fmt(d.lostShift)]);
  const cross=all.map(({name,x})=>[name,fmt(x.amount,4),at(x.deadline,w),fmt(x.gasDaily),fmt(x.flow),fmt(x.backup),fmt(x.missingPower),fmt(x.originalPeak),fmt(x.actualPeak)]);
  const body=cards(meta)+note(summary,z.coalLate||z.coalMissing>eps)+
    section('什么时候要准备好',table(['资源','可兑现条件','时限或最低需求','核对结果'],detail)+
      note('标煤按整窗限额，预置量已计入限额。气量单位为万立方米，小时流量按每小时计。新增替代资源先补当小时折损，未用日额度不结转。缺少替代能力仅指相对所选调用计划的差额。'))+
    section('跨情景核对',table(['情景','需煤量','最晚到位','日需气量','小时需气量','替代功率需求','仍缺替代功率','计划后本省峰值缺口','兑现后本省峰值缺口'],cross)+
    note('燃煤单位为万吨标煤，天然气单位为万立方米，功率单位为万千瓦。优先核对新增资源能否落实，替代后仍需检查区域目标和预算。'))+
    section('分日核对供煤与供气',table(['样本日','计划耗煤','日末存煤','计划用气','最大小时流量','超日量','超小时上限','实际可用气量','未替代电量'],days)+
      note('超日量与超小时上限分别对照计划，不能相加。兑现用气先限小时流量，再扣当日余量。未替代电量单位为万千瓦时。'))+
    section('另备储能与新增响应',table(['样本日','日初可放','充电输入','放电','日末可放','后续所需日末余额','恢复差额','少移出'],battery)+
      note('单位为万千瓦时。窗口内只用原方案留足备用后的富余电量充电。按逐时可充上限倒推全程至少需期初可放电量 '+fmt(z.minSoc)+' 万千瓦时。提前充电按给定功率和效率折算，需要另行落实窗口外电源。提前移峰按已知兑现率同步缩减回补，不能用于事后违约核算。'));
  const csv=[['资源兑现',summary],['资源','可兑现条件','时限或最低需求','核对结果'],...detail,
    ['情景','样本日','整点','计划耗煤（万吨）','可用余煤（万吨）','需气（万立方米）','兑现气量','小时流量约束未供气量','日量约束未供气量','新增煤电','新增气电','可充上限','充电输入','储能放电','剩余可放','计划移出','实际移出','实际回补','另备替代需求','替代调用','未替代','补强前缺口','计划后缺口','兑现后缺口','全区兑现后缺口'],
    ...all.flatMap(({name,x})=>x.rows.map(h=>[name,h.day+w.start-1,h.hour,h.fuel,h.stock,h.gasNeed,h.gasTaken,h.flowShort,h.dayShort,h.coal,h.gas,h.room,h.input,h.store,h.soc,h.plannedShift,h.shift,h.back,h.shortage,h.substitute,h.outstanding,h.before,h.planned,h.actual,h.region]))];
  return {body,csv,summary,metrics:[metric('新增标煤',z.amount,'万吨标煤'),metric('最大小时供气量',z.flow,'万立方米/小时'),metric('计划折损后的替代需求',z.backup,'万千瓦'),metric('仍缺替代能力',z.missingPower,'万千瓦')]};
}
function inverse({q,z,p,u}){
  const {cards,table,note,section}=u,t=critical(z.rows,p);
  const rows=t.list.map(f=>[f.title,f.state,f.critical==null?'—':fmt(f.critical,f.id==='delay'?0:4)+' '+f.unit,
    f.state==='范围内未超限'?'—':at(f.index,q.w),fmt(f.assumed,2)+' '+f.unit,fmt(f.peak)]);
  const summary=t.breached>=0?'现有条件下已超过所设上限，首次发生在'+at(t.breached,q.w)+'。':'各因素同时变化时，所选省区有 '+t.hours+' 小时超过所设上限。';
  const head=['单项扰动','判定','最大可承受值','约束时刻','输入变化量','变化后峰值缺口'];
  return {body:cards([['兑现后峰值缺口',fmt(z.actualPeak),'万千瓦'],['多因素叠加峰值缺口',fmt(t.peak),'万千瓦'],['叠加后超限小时',t.hours,'小时']])+
    note(summary,t.hours>0)+section('单项临界值与联合作用',table(head,rows)+
      note('保留原发用电计划，先扣除当时未利用余量。临界值指仍能守住缺口上限的最大单项扰动。升温检验至 20℃，来水和净受入最多减至零。项目按原定窗口首日可用、延期整日失去所填有效出力测算。')+
      note('升温系数与原定机组出力为可改假设。水电以当日电量折算等效平均出力，并以当小时其他本地电源合计为限。净受入仅在正值时折减。各因素独立叠加，项目出力应剔除已计入的水电与外购电变化。')),
    summary,metrics:[metric('叠加后峰值缺口',t.peak,'万千瓦'),metric('叠加后超限小时',t.hours,'小时')],
    csv:[head,...rows,['样本日','整点','兑现后缺口','未利用余量','叠加后缺口','是否超限'],...t.combined.map(h=>[q.w.start+Math.floor(h.i/24),h.i%24,h.base,h.headroom,h.peak,h.peak>p.cap+eps?'是':'否'])]};
}

function risk({q,z,p,u}){
  const {e,note,section,table,cards}=u,t=calendar(z.rows,p.mode,p.area,p.limit),labels=['平衡','仅备用不足','存在缺口','超过缺口线'];
  const caption='在 '+q.w.days+' 个样本日中，'+t.hours+' 小时存在缺口。按 '+fmt(p.limit)+' 万千瓦的缺口线核对，'+(t.breach?t.breach+' 小时超限，最长连续 '+t.longest+' 小时。':'没有超过该线的时段。');
  const head=Array.from({length:24},(_,i)=>'<span>'+i+'</span>').join('');
  const grid=t.days.map(d=>'<b>'+dayText(d.day,q.w)+'</b>'+t.h.slice((d.day-1)*24,d.day*24).map(x=>{
    const name=at(x.i,q.w)+' · '+labels[x.level]+' · 缺口 '+fmt(x.gap)+' 万千瓦';
    return '<button type="button" data-supply="hour/'+x.i+'" style="background:'+['#e5f1ed','#daeafb','#ffe1af','#a2492b'][x.level]+';color:'+(x.level===3?'white':'#203c44')+';border:none;padding:5px 1px;min-height:32px;min-width:0" aria-label="'+e(name)+'" title="'+e(name)+'">'+['·','备','缺','超'][x.level]+'</button>';
  }).join('')).join('');
  const body=cards([['最大负荷缺口',fmt(t.peak),'万千瓦'],['缺口电量',fmt(t.energy,3),'亿千瓦时'],['仅备用不足',t.reserve,'小时']])+
    note(caption)+section('逐时分布',note('· 平衡　备 仅备用不足　缺 有缺口但未超线　超 超过设定缺口线。点击任一格查看小时明细。')+
    '<div class="lr-scroll" tabindex="0"><div style="display:grid;grid-template-columns:74px repeat(24,minmax(29px,1fr));min-width:850px;gap:3px;align-items:center;text-align:center;font-size:13px"><b>样本日</b>'+head+grid+'</div></div><p class="lr-note" role="status" data-hour></p>')+
    section('连续超限时段',t.spells.length?table(['开始','最后一小时起点','持续小时','最大缺口（万千瓦）','期间缺口电量（亿千瓦时）'],t.spells.map(v=>[at(v.start,q.w),at(v.end,q.w),v.duration,fmt(v.peak),fmt(v.energy/1e4,3)])):note('未出现超出所设缺口线的小时。'))+
    section('逐日检查',table(['样本日','缺口小时','超限小时','仅备用不足小时','峰值缺口（万千瓦）','缺口电量（亿千瓦时）'],t.days.map(d=>[dayText(d.day,q.w),d.hours,d.breach,d.reserve,fmt(d.peak),fmt(d.energy,3)])));
  return {body,summary:caption,metrics:[metric('峰值缺口',t.peak,'万千瓦'),metric('累计缺口',t.energy,'亿千瓦时'),metric('最长超限',t.longest,'小时')],
    csv:[['样本日','小时','缺口（万千瓦）','含备用不足（万千瓦）','状态'],...t.h.map(x=>[x.day+q.w.start-1,x.hour,x.gap,x.short,labels[x.level]])],
    detail:i=>at(i,q.w)+'　'+labels[t.h[i].level]+'，负荷缺口 '+fmt(t.h[i].gap)+' 万千瓦，含备用不足 '+fmt(t.h[i].short)+' 万千瓦。'};
}
function submit(label){return '<button type="submit" class="lr-primary">'+label+'</button>'}
function values(form){return Object.fromEntries([...form.elements].filter(x=>x.name).map(x=>[x.name,x.type==='number'?x.valueAsNumber:x.value]))}
function status(host,msg){const box=host.querySelector('[data-supply-error]');if(box){box.textContent=msg;box.hidden=false}}
function post(ctx,summary,metrics,source,limits){
  ctx.publish(ctx.round,{title:title[ctx.round],summary,metrics,source,limits});
}
async function review(host,ctx,u){
  const {e,section,note,field,buttons,cards,table}=u;
  const evidence=await Promise.resolve().then(()=>ctx.json('data/forecast/peak-evidence.json')).catch(()=>null);
  let pairs=[],limit=ctx.get(33)?.limit??0;
  if(!Number.isFinite(limit)||limit<0||limit>100000)limit=0;
  const events=(evidence?.entries||[]).filter(x=>!x.key?.startsWith('add_')&&/负荷|峰值|来水|检修/.test(x.label));
  const history=section('已有历史资料能否用于验证',note('下表是平台归档的事件线索。负荷纪录、累计来水量和检修计划不能直接用作缺口实绩。未提供同口径逐时配对数据时不计算命中率。')+
    (events.length?table(['省区','统计时段','归档信息','出处','使用限制'],events.map(x=>[place[x.id]||'区域',x.period,x.label+' '+x.display,evidence.sources[x.ref]?.publisher||'待核',x.note])):note('尚未获取事件线索，可直接导入逐时配对记录。')));
  host.innerHTML=section('历史事件与实绩核验',note('将同一省区、同一运行小时的事前留档预测与核实后的未满足负荷配对。缺口按万千瓦填写，不含备用。起报时间须早于运行时刻，运行小时须已结束，均为北京时间。')+
    buttons(['template','下载空白模板'],['clear','清除本页配对数据'])+
    '<form class="lr-controls">'+field('limit',['预警线（万千瓦）',0,100000],{limit})+
    '<label>导入 CSV<input type="file" accept=".csv,text/csv" data-pairs></label>'+submit('核对逐时记录')+'</form>'+
    '<p class="lr-alert" data-supply-error hidden role="alert"></p><div data-scores></div>')+history;
  const form=host.querySelector('form'),scores=host.querySelector('[data-scores]'),file=host.querySelector('[data-pairs]');
  let resultRows=[],ticket=0,pending=false;
  const markPending=()=>{
    ticket++;pending=true;
    status(host,'文件或预警线已改变。上次结果不适用于新输入，请完成核对后再导出。');
    scores.hidden=true;
  };
  form.oninput=markPending;
  file.onchange=markPending;
  function draw(keep=false){
    pending=false;scores.hidden=false;
    host.querySelector('[data-supply-error]').hidden=true;
    const a=score(pairs,limit);
    if(!a){
      const prior=keep&&ctx.results?.(true)?.[33];
      if(prior&&prior.metrics.some(m=>m.name==='漏报')){
        scores.innerHTML=note('上次核对摘要留存于研究记录。'+prior.summary+' 原始逐时数据未保存，请重新选择原文件后复算。');
        return;
      }
      scores.innerHTML=note('尚无可比记录。模板首行保留表头。时间示例为 2025-07-17 12:00，每批最多 10,000 条。核对结果按有效样本小时统计，原始文件不随参数保存。');
      post(ctx,'暂无同口径逐时预测与实绩配对记录。',[metric('配对记录',0,'小时')],'平台事件资料目录','资料线索仅供核实，不计算命中率。');return;
    }
    const groups=new Map();
    for(const x of pairs){const k=x.area+' · '+x.event;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
    const fields=['分组','小时','命中','漏报','误报','正确无警','平均绝对误差','平均偏差','均方根误差','检出率（%）','预警中误报占比（%）'];
    const row=(name,v)=>[name,v.n,v.hit,v.miss,v.falseAlarm,v.quiet,v.mae,v.bias,v.rmse,v.recall===null?null:v.recall*100,v.falseRate===null?null:v.falseRate*100];
    resultRows=[row('全部配对',a),...[...groups].map(([name,v])=>row(name,score(v,limit)))];
    const worst=[...pairs].sort((x,y)=>abs(y.pred-y.obs)-abs(x.pred-x.obs)).slice(0,12);
    scores.innerHTML=cards([['配对小时',a.n,'省区小时'],['漏报',a.miss,'省区小时'],['误报',a.falseAlarm,'省区小时']])+
      note('预警线 '+fmt(limit)+' 万千瓦，严格超过才计为预警。误差单位为万千瓦，偏差为预测减实绩。分母为零时不计算比率。各省同一时刻分开计数。')+
      table(fields,resultRows.map(row=>row.map((x,i)=>i<6?x:fmt(x))))+buttons(['results','导出核对结果'])+
      '<h4>绝对偏差较大的记录</h4>'+table(['省区','事件','留档编号','运行时刻','预测','实绩','偏差','来源'],worst.map(x=>[x.area,x.event,x.id,x.hour,x.pred,x.obs,fmt(x.pred-x.obs),x.source]));
    post(ctx,'配对 '+a.n+' 个省区小时，漏报 '+a.miss+' 个，误报 '+a.falseAlarm+' 个。',[metric('平均绝对误差',a.mae,'万千瓦'),metric('漏报',a.miss,'省区小时'),metric('误报',a.falseAlarm,'省区小时')],'用户导入的事前留档与实绩配对表','仅核对导入记录，不推断缺失时段。');
  }
  form.onsubmit=async ev=>{
    ev.preventDefault();const token=++ticket;
    try{
      const next=values(form).limit,chosen=file.files?.[0];
      check(chosen||pairs.length,'请先选择模板填好的 CSV 文件。');
      if(chosen)check(chosen.size<=6000000,'文件超过 6 MB，请分批导入。');
      const incoming=chosen?parsePairs(await chosen.text()):pairs;
      if(token!==ticket||host.isConnected===false)return;
      score(incoming,next);
      ctx.set(33,{limit:next,count:incoming.length,first:Math.min(...incoming.map(x=>x.time)),last:Math.max(...incoming.map(x=>x.time))});
      pairs=incoming;limit=next;file.value='';draw();
    }catch(err){if(token===ticket)status(host,err.message+' 未替换原核对结果。')}
  };
  host.onclick=e=>{
    const op=e.target.closest?.('[data-supply]')?.dataset.supply;
    if(op==='template')exportData(ctx,'保供事件逐时配对模板',[columns]);
    if(op==='clear'){
      ticket++;pairs=[];file.value='';form.reset?.();
      const input=form.querySelector?.('[name=limit]');if(input)input.value=String(limit);
      ctx.set(33,{limit});draw();
    }
    if(op==='results'&&pending)return status(host,'输入已改变，请先核对新资料。');
    if(op==='results'&&pairs.length)exportData(ctx,'保供事件实绩核验',[['预警线（万千瓦）',limit],['分组','样本数','命中','漏报','误报','正确无警','MAE','平均偏差','RMSE','检出率（%）','预警中误报占比（%）'],...resultRows,[],[...columns,'偏差（万千瓦）','判定'],...pairs.map(x=>[x.area,x.event,x.id,x.issue,x.hour,x.pred,x.obs,x.source,x.pred-x.obs,x.obs>limit?(x.pred>limit?'命中':'漏报'):(x.pred>limit?'误报':'正确无警')])]);
  };
  draw(true);
}

async function mount(host,ctx){
  const u=ui(ctx),{e,select,note,numbers,section,buttons}=u,round=ctx.round;
  host.onclick=null;host.onsubmit=null;
  if(round===33)return review(host,ctx,u);
  check([30,31,32].includes(round),'请选择保供分析栏目');
  let settings=ctx.get(round)||{},origin=settings.origin??ctx.get(30)?.origin??'example';
  let source,ticket=0;
  function render(reset=false){
    const {q,Z,teaching}=source,base=q.reports.find(y=>y.c.id==='line')||q.reports[0];
    const inherited=round===30?settings:ctx.get(30);
    const inherit=!!inherited&&inherited.origin===origin&&inherited.window===q.w.ym&&inherited.plan===String(q.key)&&inherited.id===q.s.area;
    const resource=defaults(q);
    if(inherit&&!(round===30&&reset)){
      for(const k of Object.keys(resource))if(inherited[k]!=null)resource[k]=inherited[k];
    }
    const same=!reset&&settings.window===q.w.ym&&settings.plan===String(q.key)&&settings.id===q.s.area;
    const scene=same?settings.scene:(inherit&&round!==30?inherited.scene:null);
    const y=q.reports.find(x=>x.c.id===scene)||base;
    const planMap=Object.fromEntries(q.reports.map(x=>[x.c.id,x.c.label]));
    const filters=select('scene','压力情景',planMap,y.c.id);
    let p,editor,z,all;
    if(round===30){
      p=resource;
      all=q.reports.map(v=>({name:v.c.label,id:v.c.id,x:deliver(q,v,p,Z)}));z=all.find(a=>a.id===y.c.id).x;
      editor=select('scheme','资源配置',schemes,p.scheme)+numbers(numFields,p);
    }else{
      z=deliver(q,y,resource,Z);
      p=round===31?{cap:y.m.ref.zones[q.s.area].peak,temp:100,elastic:q.settings.sensitivity,unit:100,extraT:1,drop:10,delay:min(2,q.w.days),cut:5}:
        {area:'local',mode:'actual',limit:y.m.ref.zones[q.s.area].peak};
      if(same)for(const k of Object.keys(p))if(settings[k]!=null)p[k]=settings[k];
      editor=round===31?numbers(inverseFields,p):select('area','分析范围',{local:place[q.s.area],region:'五省区同刻合计'},p.area)+
        select('mode','展示口径',modeNames,p.mode)+u.field('limit',['缺口线（万千瓦）',0,1e5],p);
    }
    const model={q,p,z,all,u},view=(round===30?resources:round===31?inverse:risk)(model);
    const originLabel=origin==='current'?'当前研究方案':'第29轮教学包';
    const activeTeaching=teaching||q.example||origin!=='current';
    const contextText=originLabel+' · '+place[q.s.area]+' · '+q.w.ym+' · 样本第 '+q.w.start+' 至 '+(q.w.start+q.w.days-1)+' 天 · '+q.label+' · '+y.c.label+' · '+schemes[resource.scheme];
    const caveat=(activeTeaching?'含教学假设。':'研究试算。')+'样本时刻不对应真实缺电日期。'+(round===30?'只检查新增资源，既有出力与库存不改写。':'沿用同一月份、方案和省区的兑现条件。')+
      (q.missing.length?'有 '+q.missing.length+' 项压力情景因条件缺失未测。':'');
    const manifest={origin,window:q.w.ym,plan:String(q.key),id:q.s.area,scene:y.c.id,...p};
    const comparison=round===30?'':note('本页只调用第 30 轮已应用的同条件参数。'+(inherit?'已继承相应条件。':'当前使用默认兑现条件。'));
    host.innerHTML=section(title[round],note(contextText)+note(caveat,activeTeaching)+
      buttons(['example','使用教学包'],['current','按当前研究方案重算'],['reset','恢复本页默认值'])+comparison+
      '<form><div class="lr-controls">'+filters+editor+'</div><div class="lr-actions">'+submit('按新条件重算')+
      '<button type="button" data-supply="export">导出本次核对表</button></div></form>'+
      '<p class="lr-alert" data-supply-error role="alert" hidden></p>')+view.body+
      '<div class="lr-actions">'+[30,31,32,33].filter(n=>n!==round).map(n=>ctx.link(n,title[n])).join('')+'</div>';
    const form=host.querySelector('form');
    let dirty=false;
    form.oninput=()=>{dirty=true;status(host,'参数已改变，表内仍为上次结果。请重算后导出。')};
    form.onsubmit=evt=>{
      evt.preventDefault();const old=settings;
      try{
        settings={...manifest,...values(form)};
        render();
      }catch(err){settings=old;status(host,err.message)}
    };
    host.onclick=evt=>{
      const op=evt.target.closest?.('[data-supply]')?.dataset.supply;if(!op)return;
      if(op.startsWith('hour/'))host.querySelector('[data-hour]').textContent=view.detail(Number(op.split('/')[1]));
      if(op==='current'||op==='example')return open(op);
      if(op==='reset'){settings={};render(true);return}
      if(op==='export'){
        if(dirty)return status(host,'请先按新条件重算。');
        const details=Object.entries(resource).filter(([k])=>k!=='scheme').map(([k,value])=>[numFields[k][0],value]);
        if(round===31)details.push(...Object.keys(inverseFields).map(k=>[inverseFields[k][0],p[k]]));
        if(round===32)details.push(['范围',p.area==='local'?place[q.s.area]:'五省区合计','口径',modeNames[p.mode],'缺口线',p.limit]);
        exportData(ctx,title[round]+'_'+q.w.ym,[[contextText],[caveat],...details,[],...view.csv]);
      }
    };
    settings=manifest;ctx.set(round,manifest);
    post(ctx,view.summary,view.metrics,contextText,caveat);
  }
  async function open(next){
    const token=++ticket;
    host.innerHTML=note('正在核对补强窗口、燃料与各情景出力…');
    try{
      const result=await ctx.repair(next==='current'?'current':undefined);
      if(token!==ticket||host.isConnected===false)return;
      if(next!==origin)settings={};
      origin=next;source=result;render();
    }catch(err){
      if(token!==ticket)return;
      host.innerHTML=note(err.message,true)+buttons(['example','使用教学包'],['current','按当前研究方案重试'],['reset','恢复本页默认值'])+
        '<div class="lr-actions">'+ctx.link(30,'核对资源设置')+'</div>';
      host.onclick=e=>{const op=e.target.closest?.('[data-supply]')?.dataset.supply;
        if(op==='reset'){settings={};ctx.set(round,{origin});return open(origin)}
        if(op==='current'||op==='example')return open(op)};
    }
  }
  return open(origin==='current'?'current':'example');
}
const api={mount,defaults,deliver,critical,calendar,parsePairs,score,columns};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabStageSupply=api;
})(typeof window==='object'?window:globalThis);
