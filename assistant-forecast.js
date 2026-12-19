/* 研究助手的公开用电月表和基准模型。与工具页共用计算函数，独立重建公开台账。
 * 不调用 LabRolling.current，不读取工具会话、记忆正文、研究方案或用户导入的数据。
 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const south=['gd','gx','yn','gz','hn'];
const names={sum:'五省区合计',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南',cn:'全国'};
const files=['monthly','national','climate','cities','industry','sector','project'];
const month=(year,m)=>year+'-'+String(m).padStart(2,'0');
const number=t=>Number(t.slice(-2));
const year=t=>Number(t.slice(0,4));
const format=n=>Number.isFinite(n)?(Math.abs(n)<.005?0:n).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2}):'—';
const sign=n=>Number.isFinite(n)?(n>=.005?'+':'')+format(n):'—';
const percent=n=>Number.isFinite(n)?sign(n)+'%':'—';
const sum=a=>a.reduce((x,y)=>x+y,0);
const dateText=t=>year(t)+'年'+number(t)+'月';
const unit='亿千瓦时';
let cached;
async function read(name,fetcher,signal){
  const path='./data/forecast/'+name;
  if(node&&!fetcher){
    const text=await require('node:fs/promises').readFile(require('node:path').join(__dirname,path),'utf8');
    return name.endsWith('.csv')?text:JSON.parse(text.replace(/^\uFEFF/,''));
  }
  const response=await (fetcher||root.fetch)(path,{mode:'same-origin',credentials:'omit',redirect:'error',cache:'no-store',signal});
  if(!response.ok)throw Error('公开月表读取失败');
  return name.endsWith('.csv')?response.text():response.json();
}
async function load(fetcher,signal){
  if(!node&&(!root.MonthlyRegister||!root.RollingForecast)){
    await root.LabEnsureScripts(['monthly-register.js','rolling-forecast.js']);
  }
  const R=node?require('./monthly-register.js'):root.MonthlyRegister;
  const F=node?require('./rolling-forecast.js'):root.RollingForecast;
  const source={};
  const data=await Promise.all([...files.map(k=>read(k+'-study.json',fetcher,signal)),read('monthly-updates.csv',fetcher,signal)]);
  files.forEach((k,i)=>{source[k]=data[i]});
  const reg=R.load(source,R.decode(data.at(-1),source));
  return {R,F,reg};
}
// 提问只决定地区、时间和增速变化幅度。不把原问题作为资源路径或传给服务端。
const demand=/用电量|电力需求|用电需求|用电预测|用电增速|电量增速|用电同比|用电增长|月度用电|全社会用电|用电实绩|用电情况|月度预测|分月预测|电量预测|预测.{0,10}用电/;
const follow=/呢|改看|改为|换成|如果|假如|调整|增速|提高|降低|上调|下调|百分点|分省|分月|逐月|同比|那|当地|各省|同期|季度|实绩|当月|去年|今年|明年|[年月]份?$|^(?:全国|五省区|广东|广西|云南|贵州|海南)$/;
const geo=/五省(?:区)?|南方区域|南方电网|南网|全国|中国|广东|广西|云南|贵州|海南|分省|各省/;
const irrelevant=/搜索|政策原文|政策文号|用电量预测方法|预测方法|论文|文献|如何预测|怎么预测|方法选择|模型原理|历史回测|如何评估|模型精度/;
const dates=/\d{4}年|(?:^|[^\d])20\d\d(?!\d)|\d月|季度|半年|全年|最新|本月|下月|上月|年末|去年|明年|今年|剩余|年内/;
function normalize(x){
  return String(x||'').slice(0,1600).normalize('NFKC').replace(/\s+/g,'').replace(/[~～–—−]/g,'-')
    .replace(/[一二三四五六七八九十]{1,3}(?=月|季度|个月|至|到|-|个百分点)/g,s=>{
      const parts=s.split('十'),n=t=>'零一二三四五六七八九'.indexOf(t);
      return parts.length===1?n(s):10*(n(parts[0])||1)+n(parts[1]);
    })
    .replace(/(\d{4})[-/](\d{1,2})(?!\d)/g,'$1年$2月');
}
function interpret(query,opts){
  if(typeof query!=='string')return null;
  const q=normalize(query),p=normalize(opts.previousQuery);
  const now=new Date(Date.now()+8*3600*1000).toISOString().slice(0,7);
  if(!q||irrelevant.test(q)||/(?:如何|怎样|怎么).{0,55}(?:预测|建模|推演)/.test(q)&&!/多少|几亿/.test(q))return null;
  if(/最大电力需求|最大负荷|负荷峰值|电力缺口|供电能力/.test(q)&&!/用电量/.test(q))return null;
  const related=demand.test(p)&&follow.test(q)&&!/(?:政策|法规|新闻|项目进展|原文|来源链接|发电量|电价)/.test(q);
  if(!demand.test(q)&&!related)return null;
  if(/分行业|分产业|工业|居民|产业|制造业|电解铝|人工智能|(?:^|[^a-z])ai(?:dc)?(?![a-z])|算力|数据中心|智算|园区|企业|项目|钢铁|水泥|化工|新能源汽车|充电桩|[一二三]产|统调用电|网供电量/i.test(q)&&!/全社会/.test(q))return null;
  const topic=geo.test(q)?q:related?p:q;
  const ids=south.filter(id=>topic.includes(names[id]));
  if(/北京|上海|天津|重庆|湖南|湖北|福建|江西|山东|江苏|浙江|安徽|西藏|四川|河南|河北|辽宁|吉林|黑龙江|内蒙古|山西|陕西|甘肃|宁夏|新疆|青海|港澳|香港|澳门|台湾/.test(q))return null;
  if(!ids.length&&/深圳|广州|海口|贵阳|南宁|昆明|佛山|珠海|汕头|东莞|中山|惠州|江门|柳州|曲靖|三亚/.test(q))return null;
  if(ids.length===south.length)ids.unshift('sum');
  if(/全国|中国/.test(topic))ids.push('cn');
  if(!ids.length||/分省|各省|五省|南方区域|南方电网|南网/.test(topic)&&!south.some(id=>ids.includes(id)))ids.unshift('sum');
  let time=dates.test(q)?q:related?p:q;
  // 追问“3月呢”沿用上一问明确给定的年份。
  if(related&&!/\d{4}|今年|去年|明年|本月|上月|下月/.test(time)&&dates.test(time)){
    const lastYear=p.match(/\d{4}年|今年|去年|明年/);
    if(lastYear)time=lastYear[0]+time;
  }
  const actual=/实绩|实际|实测|已公布|已发布|最新|已披露/.test(q)&&!/预测|预计|估算/.test(q);
  const monthly=/逐月|按月|分月|每月|各月|月度明细|月度走势|剩余月份/.test(q);
  return {q,ids,time,actual,monthly,now,split:/分省|各省/.test(q),
    outlook:!actual&&/预测|预计|预估|展望|推算|预测期|下调|上调|情景|敏感性/.test(q+(related?p:''))};
}
function sensitivity(q){
  const change=q.match(/(上调|下调|调高|调低|提高|降低|增加|减少|下降|上升|回落|下滑|加快|放缓|多|少|[+-])(?:约|了)?(\d+(?:\.\d+)?)(?:个?百分点|pct|pp)/i);
  if(change){
    const value=Number(change[2])*(/下调|调低|降低|减少|下降|回落|下滑|放缓|少|-/.test(change[1])?-1:1);
    if(!Number.isFinite(value)||Math.abs(value)>10||value===0)return {error:'增速调整须在正负10个百分点以内且不为零。'};
    return {value};
  }
  if(/上调|下调|调高|调低|提高|降低|敏感性|高低情景|±|个百分点/.test(q)){
    if(/(?:\d|\.)%/.test(q)||/调至|提高到|降低到|调整为/.test(q)||!/敏感性|高低情景|±|个百分点/.test(q))return {error:'请给出相对基准增速的变化幅度，例如“增速上调1个百分点”。'};
    const value=Number(q.match(/(\d+(?:\.\d+)?)(?:个?百分点|pct|pp)/i)?.[1]||1);
    if(!value||value>10)return {error:'敏感性测算支持正负10个百分点以内的变化。'};
    return {value,both:true};
  }
  return null;
}
function period(spec,t){
  const y=year(t),m=number(t);
  const clock=year(spec.now);
  const s=spec.time.replace(/(?:比|较)(?:去年|上年)/g,'同期').replace(/今年|本年/g,clock+'年').replace(/明年/g,(clock+1)+'年')
    .replace(/次年/g,(y+1)+'年').replace(/去年(?!同期)|上年(?!同期)/g,(clock-1)+'年')
    .replace(/[上下本]月/g,part=>{
      const d=new Date(spec.now+'-01T00:00:00Z');
      d.setUTCMonth(d.getUTCMonth()+({上月:-1,下月:1,本月:0})[part]);
      return dateText(d.toISOString().slice(0,7));
    });
  const years=[...s.matchAll(/(?:^|[^\d])((?:19|20|21)\d{2})(?!\d)/g)].map(r=>Number(r[1]));
  let start,end,first=1,last=12;
  const span=s.match(/(\d{4})年(\d{1,2})月?(?:至|到|-)(\d{4})年(\d{1,2})月/);
  const range=s.match(/(?:^|[^\d])(\d{1,2})月?(?:至|到|-)(\d{1,2})月/);
  const quarter=s.match(/第?(\d)季度/),prefix=s.match(/前(\d{1,2})个?月/);
  const single=s.match(/(?:^|[^\d])(\d{1,2})月/);
  if(span){
    start=+span[1];first=+span[2];end=+span[3];last=+span[4];
  }else{
    if(new Set(years).size>1){
      if(years.length===2&&years[1]===years[0]+1&&!single&&!quarter&&!prefix&&!spec.monthly)
        return {a:month(years[0],2),b:month(years[1],12),years,label:years.join('—')+'年'};
      return {error:'请一次查询一个年份、连续两个年度或明确的跨年月份。'};
    }
    if(/剩余月份|剩余各月|年内剩余/.test(s)){first=m+1;last=12}
    else if(range){first=+range[1];last=+range[2]}
    else if(prefix)last=+prefix[1];
    else if(quarter){first=3*quarter[1]-2;last=3*quarter[1]}
    else if(/上半年/.test(s))last=6;
    else if(/下半年/.test(s))first=7;
    else if(single){first=/截至|累计/.test(s)?1:+single[1];last=+single[1]}
    else if(/年末/.test(s))first=last=12;
    else if(/最新|累计|截至/.test(s)&&(!years.length||years[0]===y)){
      first=/累计|截至/.test(s)?1:m;last=m;
    }else if(!years.length&&!spec.outlook&&!spec.monthly&&!/全年/.test(s))first=last=m;
    start=end=years[0]||(spec.outlook?(first>m?y:y+1):y);
    if(spec.actual&&spec.monthly&&!single&&!quarter&&!range&&!prefix&&!/全年|半年/.test(s)&&start===y)last=m;
  }
  if(first<1||first>12||last<1||last>12||start>end||start===end&&first>last)
    return {error:'请检查起止时间，月份应从1月到12月顺序选择。'};
  let paired=false;
  if(first===last&&last<=2&&start===end){first=1;last=2;paired=true}
  if(first===2||last===1)return {error:'1—2月只提供合计数据，请按完整统计期选择区间。'};
  const a=month(start,first===1?2:first),b=month(end,last);
  const label=start!==end?start+'年'+first+'月—'+dateText(b):start+'年'+
    (first===1&&last===12?'':first===last?last+'月':first+'—'+last+'月');
  return {a,b,label,paired};
}
function coverage(a,b,t){
  return b<=t?'实绩':a>t?'预测':'实绩＋预测';
}
function breakdown({reg,F,R},id,cut,shift,span){
  const ids=id==='sum'?south:[id];
  const parts=ids.map(k=>reg.areas[k]);
  const forecast=span.b>cut?F.totals(reg,id,shift,'normal',cut):null;
  const future=new Map((forecast?.rows||[]).map(x=>[x.ym,x.value]));
  function actual(ym,cumulative){
    const values=parts.map(p=>cumulative?p.map.get(ym)?.ytd:F.volume(p.map.get(ym)));
    return values.every(v=>Number.isFinite(v)&&v>0)?sum(values):null;
  }
  // 年初起算取月表累计数，跨入预测的年份从累计实绩继续累加。非年初区间按单期相加。
  function amount(a,b){
    let total=0;
    for(let t=a;t<=b;){
      const until=[cut,b,month(year(t),12)].sort()[0];
      const cumulative=R.pair(t)&&t<=until;
      const through=cumulative?until:t;
      const value=t>cut?future.get(t):actual(through,cumulative);
      if(!Number.isFinite(value))return null;
      total+=value;
      t=R.next(through);
    }
    return total;
  }
  function row(a,b,label){
    const value=amount(a,b),prior=amount(R.prev(a),R.prev(b));
    if(!(value>0))throw Error('公开月表存在缺期');
    return {label,value,prior,rate:F.rate(value,prior),kind:coverage(a,b,cut)};
  }
  return {id,row,overall:row(span.a,span.b,names[id]),missing:forecast?.missing||[]};
}
function present(meta,card){
  const national=meta.ids.includes('cn'),south=meta.ids.some(x=>x!=='cn');
  const links=[];
  if(south)links.push({label:'五省区月度预测',href:'#load/monthly'});
  if(national)links.push({label:'全国用电预测',href:'#load/national'});
  links.push({label:'月表与统计口径',href:'#load/updates'});
  return {title:'全社会用电量',summary:'',asOf:meta.cut||'',note:'',columns:[],rows:[],links,...card};
}
function compare(base,up,down,change){
  if(down)return [base.label,format(base.value),format(down.value),format(up.value),sign(up.value-base.value)];
  if(change)return [base.label,format(base.value),percent(base.rate),format(up.value),percent(up.rate),sign(up.value-base.value)];
  return [base.label,base.kind,format(base.value),format(base.prior),percent(base.rate),
    base.prior>0?sign(base.value-base.prior):'—'];
}
function headers(by,change){
  if(change?.both)return [by,'基准电量','下调'+change.value+'个百分点','上调'+change.value+'个百分点','上调较基准'];
  if(change)return [by,'基准电量','基准同比','调整后电量','调整后同比','较基准'];
  return [by,'口径','用电量','上年同期','同比','增量'];
}
function describe(x){
  return x.label+' '+format(x.value)+' '+unit+(x.rate==null?'，上年同期缺资料':
    '，同比'+(Math.abs(x.rate)<.005?'持平':(x.rate>0?'增长':'下降')+format(Math.abs(x.rate))+'%'));
}
function runModel(model,spec){
  const {reg,R}=model;
  const cut=spec.ids.map(id=>id==='sum'?reg.common:reg.areas[id].asOf).sort()[0];
  const meta={ids:spec.ids,cut},end=month(year(cut)+1,12);
  const start=spec.ids.flatMap(id=>id==='sum'?south:[id]).map(k=>reg.areas[k].data[0].ym).sort().at(-1);
  const bounds='共同实绩期为'+year(start)+'年1—2月至'+dateText(cut)+'，滚动预测至'+dateText(end)+'。';
  const unavailable=summary=>present(meta,{title:'用电量测算范围',summary,note:bounds});
  const span=period(spec,cut),change=sensitivity(spec.q);
  if(span.error||change?.error)return unavailable(span.error||change.error);
  if(span.a<start||span.b>end)return unavailable(span.label+'超出公开月表或模型时段，未作外推。');
  if(spec.actual&&span.b>cut)return unavailable(span.label+'尚无完整实绩，不能以预测值代替。');
  if(change&&span.b<=cut)return unavailable('所选时段已有实绩，增速变化仅用于预测期。');
  const periods=[];
  for(let m=span.a;m<=span.b;m=R.next(m))periods.push(m);
  const monthly=spec.monthly&&periods.length>1;
  if(monthly&&periods.length>12)return unavailable('区间超过12个统计期，请缩短逐月展示范围。');
  if(monthly&&spec.ids.length>1&&change)return unavailable('逐月敏感性测算请每次选择一个地区。');
  const ids=!monthly&&spec.ids.includes('sum')&&(!spec.ids.includes('cn')||spec.split)?
    [...new Set([...spec.ids,...south])]:spec.ids;
  const series=ids.map(id=>breakdown(model,id,cut,0,span));
  if(span.years){
    if(change)return unavailable('跨年敏感性测算请一次选择一个年份。');
    const [a,b]=span.years,one=(s,y)=>s.row(month(y,2),month(y,12),names[s.id]);
    const items=series.map(s=>span.years.map(y=>one(s,y)));
    const [lhs,rhs]=items[0];
    return present(meta,{title:span.label+' · 用电量对照',
      summary:a+'年（'+lhs.kind+'）'+describe(lhs)+'。'+b+'年（'+rhs.kind+'）'+describe(rhs)+'。',
      columns:['地区',a+'年'+lhs.kind,'同比',b+'年'+rhs.kind,'同比','两年差额'],
      rows:items.map(([x,y])=>[x.label,format(x.value),percent(x.rate),format(y.value),percent(y.rate),sign(y.value-x.value)]),
      note:'公开月表截至'+dateText(cut)+'，单位为'+unit+'，同比按同组上年同期复算。'+
        (span.b>cut?'预测采用近六个可比单月趋势与常年气温法。':'')+
        (ids.includes('sum')?'五省区加总未另计西电东送线损。':'')});
  }
  const up=change?ids.map(id=>breakdown(model,id,cut,change.value,span)):null;
  const down=change?.both?ids.map(id=>breakdown(model,id,cut,-change.value,span)):null;
  const main=series[0].overall;
  let summary=span.label+'（'+main.kind+'）'+describe(main)+'。';
  if(change){
    const delta=up[0].overall.value-main.value;
    summary+=change.both?'趋势增速下调、上调'+change.value+'个百分点，分别为'+format(down[0].overall.value)+'和'+format(up[0].overall.value)+' '+unit+'。':
      '趋势增速'+(change.value>0?'上调':'下调')+Math.abs(change.value)+'个百分点后为'+format(up[0].overall.value)+' '+unit+'，较基准'+
      (delta>0?'增加':'减少')+format(Math.abs(delta))+' '+unit+'。';
  }else if(spec.ids.length>1)summary+=describe(series[1].overall)+'。';
  else if(ids.includes('sum')&&series.length>1&&series.slice(1).every(s=>s.overall.prior>0)){
    const high=series.slice(1).map(s=>s.overall).sort((x,y)=>(y.value-y.prior)-(x.value-x.prior))[0];
    if(high.value>high.prior)summary+=high.label+'增量最大，较上年同期增加'+format(high.value-high.prior)+' '+unit+'。';
  }
  const notes=['公开月表截至'+dateText(cut)+'，电量单位为'+unit+'，同比按同组上年同期复算。'];
  if(span.paired)notes.push('本模型只提供1—2月合计，不能推断单月电量。');
  else if(periods.some(t=>R.pair(t)))notes.push('1—2月合并。');
  if(span.b>cut){
    notes.push('采用近六个可比单月趋势与常年气温法，未叠加项目修正。');
    if(R.prev(span.b)>cut)notes.push('同期基数含模型预测值。');
  }
  if(change)notes.push('从起报后的首期起统一调整趋势增速，递推月份沿用调整后的上年预测基数。');
  if(ids.includes('sum'))notes.push('五省区按共同资料期加总，未另计西电东送线损，与经营区公布口径分列。');
  if(ids.includes('hn')&&span.a==='2026-10'&&span.b==='2026-10')notes.push('海南按滚动月表复算，与经营区对比页的地方序列口径不同。');
  if(ids.includes('cn')&&periods.some(t=>number(t)===12&&t<=cut))notes.push('全国12月单月电量按全年减前11月累计推算。');
  if(ids.includes('cn')&&span.b>cut)notes.push('全国按独立月表计算，并校正前期气温。');
  const missing=[...new Set(series.flatMap(z=>z.missing))];
  if(missing.length)notes.push('存在气象资料缺项，详见预测页。'+missing[0]+'。');
  const label=t=>R.pair(t)?year(t)+'年1—2月':dateText(t);
  const detail=monthly&&spec.split&&ids.length===1&&ids[0]==='sum'&&!change;
  let columns,rows;
  if(monthly&&(ids.length>1||detail)){
    const listed=detail?south.map(id=>breakdown(model,id,cut,0,span)):series;
    if(listed.length>5)return unavailable('逐月对比请一次选择不超过5个地区。');
    columns=['统计期',...listed.map(x=>names[x.id])];
    rows=periods.map(t=>[label(t)+' · '+(t<=cut?'实绩':'预测'),...listed.map(s=>format(s.row(t,t,'').value))]);
  }else{
    columns=headers(monthly?'统计期':'地区',change);
    rows=monthly?periods.map(t=>compare(series[0].row(t,t,label(t)+(change&&t<=cut?' · 实绩':'')),up?.[0].row(t,t,''),down?.[0].row(t,t,''),change)):
      series.map((s,i)=>compare(s.overall,up?.[i].overall,down?.[i].overall,change));
  }
  return present(meta,{title:span.label+' · '+spec.ids.map(id=>names[id]).join('、')+(change?'用电敏感性':'用电量'),
    summary,note:notes.join(''),columns,rows});
}
async function run(query,options={}){
  const spec=interpret(query,options);
  if(!spec)return null;
  try{
    options.signal?.throwIfAborted?.();
    const model=options.fetch?await load(options.fetch,options.signal):
      (cached||(cached=await load(null,options.signal)));
    options.signal?.throwIfAborted?.();
    return runModel(model,spec);
  }catch(error){
    if(options.signal?.aborted||error?.name==='AbortError')throw error;
    if(!options.fetch)cached=null;
    return present(spec,{summary:'公开月表或模型暂不可用，未返回估计值。',note:'请在月度预测页核实资料是否完整，稍后重试。'});
  }
}
const api=Object.freeze({run});
if(node)module.exports=api;else root.LabAssistantForecast=api;
})(globalThis);
