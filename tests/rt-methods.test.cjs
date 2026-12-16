'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const file = require.resolve('../rt-methods.js');
const methods = require(file);
const levels = ['world', 'nation', 'region', 'industry', 'company', 'people', 'custom'];

test('通用研究方法的编号与名称对应，浏览器和 CommonJS 独立加载结果一致', () => {
  const names = ['文献综述','政策文本分析','半结构化访谈','比较案例研究','过程追踪',
    '实地观察','德尔菲法','焦点小组','历史制度分析','问卷调查'];
  assert.equal(globalThis.RTMethods, methods);
  assert.deepEqual(methods.map(m => [m.id, m.name]), names.map((name, i) =>
    ['m' + String(i + 1).padStart(2, '0'), name]));
  const scope = Object.create(null);
  const code = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(code, /<\/script/i);
  vm.runInNewContext(code, scope);
  assert.deepEqual(Object.keys(scope), ['RTMethods']);
  assert.deepEqual(JSON.parse(JSON.stringify(scope.RTMethods)), methods);
});

test('方法条目包含独立的应用场景、三个操作步骤、取证清单和判断边界', () => {
  const used = new Set();
  for (const m of methods) {
    assert.match(m.question, /？$/, m.id);
    assert.ok(m.intro.length >= 35 && m.intro.length <= 80, m.id);
    assert.ok(m.example.length >= 60 && m.example.length <= 110, m.id);
    assert.ok(m.limit.length >= 14 && m.limit.length <= 60, m.id);
    assert.equal(m.steps.length, 3, m.id);
    assert.ok(m.evidence.length >= 2 && m.tags.length >= 2, m.id);
    for (const list of [m.steps, m.tags, m.evidence, m.levels]) {
      assert.ok(list.length && list.every(v => typeof v === 'string' && v.trim()), m.id);
      assert.equal(list.length, new Set(list).size, m.id);
    }
    for (const s of [m.question, m.intro, m.example, ...m.steps, m.limit]) {
      assert.ok(!used.has(s), m.id);
      used.add(s);
    }
  }
  assert.deepEqual(new Set(methods.map(m => m.group)), new Set(['文献与文本', '调查研究', '案例与机制']));
  assert.deepEqual(new Set(methods.flatMap(m => m.levels)), new Set(levels));
  assert.ok(methods.find(m => m.id === 'm02').tags.includes('内容分析'));
});

test('方法出处可作为具名网页链接，未附加跟踪参数或凭据', () => {
  for (const m of methods) {
    assert.ok(m.refs.length, m.id);
    for (const pair of m.refs) {
      assert.equal(pair.length, 2, m.id);
      const [label, link] = pair;
      const url = new URL(link);
      assert.ok(label.trim().length > 8, m.id);
      assert.equal(url.protocol, 'https:', m.id);
      assert.ok(url.hostname && url.pathname.length > 1, m.id);
      assert.equal(url.username + url.password + url.search, '', m.id);
    }
  }
});
