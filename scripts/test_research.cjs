// Offline numerical and evidence checks. Run from the project with node scripts/test_research.cjs.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8').replace(/^\uFEFF/, '');
const json = p => JSON.parse(read(p));
const window = {};
const local = async p => {
  assert.match(p, /^\.\/(data|assets)\//);
  return {ok:true, json:async()=>json(p)};
};
const mount = {innerHTML:'',querySelector:()=>null,querySelectorAll:()=>[]};
const ctx = vm.createContext({window, console, fetch:local});
for(const file of ['step2-tools.js','batch6-forecast.js','batch7-advanced-tools.js','batch8-power-econ-models.js','annual-review.js','hotspot.js']){
  vm.runInContext(read(file),ctx,{filename:file});
}
const near = (x,y) => assert.ok(Number.isFinite(x) && Math.abs(x-y)<0.0001, String(x)+' != '+y);
const bench = json('data/forecast/dual-scale-forecast-benchmarks.json');
const cal = json('data/ingest/provincial-sector-benchmarks.json').regions;
const control = (code,y) => cal.find(r=>r.regionCode===code).years[y].calibration;
const south = ['GD','GX','YN','GZ','HI'];
for(const r of cal){
  for(const row of Object.values(r.years)){
    const c = row.calibration;
    near(c.totalYiKwh,c.fourSectorsYiKwh.reduce((s,x)=>s+x,0));
    near(c.totalYiKwh,row.sectors.reduce((s,x)=>s+x.elecYiKwh,row.residentialElecYiKwh));
    if(c.status==='example')assert.match(c.breakdown,/演示/);
  }
}
near(control('YN',2025).reportedMinusTotal,0.10);
for(const r of bench.regionsMidLong){
  const c = r.id==='CSG'?south:[r.id];
  const total = c.reduce((s,key)=>s+control(key,2025).totalYiKwh,0);
  near(total,r.base2025.totalDemandYiKwh);
  if(r.id==='CSG')near(total,17856.22);
}
const lmdi=window.LabStep2Tools.computeAdditiveLMDI;
for(const r of cal){
  for(const [y0,yt] of [[2020,2024],[2024,2025],[2020,2025]]){
    const a=r.years[y0],b=r.years[yt];
    const x=lmdi(a,b),y=lmdi(a,{...b,sectors:[...b.sectors].reverse()});
    const expected=b.calibration.totalYiKwh-a.calibration.totalYiKwh;
    near(x.sumAct+x.sumStr+x.sumInt+x.dRes,expected);
    near(x.dRes,b.residentialElecYiKwh-a.residentialElecYiKwh);
    for(const k of ['sumStr','sumInt','sumAct','dTotal'])near(x[k],y[k]);
    for(const patch of [{id:b.sectors[1].id},{elecYiKwh:0},{gdpYi:0}])
      assert.throws(()=>lmdi(a,{...b,sectors:[{...b.sectors[0],...patch},...b.sectors.slice(1)]}));
  }
}
const power = window.LabBatch8PowerEcon;
const china = json('assets/public-data/electricity-demand.json').china;
const panel = power.commonPanel(bench.regionsShortTerm,china);
assert.equal(panel.length,10);
const dates = panel[0].backtestSeries.map(r=>r.ym);
assert.equal(dates.length,24);
assert.equal(dates[0],'2022-01');
assert.equal(dates.at(-1),'2023-12');
for(const r of panel)assert.deepEqual(r.backtestSeries.map(t=>t.ym),dates);
assert.equal(power.commonPanel(bench.regionsShortTerm,{...china,provinces:china.provinces.filter(p=>p.code!='44')}).length,0);
const forecast = window.LabBatch6Forecast.computeShortTerm12mAndPeakBalance;
const gd = bench.regionsShortTerm.find(r=>r.id==='gd');
const base = {returnPreset:'normal',manualDeltaT:0,growthPct:6.78,eveningPvPct:2.5,windPeakPct:10,netImportAdjPct:0};
const rows = forecast(gd,{},{},base).fcRows;
assert.equal(rows.length,12);
assert.equal(rows[0].ym,'2026-11');
near(rows[0].forecastYiKwh,746.47*1.0678);
near(rows[1].forecastYiKwh,766.72*1.0678);
const csv = new Map([['2026-01',630],['2026-12',795]]);
// 仅导入 1、12 月时中间缺 11 月，不能以本年推算值补齐。
const incomplete = forecast(gd,{},{},{...base,customMemory:{elecMap:csv}});
assert.ok(incomplete.blocked && incomplete.reason.includes('2026-11'));
assert.equal(incomplete.fcRows.length,0);
csv.set('2026-11',780);
const localRows = forecast(gd,{},{},{...base,customMemory:{elecMap:csv}}).fcRows;
assert.equal(localRows[0].ym,'2027-01');
near(localRows[0].forecastYiKwh,630*1.0678);
near(localRows[1].baseYiKwh,gd.janFebTotals['2026']-630);
assert.ok(forecast(gd,{},{},{...base,customMemory:{elecMap:new Map([['2026-01',1300]])}}).blocked);
csv.set('2026-02',600);
near(forecast(gd,{},{},{...base,customMemory:{elecMap:csv}}).fcRows[1].baseYiKwh,600);
for(const reg of bench.regionsShortTerm.filter(r=>['gd','gx','yn','gz','hn'].includes(r.id))){
 const current=forecast(reg,{},{},base);
 assert.equal(current.fcRows[0].ym,'2026-11');
 near(current.fcRows[2].baseYiKwh+current.fcRows[3].baseYiKwh,reg.janFebTotals['2026']);
 assert.equal(current.fcRows.filter(x=>x.baseTag.includes('估算')).length,2);
}
// 起点取本省最新实绩，新增一个月即可滚动。不可从其他省份借用截至月份。
const next = forecast(gd,{},{},{...base,customMemory:{elecMap:new Map([['2026-11',780]])}});
assert.equal(next.fcRows[0].ym,'2026-12');
near(next.fcRows[11].forecastYiKwh,780*1.0678);
const yn=bench.regionsShortTerm.find(r=>r.id==='yn');
const updated=forecast(yn,{},{},base);
assert.ok(!updated.historical);
assert.equal(updated.fcRows[0].ym,'2026-11');
assert.equal(updated.fcRows.at(-1).ym,'2027-10');
near(updated.fcRows[0].baseYiKwh,253.36);
// 保留历史情景的保护性用例。用完整的2023年旧表模拟最新月份仍停在当年的情况。
const frozen={...yn,recentHistory36m:dates.map((ym,i)=>[ym,china.provinces.find(p=>p.code==='53').monthly2006_2023.at(i-24)])};
const replay=forecast(frozen,{},{},{...base,referenceYm:'2026-10'});
assert.ok(replay.historical);
assert.equal(replay.fcRows[0].ym,'2024-01');
assert.equal(replay.effectiveBalanceGapWanKw,undefined);
const noHistory=forecast({...gd,recentHistory36m:[]},{},{},base);
assert.ok(noHistory.blocked);
const emptyMonth=forecast({...gd,recentHistory36m:gd.recentHistory36m.filter(([ym])=>ym!=='2026-06')},{},{},base);
assert.ok(emptyMonth.blocked && emptyMonth.reason.includes('2026-06'));
const cap = window.LabBatch6Forecast.capMonthlyEnergy;
const constrained=cap('2027-07',7450,617.30);
near(constrained.full,554.28);
near(constrained.pending,63.02);
near(constrained.usedHours,744);
near(cap('2027-02',7450,617.30).limit,500.64);
near(cap('2028-02',7450,617.30).limit,518.52);
near(cap('2027-07',7450,617.30,90).limit,498.852);
near(cap('2027-07',7450,617.30,90,500).limit,372.50);
near(cap('2027-07',0,20).pending,20);
assert.throws(()=>cap('2027-13',7450,610));
assert.throws(()=>cap('2027-03',7450,610,101));
for(const r of bench.regionsShortTerm){
  const out = forecast(r,{},{},base);
  assert.equal(out.fcRows.length,12);
  if(out.historical)continue;
  for(const m of out.fcRows){
    const e=m.energy;
    assert.ok(e.coal.supplied<=e.coal.limit && e.coal.limit<=e.coal.full+1e-9);
    near(e.other+e.coal.supplied+e.gas.supplied+e.coal.pending-e.excess,m.forecastYiKwh);
  }
}
const darker=forecast(gd,{},{},{...base,eveningPvPct:0});
assert.deepEqual(rows.map(r=>r.energy),darker.fcRows.map(r=>r.energy));
const cmp=window.LabBatch7Tools.compareModels;
const weights=[35,35,30];
const result=cmp([100,120,100],weights);
near(result.ens,107);
near(result.spreadPct,18.6915888);
assert.equal(result.close,false);
assert.equal(cmp([100,100,100],weights).close,true);
assert.equal(cmp([98,100,102],[1,1,1]).close,false);
for(const x of [null,undefined,NaN,Infinity,0,-10]){
 const test=cmp([100,x,100],weights);
 assert.equal(test.ens,null);
 assert.equal(test.close,null);
 assert.match(test.text,/来源缺失/);
}
assert.equal(cmp([100,120,100],[0,0,0]).ens,null);
const monthly = power.monthSample(bench.regionsShortTerm,'2026-10');
assert.equal(monthly.map(x=>x.name).sort().join(','),'广东,广西,云南,贵州,海南'.split(',').sort().join(','));
near(monthly.find(x=>x.name==='广东').rate, (928.72-869.50)*100/869.50);
const peers = power.peerCoverage(bench.regionsShortTerm,'gd');
assert.equal(peers.length,9);
for(const p of peers)assert.equal(p.dates.length,['hn','gx','yn','gz'].includes(p.id)?24:0);
const hn=bench.regionsShortTerm.find(r=>r.id==='hn');
const reversed={...hn,backtestSeries:[...hn.backtestSeries].reverse()};
assert.equal(power.peerCoverage([gd,reversed],'gd')[0].dates.length,24);
const dup={...hn,backtestSeries:[...hn.backtestSeries,hn.backtestSeries.at(-1)]};
assert.equal(power.monthSample([gd,dup],'2026-10').length,1);
const review=json('data/econ/annual-review.json').rows;
assert.equal(review.length,20);
const yn25=review.find(r=>r.code==='YN' && r.year===2025);
near(yn25.growthGap,0.8);
near(yn25.tolerance,0.025);
near(yn25.difference,0.10);
for(const r of review){
  assert.equal(r.total,r.model);
  if(r.year===2025)assert.equal(r.forecast,r.model);
  if(r.reportedParts.length)near(r.reportedParts.reduce((s,v)=>s+Number(v),0)-r.reported,r.difference);
}
const g = window.LabHotspot.gasScenario;
const fuel = {gasLoss:100,gasUse:.19,hours:4,replaceMW:0};
near(g(fuel).energy,526.315789);
near(g(fuel).power,131.578947);
near(g({...fuel,replaceMW:50}).residual,81.578947);
near(g({...fuel,replaceMW:180}).residual,0);
near(g({...fuel,gasLoss:0}).residual,0);
const index = json('assets/public-data/rag-corpus.json').chunks;
for (const r of bench.regionsShortTerm){
  const body=index.find(c=>c.i==='forecast:short:'+r.id).b;
  assert.ok(body.includes(r.latestObservedYm)&&body.includes(r.backtestFullSeries.length+'个月历史回放'));
}
for(const r of review){
  const clip=index.find(c=>c.i==='annual:'+r.code+':'+r.year);
  assert.ok(clip && clip.b.includes(r.reported+'亿千瓦时') && clip.r.endsWith('/'+r.code+'/'+r.year));
}
const hs = index.find(c=>c.i==='hotspot:hormuz-2026');
assert.ok(hs && !hs.b.includes('None') && hs.b.includes('气电'));
assert.ok(!index.some(c=>c.b.includes('1839.7 TWh')));
assert.ok(!read('ai-guide.js').includes('getElementById("main-content")'));
async function run(){
  for(const [render,phrase] of [[power.peGapElasticity,'高于经济增速0.8个百分点'],[power.historicProsperity,'省份增速中位数'],[power.historicDid,'默认无人工冲击'],[power.rollingMidas,'后 5 季滚动']]){
    await render(mount);
    assert.ok(mount.innerHTML.includes(phrase),phrase);
    assert.ok(!/NaN|undefined|Infinity/.test(mount.innerHTML),phrase);
  }
  console.log('OK: 20 annual records, 30 LMDI cases, K03-K08 (monthly coverage, donors, ensemble, rolling forecast, fuel and calendar limits), gas, model views');
}
run().catch(err=>{console.error(err);process.exitCode=1});
