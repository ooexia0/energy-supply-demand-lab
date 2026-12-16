/* Batch 7 — Five Interconnected Advanced Quantitative Workbenches:
 *   1. #tools/econ-coupling      “电力—经济”双向耦合预测与景气反演工作台 (Forward IO+Elasticity + Supply Cap Feedback + Reverse Power-to-GDP Scenario Comparison)
 *   2. #tools/leap-forecast      LEAP 终端多部门能源需求与新电气化推演台 (SEI LEAP 4-Sector Bottom-Up Activity × Intensity × Electrification Tree 2025-2040)
 *   3. #tools/flex-demand        新型柔性负荷聚合与需求侧削峰填谷测算台 (EV/V2G + AIDC Batch + Commercial HVAC + Industrial Potline Peak Shaving & Top-50h Economics)
 *   4. #tools/green-power-carbon 产业“电—碳—算—氢”协同与绿电消纳核算台 (Scenario comparison, no inferred transfers or hourly matching)
 *   5. #tools/model-ensemble     多模型预测交叉对账与工具链总控台 (Top-Down Coupling × Dual-Peak Dedup × Bottom-Up LEAP × 19 Official Five-Year Plans Reconciliation)
 * Zero-retention browser RAM architecture: cross-tool parameter bus lives purely in window.LabToolBus (no localStorage / sessionStorage / indexedDB).
 */
