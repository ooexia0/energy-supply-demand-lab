'use strict';

// Exercise the actual renderers against local fixtures, without building the site or accessing the network.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const vm = require('node:vm');

const read = name => readFileSync(join(__dirname, '..', name), 'utf8');
const json = name => JSON.parse(read(name));
const click = (selector, dataset = {}) => ({preventDefault() {}, target: {closest: q => q === selector ? {dataset} : null}});

class Box {
  isConnected = true;
  events = {};
  getAttribute() { return null; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  addEventListener(name, fn) { this.events[name] = fn; }
}

function load(script, fixtures = {}) {
  const window = {};
  const env = {
    window, HTMLElement: Box, history: {replaceState() {}},
    customElements: {get() {}, define(name, Node) { window[name] = Node; }},
    fetch: async path => {
      assert.match(path, /^\.\/(data\/weather|assets\/public-data)\/[\w-]+\.json$/);
      return {ok: true, json: async () => fixtures[path] ?? json(path)};
    },
    document: {createElement: () => ({click() {}, remove() {}}), body: {append() {}}},
    Blob, URL: {createObjectURL(blob) { window.download = blob; return 'blob:test'; }}, setTimeout() {},
  };
  vm.runInNewContext(read(script), env, {filename: script});
  return window;
}

test('hotspot KPI pairs include the NEA source; legacy mislabelled stats are not reprinted', async () => {
  const w = load('hotspot.js');
  const topic = json('data/hotspots.json').topics.find(t => t.id === 'aidc-power-2026');
  w.LabIntelData = {hotspots: {topics: [topic]}};
  const box = new Box();
  await w.LabHotspot.stats(box, topic.id);
  const cards = box.innerHTML.split('<div class="hs-stat">').slice(1);
  assert.match(cards[0], /11月当月.*97.*36\.3%.*非全部算力.*www\.nea\.gov\.cn\/20261219/);
  assert.match(cards[1], /1—11月累计.*989.*40\.3%.*非全部算力.*www\.nea\.gov\.cn\/20261219/);
  topic.stats = [{label: '互联网数据服务用电同比', value: '+40.8%', note: '2026年10月（当月）'}];
  await w.LabHotspot.stats(box, topic.id);
  assert.doesNotMatch(box.innerHTML, /40\.8%/);
  assert.match(box.innerHTML, /待核/);
});

test('map, ranking, selection and tooltip keep statistical differences separate from configured corridors', async () => {
  const w = load('map-view.js');
  const map = new w['province-energy-map']();
  const tip = {offsetWidth: 0, style: {}};
  const svg = {parentElement: {getBoundingClientRect: () => ({left: 0, top: 0, width: 900})}};
  map.querySelector = q => q === '.at-main' ? svg : q === '.at-tooltip' ? tip : null;
  await map.connectedCallback();
  assert.match(map.innerHTML, /统计差额 \+2,118\.73 亿千瓦时/);
  const assertStatisticalMap = () => {
    assert.match(map.innerHTML, /不能据此判断跨省交换电量或供电自给程度/);
    assert.doesNotMatch(map.innerHTML, /ma-flow|ma-routes|ma-dash|data-ma="flows"|通道示意|配置示意|送粤|配置 [\d,]+ 亿千瓦时/);
  };
  assertStatisticalMap();
  assert.match(map.innerHTML, /class="ma-labels"/);
  assert.doesNotMatch(map.innerHTML, /净受入|净外送|全口径发电|外电受入比|来水距平/);
  svg.onpointermove({target: {dataset: {area: '44'}}, clientX: 80, clientY: 80});
  assert.match(tip.textContent, /统计差额 \+2,118\.73.*规上发电\/用电 77\.9%/);
  map.onclick(click('[data-mview]', {mview: 'rank'}));
  assert.match(map.innerHTML, /-1,816\.44/);
  map.onclick(click('[data-pick-code]', {pickCode: '53'}));
  assert.match(map.innerHTML, /用电低于规上发电/);
  assert.match(map.innerHTML, /金沙江下游.*降水/);
  map.onclick(click('[data-mview]', {mview: 'map'}));
  assertStatisticalMap();
  map.onclick(click('[data-ma]', {ma: 'compare'}));
  assert.match(map.innerHTML, /3,935\.17/);
  assertStatisticalMap();
  map.onclick(click('[data-scope]', {scope: 'exporter'}));
  assert.equal(map.allowed('44'), false);
  assert.equal(map.allowed('53'), true);
  map.onchange({target: {dataset: {key: 'metric'}, value: 'selfSuff'}});
  assert.match(map.innerHTML, /规上发电\/用电 162\.1%/);
});

test('weather shows only full-calendar-month anomalies and preserves zero rainfall vs missing', async () => {
  const hydro = {name: '测试点', province: '云南', group: 'hydro_basin', role: '送端来水代表区',
    forecast14dSummary: {sumPrecipMm: 9}, latestObsDate: '2026-12-27',
    monthly: [{ym: '2026-11', days: 30, partial: false, precipMm: 40, precipAnomPct: 21.1},
      {ym: '2026-12', days: 27, partial: false, precipMm: 0, precipAnomPct: -100}]};
  const wx = {referenceDate: '2026-12-28', climatologyBaseline: '1991-2020 WMO',
    stations: [hydro, {...hydro, name: '缺数点', monthly: [{ym: '2026-12', days: 11, partial: true, precipMm: null, precipAnomPct: -88}]}]};
  const w = load('supply-monitor.js', {'./data/weather/latest.json': wx});
  const host = new Box(), body = new Box();
  host.querySelector = q => q === '#s1-tab-body' ? body : new Box();
  w.LabSupplyMonitor.render(host, 'weather');
  await new Promise(resolve => setImmediate(resolve));
  assert.match(body.innerHTML, /1991—2020年同月均值/);
  assert.match(body.innerHTML, /\+21\.1%/);
  assert.match(body.innerHTML, /0（2026-12，已统计27天）/);
  assert.match(body.innerHTML, /—（2026-12，已统计11天）/);
  assert.doesNotMatch(body.innerHTML, /-100%|-88%|偏枯|来水代表区|来水信号/);
});

test('China demand view and 28-column CSV distinguish the difference from CEC exports', async () => {
  const w = load('electricity-demand.js'), box = new Box();
  await w.ElectricityDemand.render(box, 'cn-44');
  assert.match(box.innerHTML, /2026年1—11月全国全社会用电量/);
  assert.match(box.innerHTML, /11月当月97亿千瓦时（同比\+36\.3%）.*1—11月累计989亿千瓦时（同比\+40\.3%）/);
  const october=json('assets/public-data/electricity-demand.json').china.national.sectoralPeriods.findIndex(r=>r.period==='2026年1—10月');
  box.events.click(click('[data-cn-sec]', {cnSec: String(october)}));
  assert.match(box.innerHTML, /10月当月99亿千瓦时（同比\+34\.7%）.*1—10月累计892亿千瓦时（同比\+40\.8%）/);
  assert.match(box.innerHTML, /统计差额.*\+2,118\.73/);
  box.events.click(click('[data-cn-rank]', {cnRank: 'balance'}));
  assert.match(box.innerHTML, /正差额：全社会用电/);
  assert.doesNotMatch(box.innerHTML, /净受入|自给率|净外送能源基地/);
  box.events.click(click('[data-pick-prov]', {pickProv: '53'}));
  assert.match(box.innerHTML, /-1,816\.44.*另据中电联，净外送 1,925/);
  box.events.click(click('[data-pick-prov]', {pickProv: '64'}));
  assert.match(box.innerHTML, /跨区外送超过 1,010/);
  assert.doesNotMatch(box.innerHTML, /中电联，净外送 1,010/);
  box.events.click(click('[data-cn-dl-all]'));
  const csv = (await w.download.text()).split('\n');
  assert.equal(csv.length, 32);
  assert.equal(csv[0].split(',').length, 28);
  assert.doesNotMatch(csv.join('\n'), /自给率|核心受端负荷中心|送端基地/);
  assert.match(csv.find(row => row.includes(',53,云南,')), /,-1816\.44,162\.1,1925,用电低于规上发电,/);
});
