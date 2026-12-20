/* 预测台账界面。台账、研究包和补录共用同一标签页内存。 */
(function(root){
'use strict';
const L=root.LabRolling,R=root.MonthlyRegister,F=root.RollingForecast,S=root.ResearchScenarios;
const UI=root.LabScenarioUI,J=root.ForecastLog,ws=UI.workspace;
const esc=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const fmt=(v,n=2)=>Number.isFinite(v)?(Math.abs(v)<.5*10**(-n)?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const sign=v=>(v>=.005?'+':'')+fmt(v);
const pct=v=>Number.isFinite(v)?fmt(v)+'%':'—';
const typ=b=>b.type==='formal'?'正式':'试算';
const stamp=e=>J.time(e.body.created)+' · '+typ(e.body)+' · '+e.body.scheme+' · '+e.id.slice(0,6);
const method=(o,id)=>S.methods[id==='cn'?o.national:o.method];
const title=id=>J.names[id];
const link=(key,label)=>'<a href="#'+key+'">'+label+' →</a>';
const button=(key,label,primary=false)=>'<button type="button" data-fl-act="'+key+'"'+(primary?' class="rr-main"':'')+'>'+label+'</button>';
const select=(key,label,value,items)=>'<label>'+label+'<select data-fl="'+key+'">'+Object.entries(items).map(([v,text])=>
  '<option value="'+esc(v)+'"'+(String(value)===v?' selected':'')+'>'+esc(text)+'</option>').join('')+'</select></label>';
const group=html=>'<div class="rr-actions">'+html+'</div>';
const note=html=>'<p class="rr-note">'+html+'</p>';
const section=(label,html)=>'<section class="rr-section"><h3>'+label+'</h3>'+html+'</section>';
const fold=(label,html)=>'<details><summary>'+label+'</summary>'+html+'</details>';
const table=(head,rows)=>'<div class="rr-scroll" tabindex="0"><table><thead><tr>'+head.map(h=>'<th>'+esc(h)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const cards=items=>'<div class="rr-cards">'+items.map(([a,b,c])=>'<div><span>'+esc(a)+'</span><b>'+esc(b)+'</b><small>'+esc(c)+'</small></div>').join('')+'</div>';
const state={id:'sum',basis:'first',selected:'',against:'',ym:'',mode:'single',lead:0,periods:0,tab:'check',kind:'formal'};
const views={check:'逐期核对',balance:'供需实绩回测',execution:'送受电执行复盘',change:'版本变化',score:'方法评价'};
function download(text,name,type){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'}));
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
const filename=entries=>'预测台账_'+J.time(entries.at(-1).body.created).replace(/[- :]/g,'')+'_'+entries.length+'版.json';
function header(r,entries,pending){
  const o=L.book.options,history=r.edition!=='latest';
  const type=history?'trial':state.kind;
  return '<section class="fl-create"><div class="fl-heading"><div><h3>留存当前预测</h3><p>'+esc(L.book.title)+'　全国 '+r.areas.cn.asOf+
    ' · '+method(o,'cn')+'　五省区共同期 '+r.common+' · '+method(o,'sum')+'</p></div><div class="fl-count">已留档 <b>'+entries.length+'</b> 版</div></div>'+
    (pending?note('还有补录尚未核对，请先到'+link('data/updates','统一数据更新中心')+'应用或取消。'):
    '<div class="fl-form">'+select('kind','版本用途',type,history?{trial:'研究试算'}:{formal:'正式预测',trial:'研究试算'})+
    '<label>调整说明（选填）<textarea data-fl-note rows="1" maxlength="300" placeholder="例如，调整广东产业项目投产月份"></textarea></label>'+
    button('freeze',type==='formal'?'正式留档并下载':'保存试算并下载',true)+'</div>')+
    note(history?'正在查看历史资料版本，仅可保存试算。切换到最新资料后可正式留档。':
      '一次保存全国、五省区合计及五地各自预测。仅在目标期开始前留存的正式预测参与评价。起报期和目标期相同时取首版。')+
    (pending?'':'<label class="sr-check"><input type="checkbox" data-fl-supply checked>同步留存迎峰推演，含五省区供需月表、送受电计划、机组计划和已采用的校准资料</label>')+
    '<div class="fl-tools">'+button('balance','供需实绩回测')+button('execution','送受电执行复盘')+(entries.length?button('log','导出完整台账')+button('csv','导出核对表'):'')+
    '<label class="rr-file">合并台账 JSON<input type="file" data-fl-file aria-label="合并台账 JSON" accept=".json,application/json"></label>'+
    link('data/updates','补录实绩')+link('load/scenarios','保存或恢复研究包')+'</div>'+
    '<small>浏览器刷新会清空当前会话。台账包含假设和预测，保留补录原值及全部方案请保存研究包。文件仅在本地处理。</small></section>';
}
function preview(r){
  const o=L.book.options,all=J.ids.map(id=>S.calculate(r,o,id));
  const rows=all.map(q=>{
    const x=q.rows[0],first=q.rows.find(z=>J.issue({type:'formal',created:new Date().toISOString()},z.ym)==='事前预测');
    return [title(q.id),q.asOf,F.label(x.ym),fmt(x.value),first?F.label(first.ym):'—',fmt(q.current),fmt(q.future)];
  });
  return section('当前方案预览 · 尚未留档',
    (o.projectRevisions?UI.projectTrace(r,o):'')+
    note('先核对各地截止期和预测值，再点击上方留档。下次补录用电实绩后，页面自动配对。只统计实际留存的事前预测。')+
    table(['范围','截至','下一统计期','预测电量','最早可事前留档','当年电量','次年电量'],rows)+
    note('单位为亿千瓦时。五省区按共同期加总，未另计线损。各地最新资料期不同时，单省预览与共同期分项可能不同。')+
    group(link('load/monthly','检查分省预测')+link('load/national','检查全国预测')));
}
function assumptions(e){
  const b=e.body,o=b.options;
  const rows=J.ids.map(k=>{
    const a=b.regions[k],annual=J.totals(a),add=o.loads?.[k];
    return [title(k),a.cut,method(o,k),fmt(a.ytd),fmt(annual.current),fmt(annual.next),add?add.year+' 年 '+fmt(add.ai+add.ev+add.elec):'—'];
  });
  return fold('查看原方案、截止期与留档参数',
    '<p>'+esc(b.study)+' · '+esc(b.version)+'　'+esc(b.scheme)+'　'+typ(b)+'　'+J.time(b.created)+'（北京时间）</p>'+
    (b.note?'<p>调整说明　'+esc(b.note)+'</p>':'')+
    table(['范围','资料截至','方法','累计实绩','当年电量','次年电量','额外年电量'],rows)+
    note('全国调幅 '+sign(o.cnShift)+' 个百分点，分省调幅 '+sign(o.shift)+' 个百分点。夏季制冷度日增量 '+o.summer+'，冬季采暖度日增量 '+o.winter+
      '。春节按'+(o.festival?'各地日历拆分':'1 月占 '+o.janShare+'% 拆分')+'。广东项目'+(o.includeProjects?'已计入，利用率 '+o.util+'%，投产推迟 '+o.delay+' 个月':'未计入')+'。')+
    (o.projectRevisions?table(['来源项目','年度','进展披露日','上版起始日','本次起始日','已含量口径','采纳依据','原文'],
      o.projectRevisions.map(e=>[e.name,e.params.year,e.published,e.params.oldStart||'未列',e.params.newStart,root.ProjectRevisions.bases[e.coverage],e.reason,e.url])):'')+
    note('归档底表 '+b.base+'，资料选择 '+esc(b.edition==='latest'?'最新':b.edition==='base'?'原始':b.edition)+'，已用资料日期至 '+b.through+'。模型 '+esc(b.model)+'。')+
    '<p class="fl-hash">版本摘要　'+e.id+'<br>程序摘要　'+b.code+'<br>资料摘要　'+b.inputs+'</p>');
}
function versionChooser(entries){
  const reverse=entries.slice().reverse(),choose=list=>Object.fromEntries(list.map(e=>[e.id,stamp(e)]));
  if(!entries.some(e=>e.id===state.selected))state.selected=entries.at(-1).id;
  const rest=reverse.filter(e=>e.id!==state.selected);
  if(!rest.some(e=>e.id===state.against))state.against=rest.find(e=>e.body.created<entries.find(x=>x.id===state.selected).body.created)?.id||rest[0]?.id||'';
  return '<div class="fl-tabs" role="group" aria-label="核对内容">'+Object.entries(views).map(([k,s])=>
    '<button type="button" data-fl-view="'+k+'" aria-pressed="'+(k===state.tab)+'">'+s+'</button>').join('')+'</div>'+
    '<div class="rr-actions fl-choices">'+select('id','核对地区',state.id,J.names)+
    (state.tab==='score'?'':select('selected','查看留档版本',state.selected,choose(reverse)))+
    (state.tab==='change'?(rest.length?select('against','对照版本',state.against,choose(rest)):''):
      select('basis','实绩口径',state.basis,{first:'首次记录',latest:'所选资料版本'}))+'</div>';
}
function why(q){
  if(!q)return '';
  const components=J.byProvince(q);
  let html='<h4>'+F.label(q.ym)+' · '+title(q.id)+'</h4>';
  if(q.obs.latest){
    html+=note('留档预测 '+fmt(q.x.value)+'，首次实绩 '+fmt(q.obs.first?.value)+'，当前实绩 '+fmt(q.obs.latest.value)+' 亿千瓦时。'+
      (q.actual!==null?'采用'+(q.basis==='first'?'首次记录':'所选版本')+'核对，偏差 '+sign(q.error)+' 亿千瓦时。':''));
  }
  if(q.causes){
    html+=table(['原气温法偏差',...J.factorLabels.slice(1),'方案偏差'],[[...q.causes.map(sign),sign(q.error)]])+
    note('各列相加得到方案偏差。方法变化按所选方法与原气温法之差计算，手动调幅含递推影响。各列反映预测假设的增减，不能单独证明偏差的实际成因。');
  }else{
    html+=note(J.pendingLabel(q)+'。当前可核对留档假设，实绩齐备后再计算总偏差。')+
      table(J.factorLabels.concat('留档合计'),[[...J.explain(q.x).map(x=>fmt(x)),fmt(q.x.value)]]);
  }
  if(components.length){
    html+=table(['共同截止期下的省区','留档预测','首次实绩','当前实绩','核对偏差','核对资料日期','采用来源'],
      components.map((z,i)=>[title(z.id),fmt(z.value),fmt(z.first?.value),fmt(z.latest?.value),sign(z.error),q.obs.parts[i][q.basis]?.published||'—',z.origin||'—']));
    if(q.actual!==null){
      const max=components.slice().sort((a,b)=>Math.abs(b.error)-Math.abs(a.error))[0];
      html+=note(Math.abs(max.error)<.005?'五省区偏差均小于 0.005 亿千瓦时。':'绝对偏差最大的是'+title(max.id)+'，预测'+(max.error>0?'偏高 ':'偏低 ')+fmt(Math.abs(max.error))+' 亿千瓦时。各省偏差可以相互抵消。');
    }
  }else if(q.obs.latest){
    html+=table(['实绩口径','资料日期','电量','来源'],[['首次记录',q.obs.first?.published||'—',fmt(q.obs.first?.value),q.obs.first?.origin||'—'],
      ['所选版本',q.obs.latest.published||'—',fmt(q.obs.latest.value),q.obs.latest.origin]]);
  }
  const group=J.sectors(q);
  if(group){
    html+='<h4>行业偏差核对</h4>';
    if(group.reason)html+=note(group.reason);
    else{
      const largest=group.items.slice().sort((a,b)=>Math.abs(b.error)-Math.abs(a.error))[0];
      html+=table(['分项','留档预测','分项实绩','偏差'],group.items.map(z=>[z.name,fmt(z.forecast),fmt(z.actual),sign(z.error)]))+
        note('绝对偏差最大的分项为'+esc(largest.name)+'，偏差 '+sign(largest.error)+' 亿千瓦时。分项偏差合计加上未分配的额外净增量 '+fmt(group.added)+' 和分项实绩合计减总量的差额 '+sign(group.gap)+'，得到总偏差。')+
        note('分项资料　'+esc(group.published)+'　'+esc(group.origin));
    }
  }
  if(q.x.jan!==null)html+=note('1 月留档估算 '+fmt(q.x.jan)+'，2 月估算 '+fmt(q.x.value-q.x.jan)+' 亿千瓦时。两月合计只评价一次。');
  return html;
}
function checkView(rows,entry){
  const list=rows.filter(q=>q.entry===entry.id),matched=list.filter(q=>q.actual!==null),eligible=matched.filter(q=>q.eligible);
  const selected=list.find(q=>q.ym===state.ym)||matched.at(-1)||list[0];
  const t=entry.body.regions[state.id],future=J.totals(t).next;
  return cards([['用电资料截至',t.cut,method(entry.body.options,state.id)],['已匹配实绩',matched.length+' / '+list.length+' 期','其中有效事前预测 '+eligible.length+' 期'],
    [R.year(t.cut)+1+' 年留档预测',fmt(future),'亿千瓦时 · '+title(state.id)]])+
    assumptions(entry)+
    fold('年度预测与全年实绩',table(['年度','留档电量','全年实绩','偏差','口径'],J.annual(entry,state.id,rows).map(a=>
      [a.year,fmt(a.value),fmt(a.actual),sign(a.error),a.settled?'起报时已完结':a.actual===null?'待补 12 月累计':'按 12 月累计核对']))+
      note('年度按全年累计值核对，与逐月实绩相加可能存在口径差。未参与单月方法评价。'))+
    group(select('ym','选择统计期，查看偏差分解',selected.ym,Object.fromEntries(list.map(q=>[q.ym,F.label(q.ym)+' · '+J.pendingLabel(q)]))))+
    '<div class="fl-detail">'+why(selected)+'</div>'+
    '<h4>留档预测与实绩 · 亿千瓦时</h4>'+
    table(['统计期','留档性质','预测','首次实绩','当前实绩','修订量','偏差','偏差率','核对状态'],
      list.map(q=>[F.label(q.ym),q.state,fmt(q.x.value),fmt(q.obs.first?.value),fmt(q.obs.latest?.value),sign(q.revision),sign(q.error),pct(q.relative),J.pendingLabel(q)]))+
    note('偏差为预测减所选实绩，正值为高估。修订量为当前减首次。首次指当前台账中该期最早的资料日期，缺历史记录时留空。五省区首次值取各地首次记录之和。')+
    note('当期估计、事后补算、研究试算及同起点后续版均可核对，不计入事前评价。');
}
function changeView(rows,entries){
  if(!state.against)return note('目前仅有一个版本。可在研究情景页复制方案、调整假设后保存试算，也可并入此前的台账。');
  const list=J.compare(rows,state.selected,state.against).filter(q=>q.previous!==null);
  const entry=key=>entries.find(e=>e.id===key);
  if(!list.length)return note('两个版本没有重叠预测期，请更换对照版本。');
  const a=entry(state.selected),b=entry(state.against);
  const largest=list.slice().sort((x,y)=>Math.abs(y.delta)-Math.abs(x.delta))[0];
  const common=F.sum(list,q=>q.delta);
  return cards([['共同预测期',list.length+' 期',F.label(list[0].ym)+' 至 '+F.label(list.at(-1).ym)],
    ['重叠期合计变化',sign(common),'查看版减对照版 · 亿千瓦时'],['绝对变化最大',fmt(Math.abs(largest.delta)),F.label(largest.ym)]])+
    note('查看版截至 '+a.body.regions[state.id].cut+'，对照版截至 '+b.body.regions[state.id].cut+'。仅比较共同预测期，实绩替换的月份不纳入。')+
    table(['统计期','查看版','对照版','变化量',...J.factorLabels.map(x=>x+'变化')],
      list.map(q=>[F.label(q.ym),fmt(q.x.value),fmt(q.previous),sign(q.delta),...q.impacts.map(sign)]))+
    note('原气温法变化包含同期基数、用电趋势和天气日历修正的变化。方法变化反映两版相对各自原气温法的差值变化。各项使用未取整电量相加。')+
    '<h4>查看版</h4>'+assumptions(a)+'<h4>对照版</h4>'+assumptions(b);
}
function historyChart(chosen){
  const list=chosen.slice(-12),max=Math.max(.01,...list.map(x=>Math.abs(x.relative)));
  const rows=list.map(q=>{
    const rate=q.relative,width=Math.abs(rate)/max*48;
    return '<div><span>'+F.label(q.ym)+'</span><div class="fl-track"><i class="'+(rate<0?'fl-under':'fl-over')+
      '" style="width:'+width.toFixed(3)+'%"></i></div><b>'+sign(rate)+'%</b></div>';
  });
  const compare=chosen.length>=12?J.metrics(chosen.slice(-6)).wape-J.metrics(chosen.slice(-12,-6)).wape:null;
  return '<figure class="fl-chart"><figcaption>留档方案逐期偏差率　<small>左侧为低估，右侧为高估，显示最近 '+list.length+' 期</small></figcaption>'+
    rows.join('')+(compare===null?'':note('最近 6 期加权绝对误差率较前 6 期变化 '+sign(compare)+' 个百分点。两段覆盖的月份可能不同。'))+'</figure>';
}
function projectScoreTable(chosen){
  const result=J.projectScores(chosen);
  if(!result.samples.length)return '';
  const values=[];
  for(const [label,report] of [['全部可比期',result.all],['进度影响期',result.changed]]){
    if(!report.n)continue;
    for(const v of report.stats)values.push([label,v.label,v.n,fmt(v.mae,4),pct(v.wape),pct(v.bias)]);
  }
  const z=result.changed;
  return '<h4>单项修正是否改善预测</h4>'+
    note('采用相同起报日期、天气和经济假设。乙与丙仅改变已复核项目的进度。正偏差表示高估。'+
      (z.n?'进度改变预测结果的 '+z.n+' 期中，'+z.improved+' 期绝对偏差缩小，占 '+pct(z.improved*100/z.n)+'。':'本批项目进度未改变预测值。'))+
    table(['样本范围','留档情景','期数','平均绝对误差（亿千瓦时）','加权绝对误差率','偏差率'],values)+
    fold('核对各期项目修正与实际用电',table(['统计期','未单列项目','沿用上版','本次进度','实绩','绝对偏差缩小量（亿千瓦时）'],
      result.samples.map(q=>[F.label(q.ym),fmt(q.x.noProject,4),fmt(q.x.priorCase,4),fmt(q.x.value,4),fmt(q.actual,4),
        sign(Math.abs(q.x.priorCase-q.actual)-Math.abs(q.x.value-q.actual),4)])));
}
function scoreView(rows){
  const steps=[...new Set(rows.filter(q=>R.pair(q.ym)===(state.mode==='pair')).map(q=>q.lead))].sort((a,b)=>a-b);
  if(!steps.includes(state.lead))state.lead=0;
  const {chosen,stats}=J.scores(rows,state.mode,state.lead,state.periods);
  const m=stats[0],evaluable=rows.filter(x=>x.eligible&&R.pair(x.ym)===(state.mode==='pair')&&(!state.lead||x.lead===state.lead));
  const controls=group(select('mode','统计口径',state.mode,{single:'可比单月',pair:'1—2 月合计'})+
    select('lead','提前统计期',state.lead,Object.fromEntries([[0,'最近起报期'],...steps.map(v=>[v,'提前 '+v+' 期'])]))+
    select('periods','评价范围',state.periods,{0:'全部样本',6:'最近 6 期',12:'最近 12 期'}));
  const rule=note('仅采用目标期开始前的正式预测。同一截止期和目标期取首次正式留档。选择最近起报期时，每个目标取资料截止期最近的一次。1—2 月合计为一个统计期。方法比较使用同一批实绩。');
  if(!chosen.length)return controls+'<div class="fl-empty"><strong>暂无符合条件的事前成绩</strong><p>按所选口径筛得 '+
    evaluable.length+' 条事前预测，其中 '+evaluable.filter(x=>x.actual===null).length+' 条仍待实绩。可调整统计口径或补齐实绩。</p></div>'+rule;
  const history=chosen.map(q=>[F.label(q.ym),q.cut,q.lead,J.time(q.created).slice(0,10),q.scheme,fmt(q.x.value),fmt(q.actual),sign(q.error),pct(q.relative)]);
  return controls+cards([['有效样本',chosen.length+' 期',F.label(chosen[0].ym)+' 至 '+F.label(chosen.at(-1).ym)],
    ['方案加权绝对误差率',pct(m.wape),'绝对偏差合计 ÷ 实绩合计'],['方案偏差率',pct(m.bias),'有符号偏差合计 ÷ 实绩合计']])+
    rule+table(['留档时的方法','样本数','加权绝对误差率','平均绝对误差率','平均绝对误差（亿千瓦时）','偏差率'],
      stats.map(v=>[J.modelNames[v.k],v.n,pct(v.wape),pct(v.mape),fmt(v.mae),pct(v.bias)]))+
    note('留档方案保留当时的全部调整。其余四行取当时同步留存的独立结果，未叠加手动调幅、冷暖偏移、计划项目及额外净增量。'+
      (m.n<6?'目前可比样本不足 6 期，建议继续积累。':''))+
    projectScoreTable(chosen)+historyChart(chosen)+'<h4>实际纳入的预测</h4>'+table(['目标期','资料截至','提前期','留档日','方案','预测','实绩','偏差','偏差率'],history);
}
// 供需回测与原台账共用资料版本、留档和研究包。当前方案只在点击留档时读取。
const T=root.SupplyReview,I=root.IndicatorRegister,H=root.HydroForecast;
const south=Object.fromEntries(R.provinces.map(id=>[id,title(id)]));
const sr={mode:'history',id:'sum',water:'base',method:'blend',lead:1,scope:'single',window:0,ym:'',version:'',basis:'latest',area:'gd',month:''};
const srPick=(k,label,items)=>'<label>'+label+'<select data-sr="'+k+'">'+Object.entries(items).map(([v,t])=>
  '<option value="'+esc(v)+'"'+(String(sr[k])===v?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const srDate=(list,k,defaultDate)=>{
  if(!list.some(x=>x.ym===sr[k]))sr[k]=defaultDate||list.at(-1)?.ym||'';
};
const srButton=(k,label,main=false)=>button('sr-'+k,label,main);
const srDays=scope=>scope==='single'?'可比单月':'1—2 月合计';
const srNum=Number.isFinite;
const srAbs=xs=>xs.filter(x=>srNum(x.error)).sort((a,b)=>Math.abs(b.error)-Math.abs(a.error))[0];
const srNames={sum:'五省区合计',...south};
const srLabel=q=>q.ym.endsWith('-02')?q.ym.slice(0,4)+' 年 1—2 月':q.ym;
const srBlank=t=>'<div class="fl-empty">'+t+'</div>';
function contributions(items,unit){
  const max=Math.max(.01,...items.map(x=>srNum(x[1])?Math.abs(x[1]):0));
  return '<div class="sr-bars" aria-label="各项偏差贡献，单位'+unit+'">'+items.map(([name,n])=>{
    const width=srNum(n)?(Math.abs(n)/max*49).toFixed(2):0;
    return '<div><span>'+esc(name)+'</span><div class="sr-axis"><i class="'+(n<0?'sr-minus':'sr-plus')+
      '" style="width:'+width+'%"></i></div><b>'+sign(n)+'</b></div>';
  }).join('')+'</div>';
}
function historical(view){
  const a=view.areas.find(x=>x.id===sr.id),worst=srAbs(a.common);
  const controls=group(srPick('id','回测地区',srNames)+srPick('method','用电方法',T.methods)+srPick('water','水电方法',H.methods)+
    srPick('lead','提前统计期',{1:'提前 1 期',3:'提前 3 期',6:'提前 6 期',12:'提前 12 期'})+
    srPick('scope','统计口径',{single:'可比单月',pair:'1—2 月合计'})+
    srPick('window','范围',{0:'全部',6:'最近 6 期',12:'最近 12 期'})+srButton('history','导出回测明细')+link('load/risk/hydro','试算丰枯情景'));
  const explain=note('历史回放按起报期截断资料。水电五年同月基准按目标月天数折算。只修正下月时，距水电资料期超过一个自然月的预测沿用基准。'+
    '广东和海南未配本地流域代表点。降水资料缺失时退回前期发电修正，样本不足时退回五年同月基准。'+
    '用电量减去水电量后，仍需其他电源和跨省交换共同满足。负值可能与外送有关，不能据此判定缺电或弃水。');
  if(!worst)return controls+srBlank('所选提前期与统计口径没有完整样本。')+explain;
  srDate(a.common,'ym',worst.ym);
  const q=a.common.find(x=>x.ym===sr.ym),larger=a.common.filter(x=>Math.abs(x.de)<Math.abs(x.he)).length;
  const stat=cards([['用电量加权绝对误差率',pct(a.demand.wape),T.methods[view.method]+' · '+a.demand.n+' 期'],
    ['水电量加权绝对误差率',pct(a.water.wape),H.methods[sr.water]+' · '+a.water.n+' 期'],
    ['扣除水电后平均绝对误差',fmt(a.net.mae)+' 亿千瓦时','最大绝对偏差在 '+srLabel(worst)]]);
  const main='<p class="sr-sentence"><b>'+srNames[sr.id]+'</b>　'+srLabel(a.list[0])+' 至 '+srLabel(a.list.at(-1))+' 的 '+a.net.n+
    ' 个完整统计期中，'+a.dominant+' 期用电偏差绝对值较大，'+larger+' 期水电偏差绝对值较大。'+
    (a.net.n<a.list.length?'另有 '+(a.list.length-a.net.n)+' 期缺数，未纳入统计。':'')+(a.net.n<6?'目前样本较少，需继续积累。':'')+'</p>';
  const by=view.rows.filter(x=>x.ym===q.ym);
  const change=view.waterMethod?note('同批样本中，水电量误差率从五年同月基准的 '+pct(a.waterBase.wape)+' 变为 '+pct(a.water.wape)+
    '。扣除水电后的平均绝对误差从 '+fmt(a.netBase.mae)+' 变为 '+fmt(a.net.mae)+' 亿千瓦时。'):'';
  return controls+stat+main+change+
    '<h4>五省区对比 <small>电量单位为亿千瓦时</small></h4>'+
    table(['范围','样本','用电误差率','水电误差率','扣除后平均绝对误差','扣除后平均偏差','用电偏差较大期数'],view.areas.map(z=>[
      srNames[z.id],z.net.n,pct(z.demand.wape),pct(z.water.wape),fmt(z.net.mae),sign(z.net.bias),z.dominant]))+
    note('两项误差率均为绝对偏差合计除以实绩合计。五省区先相加再求偏差，未另计西电东送线损。')+
    '<div class="sr-focus"><div>'+group(srPick('ym','逐期查看',Object.fromEntries(a.common.map(v=>[v.ym,srLabel(v)])))+srButton('worst','定位最大偏差'))+
    '<h4>'+srNames[sr.id]+' · '+srLabel(q)+'　扣除后偏差 '+sign(q.error)+' 亿千瓦时</h4>'+
    contributions([['用电量',q.de],['水电量',-q.he],['合计',q.error]],'亿千瓦时')+
    note('用电预测偏高，贡献为正。水电预测偏高，贡献为负。两项相加等于扣除水电后的偏差。')+'</div>'+
    '<div><h4>同一期各省区贡献</h4>'+contributions(by.map(v=>[title(v.id),v.error]),'亿千瓦时')+
    note('同一目标期、同一方法。五地贡献相加为五省区合计偏差。')+'</div></div>'+
    table(['资料截至','目标期','预测用电','实际用电','水电预测','水电实绩','用电影响','水电影响','扣除后偏差'],a.list.slice().reverse().map(z=>[
      z.origin,srLabel(z),fmt(z.forecast),fmt(z.actual),fmt(z.hydro),fmt(z.observed),sign(z.de),sign(srNum(z.he)?-z.he:null),sign(z.error)]))+
    fold('比较四种用电方法和偏差相抵期数',table(['用电方法','样本','用电误差率','用电平均绝对误差','水电平均绝对误差','扣除后平均绝对误差','偏差相抵期数'],
      a.methods.map(m=>[T.methods[m.k],m.n,pct(m.wape),fmt(m.mae),fmt(a.water.mae),fmt(m.balance.mae),m.offset]))+
      note('用电和水电同时高估或同时低估时，两项偏差会在相减时抵消一部分。应分别核对两项误差，再评价扣除后的结果。'))+
    explain+note('来源为平台用电归档和已采用的月度资料、Ember 中国分省发电量。历史修订可能影响结果。提前期按发布统计期计算，1—2 月合并为一期。历史回放不计入事前成绩。');
}
function detailEnergy(row){
  const z=row.energy;
  if(!z)return note('用电实绩为 1—2 月合计。请切换至 2 月核对合计电量，当前仍可核对 1 月的峰值与投产情况。');
  return '<h4>'+srLabel(row)+' · 扣除水电和净受入后的电量 <small>亿千瓦时 · '+row.energyState+'</small></h4>'+
    table(['电量','留档','实绩','对偏差的影响'],[
      ['全社会用电量',fmt(z.demand),fmt(z.consumption?.value),sign(z.consumptionError)],
      ['水电发电量',fmt(z.water),fmt(z.hydroActual),sign(z.hydro)],
      ['净受入电量',fmt(z.flow),fmt(z.exchangeActual),sign(z.net)],
      ['扣除后电量',fmt(z.forecast),fmt(z.actual),sign(z.error)]])+
    (z.consumption?note('用电资料　'+esc(z.consumption.origin)+'　'+esc(z.consumption.published||'归档月表')):'')+
    note('扣除后电量等于用电量减水电发电量和净受入电量。正偏差表示高估了其余本地电源需要承担的电量。')+
    (srNum(z.inflow)?note('按留档时的弹性折算，来水偏差贡献 '+sign(z.inflow)+' 亿千瓦时，水电其余差额 '+sign(z.remaining)+' 亿千瓦时。来水项已包含在水电影响内。'):
      note('只有留档时指定来水距平和弹性且已补齐同口径来水实绩，才能单列来水影响。水电量偏差还受蓄水调节及机组投产等影响。'));
}
function detailPower(row){
  const {x,obs,power:p}=row;
  return '<h4>'+row.ym+' · 最高负荷时的电力余量 <small>万千瓦 · '+row.state+'</small></h4>'+
    table(['核对项目','留档','实绩或折算值','对余量偏差的影响'],[
      ['统调最高负荷',fmt(x.gridPeak),fmt(obs.gridPeak?.value),sign(p.load)],
      ['本地可用能力',fmt(x.localP),fmt(obs.localP?.value),sign(p.local)],
      ['其中水电',fmt(x.hydroP),fmt(obs.hydroP?.value),sign(p.hydro)],
      ['其中其他电源及储能',fmt(x.localP-x.hydroP),fmt(!row.bad&&obs.localP&&obs.hydroP?obs.localP.value-obs.hydroP.value:null),sign(p.other)],
      ['净受入电力',fmt(x.netP),fmt(obs.netP?.value),sign(p.net)],
      ['扣备用后余量',fmt(p.forecast),fmt(p.actual),sign(p.error)]])+
    (row.bad?'<p class="fl-warning">水电能力超过本地能力，暂不拆分，请核查同一时点的数值。</p>':'')+
    note('负荷项含 '+fmt(row.rate,1)+'% 备用。预测取措施后最高负荷时刻（样本 '+String(x.hour).padStart(2,'0')+' 时），实绩取实际统调月峰时刻。'+
      '余量按同一备用率折算，正偏差表示高估余量。水电和其他电源均已计入本地能力。')+
    contributions([['负荷及备用',p.load],['本地能力',p.local],['净受入',p.net],['余量偏差',p.error]],'万千瓦');
}
function records(snap){
  const {entries,rows,entry,ctx}=snap;
  if(!entry)return srBlank('<strong>还没有带供需月表的留档</strong><p>核对当前研究方案后，在本页上方勾选“同步留存迎峰推演”，再选择正式留档或保存试算。旧版用电台账仍可在“逐期核对”查看。</p>')+
    group(link('load/risk/calibration','核对迎峰参数')+srButton('go-history','先看历史回测'));
  const b=entry.body,list=rows.filter(q=>q.id===sr.area&&q.entry===entry.id);
  const focus=list.find(x=>srNum(x.power.error)||srNum(x.energy?.error))||list.find(x=>x.obs.gridPeak||x.energy?.consumption)||list[0];
  srDate(list,'month',focus.ym);
  const cur=list.find(x=>x.ym===sr.month);
  const versions=Object.fromEntries(entries.slice().reverse().map(x=>[x.id,stamp(x)]));
  const controls=group(srPick('version','供需留档',versions)+srPick('area','省区',south)+srPick('basis','实绩口径',{latest:'所选资料版本',first:'首次记录'})+
    srPick('month','核对月份',Object.fromEntries(list.map(x=>[x.ym,x.ym])))+srButton('csv','导出五省区核对表'));
  const summary=cards([['统调峰值已匹配',list.filter(x=>srNum(x.power.grid)).length+' / '+list.length+' 月','含当期估计、事后补算和试算'],
    ['峰时余量可核对',list.filter(x=>srNum(x.power.error)).length+' 月','需峰值、本地能力与净受入电力'],
    ['电量可完整分解',list.filter(x=>srNum(x.energy?.error)).length+' / '+list.filter(x=>x.energy).length+' 期','需用电、水电与净受入电量']]);
  const scoreRows=R.provinces.map(id=>{
    const v=T.scores(rows,id);
    return [title(id),v.peak.n,pct(v.peak.wape),v.margin.n,fmt(v.margin.mae),v.energy.n,fmt(v.energy.mae),v.pair.n,fmt(v.pair.mae)];
  });
  const observed=T.codes.map(k=>[T.specs[k].name,fmt(cur.x[k]),fmt(cur.obs[k]?.value),T.specs[k].unit,cur.obs[k]?.published||'—',cur.obs[k]?.origin||'待补']);
  const plants=cur.plants.length?table(['机组','计划月','调整后','留档应投','月末实投','月末差额','峰前实投','出力系数','峰时进度影响'],cur.plants.map(x=>
      [x.name,x.start,x.expected,fmt(x.value),fmt(x.reading?.value),sign(x.error),fmt(x.atPeak?.value),fmt(x.factor,3),x.invalid?'请核对':sign(x.impact)]))+
    (cur.plants.some(x=>x.invalid)?'<p class="fl-warning">峰前容量超过月末容量，请核对资料。</p>':'')+
    (srNum(cur.power.project)?note('本地能力偏差 '+sign(cur.power.local)+' 万千瓦，按原出力系数估算投产进度影响 '+sign(cur.power.project)+' 万千瓦，其余差额 '+sign(cur.power.rest)+' 万千瓦。'):
      note('补齐清单内每台机组在实际月峰前已投产的容量，才能合计估算进度影响。'))+
    note('月末差额为应投减月末实投。峰时进度影响按应投减峰前实投、再乘留档出力系数估算。该项属于本地能力偏差的另一种拆分，不能和水电、其他电源贡献重复相加。')+
    fold('投产资料来源',table(['机组','月末资料日期','来源','峰前资料日期','来源'],cur.plants.map(x=>[x.name,x.reading?.published,x.reading?.origin,x.atPeak?.published,x.atPeak?.origin]))):
    note('本省区当时没有列入增量机组，无法根据本版判断机组延期。');
  return controls+note('方案 '+esc(b.scheme)+' · 共同截止期 '+b.regions.sum.cut+' · 留档 '+J.time(b.created)+' · 当前用电及供需资料 '+esc(L.nameOf(snap.r)))+
    summary+group(button('execution','送受电执行复盘')+srButton('template','本省区实绩模板')+srButton('all','五省区实绩模板')+
    '<label class="rr-file">导入供需实绩 CSV<input data-sr-file type="file" accept=".csv,text/csv" aria-label="导入供需实绩 CSV"></label>'+
    link('data/updates','补录全社会用电量')+link('load/scenarios','保存研究包'))+
    note('用电量直接读取月度台账。新模板按月填列，电力均取实际月最高统调负荷时刻。本地可用能力含水电和储能，净受入为正、净送出为负。未投产填 0，未知留空。')+
    fold('实绩填报与修订说明',note('填数值、资料日期和来源，按 UTF-8 CSV 保存。资料日期须晚于统计月末且不晚于今天，修订须晚于已存记录。每台机组分别填月末和月峰前的投产容量，保留原清单名称。'+
      '来水距平须与留档对应同流域、同基准期。供需实绩随研究包保存，仅用于核对，不能替代模型参数或直接改写留档。'))+
    '<h4>'+title(sr.area)+'各月偏差 <small>留档减实绩，空缺不按零计算</small></h4>'+
    table(['月份','峰值性质','统调峰值','峰时余量','用电量','水电量','净受入电量','扣除后电量','月末投产未达计划'],list.map(x=>{
      const reported=x.plants.filter(p=>p.reading);
      return [x.ym,x.state,sign(x.power.grid),sign(x.power.error),sign(x.energy?.consumptionError),
        sign(srNum(x.energy?.hydro)?-x.energy.hydro:null),sign(srNum(x.energy?.net)?-x.energy.net:null),sign(x.energy?.error),
        reported.length?reported.filter(p=>p.error>1e-6).length+' / '+reported.length:'—'];
    }))+note('电力单位为万千瓦，电量单位为亿千瓦时。1—2 月的电量合并列在 2 月，峰值分月核对。机组列分母为已填实绩的机组数。')+
    group(srPick('month','选择明细月份',Object.fromEntries(list.map(x=>[x.ym,x.ym]))))+
    '<div class="sr-detail">'+detailPower(cur)+detailEnergy(cur)+
    '<h4>机组投产进度 <small>万千瓦</small></h4>'+plants+
    fold('本月实绩与资料来源',table(['指标','留档','实绩','单位','资料日期','来源'],observed))+'</div>'+
    '<h4>全部版本的事前评价</h4>'+
    table(['省区','峰值月数','峰值误差率','余量月数','余量平均绝对误差','单月数','扣除后电量平均绝对误差','合计期数','1—2月平均绝对误差'],scoreRows)+
    note('只统计目标开始前的正式留档。同月取最近的共同截止期，同截止期取第一份正式版。峰值采用加权绝对误差率。试算、当期估计、事后补算及缺实绩项不计入。');
}
function balancePanel(snap){
  const input=snap.pending;
  if(input)return section('导入前核对',note('共 '+input.length+' 条，确认后进入参考指标台账并切换到最新资料。已留档的预测不会改变。')+
    '<div class="sr-panel">'+table(I.columns,input.map(x=>x.fields))+'</div>'+group(srButton('apply','确认采用实绩',true)+srButton('cancel','取消本批')));
  return '<div class="sr-panel"><div class="sr-head"><h3>五省区供需实绩回测</h3>'+
    '<div class="fl-tabs" aria-label="回测资料">'+[['history','历史回放'],['records','留档核对 · '+snap.entries.length+' 版']].map(([k,label])=>
      '<button type="button" data-fl-act="sr-go-'+k+'" aria-pressed="'+(sr.mode===k)+'">'+label+'</button>').join('')+'</div></div>'+
    (sr.mode==='history'?note('按当时可用的统计期回算，检验用电与水电假设。回放结果单列，不计入正式预测成绩。')+
      (snap.noWeather?note('本地降水表不可用，本次仅使用发电资料。'):'')+(snap.replay?historical(snap.replay):srBlank('未能读取历史发电量资料。请核对本地归档，留档核对仍可使用。')):records(snap))+'</div>';
}
// 逐月送受电复盘。补录保存在会话，预览和教学数据不进入预测台账。
const D=root.ExchangeReview,X=root.Interchange;
const executionStart=()=>({version:'',ym:'',basis:'latest',kind:'E',area:'gd',demo:false});
function executionData(ctx,r,view,origin){
  const options=new Map();
  for(const entry of [...ctx.forecasts].reverse()){
    const plans=D.schedule(entry);
    if(plans.size)options.set(entry.id,{entry,plans});
  }
  // 只在从保供页首次进入时定位。不以最新留档替代缺失或未生效的同月计划。
  const target=origin&&options.get(origin.entry);
  const match=target?.plans.has(origin.ym)&&target.entry.body.type==='formal'&&
    J.day(target.entry.body.created)<=I.today()&&D.status(target.entry,origin.ym)!=='含教学计划';
  if(origin&&!view.version){
    view.area=origin.area;
    view.version=match?origin.entry:'none';
    if(match)view.ym=origin.ym;
  }
  if(view.version!=='none'&&!options.has(view.version))view.version=options.keys().next().value||'none';
  const current=options.get(view.version),plans=current?.plans||new Map(),items=ctx.deliveries||[];
  const months=view.demo?D.example():D.review(plans,items,r.edition,view.basis,ctx.observations);
  const focus=months.filter(m=>m.records.length).at(-1)||months.filter(m=>m.closed).at(-1)||months[0];
  if(!months.some(x=>x.ym===view.ym))view.ym=focus?.ym||I.closed();
  const month=months.find(m=>m.ym===view.ym);
  return {months,month,plans,items,options,entry:current?.entry,edition:r.edition,view,origin,match};
}
function executionOriginNote({origin,match,view}){
  if(!origin)return '';
  const source=title(origin.area)+' · '+origin.ym;
  let message;
  if(view.demo)message='当前为教学复盘，不计入实绩。';
  else if(!match)message=(origin.trial?'保供试算不作实绩依据。':origin.ym>I.closed()?'该月尚未结束。':'')+
    '暂无匹配的同月正式全量计划留档。下方按独立口径核对协议和双端实绩。';
  else if(view.version!==origin.entry||view.ym!==origin.ym)message='已另选留档或核对月份，下方按本页选择复盘。';
  else message='已选同一研究方案的当月全量计划。'+
    (origin.ym>I.closed()?'该月尚未结束，仅展示留档计划。':'实绩以双端记录为准，未填部分保留为空。');
  return '<div class="sr-sentence" data-ex-origin><strong>保供核对 · '+esc(source)+'</strong><br>'+
    message+'<br>'+link(esc(origin.route),'返回'+esc(origin.label))+'</div>';
}
function executionForm(ym){
  const locations=X.places.map(id=>X.names[id]);
  const place=(k,v)=>'<label>'+D.columns[k]+'<select name="'+k+'">'+locations.map(a=>
    '<option'+(a===v?' selected':'')+'>'+a+'</option>').join('')+'</select></label>';
  const input=(i,label,type='text',extra='')=>'<label>'+label+'<input name="'+i+'" type="'+type+'" '+extra+'></label>';
  const fields=(idx,unit)=>'<fieldset><legend>'+unit+'</legend><div class="ex-fields">'+Array.from({length:6},(_,i)=>
    input(idx+i,D.columns[idx+i].split('（')[0],'number','min="'+(i<3?0:-50000)+'" max="'+(i===4?0:50000)+'" step="any"')).join('')+input(idx===3?19:20,'协议内确认执行','number','min="0" max="50000" step="any"')+'</div></fieldset>';
  return fold('手工补录或修订一个送受方向',
    '<form data-ex-form><div class="ex-fields">'+input(0,'年月','month','required value="'+(ym<=I.closed()?ym:I.closed())+'" max="'+I.closed()+'"')+
    place(1,'云南')+place(2,'广东')+input(16,'资料日期','date','required max="'+I.today()+'"')+'</div>'+
    fields(3,'月电量 · 亿千瓦时')+fields(10,'同一时点电力 · 万千瓦')+
    '<div class="ex-fields ex-wide">'+input(9,'电力时点（北京时间）','text','placeholder="YYYY-MM-DD HH:mm"')+
    input(17,'双端数据来源','text','required maxlength="360"')+input(18,'归因依据','text','maxlength="360"')+'</div>'+
    '<button type="submit" class="rr-main">预览本条记录</button></form>');
}
function executionPreview(items,saved){
  const old=new Map(saved.map(x=>[x.key,x])),show=[];
  for(const x of items){
    const prev=old.get(x.key);
    if(prev)show.push(['原记录',...prev.fields]);
    show.push([prev?'修订':'新增',...x.fields]);old.set(x.key,x);
  }
  return section('预览双端实绩 · 尚未采用',
    note('共 '+items.length+' 条。修订将整行替换同月同一对地区的所选值，旧版本保留。请核对方向、时点、来源及归因依据。')+
    '<div class="ex-preview">'+table(['变动',...D.columns],show)+'</div>'+
    group(button('ex-apply','确认采用并切到最新资料',true)+button('ex-cancel','取消本批')));
}
function provinceReading(q,id){
  const a=q.regional.areas.find(x=>x.id===id);
  const labels=['协议调整','来水','通道受限','临时互济','其余待核','损耗变化'];
  const terms=D.factors.map((k,i)=>({key:k,label:labels[i],value:a[k]}))
    .filter(x=>srNum(x.value)&&Math.abs(x.value)>.000001).sort((x,y)=>Math.abs(y.value)-Math.abs(x.value));
  const direction=a.change>0?'增加':a.change<0?'减少':'持平';
  const head=title(id)+'净受入较留档'+direction+(a.change?' '+fmt(Math.abs(a.change))+' '+q.unit:'')+'。';
  const info=terms.length?'其中，'+terms.map(x=>x.label+' '+sign(x.value)).join('、')+' '+q.unit+'。':'';
  return '<div class="ex-reading">'+select('area','分省说明',id,south).replace('data-fl=','data-ex=')+
    '<p><strong>'+head+'</strong>'+info+'在本地供给、负荷和备用不变时，'+(q.kind==='E'?'月度电量余量':'该时刻电力余量')+
    '相应变化 '+sign(a.change)+' '+q.unit+'，不能据此直接认定实际缺口。</p></div>';
}
function executionRegions(q,id){
  const g=q.regional;
  if(!g)return note('暂不汇总五省区。'+q.reason+'。'+(!q.aligned&&q.matched?'同一时点才能核对各地电力。':'请先核对逐条记录，缺项不按零计。'));
  const max=Math.max(.0001,...g.areas.map(a=>Math.abs(a.change)));
  const graph='<div class="ex-graph" role="group" aria-label="净受入变化，左减右增">'+g.areas.map(a=>
    '<div><b>'+title(a.id)+'</b><div class="ex-track"><i class="'+(a.change<0?'ex-minus':'ex-plus')+
    '" style="width:'+(50*Math.abs(a.change)/max).toFixed(3)+'%"></i></div><strong>'+sign(a.change)+'</strong></div>').join('')+'</div>';
  return '<h4>五省区净受入变化 <small>'+q.unit+'，左减右增</small></h4>'+graph+
    note('区外净受入变化 '+sign(g.external-g.baseExternal)+'，扣除区内损耗变化 '+sign(g.loss-g.baseLoss)+'，五省区净受入合计变化 '+sign(g.change)+' '+q.unit+'。')+provinceReading(q,id)+
    table(['省区','留档净额','实绩净额','净额变化','协议调整','来水','通道受限','临时互济','其余待核','损耗影响'],g.areas.map(a=>
      [title(a.id),fmt(a.plan),fmt(a.actual),sign(a.change),...D.factors.map(k=>sign(a[k]))]))+
    note('送端增送会减少本省净受入，受端按实际收到计入。分项只加总已填影响，横线表示未填或不适用，未说明的差额归入待核。区内增送不能计作五省区新增供应。')+
    (q.kind==='E'?fold('与供需实绩中独立填报的全口径净受入核对',
      table(['省区','双端汇总','独立填报','独立值减汇总','资料日期','来源'],g.areas.map(a=>
        [title(a.id),fmt(a.actual),fmt(a.official?.value),sign(a.unmatched),a.official?.published||'—',a.official?.origin||'待补']))+
      note('两表分别保留，差额先核对计量范围、未列方向及统计期。')+group(link('load/tracking/actuals','查看供需实绩'))):'');
}
function executionDetail(snap){
  const {months,month:m,entry,view:v}=snap;
  if(!m)return '<div class="sr-empty"><strong>还没有可核对的记录</strong><p>可先导入已结束月份的双端实绩，按协议核对。需要比较留档时，在迎峰推演采用全量计划，再勾选“同步留存迎峰推演”保存该版预测。</p></div>';
  const q=m[v.kind],g=q.regional;
  const flags=v.demo?'教学假设':m.planned?D.status(entry,m.ym):'仅核协议';
  const summary=cards([['双端记录齐全',q.matched+' / '+q.rows.length+' 个方向','已填协议 '+q.agreed+' 个方向'],
    ['协议执行率',pct(q.rate),q.total===0?'协议为零，不算比例':srNum(q.rate)?'协议内确认执行 ÷ 协议送出':'需完整协议及协议内确认量'],
    ['区域净受入变化',g?sign(g.change):'—',g?q.unit+' · 实绩减留档':q.reason]]);
  const rows=q.rows;
  return (flags==='含教学计划'?'<p class="fl-warning">本月留档含教学计划，差异仅作情景比较，不能认作真实预测偏差。</p>':'')+'<h4>'+m.ym+' · '+flags+' <small>'+q.unit+(q.time?' · '+esc(q.time):'')+'</small></h4>'+summary+
    (!m.closed?note('本月尚未结束，只展示留档计划。请在月结后补录实绩。'):'')+
    '<h4>逐方向核对协议执行</h4>'+
    table(['方向','状态','留档送出','协议送出','协议内确认','协议执行率','实际送出','实送减协议','留档收到','实际收到','实收减留档',...(v.kind==='P'?['北京时间']:[])],
      rows.map(x=>[D.name(x),x.label,fmt(x.start),fmt(x.contract),fmt(x.confirmed),pct(x.rate),fmt(x.sent),sign(x.execution),fmt(x.finish),fmt(x.received),sign(x.receiveGap),
        ...(v.kind==='P'?[x.record?.time||'—']:[])]))+
    note((srNum(q.ratio)?'实际送出 '+fmt(q.sent)+' '+q.unit+'，相当于协议总量的 '+pct(q.ratio)+'。':'')+
      '实送可能含临时增送。协议执行率只用协议内确认的执行量，缺少确认量时留空。协议为零时只看增送规模。留档没有列入的新增方向只在全量月份按零基准比较。方向反转时按实际方向换端取负。')+
    '<h4>受端实收比留档多了多少，少了多少</h4>'+
    table(['方向','协议调整','来水','通道受限','临时互济','其余待核','损耗变化影响','实收减留档'],rows.map(x=>
      [D.name(x),...D.factors.map(k=>sign(x[k])),sign(x.receiveGap)]))+
    note('协议调整为协议减留档。来水、通道和互济按送端填报的影响拆分执行偏差，剩余差额待核。损耗减少记为正。横线表示未提供或不适用。')+
    executionRegions(q,v.area)+
    fold('核对依据与原始资料',table(['方向','计划资料日期','计划来源','实绩资料日期','双端来源','归因依据'],rows.map(x=>
      [D.name(x),x.plan?.date||'—',x.plan?.source||'—',x.record?.published||'—',x.record?.source||'—',x.record?.evidence||'—'])))+
    (months.length>1?fold('全部月份 · '+q.unit,table(['月份','留档情况','实绩方向','协议送出','实际送出','执行率','净受入变化','区域核对'],months.map(z=>{
      const a=z[v.kind];
      return [z.ym,z.planned?D.status(entry,z.ym):'仅核协议',a.matched+' / '+a.rows.length,fmt(a.total),fmt(a.sent),pct(a.rate),sign(a.regional?.change),a.reason||'已配平'];
    }))):'');
}
function executionPanel(snap,pending){
  if(pending)return executionPreview(pending.items,snap.items);
  const {months,view:v,items,options,edition}=snap;
  const pick=(k,t,list)=>select(k,t,v[k],list).replace('data-fl=','data-ex=');
  const versions=Object.fromEntries([...options].map(([k,val])=>[k,stamp(val.entry)]));
  const header=group((v.demo?button('ex-live','退出算例，返回实绩',true):
    button('ex-demo','试看 11 月教学复盘',true)+link('load/risk/exchange','编制送受电计划'))+
    (months.length?button('ex-csv',v.demo?'导出教学复盘':'导出全部月份复盘'):''));
  const tools=group((v.demo?'':pick('version','全量计划留档',{none:'只核协议和实绩',...versions})+
    pick('basis','实绩口径',{latest:'所选资料版本',first:'首次记录'}))+
    (months.length?pick('ym','核对月份',Object.fromEntries(months.map(m=>[m.ym,m.ym]))):'')+
    pick('kind','查看指标',{E:'月电量',P:'同一时点电力'}));
  const input=v.demo?'<p class="fl-warning">教学假设 · 2026 年 11 月。全部数值为演示，未写入实绩、留档或研究包。</p>':
    note('已保存 '+items.length+' 条双端记录（含修订）。当前资料为 '+esc(edition==='latest'?'最新版本':edition==='base'?'原始归档':edition)+'。全量留档用于对照，增量和已停用的月份不当作完整计划。')+
    group(button('ex-template',snap.plans.has(v.ym)?'下载本月方向模板':'下载空白实绩模板')+
      '<label class="rr-file">导入双端实绩 CSV<input data-ex-file type="file" accept=".csv,text/csv" aria-label="导入双端实绩 CSV"></label>'+
      (items.length?button('ex-export','导出实绩及历次修订')+button('ex-clear','清除双端实绩'):'')+link('load/scenarios','保存研究包'))+
    executionForm(v.ym)+fold('填报规则与比较口径',
      note('一对地区每月一行，按实绩方向填月电量和同一时点电力，至少一组双端值。未执行的方向两端均填 0。协议送出及协议内确认执行量须有依据，未知留空。修订采用更晚的资料日期，整行更新。')+
      note('填报的来水变化、通道受限和临时互济以协议为基准，增送填正数、减送填负数，不重复分摊。填影响量须填协议和依据。台账使用实际月，1 月、2 月分别记录。')+
      note('本页按实绩减留档列增减量。供需实绩回测页按留档减实绩列预测误差，方向相反。电力只核所填时点，不代替各省最高负荷时刻。下载实绩或保存完整研究包后再刷新。'));
  return '<div class="sr-panel ex-panel"><h3>跨省送受电协议执行与实绩偏差复盘</h3>'+executionOriginNote(snap)+header+tools+input+executionDetail(snap)+'</div>';
}
function dashboard(entries,r,events){
  const controls=versionChooser(entries);
  const entry=entries.find(e=>e.id===state.selected);
  const rows=J.assess(entries,r,events,state.id,state.basis);
  const content=state.tab==='check'?checkView(rows,entry):state.tab==='change'?changeView(rows,entries):scoreView(rows);
  return '<section class="rr-section fl-inspect">'+controls+'<p class="fl-context">核对使用 '+esc(L.nameOf(r))+
    ' 资料，'+title(state.id)+'实绩截至 '+(state.id==='sum'?r.common:r.areas[state.id].asOf)+'。'+
    (state.id==='sum'?'五省区按共同截止期加总，未另加西电东送线损。':'')+'</p>'+content+'</section>';
}
async function mount(host){
  host.innerHTML='<p class="b1-loading" role="status">正在核对预测台账…</p>';
  try{
    await L.initialise();
    if(!host.isConnected)return;
    const requested=root.location?.hash?.split('/')[2];
    const origin=requested==='execution'?root.PeakRiskUI?.takeExecutionOrigin?.():null;
    if(J.ids.includes(requested)){state.id=requested;state.tab='check';state.ym=''}
    const exView=executionStart();
    let includeSupply=true,cache=null,supplyPreview=null,incoming=null;
    const generation=await fetch('./assets/public-data/generation.json').then(x=>x.ok?x.json():null).catch(()=>null);
    let hydro=null;
    if(generation)hydro=H.create(generation,await H.loadWeather());
    if(!host.isConnected)return;
    if(requested==='execution')state.tab='execution';
    else if(requested==='hydro'){
      const key=root.location.hash.split('/')[3];
      state.tab='balance';sr.mode='history';sr.water=Object.hasOwn(H.methods,key)?key:'short';
      sr.id='sum';sr.lead=1;sr.window=0;sr.scope='single';sr.ym='';
    }else if(requested==='balance'||requested==='actuals'){
      state.tab='balance';sr.mode=requested==='actuals'?'records':'history';
    }else if(state.tab==='balance'||state.tab==='execution')state.tab='check';
    function supplyData(entries,r,ctx,events){
      const ledger=entries.filter(e=>e.body.supply);
      if(!ledger.some(e=>e.id===sr.version))sr.version=ledger.at(-1)?.id||'';
      const entry=ledger.find(e=>e.id===sr.version);
      const result={entries:ledger,entry,r,ctx,rows:[],pending:supplyPreview===L.preview()?supplyPreview?.items:null};
      if(sr.mode==='history'&&generation){
        const key=JSON.stringify([r.edition,r.common,ctx.revision,sr.lead]);
        if(key!==cache?.key)cache={key,raw:T.replay(r,generation,sr.lead)};
        const raw=sr.water==='base'?cache.raw:H.substitute(cache.raw,hydro,sr.water);
        result.replay=T.selectReplay(raw,sr.method,sr.scope,sr.window);
        result.noWeather=sr.water!=='base'&&hydro.weather?.error;
      }else if(sr.mode==='records'&&entry){
        result.rows=T.ledger(ledger,r,events,ctx.observations,sr.basis);
      }
      return result;
    }
    let busy=false,message='',warn=false,draft='';
    function show(text,warning=false){
      message=text;warn=warning;
      const status=host.querySelector('[data-fl-status]');
      if(status){status.classList.toggle('fl-warning',warn);status.textContent=message}
    }
    function draw(){
      if(!host.isConnected)return;
      const r=L.current(),ctx=L.packageContext(),entries=ctx.forecasts,events=ctx.publicRows.concat(ctx.local);
      const snap=state.tab==='balance'?supplyData(entries,r,ctx,events):null;
      const ex=state.tab==='execution'?executionData(ctx,r,exView,origin):null;
      const panel=ex?'<section class="rr-section">'+group(button('back','返回用电预测台账')+button('balance','供需实绩回测'))+executionPanel(ex,incoming)+'</section>':snap?'<section class="rr-section">'+group(button('back','返回用电预测台账'))+balancePanel(snap)+'</section>':
        entries.length?dashboard(entries,r,events):preview(r);
      host.innerHTML='<div class="rr fl">'+UI.bar('tracking')+header(r,entries,ctx.pending)+
        '<div data-fl-status role="status" aria-live="polite"></div>'+
        panel+
        fold('时间和文件口径',note('采用设备时间，按北京时间判断是否早于目标期首日。1—2 月合计以 1 月 1 日为起点。文件摘要用于发现内容变化，无法认证实际制作时间。')+
          note('重复导入同一台账会跳过已存在版本，不改写当前方案和实绩。导出核对表包含当前地区全部留档、所选口径评价及查看版本的七个范围分月结果。'))+'</div>';
      const wrap=host.querySelector('.fl');
      if(!wrap)return;
      const focusBalance=()=>host.querySelector('.sr-panel,.fl [data-fl-status]')?.scrollIntoView?.({block:'start'});
      const toggle=wrap.querySelector('[data-fl-supply]');if(toggle)toggle.checked=includeSupply;
      const memo=wrap.querySelector('[data-fl-note]');
      if(memo){memo.value=draft;memo.oninput=()=>{draft=memo.value}}
      UI.bind(wrap,()=>{draft='';incoming=null;show('');draw()});
      show(message,warn);
      async function run(fn){
        if(busy)return;
        busy=true;
        const token=ws.stamp(),valid=()=>{
          if(!wrap.isConnected||token!==ws.stamp())throw Error('核对期间资料或方案已变化，请重新操作');
        };
        wrap.setAttribute('aria-busy','true');
        try{await fn(valid)}catch(e){if(wrap.isConnected)show(e.message||'本次操作未完成。',true)}
        finally{busy=false;wrap.removeAttribute('aria-busy');UI.refresh()}
      }
      function stageExecution(items){
        if(ctx.pending||incoming)throw Error('请先确认或取消待核对的补录');
        incoming={items,token:ws.stamp()};
        show('请核对双端数据，确认前不计入实绩。');draw();focusBalance();
      }
      const form=wrap.querySelector('[data-ex-form]');
      if(form)form.onsubmit=e=>{
        e.preventDefault();
        try{
          const row=Array(D.columns.length).fill('');
          for(const el of form.elements)if(el.name)row[Number(el.name)]=el.value.trim();
          stageExecution(D.parse([row],ex.items));
        }catch(error){show(error.message,true);focusBalance()}
      };
      wrap.onchange=async evt=>{
        const field=evt.target,k=field.dataset.fl;
        if(field.matches('[data-fl-supply]')){includeSupply=field.checked;return}
        if(field.matches('[data-ex-file]')){
          const file=field.files?.[0];field.value='';
          if(file)await run(async valid=>{
            if(file.size>3000000)throw Error('请选择 3 MB 以内的双端实绩文件');
            const text=await file.text();valid();
            stageExecution(D.decode(text,ex.items));
          });
          return;
        }
        if(field.dataset.ex&&Object.hasOwn(exView,field.dataset.ex)){
          exView[field.dataset.ex]=field.value;
          if(field.dataset.ex==='version')exView.ym='';
          show('');draw();
          if(field.dataset.ex==='area')host.querySelector('.ex-reading')?.scrollIntoView?.({block:'center'});
          return;
        }
        if(incoming&&field.matches('[data-fl-file]')){show('请先确认或取消双端实绩预览。',true);return}
        if(field.matches('[data-sr-file]')){
          const file=field.files?.[0];field.value='';
          if(!file)return;
          await run(async valid=>{
            if(file.size>3000000)throw Error('请分批选择 3 MB 以内的供需实绩文件');
            const text=await file.text();valid();
            const items=I.decode(text,ctx.observations);
            T.preflight(snap.entries,ctx.observations,items);
            L.stageFile(text,'reference');supplyPreview=L.preview();
            show('请核对本批记录，确认前不会计入实绩。');draw();focusBalance();
          });
          return;
        }
        const option=field.dataset.sr;
        if(option&&Object.hasOwn(sr,option)){
          sr[option]=['window','lead'].includes(option)?Number(field.value):field.value;
          if(['method','water','id','scope','lead','window'].includes(option))sr.ym='';
          if(['area','version','basis'].includes(option))sr.month='';
          const detail=field.closest('.sr-panel')&&option==='month'&&field===wrap.querySelectorAll('[data-sr="month"]')[1];
          show('');draw();
          if(detail)host.querySelector('.sr-detail')?.scrollIntoView?.({block:'start'});
          return;
        }
        if(field.matches('[data-fl-file]')){
          const file=field.files[0];field.value='';
          if(!file)return;
          await run(async valid=>{
            if(file.size>J.limit)throw Error('请选择 12 MB 以内的台账文件');
            const incoming=await J.read(await file.text());
            valid();
            const count=L.addForecasts(incoming);
            if(count){state.selected=L.packageContext().forecasts.at(-1).id;state.ym='';state.against='';state.tab='check'}
            show('已并入 '+count+' 版，跳过重复 '+(incoming.length-count)+' 版。现有方案和实绩保持不变。');
            draw();
          });
          return;
        }
        if(!k||!Object.hasOwn(state,k))return;
        state[k]=['lead','periods'].includes(k)?Number(field.value):field.value;
        if(['selected','basis','id'].includes(k))state.ym='';
        if(k==='mode')state.lead=0;
        show('');draw();
      };
      wrap.onclick=async evt=>{
        const btn=evt.target.closest?.('button'),action=btn?.dataset.flAct,tab=btn?.dataset.flView;
        if(supplyPreview&&supplyPreview===L.preview()&&(tab||action)&&!['sr-apply','sr-cancel'].includes(action)){show('请先确认或取消供需实绩导入。',true);return}
        if(incoming&&(tab||action)&&!['ex-apply','ex-cancel'].includes(action)){show('请先确认或取消双端实绩预览。',true);return}
        if(tab||['balance','execution','back'].includes(action)){
          state.tab=tab||(action==='back'?'check':action);show('');draw();
          if(state.tab==='balance'||state.tab==='execution')focusBalance();
          return;
        }
        if(!action)return;
        await run(async valid=>{
          if(action.startsWith('ex-')){
            const key=action.slice(3);
            if(key==='cancel'){incoming=null;show('已取消本批双端实绩。');draw();focusBalance();return}
            if(key==='apply'){
              if(!incoming||incoming.token!==ws.stamp())throw Error('核对期间资料已改变，请取消本批并重新核对。');
              const x=incoming.items.at(-1);
              L.updateDeliveries(incoming.items);incoming=null;
              Object.assign(exView,{ym:x.ym,basis:'latest',kind:x.E?'E':'P'});
              show('已保存双端实绩，原预测和计划保持不变。刷新前请保存研究包。');draw();focusBalance();return;
            }
            if(key==='demo'||key==='live'){
              exView.demo=key==='demo';exView.ym='';exView.kind='E';
              show('');draw();focusBalance();return;
            }
            if(key==='csv'){
              const label=exView.demo?'教学假设 · 非实绩':ex.entry?stamp(ex.entry)+' · '+ex.entry.id:'仅核协议';
              download(D.csv(ex.months,label,exView.demo?'教学算例':ex.edition,exView.demo?'latest':exView.basis,ex.entry),
                (exView.demo?'教学算例_':'')+'跨省送受电执行复盘_'+exView.ym+'.csv','text/csv');return;
            }
            if(exView.demo)throw Error('请先退出教学算例');
            if(key==='template')return download(D.template(ex.plans,exView.ym),'送受电实绩模板_'+exView.ym+'.csv','text/csv');
            if(key==='export')return download(D.encode(ex.items),'送受电双端实绩及修订.csv','text/csv');
            if(key==='clear'&&root.confirm('清除本标签页内全部双端实绩和修订记录？已留档的计划与其他补录保留。')){
              L.updateDeliveries(null);show('已清除本标签页双端实绩。');draw();focusBalance();
            }
            return;
          }
          if(action.startsWith('sr-')){
            const key=action.slice(3);
            if(key.startsWith('go-')){
              sr.mode=key.slice(3);show('');draw();focusBalance();return;
            }
            if(key==='apply'||key==='cancel'){
              if(!snap.pending||supplyPreview!==L.preview())throw Error('待核对资料已变化，请重新选择');
              L.updateLedger(key);supplyPreview=null;
              if(key==='apply')sr.basis='latest';
              sr.month='';show(key==='apply'?'已应用供需实绩。请保存研究包以保留原值及修订记录。':'本次导入已取消。');draw();focusBalance();return;
            }
            if(key==='worst'){sr.ym='';draw();return}
            const csv=(value,name)=>download(value,name+'.csv','text/csv');
            if(key==='history')return csv(T.replayCSV(snap.replay),'供需历史回测_'+r.common+'_'+sr.lead+'期_'+srDays(sr.scope)+'_'+H.methods[sr.water]);
            if(key==='csv')return csv(T.ledgerCSV(snap.rows,snap.entry,sr.basis,r.edition),'供需偏差核对_'+sr.version.slice(0,8));
            if(key==='template'||key==='all')return csv(T.template(snap.entry,key==='all'?'sum':sr.area),'供需实绩模板_'+(key==='all'?'五省区':title(sr.area))+'_'+sr.version.slice(0,8));
          }
          if(action==='freeze'){
            const session=ws.capture(),s=session.study;
            const type=r.edition==='latest'?state.kind:'trial';
            let supply;
            if(includeSupply){
              const [bench,data]=await Promise.all([root.LabBatch6Forecast.loadBenchmarks(),root.PeakRisk.load()]);
              valid();
              supply=await T.freeze(r,L.book.options,UI.risk.get()||root.PeakRisk.settings(),bench,root.LabBatch6Forecast,data,root.LabScriptManifest);
              valid();
            }
            const entry=await J.capture(r,L.book.options,{study:s.name,version:s.version,scheme:L.book.title,note:draft,type,supply},root.LabScriptManifest);
            const merged=J.merge(entries,[entry]),text=await J.save(merged);
            valid();
            L.addForecasts([entry]);
            state.against=state.selected;state.selected=entry.id;state.tab=supply&&snap?'balance':'check';state.ym='';draft='';
            if(supply){sr.version=entry.id;sr.month='';sr.mode='records'}
            download(text,filename(merged),'application/json');
            draw();
            show('已留存 '+typ(entry.body)+'版本 '+entry.id.slice(0,6)+' 并发起下载。请核对下载文件，研究包需另存。');
          }
          if(action==='log'){
            const text=await J.save(entries);valid();
            download(text,filename(entries),'application/json');show('已生成 '+entries.length+' 版台账，请检查下载文件。');
          }
          if(action==='csv'){
            download(J.csv(entries,r,events,state),'预测核对_'+title(state.id)+'_'+state.selected.slice(0,6)+'.csv','text/csv');
            show('已生成核对表，评价范围与“方法评价”页的筛选一致。');
          }
        });
      };
    }
    draw();
    if(state.tab==='balance'||state.tab==='execution')host.querySelector('.sr-panel')?.scrollIntoView?.({block:'start'});
  }catch(e){
    host.innerHTML='<div class="rr" role="alert">'+esc(e.message)+'。'+link('data/updates','核对月度资料')+'</div>';
  }
}
root.ForecastLogUI={mount};
})(globalThis);
