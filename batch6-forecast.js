(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
  const signed = (v, d = 1) => Number.isFinite(Number(v)) ? (Number(v) >= 0 ? '+' : '−') + fmt(Math.abs(Number(v)), d) : '—';

  let benchPromise = null;
  function loadBenchmarks() {
    if (!benchPromise) {
      benchPromise = fetch('./data/forecast/dual-scale-forecast-benchmarks.json')
        .then(r => {
          if (!r.ok) throw new Error('dual-scale-forecast-benchmarks.json HTTP ' + r.status);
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
      '<div><strong>【本地非公开数据零留存安全机制】</strong> 下方本地 CSV 导入测算仅通过浏览器原生 <code>FileReader</code> 在当前标签页运行内存中即时运算，<strong>绝不发起网络上传请求，且绝不写入浏览器本地持久化存储</strong>；切换页面、刷新或点击清除按钮即从运行内存彻底销毁。' +
      (activeLabel ? ' <span class="s2-tag is-warn">当前内存激活：' + esc(activeLabel) + '</span>' : '') + '</div>' +
      (activeLabel ? '<div class="s2-privacy-actions"><button type="button" class="s2-btn is-danger" ' + clearAttr + '>立即清空内存数据</button></div>' : '') +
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
    const maxW = Math.max(15, ...regions.map(r => r.backtestSummary.wapeNaiveSameMonthPct));
    return '<div class="rt-bars">' + regions.map(r => {
      const bt = r.backtestSummary;
      const wNaive = Math.min(100, bt.wapeNaiveSameMonthPct / maxW * 100);
      const wFull = Math.min(100, bt.wapeWeatherCalPct / maxW * 100);
      const active = r.id === currentId;
      return '<div style="display:grid;grid-template-columns:86px 1fr 175px;align-items:center;gap:0.6rem;padding:0.28rem 0.4rem;border-radius:5px;' + (active ? 'background:#eef6f3;font-weight:600;' : '') + '">' +
        '<span>' + esc(r.name) + (r.id === 'hn' ? ' <small style="color:#b45309">[小基数]</small>' : '') + '</span>' +
        '<div style="position:relative;height:14px;background:#edf2f0;border-radius:4px;overflow:hidden" title="灰色为沿用上年同月WAPE，深色为度日与日历修正后WAPE">' +
          '<div style="position:absolute;left:0;top:0;bottom:0;width:' + wNaive.toFixed(1) + '%;background:#cbd8d3"></div>' +
          '<div style="position:absolute;left:0;top:2px;bottom:2px;width:' + wFull.toFixed(1) + '%;background:' + (bt.wapeWeatherCalPct > 6.5 ? '#c27716' : '#0b7d70') + ';border-radius:3px"></div>' +
        '</div>' +
        '<span style="text-align:right;font-size:0.82rem;color:#27443d"><strong>' + fmt(bt.wapeWeatherCalPct, 2) + '%</strong> <small style="color:#617a73">(未修正 ' + fmt(bt.wapeNaiveSameMonthPct, 2) + '%)</small></span>' +
      '</div>';
    }).join('') + '</div>';
  }

  // 万千瓦 × 小时 ÷ 10000 = 亿千瓦时。燃料上限为当月可供燃料折算的满负荷小时。
  function capMonthlyEnergy(ym, capacity, need, availablePct=100, fuelHours=null) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) ||
        ![capacity,need,availablePct].every(x=>Number.isFinite(x) && x>=0) ||
        availablePct>100 || (fuelHours!==null && !(Number.isFinite(fuelHours) && fuelHours>=0))) {
      throw new RangeError('请检查年月、装机、所需电量、可用率和燃料上限');
    }
    const [y,m] = ym.split('-').map(Number);
    const hours = new Date(Date.UTC(y,m,0)).getUTCDate()*24;
    const full = capacity*hours/10000;
    const limit = capacity*Math.min(hours*availablePct/100, fuelHours ?? hours)/10000;
    const supplied = Math.min(limit,need);
    return {hours, full, limit, supplied, pending:Math.max(0,need-supplied),
      usedHours:capacity>0 ? supplied*10000/capacity : null};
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
    const extraPeakCdd = state.linked?.summer ?? (Math.max(0, targetPeakCdd - normPeakCdd) + state.manualDeltaT * 28.0);
    const extraPeakCddHi = state.linked?.summer ?? (Math.max(0, targetPeakCddHi - normPeakCdd) + state.manualDeltaT * 28.0);
    const extraPeakHdd = Math.max(0, targetPeakHdd - normPeakHdd);

    // 同期实绩优先；缺测保留估计标注，避免把已经外推的本年值当作上年实绩。
    const valid = ([ym,v])=>/^\d{4}-(0[1-9]|1[0-2])$/.test(ym) && Number.isFinite(v) && v>0;
    const actual = new Map((reg.recentHistory36m || []).filter(valid));
    const customMap = new Map([...(state.customMemory?.elecMap || [])].filter(valid));
    const history = state.linked?.history ?? [...new Map([...actual,...customMap])].sort(([a],[b])=>a.localeCompare(b));
    const cutoff = state.linked?.asOf ?? history.at(-1)?.[0];
    const blocked = reason=>({blocked:true,reason,cutoff,history,fcRows:[]});
    if (!cutoff) return blocked('缺少本地区有效分月用电量。');
    const startHorizonYm = shiftYM(cutoff,1);
    const historical = cutoff < '2025-12';
    const bCdd = (reg.fittedParams.betaCdd24PctPerDegDay ?? 0.12) / 100.0;
    const bHdd = (reg.fittedParams.betaHdd18PctPerDegDay ?? 0.05) / 100.0;
    const gFrac = state.growthPct / 100.0;

    const fcRows = [];
    for (let i = 0; i < 12; i++) {
      const ym = shiftYM(startHorizonYm, i);
      const mm = ym.slice(5, 7);
      const mNum = Number(mm);
      const prevYm = shiftYM(ym, -12);
      if(state.linked){
        const point=state.linked.months[i];
        if(reg.id!==state.linked.id||point?.ym!==ym||!(point.forecastYiKwh>0))return blocked('研究情景的地区或月份与迎峰校核不一致');
        fcRows.push({...point});
        continue;
      }
      let baseVal, baseTag;
      if (customMap.has(prevYm)) {
        baseVal = customMap.get(prevYm);
        baseTag = prevYm + ' 本地导入';
      } else if (actual.has(prevYm)) {
        baseVal = actual.get(prevYm);
        baseTag = prevYm + (reg.id==='cn'&&mNum===12?' 全年减前11个月':prevYm<'2024' ? ' 历史月表' : ' 当月值');
      } else if(mNum<=2 && reg.janFebTotals?.[prevYm.slice(0,4)]>0) {
        const yr=prevYm.slice(0,4), total=reg.janFebTotals[yr];
        const other=yr+(mNum===1?'-02':'-01');
        const known=customMap.get(other) ?? actual.get(other);
        baseVal=known==null ? total/2 : total-known;
        if(!(baseVal>0))return blocked(yr+' 年已导入的单月值不小于前两月累计，请同时补入1月和2月用电量。');
        baseTag=prevYm+(known==null?' 估算（1—2月合计各半）':' 估算（1—2月合计扣除已知月份）');
      } else {
        // 只准使用标明年份的春节缺月估值，不以其他年度分摊数填补普通缺月。
        const anchor = reg.seasonalAnchor2026?.[mm];
        const janFeb = mNum<=2 && !anchor?.isActual2026 && anchor?.est2025BaseYiKwh>0 &&
          actual.has(prevYm.slice(0,4)+'-03');
        baseVal = janFeb && prevYm.startsWith('2026-') ? anchor.valueYiKwh :
                  janFeb && prevYm.startsWith('2025-') ? anchor.est2025BaseYiKwh : null;
        if (!(Number.isFinite(baseVal) && baseVal>0)) return blocked('缺少 ' + prevYm + ' 同期基数，请补齐截至 ' + cutoff + ' 的连续 12 个月用电量。');
        baseTag = prevYm + ' 基期估算（春节缺月，宜合并分析）';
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
    if (historical) return {historical,cutoff,history,fcRows,peakFcRow};
    const summerYear = Number(fcRows.find(r=>r.mm==='07').ym.slice(0,4));
    const baseSummerLoad = pb.summerPeakLoad2025WanKw * Math.pow(1.0 + gFrac,summerYear-2025);
    // Peak load temperature elasticity is sharper than monthly energy (~1.65x monthly sensitivity, capped reasonably)
    const peakLoadElasticityFrac = Math.min(0.24, Math.max(state.linked?-.24:0, bCdd * extraPeakCdd * 1.65));
    const peakLoadElasticityHiFrac = Math.min(0.30, Math.max(state.linked?-.24:0, bCdd * extraPeakCddHi * 1.65));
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
    const coalAvailCoef = (state.coalAvailablePct ?? 90) / 100;
    const gasAvailCoef = 0.92;
    const nucAvailCoef = 0.94;
    const hydroBaseFirmCoef = 0.66 * (1.0 - hydroDropFrac);
    const bessAvailCoef = 0.80;

    // 月度燃料折算小时约束不推定晚峰供气能力。若整月燃料连一个四小时窗口也不足，则相应收紧上限。
    const firmCoal = pb.coalCapWanKw * Math.min(coalAvailCoef,(state.coalFuelHours ?? 744)/4);
    const firmGas = pb.gasCapWanKw * Math.min(gasAvailCoef,(state.gasFuelHours ?? 235)/4);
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

    // 电量用月度假设，晚峰备用或光伏系数不触发气电增发。
    const fuelHours = state.coalFuelHours ?? null;
    const gasHours = state.gasFuelHours ?? 235;
    const crossPower = firmCrossProv;
    for (const row of fcRows) {
      const hours = capMonthlyEnergy(row.ym,0,0).hours;
      const other = (pb.hydroCapWanKw * Math.min(hours,390) * (1-hydroDropFrac) +
        pb.nuclearCapWanKw * Math.min(690,hours*nucAvailCoef) +
        pb.windCapWanKw * 165 + pb.solarCapWanKw * 118 + crossPower*520) / 1e4;
      const thermal = Math.max(0,row.forecastYiKwh - other);
      const gas = capMonthlyEnergy(row.ym,pb.gasCapWanKw,thermal*0.35,gasAvailCoef*100,gasHours);
      const coalNeed = thermal - gas.supplied;
      const coal = capMonthlyEnergy(row.ym,pb.coalCapWanKw,coalNeed,coalAvailCoef*100,fuelHours);
      row.energy = {other,gas,coalNeed,coal,excess:Math.max(0,other-row.forecastYiKwh)};
    }
    const {coal,gas,coalNeed} = peakFcRow.energy;
    const coalEnergyNeedYi = coalNeed, coalUtilHours = coal.usedHours ?? 0;
    const gasPeakingEnergyYi = gas.supplied, gasUtilHours = gas.usedHours ?? 0;
    const peakMonthDemandYi = peakFcRow.forecastYiKwh;
    return {
      fcRows, cutoff, history, historical, summerYear,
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

  async function renderShortTermWorkbenchInternal(mount, defaultFocusTab) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在加载气象参数和各地区的月度用电基数…</p></div>';
    let bench;
    try {
      bench = await loadBenchmarks();
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">读取短期滚动预测与极值分布基准失败：' + esc(err.message) + '</p>';
      return;
    }

    const ui=window.LabScenarioUI;
    if(ui)await ui.ready();
    const regions = bench.regionsShortTerm || [];
    const fits = bench.extremeFits14Stations || {};
    const hkBridge = bench.haikouTemperatureBridge || {};

    let state = {
      regionId: 'gd',
      growthPct: regions[0]?.defaultTrailingGrowthPct ?? 5.2,
      returnPreset: defaultFocusTab === 'security' ? 'T10yr' : 'normal', // 'normal' | 'T5yr' | 'T10yr' | 'T20yr'
      useCiUpper: false,
      manualDeltaT: 0.0,
      hydroPreset: defaultFocusTab === 'security' ? 'T10yr' : 'normal',
      netImportAdjPct: 0,
      eveningPvPct: regions[0]?.peakBalance?.defaultEveningPvFactorPct ?? 2.0,
      windPeakPct: regions[0]?.peakBalance?.defaultSummerWindFactorPct ?? 12.0,
      gevMetric: 'gevPeakMonthCdd24',
      coalAvailablePct:90, coalFuelHours:null, gasFuelHours:235,
      customMemory: null
    };

    let showNationalStress=false;
    if(ui?.isLinked()){
      state.regionId=ui.settings().supply;
      syncRegionDefaults(regions.find(r=>r.id===state.regionId));
    }
    function rerenderScenario(){
      if(ui?.isLinked()){
        state.regionId=ui.settings().supply;
        syncRegionDefaults(regions.find(r=>r.id===state.regionId));
        redraw();
      }else renderShortTermWorkbenchInternal(mount,defaultFocusTab);
    }

    function syncRegionDefaults(reg) {
      showNationalStress=false;
      state.customMemory = null;
      state.coalFuelHours=null; state.coalAvailablePct=90; state.gasFuelHours=235;
      state.growthPct = reg.defaultTrailingGrowthPct;
      state.eveningPvPct = reg.peakBalance.defaultEveningPvFactorPct;
      state.windPeakPct = reg.peakBalance.defaultSummerWindFactorPct;
      state.manualDeltaT = 0.0;
      if (reg.id === 'gz') state.gevMetric = 'gevPeakMonthHdd18';
      else state.gevMetric = 'gevPeakMonthCdd24';
    }

    function redraw() {
      const reg = regions.find(r => r.id === state.regionId) || regions[0];
      const stFit = fits[reg.station] || {};
      const priBasinFit = fits[reg.peakBalance.primaryBasin] || {};
      ui?.setPower(state);
      const calc = computeShortTerm12mAndPeakBalance(reg, stFit, priBasinFit, state);
      const picker = '<div class="s2-subtabs" role="group" aria-label="选择预测与迎峰校核省区">' +
          regions.map(r => '<button type="button" data-reg="' + r.id + '" aria-pressed="' + (r.id === state.regionId) + '">' + esc(r.name) + (r.latestObservedYm ? ' · 至' + esc(r.latestObservedYm) : '') + '</button>').join('') + '</div>';
      if(reg.id==='cn' && defaultFocusTab==='forecast' && !showNationalStress && !state.linked && window.NationalStudy){
        const wrap=document.createElement('div');
        wrap.innerHTML=picker+'<div data-nation></div><button type="button" class="s2-btn is-ghost" data-cn-stress>切换至12个月迎峰情景与本地月表导入</button>';
        mount.replaceChildren(wrap);
        wrap.querySelectorAll('[data-reg]').forEach(b=>b.addEventListener('click',()=>{
          state.regionId=b.dataset.reg;
          syncRegionDefaults(regions.find(q=>q.id===state.regionId));redraw();
        }));
        wrap.querySelector('[data-cn-stress]').onclick=()=>{showNationalStress=true;redraw()};
        window.NationalStudy.render(wrap.querySelector('[data-nation]'));
        return;
      }
      const link='<div class="s2-card" style="padding:13px 18px"><a style="color:#07675f;font-weight:700" href="#load/national">全国用电量预测 →</a>　<a style="color:#07675f;font-weight:700" href="#load/monthly">五省区月度用电与预测 →</a>　按同一批月份检验误差，核对累计与单月差异，推算今明两年用电量。</div>'+
        (reg.id==='cn'?'<p class="s2-sub">此处为迎峰情景。默认采用近六期增速，极端气温参数仅以广州站为例，春节两月基数按合计各半估算。全国年度预测采用十城气温修正，请查看上方全国页。再次选择全国总体可返回年度预测。</p>':'');
      const archive = link+'<details class="s2-local-drawer"><summary>'+esc(reg.name)+'历史回放 · '+reg.backtestSummary.windowStart+' 至 '+reg.backtestSummary.windowEnd+'（'+reg.backtestFullSeries.length+' 期）</summary>' +
        '<p>按当月实际天气和已知日历修正，历史回放 WAPE 为 '+fmt(reg.backtestSummary.wapeWeatherCalPct,2)+'%，仅用此前趋势为 '+fmt(reg.backtestSummary.wapeTrendOnlyPct,2)+'%，沿用上年同月为 '+fmt(reg.backtestSummary.wapeNaiveSameMonthPct,2)+'%。</p>'+
        '<p>WAPE 为各月绝对误差之和除以实绩总和。天气修正使用事后取得的当月气象数据，未检验未来天气预报误差。导入本地数据不会重算历史误差。</p>'+
        '<button type="button" class="s2-btn is-ghost" data-bt-export>下载全部 '+reg.backtestFullSeries.length+' 期回放明细</button></details>';
      const uploader = '<details class="s2-local-drawer"' + (calc.blocked || calc.historical?' open':'') + '><summary>补充本地区月度用电量</summary>' +
        '<p>导入 CSV，每行填写 YYYY-MM,电量（亿千瓦时）。同月优先采用导入值，可单独补入最新一个月。切换地区会清空导入数据。</p>' +
        '<input type="file" accept=".csv,.txt,.tsv" data-b6-file></details>';
      if (!stFit.gevPeakMonthCdd24 || !priBasinFit.gevDrySeasonDeficitPct) {
        calc.blocked=true; calc.reason='本站气温或对应流域的参数缺失，请核对气象资料。';
      }
      if (calc.blocked || calc.historical) {
        const wrap = document.createElement('div');
        wrap.className='s2-wrap';
        wrap.innerHTML=(ui?ui.powerPanel(state):'')+privacyNoticeHtml(state.customMemory?.label || '', 'data-b6-clear') + picker + archive +
          '<section class="s2-card"><h3>'+esc(reg.name)+' · 暂停当前滚动预测与迎峰校核</h3>' +
          (calc.blocked ? '<p>'+esc(calc.reason)+'</p>' :
            '<p>本地区月表截至 '+calc.cutoff+'，只能回放 '+calc.fcRows[0].ym+' 至 '+calc.fcRows.at(-1).ym+' 的历史情景。年度总量不能代替分月实绩。补齐近期基数后可继续测算。</p>' +
            '<details><summary>查看历史情景（使用当前模型参数，不计入回测）</summary>' +
            renderMonthlyForecastSvg(calc.history,calc.fcRows)+'</details>') + '</section>' + uploader;
        mount.replaceChildren(wrap);
        bindInputs(wrap);
        return;
      }
      const bt = reg.backtestSummary;
      const pb = reg.peakBalance;

      const peakEnergy = calc.peakFcRow.energy;
      const pendingMonths = calc.fcRows.filter(r=>r.energy.coal.pending>1e-8);
      const worst = calc.fcRows.reduce((a,b)=>a.energy.coal.pending>=b.energy.coal.pending?a:b);
      const sum12Fc = calc.fcRows.reduce((s, r) => s + r.forecastYiKwh, 0);
      const sum12Base = calc.fcRows.reduce((s, r) => s + r.baseYiKwh, 0);
      const yoy12Pct = sum12Base > 0 ? ((sum12Fc / sum12Base) - 1.0) * 100.0 : 0.0;

      const activeGev = stFit[state.gevMetric] || {};
      const gevUnit = state.gevMetric === 'gevDrySeasonDeficitPct' ? '%' : '℃·日';
      const potSummer = stFit.potSummerDailyTmean || {};

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        (ui?ui.powerPanel(state):'')+
        (state.linked?'':privacyNoticeHtml(state.customMemory ? state.customMemory.label : '', 'data-b6-clear')) +
        '<details class="gov-guardrail-box" style="margin:0"><summary><strong>【35+ 年 ERA5 气象基线与 GEV/POT 极值拟合口径说明】</strong>（点击展开方法细节）</summary><div>' +
          '气象参数来自站内 1991—2026 年 ERA5 再分析资料，常年值取 1991—2020 年。2026 年为在更新年度。海口站缺测月份采用 ERA5 与历史观测配对订正。' +
          '重现期和区间来自历史拟合。月度电量按上年同月基数、设定增速及度日数修正推算。下方历史误差对应原回测模型，不能据此认定本次情景的预测精度。' +
        '</div></details>' +
        picker + archive +
        '<div class="s2-toolbar">' +
          '<label>迎峰极端气温重现期（GEV拟合） <select data-rp>' +
            '<option value="normal"' + (state.returnPreset === 'normal' ? ' selected' : '') + '>1991—2020 常年值基准（平温年）</option>' +
            '<option value="T5yr"' + (state.returnPreset === 'T5yr' ? ' selected' : '') + '>五年一遇高温/寒潮（GEV p=0.20）</option>' +
            '<option value="T10yr"' + (state.returnPreset === 'T10yr' ? ' selected' : '') + '>十年一遇高温/寒潮（GEV p=0.10）</option>' +
            '<option value="T20yr"' + (state.returnPreset === 'T20yr' ? ' selected' : '') + '>二十年一遇极端热浪/寒潮（GEV p=0.05）</option>' +
          '</select></label>' +
          '<label><input type="checkbox" data-cihi' + (state.useCiUpper ? ' checked' : '') + (state.returnPreset === 'normal' ? ' disabled' : '') + '> 按 GEV 95% 置信区间上界做极端压力校核</label>' +
          '<label>前期送端水电流域来水（' + esc(priBasinFit.stationName) + '） <select data-hydro>' +
            '<option value="normal"' + (state.hydroPreset === 'normal' ? ' selected' : '') + '>平水年（1991—2020 均值）</option>' +
            '<option value="T5yr"' + (state.hydroPreset === 'T5yr' ? ' selected' : '') + '>五年一遇偏枯（枯水期降水亏缺 ' + fmt(priBasinFit.gevDrySeasonDeficitPct?.returnLevels?.T5yr?.gevEstimate, 1) + '%）</option>' +
            '<option value="T10yr"' + (state.hydroPreset === 'T10yr' ? ' selected' : '') + '>十年一遇枯水（枯水期降水亏缺 ' + fmt(priBasinFit.gevDrySeasonDeficitPct?.returnLevels?.T10yr?.gevEstimate, 1) + '%）</option>' +
            '<option value="T20yr"' + (state.hydroPreset === 'T20yr' ? ' selected' : '') + '>二十年一遇特枯（枯水期降水亏缺 ' + fmt(priBasinFit.gevDrySeasonDeficitPct?.returnLevels?.T20yr?.gevEstimate, 1) + '%）</option>' +
          '</select></label>' +
          '<button type="button" class="s2-btn is-ghost" data-export-st>导出逐月预测及电量平衡 CSV</button>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>内生基础用电增速</span><output data-o="growthPct">' + signed(state.growthPct, 1) + '%</output></div>' +
            '<input type="range" data-sl="growthPct" min="-3" max="14" step="0.1" value="' + state.growthPct + '">' +
            '<small>情景默认增速，参考该地区历史趋势（' + signed(reg.defaultTrailingGrowthPct, 2) + '%）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>额外手动气温微调</span><output data-o="manualDeltaT">' + signed(state.manualDeltaT, 1) + ' ℃</output></div>' +
            '<input type="range" data-sl="manualDeltaT" min="-2.0" max="2.5" step="0.1" value="' + state.manualDeltaT + '">' +
            '<small>叠加在所选 GEV 重现期情景之上的盛夏均温偏移</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>迎峰晚高峰光伏置信出力系数</span><output data-o="eveningPvPct">' + fmt(state.eveningPvPct, 1) + '%</output></div>' +
            '<input type="range" data-sl="eveningPvPct" min="0" max="5" step="0.5" value="' + state.eveningPvPct + '">' +
            '<small>严格执行 0%—5% 晚峰置信容量护栏（光伏装机 ' + fmt(pb.solarCapWanKw, 0) + ' 万kW）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>迎峰高峰风电置信出力系数</span><output data-o="windPeakPct">' + fmt(state.windPeakPct, 1) + '%</output></div>' +
            '<input type="range" data-sl="windPeakPct" min="4" max="28" step="1" value="' + state.windPeakPct + '">' +
            '<small>副高高温静稳或寒潮覆冰期间风电有效出力折减（风电 ' + fmt(pb.windCapWanKw, 0) + ' 万kW）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>跨省净受电 / 外送协议规模调整</span><output data-o="netImportAdjPct">' + signed(state.netImportAdjPct, 0) + '%</output></div>' +
            '<input type="range" data-sl="netImportAdjPct" min="-25" max="25" step="1" value="' + state.netImportAdjPct + '">' +
            '<small>基准跨省净受入 ' + signed(pb.westToEastSummerFirmWanKw, 0) + ' 万kW（负值为净外送省）</small></div>' +
        '</div>' +
        '<section class="s2-card balance-cap"><h3>月度电量能否安排</h3>' +
          '<p>基数截至 ' + calc.cutoff + '。' + (pendingMonths.length ?
            '按当前假设，未来 12 个月中有 <strong>' + pendingMonths.length + ' 个月</strong>需另行安排电量，其中 ' + worst.ym +
            ' 最高，为 <strong>' + fmt(worst.energy.coal.pending,2) + ' 亿千瓦时</strong>。应进一步核实外购电和其他电源增发条件。' :
            '按当前假设，各月煤电需求均在可发范围内。') + '待替代电量与夏季晚峰容量余缺分别测算，不能直接认定为实际缺电。</p>' +
          '<div class="s2-toolbar"><label>煤电可用率（%） <input type="number" min="0" max="100" step="any" data-limit="coalAvailablePct" value="'+state.coalAvailablePct+'"></label>' +
          '<label>月供煤折合小时 <input type="number" min="0" max="744" step="any" placeholder="未设上限" data-limit="coalFuelHours" value="'+(state.coalFuelHours??'')+'"></label>' +
          '<label>月供气折合小时 <input type="number" min="0" max="744" step="any" data-limit="gasFuelHours" value="'+state.gasFuelHours+'"></label>' +
          '<button type="button" class="s2-btn is-ghost" data-limit-reset>恢复默认假设</button></div>' +
          '<p class="s2-sub">按未来各月统一设置。煤电可发上限取装机按当月日历小时及可用率折算的电量与供煤可发电量两者中的较小值。供煤留空时仅校核容量。气电按剩余火电需求的 35%、可用容量及供气上限三者取小。</p>' +
          '<div class="s2-table-wrap"><table class="s2-table"><caption>逐月电量平衡（亿千瓦时）</caption><thead><tr><th>月份</th><th>日历小时</th><th>用电需求</th><th>非火电及净受入</th><th>气电安排</th><th>所需煤电</th><th>煤电可发上限</th><th>煤电安排</th><th>待替代</th><th>待消纳</th></tr></thead><tbody>' +
          calc.fcRows.map(r=>{
            const e=r.energy,c=e.coal;
            return '<tr'+(c.pending>1e-8?' class="is-total"':'')+'><th scope="row">'+r.ym+'</th><td>'+c.hours+'</td>'+
              [r.forecastYiKwh,e.other,e.gas.supplied,e.coalNeed,c.limit,c.supplied,c.pending,e.excess].map(v=>'<td>'+fmt(v,2)+'</td>').join('')+'</tr>';
          }).join('')+'</tbody></table></div>' +
          '<p class="s2-sub">水电按 390 小时并计入偏枯折减，核电按 690 小时且不超过日历小时的 94%，风电按 165 小时，光伏按 118 小时。跨省净受入按调整后功率乘 520 小时折算。以上均为情景参数。储能仅计顶峰能力。</p></section>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>未来 12 个月情景电量</span><strong>' + fmt(sum12Fc, 1) + '<small>亿kWh</small></strong><em>较基准期 ' + signed(yoy12Pct, 2) + '%（含估算基数 ' + calc.fcRows.filter(r=>r.baseTag.includes('估算')).length + ' 个月）</em></div>' +
          '<div class="s2-kpi"><span>原回测模型的历史 WAPE</span><strong style="color:' + (bt.wapeWeatherCalPct > 6.0 ? '#b45309' : '#0b7d70') + '">' + fmt(bt.wapeWeatherCalPct, 2) + '%<small>MAPE ' + fmt(bt.mapeWeatherCalPct, 2) + '%</small></strong><em>未修正上年同月 ' + fmt(bt.wapeNaiveSameMonthPct, 2) + '%（' + bt.monthsEvaluated + ' 个月检验）</em></div>' +
          '<div class="s2-kpi"><span>' + calc.peakFcRow.ym + ' 煤电安排利用小时</span><strong>' + fmt(calc.coalUtilHours,1) + '<small>小时</small></strong><em>日历上限 ' + peakEnergy.coal.hours + ' 小时，安排 ' + fmt(peakEnergy.coal.supplied,2) + ' 亿千瓦时</em></div>' +
          '<div class="s2-kpi"><span>' + calc.peakFcRow.ym + ' 气电安排电量</span><strong>' + fmt(calc.gasPeakingEnergyYi, 1) + '<small>亿kWh</small></strong><em>气电装机 ' + fmt(pb.gasCapWanKw, 0) + ' 万kW · 折合顶峰 ' + fmt(calc.gasUtilHours, 0) + ' 小时</em></div>' +
          '<div class="s2-kpi"><span>' + calc.summerYear + ' 年夏季晚峰容量余缺</span><strong style="color:' + (calc.effectiveBalanceGapWanKw >= 0 ? '#0b7d70' : '#a13528') + '">' + signed(calc.effectiveBalanceGapWanKw, 0) + '<small>万kW</small></strong><em>扣5%备用后裕度；95%置信上界下为 ' + signed(calc.effectiveBalanceGapCiHiWanKw, 0) + ' 万kW</em></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>' + esc(reg.name) + '月度全社会用电情景预测轨迹（' + calc.fcRows[0].ym + ' 至 ' + calc.fcRows.at(-1).ym + '）</h3>' +
            '<p class="s2-sub">实绩范围　' + esc(state.linked?'滚动台账至 '+calc.cutoff:reg.dataFreshnessTier) + '。夏季度日弹性约 +' + fmt(reg.fittedParams.equivSummerPctPer1C, 2) + '%/℃。</p>' +
            renderMonthlyForecastSvg(calc.history, calc.fcRows) +
          '</div>' +
          '<div class="s2-card">' +
            '<div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.35rem">' +
              '<h3 style="margin:0">' + esc(stFit.stationName) + '站 36 年（1991—2026）GEV 重现期极值拟合与 95% 置信区间</h3>' +
              '<select data-gev-metric style="font-size:0.8rem;padding:0.2rem 0.45rem">' +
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
        '<div class="s2-card" style="border-left:4px solid ' + (bt.wapeWeatherCalPct > 6.0 ? '#c27716' : '#0b7d70') + '">' +
          '<h3>历史预测误差与适用范围 · ' + esc(bt.windowStart) + ' 至 ' + esc(bt.windowEnd) + '</h3>' +
          '<p class="s2-sub"><strong>当前省区（' + esc(reg.name) + '）精度评定：' + esc(reg.accuracyGrade) + '</strong> —— ' + esc(reg.legacyWapeRangeNote) + '。</p>' +
          '<p class="s2-sub" style="margin-top:0.35rem;color:#27443d"><strong>统计成因说明：</strong>' + esc(reg.structuralErrorNote) + '</p>' +
          '<div class="s2-grid2" style="margin-top:0.75rem">' +
            '<div><h4 style="margin:0 0 0.45rem;font-size:0.9rem;color:#173b34">11 区域历史回测 WAPE（检验期间各异）（深色为度日日历修正后，浅灰底为未修正沿用上年同月）</h4>' + renderCrossProvinceWapeBars(regions, reg.id) + '</div>' +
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
          '<div class="s2-card"><h3>未来 12 个月滚动预测逐月明细表（单位：亿千瓦时）</h3><p class="s2-sub">基数中有 ' + calc.fcRows.filter(r=>r.baseTag.includes('估算')).length + ' 个月为估算。' + (state.linked?'按当前研究情景分配 1—2 月电量，项目按投产月份单列。':'五省区 1—2 月缺单月基数时按合计各半估算。') + '</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>预测月份</th><th>基准期电量与来源</th><th>内生趋势推算</th><th>气象与日历修正</th>'+(state.linked?'<th>项目净修正</th>':'')+'<th>情景预测值</th></tr></thead><tbody>' +
              calc.fcRows.map(r =>
                '<tr' + (r.ym === calc.peakFcRow.ym ? ' class="is-total"' : '') + '>' +
                  '<td><strong>' + r.ym + '</strong>' + (r.isSummerPeak ? ' <span class="s2-tag">迎峰度夏</span>' : (r.isWinterPeak ? ' <span class="s2-tag">迎峰度冬</span>' : '')) + '</td>' +
                  '<td>' + fmt(r.baseYiKwh, 1) + ' <small style="color:#5c746e">(' + esc(r.baseTag) + ')</small></td>' +
                  '<td>' + fmt(r.trendYiKwh, 1) + '</td>' +
                  '<td>' + signed(r.weatherDeltaYiKwh, 1) + '</td>' +
                  (state.linked?'<td>'+signed(r.projectDelta,4)+'</td>':'')+
                  '<td><strong>' + fmt(r.forecastYiKwh, 1) + '</strong></td>' +
                '</tr>'
              ).join('') +
            '</tbody></table></div>' +
          '</div>' +
          '<div class="s2-card"><h3>' + calc.summerYear + ' 年夏季晚峰容量校核</h3>' +
            '<p class="s2-sub">以 2025 年夏峰负荷为基准，逐年按设定增速外推，叠加高温修正。气电可用率按 92%，备用按负荷的 5% 计。假设燃料可优先保障连续 4 小时晚峰，实际检修和分时供气尚需核实。（晚峰日落时段光伏按 ' + fmt(state.eveningPvPct, 1) + '% 计入，送端流域枯水亏缺率 ' + fmt(calc.inflowDeficitPct, 1) + '%）。</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>供需平衡分项</th><th>装机/基准规模 (万kW)</th><th>晚峰有效系数</th><th>晚峰有效容量 (万kW)</th></tr></thead><tbody>' +
              '<tr><td>统调煤电（扣受阻非停）</td><td>' + fmt(pb.coalCapWanKw, 0) + '</td><td>' + fmt(100*calc.supplyBreakdown.firmCoal/(pb.coalCapWanKw||1),1) + '%</td><td>' + fmt(calc.supplyBreakdown.firmCoal, 0) + '</td></tr>' +
              '<tr><td>燃气调峰机组</td><td>' + fmt(pb.gasCapWanKw, 0) + '</td><td>' + fmt(100*calc.supplyBreakdown.firmGas/(pb.gasCapWanKw||1),1) + '%</td><td>' + fmt(calc.supplyBreakdown.firmGas, 0) + '</td></tr>' +
              '<tr><td>省内水电（联动流域丰枯）</td><td>' + fmt(pb.hydroCapWanKw, 0) + '</td><td>' + fmt(pb.hydroCapWanKw > 0 ? calc.supplyBreakdown.firmHydro / pb.hydroCapWanKw * 100 : 0, 1) + '%</td><td>' + fmt(calc.supplyBreakdown.firmHydro, 0) + '</td></tr>' +
              '<tr><td>核电基荷</td><td>' + fmt(pb.nuclearCapWanKw, 0) + '</td><td>94.0%</td><td>' + fmt(calc.supplyBreakdown.firmNuclear, 0) + '</td></tr>' +
              '<tr><td>风电（高温静稳/覆冰折减）</td><td>' + fmt(pb.windCapWanKw, 0) + '</td><td>' + fmt(state.windPeakPct, 1) + '%</td><td>' + fmt(calc.supplyBreakdown.firmWind, 0) + '</td></tr>' +
              '<tr><td><strong>光伏（迎峰晚高峰 0%—5% 严控）</strong></td><td>' + fmt(pb.solarCapWanKw, 0) + '</td><td><strong>' + fmt(state.eveningPvPct, 1) + '%</strong></td><td><strong>' + fmt(calc.supplyBreakdown.firmSolarEvening, 0) + '</strong></td></tr>' +
              '<tr><td>4h 独立新型储能顶峰</td><td>' + fmt(pb.bess4hCapWanKw, 0) + '</td><td>80.0%</td><td>' + fmt(calc.supplyBreakdown.firmBess, 0) + '</td></tr>' +
              '<tr><td>跨省净受电（联动送端来水）</td><td>' + signed(pb.westToEastSummerFirmWanKw, 0) + '</td><td>协议联动</td><td>' + signed(calc.supplyBreakdown.firmCrossProv, 0) + '</td></tr>' +
              '<tr class="is-total"><td><strong>电源侧理论有效供应合计</strong></td><td colspan="2">对比推算统调晚峰负荷 <strong>' + fmt(calc.projPeakLoadWanKw, 0) + '</strong> + 5%备用 <strong>' + fmt(calc.reserveReqWanKw, 0) + '</strong></td><td><strong>' + fmt(calc.totalEffectiveSupplyWanKw, 0) + '</strong></td></tr>' +
              '<tr class="is-total"><td><strong>晚高峰有效容量平衡差额</strong></td><td colspan="2">GEV 95%置信区间上界压力差额：<strong>' + signed(calc.effectiveBalanceGapCiHiWanKw, 0) + ' 万kW</strong></td><td style="color:' + (calc.effectiveBalanceGapWanKw >= 0 ? '#0b7d70' : '#a13528') + '"><strong>' + signed(calc.effectiveBalanceGapWanKw, 0) + ' 万kW</strong></td></tr>' +
            '</tbody></table></div>' +
          '</div>' +
        '</div>' +
        (reg.id === 'hn' ? (
          '<details class="s2-local-drawer" open><summary>海口月平均气温序列（<code>M5452145</code>）2024 年及 2026 年缺失月份 ERA5 校准补齐核查表（共 ' + (hkBridge.patchedMonthsCount || 23) + ' 个月）</summary>' +
            '<p class="s2-sub" style="margin-top:0.45rem">校准依据：利用 1996—2025 年（剔除 2024 缺口共 29 个完整年度）国家统计局海口站 <code>M5452145</code> 与 Open-Meteo ERA5 海口网格点同月配对均值差进行季节偏差订正（各月订正量介于 −0.48℃ 至 +0.40℃），彻底打通 2023—2026 连续 43 个月样本外滚动回测链条。</p>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>补齐月份</th><th>ERA5 海口实测月均温 (℃)</th><th>29年同月站点偏差订正 (℃)</th><th>衔接后月均温 (℃)</th></tr></thead><tbody>' +
              (hkBridge.patched2024Months || []).map(x => '<tr><td><code>' + x.ym + '</code></td><td>' + fmt(x.era5RawC, 2) + '</td><td>' + signed(x.biasOffsetC, 3) + '</td><td><strong>' + fmt(x.calibratedC, 2) + '</strong></td></tr>').join('') +
            '</tbody></table></div>' +
          '</details>'
        ) : '') +
        uploader;

      mount.replaceChildren(wrap);

      bindInputs(wrap);
      wrap.querySelector('[data-rp]').addEventListener('change', e => { state.returnPreset = e.target.value; redraw(); });
      wrap.querySelector('[data-cihi]').addEventListener('change', e => { state.useCiUpper = e.target.checked; redraw(); });
      wrap.querySelector('[data-hydro]').addEventListener('change', e => { state.hydroPreset = e.target.value; ui?.keepPower(state); redraw(); });
      wrap.querySelector('[data-gev-metric]').addEventListener('change', e => { state.gevMetric = e.target.value; redraw(); });
      wrap.querySelectorAll('[data-sl]').forEach(inp => {
        inp.addEventListener('change', e => {
          state[e.target.dataset.sl] = Number(e.target.value);
          ui?.keepPower(state);
          redraw();
        });
        inp.addEventListener('input', e => {
          const k = e.target.dataset.sl;
          const out = wrap.querySelector('[data-o="' + k + '"]');
          if (!out) return;
          const val = Number(e.target.value);
          if (k === 'growthPct') out.textContent = signed(val, 1) + '%';
          else if (k === 'manualDeltaT') out.textContent = signed(val, 1) + ' ℃';
          else if (k === 'netImportAdjPct') out.textContent = signed(val, 0) + '%';
          else out.textContent = fmt(val, 1) + '%';
        });
      });

      wrap.querySelectorAll('[data-limit]').forEach(el=>el.addEventListener('change',()=>{
        const k=el.dataset.limit;
        if (el.value==='' && k==='coalFuelHours') state[k]=null;
        else if (!el.validity.valid || !Number.isFinite(el.valueAsNumber)) {
          el.value=state[k]??''; return;
        } else state[k]=el.valueAsNumber;
        ui?.keepPower(state);
        redraw();
      }));
      wrap.querySelector('[data-limit-reset]').addEventListener('click',()=>{
        Object.assign(state,{coalAvailablePct:90,coalFuelHours:null,gasFuelHours:235});ui?.keepPower(state);redraw();
      });
      wrap.querySelector('[data-export-st]').addEventListener('click', () => {
        const headers = ['region', 'forecast_month', 'base_yi_kwh', 'base_source', 'trend_yi_kwh', 'weather_extreme_adj_yi_kwh', 'forecast_yi_kwh', 'historical_wape_pct', 'evaluation_basis','日历小时','煤电装机(万千瓦)','煤电可用率(%)','月供煤折合小时(空为未设限)','月供气折合小时','非火电及净受入(亿千瓦时)','气电安排(亿千瓦时)','煤电需求(亿千瓦时)','煤电可发上限(亿千瓦时)','煤电安排(亿千瓦时)','待替代电量(亿千瓦时)','待消纳电量(亿千瓦时)','夏季晚峰年份','夏季晚峰容量余缺(万千瓦，同年勿累加)','增速(%)','气温情景','气温微调(℃)','来水情景','净受入调整(%)','晚峰光伏(%)','晚峰风电(%)','用途'];
        const rows = calc.fcRows.map(r => [
          reg.name, r.ym, r.baseYiKwh.toFixed(2), r.baseTag, r.trendYiKwh.toFixed(2),
          r.weatherDeltaYiKwh.toFixed(2), r.forecastYiKwh.toFixed(2), bt.wapeWeatherCalPct, '实际天气回代，不代表事前预测精度',
          r.energy.coal.hours,pb.coalCapWanKw,state.coalAvailablePct,state.coalFuelHours,state.gasFuelHours,
          ...[r.energy.other,r.energy.gas.supplied,r.energy.coalNeed,r.energy.coal.limit,r.energy.coal.supplied,r.energy.coal.pending,r.energy.excess].map(v=>v.toFixed(2)),
          calc.summerYear,calc.effectiveBalanceGapWanKw.toFixed(2),state.growthPct,state.linked?'采用滚动电量，气温假设见调整假设列':state.returnPreset+(state.useCiUpper?'（上界）':''),state.linked?'':state.manualDeltaT,state.hydroPreset,state.netImportAdjPct,state.eveningPvPct,state.windPeakPct,'情景估算，待替代电量不能直接认定为缺电'
        ]);
        if(ui){
          headers.push('研究方案','资料版本','调整假设','1 月占比（%）','项目净修正（亿千瓦时）');
          rows.forEach((row,i)=>row.push(...ui.exportMeta(state.linked,reg.id),calc.fcRows[i].projectDelta??0));
        }
        downloadCSV('short-term-12m-forecast-' + reg.id + '.csv', headers, rows);
      });

    }

    function bindInputs(wrap) {
      ui?.afterPower(wrap,state,rerenderScenario);
      wrap.querySelectorAll('[data-reg]').forEach(btn=>btn.addEventListener('click',()=>{
        if(state.regionId===btn.dataset.reg) {
          if(showNationalStress&&state.regionId==='cn'){showNationalStress=false;redraw()}
          return;
        }
        state.regionId = btn.dataset.reg;
        syncRegionDefaults(regions.find(r=>r.id===state.regionId));
        redraw();
      }));
      wrap.querySelector('[data-bt-export]').addEventListener('click',()=>{
        const reg=regions.find(r=>r.id===state.regionId);
        downloadCSV('monthly-replay-'+reg.id+'.csv',
          ['地区','月份','用电实绩(亿千瓦时)','上年同月(亿千瓦时)','趋势推算(亿千瓦时)','实际天气及日历修正(亿千瓦时)','修正绝对误差(亿千瓦时)','绝对百分比误差(%)','制冷度日差','采暖度日差','春节权重差','说明'],
          reg.backtestFullSeries.map(x=>[reg.name,x.ym,x.actual,x.base,x.predTrend,x.predWeatherCal,
            Math.abs(x.actual-x.predWeatherCal).toFixed(6),x.apePct,x.dCdd24,x.dHdd18,x.dCny,'历史回放，使用当月实际天气']));
      });
      wrap.querySelector('[data-b6-clear]')?.addEventListener('click',()=>{state.customMemory=null;redraw();});
      wrap.querySelector('[data-b6-file]').addEventListener('change', e => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          if(!wrap.isConnected) return;
          const m = new Map();
          for (const line of String(reader.result || '').replace(/^\ufeff/, '').split(/\r?\n/)) {
            if(!line.trim())continue;
            const parts = line.trim().split(/[,\t;]/).map(v=>v.trim());
            if(!m.size && /^(月份|年月|month|ym|YYYY-MM)$/i.test(parts[0]))continue;
            if(parts.length!==2 || !/^\d{4}-(0[1-9]|1[0-2])$/.test(parts[0])){
              alert('请核对月份格式，每行应为 YYYY-MM,电量。');return;
            }
            if (parts.length >= 2 && /^\d{4}-(0[1-9]|1[0-2])$/.test(parts[0])) {
              const v = Number(parts[1]);
              if (m.has(parts[0])) { alert('月份重复，请核对 ' + parts[0]); return; }
              if (!(Number.isFinite(v) && v>0)) { alert('电量应为正数，请核对 '+parts[0]);return; }
              m.set(parts[0],v);
            }
          }
          if (!m.size) {alert('请提供 YYYY-MM,电量 格式的有效记录。');return;}
          state.customMemory = {label: f.name + '（' + m.size + ' 个月，仅内存驻留）', elecMap: m};
          redraw();
        };
        reader.readAsText(f, 'utf-8');
      });
    }

    redraw();
  }

  function renderShortTermForecast(mount) {
    mount.innerHTML =
      '<div id="b6-st-upgraded"></div>' +
      '<details class="s2-local-drawer" style="margin-top:1.1rem"><summary>查看广东、海南单序列预测与合成算例</summary>' +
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

  function renderPeakSecurityCheck(mount) {
    mount.innerHTML =
      '<div id="b6-sec-upgraded"></div>' +
      '<details class="s2-local-drawer"><summary>补充查看广东单月发用电平衡</summary><div id="b6-sec-classic"></div></details>';
    const details=mount.querySelector('details');
    details.addEventListener('toggle',()=>{
      const box=mount.querySelector('#b6-sec-classic');
      if(details.open && !box.childElementCount && window.LabRealTools)window.LabRealTools.balance(box);
    });
    renderShortTermWorkbenchInternal(mount.querySelector('#b6-sec-upgraded'), 'security');
  }

  /* =========================================================================
   * MODULE B: 中长期（“十五五”至 2035 年）多情景需求与双口径最高负荷预测工作台 (#tools/midlong-forecast)
   * ========================================================================= */

  function computeMidLongTrajectory(reg, scSpec, state) {
    const b = reg.base2025;
    // Step 1: Strictly strip 2025 stock of emerging drivers from base sectors (ZERO double-counting!)
    const strippedTraditional2025 = Math.max(
      10.0,
      b.totalDemandYiKwh - b.stock2025AidcYiKwh - b.stock2025EvTotalYiKwh - b.stock2025GreenH2YiKwh
    );

    const g1 = state.tradCagr26_30 / 100.0;
    const g2 = state.tradCagr31_35 / 100.0;

    // Smooth piecewise compound / S-curve interpolation for 2026..2035 emerging drivers
    const interp = (v25, v30, v35, yr) => {
      if (yr <= 2025) return v25;
      if (yr <= 2030) {
        const frac = (yr - 2025) / 5.0;
        return v25 + (v30 - v25) * Math.pow(frac, 1.08);
      }
      const frac = (yr - 2030) / 5.0;
      return v30 + (v35 - v30) * Math.pow(frac, 0.96);
    };

    // Counterfactual double-counted error if stocks were NOT stripped from traditional sector extrapolation
    const unstrippedCounterfactual2030 = b.totalDemandYiKwh * Math.pow(1.0 + g1, 5) +
      state.aidc2030 + state.ev2030 + state.elecSub2030 + (state.greenH2Enabled ? state.greenH2_2030 : 0);

    const years = [];
    for (let yr = 2025; yr <= 2035; yr++) {
      let tradYi;
      if (yr === 2025) {
        tradYi = strippedTraditional2025;
      } else if (yr <= 2030) {
        tradYi = strippedTraditional2025 * Math.pow(1.0 + g1, yr - 2025);
      } else {
        const trad30 = strippedTraditional2025 * Math.pow(1.0 + g1, 5);
        tradYi = trad30 * Math.pow(1.0 + g2, yr - 2030);
      }

      const aidcYi = yr === 2025 ? b.stock2025AidcYiKwh : interp(b.stock2025AidcYiKwh, state.aidc2030, state.aidc2035, yr);
      const evYi = yr === 2025 ? b.stock2025EvTotalYiKwh : interp(b.stock2025EvTotalYiKwh, state.ev2030, state.ev2035, yr);
      const elecSubYi = yr === 2025 ? 0.0 : interp(0.0, state.elecSub2030, state.elecSub2035, yr);
      let greenH2Yi = b.stock2025GreenH2YiKwh;
      if (yr > 2025) {
        if (state.greenH2Enabled) {
          // Green H2 scales mainly in 2030-2035 (only modest pilot ramp before 2030)
          const h2_2030 = b.stock2025GreenH2YiKwh + state.greenH2_2030;
          const h2_2035 = b.stock2025GreenH2YiKwh + state.greenH2_2035;
          greenH2Yi = yr <= 2030
            ? b.stock2025GreenH2YiKwh + (h2_2030 - b.stock2025GreenH2YiKwh) * Math.pow((yr - 2025) / 5.0, 1.65)
            : interp(b.stock2025GreenH2YiKwh, h2_2030, h2_2035, yr);
        } else {
          greenH2Yi = b.stock2025GreenH2YiKwh;
        }
      }

      // 衔接年度先拆出模型中已计入的四类用电。之后只让传统用电按分段增速延伸。
      if(state.bridge && yr>=state.bridge.year){
        const anchor=state.bridge;
        if(yr<=anchor.year+1){
          const total=yr===anchor.year?anchor.current:anchor.future;
          tradYi=total-aidcYi-evYi-elecSubYi-greenH2Yi;
          if(!(tradYi>0))throw Error(reg.name+' '+yr+' 年新增负荷已超过衔接总量，请检查中长期参数');
        }else{
          tradYi=years.at(-1).tradStrippedYiKwh*(1+(yr<=2030?g1:g2));
        }
      }
      const totalDemandYi = tradYi + aidcYi + evYi + elecSubYi + greenH2Yi;

      // Peak-load conversion (unit: 万千瓦):
      // 1) Stripped traditional base converts via base wholeMaxLoadHours2025 (with slight load-factor evolution)
      // 2) AIDC: high load factor ~7100 h, evening coincidence 0.92 -> MW = Yi * 1e4 / 7100 * 0.92
      // 3) EV: unmanaged evening coincidence -> ~2500 eq hours; managed TOU -> ~4650 eq hours
      // 4) Industrial/building heat-pump & electric boiler substitution -> ~4800 eq hours
      // 5) Green H2 electrolyzer -> flexible off-peak load, evening peak coincidence ~0.15 (~7200/0.15 = 48000 eq peak hours)
      let wholeSocietyPeakWanKw, dispatchPeakWanKw, btmDpvWanKw, captiveWanKw;
      if (yr === 2025) {
        btmDpvWanKw = b.btmDpvCap2025WanKw;
        captiveWanKw = b.captivePowerCap2025WanKw;
        const climateMult25 = 1.0 + (state.extremeTempDeltaC * state.summerElastPctPerC / 100.0);
        wholeSocietyPeakWanKw = b.wholeSocietyPeakLoad2025WanKw * climateMult25;
        dispatchPeakWanKw = b.dispatchPeakLoad2025WanKw * climateMult25;
      } else {
        const baseTradHours = Math.max(4600, b.wholeMaxLoadHours2025 - (yr - 2025) * 14);
        const evEqHours = state.evManaged ? 4650 : 2500;
        const rawWholePeak =
          (tradYi * 1e4 / baseTradHours) +
          (aidcYi * 1e4 / 7100 * 0.92) +
          (evYi * 1e4 / evEqHours) +
          (elecSubYi * 1e4 / 4800) +
          (greenH2Yi * 1e4 / 45000);
        // Calibrate smoothly to 2025 actual wholeSocietyPeakLoad2025WanKw ratio so 2025->2026 has zero discontinuity
        const raw2025 =
          (strippedTraditional2025 * 1e4 / b.wholeMaxLoadHours2025) +
          (b.stock2025AidcYiKwh * 1e4 / 7100 * 0.92) +
          (b.stock2025EvTotalYiKwh * 1e4 / (state.evManaged ? 4650 : 2500)) +
          (b.stock2025GreenH2YiKwh * 1e4 / 45000);
        const anchorRatio = b.wholeSocietyPeakLoad2025WanKw / Math.max(1, raw2025);
        const climateMult = 1.0 + (state.extremeTempDeltaC * state.summerElastPctPerC / 100.0);
        wholeSocietyPeakWanKw = rawWholePeak * anchorRatio * climateMult;

        btmDpvWanKw = interp(b.btmDpvCap2025WanKw, scSpec.btmDpvCap2030WanKw, scSpec.btmDpvCap2035WanKw, yr);
        captiveWanKw = interp(b.captivePowerCap2025WanKw, scSpec.captiveCap2030WanKw, scSpec.captiveCap2035WanKw, yr);

        // Dispatch peak load = Whole-society peak load - Captive self-generation offset - BTM DPV output at dispatch peak moment
        // Also anchor smoothly to 2025 actual gap
        const baseGap2025 = b.wholeSocietyPeakLoad2025WanKw - b.dispatchPeakLoad2025WanKw;
        const modelGap2025 = b.captivePowerCap2025WanKw * b.captivePeakOffsetFactor + b.btmDpvCap2025WanKw * (state.dpvAtPeakPct / 100.0);
        const gapCalib = baseGap2025 - modelGap2025;
        const captiveOffset = captiveWanKw * b.captivePeakOffsetFactor;
        const dpvOffset = btmDpvWanKw * (state.dpvAtPeakPct / 100.0);
        dispatchPeakWanKw = Math.max(wholeSocietyPeakWanKw * 0.55, wholeSocietyPeakWanKw - captiveOffset - dpvOffset - gapCalib);
      }

      years.push({
        year: yr,
        tradStrippedYiKwh: tradYi,
        aidcYiKwh: aidcYi,
        evYiKwh: evYi,
        elecSubAddYiKwh: elecSubYi,
        greenH2YiKwh: greenH2Yi,
        emergingTotalYiKwh: aidcYi + evYi + elecSubYi + greenH2Yi,
        totalDemandYiKwh: totalDemandYi,
        wholeSocietyPeakWanKw,
        dispatchPeakWanKw,
        caliberDiffWanKw: wholeSocietyPeakWanKw - dispatchPeakWanKw,
        btmDpvWanKw,
        captiveWanKw
      });
    }

    const y25 = years[0];
    const y30 = years.find(x => x.year === 2030);
    const y35 = years.find(x => x.year === 2035);
    const cagr25_30 = (Math.pow(y30.totalDemandYiKwh / y25.totalDemandYiKwh, 1 / 5) - 1) * 100;
    const cagr30_35 = (Math.pow(y35.totalDemandYiKwh / y30.totalDemandYiKwh, 1 / 5) - 1) * 100;
    const doubleCountError2030 = unstrippedCounterfactual2030 -
      (state.bridge ? strippedTraditional2025 * (1+g1)**5 + y30.emergingTotalYiKwh : y30.totalDemandYiKwh);

    return {
      strippedTraditional2025,
      years,
      y25,
      y30,
      y35,
      cagr25_30,
      cagr30_35,
      doubleCountError2030
    };
  }

  function renderMidLongDemandSvg(allScenTraj, activeTraj, planOverlay, showPlanOverlay) {
    const yrs = activeTraj.years.map(x => x.year);
    const W = 620, H = 245, L = 58, R = 18, T = 18, B = 32;
    const planPts = showPlanOverlay && planOverlay?.pointsDemandYiKwh
      ? Object.entries(planOverlay.pointsDemandYiKwh).map(([y, v]) => ({yr: Number(y), val: Number(v)}))
      : [];

    const vals = [
      ...allScenTraj.conservative.years.map(x => x.totalDemandYiKwh),
      ...allScenTraj.high_elec_ai.years.map(x => x.totalDemandYiKwh),
      ...activeTraj.years.map(x => x.totalDemandYiKwh),
      ...planPts.map(p => p.val)
    ];
    const lo = Math.floor(Math.min(...vals) * 0.92);
    const hi = Math.ceil(Math.max(...vals) * 1.06 + 10);
    const X = yr => L + (W - L - R) * (yr - 2025) / 10;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }
    yrs.forEach(yr => {
      if (yr === 2025 || yr === 2028 || yr === 2030 || yr === 2033 || yr === 2035) {
        svg += '<text x="' + X(yr).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10.5" fill="#425d57">' + yr + '</text>';
      }
    });
    svg += '<line x1="' + X(2030).toFixed(1) + '" y1="' + T + '" x2="' + X(2030).toFixed(1) + '" y2="' + (H - B) + '" stroke="#8aa39b" stroke-dasharray="3 3"/>';

    // Shaded fan between conservative & high_elec_ai presets
    const fanTop = allScenTraj.high_elec_ai.years.map(x => X(x.year).toFixed(1) + ',' + Y(x.totalDemandYiKwh).toFixed(1));
    const fanBot = [...allScenTraj.conservative.years].reverse().map(x => X(x.year).toFixed(1) + ',' + Y(x.totalDemandYiKwh).toFixed(1));
    svg += '<polygon points="' + [...fanTop, ...fanBot].join(' ') + '" fill="#0b7d70" fill-opacity="0.11"/>';

    const mkPath = arr => arr.map((x, i) => (i ? 'L' : 'M') + X(x.year).toFixed(1) + ' ' + Y(x.totalDemandYiKwh).toFixed(1)).join(' ');
    svg += '<path d="' + mkPath(allScenTraj.conservative.years) + '" fill="none" stroke="#8fa69f" stroke-width="1.4" stroke-dasharray="3 3"/>';
    svg += '<path d="' + mkPath(allScenTraj.high_elec_ai.years) + '" fill="none" stroke="#3f6e9e" stroke-width="1.4" stroke-dasharray="3 3"/>';
    svg += '<path d="' + mkPath(activeTraj.years) + '" fill="none" stroke="#0b7d70" stroke-width="2.8"/>';

    activeTraj.years.forEach(x => {
      svg += '<circle cx="' + X(x.year).toFixed(1) + '" cy="' + Y(x.totalDemandYiKwh).toFixed(1) + '" r="3.4" fill="#0b7d70"><title>' + esc(x.year + '年 全社会用电预测：' + fmt(x.totalDemandYiKwh, 1) + ' 亿kWh（其中四类新动能合计 ' + fmt(x.emergingTotalYiKwh, 1) + ' 亿kWh）') + '</title></circle>';
    });

    if (planPts.length >= 2) {
      const pSorted = [...planPts].sort((a, b) => a.yr - b.yr);
      const pPath = pSorted.map((p, i) => (i ? 'L' : 'M') + X(p.yr).toFixed(1) + ' ' + Y(p.val).toFixed(1)).join(' ');
      svg += '<path d="' + pPath + '" fill="none" stroke="#c27716" stroke-width="2.2" stroke-dasharray="6 3"/>';
      pSorted.forEach(p => {
        svg += '<rect x="' + (X(p.yr) - 4).toFixed(1) + '" y="' + (Y(p.val) - 4).toFixed(1) + '" width="8" height="8" fill="#c27716" stroke="#fff" stroke-width="1.2"><title>' + esc(p.yr + '年 官方五年规划/权威机构对标锚点：' + fmt(p.val, 1) + ' 亿kWh') + '</title></rect>';
      });
    }

    return '<div class="s2-legend"><span><i style="background:#0b7d70"></i>当前设定情景全社会用电量</span><span><i style="background:#94b8b0"></i>保守—高算力电气化情景扇区</span>' +
      (showPlanOverlay ? '<span><i style="background:#c27716"></i>官方五年规划与权威基准目标线</span>' : '') + '</div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025至2035年多情景全社会用电量预测与官方规划目标对比">' + svg + '</svg>';
  }

  function renderMidLongPeakSvg(activeTraj, caliberMode, planOverlay, showPlanOverlay) {
    const yrs = activeTraj.years;
    const W = 620, H = 245, L = 58, R = 18, T = 18, B = 32;
    const planWhole = showPlanOverlay && planOverlay?.pointsWholePeakWanKw
      ? Object.entries(planOverlay.pointsWholePeakWanKw).map(([y, v]) => ({yr: Number(y), val: Number(v)}))
      : [];
    const planDisp = showPlanOverlay && planOverlay?.pointsDispatchPeakWanKw
      ? Object.entries(planOverlay.pointsDispatchPeakWanKw).map(([y, v]) => ({yr: Number(y), val: Number(v)}))
      : [];

    const vals = [
      ...yrs.flatMap(x => [x.wholeSocietyPeakWanKw, x.dispatchPeakWanKw]),
      ...planWhole.map(p => p.val),
      ...planDisp.map(p => p.val)
    ];
    const lo = Math.floor(Math.min(...vals) * 0.88);
    const hi = Math.ceil(Math.max(...vals) * 1.07 + 10);
    const X = yr => L + (W - L - R) * (yr - 2025) / 10;
    const Y = v => T + (H - T - B) * (hi - v) / Math.max(1, hi - lo);

    let svg = '';
    for (let k = 0; k <= 4; k++) {
      const v = lo + (hi - lo) * k / 4;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#e6ecea" stroke-dasharray="3 3"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#526b65">' + fmt(v, 0) + '</text>';
    }
    yrs.forEach(x => {
      if (x.year === 2025 || x.year === 2028 || x.year === 2030 || x.year === 2033 || x.year === 2035) {
        svg += '<text x="' + X(x.year).toFixed(1) + '" y="' + (H - 9) + '" text-anchor="middle" font-size="10.5" fill="#425d57">' + x.year + '</text>';
      }
    });
    svg += '<line x1="' + X(2030).toFixed(1) + '" y1="' + T + '" x2="' + X(2030).toFixed(1) + '" y2="' + (H - B) + '" stroke="#8aa39b" stroke-dasharray="3 3"/>';

    // Shaded gap between whole-society peak and dispatch peak
    const topW = yrs.map(x => X(x.year).toFixed(1) + ',' + Y(x.wholeSocietyPeakWanKw).toFixed(1));
    const botD = [...yrs].reverse().map(x => X(x.year).toFixed(1) + ',' + Y(x.dispatchPeakWanKw).toFixed(1));
    svg += '<polygon points="' + [...topW, ...botD].join(' ') + '" fill="#3f6e9e" fill-opacity="0.11"/>';

    const wPath = yrs.map((x, i) => (i ? 'L' : 'M') + X(x.year).toFixed(1) + ' ' + Y(x.wholeSocietyPeakWanKw).toFixed(1)).join(' ');
    const dPath = yrs.map((x, i) => (i ? 'L' : 'M') + X(x.year).toFixed(1) + ' ' + Y(x.dispatchPeakWanKw).toFixed(1)).join(' ');

    const wholeOpacity = caliberMode === 'dispatch' ? '0.42' : '1.0';
    const dispOpacity = caliberMode === 'whole' ? '0.42' : '1.0';

    svg += '<path d="' + wPath + '" fill="none" stroke="#1b4d70" stroke-width="' + (caliberMode === 'whole' ? '3.0' : '2.2') + '" opacity="' + wholeOpacity + '"/>';
    svg += '<path d="' + dPath + '" fill="none" stroke="#0b7d70" stroke-width="' + (caliberMode === 'dispatch' ? '3.0' : '2.4') + '" stroke-dasharray="5 3" opacity="' + dispOpacity + '"/>';

    yrs.forEach(x => {
      svg += '<circle cx="' + X(x.year).toFixed(1) + '" cy="' + Y(x.wholeSocietyPeakWanKw).toFixed(1) + '" r="3.1" fill="#1b4d70" opacity="' + wholeOpacity + '"><title>' + esc(x.year + '年 全社会最大负荷：' + fmt(x.wholeSocietyPeakWanKw, 0) + ' 万kW') + '</title></circle>';
      svg += '<circle cx="' + X(x.year).toFixed(1) + '" cy="' + Y(x.dispatchPeakWanKw).toFixed(1) + '" r="3.1" fill="#0b7d70" opacity="' + dispOpacity + '"><title>' + esc(x.year + '年 统调最高用电负荷：' + fmt(x.dispatchPeakWanKw, 0) + ' 万kW（口径差 ' + fmt(x.caliberDiffWanKw, 0) + ' 万kW）') + '</title></circle>';
    });

    const activePlanPts = caliberMode === 'whole' ? planWhole : planDisp;
    if (activePlanPts.length >= 2) {
      const pSorted = [...activePlanPts].sort((a, b) => a.yr - b.yr);
      const pPath = pSorted.map((p, i) => (i ? 'L' : 'M') + X(p.yr).toFixed(1) + ' ' + Y(p.val).toFixed(1)).join(' ');
      svg += '<path d="' + pPath + '" fill="none" stroke="#c27716" stroke-width="2.1" stroke-dasharray="6 3"/>';
      pSorted.forEach(p => {
        svg += '<rect x="' + (X(p.yr) - 4).toFixed(1) + '" y="' + (Y(p.val) - 4).toFixed(1) + '" width="8" height="8" fill="#c27716" stroke="#fff" stroke-width="1.2"><title>' + esc(p.yr + '年 规划对标负荷锚点：' + fmt(p.val, 0) + ' 万kW') + '</title></rect>';
      });
    }

    return '<div class="s2-legend"><span><i style="background:#1b4d70"></i>全社会最大负荷（万kW，全口径还原）</span><span><i style="background:#0b7d70"></i>统调最高用电负荷（万kW，扣除自备、峰时分布式出力与基期校准差，模型下限为全社会负荷的55%）</span>' +
      (showPlanOverlay ? '<span><i style="background:#c27716"></i>官方规划/权威对标负荷锚点</span>' : '') + '</div>' +
      '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025至2035年全社会最大负荷与统调最高用电负荷双口径对比">' + svg + '</svg>';
  }

  // 保证手动调整、切换地区、导入方案使用同一组分区上下限和远期比例。
  function mediumLimits(reg, scSpec) {
    const b = reg.base2025;
    const maxScale = Math.max(100, b.totalDemandYiKwh * 0.25);
    return {
      aidc2030: [Math.round(b.stock2025AidcYiKwh), Math.round(Math.max(maxScale * 0.45, scSpec.aidc2035YiKwh * 1.35))],
      ev2030: [Math.round(b.stock2025EvTotalYiKwh), Math.round(Math.max(maxScale * 0.42, scSpec.ev2035YiKwh * 1.35))],
      elecSub2030: [0, Math.round(Math.max(maxScale * 0.48, scSpec.elecSubAdd2035YiKwh * 1.25))],
      greenH2_2035: [0, Math.round(Math.max(40, reg.scenarios.high_elec_ai.greenH2Add2035YiKwh * 1.4))],
    };
  }
  function changeMediumInput(state, spec, key, value) {
    const paired = {aidc2030:'aidc2035', ev2030:'ev2035', elecSub2030:'elecSub2035', greenH2_2035:'greenH2_2030'}[key];
    state[key] = value;
    if (!paired) return;
    const base = presetInputs(spec);
    const ratio = base[paired] / Math.max(1, base[key]);
    state[paired] = value === base[key] ? base[paired] :
      Math.round(value * (key === 'greenH2_2035' ? Math.max(0.12, ratio) : ratio));
  }
  function presetInputs(sp) {
    return {
      tradCagr26_30: sp.tradEndogenousCagr26_30Pct,
      tradCagr31_35: sp.tradEndogenousCagr31_35Pct,
      aidc2030: sp.aidc2030YiKwh, aidc2035: sp.aidc2035YiKwh,
      ev2030: sp.ev2030YiKwh, ev2035: sp.ev2035YiKwh,
      elecSub2030: sp.elecSubAdd2030YiKwh, elecSub2035: sp.elecSubAdd2035YiKwh,
      greenH2Enabled: Boolean(sp.greenH2OnDefault),
      greenH2_2030: sp.greenH2Add2030YiKwh, greenH2_2035: sp.greenH2Add2035YiKwh
    };
  }

  // Compare the six independent published presets; never allocate the difference back to provinces.
  // Peak loads are intentionally not added: the five grids need not peak simultaneously.
  function southernReconciliation(regions) {
    const ids = ['CSG','GD','GX','YN','GZ','HI'];
    const rows = ids.map(id => regions.filter(r => r.id === id));
    if (rows.some(list => list.length !== 1 || !list[0].base2025)) return null;
    const regs = rows.map(list => list[0]);
    const gap = values => values[0] - values.slice(1).reduce((sum, v) => sum + v, 0);
    const base = {};
    for (const field of ['totalDemandYiKwh','primaryYiKwh','secondaryTotalYiKwh','tertiaryTotalYiKwh',
                         'residentialTotalYiKwh','stock2025AidcYiKwh','stock2025EvTotalYiKwh','stock2025GreenH2YiKwh']) {
      const values = regs.map(r => r.base2025[field]);
      if (!values.every(Number.isFinite)) return null;
      base[field] = gap(values);
    }
    const cases = [];
    for (const key of ['conservative','baseline','high_elec_ai']) {
      const models = [];
      for (const r of regs) {
        const sp = r.scenarios?.[key];
        if (!sp || typeof sp.greenH2OnDefault !== 'boolean') return null;
        const inputs = presetInputs(sp);
        if (Object.entries(inputs).some(([k,v]) => k !== 'greenH2Enabled' && !Number.isFinite(v))) return null;
        models.push(computeMidLongTrajectory(r, sp, {...inputs, evManaged:true, dpvAtPeakPct:2,
          extremeTempDeltaC:0, summerElastPctPerC:r.table1SummerElastPctPerC}));
      }
      for (const year of [2030,2035]) {
        const values = models.map(m => m[year === 2030 ? 'y30' : 'y35'].totalDemandYiKwh);
        if (!values.every(Number.isFinite)) return null;
        cases.push({year, key, regional:values[0], provinces:values.slice(1).reduce((sum,v)=>sum+v,0), gap:gap(values)});
      }
    }
    return {base, cases};
  }

  function southernNote(check) {
    if (!check) return '<p class="south-scope-note">区域或分省基准不完整，暂停对账，不能视为已平衡。</p>';
    const labels = {conservative:'保守',baseline:'基准',high_elec_ai:'高电气化与算力增长'};
    const b = check.base;
    const mismatch = check.cases.filter(c=>Math.abs(c.gap)>=0.005).length;
    return '<details class="south-scope-note" data-csg-check><summary>南方区域独立测算与五省区加总：6 组预设中有 ' + mismatch + ' 组存在电量差额，查看逐项对账</summary>' +
      '<p>单位：亿千瓦时。差额为区域值减广东、广西、云南、贵州、海南五省区之和。2025 年全社会用电量差额 ' + signed(b.totalDemandYiKwh,2) +
      '，一、二、三产业和居民用电差额依次为 ' + [b.primaryYiKwh,b.secondaryTotalYiKwh,b.tertiaryTotalYiKwh,b.residentialTotalYiKwh].map(x=>signed(x,2)).join('、') +
      '。算力存量差额 ' + signed(b.stock2025AidcYiKwh,2) + '，已计入行业用电，不再加总。</p>' +
      '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>预设情景</th><th>年份</th><th>区域</th><th>五省区加总</th><th>差额</th></tr></thead><tbody>' +
      check.cases.map(c=>'<tr><td>'+labels[c.key]+'</td><td>'+c.year+'</td><td>'+fmt(c.regional,2)+'</td><td>'+fmt(c.provinces,2)+'</td><td>'+signed(c.gap,2)+'</td></tr>').join('') +
      '</tbody></table></div><p>以未取整电量相减，仅对照原始预设，不随本页参数调整。基期结构和分项假设尚待复核，不分摊差额，不把区域独立情景作为分省汇总结果。各地高峰时刻不同，最高负荷不得直接相加。</p></details>';
  }

  async function renderMidLongForecast(mount) {
    mount.innerHTML = '<div class="s2-wrap"><p class="rt-empty">正在加载全国、南方区域和分省多情景底表…</p></div>';
    let bench;
    try {
      bench = await loadBenchmarks();
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载中长期多情景预测基准库失败：' + esc(err.message) + '</p>';
      return;
    }

    const ui=window.LabScenarioUI;
    if(ui)await ui.ready();
    const regions = bench.regionsMidLong || [];
    const regionCheck = southernReconciliation(regions);
    const dedupMatrix = bench.emergingLoadDedupMatrix || [];
    const fits = bench.extremeFits14Stations || {};

    let state = {
      regionId: window.location?.hash?.endsWith('/CSG') ? 'CSG' : 'CN',
      scenarioKey: 'baseline', // 'conservative' | 'baseline' | 'high_elec_ai'
      caliberMode: 'both', // 'both' | 'whole' | 'dispatch'
      showPlanOverlay: true,
      evManaged: true,
      greenH2Enabled: false,
      dpvAtPeakPct: 2.0, // 晚峰统调最高负荷时刻表后分布式出力系数（0%—5% 晚峰 vs 可调午间对比）
      extremeTempDeltaC: 0.0,
      summerElastPctPerC: 4.5,
      table1AppliedToast: false,
      tradCagr26_30: 3.58,
      tradCagr31_35: 2.28,
      aidc2030: 5100,
      aidc2035: 7800,
      ev2030: 4100,
      ev2035: 6900,
      elecSub2030: 5550,
      elecSub2035: 10900,
      greenH2_2030: 420,
      greenH2_2035: 2400
    };

    function applyScenarioPreset(reg, scKey) {
      const sc = reg.scenarios[scKey] || reg.scenarios.baseline;
      state.scenarioKey = scKey;
      Object.assign(state, presetInputs(sc));
      state.summerElastPctPerC = reg.table1SummerElastPctPerC;
    }

    const firstReg=regions.find(r=>r.id===state.regionId)||regions[0];
    applyScenarioPreset(firstReg, 'baseline');
    ui?.prepareLong(state,firstReg);
    function rerenderScenario(){
      const reg=regions.find(r=>r.id===state.regionId)||regions[0];
      state.table1AppliedToast=false;
      ui?.prepareLong(state,reg);
      redraw();
    }

    function redraw() {
      const reg = regions.find(r => r.id === state.regionId) || regions[0];
      const b = reg.base2025;
      const scSpec = reg.scenarios[state.scenarioKey] || reg.scenarios.baseline;
      const managed=!!ui?.longChange(state,reg);
      const activeTraj = computeMidLongTrajectory(reg, scSpec, state);

      // Compute preset trajectories for fan band reference
      const allScenTraj = {};
      for (const sk of ['conservative', 'baseline', 'high_elec_ai']) {
        const sp = reg.scenarios[sk];
        const tmpState = {...state, ...presetInputs(sp)};
        allScenTraj[sk] = computeMidLongTrajectory(reg, sp, tmpState);
      }

      const y30 = activeTraj.y30;
      const y35 = activeTraj.y35;
      if (window.LabToolBus && y30 && y35) {
        window.LabToolBus.publish('midlongForecast', {managed, regionId: reg.id, regionName: reg.name, label: reg.name + '·' + scSpec.label.slice(0, 8), demand2030: y30.totalDemandYiKwh, demand2035: y35.totalDemandYiKwh, wholePeak2030: y30.wholeSocietyPeakWanKw, dispatchPeak2030: y30.dispatchPeakWanKw, wholePeak2035: y35.wholeSocietyPeakWanKw, dispatchPeak2035: y35.dispatchPeakWanKw});
      }
      const stFit = fits[reg.stationId] || fits.guangzhou;
      const pot10 = stFit?.potSummerDailyTmean?.returnLevels?.T10yr?.potEstimate;
      const pot2 = stFit?.potSummerDailyTmean?.returnLevels?.T2yr?.potEstimate;
      const gev10DeltaC = (pot10 && pot2) ? Math.max(0.8, Number((pot10 - pot2).toFixed(2))) : 1.3;

      const primaryPeak30 = state.caliberMode === 'dispatch' ? y30.dispatchPeakWanKw : y30.wholeSocietyPeakWanKw;
      const primaryPeak35 = state.caliberMode === 'dispatch' ? y35.dispatchPeakWanKw : y35.wholeSocietyPeakWanKw;
      const peakCaliberLabel = state.caliberMode === 'dispatch' ? '统调最高用电负荷' : (state.caliberMode === 'whole' ? '全社会最大负荷' : '全社会 / 统调双口径');

      const limits = mediumLimits(reg, scSpec);

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        '<details class="gov-guardrail-box" style="margin:0"><summary><strong>中长期情景测算的基期与适用范围</strong>（点击展开详情）</summary><div>' +
          '本模型用于规划前端宏观电力电量与最高负荷多情景推演（非逐时机组组合模拟、不含输配电网架断面潮流校核）。计算时<strong>先扣除 2025 年基期行业中已包含的存量算力中心（' + fmt(b.stock2025AidcYiKwh, 1) + ' 亿kWh）与存量充换电（' + fmt(b.stock2025EvTotalYiKwh, 1) + ' 亿kWh）</strong>后再独立叠加新动能轨迹——若不剥离直接重算，仅 2030 年即会虚增电量约 <strong>+' + fmt(activeTraj.doubleCountError2030, 1) + ' 亿kWh</strong>。' +
        '</div></details>' +
        '<div class="s2-subtabs" role="group" aria-label="选择中长期预测区域或省区">' +
          regions.map(r => '<button type="button" data-ml-reg="' + r.id + '" aria-pressed="' + (r.id === state.regionId) + '">' + esc(r.id === 'CSG' ? '南方五省区（独立测算）' : r.name) + '</button>').join('') +
        '</div>' +
        '<div class="s2-toolbar">' +
          '<label>预设情景 <select data-ml-scen>' +
            Object.entries(reg.scenarios).map(([sk, sv]) => '<option value="' + sk + '"' + (sk === state.scenarioKey ? ' selected' : '') + '>' + esc(sv.label) + '</option>').join('') +
          '</select></label>' +
          '<label>最高负荷展示口径 <select data-ml-caliber>' +
            '<option value="both"' + (state.caliberMode === 'both' ? ' selected' : '') + '>双口径同屏对照（全社会最大负荷 vs 统调最高负荷）</option>' +
            '<option value="whole"' + (state.caliberMode === 'whole' ? ' selected' : '') + '>全社会最大负荷口径（含自备电厂与分布式自发自用还原）</option>' +
            '<option value="dispatch"' + (state.caliberMode === 'dispatch' ? ' selected' : '') + '>统调最高用电负荷口径（电网直调保供平衡口径）</option>' +
          '</select></label>' +
          '<label><input type="checkbox" data-ml-plan' + (state.showPlanOverlay ? ' checked' : '') + '> 叠加官方五年规划目标线</label>' +
          '<button type="button" class="s2-btn is-ghost" data-apply-t1 title="按基准表中的温敏参数试算高温情景；资料来源及适用范围须复核">按基准温敏参数试算 (+' + fmt(reg.table1SummerElastPctPerC, 1) + '%/℃)</button>' +
          '<a href="#tools/model-ensemble" class="s2-btn" style="text-decoration:none">前往组合台核对可用地区 ↗</a><button type="button" class="s2-btn" data-export-ml>导出 2025—2035 逐年双口径 CSV</button>' +
        '</div>' +
        (ui?ui.longPanel(bench,reg,state):'')+
        (reg.id === 'CSG' ? (window.LabRegionalReconciliation
          ? window.LabRegionalReconciliation.render(regions, {computeMidLongTrajectory, presetInputs})
          : southernNote(regionCheck)) : '') +
        (state.table1AppliedToast ? (
          '<div class="s2-privacy-bar" style="padding:0.55rem 0.9rem">' +
            '<div>本次试算采用<strong>' + esc(reg.name) + '</strong>夏季升温 1℃ 最高负荷弹性 <strong>' + fmt(reg.table1SummerElastPctPerC, 1) + '%/℃</strong>（' + esc(reg.table1Provenance?.summerCoolingShare || '') + '）及 36 年极值拟合十年一遇盛夏温差 <strong>+' + fmt(state.extremeTempDeltaC, 2) + '℃</strong>。 <a href="#knowledge/tables">查看表 1 逐格出处 ↗</a></div>' +
            '<button type="button" class="s2-btn is-ghost" data-reset-temp>恢复常温基准（0℃）</button>' +
          '</div>'
        ) : '') +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>“十五五”传统部门内生增速 (26—30)</span><output data-mo="tradCagr26_30">' + fmt(state.tradCagr26_30, 2) + '%/年</output></div>' +
            '<input type="range" data-msl="tradCagr26_30" min="0.5" max="7.5" step="0.05" value="' + state.tradCagr26_30 + '">' +
            '<small>已剥离新动能存量后的传统工商业居民基数 ' + fmt(activeTraj.strippedTraditional2025, 1) + ' 亿kWh</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>“十六五”传统部门内生增速 (31—35)</span><output data-mo="tradCagr31_35">' + fmt(state.tradCagr31_35, 2) + '%/年</output></div>' +
            '<input type="range" data-msl="tradCagr31_35" min="0.2" max="6.0" step="0.05" value="' + state.tradCagr31_35 + '">' +
            '<small>远期结构成熟与节能降耗自然收敛增速</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>① 2030 全口径智算与数据中心用电</span><output data-mo="aidc2030">' + fmt(state.aidc2030, 0) + ' 亿kWh</output></div>' +
            '<input type="range" data-msl="aidc2030" min="' + limits.aidc2030[0] + '" max="' + limits.aidc2030[1] + '" step="' + Math.max(1, Math.round(b.stock2025AidcYiKwh * 0.05)) + '" value="' + state.aidc2030 + '">' +
            '<small>2025已剥离存量 ' + fmt(b.stock2025AidcYiKwh, 1) + ' 亿kWh；2035 联动达 ' + fmt(state.aidc2035, 0) + ' 亿kWh</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>② 2030 全口径电动汽车充换电</span><output data-mo="ev2030">' + fmt(state.ev2030, 0) + ' 亿kWh</output></div>' +
            '<input type="range" data-msl="ev2030" min="' + limits.ev2030[0] + '" max="' + limits.ev2030[1] + '" step="' + Math.max(1, Math.round(b.stock2025EvTotalYiKwh * 0.05)) + '" value="' + state.ev2030 + '">' +
            '<small><label style="display:inline;font-size:0.76rem"><input type="checkbox" data-ev-tou' + (state.evManaged ? ' checked' : '') + '> 分时电价引导有序充电（削减晚峰同时率）</label></small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>③ 2030 新增工业热泵/电锅炉专项替代</span><output data-mo="elecSub2030">' + fmt(state.elecSub2030, 0) + ' 亿kWh</output></div>' +
            '<input type="range" data-msl="elecSub2030" min="' + limits.elecSub2030[0] + '" max="' + limits.elecSub2030[1] + '" step="' + Math.max(2, Math.round(b.totalDemandYiKwh * 0.002)) + '" value="' + state.elecSub2030 + '">' +
            '<small>与传统部门自然单耗严格互斥的纯增量（2035达 ' + fmt(state.elecSub2035, 0) + ' 亿kWh）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>④ 2030—2035 绿氢制取远期开关</span><output data-mo="greenH2_2035">' + (state.greenH2Enabled ? ('开启 · 35年+' + fmt(state.greenH2_2035, 0) + '亿kWh') : '默认关闭（仅保留存量示范）') + '</output></div>' +
            '<input type="range" data-msl="greenH2_2035" min="' + limits.greenH2_2035[0] + '" max="' + limits.greenH2_2035[1] + '" step="' + Math.max(1, Math.round(reg.scenarios.high_elec_ai.greenH2Add2035YiKwh * 0.05)) + '" value="' + state.greenH2_2035 + '"' + (state.greenH2Enabled ? '' : ' disabled') + '>' +
            '<small><label style="display:inline;font-size:0.76rem"><input type="checkbox" data-h2-on' + (state.greenH2Enabled ? ' checked' : '') + '> 启用 2030—2035 远期电解水制绿氢情景开关</label></small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>最高负荷时刻表后分布式光伏出力系数</span><output data-mo="dpvAtPeakPct">' + fmt(state.dpvAtPeakPct, 1) + '%</output></div>' +
            '<input type="range" data-msl="dpvAtPeakPct" min="0" max="35" step="0.5" value="' + state.dpvAtPeakPct + '">' +
            '<small>晚峰日落后统调最高负荷时刻取 0%—5%（午间高峰对比可拉至 25%—35%）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>迎峰极端气候温升情景</span><output data-mo="extremeTempDeltaC">' + signed(state.extremeTempDeltaC, 2) + ' ℃</output></div>' +
            '<input type="range" data-msl="extremeTempDeltaC" min="-1.0" max="3.0" step="0.1" value="' + state.extremeTempDeltaC + '">' +
            '<small>按表1弹性 ' + fmt(state.summerElastPctPerC, 1) + '%/℃ 修正最高负荷</small></div>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>2025 年基准 → 2030 年情景电量</span><strong>' + fmt(y30.totalDemandYiKwh, 0) + '<small>亿kWh</small></strong><em>2025基期 ' + fmt(b.totalDemandYiKwh, 1) + ' · “十五五”年均 ' + signed(activeTraj.cagr25_30, 2) + '%</em></div>' +
          '<div class="s2-kpi"><span>2035 年全社会用电量情景值</span><strong>' + fmt(y35.totalDemandYiKwh, 0) + '<small>亿kWh</small></strong><em>“十六五”年均 ' + signed(activeTraj.cagr30_35, 2) + '%（四类新动能占 ' + fmt(y35.emergingTotalYiKwh / y35.totalDemandYiKwh * 100, 1) + '%）</em></div>' +
          '<div class="s2-kpi"><span>2030 最高负荷（' + peakCaliberLabel + '）</span><strong>' + (state.caliberMode === 'both' ? (fmt(y30.wholeSocietyPeakWanKw, 0) + ' / ' + fmt(y30.dispatchPeakWanKw, 0)) : fmt(primaryPeak30, 0)) + '<small>万kW</small></strong><em>全社会与统调双口径差 ' + fmt(y30.caliberDiffWanKw, 0) + ' 万kW</em></div>' +
          '<div class="s2-kpi"><span>2035 最高负荷（' + peakCaliberLabel + '）</span><strong>' + (state.caliberMode === 'both' ? (fmt(y35.wholeSocietyPeakWanKw, 0) + ' / ' + fmt(y35.dispatchPeakWanKw, 0)) : fmt(primaryPeak35, 0)) + '<small>万kW</small></strong><em>全社会与统调双口径差 ' + fmt(y35.caliberDiffWanKw, 0) + ' 万kW</em></div>' +
          '<div class="s2-kpi"><span>独立模型基期去重避免 2030 虚增重算量</span><strong style="color:#0b7d70">−' + fmt(activeTraj.doubleCountError2030, 1) + '<small>亿kWh</small></strong><em>已从基期三产/二产/居民剥离存量 ' + fmt(b.stock2025AidcYiKwh + b.stock2025EvTotalYiKwh + b.stock2025GreenH2YiKwh, 1) + ' 亿kWh</em></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>' + esc(reg.name) + ' 2025—2035 年全社会用电量多情景轨迹与官方规划目标线对比（亿千瓦时）</h3>' +
            '<p class="s2-sub">' + esc(reg.officialPlanOverlay?.note || '') + ' <a href="#policy/cn-plans">查阅五年规划台账 ↗</a> · <a href="#views/compare">多机构中长期预测对比 ↗</a></p>' +
            renderMidLongDemandSvg(allScenTraj, activeTraj, reg.officialPlanOverlay, state.showPlanOverlay) +
          '</div>' +
          '<div class="s2-card"><h3>' + esc(reg.name) + ' 2025—2035 年“全社会最大负荷”与“统调最高用电负荷”双口径演进（万千瓦）</h3>' +
            '<p class="s2-sub">两口径差值＝企业自备电厂自发自用顶峰抵扣（2030年约 ' + fmt(y30.captiveWanKw * b.captivePeakOffsetFactor, 0) + ' 万kW）＋最高负荷时刻表后分布式光伏出力抵扣（装机 ' + fmt(y30.btmDpvWanKw, 0) + ' 万kW × ' + fmt(state.dpvAtPeakPct, 1) + '%）。</p>' +
            renderMidLongPeakSvg(activeTraj, state.caliberMode, reg.officialPlanOverlay, state.showPlanOverlay) +
          '</div>' +
        '</div>' +
        '<div class="s2-card"><h3>' + esc(reg.name) + ' 2025—2035 年逐年电量结构拆解与双口径最高负荷明细表</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>年份</th><th>剥离后传统部门</th><th>①智算与数据中心</th><th>②电动汽车充换电</th><th>③专项电能替代增量</th><th>④绿氢制取</th><th>全社会用电合计 (亿kWh)</th><th>全社会最大负荷 (万kW)</th><th>统调最高负荷 (万kW)</th></tr></thead><tbody>' +
            activeTraj.years.map(x =>
              '<tr' + (x.year === 2025 || x.year === 2030 || x.year === 2035 ? ' class="is-total"' : '') + '>' +
                '<td><strong>' + x.year + (x.year === 2025 ? ' (实绩基期)' : (x.year === 2030 ? ' (十五五末)' : (x.year === 2035 ? ' (2035远景)' : ''))) + '</strong></td>' +
                '<td>' + fmt(x.tradStrippedYiKwh, 1) + '</td>' +
                '<td>' + fmt(x.aidcYiKwh, 1) + '</td>' +
                '<td>' + fmt(x.evYiKwh, 1) + '</td>' +
                '<td>' + fmt(x.elecSubAddYiKwh, 1) + '</td>' +
                '<td>' + fmt(x.greenH2YiKwh, 1) + '</td>' +
                '<td><strong>' + fmt(x.totalDemandYiKwh, 1) + '</strong></td>' +
                '<td><strong>' + fmt(x.wholeSocietyPeakWanKw, 0) + '</strong></td>' +
                '<td><strong>' + fmt(x.dispatchPeakWanKw, 0) + '</strong></td>' +
              '</tr>'
            ).join('') +
          '</tbody></table></div>' +
        '</div>' +
        '<div class="s2-card" style="border-top:3px solid #0d5c52">' +
          '<h3>固定核查底表：《四类新动能与 2025 基期行业用电去重对照矩阵表》（联动当前所选区域：' + esc(reg.name) + '）</h3>' +
          '<p class="s2-sub">严格落实中长期部门加总法防重算纪律：每一类新动能在叠加增量前，必须明确其在 2025 年国民经济用电分类中的原始藏身科目并先行剥离存量或锁定互斥单耗边界。</p>' +
          '<div style="display:flex;gap:0.55rem;flex-wrap:wrap;margin:0 0 0.75rem">' +
            '<a href="#briefs/SPECIAL-AIDC-2028-2040" class="s2-btn" style="text-decoration:none">第1号专报：中美日欧算力对标（A4）↗</a>' +
            '<a href="#briefs/SPECIAL-EV-V2G-2028-2040" class="s2-btn" style="text-decoration:none">第2号专报：充换电与车网互动（A4）↗</a>' +
            '<a href="#briefs/SPECIAL-H2-ELEC-2028-2040" class="s2-btn" style="text-decoration:none">第3号专报：绿氢与工业电能替代（A4）↗</a>' +
          '</div>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th style="width:155px">新动能类别</th><th style="width:165px">当前区域 2025 基期剥离实数</th><th>2025 基期混入的传统统计科目</th><th>常见双重计入陷阱</th><th>本工作台严格去重算法与最高负荷折算规则</th></tr></thead><tbody>' +
            dedupMatrix.map(item => {
              let regStockNote = '';
              if (item.driverKey === 'aidc') {
                regStockNote = reg.name + ' 2025 剥离存量 <strong>' + fmt(b.stock2025AidcYiKwh, 1) + ' 亿kWh</strong>（三产剥离 ' + fmt(b.stock2025AidcInTertiaryYiKwh, 1) + ' + 二产自建剥离 ' + fmt(b.stock2025AidcInSecondaryYiKwh, 1) + '）→ 2030 计入 ' + fmt(y30.aidcYiKwh, 1) + ' 亿kWh';
              } else if (item.driverKey === 'ev') {
                regStockNote = reg.name + ' 2025 剥离存量 <strong>' + fmt(b.stock2025EvTotalYiKwh, 1) + ' 亿kWh</strong>（三产充换电剥离 ' + fmt(b.stock2025EvInTertiaryYiKwh, 1) + ' + 居民私桩剥离 ' + fmt(b.stock2025EvInResidentialYiKwh, 1) + '）→ 2030 计入 ' + fmt(y30.evYiKwh, 1) + ' 亿kWh';
              } else if (item.driverKey === 'elec_sub') {
                regStockNote = '2025 历史替代已固化于基期（新增基数 <strong>0.0 亿kWh</strong>）；2030 独立叠加互斥纯增量 <strong>+' + fmt(y30.elecSubAddYiKwh, 1) + ' 亿kWh</strong>（2035 达 +' + fmt(y35.elecSubAddYiKwh, 1) + ' 亿kWh）';
              } else {
                regStockNote = reg.name + ' 2025 示范存量 <strong>' + fmt(b.stock2025GreenH2YiKwh, 1) + ' 亿kWh</strong>；当前远期开关：<strong>' + (state.greenH2Enabled ? ('已开启（2035 计入 ' + fmt(y35.greenH2YiKwh, 1) + ' 亿kWh）') : '默认关闭（防前期虚高）') + '</strong>';
              }
              return '<tr>' +
                '<td style="text-align:left"><strong>' + esc(item.categoryNo + ' ' + item.driverName) + '</strong><br><small style="color:#5c746e">全国参照：' + esc(item.baseYear2025NationalStock) + '</small></td>' +
                '<td style="text-align:left">' + regStockNote + '</td>' +
                '<td style="text-align:left">' + esc(item.embeddedStatisticalSector) + '</td>' +
                '<td style="text-align:left;color:#7c2d12">' + esc(item.doubleCountingTrap) + '</td>' +
                '<td style="text-align:left">' + esc(item.dedupAlgorithmRule) + '<br><small style="color:#0d5c52"><strong>负荷折算：</strong>' + esc(item.peakLoadConversionRule) + '</small></td>' +
              '</tr>';
            }).join('') +
          '</tbody></table></div>' +
        '</div>';

      mount.replaceChildren(wrap);

      const livePanel=wrap.querySelector('[data-sc-long]');
      if(livePanel)ui.bind(livePanel,rerenderScenario,bench);
      wrap.querySelectorAll('[data-ml-reg]').forEach(btn => {
        btn.addEventListener('click', () => {
          state.regionId = btn.dataset.mlReg;
          state.table1AppliedToast = false;
          state.extremeTempDeltaC = 0.0;
          const nextReg = regions.find(r => r.id === state.regionId) || regions[0];
          applyScenarioPreset(nextReg, state.scenarioKey);
          ui?.prepareLong(state,nextReg);
          redraw();
        });
      });

      wrap.querySelector('[data-ml-scen]').addEventListener('change', e => {
        if(ui&&['CN','CSG','GD','GX','YN','GZ','HI'].includes(reg.id)&&!ui.setPath(e.target.value)){
          e.target.value=state.scenarioKey;return;
        }
        applyScenarioPreset(reg, e.target.value);
        ui?.prepareLong(state,reg);
        redraw();
      });
      wrap.querySelector('[data-ml-caliber]').addEventListener('change', e => {
        state.caliberMode = e.target.value;
        redraw();
      });
      wrap.querySelector('[data-ml-plan]').addEventListener('change', e => {
        state.showPlanOverlay = e.target.checked;
        redraw();
      });
      wrap.querySelector('[data-ev-tou]').addEventListener('change', e => {
        state.evManaged = e.target.checked;
        redraw();
      });
      wrap.querySelector('[data-h2-on]').addEventListener('change', e => {
        state.greenH2Enabled = e.target.checked;
        redraw();
      });

      wrap.querySelector('[data-apply-t1]').addEventListener('click', () => {
        state.summerElastPctPerC = reg.table1SummerElastPctPerC;
        state.extremeTempDeltaC = gev10DeltaC;
        state.table1AppliedToast = true;
        redraw();
      });
      const rstBtn = wrap.querySelector('[data-reset-temp]');
      if (rstBtn) {
        rstBtn.addEventListener('click', () => {
          state.extremeTempDeltaC = 0.0;
          state.table1AppliedToast = false;
          redraw();
        });
      }

      wrap.querySelectorAll('[data-msl]').forEach(inp => {
        inp.addEventListener('change', e => {
          const k = e.target.dataset.msl;
          const val = Number(e.target.value);
          changeMediumInput(state, scSpec, k, val);
          redraw();
        });
        inp.addEventListener('input', e => {
          const k = e.target.dataset.msl;
          const out = wrap.querySelector('[data-mo="' + k + '"]');
          if (!out) return;
          const v = Number(e.target.value);
          if (k === 'tradCagr26_30' || k === 'tradCagr31_35') out.textContent = fmt(v, 2) + '%/年';
          else if (k === 'dpvAtPeakPct') out.textContent = fmt(v, 1) + '%';
          else if (k === 'extremeTempDeltaC') out.textContent = signed(v, 2) + ' ℃';
          else if (k === 'greenH2_2035') out.textContent = '开启 · 35年+' + fmt(v, 0) + '亿kWh';
          else out.textContent = fmt(v, 0) + ' 亿kWh';
        });
      });

      wrap.querySelector('[data-export-ml]').addEventListener('click', () => {
        const headers = [
          'region', 'scenario', 'year', 'stripped_traditional_yi_kwh', 'aidc_yi_kwh', 'ev_charging_yi_kwh',
          'elec_substitution_add_yi_kwh', 'green_h2_yi_kwh', 'total_demand_yi_kwh',
          'whole_society_peak_wan_kw', 'dispatch_peak_wan_kw', 'caliber_gap_wan_kw'
        ];
        const rows = activeTraj.years.map(x => [
          reg.id === 'CSG' ? '南方五省区区域独立情景（非分省汇总）' : reg.name, scSpec.label, x.year,
          x.tradStrippedYiKwh.toFixed(2), x.aidcYiKwh.toFixed(2), x.evYiKwh.toFixed(2),
          x.elecSubAddYiKwh.toFixed(2), x.greenH2YiKwh.toFixed(2), x.totalDemandYiKwh.toFixed(2),
          Math.round(x.wholeSocietyPeakWanKw), Math.round(x.dispatchPeakWanKw), Math.round(x.caliberDiffWanKw)
        ]);
        if(ui){
          headers.push('研究方案','资料版本','调整假设','年度基数');
          const inScope=['CN','CSG','GD','GX','YN','GZ','HI'].includes(reg.id);
          rows.forEach(row=>row.push(...ui.exportMeta(inScope,reg.id).slice(0,3),state.bridge?state.bridge.asOf+' 滚动衔接':'独立外推'));
        }
        downloadCSV('midlong-forecast-2025-2035-' + reg.id + '.csv', headers, rows);
      });
    }

    redraw();
  }

  window.LabBatch6Forecast = {
    loadBenchmarks, computeMidLongTrajectory, presetInputs, mediumLimits, changeMediumInput,
    capMonthlyEnergy,
    computeShortTerm12mAndPeakBalance,
    renderMonthlyStudy:renderShortTermWorkbenchInternal,
    renderShortTermForecast,
    renderPeakSecurityCheck,
    renderMidLongForecast
  };
})();
