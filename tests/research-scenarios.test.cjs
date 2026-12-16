/* 用冻结的公开资料和内存测试行核对各页面的数据衔接。 */
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const R=require('../monthly-register'),F=require('../rolling-forecast'),S=require('../research-scenarios');
const read=file=>readFileSync(path.join(__dirname,'..',file),'utf8').replace(/^\uFEFF/,'');
const json=k=>JSON.parse(read('data/forecast/'+k+'.json'));
const src=Object.fromEntries(['monthly','national','climate','industry','cities','project','sector']
  .map(k=>[k,json(k+'-study')]));
const r=R.load(src,[]),bench=json('dual-scale-forecast-benchmarks');
const env={window:{}};
vm.runInNewContext(read('batch6-forecast.js'),env);
const api=env.window.LabBatch6Forecast;
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' != '+b);
const option=(fields={})=>({...S.initial(),...fields});
const mixed=()=>option({shift:1,summer:30,includeProjects:true,delay:2,anchor:true,gasFuelHours:210,hydroPreset:'T10yr'});

test('原始方案还原分省、全国和中长期固定预设，各调整项独立',()=>{
  const a=S.calculate(r,option()),b=S.calculate(r,option(),'cn');
  close(a.future,20044.85970252768);
  close(b.future,111548.07685285843);
  close(a.future,F.totals(r).future);
  close(a.future,F.sum(R.provinces,id=>S.calculate(r,option(),id).future));
  close(S.calculate(r,option({cnShift:2})).future,a.future);
  close(S.calculate(r,option({shift:2,includeProjects:true}),'cn').future,b.future);
  close(S.calculate(r,option({shift:1})).future,20265.26884958497);
  const q=S.regional(r,option(),bench,api).comparison;
  close(q[0].gap,58.44347284737523);
  close(q[1].gap,105.4737076738893);
  for(const z of q)close(z.gap,z.components.reduce((a,b)=>a+b,0));
});

test('复制、对照、改名、删除、重置与参数文件相互隔离',()=>{
  const book=S.createBook(),o=book.options;
  o.regional.GD={evManaged:false};
  book.add('偏枯');
  o.regional.GD.evManaged=true;
  o.summer=23;book.rename('偏热');
  const file=book.config('2026-10'),record=JSON.parse(file);
  assert.deepEqual(Object.keys(record).sort(),['format','settings','title','version']);
  assert.deepEqual(Object.keys(record.settings).sort(),Object.keys(S.initial()).sort());
  assert.throws(()=>book.rename('方案一'));
  assert.throws(()=>book.add('=3+5'));
  assert.throws(()=>book.add('原始基准'));
  book.select(1);
  assert.equal(book.options,o);
  assert.equal(o.summer,0);assert.equal(o.regional.GD.evManaged,false);
  book.list()[0].settings.regional.GD.evManaged=true;
  assert.equal(o.regional.GD.evManaged,false);
  book.import('\uFEFF'+file);
  assert.match(book.title,/导入1/);
  assert.deepEqual(o,record.settings);
  book.reset();assert.deepEqual(o,S.initial());
  book.remove();book.select(2);assert.equal(o.summer,23);
  book.remove();assert.throws(()=>book.remove());
});

test('非法参数、超出地区量级的数值和缺失版本不会替换当前方案',()=>{
  const book=S.createBook(),old=book.config('2026-10');
  const readConfig=x=>book.import(JSON.stringify(x),v=>S.summary(r,v,bench,api));
  for(const changes of [{extra:5},{path:'constructor'},{shift:11},{summer:null},{delay:1.5},
    {includeProjects:1},{hydroPreset:'50yr'},{method:'x'},{supply:'sum'},{janShare:0},
    {regional:{XX:{}}},{regional:{HI:{ev2030:100000}}},{regional:{CN:{unknown:2}}},
    {regional:JSON.parse('{"__proto__":{}}')}]){
    assert.throws(()=>readConfig({...JSON.parse(old),settings:option(changes)}));
  }
  assert.throws(()=>readConfig({...JSON.parse(old),version:null}));
  assert.equal(book.config('2026-10'),old);
  assert.equal(book.list().length,1);
});

