(() => {
  "use strict";

  const catalog = [
    {
      title: "能源经济数据", status: "外部数据目录", intro: "用于识别用电变化背后的生产、气温与市场因素。",
      fields: [
        ["经济与产业", "地区、月份、行业、工业增加值增速、主要产品产量", "区分可比价增速与实物量，记录首次发布日和修订批次。"],
        ["气象与日历", "地区、日期、平均气温、最高气温、节假日", "日度气温聚合到月，春节按实际假期及节前节后工作日标记。"],
        ["能源与市场", "品种、市场、日期、价格、计价单位", "区分现货与长协、到厂与离岸价格，统一币种和热值口径。"]
      ]
    },
    {
      title: "电力供需数据", status: "内部数据目录", intro: "用于把用电预测和供应能力放在同一地区、时点与计量边界下比较。",
      fields: [
        ["用电与负荷", "地区、统计期、产业、全社会用电量、小时负荷", "电量用亿千瓦时，负荷用万千瓦。标注全社会或调度统计范围。"],
        ["发电与交换", "电源类型、时段、可用出力、发电量、省间交换", "电力与电量分别汇总，受入为正，送出为负，记录线损处理方式。"],
        ["项目与调节资源", "资源类型、预计投产期、能力、持续时长、可用时段", "计划投产须经情景折算后方可计入，已纳入负荷曲线的响应量单独标记。"]
      ]
    }
  ];

  const assets = [
    ["模型", "行业用电增量分解", "按上年同期行业用电权重计算增长贡献，解释总量变化由哪些行业拉动。", "可复核算例", 0],
    ["模型", "分产业需求预测与平衡", "分别测算一、二、三产业和居民用电量，汇总后与同口径可供电量比较。", "可复核算例", 1],
    ["模型", "典型时段供需校核", "比较峰段负荷与可用供应，计及已落实的需求响应后复算缺口。", "可复核算例", 2],
    ["智能体", "供需研判研究助手", "拟按研究问题检索指标、调用模型并起草研判意见，保留每一步的输入与引用，由研究人员复核。", "建议建设"],
    ["技能", "统计口径核对", "拟复用地区映射、单位换算、时间对齐和边界核验规则，输出差异清单。", "建议建设"],
    ["工具", "滚动回测与版本比较", "拟按当时可得信息逐月回测，比较预测误差、偏差方向与数据修订影响。", "建议建设"]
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
    .labres .lr-result strong{font-family:ui-monospace,monospace;font-size:32px;line-height:1.2;letter-spacing:-.04em;color:#075e56}
    .labres .lr-result span{font-size:13px;margin-left:5px}.labres .lr-result small{display:block;color:#496c61}
    .labres .lr-report h3{margin-top:15px;font-size:15px}.labres .lr-report p{font-size:15px;line-height:1.85}
    .labres .lr-download{margin-top:18px;border:1px solid #0c6a60;background:#08695f;color:white;border-radius:7px;padding:7px 15px;font-weight:650;font-size:14px}
    .labres .lr-policies{margin-top:25px}.labres .lr-policies h2{font-size:16px}.labres .lr-policies ul{list-style:none;margin:6px 0 0;padding:0}
    .labres .lr-policies li{padding:6px 0}.labres .lr-policies a{color:#076a61;text-decoration:underline;text-underline-offset:3px;font-size:14px}
    .labres .lr-policies small{margin-left:8px;color:var(--muted,#536d67);font-size:12px}
    .labres :focus-visible{outline:3px solid #b36a0f;outline-offset:3px}
    @media(max-width:790px){.labres .lr-assets{grid-template-columns:repeat(2,minmax(0,1fr))}.labres .lr-reports{grid-template-columns:1fr}.labres .lr-choices{grid-template-columns:repeat(3,minmax(0,1fr))}.labres .lr-choice{padding:9px;font-size:14px}}
    @media(max-width:615px){.labres .lr-catalog,.labres .lr-assets{grid-template-columns:1fr}.labres .lr-nav{gap:0}.labres .lr-nav button{font-size:14px;padding:8px}.labres .lr-policies small{display:block;margin-left:0}}
  `;

  function catalogView() {
    const cards = catalog.map(item => `<article class="lr-card"><div class="lr-kicker">${item.status}</div><h2>${item.title}</h2><p class="lr-intro">${item.intro}</p><dl class="lr-fields">${item.fields.map(([group, fields, note]) => `<div class="lr-row"><dt>${group}</dt><dd>${fields}</dd><dd class="lr-subtle">${note}</dd></div>`).join("")}</dl></article>`).join("");
    return `<div class="lr-catalog">${cards}</div><p class="lr-note">本页展示建议字段和统计口径，未连接业务数据库。</p>`;
  }

  function assetsView() {
    return `<div class="lr-assets">${assets.map(([kind, name, detail, status, report]) => `<article class="lr-asset"><div class="lr-kicker">${kind}</div><h2>${name}</h2><p>${detail}</p><footer><span>${status}</span>${report === undefined ? "" : `<button type="button" class="lr-textbtn" data-sample="${report}">查看算例 ↗</button>`}</footer></article>`).join("")}</div>`;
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

  function render(container, focus) {
    const tabs = [["data", "数据目录"], ["models", "模型与工具"], ["products", "成果样例"]];
    let tab = tabs.some(([key]) => key === focus) ? focus : "data";
    let sample = 0;
    container.innerHTML = `<style>${css}</style><section class="labres" aria-label="研究资源与成果"><header class="lr-head"><h1>研究资源与成果</h1><p>查阅供需研究的数据口径、分析方法和可复核的成果样例。</p></header><div class="lr-nav" role="group" aria-label="资源分类"></div><div class="lr-content"></div><aside class="lr-policies"><h2>政策原文</h2><ul>${policies.map(([name, doc, url]) => `<li><a href="${url}" target="_blank" rel="noopener noreferrer">${name} ↗</a><small>${doc}</small></li>`).join("")}</ul></aside></section>`;
    const root = container.querySelector(".labres");
    const nav = root.querySelector(".lr-nav");
    nav.innerHTML = tabs.map(([key, label]) => `<button type="button" data-tab="${key}">${label}</button>`).join("");
    const content = root.querySelector(".lr-content");

    function update() {
      nav.querySelectorAll("button").forEach(button => button.setAttribute("aria-pressed", String(button.dataset.tab === tab)));
      if (tab === "products") content.innerHTML = reportView(sample);
      else if (tab === "models") content.innerHTML = assetsView();
      else content.innerHTML = catalogView();
    }

    root.addEventListener("click", event => {
      const button = event.target.closest("button");
      if (!button) return;
      if (button.hasAttribute("data-download")) {
        download(sample);
        return;
      }
      if (button.dataset.tab) tab = button.dataset.tab;
      else if (button.hasAttribute("data-sample")) {
        tab = "products";
        sample = Number(button.dataset.sample);
      } else return;
      update();
      if (button.hasAttribute("data-sample")) content.querySelector(`[data-sample="${sample}"]`).focus({preventScroll:true});
    });
    update();
  }

  window.LabResources = {render};
})();
