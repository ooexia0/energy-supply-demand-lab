// 第 98—99 轮。对已有工作台清单逐项核对实际路由的异步正文，不能用导航或外壳长度替代。
// 此处只判定目录、地址、标题、关键内容及错误状态，不填写用户的人工验收记录。
'use strict';

const detail={
  '#load/monthly':['分省与预测方法','data-rfield="region"','data-rfield="method"'],
  '#load/national':['全国预测调整','data-rfield="national"','data-rfield="cnShift"'],
  '#load/tracking':['预测留档','data-fl-act="freeze"','当前方案预览'],
  '#load/sector':['行业分项预测','data-rfield="sector"','分项预测'],
  '#load/industry':['工业指标检验','工业资料与下一可比单月预测','data-ra="archive"'],
  '#load/projects':['项目增量','data-sc-field="includeProjects"','data-sc-action="projectReset"'],
  '#load/climate':['气温敏感性','冷暖变化对次年电量的影响','最近一期用电同比增量'],
  '#load/cities':['城市权重','data-rfield="city"','多城气温对次年用电预测的影响'],
  '#load/compare':['典型日比较','data-tab="compare"','data-do="csv"'],
  '#load/match':['风光消纳与电量流向','data-tab="effect"','data-tab="flow"'],
  '#load/updates':['月表补录','data-rfile','data-ra="template"'],
  '#load/scenarios':['方案管理和研究包','data-sc-action="copy"','data-study-dock','data-study-result'],
  '#load/tracking/execution':['协议执行复盘','data-ex-form','data-ex="basis"'],
  '#tools/midlong-forecast/CSG':['五省区合计','data-ml-reg="CSG"','南方五省区合计（粤桂滇黔琼）'],
  '#tools/forecast':['月度滚动预测','id="b6-st-upgraded"','data-export-st','data-bt-export'],
  '#tools/model-ensemble':['多模型权重','id="b7-me-import"','id="b7-me-wc"'],
  '#tools/weather-norm':['气象与日历修正','data-cdd','data-excl','data-export-csv'],
  '#tools/load-balance':['持续负荷曲线','data-grid','data-curve-file'],
  '#tools/flex-demand':['逐时需求响应','data-fx','id="b7-fd-reset"'],
  '#tools/fuel':['气价与供气成本','data-fuel-cost','data-month','data-fs-results'],
  '#tools/security':['迎峰平衡','id="b6-sec-upgraded"','id="solar-preset"','data-limit-reset'],
  '#tools/pe-gap-elasticity':['电力经济差异','id="ar-region"','id="ar-year"'],
  '#tools/econ':['行业贡献','data-region="gd"','data-period','data-detail'],
  '#tools/pe-prosperity':['历史景气与扩散指标','id="b8-month"','id="b8-pd-csv"'],
  '#tools/pe-did':['事件前后共同月份','id="b8-did-reg"','id="b8-match-csv"'],
  '#tools/forecast/gd':['固定起报日回测','data-replay-lead','data-export-replay'],
  '#tools/fuel/peak':['逐时供气条件','data-fs-hour','data-fs-results'],
  '#tools/flex-demand/compare':['典型日资源组合','id="b7-fd-sync"','id="b7-fd-push"'],
  '#tools/green-power-carbon/compare':['采购与排放情景','id="b7-gp-csv"','id="b7-gp-co2"'],
  '#tools/pe-prosperity/compare':['景气样本核查',/id="b8-pd-(?:demo|csv)"/,'data-mp-card="pe-prosperity"'],
  '#tools/pe-did/compare':['冲击样本核查',/id="b8-did-(?:demo|csv)"/,'data-mp-card="pe-did"'],
  '#tools/pe-midas-reconcile/compare':['混频参数与结果','id="b8-md-csv"','id="b8-md-m3"'],
  '#hotspot/aidc-power-2026':['算力用电','data-park-export','data-park-months'],
  '#hotspot/hormuz-2026':['燃料成本研判','id="hs-sources"','data-fuel-cost','data-fs-results'],
  '#econ':['分行业与产品监测','data-main-pid','data-prod-grp'],
  '#econ/south':['五省区用电与经济','data-south-study','data-south-csv'],
  '#overview':['首页工作台与简报','id="lr-lookup"','data-brief-print','href="#load/lab/48"'],
  '#data/updates':['资料版本及量价来源','data-du-note','量价来源复核','用电资料进度'],
  '#briefs':['简报及来源','id="b4-issue-sel"','data-brief-sources'],
  '#short-term':['迎峰跟踪专报','data-briefing','data-brief-sources','data-brief-limit'],
  '#trends/CHN-planning':['中国规划研判','中国（全国与南方五省区）','配电网承载分布式新能源能力预期提高80%']
};
const risk={
  inspect:['风险窗口','data-pr-cell'],repair:['措施补强','data-pr-act="spCsv"'],robust:['方案稳健性','data-pr-act="rbCsv"'],
  cost:['保供成本','data-pr-act="costCsv"'],endurance:['连续多日保供','data-pr-act="enCsv"'],
  relief:['跨省方案比较','data-pr-act="rvCsv"'],exchange:['跨省送受电','区内送受与区外交'],
  hydro:['水电量预测','data-pr="waterMethod"'],calibration:['迎峰校准','data-pc-project']
};
for(const [tab,[label,marker]] of Object.entries(risk)){
  detail['#load/risk'+(tab==='inspect'?'':'/'+tab)]=[label,'data-pr-tab="'+tab+'" aria-pressed="true"',marker];
}
const rounds=[
  'data-supply','data-supply','data-hour','data-pairs',
  'data-sf-form','data-sf-form','data-sf-form','data-sf-form',
  'data-pe-select','data-pe-select','data-pe-select','data-sr="fuel"','data-sr-query','data-sr-act="play"',
  'data-lc-form','data-lc-form','data-lc-form','data-gov-rows','data-gov-results','data-gov-preview','data-gov="log-build"',
  'data-q-filter','data-q-filter','data-qty','data-so-form','data-so-form','data-so-form','data-so-form',
  'data-aq-form','data-aq-form','data-aq-form','data-aq-form','data-ind-form','data-ind-form','data-ind-form',
  'data-lt-form','data-lt-form','data-lt-form','data-out-findings','data-out-preview','data-out-form'
];
for(const [i,marker] of rounds.entries())detail['#load/lab/'+(30+i)]=['专题标题、栏目及操作区',marker];
detail['#load/scenarios'].push('data-study-action="save"','data-study-file="check"','data-study-file="restore"');
detail['#load/lab/53'].push('data-qty="tasks"','data-qty="complete"');
detail['#load/lab/68'].push('data-out-action="cross"','data-out-action="cross-csv"');
detail['#load/lab/69'].push('data-out-action="trace"','data-out-action="md"');
detail['#load/lab/70'].push('data-scx="core"','data-scx="full"');
const has=(s,rule)=>typeof rule==='string'?s.includes(rule):rule.test(s);
const stop=/data-module-retry|data-lr-retry|data-views-retry|栏目组件未能载入|未找到本地资料|读取本地资料失败|本地政策正文读取失败|暂时无法读取|未能读取月度基准检验资料|加载[^<>]{0,36}失败|HTTP [45]\d\d|>(?:undefined|NaN|Infinity)</;
const header=['顶部栏目','分组','功能','页内地址','页面标题','目录链接','地址保持','标题一致','正文核对项','正文状态','隔离渲染','需注意','实机交互、文件下载和打印','首页经业务索引定位'];

