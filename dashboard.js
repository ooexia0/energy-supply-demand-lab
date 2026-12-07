(() => {
  'use strict';
  const escape = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = v => Number(v).toLocaleString('zh-CN',{maximumFractionDigits:2});
  const link = (page,id) => '#'+page+'/'+encodeURIComponent(id);
  const validSeries = s => Array.isArray(s.points) && s.points.length && Number.isFinite(s.points.at(-1).value);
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
    if(/henry|亨利/.test(title))return 1;
    if(/动力煤|普通混煤|液化天然气|原煤|原油/.test(title))return 2;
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
    const items=(data.items||[]).filter(p=>p.reviewStatus==='reviewed').sort((a,b)=>b.date.localeCompare(a.date));
    const seen=new Set(), selected=[];
    for(const p of items){if(!seen.has(p.category)){seen.add(p.category);selected.push(p);}if(selected.length===3)break;}
    const names=Object.fromEntries((data.categories||[]).map(c=>[c.id,c.label]));
    return selected.map(p=>'<a class="db-policy" href="'+link('policy',p.id)+'"><div><span>'+escape(names[p.category]||'国家政策')+'</span><time>'+escape(p.date)+'</time></div><h3>'+escape(p.title)+'</h3><p>'+escape(p.impact)+'</p><b>查看政策要点 <i>↗</i></b></a>').join('');
  }
  const solarCase='<details class="db-solar"><summary>典型日演示 · 查看光伏对晚峰净负荷的影响</summary><div class="hero-panel"><div class="panel-head"><div><div class="graphic-label"><i></i>合成算例</div><h2>午间光伏与晚峰负荷</h2></div><select id="solar-preset" aria-label="选择光伏出力情景"><option value="1">基准光伏</option><option value="1.3">光伏偏强</option><option value=".55">光伏偏弱</option></select></div><div class="plot-key chart-ranges"><span><i class="swatch" style="background:#c5df8b"></i>总负荷</span><span><i class="swatch" style="background:#71d8c1"></i>净负荷（扣除光伏）</span></div><div id="hero-plot"></div><div class="panel-end"><span id="hero-note" aria-live="polite"></span><span>当日最高总负荷＝100</span></div></div></details>';
  function render(main,cards,art,drawHero,focus) {
    const data=window.LabIntelData||{policies:{},energy:{},provinces:{}};
    const series=data.energy.series||[];
    const dates=[data.policies,data.energy,data.provinces].map(d=>d.sync?.lastSuccess||d.asOf||'').filter(Boolean).sort();
    main.innerHTML='<div class="db-observatory"><div class="db-wrap"><header class="db-intro"><div><div class="db-eyebrow"><i></i>公开数据研究</div><h1>能源电力供需<em>研究平台</em></h1><p>基于公开数据研究全国各省区的能源供应、电力需求与市场价格，结合国际运营商的实际负荷曲线分析日内峰谷。</p><nav class="public-shortcuts" aria-label="研究专题"><a href="#hotspot/hormuz-2026">热点研判：霍尔木兹海峡 ↗</a><a href="#overview/south">南方五省区专题 ↗</a><a href="#load">国际负荷曲线 ↗</a><a href="#research/hard">前沿文献与方法 ↗</a></nav></div><div class="db-asof"><span>政策及能源快照</span><strong>'+escape((dates.at(-1)||'待同步').slice(0,10))+'</strong><a href="https://github.com/ooexia0/energy-supply-demand-lab/actions/workflows/observatory.yml" target="_blank" rel="noopener noreferrer">每日 07:37（北京）检查更新 ↗</a></div></header>'+
      '<div class="db-stage"><section class="db-map" id="home-map" aria-label="全国分省发电与南方五省区专题地图"></section><aside class="db-market" id="home-market"></aside></div></div></div>'+
      '<div class="db-wrap db-paper"><section class="db-briefs"><div class="section-head"><div><h2>国家能源电力政策</h2><p>按专题提取政策重点，查看供需研究需要调整的假设和指标。</p></div><a class="textlink" href="#policy">政策专题库 ↗</a></div><div class="db-policy-grid">'+(policyHighlights(data.policies)||'<p>政策条目待同步。</p>')+'</div></section><section class="db-models"><div class="section-head"><div><h2>重点研究场景</h2><p>调整假设，比较需求变化与保供措施的效果。</p></div><a class="textlink" href="#research">全部研究方向 ↗</a></div><div class="feature-grid">'+cards.map(c=>'<a class="feature" href="#experiment/'+c.id+'">'+art(c.id)+'<div class="feature-main"><div class="type">'+c.type+'</div><h3>'+c.title+'</h3><p>'+c.body+'</p><div class="feature-foot">'+c.action+'<span class="arrow-icon" aria-hidden="true">↗</span></div></div></a>').join('')+'</div></section>'+solarCase+'<section class="product-tease"><div><h3>从模型结果到研究简报</h3><p>核对指标口径和计算依据，下载研究成果样例。</p></div><a class="textlink" href="#resources/products">查看成果 ↗</a></section></div>';
    market(main.querySelector('#home-market'),series);
    window.LabMap.render(main.querySelector('#home-map'),focus);
    main.querySelector('#solar-preset').addEventListener('change',drawHero);drawHero();
  }
  window.LabDashboard={render};
})();
