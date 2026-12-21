// 浏览时仅展示、检索和组合公开的方法卡。个人方案和表单不进入这里的目录。
(function(g){
'use strict';
const E=v=>g.RTCore.esc(v);
const kinds={theory:'理论',method:'研究方法',framework:'分析框架',model:'定量模型',policy:'政策工具',case:'应用案例'};
const policy=[
  ['把提出、试点、发布、生效和实际执行分开排列，识别真正改变行为的时间。','回顾市场准入改革，从文件发布追到企业首次获批，查明企业实际何时具备参与条件。','历次文件|实施细则|首批办理记录','发布时点不能直接作为生效或执行时点。'],
  ['把每条措施按作用方式和对象归类，检查哪些环节得到支持，哪些仍缺条件。','研究中小企业数字化，区分资金补贴、人员培训和公共平台，核对企业最难获得的是哪项支持。','政策条款|分类标准|受益主体访谈','措施数量反映文本安排，实际投入和覆盖另查。'],
  ['将每项政策目标与具体办法、责任主体及资源逐一对照，检查能否落实。','研究科技成果转化，核对中试支持、首批采购和知识产权安排能否衔接。','目标清单|执行任务|责任分工','措施与目标相关，不代表已经有效。'],
  ['围绕同一问题比较规则、实际流程和执行结果，区分可推广做法与地方条件。','比较三个园区办理项目审批的流程，查明缩短时限来自并联审批还是项目类型差异。','可比案例|流程和时限记录|当地执行条件','优先选择起点和任务相近的比较对象。'],
  ['把同时作用于同一对象的政策放在一起，识别目标相同但激励方向不同的环节。','分析绿色改造补贴与短期经营考核能否兼容，追踪项目预算由谁决定、收益如何确认。','有效条款|考核规则|企业选择记录','文字差异需要结合适用时间和具体对象判断。'],
  ['按决策权、利益和成本分配梳理相关方，找出最需要协商的事项。','研究公共充电设施建设，分别询问物业、居民、运营商的费用负担、服务责任及退出条件。','权责关系|各方访谈|费用与收益分配','同时关注发言机会少、承担成本较高的群体。'],
  ['从一条规则出发，逐项核对激励变化、主体行动和最终影响。','判断统一采购标准能否帮助小企业进入市场，依次检查资质、投标、成交和回款。','规则版本|行为记录|落选样本','每个环节都要找反例，不能直接从意图推断结果。'],
  ['通过实施前后变化、合适的参照案例和执行证据，判断政策贡献与其他解释。','比较采用与未采用研发券的同类企业，核对原有研发趋势、同期订单与新增研发活动。','实施时间|基期资料|对照样本','先查两组起点差异和其他冲击，再判断能否归因。'],
  ['改变一项关键假设，比较不同情景下各方会怎样行动，并给出可提前观察的信号。','推演关键部件进口受限时，企业会优先备货、转向替代还是调整产品线。','关键假设|替代条件|响应时长','情景是条件推演，未经校准不能解释为发生概率。'],
  ['把建议拆成受益对象、实施主体、操作条件、潜在代价和复核办法。','对比全面推广与分区试点两种公共服务改革方案，列出触发扩大、调整或退出的条件。','执行权限|可用资源|试点反馈','要明确代价和执行权限，区分研究建议与现行要求。']
];
const featured=['t43','f32','m04','t50','p07','pe-gap-elasticity','m03','f25','t40','f33','load-balance','m05','t42','t37','f29','m02','f07','t11'];
const caseOrder=['d11','d12','d13','d14','d15','d18','d21','d20','d17','d16','d19','d22'];
const state={type:'',q:'',group:'',limit:12,caseQ:'',caseGroup:'',caseLimit:12,back:'#methods',selected:new Set(),focusId:''};
const cue={
  theory:'解释机制',method:'调查取证',framework:'梳理问题',model:'估算与验证',policy:'评估政策',case:'查看思路'
};
const paths={
  theory:'M12 4a6 6 0 0 0-4 10.5L9 17h6l1-2.5A6 6 0 0 0 12 4ZM10 20h4M12 1v1M2 9l2 .4M20 9.4l2-.4',
  method:'M10 3a7 7 0 1 0 .01 0M15 15l6 6M7 10l2 2 4-4',
  framework:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  model:'M3 3v18h18M7 16l4-6 4 3 6-9M8 20v-1M12 20v-6M16 20v-3M20 20V11',
  policy:'M5 21V3h10l4 4v14zM14 3v5h5M8 12h7M8 16h5',
  case:'M3 5h7l2 3h9v12H3zM7 12h10M7 16h7',
  chat:'M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2h-8l-6 4v-4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM7 9h10M7 13h6',
  search:'M10 3a7 7 0 1 0 .01 0M15 15l6 6',
  arrow:'M4 12h15m-6-6 6 6-6 6',send:'M12 20V4m-7 7 7-7 7 7',plus:'M5 12h14M12 5v14',check:'M5 12l4 4L19 6'
};
const icon=k=>`<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="${paths[k]||paths.case}"/></svg>`;
const label=(x)=>`<span class="rg-badge" data-rg-color="${x.kind}">${icon(x.kind)}${kinds[x.kind]}</span>`;
const order=(a,ids)=>{const ranks=new Map(ids.map((id,i)=>[id,i]));return [...a].sort((x,y)=>(ranks.get(x.id)??999)-(ranks.get(y.id)??999))};
const pack=(x,kind,fields)=>({id:x.id,name:x.name,group:x.group||'',question:x.question||'',kind,tags:x.tags||[],levels:g.RTScope.forRow(x),refs:x.refs||[],...fields});
function catalogue(ctx){
  const general=x=>g.RTScope.adapt(x,{});
  const theories=ctx.theories.map(general).map(x=>pack(x,'theory',{
    intro:x.principle,example:x.example,steps:[x.hypothesis,x.method],evidence:x.evidence,limit:x.limit,
    chain:x.nodes,subtitle:x.en,origin:x.origin,link:g.RTCore.resolve(x.id),action:'查看机制图与出处'
  }));
  const methods=(g.RTMethods||[]).map(x=>pack(x,'method',x));
  const frames=ctx.frameworks.map(general).map(x=>pack(x,'framework',{
    intro:x.purpose,example:x.example,steps:x.steps,evidence:x.dimensions.map(d=>d[3]),dimensions:x.dimensions,
    limit:x.limit,link:g.RTCore.resolve(x.id),action:'打开分析工作表'
  }));
  const models=ctx.tools.map(x=>pack(x,'model',{...g.RTModelNotes?.[x.id],link:x.href,action:'进入定量模型',levels:['power'],
    caution:ctx.getData?.()?.toolUsage?.[x.id]?.level==='暂缓'}));
  const policies=(g.RTPolicy?.itemsFor({})||ctx.policies).map((x,i)=>{
    const [intro,example,ev,limit]=policy[i];
    return pack(x,'policy',{intro,example,evidence:ev.split('|'),limit,group:i<3?'目标与措施':i<7?'对照与传导':'评价与建议',
      link:g.RTCore.resolve(x.id),action:'打开政策工作表'});
  });
  const rows=order([...theories,...methods,...frames,...models,...policies],featured);
  const names=new Map(rows.map(x=>[x.id,x.name]));
  const cases=order(ctx.examples.map(x=>pack(x,'case',{
    group:g.RTScope.levelNames[g.RTScope.levels(x.scope)[0]]||'专题',intro:x.values.question,example:x.values.logic,
    steps:x.path,evidence:[x.values.materials,x.values.survey],limit:x.values.limit,
    question:x.scope.subject,methods:Object.values(x.choices).flat().filter(id=>names.has(id)),output:x.values.output,
    link:g.RTCore.resolve(x.id),action:'打开完整示范方案'
  })),caseOrder);
  const byId=new Map([...rows,...cases].map(x=>[x.id,x]));
  return {rows,cases,byId}
}
const norm=s=>String(s??'').toLowerCase().normalize('NFKC').replace(/[\s、，,。]+/g,'');
function search(list,q,kind='',group=''){
  const tokens=String(q||'').trim().split(/[\s，,、]+/).map(norm).filter(Boolean);
  return list.filter(x=>(!kind||kind===x.kind)&&(!group||group===x.group||x.kind==='case'&&x.levels.includes(group)))
    .map(x=>{
      const name=norm(x.name),keys=norm([x.id,x.subtitle,x.group,kinds[x.kind],...x.tags,...x.levels.map(k=>g.RTScope.levelNames[k])].join(' '));
      const body=norm([x.question,x.intro,x.example,...(x.evidence||[])].join(' '));
      const scores=tokens.map(t=>name===t||x.id===t?60:name.includes(t)?25:keys.includes(t)?12:body.includes(t)?3:0);
      return {x,score:scores.includes(0)?-1:scores.reduce((a,b)=>a+b,0)};
    }).filter(x=>x.score>=0).sort((a,b)=>b.score-a.score).map(x=>x.x)
}
function toggle(id,cat,notify){
  if(state.selected.delete(id))return true;
  if(!cat.byId.has(id)||cat.byId.get(id).kind==='case')return false;
  if(state.selected.size>=8){notify?.('可同时组合 8 项，请先移除不需要的条目。');return false}
  state.selected.add(id);return true;
}
function pickButton(x,full=false){
  const on=state.selected.has(x.id),title=on?'移出组合':'加入组合';
  return `<button type="button" class="rg-pick${full?' rg-wide':''}" data-rg-pick="${E(x.id)}" aria-pressed="${on}" aria-label="${title} · ${E(x.name)}" title="${title}">${icon(on?'check':'plus')}${full?(on?'已选用':'加入组合'):''}</button>`
}
const link=x=>`#methods/read/${x.id}`;
function basket(cat){
  return `<div class="rg-bag" data-rg-bag ${state.selected.size?'':'hidden'}><div><b>已选 ${state.selected.size} 项</b>${[...state.selected].map(id=>`<button type="button" data-rg-pick="${E(id)}" aria-label="移除${E(cat.byId.get(id)?.name)}">${E(cat.byId.get(id)?.name)} ×</button>`).join('')}</div><a class="rg-action" href="#methods/chat">带入课题选法 ${icon('arrow')}</a></div>`;
}
function card(x){
  const question=x.kind==='case'?x.example:(x.kind==='framework'||x.kind==='theory')?x.question:x.example;
  const lead=(x.intro||'').match(/^.{20,82}?[。！？]/u)?.[0]||x.intro;
  return `<article class="rg-card" data-rg-color="${x.kind}">
    <div class="rg-line">${label(x)}<span>${E(x.group)}</span></div>
    <h2><a href="${link(x)}" data-rg-read="${E(x.id)}">${E(x.name)}</a></h2>
    <p>${E(lead)}</p>
    <div class="rg-example"><b>${x.kind==='case'?'分析思路':'应用举例'}</b><span>${E(question)}</span></div>
    <div class="rg-line rg-foot"><a href="${link(x)}" data-rg-read="${E(x.id)}">${x.kind==='case'?'查看研究设计':'查看介绍与用法'} ${icon('arrow')}</a>${x.kind==='case'?'':pickButton(x)}${g.LabSelections?.method(x,link(x),lead,question)||''}</div>
  </article>`;
}
function detail(host,x,cat,ctx){
  const related=x.kind==='case'?x.methods.map(id=>cat.byId.get(id)):cat.cases.filter(v=>v.methods.includes(x.id)).slice(0,3);
  const back=state.back==='#methods/chat'?'返回课题选法':state.back==='#methods/cases'?'返回应用案例':'返回方法库';
  const refs=(x.refs||[]).filter(([t,u])=>t&&g.RTCore.url(u));
  const origin=x.kind==='model'&&g.LabReturnToModel?.(x.id);
  const next=x.link?`<a class="rg-action" href="${E(origin||x.link)}">${origin?'返回原模型页面':E(x.action)} ${icon('arrow')}</a>`:'';
  const methods=x.kind==='case';
  function draw(){
    host.innerHTML=`<div class="rg-view rg-detail"><div class="rg-line"><a href="${state.back}" class="rg-back">← ${back}</a><a href="#methods/chat">课题选法 · 已选 ${state.selected.size} 项 →</a></div>
      <article><header>${label(x)}<h1>${E(x.name)}</h1>${x.subtitle?`<small>${E(x.subtitle)}</small>`:''}
      <p>${E(x.intro)}</p>
      ${x.chain?`<div class="rg-chain">${x.chain.map(n=>`<span>${E(n)}</span>`).join('')}</div>`:''}
      </header>
      <div class="rg-split"><div>
        <section class="rg-callout"><h2>${methods?'分析思路':'应用举例'}</h2>
          ${x.question&&x.kind!=='case'?`<strong>${E(x.question)}</strong>`:''}<p>${E(x.example)}</p></section>
        ${x.steps?.length?`<h2>${x.kind==='theory'?'研究假设与验证办法':'怎么做'}</h2><ol>${x.steps.map(v=>`<li>${E(v)}</li>`).join('')}</ol>`:''}
        ${x.dimensions?`<details><summary>展开 ${x.dimensions.length} 个分析维度</summary>${x.dimensions.map(([n,q,s])=>`<h3>${E(n)}</h3><p>${E(q)} ${E(s)}</p>`).join('')}</details>`:''}
        ${x.output?`<h2>预期成果</h2><p>${E(x.output)}</p>`:''}
        ${x.origin?`<h2>理论脉络</h2><p>${E(x.origin)}</p>`:''}
        ${refs.length?`<h2>方法出处</h2>${refs.map(([t,u])=>`<a class="rg-ref" href="${E(g.RTCore.url(u))}" target="_blank" rel="noopener noreferrer">${E(t)} ↗</a>`).join('')}`:''}
      </div><aside><h2>需要哪些资料</h2><ul>${x.evidence.map(t=>`<li>${E(t)}</li>`).join('')}</ul>
        <h2>适用边界</h2><p>${E(x.limit)}</p>${x.caution?'<p class="rg-warn">此模型暂缓正式引用，仅供试用。</p>':''}
        ${related.length?`<h2>${methods?'涉及的方法':'相关课题'}</h2>${related.map(y=>`<a class="rg-ref" href="${link(y)}">${E(y.name)} ↗</a>`).join('')}`:''}
      </aside></div>
      <footer class="rg-actions">${methods?'':pickButton(x,true)}<button type="button" class="rg-action light" data-rg-ask>${methods?'用此题选方法':'在对话中使用'}</button>${next}</footer>
      </article></div>`;
    host.querySelector('[data-rg-ask]').onclick=()=>{
      if(!methods&&!state.selected.has(x.id)&&!toggle(x.id,cat,ctx.notify))return;
      g.RTDialogue.prefill(methods?x.name:`我想采用“${x.name}”，课题是`);
      location.hash='#methods/chat'
    };
  }
  host.onclick=e=>{if(e.target.closest('[data-rg-pick]')&&toggle(x.id,cat,ctx.notify))draw()};
  draw();
}
function browse(host,caseMode,cat,ctx){
  const src=caseMode?cat.cases:cat.rows,z=state;
  const qKey=caseMode?'caseQ':'q',gKey=caseMode?'caseGroup':'group',nKey=caseMode?'caseLimit':'limit';
  const types=caseMode?[]:Object.keys(kinds).filter(k=>k!=='case');
  const title=caseMode?'应用案例':'研究方法库';
  const copy=caseMode?'从研究问题看方法怎样组合，打开案例可查看取证路径与适用边界。':'按类别浏览，了解每种方法能解决什么问题、怎样用到课题中。';
  host.innerHTML=`<div class="rg-view">
    <div class="rg-top"><div><h1>${title}</h1><p>${copy}</p></div>
    <a class="rg-action" href="#methods/chat">${icon('chat')} 输入课题选方法 ${icon('arrow')}</a></div>
    <div class="rg-tabs" data-rg-tabs aria-label="按类别浏览"></div>
    <div class="rg-filters"><label class="rg-query">${icon('search')}<input type="search" aria-label="检索${title}" maxlength="100" data-rg-q autocomplete="off" placeholder="${caseMode?'搜索课题或应用场景':'搜索名称、研究问题或应用场景'}" value="${E(z[qKey])}"></label>
    <select aria-label="细分领域" data-rg-group></select><span data-rg-count aria-live="polite"></span></div>
    <div data-rg-grid class="rg-grid"></div><div class="rg-bottom" data-rg-more></div><div data-rg-basket></div>
  </div>`;
  const get=s=>host.querySelector('[data-rg-'+s+']'),input=get('q'),group=get('group');
  function nav(){
    get('tabs').innerHTML=caseMode?'':['',...types].map(k=>`<button type="button" data-rg-kind="${k}" aria-pressed="${z.type===k}">${k?kinds[k]:'全部'}<small>${k?src.filter(x=>x.kind===k).length:src.length}</small></button>`).join('');
    const opts=caseMode?Object.entries(g.RTScope.levelNames).filter(([k])=>src.some(x=>x.levels.includes(k))):[...new Set(src.filter(x=>!z.type||x.kind===z.type).map(x=>x.group))].sort((a,b)=>a.localeCompare(b,'zh-CN')).map(x=>[x,x]);
    group.innerHTML=`<option value="">${caseMode?'全部研究对象':'全部领域'}</option>`+opts.map(([k,n])=>`<option value="${E(k)}"${z[gKey]===k?' selected':''}>${E(n)}</option>`).join('');
  }
  function paint(){
    const rows=search(src,z[qKey],caseMode?'':z.type,z[gKey]);
    get('count').textContent=`共 ${rows.length} ${caseMode?'个案例':'项'}`;
    get('grid').innerHTML=rows.slice(0,z[nKey]).map(card).join('')||'<p class="rg-empty">没有匹配项。可缩短关键词，或 <button class="rt-link" data-rg-reset>清空筛选</button>。</p>';
    get('more').innerHTML=rows.length>z[nKey]?`<button type="button" class="rt-btn" data-rg-load>再看 ${Math.min(12,rows.length-z[nKey])} 项 ↓</button>`:'';
    get('basket').innerHTML=basket(cat);
  }
  input.oninput=()=>{z[qKey]=input.value;z[nKey]=12;paint()};
  group.onchange=()=>{z[gKey]=group.value;z[nKey]=12;paint()};
  host.onclick=e=>{
    const read=e.target.closest('[data-rg-read]');
    if(read){state.focusId=read.dataset.rgRead;state.back=caseMode?'#methods/cases':'#methods';return}
    const b=e.target.closest('button');if(!b)return;
    if(b.hasAttribute('data-rg-kind')){z.type=b.dataset.rgKind;z[gKey]='';z[nKey]=12;nav();paint();get('tabs').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true})}
    else if(b.hasAttribute('data-rg-reset')){z[qKey]=z[gKey]=input.value='';if(!caseMode)z.type='';z[nKey]=12;nav();paint();input.focus()}
    else if(b.hasAttribute('data-rg-load')){z[nKey]+=12;paint()}
    else if(b.hasAttribute('data-rg-pick')&&toggle(b.dataset.rgPick,cat,ctx.notify)){
      paint();get('grid').querySelector('[data-rg-pick="'+b.dataset.rgPick+'"]')?.focus({preventScroll:true})
    }
  };
  nav();paint();
  if(state.focusId&&state.back===(caseMode?'#methods/cases':'#methods')){
    const id=state.focusId;state.focusId='';
    setTimeout(()=>host.isConnected&&host.querySelector('[data-rg-read="'+id+'"]')?.scrollIntoView({block:'center'}),0);
  }
}
function render(host,section,key,ctx){
  const cat=catalogue(ctx);
  if(section==='chat'){state.back='#methods/chat';return g.RTDialogue.render(host,ctx,cat)}
  if(section==='read'&&cat.byId.has(key))return detail(host,cat.byId.get(key),cat,ctx);
  browse(host,section==='cases',cat,ctx);
}
const api={catalogue,kinds,cue,link,label,pickButton,search,toggle,state,icon,render};
g.RTGallery=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
