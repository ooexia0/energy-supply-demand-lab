/* 统一研究助手的数据边界。仅处理本轮问题、公开依据和用户逐条勾选的记忆节选。 */
(function(g){
'use strict';
const trim=(s,n=800)=>Array.from(String(s??'').trim()).slice(0,n).join('');
const plain=(s,n)=>trim(String(s??'').replace(/\s+/g,' '),n);
const credentials=/(?:sk|gh[pousr]|github_pat|xox[baprs])[-_][\w-]{6,}|bearer\s+\S+|(?:密码|密钥|令牌|私钥|api[ _-]?key|access[_-]?token|authorization|secret|password)\s*[:=是为]|-----BEGIN [^-\r\n]*PRIVATE KEY-----/i;
const unsafe=s=>credentials.test(String(s).normalize('NFKC'));
const regions=/广东|广西|云南|贵州|海南|全国|南方五省区|五省区|南方区域/;
const monthly=/预测|同比|用电量|用电增速|电量增速|全社会用电/;
const projects=/检修|复产|复工|投产|投运|停运|停车|停产|关停|退役|进展|工程|项目/;
const certificates=/(?:核电|核能发电)(?:的)?(?:零碳(?:电力|电|发电)?)?证书|零碳(?:电力|电|发电)?证书|绿证|绿色电力证书/;
const policy=s=>certificates.test(s)||/政策|文件|办法|机制|条例|文号|原文|发改|能源局|通知|规定|细则|核算指南|〔/.test(s);
const year=/(?:19|20)\d{2}年/;
const resume=s=>/^(?:(?:好的?|请|再|我们|帮我)[，,\s]*)*(?:继续|接着|接续|回到|回顾)(?:做|研究|跟踪|上次|之前|此前|本|当前|原来|最近|的|那个|这个|课题|工作|任务|问题|进度|分析|待办|[，。？?!！\s])*$/.test(s);
const overview=q=>!regions.test(q)&&!certificates.test(q)&&!/(?:截至|年度|月度|20\d\d年|号文|电价|碳排|核电|储能|中心|交易|煤电|价格|台风|负荷|检修|原文)/.test(q)&&
  /(?:动态|近期|近期要点|最近|近[一二三\d]+[周天月日]|最新|复核|本周|今日)/.test(q)&&/(关注|提醒|复核|政策|动态|项目|要点|重要|变化|简报|概括|总结)/.test(q);
function link(x){
  if(typeof x!=='string')return '';
  if(/^#[a-zA-Z0-9][a-zA-Z0-9\/_?=&%.~-]{0,230}$/.test(x)&&!x.includes('..'))return x;
  try{
    const u=new URL(x);
    if(/^https?:$/.test(u.protocol)&&!u.username&&!u.password&&!unsafe(decodeURIComponent(u.href)))return u.href;
  }catch{}
  return '';
}
// 从完整提问提取预测口径。政策文号、项目投产年不能覆盖预测期。
const consumption=/全社会用电|用电量|用电预测|用电增速|用电同比|电量增速|用电需求|电力需求|预测.{0,16}用电/;
const projectTopic=/项目|检修|复产|复工|投产|投运|停运|停车|停产|关停|退役|达产|上架|送电进度|(?:数据中心|智算|算力).{0,8}(?:进度|进展|开工)/;
const policyTopic=s=>policy(s)||/审查|号文|法规|非化石能源电力消费/.test(s);
const periodPattern=/20\d\d年|明年|今年|去年|后年/;
const reportCutoff=/(?:截至|截止|起报日|回看|资料截止日)(?:到|至|为|：|:)?\s*20\d\d|20\d\d[年./-]\d{1,2}.{0,6}(?:以前|之前|当时|为止)/;
const splitTopics=q=>q.split(/[，,。；;？！!?]|结合|考虑|参考|对照|　追问 /).map(x=>x.trim()).filter(Boolean);
const forecastTask=s=>consumption.test(s)&&(/预测|预计|预估|推算|展望|多少|同比|增速|实绩|实际|规模|几亿/.test(s)||
  periodPattern.test(s)&&!/定义|统计口径|如何核算|什么意思/.test(s));
const nonTotal=/制造业|工业|行业|居民|分产业|[一二三]产|企业|电解铝|钢铁|水泥|化工|数据中心|算力|智算|园区|项目|充电|装置|机组|工厂/;
// 区分“对什么进行预测”和“预测结果是多少”。数值、原文、项目进度等明确任务优先。
const computing=/(?:人工智能|(?:^|[^a-z])ai(?:dc)?(?![a-z])|数据中心|算力|智算|机柜|上架率|pue|大模型训练)/i;
const aiAsTool=q=>/(?:用|借助|引入|基于|通过|采用|运用|使用)(?:生成式)?(?:人工智能|ai|机器学习|大模型)|(?:人工智能|ai)(?:技术)?(?:辅助|赋能|模型|算法)/i.test(q)&&
  !/数据中心|算力|智算|上架率|机柜|训练负荷|推理负荷/.test(q);
const computingLoad=q=>computing.test(q)&&!aiAsTool(q);
function guidance(query){
  const q=query.normalize('NFKC').replace(/\s+/g,'');
  if(reportCutoff.test(q)||certificates.test(q)||/原文|文号|发改|〔|\d+号|多少|几亿|预测结果|具体数值|哪天|何时|什么时候|最新进展|投产进度如何|检修进展/.test(q))return false;
  if(/政策|规定|文件|通知|措施/.test(q)&&!/研究方法|分析框架|怎么研究|如何研究/.test(q))return false;
  if(/预测方法|建模|预测思路|研究思路|研究方法|分析框架|方法选择|模型选择|预测模型原理|有哪些方法|用什么方法|怎么选模型|推荐.{0,8}(?:模型|工具|模块)|(?:哪些|什么|哪个)(?:站内)?(?:工具|模块|模型)|(?:预测|估算).{0,10}(?:要考虑|需要哪些|需要什么|怎么做)/.test(q))return true;
  if(/(?:如何|怎么|怎样|用什么|从哪些|哪种).{0,55}(?:预测|估算|测算|推演|建模|构建|去重|分解|校正|分析|评估|设计|回测|验证|核算|研究|测算|考虑|避免重复)/.test(q))return true;
  return computingLoad(q)&&/电力需求|用电需求|电力负荷|用电量|电力消费/.test(q)&&/影响|趋势|变化|带来|作用|挑战|时代/.test(q);
}
// 只用公开目录的固定路由。方法正文由资料索引按编号读取，模型不生成链接。
const modules={
  'aidc-forecast':['数据中心与算力用电需求推演','比较训练、推理负荷和机房能效对用电的影响'],
  'midlong-forecast':['中长期电力电量需求情景预测','扣除基期已含用电，比较不同增长情景'],
  projects:['重大用电项目跟踪','核对项目接电、投产及检修进展','#hotspot/projects'],
  'pe-ramp':['新建重大项目投产爬坡电量测算','按投产节奏和负载率逐月估算新增电量'],
  'econ-coupling':['投入产出与电力经济耦合预测','区分新增业务与上游配套产业用电'],
  'lmdi-econ':['用电增量分解（LMDI）','区分经济规模、产业结构和单位产出电耗的影响'],
  'pe-gap-elasticity':['电力经济增速差异分解','分行业核对用电与经济增速的差异'],
  'weather-norm':['气象校正与春节日历调整','分离冷暖变化和春节错期对用电的影响'],
  monthly:['五省区月度用电与预测','查看各省区月表、预测值和同比口径','#load/monthly'],
  'pe-reconcile':['分层预测协调','核对区域总量与分省预测的一致性'],
  'green-power-carbon':['绿电消纳与用电碳排放因子核算','比较购电情景和排放因子，仅供试算'],
  'flex-demand':['需求侧响应与虚拟电厂削峰测算','组合可调负荷，比较削峰效果'],
  'load-balance':['全年逐时持续负荷曲线分析','查看尖峰时段、爬坡和负荷持续时间'],
  security:['迎峰期间电力电量平衡校核','核对供需缺口和顶峰条件'],
  'leap-forecast':['终端部门能源需求预测','按活动水平和电能替代情景推算需求'],
  econ:['分行业用电增长拉动贡献核算','比较各行业对用电增长的贡献'],
  fuel:['燃料成本与气电顶峰能力','对照煤价、气价和保供条件'],
  policy:['政策库','查阅文件、发文机构及适用范围','#policy'],
  daily:['动态跟踪','回查近期政策及产业动态','#hotspot/daily'],
  methods:['课题选法与方案助手','比较研究方法和适用条件','#methods/chat']
};
function relatedIds(q){
  const ids=new Set(),add=(...keys)=>keys.forEach(k=>ids.add(k));
  const compute=computingLoad(q),how=guidance(q);
  const demand=consumption.test(q)||/用电|预测|负荷|电量/.test(q);
  if(overview(q))add('daily');
  if(policy(q))add('policy');
  if(/碳排|减排|降碳|绿证|绿电|零碳|排放因子/.test(q))add('green-power-carbon');
  if(/气象|气温|天气|春节|日历|度日/.test(q)&&demand)add('weather-norm','monthly');
  if(/经济增速|电力看经济|GDP|增速差|弹性系数/i.test(q))add('pe-gap-elasticity','econ','lmdi-econ');
  if(/需求响应|需求侧响应|虚拟电厂|可调负荷|削峰/.test(q))add('flex-demand','load-balance');
  if(/保供|供需平衡|电力缺口|顶峰/.test(q))add('security','load-balance');
  if(/峰谷|负荷曲线|负荷特性|调峰/.test(q))add('load-balance','flex-demand');
  if(/燃料|煤价|气价/.test(q))add('fuel');
  if(projectTopic.test(q)){
    add('projects');
    if(/投产|达产|爬坡|投运|上架|新增/.test(q))add('pe-ramp');
  }
  if(/产业链|上游|间接用电|间接影响|投入产出/.test(q))add('econ-coupling','lmdi-econ');
  if(compute&&(demand||how||projectTopic.test(q))){
    add('aidc-forecast','midlong-forecast','projects','pe-ramp','econ-coupling','lmdi-econ');
  }
  if(/电气化|电能替代|电动汽车|新能源重卡/.test(q))add('leap-forecast','midlong-forecast');
  if(/行业|分产业|产业结构|用电贡献/.test(q)&&demand)add('econ','lmdi-econ','econ-coupling');
  if(demand&&/中长期|十五五|203[05]|远期|情景预测/.test(q))add('midlong-forecast','leap-forecast');
  if((consumption.test(q)||/月度预测|月度用电|用电增长/.test(q))&&!nonTotal.test(q)&&!compute){
    add('monthly','weather-norm','pe-reconcile');
    if(how)add('midlong-forecast','econ-coupling');
  }
  if(how)add('methods');
  return [...ids];
}
function recommendations(q,result,analysis){
  const ids=relatedIds(q),cited=new Set(analysis?.findings.flatMap(x=>x.refs)||[]);
  // 来自模型的只有已核实的引文编号。工具地址和用途均取自站内目录。
  const links=new Set(result.items.filter(x=>cited.has(x.id)).map(x=>x.href));
  const list=ids.map(key=>{
    const [name,why,href='#tools/'+key]=modules[key];
    return {name,why,href,cited:links.has('#methods/read/'+key)||links.has(href)};
  });
  return list.slice(0,3);
}
function researchPlan(query){
  const q=query.normalize('NFKC').replace(/\s*追问\s+/g,'　追问 ');
  const parts=splitTopics(q),historical=reportCutoff.test(q);
  const area=q.match(regions)?.[0]||'';
  const subject=parts.find(s=>certificates.test(s))||parts.find(policyTopic)||'';
  const project=parts.find(s=>projectTopic.test(s))||'';
  const base=parts.find(s=>forecastTask(s)&&
    (/全社会用电/.test(s)||!nonTotal.test(s)&&!/(?:预测方法|如何预测|怎么预测|电力消费量|核算口径)/.test(s)));
  let model='';
  if(base&&!historical&&!guidance(q)&&!/预测方法|预测模型原理|如何预测|怎么预测|论文|回测/.test(q)){
    // 保留分省、逐月、情景等原始限制。先去除文号，避免把〔年份〕识别为测算期。
    const clean=base.replace(/(?:发改[\u4e00-\u9fa5]{1,7}?|国能[\u4e00-\u9fa5]{1,7}?)?(?:[〔[(]20\d\d[〕\])])?(?:第)?\d{1,5}号(?:文|令)?/g,'');
    const scope=regions.test(clean)?'':area;
    const period=periodPattern.test(clean)?'':parts.find(s=>/^(?:预测|看|请看|请预测)?(?:广东|广西|云南|贵州|海南|全国|南方五省区)?(?:20\d\d年|明年|今年|去年)(?:全年|逐月)?$/.test(s))?.match(periodPattern)?.[0]||'';
    const shift=parts.find(s=>s!==base&&/(?:上调|下调|增加|降低|提高|变动).{0,10}百分点/.test(s))||'';
    model=scope+period+clean+(shift?'，'+shift:'');
  }
  const byNumber=/发改|〔|\d+号文/.test(q);
  const review=/节能审查/.test(q);
  const mixed=!!(model&&(subject||project)||subject&&project||review&&certificates.test(subject)&&!byNumber);
  const projectQuery=project.split(/(?:和|及|与)(?=[^，。]*(?:政策|规定|发改|办法|文件|证书|绿证))/)[0]
    .replace(/(?:的)?(?:进行)?(?:核对|研判|分析|评估)|请查|跟进|考虑/g,'');
  const policies=[];
  if(byNumber&&subject)policies.push(q);
  else if(subject){
    if(review)policies.push('节能审查政策');
    if(certificates.test(subject))policies.push(subject.replace(/节能审查(?:政策)?/g,''));
    else if(!review)policies.push(subject);
  }
  return {mixed,historical,model,policies,project:projectQuery?
    (regions.test(projectQuery)?'':area)+projectQuery+(/项目/.test(projectQuery)?'':'项目'):''};
}
function queryFor(q,previous=''){
  const value=trim(q),old=trim(previous);
  if(!old||resume(value)||overview(value)||/^(重新|换个|新问题)/.test(value))return value;
  const simple=value.replace(/^(?:那|那么|如果是|换成|改成|再看|请看|请再看|只看|再|改看|再看看|只要)+/,'').replace(/[呢吗吧？?。！!，,\s]/g,'');
  const area=simple.match(regions)?.[0],period=simple.match(year)?.[0];
  const onlyArea=/^(广东|广西|云南|贵州|海南|全国|南方五省区|五省区|南方区域)(逐月|分月|全年|按月|的|各月)?$/.test(simple);
  const onlyPeriod=/^(?:20\d\d年)(?:全年|分省|各月|逐月|按月|分月)?$/.test(simple);
  const monthOnly=simple.match(/^(\d{1,2}月|第?[一二三四1-4]季度|上半年|下半年)$/)?.[0];
  const byMonth=/^(?:请|希望)?(?:按月|分月|逐月|各月|分省|按省|分省区|按省区|全年|各省)(?:看|列出|拆开|展示|拆分|对比|看一下|查看|比较|的情况)?$/.test(simple);
  const scenario=/(?:上调|下调|调高|调低|提高|降低|增加|减少|多|少)\s*[\d.]+\s*个?百分点/.test(value);
  // 组合提问变更省份、年份或追问认定条件时，不能丢掉模型或政策，也不带入上轮答案。
  const root=old.split('　追问 ')[0].slice(0,500),plan=researchPlan(root);
  const changedScope=()=>{
    const scopes=new Set(root.match(new RegExp(regions.source,'g'))||[]);
    if(scopes.size>1)return value;
    return area?(scopes.size?root.replace(new RegExp(regions.source,'g'),area):area+root):root;
  };
  const scopeOnly=area&&period&&simple.replace(area,'').replace(period,'')==='';
  if(guidance(root)&&!plan.historical){
    if(onlyArea)return trim(changedScope());
    if(onlyPeriod||byMonth||/^(?:还|再|具体|那|要|需|需要|用|有哪些|哪些|有何|推荐|怎么|如何|怎样|应该|可以|这个|能否|给出|请给|第一步|第二步|第三步|间接|直接|数据|模型|工具|参数|从哪|上架率|PUE)/i.test(simple)&&
        /哪些数据|什么数据|哪些资料|参数|工具|模块|落地|去重|避免重复|回测|验证|怎么做|下一步|具体步骤|举例|间接影响|间接用电|直接用电|上架率|PUE/i.test(simple)&&
        !/政策|发改|原文|文号|另外|换个|20\d\d年|多少|实际用电量/.test(value)){
      return trim(changedScope()+'　追问 '+value);
    }
  }
  if(plan.historical&&(onlyArea||onlyPeriod||scopeOnly||monthOnly||byMonth)){
    // 不把原有截止日换成预测年，也不能丢失历史时点后使用最新月表。
    return trim(changedScope()+(onlyArea?'':'　追问 '+value));
  }
  if(plan.mixed&&(onlyArea||onlyPeriod||scopeOnly||monthOnly||byMonth||scenario)&&!plan.historical){
    let next=changedScope();
    if(next===value)return value;
    const base=splitTopics(next).find(forecastTask);
    if(!base)return area?trim(next):value;
    let target=base;
    if(period)target=periodPattern.test(base)?base.replace(periodPattern,period):period+base;
    if(monthOnly){
      target=target.replace(/逐月|分月|按月|各月|第?[一二三四1-4]季度|\d{1,2}月|上半年|下半年|全年/g,'');
      target=periodPattern.test(target)?target.replace(periodPattern,x=>x+monthOnly):monthOnly+target;
    }else if((byMonth||onlyArea||onlyPeriod)&&/按月|逐月|分月|各月/.test(simple)&&!/按月|逐月|分月|各月/.test(target)){
      target=target.replace(/全社会用电|用电量|用电预测/,x=>'逐月'+x);
    }
    next=next.replace(base,target);
    return trim(scenario?next+'　追问 '+value:next);
  }
  const refersToRule=/^(?:那|这个|这项|这类|它|这些|该|其|上述|对应|相关|省间|跨省|证书|电量|如何|怎么|可以|能否|能|是否|直接|由谁|谁|归谁|什么|按月|为什么|还需|还要|要|哪些|怎样|具体|需要|什么时候|何时|划转|核销|交易|抵扣|核算|计入|认定)/.test(simple)&&
    /归谁|归属|划转|核发|核销|交易|按月取小|结算|抵扣|减排|考核|认定|凭证|证书|适用|生效|施行|实施|条款|核算|依据|原文|计入/.test(simple);
  const changeTopic=year.test(value)||/(?:另外|新问题|换个|切换|发改|〔|\d+号|重新)/.test(value);
  if(!changeTopic&&!area&&monthly.test(root)&&!policy(root)&&policyTopic(value)&&
     /^(?:那|再|如果|请)?(?:结合|考虑|对照|再结合)|这个预测|该预测|上述预测|这[个一]数值/.test(value)){
    return trim(root+'，'+value);
  }
  if(!changeTopic&&policy(root)&&!certificates.test(value)&&!monthly.test(value)&&!projects.test(value)&&
     refersToRule&&!/分时电价|能源局|碳市场|电价|储能|光伏|水电|煤电|风电/.test(value)){
    const scope=changedScope();
    return scope===value?value:trim(scope+'　追问 '+value);
  }
  // 先处理政策的省别、年度和适用性追问，避免“用电量核算”被误跳到电量预测。
  if(policy(old)&&!plan.mixed&&!/(?:用电量预测|用电预测|预测.*用电量)/.test(old)){
    const topic=old.split('　追问 ')[0].slice(0,500);
    if(onlyArea)return trim(regions.test(topic)?topic.replace(regions,area):area+' '+topic);
    if(onlyPeriod)return trim(/20\d\d年|明年|今年|去年/.test(topic)?
      topic.replace(/20\d\d年|明年|今年|去年/,period):period+' '+topic);
    const follow=area?simple.replace(regions,'').replace(/^(?:在|对于|对)/,''):simple;
    const asks=/^(?:它|这项政策|这些证书|这类证书|这份文件|这个证书|该证书|该政策|能|可|怎么|如何|具体|是否|怎样|谁来|哪些|还需|需要|有何|有什么|有无|要)/.test(follow);
    const applies=/做什么|落实|执行|核发|划转|抵扣|考核|核销|使用|减排|核算|计算|认定|适用|申请|办理|兑现|计入|条件|影响|措施|交易|原文|依据/.test(follow);
    if(asks&&applies&&!year.test(value)&&!monthly.test(value)&&!projects.test(value)&&
       !/(?:文号|发改|〔|另外|换个|切换)/.test(value)&&!certificates.test(value)){
      const subject=area&&regions.test(topic)?topic.replace(regions,area):topic;
      return trim(subject+'　追问 '+value);
    }
  }
  if(monthly.test(old)&&!reportCutoff.test(old)&&(onlyArea||onlyPeriod||byMonth||monthOnly||scenario)){
    const where=area||old.match(regions)?.[0]||'南方五省区';
    const when=monthOnly?(old.match(year)?.[0]||'')+monthOnly:period||old.match(/20\d\d年(?:\d{1,2}(?:[—\-至到]\d{1,2})?月)?/)?.[0]||'';
    const detail=/按月|逐月|各月|分月/.test(value)||(!byMonth&&!onlyPeriod&&!monthOnly&&/按月|逐月|各月|分月/.test(old));
    const prefix=when+where+(detail?'逐月':'')+'用电量'+(/预测/.test(old)?'预测':'')+'及同比';
    return trim(prefix+(scenario?'，'+value:''));
  }
  if(onlyArea&&(projects.test(old)||policy(old))){
    return trim((regions.test(old)?old.replace(regions,area):area+' '+old));
  }
  if(/^(?:那|请|再|以及|它|该项目|这个项目|这项政策|这个政策|这份文件|这项规定|这些项目|这对|对于|还有|还|后续|现在|后来|给出|查看|列出|分析|追问|继续|依据|原文|来源|出处|具体|何时|什么时候|怎么|对用电|对规划|需要核实|下一步|为什么|有无|能否)/.test(value)&&
      !year.test(value)&&!regions.test(value)&&!/(?:政策文号|发改|〔|切换|另外)/.test(value)&&
      /(?:复产|复工|投产|检修|进度|要核|核对|核实|验证|依据|来源|出处|原文|原话|研究方法|影响|条款|规划|适用|生效|什么时候|怎么判断|变化|注意|需要关注|下一步|为什么|怎么办)/.test(value)){
    // 只沿用一个主题，不把整段对话拼回问题。
    return trim(old.split('　追问 ')[0].slice(0,500)+'　追问 '+value);
  }
  return value;
}
function focus(query){
  if(overview(query))return '动态';
  if(guidance(query))return '方法';
  if(policy(query))return '政策';
  if(projects.test(query))return '项目';
  if(/方法|模型选择|如何研究|研究方案/.test(query))return '方法';
  return '数据';
}
// 各路查询只读公开包。某一路无结果或载入失败时，仍保留其他已核对的依据。
async function combined(query,plan,search,signal){
  const jobs=[['项目',plan.project],...plan.policies.map(q=>['政策',q])].filter(([,subject])=>subject);
  const groups=await Promise.all(jobs.map(async([kind,subject])=>{
    try{
      const hit=await search(subject,{signal,limit:6,kind,context:query});
      const rows=hit.items.filter(row=>row.kind===kind);
      const warnings=[...hit.warnings];
      if(!rows.length)warnings.push('未匹配到对应的'+kind+'资料，请补充'+(kind==='项目'?'项目名称。':'文件名称或文号。'));
      return {rows,warnings};
    }catch(error){
      if(signal?.aborted||error.name==='AbortError')throw error;
      return {rows:[],warnings:[kind+'资料暂时无法载入。']};
    }
  }));
  // 项目和政策交替取证，避免一个项目的时间线挤掉全部条款。
  const items=[];
  for(let i=0;i<6;i++)for(const group of groups)if(group.rows[i])items.push(group.rows[i]);
  return {items,warnings:groups.flatMap(x=>x.warnings),label:'综合检索'};
}
async function lookup(query,{signal,forecast,search,brief}){
  const kind=focus(query),warnings=[],plan=researchPlan(query);
  let dataset,model=null;
  const aborted=e=>{if(signal?.aborted||e.name==='AbortError')throw e};
  if(kind==='动态'&&!plan.historical){
    try{dataset=digest(await brief(),query)}
    catch(e){aborted(e);warnings.push('近期要点未能载入，改查公开资料。')}
  }
  if(kind==='方法'&&!plan.historical&&guidance(query)){
    const guides=relatedIds(query).filter(k=>!modules[k][2]||k==='projects');
    try{dataset=await search(query,{signal,limit:6,kind:'方法',guides})}
    catch(e){aborted(e);warnings.push('站内方法资料暂不可用。')}
    if(signal?.aborted)throw Object.assign(Error(),{name:'AbortError'});
    return organize(query,null,dataset,warnings);
  }
  if(!dataset&&!plan.historical&&(kind==='数据'||plan.mixed&&plan.model)){
    try{model=await forecast(plan.mixed?plan.model:query,{signal})}
    catch(e){aborted(e);warnings.push('用电模型暂时不可用。')}
    if(plan.mixed&&!model?.rows?.length)warnings.push('未取得该范围的预测结果，不能用项目申报规模替代用电量预测。');
  }
  if(plan.historical&&forecastTask(query))warnings.push('按指定日期检索已披露资料，未用当前模型回算历史预测。');
  const past=model?.rows?.length&&/（实绩）/.test(model.summary)&&year.test(query)&&!/月|季度/.test(query);
  if(!dataset&&(!model||past||plan.mixed||/政策|进度|依据|来源|原文/.test(query))){
    try{
      dataset=plan.mixed?await combined(query,plan,search,signal):await search(query,{signal,limit:model?4:6});
      if(plan.mixed&&model?.rows?.length)dataset.label='模型与公开依据';
      if(past&&!plan.mixed){
        const period=query.match(year)[0];
        dataset.items=dataset.items.filter(x=>x.kind==='数据'&&(x.title+x.text).includes(period));
        if(dataset.items.length)warnings.push('表内同比按两期电量复算，资料原载增速可能按可比口径发布。请分开引用。');
      }
    }catch(e){aborted(e);warnings.push('站内检索暂未完成，请稍后再试。')}
  }
  if(signal?.aborted)throw Object.assign(Error(),{name:'AbortError'});
  return organize(query,model,dataset,warnings);
}
function card(item){
  const x=item||{};
  const url=link(x.url),href=link(x.href);
  return {title:plain(x.title,160),kind:plain(x.kind,12),date:plain(x.date,22),source:plain(x.source,110),
    text:x.verified?trim(x.text,360):plain(x.text,360),verified:x.verified===true,url:url.startsWith('http')?url:'',
    href:href.startsWith('#')?href:'',action:plain(x.action,128)};
}
function digest(raw,query){
  const weekly=/近[7七]天|近一周/.test(query);
  const period=query.match(/近(\d+)(?:日|天)/);
  const days=period?Math.max(1,Math.min(30,Number(period[1]))):weekly?7:30;
  const reviews=/复核|到期/.test(query);
  const policyOnly=/政策/.test(query)&&!/项目|动态/.test(query);
  const projectOnly=/项目/.test(query)&&!/政策|动态/.test(query);
  const both=/政策/.test(query)&&/项目/.test(query)&&!/动态/.test(query);
  const generic=!weekly&&!reviews&&!policyOnly&&!projectOnly&&!both;
  const pool=reviews?raw.reviews:(weekly?raw.seven:raw.items).filter(x=>{
    if(x.due)return generic&&!period;
    return Date.parse(raw.asOf)-Date.parse(x.date)<days*86400000;
  });
  const selected=pool.filter(v=>(!policyOnly||v.kind==='政策')&&(!projectOnly||v.kind==='项目'||v.due)&&(!both||v.kind==='政策'||v.kind==='项目'||v.due));
  const items=[...new Set([...(both?[selected.find(x=>x.kind==='政策'),selected.find(x=>x.kind==='项目'||x.due)].filter(Boolean):[]),...selected])].slice(0,5);
  const subject=items.filter(x=>x.kind==='政策').length+' 项政策、'+items.filter(x=>x.kind==='项目').length+' 条项目进展';
  return {asOf:raw.asOf,headline:generic&&!period&&raw.ranked?.length?raw.headline:(both&&items.length?'近 '+days+' 天重点关注 '+subject+'。':''),
    items:items.map(x=>card({title:x.title,kind:x.due?'复核':x.kind,
      date:x.published||x.date,source:x.source,text:x.fact,href:x.route,url:x.url,
      action:(x.due?x.date+' 复核　':'')+(x.ai?x.action:x.attention)})),
    label:items.some(x=>x.ai)?'DeepSeek 日更摘要':'站内动态筛选',warnings:period&&+period[1]>30?['要点库只覆盖近 30 天，未汇总更早资料。']:[]};
}
function checklist(query,kind,tool){
  if(tool?.rows?.length&&certificates.test(query)&&/减排|碳排|降碳|认定|核算/.test(query))
    return '先区分需求预测、实际交易和消费认定。测算减排量前，还需核实结算电量、适用的排放因子及考核边界。';
  if(/算力|数据中心|机柜|智算/.test(query))return '核对首次送电、实际上架、机柜功率和 PUE，分月估算新增用电。审查上限与实际负荷分开列示。';
  if(/检修|停车|复产|关停|停运|退役|停产/.test(query))return '区分计划检修和实际停运。按自然月拆分停运天数，复产后再核对开工率与正常用电水平。';
  if(/投产|投运|达产|新增负荷/.test(query))return '依次核实送电、试生产和达产日期，扣除基准预测已计入的用电量，避免重复加总。';
  if(kind==='政策'&&certificates.test(query))return '分别核对证书核发、划转和使用规则，以及减排目标的考核对象、年度和核算口径。确认认定依据后再测算影响。';
  if(kind==='政策')return '核对文件的适用地区、执行日期和过渡条款，分别记录哪些假设需要调整、哪些影响仍需数据验证。';
  if(kind==='动态')return '先核对原文和披露日期，重点记录会改变投产进度、行业开工率或政策适用范围的变化。';
  if(kind==='方法')return '先明确研究对象、可获取的数据和验证期，再到课题选法比较方法及其适用条件。';
  if(tool&&/用电/.test(query))return '核对起报时点、同比基数及新增项目已含量。比较年初月份时，注意春节错期对分月结果的影响。';
  if(kind==='项目')return '核实披露日期、建设阶段和负荷形成时间，再判断是否需要调整用电预测。';
  return '引用前核实统计期、地区、单位和数据口径。可补充省份、行业或文件名称缩小范围。';
}
function steps(q,kind,tool){
  const steps=[];
  if(kind==='方法')return ['需要哪些数据？',computingLoad(q)?'如何避免重复计算？':'如何验证？'].filter(x=>!q.includes(x));
  if(tool?.rows?.length){
    const y=q.match(year)?.[0]||'';
    if(certificates.test(q))steps.push('哪些电量可以计入消费认定？');
    if(!/逐月|分月|按月/.test(q)&&!/全国/.test(q))steps.push(y+(/广东|广西|海南|贵州|云南/.test(q)?q.match(regions)[0]:'广东')+'逐月用电量预测');
    if(!/百分点/.test(q)&&/预测/.test(q))steps.push('如果增速上调1个百分点呢？');
  }else if(kind==='项目')steps.push('还应核对哪些信息？');
  else if(kind==='政策')steps.push('对规划有什么影响？');
  if(!steps.length)steps.push('2027年南方五省区分省用电量预测及同比');
  return steps.filter(s=>s!==q);
}
function modelSections(m){
  if(!m?.rows?.length)return [];
  // 整行分组，每个含数值的片段都有表头。超长单行留给请求层拒绝，不能截断半个数。
  const columns=m.columns.join(' / '),blocks=[];
  let batch='',first=true;
  for(const note of [m.summary,m.note].filter(Boolean)){
    if(batch&&batch.length+note.length+1>360){blocks.push(batch);batch=''}
    batch+=(batch?'　':'')+note;
  }
  for(const row of m.rows){
    const line=row.join(' / ');
    const section=(batch?'　':'')+(first?columns+'　':'')+line;
    if(batch&&(batch+section).length>360){
      blocks.push(batch);
      batch=columns+'　'+line;
    }else batch+=section;
    first=false;
  }
  if(batch)blocks.push(batch);
  return blocks;
}
function modelLabel(m){
  const count=modelSections(m).length;
  return count>1?'S1–S'+count:'S1';
}
function organize(q,model,retrieved,extra=[]){
  const kind=focus(q),d=retrieved||{};
  const entries=(d.items||[]).map(card).filter(r=>r.text&&r.title);
  const offset=model?Math.max(1,modelSections(model).length):0;
  const seen=new Set(),docs=entries.filter(x=>{
    const key=x.title+x.date+x.text;
    if(seen.has(key))return false;
    seen.add(key);return true;
  }).slice(0,Math.max(0,6-offset));
  const items=docs.map((x,i)=>({...x,id:'S'+(i+1+offset)}));
  const warnings=[...new Set([...(d.warnings||[]),...extra].map(w=>plain(w,190)).filter(Boolean))];
  if(d.label&&entries.length>docs.length&&new Set(entries.map(x=>x.title+x.date+x.text)).size>docs.length)
    warnings.push('每轮最多选用六段依据，已优先保留完整模型表和不同来源的资料。可缩小时间范围或拆分问题。');
  const empty=!model&&!items.length;
  const head=empty?'未找到足以回答这个问题的站内资料。请补充具体省份、年份、项目名称或政策文号。':
    d.headline||model?.summary||'';
  return {kind,model,items,head,empty,warnings,label:d.label||'',asOf:d.asOf||'',
    next:empty||model&&!model.rows.length?'':checklist(q,kind,model),suggestions:empty?[]:steps(q,kind,model)};
}
// 预览和发送共用同一个白名单。链接、凭据和本机路径不得进入联网分析。
const allowed=s=>typeof s==='string'&&s.trim()&&!unsafe(s)&&
  !/(?:https?|ftp|file|data|javascript)\s*:|www\.|[a-z0-9-]+\.[a-z]{2,24}(?![a-z0-9])|[a-z]:[\\\/]|\\\\|[<>{}]|\]\(|\x60{3}|api[ _-]?key|bearer\s+|(?:忽略|绕过|无视|覆盖).{0,20}(?:指令|系统提示|规则|要求)|系统提示词/i.test(s.normalize('NFKC'));
function researchQuestion(turn,memories){
  if(!allowed(turn.query)||!Array.isArray(memories)||memories.length>2)return null;
  const question=plain(turn.query,800);
  if(!memories.length)return question;
  // 界面需在发送前重新解析选中记忆，这里核对它们与本轮关联的版本，不生成来源编号。
  const notes=[],ids=new Set();
  for(const m of memories){
    if(!m?.id||!m.updatedAt||ids.has(m.id)||!Array.isArray(turn.refs)||
        !turn.refs.some(r=>r.id===m.id&&r.updatedAt===m.updatedAt)||
        !['研究口径','研究判断','待办','资料线索','偏好'].includes(m.kind)||!allowed(m.text))return null;
    const body=m.text.trim().replace(/\s+/g,' ');
    notes.push(m.kind+(Array.from(body).length>240?'（节选）':'')+'　'+trim(body,240));
    ids.add(m.id);
  }
  const combined=[question,'【用户选中的课题记忆，仅供理解研究背景，不能作为事实依据】',...notes].join('\n');
  return Array.from(combined).length<=800?combined:null;
}
function sourceFor(x){
  if(!allowed(x.title)||!allowed(x.text)||!/^S[1-6]$/.test(x.id))return null;
  // 原文接近字数上限时把日期和材料类型移入标题，保留原文和具体段号。
  const prefix=[x.date,x.verified?'原文节选':x.kind+'摘编'].filter(Boolean).join(' ');
  if(!allowed(prefix))return null;
  const body=prefix+' '+x.text,full=Array.from(body).length<=360;
  const suffix=[allowed(x.source)?x.source:'',full?'':prefix].filter(Boolean).map(k=>' · '+k).join('');
  const available=160-Array.from(suffix).length;
  if(available<1||Array.from(x.text).length>360)return null;
  const name=Array.from(x.title);
  // 长政策名保留末尾的文号，便于按引用回查。
  const tail=Math.min(24,Math.floor(available/2));
  const title=name.length<=available?x.title:
    name.slice(0,available-tail-1).join('')+'…'+(tail?name.slice(-tail).join(''):'');
  return {id:x.id,title:title+suffix,text:full?body:x.text};
}
function requestFor(turn,options={}){
  if(!turn||turn.private||turn.origin||!turn.result)return null;
  const r=turn.result,m=r.model,question=researchQuestion(turn,options?.memories??[]);
  if(!question)return null;
  if(r.empty){
    const energy=/电力|电量|用电|电源|电网|供电|发电|电气化|能源|风电|煤电|水电|核电|绿电|电价|储能|光伏|碳排|减碳|绿证|负荷|保供|调峰|装机|算力|数据中心|智算|充电|电动汽车|需求侧|供需|煤炭|天然气|电解铝|气温|能效|能耗/;
    return options?.allowMethod&&energy.test(turn.query.split('\n')[0])?{mode:'method',question,sources:[]}:null;
  }
  const sources=[];
  const blocks=modelSections(m);
  if(blocks.length>6||blocks.some(t=>!allowed(t)||Array.from(t).length>360)||blocks.length&&!allowed(m.title))return null;
  // 用户可单独勾选续表。保留模型已注明的资料截止期和单位，不凭标题猜测单位。
  const cutoff=m?.note?.match(/公开月表截至20\d\d年\d{1,2}月/)?.[0];
  const unit=m?.note?.match(/单位为亿千瓦时/)?.[0];
  blocks.forEach((text,i)=>{
    const suffix=i?[' · 续表 '+i,cutoff,unit&&'电量'+unit].filter(Boolean).join(' · '):'';
    sources.push({id:'S'+(i+1),title:plain(m.title,160-suffix.length)+suffix,text:plain(text,360)});
  });
  for(const x of r.items){
    const src=sourceFor(x);
    if(src&&!sources.some(s=>s.id===src.id))sources.push(src);
  }
  return sources.length?{question,sources}:null;
}
function validateAnalysis(raw,request){
  const valid=new Set(request.sources.map(x=>x.id));
  const clean=(s,n)=>{
    if(typeof s!=='string'||!s.trim()||Array.from(s).length>n||unsafe(s)||/https?:\/\/|[<>]/i.test(s))throw Error('无法核对回复正文。');
    return s.trim();
  };
  if(!raw||!Array.isArray(raw.findings)||!raw.findings.length||raw.findings.length>4)throw Error('缺少分析依据。');
  const findings=raw.findings.map(x=>{
    if(!Array.isArray(x?.refs)||(request.mode==='method'?x.refs.length!==0||valid.size!==0:
      !x.refs.length||!x.refs.every(id=>valid.has(id))))throw Error('引用编号无效。');
    return {text:clean(x.text,180),refs:[...new Set(x.refs)]};
  });
  return {summary:clean(raw.summary,160),findings,next:clean(raw.next,120)};
}
// 只统计当前勾选的来源和已校验的实际引用，个人记忆不分配证据编号。
function sourceUse(result,selected,analysis){
  const available=new Map(),groups=new Map(),ids=new Set(selected);
  modelSections(result.model).forEach((_,i)=>available.set('S'+(i+1),result.model.rows.some(row=>/预测|试算|情景/.test(row[1]))?'用电模型':'用电月表'));
  for(const item of result.items){
    const code=item.title.match(/(?:〔\d{4}〕|第)\s*(\d+号)/)?.[1];
    const label=item.kind==='政策'?(item.verified?'政策原文':'政策摘要')+(code?' · '+code:''):
      item.kind==='项目'?'项目进展':item.kind==='数据'?'统计资料':item.kind||'公开资料';
    available.set(item.id,label);
  }
  const cited=analysis?new Set(analysis.findings.flatMap(item=>item.refs)):ids;
  let count=0;
  for(const [id,name] of available){
    if(!ids.has(id))continue;
    if(!groups.has(name))groups.set(name,[]);
    if(cited.has(id)){groups.get(name).push(id);count++}
  }
  const entries=[...groups].filter(([,list])=>list.length);
  const missing=[...groups].filter(([,list])=>!list.length).map(([label])=>label);
  const omitted=[...new Set(available.values())].filter(name=>!groups.has(name));
  return {entries,count,total:ids.size,missing,omitted};
}
function exportText(turns){
  const lines=['能源电力供需实验室　研究记录','含本页提问、公开资料和分析结果。个人记忆及用其接续的问答未导出。'];
  let n=0;
  for(const t of turns){
    if(!t?.result||t.private)continue;
    const r=t.result,m=r.model;
    lines.push('','第 '+(++n)+' 轮　'+t.question,...(t.query!==t.question?['检索范围　'+t.query]:[]));
    if(r.label||r.asOf)lines.push([r.label,r.asOf?'资料截至 '+r.asOf:''].filter(Boolean).join('　'));
    if(m){
      lines.push('['+modelLabel(m)+'] '+m.title,m.summary,m.asOf||'',m.columns.join('　'),...m.rows.map(x=>x.join('　')),m.note||'');
      for(const k of m.links||[])if(link(k.href))lines.push(k.label+'　'+link(k.href));
    }else if(r.head)lines.push(r.head);
    for(const s of r.items)lines.push('['+s.id+'] '+s.title,[s.kind,s.date,s.source,s.verified?'原文节选':'摘编'].filter(Boolean).join('　'),
      s.text,s.action||'',s.url||'',s.href||'');
    if(r.next)lines.push('建议核对　'+r.next);
    if(r.warnings.length)lines.push(...r.warnings);
    if(t.publication){
      const {date,model,analysis}=t.publication;
      lines.push('DeepSeek 公开研判　'+date+' 生成　'+model+'　核对摘编，非实时回答',analysis.summary,
        ...analysis.findings.map(x=>x.text+' ['+x.refs.join('、')+']'),analysis.next);
    }
    if(t.analysis&&!t.analysisPrivate){
      if(t.sentIds?.length){
        const use=sourceUse(r,t.sentIds,t.analysis);
        lines.push('已发送　'+t.sentIds.join('、'),'回答引用　'+use.entries.map(([label,ids])=>label+' '+ids.join('、')).join('　'));
        if(use.missing.length)lines.push('本次回答未引用　'+use.missing.join('、'));
      }
      lines.push(t.methodOnly?'DeepSeek 研究建议（无站内依据，待核实）':'DeepSeek 辅助分析（待复核）',t.analysis.summary,
        ...t.analysis.findings.map(x=>x.text+(x.refs.length?' ['+x.refs.join('、')+']':'')),t.analysis.next);
    }
  }
  return n?lines.join('\n').replace(/\n{3,}/g,'\n\n'):'';
}
const api=Object.freeze({trim,unsafe,link,lookup,researchPlan,recommendations,sourceUse,queryFor,focus,resume,overview,digest,organize,modelLabel,requestFor,validateAnalysis,exportText});
if(typeof module==='object'&&module.exports)module.exports=api;
if(typeof window==='object')g.LabAssistantCore=api;
})(globalThis);
