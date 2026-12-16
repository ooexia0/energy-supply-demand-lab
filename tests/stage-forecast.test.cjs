/* 第二阶段本地回归。只读取仓库台账。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const R=require('../monthly-register.js'),F=require('../stage-forecast.js');
const source=Object.fromEntries(['monthly','national','cities','industry','sector','project','climate'].map(k=>[k,JSON.parse(fs.readFileSync(path.join(__dirname,'..','data','forecast',k+'-study.json'),'utf8').replace(/^\uFEFF/,''))]));
const r=R.load(source,[]);
const close=(a,b,tol=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' ≠ '+b);
const ids=[...R.provinces,'cn'],sum=(list,fn=x=>x)=>list.reduce((a,x)=>a+fn(x),0);
test('分省、五省区及全国预测逐月配平。春节错期只重分首两月',()=>{
  const by=R.provinces.map(id=>F.combined(r,id,{},'detail'));
  const group=F.combined(r,'sum',{},'detail');
  group.rows.forEach((x,i)=>close(x.value,sum(by,z=>z.rows[i].value)));
  for(const id of ids){
    const x=F.combined(r,id,{},'detail'),y=F.combined(r,id,{split:'manual',jan:50},'detail');
    close(x.future,y.future);
    const feb=y.rows.find(z=>z.ym==='2027-02'),jan=y.rows.find(z=>z.ym==='2027-01');
    close(jan.value,feb.value);close(jan.value+feb.value,y.list[0].rows.find(z=>z.ym==='2027-02').detail.value);
    for(const z of x.rows){
      assert.ok(z.value>0);close(z.value,z.anchor+z.day+z.pace+z.anomaly+z.weekday+z.climate+z.economy);
    }
  }
});
test('更改尚未发生的实绩、工业和气象资料，起报模型、各步预测和组合权重不变',()=>{
  const altered=JSON.parse(JSON.stringify(source)),stop='2025-05';
  for(const a of altered.monthly.regions)for(const x of a.history)if(x.ym>stop&&x.monthly!=null)x.monthly*=1.4;
  for(const a of altered.industry.regions)for(const x of a.facts)if(x.ym>stop)x.iva=100;
  for(const c of altered.climate.regions){
    for(const z of c.records)if(z.ym>stop){z.a*=3;z.b*=1.5;z.iva=-30}
    c.dd.forEach((x,i)=>{if(R.shift(altered.climate.start,i)>stop)x[0]+=250});
    c.fit.fill(999);
  }
  const modified=R.load(altered,[]);
  const a=F.predict(r,'gd',stop),b=F.predict(modified,'gd',stop);
  assert.deepEqual(a.rows,b.rows);assert.deepEqual(a.trained,b.trained);
  const x=F.replay(r,'gd',r.common).filter(z=>z.origin===stop),y=F.replay(modified,'gd',r.common).filter(z=>z.origin===stop);
  assert.ok(x.length&&x.some((q,i)=>q.actual!==y[i].actual));
  x.forEach((q,i)=>{close(q.auto,y[i].auto);assert.deepEqual(q.weights,y[i].weights)});
});
test('用电截止期之后的站点资料不参与基准。冷暖修正分季生效，递推保留中性基数',()=>{
  const cut=r.common;
  assert.ok(source.climate.metEnd>cut);
  const a=F.combined(r,'gd',{},'detail'),b=F.combined(r,'gd',{cdd:20},'detail');
  assert.ok(b.future>a.future);
  a.rows.forEach((x,i)=>{if(!['06','07','08','09'].includes(x.ym.slice(-2)))close(b.rows[i].value,x.value)});
  const c=F.combined(r,'gz',{hdd:20},'detail'),d=F.combined(r,'gz',{},'detail');
  assert.ok(c.rows.at(-1).value>d.rows.at(-1).value);
  close(c.rows.at(-1).anchor,d.rows.at(-1).anchor);
  assert.throws(()=>F.inputs({cdd:-400}));
});
test('分项按总量归一，2 月单月不作首两月合计。项目数量和计量单位可逐项复核',()=>{
  const base=F.combined(r,'gx',{},'detail'),parts=F.increment(r,'gx',base);
  assert.deepEqual(parts.skips,['2027-02']);
  for(const z of parts.parts)close(sum(z.values),z.target);
  const gd=F.combined(r,'gd',{},'detail');
  const p={include:true,use:100,ramp:1,overlap:50,ai:100,pue:1.2,trucks:100,kwh:300,charge:30,evUse:10,industry:10};
  const v=F.increment(r,'gd',gd,p),first=v.rows[0];
  assert.equal(v.c,null);assert.equal(v.publicRows.length,4);close(first.plan,0);
  close(first.ai,100*1.2*30*24/1e5);close(first.trucks,100*300*30/1e8);
  close(first.ev,30*24*30*.1/1e5);close(first.industry,10*30/365);
  close(v.tally.net,v.tally.gross*.5);close(v.tally.base+v.tally.net,v.tally.result);
  close(F.increment(r,'gd',gd,{...p,overlap:100}).tally.net,0);
  assert.throws(()=>F.increment(r,'gd',gd,{start:'2026-10'}));
});
test('多步回测只使用检验起点以前的误差。同一起报期各模型比较同一组实绩',()=>{
  for(const id of ids){
    const rows=F.replay(r,id,r.common);assert.equal(rows.length,275);
    for(const z of rows){
      assert.ok(!z.fitEnd||z.fitEnd<=z.origin);assert.ok(!z.learnEnd||z.learnEnd<=z.origin);
      close(sum(Object.values(z.weights)),1);close(sum(Object.entries(z.weights),([k,w])=>z[k]*w),z.auto);
    }
    const h=F.ranking(rows,1,'single',12);
    assert.equal(h.rows.length,12);assert.ok(h.ranked.every(x=>x.n===12));
    for(const v of h.ranked)close(v.wape,100*sum(h.rows,z=>Math.abs(z[v.key]-z.actual))/sum(h.rows,z=>z.actual));
    assert.ok(h.rows.every(x=>!R.pair(x.ym)));
    assert.equal(F.ranking(rows,1,'pair',12).winners.length,0);
    assert.equal(F.ranking(rows,3,'summer',3).winners.length,0);
  }
});
test('全国回测保留差分目标，只使用独立列报计算误差和组合权重',()=>{
  const whole=F.replay(r,'cn',r.areas.cn.asOf),independent=whole.filter(x=>!x.residual);
  assert.equal(whole.length,275);assert.equal(independent.length,254);
  for(const ym of ['2024-12','2025-12']){
    const removed=whole.filter(x=>x.ym===ym);
    assert.equal(removed.length,ym==='2024-12'?10:11);
    assert.ok(removed.every(x=>x.residual));
  }
  const w=F.ranking(whole,1,'single',12);
  assert.equal(w.rows[0].ym,'2025-08');assert.equal(w.residual.length,2);
  assert.ok(w.rows.every(x=>!x.residual));
  close(w.ranked.find(x=>x.key==='auto').wape,1.7009639955924567);
  assert.equal(F.score(whole,'auto').n,254);
  assert.equal(F.score(whole.filter(x=>x.residual),'auto').wape,null);
  const keys=['same','six','trend','weather','fusion'];
  for(const q of whole){
    const when=r.areas.cn.map.get(q.origin).published;
    const h=independent.filter(x=>x.ym<=q.origin&&x.published<=when&&x.lead===q.lead&&R.pair(q.ym)===R.pair(x.ym)).slice(-12);
    assert.equal(q.n,h.length);assert.equal(q.learnEnd,h.at(-1)?.ym);
    const quality=keys.map(k=>h.length<6?1:1/(1+100*sum(h,t=>Math.abs(t[k]-t.actual))/sum(h,t=>t.actual)));
    const total=sum(quality);
    keys.forEach((k,i)=>close(q.weights[k],quality[i]/total));
  }
  const page=F.build(37,r,{id:'cn',lead:1,window:12,kind:'single'});
  assert.match(page.html,/累计差分目标单列/);
  assert.ok(page.csv.some(row=>row[2]==='2025-12'&&row[4]===9080));
});
test('四轮均能渲染、导出、归档指标且不改写台账',()=>{
  const old=JSON.stringify(r.source);
  for(const n of [34,35,36,37]){
    const p=F.defaults(n,r),z=F.build(n,r,p);
    assert.ok(z.csv.length>10&&z.report.metrics.length>0);
    assert.ok(!/undefined|NaN|Infinity/.test(z.html));assert.ok(z.html.includes('加入简报素材'));
    assert.ok(z.report.metrics.every(x=>typeof x.name==='string'&&Number.isFinite(x.value)&&x.unit));
  }
  assert.equal(JSON.stringify(r.source),old);
});
async function checkMount(){
  for(const round of [34,35,36,37]){
    const form={querySelector:()=>({})},host={querySelector:()=>form};
    const saved={},reports=[],exports=[];
    const ctx={round,research:async()=>({r,o:{region:'gd'}}),get:n=>saved[n],set:(n,p)=>{saved[n]=p},
       link:(_,label)=>label,publish:async(n,a)=>reports.push([n,a]),csv:async(n,a)=>exports.push([n,a])};
    await F.mount(host,ctx);
    assert.equal(reports.length,0);
    const act=k=>form.onclick({target:{closest:()=>({dataset:{sf:k}})}});
    form.oninput();await act('csv');assert.equal(exports.length,0);
    const p=F.defaults(round,r,{region:'gd'});
    form.elements=Object.entries(p).map(([name,v])=>({name,value:String(v)}));
    form.onsubmit({preventDefault(){}});
    assert.equal(JSON.stringify(p),JSON.stringify(saved[round]));
    await act('report');await act('csv');
    assert.equal(reports[0][0],round);assert.ok(exports[0][0].endsWith('.csv'));
    await act('reset');assert.ok(host.innerHTML.includes('按新参数重算'));
  }
}
test('四个页面的修改、重算、导出、汇总和恢复初值互相衔接',checkMount);

test('起报可用时间与工业信号日期可核对，晚发布的指标不能从无日期副本提前读取',()=>{
  const q=F.replay(r,'cn',r.common).find(x=>x.ym==='2026-10'&&x.lead===1);
  assert.equal(q.start,'2026-10-01');assert.equal(q.asOf,'2026-10-21');
  assert.equal(q.preStart,false);assert.equal(q.disclosed,true);
  assert.equal(F.score([{...q,asOf:q.actualAsOf}],'auto').n,0);
  const rows=F.replay(r,'gd',r.common);
  assert.equal(rows.find(x=>x.ym==='2026-02').start,'2026-01-01');
  assert.ok(rows.every(x=>!x.disclosed&&x.learnMonths.every(t=>t<=x.origin)));
  const copy=JSON.parse(JSON.stringify(source));
  const item=copy.industry.regions.find(z=>z.id==='gd').facts.find(x=>x.ym==='2025-08');
  item.published='2025-10-03';item.iva=200;
  const first=F.predict(R.load(copy,[]),'gd','2025-08');
  assert.equal(first.lag.ym,'2025-07');
  copy.climate.regions.find(x=>x.id==='gd').records.find(z=>z.ym==='2025-08').iva=-800;
  assert.deepEqual(F.predict(R.load(copy,[]),'gd','2025-08'),first);
});

test('组合的学习月份对乱序输入、晚发目标值及越界起报保持可核查',()=>{
  const rows=F.replay(r,'cn',r.common),last=rows.at(-1);
  const h=rows.filter(x=>x.lead===last.lead&&x.ym<=last.origin);
  const baseline=F.combine(last,h,last.asOf);
  assert.deepEqual(F.combine(last,h.slice().reverse(),last.asOf),baseline);
  const edited=h.map(x=>x.ym===last.origin?{...x,published:'2099-09-17'}:x);
  const learned=F.combine(last,edited,last.asOf);
  assert.ok(!learned.learnMonths.includes(last.origin));
  assert.ok(learned.learnMonths.every(t=>!r.areas.cn.map.get(t).residual));
  assert.throws(()=>F.combine({origin:last.origin},[],last.asOf));
});

// 版本先后只用于合成测试，日期与电量均为教学假设。
test('较晚修订不回填早期实绩、模型输入和组合权重，后续起报才取得新版',async()=>{
  const vm=require('node:vm');
  const row=(ym,m,ytd,issued)=>['用电','广东',ym,m,ytd,'','','','','','',issued,'教学补录'];
  const early=[
    row('2026-11',900,9589,'2026-12-08'),
    ['工业','广东','2026-11','','',3,90000,'','','','','2026-12-05','教学补录'],
    row('2026-12',975,10564,'2027-01-09'),
    ['气温','广东','2026-12','','','','','广州',10,4,'','2027-01-06','教学补录'],
    row('2027-02','',1650,'2027-03-06')];
  const revisions=[
    row('2026-11',955,9644,'2027-01-19'),
    ['工业','广东','2026-11','','',20,90000,'','','','','2027-01-21','教学补录'],
    ['气温','广东','2026-12','','','','','广州',18,15,'','2027-02-01','教学补录']];
  const load=async rows=>{
    const box={MonthlyRegister:R,RollingForecast:{},ResearchScenarios:{methods:{},createBook:()=>({options:{},restore(){}})},
      IndicatorRegister:{versions:x=>x,parse:()=>[]},fetch:async url=>({ok:true,
        text:async()=>R.encode([R.columns,...rows]),json:async()=>source[url.split('/').at(-1).split('-study')[0]]})};
    vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','rolling-study.js'),'utf8'),box);
    await box.LabRolling.initialise();
    return box.LabRolling;
  };
  const lr=await load([...early,...revisions].reverse()),a=(await load(early)).current(),b=lr.current();
  assert.equal(b.versionsForReplay.length,8);assert.equal(Object.keys(b).includes('versionsForReplay'),false);
  assert.equal(b.areas.gd.map.get('2026-11').actual,955);
  const x=F.replay(a,'gd','2027-02'),y=F.replay(b,'gd','2027-02');
  const nov=y.find(t=>t.ym==='2026-11'&&t.lead===1),dec=y.find(t=>t.ym==='2026-12'&&t.lead===1);
  assert.equal(nov.actual,900);assert.equal(nov.currentActual,955);assert.equal(nov.targetVersions,2);
  assert.equal(dec.asOf,'2026-12-08');assert.equal(dec.signalDate,'2026-12-05');assert.equal(dec.originVersions,2);
  assert.deepEqual(x.map(z=>[z.actual,z.auto,z.weights]),y.map(z=>[z.actual,z.auto,z.weights]));
  assert.deepEqual(F.predict(a,'gd','2026-12'),F.predict(b,'gd','2026-12'));
  assert.equal(F.predict(b,'gd','2026-12',{},true).lag.value,20);
  close(F.snapshot(b,'gd','2027-02').energies.get('2026-11'),955);
  assert.equal(F.snapshot(b,'gd','2027-02').met('2026-12')[0].now,18);
  lr.restoreSession({book:{},edition:'2027-01-10'},[]);
  assert.equal(lr.current().versionsForReplay.length,4);
  lr.restoreSession({book:{},edition:'base'},[]);
  assert.equal(lr.current().versionsForReplay.length,0);
});

test('全国 12 月差分取起报时的前月累计，更晚的前月修订不得回填',()=>{
  const entry=(ym,actual,ytd,date)=>['用电','全国',ym,actual,ytd,'','','','','','',date,'教学补录'];
  const events=R.decode(R.encode([R.columns,entry('2026-11',8800,98242,'2026-12-20'),
    entry('2026-12','',107242,'2027-01-20'),entry('2026-11',8900,98342,'2027-02-07')]),source);
  const v=R.load(source,events);
  Object.defineProperty(v,'versionsForReplay',{value:events});
  const rows=F.replay(v,'cn','2026-12').filter(x=>x.ym==='2026-12');
  assert.equal(rows.length,11);
  assert.ok(rows.every(x=>x.residual&&x.actual===9000&&x.currentActual===8900));
  assert.equal(F.score(rows,'auto').n,0);
  assert.equal(F.snapshot(v,'cn','2026-12').energies.get('2026-12'),9000);
  assert.equal(F.snapshot(v,'cn','2026-12',true).energies.get('2026-12'),8900);
});

test('逐期清单可追查实际提前天数，资料时间矛盾时不得参加评分或权重学习',()=>{
  const rows=F.replay(r,'cn',r.common),x=rows.find(q=>q.ym==='2026-10'&&q.lead===1);
  assert.equal(F.daysAhead(x),-20);assert.equal(F.beforeStart(x),false);
  const edited=[{...x,asOf:'2026-02-30'},{...x,signalDate:'2026-11-30'},{...x,fitEnd:'2027-09'},
    {...x,editionDate:'2026-09-30'},{...x,published:'2026-12-02'}];
  assert.equal(F.score(edited,'auto').n,0);
  assert.equal(F.combine({...x,origin:'2026-11'},edited,'2027-01-01').n,0);
  const b=F.build(37,r,{id:'cn',kind:'single',lead:1,window:12});
  assert.match(b.html,/核对回测参数、资料版本和修订影响/);
  const h=b.csv.find(row=>row.includes('距目标首日天数'));
  const z=b.csv.find(row=>row[0]==='全国'&&row[1]==='2026-09'&&row[2]==='2026-10');
  assert.equal(z.length,h.length);assert.equal(z[h.indexOf('距目标首日天数')],-20);
});
