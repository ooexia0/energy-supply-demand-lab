'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const {calculate} = require('../tracking-impact.js');

const launch = Object.freeze({
  year: 2027, mode: 'launch', oldStart: '2027-02-01', newStart: '2027-05-01',
  annual: 7629.33, utilization: 70, ramp: Object.freeze([100/6, 200/6, 50, 400/6, 500/6, 100])
});
const outage = Object.freeze({
  year: 2028, mode: 'outage', oldStart: '2028-01-31', oldEnd: '2028-02-02',
  newStart: '2028-02-28', newEnd: '2028-03-01', runningMW: 15, residualMW: 5
});
const peak = {peakMW: 100, gridPct: 80, simultaneousPct: 75, peakDate: '2027-05-01'};
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, actual + ' ≠ ' + expected);

test('广州计划项目延后3个月，只调整相对上版的差额，10月起追平', () => {
  const r = calculate(launch);
  assert.equal(r.months.length, 12);
  assert.equal(r.months[0].month, '2027-01');
  assert.equal(r.months[11].month, '2027-12');
  near(r.old, 3799.3366657534248);
  near(r.new, 2462.984616438356);
  near(r.delta, -1336.3520493150686);
  near(r.summer, -597.4566643835617);
  near(r.delta, r.months.reduce((s, m) => s + m.delta, 0));
  assert.ok(r.months.slice(9).every(m => m.delta === 0));
  assert.equal(r.peak, null);
});

test('无上版时计本次项目电量，跨年爬坡与闰月中途投产按实际天数折算', () => {
  const p = {...launch, year: 2028, oldStart: '', newStart: '2028-02-29',
             annual: 366, utilization: 100, ramp: [50, 100]};
  const r = calculate(p);
  assert.equal(r.old, 0);
  near(r.delta, 306.5);
  near(r.months[1].delta, 0.5);
  near(r.months[2].delta, 31);
  const early = calculate({...p, newStart: '2027-12-24', ramp: [20, 40, 80]});
  near(early.months[0].new, 31 * 0.4);
  near(early.months[1].new, 29 * 0.8);
  near(early.months[11].new, 31 * 0.8);
  near(calculate({...p, newStart: '2027-01-01'}).new, 366);
  assert.equal(calculate({...p, newStart: '2029-01-01'}).delta, 0);
});

test('检修错月按停产与正常运行负荷差计算，恢复日不计减量', () => {
  const r = calculate({...outage, ...peak});
  assert.equal(r.old, -48);
  assert.equal(r.new, -48);
  assert.equal(r.delta, 0);
  assert.deepEqual(r.months.slice(0, 3).map(m => m.delta), [24, -24, 0]);
  assert.equal(r.peak, null);
  const extra = calculate({...outage, oldStart: '2028-08-20', oldEnd: '2028-09-24',
                           newStart: '2028-08-20', newEnd: '2028-09-25'});
  assert.equal(extra.delta, -24);
  assert.equal(extra.summer, 0);
});

test('检修跨年仅扣本年部分，永久退出保留辅助用电', () => {
  const p = {...outage, oldStart: '', newStart: '2027-12-30', newEnd: '2028-01-03'};
  assert.equal(calculate(p).new, -48);
  assert.equal(calculate({...p, newStart: '2028-12-31', newEnd: '2029-01-02'}).delta, -24);
  const r = calculate({...p, mode: 'exit', newEnd: undefined});
  assert.equal(r.new, -366 * 24);
  assert.equal(r.summer, -92 * 24);
  assert.equal(calculate({...p, mode: 'exit', residualMW: 0}).new, -366 * 36);
  assert.equal(calculate({...p, residualMW: 15}).new, 0);
});

test('指定峰日的网供同时负荷单独测算，不从年电量折算', () => {
  const r = calculate({...launch, ...peak});
  near(r.peak.old, 40);
  near(r.peak.new, 10);
  near(r.peak.delta, -30);
  const before = calculate({...launch, ...peak, peakDate: '2027-04-30'});
  assert.equal(before.peak.new, 0);
  assert.equal(calculate({...launch, ...peak, oldStart: ''}).peak.old, 0);
  for (const field of Object.keys(peak)) {
    assert.equal(calculate({...launch, ...peak, [field]: ''}).peak, null);
  }
  assert.deepEqual(calculate({...launch, ...peak, simultaneousPct: 0}).peak, {old: 0, new: 0, delta: 0});
});

test('不把缺失数值、无效日期和越界比例当作零', () => {
  for (const bad of [{oldStart: undefined}, {newStart: ''}, {newStart: '2027-02-29'},
    {annual: '  '}, {annual: null}, {annual: Infinity}, {utilization: 101}, {ramp: []},
    {ramp: [20, '']}, {ramp: [50, 30]}, {...peak, gridPct: -1}, {...peak, peakDate: '2028-01-02'}]) {
    assert.throws(() => calculate({...launch, ...bad}), /[\u4e00-\u9fff]/);
  }
  for (const bad of [{residualMW: ''}, {residualMW: 18}, {oldEnd: undefined}, {newEnd: outage.newStart}]) {
    assert.throws(() => calculate({...outage, ...bad}), /[\u4e00-\u9fff]/);
  }
  assert.equal(calculate({...launch, utilization: '0'}).new, 0);
});

test('同一事件重复试算不产生额外增量，浏览器和 Node 结果一致', () => {
  const input = Object.freeze({...launch, ...peak, newStart: launch.oldStart});
  const r = calculate(input);
  assert.equal(r.delta, 0);
  assert.equal(r.summer, 0);
  assert.equal(r.peak.delta, 0);
  assert.deepEqual(calculate(input), r);
  const context = {window: {}};
  vm.runInNewContext(fs.readFileSync(require.resolve('../tracking-impact.js'), 'utf8'), context);
  assert.equal(JSON.stringify(context.window.LabTrackingImpact.calculate(input)), JSON.stringify(r));
});
