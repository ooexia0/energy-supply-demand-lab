/* Single-month model, all amounts in 100 million kWh. Province results are summed, never rescaled. */
(function(root){
'use strict';
const names={sum:'五省区合计',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const types={
  annual:['年电量','亿千瓦时/年','不填'],al:['电解铝','万吨/年','千瓦时/吨'],si:['工业硅','万吨/年','千瓦时/吨'],
  car:['整车制造','万辆/年','千瓦时/辆'],parts:['汽车零部件','万套/年','千瓦时/套'],
  it:['数据中心','IT负荷（兆瓦）','PUE'],charge:['充换电','站端输入功率（兆瓦）','不填']
};
const modes={plan:'公开计划试算',demo:'五类教学算例',local:'本地项目表'};
const scenarios={late:'延后及低利用',base:'基准假设',early:'提前及高利用'};
const sum=(a,k)=>a.reduce((s,x,i)=>s+(typeof k==='function'?k(x,i):k?x[k]:x),0);
const finite=Number.isFinite,positive=n=>finite(n)&&n>0;
const range=(v,a,b)=>finite(v)&&v>=a&&v<=b;
const clip=(x,a,b)=>Math.min(b,Math.max(a,x));
const pct=(a,b)=>100*(a/b-1);
const re=/^20\d{2}-(0[1-9]|1[0-2])$/;
const index=m=>Number(m.slice(0,4))*12+Number(m.slice(-2))-1;
const shift=(m,s)=>{const x=index(m)+s;return Math.floor(x/12)+'-'+String(x%12+1).padStart(2,'0')};
const prev=m=>shift(m,-12);
const block=m=>m.endsWith('-02')?[shift(m,-1),m]:[m];
const days=m=>new Date(Date.UTC(+m.slice(0,4),+m.slice(-2),0)).getUTCDate();
const periods=(m,n)=>Array.from({length:n},(_,i)=>shift(m,i)).filter(t=>!t.endsWith('-01'));
const defaults={lag:3,delta:15};
function validate(d){
  if(d.asOf!=='2026-10'||d.regions.map(r=>r.id).join()!=='gd,gx,yn,gz,hn'||d.ref.join()!==periods('2025-05',18).join()||
    d.months.join()!==periods('2026-11',14).join())throw Error('用电基期和预测窗口不一致');
  for(const r of d.regions){
    if(!positive(r.ytd)||!positive(r.last)||r.history.length!==17||r.start.length!==6||r.prior.length!==6||r.weather.length!==13||
      ![...r.history,...r.start,...r.prior,...r.weather].every(positive))throw Error('省级预测输入不完整');
    if(r.start.some((x,i)=>Math.abs(x-r.history[i+11])>.00501||Math.abs(r.prior[i]-r.history[i])>.00501))throw Error('近期趋势与月表不一致');
  }
  if(d.gx.cases.length!==28||d.gx.cases.some(q=>q.refs.length!==6||q.refs.some(t=>t>=q.ym)))throw Error('回测引用了当期或未来月份');
  if([...d.plan,...d.track].some(p=>![p.url,p.second||p.url].every(u=>/^https:\/\/[a-z0-9.-]+\//i.test(u))))throw Error('公开资料链接无效');
  return d;
}
function make(id,region,name,type,size,unit,start,ramp,use,exit='',site=id,part='全口径'){
  return {id,region,name,type,size,unit,start,ramp,use,exit,site,part,past:null,on:true};
}
function preset(d,mode){
  if(mode==='plan')return d.plan.map(p=>make(p.id,'gd',p.name,'annual',p.cap/10000,0,p.start,6,70));
  if(mode==='demo')return [
    make('D01','gd','整车新线示例','car',10,800,'2027-03',6,80),
    make('D02','gx','铝厂旧线退出示例','al',8,13400,'2024-01',1,85,'2027-04','铝厂示例','旧线'),
    make('D03','gx','铝厂新线承接示例','al',10,13000,'2027-04',4,85,'','铝厂示例','新线'),
    make('D04','yn','工业硅爬坡示例','si',5,12000,'2026-06',8,75),
    make('D05','gz','智算机楼示例','it',40,1.2,'2026-08',12,70),
    make('D06','hn','重卡充换电示例','charge',12,0,'2026-03',6,15)
  ];
  return [];
}
function capacity(p){
  if(p.type==='annual')return p.size;
  if(p.type==='charge'||p.type==='it')return p.size*(p.type==='it'?p.unit:1)*8760/1e5;
  return p.size*p.unit/10000;
}
function clean(x){return String(x??'').trim().normalize('NFKC').toLowerCase().replace(/[\s\u200b]+/g,'')}
function check(d,rows){
  if(!Array.isArray(rows)||rows.length>300)throw Error('每次最多核对300条项目记录');
  const codes=new Set(),sites=new Map(),used=new Set();
  for(const [i,p] of rows.entries()){
    const fail=t=>{throw Error('第'+(i+1)+'条记录，'+t)};
    if(!Object.hasOwn(names,p.region)||p.region==='sum'||!Object.hasOwn(types,p.type))fail('省区或行业无效');
    if(![p.id,p.site,p.part,p.name].every(x=>typeof x==='string'&&clean(x)&&x.length<=80&&!/[\u0000-\u001f]/.test(x)))fail('编号、名称、场址和分项均须填写，限80字');
    if(codes.has(clean(p.id)))fail('项目编号重复');codes.add(clean(p.id));
    if(!re.test(p.start)||p.exit&&(!re.test(p.exit)||p.exit<=p.start))fail('请检查投产月和停运月，月份格式为2027-03');
    if(!Number.isInteger(p.ramp)||!range(p.ramp,1,120)||!range(p.use,0,100)||!positive(p.size))fail('规模须为正数，达产期1—120个月，利用水平0—100%');
    if(p.type==='it'?!range(p.unit,1,3):['charge','annual'].includes(p.type)?p.unit!==0:!positive(p.unit))fail('单位电耗须为正，PUE范围1—3。年电量、充换电无需单位参数');
    if(!positive(capacity(p))||capacity(p)>1e5)fail('折算年电量异常，请检查计量单位');
    if(p.past!==null){
      if(!Array.isArray(p.past)||p.past.length!==d.ref.length||p.past.some(x=>!finite(x)||x<0))fail('历史电量须逐期填齐并且非负');
      p.past.forEach((x,i)=>{if(x>0&&!block(d.ref[i]).some(m=>m>=p.start&&(!p.exit||m<p.exit)))fail(d.ref[i]+'用电与投产或停运月份冲突')});
    }
    if(!p.on)continue;
    const site=p.region+'|'+clean(p.site),part=clean(p.part),title=p.region+'|'+clean(p.name);
    const list=sites.get(site)||[];
    if(used.has(title))fail('同一省区内项目名称重复');
    if(list.includes(part)||list.includes('全口径')||(list.length&&part==='全口径'))fail('同场址全口径与分期或重复分项不能同时计入');
    used.add(title);list.push(part);sites.set(site,list);
  }
  return rows;
}
function scenario(p,key,s=defaults){
  if(!Object.hasOwn(scenarios,key)||!Number.isInteger(s.lag)||!range(s.lag,0,12)||!range(s.delta,0,50))throw Error('月份调整限0—12的整数，利用水平调整限0—50个百分点');
  const direction=(key==='early'?1:key==='late'?-1:0);
  // Freeze both historical observations and already commissioned assets under all scenarios.
  if(p.start<='2026-10'||!direction)return p;
  const t=shift(p.start,-direction*s.lag);
  return {...p,start:t<'2026-11'?'2026-11':t,use:clip(p.use+direction*s.delta,0,100)};
}
function energy(p,m){
  if(m<p.start||p.exit&&m>=p.exit)return 0;
  const factor=Math.min(1,(index(m)-index(p.start)+1)/p.ramp);
  return capacity(p)*p.use/100*factor*days(m)/365;
}
function trajectory(d,p,key,s){
  const next=scenario(p,key,s),hist=p.past||d.ref.map(t=>sum(block(t),m=>energy(p,m)));
  const a=sum(hist.slice(-6)),b=sum(hist.slice(0,6));
  return {p,next,hist,a,b,amount:d.months.map(t=>sum(block(t),m=>energy(next,m)))};
}
const fields=['base','full','stock','trend','included','net','result','raw','rest'];
const collect=(a,keys=fields)=>Object.fromEntries(keys.map(k=>[k,sum(a,k)]));
function province(d,r,items){
  const hs=d.ref.map((_,i)=>sum(items,q=>q.hist[i]));
  hs.forEach((v,i)=>{if(v>=r.history[i])throw Error(r.name+d.ref[i]+'所选项目历史用电已达到省级电量，请核对单位和重复范围')});
  const a=sum(r.start),b=sum(r.prior),pa=sum(items,'a'),pb=sum(items,'b');
  if(a<=pa||b<=pb)throw Error('剔除项目后没有可用的趋势基数');
  const g=a/b,j=(a-pa)/(b-pb);
  const rows=d.months.map((ym,i)=>{
    // 2027 Nov-Dec carry the residual provincial base, never a second copy of project demand.
    const n=i>10?2:1,first=i>10?i-11:i;
    const pos=d.ref.indexOf(prev(d.months[first]));
    const x=r.history[pos],w=r.weather[first],base=x*w*g**n,rest=(x-hs[pos])*w*j**n;
    const details=items.map(t=>{
      const stock=t.hist[pos]*w*g**n;
      // Exactly allocate the trend effect. g-j=sum(a_i-g*b_i)/(B-sum b_i).
      const trend=(x-hs[pos])*w*(t.a-g*t.b)/(b-pb)*(n===2?g+j:1);
      const full=t.amount[i],included=stock+trend;
      return {id:t.p.id,full,stock,trend,included,net:full-included};
    });
    const v=collect(details,fields.slice(1,6));
    if(!positive(rest)||!finite(v.net)||Math.abs(base-rest-v.included)>1e-7)throw Error('分项与全社会用电量不一致');
    return {ym,base,rest,...v,result:rest+v.full,raw:base+v.full,details,x,w,power:n,month:d.ref[pos],strip:hs[pos]};
  });
  const projects=items.map(t=>{
    const a27=collect(rows.slice(2).map(q=>q.details.find(x=>x.id===t.p.id)),fields.slice(1,6));
    const old=sum(t.hist.slice(8))+sum(t.amount.slice(0,2));
    return {...a27,...t,old,increase:a27.full-old};
  });
  return {r,id:r.id,name:r.name,rows,projects,a,b,pa,pb,g,j};
}
function summarize(results,id='sum'){
  const group=results.filter(x=>id==='sum'||x.id===id);
  if(!group.length)throw Error('区域无效');
  const rows=group[0].rows.map((q,i)=>({ym:q.ym,...collect(group.map(x=>x.rows[i]))}));
  const recent=sum(group,x=>x.r.ytd),prior=sum(group,x=>x.r.last);
  const tail=collect(rows.slice(0,2)),year=collect(rows.slice(2)),current=recent+tail.result,base26=recent+tail.base;
  const projects=group.flatMap(a=>a.projects);
  return {id,rows,year,tail,recent,prior,current,base26,baseRate:pct(year.base,base26),rate:pct(year.result,current),
    currentRate:pct(current,prior),projects,old:sum(projects,'old'),increase:sum(projects,'increase')};
}
function run(d,rows,key='base',s=defaults){
  check(d,rows);
  const projects=rows.filter(x=>x.on).map(x=>trajectory(d,x,key,s));
  return d.regions.map(r=>province(d,r,projects.filter(x=>x.p.region===r.id)));
}
function historical(d,index=5){
  if(!Number.isInteger(index)||index<0||index>=d.gx.names.length)throw Error('行业序号无效');
  const h=d.gx.hist,value=t=>h[t].parts[index];
  return d.gx.cases.map(q=>{
    const pa=sum(q.refs,value),pb=sum(q.refs,t=>value(prev(t))),old=value(prev(q.ym));
    const g=q.start/q.prior,j=(q.start-pa)/(q.prior-pb);
    const full=old*pa/pb,base=q.base*g*q.factor,rest=(q.base-old)*j*q.factor;
    const stock=old*g*q.factor,trend=(q.base-old)*(g-j)*q.factor;
    const result=rest+full,naive=base+(full-old),raw=base+full;
    if(Math.abs(base-q.platform)>1e-5||Math.abs(base-stock-trend-rest)>1e-7||!positive(rest))throw Error('历史电量无法核对');
    return {...q,index,pa,pb,old,full,base,stock,trend,rest,result,naive,raw,observed:value(q.ym)};
  });
}
function score(rows,k){
  const err=sum(rows,q=>Math.abs(q[k]-q.actual)),volume=sum(rows,'actual');
  return {n:rows.length,wape:100*err/volume,mae:err/rows.length,bias:pct(sum(rows,k),volume),
    wins:rows.filter(q=>Math.abs(q[k]-q.actual)<Math.abs(q.base-q.actual)-1e-8).length};
}
const cfg=['编号','省区','项目名称','场址','分项','类型','规模','单位电耗或PUE','投产月','达产月数','稳定利用水平%','停运月','纳入'];
const headers=d=>[...cfg,...d.ref.map(t=>t==='2026-02'?'2026年1-2月':t)];
function inputRows(d,rows){
  return [headers(d),...rows.map(p=>[p.id,names[p.region],p.name,p.site,p.part,types[p.type][0],p.size,p.unit||'',p.start,p.ramp,p.use,p.exit,p.on?'是':'否',...(p.past||d.ref.map(()=>''))])];
}
function parse(d,txt){
  const source=String(txt).replace(/^\ufeff/,'').replace(/\r/g,'').replace(/\n+$/,'');
  if(!source||source.length>800000)throw Error('请提供不超过300条的模板数据');
  const lines=source.split('\n'),sep=lines[0].includes('\t')?'\t':',';
  function cells(line){
    const out=[];let q=false,v='';
    for(let i=0;i<line.length;i++){
      const c=line[i];
      if(c==='"'){if(q&&line[i+1]==='"'){v+='"';i++}else q=!q}
      else if(c===sep&&!q){out.push(v.trim());v=''}else v+=c;
    }
    if(q)throw Error('请检查引号，单元格内不支持换行');
    return [...out,v.trim()];
  }
  const head=headers(d);
  if(cells(lines[0]).join('|')!==head.join('|')||lines.length<2)throw Error('请使用下载模板并保留表头，月份列不可删除');
  const byName=(obj,x)=>Object.keys(obj).find(k=>obj[k]===x||obj[k][0]===x&&Array.isArray(obj[k]));
  const num=v=>/^(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?$/.test(v)?Number(v):NaN;
  const rows=lines.slice(1).filter(t=>t.trim()).map((line,i)=>{
    const c=cells(line);
    if(c.length!==head.length)throw Error('第'+(i+1)+'行列数有误，请保留空列');
    const [id,area,name,site,part,type,size,unit,start,ramp,use,end,on,...h]=c;
    if(!['是','否'].includes(on))throw Error('纳入列只能填是或否');
    const p=make(id,byName(names,area),name,byName(types,type),num(size),unit?num(unit):0,start,num(ramp),num(use),end,site,part);
    p.on=on==='是';
    if(h.some(Boolean))p.past=h.map(num);
    return p;
  });
  if(!rows.length)throw Error('没有有效项目行');
  check(d,rows);run(d,rows);return rows;
}
const api={names,types,modes,scenarios,defaults,fields,validate,check,make,preset,scenario,energy,capacity,trajectory,run,summarize,historical,score,sum,prev,shift,periods,inputRows,parse};
if(typeof module==='object'&&module.exports)module.exports=api;
root.ProjectCore=api;
})(typeof window==='object'?window:globalThis);
