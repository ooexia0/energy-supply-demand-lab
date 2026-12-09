(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';

  const cache = new Map();
  function getJSON(url) {
    if (!cache.has(url)) {
      cache.set(url, fetch(url).then(r => {
        if (!r.ok) throw new Error(url + ' HTTP ' + r.status);
        return r.json();
      }).catch(e => { cache.delete(url); throw e; }));
    }
    return cache.get(url);
  }

  // Export any inline SVG with crisp white background & academic provenance watermark as SVG or 2x Retina PNG
  function exportSvgArtifact(svgEl, titleText, baseName, format) {
    if (!svgEl) return;
    const vb = (svgEl.getAttribute('viewBox') || '0 0 720 420').split(/\s+/).map(Number);
    const W = vb[2] || 720, H = (vb[3] || 420) + 56;
    const clone = svgEl.cloneNode(true);
    const inner = clone.innerHTML;
    const exportSvgStr =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" font-family="system-ui,-apple-system,\'Segoe UI\',\'PingFang SC\',\'Microsoft YaHei\',sans-serif">' +
        '<rect width="' + W + '" height="' + H + '" fill="#ffffff"/>' +
        '<text x="20" y="26" font-size="15" font-weight="700" fill="#102e28">' + esc(titleText) + '</text>' +
        '<g transform="translate(0,36)">' + inner + '</g>' +
        '<text x="20" y="' + (H - 10) + '" font-size="10.5" fill="#647d76">数据出处：能源电力供需研究平台（公开统计实绩与权威机构报告整编） · 导出日期 ' + new Date().toISOString().slice(0, 10) + '</text>' +
      '</svg>';

    if (format === 'svg') {
      const blob = new Blob([exportSvgStr], {type: 'image/svg+xml;charset=utf-8'});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = baseName + '.svg';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return;
    }

    const svgBlob = new Blob([exportSvgStr], {type: 'image/svg+xml;charset=utf-8'});
    const domUrl = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = W * scale;
      canvas.height = H * scale;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, W, H);
      URL.revokeObjectURL(domUrl);
      canvas.toBlob(pngBlob => {
        if (!pngBlob) return;
        const pUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement('a');
        a.href = pUrl; a.download = baseName + '-2x.png';
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(pUrl), 1000);
      }, 'image/png');
    };
    img.src = domUrl;
  }

  /* =========================================================================
   * CHART 1: 一次能源供给—发电转换—终端消费能量流向桑基图 (Sankey Diagram)
   * ========================================================================= */
  function buildEnergySankeySvg(weEcon) {
    const s = weEcon.snapshot;
    const total = Math.max(1, s.totalEnergyTWh || 1);
    const coal = Math.max(0, s.coalConsTWh || 0);
    const oil = Math.max(0, s.oilConsTWh || 0);
    const gas = Math.max(0, s.gasConsTWh || 0);
    const lowCarbon = Math.max(0, total - coal - oil - gas);

    // Estimate primary energy routed into power generation vs direct non-electric final sectors
    // grounded in actual generation by fuel (TWh_elec / thermal efficiency ~0.39 for coal, ~0.46 for gas, 2.6x primary equiv for clean)
    const genTWh = s.genTWh || 0;
    const coalElecOut = genTWh * ((s.coalElecSharePct || 0) / 100);
    const gasElecOut = genTWh * ((s.gasElecSharePct || 0) / 100);
    const cleanElecOut = genTWh * ((s.cleanElecSharePct || 0) / 100);

    const coalToPwr = Math.min(coal * 0.92, coalElecOut / 0.39);
    const coalDirect = Math.max(0, coal - coalToPwr);
    const gasToPwr = Math.min(gas * 0.88, gasElecOut / 0.47);
    const gasDirect = Math.max(0, gas - gasToPwr);
    const oilToPwr = Math.min(oil * 0.08, Math.max(0, genTWh - coalElecOut - gasElecOut - cleanElecOut) / 0.38);
    const oilDirect = Math.max(0, oil - oilToPwr);
    const cleanToPwr = Math.min(lowCarbon * 0.96, Math.max(cleanElecOut, lowCarbon * 0.88));
    const cleanDirect = Math.max(0, lowCarbon - cleanToPwr);

    const pwrInputTotal = coalToPwr + gasToPwr + oilToPwr + cleanToPwr;
    const directInputTotal = coalDirect + gasDirect + oilDirect + cleanDirect;
    const pwrDelivered = Math.min(pwrInputTotal * 0.85, genTWh);
    const pwrThermalLoss = Math.max(0, pwrInputTotal - pwrDelivered);

    const W = 700, H = 370;
    const xL = 24, xM = 335, xR = 640, nodeW = 18;
    const usableH = 265, topPad = 36, gap = 12;
    const scale = usableH / total;

    const leftNodes = [
      {id: 'coal', label: '煤炭 ' + fmt(coal, 0) + ' TWh', sub: s.coalSelfSuffPct ? '自给率 ' + fmt(s.coalSelfSuffPct, 0) + '%' : '', val: coal, color: '#5c6b73'},
      {id: 'oil', label: '石油 ' + fmt(oil, 0) + ' TWh', sub: s.oilSelfSuffPct ? '自给率 ' + fmt(s.oilSelfSuffPct, 0) + '%' : '', val: oil, color: '#b5653b'},
      {id: 'gas', label: '天然气 ' + fmt(gas, 0) + ' TWh', sub: s.gasSelfSuffPct ? '自给率 ' + fmt(s.gasSelfSuffPct, 0) + '%' : '', val: gas, color: '#3b7ea1'},
      {id: 'clean', label: '风光水核生 ' + fmt(lowCarbon, 0) + ' TWh', sub: '低碳占比 ' + fmt(s.lowCarbonEnergySharePct, 1) + '%', val: lowCarbon, color: '#1b8a6b'}
    ];
    const midNodes = [
      {id: 'pwr', label: '发电转换投入 ' + fmt(pwrInputTotal, 0) + ' TWh', val: pwrInputTotal, color: '#0d5c52'},
      {id: 'dir', label: '非电终端直燃/原料 ' + fmt(directInputTotal, 0) + ' TWh', val: directInputTotal, color: '#8a6d3b'}
    ];
    const rightNodes = [
      {id: 'elecOut', label: '终端电能供给 ' + fmt(pwrDelivered, 0) + ' TWh', sub: '终端电气化率 ' + fmt(s.tfecAltPct || s.tfecElecPct, 1) + '%', val: pwrDelivered, color: '#0b7d70'},
      {id: 'lossOut', label: '发电温差热损及厂用 ' + fmt(pwrThermalLoss, 0) + ' TWh', sub: '火电/核电热力学转换差额', val: pwrThermalLoss, color: '#9aa8a4'},
      {id: 'dirOut', label: '工业/交通/建筑非电用能 ' + fmt(directInputTotal, 0) + ' TWh', sub: '燃油、直燃煤气及化工原料', val: directInputTotal, color: '#c28538'}
    ];

    function layoutCol(nodes, x) {
      let y = topPad;
      const map = {};
      for (const n of nodes) {
        const h = Math.max(6, n.val * scale);
        map[n.id] = {...n, x, y, h, inOff: 0, outOff: 0};
        y += h + gap;
      }
      return map;
    }
    const L = layoutCol(leftNodes, xL);
    const M = layoutCol(midNodes, xM);
    const R = layoutCol(rightNodes, xR);

    const flowsLM = [
      ['coal', 'pwr', coalToPwr, '#5c6b73'],
      ['coal', 'dir', coalDirect, '#7d8c94'],
      ['oil', 'pwr', oilToPwr, '#b5653b'],
      ['oil', 'dir', oilDirect, '#c77a52'],
      ['gas', 'pwr', gasToPwr, '#3b7ea1'],
      ['gas', 'dir', gasDirect, '#5c9bb8'],
      ['clean', 'pwr', cleanToPwr, '#1b8a6b'],
      ['clean', 'dir', cleanDirect, '#4ba88d']
    ];
    const flowsMR = [
      ['pwr', 'elecOut', pwrDelivered, '#0b7d70'],
      ['pwr', 'lossOut', pwrThermalLoss, '#a4b3af'],
      ['dir', 'dirOut', directInputTotal, '#c28538']
    ];

    function ribbon(srcMap, dstMap, sId, dId, val, color) {
      if (val <= 1) return '';
      const sn = srcMap[sId], dn = dstMap[dId];
      const h = Math.max(1.5, val * scale);
      const y1 = sn.y + sn.outOff, y2 = dn.y + dn.inOff;
      sn.outOff += h; dn.inOff += h;
      const x1 = sn.x + nodeW, x2 = dn.x;
      const cx = (x1 + x2) / 2;
      return '<path d="M' + x1 + ' ' + y1.toFixed(1) + ' C' + cx + ' ' + y1.toFixed(1) + ' ' + cx + ' ' + y2.toFixed(1) + ' ' + x2 + ' ' + y2.toFixed(1) +
        ' L' + x2 + ' ' + (y2 + h).toFixed(1) + ' C' + cx + ' ' + (y2 + h).toFixed(1) + ' ' + cx + ' ' + (y1 + h).toFixed(1) + ' ' + x1 + ' ' + (y1 + h).toFixed(1) + ' Z" fill="' + color + '" fill-opacity="0.34">' +
        '<title>' + esc(sn.label.split(' ')[0] + ' → ' + dn.label.split(' ')[0] + '：' + fmt(val, 1) + ' TWh（占一次能源 ' + fmt(val / total * 100, 1) + '%）') + '</title></path>';
    }

    let svg = '<text x="' + xL + '" y="20" font-size="11" font-weight="700" fill="#35524b">一次能源消费构成（2025）</text>' +
      '<text x="' + (xM - 20) + '" y="20" font-size="11" font-weight="700" fill="#35524b">发电转换 vs 非电直用</text>' +
      '<text x="' + (xR - 115) + '" y="20" font-size="11" font-weight="700" fill="#35524b">终端有效用能与转换损耗</text>';

    for (const [sId, dId, val, col] of flowsLM) svg += ribbon(L, M, sId, dId, val, col);
    for (const [sId, dId, val, col] of flowsMR) svg += ribbon(M, R, sId, dId, val, col);

    for (const [colMap, align] of [[L, 'left'], [M, 'mid'], [R, 'right']]) {
      for (const n of Object.values(colMap)) {
        svg += '<rect x="' + n.x + '" y="' + n.y.toFixed(1) + '" width="' + nodeW + '" height="' + n.h.toFixed(1) + '" rx="2.5" fill="' + n.color + '"/>';
        const tx = align === 'right' ? (n.x - 7) : (n.x + nodeW + 7);
        const anc = align === 'right' ? 'end' : 'start';
        const ty = n.y + Math.min(n.h / 2 + 3, 15);
        svg += '<text x="' + tx + '" y="' + ty.toFixed(1) + '" text-anchor="' + anc + '" font-size="11" font-weight="600" fill="#132e28">' + esc(n.label) + '</text>';
        if (n.sub) {
          svg += '<text x="' + tx + '" y="' + (ty + 13).toFixed(1) + '" text-anchor="' + anc + '" font-size="9.6" fill="#58706a">' + esc(n.sub) + '</text>';
        }
      }
    }

    return '<svg class="s2-svg" data-export-svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="一次能源供给至发电转换与终端用能桑基流向图">' + svg + '</svg>';
  }

  /* =========================================================================
   * CHART 2: 全球 35 个经济体 2000—2025 多年发展轨迹动态气泡图 (Dynamic Bubble Trajectory)
   * ========================================================================= */
  function buildTrajectoryBubbleSvg(weData, edData, yearIdx, xAxisMode, highlightTargetId) {
    // electrificationYears: 2000..2025 (26 years); edData.global.years: 2000..2025 (26 years)
    const yr = edData.global.years[yearIdx] || 2025;
    const weMap = new Map(weData.economies.map(x => [x.id, x]));
    const W = 700, H = 375, L = 58, R = 24, T = 20, B = 42;

    const TRAIL_IDS = ['CHN', 'USA', 'EU', 'JPN', 'IND', 'VNM', 'DEU'];
    const points = [];

    for (const ec of edData.global.economies) {
      if (ec.id === 'WRL' || ec.id === 'G20') continue;
      const w = weMap.get(ec.id);
      if (!w) continue;
      const pcArr = ec.annual.perCapitaKWh || [];
      const demArr = ec.annual.demand || [];
      const giArr = ec.annual.gdpIntensity || [];
      const tfecArr = w.electrification?.tfecPct || [];

      const getCoord = idx => {
        const yVal = pcArr[idx];
        const dem = demArr[idx];
        if (!yVal || yVal <= 0) return null;
        if (xAxisMode === 'tfec') {
          const tf = (ec.id === 'CHN' && idx === 25 && w.snapshot.tfecAltPct) ? w.snapshot.tfecAltPct : tfecArr[idx];
          return (tf && tf > 0) ? {x: tf, y: yVal, rVal: dem || 50} : null;
        }
        // Real PPP GDP per capita (kUSD) = perCapitaKWh / gdpIntensity
        let gi = giArr[idx];
        if (!gi) {
          for (let k = Math.min(idx, giArr.length - 1); k >= 0; k--) {
            if (giArr[k]) { gi = giArr[k]; break; }
          }
        }
        if (!gi || gi <= 0) return null;
        return {x: (yVal / gi), y: yVal, rVal: dem || 50};
      };

      const cur = getCoord(yearIdx);
      if (!cur) continue;
      const trail = [];
      if (TRAIL_IDS.includes(ec.id) || ec.id === highlightTargetId) {
        for (let k = 0; k <= yearIdx; k += 2) {
          const tc = getCoord(k);
          if (tc) trail.push(tc);
        }
        if (trail.at(-1) !== cur) trail.push(cur);
      }
      points.push({id: ec.id, name: ec.name.replace(/（.*?）/, ''), region: ec.region, ...cur, trail});
    }

    const xMin = xAxisMode === 'tfec' ? 6 : 2;
    const xMax = xAxisMode === 'tfec' ? 52 : 95;
    const yMax = 26000;
    const X = v => xAxisMode === 'tfec'
      ? L + (W - L - R) * (Math.min(xMax, Math.max(xMin, v)) - xMin) / (xMax - xMin)
      : L + (W - L - R) * (Math.log10(Math.max(2, Math.min(xMax, v))) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin));
    const Y = v => T + (H - T - B) * (1 - Math.sqrt(Math.min(yMax, Math.max(0, v))) / Math.sqrt(yMax));

    let svg = '';
    const yTicks = [500, 2000, 5000, 10000, 16000, 24000];
    yTicks.forEach(yt => {
      svg += '<line x1="' + L + '" y1="' + Y(yt).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(yt).toFixed(1) + '" stroke="#e8efed"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(yt) + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="#526b65">' + fmt(yt, 0) + '</text>';
    });
    const xTicks = xAxisMode === 'tfec' ? [10, 15, 20, 25, 30, 35, 45] : [3, 6, 12, 25, 50, 85];
    xTicks.forEach(xt => {
      svg += '<line x1="' + X(xt).toFixed(1) + '" y1="' + T + '" x2="' + X(xt).toFixed(1) + '" y2="' + (H - B) + '" stroke="#edf2f0" stroke-dasharray="2 3"/>' +
        '<text x="' + X(xt).toFixed(1) + '" y="' + (H - B + 15) + '" text-anchor="middle" font-size="10" fill="#526b65">' + (xAxisMode === 'tfec' ? xt + '%' : '$' + xt + 'k') + '</text>';
    });

    svg += '<text x="' + ((L + W - R) / 2) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#324f48">' +
      (xAxisMode === 'tfec' ? '终端能源消费电气化率（%）' : '人均实际 GDP（千美元 PPP，对数坐标）') + '</text>';
    svg += '<text x="14" y="15" font-size="10.5" font-weight="600" fill="#324f48">人均用电量 (kWh/人)</text>';
    svg += '<text x="' + (W - R - 8) + '" y="' + (T + 38) + '" text-anchor="end" font-size="36" font-weight="800" fill="#0d5c52" opacity="0.16">' + yr + '</text>';

    const COLOR_BY_ID = {CHN: '#d9480f', USA: '#1c7ed6', EU: '#0ca678', JPN: '#7048e8', IND: '#e67700', VNM: '#2b8a3e', DEU: '#087f5b'};

    // Draw 2000->yr historical trajectory trails first
    for (const p of points) {
      if (p.trail.length > 1) {
        const col = COLOR_BY_ID[p.id] || '#5f7d75';
        const d = p.trail.map((pt, i) => (i ? 'L' : 'M') + X(pt.x).toFixed(1) + ' ' + Y(pt.y).toFixed(1)).join(' ');
        svg += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (p.id === highlightTargetId ? '2.6' : '1.7') + '" stroke-opacity="0.72" stroke-dasharray="' + (p.id === highlightTargetId ? '' : '3 2') + '"/>';
        const p0 = p.trail[0];
        svg += '<circle cx="' + X(p0.x).toFixed(1) + '" cy="' + Y(p0.y).toFixed(1) + '" r="2.3" fill="' + col + '" opacity="0.65"/>';
      }
    }

    // Draw bubbles sorted largest-first so smaller bubbles stay hoverable
    [...points].sort((a, b) => b.rVal - a.rVal).forEach(p => {
      const r = Math.max(4, Math.min(27, Math.sqrt(p.rVal) * 0.25));
      const isFocus = p.id === highlightTargetId || p.id in COLOR_BY_ID;
      const col = COLOR_BY_ID[p.id] || '#78968e';
      svg += '<circle cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + col + '" fill-opacity="' + (isFocus ? '0.78' : '0.35') + '" stroke="' + (p.id === highlightTargetId ? '#092e28' : '#ffffff') + '" stroke-width="' + (p.id === highlightTargetId ? '2.2' : '1.1') + '">' +
        '<title>' + esc(p.name + ' (' + yr + ')：人均用电 ' + fmt(p.y, 0) + ' kWh/人 | ' + (xAxisMode === 'tfec' ? '电气化率 ' + fmt(p.x, 1) + '%' : '人均GDP ~' + fmt(p.x, 1) + ' 千美元') + ' | 总用电量 ' + fmt(p.rVal, 1) + ' TWh') + '</title></circle>';
      if (isFocus || p.rVal > 520) {
        svg += '<text x="' + X(p.x).toFixed(1) + '" y="' + (Y(p.y) - r - 3).toFixed(1) + '" text-anchor="middle" font-size="' + (p.id === highlightTargetId ? '11' : '9.8') + '" font-weight="700" fill="#122e28" paint-order="stroke" stroke="#ffffff" stroke-width="2.5">' + esc(p.name) + '</text>';
      }
    });

    return '<svg class="s2-svg" data-export-svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="全球35个经济体多年发展轨迹动态气泡图">' + svg + '</svg>';
  }

  /* =========================================================================
   * CHART 3: 2011—2025 分电源年度装机新增与传统机组净退役正负双向图
   * ========================================================================= */
  function buildCapacityDivergingSvg(weEcon, years) {
    const ea = weEcon.elecAnnual;
    const FUELS = [
      {key: 'capSolar', label: '太阳能光伏', color: '#e69f00'},
      {key: 'capWind', label: '风电', color: '#1b9e77'},
      {key: 'capHydro', label: '水电', color: '#3b7ea1'},
      {key: 'capNuclear', label: '核电', color: '#7570b3'},
      {key: 'capGas', label: '天然气发电', color: '#d95f02'},
      {key: 'capCoal', label: '燃煤发电', color: '#525c65'}
    ];

    const bars = [];
    for (let i = 1; i < years.length; i++) {
      const pos = [], neg = [];
      let posSum = 0, negSum = 0;
      for (const f of FUELS) {
        const arr = ea[f.key] || [];
        const prev = arr[i - 1], cur = arr[i];
        if (prev == null || cur == null) continue;
        const delta = Number((cur - prev).toFixed(2));
        if (delta >= 0) {
          pos.push({label: f.label, color: f.color, y0: posSum, y1: posSum + delta, delta});
          posSum += delta;
        } else {
          neg.push({label: f.label, color: f.color, y0: negSum + delta, y1: negSum, delta});
          negSum += delta;
        }
      }
      bars.push({year: years[i], pos, neg, posSum, negSum});
    }

    const W = 700, H = 360, L = 54, R = 18, T = 24, B = 36;
    const maxPos = Math.max(10, ...bars.map(b => b.posSum)) * 1.08;
    const minNeg = Math.min(-5, ...bars.map(b => b.negSum)) * 1.15;
    const Y = v => T + (H - T - B) * (maxPos - v) / Math.max(1, maxPos - minNeg);
    const y0 = Y(0);
    const slot = (W - L - R) / bars.length;
    const bw = Math.min(28, slot * 0.66);

    let svg = '';
    for (let k = 0; k <= 5; k++) {
      const v = minNeg + (maxPos - minNeg) * k / 5;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#eaf0ee"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="#526b65">' + (v > 0 ? '+' : '') + fmt(v, 0) + '</text>';
    }
    svg += '<line x1="' + L + '" y1="' + y0.toFixed(1) + '" x2="' + (W - R) + '" y2="' + y0.toFixed(1) + '" stroke="#4f6b63" stroke-width="1.3"/>';
    svg += '<text x="12" y="15" font-size="10.5" font-weight="600" fill="#324f48">年度装机净增 / 净退役 (GW)</text>';

    bars.forEach((b, idx) => {
      const cx = L + slot * (idx + 0.5);
      for (const seg of [...b.pos, ...b.neg]) {
        const yt = Y(seg.y1), yb = Y(seg.y0);
        svg += '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + yt.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, yb - yt).toFixed(1) + '" fill="' + seg.color + '">' +
          '<title>' + esc(b.year + '年 ' + seg.label + '：' + (seg.delta >= 0 ? '净新增 +' : '净退役 ') + fmt(seg.delta, 2) + ' GW') + '</title></rect>';
      }
      if (idx % 2 === 0 || idx === bars.length - 1) {
        svg += '<text x="' + cx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10" fill="#526b65">' + b.year + '</text>';
      }
    });

    const leg = '<div class="s2-legend">' + FUELS.map(f => '<span><i style="background:' + f.color + '"></i>' + f.label + '</span>').join('') + '</div>';
    return leg + '<svg class="s2-svg" data-export-svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2011至2025年分电源装机年度新增与净退役双向对比图">' + svg + '</svg>';
  }

  /* =========================================================================
   * CHART 4: 主要国家 2025 实绩 → 2030 中长期规划核心目标六维雷达对标图
   * ========================================================================= */
  function buildPlanningRadarSvg(planBench, targetId, overlayChina) {
    const dims = planBench.dimensions;
    const obj = planBench.objects[targetId];
    const chn = planBench.objects.CHN;
    const W = 700, H = 355, cx = 250, cy = 182, R = 126;

    const ptAt = (idx, valPct) => {
      const ang = -Math.PI / 2 + (2 * Math.PI * idx) / dims.length;
      const r = R * Math.max(0, Math.min(100, valPct)) / 100;
      return [cx + r * Math.cos(ang), cy + r * Math.sin(ang)];
    };

    let svg = '';
    [25, 50, 75, 100].forEach(lvl => {
      const ring = dims.map((_, i) => ptAt(i, lvl).map(v => v.toFixed(1)).join(',')).join(' ');
      svg += '<polygon points="' + ring + '" fill="none" stroke="#e2ece9" stroke-dasharray="' + (lvl === 100 ? '' : '2 3') + '"/>';
    });

    dims.forEach((dLbl, i) => {
      const [xEnd, yEnd] = ptAt(i, 100);
      const [xTxt, yTxt] = ptAt(i, 118);
      svg += '<line x1="' + cx + '" y1="' + cy + '" x2="' + xEnd.toFixed(1) + '" y2="' + yEnd.toFixed(1) + '" stroke="#d5e3df"/>';
      const anc = Math.abs(xTxt - cx) < 15 ? 'middle' : (xTxt > cx ? 'start' : 'end');
      svg += '<text x="' + xTxt.toFixed(1) + '" y="' + (yTxt + 4).toFixed(1) + '" text-anchor="' + anc + '" font-size="10.2" font-weight="600" fill="#25443d">' + esc(dLbl) + '</text>';
    });

    const poly = (arr, fill, stroke, dash) => {
      const pts = arr.map((v, i) => ptAt(i, v).map(n => n.toFixed(1)).join(',')).join(' ');
      return '<polygon points="' + pts + '" fill="' + fill + '" stroke="' + stroke + '" stroke-width="2.2"' + (dash ? ' stroke-dasharray="5 3"' : '') + '/>';
    };

    if (overlayChina && targetId !== 'CHN') {
      svg += poly(chn.target2030, 'rgba(217,72,15,0.06)', '#d9480f', true);
    }
    svg += poly(obj.actual2025, 'rgba(13,92,82,0.18)', '#0d5c52', false);
    svg += poly(obj.target2030, 'rgba(28,126,214,0.10)', '#1c7ed6', true);

    // Right-side milestone & quantitative target list inside SVG so exported PNG carries full context!
    const rx = 455;
    svg += '<text x="' + rx + '" y="44" font-size="11.5" font-weight="700" fill="#102e28">2025实绩 → 2030规划目标对标</text>';
    dims.forEach((dLbl, i) => {
      const y = 72 + i * 32;
      svg += '<text x="' + rx + '" y="' + y + '" font-size="10" fill="#4f6962">' + esc(dLbl) + '</text>' +
        '<text x="' + rx + '" y="' + (y + 14) + '" font-size="11" font-weight="700" fill="#0d5c52">' + fmt(obj.actual2025[i], 1) + ' → <tspan fill="#1c7ed6">' + fmt(obj.target2030[i], 1) + '</tspan></text>';
    });
    svg += '<rect x="' + rx + '" y="272" width="232" height="66" rx="5" fill="#f5f9f7" stroke="#d5e4df"/>';
    (obj.milestones || []).slice(0, 3).forEach((ms, idx) => {
      svg += '<text x="' + (rx + 8) + '" y="' + (289 + idx * 18) + '" font-size="9.3" fill="#1d3b34">• ' + esc(ms.slice(0, 25)) + (ms.length > 25 ? '…' : '') + '</text>';
    });

    const leg = '<div class="s2-legend"><span><i style="background:#0d5c52"></i>' + esc(obj.name.split('（')[0]) + ' 2025实绩基线</span><span><i style="background:#1c7ed6"></i>2030法定/权威规划目标</span>' +
      (overlayChina && targetId !== 'CHN' ? '<span><i style="background:#d9480f"></i>中国 2030 规划参照轮廓</span>' : '') + '</div>';
    return leg + '<svg class="s2-svg" data-export-svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025实绩与2030规划目标六维雷达对标图">' + svg + '</svg>';
  }

  /* =========================================================================
   * MATCH RAW INSTITUTIONAL QUOTES FROM #views (STRICT BOUNDARY SEPARATION)
   * ========================================================================= */
  function matchRawViews(targetId, domainId) {
    const allViews = window.LabIntelData?.views?.views || [];
    const targetRegex = {
      WRL: /全球|国际|IEA|世界|Ember|欧佩克/,
      CHN: /全国|中国|十四五|十五五|南方|广东|煤电|全社会用电|新型电力系统|绿电/,
      USA: /美国|北美|PJM|ERCOT|算力|EIA|美联储|页岩/,
      EU: /欧洲|欧盟|德国|法国|TTF|碳关税|海风/
    }[targetId] || /电力/;
    const domainRegex = {
      energy: /一次能源|煤炭|天然气|LNG|原油|电气化|氢能|自给/,
      demand: /用电量|负荷|需求|算力|数据中心|空调|充电|增速|弹性/,
      generation: /装机|光伏|风电|煤电|水电|核电|储能|消纳|发电量/,
      planning: /规划|十五五|市场|容量电价|分时电价|现货|虚拟电厂|改革|安全/
    }[domainId] || /电力/;

    const scored = [];
    for (const v of allViews) {
      const blob = [v.theme, v.judgement, v.quote, v.speaker, v.source?.title].join(' ');
      let sc = 0;
      if (targetRegex.test(blob)) sc += 2;
      if (domainRegex.test(blob)) sc += 2;
      if (sc >= 3 && v.quote) scored.push({v, sc});
    }
    return scored.sort((a, b) => b.sc - a.sc || String(b.v.source?.date || '').localeCompare(String(a.v.source?.date || ''))).slice(0, 4).map(x => x.v);
  }

  /* =========================================================================
   * MAIN RENDERER (#trends)
   * ========================================================================= */
  async function render(mount, focus) {
    mount.innerHTML = '<div class="dt-wrap"><p class="rt-empty">正在加载全球与主要国家现状趋势综论库及底层统计序列…</p></div>';
    let trendsData, weData, edData;
    try {
      [trendsData, weData, edData] = await Promise.all([
        getJSON('./data/trends/domain-trends.json'),
        getJSON('./assets/public-data/world-energy.json'),
        getJSON('./assets/public-data/electricity-demand.json'),
        window.LabEnsureChunk ? window.LabEnsureChunk('views').catch(() => null) : Promise.resolve(null)
      ]);
    } catch (err) {
      mount.innerHTML = '<p class="rt-empty">加载现状趋势综论数据失败：' + esc(err.message) + '</p>';
      return;
    }

    let state = {
      targetId: 'CHN',
      domainId: 'demand',
      compareAll4: false,
      bubbleYearIdx: (edData.global.years?.length || 26) - 1,
      bubbleXMode: 'tfec', // 'tfec' | 'gdp'
      radarOverlayChn: true,
      playingTimer: null
    };

    if (typeof focus === 'string' && focus.includes('-')) {
      const [fTgt, fDom] = focus.split('-');
      if (trendsData.targets.some(t => t.id === fTgt.toUpperCase())) state.targetId = fTgt.toUpperCase();
      if (trendsData.domains.some(d => d.id === fDom.toLowerCase())) state.domainId = fDom.toLowerCase();
    } else if (typeof focus === 'string' && trendsData.domains.some(d => d.id === focus)) {
      state.domainId = focus;
    }

    function stopTimer() {
      if (state.playingTimer) {
        clearInterval(state.playingTimer);
        state.playingTimer = null;
      }
    }

    function redraw() {
      const card = trendsData.cards.find(c => c.targetId === state.targetId && c.domainId === state.domainId) || trendsData.cards[0];
      const weEcon = weData.economies.find(x => x.id === state.targetId) || weData.economies[0];
      const rawQuotes = matchRawViews(state.targetId, state.domainId);

      let chartTitle = '';
      let chartControlsHtml = '';
      let chartBodyHtml = '';

      if (state.domainId === 'energy') {
        chartTitle = card.targetName + ' · 2025 一次能源供给—发电转换—终端消费桑基流向图（单位：TWh）';
        chartBodyHtml = buildEnergySankeySvg(weEcon);
      } else if (state.domainId === 'demand') {
        const curYr = edData.global.years[state.bubbleYearIdx] || 2025;
        chartTitle = '全球 35 个主要经济体 2000—' + curYr + ' 电力需求与电气化发展轨迹气泡图';
        chartControlsHtml =
          '<div class="dt-chart-controls">' +
            '<button type="button" class="s2-btn" data-play-bubble>' + (state.playingTimer ? '⏸ 暂停轨迹' : '▶ 播放 2000–2025 轨迹') + '</button>' +
            '<label>年份 <strong>' + curYr + '</strong> <input type="range" data-yr-slider min="0" max="' + (edData.global.years.length - 1) + '" value="' + state.bubbleYearIdx + '" style="width:140px"></label>' +
            '<label>横轴口径 <select data-bx>' +
              '<option value="tfec"' + (state.bubbleXMode === 'tfec' ? ' selected' : '') + '>终端用能电气化率（%）</option>' +
              '<option value="gdp"' + (state.bubbleXMode === 'gdp' ? ' selected' : '') + '>人均实际 GDP（千美元 PPP）</option>' +
            '</select></label>' +
          '</div>';
        chartBodyHtml = buildTrajectoryBubbleSvg(weData, edData, state.bubbleYearIdx, state.bubbleXMode, state.targetId);
      } else if (state.domainId === 'generation') {
        chartTitle = card.targetName + ' · 2011—2025 分电源装机年度净新增与煤核退役双向对比图（GW）';
        chartBodyHtml = buildCapacityDivergingSvg(weEcon, weData.years);
      } else {
        chartTitle = card.targetName + ' · 2025 实绩基线 vs 2030 规划核心目标六维对标图';
        if (state.targetId !== 'CHN') {
          chartControlsHtml = '<div class="dt-chart-controls"><label><input type="checkbox" data-radar-chn' + (state.radarOverlayChn ? ' checked' : '') + '> 叠加中国 2030 规划轮廓作横向参照</label></div>';
        }
        chartBodyHtml = buildPlanningRadarSvg(trendsData.planningBenchmarks, state.targetId, state.radarOverlayChn);
      }

      const domainCardsAll4 = trendsData.cards.filter(c => c.domainId === state.domainId);

      const wrap = document.createElement('div');
      wrap.className = 'dt-wrap';
      wrap.innerHTML =
        '<div class="dt-boundary-banner">' +
          '<strong>【来源性质与更新机制说明】</strong> ' + esc(trendsData.synthesisPolicy.boundaryNotice) +
          ' 刷新周期：<strong>季度/年度例行更新 + 4 类旗舰报告/五年规划白名单局部触发</strong>。' +
        '</div>' +
        '<div class="dt-matrix-nav">' +
          '<div class="dt-nav-row"><span class="dt-nav-label">观察对象</span>' +
            trendsData.targets.map(t => '<button type="button" class="dt-pill" data-tgt="' + t.id + '" aria-pressed="' + (!state.compareAll4 && t.id === state.targetId) + '">' + esc(t.name) + '</button>').join('') +
            '<button type="button" class="dt-pill" data-cmp4 aria-pressed="' + state.compareAll4 + '">同领域四对象并排横比</button>' +
            '<span class="dt-pill is-muted" title="二批规划扩展对象：日本、印度、东盟重点国家">二批预留：日 · 印 · 东盟</span>' +
          '</div>' +
          '<div class="dt-nav-row"><span class="dt-nav-label">核心领域</span>' +
            trendsData.domains.map(d => '<button type="button" class="dt-pill" data-dom="' + d.id + '" aria-pressed="' + (d.id === state.domainId) + '">①②③④'[d.order - 1] + ' ' + esc(d.name) + '</button>').join('') +
            '<span class="dt-pill is-muted" title="二批规划扩展领域：⑤经济产业发展、⑥需求预测专题比较、⑦新兴业态与市场机制">二批预留：⑤产业 · ⑥预测专题 · ⑦新兴业态</span>' +
          '</div>' +
        '</div>' +
        (state.compareAll4 ? (
          '<div class="dt-compare4-grid">' +
            domainCardsAll4.map(c =>
              '<article class="dt-card">' +
                '<span class="dt-ai-badge">[' + esc(c.reviewBadge) + ']</span>' +
                '<h3 class="dt-card-title">' + esc(c.targetName) + ' · ' + esc(c.domainName) + '</h3>' +
                '<div class="dt-sections">' +
                  '<div class="dt-sec"><h4>发展现状</h4><p>' + esc(c.sections.currentStatus) + '</p></div>' +
                  '<div class="dt-sec"><h4>演变脉络</h4><p>' + esc(c.sections.historicalTrend) + '</p></div>' +
                  '<div class="dt-sec"><h4>中长期趋势</h4><p>' + esc(c.sections.outlookTrend) + '</p></div>' +
                  '<div class="dt-sec is-bottleneck"><h4>关键约束与规划关注</h4><p>' + esc(c.sections.keyBottlenecks) + '</p></div>' +
                '</div>' +
              '</article>'
            ).join('') +
          '</div>'
        ) : (
          '<div class="dt-main-split">' +
            '<article class="dt-card">' +
              '<span class="dt-ai-badge">[' + esc(card.reviewBadge) + ']</span>' +
              '<h2 class="dt-card-title">' + esc(card.targetName) + ' · ' + esc(card.domainName) + '</h2>' +
              '<div class="dt-anchors" aria-label="预计算统计锚点核验底表">' +
                card.computedAnchors.map(a =>
                  '<a class="dt-anchor" href="' + esc(a.route) + '" title="点击核查站内原始序列（绑定实体 ' + esc(a.refEntityId) + '）">' +
                    '<span>' + esc(a.label) + '</span>' +
                    '<strong>' + (typeof a.value === 'number' ? a.value.toLocaleString('zh-CN') : esc(a.value)) + '<small>' + esc(a.unit) + '</small></strong>' +
                  '</a>'
                ).join('') +
              '</div>' +
              '<div class="dt-sections">' +
                '<div class="dt-sec"><h4>一、发展现状定论</h4><p>' + esc(card.sections.currentStatus) + '</p></div>' +
                '<div class="dt-sec"><h4>二、近五至十年演变脉络</h4><p>' + esc(card.sections.historicalTrend) + '</p></div>' +
                '<div class="dt-sec"><h4>三、中长期趋势研判</h4><p>' + esc(card.sections.outlookTrend) + '</p></div>' +
                '<div class="dt-sec is-bottleneck"><h4>四、关键约束与规划关注点</h4><p>' + esc(card.sections.keyBottlenecks) + '</p></div>' +
              '</div>' +
              '<div class="dt-bound-chips"><span>硬性绑定图谱实体/参数溯源：</span>' +
                card.boundEntityIds.map(eid => '<a href="#graph/' + encodeURIComponent(eid) + '">' + esc(eid) + '</a>').join('') +
              '</div>' +
              '<div class="dt-chain-bar" aria-label="四层架构研究穿透链条">' +
                '<a href="' + esc(card.penetrationLinks.graph) + '">① 领域知识图谱传导溯源 ↗</a>' +
                '<a href="' + esc(card.penetrationLinks.data) + '">② 底层统计曲线与政策核查 ↗</a>' +
                '<a href="' + esc(card.penetrationLinks.tool) + '">③ 定量回测分析工具实算 ↗</a>' +
              '</div>' +
              '<details class="dt-views-drawer" open>' +
                '<summary>对照查阅：#views 栏相关单一机构与两报原始观点引语（' + rawQuotes.length + ' 条，严格区分于上方跨源综论）</summary>' +
                (rawQuotes.length ? rawQuotes.map(v =>
                  '<div class="dt-view-quote">' +
                    '<div><span class="dt-raw-badge">[机构/报刊原始观点引语]</span> <strong>' + esc(v.speaker || v.source?.publisher || '') + '</strong> <small style="color:#6d5c4b">· ' + esc(v.source?.publisher || '') + ' · ' + esc(v.source?.date || '') + '</small></div>' +
                    '<blockquote>“' + esc(v.quote) + '”</blockquote>' +
                    (v.source?.url ? '<a href="' + esc(v.source.url) + '" target="_blank" rel="noopener" style="font-size:0.76rem;color:#8b490e">核对原始报道出处 ↗</a>' : '') +
                  '</div>'
                ).join('') : '<p style="margin:0.5rem 0 0;font-size:0.82rem;color:#6d5c4b">可前往 <a href="#views">#views 观点栏</a> 检索全部 479 条原始机构与报刊引语。</p>') +
              '</details>' +
            '</article>' +
            '<section class="dt-chart-card">' +
              '<div class="dt-chart-head">' +
                '<h3>' + esc(chartTitle) + '</h3>' +
                '<div class="dt-export-btns">' +
                  '<button type="button" class="s2-btn is-ghost" data-exp="svg">导出白底 SVG</button>' +
                  '<button type="button" class="s2-btn" data-exp="png">导出高清 PNG</button>' +
                '</div>' +
              '</div>' +
              chartControlsHtml +
              chartBodyHtml +
              '<p class="s2-sub" style="margin:0.65rem 0 0">图表说明：全部数据直接读取自站内 <code>world-energy.json</code>、<code>electricity-demand.json</code> 与已核验规划基准表，悬停图形节点或色块可查看精确数值，导出的高清白底图自动附带完整学术出处底注。</p>' +
            '</section>' +
          '</div>'
        ));

      mount.replaceChildren(wrap);

      wrap.querySelectorAll('[data-tgt]').forEach(b => b.addEventListener('click', () => {
        stopTimer();
        state.compareAll4 = false;
        state.targetId = b.dataset.tgt;
        redraw();
      }));
      wrap.querySelectorAll('[data-dom]').forEach(b => b.addEventListener('click', () => {
        stopTimer();
        state.domainId = b.dataset.dom;
        redraw();
      }));
      wrap.querySelector('[data-cmp4]').addEventListener('click', () => {
        stopTimer();
        state.compareAll4 = !state.compareAll4;
        redraw();
      });

      const yrSl = wrap.querySelector('[data-yr-slider]');
      if (yrSl) yrSl.addEventListener('input', e => {
        stopTimer();
        state.bubbleYearIdx = Number(e.target.value);
        redraw();
      });
      const bxSel = wrap.querySelector('[data-bx]');
      if (bxSel) bxSel.addEventListener('change', e => {
        stopTimer();
        state.bubbleXMode = e.target.value;
        redraw();
      });
      const playBtn = wrap.querySelector('[data-play-bubble]');
      if (playBtn) playBtn.addEventListener('click', () => {
        if (state.playingTimer) {
          stopTimer();
          redraw();
          return;
        }
        if (state.bubbleYearIdx >= edData.global.years.length - 1) state.bubbleYearIdx = 0;
        state.playingTimer = setInterval(() => {
          if (!mount.isConnected) { stopTimer(); return; }
          if (state.bubbleYearIdx < edData.global.years.length - 1) {
            state.bubbleYearIdx++;
            redraw();
          } else {
            stopTimer();
            redraw();
          }
        }, 420);
        redraw();
      });

      const radCb = wrap.querySelector('[data-radar-chn]');
      if (radCb) radCb.addEventListener('change', e => {
        state.radarOverlayChn = e.target.checked;
        redraw();
      });

      wrap.querySelectorAll('[data-exp]').forEach(btn => btn.addEventListener('click', () => {
        const svgEl = wrap.querySelector('[data-export-svg]');
        exportSvgArtifact(svgEl, chartTitle, 'trend-chart-' + state.targetId.toLowerCase() + '-' + state.domainId, btn.dataset.exp);
      }));
    }

    redraw();
  }

  window.LabDomainTrends = {render};
})();
