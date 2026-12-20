/* 仅在当前项目的弹窗中试算。无保存、上传、预测采纳或外部模型调用。 */
(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=x=>Number(x).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const signed=x=>(x>0.005?'+':'')+fmt(Math.abs(x)<.005?0:x);
const years=[['2027','near'],['2030','mid'],['2035','far']];
const get=async file=>{
  const r=await fetch('./data/'+file+'.json',{cache:'no-cache'});
  if(!r.ok)throw Error('资料不可用');
  return r.json();
};
function input(key,label,type='number',value='',extra=''){
  return '<label>'+label+'<input type="'+type+'" name="'+key+'" value="'+esc(value)+'" '+
    (type==='number'?'step="any" min="0" ':'')+extra+'></label>';
}
function options(mode){
  return [['launch','投产或扩建'],['outage','检修与复产'],['exit','关停或退出']].map(([v,t])=>
    '<option value="'+v+'"'+(v===mode?' selected':'')+'>'+t+'</option>').join('');
}
function planSection(p,record){
  if(!record)return '<p>该项目的分年复核资料暂缺。'+esc(p.planning)+'</p>';
  const events=p.events.filter(e=>record.basis.includes(e.id));
  return '<p class="tw-tag">'+esc(record.place)+'　·　'+esc(record.area)+'</p><dl>'+
    years.map(([year,key])=>'<dt>'+year+'</dt><dd>'+esc(record[key])+'</dd>').join('')+
    '</dl><details><summary>查看复核依据（'+events.length+'）</summary>'+
    events.map(e=>'<p>'+esc(e.published)+' 披露 · '+esc(e.summary)+'</p>').join('')+'</details>';
}
function resultHtml(r,launch){
  const line=(k,n)=>'<div><small>'+k+'</small><strong>'+n+'</strong></div>';
  const supply=r.peak?'指定峰日网供同时负荷由 '+fmt(r.peak.old)+' MW 变为 '+fmt(r.peak.new)+' MW，变化 '+signed(r.peak.delta)+' MW。':
    '网供同时负荷待核。'+(launch?'需另填指定峰日、稳定峰时负荷、网供占比和同时率。':'平均停运负荷不能代表系统高峰时的负荷变化。');
  return '<div class="tw-totals">'+line('全年变化',signed(r.delta))+line('6—8月变化',signed(r.summer))+'</div>'+
    '<p>单位为万千瓦时，差额和合计按未取整的原值计算。'+(launch?'表内为两版的项目用电量。':'表内减量为负值，较原安排少停产时差额为正。')+'</p>'+
    '<p class="tw-power">'+supply+'</p><table aria-label="单项目分月用电量试算">'+
    '<thead><tr><th>月份</th><th>上版</th><th>本次</th><th>变化</th></tr></thead><tbody>'+
    r.months.map(m=>'<tr><td>'+esc(m.month.slice(5))+'月</td><td>'+fmt(m.old)+'</td><td>'+fmt(m.new)+'</td><td>'+signed(m.delta)+'</td></tr>').join('')+
    '</tbody><tfoot><tr><th>全年</th><th>'+fmt(r.old)+'</th><th>'+fmt(r.new)+'</th><th>'+signed(r.delta)+'</th></tr></tfoot></table>';
}
function studyText(p,record,asOf,form,result){
  const material=['请协助复核'+p.name+'对用电预测和滚动规划的影响。资料截止日为 '+asOf+'。',
    '按公开事实、试算假设、待核信息分列。核查重复报道、原预测已含量、分期或旧线置换，区分投产时间变化与长期规模变化。逐条标注参考原文。缺少供区、曲线或供电能力时，请列出待补资料。',
    '','一、公开记录',p.scope];
  for(const e of p.events){
    material.push([e.published+' 披露',e.date?'发生期 '+e.date:'',e.planned?'计划期 '+e.planned:'',e.summary].filter(Boolean).join('　'));
    for(const s of e.sources)material.push(s.title+'　'+s.url);
  }
  material.push('','二、单项目试算假设（未经采纳）');
  if(result){
    if(!form.elements.oldStart.value)material.push('上版起始日未填，试算按零对照。原预测已含量仍需复核。');
    for(const field of form.querySelectorAll('input,select')){
      const v=field.tagName==='SELECT'?field.selectedOptions[0].textContent:field.value;
      if(v)material.push(field.parentNode.firstChild.textContent+'　'+v);
    }
    material.push('单位为万千瓦时，检修、退出按相对正常运行的减量计。','月份　上版　本次　变化');
    for(const m of result.months)material.push([m.month,fmt(m.old),fmt(m.new),signed(m.delta)].join('　'));
    material.push('全年变化 '+signed(result.delta)+'，6—8月变化 '+signed(result.summer)+'。');
    material.push(result.peak?'指定峰日网供同时负荷变化 '+signed(result.peak.delta)+' MW。':'网供同时负荷待核。');
  }else material.push('参数不全，电量和网供同时负荷待核。');
  material.push('','三、规划复核',p.forecast,p.planning,p.next);
  if(record)material.push(record.place+'　'+record.area,...years.map(([year,key])=>year+'年　'+record[key]));
  return material.join('\n');
}
let draft=null;
function publishedEvents(p,asOf){
  // 两个试算入口都从正式台账读取。披露日期相同时，优先采用台账中较后的进展。
  return [...p.events].reverse().filter(t=>t.published&&t.published<=asOf&&(!t.date||t.date<=asOf))
    .map(t=>({...t,sources:t.sources.filter(s=>s.published&&s.published<=asOf&&s.url)}))
    .filter(t=>t.sources.length).sort((a,b)=>b.published.localeCompare(a.published));
}
async function open(host,p,asOf,onReview){
  p={...p,events:publishedEvents(p,asOf)};
  const box=document.createElement('dialog');
  box.className='tw-panel';
  box.setAttribute('aria-label','单项目分月试算与规划复核');
  box.innerHTML='<header><div><span>动态跟踪　/　分月试算与规划复核</span><h3>'+esc(p.name)+'</h3></div>'+
    '<button type="button" data-tw-close autofocus>关闭</button></header><div class="tw-body">正在核对项目与计划…</div>';
  host.append(box);
  box.querySelector('[data-tw-close]').onclick=()=>box.close();
  box.addEventListener('close',()=>box.remove(),{once:true});
  box.showModal();
  const [planning,study]=await Promise.all([get('tracking/planning').catch(()=>null),p.legacyId?get('forecast/project-study').catch(()=>null):null]);
  if(!box.isConnected)return;
  const record=planning?.version===1&&planning.asOf<=asOf&&Array.isArray(planning.items)?
    planning.items.find(a=>a.id===p.id&&Array.isArray(a.basis)&&a.basis.every(id=>p.events.some(e=>e.id===id))):null;
  const preset=study?.plan?.find(x=>x.id===p.legacyId&&p.events.some(e=>e.planned===x.start));
  const initial=preset?'launch':p.events.some(e=>/检修|复产/.test(e.type))?'outage':
    p.events.some(e=>/关停|拆除|退出|退役/.test(e.type))?'exit':'launch';
  const body=box.querySelector('.tw-body');
  body.innerHTML='<div class="tw-split"><section><h4>单项目情景</h4>'+
    '<p>台账资料截至 '+esc(asOf)+'。点击“带入预测复核”才会暂存本次试算，直接关闭即清空。</p>'+
    '<form autocomplete="off"><div class="tw-fields"><label>项目变化<select name="mode">'+options(initial)+'</select></label>'+
    input('year','试算年份','number',preset?.start.slice(0,4)||String(+asOf.slice(0,4)+1),'max="2100"')+
    '</div><div data-tw-fields></div></form>'+
    '<h4>分年规划复核</h4>'+planSection(p,record)+'</section>'+
    '<section><h4>与上版相比</h4><div data-tw-result aria-live="polite"></div></section></div>'+
    '<div class="tw-brief"><button type="button" class="tp-study" data-tw-next disabled>带入预测复核 →</button>'+
    '<button type="button" data-tw-brief>整理 AI 复核材料</button>'+
    '<span data-tw-status>本地试算，尚未调整方案。</span>'+
    '<textarea hidden aria-label="AI 复核材料" rows="9" readonly></textarea></div>';
  const form=body.querySelector('form'),fields=form.querySelector('[data-tw-fields]'),mode=form.elements.mode;
  const output=body.querySelector('[data-tw-result]'),brief=body.querySelector('textarea');
  let result=null,paramsForReview=null;
  const next=body.querySelector('[data-tw-next]');
  next.onclick=()=>{
    if(!paramsForReview)return;
    try{
      const newDraft=root.ProjectRevisions.record(p,asOf,paramsForReview);
      if(draft&&draft.id!==p.id&&!root.confirm('将替换上一条待复核试算，已保存的方案不受影响。'))return;
      draft=newDraft;
      box.close();
      if(onReview)onReview();
      else root.location.hash='hotspot/assessment/'+encodeURIComponent(p.id);
    }catch(e){body.querySelector('[data-tw-status]').textContent=e.message}
  };
  function draw(){
    const launch=mode.value==='launch',outage=mode.value==='outage',base=launch&&preset;
    const pct='max="100"';
    fields.innerHTML='<p class="tw-note">'+(base?'公开审查列出年用电上限和计划月（'+esc(preset.start)+'）。具体投产日、利用水平和爬坡期需另行核实。':
      launch?'按年用电基准、利用水平和各月运行天数计算，投产月起线性爬坡。':
      '按停产前后负荷差与各月停运天数计算。'+(outage?'恢复日按恢复正常生产计算。':'仅计算所选退出装置。'))+'</p>'+
      '<div class="tw-fields">'+input('oldStart','上版起始日','date')+input('newStart','本次起始日','date')+
      (outage?input('oldEnd','上版恢复日','date')+input('newEnd','本次恢复日','date'):'')+
      (launch?input('annual','年用电基准（万千瓦时）','number',base?preset.cap:'')+
        input('utilization','稳定利用水平（%）','number','',pct)+input('ramp','线性爬坡（月）','number','','max="120"'):
        input('runningMW','运行平均负荷（MW）')+input('residualMW','停运保留负荷（MW）'))+
      '</div><p>上版未计入该事件时，留空上版日期。需另核实模型趋势是否已包含相应用电。</p>'+
      (launch?'<details><summary>指定峰日网供同时负荷（可选）</summary><div class="tw-fields">'+input('peakDate','指定峰日','date')+
        input('peakMW','稳定峰时负荷（MW）')+input('gridPct','网供占比（%）','number','',pct)+input('simultaneousPct','同时率（%）','number','',pct)+
        '</div><p>按峰时负荷、当月爬坡比例、网供占比和同时率相乘，假设峰时特性不变。</p></details>':'');
  }
  function update(){
    result=null;paramsForReview=null;next.disabled=true;brief.value='';brief.hidden=true;
    const params={};
    for(const field of form.querySelectorAll('input,select')){
      params[field.name]=field.type==='number'?(field.value===''?null:field.valueAsNumber):field.value;
    }
    try{
      if(!params.newStart)throw Error('请填写本次起始日。');
      if(params.mode==='outage'&&!params.oldStart&&params.oldEnd)throw Error('请补充上版检修起始日，或同时清空上版两个日期。');
      if(params.mode==='launch'){
        const n=params.ramp;
        if(!Number.isInteger(n)||n<1||n>120)throw Error('请填写1至120个月的整数爬坡期。');
        params.ramp=Array.from({length:n},(_,i)=>100*(i+1)/n);
      }
      result=root.LabTrackingImpact.calculate(params);
      paramsForReview=params;next.disabled=false;
      output.innerHTML=resultHtml(result,params.mode==='launch');
    }catch(error){
      output.innerHTML='<div class="tw-empty"><strong>电量待核</strong><p>'+esc(error.message)+'</p><p>'+esc(p.next)+'</p></div>';
    }
  }
  form.addEventListener('submit',e=>e.preventDefault());
  form.addEventListener('input',e=>{if(e.target===mode)draw();update()});
  body.querySelector('[data-tw-brief]').onclick=()=>{
    brief.value=studyText(p,record,asOf,form,result);
    brief.hidden=false;brief.focus();brief.select();
    brief.scrollIntoView({block:'nearest'});
  };
  const previous=onReview&&draft?.id===p.id?draft.params:null;
  if(previous)mode.value=previous.mode;
  draw();
  if(previous)for(const field of form.querySelectorAll('input')){
    field.value=field.name==='ramp'?previous.ramp.length:previous[field.name]??'';
  }
  update();
}
root.LabTrackingWorksheet={open,publishedEvents,get:()=>draft,clear:()=>{draft=null}};
})(window);
