'use strict';
const assert=require('node:assert/strict');
const C=require('../national-core.js');
const d=C.validate(require('../data/forecast/national-study.json'));
const bench=require('../data/forecast/dual-scale-forecast-benchmarks.json');
const cn=bench.regionsShortTerm.find(r=>r.id==='cn');
const near=(x,y,tol=1e-6)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' vs '+y);
const p=C.project(d);
assert.equal(cn.latestObservedYm,d.asOf);
assert.equal(cn.annual2025YiKwh,p.prior);
assert.deepEqual(cn.recentHistory36m.at(-1),['2026-10',8709]);
assert.equal(cn.janFebTotals['2026'],16546);
assert.equal(d.rows.length,53);
assert.equal(p.prior,103682);
assert.equal(p.history,89442);
assert.equal(p.monthsGap,6);
near(p.current,107649.2,.01);
near(p.next,111548.08,.01);
near(p.currentRate,3.826313,.00001);
near(p.nextRate,3.621838,.00001);
near(p.fx.neutral,1.04033335,.000001);
assert.equal(p.rows[1].base,9080);
assert.equal(p.rows[1].source,'全年减前11月');
assert.equal(p.rows[2].base,16546);
assert.equal(p.rows[2].ym,'2027-02');
assert.equal(p.monthly[2].ym,'2027-01');
assert.ok(p.monthly[2].growth===null&&p.monthly[3].growth===null);
near(p.jan+p.feb,p.rows[2].value);
near(C.target(d,p,4).tail,18387.28);
near(C.target(d,p,4.5).tail,18905.69);
near(C.target(d,p,4).diff,180.082296,.00001);
const tests=C.roll(d);
assert.equal(tests.length,28);
assert.equal(C.roll(d,'all',true).length,26);
near(C.score(tests,'neutral').wape,1.757,.001);
for(const [i,q] of tests.entries()){
  const r=d.tests[i];
  assert.equal(q.ym,r.ym);
  assert.ok(q.cutoff<q.ym&&q.last<q.ym&&q.months.length===6&&q.months.every(k=>k<q.ym));
  near(q.normal,r.predNormal,.00001);
  near(q.trend,r.predTrend,.00001);
  near(q.neutral,q.base*C.sum(r.refMonths,'actual')/C.sum(r.refMonths.map(t=>t.adjustment*t.base))*r.normal.factor);
}
for(const method of Object.keys(C.methods)){
  for(const v of d.vintages){
    const one=C.project(d,{method},v.cutoff);
    assert.ok(one.fx.months.length===6&&one.fx.months.every(k=>k<=v.cutoff));
    assert.equal(one.rows.length,13);
    assert.equal(one.monthly.length,14);
    assert.ok(one.monthly.every(q=>q.value>0));
    assert.equal(one.rows[11].base,one.rows[0].value);
    assert.equal(one.rows[12].base,one.rows[1].value);
    near(one.current,one.history+one.rows[0].value+one.rows[1].value);
    near(one.next,C.sum(one.monthly.slice(2),'value'));
    if(method==='parts')for(const q of one.rows)near(C.sum(q.parts),q.value);
    const onlyPast=structuredClone(d);
    onlyPast.rows=onlyPast.rows.filter(t=>t.ym<=v.cutoff);
    onlyPast.tests=[];onlyPast.vintages=onlyPast.vintages.filter(t=>t.cutoff<=v.cutoff);
    assert.deepEqual(C.project(onlyPast,{method},v.cutoff),one);
    const split=C.project(d,{method,share:50},v.cutoff);
    near(split.jan,split.feb);near(split.next,one.next);
    const high=C.project(d,{method,annual:1,tail:1},v.cutoff);
    const low=C.project(d,{method,annual:-1,tail:-1},v.cutoff);
    assert.ok(low.current<one.current&&one.current<high.current&&low.next<one.next&&one.next<high.next);
  }
  const a=C.replay(d,method);
  assert.deepEqual(a.map(q=>q.nextReal),[98521,103682,89442]);
  assert.equal(a[2].scope,'2026年1—10月');
  const err=C.sum(tests.map(q=>Math.abs(q[method]-q.actual)))/C.sum(tests,'actual')*100;
  near(C.score(tests,method).wape,err);
}
for(const field of [{method:'bad'},{method:'__proto__'},{share:39},{share:66},{tail:NaN},{annual:-11}]){
  assert.throws(()=>C.project(d,field));
}
const fake=structuredClone(d);
fake.rows.at(-1).levels[0]+=20;
assert.throws(()=>C.validate(fake));
const future=structuredClone(d);
future.vintages[0].weather['2023-11'].last='2023-11';
assert.throws(()=>C.validate(future));
const wrong=structuredClone(d);
wrong.rows[3].ym='2022-01';
assert.throws(()=>C.validate(wrong));
assert.throws(()=>C.target(d,p,Infinity));
console.log('OK: national electricity, 53 releases, 6 methods, 28 comparable months, 4 cutoffs and 14 forecast months');
