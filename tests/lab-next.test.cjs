// 跨专题回归。均使用随仓库保存的公开台账和教学包。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const Rec=require('../lab-records'),G=require('../stage-governance'),O=require('../stage-outcomes');
const P=require('../study-package'),R=require('../monthly-register');
const read=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8').replace(/^\uFEFF/,'');
const prior=read('docs/branch1-parallel-study.json');
const legacy=JSON.parse(prior).body.session;
const row=n=>({title:'专题 '+n,summary:'样本 '+n,limits:'仅供教学',source:'测试台账',metrics:[{name:'电量',value:10,unit:'亿千瓦时'}]});
const scope=[51,52,53,54,55,56,57,58,59,60,61,62,63,64,65,66,67];

test('按研究输入传递过期状态，独立台账与其他情景互不影响',()=>{
  const m=Rec.create(),a=m.bind(n=>n);
  for(const n of scope){a.set(n,{value:1});a.publish(n,row(n))}
  a.commit();
  const stale=()=>Object.entries(a.results(true)).filter(([,v])=>v.stale).map(([id])=>Number(id));
  assert.deepEqual(stale(),[]);
  a.set(52,{value:2});assert.deepEqual(stale(),[52,53]);
  m.restore(m.snapshot());a.set(56,{value:2});
  assert.deepEqual(stale(),[56,57,58,59,60,61,65,66,67]);
  assert.ok(a.results()[54]);assert.ok(a.results()[64]);
  m.restore(m.snapshot());a.set(60,{value:3});
  assert.deepEqual(stale(),[60,61,65,66,67]);
  m.restore(m.snapshot());a.set(66,{value:4});assert.deepEqual(stale(),[66,67]);
  assert.ok(Rec.filesFor(67).includes('stage-adequacy.js'));
  assert.ok(Rec.filesFor(67).includes('stage-outlook.js'));
  assert.throws(()=>a.set(71,{}));assert.throws(()=>a.publish(29,row(29)));
});

test('上游重算后，联合专报不能沿用旧稿直接导出',()=>{
  const m=Rec.create(),a=m.bind(k=>k);
  for(const n of [57,58,59,60,61,65,66,67]){a.set(n,{period:'2027-07'});a.publish(n,row(n))}
  const live=()=>G.evidence(a.results(true),Rec.rounds);
  const draft=O.draftFor(null,live());
  assert.equal(O.report(draft,live()).sections.length,8);
  a.set(58,{period:'2027-08'});
  assert.throws(()=>O.report(draft,live()),/过期|变化/);
  for(const n of [58,59,60,61,65,66,67])a.publish(n,{...row(n),summary:'复算'});
  assert.throws(()=>O.report(draft,live()),/过期|变化/);
  assert.equal(O.report(O.draftFor(null,live()),live()).sections.length,8);
});

test('恢复后编辑草稿会触发关闭提醒，保存前后状态和打包内容一致',()=>{
  const book={active:legacy.book.active,list:()=>JSON.parse(JSON.stringify(legacy.book.items))};
  const handlers=new Map(),m=Rec.create();
  const box={MonthlyRegister:R,LabRoundRecords:m,LabRolling:{book,packageContext:()=>({local:[],observations:[],pending:false,edition:'latest',revision:0})},
    addEventListener:(k,f)=>handlers.set(k,f),removeEventListener:k=>handlers.delete(k)};
  vm.runInNewContext(read('scenario-workbench.js'),box);
  const ws=box.LabScenarioUI.workspace,a=m.bind(k=>k,ws.refresh);
  m.restore(legacy.lab);ws.saved('已恢复并核对');
  assert.equal(ws.dirty(),false);
  a.set(49,{...a.get(49),title:'新标题'});
  assert.match(ws.label(),/尚未纳入/);
  assert.notEqual(ws.capture().lab.inputs[49].title,'新标题');
  assert.ok(handlers.has('beforeunload'));
  let protectedDraft=false;
  handlers.get('beforeunload')({preventDefault(){protectedDraft=true}});
  assert.equal(protectedDraft,true);
  ws.saved('已核对旧包');assert.ok(ws.dirty());
  a.commit();assert.equal(ws.capture().lab.inputs[49].title,'新标题');assert.ok(ws.dirty());
  ws.saved('已生成研究包');assert.equal(handlers.has('beforeunload'),false);
  a.set(69,{title:'专报新标题'});assert.ok(ws.dirty());
  assert.equal(ws.capture().lab.inputs[69],undefined);
  a.commit();ws.saved('已保存');assert.equal(ws.capture().lab.inputs[69].title,'专报新标题');
  assert.equal(ws.dirty(),false);
});

test('只迁移已识别的原版工作台，保留程序差异，拒绝不明摘要和其他结果差异',async()=>{
  const pkg=await P.read(prior);
  const source=Object.fromEntries(['monthly','national','cities','industry','sector','project','climate'].map(k=>[k,JSON.parse(read('data/forecast/'+k+'-study.json'))]));
  const box={window:{}};vm.runInNewContext(read('batch6-forecast.js'),box);
  const env={source,publicRows:R.decode(read('data/forecast/monthly-updates.csv'),source),manifest:require('./legacy-study-check.cjs').publishedManifest(),api:box.window.LabBatch6Forecast,
    bench:JSON.parse(read('data/forecast/dual-scale-forecast-benchmarks.json'))};
  // 未知程序不能仅凭工作台摘要迁移。再用已核实的线上版本单独复核工作台升级。
  const missing={...env,manifest:{}};
  const mixed=await P.read(await P.save(pkg.session,missing));
  mixed.snapshot.fingerprints.lab=pkg.snapshot.fingerprints.lab;
  assert.equal((await P.verify(mixed,missing)).migration,false);
  const next=await P.read(await P.save(pkg.session,env));
  assert.equal((await P.verify(next,env)).ok,true);
  next.snapshot.fingerprints.lab=pkg.snapshot.fingerprints.lab;
  const q=await P.verify(next,env);
  assert.equal(q.ok,false);assert.equal(q.migration,true);assert.equal(q.labUpgrade,true);
  assert.equal(q.failed.length,1);
  const alter=JSON.parse(JSON.stringify(next.session));alter.lab.inputs[49].title='文字已更新';
  assert.equal((await P.verify(next,env,alter)).migration,false);
  next.snapshot.fingerprints.lab='0'.repeat(64);
  assert.equal((await P.verify(next,env)).migration,false);
});
