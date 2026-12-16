// Offline smoke tests for the real rendering and export functions, without external DOM packages.
const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { Blob } = require('node:buffer');
const read = name => readFileSync(join(__dirname, '..', name), 'utf8');

async function render(change = () => {}) {
  const pan = JSON.parse(read('data/planning/china-15fyp-panorama.json'));
  change(pan);
  const handlers = {};
  let csv;
  const mount = { isConnected: true, replaceChildren(el) { this.html = el.innerHTML; } };
  const document = {
    createElement: () => ({
      querySelector: key => ({ addEventListener: (_, cb) => { handlers[key] = cb; } }),
      click() {}, remove() {},
    }),
    body: { appendChild() {} },
  };
  const context = {
    window: {}, document, Blob, setTimeout: () => {}, URL: { createObjectURL(blob) { csv = blob; } },
    fetch: async url => {
      assert.equal(url, './data/planning/china-15fyp-panorama.json');
      return { ok: true, json: async () => pan };
    },
  };
  vm.runInNewContext(read('batch3-planning.js'), context);
  context.window.LabBatch3Planning.render15FypPanorama(mount);
  await new Promise(resolve => setImmediate(resolve));
  return { mount, handlers, exported: () => csv.text() };
}

test('chart and provincial cards follow the same underlying values as the ledger', async () => {
  const { mount, handlers, exported } = await render();
  assert.match(mount.html, />5 → 9<\/text>/);
  assert.match(mount.html, /942号附件专栏1第8项[^<>]+80%/);
  assert.doesNotMatch(mount.html, /3\.95|净受入|净外送|自给率/);
  handlers['#b3-15-arch']({ target: { value: 'east_coastal_load' } });
  assert.match(mount.html, /当前匹配 10 \/ 31/);
  assert.match(mount.html, /103,681\.96亿千瓦时/);
  assert.deepEqual([...mount.html.matchAll(/用电占比 ([\d.]+%)/g)].map(m => m[1]), ['45.24%', '19.47%', '13.20%', '22.09%']);
  handlers['#b3-15fyp-csv']();
  const lines = (await exported()).trim().split('\r\n');
  assert.equal(lines.length, 32);
  assert.match(lines[0], /全社会用电减规上发电统计差额/);
  assert.match(lines[1], /"2118\.73","77\.9"/);
  assert.doesNotMatch(lines.join(''), /净受入|净外送|自给率/);
});

test('the SVG and calculated shares do not use stale numbers from a parallel copy', async () => {
  const { mount } = await render(pan => {
    pan.statutoryIndicators15.find(m => m.metric === '配电网承载分布式新能源能力').val2025 = '6.0';
    pan.provinces31.find(p => p.name === '广东').actual2025.demandYiKwh += 1000;
    pan.archetypes4.forEach(a => { a.shareDemand2025Pct = -1; });
  });
  assert.match(mount.html, />6 → 9<\/text>/);
  assert.ok(mount.html.includes(`用电占比 ${(47905.14 / 104681.96 * 100).toFixed(2)}%`));
  assert.doesNotMatch(mount.html, /用电占比 -1/);
});
