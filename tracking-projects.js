/* 五省区重大用电项目。以公开时间重建资料，不修改项目原表或任何预测值。 */
(function (root) {
'use strict';
const areas={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const arr=v=>Array.isArray(v)?v:[];
const unique=a=>Array.from(new Set(a.filter(Boolean)));
const byNewest=(a,b)=>(b.published||'').localeCompare(a.published||'');
const place=p=>unique([areas[p.region],p.city]).join(' · ');
const terms=s=>String(s||'').normalize('NFKC').toLowerCase().trim().split(/\s+/).filter(Boolean);
function day(value){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return '';
  const d=new Date(value+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===value?value:'';
}
function safeUrl(value){
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password?u.href:'';
  }catch{return ''}
}
function sourceLink(source){
  const url=safeUrl(source.url),label=esc(source.title||source.source||'原文');
  return url?'<a href="'+esc(url)+'" target="_blank" rel="noopener noreferrer">'+label+' ↗</a>':label;
}
function disclosed(event,cutoff,historical){
  const pub=day(event.published);
  if((historical&&!pub)||pub>cutoff)return null;
  // 发生期可精确至年、月或日。计划日期单列，永远不因日期到达而切换状态。
  if(event.date&&event.date>cutoff)return null;
  const sources=arr(event.sources).filter(s=>{
    const when=day(s.published);
    return when?when<=cutoff:!historical;
  });
  if(historical&&!sources.length)return null;
  return {...event,published:pub,sources};
}
// 与采集脚本的核对日规则一致。月初提醒复核，不推定项目当日实际投运。
function reviewDate(p,event){
  if(p.reviewOn)return day(p.reviewOn);
  if(!event?.planned||!['计划','建设','延期','检修'].includes(event.type))return '';
  return day(event.planned.length===7?event.planned+'-01':event.planned);
}
function snapshot(data,review={},cutoff=''){
  const latest=[day(data.asOf),day(review?.asOf)].sort().pop();
  if(!latest||cutoff&&(!day(cutoff)||cutoff>latest))throw Error('请选择不晚于资料截止日的有效日期。');
  const asOf=cutoff||latest,historical=asOf<latest,projects=[];
  for(const p of arr(data.projects)){
    // 原表按进展顺序记载。同一日披露停车和延期等多条进展时，后一个节点优先。
    const events=arr(p.events).map(e=>disclosed(e,asOf,historical)).filter(Boolean).reverse().sort(byNewest);
    if(!events.length)continue;
    // 项目级建议、别名和复核日来自当前版本，不能用来反推历史判断。
    const basic={id:p.id,name:p.name,city:p.city,region:p.region,industry:p.industry};
    const reviewOn=historical?'':reviewDate(p,events[0]);
    projects.push({...(historical?basic:p),events,reviewOn,due:!!reviewOn&&reviewOn<=asOf});
  }
  projects.sort((a,b)=>byNewest(a.events[0],b.events[0])||a.name.localeCompare(b.name,'zh-CN'));
  return {asOf,latest,historical,projects};
}
function filtered(view,{region='',industry='',type='',search='',due=false}={}){
  const keys=terms(search),rows=[],counts={all:0,gd:0,gx:0,yn:0,gz:0,hn:0};
  for(const p of view.projects){
    if((due&&!p.due)||(industry&&industry!==p.industry))continue;
    const fixed=[place(p),p.name,p.industry,p.scope,...arr(p.aliases)].join(' ');
    const matches=p.events.filter(e=>{
      if(type&&e.type!==type)return false;
      if(!keys.length)return true;
      const hay=[fixed,e.type,e.status,e.summary,e.published,e.date,e.planned,...e.sources.map(s=>s.title)].join(' ').normalize('NFKC').toLowerCase();
      return keys.every(t=>hay.includes(t));
    });
    if(!matches.length)continue;
    counts.all++;counts[p.region]++;
    if(!region||region===p.region)rows.push({...p,matches});
  }
  rows.sort((a,b)=>byNewest(a.matches[0],b.matches[0]));
  return {rows,counts};
}
function csvCell(value){
  let v=String(value??'').replace(/\0/g,'');
  if(/^[\s\u200b-\u200f\ufeff]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(v))v="'"+v;
  return '"'+v.replace(/"/g,'""')+'"';
}
function csv(view,rows){
  const lines=[['资料截止日','编号','省区','地市','项目或线索','行业','事件编号','事件类型','进展','发生期','计划期','披露日','公开信息','来源及披露日','原文链接']];
  if(!view.historical)lines[0].push('核算范围','预测核对','规划核对','下一步核实','建议复核日','是否到期');
  for(const p of rows)for(const e of p.matches){
    const values=[view.asOf,p.id,areas[p.region],p.city,p.name,p.industry,e.id,e.type,e.status,e.date,e.planned,
      e.published||'日期待核',e.summary,e.sources.map(s=>[s.title,s.published].filter(Boolean).join(' ')).join(' | '),
      e.sources.map(s=>safeUrl(s.url)).filter(Boolean).join(' | ')];
    if(!view.historical)values.push(p.scope,p.forecast,p.planning,p.next,p.reviewOn,p.due?'是':p.reviewOn?'否':'未设');
    lines.push(values);
  }
  return '\uFEFF'+lines.map(line=>line.map(csvCell).join(',')).join('\r\n')+'\r\n';
}
function download(view,rows){
  const url=URL.createObjectURL(new Blob([csv(view,rows)],{type:'text/csv;charset=utf-8'}));
  const a=document.createElement('a');
  a.href=url;a.download='五省区重大用电项目_事件明细_'+view.asOf+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function options(list,title){
  return '<option value="">'+title+'</option>'+unique(list).map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
}
function listTable(rows,selected,limited){
  if(!rows.length)return '<div class="tp-empty">暂无符合条件的记录。请调整筛选条件或资料截止日。</div>';
  return '<table aria-label="重大用电项目与跟踪线索"><thead><tr><th scope="col">项目及行业</th><th scope="col">'+
    (limited?'匹配进展':'最近披露进展')+'</th><th scope="col">披露日期</th></tr></thead><tbody>'+
    rows.map(p=>{
      const e=p.matches[0];
      return '<tr data-tp-row="'+esc(p.id)+'" class="'+(p.id===selected?'tp-active':'')+'">'+
        '<th scope="row"><button type="button" data-tp-project="'+esc(p.id)+'" aria-pressed="'+(p.id===selected)+'">'+esc(p.name)+'</button>'+
        '<small>'+esc(place(p))+' · '+esc(p.industry)+'</small></th><td>'+esc(e.status||e.type)+
        (p.due?'<small class="tp-due">到期待核</small>':'')+'</td><td>'+esc(e.published||'日期待核')+'</td></tr>';
    }).join('')+'</tbody></table>';
}
function eventRow(e,matched){
  const extra=[e.date?'发生期 '+e.date:'',e.planned?'计划期 '+e.planned:''].filter(Boolean);
  return '<li class="tp-event'+(matched?' tp-match':'')+'"><div class="tp-line"><strong>'+esc(e.status||e.type)+'</strong>'+
    '<span>'+esc(e.published?e.published+' 披露':'披露日期待核')+'</span></div>'+
    (extra.length?'<div class="tp-when">'+esc(extra.join('　'))+'</div>':'')+
    '<p>'+esc(e.summary)+'</p><div class="tp-sources">'+e.sources.map(s=>'<span>'+sourceLink(s)+
      (s.published&&s.published!==e.published?' · '+esc(s.published):'')+'</span>').join('')+'</div></li>';
}
function pending(review,p,asOf){
  const items=arr(review?.candidates).filter(c=>c.projectId===p.id&&(!c.firstSeen||c.firstSeen<=asOf)&&(!c.published||c.published<=asOf));
  if(!items.length)return '';
  return '<details class="tp-pending"><summary>另有 '+items.length+' 条待核线索，未计入进展</summary>'+
    items.map(c=>'<p>'+sourceLink(c)+' · '+esc(c.published||'披露日期待核')+'</p>').join('')+'</details>';
}
function projectDetail(p,view,review,limited){
  const events=p.events.map(e=>eventRow(e,limited&&p.matches.includes(e))).join('');
  const tip=view.historical?'':'<div class="tp-follow"><strong>'+
    (p.due?'到期待核':'下一步核实')+'</strong>'+(p.reviewOn?'<span>建议复核日 '+esc(p.reviewOn)+'</span>':'')+
    '<p>'+esc(p.next)+'</p></div>';
  return '<button class="tp-back" type="button" data-tp-back>返回项目列表</button>'+
    '<div class="tp-line"><span>'+esc(place(p))+' · '+esc(p.industry)+'</span>'+
    (view.historical?'':'<a href="#hotspot/projects/'+encodeURIComponent(p.id)+'">项目链接</a>')+'</div>'+
    '<h3>'+esc(p.name)+'</h3>'+(view.historical?'':globalThis.LabReading?.projectAction?.(p,view.asOf)||'')+(p.scope?'<p class="tp-scope">'+esc(p.scope)+'</p>':'')+tip+
    (view.historical?'':'<div class="tp-actions tp-review"><a href="#hotspot/assessment/'+encodeURIComponent(p.id)+'">核对本项目</a>'+
      '<button type="button" aria-haspopup="dialog" data-tp-study="'+esc(p.id)+'">分月试算</button></div>')+
    '<h4>公开进展 <span>'+p.events.length+' 条'+(limited?' · 匹配 '+p.matches.length+' 条':'')+'</span></h4>'+
    '<ol class="tp-events">'+events+'</ol>'+
    (view.historical?'':pending(review,p,view.asOf)+'<div class="tp-advice">'+
      '<h4>月度预测核对</h4><p>'+esc(p.forecast)+'</p><h4>规划复核</h4><p>'+esc(p.planning)+'</p></div>')+
    '<div class="tp-actions"><a href="#load/projects">产业项目与用电增量 →</a><a href="#load/monthly">月度用电预测 →</a></div>';
}
function render(host,{data,review,projectId='',filter=''}={}){
  if(!Array.isArray(data?.projects)||!day(data.asOf)){
    host.innerHTML='<p role="alert">项目资料不完整，请核对资料版本。</p>';return;
  }
  let view=snapshot(data,review),rows=[],selected=projectId;
  const state={region:'',industry:'',type:'',search:'',due:filter==='due'};
  const hasTarget=!!projectId&&view.projects.some(p=>p.id===projectId);
  host.innerHTML='<div class="tp-wrap"><section class="tp-controls" aria-label="筛选重大用电项目">'+
    '<div class="tp-top"><div class="tp-regions" role="group" aria-label="项目所在省区">'+
    Object.entries({'':'五省区',...areas}).map(([region,name])=>'<button type="button" data-tp-region="'+region+'">'+name+' <span></span></button>').join('')+
    '</div><button type="button" data-tp-due>仅看到期待核</button></div>'+
    '<div class="tp-fields">'+
    '<label>查找项目<input type="search" maxlength="80" placeholder="输入项目、地市或关键词" data-tp-search></label>'+
    '<label>行业<select data-tp-industry></select></label>'+
    '<label>事件类型<select data-tp-type></select></label>'+
    '<label>按披露日回看<input type="date" max="'+view.latest+'" value="'+view.latest+'" data-tp-cutoff></label>'+
    '<button type="button" data-tp-reset>重置</button></div>'+
    '<div class="tp-note" role="status"></div></section>'+
    '<div class="tp-layout"><section class="tp-list"><div class="tp-bar"><h3>项目与线索</h3>'+
    '<span role="status" aria-live="polite"></span><button type="button" data-tp-download>导出事件明细</button></div>'+
    '<div class="tp-table"></div></section><section class="tp-detail" aria-label="项目详情" tabindex="-1"></section></div></div>';
  const wrap=host.querySelector('.tp-wrap'),find=selector=>wrap.querySelector(selector);
  const layout=find('.tp-layout'),list=find('.tp-table'),detail=find('.tp-detail'),note=find('.tp-note');
  const industry=find('[data-tp-industry]'),type=find('[data-tp-type]'),search=find('[data-tp-search]'),date=find('[data-tp-cutoff]'),due=find('[data-tp-due]');
  const controls=wrap.querySelectorAll('[data-tp-region]'),save=find('[data-tp-download]');
  const limited=()=>!!(state.type||state.search.trim());
  function show(p,expand=false){
    detail.hidden=!p;
    layout.classList.toggle('tp-single',!p);
    layout.classList.toggle('tp-expanded',expand&&!!p);
    detail.innerHTML=p?projectDetail(p,view,review,limited()):'';
  }
  function refresh(expand=false,keepProject=false){
    const {rows:next,counts}=filtered(view,state);
    rows=next;
    const missing=keepProject&&selected&&view.historical&&!view.projects.some(item=>item.id===selected);
    const p=missing?null:rows.find(r=>r.id===selected)||rows[0];
    controls.forEach(el=>{
      const key=el.dataset.tpRegion;
      el.setAttribute('aria-pressed',String(state.region===key));
      el.querySelector('span').textContent=counts[key||'all'];
    });
    due.setAttribute('aria-pressed',String(state.due));
    due.textContent=view.historical?'回看期间不列提醒':'仅看到期待核 · '+view.projects.filter(p=>p.due).length;
    save.disabled=!rows.length;
    find('.tp-bar span').textContent=rows.length+' 项 · '+rows.reduce((n,p)=>n+p.matches.length,0)+' 条进展';
    list.innerHTML=listTable(rows,p?.id,limited());
    if(state.due&&!rows.length){
      const pending=filtered(view,{...state,due:false}).rows;
      const nextDate=pending.map(item=>item.reviewOn).filter(Boolean).sort()[0];
      if(nextDate)list.querySelector('.tp-empty').textContent='当前筛选范围内没有到期事项。下次建议复核日为 '+nextDate+'。';
    }
    show(p,expand&&selected===p?.id);
    if(missing){
      // 回看单个项目时，首份公告前不能悄悄切换到另一个项目。
      layout.classList.remove('tp-single');
      layout.classList.toggle('tp-expanded',expand);
      detail.hidden=false;
      detail.innerHTML='<button class="tp-back" type="button" data-tp-back>返回项目列表</button>'+
        '<p>截至 '+view.asOf+'，所选项目还没有可回看的公开记录。请调整日期或选择其他项目。</p>';
    }
    if(p&&selected===p.id){
      const row=list.querySelector('.tp-active');
      if(row&&list.clientHeight)list.scrollTop=Math.max(0,row.offsetTop-50);
    }else list.scrollTop=0;
  }
  function changeDate(expand=false){
    if(!date.validity.valid||!date.value){
      note.textContent='请选择有效日期。最新资料截止日为 '+view.latest+'。';
      layout.hidden=true;rows=[];return;
    }
    layout.hidden=false;
    view=snapshot(data,review,date.value);
    if(view.historical)state.due=false;
    due.disabled=view.historical;
    industry.innerHTML=options(view.projects.map(p=>p.industry),'全部行业');
    type.innerHTML=options(view.projects.flatMap(p=>p.events.map(e=>e.type)),'全部类型');
    industry.value=state.industry;type.value=state.type;
    if(!industry.value)industry.value=state.industry='';
    if(!type.value)type.value=state.type='';
    note.textContent=view.historical?
      '历史回看仅列 '+view.asOf+' 及以前有明确披露日期的事件和来源，不展示当前研判与复核提醒。':
      '项目资料截至 '+data.asOf+(view.latest===data.asOf?'':'，到期核对截至 '+view.latest)+'。计划到期后需核实实际进展。以下记录不自动调整预测。';
    refresh(expand,true);
  }
  industry.addEventListener('change',()=>{state.industry=industry.value;refresh()});
  type.addEventListener('change',()=>{state.type=type.value;refresh()});
  search.addEventListener('input',()=>{state.search=search.value;refresh()});
  date.addEventListener('change',()=>changeDate(layout.classList.contains('tp-expanded')));
  wrap.addEventListener('click',event=>{
    const el=event.target.closest('button,[data-tp-row]');
    if(!el)return;
    const id=el.dataset.tpProject||el.dataset.tpRow;
    if(id){
      const p=rows.find(item=>item.id===id);
      if(!p)return;
      selected=id;
      for(const r of list.querySelectorAll('[data-tp-row]')){
        const active=r.dataset.tpRow===id;
        r.classList.toggle('tp-active',active);
        r.querySelector('button').setAttribute('aria-pressed',String(active));
      }
      show(p,true);
      detail.focus({preventScroll:true});
      if(find('.tp-back').offsetWidth||detail.getBoundingClientRect().top<0)detail.scrollIntoView({block:'start'});
    }else if(el.dataset.tpStudy&&!view.historical){
      const p=data.projects.find(item=>item.id===el.dataset.tpStudy);
      if(p)root.LabTrackingWorksheet.open(detail,p,data.asOf);
    }else if(el.hasAttribute('data-tp-back')){
      layout.classList.remove('tp-expanded');
      (list.querySelector('.tp-active button')||list.querySelector('button')||date).focus();
    }else if(el.hasAttribute('data-tp-region')){
      state.region=el.dataset.tpRegion;refresh();
    }else if(el===due){
      state.due=!state.due;refresh();
    }else if(el===save){
      if(rows.length)download(view,rows);
    }else if(el.hasAttribute('data-tp-reset')){
      state.region=state.industry=state.type=state.search=search.value=selected='';
      date.value=view.latest;state.due=false;changeDate();
    }
  });
  changeDate(hasTarget);
  if(projectId&&!hasTarget)note.textContent='未查到指定项目，以下为当前可查资料。';
}
const api={render,snapshot,filtered,csv};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabTrackingProjects=api;
})(typeof window==='object'?window:globalThis);
