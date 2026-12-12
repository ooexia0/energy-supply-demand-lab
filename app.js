(() => {
const _busMem = {};
window.LabToolBus = window.LabToolBus || {
publish(k, v) { _busMem[k] = Object.assign({}, v, {updatedAt: new Date().toLocaleTimeString('zh-CN', {hour12: false})}); },
get(k) { return _busMem[k] || null; },
all() { return Object.assign({}, _busMem); },
clear() { Object.keys(_busMem).forEach(k => delete _busMem[k]); }
};
'use strict';
const main = document.querySelector('#main-content');
const tourbar = document.querySelector('#tourbar');
const subbar = document.querySelector('#subbar');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt = (v, d = 1) => Number(v).toLocaleString('zh-CN', {maximumFractionDigits: d});
const data = () => window.LabIntelData || {};
const ensureChunk = key => window.LabEnsureChunk ? window.LabEnsureChunk(key) : Promise.resolve(data()[key]);
const loadedScripts = new Set(['data/snapshot.js', 'map-view.js', 'hotspot.js', 'views.js', 'dashboard.js', 'app.js']);
const inflightScripts = new Map();
function loadSingleScript(rel) {
if (loadedScripts.has(rel)) return Promise.resolve();
if (inflightScripts.has(rel)) return inflightScripts.get(rel);
const p = new Promise((resolve, reject) => {
const s = document.createElement('script');
s.src = (window.LabScriptManifest && window.LabScriptManifest[rel]) ? window.LabScriptManifest[rel] : ('./' + rel);
s.async = false;
s.onload = () => { loadedScripts.add(rel); resolve(); };
s.onerror = () => { inflightScripts.delete(rel); reject(new Error('Failed to load script: ' + rel)); };
document.head.appendChild(s);
});
inflightScripts.set(rel, p);
return p;
}
async function ensureScripts(list) {
for (const rel of (list || [])) {
if (!loadedScripts.has(rel)) await loadSingleScript(rel);
}
}
window.LabEnsureScripts = ensureScripts;
function scriptsForRoute(page, focus) {
if (page === 'overview' || page === 'atlas') return [];
if (page === 'views') return focus === 'compare' ? ['batch3-planning.js'] : [];
if (page === 'hotspot') return focus === 'calendar' ? ['batch1-hub.js'] : [];
if (page === 'econ') return ['batch4-econ.js'];
if (page === 'data') {
if (focus === 'sources-nav') return ['batch1-hub.js'];
if (focus === 'econ-monitor') return ['batch4-econ.js'];
if (focus) return ['knowledge-graph.js', 'series-browser.js', 'resources.js'];
return ['knowledge-graph.js', 'series-browser.js', 'resources.js', 'knowledge-findings-a.js', 'knowledge-findings-b.js', 'knowledge-measurements.js', 'datahub.js'];
}
if (page === 'demand') return ['electricity-demand.js'];
if (page === 'world') return ['world-energy.js'];
if (page === 'energy') return ['knowledge-graph.js', 'intel.js'];
if (page === 'policy') return ['15fyp', 'cn-plans', 'intl-plans', 'plan-compare'].includes(focus) ? ['batch3-planning.js'] : ['knowledge-graph.js', 'intel.js'];
if (page === 'supply') return ['supply-monitor.js'];
if (page === 'load') return ['public-load.js'];
if (page === 'series') return ['knowledge-graph.js', 'series-browser.js', 'resources.js'];
if (page === 'briefs') return ['batch4-econ.js'];
if (page === 'knowledge') {
if (!focus) return ['knowledge-sources.js', 'knowledge-graph.js', 'batch1-hub.js'];
if (focus === 'terms' || focus.startsWith('terms-') || focus === 'mechanisms' || focus.startsWith('mechanisms-') || focus === 'tables' || focus.startsWith('tables-')) {
return ['batch1-hub.js'];
}
return ['knowledge-sources.js', 'knowledge-content.js', 'knowledge-findings-a.js', 'knowledge-findings-b.js', 'knowledge-guide.js', 'knowledge-measurements.js', 'knowledge.js'];
}
if (page === 'graph') return ['knowledge-graph.js'];
if (page === 'ontology' || page === 'literature') return ['knowledge-graph.js', 'literature-hub.js'];
if (page === 'short-term') return ['batch5-short-term.js'];
if (page === 'trends') return ['domain-trends.js'];
if (page === 'research') return ['research.js'];
if (page === 'tools') {
if (!focus || focus === 'fuel') return [];
if (['econ-coupling', 'leap-forecast', 'flex-demand', 'green-power-carbon', 'model-ensemble'].includes(focus)) {
return ['batch7-advanced-tools.js'];
}
if (focus === 'midlong-forecast') {
return ['batch6-forecast.js'];
}
if (focus === 'aidc-forecast') {
return ['aidc-4region.js'];
}
if (focus === 'forecast' || focus === 'security') {
return ['realtools.js', 'scenario.js', 'methods.js', 'batch6-forecast.js'];
}
if (['weather-norm', 'lmdi-econ', 'load-balance', 'params'].includes(focus)) {
return ['knowledge-graph.js', 'knowledge-measurements.js', 'step2-tools.js'];
}
return ['realtools.js', 'scenario.js', 'methods.js'];
}
return [];
}
const allSeries = () => [...(data().energy?.series || []), ...(data().provinces?.series || [])];
const byId = id => allSeries().find(s => s.id === id);
const tools = [
{id:'econ-coupling', tier:'coupling', tab:'“电力—经济”双向耦合预测', type:'电经双向耦合与景气反演', real:true,
title:'经济增长拉动多少电？保供受限反过来拖累多少 GDP？高频电量隐含多少景气度？',
body:'贯通 10 省区不变价产电基准与 16 部门投入产出表，双向推演“经济→电力预测⇄保供反馈”及“气象还原电量→GDP/工业增加值反演”（附样本外回测）。',
action:'运行电经双向耦合与反演',
lead:'面向“电力看经济”高频监测与中长期电力经济耦合建模双场景：① 正向传导结合分产业 GDP 结构演进、单耗漂移与国家统计局 16 归并部门列昂惕夫完全/短期边际拉动系数推演 2026—2035 用电需求，并内置供电/双控上限对分产业产出的反向耦合反馈；② 反向反演一键拉取【气象与春节日历还原】常温内生增速，纠偏高载能电耗权重与 GDP 权重错配，输出隐含不变价 GDP 增速与 10 省区严格样本外盲测误差（MAE）。',
data:'10省区 2020—2025 分产业不变价增加值与行业用电库，国家统计局 16 部门非竞争型投入产出表，“电力看经济”月度监测主表。'},
{id:'leap-forecast', tier:'coupling', tab:'LEAP终端能源与电气化预测', type:'LEAP部门能流与新电气化', real:true,
title:'工·建·交·算终端电气化升至 35%—43% 时，终端总能耗与全社会用电怎么走？',
body:'采用 SEI LEAP 自下而上终端部门能流树，按活动水平、热泵/电动车热功效率增益与电能替代份额推演 2025—2040 终端用能结构、电气化率与用电需求。',
action:'推演 LEAP 终端能流与电气化',
lead:'遵循国际通用 LEAP（Low Emissions Analysis Platform）四级部门能流核算框架：以中电联《中国电气化年度发展报告 2026》（2025 全国终端电气化率 29.5%、大湾区 41.1%、长三角 34.6%）及全球 35 国平衡表为基期，拆解工业（电炉钢/高温热泵/绿氢）、建筑（采暖热泵/公建全电）、交通（乘用与重卡电动化）及数字算力支路（支持一键同步【中美日欧算力预测】结果），显式核算热泵 COP 与电机高热效对终端化石直燃标煤及 CO₂ 的替代效应，并支持电热当量法与发电煤耗等价值法双口径切换。',
data:'中电联 2026 电气化发展报告，IEA/Eurostat 全球 35 国终端能源平衡表，四国算力预测库及绿氢/车网互动专项基准。'},
{id:'model-ensemble', tier:'coupling', tab:'多模型预测交叉对账总控台', type:'多范式集成与交叉对账', real:true,
title:'自上而下经济弹性、双口径去重与自下而上 LEAP 能流预测结果一致吗？差在哪？',
body:'实时汇集站内三大独立预测范式、19 套五年规划锚点与需求侧柔性削峰容量，输出加权共识曲线、极差诊断及全社会→统调→净统调负荷级联折算表。',
action:'开启多模型交叉对账总控',
lead:'打通全站核心预测工具链的总控对账工作台：自动捕获您在【电力—经济双向耦合】（自上而下）、【中长期双口径负荷预测】（传统内生+四类新动能扣基期去重）、【LEAP 终端能源与电气化】（自下而上能流树）及【柔性负荷调峰测算】中的内存态实时输出，同屏比对国家及分省“十五五”规划锚点，自动诊断顶层弹性外推与底层部门加总出现分歧的机制根源。',
data:'内存态跨工具联动总线（LabToolBus），10省区产电基准，双尺度负荷基准库，国内 19 套五年规划结构化台账。'},
{id:'flex-demand', tier:'coupling', tab:'柔性负荷与VPP调峰测算', type:'需求侧聚合与削峰填谷', real:true,
title:'慢充有序错峰、V2G、算力批处理、楼宇空调与工业避峰能削掉多少晚峰？',
body:'调用参数库已核验同时率与响应折减系数，聚合五类新型柔性资源在迎峰极值日的可靠削峰容量、3h 爬坡压降及尖峰 50 小时经济性比选。',
action:'测算柔性削峰与VPP潜力',
lead:'严守规划前端负荷特性与宏观平衡边界（不含配网潮流与 8760h 机组组合）：直接读取站内 40 项核验技术经济参数（私家慢充 22% 与快充 36% 晚峰同时率、度夏空调 40% 占峰比、电解铝 12% 安全槽控压降及 VPP 响应补贴区间）与 11 省区统调峰值负荷，严格区分名义装接功率与扣除同时率后的规划可靠削峰容量，输出典型极值日 24 小时净负荷削峰填谷曲线与尖峰 <50h 顶峰成本量级对照。',
data:'40 项权威核验技术经济参数库，11 省区双口径峰值负荷基准，站内 9 组算力与 10 组暖通实测逐时负荷特征。'},
{id:'green-power-carbon', tier:'coupling', tab:'产业电碳算协同与绿电核算', type:'31省电碳算与东数西算比选', real:true,
title:'算力集群、出口制造与绿氢布局东部还是西部？24/7 逐时绿电匹配与电碳成本差多少？',
body:'联动 31 省本地清洁率与 17 条跨省特高压送电清洁比重，开展“东部负荷中心 vs 西部清洁枢纽”残余电碳因子、24/7 时序匹配度与全口径用能成本比选。',
action:'比选31省电碳算与绿电消纳',
lead:'面向“十五五”产业—能源—电力协同布局与碳排放双控核算：融合【31省供需地图】本地清洁发电占比与西电东送通道（滇电送粤、黔电送粤等）送端电源清洁率、【10省现货交易总表】绿电交易基准及源网荷储 4h 储能配比，同屏对比主选省与对标枢纽省的物理电网电碳因子、绿电 PPA/直连扣减后单位产值碳强度、年度电量绿电覆盖率 vs 24/7 逐小时时序吻合度及综合度电电碳成本。',
data:'31省区源荷平衡与 17 条跨省通道图谱，10 大电力现货交易中心运行总表，16 部门投入产出电耗强度。'},
{id:'weather-norm', tier:'step2', tab:'气象与春节日历还原', type:'35年常年值气象日历还原', real:true,
title:'剔除气温与春节错期后，真实内生用电增速是多少？',
body:'联动 10 个重点省区月度电量、Open-Meteo 1991—2026（35+年，WMO 30年常年值）逐月度日数与法定春节停工窗口，输出常温同日历内生增速与滚动回测误差。',
action:'运行气象日历还原',
lead:'自动匹配 10 个重点负荷省区月度全社会用电量、1991—2026 年 ERA5 逐月降温/采暖度日数（CDD24/CDD26/HDD18，采用 1991—2020 标准 30 年常年值）及法定春节停工复工落月权重与有效工作日表，同屏对比表观同比、常温同日历内生增速与过去 24 个月严格样本外滚动回测 WAPE；支持本地非公开序列浏览器内存零留存即时还原。',
data:'10省区月度全社会用电量，Open-Meteo ERA5 1991—2026（6,048行）逐月度日数，法定春节日历表。'},
{id:'forecast', tier:'step2', tab:'短期12个月滚动预测', type:'短期滚动预测与极值迎峰校核', real:true,
title:'未来 12 个月各省用电多少？遇 10 年 / 20 年高温枯水晚峰缺不缺电？',
body:'补齐海口 2024 年缺失气温并扩展至全国及 11 个重点省区，采用 36 年 GEV / POT 极值分布拟合重现期附 95% 置信区间，如实披露分省滚动回测误差并校核晚峰有效容量。',
action:'运行短期预测与迎峰校核',
lead:'在现网粤琼月度推算与火电平衡工具基础上继承升级：利用 ERA5 29 年配对偏差订正无缝补齐海口 2024 与 2026 年缺失月均温，扩展覆盖全国及 11 个重点省区；基于 1991—2026 年 36 个年度块采用 GEV（L-矩）与 5 日去聚簇 POT-GPD 拟合 5/10/20 年一遇高温寒潮度日与四大水电流域枯水亏缺率（附 95% 置信区间），严格按晚高峰光伏 0%—5% 置信出力系数测算煤电利用小时、气电顶峰电量与有效容量差额，并分省如实披露回测误差区间。',
data:'11区域公开月度与年度全社会用电量，14站 1991—2026（18.38万条日度样本）ERA5 度日数与流域降水，海口/广州气温衔接序列。'},
{id:'lmdi-econ', tier:'step2', tab:'行业用电分解与产电传导', type:'结构分解与投入产出', real:true,
title:'用电增长来自经济规模、产业结构还是单耗变化？',
body:'提供全国、南方五省区与苏浙鲁川 10 地标准 LMDI 规模/结构/单耗无残差分解、重点工业品产电背离扫描及国家投入产出表 16 部门上下游用电拉动速算。',
action:'运行 LMDI 与产业链分解',
lead:'集成三项电力经济定量诊断模型：① 基于 2020 年不变价分产业增加值与分行业用电量的标准加法 LMDI（Ang 2005）规模、结构、单耗无残差分解；② 重点工业品实物产量与行业用电增速背离自动扫描；③ 基于国家统计局非竞争型投入产出表的 16 归并部门直接与完全电耗拉动速算（区分长期完全消耗与短期边际弹性）。',
data:'国家统计局投入产出表（16归并部门），全国、南方五省区及苏浙鲁川 2020—2025 分产业不变价增加值与行业用电整编库。'},
{id:'midlong-forecast', tier:'step2', tab:'中长期多情景需求与负荷预测', type:'“十五五”至2035双口径推演', real:true,
title:'“十五五”至 2035 年全社会与统调最高负荷怎么走？新动能如何去重？',
body:'输出全国、南方五省区及苏浙鲁川 2026—2035 逐年电量与双口径最高负荷，支持一键套用表 1 温敏弹性与叠加官方五年规划目标线，固定附四类新动能基期去重对照矩阵。',
action:'推演2026—2035多情景负荷',
lead:'面向“十五五”（2030）至 2035 年规划前端宏观电力电量平衡研究：支持“全社会最大负荷”与“统调最高用电负荷”双口径一键切换（显式核算企业自备电厂与最高负荷时刻分布式光伏系数），一键联动【知识】栏表 1 各省升温 1℃ 负荷弹性与【政策】栏官方五年规划目标线同图对比；底层强制剥离 2025 基期三产/二产/居民中已包含的算力与充换电存量，页面下方固定附《四类新动能与基期行业用电去重对照矩阵表》（绿氢默认设为 2030—2035 远期可选开关）。',
data:'全国、南方五省区及苏浙鲁川 2025 基期实绩，国内 19 套五年规划台账，中长期预测对比库，表 1 分省降温采暖弹性速查表。'},
{id:'aidc-forecast', tier:'step2', tab:'中美日欧算力用电预测', type:'跨国算力推演与机构比对', real:true,
title:'2028 / 2030 / 2035 / 2040 中美日欧算力用电多少？与各国官方预测差在哪？',
body:'统一清洗通信基站与挖矿边界，按通用云/AI训练/AI推理 IT 装机、液冷 PUE 演进与电网并网兑现率推演四国算力电量与负荷，同图比对 19 套国际政府、电网与智库预测。',
action:'推演四国算力与比对机构预测',
lead:'面向中、美、日、欧四大算力核心经济体（2028 · 2030 · 2035 · 2040 四个目标水平年）：统一剥离移动基站与加密货币挖矿口径（支持欧洲泛欧/欧盟EU-27、日本财年/公历、TWh/亿千瓦时切换），按传统云、AI训练（88.5%负荷率）、AI推理（73.0%负荷率）IT装机、液冷动态 PUE 与各国电网大负荷并网兑现率逐年推演电量、占全国总用电比重及公网统调/表后自供最高负荷，并同图逐条比对国家能源局、中电联、电规总院、信通院、IEA、美国能源部 LBNL、EPRI、NERC/EIA、BNEF、日本经产省 METI、广域机关 OCCTO、欧盟 JRC、Ember/ICIS、麦肯锡等 19 套权威预测。',
data:'中美日欧 2000—2025 发用电基线，站内 9 组算力实测负荷与 LBNL/信通院 PUE 基准，19 套国内外政府/电网/智库公开报告原文。'},
{id:'load-balance', tier:'step2', tab:'实测8760h负荷持续曲线与尖峰特征', type:'8760h曲线与调节粗算对比', real:true,
title:'算力、空调与充电叠加后，晚峰爬坡与尖峰 50 小时有多大？',
body:'调用南方受端基准及 18 个国际电网全年逐时实测曲线，计算净负荷 3 小时爬坡与 LDC 尖峰前 50/300 小时规模，开展规划前端需求响应、4h 储能与气电顶峰粗略成本量级对比。',
action:'分析8760h尖峰与粗算对比',
lead:'基于南方受端基准及 18 个国际电网全年 8760 小时实测负荷曲线聚合分析持续负荷曲线（LDC）与傍晚 3 小时最大爬坡特征，并调用公开典型参数对需求响应、4h 储能与气电顶峰开展规划前端粗略成本量级对比（迎峰晚高峰光伏出力系数按 2.5%［0%—5% 区间］控制；非机组组合生产模拟，非工程投资决策依据，不含电网断面潮流约束）。',
data:'18 个国际电网 2025—2026 逐时负荷，9 组算力中心实测曲线，10 组空调与热泵采暖实测曲线，站内已核验 ELCC 与造价基准。'},
{id:'params', tier:'step2', tab:'参数对比', type:'权威基准参数检索', real:true,
title:'源荷储造价、PUE、同时率与 ELCC 权威基准区间是多少？',
body:'汇集 IEA、NREL ATB、LBNL、NERC LTRA、ENTSO-E ERAA、中电联与国家部委公开文件中的 40 项关键技术经济基准参数与站内分省实证分布，支持区间可视化横比与 CSV 导出。',
action:'检索对比技术经济参数',
lead:'整合经人工核对原文出处的 6 大类 40 项国内外权威技术经济参数（新型负荷 PUE 与同时率、源荷储调节成本、风光储水电容量可信度 ELCC、主要机构中长期需求预测增速、气象水文弹性、容量与分时电价机制）及站内分省实证观测指标，提供推荐基准值与上下限区间对比图及标准 CSV 导出。',
data:'IEA、EIA、Ember、NREL ATB、LBNL、NERC LTRA、ENTSO-E ERAA、中电联及国家发改委/能源局公开报告与政策原文。'},
{id:'fuel', tier:'classic', tab:'气煤燃料成本测算', type:'燃料与发电成本', real:true, title:'燃料涨价后，气电比煤电贵多少？', body:'用广州 LNG 到货价和进口动力煤到岸价，计算两类机组每千瓦时的燃料成本。', action:'测算燃料成本',
lead:'用广州 LNG 到货价和广州港进口动力煤到岸价，计算气电和煤电每千瓦时的燃料成本，并按广东发电量估算全年燃料成本变化。价格默认取最新观测，可切换到冲突前和年内最高水平。',
data:'广州 LNG 到货价、广州港进口动力煤到岸价（日度、周度），Ember 广东分电源发电量。'},
{id:'econ', tier:'classic', tab:'分省行业月度拉动', type:'电力与经济耦合', real:true, title:'谁在拉动粤琼黔月度用电增长？', body:'按广东、海南、贵州的分行业实际月度用电，计算各行业对当月用电增长的贡献，并与工业增加值增速对照。', action:'分解月度拉动',
lead:'用省统计局公布的分行业用电量，计算各行业对用电增长的贡献，并与同月规上工业增加值增速对照。广东、海南为月度工业与非工业用电，贵州为分产业和分行业月度用电，另有广东制造业分行业年度数据。',
data:'广东、海南月度全社会与工业用电量，贵州分产业和分行业月度用电（至2023年3月），广东制造业分行业年度用电，各省规上工业增加值同比。'},
{id:'security', tier:'classic', tab:'迎峰月度火电与保供校核', type:'保供与供需预警', real:true, title:'明年同月火电要发多少？极端高温枯水下有效容量够不够？', body:'完整保留广东月度火电利用小时平衡校核，并升级联动 11 省区 36 年 GEV 极值重现期与晚峰有效容量平衡校核。', action:'校核月度火电与迎峰容量',
lead:'完整保留现网广东月度分电源发电量与火电利用小时平衡校核，并在下方同步联动 11 省区 1991—2026 年 GEV/POT 重现期高温寒潮、送端流域枯水亏缺与晚峰光伏 0%—5% 置信出力系数的有效容量平衡校核。',
data:'广东月度用电量与分电源发电量、装机容量，14站 36 年 ERA5 极值分布拟合基准库。'}
];
const toolIds = tools.map(t => t.id);
const classicToolIds = ['fuel', 'econ', 'security'];
const groups = {
overview: {label:'总览'},
hotspot: {label:'热点研判', tabs:[
['hotspot','热点总览'],
['hotspot/daily','2026年精选动态归档'],
['hotspot/calendar','权威数据发布日历'],
['hotspot/aidc-power-2026','算力中心与用电'],
['hotspot/grid-storage-15fyp-2026','“十五五”电网与储能机制'],
['hotspot/winter-supply-2026','迎峰度冬寒潮保供'],
['hotspot/hormuz-2026','霍尔木兹海峡']
]},
data: {label:'数据体系', tabs:[
['data','目录与检索'],
['data/sources-nav','一手数据源导航'],
['econ','“电力看经济”监测'],
['demand','全球与31省用电'],
['world','各国能源与电气化'],
['atlas','分省供需地图'],
['energy','燃料供给与价格'],
['supply','保供与气象水文'],
['load','多维负荷曲线'],
['series','Wind历史序列']
]},
policy: {label:'政策与规划', tabs:[
['policy/15fyp','全国与31省“十五五”规划深度剖析'],
['policy','国家日常政策库 (2009至今)'],
['policy/cn-plans','国内五年规划台账 (19套)'],
['policy/intl-plans','国外能源电力战略规划 (42份)'],
['policy/plan-compare','跨省跨国规划目标对比']
]},
views: {label:'观点', tabs:[
['views','最新观点'],
['views/press','电力报·能源报'],
['views/broker','券商与投行'],
['views/reports','定期旗舰报告'],
['views/compare','短期与中长期预测对比']
]},
knowledge: {label:'知识专栏', tabs:[
['knowledge','知识总览与图谱检索'],
['knowledge/terms','专业名词与统计口径'],
['knowledge/mechanisms','市场与政策机制详解'],
['knowledge/tables','通用经验速查表'],
['knowledge/cases','公众号实证案例库 (250篇)']
]},
study: {label:'深度研究', tabs:[
['briefs','参阅简报与专项专报'],
['short-term','短期供需与迎峰保供专报 (11篇)'],
['trends','现状与趋势报告 (49篇)'],
['literature','文献与基准参数'],
['research','研究方法']
]},
tools: {label:'定量工具', tabs:[
['tools','工具总览 (15套)'],
['tools/model-ensemble','多模型交叉对账'],
['tools/econ-coupling','“电力—经济”双向耦合'],
['tools/leap-forecast','LEAP能源与电气化'],
['tools/lmdi-econ','LMDI与产电传导'],
['tools/green-power-carbon','电碳算与绿电协同'],
['tools/midlong-forecast','“十五五”双口径预测'],
['tools/aidc-forecast','四国算力用电预测'],
['tools/forecast','短期预测与极值保供'],
['tools/weather-norm','气象春节还原'],
['tools/flex-demand','柔性负荷与VPP调峰'],
['tools/load-balance','8760h尖峰曲线'],
['tools/params','40项核验参数'],
['tools/fuel','专题快捷测算']
]}
};
const pageGroup = {overview:'overview', hotspot:'hotspot', data:'data', econ:'data', demand:'data', world:'data', energy:'data', supply:'data', atlas:'data', load:'data', series:'data',
policy:'policy', views:'views', knowledge:'knowledge', graph:'knowledge', ontology:'knowledge', 'short-term':'study', trends:'study', literature:'study', research:'study', briefs:'study', tools:'tools'};
function contextSwitchBar(page, focus) {
let items = null;
let current = page;
let label = '子视图切换';
if (page === 'demand') {
label = '需求统计层级';
current = (typeof focus === 'string' && (focus === 'cn' || focus.startsWith('cn-'))) ? 'demand/cn' : 'demand';
items = [['demand', '全球 35 个主要经济体用电对标'], ['demand/cn', '中国全国及 31 省区全社会用电与发用平衡']];
} else if (page === 'world') {
label = '能源与电气化视角';
current = (typeof focus === 'string' && (focus === 'elec' || focus.startsWith('elec-'))) ? 'world/elec' : 'world';
items = [['world', '全球 35 国一次能源结构与发电装机'], ['world/elec', '各国终端用能电气化率与工·建·交分部门演进']];
} else if (page === 'load') {
label = '负荷实测数据集';
current = (typeof focus === 'string' && (focus === 'dc' || focus.startsWith('dc-'))) ? 'load/dc'
: (typeof focus === 'string' && (focus === 'hvac' || focus.startsWith('hvac-'))) ? 'load/hvac' : 'load';
items = [
['load', '18 个国际电网实测逐时负荷'],
['load/dc', '全球数据中心与智算负荷曲线 (9组)'],
['load/hvac', '全球空调降温与电采暖负荷曲线 (10组)']
];
} else if (page === 'graph' || page === 'ontology') {
label = '图谱与规范词表';
current = page;
items = [
['graph', '1—2 跳交互关联子图与传导路径追踪 (' + ((data().metaStats?.kgNodes) || 600) + '节点·' + ((data().metaStats?.kgEdges) || 807) + '边)'],
['ontology', '七大类标准实体词表与一期确定性映射规则']
];
} else if (page === 'econ') {
label = '电力与经济联动层级';
current = 'econ';
items = [
['econ', '全国月度固定主表 · 6类新动能频次附表 · 12类工业品对照'],
['tools/econ', '粤琼黔分行业月度用电拉动测算'],
['tools/econ-coupling', '“电力—经济”双向耦合预测与景气反演'],
['tools/lmdi-econ', '10省区 LMDI 分解与 16 部门投入产出传导'],
['briefs', '《月度电力与经济耦合简报》（白底 A4 PDF）']
];
} else if (page === 'tools' && classicToolIds.includes(focus)) {
label = '专题快捷测算器';
current = 'tools/' + focus;
items = [
['tools/fuel', '气电与煤电燃料成本价差'],
['tools/econ', '粤琼黔分行业月度用电拉动'],
['tools/security', '迎峰月度火电与有效容量保供校核'],
['tools/forecast', '跳转：短期12个月滚动预测工作台 ↗']
];
}
if (!items) return '';
return '<nav class="gov-subview-bar" aria-label="' + esc(label) + '"><span class="gov-subview-label">' + esc(label) + '：</span>' +
items.map(([href, text]) => '<a href="#' + href + '"' + (href === current ? ' aria-current="page"' : '') + '>' + esc(text) + '</a>').join('') +
'</nav>';
}
function tourSteps() {
const policy = (data().policies?.items || []).find(item => item.reviewStatus === 'reviewed');
return [
['overview','各省发电结构有何差异？选择能源类型、地区和统计期。'],
['hotspot/aidc-power-2026','全国算力用电迈向年增千亿度，“算电协同”如何化解东西部错配与高密负荷？'],
['hotspot/hormuz-2026','霍尔木兹海峡局势对我国燃料成本和电力供需有多大影响？'],
['hotspot/daily','2026 年精选动态归档（已收录 ' + (data().digest?.stats?.totalItems || data().metaStats?.digestItems || 230) + ' 条 · 覆盖 ' + (data().digest?.stats?.totalDays || data().metaStats?.digestDays || 114) + ' 天）如何按月与按主题回溯检索？'],
['demand/cn','中国全年用电首破 10 万亿千瓦时，31 省区谁在净受入、谁在净外送？对比全球 35 国与国内分省用电。'],
['world/elec','中国终端用能电气化率如何超越欧美？对比全球 35 国工业、建筑与交通电气化进程。'],
['energy/intl-brent','国际原油、欧洲 TTF 气价、日本 LNG 与动力煤价格如何变化？比较全球、中国及省区数据。'],
['load/hvac','欧美、东南亚与国内空调降温及冬季电采暖负荷曲线有何差异？查看分项实测与气温弹性。'],
['policy'+(policy ? '/'+encodeURIComponent(policy.id) : ''),'国家政策面向哪些主体、有哪些制度新表述？查看 ' + (data().policies?.stats?.reviewed || data().metaStats?.policiesReviewed || 116) + ' 份已核验政策五维研判与官方解读。'],
['views/compare','各方对用电需求、装机结构和油煤价格的预测有何异同？查阅 ' + (data().views?.stats?.totalCount || data().metaStats?.viewsTotal || 501) + ' 条机构原始引语与预测对照。'],
['trends/CHN-demand','全球与中美欧日印东盟在七大核心领域的现状与 2030/2035 中长期趋势如何？阅读 49 篇六维深度专论。'],
['knowledge','以往研究怎样分析来水、燃料和省间交换？按 10 个问题查阅。'],
['tools/weather-norm','剔除高温冷冬与春节错期后，重点省区真实内生用电增速是多少？'],
['tools/lmdi-econ','“十四五”各省用电增长来自经济规模、产业结构还是单耗变化？'],
['tools/load-balance','叠加算力、空调与充电后，晚峰 3 小时爬坡与尖峰 50 小时有多大？'],
['tools/params','国内外权威报告中的 PUE、储能造价与风光 ELCC 基准区间是多少？']
];
}
let touring = false;
let lastRoute = '';
const svg = (view,body,attributes='') => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view+'" '+attributes+'>'+body+'</svg>';
const pathFor = points => points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
function art(id) {
const schemes={
'weather-norm':['#FAF9F5','#ECE7DC','#252320'],
'lmdi-econ':['#FAF9F5','#ECE7DC','#252320'],
'load-balance':['#FAF9F5','#ECE7DC','#252320'],
'params':['#FAF9F5','#ECE7DC','#252320'],
'midlong-forecast':['#FAF9F5','#ECE7DC','#252320'],
'aidc-forecast':['#FAF9F5','#ECE7DC','#252320'],
fuel:['#FAF9F5','#ECE7DC','#252320'],
econ:['#FAF9F5','#ECE7DC','#252320'],
forecast:['#FAF9F5','#ECE7DC','#252320'],
security:['#FAF9F5','#ECE7DC','#252320']
};
const [bg,grid]=schemes[id]||schemes.forecast;
let shape='<rect width="370" height="112" fill="'+bg+'"/>';
for(let x=18;x<370;x+=24) shape+='<path d="M'+x+' 10V105" stroke="'+grid+'"/>';
for(let y=16;y<112;y+=20) shape+='<path d="M0 '+y+'H370" stroke="'+grid+'"/>';
if(id==='weather-norm') {
shape+='<path d="M18 78L52 60 86 84 120 44 154 70 188 34 222 65 256 30 290 54 324 28 352 42" fill="none" stroke="#90a8a1" stroke-width="2" stroke-dasharray="4 3"/>';
shape+='<path d="M18 72L52 66 86 68 120 58 154 56 188 49 222 50 256 43 290 42 324 37 352 35" fill="none" stroke="#5E948B" stroke-width="3"/>';
[42,120,188,256,324].forEach((x,i)=>{const h=[14,-16,22,18,-12][i];shape+='<rect x="'+(x-5)+'" y="'+(h>0?94-h:94)+'" width="10" height="'+Math.abs(h)+'" fill="'+(h>0?'#C96442':'#5E948B')+'" opacity=".8"/>';});
} else if(id==='lmdi-econ') {
const steps=[[24,38,54,'#2A2824'],[84,22,16,'#C96442'],[144,16,8,'#C96442'],[204,16,12,'#2e7d9b'],[264,20,8,'#C96442'],[320,20,72,'#2A2824']];
steps.forEach(([x,y,h,c])=>{shape+='<rect x="'+x+'" y="'+y+'" width="28" height="'+h+'" rx="2" fill="'+c+'"/>';});
} else if(id==='load-balance') {
shape+='<rect x="210" y="14" width="54" height="84" fill="#C96442" opacity=".12"/>';
shape+='<path d="M16 82C58 84 94 56 142 52S188 76 216 68 252 24 274 22 318 46 352 66" fill="none" stroke="#5E948B" stroke-width="3"/>';
shape+='<path d="M16 78C58 80 94 46 142 36S196 38 232 34 274 20 292 22 326 48 352 64" fill="none" stroke="#C96442" stroke-width="2" stroke-dasharray="4 3"/>';
} else if(id==='params') {
[[26,75,185,120],[48,110,255,172],[70,60,210,145],[92,135,315,228]].forEach(([y,x1,x2,xm])=>{
shape+='<rect x="24" y="'+(y-3)+'" width="320" height="6" rx="3" fill="#d5dfe8"/><rect x="'+x1+'" y="'+(y-3)+'" width="'+(x2-x1)+'" height="6" rx="3" fill="#5E948B"/><circle cx="'+xm+'" cy="'+y+'" r="5" fill="#2A2824" stroke="#fff" stroke-width="1.6"/>';
});
} else if(id==='fuel') {
const gas=[44,45,44,47,70,84,80,76,70,66,68,69,67], coal=[27,28,27,28,31,33,32,32,33,32,31,32,32];
gas.forEach((h,i)=>{shape+='<rect x="'+(22+i*26)+'" y="'+(100-h)+'" width="9" height="'+h+'" rx="1.5" fill="'+(i>3?'#C96442':'#E5C3AC')+'"/><rect x="'+(32+i*26)+'" y="'+(100-coal[i])+'" width="9" height="'+coal[i]+'" rx="1.5" fill="#7FA69E"/>';});
shape+='<path d="M117 10V105" stroke="#8a6a3a" stroke-dasharray="3 4"/>';
} else if(id==='econ') {
const bar=[22,28,24,36,31,42,37,49,58,55,69,66,77];
bar.forEach((h,i)=>{shape+='<rect x="'+(25+i*23)+'" y="'+(95-h)+'" width="12" height="'+h+'" rx="2" fill="'+(i>8?'#5E948B':'#C8DBD6')+'"/>'});
shape+='<path d="M18 76L53 72 78 77 104 62 130 64 153 52 178 59 199 45 228 51 255 33 276 39 302 27 337 18" fill="none" stroke="#2A2824" stroke-width="3" stroke-linecap="round"/><circle cx="337" cy="18" r="4" fill="#dbefc7" stroke="#2A2824" stroke-width="2"/>';
} else if(id==='aidc-forecast'){
[[45,66,34,'#5E948B'],[125,52,48,'#2A2824'],[205,74,26,'#5E948B'],[285,84,16,'#C96442']].forEach(([x,y,h,c])=>{
shape+='<rect x="'+x+'" y="'+y+'" width="22" height="'+h+'" rx="2" fill="'+c+'" opacity=".85"/><rect x="'+(x+25)+'" y="'+(y-18)+'" width="22" height="'+(h+18)+'" rx="2" fill="'+c+'"/>';
});
[[68,44],[148,28],[228,54],[308,64]].forEach(([cx,cy])=>{shape+='<polygon points="'+cx+','+(cy-5)+' '+(cx+5)+','+cy+' '+cx+','+(cy+5)+' '+(cx-5)+','+cy+'" fill="#C96442" stroke="#fff" stroke-width="1.2"/>';});
} else if(id==='midlong-forecast'){
shape+='<polygon points="30,86 185,54 345,18 345,62 185,76 30,88" fill="#5E948B" opacity=".15"/>';
shape+='<path d="M30 86L108 73 185 58 265 42 345 26" fill="none" stroke="#2A2824" stroke-width="3"/>';
shape+='<path d="M30 92L108 81 185 68 265 55 345 41" fill="none" stroke="#5E948B" stroke-width="2.4" stroke-dasharray="5 3"/>';
shape+='<path d="M30 86L185 56 345 28" fill="none" stroke="#C96442" stroke-width="2" stroke-dasharray="3 3"/>';
} else if(id==='econ-coupling'){
shape+='<rect x="34" y="34" width="76" height="46" rx="8" fill="#FFF" stroke="#2A2824" stroke-width="2"/><text x="72" y="61" text-anchor="middle" font-size="13" font-weight="700" fill="#2A2824">GDP·产业</text>';
shape+='<rect x="258" y="34" width="78" height="46" rx="8" fill="#FFF" stroke="#0D6E5E" stroke-width="2"/><text x="297" y="61" text-anchor="middle" font-size="13" font-weight="700" fill="#0D6E5E">电力·保供</text>';
shape+='<path d="M120 44C162 20 206 20 248 44" fill="none" stroke="#0D6E5E" stroke-width="2.6"/><polygon points="250,45 240,45 245,36" fill="#0D6E5E"/>';
shape+='<path d="M248 70C206 94 162 94 120 70" fill="none" stroke="#C96442" stroke-width="2.6" stroke-dasharray="5 3"/><polygon points="118,69 128,69 123,78" fill="#C96442"/>';
} else if(id==='leap-forecast'){
[[28,22,'#0D6E5E',44],[28,44,'#2E5E7D',30],[28,66,'#C96442',20],[28,88,'#8A6A3A',14]].forEach(([x,y,c,w])=>{
shape+='<circle cx="'+x+'" cy="'+y+'" r="4.5" fill="'+c+'"/><path d="M34 '+y+'C82 '+y+' 98 56 138 56" fill="none" stroke="'+c+'" stroke-width="1.8"/>';
});
[[162,74,34,26,14],[222,62,44,24,14],[282,46,56,22,12]].forEach(([x,y0,eH,fH,gH])=>{
shape+='<rect x="'+x+'" y="'+(96-eH)+'" width="34" height="'+eH+'" fill="#0D6E5E" rx="1.5"/><rect x="'+x+'" y="'+(96-eH-fH)+'" width="34" height="'+fH+'" fill="#3D3A35" opacity=".78"/><rect x="'+x+'" y="'+(96-eH-fH-gH)+'" width="34" height="'+gH+'" fill="#C96442" opacity=".82"/>';
});
} else if(id==='flex-demand'){
shape+='<path d="M20 84C68 82 104 44 148 56S196 82 224 66 258 18 282 18 322 52 352 74" fill="none" stroke="#C96442" stroke-width="2.4" stroke-dasharray="4 3"/>';
shape+='<path d="M20 78C68 74 104 36 148 44S196 66 224 56 258 38 282 38 322 56 352 72" fill="none" stroke="#0D6E5E" stroke-width="3"/>';
shape+='<path d="M282 21V36" stroke="#2A2824" stroke-width="2"/><polygon points="282,38 278,31 286,31" fill="#2A2824"/>';
} else if(id==='green-power-carbon'){
shape+='<circle cx="88" cy="56" r="28" fill="#FFF" stroke="#2E5E7D" stroke-width="2.2"/><path d="M88 28A28 28 0 0 1 114 66L88 56Z" fill="#5E948B" opacity=".75"/>';
shape+='<path d="M128 56H226" stroke="#0D6E5E" stroke-width="2.5" stroke-dasharray="5 3"/><polygon points="230,56 221,51 221,61" fill="#0D6E5E"/>';
shape+='<circle cx="276" cy="56" r="28" fill="#FFF" stroke="#0D6E5E" stroke-width="2.4"/><path d="M276 28A28 28 0 1 1 250 44L276 56Z" fill="#0D6E5E" opacity=".82"/>';
} else if(id==='model-ensemble'){
shape+='<polygon points="28,88 186,44 344,18 344,58 186,74 28,90" fill="#5E948B" opacity=".18"/>';
shape+='<path d="M28 88L134 68 240 44 344 20" fill="none" stroke="#2E5E7D" stroke-width="1.8" stroke-dasharray="4 3"/>';
shape+='<path d="M28 88L134 76 240 60 344 54" fill="none" stroke="#8A6A3A" stroke-width="1.8" stroke-dasharray="4 3"/>';
shape+='<path d="M28 88L134 72 240 52 344 36" fill="none" stroke="#2A2824" stroke-width="3.2"/>';
[[134,72],[240,52],[344,36]].forEach(([cx,cy])=>{shape+='<circle cx="'+cx+'" cy="'+cy+'" r="4" fill="#C96442" stroke="#FFF" stroke-width="1.5"/>';});
} else if(id==='forecast'){
shape+='<path d="M163 58C200 48 212 54 236 42S295 35 348 12L348 69C306 73 281 71 243 72S194 65 163 58Z" fill="#D8E6E2"/><path d="M163 58C200 49 215 59 243 49S304 45 348 29L348 55C305 60 280 57 243 63S193 63 163 58Z" fill="#9EC2BA"/><path d="M15 84C29 80 36 83 49 74S72 65 80 70 92 81 110 66 129 54 139 58 150 65 163 58" fill="none" stroke="#2A2824" stroke-width="3"/><path d="M163 58C197 51 211 61 240 54S301 52 347 39" fill="none" stroke="#2A2824" stroke-width="2.7" stroke-dasharray="5 5"/><path d="M163 12V97" stroke="#718f84" stroke-dasharray="3 4"/><circle cx="163" cy="58" r="4" fill="#e9f5e5" stroke="#2A2824" stroke-width="2"/>';
} else {
const colors=['#d8e1ca','#bbcda6','#a4b88d','#e0c585','#ce9d58','#b8713b'];
for(let row=0;row<5;row++)for(let col=0;col<23;col++){
let level=Math.max(0,Math.round(2.5+2.35*Math.cos((col-17+row*.5)/3.05)-row*.32));
shape+='<rect x="'+(15+col*15)+'" y="'+(14+row*16)+'" rx="1.6" width="12" height="12" fill="'+colors[Math.min(5,level)]+'"/>'; }
shape+='<rect x="245" y="9.5" width="58" height="86" rx="4" fill="none" stroke="#7e6039" stroke-width="1.4" stroke-dasharray="3 3"/>';
}
return svg('0 0 370 112',shape,'class="feature-art" preserveAspectRatio="xMidYMid slice" aria-hidden="true"');
}
const badge = real => '<span class="pg-badge '+(real?'is-real':'is-demo')+'">'+(real?'实测数据':'合成示例')+'</span>';
const toolCard = t => '<a class="feature" href="#tools/'+t.id+'">'+art(t.id)+'<div class="feature-main"><div class="type">'+t.type+badge(t.real)+'</div><h3>'+t.title+'</h3><p>'+t.body+'</p><div class="feature-foot">'+t.action+'<span class="arrow-icon" aria-hidden="true">↗</span></div></div></a>';
const gross = [58,55,53,52,53,57,65,77,84,88,90,92,91,90,93,96,94,93,98,100,97,90,78,66];
const solar = [0,0,0,0,0,0,1,4,9,17,26,34,39,38,32,24,15,7,2,0,0,0,0,0];
const solarCase='<section class="tool-extra"><h2>附：午间光伏与晚峰净负荷</h2><p>典型日总负荷扣除光伏出力后得到净负荷。光伏越强，午间净负荷越低，傍晚光伏退出后净负荷爬坡越陡。本例为合成数据。</p><div class="hero-panel"><div class="panel-head"><div><div class="graphic-label"><i></i>合成算例</div><h2>午间光伏与晚峰负荷</h2></div><select id="solar-preset" aria-label="选择光伏出力情景"><option value="1">基准光伏</option><option value="1.3">光伏偏强</option><option value=".55">光伏偏弱</option></select></div><div class="plot-key chart-ranges"><span><i class="swatch" style="background:#c5df8b"></i>总负荷</span><span><i class="swatch" style="background:#71d8c1"></i>净负荷（扣除光伏）</span></div><div id="hero-plot"></div><div class="panel-end"><span id="hero-note" aria-live="polite"></span><span>当日最高总负荷＝100</span></div></div></section>';
function drawHero() {
const factor = Number(document.querySelector('#solar-preset').value);
const net = gross.map((v,i)=>v-solar[i]*factor);
const xs=i=>36+i*478/23, ys=v=>146-(v-32)*1.65;
const demand=gross.map((v,i)=>[xs(i),ys(v)]), balance=net.map((v,i)=>[xs(i),ys(v)]);
const positions=[0,4,8,12,16,20,23], labels=[40,60,80,100];
const gridY=labels.map(n=>'<path d="M36 '+ys(n)+'H514" stroke="#43665c" stroke-dasharray="2 4"/><text x="28" y="'+(ys(n)+4)+'" text-anchor="end">'+n+'</text>').join('');
const gridX=positions.map(h=>'<text x="'+xs(h)+'" y="159" text-anchor="middle">'+String(h).padStart(2,'0')+'</text>').join('');
const highlight='<rect x="'+xs(10.9)+'" y="18" width="'+(xs(15.6)-xs(10.9))+'" height="117" fill="#b4dda1" opacity=".045"/>';
const curves='<path d="'+pathFor(demand)+' '+pathFor([...balance].reverse()).replace(/^M/,'L')+' Z" fill="#a6d68e" fill-opacity=".16"/><path d="'+pathFor(demand)+'" fill="none" stroke="#c5df8b" stroke-width="2.8" stroke-linejoin="round"/><path d="'+pathFor(balance)+'" fill="none" stroke="#71d8c1" stroke-width="2.8" stroke-linejoin="round"/>';
const index=13;
const annotation='<circle cx="'+xs(index)+'" cy="'+ys(net[index])+'" r="4" fill="#1c4b42" stroke="#71d8c1" stroke-width="2"/><circle cx="'+xs(19)+'" cy="'+ys(100)+'" r="4" fill="#294a3e" stroke="#d4e8a4" stroke-width="2"/>';
document.querySelector('#hero-plot').innerHTML=svg('0 0 540 166','<title>典型日总负荷与扣除光伏后的净负荷指数，峰值100</title><g fill="#c0d4c7" font-family="Segoe UI, sans-serif" font-size="11">'+highlight+gridY+gridX+'</g>'+curves+annotation,'class="hero-plot" role="img"');
const change=100-net[index];
document.querySelector('#hero-note').innerHTML='13时至19时，净负荷指数上升 <b>'+change.toFixed(1)+'</b> 点';
}
function periodLabel(p) {
p = String(p);
if (/^\d{4}-\d{2}-\d{2}$/.test(p)) { const d = Number(p.slice(8)); return Number(p.slice(5,7))+'月'+(d<=10?'上旬':d<=20?'中旬':'下旬'); }
if (/^\d{4}-\d{2}$/.test(p)) return Number(p.slice(5))+'月';
return p+'年';
}
const dateLabel = d => /^\d{4}-\d{2}-\d{2}/.test(d) ? Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日' : d;
function perUnit(value, unit) {
const n = fmt(value, Math.abs(value) >= 1000 ? 0 : 1), m = /^(.+?)\/(.+)$/.exec(unit || '');
return m ? '每'+m[2]+n+m[1] : n+(unit || '');
}
function change(s, label) {
const pts = (s.points || []).filter(p => Number.isFinite(p.value)), b = pts.at(-1), a = pts.at(-2);
if (!b) return '';
let t = periodLabel(b.period)+label+'为'+perUnit(b.value, s.unit);
if (a && a.value) {
const r = (b.value/a.value-1)*100;
t += Math.abs(r) < .05 ? '，与'+periodLabel(a.period)+'持平' : '，比'+periodLabel(a.period)+(r>0?'上升':'下降')+fmt(Math.abs(r))+'%';
}
return t;
}
function priceLead() {
const parts = [['intl-brent','布伦特原油现货月均价'],['cn-price-lng','全国液化天然气流通价']].map(([id,label]) => { const s = byId(id); return s ? change(s,label) : ''; }).filter(Boolean);
return parts.length ? esc(parts.join('；'))+'。' : '';
}
function mast(o) {
const facts = (o.facts || []).map(([l,v,u]) => '<div><dt>'+esc(l)+'</dt><dd>'+v+(u?'<small>'+esc(u)+'</small>':'')+'</dd></div>').join('');
return '<header class="pg-mast"><div class="pg-copy"><div class="pg-kicker">'+esc(o.kicker)+(o.badge?badge(o.badge==='real'):'')+'</div><h1>'+esc(o.title)+'</h1><p class="pg-lead">'+(o.lead || '')+'</p></div>'+(facts?'<dl class="pg-facts">'+facts+'</dl>':'')+'</header>';
}
function setText(selector, value) { const el = main.querySelector(selector); if (el) el.textContent = value; }
async function atlasLead() {
try {
const response = await fetch('./assets/public-data/generation.json');
if (!response.ok) return;
const monthly = (await response.json()).frequencies.monthly;
const i = monthly.periods.length-1, last = monthly.periods[i];
const j = monthly.periods.indexOf((Number(last.slice(0,4))-1)+last.slice(4));
const metric = name => monthly.metrics[name] || {};
let total=0, renew=0, now=0, before=0, count=0;
for (const [code, values] of Object.entries(metric('total'))) {
if (!Number.isFinite(values[i])) continue;
count++; total += values[i];
renew += (metric('wind')[code]?.[i] || 0) + (metric('solar')[code]?.[i] || 0);
if (j >= 0 && Number.isFinite(values[j])) { now += values[i]; before += values[j]; }
}
if (!count) return;
const yoy = before ? (now/before-1)*100 : NaN;
setText('[data-lead]', last.slice(0,4)+'年'+Number(last.slice(5))+'月，'+count+' 个省级地区总发电量合计 '+fmt(total,0)+' 亿千瓦时'+
(Number.isFinite(yoy)?'，同比'+(yoy>=0?'增长':'下降')+fmt(Math.abs(yoy))+'%':'')+'；风电和太阳能发电量合计占 '+fmt(renew/total*100)+'%。');
} catch { /* Keep static wording when offline */ }
}
async function seriesFacts() {
try {
const table = await window.LabSeriesBrowser.catalog();
setText('[data-fact="count"]', fmt(table.seriesCount, 0));
setText('[data-fact="obs"]', fmt(table.observationCount/10000, 1)+'万');
} catch { /* Keep static rounded counts when unavailable */ }
}
function toolIndex(mount) {
const coupling = tools.filter(t => t.tier === 'coupling');
const core = tools.filter(t => t.tier === 'step2');
const classic = tools.filter(t => t.tier === 'classic');
const busEntries = Object.values(window.LabToolBus ? window.LabToolBus.all() : {});
const busPills = busEntries.length
? busEntries.map(b => '<span style="display:inline-flex;align-items:center;padding:0.2rem 0.55rem;border-radius:999px;background:#EFF7F4;border:1px solid #B9D8CE;color:#0D5C52;font-size:0.78rem;font-weight:600">已缓存：' + esc(b.label || b.toolId || '实时结果') + '</span>').join('')
: '<span style="font-size:0.8rem;color:#6E685F">当前尚未写入跨工具自定义状态（打开任意工具调节滑块后，结果自动进入内存态总线供下游工作台一键拉取）</span>';
mount.innerHTML =
'<section class="s2-card" style="background:#FAF9F5;border-color:#E5DFD3;margin-bottom:1.5rem;padding:1.1rem 1.25rem">' +
'<div style="display:flex;justify-content:space-between;align-items:baseline;flex-wrap:wrap;gap:0.5rem;margin-bottom:0.6rem">' +
'<h3 style="margin:0;font-size:1.02rem;color:#1F1E1B">十五套定量工作台五阶协同流水线（浏览器内存态零留存联动 · LabToolBus）</h3>' +
'<a href="#tools/model-ensemble" style="font-size:0.84rem;font-weight:700;color:#C96442;text-decoration:none">直接进入多模型交叉对账总控台 →</a>' +
'</div>' +
'<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(175px,1fr));gap:0.6rem;margin-bottom:0.65rem">' +
'<a href="#tools/weather-norm" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #E5DFD3;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#C96442;font-weight:700;display:block">① 历史还原与短期极值</small><strong style="font-size:0.86rem">气象春节还原 · 12月滚动预测</strong></a>' +
'<a href="#tools/econ-coupling" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #E5DFD3;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#0D6E5E;font-weight:700;display:block">② 宏观产电双向耦合</small><strong style="font-size:0.86rem">“电力—经济”预测与景气反演</strong></a>' +
'<a href="#tools/leap-forecast" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #E5DFD3;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#2E5E7D;font-weight:700;display:block">③ 自下而上终端能流</small><strong style="font-size:0.86rem">LEAP部门电气化 · 四国算力</strong></a>' +
'<a href="#tools/flex-demand" style="padding:0.55rem 0.7rem;background:#FFF;border:1px solid #E5DFD3;border-radius:7px;text-decoration:none;color:#1F1E1B"><small style="color:#8A6A3A;font-weight:700;display:block">④ 负荷特性与产业电碳</small><strong style="font-size:0.86rem">柔性VPP削峰 · 31省电碳算</strong></a>' +
'<a href="#tools/model-ensemble" style="padding:0.55rem 0.7rem;background:#1F1E1B;border:1px solid #1F1E1B;border-radius:7px;text-decoration:none;color:#FFF"><small style="color:#E8B99B;font-weight:700;display:block">⑤ 多范式集成对账</small><strong style="font-size:0.86rem;color:#FFF">三大模型×五年规划总控对账</strong></a>' +
'</div>' +
'<div style="display:flex;flex-wrap:wrap;gap:0.45rem;align-items:center">' + busPills + '</div>' +
'</section>' +
'<h2 class="s2-section-heading" style="margin-top:0">一、“电力—经济”双向耦合、LEAP 终端能流、柔性调峰与多模型对账套件（5 套）<small>打通自上而下宏观产电弹性、自下而上 LEAP 工建交算能流树、需求侧可靠削峰、31 省电碳算比选与跨模型总控对账</small></h2>' +
'<div class="feature-grid feature-grid-3">'+coupling.map(toolCard).join('')+'</div>' +
'<h2 class="s2-section-heading">二、双尺度需求预测、跨国算力推演与核心回测工作台（7 套）<small>35+年 ERA5 极值分布拟合（GEV/POT 附 95% 置信区间）、分省如实滚动回测、“十五五”至 2035 双口径负荷与新动能去重</small></h2>' +
'<div class="feature-grid feature-grid-3">'+core.map(toolCard).join('')+'</div>' +
'<h2 class="s2-section-heading">三、专题快捷测算器（3 套）<small>气煤边际燃料成本价差、粤琼黔分行业月度用电拉动与广东月度火电电量平衡校核</small></h2>' +
'<div class="feature-grid feature-grid-3">'+classic.map(toolCard).join('')+'</div>';
}
const views = {
data(focus) {
if (focus === 'sources-nav') {
const sCnt = String(data().metaStats?.primarySourceSites || 84);
return {kicker:'数据体系 · 官方一手数据源导航', title:'国内外 '+sCnt+' 个权威一手数据源网站分类导航', badge:'real',
lead:'按日常取数场景分类梳理国家统计局、国家能源局、发改委、海关、水文气象部门、中电联、规划总院、各大电力交易中心与绿证平台，以及 IEA、Ember、Energy Institute、北美八大电网、欧洲 ENTSO-E 与各国输电运营商、日韩印澳东南亚官方统计门户共 '+sCnt+' 个一手官方网站（100% 排除二次转载门户），逐站附核心数据清单与统计口径提示。',
facts:[['官方一手源',sCnt,'个'],['国内 / 国际','42·42','个'],['业务分类','8','大类']],
run:m => window.LabBatch1Hub.renderPrimarySourcesNav(m)};
}
if (focus) return {kicker:'数据体系', title:'统计数据表',
lead:'按指标和时期查阅站内整理的统计序列，保留每期原表链接，可下载原始 CSV。',
run:m => window.LabResources.dataset(m, focus)};
return {kicker:'数据体系', title:'全站数据目录与统一检索',
lead:'一处检索站内的全球 35 个主要经济体与国内 31 省区用电需求、全球能源与电气化率、燃料量价、分省发电、国际电网与数据中心/空调采暖负荷曲线、Wind 历史序列、研究专题数值及 501 条机构/券商量化观点；下方列出站内全部数据集及出处。',
facts:[['数据板块','15','类'],['全球/分省','35国·31省']],
run:m => window.LabDataHub.render(m)};
},
econ() {
const ms = data().metaStats || {};
const pCnt = String(ms.econProducts || 12);
const eCnt = String(ms.econEmergingSubsectors || 6);
const latestYm = String(ms.monthlyBriefLatestMonth || '2026-10');
return {kicker:'数据体系 · “电力看经济”高频监测专区', title:'宏观经济、重点工业品实物产量与分行业用电高频耦合监测', badge:'real',
lead:'在站内粤琼黔分行业月度拉动与 10 省区 LMDI 工具基础上按真实公开统计粒度分层建设：① 月度固定主表逐期跟踪三次产业、四大高载能与高技术及装备制造业用电增速与拉动百分点，配同月 ERA5 冷暖度日数与流域降水标注；② 单列 '+eCnt+' 类新动能多频次观察附表（区分统计局“三新”工业口径与外贸“新三样”口径，未公开期次一律如实标“未发布”严禁插值）；③ 对照国家统计局 '+pCnt+' 类重点工业品官方同口径可比同比增速（支持 1—2 月合并对齐、社零出口配 PPI 量价参照，并固定提示鲁苏浙冀粤分布式光伏与鲁疆蒙桂滇自备电厂对电网表观售电量的影响）。',
facts:[['工业品/新动能',pCnt+'·'+eCnt,'项'],['最新对账期',latestYm],['缺失期次纪律','未发布零插值']],
run:m => window.LabBatch4Econ.renderEconMonitor(m)};
},
demand(focus) {
if (typeof focus === 'string' && (focus === 'cn' || focus.startsWith('cn-'))) {
return {kicker:'数据体系 · 国内分省用电', title:'中国全国及 31 省区全社会用电量与发用电平衡',
lead:'融合国家能源局（2025年全国全社会用电量 103,682 亿千瓦时首破 10 万亿大关，2026年 1—10 月累计 89,442 亿千瓦时）、中电联供需报告、各省统计公报与 Power-Lab 2006—2023 年 214 期分省月度全序列（广东、海南延伸至 2026 年 10 月），系统呈现一二三产与居民消费结构、31 省区“西电东送·北电南供”发用电差额、人均用电量及“十四五”增速格局。',
facts:[['覆盖省区','31','个'],['年度序列','2007–2025'],['最新高频至','2026-10']],
run:m => window.ElectricityDemand.render(m, focus)};
}
return {kicker:'数据体系 · 全球与31省用电', title:'全球主要国家与国内各省区用电需求全景',
lead:'整合 Ember 全球电力年度/月度需求数据库（2000—2026-11）、OWID/Energy Institute 人均用电与跨境净输入序列、美国 EIA 与欧盟 Eurostat 终端分部门售电表，以及中国国家能源局与 31 个省级行政区全社会用电量，支持全球 35 个主要经济体与国内 31 省区一键切换对标。',
facts:[['全球经济体','35','个'],['国内省区','31','个'],['月度追踪至','2026-11']],
run:m => window.ElectricityDemand.render(m, focus)};
},
world(focus) {
if (typeof focus === 'string' && (focus === 'elec' || focus.startsWith('elec-'))) {
return {kicker:'数据体系 · 各国电气化率', title:'全球主要国家电气化率与分部门演进',
lead:'融合 IEA/Enerdata 全球终端能源平衡表（2000—2025）、中电联《中国电气化年度发展报告 2026》（中国 2025 年终端用能电气化率达 29.5%，超越欧美主要经济体）、欧盟 Eurostat/Ember 分部门电气化库与美国 EIA 终端能源表，系统横比全球 35 个主要经济体的终端电气化率、工业/建筑/交通三大部门电气化水平、清洁终端电气化率及 2015—2026 新车电动化渗透率。',
facts:[['覆盖经济体','35','个'],['时间跨度','2000–2026'],['终端部门','工·建·交']],
run:m => window.WorldEnergy.render(m, focus)};
}
return {kicker:'数据体系 · 各国能源与电气化', title:'全球主要国家能源与电力全景',
lead:'融合 Energy Institute《世界能源统计年鉴 2026》（OWID 新版目录）与 Ember 全球电力月度/年度数据库，系统跟踪亚太、东南亚（新、马、泰、印尼、越、菲）、北美、欧洲、中东欧亚与新兴市场共 31 个主要国家及全球、G20、欧盟、东盟 4 大基准的一次能源消费结构、煤油气自给率、电力装机容量（GW）、发电结构（TWh）及 2026 年最新月度电力动态。',
facts:[['国家与基准','35','个'],['年度跨度','2010–2025'],['月度电力至','2026-11']],
run:m => window.WorldEnergy.render(m, focus)};
},
energy(focus) {
const synced = [data().energy, data().provinces].map(d => d?.sync?.lastSuccess || d?.asOf || '').filter(Boolean).sort().at(-1) || '';
return {kicker:'数据体系 · 燃料供给与价格', title:'一次能源供给与价格',
lead:priceLead()+'本页收录全球及主要资源国（美、俄、沙、澳、印、印尼、加、挪、卡等）、中国和南方五省区共 '+allSeries().length+' 组煤油气产量与国际基准价格序列，每天 05:30 自动检查更新。另可前往 <a href="#supply/coal-lng">保供与气象水文专区 ↗</a> 查看电煤库存可用天数、秦广海运运价、广东三大接收站 LNG 挂牌价与冷暖度日数联动监测。',
facts:[['指标序列',allSeries().length,'组'],['最近同步',esc(synced.slice(5,10) || '—')]],
run:m => { let id; try { id = decodeURIComponent(focus || ''); } catch { id = ''; } window.LabIntel.render(m,'energy',id); }};
},
supply(focus) {
return {kicker:'数据体系 · 保供与气象水文', title:'气象水文度日数、燃料库存运价与南方五省电经监测', badge:'real',
lead:'每日 06:40 自动衔接 Open-Meteo ERA5 十年期历史定版（2017—至今）、近期实况与未来 14 天预报，计算 10 大负荷中心冷暖度日数（CDD/HDD）及澜沧江、金沙江、红水河、乌江四大水电流域降水距平；同步盘活站内 180 条存量序列中的电煤日耗与库存可用天数、秦广线海运运价、供粤三大接收站 LNG 挂牌价、南方五省区经济与分电源实绩，并附 12 组常用统计口径说明。',
facts:[['气象与流域站','14','个'],['存量联动序列','180','项'],['口径对照','12','组']],
run:m => window.LabSupplyMonitor.render(m, focus)};
},
literature(focus) {
return {kicker:'深度研究 · 文献与基准参数', title:'学术文献题录跟踪与关键技术经济参数库',
lead:'每周自动跟踪 OpenAlex、Crossref 国内外核心电力与能源经济期刊及 arXiv（eess.SY）最新论文题录摘要，并定期归集 IEA、EIA、Ember、NREL ATB、LBNL、NERC LTRA、ENTSO-E ERAA 与国内权威机构公开报告附表；收录经核对公开报告与政策原文的 6 大类 36 项技术经济基准参数表及 data/ingest 准入红线规范。另可前往 <a href="#tools/params">定量工具 · 技术经济参数对比 ↗</a> 执行区间可视化横比与导出。',
facts:[['期刊与权威报告','10+','套'],['已核录基准参数','36','项'],['更新机制','待审把关']],
run:m => window.LabLiteratureHub.renderLiterature(m, focus)};
},
'short-term'(focus) {
const ms = data().metaStats || {};
const stCnt = String(ms.shortTermReports || 11);
return {kicker:'深度研究 · 短期供需与迎峰保供跟踪专报', title:'国内外重点区域短期电力供需形势与迎峰保供跟踪专报（'+stCnt+' 篇）', badge:'real',
lead:'与 49 篇中长期（2030/2035/2060）趋势专论严格分层：国内设 9 篇高频保供专报（全国总体、南方区域总体、粤桂滇黔琼五省区，以及主要矛盾截然不同的华东受端［外来电落地与无光晚峰顶峰］与华北/西北送端［跨区直流外送、供热期“以热定电”调峰刚性与午间消纳受阻］独立成篇）；国外贴合官方月度统计普遍滞后 1—2 个月的客观频次，设 2 篇国际重点电网季度专报（欧美电网冬季充裕度、日印及东南亚电网季度供需），均支持一键导出白底 A4 PDF。',
facts:[['国内高频专报','9','篇'],['国际季度专报','2','篇'],['受端/送端拆分','华东·西北']],
run:m => window.LabBatch5ShortTerm.renderShortTermReports(m, focus)};
},
trends(focus) {
return {kicker:'深度研究 · 现状与趋势专论', title:'全球及主要国家分领域现状与趋势六维深度专论', badge:'real',
lead:'依托全站实测数据库、权威旗舰报告与定量回测底座，采用统计锚点预计算锁定与图谱实体数值校验机制，完整覆盖全球、中国（含南方五省区）、美国、欧盟、日本、印度、东盟十国 7 大代表性对象在能源发展、电力需求、电源建设、能源电力规划、经济产业发展、需求预测专题比较、新兴业态与市场机制 7 大领域的 49 篇六维深度专论（篇均 2,360+ 字）与 6 套可导出高清白底交互图表，并与 #views 原始观点引语严格区分。',
facts:[['六维专论矩阵','7×7','篇'],['篇均深度篇幅','2,360+','字'],['白底导出图表','6','套']],
run:m => window.LabDomainTrends.render(m, focus)};
},
knowledge(focus) {
const ms = data().metaStats || {};
const tCnt = String(ms.knowledgeTerms || 30);
const mCnt = String(ms.knowledgeMechanisms || 15);
const tbCnt = String(ms.knowledgeTables || 3);
const cCnt = String(window.LabKnowledgeSources?.items?.length || ms.knowledgeCases || 250);
const nCnt = String(ms.kgNodes || 600);
const eCnt = String(ms.kgEdges || 807);
if (typeof focus === 'string' && (focus === 'terms' || focus.startsWith('terms-'))) {
const preTheme = focus === 'terms' ? '' : focus.slice(6);
return {kicker:'知识专栏 · 专业名词与统计口径', title:'能源电力供需高频专业名词与统计口径辨析（首批 '+tCnt+' 项）', badge:'real',
lead:'聚焦每周撰写供需月报、迎峰保供专报与“十五五”规划对标最易混淆的高频专业概念，按供需分析六大主题系统梳理核算公式、权威统计归口、常见误用偏差量级与实操准则，并逐条挂载知识图谱规范实体编码。',
facts:[['首批核心词条',tCnt,'项'],['供需主题边界','6','大类'],['图谱实体挂载','100','%']],
run:m => window.LabBatch1Hub.renderKnowledgeTerms(m, preTheme)};
}
if (typeof focus === 'string' && (focus === 'mechanisms' || focus.startsWith('mechanisms-'))) {
const preFilter = focus === 'mechanisms' ? '' : focus.slice(11);
return {kicker:'知识专栏 · 人工核准制度卡片', title:'核心市场、价格与绿证核算机制详解（首批 '+mCnt+' 项）', badge:'real',
lead:'逐条对照国家发展改革委、国家能源局正式印发原文核准定稿，覆盖天然气上下游价格联动、电煤长协双轨、全国统一电力市场“1+N”、省间现货、南方区域现货、136号文新能源全面入市（2025年6月1日划断）、煤电抽蓄容量电价、绿证全覆盖（存量水电无偿划转边界）及非化石能源消费跨省抵扣机制。',
facts:[['已核准机制卡',mCnt,'张'],['必填核验要素','3','项/卡'],['周三新规巡检','只提醒不改写']],
run:m => window.LabBatch1Hub.renderKnowledgeMechanisms(m, preFilter)};
}
if (typeof focus === 'string' && (focus === 'tables' || focus.startsWith('tables-'))) {
const preTbl = focus === 'tables' ? '' : focus.slice(7);
return {kicker:'知识专栏 · 逐格一手溯源经验表', title:'能源电力供需通用经验结论速查表（首批 '+tbCnt+' 张高频表）', badge:'real',
lead:'先行整编日常使用频次最高的 3 张通用经验表：表 1（全国及 27 个重点省级电网夏峰降温、冬峰采暖占比与 1℃ 气温弹性）、表 2（电煤与现货 LNG 价格波动向发电成本及现货分时电价传导系数）、表 8（春节假期不同产业结构省份负荷回落深度与元宵复工规律）。严格执行一手出处链接绑定，暂无公开一手披露的单元格一律如实标“待核”。',
facts:[['先行上线核心表',tbCnt,'张'],['一手溯源单元格','67','格'],['如实标待核格','90','格']],
run:m => window.LabBatch1Hub.renderEmpiricalTables(m, preTbl)};
}
return {kicker:'知识专栏 · 知识图谱控边界', title:'能源电力供需知识专栏总览与图谱关联检索', badge:'real',
lead:'围绕能源电力供需分析六大主题，将 '+nCnt+' 节点（'+eCnt+' 条确定性边）知识图谱直接融入专栏首页作为可视化总检索骨架，一站贯通 '+tCnt+' 项专业名词口径、'+mCnt+' 项人工核准核心制度机制、'+tbCnt+' 张逐格溯源通用经验速查表与完整恢复的 '+cCnt+' 篇公众号供需实证案例库。',
facts:[['名词口径 / 机制',tCnt+'·'+mCnt,'项'],['经验表 / 实证库',tbCnt+'表·'+cCnt,'篇'],['知识图谱节点',nCnt,'个']],
run:m => window.LabBatch1Hub.renderKnowledgeOverview(m)};
},
graph(focus) {
let nodeId = '';
try { nodeId = decodeURIComponent(focus || ''); } catch { nodeId = ''; }
const ms = data().metaStats || {};
const nCnt = String(ms.kgNodes || 600);
const eCnt = String(ms.kgEdges || 807);
const pCnt = String(data().policies?.stats?.total || ms.policiesTotal || 118);
return {kicker:'深度研究 · 领域知识图谱', title:'能源电力供需领域知识图谱与传导路径穿透', badge:'real',
lead:'严格遵循“一期纯规则精确映射、零自由文本猜测误差”原则，离线编译全站 242 条统计序列、40 项权威技术经济参数、' + pCnt + ' 份国家政策正文引用文号演进链与国家投入产出表 16 部门上游高耗电消耗关系，生成 ' + nCnt + ' 个规范实体与 ' + eCnt + ' 条 100% 可机械验证的有向三元组；仓库本地托管零外部 CDN 依赖的 1—2 跳局部关联子图与确定性传导路径追踪器。',
facts:[['规范实体节点',nCnt,'个'],['确定性有向边',eCnt,'条'],['单视图渲染上限','28','节点']],
run:m => window.LabKnowledgeGraph.renderExplorer(m, nodeId)};
},
ontology() {
const ms = data().metaStats || {};
const cCnt = String(ms.ontologyCategories || 7);
const nCnt = String(ms.ontologyEntities || ms.kgNodes || 600);
const eCnt = String(ms.kgEdges || 807);
return {kicker:'深度研究 · 图谱标准词表', title:'能源电力供需领域知识图谱标准实体词表',
lead:'预先规范地理与电网/流域区域、国民经济归并行业、一次能源与关键矿产、源荷储技术主体、市场机制与国家政策、核心期刊与机构源、统计观测序列与技术经济参数共七大类唯一实体编码，并锁定一期四类 100% 结构化可机械验证的有向关系规则。',
facts:[['标准实体大类',cCnt,'类'],['规范编码实体',nCnt,'项'],['确定性有向边',eCnt,'条']],
run:m => window.LabLiteratureHub.renderOntology(m)};
},
atlas(focus) {
return {kicker:'数据体系 · 分省供需与电源图谱', title:'中国 31 省电力供需平衡与多维实测地图',
lead:'整合内地 31 个省级地区年度电力供需差额（净受入/净外送与自给率）、全社会用电与“十四五”增速、27 省负荷温敏弹性、流域来水特征及月度/年度分电源出力（<span data-lead>分总量、煤电、水电、核电、风电和太阳能六项</span>）；支持地图与分省排行视图切换，切换到南方五省区专题可另查原煤、原油与天然气产量。',
facts:[['省级地区','31','个'],['分析视角','4','维'],['月度序列起始','2016','年']],
run:m => { m.innerHTML='<div class="pg-dark"><section class="db-map" id="atlas-map" aria-label="全国分省发电与南方五省区专题地图"></section></div>'; window.LabMap.render(m.querySelector('#atlas-map'), focus); atlasLead(); }};
},
load(focus) {
if (typeof focus === 'string' && (focus === 'dc' || focus.startsWith('dc-'))) {
return {kicker:'数据体系 · 数据中心负荷', title:'全球数据中心与算力负荷曲线',
lead:'整合国内（长三角、广东韶关、河北张家口）、东南亚（新加坡、马来西亚柔佛）与欧美（北弗吉尼亚、LBNL 国家实验室标定及丹麦机房电表实测）共 9 组算力中心总负荷、IT 设备功率与制冷 PUE 时序，另附爱尔兰全国数据中心 44 个季度独立抄表序列与 532 座亚太算力项目台账。',
facts:[['算力曲线','9','组'],['覆盖区域','国内·东南亚·欧美'],['开源数据源','14','套']],
run:m => window.PublicLoad.render(m, focus)};
}
if (typeof focus === 'string' && (focus === 'hvac' || focus.startsWith('hvac-'))) {
return {kicker:'数据体系 · 降温采暖负荷', title:'全球空调降温与电采暖负荷曲线',
lead:'整合国内（多朝向办公房间实测、粤港澳大湾区广东电网、京津冀夏冷冬暖双峰）、东南亚（泰国曼谷 CU-BEMS 31 台独立空调分项电表实测、新加坡 NUS 热带校舍与公寓实测）及欧美（美国 NREL/CityLearn 湿热区与加州 ResStock 户用拆分、得州 ERCOT 与法国 RTE 2025—2026 电网基线剥离、德国 OPSD When2Heat 热泵电采暖与动态 COP）共 10 组逐时曲线，另附四大电网气温 V 型弹性散点与 15 套 GitHub 开源仓库索引。',
facts:[['冷热曲线','10','组'],['覆盖区域','国内·东南亚·欧美'],['开源数据源','15','套']],
run:m => window.PublicLoad.render(m, focus)};
}
return {kicker:'数据体系 · 多维负荷曲线', title:'国际电网与新型负荷实测曲线',
lead:'收录北美（含北弗吉尼亚算力走廊 PJM-DOM、CAISO、PJM、ERCOT、MISO、ISO-NE、NYISO、BPA）、欧洲（德、法、英、西、意、比、瑞）及亚太（日本东京、澳大利亚 NSW1 与 VIC1）共 18 个电力系统 2025 至 2026 年最新实测负荷。支持一键切换查看全球数据中心算力负荷与空调降温/电采暖负荷专区。',
facts:[['电力系统','18','个'],['时间跨度','2025–2026'],['采样间隔','5–60','分钟']],
run:m => window.PublicLoad.render(m, focus)};
},
series(focus) {
return {kicker:'数据体系 · Wind历史序列', title:'Wind 历史统计序列库',
lead:'<span data-lead>公开发布和获准公开的 Wind 摘取数据，覆盖用电与行业、发电量、经济活动、气象、电源装机、电煤库存和燃料价格等主题。</span>可按主题、地区和关键词筛选，查看走势，按日期查询并逐项下载 CSV。',
facts:[['指标','<span data-fact="count">180</span>','项'],['观测','<span data-fact="obs">9.5万</span>','条']],
run:m => { window.LabResources.series(m, focus); seriesFacts(); }};
},
policy(focus) {
const ms = data().metaStats || {};
const domCnt = String(ms.domesticPlans || 19);
const intlCnt = String(ms.internationalPlans || 42);
if (focus === '15fyp') {
return {kicker:'政策与规划 · “十五五”能源与新型电力系统深度剖析', title:'国家“1+6”顶层体系、两网路线图与全国 31 省区“十五五”规划全景剖析', badge:'real',
lead:'系统解构《新型能源体系建设“十五五”规划》（884号文）、《新型电力系统建设“十五五”规划》（942号文）及五部专项规划的五大底层范式跃迁与15项法定核心指标，横比国家电网与南方电网2030落地指标，并将全国 31 个省区市按源荷禀赋划分为四大功能阵营，逐省剖析2025实绩底盘、2030规划锚点、一号供需矛盾与源网荷储市破局路径。',
facts:[['国家顶层规划','1+6','部'],['省级全景覆盖','31','省区'],['2030总装机/储能','54·3.0','亿kW']],
run:m => window.LabBatch3Planning.render15FypPanorama(m)};
}
if (focus === 'cn-plans') {
return {kicker:'政策与规划 · 国内五年规划结构化台账', title:'国内顶层制度、国家与 15 省区“十四五”“十五五”能源电力规划台账（'+domCnt+' 套）', badge:'real',
lead:'弥补“有单篇政策、无结构化规划台账”的组织缺口：先行完整建档国家顶层法律与“十四五”“十五五”总体及专项规划（4套）、南方五省区（粤桂滇黔琼 5套）与国内十大代表性对标省份（苏浙鲁川鄂皖蒙晋甘新 10套），逐套打通“十四五原定目标 → 中期评估演进 → 2025收官实绩（对齐站内31省实测库）→ 十五五公开目标与方向”，并附官方目录页、直达页与 archive.org 存档备份三重链接。',
facts:[['国内规划台账',domCnt,'套'],['国家/南网/对标','4·5·10','套'],['2025实绩对齐','100','%']],
run:m => window.LabBatch3Planning.renderDomesticPlans(m)};
}
if (focus === 'intl-plans') {
return {kicker:'政策与规划 · 国外能源电力战略规划', title:'国外主要经济体、新兴增长地区与国际组织能源电力战略规划库（'+intlCnt+' 份）', badge:'real',
lead:'按第一梯队（美、欧、日、韩 19份）与第二梯队（南亚印度、东盟与东南亚、澳加中东拉美南非及 IEA/IRENA/Ember 全球基准 23份）分层建档。跨国对标显式标注公历年与财年（如日、印4月起财年，澳7月起财年）及发电量/全社会用电/终端售电分母边界，逐份配齐双重官方链接、archive.org 存档兜底与周三凌晨非阻塞外链巡检。',
facts:[['国外战略规划',intlCnt,'份'],['第一/第二梯队','19·23','份'],['防断链三重链接','100','%']],
run:m => window.LabBatch3Planning.renderInternationalPlans(m)};
}
if (focus === 'plan-compare') {
return {kicker:'政策与规划 · 跨省跨国目标对标', title:'国内 19 套与国外 42 份能源电力中长期规划目标横向对比总表', badge:'real',
lead:'一屏横向对照国内国家及 15 个重点省区“十四五”收官完成实绩与“十五五”主攻方向，以及全球主要经济体 2030 / 2035 / 2050 清洁电力目标、负荷增长与充裕度保供机制差异。',
facts:[['覆盖规划总规模',String(Number(domCnt)+Number(intlCnt)),'套'],['国内跨省对比',domCnt,'行'],['国际跨国对比',intlCnt,'行']],
run:m => window.LabBatch3Planning.renderPlanComparisonMatrix(m)};
}
const pol = data().policies || {};
const items = pol.items || [];
const totalCount = pol._isStub ? (pol.stats?.total ?? items.length) : items.length;
const reviewedCount = pol._isStub ? (pol.stats?.reviewed ?? items.filter(p => p.reviewStatus === 'reviewed').length) : items.filter(p => p.reviewStatus === 'reviewed').length;
const offTotal = pol._isStub ? (pol.stats?.offTotal ?? 0) : items.reduce((n, p) => n + (p.interpretations?.official?.length || 0), 0);
const expTotal = pol._isStub ? (pol.stats?.expTotal ?? 0) : items.reduce((n, p) => n + (p.interpretations?.expert?.length || 0), 0);
const latest = [...items].sort((a,b) => String(b.date).localeCompare(String(a.date)))[0];
const title = latest ? (latest.title.includes('《') ? esc(latest.title) : '《'+esc(latest.title)+'》') : '';
return {kicker:'政策', title:'国家能源电力政策与五维研判库',
lead:'收录国家层面能源电力法律、规章、规划和正式政策 '+totalCount+' 份（已完成逐字核验五维研判 '+reviewedCount+' 份）'+(latest?'，最近一份是 '+dateLabel(latest.date)+'公布的'+title:'')+'。围绕面向对象、新出现的关键表述、宏观制度定位、细面条款机制与能源电力供需研究影响开展五维研判，系统汇集部委官方解读及国家级智库、央国企与高校专家系列解读。',
facts:[['收录/已研判',reviewedCount+'/'+totalCount,'份'],['官方解读',offTotal,'篇'],['专家与机构解读',expTotal,'篇']],
run:m => {
let id; try { id = decodeURIComponent(focus || ''); } catch { id = ''; }
if (data().policies?._isStub) {
m.innerHTML = '<section class="li-view li-policy-view"><p class="li-document-status" role="status">正在按需加载国家能源电力政策五维研判与权威解读库…</p></section>';
ensureChunk('policies').then(() => {
if (!m.isConnected) return;
window.LabIntel.render(m,'policy',id);
}).catch(() => {
if (m.isConnected) m.innerHTML = '<section class="li-view"><div class="li-empty">政策分包暂未加载，请刷新页面重试。</div></section>';
});
return;
}
window.LabIntel.render(m,'policy',id);
}};
},
views(focus) {
return window.LabViews.page(focus);
},
research(focus) {
return {kicker:'深度研究 · 方法与前沿', title:'研究方向与前沿方法',
lead:'宏观经济、能源供需及两者交叉的 13 个研究方向，6 类前沿方法，以及平台的定量模型工具体系。每个方向写明研究问题、所需数据、方法和检验方式，并附国内外核心文献。',
facts:[['研究方向','13','个'],['前沿方法','6','类'],['模型模块','8','个']],
run:m => window.LabResearch.render(m, focus)};
},
briefs(focus) {
const ms = data().metaStats || {};
const wkCnt = String(ms.weeklyBriefsCount || 2);
const moCnt = String(ms.monthlyBriefsCount || 2);
const spCnt = String(ms.specialBriefsCount || 3);
const pendCnt = String(ms.weeklyAntiOmissionPending || ms.releaseCalendarPending || 7);
return {kicker:'深度研究 · 定期参阅简报与专项研究专报归口', title:'《每周参阅周报》《月度电经耦合简报》与《专项深度研究专报》', badge:'real',
lead:'集中归口平台三类白底 A4 可打印研究成果：一是按周汇总已核实动态、国家新政、行业报刊与机构观点、煤气库存变化，并在末尾固定附列发数日历防漏项清单（当前 '+pendCnt+' 项）的《每周能源电力供需参阅周报》；二是每月中下旬统计局工业月报与能源局用电月报出齐后同步整编的《月度电力与经济耦合简报》；三是覆盖核心新动能跨国比较的 '+spCnt+' 篇《专项深度研究专报》（第1号中美日欧算力用电预测与19套机构对标、第2号新能源汽车充换电与车网互动、第3号绿氢与工业终端电能替代）。',
facts:[['周报/月报/专刊',wkCnt+'周·'+moCnt+'月·'+spCnt+'专刊','期'],['日历防漏项提醒',pendCnt,'项'],['排版与导出','白底 A4 PDF']],
run:m => window.LabBatch4Econ.renderMonthlyBriefs(m, focus)};
},
tools(focus) {
const t = tools.find(x => x.id === focus);
if (!t) return {kicker:'定量工具', title:'电经耦合、LEAP能流与双尺度预测定量工作台',
lead:'全部十五套定量工作台均在浏览器端直接调用平台实测统计序列、1991—2026 年（35+年）ERA5 度日数与极值分布（GEV/POT）、全球 35 国与中电联终端电气化平衡表、16 部门投入产出表、31 省源荷通道图谱、19 套国内五年规划台账及 40 项核验技术经济参数即时运算，并通过内存态跨工具总线（LabToolBus）实现上下游参数一键贯通与零留存保护。',
facts:[['定量工作台总数','15','套'],['跨工具耦合与LEAP','5','套'],['气象与核验参数','36年·40项']], run:toolIndex};
return {kicker:'定量工具 · '+t.type, title:t.tab, badge:t.real?'real':'demo', lead:esc(t.lead)+(t.plan?' '+esc(t.plan):''),
run:m => {
if (t.id === 'econ-coupling') { window.LabBatch7Tools.econCoupling(m); return; }
if (t.id === 'leap-forecast') { window.LabBatch7Tools.leapForecast(m); return; }
if (t.id === 'flex-demand') { window.LabBatch7Tools.flexDemand(m); return; }
if (t.id === 'green-power-carbon') { window.LabBatch7Tools.greenPowerCarbon(m); return; }
if (t.id === 'model-ensemble') { window.LabBatch7Tools.modelEnsemble(m); return; }
if (t.id === 'weather-norm') { window.LabStep2Tools.weatherNorm(m); return; }
if (t.id === 'lmdi-econ') { window.LabStep2Tools.lmdiEcon(m); return; }
if (t.id === 'load-balance') { window.LabStep2Tools.loadBalance(m); return; }
if (t.id === 'params') { window.LabStep2Tools.params(m); return; }
if (t.id === 'midlong-forecast') { window.LabBatch6Forecast.renderMidLongForecast(m); return; }
if (t.id === 'aidc-forecast') { window.LabAidc4Region.render(m); return; }
if (t.id === 'fuel') { window.LabHotspot.tool(m, 'hormuz-2026'); return; }
const demo = {econ:['行业贡献分解的方法演示（合成数据）','用一组合成数据说明贡献分解的计算步骤，可以自行调整各部门占比和增速。'],
forecast:['高温与春节错期的方法演示（合成数据）','用合成样本演示高温增量和春节错期月间转移的计算，以及滚动回测的做法。'],
security:['典型日逐时保供与移峰方法演示（合成算例）','平台 18 个电网与算力/暖通实测逐时负荷详见【数据 · 多维负荷曲线】；以下用典型日合成算例演示逐时平衡、工程投产错期与需求侧移峰步骤。']}[t.id];
m.innerHTML = '<div id="tool-main"></div><details class="tool-demo"><summary>'+demo[0]+'</summary><p>'+demo[1]+'</p><div id="tool-demo"></div>'+(t.id==='security'?solarCase:'')+'</details>';
if (t.id === 'forecast') { window.LabBatch6Forecast.renderShortTermForecast(m.querySelector('#tool-main')); }
else if (t.id === 'security') { window.LabBatch6Forecast.renderPeakSecurityCheck(m.querySelector('#tool-main')); }
else { window.LabRealTools[t.id](m.querySelector('#tool-main')); }
const box = m.querySelector('.tool-demo'), host = m.querySelector('#tool-demo');
box.addEventListener('toggle', () => {
if (!box.open || host.childElementCount) return;
if (t.id === 'security') { window.LabScenario.render(host); m.querySelector('#solar-preset').addEventListener('change', drawHero); drawHero(); }
else window.LabMethods.render(host, t.id);
});
}};
}
};
const titles = {overview:'研究总览', knowledge:'实证研究专题'};
function moved(page, focus) {
if (page === 'data' && focus === 'econ-monitor') return 'econ';
if (page === 'resources') {
if (!focus || focus === 'data') return 'data';
return {observations:'series', products:'briefs', models:'tools'}[focus] || 'data/'+focus;
}
if (page === 'experiment') return toolIds.includes(focus) ? 'tools/'+focus : 'tools';
return null;
}
function renderTour(hash) {
const steps=tourSteps();
const i=steps.findIndex(([dest])=>dest===hash);
if(i<0)touring=false;
tourbar.hidden=!touring;
if(!touring){tourbar.replaceChildren();return;}
tourbar.innerHTML='<div class="tour-inner"><span class="tour-number">研究导览 '+(i+1)+' / '+steps.length+'</span><strong class="tour-question">'+steps[i][1]+'</strong><div class="tour-controls"><button data-step="back" '+(i===0?'disabled':'')+'>上一步</button>'+(i<steps.length-1?'<button data-step="next">下一步 →</button>':'')+'<button data-step="exit">结束演示</button></div></div>';
tourbar.querySelector('.tour-controls').addEventListener('click',event=>{
const step=event.target.dataset.step;
if(step==='exit'){endTour();return;}
if(step==='back'&&i>0) location.hash='#'+steps[i-1][0];
if(step==='next'&&i<steps.length-1) location.hash='#'+steps[i+1][0];
});
}
function endTour(){touring=false;location.hash='#overview';if(lastRoute==='#overview')render();document.querySelector('#tour-start').focus();}
const subbarClusters = {
data: [
['目录', ['data', 'data/sources-nav']],
['宏观与需求', ['econ', 'demand', 'world']],
['供给与曲线', ['atlas', 'energy', 'supply', 'load', 'series']]
],
tools: [
['总控', ['tools', 'tools/model-ensemble']],
['耦合与LEAP', ['tools/econ-coupling', 'tools/leap-forecast', 'tools/lmdi-econ', 'tools/green-power-carbon']],
['双尺度预测', ['tools/midlong-forecast', 'tools/aidc-forecast', 'tools/forecast', 'tools/weather-norm']],
['负荷·参数·快捷', ['tools/flex-demand', 'tools/load-balance', 'tools/params', 'tools/fuel']]
]
};
function renderSubbar(group, current) {
const g = groups[group];
subbar.hidden = !g.tabs;
if (!g.tabs) { subbar.replaceChildren(); return; }
let tabs = g.tabs.slice();
if (group === 'hotspot') {
const seen = new Set(tabs.map(t => t[0]));
for (const tp of (data().hotspots?.topics || [])) {
const href = 'hotspot/' + tp.id;
if (tp.id && !seen.has(href)) {
seen.add(href);
tabs.push([href, (tp.shortTitle || tp.title || tp.id).slice(0, 14)]);
}
}
}
const tabMap = new Map(tabs);
const clusters = subbarClusters[group];
const linksHtml = clusters
? clusters.map(([cat, keys]) =>
'<span class="subbar-cluster"><span class="subbar-cat">' + cat + '</span>' +
keys.filter(k => tabMap.has(k)).map(href =>
'<a href="#' + href + '"' + (href === current ? ' aria-current="page"' : '') + '>' + tabMap.get(href) + '</a>'
).join('') + '</span>'
).join('')
: tabs.map(([href, label]) => '<a href="#' + href + '"' + (href === current ? ' aria-current="page"' : '') + '>' + label + '</a>').join('');
subbar.innerHTML = '<div class="subbar-inner"><span class="subbar-label">' + g.label + '</span>' + linksHtml + '</div>';
}
render._seq = 0;
function render() {
let hash=(location.hash||'#overview').slice(1);
if(hash==='main-content'){main.focus();return;}
let [page,focus]=hash.split('/');
const target=moved(page,focus);
if(target){history.replaceState(history.state,'','#'+target);hash=target;[page,focus]=target.split('/');}
if(!pageGroup[page]) page='overview';
if(page==='tools'&&!toolIds.includes(focus)) focus=undefined;
const group=pageGroup[page];
for(const a of document.querySelectorAll('[data-nav]')){if(a.dataset.nav===group)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
document.body.dataset.page=page;
document.body.dataset.group=group;
const isKnowledgeTerms = page==='knowledge' && typeof focus==='string' && (focus==='terms' || focus.startsWith('terms-'));
const isKnowledgeMechs = page==='knowledge' && typeof focus==='string' && (focus==='mechanisms' || focus.startsWith('mechanisms-'));
const isKnowledgeTables = page==='knowledge' && typeof focus==='string' && (focus==='tables' || focus.startsWith('tables-'));
const isKnowledgeCases = page==='knowledge' && Boolean(focus) && !isKnowledgeTerms && !isKnowledgeMechs && !isKnowledgeTables;
const subCurrent = page==='tools'&&focus ? (classicToolIds.includes(focus) ? 'tools/fuel' : 'tools/'+focus)
: page==='hotspot'&&focus ? 'hotspot/'+focus
: page==='data'&&focus==='sources-nav' ? 'data/sources-nav'
: page==='policy'&&['15fyp','cn-plans','intl-plans','plan-compare'].includes(focus) ? 'policy/'+focus
: page==='views'&&(focus==='press'||focus==='cpnn'||focus==='zgnyb') ? 'views/press'
: page==='views'&&focus==='broker' ? 'views/broker'
: page==='views'&&(focus==='reports'||focus==='compare') ? 'views/'+focus
: isKnowledgeTerms ? 'knowledge/terms'
: isKnowledgeMechs ? 'knowledge/mechanisms'
: isKnowledgeTables ? 'knowledge/tables'
: isKnowledgeCases ? 'knowledge/cases'
: page==='graph' || page==='ontology' ? 'knowledge'
: page;
renderSubbar(group, subCurrent);
renderTour(hash);
const needed = scriptsForRoute(page, focus);
const allReady = needed.every(s => loadedScripts.has(s));
const navToken = ++render._seq;
let title=titles[page];
if(page==='overview') {
window.LabDashboard.render(main, tools, art, toolCard, focus);
} else if(page==='hotspot'||isKnowledgeCases) {
main.innerHTML='<div class="bodywrap page-section"><div id="model-mount"></div></div>';
const mount=main.querySelector('#model-mount');
if(page==='hotspot') {
title=window.LabHotspot.title(focus);
if(allReady) window.LabHotspot.render(mount,focus);
else {
mount.innerHTML='<p class="b1-loading" role="status">正在按需加载模块…</p>';
ensureScripts(needed).then(()=>{if(render._seq===navToken&&mount.isConnected)window.LabHotspot.render(mount,focus);});
}
} else {
title='公众号供需实证案例库';
const subRoute = focus==='cases'?'':focus;
if(allReady) window.LabKnowledge.render(mount,subRoute);
else {
mount.innerHTML='<p class="b1-loading" role="status">正在按需加载 250 篇公众号供需实证案例库…</p>';
ensureScripts(needed).then(()=>{if(render._seq===navToken&&mount.isConnected)window.LabKnowledge.render(mount,subRoute);});
}
}
} else {
const view=views[page](focus);
const switchHtml = contextSwitchBar(page, focus);
main.innerHTML='<div class="bodywrap page-section">'+mast(view)+switchHtml+'<div id="model-mount"></div></div>';
const mount=main.querySelector('#model-mount');
title=view.title;
if(allReady) view.run(mount);
else {
mount.innerHTML='<p class="b1-loading" role="status">正在按需加载栏目组件…</p>';
ensureScripts(needed).then(()=>{if(render._seq===navToken&&mount.isConnected)view.run(mount);});
}
}
document.title=title+' · 能源电力供需研究平台';
if(lastRoute){main.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
lastRoute='#'+hash;
}
document.querySelector('#tour-start').addEventListener('click',()=>{touring=true;if(!location.hash||location.hash==='#overview')render();else location.hash='#overview';});
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&touring)endTour();});
document.querySelector('.skip').addEventListener('click',event=>{event.preventDefault();main.focus();main.scrollIntoView();});
window.addEventListener('hashchange',render);
render();
})();
