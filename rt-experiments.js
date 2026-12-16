/* 能源电力理论的教学推演。输入和结果只保存在当前标签的内存中。 */
(function (g) {
  'use strict';
  const ids = ['t08', 't11', 't14', 't33'];
  const kwh='千瓦时/户', volume='万千瓦时', power='万千瓦', unitPrice='元/千瓦时', annual='元/(千瓦·年)';
  const round = (x,d=10) => Number(x.toFixed(d)) || 0;
  const fmt = (x,d=2) => x == null ? '—' : round(x,d).toLocaleString('zh-CN',{maximumFractionDigits:d});
  const signed = (x,d=2) => (round(x,d)>0?'+':'') + fmt(x,d);
  const pct = (x,d=2) => x == null ? '不计算' : signed(x,d)+'%';
  const field=(key,label,unit,min,max,step,value)=>({key,label,unit,min,max,step,value});
  const series=(label,value,tone='main')=>({label,value,tone});
  const configs = {
    t08: {
      title: '空调能效提高后，家庭能省多少电？',
      intro: '把天气等因素引起的制冷需求变化单列。再看制冷成本降低后，延长使用时间会抵消多少节电量。',
      fields: [
        field('base','改造前年用电量',kwh,100,10000,10,1200),
        field('gain','能效提高幅度','%',0,100,1,25),
        field('elasticity','服务价格弹性绝对值','',0,2,0.05,0.3),
        field('growth','其他因素引起的需求变化','%',-50,100,1,0)
      ],
      cases:[
        ['需求不变',{elasticity:0}], ['天气转热',{growth:25}], ['节电被抵消',{elasticity:1}], ['用电反增',{elasticity:1.4}]
      ],
      equations:[
        '能效指每度电提供的制冷量。电价固定，能效提高 g 后，单位制冷成本变为原来的 1 ÷ (1＋g)。',
        '假设未改造时用电量 B ＝ 改造前年用电量 × (1＋其他因素引起的需求变化率)。不考虑回弹时用电量 T ＝ B ÷ (1＋g)。',
        '设服务需求的价格弹性为 −η。计入直接回弹后的用电量 E ＝ T × (1＋g) 的 η 次方。回弹率 ＝ (E−T) ÷ (B−T)。'
      ],
      scope: '按年度、单户空调用电量测算。假定其他条件下的需求变化与能效改造相互独立，使用恒定弹性近似。未考虑设备增购、跨产品支出和舒适度收益。核实回弹效应还需要气温、设备及使用时长等资料。',
      refs:[['美国能源部《回弹效应分析》附录 10E，式 10E.1','https://www.energy.gov/sites/default/files/2023-03/PH_FR_TSD_2023-03-31.pdf#page=613']],
      model:rebound
    },
    t11: {
      title:'午间多用电，能减轻晚峰压力吗？',
      intro:'分别设定用户实际价差和实际转移电量。切换用电来源，比较午间增量相同时晚峰负荷的变化。',
      fields:[
        field('spread','晚峰电价减午间电价',unitPrice,-0.5,1.5,0.01,0.52),
        field('cost','晚峰移至午间的调整成本',unitPrice,0,1,0.01,0.2),
        field('evening','从晚峰转至午间',volume,0,100,1,40),
        field('night','从凌晨转至午间',volume,0,80,1,10),
        field('extra','午间新增需求',volume,0,80,1,0),
        field('room','午间可增用的新能源电量',volume,0,120,1,30)
      ],
      cases:[
        ['全部来自晚峰',{evening:50,night:0}], ['全部来自凌晨',{evening:0,night:50}],
        ['全部为新增',{evening:0,night:0,extra:50}], ['有价差未响应',{evening:0,night:0}],
        ['午间集中用电',{evening:24,night:70,extra:18}]
      ],
      equations:[
        '每度移峰净激励 ＝ 晚峰与午间的实际电价差 − 调整成本。移峰净收益 ＝ 每度净激励 × 从晚峰转移的电量。',
        '凌晨、午间、晚峰的基准平均负荷分别为 72、58、100 万千瓦。每段 2 小时，平均负荷变化 ＝ 该段电量变化 ÷ 2 小时。',
        '午间增加量 ＝ 晚峰转入 ＋ 凌晨转入 ＋ 新增需求。新能源可增用上限取午间增加量与午间可增用的新能源电量两者较小值。'
      ],
      scope:'价差为用户实际面对的分时结算价差，调整成本仅对应晚峰移至午间。转移量须独立核实。假设无损耗、无跨日变化，其余时段不变。分段均值无法替代全天最高负荷，新能源实际消纳还需核实出力与用电在时间、空间上是否匹配。',
      refs:[
        ['Joskow、Wolfram《电力动态定价》','https://economics.mit.edu/sites/default/files/2022-09/Dynamic%20Pricing%20of%20Electricity%20%28with%20Catherine%20Wolfram%29.pdf'],
        ['国际能源署《需求灵活性的价值》','https://www.iea.org/reports/the-value-of-demand-flexibility/executive-summary']
      ],
      model:peak
    },
    t14: {
      title:'发电收入能否覆盖年化固定成本？',
      intro:'按每千瓦装机核算一年的收支。分别调整常规与紧缺时段的发电贡献，再观察容量收入能弥补多少差额。',
      fields:[
        field('fixed','年化固定成本',annual,50,1200,5,420),
        field('hours','常规时段利用小时','小时',0,8000,10,3200),
        field('margin','常规时段度电贡献',unitPrice,-0.1,0.4,0.01,0.06),
        field('scarceHours','紧缺时段利用小时','小时',0,760,1,60),
        field('scarceMargin','紧缺时段度电贡献',unitPrice,0,5,0.01,1.5),
        field('ancillary','辅助服务净收入',annual,-50,250,1,18),
        field('capacity','实际容量净收入',annual,0,600,1,80)
      ],
      cases:[
        ['只收回变动成本',{margin:0,scarceMargin:0,ancillary:0,capacity:0}],
        ['紧缺时段减少',{scarceHours:10}], ['恰好收支平衡',{capacity:120}],
        ['无容量收入也可覆盖',{scarceHours:160,capacity:0}]
      ],
      equations:[
        '年化固定成本包括折算到每年的投资成本与固定运维费。度电贡献 ＝ 时段平均售电结算价 − 度电变动成本，按发电量加权。',
        '年发电贡献 ＝ 常规时段利用小时 × 常规度电贡献 ＋ 紧缺时段利用小时 × 紧缺度电贡献。两类等效满负荷小时互不重复。',
        '收支差额 ＝ 年发电贡献 ＋ 辅助服务净收入 ＋ 容量净收入 − 年化固定成本。收支为负时，缺口除以紧缺时段度电贡献，可估算仅利用剩余空闲时段补足所需的等效小时。'
      ],
      scope:'按全年 8,760 小时简化。紧缺时段的度电贡献已含全部能量市场收益，不再重复加计常规贡献。辅助服务与容量净收入均按装机折算，已扣相关费用与考核。单台机组一年亏损不足以判定市场机制失灵，差额不能直接当作应补容量电价。未模拟逐时运行或投资现金流。',
      refs:[['Joskow《不完全电力市场中的容量支付》2007 年修订稿','https://economics.mit.edu/sites/default/files/2022-09/Capacity%20Payments%20in%20Imperfect%20Electricity%20Markets%20-%20Need%20and%20Design.pdf']],
      model:money
    },
    t33: {
      title:'用电增长快于经济增长，排放仍能下降吗？',
      intro:'选取同一地区、同一时期的增速，分别考察用电量、用电对应排放量与实际 GDP 的关系。',
      fields:[
        field('gdp','实际 GDP 增速','%',-15,20,0.1,5),
        field('demand','全社会用电量增速','%',-30,30,0.1,7),
        field('factor','度电排放因子变化率','%',-25,25,0.1,-9)
      ],
      cases:[
        ['因子保持不变',{factor:0}], ['排放增速放缓',{factor:-4}],
        ['经济收缩',{gdp:-4,demand:-2,factor:-5}], ['经济增速接近零',{gdp:0.2}]
      ],
      equations:[
        '用电对应排放量 ＝ 全社会用电量 × 相同用电口径的度电排放因子。排放增速 ＝ (1＋用电增速) × (1＋因子变化率) − 1。',
        '脱钩弹性 ＝ 用电量或排放量增速 ÷ 实际 GDP 增速。两者同向时，弹性 0.8 至 1.2（含端点）为耦合区间。经济增长与收缩须分开判断。',
        '经济增长时，弹性小于 0 为强脱钩，0 至 0.8 之间为弱脱钩，大于 1.2 为扩张性负脱钩。经济收缩时，三段分别为强负脱钩、弱负脱钩和衰退性脱钩。',
        '算例另设稳定性提示。实际 GDP 增速绝对值小于 0.5% 时暂停分类。用电或排放增速恰好为零时单列持平。'
      ],
      scope:'借用 Tapio 的分类方法，原研究对象为交通活动。本例采用不变价 GDP 和用电侧排放因子，不含其他部门排放。短期脱钩关系不能证明政策效果或长期趋势。用电增长还可能来自终端电气化。',
      refs:[['Tapio（2005）《走向脱钩理论》，图 1 及分类说明','https://www.demand.ac.uk/wp-content/uploads/2013/10/tapio.pdf#page=3'],['Transport Policy 论文原文','https://doi.org/10.1016/j.tranpol.2005.01.001']],
      model:decouple
    }
  };

  function rebound({base,gain,elasticity,growth}) {
    const ratio=1+gain/100;
    const baseline=base*(1+growth/100), technical=baseline/ratio;
    const service=ratio ** elasticity, actual=technical*service;
    const engineering=round(baseline-technical), saving=round(baseline-actual), returned=round(actual-technical);
    const rate=gain===0 ? null : round((service-1)*100/(ratio-1));
    const change=round(actual-base);
    const title=gain===0?'能效未变，回弹率没有定义。':
      rate===0?'服务需求未受价格影响，技术节电量全部保留。':
      rate===100?'制冷需求增加，恰好抵消技术节电量。':
      rate>100?'需求增加抵消了全部节电量，用电反而上升。':
      '额外使用空调，抵消了 '+fmt(rate)+'% 的技术节电量。';
    const check=growth===0?'在本例假设下，弹性绝对值为 1 时，制冷成本下降带来的新增需求恰好抵消节电量。':
      '与上年相比用电变化 '+signed(change)+' 千瓦时/户。剔除天气等因素后，改造本身使户均用电'+(saving===0?'保持不变。':(saving>0?'减少 ':'增加 ')+fmt(Math.abs(saving))+' 千瓦时。');
    return {
      values:{baseline,technical,actual,engineering,saving,returned,rate,change,service},
      title, insight:'单位制冷成本变动 '+pct(100/ratio-100)+'，由此引起的制冷需求变动 '+pct((service-1)*100)+'。'+check,
      metrics:[['技术节电量',fmt(engineering),kwh],['净节电量',fmt(saving),kwh],['回弹率',rate==null?'不计算':fmt(rate),rate==null?'':'%']],
      chart:{caption:'年度户均空调用电量',unit:kwh,
        bars:[series('改造前一年',base,'base'),series('当年未改造',baseline,'base'),series('改造后无回弹',technical,'soft'),series('改造后含回弹',actual,saving<0?'warn':'main')]},
      rows:[
        ['单位制冷成本变化率',100/ratio-100,'%'],['由成本变化引起的制冷需求变化率',(service-1)*100,'%'],
        ['当年未改造用电量',baseline,kwh],['当年改造后无回弹用电量',technical,kwh],['当年改造后含回弹用电量',actual,kwh],
        ['技术节电量',engineering,kwh],['回弹增加的用电量',returned,kwh],['净节电量',saving,kwh],
        ['回弹率',rate,'%'],['改造后用电量较上年变化',change,kwh]
      ]
    };
  }

  function peak({spread,cost,evening,night,extra,room}) {
    const incentive=round(spread-cost), benefit=round(incentive*evening);
    const increment=evening+night+extra, absorbed=Math.min(increment,room);
    const before=[72,58,100], after=[72-night/2,58+increment/2,100-evening/2];
    const maximum=Math.max(...after), largestDelta=maximum-100;
    const labels=['凌晨','午间','晚峰'];
    const highest=labels.filter((_,i)=>maximum===after[i]).join('、');
    const title=(evening>0?'晚峰均值降低 '+fmt(evening/2)+' 万千瓦':'晚峰均值不变')+'，'+
      (largestDelta===0?'三段中最高均值不变。':'三段中最高均值'+(largestDelta>0?'反而升高 ':'降低 ')+fmt(Math.abs(largestDelta))+' 万千瓦。');
    const caution=incentive<=0&&evening>0?'晚峰移入量已给定，但价差未超过调整成本，需核实额外激励或生产安排。':
      incentive>0&&evening===0?'价差超过调整成本，但本例没有晚峰负荷转入。还需核实生产时序、合同与设备条件。':
      '晚峰移至午间的净收益为 '+fmt(benefit)+' 万元，未计凌晨转移及新增需求的费用。';
    return {
      values:{incentive,benefit,increment,absorbed,before,after,maximum,largestDelta,highest},
      title, insight:caution+'按本例，午间最多可多用新能源电量 '+fmt(absorbed)+' 万千瓦时，三段中负荷均值最高的是'+highest+'。',
      metrics:[['移峰净激励',signed(incentive),unitPrice],['晚峰均值变化',signed(-evening/2),power],['午间增加电量',fmt(increment),volume]],
      chart:{caption:'分时段平均负荷',unit:power,paired:true,bars:['00—02时','12—14时','19—21时'].map((label,i)=>({...series(label,after[i],after[i]>100?'warn':'main'),base:before[i]}))},
      rows:[
        ['晚峰转移每度净激励',incentive,unitPrice],['晚峰转移净收益',benefit,'万元'],['午间增加电量',increment,volume],
        ['午间可增用新能源电量上限',absorbed,volume],['全天总用电增量',extra,volume],
        ...labels.flatMap((name,i)=>[[name+'原平均负荷',before[i],power],[name+'调整后平均负荷',after[i],power]]),
        ['晚峰均值变化',-evening/2,power],['调整后三段最高均值',maximum,power],['三段最高均值变化',largestDelta,power],['最高均值所在时段',highest,'']
      ]
    };
  }

  function money({fixed,hours,margin,scarceHours,scarceMargin,ancillary,capacity}) {
    const normal=round(hours*margin), scarce=round(scarceHours*scarceMargin);
    const market=round(normal+scarce+ancillary), total=round(market+capacity);
    const gapBefore=Math.max(0,round(fixed-market)), balance=round(total-fixed), gap=Math.max(0,-balance);
    const spare=8760-hours-scarceHours;
    const extraHours=gap===0?0:scarceMargin===0?null:Math.ceil(round(gap/scarceMargin));
    const title=balance<0?'计入容量收入后，每千瓦每年仍差 '+fmt(gap)+' 元。':
      balance===0?'计入各项净收入后，恰好覆盖年化固定成本。':
      (gapBefore===0?'不计容量收入也能覆盖固定成本。':'容量收入已补足缺口。')+'每千瓦年结余 '+fmt(balance)+' 元。';
    const threshold=extraHours==null?'紧缺时段的度电贡献为零，增加发电小时无法弥补差额。':
      extraHours===0?'若减少容量净收入，每千瓦年收入最多还可减少 '+fmt(Math.min(capacity,balance))+' 元而保持收支平衡或结余。':
      extraHours>spare?'仅靠紧缺时段发电补足缺口还需 '+fmt(extraHours)+' 小时，超过全年剩余的 '+fmt(spare)+' 小时。':
      '若仅靠空闲时段按紧缺时段的度电贡献发电，还需至少 '+fmt(extraHours)+' 个等效满负荷小时，能否实现须另核实。';
    return {
      values:{normal,scarce,market,total,gapBefore,balance,gap,spare,extraHours},
      title,insight:threshold+' 核对时应单列停机、燃料约束、实际结算收入及相关考核。',
      metrics:[['容量收入前缺口',fmt(gapBefore),annual],['计入后收支差额',signed(balance),annual],['固定成本覆盖率',fmt(total*100/fixed),'%']],
      chart:{caption:'每千瓦年收入与成本',unit:annual,bars:[
        series('年度固定成本',fixed,'base'),series('发电贡献',normal+scarce,'soft'),series('含辅助服务',market,'soft'),series('再含容量收入',total,gap?'warn':'main')
      ]},
      rows:[
        ['常规时段发电贡献',normal,annual],['紧缺时段发电贡献',scarce,annual],['发电贡献合计',normal+scarce,annual],
        ['不含容量的可用净收入',market,annual],['不含容量时的固定成本缺口',gapBefore,annual],['计入容量后的可用净收入',total,annual],
        ['计入容量后的收支差额',balance,annual],['计入容量后的固定成本缺口',gap,annual],['固定成本覆盖率',total*100/fixed,'%'],
        ['全年剩余理论小时',spare,'小时'],['仅靠新增紧缺时段补足所需的额外利用小时',extraHours,'小时，向上取整']
      ]
    };
  }

  function classify(gdp,change) {
    if(Math.abs(gdp)<0.5)return {ratio:null,label:gdp===0?'分母为零':'暂停分类'};
    const ratio=round(change/gdp);
    if(change===0)return {ratio,label:'持平'};
    const labels=gdp>0?['强脱钩','弱脱钩','扩张性耦合','扩张性负脱钩']:['强负脱钩','弱负脱钩','衰退性耦合','衰退性脱钩'];
    return {ratio,label:labels[ratio<0?0:ratio<0.8?1:ratio<=1.2?2:3]};
  }

  function decouple({gdp,demand,factor}) {
    const emissions=round(demand+factor+demand*factor/100,4);
    const use=classify(gdp,demand), carbon=classify(gdp,emissions);
    const limit=round(-100*demand/(100+demand));
    const intensity=round((emissions-gdp)/(100+gdp)*100);
    const title=use.ratio==null?'实际 GDP 增速接近零或为零，暂停弹性分类。':
      (demand===0?'用电量持平':'用电与经济呈'+use.label)+'，'+(emissions===0?'排放量持平。':'排放与经济呈'+carbon.label+'。');
    return {
      values:{gdp,demand,factor,emissions,use,carbon,limit,intensity},
      title,insight:'用电量变动 '+pct(demand)+'，对应排放变动 '+pct(emissions,4)+'。要使排放量下降，度电排放因子变化率需低于 '+pct(limit,3)+'。'+
        (use.ratio==null?'此时小幅修订 GDP 就可能改变分类，宜延长观察期。':'单位实际 GDP 对应的用电排放变动 '+pct(intensity)+'。'),
      metrics:[['用电弹性',fmt(use.ratio,3),use.label],['排放弹性',fmt(carbon.ratio,3),carbon.label],['用电对应排放增速',pct(emissions,4),'']],
      chart:{caption:'用电与排放相对实际 GDP 的变化',unit:'%',scatter:{gdp,demand,emissions}},
      rows:[
        ['用电对应排放增速',emissions,'%'],['单位实际 GDP 对应的用电排放变化率',intensity,'%'],
        ['排放总量持平所需的度电排放因子变化率',limit,'%'],['用电弹性',use.ratio,''],['用电与实际 GDP 的关系',use.label,''],
        ['排放弹性',carbon.ratio,''],['排放与实际 GDP 的关系',carbon.label,'']
      ]
    };
  }

  const esc = s => String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function definition(id) {
    if (!ids.includes(id)) throw new RangeError('未收录该项推演。');
    return configs[id];
  }
  function defaults(id) {
    return Object.fromEntries(definition(id).fields.map(f=>[f.key,f.value]));
  }
  function read(id,params) {
    const data={}, errors={};
    for(const {key,label,unit,min,max,step} of definition(id).fields) {
      const v=params[key];
      const value=typeof v==='number'?v:typeof v==='string'&&/^-?(?:\d+\.?\d*|\.\d+)$/.test(v.trim())?Number(v):NaN;
      if(!Number.isFinite(value)||value<min||value>max) errors[key]=label+'应为 '+min+' 至 '+max+' '+unit+'。';
      else if(Math.abs((value-min)/step-Math.round((value-min)/step))>1e-6) errors[key]=label+'请按 '+step+' 的步长输入。';
      else data[key]=round(value);
    }
    return {data,errors};
  }
  function compute(id,params={}) {
    const {data,errors}=read(id,{...defaults(id),...params});
    if(Object.keys(errors).length) throw new RangeError(Object.values(errors).join(''));
    return {id,data,...definition(id).model(data)};
  }

  // 条形图保留统一的零刻度，允许展示负的净收入。
  function barChart({bars,paired}) {
    const all=bars.flatMap(b=>[b.value,b.base??0]);
    const min=Math.min(...all,0), span=Math.max(...all,0)-min||1;
    const left=round(-100*min/span,4);
    function bar(value,tone) {
      const origin=round((Math.min(value,0)-min)*100/span,4);
      const width=round(Math.abs(value)*100/span,4);
      return `<span class="rtx-track" aria-hidden="true"><i class="rtx-zero" style="left:${left}%"></i><i class="rtx-fill rtx-${tone}" style="left:${origin}%;width:${width}%"></i></span>`;
    }
    const warning=bars.some(b=>b.tone==='warn')?'<span><i class="rtx-key rtx-warn"></i>调整后超过原三段最高均值</span>':'';
    const legend=paired?'<div class="rtx-legend"><span><i class="rtx-key rtx-base"></i>原负荷</span><span><i class="rtx-key rtx-main"></i>调整后</span>'+warning+'</div>':'';
    return legend+bars.map(b=>`<div class="rtx-bar">
      <span>${esc(b.label)}</span>
      <div>${paired?bar(b.base,'base'):''}${bar(b.value,b.tone)}</div>
      <div class="rtx-amount">${paired?'<span>'+fmt(b.base)+'</span>':''}<strong>${fmt(b.value)}</strong></div>
    </div>`).join('');
  }

  function scatterChart({gdp,demand,emissions}) {
    const bound=Math.max(35,Math.ceil(1.15*Math.max(Math.abs(demand),Math.abs(emissions))/5)*5);
    const x=n=>round(186+5.76*n,2), y=n=>round(98-70*n/bound,2);
    const scales=[-25,0,25].map(n=>`<text x="${x(n)}" y="183" text-anchor="middle">${n}</text>`).join('')+
      [bound,0,-bound].map(n=>`<text x="36" y="${y(n)+4}" text-anchor="end">${n}</text>`).join('');
    const band=[-25,25].map(n=>`<polygon points="186,98 ${x(n)},${y(n*0.8)} ${x(n)},${y(n*1.2)}" fill="#b7d7da"/>`).join('');
    const E=y(emissions), D=y(demand), G=x(gdp);
    const aria='实际 GDP 增速 '+pct(gdp)+'，用电增速 '+pct(demand)+'，用电对应排放增速 '+pct(emissions,4)+'。阴影区为弹性 0.8 至 1.2。';
    return `<svg class="rtx-scatter" viewBox="0 0 360 208" role="img" aria-label="${esc(aria)}">
      <rect x="42" y="28" width="288" height="140" fill="#f4f8f9" stroke="#deeaeb"/>
      <path d="M42 63H330 M42 133H330 M114 28V168 M258 28V168" fill="none" stroke="#deeaeb" stroke-dasharray="2 3"/>
      ${band}
      <path d="M42 98H330 M186 28V168" stroke="#6d8692" fill="none"/>
      <line x1="${G}" y1="28" x2="${G}" y2="168" stroke="#607c86" stroke-dasharray="4 3"/>
      <text x="42" y="17">用电或排放增速（%）</text>${scales}
      <text x="186" y="202" text-anchor="middle">实际 GDP 增速（%）</text>
      <circle cx="${G}" cy="${D}" r="6" fill="#fff" stroke="#007b71" stroke-width="2.6"/>
      <path d="M${G} ${E-4.6}l4.6 4.6 -4.6 4.6 -4.6 -4.6Z" fill="#b66515"/>
    </svg><div class="rtx-legend"><span><i class="rtx-key rtx-circle"></i>用电 ${pct(demand)}</span><span><i class="rtx-key rtx-diamond"></i>排放 ${pct(emissions,4)}</span><span><i class="rtx-key rtx-band"></i>弹性 0.8—1.2</span></div>`;
  }
  function show(result) {
    const {title,insight,chart,metrics}=result;
    return `<p class="rtx-title" role="status">${esc(title)}</p>
      <div class="rtx-metrics">${metrics.map(([label,value,unit])=>`<div><span>${esc(label)}</span><strong>${esc(value)}</strong><small>${esc(unit)}</small></div>`).join('')}</div>
      <figure class="rtx-chart">
        <figcaption>${esc(chart.caption)}<small>${esc(chart.unit)}</small></figcaption>
        ${chart.scatter?scatterChart(chart.scatter):barChart(chart)}
      </figure><p class="rtx-insight">${esc(insight)}</p>`;
  }

  function visibleValue(v){return v==null?'不计算':typeof v==='number'?fmt(v,5):v;}
  function describe(result) {
    return `<dl class="rtx-calc">${result.rows.map(([name,value,unit])=>
      `<div><dt>${esc(name)}</dt><dd>${esc(visibleValue(value))} ${value==null?'':esc(unit)}</dd></div>`).join('')}</dl>`;
  }
  function exportRows(result) {
    const cfg=definition(result.id);
    return [
      ['类别','项目','数值或说明','单位'],
      ['说明','理论推演',cfg.title,''],['说明','用途','教学假设，仅作方法演示。',''],
      ...cfg.fields.map(f=>['参数',f.label,result.data[f.key],f.unit]),
      ...result.rows.map(([name,v,unit])=>['结果',name,v==null?'不计算':typeof v==='number'?round(v):v,unit]),
      ['解读','本次推演',result.title+result.insight,''],
      ...cfg.equations.map((v,i)=>['口径','计算步骤 '+(i+1),v,'']),
      ['口径','适用边界',cfg.scope,''],
      ...cfg.refs.map(([source,url])=>['参考文献',source,url,''])
    ];
  }
  function plan(result) {
    const cfg=definition(result.id);
    const input=cfg.fields.map(f=>f.label+' '+result.data[f.key]+f.unit).join('，');
    return {
      title:cfg.title,theory:result.id,
      notes:['以下为教学情景，需另用实绩检验。',input+'。',result.title+result.insight,cfg.scope].join('\n')
    };
  }

  function fieldHTML(f,value) {
    const attrs=`min="${f.min}" max="${f.max}" step="${f.step}" value="${esc(value)}" data-rtx-key="${f.key}"`;
    const lab=esc(f.label+(f.unit?'，单位'+f.unit:''));
    return `<div class="rtx-field">
      <div class="rtx-label"><span>${esc(f.label)}</span><small>${esc(f.unit)}</small></div>
      <div class="rtx-inputs">
        <input type="range" aria-label="${lab}，滑条" ${attrs}>
        <input type="number" aria-label="${lab}，数值" ${attrs}>
      </div></div>`;
  }

  const sessions = new Map();
  const mounts = new WeakMap();
  function render(host,id,ctx={}) {
    const cfg=definition(id);
    mounts.get(host)?.();
    const params={...(sessions.get(id)||defaults(id))};
    const examples=[['初始情景',{}],...cfg.cases];
    const button=(key,text)=>`<button type="button" data-rtx-do="${key}">${esc(text)}</button>`;
    host.innerHTML=`<section class="rtx-root" aria-label="${esc(cfg.title)}">
      <div class="rtx-head"><strong>${esc(cfg.title)}</strong><span>教学推演</span></div>
      <p class="rtx-intro">${esc(cfg.intro)}</p>
      <div class="rtx-cases" role="group" aria-label="选取对照情景">
         ${examples.map(([title],i)=>button(String(i),title)).join('')}
      </div>
      <div class="rtx-body">
        <div class="rtx-params">${cfg.fields.map(f=>fieldHTML(f,params[f.key])).join('')}</div>
        <div class="rtx-result" data-rtx-result></div>
      </div>
      <details class="rtx-method">
        <summary>核对计算过程、假设与文献</summary>
        <ol>${cfg.equations.map(e=>'<li>'+esc(e)+'</li>').join('')}</ol>
        <div data-rtx-rows></div>
        <p>${esc(cfg.scope)}</p>
        <p>下列文献提供理论依据。上述公式和情景为平台简化算例，参数均为假设值。</p>
        ${cfg.refs.map(([name,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(name)} ↗</a>`).join('')}
      </details>
      <div class="rtx-actions">
        <small>仅作教学参考。调整值保留至本页刷新。</small>
        <div>${button('reset','恢复初值')}${button('csv','导出明细 CSV')}${button('plan','带入研究方案')}</div>
      </div></section>`;
    const root=host.querySelector('.rtx-root');
    const fieldNodes=Array.from(root.querySelectorAll('input[data-rtx-key]'));
    const buttons=Array.from(root.querySelectorAll('button[data-rtx-do]'));
    const out=root.querySelector('[data-rtx-result]');
    const rows=root.querySelector('[data-rtx-rows]');
    let result=null;
    function update() {
      const {data,errors}=read(id,params);
      for(const input of fieldNodes) {
        const key=input.dataset.rtxKey;
        if(input.type==='number')input.setAttribute('aria-invalid',String(!!errors[key]));
        else if(!errors[key])input.value=String(data[key]);
      }
      const invalid=Object.keys(errors).length>0;
      for(const btn of buttons){
        const action=btn.dataset.rtxDo;
        if(action==='csv')btn.disabled=invalid||!ctx.download||!ctx.csv;
        else if(action==='plan')btn.disabled=invalid||!ctx.openPlan;
        else if(action!=='reset'){
          const preset={...defaults(id),...examples[Number(action)][1]};
          btn.setAttribute('aria-pressed',String(!invalid&&cfg.fields.every(f=>data[f.key]===preset[f.key])));
        }
      }
      if(invalid) {
        result=null;
        rows.innerHTML='';
        out.innerHTML=`<p role="alert" class="rtx-error">${esc(Object.values(errors).join(' '))} 请修正后再查看结果。</p>`;
        return;
      }
      sessions.set(id,{...data});
      result=compute(id,data);
      out.innerHTML=show(result);
      rows.innerHTML=describe(result);
    }
    function handleInput(event) {
      const input=event.target;
      if(!fieldNodes.includes(input))return;
      const key=input.dataset.rtxKey;
      params[key]=input.value;
      if(input.type==='range'){
        const number=fieldNodes.find(f=>f.type==='number'&&f.dataset.rtxKey===key);
        number.value=input.value;
      }
      update();
    }
    function handleClick(event) {
      const btn=event.target.closest('button[data-rtx-do]');
      if(!buttons.includes(btn)||btn.disabled)return;
      const action=btn.dataset.rtxDo;
      if(action==='csv'||action==='plan'){
        if(!result)return;
        if(action==='plan')ctx.openPlan(plan(result));
        else {
          ctx.download('理论推演-'+id+'.csv',ctx.csv(exportRows(result)),'text/csv;charset=utf-8');
          ctx.notify?.('已生成教学推演明细，含参数、计算口径和参考文献。');
        }
        return;
      }
      const idx=action==='reset'?0:Number(action);
      Object.assign(params,defaults(id),examples[idx][1]);
      fieldNodes.forEach(n=>{n.value=String(params[n.dataset.rtxKey]);});
      update();
    }
    root.addEventListener('input',handleInput);
    root.addEventListener('click',handleClick);
    function cleanup() {
      root.removeEventListener('input',handleInput);
      root.removeEventListener('click',handleClick);
      if(mounts.get(host)===cleanup)mounts.delete(host);
    }
    mounts.set(host,cleanup);
    update();
    return cleanup;
  }

  const api={ids,render,compute,defaults,exportRows,plan};
  g.RTExperiments=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
