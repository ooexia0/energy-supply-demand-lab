'use strict';
const assert=require('node:assert/strict');
const C=require('../sector-core');
const N=require('../national-core');
const M=require('../monthly-core');
const I=require('../industry-core');
const d=C.validate(require('../data/forecast/sector-study.json'));
const cn=require('../data/forecast/national-study.json'),mo=require('../data/forecast/monthly-study.json'),ix=require('../data/forecast/industry-study.json');
const near=(x,y,t=1e-6)=>assert.ok(Number.isFinite(x)&&Math.abs(x-y)<t,x+' vs '+y);
for(const g of d.groups){
  const a=C.summary(g),p=C.project(g);
  const original=g.id==='cn'?N.project(cn):M.project(mo.regions.filter(r=>r.id===g.id));
  assert.equal(p.rows.length,13);near(C.sum(p.year.adjusted),original.next);
  assert.equal(a.data.length,28);
  assert.equal(C.summary(g,'all','raw',true).data.length,g.id==='cn'?26:28);
  for(const [i,r] of a.data.entries()){
    const independent=g.id==='cn'?N.roll(cn)[i].neutral:mo.regions.find(q=>q.id===g.id).tests[i].predNormal;
    near(independent,r.target);
    assert.equal(r.months.length,6);assert.ok(r.months.every(m=>m<r.ym&&m.slice(-2)>'02'));
    const earlier={history:g.history.filter(q=>q.ym<r.ym)};
    const q=C.hindcast(earlier,r.ym,r.target);
    assert.deepEqual(q.raw,r.raw);assert.deepEqual(q.adjusted,r.adjusted);
    for(const mode of ['raw','adjusted']){
      const z=C.explain(g,r,mode);
      near(z.error,z.positive+z.negative+z.gap);
      near(z.error,(mode==='raw'?r.split:r.target)-r.actual);
      near(z.cancel,Math.min(z.positive,-z.negative));
      near(C.sum(z.parts,'effect')+100*z.gap/r.actual,z.error/r.actual*100);
    }
  }
  near(C.sum(a.sectors,'share'),100);
  for(const [i,r] of p.rows.entries()){
    near(C.sum(r.adjusted),original.rows[i].value);
    assert.equal(r.ym,original.rows[i].ym);
    assert.equal(r.raw===null,i===2&&g.id!=='cn');
    for(const shift of [-30,0,12,30]){
      const t=C.shock(r,0,shift);
      near(t.total-t.part,r.value-r.adjusted[0]);near(t.delta,r.adjusted[0]*shift/100);
    }
  }
  assert.throws(()=>C.shock(p.year,1,31));assert.throws(()=>C.shock(p.year,28,0));
}
const gx=d.groups[1],ga=C.summary(gx);
near(ga.split.wape,3.595982,.00001);near(ga.target.wape,3.396567,.00001);
near(C.explain(gx,ga.data.at(-1)).biggest.err,5.682048,.00001);
for(const r of gx.history)near(C.sum(r.values.slice(0,8)),r.secondary);
for(const lag of [1,2]){
  const all=C.compare(d.regions,lag);
  assert.ok(all.every(r=>r.test.length===18));
  const joint=all.at(-1);
  for(const [i,q] of joint.test.entries()){
    for(const field of ['base','iva','both','product','chosen','actual'])near(q[field],C.sum(all.slice(0,-1).map(r=>r.test[i][field])));
  }
  for(const r of d.regions){
    const prev=I.roll(ix.regions.find(q=>q.id===r.id),lag);
    for(const [i,q] of r.variants[lag-1].entries()){
      const v=prev.tests[i]||prev.next;
      near(v.normal,q.base);near(v.fusion,q.both);near(v.iva,q.iva);
    }
    const res=C.pick(r,lag),set=r.variants[lag-1];
    for(const [i,t] of [...res.test,res.next].entries()){
      const rolling=C.select(set.slice(0,i+10));
      assert.equal(t.choice,rolling.choice);
      assert.equal(t.chosen,t[t.choice]);assert.ok(t.through<t.ym&&t.end<t.ym);
      if(t.choice!=='base')assert.ok(t.gain>=.1&&t.wins>=6);
      const modified=structuredClone(r);
      modified.variants[lag-1][i+10].actual=999999;
      const fresh=C.pick(modified,lag);
      assert.equal((fresh.test[i]||fresh.next).choice,t.choice);
    }
  }
  near(joint.scores.base,1.748,.001);
  near(joint.scores.chosen,lag===1?1.8:1.781,.001);
}
const recent=C.shortRun(d.focus);
assert.ok(recent.every(r=>r.tests.length===5));near(recent[2].avg,(172+168+186)/3);
const text=['月份,全社会,化学原料,造纸',...gx.history.filter(q=>q.ym.slice(-2)>'02').map(q=>[q.ym,q.total,q.values[2],q.values[1]].join(','))].join('\n');
const local=C.localTable(d.regions[1],text);
assert.equal(local.result.length,28);
near(local.next.target,gx.future[0].value);
for(const str of ['bad',text.replace('化学原料','=SUM(1)'),text.replace('造纸','<img>'),text.replace('2022-03','2022-05'),text.replace('257.98','275.98'),text.replace('2.98','-2.98')+'bad',text.replace('2022-03','2022-01')]){
  assert.throws(()=>C.localTable(d.regions[1],str));
}
const broken=structuredClone(d);broken.groups[1].history.at(-1).values[3]+=1;
assert.throws(()=>C.validate(broken));
const late=structuredClone(d);late.regions[0].variants[1][0].end='2024-03';
assert.throws(()=>C.validate(late));
console.log('OK: 3 sector panels, 84 monthly reconciliations, 5 provincial rolling choices, local data and short series');
