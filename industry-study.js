(function(root){
'use strict';
const C=root.IndustryCore;
const opts={sum:'五省区合计',...C.names}, periods={all:'全部可比月份',2024:'2024年',2025:'2025年',2026:'2026年'};
const tabs={test:'同月回测',econ:'产量与用电',sector:'分产业增量',next:'次月试算',source:'来源与方法'};
const labels={stats:'误差汇总',detail:'回测明细',actual:'经济与用电',parts:'增量分解',trial:'分项预测对比',next:'次月试算',raw:'广西分月原值',template:'输入模板',refs:'分产业公开资料'};
const escape=x=>String(x).replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]));
const f=(n,p=2)=>Number.isFinite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:p,maximumFractionDigits:p}):'—';
const sign=(n,p=2)=>Number.isFinite(n)?(n>0?'+':'')+f(n,p):'—';
const per=n=>Number.isFinite(n)?f(n)+'%':'—';
const change=n=>Number.isFinite(n)?sign(n)+'%':'—';
const choose=(k,label,values,sel)=>'<label>'+label+'<select data-key="'+k+'">'+Object.entries(values).map(([id,n])=>'<option value="'+id+'" '+(String(sel)===id?'selected':'')+'>'+n+'</option>').join('')+'</select></label>';
const btn=(key,v,text,active=false)=>'<button type="button" data-'+key+'="'+v+'"'+(active?' aria-pressed="true"':'')+'>'+text+'</button>';
const dl=(k,caption)=>btn('csv',k,caption||'导出'+labels[k]);
const stat=(name,num,note)=>'<div><span>'+name+'</span><strong>'+num+'</strong><small>'+note+'</small></div>';
const panel=(title,desc,main,actions='',cls='')=>'<section class="mo-box '+cls+'"><header><div><h3>'+title+'</h3><p>'+desc+'</p></div><div class="mo-group">'+actions+'</div></header>'+main+'</section>';
const note=(x,style='')=>'<p class="ix-note '+style+'">'+x+'</p>';
const textDiff=n=>Math.abs(n)<.0005?'持平':(n>0?'降低 ':'升高 ')+f(Math.abs(n),3)+' 个百分点';
const lagOptions={1:'截至上月',2:'截至上上月'};
function table(heading,rows,caption,classes=''){
  return '<div class="mo-scroll" tabindex="0" role="region" aria-label="'+caption+'"><table class="'+classes+'"><thead><tr>'+
    heading.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(row=>'<tr>'+row.map((x,i)=>i?'<td>'+x+'</td>':'<th scope="row">'+x+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function scope(d,s){
  const list=d.regions.map(r=>C.roll(r,s.lag,r.id===s.target?{iva:s.va,product:s.prod}:{}));
  const all=[C.combined(list),...list],focus=all.find(r=>r.id===s.id);
  const active=s.privateRows||d.gx;
  return {all,list,focus,stats:C.score(focus,s.year),active,changes:C.comparable(active),trials:C.sectorBench(active).filter(q=>s.privateRows||q.ym>='2024-03')};
}
function barDelta(rows){
  const values=rows.map(r=>Math.abs(r.normal-r.actual)-Math.abs(r.fusion-r.actual));
  const limit=Math.max(.1,...values.map(Math.abs))*1.12;
  const n=rows.length,step=866/n,x=i=>56+step*(i+.5),zero=115,y=v=>zero-v*78/limit;
  const tags={'2024':[],'2025':[],'2026':[]};
  let svg='<svg role="img" aria-label="逐月绝对误差减少量，正值表示融合误差较低" viewBox="0 0 950 233">';
  for(const m of [-1,-.5,0,.5,1]){
    const v=m*limit;
    svg+='<line x1="55" x2="924" y1="'+y(v)+'" y2="'+y(v)+'" stroke="'+(m===0?'#90a9a8':'#e1e9e8')+'"/><text x="48" y="'+(y(v)+4)+'" text-anchor="end">'+f(v,limit<2?2:1)+'</text>';
  }
  rows.forEach((q,i)=>{
    const v=values[i],w=Math.min(44,step*.61),a=x(i);
    tags[q.ym.slice(0,4)].push(i);
    const desc=q.ym+'　绝对误差'+(v>=0?'减少':'增加')+f(Math.abs(v))+' 亿千瓦时';
    svg+='<rect x="'+(a-w/2)+'" width="'+w+'" rx="2" y="'+Math.min(zero,y(v))+'" height="'+Math.abs(zero-y(v))+'" fill="'+(v>=0?'#08796a':'#c96b35')+'"><title>'+desc+'</title></rect>'+
      '<text x="'+a+'" y="216" text-anchor="middle">'+Number(q.ym.slice(5))+'月</text>';
  });
  for(const [yr,js] of Object.entries(tags)){
    if(js.length===0)continue;
    if(js[0])svg+='<path d="M'+(x(js[0])-step/2)+' 12v188" stroke="#a5b5b5" stroke-dasharray="3 4"/>';
    svg+='<text x="'+((x(js[0])+x(js.at(-1)))/2)+'" y="19" font-weight="bold" text-anchor="middle">'+yr+' 年</text>';
  }
  return '<div class="ix-key"><span>误差减少</span><span>误差增加</span><small>亿千瓦时</small></div><div class="mo-plot ix-plot">'+svg+'</svg></div>';
}
function testView(d,s,u){
  const z=u.stats, title=opts[s.id], period=s.year==='all'?'2024年3月至2026年10月':s.year+'年3月至'+(s.year==='2026'?'10':'12')+'月';
  const peak=z.rows.map(q=>({ym:q.ym,v:Math.abs(q.normal-q.actual)-Math.abs(q.fusion-q.actual)})).sort((a,b)=>a.v-b.v);
  const detail=table(['月份','经济数据末月','实绩','原模型','加入工业增加值','两项融合','融合偏差','绝对误差减少量'],
    [...z.rows].reverse().map(r=>[r.ym,r.end,f(r.actual),f(r.normal),f(r.iva),f(r.fusion),sign(r.fusion-r.actual),sign(Math.abs(r.normal-r.actual)-Math.abs(r.fusion-r.actual))]),'逐月预测误差');
  const actions=choose('year','检验期',periods,s.year)+choose('lag','工业数据',lagOptions,s.lag);
  const list=u.all.map(r=>{
    const a=C.score(r,s.year);
    return [btn('reg',r.id,r.name,s.id===r.id),per(a.normal),per(a.iva),per(a.fusion),'<b class="'+(a.diff>=0?'ix-good':'ix-bad')+'">'+sign(a.diff,3)+'</b>',a.wins+' / '+a.n];
  });
  const conclusion='在'+period+'可比单月中，加入两项工业指标后，'+title+'的加权绝对误差率'+textDiff(z.diff)+'。'+(z.diff>0?'还需按年份检验改善能否持续。':'继续以原模型为基准，经济指标用于解释差异。');
  return panel(title+' · 哪些月份误差变小了','原模型采用近六期用电趋势和常年气温。两项融合再加入规上工业增加值和产品产量。',
    note(conclusion)+barDelta(z.rows)+
    '<div class="ix-extremes"><span>最大改善　<b>'+(peak.at(-1).v>0?peak.at(-1).ym+'　'+f(peak.at(-1).v)+' 亿千瓦时':'无')+'</b></span><span>最大增加　<b>'+(peak[0].v<0?peak[0].ym+'　'+f(-peak[0].v)+' 亿千瓦时':'无')+'</b></span></div>'+
    '<details><summary>查看逐月估计与实绩（亿千瓦时）</summary>'+detail+'</details>',actions)+
    panel('分省检验结果','误差率越低越好。选择地区可查看该地区的逐月表现。',
    table(['地区','原模型','加入工业增加值','两项融合','误差率降低（百分点）','改善月数 / 总数'],list,'各模型同一批月份的加权绝对误差率','mo-scores ix-compare')+
    '<p class="mo-note">误差率（WAPE）＝ 绝对误差合计 ÷ 实绩合计。降低值为原模型减融合模型，负数表示误差增大。合计先按月汇总电量，省际误差可能抵消。工业数据时滞只改变工业指标的可用范围。</p>',dl('stats')+dl('detail'));
}
function monthly(d,ym){
  return d.regions.map(r=>{
    const q=r.records.find(a=>a.ym===ym),p=C.features(r).find(a=>a.ym===ym);
    return {id:r.id,name:r.name,product:r.product,unit:r.unit,value:p.output,production:p.product,iva:p.iva,power:q.reported,rate:C.rate(q.reported,q.reportedPrior)};
  });
}
function econView(d,s,u){
  const rows=monthly(d,s.month);
  const values=rows.map(q=>[q.name,f(q.power),change(q.rate),change(q.iva),q.product,f(q.value,1)+' '+q.unit,change(q.production)]);
  const dates=Object.fromEntries([...u.focus.tests].reverse().map(q=>[q.ym,q.ym]));
  const max=Math.max(1,...rows.flatMap(q=>[Math.abs(q.rate),Math.abs(q.iva)]))*1.1;
  const segments=rows.map(q=>'<div class="ix-pair"><b>'+q.name+'</b><div>'+[q.rate,q.iva].map((v,i)=>{
    const width=Math.abs(v)*50/max;
    return '<div class="ix-hrow"><div class="ix-track"><i style="left:'+(v<0?50-width:50)+'%;width:'+width+'%;background:'+(i?'#537aae':'#08796a')+'"></i></div><strong>'+change(v)+'</strong></div>';
  }).join('')+'</div></div>').join('');
  const opposite=rows.filter(q=>q.rate*q.iva<0).map(r=>r.name);
  return panel(s.month+' · 当月用电和工业生产','图中以零为中线。向左表示同比下降，向右表示同比增长。',
    '<div class="ix-key ix-blue"><span>全社会用电量同比</span><span>规上工业增加值同比</span></div><div class="ix-bars">'+segments+'</div>'+
    note((opposite.length?opposite.join('、')+'的全社会用电量与规上工业增加值同比方向相反。':'本月各省区未出现两项同比一升一降的情况。')+'全社会用电还包括服务业和居民等用电，单项产品产量只能辅助分析。'),choose('month','统计期',dates,s.month))+
    panel('重点产品当月产量对照','产品增速由同一序列的当月和上年同月产量计算。不同量纲的产品不加总。',table(['地区','用电量（亿千瓦时）','用电同比','规上工业同比','产品','当月产量','产量同比'],values,'用电与重点产品产量')+
    '<p class="mo-note">此表用于同期解释。预测检验会把工业数据至少滞后一个月。用电增速按原始电量计算，2024年同期基数取站内2023年月表。</p>',dl('actual','导出28个月数据'));
}
function sectorView(d,s,u){
  const map=Object.fromEntries([...u.changes].reverse().map(q=>[q.ym,q.ym]));
  const current=u.changes.find(q=>q.ym===s.sectorMonth)||u.changes.at(-1);
  const vals=[...current.rows,current.gap,current.total];
  const major=current.rows.slice().sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta))[0];
  const data=vals.map(q=>[q.name,f(q.b),f(q.a),sign(q.delta),change(q.rate),sign(q.pull,3),per(q.share)]);
  const scope=s.privateRows?'本地月表':'广西统计局月表';
  const controls=choose('sectorMonth','当月',map,current.ym)+dl('parts');
  const trial=u.trials;
  const err=k=>100*C.sum(trial.map(r=>Math.abs(r[k]-r.actual)))/C.sum(trial,'actual');
  const compare=trial.length?'<div class="ix-tiles"><div>共同检验月<b>'+trial.length+' 期</b></div><div>全社会总量直接推算<b>'+per(err('total'))+'</b></div><div>四项分别推算后加总<b>'+per(err('split'))+'</b></div></div>'+
  '<p class="mo-note">'+trial[0].ym+' 至 '+trial.at(-1).ym+'。两法均用此前六个可比单月合计同比外推上年同月，按同一张表的全社会实绩评价。仅比较分项建模的作用，没有加入气温或工业修正。</p>':
  note('当前月表缺少六组更早的可比单月，暂时只能核对增量。');
  return panel(scope+' · '+current.ym,'单位为亿千瓦时。拉动按分项增量除以上年全社会电量计算。贡献按分项增量除以全社会增量计算。',
    note('全社会用电量同比变化 '+sign(current.total.delta)+' 亿千瓦时，变化量绝对值最大的是'+major.name+'，拉动 '+sign(major.pull)+' 个百分点。')+
    table(['分项','上年同月','当月','增量','同比','拉动（百分点）','增量贡献'],data,'分产业电量及增量贡献','mo-progress')+
    '<p class="mo-note">总量与分项差单列，包含发布精度影响。总增量为零时不算贡献率，分母为负时须结合增量正负解读。'+(s.privateRows?'当前使用导入的单月值。':'广西二月为当地月表直接列出的二月当月值，与其他页面的一至二月累计值分开使用。2022年4月原表无值。')+'</p>',controls)+
    panel('分开预测四项是否更准','第一、第二、第三产业和城乡居民四项在同一批单月上分别推算。误差率越低越好。',compare,trial.length?dl('trial'):'')+
    panel('用自己的月表复算','一次替换一个省区。请粘贴含表头的 CSV 或从 Excel 复制六列。单位为亿千瓦时，缺月请略过整行。',
      '<textarea aria-label="单省区分产业月表" rows="4" maxlength="60000" placeholder="'+C.header+'&#10;2025-10,100,5,60,20,15&#10;2026-10,110,5,65,22,18"></textarea>'+
      '<div class="mo-group">'+btn('import','yes','套用本地数据')+btn('reset','sector','恢复广西月表')+dl('template')+dl('raw','导出广西原表')+'</div><p class="ix-local" role="status"></p>'+
      '<p class="mo-note">至少提供一组相邻年度同月数据，总量与分项差不超过0.03亿千瓦时。只在当前页内存计算，刷新或离开后清空。不影响其他省区回测。</p>');
}
function nextView(d,s,u){
  const hit=u.list.find(r=>r.id===s.target),q=hit.next,ref=d.regions.find(r=>r.id===s.target);
  const number=(key,n,m)=>'<label>'+n+'<input aria-label="'+n+'" data-key="'+key+'" type="number" step="any" min="'+(-m)+'" max="'+m+'" value="'+s[key]+'"></label>';
  const base=C.roll(ref,s.lag).next;
  const p=panel('2026年11月 · 单省区敏感性试算','用电观测截至2026年10月。调整近期两期平均增速相对前四期的变化，单位为百分点。一次只调整所选地区。',
    '<div class="mo-group ix-controls">'+choose('target','试算地区',C.names,s.target)+number('va','规上工业变化调整',10)+number('prod',ref.product+'变化调整',40)+btn('reset','trial','清零')+'</div><p role="alert" class="ix-alert"></p>'+
    '<div class="ix-tiles"><div>原模型（亿千瓦时）<b>'+f(q.normal)+'</b></div><div>未调整的融合值<b>'+f(base.fusion)+'</b></div><div>试算后的融合值<b>'+f(q.fusion)+'</b></div></div>'+
    note(ref.name+'引用的工业指标月份为 '+q.dates.join('、')+'。规上工业和产品增速的变化分别为 '+sign(q.ivaDelta)+'、'+sign(q.productDelta)+' 个百分点。按当前设置，较未调整的融合值变化 '+sign(q.fusion-base.fusion)+' 亿千瓦时。')+
    '<p class="mo-note">工业和产品调整范围分别为 ±10、±40 个百分点。模型将单项输入限制在规定范围内，最终修正不超过原模型的 ±3%。'+(Math.abs(q.rawI+q.rawP)>3?'本次合计修正已触及上限。':'')+'调整不改变历史回测。</p>',choose('lag','工业数据',lagOptions,s.lag));
  return p+panel('各省区试算结果','电量单位为亿千瓦时。合计不另计西电东送线损，11月结果仅作条件试算。',
    table(['地区','上年同月','原模型','加入工业增加值','两项融合','融合减原模型','修正幅度'],[...u.list,u.all[0]].map(r=>{
      const a=r.next;
      return [r.name,f(a.base),f(a.normal),f(a.iva),f(a.fusion),sign(a.fusion-a.normal),change(a.pp)];
    }),'次月推算','mo-progress')+'<p class="mo-note">原模型与五省区月度预测页的默认情景保持一致。后续月份的经济变量尚未观测，本页不把当期修正幅度延伸到全年。</p>',dl('next'));
}
function sourceView(d){
  const names={...opts,sum:'南网经营区'};
  const rows=d.regions.map(r=>[r.name,r.monthlyId,r.ivaId,r.product,r.unit,r.productId]);
  const releases=d.releases.map(r=>{
    const complete=r.values.every(Number.isFinite);
    const gap=complete?r.total-C.sum(r.values):null;
    const type=r.shares?'占比 / 同比':complete?'电量 / 同比':r.values.some(Number.isFinite)?'部分电量 / 同比':'同比';
    return [names[r.id],r.period,type,...C.sectors.map((v,i)=>(r.shares?per(r.shares[i])+' / ':r.values.some(Number.isFinite)?f(r.values[i])+' / ':'')+per(r.rates[i])),
      f(r.total),sign(gap),'<a target="_blank" rel="noopener noreferrer" href="'+escape(r.url)+'">'+escape(r.source)+' ↗</a>'];
  });
  const notes=[
    ['指标对齐','规上工业增加值用可比价当月同比。产量同比用当月产量除以上年同月产量减一。剔除一、二月，统一使用3月至12月的可比单月。各省产量只代表该产品。'],
    ['训练与检验','原模型为近六期趋势加历史同期气温。以实绩相对原模型的偏差为因变量，训练从2023年3月开始。每次先预测再纳入该月实绩，最初10期仅训练。2024年3月至2026年10月共28个检验月。'],
    ['经济变量','取截至上月或上上月能对齐的最近六个单月。近两期平均增速减前四期均值，规上工业除以5，产品产量除以20，再各限制在±2以内。未取得直接单月值的月份不作插补。'],
    ['模型参数','分省拟合无截距岭回归，惩罚系数固定为12。训练偏差以百分点计，截在±15内，最终修正限制在±3%。单变量模型只含规上工业，双变量模型再加重点产品。未将全部月份用于挑选参数。'],
    ['适用边界','按统计月份先后检验，没有逐期还原实际发布日期和初值。切换时滞只作用于工业数据。原模型仍使用此前电量和历史气象。结果不能证明因果关系，单月精度不能外推为年度精度。']
  ];
  return panel('指标代码与口径','规上工业增加值和产品产量均取国家统计局数据。五条产品序列更新于2026年11月18日，统计期截至10月。',
    table(['省区','用电量','工业增加值','产品','单位','产量代码'],rows,'分省月度指标代码')+
    '<p class="mo-note">五省区用电量来自站内月表，汇编序列未单列原始发布机构。2023年及以前采用 Power-Lab 历史月表。广西分产业数据另取广西壮族自治区统计局2026年12月2日更新的月表。全社会、一产、二产、三产和居民代码依次为 '+d.gxIds.join('、')+'。</p>')+
    panel('分产业用电公开资料','电量单位为亿千瓦时。不同统计期分行列示，缺项留空。表中资料仅供比对，不进入月度模型。',
    table(['地区','期间','列示口径',...C.sectors,'全社会','总量减四项','发布资料'],releases,'分项口径与差额','ix-ref')+
    note('广东上半年四项相加比该报告所列总量少4.04亿千瓦时，差异原因待核。云南和海南所列为各分项增速，不由增速反推分项电量。经营区占比和增速不分摊至省区。','ix-amber'),dl('refs'))+
    panel('复算方法','',notes.map(([name,t])=>'<div class="mo-method"><h4>'+name+'</h4><p>'+t+'</p></div>').join(''));
}
function csvRows(d,s,key){
  const u=scope(d,s);
  if(key==='stats')return [['地区','检验期','工业数据截至','期数','原模型WAPE(%)','加入工业增加值WAPE(%)','融合WAPE(%)','误差率降低(百分点)','改善月数'],
    ...u.all.map(r=>{const a=C.score(r,s.year);return [r.name,s.year==='all'?'2024年3月至2026年10月':s.year,lagOptions[s.lag],a.n,a.normal,a.iva,a.fusion,a.diff,a.wins]})];
  if(key==='detail')return [['地区','预测月份','经济资料截至','训练期数','实绩(亿千瓦时)','原模型','加入工业增加值','融合','融合偏差','绝对误差减少量','经济样本月份','工业变化(百分点)','产量变化(百分点)','单项系数','融合工业系数','融合产量系数','修正幅度(%)'],
    ...u.all.flatMap(r=>C.score(r,s.year).rows.map(q=>[r.name,q.ym,q.end,q.trained,q.actual,q.normal,q.iva,q.fusion,q.fusion-q.actual,Math.abs(q.normal-q.actual)-Math.abs(q.fusion-q.actual),q.dates.join('、'),q.ivaDelta,q.productDelta,q.beta?.single,q.beta?.industrial,q.beta?.product,q.pp]))];
  if(key==='actual')return [['月份','省区','全社会用电量(亿千瓦时)','用电同比(%)','规上工业增加值同比(%)','产品','当月产量','单位','产量同比(%)','工业增加值代码','产品代码'],
    ...u.focus.tests.flatMap(t=>monthly(d,t.ym).map((a,i)=>[t.ym,a.name,a.power,a.rate,a.iva,a.product,a.value,a.unit,a.production,d.regions[i].ivaId,d.regions[i].productId]))];
  if(key==='parts')return [['资料','月份','分项','同期(亿千瓦时)','当月(亿千瓦时)','增量','同比(%)','拉动(百分点)','贡献(%)'],...u.changes.flatMap(q=>[...q.rows,q.gap,q.total].map(k=>[s.privateRows?'本地导入':'广西统计局',q.ym,k.name,k.b,k.a,k.delta,k.rate,k.pull,k.share]))];
  if(key==='trial')return [['资料','月份','实绩(亿千瓦时)','总量法','分项法',...C.sectors,'前期样本'],...u.trials.map(q=>[s.privateRows?'本地导入':'广西统计局',q.ym,q.actual,q.total,q.split,...q.parts,q.used.join('、')])];
  if(key==='next')return [['地区','试算月','工业数据截至','工业变化调整(百分点)','产量变化调整(百分点)','原模型(亿千瓦时)','单变量','融合','融合相对原模型(%)','工业分量(限幅前)','产品分量(限幅前)'],
    ...[...u.list,u.all[0]].map(r=>{const q=r.next;return [r.name,q.ym,q.end,r.id==='sum'?null:r.id===s.target?s.va:0,r.id==='sum'?null:r.id===s.target?s.prod:0,q.normal,q.iva,q.fusion,q.pp,q.rawI,q.rawP]})];
  if(key==='raw')return [C.header.split(','),...d.gx.map(q=>[q.ym,q.total,...q.values])];
  if(key==='template')return [C.header.split(','),['2025-10',100,5,60,20,15],['2026-10',110,5,65,22,18]];
  if(key==='refs')return [['地区','期间','全社会(亿千瓦时)','类别','用电量(亿千瓦时)','增速(%)','占比(%)','资料','链接'],...d.releases.flatMap(r=>C.sectors.map((n,i)=>[r.id==='sum'?'南方电网经营区':opts[r.id],r.period,r.total,n,r.values[i],r.rates[i],r.shares?.[i],r.source,r.url]))];
  throw Error('请选择要导出的表格');
}
function download(rows,key){
  const cell=v=>typeof v==='number'?Number(v.toFixed(7)):v??'';
  const raw=rows.map(r=>r.map(v=>'"'+String(cell(v)).replaceAll('"','""')+'"').join(',')).join('\r\n');
  const u=URL.createObjectURL(new Blob(['\ufeff'+raw],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.download='产业用电_'+labels[key]+'.csv';a.href=u;a.click();setTimeout(()=>URL.revokeObjectURL(u),1500);
}
function init(){return {page:'test',id:'sum',year:'all',lag:1,month:'2026-10',sectorMonth:'2026-10',privateRows:null,va:0,prod:0,target:'gd'}}
async function render(host,inline){
  host.innerHTML='<p>正在对齐各省区的可比月份…</p>';
  try{
    const d=C.validate(inline||await fetch('./data/forecast/industry-study.json').then(r=>{if(!r.ok)throw Error('产业月表未能加载');return r.json()}));
    const s=init();
    function draw(){
      const u=scope(d,s),z=u.stats;
      const active=s.page==='test';
      const kpis=active?'<div class="mo-cards">'+stat('原模型误差率',per(z.normal),'用电趋势与常年气温')+
        stat('两项融合误差率',per(z.fusion),'较原模型'+textDiff(z.diff))+stat('误差减少的月份',z.wins+' / '+z.n,'其余 '+(z.n-z.wins-z.ties)+' 个月增大，'+z.ties+' 个月持平')+'</div>':'';
      const main=({test:testView,econ:econView,sector:sectorView,next:nextView,source:sourceView})[s.page](d,s,u);
      host.innerHTML='<article class="mo ix"><div class="mo-head"><header><div><span class="mo-upper">能源电力供需实验室　/　2026年10月</span><h2>'+
        (active?opts[s.id]+' · 工业指标预测检验':tabs[s.page])+'</h2></div><div class="mo-actions">'+(active?choose('id','地区',opts,s.id):'')+
        (inline?btn('print','yes','打印当前页'):'<a href="#load/sector">分行业预测与偏差 →</a><a href="#load/monthly">月度预测</a>')+'</div></header>'+kpis+'</div>'+
        '<div class="mo-nav" role="group" aria-label="产业用电页面">'+Object.entries(tabs).map(([k,v])=>btn('page',k,v,s.page===k)).join('')+'</div>'+main+
        '<footer>研究试算　·　工业和产品月度数据来自国家统计局。五省区合计未另计西电东送线损。分产业月表、累计资料和同比增速分别展示。</footer></article>';
    }
    host.onclick=e=>{
      const b=e.target.closest('.ix button');if(!b)return;
      const a=b.dataset;
      if(a.print)return window.print();
      if(a.csv)return download(csvRows(d,s,a.csv),a.csv);
      if(a.import){
        try{
          const rows=C.parseSector(host.querySelector('textarea').value);
          s.privateRows=rows;s.sectorMonth=rows.at(-1).ym;
        }catch(err){host.querySelector('.ix-local').textContent=err.message;return}
      }
      if(a.page){if(a.page!=='sector'&&s.privateRows){s.privateRows=null;s.sectorMonth='2026-10'}s.page=a.page}
      if(a.reg)s.id=a.reg;
      if(a.reset==='trial'){s.va=0;s.prod=0}
      if(a.reset==='sector'){s.privateRows=null;s.sectorMonth='2026-10'}
      draw();
      if(a.reg||a.import||a.reset==='sector')host.querySelector('.ix').scrollIntoView({block:'start'});
      if(a.page)host.querySelector('[data-page="'+s.page+'"]').focus({preventScroll:true});
    };
    host.onchange=e=>{
      const el=e.target,k=el.dataset.key;if(!k)return;
      const previous={...s};
      try{
        if(el.validity.badInput||el.value==='')throw Error('请填写有效数值');
        s[k]=['lag','va','prod'].includes(k)?Number(el.value):el.value;
        if(k==='target'){s.va=0;s.prod=0}
        draw();host.querySelector('[data-key="'+k+'"]')?.focus({preventScroll:true});
      }catch(err){
        Object.assign(s,previous);el.value=s[k];const out=host.querySelector('.ix-alert');if(out)out.textContent=err.message+'，已恢复原值。';
      }
    };
    host.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.target.blur()};
    draw();
  }catch(e){host.innerHTML='<p role="alert">产业用电资料未能加载。'+escape(e.message)+'</p>'}
}
root.IndustryStudy={render,init,csvRows};
})(globalThis);
