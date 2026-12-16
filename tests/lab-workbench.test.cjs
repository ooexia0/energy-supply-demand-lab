// 研究工作台跨专题检查。仅使用本地清单和教学数据。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const Rec=require('../lab-records.js'),G=require('../stage-governance.js'),P=require('../study-package.js');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8').replace(/^\uFEFF/,'');
const sample={title:'试算',summary:'示例摘要',source:'教学数据',limits:'用于复核',metrics:[{name:'出力',value:1.25,unit:'万千瓦'}]};

test('页面清单、工作台、阶段脚本和全部 8 个入口相互对应',()=>{
  const rows=read('docs/branch1-pages.csv').trim().split(/\r?\n/).slice(1).map(x=>x.slice(1,-1).split('","'));
  assert.equal(rows.length,91);assert.equal(new Set(rows.map(x=>x[4])).size,91);
  const old=rows.slice(0,50).map(([, ,title,page,href,description])=>({title,page,href,description}));
  const list=G.catalog(old,Rec.rounds);
  assert.deepEqual(list.map(x=>[x.title,x.page,x.href,x.note]),rows.map(x=>[x[2],x[3],x[4],x[5]]));
  const home=read('dashboard.js');assert.ok(home.includes('#load/lab/48/'));
  const routed=G.groups.flatMap((group,i)=>{
    assert.ok(home.includes(group));const links=G.filterCatalog(list,i+1,'');
    assert.ok(links.length);return links.map(x=>x.href);
  });
  assert.deepEqual(routed.sort(),rows.map(x=>x[4]).sort());
  assert.deepEqual(Rec.rounds.map(x=>x.round),Array.from({length:41},(_,i)=>30+i));
  for(const module of new Set(Rec.rounds.map(x=>x.file)))assert.equal(typeof require('../'+module).mount,'function');
});

test('首页目录可独立打开，无须加载台账或保供模型',async()=>{
  const calls=[],box={document:{},LabRoundRecords:Rec,LabDirectory:{base:()=>[]},LabTopics:{sections:[]},
    LabEnsureScripts:async keys=>calls.push(...keys),LabStageGovernance:{mount:(_,ctx)=>calls.push(ctx.category)}};
  vm.runInNewContext(read('lab-workbench.js'),box);
  const host={querySelector:()=>({})};
  await box.LabWorkbench.mount(host,'load/lab/48/3',()=>{});
  assert.deepEqual(calls,['stage-governance.js',3]);
  assert.equal(box.LabWorkbench.parse('#load/lab/48/9').category,0);
  assert.equal(box.LabWorkbench.parse('#load/lab/37').current.round,37);
  await assert.rejects(box.LabWorkbench.read('../local'),/平台内/);
});

test('工作台试算、已纳入的记录、恢复失败时的原草稿相互独立',()=>{
  const records=Rec.create(),api=records.bind(k=>k);
  api.set(34,{recent:40});api.publish(34,sample);
  assert.equal(records.snapshot(),null);
  api.commit();const pinned=records.snapshot();
  api.set(34,{recent:60});const pending=records.draft();
  assert.equal(records.snapshot().inputs[34].recent,40);
  records.restore(null);assert.equal(records.count(),0);
  records.restore(pinned,pending);assert.equal(api.get(34).recent,60);
  assert.equal(records.changed(),true);assert.deepEqual(records.snapshot(),pinned);
  records.pin();assert.equal(records.changed(),false);
  api.detach();assert.equal(records.has(),false);assert.equal(api.get(34).recent,60);
});

test('只将受上游变化影响的专题标为过期，过期稿不能直接导出',()=>{
  const records=Rec.create(),api=records.bind(k=>k);
  for(const k of [30,31,32,34,35,36,37]){api.set(k,{val:1});api.publish(k,sample)}
  const live=()=>G.evidence(api.results(true),Rec.rounds);
  const original=G.configureDraft(null,live());
  assert.equal(G.reportData(original,live()).sections.length,7);
  api.set(30,{val:2});assert.deepEqual(Object.keys(api.results()),['34','35','36','37']);
  api.set(34,{val:2});assert.deepEqual(Object.keys(api.results()),['37']);
  assert.throws(()=>G.reportData(original,live()),/重新取数/);
  assert.equal(Object.keys(records.bind(k=>k+'v2').results()).length,0);
});

test('异常参数不能覆盖已经纳入的记录',()=>{
  const records=Rec.create(),api=records.bind(k=>k);
  api.set(43,{code:'44'});records.pin();const before=records.snapshot();
  assert.throws(()=>api.set(29,{}));assert.throws(()=>api.set(34,{number:NaN}));
  assert.throws(()=>api.set(49,JSON.parse('{"__proto__":{"injected":true}}')));
  assert.throws(()=>records.restore({version:1,inputs:{},results:{44:{}}}));
  assert.deepEqual(records.snapshot(),before);assert.equal(records.changed(),false);
});

test('教学包可回读六个阶段的成果和草稿，改动快照后文件校验失败',async()=>{
  const file=read('docs/branch1-parallel-study.json'),body=await P.read(file);
  const x=body.session.lab,rows=G.evidence(x.results,Rec.rounds);
  assert.equal(G.reportData(x.inputs[49],rows).sections.length,6);
  const stages=new Set(Rec.rounds.filter(t=>x.results[t.round]).map(t=>t.stage));
  assert.equal(stages.size,6);
  const edited=JSON.parse(file);edited.body.session.lab.results[30].summary='变更';
  await assert.rejects(P.read(JSON.stringify(edited)),/校验失败/);
});
