/* 预测减实绩为偏差。先独立预测，再在既有总量约束下给出分项估计；前者用于检验分项法。 */
(function(root){
'use strict';
const signals={base:'原模型',iva:'工业增加值',product:'产品产量',both:'两项同时加入'};
const focusNames=['工业','高技术及装备制造业','充换电服务业','互联网数据服务'];
const sum=(a,k)=>a.reduce((v,q)=>v+(k?q[k]:q),0);
const prior=ym=>String(+ym.slice(0,4)-1)+ym.slice(4);
const pos=n=>Number.isFinite(n)&&n>0;
const rate=(x,y)=>y>0?100*(x/y-1):null;
const pct=(x,y)=>y?x*100/y:null;
const index=a=>new Map(a.map(q=>[q.ym,q]));
const dates=a=>a.every((q,i)=>/^\d{4}-(0[1-9]|1[0-2])$/.test(q.ym)&&(!i||a[i-1].ym<q.ym));
const validURL=s=>/^https:\/\/(www\.nea\.gov\.cn|xbj\.nea\.gov\.cn|economy\.neamco\.com|nyj\.guizhou\.gov\.cn|paper\.people\.com\.cn|finance\.yunnan\.cn|disc\.static\.szse\.cn)\/[a-zA-Z0-9_/.\-#=]+$/.test(s);
function validate(d){
  if(d.asOf!=='2026-10'||d.groups.map(r=>r.id).join()!=='cn,gx,hn'||d.regions.map(r=>r.id).join()!=='gd,gx,yn,gz,hn')throw Error('统计范围或数据版本不一致');
  d.groups.forEach((g,i)=>{
    if(g.history.length!==[53,52,49][i]||g.names.length!==[4,11,2][i]||g.tests.length!==28||g.future.length!==13||
       ![g.history,g.tests,g.future].every(dates)||g.history.at(-1).ym!==d.asOf||g.tests.at(-1).ym!==d.asOf||
       g.future[0].ym!=='2026-11'||g.future.at(-1).ym!=='2027-12')throw Error('分项日期或数量有误');
    for(const q of g.history){
      if(!pos(q.total)||q.values.length!==g.names.length||!q.values.every(pos)||Math.abs(sum(q.values)-q.total)>(i===0?2.001:.02001)||
        (i===0&&!validURL(q.url))||(i===1&&Math.abs(sum(q.values.slice(0,8))-q.secondary)>.00001))throw Error(g.name+'原值与总量不匹配 '+q.ym);
    }
    if([...g.tests,...g.future].some(q=>!pos(q.value)))throw Error('总量基准缺失');
  });
  if(d.focus.length!==8||!dates(d.focus)||d.focus.some((r,i)=>!validURL(r.url)||r.ym!=='2026-'+String(i+3).padStart(2,'0')||r.values.length!==4||!r.values.every(pos)||!r.rates.every(Number.isFinite))||d.releases.some(q=>!validURL(q.url)))throw Error('重点行业资料有误');
  for(const r of d.regions){
    if(r.variants.length!==2)throw Error('指标时滞缺失');
    for(const [j,set] of r.variants.entries()){
      if(!dates(set)||set.length!==29||set.at(-1).ym!=='2026-11')throw Error('分省检验月份有误');
      for(const [i,q] of set.entries()){
        if(q.end>=q.ym||(j&&q.end>priorMonth(priorMonth(q.ym)))||
          (i===28?q.actual!==null:!pos(q.actual))||!Object.keys(signals).every(k=>pos(q[k])))throw Error('分省检验数据有误');
      }
    }
  }
  return d;
}
function priorMonth(ym){
  const [y,m]=ym.split('-').map(Number);
  return m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0');
}
function factors(past){
  const map=index(past);
  const sample=past.filter(r=>r.ym.slice(5)>'02'&&map.has(prior(r.ym))).slice(-6);
  if(sample.length!==6)return null;
  const old=sample.map(q=>map.get(prior(q.ym)));
  const multiplier=key=>sum(sample.map(key))/sum(old.map(key));
  return {months:sample.map(q=>q.ym),total:multiplier(q=>q.total),values:sample[0].values.map((_,i)=>multiplier(q=>q.values[i]))};
}
function allocate(values,total){
  if(!pos(total)||!values.every(pos))throw Error('分项基数不完整');
  const k=total/sum(values);
  return values.map(x=>x*k);
}
// All forecasts for month t are fixed before the observations of t are read.
function hindcast(g,ym,target){
  const past=g.history.filter(q=>q.ym<ym);
  const f=factors(past),ref=index(past).get(prior(ym));
  if(!f||!ref)return null;
  const raw=ref.values.map((x,i)=>x*f.values[i]),direct=ref.total*f.total;
  return {ym,raw,direct,split:sum(raw),target,adjusted:allocate(raw,target),months:f.months,ref:ref.values};
}
function roll(g){
  const actual=index(g.history);
  return g.tests.map(t=>{
    const model=hindcast(g,t.ym,t.value),q=actual.get(t.ym);
    if(!model||!q)throw Error(g.name+'缺少可比同期值 '+t.ym);
    return {...model,actual:q.total,values:q.values,gap:q.total-sum(q.values),kind:q.kind};
  });
}
function explain(g,r,mode='adjusted'){
  if(!['raw','adjusted'].includes(mode))throw Error('分解方式错误');
  const chosen=r[mode];
  const parts=g.names.map((name,i)=>({name,raw:r.raw[i],pred:chosen[i],actual:r.values[i],err:chosen[i]-r.values[i],effect:(chosen[i]-r.values[i])*100/r.actual}));
  const error=sum(chosen)-r.actual;
  const gap=Math.abs(r.gap)<1e-8?0:-r.gap;
  const positive=sum(parts.map(x=>Math.max(x.err,0))),negative=sum(parts.map(x=>Math.min(x.err,0)));
  const biggest=parts.slice().sort((a,b)=>Math.abs(b.err)-Math.abs(a.err))[0];
  return {parts,error,positive,negative,gap,biggest,total:sum(chosen),cancel:Math.min(positive,-negative)};
}
function metric(rows,field,actual=q=>q.actual){
  const volume=sum(rows.map(actual));
  if(!rows.length||!pos(volume))return {wape:null,bias:null,mae:null,n:0};
  const errors=rows.map(q=>(typeof field==='function'?field(q):q[field])-actual(q));
  return {wape:pct(sum(errors.map(Math.abs)),volume),bias:pct(sum(errors),volume),mae:sum(errors.map(Math.abs))/rows.length,n:rows.length};
}
function summary(g,year='all',mode='adjusted',directOnly=false){
  const data=roll(g).filter(q=>(year==='all'||q.ym.startsWith(year+'-'))&&(!directOnly||q.kind!=='residual'));
  if(!data.length)throw Error('没有共同月份');
  const gross=sum(data.flatMap(t=>t.values.map((x,j)=>Math.abs(t[mode][j]-x))));
  const sectors=g.names.map((name,j)=>{
    const err=sum(data.map(q=>Math.abs(q[mode][j]-q.values[j])));
    return {name,err,share:pct(err,gross),...metric(data,q=>q[mode][j],q=>q.values[j]),independent:metric(data,q=>q.raw[j],q=>q.values[j]).wape};
  });
  return {data,sectors,gross,split:metric(data,'split'),target:metric(data,'target'),direct:metric(data,'direct'),
    wins:data.filter(q=>Math.abs(q.split-q.actual)<Math.abs(q.direct-q.actual)-1e-8).length};
}
function project(g){
  const f=factors(g.history),old=index(g.history),all=[];
  for(const t of g.future){
    const key=prior(t.ym),carry=all.find(q=>q.ym===key),base=old.get(key);
    const proxy=t.ym.endsWith('-02')&&g.id!=='cn';
    if(!base&&!carry)throw Error('缺少分项基数 '+key);
    const values=carry?carry.raw:proxy?base.values.map((v,i)=>v+old.get('2025-12').values[i]):base.values;
    const raw=values.map((v,i)=>v*f.values[i]);
    const adjusted=allocate(raw,t.value);
    const basis=proxy?'冬季两月结构估计':carry?'上年分项预测':base.kind==='residual'?'年度差额':base.kind==='pair'?'上年1—2月合计':'上年同月';
    all.push({ym:t.ym,value:t.value,basis,prior:proxy?null:carry?carry.adjusted:values,raw:proxy?null:raw,adjusted,months:f.months});
  }
  const next=all.slice(2);
  const annual=g.names.map((_,i)=>sum(next.map(t=>t.adjusted[i])));
  return {rows:all,year:{ym:'2027',value:sum(next,'value'),basis:'按各期汇总',adjusted:annual,prior:null,raw:null},f};
}
function shock(row,i,shift){
  if(!Number.isInteger(i)||!pos(row.adjusted[i])||!Number.isFinite(shift)||Math.abs(shift)>30)throw Error('调整范围为 −30% 至 30%');
  const base=row.adjusted[i],delta=base*shift/100;
  return {base,delta,part:base+delta,total:row.value+delta,percent:pct(delta,row.value)};
}
// The first ten scored periods are warm-up only. The next choice never sees its own outcome.
function select(prev){
  const window=prev.slice(-10),key=Object.keys(signals);
  if(window.length<10)return {choice:'base',n:window.length,wins:0,gain:0};
  const origin=metric(window,'base').wape;
  const choices=key.slice(1).map(k=>({choice:k,gain:origin-metric(window,k).wape,
    wins:window.filter(q=>Math.abs(q[k]-q.actual)<Math.abs(q.base-q.actual)-1e-8).length}));
  const eligible=choices.filter(t=>t.gain>=.1&&t.wins>=6).sort((a,b)=>b.gain-a.gain);
  return {n:10,start:window[0].ym,through:window.at(-1).ym,...(eligible[0]||{choice:'base',gain:0,wins:0})};
}
function pick(reg,lag=1){
  if(![1,2].includes(lag))throw Error('工业时滞无效');
  const set=reg.variants[lag-1],test=[];
  for(const [i,r] of set.entries()){
    if(i<10)continue;
    const choice=select(set.slice(0,i));
    test.push({...r,...choice,chosen:r[choice.choice]});
  }
  const next=test.pop();
  return {name:reg.name,product:reg.product,id:reg.id,test,next};
}
function compare(regions,lag=1,yr='all'){
  const all=regions.map(r=>pick(r,lag));
  const get=arr=>Object.fromEntries(['base','iva','product','both','chosen','actual'].map(k=>[k,arr[0][k]===null?null:sum(arr,k)]));
  const joint=all[0].test.map((q,j)=>{
    const a=all.map(r=>r.test[j]);
    if(a.some(v=>v.ym!==q.ym))throw Error('省区检验时点不一致');
    return {ym:q.ym,...get(a)};
  });
  all.push({id:'sum',name:'五省区合计',test:joint,next:{ym:'2026-11',...get(all.map(r=>r.next))}});
  return all.map(r=>{
    const obs=r.test.filter(q=>yr==='all'||q.ym.startsWith(yr+'-'));
    const scores=Object.fromEntries([...Object.keys(signals),'chosen'].map(k=>[k,metric(obs,k).wape]));
    return {...r,test:obs,scores,gain:scores.base-scores.chosen,wins:obs.filter(q=>Math.abs(q.chosen-q.actual)<Math.abs(q.base-q.actual)-1e-8).length};
  });
}
function shortRun(rows){
  const mean3=(i,j)=>sum(rows.slice(i-3,i).map(q=>q.values[j]))/3;
  return focusNames.map((name,j)=>{
    const tests=rows.slice(3).map((r,i)=>({ym:r.ym,actual:r.values[j],last:rows[i+2].values[j],avg:mean3(i+3,j)}));
    return {name,tests,level:rows.at(-1).values[j],rate:rows.at(-1).rates[j],avg:mean3(rows.length,j),lastScore:metric(tests,'last').wape,avgScore:metric(tests,'avg').wape};
  });
}
// A single private province. Never write, upload or merge the user's pasted observations.
function localTable(reg,text){
  const split=x=>x.split(/[,，\t]/).map(v=>v.trim().replace(/^"([^"]*)"$/,'$1'));
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r?\n/).filter(q=>q.trim());
  if(lines.length<3||lines.length>61)throw Error('请粘贴带表头的2022年3月至2026年10月单月值');
  const head=split(lines[0]),labels=head.slice(2);
  if(head[0]!=='月份'||head[1]!=='全社会'||!labels.length||labels.length>12||new Set(head).size!==head.length||
     labels.some(k=>!/^([\u3400-\u9fffA-Za-z0-9])[\u3400-\u9fffA-Za-z0-9、（）()· /-]{0,25}$/.test(k)||k==='其余用电'))throw Error('前两列为月份和全社会，其后填写1至12个不重复的行业名称');
  const history=[],seen=new Set(),ref=index(reg.variants[0]);
  for(const [i,t] of lines.slice(1).entries()){
    const [ym,...xs]=split(t),bad=x=>{throw Error('第'+(i+2)+'行'+x)};
    if(!/^\d{4}-(0[3-9]|1[012])$/.test(ym)||ym<'2022-03'||ym>'2026-10'||seen.has(ym))bad('月份无效、重复或超出范围');
    seen.add(ym);
    if(xs.length!==head.length-1||xs.some(x=>!/^\d+(\.\d+)?$/.test(x)||!pos(+x)||+x>100000))bad('行业及总量应为正数，缺月请跳过整行');
    const [total,...values]=xs.map(Number);
    if(ref.has(ym)&&Math.abs(total-ref.get(ym).actual)>.51)bad('全社会电量和所选省区月表相差超过0.51亿千瓦时，请核对地区、单位及统计口径');
    const other=total-sum(values);
    if(other<=1e-6)bad('行业合计应小于全社会用电量，请只填写部分互不重叠的行业');
    history.push({ym,values:[...values,other],total,kind:'month'});
  }
  history.sort((a,b)=>a.ym.localeCompare(b.ym));
  const g={name:reg.name,id:reg.id,history,names:[...labels,'其余用电']};
  const tests=reg.variants[0].filter(q=>q.actual&&seen.has(q.ym)&&hindcast(g,q.ym,q.base)).map(q=>({ym:q.ym,value:q.base}));
  if(!tests.length)throw Error('至少需要一个2024年3月以后的检验月、上年同月和此前六组同月同比数据');
  g.tests=tests;
  const result=roll(g);
  const next=seen.has('2026-10')?hindcast(g,'2026-11',ref.get('2026-11').base):null;
  return {g,result,next};
}
const api={localTable,validate,signals,focusNames,roll,summary,explain,project,shock,compare,shortRun,pick,metric,select,hindcast,allocate,factors,prior,pct,rate,sum};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.SectorCore=api;
})(globalThis);
