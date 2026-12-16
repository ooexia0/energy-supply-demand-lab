/* 第 41—43 轮。只读本地快照、同源政策正文及公开统计表。 */
(function(root,factory){
  const api=factory(root);
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.LabStageResources=api;
})(typeof window==='undefined'?globalThis:window,function(root){
'use strict';
const finite=Number.isFinite,esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=(v,n=2)=>finite(v)?v.toLocaleString('zh-CN',{maximumFractionDigits:n}):'—';
const signed=(v,n=2)=>finite(v)?(v>0?'+':'')+num(v,n):'—';
const pct=(v,b)=>finite(v)&&finite(b)&&b>0?(v/b-1)*100:null;
const percent=v=>finite(v)?signed(v)+'%':'—';
const line=(v,b)=>finite(v)&&finite(b)?v-b:null;
const safeLink=url=>typeof url==='string'&&/^https?:\/\/[a-z0-9.-]+(?::\d+)?(?:[/?#][^\s<>"'\\]*)?$/i.test(url)?url:'';
const external=(url,label)=>safeLink(url)?'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+'</a>':esc(label);
const section=(label,html)=>'<section class="lr-section"><h3>'+esc(label)+'</h3>'+html+'</section>';
const note=(s,warn=false)=>'<p class="'+(warn?'lr-alert':'lr-note')+'">'+esc(s)+'</p>';
const actions=s=>'<div class="lr-actions">'+s+'</div>';
const controls=s=>'<div class="lr-controls">'+s+'</div>';
const button=(key,label,primary=false)=>'<button type="button" data-sr-act="'+esc(key)+'"'+(primary?' class="lr-primary"':'')+'>'+esc(label)+'</button>';
const select=(name,label,options,value)=>'<label>'+esc(label)+'<select data-sr="'+esc(name)+'">'+Object.entries(options).map(([k,v])=>
  '<option value="'+esc(k)+'"'+(String(value)===k?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
const cards=rows=>'<div class="lr-cards">'+rows.map(([k,v,u])=>'<div><small>'+esc(k)+'</small><strong>'+esc(v)+'</strong><span>'+esc(u)+'</span></div>').join('')+'</div>';
// rows 仅接收固定控件和已转义的单元格。
function table(head,rows,cls=''){
  return '<div class="lr-scroll sr-scroll '+cls+'"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
const choose=(list,k,alt)=>Object.hasOwn(list,String(k))?String(k):alt;
const download=(ctx,file,rows)=>ctx.csv(file,rows.map(row=>row.map(v=>v==null?'':typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v)));
function panel(body){return '<div class="sr-stage">'+style+body+'</div>'}
const style='<style>'+
'.sr-stage{min-width:0;overflow-wrap:anywhere}.sr-stage .sr-scroll{max-height:480px;overflow:auto}.sr-stage .sr-scroll th{position:sticky;top:0;z-index:1;background:#edf4f6;color:#1f4857}.sr-stage .sr-scroll table{font-variant-numeric:tabular-nums}.sr-stage .sr-scroll td{vertical-align:top}.sr-stage .sr-scroll button{height:auto;white-space:normal;line-height:1.5;text-align:left}.sr-stage .sr-list td:nth-child(2){white-space:normal;min-width:180px;max-width:440px}.sr-stage .sr-compare td{min-width:160px;max-width:460px;white-space:normal;line-height:1.65}.sr-stage .sr-compare td:first-child{min-width:82px;width:10%}.sr-stage .sr-compare{max-height:660px}.sr-stage .sr-reading{max-height:410px;overflow:auto;padding:0 14px;color:#214453;line-height:1.85}.sr-stage mark{background:#ffe5ae;color:#4a330d}.sr-stage .lr-controls label{min-width:0;max-width:100%}.sr-stage .lr-controls select{max-width:min(360px,100%)}.sr-stage .sr-key{font-weight:650;color:#105951}.sr-stage .sr-chart{width:100%;max-height:250px;display:block}.sr-stage .sr-chart text{font-size:12px;fill:#486575}.sr-stage .sr-map-grid{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(250px,.85fr);gap:15px}.sr-stage figure{margin:0}.sr-stage .sr-map{position:relative;isolation:isolate;border:1px solid #d0e1e7;border-radius:12px;background:#f4f9fb;padding:10px}.sr-stage .sr-map svg{display:block;width:100%}.sr-stage .sr-map path[data-sr-code]{cursor:pointer}.sr-stage .sr-map path[data-sr-code]:is(:hover,:focus-visible){stroke:#102e34;stroke-width:2;outline:none}.sr-stage .sr-map text{font-size:8px;pointer-events:none;fill:#102a35;stroke:white;stroke-width:2px;paint-order:stroke;font-weight:600}.sr-stage .sr-inset{position:absolute;bottom:3%;right:2%;width:16%;background:white;border:1px solid #9eb8c3;padding:2px;text-align:center;font-size:11px}.sr-stage .sr-scale{display:flex;flex-wrap:wrap;gap:5px 12px;color:#304b58;font-size:12px;padding:9px 0}.sr-stage .sr-scale i{display:inline-block;margin-right:4px;width:12px;height:12px;border:1px solid #c9dbe0;vertical-align:middle}.sr-stage .sr-signal{padding:8px 13px;border-left:3px solid #208074;background:#f1f7f6;line-height:1.7;color:#113b4b}.sr-stage .sr-summary{padding:5px 12px;background:#eff6f7;border-radius:8px}.sr-stage .sr-top{scroll-margin-top:120px}'+
'@media(max-width:820px){.sr-stage .sr-map-grid{grid-template-columns:1fr}.sr-stage .lr-controls select{max-width:100%}.sr-stage .sr-map text{font-size:9px}.sr-stage .sr-inset{font-size:9px}.sr-stage .sr-chart text{font-size:16px}}'+
'@media print{.sr-stage .sr-scroll,.sr-stage .sr-reading{max-height:none;overflow:visible}.sr-stage .sr-controls{display:none}}</style>';
const kinds={supply:'生产与供应',imports:'进口',stock:'库存与日耗',transport:'运输',price:'价格'};
const fuels=['煤炭','石油','天然气','水能'],south=['广东','广西','云南','贵州','海南'];
const extras={
  '煤炭':{imports:['S0173743'],stock:['V8733006','Z1035411','F1277979','H6006939','R2382712','L9611498','S5103725','S5134683'],
    transport:['S5125196','S5104482','S5104483'],price:['S5134474'],supply:['S0029475','S0029482','S0029447']},
  '天然气':{imports:['S5118589','S0071174','S0270495'],price:['S0117127','S5122457','U1604698'],supply:['S0076055','S0076057']},
  '石油':{imports:['S0027235']}
};
function seriesCsv(txt,meta){
  const lines=txt.replace(/^\uFEFF/,'').trim().split(/\r?\n/).slice(1),values=[];
  for(const row of lines){
    if(!row.trim())continue;
    const cells=row.split(',').map(s=>s.trim().replace(/^"(.*)"$/,'$1'));
    const [period,v,unit,code]=cells;
    if(!validDay(period)||unit!==meta.unit||code!==meta.code||!v||!finite(Number(v))||period<=(values.at(-1)?.date||''))throw Error('指标的日期、单位或数值不符');
    values.push({date:period,period:period.slice(0,meta.frequency==='月'?7:meta.frequency==='年'?4:10),value:Number(v)});
  }
  if(!values.length||values.length!==meta.count||values[0].date!==meta.start||values.at(-1).date!==meta.end)throw Error('统计期或记录数不符');
  return values;
}
function validDay(s){
  if(!/^\d{4}-\d\d-\d\d$/.test(s))return false;
  const d=new Date(s+'T00:00:00Z');
  return finite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
const monthEnd=(period)=>period.length===4?period+'-12-31':period.length===7?period+'-'+new Date(Date.UTC(+period.slice(0,4),+period.slice(5),0)).getUTCDate():period;
function observe(series,cut){
  const points=series.points.filter(p=>finite(p.value)&&monthEnd(p.period)<=cut).slice().sort((a,b)=>a.period.localeCompare(b.period));
  const last=points.at(-1),prev=points.at(-2);
  const prior=last&&points.find(x=>x.period===String(+last.period.slice(0,4)-1)+last.period.slice(4));
  return {series,points,last,prev,prior,change:line(last?.value,prev?.value),rate:pct(last?.value,prev?.value),yoy:pct(last?.value,prior?.value)};
}
function augment(meta,commodity,kind,points){
  const name=meta.name.replaceAll(':',' · '),region=south.find(id=>name.includes(id))||
    (/广州|潮汕|珠海|粤东/.test(name)&&!name.includes('秦皇岛')?'广东':name.includes('南方电厂')?'南方电厂':'中国');
  return {id:meta.code,region,commodity,name,kind,unit:meta.unit,frequency:meta.frequency+'度',points,sourceName:meta.source,
    sourceUrl:'',basis:meta.note||'沿用本地指标表统计范围和日期，按原单位列示。',lab:true,
    warning:/新闻整理|未单列/.test(meta.source)?'原始发布机构待核实，仅供查阅。':''};
}
async function supplement(ctx,commodity,catalog){
  const todo=Object.entries(extras[commodity]||{}).flatMap(([k,ids])=>ids.map(id=>[k,id]));
  const rows=[],unavailable=[];
  for(let i=0;i<todo.length;i+=4){
    const portion=await Promise.all(todo.slice(i,i+4).map(async ([kind,id])=>{
      const meta=catalog?.series?.find(s=>s.code===id);
      if(!meta)return {error:id+' 目录未载入'};
      try{
        const points=seriesCsv(await ctx.read('assets/lab-series/points/'+id+'.csv'),meta);
        return {row:augment(meta,commodity,kind,points)};
      }catch{return {error:meta.name+'（'+id+'）未载入或口径不符'}}
    }));
    for(const unit of portion)if(unit.row)rows.push(unit.row);else unavailable.push(unit.error);
  }
  return {rows,unavailable};
}
function chart(points,unit,frequency){
  if(points.length<2)return note('可用观测不足两期，暂不绘制趋势。');
  const pts=points.slice(-60),times=pts.map(p=>Date.parse(monthEnd(p.period)+'T00:00:00Z'));
  const vals=pts.map(p=>p.value),low=Math.min(...vals),high=Math.max(...vals),pad=(high-low||Math.abs(low)||1)*.1;
  const x=i=>80+552*(times[i]-times[0])/(times.at(-1)-times[0]||1);
  const y=v=>18+149*(high+pad-v)/(high-low+2*pad);
  const grid=[low,(low+high)/2,high].filter((v,i,a)=>a.indexOf(v)===i).map(v=>'<path d="M80 '+y(v)+'H632" stroke="#d9e6e9"/><text x="72" y="'+(y(v)+4)+'" text-anchor="end">'+num(v)+'</text>').join('');
  const gap=({'日度':5,'旬度':14,'周度':10,'月度':40,'半年度调整':200,'年度':370}[frequency]||370)*86400000;
  const path=pts.map((p,i)=>(i&&times[i]-times[i-1]<=gap?'L':'M')+x(i)+','+y(p.value)).join('');
  const dots=pts.map((p,i)=>'<circle cx="'+x(i)+'" cy="'+y(p.value)+'" r="3" fill="#136c65"><title>'+esc(p.period+' · '+num(p.value)+' '+unit)+'</title></circle>').join('');
  return '<svg viewBox="0 0 650 202" class="sr-chart" role="img" aria-label="'+esc(pts[0].period+' 至 '+pts.at(-1).period+' 趋势，单位 '+unit)+'">'+grid+
    '<path d="'+path+'" stroke="#178178" stroke-width="2.4" fill="none"/>'+dots+'<text x="80" y="190">'+esc(pts[0].period)+'</text><text x="632" y="190" text-anchor="end">'+esc(pts.at(-1).period)+'</text></svg>';
}

function drawSeries(host,ctx,points,unit,frequency,title,source,detail){
  const el=host.querySelector?.('[data-sr-series-figure]');
  if(!el||!ctx.plots||points.length<2)return;
  const pts=points.slice(-60);
  const maxGap=({'日度':5,'旬度':14,'周度':10,'月度':40,'半年度调整':200,'年度':370}[frequency]||370);
  const card=ctx.plots.lines({axis:'统计期',title,unit,source,
    note:pts[0].period+' 至 '+pts.at(-1).period+'，共 '+pts.length+' 个观测。'+detail,
    time:pts.map(x=>Date.parse(monthEnd(x.period)+'T00:00:00Z')/86400000),maxGap,
    columns:[(frequency||'原序列')+'观测值'],rows:pts.map(x=>[x.period,x.value])});
  if(card)ctx.plots.drawPlot(el,card);
}
const urls=(s,p)=>safeLink(p?.url)||safeLink(p?.sourceUrl)||safeLink(s.sourceUrl);
const when=p=>p?.period||'—';
const sourceLink=(s,p)=>s.lab?'<a href="#series">'+esc(s.sourceName)+'</a>':external(urls(s,p),s.sourceName);
const watchRegions={all:'全部地区',cn:'全国',south:'南方五省区及南方电厂',world:'全球与境外',...Object.fromEntries(south.map(x=>[x,x]))};
function matchScope(s,region){
  if(region==='all')return true;
  if(region==='world')return s.scope==='global';
  if(region==='cn')return s.region==='中国';
  if(region==='south')return south.includes(s.region)||s.region==='南方电厂';
  return s.region===region;
}
function energyTable(available,state){
  return available.filter(s=>s.commodity===state.fuel&&matchScope(s,state.region)&&(state.kind==='all'||s.kind===state.kind))
    .map(s=>observe(s,state.cut));
}
async function energy(host,ctx){
  const db=root.LabIntelData||{},archive=[db.energy,db.provinces].filter(x=>Array.isArray(x?.series)),stock=[];
  const warnings=[];
  for(const item of archive){
    const sources=item.sync?.sources||[];
    for(const source of sources.filter(x=>x.status==='error'))warnings.push(source.name+'，'+source.message);
    for(const s of item.series){
      const status=sources.find(x=>x.id===s.id&&x.status!=='ok');
      stock.push({...s,warning:status?.message||''});
    }
  }
  const catalog=await ctx.json('assets/lab-series/catalog.json').catch(()=>null);
  const date=archive.map(a=>a.asOf).filter(Boolean).sort().at(-1)||arr(catalog?.series).map(x=>x.end).filter(Boolean).sort().at(-1);
  if(!date)throw Error('未能读取量价快照和指标目录。');
  const seed=ctx.get(41)||{},choices=Object.fromEntries(fuels.map(v=>[v,v])),types={all:'全部指标',...kinds};
  const state={fuel:choose(choices,seed.fuel,'煤炭'),kind:choose(types,seed.kind,'all'),region:choose(watchRegions,seed.region,'all'),
    cut:validDay(seed.cut)&&seed.cut<=date?seed.cut:date,code:String(seed.code||'cn-price-coal')};
  const cache=new Map();let current,records=[],view=null;
  const picks={'煤炭':'cn-price-coal','石油':'intl-brent','天然气':'cn-price-lng','水能':'yn-hydro-monthly'};
  async function refresh(){
    const key=state.fuel;
    host.innerHTML=note('正在核对'+key+'供给与价格序列…');
    if(!cache.has(key))cache.set(key,supplement(ctx,key,catalog));
    const data=await cache.get(key);
    if(key===state.fuel&&host.isConnected!==false){current=data;render()}
  }
  function render(){
    records=energyTable(stock.concat(current.rows),state);
    view=records.find(a=>a.series.id===state.code&&a.last)||records.find(a=>a.last)||records[0];
    state.code=view?.series.id||'';
    const valid=records.filter(a=>a.last);
    const form=select('fuel','能源品种',choices,state.fuel)+select('region','范围',watchRegions,state.region)+select('kind','指标类型',types,state.kind)+
      '<label>统计期截止<input type="date" data-sr="cut" max="'+esc(date)+'" value="'+esc(state.cut)+'"></label>'+button('latest','回到数据末期');
    const list=records.map(({series:s,last,prev,rate,yoy})=>[esc(s.region),button('pick/'+s.id,(s.id===state.code?'● ':'')+s.name),esc(kinds[s.kind]),
      esc(when(last)),num(last?.value,3),esc(s.unit),esc(when(prev)),percent(rate),percent(yoy),esc(s.frequency),s.warning?'待核对':last?'有观测':'缺项']);
    const [sd,sr]=[view?.series,view?.last];
    const detail=sd&&sr?section(sd.region+' · '+sd.name, cards([
      [sr.period,num(sr.value,3),sd.unit],['对比前次观测',percent(view.rate),when(view.prev)+' · '+num(view.prev?.value,3)],
      ['较上年同一统计期',percent(view.yoy),when(view.prior)+' · '+num(view.prior?.value,3)],
      ['可用观测数',num(view.points.length),sd.frequency+' · '+view.points[0].period+' 起']])+
      '<div data-sr-series-figure>'+chart(view.points,sd.unit,sd.frequency)+'</div>'+note(sd.basis)+(sd.warning?note(sd.warning,true):'')+
      actions('数据来源　'+sourceLink(sd,sr)+(sd.lab?'　'+esc(sd.id):'<a href="#energy/'+esc(encodeURIComponent(sd.id))+'">进入原指标</a>')+
        button('series','导出所选序列'))+
      '<details><summary>查看最近 60 期观测和各期来源</summary>'+table(['统计期','数值','单位','原始来源'],view.points.slice(-60).reverse().map(p=>[esc(p.period),num(p.value,4),esc(sd.unit),sourceLink(sd,p)]))+'</details>'):'';
    const missing=state.fuel==='天然气'?'天然气产量与进口可能分别使用体积和质量单位。进口总量和液化、气态分项分别列示。':
      state.fuel==='煤炭'?'南方电厂是样本口径，港口库存、电厂库存和库存可用天数分别列示。':
      state.fuel==='水能'?'以分省水电发电量观察水能利用，代表点降雨量与实际流域来水需另行核对。':'原油到岸单位价格与国际原油基准价的计量单位不同。液化石油气单列。';
    host.innerHTML=panel(section('一次能源供给与市场价格',controls(form)+
      note('数据按统计期截取，未还原当时发布版本。前次观测可跨期，同比仅匹配上年同一统计期，缺值或零基数不算增幅。全球产量 TWh 表示一次能源热值。')+
      note(missing)+actions(button('list','导出筛选结果',true)+'<a href="#series">查阅原始指标目录</a><a href="#tools/fuel/peak">广东燃料保障</a>'+ctx.link(43,'分省地图')))+
      '<div class="sr-top">'+(detail||note('该条件下没有有效观测。请调整地区、指标或截止期。',true))+'</div>'+
      section('量价指标 · '+valid.length+' / '+records.length+' 项有观测',list.length?table(['地区','点击指标查看走势','类别','末期','数值','单位','前次','较前次','同比','频率','状态'],list,'sr-list'):'')+
      '<details><summary>来源、采集缺项及口径说明</summary>'+note('全国和国际量价来自平台归档。省区价格包括港口、企业采购、监测样本及终端限价，不直接替代电厂燃料合同价格。运输和库存以煤炭为主。')+
      (archive.length<2?note('部分量价快照未载入。',true):'')+warnings.map(w=>note(w,true)).join('')+
      current.unavailable.map(w=>note(w,true)).join('')+archive.flatMap(x=>x.coverage||[]).filter(x=>x.note).map(x=>note(x.region+' · '+x.note)).join('')+'</details>');
    if(sd&&sr)drawSeries(host,ctx,view.points,sd.unit,sd.frequency,sd.region+' · '+sd.name,
      sd.sourceName+' · '+sd.id,'按统计期截取，缺期不补值。'+(sd.basis||'')+(sd.warning||''));
    ctx.set(41,{...state});
    ctx.publish(41,{title:'一次能源供给与市场价格',summary:sr?sd.region+' · '+sd.name+'，'+sr.period+' 为 '+num(sr.value,3)+' '+sd.unit+'。'+(finite(view.rate)?'较 '+view.prev.period+(view.rate===0?' 持平':(view.rate>0?' 上升 ':' 下降 ')+num(Math.abs(view.rate))+'%')+'。':'前次增幅待核。'):'所选条件没有有效观测。',
      source:sr?sd.sourceName+(urls(sd,sr)?' · '+urls(sd,sr):' · '+sd.id):'平台量价快照与指标目录',
      metrics:sr?[{name:sd.name,value:sr.value,unit:sd.unit},...(finite(view.yoy)?[{name:'同比',value:view.yoy,unit:'%'}]:[])]:[],
      limits:'统计期截止 '+state.cut+'。'+missing+(sd?.warning||'')});
  }
  host.onchange=e=>{
    const k=e.target.dataset.sr;
    if(!['fuel','region','kind','cut'].includes(k))return;
    if(k==='cut'&&(!e.target.value||e.target.value>date)){e.target.value=state.cut;return}
    state[k]=e.target.value;
    if(k==='fuel'){state.region='all';state.kind='all';state.code=picks[state.fuel];refresh()}else render();
  };
  host.onclick=e=>{
    const act=e.target.closest?.('[data-sr-act]')?.dataset.srAct;
    if(!act)return;
    if(act.startsWith('pick/')){state.code=act.slice(5);render();host.querySelector?.('.sr-top')?.scrollIntoView?.({block:'start'})}
    if(act==='latest'){state.cut=date;render()}
    if(act==='series'&&view?.last){
      const s=view.series;
      download(ctx,'能源量价_'+s.id+'.csv',[['指标','地区','统计期','数值','单位','频率','依据','网址','口径','核对提示'],
        ...view.points.map(x=>[s.name,s.region,x.period,x.value,s.unit,s.frequency,s.sourceName,urls(s,x),s.basis,s.warning])]);
    }
    if(act==='list')download(ctx,'能源量价_'+state.fuel+'_'+state.cut+'.csv',[['地区','指标','统计截止期','末期','数值','单位','前次','前值','较前次（%）','同比（%）','原始来源','网址','口径','核对提示'],
      ...records.map(({series:s,last,prev,rate,yoy})=>[s.region,s.name,state.cut,last?.period,last?.value,s.unit,prev?.period,prev?.value,rate,yoy,s.sourceName,urls(s,last),s.basis,s.warning])]);
  };
  await refresh();
}

const arr=value=>Array.isArray(value)?value:[];
const status=x=>x.reviewed?'目录已复核':'待人工核对';
function policyRows(catalog,reader,plans){
  const categories=Object.fromEntries(arr(catalog?.categories).map(x=>[x.id,x.label]));
  const national=arr(catalog?.items).map(x=>{
    const doc=reader?.documents?.[x.id],parts=[{title:'公开正文',lines:arr(doc?.paragraphs),url:safeLink(doc?.url)||safeLink(x.url)},
      ...arr(doc?.attachments).map(a=>({title:a.title||'附件',lines:arr(a.paragraphs),url:safeLink(a.url),
        path:/^assets\/policies\/[\da-f]{12,64}\.(?:pdf|docx?|xlsx?|ofd|wps|jpg)$/i.test(a.path)?a.path:''}))];
    const entries=arr(x.analysis?.newExpressions).map(t=>[t.term,t.locator].filter(Boolean).join(' · ')).filter(Boolean);
    return {id:x.id,level:'国家文件',category:categories[x.category]||'其他',title:x.title,issuer:x.issuer,number:x.number,
      date:x.date,issued:x.issuedDate,dateType:x.dateType||'目录日期',url:safeLink(x.url)||safeLink(doc?.url),
      impact:x.analysis?.supplyDemandImpact||x.impact||'',focus:entries.join('。')||arr(x.highlights).join('。'),
      locator:x.locator,reviewed:x.reviewStatus==='reviewed',hasDoc:!!doc,parts,route:'#policy/'+encodeURIComponent(x.id)};
  });
  const regional=arr(plans?.provinces31).map(x=>({id:'plan-'+x.code,level:'省级规划摘要',category:'省级规划摘要',title:x.name+' · 十五五能源规划资料',
    issuer:'原发机关待核',number:'原文待核',date:plans.updatedAt,dateType:'资料更新日',impact:x.coreBottleneck,
    focus:arr(x.tags2030).join('、'),locator:'平台规划资料 · '+x.name,url:'',reviewed:false,hasDoc:false,route:'#policy/15fyp',
    parts:[{title:'待核摘编',lines:[x.planDocStatus,x.targets2030,x.newPowerSystemPath].filter(Boolean)}]}));
  return [...national,...regional].map(x=>({...x,index:[x.title,x.issuer,x.number,x.category,x.focus,x.impact,x.locator,
    ...x.parts.flatMap(p=>[p.title,...p.lines])].join('\n').toLowerCase()}));
}
function filterPolicies(rows,p){
  const query=String(p.query||'').trim().toLowerCase();
  return rows.filter(x=>(!p.category||x.category===p.category)&&(!p.year||x.date?.startsWith(p.year))&&
    (!p.review||status(x)===p.review)&&(!query||x.index.includes(query)));
}
function snippet(x,query){
  const needle=query.trim().toLowerCase();
  for(const part of x.parts){
    const i=part.lines.findIndex(s=>needle&&s.toLowerCase().includes(needle));
    if(i>=0){
      const sentence=part.lines[i],ix=sentence.toLowerCase().indexOf(needle);
      return {text:sentence.slice(Math.max(0,ix-60),ix+needle.length+116),location:part.title+' · 第 '+(i+1)+' 段'};
    }
  }
  return null;
}
function highlighted(s,q){
  const t=String(s||''),k=q.trim(),i=t.toLowerCase().indexOf(k.toLowerCase());
  if(!k||i<0)return esc(t);
  return esc(t.slice(0,i))+'<mark>'+esc(t.slice(i,i+k.length))+'</mark>'+esc(t.slice(i+k.length));
}
function policyReader(item,q){
  if(!item)return '';
  const origin=actions((item.url?external(item.url,'原发网站'):'')+'<a href="'+esc(item.route)+'">打开原专题</a>');
  const warning=!item.reviewed?note('该项待人工核对。'+(item.level==='国家文件'?'请核对原发机关、条款及适用范围。':'本条为省级规划摘编，日期为资料更新时间。未收录正式文件全文。'),true):'';
  const body=item.parts.map((x,i)=>{
    const selected=x.lines.filter(t=>q.trim()&&t.toLowerCase().includes(q.trim().toLowerCase()));
    const links=(x.path?'<a target="_blank" rel="noopener" href="./'+esc(x.path)+'">本地附件</a>':'')+(x.url?external(x.url,'原始链接'):'');
    const paragraphs=x.lines.length?'<div class="sr-reading">'+x.lines.map((s,j)=>'<p><small>'+(j+1)+'</small>　'+highlighted(s,q)+'</p>').join('')+'</div>':note('未取得正文文本，需查阅原始文件。');
    return '<details'+(i===0||selected.length?' open':'')+'><summary>'+esc(x.title)+' · '+x.lines.length+' 段'+(selected.length?' · 命中 '+selected.length+' 段':'')+'</summary>'+
      (links?actions(links):'')+paragraphs+'</details>';
  }).join('');
  const hit=snippet(item,q);
  return section(item.title,note(item.number+' · '+item.issuer+' · '+item.dateType+' '+item.date)+warning+origin+
    (hit?'<p class="sr-signal">'+esc(hit.location)+'　'+highlighted(hit.text,q)+'</p>':'')+body);
}
const policyLabels={category:'专题',issuer:'发文机关',number:'文号',issued:'制发日',focus:'研究关注点',impact:'供需影响或需核问题',locator:'条款位置'};
async function policies(host,ctx){
  const [catalog,reader,plans]=await Promise.all([ctx.json('data/chunks/policies.json'),ctx.json('data/policy-text/index.json').catch(()=>null),
    ctx.json('data/planning/china-15fyp-panorama.json').catch(()=>null)]);
  if(host.isConnected===false)return;
  const index=policyRows(catalog,reader,plans);
  if(!index.length)throw Error('政策目录为空，请核对本地资料。');
  const options=Object.fromEntries(index.map(x=>[x.id,x.title]));
  const categories={'':'全部专题',...Object.fromEntries(index.map(x=>[x.category,x.category]))};
  const years={'':'全部年份'};
  for(const x of index)if(x.date){const y=x.date.slice(0,4);years[y]=y+' 年 · '+index.filter(i=>i.date?.startsWith(y)).length+' 项'}
  const reviews={'':'全部状态','目录已复核':'目录已复核','待人工核对':'待人工核对'};
  const saved=ctx.get(42)||{},st={category:choose(categories,saved.category,''),year:choose(years,saved.year,''),review:choose(reviews,saved.review,''),
    query:String(saved.query||'').slice(0,90),a:choose(options,saved.a,options['vpp-814']?'vpp-814':index[0].id),b:choose(options,saved.b,options['vpp-357']?'vpp-357':index[1]?.id||index[0].id),slot:saved.slot==='b'?'b':'a'};
  const item=k=>index.find(p=>p.id===st[k]);
  let list;
  function render(){
    list=filterPolicies(index,st);
    const left=item('a'),right=item('b'),current=item(st.slot),same=left.id===right.id;
    const national=list.filter(x=>x.level==='国家文件'),count=national.filter(x=>x.hasDoc).length;
    const notices=[!reader&&'本地政策正文读取失败，当前仅能检索目录及摘编。',!plans&&'省级规划摘要暂不可用。'].filter(Boolean);
    const form='<form data-sr-query>'+controls('<label>检索标题、文号、正文及附件<input type="search" name="q" maxlength="90" value="'+esc(st.query)+'" placeholder="例如 需求响应"></label>'+
      select('category','专题',categories,st.category)+select('year','目录年份',years,st.year)+select('review','复核状态',reviews,st.review)+
      '<button class="lr-primary" type="submit">检索</button>'+button('reset','清空筛选'))+'</form>';
    const results=list.map(x=>[esc(x.date),button('a/'+x.id,x.title),esc(x.category),esc(status(x)),button('b/'+x.id,'放入乙列')]);
    const compare=[['文件',left.title,right.title],['目录日期',left.date+' · '+left.dateType,right.date+' · '+right.dateType],
      ['复核状态',status(left),status(right)],...Object.entries(policyLabels).map(([k,t])=>[t,left[k],right[k]])];
    if(st.query){
      const hits=[snippet(left,st.query),snippet(right,st.query)];
      compare.push(['首个命中段落',...hits.map(x=>x?.location||'本地正文、附件或摘编中未定位到段落')],
        ['段落摘录',...hits.map(x=>x?.text||'—')]);
    }
    const compareHtml=same?note('请选择两份不同的文件。',true):table(['比较项','甲','乙'],compare.map(row=>row.map(x=>highlighted(x||'未载明',st.query))),'sr-compare');
    const reviewPick=controls(select('a','文件甲',options,st.a)+select('b','文件乙',options,st.b)+button('swap','交换两列'));
    const summary=section('政策检索与条款核对',form+cards([['国家文件',num(national.length),'按目录日期筛选'],['已关联原文档案',num(count),'部分附件仅提供文件链接'],
      ['省级规划摘要',num(list.length-national.length),'按摘编更新年份筛选'],['待核对',num(list.filter(x=>!x.reviewed).length),'含省级规划摘编']])+
      note('目录截至 '+catalog.asOf+'。国家文件按目录标注日期列示，未将收录日作为生效日。省级规划仅为待核研究资料。各项影响为平台研究摘编。')+
      notices.map(t=>note(t,true)).join('')+
      actions(button('exports','导出筛选目录')+'<a href="#policy">国家政策库</a><a href="#policy/15fyp">各省规划专题</a>'+ctx.link(41,'能源量价'))+
      (results.length?table(['日期','查阅并放入甲列','专题','状态','对比'],results,'sr-list'):note('未匹配文件。已选对比项保留。')));
    host.innerHTML=panel(summary+'<div class="sr-top">'+section('文件对照',note('筛选目录时保留两列，可跨年度、跨专题比较。点击目录中的文件标题或“放入乙列”更换对比项。')+
      reviewPick+compareHtml+actions(button('readA','查阅甲'+(st.slot==='a'?' · 当前':''))+button('readB','查阅乙'+(st.slot==='b'?' · 当前':''))+button('compare','导出对比表',true)))+
      '<div class="sr-reader">'+policyReader(current,st.query)+'</div></div>');
    ctx.set(42,{...st});
    ctx.publish(42,{title:'政策与规划核对',summary:'共匹配 '+list.length+' 条。已选“'+left.title+'”'+(same?'。':'与“'+right.title+'”进行条款对照。'),
      metrics:[{name:'匹配国家文件',value:national.length,unit:'件'},{name:'省级规划摘要',value:list.length-national.length,unit:'条'}],
      source:'平台政策目录 '+catalog.asOf+'。'+[left,right].map(x=>x.url||x.route).join(' '),limits:'比对项独立于筛选结果。'+(left.reviewed&&right.reviewed?'目录日期与生效日期需区分。':'含待核资料，请查阅正式原文。')});
  }
  host.onsubmit=e=>{if(!e.target.hasAttribute('data-sr-query'))return;e.preventDefault();st.query=e.target.elements.q.value.trim().slice(0,90);render()};
  host.onchange=e=>{
    const k=e.target.dataset.sr;
    if(!['a','b','category','year','review'].includes(k))return;
    if(k==='a'||k==='b')st.slot=k;
    else st.query=host.querySelector('[data-sr-query] input').value.trim().slice(0,90);
    st[k]=e.target.value;render();
  };
  host.onclick=e=>{
    const action=e.target.closest?.('[data-sr-act]')?.dataset.srAct;
    if(!action)return;
    const [k,id]=action.split('/');
    if(k==='reset'){Object.assign(st,{query:'',category:'',year:'',review:''});render();return}
    if(k==='swap'){[st.a,st.b]=[st.b,st.a];render();return}
    if((k==='a'||k==='b')&&Object.hasOwn(options,id)){
      st.slot=k;st[k]=id;render();host.querySelector?.('.sr-top')?.scrollIntoView?.({block:'start'});return;
    }
    if(k==='readA'||k==='readB'){
      st.slot=k==='readA'?'a':'b';render();host.querySelector?.('.sr-reader')?.scrollIntoView?.({block:'start'});return;
    }
    if(k==='exports'||k==='compare'){
      const docs=k==='compare'?[item('a'),item('b')]:list;
      download(ctx,k==='compare'?'政策条款对照.csv':'政策筛选目录.csv',[['检索词','类型','标题','目录日期','日期含义','状态',...Object.values(policyLabels),'原文链接','首个命中段落','段落摘录'],
        ...docs.map(d=>{
          const hit=snippet(d,st.query);
          return [st.query,d.level,d.title,d.date,d.dateType,status(d),...Object.keys(policyLabels).map(k=>d[k]),d.url,hit?.location,hit?.text];
        })]);
    }
  };
  render();
}

const southCodes={'44':'gd','45':'gx','53':'yn','52':'gz','46':'hn'};
const solarSeries={'44':'S5150423','45':'S5150424','53':'S5150429','52':'S5150428','46':'S5150425'};
const indicators={demand:'全社会用电量',total:'规上发电量',gap:'用电减规上发电量',ratio:'规上发电量与用电量之比',hydro:'水电发电量',coalpower:'煤电发电量',wind:'风电发电量',solar:'太阳能发电量',nuclear:'核电发电量',solarCap:'年末太阳能装机（五省区待核）'};
const modes={level:'目标年水平',delta:'两期增减',growth:'两期增幅'};
function measure(province,db,gen,key,year){
  const i=db.annualYears.findIndex(y=>String(y)===String(year)),j=gen.periods.findIndex(y=>String(y)===String(year));
  const d=province.annualDemand[i],g=gen.metrics.total[province.code]?.[j];
  if(key==='demand')return finite(d)?d:null;
  if(key==='gap')return line(d,g);
  if(key==='ratio')return finite(d)&&d>0&&finite(g)?g/d*100:null;
  const v=gen.metrics[key]?.[province.code]?.[j];return finite(v)?v:null;
}
function mapRows(db,gen,st){
  const rows=db.provinces.map(p=>{
    const a=measure(p,db,gen,st.key,st.base),b=measure(p,db,gen,st.key,st.target);
    const delta=line(b,a),growth=['gap','ratio'].includes(st.key)?null:pct(b,a);
    return {code:String(p.code),name:p.name,south:p.isSouth5,a,b,delta,growth,
      value:st.mode==='growth'?growth:st.mode==='delta'?delta:b};
  });
  return rows.sort((x,y)=>Number(finite(y.value))-Number(finite(x.value))||(y.value??0)-(x.value??0)||x.code.localeCompare(y.code));
}
function legend(rows,st){
  const values=rows.map(x=>x.value).filter(finite),diverging=st.key==='gap'||st.mode!=='level'||values.some(x=>x<0);
  const max=Math.max(0,...values.map(Math.abs)),base=max||1;
  const bins=diverging?[-.6,-.2,0,.2,.6].map(z=>z*base):[.1,.25,.5,.75].map(z=>z*base);
  const colors=diverging?['#275a91','#5499c2','#b4daef','#fee4b4','#f0ad68','#b85638']:['#dff1e8','#acdfd4','#66bcba','#238d94','#11606c'];
  const fill=v=>{
    if(!finite(v))return '#dce3e8';
    if(v===0)return '#fdfdfd';
    let n=0;while(n<bins.length&&v>bins[n])n++;
    return colors[n];
  };
  const bound=v=>v&&Math.abs(v)<.01?v.toPrecision(3):num(v,3);
  const items=!max?[]:colors.map((color,i)=>[color,i===0?(diverging?'≤ ':'0 < 值 ≤ ')+bound(bins[0]):
    i===colors.length-1?'> '+bound(bins.at(-1)):'('+bound(bins[i-1])+', '+bound(bins[i])+(bins[i]===0?')':']')]);
  return {fill,items:[...items,['#fdfdfd','零值'],['#dce3e8','无可用值']]};
}
function units(st){return st.mode==='growth'?'%':st.key==='ratio'?(st.mode==='delta'?'个百分点':'%'):st.key==='solarCap'?'万千瓦':'亿千瓦时'}
// 只取 12 月的累计装机，防止将年内最后一个观测冒充年末值。
async function addSolarCapacity(ctx,gen){
  const meta=await ctx.json('assets/lab-series/catalog.json').catch(()=>null);
  const entries=await Promise.all(Object.entries(solarSeries).map(async ([province,id])=>{
    const info=meta?.series?.find(x=>x.code===id);
    if(info?.unit!=='万千瓦'||info.frequency!=='月')return [province,[]];
    try{
      const source=await ctx.read('assets/lab-series/points/'+id+'.csv');
      const byPeriod=new Map(seriesCsv(source,info).map(x=>[x.period,x.value]));
      return [province,gen.periods.map(y=>byPeriod.get(y+'-12')??null)];
    }catch{return [province,[]]}
  }));
  return {...gen,metrics:{...gen.metrics,solarCap:Object.fromEntries(entries)}};
}
function peakEvidence(evidence,code){
  if(!southCodes[code])return '';
  const series=arr(evidence?.entries).filter(x=>x.id===southCodes[code]&&/负荷|系统峰值/.test(x.label));
  if(!series.length)return note('该省区暂缺可核对的负荷披露资料。');
  return '<details><summary>另查公开负荷记录 · 按披露日期单列</summary>'+
    note('下列记录独立于地图年份，口径和时间不同，不参与年度排名。')+
    series.map(x=>{
      const src=evidence.sources?.[x.ref]||{};
      return '<p><b>'+esc(x.period+' · '+x.label+' '+x.display)+'</b><br>'+esc(x.note)+' '+external(src.url,src.publisher||'查阅来源')+'</p>';
    }).join('')+'<a href="#load/risk/calibration">核对迎峰参数</a></details>';
}
function mapBasis(st,ed,gen){
  const power='Ember 中国分省发电年表（截至 '+gen.periods.at(-1)+' 年）';
  const demand='分省用电年表（台账更新 '+(ed.updated||'日期待核')+'）';
  if(st.key==='solarCap')return '本地装机月表，仅采用南方五省区 12 月累计值，原始发布机构待核实';
  return st.key==='demand'?demand:['gap','ratio'].includes(st.key)?demand+'、'+power:power;
}
function mapLabel(row,st){
  const when=st.mode==='level'?st.target:st.base+'—'+st.target;
  return row.name+' · '+when+' 年'+modes[st.mode]+'　'+(finite(row.value)?num(row.value,4)+' '+units(st):'缺少可比数据');
}
function atlasImage(geom,rows,st,edges,ctx,source){
  const heading=st.mode==='level'?st.target+' 年':st.base+'—'+st.target+' 年';
  const title=heading+' · '+indicators[st.key]+' · '+modes[st.mode];
  const active=rows.find(r=>r.code===st.code);
  const note=mapLabel(active,st)+'。共 '+rows.filter(r=>finite(r.value)).length+' 个地区可用。'+
    (st.mode==='growth'?'增幅按两期数值计算，未年化。':'')+
    (st.key==='gap'||st.key==='ratio'?'发用电统计口径不同，差额不能视为跨省交换量或供需缺口。':'')+
    (edges.length?'虚线仅示通道方向，橙色为送入、蓝色为送出。':'');
  const plot=mapSvg(geom,rows,st,edges,true);
  return {title,svg:ctx.plots.sheet({title,unit:units(st),height:545,plot,note,
    source:source+'。底图资料　'+geom.source})};
}
function mapSvg(geo,rows,st,edges,print=false){
  const scale=legend(rows,st),lookup=new Map(rows.map(x=>[x.code,x]));
  const path=(f,inset)=>{
    const row=lookup.get(f.code),sea=f.code==='sea',on=!!row&&!inset,selected=row&&row.code===st.code;
    const label=row?mapLabel(row,st):f.name;
    const attr=on&&!print?' data-sr-code="'+esc(f.code)+'" role="button" aria-pressed="'+!!selected+'" aria-label="'+esc(label)+'" tabindex="'+(selected?'0':'-1')+'"':'';
    return '<path d="'+esc(f.d)+'" fill="'+(sea?'none':scale.fill(row?.value))+'" stroke="'+(selected?'#172c37':sea?'#618fa4':'#93aab5')+
      '" stroke-width="'+(selected?1.8:sea?1:.6)+'" fill-rule="evenodd" vector-effect="non-scaling-stroke"'+attr+'><title>'+esc(label)+'</title></path>';
  };
  const outline=geo.features.map(x=>path(x,false)).join('');
  const inset=geo.features.filter(x=>['sea','44','45','46','71','81','82'].includes(x.code)).map(x=>path(x,true)).join('');
  const labels=geo.features.filter(x=>x.center&&lookup.has(x.code)&&(!['12','50','46'].includes(x.code)||st.code===x.code)).map(f=>
    '<text x="'+Number(f.center[0])+'" y="'+Number(f.center[1])+'" text-anchor="middle" dominant-baseline="middle">'+esc(lookup.get(f.code).name)+'</text>').join('');
  const links=edges.map((edge,i)=>{
    const [x1,y1]=edge.p1,[x2,y2]=edge.p2,midX=(x1+x2)/2,midY=(y1+y2)/2+(i%2===0?-.2:.17)*Math.hypot(x1-x2,y1-y2);
    const color=edge.to===st.code?'#bd5019':'#134d85';
    return '<path d="M'+x1+','+y1+'Q'+midX+','+midY+' '+x2+','+y2+'" fill="none" stroke="'+color+'" stroke-width="1.7" stroke-dasharray="4 2" pointer-events="none"/>'+
      '<path d="M0 0L-6 2.6L-6 -2.6Z" transform="translate('+x2+' '+y2+') rotate('+Math.atan2(y2-midY,x2-midX)*180/Math.PI+')" fill="'+color+'" pointer-events="none"/>';
  }).join('');
  if(print){
    // 复用屏幕上的投影、轮廓、通道与色阶。南海诸岛按原视区另绘，保持图例完整。
    const swatches=scale.items.map(([color,label],i)=>'<g transform="translate(673 '+(77+43*i)+')">'+
      '<rect width="22" height="22" rx="3" stroke="#b4c6ce" fill="'+color+'"/>'+
      '<text x="34" y="17">'+esc(label)+'</text></g>').join('');
    return '<rect x="20" y="5" width="632" height="535" rx="8" fill="#f3f8fa"/>'+
      '<svg x="25" y="10" width="622" height="525" viewBox="'+geo.view.map(Number).join(' ')+'">'+outline+links+
      '<g font-size="8" font-weight="600" fill="#102a35" stroke="white" stroke-width="2" paint-order="stroke">'+labels+'</g></svg>'+
      '<rect x="535" y="374" width="104" height="148" fill="#fff" stroke="#9eb8c3"/>'+
      '<svg x="537" y="377" width="100" height="119" viewBox="'+geo.inset.map(Number).join(' ')+'">'+inset+'</svg>'+
      '<text x="587" y="513" text-anchor="middle">南海诸岛</text><text x="673" y="44" font-size="17" font-weight="600">图例（'+esc(units(st))+'）</text>'+
      swatches+'<text x="673" y="474" fill="#4a6672">深色边界为所选省区</text>';
  }
  return '<figure><div class="sr-map"><svg viewBox="'+geo.view.map(Number).join(' ')+'" role="group" aria-label="中国省级统计分布，方向键切换省区">'+outline+links+labels+'</svg>'+
    '<div class="sr-inset"><svg viewBox="'+geo.inset.map(Number).join(' ')+'" aria-hidden="true">'+inset+'</svg>南海诸岛</div></div>'+
    '<figcaption><output class="sr-selected" data-sr-readout>'+esc(mapLabel(lookup.get(st.code)||rows[0],st))+'</output>'+
    '<div class="sr-scale"><b>图例（'+esc(units(st))+'）</b>'+scale.items.map(([c,t])=>'<span><i style="background:'+c+'"></i>'+esc(t)+'</span>').join('')+'</div></figcaption></figure>';
}
async function atlas(host,ctx){
  const [ed,gen,geo,atlas]=await Promise.all(['electricity-demand','generation','china-areas','provincial-supply-demand-atlas'].map(f=>ctx.json('assets/public-data/'+f+'.json')));
  if(host.isConnected===false)return;
  const [g,evidence]=await Promise.all([addSolarCapacity(ctx,gen.frequencies.yearly),ctx.json('data/forecast/peak-evidence.json').catch(()=>null)]);
  if(host.isConnected===false)return;
  const db=ed.china,saved=ctx.get(43)||{};
  const years=db.annualYears.map(String).filter(y=>g.periods.map(String).includes(y));
  if(years.length<2)throw Error('两期可比的发用电数据不足。');
  const ys=Object.fromEntries(years.map(y=>[y,y])),places=Object.fromEntries(db.provinces.map(x=>[x.code,x.name]));
  const st={key:choose(indicators,saved.key,'demand'),mode:choose(modes,saved.mode,'delta'),
    base:choose(ys,saved.base,ys['2020']||years[0]),target:choose(ys,saved.target,years.at(-1)),
    code:choose(places,saved.code,'44'),arcs:saved.arcs===true};
  let records=[],timer=null,currentEdges=[];
  const stop=()=>{if(timer!==null)clearInterval(timer);timer=null};
  function render(){
    if(st.base>=st.target){st.base=ys['2020']||years[0];st.target=years.at(-1)}
    const noRate=['gap','ratio'].includes(st.key);
    if(noRate&&st.mode==='growth')st.mode='delta';
    records=mapRows(db,g,st);
    const mode=Object.fromEntries(Object.entries(modes).filter(([k])=>!noRate||k!=='growth'));
    const active=records.find(x=>x.code===st.code),province=db.provinces.find(x=>x.code===st.code),snap=province.snapshot;
    const ok=records.filter(x=>finite(x.value)),matched=records.filter(x=>finite(x.delta)),unit=units(st),title=indicators[st.key];
    const low=units({...st,mode:'level'}),du=units({...st,mode:'delta'});
    const trend=years.filter(y=>y<=st.target).map(period=>({period,value:measure(province,db,g,st.key,period)})).filter(x=>finite(x.value));
    const edges=st.arcs?atlas.corridors.filter(e=>[e.to,e.from].includes(st.code)&&[...e.p1,...e.p2].every(finite)):[];
    currentEdges=edges;
    const source=mapBasis(st,ed,g);
    const baseYears=Object.fromEntries(years.slice(0,-1).map(y=>[y,y]));
    const targetYears=Object.fromEntries(years.filter(y=>y>st.base).map(y=>[y,y]));
    const controlsHtml=controls(select('key','地图指标',indicators,st.key)+select('mode','显示方式',mode,st.mode)+select('base','基年',baseYears,st.base)+
      select('target','目标年',targetYears,st.target)+select('code','查看省区',places,st.code))+
      actions(button('play',timer!==null?'暂停变化':'逐年播放')+button('arcs',st.arcs?'隐藏通道方向':'叠加所选省区通道方向')+button('export','导出两期对比',true)+
        (ctx.plots?button('map','下载当前地图'):'')+'<span role="status" data-sr-download></span>');
    const source25=st.target==='2025'&&['demand','ratio','gap'].includes(st.key)?note('该省区 2025 年用电量口径为'+(snap.basis2025||'待核')+'。')+external(snap.sourceUrl,snap.sourceName||'2025 年用电资料'):'';
    const detail='<div><div class="sr-summary"><h4>'+esc(active.name)+' · '+title+'</h4>'+
      table(['统计期','数值','单位'],[[st.base,num(active.a),low],[st.target,num(active.b),low],['两期增减',signed(active.delta),du],
        ...(!noRate?[['两期增幅',percent(active.growth),'%']]:[])])+'</div>'+
      '<div data-sr-series-figure>'+chart(trend,low,'年度')+'</div>'+
      note('年序列截至 '+st.target+' 年。点击地图或排行表选择其他省区。')+
      (st.arcs?note(edges.length?'示意方向　'+edges.map(e=>places[e.from]+'→'+places[e.to]).join('、')+'。未计入年度统计差额。':'所选省区暂无可用示意通道。'):'')+
      source25+peakEvidence(evidence,st.code)+actions('<a href="#atlas/'+st.code+'">分省能源图谱</a><a href="#demand/cn-'+st.code+'">分省用电明细</a>'+ctx.link(41,'一次能源量价'))+'</div>';
    const heading=st.mode==='level'?st.target+' 年':st.base+'—'+st.target+' 年';
    const head=section('全国分省供需地图',controlsHtml+
      (st.key==='solarCap'?note('装机仅收录南方五省区本地指标表中的 12 月累计值，原始发布机构待核实。其他地区和没有 12 月观测的年份留空。',true):'')+
      note('规上发电量和全社会用电量统计范围不同。二者差额不能用来认定跨省交换量或供需缺口。通道仅示意方向，不代表当年实绩或可用能力。',true));
    const list=records.map((x,i)=>[finite(x.value)?i+1:'—',button('loc/'+x.code,(x.code===st.code?'● ':'')+x.name),
      num(x.a),num(x.b),signed(x.delta),...(!noRate?[percent(x.growth)]:[]),x.south?'南方五省区':'']);
    const box='<div class="sr-top">'+section(heading+' · '+title+' · '+modes[st.mode]+'（'+unit+'）',
      cards([['地图可用地区',ok.length+' / '+records.length,unit],['两期数据齐备',matched.length+' / '+records.length,'不补缺失值'],
        ['当前省区',active.name,finite(active.value)?num(active.value)+' '+unit:'缺少可用数据'],['南方五省区',ok.filter(x=>x.south).length+' / 5','可用地区数']])+
      '<div class="sr-map-grid">'+mapSvg(geo,records,st,edges)+detail+'</div>'+
      note('色阶随年份和指标变化。区间的圆括号表示不含端点，方括号表示含端点。'+
        (st.mode!=='level'||st.key==='gap'?'蓝色表示负值，橙色表示正值。':'')+
        (edges.length?'虚线仅示通道方向，橙色为送入、蓝色为送出。':'')+'底表采用'+source+'。')+
      actions(external(geo.source,'底图资料')+external(g.raw||gen.source,'分省发电量来源')+external(ed.sources.find(x=>x.name.includes('中国电力企业联合会'))?.url,'分省用电资料')+'<a href="#demand/cn">用电统计口径</a>'))+'</div>';
    host.innerHTML=panel(head+box+section('分省对比 · 按地图指标降序排列',table(['排序','省区',st.base+' 年（'+low+'）',st.target+' 年（'+low+'）','增减（'+du+'）',...(!noRate?['增幅']:[]),'研究范围'],list)+
      note('两期增幅用基年数值计算，跨多年时未作年化。缺少观测或基年为零时不计算增幅。数据来自'+source+'。')));
    drawSeries(host,ctx,trend,low,'年度',active.name+' · '+title,source,
      '曲线按年度列示水平值。未收录的年份不插值。'+(st.key==='gap'||st.key==='ratio'?'发用电统计差额不能视为跨省交换量或供需缺口。':''));
    ctx.set(43,{...st});
    ctx.publish(43,{title:'全国分省供需地图 · '+title,summary:heading+'，'+active.name+title+(finite(active.value)?(st.mode==='level'?'为 ':active.value<0?'减少 ':active.value>0?'增加 ':'变化为 ')+num(st.mode==='level'?active.value:Math.abs(active.value),2)+' '+unit+'。':'暂无可用值。')+'两期数据齐备的省级地区有 '+matched.length+' 个。',
      source:st.key==='solarCap'?'本地电源装机月度指标表，原始发布机构待核实。':'平台分省用电量年表与 Ember 中国分省发电数据库。'+(gen.source||''),metrics:[{name:'两期齐备地区',value:matched.length,unit:'个'},
        ...(finite(active.value)?[{name:active.name+' · '+modes[st.mode],value:+active.value.toFixed(6),unit}]:[])],limits:st.key==='solarCap'?'按南方五省区 12 月累计值查询，未单列原始发布机构。':'发用电统计差额不能替代净受入电量。缺失观测保持空缺。'});
  }
  function showPoint(code){
    const row=records.find(x=>x.code===code),out=host.querySelector?.('[data-sr-readout]');
    if(row&&out)out.textContent=mapLabel(row,st);
  }
  host.onpointerover=e=>{const code=e.target.dataset?.srCode;if(code)showPoint(code)};
  host.onpointerout=e=>{if(e.target.dataset?.srCode)showPoint(st.code)};
  function locate(code,focus){
    if(!Object.hasOwn(places,code))return;
    stop();st.code=code;render();
    if(focus)host.querySelector?.('[data-sr-code="'+code+'"]')?.focus?.();
  }
  host.onchange=e=>{
    const key=e.target.dataset.sr;
    if(!['mode','code','base','target','key'].includes(key))return;
    stop();st[key]=e.target.value;
    if(key==='key'&&st.key==='solarCap'&&!southCodes[st.code])st.code='44';
    if(key==='base'&&st.base>=st.target)st.target=years.at(-1);
    render();
  };
  host.onkeydown=e=>{
    const code=e.target.dataset.srCode;
    if(!code)return;
    const keys=Object.keys(places);
    if(e.key==='Enter'||e.key===' '){e.preventDefault();locate(code,true)}
    else if(['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)){
      e.preventDefault();const move=['ArrowLeft','ArrowUp'].includes(e.key)?-1:1;
      locate(keys[(keys.indexOf(code)+move+keys.length)%keys.length],true);
    }
  };
  host.onclick=e=>{
    const node=e.target.closest?.('[data-sr-act],[data-sr-code]');
    if(!node)return;
    if(node.dataset.srCode){locate(node.dataset.srCode,false);return}
    const [action,code]=node.dataset.srAct.split('/');
    if(action==='loc'){locate(code,false);host.querySelector?.('.sr-top')?.scrollIntoView?.({block:'start'})}
    if(action==='arcs'){stop();st.arcs=!st.arcs;render()}
    if(action==='map'&&ctx.plots){
      if(timer!==null){stop();render()}
      const out=host.querySelector?.('[data-sr-download]');
      try{
        const fig=atlasImage(geo,records,st,currentEdges,ctx,mapBasis(st,ed,g));
        ctx.plots.saveSVG(fig.title+'_'+places[st.code],fig.svg);
        if(out)out.textContent='已请求下载当前地图，请核对 SVG 文件。';
      }catch{if(out)out.textContent='地图下载未完成，请检查浏览器设置。'}
    }
    if(action==='play'){
      if(timer!==null){stop();render();return}
      const order=years.filter(y=>y>st.base);
      let i=0;st.target=order[0];
      const handler=host.onclick;
      if(order.length>1)timer=setInterval(()=>{
        if(host.isConnected===false||handler!==host.onclick||!host.querySelector('.sr-map')){stop();return}
        st.target=order[++i];if(i===order.length-1)stop();render();
      },1600);
      render();
    }
    if(action==='export'){
      if(timer!==null){stop();render()}
      download(ctx,'分省供需_'+st.base+'_'+st.target+'.csv',[['省区','指标','基年','目标年','基年值','目标年值','单位','两期变化','变化单位','增幅（%）','显示方式','数据出处','2025 年用电来源','2025 年来源网址','注意事项'],
        ...records.map(x=>{
          const snap=db.provinces.find(p=>p.code===x.code).snapshot;
          return [x.name,indicators[st.key],st.base,st.target,x.a,x.b,units({...st,mode:'level'}),x.delta,units({...st,mode:'delta'}),
            x.growth,modes[st.mode],st.key==='solarCap'?'太阳能装机月表 '+(solarSeries[x.code]||'缺项'):mapBasis(st,ed,g),st.target==='2025'&&['demand','gap','ratio'].includes(st.key)?snap.sourceName:'',st.target==='2025'&&['demand','gap','ratio'].includes(st.key)?snap.sourceUrl:'',st.key==='solarCap'?'原始发布机构待核，年末值仅取 12 月':'发用电统计差额不能视作跨省交换量或供需缺口'];
        })]);
    }
  };
  render();
}
async function mount(host,ctx){
  host.onchange=host.onclick=host.onsubmit=host.onkeydown=host.onpointerover=host.onpointerout=null;
  const page={41:energy,42:policies,43:atlas}[ctx.round];
  if(!page)throw Error('请从能源、政策或地图栏目进入。');
  await page(host,ctx);
}
return {mount,seriesCsv,observe,energyTable,policyRows,filterPolicies,snippet,measure,mapRows,legend,mapSvg,atlasImage};
});
