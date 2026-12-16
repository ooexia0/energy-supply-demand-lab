(() => {
  'use strict';

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (v, d = 1) => Number.isFinite(Number(v)) ? Number(v).toLocaleString('zh-CN', {minimumFractionDigits: 0, maximumFractionDigits: d}) : '—';
  const signed = (v, d = 1) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return '—';
    return (n > 0 ? '+' : '') + fmt(n, d);
  };

  let weatherCache;
  let glossaryCache;
  const csvCache = new Map();

  async function loadWeather() {
    if (!weatherCache) {
      weatherCache = fetch('./data/weather/latest.json').then(r => {
        if (!r.ok) throw new Error('Weather HTTP ' + r.status);
        return r.json();
      }).catch(err => { weatherCache = null; throw err; });
    }
    return weatherCache;
  }

  async function loadGlossary() {
    if (!glossaryCache) {
      glossaryCache = fetch('./data/literature/statistical-glossary.json').then(r => {
        if (!r.ok) throw new Error('Glossary HTTP ' + r.status);
        return r.json();
      }).catch(err => { glossaryCache = null; throw err; });
    }
    return glossaryCache;
  }

  async function loadSeriesPoints(code) {
    if (!csvCache.has(code)) {
      csvCache.set(code, fetch('./assets/lab-series/points/' + code + '.csv').then(r => {
        if (!r.ok) throw new Error(code + ' HTTP ' + r.status);
        return r.text();
      }).then(text => {
        const pts = [];
        for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/).slice(1)) {
          if (!line.trim()) continue;
          const idx = line.indexOf(',');
          if (idx < 0) continue;
          const d = line.slice(0, idx).trim();
          const v = Number(line.slice(idx + 1).trim());
          if (d && Number.isFinite(v)) pts.push({d, v});
        }
        return pts;
      }).catch(err => { csvCache.delete(code); throw err; }));
    }
    return csvCache.get(code);
  }

  function renderDailyWeatherSvg(station) {
    const days = station.dailyWindow || [];
    if (days.length < 5) return '<p>暂无逐日序列。</p>';
    const W = 760, H = 230, L = 44, R = 740, T = 22, B = 192;
    const vals = days.flatMap(d => [d.tMin, d.tMax, d.tMean, 18, 26]).filter(Number.isFinite);
    const lo = Math.floor(Math.min(...vals) - 2);
    const hi = Math.ceil(Math.max(...vals) + 2);
    const x = i => L + (R - L) * i / (days.length - 1);
    const y = v => B - (B - T) * (v - lo) / (hi - lo || 1);

    // Split indices by tier
    const fcStart = days.findIndex(d => d.tier === 'forecast_14d');
    const recStart = days.findIndex(d => d.tier === 'recent_obs');

    let grid = '';
    for (let tick = Math.ceil(lo / 5) * 5; tick <= hi; tick += 5) {
      const yy = y(tick).toFixed(1);
      grid += `<line x1="${L}" y1="${yy}" x2="${R}" y2="${yy}" stroke="#e4e7e5" stroke-width="1"/>` +
              `<text x="${L - 6}" y="${Number(yy) + 4}" text-anchor="end" font-size="11" fill="#5b6e69">${tick}℃</text>`;
    }
    // Reference 18C & 26C degree-day thresholds
    if (18 >= lo && 18 <= hi) {
      grid += `<line x1="${L}" y1="${y(18).toFixed(1)}" x2="${R}" y2="${y(18).toFixed(1)}" stroke="#3b82f6" stroke-dasharray="3 3" stroke-width="1"/>` +
              `<text x="${R - 4}" y="${(y(18) - 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#2563eb">18℃采暖线</text>`;
    }
    if (26 >= lo && 26 <= hi) {
      grid += `<line x1="${L}" y1="${y(26).toFixed(1)}" x2="${R}" y2="${y(26).toFixed(1)}" stroke="#d97706" stroke-dasharray="3 3" stroke-width="1"/>` +
              `<text x="${R - 4}" y="${(y(26) - 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="#b45309">26℃降温线</text>`;
    }

    // Min-max band
    const topBand = days.map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.tMax).toFixed(1)}`).join(' ');
    const botBand = [...days].reverse().map((d, j) => `L${x(days.length - 1 - j).toFixed(1)},${y(d.tMin).toFixed(1)}`).join(' ');
    let shade = `<path d="${topBand} ${botBand} Z" fill="#0b7d70" fill-opacity="0.08"/>`;
    if (fcStart >= 0) {
      const fx = x(fcStart).toFixed(1);
      shade += `<rect x="${fx}" y="${T}" width="${(R - x(fcStart)).toFixed(1)}" height="${B - T}" fill="#f59e0b" fill-opacity="0.07"/>` +
               `<line x1="${fx}" y1="${T}" x2="${fx}" y2="${B}" stroke="#d97706" stroke-dasharray="4 3" stroke-width="1.2"/>` +
               `<text x="${(Number(fx) + 6).toFixed(1)}" y="${T + 12}" font-size="10.5" fill="#9a5b06">未来14天预报区 →</text>`;
    }

    const obsEnd = fcStart >= 0 ? fcStart : days.length;
    const eraEnd = recStart >= 0 ? recStart : obsEnd;

    let paths = '';
    if (eraEnd > 1) {
      const pEra = days.slice(0, eraEnd + 1).map((d, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(d.tMean).toFixed(1)}`).join(' ');
      paths += `<path d="${pEra}" fill="none" stroke="#0f5c52" stroke-width="2.3"/>`;
    }
    if (recStart >= 0 && obsEnd > recStart) {
      const startIdx = Math.max(0, recStart - 1);
      const pRec = days.slice(startIdx, obsEnd).map((d, k) => `${k ? 'L' : 'M'}${x(startIdx + k).toFixed(1)},${y(d.tMean).toFixed(1)}`).join(' ');
      paths += `<path d="${pRec}" fill="none" stroke="#0ca678" stroke-width="2.2"/>`;
      for (let i = recStart; i < obsEnd; i++) {
        paths += `<circle cx="${x(i).toFixed(1)}" cy="${y(days[i].tMean).toFixed(1)}" r="3" fill="#0ca678"/>`;
      }
    }
    if (fcStart >= 0) {
      const startIdx = Math.max(0, fcStart - 1);
      const pFc = days.slice(startIdx).map((d, k) => `${k ? 'L' : 'M'}${x(startIdx + k).toFixed(1)},${y(d.tMean).toFixed(1)}`).join(' ');
      paths += `<path d="${pFc}" fill="none" stroke="#c27716" stroke-width="2.2" stroke-dasharray="5 4"/>`;
    }

    let xLabels = '';
    const step = Math.max(1, Math.floor(days.length / 8));
    for (let i = 0; i < days.length; i += step) {
      xLabels += `<text x="${x(i).toFixed(1)}" y="${H - 14}" text-anchor="middle" font-size="11" fill="#5b6e69">${days[i].d.slice(5)}</text>`;
    }
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(station.name)}逐日气温实况与14天预报曲线">${grid}${shade}${paths}${xLabels}</svg>`;
  }

  function renderMonthlyDegreeDaysSvg(station) {
    const months = (station.monthly || []).slice(-24);
    if (!months.length) return '';
    const W = 760, H = 210, L = 44, R = 740, T = 18, B = 174;
    const maxVal = Math.max(20, ...months.map(m => Math.max(m.cdd26 || 0, m.hdd18 || 0)));
    const bw = (R - L) / months.length;
    const y = v => B - (B - T) * v / maxVal;

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = Math.round(maxVal * k / 4);
      const yy = y(val).toFixed(1);
      grid += `<line x1="${L}" y1="${yy}" x2="${R}" y2="${yy}" stroke="#e6e9e7"/>` +
              `<text x="${L - 6}" y="${Number(yy) + 4}" text-anchor="end" font-size="11" fill="#5b6e69">${val}</text>`;
    }
    let bars = '', labels = '';
    months.forEach((m, i) => {
      const cx = L + i * bw;
      const wHalf = Math.max(3, bw * 0.34);
      const hCdd = (B - y(m.cdd26 || 0)).toFixed(1);
      const hHdd = (B - y(m.hdd18 || 0)).toFixed(1);
      if (m.cdd26 > 0) bars += `<rect x="${(cx + bw * 0.14).toFixed(1)}" y="${y(m.cdd26).toFixed(1)}" width="${wHalf.toFixed(1)}" height="${hCdd}" fill="#d96b27" rx="1.5"/>`;
      if (m.hdd18 > 0) bars += `<rect x="${(cx + bw * 0.52).toFixed(1)}" y="${y(m.hdd18).toFixed(1)}" width="${wHalf.toFixed(1)}" height="${hHdd}" fill="#2b72b8" rx="1.5"/>`;
      if (i % 3 === 0 || i === months.length - 1) {
        labels += `<text x="${(cx + bw * 0.5).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10.5" fill="#5b6e69">${m.ym}</text>`;
      }
    });
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(station.name)}近24个月降温度日数与采暖度日数对比">${grid}${bars}${labels}</svg>`;
  }

  function renderMultiLineSvg(seriesList, opts = {}) {
    const valid = seriesList.filter(s => s.points && s.points.length >= 2);
    if (!valid.length) return '<p>正在加载序列数据…</p>';
    const W = 760, H = 225, L = 52, R = 740, T = 20, B = 188;
    const allDates = [...new Set(valid.flatMap(s => s.points.map(p => p.d)))].sort();
    const tailDates = allDates.slice(-(opts.maxPoints || 180));
    const startMs = Date.parse(tailDates[0]), endMs = Date.parse(tailDates.at(-1));
    const trimmed = valid.map(s => ({...s, pts: s.points.filter(p => p.d >= tailDates[0])})).filter(s => s.pts.length >= 2);
    const allVals = trimmed.flatMap(s => s.pts.map(p => p.v));
    if (opts.thresholds) allVals.push(...opts.thresholds.map(t => t.value));
    const lo = Math.min(...allVals) * (Math.min(...allVals) >= 0 ? 0.92 : 1.08);
    const hi = Math.max(...allVals) * 1.06;

    const x = d => endMs === startMs ? (L + R) / 2 : L + (R - L) * (Date.parse(d) - startMs) / (endMs - startMs);
    const y = v => B - (B - T) * (v - lo) / (hi - lo || 1);

    let grid = '';
    for (let k = 0; k <= 4; k++) {
      const val = lo + (hi - lo) * k / 4;
      const yy = y(val).toFixed(1);
      grid += `<line x1="${L}" y1="${yy}" x2="${R}" y2="${yy}" stroke="#e6e9e7"/>` +
              `<text x="${L - 6}" y="${Number(yy) + 4}" text-anchor="end" font-size="11" fill="#5b6e69">${fmt(val, Math.abs(hi) >= 100 ? 0 : 1)}</text>`;
    }
    for (const th of (opts.thresholds || [])) {
      if (th.value >= lo && th.value <= hi) {
        const yy = y(th.value).toFixed(1);
        grid += `<line x1="${L}" y1="${yy}" x2="${R}" y2="${yy}" stroke="${th.color}" stroke-dasharray="4 3" stroke-width="1.2"/>` +
                `<text x="${R - 4}" y="${(Number(yy) - 4).toFixed(1)}" text-anchor="end" font-size="10.5" fill="${th.color}">${esc(th.label)}</text>`;
      }
    }
    let lines = '';
    for (const s of trimmed) {
      const dPath = s.pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.d).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
      lines += `<path d="${dPath}" fill="none" stroke="${s.color}" stroke-width="2"/>`;
      const last = s.pts.at(-1);
      lines += `<circle cx="${x(last.d).toFixed(1)}" cy="${y(last.v).toFixed(1)}" r="2.8" fill="${s.color}"/>`;
    }
    const midDate = tailDates[Math.floor(tailDates.length / 2)];
    const xAxis = `<text x="${L}" y="${H - 12}" font-size="11" fill="#5b6e69">${tailDates[0]}</text>` +
                  `<text x="${((L + R) / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="11" fill="#5b6e69">${midDate}</text>` +
                  `<text x="${R}" y="${H - 12}" text-anchor="end" font-size="11" fill="#5b6e69">${tailDates.at(-1)}</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(opts.title || '历史序列对比图')}">${grid}${lines}${xAxis}</svg>`;
  }

  function isFullMonth(m) {
    // The source's partial flag alone misses months with 27–30 observations.
    if (!m || m.partial || !/^\d{4}-(0[1-9]|1[0-2])$/.test(m.ym)) return false;
    const [year, month] = m.ym.split('-').map(Number);
    return m.days === new Date(Date.UTC(year, month, 0)).getUTCDate();
  }

  function basinRow(b, baseline) {
    const months = b.monthly || [];
    const full = [...months].reverse().find(isFullMonth);
    const latest = months.at(-1);
    const partial = latest && !isFullMonth(latest) && latest.days > 0 ? latest : null;
    const reference = String(b.climatologyBaseline || baseline || '').match(/\d{4}-\d{4}/)?.[0];
    const rain = mm => Number.isFinite(mm) && mm >= 0 ? fmt(mm, 1) : '—';
    const anomaly = reference && rain(full?.precipMm) !== '—' && Number.isFinite(full?.precipAnomPct)
      ? signed(full.precipAnomPct) + '%' : '—';
    return `<tr>
      <td><strong>${esc(b.name)}</strong></td>
      <td>${esc(b.province)}</td>
      <td>${esc(full?.ym || '—')}</td>
      <td class="num">${rain(full?.precipMm)}</td>
      <td class="num">${anomaly}</td>
      <td>${reference ? reference.replace('-', '—') + '年同月均值' : '待核'}</td>
      <td class="num">${partial ? `${rain(partial.precipMm)}（${esc(partial.ym)}，已统计${esc(partial.days)}天）` : '—'}</td>
      <td class="num">${rain(b.forecast14dSummary?.sumPrecipMm)}</td>
    </tr>`;
  }

  async function renderWeatherTab(box) {
    box.innerHTML = '<p class="s1-notice">正在读取 Open-Meteo 气温、降水与度日数序列…</p>';
    let wx;
    try { wx = await loadWeather(); } catch {
      box.innerHTML = '<p class="s1-notice is-guard">气象数据包加载失败，请稍后刷新重试。</p>';
      return;
    }
    const stations = wx.stations || [];
    const south = stations.filter(s => s.group === 'south_load');
    const basins = stations.filter(s => s.group === 'hydro_basin');
    let curId = south[0]?.id || stations[0]?.id;

    function draw() {
      const st = stations.find(s => s.id === curId) || stations[0];
      const fc = st.forecast14dSummary || {};
      const alertCls = fc.alertTag && fc.alertTag !== '气温平稳' ? 'is-warn' : 'is-ok';
      box.innerHTML = `
        <div class="s1-notice">
          <strong>气象数据（基准日 ${esc(wx.referenceDate || wx.referenceToday || '待核')}，历史数据截至 ${esc(st.latestObsDate || '待核')}）</strong>：
          <b>ERA5 历史再分析（T−6 日及以前，深色实线）</b>、<b>近期同化实况（近 5 日，圆点实线）</b> 与
          <b>未来 14 天预报（虚线阴影区，仅供短期保供压力预判，不混入历史实绩）</b>。
          <a class="s1-btn" style="margin-left:0.5rem" download href="./data/weather/monthly-degree-days.csv">下载 14 站月度度日数与降水距平 CSV ↓</a>
        </div>
        <div class="s1-kpi-grid">
          ${south.map(s => {
            const f = s.forecast14dSummary || {};
            const cls = f.alertTag && f.alertTag !== '气温平稳' ? 'is-warn' : 'is-ok';
            const lastM = (s.monthly || []).at(-1) || {};
            return `<div class="s1-kpi">
              <div class="s1-kpi-head"><span>${esc(s.province)} · ${esc(s.name)}</span><span class="s1-tag ${cls}">${esc(f.alertTag || '平稳')}</span></div>
              <div class="s1-kpi-val">${fmt(s.latestObsTemp, 1)}<small>℃（${esc((s.latestObsDate || '').slice(5))}实况）</small></div>
              <div class="s1-kpi-sub">未来14天 ${fmt(f.minTemp, 1)}~${fmt(f.maxTemp, 1)}℃ · 累计 HDD18 ${fmt(f.sumHdd18, 0)} / CDD26 ${fmt(f.sumCdd26, 0)} · 当月气温距平 ${signed(lastM.tAnom, 1)}℃</div>
            </div>`;
          }).join('')}
        </div>
        <section class="s1-card">
          <div class="s1-card-head">
            <div>
              <h2>负荷中心与水电流域三段式逐日气温及月度冷暖度日数</h2>
              <p>${esc(st.province)} · ${esc(st.name)}（${esc(st.group === 'hydro_basin' ? '流域控制区气象代表点' : st.role)}）— 未来 14 天最高 ${fmt(fc.maxTemp, 1)}℃ / 最低 ${fmt(fc.minTemp, 1)}℃，预计累计降水 ${Number.isFinite(fc.sumPrecipMm) ? fmt(fc.sumPrecipMm, 1) : '—'} mm</p>
            </div>
            <div class="s1-controls">
              <label>选择代表站
                <select id="s1-wx-station">
                  ${stations.map(s => `<option value="${esc(s.id)}" ${s.id === st.id ? 'selected' : ''}>${esc(s.name)}（${esc(s.province)}）</option>`).join('')}
                </select>
              </label>
            </div>
          </div>
          <div class="s1-legend">
            <span><i class="s1-swatch" style="background:#0f5c52"></i>ERA5 历史再分析</span>
            <span><i class="s1-swatch" style="background:#0ca678"></i>近5日同化实况</span>
            <span><i class="s1-swatch is-dashed"></i>未来14天预报</span>
            <span><i class="s1-swatch" style="background:#d96b27;height:8px"></i>月度降温度日 CDD26</span>
            <span><i class="s1-swatch" style="background:#2b72b8;height:8px"></i>月度采暖度日 HDD18</span>
          </div>
          <div class="s1-svg-wrap">${renderDailyWeatherSvg(st)}</div>
          <div class="s1-svg-wrap">${renderMonthlyDegreeDaysSvg(st)}</div>
        </section>
        <section class="s1-card">
          <div class="s1-card-head">
            <div>
              <h3>四大水电流域控制区代表点降水</h3>
              <p>代表点降水不是流域面雨量或入库流量，不能据此判断来水丰枯和水电顶峰能力。后者需另核入库流量、水库蓄能及调度计划。</p>
              <p>仅完整自然月列示降水距平。非整月只列已统计天数和累计降水量；原始 CSV 中不足 25 天的降水距平按 30 天折算，不作整月比较。</p>
            </div>
          </div>
          <div class="s1-table-wrap">
            <table class="s1-table">
              <thead><tr><th>控制区代表点</th><th>关联省份</th><th>最新完整月</th><th class="num">完整月降水量(mm)</th><th class="num">完整月降水距平</th><th>比较基期</th><th class="num">非整月累计降水(mm)</th><th class="num">未来14天预报降水(mm)</th></tr></thead>
              <tbody>${basins.map(b => basinRow(b, wx.climatologyBaseline)).join('')}</tbody>
            </table>
          </div>
        </section>`;
      box.querySelector('#s1-wx-station')?.addEventListener('change', e => { curId = e.target.value; draw(); });
    }
    draw();
  }

  async function renderCoalLngTab(box) {
    box.innerHTML = '<p class="s1-notice">正在读取存量 Wind 历史序列（电煤日耗、库存可用天数、海运运价与广东三大接收站 LNG 挂牌价）…</p>';
    const specs = [
      {code: 'H6006939', label: '南方电厂电煤库存可用天数', unit: '天', color: '#0b7d70', group: 'days'},
      {code: 'V8733006', label: '全国统调电厂库存可用天数', unit: '天', color: '#3f6e9e', group: 'days'},
      {code: 'C2918730', label: '全国重点电厂库存可用天数', unit: '天', color: '#8a6aa8', group: 'days'},
      {code: 'L9611498', label: '南方电厂煤炭日耗量', unit: '万吨', color: '#b45309', group: 'burn'},
      {code: 'R2382712', label: '南方电厂煤炭库存量', unit: '万吨', color: '#2f6f5e', group: 'burn'},
      {code: 'S5125196', label: '海运煤炭运价 OCFI：秦皇岛—广州(5-6万DWT)', unit: '元/吨', color: '#b0503f', group: 'freight'},
      {code: 'S5103725', label: '秦皇岛港煤炭库存量', unit: '万吨', color: '#3b6e8c', group: 'port'},
      {code: 'S5134683', label: '广州港新沙港煤炭库存量', unit: '万吨', color: '#0ca678', group: 'port'},
      {code: 'D3220808', label: '国家管网北海接收站 LNG 挂牌价(供粤)', unit: '元/吨', color: '#0b7d70', group: 'lng'},
      {code: 'Z8339324', label: '国家管网粤东接收站 LNG 挂牌价(供粤)', unit: '元/吨', color: '#c27716', group: 'lng'},
      {code: 'U1604698', label: '中海油珠海接收站 LNG 挂牌价(供粤)', unit: '元/吨', color: '#2b72b8', group: 'lng'},
      {code: 'S5122457', label: '广州 LNG 市场到货价', unit: '元/吨', color: '#9c36b5', group: 'lng'},
    ];
    const loaded = await Promise.all(specs.map(async s => {
      try { return {...s, points: await loadSeriesPoints(s.code)}; }
      catch { return {...s, points: []}; }
    }));
    const byCode = Object.fromEntries(loaded.map(s => [s.code, s]));
    const southDays = byCode.H6006939?.points.at(-1);
    const natDays = byCode.V8733006?.points.at(-1);
    const ocfi = byCode.S5125196?.points.at(-1);
    const zhLng = byCode.U1604698?.points.at(-1) || byCode.S5122457?.points.at(-1);
    // Estimate marginal 9F gas power fuel cost (~7100 kWh per tonne LNG)
    const gasKwhCost = zhLng ? (zhLng.v / 7100) : null;
    const dayTag = (southDays?.v ?? 20) < 12 ? ['is-alert', '低于12天警戒线'] : (southDays?.v ?? 20) < 15 ? ['is-warn', '12—15天关注区'] : ['is-ok', '库存安全垫充足'];

    box.innerHTML = `
      <div class="s1-kpi-grid">
        <div class="s1-kpi">
          <div class="s1-kpi-head"><span>南方电厂库存可用天数</span><span class="s1-tag ${dayTag[0]}">${dayTag[1]}</span></div>
          <div class="s1-kpi-val">${fmt(southDays?.v, 1)}<small>天</small></div>
          <div class="s1-kpi-sub">截至 ${esc(southDays?.d || '—')} · 统调电厂 ${fmt(natDays?.v, 1)} 天（<a href="#series/H6006939">H6006939</a>）</div>
        </div>
        <div class="s1-kpi">
          <div class="s1-kpi-head"><span>南方样本电厂日耗与存煤</span><span class="s1-tag is-neutral">周度实绩</span></div>
          <div class="s1-kpi-val">${fmt(byCode.L9611498?.points.at(-1)?.v, 1)}<small>万吨/日</small></div>
          <div class="s1-kpi-sub">同期存煤总量 ${fmt(byCode.R2382712?.points.at(-1)?.v, 0)} 万吨（<a href="#series/L9611498">L9611498</a>）</div>
        </div>
        <div class="s1-kpi">
          <div class="s1-kpi-head"><span>秦皇岛—广州海运煤运价</span><span class="s1-tag is-neutral">OCFI 日度</span></div>
          <div class="s1-kpi-val">${fmt(ocfi?.v, 1)}<small>元/吨</small></div>
          <div class="s1-kpi-sub">截至 ${esc(ocfi?.d || '—')} · 秦港存煤 ${fmt(byCode.S5103725?.points.at(-1)?.v, 0)} 万吨（<a href="#series/S5125196">S5125196</a>）</div>
        </div>
        <div class="s1-kpi">
          <div class="s1-kpi-head"><span>供粤接收站 LNG 挂牌价</span><span class="s1-tag ${gasKwhCost && gasKwhCost > 0.65 ? 'is-warn' : 'is-ok'}">折气电燃料 ${fmt(gasKwhCost, 2)} 元/度</span></div>
          <div class="s1-kpi-val">${fmt(zhLng?.v, 0)}<small>元/吨</small></div>
          <div class="s1-kpi-sub">截至 ${esc(zhLng?.d || '—')} · 按 9F 机组约 7100 度/吨 LNG 折算（<a href="#series/U1604698">U1604698</a>）</div>
        </div>
      </div>

      <section class="s1-card">
        <div class="s1-card-head">
          <div>
            <h2>电厂电煤库存可用天数联动监测（南方电厂 / 全国统调 / 重点电厂）</h2>
            <p>直接读取站内 <code>data/lab-series</code> 实测周度序列，标示 15 天保供关注线与 12 天紧平衡警戒线。</p>
          </div>
          <a class="s1-btn" href="#series/H6006939">在序列库查看原表与下载 CSV ↗</a>
        </div>
        <div class="s1-legend">
          ${loaded.filter(s => s.group === 'days').map(s => `<span><i class="s1-swatch" style="background:${s.color}"></i>${esc(s.label)}（最新 ${fmt(s.points.at(-1)?.v, 1)} 天）</span>`).join('')}
        </div>
        <div class="s1-svg-wrap">${renderMultiLineSvg(loaded.filter(s => s.group === 'days'), {
          maxPoints: 220,
          thresholds: [{value: 15, label: '15天关注线', color: '#d97706'}, {value: 12, label: '12天警戒线', color: '#dc2626'}],
        })}</div>
      </section>

      <div class="s1-grid-2">
        <section class="s1-card">
          <div class="s1-card-head">
            <div>
              <h3>供粤三大 LNG 接收站挂牌价与广州到货价（元/吨）</h3>
              <p>北海、粤东、珠海接收站挂牌出站价与广州市场价日度走势对比。</p>
            </div>
            <a class="s1-btn" href="#tools/fuel">进入煤气燃料比价测算 ↗</a>
          </div>
          <div class="s1-legend">
            ${loaded.filter(s => s.group === 'lng').map(s => `<span><i class="s1-swatch" style="background:${s.color}"></i>${esc(s.label.replace(' LNG 挂牌价(供粤)',''))}</span>`).join('')}
          </div>
          <div class="s1-svg-wrap">${renderMultiLineSvg(loaded.filter(s => s.group === 'lng'), {maxPoints: 260})}</div>
        </section>

        <section class="s1-card">
          <div class="s1-card-head">
            <div>
              <h3>秦皇岛—广州海运煤运价（元/吨）与北方/华南港口库存</h3>
              <p>监测北煤南运航线运力成本波动对华南火电补库的影响。</p>
            </div>
            <a class="s1-btn" href="#series/S5125196">下载运价序列 CSV ↗</a>
          </div>
          <div class="s1-legend">
            <span><i class="s1-swatch" style="background:#b0503f"></i>秦广线海运运价 OCFI（元/吨）</span>
          </div>
          <div class="s1-svg-wrap">${renderMultiLineSvg([byCode.S5125196], {maxPoints: 300})}</div>
        </section>
      </div>`;
  }

  async function renderSouthEconTab(box) {
    const PROV_MAP = {
      GD: {name: '广东', gdpYoy: 'M0048824', indVa: 'M0004462', genTot: 'S0029446', thermal: 'S0075744', hydro: 'S0075867', wind: 'S0253062', solar: 'S0253155', nuclear: 'S0081101', pvCap: 'S5150423'},
      GX: {name: '广西', gdpYoy: 'M0048862', indVa: 'M0004465', genTot: 'S0029453', thermal: 'S0075745', hydro: 'S0075868', wind: 'S0253063', solar: 'S0253156', nuclear: 'S0248463', pvCap: 'S5150424'},
      YN: {name: '云南', gdpYoy: 'M0049130', indVa: 'M0004480', genTot: 'S0029488', thermal: 'S0075750', hydro: 'S0075873', wind: 'S0253068', solar: 'S0253161', nuclear: '', pvCap: 'S5150429'},
      GZ: {name: '贵州', gdpYoy: 'M0048884', indVa: 'M0004477', genTot: 'S0029481', thermal: 'S0075749', hydro: 'S0075872', wind: 'S0253067', solar: 'S0253160', nuclear: '', pvCap: 'S5150428'},
      HI: {name: '海南', gdpYoy: 'M0048903', indVa: 'M0004468', genTot: 'S0029460', thermal: 'S0075746', hydro: 'S0075869', wind: 'S0253064', solar: 'S0253157', nuclear: 'S0248464', pvCap: 'S5150425'},
    };
    let cur = 'GD';

    async function draw() {
      box.innerHTML = '<p class="s1-notice">正在汇总南方五省区 GDP、规上工业增加值与分电源发电实测序列…</p>';
      const summaryRows = await Promise.all(Object.entries(PROV_MAP).map(async ([k, cfg]) => {
        const [gdp, ind, gen, pv, hy, th] = await Promise.all([
          loadSeriesPoints(cfg.gdpYoy).catch(() => []),
          loadSeriesPoints(cfg.indVa).catch(() => []),
          loadSeriesPoints(cfg.genTot).catch(() => []),
          loadSeriesPoints(cfg.pvCap).catch(() => []),
          loadSeriesPoints(cfg.hydro).catch(() => []),
          loadSeriesPoints(cfg.thermal).catch(() => []),
        ]);
        return {key: k, cfg, gdp, ind, gen, pv, hy, th};
      }));

      const active = summaryRows.find(r => r.key === cur) || summaryRows[0];
      // Convert 万千瓦时 -> 亿千瓦时 (/10000) for sub-generation comparison
      const scaleYi = pts => pts.map(p => ({d: p.d, v: p.v / 10000}));
      const [wPts, sPts, nPts] = await Promise.all([
        active.cfg.wind ? loadSeriesPoints(active.cfg.wind).then(scaleYi).catch(() => []) : Promise.resolve([]),
        active.cfg.solar ? loadSeriesPoints(active.cfg.solar).then(scaleYi).catch(() => []) : Promise.resolve([]),
        active.cfg.nuclear ? loadSeriesPoints(active.cfg.nuclear).then(scaleYi).catch(() => []) : Promise.resolve([]),
      ]);

      box.innerHTML = `
        <section class="s1-card">
          <div class="s1-card-head">
            <div>
              <h2>南方五省区宏观经济与分电源月度发电实绩总览（盘活存量 180 条序列）</h2>
              <p>汇总五省区最新季度 GDP 累计同比、规上工业增加值当月同比、规上总发电量及太阳能发电累计装机。</p>
            </div>
          </div>
          <div class="s1-table-wrap">
            <table class="s1-table">
              <thead><tr><th>省区</th><th class="num">GDP累计同比(%)</th><th class="num">规上工业增加值当月同比(%)</th><th class="num">最新当月规上发电量(亿kWh)</th><th class="num">水电当月(亿kWh)</th><th class="num">火电当月(亿kWh)</th><th class="num">光伏累计装机(万kW)</th><th>序列钻取</th></tr></thead>
              <tbody>
                ${summaryRows.map(r => {
                  const gLast = r.gdp.at(-1), iLast = r.ind.at(-1), totLast = r.gen.at(-1);
                  const hyLast = r.hy.at(-1), thLast = r.th.at(-1), pvLast = r.pv.at(-1);
                  return `<tr>
                    <td><strong>${esc(r.cfg.name)}</strong></td>
                    <td class="num">${signed(gLast?.v, 1)}% <small>(${esc((gLast?.d || '').slice(0, 7))})</small></td>
                    <td class="num">${signed(iLast?.v, 1)}% <small>(${esc((iLast?.d || '').slice(0, 7))})</small></td>
                    <td class="num">${fmt(totLast?.v, 1)} <small>(${esc((totLast?.d || '').slice(0, 7))})</small></td>
                    <td class="num">${hyLast ? fmt(hyLast.v / 10000, 1) : '—'}</td>
                    <td class="num">${thLast ? fmt(thLast.v / 10000, 1) : '—'}</td>
                    <td class="num">${fmt(pvLast?.v, 0)}</td>
                    <td><a href="#series/${esc(r.cfg.genTot)}">原表 ↗</a></td>
                  </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </section>

        <section class="s1-card">
          <div class="s1-card-head">
            <div>
              <h3>${esc(active.cfg.name)}：规上工业增加值当月同比（%）与分电源月度发电量（亿千瓦时）</h3>
              <p>注意口径边界：统计局月度分电源发电量为规模以上工业企业口径（详见“统计口径说明”页签）。</p>
            </div>
            <div class="s1-controls">
              <label>切换省区
                <select id="s1-prov-sel">
                  ${summaryRows.map(r => `<option value="${r.key}" ${r.key === cur ? 'selected' : ''}>${esc(r.cfg.name)}</option>`).join('')}
                </select>
              </label>
            </div>
          </div>
          <div class="s1-legend">
            <span><i class="s1-swatch" style="background:#b0503f"></i>火电</span>
            <span><i class="s1-swatch" style="background:#1c7ed6"></i>水电</span>
            <span><i class="s1-swatch" style="background:#0ca678"></i>风电</span>
            <span><i class="s1-swatch" style="background:#d97706"></i>太阳能</span>
            ${nPts.length ? '<span><i class="s1-swatch" style="background:#7048e8"></i>核能</span>' : ''}
          </div>
          <div class="s1-svg-wrap">${renderMultiLineSvg([
            {label: '火电', color: '#b0503f', points: scaleYi(active.th)},
            {label: '水电', color: '#1c7ed6', points: scaleYi(active.hy)},
            {label: '风电', color: '#0ca678', points: wPts},
            {label: '太阳能', color: '#d97706', points: sPts},
            ...(nPts.length ? [{label: '核能', color: '#7048e8', points: nPts}] : []),
          ], {maxPoints: 96})}</div>
        </section>`;
      box.querySelector('#s1-prov-sel')?.addEventListener('change', e => { cur = e.target.value; draw(); });
    }
    draw();
  }

  async function renderGlossaryTab(box) {
    box.innerHTML = '<p class="s1-notice">正在读取《常用能源电力与宏观统计口径说明》…</p>';
    let gl;
    try { gl = await loadGlossary(); } catch {
      box.innerHTML = '<p class="s1-notice is-guard">统计口径说明加载失败。</p>';
      return;
    }
    const items = gl.entries || [];
    const cats = [...new Set(items.map(x => x.category))];
    let curCat = '', kw = '';

    function draw() {
      const q = kw.trim().toLowerCase();
      const hits = items.filter(x => (!curCat || x.category === curCat) &&
        (!q || [x.term, x.category, x.definition, x.typicalGap, x.usageRule].join(' ').toLowerCase().includes(q)));
      box.innerHTML = `
        <div class="s1-card">
          <div class="s1-card-head">
            <div>
              <h2>常用能源电力与宏观统计口径说明（共 ${items.length} 组核心易混口径）</h2>
              <p>厘清全社会用电与规上发电、网供负荷与全口径负荷、南网与准国网对标、流域控制区代表点降水及电煤可用天数等统计边界。</p>
            </div>
            <div class="s1-controls">
              <label>类别
                <select id="s1-gl-cat">
                  <option value="">全部类别</option>
                  ${cats.map(c => `<option value="${esc(c)}" ${c === curCat ? 'selected' : ''}>${esc(c)}</option>`).join('')}
                </select>
              </label>
              <input id="s1-gl-q" type="search" value="${esc(kw)}" placeholder="检索口径关键词，如 网供负荷、蒙西、PUE…">
            </div>
          </div>
          <div class="s1-list">
            ${hits.map(x => `<article class="s1-item">
              <div class="s1-item-top"><span class="s1-tag is-neutral">${esc(x.category)}</span><span>编码：${esc(x.id)}</span></div>
              <h3>${esc(x.term)}</h3>
              <p><strong>口径定义：</strong>${esc(x.definition)}</p>
              <p><strong>常见差异量级：</strong>${esc(x.typicalGap)}</p>
              <div class="s1-quote"><strong>研究使用规范：</strong>${esc(x.usageRule)}</div>
            </article>`).join('') || '<p>无匹配条目。</p>'}
          </div>
        </div>`;
      box.querySelector('#s1-gl-cat')?.addEventListener('change', e => { curCat = e.target.value; draw(); });
      box.querySelector('#s1-gl-q')?.addEventListener('input', e => { kw = e.target.value; draw(); });
    }
    draw();
  }

  function render(mount, focus) {
    const validTabs = ['weather', 'coal-lng', 'south-econ', 'glossary'];
    let tab = validTabs.includes(focus) ? focus : 'weather';
    mount.innerHTML = `
      <div class="s1-wrap">
        <div class="s1-tabs" role="tablist" aria-label="气象与保供监测分栏">
          <button type="button" data-s1-tab="weather" aria-pressed="${tab === 'weather'}">气温、降水与度日数（Open-Meteo）</button>
          <button type="button" data-s1-tab="coal-lng" aria-pressed="${tab === 'coal-lng'}">电煤库存运价与广东 LNG 挂牌价</button>
          <button type="button" data-s1-tab="south-econ" aria-pressed="${tab === 'south-econ'}">南方五省经济与分电源实绩</button>
          <button type="button" data-s1-tab="glossary" aria-pressed="${tab === 'glossary'}">常用统计口径说明（12组）</button>
        </div>
        <div id="s1-tab-body"></div>
      </div>`;
    const body = mount.querySelector('#s1-tab-body');
    const switchTab = next => {
      tab = next;
      mount.querySelectorAll('[data-s1-tab]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.s1Tab === tab)));
      if (tab === 'weather') renderWeatherTab(body);
      else if (tab === 'coal-lng') renderCoalLngTab(body);
      else if (tab === 'south-econ') renderSouthEconTab(body);
      else renderGlossaryTab(body);
    };
    mount.querySelector('.s1-tabs').addEventListener('click', e => {
      const b = e.target.closest('[data-s1-tab]');
      if (b) switchTab(b.dataset.s1Tab);
    });
    switchTab(tab);
  }

  window.LabSupplyMonitor = {render, loadWeather, loadGlossary};
})();
