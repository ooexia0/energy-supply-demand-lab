/* 与研究情景共享输入，扩展参数按方案保存。 */
(function(root){
'use strict';
const R=root.MonthlyRegister,S=root.ResearchScenarios,L=root.LabRolling,UI=root.LabScenarioUI;
const K=root.PeakRisk,B=root.LabBatch6Forecast,C=root.PeakCalibration,H=root.HydroForecast,X=root.Interchange;
const {provinces,names,shift}=R,fmt=K.label;
const regions=Object.fromEntries(provinces.map(k=>[k,names[k]]));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hour=v=>String(v).padStart(2,'0')+':00';
const sign=(v,n=1)=>(v>=.5*10**-n?'+':'')+fmt(v,n);
const sum=(a,k)=>a.reduce((n,v)=>n+v[k],0);
const note=s=>'<p class="rr-note">'+s+'</p>';
const section=(label,body)=>'<section class="rr-section"><h3>'+label+'</h3>'+body+'</section>';
const fold=(label,body)=>'<details><summary>'+label+'</summary>'+body+'</details>';
const group=html=>'<div class="rr-actions">'+html+'</div>';
const btn=(key,label,primary=false)=>'<button type="button" data-pr-act="'+key+'"'+(primary?' class="rr-main"':'')+'>'+label+'</button>';
const link=(key,text)=>'<a href="#'+key+'">'+text+' →</a>';
const pick=(name,title,list,v,direct=false)=>'<label>'+title+'<select '+(direct?'data-pr':'name')+'="'+name+'">'+
  Object.entries(list).map(([k,t])=>'<option value="'+esc(k)+'"'+(k===String(v)?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
const input=(k,t,v,min,max,step=1,optional=false)=>'<label>'+t+'<input data-peak-edit name="'+k+'" type="number" value="'+esc(v)+'" min="'+min+'" max="'+max+'" step="'+step+'"'+(optional?' placeholder="按模型"':' required')+'></label>';
const date=(k,t,v)=>'<label>'+t+'<input data-peak-edit type="month" name="'+k+'" value="'+esc(v)+'" min="2000-01" max="2099-12" required></label>';
const form=(id,body,submit)=>'<form data-pr-form="'+id+'" class="rr-actions">'+body+'<button type="submit" class="rr-main">'+submit+'</button></form>';
const table=(head,rows)=>'<div class="rr-scroll" tabindex="0"><table><thead><tr>'+head.map(k=>'<th scope="col">'+esc(k)+'</th>').join('')+
  '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const tabs={inspect:'逐月核对',calibration:'数据校准',hydro:'水电预测',exchange:'跨省送受电',weather:'气象与来水',boundary:'分月参数',
  actions:'电源与需求侧措施',relief:'保供方案比较',endurance:'连续多日保供',cost:'保供成本与优选',robust:'方案稳健性',repair:'分省缺口与补强'};
const windowTab=k=>['endurance','cost','robust','repair'].includes(k);
const riskRoute=tab=>'load/risk'+(tab==='inspect'?'':'/'+tab);
// 只在当前标签页保留核对位置。地址栏只记录栏目，不带方案、地区、月份或试算参数。
let reading=null,executionOrigin=null;
function takeExecutionOrigin(){
  const source=executionOrigin;executionOrigin=null;return source;
}
root.addEventListener?.('hashchange',()=>{
  if(root.location.hash!=='#load/tracking/execution')executionOrigin=null;
});
const kind=a=>a.deficit>1e-7?'short':a.short>1e-7?'reserve':a.pending>1e-7?'energy':'ok';
const formats={shift:'移峰并等量回补',cut:'可中断负荷'};
function download(text,name){
  const a=document.createElement('a'),url=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'}));
  a.href=url;a.download=name+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),2500);
}
function overview(report,area,current){
  const a=area.summary.after;
  const cards=[['措施后统调最大负荷',fmt(a.peak,0),a.peakMonth+' · 万千瓦'],
    ['含备用最小余量',sign(a.balance),a.worst+' '+hour(a.hour)+' · 万千瓦'],
    [area.rows.length+' 个月待替代电量合计',fmt(a.pending),a.gaps+' 个月有待替代电量 · 亿千瓦时']];
  const header=area.rows.map(x=>'<th scope="col">'+x.ym.slice(2).replace('-','/')+'</th>').join('');
  return '<h3 class="pr-period">'+names[area.id]+' · 全期概况 <small>'+report.start+' 至 '+report.end+'</small></h3>'+
    '<div class="rr-cards">'+cards.map(([k,v,h])=>'<div><span>'+k+'</span><b>'+v+'</b><small>'+h+'</small></div>').join('')+'</div>'+
    section('五省区逐月余量 <small>万千瓦，已扣备用</small>',
    '<div class="pr-key"><span class="short">顶峰能力不足</span><span class="reserve">仅备用不足</span><span class="ok">满足功率要求</span><span class="energy">● 有待替代电量</span></div>'+
    '<div class="pr-matrix" tabindex="0"><table><thead><tr><th>省区</th>'+header+'</tr></thead><tbody>'+report.areas.map(g=>
      '<tr><th scope="row">'+names[g.id]+'</th>'+g.rows.map(x=>{
        const v=x.after,tip=names[g.id]+' '+x.ym+' '+x.status+'，最小余量 '+sign(v.balance,2)+' 万千瓦，待替代电量 '+fmt(v.pending)+' 亿千瓦时';
        return '<td><button type="button" class="'+kind(v)+'" data-pr-cell="'+g.id+'/'+x.ym+'" aria-pressed="'+(area.id===g.id&&current.ym===x.ym)+
          '" title="'+tip+'" aria-label="'+tip+'">'+(v.pending>1e-7?'● ':'')+(Math.abs(v.balance)<1&&Math.abs(v.balance)>1e-7?(v.balance<0?'−&lt;1':'+&lt;1'):fmt(v.balance,0))+'</button></td>';
      }).join('')+'</tr>').join('')+'</tbody></table></div>'+
    note('选择方格查看该省当月结果。负值表示可用出力低于负荷与备用之和。只有可用出力低于负荷，才计顶峰缺口。圆点表示有待替代电量。')+
    fold('五省区同步负荷与分省结果',table(['省区','最大统调负荷','峰值月','最紧月份','不含备用最大不足','备用或顶峰不足月数','电量待替代月数','待替代电量'],report.areas.map(g=>{
      const z=g.summary.after;
      return [names[g.id],fmt(z.peak),z.peakMonth,z.worst,fmt(z.deficit),z.tight,z.gaps,fmt(z.pending)];
    }))+table(['月份','同步最大负荷','曲线时刻',...Object.values(regions),'各省单独峰值之和'],report.combined.map(x=>
      [x.ym,fmt(x.peak),hour(x.hour),...x.parts.map(n=>fmt(n)),fmt(x.sumPeak)]))+
      note('先在同一时刻汇总五地统调负荷估计，再取最大值。分省余量不能直接抵消。请在“跨省送受电”核对送受两端、区外交换及省间互济。')));
}
function graph(z){
  const list=z.hours,w=970,H=239;
  const values=list.flatMap(x=>[x.planned,x.delayed,x.margin,0]),lo=Math.min(...values),hi=Math.max(...values);
  const X=h=>74+h*37.5,Y=v=>15+(hi-v)*182/Math.max(1,hi-lo);
  const grid=Array.from({length:5},(_,i)=>{
    const value=lo+(hi-lo)*i/4;
    return '<path d="M68 '+Y(value)+'H950" stroke="#dbe5e6"/><text x="61" y="'+(Y(value)+5)+'" text-anchor="end">'+fmt(value,0)+'</text>';
  }).join('');
  const poly=(k,color,dash)=>'<polyline fill="none" stroke="'+color+'" stroke-width="2.7" stroke-dasharray="'+dash+'" points="'+list.map(x=>X(x.h)+','+Y(x[k])).join(' ')+'"/>';
  return '<figure class="pr-chart"><figcaption>最紧样本日 · 含备用余量（万千瓦） <span>措施后</span> <span>延期未响应</span> <span>按期投产</span></figcaption>'+
    '<div class="rr-scroll"><svg viewBox="0 0 '+w+' '+H+'" role="img" aria-label="同一样本日的逐时余量比较，单位为万千瓦">'+
    '<rect x="68" y="'+Y(0)+'" width="882" height="'+(197-Y(0))+'" fill="#fff2ef"/>'+grid+
    '<path d="M68 '+Y(0)+'H950" stroke="#a3554e" stroke-dasharray="4 3"/>'+poly('planned','#65809d','7 5')+poly('delayed','#b4661c','3 4')+poly('margin','#006a62','none')+
    list.map(x=>'<g><title>'+hour(x.h)+'　措施后 '+sign(x.margin,2)+'　延期 '+sign(x.delayed,2)+'　按期 '+sign(x.planned,2)+'</title>'+
      '<circle cx="'+X(x.h)+'" cy="'+Y(x.margin)+'" r="'+(x.h===z.after.hour?5:3)+'" fill="'+(x.margin< -1e-7?'#b34832':'#006a62')+'"/>'+
      '<text x="'+X(x.h)+'" y="221" text-anchor="middle">'+x.h+'</text><rect x="'+(X(x.h)-16)+'" y="9" width="32" height="205" fill="transparent"/></g>').join('')+
    '</svg></div>'+note('横轴为参考曲线原时标。取措施后最紧的样本日，各阶段在同一天对照，重合时只显示最上层曲线。')+'</figure>';
}
function comparePlans(report,ym){
  const other=report.reference;
  const options={0:'原始基准',...Object.fromEntries(L.book.list().filter(x=>x.id!==L.book.active).map(x=>[x.id,x.title]))};
  const choose='<label>对照方案<select data-sc-field="reference">'+Object.entries(options).map(([k,v])=>
    '<option value="'+k+'"'+(k===String(UI.risk.reference())?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label>';
  const difference=report.areas.map((a,i)=>{
    const x=a.rows.find(v=>v.ym===ym).after,b=other.areas[i].rows.find(v=>v.ym===ym).after;
    return [names[a.id],fmt(x.peak),sign(x.peak-b.peak),sign(x.balance),sign(b.balance),sign(x.balance-b.balance),
      fmt(x.pending),fmt(b.pending),sign(x.pending-b.pending,2)];
  });
  return section(ym+' · 五省区方案比较 <small>峰值、余量用万千瓦，电量用亿千瓦时</small>',group(choose+link('load/scenarios','复制或切换研究方案'))+
    table(['省区','当前统调峰值','峰值变化','当前余量','对照余量','余量变化','当前待替代','对照待替代','待替代变化'],difference)+
    note('当前“'+esc(L.book.title)+'”减去对照“'+esc(other.title)+'”。各方案在同月独立寻找最紧时刻。余量增加表示供需缓解，待替代电量增加表示仍需落实更多电量。'));
}
function inspect(a,z,s){
  const v=z.after,b=z.delayed,t=z.planned;
  const stages=[['按期投产',t],['按调整进度',b],['采取措施后',v]];
  const firm=K.detailAt(z);
  const text=v.deficit>1e-7?'不含备用的最大负荷缺口为 '+fmt(v.deficit)+' 万千瓦。':v.short>1e-7?'可满足负荷，备用仍不足。':'可满足负荷和备用要求。';
  const act=z.help< -1e-7?'措施后最紧时刻缺额反而增加 '+fmt(-z.help)+' 万千瓦，请核对回补时段和可用容量。':
    '含备用缺额减少 '+fmt(z.help)+' 万千瓦。';
  return section(names[a.id]+' · '+z.ym+'　'+z.status,
    '<div class="pr-reading">样本第 '+v.day+' 天 '+hour(v.hour)+' 最紧，可用出力 '+fmt(v.supply)+' 万千瓦，负荷 '+fmt(v.atLoad)+' 万千瓦，备用要求 '+fmt(v.reserve)+' 万千瓦。'+
    text+' 晚峰（18—22 时）扣除备用后的最小余量为 '+sign(v.evening,2)+' 万千瓦。</div>'+
    table(['阶段','统调峰值','最紧时刻','最小余量','不含备用最大不足','含备用不足样本小时','月度待替代','月度待消纳'],stages.map(([name,x])=>
      [name,fmt(x.peak),hour(x.hour),sign(x.balance,2),fmt(x.deficit),x.tight,fmt(x.pending),fmt(x.excess)]))+
    note('各阶段分别取全月最小余量。功率用万千瓦，电量用亿千瓦时。措施后全月可供电量上限减去需求为 '+sign(v.source-v.demand,2)+
      ' 亿千瓦时，负值的绝对值为待替代电量。待消纳电量按水电、核电、风光发电和净受入合计超过需求的部分核算。')+
    (z.relief?note('本月另有广东保供设置，煤电可用率下限 '+(z.relief.coalPct===null?'沿用':z.relief.coalPct+'%')+'，气电燃料小时下限 '+(z.relief.gasHours??'沿用')+
      '，储能'+(z.relief.battery?'计入':'沿用原设置')+'，需求响应'+(z.relief.response?'采用当月设置':'沿用原设置')+'。')+group(btn('rvClear','移除广东当月专项措施')):'')+
    (z.hydroLimited?note('该月水电顶峰能力已按月度水电量可每日支撑四小时的水平收紧。'):'')+
    (z.delayedCap?note('延期项目　'+esc(z.missing.join('、'))+'。装机 '+fmt(z.delayedCap)+' 万千瓦，按延期后最紧时刻核算，少计 '+fmt(z.lostPower)+' 万千瓦。可供电量上限减少 '+fmt(z.lostEnergy)+' 亿千瓦时，待替代电量变化 '+sign(z.newPending,2)+' 亿千瓦时。'):'')+
    (v.events||s.battery||z.relief?.battery?note('响应 '+v.events+' 个样本日，移出或中断 '+fmt(v.removed,4)+' 亿千瓦时，回补 '+fmt(v.returned,4)+' 亿千瓦时。储能放电 '+fmt(v.release,4)+' 亿千瓦时，损耗 '+fmt(v.loss,4)+' 亿千瓦时。'+act):'')+
    (v.rebound>1e-7?'<p class="pr-alert">回补时段出现缺额，最大 '+fmt(v.rebound)+' 万千瓦。建议缩小移峰规模或调整回补窗口。</p>':'')+
    graph(z)+fold('最紧时刻供给构成与 24 小时明细（万千瓦）',
      table(['煤电','气电','水电','核电','风电','光伏','净受入','储能净放电','合计'],[[...['coal','gas','hydro','nuclear','wind','solar','net','battery'].map(k=>fmt(firm[k])),fmt(v.supply)]])+
      table(['时刻','原负荷','响应净变化','措施后负荷','风电','光伏','储能净放电','按期余量','延期余量','措施后余量'],z.hours.map(x=>[hour(x.h),fmt(x.grid),sign(x.change),fmt(x.load),fmt(x.wind),fmt(x.solar),sign(x.battery),sign(x.planned),sign(x.delayed),sign(x.margin)]))+
      note('响应净变化为负表示移出或中断，为正表示回补。对照回补时段的含备用余量，核实是否出现新的不足。'))+
    fold('本月电量平衡与可用上限（亿千瓦时）',table(['用电量','水电','核电','风电','光伏','净受入','煤电','气电','待替代','待消纳'],[[v.demand,z.unit.water,z.unit.nuclear,z.unit.wind,z.unit.solar,z.netE,v.coal,v.gas,v.pending,v.excess].map(x=>fmt(x))])+
      note('煤电上限 '+fmt(z.coalLimit)+' 亿千瓦时，气电上限 '+fmt(z.gasLimit)+' 亿千瓦时。煤电受限后，气电额外补充 '+fmt(v.additionalGas)+' 亿千瓦时。储能充电计入电量需求，放电冲抵需求。')))+
    section(names[a.id]+'逐月核对',table(['月份','全社会最大负荷估计','原统调峰值','措施后统调峰值','最紧时刻','最小余量','晚峰余量','用电量','待替代','待消纳','状态'],a.rows.map(x=>
      [x.ym+(x.override?' *':''),fmt(x.whole,0),fmt(x.grid,0),fmt(x.after.peak,0),hour(x.after.hour),sign(x.after.balance),sign(x.after.evening),fmt(x.after.demand),fmt(x.after.pending),fmt(x.after.excess),x.status]))+
      note('晚峰取 18—22 时最小余量。星号表示采用手动月度参数。负荷形状、容量和净受入均为研究假设，样本小时数不宜推作实际停电时间。'));
}
function measures(s,a,cut,ym){
  const id=a.id,eg=K.sample(cut,id),x=s.responses.find(y=>y.id===id)||{...eg.response,power:0,from:ym,to:ym};
  return section('增量电源 · '+names[id],
    note('仅添加尚未计入基准装机的电源。按计划月初投入，推迟月数只影响电源供给。产业项目的投产进度请在用电预测页另设。')+
    form('project','<label>项目名称<input data-peak-edit name="name" required maxlength="40" placeholder="填写项目或假设名称"></label>'+
      pick('type','电源类型',K.technologies,'gas')+input('cap','装机（万千瓦）','',.01,20000,.01)+date('start','计划投产月',ym)+input('delay','推迟（月）',0,0,36),'加入方案')+
    (s.calibration?.some(C.project)?note('数据校准中另有 '+s.calibration.filter(C.project).length+' 个增量项目。请在“数据校准”查看来源及调整进度。'):'')+
    (s.projects.length?table(['省区','项目','类型','万千瓦','计划投产','调整后投产','推迟月数'],s.projects.map(p=>[names[p.id],p.name,K.technologies[p.type],fmt(p.cap),p.start,shift(p.start,p.delay),p.delay]))+
    group(s.projects.map((p,i)=>btn('removeProject/'+i,'移除 '+names[p.id]+' · '+esc(p.name))).join('')):note('本栏未另加电源。可用上方“加载延期示例”试算。')))+
    section('需求侧措施 · '+names[id],
      note('同一省区保留一组响应。只在指定窗口出现含备用缺额的样本日启动，优先安排最紧张的日期。移峰按同日等量回补，可中断负荷按实际削减量减少电量。')+
      form('response',pick('mode','响应方式',formats,x.mode)+date('from','起始月',x.from)+date('to','结束月',x.to)+
        input('power','容量（万千瓦）',x.power,0,10000,.01)+input('rate','兑现率（%）',x.rate,0,100,.1)+
        input('days','每月最多天数',x.days,1,31)+input('start','响应起始时刻',x.start,0,23)+input('duration','持续小时',x.duration,1,8)+
        input('back','移峰回补起点',x.back,0,23)+input('hours','回补小时',x.hours,1,12),'应用需求响应')+
      (s.responses.length?table(['省区','方式','月份','时段','兑现容量','每月最多天数','回补'],s.responses.map(q=>[names[q.id],formats[q.mode],q.from+' 至 '+q.to,
        hour(q.start)+'—'+hour(q.start+q.duration),fmt(q.power*q.rate/100),q.days,q.mode==='cut'?'不回补':hour(q.back)+'—'+hour(q.back+q.hours)]))+
        group(s.responses.map(q=>btn('removeResponse/'+q.id,'取消'+names[q.id]+'响应')).join('')):note('当前未计入需求响应。')))+
    section('实施前后变化 · '+names[id],table(['月份','延期装机','少计顶峰能力','可供电量减少','待替代电量增加','响应天数','回补时段缺额','措施减少的含备用缺额'],a.rows.map(q=>[
      q.ym,fmt(q.delayedCap),fmt(q.lostPower),fmt(q.lostEnergy),sign(q.newPending,2),q.after.events,fmt(q.after.rebound),sign(q.help,2)]))+
      note('最后一列为正表示缺额缩小，为负表示措施后最紧时刻的缺额扩大。移峰不会直接减少月度用电量。'));
}
function climate(a,o,s,comp){
  return section(names[a.id]+' · 不同气象水情下的措施后结果',
    table(['情景','制冷度日增量','采暖度日增量','水电折减','最紧月份','最小余量','不含备用最大不足','电量待替代','含备用不足月数'],
      comp.map(x=>[x.title,x.summer,x.winter,fmt(100*x.drop,1)+'%',x.worst,sign(x.balance),fmt(x.deficit),fmt(x.pending),x.tight]))+
    note('表中仅改变温度和水情，保留其余参数。点击下方按钮才将对应假设应用到当前研究方案，联动全国和五省区用电预测。')+
    group(Object.entries(K.cases).map(([k,[v]])=>btn('case/'+k,'采用'+v)).join(''))+
    note('偏枯、枯水、特枯沿用平台五年、十年、二十年重现期情景。降水亏缺为压力参数，不能当作实测来水。当前采用 '+esc(a.basin)+' 作为参考，暂按 '+fmt(a.drop*100,1)+'% 折减本地水电。'))+
    section('当前研究方案 · 供需参数',
      form('shared',pick('hydroPreset','水情',S.water,o.hydroPreset)+input('summer','6—9 月制冷度日增量',o.summer,-60,60)+
        input('winter','12—2 月采暖度日增量',o.winter,-60,60)+input('netImportAdjPct','受送电调整（%）',o.netImportAdjPct,-25,25,.1)+
        input('coalAvailablePct','煤电可用率（%）',o.coalAvailablePct,0,100,.1)+input('coalFuelHours','供煤小时（空白不限）',o.coalFuelHours,0,744,'any',true)+
        input('gasFuelHours','供气小时',o.gasFuelHours,0,744,'any')+input('windPeakPct','晚峰风电上限（%）',o.windPeakPct,4,28,.1)+
        input('eveningPvPct','晚峰光伏上限（%）',o.eveningPvPct,0,5,.1),'应用到研究方案')+
      note('度日增量单位为 ℃·日。冷热偏移已在用电量中体现。云南和贵州的原模型制冷系数为零，不能据此断定高温对实际负荷没有影响。手动月度参数优先。'))+
    section('本页备用与储能设置',form('security',input('reserve','备用占负荷比例（%）',s.reserve,0,25,.1)+
      pick('battery','四小时储能',{no:'不计入',yes:'按当日可充电量计入'},s.battery?'yes':'no'),'应用推演参数')+
      note('储能仅影响措施后结果。按基准功率的 80% 和 90% 往返效率试算，10—16 时以扣除备用后的余量充电，18—22 时按缺口分配，日间无可用余量则晚间不放电。不跨日结转。'));
}
function boundary(report,s,a,z,preview){
  const x=s.overrides.find(q=>q.id===a.id&&q.ym===z.ym);
  const keys=['peak','water','hydro','netE','netP'];
  const inputs=K.columns.slice(2).map((k,i)=>input(keys[i],k,x?.[keys[i]],
    i>2?-50000:i===0 ? .01 : 0,50000,'any',true)).join('');
  return section(names[a.id]+' · '+z.ym+' 月度参数',
    note('正数为净受入，负数为净送出。跨省全量计划生效时，分省净额仅保留供撤回后使用。水电发电量和顶峰能力指现有装机，均为已考虑水情后的数值。留空沿用模型，填零表示确实为零。')+
    form('override',inputs,'应用本月参数')+
    (x?btn('removeFix/'+a.id+'/'+z.ym,'恢复本月模型值'):'')+
    note('手动填写统调最大负荷后，按指定值缩放该月统调曲线。分月电量与全社会口径仍保留原研究方案。'))+
    section('分月参数批量核对',
      group(btn('template','下载月度参数模板')+'<label class="rr-file">选择参数 CSV<input type="file" data-pr-file accept=".csv,text/csv" aria-label="选择月度参数 CSV"></label>')+
      note('模板包含五省区 '+report.start+' 至 '+report.end+' 各月。空行跳过，同一省区同一月份整行替换，其他月份保留。确认前检查下面的预览。')+
      (preview?'<div class="pr-reading">待应用 '+preview.length+' 行'+table(K.columns,preview.map(K.overrideRow))+
        group(btn('apply','确认应用本批',true)+btn('cancel','取消本批'))+'</div>':'')+
      (s.overrides.length?fold('查看已保留月度参数 · '+s.overrides.length+' 行',table(K.columns,s.overrides.map(K.overrideRow))):''))+
    section(names[a.id]+' · 当前采用的供需边界',
      table(['月份','水电发电量','水电顶峰能力','净受入电量','净受入电力','全社会最大负荷','统调最大负荷','来源'],a.rows.map(q=>[q.ym,
        fmt(q.unit.water),fmt(q.firm.hydro),fmt(q.netE),fmt(q.netP),fmt(q.whole),fmt(q.grid),q.exchange?'跨省'+X.modes[q.exchange.mode]+'计划':q.applied?(q.override?'校准及手动参数':'已校准'):q.override?'有手动参数':'模型假设']))+
      note('本表含按调整后进度投入的增量电源，功率为万千瓦，电量为亿千瓦时。用电量与电源项目均需按对应月份校准。'));
}
function evidenceInput(book,i,delay=0){
  const e=book.entries[i],ref=book.sources[e.ref],other=book.sources[e.also];
  if(!e.key)throw Error('此条只供查阅');
  const source=ref.publisher+' · '+e.label+' '+ref.url+(other?' ｜ '+other.publisher+' '+other.date+' '+other.url:'');
  return {id:e.id,ym:e.period,key:e.key,value:e.value,date:ref.date,source,name:e.name||'',delay};
}
function publicData(book,a,r,report,s){
  if(!book)return note('本地公开资料未加载。仍可手动填写或导入校准资料。');
  const cite=k=>{
    const q=book.sources[k];
    return '<a target="_blank" rel="noopener noreferrer" href="'+esc(q.url)+'">'+esc(q.publisher)+' · '+esc(q.date)+' ↗</a>';
  };
  const cards=book.entries.map((e,i)=>{
    if(e.id!==a.id&&e.id!=='all')return '';
    const x=e.key?evidenceInput(book,i):null;
    let reason=x?C.eligible(x,r,report):'仅供核对';
    if(x&&C.history(x)&&a.rows.every(q=>q.ym.slice(5)!==x.ym.slice(5)))reason='本期无对应月份';
    if(x&&s.calibration?.some(y=>C.identity(x)===C.identity(y)))reason='同项已录入';
    return '<article class="pc-record"><div><small>'+esc(e.period)+' · '+esc(e.label)+'</small><strong>'+esc(e.display)+'</strong>'+
      '<p>'+esc(e.note)+'</p><div class="pc-cites">'+cite(e.ref)+(e.also?cite(e.also):'')+'</div></div>'+
      (reason?'<span>'+esc(reason)+'</span>':btn('pub/'+i,C.project(x)?'试算投产影响':'试算同月峰值'))+'</article>';
  }).join('');
  return section(names[a.id]+'及区域公开资料 <small>整理于 '+esc(book.asOf)+'</small>',
    note('按省区查阅。试算前请核对负荷统计范围和装机基准。公开资料不会自动改写研究方案。')+cards);
}
function coverage(report,s){
  const lines=report.areas.map(a=>{
    const count=keys=>a.rows.filter(z=>keys.some(k=>z.exchange&&k.startsWith('net')||z.applied?.keys.includes(k)||s.overrides.some(x=>x.id===a.id&&x.ym===z.ym&&x[k]!=null))).length;
    const n=a.rows.length,part=keys=>count(keys)+' / '+n;
    const entries=(s.calibration||[]).filter(x=>x.id===a.id);
    return [names[a.id],part(['peak','measured','proxy']),part(['netP']),part(['netE']),part(['water','inflow']),
      part(['hydro']),part(['coal','gas','nuclear','wind','solar']),
      entries.filter(C.project).length+s.projects.filter(x=>x.id===a.id).length];
  });
  return section('分省资料覆盖情况 <small>已调整月份 / 预测月份</small>',
    table(['省区','统调峰值','受送电力','受送电量','水电量或来水','水电顶峰','其他电源出力','增量项目数'],lines)+
    note('含分月参数、已采用校准资料和跨省计划。其他电源出力按当月至少一类有输入统计。项目数按已保存清单统计，未调整月份沿用模型。'));
}
function statusOf(a,q,s){
  const manual=s.overrides.find(x=>x.id===a.id&&x.ym===q.ym);
  const has=k=>manual?.[k]!=null||q.applied?.keys.includes(k);
  const anchor=q.applied?.anchor;
  const types=['coal','gas','nuclear','hydro','wind','solar'].filter(has);
  return [
    ['响应前统调峰值',fmt(q.grid)+' 万千瓦',has('peak')?'分月指定':anchor?(anchor.ym+(anchor.key==='proxy'?' 系统峰值代理':' 统调实绩校准')):'基准峰值比估算'],
    ['净受入电力',sign(q.netP)+' 万千瓦',q.exchange?'跨省计划 · '+X.modes[q.exchange.mode]:has('netP')?'分月指定':'夏季假设及情景修正'],
    ['净受入电量',sign(q.netE,2)+' 亿千瓦时',q.exchange?'跨省计划 · '+X.modes[q.exchange.mode]:has('netE')?'分月指定':'夏季电力假设 × 520 小时'],
    ['水电发电量',fmt(q.unit.water)+' 亿千瓦时',has('water')?(s.calibration?.some(x=>x.id===a.id&&x.ym===q.ym&&H.autoRow(x))?'水电预测已采用':'分月指定'):has('inflow')?'来水偏差与弹性':'五年同月日均值及水情'],
    ['分电源出力',types.length+' / 6 类',types.length?types.map(k=>C.tech[k]).join('、')+'已指定':'按装机及模型系数计算']
  ];
}
function calibrationForm(a,z,r){
  const items=['netP','netE','measured','peak','inflow','water','hydro','coal','gas','nuclear','wind','solar',...Object.keys(C.defs).filter(k=>k.startsWith('add_'))];
  const labels=Object.fromEntries(items.map(k=>[k,C.defs[k][0]+'（'+C.defs[k][1]+'）']));
  return form('calibrate',pick('key','指标与单位',labels,'netP')+date('ym','适用月份',z.ym)+
    input('value','数值','',-50000,50000,'any')+
    '<label data-pc-water hidden>水电量弹性（0—1）<input data-peak-edit name="coefficient" type="number" step="any" min="0" max="1" disabled></label>'+
    '<label data-pc-project hidden>项目名称<input data-peak-edit name="name" maxlength="40" disabled></label>'+
    '<label data-pc-project hidden>推迟月数<input data-peak-edit name="delay" type="number" min="0" max="36" value="0" disabled></label>'+
    '<label>资料日期<input data-peak-edit name="date" type="date" max="'+esc(C.cutoff(r))+'" required></label>'+
    '<label class="pc-source">资料来源及口径<input data-peak-edit name="source" maxlength="360" placeholder="填写发布单位、表名或研究假设" required></label>','预览影响')+
    note('净受入为正、送出为负。跨省全量计划优先，增量计划在原值上加减。电力和电量独立填写，未填项继续用原假设。来水偏枯填负值，须同时说明弹性的依据。')+
    fold('峰值、来水与电源如何生效',
      note('历史统调峰值须对应已归档的完整自然月。近五年同月优先选统调实绩，比照日均用电量变化估算未来同月峰值。1—2 月只有累计电量时不参与。指定预测月峰值优先。')+
      note('来水偏差与弹性只调整该月历史水电量基准，替代原水情折减。已输入水电发电量时不再叠加来水。水电顶峰能力须另行核对。')+
      note('煤、气、核电填写现有机组的可用功率，风光填写出力上限。新增装机单独填写，在计划月初开始计入。后续月份仍会计入，须排除已纳入基准的项目。')+
      note('同一省区、同月和同指标按新资料更新。项目按省区和名称匹配。“分月参数”已有同项时请先核对，避免重复。'));
}
function hydroPanel(data,a,z,r,report){
  const values=C.samples(data,a,K.codes[a.id],z.ym,report.cut);
  const history=values.filter(q=>q.full),yearOptions=Object.fromEntries(history.map(x=>[x.ym.slice(0,4),x.ym.slice(0,4)+' 年']));
  const median=history.map(x=>x.adjusted).sort((x,y)=>x-y)[2];
  const available=C.cutoff(r)>=C.today();
  const summary=values.map(x=>[x.ym,fmt(x.raw),fmt(x.adjusted),x.full?'五年样本':'近期参考']);
  return section(names[a.id]+' · '+z.ym+' 水电发电量参照 <small>亿千瓦时</small>',
    '<div class="pc-hydro">'+[['五年同月均值',a.water.totals[z.ym.slice(5)]*K.days(z.ym)],['五年同月中位数',median],
      ['最近同月 · '+values.at(-1).ym,values.at(-1).adjusted]].map(([k,v])=>'<div>'+esc(k)+'<b>'+fmt(v)+'</b></div>').join('')+'</div>'+
    (available?group(btn('hydroRef/median','本月用中位数试算')+btn('hydroRef/recent','本月用最近同月试算'))+
      form('waterYear',pick('year','全期按同一历史年逐月试算',yearOptions,a.water.end),'预览全期影响'):note('切换到最新资料后可按今天的取数日期生成水电试算。'))+
    group(link('load/risk/hydro','预测分月水电量与丰枯情景'))+
    note('按目标月天数折算。选定历史年后，各预测月使用该年同月的发电水平。仅替换基准水电量，忽略原水情对该项的折减。单独指定的净受入和水电顶峰能力仍保留。')+
    fold('展开各年数据与取值说明',table(['参考月','原电量','折算电量','用途'],summary)+
      note('来源为 Ember 中国分省发电量。发电量受水库调节、装机和消纳等因素影响，不能直接当作流域来水。试算资料日期取当天，参考月份随记录保存。')));
}
function previewCalibration(draft){
  const rows=draft.rows,changes=draft.changes;
  const display=rows.map(C.line);
  const plants=rows.some(C.project);
  const tableBody=changes.map(({id,ym,old,q})=>[names[id],ym,fmt(old.grid),fmt(q.grid),sign(q.after.source-old.after.source,2),
    sign(old.after.balance),sign(q.after.balance),sign(q.after.balance-old.after.balance),sign(q.after.pending-old.after.pending,2),...(plants?[sign(q.planned.balance-old.planned.balance),fmt(q.lostPower)]:[])]);
  const anchors=changes.filter(x=>x.q.applied?.anchor);
  const proxy=rows.some(x=>x.key==='proxy');
  return section('确认前核对 <small>尚未写入研究方案</small>',
    '<div class="pr-reading">本批 '+rows.length+' 条，其中更新 '+draft.updated+' 条。'+
      (changes.length?'共 '+changes.length+' 个省区月份的推演结果变化。':'主要结果没有变化，请检查是否已有优先参数或存在其他约束。')+'</div>'+
    (changes.some(x=>x.q.grid>x.q.whole+1e-6)?'<p class="pr-alert">试算中存在统调峰值超过全社会峰值估计的月份，请核对这两项的统计范围、单位和取值。</p>':'')+
    (rows.some(x=>x.key==='netP'||x.key==='netE')?note('电力、电量分别核对。只填一项时另一项保留原值，请检查送受方向及季节差异。'):'')+
    (proxy?note('本批含系统负荷代理值，仅作敏感性试算。不能据此判断统调预测精度。'):'')+
    (rows.some(C.project)?note('请先确认基准装机及其他项目中尚未计入这些机组。拟调整的月份按月初投产计算。'):'')+
    '<div class="pc-list">'+table(C.columns,display)+'</div>'+
    (draft.previous.length?fold('将被更新的原记录（'+draft.previous.length+' 条）','<div class="pc-list">'+table(C.columns,draft.previous.map(C.line))+'</div>'):'')+
    (rows.length===1&&C.project(rows[0])?form('postpone',input('delay','推迟月数',rows[0].delay,0,36),'更新试算'):'')+
    (anchors.length?table(['省区','预测月','参考月','参考峰值','按原模型回算','校准系数'],anchors.map(({id,ym,q})=>{
      const h=q.applied.anchor;
      return [names[id],ym,h.ym,fmt(h.observed),fmt(h.model),fmt(h.multiplier,4)];
    })): '')+
    (changes.length?'<div class="pc-list">'+table(['省区','月份','原统调峰值','新统调峰值','可供电量变化','原余量','新余量','余量变化','待替代电量变化',...(plants?['按期余量变化','延期少计顶峰能力']:[])],tableBody)+'</div>':'')+
    note('功率单位为万千瓦，电量单位为亿千瓦时。余量含备用，变化按本次试算减当前方案计算。'+(plants?'按期余量不计任何延期或需求侧措施，延期少计顶峰能力比较本次全部项目按期与延期的差额。':''))+
    group(btn('acceptCal','确认纳入当前方案',true)+btn('cancelCal','取消本批')));
}
function calibration(report,s,a,z,r,evidence,draft,data){
  if(draft)return previewCalibration(draft);
  const rows=s.calibration||[],anch=z.applied?.anchor;
  const held=rows.map((x,i)=>{
    const reason=C.eligible(x,r,report);
    const applied=a.rows.filter(q=>C.history(x)?q.applied?.anchor?.ym===x.ym:C.project(x)?q.ym>=shift(x.ym,x.delay):q.ym===x.ym);
    const note=reason||(!applied.length?'本期未采用':C.project(x)?'调整投产月 '+shift(x.ym,x.delay):'作用于 '+applied.map(q=>q.ym).join('、'));
    if(x.id!==a.id)return '';
    return '<article class="pc-record"><div><strong>'+x.ym+' · '+esc(x.name||C.defs[x.key][0])+'　'+fmt(x.value)+' '+C.defs[x.key][1]+'</strong>'+
      '<p>'+esc(note)+' · '+x.date+' · '+esc(x.source)+'</p></div>'+group((C.project(x)&&!reason?btn('retime/'+i,'调整投产'):'')+btn('deleteCal/'+i,'移除'))+'</article>';
  }).join('');
  return section(names[a.id]+' · '+z.ym+' 取值依据',
    group(btn('calTemplate','五省区模板')+btn('localTemplate','本省区模板')+'<label class="rr-file">导入校准资料<input data-pr-file="calibration" accept=".csv,text/csv" type="file" aria-label="选择校准 CSV"></label>'+
      (rows.length?btn('exportCal','导出校准资料'):'')+btn('addData','补充本月资料')+btn('evidence','查看公开资料'))+
    table(['指标','当前采用值','取值依据'],statusOf(a,z,s))+
    (anch?note('以 '+anch.ym+' 的 '+fmt(anch.observed)+' 万千瓦为参照，该月模型回算 '+fmt(anch.model)+' 万千瓦。按 '+fmt(anch.multiplier,4)+' 倍校准同月统调曲线。'):'')+
    note('水电量含新增机组。各类电源上限按基准装机填写。调整只对当前研究方案生效，刷新前请保存并核对研究包。'))+
    (rows.length?section(names[a.id]+'已录入资料 <small>全方案共 '+rows.length+' 条</small>',
      (held||note('本省区尚无校准记录。'))+group(btn('clearCal','清除五省区校准资料'))):'')+
    '<div data-pc-evidence>'+publicData(evidence,a,r,report,s)+'</div>'+
    section('补充资料 · '+names[a.id],calibrationForm(a,z,r))+
    hydroPanel(data,a,z,r,report)+coverage(report,s);
}
// 丰枯带按每个月的历史发电量分布构造，不表示某一来水频率。
function hydroChart(list,selected){
  const w=Math.max(760,list.length*54+56),h=244,max=Math.max(...list.flatMap(q=>[q.wet,q.base]),.1)*1.08;
  const x=i=>56+i*(w-89)/(list.length-1||1),y=v=>h-v/max*214;
  const xy=(q,i,k)=>x(i).toFixed(1)+','+y(q[k]).toFixed(1);
  const path=k=>list.map((q,i)=>xy(q,i,k));
  const grid=Array.from({length:5},(_,i)=>'<line x1="52" x2="'+(w-17)+'" y1="'+y(max*i/4)+'" y2="'+y(max*i/4)+'"/><text x="44" y="'+(y(max*i/4)+4)+'" text-anchor="end">'+fmt(max*i/4,max<10?2:1)+'</text>').join('');
  return '<figure class="ph-graph"><figcaption><b>分月水电发电量 · 亿千瓦时</b>'+
    '<span class="ph-main">中性</span><span class="ph-range">偏枯至偏丰</span><span class="ph-ref">五年同月</span></figcaption>'+
    '<div class="rr-scroll" tabindex="0"><svg role="img" aria-label="丰枯发电量范围和中性预测，详细数值见逐月表" viewBox="0 0 '+w+' 282" style="min-width:'+w+'px">'+grid+
    '<polygon fill="#ccebe6" points="'+path('wet').concat(path('dry').reverse()).join(' ')+'"/>'+
    '<polyline fill="none" stroke="#096c69" stroke-width="2.8" points="'+path('central').join(' ')+'"/>'+
    '<polyline fill="none" stroke="#af632c" stroke-dasharray="6 5" stroke-width="2" points="'+path('base').join(' ')+'"/>'+
    list.map((q,i)=>'<g><title>'+q.ym+'　偏枯 '+fmt(q.dry)+'　中性 '+fmt(q.central)+'　偏丰 '+fmt(q.wet)+'</title>'+
      (q.ym===selected?'<path d="M'+x(i)+' 20 V244" stroke="#327c7a" stroke-dasharray="3 4"/>':'')+
      '<circle r="'+(q.ym===selected?6:3.4)+'" fill="#0a7069" stroke="white" cx="'+x(i)+'" cy="'+y(q.central)+'"/>'+
      '<text x="'+x(i)+'" y="266" text-anchor="middle">'+q.ym.slice(2).replace('-','/')+'</text></g>').join('')+'</svg></div></figure>';
}
const phPct=x=>Number.isFinite(x)?fmt(x,2)+'%':'—';
const phChange=x=>Number.isFinite(x)?sign(x,2):'—';
function hydroScore(bundle,id){
  const head=['省区','样本数','五年同月误差率','所选方法误差率','变化（百分点）','平均绝对误差','实际用到降水的期数'];
  const sample=(x,label)=>[label,x.selected.n,phPct(x.base.wape),phPct(x.selected.wape),phChange(x.change),fmt(x.selected.mae),x.id==='sum'?'分省合计':x.rain];
  const items=['sum',...provinces].map(k=>sample(H.scores(bundle.history[1],k),k==='sum'?'五省区合计':names[k]));
  const leads=[1,3,6,12].map(k=>sample(H.scores(bundle.history[k],id),'提前 '+k+' 期'));
  const seasons=['高发月','平发月','低发月','pair'].map(k=>sample(H.scores(bundle.history[1],id,k),k==='pair'?'1—2 月合计':k));
  const label=H.methods[bundle.method];
  const methods=['sum',...provinces].map(k=>{
    const options=bundle.methods.filter(x=>x.id===k);
    const metric=m=>options.find(x=>x.method===m)?.selected.wape;
    const rain=metric('rain'),recent=metric('recent');
    return [k==='sum'?'五省区合计':names[k],...['base','recent','rain','auto'].map(m=>phPct(metric(m))),
      k!=='sum'&&!H.basins[k].length?'无匹配流域点':phChange(Number.isFinite(rain)&&Number.isFinite(recent)?rain-recent:null)];
  });
  return section('滚动回测 · '+label+' <small>提前 1 个统计期，剔除 1—2 月合计期</small>',
    table(head,items)+note('误差率为绝对偏差之和除以实绩之和，变化为所选方法减基准，负值表示误差下降。平均绝对误差单位为亿千瓦时。五省区按同月先加总，再核对。')+
    fold('降水能否改善预测 · 同一批单月对比',table(['地区','五年同月','前期发电修正','加入可用降水','滚动择优','降水带来的变化（百分点）'],methods)+
      note('表内均为水电量加权绝对误差率。最后一列比较加入降水前后，负值表示改进。广东和海南没有匹配的流域点，仍用前期发电修正。'))+
    fold(names[id]+'不同提前期与发电季节',table(['提前期',...head.slice(1)],leads)+table(['统计范围',...head.slice(1)],seasons)+
      note('高、低发月按起报时五年同月日均发电量比十二个月的平均水平高或低至少 15% 划分。其余为平发月。1—2 月合并后独立核对。不同提前期的样本范围可能不同。'))+
    group(link('load/tracking/hydro/'+bundle.method,'联动查看用电和水电偏差'))+
    note('历史回放逐期截断，不计入事前成绩。完整月份不代表当时已发布，历史修订可能影响数值。'));
}
function hydroReview(draft){
  const b=draft.water,tableRows=draft.changes.map(({id,ym,old,q})=>[names[id],ym,fmt(old.unit.water),fmt(q.unit.water),
    sign(q.unit.water-old.unit.water,2),sign(q.firm.hydro-old.firm.hydro,2),sign(q.after.balance-old.after.balance,2),sign(q.after.pending-old.after.pending,2)]);
  return section('确认前核对 · '+H.cases[b.scenario]+'情景',
    '<p class="pr-reading">拟写入 '+draft.rows.length+' 条分月水电量，含更新 '+draft.updated+' 条。保留 '+b.skipped.length+' 条既有约束。确认前不会改变当前研究方案。</p>'+
    note('下表含新增水电项目。变化按试算减当前方案计算。电量单位为亿千瓦时，功率单位为万千瓦。')+
    (tableRows.length?'<div class="pc-list">'+table(['省区','月份','原水电量','新水电量','水电量变化','顶峰能力变化','余量变化','待替代电量变化'],tableRows)+'</div>':note('本批计算结果未发生变化。'))+
    (b.skipped.length?fold('未覆盖的月度输入',table(['省区','月份','原因'],b.skipped.map(x=>[names[x.id],x.ym,x.reason]))):'')+
    fold('逐条查看拟采用值和取值依据','<div class="pc-list">'+table(C.columns,draft.rows.map(C.line))+'</div>')+
    group(btn('acceptCal','确认纳入当前方案',true)+btn('cancelCal','取消本批')));
}
function waterPanel(bundle,a,ym,s,report,r,settings){
  const id=a.id,groupName=names[id],{method,scenario}=settings;
  if(bundle.error)return section('水电量预测',note(esc(bundle.error)));
  const curves=bundle.projection,list=curves.find(x=>x.id===id).list;
  const pickMonth=list.find(q=>q.ym===ym),first=list[0],rain=first.prior.rain,gen=first.prior.power;
  const batch=H.proposed(s,r,curves,scenario);
  const total=(rows,k)=>sum(rows,k);
  const title=groupName+' · '+report.start+' 至 '+report.end;
  const reading=group(pick('waterMethod','水电方法',H.methods,method,true)+
    pick('waterCase','拟采用情景',H.cases,scenario,true)+btn('hydroCsv','导出水电预测与回测'));
  const info=note('水电量截至 '+first.cut+'。'+(first.cut<report.cut?'水电资料落后于共同截止期，按实际间隔计算提前月数。':'')+
    '近 3 月发电量较前三年同期日均水平变化 '+phPct(Number.isFinite(gen[1])?gen[1]*100:null)+'。'+
    (!H.basins[id].length?'缺少匹配的本地流域代表点，采用发电资料。':
      '参考'+H.basinsText(id)+'。'+(Number.isFinite(rain[1])?'近 3 月累计降水较常年变化 '+phPct(rain[1]*100)+'。':'完整降水月份不足，未用降水修正。')))+
    (bundle.weather.error?note('本地降水月表不可用，仅使用发电资料。'):'');
  const cards=[['偏枯情景',total(list,'dry'),'比中性少 '+fmt(total(list,'central')-total(list,'dry'))],
    ['中性情景',total(list,'central'),'比五年同月 '+sign(total(list,'central')-total(list,'base'),2)],
    ['偏丰情景',total(list,'wet'),'比中性多 '+fmt(total(list,'wet')-total(list,'central'))]];
  const adopted=(s.calibration||[]).filter(x=>H.autoRow(x)&&x.id===id&&x.ym>=report.start&&x.ym<=report.end);
  const current=Object.values(H.cases).map(k=>[k,adopted.filter(x=>x.source.startsWith(H.version+'｜'+k+'｜')).length])
    .filter(([,n])=>n).map(([k,n])=>k+' '+n+' 个月').join('、');
  const forecast=section(title+' 水电预测 <small>全期合计 · 亿千瓦时</small>',reading+info+
    '<div class="rr-cards">'+cards.map(([label,n,hint])=>'<div><span>'+label+'</span><b>'+fmt(n)+'</b><small>'+hint+'</small></div>').join('')+'</div>'+
    hydroChart(list,ym)+
    '<div class="ph-readout"><b>'+ym+' · '+pickMonth.seasonName+'</b><span>五年同月 '+fmt(pickMonth.base)+'</span><span>偏枯 '+fmt(pickMonth.dry)+'</span><span>中性 '+fmt(pickMonth.central)+'</span><span>偏丰 '+fmt(pickMonth.wet)+'</span><span>'+H.methods[pickMonth.used]+'</span></div>'+
    (current?note('本省区方案已存水电预测　'+current+'。切换下拉选项只改变试算，确认采用后才更新方案。'):'')+
    (method==='short'?note(first.h===1?'“下月”按水电资料期计算。本次只修正 '+shift(first.cut,1)+'，以后的月份沿用五年同月。':'水电资料落后，本期各月均超过一个自然月，采用五年同月。'):'')+
    note('图表按基准装机范围测算。只修正下月时，超过水电截止期一个自然月的预测沿用五年同月。偏枯和偏丰表示历史发电量波动幅度，不能解读为来水概率。')+
    fold('展开逐月数值与采用情况',table(['月份','发电季节','五年同月','偏枯','中性','偏丰','实际方法','拟处理'],list.map(q=>[
      q.ym,q.seasonName,fmt(q.base),fmt(q.dry),fmt(q.central),fmt(q.wet),H.methods[q.used],batch.notes.get(id+q.ym)])))+
    fold(ym+' · 取值依据',
      table(['水电量口径','亿千瓦时','说明'],[['五年同月',fmt(pickMonth.base),pickMonth.startYear+'—'+pickMonth.endYear+' 年同期日均值'],
        ['前期发电修正',fmt(pickMonth.recent),pickMonth.counts.recent+' 个训练月份'],
        ['发电与降水修正',fmt(pickMonth.rain),pickMonth.counts.rain+' 个训练月份'],
        ['本月中性值',fmt(pickMonth.central),H.methods[pickMonth.used]+(pickMonth.capped?'，情景受装机上限约束':'')]])+
      note('近 1、3、12 月发电偏差分别为 '+gen.map(x=>phPct(Number.isFinite(x)?100*x:null)).join('、')+'。滚动择优的候选结果为'+H.methods[pickMonth.auto]+'。')+
      (pickMonth.comparisons.length?table(['候选方法','对照','同样本期数','对照平均绝对误差','候选平均绝对误差','达到替换条件'],pickMonth.comparisons.map(x=>[
        H.methods[x.key],H.methods[x.against],x.n,fmt(x.reference),fmt(x.mae),x.pass?'是':'否'])):'')));
  const rows=curves.map(x=>[names[x.id],...['base','dry','central','wet'].map(k=>fmt(total(x.list,k))),
    x.list.filter(q=>q.used==='rain').length,x.list.filter(q=>q.used==='recent').length,H.basinsText(x.id)]);
  const groupSum=['五省区合计',...['base','dry','central','wet'].map(k=>fmt(curves.reduce((n,x)=>n+total(x.list,k),0))),'—','—','逐省相加'];
  const areaCase=bundle.comparison.map(x=>({label:x.label,...x.areas.find(y=>y.id===id)}));
  const locked=batch.skipped;
  const actions=group((batch.canApply?(batch.rows.some(x=>x.id===id&&x.ym===ym)?btn('hydroApply/'+id+'/'+ym,'预览 '+groupName+' '+ym):'')+
    (batch.rows.some(x=>x.id===id)?btn('hydroApply/'+id,'预览采用 · '+groupName,true):'')+
    btn('hydroApply/sum','预览采用 · 五省区'):'')+
    (s.calibration?.some(x=>x.id===id&&H.autoRow(x))?btn('hydroClear/'+id,'移除本省水电预测'):'')+
    (s.calibration?.some(H.autoRow)?btn('hydroClear/sum','移除五省区水电预测'):''));
  const effect=section(groupName+' · 丰枯情景对迎峰的影响',
    table(['方案或试算','全期水电量','最紧月份','含备用最小余量','待替代电量合计','水电受四小时约束月数','保留原输入月数'],
      areaCase.map(x=>[x.label,fmt(x.water),x.worst,fmt(x.balance),fmt(x.pending),x.limited,x.skipped]))+
    note('电量为亿千瓦时，余量为万千瓦。表中已计单列新增水电项目，原有分月参数、手工水电量和来水修正优先。水电顶峰能力仍受装机、已设水情及每日四小时可持续出力限制。')+
    (r.edition!=='latest'?note('当前为历史资料版本，仅供查阅。切换到最新资料后可试算并采用。'):
      note('拟采用'+H.cases[scenario]+'情景。五省区共 '+batch.rows.length+' 条可写入，'+locked.length+' 条保留原输入，其他月份已采用相同取值。写入的水电量按月固定，不叠加原水情对电量的折减。更换水情或滚动月份后请重新核对。'))+
    actions+
    (locked.length?fold('查看保留原输入的省区及月份',table(['省区','月份','原因'],locked.map(x=>[names[x.id],x.ym,x.reason]))):'')+
    note('确认后才影响本研究方案。已采用的月值和依据随方案保存，未采用的试算不写入研究包。'));
  const periodTable=H.annual(curves).map(x=>[x.period,x.id==='sum'?'五省区合计':names[x.id],fmt(x.base),fmt(x.dry),fmt(x.central),fmt(x.wet),fmt(x.wet-x.dry)]);
  return forecast+effect+section('按自然年汇总 <small>基准装机范围 · 亿千瓦时</small>',
    table(['统计范围','地区','五年同月','偏枯','中性','偏丰','丰枯差额'],periodTable)+note('不足一年的时段仅汇总预测月。全年数为所列十二个月相加，逐月情景不代表某一整年出现的概率。'))+
    section('五省区全期水电量对比 <small>亿千瓦时 · 基准装机范围</small>',
    table(['省区','五年同月','偏枯','中性','偏丰','降水修正月数','仅发电修正月数','降水代表点'],[groupSum,...rows])+
    note('各省同时偏枯或同时偏丰是组合压力假设，各省发电量相加不表示对应发生概率。'))+
    hydroScore(bundle,id)+fold('预测方法、资料来源和适用范围',
      note('五年同月采用起报时已完整结束的五年。前期发电修正将过去 1、3、12 月的累计发电量与前三年同期日均水平比较，并考虑目标月所处发电季节。发电与降水修正再引入截至起报期的近 1、3 月流域代表点降水距平，按提前月数分别做岭回归。至少需 18 个训练月份。')+
      note('滚动择优使用此前 24 个已完成目标月，同样本至少 12 个且平均绝对误差降低至少 5% 才替换。只修正下月优先用降水和发电，资料不足依次退回前期发电和五年同月。所有方法只读取水电截止月及以前的完整降水。')+
      note('以五年同月日均发电量的第 20、50、80 百分位差确定下调、上调幅度，按当月天数折算，并限制在零与满发电量之间。未模拟水库蓄泄、逐站调度和受电市场变化。')+
      note('水电取自 <a href="https://ember-energy.org/data/china-electricity-data/" target="_blank" rel="noopener noreferrer">Ember 中国分省发电量</a>，降水取自 <a href="https://open-meteo.com/en/docs/historical-weather-api" target="_blank" rel="noopener noreferrer">Open-Meteo</a> 历史月表（ERA5 / ERA5-Land，CC BY 4.0）。距平以 1991—2020 年同期为基准，双点等权。代表点降水与实测流域入流有别。'));
}
function method(a){
  return fold('计算方法、数据来源和适用范围',
    '<p>本页作规划研究筛查。各地使用五省区共同用电截止期。原迎峰页保留夏季峰值与通用利用小时模型，两页的时序和水电假设不同。</p>'+
    '<p>最大负荷按月电量和当月小时数确定平均值，按 CEpower 2025 情景曲线分配时段，以 2025 年全社会峰均比修正振幅。'+
    names[a.id]+'统调峰值默认按全社会峰值的 '+fmt(a.dispatch*100,1)+'% 估计。同步风光采用同小时陆风和光伏形状，晚峰另设出力上限。</p>'+
    '<p>参考曲线原始时标为 2024 年 1 月 1 日至 12 月 30 日，含闰日。保留原样本日序，分月电量按目标月天数折算。模型典型日不能确定实际高峰日期或实际缺电时长。</p>'+
    '<p>水电采用 Ember 中国分省 '+a.water.start+'—'+a.water.end+' 年同月日均发电量并按流域情景折减。水电顶峰能力同时受原迎峰系数和月电量每天可支撑四小时的上限约束。分省基准按原公式考虑偏枯。跨省全量计划直接按表计入，增量追加在分省参数之上。</p>'+
    '<p>煤电、气电分别受可用率和燃料折算小时约束。气电先分担剩余电量的 35%，再由煤电补足，仍有缺口再调用可用气电。月度待替代量按两者能力上限校核。电力按四小时窗口核算可用能力，与全月燃料消耗分别筛查。</p>'+
    '<p>装机和受送电为平台基准假设。原始曲线源自 <a href="https://github.com/Zheng-Energy/CEpower/tree/main/input/profiles/2025" target="_blank" rel="noreferrer noopener">CEpower</a>，水电序列见 <a href="https://ember-energy.org/data/china-electricity-data/" target="_blank" rel="noreferrer noopener">Ember</a>。没有省间断面校核、机组排程和实时调度约束。</p>'+
    group(link('load/match','风光时序匹配')+link('tools/flex-demand','逐时移峰与回补')));
}

const xStatus=m=>m.inactive?'整月停用':X.modes[m.mode]||'分省设定';
const xMoment=m=>m.short?'样本第 '+m.day+' 天 '+hour(m.hour):'无不足';
function exchangeInputs(report,r,ym){
  const options=Object.fromEntries(X.places.map(k=>[k,X.names[k]]));
  const pair=()=>pick('mode','计划口径',X.modes,'add')+pick('from','送端',options,'yn')+pick('to','受端',options,'gd');
  const number=(k,title,max=50000,optional=false)=>input(k,title,'',0,max,'any',optional).replace('按模型','可空');
  const common=()=>number('lossE','电量损耗率（%）',100)+number('lossP','电力损耗率（%）',100)+number('limit','送端上限（万千瓦）',50000,true);
  const source=()=>'<label>资料日期<input data-peak-edit name="date" type="date" required max="'+esc(C.cutoff(r))+'"></label>'+
    '<label class="pc-source">来源与口径<input data-peak-edit name="source" maxlength="360" required placeholder="计划表名、计量位置或假设依据"></label>';
  return section('编制送受电计划 <small>电量用亿千瓦时，电力用万千瓦</small>',
    group(btn('xSample','试看丰枯季算例',true)+link('load/risk/relief','比较跨省保供方案')+btn('xTemplate','下载计划模板')+
      '<label class="rr-file">导入分月计划 CSV<input data-pr-file="exchange" accept=".csv,text/csv" type="file" aria-label="导入分月送受电计划"></label>')+
    note('增量在现有省区净额上加减。全量按月替换五省区净额，未列省区当月按零计。每月每对地区只保留一个净方向，更新同一对时保留其他线路。若要切换口径，请先撤回当月计划。')+
    fold('按丰枯季分解年度计划',
      note('按两季各自天数分摊，丰期可跨年。只采用预测期内的月份，年计划不会挤到剩余月份。丰期和枯期电力分别填报。')+
      form('xSeason',input('year','年度',ym.slice(0,4),+report.start.slice(0,4),+report.end.slice(0,4))+pair()+
        number('energy','年送出电量')+input('start','丰期起月',5,1,12)+input('end','丰期止月',10,1,12)+
        number('share','丰期电量占比（%）',100)+number('wet','丰期送出电力')+number('dry','枯期送出电力')+common()+source(),'预览分解结果'))+
    fold('录入或调整单月计划',
      form('xMonth',date('ym','年月',ym)+pair()+number('energy','送出电量')+number('power','送出电力')+common()+
        number('checkE','受端核对电量',50000,true)+number('checkP','受端核对电力',50000,true)+source(),'核对送受两端'))+
    note('上限按送端填写，增量口径填新增可用上限。留空时不计可增送能力。受端核对值留空按损耗率折算，填入后差额超过 0.005 将提示核对。'));
}
function routesTable(rows){
  return '<div class="pc-list px-list">'+table(['年月','方向','口径','送出电量','损耗率 %','收到电量','送出电力','损耗率 %','收到电力','送端上限','受端电量差','受端电力差','资料日期','来源与口径'],rows.map(x=>{
    const {e,p,de,dp}=X.delivery(x);
    return [x.ym,X.route(x),X.modes[x.mode],fmt(x.energy,4),fmt(x.lossE),fmt(e,4),fmt(x.power),fmt(x.lossP),fmt(p),fmt(x.limit),fmt(de,4),fmt(dp,4),x.date,x.source];
  }))+'</div>'+note('受端差额为填报核对值减去计算受入值。横线表示未提供，不代表零。');
}
function exchangePreview(d){
  const months=d.next.filter(x=>d.keys.has(x.ym)),full=months.filter(x=>x.mode==='full'),zero=[];
  const detail=[];
  const summary=months.map(m=>{
    const before=d.before.find(x=>x.ym===m.ym);
    const missing=provinces.filter(k=>!m.rows.some(x=>x.from===k||x.to===k));
    if(m.mode==='full'&&missing.length)zero.push(m.ym+' '+missing.map(k=>names[k]).join('、'));
    for(const [i,a] of m.areas.entries()){
      const prev=before.areas[i];
      detail.push([m.ym,names[a.id],fmt(prev.actualE),fmt(a.actualE),fmt(prev.actualP),fmt(a.actualP),fmt(prev.pending),fmt(a.pending)]);
    }
    return [m.ym,xStatus(m),m.rows.length,fmt(m.lossE),sign(m.externalE,2),sign(m.diffE,2),sign(m.diffP,2),
      fmt(before.pending),fmt(m.pending),fmt(before.short),fmt(m.short)];
  });
  return section('核对送受电计划 · 尚未采用',
    '<p class="pr-reading">'+(d.demo?'教学假设，非实际协议。':'')+'本批 '+d.rows.length+' 条，更新 '+d.previous.length+' 条，影响 '+months.length+' 个月。'+
      (full.length?'其中 '+full.length+' 个月将替换五省区原净受入。原分省参数保留，撤回计划后恢复。':'原分省净额继续参与计算，待核差额保留。')+'</p>'+
    (zero.length?'<p class="pr-alert">以下省区未列入全量表，净受入电量和电力将一并归零。'+zero.join('，')+'。</p>':'')+
    table(['月份','口径','合并后条数','区内线损','区外净受电量','待核电量','待核电力','原待替代','新待替代','原同刻不足','新同刻不足'],summary)+
    note('电量单位为亿千瓦时，电力单位为万千瓦。同刻不足取含备用不足之和的月内最大值。')+
    fold('逐省核对采用前后',table(['月','省区','原净电量','新净电量','原净电力','新净电力','原待替代','新待替代'],detail))+
    fold('查看更新后的全部送受端与来源',routesTable(months.flatMap(x=>x.rows)))+
    (d.previous.length?fold('查看即将被替换的记录',routesTable(d.previous)):'')+
    group(btn('xAccept',full.length?'确认按表替换相应月份':'确认采用增量',true)+btn('xCancel','取消本批')));
}
function annualExchange(months,o){
  const years=[...new Set(months.map(m=>+m.ym.slice(0,4)))];
  return fold('对照年度线损与区外交换',table(['年度','全量月数','全量月份区内损耗','同期区外净电量','月度预测所填全年线损','全年差额'],years.map(y=>{
    const covered=months.filter(m=>m.ym.startsWith(String(y))&&m.mode==='full'),loss=sum(covered,'lossE');
    const input=o.lossYear===y?o.loss0:o.lossYear===y-1?o.loss1:null,v=Number.isFinite(input)?input:null;
    return [y,covered.length,covered.length?fmt(loss):'—',covered.length?sign(sum(covered,'externalE'),2):'—',fmt(v),v!=null&&covered.length===12?sign(loss-v,2):'—'];
  }))+note('全年差额为送受电表内损耗减去月度用电预测中单列的西电东送线损。两者范围可能不同，仅在全量计划覆盖 12 个月时列差额，不叠加。'));
}
function exchangePanel(months,ym,s,report,r,o){
  const m=months.find(x=>x.ym===ym),full=m.mode==='full',rows=s.exchange||[];
  const expired=rows.filter(x=>x.ym<report.start||x.ym>report.end).length;
  const flagged=months.filter(x=>x.inactive).length;
  const desc=m.inactive?'所选版本早于部分资料日期，该月计划全部暂停。':full?'本月按全量计划核对，区内线损只计一次。':
    m.mode?'增量已叠加到原分省假设，原待核差额仍保留。':'本月沿用分省设定，净额缺少双端计划核对。';
  const tiles=full?[['区内电量损耗',fmt(m.lossE),'亿千瓦时'],['区外净受电量',sign(m.externalE,2),'亿千瓦时'],['区域电量余量',sign(m.balance,2),'亿千瓦时'],['同步最小余量',sign(m.min),'万千瓦']]:
    [['待核电量差额',sign(m.diffE,2),'亿千瓦时'],['待核电力差额',sign(m.diffP,2),'万千瓦'],['分省待替代合计',fmt(m.pending),'亿千瓦时'],['最大同刻不足',fmt(m.short,1),'万千瓦']];
  const peak=months.reduce((a,b)=>b.short>a.short?b:a);
  const title=section('跨省送受电与区域平衡 <small>'+ym+' · '+xStatus(m)+'</small>',
    group(btn('xPeak','查看同刻不足最大月')+btn('xCsv','导出区域核对表',true)+
      (rows.length?btn('xExport','导出计划 CSV'):'')+(m.rows.length?btn('xRemove/'+m.ym,'撤回本月'):'')+(rows.length?btn('xRemove','撤回全部计划'):''))+
    '<div class="px-tiles">'+tiles.map(([k,v,u])=>'<div><small>'+k+'</small><strong>'+v+'</strong> '+u+'</div>').join('')+'</div>'+
    '<p class="pr-reading">'+desc+(full?'分省待替代合计 '+fmt(m.pending)+' 亿千瓦时。区域余量没有扣除省间送电限制，须同时查看分省不足。':
      '待核差额不认作区外来电，区域总余量暂不列示。')+'</p>'+
    (rows.some(x=>x.source.startsWith('教学假设'))?'<p class="pr-alert">本方案含教学假设，不能作为实际送受电计划。</p>':'')+
    (expired||flagged?note('有 '+expired+' 条记录在预测期外，另有 '+flagged+' 个月因资料版本暂停整月计划。可导出计划核对。'):'')+
    '<div class="px-strip" aria-label="分月同刻不足，万千瓦">'+months.map(z=>{
      const val=peak.short?100*z.short/peak.short:0;
      return '<button type="button" data-pr-act="xJump/'+z.ym+'" aria-pressed="'+(z.ym===ym)+'" aria-label="'+z.ym+' '+xStatus(z)+' 同刻不足 '+fmt(z.short,1)+' 万千瓦">'+
        '<b>'+fmt(z.short,0)+'</b><i style="height:'+val.toFixed(3)+'%"></i><span>'+z.ym.slice(2).replace('-','/')+'</span></button>';
    }).join('')+'</div>'+note('柱高为各月最大同刻不足，单位为万千瓦。点击月份查看五省区同一时刻的余量。'));
  const ledger=section(ym+' · 核对区内送受与区外交换',
    (m.rows.length?routesTable(m.rows):note('尚未填写本月计划。可用上方算例预览，或填写自己的送受电计划。'))+
    table(['指标','各省净额合计','区外净受入','区内损耗','待核差额'],[
      ['电量（亿千瓦时）',...['netE','externalE','lossE','diffE'].map(k=>fmt(m[k],4))],
      ['电力（万千瓦）',...['netP','externalP','lossP','diffP'].map(k=>fmt(m[k],2))]])+
    note('待核差额 = 各省净额合计 − 区外净受入 + 区内损耗。区外来电按区内受端计，外送按区内送端计。'+
      (full?'区域电量余量 = 本地可供上限 '+fmt(m.local)+' + 区外净受入 '+fmt(m.externalE)+' − 区内损耗 '+fmt(m.lossE)+' − 措施后需求 '+fmt(m.demand)+'。':''))+
    table(['省区','计划送出电量','计划收到电量','采用净电量','计划送出电力','计划收到电力','采用净电力','月度待替代'],m.areas.map(a=>
      [names[a.id],fmt(a.outE),fmt(a.inE),sign(a.actualE,2),fmt(a.outP),fmt(a.inP),sign(a.actualP,2),fmt(a.pending)]))+
    note('计划列只计本月已生效的线路。采用净额进入迎峰推演，正数为净受入。')+annualExchange(months,o));
  const senders=m.areas.filter(a=>a.outE||a.outP);
  const outgoing=senders.length?section('送端能否支撑计划外送 <small>电力用万千瓦，电量用亿千瓦时</small>',
    table(['送端','计划送出电量','月电量余量','计划送出电力','最紧时含备用余量','最紧样本时刻','核对重点'],senders.map(a=>
      [names[a.id],fmt(a.outE),sign(a.energyRoom,2),fmt(a.outP),sign(a.powerRoom,2),'第 '+a.tightDay+' 天 '+hour(a.tightHour),X.senderStatus(a)]))+
    note('按计划送受后，分省检查可供电量和最紧时刻余量。负值提示应核实电源、来水或送受电安排，不能直接认定为无法履约的规模。各省最紧时刻可能不同。')+
    group(btn('xHydro','核对水电预测')+btn('calibrate','核对可用出力'))):'';
  const aid=section('省间互济试算 <small>含备用 · 万千瓦</small>',
    '<p class="pr-reading">'+(m.short?xMoment(m)+' 五省区同刻不足合计 '+fmt(m.short)+' 万千瓦。按已填方向试送一小时，受端可增加 '+fmt(m.help)+' 万千瓦，仍有 '+fmt(m.remaining)+' 万千瓦不足。':'本月各样本时刻均满足假设备用要求，未试送。')+'</p>'+
    (m.short?table(['省区','同刻余量','月度电量余量（亿千瓦时）','试送','试收','试送后同刻余量'],m.areas.map(a=>{
      const sent=sum(m.moves.filter(x=>x.from===a.id),'send'),got=sum(m.moves.filter(x=>x.to===a.id),'receive');
      return [names[a.id],sign(a.margin,2),sign(a.energyRoom,2),fmt(sent),fmt(got),sign(a.margin+got-sent,2)];
    }))+ (m.moves.length?table(['试送方向','通道可增送','送端增送','损耗','受端增加'],m.moves.map(x=>
      [X.route(x),fmt(x.room),fmt(x.send),fmt(x.loss),fmt(x.receive)])):note('未找到同时满足方向、送端余量、月电量和通道上限的增送空间。')):'')+
    note('取五省区含备用不足之和最大的同一时刻，优先支援不足较大的受端。增送电力受送端扣除备用后的同刻余量、月度可供电量余量和通道剩余能力共同限制。按一小时核对电量，扣除损耗后计入受端。试算不改变原计划。'));
  return title+exchangeInputs(report,r,ym)+ledger+outgoing+aid+
    section('分月区域核对 <small>亿千瓦时、万千瓦</small>',
      table(['年月','口径','区内线损','区外净受电量','待核电量','区域电量余量','分省待替代','同步最小余量','同刻不足','试送后不足'],months.map(z=>
        [z.ym,xStatus(z),fmt(z.lossE),fmt(z.externalE),fmt(z.diffE),z.mode==='full'?sign(z.balance,2):'—',fmt(z.pending),z.mode==='full'?sign(z.min,2):'—',fmt(z.short),fmt(z.remaining)]))+
      note('同步最小余量先在同一小时汇总五地余量，再取月内最小值。同刻不足只加总各省区负余量的绝对值。两者可能出现在不同时刻。'));
}
const V=root.ReliefStudy;
function reliefForm(v){
  const p=v.p,field=(k,t,min,max,step='any')=>input(k,t,p[k],min,max,step);
  const block=(t,x)=>'<fieldset><legend>'+t+'</legend><div class="rv-fields">'+x+'</div></fieldset>';
  return '<form data-pr-form="relief" class="rv-form">'+
    block('01　送端计划调整',field('ynE','云南减送电量',0,50000)+field('ynP','云南减送电力',0,50000)+
      field('gzE','贵州增送电量',0,50000)+field('gzP','贵州增送电力',0,50000))+
    block('02　广东煤电与气电',field('coalPct','煤电可用率提高至（%）',0,100)+field('gasHours','气电燃料小时提高至',0,744)+
      note('保留原有更高值。已指定的煤电出力、燃料和装机限制继续生效。气源增加可能只改善电量。'))+
    block('03　广东需求响应',pick('mode','响应方式',formats,p.mode)+field('power','申报容量（万千瓦）',0,10000)+
      field('rate','兑现率（%）',0,100)+field('days','最多响应天数',1,31,1)+field('start','启动时刻',0,23,1)+field('duration','持续小时',1,8,1)+
      field('back','移峰回补时刻',0,23,1)+field('hours','回补小时',1,12,1))+
    note('电量用亿千瓦时，电力用万千瓦。送端调整填正数，填 0 保持原计划。储能采用广东基准四小时装机的 80%，只用当日午间余量充电。')+
    '<button type="submit" class="rr-main">按新参数重算</button></form>';
}
function reliefChart(v,x){
  const b=v.list[0],rows=V.hours(v,x.key);
  const top=Math.max(1,...rows.flatMap(h=>[h.before,h.after]));
  const bars=rows.map(h=>{
    const caption=hour(h.hour)+'，原措施 '+fmt(h.before)+'，所选 '+fmt(h.after)+' 万千瓦';
    return '<div title="'+caption+'" aria-label="'+caption+'"><div><i style="height:'+(100*h.before/top).toFixed(3)+'%"></i>'+
      '<i style="height:'+(100*h.after/top).toFixed(3)+'%"></i></div><small>'+String(h.hour).padStart(2,'0')+'</small></div>';
  }).join('');
  return section('同一天各时刻还差多少 <small>含备用 · 万千瓦</small>',
    '<div class="rv-key"><span>维持原措施</span><span>所选方案</span><b>样本第 '+(x.short?x.day:b.day)+' 天</b></div>'+
    '<div class="rv-scroll" tabindex="0"><div class="rv-chart">'+bars+'</div></div>'+
    note('原方案最紧时刻为 '+V.when(b)+'，所选方案为 '+V.when(x)+'。'+
      (b.short?'在原最紧时刻，所选方案还差 '+fmt(x.atOriginal)+' 万千瓦。':'')+
      '图中两组数值采用相同的样本时点。柱高按本图最大值 '+fmt(top)+' 万千瓦换算。')+
    fold('查看逐小时数值',table(['时刻','原含备用不足','所选含备用不足','缓解量','原不含备用缺口','所选不含备用缺口'],rows.map(h=>
      [hour(h.hour),fmt(h.before),fmt(h.after),sign(h.gain,2),fmt(h.oldLoad),fmt(h.newLoad)]))));
}
function reliefComparison(v,x){
  const cols=['点击查看方案','含备用不足','缓解量','不含备用缺口','缓解量','待替代电量','缓解量','风险加重省区'];
  const body=v.list.map(q=>{
    if(q.disabled)return '<tr class="rv-disabled"><th scope="row">'+q.label+'</th><td colspan="7">'+esc(q.disabled)+'</td></tr>';
    const active=x.key===q.key;
    const change=n=>'<td class="'+(n<0?'rv-bad':'rv-good')+'">'+(q.key==='base'?'—':sign(n,2))+'</td>';
    return '<tr'+(active?' class="rv-picked"':'')+'><th scope="row"><button type="button" data-pr-act="rvPick/'+q.key+'" aria-pressed="'+active+'">'+q.label+'</button></th>'+
      '<td>'+fmt(q.short)+'</td>'+change(q.powerGain)+'<td>'+fmt(q.deficit)+'</td>'+change(q.loadGain)+
      '<td>'+fmt(q.pending)+'</td>'+change(q.energyGain)+'<td>'+(q.worse.map(id=>names[id]).join('、')||'—')+'</td></tr>';
  }).join('');
  return section('各方案能缓解多少不足 <small>电力用万千瓦，电量用亿千瓦时</small>',
    '<div class="rr-scroll rv-table" tabindex="0"><table><thead><tr>'+cols.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+body+'</tbody></table></div>'+
    note('所有方案与同月、同天气下的原措施比较。缓解量为正表示不足减少，为负表示加重。最后一列列出含备用不足、顶峰缺口或待替代电量任一增加的省区。')+
    note('含备用不足最小的方案之一为“'+V.pick(v,v.bestPower).label+'”，待替代电量最少的方案之一为“'+V.pick(v,v.bestEnergy).label+'”。未比较成本与实际可兑现性。'));
}
function reliefPanel(v,key,menu){
  const x=V.pick(v,key),b=v.list[0],p=v.p;
  const choices=Object.fromEntries(v.list.filter(a=>!a.disabled).map(a=>[a.key,a.label]));
  const lead=section('跨省保供方案比较 <small>'+v.ym+' · '+V.cases[p.situation]+'</small>',
    group(pick('ym','目标月份',menu,v.ym,true)+pick('rvWeather','天气与水情',V.cases,p.situation,true)+
      pick('rvChoice','查看方案',choices,x.key,true)+btn('rvDemo',v.demo?'退出算例':'试看 7 月教学算例',!v.demo))+
    (v.examples?'<p class="pr-alert">'+(v.demo?'教学预览使用初始研究参数和假设的送受电表，独立于当前研究方案。':'当前方案含教学送受电假设。')+'结果不能作为实绩或调度安排。</p>':'')+
    (v.adjusted?'<p class="pr-alert">本月计划已经调整，本次减送和增送会在当前值上继续加减。若要从原计划重算，请先切换到同天气对照。</p>':'')+
    (!v.full?'<p class="pr-alert">本月缺少生效的全量送受电表。先比较广东本地措施，跨省调整需在“跨省送受电”核对计划和上限。</p>':'')+
    '<div class="rv-tiles">'+[['同刻最大含备用不足',b.short,x.short,'万千瓦'],['同刻最大顶峰缺口',b.deficit,x.deficit,'万千瓦'],['五省区待替代电量合计',b.pending,x.pending,'亿千瓦时']].map(([t,a,n,u])=>
      '<div><span>'+t+'</span><strong>'+fmt(n)+'</strong> '+u+'<small>原措施 '+fmt(a)+'　'+(n>a?'增加 ':'减少 ')+fmt(Math.abs(a-n))+'</small></div>').join('')+'</div>'+
    '<p class="pr-reading"><b>'+x.label+'</b>　'+(x.short?'最紧时刻为 '+V.when(x)+'，含备用不足样本小时从 '+b.tight+' 个变为 '+x.tight+' 个。':'各样本时刻均能满足假设备用要求。')+
      (x.worse.length?x.worse.map(id=>names[id]).join('、')+'至少一项不足增加，请核对分省结果。':'')+esc(x.note)+'</p>'+
    group(btn('enFrom','核对所选方案能持续几天',true)+btn('costFrom','比较各方案成本')+btn('rvCsv','导出方案比较表')+(!v.demo&&key!=='base'?btn('rvSave','另存为研究方案',true):'')+
      link('load/risk/exchange','核对送受电计划')+link('load/scenarios','保存研究包'))+
    note('本页为试算。气象水情按所选情景统一设置，制冷 '+v.opt.summer+'、采暖 '+v.opt.winter+' ℃·日，备用 '+v.base.reserve+'%。另存时保留同天气对照和原方案。')+
    note('本轮试算参数　云南减送 '+fmt(p.ynE)+' 亿千瓦时、'+fmt(p.ynP)+' 万千瓦，贵州增送 '+fmt(p.gzE)+' 亿千瓦时、'+fmt(p.gzP)+
      ' 万千瓦。广东煤电可用率目标 '+p.coalPct+'%，气电燃料 '+p.gasHours+' 小时，'+formats[p.mode]+' '+p.power+' 万千瓦，兑现率 '+p.rate+'%。各方案只计入名称所列措施。')+
    fold('调整减送、增送、煤气电和需求响应参数',reliefForm(v)));
  const detail=section('措施后哪些省区仍有不足 <small>'+x.label+'</small>',
    table(['省区','含备用不足','缓解量','不含备用缺口','待替代电量','缓解量','本省最紧时刻','区域最紧时本省余量'],x.areas.map(z=>
      [names[z.id],fmt(z.short),sign(z.powerGain,2),fmt(z.deficit),fmt(z.pending),sign(z.energyGain,2),V.moment(z.day,z.hour),x.short?sign(z.atWorst,2):'—']))+
    note('各省按自身最紧时刻核对，不能把五地最大缺口直接相加。区域按每一时刻各省不足之和取最大值。'+
      (v.full?'不考虑额外省间互济时，五地最小同步余量为 '+sign(x.min,2)+' 万千瓦，月电量余量合计 '+sign(x.energy,2)+' 亿千瓦时。':'分省受送假设尚未配平，暂不列区域总余量。')));
  const routes=section('两端调整与损耗 <small>列示跨省措施的可采用幅度</small>',
    table(['措施','拟调电量','可调电量','拟调电力','可调电力','广东电量变化','广东电力变化','核对结果'],[v.yn,v.gz].map(z=>[
      z.key==='yn'?'云南减送':'贵州增送',fmt(z.wantE),z.blocked?'—':fmt(z.usedE),fmt(z.wantP),z.blocked?'—':fmt(z.usedP),
      z.blocked?'—':sign(z.creditE,2),z.blocked?'—':sign(z.creditP,2),z.reason||z.note||'满足设定条件']))+
    note('云南减送不超过原计划。贵州增送同时受通道余量、送端月度电量和最紧时刻扣除备用后的余量限制。电量与顶峰电力分别调整。')+
    (v.gz.source&&!v.gz.reason?note('贵州可增送电力按通道余量 '+fmt(v.gz.lineP)+' 和送端余量 '+fmt(v.gz.spareP)+' 万千瓦取小。电量按 '+fmt(v.gz.lineE)+' 和 '+fmt(v.gz.spareE)+' 亿千瓦时取小。'):'')+
    (v.full?note('所选方案区内损耗 '+fmt(x.lossE)+' 亿千瓦时、'+fmt(x.lossP)+' 万千瓦。下表列出实际进入本次推演的各条假设。')+
      fold('查看所选方案当月计划及来源',routesTable(x.plan.exchange.filter(a=>a.ym===v.ym))):''));
  const local=section('广东本地措施实际计入多少 <small>'+x.label+'</small>',
    table(['电源','可供电量上限','计入电量','比原措施变化','顶峰能力','比原措施变化'],[
      ['煤电',fmt(x.coalRoom),fmt(x.coal),sign(x.coalChange,2),fmt(x.coalP),sign(x.coalP-b.coalP,2)],
      ['气电',fmt(x.gasRoom),fmt(x.gas),sign(x.gasChange,2),fmt(x.gasP),sign(x.gasP-b.gasP,2)]])+
    table(['储能充电','储能放电','往返损耗','响应样本天数','移出或中断','回补','净中断电量','回补时段最大不足'],[
      [fmt(x.charge,3),fmt(x.release,3),fmt(x.loss,3),x.events,fmt(x.removed,3),fmt(x.returned,3),fmt(x.cut,3),fmt(x.rebound)]])+
    note('储能不增加月度电量供应，往返损耗计入用电。原方案广东储能放电 '+fmt(b.release,3)+' 亿千瓦时，响应 '+b.events+' 天。')+
    v.notes.map(t=>note(esc(t))).join('')+
    fold('五省区用电与水电假设',table(['省区','全社会月用电量','水电量','水电顶峰'],v.water.map(t=>[names[t.id],fmt(t.demand),fmt(t.energy),fmt(t.power)]))));
  return '<div class="rv-panel">'+lead+reliefComparison(v,x)+detail+((b.short||x.short)?reliefChart(v,x):note('两方案各样本时刻均无含备用不足。'))+routes+local+'</div>';
}
const U=root.Endurance;
const seqDay=d=>d?'第 '+d+' 天':'—';
function enduranceForm(t,menu,locked){
  const p=t.p,field=(k,label,lo,hi,step=1)=>input(k,label,p[k],lo,hi,step);
  const box=(heading,body)=>'<fieldset><legend>'+heading+'</legend><div class="rv-fields">'+body+'</div></fieldset>';
  const areaInput=(id,k,txt,optional=true)=>input(id+'_'+k,txt,p.areas[id][k],0,optional?1e7:31,optional?'any':1,optional).replace('按模型','按上限折算');
  return '<form data-pr-form="endurance" class="rv-form en-form">'+
    box('连续窗口与减供时间',pick('ym','目标月',locked?{[p.ym]:p.ym}:menu,p.ym)+field('days','连续天数',1,31)+
      field('start','起始样本日，0 为自动',0,31)+field('stressFrom','第几天开始减供',1,31)+field('stressDays','减供持续天数',0,31)+
      field('coalPct','减供期日到煤保留（%）',0,100,'any')+field('gasPct','日供气保留（%）',0,100,'any')+field('flowPct','小时供气保留（%）',0,100,'any'))+
    note('起始日填 0 时，按原方案未调用储能和响应前的同刻含备用不足，选累计值最高的连续窗口。各天按原顺序计算。减供天数填 0 可测试常态补给。')+
    fold('分省库存、到煤和供气条件',
      box('折算假设',field('coalDays','默认期初存煤天数',0,365,'any')+field('coalUse','标煤耗（克/千瓦时）',1,1000,'any')+
        field('gasUse','气耗（立方米/千瓦时）',.01,1,'any'))+
      note('可用存煤已扣除不能动用的底量。空白按各省当月煤气电上限折算，填 0 表示确无可用量。数值为减供前条件，减供期间统一按保留比例计算。')+
      provinces.map(id=>box(names[id],areaInput(id,'stock','可用存煤（万吨标煤）')+areaInput(id,'arrival','日到煤（万吨标煤）')+
        areaInput(id,'gas','日供气（万立方米）')+areaInput(id,'flow','小时供气（万立方米/小时）')+areaInput(id,'prior','本月此前已响应天数',false))).join(''))+
    fold('储能跨日与需求响应恢复',
      box('储能',pick('storage','储能范围',U.modes,p.storage)+field('soc','期初荷电率（%）',0,100,'any')+
        field('efficiency','往返效率（%）',1,100,'any'))+
      box('需求响应',field('consecutive','最多连续调用天数',1,31)+field('rest','连续调用后休息天数',0,31)+field('retention','连调次日能力保留（%）',0,100,'any'))+
      note('容量、兑现率、移峰回补及月度次数沿用所选方案。休息天数为 0 时不强制间隔。未设置响应的省区不会自动加入响应资源。'))+
    '<div class="en-source"><label>数据来源或试算依据<input name="source" value="'+esc(p.source)+'" required maxlength="240"></label>'+
    '<button type="submit" class="rr-main">按新条件重算</button></div></form>';
}
function enduranceChart(t,area,day){
  const v=t.results[area],scale=Math.max(.000001,...v.days.flatMap(d=>[d.normal,d.total]));
  const groups=v.days.map(d=>{
    const caption='第 '+d.day+' 天，常态 '+fmt(d.normal,3)+'，试算 '+fmt(d.total,3)+' 亿千瓦时';
    return '<button type="button" class="'+(d.stress?'en-stress':'')+'" data-pr-act="enGo/'+area+'/'+d.day+'" aria-pressed="'+(d.day===day)+
      '" title="'+caption+'" aria-label="'+caption+'"><strong>'+fmt(d.total,2)+'</strong><span><i style="height:'+100*d.normal/scale+
      '%"></i><i style="height:'+100*d.total/scale+'%"></i></span><small>第 '+d.day+' 天</small></button>';
  }).join('');
  const heat=provinces.map(id=>'<div class="en-row"><b>'+names[id]+'</b>'+t.results[id].days.map(d=>{
    const label=names[id]+'第 '+d.day+' 天，最大缺口 '+fmt(d.peak)+' 万千瓦，含备用不足 '+fmt(d.short)+' 万千瓦';
    return '<button type="button" data-pr-act="enGo/'+id+'/'+d.day+'" class="'+(d.peak?'en-gap':d.short?'en-low':'en-ok')+
      '" aria-pressed="'+(area===id&&day===d.day)+'" title="'+label+'" aria-label="'+label+'">'+
      (d.peak?(d.peak<1?'&lt;1':fmt(d.peak,0)):d.short?'备用':'满足')+'</button>';
  }).join('')+'</div>').join('');
  return '<div class="en-legend"><span>常态补给</span><span>试算补给</span><small>单位为亿千瓦时，浅橙底色标出减供期</small></div>'+
    '<div class="en-scroll" tabindex="0"><div class="en-grid" style="--en-days:'+t.p.days+'"><div class="en-row en-bars"><b>缺口<br>电量</b>'+groups+'</div>'+heat+'</div></div>'+
    note('下表色块为各省当日最大负荷缺口（万千瓦）。橙色数字表示存在缺口，“备用”表示仅备用不足。点击色块查看当日燃料与逐时明细。');
}
function enduranceArea(t,area,day){
  const v=t.results[area],d=v.days[day-1],z=t.zones[area];
  const evening=d.hourly.slice(18,22),use=x=>x.gas*t.p.gasUse;
  const peak=evening.reduce((a,b)=>b.gas>a.gas?b:a);
  return section(names[area]+' · 第 '+day+' 天 <small>参考样本第 '+(t.start+day-1)+' 天</small>',
    '<p class="pr-reading">'+names[area]+'当日缺口电量 '+fmt(d.total,3)+' 亿千瓦时，较常态补给 '+sign(d.delta,3)+' 亿千瓦时。'+
      '当日约束为 '+U.issuesText(d)+'。'+(d.dr.amount?'调用需求响应 '+fmt(d.dr.amount)+' 万千瓦。':'')+'</p>'+
    '<div data-pr-gas><h4>晚峰供气与响应回补</h4>'+
    note('日供气上限 '+fmt(d.gasIn)+' 万立方米，全天耗气 '+fmt(d.gasUsed)+' 万立方米。18—22 时最高用气流量 '+fmt(use(peak))+
      ' 万立方米/小时，逐时供气上限 '+fmt(d.flow)+' 万立方米/小时。日气量不能跨日结转。')+
    table(['时刻','气电出力','用气流量','流量余量','响应净变化','含备用余量','负荷缺口'],evening.map(x=>
      [hour(x.hour),fmt(x.gas),fmt(use(x)),fmt(d.flow-use(x)),sign(x.adjusted-x.load),sign(x.margin),fmt(x.missing)]))+
    note('流量用万立方米/小时，按气耗 '+fmt(t.p.gasUse,3)+' 立方米/千瓦时折算。其余用万千瓦。响应净变化为负表示移出或中断，为正表示回补。当天移出或中断 '+
      fmt(d.dr.removed)+' 万千瓦时，回补 '+fmt(d.dr.returned)+' 万千瓦时。流量有余时，日供气总量仍可能限制发电。')+'</div>'+
    '<h4>煤气供需与补给</h4>'+table(['日初存煤','到煤','耗煤','日末存煤','日供气上限','耗气','需补煤','需补气','流量需增加'],[
      [d.stock,d.arrival,d.used,d.end,d.gasIn,d.gasUsed,d.moreCoal,d.moreGas,d.moreFlow].map(n=>fmt(n))])+
    note('煤为万吨标煤，气为万立方米，流量为万立方米/小时。补给需求按常态组的逐日耗用测算。')+
    '<h4>储能和响应能否接续</h4>'+
    table(['试算日','期初可放','充电','放电','损耗','期末可放','响应功率','移出或中断','回补','剩余休息天数','响应情况'],v.days.map(x=>
      [seqDay(x.day),fmt(x.initial),fmt(x.charge),fmt(x.discharge),fmt(x.loss),fmt(x.soc),fmt(x.dr.amount),fmt(x.dr.removed),fmt(x.dr.returned),x.dr.wait,
        U.issues[x.dr.reason]||(x.dr.amount?'已调用':z.dr?'未触发':'未设置')]))+
    note('储能及响应电量为万千瓦时，功率为万千瓦。储能可用功率 '+fmt(z.power)+' 万千瓦。'+
      (z.dr?'响应申报 '+fmt(z.dr.power)+' 万千瓦，兑现率 '+fmt(z.dr.rate)+'%，每月上限 '+z.dr.days+' 天，期前已调用 '+z.prior+' 天。':'所选方案未给本省配置响应。'))+
    fold('逐日煤气收支与补给需求',table(['日序','期初煤','到煤','耗煤','期末煤','可供气量','耗气','需补煤','需补气','需增流量'],v.days.map(x=>
      [seqDay(x.day),...[x.stock,x.arrival,x.used,x.end,x.gasIn,x.gasUsed,x.moreCoal,x.moreGas,x.moreFlow].map(n=>fmt(n))])))+
    fold('第 '+day+' 天逐小时平衡',note('功率用万千瓦，储能可放电量用万千瓦时，用气流量用万立方米/小时。')+
      table(['时刻','统调负荷','响应净变化','响应后负荷','非煤气出力及净受入','其中净受入','煤电','气电','用气流量','储能充电','储能放电','可放电量','含备用余量','负荷缺口'],
      d.hourly.map(x=>[hour(x.hour),fmt(x.load),sign(x.adjusted-x.load),...[x.adjusted,x.fixed,z.net[x.hour],x.coal,x.gas,use(x),x.charge,x.release,x.soc,x.margin,x.missing].map(n=>fmt(n))]))));
}
function enduranceComparison(view){
  const list=view.alternatives;
  if(!view.options?.length)return '';
  if(!list)return group(btn('enAll','按同一窗口复算 '+view.options.length+' 套方案',true))+
    note('复算后可随逐日核对表一起导出。各方案沿用本页所选方案的样本时段、期初存煤和补给条件。');
  const valid=list.filter(x=>!x.disabled);
  const best=k=>{
    const value=Math.min(...valid.map(x=>x[k]));
    const first=valid.filter(x=>Math.abs(x[k]-value)<1e-6);
    return esc(first[0].label)+(first.length>1?'等 '+first.length+' 套':'');
  };
  return '<div class="en-comparison"><h4>同一窗口下各方案表现</h4>'+
    '<p class="pr-reading">累计缺口电量最少的方案为“'+best('total')+'”，最大负荷缺口最小的方案为“'+best('peak')+'”。</p>'+
    table(U.columns,list.map(x=>U.line(x).map((n,i)=>typeof n==='number'&&![4,7].includes(i)?fmt(n):n)))+
    note('单位为亿千瓦时、万千瓦。以所选方案的样本时段、起始库存和实物补给为共同条件。受各自出力及燃料小时限制，实际可消耗量可能不同。结果已加入导出表。')+'</div>';
}
function endurancePanel(view,menu){
  const {t,area,day,preview,compare,label,saved}=view,{results:a,p}=t,v=a[area],title=area==='sum'?'五省区':names[area];
  const period=p.stressDays?'第 '+p.stressFrom+' 至 '+(p.stressFrom+p.stressDays-1)+' 天减供':'按常态补给';
  const all=['sum',...provinces],region=id=>id==='sum'?'五省区':names[id];
  const intro=section('连续多日保供能力评估 <small>'+p.ym+' · '+p.days+' 天</small>',
    group(btn('enDemo',preview?'回到当前研究方案':'试看 7 天教学算例',!preview)+btn('enCsv','导出逐日与逐时核对表')+btn('costWindow','按本窗口比较成本')+
      (preview?btn('enReturn','查看保供方案比较'):btn('enSave','纳入当前方案',true)+(saved?btn('enClear','移除已存条件'):''))+
      link('load/scenarios','保存研究包'))+
    (preview||t.example?'<p class="pr-alert">'+(t.example?'含教学假设，不能作为实际保供结论。':'')+(preview?'当前为独立预览，不会写入原方案。':'')+'</p>':'')+
    '<p class="en-meta"><b>'+esc(label)+'</b>　参考样本第 '+t.start+' 至 '+(t.start+p.days-1)+' 天，'+period+'。'+
      (preview?'':saved?(JSON.stringify(saved)===JSON.stringify(p)?'当前条件已纳入方案。':'当前仅为预览，方案仍保留 '+saved.ym+' 的 '+saved.days+' 天条件。'):'尚未保存连续保供条件。')+
    '</p>'+group(pick('enArea','查看范围',{sum:'五省区合计',...regions},area,true)+pick('enDay','查看日序',Object.fromEntries(v.days.map(x=>[x.day,seqDay(x.day)])),day,true))+
    '<div class="rv-tiles">'+[
      ['起点后连续满足负荷',v.continuous+' 小时',v.first?'首次缺口 · '+U.position(v.first):'所选窗口内均满足'],
      ['较常态首次新增缺口',U.position(v.firstAdded),'减供影响消退 · '+U.recovery(v,p)],
      ['窗口累计缺口电量',fmt(v.total)+' 亿千瓦时','相对常态净变化 '+sign(v.delta,2)+' 亿千瓦时']
    ].map(([l,n,b])=>'<div><span>'+l+'</span><strong>'+n+'</strong><small>'+b+'</small></div>').join('')+'</div>'+
    '<p class="pr-reading">'+title+'在同一气温、水情和送受电安排下，'+(v.continuous===0?'窗口开始时已存在缺口。':'')+
      '最大负荷缺口 '+fmt(v.peak)+' 万千瓦，'+(v.peakAt?'出现于'+U.position(v.peakAt)+'，':'')+'含备用最大不足 '+fmt(v.short)+' 万千瓦。'+
      (v.firstAdded?'新增缺口按每个小时与常态补给对照。恢复仅指不再超过常态组，原有缺口可能仍在。':'所选窗口内未发现减供放大负荷缺口。')+'</p>'+
    note('煤炭和供气条件为研究输入。'+esc(p.source)+'。未填实物量时按各省月上限折算，原始燃料约束仍有效。')+
    t.warnings.map(msg=>note(esc(msg))).join('')+
    fold('调整窗口、煤气补给、储能和需求响应',enduranceForm(t,menu,!!preview))+
    enduranceComparison(view));
  const timeline=section(title+' · 缺口逐日变化',enduranceChart(t,area,day)+
    table(['试算日','补给','常态缺口电量','试算缺口电量','净变化','最大缺口','缺口小时','含备用不足小时','当日约束'],v.days.map(d=>
      [seqDay(d.day),d.stress?'减供':'常态',fmt(d.normal,3),fmt(d.total,3),sign(d.delta,3),fmt(d.peak),d.hours,d.tight,U.issuesText(d)]))+
    note('电量单位为亿千瓦时，功率单位为万千瓦。按同一小时各省的负荷缺口加总，分省富余不自动抵消其他省份不足。'));
  const limits=section('哪个省区先受限',
    table(['省区','连续满足小时','首次负荷缺口','首次含备用不足','首次新增缺口','减供影响消退','存煤受限','日气量受限','小时供气受限','储能电量受限','响应恢复期','响应次数用尽'],provinces.map(id=>{
      const m=a[id],f=m.firstFlags;
      return [names[id],m.continuous,U.position(m.first),U.position(m.firstReserve),U.position(m.firstAdded),U.recovery(m,p),...[f.coal,f.gas,f.flow,f.battery,f.rest,f.quota].map(seqDay)];
    }))+note('资源列记录首次实际受到约束的试算日。横线表示期内未触发或该资源未启用。触及约束时，其他资源仍可能覆盖需求。')+
    '<h4>维持常态用量需要补多少煤和气</h4>'+
    table(['省区','期初可用存煤','所需期初存煤','首次补煤','累计补煤','首次补气或提流量','累计补气','最大流量增量'],provinces.map(id=>{
      const m=a[id];return [names[id],fmt(t.zones[id].stock),fmt(m.requiredStock),seqDay(m.coalBy),fmt(m.moreCoal),seqDay(m.gasBy),fmt(m.moreGas),fmt(m.moreFlow)];
    }))+note('煤量为万吨标煤，气量为万立方米，流量为万立方米/小时。按日初到煤、当日用气计算，流量增量不能重复计入气量。补给只用于维持常态组耗用水平。'));
  const tests=section('储能和响应能缓解多少缺口 <small>亿千瓦时</small>',
    table(['地区','常态补给','试算补给','补给影响','试算停用储能和响应','储能与响应净缓解'],all.map(id=>{
      const m=a[id];return [region(id),fmt(m.normalTotal,3),fmt(m.total,3),sign(m.delta,3),fmt(m.bareTotal,3),sign(m.relief,3)];
    }))+note('前三列固定储能、响应规则比较补给变化。最后一列用相同试算补给下停用两项措施的缺口电量减去启用后的缺口电量。')+
    (compare?'<h4>与'+esc(compare.label)+'比较</h4>'+
      table(['地区','对照缺口电量','所选缺口电量','缓解电量','对照最大缺口','所选最大缺口'],all.map(id=>{
        const b=compare.t.results[id],m=a[id];return [region(id),fmt(b.total,3),fmt(m.total,3),sign(b.total-m.total,3),fmt(b.peak),fmt(m.peak)];
      }))+note('两组使用同一连续样本、期初库存和煤气补给。各自的装机、交换和燃料小时条件仍生效。'):''));
  const detail=area==='sum'?group(pick('enArea','查看分省燃料、储能和响应明细',{sum:'请选择省区',...regions},area,true)):enduranceArea(t,area,day);
  return '<div class="en-panel rv-panel">'+intro+timeline+detail+limits+tests+
    fold('核算口径及适用范围',note('读取迎峰推演中投产调整后、响应和储能前的统调负荷。参考曲线按样本日序排列，按月取完整日，不跨月拼接。日序不代表实际缺电日期。')+
      note('非煤气出力和送受电按日电量与小时能力分配。先用水电补高负荷，再按先煤后气顺序覆盖剩余需求。有限燃料优先分给缺口较大的时段。电力不足包括所列外送责任，备用按单小时可调用能力另核。')+
      note('煤炭逐日结转，未使用的日供气额度不跨日。储能按四小时装机的 80% 可用，10—16 时充电，18—22 时放电。充电新增煤气耗用同步扣除。响应先于储能，移峰同日等量回补。')+
      note('这是连续窗口的条件测算，不是实际调度结果。窗口内缺口按统调口径逐小时累积，不能与月度全社会待替代电量直接相加。')+
      group(link('load/risk/relief','保供方案比较')))+'</div>';
}
const W=root.CostStudy;
function costForm(p){
  const goals=Object.entries(W.targets).map(([k,[label,limit,optional]])=>
    input(k,label,p[k],0,limit,['hours','first'].includes(k)?1:'any',optional).replace('按模型','不限')).join('');
  const rates=Object.entries(W.rates).map(([k,[label,,limit]])=>input(k,label,p[k],0,limit,'any')).join('');
  return '<form class="rv-form" data-pr-form="cost"><fieldset><legend>统一保供目标</legend><div class="rv-fields">'+
    pick('scope','成本核算范围',W.scopes,p.scope)+pick('rule','分省要求',W.rules,p.rule)+goals+'</div>'+
    note('电量和峰值降幅均相对同一对照。累计小时、起始连续小时、含备用不足按五省区绝对值筛选。预算约束只看所选范围的增量。')+'</fieldset>'+
    fold('调整煤价、气价、购售电价及储能与响应单价',
      note('除标煤、天然气外均为元/千瓦时。运维项仅填燃料以外的变动费用，放电折旧不含电费。购入按受端，售出按送端。')+
      '<div class="rv-fields">'+rates+'</div><div class="en-source"><label>价格与目标说明<input name="source" required maxlength="180" data-peak-edit value="'+esc(p.source)+'"></label></div>')+
    group('<button type="submit" class="rr-main">按新参数重算</button>'+btn('costReset','恢复默认假设'))+'</form>';
}
function costBars(result){
  const {qualified,best}=result;
  if(!qualified.length){
    const item=result.minimum;
    return '<p class="pr-alert">没有方案同时满足全部约束。'+(item?'只考虑保供目标时，“'+esc(item.label)+'”增量成本最低，需 '+fmt(item.delta)+' 万元，超预算 '+fmt(item.delta-result.p.budget)+' 万元。':
      '即使不设预算上限，现有方案也不能同时满足各项保供要求。')+'</p>';
  }
  const lo=Math.min(0,...qualified.map(x=>x.delta)),hi=Math.max(0,...qualified.map(x=>x.delta));
  const span=hi-lo||1,axis=-lo/span*100;
  return '<div class="cs-bars" role="group" aria-label="达标方案增量成本，万元">'+qualified.map(x=>{
    const left=(Math.min(0,x.delta)-lo)/span*100,width=Math.abs(x.delta)/span*100;
    return '<button type="button" data-pr-act="costPick/'+esc(x.key)+'" class="'+(best.includes(x)?'cs-least':'')+'"><span>'+
      esc(x.label)+(best.includes(x)?' · 最低':'')+'</span><span class="cs-scale" aria-hidden="true"><i style="left:'+left+'%;width:'+width+'%"></i><b style="left:'+axis+'%"></b></span><strong>'+
      sign(x.delta,2)+'</strong></button>';
  }).join('')+'</div>'+note('按未取整的增量成本由低到高排列，负值表示节约。点方案可查看费用和分省明细。');
}
function costDetails(result,chosen){
  const {rows,p,base}=result,valid=rows.filter(x=>!x.disabled);
  const x=valid.find(x=>String(x.key)===String(chosen))||valid[0];
  const both=['sum','gd'].map(scope=>{
    const a=W.price(x,p,scope),b=W.price(base,p,scope);
    return [W.scopes[scope],...Object.keys(W.parts).map(k=>sign(a[k]-b[k],2)),sign(a.total-b.total,2)];
  });
  const details=provinces.map(id=>{
    const a=x.zones[id],b=base.zones[id];
    return [names[id],sign(a.total-b.total,3),sign(a.peak-b.peak,2),sign(a.used-b.used,4),sign(a.gasUsed-b.gasUsed,2),
      ...['coal','gas','charge','discharge','stock','shift','cut'].map(k=>sign(a[k]-b[k],2))];
  });
  const transactions=x.full?fold('核对对照和所选方案的跨省购售电',table(['方案','方向','送端电量','受端电量','五省区计价','净支出','广东计价','净支出'],
    (x===base?[base]:[base,x]).flatMap(item=>item.routes.map(row=>[item.label,row.label,fmt(row.send),fmt(row.receive),
      ...['sum','gd'].flatMap(scope=>{const a=W.trade(row,scope,p);return [a.key?W.rates[a.key][0]:'不计入',fmt(a.value)]})])))+
      note('电量为万千瓦时，支出为万元，负值为售电抵扣。按月计划等比例分摊到窗口，实际兑现仍需核对送端余量和交易记录。')):'';
  return '<div class="cs-details">'+section('分项核对 <small>相对'+esc(base.label)+'</small>',
    group(pick('costRow','查看方案',Object.fromEntries(valid.map(x=>[x.key,x.label])),x.key,true))+
    '<p class="pr-reading">'+esc(x.label)+'　'+(x.ok?'达到筛选目标。':esc(x.reasons.join('。'))+'。')+
    (x.worse.length?'请关注'+x.worse.map(id=>names[id]).join('、')+'缺口电量或峰值增加。':'')+
    (x.senders.length?x.senders.map(id=>names[id]).join('、')+'自身有缺口，请核实增送能否兑现。':'')+
    (x.interrupted?'已把中断电量 '+fmt(x.interrupted,4)+' 亿千瓦时加回缺口。':'')+'</p>'+
    table(['核算范围',...Object.values(W.parts),'合计（万元）'],both)+
    note('各项均为万元。区域合计只计对区外购售电，广东计本地成本及与其他省区、区外的购售电。两行不可相加。')+
    table(['省区','缺口电量','峰值缺口','耗煤','耗气','煤电量','气电量','充电','放电','储能净耗','移峰','中断'],details)+
    note('正值为增加。缺口电量为亿千瓦时，峰值缺口为万千瓦，用煤为万吨标煤，用气为万立方米，其余电量为万千瓦时。')+transactions)+
    '</div>';
}
function costPanel(view,menu,saved){
  const {result,chosen,preview}=view,{data,p,base,rows,qualified,best,blocked}=result,w=data.window;
  const winner=best[0],count=rows.length-blocked.length;
  const selected=winner||base;
  const status=preview?'独立预览，价格与结果仅供本页核对。':saved?'研究包中已设统一价格和目标，新调整需重新纳入。':'当前条件尚未纳入研究包。';
  const intro=section('保供措施成本效益与组合优选 <small>'+w.ym+' · '+w.days+' 天</small>',
    group((preview?btn('costLive','回到当前研究方案'):pick('costMonth','目标月份',menu,w.ym,true)+btn('costDemo','试看 13 套教学方案',true))+
      btn('rbFrom','检验方案稳健性')+btn('costCsv','导出成本与实物量明细')+(preview?btn('costBack','返回连续多日保供'):btn('costSave','纳入当前研究包',true)+
      (saved?btn('costClear','移除已存计价假设'):'')+link('load/scenarios','保存与核对研究包')))+
    '<p class="en-meta"><b>'+(preview?'试算来源 · ':'')+esc(data.label)+'</b>　样本第 '+w.start+' 至 '+(w.start+w.days-1)+' 天，'+esc(S.water[data.water])+'，制冷 '+data.summer+'、采暖 '+data.winter+' ℃·日。对照为“'+esc(base.label)+'”。'+status+'</p>'+
    '<p class="pr-alert">'+(data.example?'含教学送受电计划。':'')+esc(p.source)+'。本页只比较给定措施的变动成本，结果不代表实际报价或调度安排。</p>'+
    (!base.full?note('当前缺少全量送受电表。只有各省交换曲线不变的方案可暂算增量，未核实的跨省电费不计。'):'')+
    '<div class="rv-tiles"><div><span>达标 / 可比方案</span><strong>'+qualified.length+' / '+count+'</strong> 套<small>另有 '+blocked.length+' 套未参评</small></div>'+
    '<div><span>'+W.scopes[p.scope]+' · 最低增量</span><strong>'+(winner?sign(winner.delta,2):'—')+'</strong> 万元<small>'+(winner?'仅在达标方案中比较':'暂无达标方案')+'</small></div>'+
    '<div><span>每少缺一千瓦时的增量成本</span><strong>'+(winner&&best.length===1&&winner.unit!==null?fmt(winner.unit,3):'—')+'</strong> 元<small>缺口电量未减少时不计算</small></div></div>'+
    (winner?'<p class="pr-reading"><b>'+esc(best.map(x=>x.label).join('、'))+'</b>　'+(best.length>1?'增量成本并列最低，保供效果见下表。':
      '在达标方案中增量成本最低。五省区少缺电 '+fmt(winner.saved,3)+' 亿千瓦时，峰值缺口下降 '+fmt(winner.peakGain,2)+' 万千瓦，仍有 '+winner.hours+' 小时存在缺口。'+
      (winner.worse.length?winner.worse.map(id=>names[id]).join('、')+'缺口电量或峰值增加。':''))+'</p>':'')+
    costForm(p));
  const comparison=section('达标方案增量成本 <small>'+W.scopes[p.scope]+' · 万元</small>',costBars(result)+
    table(['方案','筛选','增量（万元）','少缺电量','峰值降幅','元/千瓦时','剩余缺口电量','峰值缺口','缺口小时','起始连续小时','含备用不足','缺口增加省区','增送待核'],
    rows.filter(x=>!x.disabled).map(x=>[x.label,best.includes(x)?'达标最低':x.ok?'达标':'未达标',sign(x.delta,2),sign(x.saved,3),sign(x.peakGain,2),
      x.unit===null?'—':fmt(x.unit,3),fmt(x.total,3),fmt(x.peak),x.hours,x.first,fmt(x.short),x.worse.map(id=>names[id]).join('、')||'—',x.senders.map(id=>names[id]).join('、')||'—']))+
    note('电量为亿千瓦时，功率为万千瓦。正的少缺电量、峰值降幅表示改善。起始连续小时从窗口开始算至首次出现缺口。增送省区自身有缺口时请核实可兑现量。')+
    (result.failed.length||blocked.length?fold('查看未达标差额与未参评原因（'+(result.failed.length+blocked.length)+' 套）',
      table(['方案','原因'],[...result.failed,...blocked].map(x=>[x.label,x.disabled||x.reasons.join('。')]))).replace('<details>',qualified.length?'<details>':'<details open>'):''));
  return '<div class="en-panel cs-panel">'+intro+comparison+costDetails(result,chosen??selected.key)+
    section('计算范围与条件',note('窗口、期初存煤、到煤、供气、响应已用天数统一采用当前窗口条件。各省逐时缺口相加后取最大值。移峰须回补，可中断量逐时加回。')+
      note('煤电、气电按实耗和变动运维计价。充电燃料已计入发电成本。储能另计放电折旧及期初减期末可放电量的折价，净补库形成抵扣。响应按实际调用量补偿。未估算启停、固定投资、缺电损失及水电机会成本。')+
      note('连续条件依据为'+esc(w.source)+'。资料版本 '+esc(data.edition)+'，共同截止月 '+esc(data.cut)+'。')+
      (data.warnings.length?fold('查看待核事项',data.warnings.map(x=>note(esc(x))).join('')):'')+
      group(btn('costBack','查看连续保供条件')+link('load/risk/relief','调整保供措施')+link('load/risk/exchange','核对送受电计划')))+
    '</div>';
}
const D=root.Robustness;
const rbLabels=list=>list.map(x=>x.label).join('、')||'无';
const rbPlaces=list=>list.map(id=>names[id]).join('、')||'—';
function robustForm(out){
  const {p,s}=out;
  const field=k=>input(k,D.fields[k][0],s[k],0,D.fields[k][2],'any');
  return '<form class="rv-form" data-pr-form="robust"><fieldset><legend>核算范围与情景假设</legend>'+
    '<div class="rv-fields">'+pick('scope','成本核算范围',W.scopes,p.scope)+pick('rule','分省要求',W.rules,p.rule)+
    pick('criterion','达标要求',D.criteria,s.criterion)+pick('purchase','浮动的购电价格',D.buying,s.purchase)+
    field('coal')+field('gas')+field('buy')+pick('area','来水偏枯地区',D.areas,s.area)+
    field('inflow')+field('sensitivity')+pick('route','受限方向',D.routes,s.route)+field('line')+'</div>'+
    '<div class="en-source"><label>假设依据<input name="source" maxlength="180" required data-peak-edit value="'+esc(s.source)+'"></label></div>'+
    note('变动幅度填 0 可关闭对应情景。购电价格与通道可选择不同方向。省间电费在区域内抵消，查看广东支出时计入。')+
    group('<button type="submit" class="rr-main">按新条件重算</button>'+btn('rbReset','恢复默认压力条件')+
      btn('rbCost','调整原始单价、预算与保供目标'))+'</fieldset></form>';
}
function robustGrid(view){
  const {out,chosen,scene}=view;
  const headings=out.tests.map(c=>'<th scope="col">'+esc(c.label)+'</th>').join('');
  const body=out.ranked.map((a,i)=>{
    const cells=out.tests.map((c,j)=>{
      if(c.disabled)return '<td class="rb-na" title="'+esc(c.disabled)+'">未测</td>';
      const x=c.byKey.get(a.key),best=c.result.best.includes(x);
      const label=best?'最低':x.ok?'达标':'未达标',info=a.label+' · '+c.label+' · '+label+'，增量 '+sign(x.delta,2)+' 万元。'+x.reasons.join('。');
      return '<td><button type="button" data-pr-act="rbPick/'+i+'/'+j+'" aria-pressed="'+(a.key===chosen&&scene===c.id)+
        '" class="rb-'+(best?'first':x.ok?'pass':'miss')+'" aria-label="'+esc(info)+'" title="'+esc(info)+'">'+label+(x.over&&x.ok?'＊':'')+'</button></td>';
    }).join('');
    return '<tr><th scope="row">'+esc(a.label)+'<small>'+a.pass+' / '+out.done.length+' 达标'+(out.best.includes(a)?' · 优选':'')+'</small></th>'+cells+'</tr>';
  }).join('');
  return section('各方案在不同情景下能否达标',
    note('点击任一结果，查看该方案的缺口、成本及受影响省区。“最低”表示在本列达标方案中增量成本最低。＊表示满足相对改善要求，但超过原缺口上限。')+
    '<div class="rb-grid" tabindex="0"><table><thead><tr><th scope="col">方案 / 情景</th>'+headings+'</tr></thead><tbody>'+body+'</tbody></table></div>'+
    (out.initial.blocked.length?fold('未参评的 '+out.initial.blocked.length+' 套方案',table(['方案','原因'],out.initial.blocked.map(x=>[x.label,x.disabled]))):'')+
    fold('逐情景比较最低成本和未达标情况',table(['情景','达标数','最低成本方案','最低增量（万元）','仅计保供要求的最低增量（万元）'],out.done.map(c=>
      [c.label,c.result.qualified.length,rbLabels(c.result.best),fmt(c.result.best[0]?.delta),fmt(c.result.minimum?.delta)])))+
    fold('各方案的最大缺口和最高增量成本',table(['方案','达标次数','最低次数','超原上限次数','最高增量（万元）','对应情景','最大缺口电量','对应情景','最大峰值缺口','对应情景'],
      out.ranked.map(x=>[x.label,x.pass,x.won,x.over,fmt(x.worstCost.x.delta),x.worstCost.label,fmt(x.worstEnergy.x.total,3),x.worstEnergy.label,fmt(x.worstPeak.x.peak),x.worstPeak.label]))));
}
function robustDetails(view){
  const {out,chosen,scene}=view,c=out.done.find(t=>t.id===scene),a=c.byKey.get(chosen),ref=c.byKey.get(out.data.baseKey);
  const before=out.done[0].byKey.get(chosen);
  const row=(label,x)=>[label,fmt(x.total,3),fmt(x.peak),x.hours,fmt(x.short),fmt(x.saved,3),fmt(x.peakGain),fmt(x.delta)];
  const drop=a.changes?.length?table(['方向','送端原上限','受限后上限','原计划电力','受限后电力','原受入电量','受限后受入电量','窗口少受电量'],
    a.changes.map(x=>[names[x.from]+'送粤',fmt(x.limit),fmt(x.cap),fmt(x.power),fmt(x.next),fmt(x.received,3),fmt(x.actual,3),fmt(x.lost,3)]))+
    note('送端电力单位为万千瓦，受入电量按整月列示，最后一列仅计本窗口内的减少量。'):'';
  const hydro=a.water?.length?table(['省区','原水电量','试算水电量','原顶峰能力','试算顶峰能力'],
    a.water.map(x=>[names[x.id],fmt(x.before,3),fmt(x.after,3),fmt(x.peak),fmt(x.power)]))+note('水电量为月度可发电量上限，顶峰能力同步校验四小时电量约束。'):'';
  return '<div class="rb-details">'+section('逐项核对 <small>'+esc(c.label)+'</small>',
    group(pick('rbChoice','方案',Object.fromEntries(out.ranked.map(q=>[q.key,q.label])),chosen,true)+
      pick('rbScene','情景',Object.fromEntries(out.done.map(q=>[q.id,q.label])),scene,true)+btn('spChosen','核对所选方案的分省缺口')+btn('rbGrid','返回达标表'))+
    '<p class="pr-reading"><b>'+esc(a.label)+'</b>　'+(a.ok?(c.result.best.includes(a)?'达标，增量成本最低。':'达标，比本情景最低成本多支出 '+fmt(a.premium)+' 万元。'):
      esc(a.reasons.join('。'))+'。')+(a.overE>1e-7?'电量缺口超出原目标 '+fmt(a.overE,3)+' 亿千瓦时。':'')+(a.overP>1e-7?'峰值缺口超出原目标 '+fmt(a.overP)+' 万千瓦。':'')+
      (a.worse.length?rbPlaces(a.worse)+'缺口电量或峰值增加。':'')+(a.senders.length?rbPlaces(a.senders)+'增送能力待核。':'')+'</p>'+
    table(['比较对象','缺口电量','峰值缺口','缺口小时','含备用不足','少缺电量','峰值降幅','增量成本（万元）'],
      [row('原条件下的所选方案',before),row('本情景对照',ref),row('本情景所选方案',a)])+
    note('电量为亿千瓦时，功率为万千瓦。各行的改善幅度和增量成本均相对该行所属情景的对照。')+hydro+drop+
    table(['省区','本情景缺口电量','较对照变化','本情景峰值缺口','较对照变化','耗煤变化（万吨标煤）','耗气变化（万立方米）'],
      provinces.map(id=>{const x=a.zones[id],b=ref.zones[id];return [names[id],fmt(x.total,3),sign(x.total-b.total,3),fmt(x.peak),sign(x.peak-b.peak,2),sign(x.used-b.used,3),sign(x.gasUsed-b.gasUsed,2)]})))+'</div>';
}
function robustPrices(view){
  const {out,lever}=view;
  const rows=[],keys=[...new Set(['coal','gas',out.s.purchase,lever])];
  for(const [scope,label] of Object.entries(W.scopes)){
    const res=scope===out.p.scope?out.initial:W.assess(out.data,{...out.p,scope});
    for(const k of keys){
      const b=D.bands(res,k),num=k==='coal'?2:5,name=W.rates[k][0],head=[label,name,fmt(b.price,num)];
      if(!b.ranges.length)rows.push([...head,'—','无可行区间',b.eligible?'核对预算':'无方案满足保供目标']);
      for(const x of b.ranges){
        const lower=fmt(x.lo,num),upper=fmt(x.hi,num);
        const range=x.lo===0&&x.hi===b.cap?'全范围':x.lo===0?'≤ '+upper:x.hi===b.cap?'≥ '+lower:lower+' 至 '+upper;
        const limit=[x.lower.length?'下限由'+x.lower.join('、')+'决定':'',x.upper.length?'上限由'+x.upper.join('、')+'决定':''].filter(Boolean);
        rows.push([...head,x.label+(x.current?'（当前）':''),range,b.unchanged?'不改变增量成本':limit.join('。')||'无切换']);
      }
    }
  }
  return section('单价变化到什么水平时，最低成本方案会改变',
    group(pick('rbRate','加看一项单价',Object.fromEntries(Object.entries(W.rates).map(([k,[label]])=>[k,label])),lever,true))+
    note('固定原条件的实物量及其他价格，逐项计算每套达标方案成本最低的价格区间。未标明的单价为元/千瓦时。')+
    table(['核算范围','单价','原价','最低成本方案','适用单价区间','边界原因'],rows)+
    note('临界价格按未取整值计算，交点可以并列。全范围指该单价允许的输入范围。表中空出的区间没有方案能同时满足保供目标和预算。'));
}
function robustMargins(out){
  if(!out.best.length)return '';
  const data=out.best.map(a=>{
    const margins=out.done.map(c=>{
      const x=c.byKey.get(a.key);
      return {name:c.label,e:x.saved-c.result.p.energy,p:x.peakGain-c.result.p.peak,x,base:c.result.base};
    });
    const low=k=>margins.reduce((a,b)=>a[k]<=b[k]+1e-7?a:b);
    const e=low('e'),p=low('p');
    const adverse=provinces.flatMap(id=>{
      const affected=margins.filter(y=>y.x.worse.includes(id));
      if(!affected.length)return [];
      const peak=Math.max(...affected.map(y=>y.x.zones[id].peak-y.base.zones[id].peak));
      const energy=Math.max(...affected.map(y=>y.x.zones[id].total-y.base.zones[id].total));
      return [names[id]+' '+affected.length+' / '+margins.length+' 项'+(peak>1e-7?'，峰值最多增加 '+fmt(peak)+' 万千瓦':'')+
        (energy>1e-7?'，缺口电量最多增加 '+fmt(energy,3)+' 亿千瓦时':'')];
    });
    return [a.label,fmt(e.e,3),e.name,fmt(p.p),p.name,adverse.join('。')||'各省均未增加'];
  });
  return '<div class="rb-buffer"><h4>优选方案距离目标还有多少余量</h4>'+
    table(['方案','最小电量余量','对应情景','最小峰值余量','对应情景','分省缺口增加情况'],data)+
    note('余量为实际改善幅度减去目标值，单位为亿千瓦时、万千瓦。余量越小，越容易因条件变化而不达标。并列时列出首个情景。')+'</div>';
}
function robustPanel(view,costing,menu,saved){
  const {out}=view,{initial,s,p,tests,ranked,best,all,done,skipped,data}=out,w=data.window;
  const lead=initial.best[0],current=lead&&ranked.find(x=>x.key===lead.key),first=best[0];
  const risky=[...new Set(best.flatMap(a=>a.entries.flatMap(t=>t.x.worse)))];
  const title='保供方案稳健性与敏感性分析 <small>'+w.ym+' · '+w.days+' 天</small>';
  const intro=section(title,
    group((costing.preview?btn('rbLive','回到当前研究方案'):pick('rbMonth','目标月份',menu,w.ym,true)+btn('rbDemo','试看 13 套教学方案',true))+
      btn('rbCsv','导出稳健性与临界价格表')+btn('rbCost','返回保供成本与优选')+
      (costing.preview?'':btn('rbSave','纳入当前研究包',true)+(saved?btn('rbClear','移除稳健性设置'):'')+link('load/scenarios','保存与核对研究包')))+
    '<p class="en-meta"><b>'+(costing.preview?'试算来源 · ':'')+esc(data.label)+'</b>　样本第 '+w.start+' 至 '+(w.start+w.days-1)+' 天，'+esc(S.water[data.water])+'。对照为“'+esc(initial.base.label)+'”。'+
      (costing.preview?'独立预览，不写入原方案。':saved?'研究包已含压力情景，重算后需重新纳入。':'当前压力情景尚未纳入研究包。')+'</p>'+
    '<p class="pr-alert">'+(data.example?'含教学送受电计划。':'')+esc(s.source)+'。'+esc(p.source)+'。情景次数不代表发生概率。</p>'+
    (skipped.length?'<p class="pr-alert">'+esc(rbLabels(skipped))+'未计算。'+esc([...new Set(skipped.map(x=>x.disabled))].join('。'))+'。待核实各项情景后再评选。'+link('load/risk/exchange','核对全量计划与上限')+'</p>':'')+
    '<div class="rv-tiles"><div><span>已计算 / 指定情景</span><strong>'+done.length+' / '+tests.length+'</strong> 项<small>'+D.criteria[s.criterion]+'</small></div>'+
    '<div><span>全部达标 / 可比方案</span><strong>'+(skipped.length||tests.length===1?'—':all.length)+' / '+ranked.length+'</strong> 套<small>'+W.rules[p.rule]+'</small></div>'+
    '<div><span>优选方案 · 最高增量成本</span><strong>'+(first?fmt(first.worstCost.x.delta):'—')+'</strong> 万元<small>'+W.scopes[p.scope]+(first?' · '+first.worstCost.label:'')+'</small></div></div>'+
    '<p class="pr-reading">'+(current?'原条件下增量成本最低的'+(initial.best.length>1?'方案之一':'方案')+'“'+esc(current.label)+'”在已计算的 '+done.length+' 项情景中有 '+current.pass+' 项达标。':'原条件下没有方案达标。')+
    (first?'<b>'+esc(rbLabels(best))+'</b>在全部达标方案中，最高增量成本最低。'+(risky.length?'其中'+rbPlaces(risky)+'有缺口增加的情况，请核对分省结果。':''):
      skipped.length?'尚有未计算的情景。':tests.length===1?'只计算了原条件，请设置变动幅度。':'没有方案在全部情景下达标。')+'</p>'+
    note('目标为少缺电至少 '+fmt(p.energy,3)+' 亿千瓦时，峰值缺口至少下降 '+fmt(p.peak)+' 万千瓦'+
      (p.hours===null?'':'，累计缺口不超过 '+p.hours+' 小时')+(p.first?'，起始连续满足 '+p.first+' 小时':'')+
      (p.reserve===null?'':'，含备用不足不超过 '+fmt(p.reserve)+' 万千瓦')+'，'+(p.budget===null?'预算不限':'预算上限 '+fmt(p.budget)+' 万元')+'。'+
      '由原对照推算的缺口上限为 '+fmt(out.capE,3)+' 亿千瓦时和 '+fmt(out.capP)+' 万千瓦。')+
    note('原条件下标煤 '+fmt(p.coal)+' 元/吨标煤，天然气 '+fmt(p.gas,3)+' 元/立方米，'+D.buying[s.purchase]+'电价 '+fmt(p[s.purchase],4)+' 元/千瓦时。')+
    robustMargins(out)+group(btn('spFrom','测算分省补强需求',true)+btn('rbGrid','查看达标表')+btn('rbPrices','查看临界价格')+
      (costing.teaching?btn('rbLimit/5','贵州送粤上限降 5%')+btn('rbLimit/6','贵州送粤上限降 6%'):''))+
    fold('调整来水、送电上限、价格及达标要求',robustForm(out)));
  const notes=[...new Set(done.flatMap(c=>c.result.data.warnings))];
  return '<div class="en-panel cs-panel rb-panel">'+intro+robustGrid(view)+robustDetails(view)+
    '<div class="rb-prices">'+robustPrices(view)+'</div>'+section('计算条件与适用范围',
    note(D.areas[s.area]+'来水较原条件再减 '+s.inflow+'%，按假设折算水电量减少 '+fmt(s.inflow*s.sensitivity)+'%。'+D.routes[s.route]+'上限降低 '+s.line+'%，仅对超出新上限的计划等比例压减电量和电力，按原损耗率核对两端。')+
    note('各情景均固定窗口、负荷及燃料补给。价格变化只调整费用，供给变化逐时复算。各情景分别与受到同样影响的对照比较。选择同时守住原缺口上限时，电量和峰值还必须满足原条件下推算的上限。')+
    note('先筛出所有指定情景均达标的方案，再选择最高增量成本最低者。结果限于列出的组合，不推断其他变化幅度或实际调度结果。')+
    (notes.length?fold('查看待核事项',notes.map(x=>note(esc(x))).join('')):''))+'</div>';
}
const Z=root.Reinforcement;
function supplementForm(view,out){
  const s=view.q.s,choices=Object.fromEntries(out.ranked.map(a=>[a.key,a.label]));
  const fields=Object.entries(Z.fields).map(([k,[label,,limit]])=>input(k,label,s[k],k==='hours'?1:0,limit,['hours','days','start','back'].includes(k)?1:'any')).join('');
  return '<form data-pr-form="repair" class="rv-form"><div class="rv-fields">'+
    pick('plan','待补强方案',choices,s.plan)+pick('area','补强省区',regions,s.area)+
    pick('scope','检验范围',{all:'所有指定情景',base:'仅原条件'},s.scope)+'</div>'+
    fold('调整新增资源、燃料与移峰条件',
    note('只填写可另外兑现的资源。煤电、气电仍受现有可用出力和日电量上限约束。储能按期初荷电量一次使用。新签响应同日等量移峰。')+
    '<div class="rv-fields">'+fields+'</div><div class="en-source"><label>资源依据<input name="source" required maxlength="180" data-peak-edit value="'+esc(s.source)+'"></label></div>')+
    group('<button class="rr-main" type="submit">重算补强方案</button>'+btn('spReset','恢复默认资源')+btn('spBack','调整压力条件和保供目标'))+'</form>';
}
function supplementGrid(q,y,focus){
  const {a}=y,peak=Math.max(...a.hourly.map(h=>h.excess)),name=names[q.s.area];
  const time=h=>'样本第 '+(q.w.start+h.day-1)+' 天 '+hour(h.hour);
  const head='<span>样本日</span>'+Array.from({length:24},(_,i)=>'<span>'+String(i).padStart(2,'0')+'</span>').join('');
  const grid=y.m.days.map(d=>'<b>第 '+(q.w.start+d.day-1)+' 天</b>'+a.hourly.slice(24*(d.day-1),24*d.day).map(h=>{
    const tip=time(h)+'，超过对照峰值 '+fmt(h.excess)+' 万千瓦，同刻变化 '+sign(h.diff,2)+' 万千瓦';
    const level=h.excess>1e-7?(h.excess>=peak-1e-7?'top':'extra'):h.diff>1e-7?'up':'flat';
    return '<button class="sp-'+level+'" aria-pressed="'+(focus===h.i)+'" type="button" data-pr-act="spHour/'+h.i+'" title="'+tip+'" aria-label="'+tip+'">'+
      (level==='top'?'●':level==='extra'?'＋':level==='up'?'↑':'·')+'</button>';
  }).join('')).join('');
  const h=a.hourly[focus],b=y.m.base.zones[q.s.area].h[focus],v=y.m.local.h[focus],day=y.m.days[h.day-1];
  const terms=[['原始负荷','load',x=>x.load],['移峰后净增加负荷','response',x=>x.adjusted-x.load+x.loss],['净受入','net',x=>x.net],
    ['其他电源出力','fixed',x=>x.fixed-x.net],['煤电出力','coal',x=>x.coal],['气电出力','gas',x=>x.gas],
    ['储能净放电','battery',x=>x.release-x.charge],['富余功率','spill',x=>x.spill]];
  const rows=terms.map(([label,k,f])=>[label,fmt(f(b)),fmt(f(v)),sign(h.delta[k],2)]);
  rows.push(['缺口合计',fmt(h.ref),fmt(h.before),sign(h.diff,2)]);
  return '<div class="sp-inspect">'+section(name+' · 缺口增加发生在哪些时段',
    group(pick('spScene','核对情景',Object.fromEntries(q.reports.map(x=>[x.c.id,x.c.label])),y.c.id,true)+btn('spPeak','定位超峰最多时段'))+
    '<div class="sp-legend"><span>● 超出对照峰值最多</span><span>＋ 超出对照峰值</span><span>↑ 仅比对照同刻增加</span><span>· 持平或减少</span></div>'+
    '<div class="sp-scroll" tabindex="0"><div class="sp-grid">'+head+grid+'</div></div>'+
    note('共 '+a.hourly.filter(x=>x.excess>1e-7).length+' 个小时超过对照窗口峰值。点击方格查看该小时。样本日来自参考曲线，不对应实际缺电日期。')+
    '<div class="sp-hour"><p class="pr-reading"><b>'+time(h)+'</b>　'+name+'缺口较对照同刻变化 '+sign(h.diff,2)+' 万千瓦，超过对照窗口峰值 '+fmt(h.excess)+' 万千瓦。'+
    '补强后该小时缺口为 '+fmt(h.after)+' 万千瓦。'+(day.flags.length?'当日约束包括'+esc(day.flags.join('、'))+'。':'')+'</p>'+
    table(['项目（万千瓦）','同情景对照','补强前','对缺口的影响'],rows)+
    note('正值表示缺口扩大，负值表示缺口缩小。各分项反映当小时电力平衡的变化。煤气出力还受此前库存和当日供气约束影响。')+
    table(['样本日','当日峰值','超过对照窗口峰值小时数','对照日末存煤','补强前日末存煤','对照耗煤','补强前耗煤','对照耗气','补强前耗气','当日约束'],
      y.m.days.map(d=>[q.w.start+d.day-1,fmt(d.peak),d.hours,fmt(d.refEnd),fmt(d.end),fmt(d.refCoal),fmt(d.coal),fmt(d.refGas),fmt(d.gas),d.flags.join('、')||'—']))+
    note('峰值为万千瓦，存煤和耗煤为万吨标煤，用气为万立方米。新增资源单独核算，不改写原方案收支。')+'</div>')+'</div>';
}
function supplementResults(q,y){
  const {s,selected,least}=q,area=names[s.area],r=y.a,hits=q.reports.length;
  const line=(label,x)=>[label,...Z.keys.map(k=>fmt(x.cap[k],3)),x.pass+' / '+hits,fmt(x.maxCost),fmt(x.excess),fmt(x.overEnergy,3)];
  const heads=['资源配置','煤电','气电','储能','移峰','达标情景','最高新增费用','峰值仍超对照','电量仍超对照'];
  const items=[line('补强前',q.before),line(selected.ok?'费用最低':'未达标示例',selected)];
  if(least)items.push(line('合计容量最小',least));
  for(const k of Z.keys)if(s[k]>0)items.push(line(Z.kinds[k]+'单项',q.single[k]));
  const rows=q.reports.map(({c,x,a,m})=>[c.label,fmt(x.zones[s.area].peak),fmt(a.localPeak),fmt(m.ref.zones[s.area].peak),fmt(x.peak),fmt(a.peak),
    fmt(x.total,3),fmt(a.total,3),a.hours,fmt(a.add),fmt(a.delta),a.reasons.join('、')||'达标']);
  const fuel=Math.max(...q.reports.map(z=>z.a.coalUsed)),gas=Math.max(...q.reports.map(z=>z.a.gasUsed));
  return '<div class="sp-result">'+section('资源对比 <small>增量功率为万千瓦，费用为万元</small>',table(heads,items)+
    note('单项优先列出能达标的最小试算档位，未达标时列出允许的最高档位。最后两列为'+area+'仍超过同情景对照的最大差额，分别为万千瓦、亿千瓦时。')+
    (q.byType.size?fold('按实际调用的资源组合查看较低费用方案',table(heads,[...q.byType].map(([k,x])=>line(k,x)))):'')+
    '<p class="pr-reading">'+(selected.ok?'所选配置':'当前差额示例')+'在单个窗口内最多追加标煤 '+fmt(fuel,4)+' 万吨、天然气 '+fmt(gas,2)+' 万立方米。储能最多放电 '+fmt(selected.maxUse.store)+' 万千瓦时，最多移峰 '+fmt(selected.maxUse.shift)+' 万千瓦时。</p>'+
    table(['当前情景 · '+y.c.label,'煤电','气电','储能','移峰'],[['追加调用量（万千瓦时）',...Z.keys.map(k=>fmt(r.q[k]))],['新增费用（万元）',...Z.keys.map(k=>fmt(r.cost[k]))]])+
    note('新增费用只计实调电量、储能可放电量折价和移峰补偿。未计独立的容量预留费、投资或固定合同费用。'))+
    section('补强前后 · '+area+'与五省区',table(['情景',area+'原峰值缺口',area+'补后',area+'对照','区域原峰值缺口','区域补后','区域原缺口电量','区域补后','补后缺口小时','新增费用','补后总增量','结论'],rows)+
    note('峰值为万千瓦，电量为亿千瓦时，费用为万元。总增量相对同情景对照，沿用“'+W.scopes[q.scope]+'”口径。达标后仍可能有缺口。'))+'</div>';
}
function supplementPanel(view,stress,costing,saved){
  const {q,scene,focus}=view,{s,selected:best,prov}=q,y=q.reports.find(x=>x.c.id===scene),area=names[s.area];
  const mix=Z.keys.filter(k=>best.cap[k]>0).map(k=>Z.kinds[k]+' '+fmt(best.cap[k],3)+' 万千瓦').join('、');
  const conclusion=q.missing.length?'部分情景未测，不能认定全部达标。':!best.ok?'允许的资源配置中没有全部达标方案。下表显示仍有差额的试算结果。':
    !best.power?'原措施已达到所选要求，无需新增资源。':'在 '+fmt(q.levelsCount,0)+' 套候选配置中，'+fmt(q.count,0)+' 套达标。按各情景最高新增费用从低到高比较，优先核对<b>'+mix+'</b>。';
  return '<div class="en-panel cs-panel sp-panel">'+section('分省保供缺口归因与措施补强 <small>'+q.w.ym+' · '+q.w.days+' 天</small>',
    group((costing.preview?btn('spLive','回到当前研究方案'):btn('spDemo','试看广东补强算例',true))+
      link('load/lab/30','核对资源兑现与准备时间')+btn('spCsv','导出逐时归因与配置对比')+(costing.preview?'':btn('spSave','纳入当前研究包',true)+(saved?btn('spClear','移除已存补强设置'):'')+link('load/scenarios','保存与核对研究包')))+
    '<p class="en-meta"><b>'+esc(q.label)+'</b>　以“'+esc(q.ref)+'”为对照。'+area+'补强，核对 '+q.reports.length+' 项情景。'+(costing.preview?'独立预览，不写入原方案。':saved?'研究包已保存补强设置，修改后请重新纳入。':'尚未纳入研究包。')+'</p>'+
    '<p class="pr-alert">'+(q.example?'含教学送受电计划。':'')+esc(s.source)+'。各省区的缺口电量和峰值均不得增加，同时执行成本页的区域目标与预算。'+
    (q.missing.length?esc(q.missing[0].disabled)+'。':'')+'</p>'+
    '<div class="rv-tiles"><div><span>'+area+' · 补强功率下限</span><strong>'+fmt(q.powerFloor,3)+'</strong> 万千瓦<small>针对本省峰值不恶化</small></div>'+
    '<div><span>需改善的电量下限</span><strong>'+fmt(q.energyFloor)+'</strong> 万千瓦时<small>同时检查本省峰值和电量</small></div>'+
    '<div><span>最低方案的最高新增费用</span><strong>'+(best.ok?fmt(best.maxCost):'—')+'</strong> 万元<small>按给定资源档位与调用规则计算</small></div></div>'+
    note('区域目标为少缺电至少 '+fmt(q.price.energy,3)+' 亿千瓦时、峰值缺口至少下降 '+fmt(q.price.peak)+' 万千瓦。'+(q.price.hours===null?'':'累计缺口不超过 '+q.price.hours+' 小时。')+(q.price.budget===null?'':'增量预算上限 '+fmt(q.price.budget)+' 万元。')+D.criteria[q.settings.criterion]+'。')+
    '<p class="pr-reading">'+conclusion+'</p>'+group(btn('spInspect','定位缺口增加时段')+btn('spResult','比较资源与费用'))+
    supplementForm(view,stress.out))+
    section('五省区缺口变化 <small>相对同情景对照的最大差额</small>',table(['省区','原超标情景数','补后超标情景数','原峰值变化','补后峰值变化','原缺口电量变化','补后电量变化'],provinces.map(id=>{
      const a=prov[id];return [names[id],a.count,a.remain,sign(a.peak,3),sign(a.afterP,3),sign(a.energy,3),sign(a.afterE,3)];
    }))+note('正值表示缺口增加。峰值单位为万千瓦，电量为亿千瓦时。可在上方切换补强省区，每次仅增加一个省区的资源。'))+
    supplementGrid(q,y,focus)+supplementResults(q,y)+
    section('补强条件与结果边界',note('固定所选方案的逐时出力。先找出超过对照峰值的各小时，再核对区域目标、电量和缺口时长。各情景使用同一容量组合，按当次单位费用从低到高调用。')+
    note('容量按最高允许量的 0%、25%、50%、75%、100% 取值，可行时追加所需峰值档。优选限于给定档位和调用规则。煤气出力须具备额外燃料和相应小时供应能力。储能仅用期初可放电量，响应按同日等量回补核对。')+
    note('结果为条件试算。投入使用前需核实资源可用性、燃料送达时点、响应履约和价格。'))+'</div>';
}
function readForm(el){
  const out={};
  for(const x of el.elements)if(x.name)out[x.name]=x.type==='number'?(x.value===''?null:x.valueAsNumber):x.value.trim();
  return out;
}
async function mount(host){
  host.innerHTML='<p class="b1-loading" role="status">正在核对五省区用电、风光曲线与水电资料…</p>';
  try{
    const [,bench,data,weather,evidence]=await Promise.all([L.initialise(),B.loadBenchmarks(),K.load(),H.loadWeather(),
      fetch('./data/forecast/peak-evidence.json').then(r=>r.ok?r.json():null).catch(()=>null)]);
    if(!host.isConnected)return;
    const r=L.current(),o=L.book.options,requested=root.location?.hash?.split('/')[2];
    let tab=Object.hasOwn(tabs,requested)?requested:'inspect',shown=tab;
    const same=reading&&reading.active===L.book.active&&reading.cut===r.common?reading:null;
    const previous=same?.stamp===UI.workspace?.stamp()?same:null;
    // 只在原方案和资料未变、返回同一栏目时恢复独立试算。其他页面只承接核对位置。
    let resume=previous?.tab===tab?previous:null;
    const savedArea=tab==='repair'?UI.risk.repair()?.area:null;
    let id=provinces.includes(requested)?requested:same?.id||savedArea||(provinces.includes(o.supply)?o.supply:'gd');
    let ym=same?.ym||(windowTab(tab)?UI.risk.conditions()?.ym:'')||'',report=null,s,preview=null,draft=null,editing=false;
    const currentWeather=()=>({...V.defaults(),situation:'current'});
    let rvParams=resume?.rvParams||(tab==='relief'&&same?currentWeather():null);
    let rvKey=resume?.rvKey||'joint',rvDemo=!!resume?.rvDemo,rvCache=null,rvPrior=resume?.rvPrior||null;
    function reliefRun(fields=rvParams||V.defaults(),demo=rvDemo,month=demo?(rvCache?.month||resume?.rvMonth||ym):ym,choice=rvKey){
      const env={r,o,bench,api:B,data,s};
      const out=demo?V.demo(env,month,fields):V.compare(env,month,fields);
      rvCache={source:report,month,out};rvParams={...fields};rvDemo=demo;
      if(!demo)ym=month;
      rvKey=out.list.some(x=>x.key===choice&&!x.disabled)?choice:'local';
      return out;
    }
    function reliefView(menu){
      try{
        const v=rvCache?.source===report&&(rvDemo||rvCache.month===ym)?rvCache.out:reliefRun();
        return reliefPanel(v,rvKey,menu);
      }catch(e){
        rvCache=null;
        return section('跨省保供方案比较','<p class="pr-alert">'+esc(e.message)+'</p>'+
          group(btn('rvReset','沿用原气温水情重试')+btn('rvDemo','试看 7 月教学算例')+btn('calibrate','核对校准资料')));
      }
    }
    let enPreview=resume?.enPreview||null,enParams=resume?.enParams||null,enCache=null;
    let enArea=resume?.enArea||(same?id:'sum'),enDay=1;
    function resetWindow(){
      enPreview=null;enCache=null;enParams=null;enArea=id;enDay=1;
    }
    function ensureWindow(){
      if(enCache?.report===report)return;
      const saved=UI.risk.conditions();
      const params=enPreview?enParams:enParams?.ym===ym?enParams:saved?.ym===ym?saved:U.defaults(ym);
      calculateWindow(params);
      if(resume?.enDay<=params.days)enDay=resume.enDay;
    }
    function calculateWindow(params,preview=enPreview){
      const plan=preview?.plan||s,options=preview?.opt||o;
      const base=K.run(r,options,bench,B,data,plan,'','region');
      const t=U.run(base,plan,params,r);
      let compare=null;
      const ref=UI.risk.reference();
      const other=L.book.list().find(x=>x.id===ref);
      const original=preview?preview.base:other&&JSON.stringify(other.settings)===JSON.stringify(o)?UI.risk.get(ref)||K.settings():null;
      if(original){
        const refReport=K.run(r,options,bench,B,data,original,'','region');
        compare={label:preview?'同天气原措施':'对照方案“'+other.title+'”',t:U.reference(t,refReport,original,r)};
      }
      const matches=preview?preview.options:L.book.list()
        .filter(x=>JSON.stringify(x.settings)===JSON.stringify(options)&&(x.id===L.book.active||UI.risk.get(x.id)))
        .map(x=>({label:x.title,plan:UI.risk.get(x.id)||K.settings()}));
      const label=preview?.label||L.book.title+' · '+S.water[options.hydroPreset]+' · 制冷 '+options.summer+'、采暖 '+options.winter+' ℃·日';
      enCache={report,t,compare,label,options:matches.length>1?matches:[]};
      enParams=params;enPreview=preview;enDay=t.results[enArea].peakAt?.day||1;
    }
    function windowView(menu){
      try{
        const saved=UI.risk.conditions();
        ensureWindow();
        return endurancePanel({...enCache,area:enArea,day:enDay,preview:enPreview,saved},menu);
      }catch(e){
        return section('连续多日保供能力评估','<p class="pr-alert">'+esc(e.message)+'</p>'+
          group(btn('enReset','按默认条件重算')+btn('enDemo','试看 7 天教学算例')));
      }
    }
    function showWindow(v,key){
      const selected=V.pick(v,key);
      const preview={label:(v.demo?'教学算例':'保供方案试算')+' · '+V.cases[v.p.situation]+' · '+selected.label,
        demo:v.demo,key,plan:selected.plan,opt:v.opt,base:key==='base'?null:v.base,options:v.list};
      const old=UI.risk.conditions();
      const params=!v.demo&&old?.ym===v.ym?old:U.defaults(v.ym);
      calculateWindow(params,preview);
      enArea=v.demo?'sum':id;enDay=enCache.t.results[enArea].peakAt?.day||1;tab='endurance';
    }
    let costing=null;
    function openCost(p,month){
      const saved=UI.risk.conditions();
      if(month){
        resetWindow();
        calculateWindow(saved?.ym===month?saved:U.defaults(month));
      }else ensureWindow();
      const {t,options,label}=enCache,preview=!!enPreview;
      const env={r,o:enPreview?.opt||o,bench,api:B,data,s};
      const items=L.book.list().map(x=>({key:x.id,label:x.title,settings:x.settings,plan:x.id===L.book.active?s:UI.risk.get(x.id)}));
      const raw=preview?W.collect(t,env,options,'base',label):W.live(t,env,items,UI.risk.reference(),L.book.active);
      const teaching=!!enPreview?.demo;
      const inputs=p||resume?.prices||(teaching?W.defaults(true):UI.risk.cost()||W.defaults());
      stress=null;supplement=null;
      const chosen=resume?.costRow??(teaching?null:enPreview?.key??null);
      costing={report,preview,teaching,env,items:preview?options:items,result:W.assess(raw,inputs),chosen};
      tab='cost';
    }
    function costView(menu){
      try{
        if(costing?.report!==report)openCost();
        return costPanel(costing,menu,UI.risk.cost());
      }catch(e){
        costing=null;
        return section('保供措施成本效益与组合优选','<p class="pr-alert">'+esc(e.message)+'</p>'+
          group(btn('costDemo','试看 13 套教学方案')+btn('costBack','核对连续保供条件')));
      }
    }
    function reprice(p){
      const result=W.assess(costing.result.data,p);
      costing={...costing,result};
      draw('已按新价格和目标筛选。窗口及逐时供需保持不变。');host.querySelector('.pr-tabs')?.scrollIntoView?.({block:'start'});
    }
    let stress=null;
    function reviewStress(spec,prices){
      if(costing?.report!==report)openCost();
      const raw=costing.result.data;
      const prior=stress?.ctx.data===raw?stress:null;
      const ctx=prior?.ctx||D.context(raw,costing.env,costing.items);
      const s=spec||prior?.out.s||resume?.pressure||(!costing.teaching&&UI.risk.robust())||D.defaults();
      const p=prices||costing.result.p;
      const out=D.analyze(ctx,p,s);
      if(prices)costing={...costing,result:out.initial};
      const preferred=costing.chosen??prior?.chosen??resume?.rbChoice??out.initial.best[0]?.key??out.ranked[0].key;
      const chosen=out.ranked.find(x=>String(x.key)===String(preferred))?.key;
      if(chosen==null)throw Error('所选方案缺少可比结果，请返回成本页核对方案。');
      stress={ctx,out,chosen,scene:resume?.rbScene||out.done.find(c=>c.id==='line')?.id||'base',lever:prior?.lever||resume?.rbRate||'wear'};
      tab='robust';
    }
    function stressView(menu){
      try{
        if(costing?.report!==report||stress?.out.data!==costing.result.data||stress?.out.p!==costing.result.p)reviewStress();
        return robustPanel(stress,costing,menu,UI.risk.robust());
      }catch(e){
        tab='robust';stress=null;
        return section('保供方案稳健性与敏感性分析','<p class="pr-alert">'+esc(e.message)+'</p>'+
          group(btn('rbCost','核对成本与保供目标')+btn('rbReset','恢复默认压力条件')+btn('rbDemo','试看 13 套教学方案')));
      }
    }
    let supplement=null;
    function chooseHour(y){
      const peak=Math.max(...y.a.hourly.map(h=>h.excess));
      if(peak>1e-7)return y.a.hourly.filter(h=>h.excess>=peak-1e-7).at(-1).i;
      return y.a.hourly.reduce((a,h)=>h.diff>a.diff?h:a).i;
    }
    function inspectSupplement(spec,choice){
      if(costing?.report!==report||stress?.out.data!==costing.result.data||stress?.out.p!==costing.result.p)reviewStress();
      const out=stress.out,prior=supplement?.ctx.out===out?supplement:null;
      const ctx=prior?.ctx||Z.context(out,costing.env,costing.items);
      const saved=!costing.preview&&UI.risk.repair();
      const applicable=saved&&saved.area===id&&UI.risk.conditions()?.ym===out.data.window.ym;
      let settings=spec||prior?.q.s||resume?.repair||(applicable?saved:{...Z.defaults(out),area:costing.teaching?'gd':id});
      const selected=choice??(spec||resume?.repair?null:costing.chosen);
      if(selected!=null)settings={...settings,plan:String(selected)};
      if(!out.ranked.some(x=>String(x.key)===settings.plan))throw Error('原补强方案不在当前可比清单，请点击“按现有方案重算”。');
      const q=Z.solve(ctx,settings);
      const y=q.reports.find(x=>x.c.id===(choice!=null?stress.scene:prior?.scene||resume?.spScene||stress.scene))||q.reports[0];
      supplement={ctx,q,scene:y.c.id,focus:resume?.spHour??chooseHour(y)};
      tab='repair';
    }
    function supplementView(){
      try{
        if(costing?.report!==report||stress?.out.data!==costing.result.data||stress?.out.p!==costing.result.p||supplement?.ctx.out!==stress.out)inspectSupplement();
        return supplementPanel(supplement,stress,costing,UI.risk.repair());
      }catch(e){
        tab='repair';supplement=null;
        return section('分省保供缺口归因与措施补强','<p class="pr-alert">'+esc(e.message)+'</p>'+
          group(btn('spReset','按现有方案重算')+btn('spBack','核对稳健性条件')+btn('spDemo','试看广东补强算例')));
      }
    }
    const hydroOptions={method:'short',scenario:'central',...previous?.hydroOptions};
    let engine=null,bundle=null;
    function waterData(){
      if(bundle?.source===report&&bundle.method===hydroOptions.method)return bundle;
      const method=hydroOptions.method;
      try{
        if(!engine)engine=H.create(data.generation,weather);
        const projection=engine.project(report,method);
        const comparison=H.simulate(r,o,bench,B,data,s,report,projection);
        const history=Object.fromEntries([1,3,6,12].map(k=>[k,H.replay(engine,r,k,method)]));
        bundle={source:report,weather,method,projection,comparison,history,methods:H.compareMethods(engine,r)};
      }catch(e){
        bundle={source:report,method,error:e.message};
      }
      return bundle;
    }
    let exchangeCache=null;
    function exchangeMonths(plan=s){
      if(exchangeCache?.report===report&&plan===s)return exchangeCache.months;
      const months=X.analyse(K.run(r,o,bench,B,data,plan,'','region'),plan,r);
      if(plan===s)exchangeCache={report,months};
      return months;
    }
    function stageExchange(rows,demo=false){
      if(draft||preview)throw Error('请先处理当前预览');
      const plan=X.replace(s,rows,report,r),keys=new Set(rows.map(x=>x.ym));
      const pairs=new Set(rows.map(X.key)),previous=(s.exchange||[]).filter(x=>pairs.has(X.key(x)));
      if(demo&&s.exchange?.some(x=>keys.has(x.ym)))throw Error('算例月份已有计划。请在空白方案试看算例，避免混入已填计划。');
      draft={plan,rows,keys,demo,previous,before:exchangeMonths(),next:exchangeMonths(plan)};
      draw();host.querySelector('.pr-tabs')?.scrollIntoView?.({block:'start'});
    }
    const compare=()=>K.casesFor(r,o,bench,B,data,s,id);
    let reference=null,referenceId=-1,active=L.book.active;
    const renderReport=(plan,opt)=>{
      const next=K.run(r,opt,bench,B,data,plan,'',id);
      next.combined=K.together(r,opt,bench,B,data,plan);
      const ref=UI.risk.reference();
      if(!reference||referenceId!==ref){
        const compared=L.book.list().find(x=>x.id===ref);
        const params=compared?.settings||S.initial(),assumptions=UI.risk.get(ref)||K.settings();
        reference={title:compared?.title||'原始基准',params,assumptions,areas:K.run(r,params,bench,B,data,assumptions).areas};
        referenceId=ref;
      }
      next.reference=reference;
      return next;
    };
    function say(message,warn=false){
      for(const el of host.querySelectorAll?.('[data-pr-message]')||[]){
        el.textContent=message;el.classList.toggle('pr-alert',warn);
      }
      if(warn)host.querySelector('[data-pr-body] [data-pr-message]')?.scrollIntoView?.({block:'center'});
    }
    function currentCandidate(){
      if(tab==='repair')return supplement?.q;
      if(tab==='robust')return stress?.out.ranked.find(x=>x.key===stress.chosen);
      if(tab==='cost'&&costing){
        const {rows,best,base}=costing.result;
        return rows.find(x=>!x.disabled&&String(x.key)===String(costing.chosen))||best[0]||base;
      }
      return null;
    }
    function executionSource(){
      const choice=currentCandidate();
      const trial=tab==='relief'||!!enPreview||!!choice&&String(choice.key)!==String(L.book.active);
      // 在本页核对方案身份。复盘只接收栏目、核对位置和相符的留档编号。
      const source={route:riskRoute(tab),label:tabs[tab],area:id,ym,trial,entry:''};
      if(trial||!s.exchange?.some(x=>x.ym===ym&&x.mode==='full'))return source;
      const study=UI.workspace.study,settings=JSON.stringify(o),plan=JSON.stringify(s);
      for(const {id:key,body:b} of [...L.packageContext().forecasts].reverse()){
        if(b.type!=='formal'||b.study!==study.name||b.version!==study.version||b.scheme!==L.book.title||
          b.edition!==r.edition||b.regions.sum.cut!==r.common||!b.supply)continue;
        if(JSON.stringify(b.options)===settings&&JSON.stringify(b.supply.plan)===plan){
          source.entry=key;break;
        }
      }
      return source;
    }
    function context(z,menu){
      const win=windowTab(tab),trial=tab==='relief'?rvCache?.out:null;
      const month=win?enParams?.ym:trial?.ym;
      const choice=currentCandidate();
      const label=choice?'当前核对 · '+choice.label:win&&enPreview?'独立预览 · '+enPreview.label:trial?.demo?'教学预览':L.book.title;
      const title=names[id]+' · '+ym+'　'+esc(label);
      const v=z.after;
      let detail='';
      if(tab==='inspect'){
        detail='<div class="pr-values">'+[['扣除备用后最小余量',sign(v.balance,2),'万千瓦'],
          ['最大顶峰缺口（不含备用）',fmt(v.deficit,2),'万千瓦'],['当月待替代电量',fmt(v.pending,2),'亿千瓦时']]
          .map(([k,n,u])=>'<div><span>'+k+'</span><strong>'+n+'</strong> '+u+'</div>').join('')+'</div>';
      }else if(tab==='exchange'&&!draft){
        const m=exchangeMonths().find(x=>x.ym===ym),local=m.areas.find(x=>x.id===id);
        detail='五省区同刻核对。'+(m.short?xMoment(m)+'，'+names[id]+'扣除备用后余量 '+sign(local.margin,2)+' 万千瓦。':'本月未出现含备用不足。')+
          '增送还要核对送端月度电量余量和通道上限。';
      }else if(tab==='relief'){
        detail='比较五省区同刻不足。跨省措施限云南减送、贵州增送，本地措施仅计广东。'+
          (trial?(trial.p.situation==='current'?'沿用当前气温和水情。':'按'+V.cases[trial.p.situation]+'情景试算。'):'');
      }else if(tab==='endurance'){
        detail=(enArea==='sum'?'五省区合计':names[enArea])+' · 第 '+enDay+' 天。逐时核对负荷缺口和备用，窗口内缺口电量与全月待替代电量分列。';
      }else if(tab==='repair'&&supplement){
        const q=supplement.q,saved=UI.risk.repair();
        detail='仅对'+names[q.s.area]+'补强，逐省核对峰值缺口和缺口电量。'+
          (saved&&!costing.preview&&(saved.area!==id||UI.risk.conditions()?.ym!==ym)?'已存补强条件与本次省区或月份不符，未套用。':'');
      }else if((tab==='robust'||tab==='cost')&&costing){
        detail='按五省区逐时缺口合计核对保供目标，费用按'+W.scopes[costing.result.p.scope]+'计列。';
      }else if(tab==='hydro'){
        detail='水电量按全期汇总，图中标出所选月份。'+H.cases[hydroOptions.scenario]+'情景须确认采用后才计入方案。';
      }else if(tab==='calibration'){
        detail='核对本省当月峰值、可用出力和送受电。历史实绩按资料月份填报，预览时核对生效月份。';
      }else if(tab==='weather'){
        detail='按全期比较最紧月份和待替代电量。气温和来水调整对整个研究方案生效。';
      }else if(tab==='actions'){
        detail='投产和响应按填报月份生效。核对移峰回补时段的剩余出力，避免形成新的缺口。';
      }
      if(draft||preview)detail='当前为批量预览，涉及的省区和月份以预览表为准。确认后才更新研究方案。';
      return '<div data-pr-context><div class="pr-focus"><b>'+title+'</b>'+
        (month&&month!==ym?'<b>本次试算月份 '+month+'</b>':'')+
        (!win&&tab!=='relief'?pick('id','省区',regions,id,true)+pick('ym','核对月份',menu,ym,true)+btn('worst','定位最紧月'):'')+'</div>'+
        (choice?'<p data-pr-origin>'+(enPreview?'独立预览来源 · '+esc(enPreview.label):'研究方案 · '+esc(L.book.title))+'</p>':'')+
        (tab==='inspect'?detail:detail?'<p>'+detail+'</p>':'')+
        '<nav aria-label="供气与执行核对">'+link('tools/fuel/peak','广东晚峰供气（独立试算）')+
        link('load/tracking/execution','送受电执行复盘（实绩月）')+'<span>两页均不带入本次试算参数，返回后可继续核对。</span></nav></div>';
    }
    function remember(){
      if(shown!==tab){
        root.history?.pushState(null,'','#'+riskRoute(tab));
        root.LabSyncRiskRoute?.();
        shown=tab;
      }
      reading={active:L.book.active,cut:r.common,stamp:UI.workspace?.stamp(),tab,id,ym,hydroOptions,
        ...(tab==='relief'||enPreview?{rvParams,rvKey,rvDemo,rvPrior,rvMonth:rvCache?.month}:{}),
        ...(windowTab(tab)?{enPreview,enParams,enArea,enDay,prices:costing?.result.p,costRow:costing?.chosen,
          pressure:stress?.out.s,rbChoice:stress?.chosen,rbScene:stress?.scene,rbRate:stress?.lever,
          repair:supplement?.q.s,spScene:supplement?.scene,spHour:supplement?.focus}:{})};
      resume=null;
    }
    function draw(message='',refresh=false){
      if(!host.isConnected)return;
      if(refresh||!report||!windowTab(tab)&&!report.areas.find(x=>x.id===id).rows[0].hours){
        s=UI.risk.get()||K.settings();report=renderReport(s,o);
      }
      const a=report.areas.find(x=>x.id===id);
      if(!a.rows.some(x=>x.ym===ym)){
        ym=tab==='hydro'?report.start:a.summary.after.worst;
        if(tab==='relief'){
          const months=X.compile(s.exchange,r);
          const valid=t=>months.get(t)?.active&&months.get(t).mode==='full';
          if(!valid(ym))ym=a.rows.find(q=>valid(q.ym))?.ym||ym;
        }
      }
      const z=a.rows.find(x=>x.ym===ym),stage=a.summary.after;
      const menu=Object.fromEntries(a.rows.map(x=>[x.ym,x.ym]));
      const header=group(btn('sample','加载延期示例')+btn('csv','导出推演明细',true)+
        (UI.risk.get()?btn('reset','清除扩展设置'):btn('keep','纳入当前方案')));
      const options='<nav class="pr-tabs" aria-label="推演栏目">'+Object.entries(tabs).map(([k,t])=>
        '<button type="button" data-pr-tab="'+k+'" aria-pressed="'+(tab===k)+'">'+t+'</button>').join('')+'</nav>';
      const view=tab==='repair'?supplementView():tab==='robust'?stressView(menu):tab==='cost'?costView(menu):tab==='endurance'?windowView(menu):tab==='relief'?reliefView(menu):tab==='exchange'?(draft?exchangePreview(draft):exchangePanel(exchangeMonths(),ym,s,report,r,o)):
        tab==='hydro'?(draft?hydroReview(draft):waterPanel(waterData(),a,ym,s,report,r,hydroOptions)):
        tab==='calibration'?calibration(report,s,a,z,r,evidence,draft,data):tab==='inspect'?inspect(a,z,s)+comparePlans(report,z.ym):tab==='weather'?climate(a,o,s,compare()):tab==='actions'?measures(s,a,r.common,ym):boundary(report,s,a,z,preview);
      const modified=UI.risk.get();
      const expired=s.overrides.filter(x=>x.ym<report.start||x.ym>report.end).length;
      const regular=tab!=='relief'&&!windowTab(tab);
      const assumptions=regular?
        '<p class="pr-summary"><b>'+report.start+' 至 '+report.end+'</b>　共同截止期 '+r.common+'　'+S.methods[o.method]+'　'+S.water[o.hydroPreset]+
        '　制冷 '+o.summer+' / 采暖 '+o.winter+' ℃·日　备用 '+s.reserve+'%　全区储能'+(s.battery?'计入':'不计入')+'　'+
        (s.relief?'广东保供措施 '+s.relief.length+' 个月　':'')+(s.exchange?'送受电 '+s.exchange.length+' 条　':'')+(s.calibration?'已录入 '+s.calibration.length+' 条校准资料　':'')+(modified?'已纳入当前研究方案':'预览中，未纳入研究包')+'</p>'+
        '<p class="pr-caveat">规划试算，不能据此认定实际缺电。未指定受送电时按夏季电力和 520 小时估算。'+
        (z.exchange?ym+' 已采用跨省'+X.modes[z.exchange.mode]+'计划。':'')+
        (s.exchange?.some(x=>x.source.startsWith('教学假设'))?'含送受电教学假设。':'')+
        (r.waiting.length?'各省资料进度不一，按共同截止期比较。':'')+'</p>'+
        (expired?note('有 '+expired+' 条月度参数在当前预测期外，已保留但不参与本期推演。'):'')+
        (a.missing.length?note(esc(a.missing.join('。'))):''):'';
      host.innerHTML='<div class="rr pr">'+UI.bar('risk')+options+context(z,menu)+
        '<div data-pr-body><div data-pr-message role="status" aria-live="polite"></div>'+
        (tab==='inspect'?header+assumptions:'')+view+'</div>'+
        (tab==='inspect'?overview(report,a,z):regular?fold('全期假设、逐月余量与导出',header+assumptions+overview(report,a,z)):'')+
        method(a)+
        group(link('load/tracking/actuals','留档与供需实绩核对')+link('load/scenarios','管理研究方案与保存研究包')+link('load/monthly','分省月度预测')+link('tools/security','原迎峰电力电量平衡'))+'</div>';
      remember();
      const wrap=host.querySelector('.pr');
      if(!wrap)return;
      editing=false;
      UI.bind(wrap,()=>{
        draft=null;preview=null;costing=null;stress=null;supplement=null;resetWindow();
        if(active!==L.book.active){
          active=L.book.active;rvDemo=false;rvParams=tab==='relief'?currentWeather():null;rvKey='joint';rvCache=null;rvPrior=null;
          Object.assign(hydroOptions,{method:'short',scenario:'central'});
        }
        reference=null;draw('',true);
      },bench);
      say(message);
      function commit(plan,msg,opt=null){
        K.validate(plan);if(opt)S.validate(opt);
        const next=renderReport(plan,opt||o);
        if(opt){
          Object.assign(o,opt);
          UI.linkPower();UI.invalidateLong();
        }
        s=plan;report=next;preview=null;draft=null;
        UI.risk.set(plan);draw(msg+' 已纳入当前方案，请保存研究包。');
      }
      function guard(){
        if(preview||draft)throw Error('请先确认或取消本批参数。');
        if(editing&&!root.confirm('尚有未应用的表单值，确定放弃这些修改吗？'))return false;
        return true;
      }
      function focusBody(){
        host.querySelector('.pr-tabs')?.scrollIntoView?.({block:'start'});
      }
      function stageCalibration(rows,water=null){
        if(draft||preview)throw Error('请先处理当前预览');
        const plan=C.replace(s,rows);
        const next=K.run(r,o,bench,B,data,plan);
        const changes=C.changes(report,next);
        const incoming=new Set(rows.map(C.identity));
        const previous=(s.calibration||[]).filter(x=>incoming.has(C.identity(x)));
        draft={plan,rows,changes,previous,updated:previous.length,water};
        draw();focusBody();
      }
      function previewPublic(i){
        const x=evidenceInput(evidence,i);
        const err=C.eligible(x,r,report);if(err)throw Error(err);
        stageCalibration([x]);
      }
      wrap.oninput=e=>{if(e.target.closest?.('[data-pr-form]'))editing=true};
      wrap.onsubmit=e=>{
        e.preventDefault();
        const el=e.target,k=el.dataset.prForm;
        if(!k)return;
        try{
          if(preview)throw Error('请先核对待应用的参数文件');
          const fields=readForm(el);
          if(k==='cost'){reprice(fields);return}
          if(k==='repair'){
            inspectSupplement(fields);
            if(!costing.teaching)id=enArea=fields.area;
            draw('已重算补强资源与费用。');focusBody();return;
          }
          if(k==='robust'){
            const {scope,rule,...spec}=fields;
            reviewStress(spec,{...costing.result.p,scope,rule});draw('已按新条件复算。');focusBody();return;
          }
          if(k==='endurance'){
            const {ym:month,...p}=fields;
            const areas={};
            for(const id of provinces){
              areas[id]={};
              for(const f of ['stock','arrival','gas','flow','prior']){
                const name=id+'_'+f;areas[id][f]=p[name];delete p[name];
              }
            }
            calculateWindow({ym:month,...p,areas});
            if(!enPreview)ym=month;
            draw(enPreview?'已更新本次预览。':'已重算。点击“纳入当前方案”后再保存研究包。');focusBody();return;
          }
          if(k==='relief'){reliefRun({situation:rvParams.situation,...fields});draw('已按新参数试算，当前研究方案未变。');focusBody();return}
          if(k==='xMonth'){stageExchange([fields]);return}
          if(k==='xSeason'){stageExchange(X.seasonal(fields,report));return}
          if(k==='waterYear'){stageCalibration(C.waterRows(data,a,K.codes[id],report,fields.year,'year'));return}
          if(k==='postpone'&&draft){
            const was=draft;draft=null;
            try{stageCalibration([{...was.rows[0],delay:fields.delay}])}catch(err){draft=was;throw err}
            return;
          }
          if(k==='calibrate'){
            const {key,value,date,source,ym}=fields;
            const isNew=key.startsWith('add_');
            const row={id,ym,key,value,date,source,name:isNew?fields.name:'',delay:isNew?fields.delay:0};
            const err=C.eligible(row,r,report);if(err)throw Error(err);
            const batch=[row];
            if(key==='inflow')batch.push({...row,key:'sensitivity',value:fields.coefficient});
            stageCalibration(batch);return;
          }
          if(k==='project')commit({...s,projects:[...s.projects,{id,...fields}]},'已加入增量电源。');
          if(k==='response')commit({...s,responses:s.responses.filter(x=>x.id!==id).concat({id,...fields})},'已更新'+names[id]+'的响应。');
          if(k==='override')commit(K.replaceRows(s,[{id,ym,...fields}]),'已应用 '+names[id]+' '+ym+' 的月度参数。');
          if(k==='shared')commit(s,'已更新气温、水情、燃料和受送电参数。',{...o,...fields});
          if(k==='security')commit({...s,reserve:fields.reserve,battery:fields.battery==='yes'},'已更新备用和储能。');
        }catch(err){say(err.message,true)}
      };
      wrap.onchange=async e=>{
        const field=e.target,k=field.dataset.pr;
        if(field.matches('[data-pr-form="calibrate"] [name="key"]')){
          const el=field.form,kind=field.value;
          const set=(selector,show)=>{
            for(const label of el.querySelectorAll(selector)){
              label.hidden=!show;
              const input=label.querySelector('input');input.disabled=!show;input.required=show;
            }
          };
          set('[data-pc-project]',kind.startsWith('add_'));set('[data-pc-water]',kind==='inflow');
          const [,,low,high]=C.defs[kind];
          el.elements.value.min=low;el.elements.value.max=high;
          let ref=ym;
          if(kind==='measured')while(ref>r.common)ref=shift(ref,-12);
          el.elements.ym.value=ref;
          return;
        }
        if(!k&&!field.matches('[data-pr-file]'))return;
        try{
          if(!guard()){if(k)field.value=k==='spScene'?supplement.scene:k==='rbMonth'?stress.out.data.window.ym:k==='rbScene'?stress.scene:k==='rbChoice'?String(stress.chosen):k==='rbRate'?stress.lever:k==='costMonth'?costing.result.data.window.ym:k==='costRow'?String(costing.chosen??costing.result.rows[0].key):k==='enArea'?enArea:k==='enDay'?enDay:k==='rvWeather'?rvParams?.situation:k==='rvChoice'?rvKey:k==='id'?id:k==='waterMethod'?hydroOptions.method:k==='waterCase'?hydroOptions.scenario:ym;return}
          if(k==='spScene'){
            const y=supplement.q.reports.find(x=>x.c.id===field.value);
            supplement.scene=field.value;supplement.focus=chooseHour(y);draw();
            host.querySelector('.sp-inspect')?.scrollIntoView?.({block:'start'});return;
          }
          if(k==='rbMonth'){
            const {p,s}=stress.out;
            openCost(p,field.value);ym=field.value;reviewStress(s);draw();focusBody();return;
          }
          if(k==='rbScene'||k==='rbChoice'||k==='rbRate'){
            if(k==='rbScene')stress.scene=field.value;
            if(k==='rbChoice')costing.chosen=stress.chosen=stress.out.ranked.find(x=>String(x.key)===field.value).key;
            if(k!=='rbRate')supplement=null;
            if(k==='rbRate')stress.lever=field.value;
            draw();host.querySelector(k==='rbRate'?'.rb-prices':'.rb-details')?.scrollIntoView?.({block:'start'});return;
          }
          if(k==='costMonth'){openCost(costing.result.p,field.value);ym=field.value;draw();focusBody();return}
          if(k==='costRow'){costing.chosen=field.value;stress=null;supplement=null;draw();host.querySelector('.cs-details')?.scrollIntoView?.({block:'start'});return}
          if(k==='enArea'||k==='enDay'){
            if(k==='enArea'){
              enArea=field.value;
              if(enArea!=='sum'&&!enPreview?.demo)id=enArea;
            }else enDay=+field.value;
            draw();focusBody();return;
          }
          if(k==='rvChoice'){V.pick(rvCache.out,field.value);rvKey=field.value;draw();focusBody();return}
          if(k==='rvWeather'){reliefRun({...rvParams,situation:field.value});draw();focusBody();return}
          if(k==='waterMethod'||k==='waterCase'){hydroOptions[k==='waterMethod'?'method':'scenario']=field.value;draw();focusBody();return}
          if(k==='id'){id=field.value;resetWindow();draw('',true);return}
          if(k==='ym'){
            if(tab==='relief'&&rvDemo)reliefRun(rvParams,true,field.value);
            else{ym=field.value;resetWindow()}
            draw();return;
          }
          const file=field.files?.[0];field.value='';
          if(!file)return;
          if(file.size>5000000)throw Error('请选择 5 MB 以内的参数文件');
          const content=await file.text();if(!wrap.isConnected)return;
          if(field.dataset.prFile==='exchange'){stageExchange(X.decode(content,r,report));return}
          if(field.dataset.prFile==='calibration'){stageCalibration(C.decode(content,r,report));return}
          const items=K.decode(content,report);
          renderReport(K.replaceRows(s,items),o);
          preview=items;draw('请核对后确认应用，本批尚未影响结果。');
        }catch(err){if(k)field.value=k==='spScene'?supplement.scene:k==='rbMonth'?stress.out.data.window.ym:k==='rbScene'?stress.scene:k==='rbChoice'?String(stress.chosen):k==='rbRate'?stress.lever:k==='costMonth'?costing.result.data.window.ym:k==='costRow'?String(costing.chosen??costing.result.rows[0].key):k==='enArea'?enArea:k==='enDay'?enDay:k==='rvWeather'?rvParams?.situation:k==='rvChoice'?rvKey:k==='id'?id:ym;say(err.message,true)}
      };
      wrap.onclick=e=>{
        const destination=e.target.closest?.('a[href^="#"]')?.getAttribute?.('href');
        if(destination){
          try{
            if(!guard()){e.preventDefault();return}
            if(destination==='#load/tracking/execution'&&!e.defaultPrevented&&!e.button&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){
              executionOrigin=executionSource();
            }
          }catch(err){e.preventDefault();say(err.message,true)}
          return;
        }
        const el=e.target.closest?.('button'),key=el?.dataset.prAct,page=el?.dataset.prTab,cell=el?.dataset.prCell;
        if(!key&&!page&&!cell)return;
        try{
          if(key==='xCancel'){draft=null;draw('已取消送受电预览，当前方案未改变。');focusBody();return}
          if(key==='xAccept'&&draft?.keys){
            const peak=draft.next.filter(x=>draft.keys.has(x.ym)).reduce((a,b)=>b.short>a.short?b:a);
            ym=peak.ym;commit(draft.plan,'已采用 '+draft.rows.length+' 条送受电计划。');focusBody();return;
          }
          if(key==='cancelCal'){draft=null;draw('本批已取消，原方案保留。');focusBody();return}
          if(key==='acceptCal'&&draft){
            if(editing)throw Error('推迟月数已改变，请先更新试算。');
            commit(draft.plan,'已采用 '+draft.rows.length+' 条校准资料。');focusBody();return;
          }
          if(key==='cancel'){preview=null;draw('已取消本批，原参数保留。');return}
          if(key==='apply'&&preview){commit(K.replaceRows(s,preview),'已应用 '+preview.length+' 条月度参数。');return}
          if(editing&&['rvSave','rvCsv','rvPick','enFrom','enSave','enCsv','enGo','enAll','costFrom','costWindow','costSave','costCsv','costPick','rbFrom','rbSave','rbCsv','rbPick','rbCost','rbLimit','spFrom','spChosen','spSave','spCsv','spHour','spPeak','spBack'].includes(key?.split('/')[0]))throw Error('参数已修改，请先点“按新参数重算”。');
          if(!guard())return;
          if(page){
            if(windowTab(page)&&tab==='relief'&&rvCache)showWindow(rvCache.out,rvKey);
            if(page==='cost'&&tab==='endurance'){openCost();draw();focusBody();return}
            if(page!=='cost'&&page!=='robust'&&page!=='repair'){costing=null;stress=null;supplement=null}
            if(!windowTab(page)||!windowTab(tab))resetWindow();
            if(page==='relief'&&tab!=='relief'&&!rvCache){
              rvDemo=false;rvParams=currentWeather();rvKey='joint';rvPrior=null;
            }
            if(page!=='relief'&&!windowTab(page))rvCache=null;
            tab=page;
            draw();focusBody();return;
          }
          if(cell){const [next,date]=cell.split('/'),other=id!==next;id=next;ym=date;tab='inspect';draw('',other);focusBody();return}
          const [action,j,k]=key.split('/');
          if(action==='spDemo'){
            const target=Object.keys(menu).find(t=>t.endsWith('-07'))||ym;
            showWindow(V.demo({r,o,bench,api:B,data,s},target,V.defaults()),'joint');
            openCost(W.defaults(true));tab='repair';draw();focusBody();return;
          }
          if(action==='spLive'){resetWindow();stress=null;costing=null;supplement=null;tab='repair';draw();focusBody();return}
          if(action==='spBack'){tab='robust';draw();focusBody();return}
          if(action==='spFrom'){tab='repair';draw();focusBody();return}
          if(action==='spChosen'){
            inspectSupplement(null,stress.chosen);draw();focusBody();return;
          }
          if(action==='spReset'){
            if(!stress)reviewStress();
            inspectSupplement({...Z.defaults(stress.out),area:costing.teaching?'gd':id});draw();focusBody();return;
          }
          if(action==='spHour'||action==='spPeak'){
            const y=supplement.q.reports.find(x=>x.c.id===supplement.scene);
            supplement.focus=action==='spHour'?+j:chooseHour(y);
            const left=host.querySelector('.sp-scroll')?.scrollLeft;
            draw();
            const grid=host.querySelector('.sp-scroll');
            if(grid)grid.scrollLeft=left;
            host.querySelector('.sp-hour')?.scrollIntoView?.({block:'start'});return;
          }
          if(action==='spInspect'||action==='spResult'){
            host.querySelector(action==='spInspect'?'.sp-inspect':'.sp-result')?.scrollIntoView?.({block:'start'});return;
          }
          if(action==='spCsv'){
            const q=supplement.q;
            download(Z.csv(q),(q.example?'教学算例_':'')+names[q.s.area]+'缺口归因与补强_'+q.w.ym);return;
          }
          if(action==='spSave'||action==='spClear'){
            if(costing.preview||enPreview)throw Error('独立预览不能写入研究包');
            const clear=action==='spClear';
            if(clear&&!root.confirm('移除补强设置？保留稳健性、计价和连续条件。'))return;
            UI.risk.saveRepair(clear?null:supplement.q.s,stress.out.s,stress.out.p,enParams);
            draw(clear?'已移除补强设置。当前页保留试算结果。':'已纳入补强设置和关联条件。请到研究情景管理保存研究包。');focusBody();return;
          }
          if(action==='rbDemo'){
            const target=Object.keys(menu).find(t=>t.endsWith('-07'))||ym;
            showWindow(V.demo({r,o,bench,api:B,data,s},target,V.defaults()),'joint');
            openCost(W.defaults(true));tab='robust';draw();focusBody();return;
          }
          if(action==='rbLive'){resetWindow();stress=null;costing=null;tab='robust';draw();focusBody();return}
          if(action==='rbFrom'){tab='robust';draw();focusBody();return}
          if(action==='rbCost'){tab='cost';draw();focusBody();return}
          if(action==='rbLimit'||action==='rbReset'){
            const spec=action==='rbLimit'?{...stress.out.s,route:'gz',line:+j}:D.defaults();
            reviewStress(spec);draw();focusBody();return;
          }
          if(action==='rbPick'){
            const scene=stress.out.tests[+k];
            if(!scene.result)throw Error('请先核对该情景缺失的资料');
            costing.chosen=stress.chosen=stress.out.ranked[+j].key;stress.scene=scene.id;supplement=null;
            const old=host.querySelector('.rb-grid');
            const x=old?.scrollLeft,y=old?.scrollTop;
            draw();
            const grid=host.querySelector('.rb-grid');
            if(grid){grid.scrollLeft=x;grid.scrollTop=y}
            host.querySelector('.rb-details')?.scrollIntoView?.({block:'start'});return;
          }
          if(action==='rbGrid'||action==='rbPrices'){
            host.querySelector(action==='rbGrid'?'.rb-grid':'.rb-prices')?.scrollIntoView?.({block:'start'});return;
          }
          if(action==='rbCsv'){
            const a=stress.out;
            download(D.csv(a),(a.data.example?'教学算例_':'')+'保供稳健性与临界价格_'+a.data.window.ym+'_'+W.scopes[a.p.scope]);return;
          }
          if(action==='rbSave'||action==='rbClear'){
            if(costing.preview||enPreview)throw Error('独立预览不能写入研究包');
            const clear=action==='rbClear';
            if(clear&&!root.confirm('移除稳健性及关联的补强设置？保留计价假设与连续条件。'))return;
            UI.risk.saveRobust(clear?null:stress.out.s,stress.out.p,enParams);
            draw(clear?'已移除稳健性设置。当前试算可继续查看。':'已纳入连续条件、计价及稳健性设置。请到研究情景管理保存研究包。');focusBody();return;
          }
          if(action==='costDemo'){
            const target=Object.keys(menu).find(t=>t.endsWith('-07'))||ym;
            showWindow(V.demo({r,o,bench,api:B,data,s},target,V.defaults()),'joint');
            openCost(W.defaults(true));draw();focusBody();return;
          }
          if(action==='costLive'){resetWindow();costing=null;tab='cost';draw();focusBody();return}
          if(action==='costWindow'||action==='costFrom'){
            if(action==='costFrom')showWindow(rvCache.out,rvKey);
            openCost();draw();focusBody();return;
          }
          if(action==='costBack'){tab='endurance';costing=null;draw();focusBody();return}
          if(action==='costPick'){
            costing.chosen=j;stress=null;supplement=null;draw();host.querySelector('.cs-details')?.scrollIntoView?.({block:'start'});return;
          }
          if(action==='costCsv'){
            const a=costing.result;
            download(W.csv(a),(a.data.example?'教学算例_':'')+'保供成本与优选_'+a.data.window.ym+'_'+W.scopes[a.p.scope]);return;
          }
          if(action==='costReset'){reprice(W.defaults(costing.teaching));return}
          if(action==='costSave'||action==='costClear'){
            if(costing.preview||enPreview)throw Error('独立预览不能写入研究包');
            const clear=action==='costClear';
            if(clear&&!root.confirm('移除研究包内的计价、筛选、稳健性及补强设置？已存连续条件保留。'))return;
            UI.risk.saveCost(clear?null:costing.result.p,enParams);
            draw(clear?'已移除计价假设。当前显示结果保留供对照。':'已纳入当前窗口、统一价格和目标。请到研究情景管理保存研究包。');focusBody();return;
          }
          if(action==='enFrom'){showWindow(rvCache.out,rvKey);draw();focusBody();return}
          if(action==='enDemo'){
            if(enPreview)resetWindow();
            else{
              const target=Object.keys(menu).find(t=>t.endsWith('-07'))||ym;
              showWindow(V.demo({r,o,bench,api:B,data,s},target,V.defaults()),'joint');
            }
            draw();focusBody();return;
          }
          if(action==='enReturn'){
            resetWindow();tab='relief';draw();focusBody();return;
          }
          if(action==='enReset'){resetWindow();calculateWindow(U.defaults(ym));draw();focusBody();return}
          if(action==='enGo'){
            enArea=j;enDay=+k;
            if(enArea!=='sum'&&!enPreview?.demo)id=enArea;
            draw();
            host.querySelector('.en-scroll')?.scrollIntoView?.({block:'center'});return;
          }
          if(action==='enAll'){
            enCache.alternatives=U.plans(enCache.t,{r,o:enPreview?.opt||o,bench,api:B,data},enCache.options);
            draw();host.querySelector('.en-comparison')?.scrollIntoView?.({block:'center'});return;
          }
          if(action==='enCsv'){
            const {t,label,compare}=enCache;
            download(U.csv(t,label,compare,enCache.alternatives),(t.example?'教学算例_':'')+'连续多日保供核对_'+t.p.ym+'_'+t.p.days+'天');return;
          }
          if(action==='enSave'){
            if(enPreview)throw Error('当前为预览。请先另存所选保供方案，再在当前方案中核对连续条件。');
            const prev=UI.risk.conditions();
            if(prev&&JSON.stringify(prev)!==JSON.stringify(enParams)&&!root.confirm('更新当前方案已存的连续窗口？若要保留两套条件，请先复制研究方案。'))return;
            UI.risk.saveConditions(enParams);
            s=UI.risk.get();draw('已纳入当前方案。请到研究情景保存研究包并回读核对。');focusBody();return;
          }
          if(action==='enClear'){
            if(!root.confirm('只移除本方案已存的连续保供条件？原迎峰措施保留。'))return;
            UI.risk.saveConditions(null);resetWindow();draw('已移除，现按默认条件试算。');focusBody();return;
          }
          if(action==='rvReset'){
            reliefRun({...V.defaults(),situation:'current'},false);draw();focusBody();return;
          }
          if(action==='rvDemo'){
            if(rvDemo){
              reliefRun(rvPrior?.params||currentWeather(),false,ym,rvPrior?.key||'joint');
              rvPrior=null;
            }else{
              const prior={params:rvParams,key:rvKey};
              const target=Object.keys(menu).find(t=>t.endsWith('-07'))||ym;
              reliefRun(V.defaults(),true,target,'joint');
              rvPrior=prior;
            }
            draw();focusBody();return;
          }
          if(action==='rvPick'){V.pick(rvCache.out,j);rvKey=j;draw();focusBody();return}
          if(action==='rvCsv'){
            download(V.csv(rvCache.out,rvKey,L.book.title),(rvCache.out.examples?'教学算例_':'')+'跨省保供方案比较_'+rvCache.month);return;
          }
          if(action==='rvSave'){
            const v=rvCache.out,chosen=V.pick(v,rvKey);
            if(v.demo||chosen.key==='base')throw Error('请退出教学预览并选择要另存的措施');
            const label=(v.examples?'教学 ':'')+ym+' '+V.cases[v.p.situation]+' ';
            if(!root.confirm('另存“'+chosen.label+'”，保留原研究方案。气温和水情用于整套新方案，送受电和广东措施只调整 '+ym+'。需要时将新建同天气对照。继续吗？'))return;
            const saved=UI.risk.saveComparison(v.opt,v.base,chosen.plan,label+'对照',label+chosen.label);
            active=L.book.active;reference=null;rvCache=null;rvDemo=false;rvParams=null;rvKey='joint';
            tab='inspect';draw('已另存“'+saved.title+'”，对照为同天气原措施。请保存并核对研究包。',true);focusBody();return;
          }
          if(action==='rvClear'){
            if(!root.confirm('移除 '+ym+' 的广东专项保供设置？送受电计划和其他月份保留。'))return;
            const {relief,...rest}=s,keep=relief.filter(x=>x.ym!==ym);
            commit(keep.length?{...rest,relief:keep}:rest,'已恢复广东当月通用设置。');focusBody();return;
          }
          if(action==='xHydro'){tab='hydro';draw();focusBody();return}
          if(action==='xSample'){stageExchange(X.example(report,C.cutoff(r)),true);return}
          if(action==='xTemplate'){download(X.template(report),'跨省送受电计划模板');return}
          if(action==='xExport'){download(X.encode(s.exchange),'跨省送受电计划-'+r.common);return}
          if(action==='xCsv'){download(X.csv(exchangeMonths(),s,report,L.book.title,C.cutoff(r)),'区域供需平衡核对-'+r.common);return}
          if(action==='xJump'||action==='xPeak'){
            ym=j||exchangeMonths().reduce((a,b)=>b.short>a.short?b:a).ym;draw();focusBody();return;
          }
          if(action==='xRemove'){
            if(!root.confirm('撤回'+(j||'全部月份')+'的送受电计划，恢复原分省设定？'))return;
            commit(X.remove(s,j),'已撤回送受电计划。');focusBody();return;
          }
          if(action==='calibrate'){tab='calibration';draw();focusBody();return}
          if(action==='addData'){wrap.querySelector('[data-pr-form=calibrate]')?.scrollIntoView({block:'start'});return}
          if(action==='evidence'){wrap.querySelector('[data-pc-evidence]')?.scrollIntoView({block:'start'});return}
          if(action==='pub'){previewPublic(+j);return}
          if(action==='retime'){stageCalibration([s.calibration[+j]]);return}
          if(action==='hydroApply'){
            const scenario=hydroOptions.scenario,b=waterData();
            const batch=H.proposed(s,r,b.projection,scenario,j,k);
            if(!batch.canApply)throw Error('所选范围内无可写入月份，请核对分月取值和资料版本。');
            stageCalibration(batch.rows,{scenario,skipped:batch.skipped});return;
          }
          if(action==='hydroCsv'){
            const b=waterData(),selected=hydroOptions.scenario;
            const batch=H.proposed(s,r,b.projection,selected);
            return download(H.csv(b.projection,Object.values(b.history).flat(),selected,batch.notes,b.comparison,b.methods),
              '五省区水电预测与回测_'+report.cut+'_'+H.methods[b.method]+'_'+H.cases[selected]);
          }
          if(action==='hydroClear'){
            if(!root.confirm('移除当前方案'+(j==='sum'?'五省区':names[j])+'通过本栏采用的全部水电预测？其他校准资料和分月参数保留。'))return;
            commit(H.clear(s,j),'已移除所选水电预测。');focusBody();return;
          }
          if(action==='hydroRef'){stageCalibration(C.waterRows(data,a,K.codes[id],report,ym,j));return}
          if(action==='calTemplate')return download(C.template(report),'五省区迎峰校准模板_'+r.common);
          if(action==='localTemplate')return download(C.template({...report,areas:[a]}),'迎峰校准模板_'+names[id]+'_'+r.common);
          if(action==='exportCal')return download(C.encode(s.calibration),'迎峰校准资料_'+r.common);
          if(action==='deleteCal'||action==='clearCal'){
            const all=action==='clearCal';
            if(!root.confirm(all?'清除当前方案五省区全部校准资料？单独填写的分月参数和电源项目保留。':'移除此条资料？配套的来水偏差和弹性将同时移除。'))return;
            commit(C.remove(s,all?undefined:+j),'已移除校准资料，按保留的参数复算。');focusBody();return;
          }
          if(action==='csv')return download(K.csv(report,s,o,L.book.title,L.nameOf(r),compare(),id),'迎峰风险推演_'+r.common+'_'+names[id]);
          if(action==='template')return download(K.template(report,s),'迎峰分月参数_'+r.common);
          if(action==='keep'){commit(s,'已保留本次推演。');return}
          if(action==='reset'){
            if(!root.confirm('清除当前方案全部省区的增量电源、需求响应、校准资料、跨省送受电计划、广东专项保供措施、连续保供条件、月度参数及备用储能设置？气温、水情、燃料等共享参数保留。'))return;
            UI.risk.set(null);ym='';draw('已清除扩展设置。',true);return;
          }
          if(action==='worst'){ym=stage.worst;tab='inspect';draw();focusBody();return}
          if(action==='sample'){
            const eg=K.sample(r.common,id);
            if((s.responses.some(x=>x.id===id)||s.projects.some(x=>x.id===id&&x.name===eg.project.name))&&
              !root.confirm('示例将替换本省现有响应及同名示例项目，其他项目保留。继续吗？'))return;
            const plan={...s,projects:s.projects.filter(x=>x.id!==id||x.name!==eg.project.name).concat(eg.project),
              responses:s.responses.filter(x=>x.id!==id).concat(eg.response)};
            ym=shift(eg.project.start,1);tab='inspect';
            commit(plan,'已载入假设算例，气电 100 万千瓦推迟 3 个月，响应 50 万千瓦、兑现率 80%。不代表已核实的投产或响应计划。');return;
          }
          if(action==='case'){commit(s,'已采用'+K.cases[j][0]+'假设。',K.preset(o,j));return}
          if(action==='removeProject')commit({...s,projects:s.projects.filter((_,i)=>i!==+j)},'已取消该电源项目。');
          if(action==='removeResponse')commit({...s,responses:s.responses.filter(x=>x.id!==j)},'已取消响应。');
          if(action==='removeFix')commit({...s,overrides:s.overrides.filter(x=>x.id!==j||x.ym!==k)},'已恢复本月模型值。');
        }catch(err){say(err.message,true)}
      };
    }
    draw();
    if(tab==='calibration'||tab==='hydro'||tab==='exchange'||tab==='relief'||tab==='endurance'||tab==='cost'||tab==='robust'||tab==='repair')host.querySelector('.pr-tabs')?.scrollIntoView?.({block:'start'});
  }catch(e){
    if(host.isConnected)host.innerHTML='<div class="rr" role="alert">'+esc(e.message)+'。'+link('load/scenarios','核对研究方案')+'</div>';
  }
}
root.PeakRiskUI={mount,takeExecutionOrigin};
})(globalThis);
