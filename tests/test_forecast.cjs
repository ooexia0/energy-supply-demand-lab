// Run the shipped report/forecast entry points and export handler without a browser or network.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const bench = JSON.parse(read('data/forecast/fixed-origin.json'));
const reports = JSON.parse(read('data/short-term/short-term-reports.json'));
const regions = bench.regionsShortTerm;
const forecast = new vm.Script(read('fixed-origin.js'));
const report = new vm.Script(read('batch5-short-term.js'));
const flush = () => new Promise(resolve => setImmediate(resolve));

function mount(hash, data = bench) {
  const location = {hash};
  const listeners = {};
  let panel, blob;
  const root = {
    isConnected: true,
    querySelector: selector => selector === '#b6-st-upgraded' ? root : null,
    addEventListener() {},
    replaceChildren(el) { panel = el; }
  };
  const document = {
    body: {appendChild() {}},
    createElement: () => ({
      querySelector: selector => ({addEventListener: (name, fn) => { listeners[selector + name] = fn; }}),
      querySelectorAll: () => [], click() {}, remove() {}
    })
  };
  const context = vm.createContext({
    document, location, window: {location}, Blob, setTimeout: fn => fn(),
    URL: {createObjectURL: b => { blob = b; return 'blob:test'; }, revokeObjectURL() {}},
    fetch: async url => {
      assert.ok(['./data/forecast/fixed-origin.json', './data/short-term/short-term-reports.json'].includes(url));
      return {ok: true, json: async () => url.includes('short-term-reports') ? reports : data};
    }
  });
  return {
    root, context,
    html: () => panel?.innerHTML || root.innerHTML,
    async open() {
      forecast.runInContext(context);
      context.window.LabFixedOrigin.renderShortTermForecast(root);
      await flush();
    },
    async exportRows() {
      listeners['[data-export-st]click']();
      const [head, ...lines] = (await blob.text()).trim().split('\r\n');
      const keys = head.split(',');
      return lines.map(line => {
        const fields = line.split(',');
        assert.equal(fields.length, keys.length);
        return Object.fromEntries(keys.map((k, i) => [k, fields[i]]));
      });
    }
  };
}

// Expose the private calculator in this test VM only; the public browser API stays unchanged.
const internals = {window: {}};
vm.runInNewContext(read('fixed-origin.js').replace('window.LabFixedOrigin = {',
  'window.LabFixedOrigin = {computeShortTerm12mAndPeakBalance,'), internals);
function scenario(reg, growthPct, manualDeltaT = 0, customMemory = null) {
  const fits = bench.extremeFits14Stations;
  return internals.window.LabFixedOrigin.computeShortTerm12mAndPeakBalance(
    reg, fits[reg.station], fits[reg.peakBalance.primaryBasin],
    {growthPct, manualDeltaT, customMemory, returnPreset: 'normal', hydroPreset: 'normal', netImportAdjPct: 0, eveningPvPct: 2, windPeakPct: 12}
  );
}

test('2026-11 historical origin: all 22 first-month bases exclude the projected year; all 110 later bases keep 2026', () => {
  assert.equal(regions.length, 11);
  for (const reg of regions) {
    const actual = new Map(reg.recentHistory36m);
    const flat = scenario(reg, 0).fcRows;
    const growth = scenario(reg, reg.defaultTrailingGrowthPct).fcRows;
    assert.equal(flat.length, 12);
    flat.forEach((r, i) => {
      const mm = String((10 + i) % 12 + 1).padStart(2, '0');
      const prev = (i < 2 ? '2025-' : '2026-') + mm;
      const anchor = reg.seasonalAnchor2026[mm];
      const expected = actual.get(prev) ?? (i < 2 ? anchor.est2025BaseYiKwh : anchor.valueYiKwh);
      assert.equal(r.ym, (i < 2 ? '2026-' : '2027-') + mm);
      assert.equal(r.baseYiKwh, expected, `${reg.id} ${r.ym}`);
      assert.equal(r.forecastYiKwh, expected);
      assert.equal(r.baseYm, prev);
      assert.match(r.baseTag, actual.has(prev) || (i >= 2 && anchor.isActual2026) ? /实绩/ : /估算/);
      assert.ok(Math.abs(growth[i].forecastYiKwh - expected * (1 + reg.defaultTrailingGrowthPct / 100)) < 1e-8);
    });
  }
  const gd = regions.find(r => r.id === 'gd');
  assert.equal(scenario(gd, 0).fcRows[0].forecastYiKwh, 746.47);
  assert.equal(scenario(gd, 6.78).fcRows[0].forecastYiKwh.toFixed(2), '797.08');
  const cn = regions.find(r => r.id === 'cn');
  assert.equal(scenario(cn, 0).fcRows.at(-1).baseYiKwh, 8709); // NEA single month, not the 89,442 cumulative.
});

