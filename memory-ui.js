/* 研究记忆只接收逐条确认的内容。普通页面的记录随页面关闭而释放。
 * 唯一的持久化通道来自用户主动运行的本机启动器，不访问研究表单或外部模型。
 */
(function(g){
'use strict';
const M=g.LabMemory, doc=g.document;
const E=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const token=g.location.protocol==='http:'&&g.location.hostname==='127.0.0.1'&&g.location.port
  ?doc.querySelector('meta[name="lab-local-memory"]')?.content:'';
const firstProject='五省区用电预测',kinds=['研究口径','研究判断','待办','资料线索','偏好'];
const samples={
  '研究口径':'例如，1—2月合并核对春节错期影响，月度结果仍分开列示。',
  '研究判断':'写清判断、成立条件及仍需补证的地方。',
  '待办':'例如，核实投产时间、分期爬坡进度和原预测已含电量。',
  '资料线索':'提炼原文中的变化，区分计划日期和实际投产日期。',
  '偏好':'例如，先给出分省结论，列出变化、影响和原始来源。'
};
let data=M.empty(),project=firstProject,paused=false,revision='',failure='',busy=false,ready=!token;
let view='list',dialog=null,query='',kind='',draft=null,merging='',pending=null;
const observers=new Set();
const recent=rows=>[...rows].sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
const allProjects=()=>[...new Set([project,...recent(data.items).map(x=>x.project).filter(Boolean)])];
const visible=()=>recent(data.items.filter(x=>!x.project||x.project===project));
// Reuse the pairwise review while rendering history. Day, scope or a new snapshot invalidates it.
let lastReview;
function issues(){
  const date=M.today();
  if(!lastReview||lastReview.data!==data||lastReview.project!==project||lastReview.date!==date){
    lastReview={data,project,date,items:M.review(data,{project})};
  }
  return lastReview.items;
}
const find=id=>visible().find(x=>x.id===id);
const atDay=iso=>M.today(iso);
const enabled=()=>ready&&!paused&&!failure;
function status(){
  return {project,paused,count:visible().length,reviewCount:issues().length,ready:ready&&!failure};
}
function context(query){
  return enabled()?M.recall(data,String(query||''),{project,limit:4,chars:2100}):[];
}
// A chat turn stores identifiers only. Never resurface a superseded, due or deleted note.
function resolve(refs){
  if(!enabled()||!Array.isArray(refs))return [];
  const blocked=new Set(issues().filter(r=>r.type!=='相近').flatMap(r=>r.ids));
  const rows=visible(),today=M.today();
  return refs.slice(0,4).flatMap(ref=>{
    const x=rows.find(r=>r.id===ref?.id&&r.updatedAt===ref.updatedAt);
    if(!x||Date.parse(x.updatedAt)>Date.now()||blocked.has(x.id)||(x.reviewOn&&x.reviewOn<=today))return [];
    const {history,...entry}=x;
    return [entry];
  });
}
function refreshLabels(){
  for(const btn of doc.querySelectorAll('[data-ob-memory]')){
    const n=issues().length;
    btn.textContent='研究记忆'+(failure?' · 请检查':paused?' · 已暂停':n?' · '+n+' 项待核':'');
  }
}
function changed(){
  refreshLabels();
  for(const fn of observers){try{fn(status())}catch{/* a detached panel cannot block a confirmed save */}}
}
function subscribe(fn){observers.add(fn);return ()=>observers.delete(fn)}
function selectProject(){
  project=recent(data.items).find(x=>x.project)?.project||firstProject;
}
async function local(next){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),8000);
  try{
    const response=await fetch('/__lab_memory',{
      method:next?'PUT':'GET',credentials:'omit',cache:'no-store',mode:'same-origin',redirect:'error',
      headers:{'X-Lab-Memory':token,...(next?{'Content-Type':'application/json'}:{})},
      body:next?JSON.stringify({revision,snapshot:next}):undefined,signal:controller.signal
    });
    if(response.status===409){
      failure='其他窗口已经修改记忆，本次更改未保存。请重新读取后核对。';
      return false;
    }
    if(!response.ok)throw Error();
    const value=await response.json();
    if(typeof value.revision!=='string'||!value.revision)throw Error();
    data=M.parse(value.snapshot);
    revision=value.revision;
    failure='';
    return true;
  }catch{
    failure=next?'未能确认写入。请检查本机服务并重新读取，核对最新记录。':'未能打开本机记忆。请确认启动窗口仍在运行，再重新读取。';
    return false;
  }finally{clearTimeout(timer)}
}
async function readLocal(initial=false){
  if(!token||busy)return;
  busy=true;
  const old=revision,previous=failure;
  if(await local()&&initial)selectProject();
  busy=false;ready=true;
  if(initial||old!==revision||previous!==failure)changed();
}
let loading=readLocal(true);
async function commit(next,done){
  if(busy||failure||!ready)return;
  busy=true;
  setBusy(true);
  try{
    if(token){
      if(!await local(next)){changed();message(failure);return}
    }else data=next;
    done();
    changed();
    draft=null;pending=null;merging='';query='';kind='';
    view='list';draw();
  }finally{busy=false;setBusy(false)}
}
function setBusy(on){
  if(!dialog?.open)return;
  dialog.setAttribute('aria-busy',String(on));
  for(const b of dialog.querySelectorAll('button:not(:disabled),button[data-rm-lock]')){
    if(on){b.dataset.rmLock='';b.disabled=true}
    else if(b.hasAttribute('data-rm-lock')){b.disabled=false;b.removeAttribute('data-rm-lock')}
  }
}
function message(text){
  const box=dialog?.querySelector('[data-rm-message]');
  if(!box)return;
  box.textContent=text;
  if(failure)box.insertAdjacentHTML('beforeend','　'+button('reload','重新读取'));
  box.hidden=false;box.scrollIntoView({block:'nearest'});
}
function button(key,title,css='',id=''){
  return '<button type="button" class="'+css+'" data-rm="'+key+'"'+(id?' data-id="'+E(id)+'"':'')+'>'+E(title)+'</button>';
}
function option(value,current,title=value){
  return '<option value="'+E(value)+'"'+(value===current?' selected':'')+'>'+E(title)+'</option>';
}
function scopeBar(){
  return '<div class="rm-project"><label>当前课题<select data-rm-project aria-label="当前课题">'+
    allProjects().map(p=>option(p,project)).join('')+'</select></label>'+
    button('project','＋ 新课题')+button('pause',paused?'恢复记忆':'暂停记忆','rm-quiet')+'</div>';
}
function row(x,quick=false){
  const due=x.reviewOn&&x.reviewOn<=M.today();
  const source=E(x.source||'手动记录');
  return '<article class="rm-card" data-rm-row="'+E(x.id)+'"><div class="rm-line">'+
    '<span class="rm-tag">'+E(x.kind)+'</span><small>'+E(x.project||'全部课题')+'</small>'+
    (x.reviewOn?'<span class="'+(due?'rm-warn':'')+'">'+E(x.reviewOn)+(due?' 到期待核':' 复核')+'</span>':'')+'</div>'+
    '<p>'+E(x.text)+'</p><div class="rm-line rm-meta"><span>'+
    (x.url?'<a href="'+E(x.url)+'" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">'+source+' ↗</a>':source)+
    '　·　'+E(atDay(x.updatedAt))+' 记录</span>'+
    button('edit',quick?'核对并修改':'编辑','rm-link',x.id)+button('delete','删除','rm-link rm-red',x.id)+'</div>'+
    (x.history.length?'<details><summary>查看修订前的内容（'+x.history.length+'）</summary>'+
      x.history.map(h=>'<p><small>'+E(atDay(h.updatedAt))+'</small>　'+E(h.text)+'</p>').join('')+'</details>':'')+'</article>';
}
function listBody(){
  const rows=visible(),q=query.trim().toLowerCase();
  const filtered=rows.filter(x=>(!kind||kind===x.kind)&&[x.text,x.source,x.project,x.kind,x.url].join(' ').toLowerCase().includes(q));
  if(paused&&!rows.length)return '<p class="rm-empty">当前没有记录。恢复记忆后可新增。</p>';
  if(!rows.length)return '<section class="rm-empty"><h3>下次继续研究时，哪些信息还用得上？</h3>'+
    '<p>从总览记下政策依据，从工作台带入核查任务，也可以先写一条自己的研究口径。</p>'+
    '<div class="rm-examples">'+['研究口径','待办','偏好'].map(k=>'<button type="button" data-rm="sample" data-id="'+k+'"><b>'+k+'　＋</b><span>'+E(samples[k])+'</span></button>').join('')+'</div></section>';
  return '<p class="rm-count" role="status">当前显示 '+filtered.length+' 条　·　含适用于全部课题的偏好</p>'+
    (filtered.map(x=>row(x)).join('')||'<p class="rm-empty">没有找到匹配记录，请调整筛选条件。</p>');
}
function list(){
  return '<div class="rm-filter"><input type="search" data-rm-search aria-label="搜索本课题记忆" placeholder="查找口径、项目或来源" autocomplete="off" value="'+E(query)+'">'+
    '<select data-rm-kind aria-label="按类型筛选">'+option('',kind,'全部类型')+kinds.map(k=>option(k,kind)).join('')+'</select>'+
    (!paused?button('add','＋ 新增记忆','rm-primary'):'')+'</div><div data-rm-list>'+listBody()+'</div>';
}
function review(){
  const checks=issues(),hidden=new Set(checks.filter(x=>x.type!=='相近').flatMap(x=>x.ids));
  const rows=visible().filter(x=>!hidden.has(x.id));
  const brief=['研究口径','研究判断','待办','资料线索','偏好'].map(k=>rows.find(x=>x.kind===k)).filter(Boolean);
  return '<section class="rm-digest"><h3>课题回顾</h3>'+
    (brief.length?'<p>每类列出最近一条可供参考的记录，已排除到期和存在分歧的条目。</p>'+
      brief.map(x=>'<div><b>'+E(x.kind)+'</b><span>'+E(x.text)+'</span>'+button('edit','查看','rm-link',x.id)+'</div>').join(''):
      '<p>暂无可用记录。新增或复核后，这里会自动汇总。</p>')+'</section>'+
    '<h3 class="rm-subtitle">整理建议　'+checks.length+'</h3>'+
    (checks.map((x,i)=>{
      const entries=x.ids.map(find).filter(Boolean);
      const canMerge=entries.length===2&&entries[0].project===entries[1].project&&x.type==='相近';
      return '<section class="rm-check"><div class="rm-line"><b>'+E(x.type)+'</b> '+E(x.reason)+
        (canMerge?button('merge','对照合并','',String(i)):'')+'</div>'+entries.map(r=>row(r,true)).join('')+'</section>';
    }).join('')||'<p>当前课题没有发现到期、相近或疑似冲突的记录。</p>');
}
function files(){
  return '<section class="rm-data"><h3>保存位置</h3><p>'+
    (token?'本机用户目录，明文保存。双击 start-memory.cmd 可接续。':'仅在当前页面使用，刷新后清空。可导出文件，下次在这里导入。使用 start-memory.cmd 可在本机持续保存。')+
    '</p><p>共 '+data.items.length+' 条，含全部课题和通用偏好。导出文件包括修订记录，请妥善保管。</p>'+
    '<div class="rm-line">'+(data.items.length?button('export','导出全部记忆'):'')+
    '<input type="file" data-rm-file accept=".json,application/json" hidden>'+button('import','导入记忆文件')+
    (token?button('reload','重新读取本机记录'):'')+'</div>'+
    '<h3>使用范围</h3><p>只记录你确认的条目。课题选法时按相关性取用至多 4 条，到期或存在冲突的内容暂停引用。暂停记忆仅在当前页面生效。</p>'+
    '<p>不会读取试算表或保存聊天全文。个人记忆不会进入公开站点、总览日更或模型请求。</p>'+
    (data.items.length?'<hr>'+button('clear','清除全部课题的记忆','rm-red'):'')+'</section>';
}
function editor(){
  const x=draft;
  const edit=!!x.id,other=merging&&find(merging);
  return '<form class="rm-editor" data-rm-form autocomplete="off">'+
    '<h3>'+(other?'对照合并':edit?'修改记忆':'确认要记住的内容')+'</h3>'+
    (other?'<div class="rm-check">合并会删除下方记录及其旧版。请先将要保留的依据和内容补充到编辑框。'+
      '<p>'+E(other.text)+'</p><small>'+E(other.source)+' '+E(other.url)+'</small></div>':'')+
    '<div class="rm-pair"><label>类型<select name="kind">'+kinds.map(k=>option(k,x.kind)).join('')+'</select></label>'+
    '<label>使用范围<select name="scope"'+(edit?' disabled':'')+'>'+allProjects().map(p=>option(p,x.project)).join('')+
    option('',x.project,'所有课题 · 仅偏好')+'</select></label></div>'+
    '<label>记忆内容<textarea name="text" rows="4" maxlength="500" required>'+E(x.text)+'</textarea></label>'+
    '<div class="rm-pair"><label>依据或记录来源<input name="source" maxlength="100" placeholder="如 调研纪要或统计口径说明" value="'+E(x.source)+'"></label>'+
    '<label>复核日期（选填）<input name="reviewOn" type="date" value="'+E(x.reviewOn)+'"></label></div>'+
    '<label>原文链接（选填）<input name="url" type="url" placeholder="https://" value="'+E(x.url)+'"></label>'+
    '<p>到复核日期后停止引用。请勿填写密钥、个人信息或内部敏感材料。</p>'+
    '<div class="rm-line"><button type="submit" class="rm-primary" data-rm-submit>'+
    (other?'确认合并并删除另一条':edit?'确认修改':'确认记住')+'</button>'+button('cancel','取消')+'</div></form>';
}
function confirmView(){
  if(view==='project')return '<form data-rm-new class="rm-editor" autocomplete="off"><h3>新建课题</h3>'+
    '<label>课题名称<input name="project" maxlength="40" required placeholder="例如，南方区域算力用电需求"></label>'+
    '<p>新课题在确认首条记录后保存，可和其他课题共用通用偏好。</p>'+
    '<div class="rm-line"><button class="rm-primary" type="submit">切换到新课题</button>'+button('cancel','取消')+'</div></form>';
  const removal=view==='delete',replace=view==='restore';
  const text=removal?'将删除这条记录及其旧版。':replace?
    '将用文件中的 '+pending.items.length+' 条记录替换当前全部 '+data.items.length+' 条记录，含其他课题及通用偏好。导入前请核对来源和内容。':
    '将删除全部课题、通用偏好和历史修订，共 '+data.items.length+' 条。此操作无法撤销。';
  return '<section class="rm-data"><h3>'+(removal?'删除记忆':replace?'核对导入内容':'清除全部记忆')+'</h3><p>'+text+'</p>'+
    (removal?'<blockquote>'+E(draft.text)+'</blockquote>':replace?'<div class="rm-import">'+
      pending.items.map(x=>'<p><b>'+E(x.project||'通用偏好')+' · '+E(x.kind)+'</b>　'+E(x.text)+'<br><small>'+
        E(x.source)+' '+E(x.url)+(x.history.length?'　含 '+x.history.length+' 次历史修订':'')+'</small></p>').join('')+'</div>':'')+
    '<p>独立导出的文件不会随之删除。</p><div class="rm-line">'+button('apply',removal?'确认删除':replace?'确认替换全部记录':'确认清除全部','rm-red')+button('cancel','保留原记录')+'</div></section>';
}
function draw(){
  const root=['list','review','files'].includes(view);
  const buttons=[['list','我的记忆',visible().length],['review','复盘整理',issues().length],['files','导入与管理',0]];
  const current=root?view:'';
  const msg=failure||(paused?'已暂停本页记忆。研究助手不会引用或新增记忆，仍可在这里管理已有记录。':'');
  dialog.innerHTML='<header class="rm-head"><div><h2 id="rm-heading">研究记忆</h2>'+
    '<p>'+(token?'本机长期保存':'仅本次会话')+'　·　默认不发送，仅当逐条勾选并确认后用于本次 DeepSeek 分析</p></div>'+button('close','关闭')+'</header>'+
    '<div class="rm-content">'+(root?scopeBar():'')+
    (root?'<nav class="rm-tabs" aria-label="研究记忆功能">'+buttons.map(([key,label,n])=>
      '<button type="button" data-rm="'+key+'" aria-pressed="'+(current===key)+'">'+label+(n?' <small>'+n+'</small>':'')+'</button>').join('')+'</nav>':'')+
    (msg?'<div class="rm-warning">'+E(msg)+(failure?button('reload','重新读取'):'')+'</div>':'')+
    '<div role="alert" data-rm-message hidden></div>'+
    (failure&&!revision?'<section class="rm-empty">记忆暂不可用，其他研究功能仍可正常使用。</section>':
      view==='edit'?editor():view==='list'?list():view==='review'?review():view==='files'?files():confirmView())+
    '</div>';
  dialog.scrollTop=0;
  const form=dialog.querySelector('[data-rm-form]');
  if(form){
    const f=form.elements;
    const sync=()=>{
      f.text.placeholder=samples[f.kind.value];
      if(f.kind.value!=='偏好'&&!f.scope.value)f.scope.value=project;
      f.scope.lastElementChild.disabled=f.kind.value!=='偏好';
      f.scope.disabled=!!draft.id;
      if(draft.id&&!draft.project)f.kind.disabled=true;
    };
    f.kind.onchange=sync;sync();
  }
  const target=dialog.querySelector('textarea,[data-rm-new] input');
  if(dialog.open)target?.focus({preventScroll:true});
}
function begin(x={}){
  if(paused&&!x.id){view='list';draft=null;draw();return}
  draft={id:x.id||'',project:x.id?x.project:project,kind:kinds.includes(x.kind)?x.kind:'研究口径',
    text:String(x.text||'').slice(0,500),source:String(x.source||'').slice(0,100),
    url:String(x.url||''),reviewOn:x.reviewOn||''};
  view='edit';draw();
}
function exportAll(){
  const link=doc.createElement('a');
  const path=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  link.href=path;link.download='研究记忆_'+M.today()+'.json';
  link.click();setTimeout(()=>URL.revokeObjectURL(path),30000);
}
async function importFile(input){
  const file=input.files?.[0];
  if(!file)return;
  input.value='';
  if(file.size>2*1024*1024){message('记忆文件不能超过 2 MB。');return}
  try{
    const parsed=M.parse((await file.text()).replace(/^\uFEFF/,''));
    if(!dialog.open||!input.isConnected||busy)return;
    pending=parsed;view='restore';draw();
  }catch{message('无法读取这份文件，请选择本平台导出的有效研究记忆 JSON 文件。')}
}
function onSubmit(e){
  e.preventDefault();
  if(busy||failure)return;
  const f=e.target.elements;
  try{
    if(view==='project'){
      const name=f.project.value.trim();
      // Reuse all field and secret checks, without adding an entry.
      M.save(M.empty(),{project:name,kind:'研究口径',text:'课题名称核验'});
      project=name;view='list';query=kind='';changed();draw();return;
    }
    if(view!=='edit')return;
    const change={id:draft.id,project:f.scope.value,kind:f.kind.value,
      text:f.text.value.trim(),source:f.source.value.trim(),url:f.url.value.trim(),reviewOn:f.reviewOn.value};
    const base=merging?M.remove(data,merging):data;
    const keep=merging&&Object.keys(change).every(k=>change[k]===draft[k]);
    const next=keep?base:M.save(base,change);
    commit(next,()=>{if(change.project)project=change.project});
  }catch(err){message(err.message)}
}
async function act(btn){
  if(!btn||busy)return;
  const key=btn.dataset.rm,id=btn.dataset.id;
  if(key==='close'){dialog.close();return}
  if(key==='reload'){
    loading=readLocal(!revision);await loading;
    if(!failure){view='list';draft=null;pending=null;merging=''}
    if(dialog.open)draw();
    return;
  }
  if(key==='export'){exportAll();return}
  if(key==='import'){dialog.querySelector('[data-rm-file]').click();return}
  if(key==='apply'){
    const replace=view==='restore';
    if(!['delete','restore','clear'].includes(view))return;
    const next=replace?pending:view==='delete'?M.remove(data,draft.id):M.empty();
    await commit(next,()=>{if(replace||!data.items.length)selectProject()});
    return;
  }
  if(key==='pause'){paused=!paused;changed();draw();return}
  if(key==='add'||key==='sample'){begin({kind:id});return}
  if(key==='edit'){begin(find(id));return}
  if(key==='merge'){
    const pair=issues()[Number(id)];
    if(pair?.type!=='相近'||pair.ids.length!==2)return;
    const [a,b]=recent(pair.ids.map(find));
    if(a.project!==b.project)return;
    merging=b.id;begin(a);return;
  }
  if(key==='delete'){draft=find(id);view='delete';draw();return}
  if(['list','review','files','project','clear','cancel'].includes(key)){
    view=key==='cancel'?(pending||view==='clear'?'files':'list'):key;
    pending=draft=null;merging='';draw();
  }
}
function change(e){
  const field=e.target;
  if(busy)return;
  if(field.matches('[data-rm-project]')){
    project=field.value;query=kind='';changed();draw();
  }else if(field.matches('[data-rm-file]'))importFile(field);
  else if(field.matches('[data-rm-kind],[data-rm-search]')){
    if(field.matches('[data-rm-kind]'))kind=field.value;
    else query=field.value;
    dialog.querySelector('[data-rm-list]').innerHTML=listBody();
  }
}
async function open(candidate){
  await loading;
  if(!dialog){
    dialog=doc.createElement('dialog');dialog.className='rm-dialog';dialog.setAttribute('aria-labelledby','rm-heading');
    dialog.addEventListener('click',e=>act(e.target.closest('[data-rm]')));
    dialog.addEventListener('change',e=>{if(!e.target.matches('[data-rm-search]'))change(e)});
    dialog.addEventListener('input',e=>{if(e.target.matches('[data-rm-search]'))change(e)});
    dialog.addEventListener('submit',onSubmit);
    dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault()});
    dialog.addEventListener('close',()=>{
      if(dialog.open)return;
      dialog.replaceChildren();draft=pending=null;merging=query=kind='';
    });
    doc.body.appendChild(dialog);
  }
  if(dialog.open)return;
  query=kind=merging='';draft=pending=null;view='list';
  if(candidate&&!paused&&!failure)begin(candidate);
  else draw();
  dialog.showModal();
}
const api={status,subscribe,context,resolve,refreshLabels,open,whenReady:()=>loading};
g.LabMemoryUI=Object.freeze(api);
if(!g.LabOpenMemory)g.LabOpenMemory=open;
g.addEventListener('hashchange',()=>{if(!busy&&dialog?.open)dialog.close()});
let date=M.today();
// Refresh visible notices after a day rollover or a change in another local window.
function refresh(){
  const today=M.today();
  if(date!==today){date=today;changed();if(dialog?.open&&view==='review'&&!busy)draw()}
}
doc.addEventListener('visibilitychange',()=>{
  if(doc.hidden)return;
  refresh();
  if(token&&!busy&&!dialog?.open&&!paused)loading=readLocal();
});
g.setInterval(refresh,60000);
refreshLabels();
})(globalThis);
