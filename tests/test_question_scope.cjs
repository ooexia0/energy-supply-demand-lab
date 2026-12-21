'use strict';
// Frozen against the second-pilot public corpus (2026-12-13). These are scripted
// retrieval/transport regressions, not a blind review or a model quality score.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const corpus = JSON.parse(read('assets/public-data/rag-corpus.json'));
const questions = [];
function group(id, route, check, ...queries) {
  for (const q of queries) questions.push({q, id, route, check});
}
const absent = 'scope:unavailable';
const reject = (route, check, ...queries) => group(absent, route, check, ...queries);
const south = '#econ/south', econ = '#econ', oil = '#hotspot/hormuz-2026', gas = '#tools/fuel';
const coal = '#knowledge/mechanisms-MECH-07';
const period = /同口径|统计期|范围|分开/;
const cause = /因果|归因|原因|导致/;

group('econ:south5', south, /当月.*3\/5.*云南、贵州.*不能计算.*广东.*广西.*海南/,
  '南方五省区2026年10月全社会用电量同比多少？',
  '２０２６年１０月，南方五省的用电增长是多少？',
  '2026年十月南方5省区用电，当月，不要累计',
  '南方五省区10月有哪几个省有直接用电记录？云南能用差分补上吗？');
group('econ:south5:ytd', south, /累计.*经营区.*全国.*个百分点.*不是五省区加总.*贵州待补.*来源/,
  '南方电网经营区2026年1月至10月用电同比比全国高多少？',
  '2026年前十个月南网经营区用电增速？',
  '南方经营区2026年一至十月全社会用电同比',
  '南方五省区１０月用电，只要累计，不要当月',
  '2026年前10个月南方电网经营区全社会用电增速是五省区加总吗？');
group('econ:south5', south, /3\/5.*不能计算.*累计.*经营区.*不是五省区加总.*来源/,
  '2026年10月南方五省区用电量当月和累计分别增长多少？');
group('comparison:TREND-CHN-DEMAND', '#trends/CHN-demand', /基本同步.*南方电网.*国家能源局.*不能由此推断/,
  '十四五期间南方五省区用电增长是不是明显高于全国？',
  '2020年至2025年，南方五省区与全国全社会用电年均增速对比');
reject(south, period,
  '2026年10月南网经营区单月全社会用电量同比',
  '2026年1—10月南方五省区加总的实际累计用电量，不要经营区口径',
  '南方五省区2026年9至10月用电量增长多少？',
  '南方五省区2026年10月和11月用电同比',
  '南方经营区2025年十月累计用电同比',
  '南方电网经营区2026年1—10月居民用电同比',
  '南方五省区2026年10月工业增加值和全社会用电同比',
  '南方五省区2026年10月全社会用电和规上发电量同比',
  '2026年10月南方五省区互联网数据服务用电增速',
  '2026年10月南方五省区用电预测是不是实绩？');
reject(south, cause,
  '十四五南方五省区用电增长是否由产业转移导致？',
  '前十个月南方经营区用电增长，能否证明是产业政策拉动？');

group('econ:internet:2026-10', econ, /10月当月.*全国.*同比.*不等于全部算力.*国家能源局原文/,
  '2026年10月全国互联网数据服务用电量同比',
  '2026/10互联网数据服务用电，当月，不看累计',
  '互联网数据服务用电十月当月增速是全部算力用电增速吗？');
group('econ:internet:2026-01_09', econ, /1—9月累计.*全国.*同比.*国家能源局原文/,
  '全国互联网数据服务前九个月用电增长多少？',
  '2026年前三季度互联网数据服务用电同比',
  '2026年1月到9月互联网数据服务用电累计');
group('econ:internet:2026-01_10', econ, /1—10月累计.*全国.*同比.*国家能源局原文/,
  '2026年一到十月互联网数据服务用电同比',
  '互联网数据服务2026年10月累计用电量，不要单月');
