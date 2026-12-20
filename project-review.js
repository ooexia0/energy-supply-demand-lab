/* 当前项目试算、研究情景、规划水平年和本地选法共用同一份复核记录。 */
(function(root){
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=(x,n=2)=>Number.isFinite(x)?(Math.abs(x)<.5*10**(-n)?0:x).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'待核';
const sign=x=>(x>=.005?'+':'')+fmt(x);
const planNames={launch:'新投或扩建',outage:'检修与复产',exit:'关停或退出'};
const link=(route,title)=>'<a href="#'+esc(route)+'">'+esc(title)+'</a>';
const opts=(items,current)=>Object.entries(items).map(([v,t])=>'<option value="'+esc(v)+'"'+(String(current)===v?' selected':'')+'>'+esc(t)+'</option>').join('');
const go=p=>'hotspot/projects/'+encodeURIComponent(p.id);
const review=p=>'hotspot/assessment/'+encodeURIComponent(p.id);
const row=(v,cls='')=>'<tr class="'+cls+'">'+v.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>';
const table=(keys,rows)=>'<div class="pr-scroll" tabindex="0"><table><thead><tr>'+keys.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows+'</tbody></table></div>';
const badge=(title,value,unit='')=>'<div><small>'+esc(title)+'</small><strong>'+esc(value)+'</strong><span>'+esc(unit)+'</span></div>';
const card=(label,html)=>'<section class="pr-card"><h2>'+label+'</h2>'+html+'</section>';
const clone=x=>JSON.parse(JSON.stringify(x));
let question='';
async function read(k){
  const response=await fetch('./data/tracking/'+k+'.json',{cache:'no-store'});
  if(!response.ok)throw Error('项目资料暂未载入，请重新打开。');
  return response.json();
}
function example(data,r,X){
  const p=data.projects.find(x=>x.id==='gd-turing');
  const base=r.source.project.plan.find(t=>t.id===p?.legacyId);
  if(!p||!base||base.start!=='2027-02')return null;
  const e=X.record(p,data.asOf,{year:2027,mode:'launch',oldStart:'2027-02-01',newStart:'2027-05-01',
    annual:base.cap,utilization:70,ramp:Array.from({length:6},(_,i)=>(i+1)*100/6),
    peakDate:'',peakMW:null,gridPct:null,simultaneousPct:null},'gd-turing-plan');
  return e;
}
function exampleComparison(e){
  // 教学对照始终计算全年项目值。当前方案仅在下方按实际启用的计划、修订和预测期另算。
  const trial=root.LabTrackingImpact.calculate(e.params);
  return card('固定示例 · '+e.params.year+' 年全年用电变化',
    '<div class="pr-sensitivity">'+badge('原预测未计入',sign(trial.new),'万千瓦时')+
    badge('已按上版进度计入',sign(trial.delta),'万千瓦时')+'</div>'+
    '<p>假设投产日从 2 月 1 日推迟至 5 月 1 日。两项结果仅用于对照，采纳时按下方当前方案的实际差额计算。</p>');
}
function ledger(entries,X){
  return '<div class="pr-ledger"><b>本方案已采纳项</b>'+(entries.length?entries.map(e=>
    link('hotspot/assessment/'+X.key(e),e.name+' · '+e.params.year+'年')).join(''):'<span>本方案尚未采纳项目修正。</span>')+'</div>';
}
function chooser(data,entries,draft,S,X){
  const list=Object.fromEntries(data.projects.map(p=>[p.id,S.regions[p.region]+' · '+p.name]));
  return card('选择核对项目','<div class="pr-actions"><select aria-label="选择核对项目" data-pr-project>'+
    opts({'':'请选择项目或线索',...list},'')+'</select><button type="button" class="pr-primary" data-pr-open disabled>核对本项目</button></div>'+
    (draft?'<p>'+link(review(draft),'继续核对 '+draft.name+' · '+draft.params.year+'年')+'（尚未采纳）</p>':'')+
    '<p>先核实装置范围、试算年份和起始日，再核对原预测已含量。已公布的实绩保持不变。</p>')+
    ledger(entries,X)+(list['gd-turing']?'<p class="pr-example">'+
      link('hotspot/assessment/gd-turing/example','查看广州算力中心试算示例')+'　示例日期仅作假设。</p>':'');
}
function identification(p,study,o){
  const aggregate=root.LabScenarioUI.isAggregate(p);
  const plans=p.legacyId?root.ProjectCore.preset(study,'plan').filter(t=>t.id===p.legacyId):[];
  const matched=plans.length===1&&plans[0].region===p.region&&plans[0].name===p.name;
  const tracking=study.track.some(t=>t.region===p.region&&t.name===p.name);
  const conflict=!!p.legacyId&&!matched;
  const note=aggregate?'县域存量涉及多家企业，不能作为单个项目增量采纳。':
    conflict?'项目编号、名称或省区与公开计划不一致，请先核实归属。':
    matched?'公开计划编号 '+p.legacyId+'。'+(o.includeProjects?'本方案已启用统一计划。':'本方案未启用统一计划，仍需核实行业趋势和新增负荷。'):
    tracking?'产业跟踪表有同名记录。仅凭名称无法确认装置范围或原预测已含量。':
    '未匹配到同编号公开计划。请核实行业趋势和新增负荷是否已包含本项目。';
  return {matched,blocked:aggregate||conflict,note};
}
function scopeDetails(p,identity){
  return '<p><b>核算范围</b>　'+esc(p.scope)+'</p><p><b>原预测核对</b>　'+esc(identity.note)+'</p>';
}
function details(e,source){
  const p=e.params;
  const old=p.oldStart?(p.oldStart+(p.oldEnd?' 至 '+p.oldEnd:'')):'上版起始日未填';
  const next=p.newStart+(p.newEnd?' 至 '+p.newEnd:'');
  const tech=p.mode==='launch'?'年用电基准 '+fmt(p.annual)+' 万千瓦时，利用水平 '+p.utilization+'%，爬坡期 '+p.ramp.length+' 个月。':
    '平均运行负荷 '+fmt(p.runningMW)+' MW，停运时保留 '+fmt(p.residualMW)+' MW。';
  return '<p><b>本次假设</b>　'+esc(planNames[p.mode])+'　'+esc(old)+' → '+esc(next)+'</p><p>'+esc(tech)+'</p>'+
    '<p><b>公开事实</b>　'+esc(e.fact)+'　<a href="'+esc(e.url)+'" rel="noreferrer noopener" target="_blank">'+esc(e.published)+' 原文 ↗</a></p>'+
    (source&&source.events.some(t=>t.published>e.asOf)?'<p class="pr-attn">有晚于本次依据的披露，请返回项目页核对。</p>':'');
}
function graph(lines,chosen){
  const data=lines.filter(t=>t.open),max=Math.max(.01,...data.map(v=>Math.abs(v.change)));
  return '<div class="pr-bars" role="img" aria-label="按月列出相对'+chosen+'的电量变化，单位万千瓦时">'+
    lines.map(x=>{
      const amount=x.change,bottom=amount<0,percent=x.open?47*Math.abs(amount)/max:0;
      return '<div><strong>'+(x.open?(Math.abs(amount)<.005?'0':sign(amount)):'—')+'</strong>'+
        '<div class="pr-cell"><i class="'+(bottom?'pr-down':'pr-up')+'" style="height:'+percent+'%"></i></div>'+
        '<small>'+Number(x.month.slice(-2))+'月</small></div>';
    }).join('')+'</div>';
}
function planningRows(e,r,o,b,X,S){
  const key=Object.keys(S.midIds).find(k=>S.midIds[k]===e.region),reg=b.regionsMidLong.find(x=>x.id===key);
  const api=root.LabBatch6Forecast;
  const baseline=api.computeMidLongTrajectory(reg,reg.scenarios[o.path],S.mediumState(r,o,reg,api));
  return [2030,2035].map(year=>{
    const x=X.outlook(e,year),demand=baseline['y'+String(year).slice(2)].totalDemandYiKwh;
    return {...x,demand,test:x.net===null?null:demand+x.net/10000};
  });
}
function explanation(e,prior,q,years,plan,region){
  const changed=q.rows.filter(t=>t.open&&Math.abs(t.change)>=.005);
  const when=changed.map(t=>+t.month.slice(5)+'月').join('、');
  const peak=changed.slice().sort((a,b)=>Math.abs(b.change)-Math.abs(a.change))[0];
  const near=peak?'影响 '+when+'，其中'+Number(peak.month.slice(5))+'月变化最大，较'+prior+'为 '+sign(peak.change)+' 万千瓦时。':
    '预测期内与'+prior+'的分月结果一致。';
  const far=years.every(y=>Math.abs(y.delta)<.005)?
    '两版假设在2030年和2035年对应的项目电量一致。需另核原规划是否包含该项目。':
    '项目在规划水平年仍有差异。请核对产能、旧线退出、供区与上版规划的对应关系。';
  return ['一、'+region+'月度预测。'+near,'二、规划影响。'+far,
    '三、下一步。'+(plan?.near||'核实实际进展和原预测已含量。')+(plan?.mid||'')];
}
function exportRows(q,e,years,X,region,scheme,prior){
  const p=e.params;
  const rows=[['单项目复核','研究试算'],['当前方案',scheme],['对照范围',prior],['项目编号',e.id],['项目',e.name],['省区',region],
    ['资料截止日',e.asOf],['披露日',e.published],['公开事实',e.fact],['原文',e.url],['上版起始日',p.oldStart||'未列'],['本次起始日',p.newStart],
    ['试算参数',JSON.stringify(p)],['月度已含量口径',X.bases[e.coverage]],['规划已含量口径',X.horizons[e.planning]],
    ['研究依据',e.reason||'尚未采纳'],['预测资料期',q.cut],[],
    ['月份','项目上版（万千瓦时）','项目本次（万千瓦时）','基础方案已含（万千瓦时）','不含单列项目（亿千瓦时）','沿用上版（亿千瓦时）','本次（亿千瓦时）','相对上版（万千瓦时）','相对对照方案（万千瓦时）']];
  for(const t of q.rows)rows.push(t.open?[t.month,t.old,t.new,t.embedded,t.base,t.prior,t.next,t.delta,t.change]:[t.month,'不在预测期']);
  rows.push([],['规划年','原路径（亿千瓦时）','项目较上版差异（万千瓦时）','核对后增减（万千瓦时）','单项目情景（亿千瓦时）']);
  for(const t of years)rows.push([t.year,t.demand,t.delta,t.net??'待核',t.test??'待核']);
  const safe=v=>typeof v==='string'&&/^\s*[=@+\-]/.test(v)?"'"+v:v;
  const csv=root.MonthlyRegister.encode(rows.map(line=>line.map(safe)));
  const href=URL.createObjectURL(new Blob(['\uFEFF'+csv.replace(/^\uFEFF/, '')],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=href;a.download='项目复核_'+e.id+'_'+p.year+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);
}
async function render(host,detail=''){
  const L=root.LabRolling,S=root.ResearchScenarios,X=root.ProjectRevisions,W=root.LabTrackingWorksheet,U=root.LabScenarioUI;
  const book=L.book,id=detail.split('/')[0];
  host.innerHTML='<p role="status">正在读取项目进展和五省区月度预测…</p>';
  try{
    const [data,planning,bench]=await Promise.all([read('projects'),read('planning').catch(()=>null),
      root.LabBatch6Forecast.loadBenchmarks(),L.initialise()]);
    if(!host.isConnected)return;
    function draw(){
      const o=book.options,r=L.current(),entries=o.projectRevisions||[];
      const suffix=root.location.hash.split('/').slice(3).join('/');
      const p=data.projects.find(t=>t.id===id);
      const draft=!suffix&&W.get()?.id===id?W.get():null;
      const selected=entries.find(t=>t.id===id&&String(t.params.year)===suffix);
      const saved=!!selected,exampleOnly=id==='gd-turing'&&suffix==='example';
      const e=clone(selected||draft||(exampleOnly?example(data,r,X):null));
      const choices=Object.fromEntries(book.list().map(t=>[t.id,t.title]));
      host.innerHTML='<div class="pr-page"><div class="pr-head"><div><p>动态跟踪　/　AI＋规划</p><h1>重大用电项目复核</h1></div>'+
        '<div class="pr-actions"><label>研究方案 <select data-pr-book>'+opts(choices,book.active)+'</select></label>'+
        (id?link('hotspot/assessment','查看方案已采纳项'):'')+(p?link(go(p),'返回本项目'):link('hotspot/projects','返回项目台账'))+'</div></div>'+
        '<div data-pr-content></div></div><div class="tp-wrap" data-pr-sheet></div>';
      const get=k=>host.querySelector('[data-pr-'+k+']');
      get('book').onchange=ev=>{
        book.select(+ev.target.value);U.linkPower();U.invalidateLong();U.refresh();
        draw();
      };
      const content=get('content');
      if(!id){
        content.innerHTML=chooser(data,entries,W.get(),S,X);
        get('project').onchange=()=>{get('open').disabled=!get('project').value};
        get('open').onclick=()=>{root.location.hash=review({id:get('project').value})};
        return;
      }
      if((!p&&!saved)||(suffix&&!e)){
        content.innerHTML=card(!p?'未找到指定项目':exampleOnly?'示例资料暂不可用':'该方案未采用此项修正',
          '<p>'+(p?link(review(p),'核对本项目'):link('hotspot/assessment','重新选择项目'))+'</p>');return;
      }
      if(r.edition!=='latest'||L.packageContext().pending){
        content.innerHTML=card('先核对月度资料','<p>当前为历史资料版本或存在待处理的补录，请在'+link('load/updates','更新与核对')+'切换至最新资料后再复核。</p>');return;
      }
      const identity=p?identification(p,r.source.project,o):null;
      const edit='<button type="button" data-pr-edit aria-haspopup="dialog">'+(draft?'修改试算参数':'填写分月试算参数')+'</button>';
      const openSheet=()=>W.open(get('sheet'),p,data.asOf,draw);
      if(!e){
        const existing=entries.filter(t=>t.id===p.id);
        content.innerHTML=card(esc(p.name),'<p>'+esc(S.regions[p.region])+' · '+esc(p.city)+' · '+esc(p.industry)+'</p>'+
          scopeDetails(p,identity)+'<p><b>待核事项</b>　'+esc(p.next)+'</p><p>'+esc(p.forecast)+'</p>'+
          '<div class="pr-actions">'+edit+'<small>尚未填写本次假设。披露日和计划月份不作为实际投产或复产日。</small></div>')+
          (existing.length?ledger(existing,X):'');
        get('edit').onclick=openSheet;
        return;
      }
      const year=e.params.year,region=S.regions[e.region],plan=planning?.items?.find(t=>t.id===e.id&&planning.asOf<=e.asOf);
      const optsForBase=X.without(o,e);
      const activeMatch=o.includeProjects&&e.params.mode==='launch'&&identity?.matched&&p.legacyId===e.legacy;
      if(!saved)e.coverage=activeMatch?'catalog':'';
      const existing=entries.find(t=>X.key(t)===X.key(e));
      const prior=saved?'未作此项修正的方案':'当前方案';
      const changed=p&&(p.events.some(t=>t.published>e.asOf)||p.region!==e.region||p.name!==e.name||(p.legacyId||'')!==e.legacy);
      const trialOnly=identity?.blocked;
      const msg=exampleOnly?'广州示例 · 推迟至5月为假设':saved?'本方案已采纳':trialOnly?'仅供试算':
        existing?'重新复核 · 替换同一年度记录':'待复核 · 尚未采纳';
      const load=o.loads?.[e.region];
      const overlap=load?.year===year&&(load.ai+load.ev+load.elec)>0;
      const events=p?W.publishedEvents(p,e.asOf):[];
      const other=e.params.oldStart?{prior:X.bases.prior}:{};
      const sourceOptions=Object.fromEntries(events.map(t=>[t.id,t.published+' · '+t.status]));
      content.innerHTML='<section class="pr-card pr-intro"><div class="pr-line"><h2>'+esc(e.name)+'</h2><span class="pr-badge">'+msg+'</span></div>'+
        '<p>'+year+' 年　·　'+esc(region)+'　·　'+esc(plan?.place||p?.city||'落点待核')+'　·　'+esc(plan?.area||'供区待核')+'　·　台账资料截至 '+esc(e.asOf)+'　·　用电实绩截至 '+esc(r.common)+'</p>'+
        (p?scopeDetails(p,identity):'')+
        '<div data-pr-facts>'+details(e,p)+'</div><div class="pr-actions">'+(draft?edit:p?link(review(p),'核对本项目'):'')+
        (p?'<button data-pr-remember>记住公开进展</button><button data-pr-consult>问研究助手</button>':'')+
        (saved?'':draft?'<button data-pr-discard>取消本次试算</button>':'')+
        (changed?'<span>本次依据已有更新，请重新试算。</span>':'')+'</div></section>'+
        (exampleOnly?exampleComparison(e):'')+
        '<section class="pr-card">'+(exampleOnly?'<h2>按当前方案复核 · '+esc(book.title)+'</h2>':'')+'<div class="pr-fields">'+
        (saved?'<div><small>采用依据</small><b>'+esc(e.reason)+'</b></div>':'<label>选用依据<select data-pr-event>'+opts(sourceOptions,e.event)+'</select></label>')+
        '<label>原预测已含量<select data-pr-cover '+(saved||activeMatch?'disabled':'')+'>'+
        opts(activeMatch?{catalog:X.bases.catalog}:{'':'请选择核对口径',none:X.bases.none,...other,manual:X.bases.manual},e.coverage)+'</select></label>'+
        '<label>2030、2035年规划口径<select data-pr-plan '+(saved?'disabled':'')+'>'+
        opts({pending:X.horizons.pending,...(e.params.oldStart?{prior:X.horizons.prior}:{}),none:X.horizons.none},e.planning)+'</select></label></div>'+
        '<div class="pr-manual" data-pr-manual hidden>'+Array.from({length:12},(_,i)=>'<label>'+(i+1)+'月<input type="number" inputmode="decimal" step="any" value="'+(e.included[i]??'')+'" '+(saved?'disabled':'')+'></label>').join('')+'</div>'+
        '<p data-pr-hint></p>'+(overlap?'<p class="pr-attn">本省本年另填新增负荷 '+fmt(load.ai+load.ev+load.elec,4)+' 亿千瓦时。请核查同一项目是否已在该项计入。</p>':'')+'</section>'+
        '<div data-pr-result></div>'+
        (saved?'<section class="pr-card"><div class="pr-actions">'+link('load/monthly','查看月度预测')+link('load/scenarios','比较方案与保存研究包')+
          link('load/tracking','预测留档与实绩核对')+'<button data-pr-remove>另存移除此项的方案</button></div></section>':
          trialOnly?card('仅供试算','<p>'+esc(identity.note)+'</p>'+
            '<div class="pr-actions"><button data-pr-apply disabled>另存并采用</button>'+link(go(e),'查看台账原文与进展')+'</div>'):
          '<section class="pr-card pr-confirm"><h2>采纳到新研究方案</h2><label>采纳依据<input type="text" data-pr-reason maxlength="180" placeholder="说明进度假设、已含量核对依据和适用时间"></label>'+
          '<label class="pr-check"><input data-pr-scope type="checkbox">已核实 '+year+' 年'+esc(e.name)+'的场址、分期和装置范围。</label>'+
          '<label class="pr-check"><input data-pr-date type="checkbox">'+(exampleOnly?'已核实示例的起始日、利用水平和爬坡期适用于本方案。':
            '已核实起始日'+(e.params.mode==='outage'?'和恢复日':'')+'的依据及适用月份。')+'</label>'+
          '<label class="pr-check"><input data-pr-confirm type="checkbox">已核对统一计划、行业趋势和新增负荷，重复部分只扣除一次。</label>'+
          '<div class="pr-actions"><button class="pr-primary" data-pr-apply disabled>另存并采用</button><small>保留原方案。未正式留档，刷新后清空。</small></div></section>')+
        '<p role="alert" data-pr-error class="pr-attn"></p>';
      if(draft)get('edit').onclick=openSheet;
      if(p)get('consult').onclick=()=>root.LabOpenAssistant({
        title:'项目复核',question:'截至'+e.asOf+'，'+p.name+'的公开进展如何？评估用电需求前还应核对哪些信息？'
      });
      if(p)get('remember').onclick=()=>{
        const event=events.find(t=>t.id===e.event);
        if(!event){get('error').textContent='原始事件已更新，请先返回台账。';return}
        root.LabOpenMemory({kind:'资料线索',text:(p.name+'　'+event.summary).slice(0,500),
          source:event.published+' · 项目台账',url:event.sources.find(s=>s.published<=e.asOf)?.url||''});
      };
      let value=null;
      const checks=saved||trialOnly?[]:['scope','date','confirm'].map(get);
      function ready(){
        if(saved||trialOnly)return;
        get('apply').disabled=!value?.q.open||!checks.every(c=>c.checked)||!get('reason').value.trim()||changed||
          !events.some(t=>t.id===e.event&&t.published===e.published&&t.summary===e.fact&&t.sources.some(s=>s.url===e.url&&s.published<=e.asOf));
      }
      function update(){
        get('error').textContent='';value=null;
        for(const check of checks)check.checked=false;
        e.coverage=get('cover').value;e.planning=get('plan').value;
        const manual=e.coverage==='manual';
        get('manual').hidden=!manual;
        get('hint').textContent=manual?'逐月填写原预测中已含的本项目电量或减量，单位为万千瓦时。检修、停产减量填负值，未计入月份填0。':
          activeMatch?'统一计划已含该项目。逐月用本次项目值替换同编号计划值，已从趋势中扣除的部分不再扣减。':
          e.coverage==='prior'?'按上版进度先扣后加，只调整两版差额。':
          e.coverage==='none'?'假设原预测没有计入该事件。请确认项目用电没有包含在行业增长或新增负荷中。':'请核实原预测已含量。未明确时可比较两种口径，不能采纳。';
        e.included=manual?[...get('manual').querySelectorAll('input')].map(el=>el.value===''?null:el.valueAsNumber):[];
        const output=get('result');
        try{
          const baseline=saved?optsForBase:o;
          if(!e.coverage){
            const assume=coverage=>X.reconcile(r,baseline,{...e,coverage},S);
            const a=assume('none'),b=e.params.oldStart?assume('prior'):null;
            if(exampleOnly){
              output.innerHTML=existing||a.open!==12?card('相对当前方案的变化',
                table(['原预测处理情况','变化（万千瓦时）'],row(['未计入',sign(a.net)])+row(['已按上版计入',sign(b.net)]))+
                '<p>本方案仅调整预测期内的 '+a.open+' 个月。'+(existing?'已扣除同一项目、同一年度的上次净修正。':'')+'</p>'):'';
              ready();return;
            }
            output.innerHTML=card('同一进度变化，两种已含量口径',
              '<div class="pr-sensitivity">'+badge('原预测未计入',sign(a.net),'万千瓦时')+
              (b?badge('已按上版进度计入',sign(b.net),'万千瓦时'):badge('原预测部分计入','待核','需逐月补充'))+
              '</div><p>'+year+'年处于预测期内的月份共 '+a.open+' 个。以上为相对当前方案的变化，不代表项目实际进度。</p>');ready();return;
          }
          X.validate([{...e,reason:e.reason||'研究试算'}]);
          const q=X.reconcile(r,baseline,e,S);
          if(!q.open)throw Error('试算年份不在本版预测期。可返回项目调整年份，已公布月份不会被改写。');
          const years=planningRows(e,r,baseline,bench,X,S),summary=explanation(e,prior,q,years,plan,region);
          const combined=year+' 年'+region+'用电量'+(q.open===12?'':'（预测期内 '+q.open+' 个月）');
          const amount=q.rows.reduce((sum,t)=>t.open?sum+t.new:sum,0);
          const net=amount-q.included;
          const rows=q.rows.map(t=>t.open?row([t.month,fmt(t.base,4),fmt(t.prior,4),fmt(t.next,4),sign(t.delta),sign(t.change)],Math.abs(t.change)>=.005?'pr-mark':''):
            row([t.month,'不在预测期','—','—','—','—','—'])).join('');
          output.innerHTML='<section class="pr-card"><div class="pr-line"><h2>'+combined+'</h2><button data-pr-download>导出复核表</button></div>'+
            '<div class="pr-metrics">'+badge('相对'+prior,sign(q.net),'万千瓦时')+badge('其中6—8月',sign(q.summer),'万千瓦时')+
            badge('本次较上版假设',sign(q.delta),'万千瓦时')+badge('复核后省级电量',fmt(q.next,4),'亿千瓦时')+'</div>'+
            '<p data-pr-net>预测期内，本次项目值 '+fmt(amount)+' 万千瓦时，原预测已含 '+fmt(q.included)+' 万千瓦时，净修正 '+sign(net)+' 万千瓦时。'+
            (q.previous?'同一年度已采纳过本项目，替换上次净修正 '+sign(net-q.net)+' 万千瓦时后，较当前方案变化 '+sign(q.net)+' 万千瓦时。':'')+
            '差额按未取整的数值计算。</p>'+
            '<p>各月较'+prior+'增减（万千瓦时）</p>'+graph(q.rows,prior)+
            '<details><summary>逐月对照原模型、上版假设和本次结果</summary>'+
            table(['月份','原模型（亿）','上版（亿）','本次（亿）','较上版（万）','较对照（万）'],rows)+
            '<p>原模型保留气温、经济和额外负荷假设，去掉单列项目修正。上版和本次保留其余项目，仅替换本项目。单位为千瓦时，1—2月另按合计值核对。</p>'+
            table(['月份','上版项目值','本次项目值','基础方案已含','净修正'],q.rows.filter(t=>t.open).map(t=>row([t.month,fmt(t.old),fmt(t.new),fmt(t.embedded),sign(t.net)])).join(''))+
            '<p>单位为万千瓦时。检修、停产按相对正常生产的减量计算。已采纳项目再次调整时，实际变化需扣除上次已经采用的净修正。</p></details></section>'+
            card('规划水平年复核 · '+esc(S.paths[o.path]),table(['年份','原路径（亿）','项目较上版（万）','本次净修正（万）','单项目情景（亿）'],
              years.map(x=>row([x.year,fmt(x.demand,4),sign(x.delta),x.net===null?'待核':sign(x.net),fmt(x.test,4)])).join(''))+
              '<p>按同一项目规模和运行参数延伸至规划年。单项目情景单独展示，不回写原规划路径。未确认规划已含量时不推算调整后总量。</p>'+
              (plan?'<div class="pr-years">'+[['2027',plan.near],['2030',plan.mid],['2035',plan.far]].map(([y,t])=>'<div><b>'+y+'</b>'+esc(t)+'</div>').join('')+'</div>':''))+
            card('AI＋规划 · 复核任务',summary.map(t=>'<p>'+esc(t)+'</p>').join('')+
              '<div class="pr-actions"><button data-pr-brief>整理本地复核材料</button>'+(p?'<button data-pr-ask>将公开问题带到课题选法 →</button>':'')+'</div>'+
              '<p>以上按试算结果和核对规则整理。仅将台账公开事实带入选法对话，不传递试算输入和采纳依据。</p><textarea rows="9" readonly hidden data-pr-text aria-label="本地复核材料"></textarea>');
          value={q,years};
          get('download').onclick=()=>exportRows(q,{...e,reason:saved?e.reason:''},years,X,region,book.title,prior);
          get('brief').onclick=()=>{
            const t=get('text');t.hidden=false;
            t.value=[e.name+' · '+year+'年项目复核',e.published+' 披露　'+e.fact,e.url,'原预测口径　'+X.bases[e.coverage],
              '项目参数　'+get('facts').querySelector('p').innerText,'较'+prior+' '+sign(q.net)+' 万千瓦时，其中6—8月 '+sign(q.summer)+' 万千瓦时。',
              ...summary,...years.map(y=>y.year+' 年净修正　'+(y.net===null?'待核':sign(y.net)+' 万千瓦时')),'月份　原模型　上版　本次（亿千瓦时）',
              ...q.rows.filter(x=>x.open).map(x=>[x.month,fmt(x.base,4),fmt(x.prior,4),fmt(x.next,4)].join('　'))].join('\n');
            t.focus();t.select();
          };
          if(p)get('ask').onclick=()=>{
            const disclosed=p.events.find(t=>t.id===e.event&&t.published<=e.asOf);
            if(!disclosed){get('error').textContent='原始事件已更新，请先返回台账。';return}
            question='如何评估'+p.name+'对'+region+'月度用电量和2030、2035年电力规划的影响？请设计资料核查、分月测算与事后验证方法，辨别投产时间变化、原预测已含量及长期规模变化。公开资料显示，'+disclosed.summary+'（'+disclosed.published+' 披露）';
            if(root.location.protocol==='file:'){
              const t=get('text');t.hidden=false;t.value=question;t.focus();t.select();t.scrollIntoView({block:'nearest'});
              question='';return;
            }
            root.location.hash='methods/chat';
          };
        }catch(err){output.innerHTML='<p class="pr-attn">'+esc(err.message)+'</p>'}
        ready();
      }
      get('cover').onchange=update;get('plan').onchange=update;get('manual').oninput=update;
      function finish(settings){
        const old=book.title;
        try{
          U.forkProject(settings);
          if(draft)W.clear();
          root.history.replaceState(root.history.state,'','#'+review(e)+(saved?'':'/'+year));
          draw();
          const message=host.querySelector('[data-pr-content]');
          if(message)message.insertAdjacentHTML('afterbegin','<p class="pr-success" role="status">已另存为“'+esc(book.title)+'”。对照方案“'+esc(old)+'”保持不变。'+link('load/monthly','查看更新后的月度预测')+'</p>');
          root.scrollTo(0,0);
        }catch(err){get('error').textContent=err.message}
      }
      if(saved){
        get('remove').onclick=()=>finish(optsForBase);
      }else{
        if(get('discard'))get('discard').onclick=()=>{W.clear();draw()};
        get('event').onchange=()=>{
          const t=X.record({...p,events},e.asOf,e.params,get('event').value);
          Object.assign(e,{event:t.event,published:t.published,fact:t.fact,url:t.url});
          get('facts').innerHTML=details(e,p);update();
        };
        if(!trialOnly)get('reason').oninput=ready;
        for(const check of checks)check.onchange=ready;
        if(!trialOnly)get('apply').onclick=()=>{
          ready();
          if(get('apply').disabled)return;
          try{
            const next=X.replace(o,{...e,reason:get('reason').value.trim()});
            next.region=e.region;next.supply=e.region;
            const actual=S.monthly(S.calculate(r,next,e.region,r.common),next);
            if(value.q.rows.some(x=>x.open&&!(Math.abs(actual.find(t=>t.ym===x.month)?.value-x.next)<1e-7)))throw Error('方案与复核表不一致，请重新核对。');
            finish(next);
          }catch(err){get('error').textContent=err.message}
        };
      }
      update();
    }
    draw();
  }catch(err){
    if(host.isConnected)host.innerHTML='<p class="pr-attn" role="alert">'+esc(err.message)+'　'+link('hotspot/projects','返回项目')+'</p>';
  }
}
root.LabProjectReview={render,takeQuestion(){const text=question;question='';return text}};
})(globalThis);
