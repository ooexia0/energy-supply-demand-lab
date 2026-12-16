'use strict';
// node --test tests/test_model_link.cjs — no network or third-party DOM required.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const forecast = './data/forecast/dual-scale-forecast-benchmarks.json';
const benchmark = JSON.parse(read(forecast));

// Exercise the public renderers, their registered controls and their actual CSV payloads.
function lab(data = benchmark, overrides = {}) {
  const files = [], store = new Map();
  const bus = {publish: (k, v) => store.set(k, v), get: k => store.get(k), all: () => Object.fromEntries(store), clear: () => store.clear()};
  function element() {
    const controls = new Map();
    let html = '', child;
    return {
      set innerHTML(v) { html = v; child = null; controls.clear(); },
      get innerHTML() { return child ? child.innerHTML : html; },
      replaceChildren(node) { child = node; },
      querySelector(selector) {
        if (child) return child.querySelector(selector);
        const id = selector.slice(1);
        if (!html.includes(`id="${id}"`)) return null;
        if (!controls.has(id)) controls.set(id, {addEventListener(type, fn) { this[type] = fn; }});
        return controls.get(id);
      },
      click() {}, remove() {}
    };
  }
  const window = {LabToolBus: bus};
  const context = vm.createContext({window, location: {}, document: {createElement: element, body: {appendChild() {}}},
    Blob, URL: {createObjectURL(blob) { files.push(blob); return 'blob:local'; }},
    fetch: async file => ({ok: true, json: async () => file === forecast ? data : overrides[file] ?? JSON.parse(read(file))})});
  for (const file of ['batch7-advanced-tools.js', 'batch8-power-econ-models.js']) vm.runInContext(read(file), context, {filename: file});
  const mount = element(), tools = {...window.LabBatch7Tools, ...window.LabBatch8PowerEcon};
  const html = () => mount.innerHTML;
  const event = (id, type, value) => {
    const control = mount.querySelector('#' + id);
    assert.ok(control?.[type], `missing ${id} ${type}`);
    control[type]({target: {value, checked: !!value}});
    assert.doesNotMatch(html(), /NaN|Infinity|undefined/);
  };
  return {bus, html, files, async render(name) { await tools[name](mount); assert.doesNotMatch(html(), /NaN|Infinity|undefined/); },
    click: id => event(id, 'click'), change: (id, value) => event(id, 'change', value), input: (id, value) => event(id, 'input', value),
    csv: async id => { event(id, 'click'); return files.at(-1).text(); }};
}

function publishModels(bus, a = 10000, b = 10000, c = 10000) {
  bus.publish('econCoupling', {regionCode:'CN', elec2025:103682, elec2030:a, elec2035:a});
  bus.publish('midlongForecast', {regionId:'CN', demand2030:b, demand2035:b});
  bus.publish('leapForecast', {archId:'CN', elec2025:103682, elec2030:c, elec2035:c});
}

test('cold start, visiting LEAP, returning from another region: no implicit forecast or proxy', async () => {
  const l = lab();
  await l.render('modelEnsemble');
  const initial = l.html();
  assert.match(initial, /缺失/);
  assert.doesNotMatch(initial, /157,925|157,804|收敛|共识线/);
  await l.render('leapForecast');
  await l.render('modelEnsemble');
  assert.equal(l.html(), initial);
  for (const r of benchmark.regionsMidLong.filter(r => r.id !== 'CSG')) {
    l.change('b7-me-reg', r.id);
    assert.match(l.html(), /缺失/);
    assert.doesNotMatch(l.html(), /低于 4%|收敛|160,748/);
  }
  l.change('b7-me-reg', 'CN');
  assert.equal(l.html(), initial);
  l.click('b7-me-import');
  assert.match(l.html(), /167,214/);
  assert.doesNotMatch(l.html(), /160,748|低于 4%/);
});

