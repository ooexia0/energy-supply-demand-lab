/* 统一情景操作。切换方案只更换参数，各页面仍从同一版月度台账取数。 */
(function(root){
'use strict';
const S=root.ResearchScenarios,F=root.RollingForecast,R=root.MonthlyRegister;
const {names,year,provinces}=R;
const get=()=>root.LabRolling;
const book=()=>get().book;
const api=()=>root.LabBatch6Forecast;
const esc=x=>String(x??'').replace(/[&<>"']/g,t=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[t]));
const fmt=(x,n=2)=>Number.isFinite(x)?(Math.abs(x)<.5*10**(-n)?0:x).toLocaleString('zh-CN',{minimumFractionDigits:n,maximumFractionDigits:n}):'—';
const sign=(x,n=2)=>(x>=.5*10**(-n)?'+':'')+fmt(x,n);
const title=id=>id==='sum'?'五省区合计':names[id];
const btn=(a,t,on=false)=>'<button type="button" data-sc-action="'+a+'"'+(on?' class="sc-primary"':'')+'>'+t+'</button>';
const link=(url,t)=>'<a href="#'+url+'">'+t+' →</a>';
const num=(k,t,v,min,max,step=1)=>'<label>'+t+'<input type="number" data-sc-field="'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+esc(v)+'"></label>';
const sel=(k,t,v,list)=>'<label>'+t+'<select data-sc-field="'+k+'">'+Object.entries(list).map(([id,name])=>'<option value="'+esc(id)+'"'+(String(v)===id?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>';
const toggle=(k,t,v)=>'<label class="sc-tick"><input type="checkbox" data-sc-field="'+k+'"'+(v?' checked':'')+'>'+t+'</label>';
const section=(t,body,style='')=>'<section class="sc-panel '+style+'"><h3>'+t+'</h3>'+body+'</section>';
const note=text=>'<p class="sc-small">'+text+'</p>';
const controls=body=>'<div class="sc-inputs">'+body+'</div>';
const table=(headers,rows)=>'<div class="sc-scroll" tabindex="0"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
const card=(label,value,note)=>'<div><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></div>';
const fold=(title,html)=>'<details><summary>'+title+'</summary>'+html+'</details>';
const message='<div class="sc-message" role="status" data-sc-message></div>';
const scenarios=()=>Object.fromEntries(book().list().map(a=>[a.id,a.title]));
const compare={id:0};
// 迎峰扩展按方案编号保存。未启用时保持原研究包的字段和模型摘要。
const plans=new Map(),endurance=new Map();
let cost=null,robust=null,repair=null;
const duplicate=x=>JSON.parse(JSON.stringify(x));
const risk={
  repair(){return repair&&duplicate(repair)},
  saveRepair(settings,s,p,params){
    const checked=settings===null?null:duplicate(root.Reinforcement.validate(settings));
    if(checked){
      root.Robustness.validate(s);
      this.saveRobust(s,p,params);
    }
    repair=checked;refresh();
  },
  robust(){return robust&&duplicate(robust)},
  saveRobust(s,p,params){
    const checked=s===null?null:duplicate(root.Robustness.validate(s));
    if(checked){
      root.CostStudy.validate(p);
      this.saveCost(p,params);
    }
    robust=checked;if(!robust)repair=null;refresh();
  },
  cost(){return cost&&duplicate(cost)},
  saveCost(p,params){
    const checked=p===null?null:duplicate(root.CostStudy.validate(p));
    if(checked)this.saveConditions(params);
    cost=checked;if(!cost){robust=null;repair=null}refresh();
  },
  conditions(id=book().active){return endurance.has(id)?duplicate(endurance.get(id)):null},
  conditionsList(){return [...endurance].map(([id,params])=>({id,params:duplicate(params)}))},
  saveConditions(params){
    const id=book().active;
    if(params===null)endurance.delete(id);
    else{
      const checked=duplicate(root.Endurance.validate(params));
      if(!plans.has(id))plans.set(id,root.PeakRisk.settings());
      endurance.set(id,checked);
    }
    refresh();
  },
  list(){return [...plans].map(([id,plan])=>({id,plan:duplicate(plan)}))},
  get(id=book().active){return plans.has(id)?duplicate(plans.get(id)):null},
  set(plan){
    if(plan)plans.set(book().active,duplicate(root.PeakRisk.validate(plan)));
    else{plans.delete(book().active);endurance.delete(book().active)}
    refresh();
  },
  saveComparison(options,base,plan,baseName,planName){
    if(get().packageContext().pending||pendingTitle())throw Error('请先处理待核对的补录或方案名称');
    const choices=book(),saved=choices.list(),conditions=this.conditions();
    const same=JSON.stringify(choices.options)===JSON.stringify(options)&&
      JSON.stringify(this.get()||root.PeakRisk.settings())===JSON.stringify(base);
    if(saved.length+(same?1:2)>200)throw Error('已达到研究包方案数量上限，请先整理方案');
    S.validate(options);root.PeakRisk.validate(base);root.PeakRisk.validate(plan);
    const titles=new Set(saved.map(x=>x.title));
    function unique(name){
      const short=name.slice(0,25);
      let title=short;
      for(let i=2;titles.has(title);i++)title=short+' '+i;
      titles.add(title);return title;
    }
    // 在副本中完成整组校验，再一起写入。原方案及其迎峰设置均保留。
    const next=S.createBook();next.restore({active:choices.active,items:saved});
    if(!same)next.add(unique(baseName),options);
    const ref=next.active;
    next.add(unique(planName),options);
    choices.restore({active:next.active,items:next.list()});
    if(!same)plans.set(ref,duplicate(base));
    plans.set(next.active,duplicate(plan));compare.id=ref;
    if(conditions){
      if(!same)endurance.set(ref,duplicate(conditions));
      endurance.set(next.active,conditions);
    }
    linkPower();invalidateLong();refresh();
    return {title:choices.title,created:same?1:2};
  },
  reference(){return compare.id}
};
let powerLinked=false;
function linkPower(){powerLinked=true}
// 一份会话状态覆盖所有联动页。只在浏览器的当前标签页中比对改动，不写入本地缓存。
const study={name:'供需情景研究',version:'V1',purpose:'',notes:''};
function selection(){
  const items=book().list();
  // 兼容旧版单项参数文件。未填写线损值时，空栏所属年份不参与比较。
  for(const {settings:o} of items)if(o.loss0===''&&o.loss1==='')o.lossYear=null;
  return {active:book().active,items};
}
function stamp(){
  const ctx=get().packageContext(),snapshot=selection();
  return JSON.stringify([study,snapshot,risk.list(),risk.conditionsList(),cost,robust,repair,root.LabRoundRecords?.stamp()||0,compare.id,ctx.edition,ctx.revision,ctx.pending]);
}
let lastStamp=stamp(),receipt='',editing=false,watching=false;
let labEditing=false;
// 浏览器发起下载不代表文件已写入。只在本标签页保留最近一次待回读的文件名和摘要。
let awaiting=null;
function downloaded(name,sha256){
  awaiting={name,sha256};
  editing=false;lastStamp=stamp();receipt='研究包已生成，待回读核对';refresh();
}
function unverified(){return awaiting?{...awaiting}:null}
function migrated(){awaiting=null;receipt='已迁移，待复算和另存';refresh()}
function pendingLab(){return !!root.LabRoundRecords?.pending?.()}
function setLabEditing(value){labEditing=value;refresh()}
function dirty(){return editing||labEditing||pendingLab()||!!awaiting||stamp()!==lastStamp}
function label(){
  if(labEditing)return '工作台正在编辑，尚未保留';
  if(pendingLab())return '工作台改动尚未纳入研究包';
  if(editing||pendingTitle()||stamp()!==lastStamp)return '有未保存的更改';
  return receipt||'未修改';
}
function pendingTitle(){
  const field=root.document?.querySelector?.('[data-sc-title]');
  return !!field&&field.value!==book().title;
}
function guard(e){
  if(!dirty()&&!pendingTitle())return;
  e.preventDefault();e.returnValue='';
}
function refresh(){
  const changed=dirty()||pendingTitle();
  if(changed!==watching){
    if(changed)root.addEventListener?.('beforeunload',guard);
    else root.removeEventListener?.('beforeunload',guard);
    watching=changed;
  }
  for(const el of root.document?.querySelectorAll?.('[data-study-status]')||[]){
    el.textContent=label();
    el.classList?.toggle('sc-unsaved',changed);
  }
  root.LabStudyDock?.sync();
}
function saved(label){awaiting=null;editing=false;lastStamp=stamp();receipt=label;refresh()}
function capture(){
  const ctx=get().packageContext();
  if(ctx.pending)throw Error('有待核对的补录。请到“统一数据更新中心”应用或取消后再操作。');
  if(pendingTitle())throw Error('方案名称还未应用，请先点击“改名”或“复制为新方案”。');
  return installed();
}
// 恢复后先核对已切换的台账和方案，再用新数据重画表单。
function installed(){
  const ctx=get().packageContext();
  return {study:{...study},edition:ctx.edition,local:ctx.local.map(x=>x.fields.slice()),
    ...(ctx.deliveries?.length?{deliveries:ctx.deliveries.map(x=>x.fields.slice())}:{}),
    ...(ctx.forecasts?.length?{forecasts:ctx.forecasts}:{}),
    ...(ctx.observations.length?{observations:ctx.observations.map(x=>x.fields.slice())}:{}),
    ...(plans.size?{risks:risk.list()}:{}),
    ...(endurance.size?{endurance:risk.conditionsList()}:{}),
    ...(cost?{cost:risk.cost()}:{}),
    ...(robust?{robust:risk.robust()}:{}),
    ...(repair?{repair:risk.repair()}:{}),
    ...(root.LabRoundRecords?.has()?{lab:root.LabRoundRecords.snapshot()}:{}),
    book:selection(),reference:compare.id};
}
// 隆林记录覆盖多家企业的县域存量。旧研究包可复算，不能据此新增单项负荷。
const isAggregate=p=>p?.id==='gx-longlin';
function scopeIssue(items){
  return items?.some(x=>Array.isArray(x?.settings?.projectRevisions)&&x.settings.projectRevisions.some(isAggregate))
    ?'隆林县域合计涉及多家企业，不能作为单个项目修正。请按企业和装置核实后重新试算。':'';
}
// 参数文件与研究包均可能早于本版台账。按正式编号逐项交叉核对，不能依靠名称猜测。
async function importIssue(items){
  const known=scopeIssue(items);
  if(known)return known;
  const revisions=items.flatMap(x=>Array.isArray(x?.settings?.projectRevisions)?x.settings.projectRevisions:[]);
  if(!revisions.length)return '';
  try{
    const resp=await root.fetch('./data/tracking/projects.json',{cache:'no-store'});
    if(!resp.ok)throw Error();
    const projects=(await resp.json()).projects;
    const plans=root.ProjectCore.preset(get().current().source.project,'plan');
    for(const e of revisions){
      const p=projects.find(x=>x.id===e?.id);
      if(!p||p.region!==e.region||p.name!==e.name||!p.events.some(x=>x.id===e.event))
        return '项目、地区或进展与正式台账不一致，请核对对象和依据后再导入。';
      if((p.legacyId||'')!==e.legacy||e.legacy&&plans.filter(x=>x.id===e.legacy&&x.region===p.region&&x.name===p.name).length!==1)
        return '项目与公开计划编号不对应，请核实装置范围和预测已含量。';
    }
    return '';
  }catch{return '项目台账暂不可用，尚未核实项目与计划编号。请稍后重试。'}
}
function checkProjectScope(items){
  const issue=scopeIssue(items);
  if(issue)throw Error(issue);
}
function restore(session,items,draft){
  checkProjectScope(session.book?.items);
  if(session.risks)root.PeakRisk.validateBook(session.risks,session.book);
  if(session.endurance)root.Endurance.validateBook(session.endurance,session.risks);
  const savedCost=session.cost?duplicate(root.CostStudy.validate(session.cost)):null;
  const savedRobust=session.robust?duplicate(root.Robustness.validate(session.robust)):null;
  if(savedRobust&&!savedCost)throw Error('稳健性分析缺少计价假设');
  const savedRepair=session.repair?duplicate(root.Reinforcement.validate(session.repair)):null;
  if(savedRepair&&!savedRobust)throw Error('分省补强缺少稳健性设置');
  if(session.lab)root.LabRoundRecords.validate(session.lab);
  get().restoreSession(session,items);
  root.LabRoundRecords?.restore(session.lab,draft);labEditing=false;
  cost=savedCost;robust=savedRobust;repair=savedRepair;
  plans.clear();endurance.clear();
  for(const x of session.endurance||[])endurance.set(x.id,duplicate(x.params));
  for(const x of session.risks||[])plans.set(x.id,duplicate(x.plan));
  compare.id=session.reference;Object.assign(study,session.study);
  linkPower();invalidateLong();editing=false;
}
const workspace={study,importIssue,capture,installed,stamp,refresh,dirty,saved,downloaded,unverified,migrated,restore,setLabEditing,label};
// 数字框失焦前也保护尚未提交的编辑。按需挂载浏览器的离开提示。
const editSelector='[data-sc-field],[data-rfield],[data-msl],[data-limit],[data-sl]';
root.document?.addEventListener?.('input',e=>{
  const field=e.target;
  if(field?.matches?.(editSelector)&&['range','number'].includes(field.type))editing=true;
  if(editing||field?.matches?.('[data-sc-title],[data-study-meta]'))refresh();
});
for(const evt of ['change','click','focusout'])root.document?.addEventListener?.(evt,e=>{
  if(!e.target?.closest?.('#model-mount,#tool-work-body'))return;
  if(evt!=='click'&&e.target.matches?.(editSelector))editing=false;
  Promise.resolve().then(refresh);
},true);
function edition(r){
  const separate=provinces.filter(id=>r.areas[id].asOf!==r.common)
    .map(id=>names[id]+' '+r.areas[id].asOf);
  return [get().nameOf(r),'全国 '+r.areas.cn.asOf,'五省区共同期 '+r.common,...separate].join(' · ');
}
function compact(o,area){
  if(area==='cn'||area==='CN')return '全国增速调整 '+sign(o.cnShift,1)+' 个百分点　制冷 '+sign(o.summer,0)+' / 采暖 '+sign(o.winter,0)+' ℃·日　全国不计分省项目';
  return '分省增速调整 '+sign(o.shift,1)+' 个百分点　制冷 '+sign(o.summer,0)+' / 采暖 '+sign(o.winter,0)+' ℃·日　统一计划'+(o.includeProjects?'已计入':'未计入')+(o.projectRevisions?'　单项修正 '+o.projectRevisions.length+' 项':'');
}
function bar(k,area){
  const o=book().options;
  return '<div class="sc sc-ribbon" data-sc-scope>'+sel('active','研究方案',book().active,scenarios())+
    '<span>'+(k==='national'?'全国增速调整 '+sign(o.cnShift,1)+' 个百分点，独立于分省和项目试算':
      k==='risk'?'用电、气温与来水按当前研究方案计算。':k==='tracking'?'正式留档保留当前研究方案的全国及分省结果。':['monthly','projects','climate','tool'].includes(k)?esc(compact(o,area)):'此页使用相同资料版本，专题检验仍按原方法独立计算。')+'</span>'+
      '<span class="sc-study-status" data-study-status></span>'+link('load/scenarios','管理与对比 / 保存研究包')+message+'</div>';
}
function breakdown(p,o){
  const details='次年电量　原预测 '+fmt(p.original)+'　冷暖偏移 '+sign(p.ambient)+'　项目净修正 '+sign(p.project,4)+'　新增负荷 '+sign(p.added)+'　采用 '+fmt(p.future)+' 亿千瓦时';
  return '<div class="sc sc-readout">'+esc(details)+'<div>'+link('load/climate','调整冷暖条件')+'　'+
    (p.id==='cn'?'':link('load/projects','调整项目进度')+'　')+link('load/scenarios','查看全套结果')+'</div></div>';
}
function weatherFields(o){
  return controls(num('summer','6—9 月制冷度日增量',o.summer,-60,60)+num('winter','12—2 月采暖度日增量',o.winter,-60,60)+btn('temperate','清除偏移'))+
    note('在每个相关预测月增加或减少指定的 ℃·日，按各地敏感系数换算。1—2 月按合计值修正一次。已计入的项目用电单独核算，临时冷暖影响不进入中长期增长基数。');
}
function projectFields(o){
  return controls(toggle('includeProjects','将统一计划净修正计入预测',o.includeProjects)+
    num('util','达产利用水平（%）',o.util,0,100)+num('delay','未投产项目推迟（月）',o.delay,0,24));
}
function climate(r,o){
  return '<div class="sc" data-sc-scope>'+section('冷暖变化对次年电量的影响',weatherFields(o)+
    table(['范围','预测年','原预测','冷暖影响','项目净修正','采用电量'],['cn','sum',...provinces].map(id=>{
      const q=S.calculate(r,o,id,id==='cn'?undefined:r.common);
      return [title(id),year(q.asOf)+1,fmt(q.original),sign(q.ambient),sign(q.project,4),fmt(q.future)];
    }))+note('单位为亿千瓦时。全国单独测算，分省取五地共同期，未另计线损。下方最近一期增量分解使用实况，不受此处假设影响。')+
    controls(link('load/monthly','查看逐期电量')+link('load/projects','查看项目修正'))+message)+'</div>';
}
function projectTrace(r,o,id='sum'){
  const entries=(o.projectRevisions||[]).filter(e=>id==='sum'||id===e.region);
  const active=entries.filter(e=>root.ProjectRevisions.allowed(e,r.edition));
  const action=link('hotspot/assessment','项目复核与已采纳项');
  if(!entries.length)return '<div class="sc sc-readout">'+action+'　按项目比较上版和本次安排，核实后另存方案。</div>';
  const details=active.map(e=>{
    const q=S.calculate(r,o,e.region,id==='sum'?r.common:r.areas[e.region].asOf);
    const lines=root.ProjectRevisions.lines(e,o.includeProjects?q.plans:[]).filter(x=>x.month>q.asOf&&x.month<=q.rows.at(-1).ym);
    return '<div><a href="#hotspot/assessment/'+esc(e.id)+'/'+e.params.year+'">'+esc(e.name)+'</a>　'+e.params.year+'年　'+
      (lines.length?sign(F.sum(lines,x=>x.net),2)+' 万千瓦时':'不在预测期')+'　'+esc(e.reason)+'</div>';
  }).join('');
  return '<div class="sc sc-readout" data-project-trace>'+action+'　单项修正 '+active.length+' 项，已并入项目净修正。'+
    (entries.length>active.length?'已排除晚于当前资料版本的记录。':'')+details+'</div>';
}
function projects(r,o){
  const q=S.calculate(r,o,'sum',r.common,{preview:true}),y=year(r.common)+1;
  const row=fc=>{
    const m=fc.rows.filter(x=>year(x.ym)===y),amount=k=>F.sum(m,x=>x[k]);
    return [title(fc.id),fmt(amount('original')+amount('ambient')+amount('added')),fmt(amount('full'),4),fmt(amount('embedded'),4),
      sign(amount('available'),4),fmt(amount('original')+amount('ambient')+amount('added')+amount('available')),fmt(fc.future)];
  };
  const headings=['范围','调整前','项目电量','已包含','可净增','计入后','实际采用'];
  const plan=q.plans.map((z,i)=>[z.name,names[z.region],r.source.project.plan[i].start,z.start,z.use+'%',z.start<=r.common?'已到计划月，进度待核':'按计划试算']);
  return '<div class="sc" data-sc-scope>'+section(y+' 年项目净增量 · 亿千瓦时',
    controls(sel('method','分省预测方法',o.method,S.methods)+num('shift','分省增速调整（百分点）',o.shift,-10,10,.1)+btn('projectReset','重置项目参数'))+
    projectFields(o)+message+
    note('五省区共同期 '+r.common+'。调整前电量包含本方案的气温变化及新增负荷。'+(o.includeProjects?'已采用统一计划。':'统一计划仅作对照。单项修正按已采纳的方案计算。'))+
    table(headings,[...q.list.map(row),row(q)])+note('统一计划含广东 '+q.plans.length+' 个项目。“项目电量”和“已包含”为统一计划口径。“可净增”另含下列单项修正。同编号项目用新进度替换，避免重复计入。')+
    projectTrace(r,o)+
    table(['项目','省区','计划投产','方案投产','利用水平','处理方式'],plan)+
    fold('逐期核对',table(['统计期','原预测','冷暖偏移','新增负荷','项目电量','已包含','可净增','实际采用'],q.rows.map(z=>[F.label(z.ym),fmt(z.original),sign(z.ambient),fmt(z.added),fmt(z.full,4),fmt(z.embedded,4),sign(z.available,4),fmt(z.value)])))+
    controls(link('hotspot/projects','查看五省区项目进度')+link('load/monthly','核对五省区预测')+link('load/scenarios','对比研究情景')))+'</div>';
}
function annualFields(o){
  return controls(sel('path','中长期预设',o.path,S.paths)+toggle('anchor','按滚动预测衔接年度电量',o.anchor))+
    note('衔接时采用当年和次年滚动总量，剔除临时冷暖偏移，扣除模型已计入的算力、充电、电能替代和绿氢电量，再按原分段增速外推剩余电量。各地最高负荷分别计算。');
}
function supplyFields(o){
  return controls(sel('supply','迎峰地区',o.supply,names)+sel('hydroPreset','水情假设',o.hydroPreset,S.water)+
    num('gasFuelHours','供气折合小时',o.gasFuelHours,0,744,'any')+num('coalAvailablePct','煤电可用率（%）',o.coalAvailablePct,0,100,'any')+
    (o.festival?btn('unify','按各地春节分配 · 改为手动'):num('janShare','1 月占前两月（%）',o.janShare,35,65,.5)))+
    note('1—2 月项目按投产月份计入，额外净增量按天数分配，其余按比例拆分。月度电量不直接折算为顶峰功率，晚峰按基期负荷、趋势和夏季温度敏感性独立估算。');
}
function annualTable(r,o,b,focus){
  const q=S.regional(r,o,b,api());
  const list=q.comparison.map(x=>[x.year,fmt(x.area),fmt(x.five),sign(x.gap),...x.components.map(v=>sign(v))]);
  const years=year(r.common);
  return table(['年份','区域模型','分省合计','差额','传统用电','算力','充电','电能替代','绿氢'],list)+
    note('单位为亿千瓦时。差额为区域模型减分省合计，后五列分解差额。'+(o.anchor&&years<2035?
      '本次按五省区共同期 '+r.common+' 衔接至 '+(years+1)+' 年，之后按各模型假设外推。':'当前按中长期模型独立测算。')+
    (focus?'本表随当前地区参数更新，下方的原始预设对照独立保留。':''));
}
function diff(a,b){return sign(a-b)}
function compareView(r,o,b){
  const list=book().list(),other=list.find(x=>x.id===compare.id);
  const base=other?.settings||S.initial(),baseName=other?.title||'原始基准';
  const p=S.summary(r,o,b,api(),o.region,o.supply),q=S.summary(r,base,b,api(),o.region,o.supply);
  const y=year(p.forecast.asOf)+1,name=title(o.region),area=names[o.supply];
  const values=[
    [name+' '+y+' 年用电量',p.forecast.future,q.forecast.future,'亿千瓦时'],
    [name+' 临时冷暖影响',p.forecast.ambient,q.forecast.ambient,'亿千瓦时'],
    [name+' 项目净修正',p.forecast.project,q.forecast.project,'亿千瓦时',4],
    ['全国 '+(year(r.areas.cn.asOf)+1)+' 年用电量',S.calculate(r,o,'cn').future,S.calculate(r,base,'cn').future,'亿千瓦时'],
    ...p.mid.comparison.map((x,i)=>['五省区 '+x.year+' 年区域模型',x.area,q.mid.comparison[i].area,'亿千瓦时']),
    [area+' 12 个月待替代电量',F.sum(p.balance.fcRows,x=>x.energy.coal.pending),F.sum(q.balance.fcRows,x=>x.energy.coal.pending),'亿千瓦时'],
    [area+' '+p.balance.summerYear+' 年夏季晚峰余量',p.balance.effectiveBalanceGapWanKw,q.balance.effectiveBalanceGapWanKw,'万千瓦']];
  const reference=values.map(([label,x,v,unit,d=2])=>[label,fmt(x,d),fmt(v,d),sign(x-v,d),unit]);
  const single=p.balance.worst;
  const cards='<div class="sc-kpis">'+card(name+' · '+y+' 年',fmt(p.forecast.future),'亿千瓦时　较对照 '+diff(p.forecast.future,q.forecast.future))+
    card(area+' · 最多待替代电量',fmt(single.energy.coal.pending),single.energy.coal.pending>1e-8?'亿千瓦时　'+single.ym:'亿千瓦时　各月均无待替代量')+
    card(area+' · '+p.balance.summerYear+' 年晚峰',sign(p.balance.effectiveBalanceGapWanKw),'万千瓦　已扣除 5% 备用')+'</div>';
  const head=['指标',book().title,baseName,'差值','单位'];
  return {base,p,q,baseName,head,reference,values,cards,
    html:section('方案差异',controls(sel('reference','对照方案',compare.id,{0:'原始基准',...Object.fromEntries(list.filter(x=>x.id!==book().active).map(x=>[x.id,x.title]))})+
      sel('region','电量对比范围',o.region,S.regions)+btn('csv','导出方案对比'))+
      table(head,reference)+note('两套方案按同一资料期和地区对比，差值为当前方案减去对照。'+
        name+'电量截至 '+p.forecast.asOf+'，'+area+'迎峰校核覆盖 '+p.balance.fcRows[0].ym+' 至 '+p.balance.fcRows.at(-1).ym+'。'+
        (p.balance.cutoff!==r.common?'迎峰按该地最新月度资料测算，五省区合计和分省中长期衔接仍用共同期 '+r.common+'。':'')+
        '五省区合计未另计线损。此表沿用原迎峰模型，电源延期、需求响应及分月参数的差异请到 '+link('load/risk','五省区迎峰风险推演')+' 查看。待替代电量不能直接认定为实际缺电。'))};
}
function download(text,name,type='text/csv'){
  const url=URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'})),a=document.createElement('a');
  a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1600);
}
function exportRows(r,o,b){
  const x=compareView(r,o,b),rows=[['资料版本',edition(r)],['当前方案',book().title],['对照方案',x.baseName],
    ['共同口径',title(o.region),'电量资料截至',x.p.forecast.asOf,'迎峰地区',names[o.supply],'迎峰资料截至',x.p.balance.cutoff,'线损','未另计'],[],x.head,
    ...x.values.map(([label,v,old,unit])=>[label,v,old,v-old,unit]),[],
    ['参数','当前方案','对照方案']];
  const labels={festival:'按地区春节日历分配',loads:'按地区和年份设置的额外净增量',method:'分省方法',national:'全国方法',shift:'分省增速调整（百分点）',cnShift:'全国增速调整（百分点）',
    summer:'制冷度日增量',winter:'采暖度日增量',janShare:'前两月非项目电量中 1 月占比（%）',includeProjects:'计入项目净修正',util:'项目达产利用率（%）',
    delay:'推迟投产月数',hydroPreset:'水情',coalAvailablePct:'煤电可用率（%）',gasFuelHours:'月供气折合小时',coalFuelHours:'月供煤折合小时',
    eveningPvPct:'晚峰光伏系数（%）',windPeakPct:'风电系数（%）',netImportAdjPct:'受送电调整（%）',path:'中长期路径',anchor:'采用滚动衔接',regional:'中长期分区手动参数'};
  function param(config,k){
    const v=k==='festival'?!!config.festival:config[k];
    if(typeof v==='boolean')return v?'是':'否';
    return k==='regional'||k==='loads'?JSON.stringify(v||{}):k==='hydroPreset'?S.water[v]:k==='path'?S.paths[v]:
      k==='national'&&v==='normal'?'前期与预测期气温修正':k==='method'||k==='national'?S.methods[v]:v??'未设限';
  }
  for(const [k,v] of Object.entries(labels))rows.push([v,param(o,k),param(x.base,k)]);
  for(const [t,z] of [[book().title,x.p],[x.baseName,x.q]]){
    rows.push([],['方案',t,'截至',z.forecast.asOf],['预测期','原预测','冷暖偏移','项目净修正','新增负荷','采用电量（亿千瓦时）']);
    for(const v of z.forecast.rows)rows.push([F.label(v.ym),v.original,v.ambient,v.project,v.added,v.value]);
    const settings=z===x.p?o:x.base;
    if(settings.projectRevisions){
      rows.push([],['项目','年度','披露日','原文','核对口径','上版起始日','本次起始日','复核依据']);
      for(const e of root.ProjectRevisions.active(r,settings))rows.push([e.name,e.params.year,e.published,e.url,
        root.ProjectRevisions.bases[e.coverage],e.params.oldStart||'未列',e.params.newStart,e.reason]);
    }
    rows.push([],['中长期电量（亿千瓦时）','区域模型','分省合计','差额','传统用电','算力','充电','电能替代','绿氢']);
    for(const v of z.mid.comparison)rows.push([v.year,v.area,v.five,v.gap,...v.components]);
    rows.push([],['迎峰月份','用电量（亿千瓦时）','非火电及净受入','气电','煤电','待替代','待消纳','基数口径']);
    for(const v of z.balance.fcRows)rows.push([v.ym,v.forecastYiKwh,v.energy.other,v.energy.gas.supplied,v.energy.coal.supplied,v.energy.coal.pending,v.energy.excess,v.baseTag]);
    rows.push(['夏季晚峰年份','有效供应（万千瓦）','负荷','备用','晚峰余量'],[z.balance.summerYear,z.balance.totalEffectiveSupplyWanKw,z.balance.projPeakLoadWanKw,z.balance.reserveReqWanKw,z.balance.effectiveBalanceGapWanKw]);
  }
  rows.push([],['研究试算，不能直接认定为实际缺电。中长期衔接剔除临时气温偏移。']);
  return R.encode(rows.map(line=>line.map(v=>typeof v==='string'&&/^\s*[=+@-]/.test(v)?"'"+v:v)));
}
function setReference(){
  if(compare.id===book().active||!book().list().some(x=>x.id===compare.id))compare.id=0;
}
// 组合台只读取最近一次运行的中长期结果。切换方案或资料后移除旧结果，保留其他工具的计算。
function invalidateLong(){
  const bus=root.LabToolBus;
  if(bus?.get('midlongForecast')?.managed)bus.forget?.('midlongForecast');
}
// 输入数字后直接点下一个控件时，先提交参数，再等本次点击结束才替换页面。
function numericUpdate(host,draw){
  let target=null;
  host.addEventListener('pointerdown',e=>{
    if(document.activeElement?.type!=='number'||document.activeElement===e.target)return;
    target=e.target.closest('input,select,button,label,a');
    setTimeout(()=>{target=null},0);
  },true);
  return ()=>{
    if(!target)return draw();
    const next=target;
    target=null;
    const finish=()=>{
      if(!host.isConnected)return;
      const control=next.matches('label')?next.control:next;
      if(control?.matches('select,input[type=file]')&&control===document.activeElement){
        control.addEventListener('blur',()=>{if(host.isConnected)draw()},{once:true});
        return;
      }
      const selector=control?.matches('input[type=number],input[type=text]')&&
        ['data-sc-field','data-rfield','data-sc-title'].find(key=>control.hasAttribute(key));
      const parent=host.parentNode;
      draw();
      if(selector)parent.querySelector('['+selector+'="'+control.getAttribute(selector)+'"]')?.focus({preventScroll:true});
    };
    const release=()=>{
      document.removeEventListener('pointerup',release,true);
      document.removeEventListener('pointercancel',release,true);
      setTimeout(finish,0);
    };
    document.addEventListener('pointerup',release,true);
    document.addEventListener('pointercancel',release,true);
  };
}
function bind(host,redraw,b){
  const choice=book(),o=choice.options;
  refresh();
  function warn(msg){const dest=host.querySelector('[data-sc-message]');if(dest)dest.textContent=msg}
  // 替换有焦点的数字框时，浏览器可能再次提交同一次编辑。
  let rendering=false;
  function update(){
    rendering=true;
    try{setReference();redraw()}finally{rendering=false}
  }
  const afterNumber=numericUpdate(host,update);
  host.addEventListener('change',async e=>{
    const input=e.target,k=input.dataset?.scField;
    if(!k||rendering||!host.isConnected)return;
    const old=JSON.parse(JSON.stringify(o));
    try{
      if(k==='config'){
        const file=input.files?.[0];if(!file)return;
        if(file.size>5000000)throw Error('参数文件过大，请选择当前平台导出的 JSON');
        const txt=await file.text();
        if(!host.isConnected)return;
        const record=JSON.parse(txt.replace(/^\uFEFF/,''));
        const conflict=await importIssue([record]);
        if(!host.isConnected)return;
        if(conflict)throw Error(conflict);
        if(record.version!==edition(get().current())&&!root.confirm('资料版本不同。是否只导入参数，使用当前资料重算？')){input.value='';return}
        if(Object.hasOwn(record,'endurance')){
          if(!record.peakRisk)throw Error('连续保供参数缺少对应迎峰方案');
          root.Endurance.validate(record.endurance);
        }
        if(Object.hasOwn(record,'peakRisk')){
          root.PeakRisk.validate(record.peakRisk);
          const peakData=await root.PeakRisk.load();
          if(!host.isConnected)return;
          root.PeakRisk.run(get().current(),S.validate(record.settings),b,api(),peakData,record.peakRisk);
        }
        choice.import(txt,v=>S.summary(get().current(),v,b,api(),v.region,v.supply));
        if(record.peakRisk)risk.set(record.peakRisk);
        if(record.endurance)risk.saveConditions(record.endurance);linkPower();
      }else if(k==='active'){choice.select(Number(input.value));linkPower()}
      else if(k==='reference')compare.id=Number(input.value);
      else if(k==='path'){
        if(!setPath(input.value)){input.value=o.path;return}
      }else{
        if(input.type==='number'&&(!input.value||!input.validity.valid))throw Error('数值或步长无效。范围 '+input.min+' 至 '+input.max+'，已保留上次设置。');
        const v=input.type==='number'?input.valueAsNumber:input.type==='checkbox'?input.checked:input.value;
        if(!Object.hasOwn(o,k))return;
        S.validate({...o,[k]:v});o[k]=v;
        if(k==='region'&&v!=='sum')o.supply=v;
        linkPower();
      }
      if(![...S.supplyKeys,'reference','janShare','supply'].includes(k))invalidateLong();
      if(input.type==='number')afterNumber();else update();
    }catch(err){Object.assign(o,old);if(input.type==='file')input.value='';else if(input.type==='checkbox')input.checked=o[k];else input.value=o[k]??'';warn(err.message)}
  });
  host.addEventListener('click',e=>{
    const a=e.target.closest?.('[data-sc-action]')?.dataset.scAction;
    if(!a)return;
    const input=host.querySelector('[data-sc-title]');
    try{
      if(a==='rename')choice.rename(input.value);
      if(a==='copy'){
        const current=choice.title,plan=risk.get(),conditions=risk.conditions();
        const name=input.value.trim();
        choice.add(name&&name!==current?name:current.slice(0,19)+' 副本 '+nextName());
        if(plan)risk.set(plan);
        if(conditions)risk.saveConditions(conditions);
        compare.id=choice.list().find(v=>v.title===current).id;
      }
      if(a==='new')choice.add(input.value.trim()&&input.value.trim()!==choice.title?input.value.trim():'方案 '+nextName(),S.initial());
      if(a==='delete'){
        if(!root.confirm('移除本次会话中的“'+choice.title+'”？'))return;
        const id=choice.active;choice.remove();plans.delete(id);endurance.delete(id);
      }
      if(a==='reset'){
        if(!root.confirm('恢复“'+choice.title+'”的全部默认假设？其他方案与资料版本保持不变。'))return;
        plans.delete(choice.active);endurance.delete(choice.active);choice.reset();
      }
      if(a==='unify'){delete o.festival;linkPower()}
      if(a==='temperate')Object.assign(o,{summer:0,winter:0});
      if(a==='projectReset'){
        if(o.projectRevisions&&!root.confirm('将重置本方案的统一计划和单项修正，其他方案保留。'))return;
        delete o.projectRevisions;Object.assign(o,{delay:0,util:70,includeProjects:false});
      }
      if(a==='json'){
        const record=JSON.parse(choice.config(edition(get().current())));
        if(risk.get())record.peakRisk=risk.get();
        if(risk.conditions())record.endurance=risk.conditions();
        return download(JSON.stringify(record,null,2),'研究方案参数.json','application/json');
      }
      if(a==='csv')return download(exportRows(get().current(),o,b),'研究情景对比.csv');
      if(a==='linked')powerLinked=true;
      if(a==='independent')powerLinked=false;
      if(a==='dropRegion')delete o.regional[host.dataset.scRegion];
      if(!['linked','independent'].includes(a))invalidateLong();
      update();
    }catch(err){warn(err.message)}
  });
}
let sequence=1;
function nextName(){
  do{sequence++}while(book().list().some(x=>x.title.endsWith(' '+sequence)));
  return sequence;
}
async function mount(host){
  host.innerHTML='<p class="b1-loading">正在对齐月度资料和年度参数…</p>';
  try{
    const [,b]=await Promise.all([get().initialise(),api().loadBenchmarks()]);
    if(!host.isConnected)return;
    linkPower();
    function draw(){
      if(!host.isConnected)return;
      setReference();
      const r=get().current(),o=book().options,x=compareView(r,o,b);
      const summary='调整分省、全国或气象假设后，本页与各联动页同步重算。';
      host.innerHTML='<div class="sc sc-hub"><div data-study-dock></div><div class="sc-manage">'+
        controls(sel('active','研究方案',book().active,scenarios())+
          '<label>方案名称<input type="text" maxlength="30" data-sc-title value="'+esc(book().title)+'"></label>'+
          btn('rename','改名')+btn('copy','复制为新方案',true)+btn('new','新建')+
          btn('reset','恢复默认')+(book().list().length>1?btn('delete','删除本方案'):''))+
        '<div class="sc-caption">'+esc(edition(r))+'　'+link('load/updates','核对资料')+'　'+link('load/tracking','留档与实绩核对')+'　'+link('load/tracking/balance','供需实绩回测')+'　'+btn('json','导出参数')+
        '<label class="sc-file">导入参数<input type="file" data-sc-field="config" accept=".json,application/json"></label></div>'+
        note('单独导出含当前方案的迎峰校准资料和来源。保留全部方案、对照关系和已应用的本地补录，请使用上方的“保存研究包”。')+message+'</div>'+
        x.cards+projectTrace(r,o)+x.html+'<div class="sc-grid">'+
        section('用电趋势',controls(sel('method','分省预测',o.method,S.methods)+num('shift','分省调整（百分点）',o.shift,-10,10,.1)+
          sel('national','全国预测',o.national,{...S.methods,normal:'前期与预测期气温修正'})+num('cnShift','全国调整（百分点）',o.cnShift,-10,10,.1))+
          note(summary+' 全国与分省的增速分别调整。可在各地月度预测页设置算力、充换电和工业电气化净增量。')+controls(link('load/monthly','五省区月度预测')+link('load/national','全国预测')))+
        section('气温假设',weatherFields(o)+link('load/climate','查看各省影响'))+
        section('产业项目',projectFields(o)+note('统一调整广东四个公开计划。单项修正以项目编号与年度核对，在项目复核页单独调整。')+link('load/projects','核对项目电量'))+
        section('迎峰电量与电力',supplyFields(o)+link('load/risk','五省区迎峰风险推演')+'　'+link('load/risk/exchange','跨省送受电与互济')+'　'+link('load/risk/relief','跨省保供方案比较')+'　'+link('load/risk/endurance','连续多日保供评估')+'　'+link('load/risk/cost','保供成本与优选')+'　'+link('load/risk/robust','保供方案稳健性')+'　'+link('load/risk/repair','分省缺口与补强')+'　'+link('load/lab/30','核对资源兑现与准备时间')+'　'+link('load/tracking/execution','送受电执行复盘')+'　'+link('load/risk/calibration','数据校准')+'　'+link('tools/security','核对原迎峰平衡')+
          (risk.get()?note('本方案另存 '+risk.get().projects.length+' 个增量电源、'+risk.get().responses.length+' 组响应及 '+risk.get().overrides.length+' 个月度参数，另有 '+(risk.get().calibration?.length||0)+' 条校准资料、'+(risk.get().exchange?.length||0)+' 条送受电计划、'+(risk.get().relief?.length||0)+' 个月广东专项保供措施。'+(risk.conditions()?'已保存 '+risk.conditions().ym+' 连续 '+risk.conditions().days+' 天保供条件。':'')+(cost?(risk.conditions()?(robust?(repair?'保存研究包时一并核对保供成本、稳健性和分省补强。':'保存研究包时一并核对保供成本和稳健性。'):'保存研究包时一并核对保供成本。'):'已保存计价假设，当前方案缺少连续条件。'):'')+'原迎峰平衡与扩展推演分别列示。'):'') )+'</div>'+
        section('中长期需求对账',annualFields(o)+annualTable(r,o,b,false)+controls(link('tools/midlong-forecast/CSG','调整中长期参数')+link('tools/forecast','查看月度平衡')))+
        fold('查看供需逐月对比 · '+names[o.supply]+'（亿千瓦时）',table(['月份','当前用电','对照用电','当前待替代','对照待替代','待替代量变化'],x.p.balance.fcRows.map((v,i)=>{
          const ref=x.q.balance.fcRows[i];
          return [v.ym,fmt(v.forecastYiKwh),fmt(ref.forecastYiKwh),fmt(v.energy.coal.pending),fmt(ref.energy.coal.pending),diff(v.energy.coal.pending,ref.energy.coal.pending)];
        })))+'</div>';
      bind(host.querySelector('.sc-hub'),draw,b);
      root.LabStudyDock.mount(host.querySelector('[data-study-dock]'),workspace,b,draw);
    }
    draw();
  }catch(err){host.innerHTML='<p role="alert">'+esc(err.message)+'</p>'}
}
// 以同一组供给条件复核情景管理页、月度情景预测页、迎峰页。
function setPower(state){
  const o=book().options;
  if(!powerLinked||!names[state.regionId]||state.customMemory){delete state.linked;return}
  o.supply=state.regionId;
  Object.assign(state,S.supplyState(get().current(),o,state.regionId));
}
function keepPower(state){
  if(state.linked)for(const k of S.supplyKeys)book().options[k]=state[k];
}
function powerPanel(state){
  const linked=state.linked,o=book().options;
  const line=linked?('已采用 '+names[state.regionId]+' 截至 '+linked.asOf+' 的滚动电量。前两月扣除项目及额外净增量后按 '+linked.janShare+'% 和 '+fmt(100-linked.janShare,1)+'% 分配。月度电量已计入情景调整，不叠加极值修正。'+
    '晚峰负荷仍按基期峰值、趋势和夏季制冷度日变化单独推算，未将项目电量直接换算成负荷。'+linked.missing.join('。')):
    '当前为独立试算。极值参数及单独导入的本地月表不回写到研究方案。仅全国和南方五省区可联动。';
  return '<div class="sc" data-sc-power>'+bar('tool',state.regionId)+controls(
    btn('linked','采用研究情景',!!linked)+btn('independent','独立试算',!linked)+
    (linked?o.festival?btn('unify','改用统一手动占比'):num('janShare','1 月占比（%）',o.janShare,35,65,.5):sel('supply','联动地区',o.supply,names)))+
    note(esc(line))+'</div>';
}
function afterPower(wrap,state,onChange){
  const parent=wrap.querySelector('[data-sc-power]');
  if(!parent)return;
  bind(parent,onChange);
  if(state.linked){
    for(const el of wrap.querySelectorAll('[data-rp],[data-cihi],[data-sl="growthPct"],[data-sl="manualDeltaT"]')){
      el.disabled=true;
      const box=el.closest('.s2-slider')||el.closest('label');
      if(box)box.hidden=true;
    }
    const file=wrap.querySelector('[data-b6-file]')?.closest('details');if(file)file.hidden=true;
  }
}
function prepareLong(state,reg){
  if(!S.midIds[reg.id]){delete state.bridge;return}
  Object.assign(state,S.mediumState(get().current(),book().options,reg,api()));
}
function longChange(state,reg){
  if(!S.midIds[reg.id])return;
  S.changeMedium(book().options,reg,state,api());
  return true;
}
function setPath(value){
  const o=book().options;
  if(o.path===value)return true;
  if(Object.keys(o.regional).length&&!root.confirm('切换中长期预设将重置本方案的分区手动参数。是否继续？'))return false;
  o.path=value;o.regional={};return true;
}
function longPanel(b,reg,state){
  const o=book().options,r=get().current();
  if(!S.midIds[reg.id])return '<div class="sc">'+note('当前地区保留独立推演，不参加全国与南方五省区情景联动。')+'</div>';
  const a=state.bridge;
  const text=a?'已按 '+a.asOf+' 资料衔接，'+(a.year+1)+' 年采用 '+fmt(a.future)+' 亿千瓦时。已扣除临时冷暖偏移，不重复追加四类用电。':
    (o.anchor?'已超出 2035 年衔接范围，当前显示独立模型。':'未采用滚动电量，当前按 2025 年基期独立外推。');
  return '<div class="sc" data-sc-long data-sc-region="'+reg.id+'">'+bar('tool',reg.id)+
    section('当前方案 · 中长期电量',controls(toggle('anchor','按滚动预测衔接年度电量',o.anchor)+
      (o.regional[reg.id]?btn('dropRegion','恢复本地区预设'):'')+link('load/monthly','查看月度预测'))+
      note(text+' 手动修改当前地区参数后，工作台与本方案同步。切换中长期预设将同时切换全国、区域和五省区的路径。')+
      (reg.id==='CN'?'':annualTable(r,o,b,true)))+'</div>';
}
function exportMeta(used,area){
  const o=book().options;
  return used?[book().title,edition(get().current()),compact(o,area),o.festival?(names[area]?S.calculate(get().current(),o,area).list[0].janShare:'分地区春节估算'):o.janShare]:['独立试算','','',''];
}
function security(host){
  if(root.location.hash==='#tools/security/gd-gas')return root.LabGdFuel.render(host,'security');
  host.insertAdjacentHTML('beforebegin','<div class="gdf-enter">'+link('load/risk','五省区迎峰风险推演 · 核对电源延期与需求响应')+'　'+
    link('tools/security/gd-gas','广东专题 · 测算限气和增购对午后及晚峰的影响')+'</div>');
  root.LabBatch6Forecast.renderPeakSecurityCheck(host);
}
function forkProject(settings){
  checkProjectScope([{settings}]);
  const reg=get().current(),choice=book(),from=choice.active;
  if(get().packageContext().pending||reg.edition!=='latest')throw Error('请先核对补录并使用最新资料。');
  S.validate(settings);
  const common=S.calculate(reg,settings,'sum');
  S.monthly(common,settings);
  for(const id of provinces)S.monthly(S.calculate(reg,settings,id),settings);
  const prior=risk.get(),conditions=risk.conditions();
  choice.add('项目复核 '+nextName(),settings);
  if(prior)risk.set(prior);
  if(conditions)risk.saveConditions(conditions);
  compare.id=from;linkPower();invalidateLong();refresh();
}
root.LabScenarioUI={mount,risk,isAggregate,forkProject,projectTrace,security,dirty,refresh,workspace,bar,bind,climate,projects,breakdown,linkPower,numericUpdate,invalidateLong,ready:()=>get().initialise(),
  isLinked:()=>powerLinked,settings:()=>book().options,setPower,keepPower,powerPanel,afterPower,
  prepareLong,longChange,setPath,longPanel,exportMeta};
})(globalThis);
