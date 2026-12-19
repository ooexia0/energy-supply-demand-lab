/* AI 研究助手。默认只在当前页面工作。检索和模型使用固定公开文件，所有外发都需单次预览确认。 */
(function(g){
'use strict';
const C=g.LabAssistantCore,M=g.LabMemoryUI,D=g.document;
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
  mark:'M4 18V6m5 12v-5m5 5V9m5 9v-4M4 11l5-4 5-3 4 3 3-4',
  chart:'M3 4v16h18M6 15l5-5 4 3 6-8M17 5h4v4',
  file:'M14 3H5v18h14V8l-5-5v5h5M9 12h6m-6 4h5',
  plant:'M3 20V8l6 4V8l6 4 1-9h3l2 17H3Zm4-4h1m3 0h1m3 0h1',
  bell:'M3 17h18l-2-3V9a7 7 0 0 0-14 0v5l-2 3m7 3q2 2 4 0',
  book:'M12 6Q6 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  send:'M12 20V4M5 11l7-7 7 7',arrow:'M4 12h16m-6-6 6 6-6 6',plus:'M12 5v14M5 12h14',
  close:'M6 6l12 12M18 6 6 18',save:'M5 3h14v18l-7-5-7 5z',
  download:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zm-2 5 6 6'
};
const icon=name=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[name]+'"/></svg>';
const caseQuestion='2027年广东全社会用电量预测，结合数据中心投产进展和节能审查政策核对。';
const actions=[
  ['chart','用电预测','2027年南方五省区分省用电量预测及同比'],
  ['file','政策原文','发改价格〔2025〕136号对新能源上网电价如何规定？'],
  ['plant','项目跟踪','截至2026年10月10日，海南凯美特检修进展如何？'],
  ['bell','近期要点','近30天有哪些政策和项目值得关注？']
];
const button=(id,label,pic='',attr='',style='')=>'<button type="button" data-ra="'+id+'" class="'+style+'" '+attr+'>'+(pic?icon(pic):'')+E(label)+'</button>';
function link(href,label){
  const path=C.link(href);
  if(!path)return '';
  const remote=path.startsWith('http');
  return '<a href="'+E(path)+'" '+(remote?'target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer"':'')+'>'+E(label)+(remote?' ↗':' →')+'</a>';
}
const meta=k=>D.querySelector('meta[name="'+k+'"]')?.content||'';
const local=g.location.protocol==='http:'&&g.location.hostname==='127.0.0.1'&&!!g.location.port;
const session=local&&meta('lab-local-memory'),model=session&&meta('lab-assistant-service');
let locked=!!D.querySelector('#aig-restore-pill[data-local]');
const canAsk=()=>!!(model&&!locked&&!D.querySelector('#aig-restore-pill[data-local]'));
let panel,active,project,serial=0,offer=null,transfer=null,job=null,preview=null;
const chats=new Map();
const init=()=>({turns:[],text:'',anchor:null,scroll:0});
const one=sel=>panel.querySelector(sel);
const turnOf=id=>active.turns.find(t=>t.id===Number(id));
const ref=x=>({id:x.id,updatedAt:x.updatedAt});
const selected=()=>M.status().project;
const selectedTurn=()=>turnOf(active.anchor)||active.turns.at(-1);
const clean=()=>{active.turns=active.turns.filter(t=>!t.private||!!M.resolve([t.origin]).length)};
function cancel(){
  job?.controller.abort();
  job=null;preview=null;
}
function sync(){
  const p=selected();
  if(p!==project){
    cancel();project=p;offer=transfer=null;
    if(!chats.has(p))chats.set(p,init());
    active=chats.get(p);
  }
  clean();
}
function memoryEntry(x,i){
  const href=C.link(x.url);
  return '<article class="ra-note"><div><b>'+E(x.kind)+'</b><span>'+E(x.source||'手动记录')+'</span>'+
    (href?link(href,'原文'):'')+'</div><p>'+E(x.text)+'</p>'+
    (x.kind!=='偏好'?button('continue','据此查询','arrow','data-mid="'+E(x.id)+'" data-updated="'+E(x.updatedAt)+'"','ra-link'):'')+'</article>';
}
function notes(items,expanded=false){
  if(!items.length)return '';
  return '<details class="ra-notes"'+(expanded?' open':'')+'><summary>'+icon('book')+'本课题相关记忆 · '+items.length+' 条<small>仅限本地</small></summary>'+
    items.map(memoryEntry).join('')+'</details>';
}
function welcome(){
  const last=M.context('接着上次的课题做').find(x=>x.kind==='待办');
  return '<section class="ra-welcome">'+
    '<h3>今天要研究什么？</h3><p>查政策原文、跟踪项目进度，或用站内模型测算用电需求。</p>'+
    (last?'<button class="ra-resume" type="button" data-ra="resume">'+icon('book')+'<span><b>继续上次研究</b>'+E(C.trim(last.text,76))+'</span>'+icon('arrow')+'</button>':'')+
    '<div class="ra-choices">'+actions.map(([k,label,text],i)=>
      '<button type="button" data-ra="sample" data-index="'+i+'"><span>'+icon(k)+E(label)+icon('arrow')+'</span>'+E(text)+'</button>').join('')+
    '</div><button type="button" class="ra-case" data-ra="case"><b>综合研判</b><span>'+E(caseQuestion)+'</span>'+icon('arrow')+'</button></section>';
}
function tableOf(m){
  if(!m)return '';
  const rows=m.rows||[];
  return '<section class="ra-model" data-source="S1"><div class="ra-meta"><b>'+C.modelLabel(m)+'　'+E(m.title)+'</b>'+
    (m.asOf?'<span>实绩截至 '+E(m.asOf)+'</span>':'')+'</div>'+
    '<p class="ra-lead">'+E(m.summary)+'</p>'+
    (rows.length?'<div class="ra-scroll" tabindex="0" role="region" aria-label="用电量结果表"><table><thead><tr>'+
      m.columns.map(k=>'<th scope="col">'+E(k)+'</th>').join('')+'</tr></thead><tbody>'+
      rows.map(row=>'<tr>'+row.map((v,i)=>i?'<td>'+E(v)+'</td>':'<th scope="row">'+E(v)+'</th>').join('')+'</tr>').join('')+
      '</tbody></table></div>':'')+'<p class="ra-caption">'+E(m.note)+'</p>'+
    '<div class="ra-actions">'+m.links.map(x=>link(x.href,x.label)).join('')+'</div></section>';
}
function sourceCard(x,i){
  return '<article class="ra-source" data-source="'+x.id+'">'+
    '<div class="ra-meta"><b>'+x.id+'　'+E(x.kind||'资料')+(x.verified?' · 原文节选':'')+'</b>'+
    '<span>'+E(x.date)+'</span><span>'+E(x.source)+'</span></div>'+
    '<h4>'+E(x.title)+'</h4><p>'+E(x.text)+'</p>'+
    (x.action?'<p class="ra-hint">关注　'+E(x.action)+'</p>':'')+
    '<div class="ra-actions">'+link(x.url,'原始来源')+link(x.href,'站内详情')+
    (!M.status().paused?button('note','记入课题','save','data-index="'+i+'"','ra-link'):'')+'</div></article>';
}
function evidence(r){
  const docs=r.items;
  if(!docs.length)return '';
  const count=r.label?Math.min(2,docs.length):r.model?0:1;
  return docs.slice(0,count).map(sourceCard).join('')+
    (docs.length>count?'<details class="ra-more"><summary>'+(count?'更多依据':'相关公开资料')+'　'+(docs.length-count)+' 条</summary>'+
      docs.slice(count).map((x,i)=>sourceCard(x,i+count)).join('')+'</details>':'');
}
function aiText(t){
  const a=t.analysis;
  if(!a)return '';
  return '<section class="ra-ai"><div class="ra-meta"><b>DeepSeek 辅助分析</b><span>待复核</span></div><h4>'+E(a.summary)+'</h4>'+
    a.findings.map(x=>'<p>'+E(x.text)+' '+x.refs.map(k=>button('reference',k,'','data-ref="'+k+'"','ra-cite')).join('')+'</p>').join('')+
    '<p class="ra-hint">建议核实　'+E(a.next)+'</p></section>';
}
function previewPane(t){
  const p=preview;
  if(!p||p.id!==t.id)return '';
  return '<section class="ra-preview" data-ra-preview><h4>确认发送给 DeepSeek</h4>'+
    '<p>只发送下方问题和勾选的资料。请先去除敏感信息，本次调用可能产生费用。</p>'+
    '<p class="ra-question">'+E(p.data.question)+'</p>'+
    p.data.sources.map(x=>'<label><input type="checkbox" value="'+x.id+'" data-ra-check '+(p.ids.has(x.id)?'checked':'')+'>'+
      '<span><b>'+x.id+'　'+E(x.title)+'</b>'+E(x.text)+'</span></label>').join('')+
    '<div class="ra-actions">'+button('confirm','确认发送并分析','','','ra-primary')+button('cancel','取消')+'</div></section>';
}
function round(t,i){
  const r=t.result,st=M.status(),refs=M.resolve(t.refs);
  const peek=t.private?M.resolve([t.origin])[0]:null;
  const prior=t.query&&t.query!==t.question&&!t.private?'<p class="ra-caption">本次查询　'+E(t.query)+'</p>':'';
  if(!r)return '';
  const hasModel=r.model?.rows?.length;
  const mode=t.private?'本地接续':r.label||((r.model&&hasModel)?'公开模型测算':r.model?'模型范围核对':'站内资料检索');
  return '<section class="ra-round" data-ra-turn="'+t.id+'"><div class="ra-user">'+E(t.question)+'</div>'+
    '<div class="ra-answer"><div class="ra-byline">'+icon('mark')+'<b>'+E(mode)+'</b>'+
    (r.asOf&&r.label?'<span>截至 '+E(r.asOf)+'</span>':'')+'</div>'+prior+
    (peek?'<p class="ra-hint">接续依据　'+E(peek.text)+'</p>':'')+
    (r.head&&(!r.model||r.head!==r.model.summary)?'<p class="ra-lead">'+E(r.head)+'</p>':'')+
    tableOf(r.model)+evidence(r)+
    (r.next?'<p class="ra-next"><b>建议核对</b>　'+E(r.next)+'</p>':'')+
    r.warnings.map(x=>'<p class="ra-warning">'+E(x)+'</p>').join('')+
    notes(refs,t.showNotes)+aiText(t)+
    (t.error?'<p role="alert" class="ra-warning">'+E(t.error)+'</p>':'')+
    '<div class="ra-actions ra-tools">'+
      (!t.private&&canAsk()&&!job&&!preview&&C.requestFor(t)?button('analyze',t.analysis?'重新分析':'DeepSeek 深入分析','mark','','ra-primary'):'')+
      (!t.private&&!st.paused&&st.ready?button('remember','记住本轮','save'):'')+
      (!t.private&&g.location.protocol!=='file:'?button('method','带入课题选法','arrow'):'')+
      (i!==active.turns.length-1?button('follow','从这轮追问'):'')+'</div>'+
    previewPane(t)+
    (i===active.turns.length-1&&!job&&!preview&&r.suggestions?.length?'<div class="ra-actions ra-suggest">'+
      r.suggestions.map((q,j)=>button('suggest',q,'','data-index="'+j+'"')).join('')+'</div>':'')+
    '</div></section>';
}
function side(){
  const st=M.status(),available=active.turns.some(t=>!t.private);
  return '<div class="ra-project"><span>当前课题</span><b>'+E(project)+'</b>'+
    button('memory',st.paused?'记忆已暂停':st.ready?'研究记忆 · '+st.count+(st.reviewCount?'　待核 '+st.reviewCount:''):'管理研究记忆','book','','ra-mem-button')+'</div>'+
    (st.ready&&!st.paused&&st.count?button('resume','接着上次研究','arrow','','ra-continue'):'')+
    '<div class="ra-recents"><p>本页提问</p>'+
    (active.turns.length?active.turns.map((t,i)=>'<button type="button" data-ra="locate" data-id="'+t.id+'" title="'+E(t.question)+'"><small>'+
      String(i+1).padStart(2,'0')+'</small><span>'+E(t.question)+'</span></button>').join(''):'<small>提问后可在此回看</small>')+'</div>'+
    '<div class="ra-side-foot">'+
    (available?button('export','导出研究记录','download'):'')+
    (g.LabQuickSearch?button('quick','快捷数据检索','search'):'')+
    '</div>';
}
function conversation(){
  return (!active.turns.length&&!job?welcome():active.turns.map(round).join(''))+
    (job?'<div class="ra-pending" role="status"><span>'+(job.type==='ask'?'DeepSeek 正在核对所选资料…':'正在查找公开依据并核对模型适用范围…')+'</span>'+button('cancel','停止等待')+'</div>':'');
}
function draw(place='keep'){
  if(!panel?.open)return;
  const feed=one('[data-ra-feed]');
  const old=feed?.scrollTop||0;
  const header=one('[data-ra-status]');
  header.textContent=canAsk()?'DeepSeek 可用 · 逐次确认':locked?'仅限本地':'本地检索与测算';
  one('[data-ra-side]').innerHTML=side();
  one('[data-ra-mobile]').textContent=project+(M.status().paused?' · 记忆已暂停':' · 研究记忆');
  one('[data-ra-export]').hidden=!active.turns.some(t=>!t.private);
  feed.innerHTML=conversation();
  const field=one('textarea');
  if(field.value!==active.text)field.value=active.text;
  const follow=turnOf(active.anchor);
  const banner=one('[data-ra-banner]');
  banner.innerHTML=offer?'<span>来自'+E(offer.title)+'　'+E(offer.question)+'</span>'+button('insert','使用此问题')+button('ignore','忽略'):
    (follow&&follow!==active.turns.at(-1)?'<span>追问　'+E(follow.question)+'</span>'+button('reset','取消指定'):'');
  one('[data-ra-send]').disabled=!!(job||preview);
  field.placeholder=active.turns.length?'继续追问，或输入一个新问题…':'请输入研究问题，可注明地区、年份或政策文号…';
  const info=one('[data-ra-info]');
  info.textContent=canAsk()?'本地优先，确认后才调用 DeepSeek':'本地处理，不上传资料';
  const tip=one('[data-ra-tip]');
  tip.hidden=true;tip.textContent='';
  if(!active.turns.length&&!job)feed.scrollTop=0;
  else if(place==='last')feed.scrollTop=feed.scrollHeight;
  else if(place==='turn'||place==='analysis'||place==='preview'){
    const current=place==='preview'?one('[data-ra-preview]'):place==='analysis'?
      one('[data-ra-turn="'+active.recent+'"] .ra-ai'):feed.querySelector('.ra-round:last-child');
    feed.scrollTop=current?Math.max(0,current.offsetTop-12):feed.scrollHeight;
  }else feed.scrollTop=place==='open'?active.scroll:old;
}
function message(text){
  const node=one('[data-ra-tip]');node.textContent=text;node.hidden=false;
}
function create(){
  panel=D.createElement('dialog');panel.className='ra-dialog';panel.setAttribute('aria-labelledby','ra-title');
  panel.innerHTML='<div class="ra-shell"><header class="ra-top"><div class="ra-title">'+icon('mark')+
    '<h2 id="ra-title">AI 研究助手</h2><span data-ra-status></span></div><div>'+
    button('new','新对话','plus')+button('close','','close','aria-label="关闭研究助手" title="关闭"')+
    '</div></header><div class="ra-main"><aside data-ra-side></aside><div class="ra-work">'+
    '<div class="ra-mobile"><button type="button" data-ra="memory" data-ra-mobile></button>'+
    '<button type="button" data-ra="export" data-ra-export>导出记录</button>'+
    (g.LabQuickSearch?button('quick','快捷检索'):'')+'</div>'+
    '<div data-ra-feed tabindex="0" role="log" aria-label="课题问答"></div>'+
    '<form class="ra-composer" autocomplete="off"><div data-ra-banner></div><div role="status" data-ra-tip hidden></div>'+
    '<div class="ra-input"><textarea rows="2" maxlength="800" autocomplete="off" aria-label="输入研究问题"></textarea>'+
    '<button type="submit" data-ra-send>'+icon('send')+'提问</button></div>'+
    '<div class="ra-footer"><span data-ra-info></span><span>Enter 提问 · Shift + Enter 换行</span></div></form>'+
    '</div></div></div>';
  D.body.appendChild(panel);
  panel.addEventListener('click',e=>{
    const b=e.target.closest('[data-ra]');
    if(b)handle(b);
    const a=e.target.closest('a[href^="#"]');
    if(a){close();if(g.location.hash===a.hash)g.scrollTo(0,0)}
  });
  panel.addEventListener('change',e=>{
    if(!preview||!e.target.matches('[data-ra-check]'))return;
    const box=e.target;
    if(box.checked)preview.ids.add(box.value);
    else preview.ids.delete(box.value);
    one('[data-ra=confirm]').disabled=!preview.ids.size;
  });
  panel.addEventListener('close',()=>{if(!panel.open){cancel();one('[data-ra-feed]').replaceChildren();
    one('[data-ra-side]').replaceChildren();one('textarea').value='';one('[data-ra-banner]').replaceChildren();offer=null}});
  panel.addEventListener('cancel',e=>{e.preventDefault();close()});
  const box=one('textarea');
  box.oninput=()=>{active.text=box.value};
  box.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing&&e.keyCode!==229&&!e.shiftKey){e.preventDefault();submit()}
  };
  one('form').onsubmit=e=>{e.preventDefault();submit()};
  g.addEventListener('hashchange',close);
  g.addEventListener('lab:local-only',()=>{
    locked=true;cancel();if(panel.open)draw();
  });
  M.subscribe(()=>{
    const old=project;
    sync();
    if(panel.open){
      cancel();draw(old===project?'keep':'open');
    }
  });
}
function close(){
  if(!panel?.open)return;
  active.scroll=one('[data-ra-feed]').scrollTop;cancel();panel.close();
}
async function open(incoming){
  await M.whenReady?.();
  if(!panel)create();
  sync();
  if(incoming?.question){
    const text=C.trim(incoming.question);
    if(!C.unsafe(text)){
      if(active.text.trim()&&active.text!==text)offer={title:C.trim(incoming.title,40),question:text};
      else active.text=text;
    }
  }
  if(!panel.open)panel.showModal();
  draw('open');
  if(!g.matchMedia?.('(max-width: 680px)').matches)one('textarea').focus({preventScroll:true});
}
function start(type){
  cancel();
  const token={type,controller:new AbortController()};
  job=token;draw('last');return token;
}
const current=token=>job===token&&panel.open&&selected()===project;
async function moduleFor(api,path){
  if(!g[api])await g.LabEnsureScripts([path]);
  if(!g[api])throw Error();
  return g[api];
}
// 组合问题分开核对模型、项目和政策，避免把政策年份当成预测年份，或将项目申报值计入基准。
async function combined(search,query,signal){
  const area=query.match(/广东|广西|贵州|海南|云南|五省区|全国/)?.[0]||'';
  const rowMap=new Map(),warnings=[];
  const collect=async(q,kind,limit)=>{
    const hit=await search.search(q,{signal,limit:6});
    warnings.push(...hit.warnings);
    const rows=hit.items.filter(r=>r.kind===kind);
    if(!rows.length)warnings.push('未匹配到对应的'+kind+'资料，请补充'+(kind==='项目'?'项目名称。':'文件名称或文号。'));
    rowMap.set(kind,rows.slice(0,limit));
  };
  const compute=/数据中心|算力|智算/.test(query);
  const evidence=[];
  if(/项目|投产|投运|检修|算力|数据中心|停运|退役/.test(query)){
    const segment=query.split(/[，。、；？]|结合|考虑/).find(v=>/项目|投产|投运|检修|算力|数据中心|停运|退役/.test(v))||query;
    const scope=segment.split(/(?:和|及|与)(?=[^，。]*(?:政策|规定|发改|办法|文件))/)[0];
    const target=scope.replace(/(?:的)?(?:进行)?(?:核对|研判|分析|评估)|请查|跟进|考虑/g,'');
    await collect((target.includes(area)?'':area)+target+(/项目/.test(target)?'':'项目'),'项目',3);
  }
  if(/政策|文号|文件|发改|办法|规定|原文|审查|〔/.test(query)){
    const subject=query.split(/[，。、；？]/).find(v=>/发改|〔|号文|文件|政策|办法|规定|原文|审查/.test(v))||query;
    const policyQ=/发改|〔|号文/.test(subject)?subject:/节能审查/.test(subject)?'节能审查政策':
      /绿证|分时电价|电力市场|电价/.test(subject)?subject:
      compute?'数据中心政策':/近期|最近|最新/.test(subject)?'近期政策':subject;
    await collect(policyQ,'政策',2);
  }
  for(let i=0;i<3;i++)for(const k of ['项目','政策']){
    const x=rowMap.get(k)?.[i];if(x)evidence.push(x);
  }
  return {items:evidence,warnings,label:'模型与公开依据'};
}
async function lookup(query,signal){
  const kind=C.focus(query),warnings=[];
  let dataset,modelCard=null;
  if(kind==='动态'){
    try{
      const brief=await moduleFor('LabOverviewBrief','overview-brief.js');
      dataset=C.digest(await brief.load(),query);
    }catch{warnings.push('近期要点未能载入，改查公开资料。')}
  }
  // 历史披露时点的问题不能引入用当前数据回算的结果。
  const dated=/截至|截止|在.{1,12}之前/.test(query)&&/20\d\d[年\/-]\d{1,2}(?:月|[-/])\d{1,2}/.test(query);
  const base=query.split(/[，。；？]|结合|考虑/).find(s=>/用电量预测|用电预测|预测.+用电量|全社会用电量/.test(s))||'';
  const composite=!!base&&/项目|政策|法规|投产|进展|检修|原文|节能审查|〔/.test(query)&&
    /全社会用电|(?:全国|广东|广西|云南|贵州|海南|五省区|各省|分省|年)(?:的)?(?:分省|逐月)?用电/.test(base);
  if(!dataset&&!dated&&(kind==='数据'||composite)){
    try{
      const tool=await moduleFor('LabAssistantForecast','assistant-forecast.js');
      modelCard=await tool.run(composite?base:query,{signal});
    }catch{warnings.push('用电模型暂时不可用。')}
  }
  const historical=modelCard?.rows?.length&&/（实绩）/.test(modelCard.summary)&&/20\d\d年/.test(query)&&!/月|季度/.test(query);
  if(!dataset&&(!modelCard||historical||composite||/政策|进度|依据|来源|原文/.test(query))){
    try{
      const search=await moduleFor('LabAssistantEvidence','assistant-evidence.js');
      dataset=composite&&modelCard?await combined(search,query,signal):
        await search.search(query,{signal,limit:modelCard?4:6});
      if(historical&&!composite){
        const year=query.match(/20\d\d年/)[0];
        dataset.items=dataset.items.filter(x=>x.kind==='数据'&&(x.title+x.text).includes(year));
        if(dataset.items.length)warnings.push('表内同比按两期电量复算，资料原载增速可能按可比口径发布。请分开引用。');
      }
    }catch{warnings.push('站内检索暂未完成，请稍后再试。')}
  }
  return C.organize(query,modelCard,dataset,warnings);
}
function submit(){
  if(job||preview)return;
  const text=one('textarea').value.trim();
  if(!text){one('textarea').focus();return}
  send(text);
}
async function send(raw,origin=null){
  if(job||preview||selected()!==project)return;
  const question=C.trim(raw);
  if(!question||C.unsafe(question)){message('请去除问题中的密钥或口令。');return}
  const previous=selectedTurn(),isResume=C.resume(question);
  const saved=M.context(isResume?'接着上次的课题做':question);
  if(isResume&&!origin){
    const next=saved.find(x=>x.kind==='待办');
    if(next)origin=ref(next);
  }
  let query=question,localSource=null;
  if(origin){
    localSource=M.resolve([origin])[0];if(!localSource){message('这条记忆已变更或暂停使用。');return}
    query=C.trim(localSource.text);
  }else if(!isResume&&previous){
    const before=previous.private?M.resolve([previous.origin])[0]?.text:previous.query;
    query=C.queryFor(question,before);
    if(previous.private&&query!==question)origin=previous.origin;
  }
  // 回看历史时不把后来写下的个人记忆混作当时依据。
  const recalls=isResume?saved:/(?:截至|截止|回看|起报日).*20\d\d/.test(query)?[]:M.context(query);
  const turn={id:++serial,question,query:origin?'':query,private:!!origin||isResume,origin,
    refs:recalls.map(ref),showNotes:isResume&&!origin};
  const hold=active.text;
  if(hold.trim()===question)active.text='';
  active.anchor=null;offer=null;
  const token=start('search');
  const timer=setTimeout(()=>{if(current(token)){
    cancel();active.text=hold;draw();message('检索超时，请重试或缩小查询范围。')
  }},32000);
  try{
    if(isResume&&!origin){
      if(!saved.length){
        if(current(token)){
          job=null;draw();message('当前课题没有可接续的记忆。可先提问，再点“记住本轮”。');
        }
        return;
      }
      turn.origin=ref(saved[0]);
      turn.result={label:'课题回顾',head:'本课题已保存以下研究依据。可选择其中一项继续查询。',items:[],suggestions:[],warnings:[]};
    }else turn.result=await lookup(query,token.controller.signal);
    if(!current(token))return;
    if(turn.private&&!M.resolve([turn.origin]).length){cancel();draw();return}
    active.turns.push(turn);
    if(active.turns.length>30)active.turns.shift();
    job=null;draw('turn');
  }catch{
    if(current(token)){job=null;active.text=hold;draw();message('这次查询未完成，请重试。')}
  }finally{clearTimeout(timer)}
}
async function analyze(){
  if(!preview||job||!canAsk()||!preview.ids.size)return;
  const target=turnOf(preview.id);
  if(!target||target.private||project!==selected())return;
  const payload={question:preview.data.question,sources:preview.data.sources.filter(x=>preview.ids.has(x.id))};
  const t=start('ask');
  const timer=setTimeout(()=>t.controller.abort(),95000);
  try{
    const response=await g.fetch('/__lab_assistant',{method:'POST',mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',
      signal:t.controller.signal,headers:{'X-Lab-Memory':session,'Content-Type':'application/json'},body:JSON.stringify(payload)});
    if(!response.ok)throw Error();
    const output=C.validateAnalysis(await response.json(),payload);
    if(!current(t)||!canAsk())return;
    target.analysis=output;target.error='';active.recent=target.id;
    job=null;draw('analysis');
  }catch{
    if(current(t)){
      job=null;draw();message('本次 DeepSeek 分析未通过校验或服务暂不可用。已保留本地结果。');
    }
  }finally{clearTimeout(timer)}
}
function saveText(){
  const text=C.exportText(active.turns);
  if(!text){message('暂无可导出的公开结果。');return}
  const url=URL.createObjectURL(new Blob(['\ufeff',text],{type:'text/plain;charset=utf-8'}));
  const a=D.createElement('a');a.href=url;a.download='研究记录_'+g.LabMemory.today()+'.txt';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function handle(b){
  const action=b.dataset.ra;
  const host=b.closest('[data-ra-turn]'),t=turnOf(host?.dataset.raTurn),index=Number(b.dataset.index);
  if(action==='close')return close();
  if(action==='new'){
    if((active.turns.length||active.text||job)&&!g.confirm('清空本课题当前对话和草稿？已确认的研究记忆会保留。'))return;
    cancel();offer=null;active=init();chats.set(project,active);draw();one('textarea').focus();return;
  }
  if(action==='cancel'){cancel();draw();return}
  if(action==='memory'){cancel();draw();g.LabOpenMemory();return}
  if(action==='quick'){close();g.LabQuickSearch?.();return}
  if(action==='export')return saveText();
  if(action==='insert'||action==='ignore'){
    if(action==='insert'&&offer){
      const text=[active.text,offer.question].filter(Boolean).join('\n');
      if(text.length>800){message('问题合并后超过 800 字，请先精简草稿。');return}
      active.text=text;
    }
    offer=null;draw();one('textarea').focus();return;
  }
  if(action==='locate'){
    const node=one('[data-ra-turn="'+Number(b.dataset.id)+'"]');
    if(node)one('[data-ra-feed]').scrollTop=node.offsetTop-8;
    return;
  }
  if(action==='reference'){
    const el=host.querySelector('[data-source="'+b.dataset.ref+'"]')||host.querySelector('[data-source="S1"]');
    if(el){
      const d=el.closest('details');if(d)d.open=true;
      el.scrollIntoView({block:'center'});el.setAttribute('tabindex','-1');el.focus({preventScroll:true});
    }
    return;
  }
  if(action==='confirm'&&preview?.id===t?.id)return analyze();
  if(job||preview){message('请先完成或取消当前操作。');return}
  if(action==='sample')return send(actions[index][2]);
  if(action==='case')return send(caseQuestion);
  if(action==='resume')return send('接着上次的课题做');
  if(action==='reset'){active.anchor=null;draw();return}
  if(!t)return;
  if(action==='continue')return send('接续所选记忆',{id:b.dataset.mid,updatedAt:b.dataset.updated});
  if(action==='follow'){active.anchor=t.id;draw();one('textarea').focus();return}
  if(action==='suggest'){active.anchor=t.id;return send(t.result.suggestions[index])}
  if(action==='note'){
    const item=t.result.items[index];
    if(!item)return;
    return g.LabOpenMemory({kind:'资料线索',text:C.trim(item.title+'　'+item.text,500),
      source:C.trim([item.date,item.source||item.kind].filter(Boolean).join(' · '),100),url:item.url});
  }
  if(t.private)return;
  if(action==='remember')return g.LabOpenMemory({kind:'待办',text:C.trim(t.query,500),source:'研究助手 · 研究问题'});
  if(action==='method'){
    transfer={project,question:t.query};close();
    if(g.location.hash==='#methods/chat'){
      transfer=null;
      const box=D.querySelector('[data-rc-input]');
      if(box){
        const text=[box.value,t.query].filter(Boolean).join('\n');
        if(text.length>1200){g.alert('已有课题选法草稿，请先精简后再带入。');return}
        box.value=text;box.dispatchEvent(new Event('input',{bubbles:true}));box.focus();
      }
    }else g.location.hash='methods/chat';
    return;
  }
  if(action==='analyze'&&canAsk()){
    const data=C.requestFor(t);if(!data)return;
    preview={id:t.id,data,ids:new Set(data.sources.map(x=>x.id))};
    draw('preview');one('[data-ra=confirm]').focus({preventScroll:true});
  }
}
function takeQuestion(){
  const item=transfer;transfer=null;
  return item?.project===selected()?item.question:'';
}
g.LabAssistant=Object.freeze({open,takeQuestion});
if(!g.LabOpenAssistant)g.LabOpenAssistant=open;
})(globalThis);
