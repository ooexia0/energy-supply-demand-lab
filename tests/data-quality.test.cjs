/* 全部使用归档或合成输入，日期固定，测试不依赖网络。 */
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),I=require('../indicator-register'),Q=require('../data-quality');
const S=require('../research-scenarios'),P=require('../study-package');
const read=k=>fs.readFileSync(path.resolve(__dirname,'..',k),'utf8').replace(/^\uFEFF/,'');
const json=k=>JSON.parse(read(k+'.json'));
const source=Object.fromEntries(['monthly','national','cities','industry','climate','sector','project'].map(k=>[k,json('data/forecast/'+k+'-study')]));
const assets={energy:json('data/energy'),provinces:json('data/provinces'),weather:json('data/weather/latest'),
  catalog:json('data/lab-series/catalog'),generation:json('assets/public-data/generation'),atlas:json('assets/public-data/provincial-supply-demand-atlas'),
  sites:json('data/sources/primary-sources-directory'),annual:json('data/econ/annual-review'),econ:json('data/econ/power-economy-monitor')};
const win={window:{}};vm.runInNewContext(read('batch6-forecast.js'),win);
const env={source,publicRows:[],bench:json('data/forecast/dual-scale-forecast-benchmarks'),api:win.window.LabBatch6Forecast};
const at='2026-12-15',first='2026-12-11',last='2026-12-12',base=R.load(source,[]);
function material(local=[],observations=[],edition='latest',assetsUsed=assets){
  const r=I.versions(R.load(source,local,edition),observations);
  return Q.analyse(r,{source,publicRows:[],local,observations},assetsUsed,at);
}
const ref=(v,day=first)=>['spot','现货日前市场月均电价','广东','2026-11',String(v),'元/兆瓦时',day,'合成对照，非实绩'];
const edit=x=>I.decode(R.encode([I.columns,...x]),[],at);
const use=(v,day=first,id='gd')=>['用电',R.names[id],'2026-11',v,+(base.areas[id].map.get('2026-10').ytd+v).toFixed(6),
  '','','','','','',day,'测试补录'];
