/* 专题工作台目录与当前页签的研究记录。只有明确纳入的记录才随研究包导出。 */
(function(root){
'use strict';
const groups=['供需与保供','用电预测','电力看经济','能源与政策','双碳与需求侧','数据与成果',"数据复核与更新","预测评价与情景","联合供需研判","产业与经济分析","电碳与调节资源","任务与成果"];
const modules=['Supply','Forecast','Economy','Resources','Carbon','Governance',"Quality","Outlook","Adequacy","Industry","Transition","Outcomes"];
const rounds=[
  [30,1,'保供资源兑现与提前准备时间','核对到煤时限、日供气与小时流量、储能可放电量和响应兑现后的替代需求。'],
  [31,1,'供需风险临界条件','固定其他条件，测算气温、来水、电源延期或净受入变化时供需余量触及边界的位置。'],
  [32,1,'供需风险日历','按样本日和小时核对资源兑现前后缺口，定位连续受限时段。'],
  [33,1,'供需历史事件复盘','将事前留档和同一时刻的实际观测配对，区分事件线索和可检验的预警。'],
  [34,2,'月度用电趋势与春节调整','核对近期增长、基数和春节错期调整，查看分月用电量变化。'],
  [35,2,'气象与经济因素融合预测','在同一起报期比较冷暖程度和滞后经济指标对应的变化。'],
  [36,2,'分行业与新增项目用电','核对分行业资料覆盖，识别新增负荷与存量预测可能重复的部分。'],
  [37,2,'预测模型滚动回测与优选','按省区和提前期核对样本外误差、有效起报次数及权重依据。'],
  [38,3,'宏观经济与用电监测','同表对照全国和五省区经济与用电变化，区分单月、累计及资料缺项。'],
  [39,3,'GDP 与用电增长差异','比较同一地区、同一报告期的增长差、用电弹性与分解依据。'],
  [40,3,'重点产业链用电监测','对照重点产品产量、行业用电与新兴产业指标，注明统计边界。'],
  [41,4,'一次能源供给与价格','按燃料、地区和统计期查看供给、进出口及价格变化。'],
  [42,4,'能源电力政策研究','查阅政策、附件和规划依据，对照适用范围、日期及待核实事项。'],
  [43,4,'全国分省供需地图','切换统计期与指标，比较各省规模和变化，单列缺数地区。'],
  [44,5,'发用电碳排放与送受电分解','分开发电和用电口径，核对跨省电量和排放转移。'],
  [45,5,'供需约束下的煤电替代','先核对保供缺口，再按可替代电量与排放因子测算减排空间。'],
  [46,5,'需求侧顶峰与调峰','核对资源可用时段、可兑现能力与移峰回补对负荷的影响。'],
  [47,6,'数据质量与模型证据','检查资料来源、统计月份、口径差异、缺项与历史验证依据。'],
  [48,6,'八个业务栏目与功能索引','按业务问题查找分析功能，可检索、打开对应页面并导出清单。'],
  [49,6,'研究简报与成果导出','将本次分析结果整理成可编辑简报，核对假设、单位与来源。'],
  [50,6,'平台验收与版本核对','核对模块、研究资料和验证证据，区分已核对项目和人工复测项。'],
  [51,7,"月表差异与纠偏复核","对照独立列报与累计差分，按差额大小逐笔核查，保留原值和纠偏依据。"],
  [52,7,"逐期出处与发布日期","追溯每期用电数据的原始出处和发布日期，登记待补或已核实的证据。"],
  [53,7,"增量更新与质量监控","检查台账接续、补录批次与修订范围，了解待复核事项的变化。"],
  [54,8,"回测样本与模型评价","比较相同时间范围和相同样本数量下的模型误差，单列累计差分推算值。"],
  [55,8,"春节错期与首两月用电拆分","比较春节错期与日历拆分对各月预测的影响，核对首两月总量。"],
  [56,8,"气象经济融合与敏感性","分别调整冷暖度日和工业景气假设，比较同一时期的用电量变化。"],
  [57,8,"分省模型选择与联合需求情景","选择分省预测方法，计算五省区月度用电相对基准的变化，传给保供分析。"],
  [58,9,"高温天气与负荷压力","将月度需求情景与负荷曲线衔接，比较极端天气下的分省用电和尖峰负荷。"],
  [59,9,"丰枯水情与水电供给","测算不同来水条件下的可用水电，查看水电变化对逐时供需平衡的影响。"],
  [60,9,"电源延期与供电能力","按投产进度和可用能力，核对延期影响的省区、时段和供电规模。"],
  [61,9,"跨省互济与保供方案","在同一窗口叠加负荷和电源变化，按可用余量和通道约束核对跨省互济后的缺口。"],
  [62,10,"产业景气与用电异动监测","对照工业生产和用电变化，识别偏离近期趋势的地区、时段和行业。"],
  [63,10,"经济与用电增长归因","按同期同口径比较经济与用电增速，区分分项贡献、结构变化和资料缺项。"],
  [64,10,"重点产业链与新兴负荷增量","对照重点产品产量和相关用电，测算新增负荷并核对重复计入风险。"],
  [65,11,"省间互济电量与碳排放转移","区分送端与受端电量、线损和排放责任，核对省间转移前后区域排放。"],
  [66,11,"保供约束下的煤电替代与两端排放","先满足供电和备用约束，再核对煤电替代空间及送受两端的排放变化。"],
  [67,11,"储能与需求响应联合调节","在同一组时段内对照充放电、移峰与回补，检查削峰效果及剩余缺口。"],
  [68,12,"研究任务与进度","按研究问题选择分析路径，核对已有结果、待更新专题和研究包保存状态。"],
  [69,12,"供需情景研究专报","选取同一研究中的有效成果，编辑分析、核对适用范围并导出专报。"],
  [70,12,"整体验收与核对记录","核对功能入口、版本清单和跨专题流程，分别留存自动检查与人工操作证据。"]
].map(([round,stage,title,description])=>Object.freeze({round,stage,title,description,group:groups[stage-1],
  file:'stage-'+modules[stage-1].toLowerCase()+'.js',global:'LabStage'+modules[stage-1]}));

const isObject=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const check=(ok,message)=>{if(!ok)throw Error(message)};
const copy=x=>x==null?null:JSON.parse(JSON.stringify(x));
const key=n=>{const s=String(n);check(/^(?:[3-6]\d|70)$/.test(s),'不支持的专题编号');return s};
function safe(v,depth=0){
  check(depth<=15,'专题参数嵌套层数超限');
  if(v===null||typeof v==='string'||typeof v==='boolean'||Number.isFinite(v))return;
  check(typeof v==='object','请核对参数中的数值和文本');
  for(const k of Object.keys(v)){
    check(!['__proto__','constructor','prototype'].includes(k),'无效的记录字段');
    safe(v[k],depth+1);
  }
}
// 短标识只用于页面过期提示。研究包完整性由原有 SHA-256 校验承担。
function token(obj){
  const str=JSON.stringify(obj,(_,x)=>isObject(x)?Object.fromEntries(Object.keys(x).sort().map(k=>[k,x[k]])):x);
  let h=2166136261;
  for(let i=0;i<str.length;i++)h=Math.imul(str.charCodeAt(i)^h,16777619);
  return str.length+'-'+(h>>>0).toString(36);
}
function measure(obj,size){
  safe(obj);check(JSON.stringify(obj).length<=size,'专题记录过大，请缩短内容或先单独导出明细');
}
function validate(v){
  check(isObject(v)&&v.version===1&&isObject(v.inputs)&&isObject(v.results)&&Object.keys(v).length===3,'专题记录格式不兼容');
  measure(v,1500000);
  for(const [k,item] of Object.entries(v.inputs)){key(k);measure(item,200000)}
  for(const [k,item] of Object.entries(v.results)){
    key(k);measure(item,40000);
    check(isObject(item)&&typeof item.basis==='string'&&typeof item.title==='string'&&typeof item.summary==='string'&&
      typeof item.savedAt==='string'&&Number.isFinite(Date.parse(item.savedAt))&&Array.isArray(item.metrics)&&
      item.metrics.every(m=>isObject(m)&&typeof m.name==='string'&&(m.value==null||['number','string','boolean'].includes(typeof m.value))),
      '专题 '+k+' 的结果记录不完整');
  }
  return v;
}
// 存入输入及相关上游参数的指纹。间接依赖也参与失效判断。
const direct={31:[30],32:[30],35:[34],36:[34,35],53:[51,52],57:[55,56],58:[57],59:[58],60:[59],61:[60],65:[61],66:[65],67:[66]};
function dependencies(n,inputs){
  const seen=new Set();
  function walk(id){
    const p=inputs?.[id];
    for(const parent of direct[id]||[]){
      // 未采用月度预测时，独立温升和原负荷情景均不依赖第57轮。
      if(id===58&&inputs&&(!p||p.mode==='heat'||p.mode==='base'))continue;
      if(id===57&&((parent===55&&p?.spring==='calendar')||(parent===56&&p?.source==='manual')))continue;
      if(!seen.has(parent)){seen.add(parent);walk(parent)}
    }
  }
  walk(Number(n));return [...seen].sort((a,b)=>a-b);
}
const related=Object.fromEntries(rounds.map(x=>[x.round,dependencies(x.round)]));
function filesFor(n){
  const item=rounds.find(x=>x.round===Number(n));
  if(!item)throw Error('未知专题');
  const names=[item.file,...related[n].map(i=>rounds.find(x=>x.round===i).file)];
  if([7,12].includes(item.stage))names.push('stage-governance.js');
  if(item.stage===8||item.stage===9||item.stage===11)names.push('stage-forecast.js');
  if([1,9,11].includes(item.stage)||[45,46].includes(item.round))names.push('peak-risk.js','endurance.js','cost-study.js','robustness.js','interchange.js','relief.js','reinforcement.js');
  if(item.round===70)names.push('site-check.js');
  if([2,8,9,11].includes(item.stage))names.push('rolling-study.js');
  return [...new Set(names)];
}
const empty=()=>({version:1,inputs:{},results:{}});
function create(){
  let staged=empty(),pinned=null,revision=0,userChange=false;
  // 记录只通过复制写入，复用未变对象的标识，避免编辑文字时对整份成果反复排序。
  const memo=new WeakMap();
  const mark=value=>{
    if(value===null||typeof value!=='object')return token(value);
    if(!memo.has(value))memo.set(value,token(value));
    return memo.get(value);
  };
  const equal=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>Object.hasOwn(b,k)&&mark(a[k])===mark(b[k]));
  const changed=()=>!equal(staged.inputs,pinned?.inputs||{})||!equal(staged.results,pinned?.results||{});
  const pending=()=>userChange&&changed();
  const update=(name,k,value)=>{
    const candidate={...staged,[name]:{...staged[name],[k]:value}};
    validate(candidate);staged=candidate;
  };
  function restore(v,draft=v){
    if(v!=null)validate(v);
    if(draft!=null&&draft!==v)validate(draft);
    pinned=copy(v);staged=copy(draft)||empty();revision++;userChange=changed();
  }
  function pin(){
    check(Object.keys(staged.inputs).length+Object.keys(staged.results).length>0,'尚无参数或分析结果，请先完成试算或加入简报素材。');
    pinned=copy(validate(staged));revision++;userChange=false;
  }
  function bind(basis,notify=()=>{}){
    function trace(k){
      const ids=[Number(k),...dependencies(k,staged.inputs)];
      return {context:token(basis(k)),inputs:Object.fromEntries(ids.map(n=>[n,mark(staged.inputs[n]??null)]))};
    }
    function explain(k,v,now){
      const old=v.trace;
      if(!old||!isObject(old.inputs))return {reason:'历史结果需按当前版本复算',fields:[]};
      const fields=Object.keys(now.inputs).filter(n=>now.inputs[n]!==old.inputs[n]).map(Number);
      const reasons=[];
      if(old.context!==now.context)reasons.push('方案、资料或程序版本有变化');
      if(fields.length)reasons.push('第 '+fields.join('、')+' 轮条件已调整');
      return {reason:reasons.join('，')||'参数引用关系有变化',fields};
    }
    const get=n=>copy(staged.inputs[key(n)]);
    function set(n,v,manual=true){
      const k=key(n);measure(v,200000);
      const different=mark(staged.inputs[k]??null)!==token(v);
      if(!different&&Object.hasOwn(staged.inputs,k))return;
      update('inputs',k,copy(v));if(manual&&different)userChange=true;
      if(userChange&&!changed())userChange=false;
      notify();
    }
    function publish(n,v,manual=true){
      const k=key(n);
      check(isObject(v),'专题结果格式无效');
      const used=trace(k);
      const row={...copy(v),trace:used,basis:token(used),savedAt:new Date().toISOString()};
      delete row.stale;delete row.change;
      const old=staged.results[k];
      if(old&&token({...row,savedAt:old.savedAt})===token(old))return;
      update('results',k,row);if(manual)userChange=true;notify();
    }
    function results(includeStale=false){
      const rows={};
      for(const [k,v] of Object.entries(staged.results)){
        const now=trace(k),stale=v.basis!==token(now);
        if(!stale||includeStale)rows[k]={...copy(v),stale,...(stale?{change:explain(k,v,now)}:{})};
      }
      return rows;
    }
    function commit(){
      pin();notify();
    }
    function detach(){pinned=null;revision++;userChange=false;notify()}
    return {get,set,publish,results,commit,detach};
  }
  return {bind,restore,pin,draft:()=>copy(staged),snapshot:()=>copy(pinned),has:()=>!!pinned,stamp:()=>pinned?revision:0,
    changed,pending,count:()=>Object.keys(staged.results).length};
}
// 第 71—90 轮沿用原页面。两个功能目录共用这份轮次、标题、地址和操作说明。
const improvements=[
  [71,"补全缺月资料",["#load/lab/53"],"下载按缺项预填的月度补录模板，保留未知值为空。"],
  [72,"每 60 秒检查本地 CSV",["#data/updates"],"在数据补录中选择一个月表文件，前台监测变动，停用或离开时停止。"],
  [73,"追溯月表出处",["#load/lab/51","#load/lab/52"],"对照原始 CSV 行列、单位、来源和逐期发布日期。"],
  [74,"修订影响与冲突核查",["#data/updates","#load/lab/53"],"识别重复或冲突，预览当月与相邻月份变化，人工确认应用。"],
  [75,"起报时间审查",["#load/lab/54","#load/lab/37"],"区分按统计期回放、目标期前起报和有日期证据的样本。"],
  [76,"历史偏差校正",["#load/lab/54"],"只用起报时可见的误差进行稳健校正，对照原组合。"],
  [77,"滚动留出比较",["#load/lab/54"],"分地区、分提前期比较最近六个可比目标期的误差和样本数。"],
  [78,"经验区间与异常月份",["#load/lab/54"],"核对区间覆盖及落在区间之外的月份。"],
  [79,"同月需求与逐时负荷衔接",["#load/lab/57","#load/lab/58"],"检查五省区同一月份的输入、负荷曲线和实际承接状态。"],
  [80,"未满足电量逐步分解",["#load/lab/61"],"在共同窗口对照需求、水情、延期、另备和互济五项影响及闭合差。"],
  [81,"省间电碳与负荷调节核对",["#load/lab/65","#load/lab/66","#load/lab/67"],"核对互济、电源替代和调节的电量去向与排放归属。"],
  [82,"首页按任务组织",["#overview"],"常用任务直达，旧工具分组展开，首屏支持搜索。"],
  [83,"栏目检索和筛选链接",["#load/lab/48"],"支持同义词、多个关键词、轮次、键盘查找和可复用的筛选链接。"],
  [84,"窄屏阅读与图表显示",["#load/lab/48","#load/lab/68"],"查看分组列表、宽表滚动、分项影响图和键盘焦点。"],
  [85,"因素影响分解",["#load/lab/68"],"按当前有效结果展示分项贡献，核对原始数值和计算关系。"],
  [86,"异常识别与复核",["#load/lab/68"],"查看偏差扩大、样本不足、剩余缺额和排放变化等提示。"],
  [87,"专报建议稿与依据导出",["#load/lab/69"],"复核来源和推算口径，再选择是否采用建议文字。"],
  [88,"本机资源与版本校验",["#load/lab/70"],"检查本地预览页面的程序、数据、清单及摘要。"],
  [89,"首屏开销与按需加载",["#load/lab/70"],"核对首屏与扩展资源体积，各方观点的正文交互按需加载。"],
  [90,"浏览器兼容与验收记录",["#load/lab/70"],"检查浏览器能力、未完成项和失败原因，可保存本次核对明细。"]
];
// 保留历史对照表，后续优化与原功能共用入口。
const trialUpdates=[
  [91,"首页月度与累计对照",["#overview"],"按同一统计期查看全国和五省区，核对缺项、初步数据与差分口径。"],
  [92,"统一专题操作与阅读",["#load/lab/48","#load/lab/68"],"按业务名称查找专题，核对参数、结果、来源和保存状态。"],
  [93,"图表读数与导出",["#load/lab/34","#load/lab/43","#load/lab/57","#load/lab/61","#load/lab/67","#load/lab/68"],"查看适用图表的明细、单位和统计期，导出图形或数据。"],
  [94,"月表差异逐条复核",["#load/lab/51"],"先查大额差异，再看原始数值、分项和累计差分。"],
  [95,"资料来源和日期证据",["#load/lab/52","#load/lab/53"],"区分原表日期、同月旁证和待追溯项目，核对更新清单。"],
  [96,"起报时点与历史修订",["#load/lab/37","#load/lab/54"],"按起报日控制可见的资料版本，比较起报筛选对样本和排名的影响。"],
  [97,"跨模型一致性核对",["#load/lab/68"],"检查地区边界、月度与年度、逐时电量及电碳关系，定位不一致项。"],
  [98,"页面入口与本机检查",["#load/lab/48","#load/lab/70"],"对照功能目录，分开登记资源检查和实际页面操作。"],
  [99,"研究包保存与回读",["#load/scenarios"],"保存后确认本次文件已下载，核对当前会话，必要时在独立标签页恢复。"],
  [100,"版本与试用核对",["#load/lab/70"],"查看试用范围和核对要求，留存本次检查记录。"]
];
const improvementsFor=href=>[...improvements,...trialUpdates].filter(([, ,paths])=>paths.includes(href));
const updateTerms=href=>improvementsFor(href).map(([n,title])=>'第'+n+'轮 '+title).join(' ');
const api={groups,rounds,improvements,trialUpdates,improvementsFor,updateTerms,dependencies,filesFor,create,validate,token,...create()};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabRoundRecords=api;
})(globalThis);
