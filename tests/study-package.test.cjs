// 仅用合成补录和本地归档验证研究包，实际读数不写入仓库。
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const R=require('../monthly-register'),S=require('../research-scenarios'),P=require('../study-package');
const read=p=>fs.readFileSync(path.resolve(__dirname,'..',p),'utf8').replace(/^\uFEFF/,'');
const json=k=>JSON.parse(read('data/forecast/'+k+'.json'));
const source=Object.fromEntries(['national','monthly','industry','sector','project','climate','cities'].map(k=>[k,json(k+'-study')]));
const win={window:{}};
vm.runInNewContext(read('batch6-forecast.js'),win);
const env={api:win.window.LabBatch6Forecast,bench:json('dual-scale-forecast-benchmarks'),source,publicRows:[],
  manifest:{'rolling-forecast.js':'rolling-forecast.v1.js'}};
const first='2026-12-11',last='2026-12-12';
const ytd=R.load(source,[]).areas.gd.map.get('2026-10').ytd;
function electricity(v,d=first){
  return ['用电','广东','2026-11',String(v),(ytd+v).toFixed(5),'','','','','','',d,'合成核对,单位未变'];
}
function sample(){
  const book=S.createBook();
  book.rename('常温对照');book.options.shift=0.5;
  book.add('高温试算');
  Object.assign(book.options,{summer:30,includeProjects:true,anchor:true,delay:2,hydroPreset:'T10yr',
    regional:{GD:{tradCagr26_30:5.2,evManaged:false}},lossYear:2026,loss0:55,loss1:60});
  return {study:{name:'迎峰研究',version:'V2',purpose:'检查恢复的一致性',notes:'模拟补录\n保留第一批'},
    edition:first,local:[electricity(800),electricity(801,last)],reference:1,book:{active:2,items:book.list()}};
}
let snap;
test.before(async()=>{snap=await P.save(sample(),env)});
async function reseal(change){
  const pack=JSON.parse(snap);
  change(pack.body);
  pack.sha256=await P.digest(pack.body);
  return JSON.stringify(pack);
}
test('研究包完整复原两套方案、对照关系、历史资料日期与后续修订',async()=>{
  const body=await P.read('\uFEFF'+snap);
  assert.deepEqual(body.session,sample());
  const result=await P.verify(body,env);
  assert.equal(result.ok,true);assert.ok(result.rows.length>1000);
  const ledger=R.load(source,result.local,body.session.edition);
  assert.equal(ledger.common,'2026-10');
  assert.equal(ledger.areas.gd.asOf,'2026-11');
  assert.equal(ledger.areas.gd.map.get('2026-11').actual,800);
  assert.equal(R.load(source,result.local).areas.gd.map.get('2026-11').actual,801);
  const data=body.snapshot.results['2'];
  assert.equal(data['五省区合计 2027 年用电量'],S.calculate(ledger,sample().book.items[1].settings).future);
  assert.equal(data['五省区合计 2027 年含另计线损'],data['五省区合计 2027 年用电量']+60);
  assert.equal(Object.keys(data).filter(x=>x.includes('迎峰待替代')).length,12);
  assert.ok(Number.isFinite(data['2035 年区域减分省']));
  assert.ok(Number.isFinite(data['广东 2027 年夏季晚峰余量（万千瓦）']));
  assert.equal(P.title(body.session,0),'原始基准');
});
test('整批恢复前完成校验，保留已有对象引用，恢复后新增方案不重号',()=>{
  const bk=S.createBook(),live=bk.options;
  bk.add('旧的工作内容');const before=bk.list();
  for(const mutate of [s=>s.active=90,s=>s.items[0].title='高温试算',s=>s.items[1].id=1,
    s=>s.items[0].title='原始基准',s=>s.items[1].settings.shift=88,s=>s.items[1].title='<a>']){
    const snap=sample().book;mutate(snap);
    assert.throws(()=>bk.restore(snap));assert.deepEqual(bk.list(),before);
  }
  const state=sample().book;state.items[0].id=7;
  bk.restore(state);assert.equal(live,bk.options);assert.equal(bk.title,'高温试算');
  assert.equal(live.summer,30);assert.equal(live.loss1,60);
  bk.select(7);assert.equal(live.summer,0);bk.add('副本');assert.equal(bk.active,8);
  bk.select(2);live.regional.GD.evManaged=true;assert.equal(state.items[1].settings.regional.GD.evManaged,false);
});
test('同日期、同截止月的实绩修订仍被识别，定位至具体地区和月份',async()=>{
  const now=sample();now.local[0]=electricity(801);
  const report=await P.verify(await P.read(snap),env,now);
  assert.equal(report.ok,false);
  const actual=report.failed.find(x=>x.label==='广东 2026-11 单月');
  assert.deepEqual([actual.a,actual.b,actual.diff],[800,801,1]);
  assert.ok(report.failed.some(x=>x.label==='广东 2027 年用电量'));
  assert.ok(!report.failed.some(x=>x.label==='五省区合计 2027 年用电量'));
  assert.ok(report.failed.some(x=>x.label==='本地补录内容'));
});
test('不可见批次、非活动方案、对照切换及说明变更也可核对',async()=>{
  const body=await P.read(snap),now=sample();
  now.local[1]=electricity(803,last);now.book.items[0].settings.shift=1;
  now.reference=0;now.study.version='第三版';
  const {failed}=await P.verify(body,env,now);
  for(const k of ['对照方案','分省增速调整','研究版本','本地补录内容'])assert.ok(failed.some(x=>x.label===k),k);
  assert.ok(!failed.some(x=>x.group==='用电底表'));
});
test('底表、公开补录、模型程序和供需参数均核对内容',async()=>{
  const body=await P.read(snap);
  const altered={...env,manifest:{'rolling-forecast.js':'rolling-forecast.v2.js'},
    source:{...source,monthly:{...source.monthly,sourceUpdated:'同月修订'}},
    publicRows:R.decode(R.encode([R.columns,[...electricity(802,'2026-12-13')]]),source),
    bench:{...env.bench,revision:'v2'}};
  const result=await P.verify(body,altered);
  assert.equal(result.ok,false);
  for(const label of ['公开补录','分省电量','模型程序','模型参数底表'])assert.ok(result.failed.some(d=>d.label===label));
});
test('损坏文件、无效版本和单方案文件不会被当作研究包载入',async()=>{
  await assert.rejects(P.read('{"a":'),/无法读取/);
  await assert.rejects(P.read(snap.replace('高温试算','高温试算二')),/校验失败/);
  await assert.rejects(P.read(read('docs/branch1-scenario-example.json')),/单个方案/);
  await assert.rejects(P.read('{"format":"future"}'),/版本不支持/);
  await assert.rejects(P.read('{"format":"lab-study-v1","body":{"__proto__":{}},"sha256":"x"}'));
});
test('即使重新计算文件摘要，也不采信篡改过的结果或缺失的校验项',async()=>{
  const body=await P.read(await reseal(b=>{
    b.snapshot.results[2]['2030 年区域用电量']+=2;
    delete b.snapshot.results[0]['全国 2027 年用电量'];
  }));
  const result=await P.verify(body,env);
  assert.deepEqual(result.failed.map(x=>x.label).sort(),['2030 年区域用电量','全国 2027 年用电量'].sort());
  assert.equal(result.failed.find(x=>x.label==='2030 年区域用电量').diff,-2);
});
test('元数据、地区、范围、损坏的补录、重复行和无效历史版本均拒绝',async()=>{
  for(const change of [s=>s.reference=s.book.active,s=>s.reference=999,s=>s.study.name='=1+2',
    s=>s.study.notes='x'.repeat(501),s=>s.book.items[1].settings.regional.HI={aidc2030:200000},
    s=>s.local.push(s.local[0]),s=>s.local[0][1]='未知',s=>s.local[1][4]='0',s=>s.edition='2026-02-13',
    s=>s.local[0][12]='=HYPERLINK()',s=>s.extra='异常字段']){
    const s=sample();change(s);await assert.rejects(P.save(s,env));
  }
});
test('差异报告保留两侧数据、差额、资料期及版本，文本不会被识别为公式',async()=>{
  const body=await P.read(snap),now=sample();
  now.study.purpose='=1+2';now.local[0]=electricity(801);
  const report=await P.verify(body,env,now),csv=P.report(body,report,'当前会话核对');
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"广东 2026-11 单月","800","801","1","差异"'));
  assert.ok(csv.includes('"资料版本","2026-12-11"'));
  assert.ok(csv.includes('"\u0027=1+2"'));
  assert.ok(P.report(body,report,'当前会话核对',true).includes('会话已更改'));
});
test('无补录时仍能还原内置对照，地区不同按相同迎峰地区核对',async()=>{
  const now=sample();now.reference=0;now.local=[];now.edition='base';
  now.book.items[1].settings.supply='yn';
  const body=await P.read(await P.save(now,env));
  assert.ok((await P.verify(body,env)).ok);
  for(const id of [0,1,2])assert.ok(Number.isFinite(body.snapshot.results[id]['云南 12 个月待替代电量']));
});
