/* 第65—67轮。以第61轮同一逐时方案为起点，先核对既有互济，随后只计新增部分。 */
(function(root){
'use strict';
const names={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const ids=Object.keys(names),labels={65:'省间互济电量与碳排放转移',66:'保供约束下的煤电替代与两端排放',67:'储能与需求响应联合调节'};
const {max,min,abs,sqrt}=Math,eps=1e-5;
const check=(cond,msg)=>{if(!cond)throw Error(msg)};
function num(v,title,lo=0,hi=1e6){
  check(Number.isFinite(v)&&v>=lo&&v<=hi,title+'应为 '+lo+' 至 '+hi+' 的数值');return v;
}
const whole=(v,name,a,b)=>{check(Number.isInteger(v),name+'应为整数');return num(v,name,a,b)};
const province=x=>{check(typeof x==='string'&&ids.includes(x),'请选择南方五省区');return x};
const approx=(a,b,label)=>check(abs(a-b)<=eps,label+'核对不符，请检查第 61 轮资料');
const total=(a,fn)=>a.reduce((s,x)=>s+fn(x),0),top=(a,fn)=>max(0,...a.map(fn));
const ef=(v,label)=>num(v,label+'排放因子',0,3000);
const clean=v=>abs(v)<1e-10?0:v;
// 逐时功率单位为万千瓦，每行一小时。万千瓦时 × 克/千瓦时 ÷ 1000000 = 万吨。
const co2=(energy,factor)=>energy*factor/1e6;
const billion=e=>e/10000;
const sumKeys=(rows,keys)=>Object.fromEntries(keys.map(k=>[k,clean(total(rows,r=>r[k]))]));
const splitBy=(rows,key)=>{
  const dict=new Map();
  for(const row of rows){
    const k=key(row);
    if(!dict.has(k))dict.set(k,[]);
    dict.get(k).push(row);
  }
  return dict;
};
function defaults(round){
  if(round===65)return {owner:'receiver',gd:410,gx:410,yn:410,gz:410,hn:410};
  if(round===66)return {from:'gz',to:'gd',line:500,daily:1,loss:4,floor:35,factor:820,start:0,end:24};
  if(round===67)return {id:'gx',factor:820,power:30,capacity:120,low:10,initial:40,eff:88,contract:8,used:3,realization:80,rebound:100,when:'before',
    charging:11,stop:15,peak:18,end:22,valley:410};
  throw Error('请选择第 65 至 67 轮');
}
function settings(round,raw){
  const out=defaults(round);
  if(raw!=null){
    check(typeof raw==='object'&&!Array.isArray(raw),'专题设置格式异常');
    for(const k of Object.keys(out))if(Object.hasOwn(raw,k))out[k]=raw[k];
  }
  if(round===65){
    check(['sender','receiver'].includes(out.owner),'请选择线损由哪一端承担');
    for(const k of ids)ef(out[k],names[k]);
  }else if(round===66){
    check(province(out.from)!==province(out.to),'送端与受端应为不同省区');
    num(out.line,'通道限额');num(out.daily,'全日送电上限',0,2400);
    num(out.loss,'新增送电损耗率',0,99);num(out.floor,'煤电最低保留比例',0,100);ef(out.factor,'受端煤电');
    whole(out.start,'送电起始时',0,23);whole(out.end,'送电结束时',1,24);
    check(out.start<out.end,'送电结束时应晚于起始时');
  }else{
    province(out.id);ef(out.factor,'调节地区煤电');
    check(['before','after'].includes(out.when),'请选择移入时序');
    num(out.power,'储能功率');num(out.capacity,'储能容量',0,24e6);
    num(out.low,'最低荷电比例',0,100);num(out.initial,'期初荷电比例',out.low,100);
    num(out.eff,'往返效率',1,100);num(out.contract,'登记容量');
    num(out.used,'已调用与重复部分',0,out.contract);num(out.realization,'兑现率',0,100);
    num(out.rebound,'回补比例',100,200);ef(out.valley,'充电和回补增发');
    for(const k of ['charging','stop','peak','end'])whole(out[k],'时段边界',0,24);
    check(out.charging<out.stop&&out.stop<=out.peak&&out.peak<out.end,'请按充电、顶峰、回补的先后顺序设置时段，时段不可重叠');
  }
  return out;
}
const tick=x=>24*x.day+x.hour;
function exchange(joint,raw){
  const p=settings(65,raw),clocks=new Map();
  check(joint&&Array.isArray(joint.rows)&&joint.rows.length&&joint.rows.length<=31*24*5,'未获得完整的第 61 轮五省区逐时数据');
  for(const x of joint.rows){
    const id=province(x.id);whole(x.day,'样本日',1,31);whole(x.hour,'运行小时',0,23);
    for(const k of ['load','reserve','imports','exports','loss','gap','surplus','coal'])num(x[k],names[id]+' '+k);
    num(x.supply,'可用供电',-1e6,1e6);
    approx(x.gap,max(0,x.load-x.supply),'负荷缺口');
    approx(x.surplus,max(0,x.supply-x.load-x.reserve),'备用后余量');
    if(!clocks.has(tick(x)))clocks.set(tick(x),{day:x.day,hour:x.hour,rows:{},flows:[]});
    const c=clocks.get(tick(x));check(!c.rows[id],'第 61 轮包含重复的省区小时');
    c.rows[id]=x;
  }
  const hours=[...clocks.values()].sort((a,b)=>tick(a)-tick(b));
  check(hours[0].hour===0&&hours.length%24===0&&hours.every((c,i)=>tick(c)===tick(hours[0])+i&&ids.every(id=>c.rows[id])),
    '五省区样本需覆盖相同的连续完整日');
  const legs=[];
  check(Array.isArray(joint.flows),'请先在第 61 轮生成互济明细');
  for(const z of joint.flows){
    const from=province(z.from),to=province(z.to);
    whole(z.day,'互济样本日',1,31);whole(z.hour,'互济运行小时',0,23);
    const h=clocks.get(tick(z));check(h&&from!==to,'互济计划时段或方向异常');
    for(const k of ['sent','received','loss'])num(z[k],'逐时互济电量');
    approx(z.sent,z.received+z.loss,'互济送受电量');
    if(z.sent<=0)continue;
    const factor=p[from],generated=co2(z.sent,factor),lossCarbon=co2(z.loss,factor);
    const transfer=co2(p.owner==='receiver'?z.sent:z.received,factor);
    const leg={day:z.day,hour:z.hour,from,to,sent:z.sent,received:z.received,loss:z.loss,factor,generated,lossCarbon,transfer};
    h.flows.push(leg);legs.push(leg);
  }
  for(const h of hours)for(const id of ids){
    const row=h.rows[id],out=h.flows.filter(f=>f.from===id),incoming=h.flows.filter(f=>f.to===id);
    approx(row.exports,total(out,x=>x.sent),names[id]+'送出');
    approx(row.imports,total(incoming,x=>x.received),names[id]+'受入');
    approx(row.loss,total(out,x=>x.loss),names[id]+'线损');
  }
  const areas=ids.map(id=>{
    const sent=legs.filter(x=>x.from===id),arrived=legs.filter(x=>x.to===id);
    const debit=total(sent,x=>x.transfer),credit=total(arrived,x=>x.transfer);
    return {id,sent:total(sent,x=>x.sent),received:total(arrived,x=>x.received),loss:total(sent,x=>x.loss),debit,credit,net:clean(credit-debit)};
  });
  const keys=['sent','received','loss','generated','lossCarbon','transfer'];
  const routes=Array.from(splitBy(legs,x=>x.from+'-'+x.to).values(),xs=>({
    from:xs[0].from,to:xs[0].to,factor:xs[0].factor,...sumKeys(xs,keys)
  }));
  const totals=sumKeys(legs,keys);totals.balance=clean(total(areas,x=>x.net));
  approx(totals.balance,0,'区域划转排放');
  return {p,hours,legs,areas,routes,totals};
}
// 第 66 轮。第 61 轮原送电优先锁定，新增送出依照小时顺序使用全日剩余额度。
function replaceCoal(trade,raw){
  const p=settings(66,raw),{from,to}=p,sourceFactor=trade.p[from],eff=1-p.loss/100;
  const hourly=[],daily=[];
  for(const [day,hours] of splitBy(trade.hours,x=>x.day)){
    const prior=x=>total(x.flows.filter(e=>e.from===from&&e.to===to),e=>e.sent);
    const locked=total(hours,prior),rows=[];
    let remaining=max(0,p.daily*10000-locked);
    for(const slot of hours){
      const {hour}=slot,a=slot.rows[from],b=slot.rows[to],existing=prior(slot);
      // 禁止对送和跨第三省转送，取常规电量、互济和备用都已扣除后的可增送能力。
      const blocked=a.imports>eps||b.exports>eps;
      const available=blocked||hour<p.start||hour>=p.end?0:min(a.surplus,max(0,p.line-existing),remaining);
      const room=available*eff;
      const fill=min(b.gap,room),resNeed=max(0,b.reserve-max(0,b.supply-b.load));
      const held=min(resNeed,max(0,room-fill));
      const coalMax=min(b.coal*(1-p.floor/100),max(0,min(b.supply,b.load)-b.imports));
      const swap=min(coalMax,max(0,room-fill-held));
      const received=fill+swap,sent=received/eff,loss=sent-received;
      const sourceAdded=co2(sent,sourceFactor),localAvoided=co2(swap,p.factor);
      const allocated=co2(trade.p.owner==='receiver'?sent:received,sourceFactor);
      const net=clean(localAvoided-sourceAdded),equalEnergy=clean(localAvoided-co2(swap/eff,sourceFactor));
      const senderChange=sourceAdded-allocated,receiverChange=allocated-localAvoided;
      // 为备用预留的通道能力不是发电量，不能当作实际送电或减排量。
      remaining=max(0,remaining-sent);
      const supply=b.supply+fill,postGap=max(0,b.load-supply);
      const reserveShort=max(0,resNeed-held);
      const row={day,hour,load:b.load,supply,reserve:b.reserve,prior:existing,fromFree:a.surplus,available,held,
        gap:b.gap,fill,postGap,reserveShort,coalMax,swap,sent,received,loss,localAvoided,sourceAdded,allocated,
        senderChange,receiverChange,net,equalEnergy,blocked,slack:b.surplus};
      check(sent+held/eff<=available+eps&&swap<=coalMax+eps&&postGap<=b.gap+eps,'新增送电超过逐时可用上限');
      check(swap<=eps||postGap+reserveShort<=eps,'保供条件尚未满足，不能替代煤电');
      approx(senderChange+receiverChange,-net,'两端排放');rows.push(row);
    }
    const stats=sumKeys(rows,['gap','fill','postGap','sent','received','loss','swap','net','sourceAdded','localAvoided','equalEnergy','allocated','senderChange','receiverChange']);
    check(stats.sent<=max(0,p.daily*10000-locked)+eps,'新增送电超过日额度');
    daily.push({day,locked,remaining,...stats,peakReserve:top(rows,x=>x.held)});
    hourly.push(...rows);
  }
  const totals=sumKeys(daily,['gap','fill','postGap','sent','received','loss','swap','net','sourceAdded','localAvoided','equalEnergy','allocated','senderChange','receiverChange']);
  totals.critical=totals.sent>eps?totals.localAvoided*1e6/totals.sent:null;
  totals.exceed=daily.filter(x=>x.locked>p.daily*10000+eps).length;
  totals.lineExceed=hourly.filter(x=>x.prior>p.line+eps).length;
  totals.blocked=hourly.filter(x=>x.blocked&&x.hour>=p.start&&x.hour<p.end).length;
  totals.peakReserve=top(hourly,x=>x.held);
  return {p,sourceFactor,owner:trade.p.owner,hourly,daily,totals,trade};
}
// 在已知可用量内分配任务。优先缓解缺口，其次处理备用不足、高负荷时段。
function allocate(rows,need,capacity,take){
  let left=need;
  for(const x of rows){
    const v=max(0,min(left,capacity(x)));
    take(x,v);left-=v;
  }
  check(left<eps,'分配超过可用空间');
}
function cycle(rows,coal,p,batt,response){
  const eta=sqrt(p.eff/100),initial=p.capacity*p.initial/100,minimum=p.capacity*p.low/100;
  const oldPeak=top(rows,x=>x.load),drCap=response?(p.contract-p.used)*p.realization/100:0;
  const power=batt?p.power:0,ratio=p.rebound/100;
  const h=rows.map(x=>({...x,discharge:0,shift:0,charge:0,restore:0,
    room:min(x.slack,max(0,oldPeak-x.load))}));
  const targets=h.filter(x=>x.hour>=p.peak&&x.hour<p.end);
  const before=h.filter(x=>x.hour>=p.charging&&x.hour<p.stop).sort((a,b)=>a.load-b.load);
  const later=h.filter(x=>x.hour>=p.end).sort((a,b)=>a.load-b.load);
  const priority=(a,b)=>max(0,b.postGap-b.shift)-max(0,a.postGap-a.shift)||
    max(0,b.postGap+b.reserveShort-b.shift)-max(0,a.postGap+a.reserveShort-a.shift)||
    b.load-b.shift-(a.load-a.shift)||a.hour-b.hour;
  const dest=p.when==='before'?before:later;
  const goal=min(total(targets,x=>min(x.load,drCap)),total(dest,x=>x.room)/ratio);
  allocate(targets.sort(priority),goal,x=>min(drCap,x.load),(x,v)=>x.shift=v);
  allocate(dest,goal*ratio,x=>x.room,(x,v)=>x.restore=v);
  // 回补优先。午间充电受初始空仓约束，晚间恢复受初始可释放电量约束。
  const room=x=>min(power,max(0,x.room-x.restore));
  const first=min(max(0,p.capacity-initial)/eta,total(before,room));
  const last=min(max(0,initial-minimum)/eta,total(later,room));
  const cap=x=>min(power,max(0,x.load-x.shift));
  const output=min(total(targets,cap),(first+last)*eta*eta);
  const input=output/(eta*eta),pre=min(input,first);
  allocate(targets.sort(priority),output,cap,(x,v)=>x.discharge=v);
  allocate(before,pre,room,(x,v)=>x.charge=v);
  allocate(later,max(0,input-pre),room,(x,v)=>x.charge=v);
  let energy=initial;
  for(const x of h){
    const relieved=x.discharge+x.shift,add=x.charge+x.restore;
    x.netLoad=clean(x.load+add-relieved);
    x.remainingGap=max(0,x.netLoad-x.supply);
    x.avoided=clean(x.postGap-x.remainingGap);
    x.adjustedShort=max(0,x.reserveShort-max(0,relieved-x.postGap));
    x.coalDown=min(max(0,x.coalMax-x.swap),max(0,relieved-x.postGap-x.reserveShort));
    x.sideNet=co2(x.coalDown,coal.factor)-co2(add,p.valley);
    x.bothNet=x.sideNet+x.net;
    energy+=x.charge*eta-x.discharge/eta;
    x.energy=clean(energy);
    check(energy>=minimum-eps&&energy<=p.capacity+eps,'储能荷电水平越限');
    check(x.charge<=power+eps&&x.discharge<=power+eps&&!(x.charge>eps&&x.discharge>eps),'储能功率越限');
    check(x.netLoad>=-eps&&x.netLoad<=oldPeak+eps&&x.avoided>=-eps&&add<=x.room+eps,'回补造成新增风险');
  }
  approx(energy,initial,'日末储能余量');
  const z=sumKeys(h,['load','netLoad','postGap','remainingGap','avoided','charge','discharge','shift','restore','coalDown','sideNet','bothNet']);
  approx(z.restore,z.shift*ratio,'移峰回补量');
  approx(z.discharge,z.charge*eta*eta,'储能充放电量');
  approx(z.netLoad-z.load,z.charge-z.discharge+z.restore-z.shift,'调节前后负荷电量');
  const newPeak=top(h,x=>x.netLoad);
  return {day:h[0].day,rows:h,...z,oldPeak,newPeak,drop:oldPeak-newPeak,peakGap:top(h,x=>x.remainingGap),
    peakReduction:top(h,x=>x.discharge+x.shift),endEnergy:clean(energy),lowest:min(initial,...h.map(x=>x.energy))};
}
function coordinate(replaced,raw){
  const p=settings(67,raw),route=replaced.p;
  // 可在第三省调用资源，不能将第三省移峰量用于抵扣受端缺口。
  const mine=p.id===route.to;
  const local=mine?replaced.hourly:replaced.hourly.map((y,i)=>{
    const x=replaced.trade.hours[i].rows[p.id];
    const sent=p.id===route.from?y.sent:0,held=p.id===route.from?y.held/(1-route.loss/100):0;
    const supply=x.supply-sent;
    return {day:x.day,hour:x.hour,load:x.load,supply,reserve:x.reserve,postGap:max(0,x.load-supply),
      reserveShort:max(0,x.reserve-max(0,supply-x.load-held)),slack:max(0,x.surplus-sent-held),
      coalMax:min(x.coal*(1-route.floor/100),max(0,min(supply,x.load)-x.imports)),
      swap:0,net:y.net};
  });
  const days=[...splitBy(local,x=>x.day).values()];
  const coal={factor:mine?route.factor:p.factor};
  const run=(battery,dr)=>{
    const daily=days.map(rows=>cycle(rows,coal,p,battery,dr));
    const hourly=daily.flatMap(x=>x.rows);
    const totals=sumKeys(daily,['postGap','remainingGap','avoided','charge','discharge','shift','restore','coalDown','sideNet','bothNet']);
    totals.drop=top(daily,x=>x.oldPeak)-top(daily,x=>x.newPeak);
    totals.peak=top(daily,x=>x.newPeak);totals.peakGap=top(daily,x=>x.peakGap);
    totals.peakReduction=top(daily,x=>x.peakReduction);
    totals.lost=totals.charge-totals.discharge;
    return {daily,hourly,totals};
  };
  const variants=[run(false,false),run(true,false),run(false,true),run(true,true)];
  return {p,replaced,variants,coalFactor:coal.factor,...variants[3]};
}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,n=3)=>!Number.isFinite(x)?'—':(abs(x)>1e-10&&abs(x)<10**(-n)?Number(x.toPrecision(2)).toString():clean(x).toLocaleString('zh-CN',{maximumFractionDigits:n}));
const metric=(name,value,unit)=>({name,value:clean(value),unit});
const note=(x,warn=false)=>'<p class="'+(warn?'lr-alert':'lr-note')+'">'+esc(x)+'</p>';
const section=(title,body)=>'<section class="lr-section"><h3>'+esc(title)+'</h3>'+body+'</section>';
const actions=x=>'<div class="lr-actions">'+x+'</div>';
const control=x=>'<div class="lr-controls">'+x+'</div>';
const button=(key,title)=>'<button type="button" data-lt="'+key+'">'+esc(title)+'</button>';
const table=(head,rows)=>!rows.length?note('当前条件下没有对应记录。'):'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+
  head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+row.map(value=>'<td>'+esc(typeof value==='number'?fmt(value,4):value)+'</td>').join('')+'</tr>').join('')+
  '</tbody></table></div>';
const cards=rows=>'<div class="lr-cards">'+rows.map(x=>'<div><span>'+esc(x.name)+'</span><strong>'+fmt(x.value,4)+'</strong><small>'+esc(x.unit)+'</small></div>').join('')+'</div>';
const clock=h=>String(h).padStart(2,'0')+' 时';
const areaPath=p=>names[p.from]+' → '+names[p.to];
const ownerText=p=>p.owner==='sender'?'送端承担线损排放':'受端承担线损排放';
function form(round,p){
  const descriptors={};
  const field=(k,label,lo=0,hi=1e6,step='any')=>{
    descriptors[k]=label;
    return '<label>'+esc(label)+'<input required name="'+k+'" type="number" step="'+step+'" min="'+lo+'" max="'+hi+'" value="'+esc(p[k])+'"></label>';
  };
  const hour=(k,label)=>field(k,label,0,24,1);
  const select=(key,label,opts)=>{
    descriptors[key]=label;
    return '<label>'+esc(label)+'<select name="'+key+'">'+Object.entries(opts).map(([k,v])=>'<option value="'+k+'"'+(p[key]===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  };
  const fields=round===65?
    '<h3>互济电源排放因子</h3>'+note('按送端每增发 1 千瓦时对应的克二氧化碳填写。初值仅用于教学，各省可分别调整。')+
    control(ids.map(id=>field(id,names[id]+'（克/千瓦时）',0,3000)).join('')+
    select('owner','省间损耗归属',{receiver:'受端承担',sender:'送端承担'})):
    round===66?
    '<h3>新增送电条件</h3>'+note('通道上限和日额度均含本次互济中该方向已使用的部分，仅填可核实的资源。送电时段含起始时、不含结束时。')+
    control(select('from','送端',names)+select('to','受端',names)+field('line','送出功率上限（万千瓦）')+
      field('daily','日送出上限（亿千瓦时）',0,2400)+field('loss','新增送电损耗率（%）',0,99)+
      hour('start','送电起始时')+hour('end','送电结束时')+field('floor','煤电最低保留比例（%）',0,100)+
      field('factor','煤电因子（克/千瓦时）',0,3000)):
    '<h3>新增调节资源</h3>'+note('可单独选择调节省区，全部负荷与缺口只计本省。调节省区为受端时沿用第 66 轮煤电因子。储能只填原方案外的容量，响应扣除已调用和重复部分。')+
    control(select('id','调节省区',names)+field('factor','非受端煤电因子（克/千瓦时）',0,3000))+
    control(field('power','储能功率（万千瓦）')+field('capacity','储能容量（万千瓦时）',0,24e6)+
      field('low','最低荷电水平（%）',0,100)+field('initial','期初荷电水平（%）',0,100)+field('eff','往返效率（%）',1,100))+
    control(field('contract','响应登记（万千瓦）')+field('used','已调用及重复（万千瓦）')+
      field('realization','实际兑现比例（%）',0,100)+field('rebound','移入电量比例（%）',100,200)+select('when','移入方式',{before:'安排在提前充电时段',after:'顶峰结束后回补'}))+
    note('提前移入只适用于可预处理的任务。延后回补安排在顶峰结束至当日 24 时，与恢复充电共用余量。各时段含起始时、不含结束时。')+
    control(hour('charging','提前充电起始时')+hour('stop','提前充电结束时')+hour('peak','顶峰起始时')+
      hour('end','顶峰结束时')+field('valley','充电与回补增发因子（克/千瓦时）',0,3000));
  return {descriptors,html:'<form class="lr-section" data-lt-form>'+fields+actions(
    '<button type="submit" class="lr-primary">按本次参数重算</button>'+button('reset','恢复本页初值')+button('csv','导出完整核对表'))+
    '<p role="status" aria-live="polite" data-lt-message></p></form>'};
}
function report65(trade){
  const {p,totals:t,areas,routes,legs}=trade;
  const metrics=[metric('互济送出',billion(t.sent),'亿千瓦时'),metric('受端到达',billion(t.received),'亿千瓦时'),
    metric('线损',billion(t.loss),'亿千瓦时'),metric('省间划转排放',t.transfer,'万吨二氧化碳')];
  const summary=legs.length?'按'+ownerText(p)+'，送出 '+fmt(billion(t.sent),4)+' 亿千瓦时，到达 '+fmt(billion(t.received),4)+' 亿千瓦时，划转排放 '+fmt(t.transfer,4)+' 万吨。五省区划转净额为零。':
    '该窗口没有新增互济电量，省间划转排放为零。请在第 61 轮核对送端余量和互济上限。';
  const h=['省区','送出（亿千瓦时）','受入（亿千瓦时）','送出线损（亿千瓦时）','转出（万吨）','转入（万吨）','用电侧净转入（万吨）'];
  const a=areas.map(x=>[names[x.id],billion(x.sent),billion(x.received),billion(x.loss),x.debit,x.credit,x.net]);
  const r=['方向','送端因子（克/千瓦时）','送出（亿千瓦时）','到达（亿千瓦时）','线损（亿千瓦时）','送出对应排放（万吨）','其中线损排放（万吨）','划转（万吨）'];
  const b=routes.map(x=>[areaPath(x),x.factor,billion(x.sent),billion(x.received),billion(x.loss),x.generated,x.lossCarbon,x.transfer]);
  const limits='仅核算第 61 轮窗口新增互济。送端因子为教学假设，排放归属变化不代表发电侧减排，未核算绿证权益。';
  const detail=section('送受关系与线损',table(r,b)+note('按送端因子折算，送出对应排放 '+fmt(t.generated,4)+' 万吨，其中线损排放 '+fmt(t.lossCarbon,4)+' 万吨。受端承担线损时按送出量划转，送端承担线损时按到达量划转。'))+
    section('五省区用电侧排放划转',table(h,a)+note('正数为净转入，负数为净转出。区域净划转 '+fmt(t.balance,5)+' 万吨，送端扣减和受端增加只记同一笔。'));
  return {metrics,summary,limits,detail,csv:[r,...b,[],h,...a,[],['样本日','小时','送端','受端','送出（万千瓦）','到达（万千瓦）','线损（万千瓦）','因子（克/千瓦时）','送出排放（万吨）','线损排放（万吨）','划转（万吨）'],
    ...legs.map(x=>[x.day,x.hour,names[x.from],names[x.to],x.sent,x.received,x.loss,x.factor,x.generated,x.lossCarbon,x.transfer])]};
}
function report66(trade,z){
  const {p,totals:t}=z;
  const metrics=[metric('新增到达',billion(t.received),'亿千瓦时'),metric('用于补缺',billion(t.fill),'亿千瓦时'),
    metric('实际替代煤电',billion(t.swap),'亿千瓦时'),metric('两端合计净减排',t.net,'万吨二氧化碳')];
  const summary=areaPath(p)+'，新增到达 '+fmt(billion(t.received),4)+' 亿千瓦时，其中补缺 '+fmt(billion(t.fill),4)+
    ' 亿千瓦时，替代煤电 '+fmt(billion(t.swap),4)+' 亿千瓦时。两端合计排放'+movement(t.net)+'。';
  const h=['样本日','原送出','新增送出','增送到达','用于补缺','可替代煤电','仍有缺口','备用预留峰值（万千瓦）','净减排（万吨）'];
  const rows=z.daily.map(x=>[x.day,billion(x.locked),billion(x.sent),billion(x.received),billion(x.fill),billion(x.swap),billion(x.postGap),x.peakReserve,x.net]);
  const comparison=ids.filter(id=>id!==p.to).map(from=>{
    const v=from===p.from?z:replaceCoal(trade,{...p,from});
    return [names[from],v.sourceFactor,billion(v.totals.sent),billion(v.totals.fill),billion(v.totals.swap),v.totals.net];
  });
  const ch=['送端','因子（克/千瓦时）','新增送出','用于补缺','可替代煤电','两端净减排（万吨）'];
  const ah=['地区','发电侧变化（万吨）','用电侧变化（万吨）'];
  const amounts=[[names[p.from],t.sourceAdded,t.senderChange],[names[p.to],-t.localAvoided,t.receiverChange],['两端合计',-t.net,-t.net]];
  const limits='按送端扣除备用后的剩余能力、通道和日额度逐小时试算。未核实实际可增发电量、通道、煤电最低出力或合同。排放因子为教学假设。';
  const detail=section('新增电量分配（亿千瓦时）',table(h,rows)+note('先锁定原送电，再按时序补足缺口、预留 1 小时备用，最后压减煤电。备用预留不计入实际送电。受端外送或送端受入的 '+t.blocked+' 个候选小时不再安排增送。')+
    (t.lineExceed||t.exceed?note('原送电已超过本次设定的通道上限 '+t.lineExceed+' 小时、日额度 '+t.exceed+' 天。保留原送电，超过上限时不新增。',true):'')+
    (t.sent<eps?note('当前方向没有可兑现的增送电量。请先查送端余量、原通道占用、受端是否有替代需求，再看下表。',true):''))+
    section('新增送电的两端排放变化',table(ah,amounts)+note('本表正值表示排放增加。受端少发煤电减排 '+fmt(t.localAvoided,4)+' 万吨，送端新增发电排放 '+fmt(t.sourceAdded,4)+
      ' 万吨，其中按用电侧口径划转 '+fmt(t.allocated,4)+' 万吨。仅计算等量替代时净减排 '+fmt(t.equalEnergy,4)+' 万吨。')+
      (t.critical!=null?note('计入保供增发时，送端因子低于 '+fmt(t.critical,2)+' 克/千瓦时，两端才有合计减排。当前按 '+fmt(z.sourceFactor)+' 克/千瓦时试算。'):'')+
      note('净减排为负表示排放增加。已有互济的排放已列于第 65 轮，不在本页重复加总。'))+
    section('不同送端分别试算（亿千瓦时）',table(ch,comparison)+note('按相同的通道上限、损耗率和日额度逐一比较，每行独立，不能相加。'));
  const fields=['day','hour','load','fromFree','prior','available','sent','received','loss','gap','fill','postGap','held','reserveShort','coalMax','swap','sourceAdded','localAvoided','allocated','net','equalEnergy','senderChange','receiverChange'];
  return {metrics,summary,limits,detail,csv:[['送端因子（克/千瓦时）',z.sourceFactor,ownerText(trade.p)],['日表电量（亿千瓦时）'],h,...rows,[],ah,...amounts,[],['各送端单独试算，电量为亿千瓦时'],ch,...comparison,[],['逐时功率（万千瓦），排放（万吨二氧化碳）'],
    ['样本日','小时','受端负荷','送端可用余量','原方向送出','可增送能力','新增送出','新增到达','新增损耗','原缺口','补缺','剩余缺口','受端备用预留','备用仍不足','可降煤电上限','替代煤电','送端增发排放','受端发电减排','划转','净减排','等量替代净减排','送端用电侧变化','受端用电侧变化'],
    ...z.hourly.map(x=>fields.map(k=>x[k]))]};
}
function movement(v){
  return abs(v)<1e-10?'不变':(v>0?'减少 ':'增加 ')+fmt(abs(v),4)+' 万吨';
}
const variants=['增送后，未调节','仅新增储能','仅需求响应','两项联合'];
function trace(day){
  const h=day.rows,maxY=top(h,x=>max(x.load,x.netLoad)),minY=min(...h.map(x=>min(x.load,x.netLoad)));
  const X=i=>70+i*30,Y=v=>181-154*(v-minY)/max(.1,maxY-minY);
  const values=h.map(x=>x.load),line=key=>h.map((x,i)=>X(i)+','+Y(x[key]).toFixed(3)).join(' ');
  const grid=(maxY-minY<.1?[0]:[0,.5,1]).map(t=>{
    const v=minY+t*(maxY-minY),y=Y(v);
    return '<line x1="70" x2="760" y1="'+y+'" y2="'+y+'" stroke="#d6e3e5"/><text x="62" y="'+(y+4)+'" text-anchor="end">'+fmt(v,1)+'</text>';
  }).join('');
  const labels=[0,4,8,12,16,20,23].map(i=>'<text x="'+X(i)+'" y="203" text-anchor="middle">'+clock(i)+'</text>').join('');
  const caption='第 '+day.day+' 天 · '+(max(...values)-min(...values)<eps?'基准负荷平稳。':'')+'最高负荷由 '+fmt(day.oldPeak,2)+' 调整为 '+fmt(day.newPeak,2)+' 万千瓦。';
  return '<figure style="margin:12px 0"><figcaption>'+esc(caption)+' <span style="color:#456380">虚线为原负荷</span>，<span style="color:#00675e">实线为联合调节后净负荷</span>。</figcaption>'+
    '<svg viewBox="0 0 780 216" width="100%" role="img" aria-label="'+esc(caption)+'" style="font:13px system-ui;fill:#3d5768">'+grid+labels+
    '<polyline points="'+line('netLoad')+'" stroke="#007764" stroke-width="3.6" fill="none"/>'+
    '<polyline points="'+line('load')+'" stroke="#48648c" stroke-width="2.4" stroke-dasharray="6 4" fill="none"/></svg></figure>';
}
function report67(x){
  const {p,replaced:r,totals:t}=x;
  const metrics=[metric('窗口最高负荷下降',t.drop,'万千瓦'),metric('缺口电量减少',billion(t.avoided),'亿千瓦时'),
    metric('储能损耗',t.lost,'万千瓦时'),metric('调节环节净减排',t.sideNet,'万吨二氧化碳')];
  const summary=names[p.id]+'单独调节后，本省窗口最高负荷下降 '+fmt(t.drop)+' 万千瓦，缺口电量减少 '+fmt(billion(t.avoided),4)+' 亿千瓦时。计入充电与回补后，调节环节排放'+movement(t.sideNet)+'。';
  const limits='调节仅影响所选省区。各样本日按期初荷电水平恢复，回补与充电共用可用余量，先安排需求响应。调节资源和增发因子为假设，不外推年度能力。';
  const header=['方案','最高负荷','峰值缺口','减少缺口电量','充电','放电','移出','移入','调节净减排（万吨）'];
  const rows=x.variants.map((v,i)=>{
    const a=v.totals;
    return [variants[i],a.peak,a.peakGap,a.avoided,a.charge,a.discharge,a.shift,a.restore,a.sideNet];
  });
  const dh=['样本日','最高负荷下降','最大调节功率','缺口电量减少','充电','放电','移出','移入','最低存量','日末存量'];
  const ds=x.daily.map(d=>[d.day,d.drop,d.peakReduction,d.avoided,d.charge,d.discharge,d.shift,d.restore,d.lowest,d.endEnergy]);
  const assumptions='功率用万千瓦，电量及储能存量用万千瓦时。';
  const chartDay=x.daily.slice().sort((a,b)=>b.avoided-a.avoided||b.peakReduction-a.peakReduction||b.oldPeak-a.oldPeak)[0];
  const detail=section(names[p.id]+' · 单独调用与联合调用',note(assumptions+'四行均从第 66 轮同一增送方案起算。两项资源共用回补空间，不能相加。'+(r.p.to===p.id?'':'调节省区与增送受端不同，调节量不能用于抵扣'+names[r.p.to]+'缺口。'))+table(header,rows)+
    (t.peakReduction<eps?note('本窗口未形成可持续的调节量。请核对可用储能、响应兑现、提前充电和当日回补条件。没有回补余量时不计移峰。',true):'')+
    note('充放电各按往返效率的平方根折算，日末恢复到期初存量。先安排移入任务，再安排储能充电，均不能挤占原有备用或造成更高的日峰值。'))+
    section('逐日核对',table(dh,ds)+note('最高负荷下降只计调节后日峰值的实际变化。即使顶峰时段负荷下降，原高峰出现在其他时段时，日峰值仍可能不变。')+
      '<div data-lt-daily>'+trace(chartDay)+'</div>'+note('优先展示缺口电量减少最多的样本日。导出的核对表包含各日全部 24 小时。'))+
    section('方案涉及地区合计排放变化',note(names[p.id]+'煤电因子为 '+fmt(x.coalFactor)+' 克/千瓦时。调节先减少缺口和备用不足，余下部分最多再压减 '+fmt(billion(t.coalDown),4)+' 亿千瓦时煤电。按 '+fmt(p.valley)+
      ' 克/千瓦时估算充电和回补对应的新增发电排放。')+
      table(['环节','净减排（万吨二氧化碳）'],[[areaPath(r.p)+' 增送与煤电替代',r.totals.net],[names[p.id]+' 储能与需求响应',t.sideNet],['相对第 61 轮合计',t.bothNet]])+
      note('净减排为负表示排放增加。计算已扣除第 66 轮替代的煤电，不把同期省间排放划转作为减排。'));
  const fields=['day','hour','load','netLoad','room','charge','discharge','energy','shift','restore','postGap','remainingGap','adjustedShort','coalDown','sideNet','bothNet'];
  const series={day:chartDay.day,rows:chartDay.rows.map(r=>[clock(r.hour),r.load,r.netLoad]),
    note:'样本日最高负荷由 '+fmt(chartDay.oldPeak,2)+' 调整为 '+fmt(chartDay.newPeak,2)+' 万千瓦，先移峰、再充电。曲线重合时两项负荷相同。'};
  return {metrics,summary,limits,detail,series,csv:[[assumptions],header,...rows,[],dh,...ds,[],
    ['样本日','小时','原负荷','调节后净负荷','充电与回补空间','充电','放电','储能期末存量','移出','移入','原缺口','剩余缺口','备用仍不足','进一步压减煤电','调节净减排（万吨）','两环节净减排（万吨）'],
    ...x.hourly.map(y=>fields.map(k=>y[k]))]};
}
// 核对真实采用的窗口和五省区，不依赖标题文本。旧版逐时结果没有新增口径标志时仍检查时序与守恒。
function verifyScope(joint,hours){
  check(typeof joint.period==='string'&&/^\d{4}-(0[1-9]|1[0-2])$/.test(joint.period),'缺少有效目标月份，请回第 58 轮核对基准');
  const first=hours[0].day,last=hours.at(-1).day,days=hours.length/24;
  const end=new Date(Date.UTC(+joint.period.slice(0,4),+joint.period.slice(5),0)).getUTCDate();
  check(last<=end&&(joint.start==null||joint.start===first)&&(joint.days==null||joint.days===days),
    '第 61 轮的参考日期与逐时记录不一致，请重算第 58 至 61 轮');
  const scope=joint.scope;
  if(scope){
    check(scope.period===joint.period&&scope.start===first&&scope.days===days,'第 61 轮的窗口标识与逐时记录不一致');
    check(scope.step===1&&scope.power==='万千瓦'&&scope.energy==='亿千瓦时','第 61 轮须采用小时功率万千瓦、累计电量亿千瓦时');
    check(Array.isArray(scope.areas)&&scope.areas.length===ids.length&&ids.every(id=>scope.areas.includes(id)),'第 61 轮须包含同一时段的南方五省区');
  }
  if(joint.settings?.[58]?.mode==='demand'){
    check(joint.demand?.period===joint.period,'第 57 轮目标月与联合情景不同，请回第 58 轮重新取数');
    for(const id of ids){
      const base=total(hours,h=>h.rows[id].baseLoad),load=total(hours,h=>h.rows[id].load);
      check(Number.isFinite(base)&&base>0&&Number.isFinite(joint.demand.pct?.[id])&&abs((load/base-1)*100-joint.demand.pct[id])<=eps,
        names[id]+'分时增量与第 57 轮不符，请回第 58 轮重算');
    }
  }
  return {first,last,days};
}
function bridge(joint,trade,swap,flex){
  const {first,last,days}=verifyScope(joint,trade.hours);
  const region=ids.map(id=>({id,base:0,after:0,final:0}));
  for(const [i,c] of trade.hours.entries()){
    const h=swap?.hourly[i],f=flex?.hourly[i];
    if(swap){
      check(h&&tick(h)===tick(c),'第 66 轮样本小时未对齐，请重算增送');
      const locked=total(c.flows.filter(t=>t.from===swap.p.from&&t.to===swap.p.to),t=>t.sent);
      approx(h.prior,locked,'同向既有占用');
      approx(h.sent,h.loss+h.received,'新增送出与到达');
      approx(h.received,h.fill+h.swap,'补缺和压减煤电');
      approx(h.gap-h.postGap,h.fill,'增送减少缺口');
      approx(h.localAvoided-h.sourceAdded,h.net,'增送净减排');
    }
    if(flex){
      check(f&&tick(f)===tick(c),'第 67 轮样本小时未对齐，请重算储能与需求响应');
      approx(f.postGap-f.remainingGap,f.avoided,'调节减少缺口');
      approx(f.sideNet+h.net,f.bothNet,'两环节净减排');
      check(f.coalDown+f.swap<=f.coalMax+eps,'两环节重复压减同一笔煤电');
    }
    for(const area of region){
      const x=c.rows[area.id],before=x.gap;
      let after=before;
      if(swap&&area.id===swap.p.to)after=h.postGap;
      if(swap&&area.id===swap.p.from)after=max(0,x.load-(x.supply-h.sent));
      let final=after;
      if(flex&&area.id===flex.p.id){
        approx(after,f.postGap,'调节前本省缺口');
        final=f.remainingGap;
      }
      area.base+=before;area.after+=after;area.final+=final;
    }
  }
  const gaps=sumKeys(region,['base','after','final']);
  const {sent,received,loss,balance}=trade.totals;
  approx(sent,received+loss,'原互济电量');
  approx(balance,0,'原互济净划转');
  if(joint.total){
    for(const [k,v] of Object.entries({sent,imported:received,loss,gap:gaps.base})){
      approx(joint.total[k]*10000,v,'第 61 轮汇总与逐时明细');
    }
  }
  if(joint.attribution?.total){
    const a=joint.attribution.total;
    approx(a.end*10000,gaps.base,'第 61 轮最终缺额');
    approx((a.base+a.demand+a.water+a.delay-a.backup-a.aid)*10000,gaps.base,'第 61 轮逐步归因');
  }
  const fill=swap?.totals.fill??0,avoided=flex?.totals.avoided??0;
  const net66=swap?.totals.net??0,net67=flex?.totals.sideNet??0;
  const net=clean(net66+net67);
  approx(gaps.base-gaps.after,fill,'第 66 轮区域缺口变化');
  approx(gaps.after-gaps.final,avoided,'第 67 轮区域缺口变化');
  approx(gaps.base-gaps.final,fill+avoided,'三步区域电量');
  if(flex)approx(net,flex.totals.bothNet,'累计净减排');
  const scope=joint.period+' · 样本第 '+first+' 至 '+last+' 天 · 南方五省区 · 每省 '+(days*24)+' 小时';
  const header=['环节','区域剩余缺额','本步减少缺额','本步压减煤电','本步净减排（万吨）','累计净减排（万吨）'];
  const steps=[['61 原互济方案',billion(gaps.base),'—','—','—','—'],
    ['65 原互济排放归属',billion(gaps.base),0,0,0,0]];
  if(swap)steps.push(['66 '+areaPath(swap.p)+' 增送',billion(gaps.after),billion(fill),billion(swap.totals.swap),net66,net66]);
  if(flex)steps.push(['67 '+names[flex.p.id]+' 调节',billion(gaps.final),billion(avoided),billion(flex.totals.coalDown),net67,net]);
  const regionalHead=['省区','第 61 轮缺额','增送减少缺额','本省调节减少缺额','最终缺额'];
  const rows=region.map(z=>[names[z.id],billion(z.base),swap?billion(z.base-z.after):'—',flex?billion(z.after-z.final):'—',billion(z.final)]);
  const explanation='表中电量单位为亿千瓦时。第 65 轮只调整原有互济的排放归属。第 66 轮锁定同向已用功率和电量后再增送。第 67 轮仅在所选省区使用剩余资源。净减排为负表示排放增加。';
  const checkText='送出与到达、网损及省间排放转入转出均已配平。'+(swap?'补缺和煤电替代已逐时核对。':'')+
    (flex?'新增供给和负荷调节两步合计净减排 '+fmt(net,6)+' 万吨，不再叠加原互济划转量。':'');
  const html=section('跨页核对 · 缺额与排放',note(scope+'。'+explanation)+table(header,steps)+
    '<details><summary>分省缺额变化与逐时核对结果</summary>'+table(regionalHead,rows)+note(checkText)+'</details>');
  const csv=[['跨页核对',scope],[explanation],header,...steps,[],regionalHead,...rows,[checkText]];
  return {scope,gaps,region,net,html,csv};
}
function build(round,joint,params={}){
  const trade=exchange(joint,params[65]),hours=trade.hours;
  const swap=round===65?null:replaceCoal(trade,params[66]);
  const flex=round===67?coordinate(swap,params[67]):null;
  const cross=bridge(joint,trade,swap,flex);
  const upstream=joint.chain&&Array.isArray(joint.chain.lines)?joint.chain:null;
  const inputs={65:trade.p,...(swap?{66:swap.p}:{}),...(flex?{67:flex.p}:{})};
  const report=round===65?report65(trade):round===66?report66(trade,swap):report67(flex);
  const source=[joint.source||'第 61 轮联合方案',joint.source?.includes(joint.period)?'':joint.period,joint.source?.includes('样本第 ')?'':'样本第 '+hours[0].day+' 至 '+hours.at(-1).day+' 天',
    ownerText(trade.p),swap?areaPath(swap.p)+'，送端因子 '+swap.sourceFactor+' 克/千瓦时':'',flex?'调节省区 '+names[flex.p.id]:''].filter(Boolean).join(' · ');
  const limits=[joint.teaching?'采用教学情景。':'',joint.limits,report.limits,'本页仅做研究试算。'].filter(Boolean).join(' ');
  const record={title:labels[round],summary:report.summary,metrics:report.metrics,source,limits};
  const setup=[];
  for(const [k,v] of Object.entries(inputs)){
    const d=form(+k,v).descriptors;
    for(const [name,value] of Object.entries(v)){
      const shown=name==='owner'?ownerText(v):name==='when'?(value==='before'?'提前移入':'延后回补'):['from','to','id'].includes(name)?names[value]:value;
      setup.push([k,d[name],shown]);
    }
  }
  const csv=[[record.title],['依据',source],['适用范围',limits],['摘要',report.summary],[],
    ['轮次','参数','取值'],...setup,[],['指标','数值','单位'],...record.metrics.map(x=>[x.name,x.value,x.unit]),[],
    ...cross.csv,...(upstream?[[],['联合情景条件'],upstream.header,...upstream.lines,...(upstream.notice?[[upstream.notice]]:[])]:[]),
    ...(joint.settings?[[],...Object.entries(joint.settings).map(([n,v])=>['第 '+n+' 轮条件',JSON.stringify(v)])]:[]),
    ...(joint.demand?[['第 57 轮分省月度条件',JSON.stringify(joint.demand)]]:[]),[],...report.csv];
  const data=form(round,inputs[round]);
  const warning=hours.some(x=>ids.some(id=>x.rows[id].supply<0))?
    note('部分小时原计划净送出大于本地可供量，缺口包含尚未覆盖的净送出。',true):'';
  const trace=upstream?'<details'+(upstream.notice?' open':'')+'><summary>供需窗口与参数来源</summary>'+
    table(upstream.header,upstream.lines)+(upstream.notice?note(upstream.notice,true):'')+'</details>':'';
  const html=note(source)+warning+trace+note(limits)+cards(record.metrics)+note(record.summary)+data.html+cross.html+report.detail;
  return {record,html,csv,inputs,cross,...(flex?{series:report.series}:{})};
}
async function mount(host,ctx){
  const round=ctx.round;check([65,66,67].includes(round),'未知专题');
  let page,upstream,dirty=false,busy=false;
  const live=()=>host.isConnected!==false;
  const links=actions([[57,'月度情景'],[58,'负荷与基准'],[61,'查看互济方案'],[65,'排放划转'],[66,'煤电替代'],[67,'联合调节'],[49,'整理简报']].filter(a=>a[0]!==round).map(a=>ctx.link(...a)).join(''));
  function status(message,error=false){
    const el=host.querySelector('[data-lt-message]');
    if(el){el.textContent=message;el.className=error?'lr-alert':'lr-note'}
  }
  function show(next){
    const params={},reset=[],stale=[],implicit=[],records=ctx.results?.(true)||{};
    const frame=upstream.key||[upstream.period,upstream.start,upstream.days,upstream.teaching].join('/');
    for(let k=65;k<=round;k++){
      const old=k===round?next:ctx.get(k);
      if(old?.frame&&old.frame!==frame){reset.push(k);params[k]=null}
      else params[k]=old;
      if(k<round){
        if(records[k]?.stale)stale.push(k);
        if(!old)implicit.push(k);
      }
    }
    const warning=(reset.length?'第 '+reset.join('、')+' 轮原参数属于其他窗口，本次采用教学初值。':'')+
      (implicit.length?'第 '+implicit.join('、')+' 轮尚未设置，沿用教学初值。':'')+
      (stale.length?'第 '+stale.join('、')+' 轮有旧结果，本次按参数重新计算。更新简报前请返回相应页面复核。':'');
    const value=build(round,warning?{...upstream,limits:warning+(upstream.limits||'')}:upstream,params);
    if(!live())return;
    ctx.set(round,{...value.inputs[round],frame});ctx.publish(round,value.record);
    host.innerHTML=links+(warning?note(warning,true):'')+value.html;page=value;
    if(value.series&&ctx.plots){
      const s=value.series;
      const card=ctx.plots.lines({title:names[value.inputs[67].id]+' · '+upstream.period+' 样本第 '+s.day+' 天负荷',
        axis:'小时',columns:['原负荷','联合调节后净负荷'],rows:s.rows,unit:'万千瓦',source:value.record.source,
        note:(upstream.teaching?'教学试算。':'研究试算。')+s.note});
      if(card)ctx.plots.drawPlot(host.querySelector('[data-lt-daily]'),card);
    }
    if(dirty)ctx.editing?.(false);dirty=false;
    status('已按同一参考窗口重算并加入简报素材。上游未设置的参数使用教学初值，需留档时请纳入研究包。');
  }
  function collect(){
    const f=host.querySelector('[data-lt-form]');
    if(f.reportValidity&&!f.reportValidity())throw Error('请先完整填写数值。');
    const initial=defaults(round),out={};
    for(const el of f.elements){
      if(!el.name||!Object.hasOwn(initial,el.name))continue;
      out[el.name]=typeof initial[el.name]==='number'?(el.value===''?NaN:Number(el.value)):el.value;
    }
    check(Object.keys(out).length===Object.keys(initial).length,'输入项目不完整，请恢复本页初值后重试。');
    return out;
  }
  async function load(reset){
    page=null;host.innerHTML=note('正在核对五省区逐时供电能力与互济记录…');
    if(!root.LabStageAdequacy)await root.LabEnsureScripts(['stage-adequacy.js']);
    upstream=await root.LabStageAdequacy.joint(ctx);
    if(live())show(reset?null:ctx.get(round));
  }
  async function act(fn){
    if(busy||!live())return;busy=true;
    try{await fn()}catch(err){
      if(!live())return;
      if(host.querySelector('[data-lt-message]')&&page)status('本次未生效。'+err.message,true);
      else host.innerHTML=links+note('暂时无法重算。'+err.message,true)+actions(button('reset','重读上游并恢复本页初值'));
    }finally{busy=false}
  }
  host.oninput=host.onchange=e=>{
    if(!e.target?.name)return;
    const plot=host.querySelector('[data-lt-daily]');if(plot)plot.hidden=true;
    dirty=true;ctx.editing?.(true);status('输入已变更。简报素材仍为上次结果，请先重算。',true);
  };
  async function recalculate(){
    const inputs=collect(),now=await root.LabStageAdequacy.joint(ctx);
    check(now.key===upstream.key&&now.period===upstream.period,'参考窗口已更换，请重新打开本页核对条件。');
    upstream=now;show(inputs);
  }
  host.onsubmit=e=>{e.preventDefault();return act(recalculate)};
  host.onclick=e=>{
    const key=e.target.closest?.('[data-lt]')?.dataset.lt;
    if(key==='reset')return act(()=>load(true));
    if(key==='csv')return act(async()=>{
      if(dirty)await recalculate();
      if(!page||!live())return;
      ctx.csv(labels[round]+'.csv',page.csv);status('已生成逐时核对表，请检查下载文件。');
    });
  };
  await act(()=>load(false));
}
const api={mount,defaults,settings,exchange,replaceCoal,coordinate,bridge,build};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabStageTransition=api;
})(typeof window==='object'?window:globalThis);
