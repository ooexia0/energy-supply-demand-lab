'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const code = fs.readFileSync(require('node:path').join(__dirname, '..', 'park-schedule.js'), 'utf8');
const scope = {};
vm.runInNewContext(code.slice(code.indexOf('function parkPowerEstimate('), code.indexOf('function aidcTool(')), scope);
const base = {basis:'it', itMW:100, occupancy:80, util:60, pue:1.25};
const estimate = input => scope.parkPowerEstimate({...base, ...input});
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

test('首批全年算例仍可独立运行，进线容量不再叠加 PUE', () => {
  const it = estimate(), meter = estimate({basis:'meter'});
  assert.equal(it.annual.toFixed(2), '5.26'); assert.equal(it.meanMW, 60);
  assert.equal(meter.annual.toFixed(2), '4.20'); assert.equal(meter.meanMW, 48);
  near(it.equipment, meter.annual);
  near(estimate({basis:'meter', pue:1.42}).annual, meter.annual);
  near(it.estimatedPeak, 64.8); assert.equal(it.maxMW, 100);
  assert.equal(estimate({util:98}).estimatedPeak, 100);
});

test('7 月投产按 184 天计算；年平均不是运行均值，项目峰不随年内投产时间等比例缩小', () => {
  const a = estimate({year:2026, startYear:2026, startMonth:7});
  assert.equal(a.operatingHours, 4416); near(a.annual, 2.6496);
  near(a.meanMW, 60 * 4416 / 8760); assert.equal(a.runningMW, 60);
  near(a.estimatedPeak, 64.8);
  for (const m of a.months.slice(0, 6)) assert.equal(m.energy + m.maxMW + m.netGridMaxMW, 0);
  assert.equal(a.months[6].operatingHours, 744); assert.equal(a.months[6].maxMW, 100);
  near(estimate({startYear:2025, startMonth:12}).annual, 5.256);
  const later = estimate({startYear:2027});
  assert.equal(later.operatingHours + later.annual + later.runningMW + later.maxMW, 0);
});

test('自然月按闰年和世纪年取小时，投产前与检修时段不重复扣减', () => {
  const leap = estimate({year:2028});
  assert.equal(leap.hours, 8784); assert.equal(leap.months[1].hours, 696); near(leap.annual, 5.2704);
  assert.equal(estimate({year:2100}).hours, 8760);
  const a = estimate({year:2028, startMonth:2, maintenanceHours:720});
  assert.equal(a.months[0].maintenanceHours, 0); assert.equal(a.months[1].maintenanceHours, 696);
  assert.equal(a.months[1].maxMW, 0); assert.equal(a.months[2].operatingHours, 720);
  assert.equal(a.operatingHours, 8784 - 744 - 720);
  const b = estimate({startMonth:7, maintenanceMonth:10, maintenanceHours:24});
  assert.equal(b.months[6].maintenanceHours, 0); assert.equal(b.months[9].operatingHours, 720);
  near(b.annual, 2.6352);
  const stopped = estimate({startMonth:12, maintenanceHours:744});
  assert.equal(stopped.annual + stopped.meanMW + stopped.runningMW + stopped.maxMW, 0);
});

test('拒绝投产前检修、跨年超长检修、重复扣除和缺失参数，不将空白转换成零', () => {
  for (const input of [
    {startMonth:7, maintenanceMonth:6, maintenanceHours:1}, {startMonth:12, maintenanceHours:745},
    {maintenanceMonth:12, maintenanceHours:745}, {startYear:2027, maintenanceHours:1},
    {maintenanceHours:-1}, {maintenanceHours:3.5}, {maintenanceHours:null}, {maintenanceMonth:13},
    {year:null}, {year:2026.5}, {startYear:''}, {startMonth:0}, {startMonth:13}, {gridPct:null},
    {stockPct:71, migrationPct:30}, {migrationPct:-1}, {gridPct:101}, {util:null}, {pue:0},
    {itMW:-1}, {itMW:Infinity}, {occupancy:''}, {basis:'unknown'}
  ]) assert.equal(estimate(input), null, JSON.stringify(input));
});

test('存量和区内迁移只各扣一次；自备、网供和净新增分别平衡，合法零值不补数', () => {
  const a = estimate({stockPct:20, migrationPct:30, gridPct:75});
  near(a.stock, 1.0512); near(a.migration, 1.5768); near(a.net, 2.628);
  near(a.grid, 3.942); near(a.selfSupply, 1.314); near(a.netGrid, 1.971); near(a.netSelf, 0.657);
  near(a.netGridMaxMW, 37.5);
  for (const input of [{occupancy:0}, {itMW:0}, {util:0}]) {
    const zero = estimate(input);
    assert.equal(zero.annual + zero.maxMW + zero.estimatedPeak + zero.netGridMaxMW, 0);
  }
  for (const input of [{stockPct:100}, {migrationPct:100}, {stockPct:25, migrationPct:75}, {gridPct:0}]) {
    const x = estimate(input);
    near(x.annual, 5.256); assert.equal(x.netGrid + x.netGridMaxMW, 0);
  }
  near(estimate({gridPct:0}).netSelf, 5.256);
});

