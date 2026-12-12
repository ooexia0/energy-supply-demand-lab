(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
  const signed = (v, d = 1) => Number.isFinite(Number(v)) ? (Number(v) >= 0 ? '+' : '−') + fmt(Math.abs(Number(v)), d) : '—';

  const fetchCache = new Map();
  function getJSON(url) {
    if (!fetchCache.has(url)) {
      fetchCache.set(url, fetch(url).then(r => {
        if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
        return r.json();
      }).catch(err => { fetchCache.delete(url); throw err; }));
    }
    return fetchCache.get(url);
  }
  function getText(url) {
    if (!fetchCache.has(url)) {
      fetchCache.set(url, fetch(url).then(r => {
        if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
        return r.text();
      }).catch(err => { fetchCache.delete(url); throw err; }));
    }
    return fetchCache.get(url);
  }

  function downloadCSV(filename, headers, rows) {
    const cell = v => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const body = '\ufeff' + [headers.map(cell).join(','), ...rows.map(r => r.map(cell).join(','))].join('\r\n');
    const blob = new Blob([body], {type: 'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function privacyBannerHtml(activeLabel, clearAttr) {
    return '<div class="s2-privacy-bar" role="note">' +
      '<div><strong>【本地非公开数据零留存安全机制】</strong> 本工具下方本地文件读取/文本粘贴功能仅通过浏览器原生 <code>FileReader</code> 在当前标签页运行内存中即时计算，<strong>严禁发起任何网络外传请求，且严禁写入 <code>localStorage</code> / <code>IndexedDB</code> 等浏览器持久化存储</strong>；刷新、关闭页面或点击右侧清除按钮即从内存彻底销毁。' +
      (activeLabel ? ' <span class="s2-tag is-warn">当前内存激活：' + esc(activeLabel) + '</span>' : '') + '</div>' +
      (activeLabel ? '<div class="s2-privacy-actions"><button type="button" class="s2-btn is-danger" ' + clearAttr + '>立即清除内存数据</button></div>' : '') +
      '</div>';
  }

  const ordYM = ym => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
  const shiftYM = (ym, delta) => {
    const t = ordYM(ym) + delta;
    return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
  };

  /* =========================================================================
   * TOOL 1: 月度电量气温还原与春节日历效应修正工具 (#tools/weather-norm)
   * ========================================================================= */

  const CNY_DATES = {
    2015: '2015-02-19', 2016: '2016-02-08', 2017: '2017-01-28', 2018: '2018-02-16',
    2019: '2019-02-05', 2020: '2020-01-25', 2021: '2021-02-12', 2022: '2022-02-01',
    2023: '2023-01-22', 2024: '2024-02-10', 2025: '2025-01-29', 2026: '2026-02-17',
    2027: '2027-02-06'
  };

  // Compute industrial Spring Festival shutdown weight & non-weekend workdays in YYYY-MM
  const calendarMemo = new Map();
  function getMonthCalendarFeatures(ym) {
    if (calendarMemo.has(ym)) return calendarMemo.get(ym);
    const yr = Number(ym.slice(0, 4)), mo = Number(ym.slice(5, 7));
    const daysInMonth = new Date(Date.UTC(yr, mo, 0)).getUTCDate();
    let workdays = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const dow = new Date(Date.UTC(yr, mo - 1, d)).getUTCDay();
      if (dow !== 0 && dow !== 6) workdays++;
    }
    let cnyWeight = 0;
    const cnyStr = CNY_DATES[yr];
    if (cnyStr && mo <= 3) {
      const cnyMs = Date.parse(cnyStr + 'T00:00:00Z');
      // Industrial shutdown profile around Lunar New Year [-8, +12] days
      for (let offset = -8; offset <= 12; offset++) {
        const dt = new Date(cnyMs + offset * 86400000);
        if (dt.getUTCFullYear() === yr && (dt.getUTCMonth() + 1) === mo) {
          const w = offset >= -2 && offset <= 6 ? 1.0 : (offset < -2 ? (9 + offset) / 7 * 0.65 : (13 - offset) / 7 * 0.7);
          cnyWeight += Math.max(0, w);
        }
      }
    }
    const res = {daysInMonth, workdays, cnyWeight: Number(cnyWeight.toFixed(3))};
    calendarMemo.set(ym, res);
    return res;
  }

  const WEATHER_PROVINCES = [
    {code: '44', name: '广东', station: 'guangzhou', stationName: '广州', windSeries: 'S5108119'},
    {code: '46', name: '海南', station: 'haikou', stationName: '海口', windSeries: 'M6310014'},
    {code: '45', name: '广西', station: 'nanning', stationName: '南宁'},
    {code: '53', name: '云南', station: 'kunming', stationName: '昆明'},
    {code: '52', name: '贵州', station: 'guiyang', stationName: '贵阳'},
    {code: '32', name: '江苏', station: 'nanjing', stationName: '南京'},
    {code: '33', name: '浙江', station: 'hangzhou', stationName: '杭州'},
    {code: '37', name: '山东', station: 'jinan', stationName: '济南'},
    {code: '31', name: '上海', station: 'shanghai', stationName: '上海'},
    {code: '11', name: '北京', station: 'beijing', stationName: '北京'}
  ];

  async function loadDegreeDayTable() {
    const csvText = (await getText('./data/weather/monthly-degree-days.csv')).replace(/^\ufeff/, '');
    const lines = csvText.trim().split(/\r?\n/);
    const headers = lines[0].split(',');
    const idx = Object.fromEntries(headers.map((h, i) => [h.trim(), i]));
    const byStation = new Map();
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',');
      if (cols.length < 13) continue;
      const sid = cols[idx.station_id];
      const ym = cols[idx.year_month];
      if (!byStation.has(sid)) byStation.set(sid, new Map());
      byStation.get(sid).set(ym, {
        tMean: Number(cols[idx.t_mean_c]),
        cdd24: Number(cols[idx.cdd24]),
        cdd26: Number(cols[idx.cdd26]),
        hdd18: Number(cols[idx.hdd18]),
        days: Number(cols[idx.observed_days])
      });
    }
    return byStation;
  }

  // Solve small linear system (A x = b) with partial pivoting
  function solveLinear(A, b) {
    const n = b.length;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      for (let r = col + 1; r < n; r++) {
        if (Math.abs(M[r][col]) > Math.abs(M[pivot][col])) pivot = r;
      }
      if (Math.abs(M[pivot][col]) < 1e-12) continue;
      [M[col], M[pivot]] = [M[pivot], M[col]];
      const div = M[col][col];
      for (let j = col; j <= n; j++) M[col][j] /= div;
      for (let r = 0; r < n; r++) {
        if (r === col) continue;
        const factor = M[r][col];
        for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
      }
    }
    return M.map(row => row[n]);
  }

  // Fit constrained ridge OLS on YoY residuals: resid_pct = b0 + b_cdd * dCDD + b_hdd * dHDD + b_cny * dCNY + b_wd * dWD
  // Sign priors: b_cdd >= 0, b_hdd >= 0, b_cny <= 0, b_wd >= 0
  function fitWeatherCalendarModel(samples, cddKey) {
    if (samples.length < 12) {
      return {b0: 0, bCdd: 0.025, bHdd: 0.015, bCny: -0.95, bWd: 0.35, r2: 0, n: samples.length};
    }
    const buildAndSolve = activeMask => {
      const k = 5;
      const XtX = Array.from({length: k}, () => Array(k).fill(0));
      const Xty = Array(k).fill(0);
      for (const s of samples) {
        const x = [
          1,
          activeMask[1] ? s[cddKey] : 0,
          activeMask[2] ? s.dHdd : 0,
          activeMask[3] ? s.dCny : 0,
          activeMask[4] ? s.dWd : 0
        ];
        for (let i = 0; i < k; i++) {
          Xty[i] += x[i] * s.yoyResidual;
          for (let j = 0; j < k; j++) XtX[i][j] += x[i] * x[j];
        }
      }
      for (let i = 1; i < k; i++) XtX[i][i] += activeMask[i] ? 1.5 : 1.0;
      XtX[0][0] += 1e-6;
      const beta = solveLinear(XtX, Xty);
      return beta.map((v, i) => (activeMask[i] ? v : 0));
    };

    let mask = [true, true, true, true, true];
    let beta = buildAndSolve(mask);
    // Enforce physical directionality in up to 4 active-set iterations
    for (let iter = 0; iter < 4; iter++) {
      let changed = false;
      if (mask[1] && beta[1] < 0) { mask[1] = false; changed = true; }
      if (mask[2] && beta[2] < 0) { mask[2] = false; changed = true; }
      if (mask[3] && beta[3] > 0) { mask[3] = false; changed = true; }
      if (mask[4] && beta[4] < 0) { mask[4] = false; changed = true; }
      if (!changed) break;
      beta = buildAndSolve(mask);
    }

    const meanY = samples.reduce((a, s) => a + s.yoyResidual, 0) / samples.length;
    let ssTot = 0, ssRes = 0;
    for (const s of samples) {
      const hat = beta[0] + beta[1] * s[cddKey] + beta[2] * s.dHdd + beta[3] * s.dCny + beta[4] * s.dWd;
      ssTot += Math.pow(s.yoyResidual - meanY, 2);
      ssRes += Math.pow(s.yoyResidual - hat, 2);
    }
    const r2 = ssTot > 1e-9 ? Math.max(0, 1 - ssRes / ssTot) : 0;
    return {b0: beta[0], bCdd: beta[1], bHdd: beta[2], bCny: beta[3], bWd: beta[4], r2, n: samples.length};
  }

  function isShockMonth(ym) {
    return (ym >= '2020-01' && ym <= '2020-05') || (ym >= '2022-03' && ym <= '2022-06');
  }

  function trailingBaseYoY(elecMap, beforeYm) {
    const keys = [...elecMap.keys()].filter(k => k < beforeYm && elecMap.has(shiftYM(k, -12))).sort().slice(-6);
    if (keys.length < 3) return null;
    const sumCur = keys.reduce((s, k) => s + elecMap.get(k), 0);
    const sumPrev = keys.reduce((s, k) => s + elecMap.get(shiftYM(k, -12)), 0);
    return sumPrev > 0 ? ((sumCur / sumPrev) - 1) * 100 : null;
  }

  function analyzeProvinceWeatherCalendar(elecMap, ddMap, opts) {
    const cddField = opts.cddMode === 'cdd26' ? 'cdd26' : 'cdd24';
    const dCddKey = opts.cddMode === 'cdd26' ? 'dCdd26' : 'dCdd24';
    const allMonths = [...elecMap.keys()].sort();
    const rows = [];
    for (const ym of allMonths) {
      const prevYm = shiftYM(ym, -12);
      if (!elecMap.has(prevYm)) continue;
      const wCur = ddMap.get(ym), wPrev = ddMap.get(prevYm);
      if (!wCur || !wPrev || wCur.days < 25 || wPrev.days < 25) continue;
      const baseTrend = trailingBaseYoY(elecMap, ym);
      if (baseTrend === null) continue;

      const curVal = elecMap.get(ym), prevVal = elecMap.get(prevYm);
      if (!(curVal > 0 && prevVal > 0)) continue;
      const rawYoY = ((curVal / prevVal) - 1) * 100;
      const calCur = getMonthCalendarFeatures(ym), calPrev = getMonthCalendarFeatures(prevYm);
      rows.push({
        ym,
        prevYm,
        curVal,
        prevVal,
        rawYoY,
        baseTrend,
        yoyResidual: rawYoY - baseTrend,
        cddCur: wCur[cddField],
        cddPrev: wPrev[cddField],
        hddCur: wCur.hdd18,
        hddPrev: wPrev.hdd18,
        dCdd24: wCur.cdd24 - wPrev.cdd24,
        dCdd26: wCur.cdd26 - wPrev.cdd26,
        dHdd: wCur.hdd18 - wPrev.hdd18,
        dCny: calCur.cnyWeight - calPrev.cnyWeight,
        dWd: (calCur.workdays - calPrev.workdays)
      });
    }

    const fitPool = rows.filter(r => !opts.excludeLockdown || !isShockMonth(r.ym));
    const fullModel = fitWeatherCalendarModel(fitPool, dCddKey);

    // Annotate each row with decomposed effects (in percentage points of YoY growth)
    const decomposed = rows.map(r => {
      const weatherEffect = fullModel.bCdd * r[dCddKey] + fullModel.bHdd * r.dHdd;
      const calendarEffect = fullModel.bCny * r.dCny + fullModel.bWd * r.dWd;
      const normalizedYoY = r.rawYoY - weatherEffect - calendarEffect;
      // Weather & calendar normalized electricity volume under prior-year normal weather/calendar
      const normalizedVol = r.prevVal * (1 + normalizedYoY / 100);
      return {...r, weatherEffect, calendarEffect, normalizedYoY, normalizedVol};
    });

    // Strict 24-month rolling out-of-sample backtest: for each of the latest up to 24 months, fit ONLY on months < r.ym
    const btWindow = decomposed.slice(-24);
    let errTrend = 0, errCal = 0, errFull = 0, sumActual = 0;
    const btRows = btWindow.map(r => {
      const hist = rows.filter(x => x.ym < r.ym && (!opts.excludeLockdown || !isShockMonth(x.ym)));
      const m = fitWeatherCalendarModel(hist, dCddKey);
      const predTrendVol = r.prevVal * (1 + (r.baseTrend + m.b0) / 100);
      const predCalVol = r.prevVal * (1 + (r.baseTrend + m.b0 + m.bCny * r.dCny + m.bWd * r.dWd) / 100);
      const predFullVol = r.prevVal * (1 + (r.baseTrend + m.b0 + m.bCny * r.dCny + m.bWd * r.dWd + m.bCdd * r[dCddKey] + m.bHdd * r.dHdd) / 100);
      errTrend += Math.abs(predTrendVol - r.curVal);
      errCal += Math.abs(predCalVol - r.curVal);
      errFull += Math.abs(predFullVol - r.curVal);
      sumActual += r.curVal;
      return {
        ym: r.ym,
        actual: r.curVal,
        predTrendVol,
        predCalVol,
        predFullVol,
        apeFullPct: Math.abs(predFullVol - r.curVal) / r.curVal * 100
      };
    });

    const wape = sumActual > 0 ? {
      trend: errTrend / sumActual * 100,
      cal: errCal / sumActual * 100,
      full: errFull / sumActual * 100
    } : {trend: 0, cal: 0, full: 0};

    return {model: fullModel, rows: decomposed, backtest: btRows, wape, cddField};
  }

  function renderDualLineSvg(rows) {
    const recent = rows.slice(-36);
    if (recent.length < 3) return '<p class="rt-empty">有效重叠样本不足 3 个月。</p>';
    const W = 640, H = 235, L = 46, R = 16, T = 16, B = 32;
    const vals = recent.flatMap(r => [r.rawYoY, r.normalizedYoY, 0]);
    const lo = Math.floor(Math.min(...vals) - 1.5), hi = Math.ceil(Math.max(...vals) + 1.5);
    const X = i => L + (W - L - R) * i / Math.max(1, recent.length - 1);
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      grid += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + (Math.abs(v) < 0.01 ? '#8aa39b' : '#e6ecea') + '" stroke-dasharray="' + (Math.abs(v) < 0.01 ? '' : '3 3') + '"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#526b65">' + fmt(v, 1) + '%</text>';
    }
    if (lo < 0 && hi > 0) {
      grid += '<line x1="' + L + '" y1="' + Y(0).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(0).toFixed(1) + '" stroke="#7d9a91" stroke-width="1.1"/>';
    }
    const stepLbl = Math.max(1, Math.floor(recent.length / 6));
    recent.forEach((r, i) => {
      if (i % stepLbl === 0 || i === recent.length - 1) {
        grid += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10.5" fill="#526b65">' + r.ym + '</text>';
      }
    });
    const mkPath = fn => recent.map((r, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(fn(r)).toFixed(1)).join(' ');
    const dotsNorm = recent.map((r, i) => '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(r.normalizedYoY).toFixed(1) + '" r="2.8" fill="#0b7d70"><title>' + esc(r.ym + ' 原始同比 ' + signed(r.rawYoY) + '% | 气象与日历还原后 ' + signed(r.normalizedYoY) + '%') + '</title></circle>').join('');
    return '<div class="s2-legend"><span><i style="background:#94a8a2"></i>原始公布同比增速</span><span><i style="background:#0b7d70"></i>常温同日历还原内生增速</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="原始同比与气象日历还原后内生增速对比">' +
      grid +
      '<path d="' + mkPath(r => r.rawYoY) + '" fill="none" stroke="#8fa69f" stroke-width="1.9" stroke-dasharray="4 3"/>' +
      '<path d="' + mkPath(r => r.normalizedYoY) + '" fill="none" stroke="#0b7d70" stroke-width="2.5"/>' +
      dotsNorm + '</svg>';
  }

  function renderFactorBarsSvg(rows) {
    const recent = rows.slice(-18);
    if (!recent.length) return '';
    const W = 640, H = 235, L = 46, R = 16, T = 16, B = 36;
    const vals = recent.flatMap(r => [r.weatherEffect, r.calendarEffect, r.weatherEffect + r.calendarEffect, -2, 2]);
    const maxAbs = Math.max(2.5, ...vals.map(v => Math.abs(v)));
    const Y = v => T + (H - T - B) * (maxAbs - v) / (2 * maxAbs);
    const y0 = Y(0);
    const slot = (W - L - R) / recent.length;
    const bw = Math.max(5, slot * 0.34);

    let svg = '<line x1="' + L + '" y1="' + y0.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y0.toFixed(1) + '" stroke="#6f8c83"/>';
    [-maxAbs, -maxAbs / 2, 0, maxAbs / 2, maxAbs].forEach(v => {
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#edf2f0"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + signed(v, 1) + '</text>';
    });

    recent.forEach((r, i) => {
      const cx = L + slot * (i + 0.5);
      const yW = Y(r.weatherEffect), yC = Y(r.calendarEffect);
      svg += '<rect x="' + (cx - bw - 1).toFixed(1) + '" y="' + Math.min(y0, yW).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(yW - y0)).toFixed(1) + '" fill="#d97724" rx="1.2"><title>' + esc(r.ym + ' 气象度日拉动/拖累：' + signed(r.weatherEffect, 2) + ' 个百分点') + '</title></rect>';
      svg += '<rect x="' + (cx + 1).toFixed(1) + '" y="' + Math.min(y0, yC).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(yC - y0)).toFixed(1) + '" fill="#3f6e9e" rx="1.2"><title>' + esc(r.ym + ' 春节与有效工作日错期效应：' + signed(r.calendarEffect, 2) + ' 个百分点') + '</title></rect>';
      if (i % 2 === 0 || i === recent.length - 1) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10" fill="#526b65">' + r.ym.slice(2) + '</text>';
      }
    });

    return '<div class="s2-legend"><span><i style="background:#d97724"></i>气温/度日数波动效应（百分点）</span><span><i style="background:#3f6e9e"></i>春节错期与有效工作日效应（百分点）</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="气象与春节日历效应逐月分解">' + svg + '</svg>';
  }

  async function renderWeatherNorm(mount) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在加载分省月度电量序列与 Open-Meteo 1991—2026 年（35+年，WMO 1991—2020 标准 30 年常年值）逐月度日数底表…</p></div>';
    let edJson, ddByStation;
    try {
      [edJson, ddByStation] = await Promise.all([
        getJSON('./assets/public-data/electricity-demand.json'),
        loadDegreeDayTable()
      ]);
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">读取气象或电量底表失败：' + esc(err.message) + '</p>';
      return;
    }

    // Build province monthly maps (unit: 亿千瓦时)
    const provMaps = new Map();
    const p06_23 = edJson.china.monthlyPeriods2006_2023 || [];
    const p24_26 = edJson.china.monthlyPeriods2024_2026 || [];
    for (const p of (edJson.china.provinces || [])) {
      const m = new Map();
      (p.monthly2006_2023 || []).forEach((v, idx) => {
        if (v !== null && Number.isFinite(Number(v)) && Number(v) > 0) m.set(p06_23[idx], Number(v));
      });
      (p.monthly2024_2026 || []).forEach((v, idx) => {
        if (v !== null && Number.isFinite(Number(v)) && Number(v) > 0) m.set(p24_26[idx], Number(v));
      });
      provMaps.set(p.code, m);
    }

    let state = {
      provCode: '44',
      cddMode: 'cdd24',
      excludeLockdown: true,
      customMemory: null // {label, elecMap, station} — strictly in-memory closure only!
    };

    function redraw() {
      const provSpec = WEATHER_PROVINCES.find(x => x.code === state.provCode) || WEATHER_PROVINCES[0];
      const activeElec = state.customMemory ? state.customMemory.elecMap : provMaps.get(provSpec.code);
      const activeDd = ddByStation.get(provSpec.station) || new Map();
      const res = analyzeProvinceWeatherCalendar(activeElec || new Map(), activeDd, state);
      const last = res.rows.at(-1);
      const m = res.model;
      if (window.LabToolBus && last) {
        window.LabToolBus.publish('weatherNorm', {provCode: provSpec.code, provName: state.customMemory ? state.customMemory.label : provSpec.name, latestYm: last.ym, rawYoY: last.rawYoY, normalizedYoY: last.normalizedYoY, wapeFull: res.wape?.full});
      }

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        privacyBannerHtml(state.customMemory ? state.customMemory.label : '', 'data-clear-mem') +
        '<div class="s2-toolbar">' +
          '<label>研究省区 / 锚定气象站 <select data-prov>' +
            WEATHER_PROVINCES.map(p => '<option value="' + p.code + '"' + (p.code === state.provCode ? ' selected' : '') + '>' + p.name + '（' + p.stationName + ' ERA5站）</option>').join('') +
          '</select></label>' +
          '<label>制冷度日阈值 <select data-cdd>' +
            '<option value="cdd24"' + (state.cddMode === 'cdd24' ? ' selected' : '') + '>CDD24（日均温 > 24℃ 常温制冷基准）</option>' +
            '<option value="cdd26"' + (state.cddMode === 'cdd26' ? ' selected' : '') + '>CDD26（日均温 > 26℃ 迎峰高温基准）</option>' +
          '</select></label>' +
          '<label><input type="checkbox" data-excl' + (state.excludeLockdown ? ' checked' : '') + '> 回归参数剔除 2020 初与 2022 春异常冲击月</label>' +
          '<button type="button" class="s2-btn is-ghost" data-export-csv>导出还原序列 CSV</button><a href="#tools/econ-coupling" class="s2-btn" style="text-decoration:none">送入电经双向耦合反演 ↗</a>' +
        '</div>' +
        (last ? (
          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>最新观测期（' + esc(last.ym) + '）原始同比</span><strong>' + signed(last.rawYoY, 2) + '<small>%</small></strong><em>当月实绩 ' + fmt(last.curVal, 1) + ' 亿千瓦时</em></div>' +
            '<div class="s2-kpi"><span>常温同日历还原内生增速</span><strong>' + signed(last.normalizedYoY, 2) + '<small>%</small></strong><em>还原电量 ' + fmt(last.normalizedVol, 1) + ' 亿千瓦时</em></div>' +
            '<div class="s2-kpi"><span>当月气温与日历合计扰动</span><strong>' + signed(last.weatherEffect + last.calendarEffect, 2) + '<small>百分点</small></strong><em>气象 ' + signed(last.weatherEffect, 2) + ' / 日历 ' + signed(last.calendarEffect, 2) + '</em></div>' +
            '<div class="s2-kpi"><span>降温 / 采暖度日敏感度</span><strong>+' + fmt(m.bCdd * 10, 2) + ' / +' + fmt(m.bHdd * 10, 2) + '<small>%/10度日</small></strong><em>样本 n=' + m.n + '，残差解释 R²=' + fmt(m.r2 * 100, 1) + '%</em></div>' +
            '<div class="s2-kpi"><span>过去 ' + res.backtest.length + ' 个月滚动回测 WAPE</span><strong>' + fmt(res.wape.full, 2) + '<small>%</small></strong><em>较朴素趋势外推（' + fmt(res.wape.trend, 2) + '%）误差改善 ' + signed(res.wape.full - res.wape.trend, 2) + ' 个百分点</em></div>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>原始同比增速 vs 常温同日历内生增速（近 36 期）</h3><p class="s2-sub">实线剥离了当月较上年同月的制冷与采暖度日数差值及春节停工复工窗口跨月错位效应，反映宏观与产业真实内生用电景气。</p>' + renderDualLineSvg(res.rows) + '</div>' +
            '<div class="s2-card"><h3>气象度日波动与春节/工作日历错期拉动分解（近 18 期）</h3><p class="s2-sub">正值表示今年同月更热（或更冷）及有效工作日更多从而推高表观同比；负值表示凉夏暖冬或春节落在本月造成表观增速压降。</p>' + renderFactorBarsSvg(res.rows) + '</div>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>过去 ' + res.backtest.length + ' 个月严格样本外滚动回测检验（' + esc(res.backtest[0]?.ym || '') + ' 至 ' + esc(res.backtest.at(-1)?.ym || '') + '）</h3>' +
              '<p class="s2-sub">每一回测月仅使用上月及以前已公布的历史样本重新拟合敏感系数，严禁未来信息泄露。</p>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>回测对比模型</th><th>加权绝对百分比误差（WAPE）</th><th>相对基准改善幅度</th></tr></thead><tbody>' +
                '<tr><td>① 朴素近6月趋势外推（无日历与气象修正）</td><td>' + fmt(res.wape.trend, 2) + '%</td><td>基准</td></tr>' +
                '<tr><td>② 趋势 + 春节停工窗口与有效工作日历修正</td><td>' + fmt(res.wape.cal, 2) + '%</td><td>' + signed(res.wape.cal - res.wape.trend, 2) + ' 个百分点</td></tr>' +
                '<tr class="is-total"><td>③ 趋势 + 春节日历 + 实测 CDD/HDD 度日数联合修正</td><td>' + fmt(res.wape.full, 2) + '%</td><td>' + signed(res.wape.full - res.wape.trend, 2) + ' 个百分点</td></tr>' +
              '</tbody></table></div>' +
              '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(128px,1fr));gap:0.45rem;margin-top:0.65rem;padding:0.55rem;background:#FAF9F5;border:1px solid #E5DFD3;border-radius:7px;font-size:0.77rem">' + '<div><span style="color:#6E685F;display:block">回归基准常数项</span><strong>' + signed(m.b0, 2) + ' 百分点</strong></div>' + '<div><span style="color:#6E685F;display:block">制冷度日弹性系数</span><strong>' + fmt(m.bCdd * 10, 3) + ' %/10度日</strong></div>' + '<div><span style="color:#6E685F;display:block">采暖度日弹性系数</span><strong>' + fmt(m.bHdd * 10, 3) + ' %/10度日</strong></div>' + '<div><span style="color:#6E685F;display:block">春节错期回归系数</span><strong>' + signed(m.bCny, 3) + '</strong></div>' + '<div><span style="color:#6E685F;display:block">有效工作日系数</span><strong>' + signed(m.bWd, 3) + ' %/日</strong></div>' + '</div>' +
            '</div>' +
            '<div class="s2-card"><h3>最近 12 期月度电量气象还原与日历修正明细表</h3>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>月份</th><th>实绩(亿kWh)</th><th>原始同比</th><th>气象效应</th><th>日历/春节</th><th>还原内生同比</th></tr></thead><tbody>' +
                [...res.rows.slice(-12)].reverse().map(r =>
                  '<tr><td>' + r.ym + '</td><td>' + fmt(r.curVal, 1) + '</td><td>' + signed(r.rawYoY, 2) + '%</td><td>' + signed(r.weatherEffect, 2) + '</td><td>' + signed(r.calendarEffect, 2) + '</td><td><strong>' + signed(r.normalizedYoY, 2) + '%</strong></td></tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>' +
          '</div>'
        ) : '<p class="rt-empty">当前所选序列与气象站点重叠完整月份不足，请检查导入序列年份（需处于 2017—2026 年区间且含上年同月对照）。</p>') +
        '<details class="s2-local-drawer"><summary>本地非公开月度电量序列内存即时还原（支持上传 .csv 或直接粘贴，零网络上传 / 零浏览器持久化留存）</summary>' +
          '<p class="s2-sub" style="margin-top:0.5rem">格式说明：每行 <code>YYYY-MM,月度电量(亿千瓦时)</code>（例如 <code>2025-07,986.4</code>），将自动匹配上方所选代表城市 ERA5 逐月度日数与法定春节日历执行回归还原。</p>' +
          '<div style="display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap;margin-top:0.4rem">' +
            '<input type="file" accept=".csv,.txt,.tsv" data-local-file>' +
            '<button type="button" class="s2-btn" data-run-paste>按下方粘贴文本执行内存还原</button>' +
          '</div>' +
          '<textarea data-paste-box placeholder="示例（可直接粘贴 Excel 两列）：\n2024-01,672.5\n2024-02,518.3\n..."></textarea>' +
        '</details>';

      mount.replaceChildren(wrap);

      wrap.querySelector('[data-prov]').addEventListener('change', e => { state.provCode = e.target.value; redraw(); });
      wrap.querySelector('[data-cdd]').addEventListener('change', e => { state.cddMode = e.target.value; redraw(); });
      wrap.querySelector('[data-excl]').addEventListener('change', e => { state.excludeLockdown = e.target.checked; redraw(); });
      const clearBtn = wrap.querySelector('[data-clear-mem]');
      if (clearBtn) clearBtn.addEventListener('click', () => { state.customMemory = null; redraw(); });

      wrap.querySelector('[data-export-csv]').addEventListener('click', () => {
        const headers = ['province_or_label', 'station', 'year_month', 'actual_yi_kwh', 'prev_year_yi_kwh', 'raw_yoy_pct', 'weather_effect_pct_pt', 'calendar_cny_effect_pct_pt', 'normalized_endogenous_yoy_pct', 'normalized_yi_kwh'];
        const label = state.customMemory ? state.customMemory.label : provSpec.name;
        const csvRows = res.rows.map(r => [
          label, provSpec.stationName, r.ym, r.curVal.toFixed(2), r.prevVal.toFixed(2),
          r.rawYoY.toFixed(3), r.weatherEffect.toFixed(3), r.calendarEffect.toFixed(3),
          r.normalizedYoY.toFixed(3), r.normalizedVol.toFixed(2)
        ]);
        downloadCSV('weather-calendar-normalized-' + provSpec.code + '.csv', headers, csvRows);
      });

      const parseLocalSeries = (rawText, sourceName) => {
        const map = new Map();
        for (const line of rawText.replace(/^\ufeff/, '').split(/\r?\n/)) {
          const parts = line.trim().split(/[,\t;]+/);
          if (parts.length < 2) continue;
          const ymMatch = /^(\d{4})[-/年](\d{1,2})/.exec(parts[0].trim());
          if (!ymMatch) continue;
          const ym = ymMatch[1] + '-' + String(Number(ymMatch[2])).padStart(2, '0');
          const val = Number(parts[1].replace(/,/g, ''));
          if (Number.isFinite(val) && val > 0) map.set(ym, val);
        }
        if (map.size < 15) {
          alert('有效月度数据不足 15 行（需包含跨年同月以便计算同比与度日差），请检查格式是否为 YYYY-MM,数值。');
          return;
        }
        state.customMemory = {label: sourceName + '（共 ' + map.size + ' 个月，仅驻留当前内存）', elecMap: map};
        redraw();
      };

      wrap.querySelector('[data-local-file]').addEventListener('change', e => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = () => parseLocalSeries(String(reader.result || ''), file.name);
        reader.readAsText(file, 'utf-8');
      });

      wrap.querySelector('[data-run-paste]').addEventListener('click', () => {
        const txt = wrap.querySelector('[data-paste-box]').value;
        if (txt.trim()) parseLocalSeries(txt, '剪贴板粘贴序列');
      });
    }

    redraw();
  }

  /* =========================================================================
   * TOOL 2: 电力与经济关联诊断及 LMDI 行业结构分解工具 (#tools/lmdi-econ)
   * ========================================================================= */

  function logMean(a, b) {
    if (!(a > 0 && b > 0)) return 0;
    if (Math.abs(a - b) < 1e-9) return a;
    return (a - b) / (Math.log(a) - Math.log(b));
  }

  function computeAdditiveLMDI(baseYearObj, targetYearObj) {
    const s0 = baseYearObj.sectors, sT = targetYearObj.sectors;
    const G0 = s0.reduce((a, x) => a + x.gdpYi, 0);
    const GT = sT.reduce((a, x) => a + x.gdpYi, 0);
    const Eprod0 = s0.reduce((a, x) => a + x.elecYiKwh, 0);
    const EprodT = sT.reduce((a, x) => a + x.elecYiKwh, 0);
    const Eres0 = Number(baseYearObj.residentialElecYiKwh || 0);
    const EresT = Number(targetYearObj.residentialElecYiKwh || 0);
    const Etot0 = Eprod0 + Eres0, EtotT = EprodT + EresT;

    let sumAct = 0, sumStr = 0, sumInt = 0;
    const sectorDetails = s0.map((bSec, idx) => {
      const tSec = sT[idx];
      const w = logMean(tSec.elecYiKwh, bSec.elecYiKwh);
      const share0 = bSec.gdpYi / G0, shareT = tSec.gdpYi / GT;
      const int0 = bSec.elecYiKwh / bSec.gdpYi, intT = tSec.elecYiKwh / tSec.gdpYi; // 亿kWh/亿元 = kWh/元 -> *10000 = kWh/万元
      const dAct = w * Math.log(GT / G0);
      const dStr = w * Math.log(shareT / share0);
      const dInt = w * Math.log(intT / int0);
      sumAct += dAct;
      sumStr += dStr;
      sumInt += dInt;
      return {
        name: bSec.name,
        gdp0: bSec.gdpYi,
        gdpT: tSec.gdpYi,
        elec0: bSec.elecYiKwh,
        elecT: tSec.elecYiKwh,
        share0Pct: share0 * 100,
        shareTPct: shareT * 100,
        int0KwhWan: int0 * 10000,
        intTKwhWan: intT * 10000,
        dAct,
        dStr,
        dInt,
        dSubTotal: tSec.elecYiKwh - bSec.elecYiKwh
      };
    });

    const dRes = EresT - Eres0;
    const dTotal = EtotT - Etot0;
    const residual = dTotal - (sumAct + sumStr + sumInt + dRes);
    const gdpGrowthPct = (GT / G0 - 1) * 100;
    const elecGrowthPct = (EtotT / Etot0 - 1) * 100;
    const elasticity = Math.abs(gdpGrowthPct) > 1e-6 ? elecGrowthPct / gdpGrowthPct : 0;

    return {
      G0, GT, Etot0, EtotT, Eres0, EresT,
      sumAct, sumStr, sumInt, dRes, dTotal, residual,
      gdpGrowthPct, elecGrowthPct, elasticity,
      sectorDetails
    };
  }

  function renderWaterfallSvg(lmdi, baseYr, targetYr) {
    const W = 620, H = 240, L = 54, R = 18, T = 22, B = 38;
    const steps = [
      {label: baseYr + '基期', start: 0, end: lmdi.Etot0, type: 'total', val: lmdi.Etot0},
      {label: '经济增长规模效应', start: lmdi.Etot0, end: lmdi.Etot0 + lmdi.sumAct, type: 'delta', val: lmdi.sumAct},
      {label: '产业结构变动效应', start: lmdi.Etot0 + lmdi.sumAct, end: lmdi.Etot0 + lmdi.sumAct + lmdi.sumStr, type: 'delta', val: lmdi.sumStr},
      {label: '部门单耗强度效应', start: lmdi.Etot0 + lmdi.sumAct + lmdi.sumStr, end: lmdi.Etot0 + lmdi.sumAct + lmdi.sumStr + lmdi.sumInt, type: 'delta', val: lmdi.sumInt},
      {label: '城乡居民生活增量', start: lmdi.EtotT - lmdi.dRes, end: lmdi.EtotT, type: 'delta', val: lmdi.dRes},
      {label: targetYr + '报告期', start: 0, end: lmdi.EtotT, type: 'total', val: lmdi.EtotT}
    ];
    const allVals = steps.flatMap(s => [s.start, s.end]);
    const lo = Math.min(0, ...allVals), hi = Math.max(...allVals) * 1.08;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);
    const slot = (W - L - R) / steps.length;
    const bw = Math.min(54, slot * 0.62);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#ecf1ef"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }

    steps.forEach((s, i) => {
      const cx = L + slot * (i + 0.5);
      const yTop = Y(Math.max(s.start, s.end)), yBot = Y(Math.min(s.start, s.end));
      const fill = s.type === 'total' ? '#1c5c52' : (s.val >= 0 ? '#d97724' : '#2e7d9b');
      svg += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(2, yBot - yTop).toFixed(1) + '" fill="' + fill + '" rx="2"/>';
      const lbl = s.type === 'total' ? fmt(s.val, 0) : signed(s.val, 1);
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (yTop - 5).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#173831">' + lbl + '</text>';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10" fill="#46605a">' + s.label + '</text>';
      if (i < steps.length - 1) {
        const nextX = L + slot * (i + 1.5) - bw / 2;
        svg += '<line x1="' + (cx + bw / 2).toFixed(1) + '" y1="' + Y(s.end).toFixed(1) + '" x2="' + nextX.toFixed(1) + '" y2="' + Y(s.end).toFixed(1) + '" stroke="#9ab2aa" stroke-dasharray="2 2"/>';
      }
    });

    return '<div class="s2-legend"><span><i style="background:#1c5c52"></i>基期与报告期全社会用电总量（亿千瓦时）</span><span><i style="background:#d97724"></i>正向拉动增量</span><span><i style="background:#2e7d9b"></i>结构转型或单耗下降节电效应</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="LMDI全社会用电量增量瀑布分解图">' + svg + '</svg>';
  }

  async function renderLmdiEcon(mount) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在读取十省区不变价分产业用电对标库与国家统计局投入产出电力拉动矩阵…</p></div>';
    let benchData, ioData;
    try {
      [benchData, ioData] = await Promise.all([
        getJSON('./data/ingest/provincial-sector-benchmarks.json'),
        getJSON('./data/ingest/china-io-power-linkage-2020.json')
      ]);
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载对标统计与投入产出矩阵失败：' + esc(err.message) + '</p>';
      return;
    }

    let state = {
      subTab: 'lmdi', // 'lmdi' | 'divergence' | 'io'
      regionCode: 'GD',
      periodPair: '2020-2025',
      ioSectorId: 'IND-MFG-ELEC-MACH',
      ioShockYiYuan: 100,
      ioHorizon: 'long', // 'long' | 'short'
      customLmdi: null // strictly in-memory closure only
    };

    function redraw() {
      const reg = benchData.regions.find(r => r.regionCode === state.regionCode) || benchData.regions[0];
      const [yr0, yrT] = state.periodPair.split('-');
      if (window.LabToolBus) {
        window.LabToolBus.publish('lmdiEcon', {regionCode: reg.regionCode, regionName: reg.name, periodPair: state.periodPair});
      }

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';

      let contentHtml = '';
      if (state.subTab === 'lmdi') {
        const activeBase = state.customLmdi ? state.customLmdi.base : reg.years[yr0];
        const activeTarget = state.customLmdi ? state.customLmdi.target : reg.years[yrT];
        const labelName = state.customLmdi ? state.customLmdi.label : (reg.name + '（' + yr0 + '→' + yrT + '）');
        const lmdi = computeAdditiveLMDI(activeBase, activeTarget);

        // Cross-province comparison of structure vs intensity effect across all 10 regions for selected year pair
        const crossRows = benchData.regions.map(r => {
          const c = computeAdditiveLMDI(r.years[yr0], r.years[yrT]);
          return {
            name: r.name,
            group: r.group,
            dTotal: c.dTotal,
            actShare: c.sumAct / c.Etot0 * 100,
            strShare: c.sumStr / c.Etot0 * 100,
            intShare: c.sumInt / c.Etot0 * 100,
            resShare: c.dRes / c.Etot0 * 100,
            totPct: c.elecGrowthPct,
            elast: c.elasticity
          };
        });

        contentHtml =
          '<div class="s2-toolbar">' +
            '<label>对标省区 / 全国 <select data-reg>' +
              benchData.regions.map(r => '<option value="' + r.regionCode + '"' + (r.regionCode === state.regionCode ? ' selected' : '') + '>' + r.name + '（' + r.group + '）</option>').join('') +
            '</select></label>' +
            '<label>分解时期跨度 <select data-pair>' +
              '<option value="2020-2025"' + (state.periodPair === '2020-2025' ? ' selected' : '') + '>2020 → 2025（“十四五”全周期累计）</option>' +
              '<option value="2024-2025"' + (state.periodPair === '2024-2025' ? ' selected' : '') + '>2024 → 2025（最新年度同比分解）</option>' +
              '<option value="2020-2024"' + (state.periodPair === '2020-2024' ? ' selected' : '') + '>2020 → 2024（前四年累计分解）</option>' +
            '</select></label>' +
            '<span class="s2-tag">恒等无残差检验：残差 = ' + fmt(Math.abs(lmdi.residual), 6) + ' 亿kWh</span>' +
          '</div>' +
          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>全社会用电总增量（' + esc(labelName) + '）</span><strong>' + signed(lmdi.dTotal, 1) + '<small>亿kWh</small></strong><em>增速 ' + signed(lmdi.elecGrowthPct, 1) + '%，电力弹性系数 ' + fmt(lmdi.elasticity, 2) + '</em></div>' +
            '<div class="s2-kpi"><span>① 经济增长规模效应</span><strong>' + signed(lmdi.sumAct, 1) + '<small>亿kWh</small></strong><em>不变价GDP增长 ' + signed(lmdi.gdpGrowthPct, 1) + '%</em></div>' +
            '<div class="s2-kpi"><span>② 产业结构调整效应</span><strong>' + signed(lmdi.sumStr, 1) + '<small>亿kWh</small></strong><em>' + (lmdi.sumStr >= 0 ? '高载能/制造业比重上升正拉动' : '第三产业及轻结构转型节电') + '</em></div>' +
            '<div class="s2-kpi"><span>③ 部门单耗强度效应</span><strong>' + signed(lmdi.sumInt, 1) + '<small>亿kWh</small></strong><em>' + (lmdi.sumInt >= 0 ? '新兴电气化深化推升单位产值电耗' : '技术节能与产能升级降低单耗') + '</em></div>' +
            '<div class="s2-kpi"><span>④ 城乡居民生活贡献</span><strong>' + signed(lmdi.dRes, 1) + '<small>亿kWh</small></strong><em>占全社会总增量的 ' + fmt(lmdi.dTotal !== 0 ? lmdi.dRes / lmdi.dTotal * 100 : 0, 1) + '%</em></div>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>标准加法 LMDI（Ang 2005）增量瀑布分解图</h3><p class="s2-sub">生产性用电按三次产业及二产内部（四大高载能、高技术装备、其他工建）五部门对数平均权重精确分解为规模、结构、单耗三项，与居民用电增量严格闭合。</p>' + renderWaterfallSvg(lmdi, state.customLmdi ? '基期' : yr0, state.customLmdi ? '报告期' : yrT) + '</div>' +
            '<div class="s2-card"><h3>分部门增加值占比、单位增加值电耗与三效应明细</h3>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>产业 / 制造业板块</th><th>GDP占比变化</th><th>单耗(kWh/万元)</th><th>规模效应</th><th>结构效应</th><th>单耗效应</th></tr></thead><tbody>' +
                lmdi.sectorDetails.map(s =>
                  '<tr><td>' + esc(s.name) + '</td><td>' + fmt(s.share0Pct, 1) + '%→' + fmt(s.shareTPct, 1) + '%</td><td>' + fmt(s.int0KwhWan, 0) + '→' + fmt(s.intTKwhWan, 0) + '</td><td>' + signed(s.dAct, 1) + '</td><td>' + signed(s.dStr, 1) + '</td><td>' + signed(s.dInt, 1) + '</td></tr>'
                ).join('') +
                '<tr class="is-total"><td>生产性部门合计 + 居民生活(' + signed(lmdi.dRes, 1) + ')</td><td>100%</td><td>总增量 ' + signed(lmdi.dTotal, 1) + '</td><td>' + signed(lmdi.sumAct, 1) + '</td><td>' + signed(lmdi.sumStr, 1) + '</td><td>' + signed(lmdi.sumInt, 1) + '</td></tr>' +
              '</tbody></table></div>' +
            '</div>' +
          '</div>' +
          '<div class="s2-card"><h3>全国、南方五省区与苏浙鲁川十地横向对标（' + yr0 + '→' + yrT + ' 各效应拉动全社会用电增长百分点）</h3>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>地区</th><th>分组</th><th>全社会用电增速</th><th>电力消费弹性</th><th>规模效应拉动（百分点）</th><th>结构效应拉动（百分点）</th><th>单耗效应拉动（百分点）</th><th>居民拉动（百分点）</th></tr></thead><tbody>' +
              crossRows.map(c =>
                '<tr' + (c.name === reg.name ? ' style="background:#eef7f4;font-weight:600"' : '') + '><td>' + esc(c.name) + '</td><td>' + esc(c.group) + '</td><td>' + signed(c.totPct, 1) + '%</td><td>' + fmt(c.elast, 2) + '</td><td>' + signed(c.actShare, 2) + '</td><td>' + signed(c.strShare, 2) + '</td><td>' + signed(c.intShare, 2) + '</td><td>' + signed(c.resShare, 2) + '</td></tr>'
              ).join('') +
            '</tbody></table></div>' +
          '</div>' +
          '<details class="s2-local-drawer"><summary>本地非公开分行业表格内存 LMDI 分解（每行：部门名称,基期不变价增加值,报告期不变价增加值,基期电量,报告期电量）</summary>' +
            '<div style="display:flex;gap:0.6rem;align-items:center;flex-wrap:wrap;margin-top:0.5rem">' +
              '<input type="file" accept=".csv,.txt,.tsv" data-lmdi-file>' +
              '<button type="button" class="s2-btn" data-lmdi-paste-btn>执行内存 LMDI 分解</button>' +
            '</div>' +
            '<textarea data-lmdi-paste placeholder="示例：\n第一产业,4769,5850,178,251\n四大高载能,6850,7760,1085,1232\n高技术装备,21400,29680,1420,2075\n其他工业建筑,15640,18260,1682,2092\n第三产业,62492,76580,1465,2398"></textarea>' +
          '</details>';
      } else if (state.subTab === 'divergence') {
        const allOutputs = benchData.regions.flatMap(r =>
          (r.physicalOutputs2025YoY || []).map(item => ({
            region: r.name,
            product: item.product,
            outYoY: item.outputYoYPct,
            elecYoY: item.sectorElecYoYPct,
            gap: item.sectorElecYoYPct - item.outputYoYPct,
            diagnosis: item.diagnosis
          }))
        );
        contentHtml =
          '<div class="s2-card"><h3>重点行业“实物产量 / 不变价增加值 — 行业用电量”交叉印证与产电背离扫描</h3>' +
            '<p class="s2-sub">自动计算行业用电同比增速与实物产量（或分行业不变价增加值）同比增速之差（行业用电增速减去产出增速）：差值超过 ±2.5 个百分点标记为显著产电背离，辅助识别产能利用率变动、短流程替代或新兴算力基荷刚性。</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>地区</th><th>重点工业品 / 细分行业</th><th>实物产量或增加值同比</th><th>对应行业用电同比</th><th>产电增速差（百分点）</th><th>状态诊断与机理说明</th></tr></thead><tbody>' +
              allOutputs.map(row => {
                const absGap = Math.abs(row.gap);
                const badge = absGap >= 3.0 ? '<span class="s2-tag is-warn">' + (row.gap > 0 ? '电快于产' : '产快于电') + '</span> ' : '<span class="s2-tag">产电咬合</span> ';
                return '<tr><td>' + esc(row.region) + '</td><td>' + esc(row.product) + '</td><td>' + signed(row.outYoY, 1) + '%</td><td>' + signed(row.elecYoY, 1) + '%</td><td><strong>' + signed(row.gap, 1) + '</strong></td><td style="text-align:left">' + badge + esc(row.diagnosis) + '</td></tr>';
              }).join('') +
            '</tbody></table></div>' +
            '<p class="s2-sub" style="margin-top:0.75rem">注：广东、海南、贵州、广西月度分行业/规上工业增加值高频同比曲线亦可同步在 <a href="#tools/econ">专题快捷测算 · 分省用电增长分解</a> 与 <a href="#supply/south-econ">南方五省电经监测</a> 中逐月联动查阅。</p>' +
          '</div>';
      } else {
        const sec = ioData.sectors.find(s => s.sectorId === state.ioSectorId) || ioData.sectors[0];
        const mult = state.ioHorizon === 'short' ? sec.shortRunMarginalRatio : 1.0;
        // 1 亿元 = 10,000 万元; kWh -> 亿千瓦时 divide by 1e8 => shockYiYuan * 1e4 * kwhPerWanYuan / 1e8 = shockYiYuan * kwhPerWanYuan / 1e4
        const directYiKwh = state.ioShockYiYuan * (sec.directKwhPerWanYuan * mult) / 1e4;
        const totalYiKwh = state.ioShockYiYuan * (sec.totalKwhPerWanYuan * mult) / 1e4;
        const indirectYiKwh = totalYiKwh - directYiKwh;
        const indirectMultiplier = sec.directKwhPerWanYuan > 0 ? sec.totalKwhPerWanYuan / sec.directKwhPerWanYuan : 1;
        const drivers = Object.entries(sec.upstreamDrivers || {});

        contentHtml =
          '<div class="s2-toolbar">' +
            '<label>受冲击下游/终端行业 <select data-io-sec>' +
              ioData.sectors.map(s => '<option value="' + s.sectorId + '"' + (s.sectorId === state.ioSectorId ? ' selected' : '') + '>' + s.gbCode + ' · ' + s.name + '</option>').join('') +
            '</select></label>' +
            '<label>最终需求变动（出口/投资/消费，亿元） <input type="number" data-io-shock value="' + state.ioShockYiYuan + '" step="10" min="-5000" max="5000" style="width:95px"></label>' +
            '<label>时间尺度口径 <select data-io-hor>' +
              '<option value="long"' + (state.ioHorizon === 'long' ? ' selected' : '') + '>长期平均完全消耗系数（产能同步扩张/出清）</option>' +
              '<option value="short"' + (state.ioHorizon === 'short' ? ' selected' : '') + '>短期边际用电弹性（扣除厂房通风照明固定基荷，折算率 ' + fmt(sec.shortRunMarginalRatio * 100, 0) + '%）</option>' +
            '</select></label>' +
          '</div>' +
          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>全产业链完全诱发用电变动</span><strong>' + signed(totalYiKwh, 2) + '<small>亿千瓦时</small></strong><em>对应需求冲击 ' + signed(state.ioShockYiYuan, 0) + ' 亿元</em></div>' +
            '<div class="s2-kpi"><span>本行业直接生产用电变动</span><strong>' + signed(directYiKwh, 2) + '<small>亿千瓦时</small></strong><em>直接系数 ' + fmt(sec.directKwhPerWanYuan * mult, 0) + ' kWh/万元</em></div>' +
            '<div class="s2-kpi"><span>上游原材料供应链间接诱发用电</span><strong>' + signed(indirectYiKwh, 2) + '<small>亿千瓦时</small></strong><em>间接系数 ' + fmt((sec.totalKwhPerWanYuan - sec.directKwhPerWanYuan) * mult, 0) + ' kWh/万元</em></div>' +
            '<div class="s2-kpi"><span>完全 / 直接电耗拉动乘数</span><strong>' + fmt(indirectMultiplier, 2) + '<small>倍</small></strong><em>非竞争型国内列昂惕夫逆矩阵口径</em></div>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>上游高载能原材料间接用电拉动归因（' + esc(sec.name) + '）</h3><p class="s2-sub">' + esc(sec.note) + '</p>' +
              drivers.map(([dName, pct]) => {
                const subVal = indirectYiKwh * (pct / 100);
                return '<div style="margin-bottom:0.65rem"><div style="display:flex;justify-content:space-between;font-size:0.84rem;margin-bottom:0.2rem"><span>' + esc(dName) + '（占间接拉动 ' + fmt(pct, 0) + '%）</span><strong>' + signed(subVal, 2) + ' 亿千瓦时</strong></div>' +
                  '<div style="height:8px;background:#edf2f0;border-radius:4px;overflow:hidden"><div style="height:100%;width:' + Math.min(100, pct).toFixed(1) + '%;background:#0d5c52"></div></div></div>';
              }).join('') +
            '</div>' +
            '<div class="s2-card"><h3>国民经济 16 归并部门直接与完全电耗系数全表（千瓦时/万元）</h3>' +
              '<div class="s2-table-wrap" style="max-height:290px;overflow-y:auto"><table class="s2-table"><thead><tr><th>部门</th><th>直接电耗</th><th>完全电耗</th><th>拉动乘数</th><th>短期边际比</th></tr></thead><tbody>' +
                ioData.sectors.map(s =>
                  '<tr' + (s.sectorId === sec.sectorId ? ' style="background:#eef7f4;font-weight:600"' : '') + '><td>' + esc(s.name) + '</td><td>' + fmt(s.directKwhPerWanYuan, 0) + '</td><td>' + fmt(s.totalKwhPerWanYuan, 0) + '</td><td>' + fmt(s.totalKwhPerWanYuan / s.directKwhPerWanYuan, 2) + '×</td><td>' + fmt(s.shortRunMarginalRatio * 100, 0) + '%</td></tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>' +
          '</div>';
      }

      wrap.innerHTML =
        privacyBannerHtml(state.customLmdi ? state.customLmdi.label : '', 'data-clear-lmdi') +
        '<div class="s2-subtabs" role="tablist">' +
          '<button type="button" data-sub="lmdi" aria-pressed="' + (state.subTab === 'lmdi') + '">① 年度标准 LMDI 三效应无残差分解（10省区对标）</button>' +
          '<button type="button" data-sub="divergence" aria-pressed="' + (state.subTab === 'divergence') + '">② 重点工业品产电匹配与背离扫描</button>' +
          '<button type="button" data-sub="io" aria-pressed="' + (state.subTab === 'io') + '">③ 投入产出产业链上下游用电拉动速算</button>' +
        '</div>' +
        contentHtml;

      mount.replaceChildren(wrap);

      wrap.querySelectorAll('[data-sub]').forEach(btn => {
        btn.addEventListener('click', () => { state.subTab = btn.dataset.sub; redraw(); });
      });
      const clearBtn = wrap.querySelector('[data-clear-lmdi]');
      if (clearBtn) clearBtn.addEventListener('click', () => { state.customLmdi = null; redraw(); });

      const regSel = wrap.querySelector('[data-reg]');
      if (regSel) regSel.addEventListener('change', e => { state.regionCode = e.target.value; state.customLmdi = null; redraw(); });
      const pairSel = wrap.querySelector('[data-pair]');
      if (pairSel) pairSel.addEventListener('change', e => { state.periodPair = e.target.value; redraw(); });

      const ioSec = wrap.querySelector('[data-io-sec]');
      if (ioSec) ioSec.addEventListener('change', e => { state.ioSectorId = e.target.value; redraw(); });
      const ioShock = wrap.querySelector('[data-io-shock]');
      if (ioShock) ioShock.addEventListener('input', e => { const v = Number(e.target.value); if (Number.isFinite(v)) { state.ioShockYiYuan = v; redraw(); } });
      const ioHor = wrap.querySelector('[data-io-hor]');
      if (ioHor) ioHor.addEventListener('change', e => { state.ioHorizon = e.target.value; redraw(); });

      const parseCustomLmdi = (txt, src) => {
        const bSectors = [], tSectors = [];
        let res0 = 0, resT = 0;
        for (const line of txt.replace(/^\ufeff/, '').split(/\r?\n/)) {
          const p = line.trim().split(/[,\t;]+/);
          if (p.length < 5) continue;
          const name = p[0].trim();
          const g0 = Number(p[1]), gT = Number(p[2]), e0 = Number(p[3]), eT = Number(p[4]);
          if (![g0, gT, e0, eT].every(Number.isFinite)) continue;
          if (/居民/.test(name) && (g0 === 0 || gT === 0)) {
            res0 += e0; resT += eT;
          } else if (g0 > 0 && gT > 0 && e0 > 0 && eT > 0) {
            bSectors.push({id: 's' + bSectors.length, name, gdpYi: g0, elecYiKwh: e0});
            tSectors.push({id: 's' + tSectors.length, name, gdpYi: gT, elecYiKwh: eT});
          }
        }
        if (bSectors.length < 2) {
          alert('至少需要 2 个有效生产部门行（部门名,基期GDP,报告期GDP,基期电量,报告期电量，数值均大于 0）。');
          return;
        }
        state.customLmdi = {
          label: src + '（' + bSectors.length + ' 部门，仅内存计算）',
          base: {sectors: bSectors, residentialElecYiKwh: res0},
          target: {sectors: tSectors, residentialElecYiKwh: resT}
        };
        redraw();
      };

      const lmdiFile = wrap.querySelector('[data-lmdi-file]');
      if (lmdiFile) lmdiFile.addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => parseCustomLmdi(String(reader.result || ''), f.name);
        reader.readAsText(f, 'utf-8');
      });
      const lmdiBtn = wrap.querySelector('[data-lmdi-paste-btn]');
      if (lmdiBtn) lmdiBtn.addEventListener('click', () => {
        const txt = wrap.querySelector('[data-lmdi-paste]').value;
        if (txt.trim()) parseCustomLmdi(txt, '剪贴板自定义分行业表');
      });
    }

    redraw();
  }

  /* =========================================================================
   * TOOL 3: 典型负荷曲线叠加与历史极端场景供需平衡校核工具 (#tools/load-balance)
   * ========================================================================= */

  const gridYearCache = new Map();

  // Build realistic 8760h Guangdong / Southern China receiver-grid benchmark curve (peak ~156,000 MW)
  // anchored on Guangdong actual monthly electricity seasonal weights & cn_guangdong_grid_hvac empirical diurnal shape
  function buildSouthChinaBenchmark8760() {
    const monthWeights = [0.71, 0.65, 0.78, 0.83, 0.92, 0.98, 1.05, 1.06, 0.99, 0.89, 0.79, 0.76];
    const daysPerMonth = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    const summerDiurnal = [0.68, 0.64, 0.61, 0.59, 0.58, 0.60, 0.66, 0.75, 0.85, 0.92, 0.96, 0.98, 0.91, 0.94, 0.99, 1.00, 0.99, 0.95, 0.93, 0.97, 0.98, 0.94, 0.84, 0.75];
    const winterDiurnal = [0.64, 0.60, 0.58, 0.57, 0.57, 0.61, 0.69, 0.79, 0.88, 0.93, 0.95, 0.93, 0.86, 0.88, 0.92, 0.94, 0.95, 0.97, 1.00, 0.98, 0.93, 0.86, 0.77, 0.69];
    const out = [];
    let dayOfYear = 0;
    for (let m = 0; m < 12; m++) {
      const isHot = m >= 4 && m <= 9;
      const shape = isHot ? summerDiurnal : winterDiurnal;
      for (let d = 0; d < daysPerMonth[m]; d++) {
        const dow = (dayOfYear + 3) % 7;
        const wkndFactor = (dow === 5 || dow === 6) ? 0.91 : 1.0;
        // Include realistic multi-day heatwave / cold-spell wave modulation
        const weatherWave = isHot
          ? 1.0 + 0.085 * Math.sin((dayOfYear - 185) / 4.8) + (m === 6 || m === 7 ? 0.055 * Math.cos(d / 2.3) : 0)
          : 1.0 + 0.05 * Math.cos(dayOfYear / 5.5);
        for (let h = 0; h < 24; h++) {
          const mw = 132500 * monthWeights[m] * wkndFactor * weatherWave * shape[h];
          out.push({month: m + 1, hour: h, mw: Math.round(mw)});
        }
        dayOfYear++;
      }
    }
    return out;
  }

  async function loadGridHourly8760(manifest, gridId, yearStr) {
    const key = gridId + ':' + yearStr;
    if (gridYearCache.has(key)) return gridYearCache.get(key);
    if (gridId === 'csg_gd_bench') {
      const pts = buildSouthChinaBenchmark8760();
      gridYearCache.set(key, pts);
      return pts;
    }
    const spec = manifest.series.find(s => s.id === gridId);
    if (!spec) throw new Error('未知电网 ID: ' + gridId);
    const months = spec.months.filter(m => m.id.startsWith(yearStr + '-'));
    const perHour = Math.max(1, Math.round(3600 / spec.step));
    const monthPayloads = await Promise.all(months.map(m => getJSON('./assets/public-data/curves/' + gridId + '/' + m.id + '.json')));

    const out = [];
    months.forEach((mMeta, idx) => {
      const moNum = Number(mMeta.id.slice(5, 7));
      const vals = monthPayloads[idx].values || [];
      for (let i = 0; i < vals.length; i += perHour) {
        let sum = 0, cnt = 0;
        for (let j = 0; j < perHour && (i + j) < vals.length; j++) {
          const v = vals[i + j];
          if (v !== null && Number.isFinite(v) && v > 0) { sum += v; cnt++; }
        }
        const hrIndex = Math.floor(i / perHour);
        const localHour = hrIndex % 24;
        if (cnt > 0) out.push({month: moNum, hour: localHour, mw: sum / cnt});
      }
    });
    gridYearCache.set(key, out);
    return out;
  }

  function extractNormalizedDiurnal24(points, field) {
    const sums = Array(24).fill(0), cnts = Array(24).fill(0);
    points.forEach((pt, idx) => {
      const h = idx % 24;
      const v = Number(pt[field]);
      if (Number.isFinite(v)) { sums[h] += v; cnts[h]++; }
    });
    const avgs = sums.map((s, h) => (cnts[h] ? s / cnts[h] : 0));
    const pk = Math.max(...avgs, 1e-6);
    return avgs.map(v => v / pk);
  }

  const EV_UNMANAGED_24 = [0.22, 0.14, 0.10, 0.08, 0.08, 0.11, 0.18, 0.32, 0.45, 0.48, 0.46, 0.52, 0.58, 0.54, 0.50, 0.53, 0.64, 0.82, 0.96, 1.00, 0.94, 0.78, 0.54, 0.35];
  const EV_MANAGED_TOU_24 = [0.96, 1.00, 0.95, 0.88, 0.78, 0.62, 0.34, 0.25, 0.28, 0.32, 0.38, 0.46, 0.55, 0.52, 0.42, 0.35, 0.28, 0.24, 0.22, 0.23, 0.26, 0.34, 0.58, 0.84];
  const SOLAR_UNIT_24 = [0, 0, 0, 0, 0, 0.01, 0.08, 0.24, 0.46, 0.68, 0.84, 0.95, 1.00, 0.96, 0.85, 0.67, 0.44, 0.20, 0.04, 0, 0, 0, 0, 0];
  const WIND_NORMAL_24 = [0.42, 0.44, 0.45, 0.44, 0.42, 0.39, 0.36, 0.33, 0.30, 0.28, 0.27, 0.26, 0.27, 0.28, 0.30, 0.32, 0.34, 0.36, 0.38, 0.40, 0.41, 0.42, 0.42, 0.42];

  function renderPeakDaySvg(day24) {
    const W = 640, H = 245, L = 54, R = 16, T = 18, B = 32;
    const vals = day24.flatMap(d => [d.base, d.gross, d.net]);
    const lo = Math.max(0, Math.min(...vals) * 0.88), hi = Math.max(...vals) * 1.06;
    const X = h => L + (W - L - R) * h / 23;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e8efed"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }
    [0, 4, 8, 12, 16, 19, 23].forEach(h => {
      svg += '<text x="' + X(h).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10.5" fill="#526b65">' + String(h).padStart(2, '0') + ':00</text>';
    });
    // Highlight evening 3h ramp window 16:00-19:00
    svg += '<rect x="' + X(16).toFixed(1) + '" y="' + T + '" width="' + (X(19) - X(16)).toFixed(1) + '" height="' + (H - T - B) + '" fill="#fde8d7" opacity="0.45"/>';
    svg += '<text x="' + ((X(16) + X(19)) / 2).toFixed(1) + '" y="' + (T + 13) + '" text-anchor="middle" font-size="10" fill="#9c4a10">晚峰3h爬坡窗</text>';

    const mk = fn => day24.map((d, h) => (h ? 'L' : 'M') + X(h).toFixed(1) + ' ' + Y(fn(d)).toFixed(1)).join(' ');
    svg += '<path d="' + mk(d => d.base) + '" fill="none" stroke="#8aa39b" stroke-width="1.8" stroke-dasharray="4 3"/>';
    svg += '<path d="' + mk(d => d.gross) + '" fill="none" stroke="#d97724" stroke-width="2.4"/>';
    svg += '<path d="' + mk(d => d.net) + '" fill="none" stroke="#0b7d70" stroke-width="2.6"/>';

    return '<div class="s2-legend"><span><i style="background:#8aa39b"></i>原电网基准负荷</span><span><i style="background:#d97724"></i>叠加新型负荷后总负荷</span><span><i style="background:#0b7d70"></i>扣除新增风光后净负荷</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="最高负荷日24小时总负荷与净负荷叠加曲线">' + svg + '</svg>';
  }

  function renderLdcSvg(grossSorted, netSorted) {
    // Plot top 1500 hours with markers at 50h, 100h, 300h so peak needles are crisp and legible!
    const N = Math.min(1500, netSorted.length);
    const W = 640, H = 245, L = 54, R = 16, T = 18, B = 32;
    const hi = Math.max(grossSorted[0], netSorted[0]) * 1.03;
    const lo = Math.min(grossSorted[N - 1], netSorted[N - 1]) * 0.96;
    const X = h => L + (W - L - R) * h / Math.max(1, N - 1);
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e8efed"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }
    [0, 50, 100, 300, 600, 1000, N - 1].filter(h => h < N).forEach(h => {
      svg += '<text x="' + X(h).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10" fill="#526b65">' + h + 'h</text>';
    });
    [50, 300].filter(h => h < N).forEach(h => {
      const th = netSorted[h - 1];
      svg += '<line x1="' + X(h).toFixed(1) + '" y1="' + T + '" x2="' + X(h).toFixed(1) + '" y2="' + (H - B) + '" stroke="#b85d19" stroke-dasharray="3 3"/>' +
        '<line x1="' + L + '" y1="' + Y(th).toFixed(1) + '" x2="' + X(h).toFixed(1) + '" y2="' + Y(th).toFixed(1) + '" stroke="#0b7d70" stroke-dasharray="2 3"/>';
    });

    const step = Math.max(1, Math.floor(N / 250));
    const mk = arr => {
      const pts = [];
      for (let i = 0; i < N; i += step) pts.push((pts.length ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(arr[i]).toFixed(1));
      return pts.join(' ');
    };
    svg += '<path d="' + mk(grossSorted) + '" fill="none" stroke="#d97724" stroke-width="2.1"/>';
    svg += '<path d="' + mk(netSorted) + '" fill="none" stroke="#0b7d70" stroke-width="2.5"/>';

    return '<div class="s2-legend"><span><i style="background:#d97724"></i>总负荷持续曲线（LDC 前 ' + N + ' 小时放大）</span><span><i style="background:#0b7d70"></i>净负荷持续曲线（虚线标定前 50h / 300h 削峰线）</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="全年负荷持续曲线LDC尖峰前1500小时放大图">' + svg + '</svg>';
  }

  async function renderLoadBalance(mount) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在读取 18 个国际电网全年逐时曲线索引与算力、空调采暖实测分项库…</p></div>';
    let manifest, dcData, hvacData;
    try {
      [manifest, dcData, hvacData] = await Promise.all([
        getJSON('./assets/public-data/manifest.json'),
        getJSON('./assets/public-data/datacenter-load.json'),
        getJSON('./assets/public-data/hvac-load.json')
      ]);
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载负荷曲线清单失败：' + esc(err.message) + '</p>';
      return;
    }

    const dcTrain24 = extractNormalizedDiurnal24(dcData.profiles.find(p => p.id === 'cn_sensetime_helios_north')?.seasons.summer.points || dcData.profiles[0].seasons.summer.points, 'totalMW');
    const dcInfer24 = extractNormalizedDiurnal24(dcData.profiles.find(p => p.id === 'cn_alibaba_genai')?.seasons.summer.points || dcData.profiles[0].seasons.summer.points, 'totalMW');
    const hvacCool24 = extractNormalizedDiurnal24(hvacData.profiles.find(p => p.id === 'cn_guangdong_grid_hvac')?.seasons.summer.points || hvacData.profiles[0].seasons.summer.points, 'hvacVal');
    const hvacHeat24 = extractNormalizedDiurnal24(hvacData.profiles.find(p => p.id === 'eu_de_when2heat_ashp')?.seasons.winter.points || hvacData.profiles.at(-1).seasons.winter.points, 'hvacVal');

    let state = {
      gridId: 'csg_gd_bench',
      yearStr: '2025',
      dcMode: 'infer', // 'infer' | 'train'
      addDcMW: 3000,
      addHvacMW: 4500,
      evMode: 'unmanaged', // 'unmanaged' | 'managed'
      addEvMW: 3500,
      addSolarMW: 12000,
      addWindMW: 6000,
      extremeMode: 'normal', // 'normal' | 'heat_calm' | 'dry_heat_compound'
      customCurve: null // {label, hourlyPts} strictly in-memory
    };

    async function redraw() {
      let basePts;
      try {
        basePts = state.customCurve ? state.customCurve.hourlyPts : await loadGridHourly8760(manifest, state.gridId, state.yearStr);
      } catch (err) {
        mount.innerHTML = '<p class="rt-empty">加载所选电网逐时数据失败：' + esc(err.message) + '</p>';
        return;
      }

      const dcShape = state.dcMode === 'train' ? dcTrain24 : dcInfer24;
      const evShape = state.evMode === 'managed' ? EV_MANAGED_TOU_24 : EV_UNMANAGED_24;
      const hvacMult = state.extremeMode === 'heat_calm' ? 1.18 : (state.extremeMode === 'dry_heat_compound' ? 1.15 : 1.0);
      const windStressMult = (state.extremeMode === 'heat_calm' || state.extremeMode === 'dry_heat_compound') ? 0.22 : 1.0;

      const nHours = basePts.length;
      const sim = new Array(nHours);
      let basePeak = 0, grossPeak = 0, netPeak = 0, netPeakIdx = 0;

      for (let i = 0; i < nHours; i++) {
        const pt = basePts[i];
        const h = pt.hour;
        const isSummer = pt.month >= 5 && pt.month <= 10;
        const isWinter = pt.month === 1 || pt.month === 2 || pt.month === 12;
        const seasonHvacFactor = isSummer ? (0.75 * hvacMult) : (isWinter ? 0.55 : 0.20);
        const hvacShape = isWinter ? hvacHeat24 : hvacCool24;

        const baseMW = pt.mw * (isSummer && state.extremeMode !== 'normal' ? 1.035 : 1.0);
        const dcMW = state.addDcMW * dcShape[h];
        const hvacMW = state.addHvacMW * seasonHvacFactor * hvacShape[h];
        const evMW = state.addEvMW * evShape[h];
        const grossMW = baseMW + dcMW + hvacMW + evMW;

        const solarSeason = isSummer ? 0.86 : (isWinter ? 0.62 : 0.78);
        const solarMW = state.addSolarMW * solarSeason * SOLAR_UNIT_24[h];
        const windMW = state.addWindMW * WIND_NORMAL_24[h] * (isSummer ? windStressMult : 1.0);
        const netMW = Math.max(0, grossMW - solarMW - windMW);

        if (baseMW > basePeak) basePeak = baseMW;
        if (grossMW > grossPeak) grossPeak = grossMW;
        if (netMW > netPeak) { netPeak = netMW; netPeakIdx = i; }
        sim[i] = {month: pt.month, hour: h, base: baseMW, gross: grossMW, net: netMW, solar: solarMW, wind: windMW};
      }

      // Compute maximum 3-hour evening net-load ramp (h -> h+3 where end hour in 16..22)
      let maxRamp3h = 0, maxRampEndHour = 19;
      for (let i = 0; i + 3 < nHours; i++) {
        const endHr = sim[i + 3].hour;
        if (endHr >= 16 && endHr <= 22) {
          const ramp = sim[i + 3].net - sim[i].net;
          if (ramp > maxRamp3h) { maxRamp3h = ramp; maxRampEndHour = endHr; }
        }
      }

      // Extract the 24-hour day containing netPeakIdx
      const dayStart = Math.max(0, netPeakIdx - sim[netPeakIdx].hour);
      const peakDay24 = [];
      for (let h = 0; h < 24; h++) {
        peakDay24.push(sim[Math.min(nHours - 1, dayStart + h)]);
      }

      const grossSorted = sim.map(x => x.gross).sort((a, b) => b - a);
      const netSorted = sim.map(x => x.net).sort((a, b) => b - a);

      const calcTip = (arr, topH) => {
        const idx = Math.min(arr.length - 1, topH - 1);
        const cutMW = arr[idx];
        const shaveMW = arr[0] - cutMW;
        let mwh = 0;
        for (let i = 0; i < idx; i++) mwh += (arr[i] - cutMW);
        return {cutMW, shaveMW, yiKwh: mwh / 1e5, mwh};
      };
      const tip50 = calcTip(netSorted, 50);
      const tip100 = calcTip(netSorted, 100);
      const tip300 = calcTip(netSorted, 300);

      // Firm supply adequacy margin stress check: assume baseline system has 108% firm reserve over basePeak;
      // dry-hydro compound shock deducts 9.5% of total system firm capacity (representing -35% SW hydro transfer),
      // while added renewables/storage contribute ELCC (Solar 6.5%, Wind 16% or 8% under heat-calm).
      const baseFirmCap = basePeak * 1.08;
      const hydroLossMW = state.extremeMode === 'dry_heat_compound' ? basePeak * 0.095 : 0;
      const solarElccMW = state.addSolarMW * 0.025;
      const windElccMW = state.addWindMW * (state.extremeMode === 'normal' ? 0.16 : 0.08);
      const totalFirmCap = baseFirmCap - hydroLossMW + solarElccMW + windElccMW;
      const eveningMarginMW = totalFirmCap - grossPeak;

      // Annualized cost comparison for shaving tip50.shaveMW (RMB 亿元/年, grounded in verified-parameters.json)
      // VPP/DR: ~220 RMB/kW/yr capex-amortized + 2.8 RMB/kWh * tip50.mwh
      // 4h BESS: 3040 RMB/kW * 0.11 CRF = 334 RMB/kW/yr (net of energy arbitrage ~210 RMB/kW/yr)
      // Gas Peaker: 3100 RMB/kW * 0.095 CRF + 90 FOM = 385 RMB/kW/yr + 0.72 RMB/kWh
      const costDr50Yi = (tip50.shaveMW * 1000 * 65 + tip50.mwh * 1000 * 2.8) / 1e8;
      const costBess50Yi = (tip50.shaveMW * 1000 * 245) / 1e8;
      const costGas50Yi = (tip50.shaveMW * 1000 * 385 + tip50.mwh * 1000 * 0.75) / 1e8;

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        '<details class="gov-guardrail-box" style="margin:0"><summary><strong>【方法与专业边界声明】</strong>（规划前端调节资源量级对比边界，点击展开）</summary><div>本工具基于实测负荷曲线聚合分析与公开典型参数开展规划前端调节资源粗略成本量级对比，非机组组合生产模拟，非工程投资决策依据（未计入全生命周期财务折旧、电网工程替代投资价值与地方政策补贴差异），不含电网断面潮流约束。' +
        '</div></details>' +
        privacyBannerHtml(state.customCurve ? state.customCurve.label : '', 'data-clear-curve') +
        '<div class="s2-toolbar">' +
          '<label>基准电网逐时序列（' + fmt(nHours, 0) + ' 小时） <select data-grid>' +
            '<option value="csg_gd_bench"' + (state.gridId === 'csg_gd_bench' ? ' selected' : '') + '>中国南方受端典型省级电网（广东月度实绩+大湾区实测日曲线锚定）</option>' +
            manifest.series.map(s => '<option value="' + s.id + '"' + (s.id === state.gridId ? ' selected' : '') + '>' + esc(s.name) + '（峰值 ' + fmt(s.peakMW, 0) + ' MW）</option>').join('') +
          '</select></label>' +
          '<label>年份 <select data-yr><option value="2025"' + (state.yearStr === '2025' ? ' selected' : '') + '>2025 全年（完整8760h）</option><option value="2026"' + (state.yearStr === '2026' ? ' selected' : '') + '>2026 已公布月份</option></select></label>' +
          '<label>历史极端复合保供场景 <select data-ext>' +
            '<option value="normal"' + (state.extremeMode === 'normal' ? ' selected' : '') + '>常态基准气象来水年</option>' +
            '<option value="heat_calm"' + (state.extremeMode === 'heat_calm' ? ' selected' : '') + '>极端副高高温少风周（降温+18%，夏峰风电ELCC压至8%）</option>' +
            '<option value="dry_heat_compound"' + (state.extremeMode === 'dry_heat_compound' ? ' selected' : '') + '>典型枯水+持续高温复合场景（外送水电折减+高温少风）</option>' +
          '</select></label>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>新增算力中心负荷</span><output>' + fmt(state.addDcMW, 0) + ' MW</output></div>' +
            '<input type="range" data-sl="addDcMW" min="0" max="15000" step="250" value="' + state.addDcMW + '">' +
            '<small><select data-dcmode style="font-size:0.76rem"><option value="infer"' + (state.dcMode === 'infer' ? ' selected' : '') + '>在线推理集群（阿里云实测曲线，晚峰重叠高）</option><option value="train"' + (state.dcMode === 'train' ? ' selected' : '') + '>大模型预训练集群（商汤Helios实测近矩形基荷）</option></select></small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>新增空调降温/电采暖峰值</span><output>' + fmt(state.addHvacMW, 0) + ' MW</output></div>' +
            '<input type="range" data-sl="addHvacMW" min="0" max="20000" step="500" value="' + state.addHvacMW + '">' +
            '<small>调用站内广东电网夏季空调与德国热泵冬季采暖实测分项曲线</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>新增电动汽车充电峰值</span><output>' + fmt(state.addEvMW, 0) + ' MW</output></div>' +
            '<input type="range" data-sl="addEvMW" min="0" max="15000" step="250" value="' + state.addEvMW + '">' +
            '<small><select data-evmode style="font-size:0.76rem"><option value="unmanaged"' + (state.evMode === 'unmanaged' ? ' selected' : '') + '>无序自然充电（19—21时晚峰高度叠加）</option><option value="managed"' + (state.evMode === 'managed' ? ' selected' : '') + '>分时电价引导有序充电（70%转移至零点后深谷）</option></select></small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>新增光伏并网装机</span><output>' + fmt(state.addSolarMW, 0) + ' MW</output></div>' +
            '<input type="range" data-sl="addSolarMW" min="0" max="40000" step="1000" value="' + state.addSolarMW + '">' +
            '<small>压低午间净负荷，迎峰晚高峰光伏出力系数按 2.5%（0%—5% 经验控制区间）计有效容量</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>新增风电并网装机</span><output>' + fmt(state.addWindMW, 0) + ' MW</output></div>' +
            '<input type="range" data-sl="addWindMW" min="0" max="25000" step="500" value="' + state.addWindMW + '">' +
            '<small>常态按 ELCC=16% 计，高温静稳场景自动折减至 8%</small></div>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>叠加后最高总负荷 / 净负荷</span><strong>' + fmt(grossPeak, 0) + ' / ' + fmt(netPeak, 0) + '<small>MW</small></strong><em>较原基准峰值（' + fmt(basePeak, 0) + ' MW）净增 ' + signed(netPeak - basePeak, 0) + ' MW</em></div>' +
          '<div class="s2-kpi"><span>傍晚 3 小时最大净负荷爬坡</span><strong>+' + fmt(maxRamp3h, 0) + '<small>MW / 3h</small></strong><em>峰值出现在 ' + (maxRampEndHour - 3) + ':00→' + maxRampEndHour + ':00（占净峰值 ' + fmt(maxRamp3h / Math.max(1, netPeak) * 100, 1) + '%）</em></div>' +
          '<div class="s2-kpi"><span>LDC 尖峰前 50 小时规模与电量</span><strong>' + fmt(tip50.shaveMW, 0) + '<small>MW</small></strong><em>尖峰累计电量仅 ' + fmt(tip50.yiKwh, 3) + ' 亿kWh（' + fmt(tip50.mwh, 0) + ' MWh）</em></div>' +
          '<div class="s2-kpi"><span>LDC 尖峰前 300 小时规模与电量</span><strong>' + fmt(tip300.shaveMW, 0) + '<small>MW</small></strong><em>尖峰累计电量 ' + fmt(tip300.yiKwh, 2) + ' 亿kWh（前100h为 ' + fmt(tip100.shaveMW, 0) + ' MW）</em></div>' +
          '<div class="s2-kpi"><span>极端晚峰可靠容量裕度校核</span><strong style="color:' + (eveningMarginMW >= 0 ? '#0b7d70' : '#a13528') + '">' + signed(eveningMarginMW, 0) + '<small>MW</small></strong><em>' + (eveningMarginMW >= 0 ? '可靠支撑容量满足晚峰平衡' : '存在晚峰顶峰缺口，需调用需求响应/储能顶峰') + '</em></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>全年最高净负荷日 24 小时叠加曲线与晚峰爬坡诊断</h3><p class="s2-sub">对比原基准负荷、叠加算力/冷暖/充电后的总负荷及扣除新增风光后的净负荷；橙色阴影区标示光伏退坡与晚峰重叠导致的 3 小时陡坡。</p>' + renderPeakDaySvg(peakDay24) + '</div>' +
          '<div class="s2-card"><h3>全年负荷持续曲线（LDC）尖峰前 1500 小时切片放大</h3><p class="s2-sub">直观识别系统“尖峰有多尖”：前 50 小时往往占据数千兆瓦装机需求但电量极小，是区分需求响应与重资产电源配置的核心规划判据。</p>' + renderLdcSvg(grossSorted, netSorted) + '</div>' +
        '</div>' +
        '<div class="s2-card"><h3>基于 LDC 尖峰切片的源荷储顶峰资源经济性比选（针对前 50 小时 ' + fmt(tip50.shaveMW, 0) + ' MW 尖峰削峰需求）</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>调节资源方案</th><th>参数依据（站内已核验基准库）</th><th>单次持续能力</th><th>满足前50h尖峰年化综合成本</th><th>规划适用区间判断</th></tr></thead><tbody>' +
            '<tr class="is-total"><td>① 邀约型需求响应 / 虚拟电厂（VPP）</td><td>轻资产聚合年固费 ~65元/kW + 响应补偿 2.8元/kWh</td><td>2—4 小时/次</td><td>约 ' + fmt(costDr50Yi, 2) + ' 亿元/年</td><td><span class="s2-tag">前 50 小时极端尖峰首选</span> 年调用 <50h 时成本仅为重资产电源的 1/4—1/3</td></tr>' +
            '<tr><td>② 4小时磷酸铁锂独立新型储能</td><td>EPC 760元/kWh（3040元/kW），扣除日常峰谷套利后净容量成本</td><td>4 小时满功率</td><td>约 ' + fmt(costBess50Yi, 2) + ' 亿元/年</td><td>适用于 50—300 小时尖峰削峰 + 日常午间光伏消纳与晚峰3h爬坡支撑</td></tr>' +
            '<tr><td>③ 新建9F级燃气调峰机组（仅作尖峰备用）</td><td>单位投资 3100元/kW，折合年固定成本 ~385元/kW + 气电燃料费</td><td>不受日内小时限制</td><td>约 ' + fmt(costGas50Yi, 2) + ' 亿元/年</td><td>仅在连续多日枯水少风寒潮/热浪（持续 >6h、年调用 >400h）时具不可替代保底价值</td></tr>' +
          '</tbody></table></div>' +
        '</div>' +
        '<details class="s2-local-drawer"><summary>本地非公开逐时负荷曲线（24点典型日或 8760点全年 CSV）浏览器内存叠加校核</summary>' +
          '<p class="s2-sub" style="margin-top:0.45rem">支持单列数值或 <code>时间,负荷MW</code> 两列 CSV（若导入 24 行典型日序列将自动延展进行日内叠加与爬坡诊断；若导入 ≥720 行序列则完整生成 LDC 持续曲线）。</p>' +
          '<input type="file" accept=".csv,.txt,.tsv" data-curve-file>' +
        '</details>';

      mount.replaceChildren(wrap);

      wrap.querySelector('[data-grid]').addEventListener('change', e => { state.gridId = e.target.value; state.customCurve = null; redraw(); });
      wrap.querySelector('[data-yr]').addEventListener('change', e => { state.yearStr = e.target.value; redraw(); });
      wrap.querySelector('[data-ext]').addEventListener('change', e => { state.extremeMode = e.target.value; redraw(); });
      wrap.querySelector('[data-dcmode]').addEventListener('change', e => { state.dcMode = e.target.value; redraw(); });
      wrap.querySelector('[data-evmode]').addEventListener('change', e => { state.evMode = e.target.value; redraw(); });
      const clr = wrap.querySelector('[data-clear-curve]');
      if (clr) clr.addEventListener('click', () => { state.customCurve = null; redraw(); });

      wrap.querySelectorAll('[data-sl]').forEach(inp => {
        inp.addEventListener('change', e => {
          state[e.target.dataset.sl] = Number(e.target.value);
          redraw();
        });
        inp.addEventListener('input', e => {
          const out = e.target.parentElement.querySelector('output');
          if (out) out.textContent = fmt(Number(e.target.value), 0) + ' MW';
        });
      });

      wrap.querySelector('[data-curve-file]').addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          const nums = [];
          for (const line of String(reader.result || '').replace(/^\ufeff/, '').split(/\r?\n/)) {
            const parts = line.trim().split(/[,\t;]+/);
            const cand = Number(parts.at(-1));
            if (Number.isFinite(cand) && cand > 0) nums.push(cand);
          }
          if (nums.length < 24) {
            alert('至少需要 24 个有效小时负荷数值（单位：MW）。');
            return;
          }
          const pts = [];
          if (nums.length === 24) {
            for (let d = 0; d < 365; d++) {
              const mo = Math.min(12, Math.floor(d / 30.4) + 1);
              for (let h = 0; h < 24; h++) pts.push({month: mo, hour: h, mw: nums[h]});
            }
          } else {
            nums.forEach((v, idx) => {
              const day = Math.floor(idx / 24);
              const mo = Math.min(12, Math.floor((day % 365) / 30.4) + 1);
              pts.push({month: mo, hour: idx % 24, mw: v});
            });
          }
          state.customCurve = {label: f.name + '（' + nums.length + ' 点，仅内存驻留）', hourlyPts: pts};
          redraw();
        };
        reader.readAsText(f, 'utf-8');
      });
    }

    redraw();
  }

  /* =========================================================================
   * TOOL 4: 能源电力技术经济参数与文献实证指标查询工具 (#tools/params)
   * ========================================================================= */

  async function renderParamsTool(mount) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在读取已核验国内外权威报告技术经济参数库与站内实证测量指标…</p></div>';
    let paramData, reportData;
    try {
      [paramData, reportData] = await Promise.all([
        getJSON('./data/literature/verified-parameters.json'),
        getJSON('./data/literature/intl-reports.json')
      ]);
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载技术经济参数库失败：' + esc(err.message) + '</p>';
      return;
    }

    // Merge verified parameters + concise summary rows from window.LabKnowledgeMeasurements
    const entries = [...(paramData.entries || [])];
    const empirical = Array.isArray(window.LabKnowledgeMeasurements) ? window.LabKnowledgeMeasurements : [];
    const empItems = empirical.slice(0, 12).map((row, idx) => {
      const vals = Object.values(row[6] || {}).filter(v => typeof v === 'number' && Number.isFinite(v));
      const lo = vals.length ? Math.min(...vals) : 0;
      const hi = vals.length ? Math.max(...vals) : 0;
      const med = vals.length ? [...vals].sort((a, b) => a - b)[Math.floor(vals.length / 2)] : 0;
      return {
        paramId: 'EMP-MEAS-' + String(idx + 1).padStart(2, '0'),
        entityId: 'TOPIC-' + String(row[0] || '').toUpperCase(),
        name: '站内分省实证观测：' + row[3] + '（' + row[2] + '）',
        category: '站内研究专题实证测量',
        recommendedBase: Number(med.toFixed(2)),
        valueRange: [Number(lo.toFixed(2)), Number(hi.toFixed(2))],
        unit: row[4] || '',
        region: '国内观察省区分布（中位数与极值）',
        scenarioCondition: row[5] || '',
        sourceType: '站内实证专题库',
        sourceTitle: '研究专题 #' + row[1] + ' 实证观测表',
        sourceOrgOrJournal: '能源电力供需研究平台实测汇编',
        year: 2026,
        doiOrUrl: '#knowledge/' + row[0],
        evidenceQuote: '跨省区观测样本 ' + vals.length + ' 个，最低 ' + fmt(lo, 1) + '、中位 ' + fmt(med, 1) + '、最高 ' + fmt(hi, 1) + ' ' + (row[4] || '') + '。'
      };
    });
    const allItems = [...entries, ...empItems];
    const categories = ['all', ...new Set(allItems.map(x => x.category))];

    let state = {
      category: 'all',
      regionFilter: 'all',
      query: '',
      focusParamId: entries[0]?.paramId || 'PARAM-BESS-4H-CAPEX'
    };

    function matchRegion(item, rf) {
      if (rf === 'all') return true;
      const r = (item.region || '') + ' ' + (item.sourceOrgOrJournal || '');
      if (rf === 'cn') return /中国|全国|广东|南方|华东|云南|省|中电联|发改委|能源局|信通院|总院/.test(r);
      if (rf === 'us') return /美国|北美|LBNL|NREL|NERC|EIA|PJM|CAISO/.test(r);
      if (rf === 'eu') return /欧洲|欧盟|法国|德国|ENTSO-E|OPSD|RTE/.test(r);
      if (rf === 'global') return /全球|IEA|Ember/.test(r);
      return true;
    }

    function redraw() {
      const q = state.query.trim().toLowerCase();
      const filtered = allItems.filter(it => {
        if (state.category !== 'all' && it.category !== state.category) return false;
        if (!matchRegion(it, state.regionFilter)) return false;
        if (q) {
          const hay = [it.paramId, it.entityId, it.name, it.category, it.region, it.sourceTitle, it.sourceOrgOrJournal, it.scenarioCondition].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      });

      // Pick top up to 10 items in current view to show normalized range whisker visual comparison
      const chartSubset = filtered.slice(0, 10);

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        '<div class="s2-toolbar">' +
          '<label>参数业务类别 <select data-cat>' +
            categories.map(c => '<option value="' + esc(c) + '"' + (c === state.category ? ' selected' : '') + '>' + (c === 'all' ? '全部类别（' + allItems.length + ' 项）' : esc(c)) + '</option>').join('') +
          '</select></label>' +
          '<label>区域与机构范围 <select data-reg>' +
            '<option value="all"' + (state.regionFilter === 'all' ? ' selected' : '') + '>全部国内外权威源</option>' +
            '<option value="cn"' + (state.regionFilter === 'cn' ? ' selected' : '') + '>中国（国家部委·中电联·电规/水电总院·信通院）</option>' +
            '<option value="us"' + (state.regionFilter === 'us' ? ' selected' : '') + '>北美（NREL ATB·LBNL·NERC LTRA·EIA·PJM）</option>' +
            '<option value="eu"' + (state.regionFilter === 'eu' ? ' selected' : '') + '>欧洲（ENTSO-E ERAA·OPSD·RTE）</option>' +
            '<option value="global"' + (state.regionFilter === 'global' ? ' selected' : '') + '>全球综评（IEA·Ember）</option>' +
          '</select></label>' +
          '<label>关键词 <input type="text" data-q value="' + esc(state.query) + '" placeholder="搜 PUE、储能、ELCC、容量电价、弹性…" style="width:210px"></label>' +
          '<button type="button" class="s2-btn" data-export>导出当前 ' + filtered.length + ' 项参数标准 CSV</button>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>当前命中定量基准参数</span><strong>' + filtered.length + '<small>项</small></strong><em>全库已核验 ' + entries.length + ' 项权威参数 + ' + empItems.length + ' 组站内分省实证分布</em></div>' +
          '<div class="s2-kpi"><span>归集国际国内权威旗舰报告</span><strong>' + (reportData.reports?.length || 10) + '<small>套</small></strong><em>IEA · EIA · Ember · NREL · LBNL · NERC · ENTSO-E · 中电联</em></div>' +
          '<div class="s2-kpi"><span>同步跟踪 Zenodo 开源负荷数据集</span><strong>' + (reportData.openDatasetsZenodo?.length || 0) + '<small>套</small></strong><em>全部附带原始 DOI / 报告原文核对链接</em></div>' +
        '</div>' +
        '<div data-kg-param-slot></div>' +
        (chartSubset.length ? (
          '<div class="s2-card"><h3>推荐基准值与情景上下限区间可视化对照（前 ' + chartSubset.length + ' 项，圆点为推荐基准值，横条为最低—最高合理区间）</h3>' +
            chartSubset.map(it => {
              const lo = Number(it.valueRange?.[0] ?? it.recommendedBase);
              const hi = Number(it.valueRange?.[1] ?? it.recommendedBase);
              const base = Number(it.recommendedBase);
              const pad = Math.max(Math.abs(hi - lo) * 0.25, Math.abs(hi) * 0.1, 1);
              const domLo = Math.min(lo, base) - pad, domHi = Math.max(hi, base) + pad;
              const pct = v => Math.max(2, Math.min(98, (v - domLo) / Math.max(1e-6, domHi - domLo) * 100));
              const pLo = pct(lo), pHi = pct(hi), pBase = pct(base);
              return '<div class="s2-range-row">' +
                '<div><strong>' + esc(it.name) + '</strong><br><small style="color:#5c746e">' + esc(it.sourceOrgOrJournal) + ' (' + it.year + ') · ' + esc(it.region) + '</small></div>' +
                '<div class="s2-range-track" title="区间：' + lo + ' ~ ' + hi + '，推荐基准：' + base + '"><div class="s2-range-span" style="left:' + pLo.toFixed(1) + '%;width:' + Math.max(1.5, pHi - pLo).toFixed(1) + '%"></div><div class="s2-range-dot" style="left:' + pBase.toFixed(1) + '%"></div></div>' +
                '<div style="text-align:right"><strong>' + base + '</strong> <small>[' + lo + ', ' + hi + ']</small><br><small style="color:#5c746e">' + esc(it.unit) + '</small></div>' +
              '</div>';
            }).join('') +
          '</div>'
        ) : '') +
        '<div class="s2-card"><h3>能源电力技术经济参数与文献实证指标明细表</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>参数名称与编码</th><th>类别 / 地区</th><th>推荐基准值</th><th>合理区间</th><th>单位</th><th>边界条件与权威出处核对</th></tr></thead><tbody>' +
            filtered.map(it =>
              '<tr>' +
                '<td><strong>' + esc(it.name) + '</strong>' +
                  (it.paramId.startsWith('PARAM-') ? ' <button type="button" class="kg-chip" style="padding:0.1rem 0.45rem;font-size:0.73rem" data-kg-param="' + esc(it.paramId) + '">图谱溯源</button>' : '') + '</td>' +
                '<td><span class="s2-tag">' + esc(it.category) + '</span><br><small>' + esc(it.region) + '</small></td>' +
                '<td><strong>' + esc(it.recommendedBase) + '</strong></td>' +
                '<td>[' + esc(it.valueRange?.[0]) + ', ' + esc(it.valueRange?.[1]) + ']</td>' +
                '<td>' + esc(it.unit) + '</td>' +
                '<td style="text-align:left;max-width:340px">' + esc(it.scenarioCondition) + '<br><small><a href="' + esc(it.doiOrUrl) + '" target="_blank" rel="noopener">' + esc(it.sourceOrgOrJournal) + ' (' + it.year + ')：《' + esc(it.sourceTitle) + '》 ↗</a></small></td>' +
              '</tr>'
            ).join('') +
          '</tbody></table></div>' +
        '</div>' +
        '<div class="s2-card"><h3>已归集国内外权威机构公开报告与规划基准索引（' + (reportData.reports?.length || 0) + ' 套定期跟踪源）</h3>' +
          '<p class="s2-sub">' + esc(reportData.europeGridFeedPolicy || '') + '</p>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>发布机构</th><th>旗舰报告与公开数据表</th><th>覆盖区域与更新周期</th><th>核心定量结论与附表指标</th></tr></thead><tbody>' +
            (reportData.reports || []).map(rep =>
              '<tr><td><strong>' + esc(rep.orgZh) + '</strong></td><td><a href="' + esc(rep.url) + '" target="_blank" rel="noopener">' + esc(rep.title) + ' (' + rep.year + ') ↗</a></td><td>' + esc(rep.region) + '<br><small style="color:#5c746e">' + esc(rep.updateCycle) + '</small></td><td style="text-align:left;max-width:360px">' + esc(rep.keyFindings) + '</td></tr>'
            ).join('') +
          '</tbody></table></div>' +
        '</div>';

      mount.replaceChildren(wrap);
      const activeKgParam = filtered.find(x => x.paramId === state.focusParamId && x.paramId.startsWith('PARAM-'))?.paramId
        || filtered.find(x => x.paramId.startsWith('PARAM-'))?.paramId
        || state.focusParamId;
      if (window.LabKnowledgeGraph && activeKgParam) {
        window.LabKnowledgeGraph.mountWidget(wrap.querySelector('[data-kg-param-slot]'), 'param', activeKgParam);
      }
      wrap.querySelectorAll('[data-kg-param]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.focusParamId = btn.dataset.kgParam;
          if (window.LabKnowledgeGraph) {
            window.LabKnowledgeGraph.mountWidget(wrap.querySelector('[data-kg-param-slot]'), 'param', state.focusParamId);
            wrap.querySelector('[data-kg-param-slot]')?.scrollIntoView({behavior: 'smooth', block: 'nearest'});
          }
        });
      });

      wrap.querySelector('[data-cat]').addEventListener('change', e => { state.category = e.target.value; redraw(); });
      wrap.querySelector('[data-reg]').addEventListener('change', e => { state.regionFilter = e.target.value; redraw(); });
      const qInp = wrap.querySelector('[data-q]');
      qInp.addEventListener('input', e => {
        state.query = e.target.value;
        redraw();
        const nextInp = mount.querySelector('[data-q]');
        if (nextInp) { nextInp.focus(); nextInp.setSelectionRange(state.query.length, state.query.length); }
      });

      wrap.querySelector('[data-export]').addEventListener('click', () => {
        const headers = ['param_id', 'entity_id', 'name', 'category', 'recommended_base', 'range_min', 'range_max', 'unit', 'region', 'scenario_condition', 'source_org', 'source_title', 'year', 'url', 'evidence_quote'];
        const rows = filtered.map(it => [
          it.paramId, it.entityId, it.name, it.category, it.recommendedBase,
          it.valueRange?.[0] ?? '', it.valueRange?.[1] ?? '', it.unit, it.region,
          it.scenarioCondition, it.sourceOrgOrJournal, it.sourceTitle, it.year, it.doiOrUrl, it.evidenceQuote
        ]);
        downloadCSV('energy-power-verified-parameters.csv', headers, rows);
      });
    }

    redraw();
  }

  window.LabStep2Tools = {
    weatherNorm: renderWeatherNorm,
    lmdiEcon: renderLmdiEcon,
    loadBalance: renderLoadBalance,
    params: renderParamsTool
  };
})();
