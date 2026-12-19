const test=require('node:test'),assert=require('node:assert/strict');
const R=require('../monthly-register'),S=require('../research-scenarios'),X=require('../project-revisions');
const J=require('../forecast-log'),P=require('../study-package'),vm=require('node:vm'),fs=require('node:fs');
const {projects,asOf}=require('../data/tracking/projects.json');
const source=Object.fromEntries(['monthly','national','climate','industry','cities','project','sector']
  .map(k=>[k,require('../data/forecast/'+k+'-study.json')]));
const reg=R.load(source,[]);
const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' != '+b);
const params={mode:'launch',year:2027,oldStart:'2027-02-01',newStart:'2027-05-01',annual:7629.33,utilization:70,
  ramp:Array.from({length:6},(_,i)=>(i+1)*100/6),peakDate:'',peakMW:null,gridPct:null,simultaneousPct:null};
function proposal(id='gd-turing',p=params,coverage='none'){
  const project=projects.find(x=>x.id===id);
  return {...X.record(project,asOf,p,project.events.at(-1).id),reason:'合成情景，仅用于核对',coverage};
}
const outage={mode:'outage',year:2027,oldStart:'2027-01-30',oldEnd:'2027-02-01',
  newStart:'2027-01-30',newEnd:'2027-02-04',runningMW:15,residualMW:5};
