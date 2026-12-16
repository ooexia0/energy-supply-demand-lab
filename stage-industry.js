/* 产业景气、地区增速归因和新兴负荷。只读归档与已应用的标签页补录。 */
(function(root){
'use strict';
const regions={cn:'全国',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const titles={62:'产业景气与用电异动监测',63:'经济与用电增长归因',64:'重点产业链与新兴负荷增量'};
const sectors=['第一产业','第二产业','第三产业','城乡居民'];
const useTypes={charging:'充换电服务业',computing:'互联网数据服务'};
const ok=(v,msg)=>{if(!v)throw Error(msg)};
const finite=Number.isFinite;
const number=v=>finite(v)?v:typeof v==='string'&&/^-?\d+(\.\d+)?$/.test(v.trim())&&finite(+v)?+v:null;
const sub=(a,b)=>finite(a)&&finite(b)?a-b:null;
const rate=(a,b)=>finite(a)&&finite(b)&&b>0?100*(a/b-1):null;
const base=(x,y)=>finite(x)&&x>0&&finite(y)&&y> -100?x/(1+y/100):null;
const prior=t=>String(+t.slice(0,4)-1)+t.slice(4);
const month=t=>/^20\d\d-(0[3-9]|1[012])$/.test(t);
const label=t=>t.slice(0,4)+'年'+Number(t.slice(-2))+'月';
const days=t=>new Date(Date.UTC(+t.slice(0,4),+t.slice(-2),0)).getUTCDate();
const sum=(list,fn)=>list.reduce((s,x)=>s+fn(x),0);
const middle=list=>{
  const a=list.filter(finite).sort((a,b)=>a-b),i=Math.floor(a.length/2);
  return !a.length?null:a.length%2?a[i]:(a[i-1]+a[i])/2;
};
const fmt=(v,d=2)=>finite(v)?(Math.abs(v)<.5*10**(-d)?0:v).toLocaleString('zh-CN',{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
const sign=(x,n=2)=>finite(x)?(x>=.5*10**(-n)?'+':'')+fmt(x,n):'—';
const pct=x=>finite(x)?sign(x)+'%':'—';
const metric=(name,value,unit)=>({name,value:finite(value)?+value.toFixed(7):null,unit});
const refs=items=>[...new Set(items.filter(Boolean))].join(' · ');
function bounded(x,lo,hi,integer=false){
  const n=number(x);
  ok(finite(n)&&n>=lo&&n<=hi&&(!integer||Number.isInteger(n)),'请核对数值，允许范围为 '+lo+' 至 '+hi+(integer?' 的整数。':'。'));
  return n;
}
function choose(v,list){
  ok(list.includes(v),'当前台账不含指定的地区、期间或指标。请重新选择。');return v;
}
// 用电与代表产品均由同月原值反算。公开材料未单列的月值、累计差分及首两月合计不参与异动统计。
function power(db,id,t){
  const x=db.r.areas[id]?.map.get(t);
  const withheld=db.withheld.has(id+'/'+t);
  const valid=month(t)&&x&&!x.residual&&!withheld&&finite(x.actual)&&x.actual>0;
  const reason=valid?'':!month(t)?'非独立单月':x?.residual?'累计差分':withheld?'监测表未单列月值':'缺少单月值';
  return {value:valid?x.actual:null,reason,source:x?.origin||'',gap:finite(x?.gap)?x.gap:null};
}
function buildData(env,monitor,south,ivaCsv=''){
  const {r,source}=env;
  const zones=Object.entries(regions);
  const withheld=new Set(),released=new Map(),industrial={cn:new Map()},series={};
  for(const row of monitor.monthlyMainTable.southernProvincesLatest){
    const id=zones.find(([,v])=>v===row.province)?.[0];
    if(id&&number(row.wholeSocietyYiKWh)==null)withheld.add(id+'/'+row.period);
  }
  for(const row of source.national.rows){
    if(month(row.ym)&&row.kind!=='residual')released.set('cn/'+row.ym,{rate:number(row.rate),source:row.monthUrl||row.url});
  }
  for(const row of south.observations){
    const id=zones.find(([,v])=>v===row.province)?.[0];
    if(id&&month(row.periodId))released.set(id+'/'+row.periodId,{rate:number(row.yoy),source:south.sources[row.source]?.url});
  }
  for(const line of ivaCsv.split(/\r?\n/)){
    const [ym,iva,origin]=line.split(',');
    if(month(ym)&&number(iva)!=null)industrial.cn.set(ym,{ym,iva:number(iva),origin});
  }
  for(const z of source.industry.regions){
    if(z.id==='cn'||!Object.hasOwn(regions,z.id))continue;
    series[z.id]=z;
    const manual=r.areas[z.id].current.filter(x=>x.kind==='工业');
    industrial[z.id]=new Map([...z.facts,...manual].map(x=>[x.ym,x]));
  }
  const dates=[...new Set(Object.values(r.areas).flatMap(x=>x.data.map(y=>y.ym)))].filter(month).sort();
  return {r,source,monitor,withheld,released,industrial,series,dates};
}
function observation(db,id,t){
  const item=power(db,id,t),old=power(db,id,prior(t)),ann=db.released.get(id+'/'+t);
  const energy=rate(item.value,old.value),z=db.series[id],now=db.industrial[id]?.get(t),last=db.industrial[id]?.get(prior(t));
  const iva=number(now?.iva),product=rate(number(now?.output),number(last?.output));
  const flags=[item.reason,old.reason?'上年同期'+old.reason:'',!finite(iva)?'缺工业同比':'',
    [item,old].some(q=>finite(q.gap)&&Math.abs(q.gap)>=.01)?'当期或同期累计差分待核':''].filter(Boolean);
  return {id,t,value:item.value,old:old.value,energy,official:ann?.rate??null,iva,gap:sub(energy,iva),product,
    name:z?.product||'',unit:z?.unit||'',level:number(now?.output),oldLevel:number(last?.output),flags,
    source:refs([item.source,old.source,ann?.source,now?.origin||z?.ivaId,z?.productId,last?.origin])};
}
function pulse(db,id,t,window=6,threshold=3){
  choose(id,Object.keys(regions));choose(t,db.dates);choose(window,[3,6,12]);bounded(threshold,.1,100);
  const curr=observation(db,id,t);
  const start=prior(prior(t));
  const history=db.dates.filter(m=>m<t&&m>=start).map(m=>observation(db,id,m));
  const pool=history.filter(q=>finite(q.gap)).slice(-window),enough=pool.length===window;
  const med=k=>enough?middle(pool.map(q=>q[k])):null;
  const midpoint=med('gap'),delta=sub(curr.gap,midpoint);
  const electricity=sub(curr.energy,med('energy')),industry=sub(curr.iva,med('iva'));
  const alert=!finite(delta)?'资料不足':Math.abs(delta)<threshold?'未越线':delta>0?'差值偏高':'差值偏低';
  return {...curr,pool,history,midpoint,delta,electricity,industry,alert};
}
// 增速的乘法恒等式 (1+e)=(1+g)(1+i)。用两边平均水平分摊交互项，避免调整次序影响。
function annualRows(annual){
  return annual.rows.map(raw=>{
    const energy=number(raw.publishedGrowth),gdp=number(raw.gdpGrowth),volume=number(raw.reported);
    const prev=base(volume,energy),intensity=finite(energy)&&energy> -100&&finite(gdp)&&gdp> -100?
      100*((1+energy/100)/(1+gdp/100)-1):null;
    const parts=sectors.map((name,i)=>{
      const value=number(raw.reportedParts?.[i]),growth=number(raw.partGrowth?.[i]),old=base(value,growth);
      const weight=prev>0&&finite(old)?old/prev:null;
      return {name,value,growth,weight,pull:finite(weight)?weight*growth:null};
    });
    return {id:raw.code,year:String(raw.year),name:raw.region,energy,gdp,intensity,volume,prev,parts,
      alt:number(raw.ratioGrowth),note:raw.decision,source:refs([raw.sourceName,raw.sourceUrl,raw.gdpSource,raw.gdpUrl])};
  });
}
function bridge(a,b){
  const available=!!a&&!!b&&[a.energy,a.gdp,a.intensity,b.energy,b.gdp,b.intensity].every(finite);
  const difference=sub(a?.energy,b?.energy);
  const economy=available?(a.gdp-b.gdp)*(1+(a.intensity+b.intensity)/200):null;
  const use=available?(a.intensity-b.intensity)*(1+(a.gdp+b.gdp)/200):null;
  const scale=x=>finite(x)&&a?.prev>0?x*a.prev/100:null;
  const complete=[a,b].every(r=>r?.parts?.length===4&&r.parts.every(p=>finite(p.pull)));
  const parts=sectors.map((name,i)=>{
    const x=a?.parts[i],y=b?.parts[i];
    return {name,a:x,b:y,change:complete?x.pull-y.pull:null,
      weight:complete?(x.weight-y.weight)*(x.growth+y.growth)/2:null,
      growth:complete?(x.weight+y.weight)*(x.growth-y.growth)/2:null};
  });
  const residual=complete?difference-sum(parts,p=>p.change):null;
  return {a,b,available,difference,economy,use,scaleEconomy:scale(economy),scaleUse:scale(use),equivalent:scale(difference),
    complete,parts,residual};
}
// 仅比较同月同口径用电环节。产量增长无论是否可得，都不进入用电拉动公式。
function emerging(db,t,type){
  choose(type,Object.keys(useTypes));
  const obs=db.source.sector.focus.find(x=>x.ym===t),index=type==='charging'?2:3;
  const level=number(obs?.values[index]),growth=number(obs?.rates[index]),old=base(level,growth);
  const increment=sub(level,old);
  const national=power(db,'cn',t),official=db.released.get('cn/'+t),denominator=base(national.value,official?.rate);
  const pull=denominator>0&&finite(increment)?increment/denominator*100:null;
  const products=db.monitor.industrialProductsComparison;
  const ids=type==='charging'?['PROD-09']:['PROD-10','PROD-12'];
  const related=products.products.filter(x=>ids.includes(x.id)).map(x=>({name:x.name,unit:x.unit,
    output:number(x.periods[t]?.output),growth:number(x.periods[t]?.officialComparableYoYPct),
    iva:number(x.periods[t]?.industryVaYoYPct),source:products.sourceUrls[t]}));
  return {t,type,level,growth,old,increment,denominator,pull,related,source:refs([obs?.url,official?.source])};
}
function reverseLoad(parameters){
  const {type,basePower,period}=parameters;
  choose(type,Object.keys(useTypes));ok(month(period),'请选择有独立单月资料的月份。');
  const target=bounded(parameters.target,.001,20),util=bounded(parameters.util,0,100);
  const ratio=type==='computing'?bounded(parameters.pue,1,3):1;
  const retired=bounded(parameters.retired,0,100),overlap=bounded(parameters.overlap,0,100);
  const mw=bounded(parameters.mw,0,100000),first=bounded(parameters.first,1,days(period),true);
  const hours=(days(period)-first+1)*24;
  // MW × h / 100000 = 亿千瓦时。去除存量迁移后再扣基准方案已含部分。
  const perMW=hours*util/100*ratio/100000,gross=mw*perMW,moved=gross*retired/100;
  const duplicate=(gross-moved)*overlap/100,net=gross-moved-duplicate;
  const factor=perMW*(1-retired/100)*(1-overlap/100);
  const useBase=finite(basePower)&&basePower>0?basePower:null;
  const need=useBase?target*useBase/100:null;
  const required=need&&factor>0?need/factor:null;
  return {hours,ratio,gross,moved,duplicate,net,need,required,short:finite(need)?Math.max(0,need-net):null,
    pull:useBase?100*net/useBase:null};
}

const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const note=(s,alert=false)=>'<p class="'+(alert?'lr-alert':'lr-note')+'">'+esc(s)+'</p>';
const block=(title,html)=>'<section class="lr-section"><h3>'+esc(title)+'</h3>'+html+'</section>';
const details=(title,html)=>'<details><summary>'+esc(title)+'</summary>'+html+'</details>';
const cards=items=>'<div class="lr-cards">'+items.map(([name,value,unit])=>'<div><small>'+esc(name)+'</small><strong>'+esc(value)+'</strong><span>'+esc(unit)+'</span></div>').join('')+'</div>';
const table=(head,rows)=>'<div class="lr-scroll" tabindex="0"><table><thead><tr>'+head.map(x=>'<th scope="col">'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+
  rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td>'+esc(v??'—')+'</td>':'<th scope="row">'+esc(v??'—')+'</th>').join('')+'</tr>').join('')+'</tbody></table></div>';
const sources=rows=>details('资料来源与口径',rows.map(([title,ref])=>
  '<p style="overflow-wrap:anywhere"><b>'+esc(title)+'</b>　'+esc(ref||'待核')+'</p>').join(''));
function bars(rows,title,d=2){
  const max=Math.max(.01,...rows.map(x=>finite(x[1])?Math.abs(x[1]):0));
  const width=700,height=46+rows.length*32;
  const grid=[-1,-.5,0,.5,1].map(n=>{
    const x=400+n*182;
    return '<line x1="'+x+'" x2="'+x+'" y1="24" y2="'+(height-12)+'" stroke="'+(n?'#dce6e8':'#648189')+'"/>'+
      '<text x="'+x+'" y="15" text-anchor="middle" font-size="12">'+fmt(n*max,d)+'</text>';
  });
  const lines=rows.map(([name,v],i)=>{
    const width=finite(v)?Math.abs(v)/max*182:0;
    return '<g transform="translate(0 '+(29+i*32)+')"><text y="15" x="6">'+esc(name)+'</text>'+
      (finite(v)?'<rect x="'+(v<0?400-width:400)+'" width="'+width+'" y="1" height="18" rx="3" fill="'+(v<0?'#ad6127':'#087468')+'"/>':'')+
      '<text x="682" y="15" text-anchor="end">'+esc(sign(v,d))+'</text></g>';
  });
  return '<div class="lr-scroll" tabindex="0"><svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+esc(title)+'" viewBox="0 0 '+width+' '+height+
    '" style="display:block;width:100%;max-width:850px;min-width:570px;margin:auto;color:#284851"><title>'+esc(title)+'</title>'+
    '<g fill="currentColor" font-size="14" font-family="system-ui,sans-serif">'+grid.join('')+lines.join('')+'</g></svg></div>';
}
function renderPulse(db,p){
  const {id,period:t,window,threshold}=p;
  const rows=Object.keys(regions).map(k=>pulse(db,k,t,window,threshold)),q=rows.find(x=>x.id===id);
  const provinces=rows.filter(x=>x.id!=='cn'),iva=provinces.filter(x=>finite(x.iva)),match=provinces.filter(x=>finite(x.delta));
  const count=match.filter(x=>Math.abs(x.delta)>=threshold).length;
  const current=regions[id]+' '+label(t);
  const summary=current+'全社会用电'+(finite(q.energy)?'按月表反算同比'+pct(q.energy):'缺少可比单月值')+'，规上工业增加值'+
    (finite(q.iva)?'同比'+pct(q.iva):'同比待核')+'。'+(finite(q.delta)?'两项增速之差较前 '+window+' 个可比月中位数变动 '+sign(q.delta)+' 个百分点，'+q.alert+'。':'可比资料不足，暂不判断异动。');
  const limits='差值为全社会用电同比减规上工业增加值同比。全社会用电包含服务业和居民，不能据此认定工业能效变化。代表产品仅辅助观察。';
  const title='用电与工业增速差较历史中位数的变动（百分点）';
  const m=q.pool.map(x=>x.t).join('、');
  const tail=[...q.history,q].slice(-12).reverse();
  const html=cards([['用电量同比',pct(q.energy),'月表原值反算'],['规上工业增加值同比',pct(q.iva),regions[id]],['增速差偏离',sign(q.delta),'百分点 · '+q.alert],['五省区有效比较',match.length+' / 5',count+' 个达到筛选值']])+
    note(summary,!finite(q.delta))+
    block(title,bars(rows.map(x=>[regions[x.id],x.delta]),title)+note('绿条表示差值高于自身历史中位数，橙条表示低于中位数。未达到所选样本数时保留空缺。')+
      table(['地区','用电同比','工业同比','增速差（百分点）','历史中位数','偏离（百分点）','可比月份数','筛查结果'],
        rows.map(x=>[regions[x.id],pct(x.energy),pct(x.iva),sign(x.gap),sign(x.midpoint),sign(x.delta),x.pool.length,x.alert]))+
      note('在有工业同比的 '+iva.length+' 个省区中，'+iva.filter(x=>x.iva>0).length+' 个同比增长。仅在当前月之前 24 个月内寻找最近 '+window+
        ' 个用电与工业增速均可比的单月。绝对偏离达到 '+fmt(threshold)+' 个百分点即提示核对。该值是研究筛选条件。'))+
    block(current+' · 近期变化',
      note(limits+' 1—2 月合计、累计差分值及监测表明确未单列的月值均不进入比较。原值反算和公布同比可能因可比口径及修订不同而有差异。')+
      note('历史参照月份　'+(m||'暂无可比月份')+'。'+(q.flags.length?'本月需核对　'+q.flags.join('，')+'。':''),q.flags.length>0)+
      table(['月份','用电量（亿千瓦时）','反算同比','公布同比','工业同比','增速差（百分点）',q.name?q.name+'产量同比':'代表产品','进入参照'],
        tail.map(x=>[x.t,fmt(x.value),pct(x.energy),pct(x.official),pct(x.iva),sign(x.gap),pct(x.product),q.pool.includes(x)?'是':x===q?'本期':'—']))+
      (q.name?note(q.name+'产量同比按本期及上年同期原值反算，不能替代行业用电增速。'):''))+
    sources(rows.map(x=>[regions[x.id]+(x.name?' · '+x.name:''),x.source]).concat([['省区指标代码','按台账标识列示，缺原始发布资料的项目待核。']]));
  const fields=x=>[regions[x.id],x.t,x.value,x.old,x.energy,x.official,x.iva,x.gap,x.name,x.unit,x.level,x.oldLevel,x.product,x.flags.join('、'),x.source];
  const head=['地区','月份','电量（亿千瓦时）','同期电量（亿千瓦时）','反算同比（%）','公布同比（%）','工业同比（%）','增速差（百分点）','代表产品','产量单位','产量','同期产量','产量同比（%）','需核对','当期及同期来源'];
  return {html,summary,limits,source:'本次月度台账、工业月表及同月产品原值。'+q.source,
    metrics:[metric('用电量同比（反算）',q.energy,'%'),metric('工业同比',q.iva,'%'),metric('差值偏离',q.delta,'个百分点'),metric('五省区可比地区',match.length,'个'),metric('达到筛选值的省区',count,'个')],
    csv:[['参照月数',window,'筛选值（百分点）',threshold],[...head,'历史中位数（百分点）','偏离（百分点）','筛查结果','可比月份数'],
      ...rows.map(x=>[...fields(x),x.midpoint,x.delta,x.alert,x.pool.length]),[],['各地区历史参照明细'],head,...rows.flatMap(x=>x.pool.map(fields))]};
}
function reference(rows,year,id,ref){
  return rows.find(q=>ref==='last'?q.id===id&&+q.year===+year-1:q.id===ref&&q.year===year);
}
function renderBridge(rows,p){
  const a=rows.find(x=>x.year===p.year&&x.id===p.id),b=reference(rows,p.year,p.id,p.ref);
  const x=bridge(a,b),other=b?b.year+' 年'+b.name:(+a.year-1)+' 年'+a.name;
  const title=a.year+' 年'+a.name+'与'+other+'比较';
  const limits='按实际 GDP 增速推算单位 GDP 用电量变化。此项包含产业结构、气温、居民用电等多种影响。分解描述统计关系，不识别因果。';
  const summary=x.available?title+'，全社会用电增速'+(Math.abs(x.difference)<.0005?'持平':(x.difference>0?'高 ':'低 ')+fmt(Math.abs(x.difference),3)+' 个百分点')+'。其中经济增速差影响 '+sign(x.economy,3)+
    ' 个百分点，单位 GDP 用电量变化影响 '+sign(x.use,3)+' 个百分点。':title+'，缺少公布用电同比或实际 GDP 增速，暂不分解。';
  const compared=rows.filter(q=>q.year===p.year&&(p.ref==='last'||q.id!==p.ref)).map(q=>bridge(q,reference(rows,p.year,q.id,p.ref)));
  const componentHead=['分项','本地区上期权重（%）','参照上期权重（%）','本地区用电同比（%）','参照用电同比（%）','本地区拉动（百分点）','参照拉动（百分点）','拉动差（百分点）','权重影响（百分点）','分项增速影响（百分点）'];
  const components=x.parts.map(z=>[z.name,finite(z.a?.weight)?z.a.weight*100:null,finite(z.b?.weight)?z.b.weight*100:null,
    z.a?.growth,z.b?.growth,z.a?.pull,z.b?.pull,z.change,z.weight,z.growth]);
  const heading='经济增速与单位 GDP 用电量变化的影响（百分点）';
  const pair=[a,b].filter(Boolean);
  const html=cards([['本地区用电增速',pct(a.energy),a.year+' 年 · '+a.name],['用电增速差',sign(x.difference,3),'百分点 · 相对'+other],
      ['经济增速影响',sign(x.economy,3),'百分点'],['单位 GDP 用电影响',sign(x.use,3),'百分点']])+
    note(summary,!x.available)+block(heading,
      (x.available?bars([['经济增速差',x.economy],['单位 GDP 用电量变化',x.use],['合计',x.difference]],heading,3)+
      note('按'+a.name+'上年可比电量 '+fmt(a.prev)+' 亿千瓦时折算，经济增速和单位 GDP 用电量变化分别影响 '+sign(x.scaleEconomy)+'、'+sign(x.scaleUse)+
        ' 亿千瓦时，合计 '+sign(x.equivalent)+' 亿千瓦时。折算量使用同一基数，不能解读为两个地区实际电量之差。'):'')+
      table(['地区及年份','全年用电（亿千瓦时）','公布同比','原值反算','实际 GDP 增速','单位 GDP 用电量变化'],pair.map(z=>[z.name+' '+z.year,fmt(z.volume),pct(z.energy),pct(z.alt),pct(z.gdp),pct(z.intensity)]))+
      note(limits+' 公布同比缺失时不使用两年总量反算值补齐。')+
      details('核对算法',note('用电增长倍数等于实际 GDP 增长倍数乘以单位 GDP 用电量增长倍数。计算一个因素的影响时，将其增速差乘以另一个因素在两组资料中的平均增长倍数。两项之和回到用电增速差。')))+
    block('同一差异的四分项解释',note(x.complete?'四分项按上期电量权重计算拉动。两组拉动之差进一步分为权重变化和用电增速变化。与上面的经济分解是两种观察角度，不能叠加。':
      '两组资料缺少同口径四分项电量或同比，仅列已有拉动，不将缺失项计为零。',!x.complete)+
      table(componentHead,components.map(([name,...vs])=>[name,...vs.map(v=>sign(v,3))]))+
      (x.complete?note('分项拉动差之和与总增速差之间尚有 '+sign(x.residual,4)+' 个百分点。请核对取整及同比可比基数。'):'')+
      details('核对拉动与分解',note('用本期各分项电量及其同比反推可比上期电量，除以上期全社会电量得到权重。拉动为权重乘以分项用电增速。分项拉动差等于权重变化乘以两组平均增速，再加两组平均权重乘以增速差。')))+
    block(p.year+' 年各地区对照',table(['地区','比较对象','用电增速差（百分点）','经济影响（百分点）','单位 GDP 用电影响（百分点）'],
      compared.map(z=>[z.a.name,z.b?z.b.name+' '+z.b.year:'—',sign(z.difference,3),sign(z.economy,3),sign(z.use,3)])))+
    sources(pair.flatMap(z=>[[z.name+z.year+' · 资料',z.source],[z.name+z.year+' · 核对说明',z.note]]));
  return {html,summary,limits,source:'平台年度核对表 · '+refs(pair.map(z=>z.source)),
    metrics:[metric('用电增速差',x.difference,'个百分点'),metric('经济增速影响',x.economy,'个百分点'),metric('单位 GDP 用电影响',x.use,'个百分点'),
      metric('折算影响量',x.equivalent,'亿千瓦时'),metric('分项未分配差额',x.residual,'个百分点')],
    csv:[['地区','年份','用电（亿千瓦时）','公布同比（%）','原值反算（%）','实际 GDP（%）','单位 GDP 用电量同比（%）','反推上期电量（亿千瓦时）','来源','说明'],
      ...pair.map(z=>[z.name,z.year,z.volume,z.energy,z.alt,z.gdp,z.intensity,z.prev,z.source,z.note]),[],componentHead,...components,
      ['未分配差额（百分点）',x.residual],[],['地区','年份','参照','用电增速差（百分点）','经济影响（百分点）','单位 GDP 用电影响（百分点）','经济影响（亿千瓦时）','单位 GDP 用电影响（亿千瓦时）','本地来源','参照来源'],
      ...compared.map(z=>[z.a.name,z.a.year,z.b?z.b.name+z.b.year:'',z.difference,z.economy,z.use,z.scaleEconomy,z.scaleUse,z.a.source,z.b?.source])]};
}

function renderLoad(db,p){
  const t=p.period,type=p.type,area=regions[p.id],name=useTypes[type],from=prior(t);
  const point=emerging(db,t,type),old=power(db,p.id,from);
  // 全国拉动沿用公布增速反推的可比基数。省区情景用本省上年同月表内值。
  const basePower=p.id==='cn'?point.denominator:old.value;
  const evaluate=extra=>reverseLoad({...p,basePower,...extra}),z=evaluate({});
  const basis=p.id==='cn'?'用全国本期公布电量与同比反推上年可比基数':'使用'+area+'上年同月台账原值';
  const measure=type==='computing'?'IT 额定功率':'站端额定输入功率';
  const track=db.source.project.track.filter(x=>(p.id==='cn'||x.region===p.id)&&
    (type==='computing'?x.kind==='数据中心':['新能源汽车制造','汽车零部件','充换电设施'].includes(x.kind)));
  const history=db.focus.filter(m=>m<=t).slice(-12).map(m=>emerging(db,m,type));
  const industry=type==='computing'?'芯片、计算机设备产量与互联网数据服务用电分开列示，互联网数据服务不等于全口径算力中心。':
    '新能源汽车产量反映制造环节，充换电服务业用电反映使用环节。充电量与站端用电量不能重复相加。';
  const limits=industry+' 省区项目规模为试算假设，利用率、投运日期、存量迁移与基准重复比例均需另行核实。';
  const summary=label(t)+'全国'+name+'用电量'+(finite(point.increment)?'反算同比增量为 '+fmt(point.increment)+' 亿千瓦时。':'缺少可比增量。')+
    (finite(point.pull)?'对全国用电增速的估算拉动为 '+sign(point.pull,3)+' 个百分点。':'')+
    (z.required!=null?'按设定条件试算，若要拉动'+area+'用电增速 '+fmt(p.target,3)+' 个百分点，需新增'+measure+'约 '+fmt(z.required)+' MW。':
      z.need==null?'缺少选定地区可比基数，不能反推规模。':'当前假设下净增量为零，无法达到拉动目标。');
  const rates=[...new Set([Math.max(0,p.util-10),p.util,Math.min(100,p.util+10)])];
  const scenario=rates.map(u=>{const x=evaluate({util:u});return [u,x.gross,x.moved,x.duplicate,x.net,x.pull,x.required,x.short]});
  const scenarioHead=['利用率（%）','毛用电（亿千瓦时）','存量迁移（亿千瓦时）','基准重复（亿千瓦时）','净增量（亿千瓦时）','增量拉动（百分点）','目标所需功率（MW）','尚缺电量（亿千瓦时）'];
  const html=cards([['全国'+name,pct(point.growth),label(t)+' · 用电同比'],['对全国的拉动',sign(point.pull,3),'百分点 · 同月估算'],
    [area+'情景净增电量',fmt(z.net,4),'亿千瓦时 · 教学假设'],['达到目标所需规模',fmt(z.required),'MW · '+measure]])+
    note(summary,!finite(z.required))+
    block('全国 · '+name+'实际披露与增量反算',
      table(['统计月','本期用电（亿千瓦时）','公布同比','上期可比量（亿千瓦时）','反算增量（亿千瓦时）','拉动全国增速（百分点）'],
      history.slice().reverse().map(x=>[x.t,fmt(x.level),pct(x.growth),fmt(x.old),sign(x.increment),sign(x.pull,3)]))+
      note('环节及全国上年可比电量分别由各自当期电量和公布同比反推。环节增量除以全国上年可比电量，折算为百分点。')+
      table(['同月相关产品','产量','单位','产量同比','对应行业增加值同比'],point.related.map(y=>[y.name,fmt(y.output),y.unit,pct(y.growth),pct(y.iva)]))+
      note(industry+' 产量和行业增加值只作参照，不进入用电增量计算。'))+
    block(area+' · 拉动目标与新增规模试算',note('使用历史同期基数做条件试算，不将全国实绩按比例分配到省区。'+basis+'。'+
      (finite(basePower)?label(from)+'基数为 '+fmt(basePower,4)+' 亿千瓦时。':'本次基数缺失。'))+
      cards([['目标净增量',fmt(z.need,4),'亿千瓦时'],['当月可用时间',z.hours,'小时 · 从投运当日起算'],['输入规模拉动',sign(z.pull,4),'百分点 · 扣除重复后'],['尚缺净增量',fmt(z.short,4),'亿千瓦时']])+
      table(scenarioHead,scenario.map(row=>row.map((v,i)=>fmt(v,i===6?2:4))))+
      note('上表对利用率上下各调整 10 个百分点，限于 0%—100%。输入规模按 '+fmt(p.mw)+' MW 的'+measure+'计算。'+
        (type==='computing'?'用 IT 功率乘以数据中心电能利用效率（PUE）得到设施用电功率。':'按站端输入功率计算，不另加充电损耗。')+
        '毛用电量先扣除存量迁移，再从剩余量中扣除已计入基准方案的部分。净增量代表对基准的额外调整，不与全国已披露用电直接相加。')+
      details('反推方法',note('每 MW 的净增电量等于可用小时数乘以利用率、设施功率系数、扣除迁移后的保留比例和扣除重复后的保留比例，再除以 100000，单位为亿千瓦时。目标净增电量除以每 MW 的净增电量即为目标规模。')))+
    block('省区资料线索 · 不直接计入试算',track.length?track.map(y=>'<h4>'+esc(regions[y.region]+' · '+y.name)+'</h4><p>'+esc(y.fact)+'</p>'+note(y.note)).join(''):
      note('当前地区没有与所选环节匹配的项目资料。可在项目台账核对后再设置参数。'))+
    sources([['全国用电',point.source],['产品产量',refs(point.related.map(y=>y.source))],['情景基数',p.id==='cn'?point.source:old.source],
      ...track.map(y=>[y.name,refs([y.publisher,y.url,y.more,y.second])])]);
  return {html,summary,limits,source:'全国用电与产品月表 · '+refs([point.source,...point.related.map(y=>y.source),p.id==='cn'?'':old.source])+'。情景参数由研究者指定。',
    metrics:[metric('全国'+name+'反算用电增量',point.increment,'亿千瓦时'),metric('拉动全国用电增速',point.pull,'个百分点'),
      metric(area+'情景用电净增量',z.net,'亿千瓦时'),metric(area+'目标所需'+measure,z.required,'MW'),metric(area+'情景增量拉动',z.pull,'个百分点')],
    csv:[['全国用电环节',name],['月份','本期用电（亿千瓦时）','公布同比（%）','上期可比电量（亿千瓦时）','用电增量（亿千瓦时）','全国上期可比电量（亿千瓦时）','拉动（百分点）','依据'],
      ...history.map(x=>[x.t,x.level,x.growth,x.old,x.increment,x.denominator,x.pull,x.source]),[],
      ['产品','产量','单位','产量同比（%）','对应行业增加值同比（%）','来源'],...point.related.map(y=>[y.name,y.output,y.unit,y.growth,y.iva,y.source]),[],
      ['教学试算地区',area,'基数口径',basis,'基数（亿千瓦时）',basePower,'来源',p.id==='cn'?point.source:old.source],
      ['目标拉动（百分点）',p.target,'目标净增量（亿千瓦时）',z.need,measure+'（MW）',p.mw,'可用小时',z.hours,'利用率（%）',p.util],
      ['设施功率系数',z.ratio,'迁移扣除（%）',p.retired,'扣除迁移后已计入基准（%）',p.overlap],scenarioHead,...scenario,[],
      ['项目线索','地区','已披露信息','待核内容','来源'],...track.map(y=>[y.name,regions[y.region],y.fact,y.note,refs([y.publisher,y.url,y.more,y.second])])]};
}
function defaults(round,db){
  if(round===62)return {id:'gd',period:db.dates.at(-1),window:6,threshold:3};
  if(round===63)return {id:'GD',year:db.years.at(-1),ref:'CN'};
  return {id:'gd',period:db.focus.at(-1),type:'charging',target:.1,mw:100,first:1,util:20,pue:1.2,retired:0,overlap:0};
}
function parameters(round,db,raw){
  ok(raw&&typeof raw==='object'&&!Array.isArray(raw),'请检查输入参数。');
  if(round===63){
    const year=choose(raw.year,db.years),codes=db.rows.filter(y=>y.year===year).map(x=>x.id);
    const id=choose(raw.id,codes),ref=choose(raw.ref,['last',...codes]);
    ok(id!==ref,'请选择不同的参照地区，或选择本地区上一年。');
    return {id,year,ref};
  }
  const id=choose(raw.id,Object.keys(regions));
  if(round===62)return {id,period:choose(raw.period,db.dates),window:choose(number(raw.window),[3,6,12]),threshold:bounded(raw.threshold,.1,100)};
  const period=choose(raw.period,db.focus);
  return {id,period,type:choose(raw.type,Object.keys(useTypes)),target:bounded(raw.target,.001,20),
    mw:bounded(raw.mw,0,100000),first:bounded(raw.first,1,days(period),true),util:bounded(raw.util,0,100),
    pue:bounded(raw.pue,1,3),retired:bounded(raw.retired,0,100),overlap:bounded(raw.overlap,0,100)};
}
function controls(round,db,p){
  const select=(k,title,choices)=>'<label>'+esc(title)+'<select name="'+k+'">'+choices.map(([value,label])=>
    '<option value="'+esc(value)+'"'+(String(p[k])===String(value)?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label>';
  const input=(k,title,min,max,step='any')=>'<label>'+esc(title)+'<input name="'+k+'" type="number" step="'+step+'" min="'+min+'" max="'+max+'" value="'+p[k]+'" required></label>';
  if(round===63){
    const locations=db.rows.filter(x=>x.year===p.year).map(x=>[x.id,x.name]);
    return select('year','统计年',db.years.slice().reverse().map(x=>[x,x+' 年']))+select('id','研究地区',locations)+select('ref','参照地区或年份',[['last','本地区上一年'],...locations]);
  }
  const shared=select('period','统计月',(round===62?db.dates:db.focus).slice().reverse().map(t=>[t,label(t)]))+select('id',round===62?'重点地区':'规模试算地区',Object.entries(regions));
  if(round===62)return shared+select('window','参照期数',[3,6,12].map(v=>[v,'前 '+v+' 个可比月']))+input('threshold','偏离筛选值（百分点）',.1,100);
  return shared+select('type','产业链用电环节',Object.entries(useTypes))+input('target','目标拉动（百分点）',.001,20)+input('mw','IT 或站端输入功率（MW）',0,100000)+
    input('first','当月投运日（含当日）',1,31,1)+input('util','可用时段利用率（%）',0,100)+input('pue','数据中心 PUE（仅算力）',1,3)+
    input('retired','存量迁移替代比例（%）',0,100)+input('overlap','余量中基准已含比例（%）',0,100);
}
async function dataset(round,ctx){
  if(round===63){
    const rows=annualRows(await ctx.json('data/econ/annual-review.json'));
    return {rows,years:[...new Set(rows.map(x=>x.year))].sort()};
  }
  const [env,monitor,south,iva]=await Promise.all([ctx.research(),ctx.json('data/econ/power-economy-monitor.json'),
    round===62?ctx.json('data/econ/south-monthly-sources.json'):{observations:[]},
    round===62?ctx.read('data/forecast/national-industry-growth.csv').catch(()=>''):'']);
  const db=buildData(env,monitor,south,iva);
  db.focus=env.source.sector.focus.map(x=>x.ym).filter(month).sort();
  return db;
}
async function mount(host,ctx){
  const round=ctx.round;
  ok([62,63,64].includes(round),'未找到该研究专题。');
  const db=await dataset(round,ctx);if(host.isConnected===false)return;
  const init=defaults(round,db),saved=ctx.get(round),title=titles[round];
  let p,page,dirty=false;
  const message=(text,bad=false)=>{
    const el=host.querySelector('[data-ind-status]');
    if(el){el.textContent=text;el.className=bad?'lr-alert':'lr-note'}
  };
  function show(raw,save=false,msg='',bad=false){
    const next=parameters(round,db,raw);
    const view=round===62?renderPulse(db,next):round===63?renderBridge(db.rows,next):renderLoad(db,next);
    if(save)ctx.set(round,next);
    p=next;page=view;dirty=false;
    const link=round===62?ctx.link(38,'核对宏观指标')+'　'+ctx.link(51,'核对月表差额'):round===63?ctx.link(39,'核对单个地区与 GDP 的增速差'):
      ctx.link(40,'查阅产业链指标')+'　'+ctx.link(36,'核对项目增量');
    host.innerHTML='<form data-ind-form class="lr-section"><h3>'+title+'</h3><div class="lr-controls">'+controls(round,db,p)+'</div>'+
      (round===64?note('用电实绩采用全国披露数据。规模试算使用所选地区的历史同期基数，所填功率和利用率均为假设。'):'')+
      '<div class="lr-actions"><button type="submit" class="lr-primary">按输入重算</button><button type="button" data-ind-action="reset">恢复初值</button>'+
      '<button type="button" data-ind-action="csv">导出核对表</button><button type="button" data-ind-action="publish">加入简报素材</button></div>'+
      '<div role="status" aria-live="polite" data-ind-status></div></form>'+page.html+'<div class="lr-actions">'+link+'</div>';
    if(msg)message(msg,bad);
  }
  try{show(saved??init)}catch(err){
    if(saved==null)throw err;
    show(init,false,'原记录与本版资料不匹配，已显示初值。重算后再加入简报。'+err.message,true);dirty=true;
  }
  host.oninput=host.onchange=()=>{dirty=true;message('输入有改动。下方仍是上次结果，请先重算。',true)};
  host.onsubmit=ev=>{
    ev.preventDefault();
    const values=Object.fromEntries(Array.from(ev.target.elements).filter(x=>x.name).map(x=>[x.name,x.value]));
    try{show(values,true,'已重算，需加入简报时请重新选取本轮结果。')}
    catch(err){dirty=true;message(err.message,true)}
  };
  host.onclick=async ev=>{
    const action=ev.target.closest?.('[data-ind-action]')?.dataset.indAction;
    if(!action)return;
    try{
      if(action==='reset'){show(init,true,'已恢复初值。');return}
      ok(!dirty,'请先按输入重算，再导出或加入简报。');
      if(action==='publish'){
        ctx.set(round,p);
        await ctx.publish(round,{title,summary:page.summary,metrics:page.metrics.filter(x=>finite(x.value)),source:page.source,limits:page.limits});
        message('已加入简报素材。请在工作台纳入研究包并保存文件。');
      }
      if(action==='csv'){
        const rows=[[title],['研究参数',JSON.stringify(p)],['结论',page.summary],['适用范围',page.limits],['来源',page.source],[],...page.csv];
        ctx.csv(title+'_'+p.id+'_'+(p.period||p.year)+'.csv',rows.map(row=>row.map(v=>v??'')));
        message('已生成本次核对表。');
      }
    }catch(err){message(err.message,true)}
  };
}
const api={mount,buildData,observation,pulse,annualRows,bridge,emerging,reverseLoad,parameters,defaults};
if(typeof module==='object'&&module.exports)module.exports=api;else root.LabStageIndustry=api;
})(globalThis);
