// Exercise the real forecast route and the downloaded file, without a network or user data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const run = new vm.Script(read('fixed-origin.js'));
const bench = JSON.parse(read('data/forecast/fixed-origin.json'));
const replay = JSON.parse(read('data/forecast/monthly-replay.json'));

async function open(id, available = true) {
  const requests = [], nodes = {};
  let blob, name, panel;
  function makeNode() {
    return {
      innerHTML: '', isConnected: true,
      querySelector(s) { return nodes[s] ??= makeNode(); }, querySelectorAll() { return []; },
      addEventListener(e, cb) { this['on' + e] = cb; },
      click() { name = this.download; }, remove() {}, replaceChildren(el) { panel = el; }
    };
  }
  const root = makeNode();
  const window = {location: {hash: '#tools/forecast/' + id}};
  run.runInNewContext({
    window, document: {createElement: makeNode, body: {appendChild() {}}}, Blob, setTimeout: fn => fn(),
    URL: {createObjectURL: x => { blob = x; return 'blob:test'; }, revokeObjectURL() {}},
    fetch: async url => {
      requests.push(url);
      return url.endsWith('/monthly-replay.json') ? {ok: available, json: async () => replay} : {ok: true, json: async () => bench};
    }
  });
  window.LabFixedOrigin.renderShortTermForecast(root);
  await new Promise(resolve => setImmediate(resolve));
  return {
    panel, nodes, requests,
    html: () => nodes['[data-b6-replay]'].innerHTML + (nodes['[data-replay-detail]']?.innerHTML ?? ''),
    async csv() {
      nodes['[data-export-replay]'].onclick();
      assert.equal(name, `monthly-replay-${id}.csv`);
      const [header, ...lines] = (await blob.text()).trim().split('\r\n');
      const keys = header.split(',');
      return lines.map(line => {
        const fields = line.split(',');
        assert.equal(keys.length, fields.length);
        return Object.fromEntries(keys.map((k, i) => [k, fields[i]]));
      });
    }
  };
}

test('GD shows distinct prospective and pseudo evidence, switches lead, and exports reproducible monthly rows', async () => {
  const view = await open('gd');
  assert.match(view.panel.innerHTML, /实际天气回代/);
  assert.match(view.html(), /伪样本外/);
  const {pseudo, registered, frozen: batches} = replay.regions.gd;
  assert.ok(view.html().includes(batches.at(-1).issued));
  if (batches.length === 1) assert.match(view.html(), /缺同期值/);
  const expectDisplay = h => {
    const {trend} = pseudo.summary.find(s => s.lead === h);
    assert.ok(view.html().includes(trend.wapePct.toFixed(2) + '%'));
    assert.ok(view.html().includes(trend.coveragePct.toFixed(2) + '%'));
  };
  expectDisplay(1);
  view.nodes['[data-replay-lead]'].onchange({target: {value: '12'}});
  assert.match(view.html(), /前年同月/);
  expectDisplay(12);
  const rows = await view.csv();
  assert.equal(rows.length, registered.rows.length + pseudo.rows.length);
  const frozen = rows.find(r => r['目标月'] === '2027-03' && r['起报日'] === '2026-12-13');
  assert.match(frozen['检验口径'], /本地/);
  assert.equal(frozen['实绩'], String(registered.rows[1].actual ?? ''));
  assert.equal(frozen['趋势区间下限'], '');
  assert.equal(frozen['近期趋势'], '822.49709396');
  const row = rows.find(r => r['目标月'] === '2026-10' && r['提前月数'] === '1');
  assert.equal(row['起报日'], '2026-09-13');
  assert.equal(row['资料截止月'], '2026-07');
  assert.match(row['检验口径'], /伪样本外/);
  assert.equal(row['实绩'], '928.72056186');
  assert.ok(Math.abs(+row['同月基准'] * +row['近期合计'] / +row['上年合计'] - +row['近期趋势']) < 1e-7);
  assert.equal(row['趋势区间下限'], ''); // Recent calibration window lacks complete winters.
  assert.equal(rows.filter(r => r['提前月数'] === '1' && r['检验口径'].includes('伪样本外') && r['趋势区间命中'] !== '').length, pseudo.summary[0].intervalN);
  assert.equal(view.requests.length, 2);
});

test('HN has no complete winters: no invented coverage or zeros; other regions and failed loads keep the original tool', async () => {
  const hn = await open('hn');
  assert.ok(hn.html().includes(`${replay.regions.hn.pseudo.summary[0].valid} 期`));
  assert.match(hn.html(), /暂不报告区间/);
  assert.doesNotMatch(hn.html(), /undefined|NaN/);
  const rows = await hn.csv();
  assert.equal(rows.filter(r => r['趋势区间命中'] !== '').length, 0);
  assert.equal(rows.find(r => r['目标月'] === '2026-01')['实绩'], '');
  const other = await open('yn');
  assert.equal(other.requests.length, 1);
  assert.doesNotMatch(other.panel.innerHTML, /data-b6-replay/);
  const missing = await open('gd', false);
  assert.match(missing.html(), /未能读取/);
  assert.match(missing.panel.innerHTML, /data-export-st/);
});

test('冻结起报按停报、等待、缺实绩和可比四类分列，说明最早核对月份', async()=>{
  for(const id of ['gd','hn']){
    const x=await open(id);const body=x.html();
    assert.match(body,/停报或不可比/);assert.match(body,/最早核对月/);
    if(replay.regions[id].frozen.length===1){assert.match(body,/停报或不可比 1 期/);assert.match(body,/待核对 3 期/);assert.match(body,/2027-05/)}
  }
});
test('串省或未到目标月却已评分的记录不显示、不导出', async()=>{
  const r=replay.regions.gd;
  let first=true;
  for(const altered of [{...r,code:'M6310014'},structuredClone(r),structuredClone(r)]){
    if(altered.code===r.code) {
      if(first){altered.registered.rows[1].status='scored';altered.registered.rows[1].actual=1;first=false;}
      else altered.registered.summary[1].valid=24;
    }
    try{replay.regions.gd=altered;const x=await open('gd');assert.match(x.html(),/暂不展示/);assert.doesNotMatch(x.html(),/data-export-replay/)}
    finally{replay.regions.gd=r}
  }
});
