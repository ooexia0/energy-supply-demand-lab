(function () {
  "use strict";

  const sectors = ["第一产业", "工业", "建筑业", "第三产业", "城乡居民"];
  const economies = [
    { name: "基准结构", weights: [2, 54, 2, 24, 18], rates: [3, 5.5, 2, 7, 4], gdp: 5 },
    { name: "工业加快", weights: [2, 54, 2, 24, 18], rates: [3, 8.5, 2, 7, 4], gdp: 5.5 },
    { name: "服务业提速", weights: [2, 50, 2, 28, 18], rates: [3, 3.5, 2, 10, 4], gdp: 5 }
  ];
  // Three consecutive synthetic years, ordered January to December.
  const history = [
    74, 63, 75, 74, 79, 86, 98, 98, 89, 81, 77, 82,
    74, 67, 79, 76, 83, 91, 102, 105, 94, 84, 82, 86,
    82, 68, 84, 80, 86, 95, 106, 110, 99, 89, 86, 91
  ];
  const latest = history.slice(-12);
  const heatExposure = [0, 0, 0, 0, 0, 0.5, 1, 1, 0.5, 0, 0, 0];
  const sum = values => values.reduce((result, value) => result + value, 0);
  const num = (value, digits = 1) => Number(value).toLocaleString("zh-CN", {
    minimumFractionDigits: digits, maximumFractionDigits: digits
  });
  const signed = (value, digits = 1) => (value > 0.5 * 10 ** -digits ? "+" : "") + num(value, digits);
  const rounded = value => Math.round(value * 10) / 10;
  const sampleTrend = rounded((sum(history.slice(-6)) / sum(history.slice(-18, -12)) - 1) * 100);
  const climates = [
    { name: "常温参考", values: [sampleTrend, 0, 0] },
    { name: "夏季持续高温", values: [sampleTrend, 6, 0] },
    { name: "春节提前至1月", values: [sampleTrend, 0, -6] }
  ];
  const params = [
    { id: "trend", name: "基础增长率", unit: "%", min: -10, max: 15, step: 0.1 },
    { id: "heat", name: "盛夏高温增幅", unit: "%", min: 0, max: 12, step: 0.5 },
    { id: "shift", name: "2月移至1月电量", unit: "亿千瓦时", min: -12, max: 12, step: 0.5 }
  ];
  let count = 0;

  function styles() {
    if (document.getElementById("lab-methods-style")) return;
    const node = document.createElement("style");
    node.id = "lab-methods-style";
    node.textContent = [
      ".lm{--lm-ink:#102b2c;--lm-teal:#087c71;--lm-line:#d7e3e0;--lm-fill:#eef6f3;max-width:100%;color:var(--lm-ink);font-family:inherit;font-size:14px;line-height:1.65}",
      ".lm *{box-sizing:border-box}.lm [hidden]{display:none!important}.lm :is(h3,h4,p){margin:0}.lm h3{font-size:1.15rem;line-height:1.5;color:var(--lm-ink)}.lm h4{font-size:.98rem;margin:0 0 8px;color:var(--lm-ink)}",
      ".lm .lm-lead{padding:14px 16px;border-left:4px solid var(--lm-teal);background:var(--lm-fill);border-radius:0 8px 8px 0;margin:14px 0;font-weight:600}.lm .lm-note{font-size:.81rem;color:#49615e;margin:7px 0 12px}.lm .lm-note:last-child{margin-bottom:0}",
      ".lm .lm-controls{display:flex;flex-wrap:wrap;gap:7px;align-items:center;margin:10px 0 14px}.lm button{font:inherit;font-size:.83rem;border:1px solid #a9c4be;color:#245752;background:white;border-radius:20px;padding:4px 13px;cursor:pointer}.lm button[aria-pressed=true],.lm button:hover{background:#e2f2ec;color:#064e46;border-color:#54998e}.lm button:focus-visible,.lm input:focus-visible,.lm summary:focus-visible{outline:2px solid #087c71;outline-offset:3px}.lm .lm-reset{margin-left:auto}",
      ".lm .lm-tiles,.lm .lm-sliders{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(155px,100%),1fr));gap:9px;margin:8px 0 16px}.lm .lm-tile,.lm .lm-slider{border:1px solid var(--lm-line);border-radius:9px;padding:10px 13px;background:white}.lm .lm-tile>span{font-size:.78rem;color:#49615e;display:block}.lm .lm-tile strong{font-variant-numeric:tabular-nums;font-size:1.35rem;color:var(--lm-ink);font-weight:650}.lm .lm-tile small{margin-left:4px;font-size:.78rem;color:#49615e}",
      ".lm .lm-scroll{overflow-x:auto;margin:7px 0}.lm table{width:100%;border-collapse:collapse;font-size:.83rem;color:var(--lm-ink);white-space:nowrap}.lm th,.lm td{text-align:right;border-bottom:1px solid var(--lm-line);padding:7px 9px;font-variant-numeric:tabular-nums}.lm th:first-child,.lm td:first-child{text-align:left}.lm thead th{background:#f3f8f6;font-weight:600;color:#49615e}.lm tbody th{font-weight:500}.lm tfoot th,.lm tfoot td{font-weight:650;background:var(--lm-fill)}",
      ".lm .lm-number{display:inline-block;width:5.2em;padding:3px 5px;border:1px solid #a9c4be;border-radius:4px;background:white;text-align:right;color:var(--lm-ink);font:inherit}.lm .lm-economic td:last-child{min-width:82px}.lm .lm-positive{color:#087c71;font-weight:650}.lm .lm-negative{color:#85451d;font-weight:650}.lm .lm-gdp{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:12px 0}.lm .lm-warning{color:#85451d}",
      ".lm .lm-slider label{display:flex;justify-content:space-between;gap:5px;flex-wrap:wrap;font-size:.83rem}.lm .lm-slider output{font-weight:650;color:#075c52}.lm input[type=range]{width:100%;accent-color:var(--lm-teal);margin:12px 0 1px}.lm details{padding:8px 0;border-top:1px solid var(--lm-line);margin-top:10px}.lm summary{font-weight:600;cursor:pointer;color:#22554f}.lm details p{margin:8px 0}.lm .lm-chart{max-width:100%;background:white;border:1px solid var(--lm-line);border-radius:9px;padding:8px}.lm .lm-chart svg{width:100%;height:auto;display:block;max-height:230px}.lm .lm-key{display:flex;align-items:center;gap:14px;flex-wrap:wrap;font-size:.76rem;color:#49615e}.lm .lm-key span{display:inline-flex;align-items:center;gap:6px}.lm .lm-mark{display:inline-block;width:20px;border-top:3px solid #087c71}.lm .lm-dash{border-top:2px dashed #627a80}.lm .lm-status{font-size:.79rem;color:#49615e}.lm .lm-method{font-size:.84rem;color:#49615e;margin-top:9px}",
      "@media(max-width:550px){.lm{font-size:13px}.lm td,.lm th{padding:6px 5px}.lm .lm-reset{margin-left:0}.lm .lm-tile,.lm .lm-slider{padding:8px 10px}.lm .lm-tile strong{font-size:1.12rem}.lm .lm-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.lm .lm-number{width:4.7em}}"
    ].join("\n");
    document.head.appendChild(node);
  }

  function tiles(items) {
    return '<div class="lm-tiles">' + items.map(item =>
      '<div class="lm-tile"><span>' + item[0] + '</span><strong>' + item[1] + '</strong><small>' + item[2] + "</small></div>"
    ).join("") + "</div>";
  }

  function presets(items) {
    return '<div class="lm-controls" aria-label="预设情景">' + items.map((item, index) =>
      '<button type="button" data-preset="' + index + '" aria-pressed="' + (index === 0) + '">' + item.name + "</button>"
    ).join("") + '<button type="button" class="lm-reset" data-reset>恢复初始值</button><button type="button" data-export>导出本次测算</button></div>';
  }

  function markdownTable(table) {
    const rows = Array.from(table.rows, row => Array.from(row.cells, cell => {
      const field = cell.querySelector("input");
      return (field ? field.value : cell.textContent).trim();
    }));
    rows.splice(1, 0, rows[0].map(() => "---"));
    return rows.map(row => "| " + row.join(" | ") + " |").join("\n");
  }

  function exportResult(root, title, extraLines) {
    const metrics = Array.from(root.querySelectorAll("[data-metrics] .lm-tile"), tile =>
      "- " + tile.firstElementChild.textContent + "：" + tile.querySelector("strong").textContent + tile.lastElementChild.textContent);
    const text = ["# " + title, "", "示例区域 · 合成数据。此文件记录页面当前参数与计算结果。", "",
      "## 研判结论", "", root.querySelector("[data-summary]").textContent, "", ...metrics, "", ...extraLines].join("\n");
    const url = URL.createObjectURL(new Blob(["\ufeff" + text + "\n"], { type: "text/markdown;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = title + ".md";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function selectPreset(root, selected) {
    root.querySelectorAll("[data-preset]").forEach(button =>
      button.setAttribute("aria-pressed", String(Number(button.dataset.preset) === selected)));
  }

  function input(label, name, value, min, max) {
    return '<input aria-label="' + label + '" class="lm-number" data-field="' + name + '" type="number" min="' + min +
      '" max="' + max + '" step="0.1" value="' + value + '">';
  }

  function economic(root) {
    const base = economies[0];
    const rows = sectors.map((sector, i) => '<tr><th scope="row">' + sector + "</th><td>" +
      input(sector + "基期用电占比，百分数", "weight", base.weights[i], 0, 100) + "</td><td>" +
      input(sector + "用电同比增速，百分数", "rate", base.rates[i], -100, 200) +
      '</td><td class="lm-contribution"></td></tr>').join("");
    root.innerHTML = '<h3>谁在拉动用电增长？</h3><p class="lm-note">示例区域 · 合成数据。各部门对全社会用电增长的贡献，等于基期用电占比乘以本期增速。改变这两组参数，可以看出哪个部门对总增速的影响最大。</p>' +
      presets(economies) + '<div class="lm-lead" data-summary aria-live="polite"></div><div data-metrics></div>' +
      '<div class="lm-scroll"><table class="lm-economic"><thead><tr><th scope="col">用电类别</th><th scope="col">基期占比（%）</th><th scope="col">用电增速（%）</th><th scope="col">贡献（百分点）</th></tr></thead><tbody>' + rows +
      '</tbody><tfoot><tr><th scope="row">合计</th><td data-total-weight></td><td>—</td><td data-total-rate></td></tr></tfoot></table></div>' +
      '<label class="lm-gdp">可比价GDP同比增速（%）' + input("可比价GDP同比增速，百分数", "gdp", base.gdp, -50, 100) + "</label>" +
      '<details><summary>计算方法与适用范围</summary><p class="lm-method">各类贡献（百分点）＝基期用电量占比 × 本期用电同比增速。合计贡献等于全社会用电同比增速。增速差取用电增速减实际GDP增速，弹性系数取两者之比。GDP增速为零时不计算弹性，接近零时比值容易失真。</p><p class="lm-method">各类别须互斥，并使用相同地区、期间和口径。城乡居民单列。此处衡量用电增长的来源，解释GDP变化还需结合行业增加值、气温及电气化等因素。</p></details>';

    const fields = name => Array.from(root.querySelectorAll('[data-field="' + name + '"]'));
    const weightInputs = fields("weight");
    const rateInputs = fields("rate");
    const gdpInput = fields("gdp")[0];
    const cells = root.querySelectorAll(".lm-contribution");
    function update() {
      const weights = weightInputs.map(el => el.valueAsNumber);
      const rates = rateInputs.map(el => el.valueAsNumber);
      const totalWeight = sum(weights);
      const okNumber = el => Number.isFinite(el.valueAsNumber) && el.validity.valid;
      const valid = [...weightInputs, ...rateInputs].every(okNumber) && Math.abs(totalWeight - 100) < 0.001;
      const gdpOk = okNumber(gdpInput);
      const gdp = gdpInput.valueAsNumber;
      root.querySelector("[data-total-weight]").textContent = Number.isFinite(totalWeight) ? num(totalWeight) : "—";
      const impacts = rates.map((rate, i) => rate * weights[i] / 100);
      cells.forEach((cell, i) => {
        cell.textContent = valid ? signed(impacts[i], 2) : "—";
        cell.className = "lm-contribution " + (valid && impacts[i] < 0 ? "lm-negative" : "lm-positive");
      });
      const total = sum(impacts);
      root.querySelector("[data-total-rate]").textContent = valid ? signed(total, 2) : "—";
      const compare = valid && gdpOk;
      root.querySelector("[data-export]").disabled = !compare;
      root.querySelector("[data-metrics]").innerHTML = tiles([
        ["全社会用电增速", valid ? num(total, 2) : "—", "%"],
        ["用电与GDP增速差", compare ? signed(total - gdp, 2) : "—", "个百分点"],
        ["电力消费弹性系数", compare && gdp !== 0 ? num(total / gdp, 2) : "—", ""]
      ]);
      let summary = "";
      if (!valid) {
        summary = "请将五类基期占比合计调整为100%，并检查各项输入。";
      } else {
        const driver = impacts.reduce((best, value, i) => Math.abs(value) > Math.abs(impacts[best]) ? i : best, 0);
        summary = "情景下全社会用电" + (total >= 0 ? "增长" : "下降") + num(Math.abs(total), 2) + "%。";
        if (Math.abs(impacts[driver]) > 0.0001) summary += sectors[driver] + (impacts[driver] >= 0 ? "拉动" : "拉低") +
          num(Math.abs(impacts[driver]), 2) + "个百分点，对总增速影响最大。";
        if (!gdpOk) summary += "请补充有效的GDP增速。";
        else if (Math.abs(gdp) < 0.5) summary += gdp === 0 ? "GDP增速为零，弹性无定义。" : "GDP增速接近零，宜优先观察增速差。";
      }
      root.querySelector("[data-summary]").textContent = summary;
    }
    root.addEventListener("input", () => { selectPreset(root, -1); update(); });
    root.addEventListener("click", event => {
      if (event.target.closest("[data-export]")) {
        exportResult(root, "分部门用电增长贡献测算", ["## 输入与分项贡献", "",
          "可比价GDP同比增速为" + gdpInput.value + "%。", "", markdownTable(root.querySelector(".lm-economic")), "",
          "## 计算口径", "", ...Array.from(root.querySelectorAll(".lm-method"), el => el.textContent)]);
        return;
      }
      const button = event.target.closest("button[data-preset],button[data-reset]");
      if (!button) return;
      const index = Number(button.dataset.preset || 0);
      const scenario = economies[index];
      weightInputs.forEach((el, i) => { el.value = scenario.weights[i]; });
      rateInputs.forEach((el, i) => { el.value = scenario.rates[i]; });
      gdpInput.value = scenario.gdp;
      selectPreset(root, index);
      update();
    });
    update();
  }

  function backtest() {
    const rows = [];
    for (let month = 24; month < history.length; month++) {
      const lastYear = history[month - 12];
      const trendFactor = sum(history.slice(month - 6, month)) / sum(history.slice(month - 18, month - 12));
      rows.push({ actual: history[month], baseline: lastYear, trend: lastYear * trendFactor });
    }
    const actualTotal = sum(rows.map(row => row.actual));
    const wape = field => sum(rows.map(row => Math.abs(row[field] - row.actual))) / actualTotal * 100;
    const values = rows.map((row, i) => "<tr><th scope='row'>" + (i + 1) + "月</th><td>" + num(row.actual) +
      "</td><td>" + num(row.baseline) + "</td><td>" + num(row.trend) + "</td></tr>").join("");
    return "<details><summary>查看滚动回测 · 12个单月留出</summary>" +
      '<p class="lm-method">取连续36个月合成样本，对末12个月逐月预测。每次预测只使用目标月之前的数据。基准法沿用上年同月电量，趋势法再乘以最近6个月用电量相对上年同期的比值。误差按绝对误差之和除以同期实际电量之和计算（WAPE）。</p>' +
      tiles([["同月基准法 WAPE", num(wape("baseline"), 2), "%"], ["趋势修正法 WAPE", num(wape("trend"), 2), "%"]]) +
      '<p class="lm-note">回测检验单月基准和趋势推算流程。高温与节假日参数用于前瞻情景，未参与历史拟合。真实业务精度需另用同口径实测数据验证。</p>' +
      '<div class="lm-scroll"><table><thead><tr><th>第三年月份</th><th>样本值</th><th>同月基准法</th><th>趋势修正法</th></tr></thead><tbody>' +
      values + '</tbody></table></div><p class="lm-note">单位为亿千瓦时。</p></details>';
  }

  function lineChart(base, projected) {
    const left = 39, right = 650, top = 16, bottom = 132;
    const min = Math.floor(Math.min(...base, ...projected) / 10) * 10 - 5;
    const max = Math.ceil(Math.max(...base, ...projected) / 10) * 10 + 5;
    const x = i => left + i * (right - left) / 11;
    const y = value => bottom - (value - min) * (bottom - top) / (max - min);
    const points = values => values.map((value, i) => num(x(i), 1) + "," + num(y(value), 1)).join(" ");
    const levels = [min, (min + max) / 2, max].map(value =>
      '<line x1="' + left + '" x2="' + right + '" y1="' + y(value) + '" y2="' + y(value) + '" stroke="#dee9e5"/>' +
      '<text x="' + (left - 7) + '" y="' + (y(value) + 4) + '" text-anchor="end">' + num(value, 0) + "</text>"
    ).join("");
    const months = [0, 2, 4, 6, 8, 11].map(i =>
      '<text x="' + x(i) + '" y="155" text-anchor="middle">' + (i + 1) + "月</text>").join("");
    return '<div class="lm-chart"><div class="lm-key"><span>亿千瓦时</span><span><i class="lm-mark lm-dash"></i>趋势基线</span><span><i class="lm-mark"></i>调整后预测</span></div>' +
      '<svg viewBox="0 0 682 164" role="img" aria-label="趋势基线和调整后预测的月度走势，各月精确值见下方表格。"><g fill="#49615e" font-size="13" font-family="sans-serif">' +
      levels + months + '</g><polyline fill="none" stroke="#087c71" stroke-width="5" points="' + points(projected) +
      '"/><polyline fill="none" stroke="#566c72" stroke-width="2" stroke-dasharray="5 4" points="' + points(base) +
      '"/>' + projected.map((value, i) => '<circle cx="' + x(i) + '" cy="' + y(value) + '" r="3" fill="#087c71"/>').join("") +
      "</svg></div>";
  }

  function forecast(root) {
    const prefix = "lm-" + (++count) + "-";
    const controls = params.map((p, i) => '<div class="lm-slider"><label for="' + prefix + p.id + '">' +
      p.name + '<output for="' + prefix + p.id + '" data-output="' + p.id + '"></output></label><input type="range" id="' +
      prefix + p.id + '" data-param="' + p.id + '" min="' + p.min + '" max="' + p.max + '" step="' + p.step + '" value="' +
      climates[0].values[i] + '"></div>').join("");
    root.innerHTML = '<h3>高温和春节错期会怎样改变月度电量？</h3><p class="lm-note">示例区域 · 合成数据。趋势基线按上年同月用电量和基础增长率推算，在此基础上分别计入高温带来的新增电量和春节错期造成的月间转移。</p>' +
      presets(climates) + '<div class="lm-lead" data-summary aria-live="polite"></div><div data-metrics></div><div class="lm-sliders">' +
      controls + '</div><div data-chart></div><details><summary>查看12个月的电量分解</summary><div class="lm-scroll"><table><thead><tr><th>月份</th><th>上年样本</th><th>趋势基线</th><th>高温增量</th><th>春节移量</th><th>调整后预测</th></tr></thead><tbody data-rows></tbody></table></div><p class="lm-note">单位为亿千瓦时。合计按未舍入值计算。</p></details>' +
      '<details><summary>计算方法与适用范围</summary><p class="lm-method">趋势基线＝上年同月电量 ×（1＋基础增长率）。初始增长率采用样本最近6个月累计用电同比。7、8月按所设高温增幅调增基线，6、9月取该增幅的一半。春节参数为正表示从2月移至1月，为负表示从1月移至2月，两个月合计不变。上述参数是演示假设，可作比较静态分析。</p><p class="lm-method">真实预测需结合各地工作日历、停复工、日度气温敏感性及最新经济指标估计参数。月度电量用于观察能量需求，顶峰容量还需小时负荷曲线。</p></details>' + backtest();
    const sliders = params.map(p => root.querySelector('[data-param="' + p.id + '"]'));
    function update() {
      const [trend, heat, shift] = sliders.map(el => el.valueAsNumber);
      params.forEach((p, i) => {
        root.querySelector('[data-output="' + p.id + '"]').textContent = num(sliders[i].valueAsNumber) + p.unit;
      });
      const base = latest.map(value => value * (1 + trend / 100));
      const heating = base.map((value, i) => value * heat / 100 * heatExposure[i]);
      const holiday = latest.map((_, i) => i === 0 ? shift : i === 1 ? -shift : 0);
      const projected = base.map((value, i) => value + heating[i] + holiday[i]);
      const yoy = (sum(projected) / sum(latest) - 1) * 100;
      const hotSum = sum(heating);
      const month = projected.indexOf(Math.max(...projected)) + 1;
      let summary = "情景下全年用电量" + num(sum(projected)) + "亿千瓦时，" + month + "月用电量最高。";
      if (hotSum > 0) summary += "高温使6—9月合计增加" + num(hotSum) + "亿千瓦时。";
      if (shift !== 0) summary += "春节错期使" + (shift > 0 ? "2月" : "1月") + "的" + num(Math.abs(shift)) + "亿千瓦时移至" + (shift > 0 ? "1月" : "2月") + "，全年电量不变。";
      if (hotSum === 0 && shift === 0) summary += "各月按基础增长率推算。选择高温或春节情景后，图中显示额外增减的电量。";
      root.querySelector("[data-summary]").textContent = summary;
      root.querySelector("[data-metrics]").innerHTML = tiles([["全年预测电量", num(sum(projected)), "亿千瓦时"], ["较上年增长", signed(yoy, 2), "%"], ["较趋势基线增量", signed(sum(projected) - sum(base)), "亿千瓦时"]]);
      root.querySelector("[data-chart]").innerHTML = lineChart(base, projected);
      root.querySelector("[data-rows]").innerHTML = projected.map((value, i) => "<tr><th scope='row'>" + (i + 1) +
        "月</th><td>" + num(latest[i]) + "</td><td>" + num(base[i]) + "</td><td>" + signed(heating[i]) + "</td><td>" +
        signed(holiday[i]) + "</td><td>" + num(value) + "</td></tr>").join("") +
        '<tr><th scope="row">全年</th><td>' + num(sum(latest)) + "</td><td>" + num(sum(base)) + "</td><td>" + signed(hotSum) + "</td><td>0.0</td><td>" + num(sum(projected)) + "</td></tr>";
    }
    root.addEventListener("input", () => { selectPreset(root, -1); update(); });
    root.addEventListener("click", event => {
      if (event.target.closest("[data-export]")) {
        const tables = root.querySelectorAll("table");
        const validation = Array.from(root.querySelectorAll("details .lm-tile"), tile =>
          "- " + tile.firstElementChild.textContent + "：" + tile.querySelector("strong").textContent + "%");
        exportResult(root, "月度用电需求情景测算", ["## 情景设置", "",
          ...params.map((p, i) => "- " + p.name + "：" + sliders[i].value + p.unit),
          "", "## 月度电量分解（亿千瓦时）", "", markdownTable(tables[0]), "", "合计按未舍入值计算。",
          "", "## 计算口径", "", ...Array.from(root.querySelectorAll("details:nth-last-child(2) .lm-method"), el => el.textContent),
          "", "## 合成样本的滚动单月回测", "", root.querySelector("details:last-child .lm-method").textContent, "",
          ...validation, "", markdownTable(tables[1]), "",
          "上表单位为亿千瓦时。回测只检验单月基准与趋势推算流程，高温和春节情景参数另行设定。"]);
        return;
      }
      const button = event.target.closest("button[data-preset],button[data-reset]");
      if (!button) return;
      const index = Number(button.dataset.preset || 0);
      sliders.forEach((el, i) => { el.value = climates[index].values[i]; });
      selectPreset(root, index);
      update();
    });
    update();
  }

  window.LabMethods = {
    render(container, type) {
      if (!container || !["econ", "forecast"].includes(type)) return;
      styles();
      const root = document.createElement("section");
      root.className = "lm";
      container.replaceChildren(root);
      if (type === "econ") economic(root);
      else forecast(root);
    }
  };
})();
