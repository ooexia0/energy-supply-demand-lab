// 第 71—90 轮的跨页回归。只用项目中的教学包、只读归档和内存替身。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const Rec=require('../lab-records'),G=require('../stage-governance'),P=require('../study-package'),R=require('../monthly-register');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const table=name=>read('docs/'+name+'.csv').trim().split(/\r?\n/).slice(1).map(s=>s.slice(1,-1).split('","'));

test('20 个轮次可以检索到原有地址，操作说明和清单相符',()=>{
  const pages=table('branch1-pages').slice(0,50).map(([group,section,title,page,href,description])=>({group,section,title,page,href,description}));
  const rows=G.catalog(pages,Rec.rounds),guide=table('branch1-round90-pages');
  assert.equal(rows.length,91);assert.equal(guide.length,20);assert.equal(Rec.improvements.length,20);
  for(const [i,[n,title,paths,note]] of Rec.improvements.entries()){
    assert.equal(n,i+71);
    assert.deepEqual(guide[i],[String(n),title,paths.map(p=>rows.find(x=>x.href===p).title).join('、'),paths.join('、'),note]);
    assert.deepEqual(G.filterCatalog(rows,0,'第 '+n+' 轮').map(x=>x.href).sort(),[...paths].sort());
  }
  const box={LabRoundRecords:Rec};vm.runInNewContext(read('lab-workbench.js'),box);
  assert.equal(box.LabWorkbench.parse('#load/lab/48/0?q=第%2080%20轮').query,'第 80 轮');
  assert.equal(box.LabWorkbench.parse('#load/lab/48/0?q=广东+燃料').query,'广东 燃料');
  assert.equal(box.LabWorkbench.parse('#load/lab/48/0?q=%F8').query,'');
});

test('独立温升不受月度输入变动影响，承接后标出变动来源',()=>{
  const m=Rec.create(),a=m.bind(k=>k);
  const publish=k=>a.publish(k,{title:'教学试算',summary:'独立输入',source:'标准算例',limits:'只用于检查',metrics:[{name:'电量',value:1,unit:'亿千瓦时'}]});
  const chain=[57,58,59,60,61,65,66,67];
  a.set(57,{source:'manual',spring:'calendar'});a.set(58,{mode:'heat'});
  for(const k of chain)publish(k);
  a.set(55,{pct:1});a.set(56,{cdd:1});assert.equal(Object.keys(a.results()).length,8);
  a.set(57,{source:'linked',spring:'calendar'});assert.equal(Object.keys(a.results()).length,7);
  a.set(58,{mode:'demand'});for(const k of chain)publish(k);
  a.commit();assert.equal(m.pending(),false);a.set(56,{cdd:2});assert.equal(m.pending(),true);
  assert.equal(Object.keys(a.results()).length,0);
  for(const k of chain)assert.deepEqual(a.results(true)[k].change.fields,[56]);
  a.set(56,{cdd:1});assert.equal(m.pending(),false);assert.equal(Object.keys(a.results()).length,8);
});

test('一份台账读取失败时不提交半套资料，重试并发请求只读取一次',async()=>{
  let calls=0,down=true;
  const box={MonthlyRegister:{decode:()=>[]},RollingForecast:{},ResearchScenarios:{methods:{},createBook:()=>({options:{}})},
    fetch:async url=>{calls++;return {ok:!down||!url.endsWith('cities-study.json'),text:async()=>'',json:async()=>({url})}}};
  vm.runInNewContext(read('rolling-study.js'),box);
  const L=box.LabRolling;
  await assert.rejects(L.initialise(),/cities-study/);
  assert.equal(L.packageContext().source,undefined);assert.equal(calls,8);down=false;
  await Promise.all([L.initialise(),L.initialise()]);await L.initialise();
  assert.equal(calls,16);assert.equal(Object.keys(L.packageContext().source).length,7);
});

test('台账不可用时，验收页仍挂载本机资源自检和重试入口',async()=>{
  const nodes=new Map(),node={querySelector(k){if(!nodes.has(k))nodes.set(k,{...node});return nodes.get(k)}};
  let mounted=0;
  const box={LabRoundRecords:Rec,document:{},LabRolling:{initialise:async()=>{throw Error('台账读取失败')}},
    LabEnsureScripts:async()=>{},LabSiteCheck:{mount:()=>{mounted++}}};
  vm.runInNewContext(read('lab-workbench.js'),box);
  await box.LabWorkbench.mount(node,'#load/lab/70',k=>k);
  assert.match(nodes.get('[data-lr-body]').innerHTML,/台账读取失败/);
  assert.equal(typeof nodes.get('[data-lr-retry]').onclick,'function');assert.equal(mounted,1);
  await nodes.get('[data-lr-retry]').onclick();assert.equal(mounted,2);
});

test('先核对标准包完整性，只为可识别的旧程序摘要提供迁移',async()=>{
  const pkg=await P.read(read('docs/branch1-round90-standard.json'));
  const prior=await P.read(read('docs/branch1-joint-study.json'));
  const source=Object.fromEntries(['monthly','national','cities','industry','sector','project','climate'].map(k=>[k,JSON.parse(read('data/forecast/'+k+'-study.json'))]));
  const box={window:{}};vm.runInNewContext(read('batch6-forecast.js'),box);
  const env={source,publicRows:R.decode(read('data/forecast/monthly-updates.csv'),source),manifest:require('./legacy-study-check.cjs').publishedManifest(),api:box.window.LabBatch6Forecast,
    bench:JSON.parse(read('data/forecast/dual-scale-forecast-benchmarks.json'))};
  assert.equal(pkg.session.study.version,'R90');assert.equal(Object.keys(pkg.session.lab.results).length,11);
  // 未知程序不能仅凭工作台摘要迁移。再用已核实的线上版本单独复核工作台升级。
  const missing={...env,manifest:{}};
  const mixed=await P.read(await P.save(prior.session,missing));
  mixed.snapshot.fingerprints.lab=prior.snapshot.fingerprints.lab;
  assert.equal((await P.verify(mixed,missing)).migration,false);
  const next=await P.read(await P.save(prior.session,env));
  assert.equal((await P.verify(next,env)).ok,true);
  next.snapshot.fingerprints.lab=prior.snapshot.fingerprints.lab;
  const q=await P.verify(next,env);
  assert.equal(q.ok,false);assert.equal(q.labVersion,70);assert.equal(q.migration,true);assert.equal(q.failed.length,1);
  next.snapshot.fingerprints.lab='0'.repeat(64);assert.equal((await P.verify(next,env)).migration,false);
});
