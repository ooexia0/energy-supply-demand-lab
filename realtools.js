(() => {
  'use strict';
  // Research tools that run on the platform's own observations (Wind extracts and
  // official statistics in assets/lab-series/points). Every figure on these pages is
  // computed in the browser from those files; nothing here is a fixed example.
  const BASE = './assets/lab-series/points/';
  const cache = new Map();
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (v, d = 1) => Number(v).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d});
  const signed = (v, d = 1) => (v >= 0 ? '+' : '−') + fmt(Math.abs(v), d);
  const ord = k => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7)) - 1;
  const shift = (k, n) => { const t = ord(k) + n; return Math.floor(t / 12) + '-' + String(t % 12 + 1).padStart(2, '0'); };
  const monthName = k => k.slice(0, 4) + '年' + Number(k.slice(5, 7)) + '月';
  const COLORS = ['#0b7d70', '#c27716', '#3f6e9e', '#8a6aa8', '#5d8a3a', '#b0503f', '#4f8f9b', '#9a7b2f', '#6b6f7a', '#2f5d50', '#a35f8a'];

  function parseCSV(text) {
    const out = new Map();
    for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/).slice(1)) {
      const [date, raw] = line.split(',');
      const value = Number(raw);
      if (/^\d{4}-\d{2}/.test(date || '') && raw !== '' && Number.isFinite(value)) out.set(date.slice(0, 7), value);
    }
    return out;
  }
  function load(code) {
    if (!cache.has(code)) {
      cache.set(code, fetch(BASE + code + '.csv').then(r => { if (!r.ok) throw new Error(code + ' HTTP ' + r.status); return r.text(); })
        .then(parseCSV).catch(error => { cache.delete(code); throw error; }));
    }
    return cache.get(code);
  }
  async function loadAll(codes) {
    const out = {};
    await Promise.all(codes.map(async c => { out[c] = await load(c); }));
    return out;
  }
  const scaled = (m, s) => new Map([...m].map(([k, v]) => [k, v * s]));

  function niceTicks(min, max, count = 4) {
    if (min === max) { const pad = Math.abs(max) * 0.1 || 1; min -= pad; max += pad; }
    const raw = (max - min) / count, power = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * power).find(s => s >= raw) || raw;
    const ticks = [];
    for (let v = Math.floor(min / step) * step; ticks.length < 12; v += step) { ticks.push(Number(v.toFixed(10))); if (v >= max - 1e-9) break; }
    return ticks;
  }
  const tickLabel = v => Math.abs(v) >= 1000 ? fmt(v, 0) : Number(v.toFixed(2)).toLocaleString('zh-CN');

  // Monthly line chart. lines: [{name, color, points:[[YYYY-MM, value]], dash}]; band: [[k, low, high]].
  function lineChart(lines, opts = {}) {
    const W = 660, H = opts.height || 230, L = 54, R = 14, T = 14, B = 30;
    const points = lines.flatMap(l => l.points);
    if (points.length < 2) return '<p class="rt-empty">数据不足，暂不能绘图。</p>';
    const keys = [...new Set(points.map(p => p[0]).concat((opts.band || []).map(p => p[0])))].sort();
    const x0 = ord(keys[0]), x1 = ord(keys.at(-1));
    const values = points.map(p => p[1]).concat((opts.band || []).flatMap(p => [p[1], p[2]])).concat(opts.zero ? [0] : []).concat(opts.refLine ? [opts.refLine.value] : []);
    const ticks = niceTicks(Math.min(...values), Math.max(...values));
    const lo = ticks[0], hi = ticks.at(-1);
    const X = k => L + (W - L - R) * (ord(k) - x0) / Math.max(1, x1 - x0), Y = v => T + (H - T - B) * (hi - v) / (hi - lo || 1);
    let svg = ticks.map(t => '<path d="M' + L + ' ' + Y(t).toFixed(1) + 'H' + (W - R) + '" class="rt-grid' + (t === 0 ? ' rt-zero' : '') + '"/><text x="' + (L - 7) + '" y="' + (Y(t) + 4).toFixed(1) + '" text-anchor="end">' + tickLabel(t) + '</text>').join('');
    const n = Math.min(6, keys.length);
    for (let i = 0; i < n; i++) {
      const k = keys[Math.round((keys.length - 1) * (n === 1 ? 0 : i / (n - 1)))];
      svg += '<text x="' + X(k).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '">' + k + '</text>';
    }
    if (opts.band?.length > 1) {
      const top = opts.band.map(p => X(p[0]).toFixed(1) + ' ' + Y(p[2]).toFixed(1)), bottom = [...opts.band].reverse().map(p => X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1));
      svg += '<path d="M' + top.join('L') + 'L' + bottom.join('L') + 'Z" class="rt-band"/>';
    }
    if (opts.refLine) svg += '<path d="M' + L + ' ' + Y(opts.refLine.value).toFixed(1) + 'H' + (W - R) + '" class="rt-ref"/><text x="' + (W - R) + '" y="' + (Y(opts.refLine.value) - 5).toFixed(1) + '" text-anchor="end" class="rt-ref-label">' + esc(opts.refLine.label) + '</text>';
    if (opts.vline) svg += '<path d="M' + X(opts.vline).toFixed(1) + ' ' + T + 'V' + (H - B) + '" class="rt-vline"/>';
    for (const line of lines) {
      const sorted = [...line.points].sort((a, b) => a[0].localeCompare(b[0]));
      let d = '';
      sorted.forEach((p, i) => { d += (i && ord(p[0]) - ord(sorted[i - 1][0]) === 1 ? 'L' : 'M') + X(p[0]).toFixed(1) + ' ' + Y(p[1]).toFixed(1); });
      svg += '<path d="' + d + '" fill="none" stroke="' + line.color + '" stroke-width="2.2" stroke-linejoin="round"' + (line.dash ? ' stroke-dasharray="5 4"' : '') + '/>';
      if (line.dots) svg += sorted.map(p => '<circle cx="' + X(p[0]).toFixed(1) + '" cy="' + Y(p[1]).toFixed(1) + '" r="3" fill="' + line.color + '"><title>' + esc(line.name + ' ' + p[0] + '：' + fmt(p[1], opts.digits ?? 1) + (opts.unit || '')) + '</title></circle>').join('');
    }
    const legend = lines.map(l => '<span><i style="background:' + l.color + (l.dash ? ';opacity:.6' : '') + '"></i>' + esc(l.name) + '</span>').join('');
    return '<div class="rt-legend">' + legend + (opts.unit ? '<em>单位：' + esc(opts.unit) + '</em>' : '') + '</div><svg class="rt-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.label || '') + '">' + svg + '</svg>';
  }

  // Horizontal bars for contributions in percentage points.
  function barChart(items, unit) {
    const max = Math.max(...items.map(i => Math.abs(i.value)), 0.1);
    return '<div class="rt-bars">' + items.map(i => '<div class="rt-bar"><span>' + esc(i.label) + '</span><div class="rt-bar-track"><i class="' + (i.value < 0 ? 'neg' : '') + '" style="' + (i.value < 0 ? 'right:50%;' : 'left:50%;') + 'width:' + (Math.abs(i.value) / max * 50).toFixed(1) + '%"></i></div><b>' + signed(i.value, 2) + '</b></div>').join('') + '<p class="rt-note">单位：' + esc(unit) + '。正值表示拉动增长，负值表示拖累。</p></div>';
  }
  const kpi = (label, value, note) => '<div><span>' + label + '</span><strong>' + value + '</strong>' + (note ? '<em>' + note + '</em>' : '') + '</div>';
  const sourceLine = codes => '<p class="rt-source">数据：' + codes.map(([code, name]) => '<a href="#series/' + code + '">' + esc(name) + '（' + code + '）</a>').join('、') + '。</p>';
  function failed(host, error) { host.innerHTML = '<p class="rt-empty">数据暂时无法读取（' + esc(error.message) + '）。打包后的网页可正常显示。</p>'; }

  /* ---------- 1. Sector contributions to electricity growth ---------- */

  // Monthly values from a year-to-date series: month m = YTD(m) − YTD(m−1), from March on.
  function fromCumulative(cum, total) {
    const out = new Map();
    for (const [k, v] of cum) {
      const m = Number(k.slice(5, 7)), p = shift(k, -1);
      if (m < 3 || !cum.has(p)) continue;
      const value = v - cum.get(p);
      if (value > 0 && (!total.has(k) || value < total.get(k))) out.set(k, value);
    }
    return out;
  }
  function remainder(total, parts) {
    const out = new Map();
    for (const [k, v] of total) {
      if (!parts.every(p => p.has(k))) continue;
      const rest = v - parts.reduce((s, p) => s + p.get(k), 0);
      if (rest >= 0) out.set(k, rest);
    }
    return out;
  }
  function sum(parts) {
    const out = new Map();
    for (const k of parts[0].keys()) if (parts.every(p => p.has(k))) out.set(k, parts.reduce((s, p) => s + p.get(k), 0));
    return out;
  }

  const ECON = {
    gd: {name: '广东', annual: false, codes: [['S5108119', '广东用电量'], ['M6407512', '广东工业用电量累计值'], ['M0004462', '广东规上工业增加值同比']],
      note: '工业用电由累计值逐月相减得到，非工业用电为全社会用电量减去工业用电量。两项取自不同统计表，口径可能不完全一致。1、2月全社会用电量未单独公布，不参与计算。',
      async build() {
        const d = await loadAll(['S5108119', 'M6407512', 'M0004462']);
        const total = scaled(d.S5108119, 1e-4), ind = fromCumulative(d.M6407512, total);
        return {total, groups: [{label: '工业', series: ind}, {label: '非工业', series: remainder(total, [ind])}], va: d.M0004462, compare: '工业'};
      }},
    hn: {name: '海南', annual: false, codes: [['M6310014', '海南全社会用电量'], ['M6407518', '海南工业用电量'], ['M0004468', '海南规上工业增加值同比']],
      note: '非工业用电为全社会用电量减去工业用电量，两项均为海南省统计局月度数据。1月数据未单独公布；2020、2021年工业用电缺数。',
      async build() {
        const d = await loadAll(['M6310014', 'M6407518', 'M0004468']);
        const total = scaled(d.M6310014, 1e-4), ind = scaled(d.M6407518, 1e-4);
        return {total, groups: [{label: '工业', series: ind}, {label: '非工业', series: remainder(total, [ind])}], va: d.M0004468, compare: '工业'};
      }},
    gz: {name: '贵州', annual: false, detail: true, codes: [['M6295237', '第一产业'], ['M6295238', '第二产业'], ['M6295242', '第三产业'], ['M6295236', '城乡居民生活'], ['M0004477', '贵州规上工业增加值同比']],
      note: '贵州省统计局分产业月度用电，四项合计为全社会用电量。分行业数据自2018年起，可在“按行业”中查看；公开数据截至2023年3月。',
      async build() {
        const sub = {M6295238: [['M6295239', '采矿业'], ['M6295240', '制造业'], ['M6295241', '电力、热力、燃气及水']], M6295242: [['M6295243', '交通运输、仓储和邮政'], ['M6295244', '信息传输、软件和信息技术'], ['M6295245', '批发和零售'], ['M6295246', '住宿和餐饮']]};
        const codes = ['M6295237', 'M6295238', 'M6295242', 'M6295236', 'M0004477', ...Object.values(sub).flat().map(s => s[0])];
        const d = await loadAll(codes);
        const groups = [['M6295237', '第一产业'], ['M6295238', '第二产业'], ['M6295242', '第三产业'], ['M6295236', '城乡居民生活']].map(([code, label]) => {
          const g = {label, series: d[code]};
          if (sub[code]) {
            const parts = sub[code].map(([c, l]) => ({label: l, series: d[c]}));
            g.sub = [...parts, {label: '其他' + label, series: remainder(d[code], parts.map(p => p.series))}];
          }
          return g;
        });
        return {total: sum(groups.map(g => g.series)), groups, va: d.M0004477, compare: '第二产业'};
      }},
    gdm: {name: '广东制造业', place: '广东', annual: true, codes: [['C8192639', '广东制造业电力消费量'], ['J9470886', '化学原料及化学制品'], ['Z1195785', '非金属矿物制品']],
      note: '广东省统计局年度电力消费量，按制造业中的七个行业分解，其余计入“其他制造业”。最新年份为2024年。',
      async build() {
        const list = [['P6897696', '农副食品加工'], ['L3954848', '食品制造'], ['J5342445', '纺织'], ['A6230931', '造纸及纸制品'], ['K3424999', '石油加工、炼焦'], ['J9470886', '化学原料及化学制品'], ['Z1195785', '非金属矿物制品']];
        const d = await loadAll(['C8192639', ...list.map(l => l[0])]);
        const groups = list.map(([c, label]) => ({label, series: d[c]}));
        groups.push({label: '其他制造业', series: remainder(d.C8192639, groups.map(g => g.series))});
        return {total: d.C8192639, groups, compare: null, totalLabel: '制造业用电'};
      }}
  };

  function decompose(data, k, detail) {
    const b = shift(k, -12), base = data.total.get(b), cur = data.total.get(k);
    const items = [];
    for (const g of data.groups) {
      const parts = detail && g.sub && g.sub.every(s => s.series.has(k) && s.series.has(b)) ? g.sub : [g];
      for (const p of parts) {
        const prev = p.series.get(b), now = p.series.get(k);
        items.push({label: p.label, prev, now, yoy: (now / prev - 1) * 100, share: prev / base * 100, value: (now - prev) / base * 100});
      }
    }
    return {k, b, base, cur, yoy: (cur / base - 1) * 100, items};
  }
  function periods(data, detail) {
    return [...data.total.keys()].filter(k => {
      const b = shift(k, -12), has = s => s.has(k) && s.has(b);
      return data.total.has(b) && data.groups.every(g => has(g.series) && (!detail || !g.sub || g.sub.every(x => has(x.series))));
    }).sort();
  }

  async function econ(host) {
    let region = 'gd', detail = false, period, data;
    host.innerHTML = '<section class="rt"><div class="rt-controls"><div class="rt-chips" role="group" aria-label="选择地区">' +
      Object.entries(ECON).map(([id, r]) => '<button type="button" data-region="' + id + '" aria-pressed="' + (id === region) + '">' + r.name + (r.annual ? '（年度）' : '') + '</button>').join('') +
      '</div><label class="rt-field">统计期 <select data-period></select></label><div class="rt-chips rt-detail" role="group" aria-label="分解粒度" hidden><button type="button" data-detail="0" aria-pressed="true">按产业</button><button type="button" data-detail="1" aria-pressed="false">按行业</button></div></div><div class="rt-body" aria-live="polite"><p class="rt-empty">正在读取用电数据…</p></div></section>';
    const body = host.querySelector('.rt-body'), select = host.querySelector('[data-period]'), detailBox = host.querySelector('.rt-detail');
    async function choose() {
      const spec = ECON[region];
      try { data = await spec.build(); } catch (error) { failed(body, error); return; }
      detailBox.hidden = !spec.detail;
      fillPeriods();
    }
    // Industry detail starts later and ends earlier than the sector totals in some provinces.
    function fillPeriods() {
      const spec = ECON[region], list = periods(data, detail);
      if (!list.includes(period)) period = list.at(-1);
      select.innerHTML = [...list].reverse().map(k => '<option value="' + k + '"' + (k === period ? ' selected' : '') + '>' + (spec.annual ? k.slice(0, 4) + '年' : monthName(k)) + '</option>').join('');
      draw();
    }
    function draw() {
      const spec = ECON[region], r = decompose(data, period, detail);
      const unitName = spec.annual ? '年' : '月', when = spec.annual ? period.slice(0, 4) + '年' : monthName(period);
      const totalLabel = data.totalLabel || '全社会用电量';
      const sorted = [...r.items].sort((a, b) => b.value - a.value), top = sorted[0], bottom = sorted.at(-1);
      const cmp = data.compare && r.items.find(i => i.label === data.compare), va = data.va?.get(period);
      const lead = when + '，' + (spec.place || spec.name) + totalLabel + fmt(r.cur) + '亿千瓦时，同比' + (r.yoy >= 0 ? '增长' : '下降') + fmt(Math.abs(r.yoy)) + '%。' +
        top.label + '拉动' + fmt(top.value, 2) + '个百分点，贡献最大' + (r.yoy > 0 && r.items.every(i => i.value >= 0) ? '，占增量的' + fmt(top.value / r.yoy * 100, 0) + '%' : '') + '。' +
        (bottom.value < 0 ? bottom.label + '拖累' + fmt(-bottom.value, 2) + '个百分点。' : '') +
        (cmp && Number.isFinite(va) ? cmp.label + '用电同比' + signed(cmp.yoy) + '%，同月规上工业增加值同比' + signed(va) + '%，用电增速' + (Math.abs(cmp.yoy - va) < 0.05 ? '与增加值增速持平。' : (cmp.yoy > va ? '高出' : '低于') + '增加值增速' + fmt(Math.abs(cmp.yoy - va)) + '个百分点。') : '');
      const trend = [];
      const yoySeries = (m) => [...m.keys()].filter(k => k >= shift(period, -47) && k <= period && m.has(shift(k, -12))).map(k => [k, (m.get(k) / m.get(shift(k, -12)) - 1) * 100]);
      if (!spec.annual) {
        trend.push({name: totalLabel + '同比', color: COLORS[0], points: yoySeries(data.total)});
        const g = data.compare && data.groups.find(x => x.label === data.compare);
        if (g) trend.push({name: g.label + '用电同比', color: COLORS[2], points: yoySeries(g.series)});
        if (data.va) trend.push({name: '规上工业增加值同比', color: COLORS[1], dash: true, points: [...data.va].filter(([k]) => k >= shift(period, -47) && k <= period)});
      } else {
        const years = [...data.total.keys()].filter(k => data.total.has(shift(k, -12))).sort().slice(-15);
        trend.push({name: totalLabel + '同比', color: COLORS[0], dots: true, points: years.map(k => [k, (data.total.get(k) / data.total.get(shift(k, -12)) - 1) * 100])});
      }
      body.innerHTML = '<p class="rt-lead">' + esc(lead) + '</p>' +
        '<div class="rt-kpis">' + kpi(totalLabel, fmt(r.cur) + '<small>亿千瓦时</small>', '上年同期 ' + fmt(r.base)) + kpi('同比', signed(r.yoy) + '<small>%</small>', '各项贡献合计') +
        kpi('贡献最大', esc(top.label), signed(top.value, 2) + ' 个百分点') + (cmp && Number.isFinite(va) ? kpi(cmp.label + '用电与工业增加值', signed(cmp.yoy - va) + '<small>个百分点</small>', '用电 ' + signed(cmp.yoy) + '%，增加值 ' + signed(va) + '%') : '') + '</div>' +
        '<div class="rt-grid2"><figure class="rt-card"><figcaption>各项对' + totalLabel + '增长的贡献</figcaption>' + barChart(sorted.map(i => ({label: i.label, value: i.value})), '个百分点') + '</figure>' +
        '<figure class="rt-card"><figcaption>' + (spec.annual ? '近15年同比' : '近四年同比走势') + '</figcaption>' + lineChart(trend, {unit: '%', zero: true, label: '用电与工业增加值同比走势'}) + '</figure></div>' +
        '<div class="rt-tablewrap" tabindex="0" role="region" aria-label="分解明细"><table class="rt-table"><thead><tr><th scope="col">项目</th><th scope="col">上年同期</th><th scope="col">本期</th><th scope="col">同比（%）</th><th scope="col">基期占比（%）</th><th scope="col">贡献（百分点）</th></tr></thead><tbody>' +
        r.items.map(i => '<tr><th scope="row">' + esc(i.label) + '</th><td>' + fmt(i.prev, 2) + '</td><td>' + fmt(i.now, 2) + '</td><td>' + signed(i.yoy) + '</td><td>' + fmt(i.share) + '</td><td>' + signed(i.value, 2) + '</td></tr>').join('') +
        '<tr class="rt-total"><th scope="row">合计</th><td>' + fmt(r.base, 2) + '</td><td>' + fmt(r.cur, 2) + '</td><td>' + signed(r.yoy) + '</td><td>100.0</td><td>' + signed(r.items.reduce((s, i) => s + i.value, 0), 2) + '</td></tr></tbody></table></div>' +
        '<details class="rt-method"><summary>计算方法与数据说明</summary><p>各项贡献（百分点）＝（本期用电量－上年同期用电量）÷ 上年同期' + totalLabel + ' × 100，各项合计等于' + totalLabel + '同比增速。单位为亿千瓦时，统计期为' + unitName + '度。</p><p>' + esc(spec.note) + '</p></details>' +
        sourceLine(spec.codes);
    }
    host.addEventListener('click', event => {
      const b = event.target.closest('button');
      if (!b) return;
      if (b.dataset.region) { region = b.dataset.region; detail = false; period = undefined; host.querySelectorAll('[data-region]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); host.querySelectorAll('[data-detail]').forEach(x => x.setAttribute('aria-pressed', String(x.dataset.detail === '0'))); choose(); }
      if (b.dataset.detail) { detail = b.dataset.detail === '1'; host.querySelectorAll('[data-detail]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); fillPeriods(); }
    });
    select.addEventListener('change', () => { period = select.value; draw(); });
    choose();
  }

  /* ---------- 2. Monthly demand forecast with a summer temperature term ---------- */

  const FORECAST = {
    gd: {name: '广东', city: '广州', cons: 'S5108119', temps: ['M5452143', 'J6999432'], codes: [['S5108119', '广东用电量'], ['M5452143', '广州月平均气温']]},
    hn: {name: '海南', city: '海口', cons: 'M6310014', temps: ['M5452145'], codes: [['M6310014', '海南全社会用电量'], ['M5452145', '海口月平均气温']]}
  };
  const HOT = 24; // base-month mean temperature (℃) above which cooling load dominates
  const excluded = k => /^202[0-2]/.test(k); // pandemic-affected years are left out of the estimation

  function trailingGrowth(y, before) {
    const months = [...y.keys()].filter(m => m < before && y.has(shift(m, -12))).sort().slice(-6);
    if (months.length < 3) return null;
    return months.reduce((s, m) => s + y.get(m), 0) / months.reduce((s, m) => s + y.get(shift(m, -12)), 0) - 1;
  }
  function estimateBeta(rows, before) {
    const sample = rows.filter(r => r.k < before && r.k >= '2010-01' && !excluded(r.k) && r.dT !== null && r.Tb >= HOT);
    if (sample.length < 12) return {beta: 0, n: sample.length};
    return {beta: sample.reduce((s, r) => s + r.dT * r.resid, 0) / sample.reduce((s, r) => s + r.dT * r.dT, 0), n: sample.length};
  }
  let bridgeCachePromise = null;
  function loadTempBridge() {
    if (!bridgeCachePromise) {
      bridgeCachePromise = fetch('./data/forecast/dual-scale-forecast-benchmarks.json')
        .then(r => r.ok ? r.json() : null)
        .catch(() => null);
    }
    return bridgeCachePromise;
  }
  async function forecastData(spec) {
    const [d, bridge] = await Promise.all([loadAll([spec.cons, ...spec.temps]), loadTempBridge()]);
    const y = scaled(d[spec.cons], 1e-4), T = new Map();
    for (const code of [...spec.temps].reverse()) for (const [k, v] of d[code]) T.set(k, v);
    if (bridge) {
      const bMap = spec.temps.includes('M5452145')
        ? bridge.haikouTemperatureBridge?.bridgedMonthlySeries1996_2026
        : (spec.temps.includes('M5452143') ? bridge.guangzhouTemperatureBridge?.bridgedMonthlySeries2024_2026 : null);
      if (bMap) {
        for (const [ym, obj] of Object.entries(bMap)) {
          if (!T.has(ym) && Number.isFinite(Number(obj?.tMean))) T.set(ym, Number(obj.tMean));
        }
      }
    }
    const rows = [];
    for (const k of [...y.keys()].sort()) {
      const b = shift(k, -12), g = trailingGrowth(y, k);
      if (!y.has(b) || g === null) continue;
      rows.push({k, g, actual: y.get(k), base: y.get(b), resid: y.get(k) / (y.get(b) * (1 + g)) - 1,
        dT: T.has(k) && T.has(b) ? T.get(k) - T.get(b) : null, Tb: T.get(b) ?? null});
    }
    // Rolling back-test: each month uses only data published before it.
    const test = rows.filter(r => r.k >= '2023-01' && r.dT !== null);
    let e0 = 0, e1 = 0, e2 = 0, act = 0;
    const backtest = test.map(r => {
      const {beta} = estimateBeta(rows, shift(r.k, -1));
      const f1 = r.base * (1 + r.g), f2 = f1 * (1 + (r.Tb >= HOT ? beta * r.dT : 0));
      e0 += Math.abs(r.base - r.actual); e1 += Math.abs(f1 - r.actual); e2 += Math.abs(f2 - r.actual); act += r.actual;
      return {...r, f1, f2};
    });
    const climate = new Map();
    for (let m = 1; m <= 12; m++) {
      const vals = [...T].filter(([k]) => Number(k.slice(5, 7)) === m && k >= '2010-01').map(([, v]) => v);
      climate.set(m, vals.reduce((s, v) => s + v, 0) / vals.length);
    }
    const last = [...y.keys()].sort().at(-1);
    return {y, T, rows, backtest, wape: {base: e0 / act * 100, trend: e1 / act * 100, temp: e2 / act * 100}, last,
      growth: trailingGrowth(y, shift(last, 1)), fit: estimateBeta(rows, shift(last, 1)), climate, lastTemp: [...T.keys()].sort().at(-1)};
  }

  async function forecast(host) {
    let region = 'gd', data, growth, dT = 0;
    host.innerHTML = '<section class="rt"><div class="rt-controls"><div class="rt-chips" role="group" aria-label="选择地区">' +
      Object.entries(FORECAST).map(([id, r]) => '<button type="button" data-region="' + id + '" aria-pressed="' + (id === region) + '">' + r.name + '</button>').join('') +
      '</div></div><div class="rt-body" aria-live="polite"><p class="rt-empty">正在读取用电与气温数据…</p></div></section>';
    const body = host.querySelector('.rt-body');
    async function choose() {
      try { data = await forecastData(FORECAST[region]); } catch (error) { failed(body, error); return; }
      growth = Math.round(data.growth * 1000) / 10; dT = 0;
      drawFrame(); update();
    }
    function drawFrame() {
      const spec = FORECAST[region];
      body.innerHTML = '<div class="rt-sliders"><label class="rt-slider"><span>基础增速<output data-out="growth"></output><small>%，默认取最近6个月同比</small></span><input type="range" data-key="growth" min="-5" max="15" step="0.1" value="' + growth + '"></label>' +
        '<label class="rt-slider"><span>夏季月份气温较上年同月<output data-out="dT"></output><small>℃，适用于' + spec.city + '常年月均气温在' + HOT + '℃以上的月份</small></span><input type="range" data-key="dT" min="-2" max="2" step="0.1" value="0"></label></div><div class="rt-result"></div>';
    }
    function update() {
      const spec = FORECAST[region], y = data.y, beta = data.fit.beta, g = growth / 100;
      body.querySelector('[data-out="growth"]').textContent = signed(growth);
      body.querySelector('[data-out="dT"]').textContent = signed(dT);
      const horizon = [];
      for (let i = 1; i <= 12; i++) {
        const k = shift(data.last, i), b = shift(k, -12);
        if (!y.has(b)) { horizon.push({k, missing: true}); continue; }
        const hot = data.climate.get(Number(k.slice(5, 7))) >= HOT;
        const trend = y.get(b) * (1 + g), value = trend * (1 + (hot ? beta * dT : 0));
        horizon.push({k, b, base: y.get(b), trend, value, hot});
      }
      const ok = horizon.filter(h => !h.missing), sumF = ok.reduce((s, h) => s + h.value, 0), sumB = ok.reduce((s, h) => s + h.base, 0);
      const hotMonths = ok.filter(h => h.hot), perDegree = hotMonths.reduce((s, h) => s + h.trend * beta, 0);
      const peak = ok.reduce((a, h) => h.value > a.value ? h : a, ok[0]);
      const band = data.wape.temp / 100;
      const history = [...y].filter(([k]) => k > shift(data.last, -36)).sort((a, b) => a[0].localeCompare(b[0]));
      const chart = lineChart([
        {name: '实际用电量', color: COLORS[0], points: history},
        {name: '预测（含气温情景）', color: COLORS[1], dash: true, dots: true, points: ok.map(h => [h.k, h.value])}
      ], {unit: '亿千瓦时', band: ok.map(h => [h.k, h.value * (1 - band), h.value * (1 + band)]), vline: data.last, label: spec.name + '月度用电量与预测'});
      const missing = horizon.filter(h => h.missing).map(h => Number(h.k.slice(5, 7)) + '月');
      body.querySelector('.rt-result').innerHTML =
        '<p class="rt-lead">' + esc('按上年同月用电量和' + signed(growth) + '%的基础增速推算，' + spec.name + '未来12个月中可测算的' + ok.length + '个月合计用电' + fmt(sumF, 0) + '亿千瓦时，较上年同期增长' + fmt((sumF / sumB - 1) * 100) + '%。' +
          (hotMonths.length ? spec.city + '夏季月份气温每较上年同月偏高1℃，这' + hotMonths.length + '个月合计多用电约' + fmt(perDegree, 1) + '亿千瓦时。' : '') +
          (missing.length ? missing.join('、') + '的上年同月数据未单独公布，未作预测。' : '')) + '</p>' +
        '<div class="rt-kpis">' + kpi('可测算月份合计', fmt(sumF, 0) + '<small>亿千瓦时</small>', ok.length + ' 个月') + kpi('较上年同期', signed((sumF / sumB - 1) * 100) + '<small>%</small>', '基础增速 ' + signed(growth) + '%') +
        kpi('用电最多的月份', Number(peak.k.slice(5, 7)) + '月', fmt(peak.value, 1) + ' 亿千瓦时') + kpi('夏季气温敏感度', fmt(beta * 100, 2) + '<small>%/℃</small>', '由 ' + data.fit.n + ' 个夏季月份估计') + '</div>' +
        '<figure class="rt-card">' + chart + '<figcaption class="rt-cap">阴影为按回测平均误差（' + fmt(data.wape.temp) + '%）给出的范围。</figcaption></figure>' +
        '<div class="rt-grid2"><div class="rt-tablewrap" tabindex="0" role="region" aria-label="逐月预测"><table class="rt-table"><thead><tr><th scope="col">月份</th><th scope="col">上年同月</th><th scope="col">趋势推算</th><th scope="col">气温修正后</th></tr></thead><tbody>' +
        horizon.map(h => h.missing ? '<tr><th scope="row">' + h.k + '</th><td colspan="3" class="rt-muted">上年同月未单独公布</td></tr>' :
          '<tr><th scope="row">' + h.k + (h.hot ? ' <small>夏季</small>' : '') + '</th><td>' + fmt(h.base) + '</td><td>' + fmt(h.trend) + '</td><td>' + fmt(h.value) + '</td></tr>').join('') + '</tbody></table></div>' +
        '<div class="rt-card"><h3 class="rt-h3">滚动回测（' + data.backtest[0].k + ' 至 ' + data.backtest.at(-1).k + '，' + data.backtest.length + ' 个月）</h3><table class="rt-table rt-compact"><thead><tr><th scope="col">方法</th><th scope="col">平均误差（WAPE）</th></tr></thead><tbody>' +
        '<tr><th scope="row">沿用上年同月</th><td>' + fmt(data.wape.base, 2) + '%</td></tr><tr><th scope="row">上年同月 × 近6个月增速</th><td>' + fmt(data.wape.trend, 2) + '%</td></tr><tr><th scope="row">再加夏季气温修正</th><td>' + fmt(data.wape.temp, 2) + '%</td></tr></tbody></table>' +
        '<p class="rt-note">每个回测月只使用该月之前已公布的用电和气温数据；气温修正使用当月实测气温，因此回测误差低于事先预测时的误差。</p></div></div>' +
        '<details class="rt-method"><summary>计算方法与数据说明</summary><p>趋势推算＝上年同月用电量 ×（1＋基础增速），基础增速默认取最近6个已公布月份用电量相对上年同期的比值。气温修正只用于' + spec.city + '常年月均气温在' + HOT + '℃以上的月份：预测值＝趋势推算 ×（1＋敏感度 × 气温差）。</p>' +
        '<p>敏感度由2010年以来的夏季月份估计（不含2020—2022年），用趋势推算的偏差对“当月气温－上年同月气温”作过原点回归。' + spec.city + '月均气温数据截至' + data.lastTemp + '，未来月份的气温差需作为情景设定。</p>' +
        '<p>月度电量反映能量需求。夏季最高负荷还取决于日内高温过程，需要日度或小时数据另行测算。</p></details>' +
        sourceLine(spec.codes);
    }
    body.addEventListener('input', event => {
      const key = event.target.dataset?.key;
      if (!key) return;
      if (key === 'growth') growth = Number(event.target.value); else dT = Number(event.target.value);
      update();
    });
    host.addEventListener('click', event => {
      const b = event.target.closest('[data-region]');
      if (!b) return;
      region = b.dataset.region;
      host.querySelectorAll('[data-region]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
      choose();
    });
    choose();
  }

  /* ---------- 3. Guangdong monthly energy balance check ---------- */

  const BAL = {cons: 'S5108119', total: 'S0029446', thermal: 'S0075744', hydro: 'S0075867', nuclear: 'S0081101', wind: 'S0253062', solar: 'S0253155',
    capThermal: 'S5108717', capWind: 'S5109214', capSolar: 'S5150423'};
  const daysIn = k => new Date(Number(k.slice(0, 4)), Number(k.slice(5, 7)), 0).getDate();

  async function balance(host) {
    let d, ref, state;
    host.innerHTML = '<section class="rt"><div class="rt-controls"><label class="rt-field">参考月份 <select data-ref></select></label><span class="rt-muted">测算对象为参考月份的下一年同月</span></div><div class="rt-body" aria-live="polite"><p class="rt-empty">正在读取广东发电与用电数据…</p></div></section>';
    const body = host.querySelector('.rt-body'), select = host.querySelector('[data-ref]');
    try { d = await loadAll(Object.values(BAL)); } catch (error) { failed(body, error); return; }
    // Consumption and generation by source are published in 万千瓦时; total generation in 亿千瓦时.
    const cons = scaled(d[BAL.cons], 1e-4), gen = d[BAL.total], E = code => scaled(d[code], 1e-4);
    const parts = {thermal: E(BAL.thermal), hydro: E(BAL.hydro), nuclear: E(BAL.nuclear), wind: E(BAL.wind), solar: E(BAL.solar)};
    const cap = {thermal: d[BAL.capThermal], wind: d[BAL.capWind], solar: d[BAL.capSolar]};
    const capRenew = new Map([...cap.wind.keys()].filter(k => cap.solar.has(k)).map(k => [k, cap.wind.get(k) + cap.solar.get(k)]));
    const months = [...cons.keys()].filter(k => gen.has(k) && Object.values(parts).every(p => p.has(k)) && cap.thermal.has(k)).sort();
    // Utilisation hours = thermal generation (亿kWh) × 10000 ÷ capacity (万kW).
    const hours = new Map(months.filter(k => k >= '2019-01').map(k => [k, parts.thermal.get(k) * 1e4 / cap.thermal.get(k)]));
    const maxByMonth = new Map();
    for (const [k, h] of hours) { const m = Number(k.slice(5, 7)); if (!maxByMonth.has(m) || h > maxByMonth.get(m).h) maxByMonth.set(m, {h, k}); }
    // Growth over the latest 12 months that have a published year-ago figure.
    const trailingGrowth12 = (m, k) => { const keys = [...m.keys()].filter(x => x < k && m.has(shift(x, -12))).sort().slice(-12); return keys.length >= 6 ? keys.reduce((s, x) => s + m.get(x), 0) / keys.reduce((s, x) => s + m.get(shift(x, -12)), 0) - 1 : null; };
    const latest = months.at(-1), growthDefault = Math.round((trailingGrowth(cons, shift(latest, 1)) || 0) * 1000) / 10;
    select.innerHTML = [...months].reverse().filter(k => k >= '2019-01').map(k => '<option value="' + k + '">' + monthName(k) + '</option>').join('');
    ref = latest;
    state = {growth: growthDefault, imports: 0, hydro: 0, renew: true, added: 0};
    const slider = (key, label, min, max, step, unit, note) => '<label class="rt-slider"><span>' + label + '<output data-out="' + key + '"></output><small>' + unit + (note ? '，' + note : '') + '</small></span><input type="range" data-key="' + key + '" min="' + min + '" max="' + max + '" step="' + step + '" value="' + state[key] + '"></label>';
    body.innerHTML = '<div class="rt-sliders">' + slider('growth', '用电量增速', -5, 15, 0.1, '%', '默认取最近6个月同比') + slider('imports', '外来电及规模以下电源变化', -30, 20, 1, '%') +
      slider('hydro', '省内水电来水变化', -50, 50, 5, '%') + slider('added', '新增火电装机', 0, 3000, 50, '万千瓦') +
      '<label class="rt-check"><input type="checkbox" data-key="renew" checked> 风电、光伏出力按近12个月装机增速同比例增加</label></div><div class="rt-result"></div>';
    function update() {
      for (const key of ['growth', 'imports', 'hydro', 'added']) body.querySelector('[data-out="' + key + '"]').textContent = key === 'added' ? fmt(state[key], 0) : signed(state[key], key === 'growth' ? 1 : 0);
      const renewGrowth = trailingGrowth12(capRenew, shift(ref, 1)) || 0, renewPct = Math.round(renewGrowth * 1000) / 10;
      const p = k => parts[k].get(ref), outside = cons.get(ref) - gen.get(ref);
      const target = shift(ref, 12);
      const scenario = {
        demand: cons.get(ref) * (1 + state.growth / 100), imports: outside * (1 + state.imports / 100), hydro: p('hydro') * (1 + state.hydro / 100), nuclear: p('nuclear'),
        wind: p('wind') * (state.renew ? 1 + renewPct / 100 : 1), solar: p('solar') * (state.renew ? 1 + renewPct / 100 : 1)
      };
      scenario.thermal = scenario.demand - scenario.imports - scenario.hydro - scenario.nuclear - scenario.wind - scenario.solar;
      const capacity = cap.thermal.get(ref) + state.added, needHours = scenario.thermal * 1e4 / capacity;
      const best = maxByMonth.get(Number(ref.slice(5, 7))), allMax = Math.max(...hours.values());
      const room = Math.round((best.h * capacity / 1e4 - scenario.thermal) * 10) / 10, refHours = hours.get(ref) ?? p('thermal') * 1e4 / cap.thermal.get(ref);
      const loadFactor = needHours / (daysIn(target) * 24) * 100;
      const verdict = room >= 0 ? '低于' + monthName(best.k) + '的同月最高水平' + fmt(best.h, 0) + '小时，按同月最高利用水平仍有' + fmt(room, 1) + '亿千瓦时余量' : '超过2019年以来同月最高的' + fmt(best.h, 0) + '小时（' + monthName(best.k) + '），按同月最高利用水平计缺' + fmt(-room, 1) + '亿千瓦时，需要增加外来电或压减用电';
      const rows = [['用电量', cons.get(ref), scenario.demand], ['外来电及规模以下电源', outside, scenario.imports], ['水电', p('hydro'), scenario.hydro], ['核电', p('nuclear'), scenario.nuclear], ['风电', p('wind'), scenario.wind], ['光伏', p('solar'), scenario.solar], ['火电（需发）', p('thermal'), scenario.thermal]];
      const stack = (label, values, total) => '<div class="rt-stack"><span>' + label + '</span><div>' + values.map(([name, v], i) => '<i style="width:' + (v / total * 100).toFixed(2) + '%;background:' + COLORS[i] + '" title="' + esc(name + ' ' + fmt(v) + ' 亿千瓦时') + '"></i>').join('') + '</div><b>' + fmt(total, 0) + '</b></div>';
      const supplyRef = [['火电', p('thermal')], ['外来电等', outside], ['核电', p('nuclear')], ['水电', p('hydro')], ['风电', p('wind')], ['光伏', p('solar')]];
      const supplyNew = [['火电', scenario.thermal], ['外来电等', scenario.imports], ['核电', scenario.nuclear], ['水电', scenario.hydro], ['风电', scenario.wind], ['光伏', scenario.solar]];
      const histHours = [...hours].sort((a, b) => a[0].localeCompare(b[0]));
      body.querySelector('.rt-result').innerHTML =
        '<p class="rt-lead">' + esc(monthName(ref) + '，广东用电量' + fmt(cons.get(ref)) + '亿千瓦时，省内规模以上电厂发电' + fmt(gen.get(ref)) + '亿千瓦时，其余' + fmt(outside) + '亿千瓦时来自西电东送等外来电和规模以下电源；火电发电' + fmt(p('thermal')) + '亿千瓦时，利用' + fmt(refHours, 0) + '小时。' +
          '按当前情景，' + monthName(target) + '火电需发' + fmt(scenario.thermal) + '亿千瓦时，折合利用' + fmt(needHours, 0) + '小时，' + verdict + '。') + '</p>' +
        '<div class="rt-kpis">' + kpi('火电需发电量', fmt(scenario.thermal) + '<small>亿千瓦时</small>', '参考月 ' + fmt(p('thermal'))) + kpi('火电利用小时', fmt(needHours, 0) + '<small>小时</small>', '平均负荷率 ' + fmt(loadFactor, 0) + '%') +
        kpi('同月最高利用小时', fmt(best.h, 0) + '<small>小时</small>', monthName(best.k) + '；2019年以来最高 ' + fmt(allMax, 0)) + kpi(room >= 0 ? '电量余量' : '电量缺口', fmt(Math.abs(room), 1) + '<small>亿千瓦时</small>', '按同月最高利用水平') + '</div>' +
        '<div class="rt-grid2"><figure class="rt-card"><figcaption>电量来源构成（亿千瓦时）</figcaption>' + stack(monthName(ref), supplyRef, cons.get(ref)) + stack(monthName(target) + '情景', supplyNew, scenario.demand) +
        '<div class="rt-legend">' + supplyRef.map(([n], i) => '<span><i style="background:' + COLORS[i] + '"></i>' + n + '</span>').join('') + '</div>' +
        '<table class="rt-table rt-compact"><thead><tr><th scope="col">项目</th><th scope="col">参考月</th><th scope="col">情景</th></tr></thead><tbody>' + rows.map(([n, a, b]) => '<tr><th scope="row">' + n + '</th><td>' + fmt(a) + '</td><td>' + fmt(b) + '</td></tr>').join('') + '</tbody></table></figure>' +
        '<figure class="rt-card"><figcaption>火电月度利用小时（2019年以来）</figcaption>' + lineChart([{name: '实际利用小时', color: COLORS[0], points: histHours}, {name: monthName(target) + '情景', color: COLORS[1], dots: true, points: [[target, needHours]]}], {unit: '小时', digits: 0, refLine: {value: best.h, label: Number(ref.slice(5, 7)) + '月最高 ' + fmt(best.h, 0)}, label: '火电利用小时'}) + '</figure></div>' +
        '<details class="rt-method"><summary>计算方法与数据说明</summary><p>火电需发电量＝用电量－外来电及规模以下电源－水电－核电－风电－光伏。“外来电及规模以下电源”＝全社会用电量－省内规模以上电厂发电量，包括西电东送、省间交易净受入以及分布式光伏等未纳入规模以上统计的电源。火电包括煤电和气电，装机为6000千瓦及以上电厂口径。</p>' +
        '<p>利用小时＝火电发电量（亿千瓦时）× 10000 ÷ 火电装机（万千瓦）；平均负荷率＝利用小时 ÷ 当月小时数。判断依据是2019年以来同一月份的最高利用小时，它反映机组检修、燃料和调峰约束下实际达到过的水平。</p>' +
        '<p>本工具校核月度电量。晚峰电力是否充足还取决于逐时负荷、机组可用容量和联络线能力，平台暂无公开的逐时数据；下方“逐时校核方法演示”用合成数据说明测算步骤。1、2月用电量未单独公布，不能选作参考月份。</p></details>' +
        sourceLine([[BAL.cons, '广东用电量'], [BAL.total, '广东发电量'], [BAL.thermal, '火电发电量'], [BAL.capThermal, '火电装机'], [BAL.capWind, '风电装机'], [BAL.capSolar, '光伏装机']]);
    }
    body.addEventListener('input', event => {
      const key = event.target.dataset?.key;
      if (!key) return;
      state[key] = event.target.type === 'checkbox' ? event.target.checked : Number(event.target.value);
      update();
    });
    select.addEventListener('change', () => { ref = select.value; update(); });
    update();
  }

  window.LabRealTools = {econ, forecast, balance, _internal: {forecastData, decompose, periods, ECON, trailingGrowth}};
})();
