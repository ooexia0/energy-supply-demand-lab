// 各例为可开展的研究设计，文献链接说明方法，未预设案例结论。
(function (g) {
  'use strict';
  const methods = [
    {
      id: 'm01',
      name: '文献综述',
      group: '文献与文本',
      question: '已有研究在哪些问题上有共识，哪些分歧值得继续调查？',
      intro: '围绕同一问题筛选研究，逐一核对研究对象、资料和论证方法。把结论放回原来的条件下比较，找出分歧的来源。',
      example: '研究人工智能对就业的影响，可把不同国家的研究按岗位、任务和工时分组。对照企业用工记录和职业暴露度测算，区分可能被替代的任务与实际减少的岗位。',
      steps: [
        '写清研究问题、检索库、检索词和时间范围，事先说明哪些研究可以纳入。',
        '去重并记录筛除理由。逐篇摘录样本、指标、研究设计、主要发现及局限。',
        '按可比条件汇总证据，标出相反结论，列出还需原始调查回答的问题。'
      ],
      evidence: ['检索与筛选记录', '纳入研究的原文', '样本与结论对照表'],
      limit: '研究质量和指标口径有差异，赞同某一结论的文章数量不能直接代表证据强度。',
      refs: [['Hannah Snyder（2019）Literature review as a research methodology: An overview and guidelines', 'https://www.sciencedirect.com/science/article/pii/S0148296319304564']],
      tags: ['文献回顾', '研究综述', '证据综合', '研究进展', '研究空白', '国际比较'],
      levels: ['world', 'nation', 'region', 'industry', 'company', 'people', 'custom']
    },
    {
      id: 'm02',
      name: '政策文本分析',
      group: '文献与文本',
      question: '相似的政策表述，具体给哪些主体增加了什么责任？',
      intro: '把政策拆成条款，按统一规则标记适用对象、措施、责任和例外。对照不同文件或版本，识别实质变化。',
      example: '比较不同地区的公共数据开放政策，逐条记录谁可以申请、谁负责审核、何时可以拒绝。围绕同一种企业申请，列出各地办理条件和救济渠道的差别。',
      steps: [
        '确定文件层级、有效版本、适用地区和时间。保留修订关系及每条原文的位置。',
        '选取部分条款试分类，为易混类别写明判断规则和例外，再逐条标记并复核分歧。',
        '按同一事项制作条款对照表，回看上下文，标出还需查阅配套规定或执行记录的地方。'
      ],
      evidence: ['有效文件及历史版本', '条款分类规则', '带原文位置的对照表'],
      limit: '条款能说明制度要求，判断执行力度和实际影响还要核对办理记录或调查材料。',
      refs: [['Philipp Mayring（2000）Qualitative Content Analysis', 'https://www.qualitative-research.net/index.php/fqs/article/download/1089/2386/3455']],
      tags: ['内容分析', '政策梳理', '政策工具', '条款编码', '文本比较', '制度衔接'],
      levels: ['world', 'nation', 'region', 'industry', 'company']
    },
    {
      id: 'm03',
      name: '半结构化访谈',
      group: '调查研究',
      question: '不同岗位的人怎样理解同一项安排，他们为什么做出不同选择？',
      intro: '用一组共同问题了解不同人的经历，再根据回答追问关键细节。适合还原实际决策，发现文件和统计表未记录的困难。',
      example: '研究国企科研成果为何停在试点，可分别访问研发人员、采购人员和使用部门。请每人还原最近一次推广决定，核对验收、预算安排和运维交接中哪些问题影响了选择。',
      steps: [
        '按职责和经历选择受访者，纳入意见不同或中途退出的人，先试访并调整提纲。',
        '征得同意后记录。先问具体经过，再追问当时的备选方案、决定依据和参与人员。',
        '对记录去标识化，按事件比较不同岗位的说法，用同期材料核实有分歧的细节。'
      ],
      evidence: ['受访角色清单', '访谈提纲与记录', '相关决策或业务记录'],
      limit: '回忆和岗位立场会影响回答。少数访谈能解释具体经历，难以推算总体比例。',
      refs: [['Melissa DeJonckheere、Lisa M. Vaughn（2019）Semistructured interviewing in primary care research: a balance of relationship and rigour', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6910737/']],
      tags: ['深度访谈', '企业调研', '访谈提纲', '执行困难', '组织决策', '成果转化'],
      levels: ['region', 'industry', 'company', 'people', 'custom']
    },
    {
      id: 'm04',
      name: '比较案例研究',
      group: '案例与机制',
      question: '同一种做法在不同地方效果为何有别，哪些经验具备推广条件？',
      intro: '选择围绕同一问题且有比较价值的案例，先分别还原每个案例的经过，再从共同点和差异中检验解释。',
      example: '研究产业转移能否带动本地配套，选取承接同类项目、产业基础相近但采购去向不同的园区。对照供应商认证、人才供给和订单变化，判断经验适合哪些地区。',
      steps: [
        '明确要解释的结果和选例理由，兼顾推进顺利与受阻的案例，记录起点差异。',
        '按同一提纲写出各案例的背景、行动、结果及其他可能影响结果的因素。',
        '跨案例逐项比较，寻找不符合预期的案例，说明哪些条件发生变化时结论可能失效。'
      ],
      evidence: ['案例筛选依据', '各案例的过程记录', '同口径结果与背景资料'],
      limit: '案例相似仍可能存在未观察到的差异，不能直接把结果差距归因于某一措施。',
      refs: [['Delwyn Goodrick（2014）Comparative Case Studies，UNICEF 影响评价方法简报第 9 期', 'https://www.betterevaluation.org/sites/default/files/Comparative_Case_Studies_ENG.pdf']],
      tags: ['案例对比', '多案例', '对标研究', '试点推广', '产业转移', '地区差异'],
      levels: ['world', 'nation', 'region', 'industry', 'company', 'custom']
    },
    {
      id: 'm05',
      name: '过程追踪',
      group: '案例与机制',
      question: '一项变化通过哪些环节引发了结果，有什么证据能排除其他解释？',
      intro: '在一个案例中，先列出几种可能解释，再查找各自成立时应当出现的证据，逐环节判断哪一种解释更有说服力。',
      example: '某工厂晚峰用电下降，可能受分时电价、订单减少或设备检修影响。可核对结算条款、排班调整时间、订单和检修记录，查明价格信号是否真正改变生产安排。',
      steps: [
        '写出起因、关键决策和结果，列出替代解释，并说明每种解释成立时应有的记录。',
        '按发生时间核对独立来源，标出能区分不同解释的证据和仍缺失的关键环节。',
        '逐项说明证据支持或削弱了哪种解释。找不到记录时，先确认该记录是否本应存在。'
      ],
      evidence: ['事件时间线', '同期行动与决策记录', '各解释对应的证据清单'],
      limit: '时间先后无法单独证明因果。一个案例中的作用机制也无法给出全行业的平均效应。',
      refs: [['David Collier（2011）Understanding Process Tracing', 'https://www.cambridge.org/core/journals/ps-political-science-and-politics/article/understanding-process-tracing/183A057AD6A36783E678CB37440346D1']],
      tags: ['因果机制', '影响路径', '传导机制', '替代解释', '事件复盘', '分时电价'],
      levels: ['nation', 'region', 'industry', 'company', 'custom']
    },
    {
      id: 'm06',
      name: '实地观察',
      group: '调查研究',
      question: '现场操作和规定流程有哪些出入，问题具体发生在哪一步？',
      intro: '到实际场所按统一口径记录行为、等待和交接过程。将看得见的事实与研究者的推断分开，便于事后核查。',
      example: '调查政务大厅推行线上预约后排队的原因，可在不同网点和时段记录取号、材料核验、退回补件和办理用时，再与预约规则对照，定位重复排队的环节。',
      steps: [
        '选定场所、时段和观察单位，事先取得必要许可，明确记录范围并避开个人身份信息。',
        '试用观察表统一事件定义，逐次记录发生时间、操作顺序、等待长度和现场例外。',
        '比较不同时段与地点的记录，核对流程制度，对无法直接观察的原因另做访谈。'
      ],
      evidence: ['场所与时段安排', '现场观察表', '标准流程及异常记录'],
      limit: '在场观察可能改变行为。少数网点或单一时段的记录不宜代替日常总体情况。',
      refs: [['CDC（2018 年修订）Data Collection Methods for Program Evaluation: Observation，Evaluation Briefs 第 16 期', 'https://www.cdc.gov/healthy-youth/php/program-evaluation/pdf/brief16.pdf']],
      tags: ['现场调查', '行为观察', '流程分析', '服务体验', '实地调研'],
      levels: ['region', 'company', 'people', 'custom']
    },
    {
      id: 'm07',
      name: '德尔菲法',
      group: '调查研究',
      question: '资料不充分时，专家对关键条件和优先次序有哪些共识与分歧？',
      intro: '邀请不同背景的专家独立作答，将匿名汇总的判断和理由反馈给各位专家，再请他们复评和说明保留意见。',
      example: '研究新能源重卡补能设施的建设次序，可请物流企业、充换电运营商和规划专家分别评价货运密度、停车时长和接入条件的重要性，分轮比较意见和分歧理由。',
      steps: [
        '按所需专长遴选专家，说明利益关系，预设评分尺度、共识标准和停止条件。',
        '首轮独立征集判断与依据。反馈匿名评分分布及不同意见，请专家复评并说明理由。',
        '按预设规则结束咨询，报告各轮参与情况、判断变化、共识事项和仍有分歧的前提。'
      ],
      evidence: ['专家构成与遴选原则', '各轮匿名答卷', '汇总反馈及复评理由'],
      limit: '专家共识受人选和问题设计影响，不能直接视为实测结果或事件发生的真实概率。',
      refs: [['Dmitry Khodyakov 等，RAND Methodological Guidance for Conducting and Critically Appraising Delphi Panels', 'https://www.rand.org/pubs/tools/TLA3082-1.html']],
      tags: ['专家咨询', '德尔斐法', '匿名评议', '技术预见', '发展优先级', '交通电气化'],
      levels: ['world', 'nation', 'region', 'industry', 'company']
    },
    {
      id: 'm08',
      name: '焦点小组',
      group: '调查研究',
      question: '人们怎样看待几个可选方案，听到不同经历后会如何调整判断？',
      intro: '由主持人组织小范围专题讨论，观察参与者如何相互补充、质疑和修正观点。适合了解诉求差异与分歧理由。',
      example: '设计职业培训补贴方案时，可分别邀请轮班工人、求职者和小企业负责人讨论学费减免与带薪培训。请各组用真实情境说明选择原因，记录哪些条件会改变偏好。',
      steps: [
        '按讨论主题分组，尽量避免直接上下级同组。说明讨论规则、记录方式和保密局限。',
        '用同一情境引导各组讨论，主动邀请不同意见，追问参与者为何认同或反对某个观点。',
        '对照组内互动与组间差异，保留少数意见，把待确认的分歧转成后续访谈或问卷题目。'
      ],
      evidence: ['分组依据', '讨论提纲与情境材料', '去标识化的互动记录'],
      limit: '发言频率易受群体压力和表达习惯影响，不能据此推算公众支持率。',
      refs: [['Jenny Kitzinger（1995）Qualitative research. Introducing focus groups', 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2550365/']],
      tags: ['专题座谈', '群体访谈', '用户需求', '方案偏好', '意见分歧', '公共服务'],
      levels: ['region', 'industry', 'company', 'people', 'custom']
    },
    {
      id: 'm09',
      name: '历史制度分析',
      group: '案例与机制',
      question: '今天的制度安排怎样形成，过去的选择如何影响当前的改革空间？',
      intro: '沿时间顺序考察制度变化，回到关键决策时点，分析当时有哪些选择，以及早先的权责、投入和利益关系如何影响后来调整。',
      example: '研究职业资格跨区域互认为何推进缓慢，可从资格设立、分级管理和互认试点三个阶段查阅档案，比较各地认证投入、主管部门权责和用人单位接受条件的变化。',
      steps: [
        '按实质性规则变化划分阶段，分别列出当时的决策主体、职责和可选方案。',
        '查找关键节点的争议、未被采纳的方案及后续投入，核查原有选择如何影响后续决策。',
        '用同期条件相近、选择不同的案例检验解释，区分历史约束与当下仍存在的现实需求。'
      ],
      evidence: ['历次制度原文', '同期决策与争议材料', '实施记录及可比地区资料'],
      limit: '制度长期延续也可能源于当前需要。主张路径依赖时，应说明改变为何越来越困难。',
      refs: [
        ['Sven Steinmo（2008）Historical institutionalism，Approaches and Methodologies in the Social Sciences 第 7 章', 'https://www.cambridge.org/core/books/abs/approaches-and-methodologies-in-the-social-sciences/historical-institutionalism/B6482BAC0D68CE27AC1DBF6A3AE5A1B9'],
        ['Paul Pierson（2000）Increasing Returns, Path Dependence, and the Study of Politics', 'https://www.cambridge.org/core/journals/american-political-science-review/article/abs/increasing-returns-path-dependence-and-the-study-of-politics/AC2137B913363E33D97FC5CEC17CC75D']
      ],
      tags: ['历史制度主义', '路径依赖', '制度变迁', '政策演变', '改革历程', '关键节点'],
      levels: ['world', 'nation', 'region', 'industry', 'company']
    },
    {
      id: 'm10',
      name: '问卷调查',
      group: '调查研究',
      question: '有多少人遇到同一问题，哪些群体的情况差异值得进一步研究？',
      intro: '对选定样本提出统一问题，比较行为、经历和态度的分布。能否推及总体，取决于抽样方式、覆盖范围和实际回收情况。',
      example: '调查中小制造企业采用工业软件的情况，可按行业和规模抽取企业，分别询问过去一年的试用、采购和持续使用情况。比较各组采用率时，检查未回复企业是否集中在某一类。',
      steps: [
        '界定目标总体和调查单位，检查抽样名单遗漏了谁，确定抽取样本和联系对象的办法。',
        '每题只问一件事，注明回忆时段。小范围试填，核对受访者如何理解题意和选项。',
        '报告各组回收、缺答和样本构成，说明加权依据与估计的不确定性，明确结果适用范围。'
      ],
      evidence: ['抽样名单与抽取规则', '定稿问卷及试填记录', '回收与缺答统计'],
      limit: '自愿填答可能带来选择偏差。即使回收量较大，也不能直接把样本比例视为总体比例。',
      refs: [['美国民意研究协会（AAPOR）Best Practices for Survey Research', 'https://aapor.org/standards-and-ethics/best-practices/']],
      tags: ['抽样调查', '调查问卷', '企业调查', '普及率', '使用意愿', '群体差异'],
      levels: ['nation', 'region', 'industry', 'company', 'people', 'custom']
    }
  ];
  g.RTMethods = methods;
  if (typeof module !== 'undefined' && module.exports) module.exports = methods;
})(globalThis);
