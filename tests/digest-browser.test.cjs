const test=require('node:test'),assert=require('node:assert/strict');
const browser=require('../digest-browser.js'), {focusItems,changes}=require('../dynamic-tracking.js');
const digest=require('../data/chunks/digest.json'),{days}=digest;
const fixtures=days.filter(d=>d.date<='2026-12-20');
const items=fixtures.flatMap(d=>d.items);
const full={topic:'',tag:'',month:'',year:'',stage:'',q:'',themes:[],region:'',from:'',to:''};
const count=(extra={},scope=fixtures)=>browser.select(scope,{...full,...extra}).reduce((n,d)=>n+d.items.length,0);

test('专题、原词、工程阶段和工程快捷筛选分别核对',()=>{
  const topic='aidc-power-2026',tag='算力与AI用电';
  assert.equal(count({topic}),items.filter(t=>t.hotspot===topic).length);
  assert.equal(count({tag,topic}),items.filter(t=>t.hotspot===topic&&t.topics.includes(tag)).length);
  assert.equal(count({stage:'ALL_ENG'}),items.filter(t=>!!t.projectStage).length);
  if(items.length===321){
    assert.equal(count({topic}),41);assert.equal(count({tag,topic}),22);
    assert.equal(count({tag:'电力工程'}),42);assert.equal(count({stage:'ALL_ENG'}),38);
    assert.equal(focusItems({days:fixtures},'supply').length,43);
    assert.equal(focusItems({days:fixtures},'market').length,108);
  }
});
test('原词不变，多主题取并集，与地区及收录区间取交集',()=>{
  const example=[{date:'2026-12-03',items:[
    {title:'A',region:'广东省',topics:['算电协同','电力供需']},
    {title:'B',region:'广东·西藏',topics:['电力供需']},
    {title:'C',region:'南方区域',topics:['算力与AI用电']},
    {title:'D',topics:['南方区域','新题材']},
    {title:'E',region:'全国',topics:[]}
  ]}];
  const themes=['电力供需与保供','算力与数字用能'];
  assert.equal(count({themes},example),3);
  assert.equal(count({themes,region:'广东'},example),2);
  assert.equal(count({region:'南方区域'},example),1);
  assert.equal(count({tag:'南方区域',region:'南方区域'},example),0);
  assert.equal(count({region:'未标明'},example),1);
  assert.equal(count({from:'2026-12-03',to:'2026-12-03'},example),5);
  assert.equal(count({to:'2026-12-02'},example),0);
  assert.equal(count({from:'2026-12-04'},example),0);
  assert.equal(count({tag:'新题材'},example),1);
  assert.equal(count(),items.length);
  assert.equal(browser.themes.length,9);
  if(items.length===321){
    assert.equal(count({themes:browser.themes}),321);
    assert.equal(count({region:'广东'}),5);
    assert.equal(count({region:'未标明'}),20);
    assert.equal(count({region:'南方区域',tag:'南方区域'}),14);
  }
  assert.equal(example[0].items[0].region,'广东省');
});
test('地域检索只缩写实际省区市名称，保留东北三省等集合称谓',()=>{
  const sample=[{date:'2026-12-20',items:['东北三省','内蒙古自治区','北京市','广西壮族自治区','广东省','南方五省区'].map(region=>({region}))}];
  for(const region of ['东北三省','内蒙古','北京','广西','广东','南方五省区'])assert.equal(count({region},sample),1,region);
  assert.equal(count({region:'东北三'},sample),0);
});
test('按照上次起报日之后的披露统计，新事件与补充来源分列',()=>{
  const data=require('../data/tracking/projects.json');
  const rows=changes(data,'2026-11-20','2026-12-20');
  if(data.asOf==='2026-12-19'){
    assert.equal(rows.length,2);
    assert.deepEqual(rows.map(x=>[x.published,x.extra]),[['2026-12-07',false],['2026-12-01',true]]);
  }
});
