/* AI 研究助手。公网直接提问只带公开资料。自选资料、课题记忆和本机分析保留逐次预览。 */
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
// 线上入口仅在官方站点启用。本机、单文件和已导入个人数据的页面不连接在线服务。
const online=()=>g.location.protocol==='https:'&&!!g.LabOnlineAssistant?.available();
const canAsk=()=>!!((model||online())&&!locked&&!D.querySelector('#aig-restore-pill[data-local]'));
const cloud=()=>online()&&canAsk();
let panel,active,project,serial=0,offer=null,transfer=null,job=null,preview=null;
const chats=new Map();
const init=()=>({turns:[],text:'',anchor:null,scroll:0});
const one=sel=>panel.querySelector(sel);
const turnOf=id=>active.turns.find(t=>t.id===Number(id));
const ref=x=>({id:x.id,updatedAt:x.updatedAt});
const selected=()=>M.status().project;
const selectedTurn=()=>turnOf(active.anchor)||active.turns.at(-1);
function clean(){
  active.turns=active.turns.filter(t=>!t.private||!!M.resolve([t.origin]).length);
  // 使用过记忆的回答也受记忆生命周期限制。只记录引用，不另存记忆副本。
  for(const t of active.turns){
    if(t.analysisPrivate&&M.resolve(t.analysisRefs).length!==t.analysisRefs.length){
      delete t.analysis;delete t.analysisRefs;delete t.analysisModel;delete t.sentIds;delete t.maxThinking;delete t.analysisPrivate;
    }
  }
}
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
  return '<details class="ra-notes"'+(expanded?' open':'')+'><summary>'+icon('book')+'本课题相关记忆 · '+items.length+' 条<small>默认不发送</small></summary>'+
    items.map(memoryEntry).join('')+'</details>';
}
function shelf(){
  const list=g.LabPublicResearch?.entries;
  if(!list?.length)return '';
  return '<section class="ra-shelf" aria-label="DeepSeek 公开研判"><div class="ra-meta"><b>'+icon('book')+
    'DeepSeek 公开研判</b><span>已发布的分析摘编 · 阅读不占用额度</span></div><div class="ra-library">'+
    list.map(x=>button('publication',x.title,'arrow','data-report="'+E(x.id)+'"')).join('')+'</div></section>';
}
function openReport(id,raw=''){
  // 不把过往分析拼入当前提问或个人研究记忆。每篇只引用它生成时的那份资料。
  let item;
  try{item=g.LabPublicResearch?.read(id,C)}catch{return false}
  if(!item)return false;
  if(raw&&active.text.trim()===raw)active.text='';
  active.anchor=null;offer=null;
  active.turns.push({...item,id:++serial,question:raw||item.question,refs:[],private:false});
  if(active.turns.length>30)active.turns.shift();
  draw('turn');
  return true;
}
function linkedReport(t){
  if(t.publication||t.private||!g.LabPublicResearch)return '';
  const lib=g.LabPublicResearch,id=lib.related(t.query);
  const x=id&&lib.entries.find(row=>row.id===id);
  return x?'<div class="ra-actions ra-related">'+button('publication','查看相关公开研判 · '+x.title,'book','data-report="'+E(x.id)+'"','ra-link')+'</div>':'';
}
function welcome(){
  const last=M.context('接着上次的课题做').find(x=>x.kind==='待办');
  return '<section class="ra-welcome">'+
    '<h3>今天要研究什么？</h3><p>'+(cloud()?
      '直接提问即可。助手会查找站内资料，结合问题推荐工具。个人课题记忆默认不发送。':
      '查政策原文、跟踪项目进度，或用站内模型测算用电需求。')+'</p>'+
    (last?'<button class="ra-resume" type="button" data-ra="resume">'+icon('book')+'<span><b>继续上次研究</b>'+E(C.trim(last.text,76))+'</span>'+icon('arrow')+'</button>':'')+
    shelf()+'<div class="ra-choices">'+actions.map(([k,label,text],i)=>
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
function sourceSummary(t,selected,analysis){
  const use=C.sourceUse(t.result,selected,analysis);
  const title=analysis?'回答引用 '+use.count+' / '+use.total+' 段':'已选 '+use.total+' 段';
  return '<div class="ra-coverage"><b>'+title+'</b>'+
    use.entries.map(([name,ids])=>'<span>'+E(name)+'　'+E(ids.join('、'))+'</span>').join('')+'</div>'+
    (!analysis&&use.omitted.length?'<p class="ra-preview-warning">本轮未选'+E(use.omitted.join('、'))+'。如需综合判断，请勾选对应资料。</p>':'')+
    (use.missing.length?'<p class="ra-warning">回答未引用'+(t.automatic?'自动匹配的':'已选的')+E(use.missing.join('、'))+'，涉及这部分的判断仍需核对。</p>':'');
}
function recommended(t){
  if(t.private||g.location.protocol==='file:')return '';
  const tools=C.recommendations(t.query,t.result,t.analysis);
  if(!tools.length)return '';
  return '<nav class="ra-recommend" aria-label="相关模块与工具"><h4>相关模块与工具</h4>'+
    tools.map(x=>'<a href="'+E(x.href)+'"><span><b>'+E(x.name)+'</b>'+
      (x.cited?'<small>本轮引用</small>':'')+'<span>'+E(x.why)+'</span></span>'+icon('arrow')+'</a>').join('')+'</nav>';
}
function resultBody(t){
  const r=t.result;
  if(t.analysis){
    if(!t.sentIds?.length)return '';
    return '<details class="ra-sources"><summary>参考资料与测算依据</summary>'+
      sourceSummary(t,t.sentIds,t.analysis)+tableOf(r.model)+r.items.map(sourceCard).join('')+'</details>';
  }
  return (r.head&&!(r.empty&&preview?.id===t.id)&&(!r.model||r.head!==r.model.summary)?'<p class="ra-lead">'+E(r.head)+'</p>':'')+
    tableOf(r.model)+evidence(r)+(r.next?'<p class="ra-next"><b>建议核对</b>　'+E(r.next)+'</p>':'');
}
function aiText(t,published=false){
  const a=published?t.publication.analysis:t.analysis;
  if(!a)return '';
  // 模型有时自带引导语。仅补缺失的标签，保留回答原文和导出内容。
  const lead=/^(?:下一步|接下来|建议|请|需核实|待核实|应先)/.test(a.next)?'':t.result.kind==='方法'?'下一步　':'建议核实　';
  const label=published?'<section class="ra-published"><div class="ra-meta"><b>DeepSeek 公开研判</b><span>'+
    E(t.publication.date)+' 生成 · '+E(t.publication.model)+' · 核对摘编，非实时回答</span>':
    '<section class="ra-ai"><div class="ra-meta"><b>'+(t.methodOnly?'DeepSeek 研究建议 · 无站内依据':'DeepSeek 辅助分析')+'</b><span>'+E(t.analysisModel)+(t.maxThinking?' · 最高思考强度':'')+' · 待复核</span>'+
    (t.analysisPrivate?'<span>含所选记忆 · 不随记录导出</span>':'');
  return label+'</div><h4>'+E(a.summary)+'</h4>'+
    a.findings.map(x=>'<p>'+E(x.text)+' '+x.refs.map(k=>button('reference',k,'','data-ref="'+k+'"','ra-cite')).join('')+'</p>').join('')+
    '<p class="ra-hint">'+lead+E(a.next)+'</p></section>';
}
function memoryPicker(t,p){
  const list=M.resolve(t.refs);
  if(!list.length)return '';
  if(!p.showMemory)return button('choose-memory','选择课题记忆（可选）','book');
  return '<fieldset class="ra-pick"><legend>课题记忆 · 可选两条</legend>'+
    '<p>所选内容加入上方问题，每条最多 240 字。含记忆的分析仅在当前会话显示，不随研究记录导出。</p>'+
    list.map(x=>'<label><input type="checkbox" data-ra-memory="'+E(x.id)+'" '+(p.refs.some(r=>r.id===x.id)?'checked':'')+'>'+
      '<span><b>'+E(x.kind)+'</b>'+E(C.trim(x.text,240))+'</span></label>').join('')+'</fieldset>';
}
function previewPane(t){
  const p=preview;
  if(!p||p.id!==t.id)return '';
  return '<section class="ra-preview" data-ra-preview><h4 tabindex="-1">提交前核对</h4>'+
    '<p>'+(p.cloud?'无需登录，共用分析额度。确认后将问题和勾选的资料发给 DeepSeek Flash，使用最高思考强度。请勿提交敏感内容。':
      '仅发送下方问题和勾选的资料至 DeepSeek。请去除敏感内容，调用可能产生费用。')+'</p>'+
    '<p class="ra-question" aria-live="polite">'+E(p.data.question)+'</p>'+
    '<div data-ra-memory-pick>'+memoryPicker(t,p)+'</div>'+
    (p.data.mode==='method'?'<p class="ra-hint">未找到可核对的公开资料。仅向模型咨询研究方法和核实步骤，不引用政策条文或给出具体数值。</p>':
    '<div data-ra-coverage aria-live="polite">'+sourceSummary(t,p.ids)+'</div>'+
    t.result.warnings.map(w=>'<p class="ra-preview-warning">'+E(w)+'</p>').join('')+
    '<fieldset class="ra-pick"><legend>公开依据 · 至少选一项</legend>'+
    p.data.sources.map(x=>'<label><input type="checkbox" value="'+x.id+'" data-ra-check '+(p.ids.has(x.id)?'checked':'')+'>'+
      '<span><b>'+x.id+'　'+E(x.title)+'</b>'+E(x.text)+'</span></label>').join('')+'</fieldset>')+
    '<div class="ra-actions">'+button('confirm','确认发送给 DeepSeek','','','ra-primary')+button('cancel','取消')+'</div></section>';
}
function selection(t,data){
  return {id:t.id,data,ids:new Set(data.sources.map(x=>x.id)),refs:[],cloud:cloud()};
}
function prepare(t,data){
  preview=selection(t,data);
  draw('preview');one('[data-ra-preview] h4').focus({preventScroll:true});
}
function chooseMemory(box){
  const p=preview,t=turnOf(p.id),notes=M.resolve(t.refs);
  const row=notes.find(x=>x.id===box.dataset.raMemory);
  if(!row){cancel();draw();message('记忆已变更，请重新核对。');return}
  const refs=box.checked?[...p.refs,ref(row)]:p.refs.filter(x=>x.id!==row.id);
  const memories=M.resolve(refs);
  const data=memories.length===refs.length&&C.requestFor(t,{memories,allowMethod:cloud()});
  if(!data){
    box.checked=!box.checked;
    message(refs.length>2?'每次最多选两条课题记忆。':'无法加入该记忆，请缩短问题，或检查记忆中的链接和敏感内容。');
    return;
  }
  p.data=data;p.refs=refs;
  one('[data-ra-preview] .ra-question').textContent=data.question;
  one('[data-ra-tip]').hidden=true;
}
function round(t,i){
  const r=t.result,st=M.status(),refs=M.resolve(t.refs);
  if(job?.direct===t.id)return '<section class="ra-round" data-ra-turn="'+t.id+'"><div class="ra-user">'+E(t.question)+'</div></section>';
  const peek=t.private?M.resolve([t.origin])[0]:null;
  const prior=t.query&&t.query!==t.question&&!t.private?'<p class="ra-caption">本次查询　'+E(t.query)+'</p>':'';
  if(!r)return '';
  const hasModel=r.model?.rows?.length;
  const ready=!t.private&&canAsk()&&!job&&!preview&&C.requestFor(t,{allowMethod:cloud()});
  const analyzeButton=ready?button('analyze',t.analysis?'调整本轮资料':'DeepSeek 深入分析','mark','',t.analysis?'':'ra-primary'):'';
  const mode=t.analysis?'本轮分析与依据':t.publication?'已发布分析与原始依据':t.private?'本地接续':r.label||((r.model&&hasModel)?'公开模型测算':r.model?'模型范围核对':'站内资料检索');
  return '<section class="ra-round" data-ra-turn="'+t.id+'"><div class="ra-user">'+E(t.question)+'</div>'+
    '<div class="ra-answer">'+(t.analysis?'':'<div class="ra-byline">'+icon('mark')+'<b>'+E(mode)+'</b>'+
    (r.asOf&&r.label?'<span>截至 '+E(r.asOf)+'</span>':'')+(cloud()?analyzeButton:'')+'</div>')+prior+
    previewPane(t)+aiText(t)+(t.analysis?recommended(t):'')+
    (t.publication?aiText(t,true):linkedReport(t))+
    (r.empty&&cloud()&&!t.analysis&&preview?.id!==t.id&&ready?'<p class="ra-hint">可先咨询研究方法，也可补充来源后再查。</p>':'')+
    (peek?'<p class="ra-hint">接续依据　'+E(peek.text)+'</p>':'')+
    resultBody(t)+(!t.analysis&&!t.publication&&!preview&&!job?recommended(t):'')+
    (preview?.id===t.id&&preview.data.mode!=='method'?'':r.warnings.map(x=>'<p class="ra-warning">'+E(x)+'</p>').join(''))+
    notes(refs,t.showNotes)+
    (t.error?'<p role="alert" class="ra-warning">'+E(t.error)+'</p>':'')+
    '<div class="ra-actions ra-tools">'+
      (t.publication?button('refresh','按当前资料重查','search'):'')+
      (cloud()&&!t.analysis?'':analyzeButton)+
      (!t.private&&!st.paused&&st.ready?button('remember','记住本轮','save'):'')+
      (!t.private&&g.location.protocol!=='file:'?button('method','带入课题选法','arrow'):'')+
      (i!==active.turns.length-1?button('follow','从这轮追问'):'')+'</div>'+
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
    (active.turns.length&&!job&&!preview&&g.LabPublicResearch?'<details class="ra-catalog"><summary>浏览其他公开研判</summary>'+shelf()+'</details>':'')+
    (job?'<div class="ra-pending" role="status"><span>'+(job.type==='ask'?'DeepSeek 正在分析问题…':'正在查找站内资料和适用模型…')+'</span>'+button('cancel','停止等待')+'</div>':'');
}
function draw(place='keep'){
  if(!panel?.open)return;
  const feed=one('[data-ra-feed]');
  const old=feed?.scrollTop||0;
  const header=one('[data-ra-status]');
  const isCloud=cloud();
  header.textContent=isCloud?'DeepSeek Flash · 最高思考强度':canAsk()?'DeepSeek 可用 · 逐次确认':locked?'仅限本地':'站内检索与测算';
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
  one('[data-ra-send]').disabled=one('[data-ra=local]').disabled=one('[data-ra=review]').disabled=!!(job||preview);
  one('[data-ra-send] span').textContent=isCloud?'DeepSeek 提问':'提问';
  one('[data-ra=local]').hidden=one('[data-ra=review]').hidden=!isCloud;
  field.placeholder=active.turns.length?'继续追问，或输入一个新问题…':'请输入研究问题，可注明地区、年份或政策文号…';
  const info=one('[data-ra-info]');
  info.textContent=isCloud?'提问会将问题和公开资料发给 DeepSeek，使用共享额度。请勿输入敏感内容。':canAsk()?'本地优先，确认后才调用 DeepSeek':g.LabPublicResearch?'当前提问仅查站内资料和模型，公开研判已预先生成':'仅查站内资料和模型，未调用 DeepSeek';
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
    '<div class="ra-send-options">'+button('local','只查站内')+
    '<button type="submit" data-ra-send>'+icon('send')+'<span>提问</span></button></div></div>'+
    '<div class="ra-footer"><span data-ra-info></span>'+button('review','自选资料与记忆','','title="本轮先预览，再确认发送"')+'<span>Enter 提问 · Shift + Enter 换行</span></div></form>'+
    '</div></div></div>';
  D.body.appendChild(panel);
  panel.addEventListener('click',e=>{
    const b=e.target.closest('[data-ra]');
    if(b)handle(b);
    const a=e.target.closest('a[href^="#"]');
    if(a){close();if(g.location.hash===a.hash)g.scrollTo(0,0)}
  });
  panel.addEventListener('change',e=>{
    if(!preview)return;
    if(e.target.matches('[data-ra-memory]'))return chooseMemory(e.target);
    if(!e.target.matches('[data-ra-check]'))return;
    const box=e.target;
    if(box.checked)preview.ids.add(box.value);
    else preview.ids.delete(box.value);
    one('[data-ra=confirm]').disabled=!preview.ids.size;
    one('[data-ra-coverage]').innerHTML=sourceSummary(turnOf(preview.id),preview.ids);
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
function start(type,direct=null){
  cancel();
  const token={type,direct,controller:new AbortController()};
  job=token;draw('last');return token;
}
const current=token=>job===token&&panel.open&&selected()===project;
async function moduleFor(api,path){
  if(!g[api])await g.LabEnsureScripts([path]);
  if(!g[api])throw Error();
  return g[api];
}
// 页面和自动验收共用同一套提问解析、检索与证据排序。
function lookup(query,signal){
  return C.lookup(query,{signal,
    brief:async()=> (await moduleFor('LabOverviewBrief','overview-brief.js')).load(),
    forecast:async(q,opts)=> (await moduleFor('LabAssistantForecast','assistant-forecast.js')).run(q,opts),
    search:async(q,opts)=> (await moduleFor('LabAssistantEvidence','assistant-evidence.js')).search(q,opts)
  });
}
function submit(forAnalysis=cloud()){
  if(job||preview)return;
  const text=one('textarea').value.trim();
  if(!text){one('textarea').focus();return}
  send(text,null,forAnalysis);
}
async function send(raw,origin=null,forAnalysis=false,allowReport=true){
  if(job||preview||selected()!==project)return;
  const question=C.trim(raw);
  if(!question||C.unsafe(question)){message('请去除问题中的密钥或口令。');return}
  if(!origin&&!canAsk()&&allowReport&&g.LabPublicResearch){
    const id=g.LabPublicResearch.exact(question,g.LabMemory.today());
    if(id&&openReport(id,question))return;
  }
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
    // 直接提问只承接已联网提问的主题。“只查站内”以及已取消的草稿都不自动拼入下一次外发。
    if(forAnalysis!==true||previous.onlineQuestion||previous.private)query=C.queryFor(question,before);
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
    job=null;
    if(forAnalysis&&cloud()&&!turn.private){
      const data=C.requestFor(turn,{allowMethod:cloud()});
      if(data){
        if(forAnalysis==='review')return prepare(turn,data);
        return analyze(selection(turn,data));
      }
      draw('turn');
      message(turn.result.empty?'未匹配能源电力研究资料。可补充研究对象或范围，本轮未调用 DeepSeek。':
        '本轮资料超出范围或包含不宜发送的内容，请精简问题后重试。未调用 DeepSeek。');
      return;
    }
    draw('turn');
  }catch{
    if(current(token)){job=null;active.text=hold;draw();message('这次查询未完成，请重试。')}
  }finally{clearTimeout(timer)}
}
const analysisErrors={
  disconnected:'在线分析连接中断，请检查网络后重试。',
  invalid_input:'请精简问题，检查资料中是否含链接、密钥或其他敏感内容。',
  invalid_key:'在线分析服务配置异常，请联系平台管理员。',
  invalid_model:'当前模型不可用，请联系平台管理员。',
  insufficient_balance:'DeepSeek 服务余额不足，请联系平台管理员。',
  rate_limited:'在线分析已达调用上限，请稍后重试或继续查站内资料。',
  quota_exhausted:'共享分析额度已用完。额度恢复前仍可查阅站内资料。',
  timeout:'本次分析超时，请稍后重试。',
  aborted:'已停止等待本次分析。',
  invalid_response:'DeepSeek 的回复未通过格式或引用核对，本轮未采用。请核实所选资料能否支持问题中的数字和判断。',
  upstream_error:'DeepSeek 服务暂时不可用，请稍后重试。',
  service_unavailable:'在线分析服务暂不可用，请稍后重试。'
};
async function analyze(p=preview){
  if(!p||job||(!p.ids.size&&p.data.mode!=='method'))return;
  const automatic=p!==preview;
  if(automatic&&(!p.cloud||p.refs.length||preview))return;
  if(!canAsk()){cancel();draw();message('在线分析状态已变更，未发送本轮内容。');return}
  const target=turnOf(p.id);
  if(!target||target.private||project!==selected())return;
  // 当前使用的记忆须与用户看到的版本完全相同。变更后不降级为静默发送。
  const memories=M.resolve(p.refs);
  const data=C.requestFor(target,{memories,allowMethod:cloud()});
  if(p.cloud!==cloud()||memories.length!==p.refs.length||!data||JSON.stringify(data)!==JSON.stringify(p.data)){
    cancel();draw();message('资料、记忆或服务已变更，请重新核对后再发送。');return;
  }
  const payload={...data,sources:data.sources.filter(x=>p.ids.has(x.id))};
  if(!payload.sources.length&&payload.mode!=='method')return;
  const t=start('ask',automatic?target.id:null),signal=t.controller.signal;
  const timer=setTimeout(()=>{
    if(!current(t))return;
    cancel();draw();message('本次分析超时，已保留站内结果。');
  },p.cloud?170000:95000);
  try{
    let raw,modelName=model;
    if(p.cloud){
      const reply=await g.LabOnlineAssistant.analyze(payload,{signal});
      raw=reply?.analysis;modelName=reply?.model;
    }else{
      const response=await g.fetch('/__lab_assistant',{method:'POST',mode:'same-origin',credentials:'omit',cache:'no-store',redirect:'error',
        signal,headers:{'X-Lab-Memory':session,'Content-Type':'application/json'},body:JSON.stringify(payload)});
      if(!response.ok)throw Error();
      raw=await response.json();
    }
    if(!current(t)||!canAsk())return;
    if(p.refs.length!==M.resolve(p.refs).length){cancel();draw();message('课题记忆已变更，本次分析未显示。');return}
    let output;
    try{output=C.validateAnalysis(raw,payload)}
    catch{throw Object.assign(Error(),{code:'invalid_response'})}
    target.analysis=output;target.error='';active.recent=target.id;
    target.analysisModel=typeof modelName==='string'&&/^deepseek-[A-Za-z0-9._-]{1,60}$/.test(modelName)?modelName:'DeepSeek';
    target.sentIds=payload.sources.map(s=>s.id);
    target.maxThinking=p.cloud;target.methodOnly=payload.mode==='method';
    target.onlineQuestion=p.cloud;target.automatic=automatic;
    target.analysisPrivate=!!p.refs.length;target.analysisRefs=p.refs;
    job=null;draw('analysis');
  }catch(error){
    if(current(t)){
      const code=error?.code;
      const reason=Object.hasOwn(analysisErrors,code)?analysisErrors[code]:'本次 DeepSeek 分析未完成。';
      job=null;draw(automatic?'turn':'keep');message(reason+(target.analysis?' 仍显示上次通过核验的回答。':' 已保留站内结果。'));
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
  if(action==='local')return submit(false);
  if(action==='review'&&cloud())return submit('review');
  if(action==='choose-memory'&&t&&preview?.id===t.id){
    preview.showMemory=true;
    one('[data-ra-memory-pick]').innerHTML=memoryPicker(t,preview);
    one('[data-ra-memory]')?.focus({preventScroll:true});
    return;
  }
  if(action==='confirm'&&t&&preview?.id===t.id)return analyze();
  if(job||preview){message('请先完成或取消当前操作。');return}
  if(action==='publication'){
    if(!openReport(b.dataset.report))message('已发布的分析暂时无法读取，可直接检索站内资料。');
    return;
  }
  if(action==='refresh'&&t?.publication)return send(t.query,null,false,false);
  if(action==='sample')return send(actions[index][2],null,cloud());
  if(action==='case')return send(caseQuestion,null,cloud());
  if(action==='resume')return send('接着上次的课题做');
  if(action==='reset'){active.anchor=null;draw();return}
  if(!t)return;
  if(action==='continue')return send('接续所选记忆',{id:b.dataset.mid,updatedAt:b.dataset.updated});
  if(action==='follow'){active.anchor=t.id;draw();one('textarea').focus();return}
  if(action==='suggest'){active.anchor=t.id;return send(t.result.suggestions[index],null,cloud()&&!!t.onlineQuestion)}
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
    const data=C.requestFor(t,{allowMethod:cloud()});if(!data)return;
    prepare(t,data);
  }
}
function takeQuestion(){
  const item=transfer;transfer=null;
  return item?.project===selected()?item.question:'';
}
g.LabAssistant=Object.freeze({open,takeQuestion});
if(!g.LabOpenAssistant)g.LabOpenAssistant=open;
})(globalThis);
