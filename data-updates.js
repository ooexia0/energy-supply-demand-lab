/* 统一数据更新中心。所有补录在 LabRolling 会话内处理，栏目切换后沿用同一版本。 */
(function(root){
'use strict';
const L=root.LabRolling,R=root.MonthlyRegister,Q=root.DataQuality,I=root.IndicatorRegister;
const files={points:'assets/lab-series/latest-observations.json',catalog:'assets/lab-series/catalog.json',sites:'data/sources/primary-sources-directory.json',
  econ:'data/econ/power-economy-monitor.json',annual:'data/econ/annual-review.json',weather:'data/weather/latest.json',
  generation:'assets/public-data/generation.json',atlas:'assets/public-data/provincial-supply-demand-atlas.json'};
const labels={points:'历史序列末期数值',catalog:'历史序列目录',sites:'一手来源导航',econ:'宏观与产品监测',annual:'经济年表',weather:'逐日气象',generation:'分省发电',atlas:'分省供需图集'};
const h=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=v=>Number.isFinite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:6}):h(v??'—');
const delta=v=>v===null?'—':v===0?'0':(v>0?'+':'')+fmt(+v.toFixed(5));
const btn=(k,t,style='')=>'<button type="button" data-du="'+k+'" class="'+style+'">'+h(t)+'</button>';
const link=(route,name)=>'<a href="#'+h(route)+'">'+h(name||Q.routes[route]||'查看序列')+' →</a>';
const ext=(url,t)=>url?'<a href="'+h(url)+'" target="_blank" rel="noreferrer noopener">'+h(t)+' ↗</a>':h(t);
const controls=q=>'<div class="du-controls">'+q+'</div>';
const note=s=>'<p class="du-note">'+s+'</p>';
const table=(headers,rows)=>'<div class="du-scroll" tabindex="0"><table><thead><tr>'+headers.map(x=>'<th scope="col">'+h(x)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const tag=(t,k='')=>'<span class="du-tag '+k+'">'+h(t)+'</span>';
const subtitle=(title,sub='')=>'<div class="du-section-head"><h3>'+h(title)+'</h3>'+sub+'</div>';
const box=(title,body,sub='')=>'<section class="du-block">'+subtitle(title,sub)+body+'</section>';
const sel=(k,name,v,options)=>'<label>'+h(name)+'<select data-filter="'+k+'">'+Object.entries(options).map(([id,t])=>
  '<option value="'+h(id)+'"'+(v===id?' selected':'')+'>'+h(t)+'</option>').join('')+'</select></label>';
const options=v=>Object.fromEntries(v.map(x=>[x,x]));
const picker=(kind,name)=>'<label class="du-file">'+name+'<input type="file" aria-label="'+name+'" data-upload="'+kind+'" accept=".csv,text/csv"></label>';
const month=t=>R.pair(t)?t.slice(0,4)+' 年 1—2 月':t;
const badge=x=>tag(x.state,x.reason||x.state==='待补齐'?'du-amber':x.mode==='待接入'||x.mode==='索引'?'du-gray':'');
const versionLabel=(r,key)=>key==='base'?'原始归档 '+r.base:key==='latest'?'最新资料':'截至 '+key+' 补录';
const versions=r=>Object.fromEntries(['latest','base',...r.editions.slice().reverse()].map(k=>[k,versionLabel(r,k)]));
const routes=xs=>[...new Set(xs)].map(x=>link(x)).join('　');
const know=(a,l)=>'<small>'+h(a)+' '+h(l||'未列')+'</small>';
function save(data,name){
  const url=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);
}
function summary(r,m){
  const bad=m.status.filter(x=>x.status==='error').length;
  const card=(k,v,d,warn)=>'<div'+(warn?' class="du-attn"':'')+'><span>'+h(k)+'</span><b>'+h(v)+'</b><small>'+h(d)+'</small></div>';
  return '<div class="du-stats">'+card('全国用电截至',r.areas.cn.asOf,'累计 '+fmt(r.areas.cn.map.get(r.areas.cn.asOf).ytd)+' 亿千瓦时')+
    card('五省区共同期',r.common,r.waiting.length?'进度不齐，按共同期汇总':'五省区进度一致')+
    card('资料待办',m.tasks.length+' 项','含跟进、缺项、差额和采集异常',m.tasks.length>0)+
    card('量价来源异常',bad+' 项','上次采集失败的来源，保留旧值',bad>0)+'</div>';
}
function overview(r,m){
  const counts=m.status.filter(x=>x.status!=='archive');
  const failed=m.tasks.filter(x=>x.state==='采集异常');
  const progress=m.review.map(x=>{
    const warnings=[x.need?.length?'缺分项':'',x.industry?.length?'缺工业':'',!x.climateReady?'缺代表站气温':''].filter(Boolean);
    return [btn('region:'+x.id,R.names[x.id],'du-link'),month(x.t),fmt(x.latest.ytd),
      (x.t<m.target?tag('跟进 '+month(R.next(x.t)),'du-amber'):tag('已对齐'))+(warnings.length?'<small>'+warnings.join('、')+'</small>':'')];
  });
  const ready=box('用电资料进度',table(['地区','最近一期','累计（亿千瓦时）','下一步'],progress)+
    controls(link('load/lab/53','增量与缺项')+link('load/lab/51','月表复核')+link('load/tracking/actuals','核对供需实绩')+link('load/tracking/execution','送受电执行复盘')+link('load/risk/hydro','水电量预测')+link('load/risk/exchange','跨省送受电与互济')+link('load/risk/calibration','五省区迎峰数据校准'))+note('以最近完整月 '+m.closed+' 和已收录进度排查。待跟进仅提醒核实发布情况。1—2 月合计按 02 期处理。'),btn('import','补录月表','du-link'));
  const issue=box('量价来源复核',failed.length?'<ul class="du-list">'+failed.map(x=>'<li><div><strong>'+h(x.region)+'　'+h(x.name)+'</strong>'+
    '<small>保留 '+h(x.period)+'　'+fmt(x.value)+' '+h(x.unit)+'</small></div>'+ext(x.url,'原记录')+'</li>').join('')+'</ul>'+
    note('点击原记录查看已采用值的出处。最近一次采集未得到可核对的新值。'):note('已加载的来源中，没有记录为采集失败的项目。'),
    tag(counts.filter(x=>x.status==='ok').length+' / '+counts.length+' 项上次成功','du-gray'));
  const other=m.tasks.filter(x=>x.state!=='采集异常'&&!(x.group==='用电需求'&&x.name.startsWith('全社会用电量')));
  const extras=other.length?box('需要处理的缺项与差额',table(['地区','指标','期间','问题','相关页面'],other.map(x=>
    [h(x.region),h(x.name),h(x.period),h(x.reason),routes(x.routes.slice(0,1))]))):'';
  const sources='<details class="du-block"><summary>全部量价来源的最近采集记录（'+m.status.length+' 项，含归档）</summary>'+
    table(['范围','来源','上次检查','上次成功','状态','说明'],m.status.map(s=>[h(s.group),h(s.name),h(s.lastAttempt||'—'),h(s.lastSuccess||'—'),
      tag(({ok:'成功',error:'取数失败',archive:'归档'})[s.status]||'待核实',s.status==='error'?'du-amber':''),h(s.message)]))+'</details>';
  const countsBy=Q.groups.map(g=>{
    const q=m.rows.filter(x=>x.group===g),gaps=q.filter(x=>x.mode==='待接入').length;
    return '<button data-du="group:'+g+'"><strong>'+g+'</strong><b>'+q.length+'</b><small>'+
      (gaps?'含 '+gaps+' 项待接入':q.filter(x=>x.mode==='历史序列').length+' 条历史序列')+'</small></button>';
  }).join('');
  return '<div class="du-pair">'+ready+issue+'</div>'+extras+box('按研究方向查看指标','<div class="du-groups">'+countsBy+'</div>'+
    note('条目包含滚动底表、监测、历史序列和可补录的参考指标。同名不同口径分列。历史序列末值按文件校验，未接入的实绩不按 0 处理。'),btn('catalog','全部指标','du-link'))+sources+
    '<details class="du-block"><summary>归档中的累计差分与单月数值差异（'+r.warnings.filter(x=>!x.key).length+' 条）</summary>'+
      note('累计差分减单月的绝对值达到 0.01 亿千瓦时即列示。取整和历史修订均可能产生差额，保留原值，不自动改写。')+
      table(['地区','期间','单月','累计','差额（亿千瓦时）'],r.warnings.filter(x=>!x.key).map(x=>[R.names[x.id],x.ym,fmt(x.actual),fmt(x.ytd),delta(x.gap)]))+'</details>';
}
const empty=()=>({query:'',region:'',state:'',group:''});
function catalog(m,q){
  const regions=[...new Set([...Object.values(I.regions),...m.rows.map(v=>v.region).filter(Boolean)])];
  return box('指标台账',controls(
    '<label class="du-search">搜索<input type="search" data-filter="query" placeholder="查指标、地区、来源或序列代码" value="'+h(q.query)+'"></label>'+
    sel('group','研究方向',q.group,{'':'全部方向',...options(Q.groups)})+
    sel('region','地区',q.region,{'':'全部地区',...options(regions)})+
    sel('state','用途或状态',q.state,{'':'全部状态',...options(['滚动','监测','历史序列','索引','项目计划','本地','待跟进','待补齐','采集异常','已修订','待接入'])})+
    btn('reset','重置'))+'<div data-du-rows></div>'+
    note('资料日期仅展示原表标明的发布日期或补录日期，核对日表示数据源检查或文件整理时间。历史序列的统计期采用文件末行日期，可点“查看序列”核对历期。'),
    btn('export','导出筛选结果'));
}
function page(rows,num){
  const count=15,end=Math.max(1,Math.ceil(rows.length/count)),p=Math.min(end,Math.max(1,num));
  const nav=controls('<span>共 '+rows.length+' 条　'+p+' / '+end+' 页</span>'+(p>1?btn('page:'+(p-1),'上一页'):'')+(p<end?btn('page:'+(p+1),'下一页'):''));
  if(!rows.length)return note('没有符合条件的指标。可重置筛选或调整关键词。');
  return nav+table(['指标与地区','统计期 / 频率','最新值','状态 / 用途','来源与日期','关联页面'],rows.slice((p-1)*count,p*count).map(x=>[
    '<strong>'+h(x.name)+'</strong><small>'+h(x.region)+'　'+h(x.group)+'</small>'+(x.code?'<small>'+h(x.code)+'</small>':''),
    h(x.period||'未接入')+'<small>'+h(x.freq)+'</small>',(x.mode==='索引'?h('见序列'):fmt(x.value))+'<small>'+h(x.unit)+'</small>',
    badge(x)+'<small>'+h(x.mode)+'</small>',
    ext(x.url,x.source||'未列')+know('资料日',x.published)+know('核对日',x.checked)+
      (x.reason||x.note?'<details><summary>口径与提示</summary>'+h([x.reason,x.note].filter(Boolean).join(' '))+'</details>':''),
    routes(x.routes)
  ]))+nav;
}
function batchPanel(batch){
  if(!batch)return '';
  const head=note('<strong>'+h(batch.name)+'</strong>　'+h(batch.summary)+' '+h(batch.disposition));
  const reason=batch.details.filter(v=>v.state==='conflict'||v.state==='repeat').sort((a,b)=>Number(b.state==='conflict')-Number(a.state==='conflict'));
  const detail=reason.length?'<details'+(batch.blocked?' open':'')+'><summary>重复和冲突条目（前 20 条）</summary>'+
    table(['项目','资料日期','说明','已有值','文件值','来源'],reason.slice(0,20).map(v=>[Q.describe(v.x),v.x.published,v.reason,Q.valueOf(v.prev),Q.valueOf(v.x),v.x.origin].map(h)))+'</details>':'';
  return box('最近一次月表预检',head+detail+note('按指标、地区、统计期、站点和资料日期判定同一记录。整批有冲突时暂不提交。下载表仅供复核。'),btn('batchLog','导出预检表'));
}
const effectHead=['影响范围','地区','统计期','预览口径','原电量','预览电量','原差额','预览差额'];
function effectPanel(batch){
  const rows=batch?.effects;
  if(!rows?.length)return '';
  const later=rows.filter(x=>x[0]==='受上期累计影响').length;
  return '<details class="du-block"'+(later?' open':'')+'><summary>电量与相邻月份核对（'+rows.length+' 期，其中 '+later+' 期受上期累计影响）</summary>'+
    note('以已录入的最新版为对照，单位为亿千瓦时。首两月列合计，差额为累计差分减单月列报。累计推算值不再核算差额。仅显示前 30 项。')+
    table(effectHead,rows.slice(0,30).map(r=>r.map(fmt)))+controls(btn('batchImpact','导出电量核对表'))+'</details>';
}
function watchPanel(enabled){
  if(!enabled)return note('此环境不支持周期读取，或尚未取得文件权限。请在文件更新后使用“选择月度 CSV”重新选择同一文件。');
  const action=enabled.active?btn('watchNow','立即重读')+btn('watchOff','停止检查'):btn('watchOn','选择文件并定时检查');
  return controls(action)+note('仅在当前页面前台每 60 秒检查一次指定月表。内容有变更时自动预检，等待人工应用。待核对、后台时暂停，离开数据补录或关闭页面即停止。');
}
function inputs(ctx,pending,id,sample,watchState,batch){
  const p1=box('月度模型资料',note('用电、分项、工业、气温沿用同一份月度模板。可分批补录，未填的模板行会跳过。')+
    controls(btn('template','下载下一期模板')+picker('monthly','选择月度 CSV'))+
    '<div data-du-watch>'+watchPanel(watchState)+'</div><div data-du-watch-note role="status"></div>'+
    controls(link('load/lab/53','缺项与增量补录模板')+link('load/lab/52','逐期出处与发布日期')+link('load/lab/51','复核月表差额'))+
    controls(link('load/updates','填写规则与核对')+btn('actual','导出当前底表','du-link'))+
    (ctx.local.length?controls(btn('saveMonthly','导出月度补录')+btn('clear','清除月度补录')):''),tag(ctx.local.length+' 条补录'));
  const p2=box('研究参考指标',note('按地区填写价格、交易、发电、来水、经济和双碳指标。仅供比对，不写入模型假设。')+
    controls(sel('templateArea','模板地区',id,I.regions)+btn('reference','下载参考模板')+picker('reference','选择参考 CSV'))+
    (ctx.observations.length?controls(btn('saveRef','导出参考补录')+btn('clearReference','清除参考补录')):'')+
    note('保留代码、指标名称和单位。月度填写 YYYY-MM，年度填写 YYYY。请在来源栏注明统计口径。'),tag(ctx.observations.length+' 条补录'));
  const scope=pending?.kind==='reference'?'参考指标':'月度资料';
  return (pending?box('应用前核对',note(scope+'共 '+pending.items.length+' 条。应用后切换为最新资料，并保留先前批次。'+
    (pending.reg?'五省区共同期将为 '+pending.reg.common+'，本批有 '+pending.gaps+' 条累计差额需核对。':'本批仅涉及研究参考，不影响模型数值。'))+
    logTable(sample,true)+controls(btn('apply','确认应用','du-primary')+btn('cancel','取消此批')+btn('history','查看影响与复算'))):'')+
    effectPanel(batch)+'<div class="du-pair">'+p1+p2+'</div>'+batchPanel(batch)+box('保存与版本管理',
    note('修订同一统计期的数值时，资料日期须晚于原记录。原始月度归档不可覆盖。数据只在本标签页生效，刷新前请到研究情景页保存研究包，月度与参考补录均会随包保存。')+
    controls(link('load/tracking/actuals','核对供需实绩')+link('load/tracking/execution','送受电执行复盘')+link('load/risk/calibration','五省区迎峰数据校准')+link('load/scenarios','保存或恢复研究包')+link('data/sources-nav','查找一手来源')))+
    '<details class="du-block"><summary>参考指标填报口径及单位（'+I.definitions.length+' 项）</summary>'+
    table(['类别','名称','频率','单位','关联研究'],I.definitions.map(x=>[x.group,x.name,x.freq+'度',x.unit,link(x.route)]))+'</details>';
}
function logInfo(row){
  return [Q.describe(row.x),row.x.published,row.prior?'修订':'新增',Q.valueOf(row.prior),Q.valueOf(row.x),
    row.active?'采用':row.included?'已有修订':'晚于所选版本',row.x.origin];
}
function logTable(list,pending=false){
  if(!list.length)return note('当前未录入补充资料。可在“数据补录”下载模板。');
  return table(['项目','资料日期','操作','上次记录','本次记录',pending?'应用后':'版本状态','来源'],list.slice(0,60).map(v=>logInfo(v).map(h)))+
    (list.length>60?note('页面显示最近 60 条，导出清单可查看全部记录。'):'');
}
function impacts(list,model,affected){
  const x=list.filter(v=>v.active);
  const groups=[...new Set(x.map(v=>v.x.kind))];
  return note(x.length?'采用记录涉及 '+groups.join('、')+'。参考指标仅用于对照，月度资料按各专题的输入范围生效。':'暂无已选补录。')+
    (affected.length?'<div class="du-affected">'+affected.map(t=>'<div>'+link(t.route)+'<small>'+h(t.reason)+'</small></div>').join('')+'</div>':
      note('两版之间未发现模型输入记录变化。只有参考指标变动时，模型无需重算。'))+
    note('当前方案“'+h(model)+'”。复算固定同一套模型参数，比较电量、逐月待替代电量、晚峰余量和中长期电量。有分项、工业或多城市气温更新时，请同时打开相应专题查看分解与检验。');
}
function historyPanel(r,log,pending,before,affected){
  const choices={...versions(r)};delete choices.latest;
  const preview=pending?.kind==='monthly';
  return box('建议复核的分析（'+affected.length+' 项）',impacts(log,L.book.title,affected)+
    controls((preview?'<strong>当前资料 → 待核对月度资料（不写入）</strong>':
      sel('before','对照资料',before,choices)+'<span>对比当前资料　'+h(versionLabel(r,r.edition))+'</span>')+
      btn('recompute','按当前方案复算','du-primary'))+
    note('按相同年份和月份对比。五省区合计按共同资料期计算，未另计线损。复算只使用所选研究方案，独立试算不在此处回放。')+
    '<div data-du-impact aria-live="polite"></div>')+
    box(pending?'本批待核对记录':'补录与修订记录',logTable(log,!!pending),controls((pending?btn('import','返回应用前核对'):'')+(log.length?btn('saveHistory','导出修订清单'):'')));
}
function comparison(rows,a,b){
  const changed=rows.filter(v=>v.delta!==null&&Math.abs(v.delta)>1e-6).length;
  return subtitle('有 '+changed+' 项同口径结果变化',btn('saveImpact','导出复算结果'))+
    note('差额为后列减前列。无可比期显示“—”。电量和晚峰功率分别核对，待替代量不能直接认定为缺电。')+
    table(['指标','单位',h(a),h(b),'差额','说明'],rows.map(x=>[h(x.label),x.unit,fmt(x.a),fmt(x.b),delta(x.delta),h(x.note)]));
}
async function mount(host){
  if(!host)return;
  host.innerHTML='<p class="b1-loading" role="status">正在核对各类资料的统计期与来源…</p>';
  const assets={energy:root.LabIntelData?.energy,provinces:root.LabIntelData?.provinces},unavailable=[];
  try{
    await Promise.all([L.initialise(),...Object.entries(files).map(async([k,path])=>{
      try{
        const res=await fetch('./'+path,{cache:'no-store'});
        if(!res.ok)throw Error();
        assets[k]=await res.json();
      }catch{unavailable.push(labels[k])}
    })]);
    if(!host.isConnected)return;
    if(!assets.energy?.series||!assets.provinces?.series)unavailable.push('能源量价');
    let tab=L.preview()?'import':'overview',q=empty(),index=1,area='gd',counter=0;
    let r,m,ctx,pending,log,before='',result=null,loading=false;
    let batch=null,watchText='',watchWarning=false;
    const canWatch=typeof root.showOpenFilePicker==='function'&&typeof root.setTimeout==='function'&&typeof root.clearTimeout==='function';
    function watchView(){return canWatch?{active:watch.active()}:null}
    function leave(){watch.stop()}
    const watch=Q.monthlyWatch({
      pick:async()=>{const [file]=await root.showOpenFilePicker({multiple:false,types:[{description:'月度 CSV',accept:{'text/csv':['.csv']}}]});return file},
      active:()=>host.isConnected&&tab==='import',
      blocked:()=>!!L.preview()||loading||!!document.hidden,
      stage:stageMonthly,
      schedule:(f,ms)=>root.setTimeout(f,ms),clear:id=>root.clearTimeout(id),
      notify(text,warn,running){
        if(running){
          root.addEventListener?.('pagehide',leave);root.addEventListener?.('hashchange',leave);
        }else{
          root.removeEventListener?.('pagehide',leave);root.removeEventListener?.('hashchange',leave);
        }
        watchText=text?(running?'本地检查中　':'')+new Date(Date.now()+8*3600000).toISOString().slice(11,19)+'（北京时间）　'+text:'';
        watchWarning=warn;
        if(!host.isConnected||tab!=='import')return;
        const controls=host.querySelector('[data-du-watch]');
        if(controls)controls.innerHTML=watchPanel(watchView());
        watchStatus();
      }
    });
    function watchStatus(){
      const el=host.querySelector('[data-du-watch-note]');
      if(el){el.textContent=watchText;el.classList.toggle('du-alert',watchWarning)}
    }
    function stageMonthly(text,name){
      if(L.preview())throw Error('请先应用或取消待核对批次。');
      let message='',warn=false;
      batch=null;
      try{
        batch=Q.monthlyBatch(text,L.packageContext());batch.name=name;
        if(batch.blocked){warn=true;batch.disposition='存在冲突，整批未提交。请修正后重读。'}
        else if(!batch.csvText)batch.disposition='均为已有记录，无需应用。';
        else{
          const state=L.packageContext();
          const latest=R.load(state.source,[...state.publicRows,...state.local]);
          L.stageFile(batch.csvText,'monthly');
          batch.disposition='已进入待核对。确认应用前，原台账保持不变。';
          const next=L.preview();
          if(next?.reg){
            try{batch.effects=Q.monthlyEffects(latest,next.reg,next.items)}
            catch{warn=true;batch.disposition+='相邻月份影响暂未算出，请先核对。'}
          }
        }
        message=batch.summary+batch.disposition;
      }catch(err){
        message=err.message+' 本批未提交，原台账保持不变。';warn=true;
        if(batch)batch.disposition=message;
      }
      if(batch)delete batch.csvText;
      render(message,warn);
      return {message,warn};
    }
    const tabs={overview:'更新待办',catalog:'指标台账',import:'数据补录',history:'修订与复算'};
    const scope=()=>L.nameOf(r)+'　全国 '+r.areas.cn.asOf+'　五省区 '+r.common;
    function rows(){
      host.querySelector('[data-du-rows]').innerHTML=page(Q.filtered(m.rows,q),index);
    }
    function say(s,warning=false){
      const el=host.querySelector('[data-du-note]');
      if(el){el.textContent=s;el.classList.toggle('du-alert',warning)}
    }
    function render(msg='',warn=false){
      if(!host.isConnected)return;
      counter++;result=null;
      ctx=L.packageContext();r=L.current();pending=L.preview();m=Q.analyse(r,ctx,assets);
      const old=[...ctx.publicRows,...ctx.local,...ctx.observations];
      const staged=pending?new Set(pending.items):null;
      log=pending?Q.history(old.concat(pending.items),'latest').filter(v=>staged.has(v.x)):m.log;
      if(!before||!['base',...r.editions].includes(before)){
        const day=L.nameOf(r);
        before=r.edition==='base'?'base':r.editions.filter(x=>x<day).at(-1)||'base';
      }
      const top=controls(sel('edition','资料版本',r.edition,versions(r))+
        '<span class="du-scope">'+h(L.nameOf(r))+'　'+(ctx.local.length+ctx.observations.length+(ctx.deliveries?.length||0))+' 条本地记录</span>'+
        '<span class="sc-study-status" data-study-status></span>'+
        btn('tasks','导出待办')+link('load/tracking','预测与实绩')+link('load/scenarios','研究包')+btn('import','补录数据','du-primary'));
      const head='<div class="du-nav" role="group" aria-label="更新中心功能">'+Object.entries(tabs).map(([k,t])=>
        '<button data-du="'+k+'" aria-pressed="'+(tab===k)+'">'+t+(k==='import'&&pending?'（待核对）':'')+'</button>').join('')+'</div>';
      host.innerHTML='<div class="du-center">'+top+summary(r,m)+(L.logSummary?.(r)||'')+head+
        (unavailable.length?'<p class="du-alert" role="alert">以下资料未能读取，统计未包括这些来源，请检查本地文件后重新进入。'+h(unavailable.join('、'))+'</p>':'')+
        '<div data-du-note role="status"></div>'+
        (tab==='overview'?overview(r,m):tab==='catalog'?catalog(m,q):tab==='import'?inputs(ctx,pending,area,log,watchView(),batch):
          historyPanel(r,log,pending,before,Q.affected(pending?.reg?r:R.load(ctx.source,ctx.publicRows.concat(ctx.local),before),
            pending?.reg||r,L.book.options)))+'</div>';
      if(tab==='catalog')rows();
      say(msg,warn);if(tab==='import')watchStatus();root.LabScenarioUI.refresh();
    }
    function change(k){
      const [action,value]=k.split(':');
      if(action==='watchOn'){
        if(!canWatch||tab!=='import')return;
        if(L.preview())return say('请先应用或取消上一批记录。',true);
        return watch.start();
      }
      if(action==='watchNow')return watch.read(true);
      if(action==='watchOff')return watch.stop('已停止定时检查。已生成的待核对批次仍可应用或取消。');
      if(action==='batchImpact'&&batch?.effects?.length)return save(Q.csv([effectHead,...batch.effects]),'月表预览电量核对_'+I.today());
      if(action==='batchLog'&&batch)return save(Q.csv(Q.monthlyReport(batch)),'月表预检_'+I.today());
      if(action==='page'){index=+value;rows();return}
      if(action==='export')return save(Q.exportRows(Q.filtered(m.rows,q),scope()),'指标台账_'+r.last);
      if(action==='tasks')return save(Q.exportRows(m.tasks,scope()),'更新待办_'+I.today());
      if(action==='template')return save(L.ledgerCSV('template'),'月度资料补录模板');
      if(action==='reference')return save(I.template(area),'参考指标模板_'+I.regions[area]);
      if(action==='actual')return save(L.ledgerCSV('actual'),'用电底表_'+r.last);
      if(action==='saveMonthly'||action==='saveRef')return save(L.ledgerCSV(action==='saveRef'?'reference':'monthly'),action==='saveRef'?'参考指标补录':'本地月度补录');
      if(action==='saveHistory')return save(Q.csv([['版本',pending?'待核对':scope()],['项目','资料日期','操作','原记录','新记录','状态','来源'],...log.map(logInfo)]),'资料修订清单');
      if(action==='saveImpact'&&result){
        const {a,b,values}=result;
        return save(Q.csv([['方案',L.book.title],['版本',scope()],['指标','单位',a,b,'差额','说明'],
          ...values.map(v=>[v.label,v.unit,v.a,v.b,v.delta,v.note])]),'研究方案复算_'+r.last);
      }
      if(['clear','clearReference','apply','cancel'].includes(action)){
        if(action.startsWith('clear')&&!root.confirm('清除本标签页内全部'+(action==='clear'?'月度补录':'参考补录（含供需实绩）')+'？其他资料保留。'))return;
        const ref=pending?.kind==='reference';
        L.updateLedger(action);before='';
        if(action.startsWith('clear')){if(watch.active())watch.stop('补录已清除，已停止检查。');batch=null}
        if(!ref&&batch&&['apply','cancel'].includes(action))batch.disposition=action==='apply'?'本批已人工应用。':'本批已取消。内容未变化时不会自动重复提交，可点立即重读。';
        if(action==='apply')tab=watch.active()?'import':'history';
        render(action==='apply'?(ref?'已采用参考指标。可在指标台账中选择“本地”查看。':'已应用月度资料。请查看受影响的专题，或按当前方案复算。'):action==='cancel'?'已取消此批，原记录未变。':'已清除所选补录。');return;
      }
      if(action==='recompute')return recalc();
      if(action==='region'||action==='group'||action==='reset'){
        q=empty();index=1;tab='catalog';
        if(action==='region')q.region=R.names[value];
        if(action==='group')q.group=value;
      }else if(Object.hasOwn(tabs,action))tab=action;
      if(tab!=='import'&&watch.active())watch.stop('已离开数据补录，定时检查已停止。');
      render();
    }
    async function recalc(){
      const seq=++counter,el=host.querySelector('[data-du-impact]');
      el.textContent='正在按同一套方案重算…';
      const preview=pending?.kind==='monthly';
      const origin=preview?r:R.load(ctx.source,ctx.publicRows.concat(ctx.local),before);
      const target=preview?pending.reg:r;
      const a=preview?'应用前':versionLabel(r,before),b=preview?'预览值':versionLabel(r,r.edition);
      await root.LabEnsureScripts(['batch6-forecast.js']);
      const bench=await root.LabBatch6Forecast.loadBenchmarks();
      if(!host.isConnected||seq!==counter)return;
      const values=Q.impact(origin,target,L.book.options,bench,root.LabBatch6Forecast);
      result={a,b,values};el.innerHTML=comparison(values,a,b);
    }
    const wrap=document.createElement('div');
    host.replaceChildren(wrap);host=wrap;
    host.addEventListener('click',async e=>{
      const action=e.target.closest?.('[data-du]')?.dataset.du;
      if(!action||loading)return;
      try{await change(action)}catch(err){
        if(action==='recompute'){const el=host.querySelector('[data-du-impact]');if(el)el.textContent='';}
        say(err.message,true);
      }
    });
    host.addEventListener('input',e=>{
      if(e.target.dataset?.filter==='query'){q.query=e.target.value;index=1;rows()}
    });
    host.addEventListener('change',async e=>{
      const f=e.target,k=f.dataset?.filter,upload=f.dataset?.upload;
      if((!k&&!upload)||loading)return;
      try{
        if(!host.isConnected)return;
        if(upload){
          const file=f.files[0];if(!file)return;
          f.value='';
          if(L.preview())throw Error('请先应用或取消上一批记录。');
          if(watch.active())watch.stop('已改用手动导入，定时检查已停止。');
          if(upload==='monthly')batch=null;
          if(file.size>3000000)throw Error('请选择小于 3 MB 的 CSV 文件。');
          loading=true;
          const text=await file.text();
          if(!host.isConnected)return;
          if(upload==='monthly'){stageMonthly(text,file.name);return}
          L.stageFile(text,upload);render('已完成格式检查。请核对数值、单位和来源，确认后再应用。');return;
        }
        if(k==='edition'){
          L.updateLedger('edition',f.value);before='';
          if(watch.active())watch.stop('资料版本已更换，定时检查已停止。');
          batch=null;render();return;
        }
        if(k==='templateArea'){area=f.value;return}
        if(k==='before'){before=f.value;render();return}
        if(Object.hasOwn(q,k)){q[k]=f.value;index=1;rows()}
      }catch(err){
        if(upload)f.value='';
        if(k==='edition')f.value=r.edition;
        say(err.message+' 当前资料未改变。',true);
      }finally{loading=false}
    });
    render();
  }catch(err){
    if(host.isConnected)host.innerHTML='<p class="du-alert" role="alert">更新中心未能载入。'+h(err.message)+' '+link('load/updates','核对月度资料')+'</p>';
  }
}
root.LabUpdates={mount};
})(globalThis);