group('econ:internet:2026-10', econ, /10月当月.*国家能源局原文.*1—10月累计.*国家能源局原文/,
  '2026年10月互联网数据服务用电单月及累计同比');
group('econ:internet:2026-11', econ, /11月当月.*全国.*97亿千瓦时.*36\.3%.*国家能源局原文/,
  '2026年11月互联网数据服务用电增速');
group('econ:internet:2026-01_11', econ, /1—11月累计.*989亿千瓦时.*40\.3%.*国家能源局原文/,
  '2026年1—11月全国互联网数据服务用电同比');
reject(econ, period,
  '2025年十月互联网数据服务用电当月同比',
  '2026年9月互联网数据服务用电当月和累计同比',
  '2026年2月至10月互联网数据服务用电累计',
  '2026年12月互联网数据服务用电增速',
  '2026年10月广东互联网数据服务用电同比',
  '2026年10月互联网数据服务与充换电服务用电同比各是多少',
  '2026年1—10月互联网数据服务用电量和原油进口量同比',
  '2026年10月互联网数据服务用电环比变化',
  '互联网数据服务用电去年十月累计增速多少？');
reject(econ, cause, '2026年10月互联网数据服务用电增长是否由人工智能带动？');

group('hotspot:oil:2026-10', oil, /海关总署.*同比下降.*站内月值合计.*待核.*原表/,
  '2026年1—10月中国原油进口总量及同比？',
  '我国2026年前十个月进口了多少原油？',
  '2026年一至十月中国进口原油累计和月值之和为何不同？',
  '10月累计原油进口量，不要当月');
reject(oil, period,
  '2026年10月中国进口原油多少万吨？',
  '2026年1-10月我国自巴西进口原油量',
  '2026年1月到10月印度原油进口同比多少？',
  '2026年前十个月中国原油进口金额、均价和数量',
  '中国2026年1—10月进口原油与天然气同比各多少？',
  '2026年1—10月中国原油进口当月及累计同比',
  '2025年前十个月原油进口量是多少？');
reject(oil, cause, '2026年1—10月原油进口下滑全是海峡封锁导致的吗？');

group('hotspot:gas:peak', gas, /情景算例.*不是广东实际缺口.*每千瓦时耗气.*每小时不低于.*仍不能保证.*净受电/,
  '广东晚高峰气电连续3小时增发100万千瓦需要多少气？',
  '广东晚峰按0.19立方米/千瓦时耗气，增发100万千瓦3小时需要的气量',
  '广东晚峰总气量够，某小时供气不足，能保证连续顶峰吗？');
reject(gas, /供气.*受电|受电.*供气/,
  '广东晚峰气价上涨就一定缺电吗？',
  '广东晚高峰LNG涨价会让成交电价每兆瓦时上涨多少？',
  '广东晚峰实际供气缺口有多大？',
  '广东晚峰增发200万千瓦气电3小时需要多少气？',
  '广东晚峰增发3万千瓦气电100小时需要多少气？',
  '江苏晚高峰增发100万千瓦气电3小时需要多少气？');

group('prov:44', '#demand/cn-44', /2025年全社会用电量.*规上发电量.*发用电统计差额.*非跨省净受入实绩/,
  '广东2025年发用电差额能直接作为净受入量吗？',
  '2025年广东用电量减去规上发电量是多少？',
  '广东省2025年发用电统计差额是不是实际电力缺口？');
group('prov:53', '#demand/cn-53', /统计差额.*-.*非跨省净受入实绩/,
  '2025年云南发用电差额是净外送电量吗？');
reject('#demand/cn-44', /净受入|送受电/,
  '2026年10月广东发用电差额是不是实际净受入？',
  '广东2024年发用电统计差额',
  '广东2025年跨省实际净受入量是多少？');

group('mech:MECH-07', coal, /待人工终审.*公用煤电.*不含燃煤自备.*三次.*114号.*省级/,
  '1501号文煤电容量电费月内三次未达申报出力扣多少？',
  '发改价格〔2023〕1501号适用于自备电厂吗？',
  '1501号煤电考核可以按全国现行统一规则执行吗？',
  '114号文实施后还能直接套用1501号文的煤电考核扣减比例吗？');