test('同一预测只叠加一次气温和项目，投产进度影响项目电量',()=>{
  const o=mixed(),p=S.calculate(r,o),standard=S.calculate(r,{...o,summer:0});
  close(p.future,20514.53526053075);
  close(p.future,p.original+p.ambient+p.project);
  close(p.standard,standard.future);
  close(p.project,0.29092481657565694);
  close(p.ambient,248.9754861292);
  assert.equal(p.plans[0].start,'2027-04');
  const preview=S.calculate(r,{...o,includeProjects:false},'sum',undefined,{preview:true});
  close(preview.future,p.original+p.ambient);close(preview.project,0);
  assert.ok(S.calculate(r,{...o,delay:0}).project>p.project);
  close(S.calculate(r,{...o,util:0}).project,0);
  for(const row of p.rows){
    close(row.value,row.original+row.ambient+row.project);
    close(row.project,row.full-row.embedded);
    if(!/-0[6-9]$/.test(row.ym))close(row.ambient,0);
  }
  for(const z of p.list.filter(a=>a.id!=='gd'))close(F.sum(z.rows,x=>x.project),0);
  const cold=S.calculate(r,option({winter:30}));
  for(const v of cold.rows)if(!/-(12|02)$/.test(v.ym))close(v.ambient,0);
});

test('迎峰校核逐月取数，前两月合计、项目实际投产月和电量平衡一致',()=>{
  const o={...mixed(),janShare:60,delay:0};
  const fc=S.calculate(r,o,'gd'),s=S.supply(r,o),q=S.energyBalance(r,o,bench,api);
  assert.equal(s.months.length,12);
  const jan=s.months[2],feb=s.months[3],pair=fc.rows.find(x=>x.ym==='2027-02');
  close(jan.forecastYiKwh,(pair.value-pair.full)*0.6);
  close(jan.forecastYiKwh+feb.forecastYiKwh,pair.value);
  assert.ok(feb.projectDelta>0);close(jan.projectDelta,0);
  for(const [i,m] of s.months.entries()){
    const z=q.fcRows[i],e=z.energy;
    assert.equal(m.ym,R.shift(s.asOf,i+1));
    assert.equal(z.ym,m.ym);
    close(z.forecastYiKwh,m.forecastYiKwh);
    close(z.trendYiKwh+z.weatherDeltaYiKwh+z.projectDelta,z.forecastYiKwh);
    close(e.other+e.gas.supplied+e.coal.supplied+e.coal.pending,z.forecastYiKwh+e.excess);
  }
  close(q.effectiveBalanceGapWanKw,q.totalEffectiveSupplyWanKw-q.projPeakLoadWanKw-q.reserveReqWanKw);
  const limited=S.energyBalance(r,{...o,coalFuelHours:0},bench,api);
  assert.ok(limited.worst.energy.coal.pending>q.worst.energy.coal.pending);
  close(limited.projPeakLoadWanKw,q.projPeakLoadWanKw);
  close(limited.fcRows[8].forecastYiKwh,q.fcRows[8].forecastYiKwh);
});

test('不同地区或错月的序列拒绝接入，联动后不重复加极值气温',()=>{
  const o=mixed(),reg=bench.regionsShortTerm.find(x=>x.id==='gd'),e=bench.extremeFits14Stations;
  const run=v=>api.computeShortTerm12mAndPeakBalance(reg,e[reg.station],e[reg.peakBalance.primaryBasin],v);
  const g=S.supplyState(r,o);
  assert.ok(run(S.supplyState(r,o,'gx')).blocked);
  const base=run(g),hot=run({...g,returnPreset:'T20yr',manualDeltaT:3,useCiUpper:true});
  close(base.fcRows[8].forecastYiKwh,hot.fcRows[8].forecastYiKwh);
  close(base.effectiveBalanceGapWanKw,hot.effectiveBalanceGapWanKw);
  g.linked.months[0].ym='1998-01';
  assert.ok(run(g).blocked);
  for(const id of R.ids)assert.equal(S.energyBalance(r,o,bench,api,id).fcRows.length,12);
});