(() => {
  'use strict';

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const fmt = (n, d = 1) => Number.isFinite(Number(n)) ? Number(n).toLocaleString('zh-CN', {minimumFractionDigits: d, maximumFractionDigits: d}) : '—';
  const signed = (n, d = 1) => Number.isFinite(Number(n)) ? ((Number(n) >= 0 ? '+' : '') + fmt(n, d)) : '—';
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const cache = new Map();
  async function loadJson(url) {
    if (cache.has(url)) return cache.get(url);
    const p = fetch(url).then(r => {
      if (!r.ok) throw new Error('HTTP ' + r.status + ' on ' + url);
      return r.json();
    });
    cache.set(url, p);
    return p;
  }

  function downloadCSV(filename, headers, rows) {
    const escCell = v => {
      const s = String(v ?? '');
      return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const csv = '\ufeff' + [headers.map(escCell).join(','), ...rows.map(r => r.map(escCell).join(','))].join('\r\n');
    const blob = new Blob([csv], {type: 'text/csv;charset=utf-8;'});
    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
  }

  function bus() {
    if (!window.LabToolBus) {
      const store = {};
      window.LabToolBus = {
        publish(key, payload) { store[key] = Object.assign({}, payload, {updatedAt: new Date().toLocaleTimeString('zh-CN', {hour12: false})}); },
        get(key) { return store[key] || null; },
        all() { return Object.assign({}, store); },
        clear() { Object.keys(store).forEach(k => delete store[k]); }
      };
    }
    return window.LabToolBus;
  }

  function bindById(root, id, ev, fn) {
    const el = root.querySelector('#' + id);
    if (el) el.addEventListener(ev, fn);
  }

  function synergyBarHtml(title, desc, chipsHtml, actionsHtml, noticeText) {
    return '<div class="s2-privacy-bar" style="background:#FAF9F5;border-color:#E5DFD3;border-left:4px solid #C96442">' +
      '<div>' +
        '<strong style="color:#1F1E1B">' + esc(title) + '：</strong>' +
        '<span style="color:#4A463F">' + desc + '</span>' +
        (chipsHtml ? '<div style="display:flex;flex-wrap:wrap;gap:0.45rem;margin-top:0.45rem">' + chipsHtml + '</div>' : '') +
        (noticeText ? '<div style="margin-top:0.4rem;font-size:0.82rem;color:#0D6E5E;font-weight:600">' + esc(noticeText) + '</div>' : '') +
      '</div>' +
      (actionsHtml ? '<div class="s2-privacy-actions">' + actionsHtml + '</div>' : '') +
    '</div>';
  }

  function linkChip(href, label) {
    return '<a href="' + esc(href) + '" style="display:inline-flex;align-items:center;gap:0.25rem;padding:0.22rem 0.6rem;border-radius:999px;background:#FFFFFF;border:1px solid #D8D2C5;color:#1F1E1B;font-size:0.8rem;font-weight:600;text-decoration:none">' + esc(label) + ' ↗</a>';
  }

  /* =========================================================================
   * 1. #tools/econ-coupling — “电力—经济”双向耦合预测与景气反演工作台
   * ========================================================================= */
  async function econCoupling(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 10 省区不变价产电基准库、16 部门投入产出矩阵与高频电力看经济监测表…</p>';
    const [psb, ioData, pem] = await Promise.all([
      loadJson('./data/ingest/provincial-sector-benchmarks.json'),
      loadJson('./data/ingest/china-io-power-linkage-2020.json'),
      loadJson('./data/econ/power-economy-monitor.json')
    ]);

    const regions = psb.regions || [];
    const ioSectors = ioData.sectors || [];
    const pemPeriods = pem?.monthlyMainTable?.periods || [];
    const latestPem = pemPeriods.find(p => p.periodId === pem.latestMatchedMonth && p.periodType === 'monthly');
    const targetYm = /^\d{4}-(0[1-9]|1[0-2])$/.test(latestPem?.periodId) ? latestPem.periodId : null;
    // weatherNorm uses administrative codes, whereas the sector model uses HI, GD, etc.
    const weatherCodes = {'44':'GD', '46':'HI', '45':'GX', '53':'YN', '52':'GZ', '32':'JS', '33':'ZJ', '37':'SD'};

    const state = {
      mode: 'forward', // 'forward' | 'reverse'
      regionCode: 'CN',
      gdpCagr: 4.9,
      heDeltaPp: -1.8,
      eqDeltaPp: 2.8,
      tertDeltaPp: 0.9,
      resElecCagr: 4.6,
      intDriftPct: -0.15,
      ioSectorIdx: 11, // C39 计算机通信电子
      ioShockYiYuan: 1500,
      ioHorizonMode: 'long', // 'long' | 'short'
      supplyCapCagr: 6.5,
      capRule: 'value_priority', // 'value_priority' | 'pro_rata'
      // Reverse mode ("电力看经济" Nowcasting)
      revTotalElecYoY: 5.1,
      importedYm: null,
      revHeElecYoY: 2.1,
      revEqElecYoY: 9.4,
      revTertElecYoY: 7.6,
      revBtmPvOffsetPp: 0.35,
      notice: ''
    };

    function calibrateRegion(reg) {
      const y20 = reg.years['2020'];
      const y24 = reg.years['2024'];
      const y25 = reg.years['2025'];
      const gdp20 = y20.sectors.reduce((s, x) => s + x.gdpYi, 0);
      const gdp24 = y24.sectors.reduce((s, x) => s + x.gdpYi, 0);
      const gdp25 = y25.sectors.reduce((s, x) => s + x.gdpYi, 0);
      const elec20 = y20.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y20.residentialElecYiKwh;
      const elec24 = y24.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y24.residentialElecYiKwh;
      const elec25 = y25.sectors.reduce((s, x) => s + x.elecYiKwh, 0) + y25.residentialElecYiKwh;
      const histGdpCagr = (Math.pow(gdp25 / gdp20, 1 / 5) - 1) * 100;
      const histElecCagr = (Math.pow(elec25 / elec20, 1 / 5) - 1) * 100;

      const secSpecs = y25.sectors.map((s25, idx) => {
        const s20 = y20.sectors[idx];
        const s24 = y24.sectors[idx];
        const int20 = s20.elecYiKwh / Math.max(1, s20.gdpYi); // 亿kWh / 亿元 = kWh / 元
        const int24 = s24.elecYiKwh / Math.max(1, s24.gdpYi);
        const int25 = s25.elecYiKwh / Math.max(1, s25.gdpYi);
        const gCagr20_24 = (Math.pow(s24.gdpYi / Math.max(1, s20.gdpYi), 1 / 4) - 1) * 100;
        const eCagr20_24 = (Math.pow(s24.elecYiKwh / Math.max(0.1, s20.elecYiKwh), 1 / 4) - 1) * 100;
        const intDrift20_24 = (Math.pow(int24 / Math.max(1e-6, int20), 1 / 4) - 1) * 100;
        const elast20_24 = Math.abs(gCagr20_24) > 0.3 ? clamp(eCagr20_24 / gCagr20_24, 0.45, 1.85) : 1.0;
        const yuanPerKwh = (s25.gdpYi / Math.max(0.1, s25.elecYiKwh)); // 元不变价增加值 / kWh
        return {
          id: s25.id,
          name: s25.name,
          gdp25: s25.gdpYi,
          elec25: s25.elecYiKwh,
          gdp24: s24.gdpYi,
          elec24: s24.elecYiKwh,
          int25,
          intDrift20_24: clamp(intDrift20_24, -4.5, 4.5),
          elast20_24,
          yuanPerKwh
        };
      });

      return {
        gdp20, gdp24, gdp25, elec20, elec24, elec25,
        res25: y25.residentialElecYiKwh,
        res20: y20.residentialElecYiKwh,
        histGdpCagr, histElecCagr,
        apparentElast20_25: histElecCagr / Math.max(0.2, histGdpCagr),
        secSpecs
      };
    }

    function runForward(reg, cal) {
      const ioSec = ioSectors[state.ioSectorIdx] || ioSectors[0];
      const ioCoeff = state.ioHorizonMode === 'long'
        ? ioSec.totalKwhPerWanYuan
        : (ioSec.directKwhPerWanYuan + (ioSec.totalKwhPerWanYuan - ioSec.directKwhPerWanYuan) * ioSec.shortRunMarginalRatio);
      // 1 亿元 = 10,000 万元; kWh -> 亿kWh divides by 1e8 => 亿元 * (kWh/万元) * 1e4 / 1e8 = 亿元 * coeff / 1e4
      const ioShockTotalElecBy2030 = (state.ioShockYiYuan * ioCoeff) / 10000;
      const ioDirectShare = ioSec.directKwhPerWanYuan / Math.max(1, ioCoeff);

      const years = [];
      for (let yr = 2025; yr <= 2035; yr++) {
        const t = yr - 2025;
        const post30Damp = yr <= 2030 ? 1.0 : 0.84;
        const gBase = state.gdpCagr * (yr <= 2030 ? 1.0 : 0.86);
        const secRates = {
          pri: clamp(gBase * 0.62, 1.2, 5.5),
          sec_he: clamp(gBase + state.heDeltaPp, -2.5, 9.0),
          sec_eq: clamp(gBase + state.eqDeltaPp, 1.0, 15.0),
          sec_oth: clamp(gBase - 0.35, 0.5, 9.5),
          tert: clamp(gBase + state.tertDeltaPp, 1.5, 12.5)
        };

        let unclElec = 0;
        let unclGdp = 0;
        const secVals = cal.secSpecs.map(sp => {
          // Chain-compound from 2025 with mild post-2030 deceleration
          const t1 = Math.min(t, 5);
          const t2 = Math.max(0, t - 5);
          const r1 = (sp.id === 'pri' ? state.gdpCagr * 0.62
            : sp.id === 'sec_he' ? state.gdpCagr + state.heDeltaPp
            : sp.id === 'sec_eq' ? state.gdpCagr + state.eqDeltaPp
            : sp.id === 'sec_oth' ? state.gdpCagr - 0.35
            : state.gdpCagr + state.tertDeltaPp) / 100;
          const r2 = r1 * post30Damp;
          const gdpT = sp.gdp25 * Math.pow(1 + r1, t1) * Math.pow(1 + r2, t2);
          // Sectoral intensity drift combines structural user drift + sector endogenous calibration
          const secBias = sp.id === 'sec_he' ? -0.35 : sp.id === 'sec_eq' ? -0.45 : sp.id === 'tert' ? 0.45 : -0.15;
          const intRate = (state.intDriftPct + secBias) / 100;
          const intT = sp.int25 * Math.pow(1 + intRate, t);
          let elecT = gdpT * intT;
          // Allocate IO shock smoothly over 2026-2030 and hold/scale to 2035
          const shockPhase = t === 0 ? 0 : (t <= 5 ? (t / 5) : (1 + (t - 5) * 0.08));
          const secWeight = sp.elec25 / Math.max(1, cal.elec25 - cal.res25);
          elecT += ioShockTotalElecBy2030 * shockPhase * secWeight;
          unclGdp += gdpT;
          unclElec += elecT;
          return {id: sp.id, name: sp.name, gdp: gdpT, elec: elecT, yuanPerKwh: sp.yuanPerKwh, ratePct: (t <= 5 ? r1 : r2) * 100};
        });

        const resElec = cal.res25 * Math.pow(1 + state.resElecCagr / 100, Math.min(t, 5)) * Math.pow(1 + (state.resElecCagr * 0.82) / 100, Math.max(0, t - 5));
        unclElec += resElec;

        // Bidirectional feedback: Power Supply / Energy-Carbon Cap -> Economic Output Drag
        const supplyCeiling = cal.elec25 * Math.pow(1 + state.supplyCapCagr / 100, t);
        const elecGap = Math.max(0, unclElec - supplyCeiling);
        const coupledElec = unclElec - elecGap;
        let gdpDragYi = 0;
        if (elecGap > 0) {
          if (state.capRule === 'value_priority') {
            // Prioritize curtailing lowest value-added-per-kWh high-energy industries first (flexible load management)
            const sorted = [...secVals].sort((a, b) => a.yuanPerKwh - b.yuanPerKwh);
            let rem = elecGap;
            for (const sv of sorted) {
              const maxCut = sv.elec * (sv.id === 'sec_he' ? 0.22 : 0.10);
              const cut = Math.min(rem, maxCut);
              // Short-run marginal output loss mitigated by 25% via time-shift/inventory buffering
              gdpDragYi += cut * sv.yuanPerKwh * 0.75;
              rem -= cut;
              if (rem <= 0.01) break;
            }
            if (rem > 0.01) {
              const avgV = unclGdp / Math.max(1, unclElec - resElec);
              gdpDragYi += rem * avgV * 0.85;
            }
          } else {
            // Undifferentiated pro-rata rationing across productive sectors
            const avgV = unclGdp / Math.max(1, unclElec - resElec);
            gdpDragYi = elecGap * avgV * 0.92;
          }
        }
        const coupledGdp = Math.max(cal.gdp25 * 0.8, unclGdp - gdpDragYi);
        years.push({
          year: yr,
          unclElec,
          coupledElec,
          supplyCeiling,
          elecGap,
          unclGdp,
          coupledGdp,
          gdpDragYi,
          resElec,
          secVals
        });
      }
      return {years, ioSec, ioCoeff, ioShockTotalElecBy2030, ioDirectShare};
    }

    function runReverseNowcast(reg, cal) {
      // Ex-post comparison with 2025 electricity inputs, not a real-time forecast.
      const backtestRows = regions.map(r => {
        const c = calibrateRegion(r);
        const trueGdpYoY25 = ((c.gdp25 / c.gdp24) - 1) * 100;
        const trueElecYoY25 = ((c.elec25 / c.elec24) - 1) * 100;
        // Sector-weighted inverse mapping calibrated strictly on 2020-2024
        let estGdp25 = 0;
        c.secSpecs.forEach(sp => {
          const sElecYoY25 = ((sp.elec25 / Math.max(0.1, sp.elec24)) - 1) * 100;
          const impliedSecGdpYoY = clamp((sElecYoY25 - sp.intDrift20_24 * 0.65), -4.0, 16.0);
          estGdp25 += sp.gdp24 * (1 + impliedSecGdpYoY / 100);
        });
        const predGdpYoY25 = ((estGdp25 / c.gdp24) - 1) * 100;
        const err = predGdpYoY25 - trueGdpYoY25;
        return {code: r.regionCode, name: r.name, trueElecYoY25, trueGdpYoY25, predGdpYoY25, absErr: Math.abs(err), err};
      });
      const mae = backtestRows.reduce((s, x) => s + x.absErr, 0) / Math.max(1, backtestRows.length);

      // Live reverse inversion for selected region using user inputs + BTM PV / captive correction
      const adjTotalElecYoY = state.revTotalElecYoY + state.revBtmPvOffsetPp;
      const g25Total = cal.gdp25;
      const indGdpBase = cal.secSpecs.filter(s => s.id.startsWith('sec_')).reduce((s, x) => s + x.gdp25, 0);
      let impliedTotalGdpNext = 0;
      let impliedIndGdpNext = 0;
      const sectorInversions = cal.secSpecs.map(sp => {
        const rawSecElecYoY = sp.id === 'sec_he' ? state.revHeElecYoY
          : sp.id === 'sec_eq' ? state.revEqElecYoY
          : sp.id === 'tert' ? state.revTertElecYoY
          : sp.id === 'sec_oth' ? (adjTotalElecYoY * 0.88)
          : (adjTotalElecYoY * 0.65);
        const effSecElecYoY = rawSecElecYoY + (sp.id.startsWith('sec_') || sp.id === 'tert' ? state.revBtmPvOffsetPp : 0);
        const driftAdj = sp.intDrift20_24 * 0.55;
        const impliedGdpYoY = clamp(effSecElecYoY - driftAdj, -5.0, 18.0);
        const nextG = sp.gdp25 * (1 + impliedGdpYoY / 100);
        impliedTotalGdpNext += nextG;
        if (sp.id.startsWith('sec_')) impliedIndGdpNext += nextG;
        return {
          name: sp.name,
          gdpWeightPct: (sp.gdp25 / g25Total) * 100,
          elecWeightPct: (sp.elec25 / cal.elec25) * 100,
          inputElecYoY: effSecElecYoY,
          calibDrift: driftAdj,
          impliedGdpYoY
        };
      });

      const impliedGdpYoY = ((impliedTotalGdpNext / g25Total) - 1) * 100;
      const impliedIndVaYoY = ((impliedIndGdpNext / Math.max(1, indGdpBase)) - 1) * 100;
      const impliedElasticity = adjTotalElecYoY / Math.max(0.2, impliedGdpYoY);
      return {
        adjTotalElecYoY,
        impliedGdpYoY,
        impliedIndVaYoY,
        impliedElasticity,
        mae,
        sectorInversions,
        backtestRows
      };
    }

    function buildForwardSvg(fwd) {
      const ys = fwd.years;
      const W = 540, H = 248, padL = 52, padR = 18, padT = 20, padB = 34;
      const vals = ys.flatMap(x => [x.unclElec, x.coupledElec, x.supplyCeiling]);
      const yMin = Math.min(...vals) * 0.94;
      const yMax = Math.max(...vals) * 1.04;
      const xAt = i => padL + (i / (ys.length - 1)) * (W - padL - padR);
      const yAt = v => padT + (1 - (v - yMin) / Math.max(1, yMax - yMin)) * (H - padT - padB);

      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = yMin + (yMax - yMin) * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#5C574F">' + fmt(val, 0) + '</text>';
      }
      const xTicks = [0, 3, 5, 8, 10].map(i =>
        '<text x="' + xAt(i).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" fill="#5C574F">' + ys[i].year + '</text>'
      ).join('');

      const pathOf = fn => ys.map((d, i) => (i ? 'L' : 'M') + xAt(i).toFixed(1) + ' ' + yAt(fn(d)).toFixed(1)).join(' ');
      const areaGap = ys.some(d => d.elecGap > 1)
        ? '<path d="' + pathOf(d => d.unclElec) + ' ' + [...ys].reverse().map((d, idx) => 'L' + xAt(ys.length - 1 - idx).toFixed(1) + ' ' + yAt(d.coupledElec).toFixed(1)).join(' ') + ' Z" fill="#C96442" fill-opacity="0.16"/>'
        : '';

      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="2025至2035年电力经济双向耦合预测曲线">' +
        grid + xTicks + areaGap +
        '<path d="' + pathOf(d => d.supplyCeiling) + '" fill="none" stroke="#9A6B32" stroke-width="1.8" stroke-dasharray="5 4"/>' +
        '<path d="' + pathOf(d => d.unclElec) + '" fill="none" stroke="#90A8A1" stroke-width="2.2" stroke-dasharray="3 3"/>' +
        '<path d="' + pathOf(d => d.coupledElec) + '" fill="none" stroke="#0D6E5E" stroke-width="3"/>' +
        [0, 5, 10].map(i => '<circle cx="' + xAt(i).toFixed(1) + '" cy="' + yAt(ys[i].coupledElec).toFixed(1) + '" r="4" fill="#FFFFFF" stroke="#0D6E5E" stroke-width="2.2"/>').join('') +
      '</svg>';
    }

    function buildSectorStackSvg(fwd) {
      const picks = [fwd.years[0], fwd.years[5], fwd.years[10]];
      const W = 540, H = 248, padL = 56, padR = 20, padT = 20, padB = 36;
      const maxTot = Math.max(...picks.map(p => p.unclElec)) * 1.08;
      const yAt = v => padT + (1 - v / Math.max(1, maxTot)) * (H - padT - padB);
      const colors = ['#7FA69E', '#C96442', '#0D6E5E', '#8F8577', '#2E5E7D', '#D9A45B'];

      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = maxTot * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#5C574F">' + fmt(val, 0) + '</text>';
      }

      const bars = picks.map((p, idx) => {
        const cx = padL + 75 + idx * 150;
        const bw = 58;
        let cum = 0;
        const segs = [...p.secVals.map((s, si) => ({label: s.name, val: s.elec, col: colors[si]})), {label: '城乡居民生活', val: p.resElec, col: colors[5]}];
        const rects = segs.map(sg => {
          const y0 = yAt(cum);
          cum += sg.val;
          const y1 = yAt(cum);
          return '<rect x="' + (cx - bw / 2) + '" y="' + y1.toFixed(1) + '" width="' + bw + '" height="' + Math.max(1, y0 - y1).toFixed(1) + '" fill="' + sg.col + '" rx="1.5"/>';
        }).join('');
        return rects +
          '<text x="' + cx + '" y="' + (yAt(cum) - 6).toFixed(1) + '" text-anchor="middle" font-size="11" font-weight="700" fill="#1F1E1B">' + fmt(cum, 0) + '</text>' +
          '<text x="' + cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="#3A3630">' + p.year + '年</text>';
      }).join('');

      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="分产业与居民用电结构演化柱状图">' + grid + bars + '</svg>';
    }

    function buildBacktestSvg(btRows, activeCode) {
      const W = 540, H = 240, padL = 52, padR = 18, padT = 22, padB = 42;
      const maxV = Math.max(8, ...btRows.flatMap(r => [r.trueGdpYoY25, r.predGdpYoY25])) * 1.12;
      const yAt = v => padT + (1 - Math.max(0, v) / maxV) * (H - padT - padB);
      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = maxV * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#5C574F">' + fmt(val, 1) + '%</text>';
      }
      const step = (W - padL - padR) / btRows.length;
      const bars = btRows.map((r, i) => {
        const cx = padL + step * (i + 0.5);
        const y0 = yAt(0);
        const yTrue = yAt(r.trueGdpYoY25);
        const yPred = yAt(r.predGdpYoY25);
        const isAct = r.code === activeCode;
        return '<rect x="' + (cx - 11).toFixed(1) + '" y="' + yTrue.toFixed(1) + '" width="10" height="' + Math.max(1, y0 - yTrue).toFixed(1) + '" fill="#2A2824" opacity="' + (isAct ? '1' : '0.72') + '" rx="1.5"/>' +
          '<rect x="' + (cx + 1).toFixed(1) + '" y="' + yPred.toFixed(1) + '" width="10" height="' + Math.max(1, y0 - yPred).toFixed(1) + '" fill="#C96442" opacity="' + (isAct ? '1' : '0.82') + '" rx="1.5"/>' +
          '<text x="' + cx.toFixed(1) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="10.5" font-weight="' + (isAct ? '700' : '500') + '" fill="' + (isAct ? '#C96442' : '#4A463F') + '">' + esc(r.name) + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="全国与九省区2025年用电反演与基准表增速对照">' + grid + bars + '</svg>';
    }

    function redraw() {
      const reg = regions.find(r => r.regionCode === state.regionCode);
      if (!reg) { mount.innerHTML = '<p role="status">该地区产电基准缺失，暂停测算。</p>'; return; }
      const cal = calibrateRegion(reg);
      const fwd = runForward(reg, cal);
      const rev = runReverseNowcast(reg, cal);
      const y30 = fwd.years[5];
      const y35 = fwd.years[10];
      const cagr25_30 = (Math.pow(y30.coupledElec / cal.elec25, 1 / 5) - 1) * 100;
      const cagrGdpCoupled25_30 = (Math.pow(y30.coupledGdp / cal.gdp25, 1 / 5) - 1) * 100;

      // Publish live run to LabToolBus for downstream Model Ensemble & Mid-Long Forecast
      bus().publish('econCoupling', {
        toolId: 'econ-coupling',
        label: reg.name + ' · GDP ' + fmt(state.gdpCagr, 1) + '%/年',
        regionCode: reg.regionCode,
        regionName: reg.name,
        elec2025: cal.elec25,
        elec2028: fwd.years[3].coupledElec,
        elec2030: y30.coupledElec,
        elec2035: y35.coupledElec,
        unclElec2030: y30.unclElec,
        cagr25_30,
        reverseInputYm: state.importedYm,
        reverseUse: '参数反演情景，非经济实绩',
        impliedNowcastGdpYoY: rev.impliedGdpYoY
      });

      const wnBus = bus().get('weatherNorm');

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        synergyBarHtml(
          '投入产出与电力经济耦合 · 情景试算',
          '气象还原值只用于反向试算，须与所选地区及监测表当月（' + esc(targetYm || '缺失') + '）相符。其余分行业增速为参数假设。组合台只接收手动导入的正向用电情景。',
          linkChip('#tools/weather-norm', '上游：气象日历还原') +
          linkChip('#tools/lmdi-econ', '上游：LMDI与16部门产电传导') +
          linkChip('#econ', '数据：“电力看经济”高频主表') +
          linkChip('#tools/model-ensemble', '下游：多模型组合预测与规划目标比对'),
          '<button type="button" class="s2-btn is-ghost" id="b7-ec-pull-wn">核对并导入气象还原值' + (wnBus ? '（' + esc(wnBus.provName) + ' ' + esc(wnBus.latestYm) + '）' : '') + '</button>' +
          '<button type="button" class="s2-btn" id="b7-ec-push-ens">前往组合台确认导入正向情景 →</button>',
          state.notice
        ) +
        '<div class="s2-subtabs" role="tablist">' +
          '<button type="button" id="b7-ec-tab-fwd" aria-pressed="' + (state.mode === 'forward') + '">① 正向耦合预测与保供反馈（经济 → 电力 ⇄ 保供约束）</button>' +
          '<button type="button" id="b7-ec-tab-rev" aria-pressed="' + (state.mode === 'reverse') + '">② 反向试算（用电增速 → 经济与工业增加值增速）</button>' +
        '</div>' +
        '<div class="s2-toolbar">' +
          '<label>研究区域 <select id="b7-ec-reg">' +
            regions.map(r => '<option value="' + esc(r.regionCode) + '"' + (r.regionCode === state.regionCode ? ' selected' : '') + '>' + esc(r.name) + '（2025用电 ' + fmt(calibrateRegion(r).elec25, 0) + ' 亿度）</option>').join('') +
          '</select></label>' +
          (state.mode === 'forward'
            ? '<label>产业链传导口径 <select id="b7-ec-iomode">' +
                '<option value="long"' + (state.ioHorizonMode === 'long' ? ' selected' : '') + '>中长期列昂惕夫完全消耗拉动</option>' +
                '<option value="short"' + (state.ioHorizonMode === 'short' ? ' selected' : '') + '>短期边际产能利用率弹性折算</option>' +
              '</select></label>' +
              '<label>保供受限分配准则 <select id="b7-ec-caprule">' +
                '<option value="value_priority"' + (state.capRule === 'value_priority' ? ' selected' : '') + '>产电效率优先（柔性引导高载能错峰，优先保高技术与民生）</option>' +
                '<option value="pro_rata"' + (state.capRule === 'pro_rata' ? ' selected' : '') + '>无差别等比例压限（粗放缺电对照）</option>' +
              '</select></label>'
            : '<span style="font-size:0.84rem;color:#4A463F">反演用电输入：<strong>' + (state.importedYm ? esc(reg.name + ' ' + state.importedYm) + ' 气象还原值' : '手动情景') + '</strong></span>'
          ) +
          '<button type="button" class="s2-btn is-ghost" id="b7-ec-reset">恢复情景初值</button>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-ec-csv">导出正向情景 CSV</button>' +
        '</div>' +
        (state.mode === 'forward' ? (
          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>2025 产电基准表用电量</span><strong>' + fmt(cal.elec25, 0) + '<small>亿kWh</small></strong><em>“十四五”年均 ' + signed(cal.histElecCagr, 2) + '% · 产电弹性 ' + fmt(cal.apparentElast20_25, 2) + '</em></div>' +
            '<div class="s2-kpi"><span>2030 耦合预测用电量</span><strong>' + fmt(y30.coupledElec, 0) + '<small>亿kWh</small></strong><em>“十五五”耦合年均 ' + signed(cagr25_30, 2) + '%（无约束 ' + fmt(y30.unclElec, 0) + '）</em></div>' +
            '<div class="s2-kpi"><span>2035 远景耦合预测用电</span><strong>' + fmt(y35.coupledElec, 0) + '<small>亿kWh</small></strong><em>较 2025 基期净增 ' + signed(y35.coupledElec - cal.elec25, 0) + ' 亿kWh</em></div>' +
            '<div class="s2-kpi"><span>16部门外生冲击拉动电量</span><strong>' + signed(fwd.ioShockTotalElecBy2030, 1) + '<small>亿kWh/30年</small></strong><em>直接占 ' + fmt(fwd.ioDirectShare * 100, 0) + '% · 上游间接占 ' + fmt((1 - fwd.ioDirectShare) * 100, 0) + '%</em></div>' +
            '<div class="s2-kpi"><span>保供上限约束缺口（2030）</span><strong style="color:' + (y30.elecGap > 1 ? '#C96442' : '#0D6E5E') + '">' + fmt(y30.elecGap, 1) + '<small>亿kWh</small></strong><em>' + (y30.elecGap > 1 ? '触发电→经反向约束反馈' : '供电充裕，无产出拖累') + '</em></div>' +
            '<div class="s2-kpi"><span>供电约束下 GDP 情景增速</span><strong>' + fmt(cagrGdpCoupled25_30, 2) + '<small>%/年</small></strong><em>2030 产出受限折损 ' + fmt(y30.gdpDragYi, 0) + ' 亿元不变价</em></div>' +
          '</div>' +
          '<div class="s2-sliders">' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>宏观 GDP 目标年均增速（2026—2030）</span><output>' + fmt(state.gdpCagr, 2) + '%/年</output></div>' +
              '<input type="range" id="b7-ec-gdp" min="2.5" max="8.0" step="0.1" value="' + state.gdpCagr + '"><small>“十四五”不变价实绩年均复合增速：' + fmt(cal.histGdpCagr, 2) + '%/年</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>四大高载能行业增速差（相对 GDP）</span><output>' + signed(state.heDeltaPp, 1) + ' 个百分点</output></div>' +
              '<input type="range" id="b7-ec-he" min="-4.0" max="2.5" step="0.1" value="' + state.heDeltaPp + '"><small>负值代表钢铁建材传统高载能压降出清，正值代表绿电铝硅扩产</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>高技术及装备制造增速差（相对 GDP）</span><output>' + signed(state.eqDeltaPp, 1) + ' 个百分点</output></div>' +
              '<input type="range" id="b7-ec-eq" min="-1.0" max="6.5" step="0.1" value="' + state.eqDeltaPp + '"><small>电子半导体、新能源车、光伏锂电及高端装备新质生产力动能</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>现代服务业与算力信息增速差</span><output>' + signed(state.tertDeltaPp, 1) + ' 个百分点</output></div>' +
              '<input type="range" id="b7-ec-tert" min="-1.5" max="4.5" step="0.1" value="' + state.tertDeltaPp + '"><small>含信息传输软件算力中心、充换电服务与现代商贸文旅</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>单位增加值电耗年均演进率（单耗效应）</span><output>' + signed(state.intDriftPct, 2) + '%/年</output></div>' +
              '<input type="range" id="b7-ec-int" min="-2.5" max="1.5" step="0.05" value="' + state.intDriftPct + '"><small>工艺节能降耗（负）与终端电能替代深化（正）的净单耗年均演进</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>电→经反馈：供电/能耗双控电量上限增速</span><output>' + fmt(state.supplyCapCagr, 2) + '%/年</output></div>' +
              '<input type="range" id="b7-ec-cap" min="2.5" max="9.5" step="0.1" value="' + state.supplyCapCagr + '"><small>下调至低于无约束用电增速时，实时模拟缺电对分产业 GDP 的反向拖累</small></div>' +
          '</div>' +
          '<div class="s2-toolbar" style="background:#FAF9F5;border-color:#E5DFD3">' +
            '<label>16部门产业链外生需求冲击 <select id="b7-ec-iosec">' +
              ioSectors.map((s, idx) => '<option value="' + idx + '"' + (idx === state.ioSectorIdx ? ' selected' : '') + '>' + esc(s.name) + '（直接 ' + fmt(s.directKwhPerWanYuan, 0) + ' / 完全 ' + fmt(s.totalKwhPerWanYuan, 0) + ' kWh/万元）</option>').join('') +
            '</select></label>' +
            '<label>最终需求变动（亿元） <input type="number" id="b7-ec-ioshock" min="-3000" max="8000" step="100" value="' + state.ioShockYiYuan + '" style="width:96px"></label>' +
            '<span style="font-size:0.83rem;color:#5C574F">采用系数：<strong>' + fmt(fwd.ioCoeff, 0) + ' kWh/万元</strong>（' + esc(fwd.ioSec.note) + '）</span>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>2025—2035 电力—经济双向耦合轨迹（亿千瓦时）</h3>' +
              '<div class="s2-legend">' +
                '<span><i style="background:#0D6E5E;width:12px;height:3px;display:inline-block;margin-right:5px"></i>双向耦合均衡用电量</span>' +
                '<span><i style="background:#90A8A1;width:12px;height:3px;display:inline-block;margin-right:5px"></i>经济无约束需求</span>' +
                '<span><i style="background:#9A6B32;width:12px;height:3px;display:inline-block;margin-right:5px"></i>供电与碳双控上限</span>' +
              '</div>' +
              buildForwardSvg(fwd) +
            '</div>' +
            '<div class="s2-card"><h3>2025 / 2030 / 2035 分板块电量结构拆解（亿千瓦时）</h3>' +
              '<div class="s2-legend">' +
                '<span><i style="background:#7FA69E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>一产</span>' +
                '<span><i style="background:#C96442;width:10px;height:10px;display:inline-block;margin-right:4px"></i>四大高载能</span>' +
                '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>高技术装备</span>' +
                '<span><i style="background:#8F8577;width:10px;height:10px;display:inline-block;margin-right:4px"></i>其他工业建筑</span>' +
                '<span><i style="background:#2E5E7D;width:10px;height:10px;display:inline-block;margin-right:4px"></i>三产</span>' +
                '<span><i style="background:#D9A45B;width:10px;height:10px;display:inline-block;margin-right:4px"></i>居民</span>' +
              '</div>' +
              buildSectorStackSvg(fwd) +
            '</div>' +
          '</div>' +
          '<div class="s2-card"><h3>2025—2035 逐年“经济 → 电力 ⇄ 保供反馈”双向核算明细表（' + esc(reg.name) + '）</h3>' +
            '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>年份</th><th>无约束 GDP（亿元不变价）</th><th>耦合情景 GDP（亿元）</th><th>无约束总用电（亿kWh）</th><th>供电/双控上限（亿kWh）</th><th>耦合均衡用电（亿kWh）</th><th>无约束高载能用电</th><th>无约束高技术装备用电</th><th>无约束第三产业用电</th><th>保供受限 GDP 折损</th></tr></thead><tbody>' +
              fwd.years.filter(x => [2025, 2026, 2027, 2028, 2029, 2030, 2032, 2035].includes(x.year)).map(x => {
                const he = x.secVals.find(s => s.id === 'sec_he')?.elec || 0;
                const eq = x.secVals.find(s => s.id === 'sec_eq')?.elec || 0;
                const te = x.secVals.find(s => s.id === 'tert')?.elec || 0;
                return '<tr' + (x.year === 2030 || x.year === 2035 ? ' class="is-total"' : '') + '>' +
                  '<td><strong>' + x.year + '</strong></td>' +
                  '<td>' + fmt(x.unclGdp, 0) + '</td>' +
                  '<td><strong>' + fmt(x.coupledGdp, 0) + '</strong></td>' +
                  '<td>' + fmt(x.unclElec, 1) + '</td>' +
                  '<td>' + fmt(x.supplyCeiling, 1) + '</td>' +
                  '<td><strong>' + fmt(x.coupledElec, 1) + '</strong></td>' +
                  '<td>' + fmt(he, 1) + '</td>' +
                  '<td>' + fmt(eq, 1) + '</td>' +
                  '<td>' + fmt(te, 1) + '</td>' +
                  '<td style="color:' + (x.gdpDragYi > 1 ? '#C96442' : '#0D6E5E') + '">' + (x.gdpDragYi > 1 ? '-' + fmt(x.gdpDragYi, 0) + ' 亿元' : '0（充裕）') + '</td>' +
                '</tr>';
              }).join('') +
            '</tbody></table></div>' +
          '</div>'
        ) : (
          '<div class="s2-kpis">' +
            '<div class="s2-kpi"><span>全社会用电增速情景输入</span><strong>' + signed(state.revTotalElecYoY, 2) + '<small>%</small></strong><em>加回表后光伏/自备修正后 ' + signed(rev.adjTotalElecYoY, 2) + '%</em></div>' +
            '<div class="s2-kpi"><span>反演隐含不变价 GDP 增速</span><strong style="color:#0D6E5E">' + signed(rev.impliedGdpYoY, 2) + '<small>%</small></strong><em>仅作参数敏感性分析，不替代统计核算</em></div>' +
            '<div class="s2-kpi"><span>反演规上/二产增加值增速</span><strong>' + signed(rev.impliedIndVaYoY, 2) + '<small>%</small></strong><em>按各省二产内部高载能与高技术增加值权重合成</em></div>' +
            '<div class="s2-kpi"><span>当前隐含电力消费弹性系数</span><strong>' + fmt(rev.impliedElasticity, 2) + '</strong><em>“十四五”实测平均弹性 ' + fmt(cal.apparentElast20_25, 2) + '</em></div>' +
            '<div class="s2-kpi"><span>全国与九省区反演平均绝对误差</span><strong>' + fmt(rev.mae, 2) + '<small>个百分点</small></strong><em>使用 2025 年电量事后反演，非事前预测误差</em></div>' +
            '<div class="s2-kpi"><span>最新高频全国全社会参考</span><strong>' + esc(latestPem?.periodLabel || '当月缺失') + '</strong><em>仅接收同地区、同月份的用电还原值</em></div>' +
          '</div>' +
          '<div class="s2-sliders">' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>气象春节还原后全社会用电同比</span><output>' + signed(state.revTotalElecYoY, 2) + '%</output></div>' +
              '<input type="range" id="b7-rev-tot" min="-2.0" max="12.0" step="0.01" value="' + state.revTotalElecYoY + '"><small>未导入时为手动假设，调整后不再沿用原导入标记。</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>四大高载能行业用电同比</span><output>' + signed(state.revHeElecYoY, 1) + '%</output></div>' +
              '<input type="range" id="b7-rev-he" min="-8.0" max="12.0" step="0.2" value="' + state.revHeElecYoY + '"><small>高电耗权重但低增加值权重，防止“高载能拉高电量却高估 GDP”</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>高技术及装备制造业用电同比</span><output>' + signed(state.revEqElecYoY, 1) + '%</output></div>' +
              '<input type="range" id="b7-rev-eq" min="-4.0" max="22.0" step="0.2" value="' + state.revEqElecYoY + '"><small>每度电支撑增加值约为四大高载能的 3.8—6.5 倍</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>第三产业（含算力与现代服务）用电同比</span><output>' + signed(state.revTertElecYoY, 1) + '%</output></div>' +
              '<input type="range" id="b7-rev-tert" min="-2.0" max="18.0" step="0.2" value="' + state.revTertElecYoY + '"><small>第三产业占全国 GDP 比重超 54%，是景气反演压舱石</small></div>' +
            '<div class="s2-slider"><div class="s2-slider-top"><span>表后分布式光伏与自备电厂隐性电量修正</span><output>' + signed(state.revBtmPvOffsetPp, 2) + ' 个百分点</output></div>' +
              '<input type="range" id="b7-rev-btm" min="-0.5" max="1.5" step="0.05" value="' + state.revBtmPvOffsetPp + '"><small>鲁苏浙冀粤午间工商业屋顶光伏自发自用会压低电网表观售电增速</small></div>' +
          '</div>' +
          '<div class="s2-grid2">' +
            '<div class="s2-card"><h3>全国与九省区反演示例（2020—2024 标定，2025 年对照）</h3>' +
              '<div class="s2-legend">' +
                '<span><i style="background:#2A2824;width:10px;height:10px;display:inline-block;margin-right:4px"></i>产电基准表 2025 年 GDP 增速</span>' +
                '<span><i style="background:#C96442;width:10px;height:10px;display:inline-block;margin-right:4px"></i>分行业电量结构反演 GDP 增速（平均绝对误差 ' + fmt(rev.mae, 2) + ' 个百分点）</span>' +
              '</div>' +
              buildBacktestSvg(rev.backtestRows, reg.regionCode) +
            '</div>' +
            '<div class="s2-card"><h3>' + esc(reg.name) + ' 分板块“电耗权重 vs 增加值权重”错配纠偏明细</h3>' +
              '<p class="s2-sub">直接用全社会总电量增速线性外推 GDP 极易受高载能波动误导；本表按各省分板块不变价 GDP 权重与单耗年均演进逐项还原。</p>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>产业板块</th><th>电量权重</th><th>GDP权重</th><th>修正后用电增速</th><th>反演板块增加值增速</th></tr></thead><tbody>' +
                rev.sectorInversions.map(si =>
                  '<tr><td style="text-align:left">' + esc(si.name) + '</td><td>' + fmt(si.elecWeightPct, 1) + '%</td><td><strong>' + fmt(si.gdpWeightPct, 1) + '%</strong></td><td>' + signed(si.inputElecYoY, 2) + '%</td><td><strong style="color:#0D6E5E">' + signed(si.impliedGdpYoY, 2) + '%</strong></td></tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>' +
          '</div>' +
          (Array.isArray(reg.physicalOutputs2025YoY) && reg.physicalOutputs2025YoY.length ? (
            '<div class="s2-card"><h3>' + esc(reg.name) + ' 重点工业品产量与行业用电增速对照（2025 年基准表）</h3>' +
              '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>代表性工业品</th><th>实物产量同比</th><th>对应行业用电同比</th><th>产电传导与单耗机制诊断</th></tr></thead><tbody>' +
                reg.physicalOutputs2025YoY.map(p =>
                  '<tr><td><strong>' + esc(p.product) + '</strong></td><td>' + signed(p.outputYoYPct, 1) + '%</td><td>' + signed(p.sectorElecYoYPct, 1) + '%</td><td style="text-align:left">' + esc(p.diagnosis) + '</td></tr>'
                ).join('') +
              '</tbody></table></div>' +
            '</div>'
          ) : '')
        ));

      mount.replaceChildren(wrap);

      bindById(wrap, 'b7-ec-tab-fwd', 'click', () => { state.mode = 'forward'; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-ec-tab-rev', 'click', () => { state.mode = 'reverse'; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-ec-reg', 'change', e => {
        state.regionCode = e.target.value;
        const nr = regions.find(r => r.regionCode === state.regionCode);
        if (!nr) { redraw(); return; }
        state.importedYm = null;
        state.revTotalElecYoY = 5.1;
        const nc = calibrateRegion(nr);
        state.gdpCagr = nr.regionCode === 'CN' ? 4.9 : Number(clamp(nc.histGdpCagr * 0.94, 3.5, 6.5).toFixed(1));
        state.notice = '已切换至 ' + nr.name + ' 2020—2025 不变价产电标定参数。';
        redraw();
      });
      bindById(wrap, 'b7-ec-iomode', 'change', e => { state.ioHorizonMode = e.target.value; redraw(); });
      bindById(wrap, 'b7-ec-caprule', 'change', e => { state.capRule = e.target.value; redraw(); });
      bindById(wrap, 'b7-ec-gdp', 'change', e => { state.gdpCagr = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-he', 'change', e => { state.heDeltaPp = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-eq', 'change', e => { state.eqDeltaPp = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-tert', 'change', e => { state.tertDeltaPp = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-int', 'change', e => { state.intDriftPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-cap', 'change', e => { state.supplyCapCagr = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-iosec', 'change', e => { state.ioSectorIdx = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-ec-ioshock', 'change', e => { state.ioShockYiYuan = Number(e.target.value) || 0; redraw(); });
      bindById(wrap, 'b7-rev-tot', 'change', e => { state.revTotalElecYoY = Number(e.target.value); state.importedYm = null; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-rev-he', 'change', e => { state.revHeElecYoY = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-rev-eq', 'change', e => { state.revEqElecYoY = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-rev-tert', 'change', e => { state.revTertElecYoY = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-rev-btm', 'change', e => { state.revBtmPvOffsetPp = Number(e.target.value); redraw(); });

      bindById(wrap, 'b7-ec-pull-wn', 'click', () => {
        const w = bus().get('weatherNorm');
        if (!w || !Number.isFinite(w.normalizedYoY)) {
          state.notice = '未导入：缺少有效气象还原值，请先运行气象校正工具。';
        } else if (weatherCodes[w.provCode] !== reg.regionCode || w.provName !== reg.name) {
          state.notice = '未导入：地区不符。气象序列为' + (w.provName || '未知地区') + '，当前选择' + reg.name + '。';
        } else if (!targetYm || w.latestYm !== targetYm) {
          state.notice = '未导入：月份不符。气象序列为 ' + (w.latestYm || '未知') + '，监测表当月为 ' + (targetYm || '缺失') + '。';
        } else if (w.normalizedYoY < -2 || w.normalizedYoY > 12) {
          state.notice = '未导入：还原增速超过当前试算范围（−2% 至 12%）。';
        } else {
          state.mode = 'reverse';
          state.importedYm = targetYm;
          state.revTotalElecYoY = Number(w.normalizedYoY.toFixed(2));
          state.notice = '已导入' + reg.name + ' ' + targetYm + ' 气象与日历调整后用电同比 ' + signed(state.revTotalElecYoY, 2) + '%，仅供情景反演。';
        }
        redraw();
      });

      bindById(wrap, 'b7-ec-push-ens', 'click', () => openEnsemble(reg.regionCode));

      bindById(wrap, 'b7-ec-reset', 'click', () => {
        state.gdpCagr = reg.regionCode === 'CN' ? 4.9 : Number(clamp(cal.histGdpCagr * 0.94, 3.5, 6.5).toFixed(1));
        state.heDeltaPp = -1.8; state.eqDeltaPp = 2.8; state.tertDeltaPp = 0.9;
        state.intDriftPct = -0.15; state.supplyCapCagr = 6.5; state.ioShockYiYuan = 1500;
        state.importedYm = null;
        state.revTotalElecYoY = 5.1; state.revHeElecYoY = 2.1; state.revEqElecYoY = 9.4; state.revTertElecYoY = 7.6; state.revBtmPvOffsetPp = 0.35;
        state.notice = '已恢复 ' + reg.name + ' 情景初始参数。';
        redraw();
      });

      bindById(wrap, 'b7-ec-csv', 'click', () => {
        const headers = ['region', 'year', 'unconstrained_gdp_yi_yuan', 'coupled_gdp_yi_yuan', 'unconstrained_elec_yi_kwh', 'supply_cap_yi_kwh', 'coupled_elec_yi_kwh', 'gdp_drag_yi_yuan'];
        const rows = fwd.years.map(x => [
          reg.name, x.year, x.unclGdp.toFixed(1), x.coupledGdp.toFixed(1),
          x.unclElec.toFixed(2), x.supplyCeiling.toFixed(2), x.coupledElec.toFixed(2), x.gdpDragYi.toFixed(1)
        ]);
        downloadCSV('power-economy-bidirectional-coupling-' + reg.regionCode + '.csv', headers, rows);
      });
    }

    redraw();
  }

  /* =========================================================================
   * 2. #tools/leap-forecast — LEAP 终端多部门能源需求与新电气化推演台
   * ========================================================================= */
  async function leapForecast(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载全球 35 国与中电联 2026 终端用能电气化基准库、四国算力与双尺度基准数据…</p>';
    const [weData, aidcData, dsData] = await Promise.all([
      loadJson('./assets/public-data/world-energy.json'),
      loadJson('./data/forecast/aidc-4region-2028-2040.json'),
      loadJson('./data/forecast/dual-scale-forecast-benchmarks.json')
    ]);

    const cec = weData.chinaCecReport || {};
    const intlBench = weData.sectoralBenchmarks || [];
    const cnAidc = (aidcData.economies || []).find(e => e.id === 'CN') || {};
    const regionsMid = dsData.regionsMidLong || [];

    // Regional archetypes grounded in CEC 2026 Electrification Report & Dual-Scale 2025 actuals
    const ARCHETYPES = [
      {id: 'CN', name: '全国总体（2025 电气化率 29.5% · 全社会用电 103,682 亿kWh）', elec2025YiKwh: 103682.0, terminalRatio: 0.928, rateAll25: 29.5, indShareTfec: 0.595, bldShareTfec: 0.225, trnShareTfec: 0.180, indElec25: 28.0, bldElec25: 58.0, trnElec25: 6.9},
      {id: 'GD', name: '粤港澳大湾区 / 广东受端（2025 电气化率 41.1% · 用电 9,590 亿kWh）', elec2025YiKwh: 9589.7, terminalRatio: 0.942, rateAll25: 41.1, indShareTfec: 0.495, bldShareTfec: 0.305, trnShareTfec: 0.200, indElec25: 38.5, bldElec25: 72.0, trnElec25: 11.8},
      {id: 'JS', name: '长三角高技术制造代表 / 江苏（2025 电气化率 35.2% · 用电 8,895 亿kWh）', elec2025YiKwh: 8895.4, terminalRatio: 0.938, rateAll25: 35.2, indShareTfec: 0.640, bldShareTfec: 0.210, trnShareTfec: 0.150, indElec25: 34.0, bldElec25: 63.5, trnElec25: 8.6},
      {id: 'SC', name: '成渝清洁水电圈代表 / 四川（2025 电气化率 30.8% · 用电 4,117 亿kWh）', elec2025YiKwh: 4117.3, terminalRatio: 0.932, rateAll25: 30.8, indShareTfec: 0.560, bldShareTfec: 0.255, trnShareTfec: 0.185, indElec25: 30.5, bldElec25: 59.0, trnElec25: 8.2},
      {id: 'SD', name: '北方重化工转型代表 / 山东（2025 电气化率 24.8% · 用电 8,671 亿kWh）', elec2025YiKwh: 8670.7, terminalRatio: 0.922, rateAll25: 24.8, indShareTfec: 0.665, bldShareTfec: 0.190, trnShareTfec: 0.145, indElec25: 23.8, bldElec25: 48.5, trnElec25: 6.2}
    ];

    const state = {
      archId: 'CN',
      preset: 'baseline', // 'conservative' | 'baseline' | 'deep_elec'
      tceMethod: 'calorific', // 'calorific' (1.229 tce/万kWh, international LEAP/IEA standard) | 'coal_equiv' (~2.82->2.45 tce/万kWh)
      indActivityCagr: 2.6,
      indElec2035: 38.6, // EAF steel + industrial heat pump + electric kiln share
      bldActivityCagr: 3.1,
      bldElec2035: 70.5, // Urban/rural heat pump + commercial all-electric cooking/HVAC
      trnActivityCagr: 3.4,
      trnElec2035: 23.5, // EV passenger + electric heavy truck + shore/rail electrification
      aidcImport: null,
      aidc2035YiKwh: 7800, // National scale (scaled proportionally for provincial archetypes)
      greenH2_2035YiKwh: 1850,
      hpCopDividend: 2.45, // End-use thermodynamic multiplier (heat pump COP & EV drivetrain vs fossil boiler/ICE)
      notice: ''
    };

    function applyLeapPreset(p) {
      state.preset = p;
      state.aidcImport = null;
      if (p === 'conservative') {
        state.indActivityCagr = 2.3; state.indElec2035 = 34.5;
        state.bldActivityCagr = 2.7; state.bldElec2035 = 66.0;
        state.trnActivityCagr = 3.0; state.trnElec2035 = 17.5;
        state.aidc2035YiKwh = 5600; state.greenH2_2035YiKwh = 950;
      } else if (p === 'deep_elec') {
        state.indActivityCagr = 2.9; state.indElec2035 = 43.5;
        state.bldActivityCagr = 3.4; state.bldElec2035 = 75.5;
        state.trnActivityCagr = 3.7; state.trnElec2035 = 30.0;
        state.aidc2035YiKwh = 9850; state.greenH2_2035YiKwh = 3200;
      } else {
        state.indActivityCagr = 2.6; state.indElec2035 = 38.6;
        state.bldActivityCagr = 3.1; state.bldElec2035 = 70.5;
        state.trnActivityCagr = 3.4; state.trnElec2035 = 23.5;
        state.aidc2035YiKwh = 7800; state.greenH2_2035YiKwh = 1850;
      }
    }

    function runLeapModel() {
      const arch = ARCHETYPES.find(a => a.id === state.archId);
      if (!arch) return null;
      const scale = arch.elec2025YiKwh / 103682.0;
      // 1 亿kWh = 1.229 万tce = 0.0001229 亿tce (calorific equivalent: 860 kcal/kWh / 7000 kcal/kgce = 0.1229 kgce/kWh)
      const KWH_YI_TO_TCE_YI = 0.0001229;
      const termElec25YiKwh = arch.elec2025YiKwh * arch.terminalRatio;
      const termElec25YiTce = termElec25YiKwh * KWH_YI_TO_TCE_YI;
      const tfec25YiTce = termElec25YiTce / (arch.rateAll25 / 100);

      // Calibrate 2025 sectoral TFEC so weighted electrification equals arch.rateAll25
      const rawWeighted = arch.indShareTfec * arch.indElec25 + arch.bldShareTfec * arch.bldElec25 + arch.trnShareTfec * arch.trnElec25;
      const adj = arch.rateAll25 / Math.max(1, rawWeighted);
      const indE25 = clamp(arch.indElec25 * adj, 10, 85);
      const bldE25 = clamp(arch.bldElec25 * adj, 20, 92);
      const trnE25 = clamp(arch.trnElec25 * adj, 2, 45);

      const indDelta = state.indElec2035 - ARCHETYPES[0].indElec25;
      const bldDelta = state.bldElec2035 - ARCHETYPES[0].bldElec25;
      const trnDelta = state.trnElec2035 - ARCHETYPES[0].trnElec25;

      const indTarget35 = clamp(indE25 + indDelta, indE25 + 1, 78);
      const bldTarget35 = clamp(bldE25 + bldDelta, bldE25 + 1, 92);
      const trnTarget35 = clamp(trnE25 + trnDelta, trnE25 + 1, 62);

      const horizons = [2025, 2028, 2030, 2035, 2040];
      const rows = horizons.map(yr => {
        const t = yr - 2025;
        const sCurve = t === 0 ? 0 : t <= 10 ? (t / 10) : (1 + (t - 10) * 0.075);

        const indRate = clamp(indE25 + (indTarget35 - indE25) * sCurve, 10, 85);
        const bldRate = clamp(bldE25 + (bldTarget35 - bldE25) * sCurve, 15, 95);
        const trnRate = clamp(trnE25 + (trnTarget35 - trnE25) * sCurve, 2, 72);

        // Useful energy service grows with activity minus autonomous efficiency improvement;
        // rising electrification further compresses final thermal energy via heat-pump COP & EV motor efficiency!
        const indUseful = (tfec25YiTce * arch.indShareTfec) * Math.pow(1 + (state.indActivityCagr - 1.35) / 100, t);
        const bldUseful = (tfec25YiTce * arch.bldShareTfec) * Math.pow(1 + (state.bldActivityCagr - 0.85) / 100, t);
        const trnUseful = (tfec25YiTce * arch.trnShareTfec) * Math.pow(1 + (state.trnActivityCagr - 1.10) / 100, t);

        const indThermGain = 1 - ((indRate - indE25) / 100) * (1 - 1 / Math.max(1.2, state.hpCopDividend * 0.78));
        const bldThermGain = 1 - ((bldRate - bldE25) / 100) * (1 - 1 / Math.max(1.2, state.hpCopDividend));
        const trnThermGain = 1 - ((trnRate - trnE25) / 100) * (1 - 1 / 2.85); // EV ~82% vs ICE ~28%

        const indTfec = indUseful * clamp(indThermGain, 0.72, 1.05);
        const bldTfec = bldUseful * clamp(bldThermGain, 0.70, 1.05);
        const trnTfec = trnUseful * clamp(trnThermGain, 0.58, 1.05);

        // Digital compute (AIDC) & Green Hydrogen explicit bottom-up branches (scaled to archetype)
        const aidcStock25 = 1700 * scale;
        const aidcTarget35 = state.aidc2035YiKwh * scale;
        const aidcAddYiKwh = state.aidcImport && yr !== 2025
          ? state.aidcImport[yr] - aidcStock25
          : Math.max(0, (aidcTarget35 - aidcStock25) * sCurve);
        const h2AddYiKwh = Math.max(0, (state.greenH2_2035YiKwh * scale - 65 * scale) * (t <= 5 ? (t / 5) * 0.24 : sCurve));

        const baseElecTce = indTfec * (indRate / 100) + bldTfec * (bldRate / 100) + trnTfec * (trnRate / 100);
        const emergingElecTce = (aidcAddYiKwh * 0.55 + h2AddYiKwh * 0.70) * KWH_YI_TO_TCE_YI; // Net new energy service beyond baseline sectoral envelope
        const totalElecTce = baseElecTce + emergingElecTce;
        const totalTfecCalorific = indTfec + bldTfec + trnTfec + emergingElecTce;

        const nonElecTce = Math.max(0.01, totalTfecCalorific - totalElecTce);
        // Split non-electric final energy into direct coal, oil products, natural gas, and H2/heat/biomass
        const coalShareNonElec = clamp(0.42 - t * 0.011, 0.18, 0.45);
        const oilShareNonElec = clamp(0.33 - ((trnRate - trnE25) / 100) * 0.45, 0.14, 0.36);
        const gasShareNonElec = clamp(0.16 + t * 0.002, 0.12, 0.22);
        const othShareNonElec = Math.max(0.05, 1 - coalShareNonElec - oilShareNonElec - gasShareNonElec);

        const coalTce = nonElecTce * coalShareNonElec;
        const oilTce = nonElecTce * oilShareNonElec;
        const gasTce = nonElecTce * gasShareNonElec;
        const otherTce = nonElecTce * othShareNonElec;

        const terminalElecYiKwh = totalElecTce / KWH_YI_TO_TCE_YI;
        // Convert terminal final electricity to whole-society electricity (adding grid line loss + power plant auxiliary & pumped-hydro ~7.2%-8.4%)
        const wholeSocietyElecYiKwh = terminalElecYiKwh / arch.terminalRatio;
        const overallElecRateCalorific = (totalElecTce / Math.max(0.01, totalTfecCalorific)) * 100;

        // Coal-equivalent display option (generation coal rate drops from 285 to 250 gce/kWh as clean share rises)
        const genCoalFactor = (0.285 - Math.min(15, t) * 0.0023) / 0.1229;
        const displayTfec = state.tceMethod === 'calorific'
          ? totalTfecCalorific
          : (nonElecTce + totalElecTce * genCoalFactor);

        // Direct terminal fossil CO2 emissions (亿吨 CO2: coal ~2.66 tCO2/tce, oil ~2.12 tCO2/tce, gas ~1.62 tCO2/tce)
        const directCo2YiTon = coalTce * 2.66 + oilTce * 2.12 + gasTce * 1.62;

        return {
          year: yr,
          tfecCalorific: totalTfecCalorific,
          displayTfec,
          elecTce: totalElecTce,
          coalTce,
          oilTce,
          gasTce,
          otherTce,
          indRate,
          bldRate,
          trnRate,
          overallRate: overallElecRateCalorific,
          terminalElecYiKwh,
          wholeSocietyElecYiKwh,
          aidcTotalYiKwh: aidcStock25 + aidcAddYiKwh,
          h2TotalYiKwh: 65 * scale + h2AddYiKwh,
          directCo2YiTon
        };
      });

      return {arch, rows};
    }

    function buildCarrierSvg(rows) {
      const W = 540, H = 250, padL = 52, padR = 20, padT = 20, padB = 36;
      const maxV = Math.max(...rows.map(r => r.tfecCalorific)) * 1.1;
      const yAt = v => padT + (1 - v / Math.max(0.1, maxV)) * (H - padT - padB);
      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = maxV * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="11" fill="#5C574F">' + fmt(val, 1) + '</text>';
      }
      const step = (W - padL - padR) / rows.length;
      const bars = rows.map((r, idx) => {
        const cx = padL + step * (idx + 0.5);
        const bw = 48;
        const segs = [
          {v: r.elecTce, c: '#0D6E5E'},
          {v: r.coalTce, c: '#3D3A35'},
          {v: r.oilTce, c: '#C96442'},
          {v: r.gasTce, c: '#2E5E7D'},
          {v: r.otherTce, c: '#B8A88A'}
        ];
        let cum = 0;
        const rects = segs.map(s => {
          const y0 = yAt(cum);
          cum += s.v;
          const y1 = yAt(cum);
          return '<rect x="' + (cx - bw / 2).toFixed(1) + '" y="' + y1.toFixed(1) + '" width="' + bw + '" height="' + Math.max(1, y0 - y1).toFixed(1) + '" fill="' + s.c + '" rx="1.5"/>';
        }).join('');
        return rects +
          '<text x="' + cx.toFixed(1) + '" y="' + (yAt(cum) - 6).toFixed(1) + '" text-anchor="middle" font-size="10.5" font-weight="700" fill="#1F1E1B">' + fmt(cum, 1) + '</text>' +
          '<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#3A3630">' + r.year + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="LEAP终端分品种能源消费结构堆叠图">' + grid + bars + '</svg>';
    }

    function buildElecRateSvg(rows) {
      const W = 540, H = 250, padL = 48, padR = 24, padT = 20, padB = 36;
      const yMin = 0, yMax = 85;
      const xAt = yr => padL + ((yr - 2020) / 20) * (W - padL - padR);
      const yAt = v => padT + (1 - (v - yMin) / (yMax - yMin)) * (H - padT - padB);
      let grid = '';
      [0, 20, 35, 50, 70, 85].forEach(val => {
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="' + (val === 35 ? '#C96442' : '#E6E1D6') + '" stroke-dasharray="' + (val === 35 ? '5 3' : '3 3') + '" opacity="' + (val === 35 ? '0.6' : '1') + '"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="' + (val === 35 ? '#C96442' : '#5C574F') + '">' + val + '%</text>';
      });
      const xTicks = [2020, 2025, 2030, 2035, 2040].map(yr =>
        '<text x="' + xAt(yr).toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11" fill="#5C574F">' + yr + '</text>'
      ).join('');

      const lineOf = (pts, col, w, dash) => '<path d="' + pts.map(([yr, v], i) => (i ? 'L' : 'M') + xAt(yr).toFixed(1) + ' ' + yAt(v).toFixed(1)).join(' ') + '" fill="none" stroke="' + col + '" stroke-width="' + w + '"' + (dash ? ' stroke-dasharray="' + dash + '"' : '') + '/>';

      const hist20 = state.archId === 'CN' ? [[2020, 25.5], [2025, rows[0].overallRate]] : [[2020, Math.max(15, rows[0].overallRate - 4.2)], [2025, rows[0].overallRate]];
      const allPts = [...hist20.slice(0, 1), ...rows.map(r => [r.year, r.overallRate])];
      const indPts = rows.map(r => [r.year, r.indRate]);
      const bldPts = rows.map(r => [r.year, r.bldRate]);
      const trnPts = rows.map(r => [r.year, r.trnRate]);

      // International 2025 reference markers on x=2025..2040
      const euLine = '<line x1="' + xAt(2025).toFixed(1) + '" y1="' + yAt(23.58).toFixed(1) + '" x2="' + xAt(2040).toFixed(1) + '" y2="' + yAt(23.58).toFixed(1) + '" stroke="#8F8577" stroke-dasharray="2 4"/><text x="' + (W - padR - 2) + '" y="' + (yAt(23.58) - 4).toFixed(1) + '" text-anchor="end" font-size="9.5" fill="#787065">欧盟2025实绩 23.6%</text>';
      const targetDot = state.archId === 'CN' ? '<circle cx="' + xAt(2030).toFixed(1) + '" cy="' + yAt(35.0).toFixed(1) + '" r="4.5" fill="#C96442" stroke="#FFF" stroke-width="1.5"/><text x="' + (xAt(2030) + 6).toFixed(1) + '" y="' + (yAt(35.0) + 12).toFixed(1) + '" font-size="9.5" font-weight="600" fill="#C96442">中电联2030锚点 35%</text>' : '';

      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="LEAP终端总电气化率及三大部门演进曲线">' +
        grid + xTicks + euLine +
        lineOf(bldPts, '#2E5E7D', 2.0, '4 3') +
        lineOf(indPts, '#5E948B', 2.0, '4 3') +
        lineOf(trnPts, '#D9A45B', 2.0, '4 3') +
        lineOf(allPts, '#1F1E1B', 3.1, '') +
        rows.map(r => '<circle cx="' + xAt(r.year).toFixed(1) + '" cy="' + yAt(r.overallRate).toFixed(1) + '" r="3.6" fill="#FFFFFF" stroke="#1F1E1B" stroke-width="2"/>').join('') +
        targetDot +
      '</svg>';
    }

    function redraw() {
      const res = runLeapModel();
      if (!res) { mount.innerHTML = '<p role="status">该地区无终端能流基准，暂停测算。</p>'; return; }
      const r25 = res.rows[0], r28 = res.rows[1], r30 = res.rows[2], r35 = res.rows[3], r40 = res.rows[4];
      const elecCagr25_30 = (Math.pow(r30.wholeSocietyElecYiKwh / r25.wholeSocietyElecYiKwh, 1 / 5) - 1) * 100;
      const co2Delta35 = r35.directCo2YiTon - r25.directCo2YiTon;

      bus().publish('leapForecast', {
        toolId: 'leap-forecast',
        label: res.arch.id + ' · 2030电气化率 ' + fmt(r30.overallRate, 1) + '%',
        archId: res.arch.id,
        archName: res.arch.name.split('（')[0],
        elec2025: r25.wholeSocietyElecYiKwh,
        elec2028: r28.wholeSocietyElecYiKwh,
        elec2030: r30.wholeSocietyElecYiKwh,
        elec2035: r35.wholeSocietyElecYiKwh,
        elec2040: r40.wholeSocietyElecYiKwh,
        rate2030: r30.overallRate,
        rate2035: r35.overallRate,
        tfec2030: r30.tfecCalorific
      });

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        synergyBarHtml(
          'LEAP 自下而上终端能流树 × 跨工具联动',
          '以 2025 年为基期，按部门活动水平、能耗强度和电气化率试算。全国可导入算力分年情景，分省仅按基期用电量占比折算。算力和制氢新增用电分别按 55% 和 70% 计入终端增量，均为假设。',
          linkChip('#world/elec', '数据：全球35国电气化率') +
          linkChip('#tools/aidc-forecast', '上游：数据中心与算力用电需求推演') +
          linkChip('#briefs/SPECIAL-H2-ELEC-2028-2040', '专报：绿氢与工业电能替代') +
          linkChip('#briefs/SPECIAL-EV-V2G-2028-2040', '专报：车网互动与交通电动化') +
          linkChip('#tools/model-ensemble', '下游：多模型组合预测与规划目标比对'),
          '<button type="button" class="s2-btn is-ghost" id="b7-lp-pull-aidc">导入算力台全国分年结果</button>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-lp-pull-base">导入全国算力基准表</button>' +
          '<button type="button" class="s2-btn" id="b7-lp-push-ens">前往组合台确认导入 →</button>',
          state.notice
        ) +
        '<div class="s2-subtabs">' +
          '<button type="button" id="b7-lp-p-cons" aria-pressed="' + (state.preset === 'conservative') + '">稳健节能情景（传统替代节奏）</button>' +
          '<button type="button" id="b7-lp-p-base" aria-pressed="' + (state.preset === 'baseline') + '">“十五五”新电气化基准情景（对齐 2030 年 ~35% 电气化率）</button>' +
          '<button type="button" id="b7-lp-p-deep" aria-pressed="' + (state.preset === 'deep_elec') + '">深度电能替代与AI绿氢高增情景</button>' +
        '</div>' +
        '<div class="s2-toolbar">' +
          '<label>区域终端能流基线 <select id="b7-lp-arch">' +
            ARCHETYPES.map(a => '<option value="' + esc(a.id) + '"' + (a.id === state.archId ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') +
          '</select></label>' +
          '<label>标煤折算口径 <select id="b7-lp-tce">' +
            '<option value="calorific"' + (state.tceMethod === 'calorific' ? ' selected' : '') + '>电热当量法（1.229 tce/万kWh · IEA/LEAP国际电气化率标准口径）</option>' +
            '<option value="coal_equiv"' + (state.tceMethod === 'coal_equiv' ? ' selected' : '') + '>发电煤耗等价值法（动态火电煤耗折算 · 国内能源消费总量对照）</option>' +
          '</select></label>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-lp-csv">导出 LEAP 能流平衡表 CSV</button>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>2025 → 2030 终端电气化率</span><strong>' + fmt(r25.overallRate, 1) + '% → ' + fmt(r30.overallRate, 1) + '<small>%</small></strong><em>2035 年达 ' + fmt(r35.overallRate, 1) + '% · 2040 年 ' + fmt(r40.overallRate, 1) + '%</em></div>' +
          '<div class="s2-kpi"><span>2030 折算全社会用电需求</span><strong>' + fmt(r30.wholeSocietyElecYiKwh, 0) + '<small>亿kWh</small></strong><em>“十五五”年均 ' + signed(elecCagr25_30, 2) + '%（终端售电 ' + fmt(r30.terminalElecYiKwh, 0) + '）</em></div>' +
          '<div class="s2-kpi"><span>2035 折算全社会用电需求</span><strong>' + fmt(r35.wholeSocietyElecYiKwh, 0) + '<small>亿kWh</small></strong><em>2040 年远景达 ' + fmt(r40.wholeSocietyElecYiKwh, 0) + ' 亿kWh</em></div>' +
          '<div class="s2-kpi"><span>2030 终端能源消费总量 (TFEC)</span><strong>' + fmt(r30.displayTfec, 2) + '<small>亿吨标煤</small></strong><em>热泵 COP 与电动车高热效显著抑制终端总能耗膨胀</em></div>' +
          '<div class="s2-kpi"><span>2035 终端化石直燃 CO₂ 变动</span><strong style="color:' + (co2Delta35 <= 0 ? '#0D6E5E' : '#C96442') + '">' + signed(co2Delta35, 2) + '<small>亿吨CO₂</small></strong><em>2025 基期 ' + fmt(r25.directCo2YiTon, 2) + ' → 2035 年 ' + fmt(r35.directCo2YiTon, 2) + ' 亿吨</em></div>' +
          '<div class="s2-kpi"><span>国际终端电气化率横比锚点</span><strong>挪威 54.0%</strong><em>中国 29.5% · 瑞典 33.1% · 欧盟 23.6% · 美国 22.1%</em></div>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>工业部门：2035 终端电气化率（全国参照）</span><output>' + fmt(state.indElec2035, 1) + '%</output></div>' +
            '<input type="range" id="b7-lp-inde" min="29.0" max="50.0" step="0.5" value="' + state.indElec2035 + '"><small>2025 全国工业 28.0%（高技术制造 68.0%、四大高载能 18.2%）：短流程电炉钢与高温热泵驱动</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>建筑部门：2035 终端电气化率（全国参照）</span><output>' + fmt(state.bldElec2035, 1) + '%</output></div>' +
            '<input type="range" id="b7-lp-blde" min="59.0" max="84.0" step="0.5" value="' + state.bldElec2035 + '"><small>2025 全国建筑 58.0%（商业零售 68.6%、农村 49.6%）：空气源热泵采暖与公共建筑全电厨炊</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>交通部门：2035 终端电气化率（全国参照）</span><output>' + fmt(state.trnElec2035, 1) + '%</output></div>' +
            '<input type="range" id="b7-lp-trne" min="9.0" max="38.0" step="0.5" value="' + state.trnElec2035 + '"><small>2025 全国交通 6.9%：新能源乘用车、换电重卡、高铁轨交与港口机场岸电</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>工业/建筑/交通有用能活动增速均值</span><output>' + fmt((state.indActivityCagr + state.bldActivityCagr + state.trnActivityCagr) / 3, 2) + '%/年</output></div>' +
            '<input type="range" id="b7-lp-act" min="1.5" max="4.8" step="0.1" value="' + ((state.indActivityCagr + state.bldActivityCagr + state.trnActivityCagr) / 3).toFixed(1) + '"><small>驱动粗钢、建筑面积与客货周转量底层终端有用能服务需求</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>数字支路：2035 全国算力中心耗电基准</span><output>' + fmt(state.aidcImport?.[2035] ?? state.aidc2035YiKwh, 0) + ' 亿kWh</output></div>' +
            '<input type="range" id="b7-lp-aidc" min="' + Math.min(4000, state.aidcImport?.[2035] ?? 4000) + '" max="' + Math.max(12500, state.aidcImport?.[2035] ?? 12500) + '" step="' + (state.aidcImport ? 'any' : '100') + '" value="' + (state.aidcImport?.[2035] ?? state.aidc2035YiKwh) + '"><small>' + (state.aidcImport ? '已使用分年导入值；调整滑块将改回单一目标年情景。' : '单一目标年情景，按全国基期 1,700 亿千瓦时插算；分省按电量占比折算。') + '</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>原料支路：2035 全国绿氢与电制醇氨耗电</span><output>' + fmt(state.greenH2_2035YiKwh, 0) + ' 亿kWh</output></div>' +
            '<input type="range" id="b7-lp-h2" min="300" max="5550" step="50" value="' + state.greenH2_2035YiKwh + '"><small>对齐《绿氢及工业终端电能替代专报》化工合成氨/甲醇绿氢替代弹性</small></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>2025—2040 LEAP 终端分品种能源消费结构（亿吨标煤 · 电热当量）</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>终端电力</span>' +
              '<span><i style="background:#3D3A35;width:10px;height:10px;display:inline-block;margin-right:4px"></i>煤炭直燃</span>' +
              '<span><i style="background:#C96442;width:10px;height:10px;display:inline-block;margin-right:4px"></i>成品油</span>' +
              '<span><i style="background:#2E5E7D;width:10px;height:10px;display:inline-block;margin-right:4px"></i>天然气</span>' +
              '<span><i style="background:#B8A88A;width:10px;height:10px;display:inline-block;margin-right:4px"></i>氢能/热力/生物质</span>' +
            '</div>' +
            buildCarrierSvg(res.rows) +
          '</div>' +
          '<div class="s2-card"><h3>终端总电气化率与工·建·交分部门演进轨迹（%）</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#1F1E1B;width:12px;height:3px;display:inline-block;margin-right:4px"></i>终端总电气化率</span>' +
              '<span><i style="background:#2E5E7D;width:12px;height:2px;display:inline-block;margin-right:4px"></i>建筑部门</span>' +
              '<span><i style="background:#5E948B;width:12px;height:2px;display:inline-block;margin-right:4px"></i>工业部门</span>' +
              '<span><i style="background:#D9A45B;width:12px;height:2px;display:inline-block;margin-right:4px"></i>交通部门</span>' +
            '</div>' +
            buildElecRateSvg(res.rows) +
          '</div>' +
        '</div>' +
        '<div class="s2-card"><h3>LEAP 终端多部门能流与全社会用电量折算平衡总表（2025 · 2028 · 2030 · 2035 · 2040）</h3>' +
          '<p class="s2-sub">注：终端能源消费电气化率按国际通用电热当量法（1 万千瓦时 = 1.229 吨标煤）核算；全社会用电量 = 终端部门售电消费量 ÷ ' + fmt(res.arch.terminalRatio * 100, 1) + '%（显式还原发电厂用电、抽蓄转换损耗与输配电线损口径差）。</p>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>水平年</th><th>TFEC（电热当量·亿tce）</th><th>终端电力（亿tce）</th><th>煤炭/油品/天然气（亿tce）</th><th>总电气化率</th><th>工业 / 建筑 / 交通电气化率</th><th>其中算力 / 绿氢电量（亿kWh）</th><th>折算全社会用电量（亿kWh）</th><th>终端直燃 CO₂（亿吨）</th></tr></thead><tbody>' +
            res.rows.map(r =>
              '<tr' + (r.year === 2030 || r.year === 2035 ? ' class="is-total"' : '') + '>' +
                '<td><strong>' + r.year + '</strong></td>' +
                '<td>' + fmt(r.tfecCalorific, 2) + '</td>' +
                '<td><strong>' + fmt(r.elecTce, 2) + '</strong></td>' +
                '<td>' + fmt(r.coalTce, 2) + ' / ' + fmt(r.oilTce, 2) + ' / ' + fmt(r.gasTce, 2) + '</td>' +
                '<td><strong style="color:#0D6E5E">' + fmt(r.overallRate, 1) + '%</strong></td>' +
                '<td>' + fmt(r.indRate, 1) + '% · ' + fmt(r.bldRate, 1) + '% · ' + fmt(r.trnRate, 1) + '%</td>' +
                '<td>' + fmt(r.aidcTotalYiKwh, 0) + ' / ' + fmt(r.h2TotalYiKwh, 0) + '</td>' +
                '<td><strong>' + fmt(r.wholeSocietyElecYiKwh, 0) + '</strong></td>' +
                '<td>' + fmt(r.directCo2YiTon, 2) + '</td>' +
              '</tr>'
            ).join('') +
          '</tbody></table></div>' +
        '</div>';

      mount.replaceChildren(wrap);

      bindById(wrap, 'b7-lp-p-cons', 'click', () => { applyLeapPreset('conservative'); state.notice = '已切换至稳健节能情景。'; redraw(); });
      bindById(wrap, 'b7-lp-p-base', 'click', () => { applyLeapPreset('baseline'); state.notice = '已切换至“十五五”新电气化基准情景（2030 全国终端电气化率约 35%）。'; redraw(); });
      bindById(wrap, 'b7-lp-p-deep', 'click', () => { applyLeapPreset('deep_elec'); state.notice = '已切换至深度电能替代与 AI/绿氢高增情景。'; redraw(); });
      bindById(wrap, 'b7-lp-arch', 'change', e => { state.archId = e.target.value; state.aidcImport = null; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-lp-tce', 'change', e => { state.tceMethod = e.target.value; redraw(); });
      bindById(wrap, 'b7-lp-inde', 'change', e => { state.indElec2035 = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-lp-blde', 'change', e => { state.bldElec2035 = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-lp-trne', 'change', e => { state.trnElec2035 = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-lp-act', 'change', e => {
        const v = Number(e.target.value);
        state.indActivityCagr = Number((v - 0.4).toFixed(2));
        state.bldActivityCagr = v;
        state.trnActivityCagr = Number((v + 0.4).toFixed(2));
        redraw();
      });
      bindById(wrap, 'b7-lp-aidc', 'change', e => { state.aidc2035YiKwh = Number(e.target.value); state.aidcImport = null; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-lp-h2', 'change', e => { state.greenH2_2035YiKwh = Number(e.target.value); redraw(); });

      function importAidc(fromTable) {
        const ab = bus().get('aidcForecast');
        const targets = cnAidc.scenarios?.baseline?.targetTotalTWh;
        const years = [2028, 2030, 2035, 2040];
        const values = Object.fromEntries(years.map(y => [y, fromTable ? targets?.[y] * 10 : ab?.['cn' + y + 'Yi']]));
        if (state.archId !== 'CN') {
          state.notice = '未导入：全国算力情景不能直接用于分省测算。';
        } else if (years.some(y => !Number.isFinite(values[y]) || values[y] < 1700)) {
          state.notice = '未导入：全国分年结果缺失或低于当前模型的算力存量，请检查来源。';
        } else {
          state.aidcImport = values;
          state.notice = '已导入' + (fromTable ? '基准表' : '算力台') + '全国 2028、2030、2035、2040 年算力电量，分别为 ' + years.map(y => fmt(values[y], 1)).join('、') + ' 亿千瓦时。';
        }
        redraw();
      }
      bindById(wrap, 'b7-lp-pull-aidc', 'click', () => importAidc(false));
      bindById(wrap, 'b7-lp-pull-base', 'click', () => importAidc(true));
      bindById(wrap, 'b7-lp-push-ens', 'click', () => openEnsemble(res.arch.id));

      bindById(wrap, 'b7-lp-csv', 'click', () => {
        const headers = ['archetype', 'year', 'tfec_calorific_yi_tce', 'elec_yi_tce', 'coal_yi_tce', 'oil_yi_tce', 'gas_yi_tce', 'overall_elec_rate_pct', 'industry_elec_pct', 'buildings_elec_pct', 'transport_elec_pct', 'whole_society_elec_yi_kwh', 'direct_co2_yi_ton', 'aidc_yi_kwh', 'aidc_basis'];
        const csvRows = res.rows.map(r => [
          res.arch.id, r.year, r.tfecCalorific.toFixed(3), r.elecTce.toFixed(3), r.coalTce.toFixed(3),
          r.oilTce.toFixed(3), r.gasTce.toFixed(3), r.overallRate.toFixed(2), r.indRate.toFixed(2),
          r.bldRate.toFixed(2), r.trnRate.toFixed(2), r.wholeSocietyElecYiKwh.toFixed(1), r.directCo2YiTon.toFixed(3),
          r.aidcTotalYiKwh.toFixed(2), state.aidcImport ? '全国分年导入情景' : '目标年插算情景'
        ]);
        downloadCSV('leap-end-use-energy-electrification-' + res.arch.id + '.csv', headers, csvRows);
      });
    }

    redraw();
  }

  /* =========================================================================
   * 3. #tools/flex-demand — 新型柔性负荷聚合与需求侧削峰填谷测算台
   * ========================================================================= */
  async function flexDemand(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 11 省区双口径峰值负荷基线与 40 项权威核验同时率/调节造价参数…</p>';
    const [dsData, vpData] = await Promise.all([
      loadJson('./data/forecast/dual-scale-forecast-benchmarks.json'),
      loadJson('./data/literature/verified-parameters.json')
    ]);

    const regions = dsData.regionsMidLong || [];
    const vpEntries = vpData.entries || [];
    const getParam = (id, fb) => {
      const hit = vpEntries.find(e => e.paramId === id);
      return hit ? hit.recommendedBase : fb;
    };

    const verified = {
      evFastCoinc: getParam('PARAM-EV-FAST-COINCIDENCE', 36.0),
      evHomeCoinc: getParam('PARAM-EV-HOME-COINCIDENCE', 22.0),
      hvacPeakShare: getParam('PARAM-HVAC-SUMMER-PEAK-SHARE', 40.0),
      aluSafeMod: getParam('PARAM-IND-DR-ALUMINUM', 12.0),
      vppSubsidyKwh: getParam('PARAM-VPP-PEAK-SUBSIDY', 2.8),
      bess4hElcc: getParam('PARAM-BESS-4H-ELCC', 78.0),
      solarEveningElcc: getParam('PARAM-SOLAR-ELCC-HIGHPEN', 6.5)
    };

    const state = {
      regionId: 'GD',
      importedDispatch: null,
      horizonYear: 2030, // 2026 | 2030 | 2035
      season: 'summer', // 'summer' | 'winter'
      evHomeManagedPct: 55, // % of private home slow chargers under smart overnight scheduling
      evFastV2gPct: 30, // % of public/fleet chargers responding to TOU/V2G peak signal
      aidcBatchShiftPct: 22, // % of AI training/batch compute temporally shiftable off 3h evening peak
      commHvacDrPct: 28, // % of commercial building central HVAC enrolled in 1.5-2C pre-cooling/DR
      indFlexPct: 35, // % of eligible industrial potline/EAF/park loads responding within 2-4h window
      peakCallHoursYr: 40, // Annual extreme top-peak dispatch hours (typically 30-50h/yr)
      notice: ''
    };

    // Normalized 24-hour typical extreme summer/winter load shapes (peak = 1.00)
    const SUMMER_GROSS = [0.66,0.62,0.60,0.59,0.59,0.62,0.68,0.77,0.85,0.91,0.94,0.96,0.93,0.95,0.98,0.99,0.97,0.96,0.99,1.00,0.98,0.93,0.83,0.73];
    const WINTER_GROSS = [0.64,0.61,0.59,0.58,0.60,0.65,0.74,0.84,0.89,0.90,0.89,0.87,0.84,0.83,0.85,0.88,0.93,0.98,1.00,0.99,0.95,0.88,0.78,0.70];
    const SOLAR_UNIT   = [0,0,0,0,0,0.01,0.06,0.18,0.38,0.60,0.78,0.91,0.96,0.92,0.79,0.58,0.33,0.12,0.025,0,0,0,0,0];

    function computeFlex(reg) {
      const b25 = reg.base2025;
      const sc = reg.scenarios.baseline;
      const yr = state.horizonYear;
      const dispatchPeakWanKw = state.importedDispatch ?? (b25.dispatchPeakLoad2025WanKw * (yr === 2026 ? 1.048 : yr === 2030 ? 1.255 : 1.44));

      const evEnergyYiKwh = yr === 2026 ? b25.stock2025EvTotalYiKwh * 1.22 : yr === 2030 ? sc.ev2030YiKwh : sc.ev2035YiKwh;
      const aidcEnergyYiKwh = yr === 2026 ? b25.stock2025AidcYiKwh * 1.24 : yr === 2030 ? sc.aidc2030YiKwh : sc.aidc2035YiKwh;
      const dpvCapWanKw = yr === 2026 ? b25.btmDpvCap2025WanKw * 1.15 : yr === 2030 ? sc.btmDpvCap2030WanKw : sc.btmDpvCap2035WanKw;

      // 1. Private slow EV charging evening peak contribution & managed shift
      // Approx 45% of EV charging energy is residential/community slow charging; avg ~1100 kWh/kW-yr installed charger
      const evHomeCapWanKw = (evEnergyYiKwh * 0.45 * 10000) / 1150;
      const evHomeEveningBaseWanKw = evHomeCapWanKw * (verified.evHomeCoinc / 100);
      const shaveEvHome = evHomeEveningBaseWanKw * (state.evHomeManagedPct / 100) * 0.72; // 72% verified overnight shift ratio

      // 2. Public fast charging TOU response + V2G discharge
      const evPublicCapWanKw = (evEnergyYiKwh * 0.55 * 10000) / 1650;
      const evPublicEveningBaseWanKw = evPublicCapWanKw * (verified.evFastCoinc / 100);
      const shaveEvFast = evPublicEveningBaseWanKw * (state.evFastV2gPct / 100) * 0.58;

      // 3. AIDC non-real-time pre-training / batch workload temporal migration (approx 38% of AIDC load is non-latency-bound training/batch)
      const aidcAvgLoadWanKw = (aidcEnergyYiKwh * 10000) / 7400;
      const shaveAidc = aidcAvgLoadWanKw * 0.38 * (state.aidcBatchShiftPct / 100) * 0.85;

      // 4. Commercial building HVAC pre-cooling & setpoint modulation
      const hvacShare = state.season === 'summer' ? (verified.hvacPeakShare / 100) : 0.24;
      const totalHvacPeakWanKw = dispatchPeakWanKw * hvacShare;
      const commAggregableHvacWanKw = totalHvacPeakWanKw * 0.32; // Commercial & public buildings ~32% of HVAC peak
      const shaveHvac = commAggregableHvacWanKw * (state.commHvacDrPct / 100) * 0.24; // 1.5-2C modulation trims ~24% chiller power

      // 5. Industrial flexible load (aluminum potline 12% safe window, EAF steel, industrial parks)
      const indShare = b25.secondaryTotalYiKwh / Math.max(1, b25.totalDemandYiKwh);
      const indFlexPoolWanKw = dispatchPeakWanKw * indShare * 0.16; // ~16% of industrial load technically modulatable for 2-4h
      const shaveInd = indFlexPoolWanKw * (state.indFlexPct / 100) * (verified.aluSafeMod / 12.0) * 0.42;

      // Portfolio diversity discount (0.88 simultaneous availability across 5 heterogeneous resources)
      const resources = [
        {id: 'ev_home', name: '社区私家慢充有序错峰', rawWanKw: shaveEvHome, firmWanKw: shaveEvHome * 0.90, paramRef: '同时率 22% → 谷电转移 >70% (IEA/NREL)'},
        {id: 'ev_v2g', name: '公用快充分时与 V2G 顶峰', rawWanKw: shaveEvFast, firmWanKw: shaveEvFast * 0.85, paramRef: '快充晚峰同时率 36% → 分时压降 + V2G'},
        {id: 'aidc_shift', name: '智算非实时训练算电错峰', rawWanKw: shaveAidc, firmWanKw: shaveAidc * 0.92, paramRef: '训练任务日负荷率 88.5%，批处理跨时段迁移'},
        {id: 'comm_hvac', name: '商业楼宇空调柔性预冷', rawWanKw: shaveHvac, firmWanKw: shaveHvac * 0.84, paramRef: '度夏空调占峰 ' + fmt(verified.hvacPeakShare, 0) + '% (中电联迎峰专题)'},
        {id: 'ind_dr', name: '电解铝/短流程钢柔性避峰', rawWanKw: shaveInd, firmWanKw: shaveInd * 0.90, paramRef: '铝槽 2—4h 安全压降 ' + fmt(verified.aluSafeMod, 0) + '% 热平衡边界'}
      ];
      const totalFirmShaveWanKw = resources.reduce((s, r) => s + r.firmWanKw, 0);
      const shavePctOfPeak = (totalFirmShaveWanKw / Math.max(1, dispatchPeakWanKw)) * 100;

      // Build 24h curve: gross -> net (minus BTM solar impact) -> post-DR (evening peak shaved 17-22h, shifted to 01-06h & 11-15h solar belly!)
      const shape = state.season === 'summer' ? SUMMER_GROSS : WINTER_GROSS;
      const gross24 = shape.map(k => dispatchPeakWanKw * k);
      const solarOffsetPeak = Math.min(dispatchPeakWanKw * 0.26, dpvCapWanKw * 0.52);
      const net24 = gross24.map((g, h) => Math.max(dispatchPeakWanKw * 0.38, g - SOLAR_UNIT[h] * solarOffsetPeak));

      // Shave weights across hours (negative = shave peak, positive = valley/midday PV fill; energy-conserving ~92%)
      const drProfile = [-0.28,-0.34,-0.36,-0.32,-0.24,-0.10,0.0,0.05,0.08,0.05,-0.12,-0.26,-0.32,-0.30,-0.18,0.05,0.22,0.62,0.95,1.00,0.86,0.48,0.08,-0.14];
      const postDr24 = net24.map((n, h) => n - drProfile[h] * totalFirmShaveWanKw);

      const netPeakBefore = Math.max(...net24);
      const netPeakAfter = Math.max(...postDr24);
      const ramp3hBefore = Math.max(net24[19] - net24[16], net24[20] - net24[17], net24[18] - net24[15]);
      const ramp3hAfter = Math.max(postDr24[19] - postDr24[16], postDr24[20] - postDr24[17], postDr24[18] - postDr24[15]);
      const annualValleyFillYiKwh = (totalFirmShaveWanKw * 3.2 * 145) / 10000; // ~145 seasonal/PV-surplus days * 3.2h shifted

      // Top-Peak (<50h/yr) coarse annualized cost comparison (元 / kW有效顶峰容量 · 年)
      const h = state.peakCallHoursYr;
      const costVppPerKwYr = 48 + verified.vppSubsidyKwh * h; // ~260元/kW轻资产聚合终端按6年折算 ~48元/kW·年 + 电量响应补贴
      const costBessPerKwYr = (2240 / (verified.bess4hElcc / 100)) * 0.108; // ~2240元/kW (4h LFP ~560元/kWh * 4, aligned with verified-parameters.json) / 78% ELCC * CRF
      const costGasPerKwYr = 3200 * 0.092 + h * 0.62; // ~3200元/kW 9F/9H CCGT固定年化 + 尖峰气电边际差价

      return {
        dispatchPeakWanKw,
        resources,
        totalFirmShaveWanKw,
        shavePctOfPeak,
        gross24, net24, postDr24,
        netPeakBefore, netPeakAfter,
        ramp3hBefore, ramp3hAfter,
        annualValleyFillYiKwh,
        costVppPerKwYr, costBessPerKwYr, costGasPerKwYr
      };
    }

    function build24hSvg(fx) {
      const W = 540, H = 250, padL = 54, padR = 18, padT = 20, padB = 34;
      const all = [...fx.gross24, ...fx.net24, ...fx.postDr24];
      const yMin = Math.min(...all) * 0.90;
      const yMax = Math.max(...all) * 1.05;
      const xAt = h => padL + (h / 23) * (W - padL - padR);
      const yAt = v => padT + (1 - (v - yMin) / Math.max(1, yMax - yMin)) * (H - padT - padB);

      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = yMin + (yMax - yMin) * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + fmt(val, 0) + '</text>';
      }
      const xTicks = [0, 4, 8, 12, 16, 20, 23].map(h =>
        '<text x="' + xAt(h).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="10.5" fill="#5C574F">' + String(h).padStart(2, '0') + ':00</text>'
      ).join('');
      const peakBand = '<rect x="' + xAt(17.5).toFixed(1) + '" y="' + padT + '" width="' + (xAt(21.2) - xAt(17.5)).toFixed(1) + '" height="' + (H - padT - padB) + '" fill="#C96442" opacity="0.10"/>';
      const path24 = arr => arr.map((v, h) => (h ? 'L' : 'M') + xAt(h).toFixed(1) + ' ' + yAt(v).toFixed(1)).join(' ');

      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="典型迎峰日24小时需求侧削峰填谷前后净负荷曲线">' +
        grid + peakBand + xTicks +
        '<path d="' + path24(fx.gross24) + '" fill="none" stroke="#A8A297" stroke-width="1.8" stroke-dasharray="3 3"/>' +
        '<path d="' + path24(fx.net24) + '" fill="none" stroke="#C96442" stroke-width="2.4"/>' +
        '<path d="' + path24(fx.postDr24) + '" fill="none" stroke="#0D6E5E" stroke-width="3"/>' +
      '</svg>';
    }

    function buildResourceBarSvg(fx) {
      const W = 540, H = 250, padL = 156, padR = 54, padT = 20, padB = 26;
      const maxV = Math.max(10, ...fx.resources.map(r => r.firmWanKw)) * 1.18;
      const rowH = (H - padT - padB) / fx.resources.length;
      const cols = ['#0D6E5E', '#2E5E7D', '#C96442', '#5E948B', '#8A6A3A'];
      const rowsSvg = fx.resources.map((r, i) => {
        const cy = padT + rowH * (i + 0.5);
        const bw = (r.firmWanKw / maxV) * (W - padL - padR);
        return '<text x="' + (padL - 10) + '" y="' + (cy + 4).toFixed(1) + '" text-anchor="end" font-size="11.5" font-weight="600" fill="#2A2824">' + esc(r.name) + '</text>' +
          '<rect x="' + padL + '" y="' + (cy - 10).toFixed(1) + '" width="' + (W - padL - padR) + '" height="20" fill="#F2EFE8" rx="3"/>' +
          '<rect x="' + padL + '" y="' + (cy - 10).toFixed(1) + '" width="' + Math.max(2, bw).toFixed(1) + '" height="20" fill="' + cols[i] + '" rx="3"/>' +
          '<text x="' + (padL + Math.max(2, bw) + 6).toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" font-size="11" font-weight="700" fill="#1F1E1B">' + fmt(r.firmWanKw, 0) + ' 万kW</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="五类柔性需求侧资源可靠削峰容量拆解">' + rowsSvg + '</svg>';
    }

    function redraw() {
      const reg = regions.find(r => r.id === state.regionId);
      if (!reg) { mount.innerHTML = '<p role="status">该地区负荷基准缺失，暂停测算。</p>'; return; }
      const fx = computeFlex(reg);

      bus().publish('flexDemand', {
        toolId: 'flex-demand',
        label: reg.name + ' · ' + state.horizonYear + ' 典型日净降峰 ' + fmt(fx.netPeakBefore - fx.netPeakAfter, 2) + ' 万千瓦',
        regionId: reg.id,
        regionName: reg.name,
        horizonYear: state.horizonYear,
        season: state.season,
        netPeakBefore: fx.netPeakBefore,
        netPeakAfter: fx.netPeakAfter,
        netShaveWanKw: fx.netPeakBefore - fx.netPeakAfter,
        firmShaveWanKw: fx.totalFirmShaveWanKw,
        shavePctOfPeak: fx.shavePctOfPeak
      });

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        synergyBarHtml(
          '需求侧资源聚合 · 典型日情景',
          '默认按 2025 年统调峰值的 1.048、1.255、1.44 倍分别试算 2026、2030、2035 年，可手动导入同地区同年统调峰值。净降峰取调节前后两条净负荷曲线各自的最大值之差，不等同于资源容量。已包含的有序充电不得重复计入；组合台仅并列对照。',
          linkChip('#tools/params', '上游：40项权威核验参数库') +
          linkChip('#tools/load-balance', '上游：8760h尖峰50h持续曲线') +
          linkChip('#tools/midlong-forecast', '上游：双口径统调负荷预测') +
          linkChip('#tools/security', '联动：迎峰保供有效容量校核') +
          linkChip('#tools/model-ensemble', '下游：多模型组合预测与规划目标比对'),
          '<button type="button" class="s2-btn is-ghost" id="b7-fd-pull">导入同年中长期统调峰值</button>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-fd-sync">套用演示参数</button>' +
          '<button type="button" class="s2-btn" id="b7-fd-push">前往组合台核对典型日净峰 →</button>',
          state.notice
        ) +
        '<div class="s2-toolbar">' +
          '<label>研究电网/省区 <select id="b7-fd-reg">' +
            regions.map(r => '<option value="' + esc(r.id) + '"' + (r.id === state.regionId ? ' selected' : '') + '>' + esc(r.name) + '（2025统调峰值 ' + fmt(r.base2025.dispatchPeakLoad2025WanKw, 0) + ' 万kW）</option>').join('') +
          '</select></label>' +
          '<label>目标水平年 <select id="b7-fd-yr">' +
            [2026, 2030, 2035].map(y => '<option value="' + y + '"' + (y === state.horizonYear ? ' selected' : '') + '>' + y + ' 年</option>').join('') +
          '</select></label>' +
          '<label>极端迎峰场景 <select id="b7-fd-sea">' +
            '<option value="summer"' + (state.season === 'summer' ? ' selected' : '') + '>迎峰度夏连续高温晚峰（18:00—21:00）</option>' +
            '<option value="winter"' + (state.season === 'winter' ? ' selected' : '') + '>迎峰度冬寒潮采暖晚峰（17:30—20:30）</option>' +
          '</select></label>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-fd-csv">导出柔性调峰台账 CSV</button>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>基准公网统调最高负荷</span><strong>' + fmt(fx.dispatchPeakWanKw, 0) + '<small>万千瓦</small></strong><em>' + state.horizonYear + (state.importedDispatch ? ' 年中长期情景已导入' : ' 年倍率假设') + '</em></div>' +
          '<div class="s2-kpi"><span>五类资源聚合可靠削峰容量</span><strong style="color:#0D6E5E">' + fmt(fx.totalFirmShaveWanKw, 0) + '<small>万千瓦</small></strong><em>占统调最高负荷 <strong>' + fmt(fx.shavePctOfPeak, 2) + '%</strong>（资源折算值）</em></div>' +
          '<div class="s2-kpi"><span>削峰后净负荷晚峰极值</span><strong>' + fmt(fx.netPeakAfter, 0) + '<small>万千瓦</small></strong><em>较响应前净峰值压降 ' + fmt(fx.netPeakBefore - fx.netPeakAfter, 0) + ' 万千瓦</em></div>' +
          '<div class="s2-kpi"><span>傍晚 3 小时最大净爬坡压降</span><strong>-' + fmt(Math.max(0, fx.ramp3hBefore - fx.ramp3hAfter), 0) + '<small>万kW/3h</small></strong><em>由 ' + fmt(fx.ramp3hBefore, 0) + ' 降至 ' + fmt(fx.ramp3hAfter, 0) + ' 万kW/3h</em></div>' +
          '<div class="s2-kpi"><span>年午间光伏与后夜填谷消纳</span><strong>' + fmt(fx.annualValleyFillYiKwh, 1) + '<small>亿kWh/年</small></strong><em>有效缓解午间负电价与弃风弃光</em></div>' +
          '<div class="s2-kpi"><span>尖峰 ' + state.peakCallHoursYr + 'h 年化单位顶峰成本</span><strong>' + fmt(fx.costVppPerKwYr, 0) + '<small>元/kW·年</small></strong><em>对比 4h 储能 ' + fmt(fx.costBessPerKwYr, 0) + ' / 调峰气电 ' + fmt(fx.costGasPerKwYr, 0) + ' 元</em></div>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>① 社区私家慢充有序谷电签约率</span><output>' + state.evHomeManagedPct + '%</output></div>' +
            '<input type="range" id="b7-fd-evh" min="0" max="90" step="5" value="' + state.evHomeManagedPct + '"><small>核验参数：无序晚峰同时率 22%，自动谷电充电可转移 >70% 晚峰功率</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>② 公用快充分时引导与 V2G 参与率</span><output>' + state.evFastV2gPct + '%</output></div>' +
            '<input type="range" id="b7-fd-evf" min="0" max="80" step="5" value="' + state.evFastV2gPct + '"><small>核验参数：无序快充群同时率 36%，尖峰电价 + V2G 反向放电协同</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>③ 智算中心非实时训练跨时段迁移率</span><output>' + state.aidcBatchShiftPct + '%</output></div>' +
            '<input type="range" id="b7-fd-aidc" min="0" max="65" step="2" value="' + state.aidcBatchShiftPct + '"><small>仅针对非延迟敏感的大模型预训练/批处理算力（在线推理保持刚性）</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>④ 商业公建中央空调柔性预冷参与率</span><output>' + state.commHvacDrPct + '%</output></div>' +
            '<input type="range" id="b7-fd-hvac" min="0" max="75" step="3" value="' + state.commHvacDrPct + '"><small>核验参数：受端电网度夏空调占峰 ' + fmt(verified.hvacPeakShare, 0) + '%，楼宇蓄冷温控微调 1.5—2℃</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>⑤ 电解铝/电炉钢/园区工业柔性响应率</span><output>' + state.indFlexPct + '%</output></div>' +
            '<input type="range" id="b7-fd-ind" min="0" max="80" step="5" value="' + state.indFlexPct + '"><small>核验参数：现代电解铝槽控 2—4 小时安全热平衡压降幅度 ' + fmt(verified.aluSafeMod, 0) + '%</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>全年极端尖峰调用小时数（经济性比选）</span><output>' + state.peakCallHoursYr + ' 小时/年</output></div>' +
            '<input type="range" id="b7-fd-hrs" min="15" max="120" step="5" value="' + state.peakCallHoursYr + '"><small>对齐【8760h负荷持续曲线】尖峰前 30—50 小时削峰与重资产顶峰比选阈值</small></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>典型迎峰极值日 24 小时净负荷“削峰填谷”曲线（万千瓦）</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#A8A297;width:12px;height:2px;display:inline-block;margin-right:4px"></i>原始总负荷</span>' +
              '<span><i style="background:#C96442;width:12px;height:2.5px;display:inline-block;margin-right:4px"></i>扣光伏后净负荷（鸭子曲线）</span>' +
              '<span><i style="background:#0D6E5E;width:12px;height:3px;display:inline-block;margin-right:4px"></i>五类柔性响应后净负荷</span>' +
            '</div>' +
            build24hSvg(fx) +
          '</div>' +
          '<div class="s2-card"><h3>五类新型需求侧资源可靠削峰贡献拆解（扣除异质同时率折减后）</h3>' +
            '<p class="s2-sub">严格区分“名义装接功率”与“晚峰实际在网且可压降可靠容量”，避免虚报虚拟电厂顶峰能力。</p>' +
            buildResourceBarSvg(fx) +
          '</div>' +
        '</div>' +
        '<div class="s2-card"><h3>分资源削峰可靠性折算与年尖峰 ' + state.peakCallHoursYr + ' 小时规划前端成本量级对照表</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>资源类别</th><th>理论可调功率（万kW）</th><th>同时率与响应可靠性折算</th><th>规划可靠削峰容量（万kW）</th><th>占总削峰比重</th><th>权威参数依据与工程物理边界</th></tr></thead><tbody>' +
            fx.resources.map(r =>
              '<tr><td style="text-align:left"><strong>' + esc(r.name) + '</strong></td><td>' + fmt(r.rawWanKw, 1) + '</td><td>' + fmt((r.firmWanKw / Math.max(0.01, r.rawWanKw)) * 100, 0) + '%</td><td><strong style="color:#0D6E5E">' + fmt(r.firmWanKw, 1) + '</strong></td><td>' + fmt((r.firmWanKw / Math.max(0.1, fx.totalFirmShaveWanKw)) * 100, 1) + '%</td><td style="text-align:left">' + esc(r.paramRef) + '</td></tr>'
            ).join('') +
            '<tr class="is-total"><td style="text-align:left"><strong>五类需求侧资源聚合合计</strong></td><td>' + fmt(fx.resources.reduce((s, x) => s + x.rawWanKw, 0), 1) + '</td><td>综合有效折算</td><td><strong>' + fmt(fx.totalFirmShaveWanKw, 1) + '</strong></td><td>' + (fx.totalFirmShaveWanKw > 0 ? '100.0%' : '—') + '</td><td style="text-align:left">折占 ' + state.horizonYear + ' 年统调最高负荷 ' + fmt(fx.shavePctOfPeak, 2) + '%（不作达标判断）</td></tr>' +
          '</tbody></table></div>' +
        '</div>';

      mount.replaceChildren(wrap);

      bindById(wrap, 'b7-fd-reg', 'change', e => { state.regionId = e.target.value; state.importedDispatch = null; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-fd-yr', 'change', e => { state.horizonYear = Number(e.target.value); state.importedDispatch = null; state.notice = ''; redraw(); });
      bindById(wrap, 'b7-fd-pull', 'click', () => {
        const ml = bus().get('midlongForecast');
        const peak = ml?.['dispatchPeak' + state.horizonYear];
        if (ml?.regionId !== reg.id || !Number.isFinite(peak) || peak <= 0) {
          state.notice = '未导入：缺少同地区、同年中长期统调峰值。';
        } else {
          state.importedDispatch = peak;
          state.evHomeManagedPct = 0;
          state.evFastV2gPct = 0;
          state.notice = '已导入统调峰值。两项充电响应率已归零，以免重复扣减；仅可另计未包含的增量资源。';
        }
        redraw();
      });
      bindById(wrap, 'b7-fd-sea', 'change', e => { state.season = e.target.value; redraw(); });
      bindById(wrap, 'b7-fd-evh', 'change', e => { state.evHomeManagedPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-fd-evf', 'change', e => { state.evFastV2gPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-fd-aidc', 'change', e => { state.aidcBatchShiftPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-fd-hvac', 'change', e => { state.commHvacDrPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-fd-ind', 'change', e => { state.indFlexPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-fd-hrs', 'change', e => { state.peakCallHoursYr = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-fd-sync', 'click', () => {
        state.evHomeManagedPct = state.importedDispatch ? 0 : 60; state.evFastV2gPct = state.importedDispatch ? 0 : 35; state.aidcBatchShiftPct = 25; state.commHvacDrPct = 30; state.indFlexPct = 40; state.peakCallHoursYr = 40;
        state.notice = '已套用【电力技术经济基准参数对比】IEA/NREL/中电联核验同时率与广东/华东日前邀约响应补偿基准（' + fmt(verified.vppSubsidyKwh, 1) + ' 元/kWh，年调用 40h）。';
        redraw();
      });
      bindById(wrap, 'b7-fd-push', 'click', () => {
        if (reg.id === 'CSG' || state.horizonYear === 2026) {
          state.notice = '组合台仅对照全国及九省区 2030、2035 年典型日结果，当前地区或年份不适用。';
          redraw();
        } else openEnsemble(reg.id);
      });
      bindById(wrap, 'b7-fd-csv', 'click', () => {
        const headers = ['region', 'horizon_year', 'season', 'resource_name', 'raw_capacity_wan_kw', 'firm_peak_shaving_wan_kw', 'share_of_dispatch_peak_pct', 'parameter_basis', 'scenario_net_peak_before_wan_kw', 'scenario_net_peak_after_wan_kw', 'scenario_net_shave_wan_kw'];
        const rows = fx.resources.map(r => [
          reg.name, state.horizonYear, state.season, r.name, r.rawWanKw.toFixed(2), r.firmWanKw.toFixed(2),
          ((r.firmWanKw / Math.max(1, fx.dispatchPeakWanKw)) * 100).toFixed(3), r.paramRef,
          fx.netPeakBefore.toFixed(2), fx.netPeakAfter.toFixed(2), (fx.netPeakBefore - fx.netPeakAfter).toFixed(2)
        ]);
        downloadCSV('flexible-demand-response-' + reg.id + '-' + state.horizonYear + '.csv', headers, rows);
      });
    }

    redraw();
  }

  /* =========================================================================
   * 4. #tools/green-power-carbon — 产业“电—碳—算—氢”协同与绿电消纳核算台
   * ========================================================================= */
  async function greenPowerCarbon(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载分省发电结构与通道示意资料…</p>';
    const atlas = await loadJson('./assets/public-data/provincial-supply-demand-atlas.json');

    const provList = Object.values(atlas.provinces || {}).filter(p =>
      Number.isFinite(p.cleanPct) && p.cleanPct >= 0 && p.cleanPct <= 100
    ).sort((a, b) => (a.rank2025 || 99) - (b.rank2025 || 99));
    if (provList.length < 2) {
      mount.innerHTML = '<p role="status">有完整清洁发电占比的省区不足两个，暂停两地比较。</p>';
      return;
    }
    const corridors = atlas.corridors || [];

    const ARCH_PROJECTS = [
      {id: 'aidc_100mw', name: '万卡智算中心集群（100 MW IT · 全部投运 · 负载率 83% · PUE 1.18）', annualYiKwh: 100 * 0.83 * 1.18 * 8760 / 1e5, outputYiYuan: 125, flatLoadFactor: 0.83, scenarioSharePct: 80},
      {id: 'battery_export', name: '出口型锂电池与光伏组件制造基地（年产值 200 亿元）', annualYiKwh: 11.20, outputYiYuan: 200, flatLoadFactor: 0.76, scenarioSharePct: 65},
      {id: 'eaf_alu', name: '短流程电炉特钢 / 再生绿色铝材项目（年产值 150 亿元）', annualYiKwh: 21.50, outputYiYuan: 150, flatLoadFactor: 0.80, scenarioSharePct: 50},
      {id: 'green_h2_nh3', name: '风光绿电制氢合成氨基地（300 MW 柔性电解槽）', annualYiKwh: 13.80, outputYiYuan: 32, flatLoadFactor: 0.52, scenarioSharePct: 90}
    ];

    const state = {
      eastCode: '44',
      westCode: '53',
      projId: 'aidc_100mw',
      ppaGreenSharePct: 80, // % annual volumetric green PPA / green direct connection
      storage4hRatioPct: 25, // % 4h storage pairing assumption
      greenPremiumFenKwh: 2.2, // 分/kWh environmental green certificate/PPA premium
      carbonPriceYuanTon: 105, // 元/吨CO2 carbon market / CBAM shadow price
      eastExternal:0, westExternal:0, externalClean:50, eastPrice:0.50, westPrice:0.50,
      notice: ''
    };

    if (!provList.some(p => p.code === state.eastCode)) state.eastCode = provList.find(p => p.code !== state.westCode).code;
    if (!provList.some(p => p.code === state.westCode)) state.westCode = provList.find(p => p.code !== state.eastCode).code;
    if (provList.length < Object.keys(atlas.provinces).length) state.notice = '仅列有有效清洁发电占比的省区；缺数地区未参与比较。';

    // Use explicit assumptions only. Neither the coverage gap nor configured transmission
    // corridor volumes measure a province's physically delivered power purchases.
    function evalProvinceHub(prov, side) {
      const incoming = corridors.filter(c => c.to === prov.code);
      const external = state[side + 'External'];
      const blendedCleanPct = prov.cleanPct * (1 - external / 100) + state.externalClean * external / 100;
      const gridFactorKgPerKwh = 0.815 * (1 - blendedCleanPct / 100);
      const baseTariff = state[side + 'Price'];

      // Project accounting
      const proj = ARCH_PROJECTS.find(p => p.id === state.projId) || ARCH_PROJECTS[0];
      const ppaFrac = state.ppaGreenSharePct / 100;
      // Scenario only: contract coverage is assumed to have zero emissions.
      const netEmissionFactor = gridFactorKgPerKwh * (1 - ppaFrac);
      const annualCo2WanTon = (proj.annualYiKwh * 1e8 * netEmissionFactor) / 1e7; // 1e8 kWh * kg / 1000 / 10000 = 万吨
      const carbonIntensityTonPerWanYuan = (annualCo2WanTon) / Math.max(1, proj.outputYiYuan); // 万吨 / 亿元 = 吨CO2 / 万元产值

      // Illustrative score only: no hourly load, generation or dispatch series.
      // These weights are illustrative; the index enters neither emissions nor cost.
      const firmCleanBonus = blendedCleanPct > 70 ? 0.86 : 0.58;
      const rawIndex = Math.min(99, state.ppaGreenSharePct * firmCleanBonus + (100 - state.ppaGreenSharePct) * (blendedCleanPct / 100) * 0.6 + state.storage4hRatioPct * 0.52);
      const matchIndex = clamp(rawIndex, Math.min(blendedCleanPct, state.ppaGreenSharePct * 0.55), 98.5);

      // All-in unit electricity + green premium + storage + residual carbon cost (元/kWh)
      const greenPremYuan = ppaFrac * (state.greenPremiumFenKwh / 100);
      const storageAdderYuan = (state.storage4hRatioPct / 100) * 0.055;
      const carbonCostYuan = (netEmissionFactor / 1000) * state.carbonPriceYuanTon;
      const allInYuanPerKwh = baseTariff + greenPremYuan + storageAdderYuan + carbonCostYuan;
      const annualTotalCostYiYuan = proj.annualYiKwh * allInYuanPerKwh;

      return {
        prov,
        incoming, external,
        blendedCleanPct,
        gridFactorKgPerKwh,
        netEmissionFactor,
        annualCo2WanTon,
        carbonIntensityTonPerWanYuan,
        matchIndex,
        baseTariff,
        greenPremYuan,
        storageAdderYuan,
        carbonCostYuan,
        allInYuanPerKwh,
        annualTotalCostYiYuan
      };
    }

    function buildCompareSvg(east, west) {
      const W = 540, H = 245, padL = 62, padR = 24, padT = 22, padB = 38;
      const maxV = Math.max(east.allInYuanPerKwh, west.allInYuanPerKwh, 0.65) * 1.16;
      const yAt = v => padT + (1 - v / maxV) * (H - padT - padB);
      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = maxV * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + fmt(val, 2) + '</text>';
      }
      const hubs = [
        {label: east.prov.name + '（主选落地省）', d: east, cx: 185},
        {label: west.prov.name + '（协同对标枢纽）', d: west, cx: 375}
      ];
      const bars = hubs.map(h => {
        const segs = [
          {v: h.d.baseTariff, c: '#2E5E7D'},
          {v: h.d.greenPremYuan, c: '#0D6E5E'},
          {v: h.d.storageAdderYuan, c: '#D9A45B'},
          {v: h.d.carbonCostYuan, c: '#C96442'}
        ];
        let cum = 0;
        const bw = 74;
        const rects = segs.map(s => {
          const y0 = yAt(cum);
          cum += s.v;
          const y1 = yAt(cum);
          return '<rect x="' + (h.cx - bw / 2) + '" y="' + y1.toFixed(1) + '" width="' + bw + '" height="' + Math.max(0, y0 - y1).toFixed(1) + '" fill="' + s.c + '" rx="2"/>';
        }).join('');
        return rects +
          '<text x="' + h.cx + '" y="' + (yAt(cum) - 7).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1F1E1B">' + fmt(cum, 3) + ' 元/度</text>' +
          '<text x="' + h.cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="#2A2824">' + esc(h.label) + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="双省绿电与碳排放综合用能成本构成对比">' + grid + bars + '</svg>';
    }

    function buildMatchSvg(east, west) {
      const W = 540, H = 245, padL = 56, padR = 24, padT = 22, padB = 38;
      const yAt = v => padT + (1 - v / 100) * (H - padT - padB);
      let grid = '';
      [0, 25, 50, 80, 100].forEach(val => {
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="' + (val === 80 ? '#0D6E5E' : '#E6E1D6') + '" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + val + '%</text>';
      });
      const groups = [
        {name: '情景清洁电量占比', e: east.blendedCleanPct, w: west.blendedCleanPct, cx: 135},
        {name: '年度签约电量占比', e: state.ppaGreenSharePct, w: state.ppaGreenSharePct, cx: 285},
        {name: '未签约电量占比', e: 100-state.ppaGreenSharePct, w: 100-state.ppaGreenSharePct, cx: 435}
      ];
      const bars = groups.map(g => {
        const y0 = yAt(0);
        const ye = yAt(g.e), yw = yAt(g.w);
        return '<rect x="' + (g.cx - 28) + '" y="' + ye.toFixed(1) + '" width="24" height="' + Math.max(0, y0 - ye).toFixed(1) + '" fill="#2E5E7D" rx="2"/>' +
          '<text x="' + (g.cx - 16) + '" y="' + (ye - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#2E5E7D">' + fmt(g.e, 1) + '%</text>' +
          '<rect x="' + (g.cx + 4) + '" y="' + yw.toFixed(1) + '" width="24" height="' + Math.max(0, y0 - yw).toFixed(1) + '" fill="#0D6E5E" rx="2"/>' +
          '<text x="' + (g.cx + 16) + '" y="' + (yw - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#0D6E5E">' + fmt(g.w, 1) + '%</text>' +
          '<text x="' + g.cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#3A3630">' + esc(g.name) + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="电源结构和年度签约比例对比">' + grid + bars + '</svg>';
    }

    function redraw() {
      const pEast = atlas.provinces[state.eastCode];
      const pWest = atlas.provinces[state.westCode];
      const proj = ARCH_PROJECTS.find(p => p.id === state.projId) || ARCH_PROJECTS[0];
      const east = evalProvinceHub(pEast, 'east');
      const west = evalProvinceHub(pWest, 'west');
      const annualSavingYi = east.annualTotalCostYiYuan - west.annualTotalCostYiYuan;


      const assumptions = [
        ['eastExternal', '主选省外购电占比', 0, 100, 1, '%'], ['westExternal', '对标省外购电占比', 0, 100, 1, '%'],
        ['externalClean', '外购电中清洁电量占比（两地共用）', 0, 100, 1, '%'],
        ['eastPrice', '主选省基准电价', 0, 1.5, 0.01, '元/千瓦时'], ['westPrice', '对标省基准电价', 0, 1.5, 0.01, '元/千瓦时']
      ];
      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        synergyBarHtml(
          '两省用电排放与成本试算',
          '按省内清洁发电占比和自设外购电比例测算。发用电统计差额和通道配置不作为实际受电量。结果不用于碳核查或项目选址。',
          linkChip('#atlas', '数据：31省供需与跨省通道地图') +
          linkChip('#hotspot/aidc-power-2026', '热点：算力建设与算电协同') +
          linkChip('#knowledge/mechanisms', '知识：136号文与绿电直连机制') +
          linkChip('#tools/aidc-forecast', '联动：数据中心与算力用电需求推演'),
          '<button type="button" class="s2-btn is-ghost" id="b7-gp-csv">导出两地情景及参数 CSV</button>',
          state.notice
        ) +
        '<div class="s2-toolbar">' +
          '<label>主选落地省份 <select id="b7-gp-east">' +
            provList.map(p => '<option value="' + esc(p.code) + '"' + (p.code === state.eastCode ? ' selected' : '') + '>' + esc(p.name) + '（本地清洁 ' + fmt(p.cleanPct, 1) + '% · ' + esc(p.role) + '）</option>').join('') +
          '</select></label>' +
          '<label>协同对标枢纽省份 <select id="b7-gp-west">' +
            provList.map(p => '<option value="' + esc(p.code) + '"' + (p.code === state.westCode ? ' selected' : '') + '>' + esc(p.name) + '（本地清洁 ' + fmt(p.cleanPct, 1) + '% · 规上发电与用电比值 ' + fmt(p.selfSuff, 0) + '%）</option>').join('') +
          '</select></label>' +
          '<label>典型产业/算力载体 <select id="b7-gp-proj">' +
            ARCH_PROJECTS.map(p => '<option value="' + esc(p.id) + '"' + (p.id === state.projId ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') +
          '</select></label>' +
        '</div>' +
        '<details class="gov-guardrail-box"><summary>外购电、基准电价假设与计算说明（可调整）</summary>' +
          '<p>外购电占比默认均为零，表示只按省内发电结构演示，不代表两地没有外购电。两地电价默认相同，均为假设。按非清洁电量每千瓦时 0.815 千克二氧化碳折算，年度签约电量按零排放演示，未核验环境权益归属。</p>' +
          '<p>储能分摊按配比乘每千瓦时 0.055 元估算。示意指数（分）＝签约比例×权重＋未签约比例×清洁电量占比×0.6＋储能配比×0.52（各比例取小数，合计乘 100）。清洁电量占比超过 70% 时权重取 0.86，否则取 0.58；最高 98.5 分。这些系数未经实证标定，指数不参与排放和成本计算。</p>' +
          '<div class="s2-sliders">' + assumptions.map(([k,label,min,max,step,unit]) =>
            '<label class="s2-slider">' + label + '：' + state[k] + unit + '<input id="b7-gp-'+k+'" type="range" min="'+min+'" max="'+max+'" step="'+step+'" value="'+state[k]+'"></label>').join('') + '</div></details>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>' + esc(pEast.name) + ' 情景清洁电量占比</span><strong>' + fmt(east.blendedCleanPct, 1) + '<small>%</small></strong><em>假设排放因子 ' + fmt(east.gridFactorKgPerKwh, 3) + ' kgCO₂/kWh</em></div>' +
          '<div class="s2-kpi"><span>' + esc(pWest.name) + ' 情景清洁电量占比</span><strong style="color:#0D6E5E">' + fmt(west.blendedCleanPct, 1) + '<small>%</small></strong><em>假设排放因子 ' + fmt(west.gridFactorKgPerKwh, 3) + ' kgCO₂/kWh</em></div>' +
          '<div class="s2-kpi"><span>假设抵扣后的排放强度</span><strong>' + fmt(east.netEmissionFactor, 3) + ' / ' + fmt(west.netEmissionFactor, 3) + '</strong><em>kgCO₂/kWh（' + esc(pEast.name) + ' vs ' + esc(pWest.name) + '）</em></div>' +
          '<div class="s2-kpi"><span>年度签约绿电量（两地相同）</span><strong>' + fmt(proj.annualYiKwh * state.ppaGreenSharePct / 100, 2) + '<small>亿千瓦时</small></strong><em>无逐时供需曲线，不能认定逐时匹配</em></div>' +
          '<div class="s2-kpi"><span>两地情景度电成本</span><strong>' + fmt(east.allInYuanPerKwh, 3) + ' vs ' + fmt(west.allInYuanPerKwh, 3) + '<small>元</small></strong><em>含电能量 + 绿电溢价 + 储能分摊 + 残余碳成本</em></div>' +
          '<div class="s2-kpi"><span>跨区协同年综合用能成本差</span><strong style="color:' + (annualSavingYi >= 0 ? '#0D6E5E' : '#C96442') + '">' + signed(-annualSavingYi, 2) + '<small>亿元/年</small></strong><em>对标省较主选省每年' + (annualSavingYi >= 0 ? '节约 ' + fmt(annualSavingYi, 2) : '多支 ' + fmt(-annualSavingYi, 2)) + ' 亿元</em></div>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>绿电直连 / 多年期绿电 PPA 签约比例</span><output>' + state.ppaGreenSharePct + '%</output></div>' +
            '<input type="range" id="b7-gp-ppa" min="0" max="100" step="5" value="' + state.ppaGreenSharePct + '"><small>按年用电量设置，项目预设值不作为政策要求</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>源网荷储 4h 储能时序调节配比</span><output>' + state.storage4hRatioPct + '%</output></div>' +
            '<input type="range" id="b7-gp-sto" min="0" max="60" step="5" value="' + state.storage4hRatioPct + '"><small>储能配比仅影响示意指数和假设成本</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>绿证 / 绿电环境价值溢价</span><output>' + fmt(state.greenPremiumFenKwh, 1) + ' 分/kWh</output></div>' +
            '<input type="range" id="b7-gp-prem" min="0" max="8.0" step="0.2" value="' + state.greenPremiumFenKwh + '"><small>环境溢价随绿证供给与跨省绿电直连机制动态波动</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>影子碳价（假设值）</span><output>' + state.carbonPriceYuanTon + ' 元/吨CO₂</output></div>' +
            '<input type="range" id="b7-gp-co2" min="50" max="600" step="10" value="' + state.carbonPriceYuanTon + '"><small>仅作碳成本敏感性分析，不代表实际履约支出</small></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>两地情景度电成本构成（元/千瓦时）</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#2E5E7D;width:10px;height:10px;display:inline-block;margin-right:4px"></i>基准电能量与输配</span>' +
              '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>绿电环境溢价</span>' +
              '<span><i style="background:#D9A45B;width:10px;height:10px;display:inline-block;margin-right:4px"></i>时序储能配比</span>' +
              '<span><i style="background:#C96442;width:10px;height:10px;display:inline-block;margin-right:4px"></i>残余电碳成本</span>' +
            '</div>' +
            buildCompareSvg(east, west) +
          '</div>' +
          '<div class="s2-card"><h3>情景清洁电量占比及年度签约覆盖情况</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#2E5E7D;width:10px;height:10px;display:inline-block;margin-right:4px"></i>' + esc(pEast.name) + '</span>' +
              '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>' + esc(pWest.name) + '</span>' +
            '</div>' +
            buildMatchSvg(east, west) +
          '</div>' +
        '</div>' +
        '<div class="s2-card"><h3>“东数西算 / 东产西移”双省绿电消纳与用电碳排放成本定量比选台账（载体：' + esc(proj.name) + '）</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>对标维度</th><th>' + esc(pEast.name) + '（主选省）</th><th>' + esc(pWest.name) + '（对标省）</th><th>计算范围与备注</th></tr></thead><tbody>' +
            '<tr><td style="text-align:left">2025 全社会用电 / 规上发电与用电比值</td><td>' + fmt(pEast.demand2025, 0) + ' 亿度 / ' + fmt(pEast.selfSuff, 1) + '%</td><td>' + fmt(pWest.demand2025, 0) + ' 亿度 / ' + fmt(pWest.selfSuff, 1) + '%</td><td style="text-align:left">' + esc(pEast.role) + ' vs ' + esc(pWest.role) + '</td></tr>' +
            '<tr><td style="text-align:left">本地清洁发电占比 / 情景清洁电量占比</td><td>' + fmt(pEast.cleanPct, 1) + '% / <strong>' + fmt(east.blendedCleanPct, 1) + '%</strong></td><td>' + fmt(pWest.cleanPct, 1) + '% / <strong>' + fmt(west.blendedCleanPct, 1) + '%</strong></td><td style="text-align:left">' + (east.incoming.length ? '通道示意（不参与计算）：' + east.incoming.map(c => esc(c.label)).join('、') : '未列通道配置，不代表没有外购电') + '</td></tr>' +
            '<tr><td style="text-align:left">扣减 ' + state.ppaGreenSharePct + '% 绿电后年残余碳排放（万吨CO₂）</td><td>' + fmt(east.annualCo2WanTon, 2) + ' 万吨</td><td><strong style="color:#0D6E5E">' + fmt(west.annualCo2WanTon, 2) + ' 万吨</strong></td><td style="text-align:left">单位产值碳强度：' + fmt(east.carbonIntensityTonPerWanYuan, 3) + ' vs ' + fmt(west.carbonIntensityTonPerWanYuan, 3) + ' 吨CO₂/万元</td></tr>' +
            '<tr><td style="text-align:left">绿电匹配示意指数</td><td>' + fmt(east.matchIndex, 1) + ' 分</td><td><strong>' + fmt(west.matchIndex, 1) + ' 分</strong></td><td style="text-align:left">非逐时匹配率，系数与算法见上方计算说明</td></tr>' +
            '<tr class="is-total"><td style="text-align:left"><strong>项目年综合电碳总支出（年用电 ' + fmt(proj.annualYiKwh, 2) + ' 亿度）</strong></td><td><strong>' + fmt(east.annualTotalCostYiYuan, 2) + ' 亿元/年</strong></td><td><strong style="color:#0D6E5E">' + fmt(west.annualTotalCostYiYuan, 2) + ' 亿元/年</strong></td><td style="text-align:left">两地仅比较给定假设下的成本，不作为项目选址意见。</td></tr>' +
          '</tbody></table></div>' +
        '</div>';

      mount.replaceChildren(wrap);

      for (const [key] of assumptions) bindById(wrap, 'b7-gp-'+key, 'change', e => {
        state[key] = Number(e.target.value);
        redraw();
        const input = mount.querySelector('#b7-gp-'+key);
        if (input?.closest) { input.closest('details').open = true; input.focus({preventScroll:true}); }
      });
      bindById(wrap, 'b7-gp-east', 'change', e => { state.eastCode = e.target.value; redraw(); });
      bindById(wrap, 'b7-gp-west', 'change', e => { state.westCode = e.target.value; redraw(); });
      bindById(wrap, 'b7-gp-proj', 'change', e => {
        state.projId = e.target.value;
        const p = ARCH_PROJECTS.find(x => x.id === state.projId);
        if (p) state.ppaGreenSharePct = p.scenarioSharePct;
        redraw();
      });
      bindById(wrap, 'b7-gp-ppa', 'change', e => { state.ppaGreenSharePct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-sto', 'change', e => { state.storage4hRatioPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-prem', 'change', e => { state.greenPremiumFenKwh = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-co2', 'change', e => { state.carbonPriceYuanTon = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-csv', 'click', () => {
        const headers = ['province', 'role', 'local_clean_pct', 'blended_clean_pct', 'assumed_external_pct','assumed_external_clean_pct','assumed_tariff_yuan_kwh','scenario_factor_kg_kwh','scenario_factor_after_ppa_kg_kwh','heuristic_index_not_hourly', 'all_in_cost_yuan_kwh', 'annual_project_cost_yi_yuan', 'project_id','annual_demand_yi_kwh','contract_share_pct','storage_share_pct','green_premium_fen_kwh','shadow_carbon_yuan_t','assumed_fossil_kg_kwh','assumed_storage_yuan_kwh','scope'];
        const rows = [east, west].map(h => [
          h.prov.name, h.prov.role, h.prov.cleanPct, h.blendedCleanPct.toFixed(2),
          h.external, state.externalClean, h.baseTariff, h.gridFactorKgPerKwh.toFixed(4), h.netEmissionFactor.toFixed(4),
          h.matchIndex.toFixed(2), h.allInYuanPerKwh.toFixed(4), h.annualTotalCostYiYuan.toFixed(3),
          proj.id, proj.annualYiKwh.toFixed(6), state.ppaGreenSharePct, state.storage4hRatioPct,
          state.greenPremiumFenKwh, state.carbonPriceYuanTon, 0.815, 0.055, '情景演示，非实绩或正式碳核算'
        ]);
        downloadCSV('green-power-carbon-scenario-' + pEast.code + '-vs-' + pWest.code + '.csv', headers, rows);
      });
    }

    redraw();
  }

  /* =========================================================================
   * 5. #tools/model-ensemble — 多模型预测交叉对账与工具链总控台
   * ========================================================================= */
  // Only an explicit import changes the calculation inputs. Visiting another
  // tool can replace its candidate run, never a previously confirmed copy.
  async function hourlyFlex(mount) {
    mount.innerHTML = '<p role="status">正在读取地区负荷与需求响应参数…</p>';
    try {
      const [ds, vp] = await Promise.all([
        loadJson('./data/forecast/dual-scale-forecast-benchmarks.json'),
        loadJson('./data/literature/verified-parameters.json')
      ]);
      window.FlexStudy.render(mount, ds, vp, bus());
    } catch (e) {
      bus().publish('flexDemand', {});
      mount.innerHTML = '<p role="alert">需求响应试算未加载。' + esc(e.message) + '</p>';
    }
  }

  /* =========================================================================
   * 4. #tools/green-power-carbon — 产业“电—碳—算—氢”协同与绿电消纳核算台
   * ========================================================================= */
  async function annualSupply(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在加载 31 省区源荷清洁比重与 17 条跨省通道、10 大现货交易中心台账及 16 部门电耗矩阵…</p>';
    const [atlas, spotLedger, ioData] = await Promise.all([
      loadJson('./assets/public-data/provincial-supply-demand-atlas.json'),
      loadJson('./data/knowledge/provincial-spot-ledger.json'),
      loadJson('./data/ingest/china-io-power-linkage-2020.json')
    ]);

    const provList = Object.values(atlas.provinces || {}).sort((a, b) => (a.rank2025 || 99) - (b.rank2025 || 99));
    const corridors = atlas.corridors || [];

    const ARCH_PROJECTS = [
      {id: 'aidc_100mw', name: '万卡智算中心集群（100 MW IT 负荷 · 液冷 PUE 1.18）', annualYiKwh: 8.65, outputYiYuan: 125, flatLoadFactor: 0.83, policyGreenTargetPct: 80},
      {id: 'battery_export', name: '出口型锂电池与光伏组件制造基地（年产值 200 亿元）', annualYiKwh: 11.20, outputYiYuan: 200, flatLoadFactor: 0.76, policyGreenTargetPct: 65},
      {id: 'eaf_alu', name: '短流程电炉特钢 / 再生绿色铝材项目（年产值 150 亿元）', annualYiKwh: 21.50, outputYiYuan: 150, flatLoadFactor: 0.80, policyGreenTargetPct: 50},
      {id: 'green_h2_nh3', name: '风光绿电制氢合成氨基地（300 MW 柔性电解槽）', annualYiKwh: 13.80, outputYiYuan: 32, flatLoadFactor: 0.52, policyGreenTargetPct: 90}
    ];

    const state = {
      eastCode: '44', // 广东
      westCode: '53', // 云南高比例水风光清洁送端（可切换贵州52 / 内蒙古15 / 四川51 / 青海63）
      projId: 'aidc_100mw',
      ppaGreenSharePct: 80, // % annual volumetric green PPA / green direct connection
      storage4hRatioPct: 25, // 年度成本情景的储能配比
      greenPremiumFenKwh: 2.2, // 分/kWh environmental green certificate/PPA premium
      carbonPriceYuanTon: 105, // 元/吨CO2 carbon market / CBAM shadow price
      notice: ''
    };

    function evalProvinceHub(prov) {
      // Compute physical supply clean share blending local generation + incoming UHV corridors from donor provinces!
      const incoming = corridors.filter(c => c.to === prov.code);
      let corridorVol = 0;
      let corridorCleanVol = 0;
      incoming.forEach(c => {
        const donor = atlas.provinces[c.from];
        const dClean = donor ? (donor.cleanPct / 100) : 0.65;
        corridorVol += c.vol;
        corridorCleanVol += c.vol * dClean;
      });
      const localUsed = Math.max(100, prov.demand2025 - Math.max(0, prov.netImport));
      const importUsed = Math.max(0, prov.netImport);
      const importCleanRatio = corridorVol > 0 ? (corridorCleanVol / corridorVol) : ((prov.cleanPct + 55) / 200);
      const blendedCleanPct = clamp(((localUsed * (prov.cleanPct / 100) + importUsed * importCleanRatio) / Math.max(1, localUsed + importUsed)) * 100, 8, 96);

      // Residual fossil emission factor: thermal mix ~0.815 kgCO2/kWh * (1 - blendedCleanPct/100)
      const gridFactorKgPerKwh = 0.815 * (1 - blendedCleanPct / 100);

      // Base industrial/large-user delivered electricity price benchmark differentiated by role/clean/hydro-wind endowment (元/kWh)
      const baseTariff = prov.netImport < -800
        ? (prov.cleanPct > 70 ? 0.375 : 0.355) // Core clean/coal-wind exporting bases (YN, SC, NM, XJ, QH, NX, GZ)
        : (prov.netImport < 0 ? 0.415 : 0.535 - Math.min(0.06, (prov.cleanPct / 100) * 0.08));

      // Project accounting
      const proj = ARCH_PROJECTS.find(p => p.id === state.projId) || ARCH_PROJECTS[0];
      const ppaFrac = state.ppaGreenSharePct / 100;
      // 项目层面的简化成本情景，不能作凭证认定或逐时交付结论。
      const netEmissionFactor = gridFactorKgPerKwh * (1 - ppaFrac);
      const annualCo2WanTon = (proj.annualYiKwh * 1e8 * netEmissionFactor) / 1e7; // 1e8 kWh * kg / 1000 / 10000 = 万吨
      const carbonIntensityTonPerWanYuan = (annualCo2WanTon) / Math.max(1, proj.outputYiYuan); // 万吨 / 亿元 = 吨CO2 / 万元产值

      // All-in unit electricity + green premium + storage + residual carbon cost (元/kWh)
      const greenPremYuan = ppaFrac * (state.greenPremiumFenKwh / 100);
      const storageAdderYuan = (state.storage4hRatioPct / 100) * 0.055;
      const carbonCostYuan = (netEmissionFactor / 1000) * state.carbonPriceYuanTon;
      const allInYuanPerKwh = baseTariff + greenPremYuan + storageAdderYuan + carbonCostYuan;
      const annualTotalCostYiYuan = proj.annualYiKwh * allInYuanPerKwh;

      return {
        prov,
        incoming,
        blendedCleanPct,
        gridFactorKgPerKwh,
        netEmissionFactor,
        annualCo2WanTon,
        carbonIntensityTonPerWanYuan,
        baseTariff,
        greenPremYuan,
        storageAdderYuan,
        carbonCostYuan,
        allInYuanPerKwh,
        annualTotalCostYiYuan
      };
    }

    function buildCompareSvg(east, west) {
      const W = 540, H = 245, padL = 62, padR = 24, padT = 22, padB = 38;
      const maxV = Math.max(east.allInYuanPerKwh, west.allInYuanPerKwh, 0.65) * 1.16;
      const yAt = v => padT + (1 - v / maxV) * (H - padT - padB);
      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = maxV * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + fmt(val, 2) + '</text>';
      }
      const hubs = [
        {label: east.prov.name + '（主选落地省）', d: east, cx: 185},
        {label: west.prov.name + '（协同对标枢纽）', d: west, cx: 375}
      ];
      const bars = hubs.map(h => {
        const segs = [
          {v: h.d.baseTariff, c: '#2E5E7D'},
          {v: h.d.greenPremYuan, c: '#0D6E5E'},
          {v: h.d.storageAdderYuan, c: '#D9A45B'},
          {v: h.d.carbonCostYuan, c: '#C96442'}
        ];
        let cum = 0;
        const bw = 74;
        const rects = segs.map(s => {
          const y0 = yAt(cum);
          cum += s.v;
          const y1 = yAt(cum);
          return '<rect x="' + (h.cx - bw / 2) + '" y="' + y1.toFixed(1) + '" width="' + bw + '" height="' + Math.max(1, y0 - y1).toFixed(1) + '" fill="' + s.c + '" rx="2"/>';
        }).join('');
        return rects +
          '<text x="' + h.cx + '" y="' + (yAt(cum) - 7).toFixed(1) + '" text-anchor="middle" font-size="11.5" font-weight="700" fill="#1F1E1B">' + fmt(cum, 3) + ' 元/度</text>' +
          '<text x="' + h.cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="#2A2824">' + esc(h.label) + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="双省绿电与碳排放综合用能成本构成对比">' + grid + bars + '</svg>';
    }

    function buildMatchSvg(east, west) {
      const W = 540, H = 245, padL = 56, padR = 24, padT = 22, padB = 38;
      const yAt = v => padT + (1 - v / 100) * (H - padT - padB);
      let grid = '';
      [0, 25, 50, 80, 100].forEach(val => {
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="' + (val === 80 ? '#0D6E5E' : '#E6E1D6') + '" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + val + '%</text>';
      });
      const groups = [
        {name: '含外电清洁比例估算', e: east.blendedCleanPct, w: west.blendedCleanPct, cx: 165},
        {name: '年度绿电签约比例', e: state.ppaGreenSharePct, w: state.ppaGreenSharePct, cx: 395}
      ];
      const bars = groups.map(g => {
        const y0 = yAt(0);
        const ye = yAt(g.e), yw = yAt(g.w);
        return '<rect x="' + (g.cx - 28) + '" y="' + ye.toFixed(1) + '" width="24" height="' + Math.max(1, y0 - ye).toFixed(1) + '" fill="#2E5E7D" rx="2"/>' +
          '<text x="' + (g.cx - 16) + '" y="' + (ye - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#2E5E7D">' + fmt(g.e, 1) + '%</text>' +
          '<rect x="' + (g.cx + 4) + '" y="' + yw.toFixed(1) + '" width="24" height="' + Math.max(1, y0 - yw).toFixed(1) + '" fill="#0D6E5E" rx="2"/>' +
          '<text x="' + (g.cx + 16) + '" y="' + (yw - 5).toFixed(1) + '" text-anchor="middle" font-size="10" font-weight="700" fill="#0D6E5E">' + fmt(g.w, 1) + '%</text>' +
          '<text x="' + g.cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10.5" font-weight="600" fill="#3A3630">' + esc(g.name) + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="含外电清洁供电比例估算与年度绿电签约比例">' + grid + bars + '</svg>';
    }

    function redraw() {
      const pEast = atlas.provinces[state.eastCode] || atlas.provinces['44'];
      const pWest = atlas.provinces[state.westCode] || atlas.provinces['52'];
      const proj = ARCH_PROJECTS.find(p => p.id === state.projId) || ARCH_PROJECTS[0];
      const east = evalProvinceHub(pEast);
      const west = evalProvinceHub(pWest);
      const regionIds={'44':'gd','45':'gx','52':'gz','53':'yn','46':'hn'};
      const a=regionIds[pWest.code],b=regionIds[pEast.code];
      const pair=a&&b&&a!==b;
      const link='#load/match'+(pair?'/'+a+'-'+b:'');
      const linkText=pair?'用'+esc(pWest.name)+'和'+esc(pEast.name)+'的风光与负荷情景开展逐时比较':'进入五省区示例，或导入本地逐时数据';
      const annualSavingYi = east.annualTotalCostYiYuan - west.annualTotalCostYiYuan;
      const natSpot = spotLedger.nationalSummary2026Ytd10 || {};

      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        synergyBarHtml(
          '项目年度采购与成本比较',
          '按省内发电结构、跨省来电和年度签约比例估算项目成本。简化排放情景假设签约部分按零计入，不代表实际凭证抵扣或省级考核结果。',
          linkChip('#atlas', '数据：31省供需与跨省通道地图') +
          linkChip('#hotspot/aidc-power-2026', '热点：算力建设与算电协同') +
          linkChip('#knowledge/mechanisms', '知识：136号文与绿电直连机制') +
          linkChip('#tools/aidc-forecast', '联动：数据中心与算力用电需求推演'),
          '<button type="button" class="s2-btn is-ghost" id="b7-gp-csv">导出双省绿电与碳排放因子比选 CSV</button>',
          state.notice
        ) +
        '<div class="ms-jump"><a href="'+link+'">'+linkText+' →</a>　只传递地区选择，项目年度采购量不折算成逐时供电。</div>'+
        '<div class="s2-toolbar">' +
          '<label>主选落地省份 <select id="b7-gp-east">' +
            provList.map(p => '<option value="' + esc(p.code) + '"' + (p.code === state.eastCode ? ' selected' : '') + '>' + esc(p.name) + '（本地清洁 ' + fmt(p.cleanPct, 1) + '% · ' + esc(p.role) + '）</option>').join('') +
          '</select></label>' +
          '<label>协同对标枢纽省份 <select id="b7-gp-west">' +
            provList.map(p => '<option value="' + esc(p.code) + '"' + (p.code === state.westCode ? ' selected' : '') + '>' + esc(p.name) + '（本地清洁 ' + fmt(p.cleanPct, 1) + '% · 自给率 ' + fmt(p.selfSuff, 0) + '%）</option>').join('') +
          '</select></label>' +
          '<label>典型产业/算力载体 <select id="b7-gp-proj">' +
            ARCH_PROJECTS.map(p => '<option value="' + esc(p.id) + '"' + (p.id === state.projId ? ' selected' : '') + '>' + esc(p.name) + '</option>').join('') +
          '</select></label>' +
        '</div>' +
        '<div class="s2-kpis">' +
          '<div class="s2-kpi"><span>' + esc(pEast.name) + ' 含外电综合清洁率</span><strong>' + fmt(east.blendedCleanPct, 1) + '<small>%</small></strong><em>电网物理基准因子 ' + fmt(east.gridFactorKgPerKwh, 3) + ' kgCO₂/kWh</em></div>' +
          '<div class="s2-kpi"><span>' + esc(pWest.name) + ' 含外电综合清洁率</span><strong style="color:#0D6E5E">' + fmt(west.blendedCleanPct, 1) + '<small>%</small></strong><em>电网物理基准因子 ' + fmt(west.gridFactorKgPerKwh, 3) + ' kgCO₂/kWh</em></div>' +
          '<div class="s2-kpi"><span>项目用电排放因子情景值</span><strong>' + fmt(east.netEmissionFactor, 3) + ' / ' + fmt(west.netEmissionFactor, 3) + '</strong><em>kgCO₂/kWh（' + esc(pEast.name) + ' vs ' + esc(pWest.name) + '）</em></div>' +
          '<div class="s2-kpi"><span>年度绿电签约比例</span><strong>'+fmt(state.ppaGreenSharePct,1)+'%</strong><em>逐时匹配另需同期出力与负荷</em></div>' +
          '<div class="s2-kpi"><span>双省全口径综合电碳度电成本</span><strong>' + fmt(east.allInYuanPerKwh, 3) + ' vs ' + fmt(west.allInYuanPerKwh, 3) + '<small>元</small></strong><em>含电能量 + 绿电溢价 + 储能分摊 + 残余碳成本</em></div>' +
          '<div class="s2-kpi"><span>跨区协同年综合用能成本差</span><strong style="color:' + (annualSavingYi >= 0 ? '#0D6E5E' : '#C96442') + '">' + signed(-annualSavingYi, 2) + '<small>亿元/年</small></strong><em>对标省较主选省每年' + (annualSavingYi >= 0 ? '节约 ' + fmt(annualSavingYi, 2) : '多支 ' + fmt(-annualSavingYi, 2)) + ' 亿元</em></div>' +
        '</div>' +
        '<div class="s2-sliders">' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>绿电直连 / 多年期绿电 PPA 签约比例</span><output>' + state.ppaGreenSharePct + '%</output></div>' +
            '<input type="range" id="b7-gp-ppa" min="0" max="100" step="5" value="' + state.ppaGreenSharePct + '"><small>用于本项目年度采购假设</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>源网荷储 4h 储能时序调节配比</span><output>' + state.storage4hRatioPct + '%</output></div>' +
            '<input type="range" id="b7-gp-sto" min="0" max="60" step="5" value="' + state.storage4hRatioPct + '"><small>仅影响本页储能成本，逐时放电取决于可用库存</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>绿证 / 绿电环境价值溢价</span><output>' + fmt(state.greenPremiumFenKwh, 1) + ' 分/kWh</output></div>' +
            '<input type="range" id="b7-gp-prem" min="0" max="8.0" step="0.2" value="' + state.greenPremiumFenKwh + '"><small>环境溢价随绿证供给与跨省绿电直连机制动态波动</small></div>' +
          '<div class="s2-slider"><div class="s2-slider-top"><span>碳市场配额 / 出口碳关税影子碳价</span><output>' + state.carbonPriceYuanTon + ' 元/吨CO₂</output></div>' +
            '<input type="range" id="b7-gp-co2" min="50" max="600" step="10" value="' + state.carbonPriceYuanTon + '"><small>全国碳市场百元基准至欧盟 CBAM 出口链高碳价压力测试</small></div>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>双省全口径综合度电用能成本拆解（元/千瓦时）</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#2E5E7D;width:10px;height:10px;display:inline-block;margin-right:4px"></i>基准电能量与输配</span>' +
              '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>绿电环境溢价</span>' +
              '<span><i style="background:#D9A45B;width:10px;height:10px;display:inline-block;margin-right:4px"></i>时序储能配比</span>' +
              '<span><i style="background:#C96442;width:10px;height:10px;display:inline-block;margin-right:4px"></i>残余电碳成本</span>' +
            '</div>' +
            buildCompareSvg(east, west) +
          '</div>' +
          '<div class="s2-card"><h3>含外电清洁供电比例估算与年度绿电签约比例</h3>' +
            '<div class="s2-legend">' +
              '<span><i style="background:#2E5E7D;width:10px;height:10px;display:inline-block;margin-right:4px"></i>' + esc(pEast.name) + '</span>' +
              '<span><i style="background:#0D6E5E;width:10px;height:10px;display:inline-block;margin-right:4px"></i>' + esc(pWest.name) + '</span>' +
            '</div>' +
            buildMatchSvg(east, west) +
          '</div>' +
        '</div>' +
        '<div class="s2-card"><h3>“东数西算 / 东产西移”双省绿电消纳与用电碳排放成本定量比选台账（载体：' + esc(proj.name) + '）</h3>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>对标维度</th><th>' + esc(pEast.name) + '（主选省）</th><th>' + esc(pWest.name) + '（对标省）</th><th>两地差值与产业协同规划启示</th></tr></thead><tbody>' +
            '<tr><td style="text-align:left">2025 全社会用电 / 发电自给率</td><td>' + fmt(pEast.demand2025, 0) + ' 亿度 / ' + fmt(pEast.selfSuff, 1) + '%</td><td>' + fmt(pWest.demand2025, 0) + ' 亿度 / ' + fmt(pWest.selfSuff, 1) + '%</td><td style="text-align:left">' + esc(pEast.role) + ' vs ' + esc(pWest.role) + '</td></tr>' +
            '<tr><td style="text-align:left">本地清洁发电占比 / 含跨省通道综合清洁率</td><td>' + fmt(pEast.cleanPct, 1) + '% / <strong>' + fmt(east.blendedCleanPct, 1) + '%</strong></td><td>' + fmt(pWest.cleanPct, 1) + '% / <strong>' + fmt(west.blendedCleanPct, 1) + '%</strong></td><td style="text-align:left">' + (east.incoming.length ? pEast.name + '计入 ' + east.incoming.map(c => c.label).join('、') + ' 清洁来电' : '以省内电源及区域联络线平衡为主') + '</td></tr>' +
            '<tr><td style="text-align:left">扣减 ' + state.ppaGreenSharePct + '% 绿电后年残余碳排放（万吨CO₂）</td><td>' + fmt(east.annualCo2WanTon, 2) + ' 万吨</td><td><strong style="color:#0D6E5E">' + fmt(west.annualCo2WanTon, 2) + ' 万吨</strong></td><td style="text-align:left">单位产值碳强度：' + fmt(east.carbonIntensityTonPerWanYuan, 3) + ' vs ' + fmt(west.carbonIntensityTonPerWanYuan, 3) + ' 吨CO₂/万元</td></tr>' +
            '<tr><td style="text-align:left">逐时匹配</td><td colspan="3"><a href="'+link+'">'+linkText+' →</a></td></tr>' +
            '<tr class="is-total"><td style="text-align:left"><strong>项目年综合电碳总支出（年用电 ' + fmt(proj.annualYiKwh, 2) + ' 亿度）</strong></td><td><strong>' + fmt(east.annualTotalCostYiYuan, 2) + ' 亿元/年</strong></td><td><strong style="color:#0D6E5E">' + fmt(west.annualTotalCostYiYuan, 2) + ' 亿元/年</strong></td><td style="text-align:left">建议：低时延推理/终端贴近 ' + esc(pEast.name) + '，高载能预训练/绿电冶炼/绿氢布局 ' + esc(pWest.name) + '</td></tr>' +
          '</tbody></table></div>' +
        '</div>';

      mount.replaceChildren(wrap);

      bindById(wrap, 'b7-gp-east', 'change', e => { state.eastCode = e.target.value; redraw(); });
      bindById(wrap, 'b7-gp-west', 'change', e => { state.westCode = e.target.value; redraw(); });
      bindById(wrap, 'b7-gp-proj', 'change', e => {
        state.projId = e.target.value;
        const p = ARCH_PROJECTS.find(x => x.id === state.projId);
        if (p) state.ppaGreenSharePct = p.policyGreenTargetPct;
        redraw();
      });
      bindById(wrap, 'b7-gp-ppa', 'change', e => { state.ppaGreenSharePct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-sto', 'change', e => { state.storage4hRatioPct = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-prem', 'change', e => { state.greenPremiumFenKwh = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-co2', 'change', e => { state.carbonPriceYuanTon = Number(e.target.value); redraw(); });
      bindById(wrap, 'b7-gp-csv', 'click', () => {
        const headers = ['province', 'role', 'local_clean_pct', 'blended_clean_pct', 'grid_factor_kg_kwh', 'net_factor_after_ppa_kg_kwh', 'annual_ppa_pct', 'all_in_cost_yuan_kwh', 'annual_project_cost_yi_yuan'];
        const rows = [east, west].map(h => [
          h.prov.name, h.prov.role, h.prov.cleanPct, h.blendedCleanPct.toFixed(2),
          h.gridFactorKgPerKwh.toFixed(4), h.netEmissionFactor.toFixed(4),
          state.ppaGreenSharePct.toFixed(2), h.allInYuanPerKwh.toFixed(4), h.annualTotalCostYiYuan.toFixed(3)
        ]);
        downloadCSV('green-power-carbon-compute-' + pEast.code + '-vs-' + pWest.code + '.csv', headers, rows);
      });
    }

    redraw();
  }

  /* =========================================================================
   * 5. #tools/model-ensemble — 多模型预测交叉对账与工具链总控台
   * ========================================================================= */
  // 仅比较同地区、同水平年的三个有效模型输出。极差率不能代替预测误差。
  function compareModels(values, weights) {
    const ok = a => Array.isArray(a) && a.length === 3;
    if (!ok(values) || !ok(weights)) throw new Error('需三个模型输入及对应权重');
    const missing = ['A','B','C'].filter((_,i)=>!Number.isFinite(values[i]) || values[i]<=0);
    const sum = weights.reduce((s,x)=>s+x,0);
    const invalid = !weights.every(w=>Number.isFinite(w) && w>=0) || !(sum>0);
    if (missing.length || invalid) return {missing, invalid, ens:null, spreadPct:null, close:null,
      text:invalid ? '权重合计须大于零。' : '模型 ' + missing.join('、') + ' 来源缺失，暂不判断三项结果的离散程度。'};
    const ens = values.reduce((s,x,i)=>s+x*weights[i],0) / sum;
    const lo = Math.min(...values), hi = Math.max(...values);
    const spreadPct = (hi-lo) / ens * 100;
    return {missing, invalid, ens, lo, hi, spreadPct, close:spreadPct<4,
      text:'极差率为 ' + fmt(spreadPct,2) + '%，' + (spreadPct<4 ? '低于' : '达到或超过') +
        '本页设定的 4% 参考线。请核对基期、产业增速和新增负荷计入范围，预测精度仍需用后续实绩检验。'};
  }


  function ensembleSelection() {
    return bus().get('ensembleSelection') || {
      toolId: 'model-ensemble', label: '组合台 · 手动导入的情景',
      regionId: 'CN', byRegion: {}
    };
  }

  function openEnsemble(regionId) {
    bus().publish('ensembleSelection', {...ensembleSelection(), regionId});
    location.hash = '#tools/model-ensemble';
  }

  async function modelEnsemble(mount) {
    mount.innerHTML = '<p class="b1-loading" role="status">正在核对地区、基期及规划参考值…</p>';
    const dsData = await loadJson('./data/forecast/dual-scale-forecast-benchmarks.json');
    const regionsMid = (dsData.regionsMidLong || []).filter(r => r.id !== 'CSG');
    const state = {...ensembleSelection()};
    const models = [
      {key: 'econCoupling', id: 'regionCode', field: 'elec', title: 'A 产电耦合', control: 'wa'},
      {key: 'midlongForecast', id: 'regionId', field: 'demand', title: 'B 中长期去重', control: 'wb'},
      {key: 'leapForecast', id: 'archId', field: 'elec', title: 'C LEAP 终端部门', control: 'wc'}
    ];
    const positive = v => Number.isFinite(v) && v > 0;
    const num = (v, d = 0) => Number.isFinite(v) ? fmt(v, d) : '—';
    const years = [2025, 2028, 2030, 2035];
    let notice = '';

    function importRuns() {
      const runs = {}, rejected = [];
      for (const m of [...models, {key: 'flexDemand', id: 'regionId', title: '需求响应'}]) {
        const run = bus().get(m.key);
        if (!run) continue;
        if (run[m.id] !== state.regionId) {
          rejected.push(m.title + '地区不符');
          continue;
        }
        if (m.key === 'flexDemand' && (![2030, 2035].includes(run.horizonYear) || !['summer', 'winter'].includes(run.season) ||
            !positive(run.netPeakBefore) || !positive(run.netPeakAfter))) {
          rejected.push('需求响应缺少同年调节前后净峰');
          continue;
        }
        runs[m.key] = {...run};
      }
      notice = '本地区已导入 ' + models.filter(m => runs[m.key]).length + ' 个电量模型。' +
        (rejected.length ? '未导入：' + rejected.join('、') + '。' : '');
      save({runs});
    }

    function synthesizeRegion(rm) {
      const {runs = {}, weights: rawWeights = [35, 35, 30], showFlex = false} = state.byRegion[rm.id] || {};
      const ml = runs.midlongForecast;
      const flex = showFlex ? runs.flexDemand : null;
      const base = rm.base2025?.totalDemandYiKwh;
      const sum = rawWeights.reduce((a, b) => a + b, 0);
      const active = models.map((_, i) => i).filter(i => rawWeights[i] > 0);
      const weights = rawWeights.map(w => sum > 0 ? w / sum : null);
      const series = models.map(m => {
        const run = runs[m.key];
        return years.map(year => {
          // B's base is the selected entry in the same benchmark file, not
          // an interpolation of its 2030 result. Missing horizons stay blank.
          if (!run) return null;
          const value = year === 2025 && run === ml && !('demand2025' in ml) ? base : run[m.field + year];
          return positive(value) ? value : null;
        });
      });
      const incompatible = models.map((_, i) => positive(base) && positive(series[i][0]) && Math.abs(series[i][0] - base) > 0.005);
      const baseMismatch = active.some(i => incompatible[i]);
      const horizons = years.map((year, idx) => {
        const values = series.map(row => row[idx]);
        const absent = active.filter(i => !positive(values[i]) || !positive(series[i][0]));
        const ref = rm.officialPlanOverlay?.pointsDemandYiKwh?.[year];
        const h = {year, values, planAnchor: positive(ref) ? ref : null};
        if (year === 2025) return {...h, status: '基期对照，不参与组合'};
        if (!sum) return {...h, status: '权重全为零，不能计算'};
        if (active.length < 2) return {...h, status: '至少两个模型的权重须大于零'};
        if (!positive(base)) return {...h, status: '地区基期缺失'};
        const issues = [];
        if (absent.length) issues.push('结果或基期缺失：' + absent.map(i => models[i].title).join('、'));
        if (baseMismatch) issues.push('2025 年基期不一致，暂停组合');
        if (issues.length) return {...h, status: issues.join('；')};
        const ens = active.reduce((s, i) => s + weights[i] * values[i], 0);
        const lo = Math.min(...active.map(i => values[i]));
        const hi = Math.max(...active.map(i => values[i]));
        if (!positive(ens)) return {...h, status: '加权结果无效'};
        const spreadPct = Number(((hi - lo) / ens * 100).toFixed(2));
        const status = (spreadPct < 4 ? '低于' : spreadPct > 4 ? '高于' : '等于') + ' 4%';
        return {...h, ens, lo, hi, spreadPct, status};
      });
      // Peak loads have a different boundary than annual energy. Compare
      // B's own peaks and the two points from the same flexible-load curve;
      // do not subtract a portfolio's nominal capacity from another model.
      const peaks = [2030, 2035].map(year => ({year,
        whole: positive(ml?.['wholePeak' + year]) ? ml['wholePeak' + year] : null,
        dispatch: positive(ml?.['dispatchPeak' + year]) ? ml['dispatchPeak' + year] : null,
        before: flex?.horizonYear === year ? flex.netPeakBefore : null,
        after: flex?.horizonYear === year ? flex.netPeakAfter : null
      }));
      return {runs, horizons, peaks, weights, active, rawWeights, showFlex, incompatible};
    }

    function buildEnsembleSvg(syn) {
      const hs = syn.horizons.filter(h => h.ens);
      const W = 540, H = 250, padL = 56, padR = 22, padT = 20, padB = 34;
      const vals = hs.flatMap(h => [h.lo, h.hi, h.planAnchor || h.ens]);
      const yMin = Math.min(...vals) * 0.94;
      const yMax = Math.max(...vals) * 1.05;
      const xAt = yr => padL + 35 + ((yr - 2028) / 7) * (W - padL - padR - 70);
      const yAt = v => padT + (1 - (v - yMin) / Math.max(1, yMax - yMin)) * (H - padT - padB);

      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = yMin + (yMax - yMin) * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + fmt(val, 0) + '</text>';
      }
      const xTicks = hs.map(h => '<text x="' + xAt(h.year).toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" font-size="11" font-weight="600" fill="#4A463F">' + h.year + '</text>').join('');
      const colors = ['#2E5E7D', '#8A6A3A', '#5E948B'];
      const points = hs.map(h => {
        const x = xAt(h.year);
        return '<line x1="' + x + '" x2="' + x + '" y1="' + yAt(h.lo) + '" y2="' + yAt(h.hi) + '" stroke="#BCD4CA" stroke-width="8"/>' +
          syn.active.map(i => '<circle cx="' + (x + (i - 1) * 13) + '" cy="' + yAt(h.values[i]) + '" r="4" fill="' + colors[i] + '"/>').join('') +
          '<path d="M' + (x - 22) + ' ' + yAt(h.ens) + 'h44" stroke="#1F1E1B" stroke-width="2.5"/>';
      }).join('');
      const planPts = hs.filter(h => Number.isFinite(h.planAnchor)).map(h =>
        '<polygon transform="translate(27 0)" points="' + xAt(h.year).toFixed(1) + ',' + (yAt(h.planAnchor) - 5.5).toFixed(1) + ' ' + (xAt(h.year) + 5.5).toFixed(1) + ',' + yAt(h.planAnchor).toFixed(1) + ' ' + xAt(h.year).toFixed(1) + ',' + (yAt(h.planAnchor) + 5.5).toFixed(1) + ' ' + (xAt(h.year) - 5.5).toFixed(1) + ',' + yAt(h.planAnchor).toFixed(1) + '" fill="#C96442" stroke="#FFF" stroke-width="1.4"/>'
      ).join('');

      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="方法演示：按年比较模型结果、加权值与规划参考值">' + grid + xTicks + points + planPts + '</svg>';
    }

    function buildPeakCascadeSvg(syn) {
      const W = 540, H = 250, padL = 58, padR = 20, padT = 22, padB = 38;
      const maxV = Math.max(...syn.peaks.flatMap(h => [h.whole, h.dispatch, h.before, h.after]).filter(Number.isFinite)) * 1.12;
      const yAt = v => padT + (1 - v / Math.max(1, maxV)) * (H - padT - padB);
      let grid = '';
      for (let g = 0; g <= 4; g++) {
        const val = maxV * (g / 4);
        const py = yAt(val);
        grid += '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + py.toFixed(1) + '" stroke="#E6E1D6" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 6) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" font-size="10.5" fill="#5C574F">' + fmt(val, 0) + '</text>';
      }
      const pairs = syn.peaks.map((d, i) => ({label: d.year + ' 年', d, cx: 175 + i * 225}));
      const y0 = yAt(0);
      const bars = pairs.map(p => {
        const items = [
          {v: p.d.whole, c: '#8F8577', dx: -90},
          {v: p.d.dispatch, c: '#2E5E7D', dx: -40},
          {v: p.d.before, c: '#C96442', dx: 10},
          {v: p.d.after, c: '#0D6E5E', dx: 60}
        ];
        return items.filter(it => Number.isFinite(it.v)).map(it => {
          const yt = yAt(it.v);
          return '<rect x="' + (p.cx + it.dx) + '" y="' + yt.toFixed(1) + '" width="26" height="' + Math.max(1, y0 - yt).toFixed(1) + '" fill="' + it.c + '" rx="2"/>' +
            '<text x="' + (p.cx + it.dx + 13) + '" y="' + (yt - 5).toFixed(1) + '" text-anchor="middle" font-size="9.5" font-weight="700" fill="' + it.c + '">' + fmt(it.v, 0) + '</text>';
        }).join('') +
        '<text x="' + p.cx + '" y="' + (H - 12) + '" text-anchor="middle" font-size="11.5" font-weight="600" fill="#2A2824">' + p.label + '</text>';
      }).join('');
      return '<svg class="s2-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="情景对照：中长期模型峰值和典型日调节前后净峰值">' + grid + bars + '</svg>';
    }

    function save(changes) {
      if (changes) {
        const id = state.regionId;
        state.byRegion = {...state.byRegion, [id]: {...state.byRegion[id], ...changes}};
      }
      bus().publish('ensembleSelection', state);
      redraw();
    }

    function redraw() {
      const rm = regionsMid.find(r => r.id === state.regionId);
      if (!rm) {
        mount.innerHTML = '<p role="status">该地区无可比基期，未切换到其他地区。</p>' +
          (regionsMid.some(r => r.id === 'CN') ? '<button class="s2-btn" id="b7-me-national">选择全国</button>' : '');
        bindById(mount, 'b7-me-national', 'click', () => { state.regionId = 'CN'; save(); });
        return;
      }
      const syn = synthesizeRegion(rm);
      const available = syn.horizons.some(h => h.ens);
      const hasPeaks = syn.peaks.some(h => h.whole || h.dispatch || h.before);
      const flex = syn.runs.flexDemand;
      const wrap = document.createElement('div');
      wrap.className = 's2-wrap';
      wrap.innerHTML =
        synergyBarHtml(
          '多模型组合预测与规划目标比对 · 方法核验中',
          '先在各工具中选择同一地区并运行，再手动导入。导入将替换本地区已选结果，权重按地区分别设置。仅浏览其他工具不会更新组合。各年度仅比较基期一致、结果齐全的正权重模型，不用其他地区或固定倍率补数。',
          linkChip('#tools/econ-coupling', 'A 产电耦合') +
          linkChip('#tools/midlong-forecast', 'B 中长期去重') +
          linkChip('#tools/leap-forecast', 'C 终端部门') +
          linkChip('#tools/flex-demand', '需求响应') + linkChip('#views/compare', '机构预测对照'),
          '<button type="button" class="s2-btn" id="b7-me-import">导入本地区已运行结果</button>' +
          '<button type="button" class="s2-btn is-danger" id="b7-me-clear">清空跨工具联动缓存</button>', notice
        ) +
        '<div class="s2-toolbar">' +
          '<label>对照地区 <select id="b7-me-reg">' +
            regionsMid.map(r => '<option value="' + esc(r.id) + '"' + (r.id === state.regionId ? ' selected' : '') + '>' + esc(r.name) + '（2025 基期 ' + num(r.base2025?.totalDemandYiKwh, 2) + ' 亿千瓦时）</option>').join('') +
          '</select></label>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-me-eq">等权重 (1:1:1)</button>' +
          '<button type="button" class="s2-btn is-ghost" id="b7-me-csv"' + (available ? '' : ' disabled') + '>导出情景对照表 CSV</button>' +
        '</div>' +
        '<div class="s2-sliders">' + models.map((m, i) => {
          const run = syn.runs[m.key];
          const source = !run ? '结果缺失，未导入本地区模型' : '已导入：' + (run.label || m.title) +
            (syn.incompatible[i] ? '。与本地区 2025 年基期不一致。' : '');
          return '<div class="s2-slider"><div class="s2-slider-top"><span>' + m.title + ' 权重</span><output>' +
            (syn.weights[i] === null ? '—' : fmt(syn.weights[i] * 100, 2) + '%') + '</output></div>' +
            '<input type="range" id="b7-me-' + m.control + '" aria-label="' + m.title + ' 权重" min="0" max="100" step="5" value="' + syn.rawWeights[i] + '"><small>' + esc(source) + '</small></div>';
        }).join('') + '</div>' +
        '<div class="s2-card"><h3>' + esc(rm.name) + ' · 全社会用电量对照（亿千瓦时，方法演示）</h3>' +
          '<p class="s2-sub" role="status">' + (available ? '加权结果仅作情景比较。' : '暂无可组合年份。') +
          '极差率＝（最大值－最小值）÷加权值，按显示值保留两位小数后与 4% 比较。4% 仅为演示参考线，不代表预测可靠程度。</p>' +
          '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>年份</th><th>A 产电耦合</th><th>B 中长期去重</th><th>C 终端部门</th><th>加权电量</th><th>极差率</th><th>对照说明</th><th>规划或机构参考值</th></tr></thead><tbody>' +
          syn.horizons.map(h => '<tr' + (h.ens ? ' class="is-total"' : '') + '><td>' + h.year + '</td>' +
            h.values.map(v => '<td>' + num(v, h.year === 2025 ? 2 : 0) + '</td>').join('') +
            '<td><strong>' + num(h.ens) + '</strong></td><td>' + (h.ens ? fmt(h.spreadPct, 2) + '%' : '—') + '</td><td>' + esc(h.status) + '</td><td>' + num(h.planAnchor) + '</td></tr>').join('') +
          '</tbody></table></div><p class="s2-sub">— 表示未提供或不适用。B 的 2025 年基期和规划参考值来自中长期基准表，参考值不作为已核准目标。基准表版本：' + esc(dsData.updatedAt || '未标注') + '。</p>' +
        '</div>' +
        '<div class="s2-grid2">' +
          '<div class="s2-card"><h3>分年度情景比较（亿千瓦时）</h3>' +
            (available ? '<p class="s2-sub">蓝、棕、绿点依次为参与组合的 A、B、C，黑线为加权值，菱形为规划或机构参考值。仅显示可组合年份。</p>' + buildEnsembleSvg(syn)
              : '<p>待同地区至少两个模型具备同年结果后绘图。确需排除缺失或基期不符的模型时，可将其权重设为零。</p>') +
          '</div>' +
          '<div class="s2-card"><h3>上游负荷情景对照（万千瓦）</h3>' +
            '<label><input type="checkbox" id="b7-me-flex"' + (syn.showFlex ? ' checked' : '') + '> 显示典型日调节前后净峰</label>' +
            '<p class="s2-sub">灰、蓝柱为 B 的全社会及统调峰值，非组合电量折算值。橙、绿柱为同一典型日调节前后净峰，不从统调峰值重复扣减。</p>' +
            (syn.showFlex ? '<p>' + (flex ? esc(flex.horizonYear) + ' 年' + (flex.season === 'summer' ? '夏季' : '冬季') + '典型日净降峰 ' + fmt(flex.netPeakBefore - flex.netPeakAfter, 2) + ' 万千瓦。' : '缺失同年需求响应曲线，请先导入。') + '</p>' : '') +
            (hasPeaks ? buildPeakCascadeSvg(syn) : '<p>暂无同地区负荷结果。</p>') +
          '</div>' +
        '</div>';
      mount.replaceChildren(wrap);

      bindById(wrap, 'b7-me-import', 'click', importRuns);
      bindById(wrap, 'b7-me-reg', 'change', e => { state.regionId = e.target.value; notice = ''; save(); });
      bindById(wrap, 'b7-me-flex', 'change', e => save({showFlex: e.target.checked}));
      models.forEach((m, i) => bindById(wrap, 'b7-me-' + m.control, 'change', e => {
        const value = Number(e.target.value);
        if (Number.isFinite(value) && value >= 0 && value <= 100) {
          save({weights: syn.rawWeights.map((w, j) => i === j ? value : w)});
        }
      }));
      bindById(wrap, 'b7-me-eq', 'click', () => save({weights: [50, 50, 50]}));
      bindById(wrap, 'b7-me-clear', 'click', () => {
        bus().clear();
        Object.assign(state, ensembleSelection(), {regionId: rm.id});
        notice = '已清空跨工具联动数据，请重新运行并导入。';
        redraw();
      });
      if (available) bindById(wrap, 'b7-me-csv', 'click', () => {
        const headers = ['地区', '年份', 'A产电耦合(亿千瓦时)', 'B中长期去重(亿千瓦时)', 'C终端部门(亿千瓦时)', '加权电量(亿千瓦时)', '极差率(%)', '对照说明', '规划或机构参考值(亿千瓦时)', 'A权重', 'B权重', 'C权重', 'A来源', 'B来源', 'C来源', 'B全社会峰值(万千瓦)', 'B统调峰值(万千瓦)', '典型日季节', '调节前净峰(万千瓦)', '调节后净峰(万千瓦)', '基准表版本', '用途'];
        const rows = syn.horizons.map(h => {
          const peak = syn.peaks.find(p => p.year === h.year);
          return [rm.name, h.year, ...h.values, h.ens, h.spreadPct, h.status, h.planAnchor, ...syn.weights,
            ...models.map(m => syn.runs[m.key] ? syn.runs[m.key].label || m.title : '缺失'), peak?.whole, peak?.dispatch,
            peak?.before ? flex.season : '', peak?.before, peak?.after, dsData.updatedAt, '方法核验中，仅作情景比较'];
        });
        downloadCSV('multi-model-ensemble-scenario-' + rm.id + '.csv', headers, rows);
      });
    }

    redraw();
  }

  window.LabBatch7Tools = {
    hourlyFlex, annualSupply, compareModels,
    econCoupling,
    leapForecast,
    flexDemand,
    greenPowerCarbon,
    modelEnsemble
  };
})();
