/* 统计资料沿用站内索引和原表，筛选词、原文、单位与资料期同步呈现。 */
(function(root){
'use strict';
const ui=root.LabStudio;
if(!ui)return;
const {$,$$,esc,num,sign,link,icon,saveButton,show,quiet}=ui;
const groups=[
 ['用电与负荷',['国内分省用电','全球各国用电','负荷曲线','数据中心负荷','降温采暖负荷','新动能用电']],
 ['能源与气象',['分省发电','燃料与价格','全球各国能源','各国电气化率','气象与度日数']],
 ['研究与口径',['研究数值','技术经济参数','统计口径说明','电力看经济']],
 ['知识速查',['知识专栏·名词口径','知识专栏·核心机制','知识专栏·经验速查表']],
 ['规划与跟踪',['国内五年规划台账','国外能源战略规划','热点专题','月度简报','短期迎峰保供专报','每周参阅周报']],
 ['出处与发布',['一手数据源官网','权威数据发布日历','学术文献跟踪','各方观点']]
];
function guide(box,rows){
 const buttons=$$('button',box);
 const others=new Set(buttons.slice(1)),first=buttons[0];
 const wrap=box.closest('.dh-search'),input=$('#dh-q',wrap);
 const title=$('label',wrap);
 if(!first||!input||!title)return;
 const head=document.createElement('div');
 head.className='lx-heading';
 title.before(head);head.append(title);
 title.textContent='查找数据与研究资料';
 input.placeholder='输入指标、地区或机构，如 “广东 用电”';
 head.insertAdjacentHTML('beforeend','<button type="button" class="ls-link" data-lx-clear>'+icon('undo')+'清空筛选</button>');
 $('[data-lx-clear]',head).addEventListener('click',()=>{input.value='';first.click();input.focus()});
 const row=(name,items)=>{
  if(!items.length)return;
  const part=document.createElement('div');part.className='lx-set';
  part.innerHTML=`<b>${esc(name)}</b>`;
  part.append(...items);box.append(part);
 };
 for(const [name,kinds] of groups){
  const matches=kinds.map(k=>buttons.find(b=>b.dataset.kind===k)).filter(Boolean);
  row(name,matches);matches.forEach(b=>others.delete(b));
 }
 row('更多资料',[...others]);
 const slot=$('.dh-quick',wrap);
 slot?.prepend(first);
 const out=$('.dh-results',box.closest('.dh'));
 out.addEventListener('click',e=>{
  const hit=e.target.closest('[data-lx-read]');
  if(!hit)return;
  const r=rows[+hit.dataset.lxRead];if(!r)return;
  const name=String(r.name),ref=r.href||'';
  const note='按原表口径使用。跨地区或跨期对照前，请先核对统计范围、计量单位与资料期。';
  const details=[['地区或维度',r.region],['频率或类型',r.freq],['数值',r.value],['统计期或发布期',r.period],['资料来源',r.source]].filter(x=>x[1]!==null&&x[1]!==undefined&&x[1]!=='');
  const saved={key:'index:'+JSON.stringify([r.kind,name,ref,r.region,r.period]),kind:'资料索引 · '+r.kind,title:name,summary:[r.region,r.freq,r.period].filter(Boolean).join('　·　'),stats:details.filter(v=>['数值','资料来源'].includes(v[0])).map(([k,v])=>[k,String(v),'']),note,sources:[{title:r.source||name,url:ref}]};
  show('资料速览',`<div class="lx-sample"><span>${esc(r.kind)}</span><h3>${esc(name)}</h3><dl>${details.map(([k,v])=>`<dt>${k}</dt><dd>${esc(v)}</dd>`).join('')}</dl><p>${note}</p><div class="ls-foot">${saveButton(saved)}${link(ref,'打开资料')}</div></div>`);
 });
}
const finite=Number.isFinite;
const sectorKeys=['primary','secondary','tertiary','residential'];
const short=s=>s.replace(/合计$/,'');
const value=(v,key)=>!finite(v)?'未列':key==='pullPp'?sign(v,2):key==='yoyPct'?sign(v,1)+'%':num(v,0);
const kinds={pullPp:['增长拉动','百分点'],yoyPct:['同比增速','%'],yiKWh:['用电量','亿千瓦时']};
let metric='pullPp';
function sectors(mount,period){
 const table=$('.b4-main-tbl',mount);if(!table)return;
 const rows=period.sectors||[];
 const main=sectorKeys.map(id=>rows.find(x=>x.id===id)).filter(Boolean);
 if(!main.length)return;
 const box=document.createElement('section');box.className='lx-chart';
 table.parentElement.before(box);
 const tr=$$('tbody tr',table);
 let highlighted=null;
 function focus(id){
  if(highlighted===id)return;
  highlighted=id;
  tr.forEach((t,i)=>t.classList.toggle('lt-mark',rows[i]?.id===id));
  $$('.lx-row',box).forEach(el=>el.classList.toggle('lx-hi',el.dataset.lxSector===id));
 }
 function chart(){
  const [title,unit]=kinds[metric];
  const values=main.map(v=>v[metric]).filter(finite);
  const min=Math.min(0,...values),max=Math.max(0,...values),scale=100/(max-min||1);
  const highest=main.filter(r=>finite(r[metric])).sort((a,b)=>b[metric]-a[metric])[0];
  const tip=metric==='pullPp'?'按上年同期比重估算拉动，细分行业已包含在所属产业中。':metric==='yoyPct'?'各项分别与上年同期比较，增速不能直接相加。':'按发布值列示，取整会造成分项合计与全社会用电量存在差异。';
  const item={key:'econ:'+period.periodId+':'+metric,kind:'电力看经济 · '+title,title:period.periodLabel+'分产业'+title,summary:finite(period.totalYiKWh)?`全国全社会用电量 ${num(period.totalYiKWh)} 亿千瓦时${finite(period.totalYoYPct)?'，同比 '+sign(period.totalYoYPct)+'%':''}。`:'全国分产业用电数据。',
   stats:main.map(x=>[short(x.label),value(x[metric],metric),finite(x[metric])&&metric!=='yoyPct'?unit:'']),note:tip,sources:[{title:period.sourceName||'用电量原文',date:period.publishDate,url:period.sourceUrl}]};
  box.innerHTML=`<div class="lx-tools"><div><h3>各产业与居民用电</h3><span>${esc(period.periodLabel)} · ${unit}</span></div>
   <div class="lx-period" role="group" aria-label="对照指标">${Object.entries(kinds).map(([k,v])=>`<button type="button" data-lx-metric="${k}" aria-pressed="${k===metric}">${v[0]}</button>`).join('')}</div></div>
   <div class="lx-split"><div class="lx-bars">${main.map(r=>{
    const v=r[metric],left=(Math.min(0,finite(v)?v:0)-min)*scale;
    return `<button class="lx-row" type="button" data-lx-sector="${esc(r.id)}" aria-label="${esc(short(r.label))} ${value(v,metric)}${finite(v)&&metric!=='yoyPct'?unit:''}，定位原表">
     <span>${esc(short(r.label))}</span><span class="lx-track"><i style="left:${-min*scale}%"></i><b style="left:${left}%;width:${finite(v)?Math.abs(v)*scale:0}%" class="${v<0?'lx-negative':''}"></b></span><strong>${value(v,metric)}</strong></button>`;
   }).join('')}</div><div class="lx-feature">
    <span>${highest?esc(short(highest.label))+' · '+title+'最高':'该期无可比值'}</span>
    <strong>${highest?value(highest[metric],metric):'—'}<small>${highest&&metric!=='yoyPct'?unit:''}</small></strong>
    <p>${tip}</p></div></div>
   <div class="lx-end"><span>选择条形定位下方原表</span>${saveButton(item)}</div>`;
 }
 box.addEventListener('click',e=>{
  const key=e.target.closest('[data-lx-metric]')?.dataset.lxMetric;
  if(kinds[key]){metric=key;chart();focus('');$('[data-lx-metric="'+key+'"]',box)?.focus({preventScroll:true});return}
  const id=e.target.closest('[data-lx-sector]')?.dataset.lxSector;
  if(!id)return;
  focus(id);
  const line=tr[rows.findIndex(r=>r.id===id)];
  if(line){line.tabIndex=-1;line.focus({preventScroll:true});line.scrollIntoView({block:'center',behavior:quiet()?'instant':'smooth'})}
 });
 // 滚动到原表也会触发 pointerenter。仅在指针实际移动或点选行时更新对应高亮。
 box.addEventListener('pointermove',e=>{
  const b=e.target.closest('[data-lx-sector]');if(b)focus(b.dataset.lxSector);
 });
 tr.forEach((t,i)=>{
  const mark=()=>focus(rows[i]?.id);
  t.addEventListener('pointermove',mark);
  t.addEventListener('click',mark);
 });
 chart();
}
root.LabDataLens={guide,sectors};
})(typeof window==='undefined'?globalThis:window);
