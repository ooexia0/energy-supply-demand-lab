(() => {
  'use strict';

  const base = './assets/public-data/';
  const cache = new Map();
  const REGIONS = ['全部', '亚太与东亚', '东南亚', '北美', '欧洲', '中东·欧亚·新兴', '全球与区域组织'];

  const PRIMARY_STACK = [
    ['coal', '煤炭', '#59656d'],
    ['oil', '石油', '#b07b3b'],
    ['gas', '天然气', '#d9a45b'],
    ['nuclear', '核能', '#7d5ba6'],
    ['hydro', '水能', '#2b7ea1'],
    ['wind', '风能', '#21967a'],
    ['solar', '太阳能', '#6bbd5b'],
    ['biofuels', '生物燃料', '#9ab07c'],
  ];

  const ELEC_STACK = [
    ['coal', '煤电', '#59656d'],
    ['gas', '气电', '#d9a45b'],
    ['otherFossil', '燃油及其他火电', '#a67b5b'],
    ['nuclear', '核电', '#7d5ba6'],
    ['hydro', '水电', '#2b7ea1'],
    ['wind', '风电', '#21967a'],
    ['solar', '光伏', '#6bbd5b'],
    ['bioenergy', '生物质发电', '#9ab07c'],
    ['otherRenew', '地热及其他可再生', '#51a3a3'],
  ];

  const CAP_STACK = [
    ['capCoal', '煤电装机', '#59656d'],
    ['capGas', '气电装机', '#d9a45b'],
    ['capOtherFossil', '燃油及其他火电', '#a67b5b'],
    ['capNuclear', '核电装机', '#7d5ba6'],
    ['capHydro', '水电装机', '#2b7ea1'],
    ['capWind', '风电装机', '#21967a'],
    ['capSolar', '光伏装机', '#6bbd5b'],
    ['capBio', '生物质装机', '#9ab07c'],
    ['capOtherRenew', '其他可再生装机', '#51a3a3'],
  ];

  const COMPARE_METRICS = {
    totalEnergy: {label: '一次能源总供给（TWh）', unit: 'TWh', get: e => e.primaryAnnual.total},
    gen: {label: '年度总发电量（TWh）', unit: 'TWh', get: e => e.elecAnnual.gen},
    capTotal: {label: '发电总装机容量（GW）', unit: 'GW', get: e => e.elecAnnual.capTotal},
    elecPerCapita: {label: '人均年发电量（kWh/人）', unit: 'kWh/人', get: e => e.primaryAnnual.elecPerCapita},
    cleanShare: {label: '清洁电力发电占比（%）', unit: '%', get: e => e.elecAnnual.cleanShare},
    intensity: {label: '度电碳排放强度（gCO2/kWh）', unit: 'gCO2/kWh', get: e => e.elecAnnual.intensity},
  };

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(v) ? Number(v).toLocaleString('zh-CN', {maximumFractionDigits: d}) : '—';
  const fmtInt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('zh-CN') : '—';
  const fmtPct = (v, sign = false) => Number.isFinite(v) ? (sign && v > 0 ? '+' : '') + v.toFixed(1) + '%' : '—';

  function link(url, text) {
    try {
      const u = new URL(url);
      if (!['http:', 'https:'].includes(u.protocol)) return '';
      return '<a href="' + esc(u.href) + '" target="_blank" rel="noopener noreferrer">' + esc(text) + ' ↗</a>';
    } catch { return ''; }
  }

  function readData() {
    if (!cache.has('world')) {
      cache.set('world', fetch(base + 'world-energy.json').then(r => {
        if (!r.ok) throw new Error(r.status);
        return r.json();
      }));
    }
    return cache.get('world');
  }

  function svgStackedColumns(years, seriesDict, stackSpec, asShare) {
    const validCols = [];
    for (let i = 0; i < years.length; i++) {
      let sum = 0, any = false;
      for (const [k] of stackSpec) {
        const v = seriesDict[k]?.[i];
        if (Number.isFinite(v) && v > 0) { sum += v; any = true; }
      }
      validCols.push({year: years[i], sum, any});
    }
    if (!validCols.some(c => c.any)) {
      return '<p class="pl-empty">该经济体在此统计口径下暂无分品种年度明细。</p>';
    }
    const maxVal = asShare ? 100 : Math.max(...validCols.map(c => c.sum), 1) * 1.05;
    const W = 780, H = 264, L = 58, R = 18, T = 16, B = 32;
    const plotW = W - L - R, plotH = H - T - B;
    const stepX = plotW / years.length;
    const barW = Math.max(12, Math.min(30, stepX * 0.66));
    const yOf = val => T + plotH * (1 - val / maxVal);

    const gridLines = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const val = maxVal * f;
      const yy = yOf(val).toFixed(1);
      const lbl = asShare ? Math.round(val) + '%' : (val >= 1000 ? fmtInt(val) : fmt(val, 1));
      return '<path d="M' + L + ' ' + yy + 'H' + (W - R) + '"/><text x="' + (L - 7) + '" y="' + (Number(yy) + 4) + '" text-anchor="end">' + lbl + '</text>';
    }).join('');

    let bars = '';
    let xTicks = '';
    for (let i = 0; i < years.length; i++) {
      const cx = L + stepX * (i + 0.5);
      if (i === 0 || i === years.length - 1 || years[i] % 3 === 0) {
        xTicks += '<text x="' + cx.toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + years[i] + '</text>';
      }
      if (!validCols[i].any || validCols[i].sum <= 0) continue;
      let acc = 0;
      for (const [k, label, color] of stackSpec) {
        const raw = seriesDict[k]?.[i];
        if (!Number.isFinite(raw) || raw <= 0) continue;
        const val = asShare ? (raw / validCols[i].sum) * 100 : raw;
        const yTop = yOf(acc + val);
        const yBot = yOf(acc);
        const h = Math.max(0.6, yBot - yTop);
        bars += '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + yTop.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + h.toFixed(1) + '" fill="' + color + '"><title>' + years[i] + ' · ' + esc(label) + '：' + (asShare ? val.toFixed(1) + '%（' + fmt(raw, 1) + '）' : fmt(raw, 1)) + '</title></rect>';
        acc += val;
      }
    }

    return (
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="分品种年度结构柱状图">' +
        '<g class="pl-grid">' + gridLines + '</g>' +
        '<g>' + bars + '</g>' +
        '<g class="pl-ticks">' + xTicks + '</g>' +
      '</svg>'
    );
  }

  function svgMonthlyChart(em, peerEm, mode) {
    if (!em || !em.periods?.length) {
      return '<p class="pl-empty">该国家暂未向 Ember 报送高频月度电网数据，请切换至「年度发电与装机」或「一次能源结构」查看 2010—2025 完整年度序列。</p>';
    }
    const periods = em.periods;
    const n = periods.length;
    const W = 780, H = 264, L = 58, R = 20, T = 16, B = 32;
    const xOf = i => L + ((W - L - R) * i) / Math.max(n - 1, 1);

    const seriesList = [];
    if (mode === 'cleanShare') {
      seriesList.push({vals: em.cleanShare, cls: 'pl-current', fill: true});
      if (peerEm?.periods?.length) {
        const mapP = Object.fromEntries(peerEm.periods.map((p, idx) => [p, peerEm.cleanShare[idx]]));
        seriesList.push({vals: periods.map(p => mapP[p] ?? null), cls: 'pl-peer', fill: false});
      }
    } else if (mode === 'index') {
      const b0 = em.gen.find(v => Number.isFinite(v) && v > 0) || 1;
      seriesList.push({vals: em.gen.map(v => Number.isFinite(v) ? (v / b0) * 100 : null), cls: 'pl-current', fill: true});
      if (peerEm?.periods?.length) {
        const p0 = peerEm.gen.find(v => Number.isFinite(v) && v > 0) || 1;
        const mapP = Object.fromEntries(peerEm.periods.map((p, idx) => [p, Number.isFinite(peerEm.gen[idx]) ? (peerEm.gen[idx] / p0) * 100 : null]));
        seriesList.push({vals: periods.map(p => mapP[p] ?? null), cls: 'pl-peer', fill: false});
      }
    } else {
      seriesList.push({vals: em.gen, cls: 'pl-current', fill: true});
      seriesList.push({vals: em.clean, cls: 'pl-dc-it', fill: false});
      const ws = periods.map((_, idx) => {
        const w = em.wind?.[idx], s = em.solar?.[idx];
        return (Number.isFinite(w) || Number.isFinite(s)) ? (w || 0) + (s || 0) : null;
      });
      seriesList.push({vals: ws, cls: 'pl-yoy', fill: false});
    }

    const allNums = seriesList.flatMap(s => s.vals).filter(Number.isFinite);
    if (!allNums.length) return '<p class="pl-empty">暂无可绘制的月度数值。</p>';
    let lo = mode === 'index' ? Math.min(...allNums) * 0.94 : 0;
    let hi = Math.max(...allNums) * 1.06;
    if (hi <= lo) hi = lo + 10;
    const yOf = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));

    const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const val = lo + (hi - lo) * f;
      const yy = yOf(val).toFixed(1);
      const lbl = mode === 'cleanShare' ? val.toFixed(0) + '%' : fmt(val, val >= 100 ? 0 : 1);
      return '<path d="M' + L + ' ' + yy + 'H' + (W - R) + '"/><text x="' + (L - 7) + '" y="' + (Number(yy) + 4) + '" text-anchor="end">' + lbl + '</text>';
    }).join('');

    const buildPath = vals => {
      let d = '', pen = false;
      vals.forEach((v, idx) => {
        if (!Number.isFinite(v)) { pen = false; return; }
        d += (pen ? 'L' : 'M') + xOf(idx).toFixed(1) + ',' + yOf(v).toFixed(1) + ' ';
        pen = true;
      });
      return d.trim();
    };

    let area = '';
    const mainVals = seriesList[0].vals;
    const validIdx = mainVals.map((v, i) => Number.isFinite(v) ? i : -1).filter(i => i >= 0);
    if (seriesList[0].fill && validIdx.length > 1) {
      const mainPath = buildPath(mainVals);
      area = '<path d="' + mainPath + ' L' + xOf(validIdx.at(-1)).toFixed(1) + ',' + (H - B) + ' L' + xOf(validIdx[0]).toFixed(1) + ',' + (H - B) + ' Z" fill="#177a6e14"/>';
    }

    const lines = seriesList.map(s => {
      const d = buildPath(s.vals);
      return d ? '<path class="' + s.cls + '" d="' + d + '" fill="none"/>' : '';
    }).join('');

    const stepTick = Math.max(1, Math.round(n / 6));
    const ticks = periods.map((p, i) => (i === 0 || i === n - 1 || i % stepTick === 0)
      ? '<text x="' + xOf(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle') + '">' + p + '</text>'
      : ''
    ).join('');

    return (
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2024至2026月度电力走势">' +
        '<g class="pl-grid">' + grid + '</g>' +
        area + lines +
        '<g class="pl-ticks">' + ticks + '</g>' +
      '</svg>'
    );
  }

  function svgDualCompare(years, valsA, valsB, unitLabel) {
    const nums = [...valsA, ...valsB].filter(Number.isFinite);
    if (!nums.length) return '<p class="pl-empty">所选对比指标暂无有效观测。</p>';
    const lo = Math.min(0, ...nums);
    const hi = Math.max(...nums) * 1.07 || 10;
    const W = 780, H = 264, L = 62, R = 20, T = 16, B = 32;
    const xOf = i => L + ((W - L - R) * i) / Math.max(years.length - 1, 1);
    const yOf = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));

    const grid = [0, 0.25, 0.5, 0.75, 1].map(f => {
      const val = lo + (hi - lo) * f;
      const yy = yOf(val).toFixed(1);
      const lbl = unitLabel === '%' ? val.toFixed(0) + '%' : (val >= 1000 ? fmtInt(val) : fmt(val, 1));
      return '<path d="M' + L + ' ' + yy + 'H' + (W - R) + '"/><text x="' + (L - 7) + '" y="' + (Number(yy) + 4) + '" text-anchor="end">' + lbl + '</text>';
    }).join('');

    const pathOf = vals => {
      let d = '', pen = false;
      vals.forEach((v, i) => {
        if (!Number.isFinite(v)) { pen = false; return; }
        d += (pen ? 'L' : 'M') + xOf(i).toFixed(1) + ',' + yOf(v).toFixed(1) + ' ';
        pen = true;
      });
      return d.trim();
    };

    const pA = pathOf(valsA), pB = pathOf(valsB);
    const ticks = years.map((yr, i) => (i === 0 || i === years.length - 1 || yr % 3 === 0)
      ? '<text x="' + xOf(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + yr + '</text>'
      : ''
    ).join('');

    return (
      '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="双经济体指标趋势对比图">' +
        '<g class="pl-grid">' + grid + '</g>' +
        (pA ? '<path class="pl-current" d="' + pA + '" fill="none"/>' : '') +
        (pB ? '<path class="pl-peer" d="' + pB + '" fill="none"/>' : '') +
        '<g class="pl-ticks">' + ticks + '</g>' +
      '</svg>'
    );
  }

  function renderSwatches(stackSpec) {
    return '<div class="we-swatches">' +
      stackSpec.map(([, label, color]) => '<span><i style="background:' + color + '"></i>' + esc(label) + '</span>').join('') +
      '</div>';
  }

  function renderSelfSufficiency(snap) {
    const items = [
      ['煤炭', snap.coalProdTWh, snap.coalConsTWh, snap.coalSelfSuffPct],
      ['石油', snap.oilProdTWh, snap.oilConsTWh, snap.oilSelfSuffPct],
      ['天然气', snap.gasProdTWh, snap.gasConsTWh, snap.gasSelfSuffPct],
    ];
    return (
      '<div class="we-suff-list">' +
      items.map(([fuel, prod, cons, suff]) => {
        const hasCons = Number.isFinite(cons) && cons > 0.5;
        const barPct = Number.isFinite(suff) ? Math.min(100, Math.max(0, suff)) : 0;
        const tag = !hasCons
          ? '消费极少或未单列'
          : suff >= 105
            ? '净出口资源国（自给率 ' + suff.toFixed(0) + '%）'
            : suff >= 85
              ? '基本自给（' + suff.toFixed(0) + '%）'
              : '对外净进口依赖（自给率 ' + suff.toFixed(0) + '%）';
        return (
          '<div class="we-suff-item">' +
            '<div class="we-suff-head"><strong>' + fuel + '</strong><span>产量 ' + fmt(prod, 1) + ' TWh / 消费 ' + fmt(cons, 1) + ' TWh · <b>' + tag + '</b></span></div>' +
            '<div class="we-suff-track"><i style="width:' + barPct.toFixed(1) + '%" class="' + (suff >= 100 ? 'is-export' : '') + '"></i></div>' +
          '</div>'
        );
      }).join('') +
      '</div>'
    );
  }

  async function render(host, focus) {
    host.innerHTML = '<section class="pl-view"><div class="pl-main" aria-live="polite">正在读取全球主要国家能源与电力数据…</div></section>';
    const root = host.querySelector('.pl-main');
    root.removeAttribute('aria-live');

    let world;
    try {
      world = await readData();
    } catch {
      root.innerHTML = '<p class="pl-empty">全球各国能源数据库暂时无法读取。<button class="pl-retry">重试</button></p>';
      root.querySelector('button').onclick = () => render(host, focus);
      return;
    }
    if (!host.isConnected) return;

    const years = world.years || [];
    const economies = world.economies || [];
    const wantId = String(focus || '').toUpperCase();
    let econ = economies.find(e => e.id === wantId) || economies.find(e => e.id === 'CHN') || economies[0];
    let region = '全部';
    let lens = 'primary';
    let subMode = 'abs';
    let compareMetric = 'totalEnergy';
    let peerId = econ.id === 'CHN' ? 'USA' : 'CHN';
    let sortBy = 'totalEnergyTWh';

    const regionCounts = Object.fromEntries(
      REGIONS.map(r => [r, r === '全部' ? economies.length : economies.filter(e => e.region === r).length])
    );

    const peerOptions = () =>
      REGIONS.filter(r => r !== '全部')
        .map(reg =>
          '<optgroup label="' + reg + '">' +
          economies
            .filter(e => e.region === reg)
            .map(e => '<option value="' + esc(e.id) + '">' + esc(e.name) + '（' + esc(e.id) + '）</option>')
            .join('') +
          '</optgroup>'
        ).join('');

    root.innerHTML =
      '<div class="pl-toolbar">' +
        '<div class="pl-regions" role="group" aria-label="按区域筛选国家与经济体">' +
          REGIONS.map(r =>
            '<button type="button" data-weregion="' + r + '" aria-pressed="' + (r === region) + '">' +
            (r === '全部' ? '全部经济体' : r) + ' <small>' + regionCounts[r] + '</small></button>'
          ).join('') +
        '</div>' +
        '<div class="pl-summary"><a href="#energy" class="pl-gridjump">查看全球煤油气产量与国际基准价格序列（至 2026-11）→</a></div>' +
      '</div>' +
      '<div class="pl-sources" role="group" aria-label="选择国家或区域组织"></div>' +
      '<div class="pl-controls">' +
        '<label>研究分析视角<select data-we="lens">' +
          '<option value="primary">一次能源消费与品种结构（2010—2025）</option>' +
          '<option value="elec">年度发电量与分电源装机（TWh / GW）</option>' +
          '<option value="monthly">2024—2026 月度发电高频跟踪</option>' +
          '<option value="compare">跨国双经济体核心指标同图对标</option>' +
        '</select></label>' +
        '<label data-we-subwrap>口径细分<select data-we="subMode"></select></label>' +
        '<label>对标国家 / 经济体<select data-we="peer">' + peerOptions() + '</select></label>' +
      '</div>' +
      '<div class="pl-results" aria-live="polite"></div>' +
      '<section class="pl-overview">' +
        '<div class="pl-overview-head">' +
          '<div class="we-table-head">' +
            '<div><h3>全球 31 个主要国家与 4 大区域组织能源电力核心指标横截面对比</h3><p>点击任一国家名称即可切换上方全景图表；支持按一次能源规模、总发电量、发电总装机、清洁占比或 2026 年累计增速排序。</p></div>' +
            '<label class="we-sort-label">表格排序 <select data-we-sort>' +
              '<option value="totalEnergyTWh">按 2025 一次能源总供给</option>' +
              '<option value="genTWh">按 2025 年度总发电量</option>' +
              '<option value="totalCapGW">按发电总装机容量（GW）</option>' +
              '<option value="cleanElecSharePct">按清洁电力占比（%）</option>' +
              '<option value="elecPerCapitaKWh">按人均发电水平（kWh/人）</option>' +
              '<option value="ytd2026YoYPct">按 2026 累计发电同比增速</option>' +
            '</select></label>' +
          '</div>' +
        '</div>' +
        '<div class="pl-overview-scroll"><table class="pl-overview-table"><thead><tr>' +
          '<th>国家 / 经济体</th><th>所属区域</th><th>2025 一次能源（TWh）</th><th>化石能源占比</th><th>2025 总发电（TWh）</th><th>发电总装机（GW）</th><th>清洁电力占比</th><th>风光发电占比</th><th>人均发电（kWh）</th><th>2026 累计发电同比</th>' +
        '</tr></thead><tbody data-we-tbody></tbody></table></div>' +
      '</section>';

    const sourcesBox = root.querySelector('.pl-sources');
    const lensSelect = root.querySelector('[data-we="lens"]');
    const subSelect = root.querySelector('[data-we="subMode"]');
    const peerSelect = root.querySelector('[data-we="peer"]');
    const results = root.querySelector('.pl-results');
    const tbody = root.querySelector('[data-we-tbody]');
    const sortSelect = root.querySelector('[data-we-sort]');

    function populateSubOptions() {
      let opts = [];
      if (lens === 'primary') {
        opts = [['abs', '一次能源绝对量（TWh）'], ['share', '一次能源品种占比（%）']];
      } else if (lens === 'elec') {
        opts = [['genAbs', '分电源发电量（TWh）'], ['genShare', '分电源发电占比（%）'], ['capGw', '分电源发电装机容量（GW）']];
      } else if (lens === 'monthly') {
        opts = [['split', '月度总发电 + 清洁 / 风光拆解（TWh）'], ['index', '与对标国月度增速指数（2024-01=100）'], ['cleanShare', '与对标国月度清洁电力占比（%）']];
      } else {
        opts = Object.entries(COMPARE_METRICS).map(([k, v]) => [k, v.label]);
      }
      if (!opts.some(([k]) => k === (lens === 'compare' ? compareMetric : subMode))) {
        if (lens === 'compare') compareMetric = opts[0][0];
        else subMode = opts[0][0];
      }
      subSelect.innerHTML = opts.map(([k, lbl]) => '<option value="' + k + '">' + esc(lbl) + '</option>').join('');
      subSelect.value = lens === 'compare' ? compareMetric : subMode;
    }

    function renderTable() {
      const sorted = [...economies].sort((a, b) => {
        if (a.id === 'WRL') return -1;
        if (b.id === 'WRL') return 1;
        const va = a.snapshot[sortBy], vb = b.snapshot[sortBy];
        if (!Number.isFinite(va) && !Number.isFinite(vb)) return 0;
        if (!Number.isFinite(va)) return 1;
        if (!Number.isFinite(vb)) return -1;
        return vb - va;
      });
      tbody.innerHTML = sorted.map(e => {
        const s = e.snapshot;
        const yoy26 = s.ytd2026YoYPct;
        const yoyTxt = Number.isFinite(yoy26) ? (yoy26 >= 0 ? '+' : '') + yoy26.toFixed(1) + '%（至' + (s.latestMonth || '').slice(5) + '月）' : '年度统计';
        return (
          '<tr data-pick="' + esc(e.id) + '" class="' + (e.id === econ.id ? 'is-active' : '') + '">' +
            '<td><button type="button" class="pl-rowlink">' + esc(e.name) + '</button><small>' + esc(e.id) + '</small></td>' +
            '<td>' + esc(e.region) + '</td>' +
            '<td><strong>' + fmtInt(s.totalEnergyTWh) + '</strong></td>' +
            '<td>' + fmtPct(s.fossilEnergySharePct) + '</td>' +
            '<td><strong>' + fmtInt(s.genTWh) + '</strong></td>' +
            '<td>' + fmt(s.totalCapGW, 1) + (s.capYear && s.capYear !== 2025 ? '<small>' + s.capYear + '</small>' : '') + '</td>' +
            '<td>' + fmtPct(s.cleanElecSharePct) + '</td>' +
            '<td>' + fmtPct(s.windSolarElecSharePct) + '</td>' +
            '<td>' + fmtInt(s.elecPerCapitaKWh) + '</td>' +
            '<td class="' + (yoy26 > 0 ? 'pl-up' : yoy26 < 0 ? 'pl-down' : '') + '">' + esc(yoyTxt) + '</td>' +
          '</tr>'
        );
      }).join('');
    }

    function draw() {
      root.querySelectorAll('[data-weregion]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.weregion === region)));
      const visible = region === '全部' ? economies : economies.filter(e => e.region === region);
      sourcesBox.innerHTML = visible.map(e => {
        const s = e.snapshot;
        const tagRight = s.latestMonth ? '月度至 ' + s.latestMonth : '年度至 ' + (s.elecYear || 2025);
        return (
          '<button type="button" data-weid="' + esc(e.id) + '" aria-pressed="' + (e.id === econ.id) + '">' +
            '<small class="pl-card-tag"><i>' + esc(e.region) + '</i><b>' + esc(tagRight) + '</b></small>' +
            '<strong>' + esc(e.name) + ' · ' + esc(e.id) + '</strong>' +
            '<span>一次能源 ' + (Number.isFinite(s.totalEnergyTWh) ? fmtInt(s.totalEnergyTWh) + ' TWh' : '未单列') + ' · 发电 ' + fmtInt(s.genTWh) + ' TWh</span>' +
          '</button>'
        );
      }).join('');

      if (peerId === econ.id) peerId = econ.id === 'CHN' ? 'USA' : 'CHN';
      lensSelect.value = lens;
      populateSubOptions();
      peerSelect.value = peerId;
      Array.from(peerSelect.options).forEach(opt => { opt.disabled = opt.value === econ.id; });

      const peer = economies.find(e => e.id === peerId) || economies[0];
      const s = econ.snapshot;
      let chartTitle = '', unitBadge = '', chartSvg = '', legendHtml = '';

      if (lens === 'primary') {
        const asShare = subMode === 'share';
        chartTitle = econ.name + ' 2010—2025 一次能源消费品种结构' + (asShare ? '（占比 %）' : '（TWh）');
        unitBadge = asShare ? '合计 = 100%' : '单位：TWh（一次能源热值）';
        chartSvg = svgStackedColumns(years, econ.primaryAnnual, PRIMARY_STACK, asShare);
        legendHtml = renderSwatches(PRIMARY_STACK);
      } else if (lens === 'elec') {
        if (subMode === 'capGw') {
          chartTitle = econ.name + ' 2010—' + (s.capYear || 2025) + ' 分电源发电装机容量（GW）';
          unitBadge = '单位：吉瓦（GW）';
          chartSvg = svgStackedColumns(years, econ.elecAnnual, CAP_STACK, false);
          legendHtml = renderSwatches(CAP_STACK);
        } else {
          const asShare = subMode === 'genShare';
          chartTitle = econ.name + ' 2010—2025 分电源发电量结构' + (asShare ? '（占比 %）' : '（TWh）');
          unitBadge = asShare ? '总发电量 = 100%' : '单位：太瓦时（TWh）';
          chartSvg = svgStackedColumns(years, econ.elecAnnual, ELEC_STACK, asShare);
          legendHtml = renderSwatches(ELEC_STACK);
        }
      } else if (lens === 'monthly') {
        chartTitle = econ.name + ' 2024—2026 月度发电高频走势' + (subMode !== 'split' ? '（对标 ' + peer.name + '）' : '');
        unitBadge = subMode === 'cleanShare' ? '清洁发电占比（%）' : subMode === 'index' ? '定基指数（2024-01 = 100）' : '单位：TWh / 月';
        chartSvg = svgMonthlyChart(econ.elecMonthly, peer.elecMonthly, subMode);
        legendHtml = subMode === 'split'
          ? '<div class="pl-key"><span>月度总发电量</span><span class="pl-it-key">清洁电力合计（水+核+风+光+生）</span><span class="pl-yoy-key">风电 + 光伏合计</span><small>Ember 月度电力数据库</small></div>'
          : '<div class="pl-key"><span>' + esc(econ.name) + '</span><span class="pl-peer-key">' + esc(peer.name) + '</span><small>2024-01 至 ' + esc(s.latestMonth || '2026') + '</small></div>';
      } else {
        const mSpec = COMPARE_METRICS[compareMetric] || COMPARE_METRICS.totalEnergy;
        chartTitle = econ.name + ' vs ' + peer.name + '：' + mSpec.label;
        unitBadge = '单位：' + mSpec.unit;
        chartSvg = svgDualCompare(years, mSpec.get(econ), mSpec.get(peer), mSpec.unit);
        legendHtml = '<div class="pl-key"><span>' + esc(econ.name) + '</span><span class="pl-peer-key">' + esc(peer.name) + '</span><small>2010—2025 年度实测序列对标</small></div>';
      }

      const kpi = (label, val, note) => '<div><span>' + label + '</span><strong>' + val + '</strong><small>' + note + '</small></div>';

      results.innerHTML =
        '<div class="pl-sheet">' +
          '<div class="pl-charthead">' +
            '<div><span>' + esc(econ.region + ' · ' + econ.nameEn + '（' + econ.id + '）') + '</span><h2>' + esc(chartTitle) + '</h2></div>' +
            '<b>' + esc(unitBadge) + '</b>' +
          '</div>' +
          '<div class="pl-chart">' + chartSvg + '</div>' +
          legendHtml +
          '<div class="pl-kpis we-kpis-6">' +
            kpi('2025 一次能源总供给',
                Number.isFinite(s.totalEnergyTWh) ? fmtInt(s.totalEnergyTWh) + ' <em>TWh</em>' : '未单列',
                '同比 ' + fmtPct(s.totalEnergyYoYPct, true) + ' · 人均 ' + fmtInt(s.energyPerCapitaKWh) + ' kWh') +
            kpi('化石占比与终端电气化',
                fmtPct(s.fossilEnergySharePct),
                '发电占一次能源 ' + fmtPct(s.elecShareEnergyPct) + ' · 低碳 ' + fmtPct(s.lowCarbonEnergySharePct)) +
            kpi('2025 年度总发电量',
                fmtInt(s.genTWh) + ' <em>TWh</em>',
                '同比 ' + fmtPct(s.genYoYPct, true) + ' · 人均 ' + fmtInt(s.elecPerCapitaKWh) + ' kWh') +
            kpi('发电总装机容量',
                fmt(s.totalCapGW, 1) + ' <em>GW</em>',
                '风电+光伏装机 ' + fmt(s.windSolarCapGW, 1) + ' GW' + (s.capYear ? '（' + s.capYear + '）' : '')) +
            kpi('清洁电力与风光占比',
                fmtPct(s.cleanElecSharePct),
                '风光发电 ' + fmtPct(s.windSolarElecSharePct) + ' · 碳强度 ' + fmtInt(s.carbonIntensityGCO2) + ' g/kWh') +
            kpi('2026 月度累计发电',
                Number.isFinite(s.ytd2026GenTWh) ? fmt(s.ytd2026GenTWh, 1) + ' <em>TWh</em>' : '年度发布',
                s.ytd2026Period ? s.ytd2026Period + ' 同比 ' + fmtPct(s.ytd2026YoYPct, true) : '由年度统计公报覆盖') +
          '</div>' +
        '</div>' +
        '<div class="pl-bottom">' +
          '<section>' +
            '<h3>' + esc(econ.name) + ' 一次化石能源生产与自给率（' + (s.primaryYear || 2025) + ' 年）</h3>' +
            '<p>按热值统一折算为太瓦时（TWh），对比本国上游煤炭、原油与天然气一次产量及国内一次消费量；自给率高于 100% 表示净出口资源国，低于 100% 反映对外进口依赖程度。</p>' +
            renderSelfSufficiency(s) +
            '<p class="pl-origin">' +
              (world.sources || []).map(src => link(src.url, src.name)).join(' · ') +
            '</p>' +
          '</section>' +
          '<section>' +
            '<h3>国别能源电力全序列导出</h3>' +
            '<p>支持一键导出 <b>' + esc(econ.name) + '</b> 2010—2025 年一次能源消费、煤油气产量、分电源发电量、分电源装机容量及 2024—2026 月度电力序列 CSV，或下载全球 35 个主要经济体横截面指标总表。</p>' +
            '<div class="pl-download">' +
              '<button type="button" data-we-csv>下载 ' + esc(econ.name) + ' 全序列 CSV ↓</button>' +
              '<a download href="' + base + 'world-energy-summary.csv">下载全球 35 国横截面总表 CSV ↓</a>' +
            '</div>' +
            '<details class="pl-table">' +
              '<summary>查看 ' + esc(econ.name) + ' 2010—2025 年度关键指标明细表</summary>' +
              '<div><table><thead><tr><th>年份</th><th>一次能源（TWh）</th><th>总发电（TWh）</th><th>总装机（GW）</th><th>清洁发电占比</th><th>碳强度</th></tr></thead><tbody>' +
                years.map((yr, idx) =>
                  '<tr><td>' + yr + '</td><td>' + fmt(econ.primaryAnnual.total[idx], 1) + '</td><td><b>' + fmt(econ.elecAnnual.gen[idx], 1) + '</b></td><td>' + fmt(econ.elecAnnual.capTotal[idx], 1) + '</td><td>' + fmtPct(econ.elecAnnual.cleanShare[idx]) + '</td><td>' + fmtInt(econ.elecAnnual.intensity[idx]) + '</td></tr>'
                ).reverse().join('') +
              '</tbody></table></div>' +
            '</details>' +
          '</section>' +
        '</div>';

      results.querySelector('[data-we-csv]').onclick = () => {
        const rows = [[
          'code', 'name', 'freq', 'period', 'primary_total_TWh', 'coal_energy_TWh', 'oil_energy_TWh', 'gas_energy_TWh',
          'coal_prod_TWh', 'oil_prod_TWh', 'gas_prod_TWh', 'elec_gen_TWh', 'elec_demand_TWh', 'cap_total_GW',
          'coal_elec_TWh', 'gas_elec_TWh', 'nuclear_elec_TWh', 'hydro_elec_TWh', 'wind_elec_TWh', 'solar_elec_TWh',
          'clean_elec_share_pct', 'carbon_intensity_gCO2_kWh'
        ]];
        years.forEach((yr, i) => {
          const pa = econ.primaryAnnual, ea = econ.elecAnnual;
          rows.push([
            econ.id, econ.name, 'annual', yr,
            pa.total[i] ?? '', pa.coal[i] ?? '', pa.oil[i] ?? '', pa.gas[i] ?? '',
            pa.coalProd[i] ?? '', pa.oilProd[i] ?? '', pa.gasProd[i] ?? '',
            ea.gen[i] ?? '', ea.demand[i] ?? '', ea.capTotal[i] ?? '',
            ea.coal[i] ?? '', ea.gas[i] ?? '', ea.nuclear[i] ?? '', ea.hydro[i] ?? '', ea.wind[i] ?? '', ea.solar[i] ?? '',
            ea.cleanShare[i] ?? '', ea.intensity[i] ?? ''
          ]);
        });
        if (econ.elecMonthly?.periods?.length) {
          const em = econ.elecMonthly;
          em.periods.forEach((p, i) => {
            rows.push([
              econ.id, econ.name, 'monthly', p, '', '', '', '', '', '', '',
              em.gen[i] ?? '', em.demand[i] ?? '', '',
              em.coal[i] ?? '', em.gas[i] ?? '', em.nuclear[i] ?? '', em.hydro[i] ?? '', em.wind[i] ?? '', em.solar[i] ?? '',
              em.cleanShare[i] ?? '', em.intensity[i] ?? ''
            ]);
          });
        }
        const blob = new Blob(['\ufeff' + rows.map(r => r.join(',')).join('\r\n') + '\r\n'], {type: 'text/csv;charset=utf-8'});
        const u = URL.createObjectURL(blob), a = document.createElement('a');
        a.href = u;
        a.download = 'world-energy-' + econ.id.toLowerCase() + '.csv';
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 3000);
      };

      renderTable();
    }

    root.querySelector('.pl-regions').onclick = e => {
      const b = e.target.closest('button[data-weregion]');
      if (!b) return;
      region = b.dataset.weregion;
      if (region !== '全部' && econ.region !== region) {
        const first = economies.find(x => x.region === region);
        if (first) {
          econ = first;
          history.replaceState(null, '', '#world/' + econ.id);
        }
      }
      draw();
    };

    sourcesBox.onclick = e => {
      const b = e.target.closest('button[data-weid]');
      if (!b) return;
      const picked = economies.find(x => x.id === b.dataset.weid);
      if (!picked) return;
      econ = picked;
      history.replaceState(null, '', '#world/' + econ.id);
      draw();
    };

    root.querySelector('.pl-controls').onchange = e => {
      const k = e.target.dataset.we;
      if (!k) return;
      if (k === 'lens') lens = e.target.value;
      else if (k === 'subMode') {
        if (lens === 'compare') compareMetric = e.target.value;
        else subMode = e.target.value;
      } else if (k === 'peer') peerId = e.target.value;
      draw();
    };

    sortSelect.onchange = () => {
      sortBy = sortSelect.value;
      renderTable();
    };

    tbody.onclick = e => {
      const tr = e.target.closest('tr[data-pick]');
      if (!tr) return;
      const picked = economies.find(x => x.id === tr.dataset.pick);
      if (!picked) return;
      econ = picked;
      if (region !== '全部' && econ.region !== region) region = '全部';
      history.replaceState(null, '', '#world/' + econ.id);
      draw();
      root.scrollIntoView({behavior: 'smooth', block: 'start'});
    };

    draw();
  }

  window.WorldEnergy = {render};
})();
