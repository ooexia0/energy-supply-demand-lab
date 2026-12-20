/* 专题关联使用热点编号。标签、工程阶段和收录日是独立条件。 */
(function(root){
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unique=items=>[...new Set(items.filter(Boolean))];
const options=(values,label)=>'<option value="">'+esc(label)+'</option>'+
  values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
function select(days,filters){
  const q=filters.q.trim().toLowerCase();
  const rows=[];
  for(const day of days){
    if(!day.date.startsWith(filters.month||filters.year))continue;
    const items=day.items.filter(it=>{
      if(filters.topic&&it.hotspot!==filters.topic)return false;
      if(filters.tag&&!it.topics?.includes(filters.tag))return false;
      if(filters.stage==='ALL_ENG'?!it.projectStage:filters.stage&&filters.stage!==it.projectStage)return false;
      return !q||[it.title,it.summary,it.region,...it.topics||[],
        ...(it.sources||[]).map(s=>s.publisher+' '+s.title)].join(' ').toLowerCase().includes(q);
    });
    if(items.length)rows.push({...day,items});
  }
  return rows;
}
function render(mount, data, id, digestDays){
  const topics=data.hotspots?.topics||[], topic=topics.find(t=>t.id===id);
  const days=data.digest?.days||[], items=days.flatMap(d=>d.items);
  const months=unique(days.map(d=>d.date.slice(0,7))).sort().reverse();
  const years=unique(months.map(m=>m.slice(0,4)));
  const tags=unique(items.flatMap(it=>it.topics||[])).sort((a,b)=>a.localeCompare(b,'zh-CN'));
  if(id&&!topic){
    mount.innerHTML='<p class="hs-sub" role="alert">未找到该专题。<a href="#hotspot/topics">返回专题</a>　<a href="#hotspot/daily">查看全部收录动态</a></p>';
    return;
  }
  const goBack=topic?'<a data-dg-return href="#hotspot/'+esc(id)+'">返回'+esc(topic.short||topic.title)+'</a>':'';
  mount.innerHTML='<section class="hs" aria-label="全部收录动态"><nav class="hs-crumb"><a href="#hotspot">供需动态</a><span>/</span>全部收录动态　'+goBack+'</nav>'+
    '<header class="section-intro"><h1>全部收录动态</h1><p>按收录日排列。原文公开时间见各条出处。</p></header>'+
    '<div class="gov-digest-toolbar"><div class="gov-digest-stats"><span>共收录 <strong>'+items.length+'</strong> 条</span>'+
    '<span>匹配 <strong data-dg-count aria-live="polite"></strong> 条</span>'+
    '<button type="button" class="gov-filter-pill" data-dg-clear>清空全部条件</button></div>'+
    '<div class="dg-fields"><label>关联专题<select data-dg-topic>'+options([],'全部专题')+
    topics.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.short||t.title)+'</option>').join('')+'</select></label>'+
    '<label>原标签<select data-dg-tag>'+options(tags,'全部标签')+'</select></label>'+
    '<label>工程阶段<select data-dg-stage><option value="">不限阶段</option><option value="ALL_ENG">已标阶段</option>'+
    unique(items.map(it=>it.projectStage)).map(s=>'<option>'+esc(s)+'</option>').join('')+'</select></label>'+
    '<label>收录年份<select data-dg-year>'+options(years,'全部年份')+'</select></label>'+
    '<label>收录月份<select data-dg-month>'+options(months,'全部月份')+'</select></label></div>'+
    '<input type="search" class="gov-digest-input" data-dg-q placeholder="标题、摘要、地区、机构或原标签" aria-label="检索收录动态"></div>'+
    '<div data-dg-results></div></section>';
  const field=k=>mount.querySelector('[data-dg-'+k+']');
  const topicField=field('topic'),month=field('month'),year=field('year'),out=field('results');
  topicField.value=id||'';
  let limit=25;
  function draw(){
    const filters=Object.fromEntries(['q','tag','month','year','topic','stage'].map(k=>[k,field(k).value]));
    const filtered=select(days,filters);
    field('count').textContent=filtered.reduce((n,d)=>n+d.items.length,0);
    out.innerHTML=filtered.length?'<p class="gov-digest-match">覆盖 '+filtered.length+' 个收录日'+
      (limit<filtered.length?'，先显示最近 '+limit+' 日。':'。')+'</p>'+digestDays(filtered.slice(0,limit),topics)+
      (filtered.length>limit?'<div class="gov-digest-more"><button type="button" class="s2-btn" data-dg-more>展开其余 '+(filtered.length-limit)+' 个收录日</button></div>':''):
      '<p class="hs-sub">没有符合条件的动态，请调整筛选条件。</p>';
  }
  const reset=()=>{limit=25;draw()};
  const updateMonths=()=>{month.innerHTML=options(months.filter(m=>m.startsWith(year.value)),'全部月份')};
  for(const control of [field('stage'),field('tag'),month])control.onchange=reset;
  year.onchange=()=>{updateMonths();reset()};
  field('q').oninput=reset;
  topicField.onchange=()=>{location.hash='hotspot/daily'+(topicField.value?'/'+topicField.value:'')};
  field('clear').onclick=()=>{
    if(id){location.hash='hotspot/daily';return}
    for(const control of mount.querySelectorAll('input,select'))control.value='';
    updateMonths();reset();
  };
  out.onclick=e=>{
    if(e.target.closest('[data-dg-more]')){limit=days.length;draw()}
  };
  draw();
}
const api={render,select};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabDigestBrowser=api;
})(globalThis);
