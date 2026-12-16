'use strict';
const fs=require('node:fs'), vm=require('node:vm');
const env={window:{}};
for(const file of ['batch6-forecast.js','gd-fuel.js']) vm.runInNewContext(fs.readFileSync(file,'utf8'),env,{filename:file});
const read=f=>JSON.parse(fs.readFileSync('data/forecast/'+f+'.json','utf8'));
const inputs={watch:read('guangdong-fuel-watch'),bench:read('dual-scale-forecast-benchmarks')};
function runChecks(api,model,inputs) {
  const x=api.defaults(inputs.watch,inputs.bench.regionsShortTerm.find(r=>r.id==='gd'));
  const base=inputs.watch.series.gas.reference;
  let n=0;
  function ok(valid,msg) {if(!valid)throw Error('广东气电校核失败 '+msg); ++n}
  function eq(a,b,msg) {ok(Math.abs(a-b)<1e-6,msg+' '+a+' / '+b)}
  const comp=o=>api.compute({...x,...o},inputs,model);
  const std=comp({price:base+1000}), {B,R,C}=std;
  const k8=model.capMonthlyEnergy('2027-08',7450,617.30,100,null);
  eq(k8.limit,554.28,'K08 煤电自然月上限');
  eq(k8.pending,63.02,'K08 待替代电量');
  for(const [share,value] of [[0,'0.00'],[30,'4.13'],[100,'13.77']]){
    const t=comp({price:base+1000,share});
    ok(t.price.year.toFixed(2)===value,'K10 现货敞口 '+share);
    ok(JSON.stringify(t.C)===JSON.stringify(C),'比例仅改变成本');
  }
  for (const price of [0,base-1000,base,base+2000]) {
    const z=comp({price,annual:500,coalPrice:1700,coalUse:355});
    for(const s of ['A','B','R','C'])ok(JSON.stringify(std[s])===JSON.stringify(z[s]),'价量分离 '+s);
  }
  eq(comp({price:base}).price.year,0,'零价差');
  eq(comp({price:base-1000}).price.year,-std.price.year,'降价');
  eq(comp({annual:0}).price.year,0,'零电量');
  eq(comp({loss:0,nightLoss:0,buy:0}).impacts.pending,0,'无气源变化');
  eq(R.month.gasLimit,B.month.gasLimit-1/.19,'月晚峰不叠加');
  eq(C.month.purchase,50,'通道');
  eq(comp({sender:10}).C.month.purchase,10,'送端瓶颈');
  eq(comp({buy:24}).C.month.purchase,24,'计划约束');
  eq(C.month.buyEnergy,1,'增购折算');
  eq(C.night.buy,50,'晚峰外购');
  eq(std.impacts.pending,1/.19-1,'高温偏枯条件下的增量电量');
  eq(std.impacts.night,50-100/.19/4,'晚峰净变动');
  const off=comp({nightBuyPct:0}),half=comp({nightBuyPct:50});
  eq(off.C.month.buyEnergy,C.month.buyEnergy,'同等电量');
  eq(off.C.month.pending,C.month.pending,'改变时序不重复增加供电量');
  eq(off.C.night.buy,0,'晚峰不送');
  eq(off.impacts.night,-100/.19/4,'晚峰不送时余量');
  eq(half.C.night.buy,25,'晚峰兑现一半');
  eq(half.C.day.buy,50,'午后按剩余电量及上限分配');
  eq(comp({hours:4,nightBuyPct:50}).C.day.buy,100/3,'两个时段分摊有限外购电量');
  eq(comp({gasHours:744}).B.month.gasLimit,x.gasCap*744*.92/10000,'气源充裕仍受可用率约束');
  eq(comp({gasHours:744}).impacts.gas,0,'未用气量能够吸收部分减供');
  const spare=comp({month:'2027-06',coalPct:100,gasHours:260,buy:0});
  eq(spare.impacts.gas,1/.19,'气电减发');
  eq(spare.impacts.coal,spare.impacts.gas,'煤电余力可覆盖少发电量');
  eq(spare.impacts.pending,0,'煤电补足后无新增待替代量');
  eq(comp({loss:0,nightLoss:0,gasCap:0}).B.night.gas,0,'零气电装机');
  eq(comp({nightLoss:0,loss:0,buy:0}).impacts.night,0,'无增量时余量不变');
  eq(C.day.buy,50,'午后外购');
  eq(C.day.storage,0,'四小时电池已分配给晚峰');
  eq(C.night.storage,336,'晚峰储能');
  eq(comp({battery:2}).C.night.storage,168,'时长折减');
  eq(comp({battery:0}).C.month.pending,C.month.pending,'储能不补充月电量');
  eq(comp({line:0}).C.month.buyEnergy,0,'零通道');
  eq(comp({hours:2}).C.night.buy,25,'两小时电量折成四小时');
  eq(comp({hours:2}).C.day.buy,0,'外购不可重复');
  eq(comp({hours:0}).C.night.buy,0,'零采购时长');
  eq(comp({nightLoss:0}).C.month.gas,C.month.gas,'晚峰包含在全月');
  for (const o of [{nightBuyPct:-1},{nightBuyPct:101},{nightBuyPct:0,hours:744},{nightLoss:10001},{loss:-1},{share:101},{price:NaN},{annual:null},{month:'2027-04'},{month:'2027-06',hours:744},{gasUse:0},{loss:40},{battery:5},{nightLoss:8000}]) {
    let bad=false;try{comp(o)}catch{bad=true}ok(bad,'拦截非法参数 '+JSON.stringify(o));
  }
  for(const mm of ['06','07','08','09'])for(const coalPct of [0,90,100]) for(const hours of [0,2,4,6,9,200,720]) {
    const z=comp({month:'2027-'+mm,coalPct,hours});
    for(const id of ['A','B','R','C']) {
      const {month:m,day:d,night:h}=z[id];
      eq(m.demand+m.excess,m.other+m.gas+m.coal+m.buyEnergy+m.pending,'月电量守恒');
      ok(m.pending>=0 && m.gas<=m.gasLimit+1e-6 && m.coal<=m.coalLimit+1e-6,'月电量上限');
      ok(d.storage*3+h.storage*4<=z.meta.storage*z.x.battery+1e-6,'储能分配');
      ok(d.buy*3+h.buy*4<=m.buyEnergy*10000+1e-6,'外购分配');
      ok(d.gas*3+h.gas*4<=m.gas*10000+1e-6,'气电分配');
      ok(d.coal*3+h.coal*4<=m.coal*10000+1e-6,'煤电分配');
    }
  }
  const series=inputs.watch.series;
  const altered={...inputs.watch,series:{...series,pipe:{...series.pipe,date:"2026-09-30",yoy:null}}};
  const updated=api.evidence(altered);
  ok(updated.includes("2026年9月 气态天然气进口量暂无可比同期值"),"错月不混用，缺失同比不填零");
  const csv=api.csv(std,inputs.watch), printable=api.report(std,inputs.watch);
  for(const v of [csv,printable,api.evidence(inputs.watch),api.plots(std),api.scenarioTable(std)])ok(!/undefined|NaN|Infinity/.test(v),'无缺失项');
  ok(csv.startsWith('\ufeff')&&csv.includes('4.13043478')&&printable.includes('4.13'),'CSV 与打印口径一致');
  return n;
}
console.log('广东气电检验通过',runChecks(env.window.LabGdFuel,env.window.LabBatch6Forecast,inputs));
