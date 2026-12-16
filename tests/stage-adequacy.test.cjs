// 联合情景使用自构的两天样本，仅查计算边界，不作为实绩。
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../stage-adequacy.js');
const ids=['gd','gx','yn','gz','hn'];
const close=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' vs '+b);
function sample(){
  const rows=[];
  for(let i=0;i<48;i++)for(const id of ids){
    rows.push({id,day:10+Math.floor(i/24),hour:i%24,baseLoad:100,baseSupply:id==='gd'?40:id==='gx'?150:100,
      hydro:20,hydroCap:25,ratio:.1,coal:10,gas:0,included:{coal:10,gas:0,other:10}});
  }
  const frame={period:'2027-07',days:2,start:10,rows,source:'合成核对',valid:true,teaching:true};
  const p=Object.fromEntries([58,59,60,61].map(k=>[k,A.defaults(k)]));
  p[58].mode='base';
  for(const k of ids){
    p[59].areas[k].water=0;p[60].areas[k].capacity=0;p[61].areas[k].backup=0;
  }
  for(const l of p[61].lines)l.cap=0;
  return {frame,p};
}

test('基准每小时对齐。无法输送的省间余量不能直接抵扣',()=>{
  const {frame,p}=sample();
  const z=A.calculate(frame,p);
  close(z.total.gap,60*48/10000);close(z.total.gapPeak,60);close(z.total.loadPeak,500);
  close(z.total.gapHours,48);close(z.total.reserveGap,40);
  assert.equal(z.rows.length,240);assert.equal(z.flows.length,0);
  frame.rows[5].hour=0;assert.throws(()=>A.calculate(frame,p),/连续/);
});
test('同月负荷分时承接，窗口电量增幅一致，峰值不能直接套用月度增幅',()=>{
  const {frame,p}=sample();
  const demand={period:frame.period,pct:{gd:3,gx:-1,yn:0,gz:2,hn:1}};
  const ctx={get:()=>({demand}),results:()=>({57:{}})};
  assert.equal(A.demandInput(ctx,frame.period),demand);
  assert.throws(()=>A.demandInput(ctx,'2027-06'),/统一月份/);
  assert.throws(()=>A.demandInput({...ctx,results:()=>({57:{stale:true}})},frame.period),/重算/);
  p[58].mode='demand';const z=A.calculate(frame,p,58,demand);
  for(const k of ids)close((z.areas[k].load/z.areas[k].baseLoad-1)*100,demand.pct[k]);
  assert.ok(z.areas.gd.loadPeak>103);close(z.areas.yn.loadPeak,100);
  const q=A.calculate(frame,{58:{...p[58],rise:12}},58,demand);close(q.total.load,z.total.load);
  demand.pct.yn=NaN;assert.throws(()=>A.demandInput(ctx,frame.period));
});
test('升温限定天数和时段。水情仅改变水电，增发不能越过小时上限',()=>{
  const {frame,p}=sample();
  Object.assign(p[58],{mode:'heat',rise:2,days:1,night:50});p[58].areas.gd.sensitivity=1;
  Object.assign(p[59].areas.yn,{water:-70,elastic:2});p[59].areas.gx.water=50;
  const h=A.calculate(frame,p,59);
  close(h.rows[0].load,101);close(h.rows[12*5].load,102);close(h.rows[120].load,100);
  close(h.rows[1].hydroDelta,5);close(h.rows[2].hydroDelta,-20);
  close(h.areas.yn.water+h.areas.yn.waterDelta,0);
  close(h.total.waterDelta,-15*48/10000);
});
test('项目只扣计划投产与延期有重叠的小时，按同类在用出力封顶',()=>{
  const {frame,p}=sample();const gd=p[60].areas.gd;
  Object.assign(gd,{capacity:100,rate:80,start:2,delay:7});
  const a=A.calculate(frame,p,60);
  close(a.total.exposure,80*24/10000);close(a.total.delay,10*24/10000);
  close(a.rows[0].coal,10);close(a.rows[120].coal,0);
  gd.delay=0;close(A.calculate(frame,p,60).total.delay,0);
  gd.type='gas';gd.delay=5;close(A.calculate(frame,p,60).total.delay,0);
});
test('互济保留送端备用，逐时扣减日额度，每日单独结算网损，受端不超收',()=>{
  const {frame,p}=sample();
  Object.assign(p[61].lines[0],{cap:50,quota:75,loss:10});
  const a=A.calculate(frame,p);
  assert.equal(a.flows.length,4);close(a.flows[0].sent,40);close(a.flows[1].sent,35);
  close(a.flows[2].sent,40);close(a.flows[2].day,11);
  close(a.rows[1].surplus,0);close(a.rows[0].gap,24);
  close(a.total.sent,150/10000);close(a.total.loss,15/10000);
  close(a.total.imported,a.total.sent-a.total.loss);
  close(a.variants.none.gap-a.total.gap,a.total.imported);
  for(const x of a.rows){
    assert.ok(x.exports<=x.sendable+1e-6);close(x.gap,Math.max(0,x.load-x.supply));
    close(x.surplus,Math.max(0,x.supply-x.load-x.reserve));
  }
  frame.rows[0].baseSupply=99;
  const b=A.calculate(frame,p);
  close(b.rows[0].imports,1);close(b.rows[0].gap,0);
});
test('新增通道不可重复，送端共享余量不重复计算，另备出力限定时段',()=>{
  const {frame,p}=sample();const d=p[61];
  Object.assign(d.lines[0],{cap:30,quota:1000,loss:0});
  Object.assign(d.lines[1],{from:'gx',to:'hn',cap:30,quota:1000,loss:0});
  for(const h of frame.rows)if(h.id==='hn')h.baseSupply=25;
  d.areas.gx.backup=20;
  const x=A.calculate(frame,p);
  close(x.rows[1].exports,40);close(x.rows[11*5+1].exports,60);close(x.rows[22*5+1].exports,40);
  close(x.rows[4].imports,10);
  Object.assign(d.lines[1],{from:'gd',to:'gx'});assert.throws(()=>A.calculate(frame,p),/重复/);
  d.lines[1].cap=0;d.lines[0].quota=-1;assert.throws(()=>A.calculate(frame,p));
});
test('逐时导出与简报使用同一结果，快照可序列化，试算不改基准',()=>{
  const {frame,p}=sample();const original=JSON.stringify(frame);
  for(const n of [58,59,60,61]){
    const z=A.calculate(frame,p,n),q=A.output(n,z);
    assert.ok(!/undefined|NaN|Infinity/.test(q.html));
    assert.ok(q.record.source&&q.record.limits&&q.record.summary&&q.record.metrics.every(x=>Number.isFinite(x.value)));
    const start=q.csv.findIndex(row=>row.includes('基准负荷'))+1;
    const rows=q.csv.slice(start,start+240);assert.equal(rows.length,240);
    close(rows.reduce((s,row)=>s+row[14],0)/10000,z.total.gap);
  }
  assert.equal(JSON.stringify(frame),original);
});