test('explicit snapshots, actual model outputs, incomplete year, zero and equal weights, CSV', async () => {
  const l = lab();
  publishModels(l.bus, 110000, 120000, 130000);
  await l.render('modelEnsemble');
  l.click('b7-me-import');
  assert.match(l.html(), /119,500/);
  assert.match(l.html(), /2028[^\n]*缺失/);
  l.click('b7-me-eq');
  assert.match(l.html(), /120,000/);
  const csv = await l.csv('b7-me-csv');
  assert.match(csv, /方法核验中/);
  assert.match(csv, /120000/);
  assert.doesNotMatch(csv, /NaN|undefined|Infinity/);
  await l.render('leapForecast');
  await l.render('modelEnsemble');
  assert.equal(await l.csv('b7-me-csv'), csv);
  l.change('b7-me-reg', 'HI');
  l.click('b7-me-import');
  assert.match(l.html(), /地区不符/);
  assert.doesNotMatch(l.html(), /167,214|119,500/);
  l.change('b7-me-reg', 'CN');
  assert.equal(await l.csv('b7-me-csv'), csv);
  for (const key of ['wa','wb','wc']) l.change('b7-me-' + key, 0);
  assert.match(l.html(), /权重.*全为零/);
  assert.doesNotMatch(l.html(), /低于 4%|高于 4%|等于 4%/);
  assert.match(l.html(), /id="b7-me-csv"[^>]*disabled/);
  l.click('b7-me-clear');
  assert.match(l.html(), /缺失/);
});

for (const [spread, result] of [[3.99,'低于'], [4,'等于'], [4.01,'高于']]) {
  test(`spread ${spread}% compared with 4%`, async () => {
    const l = lab();
    publishModels(l.bus, 10000 - spread * 50, 10000 + spread * 50);
    await l.render('modelEnsemble');
    l.click('b7-me-import');
    assert.ok(l.html().includes(spread.toFixed(2) + '%'));
    assert.ok(l.html().includes(result + ' 4%'));
    assert.doesNotMatch(l.html(), /收敛|自洽|共识/);
  });
}

test('regional weight choices are isolated and only explicitly excluded models are omitted', async () => {
  const l = lab();
  publishModels(l.bus, 110000, 120000, 130000);
  await l.render('modelEnsemble');
  l.click('b7-me-import');
  const national = await l.csv('b7-me-csv');
  l.change('b7-me-reg', 'GD');
  l.change('b7-me-wa', 0);
  l.change('b7-me-reg', 'CN');
  assert.equal(await l.csv('b7-me-csv'), national);
  l.change('b7-me-reg', 'GD');
  assert.match(l.html(), /id="b7-me-wa"[^>]*value="0"/);
  l.bus.publish('midlongForecast', {regionId:'GD', demand2030:11000, demand2035:12000});
  l.bus.publish('leapForecast', {archId:'GD', elec2025:9589.7, elec2030:11000, elec2035:12000});
  l.click('b7-me-import');
  assert.match(l.html(), /低于 4%/);
  l.change('b7-me-wb', 0);
  assert.match(l.html(), /至少两个模型/);
  assert.match(l.html(), /id="b7-me-csv"[^>]*disabled/);
});

test('incompatible base years and non-finite demand cannot produce a weighted result', async () => {
  const l = lab();
  publishModels(l.bus);
  l.bus.get('econCoupling').elec2025 = 90000;
  await l.render('modelEnsemble');
  l.click('b7-me-import');
  assert.match(l.html(), /基期不一致/);
  for (const demand2025 of [null, 0, 98765]) {
    publishModels(l.bus);
    l.bus.get('midlongForecast').demand2025 = demand2025;
    l.click('b7-me-import');
    assert.match(l.html(), /id="b7-me-csv"[^>]*disabled/);
  }
  publishModels(l.bus, 110000, NaN);
  l.click('b7-me-import');
  assert.match(l.html(), /缺失/);
  assert.match(l.html(), /id="b7-me-csv"[^>]*disabled/);
});

