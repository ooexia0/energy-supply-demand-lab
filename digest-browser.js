/* 专题关联使用热点编号。标签、工程阶段和收录日是独立条件。 */
(function(root){
'use strict';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const unique=items=>[...new Set(items.filter(Boolean))];
const options=(values,label)=>'<option value="">'+esc(label)+'</option>'+
  values.map(v=>'<option value="'+esc(v)+'">'+esc(v)+'</option>').join('');
// 同一条可有多个主题。地域、流向和时段等原词保留原义，不猜测主题。
const taxonomy={
  '电力供需与保供':["电力供需","保供"],
  '电源电网与装备':["电力工程","电网与电力装备","水电"],
  '新能源、储能与氢能':["新能源","新能源与转型","储能与氢能"],
  '电力市场与价格':["电力市场","电力市场与价格"],
  '电碳与绿证':["电碳与绿证","绿电交易"],
  '算力与数字用能':["算力与AI用电","算电协同"],
  '燃料供需与价格':["煤炭","原油","天然气"],
  '国际运输与地缘':["霍尔木兹海峡","油气与地缘","航运"],
  '政策与规划':["政策"]
};
const themes=Object.keys(taxonomy);
const provinces=new Set('河北 山西 辽宁 吉林 黑龙江 江苏 浙江 安徽 福建 江西 山东 河南 湖北 湖南 广东 海南 四川 贵州 云南 陕西 甘肃 青海 台湾'.split(' '));
const localNames=new Map([
  ['北京市','北京'],['天津市','天津'],['上海市','上海'],['重庆市','重庆'],
  ['内蒙古自治区','内蒙古'],['新疆维吾尔自治区','新疆'],['西藏自治区','西藏'],
  ['广西壮族自治区','广西'],['宁夏回族自治区','宁夏'],
  ...Array.from(provinces,name=>[name+'省',name])
]);
function regions(raw){
  const labels=String(raw||'').split(/[、·，,；;]/).map(x=>x.trim()).filter(Boolean);
  return labels.length?unique(labels.map(x=>localNames.get(x)||x)):['未标明'];
}
function select(days,filters){
  const q=String(filters.q||'').trim().normalize('NFKC').toLowerCase();
  const terms=new Set((filters.themes||[]).flatMap(name=>taxonomy[name]||[]));
  const rows=[];
  for(const day of days){
    if(!day.date.startsWith(filters.month||filters.year||''))continue;
    if(filters.from&&day.date<filters.from||filters.to&&day.date>filters.to)continue;
    const items=day.items.filter(it=>{
      if(filters.topic&&it.hotspot!==filters.topic)return false;
      if(terms.size&&!it.topics?.some(t=>terms.has(t)))return false;
      if(filters.region&&!regions(it.region).includes(filters.region))return false;
      if(filters.tag&&!it.topics?.includes(filters.tag))return false;
      if(filters.stage==='ALL_ENG'?!it.projectStage:filters.stage&&filters.stage!==it.projectStage)return false;
      return !q||[it.title,it.summary,it.region,...it.topics||[],
        ...(it.sources||[]).map(s=>s.publisher+' '+s.title)].join(' ').normalize('NFKC').toLowerCase().includes(q);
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
  const areas=unique(items.flatMap(it=>regions(it.region))).sort((a,b)=>a.localeCompare(b,'zh-CN'));
  const goBack='<a data-dg-return hidden></a>';
  mount.innerHTML='<section class="hs" aria-label="全部收录动态"><nav class="hs-crumb"><a href="#hotspot">供需动态</a><span>/</span>全部收录动态　'+goBack+'</nav>'+
    '<header class="section-intro"><h1>全部收录动态</h1><p>按收录日排列。原文公开时间见各条出处。</p></header>'+
    '<div class="gov-digest-toolbar"><div class="gov-digest-stats"><span>共收录 <strong>'+items.length+'</strong> 条</span>'+
    '<span>匹配 <strong data-dg-count aria-live="polite"></strong> 条</span>'+
    '<button type="button" class="gov-filter-pill" data-dg-clear>清空全部条件</button></div>'+
    '<button type="button" data-dg-toggle aria-expanded="false" aria-controls="dg-filters">筛选动态</button>'+
    '<div id="dg-filters"><div class="gov-digest-pills dg-themes" aria-label="主题可多选"><span>主题 · 任一匹配</span>'+
    themes.map(t=>'<button type="button" class="gov-filter-pill" data-dg-theme="'+esc(t)+'" aria-pressed="false">'+esc(t)+'</button>').join('')+'</div>'+
    '<div class="dg-fields"><label>关联专题<select data-dg-topic>'+options([],'全部专题')+
    topics.map(t=>'<option value="'+esc(t.id)+'">'+esc(t.short||t.title)+'</option>').join('')+'</select></label>'+
    '<label>原标签<select data-dg-tag>'+options(tags,'全部标签')+'</select></label>'+
    '<label>地区<select data-dg-region>'+options(areas,'全部地区')+'</select></label>'+
    '<label>工程阶段<select data-dg-stage><option value="">不限阶段</option><option value="ALL_ENG">已标阶段</option>'+
    unique(items.map(it=>it.projectStage)).map(s=>'<option>'+esc(s)+'</option>').join('')+'</select></label>'+
    '</div><div class="dg-fields dg-time"><label>收录年份<select data-dg-year>'+options(years,'全部年份')+'</select></label>'+
    '<label>收录月份<select data-dg-month>'+options(months,'全部月份')+'</select></label>'+
    '<label>起始日<input data-dg-from type="date"></label><label>截止日<input data-dg-to type="date"></label></div></div>'+
    '<input type="search" class="gov-digest-input" data-dg-q placeholder="标题、摘要、地区、机构或原标签" aria-label="检索收录动态"></div>'+
    '<div data-dg-results></div></section>';
  if(root.LabReading)mount.querySelector('.hs').classList.add('ls-archive');
  const field=k=>mount.querySelector('[data-dg-'+k+']');
  const topicField=field('topic'),month=field('month'),year=field('year'),out=field('results');
  topicField.value=id||'';
  const chosen=new Set();
  const buttons=mount.querySelectorAll('[data-dg-theme]');
  let limit=25;
  function draw(){
    const filters=Object.fromEntries(['q','tag','month','year','topic','stage','region','from','to'].map(k=>[k,field(k).value]));
    filters.themes=[...chosen];
    const related=topics.find(t=>t.id===filters.topic);
    const summary=[related?.short||related?.title,...filters.themes,filters.tag,filters.region,
      filters.stage==='ALL_ENG'?'已标阶段':filters.stage,filters.month||filters.year,
      filters.from&&'自 '+filters.from,filters.to&&'至 '+filters.to].filter(Boolean);
    const toggle=field('toggle');
    toggle.textContent=toggle.getAttribute('aria-expanded')==='true'?'收起筛选条件':
      summary.length?'筛选 · '+summary.join(' / '):'筛选主题、专题、地区与日期';
    field('return').hidden=!related;
    if(related){
      field('return').href='#hotspot/'+related.id;
      field('return').textContent='返回'+(related.short||related.title)+' →';
    }
    if(filters.from&&filters.to&&filters.from>filters.to){
      field('count').textContent='—';
      out.innerHTML='<p class="hs-sub" role="alert">起始日不能晚于截止日。</p>';
      return;
    }
    const filtered=select(days,filters);
    field('count').textContent=filtered.reduce((n,d)=>n+d.items.length,0);
    if(filtered.length&&root.LabReading){
      root.LabReading.list(out,filtered,limit,items.length);
      return;
    }
    out.innerHTML=filtered.length?'<p class="gov-digest-match">覆盖 '+filtered.length+' 个收录日'+
      (limit<filtered.length?'，先显示最近 '+limit+' 日。':'。')+'</p>'+digestDays(filtered.slice(0,limit),topics)+
      (filtered.length>limit?'<div class="gov-digest-more"><button type="button" class="s2-btn" data-dg-more>展开其余 '+(filtered.length-limit)+' 个收录日</button></div>':''):
      '<p class="hs-sub">没有符合条件的动态，请调整筛选条件。</p>';
  }
  field('toggle').onclick=()=>{
    const button=field('toggle');
    button.setAttribute('aria-expanded',String(button.getAttribute('aria-expanded')!=='true'));
    draw();
  };
  const reset=()=>{limit=25;draw()};
  const updateMonths=()=>{month.innerHTML=options(months.filter(m=>m.startsWith(year.value)),'全部月份')};
  for(const control of [field('stage'),field('tag'),field('region')])control.onchange=reset;
  for(const button of buttons)button.onclick=()=>{
    const name=button.dataset.dgTheme;
    if(chosen.has(name))chosen.delete(name);else chosen.add(name);
    button.setAttribute('aria-pressed',String(chosen.has(name)));reset();
  };
  const clearDates=()=>{field('from').value=field('to').value=''};
  year.onchange=()=>{clearDates();updateMonths();reset()};
  month.onchange=()=>{clearDates();reset()};
  for(const key of ['from','to'])field(key).onchange=()=>{year.value='';updateMonths();reset()};
  field('q').oninput=reset;
  topicField.onchange=()=>{
    history.replaceState(history.state,'','#hotspot/daily'+(topicField.value?'/'+topicField.value:''));
    reset();
  };
  field('clear').onclick=()=>{
    if(topicField.value){location.hash='hotspot/daily';return}
    chosen.clear();
    for(const button of buttons)button.setAttribute('aria-pressed','false');
    for(const control of mount.querySelectorAll('input,select'))control.value='';
    updateMonths();reset();
  };
  out.onclick=e=>{
    if(e.target.closest('[data-dg-more]')){
      const before=limit;
      limit=root.LabReading?limit+25:days.length;draw();
      out.querySelector?.('[data-story="'+before+'"]')?.focus({preventScroll:true});
    }
  };
  draw();
}
const api={render,select,themes,regions};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabDigestBrowser=api;
})(globalThis);