const decode=xs=>R.decode(R.encode([R.columns,...xs]),source);
test('八个方向都有入口，缺少市场观测时保留空值，历史索引不充当实绩',()=>{
  const m=material();
  assert.equal(Q.groups.length,8);
  for(const k of Q.groups)assert.ok(m.rows.some(r=>r.group===k),k);
  assert.ok(m.rows.every(x=>x.source&&x.routes.length));
  assert.ok(m.rows.some(x=>x.code==='spot'&&x.value===null&&x.mode==='待接入'));
  assert.equal(m.rows.filter(x=>x.mode==='索引').length,assets.catalog.seriesCount);
  assert.ok(m.rows.filter(x=>x.mode==='索引').every(x=>x.value===null));
  assert.ok(m.rows.some(x=>x.name==='全社会用电量（单月）'&&x.region==='全国'&&x.published==='2026-11-23'));
});
test('按原始来源状态跟进失败记录，保留上次观测和实际统计期',()=>{
  // 采集源与指标并非一一同名。固定异常源和各自的尝试日，避免日更改变用例含义。
  const inputs={...assets};
  const attempts=new Map([['brent','2026-12-13'],['henry','2026-12-14'],['gz-coal',at]]);
  const ids=new Map([['intl-brent','brent'],['intl-henry','henry'],['gz-coal','gz-coal']]);
  for(const key of ['energy','provinces']){
    const block=assets[key];
    const sources=block.sync.sources.map(s=>({...s,
      status:attempts.has(s.id)?'error':s.id==='gd-dapeng-gas-purchase'?'archive':'ok',
      lastAttempt:attempts.get(s.id)||at,lastSuccess:attempts.has(s.id)?first:at}));
    const series=block.series.map(s=>ids.has(s.id)?{...s,points:s.points.filter(p=>p.period<=first)}:s);
    inputs[key]={...block,series,sync:{...block.sync,sources}};
  }
  const m=material([],[],'latest',inputs);
  const fails=m.status.filter(x=>x.status==='error').map(x=>x.id);
  const bad=Q.filtered(m.rows,{state:'采集异常'});
  assert.deepEqual(fails.sort(),[...attempts.keys()].sort());
  assert.deepEqual(bad.map(x=>x.code).sort(),[...ids.keys()].sort());
  for(const x of bad){
    const sid=ids.get(x.code);
    const series=[...inputs.energy.series,...inputs.provinces.series].find(s=>s.id===x.code);
    const latest=series.points.at(-1);
    assert.equal(x.checked,attempts.get(sid));
    assert.ok(x.checked>latest.period);
    assert.equal(x.region,series.region);
    assert.equal(x.period,latest.period);
    assert.equal(x.value,latest.value);
    assert.ok(Number.isFinite(x.value));
    assert.ok(m.tasks.some(t=>t.code===x.code));
  }
  assert.ok(bad.some(x=>x.code==='gz-coal'&&x.region==='贵州'));
  assert.ok(m.rows.some(x=>x.code==='gd-dapeng-gas-purchase'&&x.state==='按期归档'));
  assert.ok(!m.tasks.some(x=>x.code==='gd-dapeng-gas-purchase'));
});
test('历史序列校验正常时展示真实末值，单位或时间不符时留空并登记',()=>{
  const a=assets.catalog.series[0],subset={...assets,catalog:{series:[a]}};
  const query=last=>material([],[],'latest',{...subset,points:{[a.code]:last}}).rows.find(z=>z.code===a.code);
  assert.equal(query({period:a.end,value:0,issues:[]}).value,0);
  assert.equal(query({period:'1900',value:12,issues:[]}).value,null);
  assert.match(query({period:a.end,value:null,issues:['单位不一致']}).reason,/单位不一致/);
});
test('未结束气象月、单月和累计、合并前两月分别处理',()=>{
  const m=material();
  assert.equal(m.closed,'2026-11');
  assert.equal(I.closed('2027-01-02'),'2026-12');
  assert.equal(I.closed('2027-02-10'),'2027-01');
  const wx=m.rows.filter(x=>x.name.includes('降水距平'));
  assert.ok(wx.length&&wx.every(x=>x.period<='2026-11'));
  assert.ok(m.rows.some(x=>x.name==='全社会用电量（累计）'&&x.region==='全国'&&x.value===89442));
  assert.ok(!m.rows.some(x=>x.region==='全国'&&x.name==='规上工业增加值同比'&&x.mode==='滚动'));
});
test('模板、带逗号的来源、负电价、真实零值、年度指标可往返',()=>{
  const template=I.template('gd',at),values=R.parseCSV(R.encode([R.columns])+template.slice(1));
  assert.equal(values.length,I.definitions.length+1);
  assert.ok(values.some(q=>q[0]==='co2'&&q[3]==='2025'));
  assert.ok(values.some(q=>q[0]==='spot'&&q[3]==='2026-11'));
  const firstRow=ref('-3.4');firstRow[7]='演练,含"双引号"';
  const rows=edit([firstRow,ref(0,last)]);
  assert.equal(rows[0].origin,firstRow[7]);assert.equal(rows[0].value,-3.4);
  assert.equal(I.selected(rows)[0].value,0);assert.equal(I.selected(rows,'base').length,0);
});
test('错误单位、重复、公式、错误统计期、越界百分数及虚假日期拒绝整批导入',()=>{
  for(const [col,v] of [[0,'fake'],[1,'错误'],[2,'未知地区'],[3,'2026-13'],[4,'NaN'],[5,'吨'],[6,'2026-11-30'],[6,'2026-12-31'],[7,'=2+2']]){
    const bad=ref(7,last);bad[col]=v;
    assert.throws(()=>edit([ref(1),bad]));
  }
  assert.throws(()=>edit([ref(0),ref(1)]),/重复/);
  assert.throws(()=>edit([['nonfossil','非化石能源消费占比','全国','2025','105','%',last,'测试']]));
  assert.throws(()=>I.parse([ref(1,first)],edit([ref(2,last)])),/晚于/);
  assert.throws(()=>I.decode(I.template('gd',at),[],at),/请填入/);
});
test('同月修订可回看，分省滚动与五省区共同期相互独立',()=>{
  const events=decode([use(800),use(801,last)]),r=R.load(source,events),old=R.load(source,events,first);
  const view=material(events);
  assert.equal(view.log[0].prior.actual,800);
  assert.ok(view.log[0].active&&!view.log[1].active);
  assert.equal(r.common,'2026-10');assert.equal(r.areas.gd.asOf,'2026-11');
  const actions=Q.affected(old,r,{...S.initial(),anchor:true}).map(x=>x.route);
  assert.ok(actions.includes('load/monthly')&&actions.includes('tools/security'));
  assert.ok(!actions.includes('tools/midlong-forecast/CSG'));
  const impact=Q.impact(old,r,S.initial(),env.bench,env.api);
  assert.equal(impact.find(x=>x.label==='五省区合计 2027 年用电量').delta,0);
  assert.ok(Math.abs(impact.find(x=>x.label==='广东 2027 年用电量').delta-3.071361527147019)<1e-6);
  assert.ok(impact.filter(x=>x.label.includes('待替代电量')).length===12);
  assert.ok(view.tasks.some(x=>x.region==='广东'&&x.reason.includes('工业资料缺')));
});
test('补齐五省区以后更新共同期，跨窗口月份不拿零值补差',()=>{
  const events=decode(R.provinces.map((id,i)=>use(300+i,first,id))),r=R.load(source,events);
  assert.equal(r.common,'2026-11');
  const o={...S.initial(),anchor:true};
  const delta=Q.impact(base,r,o,env.bench,env.api);
  assert.ok(delta.some(x=>x.label.includes('2027-11 待替代')&&x.a===null&&x.delta===null));
  assert.ok(delta.some(x=>x.label.includes('2030 年区域电量')&&x.delta!==0));
  assert.ok(Q.affected(base,r,o).some(x=>x.route==='tools/midlong-forecast/CSG'));
});
test('参考补录随资料版本变化，保留来源和历史，不改变滚动预测',()=>{
  const obs=edit([ref(0),ref(7.25,last)]);
  for(const [v,n] of [[first,0],['latest',7.25]]){
    const m=material([],obs,v);
    const row=Q.filtered(m.rows,{state:'本地',query:'日前 广东'});
    assert.equal(row.length,1);assert.equal(row[0].value,n);
    assert.match(Q.exportRows(row,v),/合成对照/);
    assert.equal(m.log.filter(q=>q.active).length,1);
  }
  assert.deepEqual(Q.affected(base,base,S.initial()),[]);
  assert.ok(Q.impact(base,base,S.initial(),env.bench,env.api).every(x=>x.delta===0));
  assert.ok(Q.csv([['=3+4',-3]]).includes('"\u0027=3+4","-3"'));
});
test('保存和还原含参考指标的研究包，核对实际值与历史批次摘要',async()=>{
  const book=S.createBook();
  const session={study:{name:'研究演练',version:'1',purpose:'',notes:''},edition:first,local:[],
    observations:[ref(1),ref(2,last)],book:{active:1,items:book.list()},reference:0};
  const body=await P.read(await P.save(session,env));
  assert.ok((await P.verify(body,env)).ok);
  const later=await P.verify(body,env,{...session,edition:'latest'});
  assert.ok(later.failed.some(q=>q.group==='参考指标'&&q.a===1&&q.b===2));
  const changed=await P.verify(body,env,{...session,observations:[ref(1),ref(9,last)]});
  assert.ok(changed.failed.some(q=>q.label==='参考指标全部批次'));
  assert.ok(!changed.failed.some(q=>q.group.includes('结果')));
  await assert.rejects(P.save({...session,observations:[ref(1),ref(1)]},env));
});

