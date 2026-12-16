'use strict';
const assert=require('node:assert/strict');
const C=require('../cities-core.js');
const M=require('../monthly-core.js');
const d=C.validate(require('../data/forecast/cities-study.json'));
const old=M.validate(require('../data/forecast/monthly-study.json'));
const fits=d.regions.map(r=>C.roll(r)),close=(x,y,t=1e-6)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<t,x+' vs '+y);
const names=Object.keys(C.names);
for(const q of fits){
  const r=q.r,vs=q.variants;
  assert.equal(q.history.length,38);assert.equal(q.tests.length,28);
  const a=M.project(old.regions.filter(t=>t.id===q.id));
  q.future.forEach((v,i)=>close(v.capital,a.rows[i].value));
  assert.equal(q.next.last,d.asOf);
  assert.equal(q.next.months.length,10);
  const repeated=C.roll(r,r.sites.map((s,i)=>i?0:1));
  const equal=C.roll(r,r.sites.map(()=>17));
  for(const k of C.weights)close(C.sum(vs[k].w),1);
  for(const [i,t] of q.tests.entries()){
    close(t.capital,repeated.tests[i].custom);
    close(t.equal,equal.tests[i].custom);
    close(t.people,t.custom);
    close(t.auto,equal.tests[i].auto);
    assert.ok(t.decision.months.every(x=>x<t.ym));
    assert.deepEqual(t.decision.months,q.history.slice(i,i+10).map(x=>x.ym));
    const candidates=t.decision.stats.filter(x=>x.ok);
    if(candidates.length){
      assert.ok(candidates.every(x=>x.gain>=.09999999&&x.wins>=6));
      assert.equal(t.decision.key,candidates.sort((x,y)=>x.wape-y.wape)[0].key);
    }else assert.equal(t.decision.key,'capital');
    close(t.auto,t[t.decision.key]);
    for(const k of C.weights){
      const z=vs[k].tests[i+10];
      assert.ok(z.fit.end<z.ym&&z.last<z.ym&&z.fit.c>=0&&z.fit.h>=0);
    }
  }
  close(C.project(q,'capital').next,a.next);close(C.project(q,'auto').next,C.project(q,q.next.key).next);
  assert.ok(C.annualCheck(q).chosen.last<'2026');
  for(const custom of [[],r.sites.map(()=>0),r.sites.map(()=>Infinity),r.sites.map(()=>-1)])assert.throws(()=>C.roll(r,custom));
  // Alter non-capital target weather, observed electricity and the future-only snapshot.
  // The final pre-month estimate and model choice must stay frozen.
  const x=structuredClone(r);
  x.sites[1].dd[213][1]+=50;x.sites[1].dd[214][2]+=70;
  x.records.at(-1).a+=999;
  const z=C.roll(x);
  assert.deepEqual(z.tests.at(-1).decision,q.tests.at(-1).decision);
  for(const k of C.methods)close(z.tests.at(-1)[k],q.tests.at(-1)[k]);
  const v=structuredClone(r);v.sites[1].dd[214][2]+=70;v.sites[1].dd[214][1]+=100;
  const b=C.roll(v);assert.deepEqual(q.tests,b.tests);assert.deepEqual(q.future,b.future);
  for(const k of C.methods)assert.ok(q.future.every(x=>Number.isFinite(x[k])&&x[k]>0));
}
const south=C.group(fits,'sum');
for(const k of C.methods){
  for(const y of ['all','2024','2025','2026'])for(const season of ['all','warm','rest']){
    const series=C.sample(south,y,season),x=C.balance(fits,k,y,season);
    close(x.wape,C.score(series,k).wape);
    assert.ok(x.pooled+1e-7>=x.wape);
    x.rows.forEach((a,i)=>{close(a.gross-2*a.offset,Math.abs(a.net));close(a.net,series[i][k]-series[i].actual)});
  }
  const p=C.project(south,k);
  close(p.next,C.sum(fits,q=>C.project(q,k).next));
  close(p.now,p.current+p.updated-p.nov);
}
close(C.score(south.tests,'capital').wape,1.9043,.0001);
close(C.score(south.tests,'equal').wape,1.8247,.0001);
for(const mutate of [r=>r.sites[0].dd.pop(),r=>r.sites[1].dd[0][1]=-3,r=>r.records.at(-1).refs[0]=d.asOf,r=>r.future[2].base=0,r=>r.sites[0].people=0]){
  const bad=structuredClone(d);mutate(bad.regions[0]);assert.throws(()=>C.validate(bad));
}
require('../cities-study.js');
const T=globalThis.CitiesStudy;
for(const k of Object.keys(T.labels)){
  const rows=T.csvRows(fits,T.init(),k);
  assert.ok(rows.length>1&&rows.every(r=>r.length===rows[0].length&&!r.some(v=>v===undefined||typeof v==='number'&&!Number.isFinite(v))));
}
console.log('CITIES_STUDY_OK 27 sites, 5805 monthly observations, 140 provincial backtests, 14 CSV views');
