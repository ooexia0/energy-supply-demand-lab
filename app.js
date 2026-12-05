(() => {
  'use strict';
  const main = document.querySelector('#main-content');
  const tourbar = document.querySelector('#tourbar');
  const cards = [
    {id:'econ',type:'电力与经济耦合',title:'谁在拉动用电增长？',body:'调整行业增速，分解用电增量，观察电力与经济增速差异。',action:'分析行业贡献'},
    {id:'forecast',type:'需求预测与平衡',title:'下月用电还会增长多少？',body:'区分趋势、气温和节假日影响，比较不同假设下的月度需求。',action:'推演月度需求'},
    {id:'security',type:'保供与供需预警',title:'最紧的时段能否保供？',body:'对照逐时负荷和可用供应，检验移峰对缺口大小和时长的影响。',action:'比较保供措施'}
  ];
  const tourQuestions = ['用电增长主要来自哪些行业？','调整需求假设，会改变哪些月份的预测？','响应措施能否覆盖最紧时段的缺口？'];
  let touring = false;
  let lastRoute = '';
  const svg = (view,body,attributes='') => '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view+'" '+attributes+'>'+body+'</svg>';
  const routeHref = id => '#experiment/'+id;
  const pathFor = points => points.map(([x,y],i)=>(i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2)).join(' ');
  function contour() {
    const paths = Array.from({length:24},(_,i)=>'<path d="M '+(-180+i*5)+' '+(368+i*6)+' C 140 '+(310+i*8)+', 240 '+(650+i*2)+', 590 '+(320+i*3)+' S 960 '+(90+i*13)+', 1200 '+(-75+i*8)+'"/>').join('');
    return svg('0 0 1280 405','<g fill="none" stroke="#589985" stroke-width="1">'+paths+'</g>','class="hero-contour" preserveAspectRatio="none" aria-hidden="true"');
  }
  // These chart fragments illustrate methods. The actual calculations run in each model.
  function art(id) {
    const schemes={econ:['#e2eee2','#d2e6ce','#618c6d'],forecast:['#e6ede5','#d9e5dc','#60837d'],security:['#eeeade','#e9e6d5','#817e5e']};
    const [bg,grid,ink]=schemes[id];
    let shape='<rect width="370" height="112" fill="'+bg+'"/>';
    for(let x=18;x<370;x+=24) shape+='<path d="M'+x+' 10V105" stroke="'+grid+'"/>';
    for(let y=16;y<112;y+=20) shape+='<path d="M0 '+y+'H370" stroke="'+grid+'"/>';
    if(id==='econ') {
      const bar=[22,28,24,36,31,42,37,49,58,55,69,66,77];
      bar.forEach((h,i)=>{shape+='<rect x="'+(25+i*23)+'" y="'+(95-h)+'" width="12" height="'+h+'" rx="2" fill="'+(i>8?'#629476':'#98bc9e')+'"/>'});
      shape+='<path d="M18 76L53 72 78 77 104 62 130 64 153 52 178 59 199 45 228 51 255 33 276 39 302 27 337 18" fill="none" stroke="#245f51" stroke-width="3" stroke-linecap="round"/><circle cx="337" cy="18" r="4" fill="#dbefc7" stroke="#245f51" stroke-width="2"/>';
    } else if(id==='forecast'){
      shape+='<path d="M163 58C200 48 212 54 236 42S295 35 348 12L348 69C306 73 281 71 243 72S194 65 163 58Z" fill="#accdc3"/><path d="M163 58C200 49 215 59 243 49S304 45 348 29L348 55C305 60 280 57 243 63S193 63 163 58Z" fill="#85b6a9"/><path d="M15 84C29 80 36 83 49 74S72 65 80 70 92 81 110 66 129 54 139 58 150 65 163 58" fill="none" stroke="#28655c" stroke-width="3"/><path d="M163 58C197 51 211 61 240 54S301 52 347 39" fill="none" stroke="#28655c" stroke-width="2.7" stroke-dasharray="5 5"/><path d="M163 12V97" stroke="#718f84" stroke-dasharray="3 4"/><circle cx="163" cy="58" r="4" fill="#e9f5e5" stroke="#28655c" stroke-width="2"/>';
    } else {
      const colors=['#d8e1ca','#bbcda6','#a4b88d','#e0c585','#ce9d58','#b8713b'];
      for(let row=0;row<5;row++)for(let col=0;col<23;col++){
        let level=Math.max(0,Math.round(2.5+2.35*Math.cos((col-17+row*.5)/3.05)-row*.32));
        shape+='<rect x="'+(15+col*15)+'" y="'+(14+row*16)+'" rx="1.6" width="12" height="12" fill="'+colors[Math.min(5,level)]+'"/>'; }
      shape+='<rect x="245" y="9.5" width="58" height="86" rx="4" fill="none" stroke="#7e6039" stroke-width="1.4" stroke-dasharray="3 3"/>';
    }
    return svg('0 0 370 112',shape,'class="feature-art" preserveAspectRatio="xMidYMid slice" aria-hidden="true"');
  }
  const gross = [58,55,53,52,53,57,65,77,84,88,90,92,91,90,93,96,94,93,98,100,97,90,78,66];
  const solar = [0,0,0,0,0,0,1,4,9,17,26,34,39,38,32,24,15,7,2,0,0,0,0,0];
  function drawHero() {
    const factor = Number(document.querySelector('#solar-preset').value);
    const net = gross.map((v,i)=>v-solar[i]*factor);
    const xs=i=>36+i*478/23, ys=v=>146-(v-32)*1.65;
    const demand=gross.map((v,i)=>[xs(i),ys(v)]), balance=net.map((v,i)=>[xs(i),ys(v)]);
    const positions=[0,4,8,12,16,20,23], labels=[40,60,80,100];
    const gridY=labels.map(n=>'<path d="M36 '+ys(n)+'H514" stroke="#43665c" stroke-dasharray="2 4"/><text x="28" y="'+(ys(n)+4)+'" text-anchor="end">'+n+'</text>').join('');
    const gridX=positions.map(h=>'<text x="'+xs(h)+'" y="159" text-anchor="middle">'+String(h).padStart(2,'0')+'</text>').join('');
    const highlight='<rect x="'+xs(10.9)+'" y="18" width="'+(xs(15.6)-xs(10.9))+'" height="117" fill="#b4dda1" opacity=".045"/>';
    const curves='<path d="'+pathFor(demand)+' '+pathFor([...balance].reverse()).replace(/^M/,'L')+' Z" fill="#a6d68e" fill-opacity=".16"/><path d="'+pathFor(demand)+'" fill="none" stroke="#c5df8b" stroke-width="2.8" stroke-linejoin="round"/><path d="'+pathFor(balance)+'" fill="none" stroke="#71d8c1" stroke-width="2.8" stroke-linejoin="round"/>';
    const index=13;
    const annotation='<circle cx="'+xs(index)+'" cy="'+ys(net[index])+'" r="4" fill="#1c4b42" stroke="#71d8c1" stroke-width="2"/><circle cx="'+xs(19)+'" cy="'+ys(100)+'" r="4" fill="#294a3e" stroke="#d4e8a4" stroke-width="2"/>';
    document.querySelector('#hero-plot').innerHTML=svg('0 0 540 166','<title>典型日总负荷与扣除光伏后的净负荷指数，峰值100</title><g fill="#c0d4c7" font-family="Segoe UI, sans-serif" font-size="11">'+highlight+gridY+gridX+'</g>'+curves+annotation,'class="hero-plot" role="img"');
    const change=100-net[index];
    document.querySelector('#hero-note').innerHTML='13时至19时，净负荷指数上升 <b>'+change.toFixed(1)+'</b> 点';
  }
  function home() {
    main.innerHTML='<section class="hero">'+contour()+'<div class="hero-in"><div><div class="eyebrow">南方五省区 · 供需协同研究</div><h1>能源电力供需<br><em>研究平台</em></h1><p class="hero-copy">从行业用电读懂经济变化，以月度预测研判需求，在逐时平衡中检验保供措施。</p><div class="hero-actions"><a class="btn" href="#experiment/security">进入供需推演 <span aria-hidden="true">↗</span></a><a class="textlink" href="#research">查看研究框架 <span aria-hidden="true">→</span></a></div></div><div class="hero-panel"><div class="panel-head"><div><div class="graphic-label"><i></i>合成算例 · 典型日</div><h2>午间光伏与晚峰负荷</h2></div><label><span class="skip">选择光伏出力情景</span><select id="solar-preset" aria-label="选择光伏出力情景"><option value="1">基准光伏</option><option value="1.3">光伏偏强</option><option value=".55">光伏偏弱</option></select></label></div><div class="plot-key chart-ranges"><span><i class="swatch" style="background:#c5df8b"></i>总负荷</span><span><i class="swatch" style="background:#71d8c1"></i>净负荷（扣除光伏）</span></div><div id="hero-plot"></div><div class="panel-end"><span id="hero-note" aria-live="polite"></span><span>当日最高总负荷＝100</span></div></div></div></section>'+
    '<div class="bodywrap home-content"><section aria-labelledby="scenario-list"><div class="section-head"><div><h2 id="scenario-list">重点研究场景</h2><p>从三个实际问题进入模型，调整假设，比较结果。</p></div><a class="textlink" href="#research">全部研究方向 ↗</a></div><div class="feature-grid">'+cards.map(c=>'<a class="feature" href="'+routeHref(c.id)+'">'+art(c.id)+'<div class="feature-main"><div class="type">'+c.type+'</div><h3>'+c.title+'</h3><p>'+c.body+'</p><div class="feature-foot">'+c.action+'<span class="arrow-icon" aria-hidden="true">↗</span></div></div></a>').join('')+'</div></section><section class="product-tease"><div><h3>从模型结果到研究简报</h3><p>查看电力看经济、需求预测和保供预警三类成果样例，核对指标口径和计算依据。</p></div><a class="textlink" href="#resources/products">查看成果 ↗</a></section></div>';
    document.querySelector('#solar-preset').addEventListener('change',drawHero);
    drawHero();
  }
  function renderTour(id) {
    tourbar.hidden=!touring;
    if(!touring){tourbar.replaceChildren();return;}
    const i=cards.findIndex(c=>c.id===id);
    tourbar.innerHTML='<div class="tour-inner"><span class="tour-number">汇报演示 '+(i+1)+' / 3</span><strong class="tour-question">'+tourQuestions[i]+'</strong><div class="tour-controls"><button data-step="back" '+(i===0?'disabled':'')+'>上一步</button>'+(i<2?'<button data-step="next">下一步 →</button>':'')+'<button data-step="exit">结束演示</button></div></div>';
    tourbar.querySelector('.tour-controls').addEventListener('click',event=>{
      const step=event.target.dataset.step;
      if(step==='exit'){endTour();return;}
      if(step==='back'&&i>0) location.hash=routeHref(cards[i-1].id);
      if(step==='next'&&i<2) location.hash=routeHref(cards[i+1].id);
    });
  }
  function endTour(){touring=false;location.hash='#overview';if(lastRoute==='#overview')render();document.querySelector('#tour-start').focus();}
  function render() {
    const hash=(location.hash||'#overview').slice(1);
    if(hash==='main-content'){main.focus();return;}
    let [page,focus]=hash.split('/');
    if(!['overview','research','experiment','resources'].includes(page)) page='overview';
    if(page!=='experiment')touring=false;
    if(page==='experiment'&&!cards.some(c=>c.id===focus))focus='security';
    for(const a of document.querySelectorAll('[data-nav]')){if(a.dataset.nav===page)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');}
    renderTour(focus);
    if(page==='overview') home();
    else {
      main.innerHTML='<div class="bodywrap page-section">'+(page==='experiment'?'<header class="section-intro"><h1>模型推演</h1><p>选择研究问题，比较基准与调整后的结果。所有输入均为演示用合成数据。</p></header><nav class="experiment-nav" aria-label="选择研究模型">'+cards.map(c=>'<a '+(focus===c.id?'aria-current="page"':'')+' href="'+routeHref(c.id)+'">'+c.type+'</a>').join('')+'</nav>':'')+'<div id="model-mount"></div></div>';
      const mount=document.querySelector('#model-mount');
      if(page==='research') window.LabResearch.render(mount,focus);
      if(page==='resources') window.LabResources.render(mount,focus);
      if(page==='experiment'&&focus==='security') window.LabScenario.render(mount);
      if(page==='experiment'&&focus!=='security') window.LabMethods.render(mount,focus);
    }
    document.title=({'overview':'研究总览','research':'研究框架','experiment':'模型推演','resources':'成果与资源'}[page])+' · 能源电力供需研究平台';
    if(lastRoute){main.focus({preventScroll:true});window.scrollTo({top:0,behavior:'instant'});}
    lastRoute='#'+hash;
  }
  document.querySelector('#tour-start').addEventListener('click',()=>{touring=true;if(location.hash==='#experiment/econ')render();else location.hash='#experiment/econ';});
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&touring)endTour();});
  document.querySelector('.skip').addEventListener('click',event=>{event.preventDefault();main.focus();main.scrollIntoView();});
  window.addEventListener('hashchange',render);
  render();
})();
