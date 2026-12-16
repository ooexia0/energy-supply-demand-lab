'use strict';
const assert=require('node:assert/strict');
const C=require('../climate-core.js');
const d=C.validate(require('../data/forecast/climate-study.json'));
const M=require('../monthly-core.js'),N=require('../national-core.js');
const m=M.validate(require('../data/forecast/monthly-study.json')),n=N.validate(require('../data/forecast/national-study.json'));
const close=(a,b,tol=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<tol,a+' vs '+b);
const ids=Object.keys(C.names);
const sum=(xs,f)=>xs.reduce((x,y)=>x+f(y),0);
for(const id of ids){
  const refs=id==='cn'?N.project(n).rows:M.project(m.regions.filter(r=>id==='sum'||r.id===id)).rows;
  const history=C.history(d,id);
  assert.equal(history.length,30);
  assert.equal(C.score(d,id)[0].n,28);
  assert.equal(C.score(d,id,'all','summer')[0].n,12);
  assert.equal(C.score(d,id,'all','direct')[0].n,26);
  for(const q of [...history,C.summary(d,id,'to2025-12'),C.summary(d,id,'to2026-10')]){
    close(q.a-q.b,sum(Object.keys(C.parts),k=>q[k]??0));
    close(q.neutral+q.excess,q.a);
    close(q.cool+q.heat,q.climate);
    if(!q.rows){
      assert.ok(q.ref.length===6&&q.ref.every(t=>t<q.ym&&+t.slice(5)>2));
      close(q.explained+q.other,q.a);
      close(q.excess,q.replay-q.normal);
      if(q.ym.endsWith('-02'))assert.equal(q.econ,null);
    }
  }
  const f=C.allocation(d,id),p=C.project(d,id,{pattern:'normal'});
  close(f.jan+f.feb,refs[2].value);
  close(p.value,sum(refs.slice(2),q=>q.value));
  for(const q of p.rows)close(q.change,0);
  const now=C.update(d,id);
  close(now.revised-now.annual,now.value-now.base);
  close(now.base,refs[0].value);
  const stress=['summer','winter','both'].map(pattern=>C.project(d,id,{pattern}));
  close(stress[0].change+stress[1].change,stress[2].change);
  for(const q of stress)assert.ok(q.change>=0);
  const custom=C.project(d,id,{pattern:'normal',extraC:10,extraH:10,rate:1});
  close(custom.rate,custom.base*.01);
  close(custom.rows[6].cool,C.sensitivity(d,id).cool);
  close(custom.rows[11].heat,C.sensitivity(d,id).heat);
  for(const pattern of [...Object.keys(C.cases),...Array.from({length:35},(_,i)=>'y'+(1991+i))]){
    const yr=C.project(d,id,{pattern});
    close(yr.value-yr.base,yr.cool+yr.heat);
    close(yr.value,sum(yr.rows,q=>q.value));
    assert.ok(yr.rows.every(q=>q.value>0&&q.ym.startsWith('2027-')));
    if(id==='sum')close(yr.value,sum(ids.slice(2),i=>C.project(d,i,{pattern}).value));
  }
}
for(const r of d.regions){
  const h=C.history(d,r.id),q=h.at(-1),clone=structuredClone(d);
  const z=clone.regions.find(x=>x.id===r.id);
  z.dd.at(-2)[0]+=50;
  z.records.at(-1).iva+=30;
  z.records.at(-1).a+=100;
  const replay=C.history(clone,r.id);
  assert.deepEqual(h.slice(0,-1),replay.slice(0,-1));
  for(const key of ['normal','trendOnly','lag','slope','lagSlope','g'])close(q[key],replay.at(-1)[key]);
  if(q.fit[0]>0)assert.notEqual(q.replay,replay.at(-1).replay);
  const january=C.spring(r);
  assert.equal(january.checks.length,4);
  assert.ok(january.checks.every(v=>v.year!==v.peer&&v.year!==2017));
  close(C.norm(r,'2027-02',2016,1).h,C.weather(r,'2016-02').h*28/29);
}
for(const o of [{rate:NaN},{rate:5.1},{pattern:'y2026'},{extraC:-61},{extraH:Infinity}])assert.throws(()=>C.project(d,'sum',o));
for(const mutate of [r=>r.dd.pop(),r=>r.dd[0][1]=-1,r=>r.records[10].fit[4]=r.records[10].ym,r=>r.forecast[5].value=0,r=>r.records[7].iva=null]){
  const z=structuredClone(d);mutate(z.regions[0]);assert.throws(()=>C.validate(z));
}
require('../climate-study.js');
const UI=globalThis.ClimateStudy;
for(const key of Object.keys(UI.labels)){
  const csv=UI.csvRows(d,UI.init(),key);
  assert.ok(csv.length>1&&csv.every(a=>a.length===csv[0].length&&!a.some(x=>typeof x==='number'&&!Number.isFinite(x))));
}
console.log('CLIMATE_STUDY_OK 210 periods, 196 one-month checks, 35 weather years, 14 CSV views');