test('Hainan weather normalization requires explicit import, matching region and month, and resets on switch', async () => {
  const l = lab();
  const target = JSON.parse(read('data/econ/power-economy-monitor.json')).latestMatchedMonth;
  const weather = {provCode:'46', provName:'海南', latestYm:target, normalizedYoY:7.58};
  l.bus.publish('weatherNorm', weather);
  await l.render('econCoupling');
  l.click('b7-ec-tab-rev');
  l.click('b7-ec-pull-wn');
  assert.match(l.html(), /地区不符/);
  assert.doesNotMatch(l.html(), /id="b7-rev-tot"[^>]*value="7\.58"/);
  l.change('b7-ec-reg', 'HI');
  l.bus.publish('weatherNorm', {...weather, latestYm:'2023-12'});
  l.click('b7-ec-pull-wn');
  assert.match(l.html(), /月份不符/);
  for (const invalid of [{provCode:'44'}, {provName:'广东'}, {normalizedYoY:25}, {normalizedYoY:null}]) {
    l.bus.publish('weatherNorm', {...weather, ...invalid});
    l.click('b7-ec-pull-wn');
    assert.match(l.html(), /未导入/);
    assert.equal(l.bus.get('econCoupling').reverseInputYm, null);
  }
  l.bus.publish('weatherNorm', weather);
  l.click('b7-ec-pull-wn');
  assert.match(l.html(), /id="b7-rev-tot"[^>]*value="7\.58"/);
  assert.doesNotMatch(l.html(), /置信带/);
  l.change('b7-ec-reg', 'CN');
  assert.doesNotMatch(l.html(), /id="b7-rev-tot"[^>]*value="7\.58"/);
  l.bus.clear();
  l.click('b7-ec-pull-wn');
  assert.match(l.html(), /未导入/);
  assert.doesNotMatch(l.html(), /套用 2026|value="4\.85"/);
});

test('annual elasticity cannot use a single month or a fallback weather adjustment', async () => {
  const l = lab();
  await l.render('peElasticity');
  l.click('b8-el-pull');
  assert.match(l.html(), /未导入：缺少气象/);
  l.bus.publish('weatherNorm', {provName:'海南', provCode:'46', latestYm:'2026-10', normalizedYoY:7.58, weatherEffect:1.22});
  l.click('b8-el-pull');
  assert.match(l.html(), /地区不符/);
  l.change('b8-el-reg', 'HI');
  l.click('b8-el-pull');
  assert.match(l.html(), /跨年累计窗口不符/);
  const e = l.bus.get('pe-elasticity');
  assert.equal(e.elastWeatherAdj, e.elastApparent);
  l.input('b8-el-wn', 1);
  l.change('b8-el-span','20_25');
  assert.match(l.html(), /id="b8-el-wn"[^>]*value="0"/);
});

test('regional LEAP cannot import national compute data and national import preserves all reported horizons', async () => {
  const l = lab();
  await l.render('leapForecast');
  l.click('b7-lp-pull-aidc');
  assert.match(l.html(), /未导入/);
  l.bus.publish('aidcForecast', {cn2028Yi:3650, cn2030Yi:5100, cn2035Yi:7800, cn2040Yi:9850});
  l.click('b7-lp-pull-aidc');
  const csv = await l.csv('b7-lp-csv');
  assert.match(csv, /CN,2030,[^\r\n]*,5100\.00,全国分年导入情景/);
  l.change('b7-lp-arch', 'GD');
  l.click('b7-lp-pull-aidc');
  assert.match(l.html(), /未导入/);
  assert.doesNotMatch(await l.csv('b7-lp-csv'), /全国分年导入情景/);
});

test('flexible resource sum is not net reduction; a zero-response case has no reduction', async () => {
  const l = lab();
  await l.render('flexDemand');
  const before = l.bus.get('flexDemand').netPeakBefore;
  l.bus.publish('midlongForecast', {regionId:'GD', dispatchPeak2030:17000});
  await l.render('flexDemand');
  assert.equal(l.bus.get('flexDemand').netPeakBefore, before);
  l.change('b7-fd-sea','winter');
  const flex = l.bus.get('flexDemand');
  assert.ok(flex.netShaveWanKw < flex.firmShaveWanKw);
  assert.equal(flex.netShaveWanKw, flex.netPeakBefore - flex.netPeakAfter);
  l.click('b7-fd-pull');
  assert.match(l.html(), /两项充电响应率已归零/);
  for (const key of ['evh','evf','aidc','hvac','ind']) l.change('b7-fd-' + key, 0);
  assert.equal(l.bus.get('flexDemand').netShaveWanKw, 0);
  assert.doesNotMatch(l.html(), /满足发改运行|对齐5%能力目标/);
  l.click('b7-fd-push');
  await l.render('modelEnsemble');
  l.click('b7-me-import');
  l.change('b7-me-flex', true);
  assert.match(l.html(), /冬季典型日净降峰 0.00/);
});

// Force common periods with independently shuffled per-province arrays.
function panel(shuffle = false) {
  const data = structuredClone(benchmark);
  data.regionsShortTerm.forEach((region, i) => {
    region.backtestSeries = Array.from({length:24}, (_, t) => ({
      ym: `${2025 + Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2,'0')}`,
      actual: 98 + ((t + i * 2) % 9) + t / 10, base: 100, predTrend:100, predWeatherCal:100.5
    }));
    if (shuffle && i % 2) region.backtestSeries.reverse();
  });
  return data;
}

