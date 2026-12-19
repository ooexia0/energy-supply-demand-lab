/* 稳健性分析只使用本地资料。分离价格变化、实物约束和研究包回读。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {assertArchive,assertReexport}=require('./legacy-study-check.cjs');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration');
const F=require('../rolling-forecast'),I=require('../indicator-register'),X=require('../interchange'),P=require('../study-package');
const V=require('../relief'),U=require('../endurance'),W=require('../cost-study'),D=require('../robustness');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f)),read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const bench=json('data/forecast/dual-scale-forecast-benchmarks.json'),data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,r=R.load(source,[]),o=S.initial(),s=K.settings(),ym='2027-07',env={r,o,s,api,bench,data};
const manifest=Object.fromEntries(['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast',
  'peak-risk','peak-calibration','interchange','endurance','relief','cost-study','robustness'].map(f=>[f+'.js','./'+f+'.'+crypto.createHash('sha256').update(raw(f+'.js')).digest('hex').slice(0,12)+'.js']));
const archive={source,publicRows:R.decode(read('data/forecast/monthly-updates.csv'),source),api,bench,peakData:data,manifest};
const close=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' vs '+b);
const v=V.demo(env,ym,V.defaults()),plan=V.pick(v,'joint').plan,run=(q,opt=v.opt)=>K.run(r,opt,bench,api,data,q,'','region');
const report=run(plan),t=U.run(report,plan,U.defaults(ym),r),p=W.defaults(true),a=D.defaults(),now={...env,o:v.opt,s:plan};
const trial=W.collect(t,now,v.list,'base','教学试算'),ctx=D.context(trial,now,v.list);
const original=JSON.stringify([v.list,trial]),analyze=(patch={},money={})=>D.analyze(ctx,{...p,...money},{...a,...patch}),out=analyze();
const scene=(id,res=out)=>res.done.find(x=>x.id===id),at=(id,key,res=out)=>scene(id,res).byKey.get(key);
test('压力参数校验。全为零时只显示原条件，不能认定全情景优选',()=>{
  D.validate(a);
  for(const patch of [{coal:101},{gas:-2},{line:null},{inflow:75,sensitivity:2},{purchase:'sale'},{criterion:'none'},
    {area:'__proto__'},{route:'other'},{source:' '},{buy:NaN},{sensitivity:Infinity},{extra:2}])assert.throws(()=>D.validate({...a,...patch}));
  const z=analyze({coal:0,gas:0,buy:0,line:0,inflow:0});
  const limited=analyze({}, {gas:1000});
  assert.deepEqual(limited.skipped.map(x=>x.id),['gasUp','stress']);assert.equal(limited.all.length,0);
  assert.equal(z.tests.length,1);assert.equal(z.all.length,0);assert.equal(z.best.length,0);
  assert.deepEqual(z.initial.best.map(x=>x.key),['gz']);
});
test('同一窗口 13 套方案 × 11 个情景。只在全部达标的方案中比较最高增量成本',()=>{
  assert.equal(out.done.length,11);assert.equal(out.ranked.length,13);assert.equal(out.skipped.length,0);
  assert.deepEqual(out.all.map(x=>x.key),['pairFuel','pairStore','joint']);
  const best=out.best[0],original=out.ranked.find(x=>x.key==='gz');
  assert.equal(best.key,'pairFuel');assert.equal(best.pass,11);assert.equal(original.pass,8);assert.equal(original.won,8);
  close(best.worstCost.x.delta,27997.7585716);assert.equal(best.worstCost.id,'stress');
  close(best.worstEnergy.x.total,51.51539138);close(best.worstPeak.x.peak,9622.25488186);
  assert.ok(original.worstCost.x.delta<best.worstCost.x.delta&&!original.robust);
  assert.equal(analyze({line:6}).best.length,0);assert.equal(analyze({},{rule:'protect'}).all.length,0);
  assert.equal(analyze({},{budget:27000}).all.length,0);
  assert.deepEqual(analyze({},{wear:0,stock:0,shift:0}).best.map(x=>x.key).sort(),['joint','pairFuel','pairStore']);
});
test('价格不改变物理结果。云南送粤单价对广东和区域的作用不同',()=>{
  for(const id of ['coalDown','coalUp','gasDown','gasUp','ynUp','ynDown']){
    assert.equal(scene(id).result.data,trial);
    for(const x of scene(id).result.rows)for(const k of ['total','peak','hours','saved','peakGain','short'])close(x[k],at('base',x.key)[k]);
  }
  close(at('coalUp','gz').delta,at('base','gz').delta*1.2);
  close(at('ynUp','pairFuel').delta,at('base','pairFuel').delta);
  const gd=analyze({},{scope:'gd'});
  assert.equal(scene('ynUp',gd).result.best[0].key,'pairFuel');assert.equal(scene('ynDown',gd).result.best[0].key,'gz');
  close(at('ynUp','pairFuel',gd).delta-at('base','pairFuel',gd).delta,-20*.95*7/31*1e4*.075);
  assert.equal(scene('gasDown',gd).result.best[0].key,'pairFuel');
});
test('来水折减保持原始基准上限可核对，既看相对改善也可要求绝对缺口不超目标',()=>{
  const x=at('dry','gz'),y=at('dry','gz',analyze({criterion:'both'}));
  assert.ok(x.ok&&x.over);assert.ok(!y.ok&&y.over);
  close(x.total,53.50843432);close(x.saved,4.14919555);close(x.overE,1.7177519);
  assert.equal(x.water.length,2);for(const item of x.water)close(item.after,.92*item.before);
  const z=analyze({area:'yn',inflow:100,sensitivity:1,line:0}),zero=at('dry','gz',z);
  assert.equal(zero.water.length,1);close(zero.water[0].after,0);close(zero.water[0].power,0);
  close(at('dry','gz',z).zones.gd.total,at('base','gz').zones.gd.total);
});
test('送端上限约束峰段与非峰段，保持两端损耗。原计划有余量时不减送',()=>{
  const x=at('line','gz'),q=x.changes[0],b=at('line','base').changes[0];
  close(q.limit,1400);close(q.cap,1330);close(q.next,1330);close(q.sent,64.95*.95);close(q.actual,q.sent*.96);
  close(q.lost,.70397419);close(b.lost,0);close(b.power,b.next);
  close(x.saved,3.4818,.001);assert.ok(!x.ok);assert.ok(at('line','pairFuel').ok);
  const from=plan.exchange.find(x=>x.from==='gz'),noPower=D.restrict(from,100);
  close(noPower.power,0);close(noPower.energy,0);assert.equal(noPower.checkE,null);
  assert.throws(()=>D.restrict({...from,limit:null},10),/上限/);
  const shaped={...from,energy:31*22*100/1e4,power:50,limit:120};
  const limited=D.restrict(shaped,25);
  close(limited.limit,90);close((limited.energy*1e4/31-4*limited.power)/20,90);
});
test('独立按月度参数和交易表全量重跑 13 套方案，与偏枯叠加受限结果逐项相符',()=>{
  const overlays=report.areas.filter(x=>['yn','gz'].includes(x.id)).map(x=>{
    const z=x.rows.find(a=>a.ym===ym);
    return {ym,id:x.id,peak:null,water:z.unit.water*.92,hydro:z.firm.hydro,netE:null,netP:null};
  });
  for(const i of v.list){
    const exchange=i.plan.exchange.map(x=>{
      if(x.from!=='gz'||x.to!=='gd')return x;
      const m=x.power>1330?.95:1;
      return {...x,limit:1330,power:x.power*m,energy:x.energy*m,checkP:null,checkE:null};
    });
    const q=K.replaceRows({...i.plan,exchange},overlays),model=U.run(run(q),q,trial.window,r);
    const oracle=W.volumes(model,q,r),z=at('joint',i.key);
    for(const k of ['total','peak','hours','first','short'])close(z[k],oracle[k]);
    for(const id of R.provinces)for(const k of ['used','gasUsed','total','peak','discharge','charge','shift'])close(z.zones[id][k],oracle.zones[id][k]);
  }
  assert.equal(JSON.stringify([v.list,trial]),original);
});
test('临界价格由成本交点和预算共同决定。交点两边更换方案，交点上并列',()=>{
  for(const [scope,key,expected] of [['sum','coal',2223.54112727],['sum','gas',1.16930601],['gd','yn',.36625714]]){
    const ranges=D.bands(W.assess(trial,{...p,scope}),key).ranges;
    assert.equal(ranges.length,2);
    const boundary=ranges[0].hi;close(boundary,ranges[1].lo);close(boundary,expected);
    const winners=x=>W.assess(trial,{...p,scope,[key]:x}).best.map(x=>x.key);
    assert.deepEqual(winners(boundary-.0001),[ranges[0].key]);assert.deepEqual(winners(boundary+.0001),[ranges[1].key]);
    assert.deepEqual(winners(boundary).sort(),['gz','pairFuel']);
  }
  assert.ok(D.bands(out.initial,'yn').unchanged);
  const bounded=D.bands(W.assess(trial,{...p,budget:11000}),'coal');
  assert.equal(bounded.ranges.length,1);assert.deepEqual(bounded.ranges[0].upper,['预算上限']);
  close(bounded.ranges[0].hi,11000/at('base','gz').delta*1000);
  assert.deepEqual(D.bands(W.assess(trial,{...p,first:24}),'gas').ranges,[]);
  assert.throws(()=>D.bands(out.initial,'__proto__'),/单价/);
});
test('缺少全量计划时保留本地试算，清楚列示未测情景，不能认定全部达标',()=>{
  const basic=U.run(run(s,o),s,U.defaults(ym),r),items=[{key:1,label:'当前',plan:s,settings:o}];
  const q=W.live(basic,env,items,0,1),res=D.analyze(D.context(q,env,items),W.defaults(),a);
  assert.deepEqual(res.skipped.map(x=>x.id),['line','joint','stress']);
  assert.ok(res.skipped.every(x=>x.disabled.includes('全量')));assert.equal(res.all.length,0);
  assert.ok(res.initial.blocked.length);assert.equal(res.done.length,8);
});
test('导出含情景、分省和双口径临界价格，文本防止表格公式误执行',()=>{
  const doc=D.csv(analyze({source:'=待核'}));
  for(const k of ["'=待核",'临界价格','0.366257143','窗口少受电量','给收紧及涨价','含备用不足','较同情景对照峰值变化'])assert.ok(doc.includes(k),k);
  assert.doesNotMatch(doc,/undefined|NaN|Infinity/);assert.ok(Object.values(D.values(out)).every(Number.isFinite));
  assert.doesNotMatch(read('robustness.js')+read('peak-risk-ui.js'),/localStorage|sessionStorage|indexedDB|sendBeacon/);
});
test('旧包可复算。本轮教学包与导出表一致，能识别参数和程序变化',async()=>{
  const prior=await P.read(read('docs/branch1-cost-study.json'));assertArchive(await P.verify(prior,archive));
  const doc=await P.read(read('docs/branch1-robustness-study.json')),st=doc.session;
  assertArchive(await P.verify(doc,archive));await assertReexport(P,doc,archive);
  assert.equal(doc.snapshot.results[13]['稳健性 全部达标方案数'],3);
  const items=st.book.items.map(x=>({key:x.id,label:x.title,settings:x.settings,plan:st.risks.find(y=>y.id===x.id).plan}));
  const q=items.find(i=>i.key===st.book.active),opt=q.settings;
  const scene=U.run(run(q.plan,opt),q.plan,st.endurance.find(i=>i.id===st.book.active).params,r);
  const source={...env,o:opt,s:q.plan},data=W.live(scene,source,items,st.reference,st.book.active);
  const full=D.analyze(D.context(data,source,items),st.cost,st.robust);
  assert.equal(D.csv(full),raw('docs/branch1-robustness-example.csv').toString('utf8'));
  const small={...st,book:{active:13,items:[st.book.items[0],st.book.items.at(-1)]},risks:st.risks.filter(x=>[1,13].includes(x.id)),
    endurance:st.endurance.filter(x=>[1,13].includes(x.id))};
  const saved=await P.read(await P.save(small,archive));
  assert.ok((await P.verify(saved,archive)).ok);
  const diff=await P.verify(saved,archive,{...small,robust:{...a,line:6}});
  assert.ok(!diff.ok&&diff.failed.some(x=>x.group==='保供稳健性'));
  const drift=await P.verify(saved,{...archive,manifest:{...manifest,'robustness.js':'changed.js'}});
  assert.ok(!drift.ok&&!drift.migration);
  const {cost,...broken}=small;await assert.rejects(P.save(broken,archive),/计价/);
  await assert.rejects(P.save({...small,robust:{...a,inflow:101}},archive),/来水/);
});
test('首页与成本页互通，独立预览、切换目标和已存研究包相互隔离',async()=>{
  for(const file of ['dashboard.js','scenario-workbench.js','page-directory.js','docs/branch1-pages.csv'])assert.match(read(file),/load\/risk\/robust/);
  assert.match(read('app.js'),/if\(study\)needed.push\('robustness.js'\)/);
  const wrap={isConnected:true},msg={classList:{toggle(){}}};
  const host={isConnected:true,querySelector:k=>k==='.pr'?wrap:null,querySelectorAll:()=>[msg]};
  let runs=0;
  const ctx={MonthlyRegister:R,ResearchScenarios:S,RollingForecast:F,IndicatorRegister:I,PeakCalibration:C,
    PeakRisk:{...K,load:async()=>data,run(...args){runs++;return K.run(...args)}},Interchange:X,
    LabBatch6Forecast:{...api,loadBenchmarks:async()=>bench},location:{hash:'#load/risk/robust'},confirm:()=>true,
    HydroForecast:{loadWeather:async()=>null},fetch:async f=>({ok:!f.includes('evidence'),json:async()=>json(f),text:async()=>read(f)})};
  vm.createContext(ctx);
  for(const name of ['rolling-study.js','scenario-workbench.js','endurance.js','cost-study.js','robustness.js','relief.js','peak-risk-ui.js'])vm.runInContext(read(name),ctx);
  const L=ctx.LabRolling,ui=ctx.LabScenarioUI;ui.bar=()=>'';ui.bind=()=>{};await L.initialise();
  const action=(key,attr='prAct')=>wrap.onclick({target:{closest:()=>({dataset:{[attr]:key}})}});
  const change=(pr,value)=>wrap.onchange({target:{dataset:{pr},value,matches:()=>false}});
  const shows=w=>assert.ok(host.innerHTML.includes(w),w+' 未显示 '+(msg.textContent||host.innerHTML.slice(0,270)));
  const submit=params=>wrap.onsubmit({preventDefault(){},target:{dataset:{prForm:'robust'},elements:Object.entries(params).map(([name,v])=>
    ({name,type:typeof v==='string'?'text':'number',value:String(v??''),valueAsNumber:v}))}});
  await ctx.PeakRiskUI.mount(host);
  shows('保供方案稳健性与敏感性分析');shows('未采用当月全量送受电表');
  const stamp=ui.workspace.stamp();
  action('rbDemo');shows('27,997.76');shows('3 / 13');shows('11 / 11');shows('0.36626');shows('独立预览');
  assert.doesNotMatch(host.innerHTML,/data-pr-act="rbSave"/);
  shows('347.25');shows('11 / 11 项');shows('2.75');
  const before=runs;
  action('rbPick/0/8');shows('102.75');shows('受限后上限');
  await change('rbChoice','gz');await change('rbScene','dry');shows('53.508');shows('试算水电量');
  await change('rbRate','cut');shows('中断补偿');
  submit({...a,scope:'gd',rule:'show',gas:12,source:'<svg onload=a>'});shows('广东本地及购售电');assert.doesNotMatch(host.innerHTML,/<svg onload=a>/);
  submit({...a,scope:'sum',rule:'protect'});shows('没有方案在全部情景下达标');
  submit({...a,scope:'sum',rule:'show'});shows('27,997.76');
  assert.equal(runs,before);
  action('rbLimit/6');shows('没有方案在全部情景下达标');action('rbLimit/5');shows('3 / 13');
  action('rbCost');shows('保供措施成本效益与组合优选');shows('12,989.52');
  action('rbFrom');shows('达标表');assert.equal(ui.workspace.stamp(),stamp);
  action('rbLive');await change('rbMonth',ym);submit({...a,scope:'sum',rule:'show',line:0});action('rbSave');
  assert.equal(ui.risk.robust().line,0);assert.equal(ui.risk.conditions().ym,ym);assert.ok(ui.risk.cost());
  const saved=ui.workspace.capture();assert.equal(saved.robust.line,0);
  action('rbClear');assert.equal(ui.risk.robust(),null);assert.ok(ui.risk.cost());
  ui.workspace.restore(saved,[]);assert.equal(ui.risk.robust().line,0);
  const teaching=(await P.read(read('docs/branch1-robustness-study.json'))).session;
  ui.workspace.restore(teaching,[]);await ctx.PeakRiskUI.mount(host);shows('已存方案');shows('27,997.76');
  const restored=await P.verify(await P.read(read('docs/branch1-robustness-study.json')),archive,ui.workspace.capture());
  assertArchive(restored);
  action('rbCost');action('costClear');assert.equal(ui.risk.robust(),null);assert.equal(ui.risk.cost(),null);
  ui.workspace.restore(saved,[]);await ctx.PeakRiskUI.mount(host);
  action('relief','prTab');action('rvDemo');action('robust','prTab');shows('独立预览');shows('3 / 13');
  assert.equal(ui.risk.robust().line,0);
});
