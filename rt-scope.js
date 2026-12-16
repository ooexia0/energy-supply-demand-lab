// 研究对象、决策使用者和分析任务分开记录。业务专题可以跨越多个对象层次。
(function(g){
'use strict';
const levelNames={world:'国际与全球',nation:'国家',region:'区域与地方',industry:'行业与产业链',company:'公司与组织',people:'社会与群体',custom:'自定义对象',power:'能源电力专题'};
const aimNames={open:'综合研判',trend:'形势与趋势',strategy:'战略与定位',rules:'制度与治理',impact:'影响与评价',path:'实施与行动',quant:'定量测算'};
const text=(v,n)=>typeof v==='string'?v.replace(/[\r\n\t]/g,' ').trim().slice(0,n):'';
function normalize(s={}){
  if(!s||typeof s!=='object')s={};
  const levels=[...new Set((Array.isArray(s.levels)?s.levels:[]).filter(k=>typeof k==='string'&&Object.hasOwn(levelNames,k)))];
  return {levels,title:text(s.title,240),subject:text(s.subject,160),audience:text(s.audience,160),aim:typeof s.aim==='string'&&Object.hasOwn(aimNames,s.aim)?s.aim:'open'};
}
function isPower(s){return normalize(s).levels.includes('power')}
function hasScope(s){const p=normalize(s);return Boolean(p.levels.length||p.title||p.subject||p.audience||p.aim!=='open')}
function levels(s){return normalize(s).levels.filter(x=>x!=='power')}
function summary(s){
  s=normalize(s);
  return [s.subject||s.title||'',levels(s).map(x=>levelNames[x]).join('、'),aimNames[s.aim],s.audience?'供'+s.audience+'使用':'',isPower(s)?'能源电力专题':''].filter(Boolean).join('　·　')
}
const bases={
  world:['不同经济体各自追求什么目标？规则差异如何改变分工，哪些经验能在本地成立？','比较对象的制度原文、实施过程、产业分工和结果差异','选取起点相似而路径不同的经济体，比较制度条件与外部冲击。','国际趋势研判与可借鉴条件清单','国外做法需核对制度、发展阶段与实施能力。','t42','f25'],
  nation:['需要解决什么公共问题？发展目标如何权衡，哪些事项需要跨部门协调？','上位文件、政策沿革、实施部门分工及代表性地区执行记录','梳理目标与工具的对应关系，比较不同制度安排可能引起的行为变化。','国家战略研判与制度建议','区分政策意图和执行结果，不能把个别地区的成效外推至全国。','t43','f27'],
  region:['不同地区的基础条件和比较优势有何差异？哪些环节适合协同，哪些宜因地制宜？','地区规划、要素禀赋、项目进展和对照地区访谈','按产业基础、市场条件和执行能力选择可比地区，追踪试点演进。','区域分类、协作分工与试点条件','地方政策文件不能直接证明配套已经到位。','t45','f29'],
  industry:['产业链上哪些环节在变化？进入壁垒、议价能力和价值分配将怎样调整？','上下游订单、行业标准、商业模式、典型企业及退出案例','对照重点环节的进入者与在位者，比较技术替代、渠道和客户变化。','行业格局演变与关键环节研判','单家龙头企业的表现不能代表行业整体。','t47','f32'],
  company:['公司的职责和资源能支撑哪些选择？哪些能力需要自己建设，哪些适合合作？','业务流程、客户反馈、部门权责、投入约束、同业经验和失败项目','比较不同业务的战略价值、能力差距与实施阻力，提出取舍依据。','公司战略选项、任务分工与实施次序','区分外部机会与自身能力，不能将国家目标直接当作公司任务。','t50','f33'],
  people:['谁能受益，谁会承担新增成本？哪些人可能无法获得服务或表达意见？','分群访谈、使用流程、服务覆盖、投诉和未参与样本','按可及性、负担和体验比较不同群体，核对未参与的原因。','分群影响与改进建议','平均结果不能代替对受影响群体的核查。','t52','f36'],
  custom:['研究对象是谁？它面临什么选择，受到哪些外部条件和内部约束？','对象边界、决策记录、相关方意见、对照案例和反例','先界定对象及其行为，再比较其他解释，标出需要补证的环节。','专题判断、依据及适用条件','先说明适用范围，再判断结论是否可推广。','t40','f04'],
  power:['能源转型中各方承担哪些职责？安全、可负担性与环境目标如何权衡？','改革文件、监管和市场规则、各类主体的实施记录及不同地区的实践','对照制度设计、执行主体的激励与实际行为，辨明关键约束和可选路径。','能源治理研判与分主体行动建议','区分政策导向、产业演变和主体决策。','t26','f14']
};
const goals={
  open:['区分已发生的变化、未来判断和可采取的行动。','形成综合判断，列明仍待核实的问题。'],
  trend:['哪些是短期波动，哪些是持续变化？出现哪些信号要调整判断？','建立历史分期，比较延续、加快与转折三种可能，列出跟踪信号。'],
  strategy:['哪些方向值得优先投入？哪些选择可以暂缓，机会成本是什么？','比较至少两条路径，说明取舍条件、优先次序和退出条件。'],
  rules:['规则把权利、义务和风险分别交给了谁？执行难点在哪里？','对照正式制度与实际流程，列明职责交叉、空缺和修订选项。'],
  impact:['与没有这项变化的情形相比，哪些对象的处境发生了改变？','用实施记录、对照案例和反例核实贡献，区分预期影响与已经观察到的结果。'],
  path:['哪些条件必须先落实？第一步由谁做，何时复核或停止？','写清先后关系、牵头主体、资源要求、试点范围和调整条件。'],
  quant:['哪些问题可以测量？基期、分母、对象和不确定性是否清楚？','先定比较口径，再列测算假设和敏感性。缺少依据时保留条件判断。']
};
const variants={
  world:{strategy:['t41','f26'],impact:['t42','f26'],rules:['t40','f25']},
  nation:{trend:['t04','f09'],rules:['t40','f28'],impact:['t44','f07'],path:['t05','f30']},
  region:{strategy:['t45','f29'],rules:['t05','f30'],impact:['t05','f30'],path:['t45','f30']},
  industry:{trend:['t47','f31'],strategy:['t46','f32'],rules:['t40','f05'],impact:['t48','f05'],path:['t23','f34']},
  company:{trend:['t48','f01'],strategy:['t49','f33'],rules:['t37','f35'],impact:['t52','f34'],path:['t51','f35']},
  people:{rules:['t44','f04'],trend:['t23','f36']},custom:{strategy:['t49','f02'],trend:['t04','f03'],impact:['t52','f07'],path:['t40','f10']},
  power:{quant:['t11','f15'],rules:['t40','f21'],impact:['t52','f07'],path:['t23','f35']}
};
function guide(raw){
  const s=normalize(raw);
  const ids=levels(s);
  if(!ids.length)ids.push(isPower(s)?'power':'custom');
  return ids.map(id=>{
    const [q,evidence,how,output,boundary,t,f]=bases[id];
    const [theory,framework]=variants[id]?.[s.aim]||[t,f];
    const [aimQ,aimStep]=goals[s.aim];
    return {id,name:levelNames[id],question:(s.subject?'围绕“'+s.subject+'”，':'')+q+(s.aim==='open'?'':' '+aimQ),
      evidence,method:how+aimStep,output:(s.audience?'供'+s.audience+'使用的':'')+output,boundary,theory,framework};
  });
}
// 目录推荐是编辑选配，不把关联误作因果证据。
const early={
  t01:'nation region',t02:'nation region people',t03:'nation industry people',t04:'nation world',t05:'region nation',t06:'industry company',t07:'industry power',t08:'people power',t09:'world industry power',t10:'nation people',t11:'power',t12:'industry power',t13:'power',t14:'power',t15:'power',t16:'nation region industry',t17:'industry region',t18:'region industry',t19:'region industry',t20:'region world industry',t21:'nation industry',t22:'nation industry',t23:'industry company people',t24:'company region',t25:'nation industry power',t26:'nation world power',t27:'world nation power',t28:'company region',t29:'industry people',t30:'world industry',t31:'nation region',t32:'industry company',t33:'nation industry power',t34:'company region',t35:'nation industry',t36:'company industry',t37:'company',t38:'industry company',t39:'company nation',t40:'nation region industry',
  f01:'company industry',f02:'company region',f03:'world nation',f04:'people company',f05:'industry',f06:'nation region people',f07:'nation region company',f08:'industry region',f09:'world industry',f10:'nation company',f11:'nation region',f12:'world nation'
};
function forRow(x){
  if(x.levels?.length)return x.levels;
  if(x.scope?.levels?.length)return x.scope.levels;
  return early[x.id]?.split(' ')||(/^(f(1[3-9]|2[0-4])|d(0[1-9]|10))$/.test(x.id)?['power']:[])
}
function specialised(id){
  return /^(t(0[789]|1[1-5]|2[5-7]|33)|f(1[3-9]|2[0-4])|d(0[1-9]|10))$/.test(id)
}
const mapping={
  t01:'f27',t02:'f11',t03:'f04',t04:'f03',t05:'f30',t06:'f34',t10:'f36',t16:'f29',t17:'f26',t18:'f29',t19:'f29',t20:'f26',t21:'f09',t22:'f27',t23:'f30',t24:'f10',t28:'f09',t29:'f08',t30:'f26',t31:'f06',t32:'f07',t34:'f12',t35:'f11',t36:'f34',t37:'f35',t38:'f32',t39:'f28',t40:'f28',
  t41:'f26',t42:'f26',t43:'f27',t44:'f07',t45:'f29',t46:'f29',t47:'f31',t48:'f32',t49:'f33',t50:'f35',t51:'f35',t52:'f36'
};
function adapt(x,s){
  if(!x)return x;
  const raw=x._base||x;
  const energy=isPower(s),alt=!energy&&(g.RTGeneral?.[raw.id]||g.RTApplications?.[raw.id]);
  const general=!specialised(raw.id)&&(!energy||/^(?:t(4[1-9]|5[0-2])|f(2[5-9]|3[0-6]))$/.test(raw.id));
  const row={...raw,...(alt||{}),levels:forRow(alt||raw),general};
  if(general)row.group=({'能源经济':'需求与市场行为','能源转型与创新':'技术变革与创新','能源安全与韧性':'系统韧性与风险','环境经济与双碳':'环境经济与治理'})[row.group]||row.group;
  if(!row.levels.length)row.levels=forRow(raw);
  if(general)row.tools=[];
  if(mapping[raw.id])row.relatedFrame=mapping[raw.id];
  Object.defineProperty(row,'_base',{value:raw,enumerable:false});
  return row
}
function suggestedLevels(title){
  const keys=[
    ['world',/全球|国际|海外|跨国|地缘|全球化|境外/],['nation',/宏观|国家|全国|我国|中央|顶层设计|产业政策/],
    ['region',/区域|跨省|省区|地方|城市群|园区|粤港澳|试点推广/],['industry',/产业|行业|价值链|供应链|竞争格局|制造业/],
    ['company',/集团|企业|公司|组织能力|经营模式|南方电网|南网|国企/],['people',/居民|群体|民生|消费者|公共服务|就业/]
  ];
  return keys.filter(([,r])=>r.test(title)).map(([k])=>k)
}
function priority(x,s){
  const choices=levels(s),keys=forRow(x);
  const power=isPower(s);
  let n=choices.filter(l=>keys.includes(l)).length*14;
  if(choices.length>1&&choices.every(l=>keys.includes(l)))n+=10;
  if(power){if(specialised(x.id)||keys.includes('power'))n+=22}
  else if(specialised(x.id)||x.kind==='model')n-=24;
  else if(!choices.length&&/^(?:f2[5-9]|f3\d|t4[1-9]|t5\d|d1[1-9]|d2\d)$/.test(x.id))n+=4;
  if(choices.length||power||s?.aim&&s.aim!=='open'){
    for(const rec of guide(s))if(rec.theory===x.id||rec.framework===x.id)n+=28
  }
  return n
}
const api={normalize,hasScope,isPower,levels,levelNames,aimNames,guide,summary,adapt,forRow,specialised,suggestedLevels,priority,goals};
g.RTScope=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