// Preserve the 2023-12 / 2026-10 counterexample even after data refreshes.
function disjointPanel() {
  const data = panel();
  for (const r of data.regionsShortTerm) {
    const end = ['gd','hn'].includes(r.id) ? Date.UTC(2026,9,1) : Date.UTC(2023,11,1);
    r.backtestSeries.forEach((row, i) => {
      const date = new Date(end);
      date.setUTCMonth(date.getUTCMonth() + i - 23);
      row.ym = date.toISOString().slice(0,7);
    });
  }
  return data;
}

for (const [name, id] of [['peProsperity','pd'],['peDid','did']]) {
  test(`${name} blocks disjoint months and supports a separate synthetic example`, async () => {
    const l = lab(disjointPanel());
    await l.render(name);
    assert.match(l.html(), /共同月份.*0/);
    assert.match(l.html(), /2023-12/);
    assert.match(l.html(), /2026-10/);
    assert.doesNotMatch(l.html(), /<svg|b8-(pd|did)-csv|净效应|实测增速/);
    assert.equal(l.bus.get('pe-prosperity'), undefined);
    l.click(`b8-${id}-demo`);
    assert.match(l.html(), /模拟数据/);
    assert.match(l.html(), /<svg/);
    const csv = await l.csv(`b8-${id}-csv`);
    assert.match(csv, /模拟数据/);
    assert.doesNotMatch(csv, /广东|2026-10|实际增速|净效应/);
    assert.equal(l.bus.get('pe-prosperity'), undefined);
    l.click(`b8-${id}-demo`);
    assert.doesNotMatch(l.html(), /<svg|b8-(pd|did)-csv/);
  });

  test(`${name} matches by YYYY-MM, not position; rejects gaps, invalid values, missing or duplicate members`, async () => {
    const a = lab(panel()), b = lab(panel(true));
    await a.render(name); await b.render(name);
    const csv = await a.csv(`b8-${id}-csv`);
    assert.equal(await b.csv(`b8-${id}-csv`), csv);
    assert.match(csv, /2025-01/);
    assert.match(csv, /2026-12/);
    assert.doesNotMatch(csv, /净效应|高技术装备增速/);
    for (const alter of [
      d => d.pop(), d => d.push(d[0]),
      d => d[1].backtestSeries.splice(12,1),
      d => { d[1].backtestSeries[12].actual = null; },
      d => { d[1].backtestSeries[12].base = 0; },
      d => { d[1].backtestSeries[12].ym = '2026-13'; },
      d => d[1].backtestSeries.push(d[1].backtestSeries[12])
    ]) {
      const data = panel(); alter(data.regionsShortTerm);
      const l = lab(data); await l.render(name);
      assert.doesNotMatch(l.html(), /<svg|b8-(pd|did)-csv/);
    }
  });
}

test('18 valid months enable only prosperity; zero variance must not create a composite index', async () => {
  const data = panel();
  for (const r of data.regionsShortTerm) {
    r.backtestSeries = r.backtestSeries.slice(6);
    for (const row of r.backtestSeries) row.actual = 102;
  }
  const l = lab(data);
  await l.render('peProsperity');
  assert.match(l.html(), /暂停合成指数计算/);
  const csv = await l.csv('b8-pd-csv');
  assert.equal(csv.trim().split(/\r?\n/).length, 19);
  assert.match(csv, /,1\.50,,50\.00,50\.00,/);
  await l.render('peDid');
  assert.doesNotMatch(l.html(), /b8-did-csv/);
  data.regionsShortTerm.find(r => r.id === 'hn').backtestSeries[0].predWeatherCal = null;
  const short = lab(data);
  await short.render('peProsperity');
  assert.doesNotMatch(short.html(), /b8-pd-csv/);
});

test('DID exports source, simulated shock and adjusted series separately, not a policy effect', async () => {
  const l = lab(panel(true));
  await l.render('peDid');
  assert.match(l.html(), /id="b8-did-shk"[^>]*value="0"/);
  l.input('b8-did-shk', -4.8);
  const csv = await l.csv('b8-did-csv');
  assert.match(csv, /原序列.*模拟扰动.*模拟后/);
  assert.doesNotMatch(csv, /实际增速|净效应/);
  const lines = csv.trim().split(/\r?\n/).slice(1);
  assert.equal(lines.filter(line => line.includes(',-4.8,')).length, 8);
  assert.match(lines[16], /2026-05/);
});

