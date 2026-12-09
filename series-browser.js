(() => {
  "use strict";
  const base = "./assets/lab-series/";
  const pageSize = 30;
  const number = new Intl.NumberFormat("zh-CN");
  let catalogRequest;

  async function fetchData(path, format) {
    const response = await fetch(base + path);
    if (!response.ok) throw new Error("HTTP " + response.status);
    return format === "json" ? response.json() : response.text();
  }

  function catalog() {
    if (!catalogRequest) {
      catalogRequest = fetchData("catalog.json", "json").catch(error => {
        catalogRequest = undefined;
        throw error;
      });
    }
    return catalogRequest;
  }

  function period(day, frequency) {
    if (frequency === "年") return day.slice(0, 4) + "年";
    if (frequency === "季") return day.slice(0, 4) + "年" + Math.ceil(Number(day.slice(5, 7)) / 3) + "季度";
    if (frequency === "月") return day.slice(0, 7);
    return day;
  }

  function options(select, items, label) {
    const values = [...new Set(items)].sort((a, b) => a.localeCompare(b, "zh-CN"));
    select.replaceChildren(new Option(label, ""), ...values.map(value => new Option(value, value)));
  }

  function drawTrend(view, rows, series) {
    const values = rows.map(row => Number(row[1]));
    const low = Math.min(...values), high = Math.max(...values);
    const start = Date.parse(rows[0][0]), end = Date.parse(rows.at(-1)[0]);
    const x = day => end === start ? 350 : 4 + 692 * (Date.parse(day) - start) / (end - start);
    const y = value => low === high ? 47 : 89 - 84 * (value - low) / (high - low);
    const trace = rows.map((row, i) => (i ? "L" : "M") + x(row[0]).toFixed(2) + "," + y(values[i]).toFixed(2)).join(" ");
    view.querySelector("path").setAttribute("d", trace);
    const endDot = view.querySelector("circle");
    endDot.setAttribute("cx", x(rows.at(-1)[0])); endDot.setAttribute("cy", y(values.at(-1)));
    view.querySelector("[data-chart-high]").textContent = String(high);
    view.querySelector("[data-chart-low]").textContent = String(low);
    view.querySelector("[data-chart-start]").textContent = period(rows[0][0], series.frequency);
    view.querySelector("[data-chart-end]").textContent = period(rows.at(-1)[0], series.frequency);
  }

  async function render(host, parseCSV, preferred) {
    host.innerHTML = `<section class="lr-series lr-dataset">
      <div class="ls-title"><div><p class="lr-intro" data-summary role="status">正在读取指标目录…</p></div>
      <a class="ls-link" download href="${base}energy-monitoring.zip">下载全部数据（ZIP）↓</a></div>
      <div class="ls-filters" hidden><label>主题<select data-topic-filter></select></label><label>地区<select data-region-filter></select></label>
      <label>搜索指标<input type="search" placeholder="名称、指标代码或来源" data-query></label></div>
      <label class="ls-picker" hidden><span data-match></span><select aria-label="选择监测指标" data-code></select></label>
      <p data-status role="status"></p>
      <article class="ls-detail" hidden><h3 data-name></h3><dl data-meta></dl><p class="lr-precision" data-note hidden></p>
      <div class="ls-dates"><label>起始日期<input type="date" data-from></label><label>截止日期<input type="date" data-to></label>
      <button type="button" data-reset>全部日期</button><a class="ls-link" data-download-csv download>下载本指标完整 CSV ↓</a></div>
      <div data-values hidden><figure class="ls-chart"><figcaption>历史走势 <span data-chart-unit></span></figcaption>
      <div class="ls-chart-body"><div><span data-chart-high></span><span data-chart-low></span></div>
      <svg viewBox="0 0 700 94" preserveAspectRatio="none" role="img" aria-label="所选指标在查询期间的走势，具体数值见下表">
      <path fill="none" stroke="#087164" stroke-width="1.5" vector-effect="non-scaling-stroke"></path><circle r="2.5" fill="#087164"></circle></svg></div>
      <div class="ls-chart-dates"><span data-chart-start></span><span data-chart-end></span></div></figure>
      <div data-kg-series-slot></div>
      <div class="ls-pagination"><span data-page-label></span><button type="button" data-prev>上一页</button><button type="button" data-next>下一页</button></div>
      <table class="ls-points"><thead><tr><th scope="col">统计期</th><th scope="col" data-value-heading>数值</th></tr></thead><tbody></tbody></table></div></article></section>`;
    const view = host.querySelector(".lr-series");
    const el = selector => view.querySelector(selector);
    const topic = el("[data-topic-filter]"), region = el("[data-region-filter]"), query = el("[data-query]");
    const choice = el("[data-code]"), from = el("[data-from]"), to = el("[data-to]"), status = el("[data-status]");
    const detail = el(".ls-detail"), valuesView = el("[data-values]");
    let table, series, points = [], filtered = [], page = 0, requestId = 0;
    try {
      table = await catalog();
    } catch {
      el("[data-summary]").textContent = "指标目录加载失败，请刷新页面重试。";
      return;
    }
    if (!view.isConnected) return;
    el("[data-summary]").textContent = number.format(table.seriesCount) + " 项指标 · " + number.format(table.observationCount) + " 条历史观测";
    options(topic, table.series.map(s => s.topic), "全部主题");
    options(region, table.series.map(s => s.region), "全部地区");
    el(".ls-filters").hidden = false; el(".ls-picker").hidden = false;
    const lookup = new Map(table.series.map(s => [s.code, s]));

    function pageTable() {
      const end = filtered.length - page * pageSize;
      const rows = filtered.slice(Math.max(0, end - pageSize), end).reverse();
      const body = el("tbody");
      body.replaceChildren();
      for (const row of rows) {
        const tr = body.insertRow();
        tr.insertCell().textContent = period(row[0], series.frequency);
        tr.insertCell().textContent = row[1];
      }
      el("[data-page-label]").textContent = number.format(filtered.length) + " 条观测 · 第 " + (page + 1) + " / " + Math.ceil(filtered.length / pageSize) + " 页";
      el("[data-prev]").disabled = page === 0;
      el("[data-next]").disabled = end <= pageSize;
    }

    function applyDates() {
      if (!points.length) return;
      filtered = points.filter(row => (!from.value || row[0] >= from.value) && (!to.value || row[0] <= to.value));
      page = 0;
      valuesView.hidden = !filtered.length;
      status.textContent = filtered.length ? "" : (from.value && to.value && from.value > to.value ? "起始日期晚于截止日期。" : "所选日期范围内没有观测。");
      if (!filtered.length) return;
      drawTrend(view, filtered, series);
      pageTable();
    }

    async function choose() {
      const id = ++requestId;
      series = lookup.get(choice.value);
      points = [];
      valuesView.hidden = true;
      detail.hidden = !series;
      if (!series) { status.textContent = "没有匹配的指标，可调整主题、地区或搜索词。"; return; }
      el("[data-name]").textContent = series.name;
      const meta = el("[data-meta]");
      meta.replaceChildren();
      for (const [label, value] of [["地区",series.region],["频率",series.frequency],["单位",series.unit],["原始来源",series.source],
        ["指标代码",series.code],["观测期间",period(series.start,series.frequency) + " 至 " + period(series.end,series.frequency)]]) {
        const pair = document.createElement("div"), key = document.createElement("dt"), term = document.createElement("dd");
        key.textContent = label; term.textContent = value; pair.append(key, term); meta.append(pair);
      }
      el("[data-note]").textContent = series.note || ""; el("[data-note]").hidden = !series.note;
      el("[data-value-heading]").textContent = "数值（" + series.unit + "）";
      el("[data-chart-unit]").textContent = "（" + series.unit + "）";
      from.value = ""; to.value = "";
      for (const input of [from, to]) { input.min = series.start; input.max = series.end; }
      const file = "points/" + series.code + ".csv";
      el("[data-download-csv]").href = base + file;
      el("[data-download-csv]").download = series.code + ".csv";
      if (window.LabKnowledgeGraph) {
        window.LabKnowledgeGraph.mountWidget(el("[data-kg-series-slot]"), "series", series.code);
      }
      status.textContent = "正在读取观测数据…";
      try {
        const text = await fetchData(file, "text");
        if (id !== requestId || !view.isConnected) return;
        const rows = parseCSV(text).slice(1);
        if (rows.length !== series.count) throw new Error("Observation count mismatch");
        points = rows;
        applyDates();
      } catch {
        if (id === requestId && view.isConnected) status.textContent = "观测数据加载失败，请重新选择指标或下载数据包。";
      }
    }

    function filter() {
      const terms = query.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const matches = table.series.filter(s => (!topic.value || topic.value === s.topic) && (!region.value || region.value === s.region) &&
        terms.every(term => [s.name,s.code,s.source,s.region,s.topic].join(" ").toLowerCase().includes(term)));
      const prior = choice.value;
      choice.replaceChildren(...matches.map(s => new Option(s.name + " · " + s.frequency + " · " + s.code, s.code)));
      choice.disabled = !matches.length;
      if (matches.some(s => s.code === prior)) choice.value = prior;
      else if (preferred && matches.some(s => s.code === preferred)) choice.value = preferred;
      else if (matches.some(s => s.code === "S0026989")) choice.value = "S0026989";
      el("[data-match]").textContent = "选择指标（" + matches.length + " 项）";
      if (choice.value !== prior || !series) choose();
    }
    topic.addEventListener("change", filter); region.addEventListener("change", filter); query.addEventListener("input", filter);
    choice.addEventListener("change", choose);
    from.addEventListener("input", applyDates); to.addEventListener("input", applyDates);
    el("[data-reset]").addEventListener("click", () => { from.value = ""; to.value = ""; applyDates(); });
    el("[data-prev]").addEventListener("click", () => { page--; pageTable(); });
    el("[data-next]").addEventListener("click", () => { page++; pageTable(); });
    filter();
  }

  window.LabSeriesBrowser = { render, catalog };
})();