function index(csv){
  const lines=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(lines.shift()!=='"顶部栏目","功能分组","功能","对应页面","页内地址","用途"')throw Error('功能清单列名已变化');
  const items=new Map();
  for(const line of lines){
    if(!/^"(?:[^"]|"")*"(?:,"(?:[^"]|"")*"){5}$/.test(line))throw Error('功能清单格式错误');
    const [group,part,label,title,hash]=line.slice(1,-1).split('","').map(s=>s.replace(/""/g,'"'));
    if(!label||!title||!Object.hasOwn(detail,hash)||items.has(hash))throw Error('地址重复或缺少核对项 '+hash);
    items.set(hash,{group,part,label,title,hash});
  }
  if(items.size!==91||items.size!==Object.keys(detail).length)throw Error('需逐项覆盖当前全部 91 个地址');
  return items;
}

function examine(item,state,directory){
  const {group,part,label,title,hash}=item;
  const [marker,...needed]=detail[hash];
  const body=state?.content||'';
  const page=(state?.title||'').replace(/ · 能源电力供需研究平台$/,'');
  const linked=directory.includes('href="'+hash+'"');
  const landed=state?.hash===hash;
  const titled=page===(hash==='#overview'?'研究总览':title);
  const problems=[],notes=[];
  if(!body.trim())problems.push('未获得正文');
  else{
    const error=body.match(stop);
    if(error)problems.push('正文异常 '+error[0]);
    if(!needed.every(rule=>has(body,rule)))problems.push('缺少关键内容或控件');
    if(hash.startsWith('#load/lab/')){
      const family=part.replace(/^专题 · /,'');
      const sections=body.split(/<div class="lr-subrow">/).slice(1).map(s=>s.split('</div>')[0]);
      if(!body.includes('<h1>'+title+'</h1>')||!sections.some(s=>s.includes('<span>'+family+'</span>')&&s.includes('href="'+hash+'" aria-current="page"')))
        problems.push('专题标题、所属栏目或当前链接有差异');
      if(hash==='#load/lab/70'&&!body.includes('data-site-check'))problems.push('自检区未挂载');
    }
    if(hash==='#tools/fuel/peak'&&body.includes('data-month='))problems.push('未切换至逐时核对');
    if(hash==='#tools/forecast'&&body.includes('data-export-replay'))problems.push('误进入固定起报');
    if(hash==='#load/tracking'&&body.includes('data-ex-form'))problems.push('误进入协议执行');
    if(hash==='#data/updates'){
      const n=(body.match(/>取数失败</g)||[]).length;
      if(n)notes.push('归档中 '+n+' 项来源取数失败，需另核数据');
    }
    if(body.includes('方法核验中')&&body.includes('使用模拟数据演示方法')){
      const n=body.replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').match(/共同月份\s*\d+\s*个，最近连续可用\s*\d+\s*个月，至少需要连续\s*\d+\s*个月/);
      notes.push((n?n[0]:'样本条件未满足')+'，仅可演示方法');
    }
  }
  const status=!state?'未检查':linked&&landed&&titled&&!problems.length?'通过':'待核';
  return [group,part,label,hash,page,linked?'已列':'缺失',landed?'相符':'待核',titled?'相符':'待核',
    marker,problems.join('、')||'已显示',status,notes.join('、'),'未检查'];
}

function report(items,states,directory){
  const home=states.get('#overview')?.content||'',list=states.get('#load/lab/48')?.content||'';
  const links=Array.from(list.matchAll(/data-lr-hit href="([^"]+)"/g),m=>m[1]);
  const data=Array.from(items.values(),item=>{
    const row=examine(item,states.get(item.hash),directory);
    const linked=home.includes('href="#load/lab/48"')&&links.filter(h=>h===item.hash).length===1;
    row.push(linked?'已列':'待核');
    if(!linked&&row[10]==='通过')row[10]='待核';
    return row;
  });
  const issues=data.filter(r=>r[10]!=='通过');
  const quote=v=>'"'+String(v).replace(/^(\s*[=+\-@])/,"'$1").replace(/"/g,'""')+'"';
  const csv=[header,...data].map(row=>row.map(quote).join(',')).join('\n')+'\n';
  return {data,issues,csv};
}
module.exports={index,examine,report};
