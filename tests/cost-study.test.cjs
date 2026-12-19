/* 保供成本离线回归。使用归档数据和教学假设。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {assertArchive,assertReexport}=require('./legacy-study-check.cjs');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),C=require('../peak-calibration');
const F=require('../rolling-forecast'),I=require('../indicator-register'),X=require('../interchange'),P=require('../study-package');
const V=require('../relief'),U=require('../endurance'),W=require('../cost-study');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f)),read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const bench=json('data/forecast/dual-scale-forecast-benchmarks.json'),data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,r=R.load(source,[]),o=S.initial(),s=K.settings(),ym='2027-07',env={r,o,s,api,bench,data};
const manifest=Object.fromEntries(['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast',
  'peak-risk','peak-calibration','interchange','endurance','relief','cost-study'].map(f=>[f+'.js','./'+f+'.'+crypto.createHash('sha256').update(raw(f+'.js')).digest('hex').slice(0,12)+'.js']));
const archive={source,publicRows:R.decode(read('data/forecast/monthly-updates.csv'),source),api,bench,peakData:data,manifest};
const close=(a,b,tol=1e-6)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' vs '+b);
const v=V.demo(env,ym,V.defaults()),plan=V.pick(v,'joint').plan,run=(q,opt=v.opt)=>K.run(r,opt,bench,api,data,q,'','region');
const t=U.run(run(plan),plan,U.defaults(ym),r),p=W.defaults(true);
const trial=W.collect(t,{...env,o:v.opt},v.list,'base','教学试算'),result=W.assess(trial,p),row=(k,a=result)=>a.rows.find(x=>x.key===k);
test('价格与目标严格校验，空预算和零预算分开处理',()=>{
  W.validate(p);W.validate({...p,budget:0,coal:0});
  for(const patch of [{gas:-1},{wear:null},{stock:Infinity},{energy:NaN},{hours:1.5},{first:745},{source:' '},{foo:1},{rule:'__proto__'},{scope:'全部'}]){
    assert.throws(()=>W.validate({...p,...patch}));
  }
  const {budget,...partial}=p;assert.throws(()=>W.validate(partial));assert.throws(()=>W.validate(null));
});
test('五省区合计剔除内部交易，购入按受端、售出按送端，煤气和库存折价分开核算',()=>{
  const routes=[{from:'gz',to:'gd',send:100,receive:96},{from:'gd',to:'hn',send:20,receive:19},
    {from:'out',to:'gx',send:50,receive:45},{from:'yn',to:'out',send:15,receive:14}];
  const z={used:1.2,gasUsed:80,coal:4200,gas:350,discharge:120,stock:-40,shift:100,cut:10,charge:888};
  const zones=Object.fromEntries(R.provinces.map(k=>[k,z]));
  const a=W.price({routes,zones},{...p,coalOM:.02,gasOM:.01}),b=W.price({routes,zones},p,'gd');
  close(a.buy,45*.42);close(a.sell,-15*.35);close(b.buy,96*.38);close(b.sell,-20*.35);
  close(a.coal,5*(1200+4200*.02));close(a.gas,5*(80*2.6+350*.01));close(b.wear,120*.08);
  close(b.stock,-40*.4);close(b.shift,100);close(b.cut,28);close(b.total,1200+80*2.6+96*.38-20*.35+120*.08-40*.4+100+28);
  close(W.trade({from:'out',to:'gd',receive:30},'gd',p).value,30*.42);
});
test('固定七天和库存。13 套方案按同一目标筛选，缺口增加的低费用方案不入选',()=>{
  assert.equal(trial.window.start,24);assert.equal(result.rows.length,13);
  assert.deepEqual(result.qualified.map(x=>x.key),['gz','pairFuel','pairStore','joint']);
  assert.deepEqual(result.best.map(x=>x.key),['gz']);const x=result.best[0];
  close(x.delta,12989.52213336);close(x.saved,4.14919555);close(x.unit,.313061218);close(x.peakGain,481.48888576);
  close(result.base.total,55.7906824);close(row('joint').total,50.74746106);assert.equal(x.hours,153);
  assert.equal(x.first,0);assert.ok(row('yn').delta<0);assert.equal(row('yn').unit,null);
  assert.equal(row('response').unit,null);close(row('response').delta,4608);close(row('storage').delta,483.84);
  close(row('joint').delta-row('pairStore').delta,4608);
  for(const a of result.rows)close(a.delta,Object.values(a.change).reduce((n,v)=>n+v,0));
  const q=W.assess(trial,{...p,scope:'gd'});close(row('gz',q).delta,15915.97374626);
  close(row('gz',q).change.buy,20*.96*1e4*7/31*.38);close(row('gz').change.buy,0);
  close(row('gz',q).saved,x.saved);close(row('gz',q).change.coal,-558.8649634);
});
test('只改变约束或价格时，计算量不变。预算不足、峰值、含备用、分省限制与并列均有明确结果',()=>{
  const res=patch=>W.assess(trial,{...p,...patch});
  assert.equal(res({energy:5}).best[0].key,'pairStore');
  assert.deepEqual(res({rule:'protect'}).qualified.map(x=>x.key),['gz']);
  for(const patch of [{hours:152},{first:1},{reserve:0},{peak:500},{budget:0},{energy:5.1},{budget:12989.52}]){
    assert.equal(res(patch).best.length,0);assert.ok(res(patch).failed.every(x=>x.reasons.length));
  }
  assert.equal(res({hours:0}).minimum,null);assert.equal(res({budget:0}).minimum.key,'gz');
  assert.equal(res({budget:12989.53}).best.length,1);
  assert.deepEqual(res({energy:5,shift:0}).best.map(x=>x.key),['pairStore','joint']);
  assert.equal(res({gas:1}).best[0].key,'pairFuel');close(row('gas',res({gas:1})).total,row('gas').total);
  assert.deepEqual(result.best.map(x=>x.key),['gz']);
});
test('中断负荷逐小时加回，移峰不重复加回，实际移峰量只补偿一次',()=>{
  const vc=V.demo(env,ym,{...V.defaults(),mode:'cut'}),q=V.pick(vc,'joint').plan;
  const cut=U.reference(t,run(q),q,r),x=W.volumes(cut,q,r);
  assert.ok(x.interrupted>0);close(x.total,cut.results.sum.total+x.interrupted);
  close(x.zones.gd.cut,x.interrupted*1e4);close(x.zones.gd.shift,0);
  close(row('joint').interrupted,0);close(row('joint').zones.gd.shift,4608);
  close(row('joint').total,t.results.sum.total);
  const hourly=cut.results.sum.days.flatMap(d=>d.hourly),gd=cut.results.gd.days.flatMap(d=>d.hourly);
  const gaps=hourly.map((h,i)=>h.missing+gd[i].load-gd[i].adjusted);
  close(x.peak,Math.max(...gaps));assert.equal(x.hours,gaps.filter(v=>v>1e-7).length);
});
test('原始净额不变时可看本地增量。缺全量交易、不同备用和无效对照不能进入排名',()=>{
  const plain=U.run(run(s,o),s,U.defaults(ym),r);
  const z=W.live(plain,env,[{key:1,settings:o,plan:s,label:'当前'}],0,1);
  const a=W.assess(z,W.defaults());
  assert.equal(a.base.full,false);assert.ok(row('gz',a).disabled);assert.ok(!row('gas',a).disabled);
  assert.ok(!a.best.some(x=>x.disabled));assert.ok(a.blocked.length);
  const choices=[{key:1,label:'原',plan:s},{key:2,label:'全量',plan},{key:3,label:'备用',plan:{...s,reserve:s.reserve+1}}];
  const b=W.collect(plain,env,choices,1,'测试');
  assert.match(b.rows[1].disabled,/全量/);assert.match(b.rows[2].disabled,/备用/);
  assert.throws(()=>W.collect(plain,env,choices,4,'无'),/对照/);
});
test('导出保留范围、出处、受端电量与实物量，文本字段按普通文字处理',()=>{
  const csv=W.csv(W.assess({...trial,label:'=表名'},{...p,source:'@价格说明'}));
  assert.match(csv,/'=表名/);assert.match(csv,/'@价格说明/);
  for(const col of ['受端（万千瓦时）','标煤','逐时加回','移峰量','预算上限','广东增量','教学','12989.52213336'])assert.ok(csv.includes(col),col);
  assert.doesNotMatch(csv,/Infinity|undefined|NaN/);
  assert.doesNotMatch(read('cost-study.js')+read('peak-risk-ui.js'),/localStorage|sessionStorage|sendBeacon|indexedDB/);
});
test('旧包与本轮教学包均可复验，改变单价、目标、程序或核对值能识别，窗口外不沿用旧结果',async()=>{
  const old=await P.read(read('docs/branch1-endurance-study.json'));
  assertArchive(await P.verify(old,archive));
  const body=await P.read(read('docs/branch1-cost-study.json'));
  assertArchive(await P.verify(body,archive));await assertReexport(P,body,archive);
  const st=body.session,x=body.snapshot.results[13];
  assert.equal(x['成本比较 达标数'],4);close(x['保供成本 3 增量成本'],12989.52213336);
  const drift=await P.verify(body,{...archive,manifest:{...manifest,'cost-study.js':'changed.js'}});
  assert.ok(!drift.ok&&drift.failed.some(y=>y.group==='保供成本'));
  const params=st.endurance.at(-1).params;
  const items=st.book.items.map(a=>({key:a.id,label:a.title,settings:a.settings,plan:st.risks.find(x=>x.id===a.id).plan}));
  const options=items.at(-1).settings;
  const live=W.live(U.run(run(plan,options),plan,params,r),{...env,o:options,s:plan},items,1,13);
  assert.equal(W.csv(W.assess(live,st.cost)),raw('docs/branch1-cost-example.csv').toString('utf8'));
  const small={...st,book:{active:13,items:st.book.items.slice(-1)},risks:st.risks.slice(-1),endurance:st.endurance.slice(-1),reference:0};
  const snap=await P.read(await P.save(small,archive));assert.ok((await P.verify(snap,archive)).ok);
  const change=await P.verify(snap,archive,{...small,cost:{...small.cost,coal:1050,budget:0}});
  assert.ok(!change.ok&&change.failed.some(a=>a.group==='保供成本'));
  await assert.rejects(P.save({...small,cost:{...small.cost,gas:-1}},archive),/天然气/);
  const outside={...small,endurance:[{id:13,params:{...params,ym:'2001-07'}}]};
  const expired=await P.read(await P.save(outside,archive));
  assert.equal(expired.snapshot.results[13]['连续保供 月份在预测期内'],0);
  assert.ok(!Object.hasOwn(expired.snapshot.results[13],'成本比较 达标数'));
  snap.snapshot.results[13]['成本比较 达标数']++;
  assert.ok(!(await P.verify(snap,archive)).ok);
});
test('首页、方案比较、连续窗口、教学试算和研究包互通，重算价格不触发供需模型',async()=>{
  for(const file of ['dashboard.js','scenario-workbench.js','page-directory.js','docs/branch1-pages.csv'])assert.match(read(file),/load\/risk\/cost/);
  assert.match(read('app.js'),/if\(study\)needed.push\('cost-study.js'\)/);
  const wrap={isConnected:true},msg={classList:{toggle(){}}};
  const host={isConnected:true,querySelector:k=>k==='.pr'?wrap:null,querySelectorAll:()=>[msg]};
  let runs=0;
  const ctx={MonthlyRegister:R,ResearchScenarios:S,RollingForecast:F,IndicatorRegister:I,PeakCalibration:C,
    PeakRisk:{...K,load:async()=>data,run(...args){runs++;return K.run(...args)}},Interchange:X,
    LabBatch6Forecast:{...api,loadBenchmarks:async()=>bench},location:{hash:'#load/risk/cost'},confirm:()=>true,
    HydroForecast:{loadWeather:async()=>null},fetch:async f=>({ok:!f.includes('evidence'),json:async()=>json(f),text:async()=>read(f)})};
  vm.createContext(ctx);
  for(const name of ['rolling-study.js','scenario-workbench.js','endurance.js','cost-study.js','relief.js','peak-risk-ui.js'])vm.runInContext(read(name),ctx);
  const L=ctx.LabRolling,ui=ctx.LabScenarioUI;ui.bar=()=>'';ui.bind=()=>{};await L.initialise();
  const action=(key,attr='prAct')=>wrap.onclick({target:{closest:()=>({dataset:{[attr]:key}})}});
  const change=(pr,value)=>wrap.onchange({target:{dataset:{pr},value,matches:()=>false}});
  const shows=w=>assert.ok(host.innerHTML.includes(w),w+' 未显示 '+(msg.textContent||host.innerHTML.slice(0,260)));
  const submit=params=>wrap.onsubmit({preventDefault(){},target:{dataset:{prForm:'cost'},elements:Object.entries(params).map(([name,v])=>
    ({name,type:typeof v==='string'?'text':'number',value:String(v??''),valueAsNumber:v}))}});
  await ctx.PeakRiskUI.mount(host);shows('保供措施成本效益与组合优选');shows('按当前天气试算');shows('当前缺少全量送受电表');
  const stamp=ui.workspace.stamp();action('costDemo');shows('12,989.52');shows('4 / 13');shows('样本第 24 至 30 天');
  assert.doesNotMatch(host.innerHTML,/data-pr-act="costSave"/);assert.equal(ui.workspace.stamp(),stamp);
  const before=runs;
  submit({...p,scope:'gd'});shows('15,915.97');shows('按新参数重算');
  submit({...p,budget:10000});shows('没有方案同时满足');shows('2,989.52');shows('预算超出');
  submit({...p,first:2});shows('即使不设预算上限');assert.doesNotMatch(host.innerHTML,/达标最低/);
  submit({...p,source:'<img src=x>'});assert.doesNotMatch(host.innerHTML,/<img src=x>/);
  action('costPick/joint');shows('4,608.00');await change('costRow','gz');shows('16,474.84');
  assert.equal(runs,before);
  action('costBack');shows('连续多日保供能力评估');action('costWindow');shows('4 / 13');
  assert.equal(ui.workspace.stamp(),stamp);action('costLive');shows('纳入当前研究包');
  await change('costMonth',ym);submit({...W.defaults(),coal:1111});action('costSave');
  assert.equal(ui.risk.cost().coal,1111);assert.equal(ui.risk.conditions().ym,ym);assert.ok(ui.dirty());
  const saved=ui.workspace.capture();assert.equal(saved.cost.coal,1111);
  action('costClear');assert.equal(ui.risk.cost(),null);assert.equal(ui.risk.conditions().ym,ym);
  ui.workspace.restore(saved,[]);assert.equal(ui.risk.cost().coal,1111);
  const teaching=(await P.read(read('docs/branch1-cost-study.json'))).session;
  ui.workspace.restore(teaching,[]);await ctx.PeakRiskUI.mount(host);shows('已存方案');shows('4 / 13');shows('12,989.52');
  ui.workspace.restore(saved,[]);await ctx.PeakRiskUI.mount(host);action('relief','prTab');action('rvDemo');action('costFrom');
  shows('保供措施成本效益与组合优选');shows('独立预览');assert.equal(ui.risk.cost().coal,1111);
});
