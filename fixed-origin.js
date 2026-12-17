(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
  const signed = (v, d = 1) => Number.isFinite(Number(v)) ? (Number(v) >= 0 ? '+' : '−') + fmt(Math.abs(Number(v)), d) : '—';

  let benchPromise = null;
  function loadBenchmarks() {
    if (!benchPromise) {
      benchPromise = fetch('./data/forecast/fixed-origin.json')
        .then(r => {
          if (!r.ok) throw new Error('fixed-origin.json HTTP ' + r.status);
          return r.json();
        })
        .catch(err => {
          benchPromise = null;
          throw err;
        });
    }
    return benchPromise;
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

  const ordYM = ym => Number(ym.slice(0, 4)) * 12 + Number(ym.slice(5, 7)) - 1;
  const shiftYM = (ym, delta) => {
    const t = ordYM(ym) + delta;
    return Math.floor(t / 12) + '-' + String((t % 12) + 1).padStart(2, '0');
  };

  function privacyNoticeHtml(activeLabel, clearAttr) {
    return '<div class="s2-privacy-bar" role="note">' +
      '<div><strong>本地数据只在本页内存中计算。</strong>导入或粘贴后，数据检索助手停止联网。清除当前输入或切换栏目不会恢复联网；请刷新页面清空本次数据后再连接。' +
      (activeLabel ? ' <span class="s2-tag is-warn">当前内存激活：' + esc(activeLabel) + '</span>' : '') + '</div>' +
      (activeLabel ? '<div class="s2-privacy-actions"><button type="button" class="s2-btn is-danger" ' + clearAttr + '>清除本工具输入</button></div>' : '') +
      '</div>';
  }

  /* =========================================================================
   * MODULE A: 短期 12 个月滚动预测与 35+ 年极值重现期迎峰平衡校核台 (#tools/forecast & #tools/security)
   * ========================================================================= */

  function renderGevReturnSvg(gevObj, unitLabel, titleLabel) {
    const rls = gevObj?.returnLevels || {};
    const pts = ['T2yr', 'T5yr', 'T10yr', 'T20yr'].map(k => rls[k]).filter(Boolean);
    if (pts.length < 3) return '<p class="rt-empty">样本极值不足，未生成极值重现期曲线。</p>';

    const W = 580, H = 225, L = 54, R = 22, T = 18, B = 36;
    const allVals = pts.flatMap(p => [p.gevEstimate, p.ci95Low, p.ci95High, p.empiricalWeibull]);
    const lo = Math.max(0, Math.floor(Math.min(...allVals) * 0.90));
    const hi = Math.ceil(Math.max(...allVals) * 1.08 + 2);
    const X = idx => L + (W - L - R) * (idx + 0.35) / pts.length;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      grid += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 7) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }

    const ciPolyTop = pts.map((p, i) => X(i).toFixed(1) + ',' + Y(p.ci95High).toFixed(1));
    const ciPolyBot = [...pts].reverse().map((p, idx) => {
      const i = pts.length - 1 - idx;
      return X(i).toFixed(1) + ',' + Y(p.ci95Low).toFixed(1);
    });
    let shapes = '<polygon points="' + [...ciPolyTop, ...ciPolyBot].join(' ') + '" fill="#0b7d70" fill-opacity="0.13"/>';

    const gevPath = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.gevEstimate).toFixed(1)).join(' ');
    const empPath = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p.empiricalWeibull).toFixed(1)).join(' ');
    shapes += '<path d="' + empPath + '" fill="none" stroke="#c27716" stroke-width="1.8" stroke-dasharray="4 3"/>';
    shapes += '<path d="' + gevPath + '" fill="none" stroke="#0b7d70" stroke-width="2.6"/>';

    pts.forEach((p, i) => {
      const cx = X(i);
      shapes += '<line x1="' + cx.toFixed(1) + '" y1="' + Y(p.ci95Low).toFixed(1) + '" x2="' + cx.toFixed(1) + '" y2="' + Y(p.ci95High).toFixed(1) + '" stroke="#0b7d70" stroke-width="1.6"/>';
      shapes += '<line x1="' + (cx - 5).toFixed(1) + '" y1="' + Y(p.ci95Low).toFixed(1) + '" x2="' + (cx + 5).toFixed(1) + '" y2="' + Y(p.ci95Low).toFixed(1) + '" stroke="#0b7d70" stroke-width="1.6"/>';
      shapes += '<line x1="' + (cx - 5).toFixed(1) + '" y1="' + Y(p.ci95High).toFixed(1) + '" x2="' + (cx + 5).toFixed(1) + '" y2="' + Y(p.ci95High).toFixed(1) + '" stroke="#0b7d70" stroke-width="1.6"/>';
      shapes += '<circle cx="' + cx.toFixed(1) + '" cy="' + Y(p.empiricalWeibull).toFixed(1) + '" r="3.4" fill="#c27716"><title>' + esc(p.returnPeriodYr + '年一遇 Weibull 经验分位：' + fmt(p.empiricalWeibull, 1) + ' ' + unitLabel + '（36年样本期望超越 ' + p.expectedExceedancesInSample + ' 次）') + '</title></circle>';
      shapes += '<circle cx="' + cx.toFixed(1) + '" cy="' + Y(p.gevEstimate).toFixed(1) + '" r="4.2" fill="#0b7d70" stroke="#fff" stroke-width="1.3"><title>' + esc(p.returnPeriodYr + '年一遇 GEV(L-矩)拟合：' + fmt(p.gevEstimate, 1) + ' [' + fmt(p.ci95Low, 1) + ', ' + fmt(p.ci95High, 1) + '] ' + unitLabel) + '</title></circle>';
      shapes += '<text x="' + cx.toFixed(1) + '" y="' + (Y(p.gevEstimate) - 9).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#0f3830">' + fmt(p.gevEstimate, 1) + '</text>';
      shapes += '<text x="' + cx.toFixed(1) + '" y="' + (H - 11) + '" text-anchor="middle" font-size="10.5" fill="#425d57">' + p.returnPeriodYr + '年一遇(期望' + p.expectedExceedancesInSample + '次)</text>';
    });

    return '<div class="s2-legend"><span><i style="background:#0b7d70"></i>GEV（L-矩/PWM）极值拟合及 95% 置信区间带</span><span><i style="background:#c27716"></i>原始 36 年 Weibull 经验分位（尾部小样本易跳变）</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(titleLabel) + '">' + grid + shapes + '</svg>';
  }

  function renderMonthlyForecastSvg(histPairs, fcRows) {
    const hist = histPairs.slice(-24);
    const allPts = [...hist.map(p => ({ym: p[0], val: p[1], kind: 'hist'})), ...fcRows.map(r => ({ym: r.ym, val: r.forecastYiKwh, kind: 'fc'}))];
    if (allPts.length < 4) return '<p class="rt-empty">序列点数不足。</p>';

    const W = 640, H = 235, L = 54, R = 16, T = 16, B = 32;
    const vals = allPts.map(p => p.val);
    const lo = Math.max(0, Math.floor(Math.min(...vals) * 0.90));
    const hi = Math.ceil(Math.max(...vals) * 1.08 + 1);
    const startMonth = ordYM(allPts[0].ym);
    const span = ordYM(allPts[allPts.length - 1].ym) - startMonth;
    const X = idx => L + (W - L - R) * (ordYM(allPts[idx].ym) - startMonth) / Math.max(1, span);
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }

    let lastLabelX = -Infinity;
    allPts.forEach((p, idx) => {
      const x = X(idx);
      if ((x - lastLabelX >= 75 && W - R - x >= 65) || idx === allPts.length - 1) {
        svg += '<text x="' + x.toFixed(1) + '" y="' + (H - 9) + '" text-anchor="' + (idx === allPts.length - 1 ? 'end' : 'middle') + '" font-size="10" fill="#526b65">' + esc(p.ym) + '</text>';
        lastLabelX = x;
      }
    });

    const splitIdx = hist.length - 1;
    if (splitIdx >= 0) {
      svg += '<line x1="' + X(splitIdx).toFixed(1) + '" y1="' + T + '" x2="' + X(splitIdx).toFixed(1) + '" y2="' + (H - B) + '" stroke="#7d9a91" stroke-dasharray="3 3"/>';
    }

    const fcIndices = allPts.map((p, i) => ({p, i})).filter(x => x.p.kind === 'fc');
    if (hist.length > 1) {
      const hPath = hist.map((p, i) => (i && shiftYM(hist[i - 1][0], 1) === p[0] ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(' ');
      svg += '<path d="' + hPath + '" fill="none" stroke="#0b7d70" stroke-width="2.4"/>';
    }
    if (fcIndices.length > 0) {
      const adjacent = splitIdx >= 0 && shiftYM(hist[splitIdx][0], 1) === fcRows[0].ym;
      const bridgeStart = adjacent ? 'M' + X(splitIdx).toFixed(1) + ' ' + Y(hist[splitIdx][1]).toFixed(1) + 'L' : 'M';
      const fPath = bridgeStart + fcIndices.map((x, k) => (k ? 'L' : '') + X(x.i).toFixed(1) + ' ' + Y(x.p.val).toFixed(1)).join(' ');
      svg += '<path d="' + fPath + '" fill="none" stroke="#d97724" stroke-width="2.4" stroke-dasharray="5 3"/>';
      fcIndices.forEach(x => {
        svg += '<circle cx="' + X(x.i).toFixed(1) + '" cy="' + Y(x.p.val).toFixed(1) + '" r="3.2" fill="#d97724"><title>' + esc(x.p.ym + ' 情景试算：' + fmt(x.p.val, 2) + ' 亿千瓦时') + '</title></circle>';
      });
    }

    return '<div class="s2-legend"><span><i style="background:#0b7d70"></i>历史月度序列（缺月断线）</span><span><i style="background:#d97724"></i>12 个月情景试算（亿千瓦时）</span></div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="月度用电历史序列与情景试算">' + svg + '</svg>';
  }

  function renderCrossProvinceWapeBars(regions, currentId) {
    const maxW = Math.max(15, ...regions.flatMap(r => [r.backtestSummary.wapeNaiveSameMonthPct, r.backtestSummary.wapeWeatherCalPct]));
    return '<div class="rt-bars">' + regions.map(r => {
      const bt = r.backtestSummary;
      const wNaive = Math.min(100, bt.wapeNaiveSameMonthPct / maxW * 100);
      const wFull = Math.min(100, bt.wapeWeatherCalPct / maxW * 100);
      const active = r.id === currentId;
      return '<div style="display:grid;grid-template-columns:86px 1fr 175px;align-items:center;gap:0.6rem;padding:0.28rem 0.4rem;border-radius:5px;' + (active ? 'background:#eef6f3;font-weight:600;' : '') + '">' +
        '<span>' + esc(r.name) + ' <small>' + bt.monthsEvaluated + ' 个月</small></span>' +
        '<div style="position:relative;height:14px;background:#edf2f0;border-radius:4px;overflow:hidden" title="' + esc(bt.windowStart + ' 至 ' + bt.windowEnd + '，灰色为沿用上年同月，深色为实际天气回代') + '">' +
          '<div style="position:absolute;left:0;top:0;bottom:0;width:' + wNaive.toFixed(1) + '%;background:#cbd8d3"></div>' +
          '<div style="position:absolute;left:0;top:2px;bottom:2px;width:' + wFull.toFixed(1) + '%;background:' + (bt.wapeWeatherCalPct > 6.5 ? '#c27716' : '#0b7d70') + ';border-radius:3px"></div>' +
        '</div>' +
        '<span style="text-align:right;font-size:0.82rem;color:#27443d"><strong>' + fmt(bt.wapeWeatherCalPct, 2) + '%</strong> <small style="color:#617a73">(未修正 ' + fmt(bt.wapeNaiveSameMonthPct, 2) + '%)</small></span>' +
      '</div>';
    }).join('') + '</div>';
  }

  function sameMonthBase(reg, baseYm, history, customMap) {
    const anchor = reg.seasonalAnchor2026[baseYm.slice(5)];
    const basis = reg.forecastBasis;
    // Resolve by full year-month, not calendar month alone. valueYiKwh is already in 2026 terms.
    if (customMap?.has(baseYm)) return {value: customMap.get(baseYm), tag: '本地导入'};
    if (history.has(baseYm)) return {value: history.get(baseYm), tag: '实绩 · ' + basis.monthlySource};
    if (baseYm.startsWith('2025-')) {
      return {value: anchor?.est2025BaseYiKwh, tag: '估算 · 2025 年电量季节分解'};
    }
    if (baseYm.startsWith('2026-') && anchor) {
      return {
        value: anchor.valueYiKwh,
        tag: anchor.isActual2026 ? '实绩 · ' + basis.monthlySource :
          '估算 · 2025 年季节分解值按 ' + fmt(basis.estimateGrowth2026Pct, 2) + '% 增长至 2026 年'
      };
    }
    return {};
  }

  function computeShortTerm12mAndPeakBalance(reg, stFit, priBasinFit, state) {
    const normals = stFit?.normals1991_2020 || {};
    const gevCdd = stFit?.gevPeakMonthCdd24?.returnLevels || {};
    const gevHdd = stFit?.gevPeakMonthHdd18?.returnLevels || {};
    const basinDry = priBasinFit?.gevDrySeasonDeficitPct?.returnLevels || {};

    // Determine degree-day multiplier / delta from return-period preset
    const normPeakCdd = Math.max(25, ...Object.values(normals).map(x => Number(x?.cdd24Normal || 0)));
    const normPeakHdd = Math.max(40, ...Object.values(normals).map(x => Number(x?.hdd18Normal || 0)));

    let targetPeakCdd = normPeakCdd;
    let targetPeakCddHi = normPeakCdd;
    let targetPeakHdd = normPeakHdd;
    if (state.returnPreset !== 'normal') {
      const rlC = gevCdd[state.returnPreset];
      const rlH = gevHdd[state.returnPreset];
      if (rlC) {
        targetPeakCdd = state.useCiUpper ? rlC.ci95High : rlC.gevEstimate;
        targetPeakCddHi = rlC.ci95High;
      }
      if (rlH) {
        targetPeakHdd = state.useCiUpper ? rlH.ci95High : rlH.gevEstimate;
      }
    }
    const extraPeakCdd = Math.max(0, targetPeakCdd - normPeakCdd) + state.manualDeltaT * 28.0;
    const extraPeakCddHi = Math.max(0, targetPeakCddHi - normPeakCdd) + state.manualDeltaT * 28.0;
    const extraPeakHdd = Math.max(0, targetPeakHdd - normPeakHdd);

    const startHorizonYm = reg.forecastBasis.startYm;
    const bCdd = (reg.fittedParams.betaCdd24PctPerDegDay ?? 0.12) / 100.0;
    const bHdd = (reg.fittedParams.betaHdd18PctPerDegDay ?? 0.05) / 100.0;
    const gFrac = state.growthPct / 100.0;
    const history = new Map(reg.recentHistory36m);
    const customMap = state.customMemory?.elecMap;

    const fcRows = [];
    for (let i = 0; i < 12; i++) {
      const ym = shiftYM(startHorizonYm, i);
      const mm = ym.slice(5, 7);
      const mNum = Number(mm);
      const prevYm = shiftYM(ym, -12);
      const {value: baseVal, tag: baseTag} = sameMonthBase(reg, prevYm, history, customMap);
      if (!Number.isFinite(baseVal) || baseVal <= 0) {
        throw new Error(prevYm + ' 缺少同期实绩和可核对的估算值，暂停试算。');
      }
      const isSummerPeak = mNum >= 6 && mNum <= 9;
      const isWinterPeak = mNum === 12 || mNum === 1 || mNum === 2;
      const monthWeightSummer = (mNum === 7 || mNum === 8) ? 1.0 : (isSummerPeak ? 0.58 : 0.0);
      const monthWeightWinter = mNum === 1 ? 1.0 : (isWinterPeak ? 0.65 : 0.0);

      const weatherLiftFrac = isSummerPeak
        ? (bCdd * extraPeakCdd * monthWeightSummer)
        : (isWinterPeak ? (bHdd * extraPeakHdd * monthWeightWinter) : 0.0);

      const trendYi = baseVal * (1.0 + gFrac);
      const fcYi = trendYi * Math.max(0.82, 1.0 + weatherLiftFrac);
      fcRows.push({
        ym,
        mm,
        isSummerPeak,
        isWinterPeak,
        baseYm: prevYm,
        baseYiKwh: baseVal,
        baseTag,
        trendYiKwh: trendYi,
        weatherDeltaYiKwh: fcYi - trendYi,
        forecastYiKwh: fcYi
      });
    }

    // Peak-month (July/August summer peak or January winter peak) effective capacity & coal/gas hours check
    const pb = reg.peakBalance;
    const peakFcRow = fcRows.reduce((best, r) => (r.forecastYiKwh > best.forecastYiKwh ? r : best), fcRows[0]);
    const baseSummerLoad = pb.summerPeakLoad2025WanKw * (1.0 + gFrac);
    // Peak load temperature elasticity is sharper than monthly energy (~1.65x monthly sensitivity, capped reasonably)
    const peakLoadElasticityFrac = Math.min(0.24, Math.max(0.0, bCdd * extraPeakCdd * 1.65));
    const peakLoadElasticityHiFrac = Math.min(0.30, Math.max(0.0, bCdd * extraPeakCddHi * 1.65));
    const projPeakLoadWanKw = baseSummerLoad * (1.0 + peakLoadElasticityFrac);
    const projPeakLoadCiHiWanKw = baseSummerLoad * (1.0 + peakLoadElasticityHiFrac);

    // Basin dry-inflow discount from GEV dry-season precipitation deficit
    let inflowDeficitPct = 0.0;
    if (state.hydroPreset === 'T5yr') inflowDeficitPct = basinDry.T5yr?.gevEstimate ?? 18.0;
    else if (state.hydroPreset === 'T10yr') inflowDeficitPct = basinDry.T10yr?.gevEstimate ?? 28.0;
    else if (state.hydroPreset === 'T20yr') inflowDeficitPct = basinDry.T20yr?.gevEstimate ?? 40.0;
    // Hydro firm output sensitivity (~0.72% hydro firm drop per 1% basin dry deficit, bounded <= 48%)
    const hydroDropFrac = Math.min(0.48, (inflowDeficitPct * 0.72) / 100.0);

    // Evening-peak effective capacity (严格控制晚高峰光伏置信出力系数在 0%—5%!)
    const pvEveningCoef = Math.max(0.0, Math.min(5.0, state.eveningPvPct)) / 100.0;
    const windPeakCoef = Math.max(3.0, Math.min(30.0, state.windPeakPct)) / 100.0;
    const coalAvailCoef = 0.90; // 扣除迎峰受阻与非停折减
    const gasAvailCoef = 0.92;
    const nucAvailCoef = 0.94;
    const hydroBaseFirmCoef = 0.66 * (1.0 - hydroDropFrac);
    const bessAvailCoef = 0.80;

    const firmCoal = pb.coalCapWanKw * coalAvailCoef;
    const firmGas = pb.gasCapWanKw * gasAvailCoef;
    const firmHydro = pb.hydroCapWanKw * hydroBaseFirmCoef;
    const firmNuclear = pb.nuclearCapWanKw * nucAvailCoef;
    const firmWind = pb.windCapWanKw * windPeakCoef;
    const firmSolarEvening = pb.solarCapWanKw * pvEveningCoef;
    const firmBess = pb.bess4hCapWanKw * bessAvailCoef;
    const firmCrossProv = pb.westToEastSummerFirmWanKw * (1.0 + state.netImportAdjPct / 100.0) * (pb.westToEastSummerFirmWanKw > 0 ? (1.0 - hydroDropFrac * 0.45) : 1.0);

    const totalEffectiveSupplyWanKw = firmCoal + firmGas + firmHydro + firmNuclear + firmWind + firmSolarEvening + firmBess + firmCrossProv;
    // Required operating & spinning reserve ~5% of peak load
    const reserveReqWanKw = projPeakLoadWanKw * 0.05;
    const effectiveBalanceGapWanKw = totalEffectiveSupplyWanKw - projPeakLoadWanKw - reserveReqWanKw;
    const effectiveBalanceGapCiHiWanKw = totalEffectiveSupplyWanKw - projPeakLoadCiHiWanKw - (projPeakLoadCiHiWanKw * 0.05);

    // Peak-month energy balance -> required coal utilization hours & gas peaking energy demand
    const peakMonthDemandYi = peakFcRow.forecastYiKwh;
    const estNonThermalEnergyYi = (
      (pb.hydroCapWanKw * 390 * (1.0 - hydroDropFrac)) +
      (pb.nuclearCapWanKw * 690) +
      (pb.windCapWanKw * 165) +
      (pb.solarCapWanKw * 118) +
      (firmCrossProv * 520)
    ) / 1e4;
    const residualThermalNeedYi = Math.max(0, peakMonthDemandYi - estNonThermalEnergyYi);
    // Split thermal energy between base/mid-merit coal and peaking gas
    const baseGasHours = pb.gasCapWanKw > 0 ? (effectiveBalanceGapWanKw < 0 ? 310 : 235) : 0;
    const gasPeakingEnergyYi = Math.min(residualThermalNeedYi * 0.35, (pb.gasCapWanKw * baseGasHours) / 1e4);
    const coalEnergyNeedYi = Math.max(0, residualThermalNeedYi - gasPeakingEnergyYi);
    const coalUtilHours = pb.coalCapWanKw > 0 ? (coalEnergyNeedYi * 1e4 / pb.coalCapWanKw) : 0;
    const gasUtilHours = pb.gasCapWanKw > 0 ? (gasPeakingEnergyYi * 1e4 / pb.gasCapWanKw) : 0;

    return {
      fcRows,
      peakFcRow,
      normPeakCdd,
      targetPeakCdd,
      targetPeakCddHi,
      inflowDeficitPct,
      projPeakLoadWanKw,
      projPeakLoadCiHiWanKw,
      totalEffectiveSupplyWanKw,
      reserveReqWanKw,
      effectiveBalanceGapWanKw,
      effectiveBalanceGapCiHiWanKw,
      supplyBreakdown: {firmCoal, firmGas, firmHydro, firmNuclear, firmWind, firmSolarEvening, firmBess, firmCrossProv},
      peakMonthDemandYi,
      coalEnergyNeedYi,
      coalUtilHours,
      histMaxCoalHours: pb.histMaxCoalMonthlyHours,
      gasPeakingEnergyYi,
      gasUtilHours
    };
  }

  // Independent of the weather replay and of user-supplied scenario inputs.
  let replayPromise;
  const replayStatus = {scored: '纳入比较', pending: '待实绩', missing: '缺实绩', no_base: '缺同期值，停报', no_trend: '趋势资料不足'};
  const replayValue = (v, suffix = '', withSign = false) => Number.isFinite(v) ? (withSign ? signed(v, 2) : fmt(v, 2)) + suffix : '—';
  const replayBase = h => h === 12 ? '前年同月' : '上年同月';

  function replayTable(caption, headers, rows) {
    return `<div class="s2-table-wrap" tabindex="0" role="region" aria-label="${esc(caption)}"><table class="s2-table" style="white-space:nowrap">
      <thead><tr>${headers.map(h => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row =>
        `<tr>${row.map(v => `<td>${esc(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }

  function replayMonths(rows, caption) {
    return replayTable(caption, ['起报日', '提前量', '资料末月', '目标月', '基准月', '同月基准', '近期趋势', '实绩', '状态'],
      rows.map(r => [r.issued, `${r.lead} 个月`, r.lastInput ?? '—', r.target, r.baseMonth, replayValue(r.same),
        replayValue(r.trend), replayValue(r.actual), replayStatus[r.status]]));
  }

  function replayScore(group, lead) {
    const s = group.summary.find(x => x.lead === lead);
    const sample = group.rows.filter(r => r.lead === lead && r.status === 'scored' && r.bounds);
    const intervalNote = s.intervalQualified
      ? `有 ${s.intervalN} 期可核对区间（${esc(sample[0].target)} 至 ${esc(sample.at(-1).target)}，${s.intervalCycles} 个完整周期）。覆盖率仅按这些月份计算。`
      : `有区间且已对照实绩的样本为 ${s.intervalN} 期，覆盖 ${s.intervalCycles} 个完整周期，暂不报告区间覆盖率和平均宽度。`;
    return `<p class="s2-sub"><strong>提前 ${lead} 个月：两法共同有效 ${s.valid} 期</strong>，未纳入 ${s.excluded} 期，其中实绩缺测 ${s.missingActual} 期。覆盖 ${s.cycles} 个完整冷暖周期，夏峰月 ${s.peakCount} 期。${s.qualified ? '' : '未达到参考门槛，点误差仅作描述。'}${lead === 12 ? '起报当月尚无完整实绩，不能沿用上年同月值。' : ''}</p>` +
      replayTable('同一批目标月的两种基准误差', ['方法', 'WAPE', '带符号偏差', '夏峰月平均绝对误差', '区间事后覆盖率', '区间平均宽度'],
        ['same', 'trend'].map(k => [k === 'same' ? replayBase(lead) : '近期趋势', replayValue(s[k].wapePct, '%'),
          replayValue(s[k].biasPct, '%', true), replayValue(s[k].peakMae), replayValue(s[k].coveragePct, '%'), replayValue(s[k].meanWidth)])) +
      `<p class="s2-sub" style="margin-top:.5rem">${intervalNote} 电量、峰月误差和宽度均以亿千瓦时计。</p>`;
  }

  function exportMonthlyReplay(reg, payload) {
    const region = payload.regions[reg.id];
    const headers = ['地区', '检验口径', '基准版本', '序列代码', '单位', '起报日', '提前月数', '目标月', '资料截止月', '资料末月',
      '基准月', '同比年数', '同月基准', '近期可比月', '近期各月值', '上年同期各月值', '近期合计', '上年合计', '近期趋势', '实绩',
      '状态', '实绩首次归档日', '夏峰月入样', '基准误差', '趋势误差', '区间名义覆盖率%', '校准月窗', '校准样本', '校准完整周期',
      '基准区间下限', '基准区间上限', '基准区间命中', '基准区间宽度', '趋势区间下限', '趋势区间上限', '趋势区间命中', '趋势区间宽度', '资料或冻结批次SHA256'];
    const rows = [];
    for (const key of ['registered', 'pseudo']) {
      const group = region[key];
      for (const r of group.rows) {
        const live = key === 'registered';
        const source = live ? region.frozen.find(b => b.sha256 === r.batch) : group;
        const summary = group.summary.find(s => s.lead === r.lead);
        const scored = r.status === 'scored';
        const band = k => {
          if (!r.bounds) return [null, null, null, null];
          const [lo, hi] = r.bounds[k];
          return [lo, hi, scored ? Number(lo <= r.actual && r.actual <= hi) : null, (hi - lo).toFixed(8)];
        };
        rows.push([reg.name, live ? '本地冻结起报' : '伪样本外·假定起报日', payload.model, region.code, payload.unit,
          r.issued, r.lead, r.target, r.cutoff, r.lastInput, r.baseMonth, r.lead === 12 ? 2 : 1, r.same, r.pairs.join(';'),
          r.pairs.map(m => source.values[m]).join(';'), r.pairs.map(m => source.values[shiftYM(m, -12)]).join(';'),
          r.recent, r.prior, r.trend, r.actual, replayStatus[r.status], r.observedOn, Number(summary.peakMonths.includes(r.target)),
          scored ? (r.same - r.actual).toFixed(8) : null, scored ? (r.trend - r.actual).toFixed(8) : null, payload.level, payload.calibrationMonths,
          r.calibrationN, r.calibrationCycles, ...band('same'), ...band('trend'), source.sha256]);
      }
    }
    downloadCSV('monthly-replay-' + reg.id + '.csv', headers, rows);
  }

  // Check row identity and maturity before exposing either the score panel or CSV.
  // Source hashes and numeric replay are verified separately by validate_batch6.py.
  function verifyLedger(id, {code, frozen, registered, pseudo}, lag) {
    const leads=[1,3,6,12];
    if(code!==({gd:'S5108119',hn:'M6310014'})[id] || lag!==2 || !frozen.length ||
       registered.rows.length!==frozen.length*leads.length || pseudo.eligibleForExAnte!==false) throw Error('series');
    frozen.forEach((batch,i)=>{
      const issue=batch.issued.slice(0,7);
      if(batch.code!==code || (i && issue<=frozen[i-1].issued.slice(0,7))) throw Error('issue');
      leads.forEach((lead,j)=>{
        const row=registered.rows[4*i+j], target=shiftYM(issue,lead), f=batch.forecasts[j];
        const first=frozen.slice(i+1).find(b=>shiftYM(b.issued.slice(0,7),-lag)>=target && Number.isFinite(b.values[target]));
        const waiting=shiftYM(frozen.at(-1).issued.slice(0,7),-lag)<target;
        const status=f.same==null?'no_base':f.trend==null?'no_trend':first?'scored':waiting?'pending':'missing';
        if(row.batch!==batch.sha256 || row.issued!==batch.issued || row.lead!==lead || row.target!==target ||
           row.cutoff!==shiftYM(issue,-lag) || row.same!==f.same || row.trend!==f.trend || row.status!==status ||
           row.awaitingActual!==waiting || row.actual!==(first?first.values[target]:null) ||
           row.observedOn!==(first?.issued??null)) throw Error('maturity');
      });
    });
    for(const group of [pseudo,registered]){
      if(group.summary.length!==4) throw Error('summary');
      for(const h of leads){
        const s=group.summary.find(x=>x.lead===h), a=group.rows.filter(x=>x.lead===h);
        const n=a.filter(r=>r.status==='scored').length;
        if(!a.length || s.valid!==n || s.excluded!==a.length-n || s.qualified!==(n>=24 && s.cycles>=2)) throw Error('counts');
      }
    }
  }

  async function mountMonthlyReplay(host, reg, state) {
    try {
      if (!replayPromise && !state.customMemory) {
        replayPromise = fetch('./data/forecast/monthly-replay.json').then(r => {
          if (!r.ok) throw new Error('monthly-replay');
          return r.json();
        }).catch(error => { replayPromise = null; throw error; });
      }
      const payload = await replayPromise;
      if (host.isConnected === false) return;
      const {code, pseudo, registered, frozen} = payload.regions[reg.id];
      verifyLedger(reg.id,payload.regions[reg.id],payload.lag);
      const latest = frozen.at(-1);
      const registeredCount = registered.rows.filter(r => r.status === 'scored').length;
      const waiting = registered.rows.filter(r => r.status === 'pending');
      const nextMonth = waiting.map(r=>shiftYM(r.target,payload.lag)).sort()[0];
      const missing = registered.rows.filter(r => r.status==='missing').length;
      const stopped = registered.rows.length - registeredCount - waiting.length - missing;
      const leadOptions = pseudo.summary.map(s => `<option value="${s.lead}"${state.replayLead === s.lead ? ' selected' : ''}>${s.lead} 个月</option>`).join('');
      host.innerHTML = `
        <h3>${esc(reg.name)}月度用电量基准检验 <span class="s2-tag is-warn">独立于实际天气回代</span></h3>
        <p class="s2-sub">站内月度序列 ${esc(code)} 只有统计日期，未留存逐期发布日和历次修订值。可按历史发布版本还原的起报日为 0 个。下列两种基准均不使用目标月实况，也不计入原模型事前成绩。</p>
        <p class="s2-sub"><strong>本地冻结 ${frozen.length} 批，已核对实绩 ${registeredCount} 期，待核对 ${waiting.length} 期，缺实绩 ${missing} 期，停报或不可比 ${stopped} 期。</strong>${nextMonth ? `按资料滞后 ${payload.lag} 个月推算，待核记录的最早核对月为 ${esc(nextMonth)}，仍需取得当期实绩并另行归档。` : ''}${latest ? `最近起报日 ${esc(latest.issued)}，下表电量单位为亿千瓦时。` : ''}实绩以后续首次归档值为准，已冻结的基准不随修订值重算。每个提前量以 24 次有效起报、两个完整冷暖周期为参考门槛，未达门槛不判断预测精度。</p>
        ${latest ? replayMonths(registered.rows.slice(-4), '最近一批本地起报记录，单位亿千瓦时') : ''}
        <h4 style="margin:.9rem 0 .4rem">当前历史序列滚动试验（伪样本外）</h4>
        <p class="s2-sub">目标月为 ${esc(payload.start)} 至 ${esc(pseudo.end)}。假定每月 13 日起报，电量资料滞后 ${payload.lag} 个月，不能排除历史修订影响。${reg.id === 'hn' ? '海南序列缺少 1 月实绩' : '广东 2023—2026 年缺少 1、2 月单月实绩'}，缺月不插补。</p>
        <div class="s2-toolbar" style="margin-bottom:.65rem">
          <label>检验提前量 <select data-replay-lead>${leadOptions}</select></label>
          <button type="button" class="s2-btn" data-export-replay>导出全部提前量逐期复算 CSV</button>
        </div>
        <div data-replay-detail aria-live="polite"></div>
        <details class="s2-local-drawer"><summary>基准计算、样本门槛及区间口径</summary>
          <p class="s2-sub" style="margin-top:.6rem">提前量为目标月与起报月的月份差。提前 1、3、6 个月沿用上年同月；提前 12 个月时，上年同月正是起报月，尚无完整实绩，改用前年同月。近期趋势以截止月及此前共 12 个月中最近 6 个可比月的电量合计除以上年同期合计，乘以同月基准；跨两年则将该比值平方。缺同月值、可比月不足或分母为零时，不纳入同窗比较。</p>
          <p class="s2-sub">加权绝对百分比误差（WAPE）为绝对误差合计除以实绩合计；带符号偏差为预测与实绩之差的合计除以实绩合计，正值表示高估。夏峰月取每年 6—9 月资料齐全时实际用电量最高的月份，并列取较早月，非最高负荷。</p>
          <p class="s2-sub">各提前量分别以 24 次有效起报、两个完整冷暖周期（3 月至次年 2 月逐月齐全）为参考门槛。${payload.level}% 经验区间只用当时可得、同类同提前量的前 ${payload.calibrationMonths} 个月误差，取绝对误差从小到大第 ⌈(样本数＋1)×${payload.level}%⌉ 位为半宽，下限不低于零。校准或事后评价不足门槛时，分别不出区间或不报告覆盖率与平均宽度。区间不适用于上方情景试算。</p>
          <p class="s2-sub">资料：${esc(payload.source)} 内 ${esc(code)}.csv，万千瓦时换算为亿千瓦时。导出保留起报口径、可比月份、原值、误差、区间和版本校验值。页面导入和情景参数不改变检验结果。</p>
        </details>`;
      const draw = () => {
        const h = state.replayLead;
        const sample = pseudo.rows.filter(r => r.lead === h).slice(-12).reverse();
        host.querySelector('[data-replay-detail]').innerHTML = replayScore(pseudo, h) +
          `<details class="s2-local-drawer" style="margin-bottom:.6rem"><summary>最近 12 个目标月逐期对照 · 提前 ${h} 个月</summary>${replayMonths(sample, '滚动试验逐月数据')}</details>` +
          (registeredCount ? `<h4>另列：本地冻结起报 · 提前 ${h} 个月</h4>${replayScore(registered, h)}` : '');
      };
      draw();
      host.querySelector('[data-replay-lead]').addEventListener('change', e => { state.replayLead = Number(e.target.value); draw(); });
      host.querySelector('[data-export-replay]').addEventListener('click', () => exportMonthlyReplay(reg, payload));
    } catch {
      host.innerHTML = '<p class="s2-sub" role="alert">未能读取月度基准检验资料，暂不展示检验结果。原情景试算和实际天气回代不受影响。</p>';
    }
  }

  async function renderShortTermWorkbenchInternal(mount, defaultFocusTab) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在加载 11 个地区的电量基准和气象极值资料…</p></div>';
    let bench;
    try {
      bench = await loadBenchmarks();
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">读取短期滚动预测与极值分布基准失败：' + esc(err.message) + '</p>';
      return;
    }

    const regions = bench.regionsShortTerm || [];
    const fits = bench.extremeFits14Stations || {};
    const hkBridge = bench.haikouTemperatureBridge || {};

    const route = (window.location?.hash || '').split('/');
    const requestedId = route[0] === '#tools' && route[1] === defaultFocusTab && route.length > 2
      ? route.slice(2).join('/') : 'gd';
    const initial = regions.find(r => r.id === requestedId);
    if (!initial) {
      mount.innerHTML = '<p class="rt-empty" role="alert">未找到对应地区的月度基准，已停止试算。<a href="#tools/forecast">重新选择地区</a></p>';
      return;
    }

    const state = {
      returnPreset: defaultFocusTab === 'security' ? 'T10yr' : 'normal', // 'normal' | 'T5yr' | 'T10yr' | 'T20yr'
      useCiUpper: false,
      manualDeltaT: 0.0,
      hydroPreset: defaultFocusTab === 'security' ? 'T10yr' : 'normal',
      netImportAdjPct: 0,
      replayLead: 1,
      customMemory: null
    };

    function syncRegionDefaults(reg) {
      if (reg.id !== state.regionId) state.customMemory = null;
      state.regionId = reg.id;
      state.growthPct = reg.defaultTrailingGrowthPct;
      state.eveningPvPct = reg.peakBalance.defaultEveningPvFactorPct;
      state.windPeakPct = reg.peakBalance.defaultSummerWindFactorPct;
      state.manualDeltaT = 0.0;
      if (reg.id === 'gz') state.gevMetric = 'gevPeakMonthHdd18';
      else state.gevMetric = 'gevPeakMonthCdd24';
    }

    function redraw() {
      const reg = regions.find(r => r.id === state.regionId);
      const stFit = fits[reg.station] || fits.guangzhou;
      const priBasinFit = fits[reg.peakBalance.primaryBasin] || fits.basin_lancang;
      let calc;
      try {
        calc = computeShortTerm12mAndPeakBalance(reg, stFit, priBasinFit, state);
      } catch (err) {
        mount.innerHTML = '<p class="rt-empty" role="alert">' + esc(err.message) + '</p>';
        return;
      }
      const basis = reg.forecastBasis;
      const hasReplay = defaultFocusTab === 'forecast' && ['gd', 'hn'].includes(reg.id);
      const firstYm = calc.fcRows[0].ym;
      const lastYm = calc.fcRows[calc.fcRows.length - 1].ym;
      const bt = reg.backtestSummary;
      const pb = reg.peakBalance;

      const sum12Fc = calc.fcRows.reduce((s, r) => s + r.forecastYiKwh, 0);
      const sum12Base = calc.fcRows.reduce((s, r) => s + r.baseYiKwh, 0);
      const yoy12Pct = sum12Base > 0 ? ((sum12Fc / sum12Base) - 1.0) * 100.0 : 0.0;

      const activeGev = stFit[state.gevMetric] || stFit.gevPeakMonthCdd24;
      const gevUnit = state.gevMetric === 'gevDrySeasonDeficitPct' ? '%' : '℃·日';
      const potSummer = stFit.potSummerDailyTmean || {};

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        privacyNoticeHtml(state.customMemory ? state.customMemory.label : '', 'data-b6-clear') +
        '<div role="note" class="gov-guardrail-box" style="margin:0"><strong>方法核验中 · ' + esc(reg.name) + '（' + firstYm + ' 至 ' + lastYm + '）</strong>　仅作历史起点情景试算，不作为正式预测。' +
          '原模型使用目标月实际天气回代，不代表事前预测精度，不提供用电量预测区间。' +
          (hasReplay ? ' <button type="button" class="s2-btn is-ghost" data-replay-jump>查看起报记录与基准检验</button>' : '') + '</div>' +
        '<details class="gov-guardrail-box" style="margin:0"><summary><strong>【35+ 年 ERA5 气象基线与 GEV/POT 极值拟合口径说明】</strong>（点击展开方法细节）</summary><div>' +
          '① 已通过独立十年分块脚本回补 14 站 <strong>1991-01 至 2026-12（36 个年度块、183,778 条日度再分析记录、6,048 行月度序列）</strong>，采用 WMO <code>1991—2020</code> 标准 30 年常年值，不挤占每日 15 分钟轻量同步；' +
          '② 已利用 ERA5 海口站 29 年（1996—2025）逐月配对偏差校准<strong>估算补齐 <code>M5452145</code> 缺失的 2024 年全部 12 个月及 2026 年 1—11 月均温（共补齐 ' + (hkBridge.patchedMonthsCount || 23) + ' 个月）</strong>；' +
          '③ 鉴于 36 年样本对 20 年一遇（p=0.05）期望超越仅 <code>1.80 次</code>，重现期统一采用 <strong>GEV（L-矩/PWM）与 POT-GPD（5日去聚簇）极值分布拟合附 600 次 Bootstrap 95% 置信区间</strong>，迎峰晚高峰光伏置信出力系数严格锁定在 <strong><code>0%—5%</code></strong>。' +
        '</div></details>' +
        '<div class="s2-subtabs" role="group" aria-label="选择预测与迎峰校核省区">' +
          regions.map(r => '<button type="button" data-reg="' + r.id + '" aria-pressed="' + (r.id === state.regionId) + '">' + esc(r.name) + (r.id === 'gd' || r.id === 'hn' ? ' · 至' + esc(r.latestObservedYm) : '') + '</button>').join('') +
        '</div>' +
        '<div class="s2-toolbar">' +
          '<label>迎峰极端气温重现期（GEV拟合） <select data-rp>' +
            '<option value="normal"' + (state.returnPreset === 'normal' ? ' selected' : '') + '>1991—2020 常年值基准（平温年）</option>' +
            '<option value="T5yr"' + (state.returnPreset === 'T5yr' ? ' selected' : '') + '>五年一遇高温/寒潮（GEV p=0.20）</option>' +
            '<option value="T10yr"' + (state.returnPreset === 'T10yr' ? ' selected' : '') + '>十年一遇高温/寒潮（GEV p=0.10）</option>' +
            '<option value="T20yr"' + (state.returnPreset === 'T20yr' ? ' selected' : '') + '>二十年一遇极端热浪/寒潮（GEV p=0.05）</option>' +
          '</select></label>' +
          '<label><input type="checkbox" data-cihi' + (state.useCiUpper ? ' checked' : '') + (state.returnPreset === 'normal' ? ' disabled' : '') + '> 按 GEV 95% 置信区间上界做极端压力校核</label>' +
          '<label>送端流域降水情景（' + esc(priBasinFit.stationName) + '） <select data-hydro>' +
            '<option value="normal"' + (state.hydroPreset === 'normal' ? ' selected' : '') + '>常年降水（1991—2020 均值）</option>' +
            '<option value="T5yr"' + (state.hydroPreset === 'T5yr' ? ' selected' : '') + '>五年一遇（枯水期降水亏缺 ' + fmt(priBasinFit.gevDrySeasonDeficitPct?.returnLevels?.T5yr?.gevEstimate, 1) + '%）</option>' +
            '<option value="T10yr"' + (state.hydroPreset === 'T10yr' ? ' selected' : '') + '>十年一遇（枯水期降水亏缺 ' + fmt(priBasinFit.gevDrySeasonDeficitPct?.returnLevels?.T10yr?.gevEstimate, 1) + '%）</option>' +
            '<option value="T20yr"' + (state.hydroPreset === 'T20yr' ? ' selected' : '') + '>二十年一遇（枯水期降水亏缺 ' + fmt(priBasinFit.gevDrySeasonDeficitPct?.returnLevels?.T20yr?.gevEstimate, 1) + '%）</option>' +
          '</select></label>' +
          '<button type="button" class="s2-btn is-ghost" data-export-st>导出 12 个月情景试算 CSV</button>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>用电量同比增速假设</span><output data-o="growthPct">' + signed(state.growthPct, 2) + '%</output></div>' +
            '<input type="range" aria-label="用电量同比增速假设（%）" data-sl="growthPct" min="-3" max="14" step="0.01" value="' + state.growthPct + '">' +
            '<small>默认按截至 ' + esc(reg.latestObservedYm) + ' 最近 6 个可比月合计同比（' + signed(reg.defaultTrailingGrowthPct, 2) + '%）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>额外手动气温微调</span><output data-o="manualDeltaT">' + signed(state.manualDeltaT, 1) + ' ℃</output></div>' +
            '<input type="range" aria-label="额外手动气温微调（℃）" data-sl="manualDeltaT" min="-2.0" max="2.5" step="0.1" value="' + state.manualDeltaT + '">' +
            '<small>叠加在所选 GEV 重现期情景之上的盛夏均温偏移</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>迎峰晚高峰光伏置信出力系数</span><output data-o="eveningPvPct">' + fmt(state.eveningPvPct, 1) + '%</output></div>' +
            '<input type="range" aria-label="迎峰晚高峰光伏置信出力系数（%）" data-sl="eveningPvPct" min="0" max="5" step="0.5" value="' + state.eveningPvPct + '">' +
            '<small>严格执行 0%—5% 晚峰置信容量护栏（光伏装机 ' + fmt(pb.solarCapWanKw, 0) + ' 万kW）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>迎峰高峰风电置信出力系数</span><output data-o="windPeakPct">' + fmt(state.windPeakPct, 1) + '%</output></div>' +
            '<input type="range" aria-label="迎峰高峰风电置信出力系数（%）" data-sl="windPeakPct" min="4" max="28" step="1" value="' + state.windPeakPct + '">' +
            '<small>副高高温静稳或寒潮覆冰期间风电有效出力折减（风电 ' + fmt(pb.windCapWanKw, 0) + ' 万kW）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>跨省净受电 / 外送协议规模调整</span><output data-o="netImportAdjPct">' + signed(state.netImportAdjPct, 0) + '%</output></div>' +
            '<input type="range" aria-label="跨省净受电或外送协议规模调整（%）" data-sl="netImportAdjPct" min="-25" max="25" step="1" value="' + state.netImportAdjPct + '">' +
            '<small>基准跨省净受入 ' + signed(pb.westToEastSummerFirmWanKw, 0) + ' 万kW（负值为净外送省）</small></div>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>12 个月用电量情景试算合计</span><strong>' + fmt(sum12Fc, 1) + '<small>亿千瓦时</small></strong><em>较同期基数 ' + signed(yoy12Pct, 2) + '%（含估算月份）</em></div>' +
          '<div class="s2-kpi"><span>实际天气回代 WAPE</span><strong>' + fmt(bt.wapeWeatherCalPct, 2) + '%<small>MAPE ' + fmt(bt.mapeWeatherCalPct, 2) + '%</small></strong><em>' + esc(bt.windowStart) + ' 至 ' + esc(bt.windowEnd) + '，有效 ' + bt.monthsEvaluated + ' 个月</em></div>' +
          '<div class="s2-kpi"><span>迎峰最高月统调煤电需发利用小时</span><strong style="color:' + (calc.coalUtilHours > calc.histMaxCoalHours ? '#a13528' : '#0f2d27') + '">' + fmt(calc.coalUtilHours, 0) + '<small>小时/月</small></strong><em>2019年以来同月最高极值 ' + fmt(calc.histMaxCoalHours, 0) + ' 小时（需煤电 ' + fmt(calc.coalEnergyNeedYi, 1) + ' 亿kWh）</em></div>' +
          '<div class="s2-kpi"><span>迎峰月气电顶峰电量需求</span><strong>' + fmt(calc.gasPeakingEnergyYi, 1) + '<small>亿kWh</small></strong><em>气电装机 ' + fmt(pb.gasCapWanKw, 0) + ' 万kW · 折合顶峰 ' + fmt(calc.gasUtilHours, 0) + ' 小时</em></div>' +
          '<div class="s2-kpi"><span>晚高峰电源理论有效容量平衡差额</span><strong style="color:' + (calc.effectiveBalanceGapWanKw >= 0 ? '#0b7d70' : '#a13528') + '">' + signed(calc.effectiveBalanceGapWanKw, 0) + '<small>万kW</small></strong><em>扣 5% 备用；气象极值上界情景为 ' + signed(calc.effectiveBalanceGapCiHiWanKw, 0) + ' 万kW</em></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>' + esc(reg.name) + '月度全社会用电量（' + firstYm + ' 至 ' + lastYm + ' 情景试算）</h3>' +
            '<p class="s2-sub">' + esc(reg.dataFreshnessTier) + '。夏季用电量对气温的估计敏感度为 ' + fmt(reg.fittedParams.equivSummerPctPer1C, 2) + '%/℃。</p>' +
            renderMonthlyForecastSvg(reg.recentHistory36m, calc.fcRows) +
          '</div>' +
          '<div class="s2-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem">' +
              '<h3 style="margin:0">' + esc(stFit.stationName) + '站 36 年（1991—2026）GEV 重现期极值拟合与 95% 置信区间</h3>' +
              '<select data-gev-metric aria-label="气象极值拟合指标" style="font-size:0.8rem;padding:0.2rem 0.45rem">' +
                '<option value="gevPeakMonthCdd24"' + (state.gevMetric === 'gevPeakMonthCdd24' ? ' selected' : '') + '>夏峰单月最高制冷度日 CDD24</option>' +
                '<option value="gevPeakMonthCdd26"' + (state.gevMetric === 'gevPeakMonthCdd26' ? ' selected' : '') + '>夏峰单月尖峰制冷度日 CDD26</option>' +
                '<option value="gevMax5dHeatwaveCdd24"' + (state.gevMetric === 'gevMax5dHeatwaveCdd24' ? ' selected' : '') + '>连续 5 日最强热浪累积 CDD24</option>' +
                '<option value="gevPeakMonthHdd18"' + (state.gevMetric === 'gevPeakMonthHdd18' ? ' selected' : '') + '>冬峰单月最高采暖度日 HDD18</option>' +
              '</select>' +
            '</div>' +
            '<p class="s2-sub">广义极值分布（线性矩法）拟合参数：位置参数 ' + fmt(activeGev.mu, 2) + '，尺度参数 ' + fmt(activeGev.sigma, 2) + '，形状参数 ' + fmt(activeGev.xi, 3) + '（样本线性偏度 ' + fmt(activeGev.lSkewnessTau3, 3) + '）；同步配套 5 日去聚簇 POT-GPD 盛夏日均温极值（u=' + fmt(potSummer.threshold, 1) + '℃，10年一遇 ' + fmt(potSummer.returnLevels?.T10yr?.potEstimate, 2) + '℃，20年一遇 ' + fmt(potSummer.returnLevels?.T20yr?.potEstimate, 2) + '℃）。</p>' +
            renderGevReturnSvg(activeGev, gevUnit, stFit.stationName + ' 36年 GEV 极值重现期曲线') +
          '</div>' +
        '</div>' +
        (hasReplay ? '<section class="s2-card" style="min-width:0" data-b6-replay tabindex="-1" aria-label="月度基准检验"><p class="s2-sub">正在读取月度起报记录…</p></section>' : '') +
        '<div class="s2-card" style="border-left:4px solid ' + (bt.wapeWeatherCalPct > 6.0 ? '#c27716' : '#0b7d70') + '">' +
          '<h3>历史误差检验：实际天气回代，不作地区精度排名</h3>' +
          '<p class="s2-sub"><strong>' + esc(reg.name) + '：</strong>' + esc(reg.legacyWapeRangeNote) +
            (bt.missingMonths.length ? ' 未纳入的月份：' + esc(bt.missingMonths.join('、')) + '。' : '') + '</p>' +
          '<p class="s2-sub">回代按月滚动估计参数，使用目标月实际冷暖度日数和春节错期。试算仅按所选气温情景调整，未另计春节错期。加权绝对百分比误差（WAPE）为绝对误差之和除以实绩之和，不用于确定预测区间。气象极值的置信区间仅反映极值估计的不确定性。</p>' +
          '<p class="s2-sub"><strong>适用范围：</strong>' + esc(reg.structuralErrorNote) + '</p>' +
          '<div class="s2-grid2" style="margin-top:0.75rem">' +
            '<div><h4 style="margin:0 0 0.45rem;font-size:0.9rem;color:#173b34">历史检验 WAPE（深色为实际天气回代，灰色为沿用上年同月；各地检验期不同）</h4>' + renderCrossProvinceWapeBars(regions, reg.id) + '</div>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>重现期水平</th><th>GEV 点估计 (' + gevUnit + ')</th><th>Bootstrap 95% 置信区间</th><th>原始 Weibull 经验分位</th><th>POT-GPD 日均温峰值 (℃)</th></tr></thead><tbody>' +
              ['T2yr', 'T5yr', 'T10yr', 'T20yr'].map(tk => {
                const gr = activeGev.returnLevels?.[tk] || {};
                const pr = potSummer.returnLevels?.[tk] || {};
                return '<tr' + (tk === state.returnPreset ? ' class="is-total"' : '') + '>' +
                  '<td><strong>' + (gr.returnPeriodYr || tk.slice(1, -2)) + ' 年一遇</strong> <small>(36年期望' + fmt(gr.expectedExceedancesInSample, 2) + '次)</small></td>' +
                  '<td><strong>' + fmt(gr.gevEstimate, 1) + '</strong></td>' +
                  '<td>[' + fmt(gr.ci95Low, 1) + ', ' + fmt(gr.ci95High, 1) + ']</td>' +
                  '<td>' + fmt(gr.empiricalWeibull, 1) + '</td>' +
                  '<td>' + (pr.potEstimate ? (fmt(pr.potEstimate, 2) + ' <small>[' + fmt(pr.ci95Low, 2) + ',' + fmt(pr.ci95High, 2) + ']</small>') : '—') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>' +
          '</div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>逐月情景试算（单位：亿千瓦时）</h3>' +
            '<p class="s2-sub">采用上年同月用电量，只计一次当年增速。缺月按<a href="' + esc(basis.annual2025SourceUrl) + '" target="_blank" rel="noopener noreferrer">2025 年电量 ' + fmt(reg.annual2025YiKwh, 2) + '</a>及 ' + esc(basis.seasonalReferenceYears.join('、')) + ' 年各月均值占比分解估算。' +
            '对缺少 2026 年同期实绩的月份，先按 ' + fmt(basis.estimateGrowth2026Pct, 2) + '%（历史增速限定在 2%—9%）估算 2026 年基数，再按所选增速试算 2027 年电量。</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>试算月份</th><th>上年同月电量与来源</th><th>趋势值</th><th>气温调整量</th><th>情景值</th></tr></thead><tbody>' +
              calc.fcRows.map(r =>
                '<tr' + (r.ym === calc.peakFcRow.ym ? ' class="is-total"' : '') + '>' +
                  '<td><strong>' + r.ym + '</strong>' + (r.isSummerPeak ? ' <span class="s2-tag">迎峰度夏</span>' : (r.isWinterPeak ? ' <span class="s2-tag">迎峰度冬</span>' : '')) + '</td>' +
                  '<td>' + fmt(r.baseYiKwh, 2) + ' <small style="color:#5c746e">(' + esc(r.baseYm + ' ' + r.baseTag) + ')</small></td>' +
                  '<td>' + fmt(r.trendYiKwh, 2) + '</td>' +
                  '<td>' + signed(r.weatherDeltaYiKwh, 2) + '</td>' +
                  '<td><strong>' + fmt(r.forecastYiKwh, 2) + '</strong></td>' +
                '</tr>'
              ).join('') +
            '</tbody></table></div>' +
          '</div>' +
          '<div class="s2-card"><h3>迎峰高峰月（' + calc.peakFcRow.ym + '）晚高峰有效容量与煤气保供平衡校核表</h3>' +
            '<p class="s2-sub">严格区分装机容量与晚高峰有效支撑容量（晚峰日落时段光伏按 ' + fmt(state.eveningPvPct, 1) + '% 计入，枯水期降水亏缺率 ' + fmt(calc.inflowDeficitPct, 1) + '%）。水电折减仅作情景假设，降水量不等于实测来水量。</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>供需平衡分项</th><th>装机/基准规模 (万kW)</th><th>晚峰有效系数</th><th>晚峰有效容量 (万kW)</th></tr></thead><tbody>' +
              '<tr><td>统调煤电（扣受阻非停）</td><td>' + fmt(pb.coalCapWanKw, 0) + '</td><td>90.0%</td><td>' + fmt(calc.supplyBreakdown.firmCoal, 0) + '</td></tr>' +
              '<tr><td>燃气调峰机组</td><td>' + fmt(pb.gasCapWanKw, 0) + '</td><td>92.0%</td><td>' + fmt(calc.supplyBreakdown.firmGas, 0) + '</td></tr>' +
              '<tr><td>省内水电（按降水情景折减）</td><td>' + fmt(pb.hydroCapWanKw, 0) + '</td><td>' + fmt(pb.hydroCapWanKw > 0 ? calc.supplyBreakdown.firmHydro / pb.hydroCapWanKw * 100 : 0, 1) + '%</td><td>' + fmt(calc.supplyBreakdown.firmHydro, 0) + '</td></tr>' +
              '<tr><td>核电基荷</td><td>' + fmt(pb.nuclearCapWanKw, 0) + '</td><td>94.0%</td><td>' + fmt(calc.supplyBreakdown.firmNuclear, 0) + '</td></tr>' +
              '<tr><td>风电（高温静稳/覆冰折减）</td><td>' + fmt(pb.windCapWanKw, 0) + '</td><td>' + fmt(state.windPeakPct, 1) + '%</td><td>' + fmt(calc.supplyBreakdown.firmWind, 0) + '</td></tr>' +
              '<tr><td><strong>光伏（迎峰晚高峰 0%—5% 严控）</strong></td><td>' + fmt(pb.solarCapWanKw, 0) + '</td><td><strong>' + fmt(state.eveningPvPct, 1) + '%</strong></td><td><strong>' + fmt(calc.supplyBreakdown.firmSolarEvening, 0) + '</strong></td></tr>' +
              '<tr><td>4h 独立新型储能顶峰</td><td>' + fmt(pb.bess4hCapWanKw, 0) + '</td><td>80.0%</td><td>' + fmt(calc.supplyBreakdown.firmBess, 0) + '</td></tr>' +
              '<tr><td>跨省净受电（按送端降水情景折减）</td><td>' + signed(pb.westToEastSummerFirmWanKw, 0) + '</td><td>协议联动</td><td>' + signed(calc.supplyBreakdown.firmCrossProv, 0) + '</td></tr>' +
              '<tr class="is-total"><td><strong>电源侧理论有效供应合计</strong></td><td colspan="2">对比推算统调晚峰负荷 <strong>' + fmt(calc.projPeakLoadWanKw, 0) + '</strong> + 5%备用 <strong>' + fmt(calc.reserveReqWanKw, 0) + '</strong></td><td><strong>' + fmt(calc.totalEffectiveSupplyWanKw, 0) + '</strong></td></tr>' +
              '<tr class="is-total"><td><strong>晚高峰有效容量平衡差额</strong></td><td colspan="2">气象极值 95% 置信上界情景差额：<strong>' + signed(calc.effectiveBalanceGapCiHiWanKw, 0) + ' 万kW</strong></td><td style="color:' + (calc.effectiveBalanceGapWanKw >= 0 ? '#0b7d70' : '#a13528') + '"><strong>' + signed(calc.effectiveBalanceGapWanKw, 0) + ' 万kW</strong></td></tr>' +
            '</tbody></table></div>' +
          '</div>' +
        '</div>' +
        (reg.id === 'hn' ? (
          '<details class="s2-local-drawer" open><summary>海口月平均气温序列（<code>M5452145</code>）2024 年及 2026 年缺失月份 ERA5 校准补齐核查表（共 ' + (hkBridge.patchedMonthsCount || 23) + ' 个月）</summary>' +
            '<p class="s2-sub" style="margin-top:0.45rem">校准依据：利用 1996—2025 年（剔除 2024 缺口共 29 个完整年度）国家统计局海口站 <code>M5452145</code> 与 Open-Meteo ERA5 海口网格点同月配对均值差进行季节偏差订正（各月订正量介于 −0.48℃ 至 +0.40℃）。月均温补齐仅作资料对照，实际天气回代使用再分析度日数，不是起报时的气温预报。</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>补齐月份</th><th>ERA5 海口再分析月均温 (℃)</th><th>29年同月站点偏差订正 (℃)</th><th>衔接后月均温 (℃)</th></tr></thead><tbody>' +
              [...(hkBridge.patched2024Months || []), ...(hkBridge.patched2026Months || [])].map(x => '<tr><td><code>' + x.ym + '</code></td><td>' + fmt(x.era5RawC, 2) + '</td><td>' + signed(x.biasOffsetC, 3) + '</td><td><strong>' + fmt(x.calibratedC, 2) + '</strong></td></tr>').join('') +
            '</tbody></table></div>' +
          '</details>'
        ) : '') +
        '<details class="s2-local-drawer"><summary>导入本地非公开省区月度电量序列（<code>YYYY-MM,电量亿kWh</code> CSV）在浏览器运行内存即时滚动推算</summary>' +
          '<p class="s2-sub" style="margin-top:0.45rem">仅对年月匹配的基数采用本地导入值，其余月份沿用表列来源。导入不改变历史误差或气象参数，切换地区后清空。</p>' +
          '<input type="file" accept=".csv,.txt,.tsv" aria-label="导入本地月度电量序列" data-b6-file>' +
        '</details>';

      mount.replaceChildren(wrap);
      if (hasReplay) {
        const host = wrap.querySelector('[data-b6-replay]');
        mountMonthlyReplay(host, reg, state);
        wrap.querySelector('[data-replay-jump]').addEventListener('click', () => { host.focus(); host.scrollIntoView({block: 'start'}); });
      }

      wrap.querySelectorAll('[data-reg]').forEach(btn => {
        btn.addEventListener('click', () => {
          const nextReg = regions.find(r => r.id === btn.dataset.reg);
          if (!nextReg) return;
          syncRegionDefaults(nextReg);
          if (window.history?.replaceState && defaultFocusTab === 'forecast') {
            window.history.replaceState(window.history.state, '', '#tools/forecast/' + nextReg.id);
          }
          redraw();
        });
      });
      wrap.querySelector('[data-rp]').addEventListener('change', e => { state.returnPreset = e.target.value; redraw(); });
      wrap.querySelector('[data-cihi]').addEventListener('change', e => { state.useCiUpper = e.target.checked; redraw(); });
      wrap.querySelector('[data-hydro]').addEventListener('change', e => { state.hydroPreset = e.target.value; redraw(); });
      wrap.querySelector('[data-gev-metric]').addEventListener('change', e => { state.gevMetric = e.target.value; redraw(); });
      const clrBtn = wrap.querySelector('[data-b6-clear]');
      if (clrBtn) clrBtn.addEventListener('click', () => { state.customMemory = null; redraw(); });

      wrap.querySelectorAll('[data-sl]').forEach(inp => {
        inp.addEventListener('change', e => {
          state[e.target.dataset.sl] = Number(e.target.value);
          redraw();
        });
        inp.addEventListener('input', e => {
          const k = e.target.dataset.sl;
          const out = wrap.querySelector('[data-o="' + k + '"]');
          if (!out) return;
          const val = Number(e.target.value);
          if (k === 'growthPct') out.textContent = signed(val, 2) + '%';
          else if (k === 'manualDeltaT') out.textContent = signed(val, 1) + ' ℃';
          else if (k === 'netImportAdjPct') out.textContent = signed(val, 0) + '%';
          else out.textContent = fmt(val, 1) + '%';
        });
      });

      wrap.querySelector('[data-export-st]').addEventListener('click', () => {
        const headers = [
          'region', 'forecast_month', 'base_yi_kwh', 'base_source', 'trend_yi_kwh', 'weather_extreme_adj_yi_kwh',
          'forecast_yi_kwh', 'base_month', 'growth_pct', 'status', 'evaluation_basis', 'replay_wape_pct',
          'replay_start', 'replay_end', 'replay_months', 'annual_2025_source'
        ];
        const rows = calc.fcRows.map(r => [
          reg.name, r.ym, r.baseYiKwh.toFixed(2), r.baseTag, r.trendYiKwh.toFixed(2),
          r.weatherDeltaYiKwh.toFixed(2), r.forecastYiKwh.toFixed(2), r.baseYm, state.growthPct,
          '方法核验中·仅供情景试算', '实际天气回代，非事前预测精度或区间', bt.wapeWeatherCalPct,
          bt.windowStart, bt.windowEnd, bt.monthsEvaluated, basis.annual2025SourceUrl
        ]);
        downloadCSV('short-term-12m-forecast-' + reg.id + '.csv', headers, rows);
      });

      wrap.querySelector('[data-b6-file]').addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          if (state.regionId !== reg.id) return;
          const m = new Map();
          for (const line of String(reader.result || '').replace(/^\ufeff/, '').split(/\r?\n/)) {
            const parts = line.trim().split(/[,\t;]+/);
            if (parts.length >= 2 && /^\d{4}-\d{2}/.test(parts[0])) {
              const v = Number(parts[1]);
              if (Number.isFinite(v) && v > 0) m.set(parts[0].slice(0, 7), v);
            }
          }
          if (m.size < 6) {
            alert('未识别到至少 6 行有效的 YYYY-MM,电量(亿kWh) 记录。');
            return;
          }
          state.customMemory = {label: f.name + '（' + m.size + ' 个月，仅内存驻留）', elecMap: m};
          redraw();
        };
        reader.readAsText(f, 'utf-8');
      });
    }

    syncRegionDefaults(initial);
    redraw();
  }

  function renderShortTermForecast(mount) {
    mount.innerHTML =
      '<div id="b6-st-upgraded"></div>' +
      '<details class="s2-local-drawer" style="margin-top:1.1rem"><summary>旧版广东、海南单序列试算与合成示例（实际气温回代不代表事前预测精度）</summary>' +
        '<div id="b6-legacy-forecast" style="margin-top:0.8rem"></div>' +
      '</details>';
    renderShortTermWorkbenchInternal(mount.querySelector('#b6-st-upgraded'), 'forecast');
    const legacyDetails = mount.querySelector('details');
    const legacyHost = mount.querySelector('#b6-legacy-forecast');
    if (legacyDetails && legacyHost) {
      legacyDetails.addEventListener('toggle', () => {
        if (legacyDetails.open && !legacyHost.childElementCount && window.LabRealTools) {
          window.LabRealTools.forecast(legacyHost);
        }
      });
    }
  }


  window.LabFixedOrigin = {renderShortTermForecast,computeShortTerm12mAndPeakBalance};
})();
