// 功能与页面索引。链接沿用首页和各业务栏目的地址，说明文字按需加载。
(() => {
  "use strict";
  const details = {
    "hotspot":"跟踪供需变化，查阅已收录动态、项目披露和专题。",
    "hotspot/planning":"选择产业布局、需求合理性、算电协同和电力看经济研究任务，核对依据并试算。",
    "hotspot/assessment":"比较项目分月用电与原预测已含量，核对2030年和2035年规划情景。",
    "hotspot/projects":"分省区、行业和项目跟踪投产、爬坡、停运、复产、检修、退役和置换。",
    "hotspot/review":"逐条核实自动识别的项目变化和原文来源，导出核查意见。",
    "hotspot/supply":"按建设阶段筛选电源、电网和储能工程，核查供电条件。",
    "hotspot/market":"检索供需政策、市场交易和价格机制变化。",
    "hotspot/topics":"查看算力用电、保供与能源市场专题，进入情景试算。",
    "hotspot/calendar":"按建议复核日查看到期及未来 30 天的项目安排。",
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
  // 栏目、分组和任务共用同一份登记。旧的 91 项验收清单继续通过 base() 生成。
  // 每行依次为地址、业务名称、视图类型、任务分组、补充说明和原名称。
  const sectionsByTask = [
    ["总览","月度研判",[
      ["overview","全国用电简报","主入口",1,"","全国用电简报与分项拉动"],
      ["overview/south","南方五省区简报","地区切换",1,"同月比较五省区与全国，有缺月时回退至共同期并标明原因。"]
    ]],
    ["总览","全站服务",[
      ["directory","全站功能索引","全站服务",1,"按栏目或关键词查找页面，导出筛选结果。"]
    ]],
    ["用电预测","月度预测",[
      ["load/monthly","南方五省区月度预测","主入口",3,"","五省区月度用电预测"],
      ["load/national","全国月度预测","主入口",3,"","全国全社会用电量预测"],
      ["load/sector","分行业预测与偏差","主入口",3,"","分行业预测与偏差分解"],
      ["load/updates","预测资料版本与核对","辅助入口",8,"","月度资料更新与核对"],
      ["load/lab/34","趋势与春节调整","研究应用",3],
      ["load/lab/55","春节错期与首两月拆分","研究应用",3]
    ]],
    ["用电预测","产业与气象",[
      ["load/industry","产业用电与预测检验","主入口",2],
      ["load/projects","产业项目用电增量","主入口",3,"","产业项目与用电增量"],
      ["load/climate","气温与用电增量","主入口",3,"","气温与用电增量分解"],
      ["load/cities","多城市气温加权","分析步骤",3,"","多城市气温加权与择优"],
      ["tools/weather-norm","气温与日历校正","模型",3,"","气象校正与春节调整"],
      ["load/lab/35","气象与经济融合预测","研究应用",3],
      ["load/lab/36","行业与项目重叠核查","研究应用",3],
      ["load/lab/56","气象经济敏感性","研究应用",3]
    ]],
    ["用电预测","情景与检验",[
      ["tools/forecast","月度情景与历史回放","模型",3,"","月度情景预测与历史回放"],
      ["tools/forecast/gd","固定起报与提前期检验","分析步骤",3,"","固定起报与分提前期检验"],
      ["tools/model-ensemble","多模型组合与比较","模型",3,"","多模型组合预测"],
      ["tools/midlong-forecast/CSG","区域与五省区预测对账","分析步骤",3],
      ["load/tracking","预测留档与实绩核对","主入口",3],
      ["load/lab/37","滚动回测与模型优选","研究应用",3],
      ["load/lab/54","回测样本与模型评价","研究应用",3],
      ["load/lab/57","分省模型与联合需求情景","研究应用",3]
    ]],
    ["负荷与保供","负荷与消纳",[
      ["load/compare","负荷特性对比与回测","主入口",5,"","国内外负荷对比与回测"],
      ["tools/load-balance","持续负荷与同期出力","模型",5],
      ["load/match","风光消纳与源荷匹配","主入口",6],
      ["load/lab/58","高温与负荷压力","研究应用",5]
    ]],
    ["负荷与保供","电力电量平衡",[
      ["load/risk","五省区迎峰风险","主入口",5,"","五省区迎峰风险推演"],
      ["tools/security","迎峰电力电量平衡","模型",5],
      ["load/risk/calibration","迎峰参数校准","分析步骤",5,"","迎峰数据校准"],
      ["load/risk/hydro","来水与水电供给","分析步骤",4,"","水电量预测与丰枯情景"],
      ["load/risk/repair","缺口归因与补强","分析步骤",5,"","分省保供缺口归因与措施补强"],
      ["load/lab/31","供需风险临界条件","研究应用",5],
      ["load/lab/32","供需风险日历","研究应用",5],
      ["load/lab/33","历史供需事件复盘","研究应用",5],
      ["load/lab/59","丰枯水情与水电出力","研究应用",5],
      ["load/lab/60","电源延期与供电能力","研究应用",5]
    ]],
    ["负荷与保供","保供措施与复盘",[
      ["load/risk/exchange","跨省送受电与互济","分析步骤",5],
      ["load/risk/relief","跨省保供方案比较","分析步骤",5],
      ["load/risk/endurance","连续多日保供能力","分析步骤",5,"","连续多日保供能力评估"],
      ["load/risk/robust","保供方案稳健性","分析步骤",5,"","保供方案稳健性与敏感性分析"],
      ["load/risk/cost","措施成本与组合比较","分析步骤",5,"","保供措施成本效益与组合优选"],
      ["load/tracking/execution","送受电协议执行复盘","分析步骤",5,"","跨省送受电协议执行与实绩偏差复盘"],
      ["tools/fuel","广东气电成本与顶峰能力","模型",4],
      ["tools/fuel/peak","广东晚峰逐时供气","分析步骤",4,"","广东晚峰逐时供气核对"],
      ["tools/flex-demand","需求响应与移峰回补","模型",6],
      ["tools/flex-demand/compare","典型日资源组合","分析步骤",6],
      ["load/lab/30","保供资源准备与兑现","研究应用",5],
      ["load/lab/46","需求侧顶峰与调峰","研究应用",6],
      ["load/lab/61","跨省互济方案","研究应用",5],
      ["load/lab/67","储能与需求响应联合调节","研究应用",6]
    ]],
    ["电力看经济","运行监测",[
      ["econ","用电与工业生产","主入口",2,"","用电与工业生产监测"],
      ["econ/south","五省区与全国对比","主入口",2,"","五省区与全国用电对比"],
      ["tools/pe-prosperity","用电景气与扩散指数","模型",2],
      ["tools/pe-prosperity/compare","景气指数共同期检验","分析步骤",2,"","近期共同月份检验"],
      ["load/lab/38","宏观指标与用电对照","研究应用",2],
      ["load/lab/40","重点产业链用电监测","研究应用",2],
      ["load/lab/62","产业景气与用电异动","研究应用",2]
    ]],
    ["电力看经济","增长分解",[
      ["tools/pe-gap-elasticity","用电与经济增速差","模型",2,"","年度用电与GDP增速核对"],
      ["tools/econ","分行业用电增长拉动","模型",2],
      ["load/lab/39","GDP 与用电增速核对","研究应用",2],
      ["load/lab/63","经济与用电增长归因","研究应用",2],
      ["load/lab/64","产业链与新兴负荷增量","研究应用",2]
    ]],
    ["电力看经济","事件评估",[
      ["tools/pe-did","事件前后用电对照","模型",2],
      ["tools/pe-did/compare","可比性与模拟冲击","分析步骤",2]
    ]],
    ["动态跟踪","供需动态",[
      ["hotspot","供需动态","主入口",1],
      ["hotspot/daily","全部收录动态","列表",1,"","精选动态归档"],
      ["hotspot/supply","电源电网动态","快捷筛选",4,"","电源与电网"],
      ["hotspot/market","政策市场动态","快捷筛选",7,"","政策与市场"]
    ]],
    ["动态跟踪","重大用电项目",[
      ["hotspot/projects","项目台账与新披露","主入口",3,"","重大用电项目"],
      ["hotspot/changes","项目新披露","列表",3,"按披露日期区分新事件和补充报道，核对上次起报后的变化。","本期变化"],
      ["hotspot/projects/due","到期复核对象","快捷筛选",3,"查看截至所选日建议复核的项目，复核日不代表投产日期。"],
      ["hotspot/review","待核线索","工作步骤",3],
      ["hotspot/calendar","项目复核日历","工作步骤",3,"","数据日历"],
      ["hotspot/assessment","项目用电影响复核与采纳","工作步骤",3,"","项目复核与采纳"]
    ]],
    ["动态跟踪","热点专题",[
      ["hotspot/topics","热点专题","主入口",1],
      ["hotspot/aidc-power-2026","算力中心建设与用电","专题详情",2,"","算力园区投产与用电"],
      ["hotspot/hormuz-2026","霍尔木兹海峡与燃料保障","专题详情",4,"","霍尔木兹海峡与广东气电"],
      ["hotspot/winter-supply-2026","迎峰度冬与寒潮保供","专题详情",5,"区分寒潮引起的负荷增长与供电受限，核对影响期及区域。"],
      ["hotspot/grid-storage-15fyp-2026","规划与储能市场","专题详情",7,"把政策目标、在建进度、已投运能力和实际可调度量分别展示。"]
    ]],
    ["数据","检索与来源",[
      ["data","数据与资料检索","主入口",8,"按指标、地区、机构或关键词查找全站资料。功能入口请在全站索引中查找。"],
      ["data/sources-nav","一手数据源导航","主入口",8,"查找一手资料官网、发布频率、重点指标及统计口径。"],
      ["data/energy-statistics","统计数据表","资料明细",8,"按期保留原表和下载入口，对接历史序列时核对单位。"],
      ["series","历史指标序列","主入口",8,"保留指标代码、单位、频率、最后可用期与修订口径。"]
    ]],
    ["数据","专题数据",[
      ["demand","全球用电与国内分省","主入口",8,"区分国家和区域，链接我国分省统计。电量及增长率使用同一时期。"],
      ["demand/cn","全国与分省用电","地区切换",8,"区分全社会用电、发电统计及跨区流转，保留地区筛选。"],
      ["world","能源结构与电气化","主入口",4,"对照各国及区域组织的能源生产、消费和发电结构，保留缺测项。"],
      ["world/elec","终端用能电气化","视角切换",4,"列明分部门分母、统计年份与可比国家范围。"],
      ["atlas","分省供需地图","主入口",4,"全社会用电与规上发电的差额仅作观察，不直接认作净受入或保供缺口。"],
      ["energy","燃料供给与价格","主入口",4,"并列产量、进口与价格序列，注明币种、热值和交货口径。"],
      ["supply","保供、气象与水文","主入口",4,"记录水情、气温与燃料监测期，数据页保留观测，情景另行试算。"],
      ["load","国际电网负荷曲线","主入口",8,"说明负荷范围、市场时间与缺测段，分析和回测转到负荷与保供。"],
      ["load/dc","数据中心与智算负荷","资料明细",3,"按站点列出曲线、额定功率和统计口径，单站特性不外推至全行业。"],
      ["load/hvac","空调与电采暖负荷","资料明细",3,"保留温控负荷样本、地区和分辨率，核对与系统峰值同时性。"],
      ["load/lab/41","燃料量价对照分析","研究应用",4],
      ["load/lab/43","分省地图跨期比较","研究应用",4]
    ]],
    ["数据","更新与发布",[
      ["data/calendar","数据发布日历","列表",8,"核对统计数据与机构报告的预计发布窗口、实际更新期次和待核事项。","权威数据发布日历"],
      ["data/updates","数据更新中心","主入口",8,"","统一数据更新中心"],
      ["load/lab/47","资料质量与模型证据","研究应用",8],
      ["load/lab/51","月表差异与纠偏","研究应用",8],
      ["load/lab/52","逐期出处与发布日期","研究应用",8],
      ["load/lab/53","增量更新与质量监控","研究应用",8]
    ]],
    ["政策","政策文件",[
      ["policy","国家政策库","主入口",7,"按发文、公开、生效时间及适用对象查原文，分开核验完成和待核要点。"],
      ["load/lab/42","政策适用性核查","研究应用",7]
    ]],
    ["政策","规划与对标",[
      ["policy/15fyp","全国与分省十五五规划剖析","主入口",7,"按省区看目标、差异和依据，区分正式文件与研究解读。"],
      ["policy/cn-plans","国内规划台账","主入口",7,"按规划期、地区及文号保留文件版本，供目标对比追溯。"],
      ["policy/intl-plans","国外能源电力战略规划","主入口",7,"列发布机构、适用地区、目标年份、单位和政策状态。"],
      ["policy/plan-compare","规划目标对比","分析步骤",7,"统一基年、范围及目标性质后对照，目标不替代预测。"]
    ]],
    ["观点","观点库",[
      ["views","全部观点","主入口",7,"标出机构、发言人、原始日期、摘录和主题，可从来源筛选返回全库。"],
      ["views/press","行业两报","快捷筛选",7,"按《中国电力报》《中国能源报》原始来源筛选，回看原文语境。"],
      ["views/broker","券商与投行","快捷筛选",7,"筛选机构观点，区分单篇研报和定期系列。"]
    ]],
    ["观点","报告与预测",[
      ["views/reports","机构报告与年度策略","主入口",7,"保留机构报告、策略与版次，规划原件由政策台账维护并互链。"],
      ["views/compare","机构预测与指标对比","主入口",7,"将短期机构、中长期情景、分指标档案分列，标明预测日期和负荷口径。"]
    ]],
    ["知识","术语与机制",[
      ["knowledge","知识检索","主入口",7,"检索术语、机制、经验数据和案例，核对原始出处。"],
      ["knowledge/terms","术语与统计口径","主入口",7,"查指标的定义、单位、可比条件和易混口径。"],
      ["knowledge/mechanisms","市场与政策机制","主入口",7,"解释作用对象和传导条件，回链适用文件及其有效版本。"]
    ]],
    ["知识","经验与案例",[
      ["knowledge/tables","经验速查表","主入口",7,"显示适用地区、样本期、出处和待核单元。经验值不得直接替换模型参数。"],
      ["knowledge/cases","实证案例库","主入口",7,"按研究问题找案例和证据，区分外部案例与工具演示。"]
    ]],
    ["知识","图谱与词表",[
      ["graph","知识图谱","主入口",7,"从实体查看关系、证据及方向。关联关系不直接解释为因果。"],
      ["ontology","规范实体词表","辅助入口",7,"查标准名称、别名及对象编号。术语释义见知识词条。"]
    ]],
    ["研究","研究任务",[
      ["load/lab/48","按任务找功能","主入口",8],
      ["load/lab/68","我的任务与进度","主入口",1],
      ["load/scenarios","研究情景与研究包","主入口",8,"","研究情景管理与对比"],
      ["hotspot/planning","规划研究工作台","主入口",3,"","AI＋规划工作台"],
      ["hotspot/planning/industry","产业布局与转移","工作步骤",3,"区分区域内转移、跨区迁入与新增需求，核查迁出地的变化。"],
      ["hotspot/planning/demand","项目用电需求合理性","工作步骤",3,"对照申报电量、最大负荷与运行时长，不直接采用审批上限。"],
      ["hotspot/planning/compute","算电协同","工作步骤",3,"由机柜、上架、负载、能效和启用月份推算电量，核对年度上限。"],
      ["hotspot/planning/economy","行业用电变化核查","工作步骤",2,"核对项目与行业增长的对应关系，注明数据期和比较基准。"]
    ]],
    ["研究","报告与成果",[
      ["briefs","周报、月报与专项研究","主入口",1,"","月报、周报和专项研究"],
      ["short-term","短期供需与迎峰保供专报","主入口",1,"","短期供需研究"],
      ["trends","现状与趋势报告","主入口",1,"按研究区域和领域两个维度定位报告，保留出处及版次。"],
      ["trends/CHN-planning","中国规划与趋势研究","报告详情",1,"","规划依据与趋势研究"],
      ["load/lab/49","整理研究简报","工作步骤",1],
      ["load/lab/69","编制供需情景专报","工作步骤",1]
    ]],
    ["研究","研究依据与专题",[
      ["literature","文献与基准参数","主入口",7,"查找题录、可获取原文和参数来源。"],
      ["research","研究方向与前沿方法","主入口",7,"查阅研究问题、文献脉络和方法边界。"],
      ["load/lab/44","发用电碳排放分解","研究应用",6],
      ["load/lab/45","供需约束下煤电替代","研究应用",6],
      ["load/lab/65","省间互济与碳排放转移","研究应用",6],
      ["load/lab/66","煤电替代与两端排放","研究应用",6]
    ]],
    ["研究","版本与验收",[
      ["load/lab/50","平台版本与验证依据","辅助入口",8],
      ["load/lab/70","版本与操作复核记录","全站服务",8]
    ]],
    ["工具","方法与案例",[
      ["methods","研究方法库","主入口",7,"按课题检索理论、方法、框架、定量模型和政策工具。"],
      ["methods/theory","理论模型","方法分类",7,"说明基本假设、适用问题及反例，链接分析框架。"],
      ["methods/framework","分析框架","方法分类",7,"按研究问题选择结构，标清必需证据与交付内容。"],
      ["methods/policy","政策研究工具","方法分类",7,"选择政策分析工具后回到文件依据，避免把选法结果当作政策结论。"],
      ["methods/cases","方法应用案例","主入口",7,"查阅应用案例和适用条件。"]
    ]],
    ["工具","课题设计",[
      ["methods/chat","课题选法","主入口",8,"按研究问题选择方法，核对所需资料。"],
      ["methods/studio","课题设计工作台","主入口",8,"整理课题、证据和论证方案。"],
      ["methods/compare","多层次研判","工作步骤",8,"分列不同层次的立场、证据和行动，复核跨层次推论。"],
      ["methods/design","研究方案设计","工作步骤",8,"明确对象、数据、比较组和论证路径，整理成可执行研究方案。"]
    ]],
    ["工具","定量模型",[
      ["tools","定量模型目录","主入口",8,"按用途查找定量模型，核对输入、输出和适用条件。"],
      ["tools/pe-elasticity","用电弹性与协调度","模型",2,"确认经济增速分母和统计期，接近零或变化方向不一致时提示解释限制。"],
      ["tools/lmdi-econ","能源与经济因素分解","模型",2,"将总量、结构和强度因素分解，核对分项加总与总变化。"],
      ["tools/pe-shift-index","区位商与偏离份额","模型",2,"用同口径参照地区比较产业集中度和结构偏离。"],
      ["tools/pe-anomaly","异常波动与变点","模型",2,"先标异常时段，再对照企业事件、基数与天气。保留正常波动区间。"],
      ["tools/pe-chain-did","产业链时差与误差修正","模型",2,"保留滞后期和检验结果，区分时差相关与产业传导。"],
      ["tools/pe-dea","度电产出与相对效率","模型",2,"限定可比样本和投入产出边界，提示相对效率的解释范围。"],
      ["tools/pe-midas-reconcile","混频指标估算","模型",2,"标出各频率数据何时可得，入口连接共同期试算。"],
      ["tools/pe-midas-reconcile/compare","混频估算对照","分析步骤",2,"","混频数据估算与条件试算"],
      ["tools/pe-reconcile","分层预测协调","模型",3,"检查省区、区域和分层加总约束，保存协调前后差额。"],
      ["tools/pe-ramp","重大项目爬坡测算","模型",3,"标明投产月份、负载水平和爬坡曲线，试算结果需回项目复核。"],
      ["tools/aidc-forecast","算力中心用电推演","模型",3,"分开 IT 功率和设施总功率。PUE 只换算一次，分列规划与实际。"],
      ["tools/econ-coupling","投入产出与电经耦合","模型",2,"注明投入产出表年份、部门映射和直接间接用电边界。"],
      ["tools/leap-forecast","终端部门能源需求","模型",3,"按活动水平、强度与电气化率推演，明确基年及替代边界。"],
      ["tools/midlong-forecast","中长期需求情景","模型",3,"区分全社会和统调范围，分列电量、最大负荷与存量调整。"],
      ["tools/green-power-carbon","绿电与排放因子核算","模型",6,"区分证书、交易量和物理用电，注明核算边界及因子来源。"],
      ["tools/green-power-carbon/compare","购电与排放情景","分析步骤",6,"","分省购电与排放情景"],
      ["tools/params","技术经济参数对比","模型",4,"同单位、同基年、同技术路线比较参数，原始出处回文献库。"]
    ]]
  ];
  const oldPaths = {
    'load/lab/48':['#workbench'], 'load/lab/70':['#verify'], econ:['#data/econ-monitor','电力看经济监测'],
    data:['#resources','#resources/data'], series:['#resources/observations'],
    briefs:['#resources/products'], tools:['#resources/models','#experiment'],
    'hotspot/projects':['项目变化'], 'hotspot/assessment':['项目复核'],
    'hotspot/planning':['AI+规划'], 'hotspot/daily':['全部动态','动态归档']
  };
  const views = {
    'overview/south':'overview', 'hotspot/projects/due':'hotspot/projects','hotspot/changes':'hotspot/projects',
    'hotspot/supply':'hotspot/daily','hotspot/market':'hotspot/daily',
    'demand/cn':'demand','views/press':'views','views/broker':'views'
  };
  function registry(){
    const rounds=new Map((window.LabRoundRecords?.rounds||[]).map(r=>['load/lab/'+r.round,r]));
    return sectionsByTask.flatMap(([top,group,entries])=>entries.map(([key,label,kind,task,note,alias])=>{
      const rec=rounds.get(key);
      const aliases=[alias,rec?.title,...oldPaths[key]||[]].filter(Boolean);
      if(kind==='模型')aliases.push('#experiment/'+key.slice(6));
      const target=views[key]||(key.startsWith('tools/')?key.split('/').slice(0,2).join('/'):key);
      return {key,top,group,label,kind,task,aliases,target,round:rec?.round,
        title:rec?.title||label,note:note||details[key]||rec?.description||label};
    }));
  }
  function taskEntries(){
    return registry().map(x=>({
      href:'#'+x.key,title:x.label,page:x.title,note:x.note,group:x.task,round:x.round,
      stage:x.group,aliases:[x.top,...x.aliases].join(' ')
    }));
  }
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
    const values = [["顶部栏目","功能分组","功能","对应页面","页内地址","用途","视图类型","所属页面","别名"],
      ...list.map(r => [r.top,r.group,r.label,r.title,"#"+r.key,r.note,r.kind,"#"+r.target,r.aliases.join(" / ")])];
    const csv = values.map(row => row.map(v => '"' + v.replaceAll('"','""') + '"').join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF",csv], {type:"text/csv;charset=utf-8"}));
    const a = document.createElement("a");
    a.href = url;
    a.download = "能源电力供需研究平台_功能与页面索引.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  function render(mount, sections, getTitle) {
    const list=registry(), groups=[...new Set(list.map(r=>r.group))];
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
      <p role="status"></p><div id="page-results"></div>
    </section>`;
    const search = mount.querySelector('input[type="search"]');
    const controls = mount.querySelectorAll("[data-filter]");
    const save = mount.querySelector("[data-export]");
    const results = mount.querySelector("#page-results");
    const status = mount.querySelector('[role="status"]');
    const business = mount.querySelector('[data-business]');
    let active = "全部", matches = list;
    function paint() {
      const text=String(search.value||'').trim().slice(0,100).replace(/[\ud800-\udfff]/gu,"");
      const words=text.normalize('NFKC').toLowerCase().replace(/第\s*(\d+)\s*轮/g,'第$1轮').split(/[\s，、,]+/).filter(Boolean);
      const found=list.filter(r=>{
        const fields=[r.group,r.top,r.label,r.note,r.title,r.kind,...r.aliases,"#"+r.key,r.round?'第'+r.round+'轮':'',window.LabRoundRecords?.updateTerms?.('#'+r.key)].join(" ").normalize("NFKC").toLowerCase();
        return words.every(word=>fields.includes(word));
      });
      matches=active==="全部"?found:found.filter(r=>r.group===active);
      controls.forEach(b=>{
        b.setAttribute("aria-pressed",String(b.dataset.filter===active));
        const count=b.querySelector("span");
        if(count)count.textContent=b.dataset.filter==="全部"?found.length:found.filter(x=>x.group===b.dataset.filter).length;
      });
      business.setAttribute('href',text?'#load/lab/48/0?q='+encodeURIComponent(text):'#load/lab/48');
      status.textContent = active+'　'+(matches.length ? "共 " + matches.length + " 个地址，涉及 "+new Set(matches.map(r=>r.target)).size+" 个页面。含筛选和参数视图。按 Enter 打开首项。":
        found.length?'当前组未命中，其他组有 '+found.length+' 项，请改选“全部”。':'没有匹配的页面，请缩短关键词或重置。');
      save.disabled = !matches.length;
      results.innerHTML = groups.map(group => {
        const items = matches.filter(r => r.group === group);
        if (!items.length) return "";
        const parent = items[0].top;
        const heading = group === parent ? group : parent+" / "+group;
        return `<section><h2>${esc(heading)} · ${items.length}</h2><table aria-label="${attr(heading)}">
          <thead><tr><th scope="col">功能</th><th scope="col">可查看或测算的内容</th><th scope="col">视图与地址</th></tr></thead>
          <tbody>${items.map(r=>`<tr>
            <th scope="row"><a href="#${attr(r.key)}">${esc(r.label)}</a></th>
            <td>${esc(r.note)}</td>
            <td><a href="#${attr(r.key)}"><span>${r.round?'第 '+r.round+' 轮 · '+esc(r.kind):esc(r.kind)}</span><code>#${esc(r.key)}</code></a></td>
          </tr>`).join("")}</tbody></table></section>`;
      }).join("");
    }
    controls.forEach(button=>button.addEventListener("click",()=>{active=button.dataset.filter;paint()}));
    search.addEventListener("input",paint);
    search.addEventListener("keydown",event=>{
      if(event.isComposing||event.keyCode===229||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return;
      if(event.key==="Escape"){event.preventDefault();search.value="";paint()}
      if(event.key==="Enter"&&matches.length){event.preventDefault();results.querySelector('a')?.click()}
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
  window.LabDirectory = {render,registry,taskEntries,researchEntries,base:(sections,getTitle)=>rows(sections,getTitle).map(x=>({group:x.top,section:x.group,title:x.label,page:x.title,href:'#'+x.key,description:x.note}))};
})();
