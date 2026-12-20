/* 第47—50轮。复核当前资料、索引、简报与验收记录。仅在内存中处理，手动导出。 */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.LabStageGovernance=api;
})(globalThis,function(root){
'use strict';
const regions={cn:'全国',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const groups=['综合研判','电力看经济','电力需求预测','能源电力供给','电力供需与保供','双碳与需求侧','政策与研究知识','数据与模型中心'];
const modules=['supply','forecast','economy','resources','carbon','governance','quality','outlook','adequacy','industry','transition','outcomes'];
const bands=[[30,33],[34,37],[38,40],[41,43],[44,46],[47,50],[51,53],[54,57],[58,61],[62,64],[65,67],[68,70]];
const datasets={monthly:'五省区用电',national:'全国用电',industry:'工业生产',sector:'分行业用电',climate:'气象与用电',cities:'多城市气温',project:'产业项目'};
const rounds=Array.from({length:41},(_,i)=>30+i);
const entries=Object.entries,arr=x=>Array.isArray(x)?x:[],txt=x=>typeof x==='string'?x.trim():'';
const number=Number.isFinite,ym=x=>/^(?:19|20)\d{2}-(0[1-9]|1[0-2])$/.test(x);
const date=x=>/^\d{4}-\d\d-\d\d$/.test(x)&&number(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const today=()=>new Date(Date.now()+28800000).toISOString().slice(0,10);
const fmt=(v,n=2)=>number(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:n,minimumFractionDigits:n}):'—';
const e=v=>String(v??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const clean=v=>typeof v==='string'&&/^[\s\uFEFF]*[=+\-@]/.test(v)?"'"+v:v;
const exportRows=(ctx,name,rows)=>ctx.csv(name,rows.map(row=>row.map(clean)));
const numMonth=x=>ym(x)?Number(x.slice(0,4))*12+Number(x.slice(5)):NaN;
const isPeriod=x=>typeof x==='string'&&ym(x)&&!x.endsWith('-01');
const after=x=>!ym(x)?'':x.endsWith('-12')?(Number(x.slice(0,4))+1)+'-02':x.slice(0,5)+String(Number(x.slice(5))+1).padStart(2,'0');
const sum=a=>a.reduce((s,x)=>s+x,0);
const cut=(s,n)=>String(s??'').slice(0,n);
const inline=s=>String(s??'').replace(/\s+/g,' ').trim();
const join=list=>list.filter(Boolean).join('、');
const message=(s,warning=false)=>'<p class="'+(warning?'lr-alert':'lr-note')+'">'+e(s)+'</p>';
const btn=(k,s,main=false,disabled=false)=>'<button type="button" data-gov="'+e(k)+'"'+(main?' class="lr-primary"':'')+(disabled?' disabled':'')+'>'+e(s)+'</button>';
const pane=(name,html)=>'<section class="lr-section"><h3>'+e(name)+'</h3>'+html+'</section>';
const wrap=s=>'<div class="lr-actions">'+s+'</div>';
const more=(title,body)=>'<details><summary>'+e(title)+'</summary>'+body+'</details>';
const cards=rows=>'<div class="lr-cards">'+rows.map(([a,b,c])=>'<div><small>'+e(a)+'</small><strong>'+e(b)+'</strong><span>'+e(c)+'</span></div>').join('')+'</div>';
const table=(head,rows,cell=e)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+head.map(x=>'<th scope="col">'+e(x)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((v,i)=>'<td>'+cell(v,i,row)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const select=(k,label,options,value)=>'<label>'+e(label)+'<select data-gov-field="'+e(k)+'">'+entries(options).map(([v,t])=>'<option value="'+e(v)+'"'+(v===String(value)?' selected':'')+'>'+e(t)+'</option>').join('')+'</select></label>';
const localHref=v=>typeof v==='string'&&/^#[a-zA-Z0-9_/-]+$/.test(v);
const href=(v,label)=>localHref(v)?'<a href="'+e(v)+'">'+e(label)+'</a>':e(label);
const value=(host,k)=>host.querySelector('[data-gov-field="'+k+'"]')?.value||'';
function download(name,content,mime){
  const url=URL.createObjectURL(new Blob([content],{type:mime+';charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name;a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
function bind(host,fn){
  host.onclick=event=>{
    const el=event.target.closest?.('button[data-gov]');
    if(!el||el.disabled)return;
    const notice=host.querySelector('[data-gov-message]');
    try{fn(el.dataset.gov,el)}catch(err){
      if(notice){notice.textContent=err.message;notice.className='lr-alert'}else throw err;
    }
  };
}
const receipt='<p role="status" aria-live="polite" data-gov-message></p>';
// 将计量差异、时点缺失、累计差分和字段错误分列，不用差分覆盖原值。
function auditLedger(env,threshold=.01,day=today()){
  if(!number(threshold)||threshold<0||threshold>1e5)throw Error('差额筛选值应在 0 至 100000 亿千瓦时之间。');
  const r=env.r||{},src=env.source||r.source||{},stats=[],details=[],models=[],examples=[];
  const edition=date(r.edition)?r.edition:day;
  for(const [id,place] of entries(regions)){
    const zone=r.areas?.[id]||{},rows=arr(zone.data),seen=new Map(),issues=[];
    const model=id==='cn'?src.national:arr(src.monthly?.regions).find(x=>x.id===id);
    let prev=null;
    for(const x of rows){
      const bad=[],combined=ym(x.ym)&&x.ym.endsWith('-02');
      const origin=txt(x.origin),ref=origin&&!/undefined|null/.test(origin)?origin:'';
      if(!isPeriod(x.ym))bad.push('统计期异常');
      if(seen.has(x.ym))bad.push('统计期重复');
      if(prev&&after(prev.ym)!==x.ym)bad.push('缺期或顺序异常');
      if(!number(x.ytd)||x.ytd<=0)bad.push('累计值异常');
      if(combined&&x.actual!=null)bad.push('1—2月重复列单月');
      if(!combined&&(!number(x.actual)||x.actual<=0))bad.push('单月值异常');
      if(!ref)bad.push('缺少来源');
      if(x.published&&(!date(x.published)||x.published.slice(0,7)<=x.ym||x.published>day||(x.key&&x.published>edition)))bad.push('资料日期异常');
      const can=!combined&&prev&&after(prev.ym)===x.ym&&number(x.ytd)&&number(prev.ytd);
      const change=can?x.ytd-prev.ytd:null;
      if(can&&change<=0)bad.push('累计未递增');
      const delta=can&&number(x.actual)?Number((change-x.actual).toFixed(6)):null;
      const flagged=number(delta)&&!x.residual&&Math.abs(delta)>0&&Math.abs(delta)>=threshold;
      const type=x.residual?'累计差分':combined?'1—2月合计':'单月列报';
      const notes=[...bad,flagged?'差额待核':'',!x.published?'无逐期日期':'',x.residual?'差分值不作独立实绩':''].filter(Boolean);
      const row={id,place,period:x.ym,type,actual:x.actual,ytd:x.ytd,change,delta,ref,published:x.published||'',flagged,bad,notes,source:x.key?'补录':'归档'};
      seen.set(x.ym,x);prev=x;details.push(row);issues.push(row);
    }
    stats.push({id,place,asOf:zone.asOf,count:rows.length,flags:issues.filter(x=>x.flagged).length,
      invalid:issues.filter(x=>x.bad.length).length,undated:issues.filter(x=>!x.published).length,
      residual:issues.filter(x=>x.type==='累计差分').length,source:id==='cn'?'国家能源局等逐期记录':join([model?.monthlyId,model?.ytdId])||'未列指标代码'});
    const history=arr(model?.tests),accepted=[],known=new Set();
    for(const t of history){
      const a=seen.get(t.ym),deny=[];
      if(known.has(t.ym))deny.push('检验月份重复');
      known.add(t.ym);
      if(!a||!number(a.actual)||a.actual<=0||a.residual||!isPeriod(t.ym)||t.ym.endsWith('-02'))deny.push('无独立单月值');
      if(!number(t.actual)||t.actual<=0||!number(t.predTrend)||!number(t.predWeatherCal))deny.push('数值缺失');
      if(number(a?.actual)&&Math.abs(a.actual-t.actual)>.005001)deny.push('与底表实绩不符');
      if(!arr(t.trendMonths).length||arr(t.trendMonths).some(k=>!ym(k)||k>=t.ym))deny.push('趋势参考期缺失或越界');
      const ape=n=>number(n)&&t.actual>0?100*Math.abs(n/t.actual-1):null;
      const weather=ape(t.predWeatherCal),trend=ape(t.predTrend);
      if(!number(t.apePct)||!number(weather)||Math.abs(t.apePct-weather)>.001)deny.push('误差列需要复算');
      const item={place,period:t.ym,actual:t.actual,trend,weather,note:join(deny)};
      examples.push(item);if(!deny.length)accepted.push(item);
    }
    const mean=k=>accepted.length?sum(accepted.map(x=>x[k]))/accepted.length:null;
    models.push({place,n:history.length,usable:accepted.length,first:accepted[0]?.period,last:accepted.at(-1)?.period,trend:mean('trend'),weather:mean('weather')});
  }
  const issues=details.filter(x=>x.bad.length),flags=details.filter(x=>x.flagged),undated=details.filter(x=>!x.published);
  return {stats,details,issues,flags,undated,models,examples,threshold,common:r.common||'',edition:r.edition||'',base:r.base||src.monthly?.asOf||''};
}
// 各表只核对可由归档字段直接验证的内容。分项资料按各自统计期和表内合计核对。
function inventory(env,a){
  const src=env.source||env.r?.source||{},list=[];
  const add=(k,period,n,problems,check,trace)=>{
    const asOf=src[k]?.asOf||'';
    list.push({k,title:datasets[k],asOf,period,n,problems,check,trace,consistent:!!n&&ym(a.base)&&asOf===a.base});
  };
  for(const k of ['monthly','national']){
    const data=a.details.filter(x=>x.source==='归档'&&((x.id==='cn')===(k==='national')));
    add(k,data.map(x=>x.period).sort().at(-1),data.length,data.filter(x=>x.bad.length).length,
      '连续性、单月与累计、来源字段',k==='monthly'?'分省指标代码。底表更新于 '+(src.monthly?.sourceUpdated||'日期待核'):'全国逐期发布日期与链接');
  }
  const industry=arr(src.industry?.regions).flatMap(z=>arr(z.facts).map(t=>({t,z})));
  add('industry',industry.map(x=>x.t.ym).sort().at(-1),industry.length,industry.filter(({t,z})=>
    !z.ivaId||!z.productId||!ym(t.ym)||!number(t.iva)||!number(t.output)||t.output<0).length,
  '指标代码、工业增加值同比、产品产量','产量资料日期 '+(src.industry?.outputDate||'待补'));
  const parts=arr(src.sector?.groups).flatMap(z=>arr(z.history).map(t=>({z,t})));
  add('sector',parts.map(x=>x.t.ym).sort().at(-1),parts.length,parts.filter(({z,t})=>{
    const v=arr(t.values);
    return !z.source||!ym(t.ym)||!number(t.total)||!v.length||v.length!==arr(z.names).length||
      v.some(n=>!number(n))||Math.abs(sum(v)-t.total)>(z.id==='cn'?2.001:.030001);
  }).length,'分项合计与本表总量','全国容差 2.001 亿千瓦时，广西、海南容差 0.030001 亿千瓦时');
  for(const k of ['climate','cities']){
    const z=src[k],units=k==='climate'?arr(z?.regions):arr(z?.regions).flatMap(x=>arr(x.sites));
    const n=numMonth(z?.metEnd)-numMonth(z?.metStart||z?.start)+1;
    add(k,z?.metEnd,units.length,units.filter(x=>arr(x.dd).length!==n||arr(x.dd).some(m=>arr(m).length!==3||!m.every(number))).length,
      '序列起止、长度、三列数值',k==='cities'?'按站点核对。人口权重来源与气象来源分列':'按地区核对。气象统计期可晚于电量');
  }
  const projects=arr(src.project?.plan);
  add('project',projects.map(x=>x.start).sort().at(-1),projects.length,projects.filter(x=>
    !ym(x.start)||!date(x.issued)||!/^https?:\/\//.test(x.url)||!number(x.kw)||x.kw<=0).length,
  '项目计划、资料日期、功率和链接','计划投产月属于情景假设，不作投产实绩');
  return list;
}
function revisions(r,events){
  const versions=new Map(),out=[];
  for(const x of arr(events)){
    if(!x.key||!date(x.published))continue;
    if(!versions.has(x.key))versions.set(x.key,[]);
    versions.get(x.key).push(x);
  }
  const show=x=>x?.fields?x.fields.slice(3,11).filter(Boolean).join(' / '):'—';
  for(const x of arr(r?.chosen)){
    const previous=(versions.get(x.key)||[]).filter(y=>y.published<x.published).sort((a,b)=>b.published.localeCompare(a.published))[0];
    out.push([x.kind,regions[x.id]||x.id,x.site||'—',x.ym,previous?.published||'—',show(previous),x.published,show(x),x.origin]);
  }
  return out;
}
const invHead=['资料','归档月','资料末期','记录或序列数','字段异常数','归档月核对','核对范围','来源及边界'];
const invRows=list=>list.map(x=>[x.title,x.asOf||'—',x.period||'—',x.n,x.problems,x.consistent?'一致':'待核',x.check,x.trace]);
const modelHead=['地区','原有样本','纳入复核','首期','末期','趋势法平均绝对百分比误差（%）','气象校正平均绝对百分比误差（%）'];
const modelRows=a=>a.models.map(x=>[x.place,x.n,x.usable,x.first||'—',x.last||'—',fmt(x.trend,3),fmt(x.weather,3)]);
const reviewHead=['地区','统计期','资料类型','用电口径','单月','累计','累计差分','差分减单月','核对提示','资料日期','来源或指标代码'];
const reviewRow=x=>[x.place,x.period,x.source,x.type,x.actual,x.ytd,x.change==null?null:+x.change.toFixed(6),x.delta,join(x.notes)||'未发现上述问题',x.published||'未列',x.ref||'待补'];
const revHead=['类别','地区','站点','统计期','前版日期','前版值','采用日期','采用值','来源'];
function board(ctx,a,inventoryList,revision){
  const usable=sum(a.models.map(x=>x.usable)),issues=inventoryList.filter(x=>!x.consistent||x.problems).length;
  const title='归档资料与当前月表核对';
  const summary='五省区共同统计至 '+(a.common||'待核')+'。全国及五省区共 '+a.details.length+' 条用电月表记录，'+a.flags.length+' 条单月与累计差分的绝对差值达到 '+a.threshold+' 亿千瓦时，'+a.undated.length+' 条未列逐期发布日期。';
  const payload={title,summary,metrics:[
    {name:'用电月表记录',value:a.details.length,unit:'条'},{name:'单月与累计差额待核',value:a.flags.length,unit:'条'},
    {name:'需检查归档表',value:issues,unit:'张'},{name:'历史重放纳入复核',value:usable,unit:'条'},
    {name:'采用补录',value:revision.length,unit:'条'}],
    source:'平台七张研究底表与当前采用的补录，归档月 '+(a.base||'待补'),
    limits:'差额可能来自统计口径、修订及取整。历史重放含事后天气信息，不能据此认定实际预测精度。'};
  const last=ctx.results(true)?.[47];
  if(!last||last.stale||entries(payload).some(([k,v])=>JSON.stringify(v)!==JSON.stringify(last[k])))ctx.publish(47,payload);
}
function renderAudit(host,ctx,env){
  const ledger=root.LabRolling?.packageContext?.()||{},events=[...arr(ledger.publicRows),...arr(ledger.local)];
  const revisionsList=revisions(env.r,events);
  const prev=ctx.get(47)||{};
  let threshold=number(prev.threshold)&&prev.threshold>=0&&prev.threshold<=100000?prev.threshold:.01;
  let area=Object.hasOwn(regions,prev.area)?prev.area:'all',mode='flagged',a,list,shown;
  function filter(){
    shown=a.details.filter(x=>(area==='all'||x.id===area)&&
      (mode==='all'||(mode==='flagged'&&x.flagged)||(mode==='invalid'&&x.bad.length)||(mode==='undated'&&!x.published)||(mode==='residual'&&x.type==='累计差分')))
      .sort((l,r)=>(Math.abs(r.delta||0)-Math.abs(l.delta||0))||String(r.period).localeCompare(String(l.period)));
    host.querySelector('[data-gov-rows]').innerHTML=message('命中 '+shown.length+' 条，按绝对差额从大到小排列。'+(shown.length>150?'页面仅列前 150 条，导出包含全部命中记录。':''))+
      (shown.length?table(reviewHead,shown.slice(0,150).map(reviewRow),(v,i)=>i===10&&/^https?:\/\//i.test(v)?'<a href="'+e(v)+'" rel="noopener noreferrer" target="_blank">资料页面</a>':e(v??'—')):'');
  }
  function draw(){
    a=auditLedger(env,threshold);list=inventory(env,a);
    const n=a.examples.filter(x=>!x.note).length,omitted=a.examples.filter(x=>x.note),maxGap=a.flags.slice().sort((x,y)=>Math.abs(y.delta)-Math.abs(x.delta))[0];
    const group=select('area','地区',{all:'全国及五省区',...regions},area)+select('mode','核对项',{flagged:'差额待核',invalid:'字段或时序异常',undated:'未列发布日期',residual:'累计差分列报',all:'全部记录'},mode);
    host.innerHTML=cards([['五省区共同期',a.common||'待核','本次使用的电量资料'],['用电月表',a.details.length+' 条','其中 '+a.issues.length+' 条字段或时序异常'],
      ['差额待核',a.flags.length+' 条','绝对差额达到 '+threshold+' 亿千瓦时'],['未列逐期日期',a.undated.length+' 条','归档更新日不替代发布日期']])+receipt+
      pane('单月电量与累计差分核对',
        message(maxGap?'筛选范围内最大绝对差额出现在'+maxGap.place+' '+maxGap.period+'。累计差分减去单月列报为 '+fmt(maxGap.delta,4)+' 亿千瓦时，请对照原始发布口径。':'当前没有达到差额筛选值的可比记录。')+
        message('1—2 月合并列在 02 期。3—12 月按当期累计减上期累计，与单月列报核对。累计反推值不参加差额筛选。差额可能涉及口径、修订或取整，保留原值。')+
        '<div class="lr-controls"><label>非零差额下限（亿千瓦时）<input data-gov-field="threshold" type="number" min="0" max="100000" step="any" value="'+e(threshold)+'"></label>'+btn('recalc','重新核对',true)+btn('auditCSV','导出核对底稿')+'</div>'+
        table(['地区','末期','条数','差额待核','字段异常','缺发布日期','累计反推','归档依据'],a.stats.map(x=>[x.place,x.asOf||'—',x.count,x.flags,x.invalid,x.undated,x.residual,x.source]))+
        '<div class="lr-controls">'+group+btn('filtered','导出筛选项')+'</div><div data-gov-rows></div>')+
      pane('七张研究底表与补录版本',table(invHead,invRows(list))+
        message('表内统计使用归档记录。气象按序列计，其他表按记录计。当前版本共采用 '+revisionsList.length+' 条补录，上一版仅查找同一类别、地区、统计期和站点的较早补录。')+
        (revisionsList.length?more('补录及修订对照',table(revHead,revisionsList.slice(0,120))+message('页面最多列出 120 条。完整明细可导出。')):'')+
        wrap(href('#data/updates','统一数据更新中心')+href('#load/updates','切换资料版本与补录')+href('#data/sources-nav','查找数据来源'))) +
      pane('预测模型历史重放证据',
        message('归档检验共 '+a.examples.length+' 条，纳入 '+n+' 条。按同一批有效样本复算趋势法和气象校正误差。校正值使用事后气象信息，不能将其作为实时预测精度。',true)+
        table(modelHead,modelRows(a))+
        message('要求目标期有独立单月列报，检验实绩与月表按两位小数相符，趋势参考期早于目标期，复算误差与原记录相差不超过 0.001 个百分点。未核实各期当时可获得的完整资料。')+
        (omitted.length?more('排除记录及原因',table(['地区','目标期','原因'],omitted.map(x=>[x.place,x.period,x.note]))):'')+
        wrap(ctx.link(37,'开展滚动回测')+href('#load/tracking','按留档日期核对实绩')+ctx.link(49,'转入简报')));
    filter();board(ctx,a,list,revisionsList);
  }
  draw();
  host.onchange=ev=>{
    const k=ev.target.dataset?.govField;
    if(!['area','mode'].includes(k))return;
    area=value(host,'area');mode=value(host,'mode');filter();
  };
  bind(host,k=>{
    if(k==='recalc'){
      const raw=value(host,'threshold'),next=Number(raw);
      if(!raw||!number(next)||next<0||next>1e5)throw Error('请填写 0 至 100000 之间的差额下限。');
      threshold=next;ctx.set(47,{threshold,area});draw();
    }
    if(k==='filtered')exportRows(ctx,'用电月表筛选结果.csv',[reviewHead,...shown.map(reviewRow)]);
    if(k==='auditCSV')exportRows(ctx,'资料与模型核对底稿.csv',[
      ['归档月',a.base,'资料版本',a.edition,'共同期',a.common,'非零差额下限（亿千瓦时）',threshold],
      ['统计口径','单月、累计、差分及差额均为亿千瓦时。1—2月合并。'],
      invHead,...invRows(list),[],reviewHead,...a.details.map(reviewRow),[],revHead,...revisionsList,[],
      ['归档历史重放，使用事后气象信息，不能作为实时预测精度'],modelHead,...modelRows(a),[],
      ['地区','统计期','检验实绩','趋势法绝对百分比误差（%）','气象校正绝对百分比误差（%）','排除原因'],...a.examples.map(x=>[x.place,x.period,x.actual,x.trend,x.weather,x.note])
    ]);
  });
}
// 按研究用途分组，沿用现有页面地址。新入口来自共享清单，不自行修改路由。
function categoryOf(path,round){
  if(round){
    if(round<=33)return 5;
    if(round<=37)return 3;
    if(round<=40)return 2;
    if(round===42)return 7;
    if(round<=43)return 4;
    if(round<=46)return 6;
    if(round<=53)return round===49?1:8;
    if(round<=57)return 3;
    if(round<=61)return 5;
    if(round<=64)return 2;
    if(round<=67)return 6;
    return round===70?8:1;
  }
  if(/^#(overview|briefs|short-term)$/.test(path))return 1;
  if(/^#(econ|tools\/(pe-|econ)|hotspot\/aidc|load\/industry)/.test(path))return 2;
  if(/^#(data\/|load\/(scenarios|updates))/.test(path))return 8;
  if(/^#(tools\/fuel|hotspot\/hormuz|load\/risk\/hydro|energy|supply|atlas)/.test(path))return 4;
  if(/^#(tools\/(flex-demand|green-power-carbon)|load\/match)/.test(path))return 6;
  if(/^#(policy|knowledge|trends|views)/.test(path))return 7;
  if(/^#(load\/(risk|compare|tracking\/execution)|tools\/(security|load-balance))/.test(path))return 5;
  return 3;
}
const hints={
  30:'燃煤到货、气量流量、储能充电和需求响应兑现',31:'气温、来水、外购电和延期的风险边界',
  32:'按省区、日期和小时查看缺口',33:'对照事件实绩，查找误判和漏判',
  34:'春节错期、基数和近期趋势',35:'气温敏感性、基础用电和经济因素',36:'产业项目、算力和新兴负荷增量',
  37:'分省、分提前期比较模型误差',38:'工业生产与用电变化',39:'电力与地区生产总值增速差异和弹性',40:'重点产业链用电贡献',
  41:'煤炭、原油和天然气量价',42:'文件查阅、政策比较和原文链接',43:'省区地图与跨期变化',
  44:'发电、用电与跨省受入排放',45:'供需约束、清洁替代和减排量',46:'顶峰、调峰和负荷资源',
  47:'归档、补录、来源和历史重放资料',48:'八个业务栏目和功能地址',49:'选用本次分析结果，编辑和导出简报',50:'版本、数据、结果和人工核验记录'
};
function catalog(pages,registry){
  const list=arr(pages).map(p=>({href:p.href,title:txt(p.title),page:txt(p.page),note:txt(p.description),group:categoryOf(p.href),round:null}));
  for(const p of arr(registry))if(rounds.includes(p.round)){
    list.push({href:'#load/lab/'+p.round,title:txt(p.title),page:txt(p.title),note:txt(p.description)||hints[p.round],stage:txt(p.group),group:categoryOf('',p.round),round:p.round});
  }
  return list;
}
// 关键词只用于当前目录筛选。兼容全角字符、常用业务称呼、页内地址与轮次。
const searchWords=[
  ['gdp','国内生产总值','地区生产总值'],['能源价格','能源量价','供给与价格','市场价格'],
  ['月度预测','月度用电','分月预测'],['用电量预测','用电预测','需求预测'],
  ['回测','回放','历史检验','样本外误差'],['算力','智算','数据中心','aidc'],
  ['气温','气象','天气'],['煤炭','电煤','燃煤','到煤','标煤'],['天然气','气电','供气'],
  ['水情','丰枯','来水','水电','水电丰枯','丰枯水情'],['产业用电','行业用电','分行业'],
  ['尖峰','负荷峰值','顶峰','削峰'],['需求响应','可调负荷','移峰'],['电碳','碳排放','碳排'],
  ['研究包','保存','恢复'],['研究专报','专报','简报'],['送电','送受电','受入','外购电'],['跨省','省间'],['互济','互援']
];
const subjectTerms={
  46:'储能 需求响应 调峰',49:'简报草稿 保存',50:'复核证据',53:'资料更新 批次',
  55:'春节 1—2月 1-2月 错位',56:'CDD HDD 气温 工业',57:'用电量预测 分省',
  62:'工业增加值 产品产量 监测',63:'GDP 单位GDP用电量 对比',64:'算力 数据中心 充换电 新能源汽车',
  65:'省间送受电 受端',66:'煤电替代 减排',67:'储能 需求侧 移峰',68:'研究包 进度',69:'草稿 研究成果 导出'
};
const registry=root.LabRoundRecords||(typeof module==='object'&&module.exports&&typeof require==='function'?require('./lab-records'):null);
const directoryTerm=s=>txt(s).slice(0,100).replace(/[\ud800-\udfff\u0000-\u001f]/gu,' ').trim();
function filterCatalog(list,g,words){
  const query=directoryTerm(words).normalize('NFKC').toLowerCase().replace(/第\s*(\d+)\s*轮/g,'第$1轮');
  const tokens=query.split(/[\s，,、]+/).filter(Boolean).map(t=>t==='燃料'?['燃料','电煤','燃煤','供气','天然气']:searchWords.find(pair=>pair.includes(t))||[t]);
  return list.filter(x=>{
    if(g&&x.group!==g)return false;
    if(!tokens.length)return true;
    const tag=x.round?'第'+x.round+'轮':'';
    const data=[groups[x.group-1],x.href,x.title,x.page,x.note,x.stage,x.aliases,hints[x.round],subjectTerms[x.round],tag,registry?.updateTerms?.(x.href)].join(' ').normalize('NFKC').toLowerCase();
    return tokens.every(names=>names.some(word=>data.includes(word)));
  });
}
function renderDirectory(host,ctx){
  // 业务检索与全站索引使用相同地址。旧版验收与自检仍按原始登记复验。
  const usable=(root.LabDirectory?.taskEntries?.()||catalog(ctx.pages,ctx.rounds)).filter(x=>x.title&&localHref(x.href));
  const changes=(title,list)=>more(title,table(['轮次','改进','操作','对应页面'],
    (list||[]).map(([n,name,paths,op])=>[n,name,op,paths]),
    (v,i)=>i===3?v.map(path=>{const item=usable.find(x=>x.href===path);return item?href(path,item.title):''}).filter(Boolean).join('、'):e(v)));
  let category=groups[ctx.category-1]?Number(ctx.category):0,shown=[];
  const choices=['全部',...groups].map((s,i)=>'<button type="button" data-gov="group" data-item="'+i+'" aria-pressed="'+(category===i)+'">'+
    e(s)+' <span data-lr-num></span></button>').join('');
  host.innerHTML='<section class="lr-section lr-browse" data-lr-browse><div class="lr-heading"><h3>按研究任务查找功能</h3>'+
    '<a data-lr-filter-link href="#load/lab/48">当前筛选链接</a></div>'+
    '<div class="lr-filter-row"><label>查找功能<input type="search" data-gov-field="search" maxlength="100" autocomplete="off" placeholder="名称、用途、轮次或地址，如 广东 燃料" aria-describedby="lr-keys"></label>'+
    btn('all','清空筛选')+btn('index','导出当前清单')+'</div>'+
    '<div class="lr-browse-groups" role="group" aria-label="业务栏目">'+choices+'</div>'+
    '<div class="lr-heading"><p data-gov-count role="status" aria-live="polite"></p>'+
    '<small id="lr-keys">多个词用空格隔开，按 Enter 打开首项，↑ ↓ 切换，Esc 返回搜索框。</small></div>'+
    changes('公开试用版改进与操作入口（第 91—100 轮）',registry?.trialUpdates)+
    changes('第 71—90 轮改进与对应入口',registry?.improvements)+

    receipt+'<div data-gov-results></div></section>';
  const field=host.querySelector('[data-gov-field="search"]');
  const results=host.querySelector('[data-gov-results]');
  const selection=host.querySelector('[data-lr-filter-link]');
  field.value=directoryTerm(ctx.query);
  function draw(){
    const q=directoryTerm(field.value),found=filterCatalog(usable,0,q);
    const route=i=>'#load/lab/48/'+i+(q?'?q='+encodeURIComponent(q):'');
    const subset=i=>found.filter(x=>!i||i===x.group);
    shown=category?subset(category):groups.flatMap((_,i)=>subset(i+1));
    selection.setAttribute?.('href',route(category));
    host.querySelector('[data-gov-count]').textContent=(groups[category-1]||'全部栏目')+'，共 '+shown.length+' 项。';
    host.querySelector('[data-gov="index"]').disabled=!shown.length;
    host.querySelectorAll('[data-gov="group"]').forEach(b=>{
      const index=Number(b.dataset.item),on=index===category;
      b.setAttribute('aria-pressed',String(on));b.classList.toggle('lr-primary',on);
      const marker=b.querySelector?.('[data-lr-num]');
      if(marker)marker.textContent=subset(index).length;
    });
    if(!shown.length){
      results.innerHTML=found.length?message('本栏目没有匹配项。其他栏目共找到 '+found.length+' 项。')+btn('widen','在全部栏目查看'):
        message('没有匹配的功能。可缩短关键词，或输入“回测”“供气”“第 59 轮”等词组。');
      return;
    }
    results.innerHTML=groups.map((label,i)=>{
      const rows=shown.filter(x=>x.group===i+1);
      if(!rows.length)return '';
      const cells=rows.map(x=>{
        const updates=(registry?.improvementsFor?.(x.href)||[]).filter(([n])=>q.normalize('NFKC').replace(/\s/g,'').includes('第'+n+'轮'));
        const tag=updates.length?updates.map(([n,t])=>'第 '+n+' 轮 · '+t).join('、'):x.round?'第 '+x.round+' 轮'+(x.stage?' · '+x.stage:''):x.page!==x.title?x.page:'';
        return '<li><a data-lr-hit href="'+e(x.href)+'"><span><b>'+e(x.title)+'</b>'+(tag?'<small>'+e(tag)+'</small>':'')+
          '</span><span>'+e(x.note)+'</span><code>'+e(x.href)+'</code></a></li>';
      });
      return '<section><h4><a href="'+e(route(i+1))+'">'+e(label)+'</a> · '+rows.length+' 项</h4><ul>'+cells.join('')+'</ul></section>';
    }).join('')+btn('find','返回查找功能');
  }
  draw();
  host.oninput=ev=>{if(ev.target.dataset?.govField==='search')draw()};
  host.querySelector('[data-lr-browse]').onkeydown=ev=>{
    if(ev.isComposing||ev.keyCode===229||ev.altKey||ev.metaKey||ev.ctrlKey||ev.shiftKey)return;
    const search=ev.target===field;
    if(ev.key==='Escape'){
      ev.preventDefault();
      if(search){field.value='';draw()}
      field.focus();return;
    }
    if(!['ArrowDown','ArrowUp','Enter'].includes(ev.key))return;
    const hits=Array.from(results.querySelectorAll('[data-lr-hit]')),i=hits.indexOf(ev.target);
    if(ev.key==='Enter'){
      if(search&&hits.length){ev.preventDefault();hits[0].click()}
    }else if(search||i>=0){
      ev.preventDefault();
      const n=i+(ev.key==='ArrowDown'?1:-1);
      if(n<0)field.focus();else hits[n]?.focus();
    }
  };
  bind(host,(k,b)=>{
    if(k==='group'){category=Number(b.dataset.item);draw()}
    if(k==='widen'){category=0;draw();field.focus?.()}
    if(k==='all'){category=0;field.value='';draw();field.focus?.()}
    if(k==='find')field.focus?.();
    if(k==='index'&&shown.length)exportRows(ctx,'业务栏目与功能清单.csv',[['栏目','功能','用途','页面','地址'],...shown.map(x=>[groups[x.group-1],x.title,x.note,x.page,x.href])]);
  });
}
// 简报只取有来源、有时点且仍有效的业务结果。标题和分析文字可编辑，数值证据始终从原结果重取。
const business=rounds.filter(k=>k<=47||k>=51&&k<=67);
const displayStamp=s=>typeof s==='string'&&number(Date.parse(s))?new Date(Date.parse(s)+28800000).toISOString().slice(0,16).replace('T',' '):'未记时间';
function token(value){
  const data=JSON.stringify(value);let t=2166136261;
  for(let i=0;i<data.length;i++)t=Math.imul(t^data.charCodeAt(i),16777619);
  return (t>>>0).toString(16).padStart(8,'0');
}
const scalar=v=>number(v)||(typeof v==='string'&&!!txt(v)&&!/^(?:nan|[+-]?infinity|undefined|null)$/i.test(txt(v)));
function evidence(results,registry){
  return business.map(round=>{
    const x=results?.[round],present=!!x,stale=!!x?.stale;
    const label=arr(registry).find(a=>a.round===round)?.title||hints[round];
    const metrics=arr(x?.metrics),problem=[];
    if(!present)problem.push('未生成');
    else{
      if(stale)problem.push('结果已过期');
      if(!txt(x.title)||!txt(x.summary))problem.push('缺标题或摘要');
      if(!txt(x.source))problem.push('未注明依据');
      if(!txt(x.limits))problem.push('未注明适用范围');
      if(displayStamp(x.savedAt)==='未记时间')problem.push('无生成时间');
      if(!Array.isArray(x.metrics)||metrics.some(m=>!txt(m?.name)||!scalar(m?.value)||typeof m.unit!=='string'))problem.push('指标字段不完整');
    }
    const key=present?token([round,x.savedAt,x.title,x.summary,x.source,x.limits,metrics]):'';
    return {round,label,present,key,stale,ready:!problem.length,problem,metrics,x};
  });
}
function chapter(row){
  return {key:row.key,selected:true,title:cut(txt(row.x?.title),120),body:cut(txt(row.x?.summary),2500),note:''};
}
function configureDraft(saved,data){
  const sections={};
  for(const row of data){
    const old=saved?.sections?.[row.round];
    if(old&&typeof old.key==='string'){
      sections[row.round]={key:old.key,selected:old.selected===true,title:cut(old.title,120),body:cut(old.body,2500),note:cut(old.note,800)};
    }else if(row.ready)sections[row.round]=chapter(row);
  }
  return {title:cut(saved?.title??'能源电力供需研究简报',120),period:cut(saved?.period??'',100),
    intro:cut(saved?.intro,2000),closure:cut(saved?.closure,2000),sections};
}
function reportData(draft,rows){
  const sections=[],expired=[];
  for(const row of rows){
    const part=draft.sections[row.round];
    if(!part?.selected)continue;
    if(!row.ready||part.key!==row.key){expired.push(row.round);continue}
    if(!txt(part.title)||!txt(part.body))throw Error('请填写第 '+row.round+' 轮的栏目标题和正文。');
    sections.push({round:row.round,title:txt(part.title),body:txt(part.body),note:txt(part.note),
      metrics:row.metrics,source:row.x.source,limits:row.x.limits,savedAt:row.x.savedAt});
  }
  if(expired.length)throw Error('第 '+expired.join('、')+' 轮结果已变化或失效。请重新取数或取消勾选，并核对前言及结尾。');
  if(!txt(draft.title))throw Error('请填写简报标题。');
  if(!sections.length)throw Error('至少选择一项有效业务结果后再导出。');
  return {title:txt(draft.title),period:txt(draft.period),intro:txt(draft.intro),closure:txt(draft.closure),sections};
}
function briefTable(r){
  const header=['轮次','分析栏目','指标','数值','单位','依据','适用范围','结果时间（东八区）'];
  return [header,...r.sections.flatMap(s=>(s.metrics.length?s.metrics:[{name:'定性分析',value:'',unit:''}])
    .map(m=>[s.round,s.title,m.name,m.value,m.unit,s.source,s.limits,displayStamp(s.savedAt)]))];
}
const textHTML=s=>e(s).replace(/\r?\n/g,'<br>');
// 正文控制有效位数，指标 CSV 和研究包保留原数值。
const metricText=v=>!number(v)?v:Math.abs(v)>0&&Math.abs(v)<0.001?Number(v.toPrecision(3)).toString():v.toLocaleString('zh-CN',{maximumFractionDigits:4});
function article(r){
  return '<article><h1>'+e(r.title)+'</h1>'+(r.period?'<p>'+e(r.period)+'</p>':'')+'<p><small>研究草稿 · 结果时间均为东八区</small></p>'+
    (r.intro?'<p>'+textHTML(r.intro)+'</p>':'')+r.sections.map((s,i)=>'<section><h2>'+(i+1)+'　'+e(s.title)+'</h2>'+
    '<p>'+textHTML(s.body)+'</p>'+(s.note?'<p>'+textHTML(s.note)+'</p>':'')+
    (s.metrics.length?table(['指标','数值','单位'],s.metrics.map(m=>[m.name,metricText(m.value),m.unit])):'')+
    '<p class="meta">第 '+s.round+' 轮 · '+e(displayStamp(s.savedAt))+'<br>资料依据　'+textHTML(s.source)+'<br>适用范围　'+textHTML(s.limits)+'</p></section>').join('')+
    (r.closure?'<h2>后续核对事项</h2><p>'+textHTML(r.closure)+'</p>':'')+'</article>';
}
function reportHTML(r){
  return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'"><title>'+e(r.title)+'</title>'+
    '<style>body{max-width:850px;margin:auto;padding:30px;color:#183439;font:16px/1.85 system-ui,"Microsoft YaHei",sans-serif;overflow-wrap:anywhere}h1{margin:0;color:#0e404b;border-top:5px solid #146961;padding-top:16px;line-height:1.4}h2{color:#135e58;font-size:21px;margin-top:32px;break-after:avoid}p{margin:9px 0}table{width:100%;border-collapse:collapse}td,th{text-align:left;padding:6px 12px;border-bottom:1px solid #cbd8da}th{background:#e9f4f0}td:nth-child(2){font-variant-numeric:tabular-nums}tr,.meta{break-inside:avoid}.meta,small{color:#50656b;font-size:14px}@media print{body{padding:0;font-size:11pt}@page{margin:18mm}}</style></head><body>'+
    article(r)+'</body></html>';
}
const md=s=>e(s).replace(/([\\\x60*_{}\[\]()#+.!|~>-])/g,'\\$1').replace(/\r?\n/g,'  \n');
function reportMD(r){
  const b=['# '+md(inline(r.title)),md(r.period),'研究草稿 · 结果时间均为东八区',md(r.intro)];
  r.sections.forEach((s,i)=>{
    b.push('## '+(i+1)+'　'+md(inline(s.title)),md(s.body),md(s.note));
    if(s.metrics.length)b.push(['| 指标 | 数值 | 单位 |','| --- | ---: | --- |',...s.metrics.map(m=>'| '+[m.name,metricText(m.value),m.unit].map(x=>md(inline(x))).join(' | ')+' |')].join('\n'));
    b.push('第 '+s.round+' 轮 · '+displayStamp(s.savedAt)+'  \n资料依据　'+md(s.source)+'  \n适用范围　'+md(s.limits));
  });
  if(r.closure)b.push('## 后续核对事项',md(r.closure));
  return b.filter(Boolean).join('\n\n')+'\n';
}
const input=(id,title,v,n,lines=0)=>'<label style="display:grid;gap:6px;margin:.5em 0;min-width:0">'+e(title)+
  (lines?'<textarea data-gov-field="'+id+'" style="font:inherit;width:100%;box-sizing:border-box;resize:vertical;padding:.6em" rows="'+lines+'" maxlength="'+n+'">'+e(v)+'</textarea>':
  '<input style="box-sizing:border-box;max-width:100%" data-gov-field="'+id+'" maxlength="'+n+'" value="'+e(v)+'">')+'</label>';
function renderBrief(host,ctx){
  const live=()=>evidence(ctx.results(true),ctx.rounds);
  let rows=live(),draft=configureDraft(ctx.get(49),rows);
  function capture(){
    for(const k of ['title','period','intro','closure'])draft[k]=value(host,k);
    for(const [round,s] of entries(draft.sections)){
      const check=host.querySelector('[data-gov-check="'+round+'"]');
      if(!check)continue;
      s.selected=check.checked;
      for(const k of ['title','body','note'])s[k]=value(host,k+round);
    }
  }
  function draw(){
    const used=rows.filter(x=>draft.sections[x.round]),excluded=rows.filter(x=>!draft.sections[x.round]);
    const fresh=rows.filter(x=>x.ready&&draft.sections[x.round]?.key===x.key);
    host.innerHTML=pane('选择研究结果，编辑简报',
      message('可选 '+fresh.length+' 项结果。标题和正文可改写，指标、资料依据与适用范围随原结果保留。已过期的栏目须重新取数或取消勾选。')+
      input('title','简报标题',draft.title,120)+input('period','研究期和范围',draft.period,100)+input('intro','前言（选填）',draft.intro,2000,3)+
      (used.length?used.map(row=>{
        const i=row.round,s=draft.sections[i],changed=!row.ready||row.key!==s.key;
        const verdict=changed?message('已保存的文字对应旧结果。'+(row.ready?'点击重新取数，将替换本栏标题和正文，原补充说明也会清空。':join(row.problem)+'。需返回原页面重算。'),true):'';
        return '<section class="lr-section"><label><input type="checkbox" data-gov-check="'+i+'"'+(s.selected?' checked':'')+'> 第 '+i+' 轮　'+e(row.label)+'</label>'+
          verdict+wrap(ctx.link(i,'核对原结果')+(row.ready&&changed?btn('refresh'+i,'重新取数'):'') )+
          '<details'+(changed?' open':'')+'><summary>编辑本栏 · '+e(s.title)+'</summary>'+input('title'+i,'栏目标题',s.title,120)+
          input('body'+i,'分析正文',s.body,2500,4)+input('note'+i,'补充说明（选填）',s.note,800,2)+
          (!changed?message('结果时间 '+displayStamp(row.x.savedAt)+'。'+row.x.source+'。'+row.x.limits)+
            (row.metrics.length?table(['指标','数值','单位'],row.metrics.map(m=>[m.name,metricText(m.value),m.unit])):''):'')+'</details></section>';
      }).join(''):message('尚无有效业务结果。先从下方选择专题并完成计算，再返回本页。',true))+
      (excluded.length?more('未生成或待重算的专题（'+excluded.length+'）',table(['业务专题','当前情况'],excluded.map(x=>[x.round,join(x.problem)]),
        (v,i)=>i===0?ctx.link(v,'第 '+v+' 轮 · '+rows.find(x=>x.round===v).label):e(v))):'')+
      input('closure','后续核对事项（选填）',draft.closure,2000,3)+
      wrap(btn('preview','预览简报',true)+btn('save','保留草稿')+btn('md','导出可编辑 Markdown')+btn('html','导出打印版 HTML')+btn('metrics','导出指标 CSV'))+
      message('保留草稿后，仍须在工作台纳入研究包并保存完整文件。页面刷新前请导出需要的成果。')+receipt+'<div data-gov-preview></div>');
  }
  draw();
  function retain(){
    ctx.editing?.(true);
    ctx.set(49,JSON.parse(JSON.stringify(draft)));
    ctx.editing?.(false);
  }
  host.oninput=()=>{
    host.querySelector('[data-gov-preview]').innerHTML='';
    const info=host.querySelector('[data-gov-message]');
    try{capture();retain();info.textContent='已暂存在当前标签页。刷新或关闭前请纳入研究包并保存文件。'}
    catch(err){info.textContent='未能暂存，请先保留文字。'+err.message}
  };
  bind(host,k=>{
    capture();
    if(k.startsWith('refresh')){
      const i=Number(k.slice(7));rows=live();const row=rows.find(x=>x.round===i);
      if(!row?.ready)throw Error('本栏没有可用结果，请返回专题重算。');
      draft.sections[i]=chapter(row);retain();draw();return;
    }
    if(k==='save'){
      retain();
      host.querySelector('[data-gov-message]').textContent='已保留当前文字与勾选状态。请在工作台纳入研究包并保存。';return;
    }
    const report=reportData(draft,live()),name='供需研究简报_'+today();
    if(k==='preview'){
      const box=host.querySelector('[data-gov-preview]');box.innerHTML=article(report);box.scrollIntoView?.({block:'start'});
    }
    if(k==='md')download(name+'.md',reportMD(report),'text/markdown');
    if(k==='html')download(name+'.html',reportHTML(report),'text/html');
    if(k==='metrics')exportRows(ctx,name+'_指标.csv',briefTable(report));
  });
}
const manual=[
  ['build','整站构建与回归','记录受检版本、运行环境、测试范围、失败项和日志位置。'],
  ['browser','浏览器与屏幕适配','在桌面和窄屏检查首页、八个栏目、输入、图表、返回及下载。'],
  ['recover','研究包保存与恢复','在独立标签页恢复完整研究包，核对资料版本、参数、可复算结果和草稿。'],
  ['review','研究口径与原始出处抽查','核对实际资料、教学假设、关键结论与原始表，注明未核实事项。'],
  ['archive','版本归档与边界确认','记录本地版本号、变更清单、复核范围、留存位置及待办。']
];
function inspect(env,ctx,manifest){
  const audit=auditLedger(env),datasets=inventory(env,audit),list=catalog(ctx.pages,ctx.rounds),registry=arr(ctx.rounds);
  const businessRows=evidence(ctx.results(true),registry),fresh=businessRows.filter(x=>x.ready),expired=businessRows.filter(x=>x.stale);
  const seen=new Set(),invalid=[];
  for(const r of list){
    if(!r.title||!localHref(r.href)||seen.has(r.href))invalid.push(r.href||'地址缺失');
    seen.add(r.href);
  }
  const absent=rounds.filter(i=>registry.filter(x=>x?.round===i&&x.stage===bands.findIndex(([lo,hi])=>i>=lo&&i<=hi)+1&&txt(x.title)).length!==1);
  const empty=groups.filter((_,i)=>!list.some(x=>x.group===i+1));
  const files=modules.map(id=>'stage-'+id+'.js').map(f=>[f,typeof manifest?.[f]==='string'?manifest[f]:'']);
  const covered=files.filter(([k,v])=>v.startsWith('./'+k.slice(0,-3)+'.')&&/\.[a-f0-9]{12,64}\.js$/i.test(v));
  const draft=ctx.get(49),obsolete=businessRows.filter(x=>draft?.sections?.[x.round]?.selected&&(!x.ready||draft.sections[x.round].key!==x.key));
  const selected=businessRows.filter(x=>draft?.sections?.[x.round]?.selected);
  const rows=[],check=(name,ok,detail,route)=>rows.push([name,ok?'本项相符':'待核',detail,route]);
  check('工作台轮次登记',!absent.length&&registry.length===rounds.length,'共登记 '+registry.length+' 项。'+(absent.length?'待核轮次 '+absent.join('、'):'按 30 至 70 轮检查阶段和名称。'),'#load/lab/48');
  check('功能索引',!invalid.length&&!empty.length&&arr(ctx.pages).length>=50&&!absent.length,'收录 '+list.length+' 项，缺名、重复或无效地址 '+invalid.length+' 项，空栏目 '+empty.length+' 个。未逐页打开。','#load/lab/48');
  check('阶段脚本清单',covered.length===modules.length,'当前页面脚本清单中识别到 '+covered.length+' 个带版本摘要的阶段文件，仅核对登记。','#load/lab/50');
  const diff=datasets.filter(x=>!x.consistent||x.problems);
  check('七份归档表',!diff.length,diff.length?'需核对 '+join(diff.map(x=>x.title)):'均有记录，归档月一致，指定字段检查未发现异常。','#load/lab/47');
  const absentRows=audit.stats.filter(x=>!x.count);
  check('月表字段与接续',!absentRows.length&&!audit.issues.length,'缺资料地区 '+absentRows.length+' 个，需检查字段或时序的记录 '+audit.issues.length+' 条。','#load/lab/47');
  check('历史发布日期',!!audit.details.length&&!audit.undated.length,'未列逐期发布日期 '+audit.undated.length+' 条。','#load/lab/47');
  check('单月与累计口径',!!audit.details.length&&!audit.flags.length,'绝对差额达到 0.01 亿千瓦时的记录 '+audit.flags.length+' 条，需查明差异。','#load/lab/47');
  const n=audit.examples.filter(x=>x.note).length;
  check('历史重放样本可核性',!n&&audit.models.every(x=>x.usable>0),'共 '+audit.examples.length+' 条，排除 '+n+' 条。这里只核对样本依据与误差计算。','#load/lab/47');
  const available=businessRows.filter(x=>x.present).length;
  check('本次业务结果',fresh.length>0&&fresh.length===available,'本次 '+available+' 项结果中 '+fresh.length+' 项证据字段完整，过期 '+expired.length+' 项。仅检查已生成的结果。','#load/lab/49');
  check('简报草稿关联',!!selected.length&&!obsolete.length,'已选 '+selected.length+' 项，关联结果变化或失效 '+obsolete.length+' 项。','#load/lab/49');
  const version=token([files,list.map(x=>[x.href,x.title]),audit.common,audit.edition,audit.details.map(x=>[x.id,x.period,x.actual,x.ytd,x.published,x.ref]),businessRows.map(x=>[x.key,x.ready]),draft||null]);
  return {rows,files,businessRows,version,common:audit.common,edition:audit.edition,base:audit.base};
}
function acceptance(info,history){
  return manual.map(([k,name,help])=>{
    const x=history?.[k]||{};
    const complete=['pass','issue'].includes(x.outcome)&&txt(x.reviewer)&&date(x.date)&&x.date<=today()&&txt(x.proof);
    const status=!complete?'尚无完整记录':x.version!==info.version?'版本变化，需复核':x.outcome==='issue'?'人工记录有问题':'人工记录通过，待查证';
    return [name,status,txt(x.reviewer),txt(x.date),txt(x.proof),txt(x.version),help];
  });
}
const humanHead=['人工复核项','证据状态','复核人','复核日期','证据位置或说明','记录标识','需核实内容'];
function renderAcceptance(host,ctx,env){
  let history=ctx.get(50)||{};
  const current=()=>inspect(env,ctx,root.LabScriptManifest);
  let info=current();
  function draw(){
    const notes=acceptance(info,history),open=info.rows.filter(r=>r[1]==='待核').length;
    const records=notes.filter(x=>x[1]==='人工记录通过，待查证').length;
    const proofRows=info.businessRows.map(x=>[x.round,x.present?displayStamp(x.x.savedAt):'—',x.metrics.length,
      x.ready?'证据字段齐全':join(x.problem),x.present?txt(x.x.source)||'待补':'—']);
    host.innerHTML=cards([['资料共同期',info.common||'待核','五省区用电台账'],['自动检查待核',open+' / '+info.rows.length,'仅检查当前可读内容'],
      ['人工记录',records+' / '+manual.length,'本版登记通过，需核实证据']])+
      pane('本地研究版核对清单',message('本页不执行整站构建、浏览器测试、外部来源核验或上线验收。静态清单、资料检查和人工登记分开列示。',true)+
      message('当前核对标识 '+info.version+'。根据阶段脚本清单、功能索引、月表、研究结果和已保留草稿生成，仅用于区分本次记录。')+
      wrap(btn('review','重新检查',true)+btn('report','导出核对清单')+btn('manifest','导出本地核对记录'))+receipt+
      table(['检查项','本次状态','证据与限制','查看'],info.rows,(v,i)=>i===3?href(v,'查看'):e(v))+
      more('阶段文件版本',table(['文件','当前页面登记的路径'],info.files.map(([f,u])=>[f,u||'未提供打包清单'])))+
      more('研究结果证据',table(['业务专题','结果时间','指标数','字段核对','依据'],proofRows,(v,i)=>i===0?ctx.link(v,'第 '+v+' 轮 · '+info.businessRows.find(x=>x.round===v).label):e(v))))+
      pane('人工复核记录',message('逐项登记实际检查情况与证据。资料或结果变化后，旧记录会标记为待复核。导出文件含复核信息和来源说明，请注意保管。')+
      manual.map(([k,title,hint],i)=>{
        const x=history[k]||{};
        return more(title+' · '+notes[i][1],message(hint)+'<div class="lr-controls">'+
          select('out'+k,'复核结果',{pending:'尚未检查',pass:'实际检查通过',issue:'发现问题'},x.outcome||'pending')+
          input('who'+k,'复核人',x.reviewer||'',60)+'<label>复核日期<input type="date" max="'+today()+'" value="'+e(x.date||'')+'" data-gov-field="day'+k+'"></label></div>'+
          input('proof'+k,'证据位置、检查范围和待办',x.proof||'',1200,3)+wrap(btn('log-'+k,'登记本项复核')));
      }).join('')+message('记录仅在本标签页生效，需将本轮纳入研究包并保存后才能恢复。'));
  }
  const findings=()=>{
    const data=current();
    if(info.version!==data.version)throw Error('资料或研究结果已经改变，请先重新检查。');
    return data;
  };
  draw();
  bind(host,(k,el)=>{
    if(k==='review'){info=current();draw();return}
    if(k.startsWith('log-')){
      const key=k.slice(4);
      if(!manual.some(x=>x[0]===key))return;
      const data=findings();
      const x={outcome:value(host,'out'+key),reviewer:txt(value(host,'who'+key)),date:value(host,'day'+key),proof:txt(value(host,'proof'+key)),version:data.version};
      if(!['pass','issue'].includes(x.outcome)||!x.reviewer||!date(x.date)||x.date>today()||!x.proof)throw Error('请填写复核结果、复核人、实际日期和证据说明。');
      const next={...history,[key]:x};ctx.set(50,next);history=next;
      const line=acceptance(info,history).find((v,i)=>manual[i][0]===key);
      const summary=el.closest('details')?.querySelector('summary');
      if(summary)summary.textContent=line[0]+' · '+line[1];
      host.querySelector('[data-gov-message]').textContent='已登记“'+line[0]+'”。请重新检查以刷新汇总，再纳入研究包并保存。';
    }
    if(k==='report'||k==='manifest'){
      const data=findings(),human=acceptance(data,history);
      const state=data.businessRows.map(x=>[x.round,x.label,x.ready?'证据字段齐全':join(x.problem),displayStamp(x.x?.savedAt),x.metrics.length]);
      const at=new Date().toISOString();
      if(k==='report')exportRows(ctx,'本地研究版核对清单.csv',[['检查时间',at,'资料共同期',data.common,'核对标识',data.version],
        ['范围','限当前可读数据、静态登记及人工证据，不含上线验收结论。'],['检查项','状态','证据与限制','页内地址'],...data.rows,
        [],['文件','版本路径'],...data.files,[],['轮次','专题','状态','生成时间（东八区）','指标数'],...state,[],humanHead,...human]);
      else download('本地研究版核对记录_'+today()+'.json',JSON.stringify({kind:'lab-local-review-v1',at,version:data.version,common:data.common,edition:data.edition,
        scope:'仅限当前可读资料与人工登记，不含整站复测结论。',checks:data.rows,files:data.files,results:state,manual:[humanHead,...human]},null,2),'application/json');
    }
  });
}
async function mount(host,ctx){
  host.onclick=host.onchange=host.oninput=null;
  try{
    if(ctx.round===48)return renderDirectory(host,ctx);
    if(ctx.round===49)return renderBrief(host,ctx);
    if(ctx.round!==47&&ctx.round!==50)throw Error('请选择资料核对、栏目索引、简报或验收清单。');
    host.innerHTML=message('正在核对归档资料与当前采用的补录。');
    const env=await ctx.research();
    if(host.isConnected===false)return;
    if(ctx.round===47)return renderAudit(host,ctx,env);
    return renderAcceptance(host,ctx,env);
  }catch(err){
    host.innerHTML=message('无法完成本次核对。'+err.message,true)+wrap(href('#load/updates','检查月度资料')+ctx.link(48,'返回业务栏目'));
  }
}
return {mount,auditLedger,inventory,revisions,catalog,filterCatalog,evidence,configureDraft,reportData,briefTable,reportMD,reportHTML,inspect,acceptance,groups};
});
