/* 纯离线复算。覆盖风光时序错配、储能跨日和送受端电量口径。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const env = {window:{}};
vm.runInNewContext(read('match-core.js'),env);
vm.runInNewContext(read('match-study.js'),env);
const {MatchCore:M, MatchStudy:UI}=env.window;
const data=JSON.parse(read('data/forecast/source-hourly.json'));
const near=(a,b,eps=1e-7)=>assert.ok(Number.isFinite(a)&&Math.abs(a-b)<eps,a+' 应为 '+b);
const config=()=>{
  const x=M.defaults(data);
  x.eff=100;
  for(const k of ['a','b'])Object.assign(x[k],{floor:0,power:0,initial:0});
  return x;
};
const empty=(days=1)=>{
  const zeros=()=>Array.from({length:days*24},()=>({load:0,wind:0,pv:0}));
  return {start:data.first,days,a:zeros(),b:zeros()};
};
function balance(s,x){
  let last={a:s.days[0].beginA,b:s.days[0].beginB};
  assert.ok(s.error<1e-5);
  for(const {a,b,h} of s.rows){
    near(a.send+b.send,a.receive+b.receive+a.lineLoss+b.lineLoss);
    assert.ok(!(a.send>0&&b.send>0)&&a.send+b.send<=x.limit+1e-7);
    for(const [k,z] of [['a',a],['b',b]]){
      near(z.renew,z.spill+z.direct+z.charge+z.send);
      near(z.load,z.matched+z.initialOut+z.rest);
      near(z.matched,z.direct+z.receive+z.storedGreen);
      near(z.release,z.storedGreen+z.initialOut);
      near(z.begin,last[k]);last[k]=z.end;
      near(z.end,z.begin+z.charge-z.release-z.batLoss);
      assert.ok(z.rest>=z.floor-1e-7&&z.spill>=-1e-7&&z.end>=0);
      assert.ok(z.end<=x[k].power*x[k].hours+1e-7&&z.end>=z.unknown-1e-7);
      assert.ok(!(z.charge&&z.release)&&z.charge+z.release<=x[k].power+1e-7);
      if(h<18||h>=22)near(z.release,0);
    }
  }
  const t=s.total;
  near(t.renew+s.initial,t.spill+t.batLoss+t.lineLoss+t.matched+t.initialOut+s.final,1e-5);
}

// 全天电量相同，改变用电时刻或储能效率，匹配比例随之改变。
for(const [late,power,eff,expected] of [[false,0,100,100],[true,0,100,0],[true,1,100,100],[true,1,90,90]]){
  const s=M.example(data,late,power,eff);
  near(s.match,expected);near(s.total.renew,1);near(s.total.load,1);
}
assert.equal(M.run(empty(),config()).match,null);
assert.equal(M.run(empty(),config()).absorption,null);

// 第一天用完期初库存，第二天没有风光回充，同一台储能不能再次放出 8。
{
  const x=config(),i=empty(2);
  Object.assign(x.a,{power:2,hours:4,initial:100});
  i.a.forEach(v=>v.load=10);
  const s=M.run(i,x);
  balance(s,x);near(M.continuity(s.days).longest,1);near(M.continuity(s.days,'b').longest,2);
  near(s.days[0].a.release,8);near(s.days[1].a.release,0);
  near(s.total.initialOut,8);near(s.total.matched,0);near(s.final,0);
  // 前一晚 23 时的剩余电量可留给次日晚峰。只准午间充电后不能留存。
  x.a.initial=0;i.a[23].wind=12;
  const w=M.run(i,x);balance(w,x);
  near(w.days[0].end,2);near(w.days[1].begin,2);near(w.days[1].a.storedGreen,2);
  near(w.rows[24+18].a.release,.5);
  x.release='first';near(M.run(i,x).rows[24+18].a.release,2);
  x.fill='noon';near(M.run(i,x).total.charge,0);
  x.a.initial=25;x.eff=81;i.a[12].pv=12;
  const mix=M.run(i,x);balance(mix,x);
  near(mix.total.initialOut,1.8);near(mix.total.storedGreen,1.62);
  near(mix.total.matched,mix.total.direct+1.62);
}

// 送出 5、受入 4.5。受端空间仅 0.9 时送出上限为 1。两种优先次序不可重复利用同一份余电。
{
  const x=config(),i=empty();
  Object.assign(x,{limit:5,loss:10,direction:'ab'});
  i.a[12].pv=6;i.b[12].load=10;i.a[18].load=4;
  x.a.power=4;
  const v=M.run(i,x,'transfer');balance(v,x);
  near(v.total.send,5);near(v.total.receive,4.5);near(v.total.lineLoss,.5);
  // 只有 18 时有负荷。均分会留存 3，选前段优先后才可当晚全部放出。
  const even=M.run(i,x);near(even.total.matched,2.8);near(even.finalGreen,3);
  x.release='first';
  const y=M.compare(i,x);
  near(y.set.both.total.charge,4);near(y.set.both.total.send,2);
  near(y.set.other.total.charge,1);near(y.set.other.total.send,5);
  near(y.set.both.total.matched,5.8);near(y.set.other.total.matched,5.5);
  x.strategy='tie';near(M.run(i,x).total.matched,5.5);
  x.b.floor=91;near(M.run(i,x).total.send,1);
  x.b.floor=100;near(M.run(i,x).total.send,0);
  x.b.floor=0;x.direction='ba';near(M.run(i,x).total.send,0);
  [i.a,i.b]=[i.b,i.a];near(M.run(i,x).b.send,5);
  x.tieWindow='night';near(M.run(i,x).b.send,0);
  x.tieWindow='noon';near(M.run(i,x).b.send,5);
  x.limit=0;near(M.run(i,x).total.send,0);
}

// 文件输入、单位、日期与单省模式。错列、缺值、重复小时、闰日错误都应中止。
{
  const x=config(),raw=UI.toCSV(UI.template()),pair=M.parse(raw);
  assert.equal(pair.single,false);near(pair.a[0].load,100);near(M.parse(raw,.1).a[0].load,10);
  const one=UI.toCSV(UI.template().map(r=>r.slice(0,4))),i=M.parse(one);
  assert.ok(i.single);x.b.power=10;x.b.initial=100;
  const y=M.compare(i,x);near(y.set.both.initial,0);near(y.set.both.total.send,0);
  assert.deepEqual(Object.keys(y.set),['none','both']);
  for(const v of [UI.toCSV(UI.csv(y,x,i,true)),UI.report(y,x,i,'a',0,true)]){
    assert.ok(v.includes('加装本地储能')&&!/仅增互济|先储后送|先送后储|NaN|undefined/.test(v));
  }
  for(const text of [raw.split('\n').slice(0,-1).join('\n'),raw.replace('03:00','02:00'),
      raw.replace('01:00','01:30'),raw.replace('"100"','""'),raw.replace('"15"','"-1"'),
      raw.replace('"15",',''),raw.replaceAll('2025-04-01','2025-02-29')])assert.throws(()=>M.parse(text));
  assert.throws(()=>M.parse(raw,2));
  assert.throws(()=>M.run({...i,b:[]},x));
  assert.throws(()=>M.validate({...x,limit:-1}));
  assert.throws(()=>M.validate({...x,eff:0}));
  assert.throws(()=>M.validate({...x,loss:100}));
  assert.throws(()=>M.series(data,{...x,start:data.last,days:2}));
  assert.throws(()=>M.series(data,{...x,b:x.a}));
  assert.throws(()=>M.series(data,{...x,a:{...x.a,sea:1}}));
  assert.ok(!/rawHourlyMatch|hourlyCfePct|hourly_cfe_pct/.test(read('batch7-advanced-tools.js')));
}

// 五省区全年曲线的时间标签、风电结构、年用电和小时电量平衡。
{
  const ids=Object.keys(data.regions);
  assert.equal(ids.length,5);
  for(const [j,id] of ids.entries()){
    const x=M.defaults(data);
    x.a=M.zone(data,id);x.b=M.zone(data,ids[(j+1)%ids.length]);
    x.start=data.first;x.days=365;x.a.initial=23;x.b.initial=70;
    if(data.regions[id].sea)x.a.sea=30;
    const i=M.series(data,x);
    assert.equal(i.a.length,8760);near(M.sum(i.a,'load'),data.regions[id].annual*10000,1e-5);
    const s=M.run(i,x);balance(s,x);
    assert.equal(s.days[59].day,'2024-02-29');assert.equal(s.days.at(-1).day,data.last);
  }
  const x=M.defaults(data),i=M.series(data,x),y=M.compare(i,x);
  for(const mode of Object.keys(M.presets))balance(M.run(i,x,mode),x);
  near(y.avoided,12726.4753,.0001);near(y.noon,6554.6439,.0001);near(y.extra,11861.8156,.0001);
  near(y.set.both.total.lateOut-y.set.other.total.lateOut,1798.2535,.0001);
  near(y.set.other.total.matched-y.set.both.total.matched,274.0695,.0001);
  const july=M.series(data,{...x,start:'2024-07-01'}),s=M.run(july,x);
  const stats=M.continuity(s.days);
  near(stats.longest,2);near(stats.released,3);near(stats.charged,3);near(stats.smallest,0);
  near(M.continuity(s.days,'b').released,0);near(M.continuity(s.days,'a').largest,89.7231,.0001);
  assert.equal(UI.csv(y,x,i,false).filter(r=>r.length===23).length,337);
  assert.ok(UI.report(y,x,i,'a',0,false).includes('18.03%'));
}
console.log('风光匹配复验通过 · 5 省区 × 8760 小时、跨日库存、期初来源、互济、四列和七列导入及导出。');