test('年电量逐月可复算；平均功率按小时加权，年负荷上限取月最大值而非相加', () => {
  for (const basis of ['it','meter']) for (const year of [2026, 2028]) {
    const a = estimate({basis, year, startMonth:2, maintenanceMonth:5, maintenanceHours:800,
      stockPct:10, migrationPct:15, gridPct:64, itMW:420, occupancy:93, util:68, pue:1.22});
    assert.equal(a.months.length, 12);
    for (const field of ['hours','operatingHours','maintenanceHours','energy','equipment','stock','migration','net','grid','selfSupply','netGrid','netSelf'])
      near(a.months.reduce((s, m) => s + m[field], 0), a[field]);
    for (const m of a.months) {
      near(m.energy, m.meanMW * m.hours / 1e5); near(m.energy, m.grid + m.selfSupply);
      near(m.energy, m.stock + m.migration + m.net); near(m.net, m.netGrid + m.netSelf);
      assert.ok(m.meanMW <= m.estimatedPeak && m.estimatedPeak <= m.maxMW);
    }
    near(a.meanMW * a.hours / 1e5, a.annual);
    assert.equal(a.netGridMaxMW, Math.max(...a.months.map(m => m.netGridMaxMW)));
  }
});

test('同一时刻按运行均值叠加净新增网供负荷，未投产、检修、真零和缺失基数分开处理', () => {
  const input = {year:2026, startMonth:7, maintenanceHours:24, stockPct:20, migrationPct:30, gridPct:75};
  const point = (typicalAt, baseMW) => estimate({...input, typicalAt, baseMW}).typical;
  assert.equal(point('2026-06-30T23:00', 1000).afterMW, 1000);
  assert.equal(point('2026-07-01T23:59', 1000).afterMW, 1000);
  assert.equal(point('2026-07-02T00:00', 1000).afterMW, 1022.5);
  assert.equal(point('2026-07-02T00:00', 0).afterMW, 22.5);
  for (const missing of ['', null, undefined, -1]) assert.equal(point('2026-07-02T00:00', missing), null);
  for (const badDate of [null, '', '2026-02-29T19:00', '2027-07-02T00:00', '2026-02-28']) assert.equal(point(badDate, 1), null);
});

test('实际算力组件：预设和滑块联动，CSV 保留参数及未取整电量，非法输入清除旧结果并阻止下载', async () => {
  // Minimal in-memory DOM: run the production tool and download handler without a browser or network.
  const window = {}, nodes = new Map(), downloads = [];
  const node = id => {
    if (!nodes.has(id)) nodes.set(id, {dataset:{}, setAttribute(){}, addEventListener(name,fn){this[name]=fn;}});
    return nodes.get(id);
  };
  const host = node('host');
  host.querySelector = node;
  host.querySelectorAll = query => {
    const data = query === '[data-key]' ? 'key' : 'preset';
    return Array.from(host.innerHTML.matchAll(new RegExp(`<[^>]*data-${data}="([^"]+)"[^>]*>`, 'g')), ([tag,name])=>{
      const el = node(name); el.dataset[data]=name;
      el.type = tag.match(/type="([^"]+)"/)?.[1]; el.dataset.digits = tag.match(/data-digits="([^"]+)"/)?.[1];
      return el;
    });
  };
  vm.runInNewContext(code, {
    window, Blob, URL:{createObjectURL(blob){downloads.push(blob); return 'blob:test';}, revokeObjectURL(){}},
    document:{body:{append(){}},createElement:()=>({click(){},remove(){}})}, setTimeout:fn=>fn()
  });
  window.LabParkSchedule.mount(host,{model:{references:[{label:'原始参照',value:16.4,src:'ref'}]}},s=>s);
  const enter = (key,value) => { const target=node(key); target.value=String(value); host.input({target}); };
  const summary = node('[data-park-summary]'), download = node('[data-park-export]');
  node('example').click(); assert.match(summary.innerHTML,/5\.26/);
  enter('basis','meter'); assert.match(summary.innerHTML,/4\.20/);
  enter('pue',1.42); assert.match(summary.innerHTML,/4\.20/);
  assert.match(node('[data-park-reference]').innerHTML,/原始参照\[ref\].*16\.40/);
  node('example').click(); enter('startMonth',7); enter('maintenanceHours',24);
  enter('stockPct',20); enter('migrationPct',30); enter('gridPct',75);
  enter('typicalAt','2026-07-02T18:00'); enter('baseMW',1000);
  assert.match(node('[data-park-point]').innerHTML,/1,022\.50 MW/);
  assert.equal(node('[data-park-charts]').innerHTML.match(/class="park-compare"/g).length, 2);
  assert.equal(node('[data-park-months]').innerHTML.match(/scope="row"/g).length, 13);
  download.click();
  const csv = (await downloads[0].text()).split('\r\n').map(line=>line.split(','));
  assert.equal(csv.length, 14); assert.ok(csv.every(line=>line.length===csv[0].length));
  const cell = (i,label) => csv[i][csv[0].indexOf(label)];
  assert.equal(cell(7,'运行小时'),'720'); assert.equal(cell(13,'园区用电(亿千瓦时)'),'2.6352');
  assert.equal(cell(13,'净增网供(亿千瓦时)'),'0.9882'); assert.equal(cell(13,'PUE'),'1.25');
  assert.equal(cell(13,'区内迁移(%)'),'30'); assert.equal(cell(13,'容量口径'),'IT');
  enter('gridPct',''); assert.equal(download.disabled,true);
  assert.equal(node('[data-park-months]').innerHTML,''); download.click(); assert.equal(downloads.length,1);
  enter('gridPct',0); assert.equal(download.disabled,false);
  enter('maintenanceHours',4417); assert.match(summary.textContent,/最多 4416 小时/);
  node('example').click(); assert.equal(download.disabled,false); assert.equal(node('baseMW').value,'');
});
