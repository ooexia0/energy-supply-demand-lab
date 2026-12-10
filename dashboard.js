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

  function buildArchMatrix(data) {
    const ms = data.metaStats || {};
    const dgTotal = ms.digestItems ?? data.digest?.stats?.totalItems ?? (data.digest?.days || []).reduce((n, d) => n + (d.items?.length || 0), 0);
    const dgDays = ms.digestDays ?? data.digest?.stats?.totalDays ?? (data.digest?.days || []).length;
    const dgCov = ms.digestCoveragePct ?? '';
    const econCount = ms.worldEconomies ?? 35;
    const provCount = ms.chinaProvinces ?? 31;
    const kgNodes = ms.kgNodes ?? 600;
    const kgConnected = ms.kgConnectedNodes ?? 520;
    const kgEdges = ms.kgEdges ?? 807;
    const polTotal = data.policies?.stats?.total ?? (data.policies?.items || []).length;
    const polRev = data.policies?.stats?.reviewed ?? polTotal;
    const vwTotal = data.views?.stats?.totalCount ?? (data.views?.views || []).length;

    return '<div class="gov-arch-grid" role="navigation" aria-label="平台四大核心能力分层导航">' +
      '<div class="gov-arch-card">' +
        '<span class="gov-arch-step">01 · 动态与事件监测</span>' +
        '<h3>精选动态与热点研判</h3>' +
        '<p>自动化采集核验 2026 年 <strong>' + dgDays + '</strong> 日' + (dgCov ? '（日历覆盖 ' + dgCov + '%）' : '') + ' <strong>' + dgTotal + '</strong> 条精选动态，深度追踪算力用电与地缘燃料传导。</p>' +
        '<div class="gov-arch-links"><a href="#hotspot/daily">精选动态归档 ↗</a><a href="#hotspot/calendar">权威数据发布日历 ↗</a><a href="#hotspot/aidc-power-2026">算力与用电 ↗</a></div>' +
      '</div>' +
      '<div class="gov-arch-card">' +
        '<span class="gov-arch-step">02 · 多维实测数据底座</span>' +
        '<h3>全球' + econCount + '个经济体与国内' + provCount + '省数据库</h3>' +
        '<p>覆盖用电需求、一次能源与电气化率、气象水文度日数、18 电网与算力/冷暖曲线及 180 条 Wind 序列。</p>' +
        '<div class="gov-arch-links"><a href="#econ">“电力看经济”监测 ↗</a><a href="#data/sources-nav">84个一手数据源 ↗</a><a href="#demand/cn">全球与' + provCount + '省用电 ↗</a><a href="#world/elec">电气化率 ↗</a><a href="#supply">气象与保供 ↗</a></div>' +
      '</div>' +
      '<div class="gov-arch-card">' +
        '<span class="gov-arch-step">03 · 深度研判与知识体系</span>' +
        '<h3>知识专栏 · 7×7 专报 · 政策 · 观点</h3>' +
        '<p>49 篇六维趋势专论（多轮思考合成）、<strong>' + polRev + '/' + polTotal + '</strong> 份政策五维研判、<strong>' + vwTotal + '</strong> 条原始观点与 ' + kgNodes + ' 词条图谱（' + kgConnected + ' 已连边 / ' + kgEdges + ' 条边）。</p>' +
        '<div class="gov-arch-links"><a href="#knowledge">知识与图谱 ↗</a><a href="#knowledge/mechanisms">15项核心机制 ↗</a><a href="#knowledge/tables">3张经验速查表 ↗</a><a href="#briefs">参阅周报·月报 ↗</a><a href="#short-term">11篇短期保供专报 ↗</a><a href="#trends">49篇趋势专论 ↗</a></div>' +
      '</div>' +
      '<div class="gov-arch-card">' +
        '<span class="gov-arch-step">04 · 定量模型与回测验证</span>' +
        '<h3>回测分析与极端平衡工作台</h3>' +
        '<p>气象与春节日历还原（24月滚动回测）、10省 LMDI 与投入产出传导、8760h 负荷叠加及 36 项权威参数横比。</p>' +
        '<div class="gov-arch-links"><a href="#tools/weather-norm">气象日历还原 ↗</a><a href="#tools/lmdi-econ">LMDI与产电传导 ↗</a><a href="#tools/load-balance">8760h尖峰校核 ↗</a><a href="#tools/params">技术经济参数 ↗</a></div>' +
      '</div>' +
    '</div>' +
    '<div class="gov-pipeline-strip" aria-label="自动化数据与研判流水线运行状态">' +
      '<span class="gov-pipe-tag"><i></i>分层错峰自动化流水线（DeepSeek 谷段调用）</span>' +
      '<span>热点总览与精选动态：<strong>每日 05:30 谷段更新（' + dgTotal + ' 条 · 覆盖 ' + dgDays + ' 天）</strong></span>' +
      '<span>观点·政策五维 / 7×7专论：<strong>周六 02:00-02:35 / 周日 02:00 谷段错峰更新</strong></span>' +
      '<span>气象度日数·公开源抓取：<strong>每日 06:40 及原频率同步</strong></span>' +
      '<span>DeepSeek 思考引擎：<strong>多轮迭代打磨 + 提前停轮节流</strong></span>' +
    '</div>';
  }

  function dailyNewsFeedPanel(data) {
    const days = data.digest?.days || [];
    const totalDays = data.digest?.stats?.totalDays || days.length;
    const totalItems = data.digest?.stats?.totalItems || days.reduce((n, d) => n + (d.items?.length || 0), 0);
    const flat = [];
    for (const d of days) {
      for (const it of (d.items || [])) {
        flat.push({date: d.date, ...it});
        if (flat.length >= 4) break;
      }
      if (flat.length >= 4) break;
    }
    if (!flat.length) return '';
    return '<section class="gov-home-digest" aria-label="最新每日动态要闻">' +
      '<div class="section-head">' +
        '<div><h2>近期精选动态要闻</h2><p>每日 05:30（DeepSeek 谷段）从国家部委、统计公报、行业两报与国际权威机构自动采集提炼，经一手原发出处核验并拦截二次转载门户后入库（每周抽查留痕）；现已收录 2026 年精选动态 ' + totalItems + ' 条（覆盖 ' + totalDays + ' 天）。</p></div>' +
        '<a class="textlink" href="#hotspot/daily">浏览 2026 年精选动态归档（' + totalDays + ' 日 / ' + totalItems + ' 条）↗</a>' +
      '</div>' +
      '<div class="gov-digest-cards">' +
        flat.map(item => {
          const src = (item.sources || [])[0] || {};
          return '<article class="gov-digest-card">' +
            '<div class="gov-dg-meta"><time datetime="' + escape(item.date) + '">' + escape(dayLabel(item.date)) + '</time>' +
              (item.topics || []).slice(0, 2).map(t => '<span>' + escape(t) + '</span>').join('') +
            '</div>' +
            '<h3><a href="#hotspot/daily">' + escape(item.title) + '</a></h3>' +
            '<p>' + escape(String(item.summary || '').slice(0, 118)) + (String(item.summary || '').length > 118 ? '…' : '') + '</p>' +
            (src.url ? '<a class="gov-dg-src" href="' + escape(src.url) + '" target="_blank" rel="noopener">' + escape(src.publisher || '原文出处') + ' · ' + escape(src.date || item.date) + ' ↗</a>' : '') +
          '</article>';
        }).join('') +
      '</div>' +
    '</section>';
  }

  function trendsShowcasePanel() {
    const entries = [
      ['CHN-demand', '中国 · 电力需求发展', '首破 10.37 万亿度大关，算力、充换电与高技术制造重塑季节双峰弹性'],
      ['CHN-energy', '中国 · 能源发展全景', '一次能源自给率逾 81%，终端电气化率 29.5% 历史性反超欧美主要经济体'],
      ['CHN-generation', '中国 · 电源建设演进', '风光装机跨越 14 亿千瓦，煤电全面转向容量支撑与深度调峰主体'],
      ['CHN-planning', '中国 · “十五五”电力规划', '聚焦极端寒潮高温枯水复合保供、绿电直连算力协同与跨省余缺互济'],
      ['WRL-forecast', '全球 · 多机构需求预测比较', 'IEA/EIA/Ember 连续三年上调 2030 增速中枢，新兴市场与AI算力双轮驱动'],
      ['USA-business', '欧美与亚太 · 新兴业态与市场机制', '现货负电价常态化下容量市场、大型虚拟电厂与数据中心绿电 PPA 演进']
    ];
    return '<section class="gov-home-trends" aria-label="现状与趋势六维深度专论矩阵">' +
      '<div class="section-head">' +
        '<div><h2>全球与主要国家现状趋势六维专论（7×7 全景矩阵）</h2><p>覆盖全球、中、美、欧、日、印、东盟 7 大经济体 × 7 大核心领域共 49 篇六维深度专论（篇均 1,620+ 字），绑定预计算统计锚点并配套 6 套白底高清导出图表。</p></div>' +
        '<a class="textlink" href="#trends">打开全部 49 篇六维专论与交互图表 ↗</a>' +
      '</div>' +
      '<div class="gov-trends-grid">' +
        entries.map(([key, title, desc]) =>
          '<a class="gov-trend-tile" href="#trends/' + escape(key) + '">' +
            '<span class="gov-trend-kicker">六维深度专论 · 锚点绑定</span>' +
            '<h3>' + escape(title) + '</h3>' +
            '<p>' + escape(desc) + '</p>' +
            '<b>阅读六维专论与导出白底图表 <i>↗</i></b>' +
          '</a>'
        ).join('') +
      '</div>' +
    '</section>';
  }

  function renderTopicBody(topic, topics, idx) {
    const lead=String(topic.dek||'').split('。').slice(0,2).join('。').trim()+'。';
    const tabs=topics.length>1?'<div class="db-topic-tabs" role="tablist" aria-label="切换热点研判专题">'+topics.map((t,i)=>'<button type="button" data-home-topic="'+i+'" aria-pressed="'+(i===idx)+'">'+escape(t.short||t.title)+'</button>').join('')+'</div>':'';
    return '<div class="db-topic-copy">'+tabs+'<div class="db-topic-kicker">热点专题研判 · '+escape(topic.status)+' · 更新于 '+escape(topic.updated)+'</div><h2><a href="#hotspot/'+escape(topic.id)+'">'+escape(topic.title)+'</a></h2><p>'+escape(lead)+'</p>'+
      '<ol class="db-topic-points">'+(topic.judgments||[]).map(j=>'<li>'+escape(j.head)+'</li>').join('')+'</ol><a class="db-topic-more" href="#hotspot/'+escape(topic.id)+'">阅读专题研判与情景测算 →</a></div><div class="hs-stats db-topic-stats" aria-live="polite"><div class="hs-loading">正在读取最新数据…</div></div>';
  }
  function topicCard(data) {
    const topics=data.hotspots?.topics||[];
    if(!topics.length) return '';
    return '<section class="db-topic" id="home-hotspot">'+renderTopicBody(topics[0],topics,0)+'</section>';
  }
  function researchPick() {
    const count=window.LabKnowledgeSources?.items?.length||window.LabIntelData?.metaStats?.knowledgeCases||250;
    return '<section class="db-pick"><div class="db-pick-kicker">实证研究专题 · 广东与云南</div><h3>汛末来水转枯，粤滇日前价差由正转负</h3>'+
      '<div class="db-pick-pair"><div><b>264</b><span>2026年7月</span></div><div><b>−14</b><span>10月上半月</span></div></div><p>广东减云南的日前均价差，元/兆瓦时。同期广东受电同比少 7.8 吉瓦，云南外送转弱。</p>'+
      '<div class="db-pick-links"><a href="#knowledge/case-2247497265-1">查看受电、来水与负荷 →</a><a href="#knowledge/cases">全部 10 个专题'+(count?'（'+count+' 篇实证案例）':'')+' →</a></div></section>';
  }

  function render(main,tools,art,toolCard,focus) {
    const data=window.LabIntelData||{policies:{},energy:{},provinces:{},views:{},digest:{}};
    const series=data.energy?.series||[];
    const dates=[data.policies,data.energy,data.provinces].map(d=>d?.sync?.lastSuccess||d?.asOf||'').filter(Boolean).sort();
    if(data.views?.updated) dates.push(data.views.updated);
    if(data.digest?.days?.[0]?.date) dates.push(data.digest.days[0].date);
    dates.sort();
    const polTotal = data.policies?.stats?.total ?? (data.policies?.items||[]).length;
    const ms = data.metaStats || {};
    const econCount = ms.worldEconomies ?? 35;
    const provCount = ms.chinaProvinces ?? 31;
    const kgNodes = ms.kgNodes ?? 600;
    const kgEdges = ms.kgEdges ?? 807;
    const coreTools=tools.filter(t=>t.tier==='step2');
    const homeTools=coreTools.length?coreTools:tools.slice(0,4);

    main.innerHTML='<div class="db-observatory"><div class="db-wrap"><header class="db-intro"><div><div class="db-eyebrow"><i></i>公开数据与定量实证研究</div><h1>能源电力供需<em>研究平台</em></h1><p>系统贯通全球 '+econCount+' 个主要经济体与国内 '+provCount+' 省区能源电力实测数据库、每日动态自动化监测、7×7 分领域现状趋势六维专论、国家政策五维研判、各方原始观点与样本外滚动回测模型工具。</p></div><div class="db-asof"><span>最新同步截至</span><strong>'+escape((dates.at(-1)||'待同步').slice(0,10))+'</strong><a href="https://github.com/ooexia0/energy-supply-demand-lab/actions" target="_blank" rel="noopener noreferrer">GitHub Actions 分层错峰巡检与发布 ↗</a></div></header>'+
      buildArchMatrix(data)+
      '<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省发电与南方五省区专题地图"></section><aside class="db-market" id="home-market"></aside></div></div></div>'+
      '<div class="db-wrap db-paper">'+
      dailyNewsFeedPanel(data)+
      '<div class="db-row">'+topicCard(data)+'</div>'+
      trendsShowcasePanel()+
      (window.LabViews?.homeSection ? window.LabViews.homeSection(data.views) : '')+
      '<section class="db-briefs"><div class="section-head"><div><h2>国家能源电力政策更新</h2><p>最新国家能源电力政策五维研判：涵盖适用对象、关键新表述、宏观与细面机制拆解、供需影响及部委官方权威解读。</p></div><a class="textlink" href="#policy/cn-plans">国内 19 套五年规划台账 →</a> · <a class="textlink" href="#policy/intl-plans">国外 42 份战略规划 →</a> · <a class="textlink" href="#policy">全部 '+polTotal+' 份政策 ↗</a></div><div class="db-policy-grid">'+(policyHighlights(data.policies)||'<p>政策条目待同步。</p>')+'</div></section>'+
      '<section class="db-models"><div class="section-head"><div><h2>定量分析与回测研究工具</h2><p>核心定量模型直接调用站内实测序列、十年期度日数与 36 项权威技术经济基准计算，自带样本外回测误差与本地内存零留存保护。</p></div><a class="textlink" href="#tools">全部 '+tools.length+' 个工具 ↗</a></div><div class="feature-grid feature-grid-4">'+homeTools.map(toolCard).join('')+'</div></section>'+
      '<div class="db-row db-row-end">'+researchPick()+'<section class="db-datahint"><div class="db-pick-kicker">全站数据与图谱统一入口</div><h3>全球 '+econCount+' 个经济体、国内 '+provCount+' 省发用电、多维负荷曲线与 '+kgNodes+' 词条（'+kgEdges+' 条边）知识图谱</h3><p>一站检索全球与分省用电平衡、终端电气化率、62 组煤油气量价、18 个国际电网与算力/冷暖曲线、180 项 Wind 序列及确定性传导知识图谱。</p><div class="db-pick-links"><a href="#data">全站数据目录 →</a><a href="#data/sources-nav">84个一手数据源导航 →</a><a href="#knowledge">进入【知识】专栏与图谱 →</a></div></section></div></div>';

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
