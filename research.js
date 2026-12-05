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
      check: '以订单、产量和行业用电验证影响的方向、时滞。'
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
      question: '同一产业在五省区的布局如何变化，新增用电集中在哪里？',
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
      inputs: '行业产能、生产用电、产值、电价、供电条件和样本企业情况。',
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
      inputs: '分产业及居民用电、历史负荷、工作日、气温、经济指标、可用出力和跨省送受电安排。',
      method: '按省、按行业预测电量，单列春节错期和温度影响。另按最大负荷核算电力平衡，衔接月度电量平衡。',
      output: '分省月度用电预测及区间、分时段电力平衡表和月度电量平衡表。',
      check: '逐月滚动回测，与同期水平、近期趋势等基准比较。核对省区汇总、线损及送受电口径。'
    },
    {
      id: 'security', title: '电力保供及供需预警', initial: true, links: ['resilience', 'global', 'multi-energy'],
      question: '来水、负荷或投产进度变化时，哪些地区和时段需提前采取措施？',
      inputs: '保供电源可用能力、新建电源投产安排、输变电工程进度、负荷和送受电边界。',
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
      inputs: '分时电价与交易规则、用户负荷、响应成本、资源参与和结算记录。',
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

  function render(container, focus) {
    const initialModule = getModule(focus);
    let mode = initialModule ? 'module' : 'direction';
    let activeDirection = 'nowcast';
    let activeModule = initialModule ? initialModule.id : 'econ';
    let fieldId = getDirection(activeDirection).field;
    let moduleFilter = 'all';
    const root = document.createElement('section');
    root.className = 'lr-view';
    root.innerHTML = `<style>${css}</style>
      <header class="lr-head"><h1>研究框架</h1><p>从五省区经济运行和能源供需中的具体问题出发，明确所需数据、分析方法和决策产品。</p></header>
      <div class="lr-body"></div>
      <section class="lab-build" aria-label="研究平台建设与应用">
        <h2>研究任务如何落到平台上</h2>
        <div class="build-grid">
          <article><h3>把需求变化与可用供应放在同一口径下比较</h3><p>产业活动、气温和能源价格用于解释需求变化，电源出力、负荷与省间交换用于校核供需平衡。先对齐地区、时段和计量单位，再比较各因素的影响。<a href="#resources/data">查阅数据目录与出处</a></p></article>
          <article><h3>从工程进度追到保供影响</h3><p>把保供电源能力、新建电源投产进度和输变电工程进度折算到相应时段，核查是否影响电源可用出力或跨省送受能力。五省区全景展示汇集结果，供需预警定位风险。</p></article>
          <article><h3>把可复核的方法沉淀为研究资源</h3><p>围绕态势感知、智能分析、决策推演和知识沉淀，组织高质量数据集、专业小模型、智能体、技能和工具。共享数智空间承担复用与协作，展示页提供算例、假设和推导。</p></article>
        </div>
      </section>`;
    const body = root.querySelector('.lr-body');
    container.replaceChildren(root);

    function button(action, value, label, pressed, extra = '') {
      const state = typeof pressed === 'boolean' ? ` aria-pressed="${pressed}"` : '';
      return `<button type="button" data-action="${action}" data-value="${sanitize(value)}"${state}>${sanitize(label)}${extra}</button>`;
    }

    function renderContents(focusTarget) {
      const isDirection = mode === 'direction';
      const selected = isDirection ? getDirection(activeDirection) : getModule(activeModule);
      const field = isDirection ? getField(fieldId) : null;
      const visible = isDirection ? directions.filter(item => item.field === fieldId)
        : modules.filter(item => moduleFilter === 'all' || item.initial);
      const filters = isDirection
        ? fields.map(item => button('field', item.id, item.title, item.id === fieldId)).join('')
        : [button('filter', 'all', '全部六个模块', moduleFilter === 'all'),
           button('filter', 'initial', '首期重点', moduleFilter === 'initial')].join('');
      const list = visible.map(item => button('item', item.id, item.title, selected.id === item.id,
        '<i class="lr-arrow" aria-hidden="true"></i>')).join('');
      const related = isDirection ? modules.filter(module => module.links.includes(selected.id)) : selected.links.map(getDirection);
      const relatedAction = isDirection ? 'module' : 'direction';
      const detail = [
        ['数据输入', selected.inputs], ['分析方法', selected.method],
        ['决策产品', selected.output], ['验证与适用边界', selected.check]
      ];
      const programContext = selected.initial ? ' <span>首期重点</span>' : '';
      const scope = isDirection ? field.title : '供需分析平台' + programContext;
      const experiment = !isDirection && selected.initial ?
        `<a class="lr-demo" href="#experiment/${selected.id}">进入${({econ:'电力经济', forecast:'需求预测', security:'供需平衡'})[selected.id]}演示 <span aria-hidden="true">↗</span></a>` : '';
      body.innerHTML = `
        <div class="lr-mode" role="group" aria-label="框架视图">
          ${button('mode', 'direction', '网级研究方向', isDirection)}
          ${button('mode', 'module', '供需平台模块', !isDirection)}
        </div>
        <p class="lr-intro">${isDirection ? '网级实验室设置三大领域、十三个方向。选择一个方向，可查看研究问题及其对接的平台模块。' :
          '供需平台总体设计包含六个模块。首期研究聚焦电力与经济耦合、需求预测与平衡、保供预警。'}</p>
        <div class="lr-field" role="group" aria-label="${isDirection ? '研究领域' : '模块范围'}">${filters}</div>
        <div class="lr-grid">
          <nav class="lr-directory" aria-label="${isDirection ? '研究方向目录' : '平台模块目录'}">
            <h2>${isDirection ? `研究方向（${visible.length}）` : `平台模块（${visible.length}）`}</h2>
            <div class="lr-list">${list}</div>
          </nav>
          <article class="lr-detail" aria-label="研究设计">
            <p class="lr-context">${scope}</p>
            <h3>${sanitize(selected.title)}</h3>
            <p class="lr-question">${sanitize(selected.question)}</p>
            <dl class="lr-methods">${detail.map(([label, value]) => `<div><dt>${label}</dt><dd>${sanitize(value)}</dd></div>`).join('')}</dl>
            <div class="lr-related"><strong>${isDirection ? '对接模块' : '关联研究方向'}</strong>
              ${related.map(item => button(relatedAction, item.id, item.title)).join('')}
            </div>
            ${experiment}
          </article>
        </div>`;
      if (focusTarget) {
        const target = [...body.querySelectorAll('button')].find(item =>
          item.dataset.action === focusTarget[0] && item.dataset.value === focusTarget[1]);
        if (target) target.focus({preventScroll:true});
      }
    }

    root.addEventListener('click', event => {
      const btn = event.target.closest('button[data-action]');
      if (!btn || !root.contains(btn)) return;
      const {action, value} = btn.dataset;
      let nextFocus = [action, value];
      if (action === 'mode') {
        mode = value;
      } else if (action === 'field') {
        fieldId = value;
        if (getDirection(activeDirection).field !== fieldId) activeDirection = directions.find(item => item.field === fieldId).id;
      } else if (action === 'filter') {
        moduleFilter = value;
        if (moduleFilter === 'initial' && !getModule(activeModule).initial) activeModule = 'econ';
      } else if (action === 'item') {
        if (mode === 'direction') activeDirection = value;
        else activeModule = value;
      } else if (action === 'module') {
        mode = 'module';
        activeModule = value;
        moduleFilter = 'all';
        nextFocus = ['item', value];
      } else if (action === 'direction') {
        mode = 'direction';
        activeDirection = value;
        fieldId = getDirection(value).field;
        nextFocus = ['item', value];
      }
      renderContents(nextFocus);
    });
    renderContents();
  }

  window.LabResearch = {render};
})();
