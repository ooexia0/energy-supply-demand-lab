(() => {
  "use strict";

  const observationThemes = [
    ["supply", "一次能源生产", "煤、油、气的产量，按全球及主要资源国、全国和省区列示。"],
    ["price", "能源采购与价格", "国际原油（布伦特/WTI/迪拜）、天然气（Henry Hub/欧洲 TTF/日本 LNG）、动力煤（澳煤/南非煤）及国内流通价与地方样本价。"],
    ["balance", "发电与供需平衡", "分电源发电量和水电丰枯季变化，用于判断电量平衡偏紧的月份。"]
  ];

  const assets = [
    ["模型", "行业用电增量分解", "按上年同期行业用电权重计算增长贡献，解释总量变化由哪些行业拉动。", "合成示例", 0],
    ["模型", "分产业需求预测与平衡", "分别测算一、二、三产业和居民用电量，汇总后与同口径可供电量比较。", "合成示例", 1],
    ["模型", "典型时段供需校核", "比较峰段负荷与可用供应，计及已落实的需求响应后复算缺口。", "合成示例", 2],
    ["智能体", "供需研判研究助手", "按研究问题检索指标、调用模型并起草研判意见，每一步的输入与引用都保留，由研究人员复核后使用。", "建议建设"],
    ["技能", "统计口径核对", "统一地区映射、单位换算和时间对齐规则，自动列出不同来源之间的口径差异。", "建议建设"],
    ["工具", "滚动回测与版本比较", "只用当时可得的信息逐月回测，比较预测误差、偏差方向和数据修订的影响。", "建议建设"]
  ];

  const reports = [
    {
      name: "电力看经济专报", metric: "6.0", unit: "个百分点", metricLabel: "装备制造拉动样本用电增长",
      headline: "装备制造贡献了三类行业样本用电增量的三分之二",
      lead: "示例月，三类行业合计用电109亿千瓦时，同比增长9%。其中装备制造增加6亿千瓦时，贡献了全部增量的三分之二。",
      calculation: "上年同期，材料加工、装备制造、其他样本行业用电分别为50、30、20亿千瓦时，本期分别为53、36、20亿千瓦时。装备制造拉动合计用电增长（36－30）÷100×100＝6.0个百分点，增量贡献率为6÷9≈66.7%。",
      use: "若要据此判断生产景气变化，可继续核对产品产量、开工天数及企业自发自用电。本例结论仅适用于列出的三个行业。"
    },
    {
      name: "月度预测与平衡简报", metric: "0.86", unit: "亿千瓦时", metricLabel: "示例月可供电量盈余",
      headline: "分产业预测用电105.14亿千瓦时，预计月度电量总体平衡",
      lead: "示例月合计用电较上年同期增长5.14%。在本地供应和省间受入按假设兑现的情况下，全月可供电量为106亿千瓦时，较预测需求高0.86亿千瓦时。",
      calculation: "一、二、三产业及居民上年同期用电分别为2、60、18、20亿千瓦时。分别取5%、4%、8%、6%的增速，预测需求为2.10＋62.40＋19.44＋21.20＝105.14亿千瓦时。本地可供94亿千瓦时，加省间净受入12亿千瓦时，两项均已折至用电侧。",
      use: "如净受入减少1亿千瓦时、其余条件不变，月度电量将短缺0.14亿千瓦时。顶峰能力还需按小时校核。"
    },
    {
      name: "保供预警研判", metric: "5", unit: "万千瓦", metricLabel: "需求响应后峰段剩余缺口",
      headline: "晚峰连续两小时供应偏紧，落实需求响应后仍有缺口",
      lead: "示例日19—21时，连续两个小时的负荷均为700万千瓦。计入净受入后，每小时仍差15万千瓦，若落实10万千瓦需求响应，缺口降至5万千瓦。",
      calculation: "每小时本地可用出力610万千瓦、净受入75万千瓦，合计供应685万千瓦。响应后每小时需求为700－10＝690万千瓦，剩余缺口为690－685＝5万千瓦。两小时累计未覆盖电量为5×2＝10万千瓦时。",
      use: "示例假设响应可连续维持两小时且未预先计入负荷。后续宜校核可追加的省间互济、储能电量与持续放电能力。本例仅计算电力电量缺口。"
    }
  ];

  const policies = [
    ["加快构建新型电力系统行动方案（2024—2027年）", "发改能源〔2024〕1128号", "https://zfxxgk.nea.gov.cn/2024-07/25/c_1310783890.htm"],
    ["电力负荷管理办法（2023年版）", "发改运行规〔2023〕1261号", "https://zfxxgk.ndrc.gov.cn/web/iteminfo.jsp?id=20275"]
  ];

  const css = `
    .labres{color:var(--ink,#102b2c);max-width:1320px;margin-inline:auto;font-family:inherit;line-height:1.65}
    .labres *{box-sizing:border-box}.labres h1,.labres h2,.labres h3,.labres p{margin:0}
    .labres button,.labres a{font:inherit}.labres button{cursor:pointer;color:inherit}
    .labres .lr-head{margin:0 0 24px}.labres .lr-head h1{font-size:clamp(27px,3.4vw,42px);line-height:1.25;letter-spacing:-.04em}
    .labres .lr-head p,.labres .lr-intro{margin-top:8px;color:var(--muted,#536d67);font-size:15px}
    .labres .lr-nav{display:flex;flex-wrap:wrap;gap:5px;border-bottom:1px solid var(--line,#dbe4df);margin-bottom:24px}
    .labres .lr-nav button{border:0;border-bottom:3px solid transparent;margin:0 0 -1px;padding:10px 15px;background:transparent;font-weight:650}
    .labres .lr-nav button[aria-pressed=true]{border-color:var(--teal,#087c71);color:#07665c}
    .labres .lr-catalog{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
    .labres .lr-card,.labres .lr-report,.labres .lr-asset{border:1px solid var(--line,#dbe4df);border-radius:10px;background:white}
    .labres .lr-card{padding:20px}.labres h2{font-size:clamp(19px,2vw,25px);line-height:1.45}.labres h3{font-size:18px;line-height:1.45}
    .labres .lr-kicker{font-size:12px;color:#08675e;font-weight:700;letter-spacing:.04em;margin-bottom:6px}
    .labres .lr-row{padding:14px 0 12px;border-top:1px solid var(--line,#dbe4df)}
    .labres .lr-fields{margin:15px 0 0}.labres .lr-fields dt{font-weight:700;font-size:15px}.labres .lr-fields dd{margin:3px 0 0;font-size:14px}
    .labres .lr-note,.labres .lr-subtle{color:var(--muted,#536d67)}.labres .lr-note{font-size:13px;margin-top:16px}
    .labres .lr-assets{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:13px}
    .labres .lr-asset{padding:18px;display:flex;flex-direction:column;gap:9px}.labres .lr-asset p{font-size:14px}
    .labres .lr-asset footer{margin-top:auto;padding-top:10px;display:flex;justify-content:space-between;gap:8px;align-items:center;font-size:12px;color:var(--muted,#536d67)}
    .labres .lr-textbtn{border:0;background:transparent;padding:5px 0;color:#06695f;font-weight:700}
    .labres .lr-reports{display:grid;grid-template-columns:minmax(180px,.6fr) minmax(0,1.6fr);gap:18px;align-items:start}
    .labres .lr-choices{display:grid;gap:8px}.labres .lr-choice{width:100%;text-align:left;padding:14px;background:white;border:1px solid var(--line,#dbe4df);border-radius:8px;font-weight:650}
    .labres .lr-choice[aria-pressed=true]{background:#edf6f2;border-color:#7ab9a8;color:#075d55}
    .labres .lr-report{padding:clamp(17px,2.5vw,30px)}.labres .lr-report .lr-result{margin:18px 0;padding:12px 16px;background:#eef7f3;border-left:3px solid #16816a}
    .labres .lr-result strong{font-family:"Segoe UI",Arial,sans-serif;font-variant-numeric:tabular-nums;font-size:32px;line-height:1.2;letter-spacing:-.04em;color:#075e56}
    .labres .lr-result span{font-size:13px;margin-left:5px}.labres .lr-result small{display:block;color:#496c61}
    .labres .lr-report h3{margin-top:15px;font-size:15px}.labres .lr-report p{font-size:15px;line-height:1.85}
    .labres .lr-download{margin-top:18px;border:1px solid #0c6a60;background:#08695f;color:white;border-radius:7px;padding:7px 15px;font-weight:650;font-size:14px}
    .labres .lr-policies{margin-top:25px}.labres .lr-policies h2{font-size:16px}.labres .lr-policies ul{list-style:none;margin:6px 0 0;padding:0}
    .labres .lr-policies li{padding:6px 0}.labres .lr-policies a{color:#076a61;text-decoration:underline;text-underline-offset:3px;font-size:14px}
    .labres .lr-policies small{margin-left:8px;color:var(--muted,#536d67);font-size:12px}
    .labres .lr-datasets{margin:0 0 30px}.labres .lr-datasets h2{margin-bottom:12px}
    .labres .lr-datasets .lr-catalog{grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr))}
    .labres .lr-dataset-refs,.labres .lr-topics{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center}
    .labres .lr-dataset-refs{margin-top:12px;font-size:14px;color:var(--muted,#536d67)}
    .labres .lr-index-table a,.labres .lr-dataset-refs a,.labres .lr-back{color:#075e54;text-underline-offset:3px;font-weight:650}
    .labres .lr-back{display:inline-block;margin-bottom:12px;font-size:14px}
    .labres .lr-topics{margin:15px 0 6px;gap:6px}
    .labres .lr-topics button{border:1px solid #b8cfc6;border-radius:5px;background:#fff;padding:5px 10px;font-size:14px}
    .labres .lr-topics button[aria-pressed=true]{background:#e4f3ed;color:#07594f;border-color:#67a991;font-weight:650}
    .labres .lr-index-scroll{max-height:min(66vh,590px);margin-top:12px;overflow:auto;scrollbar-width:thin;border:1px solid #cbdcd5;border-radius:8px;background:white}
    .labres .lr-index-table{width:100%;border-collapse:separate;border-spacing:0;font-size:14px;line-height:1.55}
    .labres .lr-index-table :is(th,td){padding:10px 12px;text-align:left;vertical-align:top;border-bottom:1px solid #dde9e2}
    .labres .lr-index-table thead th{position:sticky;top:0;z-index:1;background:#eaf3ed;color:#284b42;font-weight:650;white-space:nowrap}
    .labres .lr-index-table th[scope=row]{font-weight:650}.labres .lr-index-table tr:last-child :is(td,th[scope=row]){border-bottom:0}
    .labres .lr-index-table td{font-variant-numeric:tabular-nums}.labres .lr-csv-scroll td{white-space:nowrap}
    .labres .lr-dataset-host{margin-top:16px}.labres .lr-dataset-host .lr-note{margin:0}
    .labres .lr-precision{margin-top:14px;padding:10px 14px;border-left:3px solid #76ac99;background:#eaf3ed;font-size:13px;color:#315b50}
    .labres .lr-precision a{color:#075e54;text-underline-offset:3px;white-space:nowrap}
    .labres .lr-trend-card{margin:16px 0 18px;padding:15px 18px;border:1px solid #cbdcd5;background:#fff;border-radius:8px}
    .labres .lr-trend-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px}.labres .lr-trend-head label{font-size:13px;color:#3b5d53}
    .labres .lr-trend-head select{font:inherit;color:#164d40;background:white;border:1px solid #aec8bc;border-radius:4px;padding:4px 7px;max-width:100%}
    .labres .lr-trend-meta{font-size:13px;color:#45665b;margin:4px 0}.labres .lr-trend-plot{display:block;width:100%;height:auto;max-height:200px}.labres .lr-trend-plot text{font-size:12px;fill:#49665c}
    .labres .lr-trend-values{display:flex;max-width:100%;overflow:auto;margin:6px 0 0;gap:0;border-top:1px solid #d7e3db;font-variant-numeric:tabular-nums}
    .labres .lr-trend-values div{flex:1;min-width:72px;padding:7px 6px 0 0}.labres .lr-trend-values dt{font-size:12px;color:#556e64}.labres .lr-trend-values dd{margin:0;font-size:15px;color:#194a3e;font-weight:650}
    @media(max-width:615px){.labres .lr-trend-card{padding:10px}.labres .lr-trend-values div{min-width:68px}.labres .lr-trend-head label{max-width:100%;display:flex;align-items:center;gap:4px}.labres .lr-trend-plot text{font-size:15px}}
    @media(max-width:615px){.labres .lr-index-table{font-size:13px}.labres .lr-index-table :is(th,td){padding:7px 8px}.labres .lr-index-table th[scope=row]{min-width:120px}.labres .lr-index-table td{min-width:80px}.labres .lr-datasets{margin-bottom:22px}}
    .labres :focus-visible{outline:3px solid #b36a0f;outline-offset:3px}
    @media(max-width:790px){.labres .lr-assets{grid-template-columns:repeat(2,minmax(0,1fr))}.labres .lr-reports{grid-template-columns:1fr}.labres .lr-choices{grid-template-columns:repeat(3,minmax(0,1fr))}.labres .lr-choice{padding:9px;font-size:14px}}
    @media(max-width:615px){.labres .lr-catalog,.labres .lr-assets{grid-template-columns:1fr}.labres .lr-nav{gap:0}.labres .lr-nav button{font-size:14px;padding:8px}.labres .lr-policies small{display:block;margin-left:0}}
  `;

  const escapeCatalog = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[char]);

  function catalogLink(url, label, allowLocal = false) {
    if (typeof url !== "string" || !url.trim()) return "";
    const local = allowLocal && /^(?:#[a-z][\w/-]*|(?:\.\/)?(?:data|assets)\/[\w./-]+)$/.test(url) &&
      !url.split("/").includes("..");
    if (local) return '<a href="'+escapeCatalog(url)+'">'+escapeCatalog(label)+'</a>';
    try {
      const address = new URL(url);
      if (!["https:", "http:"].includes(address.protocol)) return "";
      return '<a href="'+escapeCatalog(address.href)+'" target="_blank" rel="noopener noreferrer">'+escapeCatalog(label)+' ↗</a>';
    } catch { return ""; }
  }

  function observationCatalog() {
    const data = window.LabIntelData || {};
    const series = [...(data.energy?.series || []), ...(data.provinces?.series || [])];
    const groups = new Map(observationThemes.map(([key]) => [key, []]));
    for (const s of series) {
      if (!s.id || !s.name || !Array.isArray(s.points) || !s.points.length) continue;
      let group = "supply";
      if (s.kind === "price") group = "price";
      else if (s.commodity === "水能" || /发电量|电力供需|负荷/.test(s.name)) group = "balance";
      groups.get(group).push(s);
    }
    return groups;
  }

  function libraries() {
    const catalog = window.LabDatasetCatalog || window.LabIntelData?.datasets;
    const entries = Array.isArray(catalog) ? catalog : catalog?.datasets || [];
    const national = {
      id:"energy-statistics", title:"能源生产与电力供应", theme:"能源供给",
      description:"国家统计局公布的原煤、原油、天然气产量和发电量月度数据，含同比增速和每期原表链接。",
      coverage:"全国", frequency:"月度", sourceName:"国家统计局", sourceUrl:"https://www.stats.gov.cn/sj/zxfb/",
      precision:"原煤、原油、天然气产量及发电量（总量、分电源）采用国家统计局月度序列，保留一位小数。同比增速和原油加工量取自当月发布表。对照“公报列示当月值”可查看月报公布的产量，通常为整数。",
      queryUrl:"https://data.stats.gov.cn/dg/website/page.html", queryLabel:"国家数据·月度查询", rowSourceLabel:"当月发布表",
      csv:"data/energy-statistics.csv"
    };
    const datasets = new Map([[national.id,national]]);
    for (const entry of entries) {
      if (entry?.id && entry.title && entry.csv) datasets.set(entry.id,entry);
    }
    return [...datasets.values()];
  }

  function csvPath(entry) {
    return /^(?:\.\/)?data\/[a-z0-9][\w./-]*\.csv$/i.test(entry.csv) && !entry.csv.split("/").includes("..") ? entry.csv : "";
  }

  function csvDownload(entry) {
    const path=csvPath(entry);
    return path?'<a download href="'+escapeCatalog(path)+'">下载 CSV ↓</a>':'';
  }

  function projectCatalog() {
    const entries = libraries().filter(csvPath);
    const demandCard = '<article class="lr-card"><div class="lr-kicker">Ember · 国家能源局 · 中电联 · Power-Lab · 2000—2026</div><h3>全球 35 国与国内 31 省区用电需求及发用平衡库</h3><p class="lr-intro">涵盖全球 35 个主要经济体 2000—2026-11 用电总需求、人均用电与中美欧分部门结构，以及中国全国（2025 首破 10 万亿千瓦时、2026 年 1—10 月四部门明细）与 31 省区 2006—2026 全社会用电量及“西电东送”净受入/净外送对账。</p><div class="lr-dataset-refs"><a href="#demand">全球各国用电 →</a><a href="#demand/cn">国内 31 省用电 →</a><a download href="./assets/public-data/world-electricity-demand.csv">全球 CSV ↓</a><a download href="./assets/public-data/china-provincial-demand.csv">31 省 CSV ↓</a></div></article>';
    const worldCard = '<article class="lr-card"><div class="lr-kicker">Energy Institute / OWID &amp; Ember · 2010—2026</div><h3>全球 31 个主要国家与 4 大区域能源电力全景库</h3><p class="lr-intro">覆盖亚太、东南亚、北美、欧洲、中东欧亚等主要国家一次能源消费结构、煤油气自给率、分电源装机容量（GW）与发电量（TWh）及 2026 年最新月度电力序列。</p><div class="lr-dataset-refs"><a href="#world">浏览各国能源全景 →</a><a download href="./assets/public-data/world-energy-summary.csv">下载 35 国总表 CSV ↓</a></div></article>';
    const elecRateCard = '<article class="lr-card"><div class="lr-kicker">IEA/Enerdata · 中电联 2026 · Eurostat · 2000—2026</div><h3>全球主要国家电气化率与分部门演进数据库</h3><p class="lr-intro">收录 35 个主要经济体 2000—2025 年终端能源消费电气化率、中电联与欧盟多口径对照、工业/建筑/交通分部门电气化率及 2015—2026 新车电动化渗透率。</p><div class="lr-dataset-refs"><a href="#world/elec">打开各国电气化率专题 →</a><a download href="./assets/public-data/world-electrification.csv">下载电气化率 CSV ↓</a></div></article>';
    const monitoring = '<article class="lr-card"><div class="lr-kicker">公开发布与获准公开的 Wind 摘取 · 多频率历史序列</div><h3>能源电力与经济监测数据</h3>'+
      '<p class="lr-intro">一次能源供应与价格、电源装机与发电、分行业用电、经济活动和气象，共 11 个主题。</p>'+
      '<div class="lr-dataset-refs"><a href="#series">查询历史数据 →</a></div></article>';
    const geography = '<article class="lr-card"><div class="lr-kicker">全国分省 · 月度与年度</div><h3>分省发电量与电源结构</h3><p class="lr-intro">比较内地 31 个省级地区的总发电量、水电、煤电、核电、风电和太阳能发电量。可另选南方五省区专题。</p><div class="lr-dataset-refs"><a href="#atlas">打开分省地图 →</a><a href="#atlas/south">南方五省区 →</a></div></article>';
    const curves = '<article class="lr-card"><div class="lr-kicker">国际运营商 · 2025—2026 · 5 至 60 分钟</div><h3>18 个国际电力系统与算力走廊实测负荷</h3><p class="lr-intro">涵盖北美（含北弗吉尼亚算力走廊 PJM-DOM、CAISO、PJM、ERCOT 等 8 系统）、欧洲（7 系统）与亚太（3 系统）2025 至 2026 年最新实测时序，支持跨年同日同比。</p><div class="lr-dataset-refs"><a href="#load">打开电网负荷 →</a><a href="#load/pjm_dom">北弗吉尼亚算力走廊 →</a></div></article>';
    const dcCard = '<article class="lr-card"><div class="lr-kicker">全球算力 · 国内 · 东南亚 · 欧美</div><h3>全球数据中心与智算集群负荷曲线库</h3><p class="lr-intro">整合阿里云 GenAI/DLRM、商汤 Helios、Google Borg、新加坡与柔佛热带园区、LBNL 标定模型、丹麦机房电表及爱尔兰全国独立抄表序列，拆解 IT 与制冷 PUE。</p><div class="lr-dataset-refs"><a href="#load/dc">浏览算力负荷曲线 →</a><a download href="./assets/public-data/datacenter-profiles.csv">下载合集 CSV ↓</a></div></article>';
    const hvacCard = '<article class="lr-card"><div class="lr-kicker">全球冷热 · 国内 · 东南亚 · 欧美</div><h3>全球空调降温与电采暖负荷曲线库</h3><p class="lr-intro">整合国内办公实测与广东/京津冀区域冷热负荷、泰国曼谷 CU-BEMS 31 台独立空调分项电表、新加坡热带校舍公寓、美国 NREL/ResStock 与得州 ERCOT、德国 When2Heat 热泵及法国 RTE 电采暖剥离曲线。</p><div class="lr-dataset-refs"><a href="#load/hvac">浏览降温采暖曲线 →</a><a download href="./assets/public-data/hvac-profiles.csv">下载合集 CSV ↓</a></div></article>';
    const cards = entries.map(entry => {
      const source = catalogLink(entry.sourceUrl,entry.sourceName || "原始来源") || escapeCatalog(entry.sourceName);
      const view = catalogLink("#data/"+encodeURIComponent(entry.id),"查看数据表 →",true);
      const terms = [entry.theme,entry.coverage,entry.frequency].filter(Boolean).map(escapeCatalog).join(" · ");
      return '<article class="lr-card"><div class="lr-kicker">'+terms+'</div><h3>'+escapeCatalog(entry.title)+'</h3>'+
        (entry.description?'<p class="lr-intro">'+escapeCatalog(entry.description)+'</p>':'')+
        '<div class="lr-dataset-refs">'+(source?'<span>出处　'+source+'</span>':'')+view+csvDownload(entry)+'</div></article>';
    }).join("");
    return '<section class="lr-datasets"><h2>研究数据集</h2><div class="lr-catalog">'+demandCard+worldCard+elecRateCard+geography+curves+dcCard+hvacCard+monitoring+cards+'</div></section>';
  }

  function observationsTable(rows) {
    if (!rows.length) return '<p class="lr-note">该主题暂无可浏览的观测序列。</p>';
    return '<div class="lr-index-scroll" role="region" aria-label="观测指标与出处" tabindex="0"><table class="lr-index-table"><thead><tr>'+
      ["指标","范围与频率","观测期间","原始出处"].map(t=>'<th scope="col">'+t+'</th>').join("")+
      '</tr></thead><tbody>'+rows.map(s=>{
        const first=s.points[0], last=s.points.at(-1);
        const period=first.period===last.period?first.period:first.period+" 至 "+last.period;
        const source=catalogLink(s.sourceUrl,s.sourceName || "原始来源") || escapeCatalog(s.sourceName);
        return '<tr><th scope="row">'+catalogLink("#energy/"+encodeURIComponent(s.id),s.name,true)+'</th>'+
          '<td>'+[s.region,s.frequency].filter(Boolean).map(escapeCatalog).join(" · ")+'</td>'+
          '<td>'+escapeCatalog(period)+'</td><td>'+source+'</td></tr>';
      }).join("")+'</tbody></table></div>';
  }

  function catalogView(topic, groups) {
    const selected=observationThemes.find(([id])=>id===topic) || observationThemes[0];
    const choose=observationThemes.map(([id,title])=>'<button type="button" data-topic="'+id+'" aria-pressed="'+(id===selected[0])+'">'+title+'</button>').join("");
    return projectCatalog()+'<section class="lr-observations"><h2>按研究用途查找观测指标</h2>'+
      '<div class="lr-topics" role="group" aria-label="选择研究用途">'+choose+'</div>'+
      '<p class="lr-intro">'+selected[2]+'</p>'+observationsTable(groups.get(selected[0]))+'</section>';
  }

  function parseCSV(input) {
    const text = input.replace(/^\uFEFF/, "");
    const records = [];
    let record = [], field = "", quoted = false;
    for (let i = 0; i < text.length; i++) {
      const char = text[i];
      if (char === '"') {
        if (quoted && text[i+1] === '"') { field += '"'; i++; }
        else quoted = !quoted;
      } else if (!quoted && char === ",") { record.push(field); field = ""; }
      else if (!quoted && (char === "\n" || char === "\r")) {
        if (char === "\r" && text[i+1] === "\n") i++;
        record.push(field);
        if (record.some(cell=>cell.trim())) records.push(record);
        record=[]; field="";
      } else field += char;
    }
    if (quoted) throw new Error("Unclosed CSV field");
    record.push(field);
    if (record.some(cell=>cell.trim())) records.push(record);
    if (records.length<2 || records.some(row=>row.length!==records[0].length)) throw new Error("Invalid CSV table");
    return records;
  }

  function monthlyTrend(host, header, rows) {
    const fields=["统计期","地区","指标","单位","当月值"].map(name=>header.indexOf(name));
    if (fields.includes(-1)) return;
    const groups=new Map();
    for (const row of rows) {
      const [period,region,name,unit,raw]=fields.map(i=>row[i].trim());
      if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(period) || !/^-?\d+(?:\.\d+)?$/.test(raw)) continue;
      const key=JSON.stringify([region,name,unit]);
      if (!groups.has(key)) groups.set(key,{region,name,unit,points:[]});
      groups.get(key).points.push({period,raw,value:Number(raw)});
    }
    const rank=name=>/^(?:(?:规模以上|规上)工业)?发电量$/.test(name)?0:name==="原煤"?1:2;
    const series=[...groups.values()].sort((a,b)=>rank(a.name)-rank(b.name));
    if (!series.length) return;
    host.innerHTML='<section class="lr-trend-card"><div class="lr-trend-head"><h3>指标月度趋势</h3>'+
      '<label>指标 <select aria-label="选择月度趋势指标">'+series.map((s,i)=>'<option value="'+i+'">'+escapeCatalog(s.name)+'</option>').join("")+'</select></label></div>'+
      '<div class="lr-trend-body" aria-live="polite"></div></section>';
    const selector=host.querySelector("select"), panel=host.querySelector(".lr-trend-body");
    const ordinal=period=>Number(period.slice(0,4))*12+Number(period.slice(5,7));
    function draw() {
      const s=series[Number(selector.value)];
      const points=[...s.points].sort((a,b)=>a.period.localeCompare(b.period));
      const first=points[0], last=points.at(-1);
      const left=63,right=598,top=18,bottom=122;
      const values=points.map(p=>p.value), low=Math.min(...values), high=Math.max(...values);
      const padding=(high-low || Math.abs(high)*0.12 || 1)*0.15;
      const min=low>=0?Math.max(0,low-padding):low-padding, max=high+padding;
      const duration=ordinal(last.period)-ordinal(first.period);
      const x=p=>duration?left+(right-left)*(ordinal(p.period)-ordinal(first.period))/duration:(left+right)/2;
      const y=p=>bottom-(p.value-min)/(max-min)*(bottom-top);
      const digits=new Intl.NumberFormat("zh-CN",{maximumFractionDigits:1});
      const ticks=[0,.5,1].map(t=>{const yy=bottom-t*(bottom-top);return '<path d="M'+left+' '+yy+'H'+right+'" stroke="#c4d7cb" stroke-dasharray="3 4"/><text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end">'+digits.format(min+t*(max-min))+'</text>';}).join("");
      const line=points.map((p,i)=>(i && ordinal(p.period)-ordinal(points[i-1].period)===1?"L":"M")+x(p).toFixed(2)+" "+y(p).toFixed(2)).join(" ");
      const markers=points.map(p=>'<circle cx="'+x(p).toFixed(2)+'" cy="'+y(p).toFixed(2)+'" r="3.7" fill="#137965"><title>'+escapeCatalog(p.period+"　"+p.raw+" "+s.unit)+'</title></circle>').join("");
      const labelCount=Math.min(points.length,5);
      const labels=Array.from({length:labelCount},(_,i)=>{
        const p=points[Math.round(i*(points.length-1)/Math.max(1,labelCount-1))];
        return '<text x="'+x(p)+'" y="145" text-anchor="'+(labelCount===1?"middle":i===0?"start":i===labelCount-1?"end":"middle")+'">'+p.period+'</text>';
      }).join("");
      const valuesTable=points.map(p=>'<div><dt>'+p.period+'</dt><dd>'+escapeCatalog(p.raw)+'</dd></div>').join("");
      panel.innerHTML='<p class="lr-trend-meta">'+escapeCatalog(s.region)+' · 单位：'+escapeCatalog(s.unit)+'</p>'+
        '<svg class="lr-trend-plot" role="img" aria-label="'+escapeCatalog(s.name+'月度趋势，单位'+s.unit)+'" viewBox="0 0 616 156">'+ticks+'<path d="'+line+'" fill="none" stroke="#147660" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'+markers+labels+'</svg>'+
        '<dl aria-label="该指标逐月数值" class="lr-trend-values">'+valuesTable+'</dl>';
    }
    selector.addEventListener("change",draw);
    draw();
  }

  async function previewCSV(host, entry) {
    const path = csvPath(entry);
    if (!path) return;
    if (location.protocol==="file:") {
      host.textContent="离线浏览时可下载 CSV，查看全部记录与逐行来源。";
      return;
    }
    try {
      const response = await fetch(path,{cache:"no-cache"});
      if (!response.ok) throw new Error("CSV unavailable");
      const [header,...rows] = parseCSV(await response.text());
      if (!host.isConnected) return;
      const sourceIndex=header.indexOf("原始发布网址");
      const headings=header.map(t=>'<th scope="col">'+escapeCatalog(t)+'</th>').join("");
      const body=rows.map(row=>'<tr>'+row.map((v,i)=>{
        const cell=i===sourceIndex?(catalogLink(v,entry.rowSourceLabel || "原表") || escapeCatalog(v)):escapeCatalog(v);
        return i===0?'<th scope="row">'+cell+'</th>':'<td>'+cell+'</td>';
      }).join("")+'</tr>').join("");
      host.innerHTML='<div data-monthly-trend></div><p class="lr-note" role="status">共 '+rows.length+' 条观测</p><div class="lr-index-scroll lr-csv-scroll" role="region" aria-label="数据集全部观测" tabindex="0">'+
        '<table class="lr-index-table"><thead><tr>'+headings+'</tr></thead><tbody>'+body+'</tbody></table></div>';
      if (entry.id==="energy-statistics") monthlyTrend(host.querySelector("[data-monthly-trend]"),header,rows);
    } catch {
      if (host.isConnected) host.textContent="数据表暂未加载，可下载 CSV 或查阅原始发布页。";
    }
  }

  function datasetView(entry) {
    const source=catalogLink(entry.sourceUrl,entry.sourceName || "原始发布页") || escapeCatalog(entry.sourceName);
    const precision=entry.precision?'<p class="lr-precision"><strong>数据口径与精度</strong>　'+escapeCatalog(entry.precision)+' '+catalogLink(entry.queryUrl,entry.queryLabel || "数据查询")+'</p>':'';
    return '<section class="lr-dataset"><a class="lr-back" href="#data">← 数据目录</a><h2>'+escapeCatalog(entry.title)+'</h2>'+
      '<p class="lr-intro">'+escapeCatalog(entry.description)+'</p><div class="lr-dataset-refs"><span>原始发布机构　'+source+'</span>'+csvDownload(entry)+'</div>'+precision+
      '<div class="lr-dataset-host" data-csv-host><p role="status">正在读取数据表…</p></div></section>';
  }

  function reportView(index) {
    const r = reports[index];
    return `<div class="lr-reports"><div class="lr-choices" role="group" aria-label="选择成果样例">${reports.map((it, i) => `<button type="button" class="lr-choice" data-sample="${i}" aria-pressed="${i === index}">${it.name}</button>`).join("")}</div><article class="lr-report"><div class="lr-kicker">${r.name} · 合成算例</div><h2>${r.headline}</h2><div class="lr-result"><strong>${r.metric}</strong><span>${r.unit}</span><small>${r.metricLabel}</small></div><p>${r.lead}</p><h3>计算依据</h3><p>${r.calculation}</p><h3>研判边界</h3><p>${r.use}</p><button type="button" class="lr-download" data-download>下载样例（Markdown） ↓</button></article></div>`;
  }

  function download(index) {
    const r = reports[index];
    const body = [`# ${r.name}`, "合成算例 · 全部输入由示例设定", `## ${r.headline}`, r.lead, "## 计算依据", r.calculation, "## 研判边界", r.use].join("\n\n") + "\n";
    const url = URL.createObjectURL(new Blob(["\uFEFF", body], {type: "text/markdown;charset=utf-8"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${r.name}_合成算例.md`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
  }

  function shell(container, inner) {
    container.innerHTML = `<style>${css}</style><section class="labres">${inner}</section>`;
    return container.querySelector(".labres");
  }

  function catalog(container) {
    let topic = observationThemes[0][0];
    const groups = observationCatalog();
    const root = shell(container, `<div class="lr-content"></div>`);
    const content = root.querySelector(".lr-content");
    const draw = () => { content.innerHTML = catalogView(topic, groups); };
    root.addEventListener("click", event => {
      const button = event.target.closest("button[data-topic]");
      if (!button) return;
      topic = button.dataset.topic; draw();
      content.querySelector('[data-topic="'+topic+'"]')?.focus({preventScroll:true});
    });
    draw();
  }

  function dataset(container, id) {
    const entry = libraries().find(item => item.id === id && csvPath(item));
    if (!entry) return catalog(container);
    const root = shell(container, datasetView(entry));
    previewCSV(root.querySelector("[data-csv-host]"), entry);
  }

  function series(container, code) {
    const root = shell(container, `<div class="lr-content"></div>`);
    window.LabSeriesBrowser.render(root.querySelector(".lr-content"), parseCSV, code);
  }

  function products(container) {
    let sample = 0;
    const root = shell(container, `<div class="lr-content"></div><aside class="lr-policies"><h2>样例引用的政策原文</h2><ul>${policies.map(([name, doc, url]) => `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${name} ↗</a><small>${doc}</small></li>`).join("")}</ul></aside>`);
    const content = root.querySelector(".lr-content");
    const draw = () => { content.innerHTML = reportView(sample); };
    root.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-download")) { download(sample); return; }
      if (!button.hasAttribute("data-sample")) return;
      sample = Number(button.dataset.sample); draw();
      content.querySelector(`[data-sample="${sample}"]`).focus({preventScroll:true});
    });
    draw();
  }

  function datasetInfo(id) {
    return libraries().find(item => item.id === id && csvPath(item));
  }

  window.LabResources = {catalog, dataset, datasetInfo, series, products, parseCSV, catalogHTML: projectCatalog, models: assets};
})();
