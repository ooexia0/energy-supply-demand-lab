'use strict';
// node --test tests/test_regional_reconciliation.cjs — actual presets and calculator, no fetch.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const regions = JSON.parse(read('data/forecast/dual-scale-forecast-benchmarks.json')).regionsMidLong;
const listeners = {};
const context = vm.createContext({window: {}, document: {addEventListener(type, fn) { listeners[type] = fn; }}});
// Only the test VM exposes the workbench's private functions.
vm.runInContext(read('batch6-forecast.js').replace('window.LabBatch6Forecast = {',
  'window.LabBatch6Forecast = {computeMidLongTrajectory, presetInputs,'), context);
vm.runInContext(read('regional-reconciliation.js'), context);
const api = context.window.LabBatch6Forecast;
const {reconcile, render} = context.window.LabRegionalReconciliation;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} != ${b}`);
const get = (report, year, key = 'baseline') => report.cases.find(c => c.key === key && c.year === year);
const copy = () => structuredClone(regions);
const lookup = (data, id = 'CSG') => data.find(r => r.id === id);
const wrap = change => ({...api, computeMidLongTrajectory(reg, sp, state) {
  const result = api.computeMidLongTrajectory(reg, sp, state);
  change(reg, result, state);
  return result;
}});

test('独立运行六地各三组预设；两年六项原差额、五项分解和两种最高负荷均可复算', () => {
  const input = copy();
  const calls = new Set();
  const report = reconcile(input.reverse(), wrap((reg, result, state) => {
    calls.add(`${reg.id}/${state.aidc2030}`);
    assert.equal(state.evManaged, true);
    assert.equal(state.dpvAtPeakPct, 2);
    assert.equal(state.extremeTempDeltaC, 0);
    assert.equal(state.summerElastPctPerC, reg.table1SummerElastPctPerC);
  }));
  assert.equal(calls.size, 18);
  assert.deepEqual(input.reverse(), regions);
  assert.equal(report.cases.length, 6);
  const expected = [
    ['conservative', 2030, 95.30, 35360.80, 33108.20], ['conservative', 2035, 117.94, 41884.20, 39682.20],
    ['baseline', 2030, 58.44, 37413.53, 35171.93], ['baseline', 2035, 105.47, 45924.51, 43738.91],
    ['high_elec_ai', 2030, -34.56, 39447.91, 37217.31], ['high_elec_ai', 2035, 3.73, 50030.38, 47835.78]
  ];
  for (const [key, year, delta, whole, dispatch] of expected) {
    const c = get(report, year, key);
    assert.equal(c.gap.toFixed(2), delta.toFixed(2));
    assert.equal(c.components.length, 5);
    for (const field of ['regional','provinces','gap']) near(c.components.reduce((v, t) => v + t[field], 0), c[field]);
    for (const t of c.components) near(t.baseGap + t.deltaGap, t.gap);
    near(c.baseEffect + c.rateEffect, c.components[0].gap);
    near(c.residual, 0);
    const p = c.peak;
    assert.equal(p.whole.toFixed(2), whole.toFixed(2));
    assert.equal(p.dispatch.toFixed(2), dispatch.toFixed(2));
    near(p.whole, p.wholeCheck);
    near(p.dispatch, p.dispatchCheck);
    near(p.calibration, 387.6);
    assert.equal(p.ok, true);
  }
  const c = get(report, 2030);
  near(c.regional, 23555.97378363014);
  near(c.provinces, 23497.530310782764);
  assert.deepEqual(Array.from(c.components, t => Number(t.gap.toFixed(2))), [29.44,37,-17,9,0]);
  near(c.components[1].baseGap, 11.5);
  near(c.components[1].deltaGap, 25.5);
  near(c.peak.hours, 6388);
  near(c.peak.anchor, 0.9958146521820614);
  near(c.peak.captiveOffset, 1638);
  near(c.peak.pvOffset, 216);
});

test('缺少地区、重复地区、参数缺失或伪零、年份错配均不得发布协调值；真实的零可用', () => {
  for (const mutate of [
    a => a.splice(a.indexOf(lookup(a, 'HI')), 1), a => a.push(lookup(a, 'GD')),
    a => { lookup(a, 'GZ').base2025.primaryYiKwh = null; },
    a => { lookup(a, 'YN').base2025.stock2025EvTotalYiKwh = ''; },
    a => { lookup(a, 'GX').scenarios.baseline.aidc2030YiKwh = null; },
    a => { lookup(a).scenarios.conservative.greenH2OnDefault = 0; },
    a => { lookup(a, 'HI').scenarios.high_elec_ai.ev2035YiKwh = Infinity; }
  ]) {
    const input = copy(); mutate(input);
    const html = render(input, api);
    assert.match(html, /暂停对账/);
    assert.doesNotMatch(html, /data-csg-export|data-csg-mode|NaN|Infinity|undefined/);
  }
  const mixed = wrap((r, m) => { if (r.id === 'GX') m.y30.year = 2035; });
  assert.match(render(regions, mixed), /暂停对账/);
  const zero = copy();
  lookup(zero, 'GD').scenarios.baseline.elecSubAdd2030YiKwh = 0;
  lookup(zero).base2025.captivePeakOffsetFactor = 0;
  const c = get(reconcile(zero, api), 2030);
  near(c.components[3].gap, 459);
  near(c.peak.captiveOffset, 0);
  assert.equal(c.peak.ok, true);
});

test('即使分省误差相互抵消，单地分项不闭合仍须停止协调', () => {
  const bad = wrap((r, m) => {
    if (r.id === 'GD') m.y30.totalDemandYiKwh += 4;
    if (r.id === 'GX') m.y30.totalDemandYiKwh -= 4;
  });
  assert.match(render(regions, bad), /分项.*不符/);
  assert.doesNotMatch(render(regions, bad), /data-csg-mode/);
  const wrongPreset = wrap((r, m) => {
    if (r.id === 'GD') { m.y35.evYiKwh -= 4; m.y35.aidcYiKwh += 4; }
  });
  assert.match(render(regions, wrongPreset), /分项与本地预设不符/);
  const badBase = copy();
  lookup(badBase, 'GD').base2025.secondaryTotalYiKwh += 3;
  lookup(badBase, 'GX').base2025.secondaryTotalYiKwh -= 3;
  assert.match(render(badBase, api), /四项合计与总量不符，需复核：广东、广西/);
});

test('峰值复核不读取分省高峰；缺区域参数不填零，篡改任一口径均可检出，保留统调下限', () => {
  const ignoreProvince = wrap((r, m) => {
    if (r.id !== 'CSG') for (const y of [m.y30,m.y35]) for (const k of ['wholeSocietyPeakWanKw','dispatchPeakWanKw']) {
      Object.defineProperty(y, k, {get() { throw new Error('不得读取分省峰值'); }});
    }
  });
  near(get(reconcile(regions, ignoreProvince), 2030).peak.dispatch, 35171.925813567475);
  for (const field of ['wholeSocietyPeakWanKw','dispatchPeakWanKw']) {
    const tampered = wrap((r, m) => { if (r.id === 'CSG') m.y30[field] += 0.01; });
    assert.equal(get(reconcile(regions, tampered), 2030).peak.ok, false);
    assert.match(render(regions, tampered), /复算不符/);
  }
  const missing = copy(); lookup(missing).base2025.wholeMaxLoadHours2025 = null;
  const report = reconcile(missing, api);
  near(get(report, 2030).gap, 58.44347284737523);
  assert.equal(get(report, 2030).peak, null);
  assert.match(render(missing, api), /暂停.*负荷复核/);
  const floor = copy(); lookup(floor).scenarios.baseline.captiveCap2030WanKw = 90000;
  const p = get(reconcile(floor, api), 2030).peak;
  near(p.dispatchCheck, p.wholeCheck * 0.55);
  assert.equal(p.ok, true);
  assert.match(render(floor, api), /触及下限/);
});

test('界面与两种口径的本地 CSV 保留原始差额；采用分省口径时仅改变所列电量', () => {
  const html = render(regions, api);
  assert.match(html, /data-csg-check/);
  assert.match(html, /<label>[^<]+<select data-csg-mode/);
  assert.match(html, /<label>[^<]+<select data-csg-case/);
  assert.match(html, /不得直接相加/);
  const previous=JSON.parse(read('data/forecast/fixed-origin.json')).regionsMidLong;
  assert.match(render(previous,api), /224\.02/);
  assert.doesNotMatch(html, /224\.02/);
  assert.match(html,/五省区分项加总/);
  assert.match(html, /45,?000/);
  assert.doesNotMatch(html, /NaN|Infinity|undefined/);
  const links = [...html.matchAll(/href="data:text\/csv;charset=utf-8,([^"]+)"/g)];
  assert.equal(links.length, 2);
  for (const [index, [, uri]] of links.entries()) {
    const [header, ...rows] = decodeURIComponent(uri).trim().split('\r\n').map(line => line.split(','));
    assert.equal(rows.length, 6);
    for (const row of rows) {
      assert.equal(row.length, header.length);
      const v = name => Number(row[header.indexOf(name)]);
      const a = v('区域独立'), b = v('五省区加总'), gap = v('原始差额');
      near(a - b, gap);
      near(v('采用电量'), index ? b : a);
      near(v('调整量'), index ? -gap : 0);
      near(v('采用值减五省区'), index ? 0 : gap);
      near(v('区域全社会峰值'), v('全社会复算'));
      near(v('区域统调峰值'), v('统调复算'));
      near(v('区域算力增量') - ['广东','广西','云南','贵州','海南'].reduce((s, id) => s + v(id+'算力增量'), 0), v('算力增量差'));
    }
  }
});

test('口径和复核年份分别切换，可来回恢复；事件只影响当前对账表', () => {
  const html = render(regions, api);
  const nodes = [...html.matchAll(/<(?:span|section) (data-csg-view|data-csg-detail)="([^"]+)"( hidden)?>/g)].map(([,attr,value,hidden]) => ({
    attr, value, hidden:!!hidden, getAttribute(name) { assert.equal(name, attr); return value; }
  }));
  const visible = attr => nodes.filter(n => n.attr === attr && !n.hidden).map(n => n.value);
  const change = (control, value) => listeners.change({target:{value,
    matches: selector => selector.split(',').includes(`select[${control}]`), hasAttribute: attr => control === attr,
    closest(selector) {
      assert.equal(selector, '[data-csg-check]');
      return {querySelectorAll: sel => nodes.filter(n => sel === `[${n.attr}]`)};
    }
  }});
  const initial = visible('data-csg-view');
  assert.ok(initial.length > 18 && initial.every(v => v === 'regional'));
  assert.deepEqual(visible('data-csg-detail'), ['baseline-2030']);
  change('data-csg-mode', 'provinces');
  for (const year of [2030,2035]) for (const key of ['baseline','conservative','high_elec_ai']) {
    change('data-csg-case', `${key}-${year}`);
    assert.deepEqual(visible('data-csg-detail'), [`${key}-${year}`]);
    assert.deepEqual(visible('data-csg-view'), initial.map(() => 'provinces'));
  }
  change('data-csg-mode', 'regional');
  change('data-ml-scen', 'unknown');
  assert.deepEqual(visible('data-csg-view'), initial);
  assert.deepEqual(visible('data-csg-detail'), ['high_elec_ai-2035']);
});
