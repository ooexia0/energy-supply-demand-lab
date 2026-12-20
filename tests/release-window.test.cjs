const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const root = require('node:path').resolve(__dirname, '..');
const file = root + '/release-window.js';
const api = fs.existsSync(file) ? require(file) : {};
const days = require('../data/chunks/digest.json').days;
const day = {date:'2026-12-20',items:[{sources:[
  {date:'2026-12-19 21:09',publisher:'国家能源局',url:'https://www.nea.gov.cn/month',title:'2026年11月份全社会用电量同比增长4.3%'},
  {date:'2026-12-01',publisher:'其他机构',title:'2027年1月份全社会用电量预计增长'}
]}]};

test('全国用电通报按统计月识别，公开与收录分列，记录本身不可变',()=>{
  assert.equal(typeof api.latestNotice, 'function');
  const view=api.latestNotice([day],'latest');
  assert.equal(view.period,'2026-11');
  assert.equal(view.published,'2026-12-19');
  assert.equal(view.collected,'2026-12-20');
  assert.equal(api.latestNotice([day],'2026-12-19'),null);
  assert.equal(api.latestNotice([day],'base'),null);
  assert.equal(api.latestNotice([{...day,date:'2026-12-10'}],'2026-12-15'),null);
  assert.equal(api.latestNotice([day],'2026-12-20').period,'2026-11');
  if (days.some(d=>d.date==='2026-12-20')) assert.equal(api.latestNotice(days,'2026-12-20')?.period,'2026-11');
});

test('媒体预测、缺日期、累计表述和不安全地址均不充当国家能源局单月通报',()=>{
  assert.equal(typeof api.latestNotice, 'function');
  for(const patch of [{publisher:'媒体'},{date:''},{url:'javascript:1'},{title:'2026年1—11月份全社会用电量同比增长'},{title:'2026年11月全社会用电量预计增长'},{url:'https://www.nea.gov.cn.example.org/'}]){
    const it={sources:[{...day.items[0].sources[0],...patch}]};
    assert.equal(api.latestNotice([{...day,items:[it]}],'latest'),null);
  }
});
