const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const R = require('../monthly-register.js');
const F = require('../rolling-forecast.js');
const root = path.resolve(__dirname,'..','data','forecast');
const src = Object.fromEntries(['monthly','national','climate','industry','cities','project','sector']
  .map(key=>[key,require(path.join(root,key+'-study.json'))]));
const events = R.decode(fs.readFileSync(path.join(root,'monthly-updates.csv'),'utf8'),src);

test('国家能源局单月、累计和四分项在公开日生效，五省区进度独立',()=>{
  const old = R.load(src,events,'2026-12-18');
  const now = R.load(src,events,'2026-12-19');
  assert.equal(old.areas.cn.asOf,'2026-10');
  assert.equal(now.areas.cn.asOf,'2026-11');
  assert.equal(now.common,old.common);
  assert.equal(R.load(src,events,'base').areas.cn.asOf,'2026-10');
  const obs = now.areas.cn.map.get('2026-11');
  assert.deepEqual([obs.actual,obs.ytd,obs.gap],[8720,98162,0]);
  assert.equal(obs.origin,'https://www.nea.gov.cn/20261219/e8a65c880f0d4788b346a5f23eb93fe9/c.html');
  assert.deepEqual(now.areas.cn.parts.find(p=>p.ym==='2026-11').values,[115,5767,1714,1124]);
  assert.equal(F.totals(old,'cn').rows[0].ym,'2026-11');
  assert.equal(F.totals(now,'cn').rows[0].ym,'2026-12');
  assert.equal(F.totals(now,'cn').ytd,98162);
  assert.equal(F.totals(now,'sum').current,F.totals(old,'sum').current);
  const backtest = F.playback(src,events,'2026-12-19','cn').find(x=>x.ym==='2026-11');
  assert.equal(backtest.actual,8720);
  assert.equal(backtest.value,F.totals(old,'cn').rows[0].value);
});

test('公开当天以已登记的原文为准，动态收录日不能提前显示，个人补录不能冒充已登记实绩',()=>{
  const {noticeFor}=require('../release-window.js');
  const row=events.find(r=>r.kind==='用电'&&r.ym==='2026-11'&&r.id==='cn');
  const day={date:'2026-12-20',items:[{sources:[{url:row.origin,publisher:'国家能源局',
      date:'2026-12-19',title:'2026年11月份全社会用电量同比增长4.3%'}]}]};
  const get=edition=>noticeFor([day],R.load(src,events,edition),events);
  assert.equal(get('base'),null);
  assert.equal(get('2026-12-18').period,'2026-10');
  const released=get('2026-12-19');
  assert.deepEqual([released.period,released.url,released.published,released.collected,released.registered],
                   ['2026-11',row.origin,'2026-12-19','',true]);
  assert.equal(get('latest').collected,'2026-12-20');
  assert.equal(noticeFor([],R.load(src,events,'latest'),events).url,row.origin);
  assert.equal(noticeFor([],R.load(src,events,'latest'),[]),null);
  assert.equal(noticeFor([day],R.load(src,events,'latest'),[]).registered,false);
});
