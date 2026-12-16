/* Reuse the exact national, provincial and economic models instead of rounding values in the UI. */
'use strict';
const N=require('../national-core.js'),M=require('../monthly-core.js'),I=require('../industry-core.js');
const cn=N.validate(require('../data/forecast/national-study.json'));
const mo=M.validate(require('../data/forecast/monthly-study.json'));
const ix=I.validate(require('../data/forecast/industry-study.json'));
const pair=(q,key)=>({ym:q.ym,value:q[key]});
const anchors={cn:{tests:N.roll(cn).map(q=>pair(q,'neutral')),future:N.project(cn).rows.map(q=>pair(q,'value'))}};
for(const r of mo.regions){
  anchors[r.id]={tests:r.tests.map(q=>pair(q,'predNormal')),future:M.project([r]).rows.map(q=>pair(q,'value'))};
}
// Single-product ridge uses exactly the same pre-month training pool and limits as the previous two features.
function candidates(r,lag){
  const roll=I.roll(r,lag);
  let zz=12,zy=0;
  const rows=[];
  for(const q of [...r.records,r.forecast]){
    const h=I.signal(roll.inputs,q.ym,lag);
    const product=q.normal*(1+Math.max(-3,Math.min(3,h.z*zy/zz))/100);
    if(q.ym>='2024-03'){
      const model=roll.tests.find(t=>t.ym===q.ym)||roll.next;
      if(model.ym!==q.ym||model.end>=q.ym)throw Error('经济数据时点错位');
      rows.push({ym:q.ym,end:h.end,actual:q.actual??null,base:q.normal,iva:model.iva,product,both:model.fusion});
    }
    if(q.actual==null)break;
    zz+=h.z*h.z;
    zy+=h.z*Math.max(-15,Math.min(15,I.rate(q.actual,q.normal)));
  }
  return rows;
}
const regions=ix.regions.map(r=>({id:r.id,name:r.name,product:r.product,code:r.productId,iva:r.ivaId,
  variants:[candidates(r,1),candidates(r,2)]}));
process.stdout.write(JSON.stringify({anchors,regions}));
