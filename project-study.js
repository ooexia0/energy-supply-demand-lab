(function(root){
'use strict';
const C=root.ProjectCore,areas=Object.keys(C.names),names=C.names;
const tabs={main:'项目增量',edit:'项目台账',monthly:'逐月预测',audit:'重复计入核对',test:'行业回测',source:'公开资料与方法'};
const labels={annual:'分省年度试算',months:'逐期预测',items:'分项目核对',steps:'项目逐期电量',refs:'基数与趋势',input:'项目输入表',template:'空白项目表',plans:'公开计划参数',track:'待核查项目',history:'行业检验明细',stats:'行业误差率',training:'广西历史用电',base:'原模型参数'};
const init=d=>({id:'sum',tab:'main',mode:'plan',key:'base',lag:3,delta:15,part:5,yr:'all',slot:0,changed:{},sets:Object.fromEntries(Object.keys(C.modes).map(k=>[k,C.preset(d,k)]))});
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const fmt=(v,n=2)=>v==null?'—':(Math.abs(v)<.5*10**-n?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n});
const signed=(v,n=2)=>v==null?'—':(v>=.5*10**-n?'+':'')+fmt(v,n);
const percent=v=>fmt(v)+'%';
const period=ym=>ym.startsWith('to')?ym.slice(2,6)+'年1—'+Number(ym.slice(-2))+'月累计':ym.slice(0,4)+'年'+(ym.endsWith('-02')?'1—2':Number(ym.slice(-2)))+'月';
const tag=id=>C.names[id];
const link=(url,name)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(name)+' ↗</a>';
const note=t=>'<p class="mo-note">'+t+'</p>';
const hint=t=>'<div class="pj-note">'+t+'</div>';
const btn=(k,v,name)=>'<button type="button" data-pj'+k+'="'+v+'">'+name+'</button>';
const dl=(k,title='导出表格')=>btn('csv',k,title+' ↓');
const box=(title,txt,actions='')=>'<section class="mo-box"><header><h3>'+title+'</h3><div class="mo-group">'+actions+'</div></header>'+txt+'</section>';
const fold=(title,txt)=>'<details><summary>'+title+'</summary>'+txt+'</details>';
function sel(label,key,items,v){
  return '<label>'+label+'<select data-pjsel="'+key+'">'+Object.entries(items).map(([k,x])=>'<option value="'+k+'"'+(String(v)===k?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>';
}
function table(head,records,cls='',mark=-1){
  return '<div class="mo-scroll" tabindex="0"><table class="'+cls+'"><thead><tr>'+head.map(x=>'<th scope="col">'+x+'</th>').join('')+'</tr></thead><tbody>'+
    records.map((r,i)=>'<tr'+(i===mark?' class="pj-mark"':'')+'><th scope="row">'+r[0]+'</th>'+r.slice(1).map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const cards=a=>'<div class="mo-cards">'+a.map(([k,v,s])=>'<div><span>'+k+'</span><strong>'+v+'</strong><small>'+s+'</small></div>').join('')+'</div>';
const panel=(heading,title,content)=>({heading,title,content});
const short=n=>fmt(n,4),sign=n=>signed(n,4);
const pick=s=>s.sets[s.mode];
const scenario=(d,s,key=s.key)=>C.run(d,pick(s),key,s);
const periodOptions={all:'全部年份',2024:'2024年',2025:'2025年',2026:'2026年'};
const yrRows=(d,i,y)=>C.historical(d,i).filter(t=>y==='all'||t.ym.startsWith(y));
const tags={base:'原模型',raw:'直接加全量',naive:'直接加同比增量',result:'剔除后加回'};
const choice=(s)=>sel('情景','key',C.scenarios,s.key);
const fields=['full','stock','trend','included','net'];
const fieldLabel=['项目用电','基数已含','趋势已含','合计已含','净修正'];
const scName=s=>C.modes[s.mode]+(s.changed[s.mode]&&s.mode!=='local'?'（参数已调整）':'');
const noRows=()=>hint('当前地区没有纳入测算的项目，保留原预测。可切换至五省区合计，或在项目台账中录入项目。');
function graph(rows){
  const peak=Math.max(.00001,...rows.map(t=>Math.abs(t.net)));
  const zero=rows.every(t=>t.net>=0)?1:50;
  return '<div class="pj-plot" style="--zero:'+(100-zero)+'%" role="img" aria-label="各月项目净修正，绿色为增加，橙色为减少">'+rows.map(t=>{
    const h=(zero===50?37:83)*Math.abs(t.net)/peak,mm=Number(t.ym.slice(-2));
    return '<div class="pj-col"><div class="pj-bars"><span class="pj-num" style="'+(t.net>=0?'bottom':'top')+':'+((t.net>=0?zero:100-zero)+h)+'%">'+sign(t.net)+'</span><i class="'+(t.net>=0?'pj-plus':'pj-minus')+'" style="height:'+(h)+'%;'+(t.net>=0?'bottom':'top')+':'+(t.net>=0?zero:100-zero)+'%"></i></div><span>'+(mm===2?'1—2':mm)+'月</span></div>';
  }).join('')+'</div>';
}
function main(d,s,rs,q){
  const y=q.year,rows=pick(s).filter(p=>p.on&&(s.id==='sum'||p.region===s.id));
  const h=cards([['2027年项目用电',short(y.full),'纳入 '+rows.length+' 条记录'],['原预测中已含电量',sign(y.included),'上年基数与近期趋势合计'],['对2027年预测的净修正',sign(y.net),'修正后 '+fmt(y.result)+' 亿千瓦时']]);
  const cases=Object.entries(C.scenarios).map(([k,label])=>{
    const x=C.summarize(k===s.key?rs:scenario(d,s,k),s.id);
    return [label,fmt(x.current),short(x.year.full),sign(x.year.included),sign(x.year.net),fmt(x.year.result),fmt(x.rate,3)+'%'];
  });
  const intro=s.mode==='plan'?'四份节能审查意见列明计划投产月份和年电力消耗上限。初始按上限的70%估计稳定年用电量，投产后6个月线性升至该水平。日期、爬坡和利用水平可在项目台账中调整。':
    s.mode==='demo'?'六条虚拟记录演示五类项目，其中广西铝厂按旧线停运和新线投产分别核算。所有参数仅用于演示，不代表实际项目或各省区预测。':
    '本地项目表独立计算。填入历史实绩时按实绩扣除，未填时按项目参数回推。请核实场址、分期和历史电量覆盖范围。';
  const detail=q.projects.map(t=>[esc(t.p.name),names[t.p.region],t.next.start,short(t.old),short(t.full),sign(t.increase),sign(t.included),sign(t.net)]);
  const setting='<form class="pj-rule" data-pjform="rule" novalidate><label>前后移动月数<input name="lag" type="number" min="0" max="12" value="'+s.lag+'"></label><label>利用水平增减（百分点）<input name="delta" type="number" min="0" max="50" value="'+s.delta+'"></label><button type="submit">重算情景</button><span role="alert"></span></form>';
  return panel(h,'2027年项目用电增量',
    box('逐月净修正',graph(q.rows.slice(2))+hint(intro)+
      '<div class="pj-actions">'+btn('jump','edit','调整项目参数')+btn('jump','audit','查看已含电量')+(s.mode==='plan'?btn('mode','demo','查看五类项目算例'):btn('mode','plan','查看公开计划'))+'</div>',
      choice(s)+dl('months','分月表'))+
    box('不同投产进度对全年电量的影响',table(['情景','2026年全年','2027项目电量','原预测已含','净修正','修正后全年','2027同比'],cases,'pj-scenarios',Object.keys(C.scenarios).indexOf(s.key))+setting+
      note('仅调整原定2026年11月及以后投产的项目。提前情景最早从2026年11月计入，利用水平限制在0—100%。已投产项目、停运月与历史实绩保持不变。情景为条件测算。'),dl('annual','全部情景'))+
    box('项目同比增量与预测净修正',(!rows.length?noRows():table(['项目','省区','投产月','2026年','2027年','项目同比增量','原预测已含','净修正'],detail,'pj-projects')+
      note('项目同比增量按两年项目用电量之差计算。预测净修正为2027年项目用电量减原预测已含量。后者才是应加到原预测上的电量。')),dl('items','分项目')));
}
function monthly(d,s,rs,q){
  const h=cards([['2026年全年',fmt(q.current),'原预测 '+fmt(q.base26)],['2027年全年',fmt(q.year.result),'原预测 '+fmt(q.year.base)],['2027年同比',fmt(q.rate,3)+'%','较原增速 '+signed(q.rate-q.baseRate,4)+' 个百分点']]);
  const by=areas.map(k=>{const a=C.summarize(rs,k);return [names[k],fmt(a.current),fmt(a.year.base),short(a.year.full),sign(a.year.included),sign(a.year.net),fmt(a.year.result),fmt(a.rate,3)+'%']});
  const rows=q.rows.map(t=>[period(t.ym),fmt(t.base),fmt(t.rest),short(t.full),sign(t.stock),sign(t.trend),sign(t.net),fmt(t.result)]);
  return panel(h,'跨年用电量预测',
    box('五省区和分省年度结果',table(['地区','2026年全年','2027原预测','项目用电','原预测已含','净修正','修正后全年','同比'],by,'',areas.indexOf(s.id))+
      note('单位为亿千瓦时。五省区先逐省核算再相加，未另计西电东送线损。全国模型独立保留，跨省搬迁须另查迁出地。'),choice(s)+dl('annual'))+
    box(names[s.id]+'逐期预测',table(['统计期','原预测','剔除项目后','项目全量','基数已含','趋势已含','净修正','修正后'],rows)+note('2026年取1—10月累计加后两个月预测。2027年1—2月合并，11、12月从上年剔除项目后的电量递推，再加当期项目，避免把预测值当作实绩重复使用。'),dl('months')+dl('steps','分项明细')));
}
function audit(d,s,rs,q){
  const y=q.year;
  const h=cards([['基数已含',sign(y.stock),'剔除上年同月的项目用电'],['趋势已含',sign(y.trend),'重新估计六期增速的差额'],['净修正',sign(y.net),'项目全量减去两项已含量']]);
  const list=q.projects.map(t=>[esc(t.p.name),t.p.past?'逐期填报':t.p.start>d.asOf?'投产前为零':'按参数回推',...fields.map(k=>sign(t[k]))]);
  const base=rs.map(a=>[a.name,fmt(a.b),fmt(a.a),short(a.pb),short(a.pa),fmt((a.g-1)*100,3)+'%',fmt((a.j-1)*100,3)+'%']);
  const copy=s.mode==='plan'&&!s.changed.plan?'四个项目均计划在实绩截止月之后投产。按新增独立项目假设，历史期没有对应电量。若项目替代已有机房，还需单列原机房及退出安排。':'负值表示该项会下调预测或在原增速中形成反向影响。剔除时只处理纳入本次核算的记录。';
  return panel(h,'重复计入核对',
    box('2027年已含电量如何形成','<div class="mo-strip"><span>直接叠加 <b>'+fmt(y.raw)+'</b></span><span>减去已含量 <b>'+sign(y.included)+'</b></span><span>修正后 <b>'+fmt(y.result)+'</b></span></div>'+
      (list.length?table(['项目','历史口径',...fieldLabel],list,'pj-projects'):noRows())+hint(copy)+
      (s.mode==='plan'?'<div class="pj-actions">'+btn('mode','demo','查看旧线退出与新线承接')+'</div>':''),choice(s)+dl('items'))+
    box('剔除项目前后的趋势增速',table(['省区','上年5—10月','本年5—10月','上年项目','本年项目','原趋势','剔除后趋势'],base,'',rs.findIndex(r=>r.id===s.id))+
      note('上年为2025年，本年为2026年。先从两组同期实绩中分别减去项目电量，再计算剩余用电量的同比增速。已含量是模型分解结果，不能当作企业电表读数。'),dl('refs','基数明细'))+
    box('计算顺序','<div class="pj-copy"><p>一、从历史同期移除项目用电，沿用原趋势推算。与原预测的差额记为基数已含量。</p><p>二、对剩余电量改用剔除项目后的趋势。与上一步的差额记为趋势已含量。原模型的常年气温系数保持不变。</p><p>三、按投产进度加入当期项目电量。若同一场址既有旧线退出又有新线投产，应分别填两条记录，停运当月起旧线电量归零。</p></div>'));
}
function test(d,s){
  const a=yrRows(d,s.part,s.yr),metric=k=>C.score(a,k);
  const h=cards([['原预测误差率',fmt(metric('base').wape,3)+'%',a.length+' 个可比月份'],['直接叠加行业同比增量',fmt(metric('naive').wape,3)+'%','未先剔除原预测已含部分'],['剔除后加回',fmt(metric('result').wape,3)+'%',metric('result').wins+' 个月优于原预测']]);
  const comp=d.gx.names.map((n,i)=>{const t=yrRows(d,i,s.yr);return [btn('part',i,n),...Object.keys(tags).map(k=>fmt(C.score(t,k).wape,3)+'%'),C.score(t,'result').wins+' / '+t.length]});
  const details=a.map(t=>[period(t.ym),fmt(t.actual),fmt(t.observed),fmt(t.full),fmt(t.base),fmt(t.naive),sign(t.stock+t.trend),fmt(t.result)]);
  return panel(h,'广西行业历史检验',
    box('逐个行业剔除后再加回',table(['广西行业','原模型','直接加全量','直接加同比增量','剔除后加回','改善月数'],comp,'pj-back',s.part)+
      hint('以广西统计局七个行业的真实月度序列代替连续用电记录，每次只拆一个行业。行业预测用此前六个可比单月合计同比外推。各行是独立试验，不能相加，也不能证明单个新建项目的预测精度。'),
      sel('检验年','yr',periodOptions,s.yr)+dl('stats','分年误差'))+
    box(d.gx.names[s.part]+'逐月核对',table(['月份','全社会实绩','行业实绩','行业预测','全社会原预测','直接加同比增量','原预测已含','剔除后加回'],details)+
      note('误差率为绝对误差之和除以实绩合计。2024年3月到2026年10月共28个可比单月，未含1—2月。以统计月截断，未还原各次初次发布日期和历史修订。'),dl('history','行业明细')+dl('training','原值')));
}
function input(name,label,val,kind='text',disabled=false){
  return '<label><span>'+label+'</span><input name="'+name+'" type="'+kind+'" '+(kind==='number'?'step="any"':'maxlength="80"')+' value="'+esc(val)+'"'+(disabled?' disabled':'')+'></label>';
}
const options=(key,title,dict,val,disabled=false)=>'<label><span>'+title+'</span><select name="'+key+'"'+(disabled?' disabled':'')+'>'+Object.entries(dict).map(([k,v])=>'<option value="'+k+'"'+(val===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
function editor(d,s,rs,q){
  const v=pick(s),local=s.mode==='local',locked=s.mode==='plan',a=v[s.slot]||C.make('P'+String(v.length+1).padStart(3,'0'),s.id==='sum'?'gd':s.id,'','annual',1,0,'2027-01',6,70,'','','全口径');
  const active=v.filter(p=>p.on),hist=active.filter(p=>p.past),est=active.filter(p=>!p.past&&p.start<=d.asOf);
  const h=cards([['纳入记录',active.length+' 条','台账共有 '+v.length+' 条'],['填报历史电量',hist.length+' 条','2025年5月至2026年10月'],['需按参数回推',est.length+' 条','建议用同口径实绩替换']]);
  const list=v.map((p,i)=>[btn('slot',i,esc(p.name)),names[p.region],C.types[p.type][0],p.start,p.exit||'—',p.ramp+'个月',fmt(p.use,1)+'%',short(C.capacity(p)),p.on?'纳入':'停用']);
  const unit=C.types[a.type],params=Object.fromEntries(Object.entries(C.types).map(([k,x])=>[k,x[0]]));
  const form='<form class="pj-form" data-pjform="entry" novalidate><div class="pj-fields">'+
    input('id','项目编号',a.id,'text',!local)+options('region','所属省区',Object.fromEntries(Object.entries(names).slice(1)),a.region,!local)+input('name','项目名称',a.name,'text',!local)+
    input('site','场址或企业标识',a.site,'text',!local)+input('part','全口径或分项名',a.part,'text',!local)+options('type','测算类型',params,a.type,!local)+
    input('size','<span data-size>规模（'+unit[1]+'）</span>',a.size,'number',locked)+input('unit','<span data-unit>'+unit[2]+'</span>',a.unit||'','number',unit[2]==='不填')+
    input('start','投产月',a.start,'month')+input('ramp','升至稳定水平（月）',a.ramp,'number')+input('use','稳定利用水平（%）',a.use,'number')+input('exit','停运首月（选填）',a.exit,'month')+
    options('on','是否纳入',{'yes':'纳入','no':'停用'},a.on?'yes':'no')+'</div>'+
    note(locked?'规模锁定为节能审查年电力消耗上限，利用水平填该上限的百分比。修改投产月仅改变试算，原文仍可在资料页查阅。':'电解铝、工业硅填万吨和千瓦时/吨。数据中心填IT额定兆瓦和PUE，利用水平为平均IT功率占比。年电量可直接填稳定年用电量并设利用水平100%。')+
    (local?'<div class="pj-past"><label><input type="checkbox" name="measured"'+(a.past?' checked':'')+'> 按实际填报历史用电量（亿千瓦时）</label><div class="pj-fields" data-past'+(a.past?'':' hidden')+'>'+d.ref.map((t,i)=>input('h'+i,period(t),a.past?.[i]??'','number')).join('')+'</div></div>':'')+
    '<div class="pj-actions"><button type="submit">'+(v[s.slot]?'保存并重算':'加入并重算')+'</button>'+btn('jump','main','查看测算结果')+(local&&v[s.slot]?btn('delete',s.slot,'移除此条'):'')+'<span role="alert"></span></div></form>';
  const amount=locked?'项目测算口径为各份审查意见所列年度用电上限。':s.mode==='demo'?'以下均为演示参数，与公开项目无关。':'相同场址不得同时填写全口径和分项。导入或新增前请核对同一计量范围的不同名称。';
  const guide=box('导入本地项目表','<p>可从Excel复制整张模板，或选择填好的UTF-8 CSV。保留首行和所有空列。历史列须全部填齐或全部留空，缺失月份不能填零代替。导入会整体替换本地项目表。</p>'+
    '<form data-pjform="import" class="pj-import"><label>本地CSV<input type="file" accept=".csv,.tsv,.txt" data-file></label><textarea name="txt" aria-label="粘贴本地项目表" placeholder="在此粘贴含表头的项目数据"></textarea><div class="pj-actions"><button type="submit">校验并载入</button>'+btn('clear','1','清空本地表')+'<span role="alert"></span></div></form>'+
    note('模板的历史列为2025年5—12月及2026年1—2月合计和3—10月，统一用亿千瓦时。填入数据只在当前页面内存中使用，离开本模块或刷新后清空。请自行保留需要的导出结果。'),dl('template','空白模板')+dl('input','导出当前表'));
  return panel(h,'各省区项目台账',
    box('选择记录，逐项调整',(!v.length?hint('可在下方新增记录或导入台账。当前本地表为空。'):table(['项目','地区','类型','投产','停运','达产期','利用水平','满额年电量','状态'],list,'pj-projects',s.slot))+
      note(amount+'满额年电量按365天折算，纳入状态按整条记录生效。'),local?btn('new','1','新增记录')+dl('input','导出当前表'):btn('restore','1','恢复初始参数')+dl('input','导出参数'))+
    box(v[s.slot]?'编辑 · '+esc(a.name):'新增本地项目',form)+
    (local?guide:box('使用自己的项目资料','<div class="pj-actions">'+btn('mode','local','打开本地项目表')+dl('template','空白模板')+btn('jump','source','查看资料与单位')+'</div>'+note('用本地表可录入各期实绩、停运月份和分期明细。公开计划、教学算例和本地表分别核算。'))));
}
function sources(d){
  const h=cards([['公开计划',d.plan.length+' 项','广州市发展和改革委员会'],['合计年用电上限',short(C.sum(d.plan,'cap')/10000),'包含机房制冷等设施用电'],['其他核查资料',d.track.length+' 项','不自动加入本次测算']]);
  const plan=d.plan.map(t=>[t.name,t.start,fmt(t.kw,0),fmt(t.pue,3),fmt(t.cap),link(t.url,t.issued)]);
  const refs=d.track.map(t=>'<div class="pj-ref"><div><b>'+names[t.region]+' · '+t.kind+'</b><h4>'+t.name+'</h4></div><div><p>'+t.fact+'</p><p>'+t.note+'</p><small>'+link(t.url,t.publisher)+(t.more?'　'+link(t.second,t.more):'')+'</small></div></div>').join('');
  const guide=[
    ['基准与边界','省级原预测取五省区月度页常年气温模型。实际用电截止2026年10月，后续各期为研究试算。五省区合计不另加西电东送线损。未把本页结果直接叠入全国或中长期预测。'],
    ['年用电量','工业项目满额年用电量为万吨、万辆或万套乘单位电耗再除以10000。数据中心为IT负荷兆瓦乘PUE、8760再除以100000。充换电按站端输入兆瓦折算，不叠加车辆端充电量。年度用电上限已含辅助用电时不再乘PUE。'],
    ['进度','以每月初投产为假设。每月电量为满额年电量乘稳定利用水平、爬坡进度和本月天数除以365。投产月进度为达产月数的倒数，逐月递增至100%。停运月起为零。'],
    ['实绩','本地历史逐期填报优先。未提供时用同一组基准参数回推，单列为估计。1—2月使用合计。近期趋势比较2026年5—10月与2025年同期。每次启停或修改项目后同时重新计算两期基数。'],
    ['重复检查','用唯一项目编号校验台账。省区相同且场址相同时，“全口径”与各分项互斥。同一计量点使用不同别名时仍需人工核对。充电站与园区总表、园区总量与楼栋、产能置换前后均需检查。'],
    ['检验范围','广西统计局分行业月表只用来核验同一计算方法，不能替代企业实绩。模型未根据结果筛选行业。时间按统计月截断，未复原每次首次发布日期和修订版本。']
  ];
  return panel(h,'公开信息核查与计算依据',
    box('广州四个算力项目的节能审查信息',table(['项目','预计投产','机柜千瓦','PUE','上限（万千瓦时/年）','审查原文'],plan,'pj-projects')+
    note('机柜功率按审查意见给出的分项规格合计。琶洲算谷芯越项目PUE为上限。表内参数只描述公开建设计划，不能证明已按时上电、已达产或电量在原预测外全部新增。'),dl('plans','项目原值'))+
    box('其他项目与地区资料',refs,dl('track'))+box('复算方法',guide.map(([k,v])=>'<div class="mo-method"><b>'+k+'</b><p>'+v+'</p></div>').join(''),dl('base','原模型底表')));
}
function csvRows(d,s,k){
  const make=(header,list)=>[header.split('|'),...list],name=scName(s);
  const keys=Object.keys(C.scenarios);
  if(k==='input')return C.inputRows(d,pick(s));
  if(k==='template')return C.inputRows(d,[]);
  if(k==='plans')return make('项目代码|项目|计划投产|年用电上限万千瓦时|机柜千瓦|PUE|发布日期|来源',d.plan.map(t=>[t.id,t.name,t.start,t.cap,t.kw,t.pue,t.issued,t.url]));
  if(k==='track')return make('地区|类别|项目或地区|已核对信息|核查内容|来源|链接|补充来源|补充链接',d.track.map(t=>[names[t.region],t.kind,t.name,t.fact,t.note,t.publisher,t.url,t.more||'',t.second||'']));
  if(k==='base')return make('地区|统计月|折算基期|上年同期量|上年5—10月合计|本年5—10月合计|常年气温系数|2026年1—10月累计|2025年全年',d.regions.flatMap(r=>d.months.map((m,i)=>[r.name,m,C.prev(m),i>10?'按2026年预测递推':r.history[d.ref.indexOf(C.prev(m))],C.sum(r.prior),C.sum(r.start),r.weather[i],r.ytd,r.last])));
  if(k==='annual')return make('项目表|情景|地区|2026原预测|2026修正后|2027原预测|2026项目用电|2027项目用电|项目同比增量|基数已含|趋势已含|已含合计|净修正|修正后全年|同比%|月份移动|利用水平调整百分点',keys.flatMap(t=>{
    const rs=scenario(d,s,t);return areas.map(id=>{const q=C.summarize(rs,id),a=q.year;return [name,C.scenarios[t],names[id],q.base26,q.current,a.base,q.old,a.full,q.increase,a.stock,a.trend,a.included,a.net,a.result,q.rate,s.lag,s.delta]})}));
  if(k==='months')return make('项目表|情景|地区|统计月|口径|原预测|剔除后剩余|项目电量|基数已含|趋势已含|已含合计|净修正|修正后|直接加全量',keys.flatMap(t=>{
    const rs=scenario(d,s,t);return areas.flatMap(id=>C.summarize(rs,id).rows.map(q=>[name,C.scenarios[t],names[id],q.ym,q.ym.endsWith('-02')?'1—2月合计':'单月',q.base,q.rest,q.full,q.stock,q.trend,q.included,q.net,q.result,q.raw]))}));
  if(k==='items'||k==='steps'){
    const yearly=k==='items';
    return make('项目表|情景|地区|编号|项目|类型|场址|分项|情景投产|达产月数|稳定水平%|停运|历史性质|统计期|项目用电|基数已含|趋势已含|净修正|2026年项目量|同比增量',keys.flatMap(t=>scenario(d,s,t).flatMap(r=>r.projects.flatMap(a=>{
      const p=a.p;
      const v=yearly?[{...a,ym:'2027年'}]:r.rows.map(q=>({ym:q.ym,...q.details.find(x=>x.id===p.id)}));
      return v.map(z=>[name,C.scenarios[t],r.name,p.id,p.name,C.types[p.type][0],p.site,p.part,a.next.start,p.ramp,a.next.use,p.exit,p.past?'逐期填报':p.start<=d.asOf?'回推':'投产前',z.ym,z.full,z.stock,z.trend,z.net,yearly?a.old:'',yearly?a.increase:'']);
    }))));
  }
  if(k==='refs')return make('项目表|地区|统计期|全省区历史用电|项目用电|剩余用电|原趋势%|剩余趋势%|上年项目5—10月|本年项目5—10月',scenario(d,s).flatMap(f=>d.ref.map((m,i)=>{
    const h=C.sum(f.projects,x=>x.hist[i]);return [name,f.name,m,f.r.history[i],h,f.r.history[i]-h,(f.g-1)*100,(f.j-1)*100,f.pb,f.pa]})));
  if(k==='history')return make('广西行业|统计月|参考月|全社会实绩|上年同期|同期行业|行业实绩|六期总量|同期六期总量|六期行业|同期六期行业|气温系数|行业预测|基数已含|趋势已含|原预测|直接加全量|直接加同比增量|剔除后加回',d.gx.names.flatMap((n,i)=>C.historical(d,i).map(q=>[n,q.ym,q.refs.join(' / '),q.actual,d.gx.hist[C.prev(q.ym)].total,q.old,q.observed,q.start,q.prior,q.pa,q.pb,q.factor,q.full,q.stock,q.trend,q.base,q.raw,q.naive,q.result])));
  if(k==='stats')return make('广西行业|年度|方法|期数|误差率%|平均绝对偏差|偏差率%|优于原预测月数',d.gx.names.flatMap((n,i)=>Object.entries(periodOptions).flatMap(([y,v])=>Object.entries(tags).map(([t,label])=>{
    const a=C.score(yrRows(d,i,y),t);return [n,v,label,a.n,a.wape,a.mae,a.bias,t==='base'?'':a.wins]}))));
  if(k==='training')return [['统计月','全社会用电量',...d.gx.names],...Object.entries(d.gx.hist).map(([m,t])=>[m,t.total,...t.parts])];
  throw Error('未找到导出表');
}
function download(d,s,k){
  const rows=csvRows(d,s,k);
  const cell=x=>{let v=String(x??'');if(typeof x==='string'&&/^\s*[=+@-]/.test(v))v="'"+v;return '"'+v.replaceAll('"','""')+'"'};
  const url=URL.createObjectURL(new Blob(['\ufeff'+rows.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');a.href=url;a.download='产业用电_'+labels[k]+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
}
async function render(host,inline){
  try{
    const d=C.validate(inline||await fetch('./data/forecast/project-study.json').then(r=>{if(!r.ok)throw Error('资料未加载');return r.json()}));
    const node=document.createElement('div'),s=init(d);node.className='mo pj';host.replaceChildren(node);
    const go=()=>node.scrollIntoView({block:'start'});
    function paint(message=''){
      const rs=scenario(d,s),q=C.summarize(rs,s.id),v=({main,edit:editor,monthly,audit,test,source:sources})[s.tab](d,s,rs,q);
      const connects=inline?btn('print',1,'打印当前页'):'<a href="#load/monthly">月度预测</a><a href="#load/sector">分行业预测</a>';
      const pickArea=!['edit','test','source'].includes(s.tab),live=!['test','source'].includes(s.tab);
      node.innerHTML='<div class="mo-head"><header><div><div class="mo-upper">产业项目与用电增量核算　/　亿千瓦时</div><h2>'+(pickArea?names[s.id]+' · ':'')+v.title+'</h2></div><div class="mo-actions">'+(pickArea?sel('地区','id',names,s.id):'')+connects+'</div></header>'+v.heading+'</div>'+
       '<nav class="mo-nav" aria-label="产业项目预测">'+Object.entries(tabs).map(([k,t])=>'<button type="button" data-pjtab="'+k+'" aria-pressed="'+(k===s.tab)+'">'+t+'</button>').join('')+'</nav>'+
       (live?'<div class="pj-switch">'+sel('项目范围','mode',C.modes,s.mode)+'<span>'+esc(scName(s))+'　/　'+(s.mode==='demo'?'虚拟项目，不进入正式预测':s.mode==='local'?'仅在本页使用，离开前请导出':'按公开上限及研究假设估算')+'</span></div>':'')+
       '<div class="pj-status" role="status"></div>'+v.content+'<footer>原月度预测保持不变。电量单位为亿千瓦时，其他单位见表头。各列按未取整结果合计。</footer>';
      node.querySelector('.pj-status').textContent=message;
    }
    const changeMode=k=>{s.mode=k;s.id='sum';s.key='base';s.slot=0;};
    function update(rows,slot){
      C.run(d,rows);s.sets[s.mode]=rows;s.slot=slot;s.changed[s.mode]=true;s.id='sum';
    }
    node.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b||b.type==='submit')return;
      const x=b.dataset;
      if(x.pjcsv)return download(d,s,x.pjcsv);
      if(x.pjprint)return root.print();
      if(x.pjtab)s.tab=x.pjtab;
      else if(x.pjjump)s.tab=x.pjjump;
      else if(x.pjmode)changeMode(x.pjmode);
      else if(x.pjslot!=null)s.slot=Number(x.pjslot);
      else if(x.pjpart!=null)s.part=Number(x.pjpart);
      else if(x.pjnew)s.slot=pick(s).length;
      else if(x.pjrestore){s.sets[s.mode]=C.preset(d,s.mode);s.changed[s.mode]=false;s.slot=0;s.lag=3;s.delta=15;s.key='base'}
      else if(x.pjdelete!=null){update(pick(s).filter((_,i)=>i!==Number(x.pjdelete)),0)}
      else if(x.pjclear){s.sets.local=[];s.slot=0}
      else return;
      paint();
      if(x.pjtab)node.querySelector('[data-pjtab="'+s.tab+'"]').focus({preventScroll:true});
      if(x.pjslot!=null||x.pjnew)node.querySelector('.pj-form').closest('.mo-box').scrollIntoView({block:'start'});
      if(x.pjjump||x.pjmode)go();
    });
    node.addEventListener('change',async e=>{
      const x=e.target,k=x.dataset.pjsel;
      if(k){if(k==='mode')changeMode(x.value);else s[k]=x.value;paint();node.querySelector('[data-pjsel="'+k+'"]')?.focus({preventScroll:true});return}
      if(x.name==='measured')node.querySelector('[data-past]').hidden=!x.checked;
      if(x.name==='type'){
        const t=C.types[x.value],unit=x.form.elements.namedItem('unit');
        node.querySelector('[data-size]').textContent='规模（'+t[1]+'）';
        node.querySelector('[data-unit]').textContent=t[2];
        unit.disabled=t[2]==='不填';unit.value='';
      }
      if(x.hasAttribute('data-file')&&x.files.length){
        const f=x.form,a=x.files[0];f.elements.namedItem('txt').value='';
        try{
          if(a.size>1200000)throw Error('文件过大，请核对模板和行数');
          const raw=await a.text();
          if(f.isConnected){f.elements.namedItem('txt').value=raw;f.querySelector('[role=alert]').textContent='已读取，请核对后载入。'}
        }catch(err){f.querySelector('[role=alert]').textContent=err.message}
      }
    });
    node.addEventListener('submit',e=>{
      e.preventDefault();const f=e.target,kind=f.dataset.pjform,val=k=>f.elements.namedItem(k).value.trim(),num=k=>val(k)===''?NaN:Number(val(k));
      try{
        if(kind==='rule'){
          const lag=num('lag'),delta=num('delta');
          if(!Number.isInteger(lag)||lag<0||lag>12||!Number.isFinite(delta)||delta<0||delta>50)throw Error('月份限0—12的整数，利用水平调整限0—50个百分点');
          Object.assign(s,{lag,delta});
        }else if(kind==='entry'){
          const p=C.make(val('id'),val('region'),val('name'),val('type'),num('size'),val('unit')?num('unit'):0,val('start'),num('ramp'),num('use'),val('exit'),val('site'),val('part'));
          p.on=val('on')==='yes';if(f.elements.namedItem('measured')?.checked)p.past=d.ref.map((_,i)=>num('h'+i));
          const rows=pick(s).slice();rows[s.slot]=p;update(rows,s.slot);
        }else if(kind==='import'){update(C.parse(d,f.elements.namedItem('txt').value),0)}
        paint('已重新核对并计算。计算结果仅在本页生效。');go();
      }catch(err){f.querySelector('[role=alert]').textContent=err.message+'。保留上次结果。'}
    });
    paint();
  }catch(e){host.textContent='产业项目资料暂不可用。'+e.message;throw e}
}
root.ProjectStudy={init,labels,csvRows,render};
})(typeof window==='object'?window:globalThis);
