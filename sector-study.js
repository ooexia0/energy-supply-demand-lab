(function(root){
'use strict';
const C=root.SectorCore;
const tabs={error:'偏差分解',forecast:'分项预测',score:'误差检验',signal:'五省区指标',focus:'重点行业',local:'本地复算',source:'来源与方法'};
const labels={error:'逐月偏差',forecast:'分项预测',score:'分项误差',signal:'分省检验',choose:'逐月选用指标',focus:'全国重点行业',brief:'短期试算',history:'历史用电量',template:'导入模板',custom:'本地偏差',shock:'用电情景',models:'总量检验'};
const f=(n,p=2)=>Number.isFinite(n)?n.toLocaleString('zh-CN',{minimumFractionDigits:p,maximumFractionDigits:p}):'—';
const signed=(v,p=2)=>!Number.isFinite(v)?'—':(v>0?'＋':v<0?'−':'')+f(Math.abs(v),p);
const pct=v=>Number.isFinite(v)?f(v)+'%':'—';
const esc=v=>String(v).replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
const when=ym=>ym==='2027'?'2027年全年':ym.endsWith('-02')?ym.slice(0,4)+'年1—2月':ym;
const opt=(k,n,list,v)=>'<label>'+n+'<select data-sx="'+k+'">'+Object.entries(list).map(([a,t])=>'<option value="'+esc(a)+'" '+(a===String(v)?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const btn=(k,v,n,on=false)=>'<button type="button" data-sx'+k+'="'+v+'"'+(on?' aria-pressed="true"':'')+'>'+n+'</button>';
const dl=(k,t)=>btn('dl',k,t||'导出'+labels[k]);
const info=(t,c='')=>'<p class="sx-info '+c+'">'+t+'</p>';
const note=t=>'<p class="mo-note">'+t+'</p>';
const link=(url,t)=>'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+esc(t)+' ↗</a>';
const card=(n,x,s)=>'<div><span>'+n+'</span><strong>'+x+'</strong><small>'+s+'</small></div>';
const panel=(n,why,inside,controls='')=>'<section class="mo-box"><header><div><h3>'+n+'</h3><p>'+why+'</p></div><div class="mo-group">'+controls+'</div></header>'+inside+'</section>';
const modes={adjusted:'按平台总量校准',raw:'各分项独立预测'};
const gate={1:'截至上月',2:'截至上上月'};
const periods={all:'全部月份',2024:'2024年',2025:'2025年',2026:'2026年'};
const lookup=a=>Object.fromEntries(a.map(z=>[z.id,z.name]));
function table(head,rows,label,css=''){
  return '<div class="mo-scroll" role="region" tabindex="0" aria-label="'+label+'"><table class="'+css+'"><thead><tr>'+head.map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+
    rows.map(r=>'<tr>'+r.map((v,i)=>i?'<td>'+v+'</td>':'<th scope="row">'+v+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function initial(){return {page:'error',id:'gx',ym:'2026-10',mode:'adjusted',year:'all',sample:'all',month:'2026-11',item:5,shift:0,lag:1,sy:'all',area:'gd',local:null,localMonth:null}}
function state(d,s){
  const g=d.groups.find(q=>q.id===s.id),tests=C.roll(g),r=tests.find(t=>t.ym===s.ym),z=C.explain(g,r,s.mode),p=C.project(g);
  const row=s.month==='2027'?p.year:p.rows.find(q=>q.ym===s.month);
  return {g,tests,r,z,p,row};
}
function bars(z){
  const data=z.parts.slice().sort((a,b)=>Math.abs(b.err)-Math.abs(a.err));
  const max=Math.max(.01,...data.map(q=>Math.abs(q.err)));
  return '<div class="sx-key"><span>低估</span><span>高估</span><small>预测减实绩　·　亿千瓦时</small></div><div class="sx-bars">'+
    data.map(q=>{const w=Math.abs(q.err)/max*48;
      return '<div class="sx-line"><span>'+esc(q.name)+'</span><div class="sx-scale"><i style="left:'+(q.err<0?50-w:50)+'%;width:'+w+'%;background:'+(q.err<0?'#087c70':'#c26732')+'"></i></div><b class="'+(q.err>0?'sx-up':'sx-down')+'">'+signed(q.err)+'</b></div>';
    }).join('')+'</div>';
}
function explainTable(z,r){
  const rows=z.parts.map(q=>[esc(q.name),f(q.actual),f(q.raw),f(q.pred),signed(q.err),signed(q.effect,3)]);
  rows.push(['总量与分项差',f(z.gap===0?0:-z.gap),'—','0.00',signed(z.gap),signed(100*z.gap/r.actual,3)]);
  rows.push(['全社会',f(r.actual),f(r.split),f(z.total),signed(z.error),signed(100*z.error/r.actual,3)]);
  return table(['分项','实绩','独立预测','当前预测','偏差','偏差占总实绩（%）'],rows,'分项预测偏差','mo-progress sx-decomp');
}
function report(z){
  const a=z.biggest;
  return info('偏差绝对值最大的分项为<b>'+esc(a.name)+'</b>，'+(Math.abs(a.err)<.005?'偏差小于0.005':a.err>0?'高估 '+f(a.err):'低估 '+f(-a.err))+' 亿千瓦时。各项高估合计 '+f(z.positive)+'，低估合计 '+f(-z.negative)+'，相互抵消 '+f(z.cancel)+' 亿千瓦时。');
}
function trace(g,r,z){
  const items=z.parts.map((q,i)=>[q.name,f(r.ref[i]),pct(C.rate(q.raw,r.ref[i])),pct(C.rate(q.actual,r.ref[i])),signed(q.raw-q.actual),signed(q.pred-q.raw),signed(q.err)]);
  const a=z.biggest,j=g.names.indexOf(a.name),ref=r.ref[j];
  return '<details class="sx-trace"><summary>复核偏差来源　·　近期趋势与总量校准分别影响多少</summary>'+
   info('以'+a.name+'为例，前六个可比月份用电量合计同比变动 '+pct(C.rate(a.raw,ref))+'，检验月实际同比变动 '+pct(C.rate(a.actual,ref))+'。按前期趋势外推，预测减实绩为 '+signed(a.raw-a.actual)+' 亿千瓦时。'+(Math.abs(a.pred-a.raw)>.00001?'总量校准又调整了 '+signed(a.pred-a.raw)+' 亿千瓦时，最终偏差为 '+signed(a.err)+' 亿千瓦时。':'当前采用独立预测。'))+
   table(['分项','上年同月','近六期同比','实际同比','趋势偏差','校准调整','最终偏差'],items,'趋势与校准的偏差分解','sx-trend')+
   note('趋势偏差等于独立预测减实绩，校准调整等于当前预测减独立预测。两项相加为最终偏差。各项电量均按未取整数据计算。')+'</details>';
}
function errPage(d,s,u){
  const {g,tests,r,z}=u;
  const dates=Object.fromEntries([...tests].reverse().map(q=>[q.ym,q.ym+(q.kind==='residual'?'（差额）':'')]));
  return panel(g.name+' · '+s.ym+' 各分项高估和低估了多少','条形长度表示偏差大小。电量单位为亿千瓦时。',
    report(z)+bars(z)+note(s.mode==='adjusted'?'把各分项独立预测按同一比例调整，使其合计等于原平台总量预测。图中偏差基于这种分配假设，不能据此判断影响用电的原因。':'各分项按各自此前六个可比月份合计同比外推，未按平台总量调整。'),
    opt('ym','月份',dates,s.ym)+opt('mode','方法',modes,s.mode))+
    panel('实绩与预测逐项核对','正值表示预测偏高，负值表示偏低。最后一列以全社会实际用电量为分母。',explainTable(z,r)+
      note('近期样本为 '+r.months.join('、')+'。总量与分项差为公布总量减各项实绩之和，预测时记零。'+(g.id==='cn'?'全国12月为年度减前11个月的差额。':'实绩采用本省统计局同一张表，和五省区预测页的汇编值可能有差异。'))+trace(g,r,z),dl('error','导出28个月偏差'));
}
function forecastPage(d,s,u){
  const {g,p,row}=u,sim=C.shock(row,s.item,s.shift),active=g.names[s.item];
  const choices=Object.fromEntries([p.year,...p.rows].map(q=>[q.ym,when(q.ym)]));
  const list=g.names.map((n,i)=>[btn('item',i,n,s.item===i),f(row.prior?.[i]),f(row.raw?.[i]),f(row.adjusted[i]),pct(100*row.adjusted[i]/row.value)]);
  list.push(['全社会',f(row.prior?C.sum(row.prior):null),f(row.raw?C.sum(row.raw):null),f(row.value),'100.00%']);
  const tip=g.id==='cn'?'全国按1—2月合并值预测。':'广西、海南缺少完整的1月分项。2027年1—2月按2025年12月和2026年2月各项电量合计，经趋势调整后分配，单独标记为估计。';
  return panel(g.name+' · '+when(s.month)+' 分项预测','单位为亿千瓦时。选择行业名称可调整该项用电量。',table(['行业或分项','上年同期分项','独立预测','校准后预测','预测占比'],list,'分项预测','mo-scores mo-progress sx-forecast')+
    note(row.basis+'。'+tip+' 2027年11—12月的独立预测沿用上年的独立推算作基数，表中上年同期列展示校准后的电量。全年仅汇总经校准的各期预测。'),
    opt('month','预测期',choices,s.month)+dl('forecast'))+
    panel('单项用电量变化对总量的影响','按所选分项已校准的电量上下调整，其他各项保持不变。试算不会更改默认预测。','<div class="mo-group sx-input">'+
      opt('item','分项',g.names,s.item)+'<label>相对基准调整（%）<input data-sx="shift" type="number" min="-30" max="30" step="any" value="'+s.shift+'"></label>'+
      [-10,0,10].map(k=>btn('shift',k,k===0?'清零':signed(k,0)+'%',k===s.shift)).join('')+'</div>'+
      info(active+'用电量由 '+f(sim.base)+' 变为 <b>'+f(sim.part)+'</b> 亿千瓦时，全社会用电量相应变化 <b>'+signed(sim.delta)+'</b> 亿千瓦时（'+signed(sim.percent)+'%），为 '+f(sim.total)+' 亿千瓦时。')+
      note('调整范围为±30%。该试算只反映选定期间的直接电量变化，未考虑行业间联动。'),dl('shock'));
}
function scorePage(d,s,u){
  const {g}=u,a=C.summary(g,s.year,s.mode,s.sample==='direct'),top=a.sectors.slice().sort((x,y)=>y.err-x.err);
  const vals=['cn','gx','hn'].map(id=>{
    const t=d.groups.find(k=>k.id===id),v=C.summary(t,s.year,s.mode,s.sample==='direct');
    return [btn('region',id,t.name,s.id===id),v.data.length,pct(v.direct.wape),pct(v.split.wape),pct(v.target.wape),v.wins+' / '+v.data.length];
  });
  return panel('分开预测是否更准','同一地区使用同一张月表的全社会实绩。直接法和分项法都只用过去六个可比月份的趋势。',table(['地区','样本','总量直接预测','分项独立加总','平台原模型','分项法改善月数'],vals,'预测方法比较','mo-scores sx-bench')+
      note('误差率为各期绝对误差之和除以各期实绩之和。改善月数比较分项独立加总与直接预测。校准后总量等于原模型，不重复计算精度。全国12月为差额推算，其他两地为直接公布值。')+
      '<div class="mo-group">'+dl('models')+'</div>',opt('year','年份',periods,s.year)+opt('sample','统计期',{all:'全部可比单月',direct:'仅直接公布值'},s.sample))+
    panel(g.name+' · 优先复核哪些分项','按各项绝对误差合计从大到小排序。误差占比的分母为各分项绝对误差之和，尚未抵消，未计发布尾差。',info(top[0].name+'、'+top[1].name+'两项的绝对误差合计 '+f(top[0].err+top[1].err)+' 亿千瓦时，占各分项绝对误差的 '+pct(top[0].share+top[1].share)+'。')+
      table(['分项','绝对误差合计','误差占比','当前误差率','独立误差率','偏差率'],top.map(q=>[q.name,f(q.err),pct(q.share),pct(q.wape),pct(q.independent),signed(q.bias)+'%']),'行业误差比较','sx-ranking')+
      note('偏差率按各期预测减实绩的合计除以实绩合计。占比高的行业对复核工作更重要，未必是自身误差率最高的行业。'),opt('mode','方法',modes,s.mode)+dl('score'));
}
function signalPage(d,s){
  const all=C.compare(d.regions,s.lag,s.sy),rows=all.slice(0,5),a=all.at(-1),win=rows.filter(q=>q.gain>1e-7).map(q=>q.name);
  return panel('五省区 · 加入哪些经济指标','每省单独选择。下表比较全社会用电量预测的加权绝对误差率。',info('五省区合计检验 '+a.test.length+' 个月，原模型误差率 '+pct(a.scores.base)+'，按历史表现选择指标后为 <b>'+pct(a.scores.chosen)+'</b>。'+(win.length?win.join('、')+'的误差率下降。':'没有省区的误差率下降。')+'正式预测仍沿用原模型。')+
    table(['地区','原模型','工业增加值','产品产量','同时加入','按月选择','降低（百分点）'],all.map(r=>[r.name,...['base','iva','product','both','chosen'].map(k=>pct(r.scores[k])),signed(r.gain,3)]),'按省区滚动选用经济指标','mo-progress sx-signals')+
    note('从2025年3月起逐期检验。先比较此前10个已知月份。候选模型须比原模型至少降低0.10个百分点，且至少6个月误差更小，才选择其中误差最低者。筛选门槛为本次试验设定。五省区先按月加总再评价。')+
    '<div class="mo-group">'+dl('signal')+dl('choose')+'</div>',opt('lag','工业资料',gate,s.lag)+opt('sy','检验期',{all:'全部18个月',2025:'2025年',2026:'2026年'},s.sy))+
    panel('2026年11月各省区模型选择试验','沿用截至10月的用电实绩。上方年份只筛选回测结果。电量单位为亿千瓦时。',
      table(['省区','备选产品','指标截至','本期选择','原模型','试算值','差额'],rows.map(r=>[r.name,r.product,r.next.end,C.signals[r.next.choice],f(r.next.base),f(r.next.chosen),signed(r.next.chosen-r.next.base)]).concat([['五省区合计','—','—','分省加总',f(a.next.base),f(a.next.chosen),signed(a.next.chosen-a.next.base)]]),'分省指标选择','mo-progress')+
      note('仅工业增加值、仅产品及两项融合均使用原模型此前偏差拟合。时滞只作用于工业指标，未还原历史资料各次修订及发布日期。产品产量只作解释变量，不能代替行业用电量。'));
}
const dc='https://www.nea.gov.cn/20260529/18c09743776c4dddb55288ceea38b8b1/c.html',gzdc='https://www.nea.gov.cn/20260515/e1216784306e452dbd1db57deb221bc0/c.html';
function focusPage(d){
  const rows=C.shortRun(d.focus),gz=d.releases.find(q=>q.id==='gz');
  return panel('全国 · 重点行业11月短期试算','现有3—10月的8个单月值。比较沿用上月与取近三个月算术平均两种方法，误差率只覆盖6—10月的5个月。',table(['行业','10月实绩','公布同比','沿用上月','近三月均值','上月法误差率','均值法误差率'],rows.map(r=>[r.name,f(r.level,0),pct(r.rate),f(r.level,0),f(r.avg),pct(r.lastScore),pct(r.avgScore)]),'重点行业用电短期试算','sx-short')+
    info('高技术及装备制造业已包含在工业内。充换电服务业和互联网数据服务均属于第三产业。四行存在包含关系，不相加，也不额外计入全国预测。','sx-amber')+
    note('电量单位为亿千瓦时。4月、5月原文表述为“高技术装备制造业”，其他月份为“高技术及装备制造业”，并列仅作短期观察。样本尚未覆盖完整年度，暂不推算这一组细分行业的2027年全年电量。'),dl('brief'))+
    panel('全国重点行业逐月记录','点击月份可查看国家能源局发布资料。电量及同比按原表列示。',table(['月份',...C.focusNames],d.focus.slice().reverse().map(r=>[link(r.url,r.ym),...r.values.map((q,i)=>f(q,0)+' / '+pct(r.rates[i]))]),'各月实际电量和同比')+note('每格前一项为亿千瓦时，后一项为公布同比。'),dl('focus'))+
    panel('数据中心用电口径','互联网数据服务与全口径算力中心用电的统计范围不同，按原发布名称列示。',table(['地区','统计期','指标','电量（亿千瓦时）','来源'],[
      ['全国','2025年','算力中心总用电量','1,700',link(dc,'国家能源局')],
      ['贵州','2025年','大数据中心用电量','29.57',link(gzdc,'贵州能源监管办')],
      ['贵州','2026年1—6月','互联网数据服务','16.09',link(gz.url,'贵州省能源局')],
      ['贵州','2026年1—6月','充换电服务业','15.91',link(gz.url,'贵州省能源局')]],'算力及新负荷统计范围')+
      note('不能用上半年互联网数据服务用电量除以上年大数据中心电量计算年度完成率，也不把不同统计期的数字拼接成一条月度序列。'));
}
function localPage(d,s){
  const input='<textarea rows="4" maxlength="50000" aria-label="单省行业月表" placeholder="月份,全社会,行业一,行业二&#10;逐行粘贴月表，可直接复制Excel数据"></textarea><div class="mo-group">'+btn('load','yes','在当前页计算')+btn('clear','yes','清除本地数据')+dl('template')+'</div><p class="sx-local" role="status"></p>';
  const panel1=panel('补充单省区行业数据','模板已填入2024年3月起的可比全社会电量。按月填入一个或多个互不重叠的行业，用电量单位为亿千瓦时。',input+
    note('请保留前两列，自行填写行业名。限2022年3月至2026年10月的3—12月单月值，缺月请略去整行。选填行业合计应小于全社会电量，差额记为其余用电。至少提供前六组同比、检验月与上年同月。为避免错配，2024年3月起总量与平台的差异应在0.51亿千瓦时以内。')+
    note('只在本页内存中处理。切换省区、离开本栏目或刷新页面均会清除数据。'),opt('area','省区',lookup(d.regions),s.area));
  if(!s.local)return panel1;
  const {g,result,next}=s.local,r=result.find(t=>t.ym===s.localMonth)||result.at(-1),z=C.explain(g,r);
  return panel1+panel(g.name+'本地月表 · '+r.ym,'按平台总量校准。可比月份共 '+result.length+' 期。',report(z)+explainTable(z,r)+
    (next?'<h4>2026年11月分项预测</h4>'+table(['项目','独立预测','校准后预测'],g.names.map((n,i)=>[esc(n),f(next.raw[i]),f(next.adjusted[i])]),'本地11月试算'):note('缺少最新资料或上年11月同期值，仅展示可检验月份。')),
    opt('localMonth','检验月',Object.fromEntries(result.map(q=>[q.ym,q.ym])),r.ym)+dl('custom'));
}
function sourcePage(d){
  const gx=d.groups[1],gd=d.gdAudit;
  const table1=[
    ['全国','三次产业和城乡居民','53期','国家能源局等，12月按全年减前11月计算'],
    ['广东','规上工业及集成电路产量作备选指标','行业分月待补',link(d.releases[1].url,'前9月高技术及装备制造业用电增长8.61%')],
    ['广西','第二产业七行业和其他分项','52期','广西壮族自治区统计局，2026年12月2日更新'],
    ['云南','规上工业及十种有色金属产量作备选指标','行业分月待补',link(d.releases[2].url,'前10月第二产业用电增长4.4%')],
    ['贵州','规上工业及磷矿石产量作备选指标','行业分月待补',link(d.releases[3].url,'贵州省能源局公布上半年数据')],
    ['海南','工业和工业以外用电','49期','海南省统计局，M6407518及M6310014']];
  return panel('数据范围与缺项','全国、广西和海南采用各自的全社会用电量与分项。经济指标来自国家统计局。',table(['地区','可用数据','分项记录','资料或出处'],table1,'不同地区的数据可用性','sx-source')+
    info('广东省统计局工业用电量累计序列 M6407512 的2026年2月、3月分别为 '+f(gd['2026-02'])+' 和 '+f(gd['2026-03'])+' 亿千瓦时，3月小于2月且缺4月，尚待核对。暂不从累计差额推算单月。','sx-amber')+
    note('广西缺各年1月和2022年4月。海南从2022年6月开始，原表万千瓦时除以10,000换算为亿千瓦时。上述两地2月为当月值，未将2月单月视为1—2月累计。'),dl('history'))+
    panel('广西第二产业明细','与广西全社会、第一产业、第二产业、第三产业和城乡居民月表对照，主表代码依次为 M6314417、M6314418、M6314419、M6314428、M6314429。',table(['行业','广西统计局月度序列代码或计算方法'],gx.names.slice(0,8).map((n,i)=>[n,gx.codes[i]]),'广西行业对应关系'))+
    panel('计算方法','',[
      ['分项预测','按各项此前六个可比单月合计与上年相同月份合计之比，乘以上年同月电量。每次先形成预测，再纳入当月实绩。预测2026年11月至2027年12月时，趋势固定在2026年10月。'],
      ['总量校准','每个分项独立预测乘以同一个比例，比例等于平台总量预测除以各项独立预测之和。全国沿用前期与预测期气温修正法，广西和海南沿用近六期趋势与常年气温法。'],
      ['偏差核对','预测减实绩为正表示高估。各项偏差之和加上总量与分项差的反向值，等于全社会偏差。抵消量取高估合计与低估合计绝对值中较小者。该分解与分项分配方法有关。'],
      ['经济变量','采用此前六个可比单月，近两期平均增速减前四期均值，规上工业增加值和产品产量分别按5和20个百分点缩放，各限制在±2内。分省拟合无截距岭回归，惩罚系数12。历史相对偏差限制在±15%，预测修正限制在±3%。'],
      ['适用范围','检验按统计月份截止，未还原各期首次发布日和修订前数据。2024年3—12月仅作为五省区指标选择的前十期。方法参数仍需用新增实绩持续检验。']
    ].map(([n,t])=>'<div class="mo-method"><h4>'+n+'</h4><p>'+t+'</p></div>').join(''));
}
function errorRows(g,tests){
  return tests.flatMap(r=>g.names.map((name,i)=>[g.name,r.ym,name,r.values[i],r.raw[i],r.adjusted[i],r.raw[i]-r.values[i],r.adjusted[i]-r.values[i],r.actual,r.direct,r.split,r.target,r.gap,r.months.join('、'),r.ref[i],C.rate(r.raw[i],r.ref[i]),C.rate(r.values[i],r.ref[i]),r.adjusted[i]-r.raw[i]]));
}
function csvRows(d,s,k){
  const {g,tests,p,row}=state(d,s);
  if(k==='error'||k==='custom')return [['地区','月份','项目','实绩','独立预测','校准预测','独立偏差','校准偏差','全社会实绩','直接法','分项加总','平台总量预测','实绩总量减分项和','六个历史月','上年同月电量','前六期合计同比(%)','实绩同比(%)','校准调整'],...(k==='error'?errorRows(g,tests):errorRows(s.local.g,s.local.result))];
  if(k==='forecast')return [['地区','期间','项目','基数说明','上年同期','独立预测','校准预测','平台总量预测','占比(%)','趋势窗口'],...[...p.rows,p.year].flatMap(r=>g.names.map((n,i)=>[g.name,when(r.ym),n,r.basis,r.prior?.[i],r.raw?.[i],r.adjusted[i],r.value,C.pct(r.adjusted[i],r.value),p.f.months.join('、')]))];
  if(k==='shock'){
    const x=C.shock(row,s.item,s.shift);
    return [['地区','试算期','项目','变动(%)','原电量','调整后电量','总量变化','原总量','试算总量'],[g.name,when(row.ym),g.names[s.item],s.shift,x.base,x.part,x.delta,row.value,x.total]];
  }
  if(k==='score'||k==='models'){
    const out=[k==='score'?['地区','检验期','样本','方法','分项','期数','绝对误差合计','占比(%)','误差率(%)','偏差率(%)']:['地区','检验期','样本','期数','直接法(%)','分项加总(%)','平台原模型(%)','改善月数']];
    for(const area of d.groups){
      const a=C.summary(area,s.year,s.mode,s.sample==='direct');
      const h=[area.name,periods[s.year],s.sample==='all'?'全部可比单月':'仅公布值'];
      if(k==='score')for(const q of a.sectors)out.push([...h,modes[s.mode],q.name,q.n,q.err,q.share,q.wape,q.bias]);
      else out.push([...h,a.data.length,a.direct.wape,a.split.wape,a.target.wape,a.wins]);
    }
    return out;
  }
  if(k==='signal'||k==='choose'){
    const all=C.compare(d.regions,s.lag,s.sy);
    if(k==='signal')return [['地区','工业数据截至','检验期','期数','原模型(%)','工业增加值(%)','产品(%)','两项(%)','按月选择(%)','误差率降低(百分点)','改善月数'],...all.map(q=>[q.name,gate[s.lag],periods[s.sy],q.test.length,...['base','iva','product','both','chosen'].map(z=>q.scores[z]),q.gain,q.wins])];
    return [['地区','时滞','月份','工业数据末月','考察起点','考察末月','备选产品','选择','实绩','原模型','工业增加值','产品','两项','按月选择'],...all.slice(0,5).flatMap(r=>[...r.test,r.next].map(q=>[r.name,gate[s.lag],q.ym,q.end,q.start,q.through,r.product,C.signals[q.choice],q.actual,q.base,q.iva,q.product,q.both,q.chosen]))];
  }
  if(k==='focus')return [['统计期','行业','用电量','公布同比(%)','来源'],...d.focus.flatMap(r=>C.focusNames.map((n,i)=>[r.ym,i===1?r.advanced:n,r.values[i],r.rates[i],r.url]))];
  if(k==='brief')return [['行业','10月实绩','11月沿用上月','11月近三月均值','上月法误差率(%)','均值法误差率(%)','样本数'],...C.shortRun(d.focus).map(r=>[r.name,r.level,r.level,r.avg,r.lastScore,r.avgScore,r.tests.length])];
  if(k==='history')return [['地区','月份','口径','全社会','分项','电量','来源','代码或原文'],...d.groups.flatMap(a=>a.history.flatMap(r=>a.names.map((n,i)=>[a.name,r.ym,({month:'当月',pair:'1—2月合计',residual:'全年减前11月'})[r.kind],r.total,n,r.values[i],a.source,r.url||a.codes[i]])))];
  if(k==='template')return [['月份','全社会','行业一','行业二'],...d.regions.find(r=>r.id===s.area).variants[0].slice(0,-1).map(q=>[q.ym,q.actual,'',''])];
  throw Error('缺少导出项目');
}
function download(d,s,k){
  const raw=csvRows(d,s,k).map(r=>r.map(v=>'"'+String(typeof v==='number'?Number(v.toFixed(8)):v??'').replaceAll('"','""')+'"').join(',')).join('\r\n');
  const url=URL.createObjectURL(new Blob(['\ufeff'+raw],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download='行业用电_'+labels[k]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
async function render(host,inline){
  host.innerHTML='<p>正在核对分行业统计期…</p>';
  try{
    const d=C.validate(inline||await fetch('./data/forecast/sector-study.json').then(r=>{if(!r.ok)throw Error('分项资料未加载');return r.json()}));
    const s=initial();
    function draw(){
      const u=state(d,s),{g,r,z,row}=u;
      const area=['error','forecast','score'].includes(s.page);
      let cards='';
      if(s.page==='error')cards=card('全社会实绩',f(r.actual),s.ym+'　亿千瓦时')+card('全社会预测',f(z.total),modes[s.mode])+card('净偏差',signed(z.error),'预测减实绩　亿千瓦时');
      if(s.page==='forecast')cards=card(when(s.month)+'　总量',f(row.value),'亿千瓦时')+card(g.names[s.item],f(row.adjusted[s.item]),'校准后　亿千瓦时')+card('该项占比',pct(100*row.adjusted[s.item]/row.value),'占全社会用电量');
      const top=cards?'<div class="mo-cards">'+cards+'</div>':'';
      const page=({error:errPage,forecast:forecastPage,score:scorePage,signal:signalPage,focus:focusPage,source:sourcePage,local:localPage})[s.page](d,s,u);
      host.innerHTML='<article class="mo sx"><div class="mo-head"><header><div><span class="mo-upper">能源电力供需实验室　/　2026年10月</span><h2>'+(area?g.name+' · ':'')+'分行业用电预测与偏差分解</h2></div><div class="mo-actions">'+
        (area?opt('id','地区',lookup(d.groups),s.id):'')+(inline?btn('print','yes','打印当前页'):'<a href="#load/national">全国预测</a><a href="#load/industry">产业用电</a><a href="#load/climate">气温与用电增量</a><a href="#load/projects">项目增量 →</a>')+'</div></header>'+top+'</div>'+
        '<div class="mo-nav" role="group" aria-label="行业用电研究">'+Object.entries(tabs).map(([k,v])=>btn('tab',k,v,s.page===k)).join('')+'</div><p class="sx-alert" role="alert"></p>'+page+
        '<footer>研究试算　·　各期用电量按亿千瓦时列示。全国及各省区按各自口径估计，分项校准不会修改原有总量预测。</footer></article>';
    }
    function clear(){s.local=null;s.localMonth=null}
    function region(id){s.id=id;s.item=id==='gx'?5:id==='cn'?1:0;s.shift=0}
    host.onclick=e=>{
      const b=e.target.closest('.sx button');if(!b)return;
      const a=b.dataset;
      if(a.sxdl)return download(d,s,a.sxdl);
      if(a.sxprint)return window.print();
      if(a.sxtab){if(a.sxtab===s.page)return;clear();s.page=a.sxtab}
      if(a.sxregion)region(a.sxregion);
      if(a.sxitem!=null){s.item=+a.sxitem;s.shift=0}
      if(a.sxshift!=null)s.shift=+a.sxshift;
      if(a.sxclear)clear();
      if(a.sxload){
        try{s.local=C.localTable(d.regions.find(q=>q.id===s.area),host.querySelector('textarea').value);s.localMonth=s.local.result.at(-1).ym}
        catch(err){host.querySelector('.sx-local').textContent=err.message;return}
      }
      draw();
      if(a.sxtab)host.querySelector('[data-sxtab="'+s.page+'"]').focus({preventScroll:true});
      if(a.sxitem!=null)host.querySelector('.sx-input').scrollIntoView({block:'center'});
    };
    host.onchange=e=>{
      const el=e.target,k=el.dataset.sx;
      if(!k)return;
      const prev={...s};
      try{
        if(!el.validity.valid||el.value==='')throw Error('请填写−30至30之间的数值');
        if(k==='id')region(el.value);
        else{s[k]=['lag','item','shift'].includes(k)?Number(el.value):el.value}
        if(k==='item'||k==='month')s.shift=0;
        if(k==='area')clear();
        draw();host.querySelector('[data-sx="'+k+'"]')?.focus({preventScroll:true});
      }catch(err){Object.assign(s,prev);el.value=s[k];host.querySelector('.sx-alert').textContent=err.message+'，已恢复原值。'}
    };
    host.onkeydown=e=>{if(e.key==='Enter'&&e.target.tagName==='INPUT')e.target.blur()};
    draw();
  }catch(e){host.innerHTML='<p role="alert">分行业资料未能加载。'+esc(e.message)+'</p>'}
}
root.SectorStudy={render,initial,csvRows};
})(globalThis);
