/* 固定样本用于校验口径；不调用外部模型。 */
const assert=require('node:assert/strict');
const test=require('node:test');
const desk=require('../planning-desk.js');
const data=require('../data/tracking/projects.json');
const planning=require('../data/tracking/planning.json');
const study=require('../data/forecast/project-study.json');
const records=desk.projectsAt(data);
const project=id=>records.find(v=>v.id===id);
const near=(actual,expected)=>assert.ok(Math.abs(actual-expected)<1e-8,actual+' != '+expected);
const series=q=>q.values.map(v=>v[1]);

test('台账按对象计数，不重复计算披露记录；不把土建及一期供电当作用户负荷',()=>{
  assert.equal(records.length,data.projects.length);
  assert.equal(desk.distribution(records).reduce((n,entry)=>n+entry[1],0),records.length);
  assert.deepEqual(desk.distribution([project('gz-telecom')]),[['建设及其他',1]]);
  assert.equal(desk.samples(records,'compute').length,5);
  assert.equal(desk.samples(records,'compute','gx').length,0);
  assert.equal(desk.samples(records,'compute','gz')[0].id,'gz-telecom');
  assert.equal(desk.samples(records,'industry','yn').length,3);
  for(const p of records){
    const refs=desk.planningFor(p,planning,data.asOf);
    assert.ok(refs&&refs.near&&refs.mid&&refs.far);
    assert.equal(refs.area,'供区待核');
  }
});
test('核查原文、披露日和规划依据，过滤未来事项及无证据记录',()=>{
  const p=project('gd-turing');
  assert.equal(desk.projectsAt({projects:[p],asOf:'2026-08-01'}).length,0);
  assert.equal(desk.projectsAt({projects:[p],asOf:'2026-02-31'}).length,0);
  const changed=structuredClone(p);
  changed.events[0].sources[0].published='2027-03-01';
  assert.equal(desk.projectsAt({projects:[changed],asOf:data.asOf}).length,0);
  assert.equal(desk.planningFor({...p,events:[]},planning,data.asOf),null);
  assert.equal(desk.planningFor(p,planning,'2026-12-01'),null);
  assert.equal(desk.safeURL('javascript:alert(1)'),'');
  assert.equal(desk.safeURL('https://user:pass@bad.example'),'');
  assert.equal(desk.safeRoute('#hotspot/projects/gd-turing'),'#hotspot/projects/gd-turing');
  assert.equal(desk.safeRoute('https://example.org'),'');
});
test('未指定项目时使用任务样本，指定后仅能核对同一项目',()=>{
  assert.equal(typeof desk.selection,'function');
  assert.equal(desk.selection(records,'industry').p.id,'yn-honghe');
  for(const task of ['industry','demand','compute','economy']){
    const chosen=desk.selection(records,task,'gz-telecom');
    assert.equal(chosen.p,project('gz-telecom'));
    assert.equal(chosen.warning,'');
  }
  for(const [task,id,region,reason] of [
    ['demand','gd-missing','',/未找到/],
    ['compute','yn-honghe','',/不适用/],
    ['industry','yn-honghe','gx',/研究范围/]
  ]){
    const choice=desk.selection(records,task,id,region);
    assert.ok(!choice.p);
    assert.match(choice.warning,reason);
    assert.deepEqual(choice.subset,desk.samples(records,task,region));
  }
  assert.equal(desk.selection(records,'compute','','gx').subset.length,0);
});
test('审查上限只在项目编号、原文及投产计划一致时引用',()=>{
  for(const p of records.filter(t=>t.legacyId))assert.ok(desk.approved(p,study,data.asOf));
  assert.equal(desk.approved(project('gz-telecom'),study,data.asOf),null);
  const p=project('gd-turing');
  const record=desk.approved(p,study,data.asOf);
  for(const errors of [{id:'wrong'},{url:'https://example.org/other'},{issued:'2027-01-01'},{start:'2030-12'},{pue:.8}]){
    assert.equal(desk.approved(p,{plan:[{...record,...errors}]},data.asOf),null);
  }
});
test('跨省转移可使本省增加、五省区合计持平或下降',()=>{
  const net=outside=>desk.calculate('industry',{increase:120,within:30,outside},2030);
  assert.deepEqual(series(net(90)),[90,0,90]);
  assert.deepEqual(series(net(100)),[90,-10,100]);
  assert.equal(net(''),null);
  assert.throws(()=>net(-1));
});
test('按最大负荷和可运行小时校核年电量申报，不从电量推算系统高峰',()=>{
  const values={annual:5000,hours:5000,peak:10};
  const trial=desk.calculate('demand',values,2027);
  assert.deepEqual(series(trial),[5000,10,5000]);
  assert.match(desk.calculate('demand',{...values,annual:5500},2027).note,/高于理论上限 500/);
  for(const x of [{peak:0},{hours:0},{hours:8761}])assert.throws(()=>desk.calculate('demand',{...values,...x},2027));
});
test('机柜用电按起用月计算，PUE含配套用电，不重复计量',()=>{
  const f={kw:10000,rack:50,load:50,pue:1.2,start:12};
  const v=series(desk.calculate('compute',f,2027));
  near(v[0],186);near(v[1],37.2);near(v[2],223.2);
  assert.match(desk.calculate('compute',f,2027,200).note,/超过上限/);
  assert.equal(series(desk.calculate('compute',{...f,load:0},2030))[2],0);
  assert.equal(desk.calculate('compute',{...f,rack:null},2030),null);
  for(const x of [{start:0},{start:1.2},{pue:.9},{load:101}])assert.throws(()=>desk.calculate('compute',{...f,...x},2027));
});
test('行业同比与单项目拉动分别计算，项目外基数为零时保留待核',()=>{
  const f={prev:100,now:105,prevP:20,nowP:30};
  assert.deepEqual(series(desk.calculate('economy',f,2027)),[5,10,-6.25]);
  assert.equal(series(desk.calculate('economy',{...f,prevP:100},2030))[2],null);
  assert.throws(()=>desk.calculate('economy',{...f,nowP:110},2030));
});
test('地区相关动态优先匹配同一项目，过滤异地、重复、未来及无安全来源的材料',()=>{
  const row={kind:'产业',region:'云南',date:'2026-11-01',route:'#hotspot/daily',title:'产业布局调整'};
  const links=[row,{...row,region:'广东',title:'广东产业转移'},{...row,route:'javascript:alert()',title:'产业迁移'},
    {...row,date:'2030-01-01',title:'产业调整'},row,{...row,route:'#hotspot/projects/yn-honghe',title:'同一项目进展'}];
  const matched=desk.related(links,project('yn-honghe'),'industry',data.asOf);
  assert.deepEqual(matched.map(x=>x.title),['同一项目进展',row.title]);
});
test('研究助手只接收公开问题，本地任务单保留来源、参数及性质',()=>{
  const p=project('yn-honghe'),plan=desk.planningFor(p,planning,data.asOf);
  const values={increase:87654321,within:0,outside:0};
  const txt=desk.report({p,plan,year:2035,task:'industry',asOf:data.asOf},values,
    desk.calculate('industry',values,2035),'本地测试');
  assert.match(txt,/87654321/);assert.match(txt,/https:\/\//);assert.match(txt,/本地测试/);
  const q=desk.publicQuestion('industry',p,plan,2035);
  assert.ok(q.includes(p.name)&&q.includes(plan.far));
  assert.ok(!q.includes('87654321'));
  assert.equal(desk.takeQuestion(),'');
});
