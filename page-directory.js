// 功能与页面索引。链接沿用首页和各业务栏目的地址，说明文字按需加载。
(() => {
  "use strict";
  const details = {
    "hotspot":"对比上次起报后新披露的进度，查看五省区重大项目待核事项。",
    "hotspot/planning":"选择产业布局、需求合理性、算电协同和电力看经济研究任务，核对依据并试算。",
    "hotspot/assessment":"比较项目分月用电与原预测已含量，核对2030年和2035年规划情景。",
    "hotspot/projects":"分省区、行业和项目跟踪投产、爬坡、停运、复产、检修、退役和置换。",
    "hotspot/review":"逐条核实自动识别的项目变化和原文来源，导出核查意见。",
    "hotspot/supply":"按建设阶段筛选电源、电网和储能工程，核查供电条件。",
    "hotspot/market":"检索供需政策、市场交易和价格机制变化。",
    "hotspot/topics":"查看算力用电、保供与能源市场专题，进入情景试算。",
    "hotspot/calendar":"查看项目复核安排与统计数据发布窗口。",
    "hotspot/daily":"按年度、月份、主题和工程进度检索历史动态。",
    "data/updates":"检查八类指标的统计期、资料日期、来源与缺项，分批补录，比较修订前后的预测。",
    "load/scenarios":"对比用电、气温、项目、迎峰及中长期方案，保存或恢复研究包，自动核对资料、参数和计算结果。",
    "load/updates":"核对全国及五省区月表、分项与冷暖度日，导入 CSV，回看各版本并查看缺项。",
    "econ/south":"并列五省区当月、累计用电与全国增速，查看各省贡献、统计范围和原始依据。",
    "hotspot/aidc-power-2026":"按园区投运进度核算用电量，区分 IT 功率与进线总功率，检查重复计入。",
    "tools/load-balance":"对照负荷尖峰、晚峰和风光同期出力，区分高温、少风与枯水情景。",
    "tools/midlong-forecast/CSG":"对比区域独立测算与五省区加总，分情景核对 2030 年和 2035 年差额。",
    "tools/forecast/gd":"按起报日检验提前 1、3、6、12 个月的预测，区分历史回放、已登记预测和待补实绩。",
    "tools/fuel/peak":"对照晚峰各时段燃气供应、机组出力和外购电约束，核算可兑现的顶峰能力。",
    "tools/flex-demand/compare":"比较典型日不同资源组合，检查回补后净削峰量，按需传至组合预测。",
    "tools/green-power-carbon/compare":"分开电量统计差额与实际外购电量，对照年度采购成本及排放情景。",
    "tools/pe-prosperity/compare":"检查近期共同月份、样本长度和方差能否支撑景气比较。",
    "tools/pe-did/compare":"分别导出原始数据、假设冲击和调整值，核查样本可比性。",
    "tools/pe-midas-reconcile/compare":"用当季不同月份的信息比较季度经济估计，区分样本内拟合与事前预测。",
    "briefs":"核对月报数据来源、周报截止日及补充校读说明，切换汇报视图并打印摘要。",
    "short-term":"查看供需判断、依据和适用范围，区分资料期与编写日期。",
    "trends/CHN-planning":"阅读规划与趋势专论，对照指标出处和数字口径。",
    "load/tracking":"在“供需实绩回测”核对五省区用电、最高负荷、水电、投产和送受电偏差，分开查看历史回放与留档评价。",
    "load/monthly": "比较分省滚动组合与原方法，核对逐月预测、年度增量及含线损区域电量。",
    "load/national": "查看全国分月预测、误差区间和行业贡献，比较上期预测及不同气象假设。",
    "load/sector": "按行业分解预测偏差，试算分项电量变化对总量的影响。",
    "tools/forecast": "调整用电增速和气温假设，回放历月预测，核对各方法的误差。",
    "tools/model-ensemble": "对照同地区、同年度的三种预测结果，按权重计算组合电量和极差率。",
    "load/industry": "用工业增加值和重点产品产量检验经济指标能否降低用电预测误差。",
    "load/projects": "按投产进度估算用电增量，扣除基期和近期趋势中已包含的项目电量。",
    "load/climate": "分解制冷、采暖、春节错期和工业增长对用电增量的影响，比较气温情景。",
    "load/cities": "比较省会单点、多城等权和加权气温，逐月择优并检验跨年预测效果。",
    "tools/weather-norm": "按度日数和春节日历调整用电量，比较调整前后的增速。",
    "load/tracking/execution":"按月对比留档、协议和实绩，核对来水、通道受限、临时互济和线损变化对各省净受入的影响。",
    "load/risk/repair":"定位各省区缺口增加的样本时段，核对煤气消耗和送受电变化，比较补强资源、费用与剩余缺口。",
    "load/risk/robust":"改变煤价、气价、购电价格、来水和送电能力，比较各方案的达标情况、最大增量成本及临界价格。",
    "load/risk/cost":"在相同时段和供煤供气条件下，按缺口电量、峰值、持续能力和预算筛选方案，核对五省区合计成本与广东支出。",
    "load/risk/endurance":"对比常态补给和煤气减供，逐日核对煤炭库存、气量、储能和连续响应，查找首次新增缺口、恢复日及补给需求。",
    "load/risk/relief":"高温、寒潮或来水偏枯时，比较云南减送、贵州增送和广东煤气电、储能、需求响应的效果及剩余不足。",
    "load/risk/exchange":"分解丰枯季计划，核对送受端、线损、区外交换和五省区同一时刻的互济余量。",
    "load/risk/hydro":"比较分月来水与发电假设，检验历史偏差，预览水电变化对供需平衡的影响。",
    "load/risk/calibration":"分省核对统调峰值、可用出力、机组投产和水情，按资料日期保存依据。",
    "load/risk":"用“跨省送受电”核对丰枯季、线损和互济，在“水电预测”回测，在“数据校准”核对峰值与出力。",
    "load/compare": "对照典型日午间低谷和晚峰，开展逐时回测及电动汽车充电移峰测算。",
    "load/match": "逐时对比风光直供、储能充放电、两地互济和连续晚峰支撑能力。",
    "tools/flex-demand": "核对移出与回补电量，比较全天净峰变化及需求响应对风光消纳的影响。",
    "tools/fuel": "调整气价、采购比例和供气量，测算广东气电燃料成本、少发电量与替代需求。",
    "tools/security": "分别核算月度电量和晚峰电力平衡，检查燃料约束和所需备用。",
    "econ": "对照分行业用电、工业品产量和新动能指标的月度变化。",
    "tools/pe-gap-elasticity": "核对年度用电和实际 GDP 增速，分解产业权重与行业增速差异。",
    "tools/econ": "计算各行业对全社会用电增速的拉动，识别主要增长来源。",
    "tools/pe-prosperity": "从用电增速和增长覆盖面判断景气变化，核对不同地区的共同月份。",
    "tools/pe-did": "在有共同样本的地区间比较事件前后变化，检查对照组的适用性。",
    "overview": "查看当月用电量和累计同比增速。点击“打印简报”可查看分项拉动图或另存为 PDF。",
    "hotspot/hormuz-2026": "跟踪霍尔木兹海峡通行及燃料市场变化，联动测算广东限气和增购成本。"
  };
  const tracking = {name:"动态跟踪",links:[["hotspot","本期变化"],["hotspot/planning","AI＋规划工作台"],["hotspot/assessment","项目复核与采纳"],["hotspot/projects","重大用电项目"],["hotspot/review","待核线索"],["hotspot/supply","电源与电网"],["hotspot/market","政策与市场"],["hotspot/topics","热点专题"],["hotspot/calendar","数据日历"],["hotspot/daily","精选动态归档"]]};
  const other = {name:"总览与专题", links:[
    ["overview","全国用电简报与分项拉动"],
    ["hotspot/hormuz-2026","霍尔木兹海峡与广东气电"]
  ]};
  const esc = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const comparisons={name:"核对与试算",links:[
    ["data/updates","统一数据更新中心"],["load/updates","月度资料更新与核对"],["load/scenarios","研究情景管理与对比"],
    ["load/tracking/execution","跨省送受电协议执行与实绩偏差复盘"],
    ["load/risk/repair","分省保供缺口归因与措施补强"],
    ["load/risk/robust","保供方案稳健性与敏感性分析"],
    ["load/risk/cost","保供措施成本效益与组合优选"],
    ["load/risk/endurance","连续多日保供能力评估"],
    ["load/risk/relief","跨省保供方案比较"],
    ["load/risk/exchange","跨省送受电与互济"],["load/risk/hydro","水电量预测与丰枯情景"],["load/risk/calibration","迎峰数据校准"],
    ["tools/forecast/gd","固定起报与分提前期检验"],["tools/fuel/peak","广东晚峰逐时供气核对"],
    ["tools/flex-demand/compare","典型日资源组合"],["tools/green-power-carbon/compare","分省购电与排放情景"],
    ["tools/pe-prosperity/compare","近期共同月份检验"],["tools/pe-did/compare","可比性与模拟冲击"],
    ["tools/pe-midas-reconcile/compare","混频数据估算与条件试算"]
  ]};
  const reports={name:"研究与汇报",links:[
    ["briefs","月报、周报和专项研究"],["short-term","短期供需研究"],["trends/CHN-planning","规划依据与趋势研究"]
  ]};
  function rows(sections, getTitle) {
    return [...sections,other,comparisons,reports].flatMap(section => section.links.map(([key,label]) => {
      const path=key.split("/").slice(0,2).join("/");
      const primary=window.LabTopics.byRoute.get(key) || window.LabTopics.byRoute.get(path);
      const top = key==="data/updates"?"数据":(key==="hotspot"||key.startsWith("hotspot/")) ? "动态跟踪" : section===reports ? "研究" :
        key==="overview" ? "总览" : primary?.group==="forecast" ? "用电预测" : primary?.name || "工具";
      return {key, label, top, group:section.name, title:getTitle(key), note:details[key]};
    }));
  }
  function download(list) {
    const values = [["顶部栏目","功能分组","功能","对应页面","页内地址","用途"],
      ...list.map(r => [r.top,r.group,r.label,r.title,"#"+r.key,r.note])];
    const csv = values.map(row => row.map(v => '"' + v.replaceAll('"','""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF",csv], {type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = "能源电力供需研究平台_功能与页面索引.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function render(mount, sections, getTitle) {
    const extra=(window.LabRoundRecords?.rounds||[]).map(x=>({key:'load/lab/'+x.round,label:x.title,top:'研究',group:'专题 · '+x.group,title:x.title,note:x.description,round:x.round}));
    // 独立列出跟踪资料入口，保留原有业务研究目录和验收编号。
    const channels=tracking.links.map(([key,label])=>({key,label,group:tracking.name,top:tracking.name,title:label,note:details[key]}));
    const list = [...rows(sections, getTitle),...extra,...channels], groups = [...new Set(list.map(r => r.group))];
    const attr = v=>esc(v).replaceAll('"','&quot;');
    mount.innerHTML = `<section class="page-list" aria-label="按功能查找研究页面">
      <div class="page-filters">
        <label>查找功能<input type="search" maxlength="100" placeholder="输入名称、用途、轮次或地址" autocomplete="off"></label>
        <button type="button" data-clear>重置</button>
        <button type="button" data-export>导出清单 ↓</button>
        <a href="#load/lab/48" data-business>按业务栏目查看</a>
        <details><summary>按功能分组筛选</summary>
          <div role="group" aria-label="按功能分组筛选">${["全部",...groups].map((g,i)=>
            `<button type="button" data-filter="${attr(g)}" aria-pressed="${i===0}">${esc(g)} <span></span></button>`).join("")}</div>
        </details>
      </div>
      <p role="status"></p><div id="page-results"></div><nav id="page-tracking" class="dt-index" aria-label="动态跟踪入口"></nav>
    </section>`;
    const search = mount.querySelector('input[type="search"]');
    const controls = mount.querySelectorAll("[data-filter]");
    const save = mount.querySelector("[data-export]");
    const results = mount.querySelector("#page-results");
    const channelsHost = mount.querySelector("#page-tracking");
    const status = mount.querySelector('[role="status"]');
    const business = mount.querySelector('[data-business]');
    let active = "全部", matches = list;
    function paint() {
      const text=String(search.value||'').trim().slice(0,100).replace(/[\ud800-\udfff]/gu,"");
      const words=text.normalize('NFKC').toLowerCase().replace(/第\s*(\d+)\s*轮/g,'第$1轮').split(/[\s，、,]+/).filter(Boolean);
      const found=list.filter(r=>{
        const fields=[r.group,r.top,r.label,r.note,r.title,"#"+r.key,r.round?'第'+r.round+'轮':'',window.LabRoundRecords?.updateTerms?.('#'+r.key)].join(" ").normalize("NFKC").toLowerCase();
        return words.every(word=>fields.includes(word));
      });
      matches=active==="全部"?found:found.filter(r=>r.group===active);
      controls.forEach(b=>{
        b.setAttribute("aria-pressed",String(b.dataset.filter===active));
        const count=b.querySelector("span");
        if(count)count.textContent=b.dataset.filter==="全部"?found.length:found.filter(x=>x.group===b.dataset.filter).length;
      });
      business.setAttribute('href',text?'#load/lab/48/0?q='+encodeURIComponent(text):'#load/lab/48');
      status.textContent = active+'　'+(matches.length ? "共 " + matches.length + " 项功能。多关键词用空格分开，按 Enter 打开首项。":
        found.length?'当前组未命中，其他组有 '+found.length+' 项，请改选“全部”。':'没有匹配的页面，请缩短关键词或重置。');
      save.disabled = !matches.length;
      const matchingChannels=matches.filter(r=>r.group===tracking.name);
      channelsHost.hidden=!matchingChannels.length;
      channelsHost.innerHTML=matchingChannels.length?'<h2>动态跟踪 · '+matchingChannels.length+'</h2><div>'+
        matchingChannels.map(r=>'<a href="#'+attr(r.key)+'"><b>'+esc(r.label)+'</b><small>'+esc(r.note)+'</small></a>').join('')+'</div>':'';
      results.innerHTML = groups.filter(group=>group!==tracking.name).map(group => {
        const items = matches.filter(r => r.group === group);
        if (!items.length) return "";
        const parent = items[0].top;
        const heading = group === parent || group === other.name || group==="产业与气象" || group===comparisons.name ? group : parent+" / "+group;
        return `<section><h2>${esc(heading)} · ${items.length}</h2><table aria-label="${attr(heading)}">
          <thead><tr><th scope="col">功能</th><th scope="col">可查看或测算的内容</th><th scope="col">对应页面与地址</th></tr></thead>
          <tbody>${items.map(r=>`<tr>
            <th scope="row"><a href="#${attr(r.key)}">${esc(r.label)}</a></th>
            <td>${esc(r.note)}</td>
            <td><a href="#${attr(r.key)}"><span>${r.round?'第 '+r.round+' 轮 · '+esc(r.group.slice(5)):esc(r.title)}</span><code>#${esc(r.key)}</code></a></td>
          </tr>`).join("")}</tbody></table></section>`;
      }).join("");
    }
    controls.forEach(button=>button.addEventListener("click",()=>{active=button.dataset.filter;paint()}));
    search.addEventListener("input",paint);
    search.addEventListener("keydown",event=>{
      if(event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if(event.key==="Escape"){event.preventDefault();search.value="";paint()}
      if(event.key==="Enter"&&matches.length){event.preventDefault();(results.querySelector('a')||channelsHost.querySelector('a'))?.click()}
    });
    mount.querySelector('[data-clear]').addEventListener('click',()=>{active='全部';search.value='';paint();search.focus()});
    save.addEventListener("click",()=>{if(matches.length)download(matches)});
    paint();
  }
  function researchEntries() {
    return [['load/risk','迎峰保供风险研判'], ...comparisons.links]
      .filter(([key])=>key.startsWith('load/')||key==='data/updates')
      .map(([key,title])=>({key,title,note:details[key]}));
  }
  window.LabDirectory = {render,researchEntries,base:(sections,getTitle)=>rows(sections,getTitle).map(x=>({group:x.top,section:x.group,title:x.label,page:x.title,href:'#'+x.key,description:x.note}))};
})();
