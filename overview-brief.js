/* Read a verified public digest. No browser credentials, user files or model requests. */
(function(root){
'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const validDay=s=>/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const offset=(day,n)=>new Date(Date.parse(day)+n*86400000).toISOString().slice(0,10);
const chinaDay=()=>new Date(Date.now()+8*3600000).toISOString().slice(0,10);
const tag=s=>s.slice(5).replace('-','月')+'日';
const cleanUrl=s=>{
  try{const a=new URL(s);if(a.protocol==='https:'&&!a.username&&!a.password)return a.href}catch{}
  return '';
};
const array=x=>Array.isArray(x)?x:[];
function prepare(raw){
  if(raw?.version!==1||!validDay(raw.asOf)||!Array.isArray(raw.items))throw Error('请更新总览资料。');
  const byId=new Map(),date=raw.asOf;
  for(const r of raw.items){
    if(!r||typeof r.id!=='string'||byId.has(r.id)||!validDay(r.date)||!r.title||!r.fact||!r.attention||
      !/^#[a-zA-Z0-9/_.?=&%~-]+$/.test(r.route)||/待核|线索/.test(r.kind))continue;
    const due=r.kind==='复核';
    if(due?(!validDay(r.published)||r.date!==r.reviewOn||r.date>offset(date,7)):r.date>date||r.date<offset(date,-29))continue;
    if(r.published&&r.published>date)continue;
    byId.set(r.id,{...r,due,url:cleanUrl(r.url),level:'跟踪',ai:false});
  }
  const ranked=[];
  if(raw.method==='deepseek')for(const h of array(raw.summary?.highlights)){
    const ref=byId.get(h?.id);
    if(!ref||ref.ai||!h.title||!h.fact||!h.attention||!['跟踪','关注','重点'].includes(h.level))continue;
    // Never use an AI-provided link, date, location or route.
    Object.assign(ref,{ai:true,level:h.level,topic:h.title,extract:h.fact,action:h.attention});
    ranked.push(ref);
  }
  const order=[...new Set([...ranked.map(r=>r.id),...array(raw.ticker),...byId.keys()])].map(k=>byId.get(k)).filter(Boolean);
  const reviews=order.filter(t=>t.due).sort((a,b)=>a.date.localeCompare(b.date));
  const seven=order.filter(t=>!t.due&&t.date>=offset(date,-6));
  const pool=order.filter(t=>!t.due);
  if(!ranked.length)order.slice(0,3).forEach((r,i)=>{r.level=i?'关注':'重点'});
  const ticker=order.slice(0,10).map(x=>({...x,title:x.due&&!/复核/.test(x.title)?'建议复核 · '+x.title:x.title}));
  const focus=order.slice(0,3);
  return {items:order,focus,ticker,asOf:date,ranked,seven,pool,reviews,byId,stamp:JSON.stringify([date,raw.inputHash,raw.method,raw.summary]),
    headline:ranked.length?raw.summary.headline:'',latest:pool.map(r=>r.date).sort().at(-1)||''};
}
async function load(){
  const resp=await fetch('./assets/public-data/overview-brief.json',{cache:'no-cache'});
  if(!resp.ok)throw Error('总览资料暂未同步。');
  return prepare(await resp.json());
}
const icon='<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v17h18M6 14l4-5 4 3 6-8m-4 0h4v4"/></svg>';
function channel(x){
  if(x.due||x.kind==='项目')return '项目';
  return x.kind;
}
function next(x){
  const t=[x.title,x.fact].join('');
  if(/算力|数据中心|机柜|智算|上架率/.test(t))return ['compute','核对算力用电'];
  if(x.due||x.kind==='复核'||x.kind==='项目')return ['demand','评估用电需求'];
  if(/工业|制造业|行业|全社会用电|经营区用电/.test(t)||x.kind==='经济')return ['economy','分析行业拉动'];
  if(/园区|产能|转移|产业/.test(t))return ['industry','核查产业布局'];
  return null;
}
function meta(r){
  const title=r.due?'建议复核':r.kind;
  return '<span class="ob-meta"><b>'+esc(title)+'</b><span>'+esc(r.region)+'</span><time datetime="'+esc(r.date)+'">'+tag(r.date)+'</time></span>';
}
function firstFact(x){
  if(x.due){
    const update=x.fact.match(/已披露的进展为“(.+?)”/);
    if(update)return tag(x.published)+'披露，'+update[1]+'。后续进度待核实。';
  }
  if(x.extract)return x.extract;
  const text=x.fact.trim();
  const part=text.match(/^.{10,70}?[。！？]/u)?.[0];
  return part||text;
}
function card(x){
  const title=x.topic||(x.due?x.title.replace(/\s*·\s*建议复核$/u,''):x.title);
  return '<button type="button" data-ob-item="'+esc(x.id)+'" class="ob-item">'+meta(x)+
    '<strong>'+esc(title)+'</strong><span class="ob-fact">'+esc(firstFact(x))+'</span>'+
    '<span class="ob-action"><b>关注</b><span>'+esc(x.action||x.attention)+'</span></span></button>';
}
function headHTML(c){
  const source=c.ranked.length?'DeepSeek 提炼':'规则筛选';
  const overdue=c.reviews.filter(x=>x.date<=c.asOf).length;
  const review=c.reviews.length?'<button type="button" data-ob-open="review" class="ob-review">'+
    (overdue?'到期待核 '+overdue+' 项':'未来7天复核 '+c.reviews.length+' 项')+'</button>':'';
  const old=c.asOf<offset(chinaDay(),-2)||c.latest&&c.latest<offset(c.asOf,-6);
  return '<section class="ob-section" aria-label="近期要点"><div class="ob-top"><div class="ob-brand">'+
    '<h2>'+icon+'近期要点</h2><small class="ob-origin">'+source+'</small><span>截至 '+esc(c.asOf)+'</span></div>'+
    '<div class="ob-tools">'+review+'<button type="button" data-ob-open="all">全部提醒 →</button>'+
    '<a href="#hotspot/daily">全部收录动态 →</a><a href="#hotspot/changes">项目新披露 →</a><button type="button" data-ob-memory>研究记忆</button><a href="#hotspot/planning">规划研究工作台 →</a></div></div>'+
    (old?'<p class="ob-stale">当前显示已归档资料。'+(c.latest?'最近披露日为 '+esc(c.latest)+'。':'')+'</p>':'')+
    (c.headline?'<p class="ob-lead">'+esc(c.headline)+'</p>':'')+
    (c.focus.length?'<div class="ob-grid">'+c.focus.map(card).join('')+'</div>':
      '<p class="ob-empty">本次没有符合条件的公开事项。<a href="#hotspot/daily">查看收录动态 →</a></p>')+'</section>';
}
function filter(c,scope,query=''){
  const words=String(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list=scope==='review'?c.reviews:scope==='seven'?c.seven:scope==='focus'?c.items.filter(x=>x.level==='重点'||
    c.focus.includes(x)):scope==='all'?c.items:c.items.filter(x=>!x.due&&channel(x)===scope);
  return list.filter(x=>words.every(key=>[x.region,x.kind,x.title,x.fact,x.attention,x.topic,x.action,x.source].join(' ').toLowerCase().includes(key)));
}
function detail(x){
  const task=next(x),related=x.route.startsWith('#hotspot/projects/')?'查看项目台账':
    x.route.startsWith('#policy/')?'查看政策研判':x.route==='#hotspot/daily'?'收录动态':'查看相关专题';
  const subject=x.route.match(/^#hotspot\/projects\/([a-z0-9-]+)$/)?.[1]||'';
  const label=x.ai?'DeepSeek 提炼':'规则筛选';
  return '<article class="ob-detail">'+meta(x)+'<h3>'+esc(x.topic||x.title)+'</h3>'+
    '<p class="ob-desc">'+esc(x.due?'复核安排':x.status||'公开信息')+'　·　'+label+'　·　'+esc(x.published||x.date)+' 披露</p>'+
    (x.ai?'<p class="ob-extract">'+esc(x.extract)+'</p>':'')+
    '<div class="ob-follow"><b>需要关注</b><p>'+esc(x.action||x.attention)+'</p></div>'+
    '<h4>原始依据</h4><p class="ob-original">'+esc(x.title)+'</p><p>'+esc(x.fact)+'</p>'+
    '<p class="ob-source">'+esc(x.source||'公开资料')+(x.url?'　<a href="'+esc(x.url)+'" target="_blank" rel="noreferrer noopener">打开原文 ↗</a>':'')+'</p>'+
    '<div class="ob-links"><a href="'+esc(x.route)+'">'+related+' →</a>'+
      (task?'<a href="#hotspot/planning/'+task[0]+(subject?'/'+subject:'')+'">'+task[1]+' →</a>':'<a href="#hotspot/planning">打开规划工作台 →</a>')+'<button type="button" class="rm-inline" data-ob-remember>记入课题</button><button type="button" class="rm-inline" data-ob-consult>问研究助手</button></div></article>';
}
function dialog(host,c){
  const d=document.createElement('dialog');
  d.className='ob-dialog';d.setAttribute('aria-label','动态详情与复核提醒');
  const scopes=[['all','全部'],['focus','重点'],['seven','近7日'],['review','复核安排'],
    ...[...new Set(c.pool.map(channel))].map(k=>[k,k])];
  d.innerHTML='<div class="ob-title"><div><h2>全部提醒</h2><p>近30日公开资料及复核安排　·　截至 '+esc(c.asOf)+'</p></div>'+
    '<button type="button" data-ob-close>关闭</button></div>'+
    '<div class="ob-filter"><div><select aria-label="筛选动态" data-ob-scope>'+scopes.map(([k,t])=>
      '<option value="'+esc(k)+'">'+esc(t)+'（'+filter(c,k).length+'）</option>').join('')+
    '</select><input type="search" data-ob-query aria-label="检索关注事项" placeholder="查项目、政策、省区或机构"></div>'+
    '<span data-ob-count role="status"></span></div>'+
    '<div class="ob-split"><div class="ob-list" aria-label="近期事项"></div><div class="ob-reader" tabindex="-1"></div></div>';
  host.append(d);
  const scope=d.querySelector('select'),input=d.querySelector('input'),list=d.querySelector('.ob-list'),reader=d.querySelector('.ob-reader');
  const state=d.querySelector('[data-ob-count]');
  function select(id,move){
    const obj=c.byId.get(id);
    for(const btn of list.querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn.dataset.obSelect===id));
    reader.innerHTML=obj?detail(obj):'<p class="ob-empty">可调整筛选条件或清空关键词。</p>';
    if(obj)reader.querySelector('[data-ob-consult]').onclick=()=>{
      d.close();
      root.LabOpenAssistant({title:'近期要点',question:'请核对“'+obj.title+'”的公开依据及其对电力规划的影响。'});
    };
    if(obj)reader.querySelector('[data-ob-remember]').onclick=()=>root.LabOpenMemory({
      kind:obj.due?'待办':'资料线索',source:((obj.published||obj.date)+' · '+(obj.source||'公开资料')).slice(0,100),
      text:(obj.title+'。'+(obj.due?obj.attention:obj.fact)).slice(0,500),url:obj.url,
      reviewOn:validDay(obj.reviewOn)?obj.reviewOn:''
    });
    reader.scrollTop=0;
    if(move&&root.matchMedia?.('(max-width: 760px)').matches)reader.scrollIntoView({block:'nearest'});
  }
  function draw(id){
    const rows=filter(c,scope.value,input.value);
    state.textContent='匹配 '+rows.length+' 条';
    list.innerHTML=rows.length?rows.map(x=>'<button type="button" data-ob-select="'+esc(x.id)+'">'+meta(x)+
       '<strong>'+esc(x.title)+'</strong></button>').join(''):'<p class="ob-empty">暂无匹配事项</p>';
    const target=rows.find(x=>x.id===id)||rows[0];
    select(target?.id,false);
    list.scrollTop=0;list.scrollLeft=0;
    if(id){const node=list.querySelector('[aria-pressed="true"]');if(node){list.scrollTop=Math.max(0,node.offsetTop-20);list.scrollLeft=Math.max(0,node.offsetLeft-10)}}
  }
  d.addEventListener('click',e=>{
    const btn=e.target.closest('button');
    if(btn?.hasAttribute('data-ob-close'))d.close();
    else if(btn?.dataset.obSelect)select(btn.dataset.obSelect,true);
    else if(e.target.closest('a[href^="#"]'))d.close();
  });
  input.oninput=scope.onchange=()=>draw();
  return (key,id)=>{
    scope.value=key;input.value='';
    if(!d.open)d.showModal();
    draw(id);
  };
}
async function mount(banner,host){
  let current=await load(),open,cleanup;
  const alive=()=>banner.isConnected&&host.isConnected;
  if(!alive())return;
  function paint(c,updated=false){
    const stopped=banner.querySelector('[data-ot="play"]')?.getAttribute('aria-label')==='开始滚动';
    cleanup?.();
    host.innerHTML=headHTML(c);
    open=dialog(host,c);
    host.querySelector('[data-ob-memory]').onclick=()=>root.LabOpenMemory();
    root.LabMemoryUI?.refreshLabels();
    if(c.ticker.length){
      cleanup=root.LabOverviewTicker.mount(banner,c.ticker);
      if(stopped)banner.querySelector('[data-ot="play"][aria-label="暂停滚动"]')?.click();
    }else banner.innerHTML='<a href="#hotspot">动态跟踪　查看供需动态与项目进展 →</a>';
    if(updated){
      const label=host.querySelector('.ob-brand');
      if(label)label.insertAdjacentHTML('beforeend','<span role="status" class="ob-updated">要点已更新</span>');
    }
  }
  paint(current);
  banner.addEventListener('overview:detail',e=>open('all',e.detail.id));
  banner.addEventListener('overview:all',()=>open('all'));
  host.addEventListener('click',event=>{
    const button=event.target.closest('[data-ob-item],[data-ob-open]');
    if(button)open(button.dataset.obOpen||'all',button.dataset.obItem);
  });
  // Only check the same-origin published JSON. An open reader is never interrupted.
  if(!/^https?:$/.test(root.location.protocol))return;
  const delay=15*60*1000;
  let running=false,last=Date.now();
  const timer=root.setInterval(refresh,delay);
  const busy=()=>document.hidden||host.querySelector('dialog[open]')||banner.contains(document.activeElement)||host.contains(document.activeElement);
  function stop(){
    root.clearInterval(timer);
    document.removeEventListener('visibilitychange',refresh);
    root.removeEventListener('hashchange',exit);
    cleanup?.();
  }
  function exit(){if(!alive())stop()}
  async function refresh(){
    if(!alive())return stop();
    if(running||busy()||Date.now()-last<delay-1000)return;
    last=Date.now();running=true;
    try{
      const next=await load();
      if(!alive()||busy()||next.asOf<current.asOf){last=0;return}
      if(next.stamp!==current.stamp){
        paint(next,true);current=next;
      }
    }catch{/* 保留最近一次可用资料和截止日。 */}
    finally{running=false}
  }
  document.addEventListener('visibilitychange',refresh);
  root.addEventListener('hashchange',exit);
}
const api={mount,load,prepare,filter,next};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.LabOverviewBrief=api;
})(globalThis);
