/* Volumes in 100 million kWh. Input slopes are percent per degree-day or holiday weight. */
(function(root){
'use strict';
const names={sum:'五省区合计',cn:'全国',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const parts={trend:'基础趋势',cool:'制冷变化',heat:'采暖变化',holiday:'春节错期',days:'天数差异',econ:'工业增速偏离趋势',other:'未解释部分',gap:'累计与分月差额'};
const forecasts={trendOnly:'近六期趋势',platform:'平台原模型',normal:'前期和当期气温修正',lag:'再加前期工业指标',replay:'换入当月气温',explained:'再换入当月工业指标'};
const cases={normal:'近期十年均值',standard:'1991—2020年均值',y1998:'1998年气温',y2016:'2016年气温',summer:'高温夏季',winter:'寒冷冬季',both:'高温夏季与寒冷冬季'};
const sum=(xs,f)=>xs.reduce((a,x)=>a+(typeof f==='function'?f(x):f?x[f]:x),0);
const mean=(xs,f)=>sum(xs,f)/xs.length;
const clip=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const positive=x=>Number.isFinite(x)&&x>0;
const pct=(x,b)=>100*x/b;
const shift=(ym,delta)=>{const i=Number(ym.slice(0,4))*12+Number(ym.slice(-2))-1+delta;return Math.floor(i/12)+'-'+String(1+i%12).padStart(2,'0')};
const prior=y=>shift(y,-12);
const feb=ym=>ym.endsWith('-02');
const days=ym=>new Date(Date.UTC(+ym.slice(0,4),+ym.slice(5),0)).getUTCDate();
const list=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const periods=list(52,i=>shift('2022-07',i)).filter(k=>k.slice(-2)>'02'||['2025-02','2026-02'].includes(k));
const future=list(14,i=>shift('2026-11',i)).filter(k=>!k.endsWith('-01'));
const fitOK=(p,end)=>p?.length===5&&p.slice(0,4).every(Number.isFinite)&&p[0]>=0&&p[0]<=.6&&p[1]>=0&&p[1]<=.35&&p[2]<=0&&p[2]>=-4.5&&p[3]>0&&p[4]<end;
function validate(d){
  if(d.start!=='1991-01'||d.asOf!=='2026-10'||d.metEnd!=='2026-11'||d.regions.map(r=>r.id).join()!=='cn,gd,gx,yn,gz,hn') throw Error('气象与用电资料截止期不一致');
  if(d.urls.length!==44||d.priorLinks.length!==6||[...d.urls,...d.priorLinks].some(v=>!/^https:\/\/www\.(stats|nea)\.gov\.cn\//.test(v)))throw Error('全国资料来源不完整');
  for(const r of d.regions){
    if(r.dd.length!==431||r.dd.some(v=>v.length!==3||!v.every(Number.isFinite)||v[0]<0||v[1]<0))throw Error('度日数缺失或越界');
    if(!fitOK(r.fit,'2026-11')||r.records.length!==periods.length||r.forecast.length!==13)throw Error('期数或估计参数有误');
    r.records.forEach((q,i)=>{
      const pair=feb(q.ym);
      if(q.ym!==periods[i]||!positive(q.a)||!positive(q.b)||(pair?q.iva!==null:!Number.isFinite(q.iva)))throw Error('用电与工业记录不齐');
      if(i>=6&&!fitOK(q.fit,pair?q.ym.slice(0,4)+'-01':q.ym))throw Error('训练期越过预测时点');
      if(q.ym>='2024-03'&&!pair&&!positive(q.platform))throw Error('未找到原模型预测');
      if(q.ym>='2025'&&!(r.ytd[q.ym]?.length===2&&r.ytd[q.ym].every(positive)))throw Error('累计资料不全');
    });
    if(r.forecast.some((q,i)=>q.ym!==future[i]||!positive(q.value)))throw Error('预测基准与实绩期错位');
    if(r.spring.length!==5||r.spring.some((q,i)=>q.year!==2015+i||!positive(q.jan)||!positive(q.feb)))throw Error('春节分月样本待核');
  }
  return d;
}
function weather(r,ym){
  const a=r.dd[(+ym.slice(0,4)-1991)*12+(+ym.slice(5))-1];
  if(!a)throw Error('没有完整气象月 '+ym);
  return {c:a[0],h:a[1],t:a[2]};
}
function norm(r,ym,first,n){
  const vs=list(n,i=>{
    const k=(first+i)+ym.slice(4),q=weather(r,k),z=days(ym)/days(k);
    return {c:q.c*z,h:q.h*z,t:q.t};
  });
  return {c:mean(vs,'c'),h:mean(vs,'h'),t:mean(vs,'t')};
}
function calendar(d,ym){return +ym.slice(5)<=3?d.festivals[ym.slice(0,4)][+ym.slice(5)]:0}
function effects(d,r,ym,p,normal=false){
  const ms=feb(ym)?[shift(ym,-1),ym]:[ym];
  const v=ms.map(m=>{
    const a=normal?norm(r,m,+m.slice(0,4)-10,10):weather(r,m),b=weather(r,prior(m));
    const ratio=days(m)/days(prior(m));
    return {c:a.c-b.c*ratio,h:a.h-b.h*ratio,cal:calendar(d,m)-calendar(d,prior(m))};
  });
  // A 1-2 period has two monthly exposures. Standardise leap February before comparisons.
  const dc=mean(v,'c'),dh=mean(v,'h'),dk=mean(v,'cal');
  const z=[dc,dh,dk].map((x,i)=>x*p[i]/100),raw=sum(z);
  const scale=raw?clip(raw,-.25,.30)/raw:1;
  return {dc,dh,dk,c:z[0]*scale,h:z[1]*scale,k:z[2]*scale,adj:1+raw*scale,
    days:sum(ms,days)/sum(ms,m=>days(prior(m)))};
}
function analysis(d,r){
  const pool=[],out=[];
  let xx=12,xy=0,uu=12,uy=0;
  for(const row of r.records){
    const {ym,a,b,iva,fit}=row,pair=feb(ym);
    const six=pool.slice(-6);
    if(six.length===6){
      const g=sum(six,'a')/sum(six,q=>q.b*effects(d,r,q.ym,fit).adj);
      const e=effects(d,r,ym,fit),n=effects(d,r,ym,fit,true);
      const day=b*e.days,volume=day*g,normal=volume*n.adj,replay=volume*e.adj;
      const xs=six.map(q=>q.iva),dev=pair?null:iva-mean(xs),lagDev=mean(xs.slice(4))-mean(xs.slice(0,4));
      const x=pair?0:clip(dev/5,-2,2),u=clip(lagDev/5,-2,2);
      // Distinct ex-post and one-step fits. Freeze both slopes before observing this label.
      const slope=Math.max(0,xy/xx),lagSlope=Math.max(0,uy/uu);
      const econ=volume*clip(slope*x,-.03,.03),lag=normal+volume*clip(lagSlope*u,-.03,.03);
      if(ym>='2024-03'){
        out.push({ym,a,b,iva,fit,dev,lagDev,slope,lagSlope,g,dc:e.dc,dh:e.dh,dk:e.dk,ref:six.map(q=>q.ym),
          days:day-b,trend:volume-day,cool:volume*e.c,heat:volume*e.h,holiday:volume*e.k,
          econ:pair?null:econ,other:a-replay-econ,gap:0,climate:volume*(e.c+e.h),growth:a-b,excess:replay-normal,neutral:a-(replay-normal),
          platform:row.platform,trendOnly:b*sum(six,'a')/sum(six,'b'),normal,lag:pair?null:lag,replay,explained:replay+econ});
      }
      if(!pair){
        xx+=x*x;xy+=x*clip(a/volume-e.adj,-.15,.15);
        uu+=u*u;uy+=u*clip(a/volume-n.adj,-.15,.15);
      }
    }
    if(!pair)pool.push(row);
  }
  return out;
}
const ids=(d,id)=>d.regions.filter(r=>id==='sum'?r.id!=='cn':r.id===id);
function combine(rows,keys){
  if(!rows.length)throw Error('没有可比资料');
  if(rows.length===1)return {...rows[0]};
  return Object.fromEntries(keys.map(k=>[k,rows.every(r=>r[k]==null)?null:sum(rows,r=>r[k]??0)]));
}
const totals=['a','b','growth','climate','excess','neutral',...Object.keys(parts)];
function history(d,id){
  const all=ids(d,id).map(r=>analysis(d,r));
  return all[0].map((q,i)=>({...combine(all.map(a=>a[i]),[...totals,...Object.keys(forecasts)]),ym:q.ym,ref:q.ref}));
}
function summary(d,id,scope){
  const ytd=scope.startsWith('to'),last=scope.slice(2);
  if(ytd&&last<'2025-02')throw Error('缺少可比累计值');
  const rows=history(d,id).filter(q=>ytd?q.ym.slice(0,4)===last.slice(0,4)&&q.ym<=last:q.ym===scope);
  const result=combine(rows,totals);
  if(ytd){
    const rs=ids(d,id);
    const a=sum(rs,r=>r.ytd[last][0]),b=sum(rs,r=>r.ytd[last][1]);
    result.gap=(a-result.a)-(b-result.b);
    result.neutral=a-result.excess;
    Object.assign(result,{a,b,growth:a-b});
  }
  return {...result,ym:scope,rows};
}
function score(d,id,year='all',sample='all'){
  const rows=history(d,id).filter(q=>!feb(q.ym)&&(year==='all'||q.ym.startsWith(year))&&
    (sample!=='summer'||[6,7,8,9].includes(+q.ym.slice(5)))&&(sample!=='direct'||!q.ym.endsWith('-12')));
  if(!rows.length)throw Error('检验月份为空');
  return Object.entries(forecasts).map(([key,label])=>{
    const abs=sum(rows,r=>Math.abs(r[key]-r.a));
    return {key,label,n:rows.length,wape:pct(abs,sum(rows,'a')),mae:abs/rows.length,bias:pct(sum(rows,key)-sum(rows,'a'),sum(rows,'a')),
      wins:rows.filter(r=>Math.abs(r[key]-r.a)<Math.abs(r.platform-r.a)-1e-7).length};
  });
}
function spring(r){
  const rows=r.spring.map(q=>{
    const feb28=q.feb*28/days(q.year+'-02');
    return {...q,feb28,share:q.jan/(q.jan+feb28),group:q.date.slice(5,7)==='01'?'一月':+q.date.slice(-2)<=10?'二月上旬':'二月中下旬'};
  });
  const early=mean(rows.filter(q=>q.group==='二月上旬'),'share');
  const late=mean(rows.filter(q=>q.group==='二月中下旬'),'share');
  const pair=r.forecast[2].value;
  const checks=rows.filter(q=>q.group!=='一月').map(q=>{
    const peer=rows.find(x=>x.group===q.group&&x.year!==q.year);
    return {year:q.year,peer:peer.year,analog:Math.abs(q.share-peer.share)*100,equal:Math.abs(q.share-31/59)*100};
  });
  return {rows,checks,pair,early,late};
}
function allocation(d,id){
  const arr=ids(d,id).map(spring),pair=sum(arr,'pair'),jan=sum(arr,q=>q.early*q.pair),late=sum(arr,q=>q.late*q.pair);
  return {pair,jan,feb:pair-jan,late,diff:jan-late,daily:pair*31/59,
    // Shares are always derived from volumes, even for the five-region total.
    share:jan/pair,lateShare:late/pair};
}
const defaults={pattern:'y2016',extraC:0,extraH:0,rate:0};
function settings(options){
  const s={...defaults,...options};
  if(!Object.hasOwn(cases,s.pattern)&&!/^y(199[1-9]|20[01]\d|202[0-5])$/.test(s.pattern))throw Error('请选完整历史年');
  for(const [k,limit] of [['extraC',60],['extraH',60],['rate',5]]){
    if(!Number.isFinite(s[k])||Math.abs(s[k])>limit)throw Error('气象或趋势调整超出范围');
  }
  return s;
}
const summer=m=>m>=6&&m<=9;
const winter=m=>m===12||m<=2;
function scenarioMonth(r,ym,s){
  const m=+ym.slice(-2);
  const normal=norm(r,ym,m<=10?2017:2016,10);
  let path=normal,source=m<=10?'2017—2026':'2016—2025';
  if(s.pattern==='standard'){
    path=norm(r,ym,1991,30);source='1991—2020';
  }else if(s.pattern.startsWith('y')){
    source=s.pattern.slice(1);path=norm(r,ym,Number(source),1);
  }else if((summer(m)&&['both','summer'].includes(s.pattern))||(winter(m)&&['both','winter'].includes(s.pattern))){
    // Stress only the target degree-day index. The opposite season remains at its reference.
    const field=summer(m)?'c':'h';
    const ranked=list(35,i=>({...norm(r,ym,1991+i,1),year:1991+i})).sort((a,b)=>a[field]-b[field]||a.year-b.year);
    const q=ranked[Math.ceil(.9*ranked.length)-1];
    path={...normal,[field]:Math.max(normal[field],q[field])};source=(field==='c'?'制冷':'采暖')+'第32位 · '+q.year;
  }
  const c=Math.max(0,path.c+(summer(m)?s.extraC:0)),h=Math.max(0,path.h+(winter(m)?s.extraH:0));
  return {source,nc:normal.c,nh:normal.h,c,h,dc:c-normal.c,dh:h-normal.h};
}
function pathFor(r,s){
  const j=spring(r),first=j.pair*j.early;
  const refs=[first,j.pair-first,...r.forecast.slice(3).map(q=>q.value)];
  return refs.map((base,i)=>{
    const ym=shift('2027-01',i),v=scenarioMonth(r,ym,s);
    const cool=base*v.dc*r.fit[0]/100,heat=base*v.dh*r.fit[1]/100;
    const rate=base*s.rate/100;
    return {...v,ym,base,cool,heat,rate,climate:cool+heat,value:base+cool+heat+rate,change:cool+heat+rate};
  });
}
const pathFields=['base','cool','heat','rate','climate','value','change'];
function project(d,id,options={}){
  const s=settings(options),regions=ids(d,id),all=regions.map(r=>pathFor(r,s));
  const rows=all[0].map((x,i)=>({...combine(all.map(q=>q[i]),pathFields),ym:x.ym}));
  const prior=sum(regions,r=>r.ytd[d.asOf][0]+r.forecast[0].value+r.forecast[1].value);
  const a=combine(rows,pathFields);
  const warm=combine(rows.slice(5,9),pathFields),cold=combine([rows[0],rows[1],rows[11]],pathFields);
  if(!rows.every(x=>positive(x.value)))throw Error('试算超出合理范围，请调整参数');
  return {...a,rows,prior,options:s,warm,cold,baseRate:pct(a.base-prior,prior),growth:pct(a.value-prior,prior),
    top:rows.reduce((x,y)=>Math.abs(y.change)>Math.abs(x.change)?y:x)};
}
function update(d,id){
  const arr=ids(d,id).map(r=>{
    const base=r.forecast[0].value,q=weather(r,'2026-11'),n=norm(r,'2026-11',2016,10);
    const dc=q.c-n.c,dh=q.h-n.h,cool=base*dc*r.fit[0]/100,heat=base*dh*r.fit[1]/100;
    const annual=r.ytd[d.asOf][0]+base+r.forecast[1].value;
    return {base,dc,dh,cool,heat,change:cool+heat,value:base+cool+heat,annual,revised:annual+cool+heat};
  });
  return combine(arr,['base','cool','heat','change','value','annual','revised']);
}
function sensitivity(d,id){
  const rr=ids(d,id);
  const cool=sum(rr,r=>r.forecast[7].value*r.fit[0]/10); // July
  const heat=sum(rr,r=>r.forecast[12].value*r.fit[1]/10); // December
  const july=sum(rr,r=>r.forecast[7].value),dec=sum(rr,r=>r.forecast[12].value);
  return {cool,heat,july,dec,coolPct:pct(cool,july),heatPct:pct(heat,dec)};
}
const api={names,parts,forecasts,cases,defaults,validate,weather,calendar,norm,history,summary,score,spring,allocation,project,update,sensitivity,settings,shift,sum,mean,ids,pct,days,periods};
if(typeof module==='object'&&module.exports)module.exports=api;
root.ClimateCore=api;
})(typeof window==='object'?window:globalThis);
