/* 时标、同一时段负荷及出力、样本外检验。两个页面共用。 */
(function(root){
  'use strict';
  const pad=n=>String(n).padStart(2,'0');
  const shift=(d,n)=>new Date(Date.parse(d+'T00:00:00Z')+n*86400000).toISOString().slice(0,10);
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
  const inNight=h=>h>=18&&h<=21;
  function profile(data,id,season,field){
    const item=data?.profiles?.filter(x=>x.id===id);
    const pts=item?.[0]?.seasons?.[season]?.points;
    if(item?.length!==1 || !pts?.length)throw Error('缺少唯一匹配的模板 '+id+'，已停止本项计算。');
    const cells=Array.from({length:24},()=>[]);
    const seen=new Set();
    for(const p of pts){
      const match=/[ T](\d\d):00$/.exec(p.t);
      if(!match || !cells[+match[1]] || seen.has(p.t) || !Number.isFinite(p[field]) || p[field]<0)
        throw Error(id+' 的逐时数据存在重复、缺失或无效值。');
      seen.add(p.t);
      cells[+match[1]].push(p[field]);
    }
    if(cells.some(v=>!v.length||v.length!==cells[0].length))throw Error(id+' 缺少完整的日内时段。');
    const avg=cells.map(mean),peak=Math.max(...avg);
    if(!peak)throw Error(id+' 没有正值。');
    return avg.map(x=>x/peak);
  }
  function hourly(spec,months,payloads){
    const f=new Intl.DateTimeFormat('en-GB',{timeZone:spec.zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
    const n=3600/spec.step,out=[];
    if(!Number.isInteger(n)||!n||!months.length||payloads.length!==months.length)throw Error('缺少有效的分月记录。');
    let until=-Infinity;
    for(let k=0;k<months.length;k++){
      const rec=payloads[k],m=months[k];
      if(rec.start!==m.start || rec.step!==spec.step || rec.start<until || rec.values.length>m.expected)
        throw Error('请核对 '+m.id+' 的数据时间和采样间隔。');
      until=rec.start+rec.step*rec.values.length;
      for(let i=0;i+n<=rec.values.length;i+=n){
        const values=rec.values.slice(i,i+n);
        if(!values.every(v=>Number.isFinite(v)&&v>0))continue;
        const ts=rec.start+i*rec.step;
        const parts=Object.fromEntries(f.formatToParts(ts*1000).map(x=>[x.type,x.value]));
        const day=parts.year+'-'+parts.month+'-'+parts.day;
        if(!day.startsWith(m.id+'-'))throw Error('电网时区与月份不符。');
        out.push({ts,day,month:+parts.month,hour:+parts.hour,mw:mean(values)});
      }
    }
    if(!out.length)throw Error('没有完整小时可用。');
    return out;
  }
  function parseLocal(raw,year=2025){
    const lines=raw.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
    if(/负荷|兆瓦|mw|load|时间|日期|time/i.test(lines[0]))lines.shift();
    const first=Date.UTC(Number(year),0,1)/1000;
    const values=[];
    let stamped;
    for(const line of lines){
      const cells=line.split(/[,;\t]/).map(v=>v.trim().replace(/^"(.*)"$/,'$1'));
      const mw=Number(cells.at(-1));
      if(stamped==null)stamped=cells.length===2;
      if(cells.length!==(stamped?2:1)||!Number.isFinite(mw)||mw<=0)
        throw Error('第 '+(values.length+1)+' 行有缺值、非正数或列数不符。');
      let ts=first+3600*values.length;
      if(stamped){
        const mt=/^(\d{4}-\d\d-\d\d)[ T]([01]\d|2[0-3]):00(?::00)?$/.exec(cells[0]);
        if(!mt)throw Error('时间需为本地整点，如 2025-07-01 00:00。');
        ts=Date.parse(mt[1]+'T'+mt[2]+':00:00Z')/1000;
        if(!Number.isFinite(ts) || new Date(ts*1000).toISOString().slice(0,10)!==mt[1] ||
           (values.length?ts!==values.at(-1).ts+3600:mt[2]!=='00'))
          throw Error('日期无效、未从零点开始、存在重复或缺小时，请检查 '+cells[0]+'。');
      }
      const dt=new Date(ts*1000);
      values.push({day:dt.toISOString().slice(0,10),hour:dt.getUTCHours(),month:dt.getUTCMonth()+1,ts,mw});
    }
    if(!values.length||values.length%24||values.length>8784)throw Error('请提供整日曲线，每日 24 行，至多 366 天。');
    if(!stamped&&values.length>24&&values.length!==8760)throw Error('单列只接收 24 或 8760 点。其他长度请补充日期时间列。');
    return {values,stamped};
  }
  function extreme(rows,key,filter=()=>true){
    let best=null;
    for(const row of rows)if(filter(row)&&(!best||row[key]>best[key]))best=row;
    return best;
  }
  // 按新增风光的同期情景出力对照总负荷，避免重复扣减。
  function diagnostics(rows,firm){
    function at(p){
      if(!p)return null;
      const available=firm+p.solar+p.wind;
      return {...p,available,margin:available-p.gross};
    }
    const all=at(extreme(rows,'gross')), night=at(extreme(rows,'gross',p=>inNight(p.hour)));
    const net=extreme(rows,'net');
    const slice=rows.filter(p=>p.day===net.day);
    const day24=slice.length===24&&slice.every((p,i)=>p.hour===i)?slice:null;
    let ramp=null;
    for(let i=3;i<rows.length;i++){
      const a=rows[i-3],b=rows[i];
      if(a.day!==b.day||b.ts-a.ts!==10800||b.hour-a.hour!==3||b.hour<16||b.hour>22)continue;
      const diff=b.net-a.net;
      if(!ramp||diff>ramp.diff)ramp={diff,day:b.day,from:a.hour,to:b.hour};
    }
    return {all,night,net,day24,ramp};
  }
  function indices(a){
    if(a.length!==24||a.some(v=>!Number.isFinite(v)||v<0)||Math.max(...a)<=0)throw Error('没有完整的 24 小时曲线。');
    const find=(lo,hi,fn)=>{let k=lo;for(let i=lo+1;i<=hi;i++)if(fn(i)>fn(k))k=i;return k};
    const peak=find(0,23,i=>a[i]),noon=find(11,14,i=>-a[i]),night=find(18,21,i=>a[i]);
    const end=find(16,22,i=>a[i]-a[i-3]);
    return {peak,noon,night,end,delta:a[night]-a[noon],ramp:a[end]-a[end-3],rate:100*mean(a)/a[peak]};
  }
  function typical(r,m,k){
    if(r.local)return {count:r.days,raw:r.local};
    const chosen=r.profiles.filter(([mo,kind])=>(!m||m===mo)&&(k===-1||k===kind));
    const count=chosen.reduce((s,a)=>s+a[2],0);
    if(!count)throw Error(r.short+' 无该日型的完整样本。');
    const raw=Array.from({length:24},(_,h)=>chosen.reduce((s,v)=>s+v[2]*v[3][h],0)/count);
    return {raw,count};
  }
  function charge(baseline,percent,mode,evSize=2){
    if(!Number.isFinite(evSize)||evSize<0||evSize>20||!['noon','stagger','midnight'].includes(mode))throw Error('充电参数无效。');
    if(!Number.isFinite(percent)||percent<0||percent>100)throw Error('移峰比例超限。');
    const before=baseline.map((x,h)=>x+(inNight(h)?evSize:0));
    const moved=4*evSize*percent/100;
    const after=before.map((v,i)=>v-(inNight(i)?moved/4:0)+
      (mode==='noon'?(i>=11&&i<=14?moved/4:0):mode==='stagger'?(i<4?moved/4:0):i===0?moved:0));
    return {before,after,moved};
  }
  function runs(test,key,month=0){
    const history=test.regions[key].days, rows=[];
    for(const day of test.dates){
      if(month && Number(day.slice(5,7))!==month)continue;
      const window=[0,7,14,21,28].map(n=>history[shift(day,-n)]);
      if(!window.every(a=>a?.length===24&&a.every(x=>Number.isFinite(x)&&x>0)))throw Error(day+' 缺少检验日或历史观测。');
      for(let i=0;i<24;i++){
        const pool=window.slice(1).map(a=>a[i]), sorted=[...pool].sort((a,b)=>a-b);
        const observed=window[0][i],week=pool[0],med=(sorted[1]+sorted[2])/2;
        rows.push({day,h:i,observed,week,med,pool});
      }
    }
    function score(k,night){
      const part=night?rows.filter(x=>inNight(x.h)):rows;
      if(!part.length)return null;
      const err=part.reduce((s,r)=>s+Math.abs(r[k]-r.observed),0);
      return {mae:err/part.length,wape:err*100/part.reduce((s,r)=>s+r.observed,0),n:part.length};
    }
    return {rows,week:score('week'),med:score('med'),nightWeek:score('week',true),nightMed:score('med',true)};
  }
  root.LoadMetrics={pad,shift,mean,profile,hourly,parseLocal,diagnostics,indices,typical,charge,runs};
})(window);