test('同月口径必须一致，旧预测、百分数单位不符与分省绝对量不平时不承接',()=>{
  const demand={period:'2027-07',pct:{},base:{},adjusted:{}};
  for(const id of ids){
    demand.base[id]=100;demand.adjusted[id]=103;demand.pct[id]=3;
  }
  const p={period:'2027-07',demand},m={name:'广东相对变化',value:3,unit:'%'};
  const ctx={get:()=>p,results:()=>({57:{metrics:[m]}})};
  assert.equal(A.demandInput(ctx,'2027-07'),demand);
  assert.throws(()=>A.demandInput({...ctx,results:all=>all?{57:{stale:true}}:{}},'2027-07'),/过期/);
  m.unit='亿千瓦时';assert.throws(()=>A.demandInput(ctx,'2027-07'),/重新应用/);m.unit='%';
  p.period='2027-08';assert.throws(()=>A.demandInput(ctx,'2027-07'),/月份/);p.period=demand.period;
  demand.adjusted.yn=102;assert.throws(()=>A.demandInput(ctx,'2027-07'),/增幅/);
});

test('同一窗口逐省逐时分解，水情和供应变化按实际形成的缺额计入',()=>{
  const {frame,p}=sample();
  Object.assign(p[58],{mode:'heat',rise:1,days:1,night:100});p[58].areas.gd.sensitivity=2;
  p[59].areas.gd.water=-10;p[59].areas.gx.water=-10;
  Object.assign(p[60].areas.gd,{capacity:3,rate:100,start:2,delay:1});
  p[61].areas.gd.backup=2;
  const z=A.calculate(frame,p),a=z.attribution,t=a.total;
  close(a.areas.gd.demand,48/1e4);
  close(a.areas.gd.water,96/1e4);close(a.areas.gx.water,0);
  close(a.areas.gd.delay,72/1e4);close(a.areas.gd.backup,44/1e4);
  close(t.base+t.demand+t.water+t.delay-t.backup-t.aid,z.total.gap);
  close(t.residual,0);
  for(const k of Object.keys(t))close(t[k],ids.reduce((s,id)=>s+a.areas[id][k],0));
  const out=A.output(61,z),m=out.record.metrics;
  assert.deepEqual(m.slice(-7).map(x=>x.name),['需求变化导致缺额增量','水情变化导致缺额增量','电源延期导致缺额增量','另备电源减少缺额','新增互济减少缺额','措施联动增益','逐步归因闭合差']);
  assert.equal(m[0].name,'措施前未满足电量');
  assert.equal(m.length,17);assert.ok(m.slice(-7).every(x=>x.unit==='亿千瓦时'));
  assert.ok(out.csv.some(x=>x.includes('分省逐时归因（万千瓦时）')));
  z.rows[0].gap++;assert.throws(()=>A.decompose(z.rows,z.variants,'joint'),/无法配平/);
});

test('措施相互促进时单列联动增益，不能再加进缺额改善合计',()=>{
  const {frame,p}=sample();
  for(const x of frame.rows)if(x.id==='gx')x.baseSupply=110;
  const d=p[61];d.areas.gx.backup=20;
  Object.assign(d.lines[0],{cap:30,quota:1000,loss:10});
  for(const plan of ['none','local','aid','joint']){
    d.plan=plan;const a=A.calculate(frame,p).attribution;
    close(a.singleAid,0);close(a.singleLocal,0);
    close(a.synergy,22*18/1e4);close(a.total.aid,plan==='joint'?a.synergy:0);
    close(a.total.base-a.total.aid,a.total.end);close(a.total.residual,0);
  }
});
