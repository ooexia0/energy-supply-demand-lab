(function (root) {
'use strict';
const C=root.MonthlyCore;
const esc=x=>String(x).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const f=(x,n=2)=>Number.isFinite(x)?x.toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const signed=(x,n=2)=>Number.isFinite(x)?(x>0?'+':'')+f(x,n):'—';
const pct=x=>Number.isFinite(x)?signed(x)+'%':'—';
const period=d=>d.endsWith('-02')?d.slice(0,4)+'年1—2月':d;
const allNames={sum:'五省区合计',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const tabs={test:'同月回测',forecast:'今明两年预测',check:'单月与累计核对',sources:'来源与方法'};
const choices=(obj,current)=>Object.entries(obj).map(([k,v])=>'<option value="'+k+'"'+(current===k?' selected':'')+'>'+v+'</option>').join('');
const table=(heads,rows,label,cls='')=>'<div class="mo-scroll" tabindex="0" role="region" aria-label="'+label+'"><table class="'+cls+'"><thead><tr>'+heads.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map((x,i)=>i?'<td>'+x+'</td>':'<th scope="row">'+x+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
const panel=(title,lead,content,action='')=>'<section class="mo-box"><header><div><h3>'+title+'</h3><p>'+lead+'</p></div>'+action+'</header>'+content+'</section>';
const csvBtn=(key,text='导出 CSV')=>'<button type="button" class="mo-btn" data-file="'+key+'">'+text+'</button>';
const group=(data,code)=>code==='sum'?data.regions:data.regions.filter(x=>x.id===code);
const badge=(text,kind='')=>'<span class="mo-tag '+kind+'">'+text+'</span>';
const select=(key,label,items,current)=>'<label>'+label+'<select data-field="'+key+'">'+choices(items,current)+'</select></label>';
const kpi=(label,value,note)=>'<div><span>'+label+'</span><strong>'+value+'</strong><small>'+note+'</small></div>';
const titleOf=r=>r.length===1?r[0].name:'五省区合计';
function chart(rows,key,forecast=false) {
  if(forecast)rows=rows.map(a=>a.ym.endsWith('-02')?{...a,base:a.base/2,value:a.value/2}:a);
  const width=950,h=248,x=i=>68+i*850/(rows.length-1);
  const keys=forecast?['base','value']:['actual',key];
  const pts=rows.flatMap(r=>keys.map(k=>r[k]));
  const span=Math.max(...pts)-Math.min(...pts);
  const tick=Math.max(1,Math.ceil((span||4)/4/(span>400?50:span>120?10:1))*(span>400?50:span>120?10:1));
  const low=Math.floor(Math.min(...pts)/tick)*tick,high=Math.ceil(Math.max(...pts)/tick)*tick+1e-6;
  const y=v=>196-164*(v-low)/(high-low);
  const color=['#076a64','#bf591f'];
  const labels=forecast?['同期基数','预测值']:['当月实绩',C.methods[key]];
  let s='<svg role="img" aria-label="'+labels.join('及')+'，单位为亿千瓦时" viewBox="0 0 '+width+' '+h+'">';
  for(let v=low;v<=high;v+=tick)s+='<line x1="61" x2="930" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#dce5e3"/><text x="50" y="'+(y(v)+4)+'" text-anchor="end">'+f(v,0)+'</text>';
  const blocks=[];
  rows.forEach((r,i)=>{
    if(!i||r.ym.slice(0,4)!==rows[i-1].ym.slice(0,4))blocks.push([]);
    blocks.at(-1).push(i);
  });
  for(const block of blocks){
    const first=block[0],last=block.at(-1);
    if(first>0){
      const cut=(x(first)+x(first-1))/2;
      s+='<line x1="'+cut+'" x2="'+cut+'" y1="8" y2="205" stroke="#9cb2af" stroke-dasharray="3 4"/>';
    }
    s+='<text x="'+((x(first)+x(last))/2)+'" y="17" text-anchor="middle" font-weight="700">'+rows[first].ym.slice(0,4)+' 年</text>';
    keys.forEach((k,j)=>{
      const points=block.map(i=>x(i)+','+y(rows[i][k])).join(' ');
      s+='<polyline points="'+points+'" fill="none" stroke="'+color[j]+'" stroke-width="'+(j?2.4:3)+'" stroke-linejoin="round" '+(j?'stroke-dasharray="6 4"':'')+'/>';
    });
  }
  rows.forEach((r,i)=>{
    const label=r.ym.endsWith('-02')?'1—2月均':Number(r.ym.slice(-2))+'月';
    s+='<text x="'+x(i)+'" y="221" text-anchor="middle">'+label+'</text>';
    keys.forEach((k,j)=>{
      s+='<circle cx="'+x(i)+'" cy="'+y(r[k])+'" r="3.8" fill="'+(j?'white':color[j])+'" stroke="'+color[j]+'" stroke-width="2"/>';
    });
    s+='<rect x="'+(x(i)-12)+'" width="24" y="25" height="180" fill="transparent"><title>'+period(r.ym)+(r.ym.endsWith('-02')?'月均':'')+'　'+labels.map((l,j)=>l+' '+f(r[keys[j]])).join('　')+' 亿千瓦时</title></rect>';
  });
  return '<div class="mo-key"><b>'+labels[0]+'</b><b>'+labels[1]+'</b><span>亿千瓦时</span></div><div class="mo-plot">'+s+'</svg></div>';
}
function scores(data,state){
  const cells=Object.keys(allNames).map(id=>{
    const groupStats=C.compare(group(data,id),state.year);
    const a=groupStats.stats,lowest=Math.min(...['base','predTrend','predNormal'].map(k=>a[k].wape));
    const cell=k=>'<span'+(a[k].wape===lowest?' class="mo-best"':'')+'>'+f(a[k].wape)+'%</span>';
    return ['<button type="button" data-region="'+id+'" aria-pressed="'+(id===state.id)+'">'+allNames[id]+'</button>',groupStats.rows.length,cell('base'),cell('predTrend'),cell('predNormal'),cell('predWeatherCal')];
  });
  return table(['地区','单月数','上年同月','近六期趋势','趋势与常年气温','实况回放¹'],cells,'各方法加权绝对百分比误差','mo-scores')+
   '<p class="mo-note">绿色标出前三种方法中误差最低的一项。¹ 实况回放使用当月实际天气，只供事后分析。合计行先加总电量再算误差，省际偏差可能相互抵消。</p>';
}
function testPanel(data,state,r) {
  const {stats,rows}=C.compare(r,state.year),k=state.test,a=stats[k];
  const bad=rows.reduce((a,b)=>Math.abs(a[k]-a.actual)>Math.abs(b[k]-b.actual)?a:b);
  const diff=stats.base.wape-a.wape;
  const trail=state.year==='all'?'2024年3月至2026年10月':state.year+'年';
  const title=titleOf(r)+' · '+trail;
  const action='<div class="mo-group">'+select('year','检验期',{all:'全部月份','2024':'2024 年','2025':'2025 年','2026':'2026 年'},state.year)+select('test','比较方法',C.methods,k)+'</div>';
  const desc=C.methods[k]+'。'+(k==='predWeatherCal'?'实况天气仅用于事后回放。':'')+rows.length+' 个共同单月，跨年缺月处断开。';
  return panel(title,desc,
    '<div class="mo-strip"><span>加权绝对误差率 <b>'+f(a.wape)+'%</b></span><span>'+(k==='base'?'累计偏差 <b>'+pct(a.bias)+'</b>':'较上年同月法 <b>'+(diff>=0?'降低':'升高')+f(Math.abs(diff))+' 个百分点</b>')+
    '</span><span>绝对误差最大 <b>'+bad.ym+'　'+signed(bad[k]-bad.actual)+' 亿</b></span></div>'+chart(rows,k)+
    '<p class="mo-note">同期基准是已知的上年同月用电量。2026年3—10月，'+titleOf(r)+'近六期趋势误差率为 '+f(C.compare(r,'2026').stats.predTrend.wape)+'%，加入常年气温后为 '+f(C.compare(r,'2026').stats.predNormal.wape)+'%。</p>'+
    '<details><summary>查看逐月实绩、估计和误差</summary>'+table(['月份','实绩','估计','估计减实绩','相对偏差','近六期起止'],rows.slice().reverse().map(q=>[q.ym,f(q.actual),f(q[k]),signed(q[k]-q.actual),pct(C.yoy(q[k],q.actual)),k==='base'?'—':q.trendMonths[0]+' 至 '+q.trendMonths.at(-1)]),'逐月检验明细')+'</details>',action)+
    panel('五省区同月误差对比','加权绝对误差率（WAPE）＝ 各期绝对误差之和 ÷ 实绩之和。选择地区可切换上方曲线。',scores(data,state),csvBtn('test','导出回测明细'));
}
function forecastPanel(data,state,r) {
  const p=C.project(r,state.method,state.shift),all=C.project(data.regions,state.method,state.shift);
  const action='<div class="mo-group">'+select('method','预测方法',Object.fromEntries(Object.entries(C.methods).slice(0,3)),state.method)+
   '<label>增速调整（百分点）<input type="number" min="-10" max="10" step="0.1" data-field="shift" value="'+state.shift+'"></label><button type="button" data-reset>恢复默认</button></div>';
  const summary='<div class="mo-strip"><span>2026 年预计 <b>'+f(p.current)+' 亿　'+pct(p.currentRate)+'</b></span><span>2027 年预计 <b>'+f(p.next)+' 亿　'+pct(p.nextRate)+'</b></span></div>';
  const foot='<p class="mo-note">2026年采用1—10月累计加后两月推算。2027年1—2月合并，11、12月以上年推算值为基数。后两月不重复施加气温修正。年度同比按同组累计和推算值计算。</p>';
  const items=all.series.map(q=>[q.name,pct(q.rate),f(q.prior),f(q.current),pct(C.yoy(q.current,q.prior)),f(q.next),pct(C.yoy(q.next,q.current))]);
  items.push(['五省区合计','—',f(all.prior),f(all.current),pct(all.currentRate),f(all.next),pct(all.nextRate)]);
  const losses=C.includeLoss(all,state.loss26,state.loss27);
  const field=(yr)=>'<label>20'+yr+' 年线损<input type="number" min="0" step="any" placeholder="未填" data-field="loss'+yr+'" value="'+esc(state['loss'+yr])+'"></label>';
  return panel(titleOf(r)+' · 月度推算',C.methods[state.method]+'，各省增速统一调整 '+signed(state.shift,1)+' 个百分点。图中1—2月显示月均，表内为两月合计。',summary+chart(p.rows,'value',true)+
    table(['统计期','基期来源','同期基数','趋势推算','气温与日历修正','预测值'],p.rows.map(x=>[period(x.ym),x.source,f(x.base),f(x.trend),signed(x.weather),f(x.value)]),'月度预测明细')+foot,action)+
    panel('年度对比与线损','单位为亿千瓦时。增速假设已含手动调整，列示的年增速还受年内实绩和天气情景影响。',table(['地区','增速假设','2025 累计','2026 预计','同比','2027 预计','同比'],items,'年度对比')+
    '<div class="mo-loss"><h4>南方区域另计西电东送线损</h4><p>仅填写尚未计入分省电量的年度线损，单位为亿千瓦时。空白表示未知，明确填 0 才按零处理。</p><div class="mo-group">'+field('26')+field('27')+
    '<output>含线损合计　2026 年 <b>'+f(losses.current)+'</b>　2027 年 <b>'+f(losses.next)+'</b>　同比 <b>'+pct(losses.rate)+'</b></output></div></div>',csvBtn('forecast','导出五省区推算'));
}
function auditRows(regions,only) {
  return regions.flatMap(r=>r.history.map(q=>({...q,name:r.name}))).filter(q=>!only||Math.abs(q.gap)>=.1)
   .sort((a,b)=>b.ym.localeCompare(a.ym));
}
function growthRows(data) {
  const all=C.progress(data.regions);
  return [...data.regions.map(r=>[r.name,C.progress([r])]),['五省区合计',all]].map(([name,q])=>
    [name,q.ytd,q.rate,q.increase,q.increase/all.increase*100,q.now,q.monthRate]);
}
function auditPanel(data,state,r) {
  const list=auditRows(r,state.only),flag=auditRows(r,true);
  const largest=flag.slice().sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap))[0];
  const rows=list.map(q=>[period(q.ym),q.name,f(q.monthly,4),f(q.ytd,4),q.gap==null?'—':f(q.gap+q.monthly,4),q.gap==null?'—':signed(q.gap,4),
     q.gap==null?badge('两月合计'):Math.abs(q.gap)>=.1?badge('复核','mo-mark'):'']);
  const summary=largest?'最大差异在'+largest.name+largest.ym+'，累计差额比单月值'+(largest.gap>0?'多':'少')+f(Math.abs(largest.gap))+'亿千瓦时。':'当前范围内未见达到提示阈值的差异。';
  const lift=growthRows(data);
  const total=panel('五省区用电增量分布','增量贡献按本省区同比增量除以五省区合计增量计算。电量单位为亿千瓦时。',
    table(['地区','1—10月累计','累计同比','同比增量','增量贡献','10月当月','当月同比'],
    lift.map(([name,vol,rate,inc,share,month,mRate])=>[name,f(vol),pct(rate),signed(inc),f(share)+'%',f(month),pct(mRate)]),'五省区同比增量','mo-progress'),csvBtn('progress','导出增量对比'));
  return total+panel(titleOf(r)+' · 两套序列核对','差异 ＝ 本期累计 − 上期累计 − 当月值。按原始精度计算，表内单位为亿千瓦时。',
    '<div class="mo-strip"><span>差异绝对值 ≥ 0.1 亿千瓦时　<b>'+flag.length+' 条</b></span><span>'+summary+'</span></div>'+
    '<p class="mo-note">差异可由取整、修订或统计口径变化造成，具体原因需回查。0.1 亿为展示提示阈值，不据此替换任何原值。1—2月只有合计。</p>'+
    '<label class="mo-only"><input type="checkbox" data-field="only" '+(state.only?'checked':'')+'> 只看待复核记录</label>'+
    table(['统计期','省区','当月值','累计值','累计差额','差异','备注'],rows,'单月和累计对照','mo-audit'),csvBtn('audit','导出所列记录'));
}
function sources(data){
  const rows=data.regions.map(r=>[r.name,r.monthlyId,r.ytdId,r.station,'<a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.source)+' ↗</a>',esc(r.ref)]);
  const notes=[
    ['数据边界','2024年起采用同组分省用电量。原始单位为万千瓦时，除以10,000后换算为亿千瓦时。原表只列汇编平台，未单列原始发布机构。历史训练底表来自 Power-Lab。海南旧单序列另存，比较时不与新表拼接。'],
    ['单月与累计','1—2月直接读取二月累计，两个月不作拆分。3—12月回测只用当月值，模型输入保留两位小数。年内进度与年度基数用累计序列。公共资料只核对上表列出的时段。'],
    ['滚动检验','每月以去年同月为基数。近六期增速按此前六个可比单月之和与上年相同月份之和计算。剔除缺月，逐期重估。这里按统计期截断，未重建每个历史发布日期和当时版本。'],
    ['气象情景','用预测月之前十年同月的制冷度日（24℃）和采暖度日（18℃）均值，与上年同月对比。省会气象站为代理，系数根据此前月度残差估计。实况回放单独展示，不能据此承诺预测精度。'],
    ['春节与外推','一至二月合并能减轻春节错期影响。检验范围只覆盖3—12月，无法验证前两月及跨年多步精度。今明两年按截至10月的近六期趋势固定外推，可调增速。尚未单列经济、来水和大型项目投产情景。'],
    ['区域与线损','合计取五省区之和，不另计西电东送线损。只有按年补入额外线损后才显示含线损结果。该结果用于研究试算。']
  ];
  return panel('指标代码与公开资料','十条序列的原表更新时间为 '+data.sourceUpdated+'。右侧为2026年公开对照值，单位为亿千瓦时或同比增速。',
    table(['省区','当月代码','累计代码','气象站','公开核对材料','核对范围'],rows,'来源与抽查','mo-source')+'<p class="mo-note">数据按本地版本保留。点击资料链接将打开外部网页。</p>')+
    panel('计算口径与适用范围','',notes.map(q=>'<div class="mo-method"><h4>'+q[0]+'</h4><p>'+q[1]+'</p></div>').join('')+
    '<p><a href="https://github.com/Power-Lab/china-load-simulation" target="_blank" rel="noopener noreferrer">历史用电量底表 ↗</a>　气象资料采用站内 ERA5 度日序列。</p>');
}
function exportRows(d,s,kind){
  const regions=group(d,s.id);
  if(kind==='progress')return [['地区','1—10月累计（亿千瓦时）','累计同比（%）','同比增量（亿千瓦时）','增量贡献（%）','10月当月（亿千瓦时）','当月同比（%）'],...growthRows(d)];
  if(kind==='audit')return [['统计期','省区','当月（亿千瓦时）','累计（亿千瓦时）','累计差额减当月值（亿千瓦时）','差异绝对值达0.1亿'],
    ...auditRows(regions,s.only).map(q=>[period(q.ym),q.name,q.monthly,q.ytd,q.gap,q.gap===null?'两月合计':Math.abs(q.gap)>=.1?'是':'否'])];
  if(kind==='test')return [['省区','月份','实绩（亿千瓦时）','上年同月','近六期趋势','趋势与常年气温','实况天气回放（事后）','趋势样本月份'],
    ...Object.keys(allNames).flatMap(id=>C.compare(group(d,id),s.year).rows.map(r=>[allNames[id],r.ym,r.actual,r.base,r.predTrend,r.predNormal,r.predWeatherCal,r.trendMonths.join('、')]))];
  const all=C.project(d.regions,s.method,s.shift);
  const loss=C.includeLoss(all,s.loss26,s.loss27);
  const out=[['省区','统计期','基数来源','基数（亿千瓦时）','趋势推算','气温与日历修正','预测（亿千瓦时）','方法','调整（百分点）','另计年线损（亿千瓦时）','含线损合计（亿千瓦时）']];
  for(const p of [...all.series,{...all,name:'五省区合计',monthly:all.rows}]){
    for(const r of p.monthly)out.push([p.name,period(r.ym),r.source,r.base,r.trend,r.weather,r.value,C.methods[s.method],s.shift,null,null]);
    const isAll=!p.id;
    out.push([p.name,'2026全年','1—10月累计及后两月推算',null,null,null,p.current,C.methods[s.method],s.shift,isAll?s.loss26:null,isAll?loss.current:null]);
    out.push([p.name,'2027全年','全年推算',null,null,null,p.next,C.methods[s.method],s.shift,isAll?s.loss27:null,isAll?loss.next:null]);
  }
  return out;
}
function download(name,rows){
  const body=rows.map(r=>r.map(q=>'"'+String(typeof q==='number'?Number(q.toFixed(6)):q??'').replace(/"/g,'""')+'"').join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+body],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='五省区用电_'+name+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function render(host,inline) {
  host.innerHTML='<div class="mo"><p>正在读取各省区的月度用电量…</p></div>';
  try{
    const d=inline||await fetch('./data/forecast/monthly-study.json').then(res=>{if(!res.ok)throw Error('月表加载失败');return res.json()});
    C.validate(d);
    const s={id:'sum',tab:'test',year:'all',test:'predNormal',method:'predNormal',shift:0,only:false,loss26:'',loss27:''};
    function draw() {
      const r=group(d,s.id), now=C.progress(r),g=C.progress(d.regions);
      const name=allNames[s.id],top=inline&&s.id==='sum'?'南方五省区月度用电与预测':name+'用电进度';
      const head='<div class="mo-head"><header><div><span class="mo-upper">能源电力供需实验室　/　月度研究　·　'+d.asOf+'</span><h2>'+top+'</h2></div>'+
        '<div class="mo-actions">'+select('id','地区',allNames,s.id)+(inline?'<button type="button" data-print>打印当前页</button>':'')+'</div></header>'+
        '<div class="mo-cards">'+kpi('1—10月累计 · 亿千瓦时',f(now.ytd),'同比 '+pct(now.rate))+kpi('10月当月 · 亿千瓦时',f(now.now),'同比 '+pct(now.monthRate))+
        kpi('1—10月同比增量 · 亿千瓦时',signed(now.increase),r.length===1?'占五省区增量 '+f(now.increase/g.increase*100)+'%':'未另计西电东送线损')+'</div></div>';
      const nav='<div class="mo-nav" role="group" aria-label="研究视图">'+Object.entries(tabs).map(([key,v])=>'<button type="button" data-view="'+key+'" aria-pressed="'+(s.tab===key)+'">'+v+'</button>').join('')+(inline?'':'<a style="padding:8px 12px" href="#load/national">全国用电量预测 →</a><a style="padding:8px 12px" href="#load/industry">产业用电与预测检验 →</a><a style="padding:8px 12px" href="#load/sector">分行业预测与偏差</a><a style="padding:8px 12px" href="#load/climate">气温与用电增量</a><a style="padding:8px 12px" href="#load/cities">多城气温与择优</a><a style="padding:8px 12px" href="#load/projects">项目增量 →</a>')+'</div>';
      const inner=s.tab==='sources'?sources(d):s.tab==='forecast'?forecastPanel(d,s,r):s.tab==='check'?auditPanel(d,s,r):testPanel(d,s,r);
      host.innerHTML='<article class="mo">'+head+(s.id==='sum'?'<p class="mo-reference">分省累计值相加同比增长 '+f(g.rate)+'%。<a href="https://wap.sasac.gov.cn/n2588025/n2588124/c36281652/content.html" target="_blank" rel="noopener noreferrer">南方电网公布值为 6.8% ↗</a>，两者相差约 '+f(g.rate-6.8)+' 个百分点，原因待核。</p>':'')+nav+'<div class="mo-warn" role="alert"></div>'+inner+
       '<footer>2026年10月数据　·　1—2月只列合计　·　来源栏未单列原始发布机构，详见来源与方法。'+(r.length===1?'　'+esc(r[0].note):'')+'</footer></article>';
    }
    function handle(button) {
      const a=button.dataset;
      if(a.file)return download({test:'同月回测',progress:'增量对比',audit:'累计核对',forecast:'年度推算'}[a.file],exportRows(d,s,a.file));
      if('print' in a)return window.print();
      if(a.view)s.tab=a.view;
      if(a.region)s.id=a.region;
      if('reset' in a)Object.assign(s,{method:'predNormal',shift:0,loss26:'',loss27:''});
      draw();
      if(a.region)host.querySelector('.mo-box')?.scrollIntoView({block:'start'});
      if(a.view)host.querySelector('[data-view="'+s.tab+'"]')?.focus({preventScroll:true});
    }
    host.onclick=e=>{const b=e.target.closest('.mo button');if(b)handle(b)};
    host.onchange=e=>{
      const el=e.target,key=el.dataset.field;
      if(!key)return;
      const old=s[key];
      try {
        if(el.validity.badInput||(key==='shift'&&el.value===''))throw Error('请填写有效数值');
        s[key]=key==='shift'?Number(el.value):key==='only'?el.checked:el.value;
        if(key.startsWith('loss')&&s[key]!=='')s[key]=Number(s[key]);
        draw();
        host.querySelector('[data-field="'+key+'"]')?.focus({preventScroll:true});
      } catch(err) {
        s[key]=old;el.value=old;
        host.querySelector('.mo-warn').textContent=err.message+'，已恢复原值。';
        host.querySelector('.mo-warn').scrollIntoView({block:'nearest'});
      }
    };
    host.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.target.blur()};
    draw();
  }catch(e){host.innerHTML='<div class="mo" role="alert">无法完成月度对照，'+esc(e.message)+'。</div>'}
}
root.MonthlyStudy={render,exportRows};
})(globalThis);
