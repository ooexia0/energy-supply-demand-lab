/* 对同一筛选结果连续阅读，关闭详情不重绘列表。 */
(function(root){
'use strict';
const ui=root.LabStudio;
if(!ui)return;
const {esc,icon,button,link,sourceLines,sheet,show,saveButton,snapshot,unpack,data}=ui;
const names={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const date=d=>String(d||'').replace(/^(\d{4})-(\d\d)-(\d\d)$/,'$1.$2.$3');
const trim=(s,n)=>s?.length>n?s.slice(0,n)+'…':s||'';
const tags=n=>[n.region,...n.topics||[],n.projectStage].filter(Boolean);
const topic=n=>snapshot().hotspots?.topics?.find(t=>t.id===n.hotspot);
const key=n=>'news:'+n.collected+':'+n.title;
function pager(rows,index){
  if(rows.length<2)return '';
  return `<div class="lr-pager"><button type="button" class="ls-link" data-read-step="-1" ${index===0?'disabled':''}>${icon('left')}上一条</button><span>${index+1} / ${rows.length}</span><button type="button" class="ls-link" data-read-step="1" ${index===rows.length-1?'disabled':''}>下一条${icon('right')}</button></div>`;
}
function step(rows,index,render){
 for(const b of sheet.querySelectorAll('[data-read-step]'))b.onclick=()=>{
   const next=index+Number(b.dataset.readStep);
   render(rows,next);
   const nextBtn=sheet.querySelector('[data-read-step="'+b.dataset.readStep+'"]:not(:disabled)')||sheet.querySelector('[data-read-step]:not(:disabled)');
   nextBtn?.focus({preventScroll:true});
 };
}
function news(rows,index){
 const n=rows[index];if(!n)return;
 const t=topic(n);
 const item={key:key(n),kind:'收录动态',title:n.title,summary:n.summary,
   note:'收录日 '+n.collected+' · '+tags(n).join('、')+'。研究引用请核对原始发布内容。',sources:n.sources||[]};
 const check=/互联网数据服务/.test(n.summary||'')&&n.summary.includes('97.5亿')&&n.title.includes('11月')&&n.collected.startsWith('2026-12');
 const original=n.sources?.some(s=>s.url===snapshot().homeDemand?.monthly?.sourceUrl);
 const version=show('动态详情',`<div class="ls-keyfacts"><b>${esc(n.collected)} 收录</b><span>${esc(n.region||'地区未标明')}</span></div>
  <h3>${esc(n.title)}</h3>
  <div class="lr-keywords">${[...n.topics||[],n.projectStage].filter(Boolean).map(tag=>`<span>${esc(tag)}</span>`).join('')}</div>
  <p class="lr-prose">${esc(n.summary)}</p>
  <div data-nea-note></div>
  ${sourceLines(n.sources)}
  ${t?`<div class="lr-related">${icon('layers')}<div>${link('#hotspot/'+t.id,t.short||t.title)}<br>${link('#hotspot/daily/'+t.id,'查看专题关联动态')}</div></div>`:''}
  <div class="ls-foot"><span data-read-save>${check?'核对公布值…':saveButton(item)}</span>${original?button('核对用电实绩','sectors'):link('#hotspot/daily','全部收录动态')}</div>
  ${pager(rows,index)}`);
 step(rows,index,news);
 // 摘要引用的精度可能与原发通报不同。并列展示，永不替换原摘要。
 if(check){
   data('econ/nea-actuals.json').then(all=>{
     if(!sheet.open||ui.version()!==version)return;
     const nea=all.find(x=>x.month==='2026-11'&&x.published<=n.collected);
     if(!nea)return;
     const amount=nea.monthly?.internet?.[0];if(!Number.isFinite(amount)||amount===97.5)return;
     const note='媒体摘要列示 97.5 亿千瓦时。国家能源局公布的 11 月互联网数据服务用电量为 '+amount+' 亿千瓦时，登记实绩采用公布值。';
     sheet.querySelector('[data-nea-note]').innerHTML=`<div class="lr-caution">${esc(note)} ${link(nea.url,'核对原文')}</div>`;
     const charge=nea.monthly?.charge,net=nea.monthly?.internet;
     const fact=(k,v)=>k+'用电量 '+v[0]+' 亿千瓦时'+(Number.isFinite(v[1])?'，同比'+(v[1]===0?'持平':(v[1]>0?'增长 ':'下降 ')+Math.abs(v[1])+'%'):'')+'。';
     item.kind='收录动态 · 按国家能源局公布值核对';
     item.summary='11 月，'+(Number.isFinite(charge?.[0])?fact('充换电服务业',charge):'')+fact('互联网数据服务',net);
     item.note='实绩采用国家能源局公布值。互联网数据服务为行业口径。'+item.note;item.sources=[{title:'国家能源局 · '+nea.title,published:nea.published,url:nea.url},...item.sources];
   }).catch(()=>{}).finally(()=>{
     if(!sheet.open||ui.version()!==version)return;
     if(item.kind==='收录动态'){
       item.summary='媒体报道的行业分项尚需核对，引用前请对照国家能源局原文。';
     }
     sheet.querySelector('[data-read-save]').innerHTML=saveButton(item);
   });
 }
}
function project(rows,index){
 const p=rows[index];if(!p)return;
 const event=p.events.at(-1);
 const sources=event.sources||[];
 const item={key:'project:'+p.id+':'+event.id,kind:'项目跟踪',title:p.name,summary:event.summary,
  stats:[['地区',names[p.region]||p.region,p.city],['最新披露',event.published,event.status],['建议复核日',p.reviewOn||'待核','']],
  note:'仍需核实'+(p.next||'项目进度')+'。披露与选材均不自动调整预测。',sources};
 show('项目进度',`<div class="ls-keyfacts"><b>${esc(names[p.region])} · ${esc(p.city)}</b><span>${esc(p.industry)}</span></div>
  <h3>${esc(p.name)}</h3><div class="lr-keywords"><span>${esc(event.status)}</span><span>${esc(event.published)} 披露</span></div>
  <p>${esc(event.summary)}</p>
  <div class="lr-caution"><strong>建议复核　${esc(p.reviewOn||'日期待核')}</strong><p>${esc(p.next)}</p></div>
  <h4>对用电预测的影响</h4><p>${esc(p.forecast)}</p><small>此处仅记录公开进展，加入简报不会改变预测结果。</small>
  ${sourceLines(sources)}
  <div class="ls-foot">${saveButton(item)}${link('#hotspot/projects/'+encodeURIComponent(p.id),'完整项目台账')}</div>
  ${pager(rows,index)}`);
 step(rows,index,project);
}
function quick(host,items){
 const stories=items.map(({it,date})=>({...it,collected:date}));
 const entries=host.querySelectorAll('.dt-digest');
 if(!entries?.length)return;
 entries.forEach((old,i)=>{
   const n=stories[i];
   const b=document.createElement('button');b.type='button';b.className='dt-digest lr-entry';
   b.innerHTML=`<time>${esc(n.collected.slice(5).replace('-',' / '))}</time><span><b>${esc(n.title)}</b><small>${esc(tags(n).join('　·　'))}</small></span>${icon('right')}`;
   b.onclick=()=>news(stories,i);old.replaceWith(b);
 });
 const heading=host.querySelector('.dt-heading p');
 if(heading)heading.textContent=heading.textContent.replace('展开标题','选择动态');
 const timeline=host.querySelector('.dt-timeline .dt-sect');
 if(timeline)timeline.innerHTML=`<h2>最近收录</h2>${button('查动态与项目','search','ls-link','search')}`;
}
function list(host,days,limit,total){
 const items=unpack(days),subset=items.slice(0,limit),next=items.length-subset.length;
 const markup=`<div class="lr-match"><p class="gov-digest-match">共 <strong>${total}</strong> 条　·　匹配 ${days.length} 个收录日</p><div class="lo-segment" role="group" aria-label="阅读密度"><button type="button" data-density="brief" aria-pressed="true">标题</button><button type="button" data-density="abstract" aria-pressed="false">摘要</button></div></div>
 <div class="lr-collection">${subset.map((n,i)=>{
   const t=topic(n);
   const day=i===0||subset[i-1].collected!==n.collected;
   return `<article class="hs-day lr-entry-row ${day?'lr-date':''}"><time datetime="${esc(n.collected)}">${day?esc(date(n.collected)):''}</time>
   <button type="button" data-story="${i}" class="lr-entry">
    <span><b>${esc(n.title)}</b><span class="lr-abstract">${esc(trim(n.summary,124))}</span>
    <small><strong>${esc(n.topics?.[0]||'供需动态')}</strong>　${esc([n.region,n.projectStage,n.sources?.[0]?.publisher].filter(Boolean).join(' · '))}</small></span>${icon('right')}</button>
    <span class="lr-story-topic">${t?link('#hotspot/'+t.id,t.short||t.title):''}</span></article>`;
 }).join('')}</div>
 ${next>0?`<div class="gov-digest-more"><button type="button" class="ls-more" data-dg-more>继续查看 · 还有 ${next} 条 ${icon('down')}</button></div>`:''}
 <p class="lr-provenance">共收录 ${total} 条。按收录日倒序排列，原文公开日期见各条出处。自动摘编材料保留原始链接，引用前请核对原文。</p>`;
 host.innerHTML=markup;
 const density=mode=>{
   host.dataset.density=mode;
   for(const b of host.querySelectorAll('[data-density]'))b.setAttribute('aria-pressed',b.dataset.density===mode);
 };
 density(host.dataset.density||'brief');
 host.querySelector('.lr-collection').onclick=e=>{
   const b=e.target.closest('[data-story]');if(b)news(items,Number(b.dataset.story));
 };
 for(const b of host.querySelectorAll('[data-density]'))b.onclick=()=>density(b.dataset.density);
}
function projectAction(p,asOf){
 const e=p.events[0];
 if(!e)return '';
 return saveButton({key:'project:'+p.id+':'+e.id,kind:'项目跟踪',title:p.name,summary:e.summary,
  stats:[['地区',names[p.region]||p.region,p.city],['最新披露',e.published,e.status],['建议复核日',p.reviewOn||'待核','']],
  note:'台账截至 '+asOf+'，仍需核实'+(p.next||'项目进度')+'。选材不自动调整预测。',sources:e.sources||[]});
}
root.LabReading={news,project,projectAction,quick,list};
})(window);
