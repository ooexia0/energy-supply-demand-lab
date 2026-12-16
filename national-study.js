(function(root){
'use strict';
const C=root.NationalCore;
const tabs={outlook:'逐月预测',scenario:'情景与目标',verify:'历史回测',structure:'用电结构',sources:'来源与方法'};
const labels={annual:'年度预测',month:'逐月预测',pair:'合并期预测',cases:'情景比较',goals:'目标反推',methods:'各方法预测',scores:'回测汇总',detail:'单月检验',replay:'跨年检验',actual:'历史资料',sectors:'用电结构',refs:'趋势与天气',splits:'春节分配'};
const titles={base:'各期沿用上年同期的电量。',trend:'按最近六个可比单月合计同比外推。',normal:'按近六期用电趋势外推，预测期气温取此前十年同月平均水平。',neutral:'先估计天气对前六期同比的影响，再按常年气温推算各月。',pace:'按最近一期累计用电量相对上年同期的增速外推。',parts:'三次产业和城乡居民用电分别按各自累计增速推算，再加总。'};
const f=(n,p=2)=>Number.isFinite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:p,maximumFractionDigits:p}):'—';
const sign=(n,p=2)=>Number.isFinite(n)?(n>0?'+':'')+f(n,p):'—';
const pct=n=>Number.isFinite(n)?f(n)+'%':'—';
const change=n=>Number.isFinite(n)?sign(n)+'%':'—';
const esc=v=>String(v).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const choose=(k,label,values,sel)=>'<label>'+label+'<select data-nkey="'+k+'">'+Object.entries(values).map(([id,n])=>'<option value="'+id+'" '+(String(sel)===id?'selected':'')+'>'+n+'</option>').join('')+'</select></label>';
const num=(k,label,value,min,max)=>'<label>'+label+'<input data-nkey="'+k+'" type="number" min="'+min+'" max="'+max+'" step="any" value="'+value+'"></label>';
const btn=(key,id,label,active=false)=>'<button type="button" data-n'+key+'="'+id+'"'+(active?' aria-pressed="true"':'')+'>'+label+'</button>';
const dl=(k,title)=>btn('csv',k,title||'导出'+labels[k]);
const note=(t,cls='')=>'<p class="nc-note '+cls+'">'+t+'</p>';
const panel=(title,desc,content,actions='')=>'<section class="mo-box"><header><div><h3>'+title+'</h3><p>'+desc+'</p></div><div class="mo-group">'+actions+'</div></header>'+content+'</section>';
const stat=(name,value,sub)=>'<div><span>'+name+'</span><strong>'+value+'</strong><small>'+sub+'</small></div>';
const url=(href,t)=>'<a href="'+esc(href)+'" target="_blank" rel="noopener noreferrer">'+t+' ↗</a>';
const methodList=Object.keys(C.methods);
const cec='https://www.chinapower.org.cn/index.php/detail/463605.html';
function table(head,rows,label,css=''){
  return '<div class="mo-scroll" tabindex="0" role="region" aria-label="'+label+'"><table class="'+css+'"><thead><tr>'+
    head.map(t=>'<th scope="col">'+t+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(r=>'<tr>'+r.map((x,i)=>i?'<td>'+x+'</td>':'<th scope="row">'+x+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function initial(d){return {...C.defaults(d),page:'outlook',year:'all',sample:'all',target:4,month:'2026-10',sourceYear:'2026',scope:'ytd'}}
function cases(d,s){
  return [['偏低',-1],['基准',0],['偏高',1]].map(([label,n])=>({label,n,...C.project(d,{method:s.method,tail:n,annual:n,share:s.share})}));
}
function sectors(d,s){
  const r=d.rows.find(q=>q.ym===s.month),prior=d.rows.find(q=>q.ym===yearBefore(s.month));
  const a=r[s.scope],b=prior[s.scope],sum=a[0]-b[0];
  return [...C.names,'全社会'].map((name,i)=>{
    const j=(i+1)%5,delta=a[j]-b[j];
    return {name,actual:a[j],before:b[j],delta,growth:C.rate(a[j],b[j]),pull:100*delta/b[0],share:sum?100*delta/sum:null};
  });
}
function yearBefore(ym){return (Number(ym.slice(0,4))-1)+ym.slice(4)}
function forecastChart(d,p,compact=false){
  const a=d.rows.filter(q=>q.ym>='2026-03').map(q=>q.levels[0]).concat(p.rows.slice(0,2).map(q=>q.value));
  const b=p.monthly.slice(2).map(q=>q.value);
  const lo=Math.floor((Math.min(...a,...b)-180)/500)*500,hi=Math.ceil((Math.max(...a,...b)+230)/500)*500;
  const x=i=>compact?58+32*i:76+76*i,y=q=>230-(q-lo)*194/(hi-lo),peak=Math.max(...b),j=b.indexOf(peak);
  const path=(arr,start,color,dash=false)=>{
    const points=arr.map((q,i)=>x(i+start)+','+y(q)).join(' ');
    return '<polyline points="'+points+'" stroke="'+color+'" stroke-width="3" fill="none" stroke-linejoin="round" '+(dash?'stroke-dasharray="6 5"':'')+'/>'+
      arr.map((q,i)=>'<circle cx="'+x(i+start)+'" cy="'+y(q)+'" r="4.3" fill="white" stroke="'+color+'" stroke-width="2.6"><title>'+
      (color==='#08796a'?2027:2026)+'年'+(start+i+1)+'月　'+f(q)+' 亿千瓦时</title></circle>').join('');
  };
  let svg='<svg viewBox="0 0 990 274" role="img" aria-label="2026年3月至10月实绩、当年后两个月和2027年预测电量"><rect x="798" y="28" width="158" height="202" fill="#faf5ed" rx="5"/>';
  for(let i=0;i<=4;i++){
    const v=lo+(hi-lo)*i/4;
    svg+='<line x1="64" x2="956" y1="'+y(v)+'" y2="'+y(v)+'" stroke="#dfe8e6"/><text x="55" y="'+(y(v)+4)+'" text-anchor="end">'+f(v,0)+'</text>';
  }
  for(let i=0;i<12;i++)svg+='<text x="'+x(i)+'" y="257" text-anchor="middle">'+(i+1)+'月</text>';
  const tx=Math.max(117,Math.min(compact?352:875,x(j)));
  svg+=path(a.slice(0,8),2,'#577898')+path(a.slice(7),9,'#b76a28',true)+path(b,0,'#08796a')+
    '<rect x="'+(tx-68)+'" y="'+(y(peak)-34)+'" rx="5" width="136" height="24" fill="#09685f"/><text x="'+tx+'" y="'+(y(peak)-17)+'" text-anchor="middle" style="fill:#fff;font-weight:600">'+(j+1)+'月　'+f(peak,0)+'</text></svg>';
  if(compact)return svg.replace('0 0 990 274','0 0 430 274').replace('x="798"','x="361"').replace('width="158"','width="64"').replaceAll('x2="956"','x2="426"').replaceAll('x1="64"','x1="54"').replaceAll('x="55"','x="49"');
  return '<div class="nc-key"><span>2026年实绩</span><span>2026年预测</span><span>2027年预测</span><small>亿千瓦时</small></div><div class="mo-plot nc-plot" tabindex="0">'+svg+forecastChart(d,p,true)+'</div>';
}
function outlook(d,s,p){
  const hits=d.rows.filter(q=>q.ym>='2026-02'),map=new Map(hits.map(x=>[x.ym,x]));
  const top=p.monthly.slice(2).reduce((a,b)=>a.value>=b.value?a:b);
  const values=p.rows.slice(2).map(q=>{
    const r=map.get(q.priorYm);
    return [q.ym.endsWith('-02')?'1—2月':Number(q.ym.slice(-2))+'月',f(q.base),r?'公布值':'预测值',f(q.value),change(q.growth),sign(q.value-q.base)];
  });
  const delta=p.next-p.current,last=C.sum(p.rows.slice(0,2),'value');
  const extra=p.settings.method==='neutral'?'2026年5—10月用电量合计同比增长 '+pct(C.rate(p.fx.trend,1))+'，按模型扣除同期天气差异后，估计趋势增速为 '+pct(C.rate(p.fx.neutral,1))+'。':'';
  return panel('全国月度用电量','2026年1—2月仅列合计。2027年1月、2月为分配估计，可在情景页修改1月占比。',
      forecastChart(d,p)+note('预计2026年11月、12月分别用电 <b>'+f(p.rows[0].value,0)+'</b>、<b>'+f(p.rows[1].value,0)+'</b> 亿千瓦时。2027年预计用电量最高的月份为'+Number(top.ym.slice(-2))+'月，约 <b>'+f(top.value,0)+'</b> 亿千瓦时。')+
      '<p class="mo-note">'+titles[s.method]+extra+' 单月电量最高的月份与最大负荷出现的月份可能不同。</p>',dl('month','导出14个月预测'))+
    panel('两年逐月对照','电量单位为亿千瓦时。2027年11—12月以上年预测值为基数。',
      table(['月份','2026年','数据性质','2027年预测','同比','同比增量'],[...values,['全年',f(p.current),'累计加预测',f(p.next),change(p.nextRate),sign(delta)]],'全国分月预测','mo-progress nc-annual')+
      '<div class="nc-split"><div>2027年1—2月合计<b>'+f(p.rows[2].value)+'</b></div><div>1月分配估计<b>'+f(p.jan)+'</b></div><div>2月分配估计<b>'+f(p.feb)+'</b></div></div>'+
      '<p class="mo-note">前两月按合计计算同比。2026年全年按前十个月累计 '+f(p.history,0)+' 加后两个月预测 '+f(last)+' 计算，比各期相加多 '+f(p.monthsGap,0)+' 亿千瓦时。这部分差额不作分月分摊。表中增速和合计用未四舍五入数据计算。</p>',
      dl('pair','导出同期对照')+dl('annual'));
}
function scenario(d,s,p){
  const control='<div class="mo-group nc-inputs">'+num('tail','2026年末两月调整',s.tail,-10,10)+num('annual','2027年增速调整',s.annual,-10,10)+
    num('share','1月占前两月比重（%）',s.share,40,65)+btn('reset','yes','恢复默认')+'</div>';
  const rows=cases(d,s).map(r=>[btn('case',r.n,r.label,s.tail===r.n&&s.annual===r.n),sign(r.n,0),f(r.current,0),change(r.currentRate),f(r.next,0),change(r.nextRate)]);
  const goals=[4,4.5,s.target].map(n=>C.target(d,p,n));
  const q=goals.at(-1);
  const rows2=methodList.map(k=>{const m=C.project(d,{method:k});return [btn('method',k,C.methods[k],k===s.method),f(m.current,0),change(m.currentRate),f(m.next,0),change(m.nextRate)]});
  return panel('调整需求增速','在所选方法的基础增速上加减百分点。按回车键或移开焦点即可更新。',control+
    note('当前试算的2026年和2027年用电量分别为 <b>'+f(p.current,0)+'</b> 和 <b>'+f(p.next,0)+'</b> 亿千瓦时。2027年1月、2月分别为 '+f(p.jan,0)+' 和 '+f(p.feb,0)+' 亿千瓦时。')+
    table(['预设情景','两期调整（百分点）','2026年','同比','2027年','同比'],rows,'预设情景','mo-scores nc-case')+
    '<p class="mo-note">选择情景可套用参数，两年的增速调整也可分开设置。高低情景反映增速变动的影响，不表示统计置信区间。修改1月占比不影响前两月合计。2026年11—12月的试算会改变次年同期基数。</p>',dl('cases'))+
    panel('全年达到目标增速，最后两个月需要多少电量','按2025年全年 '+f(p.prior,0)+' 亿千瓦时和2026年前十个月实绩反推。正差额表示当前预测低于目标。',
      '<div class="mo-group nc-goal">'+num('target','2026年全年目标增速（%）',s.target,0,15)+'</div>'+
      note('若全年增长 '+pct(s.target)+'，11—12月用电量合计需达到 <b>'+f(q.tail,0)+'</b> 亿千瓦时，同比变动 '+change(q.rate)+'，较当前测算'+(q.diff>=0?'多 ':'少 ')+f(Math.abs(q.diff),0)+' 亿千瓦时。','nc-warm')+
      table(['全年增速','全年电量','后两月电量','后两月同比','与预测差额'],goals.slice(0,2).map(g=>[pct(g.percent),f(g.year,0),f(g.tail,0),change(g.rate),sign(g.diff,0)]),'中电联预测区间对应需求')+
      '<p class="mo-note">'+url(cec,'中电联三季度全国电力供需形势分析预测报告')+'预计2026年全年用电量增长4%—4.5%。此处按公布的电量水平反推，不调整模型参数。表中电量均为亿千瓦时。</p>',dl('goals'))+
    panel('不同方法的全年预测','下表统一按增速调整为零测算。点击方法名称可切换方法并将增速调整清零。',table(['方法','2026年','同比','2027年','同比'],rows2,'全年预测对照','mo-scores'),dl('methods'));
}
function verify(d,s){
  const tests=C.roll(d,s.year,s.sample==='direct');
  const stats=methodList.map(k=>({k,...C.score(tests,k)}));
  const best=stats.reduce((a,b)=>a.wape<b.wape?a:b),chosen=stats.find(q=>q.k===s.method);
  const rows=stats.map(r=>[btn('method',r.k,C.methods[r.k],s.method===r.k),r.n,pct(r.wape),change(r.bias),f(r.mae),f(r.peak)]);
  const monthly=[...tests].reverse().map(t=>[t.ym,t.cutoff,f(t.actual),f(t[s.method]),sign(t[s.method]-t.actual),change(C.rate(t[s.method],t.actual))]);
  const fixed=C.replay(d,s.method);
  const head=choose('year','统计期',{all:'全部年份',2024:'2024年',2025:'2025年',2026:'2026年'},s.year)+choose('sample','检验月份',{all:'含12月差额',direct:'仅公布单月值'},s.sample);
  return panel('逐月滚动回测','先用此前可用的统计期推算，再对照该月实绩。下表不叠加情景调整。',
    note('共 '+tests.length+' 个月，所选方法的加权绝对误差率为 <b>'+pct(chosen.wape)+'</b>。同一批月份中，'+C.methods[best.k]+'的误差率最低，为 '+pct(best.wape)+'。')+
    table(['方法','期数','加权绝对误差率','偏差率','月均绝对误差','最大绝对误差'],rows,'六种方法检验','mo-scores nc-scores')+
    '<p class="mo-note">加权绝对误差率为各期绝对误差合计除以实绩合计。偏差率为预测合计除以实绩合计再减一，正值表示高估。电量单位为亿千瓦时。1—2月不参加单月检验，12月用全年减前11个月复算，可按上方条件排除。</p>'+
    '<details><summary>查看所选方法的逐月偏差</summary>'+table(['预测月','电量资料截至','实绩','预测','预测减实绩','相对偏差'],monthly,'单月检验明细')+'</details><div class="mo-group nc-download">'+dl('scores')+dl('detail')+'</div>',head)+
    panel('只用截至当年10月的数据预测后续用电量','预测截至日期按统计月份确定，未逐期还原首次发布日期及后续修订。以下两表单位为亿千瓦时。',
      table(['资料截至','11—12月实绩¹','11—12月预测','两月偏差率','全年实绩','全年预测'],fixed.map(r=>[r.cutoff,f(r.tailReal,0),f(r.tail,0),change(r.tailBias),f(r.currentReal,0),f(r.current,0)]),'年末两月预测','nc-tail')+
      '<p class="mo-note">¹ 后两个月实绩按全年减前十个月累计计算。跨年时仅用当时预测的11—12月作为次年同期基数。</p>'+
      table(['资料截至','次年检验范围','实绩','预测','相对偏差'],fixed.map(r=>[r.cutoff,r.scope,f(r.nextReal,0),f(r.next,0),change(r.nextBias)]),'次年预测检验','nc-replay')+
      note('完整次年检验目前只有2024年、2025年两组。2026年只比较前十个月。默认方法参考了这批检验结果，误差还需用新月份继续检验。','nc-warm'),dl('replay'));
}
function structure(d,s){
  const dates=Object.fromEntries([...d.rows].reverse().filter(q=>q.ym>='2023-02').map(q=>[q.ym,q.ym]));
  const z=sectors(d,s),q=d.rows.find(x=>x.ym===s.month),ytd=s.scope==='ytd';
  const title=ytd?s.month.slice(0,4)+'年1—'+Number(s.month.slice(-2))+'月':C.period(s.month);
  const biggest=z.slice(0,4).sort((a,b)=>b.delta-a.delta)[0];
  const regional=['2025-10','2026-10'].map(k=>{
    const base=yearBefore(k);
    const total=t=>d.rows.find(q=>q.ym===t).ytd[0];
    const a=C.rate(total(k),total(base)),b=C.rate(d.south[k],d.south[base]);
    return [k.slice(0,4)+'年1—10月',f(total(k),0),change(a),f(d.south[k]),change(b),sign(b-a)];
  });
  const dif=z.at(-1).delta-C.sum(z.slice(0,4),'delta');
  const noteText='按前后两期电量计算，'+biggest.name+(biggest.delta>0?'用电增量最大':'用电增量在四项中居首')+'，为 '+sign(biggest.delta,0)+' 亿千瓦时，对全社会用电增速的影响为 '+sign(biggest.pull)+' 个百分点。';
  return panel(title+'用电变化','拉动按分项增量除以上年同期全社会用电量计算。增量贡献按全社会用电增量计算。',note(noteText)+
    table(['分项','上年同期','本期','增量','同比','拉动（百分点）','增量贡献'],z.map(r=>[r.name,f(r.before,0),f(r.actual,0),sign(r.delta,0),change(r.growth),sign(r.pull,3),pct(r.share)]),'全社会及各产业用电','mo-progress nc-parts')+
    '<p class="mo-note">电量单位为亿千瓦时。'+(ytd?'累计':q.kind==='residual'?'12月按全年减前11个月推算，未列公布增速':q.kind==='pair'?'1—2月合并':'本月')+
    (ytd||q.kind!=='residual'?'公布同比为 '+pct(ytd?q.ytdRate:q.rate)+'，与按两期电量计算的同比可能不同。':'。')+
    (dif?'总增量比四项相加'+(dif>0?'多':'少')+Math.abs(dif)+'亿千瓦时。':'')+'增量贡献在全社会增量为零时留空，增量为负时结合增量方向解读。</p><div class="nc-download">'+dl('sectors')+'</div>',
    choose('month','截至',dates,s.month)+choose('scope','口径',{ytd:'年内累计',levels:'当期'},s.scope))+
    panel('全国与南方五省区同期对照','两组增速均按相同统计期电量复算。',table(['统计期','全国电量','全国同比','五省区电量','五省区同比','增速差（百分点）'],regional,'全国与南方五省区用电量')+
      '<p class="mo-note">增速差为五省区减全国。全国用国家能源局口径，五省区为站内分省表合计，未另加西电东送线损。两组数据仅作同期对照。</p>');
}
function sources(d,s,p){
  const rows=d.rows.filter(r=>r.ym.startsWith(s.sourceYear)).map(q=>[q.kind==='pair'?'1—2月':q.ym,q.kind==='residual'?'年度差额':q.kind==='pair'?'合并':'单月',
    f(q.levels[0],0),pct(q.rate),f(q.ytd[0],0),pct(q.ytdRate),sign(q.gap,0),url(q.url,q.published)+(q.monthUrl?' '+url(q.monthUrl,'当月'):'')]);
  const text=[
    ['统计口径','全国全社会用电量采用国家能源局发布的全国值，2023年5月同时参照中电联及媒体所载分项。年度进度取累计值。单月保留原数，公布同比和按电量计算的同比并列核对。各年1—2月合并，12月取全年减前11月，差额不充当直接公布的单月值。'],
    ['基准方法','最近六个可比单月的实绩合计，除以上年同期按本年天气和春节日期调整后的电量合计，估计用电趋势。再以上年同月为基数，按此前十年同月平均冷暖度日数和春节日期修正。预报时不使用目标月实况天气。'],
    ['样本与参数','站内2015—2021年31省区可加总的历史月表辅助估计气温响应。2022年起使用全国资料。估计时排除2020—2022年样本。十城按固定权重加总，制冷、采暖度日阈值分别为24℃和18℃。北方与西部代表性有限。'],
    ['十城权重',Object.entries(d.stations).map(([n,v])=>n+v+'%').join('、')+'。权重沿用原预测工具，用于近似全国气象影响。'],
    ['跨年处理','同一次试算的趋势不随预测月份滚动更新。2027年11、12月沿用2026年同期预测值作基数，避免重复修正天气。2027年全年为各期预测相加。分产业法按四项各自累计增速外推，合计保留分项与总量的原始差异。'],
    ['春节分月','先预测1—2月合计，分月只作参考。2027年春节在2月上旬，取2016年和2019年分省历史用电量合计，先将2016年2月按28天折算，再平均两年1月占比，得到 '+pct(C.defaults(d).share)+'。不单独计算前两月各自同比。'],
    ['情景范围','默认使用常年气温。极端气象、厄尔尼诺强度、产业项目投产和临时停产没有单独设定。可在情景页调整增速观察结果。预测结果为研究试算。']
  ];
  return panel('全国用电量原始资料','2022年2月至2026年10月共53期。差额为当期累计减上期累计再减当月。电量单位为亿千瓦时。',
    table(['统计期','类别','当期电量','公布同比','年内累计','累计同比','差额','资料链接'],rows,'全国资料发布明细')+
    '<p class="mo-note">1—2月与12月不计算差额。资料链接按网页日期列示。'+url(cec,'中电联2026年三季度预测')+'　'+url('https://chinajob.mohrss.gov.cn/h5/c/2026-11-09/635850.shtml','2027年节假日安排')+'</p>',
    choose('sourceYear','年份',{2022:'2022',2023:'2023',2024:'2024',2025:'2025',2026:'2026'},s.sourceYear)+dl('actual','导出全部53期'))+
    panel('预测方法和适用范围','',text.map(([n,v])=>'<div class="mo-method"><h4>'+n+'</h4><p>'+v+'</p></div>').join(''),dl('refs')+dl('splits'));
}
function csvRows(d,s,key){
  const p=C.project(d,s),m=C.methods[s.method],info=[m,s.tail,s.annual,s.share],head=['预测方法','年末调整(百分点)','次年调整(百分点)','1月占比(%)'];
  if(key==='annual')return [['年份','上年用电量','本年用电量','同比(%)','增量(亿千瓦时)',...head],
    [p.year,p.prior,p.current,p.currentRate,p.current-p.prior,...info],[p.year+1,p.current,p.next,p.nextRate,p.next-p.current,...info]];
  if(key==='month'||key==='pair')return [['统计期','数据性质','上年基数(亿千瓦时)','基数或分配依据','气温修正前','气温修正量','预测(亿千瓦时)','同比(%)',...head],
    ...(key==='month'?p.monthly:p.rows).map(q=>[key==='pair'&&q.ym.endsWith('-02')?C.period(q.ym):q.ym,q.base?'预测':'分配估计',q.base,q.source,q.trend,q.weather,q.value,q.growth,...info])];
  if(key==='cases'||key==='methods')return [['方法','方案','2026年预测','同比(%)','2027年预测','同比(%)','年末调整(百分点)','次年调整(百分点)'],
    ...(key==='cases'?[...cases(d,s),{...p,label:'当前设置'}]:methodList.map(method=>C.project(d,{method}))).map(r=>[C.methods[r.settings.method],r.label||'零调整',r.current,r.currentRate,r.next,r.nextRate,r.settings.tail,r.settings.annual])];
  if(key==='goals')return [['目标增速(%)','全年目标','11—12月所需电量','所需同比(%)','比当前预测多','当前预测',...head],...[...new Set([4,4.5,s.target])].map(x=>{const r=C.target(d,p,x);return [x,r.year,r.tail,r.rate,r.diff,p.current,...info]})];
  if(key==='scores'||key==='detail'){
    const data=C.roll(d,s.year,s.sample==='direct');
    if(key==='scores')return [['年份','样本','方法','期数','加权绝对误差率(%)','偏差率(%)','平均绝对误差','最大绝对误差'],...methodList.map(k=>{const a=C.score(data,k);return [s.year==='all'?'全部':s.year,s.sample==='direct'?'仅公布单月':'含12月差额',C.methods[k],a.n,a.wape,a.bias,a.mae,a.peak]})];
    return [['月份','基期截至','实绩口径','实绩(亿千瓦时)',...Object.values(C.methods),'近期样本','常年气温起点','常年气温末月'],...data.map(t=>[t.ym,t.cutoff,t.kind,t.actual,...methodList.map(k=>t[k]),t.months.join('、'),t.first,t.last])];
  }
  if(key==='replay')return [['方法','资料截至','后两月实绩','后两月预测','偏差(%)','全年实绩','全年预测','次年范围','次年实绩','次年预测','次年偏差(%)'],
    ...methodList.flatMap(k=>C.replay(d,k).map(t=>[C.methods[k],t.cutoff,t.tailReal,t.tail,t.tailBias,t.currentReal,t.current,t.scope,t.nextReal,t.next,t.nextBias]))];
  if(key==='sectors')return [['统计期','口径','分项','上年同期','本期','增量','同比(%)','拉动(百分点)','贡献率(%)'],...sectors(d,s).map(t=>[C.period(s.month),s.scope==='ytd'?'年内累计':'当期',t.name,t.before,t.actual,t.delta,t.growth,t.pull,t.share])];
  if(key==='actual')return [['统计期','当期口径','全社会',...C.names,'当期公布同比(%)','累计全社会',...C.names.map(k=>'累计'+k),'累计公布同比(%)','累计差额','资料日期','来源网址','当月补充链接'],
    ...d.rows.map(t=>[C.period(t.ym),{month:'公布当月',residual:'全年减前11月',pair:'前两月合计'}[t.kind],...t.levels,t.rate,...t.ytd,t.ytdRate,t.gap,t.published,t.url,t.monthUrl])];
  if(key==='refs')return [['用途','统计期/资料截至','历史月份','实绩','上年同月','天气调整系数','调整后基数'],
    ...[...d.vintages,...d.tests].flatMap(r=>r.refMonths.map(t=>[r.ym?'单月检验':'跨年预测',r.ym||r.cutoff,t.ym,t.actual,t.base,t.adjustment,t.base*t.adjustment]))];
  if(key==='splits')return [['历史年份','1月电量','2月电量','2月天数','折算1月占比(%)','默认1月占比(%)','当前占比(%)'],...d.splits.map(t=>[t.year,t.jan,t.feb,t.days,t.janPct,C.defaults(d).share,s.share])];
  throw Error('导出内容无效');
}
function download(d,s,key){
  const raw=csvRows(d,s,key).map(r=>r.map(v=>'"'+String(typeof v==='number'?Number(v.toFixed(8)):v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob(['\ufeff'+raw],{type:'text/csv;charset=utf-8'}));
  link.download='全国用电量_'+labels[key]+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),2000);
}
async function render(host,inline){
  host.innerHTML='<p>正在核对全国用电资料…</p>';
  try{
    const d=C.validate(inline||await fetch('./data/forecast/national-study.json').then(r=>{if(!r.ok)throw Error('月表未能加载');return r.json()}));
    const s=initial(d);
    function draw(){
      const p=C.project(d,s),cur=d.rows.at(-1);
      const body=({outlook,scenario,verify,structure,sources})[s.page](d,s,p);
      const selected=s.tail||s.annual||s.share!==C.defaults(d).share;
      const tag=selected?'<div class="nc-selected">当前调整　年末两月 '+sign(s.tail)+' 个百分点　次年 '+sign(s.annual)+' 个百分点　1月占比 '+pct(s.share)+' '+btn('reset','yes','恢复默认')+'</div>':'';
      host.innerHTML='<article class="mo nc"><div class="mo-head"><header><div><span class="mo-upper">能源电力供需实验室　/　全国</span><h2>全国全社会用电量预测</h2></div>'+
        '<div class="mo-actions">'+choose('method','预测方法',C.methods,s.method)+(inline?btn('print','1','打印当前页'):'<a href="#load/monthly">五省区预测</a><a href="#load/sector">分行业预测</a><a href="#load/climate">气温与用电增量 →</a>')+'</div></header>'+
        '<div class="mo-cards">'+stat('2026年1—10月实绩',f(p.history,0),'亿千瓦时　公布同比 '+change(cur.ytdRate))+
        stat('2026年全年预测',f(p.current,0),'亿千瓦时　同比 '+change(p.currentRate))+
        stat('2027年全年预测',f(p.next,0),'亿千瓦时　同比 '+change(p.nextRate))+'</div></div>'+
        '<div class="mo-nav" role="group" aria-label="全国用电分析">'+Object.entries(tabs).map(([k,n])=>btn('tab',k,n,s.page===k)).join('')+'</div>'+
        tag+'<p class="nc-error" role="alert"></p>'+body+'<footer>研究试算　·　全国全社会用电量取自国家能源局等公开资料，实绩截至2026年10月。跨年预测按统计期截断，未使用11月及以后实况。</footer></article>';
    }
    host.onclick=e=>{
      const b=e.target.closest('.nc button');if(!b)return;
      const a=b.dataset;
      if(a.ncsv)return download(d,s,a.ncsv);
      if(a.nprint)return window.print();
      if(a.ntab)s.page=a.ntab;
      if(a.nreset)Object.assign(s,C.defaults(d),{target:4});
      if(a.ncase!=null)s.tail=s.annual=Number(a.ncase);
      if(a.nmethod){s.method=a.nmethod;s.tail=s.annual=0}
      draw();
      if(a.ntab)host.querySelector('[data-ntab="'+s.page+'"]').focus({preventScroll:true});
    };
    host.onchange=e=>{
      const el=e.target,k=el.dataset.nkey;
      if(!k)return;
      const old={...s};
      try{
        if(!el.validity.valid||el.value==='')throw Error('请填写 '+el.min+' 至 '+el.max+' 之间的有效数值');
        s[k]=el.type==='number'?Number(el.value):el.value;
        draw();host.querySelector('[data-nkey="'+k+'"]')?.focus({preventScroll:true});
      }catch(err){
        Object.assign(s,old);el.value=s[k];host.querySelector('.nc-error').textContent=err.message+'，已保留原值。';
      }
    };
    host.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.target.blur()};
    draw();
  }catch(err){host.innerHTML='<p role="alert">全国预测未能加载。'+esc(err.message)+'</p>'}
}
root.NationalStudy={render,initial,csvRows};
})(globalThis);