group('policy:capacity-114', '#policy/capacity-114', /114号.*符合条件.*独立新型储能.*折算.*适用对象/,
  '发改价格〔2026〕114号储能容量电价适用范围和折算办法');
group('policy:renewable-tariff-136', '#policy/renewable-tariff-136', /136号.*适用对象.*风电、太阳能/,
  '136号文适用于哪些新能源项目？');
reject(coal, /省级|适用/,
  '2026年广东省煤电容量电费现行考核三次未达标实际扣多少？',
  '发改价格〔2025〕1501号煤电考核扣多少？',
  '1501号文和136号文对煤电扣减比例怎么规定？');

// Run the guide itself, with no browser, persisted values, real key or network.
function guide(index = corpus) {
  const nodes = new Map(), posts = [];
  function node(id) {
    if (!nodes.has(id)) nodes.set(id, {
      dataset: {}, style: {}, children: [], classList: {toggle(){}, add(){}, remove(){}},
      appendChild(){}, setAttribute(){}, querySelector: node, querySelectorAll: () => [],
      addEventListener(name, cb) { this[name] = cb; }
    });
    return nodes.get(id);
  }
  const document = {body: node('body'), createElement: node, querySelector: node, addEventListener(){}};
  const window = {location: {hash:'#hotspot/hormuz-2026'}, LabRagCorpus: index};
  const source = read('ai-guide.js').replace('function y(e,t=18){', 'window.rank=y; function y(e,t=18){');
  vm.runInNewContext(source, {window, document, AbortController, fetch: async (url, options) => {
    if (!options) return {ok:false};
    posts.push(options.body);
    return {ok:true, json:async()=>({choices:[{message:{content:'MOCK'}}]})};
  }});
  return {
    posts, rank: q => window.rank(q, 4)[0]?.ch,
    connect() { node('#aig-key-input').value='offline-stub'; return node('#aig-key-save').click(); },
    async ask(q) {
      const body=node('.aig-bot-text'), jump=node('.aig-jump-wrap');
      body.innerHTML=jump.innerHTML=''; node('#aig-input').value=q;
      node('#aig-form').submit({preventDefault(){}});
      await new Promise(resolve => setImmediate(resolve));
      return {text: body.innerHTML.replace(/<[^>]+>/g,''), links: jump.innerHTML};
    }
  };
}

test('固定业务题：问句、首条证据、可见回答与跳转一致；限界问题不外发', async t => {
  const g = guide();
  await g.connect();
  const rank=[], render=[], forwarded=[];
  for (const {q,id,route,check} of questions) {
    const ch = g.rank(q), count = g.posts.length;
    const {text, links} = await g.ask(q);
    if (g.posts.length !== count) forwarded.push(q);
    if (ch?.i!==id || ch?.r!==route || !check.test(ch.b)) rank.push([q,ch?.i]);
    if (!check.test(text) || !links.includes(`href="${route}"`)) render.push(q);
  }
  const refused = questions.filter(r=>r.id===absent).length;
  t.diagnostic(`题目 ${questions.length}，应答 ${questions.length-refused}，应限界 ${refused}；证据错配 ${rank.length}，显示错漏 ${render.length}，触发模拟外发 ${forwarded.length}`);
  assert.deepEqual(rank, []);
  assert.deepEqual(render, []);
  assert.deepEqual(forwarded, []);
});

