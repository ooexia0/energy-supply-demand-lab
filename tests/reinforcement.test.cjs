/* 针对分省归因和补强规则的本地单元用例。所有资料取自仓库。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {assertArchive,assertReexport}=require('./legacy-study-check.cjs');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const R=require('../monthly-register'),S=require('../research-scenarios'),K=require('../peak-risk'),W=require('../cost-study');
const U=require('../endurance'),D=require('../robustness'),Z=require('../reinforcement'),P=require('../study-package');
const raw=f=>fs.readFileSync(path.join(__dirname,'..',f)),read=f=>raw(f).toString('utf8').replace(/^\uFEFF/,''),json=f=>JSON.parse(read(f));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study.json')]));
const bench=json('data/forecast/dual-scale-forecast-benchmarks.json'),data={hourly:json('data/forecast/source-hourly.json'),generation:json('assets/public-data/generation.json')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const api=win.window.LabBatch6Forecast,r=R.load(source,[]);
const manifest=Object.fromEntries(['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast',
  'peak-risk','peak-calibration','interchange','endurance','relief','cost-study','robustness','reinforcement'].map(f=>[f+'.js','./'+f+'.'+crypto.createHash('sha256').update(raw(f+'.js')).digest('hex').slice(0,12)+'.js']));
const archive={source,publicRows:R.decode(read('data/forecast/monthly-updates.csv'),source),api,bench,peakData:data,manifest};
const st=json('docs/branch1-robustness-study.json').body.session;
const items=st.book.items.map(x=>({key:x.id,label:x.title,settings:x.settings,plan:st.risks.find(y=>y.id===x.id).plan}));
const active=items.find(x=>x.key===st.book.active),env={r,bench,data,api,s:active.plan,o:active.settings};
const windowModel=U.run(K.run(r,env.o,bench,api,data,env.s,'','region'),env.s,st.endurance.find(x=>x.id===st.book.active).params,r);
const trial=W.live(windowModel,env,items,st.reference,st.book.active);
const out=D.analyze(D.context(trial,env,items),st.cost,st.robust);
const ctx=Z.context(out,env,items),spec=Z.defaults(out),before=JSON.stringify(st);
const solve=patch=>Z.solve(ctx,{...spec,...patch}),q=solve({});
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' vs '+b);
const sum=(xs,k)=>xs.reduce((n,x)=>n+x[k],0);
test('参数缺失、燃料为负、响应回补重叠及未知省区不能使用',()=>{
  for(const patch of [{fuel:-1},{area:'other'},{days:1.5},{hours:0},{back:20},{supply:Infinity},{duration:0},{shift:null},{source:''},{unknown:1}])
    assert.throws(()=>Z.validate({...spec,...patch}));
  assert.throws(()=>solve({plan:'missing'}),/不在/);
  assert.deepEqual(Z.levels(400,350),[0,100,200,300,350,400]);assert.deepEqual(Z.levels(0,200),[0]);
});
test('选定第 11 组，以第 01 组为对照。各小时变化与分项之和一致，超峰时段不遗漏',()=>{
  assert.equal(q.key,11);assert.equal(q.reports.length,11);
  const {m,a}=q.reports.find(y=>y.c.id==='line'),h=a.hourly[118];
  assert.equal(h.day,5);assert.equal(h.hour,22);assert.equal(m.days[4].hours,19);
  close(h.diff,347.25288560);close(h.delta.coal,331.27728293);
  close(h.delta.gas,-28.14246185);close(h.delta.net,44.11806452);
  close(m.days[3].refEnd,1.68684268);close(m.days[3].end,0);
  for(const y of q.reports)for(const x of y.a.hourly){
    close(x.diff,x.before-x.ref);close(x.diff,Object.values(x.delta).reduce((n,v)=>n+v,0));
    close(x.after,x.before-x.coal-x.gas-x.store-x.shift+x.back);
    close(x.region,x.regional+x.after-x.before);
  }
});
test('全部情景共同容量与分省要求，费用随价格变化，燃料耗用按调用量核算',()=>{
  assert.equal(q.levelsCount,1080);assert.equal(q.count,840);
  assert.ok(q.selected.ok);close(q.cheapest.maxCost,2283.6167693);
  close(q.powerFloor,347.25288560);close(q.energyFloor,6343.37991471);
  close(q.cheapest.power,q.powerFloor);close(q.least.power,q.powerFloor);
  assert.equal(q.prov.gd.count,11);assert.equal(q.prov.gd.remain,0);
  for(const {c,a,x,m} of q.reports){
    assert.deepEqual(a.worse,[]);close(a.localPeak,m.ref.zones.gd.peak);
    close(a.coalUsed,a.q.coal*300/1e6);close(a.add,a.coalUsed*c.result.p.coal);
    close(a.total,x.total-a.q.coal/1e4);close(a.delta,x.delta+a.add);
  }
  close(q.single.gas.maxCost,4073.71858123);assert.equal(q.single.gas.pass,11);
  assert.equal(q.single.store.pass,0);assert.equal(q.single.shift.pass,0);
  close(q.single.store.maxUse.store,1200);close(q.single.shift.maxUse.shift,1280);
});
test('资源不足、燃料受限、单日回补、换省与原条件均正确回算',()=>{
  const off={coal:0,gas:0,store:0,shift:0},none=solve(off);assert.equal(none.count,0);assert.equal(none.cheapest,undefined);
  const other=solve({...off,area:'yn'});assert.equal(other.count,0);assert.equal(other.prov.gd.remain,11);
  const shift=solve({...off,shift:400});assert.ok(!shift.selected.ok);assert.ok(shift.selected.maxUse.shift>0);
  for(const y of shift.reports)for(const d of y.m.days){
    const day=y.a.hourly.filter(h=>h.day===d.day);
    close(sum(day,'shift'),sum(day,'back'));
  }
  const gas=solve({coal:0});assert.ok(gas.selected.ok);
  close(gas.selected.maxCost,3879.07858123);assert.ok(gas.selected.cap.store>0);
  const limited=solve({fuel:1});assert.ok(limited.selected.ok);
  for(const y of limited.reports){
    assert.ok(y.a.coalUsed<=1.000001);
    assert.ok(y.a.q.store<=limited.selected.cap.store*4*.75+1e-6);
    for(const d of y.m.days)assert.ok(sum(y.a.hourly.filter(h=>h.day===d.day),'gas')*.19<=1500.000001);
  }
  const base=solve({scope:'base'});assert.equal(base.reports.length,1);close(base.powerFloor,303.66320818);
  close(base.selected.maxCost,1656.57655506);
  assert.equal(before,JSON.stringify(st));
});
test('新旧研究包均可核对。新增设置、逐时明细和文件可复现',async()=>{
  const old=await P.read(read('docs/branch1-robustness-study.json'));assertArchive(await P.verify(old,archive));
  const body=await P.read(read('docs/branch1-reinforcement-study.json'));
  assertArchive(await P.verify(body,archive));await assertReexport(P,body,archive);assert.deepEqual(body.session.repair,spec);
  const normalize=t=>t.replace(/^\uFEFF/,'').replace(/\r\n/g,'\n').trimEnd();
  assert.equal(normalize(read('docs/branch1-reinforcement-example.csv')),normalize(Z.csv(q)));
  assert.equal(body.snapshot.results[13]['补强 达标组合数'],840);
  const changed=await P.verify(body,archive,{...body.session,repair:{...spec,scope:'base'}});
  assert.ok(!changed.ok&&changed.failed.some(x=>x.group==='分省补强'));
  assert.match(Z.csv({...q,label:'=text'}),/'=text/);
  assert.doesNotMatch(Z.csv(q),/NaN|undefined|Infinity/);
  for(const f of ['dashboard.js','page-directory.js','docs/branch1-pages.csv','scenario-workbench.js'])assert.ok(read(f).includes('load/risk/repair'));
  assert.doesNotMatch(read('reinforcement.js'),/localStorage|sessionStorage|sendBeacon|indexedDB/);
});
