/* 电力碳排放、可替代煤电量和日内调节。只使用本地归档及同一研究窗口内的逐时输入。 */
(function(root){
'use strict';
const areas={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const ids=Object.keys(areas),places={...areas,out:'区外'},codes={gd:44,gx:45,yn:53,gz:52,hn:46};
const resources={ai:'数据中心可移任务',industry:'工业可移工序',ev:'充换电设施',hvac:'楼宇预冷',battery:'用户侧储能'};
const kinds=Object.keys(resources),sources={import:'增购省外电力',solar:'午间新增光伏',gas:'本地气电增发'};
const EPS=1e-7,{min,max,abs}=Math;
const sum=(xs,f=x=>x)=>xs.reduce((v,x)=>v+f(x),0);
const peak=(xs,f=x=>x)=>max(...xs.map(f));
const obj=(keys,f)=>Object.fromEntries(keys.map(k=>[k,f(k)]));
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
const same=(a,b)=>abs(a-b)<=EPS;
function number(v,name,lo=0,hi=1e6,integer=false){
  check(Number.isFinite(v)&&v>=lo&&v<=hi&&(!integer||Number.isInteger(v)),name+'应在 '+lo+' 至 '+hi+' 之间'+(integer?'，请填整数':''));
  return v;
}
const pct=(v,k)=>number(v,k,0,100)/100;
const factor=(v,k)=>number(v,k,0,3000);
const pickKey=(value,opts,label)=>{check(typeof value==='string'&&Object.hasOwn(opts,value),'请核对'+label);return value};
const clean=x=>abs(x)<EPS?0:x;
// 发电量单位为亿千瓦时，因子为克二氧化碳/千瓦时，结果为万吨二氧化碳。
function generation(data,period){
  const mode=typeof period==='string'&&period.length===4?'yearly':'monthly';
  const table=data?.frequencies?.[mode],index=table?.periods.indexOf(period);
  check(data?.unit==='亿千瓦时'&&index>=0,'缺少所选统计期或发电量单位不一致');
  return obj(ids,id=>{
    const take=k=>number(table.metrics[k]?.[codes[id]]?.[index],areas[id]+'发电分项 '+k);
    const total=take('total'),coal=take('coalpower'),zero=take('wind')+take('solar')+take('hydro')+take('nuclear');
    check(total>0&&total+EPS>=coal+zero,areas[id]+'发电分项与合计不一致');
    return {total,coal,zero,other:max(0,total-coal-zero)};
  });
}
function periods(data){
  const list=['yearly','monthly'].flatMap(f=>[...(data?.frequencies?.[f]?.periods||[])].reverse());
  return list.filter(period=>{try{generation(data,period);return true}catch{return false}});
}
function defaults44(period){
  const months=period.length===4?12:1;
  return {period,coal:820,other:410,lossOwner:'receiver',
    routes:[['yn','gd',100,5],['gz','gd',35,4],['yn','gx',18,3],['gd','hn',4,3]].map(([from,to,e,loss])=>
      ({from,to,energy:e*months,loss,mode:'mean',ef:300}))};
}
function carbon(data,p){
  const mix=generation(data,p.period);
  const coal=factor(p.coal,'煤电排放因子'),other=factor(p.other,'未分项平均因子');
  check(['sender','receiver'].includes(p.lossOwner),'请选择线损排放承担方');
  check(Array.isArray(p.routes)&&p.routes.length<=15,'单期最多 15 对送受关系');
  const zones=obj(ids,id=>{
    const g=mix[id],produced=(coal*g.coal+other*g.other)/100;
    return {...g,id,produced,prodEF:produced*100/g.total,sent:0,received:0,credit:0,imported:0};
  });
  const seen=new Set();
  const lines=p.routes.map((v,i)=>{
    const name='第 '+(i+1)+' 笔';
    const from=pickKey(v.from,places,'送端地区'),to=pickKey(v.to,places,'受端地区');
    check(from!==to,name+'送受端不能相同');
    const key=[from,to].sort().join('-');
    check(!seen.has(key),name+'与已有送受关系重复，请先按同一方向净额合并');
    seen.add(key);
    const sent=number(v.energy,name+'送出电量'),loss=number(v.loss,name+'线损率',0,99.99)/100;
    check(v.mode==='manual'||(v.mode==='mean'&&from!=='out'),name+'区外送入须手填来源因子，省间请选择有效归属方式');
    const ef=v.mode==='manual'?factor(v.ef,name+'来源因子'):zones[from].prodEF;
    const received=sent*(1-loss);
    // 同一笔排放一端扣、一端加。受端承担损耗时包含损失电量对应的排放。
    const emission=(p.lossOwner==='receiver'?sent:received)*ef/100;
    if(zones[from]){zones[from].sent+=sent;zones[from].credit+=emission}
    if(zones[to]){zones[to].received+=received;zones[to].imported+=emission}
    return {from,to,sent,received,loss:sent-received,ef,emission,mode:v.mode,deliveryEF:received?emission*100/received:null};
  });
  const rows=Object.values(zones);
  for(const z of rows){
    check(z.sent<=z.total+EPS,areas[z.id]+'送出电量超过本地发电量，不支持经本省转送');
    check(z.credit<=z.produced+EPS,areas[z.id]+'外送划出排放超过本地排放，请核实来源因子');
    z.use=clean(z.total-z.sent+z.received);z.consumed=clean(z.produced-z.credit+z.imported);
    check(z.use>EPS||z.consumed<=EPS,areas[z.id]+'已无平衡用电量但尚有排放归属，请核对外送因子');
    z.useEF=z.use>0?z.consumed*100/z.use:null;
  }
  const all=obj(['total','produced','use','consumed','other','coal','zero','imported','credit'],k=>sum(rows,z=>z[k]));
  all.prodEF=all.produced*100/all.total;all.useEF=all.use>0?all.consumed*100/all.use:null;
  all.loss=sum(lines,x=>x.from!=='out'&&x.to!=='out'?x.loss:0);
  all.external=sum(lines,x=>x.from==='out'?x.emission:x.to==='out'?-x.emission:0);
  const externalE=sum(lines,x=>x.from==='out'?x.received:x.to==='out'?-x.sent:0);
  check(same(all.use,all.total+externalE-all.loss)&&same(all.consumed,all.produced+all.external),'跨省电量或排放未配平');
  return {zones,lines,rows,all};
}
// 从补强页提取同一方案、同一省区的原始小时。只叠加一次已选补强量，已有中断负荷继续单列。
function windowData(q,id,phase){
  check(q?.reports?.length&&q?.w&&ids.includes(q.s?.area),'未获取分省补强结果');
  const y=q.reports.find(x=>x.c.id===id);
  check(y,'所选情景不在本次补强结果中');
  check(phase==='before'||phase==='after','请选择补强前或补强后');
  const changed=phase==='after',w=q.w,z=y.m.local.z;
  check(y.m.local.h.length===24*w.days&&y.a.hourly.length===24*w.days,'补强结果的小时数与连续窗口不一致');
  const rows=y.a.hourly.map((a,i)=>{
    const h=y.m.local.h[i],net=changed?a.back-a.shift:0,added=changed?a.coal+a.gas+a.store:0;
    const gap=changed?a.after:a.before,loss=h.loss,load=h.adjusted+net;
    const spill=max(0,h.spill+added-net-h.missing);
    const margin=h.margin+added-net*(1+z.reserve);
    const gas=h.gas+(changed?a.gas:0),coal=h.coal+(changed?a.coal:0);
    const thermalReserve=max(0,h.margin-h.spill+h.missing+h.reserve);
    const record={day:w.start+a.day-1,hour:a.hour,coal,gas,load,gap,loss,physical:max(0,gap-loss),spill,margin,
      region:changed?a.region:a.regional,reserve:z.reserve,gasSpace:max(0,z.gasP-gas-thermalReserve)};
    for(const [k,v] of Object.entries(record))check(Number.isFinite(v)&&(k==='margin'||v>=-EPS),'第 '+(i+1)+' 小时缺少有效字段 '+k);
    check(record.hour===i%24&&record.day===w.start+Math.floor(i/24),'逐时资料顺序不符');
    return record;
  });
  return {rows,ym:w.ym,area:q.s.area,scenario:y.c.label,id,label:q.label,phase,gasDay:z.gasE,gasUse:w.gasUse,
    valid:!changed||y.a.ok,all:!changed||q.selected.ok,example:q.example,cut:q.cut};
}
const dayList=rows=>[...new Set(rows.map(x=>x.day))];
function checkHours(w){
  check(Array.isArray(w?.rows)&&w.rows.length&&w.rows.length%24===0,'需完整的逐日逐时资料');
  for(let i=0;i<w.rows.length;i++){
    const x=w.rows[i];
    check(x.hour===i%24&&x.day===w.rows[0].day+Math.floor(i/24),'请核对时段连续性');
    for(const k of ['gap','physical','spill','region','coal','gas','load','reserve','loss'])number(x[k],k);
    check(Number.isFinite(x.margin)&&x.region+EPS>=x.gap&&same(x.gap,x.physical+x.loss),'逐时缺口与分省口径不一致');
  }
}
function defaults45(){
  return {type:'import',coal:820,ef:130,loss:4,power:500,daily:1.2,start:0,end:24,floor:30,gasVolume:1300,gasFlow:90,guard:'both'};
}
function substitution(w,p){
  checkHours(w);
  pickKey(p.type,sources,'新增电源');
  const thermal=p.type==='gas',outside=p.type==='import';
  const coalEF=factor(p.coal,'煤电排放因子'),ef=factor(p.ef,'新增电源排放因子');
  const ratio=outside?1-number(p.loss,'线损率',0,99.99)/100:1;
  const power=number(p.power,'新增送端或本地功率'),floor=pct(p.floor,'煤电最低保留比例');
  const energy=number(p.daily,'日供给电量上限')*1e4*ratio;
  number(p.start,'可用起点',0,23,true);number(p.end,'可用终点',1,24,true);
  check(p.start<p.end,'请填写同一日内的起止小时');
  check(['both','load'].includes(p.guard),'请核对备用要求');
  if(thermal){
    number(w.gasUse,'发电气耗',.01,1);number(w.gasDay,'日电量上限');
    number(p.gasVolume,'新增日气量');number(p.gasFlow,'新增小时供气上限');
  }
  const details=[],days=[];
  for(const day of dayList(w.rows)){
    const hours=w.rows.filter(h=>h.day===day).map(x=>{
      const online=x.hour>=p.start&&x.hour<p.end;
      const capacity=online?min(power*ratio,thermal?min(number(x.gasSpace,'剩余气电出力'),p.gasFlow/w.gasUse):Infinity):0;
      return {...x,capacity,fill:0,hold:0,swap:0};
    });
    const limit=thermal?min(energy,p.gasVolume/w.gasUse,max(0,w.gasDay-sum(hours,h=>h.gas))):energy;
    let free=limit;
    // 先补缺口。仅在有剩余同小时能力且日供给额度未用尽时，才可替代煤电。
    for(const h of [...hours].sort((l,r)=>r.physical-l.physical)){
      h.fill=min(h.capacity,h.physical,free);free-=h.fill;
    }
    if(p.guard==='both')for(const h of [...hours].sort((l,r)=>l.margin-r.margin)){
      h.hold=min(h.capacity-h.fill,max(0,-h.margin-h.fill),free);free-=h.hold;
    }
    for(const h of [...hours].sort((l,r)=>r.coal-l.coal)){
      const room=max(0,h.capacity-h.fill-h.hold);
      h.swap=h.loss>EPS?0:min(h.coal*(1-floor),room,free);
      free-=h.swap;
    }
    for(const h of hours){
      h.after=max(0,h.gap-h.fill);h.regionAfter=max(0,h.region-h.fill);
      h.sent=(h.fill+h.swap)/ratio;
      h.cut=h.swap*coalEF/1e5;h.extra=h.sent*ef/1e5;h.net=h.cut-h.extra;
      check(h.fill+h.swap+h.hold<=h.capacity+EPS&&h.swap<=h.coal+EPS&&h.after+EPS>=h.loss,'替代量超过当小时允许值');
      details.push(h);
    }
    days.push({day,limit,free,...obj(['fill','hold','swap','sent','cut','extra','net'],k=>sum(hours,z=>z[k])),
      peak:peak(hours,z=>z.gap),after:peak(hours,z=>z.after)});
    check(free>=-EPS&&same(limit-free,sum(hours,h=>h.fill+h.hold+h.swap)),'日供给额度核对不一致');
  }
  const total=obj(['fill','hold','swap','sent','cut','extra','net','coal','gap','after'],k=>sum(details,x=>x[k]));
  return {details,days,total,ratio,threshold:total.sent>EPS?total.swap*coalEF/total.sent:null,
    direct:total.cut-(outside?0:total.extra),sameLoad:total.swap*(coalEF-ef/ratio)/1e5,
    peak:peak(details,x=>x.gap),after:peak(details,x=>x.after),regional:peak(details,x=>x.region),regionalAfter:peak(details,x=>x.regionAfter)};
}
function defaults46(){
  return {day:'auto',start:18,end:22,back:12,finish:14,efficiency:90,extra:0,
    groups:kinds.map((k,i)=>({id:k,capacity:[70,110,90,60,80][i],occupied:[10,25,15,10,15][i],
      rate:[70,80,75,65,90][i],duration:[3,4,3,2,4][i]}))};
}
// 每日为独立样本，资源在两个时段内分别采用平稳功率。用户侧储能先充后放，不借用上一轮储能。
function flexibility(w,p){
  checkHours(w);
  number(p.start,'顶峰时段起点',0,23,true);number(p.end,'顶峰时段终点',1,24,true);
  number(p.back,'调峰时段起点',0,23,true);number(p.finish,'调峰时段终点',1,24,true);
  check(p.back<p.finish&&p.finish<=p.start&&p.start<p.end,'需要同日先移入再移出，两个时段不可重叠');
  const H=p.end-p.start,B=p.finish-p.back,eta=number(p.efficiency,'储能往返效率',1,100)/100;
  const extra=number(p.extra,'调峰时段额外可用电源');
  check(Array.isArray(p.groups)&&p.groups.length===kinds.length,'请填写五类资源');
  const groups=p.groups.map((g,i)=>{
    check(g.id===kinds[i],'资源类别重复或不一致');
    const cap=number(g.capacity,'登记容量'),held=number(g.occupied,'已调用或重复容量',0,cap);
    const valid=(cap-held)*pct(g.rate,'可兑现比例'),hours=number(g.duration,'可调时长',0,24);
    const efficiency=g.id==='battery'?eta:1;
    const release=min(valid*H,valid*hours,valid*B*efficiency);
    return {...g,valid,release,intake:release/efficiency,up:release/H,down:release/(B*efficiency)};
  });
  const up=sum(groups,g=>g.up),down=sum(groups,g=>g.down);
  const days=dayList(w.rows).map(day=>{
    const hours=w.rows.filter(h=>h.day===day);
    const original=peak(hours,h=>h.load),atPeak=hours.slice(p.start,p.end),atValley=hours.slice(p.back,p.finish);
    const room=min(...atValley.map(h=>h.loss>EPS?0:max(0,min(
      original-h.load,h.spill+extra-h.physical,(h.margin+extra)/(1+h.reserve)))));
    const need=min(...atPeak.map(x=>x.load));
    const feasible=down>EPS&&need+EPS>=up&&atValley.every(h=>h.loss<=EPS&&original-h.load+EPS>=down);
    const required=feasible?max(0,...atValley.map(h=>max(down+h.physical-h.spill,down*(1+h.reserve)-h.margin))):null;
    const ratio=up>EPS&&down>EPS?min(1,need/up,room/down):0;
    const out=up*ratio,back=down*ratio;
    const details=hours.map(h=>{
      const high=h.hour>=p.start&&h.hour<p.end,low=h.hour>=p.back&&h.hour<p.finish;
      const add=low?extra:0,withdraw=high?out:0,restore=low?back:0;
      const before=h.loss+max(0,h.physical-add);
      const gap=h.loss+max(0,h.physical-h.spill-add-withdraw+restore);
      const demand=h.load-withdraw+restore;
      check(demand>=-EPS&&gap<=before+EPS&&demand<=original+EPS,'回补过量，出现新增缺口或新高峰');
      return {...h,withdraw,restore,add,demand,before,after:gap,regionAfter:h.region+gap-h.gap};
    });
    const supplied=sum(details,h=>h.gap-h.before),effect=sum(details,h=>h.before-h.after);
    const maxAt=f=>peak(details,f);
    return {day,room,ratio,required,out,back,details,supplied,effect,original,peak:maxAt(h=>h.demand),
      beforeGap:maxAt(h=>h.before),afterGap:maxAt(h=>h.after),regionalBefore:maxAt(h=>h.region+h.before-h.gap),
      regionalAfter:maxAt(h=>h.regionAfter),beforeE:sum(details,h=>h.before),afterE:sum(details,h=>h.after)};
  });
  const active=p.day==='auto'?[...days].sort((a,b)=>b.effect-a.effect||b.ratio-a.ratio||b.room-a.room)[0]:
    days.find(d=>String(d.day)===String(p.day));
  check(active,'请选择当前窗口中的样本日');
  const actions=groups.map(g=>({...g,peak:g.up*active.ratio,valley:g.down*active.ratio,
    output:g.release*active.ratio,input:g.intake*active.ratio}));
  const loss=sum(actions,g=>g.input-g.output);
  check(same(loss,active.back*B-active.out*H)&&same(active.beforeE-active.afterE,active.effect),'资源转移或储能损耗未配平');
  return {up,down,days,active,actions,loss,H,B,declared:sum(groups,g=>g.capacity),valid:sum(groups,g=>g.valid)};
}
const fmt=(v,n=2)=>Number.isFinite(v)?(abs(v)<.5*10**-n?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const hour=h=>String(h).padStart(2,'0')+' 时';
const rounded=v=>Number.isFinite(v)?+v.toFixed(6):null;
const metric=(name,value,unit)=>({name,value:rounded(value),unit});
const styles='<style>.lc-stage .lc-raw input,.lc-stage .lc-raw select{min-width:6em;max-width:9em;width:100%;box-sizing:border-box}.lc-stage .lc-raw input[type=number]{text-align:right}.lc-stage .lc-raw td{padding:5px 8px}.lc-stage .lc-raw th{white-space:nowrap}.lc-stage .lc-band{display:flex;overflow:hidden;height:13px;border-radius:4px;background:#e6eef2;margin:8px 0}.lc-stage .lc-band i{display:block}.lc-stage .lc-range{min-width:0;margin:12px 0}.lc-stage .lc-switch{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.lc-stage .lc-range svg{width:100%;height:auto;max-height:260px;display:block}.lc-stage [data-lc-status]:empty{display:none}.lc-stage .lr-grid label input,.lc-stage .lr-grid label select{max-width:100%;min-width:0}.lc-stage .lc-table tbody tr:last-child td{border-bottom:0}.lc-stage .lc-small{font-weight:400;font-size:13px}.lc-stage h4{margin-top:18px}.lc-stage .lc-swatch{width:10px;height:10px;display:inline-block;border-radius:2px;margin:0 5px 0 14px}</style>';
function ui(ctx){
  const esc=x=>ctx.esc(String(x??''));
  const field=(key,label,val,lo=0,hi=1e6,step='any')=>'<label>'+esc(label)+'<input required type="number" name="'+key+'" min="'+lo+'" max="'+hi+'" step="'+step+'" value="'+esc(val)+'"></label>';
  const choice=(key,label,options,value)=>'<label>'+esc(label)+'<select name="'+key+'">'+Object.entries(options).map(([k,t])=>
    '<option value="'+esc(k)+'"'+(String(value)===k?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
  const btn=(key,label,primary=false)=>'<button type="button" data-lc="'+key+'"'+(primary?' class="lr-primary"':'')+'>'+esc(label)+'</button>';
  const note=s=>'<p class="lr-note">'+s+'</p>';
  const block=(title,s)=>'<section class="lr-section"><h3>'+esc(title)+'</h3>'+s+'</section>';
  const line=html=>'<div class="lr-actions">'+html+'</div>';
  const grid=html=>'<div class="lr-grid">'+html+'</div>';
  const fold=(title,html)=>'<details><summary>'+esc(title)+'</summary>'+html+'</details>';
  const table=(header,rows,raw=false)=>'<div class="lr-scroll" tabindex="0"><table class="'+(raw?'lc-raw':'lc-table')+'"><thead><tr>'+
    header.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+
    row.map(x=>'<td>'+(raw?x:esc(x))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
  const cards=items=>'<div class="lr-cards">'+items.map(([k,v,u])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong><span>'+esc(u)+'</span></div>').join('')+'</div>';
  const run=label=>line('<button type="submit" class="lr-primary">'+esc(label)+'</button>'+btn('download','导出核对表')+btn('reset','恢复教学参数'));
  return {esc,field,choice,btn,note,block,line,grid,fold,table,cards,run};
}
function chart(values,before,after,left,right){
  const top=max(1,peak(values,x=>max(x[before],x[after]))),y=n=>(151-132*n/top).toFixed(2),x=h=>43+27*h;
  const path=k=>values.map((v,h)=>x(h)+','+y(v[k])).join(' ');
  return '<div class="lc-range"><svg viewBox="0 0 686 181" role="img" aria-label="逐时曲线，'+left+'、'+right+'，万千瓦">'+
    [0,.5,1].map(k=>'<line x1="43" x2="666" y1="'+y(k*top)+'" y2="'+y(k*top)+'" stroke="#d9e6ea"/><text x="38" y="'+(+y(k*top)+4)+'" fill="#46616a" font-size="11" text-anchor="end">'+fmt(k*top,0)+'</text>').join('')+
    [0,3,6,9,12,15,18,21,23].map(h=>'<text x="'+x(h)+'" y="172" font-size="12" fill="#405862" text-anchor="middle">'+h+'时</text>').join('')+
    '<polyline points="'+path(before)+'" stroke="#bf6b2c" stroke-width="3.7" fill="none"/><polyline points="'+path(after)+'" stroke="#12716b" stroke-width="2.2" fill="none"/></svg>'+
    '<div class="lc-small"><span class="lc-swatch" style="background:#bf6b2c"></span>'+left+'<span class="lc-swatch" style="background:#12716b"></span>'+right+'（万千瓦）</div></div>';
}
function formValues(form){
  const v={};
  for(const x of form.elements)if(x.name)v[x.name]=x.type==='number'?(x.value===''?null:x.valueAsNumber):x.value;
  return v;
}
const toRows=(arr,keys,vals)=>arr.map((_,i)=>obj(keys,k=>vals[k+i]));
const roundTitle={44:'发用电碳排放与送受电分解',45:'供需约束下的煤电替代',46:'需求侧顶峰与调峰'};
const genURL='https://ember-energy.org/data/china-electricity-data/';
function page44(ctx,input,data,list){
  const {esc,choice,field,btn,grid,table,block,note,line,cards,fold,run}=ui(ctx);
  const result=carbon(data,input),{all,rows,lines}=result;
  const heading=['省区','总发电量','煤电量','风光水核','未分项','发电侧排放','发电强度','受入','送出','平衡推算用电量','用电侧排放','用电强度'];
  const values=rows.map(z=>[areas[z.id],z.total,z.coal,z.zero,z.other,z.produced,z.prodEF,z.received,z.sent,z.use,z.consumed,z.useEF]);
  const ledger=['送端','受端','送出电量','受入电量','线损电量','送端因子','转移排放','受端折算因子','因子口径'];
  const ledgerRows=lines.map(l=>[places[l.from],places[l.to],l.sent,l.received,l.loss,l.ef,l.emission,l.deliveryEF,l.mode==='mean'?'送端平均':'另填因子']);
  const routeFields=['from','to','energy','loss','mode','ef'];
  const form=grid(choice('period','统计期',obj(list,k=>k),input.period)+
    field('coal','煤电因子（克/千瓦时）',input.coal,0,3000)+field('other','未分项平均因子（克/千瓦时）',input.other,0,3000)+
    choice('lossOwner','交易线损对应排放',{receiver:'受端承担',sender:'送端承担'},input.lossOwner))+
    '<h4>送受电明细 <span class="lc-small">全量、送端计量，每对省区仅保留一条净方向</span></h4>'+
    table(['送端','受端','送出（亿千瓦时）','线损率（%）','因子选择','另填（克/千瓦时）','操作'],input.routes.map((v,i)=>[
      choice('from'+i,'',places,v.from),choice('to'+i,'',places,v.to),field('energy'+i,'',v.energy),
      field('loss'+i,'',v.loss,0,99.99),choice('mode'+i,'',{mean:'送端平均',manual:'另填因子'},v.mode),field('ef'+i,'',v.ef,0,3000),
      btn('remove/'+i,'移除')]),true)+
    line(btn('add','新增一笔送电')+btn('clear','清空送受电')+btn('example','按所选统计期载入教学送电量'))+
    note('切换统计期会清空送受电，请重新填写或载入教学值。区外送入须另填因子。送端平均采用本地发电结构，不含转送。')+run('核对排放与电量');
  const risk='发电量来自 Ember 归档。因子、交易及损耗为教学假设或本次输入。风光水核的直接运行排放按零试算，未分项电量不全部视作气电。';
  const summary=input.period+' 五省区发电侧排放试算 '+fmt(all.produced)+' 万吨，平衡推算用电侧排放 '+fmt(all.consumed)+' 万吨。区外净转入排放 '+fmt(all.external)+' 万吨。';
  const metrics=[metric('发电侧排放',all.produced,'万吨二氧化碳'),metric('发电强度',all.prodEF,'克/千瓦时'),
    metric('用电侧排放',all.consumed,'万吨二氧化碳'),metric('用电强度',all.useEF,'克/千瓦时')];
  const pretty=tableRows=>tableRows.map(row=>row.map(x=>typeof x==='number'?fmt(x):x??'—'));
  const details=block('五省区分项核对',table(heading,pretty(values))+
    note('电量为亿千瓦时，排放为万吨二氧化碳，强度为克二氧化碳/千瓦时。用电量按发电量加受入、减送出推算，未另扣厂用电和省内损耗，不与终端售电强度直接比较。'))+
    block('跨省排放转移',lines.length?table(ledger,pretty(ledgerRows))+note('省间线损合计 '+fmt(all.loss)+' 亿千瓦时。发电侧排放加区外净转入，与用电侧排放相差 '+fmt(clean(all.produced+all.external-all.consumed),5)+' 万吨。'):
    note('未填交换电量，暂按本地发电量核对。'))+
    fold('来源、假设和核算方法',note('<a href="'+genURL+'" target="_blank" rel="noopener noreferrer">Ember 中国分省发电数据</a>。仅列出五省区发电分项齐全的统计期，各期使用同频原表。')+
      note('用电侧排放等于本地发电侧排放加受入排放、减送出排放。按受端承担线损时，以送出电量乘送端因子划转。按送端承担时，以受入电量乘送端因子划转。同一笔排放借贷相等。分省间交换不增加区域排放。')+
      note('发电与用电是同一批电量的两种归属口径，不能相加。此处不计算绿证、绿电权益抵扣或政策考核值。'))+
    line(ctx.link(45,'测算煤电替代空间')+ctx.link(43,'查分省供需地图'));
  return {intro:note(risk)+cards(metrics.map(m=>[m.name,fmt(m.value),m.unit]))+note(summary),form,details,
    parse:v=>({period:v.period,coal:v.coal,other:v.other,lossOwner:v.lossOwner,routes:toRows(input.routes,routeFields,v)}),
    record:{title:roundTitle[44],summary,metrics,source:'Ember 中国分省发电数据 · '+input.period+' · '+genURL,limits:risk},
    csv:[[roundTitle[44],input.period,genURL],[risk],['线损承担方',input.lossOwner==='receiver'?'受端':'送端','煤电因子',input.coal,'未分项因子',input.other],
      ['电量为亿千瓦时，排放为万吨二氧化碳，因子与强度为克二氧化碳/千瓦时。'],...metrics.map(m=>[m.name,m.value,m.unit]),heading,...values,[],ledger,...ledgerRows]};
}
function sourceInfo(input,q,w){
  const source=(input.source==='current'?'当前工作方案':'第 29 轮教学包')+' · '+areas[w.area]+' · '+w.ym+' · '+w.label+' · '+w.scenario+' · '+(w.phase==='before'?'补强前':'补强后');
  const bounds=(w.example||input.source==='sample'?'含教学送受电计划。':'')+(!w.valid?'本情景未通过补强检验，结果仅供分析。':!w.all?'补强配置尚未通过全部情景检验。':'')+
    '新增资源为独立假设，须扣除原方案已兑现的部分。样本日取自参考曲线，不对应真实发生日期。';
  return {source,bounds};
}
function windowControls(ctx,input,q,w){
  const {choice,line,btn,grid,esc,note}=ui(ctx),info=sourceInfo(input,q,w);
  return line(btn('sample','载入第 29 轮教学包')+btn('current','读取当前补强方案'))+
    note(esc(info.source)+'。'+esc(info.bounds))+
    grid(choice('scene','核对情景',Object.fromEntries(q.reports.map(y=>[y.c.id,y.c.label])),input.scene)+
      choice('phase','供需基准',{before:'所选方案补强前',after:'所选方案补强后'},input.phase));
}
function page45(ctx,input,q){
  const {choice,field,btn,grid,table,block,note,line,cards,fold,run}=ui(ctx),p=input.p;
  const w=windowData(q,input.scene,input.phase),info=sourceInfo(input,q,w);
  const x=substitution(w,p),z=x.total,kind=sources[p.type],gas=p.type==='gas';
  const config=grid(choice('type','增量电源',sources,p.type)+field('power','新增可用功率（万千瓦）',p.power)+field('daily','日供给量上限（亿千瓦时）',p.daily)+
    field('start','可用起点（整点）',p.start,0,23,1)+field('end','可用终点（不含）',p.end,1,24,1)+
    field('floor','原煤电出力至少保留（%）',p.floor,0,100)+field('coal','煤电因子（克/千瓦时）',p.coal,0,3000)+field('ef','新增电源因子（克/千瓦时）',p.ef,0,3000)+
    choice('guard','替代前先保障',{both:'负荷和备用',load:'仅负荷'},p.guard)+
    (p.type==='import'?field('loss','送端到受端电量损耗（%）',p.loss,0,99.99):'')+
    (gas?field('gasVolume','另增气量（万立方米/日）',p.gasVolume)+field('gasFlow','另增气量（万立方米/小时）',p.gasFlow):''))+
    note('功率和日电量按增购送端或本地发电端填写，同一时段逐日有效。只填原方案以外已扣除重复部分的增量。切换电源时载入该类型教学参数。')+
    line(btn('factor44','沿用第 44 轮煤电因子'))+run('重算煤电替代与减排');
  const net=clean(z.net),summary=areas[w.area]+'在'+w.scenario+'情景下，新增电源先补缺口 '+fmt(z.fill/1e4,3)+' 亿千瓦时，余量可替代煤电 '+fmt(z.swap/1e4,3)+
    ' 亿千瓦时。两端合计排放'+(net>0?'减少 ':net<0?'增加 ':'变化 ')+fmt(abs(net),3)+' 万吨。';
  const metrics=[metric('实际补缺',z.fill/1e4,'亿千瓦时'),metric('可替代煤电',z.swap/1e4,'亿千瓦时'),
    metric('本地发电侧净减排',x.direct,'万吨二氧化碳'),metric('两端合计净减排',net,'万吨二氧化碳')];
  const headline=['样本日','可用上限','补缺电量','预留备用','替代煤电','剩余额度','新增发电量','净减排','原峰值缺口','替代后峰值缺口'];
  const daily=x.days.map(d=>[d.day,d.limit,d.fill,d.hold,d.swap,d.free,d.sent,d.net,d.peak,d.after]);
  const hourlyHead=['样本日','起始小时','原煤电','同刻新增上限','原缺口','补缺','预留备用','替代煤电','新增发电量','替代后缺口','原区域缺口','替代后区域缺口','煤电减排','新增排放','合计净减排'];
  const hourly=x.details.map(h=>[h.day,h.hour,h.coal,h.capacity,h.gap,h.fill,h.hold,h.swap,h.sent,h.after,h.region,h.regionAfter,h.cut,h.extra,h.net]);
  const total=sum(x.days,d=>d.limit);
  const parts=[['补缺',z.fill,'#1c6f73'],['备用',z.hold,'#c58e40'],['替代',z.swap,'#4978ac'],['未用',sum(x.days,d=>d.free),'#d9e3e7']];
  const bar=total>EPS?'<div class="lc-band" aria-hidden="true">'+parts.map(([,v,c])=>'<i style="background:'+c+';width:'+v/total*100+'%"></i>').join('')+'</div>'+
    '<div class="lc-small">'+parts.map(([k,v,c])=>'<span class="lc-swatch" style="background:'+c+'"></span>'+k+' '+fmt(v/1e4,3)).join('')+' 亿千瓦时</div>':note('日供给额度为零，无法替代煤电。');
  const limits='按受端可用量和同小时煤电出力核对。新增供给与排放因子为研究假设，未核验送端富余、调度及实物合同。';
  const pretty=arr=>arr.map(([d,...a])=>[d,...a.map(v=>fmt(v,3))]);
  const details=block('新增供给额度如何分配',bar+
    note('图中备用按每小时单独锁定额度，未计作实际发电。补缺优先满足缺口较大的小时，替代只在同一小时煤电允许压减的范围内发生。')+
    table(headline,pretty(daily))+note('各项电量按万千瓦时计，预留备用为逐时功率折算的一小时额度，新增发电量按送端或本地口径。缺口为万千瓦，净减排为万吨二氧化碳。')+
    note('全窗口内本省峰值缺口由 '+fmt(x.peak)+' 变为 '+fmt(x.after)+' 万千瓦。区域峰值缺口由 '+fmt(x.regional)+' 变为 '+fmt(x.regionalAfter)+' 万千瓦。'))+
    block('新增电源排放是否抵消煤电减排',table(['项目','万吨二氧化碳'],[
      ['煤电少发对应的减排',fmt(z.cut,4)],['新增发电对应的排放（含补缺）',fmt(z.extra,4)],
      ['仅等量替代部分的净减排',fmt(x.sameLoad,4)],['计入保供增发后的合计净减排',fmt(z.net,4)]])+
      note('净减排为负表示排放增加。'+(x.threshold==null?'未额外发电，无法计算临界因子。':
        '按本次调用量，新增电源因子低于 '+fmt(x.threshold)+' 克/千瓦时，合计排放才会下降。')+
        '省外购电按送端发电量计排放。减排仅比较受影响的发电量，不计入绿证或其他权益。')+
      (gas?note('新增气电同时受剩余出力、原日电量上限、日增供气量和小时增供上限约束。原有可用备用优先从气电剩余出力扣除，结果偏保守。'):'')+
      note(limits))+
    fold('查看逐时核对表',table(hourlyHead,hourly.map(([d,h,...vals])=>[d,hour(h),...vals.map(v=>fmt(v,3))])))+
    line(ctx.link(44,'发电侧及用电侧排放')+ctx.link(46,'评估需求侧调节空间')+'<a href="#load/risk/repair">分省缺口与补强</a>');
  return {intro:cards(metrics.map(m=>[m.name,fmt(m.value,3),m.unit]))+note(summary),
    form:windowControls(ctx,input,q,w)+config,details,
    record:{title:roundTitle[45],summary,metrics,source:info.source,limits:info.bounds+limits},
    csv:[[roundTitle[45],info.source],[info.bounds],[limits],['新增电源',kind,'可用时段',p.start,p.end,'功率上限（万千瓦）',p.power,'日供给上限（亿千瓦时）',p.daily],
      ['煤电保留（%）',p.floor,'备用',p.guard==='both'?'保留':'只保负荷','煤电因子',p.coal,'新增因子',p.ef,'电量损耗率（%）',p.type==='import'?p.loss:0],
      ...(gas?[['日追加气量（万立方米）',p.gasVolume,'小时追加气量（万立方米）',p.gasFlow,'气耗（立方米/千瓦时）',w.gasUse]]:[]),
      ...metrics.map(m=>[m.name,m.value,m.unit]),['新增发电临界因子（克/千瓦时）',x.threshold],['以下电量为万千瓦时，功率为万千瓦，减排为万吨二氧化碳'],
      headline,...daily,[],hourlyHead,...hourly]};
}
function page46(ctx,input,q){
  const {choice,field,btn,grid,table,block,note,line,cards,fold,run}=ui(ctx),p=input.p;
  const w=windowData(q,input.scene,input.phase),info=sourceInfo(input,q,w);
  const x=flexibility(w,p),a=x.active;
  const buttons=grid(choice('day','独立样本日',{auto:'优先看缺口改善较大的样本日',...obj(dayList(w.rows),k=>'第 '+k+' 天')},p.day)+
      field('back','调峰移入起点（整点）',p.back,0,23,1)+field('finish','移入终点（不含）',p.finish,1,24,1)+
      field('start','顶峰移出起点（整点）',p.start,0,23,1)+field('end','移出终点（不含）',p.end,1,24,1)+
      field('efficiency','储能往返效率（%）',p.efficiency,1,100)+field('extra','移入时段另增可用电源（万千瓦）',p.extra))+
    '<h4>新增资源登记 <span class="lc-small">功率为万千瓦，时长为小时</span></h4>'+
    table(['资源','登记容量','已调用或重复','兑现率（%）','最长持续时间'],p.groups.map((g,i)=>[resources[g.id],
      field('capacity'+i,'',g.capacity),field('occupied'+i,'',g.occupied),field('rate'+i,'',g.rate,0,100),field('duration'+i,'',g.duration,0,24)]),true)+
    note('原方案已用的资源和不同名录间的重复部分只计一次。请在后录入的类别中扣除重叠容量。储能按当日先充后放核算。另增可用电源默认填 0。')+run('核对顶峰与调峰');
  const metrics=[metric('可兑现容量',x.valid,'万千瓦'),metric('顶峰时段降低负荷',a.out,'万千瓦'),
    metric('调峰时段增加负荷',a.back,'万千瓦'),metric('全天峰值下降',a.original-a.peak,'万千瓦')];
  const summary=areas[w.area]+'参考样本第 '+a.day+' 天，'+p.start+'—'+p.end+' 时平均可降低负荷 '+fmt(a.out)+' 万千瓦，'+p.back+'—'+p.finish+
    ' 时平均可增加负荷 '+fmt(a.back)+' 万千瓦。仅计需求侧措施，缺口电量减少 '+fmt(a.effect)+' 万千瓦时。';
  const restrictions='仅核算独立样本日，不能累加为全年潜力。原有中断负荷不计作可移峰资源，储能充电额外耗电单列。';
  const head=['资源','登记容量','扣减容量','兑现率（%）','最长时长','可兑现容量','理论顶峰','实际顶峰','实际调峰','移出或放电','移入或充电'];
  const rows=x.actions.map(g=>[resources[g.id],g.capacity,g.occupied,g.rate,g.duration,g.valid,g.up,g.peak,g.valley,g.output,g.input]);
  const hhead=['起始小时','原负荷','移出或放电','移入或充电','调整后负荷','另增电源','原缺口','先计另增电源后','再计需求侧后','区域最终缺口'];
  const hours=a.details.map(h=>[h.hour,h.load,h.withdraw,h.restore,h.demand,h.add,h.gap,h.before,h.after,h.regionAfter]);
  const dhead=['样本日','调峰空间','满额调用需另增电源','可降低负荷','可增加负荷','全天峰值降幅','另增电源减少缺口电量','需求侧减少缺口电量'];
  const dayRows=x.days.map(d=>[d.day,d.room,d.required,d.out,d.back,d.original-d.peak,d.supplied,d.effect]);
  const pretty=arr=>arr.map(([k,...a])=>[k,...a.map(v=>fmt(v))]);
  const details=block('理论调节能力与可兑现量',table(head,pretty(rows))+
    note('未计系统约束时，顶峰时段可降低 '+fmt(x.up)+' 万千瓦，调峰时段需增加 '+fmt(x.down)+' 万千瓦。按可用余电、备用要求和原日最高负荷校核后，移入时段最小可用空间为 '+fmt(a.room)+' 万千瓦。')+
    (a.room<=EPS?'<p class="lr-alert">所选移入时段至少有一小时缺少可接纳负荷的空间。按平稳移入要求，本次不计可兑现移峰量。可缩短时段，或核实额外可用电源后再试算。</p>':'')+
    (a.required===null?note('负荷曲线或资源条件不支持满额调用，单独增加电源不能保证移峰。'):
      note('按当前负荷、备用和时段约束，移入时段每小时需另备至少 '+fmt(a.required)+' 万千瓦可用电源，才能达到上述理论调节能力。')+
      (a.required>p.extra+EPS?line(btn('cover','按该日满额所需电源试算')):''))+
    note('功率为万千瓦，电量为万千瓦时。任务提前或预冷按等量移峰，储能充放电额外耗电 '+fmt(x.loss)+' 万千瓦时。'))+
    block('第 '+a.day+' 个样本日的负荷变化',chart(a.details,'load','demand','原负荷','需求侧调整后')+
      note('移出时段的降幅可能大于全天峰值降幅，需检查高峰是否移到其他时段。仅计移入时段另增电源的供电作用，缺口电量减少 '+fmt(a.supplied)+' 万千瓦时，已从需求侧效益中分离。')+
      table(['最大缺口（万千瓦）','同一电源条件下调整前','计入需求侧调整后'],[
        [areas[w.area],fmt(a.beforeGap),fmt(a.afterGap)],['五省区同一时刻合计',fmt(a.regionalBefore),fmt(a.regionalAfter)]])+
      fold('查看当日 24 小时收支',table(hhead,pretty(hours.map(([h,...a])=>[hour(h),...a])))))+
    block('各日独立试算',table(dhead,pretty(dayRows))+note(restrictions))+
    line(ctx.link(45,'供需约束下的煤电替代')+ctx.link(30,'资源兑现与准备时间')+'<a href="#load/risk/repair">分省缺口与补强</a>');
  return {intro:cards(metrics.map(m=>[m.name,fmt(m.value),m.unit]))+note(summary),
    form:windowControls(ctx,input,q,w)+buttons,details,
    record:{title:roundTitle[46],summary,metrics,source:info.source,limits:info.bounds+restrictions},
    csv:[[roundTitle[46],info.source],[info.bounds],[restrictions],['样本日',a.day,'移入起止',p.back,p.finish,'移出起止',p.start,p.end],
      ['充放电效率（%）',p.efficiency,'另增可用电源（万千瓦）',p.extra,'储能损耗（万千瓦时）',x.loss],...metrics.map(m=>[m.name,m.value,m.unit]),
      ['功率为万千瓦，电量为万千瓦时，时长为小时'],head,...rows,[],hhead,...hours,[],dhead,...dayRows]};
}
function readWindow(round,f,old){
  const keep=round===45?Object.keys(defaults45()):Object.keys(defaults46()).filter(k=>k!=='groups');
  const p=obj(keep,k=>Object.hasOwn(f,k)?f[k]:old.p[k]);
  if(round===46)p.groups=kinds.map((id,i)=>({id,capacity:f['capacity'+i],occupied:f['occupied'+i],rate:f['rate'+i],duration:f['duration'+i]}));
  return {source:old.source,scene:f.scene,phase:f.phase,p};
}
function preset45(type,old){
  const patch={solar:{ef:0,power:300,daily:.18,start:10,end:16},gas:{ef:410,power:300,daily:.45,start:0,end:24},
    import:{ef:130,power:500,daily:1.2,start:0,end:24}};
  pickKey(type,sources,'电源');
  return {...old,...patch[type],type};
}
function validScene(q,id){return !!q?.reports?.some(x=>x.c.id===id)}
function exportRows(rows){
  return rows.map(row=>row.map(x=>typeof x==='number'?rounded(x):typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x??''));
}
async function mount(host,ctx){
  const round=+ctx.round,{esc,btn,line}=ui(ctx);
  check([44,45,46].includes(round),'未知双碳研究专题');
  let data,list,input,page,q,busy=false,dirty=false;
  const hint=message=>{
    const node=host.querySelector?.('[data-lc-status]');
    if(node)node.textContent=message;
  };
  function show(next,pack=q,message=''){
    const result=round===44?page44(ctx,next,data,list):round===45?page45(ctx,next,pack):page46(ctx,next,pack);
    if(host.isConnected===false)return;
    ctx.set(round,next);ctx.publish(round,result.record);
    input=next;q=pack;page=result;dirty=false;
    host.innerHTML=styles+'<div class="lc-stage">'+result.intro+'<form class="lr-section" data-lc-form>'+result.form+
      '<p class="lr-alert" role="status" aria-live="polite" data-lc-status>'+esc(message)+'</p></form>'+result.details+'</div>';
  }
  async function getPack(source,options=null){
    check(source==='sample'||source==='current','请核对补强方案来源');
    const bundle=source==='current'?await ctx.repair('current'):await ctx.repair();
    check(source!=='current'||!bundle.teaching,'当前补强条件暂不可用。请先核对第 29 轮方案。');
    const next=bundle.q;
    check(next?.reports?.length,'缺少可复算的补强情景');
    const scene=validScene(next,options?.scene)?options.scene:next.reports[0].c.id;
    const msg=options&&scene!==options.scene?'原情景不在当前清单中，已切换至首个可用情景。':'';
    const p=options?.p||(round===45?defaults45():defaults46());
    if(round===46&&p.day!=='auto'&&!dayList(next.reports[0].a.hourly.map(h=>({day:next.w.start+h.day-1}))).map(String).includes(p.day))p.day='auto';
    show({source,scene,phase:options?.phase||'after',p},next,msg);
  }
  async function init(reset){
    const saved=reset?null:ctx.get(round);
    host.innerHTML='<p class="lr-note" role="status">正在核对'+(round===44?'归档电量…':'连续窗口和分省补强结果…')+'</p>';
    if(round===44){
      data=await ctx.json('assets/public-data/generation.json');list=periods(data);
      check(list.length,'缺少分项齐全的五省区发电归档');
      show(saved||defaults44(list[0]));
    }else await getPack(saved?.source||'sample',saved);
  }
  async function act(fn){
    if(busy)return;
    busy=true;
    try{await fn()}catch(error){
      if(host.isConnected===false)return;
      if(host.querySelector?.('[data-lc-status]'))hint('未更新结果。'+error.message);
      else host.innerHTML='<div class="lc-stage"><p class="lr-alert" role="alert">'+esc(error.message)+'</p>'+
        line(btn('reset','重新加载教学示例')+'<a href="#load/risk/repair">核对分省补强条件</a>')+'</div>';
    }finally{busy=false}
  }
  const current=()=>{
    const form=host.querySelector('[data-lc-form]');
    if(form.reportValidity&&!form.reportValidity())throw Error('请完整填写表内数值。');
    const f=formValues(form);return round===44?page.parse(f):readWindow(round,f,input);
  };
  host.oninput=()=>{dirty=true;hint('参数已修改。请重算后查看或导出结果。')};
  host.onsubmit=e=>{e.preventDefault();return act(()=>show(current()))};
  host.onchange=e=>act(()=>{
    const name=e.target.name;
    if(round===44&&name==='period'){
      const next=page.parse(formValues(host.querySelector('[data-lc-form]')));
      show({...next,routes:[]},q,'统计期已改变，旧送受电已清空。请填入匹配的计划。');
    }
    if(round!==44&&['type','scene','phase','day'].includes(name)){
      const v=current();if(name==='type')v.p=preset45(v.p.type,v.p);
      show(v);
    }
  });
  host.onclick=e=>{
    const action=e.target.closest?.('[data-lc]')?.dataset.lc;
    if(!action)return;
    return act(async()=>{
      const [key,index]=action.split('/');
      if(key==='reset'){await init(true);return}
      if(key==='download'){
        if(dirty)show(current());
        ctx.csv(roundTitle[round]+'.csv',exportRows(page.csv));return;
      }
      if(key==='sample'||key==='current'){
        hint('正在读取并核对分省方案…');
        await getPack(key,current());return;
      }
      if(round===44){
        const next=page.parse(formValues(host.querySelector('[data-lc-form]')));
        if(key==='clear')next.routes=[];
        if(key==='example')next.routes=defaults44(next.period).routes;
        if(key==='remove')next.routes.splice(Number(index),1);
        if(key==='add'){
          const occupied=new Set(next.routes.map(x=>[x.from,x.to].sort().join('/')));
          const fromTo=ids.flatMap(from=>Object.keys(places).map(to=>[from,to])).find(([a,b])=>a!==b&&!occupied.has([a,b].sort().join('/')));
          check(fromTo,'已有全部送受关系。');
          next.routes.push({from:fromTo[0],to:fromTo[1],energy:0,loss:0,mode:'mean',ef:300});
        }
        show(next);return;
      }
      if(key==='cover'&&round===46){
        const next=current(),w=windowData(q,next.scene,next.phase),a=flexibility(w,next.p).active;
        check(a.required!=null,'当前条件不支持满额调用');
        next.p.day=String(a.day);next.p.extra=Math.ceil(a.required*100)/100;
        show(next,q,'仅用于敏感性检验。额外供给已按所需功率向上取整至 0.01 万千瓦。');return;
      }
      if(key==='factor44'){
        const origin=ctx.get(44);check(origin,'请先完成第 44 轮因子核对');
        const next=current();next.p.coal=factor(origin.coal,'第 44 轮煤电因子');
        show(next,q,'只沿用煤电排放因子，其他输入仍为本窗口的假设。');
      }
    });
  };
  await act(()=>init(false));
}
const api={mount,periods,generation,defaults44,carbon,windowData,defaults45,substitution,defaults46,flexibility};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabStageCarbon=api;
})(typeof window==='object'?window:globalThis);
