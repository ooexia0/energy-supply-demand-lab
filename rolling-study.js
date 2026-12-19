/* 站内月度资料和七个研究栏目共用一次会话，原研究版本保留独立回看。 */
(function(root){
'use strict';
const R=root.MonthlyRegister,F=root.RollingForecast;
const {names,ids,provinces,year,prev,next,pair}=R;
const {rate,volume,label,sum}=F;
const pages={monthly:'五省区月度用电预测',national:'全国全社会用电量预测',sector:'分行业用电',industry:'工业指标检验',climate:'气温与用电',cities:'多城市气温',projects:'产业项目增量'};
const methods=root.ResearchScenarios.methods,review=root.ForecastReview;
const title=id=>id==='sum'?'五省区合计':names[id];
const esc=x=>String(x??'').replace(/[&<>"']/g,s=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[s]));
const fmt=(v,n=2)=>Number.isFinite(v)?(Math.abs(v)<.5*10**(-n)?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const pct=v=>Number.isFinite(v)?fmt(v)+'%':'—';
const btn=(action,text,primary='')=>'<button type="button" data-ra="'+action+'" class="'+primary+'">'+text+'</button>';
const link=(page,text)=>'<a href="#load/'+page+'">'+(text||pages[page])+' →</a>';
const sel=(key,text,list,value)=>'<label>'+text+'<select data-rfield="'+key+'">'+Object.entries(list).map(([k,v])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
const num=(key,text,v,min,max,step)=>'<label>'+text+'<input type="number" data-rfield="'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+v+'"></label>';
const wrap=(title,inner)=>'<section class="rr-section"><h3>'+title+'</h3>'+inner+'</section>';
const notice=(s,type='')=>'<p class="rr-note '+type+'">'+s+'</p>';
const controls=s=>'<div class="rr-actions">'+s+'</div>';
const fold=(t,s,open=false)=>'<details'+(open?' open':'')+'><summary>'+t+'</summary>'+s+'</details>';
const cards=rows=>'<div class="rr-cards">'+rows.map(([key,value,note])=>'<div><span>'+key+'</span><b>'+value+'</b><small>'+note+'</small></div>').join('')+'</div>';
function table(header,rows){
  return '<div class="rr-scroll" tabindex="0"><table><thead><tr>'+header.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(v=>'<td>'+esc(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const S=root.ResearchScenarios,book=S.createBook(),opts=book.options;
const UI=()=>root.LabScenarioUI;
const I=root.IndicatorRegister;
const session={deliveries:[],forecasts:Object.freeze([]),observations:[],revision:0,edition:'latest',local:[],preview:null,cache:null};
let source,publicRows;
async function readData(name){
  const res=await fetch('./data/forecast/'+name,{cache:'no-store'});
  if(!res.ok)throw Error(name+' 读取失败，请从本地启动程序打开');
  return name.endsWith('.csv')?res.text():res.json();
}
async function initialise(){
  if(session.cache)return session.cache;
  // 全部读入并校验后再替换台账。失败的读取不占用下一次重试。
  const task=(async()=>{
    const keys=['monthly','national','climate','cities','industry','sector','project'];
    const rows=await Promise.all([...keys.map(k=>readData(k+'-study.json')),readData('monthly-updates.csv')]);
    const next=Object.fromEntries(keys.map((k,i)=>[k,rows[i]]));
    const events=R.decode(rows.at(-1),next);
    source=next;publicRows=events;
    return true;
  })();
  session.cache=task;
  try{return await task}
  catch(error){if(session.cache===task)session.cache=null;throw error}
}
const allRows=()=>[...publicRows,...session.local];
function current(){
  const events=allRows(),edition=session.edition;
  const r=I.versions(R.load(source,events,edition),session.observations.concat(session.deliveries));
  // 回测需要所选资料版本之内的修订轨迹。只在内存提供，不进入常规台账、导出或研究包。
  Object.defineProperty(r,'versionsForReplay',{value:events.filter(x=>
    edition==='latest'||(edition!=='base'&&x.published<=edition))});
  return r;
}
function stageFile(text,kind='monthly'){
  if(session.preview)throw Error('请先应用或取消上一批待核对记录。');
  if(kind==='reference'){
    const items=I.decode(text,session.observations);
    if(items.length+session.observations.length>30000)throw Error('参考记录超过 30,000 条，请分开保存研究。');
    session.preview={kind,items};
    return;
  }
  const items=R.decode(text,source);
  if(!items.length)throw Error('没有已填写的记录。请在模板中填写数据、资料日期和来源。');
  if(items.length+session.local.length>30000)throw Error('本地补录超过 30,000 条，请分开保存研究。');
  const existing=allRows(),last=new Map();
  for(const x of existing)if(!last.has(x.key)||last.get(x.key)<x.published)last.set(x.key,x.published);
  for(const row of items)if(last.get(row.key)>row.published)
    throw Error('已有更新的资料日期，修订请填写晚于现有记录的日期。');
  const events=existing.concat(items),dates=new Set(events.map(x=>x.published));
  if(events.length*dates.size>=5e6)throw Error('补录批次过多，请核对日期后分开保存。');
  for(const date of dates)R.load(source,events,date);
  const reg=R.load(source,events),changed=new Set(items.map(x=>x.key));
  const gaps=reg.warnings.filter(z=>changed.has(z.key)).length;
  session.preview={kind,items,reg,gaps};
}
function updateLedger(action,value){
  if(action==='cancel'){session.preview=null;UI().refresh();return}
  if(action==='apply'){
    const pending=session.preview;
    if(!pending)throw Error('请先选择补录文件。');
    if(pending.kind==='reference')session.observations=session.observations.concat(pending.items);
    else session.local=session.local.concat(pending.items);
    session.preview=null;
  }else{
    if(session.preview)throw Error('请先应用或取消待核对记录。');
    if(action==='edition'){
      const r=current();
      if(!['base','latest',...r.editions].includes(value))throw Error('资料版本不存在。');
      R.load(source,allRows(),value);
    }else if(action==='clear')session.local=[];
    else if(action==='clearReference')session.observations=[];
    else throw Error('未知更新方式');
  }
  if(action!=='edition')session.revision++;
  session.edition=action==='edition'?value:'latest';
  UI().invalidateLong();UI().refresh();
}
function ledgerCSV(which){
  if(which==='template')return R.template(R.load(source,allRows()));
  if(which==='actual')return actualCSV(current());
  if(which==='monthly')return R.encode([R.columns,...session.local.map(x=>x.fields)]);
  if(which==='reference')return R.encode([I.columns,...session.observations.map(x=>x.fields)]);
  throw Error('未找到导出类型');
}
function download(text,name){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  a.href=url;a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);
}
const nameOf=r=>r.edition==='latest'?(r.editions.at(-1)||'原始归档'):r.edition==='base'?'原始归档':r.edition;
const masterText=r=>'全国 '+r.areas.cn.asOf+'　五省区共同期 '+r.common;
function controlsFor(r){
  const editions={latest:'最新资料',base:'原始归档 · '+r.base};
  for(const day of r.editions.slice().reverse())editions[day]='截至 '+day+' 补录';
  return sel('edition','资料版本',editions,r.edition);
}
function actualCSV(r){
  const rows=[['资料版本','地区','统计期','单月电量（亿千瓦时）','累计电量（亿千瓦时）','累计差分减单月','单月口径','资料日期','来源']];
  for(const id of ids)for(const q of r.areas[id].data){
    rows.push([nameOf(r),names[id],q.ym,q.actual,q.ytd,q.gap,pair(q.ym)?'1—2月合计':q.residual?'全年减前11月':'单月',q.published||'',q.origin]);
  }
  return R.encode(rows);
}
function inputs(r){
  const tips=source.industry.regions.map(q=>q.name+' '+q.product+'（'+q.unit+'）').join('、');
  const fields=source.sector.groups.map(q=>'<p>'+names[q.id]+'　'+q.names.join(' / ')+'</p>').join('');
  const pending=session.preview?.kind==='monthly'?session.preview:null;
  return wrap('补录月度数据',controls(btn('template','下载下一期模板','rr-main')+'<a href="#data/updates">统一数据更新中心 →</a>'+
    '<label class="rr-file">选择 CSV 文件<input type="file" data-rfile accept=".csv,text/csv"></label>'+
    (session.local.length?btn('save','导出本次补录')+btn('clear','清除本地补录'):'')+btn('actual','导出当前底表'))+
    notice('用电、分项、工业和气温可分批补录，未填的模板行会跳过。单位为亿千瓦时。请填写资料日期和来源，选好文件后先核对再应用。')+
    '<div data-rstatus role="status"></div>'+
    (session.preview?.kind==='reference'?notice('有待核对的参考指标，请先到 <a href="#data/updates">统一数据更新中心</a> 应用或取消。'):'')+
    (pending?'<div class="rr-review"><b>待核对 · '+pending.items.length+' 条</b>'+table(['类别','地区','统计期','数值或分项','资料日期','来源'],pending.items.slice(0,15).map(z=>[z.kind,names[z.id]+(z.site?' · '+z.site:''),z.ym,z.fields.slice(3,11).filter(Boolean).join(' / '),z.published,z.origin]))+
       notice((pending.items.length>15?'预览前 15 条。':'')+'应用后　'+masterText(pending.reg)+'。本次变动中有 '+pending.gaps+' 条单月与累计差分需核对。')+controls(btn('apply','应用到七个专题','rr-main')+btn('cancel','放弃此批'))+'</div>':'')+
    fold('填写规则、产品单位与分项顺序',
    '<p>保留模板表头并另存为 UTF-8 CSV。统计期用 YYYY-MM，资料日期用 YYYY-MM-DD。可复制模板行连续补多期，不能跳过中间的用电统计期。补录的同项修订需使用更晚的资料日期。资料版本仅筛选归档后的补录批次，不改变原始归档。</p>'+
    '<p><b>用电</b>　1—2 月用 02 期，只填累计。3—12 月填单月和累计。全国 12 月单月可留空，按全年减去前 11 月复算并标记。分省不以累计差分补单月。</p>'+
    '<p><b>工业</b>　3—12 月按月填，增加值同比填百分数，如 5.5。产品产量与原表单位一致。'+tips+'。</p>'+
    '<p><b>气温</b>　按完整自然月填写 24℃ 制冷度日和 18℃ 采暖度日，全国沿用十城加权。气温逐月录入，含 1 月和 2 月。</p>'+
    '<p><b>分项</b>　按以下顺序用竖线 | 分隔，每项单位为亿千瓦时，02 期填两月合计。分项可晚于总量补齐。</p>'+fields)+
    '<p class="rr-fine">文件仅在本标签页的内存中计算。导入后联网问答关闭，刷新即清空。需要下次继续时，先导出本次补录，重新打开后再导入。导出的文件含本地资料，请妥善保存。</p>');
}
function logSummary(r,scope){
  if(!session.forecasts.length||!root.ForecastLog)return '';
  const J=root.ForecastLog,events=allRows(),targets=scope?[scope]:J.ids;
  const all=targets.flatMap(id=>J.assess(session.forecasts,r,events,id,'latest'));
  const matched=all.filter(q=>q.actual!==null);
  const revised=matched.filter(q=>Number.isFinite(q.revision)&&Math.abs(q.revision)>1e-6);
  const latest=matched.slice().sort((a,b)=>b.ym.localeCompare(a.ym)||b.created.localeCompare(a.created))[0];
  const route=scope||latest?.id||'sum';
  const periods=new Set(matched.map(v=>v.id+v.ym)).size;
  const changes=new Set(revised.map(v=>v.id+v.ym)).size;
  return '<div class="rr-home fl-progress"><b>预测台账 · '+session.forecasts.length+' 版</b>'+
    '<span>'+(scope?title(scope)+' ':'')+(periods?'已有 '+periods+' 个地区与统计期组合匹配实绩'+(changes?'，其中 '+changes+' 个实绩有修订':''):'尚无可匹配实绩')+'</span>'+
    link('tracking/'+route,'查看留档与偏差')+'</div>';
}
function hub(r){
  const rows=F.review(r),latest=r.areas.cn.asOf;
  const old=r.warnings.slice().sort((a,b)=>Math.abs(b.gap)-Math.abs(a.gap));
  const status=arr=>arr===null?'未覆盖':arr.length?arr[0]+' 起缺 '+arr.length+' 期':'已齐';
  const data=rows.map(({id,t,latest:q,prior,need,industry,climateReady})=>[names[id],label(t),fmt(q.actual),fmt(q.ytd),pct(rate(q.ytd,prior?.ytd)),status(need),status(industry),climateReady?'已齐':'待补']);
  const future=F.totals(r),cn=F.totals(r,'cn',0,opts.national);
  return cards([['全国 · '+latest,fmt(cn.ytd),'累计用电量 · 亿千瓦时'],['五省区 · '+r.common,fmt(future.ytd),'同期加总 · 未另计西电东送线损'],['分省进度',r.waiting.length?'待补 '+r.waiting.length+' 地':'五地同月',r.waiting.length?r.waiting.map(k=>names[k]).join('、'):'全国按独立资料期更新']])+
    (logSummary(r)||controls(link('tracking','查看留档预测与实绩偏差')))+inputs(r)+wrap('各地最新资料',table(['地区','截至','单月','累计','累计同比','分项','工业','代表站'],data)+
    notice('累计同比按当前底表同期电量复算，可能与公布增速存在差异。代表站按当期完整冷暖数据判断，城市明细见多城市气温页。')+
    controls(Object.keys(pages).map(k=>link(k)).join('')))+
    wrap('来源与差异核对',fold('单月与累计差分 · '+old.length+' 条待核',notice('按差额绝对值从大到小排列，筛查阈值为 0.01 亿千瓦时。保留单列值与累计原值，不相互替换。')+
      table(['地区','月份','单月原值','累计差分','差分减原值','来源'],old.map(x=>[names[x.id],x.ym,fmt(x.actual,4),fmt(x.actual+x.gap,4),fmt(x.gap,4),x.origin])),true)+
      fold('海南两套来源与经营区统计范围',
        '<p>2026 年 10 月，海南同组月表 S5108121 以 45.9574 为上年基数，当月 51.1122，同比增长 11.22%。经营区对比页的地方序列 M6310014 以上年 46.00 和当月 51.11 复算，同比增长 11.11%。两条序列独立保留。七个专题的滚动总量统一采用同组月表。</p>'+
        '<p>经营区公布的 2026 年前十个月增速 6.8%，与分省加总的 6.90% 分列，差异原因仍待核。<a href="#econ/south">查看经营区公布数据 →</a></p>')+
      fold('当前版本补录明细 · '+r.chosen.length+' 条',table(['类别','地区','资料期','资料日期','来源'],r.chosen.map(q=>[q.kind,names[q.id]+q.site,q.ym,q.published,q.origin]))));
}
function plan(r,k){
  return S.calculate(r,opts,k==='national'?'cn':opts.region);
}
function plot(p){
  const rows=p.rows;
  const W=960,H=224,left=85,dx=(W-left-32)/(rows.length-1);
  const items=rows.flatMap(q=>[q.value,q.base].map(v=>v/(pair(q.ym)?2:1)));
  const min=Math.min(...items)*.96,max=Math.max(...items)*1.04;
  const X=i=>left+dx*i,Y=v=>12+(max-v)/(max-min)*(H-58);
  const path=(key,c,dash)=>'<polyline points="'+rows.map((q,i)=>X(i)+','+Y(q[key]/(pair(q.ym)?2:1))).join(' ')+'" fill="none" stroke="'+c+'" stroke-width="3" '+dash+'/>'+rows.map((q,i)=>
    '<circle cx="'+X(i)+'" cy="'+Y(q[key]/(pair(q.ym)?2:1))+'" r="4" fill="'+c+'"><title>'+label(q.ym)+'　'+(key==='value'?'预测':'同期')+fmt(q[key])+(pair(q.ym)?'（合计）':'')+'</title></circle>').join('');
  return '<figure class="rr-plot"><figcaption>逐期用电量　<span>━ 预测值</span>　┄ 同期基数　·　亿千瓦时</figcaption><div class="rr-scroll" tabindex="0"><svg viewBox="0 0 960 224" role="img" aria-label="逐期预测与上年同期对比，详细数值见下表" xmlns="http://www.w3.org/2000/svg">'+
    Array.from({length:5},(_,i)=>{const v=min+(max-min)*i/4;return '<path d="M'+left+' '+Y(v)+'H945" stroke="#dde7e8"/><text x="76" y="'+(Y(v)+5)+'" text-anchor="end">'+fmt(v,0)+'</text>'}).join('')+
    path('base','#8b9faf','stroke-dasharray="6 4"')+path('value','#006963','')+
    rows.map((q,i)=>'<text x="'+X(i)+'" y="203" text-anchor="middle">'+(pair(q.ym)?'1–2':q.ym.slice(-2))+'</text>').join('')+
    '</svg></div><small>图中 1—2 月按月均值显示，底表保留两月合计。曲线起于 '+label(rows[0].ym)+'，止于 '+label(rows.at(-1).ym)+'。</small></figure>';
}
function history(r,id){
  const points=F.playback(source,allRows(),session.edition,id);
  if(!points.length)return notice('补齐下一期用电后，可核对本期默认预测与下一期首次补录实绩的偏差。');
  return wrap('补录后的逐期核对',notice('以前一批用电资料为起点回放默认方法，按首次录入该期的资料日期比对，不叠加手动调整。未留存当时预测记录的回放不计入事前预测成绩。')+
    table(['前批截至','检验期','资料日期','默认推算','首次实绩','推算减实绩'],points.map(x=>[x.asOf,label(x.ym),x.date,fmt(x.value),fmt(x.actual),fmt(x.diff)])));
}
function liveSummary(){
  if(!source||!publicRows)return '';
  const r=current();
  if(!session.forecasts.length&&!r.chosen.length&&!UI().isLinked()&&book.list().length===1&&!UI().dirty())return '';
  const z=S.calculate(r,opts,'sum'),n=S.calculate(r,opts,'cn');
  return '<div class="rr-home"><b>滚动测算 · '+(session.local.length?'本地补录':'公开资料')+'</b>'+
    '<a href="#load/scenarios">'+esc(book.title)+(UI().dirty()?'（有未保存的更改）':'')+' · '+(year(z.asOf)+1)+' 年五省区 '+fmt(z.future)+' 亿千瓦时</a>'+
    '<a href="#load/national">全国截至 '+n.asOf+'　累计 '+fmt(n.ytd)+' 亿千瓦时</a>'+
    '<a href="#load/monthly">五省区截至 '+z.asOf+'　累计 '+fmt(z.ytd)+' 亿千瓦时</a>'+
    '<a href="#load/tracking">预测台账 · '+session.forecasts.length+' 版 →</a><a href="#load/updates">查看本期资料 →</a></div>';
}
function forecast(r,k){
  const p=plan(r,k),cn=k==='national',y=year(p.asOf);
  const adjustment=cn?sel('national','全国方法',{...methods,normal:'前期与预测期气温修正'},opts.national):
    sel('region','地区',{sum:'五省区合计',...Object.fromEntries(provinces.map(id=>[id,names[id]]))},opts.region)+
    sel('method','预测方法',methods,opts.method)+num('shift','调整（百分点）',opts.shift,-10,10,.1);
  const only=p.list.map(v=>[v.name,fmt(v.ytd),pct(100*(v.growth-1)),fmt(v.current),pct(rate(v.current,v.prior)),fmt(v.current-v.prior),fmt(v.future),pct(rate(v.future,v.current)),fmt(v.future-v.current)]);
  if(p.list.length>1)only.push(['五省区合计',fmt(p.ytd),'—',fmt(p.current),pct(rate(p.current,p.prior)),fmt(p.current-p.prior),fmt(p.future),pct(rate(p.future,p.current)),fmt(p.future-p.current)]);
  const time=p.list[0].sample.map(q=>q.ym).join('、');
  const hasLoss=opts.loss0!==''&&opts.loss1!=='',loss0=p.current+Number(opts.loss0),loss1=p.future+Number(opts.loss1);
  return controls(adjustment+(cn?num('cnShift','全国调整（百分点）',opts.cnShift,-10,10,.1):'')+link('tracking/'+p.id,'预测留档与实绩核对')+btn('reviewCSV','导出分月预测与模型核对','rr-main')+btn('export','导出原统计期预测')+btn('reset','重置增速和方法'))+
    cards([[title(p.id)+' · '+p.asOf,fmt(p.ytd),'累计实绩 · 亿千瓦时'],[y+' 年'+(p.asOf.endsWith('-12')?'全年实绩':'预计'),fmt(p.current),'同比 '+pct(rate(p.current,p.prior))],[(y+1)+' 年预计',fmt(p.future),'同比 '+pct(rate(p.future,p.current))]])+
    UI().breakdown(p,opts)+logSummary(r,p.id)+
    (p.missing.length?notice(p.missing.join('。')+'。','attention'):'')+
    wrap('年度对比',table(['地区','当年累计','首期趋势',y+' 年','同比','增量',y+1+' 年','同比','增量'],only)+
      notice('近六个可比单月为 '+time+'。1—2 月合并推算，递推月份以上年预测值为基数，不再重复修正气温。'+
        (cn?'全国按照全国月表独立计算。':'五省区合计取共同资料期，未另计线损。分省可查看各省最新期。滚动页的增速调整将同步传到项目测算。'))+
      (p.id==='sum'?fold('单列未计入分省电量的西电东送线损',controls(num('loss0',y+' 年',opts.loss0,0,99999,.01)+num('loss1',(y+1)+' 年',opts.loss1,0,99999,.01))+
      '<p>含线损合计　'+y+' 年 '+(opts.loss0===''?'待填':fmt(loss0))+'　'+(y+1)+' 年 '+(opts.loss1===''?'待填':fmt(loss1))+'　同比 '+(hasLoss?pct(rate(loss1,loss0)):'待填')+'。含线损电量另列，逐月按天数估算，分省预测不变。</p>',hasLoss||opts.loss0!==''||opts.loss1!==''):'')+
      controls(cn?link('sector')+link('monthly')+link('risk','五省区迎峰风险'):link('risk/'+p.id,'迎峰风险推演')+link('projects')+link('cities')+link('national')))+
    review.render(r,p,opts,{wrap,notice,table,fold,fmt,pct,controls,btn,num,link})+
    fold('按原统计期查看电量构成 · 亿千瓦时',plot(p)+table(['统计期','同期基数','趋势值','天气与日历','项目净修正','新增负荷','预测值','基数说明'],p.rows.map(z=>[label(z.ym),fmt(z.base),fmt(z.trend),fmt(z.weather),fmt(z.project,4),fmt(z.added),fmt(z.value),z.source])))+history(r,p.id);
}
function exportsFor(r,k){
  const p=plan(r,k);
  const data=[['版本','地区','用电截至','模型','调整百分点','预测期','同期基数','趋势值','气温日历调整','项目净修正','新增负荷','预测值（亿千瓦时）','口径','备注','研究方案','夏季制冷度日增量','冬季采暖度日增量','项目设置']];
  for(const a of [...p.list,...(p.id==='sum'?[{...p,method:opts.method,extra:opts.shift}]:[])]){
    const prefix=[nameOf(r),title(a.id),a.asOf,a.id==='cn'&&a.method==='normal'?'前期与预测期气温修正':methods[a.method],a.extra];
    for(const z of a.rows)data.push([...prefix,label(z.ym),z.base,z.trend,z.weather,z.project,z.added,z.value,z.source,p.missing.join('。')]);
    for(const i of [0,1]){
      const v=i?a.future:a.current;
      data.push([...prefix,(year(p.asOf)+i)+' 年','','','','','',v,a.id==='sum'?'五省区加总，未另计线损':'年度合计','']);
      const loss=i?opts.loss1:opts.loss0;
      if(a.id==='sum'&&loss!=='')data.push([...prefix,(year(p.asOf)+i)+' 年','','','','','',v+Number(loss),'含额外线损',loss]);
    }
  }
  for(const v of data.slice(1))v.push(book.title,opts.summer,opts.winter,k==='national'?'全国不计项目':(opts.includeProjects?('统一计划利用水平 '+opts.util+'%，推迟 '+opts.delay+' 个月'):'不计统一计划')+(opts.projectRevisions?'，另见单项修正明细':''));
  if(k!=='national'&&opts.projectRevisions){
    data.push([],['单项修正','地区','项目','月份','本次项目电量或减量（万千瓦时）','已包含','实际净修正','披露日','来源','采纳依据']);
    for(const e of root.ProjectRevisions.active(r,opts)){
      if(p.id!=='sum'&&e.region!==p.id)continue;
      for(const x of root.ProjectRevisions.lines(e,opts.includeProjects?p.plans:[])){
        if(x.month>p.asOf&&x.month<=p.rows.at(-1).ym)data.push([e.id,names[e.region],e.name,x.month,x.new,x.embedded,x.net,e.published,e.url,e.reason]);
      }
    }
  }
  return R.encode(data.map(line=>line.map(v=>typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v)));
}
function sector(r){
  const id=opts.sector,a=r.areas[id],z=F.sectors(r,id,root.SectorCore);
  const menu=controls(sel('sector','地区',{cn:'全国',gx:'广西',hn:'海南'},id)+link('updates','补充分项'));
  if(z.need.length)return menu+notice(names[id]+' 用电总量已至 '+a.asOf+'。分项还缺 '+z.need.join('、')+'，暂不推算分项。','attention');
  const selected=S.calculate(r,opts,id),g=review.parts(r,selected)[0];
  return menu+wrap(names[id]+' · 当前研究方案',notice(esc(book.title)+'，采用'+methods[selected.list[0].method]+'。额外净增量单列，其余按分项占比校准。缺少完整可比分项时留空。')+
    table(g.header,g.rows.map(row=>row.map(v=>typeof v==='string'?v:fmt(v))))+
    controls(link(id==='cn'?'national':'monthly','回到月度预测')))+wrap(names[id]+' · 默认方法分项预测',notice('资料截至 '+a.asOf+'。各分项按近六个可比单月的合计同比外推，再按同一期默认总量等比例校准，不叠加手动调幅。单位为亿千瓦时。')+
    table(['统计期','合计',...z.names],z.forecasts.map(x=>[label(x.ym)+(x.proxy?' *':''),fmt(x.total),...x.values.map(v=>fmt(v))]))+
    (z.forecasts.some(x=>x.proxy)?notice('* 原表只有 2 月单月分项，用上一年 2 月与前一年度 12 月的合计结构作参照，不能当作分月实绩。'):''));
}
function industry(r){
  const ss=provinces.map(id=>F.industrial(r,id,root.IndustryCore));
  return wrap('工业资料与下一可比单月预测',table(['地区','用电截至','工业截至','目标月','原模型','融合预测','指标状态'],ss.map(z=>{
    const v=z.estimate;
    return [names[z.id],r.areas[z.id].asOf,z.end,v?.ym||'—',fmt(v?.normal),fmt(v?.fusion),v?'已齐':'缺 '+z.need.join('、')];
  }))+notice('沿用历史回归和滞后一期的工业指标，只用当期以前的实绩训练。1—2 月没有可比单月时跳至 3 月。预测结果单位为亿千瓦时，此表单独检验原工业模型。滚动组合另按截至当期的工业资料估计修正。')+
  controls(link('monthly')+link('updates','补录工业指标')));
}
function climate(r){
  return UI().climate(r,opts)+wrap('最近一期用电同比增量 · 亿千瓦时',table(['地区','资料期','当期电量','同比增量','制冷影响','采暖影响','其他变化'],ids.map(id=>{
    const t=r.areas[id].asOf,v=F.climate(r,id,t);
    return v?[names[id],label(t),fmt(v.now),fmt(v.change),fmt(v.cool),fmt(v.heat),fmt(v.rest)]:[names[id],label(t),fmt(volume(r.areas[id].map.get(t))),'待补气温','—','—','—'];
  }))+notice('按上年同期电量乘以冷暖度日变化和归档敏感系数作单因素估计，1—2 月取两月度日差的均值。其他变化含基础趋势、日历和未解释因素。未单独识别因果关系。')+
  controls(link('cities')+link('updates','核对气温资料')));
}
function cities(r){
  const missing=[],rows=[];
  for(const id of provinces){
    const t=r.areas[id].asOf,base=F.predict(r,id),q=F.city(r,id,t,opts.city,root.CitiesCore);
    const gaps=[...q.missing,...q.fc.missing];
    if(gaps.length)missing.push(names[id]+'　'+gaps.slice(0,6).join('、')+(gaps.length>6?' 等共 '+gaps.length+' 项':''));
    rows.push([names[id],t,year(t)+1,fmt(base.future),gaps.length?'待补':fmt(q.fc.future),gaps.length?'—':fmt(q.fc.future-base.future)]);
  }
  return controls(sel('city','多城方法',{equal:'等权',people:'人口加权'},opts.city)+link('updates','补充城市气温'))+
    wrap('多城气温对次年用电预测的影响',table(['省区','用电截至','预测年','省会单点','多城预测','差额'],rows)+
    notice('按原专题城市和系数计算，电量单位为亿千瓦时。最新月份缺站时暂停该省的多城结果，不以其他城市代替。')+
    missing.map(s=>notice(esc(s),'attention')).join(''));
}
function projects(r){
  return UI().projects(r,opts);
}
const renderers={updates:hub,monthly:forecast,national:forecast,climate,cities,projects,sector,industry};
function mast(host,r,k,archive){
  const h=host.closest?.('.page-section')?.querySelector?.('.pg-mast');
  if(!h)return;
  const box=h.querySelector('.pg-facts');
  if(box)box.innerHTML=[['全国',r.areas.cn.asOf],['五省区',r.common],['资料版本',nameOf(r)]].map(([label,x])=>'<div><dt>'+label+'</dt><dd style="font-size:1.12rem">'+esc(x)+'</dd></div>').join('');
  const lead=h.querySelector('.pg-lead');
  if(lead){
    if(!lead.dataset.original)lead.dataset.original=lead.textContent;
    lead.textContent=archive?'回看 '+r.base+' 研究专题的原始底表、模型设置和各项历史检验。':lead.dataset.original;
  }
}
async function mount(host,k,legacy){
  host.innerHTML='<p class="b1-loading" role="status">核对月度资料…</p>';
  try{
    await initialise();
    if(!host.isConnected)return;
    let r=current(),archive=false;
    const draw=()=>{
      if(!host.isConnected)return;
      r=current();
      if(opts.lossYear!==null&&opts.lossYear!==year(r.common))
        Object.assign(opts,{lossYear:null,loss0:'',loss1:''});
      const banner='<div class="rr-tabs">'+(k==='updates'?controlsFor(r):
        btn('current','滚动测算',archive?'':'rr-main')+btn('archive','完整专题与回测 · '+r.base,archive?'rr-main':'')+link('updates','更新与核对'))+
        '<span>'+(archive?'当前为归档复盘':masterText(r))+(session.local.length?'　·　本地补录 '+session.local.length+' 条':'')+'</span></div>';
      const panel=archive?notice('以下为 '+r.base+' 固定研究版本。补录和滚动调整仅在“滚动测算”中生效，历史回测数据与专题参数保持不变。'):
        (k==='monthly'?UI().projectTrace(r,opts,opts.region):'')+renderers[k](r,k)+ (k==='updates'?'':notice('按当前资料重算，温度敏感系数沿用 '+r.base+' 归档。调整仅在本标签有效。历史曲线、详细方法和原专题导出可在“完整专题与回测”中查看。'));
      const opened=new Set(Array.from(host.querySelectorAll?.('.rr details[open] > summary')||[],n=>n.textContent));
      host.innerHTML='<div class="rr">'+(archive?'':UI().bar(k))+banner+'<div data-rerror role="alert"></div>'+panel+'</div>'+(archive?'<div data-rarchive></div>':'');
      for(const s of host.querySelectorAll?.('.rr details > summary')||[])if(opened.has(s.textContent))s.parentNode.open=true;
      mast(host,r,k,archive);
      UI().refresh();
      if(archive)legacy(host.querySelector('[data-rarchive]'));
      const wrap=host.querySelector('.rr');
      if(!wrap)return;
      if(!archive)UI().bind(wrap,draw);
      const afterNumber=UI().numericUpdate(wrap,draw);
      const error=e=>{const el=wrap.querySelector('[data-rerror]');if(el)el.textContent=e.message||String(e)};
      wrap.onclick=e=>{
        const a=e.target.closest('[data-ra]')?.dataset.ra;
        if(!a)return;
        try{
          if(a==='template')return download(ledgerCSV('template'),'月度资料补录模板');
          if(a==='actual')return download(actualCSV(r),'用电底表_'+r.last);
          if(a==='save')return download(ledgerCSV('monthly'),'本地月度补录');
          if(a==='reviewCSV'){
            const p=plan(r,k);
            return download(review.exportCSV(r,p,opts,book.title,nameOf(r)),'分月预测与模型核对_'+title(p.id)+'_'+p.asOf);
          }
          if(a==='changeMethod'){
            const key=k==='national'?'national':'method';
            opts[key]=opts[key]==='blend'?'normal':'blend';
          }
          if(a==='spring'){
            if(opts.festival)delete opts.festival;else opts.festival=true;
          }
          if(a==='clearLoads'&&opts.loads){
            delete opts.loads[plan(r,k).id];
            if(!Object.keys(opts.loads).length)delete opts.loads;
          }
          if(/^weather[0-4]$/.test(a)){
            const [,summer,winter]=review.regimes[Number(a.slice(-1))];
            Object.assign(opts,{summer,winter});
          }
          if(['changeMethod','spring','clearLoads','reset'].includes(a)||a.startsWith('weather')){
            UI().linkPower();UI().invalidateLong();
          }
          if(a==='export')return download(exportsFor(r,k),'滚动预测_'+title(plan(r,k).id)+'_'+plan(r,k).asOf);
          if(a==='clear'&&!root.confirm('清除本标签页中的本地月度补录？公开资料与参考指标将保留。'))return;
          if(['apply','cancel','clear'].includes(a))updateLedger(a);
          if(a==='reset'){
            if(k==='national')Object.assign(opts,{national:'normal',cnShift:0});
            else Object.assign(opts,{method:'normal',shift:0,lossYear:null,loss0:'',loss1:''});
          }

          if(a==='current'||a==='archive'){archive=a==='archive'}
          draw();
        }catch(err){error(err)}
      };
      wrap.onchange=async e=>{
        const field=e.target,key=field.dataset.rfield;
        try{
          if(field.matches('[data-rfile]')){
            const file=field.files[0];if(!file)return;
            if(file.size>3000000)throw Error('请选择小于 3 MB 的 CSV 文件');
            const text=await file.text();
            if(!wrap.isConnected)return;
            stageFile(text);draw();return;
          }
          if(!key||!wrap.isConnected)return;
          if(key==='edition')updateLedger('edition',field.value);
          else if(field.type==='number'){
            if(!field.validity.valid||field.value===''&&!key.startsWith('loss')){field.value=field.defaultValue;throw Error('请检查字段范围或步长，保留上次有效值。')}
            if(key.startsWith('load_')){
              const p=plan(r,k);
              review.setLoad(opts,p.id,year(p.asOf)+1,key.slice(5),field.valueAsNumber);
              UI().linkPower();UI().invalidateLong();
            }else opts[key]=field.value===''?'':field.valueAsNumber;
            if(key==='loss0'||key==='loss1')opts.lossYear=opts.loss0===''&&opts.loss1===''?null:year(r.common);
          }else opts[key]=field.value;
          if(key==='region'&&opts.region!=='sum')opts.supply=opts.region;
          if(['method','national','shift','cnShift','region','janShare'].includes(key))UI().linkPower();
          if(['method','national','shift','cnShift','edition'].includes(key))UI().invalidateLong();
          if(field.type==='number')afterNumber();else draw();
        }catch(err){if(field.matches('[data-rfile]')||key==='edition'){draw();host.querySelector('[data-rerror]').textContent=err.message+'。未应用本批，原资料保留。'}else error(err)}
      };
    };
    draw();
  }catch(e){
    host.innerHTML='<div class="rr" role="alert">'+esc(e.message)+'。请检查月度资料并刷新。'+(k==='updates'?'':link('updates','资料核对'))+'</div><div data-rarchive></div>';
    if(k!=='updates')legacy(host.querySelector('[data-rarchive]'));
  }
}
// 研究包使用与月度资料页相同的归档和补录记录，不引入第二份可变台账。
function packageContext(){
  return {source,publicRows,local:session.local,forecasts:session.forecasts,deliveries:session.deliveries,observations:session.observations,edition:session.edition,revision:session.revision,pending:!!session.preview};
}
function updateDeliveries(items){
  if(session.preview)throw Error('请先处理统一数据更新中心的待核对补录。');
  if(items===null)session.deliveries=[];
  else{
    if(!items.length)throw Error('没有可采用的送受电记录');
    const checked=root.ExchangeReview.parse(items.map(x=>x.fields),session.deliveries);
    session.deliveries=session.deliveries.concat(checked);
  }
  session.edition='latest';session.revision++;UI().invalidateLong();UI().refresh();
}
function addForecasts(entries){
  if(session.preview)throw Error('请先应用或取消待核对的补录。');
  const next=root.ForecastLog.merge(session.forecasts,entries);
  const count=next.length-session.forecasts.length;
  if(count){
    session.forecasts=next;session.revision++;UI().refresh();
  }
  return count;
}
function restoreSession(snapshot,items){
  if(session.preview)throw Error('有待核对的补录，请先应用或取消。');
  R.load(source,publicRows.concat(items),snapshot.edition);
  const observations=I.parse(snapshot.observations||[]);
  const deliveries=snapshot.deliveries?.length?root.ExchangeReview.parse(snapshot.deliveries):[];
  const forecasts=snapshot.forecasts?.length?root.ForecastLog.protect(snapshot.forecasts.slice()):Object.freeze([]);
  book.restore(snapshot.book);
  session.forecasts=forecasts;
  session.observations=observations;session.deliveries=deliveries;
  session.local=items.slice();session.edition=snapshot.edition;session.revision++;
}
root.LabRolling={mount,liveSummary,initialise,book,current,nameOf,logSummary,packageContext,updateDeliveries,addForecasts,restoreSession,stageFile,updateLedger,ledgerCSV,preview:()=>session.preview};
})(globalThis);