test('missing 2025 month uses uninflated seasonal estimate, not target month, even after a future observation is appended', () => {
  const gd = structuredClone(regions.find(r => r.id === 'gd'));
  gd.recentHistory36m = gd.recentHistory36m.filter(([ym]) => ym !== '2025-11');
  gd.recentHistory36m.push(['2026-11', 9999]);
  gd.seasonalAnchor2026['11'].valueYiKwh = 9999;
  const r = scenario(gd, 0).fcRows[0];
  assert.equal(r.baseYiKwh, 763.78);
  assert.match(r.baseTag, /估算/);
});

test('partial import overrides only the exact prior-year month; no unlabelled fallback if both sources are absent', () => {
  const gd = structuredClone(regions.find(r => r.id === 'gd'));
  const elecMap = new Map([['2025-11', 500], ['2026-12', 9999]]);
  const [nov, dec] = scenario(gd, 0, 0, {elecMap}).fcRows;
  assert.equal(nov.baseYiKwh, 500);
  assert.match(nov.baseTag, /本地导入/);
  assert.equal(dec.baseYiKwh, 766.72);
  gd.recentHistory36m = gd.recentHistory36m.filter(([ym]) => ym !== '2025-11');
  delete gd.seasonalAnchor2026['11'].est2025BaseYiKwh;
  assert.throws(() => scenario(gd, 0), /2025-11/);
});

test('zero cooling coefficients remain zero for energy, peak demand and peak stress bound', () => {
  for (const id of ['yn', 'gz']) {
    const reg = regions.find(r => r.id === id);
    assert.equal(reg.fittedParams.betaCdd24PctPerDegDay, 0);
    const flat = scenario(reg, 5), hot = scenario(reg, 5, 2);
    assert.equal(hot.fcRows.find(r => r.ym === '2027-07').weatherDeltaYiKwh, 0);
    assert.equal(hot.projPeakLoadWanKw, flat.projPeakLoadWanKw);
    assert.equal(hot.projPeakLoadCiHiWanKw, flat.projPeakLoadCiHiWanKw);
  }
  const gd = regions.find(r => r.id === 'gd');
  assert.ok(scenario(gd, 5, 2).projPeakLoadWanKw > scenario(gd, 5).projPeakLoadWanKw);
});

test('reports carry national, Yunnan and Hainan through the actual forecast entry, defaults and CSV', async () => {
  for (const [id, rid] of [['ST-CN-01', 'cn'], ['ST-YN-05', 'yn'], ['ST-HN-07', 'hn']]) {
    const view = mount('#short-term/' + id);
    report.runInContext(view.context);
    view.context.window.LabBatch5ShortTerm.renderShortTermReports(view.root, id);
    await flush();
    const href = view.html().match(/href="(#tools\/forecast[^"]*)"/)?.[1];
    assert.equal(href, '#tools/forecast/' + rid);
    const tool = mount(href);
    await tool.open();
    assert.match(tool.html(), new RegExp(`data-reg="${rid}" aria-pressed="true"`));
    const reg = regions.find(r => r.id === rid);
    const [row] = await tool.exportRows();
    assert.equal(row.region, reg.name);
    assert.equal(row.forecast_yi_kwh, scenario(reg, reg.defaultTrailingGrowthPct).fcRows[0].forecastYiKwh.toFixed(2));
  }
});

test('plain entry, retrospective weather disclosure and export do not promise a predictive band; bad route stops', async () => {
  const tool = mount('#tools/forecast');
  await tool.open();
  assert.match(tool.html(), /方法核验中/);
  assert.match(tool.html(), /实际天气回代/);
  assert.match(tool.html(), /不代表事前预测精度/);
  assert.doesNotMatch(tool.html(), /回测WAPE区间|WAPE（±|样本外滚动回测/);
  const [row] = await tool.exportRows();
  assert.equal(row.base_month, '2025-11');
  assert.equal(row.base_yi_kwh, '746.47');
  assert.equal(row.forecast_yi_kwh, '797.08');
  assert.match(row.evaluation_basis, /实际天气回代/);
  assert.ok(!('wape_low_yi_kwh' in row || 'wape_high_yi_kwh' in row));
  const unknown = mount('#tools/forecast/unknown');
  await unknown.open();
  assert.doesNotMatch(unknown.html(), /data-export-st/);
  assert.match(unknown.html(), /地区/);
});
