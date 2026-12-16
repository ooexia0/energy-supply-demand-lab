/* 第三阶段 · 只按相同地区、同一统计期和明确披露口径对照用电与经济指标。 */
(function(root){
'use strict';
const names={cn:'全国',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const gdpCodes={gd:'M0048824',gx:'M0048862',yn:'M0049130',gz:'M0048884',hn:'M0048903'};
const parts=['第一产业','第二产业','第三产业','城乡居民'];
const chains={
  steel:['钢铁',[2,1],[]],metal:['有色金属',[5,6],[]],chemical:['化工',[7],[]],build:['建材',[3,4],[]],
  pv:['光伏',[8],[2]],wind:['风电设备',[],[3]],lithium:['锂电池',[],[4]],ev:['新能源汽车',[9],[4,1,6]],
  computing:['集成电路与算力',[10,12],[5]],machine:['工业机器人',[11],[]]
};
const roundNames={38:'宏观经济与用电高频监测',39:'GDP与用电增速差异分析',40:'重点产业链用电监测'};
const finite=Number.isFinite,validDate=/^20\d\d-(0[2-9]|1[012])$/;
const num=x=>finite(x)?x:typeof x==='string'&&/^-?\d+(\.\d+)?$/.test(x.trim())&&finite(+x)?+x:null;
const fmt=(v,n=2)=>finite(v)?(Math.abs(v)<.5*10**-n?0:v).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const sign=(v,n=2)=>finite(v)?(v>=.5*10**-n?'+':'')+fmt(v,n):'—';
const pct=v=>finite(v)?sign(v)+'%':'—';
const diff=(a,b)=>finite(a)&&finite(b)?a-b:null;
const growth=(v,base)=>finite(v)&&finite(base)&&base>0?100*(v/base-1):null;
const prior=(v,g)=>finite(v)&&v>=0&&finite(g)&&g> -100?v/(1+g/100):null;
const pp=(v,b)=>finite(v)&&finite(b)&&b>0?v/b*100:null;
const elasticity=(e,g)=>finite(e)&&finite(g)&&Math.abs(g)>=.1?e/g:null;
const indices=(a,k)=>Object.fromEntries(a.map(x=>[x[k],x]));
const sameMonth=ym=>String(+ym.slice(0,4)-1)+ym.slice(4);
const period=(ym,cum)=>cum?(ym.endsWith('-12')?ym.slice(0,4)+'-full':ym.slice(0,4)+'-01_'+ym.slice(-2)):ym;
const label=(ym,cum)=>ym.slice(0,4)+'年'+(cum?'1—':'')+(+ym.slice(-2))+'月';
const isMonth=ym=>validDate.test(ym)&&!ym.endsWith('-02');
const check=(ok,msg)=>{if(!ok)throw Error(msg)};
function safeRecord(k,entries){return Object.hasOwn(entries,k)?entries[k]:null}
function sourceText(raw){
  const v=String(raw??'').trim();
  check(v.length>0&&v.length<=180&&!/[\x00-\x1f<>]|^[=+\-@]/.test(v),'请填写可追溯的来源，限180字，不能使用公式或标签。');
  return v;
}
function numberInput(v,min=-100,max=1000,optional=false){
  if(optional&&(v==null||v===''))return null;
  const n=num(v);check(finite(n)&&n>=min&&n<=max,'请填写 '+min+' 至 '+max+' 之间的有效数值。');return n;
}
// 同一列中披露同比优先；对月表原值可计算出的同比单列，不用累计差分填补未披露的单月数。
function monthlyBase(research,monitor,south,industrialCSV){
  const {r,source}=research;
  const main=monitor.monthlyMainTable,prov=main.southernProvincesLatest;
  const nbs=new Map();
  for(const line of String(industrialCSV||'').replace(/^\uFEFF/,'').split(/\r?\n/)){
    const [ym,v,url]=line.split(',');
    if(isMonth(ym)&&num(v)!=null)nbs.set(ym,{iva:num(v),url});
  }
  const iva={cn:nbs};
  for(const zone of source.industry.regions){
    const updates=(r.areas[zone.id]?.current||[]).filter(x=>x.kind==='工业');
    iva[zone.id]=new Map([...zone.facts,...updates].map(t=>[t.ym,{iva:t.iva,url:t.origin||zone.ivaId}]));
  }
  const months=[...new Set(Object.values(r.areas).flatMap(a=>a.data.map(x=>x.ym)))].filter(d=>validDate.test(d)).sort();
  return {r,source,months,iva,main:indices(main.periods,'periodId'),prov,south,prices:monitor.industrialProductsComparison.macroPriceReference.periods,
    cn:indices(source.national.rows,'ym'),focus:indices(source.sector.focus,'ym')};
}
function monthlyRow(db,id,ym,cum){
  const key=period(ym,cum),a=db.r.areas[id],nat=id==='cn';
  const main=nat?db.main[key]:null,record=nat?db.cn[ym]:null;
  const gazette=db.south.observations.find(z=>z.province===names[id]&&z.periodId===key);
  const source=gazette?db.south.sources[gazette.source]:null;
  const province=db.prov.find(x=>x.province===names[id]&&x.period===ym);
  const row=a.map.get(ym),base=a.map.get(sameMonth(ym));
  const withheld=!cum&&province&&num(province.wholeSocietyYiKWh)==null;
  const blocked=!cum&&(!isMonth(ym)||row?.residual||withheld);
  const value=blocked?null:num(cum?row?.ytd:row?.actual);
  const last=(!cum&&base?.residual)?null:num(cum?base?.ytd:base?.actual);
  const published=blocked?null:num(nat?(cum?record?.ytdRate:record?.rate)??main?.totalYoYPct:gazette?.yoy);
  const calculated=growth(value,last),rate=published??calculated;
  const fact=!cum?db.iva[id]?.get(ym):null,iva=num(fact?.iva??main?.nbsIndVaYoYPct);
  const kind=blocked?'单月待核':published!=null?'公布同比':calculated!=null?'月表反算':'资料不足';
  return {id,ym,name:names[id],value,last,published,calculated,rate,kind,iva,gap:diff(rate,iva),
    powerSource:source?.url||main?.sourceUrl||row?.origin||'',ivaSource:fact?.url||(iva!=null?'国家统计局 · 站内经济监测表':''),
    note:withheld?'公开监测表未列直接月值，本期保留累计。':!cum&&row?.residual?'原月表为累计差分，单月不参与比较。':
    row?.gap!=null&&Math.abs(row.gap)>=.01?'当月公布量与累计差分存在差异。':''};
}
// 只读打包后的季度“累计同比”序列。校验地区代码、单位与季末统计期。
function readGDP(csv,code){
  const periods={};
  for(const line of String(csv||'').replace(/^\uFEFF/,'').split(/\r?\n/).slice(1)){
    if(!line.trim())continue;
    const cells=line.split(',').map(x=>x.trim().replace(/^"|"$/g,''));
    const [date,value,unit,key,,source]=cells,ym=date.slice(0,7);
    check(/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(date)&&key===code&&unit==='%'&&num(value)!=null&&source&&!Object.hasOwn(periods,ym),
      'GDP 序列单位、资料来源、代码或季末日期待核');
    periods[ym]={rate:num(value),source};
  }
  return periods;
}
function annualRows(annual){
  return annual.rows.map(x=>({id:x.code,name:x.region,period:String(x.year),total:num(x.reported),electric:num(x.publishedGrowth),
    gdp:num(x.gdpGrowth),ratio:num(x.ratioGrowth),basis:'年度公布',parts:x.reportedParts.map(num),rates:x.partGrowth.map(num),
    note:x.decision,reviewer:x.reviewer,origins:[x.sourceName,x.sourceUrl,x.gdpSource,x.gdpUrl]}));
}
function quarterRows(db,series){
  const rows=[];
  for(const [id,points] of Object.entries(series)){
    for(const [ym,entry] of Object.entries(points)){
      if(!validDate.test(ym)||ym.endsWith('-12')||!db.r.areas[id].map.has(ym))continue;
      const x=monthlyRow(db,id,ym,true);
      const release=db.source.industry.releases.find(r=>r.id===id&&r.period===label(ym,true));
      const consistent=release&&finite(x.value)&&Math.abs(release.total-x.value)<=.05;
      const code=gdpCodes[id];
      rows.push({id:id==='hn'?'HI':id.toUpperCase(),name:names[id],period:ym,total:x.value,electric:x.rate,ratio:x.calculated,
        gdp:entry.rate,basis:x.kind,parts:consistent?release.values:[],rates:consistent?release.rates:[],
        note:(release&&!consistent?'分项资料总量与台账不符，未参与分解。':'')+'同季度累计比较。'+(x.kind==='月表反算'?'电量由两年累计值反算，可能与公布同比有差异。':''),
        origins:[x.powerSource,entry.source+' '+code,'./assets/lab-series/points/'+code+'.csv',...(consistent?[release.source,release.url]:[])]});
    }
  }
  return rows;
}
// 以同口径隐含基数为权重。分产业 GDP 增速可选，未补录时不把行业用电与总 GDP 的差解释为强度效应。
function decompose(row,extra={}){
  const total=row.total,energy=row.electric??extra.electric,gdp=row.gdp;
  const base=prior(total,energy),gap=diff(energy,gdp);
  const complete=a=>Array.isArray(a)&&a.length===4&&a.every(finite);
  const values=extra.parts||row.parts,rates=extra.rates||row.rates;
  const ok=base>0&&finite(gap)&&complete(values)&&complete(rates)&&rates.every(x=>x> -100)&&values.every(x=>x>=0);
  const split=ok&&Array.isArray(extra.output)&&extra.output.length===3&&extra.output.every(finite);
  const rows=parts.map((name,i)=>{
    const value=num(values[i]),rate=num(rates[i]),y=prior(value,rate),weight=ok?y/base:null;
    const contribution=ok?weight*(rate-gdp):null;
    const g=split&&i!==3?extra.output[i]:null;
    return {name,value,rate,weight:ok?weight*100:null,contribution,g,structure:g==null?null:weight*(g-gdp),intensity:g==null?null:weight*(rate-g)};
  });
  return {energy,gdp,base,gap,elastic:elasticity(energy,gdp),rows,split,ok,
    residual:ok?gap-rows.reduce((sum,x)=>sum+x.contribution,0):null,
    levelDiff:complete(values)?diff(values.reduce((sum,x)=>sum+x,0),total):null};
}
function chainRows(monitor,periodId,key){
  const [title,ids,watch]=chains[key],source=monitor.industrialProductsComparison;
  const ref=monitor.monthlyMainTable.periods.find(x=>x.periodId===periodId);
  const base=prior(num(ref?.totalYiKWh),num(ref?.totalYoYPct));
  const inventory=chainRowsAll(monitor,periodId);
  const products=ids.map(n=>inventory.find(x=>x.id==='PROD-'+String(n).padStart(2,'0'))).filter(Boolean);
  const uses=monitor.emergingSubsectorsTable.subsectors.map(x=>{
    const y=x.observations[periodId],matched=y?.status==='published';
    // 2024、2025 年宏观行业同比与全口径算力中心用电量并非同一统计范围。
    const wider=x.id==='EMERG-05'&&['2024-full','2025-full'].includes(periodId);
    const level=matched&&!wider?num(y.yiKWh):null,rate=matched&&!wider?num(y.yoyPct):null;
    const increment=diff(level,prior(level,rate));
    return {name:x.name,link:watch.includes(+x.id.slice(-2)),rate,level,increment,pull:pp(increment,base),
      note:wider?'口径不同，单列核对':matched?'已披露':'未单列',raw:y?.display||'未单列',url:y?.sourceUrl||'',origin:x.sourceOrg};
  });
  return {title,products,uses,ref,base,productUrl:source.sourceUrls[periodId]};
}
function gxRows(group,area,ym){
  const row=t=>(area?.parts||[]).find(x=>x.ym===t)||group?.history.find(x=>x.ym===t);
  const cur=row(ym),prev=row(sameMonth(ym));
  if(!group||!cur||!prev||!isMonth(ym))return null;
  const total=(t,x)=>num(x.total)??num(area.map.get(t)?.actual);
  const old=total(sameMonth(ym),prev),now=total(ym,cur);
  if(!finite(old)||old<=0||!finite(now)||cur.values.length!==group.names.length||prev.values.length!==group.names.length)return null;
  const list=group.names.map((name,i)=>{
    const value=cur.values[i],last=prev.values[i],delta=diff(value,last);
    return {name,value,last,rate:growth(value,last),delta,pull:pp(delta,old)};
  });
  const selected=list.slice(0,7).sort((a,b)=>Math.abs(b.pull)-Math.abs(a.pull));
  return {total:now,old,selected,allGrowth:growth(now,old),other:list.slice(7),
    residual:list.every(x=>finite(x.delta))?now-old-list.reduce((v,x)=>v+x.delta,0):null,origins:[group.source,cur.origin,prev.origin].filter(Boolean)};
}
function validateExtra(round,data){
  const source=sourceText(data.source);
  if(round===38){
    const inv=numberInput(data.inv,-100,1000,true),realty=numberInput(data.realty,-100,1000,true),commodity=numberInput(data.commodity,-100,1000,true);
    check([inv,realty,commodity].some(finite),'请至少填写一项补录数据。');
    return {inv,realty,commodity,item:finite(commodity)?sourceText(data.item):'',source};
  }
  if(round===39){
    const group=(arr,n,min,max)=>{
      if(!arr||!arr.length||arr.every(v=>v==null||v===''))return null;
      check(Array.isArray(arr)&&arr.length===n,'补录分项数量不符。');
      return arr.map(v=>numberInput(v,min,max));
    };
    const output=group(data.output,3,-100,1000),parts=group(data.parts,4,0,1e7),rates=group(data.rates,4,-99.999,1000);
    const electric=numberInput(data.electric,-99.999,1000,true);
    check(!!parts===!!rates,'补录四分项时，请同时填写各项电量与同比。');
    check(output||parts||finite(electric),'请至少填写一组补录数据。');
    return {output,parts,rates,electric,source};
  }
  return {name:sourceText(data.name),current:numberInput(data.current,0,1e7),last:numberInput(data.last,.000001,1e7),source};
}
const esc=v=>String(v??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
const note=s=>'<p class="lr-note">'+s+'</p>';
const warn=s=>'<p class="lr-alert">'+s+'</p>';
const block=(name,html)=>'<section class="lr-section"><h3>'+esc(name)+'</h3>'+html+'</section>';
const details=(name,html)=>'<details><summary>'+esc(name)+'</summary>'+html+'</details>';
const cards=a=>'<div class="lr-cards">'+a.map(([name,value,unit])=>'<div><small>'+esc(name)+'</small><strong>'+esc(value)+'</strong><span>'+esc(unit)+'</span></div>').join('')+'</div>';
const choice=(key,title,list,value)=>'<label>'+esc(title)+'<select data-pe-select="'+key+'">'+list.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
const table=(head,rows)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+head.map(h=>'<th scope="col">'+esc(h)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map((c,i)=>i?'<td>'+esc(c??'—')+'</td>':'<th scope="row">'+esc(c)+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
function links(values){
  return [...new Set(values.filter(Boolean))].map((v,i)=>{
    const url=String(v);
    return /^(https?:\/\/|\.\.?(?:\/assets|\/data)\/)/i.test(url)?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">核对来源 '+(i+1)+'</a>':esc(url);
  }).join(' · ');
}
const field=(name,label,v,text=false)=>'<label>'+esc(label)+'<input type="'+(text?'text" maxlength="180':'number" step="any')+'" name="'+name+'" value="'+esc(v)+'"></label>';
const extraForm=(title,fields,value,expl)=>details(title,
  note(expl)+'<form data-pe-extra><div class="lr-controls">'+fields+field('source','来源及资料日期',value?.source,true)+'</div><div class="lr-actions"><button type="submit" class="lr-primary">核对并应用</button>'+
    '<button type="button" data-pe-action="discard">放弃当前输入</button>'+(value?'<button type="button" data-pe-action="clear">移除本期补录</button>':'')+'</div><p data-pe-error role="alert"></p></form>');
function trend(rows,series,title){
  const all=rows.flatMap(x=>series.map(([k])=>x[k])).filter(finite);
  if(!all.length)return note('当前统计期缺少可比同比数。');
  const low=Math.min(0,...all),high=Math.max(0,...all),span=high-low||1;
  const X=i=>64+690*i/Math.max(1,rows.length-1),Y=x=>165-130*(x-low)/span;
  const ticks=[...new Set([low,high,0])];
  let inner=ticks.map(x=>'<path d="M52 '+Y(x)+' H769" stroke="'+(x===0?'#849ba9':'#d9e6ec')+'"/><text x="45" y="'+(Y(x)+4)+'" text-anchor="end">'+fmt(x,1)+'</text>').join('');
  rows.forEach((x,i)=>{inner+='<text x="'+X(i)+'" y="190" text-anchor="middle">'+esc(x.ym.slice(2))+'</text>'});
  for(const [k,n,col] of series){
    rows.forEach((x,i)=>{
      if(!finite(x[k]))return;
      const last=rows[i-1];
      if(last&&finite(last[k]))inner+='<path d="M'+X(i-1)+' '+Y(last[k])+' L'+X(i)+' '+Y(x[k])+'" stroke="'+col+'" stroke-width="2.6"/>';
      inner+='<circle cx="'+X(i)+'" cy="'+Y(x[k])+'" r="4" stroke="white" stroke-width="1.5" fill="'+col+'"><title>'+esc(x.ym+' '+n+' '+pct(x[k]))+'</title></circle>';
    });
  }
  return '<div class="lr-scroll"><svg aria-label="'+esc(title)+'" role="img" style="display:block;width:100%;min-width:600px;max-height:255px;font:12px sans-serif;fill:#446072" viewBox="0 0 788 202">'+
    series.map(([,n,c],i)=>'<rect x="'+(60+240*i)+'" y="4" width="14" height="9" rx="2" fill="'+c+'"/><text x="'+(81+240*i)+'" y="13">'+esc(n)+'（%）</text>').join('')+inner+'</svg></div>';
}
const metric=(name,value,unit)=>({name,value:finite(value)?Number(value.toFixed(5)):null,unit});
const sourceRow=(v)=>['资料出处',...v.filter(Boolean)];
const basisNotes='缺项不按零值计算。补录仅用于当前研究，已归档原值不改写。';
function pricesAt(series,ym){
  const ids=['cn-price-coal','cn-price-lng','cn-price-lpg','cn-price-crude-import','intl-coal-au','intl-brent'];
  return ids.flatMap(id=>{
    const x=series.find(s=>s.id===id);if(!x)return [];
    const points=x.points.filter(v=>v.period.slice(0,7)===ym&&finite(v.value));
    return points.map(p=>{
      const earlier=x.points.find(v=>v.period===sameMonth(p.period));
      return [x.name,p.period,p.value,x.unit,growth(p.value,earlier?.value),x.sourceName,p.url||x.sourceUrl];
    });
  });
}
function monitorView(db,state,extras){
  const id=safeRecord(state.id,names)?state.id:'gd',cum=state.basis==='y';
  const months=db.months.filter(ym=>cum||isMonth(ym));
  const ym=months.includes(state.ym)?state.ym:months.includes(db.r.common)?db.r.common:months.at(-1);
  const date=label(ym,cum),periodId=period(ym,cum),code='macro/'+ym;
  const energy=pricesAt(db.priceSeries||[],ym);
  const extra=extras[code],pane=db.prices[periodId]||{},selected=monthlyRow(db,id,ym,cum);
  const list=Object.keys(names).map(k=>monthlyRow(db,k,ym,cum));
  const th=['地区','用电量（亿千瓦时）','采用同比（%）','同比依据','电量反算同比（%）','规上工业增加值同比（%）','增速差（百分点）'];
  const trendRows=[];
  for(let n=11;n>=0;n--){
    const index=(+ym.slice(0,4))*12+(+ym.slice(-2))-1-n;
    const t=Math.floor(index/12)+'-'+String(index%12+1).padStart(2,'0');
    trendRows.push(!validDate.test(t)||(!cum&&!isMonth(t))?{ym:t,kind:'未拆月'}:monthlyRow(db,id,t,cum));
  }
  const focus=cum?null:db.focus[ym],national=list[0];
  const macro=[
    ['规上工业增加值',national.iva,'可比价'],
    ['工业用电量',focus?.rates[0],'工业口径'],
    ['社会消费品零售总额',pane.retailNominalYoYPct,'名义金额'],
    ['剔除汽车的零售额',pane.retailExAutoYoYPct,'名义金额'],
    ['工业出口交货值',pane.indExportDeliveryNominalYoYPct,'名义金额'],
    ['海关货物出口额',pane.customsExportNominalYoYPct,'人民币计价'],
    ['海关进出口总额',pane.customsTradeYoYPct,'进出口合计'],
    ['工业生产者出厂价格',pane.ppiYoYPct??pane.ppiAvgYoYPct,'PPI'],
    ['居民消费价格',pane.cpiYoYPct,'CPI']
  ];
  const current=extra?[
    ['固定资产投资',extra.inv,label(ym,true)+' · 补录'],
    ['房地产开发投资',extra.realty,label(ym,true)+' · 补录'],
    [extra.item,extra.commodity,ym+' 单月 · 补录']
  ].filter(x=>finite(x[1])):[];
  const controls=choice('id','重点地区',Object.entries(names),id)+choice('basis','统计口径',[['m','当月'],['y','年初累计']],cum?'y':'m')+
    choice('ym','统计期',months.slice().reverse().map(x=>[x,label(x,cum)]),ym);
  const display=x=>[x.name,fmt(x.value),sign(x.rate),x.kind,sign(x.calculated),sign(x.iva),sign(x.gap)];
  const delta=selected.gap;
  const summary=date+'，'+selected.name+(finite(selected.rate)?'全社会用电量同比'+pct(selected.rate)+'（'+selected.kind+'）':'暂无可比用电增速')+
    (finite(selected.iva)?'，规上工业增加值同比'+pct(selected.iva):'')+(finite(delta)?'，两者相差 '+sign(delta)+' 个百分点。':'。');
  const units=links([selected.powerSource,selected.ivaSource,db.main[periodId]?.sourceUrl,focus?.url,...(pane.sourceUrls||[])]);
  const limits='全社会用电含服务业、居民和农业等用电，增速差仅作同期对照。1—2月不拆分，累计同比与单月同比不混用。';
  const observations=trendRows.map(x=>[x.ym,x.value,x.rate,x.kind,x.iva,x.gap,x.powerSource,x.ivaSource]);
  const macroRows=[...macro.filter(x=>finite(x[1])),...current];
  const view=cards([['全社会用电量',fmt(selected.value),'亿千瓦时'],['用电同比',pct(selected.rate),selected.kind],['规上工业增加值同比',pct(selected.iva),'同一统计期'],['用电与工业增速之差',sign(delta),'百分点']])+
    block(selected.name+' · 近12个月变化',note(esc(summary))+trend(trendRows,[['rate','全社会用电同比','#006d65'],['iva','规上工业增加值同比','#b25b23']],'近12个月同比趋势')+
      (selected.note?warn(esc(selected.note)):'')+note(limits+' 图中缺期断开。')+
      details('逐月核对资料',table(['统计月','电量','用电同比','依据','工业增加值同比','差值'],trendRows.map(x=>[x.ym,fmt(x.value),pct(x.rate),x.kind,pct(x.iva),sign(x.gap)]))))+
    block(date+' · 全国与南方五省区',table(th,list.map(display))+
      note('优先采用同口径公布同比。反算值按两年原值计算，可能受基数修订影响。各省单列，经营区电量不与五省区加总混用。')+
      details('逐项核对用电和工业来源',list.map(x=>note(x.name+'　'+links([x.powerSource,x.ivaSource])+' '+esc(x.note))).join('')))+
    block('全国宏观指标与用电对照',macroRows.length?table(['指标','同比（%）','口径或另列期间'],macroRows.map(x=>[x[0],sign(x[1]),x[2]]))+
      note('归档指标与所选期间一致。工作补录的投资取年初累计，商品价格取当月。名义金额变化不能直接视为实物产量变化。'):note('当前期间没有对应宏观指标。可切换统计期或补录。'))+
    (energy.length?block('大宗商品价格 · '+ym,table(['品种','统计期','均价','单位','原值反算同比（%）','资料来源'],energy.map(x=>[x[0],x[1],fmt(x[2]),x[3],sign(x[4]),x[5]]))+
      note('旬价按旬末日期标记，月度价格列月均值。采用所选月份，累计视图仍单列该月价格。不同品种、币种和计价单位分别对照。')+details('查看价格来源',note(links(energy.map(x=>x[6]))))):'')+
    extraForm('补录全国投资、房地产及大宗商品价格同比',
      field('inv','固定资产投资累计（%）',extra?.inv)+field('realty','房地产开发投资累计（%）',extra?.realty)+field('item','大宗商品及报价口径',extra?.item,true)+field('commodity','当月均价同比（%）',extra?.commodity),extra,
      '截至 '+ym+'。投资按年初累计，商品价格按当月均价。需同一报价地区、品种和单位。'+basisNotes)+
    note('本期来源　'+units+(extra?'　补录　'+esc(extra.source):''))+
    note('补录新的用电、规上工业增加值与产品产量，请前往<a href="#data/updates">统一数据更新中心</a>。');
  return {code,controls,view,summary,settings:{id,basis:cum?'y':'m',ym},source:[selected.powerSource,selected.ivaSource,extra?.source].filter(Boolean).join(' · ')||'分省月度台账',
    limits,metrics:[metric('全社会用电量',selected.value,'亿千瓦时'),metric('用电同比',selected.rate,'%'),metric('规上工业增加值同比',selected.iva,'%'),metric('用电与工业增速差',delta,'个百分点')],
    csv:[[date,names[id],db.r.edition,limits],th.concat(['用电来源','工业来源','核对说明']),...list.map(x=>[x.name,x.value,x.rate,x.kind,x.calculated,x.iva,x.gap,x.powerSource,x.ivaSource,x.note]),
      [],['统计月','电量','用电同比','依据','工业增加值同比','差值','用电来源','工业来源'],...observations,[],['全国宏观指标','同比（%）','口径'],...macro, ...current,sourceRow([...(pane.sourceUrls||[]),focus?.url,extra?.source]),[],['商品','统计期','均价','单位','原值反算同比（%）','来源','链接'],...energy]};
}
function bars(rows){
  const max=Math.max(.01,...rows.map(r=>Math.abs(r[1]??0)));
  return '<div style="display:grid;gap:.55rem">'+rows.map(([name,v])=>{
    const width=48*Math.abs(v||0)/max;
    return '<div style="display:grid;grid-template-columns:minmax(5.4rem,25%) 1fr 4.5rem;align-items:center;gap:10px;font-size:13px"><span>'+esc(name)+'</span>'+
      '<span style="position:relative;height:15px;background:linear-gradient(to right,#edf3f6 49.7%,#7895a3 49.7% 50.3%,#edf3f6 50.3%)">'+
      '<span style="position:absolute;top:0;bottom:0;left:'+(v<0?50-width:50)+'%;width:'+width+'%;background:'+(v<0?'#b95c25':'#08756d')+'"></span></span>'+
      '<strong style="text-align:right;font-variant-numeric:tabular-nums">'+sign(v,3)+'</strong></div>';
  }).join('')+'</div>';
}
function gapView(rows,state,extras,failed){
  const periods=[...new Set(rows.map(x=>x.period))].sort().reverse(),show=t=>t.length===4?t+'年全年':label(t,true);
  const date=periods.includes(state.date)?state.date:periods.find(x=>x.length===4)||periods[0];
  const group=rows.filter(x=>x.period===date),row=group.find(x=>x.id===state.id)||group.find(x=>x.id==='GD')||group[0];
  const code='gap/'+date+'/'+row.id,extra=extras[code],a=decompose(row,extra),method=row.electric==null?(finite(extra?.electric)?'工作补录':'待补同比'):row.basis;
  const warning=finite(a.levelDiff)&&Math.abs(a.levelDiff)>.00001?'四项合计较总量相差 '+sign(a.levelDiff,3)+' 亿千瓦时。':'';
  const head=['地区','用电同比（%）','电量反算（%）','实际GDP同比（%）','增速差（百分点）','用电弹性','同比依据'];
  const ph=['产业','电量（亿千瓦时）','用电同比（%）','上期权重（%）','贡献（百分点）','增加值同比（%）','结构项（百分点）','强度项（百分点）'];
  const comparison=group.map(x=>{
    const z=extras['gap/'+date+'/'+x.id],data=decompose(x,z);
    return [x.name,data.energy,x.ratio,x.gdp,data.gap,data.elastic,x.electric==null?(z?.electric!=null?'工作补录':'暂缺'):x.basis,...x.origins,z?.source];
  });
  const blockRows=a.rows.map(x=>[x.name,x.value,x.rate,x.weight,x.contribution,x.g,x.structure,x.intensity]);
  const views=a.rows.map(x=>[x.name,fmt(x.value),sign(x.rate),fmt(x.weight),sign(x.contribution,3),sign(x.g),sign(x.structure,3),sign(x.intensity,3)]);
  const points=a.rows.map(x=>[x.name,x.contribution]);points.push(['口径及取整差额',a.residual]);
  const largest=a.ok?a.rows.slice().sort((b,c)=>Math.abs(c.contribution)-Math.abs(b.contribution))[0]:null;
  const summary=show(date)+'，'+row.name+(finite(a.gap)?'全社会用电量同比'+pct(a.energy)+'，实际GDP同比'+pct(a.gdp)+'，增速差 '+sign(a.gap)+' 个百分点。':'可比增速资料不足，未作分解。')+
    (largest?'四分项中，'+largest.name+'对增速差的影响最大，贡献 '+sign(largest.contribution,3)+' 个百分点。':'');
  const canParts=!(row.parts.length===4&&row.parts.every(finite)&&row.rates.length===4&&row.rates.every(finite));
  const limits=(method==='年度公布'?'年度用电同比采用公布口径。':'用电同比口径为'+method+'。')+
    (a.ok?'分项以当期电量和同比反推可比基数，差额另列。':'四分项或总量增速不足时不计算结构贡献。')+
    (a.split?'结构、强度项含补录的分产业实际增速。':'只有同口径分产业实际增速齐备时才拆分结构与强度。');
  const controls=choice('date','统计期',periods.map(t=>[t,show(t)]),date)+choice('id','地区',group.map(x=>[x.id,x.name]),row.id);
  const inputs=(row.electric==null?field('electric','补充公布用电同比（%）',extra?.electric):'')+
    (canParts?parts.map((n,i)=>field('level'+i,n+'电量（亿千瓦时）',extra?.parts?.[i])+field('part'+i,n+'同比（%）',extra?.rates?.[i])).join(''):'')+
    parts.slice(0,3).map((n,i)=>field('g'+i,n+'增加值实际同比（%）',extra?.output?.[i])).join('');
  const view=cards([['全社会用电同比',pct(a.energy),method],['实际GDP同比',pct(row.gdp),show(date)],['增速差',sign(a.gap),'百分点'],['用电弹性',fmt(a.elastic),'用电增速 ÷ 实际GDP增速']])+
    block(row.name+' · 用电增长与经济增长',note(esc(summary))+
      (finite(a.gdp)&&a.gdp<=.1?warn('GDP增速接近零或为负时，弹性不宜直接用于趋势判断。GDP增速绝对值低于0.1%时不列弹性。'):'')+
      (a.ok?bars(points):warn('同版分项电量或增速不全。可切换到广东2025年、全国年度数据，或在下方补录。'))+
      (a.ok?note('条形图为对增速差的贡献，单位为百分点。正值抬高用电增速与GDP增速的差值，负值压低差值。'):'')+
      table(ph,views)+note(esc(warning+limits))+
      (a.ok?note('分项贡献合计 '+sign(a.gap-a.residual,3)+' 个百分点，另有口径及取整差额 '+sign(a.residual,3)+' 个百分点。'):'')+
      (extra?warn('本页含工作补录　'+esc(extra.source)):'')+
      details('查看分解方法和适用边界',note('上期权重为分项隐含上期电量除以总量隐含上期电量。分项贡献等于上期权重乘以分项用电增速与实际GDP增速之差。各项不强制归一，剩余差额单列。')+
        note('补录三次产业增加值实际增速后，结构项等于上期用电权重乘以该产业增加值增速与整体GDP增速之差。强度项等于上期用电权重乘以该产业用电与增加值的增速差。城乡居民单列。这是加法分解，不能据此认定因果关系。')))+
    extraForm('按同一统计期补录分项及实际增加值增速',inputs,extra,
      show(date)+' · '+row.name+'。电量和同比成组填写。产业增加值按不变价口径一次填全三项。'+basisNotes)+
    block(show(date)+' · 横向比较',table(head,comparison.map(x=>[x[0],sign(x[1]),sign(x[2]),sign(x[3]),sign(x[4]),fmt(x[5]),x[6]]))+
      note('增速差按全社会用电同比减实际GDP同比计算。年度两年总量反算与公布同比可能存在差异。没有公布同比的年度不以反算代替。')+
      (failed.length?warn(esc(failed.join('、'))+'的季度序列未读取或未通过校验。年度核对仍可使用。'):'')+
      note(esc([row.note,row.reviewer].filter(Boolean).join('　')))+note('来源　'+links(row.origins)));
  return {controls,view,code,settings:{date,id:row.id},summary,limits,source:[...row.origins,extra?.source].filter(Boolean).join(' · '),
    metrics:[metric('用电增速',a.energy,'%'),metric('实际GDP增速',row.gdp,'%'),metric('增速差',a.gap,'个百分点'),metric('用电弹性',a.elastic,'倍'),metric('分解差额',a.residual,'个百分点')],
    csv:[[show(date),row.name,limits,extra?.source],ph,...blockRows,['未分配差额','','','',a.residual],['分项合计与总量差（亿千瓦时）',a.levelDiff],sourceRow(row.origins),
      [],[...head,'来源与口径'],...comparison.map(x=>[...x.slice(0,7),x.slice(7).filter(Boolean).join(' · ')])]};
}
function chainsView(monitor,research,state,extras){
  const {r,source}=research;
  const intervals=monitor.monthlyMainTable.periods;
  const key=safeRecord(state.chain,chains)?state.chain:'ev',cur=intervals.find(x=>x.periodId===state.period)||intervals[0];
  const periodId=cur.periodId,code='chain/'+key+'/'+periodId;
  const q=chainRows(monitor,periodId,key),extra=extras[code];
  const controls=choice('chain','产业链',Object.entries(chains).map(([id,[n]])=>[id,n]),key)+
    choice('period','全国统计期',intervals.map(t=>[t.periodId,t.periodLabel]),periodId);
  const ph=['产品','统计量','单位','可比产量同比（%）','对应行业增加值同比（%）','行业范围'];
  const eh=['用电环节','电量（亿千瓦时）','同比（%）','增量估算（亿千瓦时）','拉动估算（百分点）','披露情况','归档说明'];
  const product=x=>[x.name,x.level,x.unit,x.rate,x.iva,x.industry];
  const use=x=>[x.name,x.level,x.rate,x.increment,x.pull,x.note,x.raw,x.origin,x.url];
  const related=q.uses.filter(x=>x.link),observed=related.filter(x=>finite(x.rate));
  const focus=q.products.find(x=>finite(x.rate)),lead=observed[0];
  const summary=cur.periodLabel+'，'+q.title+'相关环节中，'+(focus?focus.name+'产量同比'+pct(focus.rate)+'。':'未匹配到同口径产品产量同比。')+
    (lead?lead.name+'用电同比'+pct(lead.rate)+'。':'未匹配到同口径细分行业用电同比。')+
    (extra?'工作补录显示，'+extra.name+'用电同比'+pct(growth(extra.current,extra.last))+'。':'');
  const limits='实物产量、行业增加值和行业用电分别列示。不同环节可能存在统计交叉，不加总为全产业链用电。';
  const trendRows=source.sector.focus.filter(x=>x.ym<=periodId.slice(0,4)+'-'+(periodId.endsWith('full')?'12':periodId.slice(-2)))
    .slice(-12).map(x=>({ym:x.ym,charge:x.rates[2],internet:x.rates[3],url:x.url}));
  const gxGroup=source.sector.groups.find(x=>x.id==='gx'),gxArea=r.areas.gx;
  const gxMonths=[...new Set([...(gxGroup?.history||[]),...(gxArea?.parts||[])].map(x=>x.ym))].filter(t=>gxRows(gxGroup,gxArea,t)).sort().reverse();
  const ym=gxMonths.includes(state.gx)?state.gx:gxMonths[0];
  const gx=ym?gxRows(gxGroup,gxArea,ym):null;
  const gh=['广西分项','当月电量','上年同月电量','反算同比（%）','增量','拉动（百分点）'];
  const gRows=gx?[...gx.selected,...gx.other].map(x=>[x.name,x.value,x.last,x.rate,x.delta,x.pull]):[];
  const extraRate=extra?growth(extra.current,extra.last):null;
  const view=cards([['产品产量同比',focus?pct(focus.rate):'—',focus?.name||'本期未匹配'],['用电增速',lead?pct(lead.rate):'—',lead?.name||'细分行业未单列'],
    ['对全国用电拉动',lead?sign(lead.pull,3):'—','百分点 · 按同口径增量估算']])+
    block(q.title+' · '+cur.periodLabel,note(esc(summary))+
      (q.products.length?table(ph,q.products.map(x=>[x.name,fmt(x.level),x.unit,sign(x.rate),sign(x.iva),x.industry])):note('本期对照表未列此产业链的实物产品。'))+
      (related.length?table(eh,related.map(x=>[x.name,fmt(x.level),sign(x.rate),sign(x.increment),sign(x.pull,3),x.note,x.raw])):note('全国表未单列该行业用电，不能用第二产业总量代替。'))+
      note(limits+' 增量为本期电量减去按公布同比反推的上年同期电量。拉动为该增量除以同期全国隐含基数，单位为百分点。')+
      (extra?warn('工作补录　'+esc(extra.name)+'本期用电 '+fmt(extra.current)+' 亿千瓦时，上年同期 '+fmt(extra.last)+' 亿千瓦时，同比 '+pct(extraRate)+'。来源　'+esc(extra.source)):'')+
      note('归档来源　'+links([cur.sourceUrl,q.productUrl,...related.flatMap(x=>[x.origin,x.url])])))+
    extraForm('补录同口径的全国行业用电量',field('name','用电环节及统计范围',extra?.name,true)+field('current','本期（亿千瓦时）',extra?.current)+field('last','上年同期（亿千瓦时）',extra?.last),extra,
      q.title+' · '+cur.periodLabel+'。同一环节、同一统计范围，两期同时填写。'+basisNotes)+
    block('全国重点工业品与新动能用电',table(eh,q.uses.map(x=>[x.name,fmt(x.level),sign(x.rate),sign(x.increment),sign(x.pull,3),x.note,x.raw]))+
      note('互联网数据服务、全口径算力中心与信息传输软件大类的统计范围不同。混合口径仅保留资料原述。')+
      (trendRows.length?details('核对充换电和互联网数据服务月度用电同比',trend(trendRows,[['charge','充换电服务业','#006d65'],['internet','互联网数据服务','#b25b23']],'按月披露的新动能用电同比')+
      note('趋势图按月列示，不将累计增速拆成当月数。'+links(trendRows.map(x=>x.url)))):'')+
      details('查看全部12类工业品',table(ph,chainRowsAll(monitor,periodId).map(x=>[x.name,fmt(x.level),x.unit,sign(x.rate),sign(x.iva),x.industry]))+
        note('工业品按国家统计局可比同比，未披露期不反算。来源　'+links([q.productUrl,...q.uses.map(x=>x.url)]))))+
    (gx?block('广西 · 七个工业行业的实际用电对照',
      '<div class="lr-controls">'+choice('gx','广西独立统计月',gxMonths.map(t=>[t,t]),ym)+'</div>'+
      note(ym+' 广西全社会用电 '+fmt(gx.total)+' 亿千瓦时，按两期原值反算增长 '+pct(gx.allGrowth)+'。下图按对全社会用电增速的拉动绝对值排序。')+
      bars(gx.selected.map(x=>[x.name,x.pull]))+table(gh,gRows.map(x=>[x[0],fmt(x[1]),fmt(x[2]),sign(x[3]),sign(x[4]),sign(x[5],3)]))+
      note('电量和增量单位为亿千瓦时。四项及工业细分合计与总增量相差 '+sign(gx.residual,3)+' 亿千瓦时。广西单月独立列示，不外推全国或其余省区。来源　'+links(gx.origins))):'');
  return {code,controls,view,settings:{chain:key,period:periodId,gx:ym||''},summary,limits,
    source:[cur.sourceName,cur.sourceUrl,q.productUrl,...observed.map(x=>x.url||x.origin),extra?.source].filter(Boolean).join(' · '),
    metrics:[metric('已匹配细分用电增速的环节数量',observed.length,'项'),metric((focus?.name||'产品')+'产量同比',focus?.rate,'%'),metric((lead?.name||'行业')+'用电同比',lead?.rate,'%'),metric('估算拉动',lead?.pull,'个百分点'),metric(extra?.name||'补录用电增速',extraRate,'%')],
    csv:[[q.title,cur.periodLabel,limits],ph,...chainRowsAll(monitor,periodId).map(product),sourceRow([q.productUrl]),[],eh.concat(['机构','来源链接']),...q.uses.map(use),sourceRow([cur.sourceUrl]),[],
      ...(extra?[['工作补录','本期电量','上年同期电量','同比（%）','来源'],[extra.name,extra.current,extra.last,extraRate,extra.source],[]]:[]),
      ['独立统计月','充换电用电同比（%）','互联网数据服务用电同比（%）','来源'],...trendRows.map(x=>[x.ym,x.charge,x.internet,x.url]),[],
      ...(gx?[[ym,'广西 · 亿千瓦时',...gx.origins],gh,...gRows,['分项增量与总增量差额',gx.residual]]:[])]};
}
function chainRowsAll(monitor,periodId){
  return monitor.industrialProductsComparison.products.map(x=>{
    const r=x.periods[periodId]||{};
    return {id:x.id,name:x.name,unit:x.unit,industry:x.mappedIndustry,level:num(r.output),rate:num(r.officialComparableYoYPct),iva:num(r.industryVaYoYPct)};
  });
}
// 恢复研究包时与页面提交时执行相同的来源、统计期和已披露分项核对。
function verifyScope(round,key,extra,records){
  if(round===38){
    check(/^macro\/20\d\d-(0[2-9]|1[012])$/.test(key),'请核对宏观指标统计期。');
  }else if(round===40){
    const [tag,id,date]=key.split('/');
    check(tag==='chain'&&Object.hasOwn(chains,id)&&date,'请核对行业及统计期。');
  }else{
    const row=records.find(x=>'gap/'+x.period+'/'+x.id===key);
    check(row,'未找到匹配的地区与统计期。');
    check(extra.electric==null||row.electric==null,'已有用电同比，不能重复补录。');
    if(extra.parts){
      const agrees=(list,base)=>list.every((x,i)=>!finite(base[i])||base[i]===x);
      check(agrees(extra.parts,row.parts)&&agrees(extra.rates,row.rates),'请保留表内已经公布的分项电量和同比。');
      check(finite(row.total)&&Math.abs(extra.parts.reduce((n,x)=>n+x,0)-row.total)<=Math.max(.05,row.total*.001),'补录四项合计与所选总量不符，请核对单位和统计期。');
    }
  }
  return extra;
}
function formData(form,round){
  const raw={};
  for(const el of Array.from(form.elements))if(el.name)raw[el.name]=el.value.trim();
  if(round===39){
    raw.parts=parts.map((_,i)=>raw['level'+i]);raw.rates=parts.map((_,i)=>raw['part'+i]);raw.output=parts.slice(0,3).map((_,i)=>raw['g'+i]);
  }
  return validateExtra(round,raw);
}
const protect=v=>typeof v==='string'&&/^\s*[=+@\-\t\r]/.test(v)?"'"+v:v??'';
async function mount(host,ctx){
  const round=ctx.round,title=roundNames[round];
  const [research,monitor,south,annual,iva]=await Promise.all([ctx.research(),ctx.json('data/econ/power-economy-monitor.json'),
    round===40?null:ctx.json('data/econ/south-monthly-sources.json'),round===39?ctx.json('data/econ/annual-review.json'):null,
    round===38?ctx.read('data/forecast/national-industry-growth.csv').catch(()=>''):'']);
  const db=round===40?null:monthlyBase(research,monitor,south,iva),missing=[],series={};
  if(db)db.priceSeries=root.LabIntelData?.energy?.series||[];
  let records=[];
  if(round===39){
    await Promise.all(Object.entries(gdpCodes).map(async([id,code])=>{
      try{
        const raw=await ctx.read('assets/lab-series/points/'+code+'.csv');
        const data=readGDP(raw,code);check(Object.keys(data).length,'无数据');series[id]=data;
      }catch{missing.push(names[id])}
    }));
    records=annualRows(annual).concat(quarterRows(db,series)).sort((a,b)=>a.period===b.period?Object.keys(gdpCodes).indexOf(a.id.toLowerCase())-Object.keys(gdpCodes).indexOf(b.id.toLowerCase()):b.period.localeCompare(a.period));
  }
  const saved=ctx.get(round)||{};
  let state={...saved},extras={},rejected=false,dirty=false;
  for(const [k,v] of Object.entries(saved.extras||{})){
    if(!/^(?:chain|macro|gap)\/[\w/-]{1,50}$/.test(k)){rejected=true;continue}
    try{extras[k]=verifyScope(round,k,validateExtra(round,v),records)}catch{rejected=true}
  }
  function render(info=''){
    const page=round===38?monitorView(db,state,extras):round===39?gapView(records,state,extras,missing):chainsView(monitor,research,state,extras);
    state=page.settings;dirty=false;
    host.innerHTML='<div class="lr-controls">'+page.controls+'</div>'+
      '<div class="lr-actions"><button type="button" class="lr-primary" data-pe-action="publish">加入简报素材</button><button type="button" data-pe-action="csv">导出本页核对表</button>'+
      [38,39,40].filter(n=>n!==round).map(n=>ctx.link(n,roundNames[n])).join('')+'</div>'+
      '<p role="status" aria-live="polite" data-pe-message>'+esc(info)+'</p>'+
      (rejected?warn('部分补录字段未通过校验，已排除，请核对原始记录。'):'')+page.view;
    function message(s){const el=host.querySelector('[data-pe-message]');if(el)el.textContent=s}
    function persist(change,more,feedback=''){
      ctx.set(round,{...change,extras:more});state=change;extras=more;render(feedback);
    }
    host.oninput=e=>{if(e.target.closest?.('[data-pe-extra]'))dirty=true};
    host.onchange=e=>{
      const key=e.target.dataset.peSelect;if(!key)return;
      if(dirty){e.target.value=state[key];message('有未应用的补录，请先核对并应用。');return}
      const next={...state,[key]:e.target.value};
      if(key==='date'&&!records.some(x=>x.period===next.date&&x.id===next.id))next.id='GD';
      if(key==='basis'&&next.basis==='m'&&!isMonth(next.ym))next.ym=db.months.filter(isMonth).at(-1);
      try{persist(next,extras)}catch(err){message(err.message)}
    };
    host.onsubmit=e=>{
      if(!e.target.hasAttribute('data-pe-extra'))return;
      e.preventDefault();
      try{
        const extra=verifyScope(round,page.code,formData(e.target,round),records);
        persist(state,{...extras,[page.code]:extra},'补录已应用。原始资料保留，补录仅在本次研究中使用。');
      }catch(err){const target=e.target.querySelector('[data-pe-error]');if(target)target.textContent=err.message}
    };
    host.onclick=async e=>{
      const key=e.target.closest?.('[data-pe-action]')?.dataset.peAction;
      if(!key)return;
      try{
        if(key==='discard'){render('已放弃未应用的输入。');return}
        if(key==='clear'){
          const next={...extras};delete next[page.code];persist(state,next,'已移除本期补录。');return;
        }
        if(dirty){message('请先核对并应用补录，再导出或加入简报。');return}
        if(key==='csv'){
          ctx.csv(title+'.csv',page.csv.map(row=>row.map(protect)));
          message('已生成当前筛选口径的核对表。');return;
        }
        if(key==='publish'){
          ctx.set(round,{...state,extras});
          await ctx.publish(round,{title,summary:page.summary,metrics:page.metrics.filter(x=>finite(x.value)),source:page.source,limits:page.limits});
          message('已加入简报素材。更新口径或补录后，请重新加入。');
        }
      }catch(err){message(err.message)}
    };
  }
  render();
}
const api={mount,pricesAt,monthlyBase,monthlyRow,annualRows,quarterRows,readGDP,decompose,chainRows,gxRows,validateExtra,elasticity};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabStageEconomy=api;
})(typeof window!=='undefined'?window:globalThis);
