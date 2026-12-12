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
return '<svg viewBox="0 0 102 34" aria-hidden="true"><path d="' + line + ' L99,33 L3,33Z" fill="' + color + '" opacity=".12"/><path d="' + line + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/><circle cx="99" cy="' + y(values.at(-1)) + '" r="2.5" fill="' + color + '"/></svg>';
}

function miniKpiSpark(pts, col) {
const lo = Math.min(...pts), hi = Math.max(...pts);
const x = i => 2 + i * 70 / (pts.length - 1), y = v => 24 - (v - lo) / (hi - lo || 1) * 20;
const d = pts.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
return '<svg class="obs-pulse-spark" viewBox="0 0 74 26" aria-hidden="true"><path d="' + d + ' L72,26 L2,26Z" fill="' + col + '" opacity=".13"/><path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2" stroke-linecap="round"/></svg>';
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
const colors = ['#0D9488', '#EA580C', '#0284C7'];
const change = delta === null ? '仅一期' : ('较上期 ' + sign + number(delta) + '%');
return '<a class="db-signal" href="' + link('energy', s.id) + '"><div class="db-signal-name"><span class="db-resource-dot" style="--c:' + colors[i % 3] + '"></span><strong>' + escape(s.name) + '</strong><span class="db-frequency">' + escape(s.frequency) + '</span></div><div class="db-reading"><div><b>' + number(last.value) + '</b><small>' + escape(s.unit) + '</small></div>' + sparkline(s.points, colors[i % 3]) + '</div><div class="db-meta"><span>' + escape(last.period) + '</span><span>' + escape(change) + '</span></div></a>';
}

