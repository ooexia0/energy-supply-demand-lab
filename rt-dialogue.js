// 选法对话与私人研究表单隔离。仅在专用本机服务中启用 API，逐次预览、明确发送。
(function(g){
'use strict';
const E=v=>g.RTCore.esc(v),G=()=>g.RTGallery;
const initial=()=>({history:[],input:'',preview:false,info:false,busy:false,error:'',controller:null});
let s=initial();
// 课题名称只作为当前标签页的索引。匹配正文每次由管理器按编号和版本重新返回。
const chats=new Map(),references=new WeakMap();
let project;
function status(){
  try{return g.LabMemoryUI?.status?.()||null}catch{return null}
}
function changeProject(bag){
  const name=status()?.project;
  if(typeof name!=='string'||!bag)return false;
  if(project===undefined)project=name;
  if(name===project)return false;
  s.controller?.abort();
  s.controller=null;s.busy=false;s.preview=false;s.error='';
  chats.set(project,{state:s,ids:[...bag]});
  const restored=chats.get(name);
  chats.delete(name);project=name;
  s=restored?.state||initial();
  bag.clear();
  for(const id of restored?.ids||[])bag.add(id);
  return true;
}
function localOnly(task,input,st=status()){
  if(!st?.ready||st.paused||st.project!==project)return [];
  try{
    const rows=g.LabMemoryUI[task](input);
    return Array.isArray(rows)?rows.filter(r=>r&&r.id&&r.updatedAt&&typeof r.text==='string'&&
      (r.project===project||(!r.project&&r.kind==='偏好'))).slice(0,5):[];
  }catch{return []}
}
function recall(round,st){
  const refs=references.get(round);
  if(!refs?.length)return [];
  return localOnly('resolve',refs,st).filter(r=>refs.some(x=>x.id===r.id&&x.updatedAt===r.updatedAt));
}
function localDate(stamp){
  const ms=Date.parse(stamp);
  return Number.isFinite(ms)?new Date(ms+28800000).toISOString().slice(0,10):'日期待核';
}

const starters=[
 ['公司战略','电网公司如何确定人工智能应用的优先次序？只有少量试点材料，可以做访谈。'],
 ['产业格局','人工智能怎样改变制造业的竞争格局和上下游议价能力？'],
 ['政策研究','如何判断国家科技创新政策是否解决了中试成果走向市场的难题？'],
 ['电力供需','怎样测算分时电价能否减轻广东晚峰供电压力？我有用户分时负荷数据。']
];
function prefill(text){changeProject(G()?.state?.selected);s.input=String(text).slice(0,1200);s.preview=false;s.error=''}
function turns(history){return history.map(r=>r.user).filter(Boolean).slice(-6)}
function normalizeAnswer(a,cat){
  if(!a||typeof a!=='object'||!Array.isArray(a.picks))throw Error('回复缺少方法清单。');
  const take=(x,n)=>typeof x==='string'?x.trim().slice(0,n):'';
  const picks=[];
  for(const r of a.picks){
    if(!r||!cat.byId.has(r.id)||cat.byId.get(r.id).kind==='case'||picks.some(x=>x.id===r.id))continue;
    const why=take(r.why,360),how=take(r.how,520);
    if(why&&how)picks.push({id:r.id,why,how});
    if(picks.length===5)break;
  }
  const summary=take(a.summary,640),next=take(a.next,260);
  if(!summary||(!picks.length&&(!next||a.picks.length)))throw Error('回复没有匹配到库内条目，请补充研究问题。');
  return {summary,picks,next,outline:take(a.outline,920),sample:cat.byId.get(a.sample)?.kind==='case'?a.sample:''};
}
function config(){
  if(!/^127\.0\.0\.1$/.test(g.location?.hostname||'')||g.location.protocol!=='http:')return null;
  const val=k=>g.document?.querySelector?.('meta[name="research-'+k+'"]')?.content||'';
  const token=val('token'),name=val('service');
  return token&&name?{token,name}:null;
}
function payload(history,ids,cat){
  const safe=id=>cat.byId.has(id)&&cat.byId.get(id).kind!=='case';
  return {turns:turns(history),selected:[...ids].filter(safe).slice(0,8),
    shortlist:[...new Set(history.slice(-2).flatMap(t=>t.picks.map(p=>p.id)).filter(safe))].slice(0,10)}
}
function makePlan(history,ids,cat){
  const picked=Array.from(ids).map(id=>cat.byId.get(id)).filter(x=>x&&x.kind!=='case').slice(0,8);
  const last=history[history.length-1];
  const topic=history.find(t=>t.user)?.user||'';
  const scope=g.RTScope.normalize(last?.scope);
  scope.title=(scope.title||topic).slice(0,240).replace(/[\n\r]+/g,' ');
  const lines=picked.map(x=>{
    const rec=history.slice().reverse().flatMap(t=>t.picks).find(p=>p.id===x.id);
    const why=rec?.why||x.intro,how=rec?.how||x.steps?.join(' ')||x.example;
    return {id:x.id,kind:x.kind,name:x.name,why,how,limit:x.limit,materials:x.evidence.slice(0,3).join('、')};
  });
  const notes=['方法组合与应用建议（待核实）',...turns(history).map(q=>'研究要求　'+q),...lines.map((x,i)=>(i+1)+'．'+x.name+'\n'+x.why+'\n'+x.how)];
  if(last?.outline)notes.push('拟议思路　'+last.outline);
  if(last?.next)notes.push('待明确　'+last.next);
  return {title:scope.title,scope,catalogue:lines,notes:notes.join('\n\n').slice(0,62000)}
}
function render(host,ctx,cat){
  const ui=G(),icon=ui.icon,bag=ui.state.selected,service=config();
  changeProject(bag);
  const projectQuestion=g.LabAssistant?.takeQuestion?.()||g.LabPlanningDesk?.takeQuestion?.()||g.LabProjectReview?.takeQuestion?.();
  let offered=!!(projectQuestion&&s.input);
  if(projectQuestion&&!offered)prefill(projectQuestion);
  let closed=false;
  const get=k=>host.querySelector('[data-rc-'+k+']');
  const button=(tag,name,style='')=>`<button type="button" class="rc-small ${style}" data-rc-act="${tag}">${name}</button>`;
  function memoryBar(st){
    if(!st||typeof g.LabOpenMemory!=='function')return '';
    const hint=!st.ready?'尚未就绪':st.paused?'已暂停引用':('已存 '+Number(st.count||0)+' 条'+(st.reviewCount?'，待核 '+Number(st.reviewCount)+' 条':''));
    return `<div data-rc-memory class="rc-memory">${button('memory','研究记忆')}<b>${E(st.project||'全局偏好')}</b>
      <span>${hint}</span><small>仅供本地参考，切换课题可找回本页对话</small></div>`;
  }
  function relevant(m,i,st){
    const items=recall(m,st);
    if(!items.length)return '';
    // 补充推荐只在此处展示。选法记录、方案及请求沿用不含任何记忆的原匹配。
    const extra=[];
    try{
      const result=g.RTMatch.suggest(turns(s.history.slice(0,i+1)),ctx,items);
      const first=result.picks.find(p=>cat.byId.has(p.id)&&!m.picks.some(x=>x.id===p.id));
      if(first)extra.push(first);
    }catch{}
    const cards=items.map(x=>`<div class="rc-memo-entry"><b>${E(x.kind)}</b> ${E(x.text)}<small>来源　${E(x.source||x.url||'手动记录')}　·　${localDate(x.updatedAt)} 更新${x.reviewOn?'　·　'+E(x.reviewOn)+' 复核':''}</small></div>`).join('');
    const pick=extra.map(p=>{
      const x=cat.byId.get(p.id);
      return `<div data-rc-local-pick>可补充 <a href="${E(ui.link(x))}">${E(x.name)} ↗</a>　${E(p.why)}</div>`;
    }).join('');
    return `<div class="rc-memo" data-rc-recalled><b>本轮相关记忆 · 仅本地</b>${pick}
      <details open><summary>查看 ${items.length} 条记忆与来源</summary>${cards}</details></div>`;
  }
  function welcome(){
    return `<section class="rc-welcome"><div class="rc-insignia">${icon('chat')}</div>
      <h2>你想研究什么问题？</h2>
      <p>用一句话说说课题。我会从方法库中选出适合的工具，解释选择依据和具体用法。</p>
      <div class="rc-starters">${starters.map(([name,q],i)=>`<button type="button" data-rc-act="start" data-n="${i}"><b>${name} ${icon('arrow')}</b>${E(q)}</button>`).join('')}</div></section>`;
  }
  function reply(m,i,st){
    return `<section class="rc-round">${m.user?`<div class="rc-user">${E(m.user)}</div><div class="rc-memo-row">${st?.ready&&!st.paused&&typeof g.LabOpenMemory==='function'?`<button type="button" class="rc-small" data-rc-act="remember" data-n="${i}">记住本轮</button>`:''}</div>${relevant(m,i,st)}`:''}
      <div class="rc-name">${icon(m.ai?'chat':'search')} ${m.ai?'AI 分析 · '+E(m.ai):'本地匹配 · 方法库'}</div>
      <div class="rc-answer"><p>${E(m.summary)}</p>
      ${m.picks.map((p,j)=>{
        const x=cat.byId.get(p.id);
        return `<div class="rc-choice" data-rg-color="${x.kind}">
          <div class="rg-line"><a href="${ui.link(x)}">${j+1}. ${E(x.name)} ↗</a>${ui.pickButton(x,true)}</div>
          <div><b>选择理由</b><span>${E(p.why)}</span></div><div><b>具体用法</b><span>${E(p.how)}</span></div>
          ${x.caution?'<small>暂缓正式引用，仅供试用。</small>':''}</div>`
      }).join('')}
      ${m.outline?`<p class="rc-outline">${E(m.outline)}</p>`:''}
      <div class="rc-row">${m.picks.length?`<button class="rc-small" type="button" data-rc-act="all" data-n="${i}">＋ 选用这组方法</button>`:''}
      ${m.sample?`<a class="rc-small" href="#methods/read/${E(m.sample)}">查看应用案例 ↗</a>`:''}</div>
      ${m.next?`<p class="rc-follow">${E(m.next)}</p>`:''}</div></section>`;
  }
  function side(){
    const rows=[...bag].map(id=>cat.byId.get(id)).filter(Boolean);
    return `<aside class="rc-side"><div class="rg-line"><h2>已选方法 <small>${rows.length} / 8</small></h2>${rows.length?button('clear','清空'):''}</div>
      ${rows.length?rows.map((x,i)=>`<div class="rc-selected"><div><small>${i+1}　${ui.kinds[x.kind]} · ${ui.cue[x.kind]}</small><a href="${ui.link(x)}">${E(x.name)} ↗</a></div>
      <button type="button" data-rg-pick="${E(x.id)}" aria-label="移除${E(x.name)}" title="移除">×</button></div>`).join(''):'<p>可从回复或方法库中挑选，用于同一份研究方案。</p>'}
      <a class="rc-small" href="#methods">浏览方法库 →</a>
      <button type="button" data-rc-act="plan" class="rg-action" ${rows.length?'':'disabled'}>带入研究方案 ${icon('arrow')}</button>
      ${s.history.length||bag.size?button('save','导出选法记录 ↓'):''}
      <hr><h3>AI 接口</h3><p>${service?'本机服务已就绪。每次调用前可查看即将发送的内容。':'本地匹配可以直接使用。连接模型后，还能按具体课题继续分析。'}</p>
      ${!service?'<p><a class="rg-action light" download="研究助手_API本机版.zip" href="https://ooexia0.github.io/energy-supply-demand-lab/downloads/research-assistant.zip">下载 AI 本机版 ↓</a></p><p>Windows · 需 Python 3.9 或以上版本</p>':''}
      ${button('info',s.info?'收起说明':'查看接入方式')}
      ${s.info?`<p>${service?'当前连接 '+E(service.name)+'。切换模型或断开连接请关闭并重新运行本机服务。':'如需 AI，解压配套的本机版，双击“启动研究助手.cmd”。在启动窗口输入兼容 Chat Completions 的 HTTPS 接口地址、模型名和 API Key。'}</p><p>请勿在对话中填写密钥或敏感材料。调用可能产生费用。</p>`:''}
    </aside>`
  }
  function preview(){
    if(!s.preview||!service)return '';
    const data=payload(s.history,bag,cat);
    return `<section class="rc-preview"><b>发送给 ${E(service.name)}</b>
      <p>以下是最近最多 6 条提问。请求另附已选和候选条目编号、公开方法目录及分析指令。请先去除敏感信息，模型服务可能收费。</p>
      <ol>${data.turns.map(t=>`<li>${E(t)}</li>`).join('')}</ol>
      <small>方法范围　${E([...new Set([...data.selected,...data.shortlist])].map(id=>cat.byId.get(id).name).join('、')||'公开目录')}</small>
      <div class="rc-row">${button('confirm','确认发送并分析','rc-main')}${button('cancel','取消')}</div></section>`
  }
  function draw(scroll='keep'){
    if(closed)return;
    const before=get('feed')?.scrollTop||0,st=status();
    host.innerHTML=`<div class="rg-view rc-view">
      <header class="rg-top"><div><h1>课题选法与方案助手</h1><p>${service?'本机服务已连接 · '+E(service.name):'本地匹配 · 无需密钥'}　对话仅保留在当前页面</p></div>
        <div class="rc-row">${g.LabOpenAssistant?button('consult','AI 研究助手'):''}${offered?button('insertProject','插入研究问题'):''}<a class="rc-small" href="#hotspot/assessment">AI＋规划 · 项目复核</a>${button('new','新对话')}<a class="rc-small" href="#methods">返回方法库</a></div></header>
      ${memoryBar(st)}<div class="rc-layout"><section class="rc-chat">
        <div class="rc-feed" data-rc-feed role="log" aria-label="研究对话">${s.history.length?s.history.map((m,i)=>reply(m,i,st)).join(''):welcome()}
        ${s.busy?`<p role="status">正在等待模型回复… ${button('abort','停止等待')}</p>`:''}
        ${s.error?`<p role="alert" class="rc-error">${E(s.error)}</p>`:''}${preview()}</div>
        <form class="rc-composer" data-rc-form>
          <textarea rows="3" data-rc-input maxlength="1200" aria-label="研究主题或追问" placeholder="${s.history.length?'补充对象、已有资料，或说明想换哪种研究思路…':'输入研究主题，例如，怎样评估一家企业的科技成果转化能力？'}" autocomplete="off">${E(s.input)}</textarea>
          <div class="rg-line"><span>Enter 发送，Shift + Enter 换行</span><div class="rc-row">
          ${service&&s.history.length&&!s.busy&&!s.preview?button('ai','用 AI 深入分析'):''}
          <button type="submit" class="rg-action" ${s.busy?'disabled':''}>本地选法 ${icon('send')}</button></div></div>
        </form>
      </section>${side()}</div></div>`;
    const feed=get('feed'),box=get('input'),form=get('form');
    feed.scrollTop=scroll==='last'?feed.scrollHeight:before;
    if(scroll==='answer')feed.scrollTop=Math.max(0,(feed.scrollHeight||0)-(feed.lastElementChild?.offsetHeight||0)-18);
    box.oninput=()=>{s.input=box.value};
    box.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();local(box.value)}};
    form.onsubmit=e=>{e.preventDefault();local(box.value)};
    if(scroll==='answer'||scroll==='edit')box.focus({preventScroll:true});
  }
  function refresh(){
    const switched=changeProject(bag);
    if(switched)offered=false;
    draw(switched?'last':'keep');
    return switched;
  }
  function local(value){
    if(closed||s.busy)return;
    if(changeProject(bag)){offered=false;draw('last');return}
    const q=String(value||'').trim().slice(0,1200);
    if(!q){get('input')?.focus();return}
    if(/(?:^|\s|[：:])(sk-[a-zA-Z0-9_-]{12,}|Bearer\s+\S{12,})/i.test(q)){ctx.notify('请勿在对话中输入密钥，请先移除。');return}
    const context=[...turns(s.history),q].slice(-6);
    try{
      const a=g.RTMatch.suggest(context,ctx);
      const answer=normalizeAnswer(a,cat);
      const round={user:q,...answer,scope:g.RTScope.normalize(a.scope)};
      const refs=localOnly('context',q).map(({id,updatedAt})=>({id,updatedAt}));
      if(refs.length)references.set(round,refs);
      s.history.push(round);
      s.input='';s.preview=false;s.error='';draw('answer');
    }catch{ctx.notify('暂时无法匹配，请补充研究对象或换一种表述。')}
  }
  async function ask(){
    if(!service||!s.preview||s.busy||!s.history.length)return;
    const active=s,control=new AbortController();
    const timer=setTimeout(()=>control.abort(),95000);
    active.preview=false;active.busy=true;active.controller=control;active.error='';draw('last');
    try{
      const res=await fetch('/analysis',{method:'POST',mode:'same-origin',redirect:'error',cache:'no-store',credentials:'omit',
        headers:{'Content-Type':'application/json','X-Research-Session':service.token},
        body:JSON.stringify(payload(active.history,bag,cat)),signal:control.signal});
      const obj=await res.json();
      if(!res.ok)throw Error(typeof obj?.error==='string'?obj.error.slice(0,180):'模型接口调用未成功。');
      const answer=normalizeAnswer(obj,cat);
      if(!closed&&!control.signal.aborted&&active===s&&active.controller===control)active.history.push({...answer,scope:active.history.at(-1).scope,ai:service.name});
    }catch(err){
      if(active.controller===control)active.error=control.signal.aborted?'已停止等待，服务端可能仍在处理。':err instanceof TypeError||err instanceof SyntaxError?'未能连接本机服务，请检查启动窗口。':String(err.message).slice(0,200);
    }finally{
      clearTimeout(timer);
      if(active.controller===control){
        active.busy=false;active.controller=null;
        if(active===s)draw(active.error?'last':'answer');
      }
    }
  }
  host.onclick=e=>{
    const b=e.target.closest('button');if(!b)return;
    if(changeProject(bag)){offered=false;draw('last');return}
    const a=b.dataset.rcAct,pick=b.dataset.rgPick;
    if(a==='consult'){
      const q=s.input.trim()||turns(s.history).at(-1);
      g.LabOpenAssistant?.(q?{title:'课题选法',question:q}:undefined);return
    }
    if(a==='memory'){g.LabOpenMemory?.();return}
    if(a==='remember'){
      const round=s.history[Number(b.dataset.n)],st=status();
      if(round?.user&&!round.ai&&st?.ready&&!st.paused){
        const text=Array.from(round.user).slice(0,500).join('');
        if(text!==round.user)ctx.notify('本轮问题超过500字，草稿只带入前500字。请在保存前核对。');
        g.LabOpenMemory?.({kind:'待办',text,source:'研究助手 · 本轮问题'});
      }
      return
    }
    if(pick||a==='clear'||a==='all'){
      if(pick)ui.toggle(pick,cat,ctx.notify);
      if(a==='clear')bag.clear();
      if(a==='all')for(const p of s.history[Number(b.dataset.n)].picks)if(!bag.has(p.id)&&!ui.toggle(p.id,cat,ctx.notify))break;
      s.preview=false;draw();return
    }
    if(a==='insertProject'&&offered){
      if(s.input.length+projectQuestion.length+1>1200){ctx.notify('请先缩短已输入内容，再插入项目问题。');return}
      prefill(s.input+'\n'+projectQuestion);offered=false;draw('edit');return
    }
    if(a==='start'){local(starters[Number(b.dataset.n)][1]);return}
    if(a==='info'){s.info=!s.info;draw();return}
    if(a==='new'){
      if((s.history.length||bag.size||s.input)&&!confirm('开始新对话并清空当前方法组合？已转入方案的内容会保留。'))return;
      s.controller?.abort();s=initial();bag.clear();draw('edit');return
    }
    if(a==='ai'){
      if(s.input.trim()) {ctx.notify('请先点击“本地选法”把补充内容加入本轮对话。');return}
      s.error='';s.preview=true;draw('last');return
    }
    if(a==='cancel'){s.preview=false;draw('last');return}
    if(a==='confirm'){ask();return}
    if(a==='abort'){s.controller?.abort();return}
    if(a==='plan'&&bag.size){ctx.openPlan(makePlan(s.history,bag,cat));return}
    if(a==='save'){
      const log=s.history.flatMap(x=>[x.user?'研究问题　'+x.user:'AI 分析　'+x.ai,x.summary,
        ...x.picks.map(p=>[cat.byId.get(p.id).name,p.why,p.how].join('\n')),x.outline,x.next]).filter(Boolean);
      ctx.download('研究方法选用记录.txt',['研究方法选用记录',...log,'已选方法',...[...bag].map(id=>cat.byId.get(id).name)].join('\n\n'))
    }
  };
  draw(s.history.length?'last':'keep');
  const stop=g.LabMemoryUI?.subscribe?.(()=>{if(!closed)refresh()});
  return ()=>{
    closed=true;
    if(typeof stop==='function')stop();
    s.controller?.abort();s.preview=false;host.onclick=null;
  };
}
const api={render,prefill,normalizeAnswer,payload,makePlan};
g.RTDialogue=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(globalThis);
