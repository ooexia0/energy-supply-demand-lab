'use strict';
// node --test tests/test_fuel_security.cjs
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {scenario, calculate, csv} = require('../fuel-security.js');
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} != ${expected}`);
const run = input => calculate(input).balance;
function simple(hours = 3) {
  const s = scenario('price');
  s.hours = hours;
  s.rows = Array.from({length: hours}, () => ({load: 100, base: 0, imports: 0, flow: 19, headroom: 100, coal: 0, response: 0, reserve: 0}));
  return s;
}

test('只反算：万千瓦、小时、立方米/千瓦时直接换算为万立方米；目标不冒充负荷', () => {
  const s = scenario('blank');
  assert.deepEqual(calculate(s).threshold, {hourly: 19, total: 57});
  assert.equal(run(s), null);
  Object.assign(s, {target: 50, hours: 2, gasUse: 0.2});
  assert.deepEqual(calculate(s).threshold, {hourly: 10, total: 20});
  const p = simple();
  p.target = 0;
  assert.equal(calculate(p).threshold.total, 0);
  close(run(p).rows[0].gas, 100);
});

test('气量、受电等缺项不能按零出具平衡结果，保留已知输入和反算门槛', () => {
  for (const key of ['volume', 'power', 'duration', 'efficiency', 'flow', 'headroom', 'imports', 'base', 'response', 'coal', 'reserve', 'load']) {
    for (const absent of [null, undefined, '', '  ']) {
      const s = simple();
      (key in s ? s : s.rows[1])[key] = absent;
      const report = calculate(s);
      assert.equal(report.balance, null, key);
      assert.equal(report.threshold.total, 57);
      assert.ok(report.missing.length);
    }
  }
  const s = simple();
  s.rows.splice(1, 1);
  assert.equal(run(s), null);
});

test('非法参数与负数不截成零，不允许无效气耗、非整小时、超范围效率', () => {
  for (const [key, value] of [['gasUse', 0], ['hours', 1.1], ['hours', 7], ['hours', 0], ['target', -1], ['volume', Infinity], ['power', false], ['duration', -1], ['efficiency', 101], ['efficiency', 0], ['flow', '19万方'], ['headroom', NaN], ['base', -1]]) {
    const s = simple();
    (key in s ? s : s.rows[0])[key] = value;
    const r = calculate(s);
    assert.ok(r.invalid.length, key);
    assert.equal(r.balance, null);
  }
});

test('总量充足但单小时断供、机组不可用，均不能连续顶峰；其余小时仍可增发', () => {
  for (const field of ['flow', 'headroom']) {
    const s = simple();
    s.rows[1][field] = 0;
    const b = run(s);
    assert.equal(b.firm, 0);
    assert.deepEqual(b.rows.map(row => row.gas), [100, 0, 100]);
    assert.deepEqual(b.rows.map(row => row.unmet), [0, 90, 0]);
  }
  const s = simple();
  s.rows[2].headroom = 72;
  close(run(s).firm, 72);
  s.rows[2].headroom = 100;
  s.volume = 28.5;
  close(run(s).firm, 50);
  for (const row of run(s).rows) close(row.gas, 50);
});

test('三种假设只变动申明的供气与受电条件，原始值不被改写', () => {
  const p = scenario('price'), g = scenario('gas'), j = scenario('joint');
  const original = JSON.stringify(j);
  for (const [input, firm, peak, reserve] of [[p, 100, 0, 0], [g, 60, 15, 10], [j, 60, 45, 10]]) {
    const b = run(input);
    close(b.firm, firm);
    close(b.peak, peak);
    close(b.reservePeak, reserve);
    close(b.energy, peak);
  }
  assert.equal(JSON.stringify(j), original);
  assert.equal(g.rows[1].imports - j.rows[1].imports, 30);
  close(run(j).rows[1].net - run(g).rows[1].net, 30);
  j.rows[1].imports = g.rows[1].imports;
  assert.deepEqual(run(j), run(g));
});

test('供气为零时仅按未计入基础供给的煤电、响应和可用储能各抵一次，备用分列', () => {
  const s = simple();
  Object.assign(s, {volume: '0', power: 20, duration: 1.5});
  for (const r of s.rows) Object.assign(r, {base: 30, imports: 20, coal: 15, response: 5, reserve: 8});
  const b = run(s);
  assert.equal(b.firm, 0);
  assert.deepEqual(b.rows.map(r => r.discharge), [20, 10, 0]);
  assert.deepEqual(b.rows.map(r => r.unmet), [10, 20, 30]);
  assert.deepEqual(b.rows.map(r => r.reserveUnmet), [8, 8, 8]);
  assert.equal(b.energy, 60);
  s.rows[0].coal = 60;
  const a = run(s).rows[0];
  assert.equal(a.coalUsed, 50);
  assert.equal(a.drUsed + a.discharge + a.unmet + a.reserveUnmet, 0);
});

test('回充只取留足备用后的富余，计及效率、功率、剩余容量，不与放电重叠或重复扣减', () => {
  const s = simple();
  Object.assign(s, {volume: 0, power: 20, duration: 1, efficiency: 80, recharge: true});
  Object.assign(s.rows[1], {base: 110, imports: 10, reserve: 5});
  const b = run(s);
  assert.deepEqual(b.rows.map(r => r.charge), [0, 15, 0]);
  assert.deepEqual(b.rows.map(r => r.discharge), [20, 0, 12]);
  assert.deepEqual(b.rows.map(r => r.soc), [0, 12, 0]);
  assert.equal(b.rows[1].reserveUnmet, 0);
  assert.equal(b.restore, 25);
  s.recharge = false;
  assert.equal(run(s).rows[2].discharge, 0);
  s.recharge = true;
  s.rows[1].base = 300;
  assert.equal(run(s).rows[1].charge, 20);
  s.rows[0].load = 4;
  assert.equal(run(s).rows[1].charge, 5);
  assert.equal(run(s).rows[1].soc, 20);
});

test('先保负荷再校备用，有限气量不重复抵用；无储能可显式填零', () => {
  const s = simple(2);
  Object.assign(s, {power: 0, duration: null, efficiency: null, volume: 19});
  Object.assign(s.rows[0], {coal: 100, reserve: 10});
  const b = run(s);
  assert.equal(b.energy, 0);
  assert.equal(b.rows[0].reserveUnmet, 10);
  assert.equal(b.rows[1].gas, 100);
  for (const r of s.rows) Object.assign(r, {load: 90, coal: 0, reserve: 10});
  s.volume = 36.1;
  const a = run(s);
  close(a.reservePeak, 5);
  close(a.rows.reduce((v, r) => v + (r.gas + r.gasReserve) * s.gasUse, 0), s.volume);
});

test('相同气量下气耗越高，连续增发上限越低；降低受电只改变电力条件', () => {
  const s = simple();
  s.gasUse = 0.20;
  close(run(s).firm, 95);
  assert.equal(calculate(s).threshold.total, 60);
  s.rows[0].imports = 100;
  close(run(s).firm, 95);
  assert.equal(run(s).rows[0].gas, 0);
  s.gasUse = 0.19;
  close(run(s).firm, 100);
});

test('逐时平衡、储能、气量、流量和备用约束在不同长度及组合下同时成立', () => {
  for (let n = 1; n <= 36; n++) {
    const s = simple(n % 6 + 1);
    Object.assign(s, {power: n * 2, volume: n * 1.7, duration: 0.8, recharge: true});
    s.rows.forEach((row, i) => Object.assign(row, {load: (i + n) % 3 ? 160 : 40, base: 70, imports: n % 8,
      headroom: i * 17, flow: (n + i) % 16, coal: i * 2, response: n % 12, reserve: 8}));
    const b = run(s);
    let soc = s.power * s.duration, used = 0;
    b.rows.forEach((r, i) => {
      const h = s.rows[i];
      close(r.gas + r.coalUsed + r.drUsed + r.discharge + r.unmet, Math.max(0, h.load - h.base - h.imports));
      close(r.reserveUnmet, Math.max(0, h.reserve - Math.max(0, h.base + h.imports - h.load) + r.charge - h.coal + r.coalUsed - r.gasReserve));
      assert.ok(r.gas + r.gasReserve <= Math.min(h.headroom, h.flow / s.gasUse) + 1e-8);
      used += (r.gas + r.gasReserve) * s.gasUse;
      assert.ok(r.coalUsed <= h.coal && r.drUsed <= h.response && r.discharge * r.charge === 0);
      soc += r.charge * s.efficiency / 100 - r.discharge;
      close(soc, r.soc);
      assert.ok(r.soc >= 0 && r.soc <= s.power * s.duration);
    });
    assert.ok(used <= s.volume + 1e-8);
  }
});

test('CSV 单位与逐时输入可复算，缺受电留空、零气量保留，整段不输出待补数值', () => {
  const s = scenario('joint');
  const parse = () => {
    const [header, ...rows] = csv(calculate(s), 'joint').split('\r\n').map(line => line.split(','));
    assert.equal(rows.length, 3);
    assert.ok(rows.every(row => row.length === header.length));
    return Object.fromEntries(header.map((k, i) => [k, rows[1][i]]));
  };
  const r = parse();
  assert.equal(r['时段'], '19—20时');
  assert.equal(r['净受电（万千瓦）'], '2970');
  assert.equal(r['每小时需气（万立方米/小时）'], '19');
  assert.equal(r['整段需气（万立方米）'], '57');
  assert.equal(r['负荷待补（万千瓦）'], '45');
  assert.equal(r['整段负荷待补电量（万千瓦时）'], '45');
  s.rows[1].imports = ''; s.volume = 0;
  const partial = parse();
  assert.equal(partial['净受电（万千瓦）'], '');
  assert.equal(partial['整段可增供气量（万立方米）'], '0');
  assert.equal(partial['负荷待补（万千瓦）'], '');
  assert.equal(partial['整段需气（万立方米）'], '57');
  assert.match(partial['核算范围'], /19—20时净受电/);
});

test('挂载、切换、清空、恢复、改变时长和下载均使用当前实例；无需网络和持久存储', async () => {
  const code = require('node:fs').readFileSync(require.resolve('../fuel-security.js'), 'utf8');
  const window = {}, blobs = [];
  let clicks = 0, releases = 0;
  require('node:vm').runInNewContext(code, {window, Blob,
    URL: {createObjectURL(b) { blobs.push(b); return 'blob:test'; }, revokeObjectURL() { releases++; }},
    document: {createElement() { return {click() { clicks++; }, remove() {}}; }, body: {appendChild() {}}}, setTimeout(fn) { fn(); }});
  function widget(options) {
    const node = (dataset = {}) => ({dataset, validity: {}, addEventListener(type, fn) { this[type] = fn; }, setAttribute(k, v) { this[k] = v; }});
    const root = node(), controls = new Map();
    const host = {querySelector(selector) { assert.equal(selector, '.fuel-security'); return root; }};
    root.querySelectorAll = selector => {
      const key = selector.slice(1, -1);
      if (controls.has(key)) return controls.get(key);
      const nodes = [...host.innerHTML.matchAll(new RegExp(`<[^>]* ${key}(?=[ =>])[^>]*>`, 'g'))].map(([tag]) => {
        const data = {};
        for (const [, attr, value] of tag.matchAll(/data-fs-(\w+)(?:="([^"]*)")?/g)) data['fs' + attr[0].toUpperCase() + attr.slice(1)] = value ?? '';
        return node(data);
      });
      assert.ok(nodes.length, key);
      controls.set(key, nodes);
      return nodes;
    };
    root.querySelector = sel => root.querySelectorAll(sel)[0];
    window.LabFuelSecurity.mount(host, options);
    const list = key => root.querySelectorAll(`[data-fs-${key}]`);
    const get = key => list(key)[0];
    const set = (key, value, hour) => {
      const target = list('field').find(n => n.dataset.fsField === key && n.dataset.fsHour == hour);
      target.value = value;
      root.input({target});
    };
    const choose = id => list('scenario').find(n => n.dataset.fsScenario === id).click();
    assert.equal((host.innerHTML.match(/aria-label="[^"<>]+"/g) || []).length >= list('field').length, true);
    return {list, get, set, choose};
  }
  const w = widget(), other = widget({scenario: 'price', gasUse: 0.2});
  assert.match(w.get('threshold').innerHTML, /19 万立方米.*57 万立方米/);
  assert.match(other.get('threshold').innerHTML, /20 万立方米.*60 万立方米/);
  assert.equal(w.get('results').innerHTML, '');
  w.choose('joint');
  assert.match(w.get('summary').innerHTML, /45 万千瓦/);
  assert.match(w.get('results').innerHTML, /data-fs-chart.*|data-fs-table/);
  w.set('imports', '', 1);
  assert.equal(w.get('results').innerHTML, '');
  assert.match(w.get('summary').innerHTML, /19—20时净受电/);
  w.set('imports', '3000', 1);
  assert.match(w.get('summary').innerHTML, /15 万千瓦/);
  w.set('hours', '4');
  assert.equal(w.list('row').filter(r => !r.hidden).length, 4);
  assert.equal(w.get('results').innerHTML, '');
  w.set('hours', '3');
  w.get('csv').click();
  assert.equal(clicks, 1); assert.equal(releases, 1);
  assert.match(await blobs[0].text(), /自设条件,逐时条件测算,19—20时/);
  w.choose('blank');
  assert.equal(w.get('results').innerHTML, '');
  assert.match(other.get('results').innerHTML, /data-fs-table/);
});
