/* 第 58—61 轮。沿用当前研究包或教学窗口的逐时供需结果，逐项添加压力和另备措施。 */
(function(root){
'use strict';
const names={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'},ids=Object.keys(names);
const titles={58:'高温天气与负荷压力',59:'丰枯水情与水电供给',60:'电源延期与供电能力',61:'跨省互济与保供方案'};
const modes={heat:'按升温试算',demand:'采用第 57 轮电量变化',base:'不追加负荷变化'};
const projects={coal:'煤电',gas:'气电',other:'风光与核电合计'};
const plans={none:'不追加措施',local:'仅另备电源',aid:'仅新增互济',joint:'另备电源与互济并用'};
const origin={sample:'第 29 轮教学包',current:'当前研究包'};
const {abs,min,max}=Math,EPS=1e-6,finite=Number.isFinite;
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const pos=x=>max(0,x),sum=(a,f)=>a.reduce((t,x)=>t+f(x),0);
const peak=(a,f)=>a.reduce((v,x)=>max(v,f(x)),0);
const byArea=f=>Object.fromEntries(ids.map((id,i)=>[id,f(id,i)]));
const part=(list,id)=>list.filter(x=>x.id===id);
const fmt=(x,n=2)=>finite(x)?(abs(x)<.5*10**(-n)?0:x).toLocaleString('zh-CN',{maximumFractionDigits:n,minimumFractionDigits:n}):'—';
const at=x=>x?'样本第 '+x.day+' 天 '+String(x.hour).padStart(2,'0')+' 时':'无';
const diff=x=>(x>.00005?'+':'')+fmt(x,4);
const own=(obj,k)=>typeof k==='string'&&Object.hasOwn(obj,k);
const active=h=>h>=12&&h<22;
const required=(v,name,lo,hi,integer=false)=>{
  check(finite(v)&&v>=lo&&v<=hi&&(!integer||Number.isInteger(v)),name+'请填 '+lo+' 至 '+hi+(integer?' 的整数':''));
};
function defaults(n){
  if(n===58)return {origin:'sample',mode:'heat',rise:2,days:7,night:50,shape:1.5,
    areas:byArea((id,i)=>({sensitivity:[1.5,1,.5,.8,1.5][i]}))};
  if(n===59)return {areas:byArea((id,i)=>({water:[0,-5,-15,-5,0][i],elastic:1}))};
  if(n===60)return {areas:byArea(id=>({type:'coal',capacity:id==='gd'?100:0,rate:80,start:1,delay:7}))};
  check(n===61,'请选择 58 至 61 轮的专题');
  return {plan:'joint',start:11,end:22,areas:byArea((id,i)=>({backup:[100,350,0,250,0][i]})),
    lines:[['gx','gd',25],['gz','gd',25],['yn','gd',80],['gd','hn',50]].map(([from,to,cap])=>({from,to,cap,quota:cap*6,loss:4}))};
}
function verify(n,v){
  check(v&&typeof v==='object'&&v.areas,'第 '+n+' 轮参数不完整');
  if(n===58){
    check(own(origin,v.origin)&&own(modes,v.mode),'请选择有效的资料和负荷情景');
    required(v.rise,'温升',0,15);required(v.days,'持续天数',1,31,true);
    required(v.night,'非高温时段系数',0,200);required(v.shape,'日间分配系数',.1,5);
  }
  if(n===61){
    check(own(plans,v.plan),'请选择有效措施');
    required(v.start,'另备电源开始小时',0,23,true);required(v.end,'结束小时',1,24,true);
    check(v.start<v.end,'另备电源结束小时须晚于开始小时');
    check(Array.isArray(v.lines)&&v.lines.length===4,'请检查 4 条互济通道');
    const used=new Set();
    for(const [i,l] of v.lines.entries()){
      check(l&&ids.includes(l.from)&&ids.includes(l.to)&&l.from!==l.to,'第 '+(i+1)+' 条通道的送受省区应不同');
      const key=[l.from,l.to].sort().join('_');
      required(l.cap,'送端功率',0,5000);required(l.quota,'送端日电量',0,120000);required(l.loss,'损耗率',0,25);
      if(l.cap&&l.quota){
        check(!used.has(key),'同一对省区只保留一条有效通道，避免重复使用输送能力');used.add(key);
      }
    }
  }
  for(const id of ids){
    const p=v.areas[id];check(p&&typeof p==='object',names[id]+'参数缺失');
    if(n===58)required(p.sensitivity,'每度升温负荷增幅',0,10);
    if(n===59){required(p.water,'来水变化',-100,100);required(p.elastic,'来水传导系数',0,2)}
    if(n===60){
      check(own(projects,p.type),'请选择电源类型');required(p.capacity,'项目容量',0,10000);
      required(p.rate,'可用率',0,100);required(p.start,'计划投产日',1,31,true);required(p.delay,'延期天数',0,365,true);
    }
    if(n===61)required(p.backup,'另备电源',0,5000);
  }
  return v;
}
// 仅沿用原条件这一条轨迹。重复取第 29 轮的干旱情景会使来水折减两次。
const frames=new WeakMap();
function extract(pack){
  if(frames.has(pack))return frames.get(pack);
  const {q,out,env,items,Z}=pack;
  const y=q.reports.find(x=>x.c.id==='base'),w=q.w;
  check(y&&w&&w.days>0,'未找到原条件窗口，请检查第 29 轮分省补强方案');
  const replay=Z.context(out,env,items).get(y.c,q.key);
  const {r,o,bench,api,data}=env;
  let choices=items;
  if(out.data.baseKey==='base'&&!items.some(x=>x.key==='base')){
    const V=root.ReliefStudy;
    choices=V.compare(env,w.ym,{...V.defaults(),situation:'current'}).list;
  }
  const plan=choices.find(t=>t.key===q.key)?.plan;
  check(plan,'缺少所选方案的发电与送受电条件');
  const K=root.PeakRisk,report=K.run(r,o,bench,api,data,plan,'','region'),rows=[];
  const series=byArea(id=>{
    const zone=replay.zones[id],forecast=report.areas.find(t=>t.id===id)?.rows.find(x=>x.ym===w.ym);
    check(forecast&&zone.h.length===w.days*24,'缺少'+names[id]+'逐时资料');
    const f=forecast.firm,t=forecast.delayed;
    const nuclear=min(f.nuclear,forecast.unit.nuclear*10000/K.days(w.ym)/24);
    const hours=zone.h.map((x,i)=>{
      const j=(w.start-1)*24+i,add=id===q.s.area?y.a.hourly[i]:null;
      check(abs(x.load-t.load[j])<EPS&&x.hour===i%24&&x.day===1+Math.floor(i/24),'参考样本与小时未对齐');
      // 与连续保供页同口径。净受入、水电与风光分开，不用全日均值替代尖峰水电出力。
      const renewable=pos(t.margin[j]+x.load*(1+zone.z.reserve)-f.coal-f.gas-f.hydro-f.nuclear-f.net);
      const hydro=pos(x.fixed-x.net-nuclear-renewable);
      const baseLoad=x.adjusted+x.loss+(add?add.back-add.shift:0);
      const coal=x.coal+(add?.coal||0),gas=x.gas+(add?.gas||0);
      const baseSupply=x.fixed+coal+gas+x.release-x.charge+(add?.store||0);
      check(hydro<=f.hydro+EPS&&baseLoad>=0&&finite(baseSupply),'负荷或出力超出原方案范围');
      return {id,day:w.start+x.day-1,hour:x.hour,baseLoad,baseSupply,hydro,hydroCap:f.hydro,ratio:zone.z.reserve,coal,gas,
        included:{coal:x.coal,gas:x.gas,other:nuclear+renewable}};
    });
    for(let i=0;i<w.days;i++){
      check(abs(sum(hours.slice(i*24,i*24+24),s=>s.hydro)-zone.z.days[i].hydro)<EPS,'逐时水电与日电量不平，请回查连续保供页');
    }
    return hours;
  });
  for(let i=0;i<w.days*24;i++)for(const id of ids)rows.push(series[id][i]);
  const frame={period:w.ym,start:w.start,days:w.days,rows,teaching:!!(pack.teaching||q.example),
    key:[pack.teaching?'sample':'current',q.key,w.ym,w.start,w.days,q.s.area].join('/'),
    source:(pack.teaching?origin.sample:origin.current)+' · '+q.label+' · 原条件补强后 · '+w.ym+' · 样本第 '+w.start+' 至 '+(w.start+w.days-1)+' 天',
    valid:!!q.selected.ok};
  frames.set(pack,frame);return frame;
}
function demandInput(ctx,period){
  const settings=ctx.get(57),d=settings?.demand,record=ctx.results?.()?.[57];
  check(!ctx.results?.(true)?.[57]?.stale,'第 57 轮结果已过期。请先返回第 57 轮按同月条件重算并应用。');
  check(!settings?.period||settings.period===d?.period,'第 57 轮所选月份与分省结果不一致，请重新应用预测。');
  check(record&&!record.stale&&d?.pct,'第 57 轮尚无有效结果，请先重算，或改用独立温升情景');
  check(d.period===period,'第 57 轮为 '+String(d.period)+'，与保供窗口 '+period+' 不同，请先统一月份');
  for(const id of ids){
    required(d.pct[id],names[id]+'月电量变化（%）',-99,300);
    const metric=Array.isArray(record.metrics)?record.metrics.find(m=>m?.name===names[id]+'相对变化'):null;
    if(metric)check(metric.unit==='%'&&finite(metric.value)&&abs(metric.value-d.pct[id])<.01,
      names[id]+'的增幅与第 57 轮已发布指标不符，请回到第 57 轮重新应用。');
    if(d.base||d.adjusted){
      check(finite(d.base?.[id])&&d.base[id]>0&&finite(d.adjusted?.[id])&&d.adjusted[id]>=0,'第 57 轮月度电量不完整');
      check(abs((d.adjusted[id]/d.base[id]-1)*100-d.pct[id])<.01,'第 57 轮电量增幅不匹配，请重新取数');
    }
  }
  return d;
}
function weather(frame,p,demand){
  const weights=byArea(id=>{
    const h=part(frame.rows,id);
    const denominator=sum(h,x=>x.baseLoad*(active(x.hour)?p.shape:1));
    check(denominator>0,names[id]+'窗口基准负荷缺失');
    return sum(h,x=>x.baseLoad)/denominator;
  });
  return frame.rows.map(x=>{
    const {id,day,hour,baseLoad}=x;
    let pct=0;
    if(p.mode==='demand')pct=demand.pct[id]*weights[id]*(active(hour)?p.shape:1);
    else if(p.mode==='heat'&&day<frame.start+p.days)pct=p.rise*p.areas[id].sensitivity*(active(hour)?1:p.night/100);
    const load=baseLoad*(1+pct/100);
    check(finite(load)&&load>=0,'日间分配导致负负荷，请降低分配系数或调整第 57 轮情景');
    return {...x,load,reserve:load*x.ratio,hydroDelta:0,exposure:0,delay:0,coalLoss:0,preSupply:x.baseSupply};
  });
}
function water(h,p){
  const q=p.areas[h.id];
  const change=h.hydro*q.water*q.elastic/100;
  const hydroDelta=max(-h.hydro,min(change,pos(h.hydroCap-h.hydro)));
  return {...h,hydroDelta,preSupply:h.baseSupply+hydroDelta};
}
function postpone(h,p,start){
  const q=p.areas[h.id],day=h.day-start+1;
  const exposure=day>=q.start&&day<q.start+q.delay?q.capacity*q.rate/100:0;
  const delay=min(exposure,h.included[q.type]);
  return {...h,exposure,delay,preSupply:h.preSupply-delay,coalLoss:q.type==='coal'?delay:0};
}
// 新增互济按序使用独立增量通道。先留本省负荷和备用，受端仅补当时缺口，不转送已受入电量。
function settle(hours,p,plan){
  const local=plan==='local'||plan==='joint',aid=plan==='aid'||plan==='joint';
  const rows=[],flows=[];
  let last,remaining=[];
  for(let i=0;i<hours.length;i+=ids.length){
    const tick=hours.slice(i,i+ids.length),{day,hour}=tick[0];
    check(tick.length===ids.length&&tick.every((x,j)=>x.id===ids[j]&&x.day===day&&x.hour===hour),'同一小时必须有五省区完整序列');
    if(day!==last){last=day;remaining=p.lines.map(l=>l.quota)}
    const map={};
    for(const x of tick){
      const backup=local&&hour>=p.start&&hour<p.end?p.areas[x.id].backup:0;
      const supply=x.preSupply+backup;
      map[x.id]={...x,backup,supply,imports:0,exports:0,loss:0,sendable:pos(supply-x.load-x.reserve)};
    }
    if(aid)p.lines.forEach((line,k)=>{
      const a=map[line.from],b=map[line.to],rate=1-line.loss/100;
      const sent=min(line.cap,remaining[k],pos(a.sendable-a.exports),pos(b.load-b.supply)/rate);
      if(sent<=EPS)return;
      const received=sent*rate,loss=sent-received;
      remaining[k]=pos(remaining[k]-sent);
      a.exports+=sent;a.loss+=loss;a.supply-=sent;
      b.imports+=received;b.supply+=received;
      check(a.supply+EPS>=a.load+a.reserve&&b.supply<=b.load+EPS,'送出侵占备用或受入超过缺口');
      flows.push({day,hour,from:a.id,to:b.id,sent,received,loss});
    });
    const batch=Object.values(map);
    check(abs(sum(batch,x=>x.exports-x.imports-x.loss))<EPS,'省间互济送受损失未配平');
    for(const x of batch){
      const net=x.supply-x.load;
      x.gap=pos(-net);x.surplus=pos(net-x.reserve);x.reserveGap=pos(x.reserve-pos(net));
      // 供给有富余时优先扣除这部分煤电，避免下游把未使用能力当作可减发出力。
      x.coal=pos(x.coal-x.coalLoss-pos(net));
      check([x.gap,x.surplus,x.reserveGap,x.coal].every(finite)&&x.exports<=x.sendable+EPS&&
        abs(x.baseSupply+x.hydroDelta-x.delay+x.backup+x.imports-x.exports-x.supply)<EPS,'逐时收支核对失败');
      rows.push(x);
    }
  }
  return {rows,flows};
}
function regional(rows){
  const buckets=new Map();
  for(const x of rows){
    const key=x.day*24+x.hour;
    if(!buckets.has(key))buckets.set(key,{day:x.day,hour:x.hour,load:0,baseLoad:0,gap:0,reserveGap:0,baseGap:0});
    const z=buckets.get(key);z.load+=x.load;z.baseLoad+=x.baseLoad;z.gap+=x.gap;z.reserveGap+=x.reserveGap;z.baseGap+=pos(x.baseLoad-x.baseSupply);
  }
  return [...buckets.values()];
}
function aggregate(rows){
  const t=regional(rows),gapPeak=peak(t,x=>x.gap),loadPeak=peak(t,x=>x.load);
  return {load:sum(t,x=>x.load)/10000,baseLoad:sum(t,x=>x.baseLoad)/10000,basePeak:peak(t,x=>x.baseLoad),loadPeak,
    peakTime:t.find(x=>x.load===loadPeak),gapPeak,worst:gapPeak>EPS?t.find(x=>x.gap===gapPeak):null,
    first:t.find(x=>x.gap>EPS),gapHours:t.filter(x=>x.gap>EPS).length,gap:sum(t,x=>x.gap)/10000,
    baseGap:sum(t,x=>x.baseGap)/10000,reserveGap:peak(t,x=>x.reserveGap),reserveHours:t.filter(x=>x.reserveGap>EPS).length,
    water:sum(rows,x=>x.hydro)/10000,waterDelta:sum(rows,x=>x.hydroDelta)/10000,
    delay:sum(rows,x=>x.delay)/10000,exposure:sum(rows,x=>x.exposure)/10000,delayPeak:peak(rows,x=>x.delay),
    imported:sum(rows,x=>x.imports)/10000,sent:sum(rows,x=>x.exports)/10000,loss:sum(rows,x=>x.loss)/10000};
}
// 在同一省区、同一小时依次改变一个条件。分省无负担的送出不冲减其他省尚未满足的用电。
const tidy=x=>abs(x)<1e-10?0:x;
const effects=['base','demand','water','delay','backup','aid','end','residual'];
const effectHead=['区域','原缺额','需求增量','水情增量','延期增量','另备减缺','互济减缺','最终缺额','闭合差'];
const effectNames=['需求变化导致缺额增量','水情变化导致缺额增量','电源延期导致缺额增量','另备电源减少缺额','新增互济减少缺额','措施联动增益','逐步归因闭合差'];
function decompose(rows,variants,plan){
  const groups=byArea(()=>[]);
  const hourly=rows.map(x=>{
    const base=pos(x.baseLoad-x.baseSupply),byLoad=pos(x.load-x.baseSupply),byWater=pos(x.load-x.baseSupply-x.hydroDelta);
    const byDelay=pos(x.load-x.baseSupply-x.hydroDelta+x.delay),byBackup=pos(x.load-x.preSupply-x.backup);
    const end=pos(x.load-x.preSupply-x.backup-x.imports+x.exports);
    const demand=byLoad-base,water=byWater-byLoad,delay=byDelay-byWater,backup=byDelay-byBackup,aid=byBackup-end;
    const residual=base+demand+water+delay-backup-aid-x.gap;
    check(abs(x.preSupply-x.baseSupply-x.hydroDelta+x.delay)<EPS&&abs(residual)<EPS&&backup>=-EPS&&aid>=-EPS&&
      abs(aid-x.imports)<EPS,'第 '+x.day+' 天 '+x.hour+' 时'+names[x.id]+'的供需变化无法配平，请重算联合情景');
    const h={id:x.id,day:x.day,hour:x.hour,base,demand,water,delay,backup,aid,end:x.gap,residual:tidy(residual)};
    groups[x.id].push(h);return h;
  });
  const roll=list=>{
    const a=Object.fromEntries(effects.map(k=>[k,tidy(sum(list,x=>x[k])/10000)]));
    a.residual=tidy(a.base+a.demand+a.water+a.delay-a.backup-a.aid-a.end);
    check(abs(a.residual)<1e-7,'逐步归因与窗口缺额不一致');return a;
  };
  const total=roll(hourly),areas=byArea(id=>roll(groups[id]));
  const {none,local,aid,joint}=variants;
  const singleLocal=none.gap-local.gap,singleAid=none.gap-aid.gap,both=none.gap-joint.gap;
  const synergy=tidy(both-singleLocal-singleAid);
  check(abs(total.end-variants[plan].gap)<1e-7&&abs(total.end+total.backup+total.aid-none.gap)<1e-7,
    '措施前后缺额未配平，请按同一套条件重算');
  return {areas,total,hourly,singleLocal,singleAid,both,synergy};
}
// 结果快照只用于说明参数状态，供需曲线始终在当前窗口重新计算。
function provenance(ctx,frame,z,round,updates,reset){
  const receipts=ctx.results?.(true)||{},linked=z.settings[58].mode==='demand',saved=ctx.get(57);
  const period=saved?.demand?.period;
  const detail=linked?'同月分省电量增幅，关闭额外温升':!period?'未传入电量变化':
    (period===frame.period?'月份一致':'月份不同')+'，需在第 58 轮明确选用';
  const state57=linked?'已承接':receipts[57]?.stale?'旧结果未用':'未承接';
  const lines=[[57,'分省月度预测',state57,(period?String(period)+' · ':'')+detail]];
  const stale=[],defaultsUsed=[];
  for(let n=58;n<=round;n++){
    const old=ctx.get(n),foreign=reset.includes(n),fresh=!!updates&&n===round;
    const type=fresh?'使用本次填写':foreign?'窗口不同，改用初值':!old?'按初值试算':receipts[n]?.stale?'参数保留，结果重算':'按原参数重算';
    if(!fresh&&receipts[n]?.stale&&n!==ctx.round)stale.push(n);
    if(!fresh&&(!old||foreign))defaultsUsed.push(n);
    const p=z.settings[n];
    const desc=n===58?modes[p.mode]:n===59?'云南来水变化 '+fmt(p.areas.yn.water)+'%':
      n===60?'窗口内核减 '+fmt(z.total.delay,4)+' 亿千瓦时':plans[p.plan];
    lines.push([n,titles[n],type,desc]);
  }
  const scope={period:frame.period,start:frame.start,days:frame.days,areas:ids.slice(),step:1,power:'万千瓦',energy:'亿千瓦时'};
  const header=['轮次','核对项','条件来源','本次计算'];
  const overview=frame.period+' · 样本第 '+frame.start+' 至 '+(frame.start+frame.days-1)+' 天 · 五省区各 '+(frame.days*24)+
    ' 小时。逐时功率用万千瓦，累计电量用亿千瓦时。';
  const notice=stale.length?'第 '+stale.join('、')+' 轮有旧结果，本次只按上表条件重算。请返回对应页面更新简报素材。':'';
  return {scope,lines,header,overview,stale,notice,defaultsUsed};
}
function calculate(frame,settings,round=61,demand=null){
  const {58:a,59:b,60:c,61:d}=settings;
  for(let k=58;k<=round;k++)verify(k,settings[k]);
  check(frame&&frame.rows?.length===frame.days*24*5&&Number.isInteger(frame.days)&&frame.days>0,'需要完整的五省区逐时样本');
  check(frame.rows.every((x,i)=>x.hour===Math.floor(i/5)%24&&x.day===frame.start+Math.floor(i/120)&&x.id===ids[i%5]),'参考日与小时必须连续，每小时按五省区顺序排列');
  if(a.mode==='demand')check(demand?.period===frame.period,'第 57 轮与保供窗口的目标月不同');
  let hours=weather(frame,a,demand);
  if(round>=59)hours=hours.map(h=>water(h,b));
  if(round>=60)hours=hours.map(h=>postpone(h,c,frame.start));
  const output=settle(hours,d||defaults(61),round===61?d.plan:'none');
  const variants={};
  if(round===61)for(const k of Object.keys(plans)){
    const z=k===d.plan?output:settle(hours,d,k);
    variants[k]=aggregate(z.rows);
  }
  const total=aggregate(output.rows),areas=byArea(id=>aggregate(part(output.rows,id)));
  const loadText=a.mode==='heat'?'升温 '+a.rise+' ℃，覆盖前 '+min(a.days,frame.days)+' 天':
    a.mode==='demand'?'按第 57 轮 '+demand.period+' 月度增幅分时分配':'负荷不追加变化';
  const labels=[loadText];
  if(round>=59)labels.push('云南来水变化 '+b.areas.yn.water+'%');
  if(round>=60)labels.push('窗口内延期影响 '+fmt(total.delay,3)+' 亿千瓦时');
  if(round===61)labels.push(plans[d.plan]);
  const source=frame.source+' · '+labels.join(' · ');
  const limits=(frame.teaching?'使用教学资料。':'使用研究包试算。')+(!frame.valid?'补强配置未通过全部原情景检验。':'')+
    '附加条件按研究假设填写。仅核对逐时参考样本，样本日不对应实际缺电日期。计回中断需求和固定送出，不将短时备用计为连续供电。'+
    (a.mode==='demand'?'月电量变化按时段分摊，不能直接解释为实际峰值变化。':'')+
    (round===61?'互济按设定顺序补缺，通道和另备电源均为增量假设。':'');
  const attribution=round===61?decompose(output.rows,variants,d.plan):null;
  return {...output,period:frame.period,start:frame.start,days:frame.days,source,limits,teaching:frame.teaching,attribution,
    total,areas,variants,demand,settings};
}
async function run(ctx,round=61,updates=null){
  const data=n=>n===round&&updates?updates:ctx.get(n);
  const first=verify(58,data(58)||defaults(58));
  const pack=await ctx.repair(first.origin==='current'?'current':undefined);
  const frame=extract(pack);
  const params={58:first},reset=[];
  for(let i=59;i<=round;i++){
    const v=data(i);
    if(v&&v.frame&&v.frame!==frame.key&&!(i===round&&updates)){
      params[i]=defaults(i);reset.push(i);
    }else params[i]=v||defaults(i);
  }
  if(updates?.frame&&updates.frame!==frame.key&&round!==58)throw Error('供需窗口已改变，请重新打开本页');
  const demand=first.mode==='demand'?demandInput(ctx,frame.period):null;
  const result=calculate(frame,params,round,demand);
  if(reset.length)result.limits='原有第 '+reset.join('、')+' 轮参数属于其他窗口，已采用初始假设。'+result.limits;
  const chain=provenance(ctx,frame,result,round,updates,reset);
  return {...result,key:frame.key,chain,scope:chain.scope};
}
async function joint(ctx){return run(ctx,61)}
// 所有表单先试算、通过校验后再写入当前页签。输入变化后暂停导出旧结果。
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const section=(title,body)=>'<section class="lr-section"><h3>'+esc(title)+'</h3>'+body+'</section>';
const paragraph=(s,warn=false)=>'<p class="'+(warn?'lr-alert':'lr-note')+'">'+esc(s)+'</p>';
const scroll=(head,body,raw=false)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+head.map(t=>'<th scope="col">'+esc(t)+'</th>').join('')+
  '</tr></thead><tbody>'+body.map(row=>'<tr>'+row.map(v=>'<td>'+(raw?v:esc(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const card=items=>'<div class="lr-cards">'+items.map(([label,value,unit])=>'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(unit)+'</small></div>').join('')+'</div>';
function formUI(n,p){
  const fields=[];
  function input(path,label,options=null,a,b,step='any',alone=false){
    const parts=path.split('.'),v=parts.reduce((x,k)=>x[k],p);
    fields.push({path:parts,number:!options});
    const attributes=' aria-label="'+esc(label)+'" name="'+path+'" required';
    const item=options?'<select'+attributes+'>'+Object.entries(options).map(([k,t])=>
      '<option value="'+esc(k)+'"'+(v===k?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>':
      '<input type="number"'+attributes+' step="'+step+'" min="'+a+'" max="'+b+'" value="'+esc(v)+'" style="min-width:6em;width:8em">';
    return alone?item:'<label>'+esc(label)+item+'</label>';
  }
  const number=(k,t,a,b,step)=>input(k,t,null,a,b,step);
  const row=(prefix,label,cols)=>cols.map(([k,title,a,b,step])=>input(prefix+k,label+' '+title,typeof a==='object'?a:null,a,b,step,true));
  const five=cols=>scroll(['省区',...cols.map(x=>x[1])],ids.map(id=>[names[id],...row('areas.'+id+'.',names[id],cols)]),true);
  const controls=body=>'<div class="lr-controls">'+body+'</div>';
  let html;
  if(n===58){
    html=controls(input('origin','逐时基准',origin)+input('mode','负荷情景',modes)+number('rise','叠加温升（℃）',0,15)+
      number('days','从首日起持续天数',1,31,1)+number('night','其他时段系数（%）',0,200)+number('shape','第 57 轮日间分配系数',.1,5))+
      paragraph('按升温试算时，12—22 时按各省系数增加负荷，其他时段再乘折算系数。天数最多取窗口长度。第 57 轮模式只使用同月的分省电量变化，按日间系数分配并归一，不重复叠加温升。')+
      five([['sensitivity','升温 1 ℃ 负荷增幅（%）',0,10]]);
  }else if(n===59){
    html=paragraph('相对窗口原水情，负数表示偏枯。水电变化比例取来水变化乘传导系数。增发受各小时原水电出力上限约束，减发不超过原出力。原情景已含的来水变化请勿重复填写。')+
      five([['water','来水变化（%）',-100,100],['elastic','来水传导系数',0,2]]);
  }else if(n===60){
    html=paragraph('每省填一批已计入基准、尚未扣除延期影响的项目。计划投产日按窗口内第几天填写。按容量乘可用率估算，逐时扣减不超过同类在用出力，不扣减水电和补强新增出力。未计入基准时请将容量填 0。')+
      five([['type','电源类别',projects],['capacity','项目容量（万千瓦）',0,10000],['rate','可用率（%）',0,100],['start','计划投产日',1,31,1],['delay','延期天数',0,365,1]]);
  }else{
    const cols=[['from','送端',names],['to','受端',names],['cap','新增上限（万千瓦）',0,5000],['quota','日额度（万千瓦时）',0,120000],['loss','损耗率（%）',0,25]];
    html=controls(input('plan','联动措施',plans)+number('start','另备电源起始小时',0,23,1)+number('end','结束小时（不含）',1,24,1))+
      paragraph('另备电源须独立于原配置，假设每天在选定时段可持续供应。互济仅用新增通道，先留本省负荷和备用，受端只补当小时缺口。日额度自 0 时起按送出量扣减，通道按行序执行，不转送。')+
      five([['backup','另备电源有效出力（万千瓦）',0,5000]])+
      scroll(['顺序',...cols.map(x=>x[1])],p.lines.map((_,i)=>[i+1,...row('lines.'+i+'.','通道 '+(i+1),cols)]),true);
  }
  return {html,fields};
}
function readForm(form,fields,n){
  const value=defaults(n);
  for(const {path,number} of fields){
    const el=form.elements.namedItem(path.join('.'));
    check(el&&el.value!=='','请填全所有条件，暂不启用的容量可填 0');
    const target=path.slice(0,-1).reduce((x,k)=>x[k],value);
    target[path.at(-1)]=number?Number(el.value):el.value;
  }
  return verify(n,value);
}
const metric=(name,value,unit)=>({name,value,unit});
function effectsReport(a,plan){
  const row=(name,o)=>[name,...effects.map(k=>o[k])];
  const lines=[...ids.map(id=>row(names[id],a.areas[id])),row('区域合计',a.total)];
  const t=a.total;
  const metrics=[t.demand,t.water,t.delay,t.backup,t.aid,a.synergy,t.residual].map((v,i)=>metric(effectNames[i],v,'亿千瓦时'));
  const detail='按“'+plans[plan]+'”逐小时核算。原缺额加需求、水情、延期三项增量，再扣除另备和互济减少量，得到最终缺额。正增量表示缺额扩大。调整顺序会改变各项分摊。';
  const link='两类措施共同使用减少 '+fmt(a.both,6)+' 亿千瓦时，减去单用另备电源的 '+fmt(a.singleLocal,6)+' 和单用互济的 '+fmt(a.singleAid,6)+
    '，联动增益为 '+fmt(a.synergy,6)+' 亿千瓦时。联动增益单独比较，不再计入上表。';
  const html=section('从原窗口到最终缺额（亿千瓦时）',paragraph(detail)+
    scroll(effectHead,lines.map(r=>r.map(x=>finite(x)?fmt(x,6):x)))+paragraph(link));
  const csv=[[],['逐步归因（亿千瓦时）'],[detail],effectHead,...lines,[link],
    ['单用另备减缺','单用互济减缺','两者并用减缺','措施联动增益'],[a.singleLocal,a.singleAid,a.both,a.synergy],
    [],['分省逐时归因（万千瓦时）'],['样本日','小时',...effectHead],...a.hourly.map(x=>[x.day,x.hour,...row(names[x.id],x)])];
  return {html,csv,metrics};
}
function output(n,z){
  const {areas,total:t,settings:s}=z;
  let summary,metrics,html='',head,body;
  if(n===58){
    summary='五省区窗口用电量变化 '+diff(t.load-t.baseLoad)+' 亿千瓦时，区域同时最高负荷变化 '+diff(t.loadPeak-t.basePeak)+' 万千瓦，情景峰值出现在'+at(t.peakTime)+'。';
    metrics=[metric('窗口用电量',t.load,'亿千瓦时'),metric('窗口用电量变化',t.load-t.baseLoad,'亿千瓦时'),metric('区域同时最高负荷',t.loadPeak,'万千瓦'),metric('同时峰值变化',t.loadPeak-t.basePeak,'万千瓦')];
    if(z.demand){
      html+=section('第 57 轮同月用电量与窗口换算',scroll(['省区','基准月电量（亿千瓦时）','情景月电量（亿千瓦时）','传入增幅（%）','窗口电量增幅（%）','窗口峰值变化（%）'],ids.map(id=>{
        const a=areas[id];return [names[id],fmt(z.demand.base?.[id]),fmt(z.demand.adjusted?.[id]),fmt(z.demand.pct[id],3),fmt((a.load/a.baseLoad-1)*100,3),fmt((a.loadPeak/a.basePeak-1)*100,3)];
      }))+paragraph('仅用相对增幅修正当前样本。月度电量和本窗口用电量覆盖的时长不同，不能相加。'));
    }
    head=['省区','基准用电量（亿千瓦时）','情景用电量（亿千瓦时）','变化（亿千瓦时）','基准峰值（万千瓦）','情景峰值（万千瓦）','情景峰值时刻'];
    body=ids.map(id=>{const x=areas[id];return [names[id],x.baseLoad,x.load,x.load-x.baseLoad,x.basePeak,x.loadPeak,at(x.peakTime)]});
  }else if(n===59){
    summary='窗口水电量由 '+fmt(t.water)+' 亿千瓦时变为 '+fmt(t.water+t.waterDelta)+' 亿千瓦时，其中云南变化 '+diff(areas.yn.waterDelta)+' 亿千瓦时。';
    metrics=[metric('基准水电量',t.water,'亿千瓦时'),metric('水电量变化',t.waterDelta,'亿千瓦时'),metric('云南水电量变化',areas.yn.waterDelta,'亿千瓦时')];
    head=['省区','基准水电量（亿千瓦时）','变化（亿千瓦时）','情景水电量（亿千瓦时）','最大小时减发（万千瓦）','最大小时增发（万千瓦）','增发受限小时'];
    body=ids.map(id=>{const x=areas[id],h=part(z.rows,id),p=s[59].areas[id];
      return [names[id],x.water,x.waterDelta,x.water+x.waterDelta,peak(h,v=>-v.hydroDelta),peak(h,v=>v.hydroDelta),h.filter(v=>v.hydro*p.water*p.elastic/100>v.hydroDelta+EPS).length]});
  }else if(n===60){
    summary='按项目可用率测算，窗口内延期涉及 '+fmt(t.exposure,3)+' 亿千瓦时，按同类出力逐时核减 '+fmt(t.delay,3)+' 亿千瓦时。';
    metrics=[metric('延期项目可用电量',t.exposure,'亿千瓦时'),metric('实际核减的模拟电量',t.delay,'亿千瓦时')];
    head=['省区','电源类别','按可用率折算（万千瓦）','重叠小时','最大小时核减（万千瓦）','可用电量（亿千瓦时）','核减电量（亿千瓦时）'];
    body=ids.map(id=>{const x=areas[id],p=s[60].areas[id];
      return [names[id],projects[p.type],p.capacity*p.rate/100,part(z.rows,id).filter(h=>h.exposure>EPS).length,x.delayPeak,x.exposure,x.delay]});
  }else{
    const a=z.variants.none;
    summary=plans[s[61].plan]+'时，五省区未满足电量为 '+fmt(t.gap,3)+' 亿千瓦时，较不追加措施减少 '+fmt(a.gap-t.gap,3)+' 亿千瓦时。新增互济受入 '+fmt(t.imported,4)+' 亿千瓦时。';
    metrics=[metric('措施前未满足电量',a.gap,'亿千瓦时'),metric('减少未满足电量',a.gap-t.gap,'亿千瓦时'),metric('增量送出',t.sent,'亿千瓦时'),metric('增量受入',t.imported,'亿千瓦时'),metric('新增网损',t.loss,'亿千瓦时')];
    head=['措施','未满足电量（亿千瓦时）','减少缺额（亿千瓦时）','最大缺口（万千瓦）','缺口小时','互济送出（亿千瓦时）','受端收到（亿千瓦时）','损耗（亿千瓦时）'];
    body=Object.entries(z.variants).map(([k,x])=>[plans[k],x.gap,a.gap-x.gap,x.gapPeak,x.gapHours,x.sent,x.imported,x.loss]);
    html+=section('选定措施下的新增互济',scroll(['方向','发生小时','最大送出（万千瓦）','送出（亿千瓦时）','收到（亿千瓦时）','损耗（亿千瓦时）'],s[61].lines.map(l=>{
      const rows=l.cap&&l.quota?z.flows.filter(x=>x.from===l.from&&x.to===l.to):[];
      return [names[l.from]+' → '+names[l.to],rows.length,fmt(peak(rows,x=>x.sent)),...['sent','received','loss'].map(k=>fmt(sum(rows,x=>x[k])/10000,5))];
    }))+paragraph('无外送记录时请核对送端余量、受端同小时缺额、送电顺序与日额度。新增互济单独比较，原有协议已在基准中计算。'));
  }
  metrics.push(metric('原窗口未满足电量',t.baseGap,'亿千瓦时'),metric('未满足电量',t.gap,'亿千瓦时'),metric('最大缺口',t.gapPeak,'万千瓦'),metric('缺口小时',t.gapHours,'小时'),metric('最大备用不足',t.reserveGap,'万千瓦'));
  const extra=n===61?effectsReport(z.attribution,s[61].plan):null;
  if(extra){metrics.push(...extra.metrics);html=extra.html+html}
  const resultTable=scroll(head,body.map(r=>r.map(v=>typeof v==='number'?fmt(v,4):v)));
  const periodHead=['范围','未满足电量（亿千瓦时）','较原窗口变化（亿千瓦时）','最大缺口（万千瓦）','最大缺口时刻','缺口小时','最大备用不足（万千瓦）'];
  const line=(name,r)=>[name,r.gap,r.gap-r.baseGap,r.gapPeak,at(r.worst),r.gapHours,r.reserveGap];
  const summaryRows=[...ids.map(id=>line(names[id],areas[id])),line('区域同时',t)];
  const daily=Array.from({length:z.days},(_,i)=>line('样本第 '+(i+z.start)+' 天',aggregate(z.rows.filter(x=>x.day===i+z.start))));
  const display=list=>list.map(row=>row.map((v,i)=>typeof v==='number'&&i!==5?fmt(v,3):v));
  const peakHour=regional(z.rows).sort((a,b)=>b.gap-a.gap).slice(0,12).filter(x=>x.gap>EPS);
  const result=card([['窗口用电量',fmt(t.load),'亿千瓦时'],['同时最高负荷',fmt(t.loadPeak),'万千瓦'],['未满足电量',fmt(t.gap,3),'亿千瓦时'],['最大缺口',fmt(t.gapPeak),'万千瓦']])+
    section(n===61?'四类保供措施比较':'分省影响核对',paragraph(summary)+resultTable)+html+
    section('缺口和备用分开核对',paragraph('原窗口已存在 '+fmt(t.baseGap,3)+' 亿千瓦时的未满足电量。本次情景较原窗口变化 '+diff(t.gap-t.baseGap)+' 亿千瓦时。')+scroll(periodHead,display(summaryRows))+paragraph('缺口包括尚未满足的固定送出需求。区域按同一时刻各省缺口求和，不用无法送达的异地余量抵扣。备用不足仅计满足负荷后未留足的备用。')+
      '<details><summary>逐日汇总与缺口最大的 12 个小时</summary>'+scroll(periodHead,display(daily))+
      (peakHour.length?scroll(['时刻','区域缺口（万千瓦）',...ids.map(id=>names[id]+'缺口（万千瓦）')],peakHour.map(h=>[at(h),fmt(h.gap),...z.rows.filter(x=>x.day===h.day&&x.hour===h.hour).map(x=>fmt(x.gap))])):paragraph('无缺口小时。'))+'</details>');
  const values=[['参考日','小时','地区','基准负荷','基准可供','情景负荷','基准水电','水电变化','延期核减','另备能力','互济进口','互济送出','送端网损','情景可供','缺口','所需备用','备用不足','留备后余量','可核煤电出力'],
    ...z.rows.map(x=>[x.day,x.hour,names[x.id],x.baseLoad,x.baseSupply,x.load,x.hydro,x.hydroDelta,x.delay,x.backup,x.imports,x.exports,x.loss,x.supply,x.gap,x.reserve,x.reserveGap,x.surplus,x.coal])];
  const csv=[[titles[n],z.period],[z.source],[z.limits],[summary],...Object.entries(s).map(([k,v])=>['第 '+k+' 轮条件',JSON.stringify(v)]),
    ...(z.demand?[['第 57 轮月电量条件',JSON.stringify(z.demand)]]:[]),[],head,...body,[],periodHead,...summaryRows,...daily,[],
    ['各省逐时分解，功率均为万千瓦，互济仅列增量'],...values];
  if(n===61)csv.push([],['参考日','小时','送端','受端','送出（万千瓦）','到达（万千瓦）','网损（万千瓦）'],...z.flows.map(v=>[v.day,v.hour,names[v.from],names[v.to],v.sent,v.received,v.loss]));
  if(z.chain)csv.push([],['窗口与来源'],[z.chain.overview],z.chain.header,...z.chain.lines,...(z.chain.notice?[[z.chain.notice]]:[]));
  if(extra)csv.push(...extra.csv);
  return {html:result,csv,record:{title:titles[n],summary,source:z.source,limits:z.limits,metrics}};
}
async function mount(host,ctx){
  const n=ctx.round;
  check(n>=58&&n<=61,'请选择供需研判专题');
  const link=(k,t)=>ctx.link(k,t);
  let ticket=0;
  async function draw(input=null,notice=''){
    const job=++ticket;
    const current=()=>ticket===job&&host.isConnected!==false;
    try{
      const z=await run(ctx,n,input);
      if(!current())return;
      const p=z.settings[n],ui=formUI(n,p),result=output(n,z);
      const related=[57,58,59,60].filter(k=>k<n).map(k=>link(k,k===57?'查看第 57 轮月度情景':titles[k])).join('');
      const trace=z.chain;
      const next=n===61?link(65,'继续核对电碳影响'):link(n+1,'继续核对'+titles[n+1]);
      host.innerHTML=section('同一窗口逐项试算',paragraph(z.source)+paragraph(z.limits,true)+
        '<details'+(trace.notice?' open':'')+'><summary>核对此次采用的上游条件</summary>'+
        paragraph(trace.overview)+scroll(trace.header,trace.lines)+(trace.notice?paragraph(trace.notice,true):'')+'</details>'+
        '<div class="lr-actions">'+related+next+link(49,'整理简报')+'</div>')+
        '<form class="lr-section" data-aq-form><h3>'+titles[n]+'条件</h3>'+ui.html+
        '<div class="lr-actions"><button class="lr-primary" type="submit">按本页条件重算</button>'+
        (n===58?'<button type="button" data-aq-inherit>取第 57 轮同月增幅重算</button>':'')+
        '<button type="button" data-aq-reset>恢复本页初值</button><button type="button" data-aq-csv>导出条件及逐时核对表</button></div>'+
        '<p class="lr-note" data-aq-msg role="status" aria-live="polite"></p></form><div data-aq-result>'+result.html+'</div>';
      const form=host.querySelector('[data-aq-form]'),btn=host.querySelector('[data-aq-csv]'),box=host.querySelector('[data-aq-result]');
      const say=(t,bad=false)=>{const node=host.querySelector('[data-aq-msg]');node.textContent=t;node.className=bad?'lr-alert':'lr-note'};
      const mark=()=>{ctx.editing?.(true);btn.disabled=true;box.hidden=true;say('条件有变化，请重算。工作台仍保留上次通过核对的结果。',true)};
      form.oninput=form.onchange=mark;
      if(n===58){
        const carry=host.querySelector('[data-aq-inherit]');
        if(carry)carry.onclick=()=>{
          try{
            const p=readForm(form,ui.fields,n);p.mode='demand';
            return draw(p,'已取同月增幅，未重复施加升温。');
          }catch(err){mark();say(err.message,true)}
        };
      }
      form.onsubmit=e=>{
        e.preventDefault();
        try{
          const next=readForm(form,ui.fields,n);
          return draw(n===58?next:{...next,frame:z.key},'已按本页条件重算。');
        }catch(err){mark();say(err.message,true)}
      };
      btn.onclick=()=>{if(current()&&!btn.disabled)ctx.csv(titles[n]+'_'+z.period+'.csv',result.csv)};
      host.querySelector('[data-aq-reset]').onclick=()=>draw(defaults(n),'本页已恢复初值。');
      ctx.set(n,n===58?p:{...p,frame:z.key});
      ctx.publish(n,result.record);if(input)ctx.editing?.(false);
      say(notice+'结果已加入简报素材。若需保存，请纳入研究包。');
    }catch(err){
      if(!current())return;
      if(input&&host.querySelector('[data-aq-msg]')&&host.querySelector('[data-aq-form]')?.elements){
        const msg=host.querySelector('[data-aq-msg]');msg.textContent=err.message;msg.className='lr-alert';
        host.querySelector('[data-aq-reset]').onclick=()=>draw(defaults(n),'本页已恢复初值。');
        host.querySelector('[data-aq-csv]').disabled=true;host.querySelector('[data-aq-result]').hidden=true;
        return;
      }
      host.innerHTML=paragraph(err.message,true)+'<div class="lr-actions">'+link(57,'查看同月电量')+link(58,'核对负荷与窗口')+
        '<a href="#load/risk/repair">核对补强方案</a><button type="button" data-aq-reset>恢复本页初值</button></div>';
      const reset=host.querySelector('[data-aq-reset]');if(reset)reset.onclick=()=>draw(defaults(n),'本页已恢复初值。');
    }
  }
  return draw();
}
const api={mount,joint,defaults,verify,extract,demandInput,calculate,settle,aggregate,decompose,provenance,output};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabStageAdequacy=api;
})(typeof window==='object'?window:globalThis);
