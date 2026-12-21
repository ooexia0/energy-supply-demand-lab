(()=>{const _busMem={};window.LabToolBus=window.LabToolBus||{publish(k,v){_busMem[k]=Object.assign({},v,{updatedAt:(new Date).toLocaleTimeString("zh-CN",{hour12:false})})},get(k){return _busMem[k]||null},all(){return Object.assign({},_busMem)},forget(k){delete _busMem[k]},clear(){Object.keys(_busMem).forEach((k=>delete _busMem[k]))}};"use strict";const one=s=>document.querySelector(s),main=one("#main-content");const tourbar=one("#tourbar");const subbar=one("#subbar");const esc=v=>String(v??"").replace(/[&<>"']/g,(c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])));const fmt=(v,d=1)=>Number(v).toLocaleString("zh-CN",{maximumFractionDigits:d});const data=()=>window.LabIntelData||{};const ensureChunk=key=>window.LabEnsureChunk?window.LabEnsureChunk(key):Promise.resolve(data()[key]);const loadedScripts=new Set(["data/snapshot.js","hotspot.js","views.js","dashboard.js","app.js"]);const inflightScripts=new Map;function loadSingleScript(rel){if(loadedScripts.has(rel))return Promise.resolve();if(inflightScripts.has(rel))return inflightScripts.get(rel);const p=new Promise(((resolve,reject)=>{const s=document.createElement("script");s.src=window.LabScriptManifest&&window.LabScriptManifest[rel]?window.LabScriptManifest[rel]:"./"+rel;s.async=false;s.onload=()=>{loadedScripts.add(rel);resolve()};s.onerror=()=>{inflightScripts.delete(rel);reject(new Error("Failed to load script: "+rel))};document.head.appendChild(s)}));inflightScripts.set(rel,p);return p}async function ensureScripts(list){for(const rel of list||[]){if(!loadedScripts.has(rel))await loadSingleScript(rel)}}window.LabEnsureScripts=ensureScripts;// 静态研究方法只在打开工具箱或主动检索方法时载入。
const memoryScripts=['research-memory.js','memory-ui.js'];
window.LabOpenMemory=async draft=>{
  try{
    await ensureScripts(memoryScripts);
    return await window.LabMemoryUI.open(draft);
  }catch{window.alert('暂时无法打开研究记忆，请刷新后重试。')}
};
// Only the private launcher injects this capability. The public bundle loads on demand.
if(document.querySelector('meta[name="lab-local-memory"]')){
  window.addEventListener('load',()=>ensureScripts(memoryScripts).catch(()=>{}),{once:true});
}
window.LabOpenAssistant=async offer=>{
  try{
    const online=location.origin==='https://ooexia0.github.io'&&location.pathname.startsWith('/energy-supply-demand-lab/');
    await Promise.all([
      ...[...memoryScripts,'assistant-core.js','research-assistant.js'].map(loadSingleScript),
      ...(online?['assistant-online.js','assistant-public.js'].map(path=>loadSingleScript(path).catch(()=>{})):[])
    ]);
    await window.LabAssistant.open(offer);
  }catch{window.alert('研究助手暂时无法打开，请检查本地服务或刷新页面。')}
};
const rtScripts=['rt-core.js','rt-scope.js','rt-applications.js','rt-theory-a.js','rt-theory-b.js','rt-theory-c.js','rt-frameworks.js','rt-general.js','rt-policy.js','rt-cases.js','rt-design.js'];
const rtNames={home:'研究方法库',read:'方法与应用',cases:'应用案例',chat:'课题选法与方案助手',studio:'课题工作台',compare:'多层次研判',theory:'理论模型库',framework:'研究分析框架',policy:'政策研究工具',design:'研究方案设计',links:'理论与方法对照'};
window.LabLookupMethods=async q=>{
  await Promise.all(rtScripts.map(loadSingleScript));
  return window.RTCore.suggest(q,tools,window.LabResearchTools?.current?.())
};
function scriptsForRoute(page,focus){if(page==='methods')return [...rtScripts,'rt-methods.js','rt-model-notes.js','rt-gallery.js','rt-dialogue.js',...(focus==='chat'?['rt-match.js',...memoryScripts]:[]),'rt-topic.js',...(focus==='compare'?['rt-compare.js']:[]),...(focus==='theory'?['rt-experiments.js']:[]),'rt-library.js'];if(page==="directory")return["page-directory.js"];if(page==="overview"||page==="atlas")return[];if(page==="views")return focus==="compare"?["batch3-planning.js"]:[];
if(page==="hotspot"){
  if(!focus||['supply','market','review','changes','calendar'].includes(focus))return ['dynamic-tracking.js'];
  if(focus==='daily')return ['digest-browser.js'];
  if(focus==='projects')return ['dynamic-tracking.js','tracking-projects.js','tracking-impact.js','project-revisions.js','tracking-worksheet.js'];
  if(focus==='planning')return ['overview-brief.js','planning-desk.js'];
  if(focus==='assessment')return ['batch6-forecast.js','tracking-worksheet.js','project-review.js'];
  const model=window.LabIntelData?.hotspots?.topics?.find(t=>t.id===focus)?.model?.type;
  return model==='fuel-cost'?['batch6-forecast.js','gd-fuel.js','fuel-security.js']:model==='aidc-demand'?['park-schedule.js']:[];
}if(page==="econ")return focus==="south"?["briefing.js","batch4-econ.js"]:["batch4-econ.js"];
if(page==="data"){if(focus==="updates")return [];if(focus==="sources-nav"||focus==="calendar")return["batch1-hub.js"];if(focus==="econ-monitor")return["batch4-econ.js"];if(focus)return["knowledge-graph.js","series-browser.js","resources.js"];return["knowledge-graph.js","series-browser.js","resources.js","knowledge-findings-a.js","knowledge-findings-b.js","knowledge-measurements.js","datahub.js"]}if(page==="demand")return["electricity-demand.js"];if(page==="world")return["world-energy.js"];if(page==="energy")return["knowledge-graph.js","intel.js"];if(page==="policy")return["15fyp","cn-plans","intl-plans","plan-compare"].includes(focus)?["batch3-planning.js"]:["knowledge-graph.js","intel.js"];if(page==="supply")return["supply-monitor.js"];if(page==="load")return focus==="projects"?["project-core.js","project-study.js"]:focus==="cities"?["cities-core.js","cities-study.js"]:focus==="climate"?["climate-core.js","climate-study.js"]:focus==="sector"?["sector-core.js","sector-study.js"]:focus==="national"?["national-core.js","national-study.js"]:focus==="industry"?["industry-core.js","industry-study.js"]:focus==="monthly"?["monthly-core.js","monthly-study.js"]:focus==="match"?["match-core.js","flex-core.js","match-study.js","flex-study.js"]:focus==="compare"?["public-load.js","load-metrics.js","load-study.js"]:["public-load.js"];if(page==="series")return["knowledge-graph.js","series-browser.js","resources.js"];if(page==="briefs")return["briefing.js","batch4-econ.js"];if(page==="knowledge"){if(!focus)return["knowledge-sources.js","knowledge-graph.js","batch1-hub.js"];if(focus==="terms"||focus.startsWith("terms-")||focus==="mechanisms"||focus.startsWith("mechanisms-")||focus==="tables"||focus.startsWith("tables-")){return["batch1-hub.js"]}return["knowledge-sources.js","knowledge-content.js","knowledge-findings-a.js","knowledge-findings-b.js","knowledge-guide.js","knowledge-measurements.js","knowledge.js"]}if(page==="graph")return["knowledge-graph.js"];if(page==="ontology"||page==="literature")return["knowledge-graph.js","literature-hub.js"];if(page==="short-term")return["briefing.js","batch5-short-term.js"];if(page==="trends")return["briefing.js","domain-trends.js"];if(page==="research")return["research.js"];if(page==="tools"){if(!focus)return["batch8-power-econ-models.js"];
if(focus==="pe-gap-elasticity")return["method-principles.js","annual-review.js","batch8-power-econ-models.js"];if(focus==="fuel")return["method-principles.js","batch6-forecast.js","gd-fuel.js","fuel-security.js"];
if(["pe-gap-elasticity","pe-elasticity","pe-shift-index","pe-prosperity","pe-anomaly","pe-chain-did","pe-dea","pe-did","pe-midas-reconcile","pe-ramp","pe-reconcile"].includes(focus)){return["method-principles.js","batch8-power-econ-models.js"]}
if(focus==="flex-demand")return["method-principles.js","match-core.js","flex-core.js","match-study.js","flex-study.js","batch7-advanced-tools.js"];if(["econ-coupling","leap-forecast","green-power-carbon","model-ensemble"].includes(focus)){return["method-principles.js","batch7-advanced-tools.js"]}if(focus==="midlong-forecast"){return["method-principles.js","regional-reconciliation.js","batch6-forecast.js"]}
if(focus==="aidc-forecast"){return["method-principles.js","aidc-4region.js"]}if(focus==="forecast"||focus==="security"){return["method-principles.js","realtools.js","scenario.js","methods.js","batch6-forecast.js",...(focus==="security"?["gd-fuel.js"]:["national-core.js","national-study.js","fixed-origin.js"])]}if(["weather-norm","lmdi-econ","load-balance","params"].includes(focus)){return["method-principles.js","knowledge-graph.js","knowledge-measurements.js",...(focus==="load-balance"?["load-metrics.js"]:[]),"step2-tools.js"]}return["method-principles.js","realtools.js","scenario.js","methods.js"]}return[]}const allSeries=()=>[...data().energy?.series||[],...data().provinces?.series||[]];const byId=id=>allSeries().find((s=>s.id===id));const tools=[{id:"pe-gap-elasticity",tier:"powerecon",tab:"电力经济增速差异分解",type:"两侧拉动差额分解法",real:true,title:"电力经济增速差异分解",action:"进入增速差异分解模型"},{id:"pe-elasticity",tier:"powerecon",tab:"电力消费弹性与耦合协调分析",type:"消费弹性与耦合协调度法",real:true,title:"电力消费弹性与耦合协调分析",action:"进入消费弹性与协调度模型"},{id:"pe-shift-index",tier:"powerecon",tab:"区位商与偏离—份额分解",type:"区域偏离—份额分析法",real:true,title:"区位商与偏离—份额分解",action:"进入偏离—份额分解模型"},
{id:"pe-prosperity",tier:"powerecon",tab:"用电合成景气指数与扩散指数",type:"合成景气与增长扩散指数法",real:true,title:"用电合成景气指数与扩散指数",action:"进入景气与扩散指数模型"}
,{id:"pe-anomaly",tier:"powerecon",tab:"用电异常波动与结构变点检测",type:"稳健统计与累积和控制图法",real:true,title:"用电异常波动与结构变点检测",action:"进入异常与变点检测模型"},{id:"pe-chain-did",tier:"powerecon",tab:"产业链时差相关与误差修正模型",type:"时差交叉相关与误差修正法",real:true,title:"产业链时差相关与误差修正模型",action:"进入产业链时差与误差修正模型"},{id:"pe-dea",tier:"powerecon",tab:"度电产出核算与数据包络分析",type:"度电产出与数据包络分析法",real:true,title:"度电产出核算与数据包络分析",action:"进入度电产出与数据包络模型"},
{id:"pe-did",tier:"powerecon",tab:"双重差分与合成控制效应评估",type:"双重差分法与合成控制法",real:true,title:"双重差分与合成控制效应评估",action:"进入双重差分与合成控制模型"}
,
{id:"pe-midas-reconcile",tier:"powerecon",tab:"混频数据抽样回归（MIDAS）",type:"混频数据抽样回归法",real:true,title:"混频数据抽样回归（MIDAS）",action:"进入混频数据抽样回归模型"}
,{id:"pe-ramp",tier:"powerecon",tab:"新建重大项目投产爬坡电量测算",type:"生长曲线负荷爬坡测算法",real:true,title:"新建重大项目投产爬坡电量测算",action:"进入项目投产爬坡测算模型"},{id:"pe-reconcile",tier:"powerecon",tab:"分层预测加权最小二乘协调",type:"分层预测协调与口径转换法",real:true,title:"分层预测加权最小二乘协调",action:"进入分层预测协调模型"},{id:"econ-coupling",tier:"coupling",tab:"投入产出与电力经济耦合预测",type:"列昂惕夫投入产出与耦合模型",real:true,title:"投入产出与电力经济耦合预测",body:"融合 10 省区不变价产电基准与国家统计局 16 部门投入产出表，双向推演产业增长对用电需求的全链条拉动、供电上限反向产出约束及分行业电量经济景气反演。",action:"进入投入产出与电经耦合模型"},{id:"leap-forecast",tier:"coupling",tab:"终端部门能源需求预测（LEAP）",type:"自下而上终端部门能流模型",real:true,title:"终端部门能源需求预测（LEAP）",body:"构建工业、建筑、交通与算力绿氢自下而上终端部门能流树，按活动规模、热泵与电机热功效率增益及电能替代普及率推演 2025—2040 年终端能耗与电气化率。",action:"进入终端部门能源需求模型"},
{id:"model-ensemble",tier:"coupling",tab:"多模型组合预测与规划目标比对",type:"多模型加权组合预测法",real:true,title:"多模型组合预测与规划目标比对",body:"核对三个模型的地区与水平年，计算加权电量和极差率。",action:"进入多模型组合预测模型"}
,{id:"flex-demand",tier:"coupling",tab:"需求侧响应与虚拟电厂削峰测算",type:"典型日逐时移峰测算",real:true,title:"需求侧响应与虚拟电厂削峰测算",action:"进入需求响应测算"},
{id:"green-power-carbon",tier:"coupling",tab:"绿电消纳与用电碳排放因子核算",type:"年度电量与项目成本情景核算",real:true,title:"绿电消纳与用电碳排放因子核算",action:"进入绿电与碳排放因子核算模型"}
,{id:"weather-norm",tier:"step2",tab:"度日数气象校正与春节日历调整",type:"分段度日数回归与日历调整法",real:true,title:"度日数气象校正与春节日历调整",action:"进入度日数气象与日历校正模型"},
{id:"forecast",tier:"step2",tab:"月度用电情景预测与极值校核",type:"时间序列动态回归与广义极值分布",real:true,title:"月度用电情景预测与极值校核",action:"进入月度动态回归与极值预测模型"}
,{id:"lmdi-econ",tier:"step2",tab:"对数平均迪氏指数分解（LMDI）",type:"对数平均迪氏指数分解法",real:true,title:"对数平均迪氏指数分解（LMDI）",action:"进入对数平均迪氏指数分解模型"},{id:"midlong-forecast",tier:"step2",tab:"中长期电力电量需求情景预测",type:"存增量显式去重与双口径情景预测",real:true,title:"中长期电力电量需求情景预测",body:"强制剥离基期传统行业中已包含的算力与充换电存量以防双重累加，逐年推演 2026—2035 年电量及全社会与统调双口径最高负荷，支持叠加五年规划目标锚点。",action:"进入中长期电力电量情景预测模型"},{id:"aidc-forecast",tier:"step2",tab:"数据中心与算力用电需求推演",type:"服务器功率与电能利用效率核算法",real:true,title:"数据中心与算力用电需求推演",action:"进入数据中心与算力用电推演模型"},
{id:"load-balance",tier:"step2",tab:"全年逐时持续负荷曲线分析",type:"持续负荷曲线与净负荷爬坡分析法",real:true,title:"全年逐时持续负荷曲线分析",action:"进入全年持续负荷曲线分析模型"}
,{id:"params",tier:"step2",tab:"电力技术经济基准参数对比",type:"多源技术经济基准参数区间对标法",real:true,title:"电力技术经济基准参数对比",action:"进入技术经济基准参数对比模型"},{id:"fuel",tier:"classic",tab:"煤电、气电燃料成本与气电顶峰能力",type:"发电边际燃料成本核算法",real:true,title:"煤电、气电燃料成本与气电顶峰能力",action:"进入边际燃料成本测算模型"},{id:"econ",tier:"classic",tab:"分行业用电增长拉动贡献核算",type:"增长拉动百分点与贡献率核算法",real:true,title:"分行业用电增长拉动贡献核算",action:"进入分行业拉动贡献核算模型"},{id:"security",tier:"classic",tab:"迎峰期间电力电量平衡校核",type:"月度电量平衡与晚峰有效容量校核法",real:true,title:"迎峰期间电力电量平衡校核",action:"进入迎峰电力电量平衡校核模型"}];
const usageFor = id => window.LabIntelData?.toolUsage?.[id] || {level:"待核",note:"用途说明未载入，暂不作正式引用。"};
const usageBadge = id => {
  const {level} = usageFor(id);
  const labels = {核算:"核算查证",情景:"情景测算",示范:"方法示范",暂缓:"暂缓正式引用"};
  return '<span class="pg-badge usage-badge" data-level="'+esc(level)+'">'+esc(labels[level] || "待核")+'</span>';
};
const toolIds=tools.map((t=>t.id));const classicToolIds=["fuel","econ","security"];const groups={overview:{label:"总览"},hotspot:{label:"动态跟踪",tabs:[["hotspot","供需动态"],["hotspot/projects","重大用电项目"],["hotspot/topics","热点专题"]]},data:{label:"数据体系",tabs:[["data","目录与检索"],["data/updates","更新中心"],["data/calendar","数据发布日历"],["data/sources-nav","一手数据源"],["econ","电力看经济 ↗"],["demand","全球与31省用电"],["world","各国能源与电气化"],["atlas","分省供需地图"],["energy","燃料供给与价格"],["supply","保供与气象水文"],["load","负荷曲线"],["series","Wind历史序列"]]},
policy:{label:"政策与规划",tabs:[
 ["policy","国家政策库"],["load/lab/42","政策适用性核查 ↗"],["policy/15fyp","“十五五”规划剖析"],
 ["policy/cn-plans","国内规划台账"],["policy/intl-plans","国外能源电力规划"],["policy/plan-compare","规划目标对比"]
]},
views:{label:"观点",tabs:[
 ["views","全部观点"],["views/press","行业两报"],["views/broker","券商与投行"],
 ["views/reports","机构报告与年度策略"],["views/compare","预测与指标对比"]
]},
knowledge:{label:"知识",tabs:[
 ["knowledge","知识检索"],["knowledge/terms","术语与统计口径"],["knowledge/mechanisms","市场与政策机制"],
 ["knowledge/tables","经验速查表"],["knowledge/cases","实证案例库"],["graph","知识图谱"],["ontology","规范实体词表"]
]},
study:{label:"研究",tabs:[
 ["load/lab/48","按任务找功能"],["load/lab/68","我的任务与进度"],["hotspot/planning","规划研究工作台"],
 ["load/scenarios","研究情景与研究包 ↗"],["briefs","已发布简报"],["short-term","短期供需与保供专报"],["trends","现状与趋势报告"],
 ["load/lab/49","研究简报草稿"],["load/lab/69","情景专报草稿"],["literature","文献与基准参数"],["research","研究方向与前沿方法"],
 ["load/lab/50","版本与验证依据"],["load/lab/70","操作与验收复核"]
]},
tools:{label:"定量工具",tabs:[["tools","专题与模型总览"],["directory","功能与页面索引"],["tools/pe-gap-elasticity","增速差异分解"],["tools/pe-elasticity","消费弹性与协调度"],["tools/pe-shift-index","区位商与偏离份额"],["tools/pe-prosperity","合成景气与扩散指数"],["tools/pe-anomaly","异常波动与变点检测"],["tools/pe-chain-did","时差相关与误差修正"],["tools/pe-dea","度电产出与数据包络"],["tools/pe-did","双重差分与合成控制"],["tools/pe-midas-reconcile","混频抽样回归(MIDAS)"],["tools/pe-ramp","重大项目爬坡测算"],["tools/pe-reconcile","分层加权最小二乘协调"],["tools/econ-coupling","投入产出与电经耦合"],["tools/leap-forecast","终端部门能流(LEAP)"],["tools/model-ensemble","多模型组合预测比对"],["tools/flex-demand","需求侧响应削峰测算"],["tools/green-power-carbon","绿电与碳排放因子核算"],["tools/weather-norm","度日数与春节日历调整"],["tools/forecast","月度用电预测"],["tools/lmdi-econ","迪氏指数分解(LMDI)"],["tools/midlong-forecast","中长期需求情景预测"],["tools/aidc-forecast","数据中心算力用电推演"],["tools/load-balance","持续负荷曲线分析"],["tools/params","技术经济基准参数对比"],["tools/fuel","燃料成本测算"],["tools/security","迎峰平衡校核"],["tools/econ","用电增长拉动"]]}};const pageGroup={methods:"tools",directory:"tools",overview:"overview",hotspot:"hotspot",data:"data",econ:"data",demand:"data",world:"data",energy:"data",supply:"data",atlas:"data",load:"data",series:"data",policy:"policy",views:"views",knowledge:"knowledge",graph:"knowledge",ontology:"knowledge","short-term":"study",trends:"study",literature:"study",research:"study",briefs:"study",tools:"tools"};function contextSwitchBar(page,focus){let items=null;let current=page;let label="子视图切换";if(page==="demand"){label="需求统计层级";current=typeof focus==="string"&&(focus==="cn"||focus.startsWith("cn-"))?"demand/cn":"demand";items=[["demand","全球 35 个主要经济体用电对标"],["demand/cn","中国全国及 31 省区全社会用电与发用平衡"]]}else if(page==="world"){label="能源与电气化视角";current=typeof focus==="string"&&(focus==="elec"||focus.startsWith("elec-"))?"world/elec":"world";items=[["world","全球 35 国一次能源结构与发电装机"],["world/elec","各国终端用能电气化率与工·建·交分部门演进"]]}else if(page==="load"){
 label="负荷曲线";
 current=focus?.startsWith("dc")?"load/dc":focus?.startsWith("hvac")?"load/hvac":"load";
 items=[["load","国际电网逐时负荷"],["load/dc","数据中心与智算负荷"],["load/hvac","空调与电采暖负荷"],
 ["load/compare","国内外负荷对比与回测"],["load/match","风光消纳与源荷匹配"],["load/monthly","五省区月度用电预测"],["load/national","全国用电预测"]]
}else if(page==="econ"){label="关联电力经济计量模型";current="econ";items=[["econ","全国月度监测主表 · 6类新动能 · 12类工业品"],["tools/pe-gap-elasticity","电力经济增速差异分解"],["tools/pe-elasticity","电力消费弹性与耦合协调分析"],["tools/pe-prosperity","用电合成景气指数与扩散指数"],["tools/pe-midas-reconcile","混频数据抽样回归（MIDAS）"],["tools/econ-coupling","投入产出与电力经济耦合预测"]]}else if(page==="tools"&&classicToolIds.includes(focus)){label="成本·拉动·平衡模型切换";current="tools/"+focus;items=[["tools/fuel","燃料成本与广东气电顶峰能力"],["tools/econ","分行业用电增长拉动贡献核算"],["tools/security","迎峰期间电力电量平衡校核"],["tools/forecast","关联：月度用电情景预测与极值校核 ↗"]]}if(!items)return"";return'<nav class="gov-subview-bar" aria-label="'+esc(label)+'"><span class="gov-subview-label">'+esc(label)+"：</span>"+items.map((([href,text])=>'<a href="#'+href+'"'+(href===current?' aria-current="page"':"")+">"+esc(text)+"</a>")).join("")+"</nav>"}function tourSteps(){const policy=(data().policies?.items||[]).find((item=>item.reviewStatus==="reviewed"));
return[["overview","各省发电结构有何差异？选择能源类型、地区和统计期。"],["load/monthly","比较五省区滚动预测、误差区间和年度增量。"],["load/projects","产业项目带来多少新增用电？核对上年基数和近期趋势已含电量。"],["load/match","午间余电能否用于晚峰？比较储能和省间互济方案。"],["hotspot/aidc-power-2026","全国算力用电迈向年增千亿度，“算电协同”如何化解东西部错配与高密负荷？"],["hotspot/hormuz-2026","霍尔木兹海峡局势对我国燃料成本和电力供需有多大影响？"],["hotspot/daily","如何按专题、地区和收录日期查找供需动态？"],["demand/cn","中国全年用电首破 10 万亿千瓦时，31 省区谁在净受入、谁在净外送？对比全球 35 国与国内分省用电。"],["world/elec","中国终端用能电气化率如何超越欧美？对比全球 35 国工业、建筑与交通电气化进程。"],["energy/intl-brent","国际原油、欧洲 TTF 气价、日本 LNG 与动力煤价格如何变化？比较全球、中国及省区数据。"],["load/hvac","欧美、东南亚与国内空调降温及冬季电采暖负荷曲线有何差异？查看分项实测与气温弹性。"],["policy"+(policy?"/"+encodeURIComponent(policy.id):""),"国家政策面向哪些主体、有哪些制度新表述？查看 "+(data().policies?.stats?.reviewed||data().metaStats?.policiesReviewed||116)+" 份已核验政策五维研判与官方解读。"],["views/compare","各方对用电需求、装机结构和油煤价格的预测有何异同？查阅 "+(data().views?.stats?.totalCount||data().metaStats?.viewsTotal||501)+" 条机构原始引语与预测对照。"],["trends/CHN-demand","全球与中美欧日印东盟在七大核心领域的现状与 2030/2035 中长期趋势如何？阅读 49 篇六维深度专论。"],["knowledge","以往研究怎样分析来水、燃料和省间交换？按 10 个问题查阅。"],["tools/weather-norm","剔除高温冷冬与春节错期后，重点省区真实内生用电增速是多少？"],["tools/lmdi-econ","“十四五”各省用电增长来自经济规模、产业结构还是单耗变化？"],["tools/load-balance","叠加算力、空调与充电后，晚峰 3 小时爬坡与尖峰 50 小时有多大？"],["tools/params","国内外权威报告中的 PUE、储能造价与风光 ELCC 基准区间是多少？"]]}
let touring=false;let lastRoute="";const svg=(view,body,attributes="")=>'<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view+'" '+attributes+">"+body+"</svg>";function art(id){const b8Shape=window.LabBatch8PowerEcon&&window.LabBatch8PowerEcon.artShape&&window.LabBatch8PowerEcon.artShape(id);if(b8Shape)return svg("0 0 370 112",b8Shape,'class="feature-art" preserveAspectRatio="xMidYMid slice" aria-hidden="true"');const schemes={"weather-norm":["#FAF9F5","#ECE7DC","#252320"],"lmdi-econ":["#FAF9F5","#ECE7DC","#252320"],"load-balance":["#FAF9F5","#ECE7DC","#252320"],params:["#FAF9F5","#ECE7DC","#252320"],"midlong-forecast":["#FAF9F5","#ECE7DC","#252320"],"aidc-forecast":["#FAF9F5","#ECE7DC","#252320"],fuel:["#FAF9F5","#ECE7DC","#252320"],econ:["#FAF9F5","#ECE7DC","#252320"],forecast:["#FAF9F5","#ECE7DC","#252320"],security:["#FAF9F5","#ECE7DC","#252320"]};const[bg,grid]=schemes[id]||schemes.forecast;let shape='<rect width="370" height="112" fill="'+bg+'"/>';for(let x=18;x<370;x+=24)shape+='<path d="M'+x+' 10V105" stroke="'+grid+'"/>';for(let y=16;y<112;y+=20)shape+='<path d="M0 '+y+'H370" stroke="'+grid+'"/>';if(id==="weather-norm"){shape+='<path d="M18 78L52 60 86 84 120 44 154 70 188 34 222 65 256 30 290 54 324 28 352 42" fill="none" stroke="#90a8a1" stroke-width="2" stroke-dasharray="4 3"/>';shape+='<path d="M18 72L52 66 86 68 120 58 154 56 188 49 222 50 256 43 290 42 324 37 352 35" fill="none" stroke="#5E948B" stroke-width="3"/>';[42,120,188,256,324].forEach(((x,i)=>{const h=[14,-16,22,18,-12][i];shape+='<rect x="'+(x-5)+'" y="'+(h>0?94-h:94)+'" width="10" height="'+Math.abs(h)+'" fill="'+(h>0?"#C96442":"#5E948B")+'" opacity=".8"/>'}))}else if(id==="lmdi-econ"){const steps=[[24,38,54,"#2A2824"],[84,22,16,"#C96442"],[144,16,8,"#C96442"],[204,16,12,"#2e7d9b"],[264,20,8,"#C96442"],[320,20,72,"#2A2824"]];steps.forEach((([x,y,h,c])=>{shape+='<rect x="'+x+'" y="'+y+'" width="28" height="'+h+'" rx="2" fill="'+c+'"/>'}))}else if(id==="load-balance"){shape+='<rect x="210" y="14" width="54" height="84" fill="#C96442" opacity=".12"/>';shape+='<path d="M16 82C58 84 94 56 142 52S188 76 216 68 252 24 274 22 318 46 352 66" fill="none" stroke="#5E948B" stroke-width="3"/>';shape+='<path d="M16 78C58 80 94 46 142 36S196 38 232 34 274 20 292 22 326 48 352 64" fill="none" stroke="#C96442" stroke-width="2" stroke-dasharray="4 3"/>'}else if(id==="params"){[[26,75,185,120],[48,110,255,172],[70,60,210,145],[92,135,315,228]].forEach((([y,x1,x2,xm])=>{shape+='<rect x="24" y="'+(y-3)+'" width="320" height="6" rx="3" fill="#d5dfe8"/><rect x="'+x1+'" y="'+(y-3)+'" width="'+(x2-x1)+'" height="6" rx="3" fill="#5E948B"/><circle cx="'+xm+'" cy="'+y+'" r="5" fill="#2A2824" stroke="#fff" stroke-width="1.6"/>'}))}else if(id==="fuel"){const gas=[44,45,44,47,70,84,80,76,70,66,68,69,67],coal=[27,28,27,28,31,33,32,32,33,32,31,32,32];gas.forEach(((h,i)=>{shape+='<rect x="'+(22+i*26)+'" y="'+(100-h)+'" width="9" height="'+h+'" rx="1.5" fill="'+(i>3?"#C96442":"#E5C3AC")+'"/><rect x="'+(32+i*26)+'" y="'+(100-coal[i])+'" width="9" height="'+coal[i]+'" rx="1.5" fill="#7FA69E"/>'}));shape+='<path d="M117 10V105" stroke="#8a6a3a" stroke-dasharray="3 4"/>'}else if(id==="econ"){const bar=[22,28,24,36,31,42,37,49,58,55,69,66,77];bar.forEach(((h,i)=>{shape+='<rect x="'+(25+i*23)+'" y="'+(95-h)+'" width="12" height="'+h+'" rx="2" fill="'+(i>8?"#5E948B":"#C8DBD6")+'"/>'}));shape+='<path d="M18 76L53 72 78 77 104 62 130 64 153 52 178 59 199 45 228 51 255 33 276 39 302 27 337 18" fill="none" stroke="#2A2824" stroke-width="3" stroke-linecap="round"/><circle cx="337" cy="18" r="4" fill="#dbefc7" stroke="#2A2824" stroke-width="2"/>'}else if(id==="aidc-forecast"){[[45,66,34,"#5E948B"],[125,52,48,"#2A2824"],[205,74,26,"#5E948B"],[285,84,16,"#C96442"]].forEach((([x,y,h,c])=>{shape+='<rect x="'+x+'" y="'+y+'" width="22" height="'+h+'" rx="2" fill="'+c+'" opacity=".85"/><rect x="'+(x+25)+'" y="'+(y-18)+'" width="22" height="'+(h+18)+'" rx="2" fill="'+c+'"/>'}));[[68,44],[148,28],[228,54],[308,64]].forEach((([cx,cy])=>{shape+='<polygon points="'+cx+","+(cy-5)+" "+(cx+5)+","+cy+" "+cx+","+(cy+5)+" "+(cx-5)+","+cy+'" fill="#C96442" stroke="#fff" stroke-width="1.2"/>'}))}else if(id==="midlong-forecast"){shape+='<polygon points="30,86 185,54 345,18 345,62 185,76 30,88" fill="#5E948B" opacity=".15"/>';shape+='<path d="M30 86L108 73 185 58 265 42 345 26" fill="none" stroke="#2A2824" stroke-width="3"/>';shape+='<path d="M30 92L108 81 185 68 265 55 345 41" fill="none" stroke="#5E948B" stroke-width="2.4" stroke-dasharray="5 3"/>';shape+='<path d="M30 86L185 56 345 28" fill="none" stroke="#C96442" stroke-width="2" stroke-dasharray="3 3"/>'}else if(id==="econ-coupling"){shape+='<rect x="34" y="34" width="76" height="46" rx="8" fill="#FFF" stroke="#2A2824" stroke-width="2"/><text x="72" y="61" text-anchor="middle" font-size="13" font-weight="700" fill="#2A2824">GDP·产业</text>';shape+='<rect x="258" y="34" width="78" height="46" rx="8" fill="#FFF" stroke="#0D6E5E" stroke-width="2"/><text x="297" y="61" text-anchor="middle" font-size="13" font-weight="700" fill="#0D6E5E">电力·保供</text>';shape+='<path d="M120 44C162 20 206 20 248 44" fill="none" stroke="#0D6E5E" stroke-width="2.6"/><polygon points="250,45 240,45 245,36" fill="#0D6E5E"/>';shape+='<path d="M248 70C206 94 162 94 120 70" fill="none" stroke="#C96442" stroke-width="2.6" stroke-dasharray="5 3"/><polygon points="118,69 128,69 123,78" fill="#C96442"/>'}else if(id==="leap-forecast"){[[28,22,"#0D6E5E",44],[28,44,"#2E5E7D",30],[28,66,"#C96442",20],[28,88,"#8A6A3A",14]].forEach((([x,y,c,w])=>{shape+='<circle cx="'+x+'" cy="'+y+'" r="4.5" fill="'+c+'"/><path d="M34 '+y+"C82 "+y+' 98 56 138 56" fill="none" stroke="'+c+'" stroke-width="1.8"/>'}));[[162,74,34,26,14],[222,62,44,24,14],[282,46,56,22,12]].forEach((([x,y0,eH,fH,gH])=>{shape+='<rect x="'+x+'" y="'+(96-eH)+'" width="34" height="'+eH+'" fill="#0D6E5E" rx="1.5"/><rect x="'+x+'" y="'+(96-eH-fH)+'" width="34" height="'+fH+'" fill="#3D3A35" opacity=".78"/><rect x="'+x+'" y="'+(96-eH-fH-gH)+'" width="34" height="'+gH+'" fill="#C96442" opacity=".82"/>'}))}else if(id==="flex-demand"){shape+='<path d="M20 84C68 82 104 44 148 56S196 82 224 66 258 18 282 18 322 52 352 74" fill="none" stroke="#C96442" stroke-width="2.4" stroke-dasharray="4 3"/>';shape+='<path d="M20 78C68 74 104 36 148 44S196 66 224 56 258 38 282 38 322 56 352 72" fill="none" stroke="#0D6E5E" stroke-width="3"/>';shape+='<path d="M282 21V36" stroke="#2A2824" stroke-width="2"/><polygon points="282,38 278,31 286,31" fill="#2A2824"/>'}else if(id==="green-power-carbon"){shape+='<circle cx="88" cy="56" r="28" fill="#FFF" stroke="#2E5E7D" stroke-width="2.2"/><path d="M88 28A28 28 0 0 1 114 66L88 56Z" fill="#5E948B" opacity=".75"/>';shape+='<path d="M128 56H226" stroke="#0D6E5E" stroke-width="2.5" stroke-dasharray="5 3"/><polygon points="230,56 221,51 221,61" fill="#0D6E5E"/>';shape+='<circle cx="276" cy="56" r="28" fill="#FFF" stroke="#0D6E5E" stroke-width="2.4"/><path d="M276 28A28 28 0 1 1 250 44L276 56Z" fill="#0D6E5E" opacity=".82"/>'}else if(id==="model-ensemble"){shape+='<polygon points="28,88 186,44 344,18 344,58 186,74 28,90" fill="#5E948B" opacity=".18"/>';shape+='<path d="M28 88L134 68 240 44 344 20" fill="none" stroke="#2E5E7D" stroke-width="1.8" stroke-dasharray="4 3"/>';shape+='<path d="M28 88L134 76 240 60 344 54" fill="none" stroke="#8A6A3A" stroke-width="1.8" stroke-dasharray="4 3"/>';shape+='<path d="M28 88L134 72 240 52 344 36" fill="none" stroke="#2A2824" stroke-width="3.2"/>';[[134,72],[240,52],[344,36]].forEach((([cx,cy])=>{shape+='<circle cx="'+cx+'" cy="'+cy+'" r="4" fill="#C96442" stroke="#FFF" stroke-width="1.5"/>'}))}else if(id==="forecast"){shape+='<path d="M163 58C200 48 212 54 236 42S295 35 348 12L348 69C306 73 281 71 243 72S194 65 163 58Z" fill="#D8E6E2"/><path d="M163 58C200 49 215 59 243 49S304 45 348 29L348 55C305 60 280 57 243 63S193 63 163 58Z" fill="#9EC2BA"/><path d="M15 84C29 80 36 83 49 74S72 65 80 70 92 81 110 66 129 54 139 58 150 65 163 58" fill="none" stroke="#2A2824" stroke-width="3"/><path d="M163 58C197 51 211 61 240 54S301 52 347 39" fill="none" stroke="#2A2824" stroke-width="2.7" stroke-dasharray="5 5"/><path d="M163 12V97" stroke="#718f84" stroke-dasharray="3 4"/><circle cx="163" cy="58" r="4" fill="#e9f5e5" stroke="#2A2824" stroke-width="2"/>'}else{const colors=["#d8e1ca","#bbcda6","#a4b88d","#e0c585","#ce9d58","#b8713b"];for(let row=0;row<5;row++)for(let col=0;col<23;col++){let level=Math.max(0,Math.round(2.5+2.35*Math.cos((col-17+row*.5)/3.05)-row*.32));shape+='<rect x="'+(15+col*15)+'" y="'+(14+row*16)+'" rx="1.6" width="12" height="12" fill="'+colors[Math.min(5,level)]+'"/>'}shape+='<rect x="245" y="9.5" width="58" height="86" rx="4" fill="none" stroke="#7e6039" stroke-width="1.4" stroke-dasharray="3 3"/>'}return svg("0 0 370 112",shape,'class="feature-art" preserveAspectRatio="xMidYMid slice" aria-hidden="true"')}
const badge=real=>'<span class="pg-badge '+(real?"is-real":"is-demo")+'">'+(real?"实测数据":"合成示例")+"</span>";const toolCard=t=>'<a class="feature" href="#tools/'+t.id+'">'+art(t.id)+'<div class="feature-main"><div class="type">'+t.type+usageBadge(t.id)+"</div><h3>"+t.title+"</h3><p>"+(t.body||window.LabModelInfo?.[t.id]?.body||t.title)+'</p><div class="feature-foot">'+t.action+'<span class="arrow-icon" aria-hidden="true">↗</span></div></div></a>';
function periodLabel(p){p=String(p);if(/^\d{4}-\d{2}-\d{2}$/.test(p)){const d=Number(p.slice(8));return Number(p.slice(5,7))+"月"+(d<=10?"上旬":d<=20?"中旬":"下旬")}if(/^\d{4}-\d{2}$/.test(p))return Number(p.slice(5))+"月";return p+"年"}const dateLabel=d=>/^\d{4}-\d{2}-\d{2}/.test(d)?Number(d.slice(5,7))+"月"+Number(d.slice(8,10))+"日":d;function perUnit(value,unit){const n=fmt(value,Math.abs(value)>=1e3?0:1),m=/^(.+?)\/(.+)$/.exec(unit||"");return m?"每"+m[2]+n+m[1]:n+(unit||"")}function change(s,label){const pts=(s.points||[]).filter((p=>Number.isFinite(p.value))),b=pts.at(-1),a=pts.at(-2);if(!b)return"";let t=periodLabel(b.period)+label+"为"+perUnit(b.value,s.unit);if(a&&a.value){const r=(b.value/a.value-1)*100;t+=Math.abs(r)<.05?"，与"+periodLabel(a.period)+"持平":"，比"+periodLabel(a.period)+(r>0?"上升":"下降")+fmt(Math.abs(r))+"%"}return t}function priceLead(){const parts=[["intl-brent","布伦特原油现货月均价"],["cn-price-lng","全国液化天然气流通价"]].map((([id,label])=>{const s=byId(id);return s?change(s,label):""})).filter(Boolean);return parts.length?esc(parts.join("；"))+"。":""}function evidenceLabel(page,focus){
  if(['briefs','short-term','trends'].includes(page)||(page==='econ'&&focus==='south'))return '研究材料';
  if(page==='knowledge')return focus?.startsWith('mechanisms')?'制度依据':'参考资料';
  if(page==='policy')return ['15fyp','cn-plans','intl-plans','plan-compare'].includes(focus)?'规划资料':'政策资料';
  return page==='graph'?'研究资料':'';
}
function mast(o){const facts=(o.facts||[]).map((([l,v,u])=>"<div><dt>"+esc(l)+"</dt><dd>"+v+(u?"<small>"+esc(u)+"</small>":"")+"</dd></div>")).join("");
return'<header class="pg-mast"><div class="pg-copy"><div class="pg-kicker">'+esc(o.kicker)+(o.toolId?usageBadge(o.toolId):o.badge==="real"&&o.material?'<span class="pg-badge">'+esc(o.material)+'</span>':o.badge?badge(o.badge==="real"):"")+"</div><h1>"+esc(o.title)+'</h1><p class="pg-lead">'+(o.lead||"")+"</p></div>"+(facts?'<dl class="pg-facts">'+facts+"</dl>":"")+"</header>"}
function setText(selector,value){const el=main.querySelector(selector);if(el)el.textContent=value}async function atlasLead(){try{const response=await fetch("./assets/public-data/generation.json");if(!response.ok)return;const monthly=(await response.json()).frequencies.monthly;const i=monthly.periods.length-1,last=monthly.periods[i];const j=monthly.periods.indexOf(Number(last.slice(0,4))-1+last.slice(4));const metric=name=>monthly.metrics[name]||{};let total=0,renew=0,now=0,before=0,count=0;for(const[code,values]of Object.entries(metric("total"))){if(!Number.isFinite(values[i]))continue;count++;total+=values[i];renew+=(metric("wind")[code]?.[i]||0)+(metric("solar")[code]?.[i]||0);if(j>=0&&Number.isFinite(values[j])){now+=values[i];before+=values[j]}}if(!count)return;const yoy=before?(now/before-1)*100:NaN;setText("[data-lead]",last.slice(0,4)+"年"+Number(last.slice(5))+"月，"+count+" 个省级地区总发电量合计 "+fmt(total,0)+" 亿千瓦时"+(Number.isFinite(yoy)?"，同比"+(yoy>=0?"增长":"下降")+fmt(Math.abs(yoy))+"%":"")+"；风电和太阳能发电量合计占 "+fmt(renew/total*100)+"%。")}catch{}}async function seriesFacts(){try{const table=await window.LabSeriesBrowser.catalog();setText('[data-fact="count"]',fmt(table.seriesCount,0));setText('[data-fact="obs"]',fmt(table.observationCount/1e4,1)+"万")}catch{}}function toolIndex(mount){window.LabBatch8PowerEcon.renderToolIndex(mount,tools,toolCard)}const views={
 methods(focus){return {title:Object.hasOwn(rtNames,focus)?rtNames[focus]:rtNames.home,lead:'',
   run:m=>window.LabResearchTools.render(m,location.hash,tools,data)}},
 directory(){return{kicker:"研究工具",title:"功能与页面索引",
   lead:"点击功能或地址打开页面，可导出筛选结果。",
   run:m=>window.LabDirectory.render(m,window.LabTopics.sections,key=>{
     const [page,focus]=key.split("/");
     if(page==="overview")return "总览";
     if(page==="hotspot")return window.LabHotspot.title(focus);
     return views[page](focus).title
   })}},
 data(focus){if(focus==="calendar")return{title:"数据发布日历",run:m=>window.LabBatch1Hub.renderReleaseCalendar(m)};if(focus==="updates")return{kicker:"数据管理",title:"统一数据更新中心",lead:"检查资料期、来源与缺项，补录数据后核对预测变化。",run:m=>window.LabUpdates.mount(m)};if(focus==="sources-nav")return{kicker:"资料检索",title:"一手数据源导航",lead:"按机构、地区或指标查找发布网站，核对统计范围和更新频率。",run:m=>window.LabBatch1Hub.renderPrimarySourcesNav(m)};if(focus)return{kicker:"数据体系",title:"统计数据表",lead:"按指标和时期查阅站内整理的统计序列，保留每期原表链接，可下载原始 CSV。",run:m=>window.LabResources.dataset(m,focus)};return{kicker:"数据体系",title:"数据目录与检索",lead:"按指标、地区和资料类别检索。可前往更新中心核对缺项和修订记录。",facts:[["数据板块","15","类"],["全球/分省","35国·31省"]],run:m=>window.LabDataHub.render(m)}},econ(focus){
  if(focus==='south')return {kicker:'电力看经济 · 区域研究',title:'南方五省区用电与经济运行',badge:'real',
    lead:'分别核对当月和累计数据。经营区发布值与分省加总分列，累计差分不替代单月直接观测。',facts:[],
    run:m=>window.LabBatch4Econ.renderSouthernStudy(m)};
  const ms=data().metaStats||{};const pCnt=String(ms.econProducts||12);const eCnt=String(ms.econEmergingSubsectors||6);
const latestYm=String(ms.monthlyBriefLatestMonth||"待核");return{kicker:"数据体系 · “电力看经济”高频监测专区",title:"分行业用电与工业生产监测",badge:"real",lead:"对照分行业用电增速及其对全社会用电增长的拉动，跟踪 "+eCnt+" 类新动能指标、"+pCnt+" 类重点工业品产量和同期气温、降水变化。",facts:[["工业品/新动能",pCnt+"·"+eCnt,"项"],["全国用电实绩",data().homeDemand?.monthly?.periodId||"待核"],["电经联合对账",latestYm]],run:m=>window.LabBatch4Econ.renderEconMonitor(m)}
},demand(focus){if(typeof focus==="string"&&(focus==="cn"||focus.startsWith("cn-"))){return{kicker:"数据体系 · 国内分省用电",title:"全国及 31 省区全社会用电量与发用电平衡",lead:"全国用电实绩采用国家能源局公布值。分省资料按各地公布进度更新，1—2月合并列示。全社会用电量与规模以上工业发电量的差额不能直接作为跨省交换电量。",facts:[["覆盖省区","31","个"],["全国用电实绩",data().homeDemand?.monthly?.periodId||"待核"],["南方五省区共同期","2026-10"]],run:m=>window.ElectricityDemand.render(m,focus)}}return{kicker:"数据体系 · 全球与31省用电",title:"全球主要国家与国内各省区用电需求全景",lead:"整合 Ember 全球电力年度/月度需求数据库（2000—2026-11）、OWID/Energy Institute 人均用电与跨境净输入序列、美国 EIA 与欧盟 Eurostat 终端分部门售电表，以及中国国家能源局与 31 个省级行政区全社会用电量，支持全球 35 个主要经济体与国内 31 省区一键切换对标。",facts:[["全球经济体","35","个"],["国内省区","31","个"],["月度追踪至","2026-11"]],run:m=>window.ElectricityDemand.render(m,focus)}},world(focus){if(typeof focus==="string"&&(focus==="elec"||focus.startsWith("elec-"))){return{kicker:"数据体系 · 各国电气化率",title:"全球主要国家电气化率与分部门演进",lead:"融合 IEA/Enerdata 全球终端能源平衡表（2000—2025）、中电联《中国电气化年度发展报告 2026》（中国 2025 年终端用能电气化率达 29.5%，超越欧美主要经济体）、欧盟 Eurostat/Ember 分部门电气化库与美国 EIA 终端能源表，系统横比全球 35 个主要经济体的终端电气化率、工业/建筑/交通三大部门电气化水平、清洁终端电气化率及 2015—2026 新车电动化渗透率。",facts:[["覆盖经济体","35","个"],["时间跨度","2000–2026"],["终端部门","工·建·交"]],run:m=>window.WorldEnergy.render(m,focus)}}return{kicker:"数据体系 · 各国能源与电气化",title:"全球主要国家能源与电力全景",lead:"融合 Energy Institute《世界能源统计年鉴 2026》（OWID 新版目录）与 Ember 全球电力月度/年度数据库，系统跟踪亚太、东南亚（新、马、泰、印尼、越、菲）、北美、欧洲、中东欧亚与新兴市场共 31 个主要国家及全球、G20、欧盟、东盟 4 大基准的一次能源消费结构、煤油气自给率、电力装机容量（GW）、发电结构（TWh）及 2026 年最新月度电力动态。",facts:[["国家与基准","35","个"],["年度跨度","2010–2025"],["月度电力至","2026-11"]],run:m=>window.WorldEnergy.render(m,focus)}},energy(focus){const synced=[data().energy,data().provinces].map((d=>d?.sync?.lastSuccess||d?.asOf||"")).filter(Boolean).sort().at(-1)||"";return{kicker:"数据体系 · 燃料供给与价格",title:"一次能源供给与价格",lead:priceLead()+"本页收录全球及主要资源国（美、俄、沙、澳、印、印尼、加、挪、卡等）、中国和南方五省区共 "+allSeries().length+' 组煤油气产量与国际基准价格序列，每天 05:30 自动检查更新。另可前往 <a href="#supply/coal-lng">保供与气象水文专区 ↗</a> 查看电煤库存可用天数、秦广海运运价、广东三大接收站 LNG 挂牌价与冷暖度日数联动监测。',facts:[["指标序列",allSeries().length,"组"],["最近同步",esc(synced.slice(5,10)||"—")]],run:m=>{let id;try{id=decodeURIComponent(focus||"")}catch{id=""}window.LabIntel.render(m,"energy",id)}}},supply(focus){return{kicker:"数据体系 · 保供与气象水文",title:"气象水文度日数、燃料库存运价与南方五省电经监测",badge:"real",lead:"每日 06:40 自动衔接 Open-Meteo ERA5 十年期历史定版（2017—至今）、近期实况与未来 14 天预报，计算 10 大负荷中心冷暖度日数（CDD/HDD）及澜沧江、金沙江、红水河、乌江四大水电流域降水距平；同步盘活站内 180 条存量序列中的电煤日耗与库存可用天数、秦广线海运运价、供粤三大接收站 LNG 挂牌价、南方五省区经济与分电源实绩，并附 12 组常用统计口径说明。",facts:[["气象与流域站","14","个"],["存量联动序列","180","项"],["口径对照","12","组"]],run:m=>window.LabSupplyMonitor.render(m,focus)}},literature(focus){return{kicker:"深度研究 · 文献与基准参数",title:"学术文献题录跟踪与关键技术经济参数库",lead:'每周自动跟踪 OpenAlex、Crossref 国内外核心电力与能源经济期刊及 arXiv（eess.SY）最新论文题录摘要，并定期归集 IEA、EIA、Ember、NREL ATB、LBNL、NERC LTRA、ENTSO-E ERAA 与国内权威机构公开报告附表；收录经核对公开报告与政策原文的 6 大类 36 项技术经济基准参数表及 data/ingest 准入红线规范。另可前往 <a href="#tools/params">定量工具 · 技术经济参数对比 ↗</a> 执行区间可视化横比与导出。',facts:[["期刊与权威报告","10+","套"],["已核录基准参数","36","项"],["更新机制","待审把关"]],run:m=>window.LabLiteratureHub.renderLiterature(m,focus)}},"short-term"(focus){const ms=data().metaStats||{};const stCnt=String(ms.shortTermReports||11);return{kicker:"深度研究 · 短期供需与迎峰保供跟踪专报",title:"国内外重点区域短期电力供需形势与迎峰保供跟踪专报（"+stCnt+" 篇）",badge:"real",lead:"与 49 篇中长期（2030/2035/2060）趋势专论严格分层：国内设 9 篇高频保供专报（全国总体、南方区域总体、粤桂滇黔琼五省区，以及主要矛盾截然不同的华东受端［外来电落地与无光晚峰顶峰］与华北/西北送端［跨区直流外送、供热期“以热定电”调峰刚性与午间消纳受阻］独立成篇）；国外贴合官方月度统计普遍滞后 1—2 个月的客观频次，设 2 篇国际重点电网季度专报（欧美电网冬季充裕度、日印及东南亚电网季度供需），均支持一键导出白底 A4 PDF。",facts:[["国内高频专报","9","篇"],["国际季度专报","2","篇"],["受端/送端拆分","华东·西北"]],run:m=>window.LabBatch5ShortTerm.renderShortTermReports(m,focus)}},trends(focus){return{kicker:"深度研究 · 现状与趋势专论",title:"全球及主要国家分领域现状与趋势六维深度专论",lead:"按七个地区和七个领域对照历史变化、结构差异与发展趋势。正文由模型辅助起草，统计表、规划目标和预测情景应分别核对，引用前请查阅对应来源。",facts:[["六维专论矩阵","7×7","篇"],["研究维度","6","项"],["白底导出图表","6","套"]],run:m=>window.LabDomainTrends.render(m,focus)}},knowledge(focus){const ms=data().metaStats||{};const tCnt=String(ms.knowledgeTerms||30);const mCnt=String(ms.knowledgeMechanisms||15);const tbCnt=String(ms.knowledgeTables||3);const cCnt=String(window.LabKnowledgeSources?.items?.length||ms.knowledgeCases||250);const nCnt=String(ms.kgNodes||600);const eCnt=String(ms.kgEdges||807);if(typeof focus==="string"&&(focus==="terms"||focus.startsWith("terms-"))){const preTheme=focus==="terms"?"":focus.slice(6);return{kicker:"知识专栏 · 专业名词与统计口径",title:"能源电力供需高频专业名词与统计口径辨析（首批 "+tCnt+" 项）",badge:"real",lead:"聚焦每周撰写供需月报、迎峰保供专报与“十五五”规划对标最易混淆的高频专业概念，按供需分析六大主题系统梳理核算公式、权威统计归口、常见误用偏差量级与实操准则，并逐条挂载知识图谱规范实体编码。",facts:[["首批核心词条",tCnt,"项"],["供需主题边界","6","大类"],["图谱实体挂载","100","%"]],run:m=>window.LabBatch1Hub.renderKnowledgeTerms(m,preTheme)}}if(typeof focus==="string"&&(focus==="mechanisms"||focus.startsWith("mechanisms-"))){const preFilter=focus==="mechanisms"?"":focus.slice(11);return{kicker:"知识专栏 · 制度与政策依据",title:"核心市场、价格与绿证核算机制详解（首批 "+mCnt+" 项）",badge:"real",lead:"按卡片注明的校验状态查阅依据，修订待审内容以现行原文为准。覆盖天然气上下游价格联动、电煤长协双轨、全国统一电力市场“1+N”、省间现货、南方区域现货、136号文新能源全面入市（2025年6月1日划断）、煤电抽蓄容量电价、绿证全覆盖（存量水电无偿划转边界）及非化石能源消费跨省抵扣机制。",facts:[["制度机制卡",mCnt,"张"],["必填核验要素","3","项/卡"],["周三新规巡检","只提醒不改写"]],run:m=>window.LabBatch1Hub.renderKnowledgeMechanisms(m,preFilter)}}if(typeof focus==="string"&&(focus==="tables"||focus.startsWith("tables-"))){const preTbl=focus==="tables"?"":focus.slice(7);return{kicker:"知识专栏 · 逐格一手溯源经验表",title:"能源电力供需通用经验结论速查表（首批 "+tbCnt+" 张高频表）",badge:"real",lead:"先行整编日常使用频次最高的 3 张通用经验表：表 1（全国及 27 个重点省级电网夏峰降温、冬峰采暖占比与 1℃ 气温弹性）、表 2（电煤与现货 LNG 价格波动向发电成本及现货分时电价传导系数）、表 8（春节假期不同产业结构省份负荷回落深度与元宵复工规律）。严格执行一手出处链接绑定，暂无公开一手披露的单元格一律如实标“待核”。",facts:[["先行上线核心表",tbCnt,"张"],["一手溯源单元格","67","格"],["如实标待核格","90","格"]],run:m=>window.LabBatch1Hub.renderEmpiricalTables(m,preTbl)}}return{kicker:"知识",title:"供需知识与关联检索",badge:"real",lead:"查阅统计口径、政策机制与经验数据。图谱中的 "+eCnt+" 条关系可追溯到对应条目和资料来源。",facts:[["名词口径 / 机制",tCnt+"·"+mCnt,"项"],["经验表 / 实证库",tbCnt+"表·"+cCnt,"篇"],["知识图谱节点",nCnt,"个"]],run:m=>window.LabBatch1Hub.renderKnowledgeOverview(m)}},graph(focus){let nodeId="";try{nodeId=decodeURIComponent(focus||"")}catch{nodeId=""}const ms=data().metaStats||{};const nCnt=String(ms.kgNodes||600);const eCnt=String(ms.kgEdges||807);const pCnt=String(data().policies?.stats?.total||ms.policiesTotal||118);return{kicker:"深度研究 · 领域知识图谱",title:"能源电力供需领域知识图谱与传导路径穿透",badge:"real",lead:"严格遵循“一期纯规则精确映射、零自由文本猜测误差”原则，离线编译全站 242 条统计序列、40 项权威技术经济参数、"+pCnt+" 份国家政策正文引用文号演进链与国家投入产出表 16 部门上游高耗电消耗关系，生成 "+nCnt+" 个规范实体与 "+eCnt+" 条 100% 可机械验证的有向三元组；仓库本地托管零外部 CDN 依赖的 1—2 跳局部关联子图与确定性传导路径追踪器。",facts:[["规范实体节点",nCnt,"个"],["确定性有向边",eCnt,"条"],["单视图渲染上限","28","节点"]],run:m=>window.LabKnowledgeGraph.renderExplorer(m,nodeId)}},ontology(){const ms=data().metaStats||{};const cCnt=String(ms.ontologyCategories||7);const nCnt=String(ms.ontologyEntities||ms.kgNodes||600);const eCnt=String(ms.kgEdges||807);return{kicker:"深度研究 · 图谱标准词表",title:"能源电力供需领域知识图谱标准实体词表",lead:"预先规范地理与电网/流域区域、国民经济归并行业、一次能源与关键矿产、源荷储技术主体、市场机制与国家政策、核心期刊与机构源、统计观测序列与技术经济参数共七大类唯一实体编码，并锁定一期四类 100% 结构化可机械验证的有向关系规则。",facts:[["标准实体大类",cCnt,"类"],["规范编码实体",nCnt,"项"],["确定性有向边",eCnt,"条"]],run:m=>window.LabLiteratureHub.renderOntology(m)}},atlas(focus){return{kicker:"分省数据",title:"中国 31 省电力供需地图",lead:"按省比较用电、发电和气象资料，负荷温敏按公开资料逐项标注。<span data-lead>在南方五省区还可查看煤、油、气产量。</span>",facts:[["省级地区","31","个"],["分析视角","4","维"],["月度序列起始","2016","年"]],run:m=>{m.innerHTML='<div class="pg-dark"><section class="db-map" id="atlas-map" aria-label="全国分省发电与南方五省区专题地图"></section></div>';window.LabMap.render(m.querySelector("#atlas-map"),focus);atlasLead()}}},load(focus){if(focus==="risk")return{title:"五省区迎峰风险推演",lead:"核对电力电量，比较跨省措施和连续保供能力。",run:m=>window.PeakRiskUI.mount(m)};if(focus==="tracking")return{title:"预测留档与实绩核对",lead:"核对供需实绩和送受电偏差。",run:m=>window.ForecastLogUI.mount(m)};if(focus==="scenarios")return{kicker:"用电预测",title:"研究情景管理与对比",lead:"统一调整需求、气温、项目与供给假设，保存研究包，恢复后核对电量和迎峰结果。",run:m=>window.LabScenarioUI.mount(m)};if(focus==="updates")return{kicker:"用电预测",title:"月度资料更新与核对",lead:"补充全国及五省区用电、分项、工业和气温资料。按资料日期回看各期数据与试算结果。",run:()=>{}};if(focus==="projects")return{kicker:"数据体系 · 电力需求预测",title:"产业项目与用电增量核算",lead:"按投产进度估算用电增量，核对同期基数和近期趋势已含的项目电量。",facts:[["计划试算","4","项"],["核查资料","7","项"],["行业检验","28","个月"]],run:m=>window.ProjectStudy.render(m)};if(focus==="cities")return{kicker:"数据体系 · 负荷研究",title:"多城市气温加权与用电预测择优",lead:"对比省会气温、多个城市平均气温指标和人口加权指标，逐月检验不同省区的用电预测。",facts:[["城市代表点","27","个"],["气温月表","215","期"],["单月回测","28","期"]],run:m=>window.CitiesStudy.render(m)};if(focus==="climate")return{kicker:"数据体系 · 负荷研究",title:"气温敏感性与用电增量分解",lead:"分地区核对制冷、采暖、春节错期和工业增速变化对用电增量的影响，比较不同冷暖条件下的月度用电量。",facts:[["用电实绩","2026","年10月"],["完整气象年","35","年"],["单月回测","28","期"]],run:m=>window.ClimateStudy.render(m)};if(focus==="sector")return{kicker:"数据体系 · 电力看经济",title:"分行业用电预测与偏差分解",lead:"对照全国、广西和海南的用电分项，检查哪些行业高估或低估，检验五省区按月选择经济指标的效果。",facts:[["广西细分行业","7","个"],["可比单月","28","期"],["经济指标检验","5","省区"]],run:m=>window.SectorStudy.render(m)};if(focus==="national")return{kicker:"数据体系 · 负荷研究",title:"全国全社会用电量预测",lead:"根据全国月度用电资料推算当年和次年用电量，核对分产业增量、月度误差及跨年预测结果。",facts:[["实绩截至","2026","年10月"],["月度回测","28","期"],["预测至","2027","年12月"]],run:m=>window.NationalStudy.render(m)};if(focus==="industry")return{kicker:"数据体系 · 电力看经济",title:"五省区产业用电与预测检验",lead:"对照规上工业增加值、重点产品产量与用电增速，逐月检验加入经济指标后的预测误差。",facts:[["涉及省区","5","个"],["可比单月","28","期"],["资料截至","2026","年10月"]],run:m=>window.IndustryStudy.render(m)};if(focus==="monthly")return{kicker:"数据体系 · 负荷研究",title:"南方五省区月度用电与预测",lead:"按同月实绩检验预测方法，核对单月与累计数据，分省测算当年剩余月份及下一年用电量。",facts:[["同组序列","5","省区"],["可比单月","28","期"],["数据截至","2026","年10月"]],run:m=>window.MonthlyStudy.render(m)};if(focus==="match")return{kicker:"数据体系 · 负荷研究",title:"新能源消纳与源荷时序匹配",lead:"按同一时刻计算风光直供、储能充放电和两地互济，分开核对午间余电与晚峰支援。可选择南方五省区模型情景，也可导入本地逐时曲线。",facts:[["模型情景","5","省区"],["时段间隔","1","小时"],["对照方案","5","组"]],run:m=>window.MatchStudy.render(m)};if(focus==="compare")return{kicker:"数据体系 · 负荷研究",title:"国内外典型电力系统负荷对比",lead:"对照午间低谷、晚峰和连续三小时爬坡，检验短期负荷预测方法。五省区采用模型曲线，境外电网按运营商时标汇总。",facts:[["南方区域","5","省区"],["公开电网","18","组"],["预测检验","2","组"]],run:m=>window.PublicLoad.render(m,focus)};if(typeof focus==="string"&&(focus==="dc"||focus.startsWith("dc-"))){return{kicker:"数据体系 · 数据中心负荷",title:"全球数据中心与算力负荷曲线",lead:"整合国内（长三角、广东韶关、河北张家口）、东南亚（新加坡、马来西亚柔佛）与欧美（北弗吉尼亚、LBNL 国家实验室标定及丹麦机房电表实测）共 9 组算力中心总负荷、IT 设备功率与制冷 PUE 时序，另附爱尔兰全国数据中心 44 个季度独立抄表序列与 532 座亚太算力项目台账。",facts:[["算力曲线","9","组"],["覆盖区域","国内·东南亚·欧美"],["开源数据源","14","套"]],run:m=>window.PublicLoad.render(m,focus)}}if(typeof focus==="string"&&(focus==="hvac"||focus.startsWith("hvac-"))){return{kicker:"数据体系 · 降温采暖负荷",title:"全球空调降温与电采暖负荷曲线",lead:"整合国内（多朝向办公房间实测、粤港澳大湾区广东电网、京津冀夏冷冬暖双峰）、东南亚（泰国曼谷 CU-BEMS 31 台独立空调分项电表实测、新加坡 NUS 热带校舍与公寓实测）及欧美（美国 NREL/CityLearn 湿热区与加州 ResStock 户用拆分、得州 ERCOT 与法国 RTE 2025—2026 电网基线剥离、德国 OPSD When2Heat 热泵电采暖与动态 COP）共 10 组逐时曲线，另附四大电网气温 V 型弹性散点与 15 套 GitHub 开源仓库索引。",facts:[["冷热曲线","10","组"],["覆盖区域","国内·东南亚·欧美"],["开源数据源","15","套"]],run:m=>window.PublicLoad.render(m,focus)}}return{kicker:"数据体系 · 负荷曲线",title:"国际电网与新型负荷实测曲线",lead:"收录北美（含北弗吉尼亚算力走廊 PJM-DOM、CAISO、PJM、ERCOT、MISO、ISO-NE、NYISO、BPA）、欧洲（德、法、英、西、意、比、瑞）及亚太（日本东京、澳大利亚 NSW1 与 VIC1）共 18 个电力系统 2025 至 2026 年最新实测负荷。支持一键切换查看全球数据中心算力负荷与空调降温/电采暖负荷专区。",facts:[["电力系统","18","个"],["时间跨度","2025–2026"],["采样间隔","5–60","分钟"]],run:m=>window.PublicLoad.render(m,focus)}},series(focus){return{kicker:"数据体系 · Wind历史序列",title:"Wind 历史统计序列库",lead:"<span data-lead>公开发布和获准公开的 Wind 摘取数据，覆盖用电与行业、发电量、经济活动、气象、电源装机、电煤库存和燃料价格等主题。</span>可按主题、地区和关键词筛选，查看走势，按日期查询并逐项下载 CSV。",facts:[["指标",'<span data-fact="count">180</span>',"项"],["观测",'<span data-fact="obs">9.5万</span>',"条"]],run:m=>{window.LabResources.series(m,focus);seriesFacts()}}},policy(focus){const ms=data().metaStats||{};const domCnt=String(ms.domesticPlans||19);const intlCnt=String(ms.internationalPlans||42);if(focus==="15fyp"){return{kicker:"政策与规划 · “十五五”能源与新型电力系统深度剖析",title:"国家“1+6”顶层体系、两网路线图与全国 31 省区“十五五”规划全景剖析",badge:"real",lead:"系统解构《新型能源体系建设“十五五”规划》（884号文）、《新型电力系统建设“十五五”规划》（942号文）及五部专项规划的五大底层范式跃迁与15项法定核心指标，横比国家电网与南方电网2030落地指标，并将全国 31 个省区市按源荷禀赋划分为四大功能阵营，逐省剖析2025实绩底盘、2030规划锚点、一号供需矛盾与源网荷储市破局路径。",facts:[["国家顶层规划","1+6","部"],["省级全景覆盖","31","省区"],["2030总装机/储能","54·3.0","亿kW"]],run:m=>window.LabBatch3Planning.render15FypPanorama(m)}}if(focus==="cn-plans"){return{kicker:"政策与规划 · 国内五年规划结构化台账",title:"国内顶层制度、国家与 15 省区“十四五”“十五五”能源电力规划台账（"+domCnt+" 套）",badge:"real",lead:"弥补“有单篇政策、无结构化规划台账”的组织缺口：先行完整建档国家顶层法律与“十四五”“十五五”总体及专项规划（4套）、南方五省区（粤桂滇黔琼 5套）与国内十大代表性对标省份（苏浙鲁川鄂皖蒙晋甘新 10套），逐套打通“十四五原定目标 → 中期评估演进 → 2025收官实绩（对齐站内31省实测库）→ 十五五公开目标与方向”，并附官方目录页、直达页与 archive.org 存档备份三重链接。",facts:[["国内规划台账",domCnt,"套"],["国家/南网/对标","4·5·10","套"],["2025实绩对齐","100","%"]],run:m=>window.LabBatch3Planning.renderDomesticPlans(m)}}if(focus==="intl-plans"){return{kicker:"政策与规划 · 国外能源电力战略规划",title:"国外主要经济体、新兴增长地区与国际组织能源电力战略规划库（"+intlCnt+" 份）",badge:"real",lead:"按第一梯队（美、欧、日、韩 19份）与第二梯队（南亚印度、东盟与东南亚、澳加中东拉美南非及 IEA/IRENA/Ember 全球基准 23份）分层建档。跨国对标显式标注公历年与财年（如日、印4月起财年，澳7月起财年）及发电量/全社会用电/终端售电分母边界，逐份配齐双重官方链接、archive.org 存档兜底与周三凌晨非阻塞外链巡检。",facts:[["国外战略规划",intlCnt,"份"],["第一/第二梯队","19·23","份"],["防断链三重链接","100","%"]],run:m=>window.LabBatch3Planning.renderInternationalPlans(m)}}if(focus==="plan-compare"){return{kicker:"政策与规划 · 跨省跨国目标对标",title:"国内 19 套与国外 42 份能源电力中长期规划目标横向对比总表",badge:"real",lead:"一屏横向对照国内国家及 15 个重点省区“十四五”收官完成实绩与“十五五”主攻方向，以及全球主要经济体 2030 / 2035 / 2050 清洁电力目标、负荷增长与充裕度保供机制差异。",facts:[["覆盖规划总规模",String(Number(domCnt)+Number(intlCnt)),"套"],["国内跨省对比",domCnt,"行"],["国际跨国对比",intlCnt,"行"]],run:m=>window.LabBatch3Planning.renderPlanComparisonMatrix(m)}}const pol=data().policies||{};const items=pol.items||[];const totalCount=pol._isStub?pol.stats?.total??items.length:items.length;const reviewedCount=pol._isStub?pol.stats?.reviewed??items.filter((p=>p.reviewStatus==="reviewed")).length:items.filter((p=>p.reviewStatus==="reviewed")).length;const offTotal=pol._isStub?pol.stats?.offTotal??0:items.reduce(((n,p)=>n+(p.interpretations?.official?.length||0)),0);const expTotal=pol._isStub?pol.stats?.expTotal??0:items.reduce(((n,p)=>n+(p.interpretations?.expert?.length||0)),0);const latest=[...items].sort(((a,b)=>String(b.date).localeCompare(String(a.date))))[0];return{kicker:"政策",title:"国家能源电力政策与研究要点",lead:"按主题、年份或条文检索政策，切换研究要点、权威解读和文件原文。"+(latest?.date?"最近收录于 "+dateLabel(latest.date)+"。":""),facts:[["已整理/收录",reviewedCount+"/"+totalCount,"份"],["官方解读",offTotal,"篇"],["专家与机构解读",expTotal,"篇"]],run:m=>{let id;try{id=decodeURIComponent(focus||"")}catch{id=""}if(data().policies?._isStub){m.innerHTML='<section class="li-view li-policy-view"><p class="li-document-status" role="status">正在按需加载国家能源电力政策五维研判与权威解读库…</p></section>';ensureChunk("policies").then((()=>{if(!m.isConnected)return;window.LabIntel.render(m,"policy",id)})).catch((()=>{if(m.isConnected)m.innerHTML='<section class="li-view"><div class="li-empty">政策分包暂未加载，请刷新页面重试。</div></section>'}));return}window.LabIntel.render(m,"policy",id)}}},views(focus){return window.LabViews.page(focus)},research(focus){return{kicker:"深度研究 · 方法与前沿",title:"研究方向与前沿方法",lead:"宏观经济、能源供需及两者交叉的 13 个研究方向，6 类前沿方法，以及平台的定量模型工具体系。每个方向写明研究问题、所需数据、方法和检验方式，并附国内外核心文献。",facts:[["研究方向","13","个"],["前沿方法","6","类"],["模型模块","8","个"]],run:m=>window.LabResearch.render(m,focus)}},briefs(focus){const ms=data().metaStats||{};const wkCnt=String(ms.weeklyBriefsCount??"—");const moCnt=String(ms.monthlyBriefsCount??"—");const spCnt=String(ms.specialBriefsCount??"—");return{kicker:"深度研究 · 定期报告与专题研究",title:"每周参阅、月度电力与经济简报及专项研究",badge:"real",lead:"按期查阅能源供需周报、月度电力与经济简报，以及算力、车网互动、绿氢和规划等专题。各期分别列示资料范围、来源和待核事项。",facts:[["周报",wkCnt,"期"],["月报",moCnt,"期"],["专项研究",spCnt,"篇"]],run:m=>window.LabBatch4Econ.renderMonthlyBriefs(m,focus)}},tools(focus){const t=tools.find((x=>x.id===focus));
if(!t)return{kicker:"定量工具",title:"分析专题与定量模型",
 lead:"按专题查看全国和南方五省区用电、负荷曲线与风光消纳，或按研究方法选择标准模型。",
 facts:[["分析专题",window.LabTopics.studies.length,"个"],["标准模型",tools.length,"项"]],run:toolIndex}
;
return{kicker:"定量工具 · "+t.type,title:t.tab,toolId:t.id,lead:esc(usageFor(t.id).note),run:m=>{
const mpHost=document.createElement("div");mpHost.id="tool-mp-host";mpHost.innerHTML=window.LabMethodPrinciples&&window.LabMethodPrinciples.render?window.LabMethodPrinciples.render(t.id):"";
const help = mpHost.querySelector("[data-mp-body]");
if(help && typeof help.insertAdjacentHTML === "function")help.insertAdjacentHTML("afterbegin",'<p class="tool-method-intro">'+esc(window.LabModelNotes?.[t.id]||t.body||t.title)+(t.plan?" "+esc(t.plan):"")+'</p>');const work=document.createElement("div");work.id="tool-work-body";if(t.id==="flex-demand"){const d=document.createElement("details");d.className="fx-method";d.innerHTML="<summary>查看方法、口径与使用范围</summary>";d.appendChild(mpHost);m.replaceChildren(work,d)}else m.replaceChildren(mpHost,work);if(window.LabMethodPrinciples&&window.LabMethodPrinciples.bind)window.LabMethodPrinciples.bind(mpHost);const b8Map={"pe-gap-elasticity":"peGapElasticity","pe-elasticity":"peElasticity","pe-shift-index":"peShiftIndex","pe-prosperity":"peProsperity","pe-anomaly":"peAnomaly","pe-chain-did":"peChainDid","pe-dea":"peDea","pe-did":"peDid","pe-midas-reconcile":"peMidasReconcile","pe-ramp":"peRamp","pe-reconcile":"peReconcile"};const paired={
 "pe-prosperity":["historicProsperity","peProsperity","固定历史窗口","近期共同月份检验"],
 "pe-did":["historicDid","peDid","事件前后对照","可比性检验与模拟冲击"],
 "pe-midas-reconcile":["rollingMidas","peMidasReconcile","滚动检验","样本内比较与条件试算"],
 "flex-demand":["hourlyFlex","flexDemand","逐时移峰与回补","典型日资源组合"],
 "green-power-carbon":["annualSupply","greenPowerCarbon","年度采购与逐时匹配","分省购电与排放情景"]
}[t.id];
if(paired){
 const alt=location.hash.endsWith("/compare");
 const target="#tools/"+t.id;
 work.insertAdjacentHTML("beforebegin",'<nav class="research-pair"><a href="'+target+'" '+(!alt?'aria-current="page"':'')+'>'+paired[2]+'</a><a href="'+target+'/compare" '+(alt?'aria-current="page"':'')+'>'+paired[3]+'</a></nav>');
 (b8Map[t.id]?window.LabBatch8PowerEcon:window.LabBatch7Tools)[paired[alt?1:0]](work);return
}
if(b8Map[t.id]){window.LabBatch8PowerEcon[b8Map[t.id]](work);return}if(t.id==="econ-coupling"){window.LabBatch7Tools.econCoupling(work);return}if(t.id==="leap-forecast"){window.LabBatch7Tools.leapForecast(work);return}if(t.id==="flex-demand"){window.LabBatch7Tools.flexDemand(work);return}if(t.id==="green-power-carbon"){window.LabBatch7Tools.greenPowerCarbon(work);return}if(t.id==="model-ensemble"){window.LabBatch7Tools.modelEnsemble(work);return}if(t.id==="weather-norm"){window.LabStep2Tools.weatherNorm(work);return}if(t.id==="lmdi-econ"){window.LabStep2Tools.lmdiEcon(work);return}if(t.id==="load-balance"){window.LabStep2Tools.loadBalance(work);return}if(t.id==="params"){window.LabStep2Tools.params(work);return}if(t.id==="midlong-forecast"){window.LabBatch6Forecast.renderMidLongForecast(work);return}if(t.id==="aidc-forecast"){window.LabAidc4Region.render(work);return}if(t.id==="fuel"){window.LabHotspot.tool(work,"hormuz-2026");return}const demo={econ:["行业贡献分解的方法演示（合成数据）","用一组合成数据说明贡献分解的计算步骤，可以自行调整各部门占比和增速。"],forecast:["高温与春节错期的方法演示（合成数据）","用合成样本演示高温增量和春节错期月间转移的计算，以及滚动回测的做法。"],security:["典型日逐时保供与移峰方法演示（合成算例）","平台 18 个电网与算力/暖通实测逐时负荷详见【数据 · 负荷曲线】；以下用典型日合成算例演示逐时平衡、工程投产错期与需求侧移峰步骤。"]}[t.id];work.innerHTML='<div id="tool-main"></div><details class="tool-demo"><summary>'+demo[0]+"</summary><p>"+demo[1]+'</p><div id="tool-demo"></div>'+(t.id==="security"?window.LabSolarExample.markup:"")+"</details>";if(t.id==="forecast"){
 const id=location.hash.split("/")[2];
 const host=work.querySelector("#tool-main");
 host.insertAdjacentHTML("beforebegin",'<nav class="research-pair" aria-label="选择起报口径"><a href="#tools/forecast" '+(!id?'aria-current="page"':'')+'>最新实绩滚动预测</a><a href="#tools/forecast/gd" '+(id?'aria-current="page"':'')+'>固定起报与分提前期检验</a></nav>');
 if(id)window.LabFixedOrigin.renderShortTermForecast(host);
 else window.LabBatch6Forecast.renderShortTermForecast(host);
}else if(t.id==="security"){window.LabScenarioUI.security(work.querySelector("#tool-main"))}else{window.LabRealTools[t.id](work.querySelector("#tool-main"))}const box=work.querySelector(".tool-demo"),host=work.querySelector("#tool-demo");box.addEventListener("toggle",(()=>{if(!box.open||host.childElementCount)return;if(t.id==="security"){window.LabScenario.render(host);work.querySelector("#solar-preset").addEventListener("change",window.LabSolarExample.draw);window.LabSolarExample.draw()}else window.LabMethods.render(host,t.id)}))}}}};const titles={overview:"研究总览",knowledge:"实证研究专题"};function moved(page,focus){if(page==="data"&&focus==="econ-monitor")return"econ";if(page==="resources"){if(!focus||focus==="data")return"data";return{observations:"series",products:"briefs",models:"tools"}[focus]||"data/"+focus}if(page==="experiment")return toolIds.includes(focus)?"tools/"+focus:"tools";return null}function renderTour(hash){const steps=tourSteps();const i=steps.findIndex((([dest])=>dest===hash));if(i<0)touring=false;tourbar.hidden=!touring;if(!touring){tourbar.replaceChildren();return}tourbar.innerHTML='<div class="tour-inner"><span class="tour-number">研究导览 '+(i+1)+" / "+steps.length+'</span><strong class="tour-question">'+steps[i][1]+'</strong><div class="tour-controls"><button data-step="back" '+(i===0?"disabled":"")+">上一步</button>"+(i<steps.length-1?'<button data-step="next">下一步 →</button>':"")+'<button data-step="exit">结束演示</button></div></div>';tourbar.querySelector(".tour-controls").addEventListener("click",(event=>{const step=event.target.dataset.step;if(step==="exit"){endTour();return}if(step==="back"&&i>0)location.hash="#"+steps[i-1][0];if(step==="next"&&i<steps.length-1)location.hash="#"+steps[i+1][0]}))}function endTour(){touring=false;location.hash="#overview";if(lastRoute==="#overview")render();one("#tour-start").focus()}const subbarClusters={
 policy:[["政策文件",["policy","load/lab/42"]],["规划与对标",["policy/15fyp","policy/cn-plans","policy/intl-plans","policy/plan-compare"]]],
 views:[["观点库",["views","views/press","views/broker"]],["报告与预测",["views/reports","views/compare"]]],
 knowledge:[["术语与机制",["knowledge","knowledge/terms","knowledge/mechanisms"]],["经验与案例",["knowledge/tables","knowledge/cases"]],["图谱与词表",["graph","ontology"]]],
 study:[
  ["研究任务",["load/lab/48","load/lab/68","hotspot/planning","load/scenarios"]],
  ["报告与成果",["briefs","short-term","trends","load/lab/49","load/lab/69"]],
  ["研究依据",["literature","research"]],["版本与验收",["load/lab/50","load/lab/70"]]
 ],
 data:[["检索与来源",["data","data/sources-nav","series"]],["专题数据",["demand","world","atlas","energy","supply","load","econ"]],["更新与发布",["data/updates","data/calendar"]]],tools:[
 ["电力看经济",["pe-gap-elasticity","pe-elasticity","econ","lmdi-econ","pe-shift-index"]],
 ["景气与产业链",["pe-prosperity","pe-anomaly","pe-chain-did","pe-did","pe-dea"]],
 ["用电预测",["forecast","midlong-forecast","model-ensemble","pe-midas-reconcile","pe-reconcile","weather-norm"]],
 ["产业与能耗",["pe-ramp","aidc-forecast","econ-coupling","leap-forecast","green-power-carbon"]],
 ["负荷与保供",["load-balance","flex-demand","fuel","security","params"]]
]};subbar.addEventListener('click',event=>{
  // 同页直达与页内按钮走同一套校验，切换分析步骤时保留试算边界和所选措施。
  if(document.body.dataset.route==='load/risk'&&!event.defaultPrevented&&!event.button&&
     !event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
    const path=event.target.closest('a')?.getAttribute('href');
    const step=path?.match(/^#load\/risk(?:\/([a-z]+))?$/);
    const target=step?main.querySelector('.pr-tabs [data-pr-tab="'+(step[1]||'inspect')+'"]'):
      path==='#load/tracking/execution'?main.querySelector('[data-pr-context] a[href="#load/tracking/execution"]'):null;
    if(target){
      event.preventDefault();
      target.click();
      return;
    }
  }
  const toggle=event.target.closest('[data-bn-toggle]');
  if(!toggle)return;
  const open=toggle.getAttribute('aria-expanded')!=='true';
  toggle.setAttribute('aria-expanded',String(open));
  toggle.textContent=open?'收起导航':'栏目导航';
});
function renderSubbar(group,current){
 if(window.LabTopics.byRoute.get(current)?.group===group){
  subbar.hidden=false;
  const detail=location.hash.slice(1).split('?')[0];
  subbar.innerHTML=window.LabTopics.bar(group,current,detail);
  return
 }
 if(group==="tools"){
  subbar.hidden=false;
  const names=new Map([...groups.tools.tabs,['methods','方法库'],['methods/cases','应用案例'],['methods/chat','课题选法'],['methods/studio','课题设计工作台'],['methods/theory','理论模型'],['methods/framework','分析框架'],['methods/policy','政策研究'],['methods/compare','多层次研判'],['methods/design','方案设计'],['tools','定量模型'],['directory','功能索引']]);
  const item=key=>`<a href="#${key}"${key===current?' aria-current="page"':""}>${esc(names.get(key))}</a>`;
  const caption=current.startsWith("tools/")?names.get(current):"按类别选择模型";
  const choices=subbarClusters.tools.map(([title,ids])=>
    `<div><b>${title}</b>${ids.map(id=>item("tools/"+id)).join("")}</div>`).join("");
  subbar.innerHTML=`<div class="model-nav rt-nav"><div class="rt-navlinks">${['methods','methods/cases','methods/chat','methods/studio','methods/compare','methods/design','tools','directory'].map(item).join('')}</div>
    <details><summary>${esc(caption)}</summary><div>${choices}</div></details></div>`;
  return
 }
 const g=groups[group];subbar.hidden=!g.tabs;if(!g.tabs){subbar.replaceChildren();return}let tabs=g.tabs.slice();if(group==="hotspot"&&!tabs.some(t=>t[0]===current)){
   current=["hotspot/review","hotspot/assessment","hotspot/changes","hotspot/calendar"].includes(current)?"hotspot/projects":
     ["hotspot/daily","hotspot/supply","hotspot/market"].includes(current)?"hotspot":"hotspot/topics";
 }
 const tabMap=new Map(tabs);const clusters=subbarClusters[group];
 if(clusters){
   subbar.innerHTML=window.LabTopics.grouped(clusters.map(([title,keys])=>[title,keys.map(k=>[k,tabMap.get(k)])]),current);
   return;
 }
 const linksHtml=tabs.map((([href,label])=>'<a href="#'+href+'"'+(href===current?' aria-current="page"':"")+">"+label+"</a>")).join("");const navHtml='<div class="subbar-inner"><span class="subbar-label">'+g.label+"</span>"+linksHtml+"</div>";
subbar.innerHTML=navHtml}// 无 Navigation API 时也为进入试算之前的路由编号，取消跨多页的后退可一次返回。
// 仅记录位置，历史条目中不包含试算参数或研究资料。
let historyPosition=0;
function markHistoryPosition(){
  if(window.navigation?.currentEntry?.index>=0||!Number.isSafeInteger(window.history?.length))return;
  const saved=history.state?.labPlanningIndex;
  if(Number.isSafeInteger(saved))historyPosition=saved;
  else history.replaceState({...history.state,labPlanningIndex:++historyPosition},'');
}
// 只记住本次从哪个研究页面进入工具，不读取或保存任何模型参数。
let researchOrigin='';
function trackResearchOrigin(page,hash){
  if(['tools','methods','directory'].includes(page))return;
  researchOrigin=/^load\/(?:monthly|national|industry|sector|climate|cities|projects|match|compare|scenarios|risk(?:\/(?:inspect|calibration|hydro|exchange|weather|boundary|actions|relief|endurance|cost|robust|repair))?|tracking(?:\/(?:execution|balance))?|lab\/(?:[3-6]\d|70))$/.test(hash)
    ?hash:'';
}
// 保供子页由工作台原位切换，pushState 不触发 hashchange。只同步导航，不重建试算。
window.LabSyncRiskRoute=()=>{
  if(document.body.dataset.route!=='load/risk')return;
  const hash=location.hash.slice(1);
  if(hash!=='load/risk'&&!hash.startsWith('load/risk/'))return;
  markHistoryPosition();
  trackResearchOrigin('load',hash);
  renderSubbar('balance','load/risk');
};
// 只允许已登记的模型子页面作为返回地址。研究参数、查询词及外站地址不进入链接。
const modelSubpage=/^#tools\/(?:forecast\/(?:gd|gx|yn|gz|hi|hn|cn)|midlong-forecast\/CSG|security\/gd-gas|fuel\/peak|(?:flex-demand|pe-prosperity|pe-did|pe-midas-reconcile|green-power-carbon)\/compare)$/;
let returnModel='';
window.LabReturnToModel=id=>returnModel.startsWith('#tools/'+id+'/')?returnModel:'';
function modelPath(id,related){
  const book=window.LabRolling?.book;
  const label=book?.title?'研究情景 · '+book.title:'研究情景与研究包';
  const back=researchOrigin&&researchOrigin!=='load/scenarios'
    ?'<a href="#'+esc(researchOrigin)+'">返回原研究页</a>':'';
  return '<nav class="bn-path" data-model-path aria-label="模型说明和研究情景">'+
    '<a href="#methods/read/'+esc(id)+'">模型说明与适用边界</a>'+
    '<a href="#'+esc(related[0])+'">'+esc(related[1])+'</a>'+back+
    '<a href="#load/scenarios">'+esc(label)+'</a>'+
    '<span>试算结果须核对口径后再采用。</span></nav>';
}
function mountResearchPage(mount,hash,getTitle){
  const task=window.LabWorkbench.mount(mount,hash,getTitle);
  const chooser=mount.querySelector('.lr-chooser');
  const families=mount.querySelector('.lr-nav');
  if(chooser?.insertBefore&&families){
    // 研究栏目已提供任务、草稿和研究包。旧工作台的六类切换收进原专题选择器。
    chooser.insertBefore(families,chooser.querySelector('.lr-sub'));
    mount.querySelector('.lr-shell')?.setAttribute('data-research-nav','');
    const study=window.LabWorkbench.parse(hash).current;
    if(study&&window.LabSelections)mount.querySelector('.lr-title')?.insertAdjacentHTML('beforeend',window.LabSelections.task(study));
    const round=study?.round;
    const key='load/lab/'+round;
    const item=window.LabDirectory.registry().find(r=>r.key===key);
    if(item&&!groups.study.tabs.some(([href])=>href===key)){
      const row=subbar.querySelector('.bn-row');
      if(row){
        subbar.querySelector('[aria-current]')?.removeAttribute('aria-current');
        const current=document.createElement('a');
        current.href='#'+key;
        current.setAttribute('aria-current','page');
        current.textContent=item.label;
        row.appendChild(current);
      }
    }
  }
  return task;
}
function reportPath(){
  return '<nav class="bn-path" data-report-path aria-label="研究记录与简报">'+
    '<strong>已发布简报</strong><span>本地草稿需导出留存，经核对后另行编发。</span>'+
    '<a href="#load/lab/49">整理简报草稿</a><a href="#load/lab/69">编制情景专报草稿</a>'+
    '<a href="#load/lab/70">核对版本与复核记录</a></nav>';
}
render._seq=0;function render(event){let hash=(location.hash||"#overview").slice(1);
if(hash==="workbench")hash="load/lab/48";
if(hash==="verify")hash="load/lab/70";
if(hash==="main-content"){main.focus();return}if(window.LabPlanningDesk?.allowNavigation?.()===false||window.LabWorkbench?.allowNavigation?.()===false)return;
markHistoryPosition();
document.body?.classList?.remove("report-mode");let[page,focus]=hash.split("/");const target=moved(page,focus);if(target){history.replaceState(history.state,"","#"+target);hash=target;[page,focus]=target.split("/")}if(!pageGroup[page])page="overview";if(page==="tools"&&!toolIds.includes(focus))focus=undefined;
 const route=hash==="tools/midlong-forecast/CSG"?hash:focus?page+"/"+focus:page;
 const previousHash=event?.oldURL?.includes('#')?'#'+event.oldURL.split('#')[1]:'';
 returnModel=route==='methods/read'&&modelSubpage.test(previousHash)&&previousHash.split('/')[1]===hash.split('/')[2]
   ?previousHash:'';
 trackResearchOrigin(page,hash);
 const topic=window.LabTopics.byRoute.get(route);
 const labPage=route==='load/lab',group=labPage||route==='hotspot/planning'?'study':topic?.group||pageGroup[page];
for(const a of document.querySelectorAll("[data-nav]")){if(a.dataset.nav===group)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")}document.body.dataset.page=page;document.body.dataset.group=group;document.body.dataset.route=route;const isKnowledgeTerms=page==="knowledge"&&typeof focus==="string"&&(focus==="terms"||focus.startsWith("terms-"));const isKnowledgeMechs=page==="knowledge"&&typeof focus==="string"&&(focus==="mechanisms"||focus.startsWith("mechanisms-"));const isKnowledgeTables=page==="knowledge"&&typeof focus==="string"&&(focus==="tables"||focus.startsWith("tables-"));const isKnowledgeCases=page==="knowledge"&&Boolean(focus)&&!isKnowledgeTerms&&!isKnowledgeMechs&&!isKnowledgeTables;const labKey="load/lab/"+hash.split(/[/?]/)[2];
const subCurrent=labPage?(groups.study.tabs.some(([key])=>key===labKey)?labKey:"load/lab/48"):topic?route:page==="tools"&&focus?"tools/"+focus:page==="hotspot"&&focus?"hotspot/"+focus:page==="data"&&["sources-nav","updates","calendar"].includes(focus)?route:page==="policy"&&["15fyp","cn-plans","intl-plans","plan-compare"].includes(focus)?"policy/"+focus:page==="views"&&(focus==="press"||focus==="cpnn"||focus==="zgnyb")?"views/press":page==="views"&&focus==="broker"?"views/broker":page==="views"&&(focus==="reports"||focus==="compare")?"views/"+focus:isKnowledgeTerms?"knowledge/terms":isKnowledgeMechs?"knowledge/mechanisms":isKnowledgeTables?"knowledge/tables":isKnowledgeCases?"knowledge/cases":page;window.LabResearchTools?.dispose();
renderSubbar(group,page==='methods'?(['links','read','framework','policy','theory'].includes(focus)?'methods':route):subCurrent);renderTour(hash);const cycle=page==='load'&&['updates','monthly','national','industry','sector','climate','cities','projects'].includes(focus);
const scenarioPage=route==='load/scenarios',logPage=route==='load/tracking',riskPage=route==='load/risk';
const shared=['project-core.js','tracking-impact.js','project-revisions.js','monthly-register.js','indicator-register.js','rolling-forecast.js','adaptive-forecast.js','research-scenarios.js','forecast-review.js','rolling-study.js','scenario-workbench.js'];
const study=scenarioPage||riskPage||logPage;
const needed=labPage?['lab-records.js','page-directory.js','lab-workbench.js']:study?['batch6-forecast.js']:cycle&&focus==='updates'?['release-window.js']:scriptsForRoute(page,focus);
if(study||page==='directory')needed.push('lab-records.js');
if(route==='tools/security')needed.push('solar-example.js');
if((labPage&&hash.split('?')[0].split('/')[2]!=='48')||cycle||study||route==='hotspot/assessment'||page==='tools'&&['forecast','security','midlong-forecast'].includes(focus))needed.push(...shared);
if(route==="data/updates")needed.push(...shared,"data-quality.js","data-updates.js");
if(study)needed.push('peak-calibration.js','peak-risk.js');
if(study)needed.push('interchange.js');
if(study)needed.push('endurance.js');
if(study)needed.push('cost-study.js');
if(study)needed.push('robustness.js');
if(study)needed.push('reinforcement.js');
if(study&&!riskPage)needed.push('relief.js');
if(riskPage||logPage)needed.push('hydro-forecast.js');
if(riskPage)needed.push('relief.js','peak-risk-ui.js');
if(scenarioPage||logPage)needed.push("study-package.js","forecast-log.js","supply-review.js","exchange-review.js",logPage?"forecast-log-ui.js":"study-package-ui.js");
// 保持总览的首屏开销。交互组件由实际用到它的栏目加载。
if(page==='atlas')needed.push('map-view.js');
if(window.LabStudio){
 if(page==='hotspot')needed.push('lab-reading.js');
 if(cycle&&['monthly','national'].includes(focus))needed.push('lab-trial.js');
 if((page==='econ'||page==='data')&&!focus)needed.push('lab-data.js');
 if(labPage||['views','methods','policy','knowledge','graph'].includes(page)||route==='load/compare')needed.push('lab-selections.js');
}
const allReady=needed.every(s=>loadedScripts.has(s)),navToken=++render._seq;
function loadRoute(host,draw){
  const current=()=>render._seq===navToken&&host.isConnected;
  const attempt=()=>(page==='methods'?Promise.all(needed.map(loadSingleScript)):ensureScripts(needed)).then(()=>{
    if(current())return draw();
  },()=>{
    if(!current())return;
    host.innerHTML='<div class="b1-loading" role="alert">栏目组件未能载入，当前标签页的研究记录仍保留。<button type="button" data-module-retry>重试</button>　<a href="#overview">回到首页</a></div>';
    if(labPage&&hash.split('/')[2]==='70'&&window.LabWorkbench?.inspectLocally){
      host.innerHTML+='<section class="lr-shell" data-lr-local></section>';
      window.LabWorkbench.inspectLocally(host.querySelector('[data-lr-local]'));
    }
    const retry=host.querySelector('[data-module-retry]');
    if(retry)retry.onclick=()=>{retry.disabled=true;retry.textContent='正在重试…';return attempt()};
  });
  return attempt();
}
let title=titles[page];if(page==="overview"){window.LabDashboard.render(main,tools,art,toolCard,focus);
// The monthly figure and initial news title render without waiting for the full brief.
const alerts=main.querySelector('[data-home-alerts]'),notes=main.querySelector('[data-home-brief]');
const hydrateHome=async()=>{
  if(!alerts?.isConnected||!notes?.isConnected||navToken!==render._seq)return;
  try{
    await Promise.all(['overview-brief.js','overview-ticker.js'].map(loadSingleScript));
    if(navToken===render._seq&&alerts.isConnected)await window.LabOverviewBrief.mount(alerts,notes);
  }catch{ /* keep the headline and direct links on network failure */ }
};
if(window.requestIdleCallback)window.requestIdleCallback(hydrateHome,{timeout:450});
else window.setTimeout(hydrateHome,0);
if(window.LabPublicMonthUpdates){
 ensureScripts(shared).then(()=>window.LabRolling.initialise()).then(()=>{
 const host=main.querySelector('[data-rr-home]');if(host&&render._seq===navToken)host.innerHTML=window.LabRolling.liveSummary()
 }).catch(()=>{const host=main.querySelector('[data-rr-home]');if(host)host.textContent='月度资料需核对，请查看更新页。'})
}
}else if(page==="hotspot"||isKnowledgeCases){main.innerHTML='<div class="bodywrap page-section"><div id="model-mount"></div></div>';const mount=main.querySelector("#model-mount");if(page==="hotspot"){title=window.LabHotspot.title(focus);if(allReady)window.LabHotspot.render(mount,focus,hash.split("/")[2]);else{mount.innerHTML='<p class="b1-loading" role="status">正在按需加载模块…</p>';loadRoute(mount,()=>window.LabHotspot.render(mount,focus,hash.split("/")[2]))}}else{title="公众号供需实证案例库";const subRoute=focus==="cases"?"":focus;if(allReady)window.LabKnowledge.render(mount,subRoute);else{mount.innerHTML='<p class="b1-loading" role="status">正在按需加载 250 篇公众号供需实证案例库…</p>';loadRoute(mount,()=>window.LabKnowledge.render(mount,subRoute))}} }else{const view=labPage?{title:window.LabWorkbench?.parse?.(hash)?.current?.title||'供需研究工作台',lead:'',run:m=>mountResearchPage(m,hash,key=>{const [p,f]=key.split('/');return p==='overview'?'总览':p==='hotspot'?window.LabHotspot.title(f):views[p](f).title})}:views[page](focus);
if(cycle){
  const original=view.run;
  view.run=async host=>{
    await window.LabRolling.mount(host,focus,original);
    if(focus==='monthly'||focus==='national')window.LabTrial?.attach(host,focus);
    if(focus==='updates')window.LabReleaseWindow.mount(host);
  };
  view.facts=[['月度资料','核对中','']];
}
const switchHtml=labPage||topic?"":contextSwitchBar(page,focus);
if(topic)view.kicker=topic.name;
const reading = ['briefs','short-term','trends'].includes(page)||(page==='econ'&&focus==='south');
const directCard=page==='knowledge'&&/^mechanisms-MECH-\d+$/.test(focus)
  ||page==='policy'&&hash.split('/')[2]==='document';
const masthead=mast({...view,material:evidenceLabel(page,focus)});
const header = labPage||page==='methods'||route==='data/calendar'?'':(reading && focus)||directCard
  ? '<details class="reading-intro"><summary>栏目说明与相关入口</summary>'+masthead+switchHtml+'</details>'
  : masthead+switchHtml;
const readerBar = reading ? '<div class="reading-actions"><button type="button" data-print-brief>打印本页摘要</button><button type="button" aria-pressed="false" data-reading-mode>汇报视图</button></div>' : '';
const related=view.toolId?['methods/links/'+view.toolId,'选用理论和分析框架']:
  page==='policy'?['methods/policy','开展政策分析']:
  page==='research'?['methods/design','编制研究方案']:
  page==='knowledge'||page==='graph'?['methods/theory','查看理论模型']:
  page==='literature'?['methods','按研究问题找方法']:
  page==='directory'?['methods','查找理论、框架与政策工具']:null;
const methodLink=view.toolId?modelPath(view.toolId,related):page==='briefs'?reportPath():related?'<a class="rt-bridge" href="#'+esc(related[0])+'">'+esc(related[1])+' →</a>':'';
main.innerHTML='<div class="bodywrap page-section'+(page==='methods'?' rt-page':'')+(view.toolId?' tool-detail':'')+((reading||directCard)?' report-reader':'')+'">'+readerBar+header+methodLink+'<div id="model-mount"></div></div>';

const mount=main.querySelector("#model-mount");
const readerButton = main.querySelector('[data-reading-mode]');
main.querySelector('[data-print-brief]')?.addEventListener('click',()=>window.print());
if (readerButton) readerButton.addEventListener('click',()=>{
  const enabled = readerButton.getAttribute('aria-pressed') !== 'true';
  readerButton.setAttribute('aria-pressed',String(enabled));
  readerButton.textContent = enabled ? '退出汇报视图' : '汇报视图';
  document.body.classList.toggle('report-mode',enabled);
  window.scrollTo({top:0,behavior:'instant'});
  readerButton.focus({preventScroll:true});
});
title=view.title;if(allReady)view.run(mount);else{mount.innerHTML='<p class="b1-loading" role="status">正在按需加载栏目组件…</p>';loadRoute(mount,()=>view.run(mount))}}document.title=title+" · 能源电力供需研究平台";if(lastRoute){main.focus({preventScroll:true});window.scrollTo({top:0,behavior:"instant"})}lastRoute="#"+hash}if(location.protocol==="file:")one(".file-hint").hidden=false;
one("#tour-start").addEventListener("click",(()=>{touring=true;if(!location.hash||location.hash==="#overview")render();else location.hash="#overview"}));document.addEventListener("keydown",(event=>{if(event.key==="Escape"&&!document.querySelector("dialog[open]")){if(touring)endTour();one('[data-reading-mode][aria-pressed="true"]')?.click()}}));one(".skip").addEventListener("click",(event=>{event.preventDefault();main.focus();main.scrollIntoView()}));window.addEventListener("hashchange",render);render()})();
