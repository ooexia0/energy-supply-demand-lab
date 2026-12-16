/* Numerical, data availability, leakage, and paste checks for the industrial overlay. */
'use strict';
const assert=require('node:assert/strict');
const C=require('../industry-core.js');
const M=require('../monthly-core.js');
const d=C.validate(require('../data/forecast/industry-study.json'));
const m=M.validate(require('../data/forecast/monthly-study.json'));
const near=(x,y,tol=1e-7)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<tol,x+' vs '+y);
assert.equal(d.gx.length,52);
assert.equal(d.regions.reduce((s,r)=>s+r.facts.length,0),280);
for(const lag of [1,2]){
  const list=d.regions.map(reg=>C.roll(reg,lag));
  const agg=C.combined(list);
  assert.equal(agg.tests.length,28);
  assert.equal(agg.tests[0].trained,10);
  assert.equal(agg.next.trained,38);
  assert.equal(agg.next.end,lag===1?'2026-10':'2026-09');
  near(agg.next.normal,M.project(m.regions).rows[0].value);
  for(const [i,r] of list.entries()){
    near(r.next.normal,M.project([m.regions[i]]).rows[0].value);
    for(const [j,q] of r.tests.entries()){
      const prev=m.regions[i].tests[j];
      assert.equal(q.ym,prev.ym);
      near(q.normal,prev.predNormal);near(q.actual,prev.actual);
      assert.ok(q.dates.length===6&&q.trainEnd<q.ym&&q.end<q.ym&&q.dates.every(date=>date<=q.cutoff));
      assert.ok(Math.abs(q.fusion/q.normal-1)<=.03000001);
      const limit=Number(q.ym.slice(0,4))*12+Number(q.ym.slice(-2))-lag;
      assert.ok(q.dates.every(t=>Number(t.slice(0,4))*12+Number(t.slice(-2))<=limit));
      assert.equal(q.trained,j+10);
    }
    const z=structuredClone(d.regions[i]);
    const cut='2025-07';
    for(const q of z.facts.filter(x=>x.ym>=cut)){q.iva+=60;q.output*=2}
    for(const q of z.records.filter(x=>x.ym>=cut))q.actual*=1.2;
    const alt=C.roll(z,lag);
    for(const [j,q] of alt.tests.entries())if(q.ym<=cut){
      near(q.iva,r.tests[j].iva);near(q.fusion,r.tests[j].fusion);
    }
    assert.deepEqual(C.roll(z,lag,{iva:8,product:-20}).tests,alt.tests);
    const test=C.roll(d.regions[i],lag,{iva:-10,product:40});
    near(test.next.normal,r.next.normal);
    assert.ok(Math.abs(test.next.pp)<=3);
  }
  for(const [year,n] of [['all',28],['2024',10],['2025',10],['2026',8]]){
    const t=C.score(agg,year);
    assert.equal(t.n,n);
    const rows=list[0].tests.map((r,i)=>list.map(x=>x.tests[i])).filter(a=>year==='all'||a[0].ym.startsWith(year));
    const volume=rows.reduce((a,rr)=>a+rr.reduce((s,q)=>s+q.actual,0),0);
    for(const k of ['normal','iva','fusion']){
      const err=rows.reduce((a,rr)=>a+Math.abs(rr.reduce((s,q)=>s+q[k]-q.actual,0)),0);
      near(t[k],err*100/volume);
    }
  }
  if(lag===1){
    const t=C.score(agg);
    near(t.normal,1.904,.001);near(t.fusion,2.034,.001);assert.equal(t.wins,11);
    assert.ok(t.diff<0);
    assert.ok(C.score(list[1]).diff>0&&C.score(list[1],'2026').diff<0);
    assert.ok(C.score(list[4]).diff>0&&C.score(list[4],'2026').diff>0);
  }
}
const bad=structuredClone(d);bad.regions[2].facts[0].ym='2021-06';
assert.throws(()=>C.validate(bad));
assert.throws(()=>C.roll(d.regions[0],0));
assert.throws(()=>C.roll(d.regions[0],1,{iva:11}));
const diff=C.comparable(d.gx);
for(const o of diff){
  near(C.sum(o.rows,'delta')+o.gap.delta,o.total.delta);
  near(C.sum(o.rows,'pull')+o.gap.pull,o.total.rate);
  near(C.sum(o.rows,'share')+o.gap.share,100);
}
near(diff.at(-1).rows[1].pull,3.238111,.000001);
const sector=C.sectorBench(d.gx).filter(q=>q.ym>='2024-03');
assert.equal(sector.length,28);
for(const q of sector){
  assert.ok(q.used.every(day=>day<q.ym)&&q.used.length===6);
  near(q.split,C.sum(q.parts));
}
near(100*C.sum(sector.map(x=>Math.abs(x.actual-x.split)))/C.sum(sector,'actual'),3.445035,.000001);
const sample=C.header+'\n2025-10,10,1,2,3,4\n2026-10,10,1,3,2,4';
const flat=C.comparable(C.parseSector(sample))[0];
assert.ok(flat.rows.every(q=>q.share===null));
assert.equal(C.parseSector(sample.replaceAll(',','\t')).length,2);
assert.equal(C.parseSector(sample.split('\n').map(x=>'"'+x.replaceAll(',','","')+'"').join('\n')).length,2);
for(const invalid of ['','<svg onload=x>',sample.replace('2026','2025'),sample.replace('2026','2023'),sample.replace('1,2',',2'),sample.replace('-10','-13'),sample.replace('10,1','20,1'),sample.replace(',2,',',-2,'),sample.replace(',2,',',=2,')]){
  assert.throws(()=>C.parseSector(invalid));
}
console.log('OK: industrial overlay, 5 x 28 periods, 2 data cutoffs, 280 product values, separate sector benchmark and local import');
