// 广东典型晚峰：增量气量只分配一次；价格、年度发电量不参与供气约束。
(() => {
  'use strict';
  const modes = {blank: '空白条件', price: '只涨价不减量', gas: '供气受限', joint: '供气与受电同时受限'};
  const POWER = '万千瓦', ENERGY = '万千瓦时', GAS = '万立方米', FLOW = '万立方米/小时';
  const targetFields = {target: ['连续增发目标', POWER], hours: ['持续时间', '小时，1—6'], gasUse: ['增发气耗', '立方米/千瓦时']};
  const conditions = {volume: ['整段可增供气量', GAS], power: ['储能充放电功率', POWER], duration: ['满功率可放时长', '小时'], efficiency: ['往返效率', '%']};
  const hourly = {flow: ['增供气流量', FLOW], headroom: ['气电可增发余量', POWER], load: ['负荷', POWER], base: ['省内基础出力', POWER],
    imports: ['净受电', POWER], coal: ['煤电替代余量', POWER], response: ['可兑现响应', POWER], reserve: ['备用要求', POWER]};
  const fields = {...targetFields, ...conditions};
  const period = i => `${18 + i}—${19 + i}时`;
  const sum = a => a.reduce((v, x) => v + x, 0);
  const pos = x => x < 1e-9 ? 0 : x;
  const fmt = x => Number(x.toPrecision(8)).toLocaleString('zh-CN', {maximumFractionDigits: 4});

  function scenario(id = 'blank', gasUse = 0.19) {
    const start = {target: 100, hours: 3, gasUse, recharge: false, rows: []};
    if (!['price', 'gas', 'joint'].includes(id)) return start;
    const limited = id !== 'price';
    return {...start, volume: limited ? 45.6 : 57, power: 10, duration: 1, efficiency: 90,
      rows: [15000, 15200, 15100].map((load, i) => ({load, base: load - 3100, imports: id === 'joint' && i === 1 ? 2970 : 3000,
        flow: limited && i === 1 ? 11.4 : 19, headroom: 120, coal: 10, response: 5, reserve: 10}))};
  }

  // Equal shares subject to hourly caps. A constrained hour releases its unused share to the others.
  function share(caps, budget) {
    const values = caps.map(() => 0);
    const order = caps.map((_, i) => i).sort((a, b) => caps[a] - caps[b]);
    order.forEach((i, k) => {
      values[i] = Math.min(caps[i], budget / (caps.length - k));
      budget = pos(budget - values[i]);
    });
    return values;
  }

  function balance(s) {
    const budget = s.volume / s.gasUse; // 万千瓦时；每行固定为一小时
    const limits = [budget / s.hours, Math.min(...s.rows.map(h => h.flow / s.gasUse)), Math.min(...s.rows.map(h => h.headroom))];
    const net = s.rows.map(h => pos(h.load - h.base - h.imports));
    const cap = s.rows.map(h => Math.min(h.headroom, h.flow / s.gasUse));
    // First cover needs without a coal or demand-response alternative. Only then displace those substitutes.
    const first = share(s.rows.map((h, i) => Math.min(cap[i], pos(net[i] - h.coal - h.response))), budget);
    const extra = share(cap.map((c, i) => pos(Math.min(c, net[i]) - first[i])), pos(budget - sum(first)));
    const full = s.power ? s.power * s.duration : 0, eta = full ? s.efficiency / 100 : 1;
    let soc = full;
    const rows = s.rows.map((h, i) => {
      const gas = first[i] + extra[i];
      const coalUsed = Math.min(h.coal, pos(net[i] - gas));
      const drUsed = Math.min(h.response, pos(net[i] - gas - coalUsed));
      const left = pos(net[i] - gas - coalUsed - drUsed);
      const discharge = Math.min(left, s.power, soc);
      const surplus = pos(h.base + h.imports - h.load);
      const charge = s.recharge ? Math.min(pos(surplus - h.reserve), s.power, pos(full - soc) / eta) : 0;
      soc = Math.min(full, pos(soc - discharge + charge * eta));
      const reserveNeed = pos(h.reserve - (surplus - charge) - (h.coal - coalUsed));
      return {net: net[i], gas, coalUsed, drUsed, discharge, charge, soc, unmet: pos(left - discharge), reserveNeed};
    });
    // One-hour activation in each hour: neither spent gas nor storage nor demand response is credited again.
    const used = sum(rows.map(r => r.gas));
    const held = share(rows.map((r, i) => Math.min(r.reserveNeed, pos(cap[i] - r.gas))), pos(budget - used));
    rows.forEach((r, i) => { r.gasReserve = held[i]; r.reserveUnmet = pos(r.reserveNeed - held[i]); });
    return {rows, limits, firm: Math.min(...limits), gasVolume: used * s.gasUse, restore: pos(full - soc) / eta,
      peak: Math.max(...rows.map(r => r.unmet)), energy: sum(rows.map(r => r.unmet)), reservePeak: Math.max(...rows.map(r => r.reserveUnmet))};
  }

  function calculate(input) {
    const missing = [], invalid = [];
    function read(value, key, title, optional = false) {
      if (value == null || (typeof value === 'string' && !value.trim())) {
        if (!optional) missing.push(title);
        return null;
      }
      const n = typeof value === 'string' && /^\d*\.?\d+(?:e[+-]?\d+)?$/i.test(value.trim()) ? Number(value) : value;
      if (!Number.isFinite(n) || n < 0 || n > 1e7 || (key === 'gasUse' && n < 0.000001) ||
          (key === 'hours' && (!Number.isInteger(n) || n < 1 || n > 6)) || (key === 'efficiency' && (n < 0.000001 || n > 100))) {
        invalid.push(title);
        return null;
      }
      return n;
    }
    const s = {rows: [], recharge: input.recharge === true};
    for (const [key, [name]] of Object.entries(fields)) {
      const optional = (key === 'duration' && s.power === 0) || (key === 'efficiency' && (s.power === 0 || s.duration === 0));
      s[key] = read(input[key], key, name, optional);
    }
    for (let i = 0; i < s.hours; i++) s.rows.push({});
    for (const [key, [name]] of Object.entries(hourly)) {
      const before = missing.length;
      s.rows.forEach((row, i) => { row[key] = read(input.rows?.[i]?.[key], key, `${period(i)}${name}`); });
      if (s.hours && missing.length - before === s.hours) missing.splice(before, s.hours, `逐时${name}`);
    }
    const threshold = [s.target, s.hours, s.gasUse].includes(null) ? null :
      {hourly: s.target * s.gasUse, total: s.target * s.gasUse * s.hours};
    return {inputs: s, threshold, missing, invalid, balance: missing.length || invalid.length ? null : balance(s)};
  }

  const outputs = {net: '净需增供', gas: '气电增发', coalUsed: '煤电替代', drUsed: '需求响应', discharge: '储能放电',
    unmet: '负荷待补', charge: '储能回充', soc: '期末可放电量', gasReserve: '气电留作备用', reserveUnmet: '备用待补'};
  function csv(report, id) {
    const {inputs: s, threshold: t, balance: b, missing, invalid} = report;
    const names = obj => Object.values(obj).map(([name, unit]) => `${name}（${unit}）`);
    const heading = ['广东典型晚峰情景（条件测算，非实绩）', '核算范围', '时段', ...names(fields), '允许富余回充', ...names(hourly),
      `每小时需气（${FLOW}）`, `整段需气（${GAS}）`, `连续增发上限（${POWER}）`, ...Object.entries(outputs).map(([k, v]) => `${v}（${k === 'soc' ? ENERGY : POWER}）`),
      `整段增发用气（${GAS}）`, `整段负荷待补电量（${ENERGY}）`, `期后恢复需充电量（${ENERGY}）`];
    const scope = b ? '逐时条件测算' : `仅作需气反算；${[...missing, ...invalid].join('、')}待补正`;
    const label = Object.hasOwn(modes, id) ? modes[id] : '自设条件';
    const rows = s.rows.map((h, i) => {
      const values = [t?.hourly, t?.total, b?.firm, ...Object.keys(outputs).map(k => b?.rows[i][k]), b?.gasVolume, b?.energy, b?.restore];
      return [label, scope, period(i), ...Object.keys(fields).map(k => s[k]), s.recharge ? '是' : '否', ...Object.keys(hourly).map(k => h[k]),
        ...values.map(v => v == null ? '' : Number(v.toPrecision(13)))];
    });
    return [heading, ...rows].map(row => row.join(',')).join('\r\n');
  }

  function download(text) {
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = '广东典型晚峰-条件测算.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function inputGroup(spec, hour) {
    return Object.entries(spec).map(([key, [name, unit]]) => {
      const when = hour == null ? '' : ` data-fs-hour="${hour}"`;
      const range = key === 'hours' ? 'min="1" max="6" step="1"' : `min="0" step="any"${key === 'efficiency' ? ' max="100"' : ''}`;
      return `<label><span>${name}<small>${unit}</small></span><input type="number" autocomplete="off" ${range} data-fs-field="${key}"${when} aria-label="${hour == null ? '' : period(hour) + ' '}${name}（${unit}）"></label>`;
    }).join('');
  }

  function chart(b) {
    const keys = ['gas', 'coalUsed', 'drUsed', 'discharge', 'unmet'];
    const scale = Math.max(1, ...b.rows.map(r => r.net));
    const bars = b.rows.map((r, i) => `<div><span>${period(i)}</span><span class="fs-track">${keys.map(k =>
      `<i class="fs-${k}" style="width:${r[k] / scale * 100}%"></i>`).join('')}</span><b>${fmt(r.net)}</b></div>`).join('');
    const rows = b.rows.map((r, i) => `<tr><th scope="row">${period(i)}</th>${Object.keys(outputs).map(k => `<td>${fmt(r[k])}</td>`).join('')}</tr>`).join('');
    return `<figure class="fs-chart" data-fs-chart><figcaption>各小时净需增供及补足方式（万千瓦）</figcaption>
      <div class="fs-legend">${keys.map(k => `<span><i class="fs-${k}"></i>${outputs[k]}</span>`).join('')}</div>
      <div class="fs-bars" aria-hidden="true">${bars}</div></figure>
      <details><summary>逐时明细与储能回补</summary><p>期末可放电量单位为万千瓦时，其余为万千瓦。整段增发用气 ${fmt(b.gasVolume)} 万立方米，期后恢复初始储能还需充电 ${fmt(b.restore)} 万千瓦时。</p>
      <div class="fs-scroll" tabindex="0" role="region" aria-label="逐时条件测算明细"><table data-fs-table><thead><tr><th scope="col">时段</th>${Object.values(outputs).map(v => `<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div></details>`;
  }

  function summary({inputs: s, balance: b, missing, invalid}, id) {
    if (!b) return `<p class="fs-note">${invalid.length ? `请修正：${invalid.join('、')}。各项须为非负数，往返效率须大于零且不超过100%。` : ''}${missing.length ? `待补：${missing.join('、')}。` : ''}条件不全，不作电力平衡判断。空白不按零处理。</p>`;
    const notes = {price: '只调整燃料价格，不扣减可供气量和受电。', gas: '整段供气降至45.6万立方米，19—20时流量降至11.4万立方米/小时。', joint: '在供气受限基础上，19—20时受电再减少30万千瓦。'};
    const when = b.peak ? `（${b.rows.map((r, i) => r.unmet === b.peak ? period(i) : '').filter(Boolean).join('、')}）` : '';
    return `<p>${notes[id] || '按自设条件测算。'}按总气量、最低小时流量和机组余量折算，增发上限分别为 ${b.limits.map(fmt).join('、')} 万千瓦，连续增发最多 <b>${fmt(b.firm)} 万千瓦</b>，${pos(s.target - b.firm) ? '低于' : '达到'}目标。</p>
      <p class="fs-note">按上述假设，负荷待补最大 <b>${fmt(b.peak)} 万千瓦</b>${when}，整段待补电量 <b>${fmt(b.energy)} 万千瓦时</b>；备用另需补足最多 <b>${fmt(b.reservePeak)} 万千瓦</b>。</p>`;
  }

  function mount(container, options = {}) {
    container.innerHTML = `<section class="fuel-security" aria-label="广东典型晚峰条件测算">
      <div class="fs-heading"><h3>广东典型晚峰条件测算</h3><button type="button" data-fs-csv>导出本地 CSV</button></div>
      <p>价格上涨不等于供气减少。以下示例及自设条件不代表广东实绩，不能据此判断实际供电缺口。手动填写数值后，数据检索助手仅作本地检索，刷新后可重新连接。</p>
      <div class="fs-modes" role="group" aria-label="晚峰条件示例">${Object.entries(modes).map(([key, name]) => `<button type="button" data-fs-scenario="${key}">${name}</button>`).join('')}</div>
      <div class="fs-inputs">${inputGroup(targetFields)}</div>
      <p class="fs-target" data-fs-threshold aria-live="polite"></p>
      <details data-fs-conditions><summary>编辑供气、储能及逐时电力条件</summary>
        <div class="fs-inputs">${inputGroup(conditions)}</div>
        <label class="fs-check"><input type="checkbox" data-fs-recharge>允许使用留足备用后的富余电力回充储能</label>
        <p>各行按一小时填写，流量为到厂增量。省内基础出力含原定气电，不含净受电和新增出力。填响应前负荷、尚未计入的煤电余量和响应量；无此项填 0。储能功率为 0 时可不填时长、效率。</p>
        ${Array.from({length: 6}, (_, i) => `<fieldset data-fs-row="${i}"><legend>${period(i)}</legend><div class="fs-inputs">${inputGroup(hourly, i)}</div></fieldset>`).join('')}
      </details>
      <div data-fs-summary aria-live="polite"></div><div data-fs-results></div>
      <details class="fs-method"><summary>计算依据与适用范围</summary>
        <p>初始目标和示例均为演算参数。增发目标（万千瓦）× 气耗（立方米/千瓦时）＝小时需气量（万立方米），再乘小时数得总量。连续增发上限取整段气量均摊值、最低小时流量各除以气耗后与最小机组余量的最低值。目标只用于反算，不作为负荷或增发限制。</p>
        <p>逐时净需增供＝负荷－省内基础出力－净受电，负值按零计。增量气量优先均分给扣除可替代煤电和响应后仍需供电的时段，以流量、余量和需求为限，余气再均分替代其他出力。气电后仍不足的部分依次由煤电、需求响应和储能补足。</p>
        <p>储能初始可放电量＝功率×时长，逐时扣除放电量。勾选回充后，仅将基础出力与受电满足负荷、备用后的富余电量乘往返效率计回，受功率和容量限制。期后恢复电量另计，不重扣晚峰负荷。</p>
        <p>备用先用基础供给富余和未用煤电，再以剩余气量、流量和机组余量按各小时均调用一小时校核。储能、需求响应不再计作备用。结果只反映所设次序下的典型时段平衡，不是机组调度方案。输入仅在本页计算。</p>
      </details></section>`;
    const root = container.querySelector('.fuel-security');
    const el = selector => root.querySelector(selector);
    const buttons = root.querySelectorAll('[data-fs-scenario]');
    const controls = root.querySelectorAll('[data-fs-field]');
    const hours = root.querySelectorAll('[data-fs-row]');
    let state, mode, report;
    function update() {
      report = calculate(state);
      const {threshold: t, inputs: s, balance: b} = report;
      buttons.forEach(btn => btn.setAttribute('aria-pressed', String(btn.dataset.fsScenario === mode)));
      hours.forEach((row, i) => { row.hidden = i >= s.hours; });
      el('[data-fs-csv]').disabled = !t || !!report.invalid.length;
      el('[data-fs-threshold]').innerHTML = t ? `18—${18 + s.hours}时连续增发 ${fmt(s.target)} 万千瓦，每小时至少需增供 <b>${fmt(t.hourly)} 万立方米</b>，${s.hours} 小时合计 <b>${fmt(t.total)} 万立方米</b>。各小时机组余量均须达到 ${fmt(s.target)} 万千瓦。` : '请填写非负增发目标、1—6 个整小时及大于零的气耗。';
      el('[data-fs-summary]').innerHTML = summary(report, mode);
      el('[data-fs-results]').innerHTML = b ? chart(b) : '';
    }
    function load(id) {
      mode = id;
      state = scenario(id, options.gasUse);
      controls.forEach(field => {
        const {fsHour, fsField} = field.dataset;
        field.value = (fsHour == null ? state : state.rows[fsHour])?.[fsField] ?? '';
      });
      el('[data-fs-recharge]').checked = state.recharge;
      update();
    }
    buttons.forEach(btn => btn.addEventListener('click', () => load(btn.dataset.fsScenario)));
    root.addEventListener('input', ({target}) => {
      const {fsHour, fsField, fsRecharge} = target.dataset;
      if (fsRecharge != null) state.recharge = target.checked;
      else if (fsField) {
        const record = fsHour == null ? state : (state.rows[fsHour] ??= {});
        record[fsField] = target.validity.badInput ? NaN : target.value;
      } else return;
      mode = 'custom';
      update();
    });
    el('[data-fs-csv]').addEventListener('click', () => download(csv(report, mode)));
    load(Object.hasOwn(modes, options.scenario) ? options.scenario : 'blank');
  }

  if (typeof window !== 'undefined') window.LabFuelSecurity = {mount};
  if (typeof module !== 'undefined') module.exports = {scenario, calculate, csv, mount};
})();
