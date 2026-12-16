/* 合成数据核对计算边界，不代表实际事件。 */
const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../stage-supply');
const near=(a,b)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<1e-6,a+' vs '+b);

function frame(n=2){
  const q={s:{area:'gd',fuel:1,supply:20,gas:100,store:20,duration:4,rate:80},
    w:{days:n,start:1,coalUse:300,gasUse:.2,soc:75,efficiency:90},selected:{cap:{coal:50,gas:100,store:20,shift:40}}};
  const hourly=Array.from({length:n*24},(_,i)=>({i,day:1+Math.floor(i/24),hour:i%24,coal:0,gas:0,store:0,shift:0,back:0,
    short:105,before:100,after:100,regional:100,region:100,reserve:105}));
  const local={h:hourly.map(()=>({missing:100,spill:0,margin:-105,unmet:105,loss:0,load:500,net:100,fixed:300})),z:{days:Array.from({length:n},()=>({hydro:2400}))}};
  const y={a:{hourly},m:{local,reserve:.05}};
  return {q,y,h:hourly,local,p:A.defaults(q)};
}

const lines=[A.columns.join(','),'广东,高温,a1,2025-07-10 22:00,2025-07-11 00:00,20,15,核对',
  '广东,高温,a1,2025-07-10 22:00,2025-07-11 01:00,0,15,核对',
  '广东,高温,a1,2025-07-10 22:00,2025-07-11 02:00,20,0,核对',
  '广东,高温,a1,2025-07-10 22:00,2025-07-11 03:00,0,0,核对'];

test('燃煤按小时扣减。晚到资源不追补已错过的时段',()=>{
  const {q,y,h,p}=frame();
  h[3].coal=h[6].coal=30;
  const a=A.deliver(q,y,{...p,hour:5,lead:24});
  assert.equal(a.deadline,3);assert.equal(a.orderBy,-21);assert.equal(a.coalLate,true);
  near(a.amount,.018);near(a.rows[3].coal,0);near(a.rows[6].coal,30);near(a.outstanding,30);
  const b=A.deliver(q,y,{...p,hour:5,initial:.009});
  assert.equal(b.deadline,6);near(b.outstanding,0);
  const c=A.deliver(q,y,{...p,hour:3});near(c.outstanding,0);
  assert.throws(()=>A.deliver(q,y,{...p,hour:24}));
});
test('小时流量和日气量分别约束，不重复扣减，不跨日结转',()=>{
  const {q,y,h,p}=frame();
  h[0].gas=60;h[1].gas=60;h[24].gas=30;
  const a=A.deliver(q,y,{...p,daily:15,flow:10});
  near(a.gasDaily,24);near(a.flow,12);near(a.rows[0].flowShort,2);near(a.rows[1].dayShort,5);
  near(a.gasShort,9);near(a.rows[24].gas,30);near(a.outstanding,45);
  const b=A.deliver(q,y,{...p,daily:15,flow:10,backup:20,quota:25});
  near(b.outstanding,20);near(b.quota,45);
});
test('储能按可放电量结转；先留备用，不与放电同小时充电',()=>{
  const {q,y,h,p,local}=frame();h[20].store=20;h[24].store=20;
  const a=A.deliver(q,y,{...p,soc:25});
  near(a.days[0].recover,20);near(a.days[1].release,0);near(a.preHours,2);
  Object.assign(local.h[21],{spill:30,margin:10,missing:0,unmet:0});
  const b=A.deliver(q,y,{...p,soc:25});
  near(b.days[0].input,10);near(b.days[0].close,9);near(b.days[0].recover,11);near(b.days[1].release,9);
  near(b.minSoc,31);near(b.preHours,1);near(b.rows[20].input,0);
});
test('响应兑现率折减后，移出与同日回补同步缩减',()=>{
  const {q,y,h,p}=frame();h[18].shift=32;h[1].back=32;
  const a=A.deliver(q,y,{...p,response:50});
  near(a.rows[18].shift,20);near(a.rows[1].back,20);near(a.shiftPeak,12);near(a.shiftLoss,12);
  const b=A.deliver(q,y,{...p,response:50,backup:12,quota:12});near(b.outstanding,0);
});
test('临界值取最紧时刻，恰好达到不算越限；已有缺口超标时不虚构阈值',()=>{
  const {q,y,p}=frame();const rows=A.deliver(q,y,p).rows;
  const v={cap:110,temp:5,elastic:1,unit:11,extraT:2,drop:0,delay:0,cut:0};
  const a=A.critical(rows,v);
  assert.deepEqual(a.list.map(x=>x.critical),[2,10,10,0]);near(a.hours,0);
  assert.ok(A.critical(rows,{...v,cap:90}).list.every(x=>x.state==='当前已超限'&&x.critical===null));
  assert.throws(()=>A.critical(rows,{...v,delay:3}));
});
test('日历跨午夜连续统计，分开检查备用不足',()=>{
  const {q,y,p}=frame();const rows=A.deliver(q,y,p).rows;
  rows[23].actual=111;rows[24].actual=112;rows[0].actual=0;
  const a=A.calendar(rows,'actual','local',100);near(a.breach,2);near(a.longest,2);near(a.reserve,1);
  near(a.spells[0].energy,223);
});
test('配对只计算已结束的实际小时，零值有意义，拒绝缺项、重复和事后起报',()=>{
  const now=Date.parse('2025-08-01T00:00:00Z'),parse=a=>A.parsePairs(a.join('\n'),now);
  const events=parse(lines),s=A.score(events,10);
  assert.deepEqual([s.hit,s.miss,s.falseAlarm,s.quiet],[1,1,1,1]);near(s.mae,10);near(s.recall,.5);near(s.falseRate,.5);
  assert.equal(A.score([events[3]],10).recall,null);assert.equal(A.score([],0),null);
  for(const row of [lines[1].replace('10 22:00','11 00:00'),lines[1].replace(',20,15,',',20,,'),lines[1].replace('11 00:00','31 25:00')])
    assert.throws(()=>parse([lines[0],row]));
  assert.throws(()=>parse([...lines,lines[1]]));
  assert.throws(()=>A.parsePairs(lines.join('\n'),Date.parse('2024-07-01T00:00:00Z')));
});