function market(root, series) {
let scope = 'global', kind = 'price';
const draw = () => {
const relevant = series.filter(s => s.scope === scope && s.kind === kind && validSeries(s));
root.innerHTML = '<div class="db-cardhead"><div class="db-kicker"><i></i>一次能源与燃料高频信号</div><h2>供给与价格</h2></div>' +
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

function buildHeroBento() {
return '<section class="claude-hero" id="home-editorial-hero" data-plate="framework" aria-label="实验室研究体系与全景插画">' +
'<div class="claude-hero-copy">' +
'<div class="claude-eyebrow"><i></i>ENERGY &amp; POWER SUPPLY-DEMAND LABORATORY</div>' +
'<h1>从自然禀赋到价格信号，<br>解构每一度电的供需秩序</h1>' +
'<p class="claude-lead">围绕气候水文、宏观产业与电力体制耦合，实验室以公开实测与可复现模型为底座，构建贯通认知视角、实证图谱与推演工具的开放研究体系。</p>' +
'<dl class="claude-pillars">' +
'<div><dt><span>Ⅰ</span>世界观框架</dt><dd>锚定气象流域、宏观周期与算电演进的时空耦合秩序</dd></div>' +
'<div><dt><span>Ⅱ</span>研究内容体系</dt><dd>贯通全球 35 国与 31 省发用实测、现货机制与规划专刊</dd></div>' +
'<div><dt><span>Ⅲ</span>方法工具体系</dt><dd>构建度日剥离、LMDI 分解、极值保供校核与知识图谱</dd></div>' +
'</dl>' +
'</div>' +
'<div class="claude-hero-stage">' +
'<figure class="claude-plate is-active" data-plate-fig="framework">' +
'<div class="claude-fw-wrap">' +
'<img src="./assets/diorama/claude_framework.jpg" width="1210" height="798" alt="世界观框架、研究内容体系与研究方法工具体系三层手绘插图">' +
'<div class="claude-fw-note" style="top:25.5%"><b>Ⅰ · 世界观框架体系</b><span>气候流域 · 宏观周期 · 全球经纬</span></div>' +
'<div class="claude-fw-note" style="top:50.5%"><b>Ⅱ · 研究内容框架体系</b><span>源网荷储 · 现货波形 · 智算负荷</span></div>' +
'<div class="claude-fw-note" style="top:73.5%"><b>Ⅲ · 方法与工具体系</b><span>剪刀差曲线 · 几何标尺 · 知识图谱</span></div>' +
'</div>' +
'</figure>' +
'<figure class="claude-plate" data-plate-fig="panorama" hidden>' +
'<div class="claude-pano-wrap">' +
'<img src="./assets/diorama/claude_panorama.jpg" width="1360" height="546" alt="能源电力供需研究源网荷储与定量均衡全景手绘长卷">' +
'<div class="claude-pano-axis"><span>Ⅰ 自然禀赋与一次水风光</span><span>Ⅱ 跨区输配与城乡算力负荷</span><span>Ⅲ 供需天平、负荷曲线与图谱</span></div>' +
'</div>' +
'</figure>' +
'<div class="claude-plate-caption" aria-label="切换插画图版">' +
'<button type="button" data-hero-plate="framework" aria-pressed="true">图版 Ⅰ · 三层研究框架</button>' +
'<span>/</span>' +
'<button type="button" data-hero-plate="panorama" aria-pressed="false">图版 Ⅱ · 供需研究全景</button>' +
'</div>' +
'</div>' +
'</section>';
}

function buildPulseStrip() {
return '<div class="obs-pulse-strip" aria-label="全国电力供需核心脉搏指标">' +
'<a class="obs-pulse-card" href="#demand/cn">' +
'<div class="obs-pulse-top"><span>2025 全社会用电总量</span><span class="obs-pulse-tag">+5.0%</span></div>' +
'<div class="obs-pulse-row"><div class="obs-pulse-val">10.37<small>万亿度</small></div>' + miniKpiSpark([7.52, 8.31, 8.64, 9.22, 9.85, 10.37], '#0D9488') + '</div>' +
'<div class="obs-pulse-sub">首破十万亿度 · 高技术装备 +9.0%</div>' +
'</a>' +
'<a class="obs-pulse-card" href="#econ">' +
'<div class="obs-pulse-top"><span>2026 前10月累计用电</span><span class="obs-pulse-tag">+3.7%</span></div>' +
'<div class="obs-pulse-row"><div class="obs-pulse-val">8.94<small>万亿度</small></div>' + miniKpiSpark([6.8, 7.3, 7.6, 8.1, 8.62, 8.94], '#0D9488') + '</div>' +
'<div class="obs-pulse-sub">充换电 +55.9% · 数据服务 +40.8%</div>' +
'</a>' +
'<a class="obs-pulse-card" href="#knowledge/mechanisms">' +
'<div class="obs-pulse-top"><span>前10月全国现货交易</span><span class="obs-pulse-tag is-warm">占交易 11.0%</span></div>' +
'<div class="obs-pulse-row"><div class="obs-pulse-val">7,151<small>亿度</small></div>' + miniKpiSpark([2100, 3200, 4400, 5600, 6347, 7151], '#EA580C') + '</div>' +
'<div class="obs-pulse-sub">省内 6,501 亿 · 省间及区域 650 亿</div>' +
'</a>' +
'<a class="obs-pulse-card" href="#world/elec">' +
'<div class="obs-pulse-top"><span>中国终端用能电气化率</span><span class="obs-pulse-tag is-blue">反超欧美</span></div>' +
'<div class="obs-pulse-row"><div class="obs-pulse-val">29.5<small>%</small></div>' + miniKpiSpark([24.8, 25.9, 26.8, 27.9, 28.8, 29.5], '#0284C7') + '</div>' +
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
'<div><div class="gov-mono-meta"><span>白底 A4 专项专刊</span><span>' + escape(String(sp.issue || '跨国对标').split('（')[0]) + '</span></div><h3>' + escape(sp.title) + '</h3><p>' + escape(sp.lead) + '</p></div>' +
'<div class="gov-mono-foot"><span>阅读白底 A4 专刊全文与定量附表</span><span>↗</span></div>' +
'</a>'
).join('');
}
if (tab === 'periodic') {
return (fb?.periodic || []).slice(0, 3).map(pb =>
'<a class="gov-monograph-card" href="#briefs/' + escape(pb.id) + '">' +
'<div><div class="gov-mono-meta"><span>' + escape(pb.tag) + '</span><span>' + escape(pb.date) + '</span></div><h3>' + escape(pb.title) + '</h3><p>' + escape(pb.lead) + '</p></div>' +
'<div class="gov-mono-foot"><span>打开当期简报与行业拉动表</span><span>↗</span></div>' +
'</a>'
).join('');
}
if (tab === 'peak') {
return (fb?.shortTerm || []).slice(0, 3).map(r =>
'<a class="gov-monograph-card" href="#short-term/' + escape(r.id) + '">' +
'<div><div class="gov-mono-meta"><span>短期供需与迎峰保供专报</span><span>' + escape(r.region) + '</span></div><h3>' + escape(r.title) + '</h3><p>' + escape(r.lead) + '</p></div>' +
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
'<div><div class="gov-mono-meta"><span>7×7 各国现状趋势六维专论</span><span>共 49 篇锚点绑定</span></div><h3>' + escape(title) + '</h3><p>' + escape(desc) + '</p></div>' +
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
'<div><h2>旗舰研究专刊与定期简报（共 ' + totalRep + ' 篇精修成果）</h2><p>新动能中长期跨国对标白底 A4 专刊、月度电力看经济耦合简报、每周参阅、区域迎峰保供专报与 7×7 各国趋势专论。</p></div>' +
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
'<div><h2>近期精选动态要闻</h2><p>每日从国家部委、统计公报、电力交易中心与国际实验室采集提炼，经一手原发出处核验归档；现已收录 2026 年精选动态 ' + totalItems + ' 条（覆盖 ' + totalDays + ' 天）。</p></div>' +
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
const artSrc = /aidc|hormuz/i.test(topic.id || '') ? './assets/diorama/claude_aidc_card.jpg' : './assets/diorama/claude_spot_card.jpg';
const tabs = topics.length > 1 ? '<div class="db-topic-tabs" role="tablist" aria-label="切换热点研判专题">' + topics.map((t, i) => '<button type="button" data-home-topic="' + i + '" aria-pressed="' + (i === idx) + '">' + escape(t.short || t.title) + '</button>').join('') + '</div>' : '';
return '<div class="db-topic-copy">' + tabs + '<div class="db-topic-kicker">热点专题研判 · ' + escape(topic.status) + ' · 更新于 ' + escape(topic.updated) + '</div><h2><a href="#hotspot/' + escape(topic.id) + '">' + escape(topic.title) + '</a></h2><p>' + escape(lead) + '</p>' +
'<ol class="db-topic-points">' + (topic.judgments || []).map(j => '<li>' + escape(j.head) + '</li>').join('') + '</ol><a class="db-topic-more" href="#hotspot/' + escape(topic.id) + '">阅读专题研判与情景测算 →</a></div>' +
'<div class="db-topic-side"><img class="db-topic-diorama" src="' + artSrc + '" width="640" height="360" loading="lazy" alt="热点专题微缩模型图"><div class="hs-stats db-topic-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div></div>';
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
return '<section class="lum-dir-sec" aria-label="全站四大业务域全景索引">' +
'<div class="section-head" style="margin-bottom:8px">' +
'<div><h2>全站研究与数据资产全景索引</h2><p>按“高频监测 → 多维实测数据库 → 专报政策与知识体系 → 定量模型工作台”四条研究主线归类直达。</p></div>' +
'<a class="textlink" href="#knowledge/case-2247497265-1">典型实证：粤滇汛末来水与日前价差反转 →</a>' +
'</div>' +
'<div class="paper-directory-grid">' +
'<div class="paper-dir-col"><span class="paper-dir-step">01 · 高频监测与电经耦合</span><h3>动态 · 日历 · 电力看经济</h3><div class="paper-dir-links">' +
'<a href="#econ"><span>“电力看经济”月度监测</span><small>产业拉动主表</small></a>' +
'<a href="#hotspot/daily"><span>2026 精选动态归档</span><small>' + dgTotal + ' 条一手源</small></a>' +
'<a href="#hotspot/calendar"><span>权威数据发布日历</span><small>35 项防漏追踪</small></a>' +
'<a href="#hotspot/aidc-power-2026"><span>算力与地缘热点研判</span><small>滚动演进</small></a>' +
'</div></div>' +
'<div class="paper-dir-col"><span class="paper-dir-step">02 · 跨国与分省实测数据</span><h3>35 国 · 31 省 · 气象 · 曲线</h3><div class="paper-dir-links">' +
'<a href="#demand/cn"><span>全球 35 国与 31 省发用电</span><small>2006—2026</small></a>' +
'<a href="#world/elec"><span>各国一次能源与电气化率</span><small>工·建·交对标</small></a>' +
'<a href="#supply/weather"><span>14 站气象度日与四大流域</span><small>36 年 ERA5</small></a>' +
'<a href="#load"><span>18 电网与算力/冷暖曲线</span><small>8760h 逐时</small></a>' +
'<a href="#data/sources-nav"><span>108 个一手源与 180 项序列</span><small>9 大类直连</small></a>' +
'</div></div>' +
'<div class="paper-dir-col"><span class="paper-dir-step">03 · 旗舰专报与政策百科</span><h3>专刊 · 政策规划 · 现货台账</h3><div class="paper-dir-links">' +
'<a href="#briefs"><span>白底 A4 专刊 · 周报 · 月报</span><small>定期出版</small></a>' +
'<a href="#short-term"><span>短期迎峰保供与 7×7 专论</span><small>11 + 49 篇</small></a>' +
'<a href="#policy/15fyp"><span>国家政策与国内外五年规划</span><small>' + polTotal + ' + 61 套</small></a>' +
'<a href="#views"><span>机构观点与预测横比</span><small>' + vwTotal + ' 条观点</small></a>' +
'<a href="#knowledge"><span>' + kgNodes + ' 词条图谱与现货/案例库</span><small>' + caseCnt + ' 篇案例</small></a>' +
'</div></div>' +
'<div class="paper-dir-col"><span class="paper-dir-step">04 · 定量模型与参数基准</span><h3>回测 · 极值保供 · 负荷推演</h3><div class="paper-dir-links">' +
'<a href="#tools/pe-gap-elasticity"><span>“电力看经济”24项标准模型</span><small>增速差·偏离份额·DID·MIDAS</small></a><a href="#tools/econ-coupling"><span>“电力—经济”双向耦合预测</span><small>正向预测+景气反演</small></a><a href="#tools/leap-forecast"><span>LEAP 终端能源与电气化</span><small>工建交算自下而上</small></a><a href="#tools/model-ensemble"><span>多模型预测交叉对账台</span><small>三范式总控对账</small></a><a href="#tools/weather-norm"><span>气象与春节日历还原</span><small>24 月滚动回测</small></a>' +
'<a href="#tools/lmdi-econ"><span>10 省 LMDI 与产电传导</span><small>16 部门电耗</small></a>' +
'<a href="#tools/forecast"><span>短期预测与 GEV 极值保供</span><small>重现期校核</small></a>' +
'<a href="#tools/midlong-forecast"><span>“十五五”双口径负荷预测</span><small>基期显式去重</small></a>' +
'<a href="#tools/aidc-forecast"><span>四国算力预测与 40 项参数</span><small>19 机构对标</small></a>' +
'</div></div>' +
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
const asOfDate = (dates.at(-1) || '2026-12-11').slice(0, 10);

const featuredToolIds = ['econ-coupling', 'leap-forecast', 'midlong-forecast', 'model-ensemble'];
const pickedTools = featuredToolIds.map(id => tools.find(t => t.id === id)).filter(Boolean);
const homeTools = pickedTools.length === 4 ? pickedTools : tools.slice(0, 4);

main.innerHTML =
'<div class="db-observatory"><div class="db-wrap">' +
buildHeroBento() +
buildPulseStrip() +
'<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省电力供需与多维实测地图"></section><aside class="db-market" id="home-market"></aside></div>' +
'</div></div>' +
'<div class="db-wrap db-paper">' +
'<div id="home-flagship-wrap">' + flagshipHubSection(data, 'special') + '</div>' +
dailyNewsFeedPanel(data) +
'<div class="db-row">' + topicCard(data) + '</div>' +
(window.LabViews?.homeSection ? window.LabViews.homeSection(data.views) : '') +
'<section class="db-briefs"><div class="section-head"><div><h2>国家能源电力政策与规划台账</h2><p>最新国家能源电力政策五维研判：涵盖适用对象、关键新表述、宏观与细面机制拆解、供需影响及部委官方权威解读。</p></div><div><a class="textlink" href="#policy/cn-plans">国内 19 套五年规划台账 →</a> · <a class="textlink" href="#policy/intl-plans">国外 42 份战略规划 →</a> · <a class="textlink" href="#policy">全部 ' + polTotal + ' 份政策 ↗</a></div></div><div class="db-policy-grid">' + (policyHighlights(data.policies) || '<p>政策条目待同步。</p>') + '</div></section>' +
'<section class="db-models"><div class="section-head"><div><h2>定量分析与多情景预测工作台</h2><p>核心定量模型直接调用站内实测序列、36 年 ERA5 度日数、分省发用电平衡与 40 项权威技术经济基准实时推演，自带样本外回测误差与本地内存零留存保护。</p></div><a class="textlink" href="#tools">全部 ' + tools.length + ' 个工具 ↗</a></div><div class="feature-grid feature-grid-4">' + homeTools.map(toolCard).join('') + '</div></section>' +
buildBottomDirectory(data) +
'</div>';

market(main.querySelector('#home-market'), series);
window.LabMap.render(main.querySelector('#home-map'), focus);
const heroEl = main.querySelector('#home-editorial-hero');
if (heroEl) {
heroEl.addEventListener('click', e => {
const pb = e.target.closest('[data-hero-plate]');
if (!pb) return;
const k = pb.dataset.heroPlate;
heroEl.dataset.plate = k;
heroEl.querySelectorAll('[data-hero-plate]').forEach(b => b.setAttribute('aria-pressed', String(b === pb)));
heroEl.querySelectorAll('[data-plate-fig]').forEach(f => {
const on = f.dataset.plateFig === k;
f.hidden = !on;
f.classList.toggle('is-active', on);
});
});
}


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
