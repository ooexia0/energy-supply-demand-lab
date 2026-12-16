// 站内研究工具箱。输入仅在当前文档内保存。所有路由只包含静态条目编号。
(function(g){
  'use strict';
  let cleanup=null, incoming=null, active={}, pendingScope=false;
  const drafts=new Map(), picks={}, filters={theory:{group:'',term:''},framework:{group:'',term:''}};
  const home={q:'',kind:'',example:0,show:8};
  let toastTimer, paperPromise;
  const icon={
    theory:'M4 5q4-2 8 1v14q-4-3-8-1zM20 5q-4-2-8 1v14q4-3 8-1z',
    framework:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    policy:'M5 21V3h10l4 4v14zM14 3v5h5M8 12h7M8 16h5',
    model:'M3 3v18h18M7 16l4-6 4 3 6-9M17 4h4v4',
    design:'M4 6v14h14v-6M5 14l-1 6 6-2L21 7l-5-5ZM13 5l5 5',
    search:'M18.5 10.5a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM16.5 16.5L22 22',
    arrow:'M3 12h17m-6-6 6 6-6 6'
  };
  const glyph=name=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icon[name]}"/></svg>`;
  const idLink=id=>g.RTCore.resolve(id);
  const E=x=>g.RTCore.esc(x);
  const links=(row,css='')=>row.map(([href,text])=>`<a class="${css}" href="${E(href)}">${E(text)} ↗</a>`).join('');
  function notify(msg){
    const box=document.querySelector('.rt-notice');if(!box)return;
    box.textContent=String(msg);box.hidden=false;clearTimeout(toastTimer);
    toastTimer=setTimeout(()=>{box.hidden=true},4800)
  }
  function openPlan(data){
    incoming={...data,scope:g.RTScope.normalize(data.scope||active)};
    location.hash='#methods/design';
  }
  function dispose(){if(typeof cleanup==='function')cleanup();cleanup=null;clearTimeout(toastTimer)}
  function matchedModels(ctx,row){
    if(row.general)return [];
    const all=new Set(row.tools||[]);
    for(const [id,pair] of Object.entries(g.RTCore.bridges))if(pair.slice(0,2).includes(row.id))all.add(id);
    return [...all].map(id=>ctx.tools.find(x=>x.id===id)).filter(Boolean)
  }
  const labelLevel={情景:'情景测算',示范:'方法示范',暂缓:'暂缓正式引用',核算:'核算查证'};
  function models(ctx,row){
    if(row.general||g.RTScope.isPower(ctx.scope)&&ctx.scope.aim!=='quant')return '';
    const data=ctx.getData()?.toolUsage||{};
    return `<section class="rt-block rt-bottom"><div class="rt-line"><h3>可配合使用的定量模型</h3><a href="#tools">全部模型 →</a></div>
    <p class="rt-note">模型用于核对特定环节。下列入口不传送表单内容，使用前请按研究对象调整参数。</p>
    <div class="rt-model-list">${matchedModels(ctx,row).map(x=>`<a href="${x.href}"><span><b>${E(x.name)}</b><small>${E(labelLevel[data[x.id]?.level]||'核对用途')}</small></span><span>${E(x.question)}</span>${glyph('arrow')}</a>`).join('')}</div></section>`;
  }
  function sources(row){
    if(row.general)return `<section class="rt-block rt-bottom"><h3>方法出处与延伸阅读</h3>
      <ol class="rt-refs">${row.refs.map(([t,u])=>`<li>${g.RTCore.url(u)?`<a href="${E(g.RTCore.url(u))}" target="_blank" rel="noopener noreferrer">${E(t)} ↗</a>`:E(t)}</li>`).join('')}</ol>
      <div class="rt-toolsrow"><a href="#methods/compare">多层次研判 →</a><a href="#methods/design">研究方案设计 →</a></div></section>`;
    const [node,name,topic]=g.RTCore.resource(row);
    return `<section class="rt-block rt-bottom"><h3>方法出处与延伸阅读</h3>
      <ol class="rt-refs">${row.refs.map(([t,u])=>`<li>${g.RTCore.url(u)?`<a href="${E(g.RTCore.url(u))}" target="_blank" rel="noopener noreferrer">${E(t)} ↗</a>`:E(t)}</li>`).join('')}</ol>
      <div class="rt-toolsrow"><a href="#graph/${E(node)}">图谱检索 · ${E(name)} ↗</a><a href="#literature">文献跟踪 ↗</a><a href="#load/lab/42">政策条款核对 ↗</a></div>
      <details class="rt-papers"><summary>同主题文献动态 · ${E(topic)}</summary><div data-rt-papers></div></details></section>`;
  }
  function bindPapers(el,row){
    if(row.general)return;
    const box=el.querySelector('.rt-papers');if(!box)return;
    box.ontoggle=async()=>{
      const slot=box.querySelector('[data-rt-papers]');
      if(!box.open||slot.childElementCount)return;
      slot.textContent='正在读取站内文献目录…';
      try{
        paperPromise??=g.RTEmbedded?.['data/literature/catalog.json']
          ?Promise.resolve(g.RTEmbedded['data/literature/catalog.json'])
          :fetch('./data/literature/catalog.json').then(r=>{if(!r.ok)throw Error();return r.json()});
        const data=await paperPromise;
        if(!slot.isConnected)return;
        const topic=g.RTCore.resource(row)[2];
        const papers=data.papers.filter(x=>x.topics?.includes(topic)).sort((a,b)=>String(b.pubDate).localeCompare(String(a.pubDate))).slice(0,4);
        slot.innerHTML=`<p class="rt-note">按主题匹配的近期题录，用于继续检索。引用结论前请核对原文。目录日期 ${E(data.updatedAt?.slice(0,10))}</p>`+papers.map(p=>{
          const u=g.RTCore.url(p.url||p.oaUrl);
          return `<p>${u?`<a href="${E(u)}" target="_blank" rel="noopener noreferrer">${E(p.title)} ↗</a>`:E(p.title)}<br><small>${E([p.journal,p.pubDate||p.year].filter(Boolean).join(' · '))}</small></p>`
        }).join('')+(papers.length?'':'<p>本期未收录该主题的题录。</p>');
      }catch{paperPromise=null;slot.textContent='文献目录暂时未能读取，请重新展开或打开文献跟踪页。'}
    }
  }
  function entry(x){return `<a class="rt-entry" href="${E(x.href)}"><span>${E(g.RTCore.sections[x.kind])}</span><div><b>${E(x.name)}</b><p>${E(x.question)}</p></div>${glyph('arrow')}</a>`}
  function title(name,description,extra=''){
    return `<header class="rt-title"><div><h1>${E(name)}</h1><p>${E(description)}</p></div>${extra}</header>`
  }
  // 用完全相同的午间增量比较三种来源。每段时间均为两小时，单位为万千瓦。
  function demo(i){
    const series=[[60,80,110],[60,105,85],[35,105,110],[60,105,110]];
    const after=series[i+1];
    const comments=[
      '晚峰平均负荷减少 25 万千瓦。还要复核其他时段是否形成新的最高负荷。',
      '午间增加的电量来自凌晨，晚峰负荷不变。可再核对午间是否减少弃光。',
      '全天用电量增加 50 万千瓦时，晚峰不变。需要区分新增需求与跨时段转移。'
    ];
    return `<div class="rt-demo-top"><b>这 50 万千瓦时从哪里来？</b><small>教学算例</small></div>
      <div class="rt-toggle" aria-label="午间新增电量来源">${['晚峰转入','凌晨转入','新增用电'].map((name,n)=>`<button type="button" data-rt-switch="${n}" aria-pressed="${i===n}">${name}</button>`).join('')}</div>
      <div class="rt-units"><span>分时平均负荷 · 万千瓦</span><span><i></i>原值　<i></i>调整后</span></div>
      ${['凌晨','午间','晚峰'].map((label,j)=>`<div class="rt-bar"><span>${label}</span><div><i style="width:${series[0][j]/1.1}%"></i><i style="width:${after[j]/1.1}%"></i></div><b>${series[0][j]} → ${after[j]}</b></div>`).join('')}
      <p role="status">${comments[i]}</p>`;
  }
  function landing(host,ctx){
    const c=g.RTCore, all=c.index(ctx),T=g.RTTopic;
    const cards=[['theory','理论模型库','查原理、假设和边界'],['framework','分析框架','按维度记录分析依据'],['policy','政策研究','比条款、追踪影响'],['design','方案设计','编制与导出研究方案'],['model','定量模型','电力专题与量化验证']];
    const tasks=[
      ['分时电价','午间用电增加，能否缓解晚峰供电压力？','t11','f20','p07','flex-demand'],
      ['算力用电','从园区签约到机柜上架，如何估算新增用电？','t23','f24','p03','aidc-forecast'],
      ['能源保供','气源受限或采购涨价，对顶峰能力有何不同影响？','t27','f23','p09','fuel'],
      ['碳排放','用电增长与碳排放变化是否脱钩？','t33','f22','p08','lmdi-econ'],
      ['产业布局','制造业转移如何改变省间用电格局？','t18','f18','p04','pe-shift-index']
    ];
    const byId=new Map(all.map(x=>[x.id,x]));
    host.innerHTML=`<header class="rt-welcome"><div><h1>课题工作台</h1><p>确定研究范围，整理证据，编制研究方案。</p></div>
      <form class="rt-global" role="search">${glyph('search')}<input type="search" aria-label="搜索研究工具" maxlength="180" placeholder="输入研究问题、术语或模型名称" autocomplete="off" value="${E(home.q)}"><button>查找</button></form></header>
      <section class="rt-find" hidden></section>
      <nav class="rt-cards" aria-label="按研究任务选择">${cards.map(([k,n,d])=>`<a href="${k==='model'?'#tools':'#methods/'+k}">${glyph(k)}<span>${E(n)} <strong>${all.filter(r=>r.kind===k).length}</strong></span><small>${E(d)}</small></a>`).join('')}</nav>
      <div class="rt-toolsrow" style="margin:0 0 14px"><a href="#methods/compare">多层次研判 →</a><a href="#methods/design">研究方案设计 →</a><a href="#methods/policy">政策工作表 →</a></div><div data-rtt-area>${T.markup(ctx.scope)}${T.guidance(ctx)}</div>
      <div data-rtt-samples>${T.samples(ctx.scope)}${g.RTScope.isPower(ctx.scope)&&ctx.scope.aim==='quant'?`<section class="rt-feature"><div class="rt-feature-copy"><small>分时电价　 /　 机制推演</small>
        <h2>午间用电增加，<br>晚峰保供压力就能缓解吗？</h2>
        <p>假定午间增加 50 万千瓦时用电，各时段均为 2 小时。切换这部分电量的来源，比较三个时段的负荷变化。</p>
        <div class="rt-toolsrow"><a href="#methods/theory/t11" class="rt-btn main">试算峰荷定价 ${glyph('arrow')}</a><a href="#methods/policy/p07">拆解政策传导 →</a></div></div>
        <div class="rt-demo">${demo(home.example)}</div>
      </section>
      <section class="rt-picks"><div class="rt-line"><h2>按研究问题选方法</h2><a href="#methods/design/d01">查看分时电价完整研究方案 →</a></div>
       <div class="rt-pickrow rt-headrow"><span>研究问题</span><span>理论依据</span><span>分析框架</span><span>政策工具</span><span>定量验证</span></div>
       ${tasks.map(([scope,q,...ids])=>`<div class="rt-pickrow"><div><small>${scope}</small><b>${q}</b></div>${ids.map(id=>`<a href="${idLink(id)}">${E(byId.get(id)?.name||id)} ↗</a>`).join('')}</div>`).join('')}</section>
      `:''}</div>
      <div class="rt-note rt-fine">可在当前标签页跨栏目使用。刷新或关闭页面前，请导出需要保留的研究记录。</div>`;
    T.bind(host,ctx.apply);
    if(g.RTScope.hasScope(ctx.scope))host.querySelector('[data-rtt-plan]').onclick=()=>openPlan(T.plan(ctx.scope));
    const slot=host.querySelector('.rt-find'),form=host.querySelector('.rt-global'),input=form.querySelector('input');
    function show(){
      slot.hidden=!home.q.trim();host.querySelector('[data-rtt-samples]').hidden=!slot.hidden;host.querySelector('[data-rtt-area]').hidden=!slot.hidden;
      if(slot.hidden){slot.innerHTML='';return}
      const hits=c.rank(all,home.q,ctx.scope);
      const list=hits.filter(x=>!home.kind||x.kind===home.kind);
      slot.innerHTML=`<div class="rt-line"><h2 aria-live="polite">找到 ${list.length} 项</h2><button type="button" class="rt-link" data-rt-close>清空检索</button></div>
        <div class="rt-filter">${Object.entries({'':'全部',...c.sections}).map(([key,name])=>`<button type="button" data-rt-kind="${key}" aria-pressed="${key===home.kind}">${name} ${hits.filter(x=>!key||x.kind===key).length}</button>`).join('')}</div>
        ${list.slice(0,home.show).map(entry).join('')||'<p>没有匹配项，请缩短关键词或切换分类。</p>'}
        <div class="rt-toolsrow">${list.length>home.show?'<button class="rt-btn" data-rt-more>显示更多</button>':''}<button class="rt-btn" data-rt-plan>以此问题编制研究方案 →</button></div>`
    }
    const search=()=>{home.q=input.value;home.show=8;home.kind='';show()};
    input.oninput=search;form.onsubmit=e=>{e.preventDefault();search();slot.querySelector('.rt-entry')?.focus()};
    host.onclick=e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-rt-switch')){
        home.example=Number(b.dataset.rtSwitch);const d=host.querySelector('.rt-demo');
        d.innerHTML=demo(home.example);d.querySelector('[aria-pressed=true]').focus({preventScroll:true})
      }else if(b.hasAttribute('data-rt-close')){input.value='';search();input.focus()}
      else if(b.hasAttribute('data-rt-kind')){home.kind=b.dataset.rtKind;home.show=8;show()}
      else if(b.hasAttribute('data-rt-more')){home.show+=12;show()}
      else if(b.hasAttribute('data-rt-plan'))openPlan({title:home.q.trim()});
    };
    show();
  }
  function relationSVG(row,k){
    const xs=[84,268,452,636];
    const active=row.edges[k];
    const direct=row.edges.every(([a,b])=>b===a+1);
    const paths=row.edges.map(([a,b],i)=>{
      const style=i===k?'#087567':'#90aaa9', l=xs[a],r=xs[b];
      let d='M'+(l+73)+' 100H'+(r-75);
      if(b!==a+1){
        const upper=b<a, base=upper?69:131, h=upper?16:184;
        const space=(Math.abs(b-a)-2)*8;
        d=`M${l} ${base}C${l} ${h+(upper?-space:space)} ${r} ${h+(upper?-space:space)} ${r} ${base+(upper?-3:3)}`;
      }
      return `<path d="${d}" fill="none" stroke="${style}" stroke-width="${i===k?2.8:1.7}" marker-end="url(#rt-arr-${i===k?1:0})"/>`
    });
    return `<svg class="rt-diagram" viewBox="0 ${direct?'58 720 86':'0 720 200'}" role="img" aria-label="${E(row.edges.map(([a,b])=>row.nodes[a]+'指向'+row.nodes[b]).join('，'))}">
      <defs>${['#90aaa9','#087567'].map((c,i)=>`<marker id="rt-arr-${i}" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0,0 L6,3 L0,6Z" fill="${c}"/></marker>`).join('')}</defs>
      ${paths.join('')}${row.nodes.map((s,i)=>{
        const high=active[0]===i||active[1]===i,parts=Array.from(s),n=Math.ceil(parts.length/2);
        const seg=parts.length>8?[parts.slice(0,n).join(''),parts.slice(n).join('')]:[s];
        return `<rect x="${xs[i]-71}" y="70" width="142" height="60" rx="8" fill="${high?'#e3f4ee':'#fff'}" stroke="${high?'#28867b':'#c5d7d8'}"/>
          <text text-anchor="middle" fill="${high?'#064f46':'#294557'}" font-weight="600" font-size="15">${seg.map((p,j)=>`<tspan x="${xs[i]}" y="${seg.length===1?105:95+j*20}">${E(p)}</tspan>`).join('')}</text>`
      }).join('')}</svg>`
  }
  function diagram(row,i){
    return `${relationSVG(row,i)}<div class="rt-edges">${row.edges.map(([a,b],k)=>`<button type="button" data-rt-edge="${k}" aria-pressed="${i===k}">${E(row.nodes[a])} → ${E(row.nodes[b])}</button>`).join('')}</div>
    <p class="rt-edge-caption" aria-live="polite">${E(row.edges[i][2])}</p>`
  }
  function theory(el,row,ctx){
    const lab=g.RTExperiments?.ids?.includes(row.id);
    const related=row.general?[ctx.frameworks.find(x=>x.id===row.relatedFrame)]:matchedModels(ctx,row).map(t=>ctx.frameworks.find(x=>x.id===g.RTCore.bridges[t.id][1])).filter(Boolean);
    el.innerHTML=`<section class="rt-block">
      <div class="rt-line"><span class="rt-eyebrow">${E(row.group)}</span><button class="rt-link" data-rt-file>导出方法卡 ↓</button></div>
      <h2>${E(row.name)}</h2><span class="rt-en">${E(row.en)}</span>
      <h3 class="rt-question">${E(row.question)}</h3><p>${E(row.principle)}</p>
      <div class="rt-toolsrow">${lab?'<button class="rt-btn main" data-rt-try>进入交互推演 ↓</button>':''}<button class="rt-btn ${lab?'':'main'}" data-rt-compose>带入研究方案 →</button>
      ${related[0]?`<a href="${idLink(related[0].id)}">${E(related[0].name)} ↗</a>`:''}</div>
      <div class="rt-mechanism"><div class="rt-line"><h3>作用机制</h3><small>点击关系查看传导条件</small></div><div data-rt-diagram>${diagram(row,0)}</div></div>
      <p class="rt-origin"><b>理论脉络</b>　${E(row.origin)}</p>
    </section>
    ${lab?'<section class="rt-block rt-experiment"><h3 tabindex="-1">交互推演</h3><div data-rt-lab></div></section>':''}
    <section class="rt-block"><h3>如何验证</h3><dl class="rt-method">
      ${[['研究假设',row.hypothesis],['所需证据',row.evidence.join('、')],['验证方法',row.method],['应用示例',row.example],['适用边界',row.limit]].map(([k,v])=>`<div><dt>${k}</dt><dd>${E(v)}</dd></div>`).join('')}
    </dl></section>${models(ctx,row)}${sources(row)}`;
    const graphic=el.querySelector('[data-rt-diagram]');
    graphic.onclick=e=>{const b=e.target.closest('[data-rt-edge]');if(!b)return;
      graphic.innerHTML=diagram(row,Number(b.dataset.rtEdge));graphic.querySelector('button[aria-pressed=true]').focus({preventScroll:true})};
    el.querySelector('[data-rt-compose]').onclick=()=>openPlan({title:ctx.scope.title||row.question,theory:row.id,methodOnly:g.RTScope.hasScope(ctx.scope),notes:'方法示例（待核实）\n'+row.hypothesis+'\n'+row.method+'\n'+row.limit});
    el.querySelector('[data-rt-file]').onclick=()=>{
      const t=['# '+row.name,row.en,row.origin,row.question,row.principle,'## 作用机制',...row.edges.map(([a,b,n])=>row.nodes[a]+' → '+row.nodes[b]+'\n\n'+n),
        '## 研究假设',row.hypothesis,'## 所需证据',...row.evidence,'## 验证方法',row.method,'## 应用示例',row.example,'## 适用边界',row.limit,...(row.general?[]:['## 可配合使用的模型',...matchedModels(ctx,row).map(x=>x.name+'  '+x.href)]),'## 参考文献',...row.refs.map(([t,u])=>t+'  '+u)];
      ctx.download(row.name+'-研究方法.md',t.join('\n\n'),'text/markdown;charset=utf-8')
    };
    if(lab){
      const h=el.querySelector('.rt-experiment h3');
      el.querySelector('[data-rt-try]').onclick=()=>{h.focus({preventScroll:true});h.scrollIntoView({block:'start'})};
      cleanup=g.RTExperiments.render(el.querySelector('[data-rt-lab]'),row.id,ctx);
    }
    bindPapers(el,row)
  }

  function framework(el,row,ctx){
    const variant=row.general?'general':'power';
    const draftKey=JSON.stringify([row.id,variant,ctx.scope]);
    if(!drafts.has(draftKey))drafts.set(draftKey,{...g.RTCore.blanks(row),title:ctx.scope.title});
    const state=drafts.get(draftKey);
    function progress(){
      const written=state.values.filter(([q])=>q.trim()).length, reviewed=state.values.filter(v=>v[2]==='有依据').length;
      el.querySelector('[data-rt-progress]').textContent=`已填 ${written} / ${row.dimensions.length}　已列依据 ${reviewed} 项`;
    }
    function draw(){
      el.innerHTML=`<section class="rt-block">
        <div class="rt-line"><span class="rt-eyebrow">${E(row.group)}</span><button class="rt-link" type="button" data-rt-import>读取工作表 ↑</button></div>
        <h2>${E(row.name)}</h2><p>${E(row.purpose)}</p>
        <details class="rt-process"><summary>分析步骤与预期成果</summary><ol>${row.steps.map(s=>`<li>${E(s)}</li>`).join('')}</ol><p>${E(row.output)}</p></details>
        <div class="rt-case"><div class="rt-line"><small>教学案例</small><button class="rt-link" type="button" data-rt-fill>将示例填入空白项 ↓</button></div><h3>${E(row.example)}</h3><p>${E(row.question)}</p></div>
        <div class="rt-line"><h3>研究工作表</h3><small data-rt-progress></small></div>
        <p class="rt-note">填写内容仅保留在本标签页。示例均为待验证的研究设想，请用核实后的依据替换。</p>
        <label class="rt-field">研究题目<input data-rt-title maxlength="240" placeholder="填写本次研究题目" value="${E(state.title)}"></label>
        <div class="rt-dims">${row.dimensions.map(([name,q,ex,proof],i)=>`<section>
          <div class="rt-line"><h4><em>${String(i+1).padStart(2,'0')}</em>${E(name)}</h4>
          <select aria-label="${E(name)}的证据状态" data-rt-dim="${i}" data-rt-col="2">${['未核','需补证','有依据','不适用'].map(v=>`<option${v===state.values[i][2]?' selected':''}>${v}</option>`).join('')}</select></div>
          <p>${E(q)}</p>
          <details><summary>查看示例和取证提示</summary><b>示例</b>　${E(ex)}<br><b>取证</b>　${E(proof)}</details>
          <div class="rt-editrow">${['初步判断','证据出处或待核事项'].map((lab,j)=>`<label>${lab}<textarea data-rt-dim="${i}" data-rt-col="${j}" rows="3" maxlength="1400" placeholder="${E(j?proof:'围绕上方问题填写')}">${E(state.values[i][j])}</textarea></label>`).join('')}</div>
        </section>`).join('')}</div>
        <p class="rt-origin"><b>适用边界</b>　${E(row.limit)}</p>
        <div class="rt-toolsrow"><button class="rt-btn main" data-rt-compose>带入研究方案 →</button><button class="rt-btn" data-rt-save>保存工作表</button><button class="rt-btn" data-rt-export>导出 CSV</button></div>
        <input type="file" data-rt-json hidden accept=".json,application/json">
        <p class="rt-note" data-rt-feedback role="status"></p>
      </section>${models(ctx,row)}${sources(row)}`;
      progress();bindPapers(el,row);
      const act=(sel,fn)=>el.querySelector('[data-rt-'+sel+']').onclick=fn;
      act('fill',()=>{
        if(state.title.trim()&&state.title!=='【教学示例】'+row.example&&!confirm('将教学假设填入当前课题的空白项并标为需补证？'))return;
        if(!state.title.trim())state.title='【教学示例】'+row.example;
        let count=0;
        state.values.forEach((v,i)=>{if(!v[0].trim()&&!v[1].trim()&&v[2]==='未核'){v[0]='【教学假设】'+row.dimensions[i][2];v[2]='需补证';count++}});
        draw();notify(count?'已填入 '+count+' 项教学假设，请复核后使用。':'没有可填入的空白项。')
      });
      act('save',()=>ctx.download(row.name+'-工作表.json',JSON.stringify({format:'research-framework-v2',variant,id:row.id,...state},null,2),'application/json'));
      act('export',()=>ctx.download(row.name+'-分析记录.csv',ctx.csv(g.RTCore.frameRows(row,state)),'text/csv;charset=utf-8'));
      act('compose',()=>{
        const lines=state.values.map(([v,ref,status],i)=>`${row.dimensions[i][0]}（${status}）　${v.trim()||row.dimensions[i][1]}　${ref.trim()||'待核实 '+row.dimensions[i][3]}`);
        openPlan({title:state.title.trim()||row.question,framework:row.id,methodOnly:g.RTScope.hasScope(ctx.scope),notes:[row.name,...lines,row.limit].join('\n')});
      });
      const input=el.querySelector('[data-rt-json]');
      act('import',()=>input.click());
      input.onchange=async()=>{
        const file=input.files[0];if(!file)return;
        try{
          if(file.size>512*1024)throw Error('请选择小于 512 KB 的本框架工作表。');
          const saved=g.RTCore.safeDraft(row,JSON.parse((await file.text()).replace(/^\uFEFF/,'')));
          if(!el.isConnected)return;
          if((state.title||state.values.some(v=>v[0]||v[1]||v[2]!=='未核'))&&!confirm('用所选工作表替换本框架的当前内容？其他框架不受影响。'))return;
          Object.assign(state,saved);draw();notify('已恢复工作表。')
        }catch(e){el.querySelector('[data-rt-feedback]').textContent=e instanceof SyntaxError?'文件内容无法读取，请选择本工具导出的 JSON。':e.message}
        finally{input.value=''}
      };
    }
    draw();
    function edit(ev){
      const b=ev.target;
      if(b.hasAttribute('data-rt-title'))state.title=b.value;
      if(!b.hasAttribute('data-rt-dim'))return;
      const i=Number(b.dataset.rtDim),j=Number(b.dataset.rtCol),v=state.values[i];
      v[j]=b.value;
      if(v[2]==='有依据'&&(j!==2||!v[1].trim()||!v[0].trim()||v[0].includes('【教学假设】'))){
        v[2]='需补证';el.querySelector(`[data-rt-dim="${i}"][data-rt-col="2"]`).value=v[2];
        notify('请填写自己的判断和证据出处，核对后再标为有依据。')
      }
      progress()
    }
    el.oninput=edit;el.onchange=ev=>{if(ev.target.tagName==='SELECT')edit(ev)}
  }
  function library(host,ctx,section,key){
    const th=section==='theory', data=th?ctx.theories:ctx.frameworks, n=th?'理论模型':'分析框架';
    const groups=[...new Set(data.map(x=>x.group))], state=filters[section];
    const S=g.RTScope;
    const recommended=S.hasScope(ctx.scope)?S.guide(ctx.scope).map(x=>x[section]):th?['t43','t47','t50']:['f27','f32','f33'];
    const current=data.find(x=>x.id===key)||data.find(x=>x.id===picks[section])||data.find(x=>x.id===recommended[0])||data[0];
    if(!current){host.textContent='此栏目未能载入，请重试。';return}
    const c=g.RTCore, all=c.index(ctx).filter(x=>x.kind===section);
    const table=new Map(data.map(x=>[x.id,x]));
    function filter(){return c.rank(all,state.term,ctx.scope).filter(x=>!state.group||state.group===table.get(x.id).group)}
    if(key&&!filter().some(x=>x.id===key))Object.assign(state,{group:'',term:''});
    picks[section]=current.id;
    document.title=current.name+' · 研究工具箱';
    host.innerHTML=`<div class="rt-wrap">
      <aside class="rt-browser" aria-label="${n}选择">
        <div class="rt-line"><h1>${th?'理论模型库':'分析框架库'}</h1><span class="rt-count" aria-live="polite"></span></div>
        <div class="rt-selectors">
          <input type="search" autocomplete="off" placeholder="搜索${n}或关键词" maxlength="120" value="${E(state.term)}" aria-label="搜索${n}">
          <select aria-label="筛选${n}分类"><option value="">全部分类</option>${groups.map(s=>`<option${state.group===s?' selected':''}>${E(s)}</option>`).join('')}</select>
        </div>
        <div class="rtt-recommend"><small>${S.hasScope(ctx.scope)?'按课题设置推荐':'常用方法'}</small>${recommended.map(id=>`<a href="${idLink(id)}">${E(table.get(id)?.name)} ↗</a>`).join('')}</div>
        <nav class="rt-list" aria-label="${n}条目"></nav>
      </aside>
      <article class="rt-record"></article></div>`;
    const list=host.querySelector('.rt-list'),select=host.querySelector('.rt-selectors select'),input=host.querySelector('.rt-selectors input');
    function paint(scroll){
      const rows=filter();
      host.querySelector('.rt-count').textContent=rows.length+' / '+data.length;
      let last='';
      list.innerHTML=rows.map(x=>{
        const row=table.get(x.id),header=last!==row.group&&!state.term?`<b>${E(row.group)}</b>`:'';last=row.group;
        return `${header}<a href="${x.href}"${x.id===current.id?' aria-current="page"':''}>${E(x.name)}${th&&g.RTExperiments?.ids.includes(x.id)?'<small>推演</small>':''}</a>`
      }).join('')||'<p>未找到条目。<button type="button" class="rt-link">清除筛选</button></p>';
      const chosen=list.querySelector('[aria-current]');
      if(scroll&&chosen)list.scrollTop=Math.max(0,chosen.offsetTop-list.clientHeight*.42)
    }
    input.oninput=()=>{state.term=input.value;paint(false)};
    input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)list.querySelector('a')?.click()};
    select.onchange=()=>{state.group=select.value;paint(false)};
    list.onclick=e=>{if(e.target.closest('button')){state.term=input.value='';state.group=select.value='';paint(true)}};
    paint(true);
    (th?theory:framework)(host.querySelector('.rt-record'),current,ctx)
  }
  function reverse(host,ctx,id){
    const model=ctx.tools.find(x=>x.id===id);
    if(!model){host.innerHTML='<a href="#tools">前往定量模型 →</a>';return}
    const core=g.RTCore, pair=core.bridges[id], items=core.index(ctx);
    const eligible=[...ctx.theories,...ctx.frameworks,...ctx.policies].filter(x=>x.tools?.includes(id)).map(x=>x.id);
    const records=[...new Set([...pair.slice(0,2),...eligible])].map(key=>items.find(x=>x.id===key)).filter(Boolean);
    host.innerHTML=title(model.name,pair[2],`<a class="rt-btn" href="${model.href}">返回模型 →</a>`)+
      `<section class="rt-block"><h2>可配合使用的方法</h2><p class="rt-note">这些方法能帮助确定研究假设、需要核实的资料及其他可能解释。具体测算范围请对照模型说明。</p>${records.map(entry).join('')}</section>`
  }
  function render(mount,hash,tools,getData){
    dispose();
    const [,section,key]=String(hash).slice(1).split('/');
    const S=g.RTScope,T=g.RTTopic;
    if(section==='design'&&!key&&pendingScope&&!incoming)incoming={title:active.title,scope:active};
    const local=section==='links'?{...active,levels:[...S.levels(active),'power']}:active;
    const ctx={...g.RTCore.context(tools,local),getData,openPlan,notify,incoming:section==='design'?incoming:null};
    mount.innerHTML='<div class="rt-root"><div data-rtt-bar></div><div data-rtt-view></div></div><div class="rt-notice" role="status" hidden></div>';
    const host=mount.querySelector('[data-rtt-view]'),bar=mount.querySelector('[data-rtt-bar]');
    const primary=!section||['cases','chat','read'].includes(section);
    function toolbar(){
      if(primary||section==='links'||section==='studio')return;
      bar.innerHTML=T.markup(active,true);
      T.bind(bar,ctx.apply);
    }
    ctx.setScope=s=>{
      active=S.normalize(s);ctx.scope=active;
      picks.theory=picks.framework='';
      for(const st of Object.values(filters))Object.assign(st,{term:'',group:''});
      Object.assign(home,{q:'',kind:'',show:8});
      toolbar();
    };
    ctx.apply=s=>{
      ctx.setScope(s);
      pendingScope=S.hasScope(active);
      if(section==='design')incoming={title:active.title,scope:active};
      const target=section?'#methods/'+section:'#methods';
      if(location.hash!==target){location.hash=target;return}
      render(mount,target,tools,getData);
      if(section==='studio'&&S.hasScope(active))mount.querySelector('[data-rtt-result]')?.focus();
    };
    toolbar();
    if(primary){cleanup=g.RTGallery.render(host,section,key,ctx);return}
    if(section==='theory'||section==='framework')library(host,ctx,section,key);
    else if(section==='links')reverse(host,ctx,key);
    else if(section==='compare'){
      host.innerHTML=title('多层次研判','围绕同一课题，分别记录各方的问题、证据和行动，检查跨层次判断的成立条件。')+'<div data-rt-module></div>';
      cleanup=g.RTCompare.render(host.querySelector('[data-rt-module]'),key,ctx);
    }else if(section==='policy'||section==='design'){
      const p=section==='policy',api=p?g.RTPolicy:g.RTDesign;
      host.innerHTML=(p?title('政策研究工具','从原文识别政策目标、责任主体和执行条件，比较不同对象的利益和行为变化。',S.isPower(ctx.scope)?links([['#load/lab/42','电力政策原文与条款对照']]):''):
        title('研究方案设计','从实际课题或示范选题开始，确定调研对象、证据和论证路径。',links([['#methods/compare','多层次研判']])))+'<div data-rt-module></div>';
      const id=api.items.some(x=>x.id===key)?key:undefined;
      cleanup=api.render(host.querySelector('[data-rt-module]'),id,ctx);
      if(!p){if(!key)pendingScope=false;incoming=null;}
    }else landing(host,ctx);
  }
  g.LabResearchTools={render,dispose,current:()=>g.RTScope.normalize(active)};
})(globalThis);
