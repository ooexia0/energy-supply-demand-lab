/* 政策与战略研究工作表。案例、专题和个人课题在本页内存中分开保留。 */
(function (g) {
  'use strict';

  const powerMenu = [
    ['政策演进时间轴', '规则何时发布，何时开始影响用户？', '政策沿革 施行日期 试点', 'pe-did'],
    ['政策工具分类', '各项措施通过什么途径改变用电行为？', '分类编码 供给型 需求型 环境型', 'leap-forecast flex-demand'],
    ['目标与措施匹配', '哪些目标有直接措施支撑，哪些仍缺配套？', '措施匹配 实施条件 政策目标', 'security flex-demand'],
    ['国家与地方对比', '同一项要求在不同地区如何落实？', '五省区 执行细则 适用对象', 'pe-shift-index pe-did'],
    ['政策协同与冲突', '两项政策是互相补充，还是可能相互抵消？', '政策组合 交叉重复 矛盾', 'flex-demand green-power-carbon'],
    ['利益主体分析', '谁能决定是否参与，谁承担成本和风险？', '利益相关者 成本分担 激励', 'flex-demand params'],
    ['政策影响传导', '规则变化通过哪些行为影响电力供需？', '因果机制 价格传导 反证', 'flex-demand load-balance'],
    ['实施效果评估', '政策实施前后，参与组与对照组的变化有多大差异？', '事前趋势 双重差分 对照', 'pe-did weather-norm'],
    ['政策情景推演', '增加午间用电，能缓解多少晚峰压力？', '分时电价 移峰 回补', 'flex-demand security'],
    ['政策建议论证', '由谁实施、按什么条件推进、如何复核成效？', '建议 实施主体 退出条件', 'security load-balance']
  ];
  const menu = [
    ['演进时间轴','研究对象经历了哪些转折，哪些变化已真正发生？','政策演进 战略沿革 阶段 里程碑 时间轴'],
    ['措施分类','采取了哪些举措，分别作用于谁、通过什么途径起作用？','政策工具 战略举措 分类编码'],
    ['目标与措施匹配','每项措施服务于什么目标，还有哪些目标缺少支撑？','战略目标 举措匹配 目标缺口'],
    ['制度与实践对比','相同问题下，不同对象的做法和适用条件有何差异？','国际比较 国家与地方 区域比较 行业对标 公司组织 案例对照'],
    ['协同与冲突','多项安排共同实施，哪些互相补充，哪些可能抵消？','政策组合 战略协同 重复投入 冲突'],
    ['利益主体分析','谁能影响决策，谁受影响，谁承担成本和风险？','利益相关者 分配 组织治理 社会群体'],
    ['影响传导','一项变化如何影响各方选择，最终带来什么结果？','行为机制 影响路径 传导链条 反证'],
    ['实施成效评估','哪些证据能说明变化与这项行动有关，还有哪些其他解释？','成效评估 过程追踪 对照 归因 证据'],
    ['情景推演','在不同条件下可能发生什么，出现哪些信号时应调整判断？','战略情景 发展趋势 演化路径 风险预警'],
    ['建议论证','由谁实施、按什么条件推进、如何复核成效？','政策建议 战略建议 实施路径 退出条件']
  ];
  const items = menu.map(([name, question, words], i) => ({
    id:'p'+String(i+1).padStart(2,'0'),name,question,tags:words.split(' '),tools:powerMenu[i][3].split(' ')
  }));
  const powerItems=powerMenu.map(([name,question,words],i)=>({...items[i],name,question,tags:words.split(' ')}));
  const generalItems=items.map(t=>({...t,tools:[]}));
  const usesPowerUnits=scope=>Array.isArray(scope?.levels)&&scope.levels.includes('power')&&scope.aim==='quant';
  const itemsFor=scope=>usesPowerUnits(scope)?powerItems:generalItems;
  // 参考读物只供选用，不将其中的示范命题套用到研究者自己的课题。
  const reading={
    p01:['t04','f12'],p02:['t02','f11'],p03:['t02','f07'],p04:['t05','f12'],p05:['t40','f11'],
    p06:['t37','f04'],p07:['t39','f20'],p08:['t02','f07'],p09:['t11','f19'],p10:['t40','f10']
  };
  const field = (label, hint, options) => ({label,hint,options});
  const select = (label, labels) => field(label,'请选择',labels.split('|'));
  const amount = label => ({label,hint:'缺数请留空',decimal:true});
  const categories = ['供给型','需求型','环境型'];
  const configs = {
    p01:{
      output:'实施进程',
      tip:'发布、施行和首次执行可分别登记。空日期排在最后，不用收录日期替代生效日期。',
      fields:[field('文件或事件','同一文件可登记多个节点'),{label:'节点日期',date:true},select('日期含义','制发日|公开日|施行日|首次执行日|复核日|其他节点'),field('适用对象','地区、用户及合同类型'),field('措施或变化','与上一阶段相比改变了什么？'),field('待核事项','明确例外、过渡期或首次结算期')],
      sample:[
        ['园区公布移峰试点方案','2027-03-01','公开日','自愿参加的工商业用户','公布午间优惠与晚峰响应选项','确认工艺可调时段'],
        ['首批用户更换用电方案','2027-04-01','首次执行日','已完成签约的企业','企业可将部分晚班工序前移','核对实际结算价差和排班'],
        ['复核首期执行情况','2027-05-10','复核日','首批用户与可比用户','对照同类生产日的分时负荷','排除停产和天气影响']
      ]
    },
    p02:{
      output:'工具类型分布',
      tip:'每条独立措施只选一个主要类型。供给型提供资源或技术，需求型形成采购或服务需求，环境型调整价格或制度条件。条数不反映政策力度。',
      fields:[field('措施','每行一项具体措施'),select('主要类型',categories.join('|')),field('作用对象','谁直接受到影响？'),field('编码理由','为什么属于这一类？'),field('拟支撑目标','同一目标使用相同名称'),field('定位或证据','文号、条款、待核资料')],
      sample:[
        ['提供分时计量改造服务','供给型','园区企业','改善分时计量能力','核清晚峰响应量','分时计量覆盖清单'],
        ['采购晚峰负荷调节服务','需求型','负荷聚合商','形成对可核验移峰服务的需求','降低晚峰负荷','调节服务采购约定'],
        ['设置午间优惠时段','环境型','工商业用户','改变不同时段的用电成本','促进午间用电','用电方案与分时账单']
      ]
    },
    p03:{
      output:'目标与措施对照',
      tip:'一行对应一项目标与一项措施。名称相同的目标或措施合并展示。没有措施时可只填目标，空格表示未登记。',
      fields:[field('政策目标','例如降低晚峰负荷'),field('措施','暂无措施可留空'),select('支撑关系','直接支撑|间接支撑|待验证|不支撑'),field('成立条件','什么条件下才有效？'),field('检验指标','可观测的行为或结果'),field('需补充的安排','如缺口或配套措施')],
      sample:[
        ['促进午间用电','设置午间优惠时段','直接支撑','价差传导至实际结算','午间用电占比','确认午间增量来源'],
        ['降低晚峰负荷','设置午间优惠时段','待验证','午间增量来自晚峰','同一用户晚峰负荷','分开核实夜间和晚峰转移量'],
        ['降低晚峰负荷','采购晚峰负荷调节服务','直接支撑','按规定窗口核验','实际履约功率','避免多项措施重复计入'],
        ['核清晚峰响应量','提供分时计量改造服务','间接支撑','可建立可比基线','计量完整率','统一响应基线计算口径']
      ]
    },
    p04:{
      output:'同一事项分地区核对',
      tip:'先统一适用对象、政策版本和执行时间。地方规划摘编可作为查找线索，不能替代实施细则。',
      fields:[field('地区','省区或试点地区'),field('比较事项','例如晚峰响应基线'),field('国家层面要求','列出适用范围和条款位置'),field('地方实施安排','列出实施文件和执行时间'),select('人工比对意见','一致|细化|存在差异|待核实'),field('差异及待核事项','执行边界、例外和权责依据')],
      sample:[
        ['甲省（假设）','分时计量','假设要求具备分时计量条件','试点逐户核验计量周期','细化','是否覆盖月中签约用户'],
        ['乙省（假设）','分时计量','假设要求具备分时计量条件','','待核实','尚缺实施细则，暂不评价']
      ]
    },
    p05:{
      output:'成对措施的作用关系',
      tip:'先找同一主体、时段和结算口径下的交集。关系由研究人员判断，两项措施作用于同一群体并不意味着存在冲突。',
      fields:[field('措施甲','第一项措施'),field('措施乙','第二项措施'),field('交集范围','对象、时段及结算环节'),select('初步关系','相互补充|可能抵消|可能重复|相互独立|待核实'),field('判断理由','成本、收益或约束如何改变？'),field('核查或调整方式','所需证据、去重或协调安排')],
      sample:[
        ['午间优惠','分时计量改造','签约用户的午间结算','相互补充','计量条件使实际移峰量可核实','抽取改造前后完整账单'],
        ['晚峰服务采购','同一时段的响应补贴','同一企业、同一笔可调负荷','可能重复','同一减载量可能重复申报','按用户、日期和响应窗口去重'],
        ['午间优惠','按月最大需量计费','高负荷企业集中移峰','可能抵消','若刷新最大需量，新增支出可能抵消节省额','核算全月电费变化']
      ]
    },
    p06:{
      output:'决策影响力与受影响程度',
      tip:'分别判断主体能否影响实施，以及政策对其成本、收益或服务的影响。两项均为定性判断，缺一项暂不归类。',
      fields:[field('主体','用户、聚合商或管理单位'),select('决策影响力','较高|较低'),select('受影响程度','较高|较低'),field('预期收益','可能获得的收益'),field('成本或阻力','谁承担成本？'),field('需核实的行为','访谈或可观测指标')],
      sample:[
        ['园区生产企业','较高','较高','降低购电费用','排班调整和停机损失','核对净收益与生产节拍'],
        ['值班员工','较低','较高','错开夜间作业','轮班变化','访谈可调整的班次'],
        ['试点组织方','较高','较低','改善晚峰供需','组织和监督成本','核对执行窗口和响应资格']
      ]
    },
    p07:{
      output:'影响路径与反证',
      tip:'用能够观测的变化连接各环节。每条路径均为待验证假设，需同时列出相反结果或其他解释。',
      fields:[field('措施或规则','改变了什么？'),field('对主体的影响','价格、资格或履约约束'),field('行为变化','用户实际采取何种措施？'),field('供需结果假设','写明方向和时段'),field('验证依据','需要哪些资料？'),field('可能的反证','什么情况会推翻判断？')],
      sample:[
        ['午间优惠','午间结算价降低','把晚班工序移至午间','晚峰负荷下降','同一用户分时负荷与生产记录','午间增加主要来自夜班，晚峰不变'],
        ['午间优惠','充电成本下降','车辆集中在午间开始充电','可能形成新的用电高峰','分时充电功率和园区最大需量','充电分批启动，新增功率分散']
      ]
    },
    p08:{
      output:'实施前后用电变化对照',
      tip:'同口径比较两组用户晚峰平均功率。变化之差为参与组前后变化减对照组前后变化。负值表示参与组相对回落，仍须检验事前趋势和同期干扰。',
      fields:[field('分组或试点','两组应有可比的产能和班次'),field('比较窗口','实施日、前后日期及晚峰时段'),amount('参与组实施前（兆瓦）'),amount('参与组实施后（兆瓦）'),amount('对照组实施前（兆瓦）'),amount('对照组实施后（兆瓦）'),field('可比性及干扰因素','事前趋势、气温、产量和同期措施')],
      sample:[
        ['可调整班次的制造企业','试点前后各 4 周同类工作日，18—20 时','48','42','45','43','事前趋势尚未核实，需排除订单下降'],
        ['连续生产企业','试点前后各 4 周同类工作日，18—20 时','51','50','48','46','核对检修与停产日期']
      ]
    },
    p09:{
      output:'午间转移与晚峰净减量',
      tip:'假设午间与晚峰窗口等长。晚峰转出功率等于午间新增平均功率乘以来自晚峰的比例。再扣除同一晚峰的回补功率，得到晚峰净减量。各情景不能相加。',
      fields:[field('情景名称','例如按现状延续'),amount('午间新增平均功率（兆瓦）'),amount('其中来自晚峰（%）'),amount('晚峰回补功率（兆瓦）'),field('条件与限制','可调整工序、班次、窗口与口径')],
      sample:[
        ['基准情景','0','0','0','沿用原有安排'],
        ['主要从夜间转入','20','10','1','午间与晚峰各取 2 小时，其他来源不计入晚峰'],
        ['主要从晚峰转入','20','80','3','相同午间增量，更多晚班工序前移'],
        ['出现集中回补','20','10','4','部分工序晚峰重启，晚峰负荷可能增加']
      ]
    },
    p10:{
      output:'建议与落实条件',
      tip:'写明措施、责任人、前提、证据、成本和退出条件。表内只检查缺项，是否具备实施条件仍需结合实际论证。',
      fields:[field('建议措施','谁应做什么？'),field('实施主体','谁有权决策或执行？'),field('必要前提','资质、合同或计量条件'),field('依据及待核证据','列明依据，区分事实与假设'),field('成本与风险','新增支出和潜在副作用'),field('跟踪指标','统计期、指标及复核方法'),field('调整或退出条件','观察到什么结果时需要调整？')],
      sample:[
        ['按工序分批试行午间移峰','园区服务机构与自愿参与企业','具备分时计量和排班调整条件','先核对账单、工序台账和移峰前后曲线','生产衔接成本上升，可能形成新峰','按周核对晚峰净减量和全天最大需量','晚峰未改善或新峰持续升高时调整班次安排'],
        ['核验晚峰服务履约量','试点组织方','取得用户授权并统一基线','对照同类生产日和响应记录','需防止重复申报','每月核对重复申报及履约偏差','']
      ]
    }
  };

  // 研究口径随对象调整。下面的分类服务于当前课题，可按研究设计补记其他举措。
  const profiles={
    world:['国际与全球','明确比较国家或组织，先核对术语、法律层级和统计年份。','规则协调|能力建设|合作机制|其他','国家或国际组织','参照对象做法','比较对象做法'],
    nation:['国家','区分政策目标、正式要求、试点执行与监督反馈，明确不同部门的职责。','能力建设|需求引导|规则约束|其他','部门或地区','国家层面安排','执行层面做法'],
    region:['区域','区分本地条件与跨区域影响，说明参照地区如何选取。','公共服务|协同治理|发展支持|其他','区域或城市','参照地区做法','本地区做法'],
    industry:['行业','围绕产业链环节、企业分化和竞争条件取证，避免以龙头企业代表全行业。','产品与市场|生产工艺|供应链协作|其他','细分行业或环节','传统做法','新做法'],
    company:['公司','明确业务流程、岗位权限和资源投入，核对一线实际执行与管理要求。','组织与人才|业务流程|数据与技术|其他','部门或业务单元','公司层面安排','部门实际做法'],
    people:['社会','分群体考察机会、负担和可及性，主动寻找被低估或遗漏的人群。','服务提供|参与机制|权益保障|其他','群体或社区','参照群体情况','目标群体情况'],
    custom:['自定义','写明研究对象、观察时段和需要回答的问题，区分事实与推断。','资源配置|制度安排|行为引导|其他','比较对象','基准情况','对照情况'],
    power:['能源电力','分别核实适用对象、实际结算条件和分时实绩，避免从名义价格直接推断成效。']
  };
  const goals={
    open:['综合研判','明确问题与范围，保留不同解释。'],
    trend:['形势与趋势','区分短期波动与长期变化，列明可能改变趋势的信号。'],
    strategy:['战略与定位','比较可选方案、资源约束与放弃其他路径的代价。'],
    rules:['制度与治理','核实文件的权威性、适用范围、生效时间和执行责任。'],
    impact:['影响与评价','提出可以相互区分的解释，查找对照和反证。'],
    path:['实施与行动','按阶段明确牵头主体、前置条件和调整节点。'],
    quant:['定量测算','明确指标、单位、基期、样本和可比条件。可先整理证据，再开展测算。']
  };
  const demos={
    nation:{title:'国家如何平衡人工智能公共服务创新与治理责任？',aim:'rules',subject:'公共服务中的人工智能治理',audience:'政策研究人员',short:'国家 · 治理框架',
      rows:{
        p01:[
          ['提出公共服务辅助审核试点','2027-01-15','公开日','候选部门','公开征求风险分级意见','区分征求意见与正式要求'],
          ['首批部门试行人工复核','2027-05-01','首次执行日','试点窗口','高影响事项交由专人复核','查验实际执行记录']],
        p02:[
          ['建设共用评测环境','能力建设','公共服务部门','降低单独测试成本','提高可核查性','测试范围清单'],
          ['试购可审计的辅助审核服务','需求引导','服务商','采购带动可审计产品供给','支持试用创新','采购验收条目'],
          ['保留人工申诉渠道','规则约束','试点部门','明确人工处置责任','保障申诉权利','申诉处置流程']],
        p03:[
          ['保障申诉权利','保留人工申诉渠道','直接支撑','用户知道如何申请','申诉受理和处理过程','公布办理时限'],
          ['提高可核查性','建设共用评测环境','间接支撑','评测样本覆盖特殊人群','样本覆盖范围','补充跨部门复评']],
        p04:[
          ['甲部门','人工复核','高影响事项保留人工判断','复核岗签字后再办结','细化','谁有纠正权限'],
          ['乙部门','人工复核','高影响事项保留人工判断','仅登记抽检结果','存在差异','抽检是否覆盖关键事项']],
        p05:[
          ['试点采购','统一接口','服务商准入','相互补充','减少重复对接','核验小机构接入成本'],
          ['压缩办结时间','逐单人工复核','高影响事项','可能抵消','复核岗位运力有限','分风险等级观察积压']],
        p06:[
          ['牵头部门','较高','较高','形成共同规则','监管与协调支出','是否能纠正跨部门差异'],
          ['异议申请人','较低','较高','保留复核机会','举证和等待成本','访谈未完成申诉者']],
        p07:[
          ['设立复核岗','责任落实到人','抽取有异议的个案复查','错误决定更易纠正','原始决定和复核记录','复核岗只作形式确认'],
          ['提供共用评测','降低试验门槛','更多部门试用','可用场景增加','试点申请与使用记录','只有申请增加，实际使用不变']],
        p08:[
          ['申诉能否得到实质复核','试点前后同类事项','旧流程仅有受理记录','试点档案增加复核理由','比较未启用新流程的窗口','可能源于同期文书规范调整','抽查更正记录并访谈申请人'],
          ['小部门是否能参与','第一轮试点','单独评测成本较高','出现跨部门联合评测申请','核对未获支持部门的参与情况','同期专项经费也可能降低成本','核对经费来源与实际使用记录']],
        p09:[
          ['分级试点扩围','可识别高影响事项','基层先处理低风险任务','有望扩大应用范围','低风险事项复核争议减少','错误分类可能掩盖风险','保留随机复审'],
          ['复核能力不足','跨部门争议增加','部门收窄使用范围','创新进度可能放缓','复核积压且处理周期延长','季节性业务高峰也可造成积压','增加复核培训并缩小试点范围']],
        p10:[
          ['分级安排人工复核','试点牵头部门','明确风险分类','比较纠正案例与遗漏案例','扩大等待成本','复核结论及实际更正','连续出现遗漏时暂停扩围'],
          ['设置异议回访','公共服务窗口','申请人同意回访','需补未完成申诉者样本','样本选择偏差','按月对比受理和解决情况','不具备代表性时补充走访']]
      }},
    industry:{title:'人工智能质检会如何改变制造业供应商的竞争格局？',aim:'trend',subject:'制造业质检与供应链竞争',audience:'行业研究人员',short:'行业 · 制造业竞争',
      rows:{
        p01:[
          ['试验智能质检','2027-02-01','试点开始','样本工厂','在单一产线试用视觉检测','保留同期人工复检'],
          ['采购方修改验收条件','2027-09-15','首次执行日','首批供应商','新增可追溯检测要求','核对新订单是否执行']],
        p02:[
          ['按质检记录提供分级服务','产品与市场','采购企业','差异化质量承诺','获得长期订单','合同条款'],
          ['在产线部署视觉检测','生产工艺','加工厂','改变质检工序','减少返工','缺陷分类与复检记录'],
          ['共享缺陷编码','供应链协作','上下游厂家','降低对账成本','加快验收','接口与争议清单']],
        p03:[
          ['降低返工','视觉检测','间接支撑','发现问题后及时停线修正','同批次返工','追踪发现至处置时间'],
          ['进入高端供应链','分级服务','待验证','买方认可质量承诺','新增合格供方','比较客户选择依据']],
        p04:[
          ['标准零部件','检测成本','人工逐件检查','设备批量检测','存在差异','订单量能否摊薄成本'],
          ['定制零部件','检测成本','按图复核','识别后人工再判','待核实','小批量样本能否支撑识别']],
        p05:[
          ['共享缺陷编码','跨厂复检','上下游验收','相互补充','缺陷口径有望一致','复查同批次判定'],
          ['快速交付承诺','逐件复检','交付周期','可能抵消','人工复核形成等待','检查不同工序排队时间']],
        p06:[
          ['核心采购商','较高','较高','控制来料质量','接口改造成本','是否改变供应商选择标准'],
          ['中小供应商','较低','较高','以质量争取新订单','设备和维护投入','比较已转型与未转型的同类企业']],
        p07:[
          ['智能质检普及','追溯成本降低','采购商采用过程记录','质量记录可能成为准入条件','招标文件与入围名单','买方仍只看报价'],
          ['检测设备投入','固定成本增加','大厂扩大批量','行业集中度可能提高','订单分布与进入退出记录','小厂可租用共用设备']],
        p08:[
          ['订单是否向头部企业集中','同品类前后两季','采购集中于少数老供应商','新名单仍以老供应商为主','比较尚未调整质检条件的客户','原有长期合同可能锁定份额','单独追踪新招标项目'],
          ['缺陷减少能否转化为溢价','同产品新签合同','客户按价格选择','新增质量验收条款','比较同等级未改造产品','原材料等级可能同步提高','核对材质与实际成交价']],
        p09:[
          ['追溯成为准入门槛','主要采购方采用统一验收口径','上游增加检测投入','低批量供应商承压','招标普遍要求可追溯记录','共享检测可能降低门槛','跟踪第三方服务价格'],
          ['共享检测加快普及','公共服务可按批收费','中小企业按需购买','竞争可能转向交付和设计能力','新增中小供应商入围','小批订单增加也会改变名单','拆分不同批量的中标情况']],
        p10:[
          ['试行联合评测','行业协会','样本企业同意共享匿名记录','核验缺陷分类一致性','同类企业样本不足','每季复查一致性','不同品类差异过大时分别评估'],
          ['建立分层订单跟踪','行业研究部门','区分长协和新增订单','需补新签订单材料','头部企业样本偏多','中小企业新签份额','样本变化时重建可比组']]
      }},
    company:{title:'公司如何组织人工智能辅助客服应用，并明确人工复核责任？',aim:'path',subject:'企业客服应用与组织分工',audience:'公司管理层与业务负责人',short:'公司 · 应用组织',
      rows:{
        p01:[
          ['批准内部试用','2027-01-08','决策日','客服部门','限定为常见问题起草','复核人员是否到岗'],
          ['启动首批试用','2027-02-03','首次执行日','一线客服','人工确认后发送答复','记录人工修订原因']],
        p02:[
          ['明确复核岗','组织与人才','班组长','划分最终责任','减少错误答复','岗位职责表'],
          ['复杂工单转人工','业务流程','客服专员','改变处理顺序','及时处理例外','升级记录'],
          ['维护统一知识库','数据与技术','知识管理团队','提供可追溯答案','统一答复口径','知识库更新时间']],
        p03:[
          ['减少错误答复','明确复核岗','直接支撑','有纠正权限','抽查错误记录','建立疑难工单反馈通道'],
          ['缩短等待','复杂工单转人工','待验证','人工坐席有余量','复杂工单等待时间','观察积压和二次来电']],
        p04:[
          ['售后组','异常工单','复杂问题转人工','按清单升级到组长','细化','检查高峰时段执行'],
          ['咨询组','异常工单','复杂问题转人工','由坐席自行判断','存在差异','收集误分类案例']],
        p05:[
          ['统一知识库','复核员培训','客服标准答案','相互补充','更新后可统一口径','对照知识版本和培训记录'],
          ['按结单量考核','人工复核','坐席绩效','可能抵消','赶进度可能压缩复核','检查实际修改和复核用时']],
        p06:[
          ['客服经理','较高','较高','改善交付质量','培训与排班','能否在高峰留足复核人手'],
          ['一线坐席','较低','较高','减少重复录入','异常判断负担','访谈不同资历的客服人员']],
        p07:[
          ['起草常见答复','减少录入时间','坐席有更多时间核对','错误答复有望下降','修订日志和质量抽检','实际节约时间用于更多接单'],
          ['复杂工单转人工','疑难问题集中','复核员队列加长','客户等待可能变长','队列日志与二次来电','增配人员抵消新增工作量']],
        p08:[
          ['试用组能否减少重复咨询','试用前后同类咨询','反复解释退换条件','试用组重复来电减少','观察未试用班组的同期变化','同期售后规则简化','回看规则版本与工单记录'],
          ['复核责任是否落实','试用首月','仅保留办理人姓名','部分工单有修改理由','比较高峰与常态班次','强制填表不等于实质审核','抽查错误建议被否决的案例']],
        p09:[
          ['稳步扩围','知识库及时更新','简易事项交由更多班组试用','处理效率可能提高','修订减少且投诉未上升','咨询结构变简单也会缩短时长','按工单难度复查'],
          ['复核瓶颈','复杂工单集中','班组延长复核队列','等待可能抵消起草节省','升级工单积压','也可能是短期促销所致','缩小适用范围并调整班次']],
        p10:[
          ['先在低风险咨询中试用','客服经理','明确人工确认权限','核实培训和抽检记录','错误答复外发','分周复核退回原因','重复出现同类错误时停止扩围'],
          ['建立知识版本追踪','知识管理团队','明确更新责任人','调取变更与修订日志','维护工作增加','每月复核失效条目','出现过期答复时暂停相关模块']]
      }},
    power:{title:'分时价格调整能否减轻园区晚峰压力？',aim:'quant',subject:'园区用电与晚峰调节',audience:'供需研究人员',short:'电力 · 分时价格'}
  };

  const trim = x => String(x ?? '').trim();
  const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const sourceFilled=s=>!s.manual||[s.title,s.issuer,s.locator,s.note,s.url].some(trim);
  const filled = row => row.v.some(trim) || row.sources.some(sourceFilled);
  const unique = a => Array.from(new Set(a.filter(Boolean)));
  const type = id => items.find(x=>x.id===id);
  const fmt = x => x!==0&&Math.abs(x)<0.0001 ? x.toExponential(2) : Number(x.toFixed(4)).toLocaleString('zh-CN',{maximumFractionDigits:4});
  const signed = x => (x>0?'+':'')+fmt(x);
  const num = x => /^(?:[0-9]+(?:\.[0-9]{1,4})?|\.[0-9]{1,4})$/.test(trim(x)) && Number(x)<=1e9 ? Number(x) : null;
  function validDate(x){
    if(!/^\d{4}-\d\d-\d\d$/.test(x))return false;
    const t=Date.parse(x+'T00:00:00Z');
    return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===x;
  }
  function normalize(scope={}){
    const levels=unique((Array.isArray(scope?.levels)?scope.levels:[]).filter(k=>typeof k==='string'&&Object.hasOwn(profiles,k)));
    const short=(x,n)=>trim(x).replace(/[\r\n\t]/g,' ').slice(0,n);
    return {levels:levels.length?levels:['custom'],aim:typeof scope?.aim==='string'&&Object.hasOwn(goals,scope.aim)?scope.aim:'open',
      title:short(scope?.title,240),subject:short(scope?.subject,160),audience:short(scope?.audience,160)};
  }
  function scopeName(scope){return scope.levels.map(k=>g.RTScope?.levelNames?.[k]||profiles[k][0]).join('、')}
  function demoScope(id){
    const d=demos[id];
    return normalize({levels:[id],aim:d.aim,title:d.title,subject:d.subject,audience:d.audience});
  }
  function scopeNote(scope){
    return scope.levels.map(k=>k==='power'&&!usesPowerUnits(scope)?'区分行业规则、监管职责、市场行为和实际执行结果。':profiles[k][1]).join('')+goals[scope.aim][1];
  }
  function schema(scope){
    if(usesPowerUnits(scope))return configs;
    const subjects=scope.levels.filter(k=>k!=='power');
    const key=subjects.length===1?subjects[0]:'custom';
    const [, ,types,who,left,right]=profiles[key];
    return {
      p01:{output:'关键节点与实际变化',tip:'区分提出、决策、试行和实施。按实际日期排列，未查明的日期留空，不以资料收录日代替。',
        fields:[field('文件、事件或决策','同一事件可按不同阶段分行登记'),{label:'节点日期',date:true},
          select('日期含义','制发日|公开日|决策日|试点开始|施行日|首次执行日|复核日|其他节点'),field('涉及对象','国家、机构、行业或特定群体'),
          field('具体变化','与前一阶段相比改变了什么？'),field('待核事项','执行范围、版本或适用条件')]},
      p02:{output:'措施类型分布',tip:'按主要作用逐项归类。当前分类为研究建议，归类依据和备选解释可在记录中补充。措施数量不代表实施力度。',
        fields:[field('措施或行动','每行一项行动'),select('主要类型',types),field('作用对象','谁直接受到影响？'),field('分类理由','作用如何发生？'),field('拟支撑目标','同一目标使用相同名称'),field('依据','出处、条款、观察或访谈记录')]},
      p03:{...configs.p03,fields:[field('研究目标','希望改变哪种状况？'),...configs.p03.fields.slice(1)]},
      p04:{output:'对象与做法对照',tip:'统一比较事项和观察时段，分别记录两方做法。标明对象、版本和相关条件，缺资料时不推断一致或不同。',
        fields:[field(who,'列明对象或分组'),field('比较事项','例如适用范围、进入条件或执行责任'),field(left,'填写参照对象及依据'),field(right,'填写比较对象及依据'),
          select('比较意见','一致|细化|存在差异|待核实'),field('差异及待核事项','识别情境、时间或样本差异')]},
      p05:{output:'行动之间的关系',tip:'先确认相关主体和实施条件是否重叠，再记录协同、抵消或重复的理由。交集本身不能证明冲突。',
        fields:[field('行动甲','第一项举措'),field('行动乙','第二项举措'),field('交集范围','共同对象、时间或具体环节'),...configs.p05.fields.slice(3)]},
      p06:{...configs.p06,tip:'按实际决策影响力和受影响程度分类，分别记录收益、负担和参与机会。两项判断都填写后才归类。',
        fields:[field('相关主体','个人、群体、部门或组织'),...configs.p06.fields.slice(1)]},
      p07:{output:'作用路径与反证',tip:'从变化起点写到预期结果。每个环节都要能被观察，并考虑不同机制可能导致相同结果。',
        fields:[field('行动或变化','什么发生了改变？'),field('对主体的影响','机会、资源、约束或动机'),field('行为变化','主体可能如何选择？'),
          field('预期结果','在何种条件下发生何种变化？'),field('验证依据','需要查找哪些材料？'),field('反证或其他解释','哪些情况会使判断不成立？')]},
      p08:{output:'实施证据与替代解释',tip:'先记录前后变化，再核对对照情况和同期因素。只有访谈、文本或个案时也能使用。观察到的变化不能直接归因于措施。',
        fields:[field('评价问题','想核实的实际成效'),field('观察范围','时期、对象、比较口径'),field('实施前情况','原有做法及依据'),field('实施后观察','记录实际变化，区分事实与受访者判断'),
          field('对照情况','未参与者、其他时期或相反案例'),field('替代解释','还有什么能解释这一变化？'),field('补证办法','用何种证据区分不同解释？')]},
      p09:{output:'情景条件与应对方案',tip:'在相同问题下设置不同条件，列明可能反应、观察信号和反向证据。情景用于检验判断，不能代替预测。',
        fields:[field('情景名称','区分不同发展路径'),field('关键条件','哪些条件发生改变？'),field('主体行动','谁可能采取什么行动？'),field('可能结果','影响方向及范围'),
          field('观察信号','什么迹象支持这个情景？'),field('反证或替代解释','哪些变化会推翻初步判断？'),field('备选方案','信号出现时如何调整？')]},
      p10:{...configs.p10,fields:[field('建议措施','希望推动的具体改变'),field('实施主体','谁有权决策和执行？'),field('必要前提','制度、人员、资源与时间要求'),
        field('依据及待核证据','事实、假设、还需核实的信息'),field('成本与风险','资源占用、机会成本和副作用'),field('跟踪指标','定性观察或量化指标及核查频率'),field('调整或退出条件','根据哪些信号决定是否调整？')]}
    };
  }
  const configFor=(id,book)=>book?.config?.[id]||configs[id];
  const contextOf=new WeakMap();
  function blank(id,values=[],sources=[],book){
    const r={v:configFor(id,book).fields.map((_,i)=>String(values[i]??'')),sources:sources.filter(sourceFilled).map(s=>({...s}))};
    if(book)contextOf.set(r,{power:book.power,config:book.config});
    return r;
  }
  // 旧版离线复核直接调用 createBook(true) 检查电力案例。界面始终显式传入研究范围。
  function createBook(example,scope){
    const requested=normalize(scope===undefined?{levels:['power'],aim:'quant'}:scope);
    const demo=example?(requested.levels.find(k=>Object.hasOwn(demos,k))||'nation'):'';
    const actual=demo?demoScope(demo):requested;
    const power=usesPowerUnits(actual);
    const book={example,demo,power,scope:actual,title:actual.title,config:schema(actual),items:itemsFor(actual),
      selected:{},deleted:{},keyword:power&&example?'分时电价':'',chosen:'',part:0};
    book.rows=Object.fromEntries(items.map(({id})=>{
      const data=example?(power?configs[id].sample:demos[demo].rows[id]):[[]];
      return [id,data.map(v=>blank(id,v,[],book))];
    }));
    return book;
  }
  // 选定电力领域不等同于要求测算。两种口径保留各自记录，切换不会把文字错当数值。
  function setAim(book,aim){
    if(book.example||!Object.hasOwn(goals,aim))return false;
    book.scope.aim=aim;
    if(usesPowerUnits(book.scope)===book.power)return false;
    const alternate=book.alternate||createBook(false,book.scope);
    const fields=['power','config','items','rows','selected','deleted','keyword','chosen','part','level'];
    book.alternate=Object.fromEntries(fields.map(k=>[k,book[k]]));
    for(const k of fields)book[k]=alternate[k];
    return true;
  }

  // 输入为空时保留缺项。数值全部齐备后才比较，不以缺失值代替零。
  function effect(v){
    const [a,b,c,d]=[2,3,4,5].map(i=>num(v[i]));
    if([a,b,c,d].includes(null))return null;
    const diff=(end,start)=>Math.round(end*10000)-Math.round(start*10000);
    const p=diff(b,a),q=diff(d,c);
    return {participant:p/10000,control:q/10000,delta:(p-q)/10000};
  }
  function scenario(v){
    const [addition,share,returnMW]=[1,2,3].map(i=>num(v[i]));
    if([addition,share,returnMW].includes(null)||share>100)return null;
    const raw=BigInt(Math.round(addition*10000))*BigInt(Math.round(share*10000));
    const minus=BigInt(Math.round(returnMW*10000))*1000000n;
    return {addition,shifted:Number(raw)/1e10,net:Number(raw-minus)/1e10};
  }
  const tally=(rows,pos,labels)=>labels.map(name=>[name,rows.filter(v=>v[pos]===name).length]);
  function summarize(id,records,book=contextOf.get(records[0])){
    const config=configFor(id,book),generic=book?.power===false;
    const rows=records.filter(filled).map(r=>r.v.map(trim));
    const count=rows.length, title=config.output;
    const result=(headers,body,summary,extra={})=>({title,headers,body,summary:count?summary:'添加记录后，这里将显示分析结果。',count,...extra});
    const table=(names,cols,summary,extra={})=>result(names.split('|'),rows.map(r=>cols.map(i=>r[i])),summary,extra);
    if(id==='p01'){
      const ordered=rows.slice().sort((a,b)=>(validDate(a[1])?Date.parse(a[1]):Infinity)-(validDate(b[1])?Date.parse(b[1]):Infinity));
      const missing=ordered.filter(v=>!validDate(v[1])||!v[2]).length;
      return result(['日期','节点性质','文件或事件','适用对象','措施或变化'],ordered.map(v=>[validDate(v[1])?v[1]:'日期待核',v[2],v[0],v[3],v[4]]),
        '共 '+count+' 个节点，'+missing+' 个待补日期或日期含义。',{kind:'timeline'});
    }
    if(id==='p02'){
      const bars=tally(rows,1,config.fields[1].options);
      const pending=count-bars.reduce((n,x)=>n+x[1],0);
      return table('措施|类型|作用对象|编码理由',[0,1,2,3],'已分类 '+(count-pending)+' 项，待编码 '+pending+' 项。',{bars});
    }
    if(id==='p03'){
      const goals=unique(rows.map(r=>r[0])),measures=unique(rows.map(r=>r[1]));
      const matrix=goals.map(goal=>[goal,...measures.map(m=>{
        const matches=unique(rows.filter(v=>v[0]===goal&&v[1]===m).map(v=>v[2]||'待验证'));
        return matches.length>1?'意见不一':matches[0]||'';
      })]);
      const gap=matrix.filter(r=>!r.slice(1).includes('直接支撑')).map(r=>r[0]);
      return result(['目标',...measures],matrix,'登记 '+goals.length+' 项目标、'+measures.length+' 项措施。'+(gap.length?'未确认直接支撑措施的目标有'+gap.join('、')+'。':'')+
        (rows.some(v=>!v[0])?'有记录尚未填写目标。':'')+(matrix.some(r=>r.slice(1).includes('意见不一'))?'同一组合存在不同意见，请复核。':''),{kind:'matrix'});
    }
    if(id==='p04'){
      const complete=rows.filter(v=>v.slice(0,4).every(Boolean)).length;
      return result([1,0,2,3,4,5].map(i=>config.fields[i].label),rows.slice().sort((a,b)=>a[1].localeCompare(b[1],'zh-CN')).map(v=>[v[1],v[0],v[2],v[3],v.slice(0,4).every(Boolean)?v[4]:'待补资料',v[5]]),
        '涉及 '+unique(rows.map(v=>v[0])).length+' 个'+(generic?'比较对象':'地区')+'。'+(count-complete)+' 项缺少比较对象或一侧资料。');
    }
    if(id==='p05'){
      const attention=rows.filter(v=>['可能抵消','可能重复'].includes(v[3])&&v[0]&&v[1]&&v[2]).length;
      return result([config.fields[0].label,'相互作用',config.fields[1].label,'交集范围','核查或调整方式'],rows.map(v=>[v[0],v.slice(0,3).every(Boolean)?v[3]:'交集待核',v[1],v[2],v[5]]),
        '已登记 '+count+' 组。人工标注中有 '+attention+' 组可能抵消或重复，需核对相关主体与条件。',{kind:'matrix'});
    }
    if(id==='p06'){
      const levels=['较高','较低'];
      const groups=levels.map(power=>['影响力'+power,...levels.map(impact=>unique(rows.filter(v=>v[1]===power&&v[2]===impact).map(v=>v[0])).join('、'))]);
      return result(['决策影响力','受影响较高','受影响较低'],groups,'尚有 '+rows.filter(v=>!v.slice(0,3).every(Boolean)).length+' 项未归类。核对高影响力主体的决策权限，另行听取受影响较大群体的意见。',{kind:'matrix'});
    }
    if(id==='p07'){
      return table(config.fields.map(f=>f.label).join('|'),[0,1,2,3,4,5],
        '列出 '+count+' 条假设路径，'+rows.filter(v=>!v[4]||!v[5]).length+' 条待补证据或反证。',{kind:'chain'});
    }
    if(generic&&id==='p08'){
      const before=rows.filter(v=>!v[1]||!v[2]||!v[3]).length;
      const comparison=rows.filter(v=>!v[4]).length,other=rows.filter(v=>!v[5]||!v[6]).length;
      return result(['评价问题','实施前','实施后','对照情况','替代解释','还需补充'],rows.map(v=>[v[0],v[2],v[3],v[4],v[5],
        config.fields.filter((f,i)=>!v[i]).map(f=>f.label).join('、')||'已填写，待核实']),
        '观察范围或前后证据不完整 '+before+' 项，缺对照 '+comparison+' 项，缺替代解释或补证办法 '+other+' 项。疑点可重叠，不作因果判定。');
    }
    if(generic&&id==='p09'){
      const uniqueConditions=unique(rows.map(r=>r[1])).length;
      const signs=rows.filter(v=>!v[4]||!v[5]).length;
      return table('情景|关键条件|可能结果|观察信号|反向证据或替代解释|应对方案',[0,1,3,4,5,6],
        '共 '+count+' 个情景，'+signs+' 个缺少观察信号或反向证据，'+rows.filter(v=>!v[6]).length+' 个待补应对方案。'+
        (uniqueConditions<2?'建议另设不同条件作对照。':'请用同一时期、相同范围的证据比较各情景。'));
    }
    if(id==='p08'||id==='p09'){
      const evaluate=id==='p08'?effect:scenario,calcs=rows.map(evaluate);
      const missing=calcs.filter(x=>!x).length;
      const bars=[];
      const body=calcs.map((x,i)=>{
        const label=rows[i][0]||'记录 '+(i+1);
        if(!x)return [label,'','', '数据待补'];
        if(id==='p08'){
          bars.push([label,x.delta]);
          return [label,signed(x.participant),signed(x.control),signed(x.delta)];
        }
        bars.push([label,x.net]);
        return [label,fmt(x.addition),fmt(x.shifted),signed(x.net)];
      });
      const note=(id==='p08'?'变化之差按兆瓦列示，不能直接认定为政策净效应。':'正值表示减轻晚峰压力，负值表示晚峰用电反而增加。')+
        (missing?'有 '+missing+' 项数据缺失或超出范围，未计算。':'');
      return result(id==='p08'?['分组','参与组变化','对照组变化','变化之差']:['情景','午间新增','晚峰转出','晚峰净减量'],body,note,
        {bars,unit:'兆瓦',barLabel:id==='p08'?'变化之差':'晚峰净减量'});
    }
    const gaps=rows.map(v=>config.fields.filter((_,i)=>!v[i]).map(f=>f.label).join('、'));
    return result(['建议','主体','跟踪指标','调整或退出条件','论证缺项'],rows.map((v,i)=>[v[0],v[1],v[5],v[6],gaps[i]||'字段已填']),
      '共 '+count+' 项建议，'+gaps.filter(Boolean).length+' 项待补。需另行核实依据和执行权限。');
  }

  // 只读取站内固定资料。检索词、研究问题和用户填写的内容均不参与网络请求。
  function safeURL(value){
    if(!/^https?:\/\/[^\s]+$/i.test(trim(value)))return '';
    try{
      const u=new URL(trim(value));
      return !u.username&&!u.password ? u.href : '';
    }catch{return ''}
  }
  const array=x=>Array.isArray(x)?x:[];
  function catalogue(catalog,reader,plans){
    const docs=array(catalog?.items).map(x=>{
      const doc=reader?.documents?.[x.id];
      const anchor='#policy/'+encodeURIComponent(x.id);
      return {title:trim(x.title),url:safeURL(x.url)||safeURL(doc?.url),anchor,
        date:trim(x.date),dateType:trim(x.dateType)||'目录日期',number:trim(x.number),issuer:trim(x.issuer),issued:trim(x.issuedDate),
        status:x.reviewStatus==='reviewed'?'目录已复核':'目录待核',level:'国家文件',
        parts:[{label:'正文',paragraphs:array(doc?.paragraphs)},...array(doc?.attachments).map(a=>({
          label:trim(a.title)||'附件',paragraphs:array(a.paragraphs),url:safeURL(a.url)
        }))]};
    });
    array(plans?.provinces31).forEach(p=>docs.push({
      title:p.name+'“十五五”规划摘编',url:'',anchor:'#policy/15fyp',region:trim(p.name),
      date:trim(plans.updatedAt),dateType:'资料更新日',status:'待核摘编',level:'省级规划摘编',
      parts:[{label:'平台摘编',paragraphs:[p.planDocStatus,p.targets2030,p.newPowerSystemPath].filter(Boolean)}]
    }));
    return docs.map((doc,index)=>{
      const lines=doc.parts.flatMap(p=>p.paragraphs.map((text,i)=>({text:trim(text),locator:p.label+' · 第 '+(i+1)+' 段',url:p.url||doc.url})));
      const search=[doc.title,doc.number,doc.issuer,doc.level,...lines.map(line=>line.text)].join('\n').toLowerCase();
      return {...doc,index,lines,search};
    });
  }
  const terms=q=>trim(q).toLowerCase().split(/\s+/).filter(Boolean);
  function filterDocs(docs,q,level=''){
    const keys=terms(q);
    return docs.filter(d=>(!level||d.level===level)&&keys.every(k=>d.search.includes(k)));
  }
  function matches(doc,q){
    const keys=terms(q);
    if(!keys.length)return doc.lines;
    const hits=doc.lines.filter(line=>keys.some(k=>line.text.toLowerCase().includes(k)));
    return hits.length?hits:doc.lines;
  }
  function cite(doc,line){
    return {title:doc.title,level:doc.level,issuer:doc.issuer||'',date:doc.date,dateType:doc.dateType,
      number:doc.number||'',status:doc.status,issued:doc.issued||'',region:doc.region||'',
      locator:line?.locator||'仅目录，未取得段落',anchor:doc.anchor,url:line?.url||doc.url};
  }
  function citationText(s){
    if(s.manual)return ['手工记录，需核实',s.title,s.issuer,s.locator,s.note,s.url].map(trim).filter(Boolean).join(' · ');
    return [s.level,s.title,s.number,s.issuer,s.status,s.issued?'制发日 '+s.issued:'',
      s.date?s.dateType+' '+s.date:'',s.locator,s.url||s.anchor].filter(Boolean).join(' · ');
  }
  function addSource(record,source,id){
    if(record.sources.some(s=>s.anchor===source.anchor&&s.title===source.title&&s.locator===source.locator))return false;
    record.sources.push(source);
    if(id==='p01'&&!trim(record.v[0])&&source.level==='国家文件'){
      record.v[0]=source.title;
      if(!record.v[1]&&!record.v[2]&&validDate(source.issued)){
        record.v[1]=source.issued;record.v[2]='制发日';
      }
    }
    if(id==='p04'&&source.region&&!trim(record.v[0]))record.v[0]=source.region;
    return true;
  }
  let pending=null,library=null;
  async function loadLibrary(ctx){
    if(library)return library;
    if(pending)return pending;
    const read=async path=>{
      try{
        if(g.RTEmbedded?.[path])return g.RTEmbedded[path];
        const r=await g.fetch('./'+path,{mode:'same-origin',redirect:'error'});
        if(r.ok)return await r.json();
      }catch{/* 条款检索不可用时仍可手工研究 */}
      return null;
    };
    const cached=ctx.getData?.()?.policies||g.LabIntelChunks?.policies;
    pending=Promise.all([cached?.items?.length&&!cached._isStub?cached:read('data/chunks/policies.json'),
      read('data/policy-text/index.json'),read('data/planning/china-15fyp-panorama.json')])
      .then(([catalog,reader,plans])=>{
        const docs=catalogue(catalog,reader,plans);
        const missing=[!catalog?.items?.length&&'国家政策目录',!reader?.documents&&'正文档案',!plans?.provinces31?.length&&'省级规划摘编'].filter(Boolean);
        const bundle={docs,missing};
        if(!missing.length)library=bundle;
        return bundle;
      }).finally(()=>{pending=null});
    return pending;
  }

  // 仅把确认过的字段带到下一步，保留来源。同一课题每张表均可独立编辑。
  function nextRecord(id,record,book){
    const index=items.findIndex(t=>t.id===id),next=items[index+1];
    if(index<0||!next||!filled(record))return null;
    const v=record.v.map(trim);
    const fields={
      p01:[v[4],'',v[3],'','',v[0]],
      p02:[v[4],v[0]],
      p03:['', [v[0],v[1]].filter(Boolean).join(' · '),'','','待核实',v[3]],
      p04:[v[2],v[3],[v[0],v[1]].filter(Boolean).join(' · '),'待核实','',v[5]],
      p05:['','','','','',v[2]],
      p06:['',[v[0],v[3]].filter(Boolean).join(' · '),'','',v[5],v[4]],
      p07:[v[0],'','','','','',v[5]],
      p08:[v[0],'','','',v[1]],
      p09:['','',v[4],v[0]?'待验证情景 · '+v[0]:'']
    };
    if(!book.power){
      fields.p05=['','','','',v[4],[v[2],v[5]].filter(Boolean).join(' · ')];
      fields.p07=[v[3]||v[0],'','',v[4],'',v[5],''];
      fields.p08=[v[0],'','','',v[3],v[5],v[6]];
      fields.p09=[v[6],'',v[1],v[0]?'待验证情景 · '+v[0]:'',v[5],v[4],''];
    }
    if(!fields[id].some(trim))fields[id][0]=v.find(Boolean)||'';
    return {id:next.id,record:blank(next.id,fields[id],record.sources,book)};
  }
  function transfer(book,id,record){
    const step=nextRecord(id,record,book);
    if(!step)return null;
    const list=book.rows[step.id];
    const found=list.findIndex(row=>!filled(row));
    const i=found<0?list.length:found;
    list[i]=step.record;
    book.selected[step.id]=i;
    return step.id;
  }
  const scopeRows=book=>[['研究层次',scopeName({...book.scope,levels:book.scope.levels.filter(k=>k!=='power')})||'未限定'],...(book.scope.levels.includes('power')?[['应用专题','能源电力']]:[]),['研究对象',book.scope.subject||'待界定'],['研究方向',goals[book.scope.aim][0]],
    ['成果使用者',book.scope.audience||'待界定'],['分析口径',scopeNote(book.scope)]];
  function csvRows(book,id){
    const rows=[['课题',book.title||'未命名课题'],...scopeRows(book),['用途',book.example?'教学假设，不代表实际政策、机构行为或成效':'研究工作底表，结论待核实']];
    for(const t of book.items){
      if(id&&id!==t.id)continue;
      const config=book.config[t.id],records=book.rows[t.id].filter(filled);
      const result=summarize(t.id,records,book);
      rows.push([],['工具',t.name],['分析问题',t.question],['说明',config.tip],['原始记录',...config.fields.map(f=>f.label),'资料、条款及出处']);
      records.forEach((r,i)=>rows.push([i+1,...r.v.map((v,j)=>config.fields[j].decimal?num(v)??v:v),r.sources.filter(sourceFilled).map(citationText).join('\n')]));
      const values=result.body.map((line,i)=>{
        if(book.power&&t.id==='p08'){
          const x=effect(records[i].v);
          if(x)return [line[0],x.participant,x.control,x.delta];
        }
        if(book.power&&t.id==='p09'){
          const x=scenario(records[i].v);
          if(x)return [line[0],x.addition,x.shifted,x.net];
        }
        return line;
      });
      rows.push([result.title,result.unit||''],result.headers,...values,['核对提示',result.summary]);
      if(result.bars?.length)rows.push([result.barLabel||'工具类型',result.unit||'条数'],...result.bars);
    }
    // 各表列数不同。避免表格软件解释为公式，跨行说明保留在同一带引号的单元格。
    const width=Math.max(...rows.map(r=>r.length));
    return rows.map(row=>Array.from({length:width},(_,i)=>{
      if(typeof row[i]==='number'&&Number.isFinite(row[i]))return row[i];
      const s=String(row[i]??'');
      return /^[\s\u0000-\u001f\ufeff\u200b]*[=+\-@＝＋－＠]/.test(s)?"'"+s:s;
    }));
  }
  function proposal(book,id){
    const t=book.items.find(z=>z.id===id),records=book.rows[id].filter(filled),r=summarize(id,records,book);
    const selection=book.rows[id][book.selected[id]||0];
    const details=selection?.v.map((x,i)=>trim(x)?book.config[id].fields[i].label+'为“'+trim(x)+'”':'').filter(Boolean)||[];
    const lines=[book.example?'教学假设，仅供研究设计示范。':'研究草案，资料和作用机制待核。',...scopeRows(book).map(pair=>pair.join('  ')),t.question,r.summary,
      details.join('。'),...(selection?.sources||[]).filter(sourceFilled).map(citationText)];
    if(book.power&&(id==='p08'||id==='p09')){
      const j=records.indexOf(selection);
      if(j>=0)lines.push(r.headers.at(-1)+'（兆瓦） '+r.body[j].at(-1));
    }
    const title=((book.example?'【教学】':'')+(trim(book.title)||t.question)).slice(0,240);
    return {title,policy:id,notes:lines.filter(Boolean).join('\n'),scope:normalize({...book.scope,title})};
  }

  const button=(act,label,cls='',extra='')=>'<button type="button" class="rtp-btn '+cls+'" data-rtp-act="'+act+'" '+extra+'>'+esc(label)+'</button>';
  const link=(url,label)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';
  const options=(list,current)=>list.map(([k,v])=>'<option value="'+esc(k)+'"'+(String(k)===String(current)?' selected':'')+'>'+esc(v)+'</option>').join('');
  function tableMarkup(result){
    if(!result.body.length)return '';
    const decorate=(s,i)=>{
      let tone='';
      if(result.kind==='matrix'&&i>0){
        if(['相互补充','直接支撑'].includes(s))tone='rtp-pos';
        else if(['可能抵消','可能重复','意见不一','待验证','待核实'].includes(s))tone='rtp-check';
      }
      return '<td class="'+tone+'">'+esc(s||'—')+'</td>';
    };
    const body=result.body.map(row=>'<tr><th scope="row">'+esc(row[0]||'—')+'</th>'+row.slice(1).map((v,i)=>decorate(v,i+1)).join('')+'</tr>').join('');
    return '<div class="rtp-scroll" role="region" aria-label="'+esc(result.title)+'" tabindex="0"><table class="rtp-table '+(result.kind==='timeline'?'rtp-timeline':'')+'"><thead><tr>'+
      result.headers.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>';
  }
  function barsMarkup(r){
    const range=Math.max(...r.bars.map(x=>Math.abs(x[1])))||1;
    const series=r.bars.map(([name,n])=>{
      const width=Math.min(1,Math.abs(n)/range)*(r.unit?50:100);
      const left=r.unit?(n<0?50-width:50):0;
      return '<div class="rtp-bar"><span>'+esc(name)+'</span><div class="rtp-track" aria-hidden="true"><i style="width:'+width+'%;left:'+left+'%" class="'+(n<0?'rtp-minus':'')+'"></i></div><strong>'+esc(r.unit?signed(n):n)+'</strong></div>';
    });
    return '<div class="rtp-bars '+(r.unit?'rtp-signed':'')+'">'+(r.unit?'<h5>'+r.barLabel+'（'+r.unit+'）</h5>':'')+series.join('')+'</div>';
  }
  function chainMarkup(rows,headers){
    return rows.map((r,i)=>'<div class="rtp-path"><ol aria-label="传导路径 '+(i+1)+'">'+r.slice(0,4).map((v,k)=>
      '<li><small>'+esc(headers[k])+'</small><span>'+esc(v||'待补')+'</span></li>').join('')+
      '</ol><p><b>验证</b>'+esc(r[4]||'待补证据')+'</p><p><b>反证</b>'+esc(r[5]||'待查其他解释')+'</p></div>').join('');
  }
  function resultMarkup(id,records,book){
    const r=summarize(id,records,book);
    const body=r.kind==='chain'?chainMarkup(r.body,r.headers):tableMarkup(r);
    const chart=r.count&&r.bars?.length?barsMarkup(r):'';
    return '<div class="rtp-line"><h4>'+esc(r.title)+(r.unit?'（'+r.unit+'）':'')+'</h4><span>'+r.count+' 条记录</span></div>'+
      chart+body+'<p class="rtp-summary">'+esc(r.summary)+'</p>';
  }
  function recordOptions(records,i){
    return options(records.map(({v},n)=>[n,(n+1)+' · '+(trim(v[0]).slice(0,45)||'新记录')]),i);
  }
  const manualFields={title:'资料名称',issuer:'发布机构、作者或访谈对象',locator:'版本、日期及条款位置',url:'来源链接（可选）',note:'条款内容、摘录或观察依据'};
  function sourceMarkup(record){
    return record.sources.map((s,i)=>{
      const remove=button('unlink','移除引用','', 'data-i="'+i+'"');
      if(s.manual){
        return '<div class="rtp-manual"><div class="rtp-line"><strong>手工资料 '+(i+1)+' · 待核实</strong>'+remove+'</div><div class="rtp-fields">'+
          Object.entries(manualFields).map(([key,label])=>{
            const attr=' data-rtp-source="'+key+'" data-i="'+i+'"';
            return '<label>'+label+(key==='note'?'<textarea maxlength="1200" rows="2"'+attr+'>'+esc(s[key])+'</textarea>':
              '<input autocomplete="off" type="text" maxlength="400"'+attr+' value="'+esc(s[key])+'">')+'</label>';
          }).join('')+'</div></div>';
      }
      return '<div class="rtp-citation"><div>'+esc([s.status,s.title,s.number,s.locator].filter(Boolean).join(' · '))+
        ' '+link(s.anchor,'站内资料')+(s.url?' '+link(s.url,'原始链接'):'')+'</div>'+remove+'</div>';
    }).join('');
  }
  function editorMarkup(id,record,book=contextOf.get(record)){
    return configFor(id,book).fields.map((f,i)=>{
      const v=record.v[i],attr=' data-rtp-field="'+i+'"';
      let input;
      if(f.date)input='<input type="date"'+attr+' value="'+esc(v)+'">';
      else if(f.options)input='<select'+attr+'>'+options([['','待选择'],...f.options.map(x=>[x,x])],v)+'</select>';
      else if(f.decimal)input='<input type="text" inputmode="decimal" maxlength="18" placeholder="'+f.hint+'"'+attr+' value="'+esc(v)+'">';
      else input='<textarea rows="2" maxlength="600" placeholder="'+esc(f.hint)+'"'+attr+'>'+esc(v)+'</textarea>';
      return '<label>'+esc(f.label)+input+'</label>';
    }).join('');
  }
  function renderPicker(host,book,bundle,id){
    const {docs,missing}=bundle;
    const hits=filterDocs(docs,book.keyword,book.level);
    const doc=hits.find(x=>String(x.index)===book.chosen)||hits[0];
    const lines=doc?matches(doc,book.keyword):[];
    const i=lines[book.part]?book.part:0,line=lines[i];
    book.chosen=doc?String(doc.index):'';
    book.part=i;
    const warnings=missing.length?'<div class="rtp-line"><span>'+esc(missing.join('、'))+'暂未载入，可继续手填。</span>'+button('retry','重新载入')+'</div>':'';
    host.innerHTML=warnings+'<div class="rtp-search"><label>检索标题、文号、正文及附件<input type="search" data-rtp-query maxlength="90" value="'+esc(book.keyword)+'" placeholder="例如 分时电价"></label>'+
      '<label>资料范围<select data-rtp-level>'+options([['','全部'],['国家文件','国家文件'],['省级规划摘编','省级规划摘编']],book.level||'')+'</select></label>'+button('search','检索','rtp-accent')+button('clear','显示全部')+'</div>'+
      (doc?'<label>匹配 '+hits.length+' 项，请选择文件<select data-rtp-document>'+options(hits.map(d=>[d.index,d.title]),doc.index)+'</select></label>'+
        '<p class="rtp-note">'+esc([doc.status,doc.issuer,doc.number,doc.issued?'制发日 '+doc.issued:'',doc.date?doc.dateType+' '+doc.date:''].filter(Boolean).join(' · '))+
        '　'+link(doc.anchor,'站内资料')+((line?.url||doc.url)?'　'+link(line?.url||doc.url,'原始链接'):'')+'</p>'+
        (line?'<label>原文位置（按站内段落编号）<select data-rtp-part>'+options(lines.map((l,k)=>[k,l.locator+' · '+l.text.slice(0,48)]),i)+'</select></label>'+
          '<blockquote>'+esc(line.text)+'</blockquote>':'<p>未取得正文或附件段落，请核对原发文件。</p>')+
        '<div class="rtp-line">'+button('cite',line?'将该段出处关联到当前记录':'仅关联目录信息','rtp-accent')+
        '<small>'+(doc.region?'省级规划摘编待核，不能代替地方实施文件。':id==='p01'?'空白记录可带入文件名和制发日，生效日期请另行核实。':'仅登记出处和位置。条款适用范围与有效期需另核。')+'</small></div>':
        '<p class="rtp-note">未匹配资料。可以缩短关键词或更换资料范围。</p>');
  }

  const sessions=new Map();
  function sessionFor(scope){
    const incoming=normalize(scope);
    const key=JSON.stringify(incoming);
    if(!sessions.has(key)){
      const suggested=incoming.levels.includes('power')?'power':incoming.levels.find(k=>Object.hasOwn(demos,k))||'nation';
      const prior=Array.from(sessions.values()).find(s=>JSON.stringify(normalize(s.personal.scope))===key);
      sessions.set(key,prior||{mode:'personal',example:suggested,personal:createBook(false,incoming),cases:{}});
    }
    return sessions.get(key);
  }
  function selectBook(state,key){
    if(key==='personal'){state.mode='personal';return state.personal}
    if(!Object.hasOwn(demos,key))key=state.example;
    if(!state.cases[key])state.cases[key]=createBook(true,demoScope(key));
    state.mode='demo';state.example=key;
    return state.cases[key];
  }
  const scopeBadge=s=>[scopeName(s),goals[s.aim][0],trim(s.subject),trim(s.audience)?'供'+trim(s.audience)+'使用':''].filter(Boolean).join(' · ');
  function scopeMarkup(book){
    const s=book.scope;
    const editor=book.example?'':'<details class="rtp-scope-edit"><summary>补充本课题的研究对象、方向与使用者</summary><div class="rtp-scope-fields">'+
      '<label>具体研究对象<input type="text" data-rtp-subject maxlength="160" placeholder="例如 城市托育服务" value="'+esc(s.subject)+'"></label>'+
      '<label>研究方向<select data-rtp-aim>'+options(Object.keys(goals).map(key=>[key,goals[key][0]]),s.aim)+'</select></label>'+
      '<label>成果使用者<input type="text" data-rtp-audience maxlength="160" placeholder="例如 规划部门" value="'+esc(s.audience)+'"></label></div>'+
      (s.levels.includes('power')?'<p class="rtp-note">“定量测算”使用分时价格与晚峰功率工作表，其他方向使用通用定性工作表。两组记录分别保留和导出。</p>':'')+
      '<p class="rtp-note">同一课题的十张表共用以上信息。<a href="#methods">返回研究工具箱选择其他层次</a></p></details>';
    return '<div class="rtp-scope"><strong data-rtp-scope-label>'+esc(scopeBadge(s))+'</strong>'+
      '<p data-rtp-scope-hint>'+esc(scopeNote(s))+'</p>'+editor+'</div>';
  }
  const mounted=new WeakMap();
  function render(host,id,ctx={}){
    mounted.get(host)?.();
    const session=sessionFor(ctx.scope);
    id=(type(id)||items[0]).id;
    const slot=items.findIndex(t=>t.id===id);
    let tool,config,next;
    const local=s=>host.querySelector('[data-rtp-'+s+']');
    const notify=msg=>{if(ctx.notify)ctx.notify(msg);else if(local('status'))local('status').textContent=msg};
    const active=()=>session.mode==='personal'?session.personal:session.cases[session.example];
    const list=()=>active().rows[id];
    const index=()=>active().selected[id]||0;
    const current=()=>list()[index()];
    let live=true,pickerOpen=false,bundle=null;
    function drawPicker(){
      const root=local('picker');
      if(!root||!live||!pickerOpen)return;
      if(bundle)renderPicker(root,active(),bundle,id);
      else root.innerHTML='<p role="status">正在读取本站政策目录和正文…</p>';
    }
    function openPicker(){
      pickerOpen=true;
      local('drawer').open=true;
      drawPicker();
      if(bundle)return;
      loadLibrary(ctx).then(result=>{bundle=result;drawPicker()}).catch(()=>{
        if(live&&pickerOpen&&local('picker'))local('picker').innerHTML='暂时未能读取文件，可手填依据。'+button('retry','重试');
      });
    }
    function update(){
      local('results').innerHTML=resultMarkup(id,list(),active());
      local('choice').innerHTML=recordOptions(list(),index());
      const warning=[];
      config.fields.forEach((f,i)=>{
        if(!f.decimal)return;
        const input=host.querySelector('[data-rtp-field="'+i+'"]');
        const value=trim(current().v[i]),n=num(value);
        const invalid=!!value&&(n===null||(id==='p09'&&i===2&&n>100));
        input?.setAttribute('aria-invalid',String(invalid));
        if(invalid)warning.push(f.label+'请填'+(id==='p09'&&i===2?' 0 至 100 的百分数':'非负数，最大为 10 亿')+'，最多保留 4 位小数');
      });
      local('warning').textContent=warning.join('。');
      const btn=host.querySelector('[data-rtp-act="next"]');
      if(btn)btn.disabled=!filled(current());
    }
    function drawEditor(){
      const i=index(),r=current();
      local('editor').innerHTML=
        '<div class="rtp-editor-head"><label>编辑记录<select data-rtp-choice>'+recordOptions(list(),i)+'</select></label>'+
        '<div class="rtp-buttons">'+button('add','＋ 新增记录')+button('remove','删除本条','rtp-rem')+
        (active().deleted[id]?button('undo','撤销删除'):'')+'</div></div>'+
        '<div class="rtp-fields">'+editorMarkup(id,r,active())+'</div><div role="status" class="rtp-alert" data-rtp-warning></div>'+
        '<div data-rtp-cites>'+sourceMarkup(r)+'</div>'+
        '<div class="rtp-sources">'+button('manual','＋ 手工记录资料、条款与出处')+
        '<details data-rtp-drawer '+(pickerOpen?'open':'')+'><summary>能源电力政策资料（选用）</summary><div data-rtp-picker></div></details></div>'+
        '<div class="rtp-line rtp-foot"><span>填写即更新。资料仅留在本页，刷新前请导出。</span>'+
        (next?button('next','带入下一步 · '+next.name+' →','rtp-accent'):button('plan','带入研究方案 →','rtp-accent'))+'</div>';
      const drawer=local('drawer');
      drawer.ontoggle=()=>{
        if(!live||local('drawer')!==drawer)return;
        pickerOpen=drawer.open;
        if(pickerOpen&&!local('picker').childElementCount)openPicker();
      };
      if(pickerOpen)openPicker();
      update();
    }
    function draw(){
      const book=active();
      tool=book.items[slot];next=book.items[slot+1];config=book.config[id];
      const links=tool.tools.map(k=>ctx.tools?.find(t=>t.id===k)).filter(Boolean).map(t=>
        '<a href="#tools/'+esc(t.id)+'">'+esc(t.name||t.tab||t.id)+' →</a>').join('');
      const general={p01:['t04','f12'],p02:['t02','f11'],p03:['t02','f07'],p04:['t05','f12'],p05:['t40','f11'],
        p06:['t37','f04'],p07:['t39','f07'],p08:['t44','f07'],p09:['t24','f09'],p10:['t40','f10']};
      const [tid,fid]=book.power?reading[id]:general[id],theory=ctx.theories?.find(x=>x.id===tid),frame=ctx.frameworks?.find(x=>x.id===fid);
      const methods=(theory?'<a href="#methods/theory/'+tid+'">'+esc(theory.name)+' →</a>':'')+
        (frame?'<a href="#methods/framework/'+fid+'">'+esc(frame.name)+' →</a>':'');
      host.innerHTML='<section class="rtp-work" aria-label="政策与战略研究工作表">'+
        '<nav class="rtp-nav" aria-label="选择研究工具">'+book.items.map((t,i)=>
        '<a href="#methods/policy/'+t.id+'"'+(t.id===id?' aria-current="page"':'')+'><small>'+String(i+1).padStart(2,'0')+'</small>'+esc(t.name)+'</a>').join('')+'</nav>'+
        '<div class="rtp-head"><div role="group" aria-label="研究资料" class="rtp-modes">'+
        button('personal','我的课题','','aria-pressed="'+!book.example+'"')+button('demo','教学示例','','aria-pressed="'+book.example+'"')+'</div>'+
        '<label>研究题目<input data-rtp-title type="text" maxlength="240" placeholder="输入任意政策、行业、社会或组织问题" value="'+esc(book.title)+'"></label>'+
        button('all','导出全部工作表')+'</div>'+
        (book.example?'<div class="rtp-demos" role="group" aria-label="选择教学示例">'+Object.entries(demos).map(([key,value])=>
          button('example',value.short,'','data-demo="'+key+'" aria-pressed="'+(book.demo===key)+'"')).join('')+'</div>':'')+
        '<p class="rtp-note">'+(book.example?'教学假设。示例中的制度、事件、组织、数据和成效均为虚构，仅演示如何分析，各示例独立编辑。':
          '当前使用个人工作表。选择“教学示例”可查看国家、行业和公司如何研究同一技术变化，不会覆盖个人记录。')+'</p>'+
        scopeMarkup(book)+
        '<div class="rtp-panel">'+
        '<div class="rtp-intro"><h3>'+tool.question+'</h3><div class="rtp-buttons">'+button('focus','编辑记录')+button('save','导出本表')+button('plan','带入研究方案','rtp-accent')+'</div></div>'+
        '<p class="rtp-tip">'+config.tip+'</p><div data-rtp-results></div><div data-rtp-editor class="rtp-editor"></div></div>'+
        (methods||book.power?'<div class="rtp-related"><span>可参考的方法</span>'+methods+(book.power?'<a href="#load/lab/42">政策检索与条款核对 →</a>':'')+'</div>':'')+
        (links?'<div class="rtp-related"><span>关联试算</span>'+links+'</div>':'')+
        '<div role="status" data-rtp-status></div></section>';
      drawEditor();
    }
    function focusField(){
      host.querySelector('[data-rtp-field="0"]')?.focus({preventScroll:true});
      local('editor').scrollIntoView?.({block:'nearest'});
    }
    function onInput(e){
      const target=e.target;
      const book=active();
      if(target===local('title')){book.title=target.value.slice(0,240);book.scope.title=book.title;return}
      if(target===local('subject')||target===local('audience')||target===local('aim')){
        const s=book.scope;
        if(target===local('subject'))s.subject=target.value.slice(0,160);
        if(target===local('audience'))s.audience=target.value.slice(0,160);
        if(target===local('aim')&&setAim(book,target.value)){
          pickerOpen=false;draw();
          const scopeEditor=host.querySelector('.rtp-scope-edit');
          if(scopeEditor)scopeEditor.open=true;
          local('aim')?.focus?.();
          notify('已切换分析口径。原口径的记录仍保留在本页。');
          return;
        }
        local('scope-label').textContent=scopeBadge(s);
        local('scope-hint').textContent=scopeNote(s);
        return;
      }
      if(Object.hasOwn(manualFields,target.dataset?.rtpSource)){
        const source=current().sources[Number(target.dataset.i)],k=target.dataset.rtpSource;
        if(source?.manual){source[k]=target.value.slice(0,k==='note'?1200:400);update()}
        return;
      }
      const key=target.dataset?.rtpField;
      if(key===undefined||!config.fields[Number(key)])return;
      current().v[Number(key)]=target.value;
      update();
    }
    function onChange(e){
      const target=e.target,book=active();
      if(target===local('choice')&&list()[Number(target.value)]){
        book.selected[id]=Number(target.value);drawEditor();
      }else if(target===local('document')){
        book.chosen=target.value;book.part=0;drawPicker();
      }else if(target===local('part')){
        book.part=Number(target.value);drawPicker();
      }else if(target===local('level')){
        search(false);
      }else if(target.tagName==='SELECT'||target.type==='date')onInput(e);
    }
    function search(clear){
      const book=active();
      book.keyword=clear?'':trim(local('query').value);
      book.level=clear?'':local('level').value;
      book.chosen='';book.part=0;drawPicker();
    }
    function onKey(e){
      if(e.key!=='Enter'||e.isComposing||e.target!==local('query'))return;
      e.preventDefault();search(false);
    }
    function save(all){
      const book=active();
      if(!ctx.csv||!ctx.download){notify('暂时无法导出，请稍后重试。');return}
      const rows=csvRows(book,all?null:id);
      if(rows.length<3){notify('请先填写一条记录。');return}
      const filename=(book.example?'教学示例_':'课题_')+scopeName(book.scope)+'_'+(all?'政策与战略工作表':tool.name)+'.csv';
      ctx.download(filename,ctx.csv(rows),'text/csv;charset=utf-8');
    }
    function onClick(event){
      const btn=event.target.closest?.('[data-rtp-act]');
      if(!btn||!live||btn.disabled)return;
      const key=btn.dataset.rtpAct,book=active(),i=index(),rows=list(),record=current();
      switch(key){
        case 'demo':
        case 'personal':
          if(session.mode===key)break;
          selectBook(session,key==='personal'?key:session.example);pickerOpen=false;draw();break;
        case 'example':
          if(!Object.hasOwn(demos,btn.dataset.demo))break;
          selectBook(session,btn.dataset.demo);pickerOpen=false;draw();break;
        case 'focus':focusField();break;
        case 'add':book.selected[id]=rows.push(blank(id,[],[],book))-1;drawEditor();focusField();break;
        case 'remove':
          if(!filled(record)&&rows.length===1)break;
          if(filled(record))book.deleted[id]={i,record};
          rows.splice(i,1);
          if(!rows.length)rows.push(blank(id,[],[],book));
          book.selected[id]=Math.min(rows.length-1,i);drawEditor();break;
        case 'undo':{
          const removed=book.deleted[id];if(!removed)break;
          if(rows.length===1&&!filled(rows[0]))rows.pop();
          const j=Math.min(removed.i,rows.length);
          rows.splice(j,0,removed.record);book.selected[id]=j;delete book.deleted[id];drawEditor();break;
        }
        case 'next':{
          const target=transfer(book,id,record);
          if(target&&g.location)g.location.hash='#methods/policy/'+target;
          break;
        }
        case 'plan':ctx.openPlan?.(proposal(book,id));break;
        case 'save':save(false);break;
        case 'all':save(true);break;
        case 'search':case 'clear':search(key==='clear');break;
        case 'retry':bundle=null;openPicker();break;
        case 'manual':
          record.sources.push({manual:true});
          local('cites').innerHTML=sourceMarkup(record);
          host.querySelector('[data-rtp-source="title"][data-i="'+(record.sources.length-1)+'"]')?.focus();
          break;
        case 'cite':{
          const doc=bundle?.docs.find(x=>String(x.index)===book.chosen);
          if(!doc)break;
          const source=cite(doc,matches(doc,book.keyword)[book.part]);
          if(!addSource(record,source,id)){notify('本条记录已关联该出处。');break}
          pickerOpen=false;drawEditor();notify('来源及段落位置已关联当前记录。');break;
        }
        case 'unlink':{
          const n=Number(btn.dataset.i);
          if(Number.isInteger(n)&&record.sources[n])record.sources.splice(n,1);
          local('cites').innerHTML=sourceMarkup(record);update();break;
        }
      }
    }
    const events={click:onClick,input:onInput,change:onChange,keydown:onKey};
    function dispose(){
      if(!live)return;
      live=false;
      for(const [k,fn] of Object.entries(events))host.removeEventListener(k,fn);
      mounted.delete(host);
    }
    mounted.set(host,dispose);
    for(const [k,fn] of Object.entries(events))host.addEventListener(k,fn);
    draw();
    return dispose;
  }
  const api={items,itemsFor,render};
  g.RTPolicy=api;
  if(typeof module!=='undefined'&&module.exports)module.exports={...api,configs,createBook,blank,summarize,effect,scenario,normalize,demoScope,sessionFor,selectBook,setAim,
    validDate,catalogue,filterDocs,matches,cite,addSource,transfer,proposal,csvRows,resultMarkup,editorMarkup,sourceMarkup,renderPicker};
})(globalThis);
