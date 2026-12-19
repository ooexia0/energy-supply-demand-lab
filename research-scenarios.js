/* 研究情景只保存假设。每次展示均按当前资料版本重新计算，不缓存用户底表。 */
(function(root){
'use strict';
const node=typeof module==='object'&&module.exports;
const R=node?require('./monthly-register.js'):root.MonthlyRegister;
const F=node?require('./rolling-forecast.js'):root.RollingForecast;
const P=node?require('./project-core.js'):root.ProjectCore;
const {year,pair,shift,prev,names,provinces}=R;
const {sum}=F;
const revise=()=>node?require('./project-revisions'):root.ProjectRevisions;
const midIds={CN:'cn',CSG:'sum',GD:'gd',GX:'gx',YN:'yn',GZ:'gz',HI:'hn'};
const water={normal:'平水',T5yr:'五年一遇偏枯',T10yr:'十年一遇枯水',T20yr:'二十年一遇特枯'};
const paths={conservative:'保守',baseline:'基准',high_elec_ai:'高电气化与算力增长'};
const methods={normal:'趋势与常年气温',blend:'滚动组合',trend:'近六期趋势',base:'沿用上年同期'};
const loadTypes={ai:'算力',ev:'充换电',elec:'工业电气化'};
const regions={sum:'五省区合计',...Object.fromEntries(provinces.map(id=>[id,names[id]]))};
const editable=['tradCagr26_30','tradCagr31_35','aidc2030','ev2030','elecSub2030','greenH2_2035',
  'greenH2Enabled','dpvAtPeakPct','extremeTempDeltaC','evManaged'];
const supplyKeys=['hydroPreset','coalAvailablePct','coalFuelHours','gasFuelHours','windPeakPct','eveningPvPct','netImportAdjPct'];
const copy=x=>JSON.parse(JSON.stringify(x));
const initial=()=>({
  region:'sum',method:'normal',national:'normal',shift:0,cnShift:0,sector:'cn',util:70,delay:0,
  loss0:'',loss1:'',lossYear:null,city:'equal',includeProjects:false,summer:0,winter:0,janShare:50,
  supply:'gd',hydroPreset:'normal',gasFuelHours:235,coalAvailablePct:90,coalFuelHours:null,
  eveningPvPct:2,windPeakPct:12,netImportAdjPct:0,path:'baseline',anchor:false,regional:{}
});
const own=(obj,k)=>Object.prototype.hasOwnProperty.call(obj,k);
const check=(v,message)=>{if(!v)throw Error(message)};
function nameOf(value){
  const str=String(value??'').trim();
  check(str.length>0&&str.length<=30&&!/^[=+\-@]|[<>\u0000-\u001f]/.test(str),'请填写 1 至 30 个字符的情景名称，不要使用公式或尖括号');
  return str;
}
const ranges={shift:[-10,10],cnShift:[-10,10],util:[0,100],delay:[0,24],summer:[-60,60],winter:[-60,60],janShare:[35,65],
  coalAvailablePct:[0,100],gasFuelHours:[0,744],coalFuelHours:[0,744],windPeakPct:[4,28],eveningPvPct:[0,5],netImportAdjPct:[-25,25],
  loss0:[0,99999],loss1:[0,99999],lossYear:[2000,2100],tradCagr26_30:[.5,7.5],tradCagr31_35:[.2,6],
  dpvAtPeakPct:[0,35],extremeTempDeltaC:[-1,3],aidc2030:[0,1e6],ev2030:[0,1e6],elecSub2030:[0,1e6],greenH2_2035:[0,1e6]};
function validParam(k,v){
  if(k==='coalFuelHours'&&v===null||k==='lossYear'&&v===null||['loss0','loss1'].includes(k)&&v==='')return;
  if(own(ranges,k)){
    const [min,max]=ranges[k];
    const step={shift:.1,cnShift:.1,summer:1,winter:1,util:1,janShare:.5}[k];
    if(step)check(Number.isFinite(v)&&Math.abs(v/step-Math.round(v/step))<1e-8,k+' 参数的步长应为 '+step);
    check(Number.isFinite(v)&&v>=min&&v<=max&&(!['delay','lossYear'].includes(k)||Number.isInteger(v)),k+' 参数超出范围');
    return;
  }
  const choices={method:methods,national:methods,region:regions,sector:{cn:1,gx:1,hn:1},city:{equal:1,people:1},
    supply:names,hydroPreset:water,path:paths};
  if(own(choices,k))check(typeof v==='string'&&own(choices[k],v),k+' 选项无效');
  else check(typeof v==='boolean'&&['greenH2Enabled','evManaged','includeProjects','anchor','festival'].includes(k),k+' 参数无效');
}
function validate(o){
  const keys=Object.keys(initial());
  if(o&&own(o,'loads'))keys.push('loads');
  if(o&&own(o,'festival'))keys.push('festival');
  if(o&&own(o,'projectRevisions')){
    keys.push('projectRevisions');
    revise().validate(o.projectRevisions);
    for(const e of o.projectRevisions)if(e.legacy&&e.params.mode==='launch')
      check((e.coverage==='catalog')===o.includeProjects,'同编号计划已单独复核。切换统一计划前，请先移除该项目的单项修正。');
  }
  check(o&&typeof o==='object'&&Object.keys(o).length===keys.length&&keys.every(k=>own(o,k)),'参数表不完整或格式不匹配');
  for(const k of keys)if(k!=='regional'&&k!=='loads'&&k!=='projectRevisions')validParam(k,o[k]);
  if(own(o,'loads')){
    check(o.loads&&typeof o.loads==='object'&&!Array.isArray(o.loads),'请检查新增负荷设置');
    for(const [id,z] of Object.entries(o.loads)){
      check(own(names,id)&&z&&typeof z==='object'&&Object.keys(z).length===4&&
        Number.isInteger(z.year)&&z.year>=2000&&z.year<=2100,'请核对新增负荷地区和年份');
      for(const k of Object.keys(loadTypes))check(Number.isFinite(z[k])&&z[k]>=0&&z[k]<=10000,'新增负荷电量超出范围');
    }
  }
  check(o.regional&&typeof o.regional==='object'&&!Array.isArray(o.regional),'分区设置无效');
  for(const [id,fields] of Object.entries(o.regional)){
    check(own(midIds,id)&&fields&&typeof fields==='object'&&!Array.isArray(fields),'未知的中长期地区');
    for(const [k,v] of Object.entries(fields)){
      check(editable.includes(k),'未知的中长期参数');validParam(k,v);
    }
  }
  return o;
}
function createBook(){
  const options=initial();
  function assign(s){delete options.loads;delete options.festival;delete options.projectRevisions;Object.assign(options,copy(s))}
  let serial=1,active=1;
  const saved=new Map([[1,{title:'方案一',options:copy(options)}]]);
  function label(s,skip){
    const t=nameOf(s);
    check(t!=='原始基准'&&![...saved].some(([k,item])=>k!==skip&&item.title===t),'情景名称已存在');
    return t;
  }
  function select(id){
    check(saved.has(id),'该方案不存在');
    saved.get(active).options=copy(options);
    active=id;assign(saved.get(id).options);
  }
  function add(title,config=options){
    const s=label(title),o=copy(validate(config));
    saved.set(++serial,{title:s,options:o});select(serial);
  }
  function remove(){
    check(saved.size>1,'至少保留一个工作方案，可用恢复默认重新开始');
    const old=active;select([...saved.keys()].find(k=>k!==old));saved.delete(old);
  }
  // 只在整批通过校验后切换。其他页面持有的 options 对象引用保持有效。
  function restore(snapshot){
    check(Array.isArray(snapshot?.items)&&snapshot.items.length,'研究包缺少工作方案');
    const next=new Map(),titles=new Set();
    let highest=0;
    for(const row of snapshot.items){
      const {id,title,settings}=row||{};
      check(Number.isSafeInteger(id)&&id>0&&id<1e9&&!next.has(id),'方案编号无效或重复');
      check(typeof title==='string'&&nameOf(title)===title&&title!=='原始基准'&&!titles.has(title),'方案名称无效或重复');
      titles.add(title);highest=Math.max(highest,id);
      next.set(id,{title,options:copy(validate(settings))});
    }
    check(next.has(snapshot.active),'找不到当前方案');
    saved.clear();
    for(const [id,record] of next)saved.set(id,record);
    serial=highest;active=snapshot.active;
    assign(saved.get(active).options);
  }
  return {options,select,add,remove,restore,reset(){assign(initial())},
    rename(title){saved.get(active).title=label(title,active)},
    get active(){return active},get title(){return saved.get(active).title},
    list(){return [...saved].map(([id,x])=>({id,title:x.title,settings:copy(id===active?options:x.options)}))},
    // Only dates and assumptions are exported. No raw observations or project imports are serialised.
    config(version){return JSON.stringify({format:'lab-scenario-v1',title:this.title,version,settings:options},null,2)},
    import(text,preflight){
      const x=JSON.parse(text.replace(/^\uFEFF/,''));
      check(x?.format==='lab-scenario-v1'&&typeof x.title==='string','请选择本平台的情景参数 JSON 文件');
      check(typeof x.version==='string'&&x.version.trim()&&x.version.length<=250,'资料版本无效');
      validate(x.settings);
      if(preflight)preflight(x.settings);
      const t=nameOf(x.title);let name=t,i=1;
      while(name==='原始基准'||this.list().some(v=>v.title===name))name=t.slice(0,21)+'（导入'+(i++)+'）';
      add(name,x.settings);
    }
  };
}
// 天气偏移只作用于预测期的非项目电量，不重写实绩，次年递推也不携带上一年临时天气。
function delta(t,o,fit){
  const m=Number(t.slice(5));
  return (m>=6&&m<=9?o.summer*fit.c:m===12||m<=2?o.winter*fit.h:0);
}
// 输入已扣除趋势、行业和项目中重合部分的额外年电量，按指定自然年日数分摊。
function netLoad(o,id,t,joined=true){
  const y=year(t),m=Number(t.slice(5)),v=o.loads?.[id];
  if(!v||v.year!==y)return 0;
  const end=new Date(Date.UTC(y,m,0)).getUTCDate();
  const days=end+(joined&&pair(t)?31:0);
  return sum(Object.keys(loadTypes),k=>v[k])*days/((Date.UTC(y+1,0,1)-Date.UTC(y,0,1))/86400000);
}
function calculate(r,o,id='sum',cut,options={}){
  const t=cut||(id==='sum'?r.common:r.areas[id].asOf);
  const cn=id==='cn',method=cn?o.national:o.method,extra=cn?o.cnShift:o.shift;
  const input=F.totals(r,id,extra,method,t);
  const use=!cn&&o.includeProjects;
  const net=!cn&&(use||options.preview)?F.projects(r,P,extra,method,o.util,{id,cutoff:t,delay:o.delay,forecast:input}):null;
  const list=input.list.map(fc=>{
    const fit=F.coeff(r,fc.id),plan=net?.rows.find(x=>x.id===fc.id);
    const revisions=!cn&&o.projectRevisions?revise().amounts(r,o,fc.id,use?net.plans:[]):null;
    const planView=revisions&&!use&&net?revise().amounts(r,o,fc.id,net.plans):revisions;
    const rows=fc.rows.map((point,i)=>{
      const project=plan?.details[i],frac=delta(point.ym,o,fit);
      const ambient=point.value*frac;
      const adjustment=project?project.net-project.included*frac:0;
      const event=revisions?revise().period(revisions,point.ym):null;
      const available=adjustment+(planView?revise().period(planView,point.ym).net:0);
      const adopted=(use?adjustment:0)+(event?.net||0);
      const added=netLoad(o,fc.id,point.ym);
      const value=point.value+ambient+adopted+added;
      check(Number.isFinite(value)&&value>0,fc.name+' 情景电量无效，请核对假设');
      return {...point,original:point.value,ambient,weather:point.weather+ambient,
        standard:point.value+(use?project.net:0)+added,added,full:project?.full||0,embedded:(project?.included||0)*(1+frac),
        // 单年事件不递推到远期基数，持续性变化单独核对规划已含量。
        project:adopted,available,value,
        ...(event?{revision:event.net,revisionJan:event.jan}:{})};
    });
    const calendar=o.festival?(node?require('./adaptive-forecast'):root.AdaptiveForecast).spring(r,fc.id,year(t)+1):null;
    return {...fc,rows,janShare:calendar?.share??o.janShare,current:fc.ytd+sum(rows.filter(x=>year(x.ym)===year(t)),x=>x.value),
      future:sum(rows.filter(x=>year(x.ym)>year(t)),x=>x.value)};
  });
  const rows=list[0].rows.map((z,i)=>{
    const q={...input.rows[i]};
    for(const k of ['original','ambient','weather','standard','full','embedded','project','available','added','value'])q[k]=sum(list,v=>v.rows[i][k]);
    if(!cn&&o.projectRevisions)q.revision=sum(list,v=>v.rows[i].revision);
    return q;
  });
  const future=rows.filter(x=>year(x.ym)>year(t));
  return {...input,list,rows,current:sum(list,x=>x.current),future:sum(list,x=>x.future),standard:sum(future,x=>x.standard),
    ambient:sum(future,x=>x.ambient),project:sum(future,x=>x.project),added:sum(future,x=>x.added),
    original:sum(future,x=>x.original),plans:net?.plans||[]};
}
// 研究页和迎峰页使用相同的自然月分配。项目按投产月，新增负荷按日数，其他电量按研究假设。
function monthly(fc,o){
  if(fc.list.length>1){
    const all=fc.list.map(a=>monthly({...a,plans:fc.plans,list:[a]},o));
    return all[0].map((q,i)=>{
      const out={ym:q.ym,period:q.period,prior:q.prior,source:q.source};
      for(const key of ['value','base','trend','weather','project','added'])out[key]=sum(all,rows=>rows[i][key]);
      return out;
    });
  }
  const share=fc.list[0].janShare;
  const series=[];
  for(const q of fc.rows){
    const dates=pair(q.ym)?[shift(q.ym,-1),q.ym]:[q.ym];
    for(const ym of dates){
      const part=dates.length===1?1:ym.endsWith('-01')?share/100:1-share/100;
      // 1—2月统计口径合并，投产和停运仍以各自然月的实际天数分配。
      const revision=q.revision||0,jan=q.revisionJan||0;
      const monthlyRevision=dates.length===1?revision:ym.endsWith('-01')?jan:revision-jan;
      const full=(o.includeProjects&&fc.id!=='cn'?sum(fc.plans.filter(p=>fc.list.some(a=>a.id===p.region)),p=>P.energy(p,ym)):0)+monthlyRevision;
      const planned=(o.includeProjects&&fc.id!=='cn'?q.full:0)+revision;
      const added=sum(fc.list,a=>netLoad(o,a.id,ym,false));
      const amount=(q.value-planned-q.added)*part+full+added;
      check(amount>0&&Number.isFinite(amount),'缺少有效的分月电量');
      series.push({ym,period:q.ym,part,value:amount,added,project:(q.project-planned)*part+full,
        base:q.base*part,trend:q.trend*part,weather:q.weather*part,prior:q.prior,source:q.source});
    }
  }
  return series;
}
// 只在月度电量平衡中分配 1—2 月。已计入的项目按各自投产月计算。
function supply(r,o,id=o.supply){
  const fc=calculate(r,o,id),area=r.areas[id];
  const series=monthly(fc,o).map(q=>{
    const ym=q.ym,mm=ym.slice(5);
    return {ym,mm,isSummerPeak:+mm>=6&&+mm<=9,isWinterPeak:+mm<=2||+mm===12,
      baseYiKwh:q.base,trendYiKwh:q.trend+q.added,weatherDeltaYiKwh:q.weather,
      projectDelta:q.project,forecastYiKwh:q.value,
      baseTag:q.prior+' '+(pair(q.period)?'合计分配估算，1 月占 '+fc.list[0].janShare+'%':q.source)};
  });
  const months=series.slice(0,12);
  check(months.length===12&&months.every((q,i)=>q.ym===shift(fc.asOf,i+1)),'迎峰需要连续 12 个预测月');
  return {id,asOf:fc.asOf,months,janShare:fc.list[0].janShare,growth:(fc.list[0].growth-1)*100,summer:o.summer,missing:fc.missing,
    history:area.data.filter(x=>Number.isFinite(x.actual)).slice(-36).map(x=>[x.ym,x.actual])};
}
function supplyState(r,o,id=o.supply){
  const linked=supply(r,o,id);
  return {...Object.fromEntries(supplyKeys.map(k=>[k,o[k]])),regionId:id,linked,growthPct:linked.growth,
    returnPreset:'normal',manualDeltaT:0,useCiUpper:false,customMemory:null};
}
function energyBalance(r,o,bench,api,id=o.supply){
  const reg=bench.regionsShortTerm.find(q=>q.id===id);
  check(reg,'缺少对应的地区电源参数');
  const fits=bench.extremeFits14Stations;
  const result=api.computeShortTerm12mAndPeakBalance(reg,fits[reg.station],fits[reg.peakBalance.primaryBasin],supplyState(r,o,id));
  check(!result.blocked&&result.fcRows.length===12,result.reason||'月度平衡资料不足');
  const worst=result.fcRows.reduce((a,b)=>a.energy.coal.pending>=b.energy.coal.pending?a:b);
  return {...result,worst};
}
// 同一资料期的电量可加总；最高负荷仍由各自模型推算。未将临时冷热偏移滚入中长期。
function anchors(r,o,region){
  const id=midIds[region];
  if(!id||!o.anchor)return null;
  const q=calculate(r,o,id,id==='cn'?undefined:r.common);
  const y=year(q.asOf);
  if(y>=2035)return null;
  return {year:y,asOf:q.asOf,current:q.ytd+sum(q.rows.filter(z=>year(z.ym)===y),z=>z.standard),future:q.standard};
}
function mediumState(r,o,reg,api){
  const spec=reg.scenarios[o.path],state=api.presetInputs(spec),limits=api.mediumLimits(reg,spec);
  for(const [key,v] of Object.entries(o.regional[reg.id]||{})){
    check(editable.includes(key),'未知的中长期参数');
    validParam(key,v);
    if(own(limits,key)){
      const [lo,hi]=limits[key];
      const label={aidc2030:'2030 年智算与数据中心用电',ev2030:'2030 年充换电用电',
        elecSub2030:'2030 年电能替代增量',greenH2_2035:'2035 年绿氢用电增量'}[key];
      check(v>=lo&&v<=hi,reg.name+'的'+label+'应在 '+lo+' 至 '+hi+' 亿千瓦时之间');
    }
    api.changeMediumInput(state,spec,key,v);
  }
  return {dpvAtPeakPct:2,evManaged:true,extremeTempDeltaC:0,...state,scenarioKey:o.path,
    summerElastPctPerC:reg.table1SummerElastPctPerC,regionId:reg.id,bridge:anchors(r,o,reg.id)};
}
function regional(r,o,bench,api){
  const models={};
  for(const id of Object.keys(midIds)){
    const reg=bench.regionsMidLong.find(x=>x.id===id);
    check(reg,'中长期缺少 '+id+' 的基期');
    models[id]=api.computeMidLongTrajectory(reg,reg.scenarios[o.path],mediumState(r,o,reg,api));
  }
  const comparison=[2030,2035].map(y=>{
    const field='y'+String(y).slice(-2),area=models.CSG[field].totalDemandYiKwh;
    const byProvince=Object.keys(midIds).filter(k=>!['CN','CSG'].includes(k)).map(k=>models[k][field]);
    const five=sum(byProvince,x=>x.totalDemandYiKwh);
    const components=['tradStrippedYiKwh','aidcYiKwh','evYiKwh','elecSubAddYiKwh','greenH2YiKwh'].map(k=>models.CSG[field][k]-sum(byProvince,x=>x[k]));
    return {year:y,area,five,gap:area-five,components};
  });
  return {models,comparison};
}
function changeMedium(o,reg,state,api){
  if(!own(midIds,reg.id))return;
  const standard={...api.presetInputs(reg.scenarios[o.path]),dpvAtPeakPct:2,evManaged:true,extremeTempDeltaC:0};
  const changed={};
  for(const k of editable)if(state[k]!==standard[k]){validParam(k,state[k]);changed[k]=state[k]}
  if(Object.keys(changed).length)o.regional[reg.id]=changed;
  else delete o.regional[reg.id];
}
function summary(r,o,bench,api,area='sum',power='gd'){
  const forecast=calculate(r,o,area),balance=energyBalance(r,o,bench,api,power),mid=regional(r,o,bench,api);
  return {forecast,balance,mid};
}
const api={initial,validate,createBook,calculate,supply,supplyState,energyBalance,mediumState,changeMedium,regional,summary,
  regions,water,methods,paths,midIds,supplyKeys,loadTypes,netLoad,monthly};
if(node)module.exports=api;
else root.ResearchScenarios=api;
})(globalThis);