test('衔接年总量先扣除已计入的四类负荷，临时冷热不延伸；手动参数可复现',()=>{
  const o=mixed(),original=S.regional(r,o,bench,api);
  const regular=S.regional(r,{...o,summer:0,winter:0},bench,api);
  for(const [id,key] of Object.entries(S.midIds)){
    const tr=original.models[id],fc=S.calculate(r,o,key);
    close(tr.years[2].totalDemandYiKwh,fc.standard);
    close(tr.years[2].tradStrippedYiKwh+tr.years[2].emergingTotalYiKwh,fc.standard);
    close(tr.y35.totalDemandYiKwh,regular.models[id].y35.totalDemandYiKwh);
  }
  close(original.models.CSG.years[2].totalDemandYiKwh,20265.559774401547);
  const reg=bench.regionsMidLong.find(v=>v.id==='GD'),spec=reg.scenarios.baseline;
  const s=S.mediumState(r,o,reg,api);
  for(const k of ['aidc2030','ev2030','elecSub2030','greenH2_2035']){
    const [lo,hi]=api.mediumLimits(reg,spec)[k];
    api.changeMediumInput(s,spec,k,Math.round((lo+hi)/2));
  }
  s.evManaged=false;s.tradCagr26_30=5.9;s.greenH2Enabled=true;
  S.changeMedium(o,reg,s,api);
  assert.deepEqual(S.mediumState(r,JSON.parse(JSON.stringify(o)),reg,api),s);
  const changed=S.regional(r,o,bench,api);
  close(changed.models.GD.years[2].totalDemandYiKwh,original.models.GD.years[2].totalDemandYiKwh);
  close(changed.comparison[0].area,original.comparison[0].area);
  assert.notEqual(changed.comparison[1].five,original.comparison[1].five);
  for(const q of changed.comparison)close(q.gap,q.components.reduce((a,b)=>a+b,0));
  S.changeMedium(o,reg,S.mediumState(r,option(),reg,api),api);
  assert.deepEqual(o.regional,{});
});

test('补录时尊重共同期资料，跨年后按新基准重算并保留既往投产时间',()=>{
  const rows=[];
  const advance=(id,ym)=>{
    const a=r.areas[id].map.get(R.prev(ym));
    rows.push(['用电',R.names[id],ym,R.pair(ym)||id==='cn'&&ym.endsWith('12')?'':a.actual,
      a.ytd,'','','','','','',R.shift(ym,1)+'-15','合成测试样本']);
  };
  const load=()=>R.load(src,R.decode(R.encode([R.columns,...rows]),src));
  advance('gd','2026-11');
  const partial=load(),o=mixed();
  assert.equal(S.supply(partial,o,'gd').asOf,'2026-11');
  assert.equal(S.calculate(partial,o).asOf,'2026-10');
  const reg=bench.regionsMidLong.find(v=>v.id==='GD');
  assert.equal(S.mediumState(partial,o,reg,api).bridge.asOf,'2026-10');
  for(const id of R.ids){
    if(id!=='gd')advance(id,'2026-11');
    advance(id,'2026-12');advance(id,'2027-02');
  }
  const full=load(),fc=S.calculate(full,o);
  assert.equal(fc.asOf,'2027-02');
  assert.equal(fc.plans[0].start,'2027-02');
  assert.equal(S.supply(full,o).months[0].ym,'2027-03');
  close(S.regional(full,o,bench,api).models.CSG.years[3].totalDemandYiKwh,fc.standard);
  const without=S.calculate(full,{...o,summer:0,winter:0});
  close(without.future,fc.standard);
  const project=fc.list.find(x=>x.id==='gd').rows.find(z=>z.ym==='2027-07');
  close(project.value,(project.original-project.embedded/(1+F.coeff(full,'gd').c*o.summer))*(1+F.coeff(full,'gd').c*o.summer)+project.full);
  for(const z of fc.rows)close(z.project,z.full-z.embedded);
});
