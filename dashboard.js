(() => {
  'use strict';
  const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = v => Number(v).toLocaleString('zh-CN',{maximumFractionDigits:2});
  const link = (page,id) => '#'+page+'/'+encodeURIComponent(id);
  const validSeries = s => Array.isArray(s.points) && s.points.length && Number.isFinite(s.points.at(-1).value);
  const dayLabel = d => /^\d{4}-\d{2}-\d{2}/.test(d||'') ? Number(d.slice(5,7))+'月'+Number(d.slice(8,10))+'日' : (d||'');
  const order = ['石油','天然气','煤炭'];
  function sparkline(points, color) {
    const values=points.slice(-18).map(p=>p.value);
    if(values.length<2) return '<span class="db-single">仅一期</span>';
    const low=Math.min(...values),high=Math.max(...values);
    const x=i=>3+96*i/(values.length-1), y=v=>29-(v-low)/(high-low||1)*23;
    const line=values.map((v,i)=>(i?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1)).join(' ');
    return '<svg viewBox="0 0 102 34" aria-hidden="true"><path d="'+line+' L99,33 L3,33Z" fill="'+color+'" opacity=".09"/><path d="'+line+'" fill="none" stroke="'+color+'" stroke-width="1.7" stroke-linejoin="round"/><circle cx="99" cy="'+y(values.at(-1))+'" r="2.1" fill="'+color+'"/></svg>';
  }
  function priority(s) {
    const title=s.name.toLowerCase();
    if(/布伦特|brent/.test(title)) return 0;
    if(/henry|亨利|ttf/.test(title))return 1;
    if(/动力煤|普通混煤|液化天然气|原煤|原油|全球石油|全球煤炭/.test(title))return 2;
    return 3;
  }
  function featured(series) {
    const sorted=[...series].sort((a,b)=>priority(a)-priority(b)||String(b.points.at(-1).period).localeCompare(String(a.points.at(-1).period)));
    const chosen=[];
    for(const kind of order){
      const s=sorted.find(v=>v.commodity===kind);
      if(s)chosen.push(s);
    }
    for(const s of sorted){if(chosen.length>=3)break;if(!chosen.includes(s))chosen.push(s);}
    return chosen;
  }
  function signalRow(s,i) {
    const last=s.points.at(-1), previous=s.points.at(-2);
    const delta=previous&&previous.value!==0?(last.value/previous.value-1)*100:null;
    const sign=delta===null?'':delta>0?'+':'';
    const colors=['#69e8d0','#f2bd78','#90bcf4'];
    const change=delta===null?'仅一期':('较上期 '+sign+number(delta)+'%');
    return '<a class="db-signal" href="'+link('energy',s.id)+'"><div class="db-signal-name"><span class="db-resource-dot" style="--c:'+colors[i%3]+'"></span><strong>'+escape(s.name)+'</strong><span class="db-frequency">'+escape(s.frequency)+'</span></div><div class="db-reading"><div><b>'+number(last.value)+'</b><small>'+escape(s.unit)+'</small></div>'+sparkline(s.points,colors[i%3])+'</div><div class="db-meta"><span>'+escape(last.period)+'</span><span>'+escape(change)+'</span></div></a>';
  }
  function market(root, series) {
    let scope='global', kind='price';
    const draw=()=>{
      const relevant=series.filter(s=>s.scope===scope&&s.kind===kind&&validSeries(s));
      root.innerHTML='<div class="db-cardhead"><div class="db-kicker"><i></i>能源市场</div><h2>供给与价格</h2></div>'+
        '<div class="db-market-filters"><div role="group" aria-label="市场范围">'+[['global','全球'],['china','中国']].map(([key,label])=>'<button data-scope="'+key+'" aria-pressed="'+(key===scope)+'">'+label+'</button>').join('')+'</div><div role="group" aria-label="监测类型">'+[['price','价格'],['supply','供给']].map(([key,label])=>'<button data-kind="'+key+'" aria-pressed="'+(key===kind)+'">'+label+'</button>').join('')+'</div></div>'+
        '<div class="db-signals">'+(relevant.length?featured(relevant).map(signalRow).join(''):'<p class="db-empty">该范围暂无已核实序列。</p>')+'</div><a href="#energy" class="db-all">查看全部指标与来源 <span>↗</span></a>';
    };
    root.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.dataset.scope)scope=b.dataset.scope;
      if(b.dataset.kind)kind=b.dataset.kind;
      const selector=b.dataset.scope?'[data-scope="'+scope+'"]':'[data-kind="'+kind+'"]';
      draw();root.querySelector(selector)?.focus({preventScroll:true});
    });draw();
  }
  function policyHighlights(data) {
    const items=(data.items||[]).filter(p=>p.reviewStatus==='reviewed'&&p.relevance!=='low').sort((a,b)=>b.date.localeCompare(a.date)).slice(0,3);
    const names=Object.fromEntries((data.categories||[]).map(c=>[c.id,c.label]));
    return items.map(p=>'<a class="db-policy" href="'+link('policy',p.id)+'"><div><span>'+escape(names[p.category]||'国家政策')+'</span><time>'+escape(p.date)+'</time></div><h3>'+escape(p.title)+'</h3><p>'+escape(p.analysis?.macro ? p.analysis.macro.split('。')[0]+'。' : p.impact)+'</p><b>五维研判与解读 <i>↗</i></b></a>').join('');
  }
  function todayStrip(data) {
    const day=(data.digest?.days||[])[0];
    const topic=(data.hotspots?.topics||[]).find(t=>t.status==='持续跟踪')||(data.hotspots?.topics||[])[0];
    if(!day&&!topic) return '';
    return '<div class="db-today" role="region" aria-label="今日动态">'+
      (day?'<a class="db-today-news" href="#hotspot/daily"><span class="db-today-label">每日动态 · '+escape(dayLabel(day.date))+' · '+day.items.length+' 条</span><strong>'+escape(day.items[0]?.title||'')+'</strong></a>':'')+
      (topic?'<a class="db-today-topic" href="#hotspot/'+escape(topic.id)+'"><span class="db-today-label">正在跟踪</span><strong>'+escape(topic.short||topic.title)+'</strong><i aria-hidden="true">→</i></a>':'')+'</div>';
  }
  function renderTopicBody(topic, topics, idx) {
    const lead=String(topic.dek||'').split('。').slice(0,2).join('。').trim()+'。';
    const tabs=topics.length>1?'<div class="db-topic-tabs" role="tablist" aria-label="切换热点研判专题">'+topics.map((t,i)=>'<button type="button" data-home-topic="'+i+'" aria-pressed="'+(i===idx)+'">'+escape(t.short||t.title)+'</button>').join('')+'</div>':'';
    return '<div class="db-topic-copy">'+tabs+'<div class="db-topic-kicker">热点研判 · '+escape(topic.status)+' · 更新于 '+escape(topic.updated)+'</div><h2><a href="#hotspot/'+escape(topic.id)+'">'+escape(topic.title)+'</a></h2><p>'+escape(lead)+'</p>'+
      '<ol class="db-topic-points">'+(topic.judgments||[]).map(j=>'<li>'+escape(j.head)+'</li>').join('')+'</ol><a class="db-topic-more" href="#hotspot/'+escape(topic.id)+'">阅读专题研判与情景测算 →</a></div><div class="hs-stats db-topic-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div>';
  }
  function topicCard(data) {
    const topics=data.hotspots?.topics||[];
    if(!topics.length) return '';
    return '<section class="db-topic" id="home-hotspot">'+renderTopicBody(topics[0],topics,0)+'</section>';
  }
  function researchPick() {
    const count=window.LabKnowledgeSources?.items?.length||0;
    return '<section class="db-pick"><div class="db-pick-kicker">研究专题 · 广东与云南</div><h3>汛末来水转枯，粤滇日前价差由正转负</h3>'+
      '<div class="db-pick-pair"><div><b>264</b><span>2026年7月</span></div><div><b>−14</b><span>10月上半月</span></div></div><p>广东减云南的日前均价差，元/兆瓦时。同期广东受电同比少 7.8 吉瓦，云南外送转弱。</p>'+
      '<div class="db-pick-links"><a href="#knowledge/case-2247497265-1">查看受电、来水与负荷 →</a><a href="#knowledge">全部 10 个研究专题'+(count?'（'+count+' 篇资料）':'')+' →</a></div></section>';
  }
  function render(main,tools,art,toolCard,focus) {
    const data=window.LabIntelData||{policies:{},energy:{},provinces:{},views:{}};
    const series=data.energy.series||[];
    const dates=[data.policies,data.energy,data.provinces].map(d=>d.sync?.lastSuccess||d.asOf||'').filter(Boolean).sort();
    if(data.views?.updated) dates.push(data.views.updated);
    dates.sort();
    const coreTools=tools.filter(t=>t.tier==='step2');
    const homeTools=coreTools.length?coreTools:tools.slice(0,4);
    main.innerHTML='<div class="db-observatory"><div class="db-wrap"><header class="db-intro"><div><div class="db-eyebrow"><i></i>公开数据研究</div><h1>能源电力供需<em>研究平台</em></h1><p>跟踪全球 35 个主要经济体与国内 31 省区用电需求、全球能源电力与电气化率、全国分省发电、燃料量价、电网与算力/降温采暖负荷、国家政策与各方观点，研判能源事件与战略转型对电力供需的影响。</p><nav class="public-shortcuts" aria-label="常用入口"><a href="#demand">全球各国用电 ↗</a><a href="#demand/cn">国内31省用电 ↗</a><a href="#world">全球各国能源 ↗</a><a href="#world/elec">各国电气化率 ↗</a><a href="#overview/south">南方五省区 ↗</a><a href="#load/dc">数据中心负荷 ↗</a><a href="#load/hvac">降温采暖负荷 ↗</a><a href="#supply">气象度日与保供 ↗</a><a href="#trends">现状与趋势综论 ↗</a><a href="#graph">领域知识图谱 ↗</a><a href="#literature">文献与参数库 ↗</a><a href="#tools/weather-norm">气象还原回测 ↗</a><a href="#tools/lmdi-econ">LMDI与投入产出 ↗</a><a href="#tools/load-balance">8760h尖峰校核 ↗</a></nav></div><div class="db-asof"><span>数据截至</span><strong>'+escape((dates.at(-1)||'待同步').slice(0,10))+'</strong><a href="https://github.com/ooexia0/energy-supply-demand-lab/actions/workflows/observatory.yml" target="_blank" rel="noopener noreferrer">每日 07:37（北京）检查更新 ↗</a></div></header>'+
      todayStrip(data)+
      '<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省发电与南方五省区专题地图"></section><aside class="db-market" id="home-market"></aside></div></div></div>'+
      '<div class="db-wrap db-paper"><div class="db-row">'+topicCard(data)+'</div>'+
      (window.LabViews?.homeSection ? window.LabViews.homeSection(data.views) : '')+
      '<section class="db-briefs"><div class="section-head"><div><h2>政策更新</h2><p>最新国家能源电力政策五维研判：涵盖适用对象、关键新表述、宏观与细面机制拆解、供需影响及官方权威解读。</p></div><a class="textlink" href="#policy">全部 '+(data.policies.items||[]).length+' 份政策 ↗</a></div><div class="db-policy-grid">'+(policyHighlights(data.policies)||'<p>政策条目待同步。</p>')+'</div></section>'+
      '<section class="db-models"><div class="section-head"><div><h2>定量分析与回测工具</h2><p>核心定量模型均直接调用站内实测序列、十年期度日数与 36 项权威技术经济基准计算，自带样本外回测误差与本地内存零留存保护。</p></div><a class="textlink" href="#tools">全部 '+tools.length+' 个工具 ↗</a></div><div class="feature-grid feature-grid-4">'+homeTools.map(toolCard).join('')+'</div></section>'+
      '<div class="db-row db-row-end">'+researchPick()+'<section class="db-datahint"><div class="db-pick-kicker">数据与观点检索</div><h3>全球 35 国与国内 31 省发用电、能源及多维负荷曲线，一处检索</h3><p>全球 35 个经济体与国内 31 省区用电需求及发用电平衡、各国能源电力与终端电气化率、62 组煤油气量价、18 个国际电网、9 组数据中心算力与 10 组空调降温/电采暖负荷曲线、180 项 Wind 序列及各方观点。</p><div class="db-pick-links"><a href="#demand/cn">浏览全球与国内31省用电专区 →</a><a href="#data">打开数据目录与检索 →</a></div></section></div></div>';
    market(main.querySelector('#home-market'),series);
    window.LabMap.render(main.querySelector('#home-map'),focus);
    const hsBox=main.querySelector('#home-hotspot');
    const topics=data.hotspots?.topics||[];
    if(hsBox&&topics.length){
      if(window.LabHotspot?.stats) window.LabHotspot.stats(hsBox.querySelector('.db-topic-stats'), topics[0].id);
      hsBox.addEventListener('click', e=>{
        const btn=e.target.closest('[data-home-topic]');
        if(!btn) return;
        const idx=Number(btn.dataset.homeTopic)||0;
        const t=topics[idx]||topics[0];
        hsBox.innerHTML=renderTopicBody(t,topics,idx);
        if(window.LabHotspot?.stats) window.LabHotspot.stats(hsBox.querySelector('.db-topic-stats'), t.id);
      });
    }
  }
  window.LabDashboard={render};
})();