test('MIDAS: in-sample comparisons and hypothetical inputs only; no forecast skill in UI, CSV or bus', async () => {
  const l = lab();
  await l.render('peMidasReconcile');
  assert.match(l.html(), /样本内/);
  assert.doesNotMatch(l.html(), /误差降低|回测均方根|实时预估|官方核算实际/);
  assert.equal(l.bus.get('pe-midas-reconcile')?.midasNowcastGdpPct, undefined);
  l.change('b8-md-rag', 1);
  assert.match(l.html(), /id="b8-md-ht"[^>]*disabled/);
  const csv = await l.csv('b8-md-csv');
  assert.match(csv, /样本内/);
  assert.doesNotMatch(csv, /预测|实际经济/);
  assert.equal(csv.trim().split(/\r?\n/).length, 12);
  for (const month of [1,2]) {
    l.change('b8-md-rag', month);
    const result = () => l.html().split('混频回归 · 假设情景试算')[1].split('</strong>')[0];
    const before = result();
    l.input('b8-md-m3', 55 + month);
    l.input('b8-md-ht', 13 + month);
    assert.equal(result(), before);
    assert.match(await l.csv('b8-md-csv'), new RegExp(',' + month + ',-0.18,否'));
  }
});

test('simulated anomalies keep the original series; lag fit is not described as a forecast', async () => {
  const l = lab();
  await l.render('peAnomaly');
  l.input('b8-an-spike',-10);
  assert.match(l.html(), /模拟后电量/);
  assert.doesNotMatch(l.html(), /命中率|预警信号纯度/);
  const csv = await l.csv('b8-an-csv');
  assert.match(csv, /原序列电量.*压力情景电量/);
  const row = csv.trim().split(/\r?\n/).at(-1).split(',');
  assert.ok(Math.abs(Number(row[1]) * 0.9 - Number(row[2])) < 0.01);
  await l.render('peChainDid');
  assert.match(l.html(), /样本内均方根误差示例/);
  assert.doesNotMatch(l.html(), /产业链实测|检验预测信息增量/);
  assert.match(await l.csv('b8-lag-csv'), /样本内交叉相关系数/);
});

test('green power: do not turn the generation coverage gap or corridor volume into delivered imports', async()=>{
  const l=lab(); await l.render('greenPowerCarbon');
  assert.doesNotMatch(l.html(),/24\/7 逐时|建议：低时延|电网物理基准因子/);
  const csv=async()=> (await l.csv('b7-gp-csv')).trim().split('\n').map(s=>s.trim().split(','));
  const [head,gd,yn]=await csv();
  assert.equal(head[4],'assumed_external_pct');
  for (const row of [gd,yn]) {assert.equal(Number(row[2]),Number(row[3]));assert.equal(+row[4],0);}
  l.change('b7-gp-eastExternal',20);l.change('b7-gp-externalClean',80);
  const [,test,y]=await csv();assert.ok(Math.abs(+test[3]-(+test[2]*.8+16))<.006);
  assert.equal(+y[2],+y[3]);assert.equal(+test[4],20);
});

test('green power: changing a statistical difference or a corridor never changes the scenario CSV; null share is not zero', async()=>{
  const path='./assets/public-data/provincial-supply-demand-atlas.json';
  const data=JSON.parse(read(path));
  async function render() {const l=lab(benchmark,{[path]:data});await l.render('greenPowerCarbon');return l;}
  const original=await (await render()).csv('b7-gp-csv');
  for(const r of Object.values(data.provinces)) {r.netImport=-9999;r.demandMinusGen=-9999;}
  for(const r of data.corridors) r.vol=999999;
  const trial=await render();assert.equal(await trial.csv('b7-gp-csv'),original);
  assert.match(original,/情景演示，非实绩或正式碳核算/);
  data.provinces['44'].cleanPct=null;
  assert.doesNotMatch((await render()).html(),/option value="44"/);
  for(const r of Object.values(data.provinces)) r.cleanPct=null;
  assert.match((await render()).html(),/暂停两地比较/);
});
