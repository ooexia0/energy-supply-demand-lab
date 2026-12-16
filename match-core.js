/* 两地逐小时风光平衡。万千瓦乘一小时对应万千瓦时。无机组排程、流向追踪或凭证抵扣。 */
(function(root) {
  'use strict';
  const min=Math.min,max=Math.max,DAY=86400000,EPS=1e-7;
  const day=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
  const pad=h=>String(h).padStart(2,'0');
  const ratio=(a,b)=>b>EPS?100*a/b:null;
  const sum=(a,k)=>a.reduce((v,r)=>v+r[k],0);
  function num(x,label,lo=0,hi=1e7) {
    if(!Number.isFinite(x)||x<lo||x>hi)throw Error(label+'须在 '+lo+' 至 '+hi+' 之间。');
    return x;
  }
  function zone(data,id){
    const p=data.regions[id];
    if(!p)throw Error('资料未覆盖所选省份。');
    return {id,label:p.name,pv:p.pv,wind:p.wind,load:100,sea:0,floor:35,minGen:0,power:p.power,hours:4,initial:0};
  }
  function defaults(data){
    return {a:zone(data,'yn'),b:zone(data,'gd'),start:'2024-04-01',days:7,
      limit:250,loss:3,eff:90,direction:'both',tieWindow:'all',strategy:'store',release:'even',fill:'all'};
  }
  function validate(x){
    num(x.limit,'增量互济上限',0,50000);
    num(x.loss,'输电损耗率',0,99);
    num(x.eff,'储能往返效率',1,100);
    for(const r of [x.a,x.b]){
      num(r.minGen??0,'其他刚性电源最低出力',0,100000);
      for(const [k,h,lo,hi] of [['pv','光伏装机',0,100000],['wind','风电装机',0,100000],['load','负荷比例',0,300],
        ['power','储能功率',0,50000],['hours','储能时长',0,48],['sea','海风占比',0,100],['initial','初始电量占比',0,100],['floor','其他刚性供电占比',0,100]])
        num(r[k],h,lo,hi);
    }
    if(x.a.id===x.b.id)throw Error('请选择不同的两个地区。');
    for(const [k,allowed] of Object.entries({direction:['both','ab','ba'],strategy:['store','tie'],
        tieWindow:['all','noon','night'],fill:['all','noon','solar'],release:['even','first']})){
      if(!allowed.includes(x[k]))throw Error('参数选项无效。');
    }
  }
  function series(data,x){
    validate(x);
    const start=(Date.parse(x.start+'T00:00:00Z')-Date.parse(data.first+'T00:00:00Z'))/DAY;
    if(!Number.isInteger(start)||start<0||day(data.first,start)!==x.start||!Number.isInteger(x.days)||x.days<1||start+x.days>365)
      throw Error('所选样本超出原表。请在 '+data.first+' 至 '+data.last+' 内选择连续日期。');
    function build(r){
      const v=data.curves[r.id],p=data.regions[r.id];
      if(!v||!p||(!p.sea&&r.sea))throw Error('所选地区没有匹配的风光曲线，请核对海风占比。');
      const size=p.annual*10000*r.load/100/v.load.reduce((a,b)=>a+b,0);
      return Array.from({length:x.days*24},(_,t)=>{
        const j=start*24+t;
        return {load:v.load[j]*size,pv:r.pv*v.solar[j]/data.scale,
          wind:r.wind*(v.onshore[j]*(1-r.sea/100)+v.offshore[j]*r.sea/100)/data.scale};
      });
    }
    return {start:x.start,days:x.days,a:build(x.a),b:build(x.b)};
  }
  function parse(raw,unit=1){
    if(![1,.1].includes(unit))throw Error('请指定万千瓦或 MW。');
    const lines=raw.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    const cells=s=>s.split(/[,\t;]/).map(z=>z.trim().replace(/^"(.*)"$/,'$1').trim());
    if(/^(时间|日期|date|time|timestamp)/i.test(cells(lines[0])[0]))lines.shift();
    if(!lines.length||lines.length%24||lines.length>8784)throw Error('需提供 1 至 366 个连续整日，每天 24 个小时。');
    const n=cells(lines[0]).length;
    if(n!==4&&n!==7)throw Error('需提供时间和甲地负荷、风电、光伏共四列，可追加乙地三列。');
    const result={start:'',days:lines.length/24,a:[],b:[],single:n===4};
    for(let i=0;i<lines.length;i++){
      const items=cells(lines[i]),t=items.shift(),m=/^(\d{4}-\d\d-\d\d)[ T]([01]\d|2[0-3]):00(?::00)?$/.exec(t);
      if(!m||!Number.isFinite(Date.parse(m[1]+'T00:00:00Z')))throw Error('请核对第 '+(i+1)+' 条记录的日期及整点格式。');
      if(!i)result.start=m[1];
      if(m[1]!==day(result.start,Math.floor(i/24))||+m[2]!==i%24)
        throw Error('请从零点开始顺序填报。第 '+(i+1)+' 条记录存在日期错误、重复或缺时。');
      if(items.length!==n-1||items.some(v=>!/^(\d+(\.\d*)?|\.\d+)$/.test(v)||!Number.isFinite(+v)||+v*unit>1e7))
        throw Error('第 '+(i+1)+' 条记录有缺值、负数或列数不符。缺测请先核对，不能以零代替。');
      const z=items.map(v=>+v*unit);
      for(const [i,k] of [[0,'a'],[3,'b']]) result[k].push({load:z[i]??0,wind:z[i+1]??0,pv:z[i+2]??0});
    }
    return result;
  }
  const presets={none:'仅本地直供',storage:'仅加储能',transfer:'仅增互济',both:'储能和互济',other:'改变先后顺序'};
  const keys=['load','wind','pv','renew','direct','floor','send','receive','lineLoss','charge','release','storedGreen','initialOut','batLoss','spill','matched','rest','noon','evening','lateOut','lateGreen','lateResidual'];
  function battery(p,enabled){
    const power=enabled?p.power:0,capacity=power*p.hours;
    const soc=capacity*p.initial/100;
    return {power,capacity,initial:soc,soc,unknown:soc};
  }
  function point(v,p,bat,h){
    if(!v||![v.load,v.pv,v.wind].every(y=>Number.isFinite(y)&&y>=0))throw Error('风光、负荷序列存在缺测或非法值。');
    // 需求响应前后保持同一小时的其他电源假设。仅预留负荷能够容纳的部分。
    const must=max((v.originalLoad??v.load)*p.floor/100,p.minGen??0);
    const floor=min(v.load,must),renew=v.wind+v.pv,room=max(0,v.load-floor);
    const direct=min(room,renew);
    return {...v,h,renew,floor,excess:max(0,must-v.load),direct,room:max(0,room-direct),spill:max(0,renew-direct),
      begin:bat.soc,charge:0,release:0,initialOut:0,storedGreen:0,batLoss:0,send:0,receive:0,lineLoss:0};
  }
  function run(input,x,mode='both',keep=true){
    validate(x);
    if(!Object.hasOwn(presets,mode)||!input.a.length||input.a.length!==input.b.length||input.a.length!==input.days*24)
      throw Error('需使用同一时段的两组连续整日曲线。');
    const useSto=['storage','both','other'].includes(mode);
    const useTie=!input.single&&['transfer','both','other'].includes(mode);
    const tieFirst=(x.strategy==='tie')!==(mode==='other');
    const eta=Math.sqrt(x.eff/100),lineEta=1-x.loss/100;
    const ba=battery(x.a,useSto),bb=battery(x.b,useSto&&!input.single);
    const rows=[],days=[];
    const blank=()=>Object.fromEntries(keys.map(k=>[k,0]));
    const stats=()=>({a:blank(),b:blank()});
    const totals=stats();
    let err=0;
    const check=v=>{err=max(err,Math.abs(v));if(!Number.isFinite(v)||Math.abs(v)>EPS)throw Error('逐时平衡未通过，已停止输出。')};
    function share(from,to){
      const kw=min(from.spill,x.limit,to.room/lineEta);
      from.send=kw;from.lineLoss=kw*(1-lineEta);from.spill-=kw;
      to.receive=kw*lineEta;to.room=max(0,to.room-to.receive);
    }
    function fill(z,b){
      if(!b.power||z.spill<=0)return;
      z.charge=min(b.power,z.spill,max(0,b.capacity-b.soc)/eta);
      b.soc+=z.charge*eta;z.spill-=z.charge;
    }
    function finish(z,b,h,noon,night){
      if(night&&z.charge===0&&b.soc>0&&z.room>0){
        const kw=min(b.power,z.room,b.soc*eta/(x.release==='even'?22-h:1));
        z.release=kw;
        const initial=min(b.unknown,kw/eta);
        z.initialOut=initial*eta;z.storedGreen=max(0,kw-z.initialOut);
        b.unknown=max(0,b.unknown-initial);
        b.soc=max(0,b.soc-kw/eta);
      }
      z.end=b.soc;z.unknown=b.unknown;
      z.batLoss=z.charge*(1-eta)+z.release*(1/eta-1);
      z.matched=z.direct+z.receive+z.storedGreen;
      z.rest=max(0,z.load-z.matched-z.initialOut);
      z.noon=noon?z.spill:0;z.evening=night?z.load:0;
      z.lateOut=night?z.release:0;z.lateGreen=night?z.matched:0;z.lateResidual=night?z.rest:0;
      check(z.renew-z.direct-z.charge-z.send-z.spill);
      check(z.begin+z.charge-z.release-z.batLoss-z.end);
      check(z.load-z.rest-z.matched-z.initialOut);
      if(z.end>b.capacity+EPS||z.end< -EPS||z.unknown>z.end+EPS||z.rest+EPS<z.floor||
         (z.charge>EPS&&z.release>EPS)||z.charge+z.release>b.power+EPS)throw Error('储能或刚性供电约束冲突。');
    }
    for(let i=0;i<input.a.length;i++){
      const h=i%24,noon=h>=12&&h<14,night=h>=18&&h<22;
      if(!h)days.push({...stats(),day:day(input.start,i/24),begin:ba.soc+bb.soc,beginA:ba.soc,beginB:bb.soc});
      const d=days.at(-1),a=point(input.a[i],x.a,ba,h),b=point(input.b[i],x.b,bb,h);
      function link(){
        if(!useTie||x.tieWindow==='noon'&&!noon||x.tieWindow==='night'&&!night)return;
        if(a.spill>0&&b.room>0&&x.direction!=='ba') share(a,b);
        else if(b.spill>0&&a.room>0&&x.direction!=='ab') share(b,a);
      }
      if(tieFirst)link();
      if(x.fill==='all'||noon||(x.fill==='solar'&&h>=10&&h<16)){fill(a,ba);fill(b,bb)}
      if(!tieFirst)link();
      finish(a,ba,h,noon,night);finish(b,bb,h,noon,night);
      check(a.send+b.send-a.receive-b.receive-a.lineLoss-b.lineLoss);
      if(a.send+b.send>x.limit+EPS)throw Error('互济超过送端功率上限。');
      for(const k of keys){
        totals.a[k]+=a[k];totals.b[k]+=b[k];d.a[k]+=a[k];d.b[k]+=b[k];
      }
      if(h===21){d.b21=bb.soc;d.a21=ba.soc}
      if(h===23){d.end=ba.soc+bb.soc;d.endA=ba.soc;d.endB=bb.soc}
      if(keep)rows.push({day:d.day,h,a,b});
    }
    const total=Object.fromEntries(keys.map(k=>[k,totals.a[k]+totals.b[k]]));
    const final=ba.soc+bb.soc,initial=ba.initial+bb.initial;
    const control=total.renew-total.matched-total.spill-total.lineLoss-total.batLoss-(final-initial)-total.initialOut;
    if(!Number.isFinite(control)||Math.abs(control)>1e-5)throw Error('跨区汇总或储能期末电量核对失败。');
    return {mode,rows,days,...totals,total,initial,final,finalGreen:final-ba.unknown-bb.unknown,
      error:max(err,Math.abs(control)),match:ratio(total.matched,total.load),night:ratio(total.lateGreen,total.evening),
      absorption:ratio(total.renew-total.spill,total.renew)};
  }
  // 合计放电日指至少一地在该晚峰有正放电量，不表示四小时都能满功率供电。
  function continuity(days,key='all'){
    let released=0,charged=0,gap=0,longest=0,smallest=Infinity,largest=0;
    for(const d of days){
      const get=k=>key==='all'?d.a[k]+d.b[k]:d[key][k];
      const output=get('lateOut');
      if(get('charge')>EPS)charged++;
      if(output>EPS){released++;gap=0}
      else {gap++;longest=max(gap,longest)}
      smallest=min(smallest,output);largest=max(largest,output);
    }
    return {days:days.length,released,charged,longest,smallest,largest};
  }
  function compare(input,x){
    const modes=input.single?['none','both']:Object.keys(presets);
    const set=Object.fromEntries(modes.map(k=>[k,run(input,x,k,k==='both')]));
    const p=set.none.total,q=set.both.total;
    return {set,single:!!input.single,extra:q.matched-p.matched,avoided:p.spill-q.spill,noon:p.noon-q.noon,night:p.lateResidual-q.lateResidual};
  }
  function example(data,late,power,eff){
    const a=Array.from({length:24},(_,h)=>({load:h===(late?19:12)?1:0,pv:h===12?1:0,wind:0}));
    const x=defaults(data);
    Object.assign(x.a,{floor:0,power,hours:1});
    Object.assign(x,{eff,limit:0,release:'first'});
    return run({start:data.first,days:1,a,b:a.map(()=>({load:0,pv:0,wind:0})),single:true},x);
  }
  root.MatchCore={day,pad,ratio,sum,zone,defaults,validate,series,parse,presets,run,continuity,compare,example};
})(window);
