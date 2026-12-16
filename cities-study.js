(function(root){
'use strict';
const C=root.CitiesCore,areas=Object.keys(C.names),names=C.names,L=C.labels,keys=C.methods;
const tabs={main:'预测效果',weights:'城市与权重',choose:'逐月择优',forward:'跨年预测',errors:'省际偏差',source:'资料与方法'};
const labels={main:'各地区误差',tests:'逐月检验',sites:'城市权重',dd:'逐月气象',params:'拟合系数',decision:'择优依据',selection:'选模检验',monthly:'跨年月表',forecast:'年度试算',errors:'省际偏差',balance:'偏差汇总',training:'历史估计样本',hold:'跨年检验',replay:'实况回放'};
const years={all:'全部年份',2024:'2024年',2025:'2025年',2026:'2026年'};
const samples={all:'全部可比单月',warm:'6—9月',rest:'其余可比单月'};
const init=()=>({id:'sum',province:'gd',tab:'main',year:'all',period:'all',method:'equal',month:'2026-11',met:'2026-07',custom:{}});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=(v,n=2)=>v==null?'—':(Math.abs(v)<.5*10**-n?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n});
const signed=(v,n=2)=>v==null?'—':(v>=.5*10**-n?'+':'')+fmt(v,n);
const percent=v=>fmt(v)+'%';
const period=ym=>ym.startsWith('to')?ym.slice(2,6)+'年1—'+Number(ym.slice(-2))+'月累计':ym.slice(0,4)+'年'+(ym.endsWith('-02')?'1—2':Number(ym.slice(-2)))+'月';
const tag=id=>C.names[id];
const link=(url,name)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(name)+' ↗</a>';
const note=t=>'<p class="mo-note">'+t+'</p>';
const hint=t=>'<div class="cy-note">'+t+'</div>';
const btn=(k,v,name)=>'<button type="button" data-cy'+k+'="'+v+'">'+name+'</button>';
const dl=(k,title='导出表格')=>btn('csv',k,title+' ↓');
const box=(title,txt,actions='')=>'<section class="mo-box"><header><h3>'+title+'</h3><div class="mo-group">'+actions+'</div></header>'+txt+'</section>';
const fold=(title,txt)=>'<details><summary>'+title+'</summary>'+txt+'</details>';
function sel(label,key,items,v){
  return '<label>'+label+'<select data-cysel="'+key+'">'+Object.entries(items).map(([k,x])=>'<option value="'+k+'"'+(String(v)===k?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>';
}
function table(head,records,cls='',mark=-1){
  return '<div class="mo-scroll" tabindex="0"><table class="'+cls+'"><thead><tr>'+head.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+
    records.map((r,i)=>'<tr'+(i===mark?' class="cy-mark"':'')+'><th scope="row">'+r[0]+'</th>'+r.slice(1).map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const cards=a=>'<div class="mo-cards">'+a.map(([k,v,s])=>'<div><span>'+k+'</span><strong>'+v+'</strong><small>'+s+'</small></div>').join('')+'</div>';
const panel=(heading,title,content)=>({heading,title,content});
const perc=x=>fmt(x,3)+'%';
const date=t=>t.slice(0,4)+'年'+Number(t.slice(-2))+'月';
const ref=(s,values)=>s.id==='sum'?values.find(r=>r.id===s.province):values.find(q=>q.id===s.id);
const areasel=s=>sel('省区','province',Object.fromEntries(areas.slice(1).map(k=>[k,names[k]])),s.id==='sum'?s.province:s.id);
const filter=s=>sel('年度','year',years,s.year)+sel('月份','period',samples,s.period);
const filterText=s=>years[s.year]+' · '+samples[s.period];
const evalFor=(q,s)=>C.sample(q,s.year,s.period);
const choices=q=>[...q.tests.map(t=>t.ym),'2026-11'];
const modelSel=s=>sel('对照模型','method',Object.fromEntries(keys.slice(1).map(k=>[k,L[k]])),s.method);
const scoreLine=(rows,k)=>{const x=C.score(rows,k),b=C.score(rows,'capital');return {...x,k,gain:b.wape-x.wape}};
function compare(fits,s){
  return areas.map(id=>{
    const a=evalFor(C.group(fits,id),s);
    return {id,base:C.score(a,'capital'),...Object.fromEntries(keys.map(k=>[k,scoreLine(a,k)]))};
  });
}
function bars(rows,k){
  const max=Math.max(.00001,...rows.map(r=>Math.abs(r[k].gain)));
  return '<div class="cy-bars"><div class="cy-row cy-label"><span>地区</span><span>单点</span><span>对照</span><span>误差扩大　　　误差下降</span><span>降幅</span></div>'+
    rows.map(r=>{
      const a=r[k],wp=Math.abs(a.gain)/max*48;
      return '<div class="cy-row">'+btn('area',r.id,r.id==='sum'?'五省区':names[r.id])+'<span>'+perc(r.base.wape)+'</span><strong>'+perc(a.wape)+'</strong><div class="cy-track"><i class="'+(a.gain<0?'cy-down':'cy-up')+'" style="left:'+(a.gain<0?50-wp:50)+'%;width:'+wp+'%"></i></div><b>'+signed(a.gain,3)+'</b></div>';
    }).join('')+'</div>';
}
function scoreTable(rows){
  return table(['方法','误差率','较单点降幅','偏差率','平均绝对偏差','改善月数'],keys.map(k=>{
    const a=scoreLine(rows,k);
    return [L[k],perc(a.wape),k==='capital'?'—':signed(a.gain,3),signed(a.bias,3)+'%',fmt(a.mae),k==='capital'?'—':a.wins+' / '+a.n];
  }),'cy-scores',0);
}
function main(fits,s){
  const q=C.group(fits,s.id),rows=evalFor(q,s),all=compare(fits,s),current=all.find(v=>v.id===s.id),k=s.method,a=current[k];
  const h=cards([['省会单点误差率',perc(current.base.wape),a.n+' 个可比单月'],[L[k]+'误差率',perc(a.wape),'其中 '+a.wins+' 个月误差缩小'],['较单点误差率降幅',signed(a.gain,3)+' 个百分点',a.gain>=0?'正值表示误差率下降':'负值表示误差率上升']]);
  const yrs=['2024','2025','2026'].map(y=>{
    const v=C.sample(q,y,s.period);return [y+'年',v.length,...keys.map(m=>perc(C.score(v,m).wape))]});
  const changed=all.slice(1).filter(r=>r[k].gain>1e-8);
  const trace=rows.map(t=>[date(t.ym),fmt(t.actual),...keys.map(m=>fmt(t[m])),signed(t[k]-t.actual)]);
  const real=['capital','equal','people','custom'].map(m=>[L[m],perc(C.score(rows,m).wape),perc(C.score(rows,m+'Real').wape),signed(C.score(rows,m).wape-C.score(rows,m+'Real').wape,3)]);
  return panel(h,filterText(s),box('各省区与五省区合计的误差率',bars(all,k)+
    hint('与省会单点相比，'+L[k]+'在'+(changed.length?changed.map(t=>names[t.id]).join('、')+'的误差率较低':'所选月份没有降低省区误差率')+'。五省区先按月加总再取绝对值，省际偏差可能抵消。')+
    note('误差率为各月绝对误差之和除以实绩合计，降幅单位为百分点。点击地区查看该地区详细结果。'),modelSel(s)+dl('main'))+
    box(names[s.id]+'各方法对照',scoreTable(rows)+note('电量单位为亿千瓦时。各年均不含1—2月，2026年截至10月。自定权重初始采用人口比例，不参与逐月择优。')+
    fold('逐月预测与实绩',table(['月份','实绩',...keys.map(m=>L[m]),'对照减实绩'],trace)),filter(s)+dl('tests','逐月数据'))+
    box('分年稳定性',table(['年度','月数',...keys.map(m=>L[m])],yrs,'',-1)+note('上表按所选月份分组，同时列示所有年份。2026年样本尚未覆盖11—12月。'))+
    box('使用当月实际气温后的回放',table(['方法','事前误差率','回放误差率','回放降幅'],real)+
      note('回放用当月实际度日替换过去十年同月平均值，只用于核对气温的影响，未进入择优评分。'),dl('replay')));
}
function weightPane(fits,s){
  const f=ref(s,fits),v=f.variants,r=f.r,i=C.idx(s.met),total=C.sum(r.sites,'people');
  const raw=s.custom[f.id]||r.sites.map(a=>a.people);
  const h=cards([['代表点',r.sites.length+' 个',r.sites.map(a=>a.name).join('、')],['样本地区人口占比',percent(100*total/r.people),'2020年第七次人口普查'],['自定权重误差率',perc(C.score(f.tests,'custom').wape),'全部28个可比单月']]);
  const met=Object.fromEntries(Array.from({length:215},(_,j)=>[C.ym(214-j),date(C.ym(214-j))]));
  const entries=r.sites.map((p,j)=>[p.name,p.area,fmt(p.people/10000),percent(100*v.people.w[j]),
      ...p.dd[i].map((x,h)=>fmt(x,h?1:2)),'<input type="number" min="0" max="10000000000" step="any" data-city="'+j+'" aria-label="'+p.name+'权重原值" value="'+raw[j]+'">',percent(v.custom.w[j]*100)]);
  const form='<form class="cy-form" novalidate>'+table(['代表点','人口范围','人口（万人）','人口权重','均温℃','制冷度日','采暖度日','权重原值','应用后权重'],entries,'cy-input')+
    '<div class="mo-group"><button type="submit">应用并重新估计</button>'+btn('preset','people','按人口')+btn('preset','equal','各城等权')+btn('preset','capital','仅留省会')+'</div><div class="cy-warn" role="alert"></div></form>';
  const diag=C.weights.map(k=>{
    const x=v[k],m=x.dd[i],f=x.fit;
    return [L[k],fmt(m[0]),fmt(m[1],1),fmt(m[2],1),f.hot,f.cold,perc(f.c*1000),perc(f.h*1000),perc(C.score(x.tests.slice(10),'normal','normal').wape)];
  });
  const impact=C.weights.map(k=>{
    const x=v[k],par=x.fit;
    return [L[k],fmt(x.future[0].value),fmt(x.updated),fmt(C.project(f,k).next),signed(par.c*x.future[7].value*10),signed(par.h*x.future[12].value*10)];
  });
  return panel(h,r.name+'城市气温与权重',
    box('选择代表城市并调整权重',form+note('每城可填人口、同口径用电量或相对份额，填0排除该城。按合计值换算比例并重新估计系数。只在当前页面内存中使用，离开模块或刷新后清空。')+
      hint('先按每个点位的日均温计算制冷和采暖度日，再合成省级指标。人口比例只在所选城市之间分配，不代表各市实际用电份额。'),sel('气象月','met',met,s.met)+dl('sites','应用后权重'))+
    box(date(s.met)+'的气温指标与最新拟合结果',table(['方法','均温℃','制冷度日','采暖度日','制冷样本','采暖样本','制冷增幅','采暖增幅','回测误差率'],diag,'cy-fit',3)+
      note('气温指标随月份变化。样本数和增幅按截至2026年10月的训练资料估计，增幅为相应度日数增加10个时的电量响应。样本不足8个月或估计系数非正时按0处理。'),dl('dd','全部气象月表')+dl('params','拟合系数'))+
    box('权重调整对用电量预测的影响',table(['方法','2026年11月原估','使用11月气温','2027年全年','7月多10制冷度日','12月多10采暖度日'],impact,'',3)+note('电量单位为亿千瓦时。11月修正使用已知气温，尚无同口径用电实绩。')));
}
function choose(fits,s){
  const f=ref(s,fits),q=f.tests.find(v=>v.ym===s.month),x=q?.decision||f.next;
  const tr=f.history.filter(r=>x.months.includes(r.ym));
  const h=cards([['选取方法',L[x.key],x.first+' 至 '+x.last],['当期事前预测',fmt(q?q.auto:f.future[0].auto),'按此前10个可比月选择'],['当期实绩',q?fmt(q.actual):'待公布',q?'预测减实绩 '+signed(q.auto-q.actual):'用电实绩截至2026年10月']]);
  const stats=x.stats.map(a=>[L[a.key],perc(a.wape),a.key==='capital'?'—':signed(a.gain,3),a.key==='capital'?'—':a.wins+' / '+a.n,a.key===x.key?'采用':a.key==='capital'?'对照':a.ok?'达标':'未达标']);
  const badge={capital:'单',equal:'均',people:'人',trend:'势'};
  const plot='<div class="cy-path">'+fits.map(a=>'<div><b>'+a.name+'</b><div>'+a.tests.map(t=>'<button type="button" class="cy-'+t.decision.key+'" title="'+a.name+' '+date(t.ym)+' '+L[t.decision.key]+'" aria-label="'+a.name+' '+date(t.ym)+' '+L[t.decision.key]+'" data-cyswitch="'+a.id+'_'+t.ym+'" aria-pressed="'+(a.id===f.id&&t.ym===s.month)+'">'+badge[t.decision.key]+'</button>').join('')+'</div></div>').join('')+'</div>';
  const alternatives=[...fits,C.group(fits,'sum')].map(t=>[t.name,...['capital','auto','annual','auto6','delayed6'].map(k=>perc(C.score(t.tests,k).wape))]);
  const audit=fits.map(a=>{const y=C.annualCheck(a);return [a.name,L[y.chosen.key],perc(y.capital.wape),perc(y.late.wape),signed(y.capital.wape-y.late.wape,3)]});
  return panel(h,f.name+' · '+date(s.month)+'择优依据',
    box('预测当期前，哪些方法达到切换条件',table(['候选方法','此前误差率','降幅（百分点）','改善月数','结果'],stats,'cy-decision',C.fixed.indexOf(x.key))+
      hint('候选方法须同时满足误差率比单点低至少0.10个百分点、10个月中至少6个月误差更小。达标方法中选误差率最低者，无达标方法则沿用单点。')+
      fold('展开本次用到的十个历史月份',table(['月份','实绩',...C.fixed.map(k=>L[k])],tr.map(t=>[date(t.ym),fmt(t.actual),...C.fixed.map(k=>fmt(t[k]))]))),sel('预测月','month',Object.fromEntries(choices(f).reverse().map(t=>[t,date(t)])),s.month)+dl('decision','决策明细'))+
    box('五省区逐月选择记录',plot+note('从左到右依次为2024年3—12月、2025年3—12月、2026年3—10月。单为省会，均为等权，人为人口加权，势为趋势。点击格子查看当时依据。'))+
    box('改变选择频率和窗口后的误差率',table(['地区','省会单点','每月选一次','每年选一次','近6期选择','近6期滞后一期'],alternatives,'',5)+note('每年选一次指年初按此前10期选择并在当年固定使用。6期窗口至少4期改善，滞后一期仅推迟择优评分，基础趋势仍用此前最新资料。'),dl('selection'))+
    box('只用2024—2025年选择，在2026年固定检验',table(['地区','锁定方法','单点误差率','锁定后误差率','误差率降幅'],audit)+note('20个历史月份中至少12个月改善，误差率降幅仍须达到0.10个百分点。只检验2026年3—10月，不使用这八个月的实绩选方法。'),dl('hold')));
}
function forward(fits,s){
  const q=C.group(fits,s.id),k=s.method,x=C.project(q,k),b=C.project(q,'capital');
  const h=cards([['2026年全年',fmt(x.current),'比上年增长 '+percent(x.thisRate)],['2027年全年',fmt(x.next),'比上年增长 '+percent(x.nextRate)],['2027年较单点变化',signed(x.next-b.next),'五省区未另计西电东送线损']]);
  const table1=areas.map(id=>{
    const r=C.group(fits,id),v=C.project(r,k),p=C.project(r,'capital');
    return [names[id],r.next?L[r.next.key]:'分省选择',fmt(v.nov),fmt(v.updated),fmt(v.dec),fmt(v.current),fmt(v.next),percent(v.nextRate),signed(v.next-p.next)];
  });
  const alt=keys.map(m=>{const t=C.project(q,m);return [L[m],fmt(t.nov),fmt(t.dec),fmt(t.current),fmt(t.next),percent(t.nextRate),signed(t.next-b.next)]});
  return panel(h,L[k]+'跨年试算',
    box('2026年11月至2027年各地区预测',table(['地区','择优时选用','11月原估','已知气温修正后','12月原估','2026年','2027年','2027年同比','较单点变化'],table1,'cy-regional',areas.indexOf(s.id))+
      hint('数值按“'+L[k]+'”计算。“择优时选用”列只在选择逐月择优时生效。11月气温修正单列，全年预测继续使用10月底的原估。用电量单位为亿千瓦时。'),modelSel(s)+dl('forecast','年度结果'))+
    box(names[s.id]+'年度预测比较',table(['方法','2026年11月','12月','2026年','2027年','同比','2027年较单点'],alt,'',keys.indexOf(k))+
      note('趋势增速固定用2026年5—10月合计同比。择优方法于2026年10月底选定，后续各期不引入未知实绩。跨年差额反映模型选择影响，不是预测区间。'))+
    box('各期用电量',table(['统计期',...keys.map(t=>L[t])],q.future.map(t=>[period(t.ym),...keys.map(m=>fmt(t[m]))]))+
      note('1—2月按两月合计外推。2027年11—12月以上年预测递推，不重复施加气温修正。28个可比单月的误差率不能代表跨年精度。'),dl('monthly','各期结果')));
}
function errors(fits,s){
  const k=s.method,e=C.balance(fits,k,s.year,s.period),c=C.balance(fits,'capital',s.year,s.period);
  const metrics=cards([['五省区合计误差率',perc(e.wape),'单点 '+perc(c.wape)],['分省绝对误差率',perc(e.pooled),'单点 '+perc(c.pooled)],['各月抵消量之和',fmt(e.offset),'每月高估量与低估量取小者']]);
  const items=keys.map(m=>{const t=C.balance(fits,m,s.year,s.period);return [L[m],perc(t.wape),signed(c.wape-t.wape,3),perc(t.pooled),signed(c.pooled-t.pooled,3),fmt(t.offset)]});
  const peak=e.rows.reduce((a,b)=>a.offset>b.offset?a:b);
  const detail=e.rows.map((q,i)=>[date(q.ym),...fits.map(f=>{const t=evalFor(f,s)[i];return signed(t[k]-t.actual)}),signed(q.net),fmt(q.gross),fmt(q.offset)]);
  return panel(metrics,L[k]+' · '+filterText(s),
    box('合计准确度与分省准确度',table(['方法','合计误差率','合计降幅','分省绝对误差率','分省降幅','抵消量'],items,'',keys.indexOf(k))+
      hint('合计误差率把每月五省区偏差先加总再取绝对值。分省绝对误差率先取各省区绝对值再加总。两者均除以同期五省区实绩合计。差额受省际偏差抵消影响。'),filter(s)+dl('balance'))+
    box('逐月查看哪些省区的误差相互抵消',table(['月份',...fits.map(r=>r.name),'净偏差','绝对值之和','抵消量'],detail,'',e.rows.indexOf(peak))+
      note('正值为高估，负值为低估。'+date(peak.ym)+'抵消最多，高估合计 '+fmt(peak.over)+'，低估合计 '+fmt(peak.under)+'，净偏差 '+signed(peak.net)+' 亿千瓦时。'),modelSel(s)+dl('errors')));
}
function source(fits){
  const h=cards([['代表点','27 个','南方五省区'],['逐月气象','5,805 条','2009年1月至2026年11月'],['省级回测','140 个省月','每省区28个同月样本']]);
  const tbl=fits.map(({r})=>[r.name,r.sites.length,r.sites.map(p=>p.name).join('、'),percent(C.sum(r.sites,'people')*100/r.people),link(r.source,'普查资料'),r.power.join(' / ')]);
  const refs=[
    ['气温来源',link('https://open-meteo.com/en/docs/historical-weather-api','Open-Meteo 历史天气')+'，ECMWF ERA5 / ERA5-Land 等再分析资料，采用接口默认历史序列，CC BY 4.0。使用中国标准时的日均温，不以月均温直接计算度日。补充点位坐标见'+link('https://open-meteo.com/en/docs/geocoding-api','Open-Meteo 地名查询及 GeoNames')+'。'],
    ['代表点范围','按选取城市或自治州的2020年常住人口归一化。蒙自、大理、景洪分别对应红河州、大理州、西双版纳州。百色、景洪和遵义复用站内已有气象坐标。市区格点气温不能完全代表所属行政区域。'],
    ['用电资料','历史用电量来自 '+link('https://github.com/Power-Lab/china-load-simulation','Power-Lab 省级月表')+'。2024年起使用站内同组的省级单月和累计序列，初始发布机构未单列。月度回测采用两位小数，累计进度保留原值。'],
    ['先算度日','每天计算高于24℃及低于18℃的温差，各自按月相加后加权。等权按代表点数平均，人口加权按入选地区常住人口占比。自定权重可输入同口径电量数。'],
    ['重新估计','以近六期同比趋势推算的相对残差为因变量。先估春节权重差，再对制冷和采暖度日同比差分别估计系数。按预测月前资料滚动估计，2010年起排除2020—2022年估参样本。单独重估每套权重对应的气温系数。'],
    ['样本边界','制冷、采暖分别取本月或上年同月达到15和60度日的历史样本。少于8期或系数非正时取零。预测期用此前十年同月平均度日，气温和春节联合修正系数限于0.75—1.30。'],
    ['择优边界','2023年3—12月为初始评分期，2024年3月至2026年10月检验。跳过1—2月。统计期按月截断，未复原首次发布日期或修订值。实况气温回放、自定权重不参与自动择优。']
  ];
  return panel(h,'资料与方法',
    box('城市样本与人口范围',table(['省区','点位数','代表点','人口占比','人口依据','用电量序列'],tbl)+
      note('人口占比为样本市州人口占全省区比例，与实际用电份额不同。贵州普查资料为公报转载，另见'+link('https://movement.gzstv.com/rtf-live/96/','贵州省统计局新闻发布会')+'。'),dl('sites','权重')+dl('dd','月度气象'))+
    box('计算与检验',refs.map(([a,v])=>'<div class="mo-method"><b>'+a+'</b><span>'+v+'</span></div>').join(''),dl('training','估计样本')));
}
const proj=(q,k)=>{const r=C.project(q,k);return [r.nov,r.dec,r.updated,r.current,r.next,r.thisRate,r.nextRate,r.now]};
const monthName=ym=>ym.endsWith('-02')?'1—2月合计':'单月';
function csvRows(fits,s,k){
  const make=(str,a)=>[str.split('|'),...a],groups=areas.map(i=>C.group(fits,i));
  if(k==='main')return make('地区|年度|月份组|方法|月份数|误差率%|较单点降幅百分点|偏差率%|平均绝对偏差|改善月数',groups.flatMap(q=>keys.map(m=>{
    const x=scoreLine(evalFor(q,s),m);return [q.name,years[s.year],samples[s.period],L[m],x.n,x.wape,x.gain,x.bias,x.mae,m==='capital'?null:x.wins]})));
  if(k==='tests')return make('地区|统计月|实绩|省会单点|多城等权|人口加权|趋势|逐月择优|自定权重|选定模型|年度锁定|近6期择优|滞后6期择优',groups.flatMap(q=>evalFor(q,s).map(t=>[q.name,t.ym,t.actual,...keys.map(m=>t[m]),q.id==='sum'?'分省选择':L[t.decision.key],t.annual,t.auto6,t.delayed6])));
  if(k==='sites')return make('省区|城市|人口范围|纬度|经度|常住人口人|全省区人口人|省会权重%|等权%|人口权重%|自定权重%|来源|人口链接|站内原点号',fits.flatMap(({r,variants:v})=>r.sites.map((p,j)=>[r.name,p.name,p.area,p.lat,p.lon,p.people,r.people,...C.weights.map(m=>v[m].w[j]*100),r.census,r.source,p.station])));
  if(k==='dd')return make('省区|城市|统计月|均温℃|制冷度日24℃|采暖度日18℃',fits.flatMap(f=>f.r.sites.flatMap(p=>p.dd.map((t,i)=>[f.name,p.name,C.ym(i),...t]))));
  if(k==='params')return make('省区|方法|预测月|用电末月|训练样本|制冷样本|采暖样本|制冷系数%|采暖系数%|春节系数%|制冷度日差|采暖度日差|常年法预测|已知气温回放',fits.flatMap(f=>C.weights.flatMap(m=>{
    const a=f.variants[m];
    return [...a.tests,{ym:'2026-11',normal:a.future[0].value,fit:a.fit,replay:a.updated,dc:a.future[0].dc,dh:a.future[0].dh}].map(t=>[f.name,L[m],t.ym,t.fit.end,t.fit.n,t.fit.hot,t.fit.cold,t.fit.c*100,t.fit.h*100,t.fit.k*100,t.dc,t.dh,t.normal,t.replay])})));
  if(k==='decision')return make('地区|预测月|评分月份|候选|绝对误差率%|降幅百分点|改善月数|达标|是否选定|当期预测|当期实绩',fits.flatMap(f=>[...f.tests,{...f.future[0],decision:f.next}].flatMap(q=>q.decision.stats.map(t=>[f.name,q.ym,q.decision.months.join(' / '),L[t.key],t.wape,t.gain,t.wins,t.key==='capital'?'参照':t.ok?'是':'否',t.key===q.decision.key?'是':'否',q[t.key],q.actual??null]))));
  if(k==='selection')return make('地区|可比月数|单点%|10期逐月%|逐年选择%|6期逐月%|6期评分滞后一期%',groups.map(q=>[q.name,q.tests.length,...['capital','auto','annual','auto6','delayed6'].map(m=>C.score(q.tests,m).wape)]));
  if(k==='hold')return make('地区|锁定方法|候选|2024—2025年误差率%|前20期改善月数|前20期降幅百分点|2026年原模型%|2026年锁定后%|2026年降幅百分点',fits.flatMap(q=>{const r=C.annualCheck(q);return r.chosen.stats.map(t=>[q.name,L[r.chosen.key],L[t.key],t.wape,t.wins,t.gain,r.capital.wape,r.late.wape,r.capital.wape-r.late.wape])}));
  if(k==='forecast')return make('地区|方法|11月原估|12月原估|11月气温修正后|2026全年|2027全年|2026同比%|2027同比%|11月修正后2026全年',groups.flatMap(q=>keys.map(m=>[q.name,L[m],...proj(q,m)])));
  if(k==='monthly')return make('地区|统计月|口径|省会单点|多城等权|人口加权|趋势|逐月择优|自定权重|固定选用',groups.flatMap(q=>q.future.map(t=>[q.name,t.ym,monthName(t.ym),...keys.map(m=>t[m]),q.next?L[q.next.key]:'分省选择'])));
  if(k==='errors')return make('对照方法|月份|广东偏差|广西偏差|云南偏差|贵州偏差|海南偏差|合计实绩|高估|低估绝对值|净偏差|绝对值之和|抵消量',C.balance(fits,s.method,s.year,s.period).rows.map((q,i)=>[L[s.method],q.ym,...fits.map(f=>evalFor(f,s)[i][s.method]-evalFor(f,s)[i].actual),q.actual,q.over,q.under,q.net,q.gross,q.offset]));
  if(k==='balance')return make('方法|年度|月份组|合计误差率%|分省绝对误差率%|抵消量',keys.map(m=>{const t=C.balance(fits,m,s.year,s.period);return [L[m],years[s.year],samples[s.period],t.wape,t.pooled,t.offset]}));
  if(k==='replay')return make('地区|月份|实绩|单点回放|等权回放|人口加权回放|自定回放',groups.flatMap(q=>evalFor(q,s).map(t=>[q.name,t.ym,t.actual,...C.weights.map(m=>t[m+'Real'])])));
  if(k==='training')return make('地区|统计月|实绩|趋势预测|相对残差小数|春节权重差|趋势用到的月份',fits.flatMap(f=>f.r.records.map(q=>[f.name,q.ym,q.a,q.trend,q.resid,q.cal,q.refs?.join(' / ')||''])));
  throw Error('未找到导出项');
}
function save(rows,k){
  const a=document.createElement('a');
  const file=rows.map(r=>r.map(x=>'"'+String(x??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const uri=URL.createObjectURL(new Blob(['\ufeff'+file],{type:'text/csv;charset=utf-8'}));
  a.href=uri;a.download='多城试算_'+labels[k]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(uri),2000);
}
async function render(host,inline){
  try{
    const d=C.validate(inline||await fetch('./data/forecast/cities-study.json').then(r=>{if(!r.ok)throw Error('城市资料未加载');return r.json()}));
    const fits=d.regions.map(r=>C.roll(r)),s=init(),node=document.createElement('div');
    node.className='mo cy';host.replaceChildren(node);
    function paint(){
      const v=({main,weights:weightPane,choose,forward,errors,source})[s.tab](fits,s);
      const individual=['choose','weights'].includes(s.tab);
      const a=individual?areasel(s):['source','errors'].includes(s.tab)?'':sel('地区','id',names,s.id);
      const title=individual||s.tab==='source'?v.title:(s.tab==='errors'?'五省区':names[s.id])+' · '+v.title;
      const links=inline?btn('print','1','打印当前页'):'<a href="#load/monthly">月度预测</a><a href="#load/climate">气温分解</a>';
      node.innerHTML='<div class="mo-head"><header><div><div class="mo-upper">多城市气温加权与用电预测择优　 /　亿千瓦时</div><h2>'+title+'</h2></div><div class="mo-actions">'+a+links+'</div></header>'+v.heading+'</div>'+
        '<nav class="mo-nav" aria-label="多城市用电预测">'+Object.entries(tabs).map(([k,title])=>'<button type="button" data-cytab="'+k+'" aria-pressed="'+(s.tab===k)+'">'+title+'</button>').join('')+'</nav>'+
        v.content+'<footer>全社会用电量至2026年10月，完整气温月表至11月。各方案均为研究试算，未更改五省区预测页原结果。</footer>';
    }
    function apply(raw){
      const f=ref(s,fits);
      try{
        const result=C.roll(f.r,raw);
        fits[fits.indexOf(f)]=result;
        s.custom[f.id]=[...raw];
        paint();
        const w=node.querySelector('.cy-warn');w.classList.add('cy-success');w.textContent='已应用'+f.name+'权重。新结果可在预测效果及跨年预测中选择“自定权重”查看。';
      }catch(e){
        const w=node.querySelector('.cy-warn');w.classList.remove('cy-success');w.textContent=e.message+'。保留上次已应用结果。';
      }
    }
    node.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b||b.type==='submit')return;
      const k=b.dataset;
      if(k.cycsv)return save(csvRows(fits,s,k.cycsv),k.cycsv);
      if(k.cyprint)return root.print();
      if(k.cypreset)return apply(ref(s,fits).r.sites.map((a,i)=>k.cypreset==='people'?a.people:k.cypreset==='equal'?1:Number(!i)));
      if(k.cytab)s.tab=k.cytab;
      else if(k.cyarea)s.id=k.cyarea;
      else if(k.cyswitch){[s.province,s.month]=k.cyswitch.split('_');s.id=s.province}
      else return;
      paint();
      if(k.cytab)node.querySelector('[data-cytab="'+s.tab+'"]').focus({preventScroll:true});
      if(k.cyarea||k.cyswitch)node.scrollIntoView({block:'start'});
    });
    node.addEventListener('change',e=>{
      const k=e.target.dataset.cysel;if(!k)return;
      s[k]=e.target.value;
      if(k==='province')s.id=s[k];
      if(k==='id'&&s.id!=='sum')s.province=s.id;
      paint();node.querySelector('[data-cysel="'+k+'"]')?.focus({preventScroll:true});
    });
    node.addEventListener('submit',e=>{e.preventDefault();apply(Array.from(node.querySelectorAll('[data-city]'),a=>a.valueAsNumber))});
    paint();
  }catch(e){host.textContent='城市气象与用电资料暂不可用。'+e.message;throw e}
}
root.CitiesStudy={render,init,csvRows,labels};
})(typeof window==='object'?window:globalThis);
