(() => {
  'use strict';

  const DATA_URL = './assets/public-data/electricity-demand.json';
  let cachedPayload = null;

  const GLOBAL_REGIONS = ['全部', '亚太与东亚', '东南亚', '北美', '欧洲', '中东·欧亚·新兴', '全球与区域组织'];
  const CN_REGIONS = ['全部', '南方五省区', '华东', '华北', '华中', '西北', '西南', '东北'];

  const PEER_PRESETS = {
    major: {label: '中美欧印日越', ids: ['CHN', 'USA', 'EU', 'IND', 'JPN', 'VNM']},
    asean: {label: '东南亚六国', ids: ['IDN', 'VNM', 'THA', 'MYS', 'SGP', 'PHL']},
    g7: {label: '欧美日发达体', ids: ['USA', 'DEU', 'FRA', 'GBR', 'ITA', 'JPN', 'CAN']},
    emerging: {label: '新兴工业国', ids: ['CHN', 'IND', 'BRA', 'RUS', 'TUR', 'MEX', 'SAU']},
  };

  const LINE_COLORS = ['#116b60', '#c85a24', '#2b6cb0', '#7d5ba6', '#b78122', '#21967a', '#a8436b'];

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(v) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: 0, maximumFractionDigits: d}) : '—';
  const fmtInt = v => Number.isFinite(v) ? Math.round(v).toLocaleString('zh-CN') : '—';
  const fmtPct = (v, sign = false, d = 1) => Number.isFinite(v) ? (sign && v > 0 ? '+' : '') + v.toFixed(d) + '%' : '—';

  const CN_SCOPE = '全社会用电量减规模以上工业发电量是统计差额。规上发电不含部分分布式光伏、小水电等规下发电量，差额和比值不能据以判断跨省交换电量、供电自给程度或高峰余缺。中电联另行公布的净外送电量单列，不由差额推算。';
  const signedGap = v => Number.isFinite(v) ? (v > 0 ? '+' : '') + fmt(v, 2) : '—';
  const compareDesc = (a, b) => (b ?? -Infinity) - (a ?? -Infinity);

  // Older public files carry exchange labels for a difference between two different statistical scopes.
  function comparableProvince(p) {
    const s = p.snapshot;
    const known = Number.isFinite(s.demand2025) && Number.isFinite(s.gen2025);
    const gap = known ? Math.round((s.demand2025 - s.gen2025) * 100) / 100 : null;
    const ratio = known && s.demand2025 > 0 ? s.gen2025 / s.demand2025 * 100 : null;
    const comparison = !known ? '统计数据不全' : `用电${gap > 0 ? '高于' : gap < 0 ? '低于' : '等于'}规上发电`;
    let note = s.note || '';
    if (!('demandMinusGen2025' in s)) {
      if (p.code === '31') note = note.replace(/^本地发电自给率[^；]+；/, `本地规上发电量${fmt(s.gen2025)}亿千瓦时，与全社会用电量之比为${fmtPct(ratio)}；`);
      if (p.code === '11') note = note.replace(/本地发电仅[^。]+。/, `本地规上发电量${fmt(s.gen2025)}亿千瓦时。`);
      if (p.code === '61') note = note.replace(/，净外送逾[\d.]+亿千瓦时。/, '。');
      if (p.code === '35') note = note.replace('发用电基本自给并', '并');
    }
    return {...p, snapshot: {...s, demandMinusGen2025: gap, genDemandRatioPct: ratio, comparison, note}};
  }

  async function loadData() {
    if (cachedPayload) return cachedPayload;
    const resp = await fetch(DATA_URL);
    if (!resp.ok) throw new Error('HTTP ' + resp.status);
    const payload = await resp.json();
    payload.china.provinces = payload.china.provinces.map(comparableProvince);
    payload.methodologyNotes = (payload.methodologyNotes || []).map(n => n.startsWith('国内分省发用电平衡差额') ? CN_SCOPE : n);
    // Only legacy bulletins lack the separate monthly and year-to-date industry rows.
    const legacy = payload.china.national.sectoralPeriods.find(s => s.period === '2026年1—10月' && /互联网数据服务\d/.test(s.highlights));
    if (legacy) {
      const industry = '互联网数据服务（行业统计，非全部算力用电）：';
      legacy.highlights = legacy.highlights.replace('互联网数据服务', industry + '累计用电').replace('10月当月', '10月当月全社会用电量');
      try {
        const res = await fetch('./assets/public-data/provincial-supply-demand-atlas.json');
        const p = res.ok && (await res.json()).nationalPulse;
        if (p && p.dataServiceSourceUrl === legacy.sourceUrl && p.ytd2026Period === legacy.period && p.dataServiceMonthPeriod
            && [p.dataServiceMonthYiKwh, p.dataServiceMonthYoYPct, p.dataServiceYtdYiKwh, p.dataServiceYtdYoYPct].every(Number.isFinite)) {
          legacy.highlights = legacy.highlights.replace(/互联网数据服务[^；]+/, `${industry}${p.dataServiceMonthPeriod}${fmt(p.dataServiceMonthYiKwh)}亿千瓦时（同比${fmtPct(p.dataServiceMonthYoYPct, true)}），${p.ytd2026Period}累计${fmt(p.dataServiceYtdYiKwh)}亿千瓦时（同比${fmtPct(p.dataServiceYtdYoYPct, true)}）`);
        }
      } catch { /* Keep only the explicitly labelled cumulative observation. */ }
    }
    cachedPayload = payload;
    return cachedPayload;
  }

  function triggerCsvDownload(filename, rows) {
    const csvBody = rows.map(r => r.map(cell => {
      const s = String(cell ?? '');
      return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(',')).join('\n');
    const blob = new Blob(['\uFEFF' + csvBody], {type: 'text/csv;charset=utf-8'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function provincialCsvRows(cn) {
    // Preserve the original 28-column order, including the independently published CEC series.
    const years = [2007, 2010, 2015, 2020, 2021, 2022, 2023, 2024, 2025];
    const header = ['2025排名', '行政代码', '省区市', '区域电网分组', '南方五省区', ...years.map(y => `${y}用电_亿kWh`),
      '2025同比_%', '十四五年均增速_%', '占全国比重_%', '2025规上发电_亿kWh', '2025清洁发电_亿kWh',
      '全社会用电减规上发电统计差额_亿kWh', '规上发电与全社会用电之比_%', '中电联公布净外送（宁夏为跨区外送下限）_亿kWh', '发用电统计比较',
      '常住人口_万人', '人均用电量_kWh', '2025统计口径', '数据出处', '出处链接'];
    return [header, ...cn.provinces.map(p => {
      const s = p.snapshot;
      return [s.rank2025, p.code, p.name, p.region, p.isSouth5 ? '是' : '否', ...years.map(y => p.annualDemand[cn.annualYears.indexOf(y)]),
        s.yoy2025Pct, s.cagr14thFypPct, s.nationalSharePct, s.gen2025, s.cleanGen2025, s.demandMinusGen2025,
        s.genDemandRatioPct?.toFixed(1), s.cecOfficialExport2025, s.comparison, s.populationWan, s.perCapitaKWh,
        s.basis2025, s.sourceName, s.sourceUrl];
    })];
  }

  function parseFocus(focus) {
    const f = String(focus || '').trim();
    if (!f) return {mode: 'global', target: 'CHN', cnRegion: '全部'};
    if (f === 'cn') return {mode: 'cn', target: '44', cnRegion: '全部'};
    if (f === 'cn-south') return {mode: 'cn', target: '44', cnRegion: '南方五省区'};
    if (f.startsWith('cn-')) return {mode: 'cn', target: f.slice(3) || '44', cnRegion: '全部'};
    return {mode: 'global', target: f.toUpperCase(), cnRegion: '全部'};
  }

  function buildGlobalAnnualSvg(eco, years) {
    const dem = eco.annual.demand || [];
    const gen = eco.annual.gen || [];
    const yoy = eco.annual.yoyPct || [];
    const valid = [...dem, ...gen].filter(Number.isFinite);
    if (!valid.length) return '<p class="pl-empty">暂无该经济体年度用电序列。</p>';

    const W = 820, H = 270, L = 58, R = 52, T = 20, B = 36;
    const pw = W - L - R, ph = H - T - B;
    const maxV = Math.max(...valid) * 1.08 || 1;
    const yoyVals = yoy.filter(Number.isFinite);
    const maxYoy = Math.max(12, ...yoyVals.map(v => Math.abs(v))) * 1.15;

    const xAt = i => L + (i / Math.max(1, years.length - 1)) * pw;
    const yAt = v => T + ph - (v / maxV) * ph;
    const yYoy = v => T + ph / 2 - (v / (maxYoy * 2)) * ph;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = (maxV * k) / 4;
      const y = yAt(val);
      grid += `<path d="M${L} ${y.toFixed(1)}H${W - R}"/><text x="${L - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(val, val >= 100 ? 0 : 1)}</text>`;
    }
    for (const yv of [-10, 0, 10]) {
      if (Math.abs(yv) <= maxYoy) {
        const yy = yYoy(yv);
        grid += `<text x="${W - R + 6}" y="${(yy + 4).toFixed(1)}" text-anchor="start" fill="#9e5427">${yv > 0 ? '+' : ''}${yv}%</text>`;
      }
    }

    let ticks = '';
    years.forEach((yr, i) => {
      if (yr % 5 === 0 || i === years.length - 1) {
        ticks += `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${yr}</text>`;
      }
    });

    const demPts = dem.map((v, i) => Number.isFinite(v) ? [xAt(i), yAt(v), years[i], v] : null).filter(Boolean);
    const genPts = gen.map((v, i) => Number.isFinite(v) ? [xAt(i), yAt(v), years[i], v] : null).filter(Boolean);
    const yoyPts = yoy.map((v, i) => Number.isFinite(v) ? [xAt(i), yYoy(v), years[i], v] : null).filter(Boolean);

    const pathStr = pts => pts.map((p, idx) => (idx ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const areaStr = demPts.length > 1
      ? `${pathStr(demPts)} L${demPts.at(-1)[0].toFixed(1)} ${(T + ph).toFixed(1)} L${demPts[0][0].toFixed(1)} ${(T + ph).toFixed(1)} Z`
      : '';

    const circles = demPts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.8" fill="#116b60"><title>${p[2]}年 用电需求：${fmt(p[3], 2)} TWh</title></circle>`).join('');

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(eco.name)} 2000至2025年用电需求与发电量趋势">
      <g class="pl-grid">${grid}</g>
      <g class="pl-ticks">${ticks}</g>
      ${areaStr ? `<path d="${areaStr}" fill="#116b60" opacity="0.09"/>` : ''}
      ${genPts.length > 1 ? `<path d="${pathStr(genPts)}" fill="none" stroke="#2b6cb0" stroke-width="2" stroke-dasharray="5 3"/>` : ''}
      ${yoyPts.length > 1 ? `<path d="${pathStr(yoyPts)}" fill="none" stroke="#c85a24" stroke-width="1.6" stroke-dasharray="2.5 3" opacity="0.85"/>` : ''}
      ${demPts.length > 1 ? `<path d="${pathStr(demPts)}" fill="none" stroke="#116b60" stroke-width="2.6"/>` : ''}
      ${circles}
    </svg>`;
  }

  function buildGlobalMonthlySvg(eco) {
    const m = eco.monthly || {};
    const periods = m.periods || [];
    const vals = m.demand || [];
    if (periods.length < 4) return '<p class="pl-empty">该经济体暂未公开高频月度用电序列，请切换至“年度趋势”或选择支持月度追踪的经济体（全球 32/35 个经济体已更新至 2026 年）。</p>';

    const W = 820, H = 270, L = 58, R = 24, T = 20, B = 38;
    const pw = W - L - R, ph = H - T - B;
    const cleanVals = vals.filter(Number.isFinite);
    const minV = Math.min(...cleanVals) * 0.88;
    const maxV = Math.max(...cleanVals) * 1.06;
    const span = (maxV - minV) || 1;

    const xAt = i => L + (i / Math.max(1, periods.length - 1)) * pw;
    const yAt = v => T + ph - ((v - minV) / span) * ph;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = minV + (span * k) / 4;
      const y = yAt(val);
      grid += `<path d="M${L} ${y.toFixed(1)}H${W - R}"/><text x="${L - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(val, val >= 100 ? 0 : 1)}</text>`;
    }

    let ticks = '';
    periods.forEach((p, i) => {
      if (p.endsWith('-01') || p.endsWith('-07') || i === periods.length - 1) {
        ticks += `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${p}</text>`;
      }
    });

    const pts = vals.map((v, i) => Number.isFinite(v) ? [xAt(i), yAt(v), periods[i], v, (m.yoyPct || [])[i]] : null).filter(Boolean);
    const dPath = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
    const area = `${dPath} L${pts.at(-1)[0].toFixed(1)} ${(T + ph).toFixed(1)} L${pts[0][0].toFixed(1)} ${(T + ph).toFixed(1)} Z`;

    const dots = pts.map(p => {
      const is26 = p[2].startsWith('2026-');
      return `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${is26 ? 3.3 : 2.3}" fill="${is26 ? '#c85a24' : '#116b60'}"><title>${p[2]} 当月用电：${fmt(p[3], 2)} TWh${Number.isFinite(p[4]) ? '（同比 ' + fmtPct(p[4], true) + '）' : ''}</title></circle>`;
    }).join('');

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(eco.name)} 2023至2026年月度用电量高频追踪">
      <g class="pl-grid">${grid}</g>
      <g class="pl-ticks">${ticks}</g>
      <path d="${area}" fill="#116b60" opacity="0.10"/>
      <path d="${dPath}" fill="none" stroke="#116b60" stroke-width="2.4"/>
      ${dots}
    </svg>`;
  }

  function buildGlobalPeersSvg(economies, peerIds, metric, years) {
    const selected = peerIds.map(id => economies.find(e => e.id === id)).filter(Boolean);
    if (!selected.length) return '<p class="pl-empty">请选择至少一个对比经济体。</p>';

    const seriesList = selected.map((e, idx) => {
      let arr;
      if (metric === 'index2010') {
        const baseIdx = years.indexOf(2010);
        const baseVal = e.annual.demand[baseIdx];
        arr = e.annual.demand.map(v => (Number.isFinite(v) && baseVal > 0) ? (v / baseVal) * 100 : null);
      } else if (metric === 'perCapita') {
        arr = e.annual.perCapitaKWh;
      } else {
        arr = e.annual.netImportsSharePct;
      }
      return {eco: e, color: LINE_COLORS[idx % LINE_COLORS.length], values: arr};
    });

    const allVals = seriesList.flatMap(s => s.values).filter(Number.isFinite);
    if (!allVals.length) return '<p class="pl-empty">所选指标暂无有效可比序列。</p>';

    const W = 820, H = 275, L = 62, R = 28, T = 20, B = 36;
    const pw = W - L - R, ph = H - T - B;
    const minV = Math.min(metric === 'netImpPct' ? -5 : 0, ...allVals) * (metric === 'netImpPct' ? 1.1 : 0.95);
    const maxV = Math.max(...allVals) * 1.08 || 1;
    const span = (maxV - minV) || 1;

    const xAt = i => L + (i / Math.max(1, years.length - 1)) * pw;
    const yAt = v => T + ph - ((v - minV) / span) * ph;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = minV + (span * k) / 4;
      const y = yAt(val);
      grid += `<path d="M${L} ${y.toFixed(1)}H${W - R}"/><text x="${L - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(val, Math.abs(val) >= 100 ? 0 : 1)}</text>`;
    }

    let ticks = '';
    years.forEach((yr, i) => {
      if (yr % 5 === 0 || i === years.length - 1) {
        ticks += `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${yr}</text>`;
      }
    });

    const lines = seriesList.map(s => {
      const pts = s.values.map((v, i) => Number.isFinite(v) ? [xAt(i), yAt(v), years[i], v] : null).filter(Boolean);
      if (pts.length < 2) return '';
      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
      const last = pts.at(-1);
      return `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="2.3"/>
        <circle cx="${last[0].toFixed(1)}" cy="${last[1].toFixed(1)}" r="3.2" fill="${s.color}">
          <title>${esc(s.eco.name)} (${last[2]}): ${fmt(last[3], 1)}</title>
        </circle>`;
    }).join('');

    const legend = '<div class="we-swatches">' + seriesList.map(s => {
      const lastVal = [...s.values].reverse().find(Number.isFinite);
      return `<span><i style="background:${s.color}"></i><b>${esc(s.eco.name)}</b>（最新 ${fmt(lastVal, 1)}）</span>`;
    }).join('') + '</div>';

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="多国用电指标横向对比">${`<g class="pl-grid">${grid}</g><g class="pl-ticks">${ticks}</g>${lines}`}</svg>${legend}`;
  }

  function renderSectoralBars(benchmarks) {
    const colors = {ind: '#1f5e53', com: '#2b7ea1', res: '#d99b43', oth: '#8a6d9b'};
    return `<div class="ed-sec-wrap">
      <div class="we-swatches" style="margin-bottom:10px">
        <span><i style="background:${colors.ind}"></i>第二产业 / 工业制造</span>
        <span><i style="background:${colors.com}"></i>第三产业 / 商业与公共服务（含算力机房）</span>
        <span><i style="background:${colors.res}"></i>城乡居民家庭生活</span>
        <span><i style="background:${colors.oth}"></i>交通直供与农林牧渔</span>
      </div>
      <div class="ed-sec-list">
        ${benchmarks.map(b => `<div class="ed-sec-row">
          <div class="ed-sec-meta">
            <strong>${esc(b.name)} <small>（${b.year} · 合计 ${fmt(b.totalTWh, 1)} TWh）</small></strong>
            <span>工业 <b>${fmt(b.industryPct, 1)}%</b> · 商业公共 <b>${fmt(b.commercialPct, 1)}%</b> · 居民 <b>${fmt(b.residentialPct, 1)}%</b> · <a href="${esc(b.sourceUrl)}" target="_blank" rel="noopener noreferrer">出处 ↗</a></span>
          </div>
          <div class="ed-sec-track" title="${esc(b.note)}">
            <i style="width:${b.industryPct}%;background:${colors.ind}"></i>
            <i style="width:${b.commercialPct}%;background:${colors.com}"></i>
            <i style="width:${b.residentialPct}%;background:${colors.res}"></i>
            <i style="width:${Math.max(0.4, b.otherPct)}%;background:${colors.oth}"></i>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function buildChinaRankSvg(provinces, metric, activeCode) {
    const sorted = [...provinces].sort((a, b) => {
      const sa = a.snapshot, sb = b.snapshot;
      if (metric === 'balance') return compareDesc(sa.demandMinusGen2025, sb.demandMinusGen2025);
      if (metric === 'perCapita') return (sb.perCapitaKWh || 0) - (sa.perCapitaKWh || 0);
      if (metric === 'cagr') return (sb.cagr14thFypPct || 0) - (sa.cagr14thFypPct || 0);
      return (sb.demand2025 || 0) - (sa.demand2025 || 0);
    });

    const rowH = 22;
    const W = 860, L = 86, R = 98, T = 14, B = 16;
    const H = T + B + sorted.length * rowH;
    const pw = W - L - R;

    if (metric === 'balance') {
      const vals = sorted.map(p => p.snapshot.demandMinusGen2025).filter(Number.isFinite);
      const maxAbs = Math.max(500, ...vals.map(v => Math.abs(v))) * 1.05;
      const zeroX = L + pw / 2;
      const halfW = pw / 2;

      const rowsSvg = sorted.map((p, i) => {
        const v = p.snapshot.demandMinusGen2025;
        const y = T + i * rowH;
        const w = Number.isFinite(v) ? (Math.abs(v) / maxAbs) * halfW : 0;
        const x = v >= 0 ? zeroX : zeroX - w;
        const fill = v >= 0 ? '#c86428' : '#1b7a69';
        const isSel = p.code === activeCode;
        const labelX = v >= 0 ? x + w + 5 : x - 5;
        const anchor = v >= 0 ? 'start' : 'end';
        return `<g class="ed-svg-row${isSel ? ' is-picked' : ''}" data-pick-prov="${p.code}" style="cursor:pointer">
          <rect x="0" y="${y}" width="${W}" height="${rowH - 2}" fill="${isSel ? '#e6f2ec' : 'transparent'}" rx="3"/>
          <text x="${L - 8}" y="${y + 14}" text-anchor="end" font-size="12" font-weight="${isSel ? '700' : '500'}" fill="#1c3f37">${esc(p.name)}</text>
          <rect x="${x.toFixed(1)}" y="${y + 3}" width="${w ? Math.max(1.5, w).toFixed(1) : 0}" height="${rowH - 8}" fill="${fill}" rx="2.5" opacity="${isSel ? 1 : 0.84}"/>
          <text x="${labelX.toFixed(1)}" y="${y + 14}" text-anchor="${anchor}" font-size="11.5" fill="${v >= 0 ? '#9c4311' : '#145a4d'}">${signedGap(v)}</text>
        </g>`;
      }).join('');

      return `<div class="we-swatches" style="margin:0 0 6px">
        <span><i style="background:#c86428"></i>正差额：全社会用电 &gt; 规上发电（亿千瓦时）</span>
        <span><i style="background:#1b7a69"></i>负差额：全社会用电 &lt; 规上发电（亿千瓦时）</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="全国分省全社会用电减规上发电统计差额对比图">
        <line x1="${zeroX}" y1="${T - 4}" x2="${zeroX}" y2="${H - B + 4}" stroke="#7d968c" stroke-width="1.2" stroke-dasharray="3 3"/>
        ${rowsSvg}
      </svg>`;
    }

    const getVal = p => metric === 'perCapita' ? (p.snapshot.perCapitaKWh || 0)
      : metric === 'cagr' ? (p.snapshot.cagr14thFypPct || 0)
      : (p.snapshot.demand2025 || 0);
    const maxV = Math.max(1, ...sorted.map(getVal)) * 1.04;
    const unitSuffix = metric === 'perCapita' ? ' kWh/人' : metric === 'cagr' ? '%' : ' 亿';

    const rowsSvg = sorted.map((p, i) => {
      const v = getVal(p);
      const y = T + i * rowH;
      const w = (Math.max(0, v) / maxV) * pw;
      const isSel = p.code === activeCode;
      const fill = p.isSouth5 ? '#157363' : '#2f6f8f';
      return `<g class="ed-svg-row${isSel ? ' is-picked' : ''}" data-pick-prov="${p.code}" style="cursor:pointer">
        <rect x="0" y="${y}" width="${W}" height="${rowH - 2}" fill="${isSel ? '#e6f2ec' : 'transparent'}" rx="3"/>
        <text x="${L - 8}" y="${y + 14}" text-anchor="end" font-size="12" font-weight="${isSel ? '700' : '500'}" fill="#1c3f37">${i + 1}. ${esc(p.name)}</text>
        <rect x="${L}" y="${y + 3}" width="${Math.max(2, w).toFixed(1)}" height="${rowH - 8}" fill="${fill}" rx="2.5" opacity="${isSel ? 1 : 0.84}"/>
        <text x="${(L + w + 6).toFixed(1)}" y="${y + 14}" text-anchor="start" font-size="11.5" fill="#23483f">${metric === 'perCapita' ? fmtInt(v) : fmt(v, 1)}${unitSuffix}</text>
      </g>`;
    }).join('');

    return `<div class="we-swatches" style="margin:0 0 6px">
      <span><i style="background:#157363"></i>南方五省区（粤·桂·滇·黔·琼）</span>
      <span><i style="background:#2f6f8f"></i>国网及蒙西等其他省区（点击任一省区条形切换下方单省深度工作台）</span>
    </div>
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="全国31省区用电指标排名">${rowsSvg}</svg>`;
  }

  function buildProvAnnualSvg(prov, annualYears) {
    const dem = prov.annualDemand || [];
    const genYears = prov.genYears || [];
    const genMap = new Map(genYears.map((y, i) => [y, (prov.annualGen || [])[i]]));
    const genAligned = annualYears.map(y => genMap.has(y) ? genMap.get(y) : null);

    const valid = [...dem, ...genAligned].filter(Number.isFinite);
    if (!valid.length) return '<p class="pl-empty">暂无该省年度序列。</p>';

    const W = 820, H = 265, L = 60, R = 24, T = 20, B = 36;
    const pw = W - L - R, ph = H - T - B;
    const maxV = Math.max(...valid) * 1.08 || 1;

    const xAt = i => L + (i / Math.max(1, annualYears.length - 1)) * pw;
    const yAt = v => T + ph - (v / maxV) * ph;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = (maxV * k) / 4;
      const y = yAt(val);
      grid += `<path d="M${L} ${y.toFixed(1)}H${W - R}"/><text x="${L - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(val, 0)}</text>`;
    }

    let ticks = '';
    annualYears.forEach((yr, i) => {
      if (yr % 3 === 0 || i === annualYears.length - 1) {
        ticks += `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${yr}</text>`;
      }
    });

    const demPts = dem.map((v, i) => Number.isFinite(v) ? [xAt(i), yAt(v), annualYears[i], v] : null).filter(Boolean);
    const genPts = genAligned.map((v, i) => Number.isFinite(v) ? [xAt(i), yAt(v), annualYears[i], v] : null).filter(Boolean);
    const pStr = pts => pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(prov.name)} 2007至2025年全社会用电量与规上发电量演进">
      <g class="pl-grid">${grid}</g>
      <g class="pl-ticks">${ticks}</g>
      ${genPts.length > 1 ? `<path d="${pStr(genPts)}" fill="none" stroke="#c86428" stroke-width="2.2" stroke-dasharray="5 3"/>` : ''}
      ${demPts.length > 1 ? `<path d="${pStr(demPts)}" fill="none" stroke="#116b60" stroke-width="2.6"/>` : ''}
      ${demPts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="3" fill="#116b60"><title>${p[2]}年 全社会用电量：${fmt(p[3], 2)} 亿千瓦时</title></circle>`).join('')}
      ${genPts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.5" fill="#c86428"><title>${p[2]}年 规上工业发电量：${fmt(p[3], 2)} 亿千瓦时</title></circle>`).join('')}
    </svg>`;
  }

  function buildProvMonthlySvg(prov, chinaData, mode, subgridId) {
    let periods = chinaData.monthlyPeriods2006_2023 || [];
    let values = prov.monthly2006_2023 || [];
    let titleLabel = prov.name;

    if (subgridId) {
      const sg = (chinaData.subgrids || []).find(s => s.id === subgridId);
      if (sg) {
        values = sg.monthly2006_2023 || [];
        titleLabel = sg.name;
      }
    } else if (Array.isArray(prov.monthly2024_2026) && prov.monthly2024_2026.some(Number.isFinite)) {
      periods = [...periods, ...(chinaData.monthlyPeriods2024_2026 || [])];
      values = [...values, ...prov.monthly2024_2026];
    }

    if (mode === 'seasonal') {
      const targetYears = Array.isArray(prov.monthly2024_2026) && !subgridId
        ? ['2021', '2022', '2023', '2024', '2025', '2026']
        : ['2019', '2020', '2021', '2022', '2023'];
      const byYr = new Map(targetYears.map(y => [y, Array(12).fill(null)]));
      periods.forEach((ym, idx) => {
        const y = ym.slice(0, 4);
        const m = Number(ym.slice(5, 7)) - 1;
        if (byYr.has(y) && Number.isFinite(values[idx])) byYr.get(y)[m] = values[idx];
      });
      const allV = [...byYr.values()].flat().filter(Number.isFinite);
      if (!allV.length) return '<p class="pl-empty">暂无该省分月季节序列。</p>';

      const W = 820, H = 265, L = 58, R = 24, T = 20, B = 36;
      const pw = W - L - R, ph = H - T - B;
      const minV = Math.min(...allV) * 0.88;
      const maxV = Math.max(...allV) * 1.06;
      const span = (maxV - minV) || 1;
      const xAt = m => L + (m / 11) * pw;
      const yAt = v => T + ph - ((v - minV) / span) * ph;

      let grid = '';
      for (let k = 0; k <= 4; k++) {
        const val = minV + (span * k) / 4;
        const y = yAt(val);
        grid += `<path d="M${L} ${y.toFixed(1)}H${W - R}"/><text x="${L - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(val, 0)}</text>`;
      }
      const ticks = Array.from({length: 12}, (_, m) => `<text x="${xAt(m).toFixed(1)}" y="${H - 10}" text-anchor="middle">${m + 1}月</text>`).join('');

      const lines = targetYears.map((yr, idx) => {
        const arr = byYr.get(yr);
        const pts = arr.map((v, m) => Number.isFinite(v) ? [xAt(m), yAt(v), m + 1, v] : null).filter(Boolean);
        if (pts.length < 2) return '';
        const col = LINE_COLORS[idx % LINE_COLORS.length];
        const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
        return `<path d="${d}" fill="none" stroke="${col}" stroke-width="${yr >= '2025' ? 2.6 : 1.9}"/>` +
          pts.map(p => `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="2.6" fill="${col}"><title>${titleLabel} ${yr}年${p[2]}月：${fmt(p[3], 2)} 亿千瓦时</title></circle>`).join('');
      }).join('');

      const swatches = '<div class="we-swatches">' + targetYears.map((yr, idx) =>
        `<span><i style="background:${LINE_COLORS[idx % LINE_COLORS.length]}"></i>${yr}年</span>`
      ).join('') + '</div>';

      return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titleLabel)} 分月季节性用电叠图"><g class="pl-grid">${grid}</g><g class="pl-ticks">${ticks}</g>${lines}</svg>${swatches}`;
    }

    // Full historical monthly series (last 120 months or full 2006-2026)
    const pairs = periods.map((p, i) => [p, values[i],i]).filter(([, v]) => Number.isFinite(v));
    if (pairs.length < 4) return '<p class="pl-empty">暂无该省月度历史数据。</p>';

    const W = 820, H = 265, L = 58, R = 24, T = 20, B = 36;
    const pw = W - L - R, ph = H - T - B;
    const maxV = Math.max(...pairs.map(x => x[1])) * 1.06 || 1;
    const xAt = i => L + (i / Math.max(1, periods.length - 1)) * pw;
    const yAt = v => T + ph - (v / maxV) * ph;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = (maxV * k) / 4;
      const y = yAt(val);
      grid += `<path d="M${L} ${y.toFixed(1)}H${W - R}"/><text x="${L - 7}" y="${(y + 4).toFixed(1)}" text-anchor="end">${fmt(val, 0)}</text>`;
    }
    let ticks = '';
    periods.forEach((ym, i) => {
      if ((ym.endsWith('-01') && Number(ym.slice(0, 4)) % 3 === 0 && i < periods.length-12) || i === periods.length - 1) {
        ticks += `<text x="${xAt(i).toFixed(1)}" y="${H - 10}" text-anchor="middle">${ym}</text>`;
      }
    });

    const runs = [];
    for (const point of pairs) {
      if (!runs.length || runs.at(-1).at(-1)[2]+1 !== point[2]) runs.push([]);
      runs.at(-1).push(point);
    }
    const line = run => run.map(([,v,i],j)=>(j?'L':'M')+xAt(i).toFixed(1)+' '+yAt(v).toFixed(1)).join(' ');
    const dPath = runs.map(line).join(' ');
    const area = runs.map(run=>line(run)+' L'+xAt(run.at(-1)[2])+' '+(T+ph)+' L'+xAt(run[0][2])+' '+(T+ph)+' Z').join(' ');

    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(titleLabel)} 月度全社会用电量长周期序列">
      <g class="pl-grid">${grid}</g>
      <g class="pl-ticks">${ticks}</g>
      <path d="${area}" fill="#116b60" opacity="0.09"/>
      <path d="${dPath}" fill="none" stroke="#116b60" stroke-width="1.8"/>
    </svg>`;
  }

  async function render(mount, focus) {
    mount.innerHTML = '<p class="pl-empty">正在加载全球 35 个主要经济体与国内 31 省区用电数据库…</p>';
    let payload;
    try {
      payload = await loadData();
    } catch (err) {
      mount.innerHTML = `<p class="pl-empty">用电数据库加载失败（${esc(err.message)}）。</p>`;
      return;
    }
    if (!mount.isConnected) return;

    const init = parseFocus(focus);
    // 列表可能补入往期通报，按全国统计期选择，不依赖数组顺序或分省共同期。
    const periods = payload.china.national.sectoralPeriods;
    const endMonth = sp => {
      const m = /^(\d{4})(?:年?全年|年1[—–-](\d{1,2})月)$/.exec(sp.period);
      return m && Number.isFinite(sp.totalYiKWh) ? Number(m[1])*100+Number(m[2]||12) : 0;
    };
    const latest = periods.reduce((best,sp,i) => endMonth(sp)>endMonth(periods[best]) ? i : best,0);
    const state = {
      mode: init.mode,
      // Global state
      gRegion: '全部',
      gQuery: '',
      gId: payload.global.economies.some(e => e.id === init.target) ? init.target : 'CHN',
      gChart: 'annual', // annual | monthly | peers | sectoral
      gPeerPreset: 'major',
      gPeerMetric: 'index2010', // index2010 | perCapita | netImpPct
      gSort: 'demand',
      // China state
      cnRegion: init.cnRegion || '全部',
      cnQuery: '',
      cnCode: payload.china.provinces.some(p => p.code === init.target) ? init.target
        : (payload.china.provinces.find(p => p.name === init.target)?.code || '44'),
      cnNatPeriodIdx: latest,
      cnRankMetric: 'demand', // demand | balance | perCapita | cagr
      cnProvChart: 'annual', // annual | seasonal | monthly
      cnSubgrid: '',
      cnSort: 'demand',
    };

    function draw() {
      const modeSwitch = `<nav class="pl-modes ed-modes-2" aria-label="用电数据维度切换">
        <a href="#demand" data-switch-mode="global" class="pl-mode-tab${state.mode === 'global' ? ' is-active' : ''}">
          <strong>全球主要国家用电需求（35 个经济体）</strong>
          <span>2000—2025 年度需求与人均用电 · 2026-11 月度追踪 · 中美欧分部门结构</span>
        </a>
        <a href="#demand/cn" data-switch-mode="cn" class="pl-mode-tab${state.mode === 'cn' ? ' is-active' : ''}">
          <strong>中国全国及 31 省区全社会用电量</strong>
          <span>${esc(periods[latest]?.period || '')}全国分产业用电 · 31 省区用电与规上发电对比</span>
        </a>
      </nav>`;

      if (state.mode === 'global') {
        drawGlobal(modeSwitch);
      } else {
        drawChina(modeSwitch);
      }
    }

    function drawGlobal(modeSwitch) {
      const g = payload.global;
      const q = state.gQuery.trim().toLowerCase();
      const filtered = g.economies.filter(e =>
        (state.gRegion === '全部' || e.region === state.gRegion) &&
        (!q || e.keywords.includes(q))
      );
      const eco = g.economies.find(e => e.id === state.gId) || filtered[0] || g.economies[0];
      const s = eco.snapshot;

      const sortedTable = [...g.economies].sort((a, b) => {
        const sa = a.snapshot, sb = b.snapshot;
        if (state.gSort === 'perCapita') return (sb.perCapitaKWh || -1) - (sa.perCapitaKWh || -1);
        if (state.gSort === 'cagr5') return (sb.cagr2020_2025Pct ?? -99) - (sa.cagr2020_2025Pct ?? -99);
        if (state.gSort === 'ytd2026') return (sb.ytd2026YoYPct ?? -99) - (sa.ytd2026YoYPct ?? -99);
        if (state.gSort === 'netImp') return (sb.netImportsTWh ?? -9999) - (sa.netImportsTWh ?? -9999);
        return (sb.demandTWh || 0) - (sa.demandTWh || 0);
      });

      let chartHtml = '';
      let chartSub = '';
      if (state.gChart === 'annual') {
        chartHtml = buildGlobalAnnualSvg(eco, g.years);
        chartSub = '<div class="we-swatches"><span><i style="background:#116b60"></i>年度用电总需求（左轴，TWh）</span><span><i style="background:#2b6cb0"></i>本国总发电量（左轴虚线，TWh）</span><span><i style="background:#c85a24"></i>年度同比增速（右轴虚线，%）</span></div>';
      } else if (state.gChart === 'monthly') {
        chartHtml = buildGlobalMonthlySvg(eco);
        chartSub = '<div class="we-swatches"><span><i style="background:#116b60"></i>2023—2025 月度用电需求（TWh）</span><span><i style="background:#c85a24"></i>2026 年最新月度实测点（悬停查看当月同比）</span></div>';
      } else if (state.gChart === 'peers') {
        const peerIds = PEER_PRESETS[state.gPeerPreset]?.ids || PEER_PRESETS.major.ids;
        chartHtml = buildGlobalPeersSvg(g.economies, peerIds, state.gPeerMetric, g.years);
        chartSub = `<div class="pl-controls" style="margin:10px 0 0">
          <label>对比经济体组合
            <select data-g-preset>${Object.entries(PEER_PRESETS).map(([k, v]) => `<option value="${k}"${k === state.gPeerPreset ? ' selected' : ''}>${esc(v.label)}</option>`).join('')}</select>
          </label>
          <label>横向对比指标
            <select data-g-pmetric>
              <option value="index2010"${state.gPeerMetric === 'index2010' ? ' selected' : ''}>用电增长指数（2010年 = 100）</option>
              <option value="perCapita"${state.gPeerMetric === 'perCapita' ? ' selected' : ''}>人均年用电量（kWh/人）</option>
              <option value="netImpPct"${state.gPeerMetric === 'netImpPct' ? ' selected' : ''}>跨境净受入占总需求比重（%）</option>
            </select>
          </label>
        </div>`;
      } else {
        chartHtml = renderSectoralBars(g.sectoralStructure || []);
      }

      mount.innerHTML = `<div class="pl-view">
        ${modeSwitch}
        <div class="pl-toolbar">
          <div class="pl-regions" role="group" aria-label="按区域筛选经济体">
            ${GLOBAL_REGIONS.map(r => {
              const cnt = r === '全部' ? g.economies.length : g.economies.filter(x => x.region === r).length;
              return `<button type="button" data-g-reg="${esc(r)}" aria-pressed="${state.gRegion === r}">${esc(r)}<small>${cnt}</small></button>`;
            }).join('')}
          </div>
          <label class="ed-search-box">
            <input type="search" data-g-q value="${esc(state.gQuery)}" placeholder="搜索国家、ISO代码（如 VNM / 越南 / 沙特）…" aria-label="筛选国家或经济体">
          </label>
        </div>

        <div class="pl-sources" role="listbox" aria-label="经济体列表">
          ${filtered.slice(0, 16).map(e => {
            const es = e.snapshot;
            return `<button type="button" data-g-pick="${e.id}" aria-pressed="${e.id === eco.id}">
              <div class="pl-card-tag"><i>${esc(e.id)} · ${esc(e.region)}</i><b>${es.latestMonth ? '月度至 ' + esc(es.latestMonth) : es.demandYear + '年度'}</b></div>
              <strong>${esc(e.name)} <small style="font-weight:400;opacity:.8">${esc(e.nameEn)}</small></strong>
              <span>${fmt(es.demandTWh, 1)} TWh（${fmtPct(es.demandYoYPct, true)}）· 人均 ${fmtInt(es.perCapitaKWh)} kWh</span>
            </button>`;
          }).join('')}
        </div>

        <section class="pl-sheet" style="margin-top:14px">
          <div class="pl-charthead">
            <div>
              <div class="pl-kicker">${esc(eco.region)} · ${esc(eco.id)} · 全球用电全景</div>
              <h2>${esc(eco.name)}（${esc(eco.nameEn)}）用电需求与结构剖析</h2>
            </div>
            <div class="pl-vtabs" role="tablist">
              <button type="button" data-g-chart="annual" aria-pressed="${state.gChart === 'annual'}">2000—2025 年度趋势</button>
              <button type="button" data-g-chart="monthly" aria-pressed="${state.gChart === 'monthly'}">2023—2026 月度高频</button>
              <button type="button" data-g-chart="peers" aria-pressed="${state.gChart === 'peers'}">多国叠加对比</button>
              <button type="button" data-g-chart="sectoral" aria-pressed="${state.gChart === 'sectoral'}">中美欧分部门结构</button>
            </div>
          </div>
          <div class="pl-chart" style="margin-top:10px">${chartHtml}</div>
          ${chartSub}
          ${s.domesticOfficialNote ? `<p class="pl-notice">口径提示：${esc(s.domesticOfficialNote)}</p>` : ''}

          <div class="pl-kpis we-kpis-6">
            <div><span>${s.demandYear} 用电总需求</span><strong>${fmt(s.demandTWh, 1)} <em>TWh</em></strong><small>同比 ${fmtPct(s.demandYoYPct, true)} · 占全球 ${fmtPct(s.worldSharePct)}</small></div>
            <div><span>近五年/十年复合增速</span><strong>${fmtPct(s.cagr2020_2025Pct, true)}</strong><small>2015—2025 年均 ${fmtPct(s.cagr2015_2025Pct, true)}</small></div>
            <div><span>人均年用电量</span><strong>${fmtInt(s.perCapitaKWh)} <em>kWh/人</em></strong><small>全球均值约 3,920 kWh/人</small></div>
            <div><span>本地发电与自给率</span><strong>${fmtPct(s.selfSuffPct, false, 1)}</strong><small>发电 ${fmt(s.genTWh, 1)} TWh · 净受入 ${fmt(s.netImportsTWh, 1)} TWh</small></div>
            <div><span>2026 累计用电追踪</span><strong>${s.ytd2026DemandTWh ? fmt(s.ytd2026DemandTWh, 1) + ' <em>TWh</em>' : '待披露'}</strong><small>${s.ytd2026Period ? esc(s.ytd2026Period) + '（' + fmtPct(s.ytd2026YoYPct, true) + '）' : '仅年度发布'}</small></div>
            <div><span>月度季节特征</span><strong>${s.seasonalPeakTroughRatio ? fmt(s.seasonalPeakTroughRatio, 2) + ' <em>倍</em>' : '—'}</strong><small>${s.peakMonth2025 ? '2025 峰值月：' + esc(s.peakMonth2025) : '月度峰谷比'}</small></div>
          </div>
        </section>

        <section class="pl-overview">
          <div class="we-table-head">
            <div class="pl-overview-head">
              <h3>全球 35 个主要经济体用电需求对账总表（2000—2026）</h3>
              <p>点击任一行可切换上方单国图表；跨境净受入为正表示净进口受端国（如意大利、英国、越南），为负表示净出口送端国（如法国、加拿大、瑞典、挪威）。</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <label class="we-sort-label">排序
                <select data-g-sort>
                  <option value="demand"${state.gSort === 'demand' ? ' selected' : ''}>2025 用电总量（降序）</option>
                  <option value="ytd2026"${state.gSort === 'ytd2026' ? ' selected' : ''}>2026 累计同比增速</option>
                  <option value="cagr5"${state.gSort === 'cagr5' ? ' selected' : ''}>2020—2025 年均增速</option>
                  <option value="perCapita"${state.gSort === 'perCapita' ? ' selected' : ''}>人均用电量（kWh/人）</option>
                  <option value="netImp"${state.gSort === 'netImp' ? ' selected' : ''}>净受入电量（TWh）</option>
                </select>
              </label>
              <a class="ed-dl-btn" download href="./assets/public-data/world-electricity-demand.csv">下载 35 国总表 CSV ↓</a>
              <button type="button" class="ed-dl-btn is-ghost" data-g-dl-one>导出 ${esc(eco.name)} 时序 CSV ↓</button>
            </div>
          </div>
          <div class="pl-overview-scroll">
            <table class="pl-overview-table">
              <thead>
                <tr>
                  <th>经济体</th><th>区域</th><th>2015 (TWh)</th><th>2020 (TWh)</th><th>2025 用电量 (TWh)</th>
                  <th>2025 同比</th><th>2020–25 年均</th><th>占全球</th><th>人均 (kWh)</th>
                  <th>净受入 (TWh)</th><th>2026 最新累计</th><th>2026 同比</th>
                </tr>
              </thead>
              <tbody>
                ${sortedTable.map(e => {
                  const es = e.snapshot;
                  return `<tr data-pick="${e.id}" class="${e.id === eco.id ? 'is-active' : ''}">
                    <td><button type="button" class="pl-rowlink" data-g-pick="${e.id}">${esc(e.name)}</button><small>${esc(e.id)}</small></td>
                    <td>${esc(e.region)}</td>
                    <td>${fmt(es.demand2015TWh, 1)}</td>
                    <td>${fmt(es.demand2020TWh, 1)}</td>
                    <td><b>${fmt(es.demandTWh, 1)}</b></td>
                    <td class="${(es.demandYoYPct || 0) >= 0 ? 'pl-up' : 'pl-down'}">${fmtPct(es.demandYoYPct, true)}</td>
                    <td>${fmtPct(es.cagr2020_2025Pct, true)}</td>
                    <td>${fmtPct(es.worldSharePct)}</td>
                    <td>${fmtInt(es.perCapitaKWh)}</td>
                    <td>${Number.isFinite(es.netImportsTWh) ? (es.netImportsTWh > 0 ? '+' : '') + fmt(es.netImportsTWh, 1) : '—'}</td>
                    <td>${es.ytd2026DemandTWh ? fmt(es.ytd2026DemandTWh, 1) + ' <small>(' + esc((es.latestMonth || '').slice(5)) + '月)</small>' : '—'}</td>
                    <td class="${(es.ytd2026YoYPct || 0) >= 0 ? 'pl-up' : 'pl-down'}">${fmtPct(es.ytd2026YoYPct, true)}</td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <div class="pl-bottom">
          <section>
            <h3>统计口径与国际对标方法说明</h3>
            ${(payload.methodologyNotes || []).map(n => `<p>${esc(n)}</p>`).join('')}
          </section>
          <section class="pl-origin">
            <h3>权威数据源与交叉核验</h3>
            <dl>
              ${(payload.sources || []).map(src => `<dt>来源</dt><dd><a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.name)} ↗</a></dd>`).join('')}
            </dl>
            <div class="pl-download">
              <a download href="./assets/public-data/world-electricity-demand.csv">全球 35 国用电 CSV ↓</a>
              <a download data-cn-dl-all href="./assets/public-data/china-provincial-demand.csv">国内 31 省用电 CSV ↓</a>
              <a href="#world/elec">对照各国终端电气化率 →</a>
            </div>
          </section>
        </div>
      </div>`;
    }

    function drawChina(modeSwitch) {
      const cn = payload.china;
      const nat = cn.national;
      const secPeriods = nat.sectoralPeriods || [];
      const curSec = secPeriods[state.cnNatPeriodIdx] || secPeriods.at(-1);

      const pShare = (curSec.primaryYiKWh / curSec.totalYiKWh * 100);
      const sShare = (curSec.secondaryYiKWh / curSec.totalYiKWh * 100);
      const tShare = (curSec.tertiaryYiKWh / curSec.totalYiKWh * 100);
      const rShare = (curSec.residentialYiKWh / curSec.totalYiKWh * 100);

      const q = state.cnQuery.trim().toLowerCase();
      const filteredProvs = cn.provinces.filter(p => {
        const regOk = state.cnRegion === '全部'
          || (state.cnRegion === '南方五省区' ? p.isSouth5 : p.region === state.cnRegion);
        const qOk = !q || p.name.includes(q) || p.nameEn.toLowerCase().includes(q) || p.region.includes(q) || p.code === q;
        return regOk && qOk;
      });

      const prov = cn.provinces.find(p => p.code === state.cnCode) || filteredProvs[0] || cn.provinces[0];
      const ps = prov.snapshot;
      const provSubgrids = (cn.subgrids || []).filter(sg => sg.parentCode === prov.code);

      let provChartHtml = '';
      let provChartKey = '';
      if (state.cnProvChart === 'annual') {
        provChartHtml = buildProvAnnualSvg(prov, cn.annualYears);
        provChartKey = '<div class="we-swatches"><span><i style="background:#116b60"></i>全社会用电量（2007—2025，亿千瓦时）</span><span><i style="background:#c86428"></i>规模以上工业发电量（2011—2025，亿千瓦时；统计差额不代表跨省交换电量）</span></div>';
      } else {
        provChartHtml = buildProvMonthlySvg(prov, cn, state.cnProvChart, state.cnSubgrid);
        provChartKey = `<div class="we-swatches"><span><i style="background:#116b60"></i>${prov.monthly2024_2026 ? '月度用电量（2006-03 至 2026-10，2024年起1—2月合计另列，单月留空）' : '月度全社会用电量（2006-03 至 2023-12 共 214 期，Power-Lab / 统计局口径）'}</span></div>`;
      }

      const sortedProvs = [...filteredProvs].sort((a, b) => {
        const sa = a.snapshot, sb = b.snapshot;
        if (state.cnSort === 'balance') return compareDesc(sa.demandMinusGen2025, sb.demandMinusGen2025);
        if (state.cnSort === 'selfSuff') return compareDesc(sa.genDemandRatioPct, sb.genDemandRatioPct);
        if (state.cnSort === 'perCapita') return (sb.perCapitaKWh || 0) - (sa.perCapitaKWh || 0);
        if (state.cnSort === 'cagr') return (sb.cagr14thFypPct || 0) - (sa.cagr14thFypPct || 0);
        return (sb.demand2025 || 0) - (sa.demand2025 || 0);
      });

      mount.innerHTML = `<div class="pl-view">
        ${modeSwitch}

        <section class="pl-sheet ed-nat-banner">
          <p><a href="#load/national" style="font-weight:700;color:#08655f">全国全社会用电量预测 →</a>　查看最新实绩之后的逐月预测、分产业增量及历史回测。</p>
          <div class="pl-charthead">
            <div>
              <div class="pl-kicker">国家能源局（NEA）· 中电联（CEC）官方发布</div>
              <h2>全国全社会用电量与四部门消费结构（2025 首破 10 万亿千瓦时）</h2>
            </div>
            <div class="pl-vtabs" role="tablist">
              ${secPeriods.map((sp, idx) => `<button type="button" data-cn-sec="${idx}" aria-pressed="${idx === state.cnNatPeriodIdx}">${esc(sp.period)}</button>`).join('')}
            </div>
          </div>

          <div class="ed-nat-grid">
            <div class="ed-nat-total">
              <span>${esc(curSec.period)}全国全社会用电量</span>
              <strong>${fmtInt(curSec.totalYiKWh)} <em>亿千瓦时</em></strong>
              <small>折合 ${fmt(curSec.totalYiKWh / 10, 2)} TWh · 同比增长 <b class="pl-up">+${fmt(curSec.yoyPct, 1)}%</b> · <a href="${esc(curSec.sourceUrl)}" target="_blank" rel="noopener noreferrer">国家能源局原表 ↗</a></small>
            </div>
            <div class="ed-nat-sectors">
              <div class="ed-sec-track" style="height:14px">
                <i style="width:${pShare.toFixed(2)}%;background:#6bbd5b" title="第一产业 ${curSec.primaryYiKWh} 亿千瓦时"></i>
                <i style="width:${sShare.toFixed(2)}%;background:#1f5e53" title="第二产业 ${curSec.secondaryYiKWh} 亿千瓦时"></i>
                <i style="width:${tShare.toFixed(2)}%;background:#2b7ea1" title="第三产业 ${curSec.tertiaryYiKWh} 亿千瓦时"></i>
                <i style="width:${rShare.toFixed(2)}%;background:#d99b43" title="城乡居民 ${curSec.residentialYiKWh} 亿千瓦时"></i>
              </div>
              <div class="ed-nat-cards">
                <div><span>第一产业（占比 ${fmt(pShare, 1)}%）</span><b>${fmtInt(curSec.primaryYiKWh)} 亿</b> <small class="pl-up">${fmtPct(curSec.primaryYoYPct, true)}</small></div>
                <div><span>第二产业（占比 ${fmt(sShare, 1)}%）</span><b>${fmtInt(curSec.secondaryYiKWh)} 亿</b> <small class="pl-up">${fmtPct(curSec.secondaryYoYPct, true)}</small></div>
                <div><span>第三产业（占比 ${fmt(tShare, 1)}%）</span><b>${fmtInt(curSec.tertiaryYiKWh)} 亿</b> <small class="pl-up">${fmtPct(curSec.tertiaryYoYPct, true)}</small></div>
                <div><span>城乡居民（占比 ${fmt(rShare, 1)}%）</span><b>${fmtInt(curSec.residentialYiKWh)} 亿</b> <small class="${curSec.residentialYoYPct >= 0 ? 'pl-up' : 'pl-down'}">${fmtPct(curSec.residentialYoYPct, true)}</small></div>
              </div>
              <p class="ed-nat-hi">结构亮点：${esc(curSec.highlights)} 2025年全国市场化交易电量 <b>6.64 万亿千瓦时</b>（占全社会用电 <b>64.0%</b>），跨省输送电量 <b>21,237 亿千瓦时</b>（+6.3%）。</p>
            </div>
          </div>
        </section>

        <div class="pl-toolbar" style="margin-top:14px">
          <div class="pl-regions" role="group" aria-label="按区域筛选省区">
            ${CN_REGIONS.map(r => {
              const cnt = r === '全部' ? cn.provinces.length
                : r === '南方五省区' ? cn.provinces.filter(p => p.isSouth5).length
                : cn.provinces.filter(p => p.region === r).length;
              return `<button type="button" data-cn-reg="${esc(r)}" aria-pressed="${state.cnRegion === r}">${esc(r)}<small>${cnt}</small></button>`;
            }).join('')}
          </div>
          <label class="ed-search-box">
            <input type="search" data-cn-q value="${esc(state.cnQuery)}" placeholder="筛选省区（如 广东 / 内蒙古 / 云南）…" aria-label="筛选省区">
          </label>
        </div>

        <section class="pl-sheet">
          <div class="pl-charthead">
            <div>
              <div class="pl-kicker">31 省区空间格局 · 点击任一条形联动下方单省工作台</div>
              <h2>分省全社会用电量与规模以上工业发电量对比</h2>
              <p>统计差额＝全社会用电量−规上发电量。两项统计范围不同，差额不是跨省受送电实绩。</p>
            </div>
            <div class="pl-vtabs" role="tablist">
              <button type="button" data-cn-rank="demand" aria-pressed="${state.cnRankMetric === 'demand'}">2025 用电量排名</button>
              <button type="button" data-cn-rank="balance" aria-pressed="${state.cnRankMetric === 'balance'}">用电减规上发电统计差额</button>
              <button type="button" data-cn-rank="perCapita" aria-pressed="${state.cnRankMetric === 'perCapita'}">人均用电量 (kWh/人)</button>
              <button type="button" data-cn-rank="cagr" aria-pressed="${state.cnRankMetric === 'cagr'}">“十四五”年均增速</button>
            </div>
          </div>
          <div class="ed-rank-scroll" style="margin-top:10px">
            ${buildChinaRankSvg(filteredProvs.length ? filteredProvs : cn.provinces, state.cnRankMetric, prov.code)}
          </div>
        </section>

        <section class="pl-sheet" style="margin-top:14px" id="ed-prov-workbench">
          <div class="pl-charthead">
            <div>
              <div class="pl-kicker">单省深度剖析 · 2025 全国第 ${ps.rank2025} 位 · ${esc(prov.region)}${prov.isSouth5 ? ' · 南方电网经营区' : ''}</div>
              <h2>${esc(prov.name)}：2007—2025 发用电演进与月度季节曲线</h2>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <select data-cn-select aria-label="快速切换省区" style="height:32px;border:1px solid #a6beb0;border-radius:4px;padding:2px 8px;font-weight:600;color:#184339">
                ${cn.provinces.map(p => `<option value="${p.code}"${p.code === prov.code ? ' selected' : ''}>#${p.snapshot.rank2025} ${esc(p.name)}（${fmt(p.snapshot.demand2025, 1)} 亿）</option>`).join('')}
              </select>
              <div class="pl-vtabs" role="tablist">
                <button type="button" data-cn-pchart="annual" aria-pressed="${state.cnProvChart === 'annual'}">年度用电与规上发电</button>
                <button type="button" data-cn-pchart="seasonal" aria-pressed="${state.cnProvChart === 'seasonal'}">1—12月季节叠图</button>
                <button type="button" data-cn-pchart="monthly" aria-pressed="${state.cnProvChart === 'monthly'}">2006—${prov.monthly2024_2026 ? '2026' : '2023'} 月度全序列</button>
                ${prov.monthlySource ? '<a href="#load/monthly">核对五省区月表与预测 →</a>' : ''}
              </div>
            </div>
          </div>

          ${provSubgrids.length && state.cnProvChart !== 'annual' ? `<div class="pl-controls" style="margin:8px 0 4px">
            <span style="font-size:12px;color:#4a635a;font-weight:600">省级分网切换：</span>
            <div class="pl-jumps">
              <button type="button" data-cn-sg="" aria-pressed="${!state.cnSubgrid}">${esc(prov.name)}全境合计</button>
              ${provSubgrids.map(sg => `<button type="button" data-cn-sg="${sg.id}" aria-pressed="${state.cnSubgrid === sg.id}">${esc(sg.name)}（2023: ${fmt(sg.demand2023, 1)} 亿${sg.demand2025 ? ' · 2025: ' + fmt(sg.demand2025, 1) + ' 亿' : ''}）</button>`).join('')}
            </div>
          </div>` : ''}

          <div class="pl-chart" style="margin-top:10px">${provChartHtml}</div>
          ${provChartKey}
          <p class="ed-prov-note"><strong>产业与保供特征：</strong>${esc(ps.note)} <a href="${esc(ps.sourceUrl)}" target="_blank" rel="noopener noreferrer">查看 ${esc(ps.sourceName)} 出处 ↗</a></p>

          <div class="pl-kpis we-kpis-6">
            <div><span>2025 全社会用电量</span><strong>${fmt(ps.demand2025, 2)} <em>亿kWh</em></strong><small>全国第 ${ps.rank2025} 位 · 占全国 ${fmtPct(ps.nationalSharePct, false, 2)}</small></div>
            <div><span>“十四五”年均增速</span><strong>${fmtPct(ps.cagr14thFypPct, true)}</strong><small>2020年 ${fmt(ps.demand2020, 0)} 亿 → 2025年 ${fmt(ps.demand2025, 0)} 亿</small></div>
            <div><span>2025 规上发电量</span><strong>${fmt(ps.gen2025, 2)} <em>亿kWh</em></strong><small>水核风光清洁发电占比 ${fmtPct(ps.cleanShareGenPct)}</small></div>
            <div><span>用电减规上发电统计差额</span><strong>${signedGap(ps.demandMinusGen2025)} <em>亿kWh</em></strong><small>规上发电与用电之比 ${fmtPct(ps.genDemandRatioPct)}${Number.isFinite(ps.cecOfficialExport2025) ? (prov.code === '64' ? '；跨区外送超过 ' : '；另据中电联，净外送 ') + fmtInt(ps.cecOfficialExport2025) + ' 亿千瓦时' : ''}</small></div>
            <div><span>人均全社会用电量</span><strong>${fmtInt(ps.perCapitaKWh)} <em>kWh/人</em></strong><small>常住人口 ${fmt(ps.populationWan, 0)} 万人</small></div>
            <div><span>${ps.ytd2026 ? esc(ps.ytd2026.period) : '2025 数据口径'}</span><strong>${ps.ytd2026 ? fmt(ps.ytd2026.demandYiKWh, 1) + ' <em>亿</em>' : esc(ps.basis2025)}</strong><small>${ps.ytd2026 ? esc(ps.ytd2026.note.slice(0, 28)) + '…' : '<a href="#atlas" class="pl-gridjump">联动查看该省分电源地图 →</a>'}</small></div>
          </div>
        </section>

        <section class="pl-overview">
          <div class="we-table-head">
            <div class="pl-overview-head">
              <h3>全国 31 省（区、市）全社会用电量与规上发电量对照表（2007—2025）</h3>
              <p>单位：亿千瓦时（10 亿千瓦时 = 1 TWh）。${esc(CN_SCOPE)}</p>
            </div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
              <label class="we-sort-label">排序
                <select data-cn-sort>
                  <option value="demand"${state.cnSort === 'demand' ? ' selected' : ''}>2025 全社会用电量</option>
                  <option value="balance"${state.cnSort === 'balance' ? ' selected' : ''}>统计差额（用电−规上发电）</option>
                  <option value="selfSuff"${state.cnSort === 'selfSuff' ? ' selected' : ''}>规上发电与用电之比（%）</option>
                  <option value="perCapita"${state.cnSort === 'perCapita' ? ' selected' : ''}>人均用电量（kWh/人）</option>
                  <option value="cagr"${state.cnSort === 'cagr' ? ' selected' : ''}>“十四五”年均增速</option>
                </select>
              </label>
              <a class="ed-dl-btn" download data-cn-dl-all href="./assets/public-data/china-provincial-demand.csv">下载 31 省对照表 CSV ↓</a>
              <button type="button" class="ed-dl-btn is-ghost" data-cn-dl-one>导出 ${esc(prov.name)} 月度+年度 CSV ↓</button>
            </div>
          </div>
          <div class="pl-overview-scroll">
            <table class="pl-overview-table">
              <thead>
                <tr>
                  <th>排名</th><th>省区市</th><th>区域</th><th>2020 (亿)</th><th>2023 (亿)</th><th>2024 (亿)</th>
                  <th>2025 用电量</th><th>十四五 CAGR</th><th>2025 规上发电</th><th>用电−规上发电</th>
                  <th>规上发电/用电</th><th>人均 (kWh)</th><th>口径与官方出处</th>
                </tr>
              </thead>
              <tbody>
                ${sortedProvs.map(p => {
                  const s = p.snapshot;
                  return `<tr data-pick-prov="${p.code}" class="${p.code === prov.code ? 'is-active' : ''}">
                    <td>#${s.rank2025}</td>
                    <td><button type="button" class="pl-rowlink" data-pick-prov="${p.code}">${esc(p.name)}</button></td>
                    <td>${esc(p.region)}</td>
                    <td>${fmt(s.demand2020, 0)}</td>
                    <td>${fmt(s.demand2023, 0)}</td>
                    <td>${s.demand2024 ? fmt(s.demand2024, 1) : '—'}</td>
                    <td><b>${fmt(s.demand2025, 2)}</b></td>
                    <td class="pl-up">${fmtPct(s.cagr14thFypPct, true)}</td>
                    <td>${fmt(s.gen2025, 2)}</td>
                    <td class="${s.demandMinusGen2025 > 0 ? 'pl-up' : s.demandMinusGen2025 < 0 ? 'pl-down' : ''}">${signedGap(s.demandMinusGen2025)}</td>
                    <td>${fmtPct(s.genDemandRatioPct)}</td>
                    <td>${fmtInt(s.perCapitaKWh)}</td>
                    <td><span class="ed-badge">${esc(s.basis2025)}</span> <a href="${esc(s.sourceUrl)}" target="_blank" rel="noopener noreferrer">出处 ↗</a></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <div class="pl-bottom">
          <section>
            <h3>国内电力需求与发用电统计口径说明</h3>
            ${(payload.methodologyNotes || []).map(n => `<p>${esc(n)}</p>`).join('')}
          </section>
          <section class="pl-origin">
            <h3>权威发布与开源校准仓库</h3>
            <dl>
              ${(payload.sources || []).slice(2).map(src => `<dt>出处</dt><dd><a href="${esc(src.url)}" target="_blank" rel="noopener noreferrer">${esc(src.name)} ↗</a></dd>`).join('')}
            </dl>
            <div class="pl-download">
              <a download data-cn-dl-all href="./assets/public-data/china-provincial-demand.csv">下载 31 省全社会用电 CSV ↓</a>
              <a href="#atlas/${esc(state.cnCode || '44')}">前往 31 省供需与电源地图 →</a>
              <a href="#load/hvac">前往各电网空调降温采暖负荷 →</a>
            </div>
          </section>
        </div>
      </div>`;
    }

    mount.addEventListener('click', e => {
      const modeLink = e.target.closest('[data-switch-mode]');
      if (modeLink) {
        e.preventDefault();
        const nextMode = modeLink.dataset.switchMode;
        state.mode = nextMode;
        history.replaceState(history.state, '', nextMode === 'cn' ? '#demand/cn' : '#demand');
        draw();
        return;
      }

      const gReg = e.target.closest('[data-g-reg]');
      if (gReg) { state.gRegion = gReg.dataset.gReg; draw(); return; }

      const gPick = e.target.closest('[data-g-pick]');
      if (gPick) {
        state.gId = gPick.dataset.gPick;
        history.replaceState(history.state, '', '#demand/' + state.gId);
        draw();
        return;
      }

      const gRow = e.target.closest('tr[data-pick]');
      if (gRow && !e.target.closest('a')) {
        state.gId = gRow.dataset.pick;
        history.replaceState(history.state, '', '#demand/' + state.gId);
        draw();
        return;
      }

      const gChart = e.target.closest('[data-g-chart]');
      if (gChart) { state.gChart = gChart.dataset.gChart; draw(); return; }

      if (e.target.closest('[data-g-dl-one]')) {
        const eco = payload.global.economies.find(x => x.id === state.gId) || payload.global.economies[0];
        const rows = [['期间类型', '期间', '用电需求_TWh', '同比_%', '总发电量_TWh', '人均用电_kWh']];
        payload.global.years.forEach((yr, i) => {
          rows.push(['年度', yr, eco.annual.demand[i], eco.annual.yoyPct[i], eco.annual.gen[i], eco.annual.perCapitaKWh[i]]);
        });
        (eco.monthly.periods || []).forEach((ym, i) => {
          rows.push(['月度', ym, eco.monthly.demand[i], eco.monthly.yoyPct[i], eco.monthly.gen[i], '']);
        });
        triggerCsvDownload(`${eco.id}_${eco.name}_用电需求序列.csv`, rows);
        return;
      }

      const cnSec = e.target.closest('[data-cn-sec]');
      if (cnSec) { state.cnNatPeriodIdx = Number(cnSec.dataset.cnSec); draw(); return; }

      const cnReg = e.target.closest('[data-cn-reg]');
      if (cnReg) { state.cnRegion = cnReg.dataset.cnReg; draw(); return; }

      const cnRank = e.target.closest('[data-cn-rank]');
      if (cnRank) { state.cnRankMetric = cnRank.dataset.cnRank; draw(); return; }

      const cnPChart = e.target.closest('[data-cn-pchart]');
      if (cnPChart) { state.cnProvChart = cnPChart.dataset.cnPchart; draw(); return; }

      const cnSg = e.target.closest('[data-cn-sg]');
      if (cnSg) { state.cnSubgrid = cnSg.dataset.cnSg; draw(); return; }

      const pickProv = e.target.closest('[data-pick-prov]');
      if (pickProv && !e.target.closest('a')) {
        state.cnCode = pickProv.dataset.pickProv;
        state.cnSubgrid = '';
        history.replaceState(history.state, '', '#demand/cn-' + state.cnCode);
        draw();
        return;
      }

      if (e.target.closest('[data-cn-dl-all]')) {
        e.preventDefault();
        triggerCsvDownload('china-provincial-demand.csv', provincialCsvRows(payload.china));
        return;
      }

      if (e.target.closest('[data-cn-dl-one]')) {
        const prov = payload.china.provinces.find(p => p.code === state.cnCode) || payload.china.provinces[0];
        const rows = [['频率', '期间', '省区', '全社会用电量_亿千瓦时', '规上发电量_亿千瓦时']];
        const genMap = new Map((prov.genYears || []).map((y, i) => [y, prov.annualGen[i]]));
        payload.china.annualYears.forEach((yr, i) => {
          rows.push(['年度', yr, prov.name, prov.annualDemand[i], genMap.get(yr) ?? '']);
        });
        (payload.china.monthlyPeriods2006_2023 || []).forEach((ym, i) => {
          rows.push(['月度', ym, prov.name, prov.monthly2006_2023[i], '']);
        });
        if (Array.isArray(prov.monthly2024_2026)) {
          (payload.china.monthlyPeriods2024_2026 || []).forEach((ym, i) => {
            if (ym.endsWith('-02') && prov.janFebTotals?.[ym.slice(0,4)]) rows.push(['1—2月合计', ym.slice(0,4)+'年1—2月', prov.name, prov.janFebTotals[ym.slice(0,4)], '']);
            if (prov.monthly2024_2026[i] !== null) rows.push(['月度', ym, prov.name, prov.monthly2024_2026[i], '']);
          });
        }
        triggerCsvDownload(`CN_${prov.code}_${prov.name}_全社会用电量序列.csv`, rows);
      }
    });

    mount.addEventListener('change', e => {
      if (e.target.matches('[data-g-preset]')) { state.gPeerPreset = e.target.value; draw(); }
      else if (e.target.matches('[data-g-pmetric]')) { state.gPeerMetric = e.target.value; draw(); }
      else if (e.target.matches('[data-g-sort]')) { state.gSort = e.target.value; draw(); }
      else if (e.target.matches('[data-cn-select]')) {
        state.cnCode = e.target.value;
        state.cnSubgrid = '';
        history.replaceState(history.state, '', '#demand/cn-' + state.cnCode);
        draw();
      } else if (e.target.matches('[data-cn-sort]')) { state.cnSort = e.target.value; draw(); }
    });

    mount.addEventListener('input', e => {
      if (e.target.matches('[data-g-q]')) {
        state.gQuery = e.target.value;
        draw();
        const inp = mount.querySelector('[data-g-q]');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      } else if (e.target.matches('[data-cn-q]')) {
        state.cnQuery = e.target.value;
        draw();
        const inp = mount.querySelector('[data-cn-q]');
        if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
      }
    });

    draw();
  }

  window.ElectricityDemand = {render};
})();