test('中心四个视图可在无网络环境渲染，个别归档不可用时保留其他来源',async()=>{
  const book=S.createBook(),r=R.load(source,[]);
  const lookup={'catalog.json':assets.catalog,'primary-sources-directory.json':assets.sites,
    'power-economy-monitor.json':assets.econ,'annual-review.json':assets.annual,
    'generation.json':assets.generation,'provincial-supply-demand-atlas.json':assets.atlas};
  const listeners={},parts={},host={isConnected:true,replaceChildren(){}};
  const wrap={isConnected:true,addEventListener:(name,f)=>listeners[name]=f,
    querySelector:s=>parts[s]??={classList:{toggle(){}}}};
  const scope={IndicatorRegister:I,MonthlyRegister:R,DataQuality:Q,LabIntelData:assets,
    LabRolling:{book,initialise:async()=>{},current:()=>r,preview:()=>null,nameOf:()=>'原始归档',
      packageContext:()=>({...env,local:[],observations:[]})},LabScenarioUI:{refresh(){}},
    document:{createElement:()=>wrap},fetch:async path=>{
      assert.match(path,/^\.\/(assets|data)\//);
      const value=lookup[path.split('/').at(-1)];return {ok:!!value,json:async()=>value};
    }};
  vm.runInNewContext(read('data-updates.js'),scope);
  await scope.LabUpdates.mount(host);
  assert.match(wrap.innerHTML,/用电资料进度/);
  assert.match(wrap.innerHTML,/未能读取/);
  for(const [k,text] of [['catalog','指标台账'],['import','选择参考 CSV'],['history','建议复核的分析'],['overview','量价来源复核']]){
    await listeners.click({target:{closest:()=>({dataset:{du:k}})}});
    assert.ok(wrap.innerHTML.includes(text));
    assert.doesNotMatch(wrap.innerHTML,/\bundefined\b|NaN/);
  }
});