const run=(o,id='sum',r=reg)=>S.calculate(r,o,id);
const months=(o,id='sum')=>Object.fromEntries(S.monthly(run(o,id),o).map(m=>[m.ym,m.value]));
const defaults=S.initial();
test('单项修正可回到未计入或已计上版两种口径，原情景、全国和无关省区保持独立',()=>{
  const base=run(defaults),e=proposal();
  for(const [coverage,change] of [['none',2462.98464],['prior',-1336.35205]]){
    e.coverage=coverage;
    const o=X.replace(defaults,e),q=X.reconcile(reg,defaults,e,S);
    close((run(o).future-base.future)*10000,change,.01);
    close((run(o,'gd').future-run(defaults,'gd').future)*10000,q.net);
    close(q.next,run(o,'gd').future);
    close(run(o,'gx').future,run(defaults,'gx').future);
    close(run(o,'cn').future,run(defaults,'cn').future);
    close(q.delta,-1336.35205,.01);
    close(run(o).standard,base.standard);
    assert.equal(X.reconcile(reg,o,e,S).net,0);
    assert.deepEqual(X.without(o,e),defaults);
  }
  assert.ok(!defaults.projectRevisions);
});
test('第一轮原程序只允许逐项结果完全一致时提示迁移，其他程序摘要仍拒绝',async()=>{
  const env={window:{}},hash=require('node:crypto').createHash;
  vm.runInNewContext(fs.readFileSync(require.resolve('../batch6-forecast.js'),'utf8'),env);
  const scripts=['monthly-register','rolling-forecast','adaptive-forecast','project-core','research-scenarios','batch6-forecast'];
  const manifest=Object.fromEntries(scripts.map(name=>[name+'.js','./'+name+'.'+hash('sha256').update(fs.readFileSync(require.resolve('../'+name+'.js'))).digest('hex').slice(0,12)+'.js']));
  const context={source,bench:require('../data/forecast/dual-scale-forecast-benchmarks.json'),api:env.window.LabBatch6Forecast,manifest,publicRows:[]};
  const old={...context,manifest:{...manifest,'research-scenarios.js':'./research-scenarios.71e6bb072908.js'}};
  const book=S.createBook();
  const session={study:{name:'旧版研究',version:'V1',purpose:'',notes:''},edition:'latest',local:[],reference:0,book:{active:1,items:book.list()}};
  const body=await P.read(await P.save(session,old));
  const outcome=await P.verify(body,context);
  assert.ok(outcome.migration);assert.equal(outcome.ok,false);
  assert.equal((await P.verify(body,{...context,manifest:{...manifest,'project-core.js':'changed.js'}})).migration,false);
  const other=structuredClone(session);other.book.items[0].settings.shift=1;
  assert.equal((await P.verify(body,context,other)).migration,false);
});
test('开启公开计划后，月度区间回测仍用未调整模型作基准，预览不重复计入',()=>{
  const model=require('../forecast-review'),e=proposal();
  const o=X.replace(defaults,e),uniform={...defaults,includeProjects:true};
  const on=X.replace(uniform,{...e,coverage:'catalog'});
  const check=model.recheck(reg,run(on,'gd'),on);
  assert.equal(check.months.length,14);
  const preview=S.calculate(reg,o,'gd',reg.common,{preview:true});
  const rows=run(on,'gd').rows;
  for(const [i,x] of preview.rows.entries())close(x.original+x.available,rows[i].value);
});
test('事前留档三种版本同口径核对，排除事后和无实绩记录，并保留改善期数',async()=>{
  const opts=X.replace(defaults,proposal()),meta={study:'合成复演',version:'v1',scheme:'数据校验',type:'formal',note:''};
  const v=await J.capture(reg,opts,meta,{},()=>new Date('2026-12-20T03:00:00Z'));
  const march=v.body.regions.gd.rows.find(x=>x.ym==='2027-03');
  assert.ok(march.priorCase>march.value);
  const raw=J.assess([v],reg,[],'gd');
  assert.equal(J.projectScores(raw).all.n,0);
  const sample=raw.map(q=>({...q,actual:q.x.value,eligible:q.ym!=='2027-05'}));
  const ranks=J.projectScores(J.scores(sample).chosen);
  assert.equal(ranks.all.n,9);assert.equal(ranks.changed.n,6);
  assert.equal(ranks.changed.improved,6);
  assert.ok(ranks.changed.stats[1].mae>0);assert.equal(ranks.changed.stats[2].mae,0);
  assert.equal(J.projectScores(J.scores(sample,'pair').chosen).all.n,1);
  const changed=structuredClone(v);
  changed.body.regions.gd.rows.find(x=>x.ym==='2027-03').priorCase+=1;
  assert.throws(()=>J.validate(changed),/上版进度/);
});
test('统一计划按编号替换。推迟月数、气温、额外负荷与春节调整不叠加同一项目',()=>{
  for(const method of ['normal','blend','base','trend']){
    const o={...defaults,method,delay:2,includeProjects:true,util:55,summer:20,festival:true,loads:{gd:{year:2027,ai:1,ev:2,elec:0}}};
    const e=proposal('gd-turing',params,'catalog'),q=X.reconcile(reg,o,e,S);
    const next=X.replace(o,e);
    S.validate(next);
    close(q.next,run(next,'gd').future);
    const before=months(o),after=months(next);
    for(const m of q.rows)close((after[m.month]-before[m.month])*10000,m.net);
    assert.ok(q.fromPlan);
    const recent={...e,params:{...params,newStart:'2027-07-15'}};
    const again=X.replace(next,recent);
    assert.equal(again.projectRevisions.length,1);
    close(run(again).future,run(X.replace(o,recent)).future);
    assert.throws(()=>S.validate({...next,includeProjects:false}));
  }
});
test('跨月检修按自然日分摊，1—2月合计与逐省、迎峰电量守恒，远期无永久减量',()=>{
  const e=proposal('hn-kaimeite',outage,'prior'),o={...defaults,janShare:42,anchor:true},next=X.replace(o,e);
  const before=months(o,'hn'),after=months(next,'hn');
  close(after['2027-01'],before['2027-01']);
  close((after['2027-02']-before['2027-02'])*10000,-72);
  close((run(next).rows.find(x=>x.ym==='2027-02').value-run(o).rows.find(x=>x.ym==='2027-02').value)*10000,-72);
  close(S.supply(reg,next,'hn').months.find(x=>x.ym==='2027-02').forecastYiKwh,after['2027-02']);
  close(run(next).standard,run(o).standard);
  close(X.outlook({...e,planning:'prior'},2030).net,0);
  assert.equal(X.outlook(e,2035).net,null);
});
test('手工已含量按月扣除，缺项、错误符号和同一年度重复记录均被拦截',()=>{
  const e=proposal();e.coverage='manual';e.included=Array(12).fill(20);
  const o=X.replace(defaults,e);
  close((run(o).future-run(defaults).future)*10000,2462.98464-240,.01);
  for(const included of [[],Array(12).fill(null),Array(12).fill(-3)])assert.throws(()=>X.replace(o,{...e,included}));
  assert.throws(()=>S.validate({...o,projectRevisions:[e,e]}));
  for(const patch of [{url:'javascript:alert(1)'},{asOf:'2026-01-01'},{region:'gx'},{reason:' '},{x:1}])
    assert.throws(()=>X.replace(o,{...e,...patch}));
});
test('已结束的月份不改实绩，回看旧版不得带入晚披露的事实；停产可单独检查规划已含量',()=>{
  const e=proposal('yn-muguang',{mode:'exit',year:2026,oldStart:'',newStart:'2026-01-01',runningMW:11,residualMW:1});
  const o=X.replace(defaults,e),q=X.reconcile(reg,defaults,e,S);
  assert.equal(q.open,2);
  close((run(o).current-run(defaults).current)*10000,-61*24);
  close(run(o).future,run(defaults).future);
  close(X.outlook({...e,planning:'none'},2035).net,-365*24);
  close(run(o,'sum',R.load(source,[],'base')).current,run(defaults).current);
});
test('切换、导出、恢复、重置及多项目汇总相互独立',()=>{
  const book=S.createBook(),one=X.replace(defaults,proposal()),two=X.replace(one,proposal('hn-kaimeite',outage,'prior'));
  book.add('双项核对',two);
  close((run(two).future-run(one).future)*10000,-72);
  const txt=book.config('2026-10');
  book.select(1);assert.deepEqual(book.options,defaults);
  book.import(txt);assert.deepEqual(book.options,two);
  book.reset();assert.deepEqual(book.options,defaults);
  assert.equal(book.list()[1].settings.projectRevisions.length,2);
});
test('留档保存原文、处理依据和截止时间，早于依据日期不能正式留档',async()=>{
  const o=X.replace(defaults,proposal()),meta={study:'核查',version:'V1',scheme:'核对方案',note:'试验',type:'formal'};
  const at=date=>J.capture(reg,o,meta,{},()=>new Date(date+'T03:00:00Z'));
  await assert.rejects(at('2026-12-18'));
  const entry=await at('2026-12-20');
  const saved=await J.read(await J.save([entry]));
  assert.equal(saved[0].body.options.projectRevisions[0].url,proposal().url);
  assert.equal(entry.body.through,asOf);
  assert.notEqual(entry.body.code,await P.program({}));
  close(J.totals(entry.body.regions.gd).next,run(o,'gd').future);
});
test('研究包保存和回读可复算，项目程序改变会被识别',async()=>{
  const env={window:{}};vm.runInNewContext(fs.readFileSync(require.resolve('../batch6-forecast.js'),'utf8'),env);
  const context={source,bench:require('../data/forecast/dual-scale-forecast-benchmarks.json'),api:env.window.LabBatch6Forecast,manifest:{},publicRows:[]};
  const book=S.createBook();
  book.add('复核后',X.replace(book.options,proposal()));
  const session={study:{name:'项目复核',version:'V1',purpose:'',notes:''},edition:'latest',local:[],reference:1,book:{active:2,items:book.list()}};
  const body=await P.read(await P.save(session,context));
  assert.ok((await P.verify(body,context)).ok);
  assert.equal((await P.verify(body,{...context,manifest:{'tracking-impact.js':'changed.js'}})).ok,false);
});
