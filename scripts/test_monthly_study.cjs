/* Offline numerical checks. Validate totals independently of the screen. */
const fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const C=require('../monthly-core.js');
const d=C.validate(require('../data/forecast/monthly-study.json'));
const demand=require('../assets/public-data/electricity-demand.json').china;
const bench=require('../data/forecast/dual-scale-forecast-benchmarks.json').regionsShortTerm;
const raw=fs.readFileSync(path.resolve(__dirname,'../data/forecast/south-five-monthly.csv'),'utf8').trim().split(/\r?\n/);
const fields=raw[0].split(',');
const src=raw.slice(1).map(s=>Object.fromEntries(s.split(',').map((q,i)=>[fields[i],q])));
function near(a,b,tol=1e-6){assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' != '+b)}
assert.equal(src.length,31);
const all=d.regions;
const agg=C.progress(all);
near(agg.ytd,15956.154047); near(agg.last,14926.712173); near(agg.rate,6.8966418195);
near(agg.now,1673.1398);
let flags=0;
for (const r of all) {
  const reg=bench.find(x=>x.id===r.id), prov=demand.provinces.find(p=>p.name===r.name);
  assert.equal(reg.latestObservedYm,'2026-10');
  assert.equal(reg.backtestFullSeries.length,38);
  assert.equal(reg.backtestFullSeries[0].ym,'2023-03');
  assert.equal(prov.monthly2024_2026.filter(Number.isFinite).length,28);
  assert.equal(reg.recentHistory36m.filter(([k])=>k.endsWith('-01')||k.endsWith('-02')).length,0);
  for(const [i,a] of r.history.entries()){
    const q=src[i],val=q[r.id],axis=demand.monthlyPeriods2024_2026.indexOf(a.ym);
    assert.equal(a.ym,q.period);
    near(a.ytd,Number(q[r.id+'_ytd'])/10000);
    if(val===''){
      assert.equal(a.monthly,null);
      assert.equal(prov.monthly2024_2026[axis],null);
      near(a.ytd,reg.janFebTotals[a.ym.slice(0,4)]);
      continue;
    }
    near(a.monthly,Number(val)/10000);
    near(prov.monthly2024_2026[axis],a.monthly,.00501);
    near(a.gap,a.ytd-r.history[i-1].ytd-a.monthly);
    if(Math.abs(a.gap)>=.1)flags++;
  }
  for(const t of r.tests) {
    const months=reg.backtestFullSeries.filter(x=>x.ym<t.ym).slice(-6);
    assert.deepEqual(t.trendMonths,months.map(x=>x.ym));
    const trend=t.base*months.reduce((s,x)=>s+x.actual,0)/months.reduce((s,x)=>s+x.base,0);
    near(t.predTrend,trend);
    near(t.predNormal,trend*t.normal.factor);
    assert.equal(Number(t.ym.slice(0,4))-Number(t.normal.first.slice(0,4)),10);
    assert.equal(t.normal.last.slice(-2),t.ym.slice(-2));
    const earlier=r.history.find(a=>a.ym===(Number(t.ym.slice(0,4))-1)+t.ym.slice(4));
    if(earlier) near(earlier.monthly,t.base,.00501);
  }
}
assert.equal(flags,29);
near(all[1].history.find(r=>r.ym==='2025-06').gap,21.316004);
near(all[1].history.find(r=>r.ym==='2026-03').monthly,230.05,.005);
near(all[1].history.find(r=>r.ym==='2026-03').ytd,671.76,.005);
near(all[2].history.at(-1).ytd,2539.64,.005);
near(all[3].history.find(r=>r.ym==='2026-06').monthly,166.11,.005);
near(all[3].history.find(r=>r.ym==='2026-06').ytd,1047.8,.05);
near(all[4].history.find(r=>r.ym==='2026-06').ytd,293.54,.005);
near(C.progress([all[0]]).rate,7.6,.05);
for(const [yr,n] of [['2024',10],['2025',10],['2026',8],['all',28]]){
  const t=C.compare(all,yr);assert.equal(t.rows.length,n);
  for(const k of Object.keys(C.methods)) {
    let e=0,a=0;
    for(const q of t.rows) {
      const obs=all.map(r=>r.tests.find(x=>x.ym===q.ym));
      const actual=obs.reduce((s,x)=>s+x.actual,0),pred=obs.reduce((s,x)=>s+x[k],0);
      e+=Math.abs(actual-pred);a+=actual;
    }
    near(t.stats[k].wape,e*100/a);
  }
}
const test=C.compare(all);
near(test.stats.base.wape,6.034622);
near(test.stats.predNormal.wape,1.904,.001);
assert.ok(C.compare(all,'2026').stats.predTrend.wape<C.compare(all,'2026').stats.predNormal.wape);
const damaged=structuredClone(d);damaged.regions[1].history[0].monthly=300;
assert.throws(()=>C.validate(damaged));
const leak=structuredClone(d);leak.regions[2].tests[1].trendMonths[5]='2024-04';
assert.throws(()=>C.validate(leak));
assert.throws(()=>C.project(all,'predWeatherCal'));
assert.throws(()=>C.project(all,'predTrend',11));
for (const m of ['base','predTrend','predNormal']){
  const p=C.project(all,m);
  assert.equal(p.rows.length,13);assert.equal(p.rows[2].ym,'2027-02');
  near(p.current,agg.ytd+p.rows[0].value+p.rows[1].value);
  near(p.next,p.rows.slice(2).reduce((a,r)=>a+r.value,0));
  for(const r of p.series){
    near(r.monthly[2].base,all.find(x=>x.id===r.id).history.find(q=>q.ym==='2026-02').ytd);
    for(let i=0;i<2;i++)near(r.monthly[11+i].base,r.monthly[i].value);
    for(const q of r.monthly)near(q.trend+q.weather,q.value);
  }
  assert.deepEqual(C.includeLoss(p,'',''),{current:null,next:null,rate:null});
  near(C.includeLoss(p,'0','0').rate,p.nextRate);
  near(C.includeLoss(p,'50','').current,p.current+50);
  assert.equal(C.includeLoss(p,'50','').rate,null);
  assert.throws(()=>C.includeLoss(p,'-1','10'));
}
console.log('OK: 140 single months, 155 cumulative entries, 28 aligned test months, 3 forward methods, separate replay and losses');
