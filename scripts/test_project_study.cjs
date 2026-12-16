'use strict';
const A=require('node:assert/strict');
const C=require('../project-core.js'),d=C.validate(require('../data/forecast/project-study.json'));
const M=require('../monthly-core.js'),m=M.validate(require('../data/forecast/monthly-study.json'));
const close=(x,y,e=1e-7)=>A.ok(Number.isFinite(x)&&Math.abs(x-y)<e,x+' versus '+y);
const pub=C.preset(d,'plan'),demo=C.preset(d,'demo');
const run=(rows,key='base',s=C.defaults)=>C.summarize(C.run(d,rows,key,s));
const fail=f=>A.throws(f);
close(C.sum(pub,C.capacity),2.750145);
close(C.capacity(demo[0]),.8);close(C.capacity(demo[2]),13);close(C.capacity(demo[3]),6);
close(C.capacity(demo[4]),4.2048);close(C.capacity(demo[5]),1.0512);
close(C.capacity(C.make('A','gd','配件','parts',30,50,'2027-03',1,100)),.15);
const z=C.run(d,[]);
for(const id of Object.keys(C.names)){
  const original=M.project(m.regions.filter(r=>id==='sum'||id===r.id));
  const a=C.summarize(z,id);
  close(a.current,original.current);close(a.year.result,original.next);
  a.rows.forEach((r,i)=>{close(r.result,original.rows[i].value);close(r.net,0)});
}
for(const preset of [pub,demo]){
  const cases=Object.keys(C.scenarios).map(k=>run(preset,k));
  A.ok(cases[0].year.result<cases[1].year.result&&cases[1].year.result<cases[2].year.result);
  for(const q of cases){
    close(q.year.base+q.year.net,q.year.result);
    close(q.year.net,C.sum(q.projects,'net'));
    close(q.year.full-q.old,q.increase);
    for(const t of q.rows){
      close(t.result,t.full+t.rest);close(t.raw-t.result,t.included);
      close(t.base-t.rest,t.stock+t.trend);
      close(t.full-t.net,t.included);
    }
    for(const x of q.projects)A.deepEqual(x.hist,cases[1].projects.find(y=>x.p.id===y.p.id).hist);
  }
  close(run(preset.slice().reverse()).year.net,cases[1].year.net);
}
close(run(pub).year.net,.39962,.00001);close(run(pub).year.stock,0);
close(run(pub).year.trend,0);close(run(pub).tail.net,0);
const q=run(demo);close(q.year.net,4.65575,.00001);
const [old,newLine]=q.projects.slice(1,3);
A.ok(old.net<0&&newLine.net>0);
close(old.amount[4],0);close(newLine.amount[3],0);
const blank={...demo[3],past:d.ref.map(()=>0)};
close(run([blank]).year.included,0);
const constant=C.make('F','gd','未来','annual',3,0,'2027-01',1,100);
close(run([constant]).year.net,3);close(run([constant]).rows[2].full,3*59/365);
const shifted=run([constant],'late',{lag:12,delta:0});close(shifted.year.net,0);
close(run([{...constant,on:false}]).year.net,0);
const only=C.run(d,demo).find(r=>r.id==='yn');
for(const [i,t] of only.rows.entries()){
 const carry=i>10;
 const raw=carry?only.rows[i-11].rest:only.r.history[d.ref.indexOf(C.prev(t.ym))]-t.strip;
 close(raw*only.j*only.r.weather[i],t.rest);
}
for(const change of [{size:0},{unit:0},{ramp:0},{use:110},{start:'2027-13'},{exit:'2025-01'},{past:[1]},{past:d.ref.map(()=>1)},{region:'cn'}])
 fail(()=>run([{...demo[0],...change}]));
fail(()=>run([demo[0],demo[0]]));
fail(()=>run([demo[1],{...demo[2],part:'全口径'}]));
fail(()=>run([demo[1],{...demo[2],part:'旧线'}]));
fail(()=>run([{...demo[1],past:d.ref.map(()=>10000)}]));
fail(()=>run([constant],'late',{lag:3,delta:NaN}));
for(let i=0;i<7;i++){
 const past=C.historical(d,i);
 A.equal(past.length,28);
 for(const v of past){close(v.platform,v.base,.00001);close(v.result,v.base+v.full-v.stock-v.trend);A.ok(v.refs.every(k=>k<v.ym))}
 const changed=structuredClone(d);changed.gx.hist['2026-10'].parts[i]+=7;
 const other=C.historical(changed,i);
 close(past.at(-1).result,other.at(-1).result);
}
const sample=C.inputRows(d,demo).map(r=>r.join('\t')).join('\n');
A.deepEqual(C.parse(d,sample),demo);
fail(()=>C.parse(d,sample.replace('编号','业务编号')));
fail(()=>C.parse(d,sample+'1'));
require('../project-study.js');const U=globalThis.ProjectStudy;
for(const mode of Object.keys(C.modes)){
 const s={...U.init(d),mode};
 for(const k of Object.keys(U.labels)){
   const a=U.csvRows(d,s,k);A.ok(a.every(r=>r.length===a[0].length&&r.every(x=>x!==undefined&&(typeof x!=='number'||Number.isFinite(x)))));
 }
}
console.log('PROJECT_STUDY_OK 4 public plans, 5 regions, 196 sector tests, 13 CSV views');
