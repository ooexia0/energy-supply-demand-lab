(() => {
  'use strict';
  const {topics,provinces}=window.LabKnowledgeContent;
  const {chapters,areas,additional,documents}=window.LabHandbook;
  const topicMap=new Map(topics.map(topic=>[topic.id,topic]));
  const provinceNames=provinces.map(province=>province[0]);
  const escape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const link=(route,label)=>'<a href="#knowledge'+(route?'/'+escape(route):'')+'">'+escape(label)+'</a>';
  const external=(url,label)=>'<a class="k-original" href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+escape(label)+' ↗</a>';
  const shortTitle=title=>title.replace(/^.{1,13}?\s*[|｜丨┃]\s*/,'');
  const list=value=>Array.isArray(value)?value:[value];
  const clean=value=>String(value).normalize('NFKC').toLowerCase().replace(/兆瓦时/g,'mwh').replace(/吉瓦时/g,'gwh').replace(/吉瓦/g,'gw').replace(/兆瓦/g,'mw').replace(/摄氏度|°c/g,'℃').replace(/％/g,'%').replace(/[−－]/g,'-');
  const match=(text,query)=>clean(query).trim().split(/\s+/).filter(Boolean).every(word=>text.includes(word));
  const entries=window.LabKnowledgeSources.items.map(source=>{
    const url=new URL(source.url);
    const key=url.searchParams.get('mid')+'-'+url.searchParams.get('idx');
    const [n,title,points]=window.LabKnowledgeFindings[key];
    return {...source,key,n,heading:title,points,extra:additional[n]||[],topics:new Set(source.tags),areas:new Set(source.regions),related:[]};
  });
  const byNumber=new Map(entries.map(s=>[s.n,s]));
  const byKey=new Map(entries.map(s=>[s.key,s]));
  const numbers=window.LabKnowledgeMeasurements.flatMap(([tag,n,period,indicator,unit,note,values])=>Object.entries(values).map(([place,value])=>({tag,n,period,indicator,unit,note,place,value})));
  function usedIn(chapter){
    return [...new Set([...chapter.sections.flatMap(section=>section[2]),...chapter.rows.flatMap(row=>list(row[3])),chapter.chart[4]])];
  }
  for(const [id,chapter] of Object.entries(chapters)){
    for(const n of usedIn(chapter)) byNumber.get(n).topics.add(id);
    for(const [label,period,fact,ids] of chapter.rows){
      for(const n of list(ids)) byNumber.get(n).related.push({label,period,fact,group:topicMap.get(id).title,route:id});
    }
  }
  areas.forEach((area,i)=>{
    for(const [label,period,fact,ids] of area.rows){
      for(const n of list(ids)){
        const s=byNumber.get(n);
        s.areas.add(provinceNames[i]);
        s.related.push({label,period,fact,group:provinceNames[i],route:'region-'+i});
      }
    }
  });
  for(const row of numbers) byNumber.get(row.n).topics.add(row.tag);
  for(const s of entries){
    const words=[s.heading,...s.points,...s.extra.flat(),...s.related.flatMap(row=>[row.label,row.period,row.fact]),s.title];
    for(const name of provinceNames) if(words.some(text=>text.includes(name)))s.areas.add(name);
    s.search=clean([...words,s.date,...s.areas,...Array.from(s.topics,t=>topicMap.get(t).title),...numbers.filter(row=>row.n===s.n).flatMap(row=>[row.indicator,row.place,row.value,row.unit,row.note])].join(' '));
  }

  const itemRoute=s=>'case-'+s.key;
  const cite=ids=>'<span class="h-citations">'+list(ids).map(n=>{
    const source=byNumber.get(n);
    return '<a title="'+escape(source.title+' · '+source.date)+'" href="#knowledge/'+itemRoute(source)+'">'+escape(shortTitle(source.title))+'</a>';
  }).join('')+'</span>';
  function crumbs(name){
    return '<nav class="k-crumb" aria-label="当前位置"><a href="#knowledge">知识专栏总览</a><span aria-hidden="true">/</span>'+link('cases','公众号实证案例库 (250篇)')+'<span aria-hidden="true">/</span><span>'+escape(name)+'</span></nav>';
  }
  function header(title,body,overline=''){
    return '<header class="k-lead">'+(overline?'<span>'+escape(overline)+'</span>':'')+'<h1>'+escape(title)+'</h1><p>'+escape(body)+'</p></header>';
  }
  function topLinks(){
    return '<nav class="h-tools" aria-label="研究专题与四层架构贯通">'+link('data','指标数据表')+link('regions','南方五省区')+link('sources','研究条目检索')+'<a href="#trends">现状趋势综论 ↗</a><a href="#graph">领域知识图谱 ↗</a><a href="#literature">文献与参数库 ↗</a><a href="#tools">定量回测工具 ↗</a></nav>';
  }
  const provinceNav=()=>'<nav class="k-provs" aria-label="省区">'+provinces.map((p,i)=>link('region-'+i,p[0])).join('')+'</nav>';
  const topicNav=()=>'<nav class="k-provs" aria-label="分析专题">'+topics.map(t=>link(t.id,t.title)).join('')+'</nav>';
  function table(title,rows,cols=['指标或研究问题','样本期与范围','数据与口径']){
    return '<section class="h-panel"><h2>'+escape(title)+'</h2><div class="k-tablewrap"><table class="h-table"><thead><tr>'+cols.map(c=>'<th scope="col">'+escape(c)+'</th>').join('')+'<th scope="col">资料</th></tr></thead><tbody>'+rows.map(([label,period,fact,source])=>'<tr><th scope="row">'+escape(label)+'</th><td>'+escape(period)+'</td><td>'+escape(fact)+'</td><td>'+cite(source)+'</td></tr>').join('')+'</tbody></table></div></section>';
  }
  function chart([title,unit,data,note,source]){
    const max=Math.max(...data.map(d=>d[1]));
    return '<figure class="h-figure"><figcaption><strong>'+escape(title)+'</strong><span>'+escape(unit)+'</span></figcaption><div class="h-bars">'+data.map(([label,v])=>'<div class="h-bar"><span>'+escape(label)+'</span><span class="h-track" aria-hidden="true"><i style="width:'+Math.max(0,v/max*100)+'%"></i></span><b>'+escape(v)+'</b></div>').join('')+'</div><p>'+escape(note)+'</p>'+cite(source)+'</figure>';
  }
  function card(s){
    const supplements=s.extra.length?'<details class="h-extra"><summary>更多数据与口径（'+s.extra.length+'项）</summary>'+s.extra.map(([h,p])=>'<div><b>'+escape(h)+'</b><p>'+escape(p)+'</p></div>').join('')+'</details>':'';
    return '<article class="h-card" data-entry="'+s.key+'"><h3>'+link(itemRoute(s),s.heading)+'</h3><ul>'+s.points.map(point=>'<li>'+escape(point)+'</li>').join('')+'</ul>'+supplements+'<footer><time datetime="'+s.date+'">'+s.date+'</time>'+external(s.url,s.title)+link(itemRoute(s),'条目详情')+'</footer></article>';
  }
  function collection(mount,id,items){
    const el=mount.querySelector('#'+id);
    const out=el.querySelector('.h-entrylist'),btn=el.querySelector('button');
    let full=false;
    function paint(){
      out.innerHTML=(full?items:items.slice(0,5)).map(card).join('');
      btn.hidden=items.length<=5;
      btn.textContent=full?'收起后续条目':'展开其余 '+(items.length-5)+' 条';
      btn.setAttribute('aria-expanded',String(full));
    }
    btn.addEventListener('click',()=>{full=!full;paint();if(!full)el.scrollIntoView({block:'start'});});
    paint();
  }
  function collectionShell(id,title,count){
    return '<section id="'+id+'" class="h-collection"><h2>'+escape(title)+' <small>'+count+' 条</small></h2><div class="h-entrylist"></div><button type="button" class="h-more" aria-expanded="false" hidden></button></section>';
  }
  function home(mount){
    const source=byNumber.get(65);
    const highlights=[
      ['五省区现货价格','2026年5月24—31日','广东527.9、海南459.4、贵州392.4、广西317.8、云南262.9元/兆瓦时。可在同一张表查到全部25个市场的周均价及价格分布。',69],
      ['温度与用电','海南，夏季同月','每升温1℃，日均负荷约增6.7%。广东在控制辐照后，夏夜升温1℃负荷约增9%。',59],
      ['汛末西电','广东，2026年10月上半月','平均受电23.2吉瓦，同比少7.8吉瓦；近30天凌晨0—5时受电同比少约8.4吉瓦。',65],
      ['燃料与晚峰电价','广东，22个月样本','进口现货LNG此前30天均价每升1美元/MMBtu，晚峰实时均价对应高约24元/兆瓦时，午间约10元/兆瓦时。',32],
      ['连续顶峰的保障','贵州，2025年上半年','电煤供应3906万吨，统调火电存煤1183万吨，披露时可支撑30天以上。',125],
      ['实发恢复滞后','20次风机覆冰过程','覆冰天气持续时间中位数为13小时，风电低出力为37.5小时。评估顶峰能力需覆盖融冰恢复期。',18]
    ];
    mount.innerHTML='<div class="labk">'+
      '<header class="k-mast"><div class="k-mastcopy"><h1>公众号供需实证案例库（'+entries.length+' 篇）</h1><p>完整恢复以往版本沉淀的 '+entries.length+' 篇行业公众号供需实证分析资料，按 10 个核心研究问题系统整理，涉及负荷、燃料、来水、风光出力和省间交换如何共同改变电力平衡。每个专题列出关键数值、计算方法和适用条件。</p><div class="k-actions">'+link('data','查指标数据')+link('sources','检索研究条目')+link('regions','看南方五省区')+'</div></div>'+
      '<section class="k-cover h-feature"><div class="k-coverlabel">广东与云南 · 汛末供需变化</div><strong>粤滇日前价差由正转负</strong><div class="h-pair"><div><b>264</b><span>2026年7月</span></div><div><b>−14</b><span>10月上半月</span></div></div><p>广东减云南，元/兆瓦时</p>'+link(itemRoute(source),'查看受电、来水与负荷 →')+'</section></header>'+
      '<section class="h-index"><h2>按研究问题查阅</h2><div class="k-topicgrid">'+topics.map(t=>'<a class="k-topic" href="#knowledge/'+t.id+'"><strong>'+escape(t.title)+'</strong><span>'+escape(chapters[t.id].headline)+'</span></a>').join('')+'</div></section>'+
      table('供需研究常用数据',highlights,['研究问题','地区或时段','结果'])+
      '<section class="h-index"><h2>南方五省区</h2>'+provinceNav()+'</section>'+
      '<section class="h-panel h-scope"><h2>资料范围</h2><p>选取大地量子公众号2019年1月以来与能源电力供需有关的资料，收录截至2026年12月6日的'+entries.length+'篇。每个研究条目注明样本期、统计范围和原文链接，部分交易规则附正式文件。</p>'+topLinks()+'</section></div>';
  }
  function topicPage(mount,t){
    const g=chapters[t.id];
    const featured=usedIn(g), ranked=[...new Set([...g.chart.slice(4),...featured])];
    const rows=[...ranked.map(n=>byNumber.get(n)),...entries.filter(s=>s.topics.has(t.id)&&!ranked.includes(s.n))];
    mount.innerHTML='<article class="labk">'+crumbs(t.title)+header(t.title,g.headline)+
      topLinks()+'<div class="h-reading"><div><div class="h-prose">'+g.sections.map(([h,p,refs])=>'<section><h2>'+escape(h)+'</h2><p>'+escape(p)+'</p>'+cite(refs)+'</section>').join('')+'</div></div>'+
      '<aside>'+chart(g.chart)+'<section class="k-note"><h2>研究所需数据</h2><p>'+escape(t.data)+'</p>'+link('data-'+t.id,'查本专题指标 →')+'</section></aside></div>'+
      table(g.table,g.rows)+'<section class="h-method"><h2>'+escape(g.method[0])+'</h2><strong>'+escape(g.method[1])+'</strong><p>'+escape(g.method[2])+'</p>'+cite(t.id==='storage'?70:t.id==='carbon'?14:featured.slice(0,2))+'</section>'+
      '<section class="h-panel"><h2>复现分析</h2><ol class="k-steps">'+t.steps.map(([h,p])=>'<li><b>'+escape(h)+'</b><p>'+escape(p)+'</p></li>').join('')+'</ol><p class="h-footnote">'+escape(t.check)+'</p></section>'+
      collectionShell('h-topic-cases','相关研究条目',rows.length)+'<div class="h-tools">'+link('sources-'+t.id,'按年份或关键词筛选本专题')+'</div>'+topicNav()+'</article>';
    collection(mount,'h-topic-cases',rows);
  }
  function regions(mount,i){
    if(i===undefined){
      mount.innerHTML='<div class="labk">'+crumbs('南方五省区')+header('南方五省区','广东、海南以负荷和气电为主要变量，云南、贵州、广西以来水、电煤和外送为主要变量。各省区列出历史实绩、样本期和运行案例。')+topLinks()+
        '<div class="k-regions">'+areas.map((a,j)=>'<article class="k-region"><div class="k-regionhead"><h2>'+link('region-'+j,a.title)+'</h2></div><p>'+escape(a.intro)+'</p><h3>'+escape(a.rows[0][0])+' · '+escape(a.rows[0][1])+'</h3><p>'+escape(a.rows[0][2])+'</p>'+cite(a.rows[0][3])+'<div class="h-tools">'+link('region-'+j,'查看数据与研究条目 →')+'</div></article>').join('')+'</div></div>';return;
    }
    const area=areas[i],name=provinceNames[i],ids=[...new Set(area.rows.flatMap(r=>list(r[3])))];
    const items=[...ids.map(n=>byNumber.get(n)),...entries.filter(s=>s.areas.has(name)&&!ids.includes(s.n))];
    mount.innerHTML='<article class="labk">'+crumbs(name)+header(area.title,area.intro)+provinceNav()+table(name+'供需指标与案例',area.rows)+'<section class="h-method"><h2>分时研判方法</h2><p>'+escape(area.steps)+'</p></section>'+collectionShell('h-province-cases',name+'相关研究条目',items.length)+topLinks()+'</article>';
    collection(mount,'h-province-cases',items);
  }
  function detail(mount,s){
    const stats=numbers.filter(row=>row.n===s.n);
    const ref=documents[s.n]||[];
    mount.innerHTML='<article class="labk">'+crumbs('研究条目')+'<header class="k-lead"><span>研究条目 · <time>'+s.date+'</time></span><h1>'+escape(s.heading)+'</h1></header>'+
      '<div class="h-datum-body">'+s.points.map(p=>'<p>'+escape(p)+'</p>').join('')+'</div>'+
      (s.extra.length?'<section class="h-prose h-detail-extra">'+s.extra.map(([h,p])=>'<section><h2>'+escape(h)+'</h2><p>'+escape(p)+'</p></section>').join('')+'</section>':'')+
      (s.n===69?weeklyTables(stats):stats.length?'<section class="h-panel"><h2>指标明细</h2>'+metricTable(stats,false)+'</section>':'')+
      (s.related.length?'<section class="h-panel"><h2>在专题与省区分析中的应用</h2><dl class="h-extracts">'+s.related.map(row=>'<div><dt>'+escape(row.label)+' · '+escape(row.period)+'</dt><dd>'+escape(row.fact)+' '+link(row.route,row.group+' →')+'</dd></div>').join('')+'</dl></section>':'')+
      '<section class="h-panel"><h2>资料出处</h2><p>大地量子 TerraQuanta · <time>'+s.date+'</time></p>'+external(s.url,s.title)+(ref.length?'<h3>相关文件</h3><ul>'+ref.map(([label,url])=>'<li>'+external(url,label)+'</li>').join('')+'</ul>':'')+'</section>'+
      '<nav class="k-provs">'+Array.from(s.topics,id=>link(id,topicMap.get(id).title)).join('')+'</nav>'+topLinks()+'</article>';
  }
  const options=values=>values.map(([id,label])=>'<option value="'+escape(id)+'">'+escape(label)+'</option>').join('');
  function weeklyTables(stats){
    function pivot(title,names,labels,note){
      const values=names.map(name=>new Map(stats.filter(r=>r.indicator===name).map(r=>[r.place,r.value])));
      return '<section class="h-panel"><h2>'+escape(title)+'</h2><p>'+escape(note)+'</p><div class="k-tablewrap"><table class="h-table h-weekly"><thead><tr><th scope="col">观察区</th>'+labels.map(label=>'<th scope="col">'+escape(label)+'</th>').join('')+'</tr></thead><tbody>'+Array.from(values[0].keys(),place=>'<tr><th scope="row">'+escape(place)+'</th>'+values.map(v=>'<td class="h-numeric">'+escape(v.get(place))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></section>';
    }
    return pivot('25个观察区的现货价格分布',['现货周均价','现货价格第25百分位','现货价格第75百分位'],['周均价','第25百分位','第75百分位'],'2026年5月24—31日，单位为元/兆瓦时。两列百分位之间覆盖样本中间50%的价格。')+
      pivot('两小时与四小时峰谷价差',['2小时平均峰谷价差','4小时平均峰谷价差'],['两小时价差','四小时价差'],'单位为元/兆瓦时。按两小时价差选出最高和最低各三个观察区。安徽有6个有效日，其余五地各8日。');
  }
  const selects=topics.map(t=>[t.id,t.title]);
  function catalogue(mount,pre){
    const groupNames=[...new Set(entries.flatMap(s=>[...s.areas]))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    const years=[...new Set(entries.map(s=>s.date.slice(0,4)))].sort().reverse();
    mount.innerHTML='<div class="labk">'+crumbs('研究条目检索')+header('研究条目检索','在'+entries.length+'个条目可按关键词、地区和年份检索，结果列出每条资料的主要结论。')+topLinks()+
      '<form class="k-filters" role="search"><label>检索知识与数据<input type="search" name="q" placeholder="输入关键词或数值，如 覆冰、527.9"></label><label>专题<select name="tag"><option value="">全部专题</option>'+options(selects)+'</select></label><label>地区<select name="area"><option value="">全部地区</option>'+options(groupNames.map(g=>[g,g]))+'</select></label><label>发表年份<select name="year"><option value="">全部年份</option>'+options(years.map(y=>[y,y]))+'</select></label></form><div class="k-results" aria-live="polite"></div><div class="h-entrylist"></div><div class="k-pages"></div></div>';
    const form=mount.querySelector('form'),out=mount.querySelector('.h-entrylist'),status=mount.querySelector('.k-results'),pages=mount.querySelector('.k-pages');
    let page=0;const size=12;
    if(topicMap.has(pre))form.elements.tag.value=pre;
    function show(){
      const {q,tag,area,year}=form.elements;
      const selected=entries.filter(s=>(!tag.value||s.topics.has(tag.value))&&(!area.value||s.areas.has(area.value))&&(!year.value||s.date.startsWith(year.value))&&match(s.search,q.value));
      const count=Math.ceil(selected.length/size);
      page=Math.max(0,Math.min(page,count-1));
      status.textContent='共 '+selected.length+' 条'+(selected.length?' · 按发表日期从近到远排列':'');
      out.innerHTML=selected.length?selected.slice(page*size,(page+1)*size).map(card).join(''):'<p class="k-empty">没有匹配的条目。可缩短关键词或放宽地区、年份。</p>';
      pages.innerHTML=count>1?'<button type="button" data-dir="-1"'+(page===0?' disabled':'')+'>上一页</button><span>第 '+(page+1)+' / '+count+' 页</span><button type="button" data-dir="1"'+(page>=count-1?' disabled':'')+'>下一页</button>':'';
    }
    form.addEventListener('submit',e=>e.preventDefault());
    form.addEventListener('input',()=>{page=0;show();});
    pages.addEventListener('click',e=>{const btn=e.target.closest('[data-dir]');if(btn){page+=Number(btn.dataset.dir);show();status.scrollIntoView({block:'start'});}});
    show();
  }
  function metricTable(items,withLink=true){
    return '<div class="k-tablewrap"><table class="h-table h-metrics"><thead><tr>'+['指标','地区或对象','数值','单位','样本期','统计口径',...(withLink?['资料']:[])].map(h=>'<th scope="col">'+h+'</th>').join('')+'</tr></thead><tbody>'+items.map(r=>'<tr><th scope="row">'+escape(r.indicator)+'</th><td>'+escape(r.place)+'</td><td class="h-numeric">'+escape(r.value)+'</td><td>'+escape(r.unit)+'</td><td>'+escape(r.period)+'</td><td>'+escape(r.note)+'</td>'+(withLink?'<td>'+cite(r.n)+'</td>':'')+'</tr>').join('')+'</tbody></table></div>';
  }
  function download(items){
    const lines=[['专题','指标','地区或对象','数值','单位','样本期','口径','来源标题','来源发布日期','来源网址'],...items.map(r=>{
      const s=byNumber.get(r.n);return [topicMap.get(r.tag).title,r.indicator,r.place,r.value,r.unit,r.period,r.note,s.title,s.date,s.url];
    })];
    const csv='\uFEFF'+lines.map(row=>row.map(v=>'"'+String(v).replace(/"/g,'""')+'"').join(',')).join('\r\n');
    const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8;'}));
    const a=document.createElement('a');a.href=url;a.download='供需分析知识-指标数据.csv';document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),2000);
  }
  function dataPage(mount,pre){
    mount.innerHTML='<div class="labk">'+crumbs('指标数据表')+header('指标数据表','研究条目中引用的数值，每行一个地区、时段或情景。导出的 CSV 含数值、单位、口径说明和原文链接。')+topLinks()+
      '<form class="k-filters h-datafilters" role="search"><label>查指标或地区<input type="search" name="q" placeholder="例如 广东 受电、2026年2月、绿电"></label><label>专题<select name="tag"><option value="">全部专题</option>'+options(selects)+'</select></label><button type="button" class="h-more">导出当前数据 CSV</button></form><div class="k-results" aria-live="polite"></div><div class="h-datalist"></div></div>';
    const form=mount.querySelector('form'),out=mount.querySelector('.h-datalist'),status=mount.querySelector('.k-results'),button=form.querySelector('button');
    let selected=[];
    if(topicMap.has(pre))form.elements.tag.value=pre;
    function show(){
      const {q,tag}=form.elements;
      selected=numbers.filter(r=>(!tag.value||tag.value===r.tag)&&match(clean([r.indicator,r.unit,r.note,r.place,r.period,r.value,topicMap.get(r.tag).title,byNumber.get(r.n).title].join(' ')),q.value));
      button.disabled=!selected.length;status.textContent='共 '+selected.length+' 条指标值';
      out.innerHTML=selected.length?metricTable(selected):'<p>没有匹配的指标，可放宽关键词或改选专题。</p>';
    }
    form.addEventListener('submit',e=>e.preventDefault());form.addEventListener('input',show);button.addEventListener('click',()=>download(selected));show();
  }
  window.LabKnowledge={render(mount,route=''){
    if(topicMap.has(route)) topicPage(mount,topicMap.get(route));
    else if(route==='regions') regions(mount);
    else if(/^region-[0-4]$/.test(route)) regions(mount,Number(route.slice(7)));
    else if(route==='sources'||route.startsWith('sources-')) catalogue(mount,route.slice(8));
    else if(route==='data'||route.startsWith('data-')) dataPage(mount,route.slice(5));
    else if(route.startsWith('case-')&&byKey.has(route.slice(5))) detail(mount,byKey.get(route.slice(5)));
    else home(mount);
  }};
})();
