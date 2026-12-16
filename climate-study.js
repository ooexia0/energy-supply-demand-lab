(function(root){
'use strict';
const C=root.ClimateCore,areas=Object.keys(C.names);
const tabs={split:'用电增量分解',therm:'气温敏感性',scenario:'2027年情景',spring:'春节错期',check:'滚动回测',source:'资料与方法'};
const labels={split:'增量分解',detail:'逐月分解',inputs:'模型底表',weather:'月度气象',update:'十一月修正',scenario:'逐月情景',compare:'年度情景',spring:'春节分月',checks:'类比复核',score:'误差比较',test:'单月回测',fit:'气温系数',iva:'工业增加值来源',impact:'气温还原'};
const init=()=>({tab:'split',id:'sum',scope:'to2026-10',year:'all',sample:'all',...C.defaults});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=(v,n=2)=>v==null?'—':(Math.abs(v)<.5*10**-n?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n});
const signed=(v,n=2)=>v==null?'—':(v>=.5*10**-n?'+':'')+fmt(v,n);
const percent=v=>fmt(v)+'%';
const period=ym=>ym.startsWith('to')?ym.slice(2,6)+'年1—'+Number(ym.slice(-2))+'月累计':ym.slice(0,4)+'年'+(ym.endsWith('-02')?'1—2':Number(ym.slice(-2)))+'月';
const tag=id=>C.names[id];
const link=(url,name)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(name)+' ↗</a>';
const note=t=>'<p class="mo-note">'+t+'</p>';
const hint=t=>'<div class="ct-note">'+t+'</div>';
const btn=(k,v,name)=>'<button type="button" data-ct'+k+'="'+v+'">'+name+'</button>';
const dl=(k,title='导出表格')=>btn('csv',k,title+' ↓');
const box=(title,txt,actions='')=>'<section class="mo-box"><header><h3>'+title+'</h3><div class="mo-group">'+actions+'</div></header>'+txt+'</section>';
const fold=(title,txt)=>'<details><summary>'+title+'</summary>'+txt+'</details>';
function sel(label,key,items,v){
  return '<label>'+label+'<select data-ctsel="'+key+'">'+Object.entries(items).map(([k,x])=>'<option value="'+k+'"'+(String(v)===k?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>';
}
function table(head,records,cls='',mark=-1){
  return '<div class="mo-scroll" tabindex="0"><table class="'+cls+'"><thead><tr>'+head.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+
    records.map((r,i)=>'<tr'+(i===mark?' class="ct-mark"':'')+'><th scope="row">'+r[0]+'</th>'+r.slice(1).map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const cards=a=>'<div class="mo-cards">'+a.map(([k,v,s])=>'<div><span>'+k+'</span><strong>'+v+'</strong><small>'+s+'</small></div>').join('')+'</div>';
const panel=(heading,title,content)=>({heading,title,content});
const periodOpts=d=>Object.fromEntries(['to2026-10','to2025-12','to2025-10',...C.history(d,'cn').map(r=>r.ym).reverse()].map(m=>[m,period(m)]));
const slabel=s=>(C.cases[s.pattern]||s.pattern.slice(1)+'年气温')+((s.extraC||s.extraH||s.rate)?' · 含手动调整':'');
function bars(items,cls=''){
  const max=Math.max(.001,...items.map(it=>Math.abs(it[1])));
  return '<div class="ct-bars '+cls+'">'+items.map(([label,v,extra])=>{
    const w=Math.abs(v)/max*49;
    return '<div class="ct-line"><span>'+label+'</span><div class="ct-track"><i class="'+(v<0?'ct-neg':'ct-pos')+'" style="width:'+w+'%;left:'+(v<0?50-w:50)+'%"></i></div><b>'+signed(v)+'</b><small>'+extra+'</small></div>';
  }).join('')+'</div>';
}
function driverBars(q){
  return bars(Object.entries(C.parts).filter(([k])=>q[k]!=null&&(k!=='gap'||q.ym.startsWith('to'))).map(([k,v])=>[v,q[k],signed(C.pct(q[k],q.b))+' 点']),'ct-drivers');
}
const compareRows=(d,scope)=>areas.map(id=>({id,...C.summary(d,id,scope)}));
const narrative=(amt,b)=>'气温变化'+(Math.abs(amt)<.005?'对增速的估计影响不足0.01个百分点':(amt<0?'拉低':'拉高')+'用电增速约 '+fmt(Math.abs(amt)*100/b)+' 个百分点');
function split(d,s){
  const q=C.summary(d,s.id,s.scope),rs=compareRows(d,s.scope),keys=Object.keys(C.parts);
  const a=cards([['用电量同比增量',signed(q.growth),'上年同期 '+fmt(q.b)],['其中气温影响',signed(q.climate),'制冷和采暖变化合计'],['实际用电增速',percent(C.pct(q.growth,q.b)),'扣除气温影响后约 '+percent(C.pct(q.growth-q.climate,q.b))]]);
  const byMonth=q.rows.length>1?q.rows:C.history(d,s.id).filter(r=>r.ym.slice(0,4)===s.scope.slice(-7,-3));
  const detail=table(['统计期','实绩','同比增量','制冷','采暖','春节','工业修正','未解释'],byMonth.map(x=>[btn('month',x.ym,period(x.ym)),fmt(x.a),...[x.growth,x.cool,x.heat,x.holiday,x.econ,x.other].map(v=>signed(v))]),'ct-month',byMonth.findIndex(x=>x.ym===s.scope));
  const top='<div class="ct-duo"><div><div class="ct-label"><span>用电增量分项</span><span>亿千瓦时　 /　拉动百分点</span></div>'+driverBars(q)+'</div><div><div class="ct-label"><span>当年各期气温影响</span><span>亿千瓦时　 /　拉动百分点</span></div>'+
    bars(byMonth.map(r=>[btn('month',r.ym,febText(r.ym)),r.climate,signed(C.pct(r.climate,r.b))+' 点']),'ct-series')+'</div></div>';
  const tip=narrative(q.climate,q.b)+'。基础趋势取此前六个可比单月剔除气温和春节差异后的增速。工业项仅估计当月规上工业增速偏离近期均值的影响，其他经济活动仍包含在基础趋势和未解释部分中。';
  return panel(a,period(s.scope)+'用电增量分解',
    box('用电增量来自哪些分项',top+hint(tip)+note('向右为增加，向左为减少。各项按上年同期电量折算拉动百分点。1—2月未单列工业修正。累计差额保留在原期。'),sel('统计期','scope',periodOpts(d),s.scope)+dl('split'))+
    box('全国与五省区对照',table(['地区','实绩','同比增量','基础趋势','气温合计','春节','天数','工业修正','未解释','累计差额'],rs.map(x=>[btn('region',x.id,tag(x.id)),fmt(x.a),...[x.growth,x.trend,x.climate,x.holiday,x.days,x.econ,x.other,x.gap].map(v=>signed(v))]),'ct-areas',areas.indexOf(s.id))+
      note('全国单独建模。五省区先逐省估计后加总，未另计西电东送线损。全国十城指标与省会气温均有代表性限制。'))+
    box('逐月核对',detail+note('选取月份可查看完整分解。全国12月电量用全年减去前11个月计算。')+
      fold('增量计算与核对',keys.map(k=>'<div class="mo-method"><b>'+C.parts[k]+'</b><span>'+desc[k]+'</span></div>').join('')),dl('detail','全部统计期')));
}
function febText(ym){return (ym.endsWith('-02')?'1—2':Number(ym.slice(-2)))+'月'}
const desc={trend:'按此前六个可比单月气温和春节修正后的增长率外推。含经济、产业结构等多种因素。',cool:'相对上年同期，日均温高于24℃的累计度日数变化所对应的电量。',heat:'相对上年同期，日均温低于18℃的累计度日数变化所对应的电量。',holiday:'按春节前8天至节后12天的影响权重计算同比差异。1—2月内的错移大多相抵。',days:'上年同期电量乘以统计天数比减一。闰年2月天数单列。',econ:'当月规上工业增加值同比增速与前六个可比单月均值之差，按此前资料估计修正量。不能代表全部经济贡献。',other:'实绩扣除同期基数、趋势及各项修正后的余额。包含模型误差、项目投产和其他未单列因素。',gap:'本年累计与分月合计的差额，减上年同期同类差额。'};
function thermal(d,s){
  const t=C.sensitivity(d,s.id),u=C.update(d,s.id),q=C.summary(d,s.id,s.scope);
  const head=cards([['7月多10个制冷度日',signed(t.cool),'相当于当月基准的 '+percent(t.coolPct)],['12月多10个采暖度日',signed(t.heat),'相当于当月基准的 '+percent(t.heatPct)],['11月气温修正量',signed(u.change),'2026年11月用电量仍为试算']]);
  const items=areas.map(id=>{const x=C.sensitivity(d,id),r=d.regions.find(v=>v.id===id);return [tag(id),r?.station||'分省加总',percent(x.coolPct),signed(x.cool),percent(x.heatPct),signed(x.heat),r?r.fit[3]:'—']});
  const rows=areas.map(id=>{const x=C.update(d,id);return [tag(id),fmt(x.base),signed(x.cool),signed(x.heat),fmt(x.value),fmt(x.revised)]});
  const adjusted=compareRows(d,s.scope).map(x=>[tag(x.id),fmt(x.a),signed(x.climate),signed(x.excess),fmt(x.neutral)]);
  return panel(head,'制冷与采暖的用电敏感性',
    box('2027年增加10个度日的电量变化',table(['地区','代表气温','7月制冷增幅','增加电量','12月采暖增幅','增加电量','拟合月数'],items,'ct-sense',areas.indexOf(s.id))+
      hint('日均温为27℃的一天产生3个制冷度日，日均温为13℃的一天产生5个采暖度日。度日数体现温差和持续时间，不能直接换算为所有月份均温升高1℃的影响。')+
      note('零值说明代表站样本未识别出稳定的正向系数。云南、贵州的制冷影响及广东、海南的采暖影响可能因此低估。'),dl('fit','参数及敏感性'))+
    box('2026年11月已知气温修正',table(['地区','原预测','制冷修正','采暖修正','修正后试算','全年试算'],rows,'ct-update',areas.indexOf(s.id))+
      note('11月气温资料完整。修正量按11月实际度日数与2016—2025年同月平均之差估算。12月保持原预测，修正结果不自动带入2027年。'),dl('update'))+
    box('同比气温变化和偏离常年的影响',table(['地区','实绩','较上年气温影响','较近十年气温影响','还原至十年平均气温'],adjusted,'',areas.indexOf(s.id))+
      note(period(q.ym)+'较上年同期气温影响为 '+signed(q.climate)+'，较此前十年同期平均气温影响为 '+signed(q.excess)+'。前者解释同比增量，后者用来估算当期在常年气温下的用电量。'),sel('统计期','scope',periodOpts(d),s.scope)+dl('impact')));
}
function options(){
  const opts={...C.cases};
  for(let y=2025;y>=1991;y--)if(!opts['y'+y])opts['y'+y]=y+'年气温';
  return opts;
}
function chart(p){
  const x=i=>60+75*i,hi=Math.max(...p.rows.flatMap(q=>[q.base,q.value])),lo=Math.min(...p.rows.flatMap(q=>[q.base,q.value]));
  const step=Math.max(.01,(hi-lo)/4),y=v=>202-162*(v-lo)/Math.max(.01,hi-lo);
  return '<div class="mo-plot"><svg viewBox="0 0 945 247" role="img" aria-label="2027年逐月基准与情景试算用电量"><rect x="398" y="15" width="300" height="201" fill="#fff7e9"/>'+
    Array.from({length:5},(_,i)=>'<path d="M55 '+(202-i*40.5)+'h860" stroke="#d8e5e3"/><text x="50" y="'+(206-i*40.5)+'" text-anchor="end">'+fmt(lo+i*step,0)+'</text>').join('')+
    ['base','value'].map((key,i)=>'<polyline fill="none" stroke="'+(i?'#07675f':'#b05a27')+'" stroke-width="'+(i?3:2.7)+'" stroke-dasharray="'+(i?'none':'7,5')+'" points="'+p.rows.map((r,j)=>x(j)+','+y(r[key])).join(' ')+'"/>').join('')+
    p.rows.map((r,i)=>'<circle cx="'+x(i)+'" cy="'+y(r.value)+'" r="4" fill="#07675f" stroke="white"><title>'+(i+1)+'月基准 '+fmt(r.base)+'，试算 '+fmt(r.value)+'</title></circle><text x="'+x(i)+'" y="234" text-anchor="middle">'+(i+1)+'月</text>').join('')+
    '</svg></div>';
}
function scenario(d,s){
  const p=C.project(d,s.id,s),presets=Object.entries(C.cases).map(([k,label])=>({label,...C.project(d,s.id,{pattern:k})}));
  const head=cards([['2027年用电量',fmt(p.value),'原基准 '+fmt(p.base)],['较基准增减',signed(p.change),'气温 '+signed(p.climate)+'　趋势 '+signed(p.rate)],['全年同比',percent(p.growth),'较原基准 '+signed(p.growth-p.baseRate)+' 个百分点']]);
  const controls=[['extraC','6—9月每月制冷度日调整',60],['extraH','1、2、12月每月采暖度日调整',60],['rate','各月电量调整（%）',5]].map(([k,l,v])=>'<label>'+l+'<input data-ctnum="'+k+'" type="number" step="any" min="-'+v+'" max="'+v+'" value="'+s[k]+'"></label>').join('');
  const detail=p.rows.map(q=>[febText(q.ym).replace('1—2月','2月'),fmt(q.base),signed(q.cool),signed(q.heat),signed(q.rate),fmt(q.value),signed(q.change)]);
  detail.push(['全年',fmt(p.base),signed(p.cool),signed(p.heat),signed(p.rate),fmt(p.value),signed(p.change)]);
  const cross=areas.map(id=>{const x=C.project(d,id,s);return [tag(id),fmt(x.base),signed(x.warm.change),signed(x.cold.change),signed(x.change),fmt(x.value),percent(x.growth)]});
  return panel(head,'2027年情景比较',
    box('气温情景与用电假设','<form class="ct-form">'+controls+'<button type="submit">应用调整</button>'+btn('reset','1','恢复默认')+'</form><div class="ct-warn" role="alert"></div>'+
      note('度日调整范围为每月 ±60，最低为0。用电量调整范围为基准的 ±5%，独立叠加。按“应用调整”更新，页面默认展示2016年气温对照，平台原预测保持不变。'),sel('气温条件','pattern',options(),s.pattern))+
    box(slabel(s)+'下的月度用电量','<div class="mo-key"><b>当前试算</b><b>原基准</b><span>底色为6—9月　·　亿千瓦时</span></div>'+chart(p)+
      hint('6—9月用电较基准变化 '+signed(p.warm.change)+' 亿千瓦时，1、2、12月合计变化 '+signed(p.cold.change)+' 亿千瓦时。'+(Math.abs(p.change)<.005&&Math.abs(p.top.change)<.005?'各月均与基准一致。':'差异最大的月份为 '+Number(p.top.ym.slice(5))+' 月，变化 '+signed(p.top.change)+' 亿千瓦时。'))+
      table(['月份','原基准','制冷','采暖','电量调整','当前试算','差额'],detail,'ct-monthly',12)+
      note('1—2月基准按历史春节同类年份分配。全年同比以2026年1—10月累计与11、12月原预测之和为基数。'),dl('scenario','当前情景'))+
    box('同一假设下的地区差异',table(['地区','基准','6—9月变化','冬季三月变化','全年变化','试算','全年同比'],cross,'',areas.indexOf(s.id)))+
    box('固定其他条件，仅改变气温',table(['气温条件','6—9月变化','冬季三月变化','全年变化','全年试算','同比'],presets.map(x=>[x.label,signed(x.warm.change),signed(x.cold.change),signed(x.change),fmt(x.value),percent(x.growth)]),'ct-cases')+
      note('本表不含手动调整。1998年、2016年分别为两次超强厄尔尼诺事件的次年，只回放代表站冷暖条件。高温和寒冷按历史同月第90百分位分别设定，不能解读为年度发生概率。'),dl('compare','七组气温假设')));
}
function spring(d,s){
  const x=C.allocation(d,s.id);
  const head=cards([['2027年1—2月合计',fmt(x.pair),'采用平台基准'],['1月分配量',fmt(x.jan),'占两月合计 '+percent(x.share*100)],['2月分配量',fmt(x.feb),'按合计减去1月计算']]);
  const dist=areas.map(id=>{const q=C.allocation(d,id);return [tag(id),fmt(q.pair),fmt(q.daily),fmt(q.late),fmt(q.jan),fmt(q.feb),signed(q.diff)]});
  const checks=C.ids(d,s.id).flatMap(r=>{const y=C.spring(r);return y.rows.map(q=>{
    const a=y.checks.find(t=>t.year===q.year);
    return [r.name,q.date,q.group,fmt(q.jan),fmt(q.feb),percent(q.share*100),a?.peer||'—',fmt(a?.analog),fmt(a?.equal)];
  })});
  const historical=areas.map(id=>{const a=C.ids(d,id).flatMap(r=>C.spring(r).checks);
    return [tag(id),a.length,fmt(C.mean(a,'analog')),fmt(C.mean(a,'equal')),a.filter(q=>q.analog<q.equal).length+' / '+a.length]});
  return panel(head,'春节错期与前两个月用电分配',
    box('固定两月总量，比较不同春节日期下的分月结果',
      table(['地区','两月合计','按天数分1月','春节偏晚时1月','春节上旬时1月','上旬时2月','1月转移量'],dist,'ct-fest',areas.indexOf(s.id))+
      hint('2026年春节为2月17日，2027年为2月6日。保持2027年1—2月合计不变，采用2月上旬样本后，1月分配量较中下旬样本变化 '+signed(x.diff)+' 亿千瓦时，2月反向变化相同。')+
      note('转移量对比的是两种历史分配方案。实际春节还受节前停工、节后复工、气温和需求结构影响。近年只有合计实绩，不能直接核验分月同比。'),dl('spring'))+
    box('历史分月比例能否复用',table(['地区','对照次数','同类春节误差','日均分配误差','同类更优次数'],historical,'',areas.indexOf(s.id))+
      note('按1月占比的绝对误差取平均，单位为百分点。每个可比年用同组另一个年份估计，部分对照用到较晚年份，仅检验分月比例稳定性。合计行汇总五省区的20次检验。')+
      fold('查看各年原值和对照年份',table(['地区','春节日期','分组','1月实绩','2月实绩','1月标准化占比','对照年','同类误差','日均误差'],checks)+
      note('2月按28天折算。2017年春节在1月，只有一例，留作参照。全国早期数据按31省区市月表加总。')),dl('checks','历史复核')));
}
function check(d,s){
  const a=C.score(d,s.id,s.year,s.sample),q=a[1],b=a[2],r=a[4];
  const h=cards([['平台原模型',percent(q.wape),q.n+' 个可比单月'],['气温修正对照',percent(b.wape),'误差率变化 '+signed(b.wape-q.wape,3)+' 个百分点'],['已知气温回放',percent(r.wape),'仅用于事后核对']]);
  const make=l=>table(['方法','期数','加权绝对误差率','平均绝对偏差','累计偏差率','优于原模型'],l.map(x=>[x.label,x.n,percent(x.wape),fmt(x.mae),signed(x.bias)+'%',x.key==='platform'?'—':x.wins+' / '+x.n]),'',l===a?1:-1);
  const row=areas.map(id=>{const v=C.score(d,id,s.year,s.sample);return [tag(id),...v.slice(1).map(y=>percent(y.wape))]});
  return panel(h,'同一批月份的预测与回放',
    box('事前预测可使用的资料',make(a.slice(0,4))+note('前三种对照与加入前期工业指标的试算均只引用此前统计月。按月滚动，不还原首次发布日期和修订版本。全国原模型已修正前期气温，结果接近。'),
      sel('年份','year',{all:'全部',2024:'2024',2025:'2025',2026:'2026'},s.year)+sel('样本','sample',{all:'全部可比单月',summer:'仅6—9月',direct:'统一剔除12月'},s.sample)+dl('score'))+
    box('当月资料公布后的回放',make(a.slice(4))+hint('当月气温回放与气温修正对照只改变预测月气温。两者误差率相差 '+signed(r.wape-b.wape,3)+' 个百分点。回放还可以加入当月工业增速，结果不可作为事前精度。'))+
    box('各地区误差率',table(['地区','原模型','气温修正','加前期工业','实况回放','加当月工业'],row,'ct-tests',areas.indexOf(s.id))+
     note('误差率为各月绝对误差之和除以实绩合计。五省区先逐月加总电量再算误差。2024年3月至2026年10月不含1—2月，2026年仅到10月。'),dl('test','逐月检验')));
}
function source(d,s){
  const ref=d.regions.map(r=>[r.name,r.station,r.origin,r.econ,link(r.url,r.id==='cn'?'累计资料':'部分期间核对')]);
  const list=d.regions[0].records.filter(q=>q.iva!=null);
  const matrix=list.slice().reverse().map(q=>{const j=list.indexOf(q);return [link(d.urls[j],period(q.ym)),...d.regions.map(r=>fmt(r.records.find(x=>x.ym===q.ym).iva,1)+'%')]});
  const methods=[
    ['原始气温','来自 '+link('https://open-meteo.com/en/docs/historical-weather-api','Open-Meteo 历史天气')+' 的 ECMWF ERA5 / ERA5-Land 再分析数据，CC BY 4.0。采用本地月表，1991年1月至2026年11月每月天数完整。按日均温累计高于24℃的温差与低于18℃的温差。'],
    ['代表站','全国按'+Object.entries(d.stations).map(([k,v])=>k+v+'%').join('、')+'加权。五省区各取一座省会城市，不能覆盖省内全部地区。'],
    ['训练与校验','沿用原模型的历史滚动估计。省级2010年起、全国按可用历史逐步纳入，排除2020—2022年。按上期已知资料估计相对趋势残差对度日差和春节权重差的反应，制冷与采暖斜率取非负。全国春节有效样本不足，沿用原模型每单位权重 −0.8% 的假设。'],
    ['同比增量','近六个可比单月实绩之和除以上年对应月份按冷暖、春节调整后的电量合计，得到趋势系数。上年同月电量按天数比和趋势系数调整后，分别乘以制冷、采暖及春节权重差与相应系数的乘积。合计修正幅度限制在 −25% 至 +30%。'],
    ['合并期间','1—2月用累计，闰年2月度日数按目标月天数折算，两个月分别取差后求平均。春节前8天至节后12天按原模型加权。春节分配比例对照独立计算，不再计入用电增量。'+link('https://www.hko.gov.hk/tc/gts/time/conversion.htm','公历与农历对照表')],
    ['工业变化','规上工业增加值实际同比增速减去此前六个可比单月均值。事前指标改用此前两期均值减去再前四期均值。两种偏离量各除以5并限于 ±2，分开拟合当月实况和常年气温下的剩余偏差。系数取非负，岭惩罚12，训练残差限 ±15%，修正限 ±3%。这组参数用于检验，不能识别因果。'],
    ['2027年气温','按平台基准乘以度日差和对应系数调整。1—10月参照2017—2026年，11—12月沿用原预测的2016—2025年。选择历史年时同年逐月回放，保留当年的冷暖差异，未另作变暖趋势调整。高温或寒冷情景将对应度日数提高至1991—2025年同月升序第32位，低于基准的不下调，另一项保持不变。'],
    ['情景范围','1998年和2016年用于观察历史厄尔尼诺事件次年的冷暖差异。温度以外的降水、来水、台风和产业反应未单独计入。参阅'+link('https://e.weather.com.cn/news/2026/04/4614633.shtml','国家气候中心解读')+'及'+link('https://www.cma.gov.cn/zfxxgk/gknr/qxbg/201705/P020230712373047011060.pdf#page=22','2016年中国气候公报')+'。']
  ];
  return panel(cards([['全社会用电量','2026年10月','前两个月合并'],['气温资料','431 个月','1991年1月起'],['工业增速','44 期','2022年7月起的可比单月']]),'资料与方法',
    box('用电实绩和规上工业增加值',table(['地区','代表站','用电量来源或序列','工业增加值','公开核查'],ref)+
      note('用电量为亿千瓦时。全国取国家能源局等公开资料，2021年下半年补用全国发布值，12月取全年减前11月。'+d.priorLinks.map((u,i)=>link(u,(i+7)+'月')).join('　')+'。')+
      note('五省区2024年起按同组月表，原始发布机构未单列，链接仅核对特定时期。早期省级训练及春节资料取 '+link('https://github.com/Power-Lab/china-load-simulation','Power-Lab 分省月表')+'。工业增加值取国家统计局。')+
      fold('逐月工业增加值增速及全国发布链接',table(['统计期',...d.regions.map(r=>r.name)],matrix)),dl('iva','工业数据')+dl('inputs','用电及参数'))+
    box('计算依据',methods.map(([k,v])=>'<div class="mo-method"><b>'+k+'</b><span>'+v+'</span></div>').join(''),dl('weather','月度气象')));
}
const values=(q,keys)=>keys.map(k=>q[k]??'');
function csvRows(d,s,k){
  const head=(a,rows)=>[a.split('|'),...rows],id=s.id;
  if(k==='weather')return head('地区|代表站|统计月|制冷度日24℃|采暖度日18℃|平均气温℃',d.regions.flatMap(r=>r.dd.map((a,i)=>[r.name,r.station,C.shift(d.start,i),...a])));
  if(k==='iva')return head('统计月|全国规上工业增加值同比%|广东%|广西%|云南%|贵州%|海南%|国家统计局全国发布',d.regions[0].records.filter(q=>q.iva!=null).map((q,i)=>[q.ym,...d.regions.map(r=>r.records.find(x=>x.ym===q.ym).iva),d.urls[i]]));
  if(k==='inputs')return head('地区|统计月（02为前两月）|用电量|上年同期|工业增速%|制冷系数%|采暖系数%|春节系数%|训练期数|训练末月|本年累计|上年累计|上年基数补充来源',d.regions.flatMap(r=>r.records.map((q,i)=>[r.name,q.ym,q.a,q.b,q.iva,...(q.fit||['','','','','']),...(r.ytd[q.ym]||['','']),r.id==='cn'&&i<6?d.priorLinks[i]:''])));
  if(k==='fit')return head('地区|站点|制冷系数%|采暖系数%|春节系数%|训练期数|用电截至|7月基准|多10制冷度日电量|12月基准|多10采暖度日电量',d.regions.map(r=>[r.name,r.station,...r.fit,...values(C.sensitivity(d,r.id),['july','cool','dec','heat'])]));
  if(k==='update')return head('地区|2026年11月原预测|制冷度日差|采暖度日差|制冷修正|采暖修正|修正后试算|原全年|修正后全年',areas.map(i=>[tag(i),...values(C.update(d,i),['base','dc','dh','cool','heat','value','annual','revised'])]));
  if(['split','detail','impact'].includes(k)){
    const rows=areas.flatMap(i=>(k==='detail'?C.history(d,i):[C.summary(d,i,s.scope)]).map(q=>[tag(i),q.ym,period(q.ym),...values(q,['a','b','growth',...Object.keys(C.parts),'climate','excess','neutral'])]));
    return head('地区|统计期|期间|实绩|上年同期|增量|基础趋势|制冷|采暖|春节|天数|当月工业修正|未解释|累计差额|气温同比影响|较十年均值影响|十年均温下电量',rows);
  }
  if(k==='scenario')return head('地区|气温假设|月份|夏季制冷调整|冬季采暖调整|基准电量调整%|气温参考|基准制冷度日|情景制冷度日|基准采暖度日|情景采暖度日|基准|制冷变化|采暖变化|电量调整|情景电量|差额',areas.flatMap(i=>C.project(d,i,s).rows.map(q=>[tag(i),slabel(s),q.ym,s.extraC,s.extraH,s.rate,...values(q,['source','nc','c','nh','h','base','cool','heat','rate','value','change'])])));
  if(k==='compare')return head('地区|气温假设|2026原预测|2027基准|夏季变化|冬季变化|制冷|采暖|2027情景|差额|同比%',areas.flatMap(i=>Object.entries(C.cases).map(([pattern,label])=>{
    const q=C.project(d,i,{pattern});return [tag(i),label,q.prior,q.base,q.warm.change,q.cold.change,q.cool,q.heat,q.value,q.change,q.growth]})));
  if(k==='spring')return head('地区|1—2月基准|按天数分1月|按中下旬分1月|上旬1月|上旬2月|1月差额|1月占比%',areas.map(i=>{const q=C.allocation(d,i);return [tag(i),q.pair,q.daily,q.late,q.jan,q.feb,q.diff,q.share*100]}));
  if(k==='checks')return head('地区|春节日期|分组|1月电量|2月电量|2月折28天|1月占比%|同组年|同组误差百分点|按天数误差百分点',d.regions.flatMap(r=>{const a=C.spring(r);return a.rows.map(q=>{
    const b=a.checks.find(x=>x.year===q.year);return [r.name,q.date,q.group,q.jan,q.feb,q.feb28,q.share*100,b?.peer,b?.analog,b?.equal]})}));
  if(k==='score')return head('地区|年|范围|方法|单月数|加权绝对误差率%|平均绝对偏差|累计偏差率%|优于原模型月数',areas.flatMap(i=>C.score(d,i,s.year,s.sample).map(q=>[tag(i),s.year,s.sample,q.label,q.n,q.wape,q.mae,q.bias,q.key==='platform'?null:q.wins])));
  if(k==='test')return head('地区|统计月|实绩|近六期趋势|原模型|气温修正|加前期工业|实况回放|加当月工业|训练参考月|制冷度日差|采暖度日差|春节权重差|趋势系数|当月工业偏离|前期工业偏离|当月工业斜率|前期工业斜率',areas.flatMap(i=>C.history(d,i).filter(q=>!q.ym.endsWith('-02')).map(q=>[tag(i),q.ym,q.a,...values(q,Object.keys(C.forecasts)),q.ref.join(' / '),...values(q,['dc','dh','dk','g','dev','lagDev','slope','lagSlope'])])));
  throw Error('未找到导出数据');
}
function save(rows,k){
  const a=document.createElement('a');
  const file=rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const uri=URL.createObjectURL(new Blob(['\ufeff'+file],{type:'text/csv;charset=utf-8'}));
  a.href=uri;a.download='气温与用电_'+labels[k]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(uri),2000);
}
async function render(host,inline){
  try{
    const d=C.validate(inline||await fetch('./data/forecast/climate-study.json').then(r=>{if(!r.ok)throw Error('气温资料未加载');return r.json()}));
    const s=init(),node=document.createElement('div');node.className='mo ct';host.replaceChildren(node);
    function paint(){
      const view=({split,therm:thermal,scenario,spring,check,source})[s.tab](d,s);
      const tools=sel('地区','id',C.names,s.id)+(inline?btn('print','1','打印当前页'):'<a href="#load/monthly">五省区预测</a><a href="#load/national">全国预测</a><a href="#load/cities">多城气温与择优 →</a>');
      node.innerHTML='<div class="mo-head"><header><div><div class="mo-upper">气温敏感性与用电增量分解　 /　亿千瓦时</div><h2>'+tag(s.id)+' · '+view.title+'</h2></div><div class="mo-actions">'+tools+'</div></header>'+view.heading+'</div>'+
        '<nav class="mo-nav" aria-label="气温与用电研究">'+Object.entries(tabs).map(([k,label])=>'<button type="button" data-cttab="'+k+'" aria-pressed="'+(k===s.tab)+'">'+label+'</button>').join('')+'</nav>'+
        view.content+'<footer>用电实绩至2026年10月，完整气温资料至11月。结果为研究试算。电量单位为亿千瓦时，分项按未取整值加总。</footer>';
    }
    node.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b||b.type==='submit')return;
      const k=b.dataset;
      if(k.ctcsv)return save(csvRows(d,s,k.ctcsv),k.ctcsv);
      if(k.ctprint)return root.print();
      if(k.cttab)s.tab=k.cttab;
      else if(k.ctregion)s.id=k.ctregion;
      else if(k.ctmonth)s.scope=k.ctmonth;
      else if(k.ctreset)Object.assign(s,C.defaults);
      else return;
      paint();
      if(k.cttab)node.querySelector('[data-cttab="'+s.tab+'"]').focus({preventScroll:true});
      if(k.ctregion||k.ctmonth)node.scrollIntoView({block:'start'});
    });
    node.addEventListener('change',e=>{
      const k=e.target.dataset.ctsel;
      if(k==='pattern')return apply(e.target.value);
      if(!k)return;
      s[k]=e.target.value;paint();node.querySelector('[data-ctsel="'+k+'"]')?.focus({preventScroll:true});
    });
    function apply(pattern){
      try{
        const next=C.settings({pattern,...Object.fromEntries(Array.from(node.querySelectorAll('[data-ctnum]'),q=>[q.dataset.ctnum,q.valueAsNumber]))});
        C.project(d,s.id,next);Object.assign(s,next);paint();
      }catch(e){node.querySelector('[data-ctsel="pattern"]').value=s.pattern;node.querySelector('.ct-warn').textContent='请核对三项调整值。度日限 ±60，电量调整限 ±5%。原试算未变化。'}
    }
    node.addEventListener('submit',e=>{e.preventDefault();apply(s.pattern)});
    paint();
  }catch(e){host.textContent='气温与用电资料暂不可用。'+e.message;throw e}
}
root.ClimateStudy={render,init,csvRows,labels};
})(typeof window==='object'?window:globalThis);
