// Independent southern presets. Only annual energy is additive across the five provinces.
(() => {
  'use strict';
  const areas = {CSG:'区域', GD:'广东', GX:'广西', YN:'云南', GZ:'贵州', HI:'海南'};
  const scenarios = {conservative:'保守', baseline:'基准', high_elec_ai:'高电气化与算力增长'};
  const sectors = {primaryYiKwh:'第一产业', secondaryTotalYiKwh:'第二产业', tertiaryTotalYiKwh:'第三产业', residentialTotalYiKwh:'城乡居民'};
  const parts = {tradStrippedYiKwh:'扣除存量后传统用电', aidcYiKwh:'算力中心', evYiKwh:'电动汽车充换电', elecSubAddYiKwh:'专项电能替代增量', greenH2YiKwh:'绿氢制取'};
  const fields = Object.keys(parts);
  const total = 'totalDemandYiKwh';
  const sum = (list, fn) => list.reduce((s, x) => s + fn(x), 0);
  const valid = x => Number.isFinite(x) && x >= 0;
  const close = (a, b) => Math.abs(a - b) < 1e-7;
  class DataError extends Error {}
  function requireData(ok, reason) { if (!ok) throw new DataError(reason); }

  function compare(rows, field) {
    const regional = rows[0][field];
    const provinces = sum(rows.slice(1), r => r[field]);
    return {regional, provinces, gap:regional - provinces};
  }

  function baseRow(reg) {
    const b = reg.base2025;
    const required = [total, ...Object.keys(sectors), 'stock2025AidcYiKwh','stock2025EvTotalYiKwh','stock2025GreenH2YiKwh'];
    requireData(required.every(k => valid(b?.[k])), `${areas[reg.id]}2025 年基期用电或存量缺失、无效`);
    const trad = b[total] - b.stock2025AidcYiKwh - b.stock2025EvTotalYiKwh - b.stock2025GreenH2YiKwh;
    // Below 10 the calculator floors the traditional base, so it no longer reconciles to the source.
    requireData(trad >= 10, `${areas[reg.id]}扣除存量后低于模型基数下限`);
    return {...b, tradStrippedYiKwh:trad, aidcYiKwh:b.stock2025AidcYiKwh, evYiKwh:b.stock2025EvTotalYiKwh,
      elecSubAddYiKwh:0, greenH2YiKwh:b.stock2025GreenH2YiKwh, remainder:b[total] - sum(Object.keys(sectors), k => b[k])};
  }

  // Reconstruct both peaks from CSG components and original capacity targets, not from provincial peaks
  // or from the reported whole-society result. The workbench uses 45,000 hours for hydrogen.
  function checkPeaks(b, run, y) {
    const {sp, input} = run;
    const whole = y.wholeSocietyPeakWanKw, dispatch = y.dispatchPeakWanKw;
    const baseHours = b.wholeMaxLoadHours2025, whole25 = b.wholeSocietyPeakLoad2025WanKw, dispatch25 = b.dispatchPeakLoad2025WanKw;
    const factor = b.captivePeakOffsetFactor, pvRate = input.dpvAtPeakPct / 100;
    const captive = sp[`captiveCap${y.year}WanKw`], pv = sp[`btmDpvCap${y.year}WanKw`];
    if (![whole,dispatch,baseHours,whole25,dispatch25,factor,captive,pv,b.captivePowerCap2025WanKw,b.btmDpvCap2025WanKw,
      input.summerElastPctPerC].every(valid) || !baseHours || !whole25 || factor > 1 || dispatch25 > whole25) return null;
    const hours = Math.max(4600, baseHours - 14 * (y.year - 2025));
    const raw = (row, h) => 10000 * (row.tradStrippedYiKwh / h + row.aidcYiKwh * 0.92 / 7100 +
      row.evYiKwh / 4650 + row.elecSubAddYiKwh / 4800 + row.greenH2YiKwh / 45000);
    const raw25 = raw(b, baseHours), rawPeak = raw(y, hours), anchor = whole25 / Math.max(1, raw25);
    const wholeCheck = rawPeak * anchor * (1 + input.extremeTempDeltaC * input.summerElastPctPerC / 100);
    const calibration = whole25 - dispatch25 - b.captivePowerCap2025WanKw * factor - b.btmDpvCap2025WanKw * pvRate;
    const captiveOffset = captive * factor, pvOffset = pv * pvRate;
    const net = wholeCheck - captiveOffset - pvOffset - calibration, floor = wholeCheck * 0.55;
    const dispatchCheck = Math.max(floor, net);
    if (![raw25, rawPeak, wholeCheck, dispatchCheck, net].every(Number.isFinite)) return null;
    return {whole,dispatch,wholeCheck,dispatchCheck,baseHours,hours,whole25,dispatch25,raw25,rawPeak,anchor,
      captive,pv,factor,calibration,captiveOffset,pvOffset,net,floor,elasticity:input.summerElastPctPerC,
      ok:close(whole, wholeCheck) && close(dispatch, dispatchCheck)};
  }

  function reconcile(regions, {computeMidLongTrajectory, presetInputs} = {}) {
    requireData(Array.isArray(regions) && typeof computeMidLongTrajectory === 'function' && typeof presetInputs === 'function', '底表或模型未加载');
    const regs = Object.keys(areas).map(id => {
      const matches = regions.filter(r => r?.id === id);
      requireData(matches.length === 1, `${areas[id]}记录${matches.length ? '重复' : '缺失'}`);
      return matches[0];
    });
    const bases = regs.map(baseRow);
    const base = Object.fromEntries([total, ...Object.keys(sectors), 'remainder', ...fields].map(k => [k, compare(bases, k)]));
    const baseIssues = bases.flatMap((b, i) => close(b.remainder, 0) ? [] : [areas[regs[i].id]]);
    const cases = [];
    for (const key of Object.keys(scenarios)) {
      const runs = regs.map(reg => {
        const sp = reg.scenarios?.[key];
        const message = `${areas[reg.id]}${scenarios[key]}情景参数缺失或无效`;
        requireData(typeof sp?.greenH2OnDefault === 'boolean', message);
        const input = {...presetInputs(sp), evManaged:true, dpvAtPeakPct:2, extremeTempDeltaC:0, summerElastPctPerC:reg.table1SummerElastPctPerC};
        requireData(['tradCagr26_30','tradCagr31_35'].every(k => Number.isFinite(input[k]) && input[k] >= -100) &&
          ['aidc2030','aidc2035','ev2030','ev2035','elecSub2030','elecSub2035','greenH2_2030','greenH2_2035'].every(k => valid(input[k])) &&
          input.greenH2Enabled === sp.greenH2OnDefault, message);
        return {input, sp, trajectory:computeMidLongTrajectory(reg, sp, input)};
      });
      for (const year of [2030,2035]) {
        const points = runs.map(r => year === 2030 ? r.trajectory?.y30 : r.trajectory?.y35);
        const sites = points.map((y, i) => {
          const label = areas[regs[i].id], caption = `${label}${year} 年${scenarios[key]}情景`;
          requireData(y?.year === year && [total,...fields].every(k => valid(y[k])), `${caption}年份不符或用电缺项`);
          requireData(close(sum(fields, k => y[k]), y[total]), `${caption}分项合计与总量不符`);
          const {input} = runs[i];
          const {tradCagr26_30:g1, tradCagr31_35:g2} = input;
          const growth = (1 + g1 / 100) ** 5 * (1 + g2 / 100) ** (year - 2030);
          const {tradStrippedYiKwh:baseTrad, aidcYiKwh:aidcBase, greenH2YiKwh:h2Base} = bases[i];
          const h2 = h2Base + (input.greenH2Enabled ? input[`greenH2_${year}`] : 0);
          requireData(close(baseTrad * growth, y.tradStrippedYiKwh) && close(input[`aidc${year}`], y.aidcYiKwh) &&
            close(input[`ev${year}`], y.evYiKwh) && close(input[`elecSub${year}`], y.elecSubAddYiKwh) && close(h2, y.greenH2YiKwh),
            `${caption}分项与本地预设不符`);
          return {label, g1, g2, growth, y, baseTrad, aidcBase, aidcDelta:y.aidcYiKwh - aidcBase};
        });
        const values = compare(points, total);
        const components = fields.map(k => {
          const term = compare(points, k);
          return {label:parts[k], ...term, baseGap:base[k].gap, deltaGap:term.gap - base[k].gap};
        });
        const residual = values.gap - sum(components, c => c.gap);
        // Hold the regional growth path fixed first, then substitute each province's own path.
        const baseEffect = base.tradStrippedYiKwh.gap * sites[0].growth;
        const rateEffect = sum(sites.slice(1), s => s.baseTrad * (sites[0].growth - s.growth));
        requireData(close(residual, 0) && close(baseEffect + rateEffect, components[0].gap), `${year} 年${scenarios[key]}分项差额与总差额不符`);
        cases.push({key,year,...values,components,sites,residual,baseEffect,rateEffect,peak:checkPeaks(bases[0],runs[0],points[0])});
      }
    }
    return {base,baseIssues,cases};
  }

  const fmt = (v, n = 2) => (Math.abs(v) < 0.5 * 10 ** -n ? 0 : v).toFixed(n).replace(/\B(?=(\d{3})+\.)/g, ',');
  const signed = v => (v >= 0.005 ? '+' : '') + fmt(Math.abs(v)<1e-7 ? 0 : v);
  const row = cells => `<tr>${cells.map((v, i) => i ? `<td>${v}</td>` : `<th scope="row">${v}</th>`).join('')}</tr>`;
  const table = (title, headers, body) => `<div class="s2-table-wrap" role="region" aria-label="${title}" tabindex="0"><table class="s2-table" style="white-space:nowrap"><thead><tr>${headers.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${body.map(row).join('')}</tbody></table></div>`;
  const mode = (original, coordinated) => `<span data-csg-view="regional">${original}</span><span data-csg-view="provinces" hidden>${coordinated}</span>`;
  const title = c => `${c.year} 年 · ${scenarios[c.key]}`;
  const caseId = c => `${c.key}-${c.year}`;
  const selected = c => c.key === 'baseline' && c.year === 2030;
  const choose = (c, provincial) => {
    const value = provincial ? c.provinces : c.regional;
    return [value, value - c.regional, value - c.provinces];
  };

  function baseTable({base,baseIssues}) {
    const rows = Object.entries({...sectors, [total]:'全社会用电量', remainder:'总量减四项合计',
      aidcYiKwh:'其中：算力存量', evYiKwh:'充换电存量', greenH2YiKwh:'制氢存量',tradStrippedYiKwh:'扣除三项存量后'});
    return `<details><summary>2025 年基期核查：总量差 ${signed(base[total].gap)}，算力存量差 ${signed(base.aidcYiKwh.gap)} 亿千瓦时</summary>
      <p>四项统计分类与模型分项不能混加。算力、充换电、制氢存量已包含在总量内，先扣除，再分别测算。${baseIssues.length ? `四项合计与总量不符，需复核：${baseIssues.join('、')}。` : '六份底表的四项合计均与各自总量相符。'}</p>
      ${Math.abs(base.secondaryTotalYiKwh.gap)<1e-7 ? '<p>本版区域产业结构采用五省区分项加总，未另计西电东送线损。分项含估算，不能据此认定各行业均有独立统计。</p>' : ''}
      ${table('2025 年基期用电量', ['统计分类与存量','区域独立','五省区加总','差额'], rows.map(([k,label]) => [label,fmt(base[k].regional),fmt(base[k].provinces),signed(base[k].gap)]))}</details>`;
  }

  function peakTable(p, b) {
    if (!p) return '<p class="south-scope-note">区域负荷参数或结果不完整，暂停最高负荷复核，不按零值抵扣。</p>';
    return `<details><summary>区域独立测算：全社会最大负荷 ${fmt(p.whole)}、统调最高负荷 ${fmt(p.dispatch)} 万千瓦 · ${p.ok ? '复算相符' : '复算不符，待核'}</summary>
      <p>两种口径均按区域参数测算。各地高峰时刻不同，分省最高负荷不得直接相加。切换电量口径不改变下列峰值。</p>
      ${table('区域最高负荷复核（万千瓦）', ['口径','模型值','复算值','模型减复算'], [['全社会最大负荷',fmt(p.whole),fmt(p.wholeCheck),signed(p.whole-p.wholeCheck)],['统调最高负荷',fmt(p.dispatch),fmt(p.dispatchCheck),signed(p.dispatch-p.dispatchCheck)]])}
      <p><strong>全社会最大负荷</strong>＝折算负荷 × 基期校准系数 × 温度系数。折算负荷＝10,000 ×（传统用电 ÷ 折算小时数 ＋ 算力用电 × 0.92 ÷ 7,100 ＋ 有序充电用电 ÷ 4,650 ＋ 专项替代增量 ÷ 4,800 ＋ 制氢用电 ÷ 45,000）。</p>
      <p>传统用电折算小时数从 2025 年 ${fmt(p.baseHours)} 小时起每年递减 14 小时，下限 4,600 小时，本年取 ${fmt(p.hours)} 小时。基期校准系数＝${fmt(p.whole25)} ÷ max（1，${fmt(p.raw25)}）＝${fmt(p.anchor,8)}。本年折算负荷 ${fmt(p.rawPeak)} 万千瓦，温度系数＝1＋0℃ × ${fmt(p.elasticity)}%/℃＝1。</p>
      <p><strong>统调最高负荷</strong>取下列两值中的较大值：① 全社会最大负荷减自备电厂抵扣、表后光伏抵扣及基期校准差；② 全社会最大负荷的 55%。基期校准差＝（${fmt(p.whole25)}－${fmt(p.dispatch25)}）－${fmt(b.captivePowerCap2025WanKw)} × ${fmt(p.factor*100)}%－${fmt(b.btmDpvCap2025WanKw)} × 2%＝${fmt(p.calibration)} 万千瓦。</p>
      <p>自备电厂抵扣 ${fmt(p.captive)} × ${fmt(p.factor*100)}%＝${fmt(p.captiveOffset)}，表后光伏抵扣 ${fmt(p.pv)} × 2%＝${fmt(p.pvOffset)}。扣减后 ${fmt(p.net)} 万千瓦，模型下限 ${fmt(p.floor)} 万千瓦，${p.net <= p.floor ? '触及下限' : '未触及该下限'}。以上系数为模型假设，并非同时出力实测值。</p></details>`;
  }

  function detail(c, b) {
    const [value, adjustment, remaining] = choose(c,true);
    return `<section data-csg-detail="${caseId(c)}"${selected(c) ? '' : ' hidden'}>
      <p aria-live="polite"><strong>${title(c)}</strong>　${mode(`区域独立测算 ${fmt(c.regional)}，较五省区加总差 ${signed(c.gap)}`,`按五省区加总取 ${fmt(value)}，调整 ${signed(adjustment)}，采用值与五省区加总相差 ${signed(remaining)}`)} 亿千瓦时。</p>
      <p>五项原始差额合计 ${signed(c.gap - c.residual)} 亿千瓦时，未分解差额 ${signed(c.residual)} 亿千瓦时。各项差额＝基期差额＋较基期增量差额。</p>
      ${table('电量差额分解', ['模型分项','区域独立','五省区加总','差额','基期差','增量差','采用电量'], c.components.map(t => [t.label,fmt(t.regional),fmt(t.provinces),signed(t.gap),signed(t.baseGap),signed(t.deltaGap),mode(fmt(t.regional),fmt(t.provinces))]))}
      <p>传统用电差额 ${signed(c.components[0].gap)} 亿千瓦时。其中，扣除存量后的基数差按区域增速推算为 ${signed(c.baseEffect)}，增速假设差异对应 ${signed(c.rateEffect)}。后者按各省区基数乘以区域与本省区累计增长倍数之差后加总。</p>
      <details><summary>核对广东、广西、云南、贵州、海南用电分项及增速假设</summary>
        <p>增速为扣除三项存量后传统用电的年均增速。按各自预设分段复利计算，专项替代只计新增用电。</p>
        ${table('区域与分省用电分项', ['地区','2026—2030 年','2031—2035 年','传统用电','算力','充换电','专项替代','制氢','合计'], c.sites.map(s => [s.label,fmt(s.g1)+'%',fmt(s.g2)+'%',...fields.map(k => fmt(s.y[k])),fmt(s.y[total])]))}</details>
      ${peakTable(c.peak, b)}</section>`;
  }

  function computingTable({cases,base}) {
    const rows = cases[0].sites.map((s, i) => [s.label,fmt(s.aidcBase),...cases.map(c => signed(c.sites[i].aidcDelta))]);
    rows.push(['五省区加总',fmt(base.aidcYiKwh.provinces),...cases.map(c => signed(sum(c.sites.slice(1), s => s.aidcDelta)))]);
    rows.push(['区域减五省区',signed(base.aidcYiKwh.gap),...cases.map(c => signed(c.components[1].deltaGap))]);
    return `<details><summary>2030、2035 年算力中心用电增量对照</summary>
      <p>各地增量＝目标年预设用电量－本地 2025 年存量。区域独立预设与分省预设分别计算，不能据此认定具体项目已投产。</p>
      ${table('算力用电增量', ['地区','2025 年存量',...cases.map(c => `${scenarios[c.key]}<br>${c.year} 年增量`)], rows)}</details>`;
  }

  // Only fixed labels and validated numbers enter the CSV. The two local links need no upload or storage.
  function download(cases, provincial) {
    const headers = ['情景','年份','电量单位','采用口径','区域独立','五省区加总','原始差额','采用电量','调整量','采用值减五省区',
      ...Object.values(parts).map(s => s+'差额'),'未分解差额','传统基数影响','传统增速影响',...Object.values(areas).map(s => s+'算力增量'),'算力增量差',
      '负荷单位','区域全社会峰值','全社会复算','区域统调峰值','统调复算','峰值复核','说明'];
    const rows = cases.map(c => {
      const p = c.peak;
      return [scenarios[c.key],c.year,'亿千瓦时',provincial ? '五省区加总' : '区域独立',c.regional,c.provinces,c.gap,...choose(c, provincial),
        ...c.components.map(t => t.gap),c.residual,c.baseEffect,c.rateEffect,...c.sites.map(s => s.aidcDelta),c.components[1].deltaGap,
        '万千瓦',p?.whole,p?.wholeCheck,p?.dispatch,p?.dispatchCheck,!p ? '缺项' : p.ok ? '复算相符' : '复算不符',
        '独立预设试算；原始差额为区域减五省区；差异原因待核；峰值仅用区域参数'];
    });
    const csv = [headers,...rows].map(r => r.map(v => typeof v === 'number' ? Number(v.toFixed(10)) : v).join(',')).join('\r\n');
    return `<a class="s2-btn is-ghost" data-csg-export download="南方区域电量对账-${provincial ? '以分省为准' : '区域独立'}.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent('\ufeff'+csv)}">导出六组对账 CSV</a>`;
  }

  function render(regions, api) {
    let report;
    try { report = reconcile(regions, api); }
    catch (err) {
      return `<p class="south-scope-note" data-csg-check>${err instanceof DataError ? err.message : '区域或分省模型未能完成计算'}，暂停对账，不把缺项计作零值。</p>`;
    }
    const {cases} = report;
    const baseline = cases.filter(c => c.key === 'baseline').map(c => `${c.year} 年 ${signed(c.gap)}`).join('、');
    const n = cases.filter(c => Math.abs(c.gap) >= 0.005).length;
    const b = regions.find(r => r?.id === 'CSG').base2025;
    return `<details class="s2-card" data-csg-check ${typeof location!=="undefined" && location.hash.endsWith("/CSG") ? "open" : ""} style="min-width:0"><summary>南方区域与五省区电量对账｜基准情景原始差额：${baseline} 亿千瓦时</summary>
      <p>差额＝区域独立测算－广东、广西、云南、贵州、海南五省区加总。6 组预设中有 ${n} 组差额绝对值不低于 0.005 亿千瓦时。以下电量单位为亿千瓦时，按未取整值核算。</p>
      <div class="s2-toolbar"><label>本表采用口径 <select data-csg-mode><option value="regional">区域独立测算</option><option value="provinces">以分省为准（协调展示）</option></select></label>
        ${mode(download(cases,false), download(cases,true))}</div>
      <p aria-live="polite">${mode('保留区域独立测算，未作调整。','采用五省区加总值，调整量＝五省区加总－区域独立测算。仅调整本表展示，不向各省分摊。')}不改写原始预设、工作台结果或模型组合输入。</p>
      ${table('南方六组电量对账', ['情景与年份','区域独立','五省区加总','原始差额','采用电量','调整量','采用值减五省区'], cases.map(c => {
        const a = choose(c,false), b = choose(c,true);
        return [title(c),fmt(c.regional),fmt(c.provinces),signed(c.gap),...a.map((v,i) => mode(i ? signed(v) : fmt(v), i ? signed(b[i]) : fmt(b[i])))];
      }))}
      <p>预设取自<a href="./data/forecast/dual-scale-forecast-benchmarks.json" download>中长期预测底表</a>，不随工作台滑块变化。分解只说明模型差额如何形成，统计范围、存量归属和预测假设仍待复核。</p>
      ${baseTable(report)}${computingTable(report)}
      <div class="s2-toolbar"><label>分项及峰值复核 <select data-csg-case>${cases.map(c => `<option value="${caseId(c)}"${selected(c) ? ' selected' : ''}>${title(c)}</option>`).join('')}</select></label></div>
      ${cases.map(c => detail(c,b)).join('')}</details>`;
  }

  // The parent replaces its workbench subtree on edits. Scope each selection to its own panel.
  if (typeof document !== 'undefined') document.addEventListener?.('change', ({target}) => {
    if (!target.matches?.('select[data-csg-mode],select[data-csg-case]')) return;
    const attr = target.hasAttribute('data-csg-mode') ? 'data-csg-view' : 'data-csg-detail';
    target.closest('[data-csg-check]')?.querySelectorAll(`[${attr}]`).forEach(node => {
      node.hidden = node.getAttribute(attr) !== target.value;
    });
  });
  window.LabRegionalReconciliation = {render, reconcile};
})();