test('反例：错期正文、重复记录、条件错置及跨对象提问均不以相似片段代答', async () => {
  const row = corpus.chunks.find(c=>c.i==='econ:internet:2026-10');
  const other = corpus.chunks.find(c=>c.i==='econ:internet:2026-01_09');
  for (const chunks of [[row,row], [{...row,b:other.b}], [{...row,b:row.b.replace('全国','广东')} ]]) {
    const g=guide({chunks}); await g.connect();
    assert.equal(g.rank('2026年10月互联网数据服务用电同比')?.i,absent);
  }
  const g=guide(); await g.connect();
  for (const q of ['2026年10月互联网数据服务和全社会用电量同比各多少？',
    '2026年10月1日互联网数据服务用电量', '2026年1—10月全球原油进口量',
    '2026年1—10月德国原油进口量', '2026年1—10月中国原油进口和出口量同比',
    '2026年前十个月南网五省区实际用电量比浙江高多少？',
    '广东晚高峰气电连续四小时增发100万千瓦需多少气？',
    '2026年广东发用电量差值就是跨省净受电吗？', '2026年10月南方五省区用电增长是气温所致吗？']) {
    assert.equal(g.rank(q)?.i,absent,q);
    await g.ask(q);
  }
  assert.equal(g.posts.length,0);
});

test('未接入模型时也显示完整当月与累计出处；普通检索保持可用', async () => {
  const g = guide();
  const {text} = await g.ask('2026年10月互联网数据服务用电当月及累计');
  for (const suffix of ['10','01_10']) assert.ok(text.includes(corpus.chunks.find(c=>c.i==='econ:internet:2026-'+suffix).b));
  await g.connect();
  await g.ask('请说明电力消费弹性的计算方法');
  assert.equal(g.posts.length,1);
});

test('索引不可用、原记录缺失时不得改用相似条目或把问题发给模型', async () => {
  for (const index of [null, {chunks: corpus.chunks.filter(c=>c.i==='nav:architecture')}]) {
    const g=guide(index); await g.connect();
    for (const q of ['2026年10月互联网数据服务用电同比','2025年广东发用电差额','1501号文煤电出力考核']) {
      const {text} = await g.ask(q);
      assert.match(text,/缺少|不足|未找到|未在/);
    }
    assert.equal(g.posts.length,0);
  }
});

test('容量政策补测：区分年度累计全扣、固定成本下限、可靠容量和配储条件，不外发',async()=>{
  const g=guide(); await g.connect();
  for(const [q,re] of [
    ['1501号文规定年内三个月容量电费全扣还保留资格吗？',/自然年.*累计发生三次.*取消.*资格.*1501号.*自2024年1月1日/],
    ['2026年煤电容量电价一定是165元吗？',/330元.*不低于50%.*165元.*并非.*统一/],
    ['114号文件规定政府定价机组也能拿可靠容量补偿吗？',/政府定价.*不予补偿/],
    ['114号容量电价对参与配储的储能有何条件？',/未参与配储.*可给予.*清单/],
    ['新型储能容量电价是否必须给？',/未参与配储.*可给予.*清单/],
    ['114号文未开展用户经济承受能力评估可以给予可靠容量补偿吗？',/未开展.*不得给予/]
  ]){const a=await g.ask(q);assert.match(a.text,re,q);assert.match(a.links,/#policy\/capacity-114|#knowledge\/mechanisms-MECH-07/)}
  assert.equal(g.posts.length,0);
});
test('省级执行、错误年份、错配文号或混入其他对象不能直接引用全国考核阶梯',async()=>{
  const g=guide();await g.connect();const bad=[];
  for(const q of ['广东煤电容量电价2026年每千瓦多少元？','广西独立储能容量电价补偿标准？','今年粤东电厂按1501号实际扣多少？','114号广东煤电容量电价回收比例是多少？',
    '发改价格〔2023〕1501号与发改价格〔2025〕114号煤电扣减规则？','2025年1501号文件煤电考核规定？','1501号文对抽蓄电站如何考核？','1501号文规定风电容量费扣多少？','114号文与1114号文是否相同？']){
    const ch=g.rank(q);const a=await g.ask(q);if(ch?.i!==absent||/发生三次扣减/.test(a.text))bad.push(q);
  }assert.deepEqual(bad,[]);assert.equal(g.posts.length,0);
});
