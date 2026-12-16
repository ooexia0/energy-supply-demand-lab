/* 研究设计工作区。题目只与这里的词表比对，研究方案只在当前文档内编辑。 */
(function(g){
'use strict';

// 从研究问题出发，列出检验方案和可能推翻假设的证据。示范中不预置测算结果。
const stages=[
  ['研究选题','界定问题',[
    ['question','核心问题','要回答哪个问题，供谁作什么决策？'],
    ['scope','研究范围','研究层次、对象、时间范围、比较对象与适用边界。']]],
  ['调查研究','收集证据',[
    ['materials','最少需要哪些资料','区分原始数据、公开资料和待调研信息，注明口径、频率和单位。'],
    ['survey','调查对象与核实事项','需要向谁核实什么？哪些材料能交叉验证？']]],
  ['研究设计','提出假设',[
    ['logic','作用机制','哪些理论或分析框架能解释研究问题？'],
    ['hypothesis','待检验假设','什么条件改变，会使哪个可观测指标发生什么变化？'],
    ['alternative','反例与其他解释','哪些观察会推翻上述假设？还有哪些共同因素？']]],
  ['研究建构','验证判断',[
    ['test','分析步骤与验证方法','说明比较依据、验证过程和排除其他解释的方法。'],
    ['limit','证据不足时如何处理','数据缺项时保留哪些结论、停止哪些推断？']]],
  ['成果应用','明确用途',[
    ['output','预期成果','拟形成哪些对照表、图件或方案？'],
    ['use','应用对象与使用条件','明确使用人、使用场景、实施条件以及事后复核指标。']]]
];
const fields=stages.flatMap(s=>s[2]);
const families=[
  ['theories','理论模型','theory'],['frameworks','分析框架','framework'],
  ['policies','政策研究工具','policy'],['tools','定量模型','tools'],['methods','调查与分析方法','read']
];
const baseItems=[];
const builtins=[
  [['power','industry'],'工商业用户的分时负荷与系统晚峰','需求侧管理与市场研究部门','impact'],
  [['industry','region','power'],'南方五省区产业链布局及新增项目','区域产业和电力规划研究部门','strategy'],
  [['company','industry','power'],'数据中心的分批投运和用电需求','需求预测及园区发展部门','quant'],
  [['industry','power'],'工业用热工艺及设备更新','工业节能与电能替代研究部门','path'],
  [['power','region'],'迎峰期间分省可用电力与电量','供需形势研究部门','quant'],
  [['power','region'],'省间送受电和两端排放','电碳协同研究部门','impact'],
  [['power','region'],'西南流域水电出力和省间互济条件','送受电双方供需研究部门','trend'],
  [['world','region','power'],'海外天然气供应与广东气电','燃料保障和供需研究部门','impact'],
  [['region','industry','power'],'分省产业活动、经济增长和用电','区域经济和需求预测研究部门','trend'],
  [['industry','company','power'],'需求侧签约资源和履约表现','需求侧管理部门与负荷聚合商','impact']
];
function example(id,name,keywords,hints,links,path,answers){
  const tags=keywords.split(' '),related=hints.split(' ');
  const choices=Object.fromEntries(families.map(([k],i)=>[k,links[i]?links[i].split(' '):[]]));
  const values=Object.fromEntries(fields.map(([k],i)=>[k,answers[i]]));
  const [levels,subject,audience,aim]=builtins[baseItems.length];
  baseItems.push({id,name,tags,related,choices,path:path.split(' '),values,question:values.question,scope:{levels,subject,audience,aim,title:name}});
}

example('d01','分时电价对午间消纳和晚峰保供的影响',
  '分时电价 峰谷价差 时段电价 峰谷电价 零售电价 午间谷段 午间低价 分时价格',
  '午间 晚峰 电价 低谷 移峰 零售合同',
  ['t11 t06','f20 f15','p04 p07 p08','flex-demand load-balance'],
  '区分购电方式 核对到户价差 识别移峰来源 还原负荷曲线 比较保供效果',[
  '午间负荷增加有多少来自原晚高峰？在什么条件下，午间多用电与晚高峰少用电可以同时实现？',
  '按省份、购电方式、行业和班次分组，选取合同或规则调整前后的可比工作日。按当地系统实际高峰识别关键时段。',
  '适用文件及生效时间、用户分时结算单价、同一用户分时用电量、系统负荷与光伏出力、气温及生产日历。评估弃电变化还需可用出力和受限记录。',
  '向售电公司核对合同如何传导价差，向企业核实排班、储能充放电和新增订单。确认调整日与账单执行日是否一致。',
  '峰荷定价说明不同时段的成本差异。到户价差能否覆盖调整生产的成本，决定用户是否愿意移动负荷。',
  '对可调整班次且晚峰用电成本确实提高的用户，午间用电占比提高时，同类生产日的系统晚峰时段用电可能减少。',
  '若午间增量主要来自夜间充电转移或产量上升，原晚峰可能不变。全网峰值也可能移至相邻时段。',
  '匹配同温、同班次、近似产量的日期，比较价差变化组与稳定组的分时曲线。检验调整前趋势，复核全天电量、晚峰回补和新峰值。另以受限出力变化验证消纳。',
  '缺分时账单时只讨论价格信号。缺对照组时只列变化。缺新能源受限记录时不把午间用电增量直接计作减少的弃电量。',
  '分用户价格传导表、午间新增用电来源图、晚峰及相邻时段净负荷对照图。',
  '供需求侧管理和市场研究人员比较合同调整与定向响应。按月跟踪午间增量、系统晚峰减量和次高峰变化。'
]);
example('d02','新一轮科技革命和产业变革下南方区域产业布局与电力协同规划研究',
  '产业布局 产业转移 产业集聚 产业链迁移 协同规划 产业承接 产业园区 重大产业项目',
  '产业链 制造业 园区 选址 项目落地 产能迁移',
  ['t18 t17','f18 f09','p03 p04','pe-ramp pe-shift-index midlong-forecast'],
  '确定产业链环节 梳理项目进度 判断区位条件 测算净增需求 划分投产情景',[
  '哪些产业链环节最可能在南方五省区集聚或迁移，项目投产将怎样改变各地新增用电规模与时序？',
  '选取同一产业链中工艺、规模可比的园区，分别核算本地扩产、跨省搬迁及原有产能退出。区分规划、在建、试生产和达产。',
  '园区产业目录、项目环评与投产公告、分环节设计产能、实际产量、用电单耗、原产地退出计划和历史分行业用电量。',
  '向园区核对上下游配套和订单约束。选取已投产同类项目，问清试产、扩产和连续生产各阶段的用电变化。',
  '产业集聚可能降低配套成本。对电费敏感的环节，还需核对电价差异能否抵消物流、人才与转产成本。',
  '在产品需求相近时，本地关键配套更齐全的项目可能更早进入稳定生产，其新增用电也可能更早兑现。',
  '若配套完备的园区仍因订单不足推迟投产，或主要设备异地生产，产业集聚与本地用电增长可能不同步。',
  '按工艺匹配已投产样本，估计负荷爬坡时间。比较延期、基准、加快投产情景，扣除历史趋势已含增量和迁出地退出量，逐省对账。',
  '意向投资不直接纳入基准情景。无法区分搬迁与扩产时，分列地区承接量与区域净增量，不据此安排具体工程。',
  '产业链环节与区域布局图、分省投产进度表、用电净增量区间及关键项目清单。',
  '供规划研究人员确定负荷增长较集中的地区和年份。跟踪项目开工、设备进场及连续生产情况，滚动修正判断。'
]);
example('d03','数据中心上架进度与算力产业链用电增量',
  '数据中心 智算中心 算力 机架 上架率 服务器 AIDC PUE',
  '机房 智算 集群 算电 信息设备 算网',
  ['t06 t08','f24 f17','p03 p09','aidc-forecast pe-ramp'],
  '区分用电环节 核查上架进度 估计利用水平 比对分月电量 校核预测区间',[
  '园区报装容量在何时能转化为实际用电？服务器能效改善与计算任务增加分别影响多少电量？',
  '区分数据中心运行、设备制造和配套服务。机房运行按供电边界区分信息设备与制冷等辅助用电，避免重复加总。',
  '投运批次、逐月在用机架数、设备实测功率与时长、园区总用电量、同期信息设备电量及气象条件。',
  '向园区核对机架交付、上电与实际上架的间隔，确认园区总表是否包括其他租户及共享冷源。',
  '算力用电取决于任务规模与单位任务能耗。能效提升可能通过服务成本变化影响任务需求，需单独核实新增任务来源。',
  '同类设备、相近气象条件下，按实际投运批次和机架利用水平推算的月度用电比按报装容量等比例推算更接近实绩。',
  '若任务迁入、设备换代或制冷系统改造恰与上架同期发生，单靠上架率无法解释用电变化。',
  '按批次测算信息设备电量，以同口径电能利用效率换算园区总量。选取留出月份比较绝对误差，分别替换上架进度、利用水平和能效参数。',
  '只有规划机架数时保留条件测算。未获取任务量或服务价格时，不将任务增长归因于能效回弹。',
  '在建项目分月投运表、园区用电分解图、不同上架进度下的电量预测区间。',
  '供需求预测人员复核算力负荷增量，按投产批次校准爬坡曲线，追踪新项目是否已进入行业基准预测。'
]);
example('d04','工业用热电气化的替代潜力与新增负荷',
  '工业电气化 工业用热 电能替代 电锅炉 电窑炉 电气化改造 电热替代 热泵',
  '电气化 工业 热负荷 燃气锅炉 电代气 电代煤',
  ['t07 t24','f17 f10','p02 p09','leap-forecast params load-balance'],
  '划分用热工艺 核对有效热量 比较替代成本 折算分时用电 筛选可行领域',[
  '哪些用热工序具备改电条件？在设备更新与燃料价格不同的情景下，可形成多少净新增用电和同时负荷？',
  '选取有代表性的行业和温度区间。以相同有效供热量、产品质量和运行时间比较原工艺与电气化工艺。',
  '分工序燃料量与热值、实测效率、热泵性能系数或电热效率、运行曲线、电力与燃料到账价格、改造投资及剩余寿命。',
  '向工艺人员核实连续性、温度和备用要求。区分生产扩张与改造替代，抽查投运后同产量下的燃料和用电变化。',
  '能源替代受相对成本影响，存量设备寿命和既有工艺会限制短期改造速度。技术可行量与近期改造量需要分列。',
  '在满足工艺温度的前提下，临近设备更新期、有效热成本下降较多的企业可能更早实施替代。',
  '即便单位热成本下降，停产损失、备用燃料要求和融资约束也可能使企业暂缓改造。',
  '统一热值和效率口径，按有效热需求推算电量并扣除原电耗。分组比较改造率，改变电燃价差与设备更新时点，按生产班次叠加负荷。',
  '缺工序效率时采用有出处的区间。缺同期曲线时不把设备铭牌功率直接相加作为系统高峰增量。',
  '工艺替代条件清单、分行业分地区潜力表、改造进度与新增负荷情景图。',
  '供电能替代和规划研究人员识别应优先调查的工艺与地区，按设备更新计划复核近期可实施规模。'
]);
example('d05','持续高温与电源延期叠加下的迎峰保供',
  '迎峰 供需缺口 供电缺口 供需平衡 顶峰保供 电源延期 电力保供 持续高温 高温保供',
  '晚峰 顶峰 高温 峰值 备用 保供 供电能力',
  ['t28 t30','f15 f09','p09 p10','security load-balance weather-norm'],
  '界定压力时段 核对可用出力 组合供需冲击 校验缺口时长 比选应对措施',[
  '若连续高温与电源推迟投产同时发生，哪些省区、哪些时段供电余量最先转负？不同措施能缓解多少不足？',
  '按省区和典型连续日测算。分别校核高峰功率、连续时段电量与跨省支援，区分全社会和统调口径。',
  '逐时负荷及气温、同口径可用出力、项目投产与检修安排、外来电兑现情况、储能初始电量及需求响应持续时长。',
  '核对项目投产和可承担负荷的时间差。向送受两端核实高温重叠期间可增送的电力、电量及已有合同占用。',
  '系统韧性取决于受冲击时可持续提供的供电能力和恢复速度。多个地区同时高温可能压缩省间支援空间。',
  '在可调资源持续时长有限时，连续高温后段的供需缺口可能大于同等最高气温的首日。',
  '若后续降水增多、负荷适应性下降或新增支援及时到位，最大缺口也可能出现在首日。',
  '分别测算基准、高温、延期和叠加情景。逐段扣除受影响的可用出力，核对各日储能补能及负荷回补，比较可减少的不足功率和电量。',
  '不以装机容量代替高峰可用出力。缺同步资料时只列条件范围，典型日推演不代表全年可靠性概率。',
  '分省高峰余量表、连续日缺口图、保供措施效果与准备时间对照表。',
  '供迎峰研究人员识别需提前落实的措施。以实际投产日期、持续高温日数和支援兑现率作为滚动复核依据。'
]);
example('d06','省间送受电调整对发用电碳排放的影响',
  '度电碳排 碳排放 绿证 绿电 碳强度 电碳 非化石 碳减排 双碳',
  '送受电 清洁能源 碳核算 化石能源 送粤 低碳',
  ['t10 t33','f22 f11','p04 p05','green-power-carbon security'],
  '区分核算边界 核查交易与电源 识别替代关系 复核两端排放 列明认定条件',[
  '增加省间清洁电力交易后，送受两端发电结构会如何调整？发电排放、消费侧归属和环境权益认定分别发生什么变化？',
  '设定同一统计期和供需边界，分列送端、受端与全区域。将发电侧排放、用电侧归属和环境权益分账核对。',
  '分电源发电量、机组排放因子及年份、跨省送受电量与线损、交易合同划分、环境权益核销记录及适用规则。',
  '向两端核实增送电量来源及可能被替代的机组。逐笔排查同一电量对应的权益是否已在其他口径计入。',
  '电量与环境权益的归属会改变分省账面结果。区域发电排放还取决于增送引起的两端发电量及电源结构变化。',
  '若受端少发的化石电量对应减排量超过送端补发及额外损耗对应的排放增量，区域发电排放才可能降低。',
  '仅改变环境权益归属而未改变机组出力时，消费侧指标可能变化，区域发电排放可以保持不变。',
  '在同一负荷和来水下建立有无增送两组平衡，按电源计算排放差并复核区域合计。另按适用年份核对环境权益台账，比较电源来源不明时的结果区间。',
  '缺送端替代电源资料时不判断区域净减排。绿证核销、地方统计认定与实际发电减排需分别核实。',
  '送受端电量平衡表、区域增减排分解表、环境权益核算依据与待核清单。',
  '供电碳协同研究人员比较增送方案，明确各指标责任主体、核算年份和结论成立的条件。'
]);
example('d07','西南丰枯水变化与跨省供电支援能力',
  '水电 丰枯水 枯水 来水 水库 水情 水能 丰水 水文 干旱',
  '丰枯 偏枯 送粤 外送 支援 库容 省间互济',
  ['t27 t28','f13 f15','p09 p06','security load-balance'],
  '确定送受两端 核实水能条件 比较丰枯情景 校核同时余量 提出互济条件',[
  '在送端来水偏枯、用电需求也上升时，丰枯期可外送电量和受端晚高峰可获得的支援有何差异？',
  '选定送端流域与受端地区，以月度电量和同日高峰功率分别校核。区分协议电量、实际送电和新增互济空间。',
  '同期流域来水、期初蓄能与期末要求、生态及综合用水约束、水电发电量、送端负荷、其他电源可用能力和分时送电记录。',
  '核对统计站点代表性与水库调节周期。向送受两端确认保底安排、用电高峰重叠程度和替代电源条件。',
  '蓄水可在时段间重新分配可发电量，送端自用需求与跨期蓄能要求共同约束可外送余量。',
  '初始蓄能接近时，连续偏枯期间送端本地用电越集中于受端高峰，新增支援空间可能越小。',
  '若水库前期蓄能充足或送端其他电源出力增加，来水减少未必导致当月晚峰支援下降。',
  '按同季节、相似期初蓄能匹配历史月份，分别改变来水、负荷和期末蓄能要求。核对送受电量和损耗，再逐时检查晚峰可兑现功率。',
  '不从降水量直接折算可发电量。缺分时资料时只讨论外送电量区间，不推断晚峰必然可用容量。',
  '月度外送电量情景表、送受端同峰对照图、支援能力受限因素清单。',
  '供跨省供需研究人员评估互济条件。按来水和可用蓄能变化及时复核送受端平衡。'
]);
example('d08','国际天然气供应冲击对广东气电成本和顶峰能力的影响',
  '国际能源 能源冲击 天然气 液化天然气 LNG 气电 供气 燃料价格 气价 霍尔木兹',
  '燃料 能源安全 现货 进口 供应冲击 限气',
  ['t30 t27','f23 f13','p07 p09','fuel security'],
  '区分价格与气量 核对采购条件 测算可用燃料 校验晚峰余量 比较替代方案',[
  '海外气源价格上涨和到港气量减少，分别通过哪些环节影响广东气电燃料支出与晚峰可用出力？',
  '区分现货与长期合同，统一到岸、到厂价格和热值口径。分别设置只涨价、只减量及两者叠加的条件情景。',
  '到岸及到厂价格、合同调价周期、到港与库存记录、发电可用气量、机组热耗、可用功率及晚峰供需余量。',
  '核实长协调价时滞、库存可动用范围和非电用气优先安排。区分气源短缺与交付时间变化。',
  '采购结构和库存影响价格与气量冲击的传递速度。燃料支出增加与晚峰可用出力下降需要分别论证。',
  '在可替代气源有限且发电日供气量受限时，连续晚峰的可用发电量可能下降。只有价格上升时，物理出力上限可保持不变。',
  '若长协覆盖充分且可及时补库，国际现货价格变化可能暂未反映在到厂价格或可用气量上。',
  '固定发电量测算价格冲击，再以可用气量和热耗约束发电量，叠加机组功率上限核对晚峰缺口。比较补气和外购电的条件成本。',
  '缺采购结构时用区间表示价格传导。缺逐日供气或机组资料时不将月度气量差额直接折成晚峰功率缺口。',
  '价格与气量影响分解表、连续晚峰燃料约束图、补充气源与替代电量条件对照表。',
  '供燃料保障研究和迎峰方案比选，按合同重定价和到港计划列出复核时点。'
]);
example('d09','南方五省区用电与经济增速差异的行业归因',
  'GDP 经济增速 电力看经济 电力消费弹性 度电产值 电力经济 用电与经济 经济与用电',
  '增加值 弹性 行业结构 增速差异 工业生产 用电增速',
  ['t16 t33','f17 f06','p08','pe-gap-elasticity lmdi-econ weather-norm'],
  '统一增速口径 匹配产业分类 识别差异来源 检验分解结果 解释省际差异',[
  '全社会用电增速与实际地区生产总值增速相差多少个百分点？哪些行业及居民用电变化可以解释差异？',
  '分省选取统计口径一致的年份或季度。区分不变价增速与现价权重、当期与累计口径，单列居民用电。',
  '分产业实际增加值增速及可比权重、分行业全社会用电量、居民用电、气象指标、工作日和重点产品产量。',
  '核实经济与电力行业分类映射、历史修订及统计范围调整。向重点行业核对产能利用率、产品结构与工艺变化。',
  '行业在经济和用电总量中的权重不同，同一行业增加值和用电增速也可能不同。短期天气冲击还会影响居民用电。',
  '若工业用电权重较高且高电耗行业产量扩张，剔除居民天气影响后，用电增速仍可能快于实际经济增速。',
  '若差异在调整温度和基数后消失，主要原因可能是居民制冷或上年同期扰动，产业结构解释需重新检验。',
  '按可比行业分别计算用电和经济增长拉动，核对合计与公布增速的差额。比较气温校正前后、剔除单一行业和不同起止年的结果。',
  '无法匹配的行业与口径差单列。经济增速接近零时慎用弹性比值，分解结果只能反映核算贡献。',
  '增速差异分解表、分省行业贡献排序、异常年份与口径修订说明。',
  '供月度形势分析和中长期需求预测人员识别持续性驱动因素，跟踪后续季度是否延续同向变化。'
]);
example('d10','需求侧资源从签约容量到实际顶峰能力的评估',
  '需求响应 需求侧 虚拟电厂 负荷聚合商 可调负荷 负荷聚合 移峰回补 削峰填谷 车网互动',
  '错峰 合同容量 顶峰 调节能力 移峰 充电 负荷转移',
  ['t37 t39','f19 f04','p06 p08 p10','flex-demand security'],
  '核对签约资源 建立用电基线 识别可调能力 扣除重复与回补 形成可用清单',[
  '在不同提前通知时间和连续响应要求下，签约容量有多少能够在系统晚峰兑现？响应结束后是否形成新的高峰？',
  '按资源类型、聚合渠道和响应事件分组。以同一计量点、同一时段去重，分列可中断、可转移和储能资源。',
  '脱敏资源编号、签约时段和容量、邀约与确认时间、可比日负荷、事件日分时实绩、响应后负荷及补偿规则。',
  '核实聚合渠道是否重复登记，调查未响应原因、最长持续时间及恢复生产安排。单独核查储能初始电量。',
  '聚合商掌握的可调能力与管理方可见的签约容量可能不同。补偿规则和履约约束会影响申报、接受邀约及实际执行。',
  '在控制资源构成和通知时间后，连续多次邀约中可持续兑现的净削峰量可能低于首次响应。',
  '若基线包含非典型高负荷日，估计的削峰量可能偏高。若用户同期停产，负荷下降也可能与响应无关。',
  '用匹配日构造基线，在无响应日检验偏差。按事件复算晚峰净减量，扣除重复容量，检查后续回补、新峰值和次日可用能力。',
  '缺基线可信度或响应后曲线时分别披露风险。未经实绩检验的签约容量不直接抵扣保供缺口。',
  '资源兑现率分组表、响应与回补曲线、按提前时间及持续时长划分的可用资源清单。',
  '供需求侧管理人员调整邀约顺序和核验机制，跟踪同一资源在多次高峰事件中的稳定性。'
]);

const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const escapeText=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
// 允许多份资源并发载入，不缓存尚未到达的案例或研究层次。
function loading(name,load){
  if(g[name])return g[name];
  if(typeof module!=='undefined'&&module.exports&&typeof require==='function'){
    try{return load();}catch(err){if(err.code!=='MODULE_NOT_FOUND')throw err;}
  }
  return null;
}
const caseMethods={
  d01:'m05',d02:'m04',d03:'m03',d04:'m06',d05:'m05',d06:'m02',d07:'m04',d08:'m05',d09:'m01',d10:'m03',
  d11:'m02 m04',d12:'m04 m03',d13:'m03 m06',d14:'m04',d15:'m04',d16:'m02 m09',d17:'m01',d18:'m05 m03',
  d19:'m03',d20:'m08 m10',d21:'m02 m04',d22:'m03 m10'
};
function allItems(){
  const extra=loading('RTCases',()=>require('./rt-cases.js'));
  const list=Array.isArray(extra)?baseItems.concat(extra):baseItems.slice();
  const refs=loading('RTMethods',()=>require('./rt-methods.js'))||[];
  const available=new Set(refs.map(x=>x.id));
  return list.map(x=>({...x,choices:{...x.choices,methods:(caseMethods[x.id]||'').split(' ').filter(id=>available.has(id))}}));
}
const findItem=id=>allItems().find(x=>x.id===id);
const copy=x=>JSON.parse(JSON.stringify(x));
const format='lab-research-design-v3',prior='lab-research-design-v2',legacy='lab-research-design-v1',maxFile=2*1024*1024,maxTitle=240,maxField=6000,maxNotes=64000,maxStep=48;
const scopes=()=>loading('RTScope',()=>require('./rt-scope.js'));
const levelNames=()=>scopes()?.levelNames||{world:'国际与全球',nation:'国家',region:'区域与地方',industry:'行业与产业链',company:'公司与组织',people:'社会与群体',custom:'自定义对象',power:'能源电力专题'};
const aimNames=()=>scopes()?.aimNames||{open:'综合研判',trend:'形势与趋势',strategy:'战略与定位',rules:'制度与治理',impact:'影响与评价',path:'实施与行动',quant:'定量测算'};
function boundary(src,title){
  const levels=Array.isArray(src?.levels)?src.levels.filter(k=>typeof k==='string'&&own(levelNames(),k)):[];
  const take=(x,n)=>typeof x==='string'?x.replace(/[\r\n]+/g,' ').slice(0,n):'';
  return {levels:[...new Set(levels)],title:take(title??src?.title,maxTitle),subject:take(src?.subject,160),audience:take(src?.audience,160),aim:typeof src?.aim==='string'&&own(aimNames(),src.aim)?src.aim:'open'};
}
function hasScope(s){
  return Boolean(s?.levels?.length||s?.subject?.trim()||s?.audience?.trim()||(s?.aim&&s.aim!=='open'));
}
function setTitle(d,s){d.title=d.scope.title=s;}
function scoped(ctx,scope){
  const S=scopes(),policies=g.RTPolicy?.itemsFor?.(scope)||ctx.policies;
  if(!S?.adapt)return {...ctx,scope,policies};
  const adapt=kind=>sources(ctx,kind).map(x=>S.adapt(x,scope));
  return {...ctx,scope,policies,theories:adapt('theories'),frameworks:adapt('frameworks')};
}

// 强关键词命中，或至少两个不同的辅助词同时出现。不同主题各给出原始命中词。
function recommend(title,scope={}){
  const s=boundary(scope,title),query=clean(s.title+' '+s.subject);
  if(!query)return [];
  const hits=list=>(list||[]).filter(w=>clean(w)==='ai'?/(^|[^a-z])ai([^a-z]|$)/i.test(query):query.includes(clean(w)));
  return allItems().flatMap(it=>{
    const main=hits(it.tags),also=hits(it.related).filter(w=>!main.some(x=>x.includes(w)));
    const matched=main.concat(also),same=clean(s.title)===clean(it.name);
    const common=s.levels.filter(k=>it.scope.levels.includes(k)),sameAim=s.aim!=='open'&&it.scope.aim===s.aim;
    const power=it.scope.levels.includes('power');
    if(!same&&(!main.length&&(also.length<2||also.every(x=>['能源','电力','宏观','产业','行业','国家','市场','发展'].includes(x)))))return [];
    if(!same&&s.levels.length&&power&&!s.levels.includes('power'))return [];
    if(!same&&s.levels.length&&!common.length&&matched.every(x=>['人工智能','AI','智能化','数字化'].includes(x)))return [];
    const reasons=[...common.map(k=>levelNames()[k]),...(sameAim?[aimNames()[s.aim]]:[])];
    const score=(same?200:0)+Math.min(20,main.length*4)+Math.min(3,also.length)+common.length*4+
      (s.levels[0]===it.scope.levels[0]?5:0)+(sameAim?4:0);
    return [{id:it.id,hits:matched,reasons,score}];
  }).sort((a,b)=>b.score-a.score).slice(0,3);
}
function draft(id='',title='',scope){
  const it=findItem(id),setting=boundary(scope||it?.scope,title||scope?.title||it?.name||'');
  return {
    caseId:it?.id||'',title:setting.title,scope:setting,
    values:it?copy(it.values):Object.fromEntries(fields.map(([k])=>[k,''])),
    choices:it?copy(it.choices):Object.fromEntries(families.map(([k])=>[k,[]])),
    path:it?[...it.path]:routeFor(setting),notes:''
  };
}
// 研究目的对应的论证步骤、所需证据与交付形式。只给出待检验的研究任务。
const purposes={
  open:['界定核心问题 核对不同立场 比较多种解释 寻找反例 提出条件判断','区分共识与争议，比较竞争性解释。','同一事实的原始记录和相互独立的解释。','列出能够支持的判断、反面证据和待核问题。','f01'],
  trend:['划分观察期 识别阶段变化 解释驱动因素 比较演变情景 提出跟踪信号','区分阶段性波动与长期变化，说明哪些条件会令趋势转向。','同口径历史资料、关键事件日期及当时可获得的信息。','编制趋势分期图和多种前景，列明触发转折的信号。','f09'],
  strategy:['明确战略目标 分析外部约束 评估能力差距 比较备选方向 给出取舍依据','比较维持现状、集中投入和调整布局的机会成本。','可比对象、既有资源、执行能力与放弃其他选项的代价。','形成战略选项对照表，写明优先顺序、前提及退出条件。','f02'],
  rules:['确认适用对象 梳理制度沿革 分析权责分工 对照执行差异 提出制度选项','从制度规定追踪到实际执行，识别权限、激励和约束的差距。','有效条款、实施细则、执行流程和具有不同执行结果的案例。','绘制权责对照表，列明需协调的部门、制度选项和执行条件。','f12'],
  impact:['界定受影响对象 核查实施时点 构建参照情形 排除并发影响 比较群体差异','比较有无干预时可能出现的结果，辨别直接效应与外溢影响。','实施前后资料、可比对象、同期其他变化与影响分布。','列明受益群体、成本承担方、潜在副作用与因果识别限制。','f07'],
  path:['明确目标状态 倒推必要条件 分解行动次序 核实试点结果 明确推广门槛','从目标反推必要环节，识别制约后续工作的先行条件。','试点执行记录、资源约束、实施周期及未推广案例。','列出分阶段任务、责任主体、验收证据和暂停或调整条件。','f10'],
  quant:['设定指标范围 对齐样本口径 明确参数依据 复算与敏感性检验 报告结果区间','明确指标单位、计算关系及假设区间，单列统计误差与情景差异。','原始样本、来源和修订日期、参数依据及独立检验样本。','提供测算底表、参数变化影响及对结论最敏感的假设。','']
};
const opening={world:'识别全球变化',nation:'明确国家目标',region:'界定区域差异',industry:'划分产业环节',company:'界定组织决策',people:'识别受影响群体',custom:'界定研究单元',power:'界定能源问题'};
function routeFor(s){
  if(!hasScope(s))return stages.map(v=>v[1]);
  const route=purposes[s.aim][0].split(' ');
  const levels=s.levels.filter(k=>k!=='power');
  if(levels.length)route[0]=opening[levels[0]];
  else if(s.levels.includes('power'))route[0]=opening.power;
  if(levels.length>1)route[2]='核实层次间联系';
  return route;
}
const ties={
  'world/nation':'用同一外部事件比较各国的应对时点与政策选择，核实国内既有制度的影响。',
  'world/industry':'按产品和贸易伙伴对应进出口、订单与产能调整，排除份额变化仅来自价格波动的可能。',
  'nation/region':'逐项对照中央要求、地方实施条件和生效日期，再比较政策覆盖范围。',
  'nation/industry':'把国家规则对应到行业准入、成本或技术标准，核实适用与不适用环节的差异。',
  'nation/company':'先查企业是否在制度适用范围内，再追踪合同、预算和经营决策的调整日期。',
  'nation/people':'将政策覆盖条件与实际申领、使用及未覆盖情况对照，识别群体差别。',
  'region/industry':'比较同一产业在不同地区的落地进度，区分区位条件与产业构成差异。',
  'region/company':'对照地方资源条件与企业实际使用记录，核对项目决策、落地及退出原因。',
  'industry/company':'将同口径行业变化与企业订单、投入和组织调整逐项对照，区分行业共同变化与个体选择。',
  'industry/people':'对照行业岗位结构和人员流动记录，核实新增岗位与既有劳动者技能是否匹配。',
  'company/people':'核对组织执行记录与不同群体的实际体验，纳入未参与或退出的对象。'
};
function bridges(s){
  const names=levelNames(),order=Object.keys(names).filter(k=>k!=='power'&&s.levels.includes(k));
  return order.slice(1).map((b,i)=>{
    const a=order[i];
    return [names[a]+'与'+names[b],ties[a+'/'+b]||ties[b+'/'+a]||
      '就同一事件核对'+names[a]+'层面的变化、'+names[b]+'层面的回应及时间先后，另选未出现同类变化的对象作比较。'];
  });
}
function advice(d,ctx){
  const s=d.scope,rows=scopes()?.guide?.(s)||[],goal=purposes[s.aim],pairs=bridges(s);
  if(s.aim==='quant'&&s.levels.includes('power')&&rows.length&&!rows.some(r=>r.id==='power'))rows.push(...scopes().guide({...s,levels:['power']}));
  const selected=rows.filter(v=>s.levels.includes(v.id)),rules=selected.length?selected:rows;
  const subject=s.subject.trim()||s.title.trim()||'待界定的研究对象';
  const line=(...v)=>[...new Set(v.flat().filter(Boolean))].join('\n');
  const named=key=>rules.filter(r=>r[key]).map(r=>(r.name||levelNames()[r.id])+'方面，'+r[key].replace('围绕“'+subject+'”，',''));
  const labels=s.levels.filter(k=>k!=='power').map(k=>levelNames()[k]).join('、');
  const title=labels?'从'+labels+'展开':'明确范围后选择可比对象';
  const values={
    question:line('围绕“'+subject+'”开展'+aimNames()[s.aim]+'。',named('question')),
    scope:title+'，确定比较时段和资料边界。'+(pairs.length?'逐层说明观察单位及跨层比较的依据。':''),
    materials:line(goal[2],named('evidence')),
    survey:line(pairs.length?'对照相邻层次的原始资料，核实关键时间和责任主体。':'选择结果不同的样本，核实相同条件下的差异。',pairs.map(([k,v])=>k+'，'+v)),
    logic:line(goal[1],named('method')),
    test:line('围绕“'+subject+'”按以下步骤比较证据。',routeFor(s).join(' → '),'单列不同来源相互矛盾的证据，并核查时间先后。'),
    limit:line(named('boundary'),pairs.length?'缺少层次间直接证据时，只分别陈述各层观察，不从单个案例外推整体表现。':'区分资料能支持的结论与仍需验证的解释。'),
    output:line(goal[3],named('output')),
    use:(s.audience.trim()?'供'+s.audience.trim()+'使用。':'明确使用部门和具体任务。')+'结合'+aimNames()[s.aim]+'需要，列明判断适用的条件和下次复核时点。'
  };
  const ids=(key,list)=>[...new Set(list.filter(id=>id&&pick(ctx,key,id)))];
  const choices={
    theories:ids('theories',rules.map(r=>r.theory)),
    frameworks:ids('frameworks',[goal[4],...rules.map(r=>r.framework)]),
    policies:ids('policies',({rules:['p04','p05'],impact:['p08'],path:['p10'],strategy:['p06'],trend:['p01']})[s.aim]||[]),
    tools:[]
  };
  return {values,choices,path:routeFor(s),rules,pairs};
}
function proposedDraft(d,ctx){
  const a=advice(d,ctx),next=copy(d);
  for(const [k,v] of Object.entries(a.values))if(!next.values[k].trim()&&v.length<=maxField)next.values[k]=v;
  for(const [k,list] of Object.entries(a.choices))for(const id of list)appendChoice(next,ctx,k,id);
  if(!next.title.trim()&&next.scope.subject.trim())setTitle(next,next.scope.subject.trim()+'的'+aimNames()[next.scope.aim]);
  next.path=a.path.slice();
  return next;
}
function sources(ctx,k){if(k==='methods'&&!ctx[k]?.length)return loading('RTMethods',()=>require('./rt-methods.js'))||[];return Array.isArray(ctx[k])?ctx[k]:[];}
function pick(ctx,k,id){return sources(ctx,k).find(r=>r.id===id);}
function methodURL(family,id){
  const route=families.find(([key])=>key===family)?.[2];
  if(!route||!/^[a-z0-9-]+$/i.test(id))return '';
  return family==='tools'?'#tools/'+id:'#methods/'+route+'/'+id;
}
function appendChoice(d,ctx,key,id){
  const rec=pick(ctx,key,id);
  if(rec&&!d.choices[key].includes(id))d.choices[key].push(id);
  return rec;
}
function fromIncoming(incoming,ctx){
  const scope=incoming.scope||ctx.scope;
  const d=draft('',String(incoming.title||scope?.title||'').trim(),scope);
  ctx=scoped(ctx,d.scope);
  if(Array.isArray(incoming.catalogue)){
    const rows=incoming.catalogue.slice(0,8);
    const group={theory:'theories',framework:'frameworks',model:'tools',policy:'policies',method:'methods'};
    for(const r of rows)if(Object.hasOwn(group,r.kind))appendChoice(d,ctx,group[r.kind],r.id);
    const list=k=>rows.filter(x=>x[k]).map(x=>x.name+'　'+x[k]).join('\n').slice(0,maxField);
    d.values.question=d.title;
    d.values.logic=list('why');
    d.values.materials=list('materials');
    d.values.test=list('how');
    d.values.limit=list('limit');
    d.notes=String(incoming.notes||'').slice(0,maxNotes);
    return d;
  }
  const t=appendChoice(d,ctx,'theories',incoming.theory);
  const f=appendChoice(d,ctx,'frameworks',incoming.framework);
  const p=appendChoice(d,ctx,'policies',incoming.policy);
  const m=appendChoice(d,ctx,'tools',incoming.tool);
  for(const rec of [t,f,p,m].filter(Boolean)){
    if(!d.title)setTitle(d,boundary({title:rec.question||rec.name}).title);
    if(!d.values.question)d.values.question=rec.question||'';
    if(d.scope.aim==='quant'&&d.scope.levels.includes('power'))for(const id of rec.tools||[])appendChoice(d,ctx,'tools',id);
  }
  const lines=(...v)=>v.filter(Boolean).join('\n');
  d.notes=String(incoming.notes||'');
  if(incoming.fromScope===true){d.values.question='';return proposedDraft(d,ctx);}
  if(incoming.methodOnly===true){
    const a=advice(d,ctx);
    d.values={...d.values,...a.values};
    return d;
  }
  d.values.logic=lines(t?.principle,f?.purpose);
  d.values.hypothesis=t?.hypothesis||'';
  d.values.materials=lines(...(t?.evidence||[]),...(f?.dimensions||[]).map(x=>x[3]));
  d.values.test=lines(t?.method,...(f?.steps||[]));
  d.values.limit=lines(t?.limit,f?.limit);
  d.values.output=f?.output||'';
  return d;
}
// 仅用已选的首项理论和首项框架拟出可预览的提示。确认前不改动方案。
function prompts(d,ctx){
  const theory=d.choices.theories[0],framework=d.choices.frameworks[0];
  if(!theory&&!framework)return [];
  const material=fromIncoming({theory,framework,scope:d.scope},ctx).values;
  return fields.filter(([k])=>!d.values[k].trim()&&material[k].trim()).map(([key,label])=>({key,label,text:material[key]}));
}
function issue(ok,msg){if(!ok)throw Error(msg);}
function exact(obj,keys){
  issue(obj&&typeof obj==='object'&&!Array.isArray(obj)&&Object.keys(obj).length===keys.length&&keys.every(k=>own(obj,k)),'方案字段不完整或版本不符。');
}
function checkText(s,n){
  issue(typeof s==='string'&&s.length<=n&&!/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(s),'方案含无效字符或文字超长。');
}
function validate(d,ctx){
  exact(d,['caseId','title','values','path','notes','choices','scope']);
  exact(d.scope,['levels','title','subject','audience','aim']);
  const {levels,title,subject,audience,aim}=d.scope;
  issue(typeof aim==='string'&&own(aimNames(),aim),'无法识别研究目的。');
  issue(Array.isArray(levels)&&levels.length<=Object.keys(levelNames()).length&&new Set(levels).size===levels.length&&
    levels.every(k=>typeof k==='string'&&own(levelNames(),k)),'研究层次无效或重复。');
  checkText(subject,160);checkText(audience,160);
  issue(title===d.title&&!/[\r\n]/.test(subject+audience),'课题边界校验不通过，题目须与草稿一致，研究对象和使用对象不能跨行。');
  issue(d.caseId===''||findItem(d.caseId),'无法识别示范课题编号。');
  checkText(d.title,maxTitle);checkText(d.notes,maxNotes);
  issue(!/[\n\r]/.test(d.title),'题目不能跨行。');
  exact(d.values,fields.map(v=>v[0]));
  for(const [k] of fields)checkText(d.values[k],maxField);
  issue(Array.isArray(d.path)&&d.path.length===stages.length,'请核对五个环节的研究路线。');
  d.path.forEach(s=>{checkText(s,maxStep);issue(!/[\n\r]/.test(s),'路线摘要不能跨行。')});
  exact(d.choices,families.map(v=>v[0]));
  for(const [key,label] of families){
    const ids=d.choices[key];
    issue(Array.isArray(ids)&&ids.length<=sources(ctx,key).length&&new Set(ids).size===ids.length&&
      ids.every(id=>typeof id==='string'&&methodURL(key,id)&&pick(ctx,key,id)),label+'编号缺失、重复或已调整。请核实版本。');
  }
  return d;
}
async function digest(d){
  const subtle=g.crypto?.subtle||(typeof module!=='undefined'&&module.exports&&require('node:crypto').webcrypto.subtle);
  issue(subtle,'请在本机预览或 HTTPS 页面使用校验功能，也可直接导出文本。');
  const data=await subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(d)));
  return Array.from(new Uint8Array(data),v=>v.toString(16).padStart(2,'0')).join('');
}
async function save(d,ctx){
  const body=copy(validate(d,ctx));
  return JSON.stringify({format,body,sha256:await digest(body)},null,2);
}
async function read(raw,ctx){
  issue(typeof raw==='string'&&raw.length<=maxFile&&new TextEncoder().encode(raw).length<=maxFile,'方案文件过大，最大支持 2 MB。');
  let file;
  try{file=JSON.parse(raw.replace(/^\uFEFF/,''));}catch{throw Error('方案文件损坏或格式错误。');}
  exact(file,['format','body','sha256']);
  issue([format,prior,legacy].includes(file.format),'请选择研究方案设计导出的 JSON 文件。');
  const body=file.body;
  // 先按旧结构核对存档，不依据标题推定用户未声明的层次与用途。
  if(file.format===legacy)exact(body,['caseId','title','values','path','notes','choices']);
  const normalized=file.format===legacy?{...body,scope:boundary({},body.title)}:{...body};
  if(file.format!==format){
    exact(body.choices,['theories','frameworks','policies','tools']);
    normalized.choices={...body.choices,methods:[]};
  }
  const d=validate(normalized,ctx);
  issue(file.sha256===await digest(body),'文件内容校验不通过，当前草稿未变动。');
  return d;
}

