(() => {
'use strict';
const base = './assets/public-data/';
const south = ['44', '45', '53', '52', '46'];
const generationUnit = '亿千瓦时';
const fuelNames = {coal: '原煤产量', oil: '原油产量', gas: '天然气产量'};
const genNames = {
total: '总发电量',
coalpower: '煤电发电量',
hydro: '水力发电量',
wind: '风力发电量',
solar: '太阳能发电量',
nuclear: '核能发电量'
};
const inks = ['#E0F2FE', '#BAE6FD', '#7DD3FC', '#38BDF8', '#0284C7', '#0369A1'];
const format = (v, d = 2) => Number.isFinite(v) ? v.toLocaleString('zh-CN', {maximumFractionDigits: d}) : '暂无同口径数据';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const short = s => String(s || '').replace(/维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市/g, '');
const fetchJson = async f => {
const r = await fetch(base + f);
if (!r.ok) throw Error(f);
return r.json();
};
let atlasPromise;

const DIM_SPECS = {
balance: {
kicker: '省际源荷平衡与西电东送互济 · 2025年度实绩（点选省份点亮跨区送受电通道）',
title: '中国 31 省电力供需观象台',
metrics: [
['netImport', '省际净受入 / 净外送差额（用电−发电）'],
['selfSuff', '本省发电自给率（发电÷用电 %）']
]
},
demand: {
kicker: '全社会用电规模与增长动能 · 31省实测库',
title: '中国分省用电需求与增长图谱',
metrics: [
['demand2025', '2025 全社会用电总量（亿千瓦时）'],
['cagr14', '“十四五”用电年均复合增速（%）'],
['perCapita', '2025 人均全社会用电量（千瓦时/人）']
]
},
gen: {
kicker: '分电源出力结构与月度高频追踪 · Ember & 统计局',
title: '中国分省分电源发电与清洁转型地图',
metrics: [
['cleanPct', '2025 水核风光清洁发电量占比（%）'],
['total', '总发电量（支持月度/年度切换）'],
['coalpower', '煤电发电量（月度/年度）'],
['hydro', '水力发电量（月度/年度）'],
['wind', '风力发电量（月度/年度）'],
['solar', '太阳能发电量（月度/年度）'],
['nuclear', '核能发电量（月度/年度）']
]
},
climate: {
kicker: '气象度日温敏弹性与四大流域来水预警 · ERA5',
title: '中国分省负荷温敏弹性与水文保供图谱',
metrics: [
['tempVal', '度夏/度冬 1℃ 极端气温负荷弹性（%/℃）'],
['cleanHydro', '水电及清洁电源结构支撑度（%）']
]
}
};

function singleSeriesChart(values, labels, units) {
const good = values.filter(Number.isFinite);
if (!good.length) return '<p class="at-muted">此时间窗口暂无观测。</p>';
const hi = Math.max(...good), lo = Math.min(...good), w = 248, h = 64;
const x = i => 6 + i * (w - 12) / Math.max(1, values.length - 1);
const y = v => hi === lo ? 30 : 6 + (hi - v) / (hi - lo) * (h - 14);
let prev = false, d = '', dots = '';
values.forEach((v, i) => {
if (!Number.isFinite(v)) { prev = false; return; }
d += (prev ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1);
prev = true;
dots += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(v).toFixed(1) + '" r="2.2"><title>' + esc(labels[i]) + ' · ' + format(v) + ' ' + units + '</title></circle>';
});
return '<svg viewBox="0 0 ' + w + ' ' + h + '" aria-label="所选地区指标趋势" role="img"><path d="M4 ' + (h - 6) + 'H' + (w - 4) + '" stroke="#E2E8F0"/><path d="' + d + '" fill="none" stroke="#0284C7" stroke-width="2.2" stroke-linecap="round"/><g fill="#0284C7">' + dots + '</g></svg><div class="at-axis"><span>' + esc(labels[0]) + '</span><span>' + esc(labels.at(-1)) + '</span></div>';
}

function dualScissorChart(pm, years) {
if (!pm || !Array.isArray(pm.demHist) || !Array.isArray(pm.genHist)) return '';
const all = [...pm.demHist, ...pm.genHist].filter(Number.isFinite);
if (all.length < 4) return '';
const lo = Math.min(...all) * 0.9, hi = Math.max(...all) * 1.06;
const w = 248, h = 62;
const x = i => 6 + i * (w - 12) / Math.max(1, years.length - 1);
const y = v => 6 + (hi - v) / (hi - lo || 1) * (h - 14);
const pathOf = arr => {
let started = false;
return arr.map((v, i) => {
if (!Number.isFinite(v)) return '';
const cmd = started ? 'L' : 'M';
started = true;
return cmd + x(i).toFixed(1) + ',' + y(v).toFixed(1);
}).filter(Boolean).join(' ');
};
const lx = x(years.length - 1).toFixed(1);
return '<svg viewBox="0 0 ' + w + ' ' + h + '" aria-label="2020至2025发用电双线演变" role="img">' +
'<line x1="4" y1="' + (h - 6) + '" x2="' + (w - 4) + '" y2="' + (h - 6) + '" stroke="#E2E8F0"/>' +
'<path d="' + pathOf(pm.demHist) + '" fill="none" stroke="#EA580C" stroke-width="2.2" stroke-linecap="round"/>' +
'<path d="' + pathOf(pm.genHist) + '" fill="none" stroke="#0D9488" stroke-width="2.2" stroke-linecap="round"/>' +
'<circle cx="' + lx + '" cy="' + y(pm.demHist.at(-1)).toFixed(1) + '" r="2.8" fill="#EA580C"/>' +
'<circle cx="' + lx + '" cy="' + y(pm.genHist.at(-1)).toFixed(1) + '" r="2.8" fill="#0D9488"/>' +
'</svg>' +
'<div class="at-axis"><span>' + esc(years[0]) + '—' + esc(years.at(-1)) + '（橙:用电 / 青:发电）</span><span>亿度</span></div>';
}

function buildDonutSvg(segs, topLbl, bigVal) {
const r = 33, c = 2 * Math.PI * r;
let acc = 0;
const arcs = segs.map(s => {
const len = Math.max(0, Number(s[1]) / 100 * c);
const html = '<circle cx="42" cy="42" r="' + r + '" fill="none" stroke="' + s[2] + '" stroke-width="9" stroke-dasharray="' + Math.max(0, len - 1.4).toFixed(1) + ' ' + c.toFixed(1) + '" stroke-dashoffset="' + (-acc).toFixed(1) + '" transform="rotate(-90 42 42)"/>';
acc += len;
return html;
}).join('');
return '<svg viewBox="0 0 84 84" width="82" height="82" class="at-donut-svg" aria-hidden="true">' +
'<circle cx="42" cy="42" r="' + r + '" fill="none" stroke="#EDF2F7" stroke-width="9"/>' +
arcs +
'<text x="42" y="38" text-anchor="middle" font-size="8.2" fill="#64748B" font-weight="600">' + esc(topLbl) + '</text>' +
'<text x="42" y="51" text-anchor="middle" font-size="11.5" fill="#0F172A" font-weight="800">' + esc(bigVal) + '</text>' +
'</svg>';
}

class ProvinceEnergyMap extends HTMLElement {
async connectedCallback() {
this.viewMode = 'map';
this.dim = 'balance';
this.metric = 'netImport';
this.freq = 'monthly';
this.period = '';
this.roleFilter = 'all';
this.innerHTML = '<p class="at-status" role="status">正在读取全国 31 省电力供需平衡与多维实测图谱…</p>';
try {
atlasPromise ||= Promise.all([
fetchJson('china-areas.json'),
fetchJson('generation.json'),
fetchJson('provincial-supply-demand-atlas.json').catch(() => null)
]).catch(e => { atlasPromise = null; throw e; });
[this.geo, this.data, this.sd] = await atlasPromise;
if (!this.isConnected) return;

this.scope = this.getAttribute('scope') === 'south' ? 'south' : 'all';
const attrCode = this.getAttribute('focus-code') || '';
this.regions = this.geo.features.filter(f => f.code !== 'sea');
const validCodes = new Set(this.regions.map(f => f.code));
if (attrCode && validCodes.has(attrCode)) {
this.code = attrCode;
if (this.scope === 'south' && !south.includes(this.code)) this.scope = 'all';
} else {
this.code = this.sd ? '44' : (this.scope === 'south' ? '44' : '37');
}
if (!this.sd) {
this.dim = 'gen';
this.metric = 'total';
}

this.fuels = {};
const regionByShort = new Map(this.regions.map(f => [short(f.name), f.code]));
for (const item of window.LabIntelData?.provinces?.series || []) {
const fk = Object.keys(fuelNames).find(k => fuelNames[k] === item.name);
const code = regionByShort.get(item.region);
if (!fk || !code || item.frequency !== '年度') continue;
const group = this.fuels[fk] ||= {unit: item.unit, rows: {}, links: {}};
group.rows[code] = Object.fromEntries(item.points.filter(p => Number.isFinite(p.value)).map(p => [p.period, p.value]));
for (const p of item.points) if (p.url) group.links[p.period] = p.url;
}
this.build();
} catch {
if (this.isConnected) {
this.innerHTML = '<p class="at-status">地图数据暂时无法读取。<button type="button">重试</button></p>';
this.querySelector('button')?.addEventListener('click', () => this.connectedCallback());
}
}
}

allowed(code) {
if (code === 'sea') return false;
if (this.scope === 'south') return south.includes(code);
const pm = this.sd?.provinces?.[code];
if (this.roleFilter === 'importer') return Boolean(pm && pm.netImport >= 0);
if (this.roleFilter === 'exporter') return Boolean(pm && pm.netImport < 0);
return true;
}

isTimeSeriesMetric(m) {
return Boolean(genNames[m] || this.fuels[m]);
}

metricChoicesForDim() {
const baseList = [...(DIM_SPECS[this.dim]?.metrics || DIM_SPECS.gen.metrics)];
if (this.dim === 'gen' && this.scope === 'south') {
for (const [fk, fn] of Object.entries(fuelNames)) {
if (this.fuels[fk]) baseList.push([fk, fn + '（南方五省年度）']);
}
}
return baseList;
}

evalProvince(code) {
const pm = this.sd?.provinces?.[code];
const m = this.metric;
if (!this.isTimeSeriesMetric(m) && pm) {
if (m === 'netImport') {
const v = pm.netImport;
const col = v <= -1400 ? '#0D9488' : v <= -600 ? '#14B8A6' : v <= -150 ? '#6EE7B7'
: v >= 1400 ? '#EA580C' : v >= 600 ? '#FB923C' : v >= 150 ? '#FDBA74' : '#CBD5E1';
return {val: v, unit: '亿千瓦时', color: col, text: (v >= 0 ? '净受入 +' : '净外送 −') + format(Math.abs(v), 1) + ' 亿度'};
}
if (m === 'selfSuff') {
const v = pm.selfSuff;
const col = v >= 135 ? '#0D9488' : v >= 108 ? '#2DD4BF' : v >= 95 ? '#CBD5E1' : v >= 78 ? '#FDBA74' : '#EA580C';
return {val: v, unit: '%', color: col, text: '自给率 ' + format(v, 1) + '%'};
}
if (m === 'demand2025') {
const v = pm.demand2025;
const col = v >= 7500 ? '#0F766E' : v >= 5000 ? '#0D9488' : v >= 3200 ? '#2DD4BF' : v >= 1800 ? '#99F6E4' : '#CCFBF1';
return {val: v, unit: '亿千瓦时', color: col, text: format(v, 1) + ' 亿度'};
}
if (m === 'cagr14') {
const v = pm.cagr14;
const col = v >= 8.0 ? '#0D9488' : v >= 6.5 ? '#14B8A6' : v >= 5.0 ? '#5EEAD4' : '#CCFBF1';
return {val: v, unit: '%/年', color: col, text: '十四五 +' + format(v, 1) + '%/年'};
}
if (m === 'perCapita') {
const v = pm.perCapita;
const col = v >= 13000 ? '#0284C7' : v >= 9500 ? '#38BDF8' : v >= 6800 ? '#7DD3FC' : '#E0F2FE';
return {val: v, unit: '千瓦时/人', color: col, text: format(v, 0) + ' 度/人'};
}
if (m === 'cleanPct' || m === 'cleanHydro') {
const v = pm.cleanPct;
const col = v >= 70 ? '#059669' : v >= 45 ? '#10B981' : v >= 30 ? '#6EE7B7' : '#D1FAE5';
return {val: v, unit: '%', color: col, text: '清洁占比 ' + format(v, 1) + '%'};
}
if (m === 'tempVal') {
const v = pm.tempVal;
const col = v >= 4.2 ? '#EA580C' : v >= 3.3 ? '#FB923C' : v >= 2.6 ? '#FDBA74' : '#FED7AA';
return {val: v, unit: '%/℃', color: col, text: '温敏 +' + format(v, 1) + '%/℃'};
}
}
const v = this.table?.[code]?.[this.ix] ?? null;
const col = Number.isFinite(v)
? inks[Math.min(5, Math.floor(Math.sqrt(Math.max(0, v) / Math.max(this.topVal || 1, 1)) * 6))]
: 'url(#atlas-nd)';
return {
val: v,
unit: this.unit || generationUnit,
color: col,
text: Number.isFinite(v) ? format(v, 2) + ' ' + (this.unit || generationUnit) : '暂无同口径数据'
};
}

build() {
this.onclick = e => {
const dimBtn = e.target.closest('[data-mdim]');
if (dimBtn) {
this.dim = dimBtn.dataset.mdim;
const firstMetric = this.metricChoicesForDim()[0]?.[0] || 'total';
this.metric = this.dim === 'gen' ? 'cleanPct' : firstMetric;
if (this.dim === 'gen') this.freq = 'monthly';
this.draw();
return;
}
const vBtn = e.target.closest('[data-mview]');
if (vBtn) { this.viewMode = vBtn.dataset.mview; this.draw(); return; }
const sBtn = e.target.closest('[data-scope]');
if (sBtn) {
const sc = sBtn.dataset.scope;
if (sc === 'importer' || sc === 'exporter') {
this.scope = 'all';
this.roleFilter = sc;
} else {
this.scope = sc;
this.roleFilter = 'all';
}
if (!this.allowed(this.code)) {
const first = this.regions.find(f => this.allowed(f.code) && this.sd?.provinces?.[f.code]);
this.code = first ? first.code : '44';
}
this.draw();
return;
}
const rRow = e.target.closest('[data-pick-code]');
if (rRow) { this.code = rRow.dataset.pickCode; this.draw(); return; }
const pEl = e.target.closest('.at-main [data-area]');
if (pEl && this.allowed(pEl.dataset.area) && (this.sd?.provinces?.[pEl.dataset.area] || this.table?.[pEl.dataset.area])) {
this.code = pEl.dataset.area;
this.draw();
}
};

this.onchange = e => {
const k = e.target.dataset?.key;
if (!k) return;
this[k] = e.target.value;
if (k === 'metric' && this.fuels[this.metric]) this.freq = 'yearly';
if (k === 'freq') {
this.period = '';
if (this.freq === 'monthly' && this.fuels[this.metric]) this.metric = 'total';
}
this.draw();
};

this.draw();
}

draw() {
const spec = DIM_SPECS[this.dim] || DIM_SPECS.gen;
const choices = this.metricChoicesForDim();
if (!choices.some(([k]) => k === this.metric)) this.metric = choices[0][0];

const eligible = this.regions.filter(f => this.allowed(f.code));
const selected = eligible.find(f => f.code === this.code) || eligible[0];
this.code = selected.code;

const isTs = this.isTimeSeriesMetric(this.metric);
const fuel = this.fuels[this.metric];
let ticks = ['2025'];
if (isTs) {
this.unit = fuel ? fuel.unit : generationUnit;
const source = this.data.frequencies[this.freq] || this.data.frequencies.monthly;
ticks = fuel
? [...new Set(Object.values(fuel.rows).flatMap(row => Object.keys(row)))].sort()
: source.periods;
if (!ticks.includes(this.period)) this.period = ticks.at(-1);
this.ix = ticks.indexOf(this.period);
this.table = fuel
? Object.fromEntries(Object.entries(fuel.rows).map(([c, row]) => [c, ticks.map(t => row[t] ?? null)]))
: source.metrics[this.metric];
const nums = eligible.map(f => this.table?.[f.code]?.[this.ix]).filter(Number.isFinite).sort((a, b) => a - b);
this.topVal = nums.at(-1) || 1;
}

const labelCodes = new Set(['65','54','15','23','62','63','51','53','45','44','42','41','37','36','32','43','21','35','61','14','52','33','13','64','11','31']);
let leftStageHtml = '';

if (this.viewMode === 'map') {
const defs = '<defs><pattern id="atlas-nd" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#E2E8F0"/><path d="M-1 1l2-2m-1 7l6-6m-1 7l2-2" stroke="#CBD5E1" stroke-width=".9"/></pattern></defs>';
const paths = this.geo.features.map(f => {
const c = f.code, sea = c === 'sea';
if (sea) return '<path d="' + f.d + '" fill="none" class="at-sea" aria-hidden="true"/>';
const hasData = Boolean(this.sd?.provinces?.[c] || this.table?.[c]);
const on = hasData && this.allowed(c);
const picked = c === this.code;
const ev = hasData ? this.evalProvince(c) : null;
const fill = hasData ? ev.color : '#E2E8F0';
const cls = (on ? 'at-active' : 'at-out') + (picked ? ' at-picked' : '');
return '<path data-area="' + c + '" d="' + f.d + '" fill="' + fill + '" class="' + cls + '" fill-rule="evenodd" vector-effect="non-scaling-stroke"' +
' role="button" tabindex="' + (picked ? '0' : '-1') + '" aria-pressed="' + picked + '" aria-label="' + esc(f.name + ' ' + (ev ? ev.text : '')) + '"/>';
}).join('');

let corridorSvg = '';
let corridorHudHtml = '';
if (this.dim === 'balance' && Array.isArray(this.sd?.corridors)) {
const activeArcs = this.sd.corridors.filter(a => a.from === this.code || a.to === this.code);
corridorSvg = activeArcs.map((a, idx) => {
const [x1, y1] = a.p1, [x2, y2] = a.p2;
const curveSign = (idx % 2 === 1) ? 0.16 : -0.2;
const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + Math.hypot(x2 - x1, y2 - y1) * curveSign;
const strokeCol = a.to === this.code ? '#EA580C' : '#0D9488';
const dPath = 'M' + x1 + ',' + y1 + ' Q' + mx.toFixed(1) + ',' + my.toFixed(1) + ' ' + x2 + ',' + y2;
return '<g>' +
'<path class="at-corridor-halo" d="' + dPath + '"/>' +
'<path class="at-corridor-arc" d="' + dPath + '" stroke="' + strokeCol + '" stroke-width="' + (idx === 0 ? '2.4' : '1.9') + '"/>' +
'<circle cx="' + x1 + '" cy="' + y1 + '" r="3.1" fill="#FFFFFF" stroke="' + strokeCol + '" stroke-width="1.9"/>' +
'<circle cx="' + x2 + '" cy="' + y2 + '" r="3.9" fill="' + strokeCol + '" stroke="#FFFFFF" stroke-width="1.2"/>' +
'</g>';
}).join('');
if (activeArcs.length) {
corridorHudHtml = '<div class="at-corridor-hud">' + activeArcs.slice(0, 3).map(a => {
const col = a.to === this.code ? '#EA580C' : '#0D9488';
return '<span class="at-corridor-chip"><i style="background:' + col + '"></i>' + esc(a.label) + ' <strong style="color:' + col + '">' + format(a.vol, 0) + '亿</strong></span>';
}).join('') + '</div>';
}
}

const labels = this.regions.filter(f => labelCodes.has(f.code) && f.center).map(f =>
'<text x="' + f.center[0] + '" y="' + f.center[1] + '" text-anchor="middle" dominant-baseline="central">' + esc(short(f.name)) + '</text>'
).join('');

const insetPaths = this.geo.features.filter(f => ['sea','44','45','46','71','81','82'].includes(f.code)).map(f => {
if (f.code === 'sea') return '<path d="' + f.d + '" fill="none" class="at-sea"/>';
const hasP = Boolean(this.sd?.provinces?.[f.code] || this.table?.[f.code]);
const fill = hasP ? this.evalProvince(f.code).color : '#E2E8F0';
return '<path data-area="' + f.code + '" d="' + f.d + '" fill="' + fill + '" fill-rule="evenodd" vector-effect="non-scaling-stroke"/>';
}).join('');

let legendHtml = '';
if (this.metric === 'netImport') {
legendHtml = '<span style="color:#0F766E;font-weight:600">净外送 (-3,231亿)</span><i style="background:linear-gradient(90deg,#0D9488,#6EE7B7,#CBD5E1,#FDBA74,#EA580C)"></i><span style="color:#C2410C;font-weight:600">净受入 (+2,119亿)</span><span class="at-nokey">点选省份点亮动态送受电通道</span>';
} else if (this.metric === 'selfSuff') {
legendHtml = '<span style="color:#C2410C;font-weight:600">受端 (&lt;80%)</span><i style="background:linear-gradient(90deg,#EA580C,#FDBA74,#CBD5E1,#2DD4BF,#0D9488)"></i><span style="color:#0F766E;font-weight:600">外送 (&gt;135%)</span>';
} else if (isTs) {
legendHtml = '<span>0</span><i style="background:linear-gradient(90deg,' + inks.join(',') + ')"></i><span>' + format(this.topVal, 1) + ' ' + this.unit + '</span><span class="at-nokey">▨ 缺数</span>';
} else {
const curEv = this.evalProvince(this.code);
const grad = this.metric === 'tempVal' ? '#FED7AA,#FB923C,#EA580C' : this.metric === 'perCapita' ? '#E0F2FE,#38BDF8,#0284C7' : '#CCFBF1,#2DD4BF,#0F766E';
legendHtml = '<span>低值</span><i style="background:linear-gradient(90deg,' + grad + ')"></i><span>高值（' + esc(curEv.unit) + '）</span>';
}

leftStageHtml =
'<div class="at-geo">' +
corridorHudHtml +
'<svg class="at-main" viewBox="' + this.geo.view.join(' ') + '" role="group" aria-label="中国省级能源电力多维地图">' + defs + paths + labels + corridorSvg + '</svg>' +
'<div class="at-inset"><svg viewBox="' + this.geo.inset.join(' ') + '" aria-hidden="true"><g>' + insetPaths + '</g></svg><span>南海诸岛</span></div>' +
'<output class="at-tooltip" hidden></output>' +
'</div>' +
'<div class="at-legend">' + legendHtml + '</div>';
} else {
const rows = eligible
.map(f => ({code: f.code, name: short(f.name), ev: this.evalProvince(f.code)}))
.filter(r => Number.isFinite(r.ev.val))
.sort((a, b) => Math.abs(b.ev.val) - Math.abs(a.ev.val));
const maxAbs = Math.max(1, ...rows.map(r => Math.abs(r.ev.val)));
leftStageHtml = '<div class="at-rank-box">' + rows.map(r => {
const wPct = Math.max(4, Math.round(Math.abs(r.ev.val) / maxAbs * 100));
return '<div class="at-rank-row' + (r.code === this.code ? ' is-picked' : '') + '" data-pick-code="' + r.code + '">' +
'<strong>' + esc(r.name) + '</strong>' +
'<div class="at-bal-track"><i style="width:' + wPct + '%;background:' + r.ev.color + '"></i></div>' +
'<span style="text-align:right;font-variant-numeric:tabular-nums;font-weight:650">' + (r.ev.val > 0 && this.metric === 'netImport' ? '+' : '') + format(r.ev.val, 1) + '</span>' +
'</div>';
}).join('') + '</div>';
}

const pm = this.sd?.provinces?.[this.code];
const curEval = this.evalProvince(this.code);
let detailHtml = '';

if (pm) {
const isRecv = pm.netImport >= 0;
const cleanGen = pm.gen2025 * (pm.cleanPct / 100);
const thermalGen = Math.max(0, pm.gen2025 - cleanGen);
let segs = [], cTop = '', cBig = '';
if (isRecv) {
const imp = Math.max(0, pm.netImport), tot = pm.demand2025 || 1;
const cPct = (cleanGen / tot * 100).toFixed(1), tPct = (thermalGen / tot * 100).toFixed(1), iPct = (imp / tot * 100).toFixed(1);
cTop = '外电受入比'; cBig = iPct + '%';
segs = [['本地清洁 ' + cPct + '%', cPct, '#0D9488'], ['本地火电 ' + tPct + '%', tPct, '#64748B'], ['净受入外电 ' + iPct + '%', iPct, '#EA580C']];
} else {
const exp = Math.abs(pm.netImport), gen = pm.gen2025 || 1;
const expPct = (exp / gen * 100).toFixed(1);
const lcPct = (pm.cleanPct * (1 - exp / gen)).toFixed(1);
const ltPct = Math.max(0, 100 - Number(expPct) - Number(lcPct)).toFixed(1);
cTop = '清洁发电比'; cBig = format(pm.cleanPct, 1) + '%';
segs = [['本省清洁 ' + lcPct + '%', lcPct, '#0D9488'], ['本省火电 ' + ltPct + '%', ltPct, '#64748B'], ['净外送电 ' + expPct + '%', expPct, '#0284C7']];
}

let chartHtml = '';
if (isTs) {
const a = Math.max(0, this.ix - (this.freq === 'monthly' ? 11 : 9));
const pSlice = ticks.slice(a, this.ix + 1);
const pts = pSlice.map((_, i) => this.table?.[this.code]?.[a + i] ?? null);
chartHtml = singleSeriesChart(pts, pSlice, this.unit);
} else {
chartHtml = dualScissorChart(pm, this.sd.years || ['2020','2021','2022','2023','2024','2025']);
}

detailHtml =
'<div>' +
'<div class="at-dt-top">' +
'<span class="at-role-tag' + (isRecv ? ' is-recv' : '') + '">' + esc(pm.role || (isRecv ? '净受入负荷中心' : '净外送能源基地')) + '</span>' +
'<span class="at-meta">' + (isTs ? (esc(this.period) + ' · ') : '') + '全国用电第 ' + (pm.rank2025 || '—') + ' 位</span>' +
'</div>' +
'<div class="at-donut-row">' +
buildDonutSvg(segs, cTop, cBig) +
'<div>' +
'<h3>' + esc(pm.name) + '</h3>' +
'<div class="at-donut-leg">' + segs.map(s => '<span><i style="background:' + s[2] + '"></i>' + esc(s[0]) + '</span>').join('') + '</div>' +
'</div>' +
'</div>' +
'<div class="at-history">' + chartHtml + '</div>' +
'<div class="at-mini-grid">' +
'<div class="at-mini-tile"><span>当前指标</span><strong style="color:' + (isRecv && this.metric === 'netImport' ? '#EA580C' : '#0F766E') + '">' + esc(curEval.text) + '</strong></div>' +
'<div class="at-mini-tile"><span>本省发电自给率</span><strong>' + format(pm.selfSuff, 1) + '%</strong></div>' +
'<div class="at-mini-tile"><span>2025用电 / 十四五增速</span><strong>' + format(pm.demand2025, 0) + '亿 · +' + format(pm.cagr14, 1) + '%</strong></div>' +
'<div class="at-mini-tile"><span>水核风光比 · 人均用电</span><strong>' + format(pm.cleanPct, 1) + '% · ' + format(pm.perCapita, 0) + '度</strong></div>' +
'</div>' +
'<p class="at-weather-note">' + esc(pm.weatherText || '') + '</p>' +
'</div>' +
'<div class="at-deep-links">' +
'<a href="#demand/cn-' + esc(this.code) + '">分省发用详情 ↗</a>' +
'<a href="#policy/cn-plans">十五五规划台账 ↗</a>' +
'<a href="#short-term/' + esc(pm.stId || 'ST-CN-01') + '">迎峰保供专报 ↗</a>' +
'</div>';
} else {
detailHtml =
'<div class="at-meta">' + esc(this.period) + '</div>' +
'<h3>' + esc(selected.name) + '</h3>' +
'<strong class="at-number">' + esc(curEval.text) + '</strong>';
}

const sourceRaw = fuel ? (fuel.links[this.period] || 'https://www.stats.gov.cn/sj/ndsj/') : (this.data.frequencies[this.freq]?.raw || this.data.source);
const activeScopeKey = this.scope === 'south' ? 'south' : (this.roleFilter !== 'all' ? this.roleFilter : 'all');

this.innerHTML =
'<div class="at-head">' +
'<div><div class="at-kicker">' + esc(spec.kicker) + '</div><h2>' + esc(spec.title) + '</h2></div>' +
'<div style="display:flex;align-items:center;gap:7px;flex-wrap:wrap">' +
'<div class="at-view-switch" role="group" aria-label="切换图表形式">' +
'<button type="button" data-mview="map" aria-pressed="' + (this.viewMode === 'map') + '">分省地图</button>' +
'<button type="button" data-mview="rank" aria-pressed="' + (this.viewMode === 'rank') + '">31省排行</button>' +
'</div>' +
'<div class="at-seg" role="group" aria-label="研究地域">' +
[['all','全国'],['south','南方五省区'],['importer','净受入省'],['exporter','净外送省']].map(([k, lbl]) =>
'<button type="button" data-scope="' + k + '" aria-pressed="' + (activeScopeKey === k) + '">' + lbl + '</button>'
).join('') +
'</div>' +
'</div>' +
'</div>' +
(this.sd ? (
'<div class="at-dim-bar">' +
'<div class="at-dim-pills" role="tablist" aria-label="业务分析视角切换">' +
[['balance','① 源荷平衡与互济'],['demand','② 用电需求与动能'],['gen','③ 清洁与分电源出力'],['climate','④ 温敏与流域保供']].map(([k, lbl]) =>
'<button type="button" class="at-dim-btn" data-mdim="' + k + '" aria-pressed="' + (this.dim === k) + '">' + lbl + '</button>'
).join('') +
'</div>' +
'</div>'
) : '') +
'<div class="at-filters">' +
'<label>当前指标<select data-key="metric">' +
choices.map(([id, n]) => '<option value="' + id + '"' + (id === this.metric ? ' selected' : '') + '>' + esc(n) + '</option>').join('') +
'</select></label>' +
(isTs ? (
'<label>频率<select data-key="freq"><option value="monthly"' + (this.freq === 'monthly' ? ' selected' : '') + '>月度</option><option value="yearly"' + (this.freq === 'yearly' ? ' selected' : '') + '>年度</option></select></label>' +
'<label>统计期<select data-key="period">' + ticks.slice().reverse().map(t => '<option value="' + t + '"' + (t === this.period ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>'
) : '') +
'<label>焦点省区<select data-key="code">' +
eligible.filter(f => this.sd?.provinces?.[f.code] || this.table?.[f.code]).map(f => '<option value="' + f.code + '"' + (f.code === this.code ? ' selected' : '') + '>' + esc(f.name) + '</option>').join('') +
'</select></label>' +
'</div>' +
'<div class="at-work is-upgraded">' +
'<div class="at-map-col">' + leftStageHtml + '</div>' +
'<aside class="at-detail is-upgraded" aria-live="polite">' + detailHtml + '</aside>' +
'</div>' +
'<div class="at-notes">' +
'<span>统计来源 <a href="https://www.nea.gov.cn/" target="_blank" rel="noopener">国家能源局 ↗</a> · <a href="https://www.stats.gov.cn/sj/ndsj/" target="_blank" rel="noopener">国家统计局 ↗</a> · <a class="at-source" href="' + esc(this.data.source) + '" target="_blank" rel="noopener">Ember 月度电力序列 ↗</a> · <a class="at-raw" href="' + esc(sourceRaw) + '" target="_blank" rel="noopener">原始数据 CSV ↗</a></span>' +
'<span>边界 <a class="at-bound" href="' + esc(this.geo.source) + '" target="_blank" rel="noopener">DataV GeoAtlas / 高德开放平台 ↗</a> · <a href="https://www.mfa.gov.cn/ziliao_674904/zgdt/" target="_blank" rel="noopener">中国地图资料 ↗</a></span>' +
'</div>' +
'<details class="at-info"><summary>供需差额与分电源统计口径说明</summary><p>省际净受入/净外送差额按“全社会用电量 − 本省全口径发电量”核算（对齐国家能源局与各省统计公报年度平衡表）；分电源月度序列综合国家统计局规上口径与 Ember 全口径校正。<a href="./assets/public-data/china-provincial-demand.csv" download>下载 31 省发用电平衡 CSV ↓</a></p></details>';

const mainSvg = this.querySelector('.at-main');
const tip = this.querySelector('.at-tooltip');
if (mainSvg && tip) {
mainSvg.onpointermove = e => {
const c = e.target.dataset?.area;
const f = this.regions.find(x => x.code === c);
if (!f || !this.allowed(c)) { tip.hidden = true; return; }
const pInfo = this.sd?.provinces?.[c];
tip.textContent = short(f.name) + ' · ' + this.evalProvince(c).text + (pInfo ? '（自给率 ' + format(pInfo.selfSuff, 1) + '%）' : '');
tip.hidden = false;
const r = mainSvg.parentElement.getBoundingClientRect();
tip.style.left = Math.max(4, Math.min(e.clientX - r.left + 10, r.width - (tip.offsetWidth || 180) - 4)) + 'px';
tip.style.top = Math.max(4, Math.min(e.clientY - r.top - 30, r.height - 30)) + 'px';
};
mainSvg.onpointerleave = () => { tip.hidden = true; };
mainSvg.onkeydown = e => {
const p = e.target.closest('[data-area]');
if (!p) return;
if (e.key === 'Enter' || e.key === ' ') {
e.preventDefault();
this.code = p.dataset.area;
this.draw();
} else if (['ArrowLeft','ArrowRight','ArrowDown','ArrowUp'].includes(e.key)) {
e.preventDefault();
const ix = eligible.findIndex(f => f.code === p.dataset.area);
const step = ['ArrowLeft','ArrowUp'].includes(e.key) ? -1 : 1;
this.code = eligible[(ix + step + eligible.length) % eligible.length].code;
this.draw();
this.querySelector('[data-area="' + this.code + '"]')?.focus();
}
};
}
}
}

if (!customElements.get('province-energy-map')) {
customElements.define('province-energy-map', ProvinceEnergyMap);
}
window.LabMap = {
render(container, focus) {
const map = document.createElement('province-energy-map');
const f = String(focus || '').trim().replace(/^cn-/, '');
if (f === 'south') {
map.setAttribute('scope', 'south');
} else if (/^\d{2}$/.test(f)) {
map.setAttribute('focus-code', f);
}
container.replaceChildren(map);
}
};
})();
