/* 规划研究任务按公开事件选取证据。试算只保留在当前视图，导出及选法由用户触发。 */
(function(root){
'use strict';
const provinces={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const horizons={2027:'near',2030:'mid',2035:'far'};
const definitions={
  industry:{
    title:'产业布局',hint:'区分转移与净增',first:'yn-honghe',subtitle:'产业转移对项目所在省和五省区合计用电量的影响有何不同？',
    label:'迁入与退出分开核算',scope:'同一年度、同一产业链环节。迁出地在五省区外时，不在区域内扣减。',
    fields:[['increase','新线新增用电','万千瓦时'],['within','本省旧线减量','万千瓦时'],['outside','其余四省区旧线减量','万千瓦时']],
    demo:{increase:10000,within:2000,outside:6500},
    rule:'本省净增量等于新线新增用电扣除本省旧线减量。五省区合计再扣除其余四省区旧线减量。',
    steps:['按生产地核对园区、分期和产线，区分企业合计与项目数据。','对照新线投产和旧线关停月份，核实转移产能、实际产量及单位电耗。','按省区分别列示增减量，再汇总五省区净变化。供区归属另行核实。'],
    output:'分省区产业转移与用电净增量对照表',tools:[['load/scenarios','研究情景对比'],['tools/midlong-forecast/CSG','中长期需求测算']],
    topics:/产业|园区|产能|布局|置换|搬迁|转移|新材料|制造|冶炼/
  },
  demand:{
    title:'重大项目用电需求合理性',hint:'核对电量与负荷',first:'gd-turing',subtitle:'项目申报的年电量与最大负荷、可运行时间是否相符？',
    label:'申报电量和负荷核对',scope:'各项采用相同计量边界。运行小时指全年有用电的时长，包含辅助设备运行时段。',
    fields:[['annual','申报年用电量','万千瓦时'],['peak','项目最大负荷','兆瓦'],['hours','全年运行小时','小时']],
    demo:{annual:4800,peak:8,hours:5400},
    rule:'等效利用小时等于申报年电量乘10后除以最大负荷。按全年运行时长和最大负荷核对理论上限。',
    steps:['核对申报、审查和实绩口径，识别扩建项目中已有用电。','核实投产时点、产线开工率及停产期辅助用电，检查申报负荷与电量是否匹配。','以分期负荷曲线复核系统高峰同时负荷，核对原预测已含量。'],
    output:'申报需求核查及待补资料清单',tools:[['load/projects','产业项目增量'],['load/monthly','月度用电预测']],
    topics:/投产|检修|开工|复产|退出|停产|用电|节能审查/
  },
  compute:{
    title:'算电协同',hint:'按上架进度估算',first:'gd-turing',subtitle:'机柜启用和运行进度如何影响算力中心当年用电？',
    label:'机柜与配套用电试算',scope:'按当年月初启用、连续运行估算。上架率与运行负载率取运行期间平均水平。PUE为总用电与IT设备用电之比。',
    fields:[['kw','机柜总功率','千瓦'],['pue','PUE','倍'],['start','当年起用月','月'],['rack','平均上架率','%'],['load','设备负载率','%']],
    demo:{kw:8000,pue:1.2,start:4,rack:70,load:65},
    rule:'机柜总功率乘以上架率、负载率和剩余运行小时得到IT设备用电，再乘以PUE得到总用电。存量全年运行填1月。',
    steps:['分别核实土建验收、正式送电、上架和业务迁入时间。','按机楼、机柜类型及实际运行时长估算设备和配套用电。','对照审查上限、全园总表和原有机楼用电，区分园区内迁移与新增业务。'],
    output:'机楼分期投运与配套用电测算表',tools:[['hotspot/aidc-power-2026','算电协同专题'],['tools/aidc-forecast','算力用电预测']],
    topics:/数据中心|算力|智算|机柜|上架|算电|人工智能|东数西算/
  },
  economy:{
    title:'电力看经济',hint:'分解行业增长',first:'hn-kaimeite',subtitle:'行业用电增速变化主要来自重点项目，还是其他企业？',
    label:'重点项目对行业增速的拉动',scope:'填入同一地区、同一统计期的同比数据。项目用电须在行业统计范围内。两期使用一致的项目边界。',
    fields:[['prev','上年同期行业用电','万千瓦时'],['now','本期行业用电','万千瓦时'],['prevP','上年同期项目用电','万千瓦时'],['nowP','本期项目用电','万千瓦时']],
    demo:{prev:50000,now:53000,prevP:6000,nowP:9000},
    rule:'项目拉动等于项目同比增量除以上年同期行业用电。剔除项目后的行业增速采用两期分别扣除项目用电后的基数。',
    steps:['核对两个可比期的行业和项目统计范围，检查春节错期、天气和工作日变化。','将投产、检修和复产时间与月度用电对齐，识别低基数和集中补产。','结合可比企业产量、开工率与订单验证，避免将单一项目的变化外推到全行业。'],
    output:'行业用电增速与重点项目贡献分解表',tools:[['econ/south','南方区域电力看经济'],['load/industry','工业指标检验']],
    topics:/经济|工业|景气|产量|价格|订单|开工|出口|制造|用电/
  }
};
const has=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(v,n=2)=>Number.isFinite(v)?(Math.abs(v)<.5*10**(-n)?0:v).toLocaleString('zh-CN',{maximumFractionDigits:n}):'待核';
const count=(a,f)=>a.filter(f).length;
const date=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
function safeURL(url){
  try{
    const u=new URL(url);
    return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';
  }catch{return ''}
}
function safeRoute(s){
  return typeof s==='string'&&/^#(?:hotspot|load|econ|policy|tools|knowledge|views|briefs|trends)(?:\/[A-Za-z0-9_-]+)*$/.test(s)?s:'';
}
function projectsAt(data){
  if(!Array.isArray(data?.projects)||!date(data.asOf))return [];
  return data.projects.filter(p=>p&&has(provinces,p.region)&&typeof p.id==='string'&&/^[a-z]{2}-[a-z0-9-]+$/.test(p.id)&&Array.isArray(p.events)).map(p=>{
    const events=p.events.filter(e=>date(e.published)&&e.published<=data.asOf&&(!e.date||e.date<=data.asOf))
      .map(e=>({...e,sources:(e.sources||[]).filter(s=>date(s.published)&&s.published<=data.asOf&&safeURL(s.url))}))
      .filter(e=>e.sources.length).reverse().sort((a,b)=>b.published.localeCompare(a.published));
    return {...p,events};
  }).filter(p=>p.events.length);
}
function planningFor(p,plans,asOf){
  if(!date(plans?.asOf)||plans.asOf>asOf||!Array.isArray(plans.items))return null;
  return plans.items.find(x=>x.id===p.id&&Array.isArray(x.basis)&&x.basis.length&&x.basis.every(id=>p.events.some(e=>e.id===id)))||null;
}
function approved(p,study,asOf){
  if(!p.legacyId||!Array.isArray(study?.plan))return null;
  return study.plan.find(t=>t.id===p.legacyId&&date(t.issued)&&t.issued<=asOf&&
    [t.cap,t.kw,t.pue].every(n=>Number.isFinite(n)&&n>0)&&t.pue>=1&&safeURL(t.url)&&
    p.events.some(e=>e.planned===t.start&&e.sources.some(s=>safeURL(s.url)===safeURL(t.url))))||null;
}
function samples(list,task,region=''){
  return list.filter(p=>(!region||region===p.region)&&(task!=='compute'||/数据中心|算力|智算/.test(p.industry)));
}
function selection(list,task,id='',region=''){
  const subset=samples(list,task,region);
  const p=id?subset.find(o=>o.id===id):subset.find(o=>o.id===definitions[task].first)||subset[0];
  let warning='';
  if(id&&!p){
    const requested=list.find(o=>o.id===id);
    if(!requested)warning='项目台账中未找到指定项目，请核对后重新选择。';
    else if(!samples([requested],task).length)warning='“'+requested.name+'”不适用于算电协同，请选择数据中心或算力项目。';
    else warning='“'+requested.name+'”不在当前研究范围内，请调整范围或另选项目。';
  }
  return {subset,p,warning};
}
// 多次披露只按跟踪对象计一次。配套工程、土建验收不能视同用户生产。
function stage(p){
  const latest=p.events[0];
  if(['退出','置换','停运','检修','延期','复产'].includes(latest.type))return '停复产与置换';
  if(latest.type==='计划')return '计划待核';
  if(p.events.some(e=>['投产','爬坡','复产'].includes(e.type)))return '有生产进展';
  return '建设及其他';
}
function distribution(list){
  const stages=['计划待核','有生产进展','停复产与置换','建设及其他'];
  return stages.map(k=>[k,count(list,p=>stage(p)===k)]).filter(x=>x[1]);
}
function related(signals,p,task,asOf){
  const result=[],seen=new Set(),region=provinces[p.region];
  for(const item of Array.isArray(signals)?signals:[]){
    if(!item||!date(item.date)||item.date>asOf||!item.title)continue;
    const route=safeRoute(item.route),url=safeURL(item.url);
    if(!route&&!url)continue;
    const body=[item.title,item.fact].filter(Boolean).join(' ');
    const exact=route==='#hotspot/projects/'+p.id||body.includes(p.name);
    if(!exact&&!['全国','南方区域','南方五省区','五省区',region].includes(item.region))continue;
    // 跨区资料须在标题或首句中明确提及该产业或任务，避免把背景段的泛泛举例当成项目进度。
    const focus=item.title+' '+String(item.fact||'').split(/[。；]/)[0];
    const score=exact?10:focus.includes(p.industry)?6:definitions[task].topics.test(focus)?2:0;
    if(!score||seen.has(url||item.title))continue;
    seen.add(url||item.title);
    result.push({...item,route,url,score:score+(item.region===region?1:0),exact});
  }
  return result.sort((a,b)=>b.score-a.score||b.date.localeCompare(a.date)).slice(0,3);
}
function calculate(task,raw,year,cap=null){
  if(!has(definitions,task)||!has(horizons,year))throw Error('请选择研究任务和规划年份。');
  const v={};
  for(const [key,label] of definitions[task].fields){
    const value=raw[key];
    if(value==null||typeof value==='string'&&!value.trim())return null;
    const n=typeof value==='number'?value:typeof value==='string'&&/^(?:\d+\.?\d*|\.\d+)$/.test(value.trim())?Number(value):NaN;
    if(!Number.isFinite(n)||n<0||n>1e10)throw Error(label+'需为有效的非负数，请核对单位。');
    v[key]=n;
  }
  const amount='万千瓦时',hours=(Date.UTC(+year+1,0,1)-Date.UTC(+year,0,1))/3600000;
  if(task==='industry'){
    const local=v.increase-v.within,net=local-v.outside;
    return {values:[['本省净变化',local,amount],['五省区净变化',net,amount],['区域内迁出减量',v.outside,amount]],
      note:local>0&&net<=0?'本省用电增加，五省区合计未增加。应分开核实迁出地停产和承接地投产时间。':'按实际生产地计入分省变化，迁入地与迁出地口径需一致。'};
  }
  if(task==='demand'){
    if(v.hours<=0||v.hours>hours||v.peak<=0)throw Error('最大负荷应大于0，运行时长须在0至'+hours+'小时内且大于0。');
    const max=v.peak*v.hours/10;
    return {values:[['等效利用小时',v.annual*10/v.peak,'小时'],['运行期间平均负荷',v.annual*10/v.hours,'兆瓦'],['理论用电上限',max,amount]],
      note:v.annual>max?'申报量高于理论上限 '+fmt(v.annual-max)+' 万千瓦时。请核对计量范围、负荷单位和运行时长。':'申报量未超出所填负荷与运行时长对应的上限，实际需求还需产量、运行曲线或同类项目验证。'};
  }
  if(task==='compute'){
    if(!Number.isInteger(v.start)||v.start<1||v.start>12)throw Error('起用月应为1至12的整数。');
    if(v.pue<1||v.kw<=0||v.rack>100||v.load>100)throw Error('机柜总功率应大于0，PUE不低于1，上架率和负载率不得超过100%。');
    const h=(Date.UTC(+year+1,0,1)-Date.UTC(+year,v.start-1,1))/3600000;
    const it=v.kw*(v.rack/100)*(v.load/100)*h/10000,total=it*v.pue;
    let note='按当年运行 '+fmt(h,0)+' 小时试算。配套用电已包含在总量内。';
    if(Number.isFinite(cap)&&cap>0)note+='按原审查边界对照，试算量'+(total>cap?'超过上限 '+fmt(total-cap)+' 万千瓦时。':'相当于年用电上限的 '+fmt(total/cap*100)+'%。');
    return {values:[['IT设备用电',it,amount],['制冷等配套用电',total-it,amount],['中心总用电',total,amount]],note};
  }
  if(!v.prev||v.prevP>v.prev||v.nowP>v.now)throw Error('上年同期行业用电应大于0，项目用电不能超过对应行业总量。');
  const change=(v.now-v.prev)/v.prev*100,contribution=(v.nowP-v.prevP)/v.prev*100;
  const other=v.prev===v.prevP?null:((v.now-v.nowP)/(v.prev-v.prevP)-1)*100;
  return {values:[['行业用电同比',change,'%'],['项目拉动',contribution,'个百分点'],['剔除项目后同比',other,'%']],
    note:other===null?'上年同期剔除项目后基数为0，无法计算其他企业用电增速。':
      '其他企业合计拉动 '+fmt(change-contribution)+' 个百分点。'+(change>0&&other<=0?'行业增长集中于所填项目，需结合产量、补产和基数核实。':'结合产量和工作日变化核实，不能直接将用电变化等同于产值变化。')};
}

const route=(to,label)=>'<a href="#'+esc(to)+'">'+esc(label)+' →</a>';
const external=(url,label)=>safeURL(url)?'<a href="'+esc(safeURL(url))+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>':'';
const options=(rows,value)=>rows.map(([v,s])=>'<option value="'+esc(v)+'"'+(String(v)===String(value)?' selected':'')+'>'+esc(s)+'</option>').join('');
const heading=(title,right='')=>'<div class="pd-line"><h2>'+esc(title)+'</h2>'+right+'</div>';
function evidence(e){
  return '<li><span>'+esc(e.published)+' 披露</span><b>'+esc(e.status)+'</b><p>'+esc(e.summary)+'</p>'+
    e.sources.map(s=>external(s.url,(s.title||'公开原文')+(s.published!==e.published?' · '+s.published:''))).join(' ')+'</li>';
}
function panelSignals(items){
  if(!items.length)return '';
  return '<section class="pd-panel">'+heading('相关动态',route('hotspot','更多动态'))+
    '<p class="pd-dim">依据地区和关键词匹配，需核实是否适用于本项目。</p>'+
    items.map(x=>'<div class="pd-signal"><small>'+esc(x.date)+'　'+esc(x.region)+' · '+esc(x.kind)+'</small><b>'+esc(x.title)+'</b>'+
      (x.attention?'<p>'+esc(x.attention)+'</p>':'')+(x.url?external(x.url,x.source||'公开原文'):
      '<a href="'+esc(x.route)+'">站内资料 →</a>')+'</div>').join('')+'</section>';
}
function approvedInfo(plan,task){
  if(!plan||!['compute','demand'].includes(task))return '';
  return '<div class="pd-ref"><strong>审查口径</strong>　计划 '+esc(plan.start)+' 投产，年用电量上限 '+fmt(plan.cap)+
    ' 万千瓦时。'+(task==='compute'?'机柜总功率 '+fmt(plan.kw)+' 千瓦，PUE '+fmt(plan.pue,3)+'。':'上限仅作对照，请另填申报电量。')+
    ' '+external(plan.url,'审查原文')+'</div>';
}
function publicQuestion(task,p,plan,year){
  const d=definitions[task],e=p.events[0];
  return [p.name+'（'+provinces[p.region]+'，'+p.industry+'）',year+'年规划研究。'+d.subtitle,
    e.published+'披露，'+e.summary,'需核对'+p.next+'。',plan?.[horizons[year]]||p.planning,
    '请给出研究方法、资料要求与交叉验证步骤，形成'+d.output+'。区分计划、实绩和待核事项，缺失值不得按零处理。'].join('\n').slice(0,1150);
}
function report(ctx,values,result,source){
  const {task,p,plan,year,asOf,reference}=ctx,d=definitions[task];
  const lines=['能源电力供需实验室　规划研究任务单','',d.title+'　'+p.name,
    '规划年份　'+year+'年　　项目资料截至 '+asOf,'研究问题　'+d.subtitle,'',
    '一、公开进展与核查范围',provinces[p.region]+'　'+(plan?.place||p.city)+'　'+(plan?.area||'供区待核'),
    p.scope,'重点核实　'+p.next,plan?.[horizons[year]]||p.planning];
  for(const e of p.events){
    lines.push('',e.published+' 披露　'+e.status,e.summary);
    for(const s of e.sources)lines.push(s.published+'　'+s.title+'　'+safeURL(s.url));
  }
  lines.push('','二、研究步骤',...d.steps.map((s,i)=>(i+1)+'. '+s),'预期成果　'+d.output,'','三、'+d.label,'输入性质　'+source,d.scope);
  if(reference&&['demand','compute'].includes(task))lines.push('公开审查上限　'+reference.cap+' 万千瓦时　'+safeURL(reference.url));
  for(const [key,label,unit] of d.fields)lines.push(label+'　'+(values[key]==null||values[key]===''?'待填':values[key]+' '+unit));
  lines.push(d.rule);
  if(result){
    for(const [k,num,unit] of result.values)lines.push(k+'　'+(num===null?'待核':fmt(num)+' '+unit));
    lines.push(result.note);
  }else lines.push('资料不全，待核实后试算。');
  lines.push('','本地研究记录。试算参数未经审定，结果未计入预测或规划。');
  return lines.join('\r\n')+'\r\n';
}
function download(text){
  const u=URL.createObjectURL(new Blob(['\uFEFF'+text],{type:'text/plain;charset=utf-8'}));
  const a=document.createElement('a');a.href=u;a.download='规划研究任务单.txt';a.click();setTimeout(()=>URL.revokeObjectURL(u),1200);
}
function calculator(task,year,reference){
  const d=definitions[task];
  return '<section class="pd-panel pd-calc">'+heading(d.label,'<button type="button" data-pd-demo>载入教学假设</button>')+
    '<p class="pd-dim">'+esc(d.scope)+'</p>'+approvedInfo(reference,task)+
    '<div class="pd-fields">'+d.fields.map(([key,label,unit])=>'<label>'+esc(label)+'（'+esc(unit)+'）<input data-pd-number="'+key+
      '" type="number" min="0" step="any" autocomplete="off" placeholder="待填"></label>').join('')+'</div>'+
    '<div class="pd-line pd-input-note"><span data-pd-origin></span><button type="button" data-pd-clear>清空参数</button></div>'+
    '<div data-pd-output role="status" aria-live="polite"></div>'+
    '<details><summary>查看计算口径</summary><p>'+esc(d.rule)+'</p></details></section>';
}
function analysisPanel(ctx){
  const {task,p,plan,year}=ctx,d=definitions[task];
  return '<article class="pd-panel pd-focus"><div class="pd-line"><span>'+esc(provinces[p.region])+'　·　'+esc(p.industry)+'</span>'+
    route('hotspot/projects/'+p.id,'核对项目进度')+'</div><h2>'+esc(p.name)+'</h2><p>'+esc(d.subtitle)+'</p>'+
    '<div class="pd-target"><b>'+esc(year)+' 年</b><span>'+esc(plan?.[horizons[year]]||p.planning)+'</span></div>'+
    '<p class="pd-location">'+esc(plan?.place||p.city)+'　·　'+esc(plan?.area||'供区待核')+'</p></article>';
}
function contextPanel(ctx){
  const {subset}=ctx;
  const urgent=subset.filter(x=>x.reviewOn&&date(x.reviewOn)).slice().sort((a,b)=>a.reviewOn.localeCompare(b.reviewOn));
  return '<section class="pd-panel">'+heading('所选范围', '<small>'+subset.length+' 个跟踪对象</small>')+
    '<div class="pd-dist">'+distribution(subset).map(([label,n])=>'<div><b>'+n+'</b>'+esc(label)+'</div>').join('')+'</div>'+
    '<p class="pd-dim">按项目和区域线索各计一次，不代表全部产业项目。复核日为建议时间。</p>'+
    '<div class="pd-keylist">'+urgent.slice(0,3).map(o=>'<button type="button" data-pd-pick="'+esc(o.id)+'"><span>'+esc(o.name)+'</span><small>'+esc(o.reviewOn)+'</small></button>').join('')+'</div></section>';
}
// 仅在当前视图保留输入。记录原地址，取消返回操作时保留浏览器的历史条目。
let pending=null,question='',legacyEntry=null;
// 旧浏览器只在历史条目中标记相对位置，不记录表单内容。已有前进条目时，
// 点击新链接未必增加 history.length，因此另记本次点击的站内目标。
function clickedLink(event){
  legacyEntry.link=event.target.closest?.('a[href^="#"]')?.hash;
}
function historyIndex(){
  const native=root.navigation?.currentEntry?.index;
  if(native>=0)return native;
  const {history}=root;
  const saved=history.state?.labPlanningIndex;
  if(Number.isSafeInteger(saved))return saved;
  let index=history.length;
  if(legacyEntry){
    const forward=history.length>legacyEntry.length||legacyEntry.link===root.location.hash||
      (question&&root.location.hash==='#methods/chat');
    index=legacyEntry.index+(forward?1:-1);
  }
  history.replaceState({...history.state,labPlanningIndex:index},'');
  return index;
}
function beforeUnload(event){
  if(!pending?.host.isConnected)return;
  event.preventDefault();event.returnValue='';
}
function markPending(host){
  if(host){
    pending={host,hash:root.location.hash,index:historyIndex()};
    root.addEventListener('beforeunload',beforeUnload);
  }else{
    pending=null;
    root.removeEventListener?.('beforeunload',beforeUnload);
  }
}
function allowDiscard(){
  if(!pending)return true;
  if(pending.host.isConnected&&!root.confirm('当前试算有未保存的修改，继续将清空临时输入。确定放弃这些修改吗？'))return false;
  markPending(null);
  return true;
}
function allowNavigation(){
  if(!pending&&!legacyEntry)return true;
  // history.go 恢复原条目时会再次触发 hashchange，跳过重绘和二次确认。
  if(pending?.host.isConnected&&root.location.hash===pending.hash)return false;
  const index=historyIndex();
  if(allowDiscard()){
    if(legacyEntry){
      root.removeEventListener('click',clickedLink);
      legacyEntry=null;
    }
    return true;
  }
  question='';
  if(legacyEntry){
    legacyEntry.link='';
    legacyEntry.length=root.history.length;
  }
  if(index!==pending.index)root.history.go(pending.index-index);
  else root.history.replaceState(root.history.state,'',pending.hash);
  return false;
}
function attach(host,ctx){
  const {task,p,plan,year,reference}=ctx,d=definitions[task];
  const get=attr=>host.querySelector('[data-pd-'+attr+']');
  const fields=[...host.querySelectorAll('[data-pd-number]')];
  const values=()=>Object.fromEntries(fields.map(i=>[i.dataset.pdNumber,i.value]));
  let usingDemo=false,source='',result=null,initial;
  function set(data={}){
    for(const i of fields)i.value=data[i.dataset.pdNumber]??'';
    initial=values();
  }
  function update(){
    const output=get('output'),inputs=values();
    const dirty=fields.some(i=>i.validity.badInput||i.value!==initial[i.dataset.pdNumber]);
    if(dirty!==!!pending)markPending(dirty?host:null);
    result=null;get('export').disabled=false;
    source=usingDemo?(dirty?'教学假设已调整，非项目实绩':'教学假设，非项目实绩'):
      dirty?'本地输入，未经核实':initial.kw?'审查参数作参考，上架与运行水平待核':'参数待填';
    get('origin').textContent=source;
    try{
      result=calculate(task,inputs,year,reference?.cap);
      if(!result){
        output.innerHTML='<p class="pd-empty">待补齐 '+d.fields.filter(([k])=>!inputs[k]).map(x=>esc(x[1])).join('、')+'。缺项不按零计算。</p>';
        return;
      }
      output.innerHTML='<div class="pd-values">'+result.values.map(([label,v,unit])=>
        '<div><span>'+esc(label)+'</span><strong>'+fmt(v)+'</strong><small>'+esc(unit)+'</small></div>').join('')+
        '</div><p>'+esc(result.note)+'</p>';
    }catch(e){
      get('export').disabled=true;
      output.innerHTML='<p class="pd-empty">'+esc(e.message)+'</p>';
    }
  }
  const seed=task==='compute'&&reference?{kw:reference.kw,pue:reference.pue,
    start:+reference.start.slice(0,4)===+year?+reference.start.slice(5):''}:{};
  set(seed);
  for(const i of fields)i.oninput=update;
  get('demo').onclick=()=>{
    if(!allowDiscard())return;
    usingDemo=true;
    set({...d.demo,...seed,start:seed.start||d.demo.start});
    update();
  };
  get('clear').onclick=()=>{usingDemo=false;set();update()};
  get('export').onclick=()=>download(report(ctx,values(),result,source));
  const offline=root.location.protocol==='file:';
  get('remember').onclick=()=>{
    const event=p.events[0];
    root.LabOpenMemory({kind:'待办',text:(p.name+'　'+p.next).slice(0,500),
      source:event.published+' · 规划工作台 · 公开进展',url:safeURL(event.sources[0]?.url)||''});
  };
  get('consult').onclick=()=>root.LabOpenAssistant({title:'规划研究工作台',question:publicQuestion(task,p,plan,year)});
  if(offline)get('ask').textContent='整理公开研究问题';
  get('ask').onclick=()=>{
    const text=publicQuestion(task,p,plan,year);
    if(offline){
      const box=get('question');
      box.hidden=false;box.value=text;box.focus();box.select();
      return;
    }
    question=text;
    root.location.hash='methods/chat';
  };
  update();
}

async function read(path){
  const response=await fetch('./data/'+path+'.json',{cache:'no-cache'});
  if(!response.ok)throw Error('资料暂未载入。');
  return response.json();
}
async function render(host,detail,{signals=[],through=''}={}){
  const task=has(definitions,detail)?detail:'industry',d=definitions[task];
  host.innerHTML='<div class="pd-desk" role="status">正在核对项目、规划年份与公开材料…</div>';
  try{
    const [data,plans,study]=await Promise.all([read('tracking/projects'),read('tracking/planning').catch(()=>null),
      ['demand','compute'].includes(task)?read('forecast/project-study').catch(()=>null):null]);
    if(host.isConnected===false)return;
    const list=projectsAt(data);
    if(!list.length)throw Error('没有可用的项目进展，请核对资料版本。');
    if(!(root.navigation?.currentEntry?.index>=0)){
      legacyEntry={index:historyIndex(),length:root.history.length};
      root.addEventListener('click',clickedLink);
    }
    let year=2027,region='',id=root.location.hash.split('/')[3]||'';
    host.innerHTML='<div class="pd-desk"><header class="pd-header"><div><h1>规划研究工作台</h1>'+
      '<p>项目资料截至 '+esc(data.asOf)+'　·　按任务核对进度、试算需求并生成研究任务单</p></div>'+
      '<button type="button" class="pd-main" data-pd-export disabled>导出研究任务单 ↓</button></header>'+
      '<nav class="pd-modes" aria-label="规划研究任务"></nav>'+
      '<section class="pd-panel pd-select"><label>研究范围<select data-pd-region>'+
        options([['','南方五省区'],...Object.entries(provinces)],region)+'</select></label>'+
      '<label>项目或区域线索<select data-pd-project></select></label><label>规划年份<select data-pd-year>'+
      options(Object.keys(horizons).map(y=>[y,y+' 年']),year)+'</select></label>'+
      '<small>切换任务、范围、项目或年份将清空临时输入。试算结果不计入预测或规划。</small></section><div data-pd-result></div></div>';
    const get=k=>host.querySelector('[data-pd-'+k+']'),target=get('result');
    function draw(){
      const {subset,p,warning}=selection(list,task,id,region);
      // 地区筛选显示的样本随任务切换，保留显式指定但尚待核对的项目编号。
      const subject=id||(region&&p?.id);
      host.querySelector('.pd-modes').innerHTML=Object.entries(definitions).map(([k,o],i)=>{
        const href=k===task?root.location.hash:'#hotspot/planning/'+k+(subject?'/'+subject:'');
        return '<a href="'+esc(href)+'"'+(task===k?' aria-current="page"':'')+'><span>0'+(i+1)+'</span><div><b>'+o.title+'</b><small>'+o.hint+'</small></div></a>';
      }).join('');
      get('project').disabled=!subset.length;
      get('project').innerHTML=(p?'':'<option value="" selected disabled>'+(subset.length?'请选择项目':'暂无对应样本')+'</option>')+
        options(subset.map(o=>[o.id,(region?'':provinces[o.region]+' · ')+o.name]),p?.id);
      const previous={project:p?.id||'',region,year:String(year)};
      function changeContext(key,value){
        if(value===previous[key])return true;
        if(!allowDiscard()){
          get(key).value=previous[key];
          return false;
        }
        if(key==='project'){
          id=value;
          root.history.replaceState(root.history.state,'','#hotspot/planning/'+task+'/'+id);
        }else if(key==='region')region=value;
        else year=Number(value);
        draw();
        return true;
      }
      for(const key of Object.keys(previous))get(key).onchange=e=>changeContext(key,e.target.value);
      get('export').disabled=!p;
      if(!p){
        get('export').onclick=null;
        target.innerHTML='<section class="pd-panel" role="alert">'+(warning?'<p class="pd-next">'+esc(warning)+'</p>':'')+
          (subset.length?'':'<h2>所选范围暂无可核实的'+(task==='compute'?'算力':'项目')+'样本</h2><p>样本缺失不能推断当地没有项目。可切换至其他地区，或'+route('hotspot/projects','查看项目台账')+'。</p>')+'</section>';
        return;
      }
      const ctx={p,task,year,subset,asOf:data.asOf,plan:planningFor(p,plans,data.asOf),reference:approved(p,study,data.asOf)};
      const relatedRows=related(signals,p,task,date(through)?through:data.asOf);
      target.innerHTML='<div class="pd-cols"><div class="pd-stack">'+analysisPanel(ctx)+calculator(task,year,ctx.reference)+
        '<section class="pd-panel">'+heading('研究步骤')+'<ol class="pd-steps">'+d.steps.map(s=>'<li>'+esc(s)+'</li>').join('')+'</ol>'+
        '<p class="pd-outcome"><b>预期成果</b>　'+d.output+'</p><div class="pd-tools">'+d.tools.map(([href,title])=>route(href,title)).join('')+'</div>'+
        '<div class="pd-transfer"><button type="button" class="pd-main" data-pd-consult>问研究助手 →</button><button type="button" data-pd-ask>带入课题选法</button>'+
        '<button type="button" data-pd-remember>记住核查任务</button>'+
        '<small>仅带入公开事实和研究问题，排除试算输入。</small></div>'+
        '<textarea data-pd-question hidden readonly rows="7" aria-label="可复制的公开研究问题"></textarea></section></div>'+
        '<aside class="pd-stack"><section class="pd-panel">'+heading('进展与依据','<small>'+p.events.length+' 条进展</small>')+
        '<p class="pd-next"><b>重点核实</b>　'+esc(p.next)+'</p>'+
        '<ol class="pd-evidence">'+evidence(p.events[0])+'</ol>'+
        (p.events.length>1?'<details><summary>再看 '+(p.events.length-1)+' 条历史进展</summary><ol class="pd-evidence">'+p.events.slice(1).map(evidence).join('')+'</ol></details>':'')+
        '</section>'+panelSignals(relatedRows)+contextPanel(ctx)+'</aside></div>';
      for(const button of target.querySelectorAll('[data-pd-pick]'))button.onclick=()=>{
        if(!changeContext('project',button.dataset.pdPick))return;
        get('project').focus({preventScroll:true});get('project').scrollIntoView({block:'center'});
      };
      attach(host,ctx);
    }
    draw();
  }catch{
    if(host.isConnected===false)return;
    host.innerHTML='<div class="pd-desk"><section role="alert" class="pd-panel">项目资料暂未载入。<button type="button" data-pd-retry>重新读取</button>　'+
      route('hotspot/projects','查看项目台账')+'</section></div>';
    host.querySelector('[data-pd-retry]').onclick=()=>render(host,detail,{signals,through});
  }
}
const api={render,allowNavigation,takeQuestion(){const text=question;question='';return text}};
if(typeof module==='object'&&module.exports)module.exports={...api,projectsAt,samples,selection,planningFor,approved,distribution,related,calculate,publicQuestion,report,safeURL,safeRoute};
else root.LabPlanningDesk=api;
})(globalThis);
