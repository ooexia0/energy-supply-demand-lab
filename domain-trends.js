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
  function buildEnergySankeySvg(weEcon, aseanProxy) {
    const s = weEcon.snapshot;
    const isAsean = weEcon.id === 'ASEAN' && !s.totalEnergyTWh && aseanProxy;
    const total = Math.max(1, (isAsean ? aseanProxy.totalEnergyTWh : s.totalEnergyTWh) || 1);
    const coal = Math.max(0, (isAsean ? aseanProxy.coalConsTWh : s.coalConsTWh) || 0);
    const oil = Math.max(0, (isAsean ? aseanProxy.oilConsTWh : s.oilConsTWh) || 0);
    const gas = Math.max(0, (isAsean ? aseanProxy.gasConsTWh : s.gasConsTWh) || 0);
    const lowCarbon = Math.max(0, total - coal - oil - gas);
    const lowCarbonPct = isAsean ? aseanProxy.lowCarbonEnergySharePct : s.lowCarbonEnergySharePct;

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
      {id: 'coal', label: '煤炭 ' + fmt(coal, 0) + ' TWh', sub: s.coalSelfSuffPct ? '自给率 ' + fmt(s.coalSelfSuffPct, 0) + '%' : (isAsean ? '印尼净出口/越菲进口' : ''), val: coal, color: '#5c6b73'},
      {id: 'oil', label: '石油 ' + fmt(oil, 0) + ' TWh', sub: s.oilSelfSuffPct ? '自给率 ' + fmt(s.oilSelfSuffPct, 0) + '%' : (isAsean ? '区域净进口为主' : ''), val: oil, color: '#b5653b'},
      {id: 'gas', label: '天然气 ' + fmt(gas, 0) + ' TWh', sub: s.gasSelfSuffPct ? '自给率 ' + fmt(s.gasSelfSuffPct, 0) + '%' : (isAsean ? '马印出口/泰越新进口LNG' : ''), val: gas, color: '#3b7ea1'},
      {id: 'clean', label: '风光水核生 ' + fmt(lowCarbon, 0) + ' TWh', sub: '低碳占比 ' + fmt(lowCarbonPct, 1) + '%', val: lowCarbon, color: '#1b8a6b'}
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
      ['gas', 'pwr', gasToPwr, '#5a8f99'],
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

    let svg = '<text x="' + xL + '" y="20" font-size="11" font-weight="700" fill="#35524b">' + (isAsean ? '东盟六核心国一次能源构成（2025）' : '一次能源消费构成（2025）') + '</text>' +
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
    const yr = edData.global.years[yearIdx] || 2025;
    const weMap = new Map(weData.economies.map(x => [x.id, x]));
    const W = 700, H = 375, L = 58, R = 24, T = 20, B = 42;

    const ASEAN_SET = new Set(['VNM', 'IDN', 'MYS', 'THA', 'SGP', 'PHL']);
    const TRAIL_IDS = ['CHN', 'USA', 'EU', 'JPN', 'IND', 'VNM', 'DEU'];
    const points = [];

    for (const ec of edData.global.economies) {
      if (ec.id === 'WRL' || ec.id === 'G20' || ec.id === 'ASEAN') continue;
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
      const isTargetMatch = ec.id === highlightTargetId || (highlightTargetId === 'ASEAN' && ASEAN_SET.has(ec.id));
      const trail = [];
      if (TRAIL_IDS.includes(ec.id) || isTargetMatch) {
        for (let k = 0; k <= yearIdx; k += 2) {
          const tc = getCoord(k);
          if (tc) trail.push(tc);
        }
        if (trail.at(-1) !== cur) trail.push(cur);
      }
      points.push({id: ec.id, name: ec.name.replace(/（.*?）/, ''), region: ec.region, isTargetMatch, ...cur, trail});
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

    const COLOR_BY_ID = {CHN: '#d9480f', USA: '#1c7ed6', EU: '#0ca678', JPN: '#7048e8', IND: '#e67700', VNM: '#2b8a3e', IDN: '#2b8a3e', MYS: '#2b8a3e', SGP: '#2b8a3e', THA: '#2b8a3e', DEU: '#087f5b'};

    for (const p of points) {
      if (p.trail.length > 1) {
        const col = COLOR_BY_ID[p.id] || '#5f7d75';
        const d = p.trail.map((pt, i) => (i ? 'L' : 'M') + X(pt.x).toFixed(1) + ' ' + Y(pt.y).toFixed(1)).join(' ');
        svg += '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="' + (p.isTargetMatch ? '2.6' : '1.6') + '" stroke-opacity="0.72" stroke-dasharray="' + (p.isTargetMatch ? '' : '3 2') + '"/>';
        const p0 = p.trail[0];
        svg += '<circle cx="' + X(p0.x).toFixed(1) + '" cy="' + Y(p0.y).toFixed(1) + '" r="2.3" fill="' + col + '" opacity="0.65"/>';
      }
    }

    [...points].sort((a, b) => b.rVal - a.rVal).forEach(p => {
      const r = Math.max(4, Math.min(27, Math.sqrt(p.rVal) * 0.25));
      const isFocus = p.isTargetMatch || p.id in COLOR_BY_ID;
      const col = COLOR_BY_ID[p.id] || '#78968e';
      svg += '<circle cx="' + X(p.x).toFixed(1) + '" cy="' + Y(p.y).toFixed(1) + '" r="' + r.toFixed(1) + '" fill="' + col + '" fill-opacity="' + (isFocus ? '0.8' : '0.34') + '" stroke="' + (p.isTargetMatch ? '#092e28' : '#ffffff') + '" stroke-width="' + (p.isTargetMatch ? '2.2' : '1.1') + '">' +
        '<title>' + esc(p.name + ' (' + yr + ')：人均用电 ' + fmt(p.y, 0) + ' kWh/人 | ' + (xAxisMode === 'tfec' ? '电气化率 ' + fmt(p.x, 1) + '%' : '人均GDP ~' + fmt(p.x, 1) + ' 千美元') + ' | 总用电量 ' + fmt(p.rVal, 1) + ' TWh') + '</title></circle>';
      if (isFocus || p.rVal > 520) {
        svg += '<text x="' + X(p.x).toFixed(1) + '" y="' + (Y(p.y) - r - 3).toFixed(1) + '" text-anchor="middle" font-size="' + (p.isTargetMatch ? '11' : '9.6') + '" font-weight="700" fill="#122e28" paint-order="stroke" stroke="#ffffff" stroke-width="2.5">' + esc(p.name) + '</text>';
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
    const maxPos = Math.max(4, ...bars.map(b => b.posSum)) * 1.1;
    const minNeg = Math.min(-2, ...bars.map(b => b.negSum)) * 1.18;
    const Y = v => T + (H - T - B) * (maxPos - v) / Math.max(1, maxPos - minNeg);
    const y0 = Y(0);
    const slot = (W - L - R) / bars.length;
    const bw = Math.min(28, slot * 0.66);

    let svg = '';
    for (let k = 0; k <= 5; k++) {
      const v = minNeg + (maxPos - minNeg) * k / 5;
      svg += '<line x1="' + L + '" y1="' + Y(v).toFixed(1) + '" x2="' + (W - R) + '" y2="' + Y(v).toFixed(1) + '" stroke="#eaf0ee"/>' +
        '<text x="' + (L - 6) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end" font-size="10" fill="#526b65">' + (v > 0 ? '+' : '') + fmt(v, 1) + '</text>';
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
    const obj = planBench.objects[targetId] || planBench.objects.CHN;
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
   * CHART 5: 多权威机构 2026—2030 电力需求预测区间扇形图与近年连续上调轨迹图
   * ========================================================================= */
  function buildForecastFanSvg(fcBench, targetId) {
    const obj = fcBench?.objects?.[targetId] || fcBench?.objects?.CHN;
    if (!obj) return '';
    const histY = obj.historicalYears;
    const histV = obj.historicalActual;
    const fcY = obj.forecastYears;
    const allYears = [...histY, ...fcY];
    const base25 = histV[histV.length - 1];
    const lowPts = [base25, ...obj.fanBands.low];
    const midPts = [base25, ...obj.fanBands.mid];
    const highPts = [base25, ...obj.fanBands.high];

    const W = 700, H = 415;
    const L = 58, R = 175, T = 24, fanBottom = 236;
    const allVals = [...histV, ...lowPts, ...highPts, ...obj.institutions2030.map(x => x.val)];
    const rawMin = Math.min(...allVals), rawMax = Math.max(...allVals);
    const pad = Math.max((rawMax - rawMin) * 0.14, rawMax * 0.04);
    const vMin = Math.max(0, rawMin - pad), vMax = rawMax + pad;

    const X = idx => L + (W - L - R) * (idx / (allYears.length - 1));
    const Y = val => T + (fanBottom - T) * (1 - (val - vMin) / Math.max(1, vMax - vMin));

    let svg = '<text x="14" y="15" font-size="10.5" font-weight="700" fill="#23443d">电力总需求实绩与多机构2030预测区间（单位：TWh）</text>';

    for (let k = 0; k <= 4; k++) {
      const gv = vMin + (vMax - vMin) * k / 4;
      const gy = Y(gv);
      svg += '<line x1="' + L + '" y1="' + gy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + gy.toFixed(1) + '" stroke="#e9f0ee"/>' +
        '<text x="' + (L - 6) + '" y="' + (gy + 3.5).toFixed(1) + '" text-anchor="end" font-size="9.8" fill="#526b65">' + fmt(gv, 0) + '</text>';
    }

    const x25 = X(5);
    svg += '<line x1="' + x25.toFixed(1) + '" y1="' + T + '" x2="' + x25.toFixed(1) + '" y2="' + fanBottom + '" stroke="#6c8780" stroke-dasharray="3 3"/>' +
      '<text x="' + (x25 - 5).toFixed(1) + '" y="' + (T + 11) + '" text-anchor="end" font-size="9.2" fill="#49655e">← 实测序列</text>' +
      '<text x="' + (x25 + 5).toFixed(1) + '" y="' + (T + 11) + '" text-anchor="start" font-size="9.2" fill="#1c7ed6">预测扇形带 →</text>';

    allYears.forEach((yr, i) => {
      if (i % 2 === 0 || yr === 2025 || yr === 2030) {
        svg += '<text x="' + X(i).toFixed(1) + '" y="' + (fanBottom + 14) + '" text-anchor="middle" font-size="9.8" font-weight="' + (yr === 2025 || yr === 2030 ? '700' : '400') + '" fill="#425d56">' + yr + '</text>';
      }
    });

    const upperCoords = highPts.map((v, k) => X(5 + k).toFixed(1) + ',' + Y(v).toFixed(1));
    const lowerCoords = [...lowPts].reverse().map((v, k) => X(10 - k).toFixed(1) + ',' + Y(v).toFixed(1));
    svg += '<polygon points="' + [...upperCoords, ...lowerCoords].join(' ') + '" fill="#1c7ed6" fill-opacity="0.14"/>';

    const pathFrom = (arr, startIdx) => arr.map((v, k) => (k ? 'L' : 'M') + X(startIdx + k).toFixed(1) + ' ' + Y(v).toFixed(1)).join(' ');
    svg += '<path d="' + pathFrom(highPts, 5) + '" fill="none" stroke="#339af0" stroke-width="1.4" stroke-dasharray="3 3"/>';
    svg += '<path d="' + pathFrom(lowPts, 5) + '" fill="none" stroke="#74c0fc" stroke-width="1.4" stroke-dasharray="3 3"/>';
    svg += '<path d="' + pathFrom(midPts, 5) + '" fill="none" stroke="#1864ab" stroke-width="2.5" stroke-dasharray="6 3"/>';
    svg += '<path d="' + pathFrom(histV, 0) + '" fill="none" stroke="#0d5c52" stroke-width="2.8"/>';

    histV.forEach((v, i) => {
      svg += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(v).toFixed(1) + '" r="' + (i === 5 ? '4.2' : '2.8') + '" fill="#0d5c52" stroke="#ffffff" stroke-width="1.2">' +
        '<title>' + esc(histY[i] + '年实测用电：' + fmt(v, 1) + ' TWh') + '</title></circle>';
    });
    svg += '<text x="' + (x25 - 6).toFixed(1) + '" y="' + (Y(base25) - 8).toFixed(1) + '" text-anchor="end" font-size="10" font-weight="700" fill="#0d5c52">2025实绩 ' + fmt(base25, 0) + '</text>';

    const instColors = ['#d9480f', '#1864ab', '#0ca678', '#7048e8'];
    const sortedInst = [...obj.institutions2030].sort((a, b) => b.val - a.val);
    let lastLabelY = -999;
    sortedInst.forEach((ins, idx) => {
      const cy = Y(ins.val);
      const cx = X(10);
      const col = instColors[idx % instColors.length];
      let ly = Math.max(T + 10, cy + 3);
      if (ly - lastLabelY < 16) ly = lastLabelY + 16;
      lastLabelY = ly;
      svg += '<line x1="' + (cx + 4).toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + (cx + 14).toFixed(1) + '" y2="' + (ly - 3).toFixed(1) + '" stroke="' + col + '" stroke-width="1"/>';
      svg += '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="4.2" fill="' + col + '" stroke="#ffffff" stroke-width="1.3">' +
        '<title>' + esc(ins.org + '：2030预测 ' + fmt(ins.val, 0) + ' TWh（复合增速 ' + ins.cagr + '）') + '</title></circle>';
      const shortOrg = ins.org.length > 13 ? ins.org.slice(0, 13) + '…' : ins.org;
      svg += '<text x="' + (cx + 17).toFixed(1) + '" y="' + ly.toFixed(1) + '" font-size="9.4" font-weight="600" fill="' + col + '">' + esc(fmt(ins.val, 0) + ' · ' + shortOrg) + '</text>';
    });

    const subTop = 276;
    svg += '<line x1="14" y1="260" x2="' + (W - 14) + '" y2="260" stroke="#dce7e4"/>';
    svg += '<text x="14" y="' + subTop + '" font-size="10.5" font-weight="700" fill="#102e28">近年权威预测连续修正轨迹（2025—2030 中长期年均复合增速预期演变，%/年）</text>';

    const revs = obj.revisions || [];
    const rVals = revs.map(r => r.cagrPct);
    const rMin = Math.min(0, ...rVals) - (Math.min(0, ...rVals) < 0 ? 0.4 : 0);
    const rMax = Math.max(2.0, ...rVals) * 1.18;
    const barL = 178, barR = 430;
    const RX = v => barL + (barR - barL) * (v - rMin) / Math.max(0.5, rMax - rMin);
    const rx0 = RX(0);
    svg += '<line x1="' + rx0.toFixed(1) + '" y1="' + (subTop + 12) + '" x2="' + rx0.toFixed(1) + '" y2="' + (H - 14) + '" stroke="#6b857e" stroke-width="1.2"/>';

    const revCols = ['#8ea69f', '#3b82a6', '#d9480f'];
    revs.forEach((rv, i) => {
      const ry = subTop + 20 + i * 36;
      const xVal = RX(rv.cagrPct);
      const bx = Math.min(rx0, xVal), bw = Math.max(3, Math.abs(xVal - rx0));
      svg += '<text x="' + (barL - 10) + '" y="' + (ry + 14) + '" text-anchor="end" font-size="9.8" font-weight="600" fill="#23423b">' + esc(rv.edition) + '</text>';
      svg += '<rect x="' + bx.toFixed(1) + '" y="' + ry + '" width="' + bw.toFixed(1) + '" height="19" rx="3" fill="' + revCols[i % 3] + '">' +
        '<title>' + esc(rv.edition + '：' + (rv.cagrPct >= 0 ? '+' : '') + rv.cagrPct + '%/年 — ' + rv.note) + '</title></rect>';
      const valTxt = (rv.cagrPct >= 0 ? '+' : '') + fmt(rv.cagrPct, 1) + '%/年';
      svg += '<text x="' + (Math.max(rx0, xVal) + 6).toFixed(1) + '" y="' + (ry + 13.5) + '" font-size="9.8" font-weight="700" fill="' + revCols[i % 3] + '">' + valTxt + '</text>';
      svg += '<text x="' + (barR + 36) + '" y="' + (ry + 13.5) + '" font-size="9.1" fill="#4d665f">' + esc(rv.note.slice(0, 26)) + (rv.note.length > 26 ? '…' : '') + '</text>';
    });

    const leg = '<div class="s2-legend"><span><i style="background:#0d5c52"></i>2020—2025实测需求</span><span><i style="background:#1864ab"></i>2026—2030多机构共识中枢</span><span><i style="background:rgba(28,126,214,0.28)"></i>预测上下限扇形带</span><span><i style="background:#d9480f"></i>最新上调增速</span></div>';
    return leg + '<svg class="s2-svg" data-export-svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="多权威机构中长期电力需求预测区间扇形图与连续上调轨迹图">' + svg + '</svg>';
  }

  /* =========================================================================
   * CHART 6: 七大经济体产业用电强度结构与电力新兴业态商业化成熟度双模热力矩阵图
   * ========================================================================= */
  function buildMatrixHeatmapSvg(mtxBench, mode, highlightTargetId) {
    const isBiz = mode === 'business';
    const mat = isBiz ? mtxBench?.businessMatrix : mtxBench?.industryMatrix;
    if (!mat) return '';
    const cols = mat.columns;
    const rows = mat.rows;

    const W = 700, H = 402;
    const L = 86, R = 14, T = 44, B = 24;
    const cw = (W - L - R) / cols.length;
    const rh = (H - T - B) / rows.length;

    const bizColor = sc => {
      if (sc >= 85) return {bg: '#0d6b5d', fg: '#ffffff', sub: '#d8f3ed'};
      if (sc >= 72) return {bg: '#2b917e', fg: '#ffffff', sub: '#e6f7f3'};
      if (sc >= 56) return {bg: '#e59a3c', fg: '#182b26', sub: '#3c2a10'};
      return {bg: '#e9eceb', fg: '#2b453e', sub: '#587069'};
    };
    const indColor = ratio => {
      const r = Math.max(0.08, Math.min(1, ratio));
      if (r >= 0.76) return {bg: '#0f6c5e', fg: '#ffffff', sub: '#d7f2ec'};
      if (r >= 0.52) return {bg: '#3b9b88', fg: '#ffffff', sub: '#eaf8f5'};
      if (r >= 0.30) return {bg: '#bfe3db', fg: '#102e28', sub: '#34574f'};
      return {bg: '#eef6f4', fg: '#163831', sub: '#4f6d66'};
    };

    let svg = '';
    cols.forEach((c, ci) => {
      const cx = L + cw * (ci + 0.5);
      svg += '<text x="' + cx.toFixed(1) + '" y="18" text-anchor="middle" font-size="10" font-weight="700" fill="#173831">' + esc(c.label) + '</text>' +
        '<text x="' + cx.toFixed(1) + '" y="32" text-anchor="middle" font-size="8.8" fill="#5b756e">(' + esc(c.unit) + ')</text>';
    });

    rows.forEach((row, ri) => {
      const ry = T + rh * ri;
      const isHi = row.id === highlightTargetId;
      svg += '<text x="' + (L - 8) + '" y="' + (ry + rh / 2 + 4).toFixed(1) + '" text-anchor="end" font-size="10.6" font-weight="' + (isHi ? '800' : '600') + '" fill="' + (isHi ? '#0b5c51' : '#233f38') + '">' + esc(row.name) + (isHi ? ' ★' : '') + '</text>';

      cols.forEach((col, ci) => {
        const cx = L + cw * ci;
        if (isBiz) {
          const sc = row.scores[ci];
          const tag = row.tags[ci] || '';
          const pal = bizColor(sc);
          svg += '<rect x="' + (cx + 2).toFixed(1) + '" y="' + (ry + 2).toFixed(1) + '" width="' + (cw - 4).toFixed(1) + '" height="' + (rh - 4).toFixed(1) + '" rx="4.5" fill="' + pal.bg + '">' +
            '<title>' + esc(row.name + ' · ' + col.label + '：成熟度 ' + sc + ' 分/100（' + tag + '）') + '</title></rect>';
          svg += '<text x="' + (cx + cw / 2).toFixed(1) + '" y="' + (ry + 20).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="800" fill="' + pal.fg + '">' + sc + ' 分</text>';
          svg += '<text x="' + (cx + cw / 2).toFixed(1) + '" y="' + (ry + 35).toFixed(1) + '" text-anchor="middle" font-size="8.2" fill="' + pal.sub + '">' + esc(tag.slice(0, 11)) + '</text>';
        } else {
          const val = row.values[ci];
          const note = row.notes[ci] || '';
          const pal = indColor(val / (col.scaleMax || 100));
          const valStr = col.unit === '%' ? fmt(val, 1) + '%' : fmt(val, 1);
          svg += '<rect x="' + (cx + 2).toFixed(1) + '" y="' + (ry + 2).toFixed(1) + '" width="' + (cw - 4).toFixed(1) + '" height="' + (rh - 4).toFixed(1) + '" rx="4.5" fill="' + pal.bg + '">' +
            '<title>' + esc(row.name + ' · ' + col.label + '：' + valStr + ' ' + (col.unit === '%' ? '' : col.unit) + ' — ' + note) + '</title></rect>';
          svg += '<text x="' + (cx + cw / 2).toFixed(1) + '" y="' + (ry + 20).toFixed(1) + '" text-anchor="middle" font-size="11.4" font-weight="800" fill="' + pal.fg + '">' + esc(valStr) + '</text>';
          svg += '<text x="' + (cx + cw / 2).toFixed(1) + '" y="' + (ry + 35).toFixed(1) + '" text-anchor="middle" font-size="8.1" fill="' + pal.sub + '">' + esc(note.slice(0, 10)) + '</text>';
        }
      });

      if (isHi) {
        svg += '<rect x="' + (L + 1) + '" y="' + (ry + 1).toFixed(1) + '" width="' + (W - L - R - 2).toFixed(1) + '" height="' + (rh - 2).toFixed(1) + '" rx="5" fill="none" stroke="#d9480f" stroke-width="2.1"/>';
      }
    });

    const leg = isBiz
      ? '<div class="s2-legend"><span><i style="background:#0d6b5d"></i>≥85分 机制成熟领跑</span><span><i style="background:#2b917e"></i>72–84分 规模商业化</span><span><i style="background:#e59a3c"></i>56–71分 制度成型推进</span><span><i style="background:#e9eceb;border:1px solid #aaa"></i>&lt;56分 试点起步阶段</span></div>'
      : '<div class="s2-legend"><span><i style="background:#0f6c5e"></i>高强度 / 高占比梯队</span><span><i style="background:#3b9b88"></i>中高梯队</span><span><i style="background:#bfe3db"></i>温和均衡梯队</span><span><i style="background:#d9480f"></i>红框 ★ 当前选中观察对象</span></div>';
    return leg + '<svg class="s2-svg" data-export-svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="七大经济体产业电耗结构与新兴电力业态成熟度热力矩阵图">' + svg + '</svg>';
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
      EU: /欧洲|欧盟|德国|法国|TTF|碳关税|海风/,
      JPN: /日本|东京|核电重启|JEPX|氢氨|东亚/,
      IND: /印度|南亚|新兴市场|高温|煤炭/,
      ASEAN: /东南亚|东盟|越南|印尼|新加坡|马来西亚|柔佛|泰国/
    }[targetId] || /电力/;
    const domainRegex = {
      energy: /一次能源|煤炭|天然气|LNG|原油|电气化|氢能|自给/,
      demand: /用电量|负荷|需求|算力|数据中心|空调|充电|增速|弹性/,
      generation: /装机|光伏|风电|煤电|水电|核电|储能|消纳|发电量/,
      planning: /规划|十五五|可靠|充裕度|电网投资|特高压|安全/,
      industry: /制造业|工业|高载能|有色|电解铝|化工|新三样|电子|芯片|电动车/,
      forecast: /预测|展望|2030|万亿|上调|CAGR|增速|中电联|IEA/,
      business: /市场|容量电价|分时电价|现货|虚拟电厂|绿电直连|绿证|V2G|车网互动|PPA/
    }[domainId] || /电力/;

    const scored = [];
    for (const v of allViews) {
      const blob = [v.theme, v.judgement, v.quote, v.speaker, v.source?.title].join(' ');
      let sc = 0;
      if (targetRegex.test(blob)) sc += 2;
      if (domainRegex.test(blob)) sc += 2;
      if (sc >= 3 && v.quote) scored.push({v, sc});
    }
    if (scored.length < 2) {
      for (const v of allViews) {
        const blob = [v.theme, v.judgement, v.quote].join(' ');
        if (domainRegex.test(blob) && v.quote && !scored.some(x => x.v.id === v.id)) {
          scored.push({v, sc: 2});
          if (scored.length >= 3) break;
        }
      }
    }
    return scored.sort((a, b) => b.sc - a.sc || String(b.v.source?.date || '').localeCompare(String(a.v.source?.date || ''))).slice(0, 4).map(x => x.v);
  }

  const DEFAULT_SECTION_SCHEMA = [
    {key: 'currentStatus', title: '一、总体发展现状与结构特征'},
    {key: 'historicalTrend', title: '二、近年演进脉络与驱动因素'},
    {key: 'structuralDivergence', title: '三、区域分布格局与部门分化'},
    {key: 'outlookTrend', title: '四、中长期趋势与多情景展望'},
    {key: 'keyBottlenecks', title: '五、面临的主要矛盾与制约因素'},
    {key: 'planningImplications', title: '六、对需求研判与供需规划的启示'}
  ];

  // 保留原稿，用编校说明区分存档观点与重新核对的预测基期。
  function auditNote(card,key) {
    const value=String(card.sections?.[key]||'');
    let note='';
    if(card.cardId==='TREND-CHN-DEMAND' && ((key==='historicalTrend'&&value.includes('7.31%')) ||
      (key==='structuralDivergence'&&value.includes('1839.7')))) {
      note='本段南方五省区用电数据待复核。按站内分省底表加总，2025年为17,856.22亿千瓦时，未另计西电东送线损。原稿与分省口径存在差异，暂不采用原稿合计值及相关增速。';
    }
    if(card.cardId==='TREND-JPN-ENERGY'&&key==='outlookTrend'&&value.includes('4,500')){
      note='本段一次能源消费预测值尚未与来源底表核对一致，暂不作为测算依据。';
    }
    return note?'<aside class="lab-audit" role="note"><b>数据核对提示</b> '+esc(note)+'</aside>':'';
  }

  function countCardChars(sections) {
    return Object.values(sections || {}).reduce((acc, s) => acc + String(s || '').length, 0);
  }

  function renderTelemetryMeta(card) {
    const model = card.synthesisMeta?.model;
    const chars = countCardChars(card.sections).toLocaleString('zh-CN');
    return '<span class="dt-meta-pill">全文 ' + chars + ' 字' +
      (model ? ' · ' + esc(model) + ' 辅助起草' : '') + '</span>';
  }

  function comparisonNote(card) {
    const ref = card.regionalComparison;
    if (!ref) {
      const docs=(card.policySources||[]).filter(x=>/^https:\/\/www\.ndrc\.gov\.cn\//.test(x.url)).map(x=>
        '<a href="'+esc(x.url)+'" target="_blank" rel="noopener noreferrer">'+esc(x.title)+' ↗</a>').join('　');
      return card.correctionNote ? '<aside class="bs-correction">' + esc(card.correctionNote) + (docs?'<div>'+docs+'</div>':'') + '</aside>' : '';
    }
    const sources = ref.observations.map(row =>
      '<a href="' + esc(row.url) + '" target="_blank" rel="noopener noreferrer">' +
      esc(row.publisher) + ' · ' + row.year + '年 ' + row.yiKWh.toLocaleString('zh-CN') + '亿千瓦时 ↗</a>'
    ).join('');
    const rates = [['南方五省区',ref.ratesPct.CSG5],['全国',ref.ratesPct.CHN]];
    const axisMax = Math.max(1,Math.ceil(Math.max(...rates.map(row => row[1]))));
    const bars = rates.map(([place,rate]) => '<div class="comparison-row"><span>'+place+'</span>'+
      '<span class="comparison-track"><i style="width:'+(100 * rate/axisMax)+'%"></i></span><b>'+rate.toFixed(2)+'%</b></div>').join('');
    return '<aside class="demand-comparison" aria-label="南方五省区与全国用电增速比较">' +
      '<h3>“十四五”全社会用电量年均增速</h3>' +
      '<p>南方五省区与全国基本同步，年均增速相差 ' + Math.abs(ref.gapPp).toFixed(3) + ' 个百分点。</p>' + bars +
      (card.correctionNote ? '<p>' + esc(card.correctionNote) + '</p>' : '') +
      '<details><summary>复算依据与四份原文</summary><p>年均增速＝（2025年用电量 ÷ 2020年用电量）¹⁄⁵ − 1。增速差按未取整结果计算。</p>' +
      '<div class="dt-chain-bar">' + sources + '</div></details></aside>';
  }

  /* =========================================================================
   * MAIN RENDERER (#trends)
   * ========================================================================= */
  async function render(mount, focus) {
    mount.innerHTML = '<div class="dt-wrap"><p class="rt-empty">正在加载全球与七大代表性经济体 7×7 六维深度专论库及底层统计序列…</p></div>';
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

    const sectionSchema = Array.isArray(trendsData.sectionSchema) && trendsData.sectionSchema.length >= 6
      ? trendsData.sectionSchema
      : DEFAULT_SECTION_SCHEMA;

    let state = {
      targetId: 'CHN',
      domainId: 'demand',
      compareAll: false,
      compareSecKey: 'ALL',
      bubbleYearIdx: (edData.global.years?.length || 26) - 1,
      bubbleXMode: 'tfec',
      radarOverlayChn: true,
      heatmapMode: 'auto',
      playingTimer: null
    };

    const missing = () => { mount.innerHTML='<p class="li-empty">未收录所选研究对象或领域，不以其他专报替代。<a href="#trends">返回趋势研究</a></p>'; };
    if (typeof focus === 'string' && focus) {
      const keys=focus.split('-');
      if (keys.length===2) {
        state.targetId=keys[0].toUpperCase();
        state.domainId=keys[1].toLowerCase();
      } else if (trendsData.domains.some(d => d.id === focus.toLowerCase())) state.domainId = focus.toLowerCase();
      else if (trendsData.targets.some(t => t.id === focus.toUpperCase())) state.targetId = focus.toUpperCase();
      else return missing();
    }

    function stopTimer() {
      if (state.playingTimer) {
        clearInterval(state.playingTimer);
        state.playingTimer = null;
      }
    }

    const CIRCLED_NUMS = ['①', '②', '③', '④', '⑤', '⑥', '⑦'];

    function redraw() {
      if (mount.isConnected===false) return;
      const card = trendsData.cards.find(c => c.targetId === state.targetId && c.domainId === state.domainId);
      if (!card) return missing();
      if (!state.compareAll && typeof history!=='undefined' && history.replaceState && (focus || state.targetId!=='CHN' || state.domainId!=='demand' || location.hash.startsWith('#trends/'))) {
        history.replaceState(history.state,'','#trends/'+state.targetId+'-'+state.domainId);
      }
      const weEcon = weData.economies.find(x => x.id === state.targetId);
      if (!weEcon && ['energy','generation'].includes(state.domainId)) return missing();
      const rawQuotes = matchRawViews(state.targetId, state.domainId);
      const totalViewsCount = window.LabIntelData?.views?.stats?.totalCount || window.LabIntelData?.views?.views?.length || 501;

      let chartTitle = '';
      let chartControlsHtml = '';
      let chartBodyHtml = '';

      if (state.domainId === 'energy') {
        chartTitle = card.targetName + ' · 2025 一次能源供给—发电转换—终端消费桑基流向图（单位：TWh）';
        chartBodyHtml = buildEnergySankeySvg(weEcon, trendsData.aseanPrimaryProxy);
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
        chartTitle = card.targetName + ' · 2011—2025 分电源装机年度净新增与传统机组退役双向对比图（GW）';
        chartBodyHtml = buildCapacityDivergingSvg(weEcon, weData.years);
      } else if (state.domainId === 'planning') {
        chartTitle = card.targetName + ' · 2025 实绩基线 vs 2030 规划核心目标六维对标雷达图';
        if (state.targetId !== 'CHN') {
          chartControlsHtml = '<div class="dt-chart-controls"><label><input type="checkbox" data-radar-chn' + (state.radarOverlayChn ? ' checked' : '') + '> 叠加中国 2030 规划轮廓作横向参照</label></div>';
        }
        chartBodyHtml = buildPlanningRadarSvg(trendsData.planningBenchmarks, state.targetId, state.radarOverlayChn);
      } else if (state.domainId === 'forecast') {
        chartTitle = card.targetName + ' · 2020—2030 多权威机构电力需求预测区间扇形图与连续修正轨迹';
        chartBodyHtml = buildForecastFanSvg(trendsData.forecastBenchmarks, state.targetId);
      } else {
        const effMode = state.heatmapMode === 'auto'
          ? (state.domainId === 'business' ? 'business' : 'industry')
          : state.heatmapMode;
        chartTitle = effMode === 'business'
          ? '七大代表性经济体 · 电力新兴业态与市场价格机制商业化成熟度热力矩阵（0—100分）'
          : '七大代表性经济体 · 产业用电强度结构与终端电气化渗透热力矩阵';
        chartControlsHtml =
          '<div class="dt-chart-controls">' +
            '<span>矩阵视角切换：</span>' +
            '<button type="button" class="s2-btn ' + (effMode === 'industry' ? '' : 'is-ghost') + '" data-hm-mode="industry">产业电耗与电气化结构矩阵</button>' +
            '<button type="button" class="s2-btn ' + (effMode === 'business' ? '' : 'is-ghost') + '" data-hm-mode="business">新兴业态与市场机制成熟度矩阵</button>' +
          '</div>';
        chartBodyHtml = buildMatrixHeatmapSvg(trendsData.matrixBenchmarks, effMode, state.targetId);
      }

      const domainCardsAll = trendsData.cards.filter(c => c.domainId === state.domainId);
      const secClass = key => key === 'keyBottlenecks' ? ' is-bottleneck' : (key === 'planningImplications' ? ' is-implication' : '');

      const wrap = document.createElement('div');
      wrap.className = 'dt-wrap';
      wrap.innerHTML =
        (!state.compareAll && window.LabBriefing ? window.LabBriefing.sheet('trend', card) : '') +
        '<div class="dt-boundary-banner">' +
          '<strong>资料说明：</strong> ' + esc(trendsData.synthesisPolicy.boundaryNotice) +
          ' <strong>' + esc(trendsData.synthesisPolicy.batch || '七个研究对象、七个领域') + '</strong>' +
        '</div>' +
        '<div class="dt-matrix-nav">' +
          '<div class="dt-nav-row"><span class="dt-nav-label">观察对象</span>' +
            trendsData.targets.map(t => '<button type="button" class="dt-pill" data-tgt="' + t.id + '" aria-pressed="' + (!state.compareAll && t.id === state.targetId) + '">' + esc(t.name) + '</button>').join('') +
            '<button type="button" class="dt-pill" data-cmp-all aria-pressed="' + state.compareAll + '">同领域七对象六维横比</button>' +
          '</div>' +
          '<div class="dt-nav-row"><span class="dt-nav-label">七大领域</span>' +
            trendsData.domains.map(d => '<button type="button" class="dt-pill" data-dom="' + d.id + '" aria-pressed="' + (d.id === state.domainId) + '">' + (CIRCLED_NUMS[d.order - 1] || '') + ' ' + esc(d.shortName || d.name) + '</button>').join('') +
          '</div>' +
          (state.compareAll ? (
            '<div class="dt-nav-row"><span class="dt-nav-label">横比维度</span>' +
              '<button type="button" class="dt-pill" data-cmp-sec="ALL" aria-pressed="' + (state.compareSecKey === 'ALL') + '">全部六维展开</button>' +
              sectionSchema.map((sc, idx) => '<button type="button" class="dt-pill" data-cmp-sec="' + sc.key + '" aria-pressed="' + (state.compareSecKey === sc.key) + '">维度' + CIRCLED_NUMS[idx] + ' ' + esc(sc.title.replace(/^[一二三四五六]、/, '')) + '</button>').join('') +
            '</div>'
          ) : '') +
        '</div>' +
        (state.compareAll ? (
          '<div class="dt-compare4-grid">' +
            domainCardsAll.map(c => {
              const filteredSchema = state.compareSecKey === 'ALL'
                ? sectionSchema
                : sectionSchema.filter(s => s.key === state.compareSecKey);
              return '<article class="dt-card">' +
                '<div class="dt-badge-row"><span class="dt-ai-badge">[' + '辅助研究 · 引用前须复核' + ']</span>' +
                '<span class="dt-meta-pill">' + (c.synthesisMeta?.charCount || countCardChars(c.sections)).toLocaleString('zh-CN') + ' 字</span></div>' +
                '<h3 class="dt-card-title">' + esc(c.targetName) + ' · ' + esc(c.domainName) + '</h3>' +
                comparisonNote(c) +
                '<div class="dt-anchors" aria-label="核心统计锚点">' +
                  c.computedAnchors.slice(0, 2).map(a =>
                    '<a class="dt-anchor" href="' + esc(a.route) + '"><span>' + esc(a.label) + '</span><strong>' + (typeof a.value === 'number' ? a.value.toLocaleString('zh-CN') : esc(a.value)) + '<small>' + esc(a.unit) + '</small></strong></a>'
                  ).join('') +
                '</div>' +
                '<div class="dt-sections">' +
                  filteredSchema.map(sc =>
                    c.sections[sc.key] ? '<div class="dt-sec' + secClass(sc.key) + '"><h4>' + esc(sc.title) + '</h4>' + auditNote(c,sc.key) + '<p>' + esc(c.sections[sc.key]) + '</p></div>' : ''
                  ).join('') +
                '</div>' +
              '</article>';
            }).join('') +
          '</div>'
        ) : (
          '<div class="dt-monograph-layout">' +
            '<div class="dt-top-deck">' +
              '<article class="dt-card dt-exec-card">' +
                '<div class="dt-badge-row">' +
                  '<span class="dt-ai-badge">[' + '辅助研究 · 引用前须复核' + ']</span>' +
                  renderTelemetryMeta(card) +
                '</div>' +
                '<h2 class="dt-card-title">' + esc(card.targetName) + ' · ' + esc(card.domainName) + '</h2>' +
                comparisonNote(card) +
                '<p class="dt-exec-note">下列指标供对照。国际可比数据、国内统计与情景假设请分别使用，点击指标可查相关资料。</p>' +
                '<div class="dt-anchors dt-anchors-2x2" aria-label="预计算统计锚点核验底表">' +
                  card.computedAnchors.map(a =>
                    '<a class="dt-anchor" href="' + esc(a.route) + '" title="点击核查站内原始序列（绑定实体 ' + esc(a.refEntityId) + '）">' +
                      '<span>' + esc(a.label) + '</span>' +
                      '<strong>' + (typeof a.value === 'number' ? a.value.toLocaleString('zh-CN') : esc(a.value)) + '<small>' + esc(a.unit) + '</small></strong>' +
                    '</a>'
                  ).join('') +
                '</div>' +
                '<div class="dt-chain-bar" aria-label="四层架构研究穿透链条">' +
                  '<a href="' + esc(card.penetrationLinks.graph) + '">① 领域知识图谱传导溯源 ↗</a>' +
                  '<a href="' + esc(card.penetrationLinks.data) + '">② 底层统计曲线与对照核查 ↗</a>' +
                  '<a href="' + esc(card.penetrationLinks.tool) + '">③ 定量回测分析工具实算 ↗</a>' +
                '</div>' +
                '<div class="dt-bound-chips"><span>绑定图谱实体编码：</span>' +
                  card.boundEntityIds.map(eid => '<a href="#graph/' + encodeURIComponent(eid) + '">' + esc(eid) + '</a>').join('') +
                '</div>' +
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
                '<p class="s2-sub" style="margin:0.6rem 0 0">图表说明：数据直接读取自站内 <code>world-energy.json</code>、<code>electricity-demand.json</code> 与多机构预测对照表，悬停图形节点可查看精确数值，导出白底高清图自动附学术出处底注。</p>' +
              '</section>' +
            '</div>' +
            '<section class="dt-monograph-body" aria-label="六维深度研究专论正文">' +
              '<div class="dt-monograph-head">' +
                '<h3>' + esc(card.targetName) + ' · ' + esc(card.domainName) + ' —— 六维结构化深度研判专论</h3>' +
                '<span>涵盖现状全景、五至十年归因、区域/部门分化、2030/2035多情景展望、刚性瓶颈与规划前端启示</span>' +
              '</div>' +
              '<div class="dt-monograph-grid">' +
                sectionSchema.map(sc =>
                  card.sections[sc.key]
                    ? '<article class="dt-sec dt-sec-card' + secClass(sc.key) + '"><h4>' + esc(sc.title) + '</h4>' + auditNote(card,sc.key) + '<p>' + esc(card.sections[sc.key]) + '</p></article>'
                    : ''
                ).join('') +
              '</div>' +
            '</section>' +
            '<details class="dt-views-drawer" open>' +
              '<summary>对照查阅：#views 栏相关单一机构与两报原始观点引语（匹配 ' + rawQuotes.length + ' 条 / 全库 ' + totalViewsCount + ' 条，严格区分于上方跨源六维综论）</summary>' +
              '<div class="dt-quotes-grid">' +
                (rawQuotes.length ? rawQuotes.map(v =>
                  '<div class="dt-view-quote">' +
                    '<div><span class="dt-raw-badge">[机构/报刊原始观点引语]</span> <strong>' + esc(v.speaker || v.source?.publisher || '') + '</strong> <small style="color:#6d5c4b">· ' + esc(v.source?.publisher || '') + ' · ' + esc(v.source?.date || '') + '</small></div>' +
                    '<blockquote>“' + esc(v.quote) + '”</blockquote>' +
                    (v.source?.url ? '<a href="' + esc(v.source.url) + '" target="_blank" rel="noopener" style="font-size:0.78rem;color:#8b490e;font-weight:600">核对原始报道出处 ↗</a>' : '') +
                  '</div>'
                ).join('') : '<p style="margin:0.5rem 0 0;font-size:0.84rem;color:#6d5c4b">可前往 <a href="#views">#views 观点栏</a> 检索全部 ' + totalViewsCount + ' 条原始机构与报刊引语。</p>') +
              '</div>' +
            '</details>' +
          '</div>'
        ));

      mount.replaceChildren(wrap);

      wrap.querySelectorAll('[data-tgt]').forEach(b => b.addEventListener('click', () => {
        stopTimer();
        state.compareAll = false;
        state.targetId = b.dataset.tgt;
        redraw();
      }));
      wrap.querySelectorAll('[data-dom]').forEach(b => b.addEventListener('click', () => {
        stopTimer();
        state.domainId = b.dataset.dom;
        state.heatmapMode = 'auto';
        redraw();
      }));
      wrap.querySelector('[data-cmp-all]').addEventListener('click', () => {
        stopTimer();
        state.compareAll = !state.compareAll;
        redraw();
      });
      wrap.querySelectorAll('[data-cmp-sec]').forEach(b => b.addEventListener('click', () => {
        state.compareSecKey = b.dataset.cmpSec;
        redraw();
      }));

      wrap.querySelectorAll('[data-hm-mode]').forEach(b => b.addEventListener('click', () => {
        state.heatmapMode = b.dataset.hmMode;
        redraw();
      }));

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
