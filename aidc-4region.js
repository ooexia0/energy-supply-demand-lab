(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
  const signed = (v, d = 1) => Number.isFinite(Number(v)) ? (Number(v) >= 0 ? '+' : '−') + fmt(Math.abs(Number(v)), d) : '—';

  let dataPromise = null;
  function loadAidcData() {
    if (!dataPromise) {
      dataPromise = fetch('./data/forecast/aidc-4region-2028-2040.json')
        .then(r => {
          if (!r.ok) throw new Error('aidc-4region-2028-2040.json HTTP ' + r.status);
          return r.json();
        })
        .catch(err => {
          dataPromise = null;
          throw err;
        });
    }
    return dataPromise;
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

  const MILESTONES = [2025, 2028, 2030, 2035, 2040];
  const FORECAST_HORIZONS = [2028, 2030, 2035, 2040];

  // Piecewise linear / smooth interpolation across anchor years {2025, 2028, 2030, 2035, 2040}
  function interpAnchors(anchorMap, yr) {
    const knots = [2025, 2028, 2030, 2035, 2040];
    if (yr <= 2025) return Number(anchorMap['2025']);
    if (yr >= 2040) return Number(anchorMap['2040']);
    for (let i = 0; i < knots.length - 1; i++) {
      const y0 = knots[i], y1 = knots[i + 1];
      if (yr >= y0 && yr <= y1) {
        const t = (yr - y0) / (y1 - y0);
        return Number(anchorMap[String(y0)]) * (1 - t) + Number(anchorMap[String(y1)]) * t;
      }
    }
    return Number(anchorMap['2030']);
  }

  /**
   * Bottom-up physical & grid-constraint trajectory builder (2020..2040) for an economy.
   * Honors custom interactive physical sliders when `customAdjust` is passed.
   */
  function buildEconomyTrajectory(econ, scenKey, metaAnchors, opts = {}) {
    const sc = econ.scenarios[scenKey] || econ.scenarios.baseline;
    const euScale = (econ.id === 'EU' && opts.euBoundary === 'eu27') ? (econ.eu27ScaleFactor || 0.77) : 1.0;
    const natMap = (econ.id === 'EU' && opts.euBoundary === 'eu27') ? econ.eu27TotalDemandTWh : econ.nationalTotalDemandTWh;

    const uConv = metaAnchors.convUtilHours || 5600;
    const uTrain = metaAnchors.aiTrainUtilHours || 7750;
    const uInfer = metaAnchors.aiInferUtilHours || 6400;
    const cConv = metaAnchors.peakCoincidenceConv || 0.86;
    const cTrain = metaAnchors.peakCoincidenceTrain || 0.95;
    const cInfer = metaAnchors.peakCoincidenceInfer || 0.90;
    const summerPueAdd = metaAnchors.summerCoolingPueAdder || 0.07;

    const base25TWh = econ.historicalDcTWh['2025'] * euScale;
    const tAnchors = {
      '2025': base25TWh,
      '2028': sc.targetTotalTWh['2028'] * euScale,
      '2030': sc.targetTotalTWh['2030'] * euScale,
      '2035': sc.targetTotalTWh['2035'] * euScale,
      '2040': sc.targetTotalTWh['2040'] * euScale
    };
    const pueAnchors = {'2025': econ.base2025Physical.fleetPue, ...sc.fleetPue};
    const b25p = econ.base2025Physical;
    const base25AiShare = ((b25p.aiTrainItGW + b25p.aiInferItGW) / Math.max(0.01, b25p.convItGW + b25p.aiTrainItGW + b25p.aiInferItGW)) * 100;
    const base25InferShare = (b25p.aiInferItGW / Math.max(0.01, b25p.aiTrainItGW + b25p.aiInferItGW)) * 100;
    const aiShareAnchors = {'2025': base25AiShare, ...sc.aiShareOfItPct};
    const inferShareAnchors = {'2025': base25InferShare, ...sc.inferShareOfAiPct};
    const btmAnchors = {'2025': b25p.btmSelfSupplySharePct, ...sc.btmSelfSupplySharePct};
    const natAnchors = {
      '2025': natMap['2025'], '2028': natMap['2028'], '2030': natMap['2030'], '2035': natMap['2035'], '2040': natMap['2040']
    };

    // Apply interactive physical overrides on single-country mode
    const itScaleMult = opts.itScaleMult ?? 1.0;
    const gridRealizationRatio = (opts.gridRealizationPct ?? sc.gridRealizationPct) / Math.max(1, sc.gridRealizationPct);
    const pueDelta2035 = opts.pueDelta2035 ?? 0.0; // e.g., -0.06 .. +0.10
    const aiShareDelta = opts.aiShareDeltaPct ?? 0.0;
    const btmDelta = opts.btmDeltaPct ?? 0.0;

    const history20_25 = [];
    for (let yr = 2020; yr <= 2025; yr++) {
      const valTWh = (econ.historicalDcTWh[String(yr)] || 0) * euScale;
      const natTWh = natMap[String(yr)] || natMap['2025'];
      history20_25.push({year: yr, totalTWh: valTWh, natDemandTWh: natTWh, shareOfNatPct: (valTWh / natTWh) * 100});
    }

    const years = [];
    for (let yr = 2025; yr <= 2040; yr++) {
      const prog = (yr - 2025) / 15.0;
      const baseTargetTWh = interpAnchors(tAnchors, yr);
      const basePue = interpAnchors(pueAnchors, yr);
      const effPue = yr === 2025 ? basePue : Math.max(1.10, Math.min(1.55, basePue + pueDelta2035 * Math.min(1.15, (yr - 2025) / 10.0)));
      const aiShare = Math.max(15, Math.min(95, interpAnchors(aiShareAnchors, yr) + (yr > 2025 ? aiShareDelta * Math.min(1, (yr - 2025) / 8.0) : 0)));
      const inferShare = Math.max(25, Math.min(92, interpAnchors(inferShareAnchors, yr)));
      const btmShare = Math.max(0, Math.min(65, interpAnchors(btmAnchors, yr) + (yr > 2025 ? btmDelta * Math.min(1.1, (yr - 2025) / 10.0) : 0)));
      const natTWh = interpAnchors(natAnchors, yr);

      // Base IT electricity before PUE = baseTargetTWh / basePue
      // Incremental IT growth after 2025 scales by itScaleMult * gridRealizationRatio
      const baseItTWh25 = base25TWh / pueAnchors['2025'];
      const rawItTWh = baseTargetTWh / basePue;
      const incItTWh = Math.max(0, rawItTWh - baseItTWh25) * (yr === 2025 ? 1.0 : (itScaleMult * gridRealizationRatio));
      const adjItTotalTWh = yr === 2025 ? baseItTWh25 : (baseItTWh25 * (1 - 0.12 * prog) + incItTWh + baseItTWh25 * 0.12 * prog);
      const totalDcTWh = yr === 2025 ? base25TWh : adjItTotalTWh * effPue;
      const coolingAndInfraOverheadTWh = Math.max(0, totalDcTWh - adjItTotalTWh);

      // Split IT energy & active rack capacity (GW) across Conventional, AI Training, AI Inference
      const convShare = (100 - aiShare) / 100.0;
      const trainShare = (aiShare / 100.0) * ((100 - inferShare) / 100.0);
      const infShare = (aiShare / 100.0) * (inferShare / 100.0);

      // Weighted utilization hours per GW of IT capacity
      const weightedUtilH = convShare * uConv + trainShare * uTrain + infShare * uInfer;
      // 1 GW * 1000 h = 1 TWh -> Total IT GW = adjItTotalTWh * 1000 / weightedUtilH
      const totalItGW = (adjItTotalTWh * 1000.0) / Math.max(3000, weightedUtilH);
      const convItGW = totalItGW * convShare;
      const trainItGW = totalItGW * trainShare;
      const inferItGW = totalItGW * infShare;

      const convItTWh = (convItGW * uConv) / 1000.0;
      const trainItTWh = (trainItGW * uTrain) / 1000.0;
      const inferItTWh = (inferItGW * uInfer) / 1000.0;

      // Peak facility electrical load during summer/winter system peak (GW):
      // Coincident IT power * summer peak PUE (effPue + summerPueAdd)
      const coincidentItGW = convItGW * cConv + trainItGW * cTrain + inferItGW * cInfer;
      const totalPeakLoadGW = coincidentItGW * (effPue + summerPueAdd);
      const btmPeakLoadGW = totalPeakLoadGW * (btmShare / 100.0);
      const gridDispatchPeakGW = Math.max(0, totalPeakLoadGW - btmPeakLoadGW);

      const natIncFrom2025 = Math.max(1.0, natTWh - natAnchors['2025']);
      const dcIncFrom2025 = Math.max(0.0, totalDcTWh - base25TWh);
      const contribToNatGrowthPct = yr === 2025 ? 0.0 : Math.min(100.0, (dcIncFrom2025 / natIncFrom2025) * 100.0);

      years.push({
        year: yr,
        totalTWh: totalDcTWh,
        itTotalTWh: adjItTotalTWh,
        convItTWh,
        trainItTWh,
        inferItTWh,
        pueOverheadTWh: coolingAndInfraOverheadTWh,
        fleetPue: effPue,
        totalItGW,
        convItGW,
        trainItGW,
        inferItGW,
        totalPeakLoadGW,
        gridDispatchPeakGW,
        btmPeakLoadGW,
        btmSharePct: btmShare,
        natDemandTWh: natTWh,
        shareOfNatPct: (totalDcTWh / Math.max(1, natTWh)) * 100.0,
        contribToNatGrowthPct
      });
    }

    const byYear = Object.fromEntries(years.map(x => [x.year, x]));
    return {history20_25, years, byYear, euScale};
  }

  function renderAllRegionsLinesSvg(trajs, economies, unitMult, unitName) {
    const W = 620, H = 255, L = 58, R = 22, T = 18, B = 34;
    const allSeries = economies.map(ec => {
      const tr = trajs[ec.id];
      const histPre25 = tr.history20_25.filter(x => x.year < 2025).map(x => ({year: x.year, val: x.totalTWh * unitMult}));
      const fut = tr.years.map(x => ({year: x.year, val: x.totalTWh * unitMult}));
      return {ec, pts: [...histPre25, ...fut]};
    });
    const maxV = Math.max(50, ...allSeries.flatMap(s => s.pts.map(p => p.val)));
    const hi = Math.ceil(maxV * 1.08);
    const X = yr => L + (W - L - R) * (yr - 2020) / 20.0;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = hi * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }

    [2020, 2025, 2028, 2030, 2035, 2040].forEach(yr => {
      const isFocus = FORECAST_HORIZONS.includes(yr);
      svg += '<line x1="' + X(yr).toFixed(1) + '" y1="' + T + '" x2="' + X(yr).toFixed(1) + '" y2="' + (H - B) + '" stroke="' + (isFocus ? '#b8ccc5' : '#e2eae7') + '" stroke-dasharray="' + (yr === 2025 ? '2 2' : '4 3') + '"/>' +
        '<text x="' + X(yr).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" font-weight="' + (isFocus ? '700' : '400') + '" fill="' + (isFocus ? '#0f3830' : '#526b65') + '">' + yr + '</text>';
    });

    allSeries.forEach(({ec, pts}) => {
      const histPts = pts.filter(p => p.year <= 2025);
      const fcPts = pts.filter(p => p.year >= 2025);
      const mkP = arr => arr.map((p, i) => (i ? 'L' : 'M') + X(p.year).toFixed(1) + ' ' + Y(p.val).toFixed(1)).join(' ');
      svg += '<path d="' + mkP(histPts) + '" fill="none" stroke="' + ec.color + '" stroke-width="2.2" opacity="0.72"/>';
      svg += '<path d="' + mkP(fcPts) + '" fill="none" stroke="' + ec.color + '" stroke-width="2.7"/>';
      MILESTONES.forEach(myr => {
        const pt = pts.find(x => x.year === myr);
        if (pt) {
          svg += '<circle cx="' + X(myr).toFixed(1) + '" cy="' + Y(pt.val).toFixed(1) + '" r="3.6" fill="' + ec.color + '" stroke="#fff" stroke-width="1.2"><title>' + esc(ec.name + ' ' + myr + '年：' + fmt(pt.val, 1) + ' ' + unitName) + '</title></circle>';
        }
      });
    });

    return '<div class="s2-legend">' + economies.map(ec => '<span><i style="background:' + ec.color + '"></i>' + esc(ec.name) + '</span>').join('') + '<span><em>竖线标示 2025基期与 2028 · 2030 · 2035 · 2040 四个目标水平年</em></span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="中美日欧2020至2040年算力用电需求演进对比">' + svg + '</svg>';
  }

  function renderAllRegionsMilestoneBarsSvg(trajs, economies, unitMult, unitName) {
    const W = 620, H = 255, L = 56, R = 16, T = 20, B = 36;
    const vals = economies.flatMap(ec => MILESTONES.map(yr => trajs[ec.id].byYear[yr].totalTWh * unitMult));
    const hi = Math.ceil(Math.max(50, ...vals) * 1.12);
    const Y = v => T + (H - T - B) * (hi - v) / hi;
    const y0 = Y(0);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = hi * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }

    const groupSlot = (W - L - R) / MILESTONES.length;
    const barW = Math.min(20, (groupSlot - 18) / economies.length);

    MILESTONES.forEach((yr, gi) => {
      const gStart = L + gi * groupSlot + 9;
      economies.forEach((ec, bi) => {
        const rec = trajs[ec.id].byYear[yr];
        const v = rec.totalTWh * unitMult;
        const bx = gStart + bi * (barW + 2);
        const by = Y(v);
        svg += '<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + Math.max(1.5, y0 - by).toFixed(1) + '" fill="' + ec.color + '" rx="1.8"><title>' +
          esc(ec.name + ' ' + yr + '年：' + fmt(v, 1) + ' ' + unitName + '（占该国总用电 ' + fmt(rec.shareOfNatPct, 2) + '%，算力峰值负荷 ' + fmt(rec.totalPeakLoadGW, 1) + ' GW）') + '</title></rect>';
      });
      const gCenter = L + (gi + 0.5) * groupSlot;
      svg += '<text x="' + gCenter.toFixed(1) + '" y="' + (H - 11) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#173b34">' + yr + (yr === 2025 ? '基期' : '年') + '</text>';
    });

    return '<div class="s2-legend">' + economies.map(ec => '<span><i style="background:' + ec.color + '"></i>' + esc(ec.name) + '（悬停查看占本国总用电%）</span>').join('') + '</div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025与2028、2030、2035、2040水平年四国算力用电量分组对比">' + svg + '</svg>';
  }

  function renderSingleCountryOverlaySvg(econ, activeTraj, presetTrajs, benchmarks, unitMult, unitName, euBoundary) {
    const W = 620, H = 255, L = 58, R = 22, T = 18, B = 34;
    const histPts = activeTraj.history20_25.filter(x => x.year < 2025).map(x => ({year: x.year, val: x.totalTWh * unitMult}));
    const actPts = activeTraj.years.map(x => ({year: x.year, val: x.totalTWh * unitMult}));
    const lowPts = presetTrajs.conservative.years.map(x => ({year: x.year, val: x.totalTWh * unitMult}));
    const highPts = presetTrajs.high_ai.years.map(x => ({year: x.year, val: x.totalTWh * unitMult}));

    // Collect benchmark scatter points
    const bmDots = [];
    const bmColors = ['#c27716', '#8a4baf', '#b03a2e', '#1f618d', '#2e7d32'];
    benchmarks.forEach((bm, idx) => {
      const scale = (econ.id === 'EU')
        ? (euBoundary === 'eu27' ? (bm.isEu27Only ? 1.0 : (econ.eu27ScaleFactor || 0.77)) : (bm.isEu27Only ? 1.0 / (econ.eu27ScaleFactor || 0.77) : 1.0))
        : 1.0;
      for (const hyr of [2025, 2028, 2030, 2035, 2040]) {
        const raw = bm.horizonsTWh?.[String(hyr)];
        if (raw !== null && raw !== undefined && Number.isFinite(Number(raw))) {
          bmDots.push({
            yr: hyr,
            val: Number(raw) * scale * unitMult,
            inst: bm.institution,
            color: bmColors[idx % bmColors.length],
            rangeNote: bm.horizonsRangeLabel?.[String(hyr)] || ''
          });
        }
      }
    });

    const allVals = [
      ...histPts.map(p => p.val),
      ...actPts.map(p => p.val),
      ...lowPts.map(p => p.val),
      ...highPts.map(p => p.val),
      ...bmDots.map(d => d.val)
    ];
    const hi = Math.ceil(Math.max(20, ...allVals) * 1.10);
    const X = yr => L + (W - L - R) * (yr - 2020) / 20.0;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = hi * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }
    [2020, 2025, 2028, 2030, 2035, 2040].forEach(yr => {
      const isFocus = FORECAST_HORIZONS.includes(yr);
      svg += '<line x1="' + X(yr).toFixed(1) + '" y1="' + T + '" x2="' + X(yr).toFixed(1) + '" y2="' + (H - B) + '" stroke="' + (isFocus ? '#b8ccc5' : '#e4ece9') + '" stroke-dasharray="4 3"/>' +
        '<text x="' + X(yr).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" font-weight="' + (isFocus ? '700' : '400') + '" fill="' + (isFocus ? '#0f3830' : '#526b65') + '">' + yr + '</text>';
    });

    // Fan between conservative and high_ai presets
    const fanTop = highPts.map(p => X(p.year).toFixed(1) + ',' + Y(p.val).toFixed(1));
    const fanBot = [...lowPts].reverse().map(p => X(p.year).toFixed(1) + ',' + Y(p.val).toFixed(1));
    svg += '<polygon points="' + [...fanTop, ...fanBot].join(' ') + '" fill="' + econ.color + '" fill-opacity="0.12"/>';

    const mkP = arr => arr.map((p, i) => (i ? 'L' : 'M') + X(p.year).toFixed(1) + ' ' + Y(p.val).toFixed(1)).join(' ');
    svg += '<path d="' + mkP([...histPts, actPts[0]]) + '" fill="none" stroke="#607d75" stroke-width="2.2"/>';
    svg += '<path d="' + mkP(lowPts) + '" fill="none" stroke="#8fa69f" stroke-width="1.3" stroke-dasharray="3 3"/>';
    svg += '<path d="' + mkP(highPts) + '" fill="none" stroke="#3f6e9e" stroke-width="1.3" stroke-dasharray="3 3"/>';
    svg += '<path d="' + mkP(actPts) + '" fill="none" stroke="' + econ.color + '" stroke-width="2.9"/>';

    MILESTONES.forEach(yr => {
      const pt = actPts.find(p => p.year === yr);
      if (pt) {
        svg += '<circle cx="' + X(yr).toFixed(1) + '" cy="' + Y(pt.val).toFixed(1) + '" r="3.8" fill="' + econ.color + '" stroke="#fff" stroke-width="1.2"><title>' + esc('本模型当前设定 ' + yr + '年：' + fmt(pt.val, 1) + ' ' + unitName) + '</title></circle>';
      }
    });

    // Plot institution benchmark diamonds (slightly jittered horizontally if multiple share same year)
    const countByYr = {};
    bmDots.forEach(d => {
      const k = d.yr;
      const seq = countByYr[k] || 0;
      countByYr[k] = seq + 1;
      const jx = X(d.yr) + (seq - 1.2) * 3.2;
      const jy = Y(d.val);
      svg += '<polygon points="' + jx.toFixed(1) + ',' + (jy - 4.8).toFixed(1) + ' ' + (jx + 4.8).toFixed(1) + ',' + jy.toFixed(1) + ' ' + jx.toFixed(1) + ',' + (jy + 4.8).toFixed(1) + ' ' + (jx - 4.8).toFixed(1) + ',' + jy.toFixed(1) + '" fill="' + d.color + '" stroke="#fff" stroke-width="1.1"><title>' +
        esc('【对标机构】' + d.inst + ' (' + d.yr + '年)：' + fmt(d.val, 1) + ' ' + unitName + (d.rangeNote ? ' | ' + d.rangeNote : '')) + '</title></polygon>';
    });

    return '<div class="s2-legend"><span><i style="background:' + econ.color + '"></i>本模型推演轨迹（2020—2040）</span><span><i style="background:#9dc2b8"></i>保守—高算力情景扇区</span><span><i style="background:#c27716"></i>◆ 各国政府/电网/权威智库预测锚点（悬停看机构明细）</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(econ.name + '算力用电预测与国际权威机构比对图') + '">' + svg + '</svg>';
  }

  function renderSingleCountryWorkloadStackSvg(activeTraj, unitMult, unitName) {
    const W = 620, H = 255, L = 56, R = 18, T = 20, B = 36;
    const rows = MILESTONES.map(yr => activeTraj.byYear[yr]);
    const hi = Math.ceil(Math.max(15, ...rows.map(r => r.totalTWh * unitMult)) * 1.12);
    const Y = v => T + (H - T - B) * (hi - v) / hi;

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = hi * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }

    const slot = (W - L - R) / rows.length;
    const bw = Math.min(54, slot * 0.52);
    const layers = [
      {key: 'convItTWh', label: '传统通用云与企业IT', color: '#7b968e'},
      {key: 'trainItTWh', label: 'AI大模型预训练IT', color: '#1b4d70'},
      {key: 'inferItTWh', label: 'AI在线推理与智能体IT', color: '#0b7d70'},
      {key: 'pueOverheadTWh', label: '机房制冷与供配电损耗 (PUE开销)', color: '#d97724'}
    ];

    rows.forEach((r, idx) => {
      const cx = L + (idx + 0.5) * slot;
      let acc = 0;
      layers.forEach(ly => {
        const val = r[ly.key] * unitMult;
        const yTop = Y(acc + val);
        const yBot = Y(acc);
        svg += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(0.8, yBot - yTop).toFixed(1) + '" fill="' + ly.color + '"><title>' +
          esc(r.year + '年 ' + ly.label + '：' + fmt(val, 1) + ' ' + unitName) + '</title></rect>';
        acc += val;
      });
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (Y(acc) - 6).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#13332c">' + fmt(acc, 1) + '</text>';
      svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 11) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#173b34">' + r.year + ' (PUE ' + fmt(r.fleetPue, 2) + ')</text>';
    });

    return '<div class="s2-legend">' + layers.map(l => '<span><i style="background:' + l.color + '"></i>' + esc(l.label) + '</span>').join('') + '</div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025至2040四个水平年算力负载物理构成与PUE制冷损耗拆解">' + svg + '</svg>';
  }

  async function render(mount) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在加载中、美、日、欧（2028 · 2030 · 2035 · 2040）算力用电物理预测底表与 19 套国际政府/智库权威对标库…</p></div>';
    let dataset;
    try {
      dataset = await loadAidcData();
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载中美日欧算力预测基准库失败：' + esc(err.message) + '</p>';
      return;
    }

    const economies = dataset.economies || [];
    const benchmarks = dataset.institutionBenchmarks || [];
    const metaAnchors = dataset.methodologySummary?.meteredParameterAnchors || {};

    let state = {
      viewRegion: 'ALL', // 'ALL' | 'CN' | 'US' | 'JP' | 'EU'
      scenKey: 'baseline', // 'conservative' | 'baseline' | 'high_ai'
      unitMode: 'TWh', // 'TWh' | 'YiKWh'
      euBoundary: 'wider_europe', // 'wider_europe' | 'eu27'
      bmFilter: 'ALL',
      // Custom physical overrides for single-country deep-dive
      itScaleMult: 1.00,
      gridRealizationPct: null,
      pueDelta2035: 0.00,
      aiShareDeltaPct: 0.0,
      btmDeltaPct: 0.0
    };

    function resetCustomOverrides() {
      state.itScaleMult = 1.00;
      state.gridRealizationPct = null;
      state.pueDelta2035 = 0.00;
      state.aiShareDeltaPct = 0.0;
      state.btmDeltaPct = 0.0;
    }

    function redraw() {
      const unitMult = state.unitMode === 'YiKWh' ? 10.0 : 1.0;
      const unitName = state.unitMode === 'YiKWh' ? '亿千瓦时' : 'TWh';
      const capMult = state.unitMode === 'YiKWh' ? 100.0 : 1.0;
      const capUnit = state.unitMode === 'YiKWh' ? '万千瓦' : 'GW';

      // Build trajectories for all 4 economies
      const trajs = {};
      economies.forEach(ec => {
        const isCurrentSingle = state.viewRegion === ec.id;
        trajs[ec.id] = buildEconomyTrajectory(ec, state.scenKey, metaAnchors, {
          euBoundary: state.euBoundary,
          itScaleMult: isCurrentSingle ? state.itScaleMult : 1.0,
          gridRealizationPct: isCurrentSingle && state.gridRealizationPct !== null ? state.gridRealizationPct : undefined,
          pueDelta2035: isCurrentSingle ? state.pueDelta2035 : 0.0,
          aiShareDeltaPct: isCurrentSingle ? state.aiShareDeltaPct : 0.0,
          btmDeltaPct: isCurrentSingle ? state.btmDeltaPct : 0.0
        });
      });

      const sum4 = yr => economies.reduce((s, ec) => s + trajs[ec.id].byYear[yr].totalTWh, 0);
      const sum4Peak = yr => economies.reduce((s, ec) => s + trajs[ec.id].byYear[yr].totalPeakLoadGW, 0);
      const sum4Btm = yr => economies.reduce((s, ec) => s + trajs[ec.id].byYear[yr].btmPeakLoadGW, 0);

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';

      const topControlsHtml =
        '<details class="gov-guardrail-box" style="margin:0"><summary><strong>【跨国口径对齐与物理约束建模原则】</strong>（统一剥离基站与加密货币耗电，点击展开详情）</summary><div>' +
          '① 四国基期均已<strong>统一剥离移动通信基站耗电与独立加密货币挖矿耗电</strong>，对齐至“通用云与企业级 IDC + AI 智算中心”可比口径（中国 2025 实绩 <code>170 TWh = 1,700 亿kWh</code> 与中长期电力电量需求情景预测模型 100% 衔接一致；美国锚定 DOE/LBNL <code>176 TWh</code>；日本锚定 OCCTO 法定新增登记还原全口径；欧洲支持泛欧与欧盟 EU-27 切换）；' +
          '② 物理链路按<strong>“传统云 / AI训练（88.5%负荷率）/ AI推理（73.0%负荷率）IT功率 × 液冷驱动动态 PUE × 电网并网排队兑现率”</strong>逐年推演至 <strong>2028 · 2030 · 2035 · 2040</strong> 四个水平年，并同步比对 19 套国内外政府、电网与智库预测（原报告未单列年份一律如实标“未单列”）。' +
        '</div></details>' +
        '<div class="s2-subtabs" role="group" aria-label="选择经济体视角">' +
          '<button type="button" data-vreg="ALL" aria-pressed="' + (state.viewRegion === 'ALL') + '">中美日欧四国同屏总览</button>' +
          economies.map(ec => '<button type="button" data-vreg="' + ec.id + '" aria-pressed="' + (state.viewRegion === ec.id) + '">' + esc(ec.name) + '（' + ec.id + '）深度推演与机构比对</button>').join('') +
        '</div>' +
        '<div class="s2-toolbar">' +
          '<label>基准情景 <select data-scen>' +
            '<option value="conservative"' + (state.scenKey === 'conservative' ? ' selected' : '') + '>保守情景（芯片高能效突破 / 局部电网并网受限）</option>' +
            '<option value="baseline"' + (state.scenKey === 'baseline' ? ' selected' : '') + '>规划基准情景（对齐各国电网规划与主流中枢）</option>' +
            '<option value="high_ai"' + (state.scenKey === 'high_ai' ? ' selected' : '') + '>高算力情景（AI智能体推理全面普及 + 表后电源扩容）</option>' +
          '</select></label>' +
          '<label>电量与负荷单位 <select data-unit>' +
            '<option value="TWh"' + (state.unitMode === 'TWh' ? ' selected' : '') + '>国际通用：TWh（太瓦时）与 GW（吉瓦）</option>' +
            '<option value="YiKWh"' + (state.unitMode === 'YiKWh' ? ' selected' : '') + '>国内规划常用：亿千瓦时 与 万千瓦（1 TWh=10亿kWh）</option>' +
          '</select></label>' +
          '<label>欧洲地理统计边界 <select data-eub>' +
            '<option value="wider_europe"' + (state.euBoundary === 'wider_europe' ? ' selected' : '') + '>泛欧可比口径（EU-27 + 英国 + 挪威 + 瑞士，含伦敦/北欧枢纽）</option>' +
            '<option value="eu27"' + (state.euBoundary === 'eu27' ? ' selected' : '') + '>严格欧盟 27 国口径（EU-27，对齐欧盟 JRC135926 立法口径）</option>' +
          '</select></label>' +
          '<button type="button" class="s2-btn" data-export-aidc>导出 2028/2030/2035/2040 预测与机构对标 CSV</button>' +
          '<a href="#briefs/SPECIAL-AIDC-2028-2040" class="s2-btn is-ghost" style="text-decoration:none">白底 A4 专报 ↗</a><a href="#tools/leap-forecast" class="s2-btn" style="text-decoration:none">同步至终端部门能源需求预测（LEAP） ↗</a>' +
        '</div>';

      if (window.LabToolBus && trajs.CN) {
        const cnBy = trajs.CN.byYear;
        window.LabToolBus.publish('aidcForecast', {scenKey: state.scenKey, cn2028Yi: cnBy[2028].totalTWh * 10, cn2030Yi: cnBy[2030].totalTWh * 10, cn2035Yi: cnBy[2035].totalTWh * 10, cn2040Yi: cnBy[2040].totalTWh * 10, cnPeak2030GW: cnBy[2030].totalPeakLoadGW});
      }
      if (state.viewRegion === 'ALL') {
        const filteredBms = benchmarks.filter(b => state.bmFilter === 'ALL' || b.regionId === state.bmFilter);
        wrap.innerHTML =
          topControlsHtml +
          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>2028 水平年四国算力合计</span><strong>' + fmt(sum4(2028) * unitMult, 1) + '<small>' + unitName + '</small></strong><em>较 2025 基期（' + fmt(sum4(2025) * unitMult, 1) + '）增长 +' + fmt((sum4(2028) / sum4(2025) - 1) * 100, 1) + '%</em></div>' +
            '<div class="s2-kpi"><span>2030 水平年四国算力合计</span><strong>' + fmt(sum4(2030) * unitMult, 1) + '<small>' + unitName + '</small></strong><em>对照 IEA 全球基准 945 TWh（含中美广义口径差）</em></div>' +
            '<div class="s2-kpi"><span>2035 水平年四国算力合计</span><strong>' + fmt(sum4(2035) * unitMult, 1) + '<small>' + unitName + '</small></strong><em>四国算力峰值总负荷达 ' + fmt(sum4Peak(2035) * capMult, 1) + ' ' + capUnit + '</em></div>' +
            '<div class="s2-kpi"><span>2040 水平年四国算力合计</span><strong>' + fmt(sum4(2040) * unitMult, 1) + '<small>' + unitName + '</small></strong><em>其中表后自备/直连电源分担 ' + fmt(sum4Btm(2040) * capMult, 1) + ' ' + capUnit + '</em></div>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>中、美、日、欧算力用电需求连续轨迹对比（2020—2040 年，单位：' + unitName + '）</h3>' +
              '<p class="s2-sub">中国2030年平台基准情景为5100亿千瓦时，高情景为6800亿千瓦时。<a href="https://www.nea.gov.cn/20261030/417c3369620343cc9584ce66621619ed/c.html" target="_blank" rel="noopener">国家能源局公开预期为8000亿千瓦时</a>。三者统计范围与建设进度假设需分别核实。实线为 2025—2040 年情景轨迹（点击上方单个国家页签可调节机架规模、液冷 PUE 与电网并网兑现率并查看机构散点同图叠加）。</p>' +
              renderAllRegionsLinesSvg(trajs, economies, unitMult, unitName) +
            '</div>' +
            '<div class="s2-card"><h3>关键水平年（2025基期 · 2028 · 2030 · 2035 · 2040）四国算力规模横比（' + unitName + '）</h3>' +
              '<p class="s2-sub">中美两国构成全球算力电力双极（合计占四国总量约 83%）；欧洲受一线枢纽配网限批温和增长；日本成为扭转全国十五年用电负增长的首要推手。</p>' +
              renderAllRegionsMilestoneBarsSvg(trajs, economies, unitMult, unitName) +
            '</div>' +
          '</div>' +
          '<div class="s2-card"><h3>中、美、日、欧四水平年（2028 · 2030 · 2035 · 2040）算力电量、占全国比重与最高负荷总表</h3>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>国家 / 区域</th><th>指标维度</th><th>2025 基期实绩</th><th>2028 水平年</th><th>2030 水平年</th><th>2035 水平年</th><th>2040 水平年</th><th>2025—2040 复合增速与并网特征</th></tr></thead><tbody>' +
              economies.map(ec => {
                const by = trajs[ec.id].byYear;
                const cagr25_30 = (Math.pow(by[2030].totalTWh / by[2025].totalTWh, 1 / 5) - 1) * 100;
                const cagr30_40 = (Math.pow(by[2040].totalTWh / by[2030].totalTWh, 1 / 10) - 1) * 100;
                const euLabel = (ec.id === 'EU' && state.euBoundary === 'eu27') ? '欧洲 (EU-27)' : (ec.id === 'EU' ? '欧洲 (泛欧)' : ec.name);
                return '<tr>' +
                  '<td rowspan="3"><strong>' + esc(euLabel) + '</strong><br><small style="color:#5c746e">' + (ec.id === 'JP' ? '财年/公历对齐' : '公历年口径') + '</small></td>' +
                  '<td style="text-align:left"><strong>算力耗电量 (' + unitName + ')</strong></td>' +
                  MILESTONES.map(yr => '<td><strong>' + fmt(by[yr].totalTWh * unitMult, 1) + '</strong></td>').join('') +
                  '<td rowspan="3" style="text-align:left;max-width:250px">25—30年均 <strong>+' + fmt(cagr25_30, 1) + '%</strong>；30—40年均 <strong>+' + fmt(cagr30_40, 1) + '%</strong>。<br><small style="color:#425d57">2040机队PUE降至 ' + fmt(by[2040].fleetPue, 2) + '；占25—35全国新增用电 <strong>' + fmt(by[2035].contribToNatGrowthPct, 1) + '%</strong></small></td>' +
                '</tr>' +
                '<tr>' +
                  '<td style="text-align:left">占该国总用电比重 (%)</td>' +
                  MILESTONES.map(yr => '<td>' + fmt(by[yr].shareOfNatPct, 2) + '%</td>').join('') +
                '</tr>' +
                '<tr>' +
                  '<td style="text-align:left">峰值负荷：总计 / 公网统调 (' + capUnit + ')</td>' +
                  MILESTONES.map(yr => '<td>' + fmt(by[yr].totalPeakLoadGW * capMult, 1) + ' <small style="color:#5c746e">(统调' + fmt(by[yr].gridDispatchPeakGW * capMult, 1) + ')</small></td>').join('') +
                '</tr>';
              }).join('') +
              '<tr class="is-total"><td colspan="2"><strong>中美日欧四方合计 (' + unitName + ' / 峰值 ' + capUnit + ')</strong></td>' +
                MILESTONES.map(yr => '<td><strong>' + fmt(sum4(yr) * unitMult, 1) + '</strong><br><small>峰值 ' + fmt(sum4Peak(yr) * capMult, 1) + ' ' + capUnit + '</small></td>').join('') +
                '<td style="text-align:left">2030 四方合计约占全球算力总耗电 83%—85%</td></tr>' +
            '</tbody></table></div>' +
          '</div>' +
          renderBenchmarkMatrixCardHtml(filteredBms, trajs, economies, state, unitMult, unitName, true);
      } else {
        // Single-Country Deep-Dive Mode
        const ec = economies.find(x => x.id === state.viewRegion) || economies[0];
        const sc = ec.scenarios[state.scenKey] || ec.scenarios.baseline;
        const activeTraj = trajs[ec.id];
        const presetTrajs = {
          conservative: buildEconomyTrajectory(ec, 'conservative', metaAnchors, {euBoundary: state.euBoundary}),
          baseline: buildEconomyTrajectory(ec, 'baseline', metaAnchors, {euBoundary: state.euBoundary}),
          high_ai: buildEconomyTrajectory(ec, 'high_ai', metaAnchors, {euBoundary: state.euBoundary})
        };
        const regBms = benchmarks.filter(b => b.regionId === ec.id || b.regionId === 'GLOBAL');
        const activeGridReal = state.gridRealizationPct !== null ? state.gridRealizationPct : sc.gridRealizationPct;
        const by = activeTraj.byYear;

        wrap.innerHTML =
          topControlsHtml +
          '<div class="s2-card" style="padding:0.8rem 1rem;background:#f7faf9">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap">' +
              '<div><strong>【' + esc(ec.name) + '统计口径清洗与并网约束特征】</strong> ' + esc(ec.fiscalOffsetNote) + '</div>' +
              '<button type="button" class="s2-btn is-ghost" data-reset-custom>恢复本情景默认物理参数</button>' +
            '</div>' +
            '<p class="s2-sub" style="margin:0.35rem 0 0"><strong>PUE 能效法规：</strong>' + esc(ec.scopeBoundaryCleaning.puePolicyMandate) + ' <strong>电网接入瓶颈：</strong>' + esc(ec.scopeBoundaryCleaning.gridBottleneckFeature) + '</p>' +
          '</div>' +
          '<div class="s2-sliders">' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>IT机架装机扩张倍率</span><output data-ao="itScaleMult">' + fmt(state.itScaleMult, 2) + 'x</output></div>' +
              '<input type="range" data-asl="itScaleMult" min="0.65" max="1.45" step="0.05" value="' + state.itScaleMult + '">' +
              '<small>调节 AI 芯片与服务器资本开支相对基准的景气强度</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>电网并网排队按期兑现率</span><output data-ao="gridRealizationPct">' + fmt(activeGridReal, 0) + '%</output></div>' +
              '<input type="range" data-asl="gridRealizationPct" min="45" max="100" step="1" value="' + activeGridReal + '">' +
              '<small>本国默认兑现率 ' + fmt(sc.gridRealizationPct, 0) + '%（反映变电扩容与输电审批时滞）</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>液冷普及 PUE 偏移量 (2035+)</span><output data-ao="pueDelta2035">' + signed(state.pueDelta2035, 2) + '</output></div>' +
              '<input type="range" data-asl="pueDelta2035" min="-0.08" max="0.12" step="0.01" value="' + state.pueDelta2035 + '">' +
              '<small>2035机队综合 PUE：' + fmt(by[2035].fleetPue, 2) + ' → 2040年：' + fmt(by[2040].fleetPue, 2) + '</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>AI训推占总IT功率比重微调</span><output data-ao="aiShareDeltaPct">' + signed(state.aiShareDeltaPct, 0) + ' 个百分点</output></div>' +
              '<input type="range" data-asl="aiShareDeltaPct" min="-15" max="15" step="1" value="' + state.aiShareDeltaPct + '">' +
              '<small>训练(7750h)与推理(6400h)利用小时显著高于传统通用服务器(5600h)</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>表后自备燃机/核电/绿电直连调整</span><output data-ao="btmDeltaPct">' + signed(state.btmDeltaPct, 0) + ' 个百分点</output></div>' +
              '<input type="range" data-asl="btmDeltaPct" min="-10" max="20" step="1" value="' + state.btmDeltaPct + '">' +
              '<small>2035表后自供占比 ' + fmt(by[2035].btmSharePct, 1) + '%（减轻公网统调晚峰并网压力）</small></div>' +
          '</div>' +
          '<div class="s2-kpis">' +
            FORECAST_HORIZONS.map(yr => {
              const r = by[yr];
              return '<div class="s2-kpi"><span>' + esc(ec.name) + ' ' + yr + ' 水平年预测</span><strong>' + fmt(r.totalTWh * unitMult, 1) + '<small>' + unitName + '</small></strong>' +
                '<em>占全国用电 ' + fmt(r.shareOfNatPct, 2) + '% · 峰值 ' + fmt(r.totalPeakLoadGW * capMult, 1) + ' ' + capUnit + ' (统调 ' + fmt(r.gridDispatchPeakGW * capMult, 1) + ')</em></div>';
            }).join('') +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>' + esc(ec.name) + ' 2020—2040 年算力用电预测与国内外政府/智库权威预测值同图比对（' + unitName + '）</h3>' +
              '<p class="s2-sub">彩色菱形 ◆ 为该国政府规划、电网运营商、国立实验室与投行在 2028 / 2030 / 2035 / 2040 水平年的原始预测锚点。</p>' +
              renderSingleCountryOverlaySvg(ec, activeTraj, presetTrajs, benchmarks.filter(b => b.regionId === ec.id), unitMult, unitName, state.euBoundary) +
            '</div>' +
            '<div class="s2-card"><h3>' + esc(ec.name) + ' 四个水平年（2028 · 2030 · 2035 · 2040）物理负载构成与制冷 PUE 损耗拆解（' + unitName + '）</h3>' +
              '<p class="s2-sub">先给定情景总电量，按能效与利用小时反推机架容量和分项电量。调节参数用于检验假设，不构成独立的自下而上预测。</p>' +
              renderSingleCountryWorkloadStackSvg(activeTraj, unitMult, unitName) +
            '</div>' +
          '</div>' +
          '<div class="s2-card"><h3>' + esc(ec.name) + ' 关键水平年（2025基期 · 2028 · 2030 · 2035 · 2040）物理装机、电量与并网负荷明细表</h3>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>水平年</th><th>传统通用IT (' + capUnit + ')</th><th>AI训练IT (' + capUnit + ')</th><th>AI推理IT (' + capUnit + ')</th><th>综合机队 PUE</th><th>算力总耗电量 (' + unitName + ')</th><th>占全国总用电 (%)</th><th>对2025后全国新增电量贡献 (%)</th><th>全口径峰值 / 公网统调峰值 (' + capUnit + ')</th></tr></thead><tbody>' +
              MILESTONES.map(yr => {
                const r = by[yr];
                return '<tr' + (yr === 2030 || yr === 2035 || yr === 2040 ? ' class="is-total"' : '') + '>' +
                  '<td><strong>' + yr + (yr === 2025 ? ' (实绩基期)' : ' 水平年') + '</strong></td>' +
                  '<td>' + fmt(r.convItGW * capMult, 2) + '</td>' +
                  '<td>' + fmt(r.trainItGW * capMult, 2) + '</td>' +
                  '<td>' + fmt(r.inferItGW * capMult, 2) + '</td>' +
                  '<td>' + fmt(r.fleetPue, 2) + '</td>' +
                  '<td><strong>' + fmt(r.totalTWh * unitMult, 1) + '</strong></td>' +
                  '<td><strong>' + fmt(r.shareOfNatPct, 2) + '%</strong></td>' +
                  '<td>' + (yr === 2025 ? '基期' : (fmt(r.contribToNatGrowthPct, 1) + '%')) + '</td>' +
                  '<td><strong>' + fmt(r.totalPeakLoadGW * capMult, 1) + '</strong> / ' + fmt(r.gridDispatchPeakGW * capMult, 1) + ' <small style="color:#5c746e">(表后' + fmt(r.btmPeakLoadGW * capMult, 1) + ')</small></td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>' +
          '</div>' +
          renderBenchmarkMatrixCardHtml(regBms, trajs, economies, state, unitMult, unitName, false);
      }

      mount.replaceChildren(wrap);

      wrap.querySelectorAll('[data-vreg]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.viewRegion = btn.dataset.vreg;
          resetCustomOverrides();
          redraw();
        });
      });
      wrap.querySelector('[data-scen]').addEventListener('change', e => {
        state.scenKey = e.target.value;
        resetCustomOverrides();
        redraw();
      });
      wrap.querySelector('[data-unit]').addEventListener('change', e => { state.unitMode = e.target.value; redraw(); });
      wrap.querySelector('[data-eub]').addEventListener('change', e => { state.euBoundary = e.target.value; redraw(); });
      const bmf = wrap.querySelector('[data-bm-filter]');
      if (bmf) bmf.addEventListener('change', e => { state.bmFilter = e.target.value; redraw(); });
      const rst = wrap.querySelector('[data-reset-custom]');
      if (rst) rst.addEventListener('click', () => { resetCustomOverrides(); redraw(); });

      wrap.querySelectorAll('[data-asl]').forEach(inp => {
        inp.addEventListener('change', e => {
          state[e.target.dataset.asl] = Number(e.target.value);
          redraw();
        });
        inp.addEventListener('input', e => {
          const k = e.target.dataset.asl;
          const out = wrap.querySelector('[data-ao="' + k + '"]');
          if (!out) return;
          const v = Number(e.target.value);
          if (k === 'itScaleMult') out.textContent = fmt(v, 2) + 'x';
          else if (k === 'gridRealizationPct') out.textContent = fmt(v, 0) + '%';
          else if (k === 'pueDelta2035') out.textContent = signed(v, 2);
          else out.textContent = signed(v, 0) + ' 个百分点';
        });
      });

      wrap.querySelector('[data-export-aidc]').addEventListener('click', () => {
        const headers = [
          'record_type', 'region', 'institution_or_scenario', 'unit', 'y2025_base',
          'y2028', 'y2030', 'y2035', 'y2040', 'share_2030_pct', 'share_2040_pct', 'peak_2035_gw', 'caliber_and_source'
        ];
        const rows = [];
        economies.forEach(ec => {
          const by = trajs[ec.id].byYear;
          rows.push([
            '平台模型推演', ec.name, state.scenKey, unitName,
            (by[2025].totalTWh * unitMult).toFixed(1),
            (by[2028].totalTWh * unitMult).toFixed(1),
            (by[2030].totalTWh * unitMult).toFixed(1),
            (by[2035].totalTWh * unitMult).toFixed(1),
            (by[2040].totalTWh * unitMult).toFixed(1),
            by[2030].shareOfNatPct.toFixed(2),
            by[2040].shareOfNatPct.toFixed(2),
            by[2035].totalPeakLoadGW.toFixed(2),
            ec.fiscalOffsetNote
          ]);
        });
        benchmarks.forEach(bm => {
          const fmtCell = y => (bm.horizonsTWh?.[y] !== null && bm.horizonsTWh?.[y] !== undefined) ? (Number(bm.horizonsTWh[y]) * unitMult).toFixed(1) : '未单列';
          rows.push([
            '外部权威机构对标', bm.regionId, bm.institution, unitName,
            fmtCell('2025'), fmtCell('2028'), fmtCell('2030'), fmtCell('2035'), fmtCell('2040'),
            '', '', '', bm.caliber + ' | ' + bm.sourceUrl
          ]);
        });
        downloadCSV('aidc-power-forecast-cn-us-jp-eu-2028-2040.csv', headers, rows);
      });
    }

    function renderBenchmarkMatrixCardHtml(bms, trajs, econs, st, unitMult, unitName, showFilter) {
      const regNameMap = {CN: '中国', US: '美国', JP: '日本', EU: '欧洲', GLOBAL: '全球参照'};
      return '<div class="s2-card" style="border-top:3px solid #1b4d70">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.45rem">' +
          '<h3 style="margin:0">国际各国政府、电网机构、国立实验室与智库预测值逐项比对矩阵（2028 · 2030 · 2035 · 2040，单位：' + unitName + '）</h3>' +
          (showFilter ? (
            '<label style="font-size:0.85rem">按经济体筛选 <select data-bm-filter>' +
              '<option value="ALL"' + (st.bmFilter === 'ALL' ? ' selected' : '') + '>全部 19 套国内外权威对标源</option>' +
              '<option value="CN"' + (st.bmFilter === 'CN' ? ' selected' : '') + '>中国（能源局/中电联/电规总院/信通院/IEA）</option>' +
              '<option value="US"' + (st.bmFilter === 'US' ? ' selected' : '') + '>美国（DOE-LBNL/IEA/EPRI/NERC-EIA/BNEF）</option>' +
              '<option value="JP"' + (st.bmFilter === 'JP' ? ' selected' : '') + '>日本（OCCTO/经产省METI/IEA/WoodMac-IEEJ）</option>' +
              '<option value="EU"' + (st.bmFilter === 'EU' ? ' selected' : '') + '>欧洲（欧盟JRC/IEA/Ember-ICIS/麦肯锡）</option>' +
              '<option value="GLOBAL"' + (st.bmFilter === 'GLOBAL' ? ' selected' : '') + '>全球总盘参照（IEA四大情景/Gartner）</option>' +
            '</select></label>'
          ) : '') +
        '</div>' +
        '<p class="s2-sub">严守实证比对纪律：原报告未单独发布的水平年一律如实显示“<span style="color:#6c7f7a">未单列</span>”，绝不人工插值伪造机构观点；括号内自动给出本模型当前设定相对该机构同水平年的偏差百分比。</p>' +
        '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>区域</th><th>政府 / 电网 / 研究机构与报告</th><th>2028 年</th><th>2030 年</th><th>2035 年</th><th>2040 年</th><th>统计口径边界与预测分歧成因剖析</th></tr></thead><tbody>' +
          bms.map(bm => {
            const tr = trajs[bm.regionId];
            const ec = econs.find(x => x.id === bm.regionId);
            const scale = (bm.regionId === 'EU' && ec)
              ? (st.euBoundary === 'eu27' ? (bm.isEu27Only ? 1.0 : (ec.eu27ScaleFactor || 0.77)) : (bm.isEu27Only ? 1.0 / (ec.eu27ScaleFactor || 0.77) : 1.0))
              : 1.0;

            const cellHtml = yr => {
              const raw = bm.horizonsTWh?.[String(yr)];
              if (raw === null || raw === undefined) return '<span style="color:#8b9d97">未单列</span>';
              const val = Number(raw) * scale * unitMult;
              let diffTag = '';
              if (tr && tr.byYear[yr]) {
                const modVal = tr.byYear[yr].totalTWh * unitMult;
                const pct = ((modVal - val) / Math.max(0.1, val)) * 100;
                diffTag = '<br><small style="color:' + (Math.abs(pct) <= 12 ? '#0b7d70' : '#9a5b13') + '">模型' + signed(pct, 0) + '%</small>';
              }
              return '<strong>' + fmt(val, 1) + '</strong>' + diffTag;
            };

            return '<tr>' +
              '<td><span class="s2-tag">' + esc(regNameMap[bm.regionId] || bm.regionId) + '</span></td>' +
              '<td style="text-align:left;max-width:230px"><strong>' + esc(bm.institution) + '</strong><br><small style="color:#5c746e">' + esc(bm.orgType) + ' (' + esc(bm.publishDate) + ') · <a href="' + esc(bm.sourceUrl) + '" target="_blank" rel="noopener">原文出处 ↗</a></small></td>' +
              '<td>' + cellHtml(2028) + '</td>' +
              '<td>' + cellHtml(2030) + '</td>' +
              '<td>' + cellHtml(2035) + '</td>' +
              '<td>' + cellHtml(2040) + '</td>' +
              '<td style="text-align:left;max-width:340px"><small><strong>口径：</strong>' + esc(bm.caliber) + '</small><br><small style="color:#1d3a34"><strong>比对剖析：</strong>' + esc(bm.divergenceReason) + '</small></td>' +
            '</tr>';
          }).join('') +
        '</tbody></table></div>' +
      '</div>';
    }

    redraw();
  }

  window.LabAidc4Region = {render};
})();
