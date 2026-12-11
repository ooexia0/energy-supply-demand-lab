(() => {
  'use strict';
  const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  const number = v => Number(v).toLocaleString('zh-CN', {maximumFractionDigits: 2});
  const link = (page, id) => '#' + page + '/' + encodeURIComponent(id);
  const validSeries = s => Array.isArray(s.points) && s.points.length && Number.isFinite(s.points.at(-1).value);
  const dayLabel = d => /^\d{4}-\d{2}-\d{2}/.test(d || '') ? Number(d.slice(5, 7)) + '月' + Number(d.slice(8, 10)) + '日' : (d || '');
  const order = ['石油', '天然气', '煤炭'];

  function sparkline(points, color) {
    const values = points.slice(-18).map(p => p.value);
    if (values.length < 2) return '<span class="db-single">仅一期</span>';
    const low = Math.min(...values), high = Math.max(...values);
    const x = i => 3 + 96 * i / (values.length - 1), y = v => 29 - (v - low) / (high - low || 1) * 23;
    const line = values.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
    return '<svg viewBox="0 0 102 34" aria-hidden="true"><path d="' + line + ' L99,33 L3,33Z" fill="' + color + '" opacity=".09"/><path d="' + line + '" fill="none" stroke="' + color + '" stroke-width="1.7" stroke-linejoin="round"/><circle cx="99" cy="' + y(values.at(-1)) + '" r="2.1" fill="' + color + '"/></svg>';
  }

  function priority(s) {
    const title = s.name.toLowerCase();
    if (/布伦特|brent/.test(title)) return 0;
    if (/henry|亨利|ttf/.test(title)) return 1;
    if (/动力煤|普通混煤|液化天然气|原煤|原油|全球石油|全球煤炭/.test(title)) return 2;
    return 3;
  }

  function featured(series) {
    const sorted = [...series].sort((a, b) => priority(a) - priority(b) || String(b.points.at(-1).period).localeCompare(String(a.points.at(-1).period)));
    const chosen = [];
    for (const kind of order) {
      const s = sorted.find(v => v.commodity === kind);
      if (s) chosen.push(s);
    }
    for (const s of sorted) {
      if (chosen.length >= 3) break;
      if (!chosen.includes(s)) chosen.push(s);
    }
    return chosen;
  }

  function signalRow(s, i) {
    const last = s.points.at(-1), previous = s.points.at(-2);
    const delta = previous && previous.value !== 0 ? (last.value / previous.value - 1) * 100 : null;
    const sign = delta === null ? '' : delta > 0 ? '+' : '';
    const colors = ['#69e8d0', '#f2bd78', '#90bcf4'];
    const change = delta === null ? '仅一期' : ('较上期 ' + sign + number(delta) + '%');
    return '<a class="db-signal" href="' + link('energy', s.id) + '"><div class="db-signal-name"><span class="db-resource-dot" style="--c:' + colors[i % 3] + '"></span><strong>' + escape(s.name) + '</strong><span class="db-frequency">' + escape(s.frequency) + '</span></div><div class="db-reading"><div><b>' + number(last.value) + '</b><small>' + escape(s.unit) + '</small></div>' + sparkline(s.points, colors[i % 3]) + '</div><div class="db-meta"><span>' + escape(last.period) + '</span><span>' + escape(change) + '</span></div></a>';
  }

  function market(root, series) {
    let scope = 'global', kind = 'price';
    const draw = () => {
      const relevant = series.filter(s => s.scope === scope && s.kind === kind && validSeries(s));
      root.innerHTML = '<div class="db-cardhead"><div class="db-kicker"><i></i>能源市场</div><h2>供给与价格</h2></div>' +
        '<div class="db-market-filters"><div role="group" aria-label="市场范围">' + [['global', '全球'], ['china', '中国']].map(([key, label]) => '<button data-scope="' + key + '" aria-pressed="' + (key === scope) + '">' + label + '</button>').join('') + '</div><div role="group" aria-label="监测类型">' + [['price', '价格'], ['supply', '供给']].map(([key, label]) => '<button data-kind="' + key + '" aria-pressed="' + (key === kind) + '">' + label + '</button>').join('') + '</div></div>' +
        '<div class="db-signals">' + (relevant.length ? featured(relevant).map(signalRow).join('') : '<p class="db-empty">该范围暂无已核实序列。</p>') + '</div><a href="#energy" class="db-all">查看全部指标与来源 <span>↗</span></a>';
    };
    root.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.scope) scope = b.dataset.scope;
      if (b.dataset.kind) kind = b.dataset.kind;
      const selector = b.dataset.scope ? '[data-scope="' + scope + '"]' : '[data-kind="' + kind + '"]';
      draw();
      root.querySelector(selector)?.focus({preventScroll: true});
    });
    draw();
  }

  function policyHighlights(data) {
    const items = (data.items || []).filter(p => p.reviewStatus === 'reviewed' && p.relevance !== 'low').sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
    const names = Object.fromEntries((data.categories || []).map(c => [c.id, c.label]));
    return items.map(p => '<a class="db-policy" href="' + link('policy', p.id) + '"><div><span>' + escape(names[p.category] || '国家政策') + '</span><time>' + escape(p.date) + '</time></div><h3>' + escape(p.title) + '</h3><p>' + escape(p.analysis?.macro ? p.analysis.macro.split('。')[0] + '。' : p.impact) + '</p><b>五维研判与解读 <i>↗</i></b></a>').join('');
  }

  function buildPulseStrip() {
    return '<div class="obs-pulse-strip" aria-label="全国电力供需核心脉搏指标">' +
      '<a class="obs-pulse-card" href="#demand/cn">' +
        '<div class="obs-pulse-top"><span>2025 全社会用电总量</span><span class="obs-pulse-tag">同比 +5.0%</span></div>' +
        '<div class="obs-pulse-val">10.37<small>万亿千瓦时</small></div>' +
        '<div class="obs-pulse-sub">首破十万亿度 · 高技术及装备制造 +9.0%</div>' +
      '</a>' +
      '<a class="obs-pulse-card" href="#econ">' +
        '<div class="obs-pulse-top"><span>2026年 1—10月累计用电</span><span class="obs-pulse-tag">同比 +3.7%</span></div>' +
        '<div class="obs-pulse-val">8.94<small>万亿千瓦时</small></div>' +
        '<div class="obs-pulse-sub">充换电服务 +55.9% · 数据服务 +40.8%</div>' +
      '</a>' +
      '<a class="obs-pulse-card" href="#atlas">' +
        '<div class="obs-pulse-top"><span>全国跨省跨区输送电量</span><span class="obs-pulse-tag is-warm">占总用电 20.5%</span></div>' +
        '<div class="obs-pulse-val">2.12<small>万亿千瓦时</small></div>' +
        '<div class="obs-pulse-sub">同比 +6.3% · 市场化交易电量占比 64.0%</div>' +
      '</a>' +
      '<a class="obs-pulse-card" href="#world/elec">' +
        '<div class="obs-pulse-top"><span>中国终端用能电气化率</span><span class="obs-pulse-tag">历史性反超欧美</span></div>' +
        '<div class="obs-pulse-val">29.5<small>%</small></div>' +
        '<div class="obs-pulse-sub">大湾区 41.1% · 欧盟 23.6% · 美国 22.1%</div>' +
      '</a>' +
    '</div>';
  }

  function renderFlagshipCards(fb, tab) {
    const specials = fb?.specials?.length ? fb.specials : [
      {id: 'SPECIAL-AIDC-2028-2040', issue: '专项研究第1号', title: '《中、美、日、欧中长期（2028—2040年）算力用电需求预测与国际权威机构对标研究专报》', lead: '统一剥离通信基站与加密货币耗电口径，推演 2028/2030/2035/2040 四个水平年算力电量与峰值负荷，横比 19 套国际权威机构预测。'},
      {id: 'SPECIAL-EV-V2G-2028-2040', issue: '专项研究第2号', title: '《新能源汽车充换电与车网互动（2028—2040年）中长期电量负荷研判及跨国对标研究专报》', lead: '量化中、美、欧、日充电电量跃迁、分时电价有序充电对晚峰同时率的削减弹性及车网互动调节潜力。'},
      {id: 'SPECIAL-H2-ELEC-2028-2040', issue: '专项研究第3号', title: '《绿氢及工业终端电能替代（2028—2040年）中长期用电研判与跨国比较研究专报》', lead: '拆解工业高温热泵、电炉短流程炼钢与可再生能源制氢氨醇在 2030—2040 年的成本拐点与柔性负荷特征。'}
    ];
    if (tab === 'special') {
      return specials.slice(0, 3).map(sp =>
        '<a class="gov-monograph-card" href="#briefs/' + escape(sp.id) + '">' +
          '<div>' +
            '<div class="gov-mono-meta"><span>白底 A4 专项专刊</span><span>' + escape(String(sp.issue || '跨国对标').split('（')[0]) + '</span></div>' +
            '<h3>' + escape(sp.title) + '</h3>' +
            '<p>' + escape(sp.lead) + '</p>' +
          '</div>' +
          '<div class="gov-mono-foot"><span>阅读白底 A4 专刊全文与定量附表</span><span>↗</span></div>' +
        '</a>'
      ).join('');
    }
    if (tab === 'periodic') {
      const per = fb?.periodic || [];
      return per.slice(0, 3).map(pb =>
        '<a class="gov-monograph-card" href="#briefs/' + escape(pb.id) + '">' +
          '<div>' +
            '<div class="gov-mono-meta"><span>' + escape(pb.tag) + '</span><span>' + escape(pb.date) + '</span></div>' +
            '<h3>' + escape(pb.title) + '</h3>' +
            '<p>' + escape(pb.lead) + '</p>' +
          '</div>' +
          '<div class="gov-mono-foot"><span>打开当期简报与行业拉动表</span><span>↗</span></div>' +
        '</a>'
      ).join('');
    }
    if (tab === 'peak') {
      const st = fb?.shortTerm || [];
      return st.slice(0, 3).map(r =>
        '<a class="gov-monograph-card" href="#short-term/' + escape(r.id) + '">' +
          '<div>' +
            '<div class="gov-mono-meta"><span>短期供需与迎峰保供专报</span><span>' + escape(r.region) + '</span></div>' +
            '<h3>' + escape(r.title) + '</h3>' +
            '<p>' + escape(r.lead) + '</p>' +
          '</div>' +
          '<div class="gov-mono-foot"><span>查阅极值度日与晚峰裕度校核</span><span>↗</span></div>' +
        '</a>'
      ).join('');
    }
    const trends = [
      ['CHN-demand', '中国 · 电力需求发展', '首破 10.37 万亿度大关，算力、充换电与高技术制造重塑季节双峰弹性'],
      ['CHN-planning', '中国 · “十五五”电力规划', '聚焦极端寒潮高温枯水复合保供、绿电直连算力协同与跨省余缺互济'],
      ['WRL-forecast', '全球 · 多机构需求预测比较', 'IEA / EIA / Ember 连续三年上调 2030 增速中枢，新兴市场与 AI 算力双轮驱动']
    ];
    return trends.map(([key, title, desc]) =>
      '<a class="gov-monograph-card" href="#trends/' + escape(key) + '">' +
        '<div>' +
          '<div class="gov-mono-meta"><span>7×7 各国现状趋势六维专论</span><span>共 49 篇锚点绑定</span></div>' +
          '<h3>' + escape(title) + '</h3>' +
          '<p>' + escape(desc) + '</p>' +
        '</div>' +
        '<div class="gov-mono-foot"><span>阅读六维专论与导出白底图表</span><span>↗</span></div>' +
      '</a>'
    ).join('');
  }

  function flagshipHubSection(data, tab = 'special') {
    const ms = data.metaStats || {};
    const spCnt = ms.specialBriefsCount || 3;
    const perCnt = (ms.monthlyBriefsCount || 2) + (ms.weeklyBriefsCount || 2);
    const stCnt = ms.shortTermReports || 11;
    const trCnt = ms.trendsCards || 49;
    const totalRep = spCnt + perCnt + stCnt + trCnt;
    return '<section class="gov-flagship-hub" id="home-flagship-hub" aria-label="旗舰研究专刊与定期简报">' +
      '<div class="section-head" style="flex-wrap:wrap;gap:12px">' +
        '<div>' +
          '<h2>旗舰研究专刊与定期简报（共 ' + totalRep + ' 篇精修成果）</h2>' +
          '<p>统一呈现新动能中长期跨国对标白底 A4 专刊、月度电力看经济耦合简报、每周参阅、区域迎峰保供专报与 7×7 各国趋势专论。</p>' +
        '</div>' +
        '<div class="gov-flagship-tabs" role="tablist" aria-label="切换研究专报类别">' +
          [['special', '新动能白底 A4 专刊 (' + spCnt + ')'], ['periodic', '月度电经与周报 (' + perCnt + ')'], ['peak', '迎峰保供专报 (' + stCnt + ')'], ['trends', '7×7 趋势专论 (' + trCnt + ')']].map(([k, lbl]) =>
            '<button type="button" class="gov-ftab" data-ftab="' + k + '" aria-pressed="' + (tab === k) + '">' + lbl + '</button>'
          ).join('') +
        '</div>' +
      '</div>' +
      '<div class="gov-flagship-grid">' + renderFlagshipCards(data.flagshipBriefs, tab) + '</div>' +
    '</section>';
  }

  function dailyNewsFeedPanel(data) {
    const days = data.digest?.days || [];
    const totalDays = data.digest?.stats?.totalDays || days.length;
    const totalItems = data.digest?.stats?.totalItems || days.reduce((n, d) => n + (d.items?.length || 0), 0);
    const flat = [];
    for (const d of days) {
      for (const it of (d.items || [])) {
        flat.push({date: d.date, ...it});
        if (flat.length >= 4) break;
      }
      if (flat.length >= 4) break;
    }
    if (!flat.length) return '';
    return '<section class="gov-home-digest" aria-label="最新每日动态要闻">' +
      '<div class="section-head">' +
        '<div><h2>近期精选动态要闻</h2><p>每日从国家部委、统计公报、行业权威报刊与国际机构采集提炼，经一手原发出处核验并拦截二次转载门户后归档；现已收录 2026 年精选动态 ' + totalItems + ' 条（覆盖 ' + totalDays + ' 天）。</p></div>' +
        '<a class="textlink" href="#hotspot/daily">浏览 2026 年精选动态归档（' + totalDays + ' 日 / ' + totalItems + ' 条）↗</a>' +
      '</div>' +
      '<div class="gov-digest-cards">' +
        flat.map(item => {
          const src = (item.sources || [])[0] || {};
          return '<article class="gov-digest-card">' +
            '<div class="gov-dg-meta"><time datetime="' + escape(item.date) + '">' + escape(dayLabel(item.date)) + '</time>' +
              (item.topics || []).slice(0, 2).map(t => '<span>' + escape(t) + '</span>').join('') +
            '</div>' +
            '<h3><a href="#hotspot/daily">' + escape(item.title) + '</a></h3>' +
            '<p>' + escape(String(item.summary || '').slice(0, 118)) + (String(item.summary || '').length > 118 ? '…' : '') + '</p>' +
            (src.url ? '<a class="gov-dg-src" href="' + escape(src.url) + '" target="_blank" rel="noopener">' + escape(src.publisher || '原文出处') + ' · ' + escape(src.date || item.date) + ' ↗</a>' : '') +
          '</article>';
        }).join('') +
      '</div>' +
    '</section>';
  }

  function renderTopicBody(topic, topics, idx) {
    const lead = String(topic.dek || '').split('。').slice(0, 2).join('。').trim() + '。';
    const tabs = topics.length > 1 ? '<div class="db-topic-tabs" role="tablist" aria-label="切换热点研判专题">' + topics.map((t, i) => '<button type="button" data-home-topic="' + i + '" aria-pressed="' + (i === idx) + '">' + escape(t.short || t.title) + '</button>').join('') + '</div>' : '';
    return '<div class="db-topic-copy">' + tabs + '<div class="db-topic-kicker">热点专题研判 · ' + escape(topic.status) + ' · 更新于 ' + escape(topic.updated) + '</div><h2><a href="#hotspot/' + escape(topic.id) + '">' + escape(topic.title) + '</a></h2><p>' + escape(lead) + '</p>' +
      '<ol class="db-topic-points">' + (topic.judgments || []).map(j => '<li>' + escape(j.head) + '</li>').join('') + '</ol><a class="db-topic-more" href="#hotspot/' + escape(topic.id) + '">阅读专题研判与情景测算 →</a></div><div class="hs-stats db-topic-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div>';
  }

  function topicCard(data) {
    const topics = data.hotspots?.topics || [];
    if (!topics.length) return '';
    return '<section class="db-topic" id="home-hotspot">' + renderTopicBody(topics[0], topics, 0) + '</section>';
  }

  function buildBottomDirectory(data) {
    const ms = data.metaStats || {};
    const dgTotal = ms.digestItems ?? data.digest?.stats?.totalItems ?? 228;
    const polTotal = data.policies?.stats?.total ?? (data.policies?.items || []).length;
    const vwTotal = data.views?.stats?.totalCount ?? (data.views?.views || []).length;
    const kgNodes = ms.kgNodes ?? 600;
    const caseCnt = window.LabKnowledgeSources?.items?.length || ms.knowledgeCases || 250;
    return '<section style="margin-top:32px;padding-top:24px;border-top:1px solid #d5e0d9" aria-label="全站四大业务域全景索引">' +
      '<div class="section-head" style="margin-bottom:8px">' +
        '<div><h2>全站研究与数据资产全景索引</h2><p>按“高频监测 → 多维实测数据库 → 专报政策与知识体系 → 定量模型工作台”四条研究主线归类直达。</p></div>' +
        '<a class="textlink" href="#knowledge/case-2247497265-1">典型实证：粤滇汛末来水与日前价差反转 →</a>' +
      '</div>' +
      '<div class="paper-directory-grid">' +
        '<div class="paper-dir-col">' +
          '<span class="paper-dir-step">01 · 高频监测与电经耦合</span>' +
          '<h3>动态 · 日历 · 电力看经济</h3>' +
          '<div class="paper-dir-links">' +
            '<a href="#econ"><span>“电力看经济”月度监测</span><small>产业拉动主表</small></a>' +
            '<a href="#hotspot/daily"><span>2026 精选动态归档</span><small>' + dgTotal + ' 条一手源</small></a>' +
            '<a href="#hotspot/calendar"><span>权威数据发布日历</span><small>35 项防漏追踪</small></a>' +
            '<a href="#hotspot/aidc-power-2026"><span>算力与地缘热点研判</span><small>深度跟踪</small></a>' +
          '</div>' +
        '</div>' +
        '<div class="paper-dir-col">' +
          '<span class="paper-dir-step">02 · 跨国与分省实测数据</span>' +
          '<h3>35 国 · 31 省 · 气象 · 曲线</h3>' +
          '<div class="paper-dir-links">' +
            '<a href="#demand/cn"><span>全球 35 国与 31 省发用电</span><small>2006—2026</small></a>' +
            '<a href="#world/elec"><span>各国一次能源与电气化率</span><small>工·建·交对标</small></a>' +
            '<a href="#supply/weather"><span>14 站气象度日与四大流域</span><small>36 年 ERA5</small></a>' +
            '<a href="#load"><span>18 电网与算力/冷暖曲线</span><small>8760h 逐时</small></a>' +
            '<a href="#data/sources-nav"><span>84 个一手源与 180 项序列</span><small>官方直连</small></a>' +
          '</div>' +
        '</div>' +
        '<div class="paper-dir-col">' +
          '<span class="paper-dir-step">03 · 旗舰专报与政策百科</span>' +
          '<h3>专刊 · 政策规划 · 知识图谱</h3>' +
          '<div class="paper-dir-links">' +
            '<a href="#briefs"><span>白底 A4 专刊 · 周报 · 月报</span><small>定期出版</small></a>' +
            '<a href="#short-term"><span>短期迎峰保供与 7×7 专论</span><small>11 + 49 篇</small></a>' +
            '<a href="#policy/cn-plans"><span>国家政策与国内外五年规划</span><small>' + polTotal + ' + 61 套</small></a>' +
            '<a href="#views"><span>机构观点与预测横比</span><small>' + vwTotal + ' 条观点</small></a>' +
            '<a href="#knowledge"><span>' + kgNodes + ' 词条图谱与实证案例库</span><small>' + caseCnt + ' 篇案例</small></a>' +
          '</div>' +
        '</div>' +
        '<div class="paper-dir-col">' +
          '<span class="paper-dir-step">04 · 定量模型与参数基准</span>' +
          '<h3>回测 · 极值保供 · 负荷推演</h3>' +
          '<div class="paper-dir-links">' +
            '<a href="#tools/weather-norm"><span>气象与春节日历还原</span><small>24 月滚动回测</small></a>' +
            '<a href="#tools/lmdi-econ"><span>10 省 LMDI 与产电传导</span><small>16 部门电耗</small></a>' +
            '<a href="#tools/forecast"><span>短期预测与 GEV 极值保供</span><small>重现期校核</small></a>' +
            '<a href="#tools/midlong-forecast"><span>“十五五”双口径负荷预测</span><small>基期显式去重</small></a>' +
            '<a href="#tools/aidc-forecast"><span>四国算力预测与 36 项参数</span><small>19 机构对标</small></a>' +
          '</div>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function render(main, tools, art, toolCard, focus) {
    const data = window.LabIntelData || {policies: {}, energy: {}, provinces: {}, views: {}, digest: {}};
    const series = data.energy?.series || [];
    const dates = [data.policies, data.energy, data.provinces].map(d => d?.sync?.lastSuccess || d?.asOf || '').filter(Boolean).sort();
    if (data.views?.updated) dates.push(data.views.updated);
    if (data.digest?.days?.[0]?.date) dates.push(data.digest.days[0].date);
    dates.sort();
    const polTotal = data.policies?.stats?.total ?? (data.policies?.items || []).length;
    const ms = data.metaStats || {};
    const econCount = ms.worldEconomies ?? 35;
    const provCount = ms.chinaProvinces ?? 31;

    const featuredToolIds = ['weather-norm', 'lmdi-econ', 'midlong-forecast', 'aidc-forecast'];
    const pickedTools = featuredToolIds.map(id => tools.find(t => t.id === id)).filter(Boolean);
    const homeTools = pickedTools.length === 4 ? pickedTools : tools.slice(0, 4);

    main.innerHTML =
      '<div class="db-observatory"><div class="db-wrap">' +
        '<header class="db-intro is-refined">' +
          '<div><div class="db-eyebrow"><i></i>公开数据与定量实证研究</div><h1>能源电力供需<em>研究平台</em></h1>' +
          '<p>系统贯通全球 ' + econCount + ' 个主要经济体与国内 ' + provCount + ' 省区能源电力实测数据库、高频电力看经济耦合监测、新动能白底 A4 深度专刊、国家政策规划台账与样本外滚动回测预测工具。</p></div>' +
          '<div class="db-asof"><span>最新实测同步</span><strong>' + escape((dates.at(-1) || '待同步').slice(0, 10)) + '</strong><a href="#hotspot/calendar">35 项权威发数日历追踪 ↗</a></div>' +
        '</header>' +
        buildPulseStrip() +
        '<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省电力供需与多维实测地图"></section><aside class="db-market" id="home-market"></aside></div>' +
      '</div></div>' +
      '<div class="db-wrap db-paper">' +
        '<div id="home-flagship-wrap">' + flagshipHubSection(data, 'special') + '</div>' +
        dailyNewsFeedPanel(data) +
        '<div class="db-row">' + topicCard(data) + '</div>' +
        (window.LabViews?.homeSection ? window.LabViews.homeSection(data.views) : '') +
        '<section class="db-briefs"><div class="section-head"><div><h2>国家能源电力政策与规划台账</h2><p>最新国家能源电力政策五维研判：涵盖适用对象、关键新表述、宏观与细面机制拆解、供需影响及部委官方权威解读。</p></div><div><a class="textlink" href="#policy/cn-plans">国内 19 套五年规划台账 →</a> · <a class="textlink" href="#policy/intl-plans">国外 42 份战略规划 →</a> · <a class="textlink" href="#policy">全部 ' + polTotal + ' 份政策 ↗</a></div></div><div class="db-policy-grid">' + (policyHighlights(data.policies) || '<p>政策条目待同步。</p>') + '</div></section>' +
        '<section class="db-models"><div class="section-head"><div><h2>定量分析与多情景预测工作台</h2><p>核心定量模型直接调用站内实测序列、36 年 ERA5 度日数、分省发用电平衡与 36 项权威技术经济基准实时推演，自带样本外回测误差与本地内存零留存保护。</p></div><a class="textlink" href="#tools">全部 ' + tools.length + ' 个工具 ↗</a></div><div class="feature-grid feature-grid-4">' + homeTools.map(toolCard).join('') + '</div></section>' +
        buildBottomDirectory(data) +
      '</div>';

    market(main.querySelector('#home-market'), series);
    window.LabMap.render(main.querySelector('#home-map'), focus);

    const fhWrap = main.querySelector('#home-flagship-wrap');
    if (fhWrap) {
      fhWrap.addEventListener('click', e => {
        const btn = e.target.closest('[data-ftab]');
        if (!btn) return;
        fhWrap.innerHTML = flagshipHubSection(data, btn.dataset.ftab);
      });
    }

    const hsBox = main.querySelector('#home-hotspot');
    const topics = data.hotspots?.topics || [];
    if (hsBox && topics.length) {
      if (window.LabHotspot?.stats) window.LabHotspot.stats(hsBox.querySelector('.db-topic-stats'), topics[0].id);
      hsBox.addEventListener('click', e => {
        const btn = e.target.closest('[data-home-topic]');
        if (!btn) return;
        const idx = Number(btn.dataset.homeTopic) || 0;
        const t = topics[idx] || topics[0];
        hsBox.innerHTML = renderTopicBody(t, topics, idx);
        if (window.LabHotspot?.stats) window.LabHotspot.stats(hsBox.querySelector('.db-topic-stats'), t.id);
      });
    }
  }

  window.LabDashboard = {render};
})();
