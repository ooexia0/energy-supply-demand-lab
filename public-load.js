(() => {
  'use strict';
  const base = './assets/public-data/';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = v => Number.isFinite(v) ? v.toLocaleString('zh-CN', {maximumFractionDigits: 2}) : '—';
  const fmtInt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('zh-CN') : '—';
  const formatters = new Map(), cache = new Map();
  const REGIONS = ['全部', '北美', '欧洲', '亚太'];
  const DC_REGIONS = ['全部', '国内', '东南亚', '欧美'];
  const HVAC_REGIONS = ['全部', '国内', '东南亚', '欧美'];

  const formatter = (zone, kind) => {
    const key = zone + kind;
    if (!formatters.has(key)) {
      formatters.set(
        key,
        new Intl.DateTimeFormat(
          'en-GB',
          Object.assign(
            {timeZone: zone},
            kind === 'date'
              ? {year: 'numeric', month: '2-digit', day: '2-digit'}
              : {hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZoneName: 'shortOffset'}
          )
        )
      );
    }
    return formatters.get(key);
  };

  const dayIn = (t, zone) => {
    const p = formatter(zone, 'date').format(t * 1000).split('/');
    return p[2] + '-' + p[1] + '-' + p[0];
  };
  const timeIn = (t, zone) => formatter(zone, 'time').format(t * 1000);
  const offsetDay = (day, n) => new Date(Date.parse(day + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
  const counterpartYearDay = day => {
    const y = Number(day.slice(0, 4));
    const otherY = y === 2026 ? 2025 : 2026;
    const md = day.slice(5) === '02-29' ? '02-28' : day.slice(5);
    return otherY + '-' + md;
  };

  function read(path) {
    if (!cache.has(path)) {
      cache.set(
        path,
        fetch(base + path)
          .then(r => {
            if (!r.ok) throw Error(path);
            return r.json();
          })
          .catch(e => {
            cache.delete(path);
            throw e;
          })
      );
    }
    return cache.get(path);
  }

  const link = (url, name) => '<a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer">' + esc(name) + ' ↗</a>';

  function modeSwitchHTML(activeTab) {
    return (
      '<nav class="pl-modes" aria-label="负荷曲线类别切换">' +
        '<a href="#load" class="pl-mode-tab' + (activeTab === 'grid' ? ' is-active' : '') + '">' +
          '<strong>国际电网实测负荷</strong><span>18 个电力系统 · 2025—2026（含北弗吉尼亚算力走廊 PJM-DOM）</span>' +
        '</a>' +
        '<a href="#load/dc" class="pl-mode-tab' + (activeTab === 'dc' ? ' is-active' : '') + '">' +
          '<strong>全球数据中心与算力负荷</strong><span>国内 · 东南亚 · 欧美 9 组算力曲线 + 爱尔兰抄表 + 亚太台账</span>' +
        '</a>' +
        '<a href="#load/hvac" class="pl-mode-tab' + (activeTab === 'hvac' ? ' is-active' : '') + '">' +
          '<strong>全球空调降温与采暖负荷</strong><span>国内 · 东南亚 · 欧美 10 组冷热曲线 + 四大电网气温弹性 + 15 套开源库</span>' +
        '</a>' +
        '<a href="#load/compare" class="pl-mode-tab' + (activeTab === 'compare' ? ' is-active' : '') + '">' +
          '<strong>国内外负荷对比与回测</strong><span>五省区模型与 18 个电网 · 午间、晚峰、充电移峰</span>' +
        '</a>' +
      '</nav>'
    );
  }

  async function samples(meta, day) {
    const month = meta.months.find(m => m.id === day.slice(0, 7));
    if (!month) return [];
    const data = await read('curves/' + meta.id + '/' + month.id + '.json');
    function boundary(date) {
      let a = 0, b = data.values.length;
      while (a < b) {
        const m = (a + b) >>> 1;
        if (dayIn(data.start + m * data.step, meta.zone) < date) a = m + 1;
        else b = m;
      }
      return a;
    }
    const a = boundary(day), b = boundary(offsetDay(day, 1));
    return data.values.slice(a, b).map((v, i) => ({v, t: data.start + (a + i) * data.step}));
  }

  function svgChart(rows, metaStep, other, otherStep, yoyRows, yoyStep, peerRows, peerStep, kind, zone) {
    const w = 840, h = 258, l = 66, r = 22, top = 22, bottom = 214;
    const valid = seq => seq.map(x => x.v).filter(Number.isFinite);
    const current = valid(rows), previous = valid(other), yoyValid = valid(yoyRows), peerValid = valid(peerRows);
    if (!current.length && !previous.length && !yoyValid.length && !peerValid.length) {
      return '<p class="pl-empty">当天没有可绘制的有效观测。</p>';
    }
    const peak = current.length ? Math.max(...current) : 0;
    const basePeak = previous.length ? Math.max(...previous) : 0;
    const yoyPeak = yoyValid.length ? Math.max(...yoyValid) : 0;
    const peerPeak = peerValid.length ? Math.max(...peerValid) : 0;
    const normalized = (v, max) => (kind === 'index' ? (max ? (v * 100) / max : null) : v);

    const span = [
      ...current.map(v => normalized(v, peak)),
      ...previous.map(v => normalized(v, basePeak)),
      ...yoyValid.map(v => normalized(v, yoyPeak)),
      ...peerValid.map(v => normalized(v, peerPeak)),
    ].filter(Number.isFinite);
    if (!span.length) return '<p class="pl-empty">当日峰值为零，无法计算相对负荷。</p>';

    const lo = Math.min(...span), hi = Math.max(...span);
    const pad = Math.max((hi - lo) * 0.12, hi * 0.015, 1);
    const ymin = Math.max(0, lo - pad), ymax = hi + pad;
    const xPos = frac => l + (w - r - l) * Math.min(1, Math.max(0, frac));
    const yPos = v => bottom - ((v - ymin) * (bottom - top)) / (ymax - ymin);

    let grid = '', ticks = '';
    for (let i = 0; i <= 4; i++) {
      const val = ymin + ((ymax - ymin) * i) / 4, py = yPos(val);
      grid +=
        '<path d="M' + l + ' ' + py + 'H' + (w - r) + '"/>' +
        '<text x="' + (l - 9) + '" y="' + (py + 4) + '" text-anchor="end">' +
        (kind === 'index' ? val.toFixed(0) + '%' : Math.round(val).toLocaleString('en-US')) +
        '</text>';
    }

    const axisSeq = rows.length ? rows : (yoyRows.length ? yoyRows : (other.length ? other : peerRows));
    const axisStep = rows.length ? metaStep : (yoyRows.length ? yoyStep : (other.length ? otherStep : peerStep));
    const axisStart = axisSeq[0].t;
    const axisSpan = Math.max(axisStep, axisSeq.length * axisStep);
    for (let i = 0; i <= 4; i++) {
      const frac = i / 4;
      const tickTs = axisStart + Math.round(frac * axisSpan);
      const label = i === 4 && zone !== 'UTC' && timeIn(tickTs, zone).startsWith('00:00')
        ? '24:00'
        : timeIn(tickTs, zone).split(' ')[0];
      ticks += '<text x="' + xPos(frac).toFixed(1) + '" y="240" text-anchor="middle">' + label + '</text>';
    }

    const line = (seq, stepSec, max) => {
      if (!seq.length) return '';
      const t0 = seq[0].t;
      const totalSpan = Math.max(stepSec, seq.length * stepSec);
      let d = '', pen = false, markers = '';
      seq.forEach((pt, i) => {
        const val = Number.isFinite(pt.v) ? normalized(pt.v, max) : null;
        if (!Number.isFinite(val)) {
          pen = false;
          return;
        }
        const frac = (pt.t - t0) / totalSpan;
        const cx = xPos(frac).toFixed(2), cy = yPos(val).toFixed(2);
        d += (pen ? 'L' : 'M') + cx + ' ' + cy;
        if (seq.length <= 48 || (!pen && (!seq[i + 1] || !Number.isFinite(seq[i + 1].v)))) {
          markers += '<circle cx="' + cx + '" cy="' + cy + '" r="' + (seq.length <= 25 ? '2.4' : '1.7') + '"/>';
        }
        pen = true;
      });
      return '<path d="' + d + '" fill="none" vector-effect="non-scaling-stroke"/>' + markers;
    };

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="研究日与对照日的日内负荷曲线">' +
      '<g class="pl-grid">' + grid + '</g>' +
      '<g class="pl-ticks">' + ticks + '</g>' +
      (other.length ? '<g class="pl-prior">' + line(other, otherStep, basePeak) + '</g>' : '') +
      (yoyRows.length ? '<g class="pl-yoy">' + line(yoyRows, yoyStep, yoyPeak) + '</g>' : '') +
      (peerRows.length ? '<g class="pl-peer">' + line(peerRows, peerStep, peerPeak) + '</g>' : '') +
      '<g class="pl-current">' + line(rows, metaStep, peak) + '</g>' +
      '</svg>'
    );
  }

  function svgDataCenterWeekChart(pts, altPts, peerPts, viewMode) {
    const w = 840, h = 262, l = 64, r = 22, top = 20, bottom = 216;
    if (!pts || !pts.length) return '<p class="pl-empty">暂无有效负荷序列。</p>';
    const n = pts.length;
    const xPos = (i, len) => l + ((w - r - l) * i) / Math.max(1, len - 1);

    const maxTot = Math.max(...pts.map(p => p.totalMW));
    const altMax = altPts.length ? Math.max(...altPts.map(p => p.totalMW)) : 1;
    const peerMax = peerPts.length ? Math.max(...peerPts.map(p => p.totalMW)) : 1;

    const valOf = (p, mx, field) => {
      if (viewMode === 'pue') return p.pue;
      if (viewMode === 'index') return mx ? (p[field] * 100) / mx : 0;
      return p[field];
    };

    const allVals = [];
    pts.forEach(p => {
      allVals.push(valOf(p, maxTot, 'totalMW'));
      if (viewMode === 'split') allVals.push(p.itMW);
    });
    altPts.forEach(p => allVals.push(valOf(p, altMax, 'totalMW')));
    peerPts.forEach(p => allVals.push(valOf(p, peerMax, 'totalMW')));

    const lo = Math.min(...allVals), hi = Math.max(...allVals);
    const pad = Math.max((hi - lo) * 0.14, viewMode === 'pue' ? 0.04 : hi * 0.02, 0.05);
    const ymin = viewMode === 'pue' ? Math.max(1.0, lo - pad) : Math.max(0, lo - pad);
    const ymax = hi + pad;
    const yPos = v => bottom - ((v - ymin) * (bottom - top)) / Math.max(1e-6, ymax - ymin);

    let grid = '', ticks = '';
    for (let i = 0; i <= 4; i++) {
      const val = ymin + ((ymax - ymin) * i) / 4, py = yPos(val);
      const txt = viewMode === 'pue'
        ? val.toFixed(2)
        : viewMode === 'index'
          ? val.toFixed(0) + '%'
          : (ymax <= 10 ? val.toFixed(2) : Math.round(val).toLocaleString('en-US'));
      grid += '<path d="M' + l + ' ' + py.toFixed(1) + 'H' + (w - r) + '"/><text x="' + (l - 9) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end">' + txt + '</text>';
    }

    const dayLabels = pts[0].t.includes('[')
      ? ['25% 负载阶跃', '50% 负载阶跃', '75% 负载阶跃', '100% 满载段']
      : ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    dayLabels.forEach((dl, idx) => {
      const frac = (idx + 0.5) / dayLabels.length;
      const xp = l + (w - r - l) * frac;
      if (idx > 0) {
        const sepX = l + (w - r - l) * (idx / dayLabels.length);
        grid += '<path d="M' + sepX.toFixed(1) + ' ' + top + 'V' + bottom + '" stroke-opacity=".55"/>';
      }
      ticks += '<text x="' + xp.toFixed(1) + '" y="240" text-anchor="middle">' + dl + '</text>';
    });

    const buildPath = (seq, mx, field) =>
      seq
        .map((p, i) => (i ? 'L' : 'M') + xPos(i, seq.length).toFixed(2) + ' ' + yPos(valOf(p, mx, field)).toFixed(2))
        .join('');

    let coolingArea = '';
    let itLine = '';
    if (viewMode === 'split') {
      const topPath = pts.map((p, i) => (i ? 'L' : 'M') + xPos(i, n).toFixed(2) + ' ' + yPos(p.totalMW).toFixed(2)).join('');
      const botPath = [...pts]
        .reverse()
        .map((p, k) => 'L' + xPos(n - 1 - k, n).toFixed(2) + ' ' + yPos(p.itMW).toFixed(2))
        .join('');
      coolingArea = '<path d="' + topPath + botPath + 'Z" fill="#e0a96d" fill-opacity=".24"/>';
      itLine = '<g class="pl-dc-it"><path d="' + buildPath(pts, maxTot, 'itMW') + '" fill="none" vector-effect="non-scaling-stroke"/></g>';
    }

    const altLine = altPts.length
      ? '<g class="pl-yoy"><path d="' + buildPath(altPts, altMax, 'totalMW') + '" fill="none" vector-effect="non-scaling-stroke"/></g>'
      : '';
    const peerLine = peerPts.length
      ? '<g class="pl-peer"><path d="' + buildPath(peerPts, peerMax, 'totalMW') + '" fill="none" vector-effect="non-scaling-stroke"/></g>'
      : '';
    const mainLine = '<g class="pl-current"><path d="' + buildPath(pts, maxTot, 'totalMW') + '" fill="none" vector-effect="non-scaling-stroke"/></g>';

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="数据中心逐时总负荷、IT负荷与PUE曲线">' +
        '<g class="pl-grid">' + grid + '</g>' +
        '<g class="pl-ticks">' + ticks + '</g>' +
        coolingArea +
        itLine +
        altLine +
        peerLine +
        mainLine +
      '</svg>'
    );
  }

  function svgIrelandChart(quarters) {
    if (!quarters || !quarters.length) return '';
    const w = 780, h = 210, l = 52, r = 48, top = 20, bottom = 176;
    const maxGWh = Math.max(...quarters.map(q => q.dcGWh)) * 1.12;
    const maxPct = Math.max(...quarters.map(q => q.sharePct)) * 1.12;
    const bw = (w - l - r) / quarters.length;
    const yBar = v => bottom - (v / maxGWh) * (bottom - top);
    const yPct = v => bottom - (v / maxPct) * (bottom - top);

    let grid = '', bars = '', line = '', labels = '';
    for (let i = 0; i <= 3; i++) {
      const gv = (maxGWh * i) / 3, pv = (maxPct * i) / 3, py = yBar(gv);
      grid +=
        '<path d="M' + l + ' ' + py.toFixed(1) + 'H' + (w - r) + '"/>' +
        '<text x="' + (l - 7) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end">' + Math.round(gv) + '</text>' +
        '<text x="' + (w - r + 7) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="start">' + pv.toFixed(0) + '%</text>';
    }
    quarters.forEach((q, i) => {
      const cx = l + i * bw + bw * 0.5;
      const by = yBar(q.dcGWh);
      bars += '<rect x="' + (l + i * bw + 1.2).toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + Math.max(2, bw - 2.4).toFixed(1) + '" height="' + (bottom - by).toFixed(1) + '" fill="#8ec3b0" rx="1"><title>' + esc(q.quarter + '：' + q.dcGWh + ' GWh（占全网 ' + q.sharePct + '%，折合均荷 ' + q.avgMW + ' MW）') + '</title></rect>';
      line += (i ? 'L' : 'M') + cx.toFixed(1) + ' ' + yPct(q.sharePct).toFixed(1);
      if (q.quarter.endsWith('Q1') && (i % 8 === 0 || i >= quarters.length - 4)) {
        labels += '<text x="' + cx.toFixed(1) + '" y="196" text-anchor="middle">' + esc(q.quarter.slice(0, 4)) + '</text>';
      }
    });
    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="爱尔兰数据中心季度实测用电量与占全国总用电比例">' +
        '<g class="pl-grid">' + grid + '</g>' +
        '<g>' + bars + '</g>' +
        '<path d="' + line + '" fill="none" stroke="#b85a28" stroke-width="2.4"/>' +
        '<g class="pl-ticks">' + labels + '</g>' +
      '</svg>'
    );
  }

  function svgHvacWeekChart(pts, altPts, peerPts, viewMode) {
    const hasTempAxis = viewMode === 'temp';
    const w = 840, h = 262, l = 64, r = hasTempAxis ? 50 : 22, top = 20, bottom = 216;
    if (!pts || !pts.length) return '<p class="pl-empty">暂无有效降温/采暖负荷序列。</p>';
    const n = pts.length;
    const xPos = (i, len) => l + ((w - r - l) * i) / Math.max(1, len - 1);

    const field = viewMode === 'split' ? 'totalVal' : 'hvacVal';
    const maxMain = Math.max(1e-3, ...pts.map(p => p[field]));
    const altMax = altPts.length ? Math.max(1e-3, ...altPts.map(p => p[field])) : 1;
    const peerMax = peerPts.length ? Math.max(1e-3, ...peerPts.map(p => p[field])) : 1;

    const valOf = (p, mx, f) => (viewMode === 'index' ? (mx ? (p[f] * 100) / mx : 0) : p[f]);

    const allVals = [];
    pts.forEach(p => {
      allVals.push(valOf(p, maxMain, field));
      if (viewMode === 'split') allVals.push(p.baseVal);
    });
    if (!hasTempAxis) {
      altPts.forEach(p => allVals.push(valOf(p, altMax, field)));
      peerPts.forEach(p => allVals.push(valOf(p, peerMax, field)));
    }

    const lo = Math.min(...allVals), hi = Math.max(...allVals);
    const pad = Math.max((hi - lo) * 0.14, hi * 0.02, 0.05);
    const ymin = Math.max(0, lo - pad), ymax = hi + pad;
    const yPos = v => bottom - ((v - ymin) * (bottom - top)) / Math.max(1e-6, ymax - ymin);

    let grid = '', ticks = '';
    for (let i = 0; i <= 4; i++) {
      const val = ymin + ((ymax - ymin) * i) / 4, py = yPos(val);
      const txt = viewMode === 'index'
        ? val.toFixed(0) + '%'
        : (ymax <= 25 ? val.toFixed(1) : Math.round(val).toLocaleString('en-US'));
      grid += '<path d="M' + l + ' ' + py.toFixed(1) + 'H' + (w - r) + '"/><text x="' + (l - 9) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end">' + txt + '</text>';
    }

    for (let d = 0; d < 7; d++) {
      const samplePt = pts[Math.min(n - 1, d * 24)];
      const dayText = samplePt && samplePt.t ? samplePt.t.split(' ')[0].slice(-5) : ('第' + (d + 1) + '日');
      const frac = (d + 0.5) / 7;
      const xp = l + (w - r - l) * frac;
      if (d > 0) {
        const sepX = l + (w - r - l) * (d / 7);
        grid += '<path d="M' + sepX.toFixed(1) + ' ' + top + 'V' + bottom + '" stroke-opacity=".55"/>';
      }
      ticks += '<text x="' + xp.toFixed(1) + '" y="240" text-anchor="middle">' + esc(dayText) + '</text>';
    }

    const buildPath = (seq, mx, f) =>
      seq.map((p, i) => (i ? 'L' : 'M') + xPos(i, seq.length).toFixed(2) + ' ' + yPos(valOf(p, mx, f)).toFixed(2)).join('');

    let hvacArea = '', baseLine = '', tempLine = '';
    if (viewMode === 'split') {
      const topPath = pts.map((p, i) => (i ? 'L' : 'M') + xPos(i, n).toFixed(2) + ' ' + yPos(p.totalVal).toFixed(2)).join('');
      const botPath = [...pts].reverse().map((p, k) => 'L' + xPos(n - 1 - k, n).toFixed(2) + ' ' + yPos(p.baseVal).toFixed(2)).join('');
      hvacArea = '<path d="' + topPath + botPath + 'Z" fill="#3aa394" fill-opacity=".25"/>';
      baseLine = '<g class="pl-dc-it"><path d="' + buildPath(pts, maxMain, 'baseVal') + '" fill="none" vector-effect="non-scaling-stroke"/></g>';
    } else if (hasTempAxis) {
      const temps = pts.map(p => Number.isFinite(p.tempC) ? p.tempC : 20);
      const tLo = Math.min(...temps), tHi = Math.max(...temps);
      const tPad = Math.max((tHi - tLo) * 0.16, 1.5);
      const tMin = tLo - tPad, tMax = tHi + tPad;
      const yTemp = tv => bottom - ((tv - tMin) * (bottom - top)) / Math.max(1e-6, tMax - tMin);
      for (let i = 0; i <= 4; i++) {
        const tv = tMin + ((tMax - tMin) * i) / 4, py = yTemp(tv);
        grid += '<text x="' + (w - r + 7) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="start" fill="#b44318">' + tv.toFixed(1) + '℃</text>';
      }
      const tPath = temps.map((tv, i) => (i ? 'L' : 'M') + xPos(i, n).toFixed(2) + ' ' + yTemp(tv).toFixed(2)).join('');
      tempLine = '<g class="pl-temp-line"><path d="' + tPath + '" fill="none" vector-effect="non-scaling-stroke"/></g>';
    }

    const altLine = !hasTempAxis && altPts.length
      ? '<g class="pl-yoy"><path d="' + buildPath(altPts, altMax, field) + '" fill="none" vector-effect="non-scaling-stroke"/></g>'
      : '';
    const peerLine = !hasTempAxis && peerPts.length
      ? '<g class="pl-peer"><path d="' + buildPath(peerPts, peerMax, field) + '" fill="none" vector-effect="non-scaling-stroke"/></g>'
      : '';
    const mainLine = '<g class="pl-current"><path d="' + buildPath(pts, maxMain, field) + '" fill="none" vector-effect="non-scaling-stroke"/></g>';

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="连续168小时降温与采暖负荷时序曲线">' +
        '<g class="pl-grid">' + grid + '</g>' +
        '<g class="pl-ticks">' + ticks + '</g>' +
        hvacArea +
        baseLine +
        altLine +
        peerLine +
        mainLine +
        tempLine +
      '</svg>'
    );
  }

  function svgHvacDiurnalChart(dMain, dAlt, dPeer) {
    const w = 840, h = 258, l = 62, r = 22, top = 20, bottom = 214;
    if (!dMain || dMain.length !== 24) return '<p class="pl-empty">暂无 24 小时日内典型曲线。</p>';
    const xPos = i => l + ((w - r - l) * i) / 23;
    const yPos = v => bottom - (Math.max(0, Math.min(108, v)) / 108) * (bottom - top);

    let grid = '', ticks = '';
    [0, 25, 50, 75, 100].forEach(val => {
      const py = yPos(val);
      grid += '<path d="M' + l + ' ' + py.toFixed(1) + 'H' + (w - r) + '"/><text x="' + (l - 9) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end">' + val + '%</text>';
    });
    [0, 4, 8, 12, 16, 20, 23].forEach(hr => {
      ticks += '<text x="' + xPos(hr).toFixed(1) + '" y="240" text-anchor="middle">' + String(hr).padStart(2, '0') + ':00</text>';
    });

    const mkLine = (arr, cls) => {
      if (!arr || arr.length !== 24) return '';
      const d = arr.map((v, i) => (i ? 'L' : 'M') + xPos(i).toFixed(2) + ' ' + yPos(v).toFixed(2)).join('');
      const dots = arr.map((v, i) => '<circle cx="' + xPos(i).toFixed(2) + '" cy="' + yPos(v).toFixed(2) + '" r="2.3"/>').join('');
      return '<g class="' + cls + '"><path d="' + d + '" fill="none" vector-effect="non-scaling-stroke"/>' + dots + '</g>';
    };

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="24小时日内归一化降温与采暖负荷曲线">' +
        '<g class="pl-grid">' + grid + '</g>' +
        '<g class="pl-ticks">' + ticks + '</g>' +
        mkLine(dAlt, 'pl-yoy') +
        mkLine(dPeer, 'pl-peer') +
        mkLine(dMain, 'pl-current') +
      '</svg>'
    );
  }

  function svgGridVCurveChart(vc) {
    if (!vc || !vc.scatter || !vc.scatter.length) return '';
    const w = 780, h = 215, l = 58, r = 20, top = 18, bottom = 180;
    const pts = vc.scatter;
    const tVals = pts.map(p => p.t), mVals = pts.map(p => p.mw);
    const tMin = Math.floor(Math.min(...tVals) - 2), tMax = Math.ceil(Math.max(...tVals) + 2);
    const mMin = Math.max(0, Math.min(...mVals) * 0.9), mMax = Math.max(...mVals) * 1.07;
    const xPos = tv => l + ((tv - tMin) / Math.max(1, tMax - tMin)) * (w - r - l);
    const yPos = mv => bottom - ((mv - mMin) / Math.max(1, mMax - mMin)) * (bottom - top);

    let grid = '', ticks = '', dots = '', line = '';
    for (let i = 0; i <= 3; i++) {
      const mv = mMin + ((mMax - mMin) * i) / 3, py = yPos(mv);
      grid += '<path d="M' + l + ' ' + py.toFixed(1) + 'H' + (w - r) + '"/><text x="' + (l - 7) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end">' + Math.round(mv / 1000) + 'k</text>';
    }
    for (let i = 0; i <= 5; i++) {
      const tv = tMin + ((tMax - tMin) * i) / 5;
      ticks += '<text x="' + xPos(tv).toFixed(1) + '" y="199" text-anchor="middle">' + tv.toFixed(0) + '℃</text>';
    }

    // Comfort deadband highlight (14.5C to 20.5C)
    const x14 = Math.max(l, Math.min(w - r, xPos(14.5)));
    const x20 = Math.max(l, Math.min(w - r, xPos(20.5)));
    const band = x20 > x14 ? '<rect x="' + x14.toFixed(1) + '" y="' + top + '" width="' + (x20 - x14).toFixed(1) + '" height="' + (bottom - top) + '" fill="#92c9b1" fill-opacity=".15"/>' : '';

    pts.forEach(p => {
      const col = p.t >= 21 ? '#c95624' : p.t <= 13 ? '#1f62a6' : '#528775';
      dots += '<circle cx="' + xPos(p.t).toFixed(1) + '" cy="' + yPos(p.mw).toFixed(1) + '" r="2.7" fill="' + col + '" fill-opacity=".55"><title>' + esc(p.d + '：日均温 ' + p.t + '℃，日最高负荷 ' + fmtInt(p.mw) + ' MW') + '</title></circle>';
    });
    (vc.curve || []).forEach((c, idx) => {
      line += (idx ? 'L' : 'M') + xPos(c.t).toFixed(1) + ' ' + yPos(c.mw).toFixed(1);
    });

    return (
      '<svg viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="电网工作日最高负荷与日均气温V型散点关系">' +
        band +
        '<g class="pl-grid">' + grid + '</g>' +
        '<g>' + dots + '</g>' +
        (line ? '<path d="' + line + '" fill="none" stroke="#124a3f" stroke-width="2.6"/>' : '') +
        '<g class="pl-ticks">' + ticks + '</g>' +
      '</svg>'
    );
  }

  async function renderHvac(host, root, focusId) {
    let hvData;
    try {
      hvData = await read('hvac-load.json');
    } catch {
      root.innerHTML = modeSwitchHTML('hvac') + '<p class="pl-empty">全球降温与采暖负荷库暂时无法读取。<button class="pl-retry">重试</button></p>';
      root.querySelector('button').onclick = () => render(host, 'hvac');
      return;
    }
    if (!host.isConnected) return;

    const profiles = hvData.profiles || [];
    const cleanFocus = (focusId || '').replace(/^hvac-?/, '');
    let profile = profiles.find(p => p.id === cleanFocus) || profiles[0];
    let region = '全部';
    let season = profile.defaultSeason || 'summer';
    let viewMode = 'split';
    let seasonCompare = false;
    let peerId = '';
    const vCurves = hvData.gridSensitivity || [];
    let activeVId = (vCurves[0] && vCurves[0].id) || 'ercot';

    const regionCounts = Object.fromEntries(
      HVAC_REGIONS.map(r => [r, r === '全部' ? profiles.length : profiles.filter(p => p.region === r).length])
    );

    const peerOpts = () =>
      '<option value="">不叠加其他区域曲线</option>' +
      ['国内', '东南亚', '欧美']
        .map(
          reg =>
            '<optgroup label="' + reg + '">' +
            profiles
              .filter(p => p.region === reg)
              .map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>')
              .join('') +
            '</optgroup>'
        )
        .join('');

    const cnBench = hvData.chinaBenchmarks || [];
    const openList = hvData.openDatasets || [];

    root.innerHTML =
      modeSwitchHTML('hvac') +
      '<div class="pl-toolbar">' +
        '<div class="pl-regions" role="group" aria-label="按区域筛选降温与采暖样本">' +
          HVAC_REGIONS.map(
            r =>
              '<button type="button" data-hvregion="' + r + '" aria-pressed="' + (r === region) + '">' +
              (r === '全部' ? '全部冷热样本' : r + '降温/采暖') +
              ' <small>' + regionCounts[r] + '</small></button>'
          ).join('') +
        '</div>' +
        '<div class="pl-summary"><a href="#load/ercot" class="pl-gridjump">对照得州 ERCOT / 法国 RTE 2025—2026 逐日电网曲线 →</a></div>' +
      '</div>' +
      '<div class="pl-sources" role="group" aria-label="选择降温或电采暖负荷序列"></div>' +
      '<div class="pl-controls">' +
        '<label>典型季节 / 工况<select data-hv="season"></select></label>' +
        '<label>展示维度<select data-hv="mode">' +
          '<option value="split">总负荷 + 基荷与冷热拆解（168h）</option>' +
          '<option value="hvac">纯降温 / 电采暖负荷（168h）</option>' +
          '<option value="diurnal">24 小时典型日归一化曲线（%）</option>' +
          '<option value="temp">冷热负荷 × 室外气温双轴耦合</option>' +
          '<option value="index">周峰值归一化对比（%）</option>' +
        '</select></label>' +
        '<label>跨区域曲线对比<select data-hv="peer">' + peerOpts() + '</select></label>' +
        '<label class="pl-check"><input type="checkbox" data-hv="seasonCompare">同图叠加冬/夏对照</label>' +
      '</div>' +
      '<div class="pl-results" aria-live="polite"></div>' +
      '<div class="pl-bottom">' +
        '<section id="pl-vcurve-panel">' +
          '<h3>四大国际电网“日最高负荷—日均气温”V 型实测弹性（2025—2026）</h3>' +
          '<p>提取本站 2025—2026 年全部工作日实测最高负荷（MW）与负荷中心日均温（℃）：绿色带（14.5—20.5℃）为无冷热需求温和基荷区，右侧橙点为夏季空调降温爬坡，左侧蓝点为冬季电采暖爬坡。</p>' +
          '<div class="pl-vtabs" role="group" aria-label="选择电网查看气温敏感度"></div>' +
          '<div class="pl-vbody"></div>' +
        '</section>' +
        '<section>' +
          '<h3>国内省级与重点城市电网降温 / 采暖负荷实证台账</h3>' +
          '<p>汇总国家电网、南方电网与国家发改委能源研究所公开披露的省级及特大城市电网夏季空调占比、温度弹性与保供紧平衡窗口：</p>' +
          '<div class="pl-overview-scroll">' +
            '<table class="pl-overview-table">' +
              '<thead><tr><th>电网 / 区域</th><th>峰值冷热占比</th><th>气温敏感度与调节潜力</th><th>高峰窗口</th><th>官方出处</th></tr></thead>' +
              '<tbody>' +
                cnBench.map(b =>
                  '<tr>' +
                    '<td><strong>' + esc(b.grid) + '</strong><small>' + esc(b.peakNote) + '</small></td>' +
                    '<td><b>' + esc(b.sharePct) + '</b></td>' +
                    '<td style="text-align:left;white-space:normal;min-width:190px">' + esc(b.sensitivity) + '</td>' +
                    '<td>' + esc(b.peakWindow) + '</td>' +
                    '<td>' + link(b.sourceUrl, b.sourceName) + '</td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<p class="pl-origin"><a download href="' + base + 'hvac-profiles.csv">下载全球 10 组降温与电采暖逐时曲线合集 CSV ↓</a></p>' +
        '</section>' +
      '</div>' +
      '<section class="pl-overview">' +
        '<div class="pl-overview-head"><div><h3>全球 15 套开源空调降温、热泵采暖负荷与建筑终端能耗数据集索引（GitHub / OEDI / OPSD / Figshare / Zenodo）</h3><p>涵盖微观分项空调 1 分钟级智能电表、全美 90 万栋建筑终端拆分、欧洲 28 国热泵动态 COP 及中国五大气候区建筑暖通开源门户。</p></div></div>' +
        '<div class="pl-overview-scroll">' +
          '<table class="pl-overview-table">' +
            '<thead><tr><th>数据集与开源仓库</th><th>覆盖区域</th><th>冷热指标与口径</th><th>时间粒度</th><th>开源入口</th></tr></thead>' +
            '<tbody>' +
              openList.map(d =>
                '<tr>' +
                  '<td><strong>' + esc(d.name) + '</strong></td>' +
                  '<td>' + esc(d.region) + '</td>' +
                  '<td style="text-align:left;white-space:normal;min-width:210px">' + esc(d.kind) + '</td>' +
                  '<td>' + esc(d.granularity) + '</td>' +
                  '<td>' + link(d.url, '打开仓库') + '</td>' +
                '</tr>'
              ).join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>';

    const sourcesBox = root.querySelector('.pl-sources');
    const seasonSelect = root.querySelector('[data-hv="season"]');
    const modeSelect = root.querySelector('[data-hv="mode"]');
    const peerSelect = root.querySelector('[data-hv="peer"]');
    const results = root.querySelector('.pl-results');
    const vTabs = root.querySelector('.pl-vtabs');
    const vBody = root.querySelector('.pl-vbody');

    function drawVCurve() {
      const vc = vCurves.find(v => v.id === activeVId) || vCurves[0];
      if (!vc) return;
      vTabs.innerHTML = vCurves.map(v =>
        '<button type="button" data-vid="' + esc(v.id) + '" aria-pressed="' + (v.id === vc.id) + '">' + esc(v.name) + '</button>'
      ).join('');
      vBody.innerHTML =
        '<div class="pl-vstats">' +
          '<div><span>温和日基准峰值（15—20℃）</span><strong>' + fmtInt(vc.mildBaseMW) + ' MW</strong><small>' + esc(vc.weatherAnchor) + ' · ' + vc.weekdayCount + ' 个工作日</small></div>' +
          '<div><span>夏季升温边际弹性（≥21℃）</span><strong>+' + fmtInt(vc.coolSlopeMWPerC) + ' MW / ℃</strong><small>约 +' + vc.coolPctPerC + '% 基准负荷 / +1℃</small></div>' +
          '<div><span>冬季降温边际弹性（≤13℃）</span><strong>' + (vc.heatSlopeMWPerDropC > 0 ? '+' + fmtInt(vc.heatSlopeMWPerDropC) + ' MW / -1℃' : '无显著电采暖斜率') + '</strong><small>' + (vc.heatPctPerDropC > 0 ? '约 +' + vc.heatPctPerDropC + '% 基准负荷 / -1℃' : '以天然气采暖或温和冬季为主') + '</small></div>' +
        '</div>' +
        '<div class="pl-chart">' + svgGridVCurveChart(vc) + '</div>' +
        '<div class="pl-key"><span>分温区工作日均值折线（MW，纵轴单位千 MW）</span><small><a href="#load/' + esc(vc.id) + '" class="pl-gridjump">打开 ' + esc(vc.id.toUpperCase()) + ' 逐日曲线 →</a></small></div>';
    }

    function drawHvac() {
      root.querySelectorAll('[data-hvregion]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.hvregion === region)));
      const visible = region === '全部' ? profiles : profiles.filter(p => p.region === region);
      sourcesBox.innerHTML = visible
        .map(p => {
          const u = p.unit || 'MW';
          const defKey = p.defaultSeason === 'winter' ? 'winter' : 'summer';
          const s = p.seasons[defKey] || p.seasons.summer;
          const tag = defKey === 'winter' ? '冬峰冷热 ' : '夏峰降温 ';
          return (
            '<button type="button" data-hvid="' + esc(p.id) + '" aria-pressed="' + (p.id === profile.id) + '">' +
              '<small class="pl-card-tag"><i>' + esc(p.region) + '</i><b>' + esc(p.badge) + '</b></small>' +
              '<strong>' + esc(p.name) + '</strong>' +
              '<span>' + tag + fmt(s.peakHvac) + ' ' + u + ' · 占总峰 ' + s.hvacShareAtPeakPct + '%</span>' +
            '</button>'
          );
        })
        .join('');

      seasonSelect.innerHTML =
        '<option value="summer">' + esc(profile.seasons.summer.label) + '</option>' +
        '<option value="winter">' + esc(profile.seasons.winter.label) + '</option>';
      seasonSelect.value = season;
      modeSelect.value = viewMode;
      if (peerId === profile.id) peerId = '';
      peerSelect.value = peerId;
      Array.from(peerSelect.options).forEach(opt => {
        if (opt.value) opt.disabled = opt.value === profile.id;
      });

      const u = profile.unit || 'MW';
      const curS = profile.seasons[season] || profile.seasons.summer;
      const otherKey = season === 'summer' ? 'winter' : 'summer';
      const altS = profile.seasons[otherKey];
      const peerProf = peerId ? profiles.find(p => p.id === peerId) : null;
      const peerS = peerProf ? (peerProf.seasons[season] || peerProf.seasons.summer) : null;

      let effectiveMode = viewMode;
      let scaleHint = '';
      if (peerProf && (effectiveMode === 'split' || effectiveMode === 'hvac') && ((peerProf.unit || 'MW') !== u || Math.max(curS.peakHvac, peerS.peakHvac) / Math.max(1, Math.min(curS.peakHvac, peerS.peakHvac)) > 5)) {
        effectiveMode = 'index';
        scaleHint = '<p class="pl-notice">所选两套曲线量纲或体量差异较大，已自动按周峰值归一化（%）对齐比较日内与周内波形。</p>';
      }

      const pts = curS.points || [];
      const altPts = seasonCompare && altS ? altS.points : [];
      const peerPts = peerS ? peerS.points : [];
      const subBaseLabel = (profile.subLabels && profile.subLabels[0]) || '非气象敏感基荷';
      const subHvacLabel = (profile.subLabels && profile.subLabels[1]) || '降温/采暖电负荷';
      const hasCop = pts.some(p => Number.isFinite(p.cop));

      const chartSvg = effectiveMode === 'diurnal'
        ? svgHvacDiurnalChart(curS.diurnal24, seasonCompare && altS ? altS.diurnal24 : null, peerS ? peerS.diurnal24 : null)
        : svgHvacWeekChart(pts, altPts, peerPts, effectiveMode);

      const unitBadge = effectiveMode === 'diurnal'
        ? '日内平均峰值 = 100%'
        : effectiveMode === 'index'
          ? '周峰值 = 100%'
          : effectiveMode === 'temp'
            ? '左轴：' + u + ' · 右轴：℃'
            : '单位：' + u;

      const kpi = (label, val, note) => '<div><span>' + label + '</span><strong>' + val + '</strong><small>' + note + '</small></div>';

      results.innerHTML =
        '<div class="pl-sheet">' +
          '<div class="pl-charthead">' +
            '<div><span>' + esc(profile.region + ' · ' + profile.location + ' · ' + profile.badge) + '</span><h2>' + esc(profile.name) + ' · ' + esc(curS.label) + '</h2></div>' +
            '<b>' + esc(unitBadge) + '</b>' +
          '</div>' +
          '<div class="pl-chart">' + chartSvg + '</div>' +
          '<div class="pl-key">' +
            '<span>' + esc(effectiveMode === 'split' ? '总负荷（基荷 + 冷热负荷）' : subHvacLabel) + '</span>' +
            (effectiveMode === 'split' ? '<span class="pl-it-key">' + esc(subBaseLabel) + '</span><span class="pl-hvac-cool-key">青色填充带：' + esc(subHvacLabel) + '</span>' : '') +
            (effectiveMode === 'temp' ? '<span class="pl-temp-key">室外干球气温（℃）</span>' : '') +
            (effectiveMode !== 'temp' && (altPts.length || (effectiveMode === 'diurnal' && seasonCompare && altS)) ? '<span class="pl-yoy-key">' + esc(altS.label) + '</span>' : '') +
            (effectiveMode !== 'temp' && peerProf && (peerPts.length || effectiveMode === 'diurnal') ? '<span class="pl-peer-key">' + esc(peerProf.name) + '</span>' : '') +
            '<small>' + (effectiveMode === 'diurnal' ? '7 天逐时均值折算 24 小时典型日曲线' : '连续 168 个小时采样点') + '</small>' +
          '</div>' +
          scaleHint +
          '<div class="pl-kpis">' +
            kpi('周最高总负荷', fmt(curS.peakTotal) + ' <em>' + u + '</em>', '周平均总负荷 ' + fmt(curS.avgTotal) + ' ' + u) +
            kpi('最高降温/采暖负荷', fmt(curS.peakHvac) + ' <em>' + u + '</em>', '周均冷热负荷 ' + fmt(curS.avgHvac) + ' ' + u + ' · 负荷率 ' + curS.loadFactorPct + '%') +
            kpi('总峰值时刻冷热占比', curS.hvacShareAtPeakPct + '<em>%</em>', '总最低负荷 ' + fmt(curS.minTotal) + ' ' + u) +
            kpi('周内室外气温区间', (curS.minTempC ?? '—') + ' ~ ' + (curS.maxTempC ?? '—') + ' <em>℃</em>',
                '周均气温 ' + (curS.avgTempC ?? '—') + '℃' + (curS.avgCop ? ' · 均 COP/EER ' + curS.avgCop : '')) +
          '</div>' +
        '</div>' +
        '<div class="pl-bottom">' +
          '<section>' +
            '<h3>数据来源与剥离/测量口径</h3>' +
            '<p>' + esc(profile.basis) + '</p>' +
            '<dl>' +
              '<dt>数据性质</dt><dd><span class="pg-badge ' + (profile.isReal ? 'is-real' : 'is-demo') + '">' + esc(profile.badge) + '</span></dd>' +
              '<dt>发布来源</dt><dd>' + esc(profile.operator) + '</dd>' +
              '<dt>覆盖节点</dt><dd>' + esc(profile.location) + '</dd>' +
            '</dl>' +
            '<p class="pl-origin">' +
              link(profile.sourceUrl, '主数据集 / 开源仓库') +
              (profile.secondaryUrl ? ' · ' + link(profile.secondaryUrl, '配套气象 / 参考文献') : '') +
            '</p>' +
          '</section>' +
          '<section>' +
            '<h3>时序导出与 168 小时逐点明细</h3>' +
            '<p>单套 CSV 同时导出该样本在夏季与冬季两套典型周下的非气象基荷、降温/采暖电负荷、总负荷、冷热占比及逐时室外气温。</p>' +
            '<div class="pl-download">' +
              '<button type="button" data-hv-csv>下载当前冷热序列 CSV ↓</button>' +
              '<a download href="' + base + 'hvac-profiles.csv">下载全球 10 组合集 CSV ↓</a>' +
            '</div>' +
            '<details class="pl-table">' +
              '<summary>查看当前工况全部 ' + pts.length + ' 个小时时点明细</summary>' +
              '<div><table><thead><tr><th>当地时刻</th><th>基荷（' + u + '）</th><th>冷热负荷</th><th>总负荷</th><th>冷热占比</th><th>气温</th>' + (hasCop ? '<th>COP</th>' : '') + '</tr></thead><tbody>' +
                pts.map(pt =>
                  '<tr><td>' + esc(pt.t) + '</td><td>' + fmt(pt.baseVal) + '</td><td><b>' + fmt(pt.hvacVal) + '</b></td><td>' + fmt(pt.totalVal) + '</td><td>' + pt.hvacSharePct + '%</td><td>' + pt.tempC + '℃</td>' + (hasCop ? '<td>' + (pt.cop ?? '—') + '</td>' : '') + '</tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</details>' +
          '</section>' +
        '</div>';

      results.querySelector('[data-hv-csv]').onclick = () => {
        const rowsOut = [['profile_id', 'name', 'season', 'timestamp_local', 'base_' + u, 'hvac_' + u, 'total_' + u, 'hvac_share_pct', 'temp_C', 'cop_or_eer', 'source_url']];
        for (const [sk, sv] of Object.entries(profile.seasons)) {
          for (const pt of sv.points) {
            rowsOut.push([profile.id, profile.name, sk, pt.t, pt.baseVal, pt.hvacVal, pt.totalVal, pt.hvacSharePct, pt.tempC ?? '', pt.cop ?? '', profile.sourceUrl]);
          }
        }
        const blob = new Blob(['\ufeff' + rowsOut.map(r => r.join(',')).join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'});
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url;
        a.download = 'hvac-' + profile.id + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      };
    }

    root.querySelector('.pl-regions').onclick = e => {
      const b = e.target.closest('button[data-hvregion]');
      if (!b) return;
      region = b.dataset.hvregion;
      if (region !== '全部' && profile.region !== region) {
        const first = profiles.find(p => p.region === region);
        if (first) {
          profile = first;
          season = profile.defaultSeason || 'summer';
          history.replaceState(null, '', '#load/hvac-' + profile.id);
        }
      }
      drawHvac();
    };

    sourcesBox.onclick = e => {
      const b = e.target.closest('button[data-hvid]');
      if (!b) return;
      const picked = profiles.find(p => p.id === b.dataset.hvid);
      if (!picked) return;
      profile = picked;
      season = profile.defaultSeason || 'summer';
      history.replaceState(null, '', '#load/hvac-' + profile.id);
      drawHvac();
    };

    root.querySelector('.pl-controls').onchange = e => {
      const k = e.target.dataset.hv;
      if (!k) return;
      if (k === 'season') season = e.target.value;
      else if (k === 'mode') viewMode = e.target.value;
      else if (k === 'peer') peerId = e.target.value;
      else if (k === 'seasonCompare') seasonCompare = e.target.checked;
      drawHvac();
    };

    vTabs.onclick = e => {
      const b = e.target.closest('button[data-vid]');
      if (!b) return;
      activeVId = b.dataset.vid;
      drawVCurve();
    };

    drawHvac();
    drawVCurve();
  }

  async function renderDataCenters(host, root, focusId) {
    let dcData;
    try {
      dcData = await read('datacenter-load.json');
    } catch {
      root.innerHTML = modeSwitchHTML('dc') + '<p class="pl-empty">数据中心负荷库暂时无法读取。<button class="pl-retry">重试</button></p>';
      root.querySelector('button').onclick = () => render(host, 'dc');
      return;
    }
    if (!host.isConnected) return;

    const profiles = dcData.profiles || [];
    const cleanFocus = (focusId || '').replace(/^dc-?/, '');
    let profile = profiles.find(p => p.id === cleanFocus) || profiles[0];
    let region = '全部';
    let season = 'summer';
    let viewMode = 'split';
    let seasonCompare = false;
    let peerId = '';

    const regionCounts = Object.fromEntries(
      DC_REGIONS.map(r => [r, r === '全部' ? profiles.length : profiles.filter(p => p.region === r).length])
    );

    const peerOpts = () =>
      '<option value="">不叠加其他算力中心</option>' +
      ['国内', '东南亚', '欧美']
        .map(
          reg =>
            '<optgroup label="' + reg + '">' +
            profiles
              .filter(p => p.region === reg)
              .map(p => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>')
              .join('') +
            '</optgroup>'
        )
        .join('');

    const ireland = dcData.irelandCSO || {quarters: []};
    const irFirst = ireland.quarters[0], irLast = ireland.quarters.at(-1);
    const buildout = dcData.regionalBuildout || {markets: []};
    const openList = dcData.openDatasets || [];

    root.innerHTML =
      modeSwitchHTML('dc') +
      '<div class="pl-toolbar">' +
        '<div class="pl-regions" role="group" aria-label="按区域筛选数据中心">' +
          DC_REGIONS.map(
            r =>
              '<button type="button" data-dcregion="' + r + '" aria-pressed="' + (r === region) + '">' +
              (r === '全部' ? '全部算力样本' : r + '数据中心') +
              ' <small>' + regionCounts[r] + '</small></button>'
          ).join('') +
        '</div>' +
        '<div class="pl-summary"><a href="#load/pjm_dom" class="pl-gridjump">对比美东北弗吉尼亚算力走廊（PJM-DOM）2025—2026 电网实测 →</a></div>' +
      '</div>' +
      '<div class="pl-sources" role="group" aria-label="选择数据中心或智算集群"></div>' +
      '<div class="pl-controls">' +
        '<label>典型季节 / 工况<select data-dc="season"></select></label>' +
        '<label>展示维度<select data-dc="mode">' +
          '<option value="split">总负荷 + IT 与制冷拆解</option>' +
          '<option value="index">周峰值归一化对比（%）</option>' +
          '<option value="pue">逐时 PUE 走势</option>' +
        '</select></label>' +
        '<label>跨区域算力曲线对比<select data-dc="peer">' + peerOpts() + '</select></label>' +
        '<label class="pl-check"><input type="checkbox" data-dc="seasonCompare">同图叠加冬/夏（或改造前后）对比</label>' +
      '</div>' +
      '<div class="pl-results" aria-live="polite"></div>' +
      '<div class="pl-bottom">' +
        '<section>' +
          '<h3>爱尔兰全国数据中心独立抄表实测（2015—2025）</h3>' +
          '<p>爱尔兰中央统计局（CSO MEC02）按季度对全国所有并网数据中心独立抄表：' +
            (irFirst && irLast
              ? irFirst.quarter + ' 数据中心用电 <b>' + irFirst.dcGWh + ' GWh</b>（占全国总用电 <b>' + irFirst.sharePct + '%</b>），至 ' +
                irLast.quarter + ' 升至 <b>' + irLast.dcGWh + ' GWh</b>（占全国总用电 <b>' + irLast.sharePct + '%</b>，折合全季连续均荷 <b>' + irLast.avgMW + ' MW</b>）。'
              : '') +
          '</p>' +
          '<div class="pl-chart">' + svgIrelandChart(ireland.quarters) + '</div>' +
          '<div class="pl-key"><span class="pl-bar-key">左轴：数据中心季度实测电量（GWh）</span><span class="pl-yoy-key">右轴：占爱尔兰全网实测总用电比例（%）</span><small>' + link(ireland.sourceUrl, 'CSO MEC02 官方数据表') + '</small></div>' +
        '</section>' +
        '<section>' +
          '<h3>东南亚六国与中国枢纽算力项目装机台账</h3>' +
          '<p>汇总 GitHub / HuggingFace 开源项目级数据库 ArusGrid（截至 ' + esc(buildout.asOf) + '）跟踪的在运、在建及规划 IT 负荷（MW）：马来西亚柔佛州已成为东南亚最大跨境智算负荷增长极。</p>' +
          '<div class="pl-overview-scroll">' +
            '<table class="pl-overview-table">' +
              '<thead><tr><th>市场 / 枢纽</th><th>项目数</th><th>已投运 IT</th><th>在建 IT</th><th>规划合计</th></tr></thead>' +
              '<tbody>' +
                buildout.markets.map(m =>
                  '<tr>' +
                    '<td><strong>' + esc(m.market) + '</strong></td>' +
                    '<td>' + fmtInt(m.projectCount) + '</td>' +
                    '<td>' + fmtInt(m.operationalMW) + ' MW</td>' +
                    '<td>' + fmtInt(m.constructionMW) + ' MW</td>' +
                    '<td><b>' + fmtInt(m.totalTrackedMW) + ' MW</b></td>' +
                  '</tr>'
                ).join('') +
              '</tbody>' +
            '</table>' +
          '</div>' +
          '<p class="pl-origin">' + link(buildout.sourceUrl, 'ArusGrid 开源数据集') + ' · <a download href="' + base + 'datacenter-profiles.csv">下载全部 9 组算力负荷曲线合集 CSV ↓</a></p>' +
        '</section>' +
      '</div>' +
      '<section class="pl-overview">' +
        '<div class="pl-overview-head"><div><h3>全球 14 套开源数据中心负荷、GPU 集群轨迹与PUE数据集索引（含 GitHub / Zenodo / OEDI）</h3><p>点击右侧直链可访问各数据集原始代码仓库或下载原始电表与集群轨迹文件。</p></div></div>' +
        '<div class="pl-overview-scroll">' +
          '<table class="pl-overview-table">' +
            '<thead><tr><th>数据集与发布方</th><th>区域</th><th>数据类型</th><th>时间粒度</th><th>开源入口</th></tr></thead>' +
            '<tbody>' +
              openList.map(d =>
                '<tr>' +
                  '<td><strong>' + esc(d.name) + '</strong></td>' +
                  '<td>' + esc(d.region) + '</td>' +
                  '<td>' + esc(d.kind) + '</td>' +
                  '<td>' + esc(d.granularity) + '</td>' +
                  '<td>' + link(d.url, '打开数据源') + '</td>' +
                '</tr>'
              ).join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>';

    const sourcesBox = root.querySelector('.pl-sources');
    const seasonSelect = root.querySelector('[data-dc="season"]');
    const modeSelect = root.querySelector('[data-dc="mode"]');
    const peerSelect = root.querySelector('[data-dc="peer"]');
    const results = root.querySelector('.pl-results');

    function drawDC() {
      root.querySelectorAll('[data-dcregion]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.dcregion === region)));
      const visible = region === '全部' ? profiles : profiles.filter(p => p.region === region);
      sourcesBox.innerHTML = visible
        .map(p => {
          const u = p.unit || 'MW';
          const s = p.seasons.summer;
          return (
            '<button type="button" data-dcid="' + esc(p.id) + '" aria-pressed="' + (p.id === profile.id) + '">' +
              '<small class="pl-card-tag"><i>' + esc(p.region) + '</i><b>' + esc(p.badge) + '</b></small>' +
              '<strong>' + esc(p.name) + '</strong>' +
              '<span>峰值 ' + fmt(s.peakMW) + ' ' + u + ' · 均 PUE ' + s.avgPue.toFixed(2) + ' · 负荷率 ' + s.loadFactorPct + '%</span>' +
            '</button>'
          );
        })
        .join('');

      seasonSelect.innerHTML =
        '<option value="summer">' + esc(profile.seasons.summer.label) + '</option>' +
        '<option value="winter">' + esc(profile.seasons.winter.label) + '</option>';
      seasonSelect.value = season;
      modeSelect.value = viewMode;
      if (peerId === profile.id) peerId = '';
      peerSelect.value = peerId;
      Array.from(peerSelect.options).forEach(opt => {
        if (opt.value) opt.disabled = opt.value === profile.id;
      });

      const u = profile.unit || 'MW';
      const curS = profile.seasons[season] || profile.seasons.summer;
      const otherKey = season === 'summer' ? 'winter' : 'summer';
      const altS = profile.seasons[otherKey];
      const peerProf = peerId ? profiles.find(p => p.id === peerId) : null;
      const peerS = peerProf ? (peerProf.seasons[season] || peerProf.seasons.summer) : null;

      let effectiveMode = viewMode;
      let scaleHint = '';
      if (peerProf && effectiveMode === 'split' && (peerProf.unit || 'MW') !== u) {
        effectiveMode = 'index';
        scaleHint = '<p class="pl-notice">所选两座中心量纲不同（MW 与 kW），已自动按周峰值归一化（%）对齐曲线形态。</p>';
      }

      const pts = curS.points || [];
      const altPts = seasonCompare && altS ? altS.points : [];
      const peerPts = peerS ? peerS.points : [];

      const coolShare = curS.avgPue > 1 ? (((curS.avgPue - 1) / curS.avgPue) * 100).toFixed(1) + '%' : '—';
      const seasonDeltaPct = profile.seasons.winter.peakMW
        ? (((profile.seasons.summer.peakMW / profile.seasons.winter.peakMW) - 1) * 100)
        : 0;
      const kpi = (label, val, note) => '<div><span>' + label + '</span><strong>' + val + '</strong><small>' + note + '</small></div>';

      results.innerHTML =
        '<div class="pl-sheet">' +
          '<div class="pl-charthead">' +
            '<div><span>' + esc(profile.region + ' · ' + profile.location + ' · ' + profile.badge) + '</span><h2>' + esc(profile.name) + ' · ' + esc(curS.label) + '</h2></div>' +
            '<b>' + (effectiveMode === 'pue' ? '指标：瞬时 PUE' : effectiveMode === 'index' ? '周峰值 = 100%' : '单位：' + u) + '</b>' +
          '</div>' +
          '<div class="pl-chart">' + svgDataCenterWeekChart(pts, altPts, peerPts, effectiveMode) + '</div>' +
          '<div class="pl-key">' +
            '<span>' + esc(effectiveMode === 'pue' ? '逐时 PUE' : '机房总电负荷（IT + 制冷与配电损耗）') + '</span>' +
            (effectiveMode === 'split' ? '<span class="pl-it-key">IT 设备负荷（服务器/GPU）</span><span class="pl-cool-key">橙色填充带：制冷冷机与配电损耗</span>' : '') +
            (altPts.length ? '<span class="pl-yoy-key">' + esc(altS.label) + '</span>' : '') +
            (peerProf && peerPts.length ? '<span class="pl-peer-key">' + esc(peerProf.name) + '</span>' : '') +
            '<small>连续 168 个采样点 · 每 ' + profile.stepMinutes + ' 分钟</small>' +
          '</div>' +
          scaleHint +
          '<div class="pl-kpis">' +
            kpi('周最高总负荷', fmt(curS.peakMW) + ' <em>' + u + '</em>', '平均总负荷 ' + fmt(curS.avgMW) + ' ' + u) +
            kpi('周最低总负荷', fmt(curS.minMW) + ' <em>' + u + '</em>', '周负荷率 ' + curS.loadFactorPct + '%') +
            kpi('平均 PUE', curS.avgPue.toFixed(3), '平均 IT 负荷 ' + fmt(curS.avgItMW) + ' ' + u + ' · 非 IT 占 ' + coolShare) +
            kpi(profile.id === 'eu_aau_denmark_metered' ? '改造节能对比' : '夏冬峰值差',
                (seasonDeltaPct >= 0 ? '+' : '') + seasonDeltaPct.toFixed(1) + '%',
                esc(profile.seasons.summer.label.slice(0, 4) + ' ' + fmt(profile.seasons.summer.peakMW) + ' vs ' + profile.seasons.winter.label.slice(0, 4) + ' ' + fmt(profile.seasons.winter.peakMW) + ' ' + u)) +
          '</div>' +
        '</div>' +
        '<div class="pl-bottom">' +
          '<section>' +
            '<h3>数据来源与折算口径</h3>' +
            '<p>' + esc(profile.basis) + '</p>' +
            '<dl>' +
              '<dt>数据性质</dt><dd><span class="pg-badge ' + (profile.badge.includes('电表实测') ? 'is-real' : 'is-demo') + '">' + esc(profile.badge) + '</span></dd>' +
              '<dt>原始出处</dt><dd>' + esc(profile.operator) + '</dd>' +
              '<dt>所在节点</dt><dd>' + esc(profile.location) + '</dd>' +
            '</dl>' +
            '<p class="pl-origin">' +
              link(profile.sourceUrl, '主数据集 / GitHub 仓库') +
              (profile.secondaryUrl ? ' · ' + link(profile.secondaryUrl, '配套气象 / 论文参考') : '') +
            '</p>' +
          '</section>' +
          '<section>' +
            '<h3>时序导出与逐点核对</h3>' +
            '<p>单套 CSV 同时导出该算力中心在夏季与冬季（或改造前后）两套工况下的 IT 负荷、制冷及配电损耗、机房总负荷、瞬时 PUE 与环境温度。</p>' +
            '<div class="pl-download">' +
              '<button type="button" data-dc-csv>下载当前算力中心 CSV ↓</button>' +
              '<a download href="' + base + 'datacenter-profiles.csv">下载全球 9 组算力合集 CSV ↓</a>' +
            '</div>' +
            '<details class="pl-table">' +
              '<summary>查看当前工况全部 ' + pts.length + ' 个时点明细</summary>' +
              '<div><table><thead><tr><th>时刻</th><th>IT（' + u + '）</th><th>制冷+损耗</th><th>总负荷</th><th>PUE</th><th>温度</th></tr></thead><tbody>' +
                pts.map(pt =>
                  '<tr><td>' + esc(pt.t) + '</td><td>' + fmt(pt.itMW) + '</td><td>' + fmt(pt.coolMW) + '</td><td><b>' + fmt(pt.totalMW) + '</b></td><td>' + pt.pue.toFixed(2) + '</td><td>' + pt.tempC + '℃</td></tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</details>' +
          '</section>' +
        '</div>';

      results.querySelector('[data-dc-csv]').onclick = () => {
        const rowsOut = [['profile_id', 'name', 'season', 'timestamp_local', 'IT_' + u, 'cooling_loss_' + u, 'total_' + u, 'PUE', 'temp_C', 'source_url']];
        for (const [sk, sv] of Object.entries(profile.seasons)) {
          for (const pt of sv.points) {
            rowsOut.push([profile.id, profile.name, sk, pt.t, pt.itMW, pt.coolMW, pt.totalMW, pt.pue, pt.tempC, profile.sourceUrl]);
          }
        }
        const blob = new Blob(['\ufeff' + rowsOut.map(r => r.join(',')).join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'});
        const url = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = url;
        a.download = 'datacenter-' + profile.id + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
      };
    }

    root.querySelector('.pl-regions').onclick = e => {
      const b = e.target.closest('button[data-dcregion]');
      if (!b) return;
      region = b.dataset.dcregion;
      if (region !== '全部' && profile.region !== region) {
        const first = profiles.find(p => p.region === region);
        if (first) {
          profile = first;
          history.replaceState(null, '', '#load/dc-' + profile.id);
        }
      }
      drawDC();
    };

    sourcesBox.onclick = e => {
      const b = e.target.closest('button[data-dcid]');
      if (!b) return;
      const picked = profiles.find(p => p.id === b.dataset.dcid);
      if (!picked) return;
      profile = picked;
      history.replaceState(null, '', '#load/dc-' + profile.id);
      drawDC();
    };

    root.querySelector('.pl-controls').onchange = e => {
      const k = e.target.dataset.dc;
      if (!k) return;
      if (k === 'season') season = e.target.value;
      else if (k === 'mode') viewMode = e.target.value;
      else if (k === 'peer') peerId = e.target.value;
      else if (k === 'seasonCompare') seasonCompare = e.target.checked;
      drawDC();
    };

    drawDC();
  }

  async function render(host, focus) {
    if(focus==='compare') {
      return window.LoadStudy.render(host);
    }
    const isDC = typeof focus === 'string' && (focus === 'dc' || focus.startsWith('dc-'));
    const isHvac = typeof focus === 'string' && (focus === 'hvac' || focus.startsWith('hvac-'));
    host.innerHTML = '<section class="pl-view"><div class="pl-main" aria-live="polite">正在读取负荷曲线数据目录…</div></section>';
    const root = host.querySelector('.pl-main');
    root.removeAttribute('aria-live');

    if (isDC) {
      await renderDataCenters(host, root, focus);
      return;
    }
    if (isHvac) {
      await renderHvac(host, root, focus);
      return;
    }

    let manifest;
    try {
      manifest = await read('manifest.json');
    } catch {
      root.innerHTML = modeSwitchHTML('grid') + '数据目录暂时无法读取。<button class="pl-retry">重试</button>';
      root.querySelector('button').onclick = () => render(host, focus);
      return;
    }
    if (!host.isConnected) return;

    const list = manifest.series || [];
    const totalObs = list.reduce((sum, s) => sum + (s.count || 0), 0);
    let meta = list.find(v => v.id === focus) || list[0];
    let region = '全部';
    const y26Of = s => s.byYear?.['2026'] || s;
    const y25Of = s => s.byYear?.['2025'] || s;
    const minDayOf = s => s.startDate || '2025-01-01';
    const maxDayOf = s => s.latestDate || '2026-12-31';
    const defaultDayOf = s => y26Of(s).peakDate || s.latestFullDate || '2026-07-15';

    let day = defaultDayOf(meta);
    let kind = 'mw', clock = 'market', compare = false, yoyCompare = true, peerId = '', token = 0;

    const regionCounts = Object.fromEntries(
      REGIONS.map(r => [r, r === '全部' ? list.length : list.filter(s => s.region === r).length])
    );

    const peerOptions = () =>
      '<option value="">不叠加其他电网</option>' +
      ['北美', '欧洲', '亚太']
        .map(
          reg =>
            '<optgroup label="' + reg + '电网">' +
            list
              .filter(s => s.region === reg)
              .map(s => '<option value="' + esc(s.id) + '">' + esc(s.name) + '（' + s.step / 60 + ' 分钟）</option>')
              .join('') +
            '</optgroup>'
        )
        .join('');

    root.innerHTML =
      modeSwitchHTML('grid') +
      '<div class="pl-toolbar">' +
        '<div class="pl-regions" role="group" aria-label="按区域筛选电网">' +
          REGIONS.map(
            r =>
              '<button type="button" data-region="' + r + '" aria-pressed="' + (r === region) + '">' +
              (r === '全部' ? '全部电网' : r + '电网') +
              ' <small>' + regionCounts[r] + '</small></button>'
          ).join('') +
        '</div>' +
        '<div class="pl-summary">2025—2026 累计 <b>' + fmtInt(totalObs) + '</b> 条实测时点 · 2026 年数据更新至 11—12 月</div>' +
      '</div>' +
      '<div class="pl-sources" role="group" aria-label="选择电力系统"></div>' +
      '<div class="pl-controls">' +
        '<label>市场日期（2025—2026）<input type="date" data-load="day"></label>' +
        '<div class="pl-jumps" aria-label="典型日期快捷跳转">' +
          '<button type="button" data-jump="latest" title="跳至该电网 2026 年最新完整实测日">2026 最新日</button>' +
          '<button type="button" data-jump="peak26" title="跳至该电网 2026 年最高负荷所在日">2026 峰值日</button>' +
          '<button type="button" data-jump="peak25" title="跳至该电网 2025 年最高负荷所在日">2025 峰值日</button>' +
          '<button type="button" data-jump="min" title="跳至所选年份最低负荷所在日">年内最低谷日</button>' +
        '</div>' +
        '<label>纵轴口径<select data-load="kind"><option value="mw">负荷功率（MW）</option><option value="index">当日峰值占比（%）</option></select></label>' +
        '<label>跨电网同日对比<select data-load="peer">' + peerOptions() + '</select></label>' +
        '<label>时间坐标<select data-load="clock"><option value="market">市场当地时间</option><option value="utc">UTC</option></select></label>' +
        '<label class="pl-check"><input type="checkbox" data-load="yoy" checked>跨年同日同比</label>' +
        '<label class="pl-check"><input type="checkbox" data-load="compare">叠加上周同日</label>' +
      '</div>' +
      '<div class="pl-results" aria-live="polite"></div>' +
      '<section class="pl-overview">' +
        '<div class="pl-overview-head">' +
          '<div><h3>' + list.length + ' 个国际电力系统（含北弗吉尼亚算力走廊）2025—2026 年实测负荷对照</h3><p>点击系统名称跳至 2026 最新实测日，点击 2026 或 2025 峰值可直达对应年度极值日曲线。</p></div>' +
        '</div>' +
        '<div class="pl-overview-scroll">' +
          '<table class="pl-overview-table">' +
            '<thead><tr><th>电力系统</th><th>区域</th><th>间隔</th><th>2026 最高负荷（MW）</th><th>2026 峰值时刻</th><th>2025 最高负荷（MW）</th><th>峰值同比</th><th>最新实测截至</th><th>两年有效时点</th></tr></thead>' +
            '<tbody>' +
              list.map(s => {
                const y26 = y26Of(s), y25 = y25Of(s);
                const yoyPct = y25.peakMW ? ((y26.peakMW / y25.peakMW - 1) * 100) : null;
                const yoyText = Number.isFinite(yoyPct) ? (yoyPct >= 0 ? '+' : '') + yoyPct.toFixed(1) + '%' : '—';
                return (
                  '<tr data-pick="' + esc(s.id) + '">' +
                    '<td><button type="button" class="pl-rowlink" data-jump-day="' + esc(s.latestFullDate || y26.peakDate) + '">' + esc(s.name) + '</button><small>' + esc(s.id.toUpperCase()) + '</small></td>' +
                    '<td>' + esc(s.region || '') + '</td>' +
                    '<td>' + (s.step / 60) + ' 分钟</td>' +
                    '<td><button type="button" class="pl-datelink" data-jump-day="' + esc(y26.peakDate) + '"><strong>' + fmtInt(y26.peakMW) + '</strong></button></td>' +
                    '<td><button type="button" class="pl-datelink" data-jump-day="' + esc(y26.peakDate) + '">' + esc(y26.peakLocal || '—') + '</button></td>' +
                    '<td><button type="button" class="pl-datelink" data-jump-day="' + esc(y25.peakDate) + '">' + fmtInt(y25.peakMW) + '</button></td>' +
                    '<td class="' + (yoyPct > 0 ? 'pl-up' : yoyPct < 0 ? 'pl-down' : '') + '">' + yoyText + '</td>' +
                    '<td>' + esc((s.latestLocal || s.latestDate || '').slice(0, 10)) + '</td>' +
                    '<td>' + fmtInt(s.count) + '</td>' +
                  '</tr>'
                );
              }).join('') +
            '</tbody>' +
          '</table>' +
        '</div>' +
      '</section>';

    const sourcesBox = root.querySelector('.pl-sources');
    const dateInput = root.querySelector('[data-load="day"]');
    const kindSelect = root.querySelector('[data-load="kind"]');
    const peerSelect = root.querySelector('[data-load="peer"]');
    const results = root.querySelector('.pl-results');

    function clampDayForMeta() {
      const lo = minDayOf(meta), hi = maxDayOf(meta);
      if (day < lo) day = lo;
      if (day > hi) day = meta.latestFullDate || hi;
    }

    function renderSources() {
      const visible = region === '全部' ? list : list.filter(s => s.region === region);
      sourcesBox.innerHTML = visible
        .map(x => {
          const y26 = y26Of(x);
          const latestShort = (x.latestDate || '').slice(5);
          return (
            '<button type="button" data-market="' + esc(x.id) + '" aria-pressed="' + (x.id === meta.id) + '">' +
              '<small class="pl-card-tag"><i>' + esc(x.region || '') + '</i><b>' + (x.step / 60) + ' 分钟 · 至 ' + esc(latestShort) + '</b></small>' +
              '<strong>' + esc(x.name) + '</strong>' +
              '<span>2026 峰值 ' + fmtInt(y26.peakMW) + ' MW · ' + esc(x.id.toUpperCase()) + '</span>' +
            '</button>'
          );
        })
        .join('');
    }

    function drawControls() {
      clampDayForMeta();
      root.querySelectorAll('[data-region]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.region === region)));
      renderSources();
      dateInput.min = minDayOf(meta);
      dateInput.max = maxDayOf(meta);
      dateInput.value = day;
      kindSelect.value = kind;
      if (peerId === meta.id) peerId = '';
      peerSelect.value = peerId;
      Array.from(peerSelect.options).forEach(opt => {
        if (opt.value) opt.disabled = opt.value === meta.id;
      });
      root.querySelectorAll('.pl-overview-table tbody tr').forEach(tr => {
        tr.classList.toggle('is-active', tr.dataset.pick === meta.id);
      });
    }

    async function draw() {
      const current = ++token;
      drawControls();
      results.innerHTML = '<p class="pl-empty">正在读取所选日期实测曲线…</p>';
      let rows = [], other = [], yoyRows = [], peerRows = [], comparisonNote = '';
      const peerMeta = peerId ? list.find(s => s.id === peerId) : null;
      const yoyTarget = counterpartYearDay(day);

      try {
        const pMain = samples(meta, day);
        let pPrior = Promise.resolve([]);
        if (compare) {
          const targetPrior = offsetDay(day, -7);
          if (targetPrior < minDayOf(meta) || targetPrior > maxDayOf(meta)) {
            comparisonNote = '上周同日超出 2025—2026 样本范围。';
          } else {
            pPrior = samples(meta, targetPrior);
          }
        }
        let pYoy = Promise.resolve([]);
        if (yoyCompare && yoyTarget >= minDayOf(meta) && yoyTarget <= maxDayOf(meta)) {
          pYoy = samples(meta, yoyTarget);
        }
        const pPeer = peerMeta ? samples(peerMeta, day) : Promise.resolve([]);

        const [rMain, rPrior, rYoy, rPeer] = await Promise.all([pMain, pPrior, pYoy, pPeer]);
        rows = rMain;
        if (rPrior.length) {
          if (rPrior.length !== rows.length) {
            other = [];
            comparisonNote = '所选日与上周同日因夏令时切换时长不同，单独查看可保留重复或跳过的小时。';
          } else {
            other = rPrior;
          }
        }
        if (rYoy.some(x => Number.isFinite(x.v))) yoyRows = rYoy;
        if (rPeer.some(x => Number.isFinite(x.v))) peerRows = rPeer;
      } catch {
        if (current === token && host.isConnected) {
          results.innerHTML = '<p class="pl-empty">所选月份数据暂时无法读取。 <button type="button" class="pl-retry" data-retry>重试</button></p>';
          results.querySelector('[data-retry]').onclick = draw;
        }
        return;
      }

      if (current !== token || !host.isConnected) return;

      const zone = clock === 'utc' ? 'UTC' : meta.zone;
      const vals = rows.filter(x => Number.isFinite(x.v));
      const yoyVals = yoyRows.filter(x => Number.isFinite(x.v));
      const peak = vals.reduce((a, b) => (!a || b.v > a.v ? b : a), null);
      const low = vals.reduce((a, b) => (!a || b.v < a.v ? b : a), null);
      const yoyPeakPt = yoyVals.reduce((a, b) => (!a || b.v > a.v ? b : a), null);
      const stamp = t => timeIn(t, zone);
      const curYear = day.slice(0, 4);
      const yStats = meta.byYear?.[curYear] || meta;
      const y26 = y26Of(meta), y25 = y25Of(meta);
      const month = meta.months.find(m => m.id === day.slice(0, 7)) || meta.months.at(-1);
      const kpi = (label, val, note) => '<div><span>' + label + '</span><strong>' + val + '</strong><small>' + note + '</small></div>';

      const ratioNote = peak && low && peak.v > 0 ? '谷峰比 ' + ((low.v / peak.v) * 100).toFixed(1) + '%' : '按有效观测计算';
      let dayYoyNote = peak && yStats.peakMW ? '占 ' + curYear + ' 年峰值 ' + ((peak.v / yStats.peakMW) * 100).toFixed(1) + '%' : '';
      if (peak && yoyPeakPt && yoyPeakPt.v > 0) {
        const diffPct = ((peak.v / yoyPeakPt.v - 1) * 100);
        dayYoyNote = '较 ' + yoyTarget.slice(0, 4) + ' 同日峰值 ' + (diffPct >= 0 ? '+' : '') + diffPct.toFixed(1) + '%';
      }
      const annualPeakDelta = y25.peakMW && y26.peakMW
        ? '2026 峰值较 2025 ' + (y26.peakMW >= y25.peakMW ? '+' : '') + (((y26.peakMW / y25.peakMW) - 1) * 100).toFixed(1) + '%'
        : '';

      const peerScaleHint =
        peerMeta && peerRows.length && kind === 'mw' && Math.max(meta.peakMW, peerMeta.peakMW) / Math.max(1, Math.min(meta.peakMW, peerMeta.peakMW)) > 2.2
          ? '<p class="pl-notice">两电网体量差距较大，建议将纵轴切换为 <button type="button" class="pl-inline-btn" data-switch-index>当日峰值占比（%）</button> 对比日内峰谷曲线形态。</p>'
          : '';

      const coverage =
        '2025 全年 ' + fmtInt(y25.count) + ' 点；2026 年截至 ' + esc(meta.latestLocal || meta.latestDate) + ' 已收录 ' + fmtInt(y26.count) + ' 点';

      results.innerHTML =
        '<div class="pl-sheet">' +
          '<div class="pl-charthead">' +
            '<div><span>' + esc(meta.region + ' · ' + meta.territory + ' · 最新实测至 ' + (meta.latestLocal || meta.latestDate)) + '</span><h2>' + esc(meta.name) + ' · ' + day + ' 日内实测负荷</h2></div>' +
            '<b>' + (kind === 'mw' ? '单位：MW' : '当日峰值 = 100%') + '</b>' +
          '</div>' +
          '<div class="pl-chart">' +
            svgChart(rows, meta.step, other, meta.step, yoyRows, meta.step, peerRows, peerMeta ? peerMeta.step : meta.step, kind, zone) +
          '</div>' +
          '<div class="pl-key">' +
            '<span>' + esc(meta.name) + '（' + day + '）</span>' +
            (yoyRows.length ? '<span class="pl-yoy-key">' + yoyTarget + ' · 跨年同日</span>' : '') +
            (other.length ? '<span class="pl-last">' + offsetDay(day, -7) + ' · 上周同日</span>' : '') +
            (peerMeta && peerRows.length ? '<span class="pl-peer-key">' + esc(peerMeta.name) + '（同日当地时序）</span>' : '') +
            '<small>' +
              esc(
                clock === 'utc'
                  ? '横轴显示 UTC，日期仍按主选电网当地市场日截取'
                  : (meta.id === 'aemo' || meta.id === 'aemo_vic')
                    ? 'NEM 市场时间固定 AEST（UTC+10）'
                    : '市场当地时间 · ' + meta.zone
              ) +
            '</small>' +
          '</div>' +
          (comparisonNote ? '<p class="pl-notice">' + esc(comparisonNote) + '</p>' : '') +
          peerScaleHint +
          '<div class="pl-kpis">' +
            kpi('日内最高负荷', fmt(peak?.v) + ' <em>MW</em>', peak ? stamp(peak.t) + (dayYoyNote ? ' · ' + dayYoyNote : '') : '缺测') +
            kpi('日内最低负荷', fmt(low?.v) + ' <em>MW</em>', low ? stamp(low.t) : '缺测') +
            kpi('日内峰谷差', fmt(peak && low ? peak.v - low.v : null) + ' <em>MW</em>', ratioNote) +
            kpi(curYear + ' 年度最高负荷', fmt(yStats.peakMW) + ' <em>MW</em>', (yStats.peakLocal || '') + (annualPeakDelta ? ' · ' + annualPeakDelta : '')) +
          '</div>' +
        '</div>' +
        '<div class="pl-bottom">' +
          '<section>' +
            '<h3>数据口径与系统特征</h3>' +
            '<p>' + esc(meta.basis) + '</p>' +
            '<dl>' +
              '<dt>发布机构</dt><dd>' + esc(meta.operator) + '</dd>' +
              '<dt>源表字段</dt><dd><code>' + esc(meta.field) + '</code></dd>' +
              '<dt>时间标记</dt><dd>' + esc(meta.stamp) + '</dd>' +
              '<dt>样本范围</dt><dd>' + coverage + '</dd>' +
            '</dl>' +
            '<p class="pl-origin">' +
              link(meta.source, '运营商发布页') + ' · ' + link(month.raw, '当月原始文件') +
              (meta.licence ? ' · ' + link(meta.licence, '开放许可条款') : '') +
            '</p>' +
            '<small>' + esc(meta.credit) + '</small>' +
          '</section>' +
          '<section>' +
            '<h3>原始时序下载（2025—2026）</h3>' +
            '<p>导出文件包含 UTC 时间、带时区偏移的市场当地时间、实测负荷（MW）、源表字段名及系统标识；缺测时点留空。</p>' +
            '<div class="pl-download">' +
              '<button type="button" data-csv>下载当日 CSV（' + vals.length + ' 点）↓</button>' +
              '<a download href="' + base + esc(meta.download2026 || (meta.id + '-2026.zip')) + '">下载 2026 年 CSV（ZIP）↓</a>' +
              '<a download href="' + base + esc(meta.download2025 || (meta.id + '-2025.zip')) + '">下载 2025 全年 CSV（ZIP）↓</a>' +
            '</div>' +
            '<details class="pl-table">' +
              '<summary>展开当天 ' + vals.length + ' / ' + rows.length + ' 个有效采样时点（每 ' + (meta.step / 60) + ' 分钟）</summary>' +
              '<div><table><thead><tr><th>时间（' + (clock === 'utc' ? 'UTC' : '市场当地') + '）</th><th>负荷（MW）</th><th>占当日峰值</th></tr></thead><tbody>' +
                rows.map(x => '<tr><td>' + stamp(x.t) + '</td><td>' + fmt(x.v) + '</td><td>' + (peak && Number.isFinite(x.v) ? ((x.v / peak.v) * 100).toFixed(1) + '%' : '—') + '</td></tr>').join('') +
              '</tbody></table></div>' +
            '</details>' +
          '</section>' +
        '</div>';

      const switchBtn = results.querySelector('[data-switch-index]');
      if (switchBtn) {
        switchBtn.onclick = () => {
          kind = 'index';
          draw();
        };
      }

      results.querySelector('[data-csv]').onclick = () => {
        const records = [['UTC', 'local_time_with_offset', 'demand_MW', 'source_field', 'operator']];
        rows.forEach(x => {
          const [time, off = 'GMT'] = timeIn(x.t, meta.zone).split(' ');
          let minutes = 0;
          const m = /GMT([+-])(\d+)(?::(\d+))?/.exec(off);
          if (m) minutes = (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0));
          const sign = minutes < 0 ? '-' : '+', a = Math.abs(minutes);
          const iso =
            dayIn(x.t, meta.zone) + 'T' + time + ':00' + sign +
            String(Math.floor(a / 60)).padStart(2, '0') + ':' + String(a % 60).padStart(2, '0');
          records.push([new Date(x.t * 1000).toISOString(), iso, x.v ?? '', meta.field, meta.id]);
        });
        const blob = new Blob(['\ufeff' + records.map(r => r.join(',')).join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'});
        const u = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = u;
        a.download = meta.id + '-' + day + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 3000);
      };
    }

    root.querySelector('.pl-regions').onclick = e => {
      const b = e.target.closest('button[data-region]');
      if (!b) return;
      region = b.dataset.region;
      if (region !== '全部' && meta.region !== region) {
        const firstInRegion = list.find(s => s.region === region);
        if (firstInRegion) {
          meta = firstInRegion;
          day = defaultDayOf(meta);
          history.replaceState(null, '', '#load/' + meta.id);
        }
      }
      draw();
    };

    sourcesBox.onclick = e => {
      const b = e.target.closest('button[data-market]');
      if (!b) return;
      const picked = list.find(s => s.id === b.dataset.market);
      if (!picked) return;
      meta = picked;
      clampDayForMeta();
      history.replaceState(null, '', '#load/' + meta.id);
      draw();
    };

    root.querySelector('.pl-jumps').onclick = e => {
      const b = e.target.closest('button[data-jump]');
      if (!b) return;
      const mode = b.dataset.jump;
      const curY = day.slice(0, 4);
      if (mode === 'latest') day = meta.latestFullDate || meta.latestDate || day;
      else if (mode === 'peak26') day = y26Of(meta).peakDate || day;
      else if (mode === 'peak25') day = y25Of(meta).peakDate || day;
      else if (mode === 'min') day = (meta.byYear?.[curY]?.minDate) || meta.minDate || day;
      draw();
    };

    root.querySelector('.pl-controls').onchange = e => {
      const k = e.target.dataset.load;
      if (!k) return;
      if (k === 'day') {
        if (!dateInput.value || !dateInput.validity.valid) {
          dateInput.value = day;
          return;
        }
        day = dateInput.value;
      } else if (k === 'clock') clock = e.target.value;
      else if (k === 'kind') kind = e.target.value;
      else if (k === 'peer') peerId = e.target.value;
      else if (k === 'yoy') yoyCompare = e.target.checked;
      else if (k === 'compare') compare = e.target.checked;
      draw();
    };

    root.querySelector('.pl-overview-table tbody').onclick = e => {
      const tr = e.target.closest('tr[data-pick]');
      if (!tr) return;
      const picked = list.find(s => s.id === tr.dataset.pick);
      if (!picked) return;
      const jumpBtn = e.target.closest('[data-jump-day]');
      meta = picked;
      if (region !== '全部' && meta.region !== region) region = '全部';
      day = (jumpBtn && jumpBtn.dataset.jumpDay) || defaultDayOf(meta);
      history.replaceState(null, '', '#load/' + meta.id);
      draw();
      root.querySelector('.pl-sheet')?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
    };

    draw();
  }

  window.PublicLoad = {render};
})();
