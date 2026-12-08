(() => {
  'use strict';

  const fields = [
    { id: 'economy', title: '宏观经济' },
    { id: 'energy', title: '能源供需' },
    { id: 'joint', title: '宏观经济与能源供需交叉研究' }
  ];

  // Each direction has a research question, inputs, a method, an output and a check.
  const directions = [
    {
      id: 'trade', field: 'economy', title: '国际经贸依赖与供需结构',
      question: '外需变化先影响哪些产业，又会传导到哪些地区？',
      inputs: '分行业进出口、主要贸易伙伴、投入产出表和产业地区分布。',
      method: '识别出口集中度较高的行业，沿投入产出关系估算对上游行业的间接影响。',
      output: '重点产业外需敞口清单及区域影响专题。',
      check: '以公开的订单景气指标、产量和行业用电验证影响的方向、时滞。'
    },
    {
      id: 'productivity', field: 'economy', title: '产业结构演进与生产率',
      question: '经济增长来自行业扩张，还是来自生产效率提高？',
      inputs: '分行业不变价增加值、就业、投资、实物产量和用电量。',
      method: '分解行业内部效率变化和行业结构变动，比较二者对整体增长的贡献。',
      output: '重点产业结构变化及增长动力分析。',
      check: '统一行业分类与统计期，结合产量验证价格因素对判断的影响。'
    },
    {
      id: 'region', field: 'economy', title: '区域协调发展与空间格局',
      question: '同一产业在不同省区的布局如何变化，新增用电集中在哪里？',
      inputs: '分地区产业增加值、重点行业用电量、产业园区与公开项目进度。',
      method: '比较各地产业份额及增量贡献，识别产业集聚与承接地区。',
      output: '产业与用电增量分布图、区域比较专报。',
      check: '核对统计范围、跨区迁移与项目投产时点，分别解释存量和增量。'
    },
    {
      id: 'macro-policy', field: 'economy', title: '宏观政策传导与效应评估',
      question: '政策出台后，哪些行业的投资、生产或用电发生了变化？',
      inputs: '政策适用对象、生效日期、行业投资、产量、订单和同期用电。',
      method: '设置实施前后观察期，选取可比行业或地区，剔除季节性和共同趋势。',
      output: '政策传导路径、受影响行业与跟踪指标。',
      check: '检验实施前趋势及同期其他政策，标明可归因的范围。'
    },
    {
      id: 'multi-energy', field: 'energy', title: '多能供需格局与双碳目标',
      question: '煤、气、水及新能源供应变化会怎样影响电力结构和排放？',
      inputs: '燃料供需、分电源发电量、跨省交换电量及对应排放因子。',
      method: '按电量平衡建立情景，比较不同燃料供应与清洁能源出力条件。',
      output: '能源供需结构和排放变化情景表。',
      check: '校核能量平衡，分别说明发电侧与用电侧的边界。'
    },
    {
      id: 'flexible', field: 'energy', title: '需求演变与灵活性资源开发',
      question: '高温、充电和新兴负荷改变了哪些时段的顶峰、调峰需求？',
      inputs: '典型日负荷、行业生产日历、气象观测、可调功率和响应时长。',
      method: '分解日内负荷，识别关键时段，再核算可转移电量及持续时间。',
      output: '分时段调节需求与需求侧资源匹配表。',
      check: '利用历史响应记录核验可用率、持续时间和转移后的回补负荷。'
    },
    {
      id: 'resilience', field: 'energy', title: '多情景保供与系统韧性',
      question: '当高温负荷与偏枯来水同时出现，何时、何地可能出现缺口？',
      inputs: '负荷、来水、可用出力、跨省受送能力，以及电源和输变电工程进度。',
      method: '构造组合情景，按时段核算供需余缺，比较资源受限前后的结果。',
      output: '薄弱地区、困难时段和不同保供措施的效果。',
      check: '用历史典型日复算，分开核对功率不足和电量不足。'
    },
    {
      id: 'business', field: 'energy', title: '能源新业态与新型市场主体',
      question: '储能、负荷聚合商等主体在什么条件下能提供有效调节？',
      inputs: '各类主体运营方式、分时价格、市场规则、响应功率和结算条件。',
      method: '比较参与门槛、运行收益和履约要求，测算代表性场景。',
      output: '市场主体参与条件与政策建议。',
      check: '区分可调容量、已签约容量和实际履约能力，避免重复计量。'
    },
    {
      id: 'global', field: 'energy', title: '全球能源事件跟踪与影响评估',
      question: '海外燃料供应或价格变化，经由哪些环节影响区域电力供应？',
      inputs: '公开事件时间线、燃料价格、进口来源、运输周期和库存指标。',
      method: '沿供应、运输、库存和发电成本逐项判断传导条件，形成备选情景。',
      output: '重大能源事件影响快报与后续跟踪重点。',
      check: '用多来源报价和实际到货情况交叉验证，区分短期波动和持续影响。'
    },
    {
      id: 'nowcast', field: 'joint', title: '“电力看经济”高频监测预测',
      question: '在经济统计数据公布前，用电变化能提前反映哪些生产活动？',
      inputs: '分行业用电、工作日、气温、历史工业增加值和实物产量。',
      method: '校正日历和气温影响，按行业估计用电与经济指标的历史关系。',
      output: '产业景气跟踪图和月度经济形势研判。',
      check: '按当时可取得的数据回测，在正式统计发布后对照误差。'
    },
    {
      id: 'elasticity', field: 'joint', title: '电力消费弹性系数变动',
      question: '用电增速与经济增速为何出现差异？哪些行业贡献最大？',
      inputs: '同口径经济增速、分行业增加值、分行业及居民用电。',
      method: '比较用电与经济增速，分解产业结构、行业用电强度及居民用电贡献。',
      output: '电力经济增速差异解释和行业贡献表。',
      check: '当经济增速接近零时改看增速差和分项贡献，防止比值失真。'
    },
    {
      id: 'coupling', field: 'joint', title: '宏观经济与电力经济双向耦合',
      question: '产业变化如何拉动用电，供电条件又如何影响企业生产？',
      inputs: '行业产能、生产用电、产值、电价、公开披露的供电条件和企业样本。',
      method: '对照行业扩产、生产调整和电力供给变化的先后顺序，检验传导路径。',
      output: '分行业电力与经济关系及适用条件。',
      check: '对照实物量、样本覆盖范围和外部冲击，区分相关性与因果证据。'
    },
    {
      id: 'transition', field: 'joint', title: '能源电力绿色低碳转型',
      question: '电气化、清洁电力替代和跨省送受电如何共同影响碳强度？',
      inputs: '终端能源消费、发电结构、送受电量、电量属性和排放因子。',
      method: '分别设置电气化及电源替代情景，追踪排放总量和单位电量排放变化。',
      output: '低碳转型措施效果比较和指标说明。',
      check: '注明因子年份、核算范围及绿色属性归属，同一电量仅计一次。'
    }
  ];

  const modules = [
    {
      id: 'econ', title: '电力与经济耦合', initial: true, links: ['nowcast', 'elasticity', 'coupling', 'productivity', 'trade', 'region'],
      question: '哪些行业带动了用电增长？这些变化能否反映经济景气？',
      inputs: '分省分行业用电、可比价增加值、实物产量、日历和气温。保留统计期和指标版本。',
      method: '先分解行业用电增量，再结合用电强度与产业结构解释增速差，选取重点行业核对产量与订单。',
      output: '面向经济运行研究的月度“电力看经济”分析和重点产业链专报。',
      check: '用后续公布的统计数据回看判断。对偏差较大的行业检查样本覆盖、价格和自发自用等因素。'
    },
    {
      id: 'forecast', title: '电力需求预测与电力电量平衡', initial: true, links: ['flexible', 'resilience', 'coupling', 'region'],
      question: '下月需要多少电量？典型高峰时段需要多大供电能力？',
      inputs: '公开分产业及居民用电、运营商公布的负荷、天气和经济统计。可用出力及跨区交换采用公开披露值或明确的情景假设。',
      method: '按省、按行业预测电量，单列春节错期和温度影响。另按最大负荷核算电力平衡，衔接月度电量平衡。',
      output: '分省月度用电预测及区间、分时段电力平衡表和月度电量平衡表。',
      check: '逐月滚动回测，与同期水平、近期趋势等基准比较。核对省区汇总、线损及送受电口径。'
    },
    {
      id: 'security', title: '电力保供及供需预警', initial: true, links: ['resilience', 'global', 'multi-energy'],
      question: '来水、负荷或投产进度变化时，哪些地区和时段需提前采取措施？',
      inputs: '公开投产公告、工程进度及运营商负荷。机组可用能力和送受电上限采用有出处的公开值，缺项作为情景参数。',
      method: '对可用出力与工程进度分别设定情景，核算时段余缺，并检验省间互济、需求响应等措施的贡献。',
      output: '预警时段及其触发条件、峰时功率缺口、缺电量和措施对照表。',
      check: '用历史困难时段检验提示是否及时，分别记录误报、漏报和边界调整原因。'
    },
    {
      id: 'energy', title: '能源供需形势', initial: false, links: ['multi-energy', 'global', 'trade'],
      question: '煤、气、水等能源供给条件如何变化，对电力保供意味着什么？',
      inputs: '燃料生产与进口、市场价格、库存、来水及分电源发电量。',
      method: '跟踪源头供给、运输和库存，研判燃料及来水约束，并测算其对可供电量的影响。',
      output: '能源供需月度跟踪、重大事件快报和电力平衡研究的情景边界。',
      check: '交叉核对统计时点和区域范围，用后续库存变化及发电实绩复核传导判断。'
    },
    {
      id: 'flex', title: '需求侧资源规划与调控', initial: false, links: ['flexible', 'business', 'region'],
      question: '午间消纳与晚间顶峰分别需要哪些资源，可以持续多久？',
      inputs: '典型负荷曲线、可转移工序、充电及储能运行特性、可用容量和调用记录。',
      method: '按地区、时段和资源类型评估可调功率、时长、成本与回补约束，再与系统需求匹配。',
      output: '分区分时需求侧资源清单、调节潜力和典型组合方案。',
      check: '分开报告理论潜力与可落实能力，按持续时长校核电量并剔除聚合资源重复统计。'
    },
    {
      id: 'policy', title: '供需协同政策机制', initial: false, links: ['macro-policy', 'business', 'transition'],
      question: '什么样的价格和交易机制能引导用户把用电转移到系统需要的时段？',
      inputs: '公开分时电价、交易规则、已披露的响应案例与汇总结算结果。用户曲线和响应成本可用披露样本或明确的算例。',
      method: '将困难时段与价格信号对照，在相同供需边界下比较移峰激励、交易安排及主体收益。',
      output: '面向需求响应、市场交易和低碳运行的政策评估与机制建议。',
      check: '按用户类型检验受益与成本变化，核对需求回补、执行条件与节假日影响。'
    }
  ];

  const css = `
    .lr-view { --lr-ink:#102b2c; --lr-teal:#087c71; --lr-muted:#526c65; --lr-line:#dbe4df; color:var(--lr-ink); width:100%; min-width:0; }
    .lr-view *, .lr-view *::before, .lr-view *::after { box-sizing:border-box; }
    .lr-head { margin:0 0 23px; }
    .lr-head h1 { margin:0 0 7px; font-size:clamp(27px,3vw,40px); font-weight:730; line-height:1.25; letter-spacing:-.035em; }
    .lr-head p, .lr-intro { margin:0; color:var(--lr-muted); font-size:14px; line-height:1.8; }
    .lr-view button, .lr-view a { font:inherit; }
    .lr-view button { cursor:pointer; }
    .lr-mode { display:inline-flex; padding:4px; gap:3px; border-radius:12px; border:1px solid var(--lr-line); background:#eef3ef; }
    .lr-mode button { background:transparent; color:#586d65; border:1px solid transparent; padding:8px 16px; border-radius:8px; font-size:14px; font-weight:650; }
    .lr-mode [aria-pressed="true"] { background:#fff; color:#005c51; border-color:#dbe5df; box-shadow:0 1px 2px #17382a14; }
    .lr-intro { margin:11px 0 17px; max-width:76ch; }
    .lr-field { display:flex; align-items:center; gap:7px; flex-wrap:wrap; margin:0 0 13px; }
    .lr-field button, .lr-related button { border:1px solid var(--lr-line); border-radius:20px; background:#fff; color:#36594d; font-size:13px; text-align:left; line-height:1.4; padding:7px 13px; }
    .lr-field [aria-pressed="true"] { background:#e6f3ee; border-color:#90beb0; color:#005e50; font-weight:650; }
    .lr-field button:hover, .lr-related button:hover, .lr-list button:hover { border-color:#9cbbae; background:#edf6f1; }
    .lr-grid { display:grid; grid-template-columns:minmax(222px,.78fr) minmax(0,1.72fr); border:1px solid var(--lr-line); border-radius:16px; background:#fff; overflow:hidden; }
    .lr-directory { padding:21px 13px; border-right:1px solid var(--lr-line); background:#f7faf7; }
    .lr-directory h2 { margin:0 9px 14px; font-size:15px; line-height:1.55; font-weight:700; }
    .lr-list { display:grid; gap:4px; }
    .lr-list button { text-align:left; display:flex; align-items:center; gap:9px; padding:10px; line-height:1.5; border:1px solid transparent; border-radius:8px; background:transparent; color:#405b51; font-size:14px; }
    .lr-list [aria-pressed="true"] { border-color:#cbe2d8; background:#e6f2eb; color:#075e50; font-weight:675; }
    .lr-arrow { flex:0 0 auto; border:solid currentColor; border-width:0 1.5px 1.5px 0; width:5px; height:5px; margin-right:4px; margin-left:auto; transform:rotate(-45deg); }
    .lr-detail { min-width:0; padding:clamp(20px,3vw,36px); }
    .lr-context { display:flex; gap:8px; align-items:center; flex-wrap:wrap; font-size:12px; color:#567166; margin:0 0 8px; }
    .lr-context span { display:inline-block; padding:2px 8px; color:#795113; background:#fbf2e3; border-radius:5px; font-size:11px; font-weight:650; }
    .lr-detail h3 { font-size:clamp(21px,2vw,29px); margin:0; line-height:1.4; font-weight:700; letter-spacing:-.025em; }
    .lr-question { margin:12px 0 18px; padding:10px 0 10px 14px; border-left:3px solid #289483; color:#265847; font-weight:570; line-height:1.7; font-size:15px; }
    .lr-methods { display:grid; grid-template-columns:1fr 1fr; gap:16px 25px; margin:0; }
    .lr-methods dt { margin:0 0 4px; color:var(--lr-ink); font-weight:650; font-size:14px; }
    .lr-methods dd { margin:0; font-size:14px; color:#52675f; line-height:1.75; overflow-wrap:anywhere; }
    .lr-related { display:flex; align-items:baseline; flex-wrap:wrap; gap:6px; margin:20px 0 0; padding-top:15px; border-top:1px solid var(--lr-line); }
    .lr-related strong { font-size:13px; color:#425d51; padding-right:4px; }
    .lr-related button { padding:5px 9px; font-size:12px; }
    .lr-demo { display:inline-flex; align-items:center; gap:8px; font-weight:680!important; color:#006357; font-size:14px!important; margin-top:17px; text-decoration:none; border-bottom:1px solid #9dc8bc; }
    .lr-view :where(button,a):focus-visible { outline:3px solid #bd751d; outline-offset:2px; }
    @media (max-width:760px) {
      .lr-grid { grid-template-columns:1fr; }
      .lr-directory { padding:15px; border-right:none; border-bottom:1px solid var(--lr-line); }
      .lr-directory h2 { margin:0 0 10px; }
      .lr-list { display:flex; gap:6px; flex-wrap:wrap; }
      .lr-list button { border-color:var(--lr-line); padding:6px 8px; background:#fff; font-size:12px; }
      .lr-list button[aria-pressed="true"] { background:#e6f2eb; }
      .lr-arrow { display:none; }
    }
    @media (max-width:520px) {
      .lr-head { margin-bottom:16px; }
      .lr-mode { display:flex; width:100%; }
      .lr-mode button { flex:1; padding:7px; }
      .lr-methods { grid-template-columns:1fr; gap:12px; }
      .lr-field { gap:5px; }
      .lr-field button { padding:6px 9px; font-size:12px; }
      .lr-detail { padding:18px 15px; }
    }
  `;

  const getDirection = id => directions.find(item => item.id === id);
  const getModule = id => modules.find(item => item.id === id);
  const getField = id => fields.find(field => field.id === id);
  const sanitize = value => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  const hard = [
    {id:'hard-load',title:'概率负荷预测与跨地区迁移',question:'模型能否提前识别高峰，并给出可信的预测区间？',
      inputs:'运营商公开负荷、当地时钟与假日、预测当时可取得的天气预报。按市场分别建模，保留夏令时和缺测标记。',
      method:'用上周同一时段和温度回归作基准，再比较分位数回归与预训练时间序列模型。按周向前滚动，每次仅用预测起点之前的观测。',
      output:'分时段 P10、P50、P90 负荷曲线，高峰误差及区间覆盖率。',check:'同时报告 MAE、分位数损失和覆盖率。在新地区留出完整月份，单列极端高温日。公开年度样本适合验证流程，跨年外推需要更长历史。',
      refs:[['Chronos: Learning the Language of Time Series','TMLR · 2024','以数值分箱和语言模型生成概率预测，提供可与季节性基准比较的方法。','https://www.amazon.science/publications/chronos-learning-the-language-of-time-series'],['Probabilistic electric load forecasting: A tutorial review','International Journal of Forecasting · 2016','负荷概率预测的建模、区间解释及评价方法。','https://www.sciencedirect.com/science/article/pii/S0169207015001508']],use:['#load','打开运营商实测曲线']},
    {id:'hard-weather',title:'复合气象事件与持续供能不足',question:'弱风、低辐照和偏枯来水连续出现时，缺口会持续多久？',
      inputs:'公开再分析气象、流域来水或公开水电发电量、风光出力与负荷。分清逐时功率和月度电量。',
      method:'按同一历史天气年份建立负荷、风、光、来水序列，计算剩余负荷，再按超过阈值的连续时段识别事件。保留跨日及跨区相关性。',
      output:'事件起止、持续天数、累计缺口和跨省区同期发生程度。',check:'变更气候基准期、阈值及水库初始蓄能，检查极端事件排序。月发电量可用于季节性比较，日内过程需要更高频的实绩。',
      refs:[['Temporally compounding energy droughts in European electricity systems with hydropower','Nature Energy · 2024','说明时间上相继发生的能源短缺和水电条件如何共同影响系统风险。','https://www.nature.com/articles/s41560-024-01640-5'],['Climate-driven compounding effects and historical trends in renewable electricity droughts in Europe','Applied Energy · 2025','从气候驱动因素检验跨资源复合低出力事件的演变。','https://www.sciencedirect.com/science/article/pii/S0306261925013534']],use:['#atlas','查看分省发电量']},
    {id:'hard-adequacy',title:'资源充裕度与有效容量',question:'装机规模相同，为什么不同资源对降低缺电风险的贡献不同？',
      inputs:'逐时负荷、风光可用出力、机组故障率、区域交换上限和储能约束。未公开的参数写入情景假设。',
      method:'按天气年与机组随机停运生成时序场景，逐时平衡。加入待评估资源后增加负荷，使系统失负荷风险回到原水平，所得可增加的负荷为有效载荷能力（ELCC）。',
      output:'失负荷期望时数（LOLE）、期望未供电量（EENS）、边际有效容量和风险时段。',check:'检查样本收敛性、跨区互济假设和功率电量平衡。保留最大缺口及持续时间，区分频次与后果。',
      refs:[['European Resource Adequacy Assessment 2025 · Methodology','ENTSO-E / ACER · 2025 年度评估','整理区域充裕度的气候年、随机停运、交换约束与风险指标。','https://www.acer.europa.eu/sites/default/files/documents/Individual%20Decisions_annex/ACER-Decision-06-2026-ERAA-2025-Annex-Ic-Methodology.pdf'],['New Resource Adequacy Criteria for the Energy Transition','ESIG · 2024','对照缺电频率、持续时间与严重程度。','https://www.esig.energy/reports-briefs/new-resource-adequacy-criteria/']],use:['#tools/security','查看逐时平衡合成算例']},
    {id:'hard-storage',title:'储能时长与跨日调节能力',question:'连续数日的晚峰中，储能在什么时候还具备放电能力？',
      inputs:'公开负荷、风光出力或电价，储能额定功率、能量和效率。初始荷电状态、预见时间按情景列明。',
      method:'逐时更新荷电状态，约束充放电功率、可用能量和末端状态。比较 2、4、8 小时配置，并采用滚动调度评估有限预见的影响。',
      output:'缺口削减量、可持续放电时间、再充电窗口及收益分布。',check:'逐步核对能量守恒和效率损失，防止同一电量同时计入调峰与顶峰。用连续多天检验逐日重置是否高估能力。',
      refs:[['New Resource Adequacy Criteria for the Energy Transition','ESIG · 2024','讨论能量受限资源在不同持续时间短缺事件中的作用。','https://www.esig.energy/wp-content/uploads/2024/03/ESIG-New-Criteria-Resource-Adequacy-report-2024a.pdf'],['Capacity credit evaluation of generalized energy storage considering strategic capacity withholding and decision-dependent uncertainty','Applied Energy · 2025','将储能可用性和运行决策的不确定性纳入容量信用评估。','https://www.sciencedirect.com/science/article/pii/S0306261925010402']],use:['#load/aemo','查看澳大利亚市场日曲线']},
    {id:'hard-grid',title:'多区域电力平衡与输电约束',question:'一个地区的富余电力在什么条件下能够支援另一个地区？',
      inputs:'公开分区供需、交换电量、输电容量或公开情景值，明确净受入方向和网络分区。',
      method:'把地区作为节点，以通道容量约束交换功率。逐时求解成本最小的出力与潮流，并比较正常通道、受限通道及极端天气下的余缺。',
      output:'瓶颈通道、同时紧张的地区及新增互联能力带来的边际收益。',check:'校核区域交换守恒。对网络聚合、线路容量、气象年份做敏感性分析，区分物理潮流和交易计划。',
      refs:[['PyPSA-Eur · Model overview','开放能源系统模型 · 方法与数据文档','按公开网络与负荷搭建分区和网络约束，可更换空间及时间分辨率。','https://pypsa-eur.readthedocs.io/en/latest/design/overview/'],['European Resource Adequacy Assessment 2025 · Methodology','ENTSO-E / ACER · 2025 年度评估','可与跨区交换能力及缺电风险的统一评估方法对读。','https://www.acer.europa.eu/sites/default/files/documents/Individual%20Decisions_annex/ACER-Decision-06-2026-ERAA-2025-Annex-Ic-Methodology.pdf']],use:['#knowledge/grid','查阅跨省互济案例']},
    {id:'hard-charging',title:'电动汽车充电曲线与柔性负荷',question:'充电地点、到站时间和电价如何改变地区的日内负荷形态？',
      inputs:'公开出行调查、到离站样本、充电功率、充电设施比例和运营商负荷曲线。按车型与城乡分层。',
      method:'由出行里程换算用电需求，按到离站窗口生成充电事件。分别模拟到站即充、分时电价和有序充电，将增量叠加到地区负荷。',
      output:'充电负荷曲线、晚峰新增功率、午间可转移电量及出行需求满足率。',check:'用保有量和充电电量校准总量，以到站时刻和充电功率核验形状。跨国迁移时重估车型、通勤与家庭车位分布。',
      refs:[['Charging infrastructure access and operation to reduce the grid impacts of deep electric vehicle adoption','Nature Energy · 2022','比较基础设施可获得性和充电时段对净负荷的影响。','https://www.nature.com/articles/s41560-022-01105-7'],['Large-scale empirical study of electric vehicle usage patterns and charging infrastructure needs','npj Sustainable Mobility and Transport · 2025','用大规模出行和使用记录检验充电设施需求。','https://www.nature.com/articles/s44333-024-00023-3']],use:['#load/neso','查看大不列颠负荷形态']}
  ];
  // Where a research direction already has material on the platform.
  const platformLinks = {
    global:['#hotspot/hormuz-2026','霍尔木兹海峡局势专题'],
    'multi-energy':['#energy','燃料供给与价格数据'],
    region:['#atlas','分省发电量地图'],
    resilience:['#tools/security','保供校核工具（合成示例）'],
    nowcast:['#series','Wind 用电与行业序列'],
    elasticity:['#tools/econ','行业用电分解工具（合成示例）'],
    flexible:['#load','国际负荷曲线']
  };
  function render(container,focus) {
    let h=hard.find(x=>x.id===focus), module=getModule(focus), direction=getDirection(focus);
    let mode=h||focus==='hard'?'hard':module||focus==='modules'?'modules':'soft';
    let current=h||module||direction||(mode==='hard'?hard[0]:mode==='modules'?modules[0]:getDirection('nowcast'));
    let field=direction?.field||getDirection('nowcast').field;
    let onlyExamples=false;
    const root=document.createElement('section'); root.className='lr-view';
    root.innerHTML='<style>'+css+'</style><div class="lr-body"></div>';
    container.replaceChildren(root);
    const el=root.querySelector('.lr-body');
    function btn(key,val,name,active){return '<button type="button" data-key="'+key+'" data-value="'+sanitize(val)+'" aria-pressed="'+active+'">'+sanitize(name)+'</button>';}
    function draw() {
      const soft=mode==='soft',science=mode==='hard';
      const list=science?hard:soft?directions.filter(x=>x.field===field):modules.filter(x=>!onlyExamples||x.initial);
      const sub=soft?fields.map(v=>btn('field',v.id,v.title,v.id===field)).join(''):science?'':[btn('filter','all','全部模块',!onlyExamples),btn('filter','demo','可运行算例',onlyExamples)].join('');
      const design=[['数据输入',current.inputs],['方法与实施',current.method],['研究输出',current.output],['检验与适用条件',current.check]];
      const references=science?'<section class="frontier-refs"><h4>前沿文献与方法来源</h4>'+current.refs.map(([t,p,why,url])=>'<article><a href="'+sanitize(url)+'" target="_blank" rel="noopener noreferrer">'+sanitize(t)+' ↗</a><small>'+sanitize(p)+'</small><p>'+sanitize(why)+'</p></article>').join('')+'</section>':'';
      const related=soft?modules.filter(m=>m.links.includes(current.id)):science?[]:current.links.map(getDirection);
      const use=science?current.use:soft?platformLinks[current.id]:current.initial?['#tools/'+current.id,'打开工具（合成示例）']:null;
      el.innerHTML='<div class="lr-mode" role="group" aria-label="研究类别">'+[['soft','研究方向'],['hard','前沿方法'],['modules','模型模块']].map(([k,t])=>btn('mode',k,t,k===mode)).join('')+'</div>'+
        (sub?'<div class="lr-field" role="group" aria-label="分类筛选">'+sub+'</div>':'')+'<div class="lr-grid"><nav class="lr-directory" aria-label="研究目录"><h2>'+(mode==='modules'?'工具模块':'研究方向')+'（'+list.length+'）</h2><div class="lr-list">'+list.map(x=>btn('item',x.id,x.title,x.id===current.id)).join('')+'</div></nav><article class="lr-detail"><p class="lr-context">'+(soft?getField(field).title:science?'前沿研究与方法':'模型工具')+'</p><h3>'+sanitize(current.title)+'</h3><p class="lr-question">'+sanitize(current.question)+'</p><dl class="lr-methods">'+design.map(([l,v])=>'<div><dt>'+l+'</dt><dd>'+sanitize(v)+'</dd></div>').join('')+'</dl>'+references+
        (related.length?'<div class="lr-related"><strong>'+(soft?'相关工具':'相关研究')+'</strong>'+related.map(x=>'<a href="#research/'+x.id+'">'+sanitize(x.title)+'</a>').join('')+'</div>':'')+(use?'<a class="lr-demo" href="'+use[0]+'">'+use[1]+' ↗</a>':'')+'</article></div>';
    }
    el.onclick=e=>{
      const b=e.target.closest('button[data-key]');if(!b)return;
      const {key,value}=b.dataset;
      if(key==='mode'){mode=value;current=mode==='hard'?hard[0]:mode==='soft'?directions.find(x=>x.field===field):modules[0];}
      if(key==='field'){field=value;current=directions.find(x=>x.field===field);}
      if(key==='filter'){onlyExamples=value==='demo';if(onlyExamples&&!current.initial)current=modules[0];}
      if(key==='item')current=(mode==='hard'?hard:mode==='soft'?directions:modules).find(x=>x.id===value);
      history.replaceState(null,'','#research/'+current.id);draw();
      [...el.querySelectorAll('button')].find(x=>x.dataset.key===key&&x.dataset.value===value)?.focus({preventScroll:true});
    };
    draw();
  }
  window.LabResearch={render};
})();
