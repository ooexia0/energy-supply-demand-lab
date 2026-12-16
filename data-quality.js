/* 统一数据更新中心。统计期、资料日期、采集状态分别存放。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const F=node?require('./rolling-forecast'):root.RollingForecast;
const I=node?require('./indicator-register'):root.IndicatorRegister;
const S=node?require('./research-scenarios'):root.ResearchScenarios;
const groups=['用电需求','宏观经济','高频指标','气象水情','电力供应','一次能源','电力市场','双碳指标'];
const names=I.regions;
const areas={gd:'44',gx:'45',yn:'53',gz:'52',hn:'46'};
const routes={'load/tracking/balance':'供需实绩回测','load/national':'全国预测','load/monthly':'五省区预测','load/sector':'分行业预测','load/industry':'产业检验',
 'load/projects':'项目核算','load/climate':'气温分解','load/cities':'多城气温','load/scenarios':'研究情景',
 'tools/security':'迎峰平衡','tools/midlong-forecast/CSG':'中长期对账','tools/forecast':'月度情景','tools/fuel':'燃料测算',
 'tools/flex-demand/compare':'资源组合','tools/green-power-carbon/compare':'购电与排放','supply/weather':'气象监测',
 'econ/south':'电力看经济','econ':'经济监测','energy':'能源量价','supply':'供给监测','supply/south-econ':'分省发电','atlas':'省区图集','data/sources-nav':'来源导航'};
const types={用电:['load/monthly','load/scenarios','tools/forecast','tools/security','tools/midlong-forecast/CSG'],
  工业:['load/industry'],气温:['load/climate','load/cities','load/monthly','load/scenarios'],分项:['load/sector']};
function linksFor(x){
  if(x.kind==='参考')return [I.definitions.find(d=>d.code===x.code).route];
  if(x.kind==='用电'&&x.id==='cn')return ['load/national',...types.用电.slice(1)];
  if(x.kind==='气温'&&x.id==='cn')return ['load/climate','load/national','load/scenarios'];
  return types[x.kind]||[];
}
const label=t=>R.pair(t)?t.slice(0,4)+' 年 1—2 月':t;
function history(events,edition){
  const seen=new Map();
  const included=x=>edition==='latest'||(edition!=='base'&&x.published<=edition);
  const rows=events.slice().sort((a,b)=>a.published.localeCompare(b.published)).map(x=>{
    const entry={x,prior:seen.get(x.key),included:included(x)};
    seen.set(x.key,x);
    return entry;
  });
  const selected=new Set();
  for(const v of rows.slice().reverse()){
    v.active=v.included&&!selected.has(v.x.key);
    if(v.included)selected.add(v.x.key);
  }
  return rows.reverse();
}
function valueOf(x){
  if(!x)return '—';
  if(x.kind==='参考')return x.value+' '+x.unit;
  if(x.kind==='工业')return '增加值同比 '+x.iva+'%，产量 '+x.output;
  if(x.kind==='气温')return '制冷 '+x.dd[0]+'，采暖 '+x.dd[1];
  if(x.kind==='分项')return x.values.join(' / ');
  return (x.actual==null?'':'单月 '+x.actual+'，')+'累计 '+x.ytd;
}
function describe(x){
  return [names[x.id],x.name||x.kind,x.site,x.kind!=='气温'&&x.kind!=='参考'?label(x.ym):x.ym].filter(Boolean).join(' ');
}
function energySource(id,prov){
  if(prov)return id.endsWith('-hydro-monthly')?'ember-monthly':id.endsWith('-hydro-yearly')?'ember-yearly':
    id.endsWith('-coal-year')?'nbs-coal-yearbook':id.endsWith('-year')?'nbs-annual':id;
  return id==='intl-brent'?'brent':id==='intl-henry'?'henry':id.startsWith('intl-')?'worldbank':
    id==='cn-price-crude-import'?'cn-crude-import':id.startsWith('cn-price-')?'cn-prices':
    id.startsWith('cn-')?'cn-production':'owid';
}
const topicGroup={'用电与行业':0,'发电量':4,'经济活动':1,'气象':3,'电源装机':4,'最大发电出力':4,
  '一次能源生产与进口':5,'燃料价格':5,'燃料供应与转换':5,'煤炭运输':2,'电煤库存与日耗':2};
const safe=x=>typeof x==='string'&&/^https?:\/\/[^\s"'<>]+$/i.test(x)?x:'';
function analyse(r,context,assets,date=I.today()){
  const {source,publicRows,local,observations=[]}=context;
  const log=history([...publicRows,...local,...observations],r.edition);
  const touched=new Set(log.filter(x=>x.active&&x.prior).map(v=>v.x.key));
  const refs=I.selected(observations,r.edition);
  const rows=[],tasks=[],closed=I.closed(/^\d{4}-\d\d-\d\d$/.test(r.edition)&&r.edition<date?r.edition:date),status=[];
  const series=assets.catalog?.series||[];
  const lookup=new Map(series.map(x=>[x.code,x]));
  const sites=new Map((assets.sites?.sites||[]).map(x=>[x.id,x]));
  const details=(id)=>sites.get(id)||{};
  function add(group,name,region,period,value,unit,info={}){
    const row={group:groups[group],name,region,period:period||'',value:value??null,unit:unit||'',freq:'月度',
      mode:'监测',source:'未注明',published:'',checked:'',reason:'',state:'已收录',routes:[],...info};
    row.url=safe(info.url);
    if(row.mode==='滚动'){
      if(row.key&&touched.has(row.key))row.revised=true;
      if(row.local)row.state=row.revised?'已修订':'已补录';
    }
    if(row.value===null&&!['索引','待接入'].includes(row.mode)&&!row.reason){
      row.reason='缺少可用数值';row.state='缺值';
    }
    if(row.reason)tasks.push(row);
    rows.push(row);
    return row;
  }
  function live(rec,kind,id,sourceName,url,extra={}){
    return {mode:'滚动',key:rec?.key,local:!!rec?.key&&localKeys.has(rec.key+'/'+rec.published),
      published:rec?.published||'',source:rec?.key?rec.origin:sourceName,
      url:rec?.key?safe(rec.origin):url,routes:linksFor({kind,id}),...extra};
  }
  const localKeys=new Set(local.map(t=>t.key+'/'+t.published));
  const currentPeriod=closed.endsWith('-01')?R.shift(closed,-1):closed;
  const review=F.review(r);
  const targets=review.map(p=>p.t).concat([currentPeriod]).sort().at(-1);
  for(const p of review){
    const {id,t,latest:q}=p,reg=names[id],a=r.areas[id],cn=id==='cn';
    const m=source.monthly.regions.find(x=>x.id===id);
    const raw=lookup.get(m?.monthlyId);
    const lag=t<targets;
    const why=lag?(R.provinces.some(i=>r.areas[i].asOf>t)?'进度落后，':'请跟进，')+'下一期为 '+label(R.next(t)):'';
    const basis=cn?'国家能源局等公开资料':(raw?.source||'分省归档月表')+'（'+m.monthlyId+' / '+m.ytdId+'）';
    const note=cn?'全国与分省独立更新。':('五省区共同期 '+r.common+'，单省按本省最新期计算。未另计线损。');
    const common=live(q,'用电',id,basis,cn?q.origin:'',{note,checked:cn?'':!q.key?source.monthly.sourceUpdated:''});
    const item=add(0,'全社会用电量'+(R.pair(t)?'（1—2 月合计）':q.residual?'（累计差分）':'（单月）'),reg,t,F.volume(q),'亿千瓦时',
      {...common,...(lag?{reason:why,state:t<r.last?'待补齐':'待跟进'}:{})});
    if(item.reason)item.state=t<r.last?'待补齐':'待跟进';
    add(0,'全社会用电量（累计）',reg,t,q.ytd,'亿千瓦时',common);
    const g=source.sector.groups.find(x=>x.id===id);
    if(g){
      const end=[...g.history,...a.parts].sort((x,y)=>x.ym.localeCompare(y.ym)).at(-1);
      const why=p.need.length?'与用电量相比缺少 '+p.need.map(label).join('、'):end.ym>t?'分项领先用电总量，待总量核对':'';
      g.names.forEach((name,i)=>{
        const z=add(0,name+'用电量',reg,end.ym,end.values[i],'亿千瓦时',
          live(end,'分项',id,g.source,end.url,{note:'1—2 月合计，其他月份为单月。分项整组校验。',reason:i===0?why:''}));
        if(why){z.state='待补齐';z.note=why+'。'+z.note}
      });
    }
    if(!cn){
      const model=source.industry.regions.find(x=>x.id===id);
      const end=[...model.facts,...a.current.filter(x=>x.kind==='工业')].sort((x,y)=>x.ym.localeCompare(y.ym)).at(-1);
      const why=p.industry.length?'与用电量相比工业资料缺 '+p.industry.join('、'):'';
      const info=live(end,'工业',id,lookup.get(model.ivaId)?.source||'工业月表','',{note:'3—12 月单月，校验产业与用电的关系，不自动替换总量。'});
      const iva=add(1,'规上工业增加值同比',reg,end.ym,end.iva,'%',{...info,reason:why});
      const prod=add(2,model.product+'产量',reg,end.ym,end.output,model.unit,{...info,source:end.key?end.origin:lookup.get(model.productId)?.source||'工业产量表 '+model.productId,
        checked:end.key?'':source.industry.outputDate});
      if(why){iva.state=prod.state='待补齐';prod.note=why}
    }
    const area=source.cities.regions.find(x=>x.id===id);
    for(const site of cn?['十城加权']:area.sites.map(x=>x.name)){
      const series=F.station(r,id,cn?undefined:site);
      const end=[...series.keys()].sort().at(-1),ref=a.current.find(x=>x.kind==='气温'&&x.ym===end&&x.site===site);
      const gaps=[];
      const start=cn?source.climate.metEnd:source.cities.metEnd;
      for(let m=R.shift(start,1);m<=t||m<=end;m=R.shift(m,1))if(!series.has(m))gaps.push(m);
      const info=live(ref,'气温',id,cn?'全国十城加权气温归档':'多城市气温归档','',
        {note:'日均温高于 24℃ 计制冷，低于 18℃ 计采暖。1 月与 2 月分别记录。'});
      if(!cn&&site!==area.sites[0].name)info.routes=['load/cities'];
      const why=gaps.length?'缺完整气象月份 '+gaps.join('、'):end<closed?'待核实下一完整月 '+R.shift(end,1):'';
      for(const [k,name] of ['制冷度日','采暖度日'].entries()){
        const v=add(3,site+' '+name,reg,end,series.get(end)?.[k],'℃·日',{...info,reason:k?'':why});
        if(why){v.state=gaps.length?'待补齐':'待跟进';v.note=why}
      }
    }
  }
  const warnings=r.warnings.filter(x=>x.key);
  for(const q of warnings)tasks.push({group:groups[0],name:'累计与单月核对',state:'待核差额',mode:'滚动',region:names[q.id],period:q.ym,
    reason:'累计差分减单月 '+Number(q.gap.toFixed(4))+' 亿千瓦时，核实修订或统计口径。',routes:['load/updates']});
  for(const [id,block] of [['energy',assets.energy],['provinces',assets.provinces]]){
    const prov=id==='provinces';
    if(!block?.series)continue;
    for(const s of block.sync?.sources||[])status.push({...s,group:prov?'分省量价':'国内外量价'});
    for(const s of block.series){
      const x=s.points.at(-1),sid=energySource(s.id,prov);
      const sync=block.sync?.sources?.find(a=>a.id===sid);
      const err=sync?.status==='error';
      const state=err?'采集异常':sync?.status==='archive'?'按期归档':'已收录';
      add(s.id.includes('-hydro-')?4:5,s.name,s.region,x?.period,x?.value,s.unit,{
        freq:s.frequency,source:s.sourceName,url:x?.url||s.sourceUrl,checked:sync?.lastAttempt||'',published:x?.published||'',
        state,note:[s.basis,err?'上次成功 '+(sync.lastSuccess||'未列'):'',sync?.message].filter(Boolean).join(' '),
        reason:err?'最近一次未获取新值，保留原观测。核实来源后再使用。':'',routes:s.id.includes('hydro')?['supply/south-econ']:['energy'],code:s.id
      });
    }
  }
  for(const x of series){
    const g=topicGroup[x.topic]??2,raw=assets.points?.[x.code];
    const why=raw?.issues?.join('、')||(raw&&raw.period!==x.end?'末期与目录不符':assets.points&&!Number.isFinite(raw?.value)?'未找到末期观测':'');
    const hasValue=!why&&Number.isFinite(raw?.value);
    add(g,x.name,x.region,x.end,hasValue?raw.value:null,x.unit,{mode:hasValue?'历史序列':'索引',freq:x.frequency,source:x.source,
      code:x.code,state:why?'待核对':hasValue?'按期归档':'仅索引',reason:why,
      note:x.topic+'，'+x.start+' 起共 '+x.count+' 条。末期来自序列目录，不表示当天发布。'+(x.note||''),routes:['series/'+x.code]});
  }
  for(const st of assets.weather?.stations||[]){
    const wx=assets.weather,common={source:wx.source,url:wx.sourceUrl,checked:wx.updatedAt?.slice(0,10),routes:['supply/weather']};
    add(3,st.name+' 日均气温',st.province,st.latestObsDate,st.latestObsTemp,'℃',{...common,freq:'日度',note:'取最近实况日，不采用未来预报。'});
    const month=st.monthly?.filter(m=>m.partial===false&&m.ym<=closed).at(-1);
    if(month)add(3,st.name+' 降水距平',st.province,month.ym,month.precipAnomPct,'%',{...common,note:'仅用完整月份。降水距平不等同于来水距平。'});
  }
  const gen=assets.generation?.frequencies?.monthly;
  if(gen?.periods?.length)for(const [id,code] of Object.entries(areas)){
    for(const [k,n] of Object.entries({total:'总发电量',solar:'太阳能',wind:'风电',nuclear:'核电',coalpower:'煤电'})){
      const levels=gen.metrics[k]?.[code];
      if(!levels||!levels.some(Number.isFinite))continue;
      add(4,n==='总发电量'?n:n+'发电量',names[id],gen.periods.at(-1),levels[gen.periods.length-1],assets.generation.unit,
        {source:'Ember 中国分省电力数据库',url:gen.raw,routes:['supply/south-econ'],note:'沿用分省发电数据源口径，水电单列于分省监测序列。'});
    }
  }
  for(const r0 of assets.annual?.rows||[]){
    if(!Number.isFinite(r0.gdpGrowth)||assets.annual.rows.some(x=>x.region===r0.region&&x.year>r0.year&&Number.isFinite(x.gdpGrowth)))continue;
    add(1,'地区生产总值实际增速（年度核对）',r0.region,String(r0.year),r0.gdpGrowth,'%',
      {freq:'年度',source:r0.gdpSource,url:r0.gdpUrl,routes:['econ/south'],note:r0.decision||''});
  }
  const econ=assets.econ,ipc=econ?.industrialProductsComparison;
  for(const p of ipc?.products||[]){
    const period=Object.keys(p.periods).filter(q=>/^20\d\d-\d\d$/.test(q)&&Number.isFinite(p.periods[q]?.output)).sort().at(-1);
    if(period)add(2,p.name+'产量','全国',period,p.periods[period].output,p.unit,{source:ipc.sourceName,
      checked:econ.updatedAt,note:p.mappedIndustry,routes:['econ']});
  }
  for(const x of source.project.plan)add(0,x.name,'广东',x.start,null,'', {mode:'项目计划',freq:'按项目',state:'计划投产',
    published:x.issued,url:x.url,source:'项目公开资料',value:'计划 '+x.start,note:'投产月份为方案假设，未作为已投产实绩。',routes:['load/projects']});
  const atlas=assets.atlas;
  if(atlas)for(const [id,code] of Object.entries(areas)){
    const p=atlas.provinces?.[code];
    if(p&&Number.isFinite(p.cleanPct))add(7,'清洁发电占比（比选基期）',names[id],'2025',p.cleanPct,'%',
      {freq:'年度',source:'站内分省供需图集',note:'用于购电与排放情景。清洁发电占比不能代替非化石能源消费占比或度电排放。',routes:['tools/green-power-carbon/compare','atlas']});
  }
  for(const spec of I.definitions){
    const byRegion=new Map();
    for(const x of refs)if(x.code===spec.code){
      const key=x.id+'/'+(x.plant||'');
      if(!byRegion.has(key)||x.ym>byRegion.get(key).ym)byRegion.set(key,x);
    }
    if(!byRegion.size)byRegion.set('','');
    for(const x of byRegion.values()){
      const id=x.id||'';
      const s=details(spec.site==='exchange'?I.exchange[id||'sum']:spec.site);
      const updated=x&&touched.has(x.key);
      add(groups.indexOf(spec.group),x.name||spec.name,names[id]||'地区可选',x.ym,x.value,spec.unit,{freq:spec.freq+'度',
        source:x.origin||s.name||'待提供原始来源',url:x?safe(x.origin):s.url,mode:x?'参考补录':'待接入',code:spec.code,
        state:x?(updated?'已修订':'已补录'):'待接入',revised:!!updated,local:!!x,published:x.published||'',
        note:x?'仅用于研究比对，不自动改写模型参数。':'当前没有填报值，链接为资料检索入口。按参考模板注明来源及口径。',routes:[spec.route]});
    }
  }
  return {rows,tasks,status,log,review,warnings,closed,target:targets};
}
// 对两份资料使用同一研究方案，跨年时只比较相同自然年。年度电量均不另加线损。
function impact(before,after,options,bench,api){
  const rows=[];
  const add=(label,a,b,unit='亿千瓦时',note='')=>rows.push({label,a,b,unit,note,delta:
    Number.isFinite(a)&&Number.isFinite(b)?b-a:null});
  for(const id of ['cn','sum',...R.provinces]){
    const prev=S.calculate(before,options,id),now=S.calculate(after,options,id);
    const yr=R.year(prev.asOf),y=R.year(now.asOf);
    for(const k of [y,y+1]){
      const old=k===yr?prev.current:k===yr+1?prev.future:null;
      add((id==='sum'?'五省区合计':names[id])+' '+k+' 年用电量',old,k===y?now.current:now.future,'亿千瓦时',
        prev.asOf+' → '+now.asOf+(old===null?'，原资料无同年预测':''));
    }
  }
  if(bench&&api){
    const a=S.energyBalance(before,options,bench,api),b=S.energyBalance(after,options,bench,api);
    const region=names[options.supply];
    const old=new Map(a.fcRows.map(v=>[v.ym,v]));
    for(const m of b.fcRows)add(region+' '+m.ym+' 待替代电量',old.get(m.ym)?.energy.coal.pending??null,m.energy.coal.pending,
      '亿千瓦时',old.has(m.ym)?'仅比较相同月份':'新增月份');
    add(region+' '+b.summerYear+' 年夏季晚峰余量',a.summerYear===b.summerYear?a.effectiveBalanceGapWanKw:null,
      b.effectiveBalanceGapWanKw,'万千瓦','已扣除备用');
    const u=S.regional(before,options,bench,api),v=S.regional(after,options,bench,api);
    for(const [i,f] of v.comparison.entries()){
      const desc=options.anchor?'采用滚动衔接':'使用独立外推';
      add(f.year+' 年区域电量',u.comparison[i].area,f.area,'亿千瓦时',desc);
      add(f.year+' 年分省合计',u.comparison[i].five,f.five,'亿千瓦时',desc);
    }
  }
  return rows;
}
// 对照版与当前版选中记录的差集。仅标出需要核对的计算，不把旁证当作模型输入。
function affected(before,after,o){
  const old=new Map(before.chosen.map(x=>[x.key,x])),next=new Map(after.chosen.map(x=>[x.key,x]));
  const targets=new Map();
  const add=(route,x)=>{if(!targets.has(route))targets.set(route,new Set());targets.get(route).add(names[x.id]+'·'+x.kind)};
  for(const key of new Set([...old.keys(),...next.keys()])){
    const a=old.get(key),b=next.get(key),x=b||a;
    if(a?.published===b?.published)continue;
    const national=x.id==='cn';
    if(x.kind==='工业'){add('load/industry',x);continue}
    if(x.kind==='分项'){add('load/sector',x);continue}
    if(x.kind==='气温'){
      if(!national)add('load/cities',x);
      if(!national&&after.source.cities.regions.find(z=>z.id===x.id).sites[0].name!==x.site)continue;
      add('load/climate',x);
    }
    add(national?'load/national':'load/monthly',x);
    if(!national&&x.kind==='用电')add('load/projects',x);
    add('load/scenarios',x);
    if(x.id===o.supply){add('tools/forecast',x);add('tools/security',x)}
    if(o.anchor&&(national||x.ym<=(before.common>after.common?before.common:after.common)))add('tools/midlong-forecast/CSG',x);
  }
  return [...targets].map(([route,reasons])=>({route,reason:[...reasons].join('、')}));
}
function filtered(rows,{group='',region='',state='',query=''}={}){
  const words=query.trim().toLowerCase().split(/\s+/);
  return rows.filter(x=>(!group||x.group===group)&&(!region||x.region.includes(region))&&
    (!state||x.state===state||x.mode===state||state==='待办'&&x.reason||state==='本地'&&x.local)&&
    words.every(k=>[x.name,x.code,x.region,x.source,x.note,x.reason,x.period,...(x.routes||[]).map(r=>routes[r]||r)].join(' ').toLowerCase().includes(k)));
}
function csv(rows){
  return R.encode(rows.map(row=>row.map(x=>typeof x==='string'&&/^\s*[=+\-@]/.test(x)?"'"+x:x)));
}
function exportRows(list,edition){
  return csv([['资料版本','类别','指标','地区','频率','统计期或计划期','数值','单位','发布日期或资料日期','采集或核对日','状态','用途','来源','链接','代码','待办','口径','关联页面'],
    ...list.map(x=>[edition,x.group,x.name,x.region,x.freq,x.period,x.value,x.unit,x.published,x.checked,x.state,x.mode,
      x.source,x.url,x.code,x.reason,x.note,x.routes.map(r=>'#'+r).join(' / ')])]);
}
// 月度增量按指标、地区、统计期、站点、资料日期逐项核对。保留原始台账，整批过检后才交给现有预览。
function monthlyBatch(text,ctx,day=I.today()){
  if(ctx.pending)throw Error('请先完成当前批次核对，或取消后重新读取。');
  if(typeof text!=='string'||text.length>3000000)throw Error('请选择 3 MB 以内的月度 CSV 文件。');
  const items=R.decode(text,ctx.source);
  if(!items.length)throw Error('仅有空白模板。请填入已核实的数值、资料日期和来源。');
  const prior=[...(ctx.publicRows||[]),...(ctx.local||[])],versions=new Map(),last=new Map();
  const id=x=>x.key+'/'+x.published;
  const same=(a,b)=>JSON.stringify([a.actual,a.ytd,a.iva,a.output,a.dd,a.values])===JSON.stringify([b.actual,b.ytd,b.iva,b.output,b.dd,b.values]);
  for(const x of prior){
    versions.set(id(x),x);
    if(!last.has(x.key)||last.get(x.key).published<x.published)last.set(x.key,x);
  }
  const details=[],accepted=[],counts={added:0,revised:0,repeat:0,conflict:0};
  const existing=new Set(versions.keys());
  for(const x of items.slice().sort((a,b)=>a.published.localeCompare(b.published))){
    const old=versions.get(id(x)),prev=old||last.get(x.key);
    let state,reason;
    if(x.published>day){state='conflict';reason='资料日期晚于今天，核对日期和统计期'}
    else if(old){
      const known=existing.has(id(x))?'台账':'文件内';
      if(!same(old,x)||old.origin!==x.origin){state='conflict';reason=known+'同一日期的数值或出处不一致'}
      else{state='repeat';reason=known+'已有相同记录'}
    }else if(prev&&prev.published>x.published){state='conflict';reason='资料日期早于已有版本，不能回写'}
    else{
      state=prev?'revised':'added';
      reason=!prev?'新条目':!same(prev,x)?'数值修订':prev.origin!==x.origin?'来源修订':'仅更新资料日期';
      versions.set(id(x),x);last.set(x.key,x);accepted.push(x);
    }
    counts[state]++;details.push({x,prev,state,reason});
  }
  const blocked=counts.conflict>0;
  const csvText=blocked||!accepted.length?'':R.encode([R.columns,...accepted.map(x=>x.fields)]);
  const summary='共 '+items.length+' 条，新增 '+counts.added+' 条，修订 '+counts.revised+' 条，重复 '+counts.repeat+' 条，冲突 '+counts.conflict+' 条。';
  return {counts,details,blocked,csvText,summary};
}
// 本期累计修订也会改变下期差额。全国 12 月原本只有累计时，单月推算值可能随之变化。
function monthlyEffects(before,after,batch){
  const touched=new Set(batch.filter(x=>x.kind==='用电').map(x=>x.id+'/'+x.ym));
  if(!touched.size)return [];
  const rows=[];
  for(const id of R.ids){
    const old=before.areas[id].map;
    for(const y of after.areas[id].data){
      const x=old.get(y.ym),direct=touched.has(id+'/'+y.ym);
      if(!direct&&(R.pair(y.ym)||!touched.has(id+'/'+R.shift(y.ym,-1))))continue;
      const at=m=>m&&(R.pair(m.ym)?m.ytd:m.actual);
      const on=m=>m&&!m.residual&&!R.pair(m.ym)?m.gap:null;
      if(!direct&&at(x)===at(y)&&on(x)===on(y))continue;
      rows.push([direct?'本批补录':'受上期累计影响',R.names[id],label(y.ym),y.residual?'累计差分':R.pair(y.ym)?'首两月合计':'单月列报',
        at(x)??null,at(y),on(x),on(y)]);
    }
  }
  return rows;
}
function monthlyReport(batch){
  const labels={added:'新增',revised:'修订',repeat:'重复',conflict:'冲突'};
  return [['项目','预检分类','说明','原资料日','原值','原来源','本次资料日','本次值','本次来源','批次检查结果'],
    ...batch.details.map(({x,prev,state,reason})=>[describe(x),labels[state],reason,prev?.published||'',valueOf(prev),prev?.origin||'',
      x.published,valueOf(x),x.origin,batch.disposition||'未提交'])];
}
// 只有用户明确选择后才拿到只读句柄。当前页不再使用时，丢弃文件内容并让在途读取失效。
function monthlyWatch(io){
  let token=0,handle=null,last=null,timer=null,busy=false,enabled=false,previousError='';
  const active=()=>enabled;
  function stop(message='',warn=false){
    token++;
    if(timer!==null)io.clear(timer);
    timer=null;handle=null;last=null;busy=false;enabled=false;previousError='';
    io.notify(message,warn,enabled);
  }
  function tick(seq){
    if(seq!==token||!enabled||!handle||timer!==null)return;
    timer=io.schedule(()=>{
      if(seq!==token)return;
      timer=null;
      return read(false);
    },60000);
  }
  async function read(force=true){
    if(!enabled||!handle||busy)return;
    if(!io.active())return stop();
    const seq=token;
    if(io.blocked()){
      if(force)io.notify('有待核对批次、正在导入或页面处于后台。恢复后再读取。',true,enabled);
      tick(seq);return;
    }
    const valid=()=>seq===token&&io.active()&&!io.blocked();
    busy=true;
    try{
      const f=await handle.getFile();
      if(!valid())return;
      if(!/\.csv$/i.test(f.name)||f.size>3000000)throw Error('请选择 3 MB 以内的月度 CSV 文件。');
      const text=await f.text();
      if(!valid())return;
      if(!force&&last===text){
        io.notify(previousError||'内容未变化，继续检查。',!!previousError,enabled);return;
      }
      last=text;
      const status=io.stage(text,f.name);
      previousError=status.warn?status.message:'';
      io.notify(status.message,!!previousError,enabled);
    }catch(err){
      if(seq!==token)return;
      if(['NotFoundError','NotAllowedError','SecurityError'].includes(err.name)){
        stop('文件已移走或读取权限不可用，已停止。可重新选择文件。',true);return;
      }
      last=null;previousError=err.message||'读取失败。请检查文件后重试。';io.notify(previousError,true,enabled);
    }finally{
      if(seq===token){busy=false;if(!io.active())stop();else tick(seq)}
    }
  }
  async function start(){
    if(enabled||io.blocked()||!io.active())return;
    const seq=++token;
    enabled=true;io.notify('请在本机选择一个月度 CSV 文件。',false,enabled);
    try{
      const file=await io.pick();
      if(seq!==token)return;
      if(!io.active()||!file)return stop();
      handle=file;
      await read(true);
    }catch(err){
      if(seq===token)stop(err.name==='AbortError'?'已取消选择，未开启检查。':'未获得文件读取权限。可用“选择月度 CSV”手动读取。',err.name!=='AbortError');
    }
  }
  return {start,read,stop,active};
}
const api={monthlyBatch,monthlyReport,monthlyWatch,monthlyEffects,analyse,impact,affected,filtered,history,describe,valueOf,linksFor,groups,names,routes,csv,exportRows};
if(node)module.exports=api;else root.DataQuality=api;
})(globalThis);