function getLinks(d,ctx){
  return families.filter(([key])=>d.choices[key].length).map(([key,label])=>[label,d.choices[key].map(id=>pick(ctx,key,id)?.name||id).join('、')]);
}
function references(d,ctx){
  const refs=new Map();
  for(const k of ['theories','frameworks','methods']){
    for(const id of d.choices[k]){
      for(const [text,url] of pick(ctx,k,id)?.refs||[]){
        if(typeof url==='string'&&/^https?:\/\//.test(url)&&!refs.has(url))refs.set(url,text);
      }
    }
  }
  return [...refs].map(([url,name])=>name+'  '+url);
}
function sections(d,ctx){
  ctx=scoped(ctx,d.scope);
  const blocks=stages.map(([name,,parts],i)=>{
    const rows=parts.map(([key,label])=>[label,d.values[key].trim()||'待补充']);
    if(i===2)rows.push(...getLinks(d,ctx));
    return ['一二三四五'[i]+'、'+name,rows];
  });
  const scope=d.scope;
  blocks.unshift(['研究边界',[
    ['研究层次',scope.levels.filter(k=>k!=='power').map(k=>levelNames()[k]).join('、')||'未限定'],
    ...(scope.levels.includes('power')?[['应用专题','能源电力']]:[]),
    ['研究对象',scope.subject.trim()||'待界定'],['服务对象',scope.audience.trim()||'待界定'],
    ['研究目的',aimNames()[scope.aim]]
  ]]);
  const pairs=bridges(scope);
  if(pairs.length)blocks.splice(1,0,['跨层论证待核事项',pairs]);
  if(d.notes.trim())blocks.push(['研究记录与资料出处',[['核实记录',d.notes.trim()]]]);
  const refs=references(d,ctx);
  if(refs.length)blocks.push(['方法参考文献',refs.map((v,i)=>[String(i+1),v])]);
  return blocks;
}
function provenance(d){
  const source=findItem(d.caseId);
  return (source?'参考示范课题《'+source.name+'》。':'')+'本稿用于研究设计，假设、资料与适用条件仍需核实。';
}
function exportText(d,ctx){
  return [d.title.trim()||'未命名课题','研究方案草稿',provenance(d),'技术路线\n'+d.path.map(v=>v.trim()||'待补充').join(' → '),
    ...sections(d,ctx).map(([name,rows])=>[name,...rows.map(([k,v])=>k+'\n'+v)].join('\n\n'))].join('\n\n');
}
function report(d,ctx){
  const e=escapeText;
  return `<article class="rtd-report"><small>研究方案草稿</small><h2>${e(d.title.trim()||'未命名课题')}</h2>
    <p>${e(provenance(d))}</p><h3>技术路线</h3><p>${d.path.map(v=>e(v.trim()||'待补充')).join(' → ')}</p>
    ${sections(d,ctx).map(([name,rows])=>`<h3>${e(name)}</h3>${rows.map(([k,v])=>`<div><b>${e(k)}</b><p>${e(v)}</p></div>`).join('')}`).join('')}</article>`;
}
function printable(d,ctx){
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none';style-src 'unsafe-inline'">
  <title>${escapeText(d.title||'研究方案')}</title><style>
  @page{size:A4;margin:17mm 20mm}body{font:11pt/1.75 "Microsoft YaHei","PingFang SC",sans-serif;color:#172f3e;margin:0 auto;max-width:46em;overflow-wrap:anywhere}
  article{padding:2em 1em}h2{font-size:20pt;margin:0 0 10pt;line-height:1.4}h3{color:#085e59;font-size:14pt;border-bottom:1px solid #95b9b5;padding-bottom:4pt;margin:15pt 0 8pt}
  small{letter-spacing:.12em;color:#426365}h2,h3,b{break-after:avoid}div{display:grid;grid-template-columns:9em minmax(0,1fr);gap:.8em;margin:6pt 0;break-inside:avoid}
  p{white-space:pre-wrap;margin:0;orphans:2;widows:2} @media print{article{padding:0}body{max-width:none}} @media screen and (max-width:620px){div{display:block}}
  </style></head><body>${report(d,ctx)}</body></html>`;
}
const session={drafts:[],active:null,seq:0,matches:null};

function render(host,id,ctx){
  const e=escapeText,registry=session,base=ctx;
  let closed=false,preview=false,confirmDelete=false,status='';
  function updateRoute(d,op){
    const before=routeFor(d.scope);
    op(d.scope);
    const after=routeFor(d.scope);
    if(!d.caseId)d.path=d.path.map((x,i)=>x===before[i]?after[i]:x);
    if(registry.matches)registry.matches=recommend(d.title,d.scope);
  }
  function activate(s){
    registry.active=s;
    registry.matches=null;
    preview=false;
    confirmDelete=false;
  }
  function add(d,route=''){
    const s={n:++registry.seq,d,step:0,route};
    const empty=registry.active;
    if(empty&&JSON.stringify(empty.d)===JSON.stringify(draft()))registry.drafts.splice(registry.drafts.indexOf(empty),1);
    registry.drafts.push(s);
    activate(s);
  }
  if(ctx.incoming&&typeof ctx.incoming==='object'&&Object.values(ctx.incoming).some(Boolean)){
    const next=fromIncoming(ctx.incoming,ctx);
    setTitle(next,next.title.replace(/[\r\n]+/g,' '));
    try{
      validate(next,ctx);add(next);
      if(next.title&&!next.notes&&!families.some(([k])=>next.choices[k].length)){
        registry.matches=recommend(next.title,next.scope);
        status='已按题目新建草稿，可根据研究对象选择参考思路。';
      }else status='已另建草稿，带入的材料可在研究记录中核对。';
    }
    catch(err){status='带入失败。'+err.message;}
  }else if(findItem(id)){
    const s=registry.drafts.find(v=>v.route===id);
    if(s)activate(s);else add(draft(id),id);
  }
  if(!registry.active){
    const first=draft('','',ctx.scope);
    add(first);
    if(first.title)registry.matches=recommend(first.title,first.scope);
  }

  function message(s){
    status=s;
    if(!closed){
      const label=host.querySelector('[data-rtd-status]');
      if(label)label.textContent=s;
      if(ctx.notify)ctx.notify(s);
    }
  }
  const btn=(act,text,cls='',value='')=>`<button type="button" data-rtd-act="${act}" data-rtd-value="${e(value)}" class="rtd-button ${cls}">${e(text)}</button>`;
  const titleOf=v=>v.n+' · '+(v.d.title.trim()||'未命名课题');
  const links=(key,ids)=>ids.map(id=>{
    const rec=pick(ctx,key,id);
    if(!rec)return `<span>${e(id)} 暂不可用</span>`;
    return `<span class="rtd-tag"><a href="${e(methodURL(key,id))}" title="${e(rec.question||rec.name)}">${e(rec.name)}</a><button type="button" data-rtd-act="remove" data-rtd-value="${e(key+'/'+id)}" aria-label="取消选择${e(rec.name)}">×</button></span>`;
  }).join('');
  function suggestions(d){
    const list=prompts(d,ctx);
    if(!list.length)return '';
    const selected=[pick(ctx,'theories',d.choices.theories[0]),pick(ctx,'frameworks',d.choices.frameworks[0])].filter(Boolean);
    return `<details><summary>查看 ${list.length} 项可补充的研究思路</summary>
      <p>取自所选首项理论或框架（${e(selected.map(t=>t.name).join('、'))}）。请先核实案例与当前课题是否相符。</p>
      ${list.map(x=>`<p><b>${x.label}</b><br>${e(x.text)}</p>`).join('')}
      ${btn('fill','只补充上述空白项')}</details>`;
  }
  function methods(d){
    const power=d.scope.levels.includes('power');
    return `<aside class="rtd-methods"><h3>研究方法</h3><p>按研究问题增减，点击名称查看详情。</p>${families.map(([key,label])=>{
      if(!power&&key==='tools'){
        return d.choices.tools.length?`<section>原稿已选的定量模型<div class="rtd-tags">${links(key,d.choices[key])}</div><p>已保留原选项，如不适用可逐项移除。</p></section>`:'';
      }
      const list=sources(ctx,key).filter(v=>!d.choices[key].includes(v.id)&&(power||!scopes()?.specialised?.(v.id)));
      return `<section><label>${label}<select data-rtd-add="${key}" aria-label="添加${label}" ${list.length?'':'disabled'}>
        <option value="">${list.length?'选择并添加…':'暂无其他选项'}</option>${list.map(v=>`<option value="${e(v.id)}">${e(v.name)}</option>`).join('')}</select></label>
        <div class="rtd-tags">${links(key,d.choices[key])}</div></section>`;
    }).join('')}<p>选择只影响方法清单。正文中的假设和证据需另行核对。</p><div data-rtd-hints>${suggestions(d)}</div></aside>`;
  }
  function result(){
    if(!registry.matches)return '';
    return `<div class="rtd-suggestions"><div class="rtd-line"><strong>${registry.matches.length?'按题目推荐的研究思路':'尚未找到足够相近的示范课题'}</strong>${btn('dismiss','收起','rtd-link')}</div>
      <p>${registry.matches.length?'按题目和研究对象匹配，再结合层次与目的排序。可保留题目另建草稿，也可仅补充方法。':'可补充对象、研究层次或关键问题，按当前边界拟定思路，也可以直接写入自己的分析。'}</p>
      ${registry.matches.map(({id,hits,reasons})=>{
        const it=findItem(id);
        const names=families.map(([k])=>it.choices[k].map(key=>pick(ctx,k,key)?.name).filter(Boolean).join('、')).filter(Boolean);
        return `<div class="rtd-match"><small>${e(hits.length?'匹配词　'+hits.join('、'):'同名课题')}${reasons.length?'　对应 '+e(reasons.join('、')):''}</small><h4>${e(it.question)}</h4>
        <p>${e(it.values.logic)}</p><p>${e(names.join('　/　'))}</p>
        <div class="rtd-actions">${btn('use','按此思路新建','rtd-primary',id)}${btn('merge','仅补充方法','',id)}</div></div>`;
      }).join('')}</div>`;
  }
  function boundaryGuide(d){
    if(!hasScope(d.scope)&&!d.title.trim())return '<p class="rtd-scope-help">可多选研究层次，比较同一问题在不同对象中的表现。</p>';
    const a=advice(d,ctx);
    return `<details class="rtd-guidance">
      <summary>${a.pairs.length?'展开跨层论证与证据要求':'展开研究思路与证据要求'}</summary>
      <p>${e(purposes[d.scope.aim][1])}</p>
      <ol>${a.path.map(v=>`<li>${e(v)}</li>`).join('')}</ol>
      ${a.rules.map(r=>`<section><h4>${e(r.name)}</h4><p>${e(r.question)}</p><p><b>核查资料　</b>${e(r.evidence)}</p><p><b>建议方法　</b>${e([pick(ctx,'theories',r.theory)?.name,pick(ctx,'frameworks',r.framework)?.name].filter(Boolean).join('、'))}</p><p><b>成果要求　</b>${e(r.output)}</p></section>`).join('')}
      ${a.pairs.map(([label,text])=>`<p><b>${e(label)}　</b>${e(text)}</p>`).join('')}
      <p>${e(purposes[d.scope.aim][3])}</p>
      <div class="rtd-actions">${btn('propose','按此路线另起一稿','rtd-primary')}<small>保留原稿，新稿采用上述路线，仅补充空白内容和建议方法。</small></div>
    </details>`;
  }
  function scopeForm(d){
    const s=d.scope;
    return `<fieldset class="rtd-scope"><legend>本稿研究边界</legend>
      <div class="rtd-levels">${Object.entries(levelNames()).filter(([k])=>k!=='power').map(([k,label])=>`<label><input type="checkbox" value="${e(k)}" data-rtd-level ${s.levels.includes(k)?'checked':''}>${e(label)}</label>`).join('')}</div>
      <label class="rtd-special"><input type="checkbox" value="power" data-rtd-level ${s.levels.includes('power')?'checked':''}> 能源电力专题（可选）</label>
      <div class="rtd-boundary">
        <label>研究对象<input type="text" data-rtd-meta="subject" value="${e(s.subject)}" maxlength="160" autocomplete="off" placeholder="例如，智能制造企业"></label>
        <label>服务对象<input type="text" data-rtd-meta="audience" value="${e(s.audience)}" maxlength="160" autocomplete="off" placeholder="研究成果给谁使用？"></label>
        <label>研究目的<select data-rtd-aim>${Object.entries(aimNames()).map(([k,label])=>`<option value="${e(k)}" ${s.aim===k?'selected':''}>${e(label)}</option>`).join('')}</select></label>
      </div>
      <div class="rtd-line"><span>边界调整只影响本稿。切换课题前，请先保存草稿。</span>${typeof ctx.setScope==='function'?btn('publishScope','设为当前课题','rtd-link'):''}</div>
      <div data-rtd-guide>${boundaryGuide(d)}</div>
    </fieldset>`;
  }
  function topic(d){
    const rows=allItems();
    return `<div class="rtd-topic"><label for="rtd-title">研究题目</label>
    <div class="rtd-inputline"><input id="rtd-title" type="text" maxlength="${maxTitle}" value="${e(d.title)}" placeholder="例如，人工智能对制造业竞争格局的影响" autocomplete="off">${btn('recommend','按题目推荐','rtd-primary')}</div>
    <div class="rtd-line"><span>在本页按关键词查找方法，题目和材料均不上传。</span>
      <label class="rtd-example">示范课题<select data-rtd-example aria-label="打开示范课题"><option value="">选择示范课题（${rows.length}）</option>${[['通用与跨层课题',rows.slice(baseItems.length)],['能源电力课题',baseItems]].map(([label,group])=>group.length?`<optgroup label="${label}">${group.map(x=>`<option value="${e(x.id)}">${e(x.name)}</option>`).join('')}</optgroup>`:'').join('')}</select></label>
    </div>
    ${scopeForm(d)}${result()}</div>`;
  }
  function progress(d){
    const missing=fields.filter(([key])=>!d.values[key].trim()).length+Number(!d.title.trim())+d.path.filter(v=>!v.trim()).length;
    return missing?'还有 '+missing+' 处待填写':'各环节已填写，仍需核实假设与证据';
  }
  function editor(s){
    const {d,step}=s;
    const hints=hasScope(d.scope)?advice(d,ctx).values:{};
    return `<div class="rtd-line rtd-path-title"><h3>技术路线</h3><span data-rtd-progress>${progress(d)}</span></div>
    <div class="rtd-path" role="group" aria-label="选择要编辑的研究环节">${stages.map(([name],i)=>
      `<button type="button" data-rtd-act="step" data-rtd-value="${i}" aria-pressed="${step===i}"><b>0${i+1}　${name}</b><span data-rtd-node="${i}">${e(d.path[i]||'待填写')}</span></button>`).join('')}</div>
    <div class="rtd-body"><div class="rtd-form">
      <h3>${stages[step][0]}</h3>
      <label>本环节路线摘要<input type="text" autocomplete="off" data-rtd-path maxlength="${maxStep}" value="${e(d.path[step])}"></label>
      ${stages[step][2].map(([key,label,hint])=>`<label>${label}<textarea data-rtd-key="${key}" maxlength="${maxField}" rows="3" placeholder="${e(hints[key]||hint)}">${e(d.values[key])}</textarea></label>`).join('')}
      <div class="rtd-nav">${step?btn('step','上一步','',step-1):''}
      ${step===stages.length-1?btn('preview','预览完整方案','rtd-primary'):btn('step','下一步 · '+stages[step+1][0],'rtd-primary',step+1)}</div>
      <label class="rtd-notes">研究记录与资料出处<textarea data-rtd-key="notes" maxlength="${maxNotes}" rows="${d.notes?5:2}" placeholder="可粘贴调研记录、待核条款位置或比较结果。五个环节共用此记录。">${e(d.notes)}</textarea></label>
    </div>${methods(d)}</div>`;
  }
  function draw(){
    if(closed)return;
    const s=registry.active,d=s.d;
    ctx=scoped(base,d.scope);
    host.innerHTML=`<section class="rtd-root" aria-label="研究方案编辑区">
    ${preview?'':topic(d)}
    <div class="rtd-toolbar">
      <label class="rtd-chooser">本页草稿<select data-rtd-switch aria-label="切换本页草稿">${registry.drafts.map(v=>`<option value="${v.n}" ${s===v?'selected':''}>${e(titleOf(v))}</option>`).join('')}</select></label>
      <div class="rtd-actions">${btn('blank','新建')}${btn('load','导入方案')}${btn('save','保存 JSON')}${btn('text','导出文本')}${btn('print','下载打印版')}${btn('preview',preview?'返回编辑':'预览方案','rtd-primary')}</div>
      <input type="file" data-rtd-file hidden accept=".json,application/json" aria-label="选择方案 JSON 文件">
    </div>
    <div class="rtd-line rtd-notice"><span>${findItem(d.caseId)?'参考示范课题，内容待验证。':''}刷新后草稿清空。保存的 JSON 可重新导入，打印版请用浏览器打开。</span>
      ${confirmDelete?`<div class="rtd-actions">${btn('cancel','保留草稿') + btn('delete','确认移除此稿','rtd-danger')}</div>`:btn('drop','移除此稿','rtd-link')}</div>
    <p class="rtd-status" data-rtd-status role="status">${e(status)}</p>
    ${preview?report(d,ctx):editor(s)}</section>`;
  }
  function edit(ev){
    const elem=ev.target,{d,step}=registry.active;
    const prop=elem.dataset.rtdMeta;
    if(elem.id==='rtd-title'||prop==='subject'||prop==='audience'){
      if(elem.id==='rtd-title')setTitle(d,elem.value);
      else d.scope[prop]=elem.value;
      if(registry.matches){
        registry.matches=null;
        host.querySelector('.rtd-suggestions')?.remove();
      }
      const area=host.querySelector('[data-rtd-guide]');
      if(area){
        const expanded=area.querySelector?.('details')?.open;
        area.innerHTML=boundaryGuide(d);
        if(expanded&&area.querySelector?.('details'))area.querySelector('details').open=true;
      }
      const hints=hasScope(d.scope)?advice(d,ctx).values:{};
      stages[step][2].forEach(([k,,h])=>{
        const t=host.querySelector('[data-rtd-key="'+k+'"]');
        if(t)t.placeholder=hints[k]||h;
      });
      const opt=host.querySelector('[data-rtd-switch] option:checked');
      if(opt)opt.textContent=titleOf(registry.active);
    }else if(elem.hasAttribute('data-rtd-path')){
      d.path[step]=elem.value;
      host.querySelector('[data-rtd-node="'+step+'"]').textContent=elem.value||'待填写';
    }else if(elem.dataset.rtdKey==='notes'){d.notes=elem.value;}
    else if(own(d.values,elem.dataset.rtdKey)){
      const key=elem.dataset.rtdKey,changed=Boolean(d.values[key].trim())!==Boolean(elem.value.trim());
      d.values[key]=elem.value;
      if(changed)host.querySelector('[data-rtd-hints]').innerHTML=suggestions(d);
    }
    else return;
    host.querySelector('[data-rtd-progress]').textContent=progress(d);
    status='';
    host.querySelector('[data-rtd-status]').textContent='';
  }
  async function change(ev){
    const elem=ev.target,ds=elem.dataset,code=elem.value;
    status='';
    try{
      if(elem.hasAttribute('data-rtd-file')){
        const f=elem.files?.[0];
        if(!f)return;
        elem.value='';
        issue(f.size<=maxFile,'请选择 2 MB 以内的研究方案。');
        const restored=await read(await f.text(),ctx);
        if(closed)return;
        add(restored);
        status='文件校验通过，已作为独立草稿恢复。请核对所选方法和资料。';
      }else if(ds.rtdAdd&&code&&own(registry.active.d.choices,ds.rtdAdd)){
        appendChoice(registry.active.d,ctx,ds.rtdAdd,code);
      }else if(elem.hasAttribute('data-rtd-level')&&own(levelNames(),code)){
        updateRoute(registry.active.d,b=>{
          b.levels=b.levels.filter(k=>k!==code);
          if(elem.checked)b.levels.push(code);
        });
      }else if(elem.hasAttribute('data-rtd-aim')&&own(aimNames(),code)){
        updateRoute(registry.active.d,b=>{b.aim=code;});
      }else if(elem.hasAttribute('data-rtd-switch')){
        const s=registry.drafts.find(v=>v.n===Number(code));
        if(!s)return;
        activate(s);
      }else if(elem.hasAttribute('data-rtd-example')&&findItem(code)){
        add(draft(code));
        status='已打开示范课题，您可以修改各环节及技术路线。';
      }else return;
      draw();
    }catch(err){message(err.message);}
  }
  async function act(action,value){
    const s=registry.active,d=s.d;
    status='';
    try{
      if(action==='step'&&stages[Number(value)])s.step=Number(value);
      else if(action==='preview')preview=!preview;
      else if(action==='drop')confirmDelete=true;
      else if(action==='cancel')confirmDelete=false;
      else if(action==='delete'&&confirmDelete){
        registry.drafts.splice(registry.drafts.indexOf(s),1);
        if(registry.drafts.length)activate(registry.drafts.at(-1));else add(draft());
      }else if(action==='blank')add(draft());
      else if(action==='dismiss')registry.matches=null;
      else if(action==='publishScope'){
        ctx.setScope(copy(d.scope));
        return;
      }else if(action==='propose'){
        add(proposedDraft(d,ctx));
        status='已按所选层次和目的另建草稿。请补充可检验的假设和可能的反例，核实各项资料。';
      }
      else if(action==='recommend'){
        if(!d.title.trim()&&!d.scope.subject.trim()){message('请先输入题目、研究对象或选择示范课题。');host.querySelector('#rtd-title')?.focus();return;}
        registry.matches=recommend(d.title,d.scope);
      }else if(action==='use'&&findItem(value)){
        const scope=hasScope(d.scope)?d.scope:undefined;
        const next=draft(value,d.title.trim(),scope);
        if(scope&&!scope.levels.includes('power'))next.choices.tools=[];
        next.notes=d.notes;
        add(next);
        status='已按参考思路另建草稿。请根据题目调整研究问题、范围及待验证假设。';
      }else if(action==='merge'&&findItem(value)){
        const rec=findItem(value);
        for(const [key] of families){
          if(key==='tools'&&!d.scope.levels.includes('power'))continue;
          for(const item of rec.choices[key])appendChoice(d,ctx,key,item);
        }
        registry.matches=null;
        status='已补充推荐方法，原有正文与所选方法均已保留。';
      }else if(action==='fill'){
        const list=prompts(d,ctx);
        for(const {key,text} of list)d.values[key]=text;
        status='已补充 '+list.length+' 项参考内容，请核对地区、对象和适用条件。';
      }else if(action==='remove'){
        const [key,id]=value.split('/');
        if(!own(d.choices,key))return;
        d.choices[key]=d.choices[key].filter(v=>v!==id);
      }else if(action==='load'){host.querySelector('[data-rtd-file]').click();return;}
      else if(['save','print','text'].includes(action)){
        const filename='研究方案_'+(d.title.trim().replace(/[\\/:*?"<>|\x00-\x1f]/g,'_').slice(0,42)||'草稿');
        const out=action==='save'?['.json',await save(d,ctx),'application/json;charset=utf-8']:
          action==='print'?['.html',printable(d,ctx),'text/html;charset=utf-8']:['.txt','\uFEFF'+exportText(d,ctx),'text/plain;charset=utf-8'];
        if(closed)return;
        ctx.download(filename+out[0],out[1],out[2]);
        message(action==='print'?'已请求下载打印版。打开 HTML 文件后选择打印或另存为 PDF。':'已请求下载，请核对本机文件。');
        return;
      }else return;
      draw();
    }catch(err){message(err.message);}
  }
  const click=ev=>{
    const target=ev.target.closest('[data-rtd-act]');
    if(target&&host.contains(target))void act(target.dataset.rtdAct,target.dataset.rtdValue);
  };
  const enter=ev=>{
    if(ev.target.id==='rtd-title'&&ev.key==='Enter'&&!ev.isComposing){ev.preventDefault();void act('recommend','');}
  };
  const hooks={input:edit,change,click,keydown:enter};
  for(const [k,v] of Object.entries(hooks))host.addEventListener(k,v);
  draw();
  return ()=>{closed=true;for(const [k,v] of Object.entries(hooks))host.removeEventListener(k,v);};
}
const api={get items(){return allItems();},render,recommend,draft,fromIncoming,prompts,save,read,validate,printable,exportText,methodURL,advice,proposedDraft,bridges};
g.RTDesign=api;
if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
