/* 观测资料与滚动电量分开校验。只保存本标签页主动导入的观测，不把价格、碳因子等自动写成预测参数。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register'):root.MonthlyRegister;
const columns=['指标代码','指标名称','地区','统计期','数值','单位','资料日期','来源'];
const definitions=[
  ['gdp','宏观经济','地区生产总值实际增速','%','年','SRC-01','econ/south',-100,1000],
  ['stock','高频指标','电厂月末存煤','万吨','月','SRC-18','tools/security'],
  ['inflow','气象水情','主要流域来水距平','%','月',null,'tools/security',-100],
  ['capacity','电力供应','新增投产装机','万千瓦','月','SRC-04','tools/security'],
  ['gridPeak','用电需求','统调月最高负荷','万千瓦','月',null,'load/tracking/balance',.01,50000],
  ['hydroE','电力供应','全省水电月发电量','亿千瓦时','月',null,'load/tracking/balance',0,50000],
  ['netE','电力市场','全口径月净受入电量','亿千瓦时','月',null,'load/tracking/balance',-50000,50000],
  ['netP','电力市场','统调最高负荷时净受入电力','万千瓦','月',null,'load/tracking/balance',-50000,50000],
  ['localP','电力供应','统调最高负荷时本地可用能力','万千瓦','月',null,'load/tracking/balance',0,50000],
  ['hydroP','电力供应','统调最高负荷时水电可用能力','万千瓦','月',null,'load/tracking/balance',0,50000],
  ['peakCap','电力供应','机组月峰前投产容量','万千瓦','月',null,'load/tracking/balance',0,20000],
  ['unitCap','电力供应','机组月末投产容量','万千瓦','月',null,'load/tracking/balance',0,20000],
  ['output','电力供应','规上发电量','亿千瓦时','月','SRC-02','supply'],
  ['coal','一次能源','到厂标煤含税均价','元/吨','月','SRC-18','tools/fuel'],
  ['gas','一次能源','电厂到厂天然气均价','元/立方米','月','SRC-17','tools/fuel'],
  ['spot','电力市场','现货日前市场月均电价','元/兆瓦时','月','exchange','tools/green-power-carbon/compare',-100000],
  ['trade','电力市场','省间交易净受入电量','亿千瓦时','月','exchange','tools/security',-1e6],
  ['spread','电力市场','峰谷价差','元/千瓦时','月','exchange','tools/flex-demand/compare',-100],
  ['green','电力市场','绿电交易电量','亿千瓦时','月','exchange','tools/green-power-carbon/compare'],
  ['gec','电力市场','绿证交易量','万张','月','SRC-22','tools/green-power-carbon/compare'],
  ['co2','双碳指标','发电侧二氧化碳排放量','万吨','年','SRC-06','tools/green-power-carbon/compare'],
  ['intensity','双碳指标','单位发电量二氧化碳排放','克/千瓦时','年','SRC-06','tools/green-power-carbon/compare'],
  ['nonfossil','双碳指标','非化石能源消费占比','%','年','SRC-04','tools/green-power-carbon/compare',0,100]
].map(([code,group,name,unit,freq,site,route,min=0,max=1e9])=>({code,group,name,unit,freq,site,route,min,max}));
const regions={...R.names,sum:'南方区域'};
const exchange={cn:'SRC-20',sum:'SRC-21',gd:'SRC-24',gx:'SRC-25',yn:'SRC-26',gz:'SRC-27',hn:'SRC-28'};
const requireValue=(ok,text)=>{if(!ok)throw Error(text)};
function today(){
  const t=new Date(Date.now()+8*3600000);
  return t.toISOString().slice(0,10);
}
function closed(d=today()){return R.shift(d.slice(0,7),-1)}
function template(id='gd',date=today()){
  requireValue(Object.hasOwn(regions,id),'请选择地区');
  return R.encode([columns,...definitions.filter(x=>x.route!=='load/tracking/balance'||R.provinces.includes(id)).map(x=>[x.code,x.name+(['unitCap','peakCap'].includes(x.code)?'·填写项目名':''),regions[id],x.freq==='年'?R.year(date)-1:closed(date),'',x.unit,'',''])]);
}
function parse(rows,existing=[]){
  const used=new Set(),recent=new Map();
  for(const x of existing){
    used.add(x.key+'@'+x.published);
    if(!recent.has(x.key)||recent.get(x.key)<x.published)recent.set(x.key,x.published);
  }
  return rows.map((fields,i)=>{
    const check=(ok,msg)=>requireValue(ok,'第 '+(i+2)+' 行，'+msg);
    check(Array.isArray(fields)&&fields.length===columns.length&&fields.every(x=>typeof x==='string'&&x.trim()===x),'字段不符合参考指标模板');
    const [code,name,region,period,raw,unit,published,origin]=fields;
    const spec=definitions.find(x=>x.code===code);
    const machine=['unitCap','peakCap'].includes(code);
    const plant=machine&&name.startsWith(spec.name+'·')?name.slice(spec.name.length+1):'';
    if(machine)check(plant&&plant!=='填写项目名'&&plant.trim()===plant&&plant.length<=40&&!/[\x00-\x1f<>]|^[=+\-@]/.test(plant),'机组指标名称须保留“指标·项目名”，与留档清单一致');
    else check(spec&&spec.name===name,'请核对指标代码和名称');
    check(spec.unit===unit,'单位应为 '+spec.unit);
    const id=Object.keys(regions).find(k=>regions[k]===region);
    check(id,'请填写全国、南方区域或南方五省区的地区名称');
    if(spec.route==='load/tracking/balance')check(R.provinces.includes(id),'供需实绩须分省区填报');
    const annual=spec.freq==='年';
    check(annual?/^20\d\d$/.test(period):/^20\d\d-(0[1-9]|1[0-2])$/.test(period),'统计期应为 '+(annual?'YYYY':'YYYY-MM'));
    check(/^\d{4}-\d\d-\d\d$/.test(published)&&Number.isFinite(Date.parse(published))&&
      new Date(published).toISOString().slice(0,10)===published&&
      published>=(annual?(+period+1)+'-01-01':R.shift(period,1)+'-01'),'资料日期应为统计期结束后的有效日期');
    check(/^-?\d+(\.\d+)?$/.test(raw)&&raw.length<=24&&+raw>=spec.min&&+raw<=spec.max,'数值不符合口径或超出范围');
    check(origin&&origin.length<=180&&!/^[=+\-@]|[\u0000-\u001f]/.test(origin),'请注明来源和统计口径，不能填公式');
    const key='ref/'+code+'/'+id+'/'+period+(plant?'/'+plant:''),tag=key+'@'+published;
    check(!used.has(tag),'同项同期资料日期重复');
    check(!recent.has(key)||published>recent.get(key),'修订的资料日期必须晚于已存记录');
    used.add(tag);
    return {kind:'参考',key,id,code,name,...(plant?{plant}:{}),ym:period,value:+raw,unit,published,origin,fields:fields.slice()};
  });
}
function decode(text,existing=[],asOf=today()){
  // 共用月度台账的引号、逗号、空行和字节数处理，单独核对参考指标表头。
  const [header,...rows]=R.parseCSV(R.encode([R.columns])+text.replace(/^\uFEFF/,''));
  requireValue(header&&header.length===columns.length&&header.every((v,i)=>v===columns[i]),'请选择参考指标模板，保留表头和列顺序');
  const items=parse(rows.filter(r=>r.length!==columns.length||r[4]||r[6]||r[7]),existing);
  requireValue(items.length,'请填入数值、资料日期和来源后再导入');
  requireValue(items.every(x=>x.published<=asOf),'资料日期晚于今天，请核对后导入');
  return items;
}
function selected(events,edition='latest'){
  const map=new Map();
  for(const x of events){
    if(edition==='base'||(edition!=='latest'&&x.published>edition))continue;
    if(!map.has(x.key)||x.published>map.get(x.key).published)map.set(x.key,x);
  }
  return [...map.values()];
}
// 全国实绩首次进表的前一日。此前的研究包还可包含底表更新后登记的送受电假设。
const preNovember='2026-12-18';
function versions(r,obs){
  const cutoff=r.editions.includes('2026-12-19')&&(r.edition===preNovember||
    r.chosen?.some(x=>x.id==='cn'&&x.ym==='2026-11'&&x.published==='2026-12-19'&&x.kind==='用电'));
  if(obs.length||cutoff)r.editions=[...new Set([...r.editions,...obs.map(x=>x.published),...(cutoff?[preNovember]:[])])].sort();
  return r;
}
const api={columns,definitions,regions,exchange,template,today,closed,parse,decode,selected,versions,preNovember};
if(node)module.exports=api;else root.IndicatorRegister=api;
})(globalThis);
