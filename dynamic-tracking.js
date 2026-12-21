/* 动态跟踪。只根据公开披露时间比较版本，项目状态不会由计划日期推断。 */
(function(root){
'use strict';
const names={gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const anchor=(route,label,cls='')=>'<a class="'+cls+'" href="#'+esc(route)+'">'+esc(label)+'</a>';
const project=p=>'hotspot/projects/'+encodeURIComponent(p.id);
const region=p=>[names[p.region],p.city].filter(Boolean).join(' · ');
const list=a=>Array.isArray(a)?a:[];
const sortNew=(a,b)=>(b.published||'').localeCompare(a.published||'');
const day=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s+'T00:00:00Z'))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
const shift=(s,n)=>new Date(Date.parse(s+'T00:00:00Z')+86400000*n).toISOString().slice(0,10);
function source(s){
  const title=esc(s.title||s.source||'查看来源');
  try{
    const url=new URL(s.url);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password)return title;
    return '<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+title+' ↗</a>';
  }catch{return title}
}
const tip=(msg)=>'<p class="dt-empty">'+esc(msg)+'</p>';
const options=(xs,first)=>'<option value="">'+esc(first)+'</option>'+xs.map(x=>'<option>'+esc(x)+'</option>').join('');
const head=(title,desc,links='')=>'<header class="dt-heading"><div><h1>'+esc(title)+'</h1><p>'+esc(desc)+'</p></div><nav aria-label="相关页面">'+links+'</nav></header>';
const heading=(title,side='')=>'<div class="dt-sect"><h2>'+esc(title)+'</h2>'+side+'</div>';
const byProject=rows=>new Map(rows.map(p=>[p.id,p]));
function reviewPlan(data,review,asOf){
  const map=new Map(list(review.reviews).map(r=>[r.projectId,r]));
  return list(data.projects).map(p=>{
    // 项目复核安排优先，不以事件发生日代替复核日。
    const entry=map.get(p.id);
    const latest=p.events.at(-1);
    let date=p.reviewOn,kind='建议复核';
    if(!date&&entry&&review.asOf>=data.asOf){date=entry.reviewOn;kind=entry.reason}
    if(!date&&['计划','建设','延期','检修'].includes(latest?.type)&&latest.planned){
      date=latest.planned.length===7?latest.planned+'-01':latest.planned;kind='计划到期核对';
    }
    return {p,date,kind,due:date<=asOf};
  }).filter(r=>day(r.date)).sort((a,b)=>a.date.localeCompare(b.date)||a.p.id.localeCompare(b.p.id));
}
// 以每份材料的披露日为准。补充报道只新增出处，不重复记作新增事件。
function changes(data,after,asOf){
  const rows=[];
  for(const p of data.projects){
    const events=[...p.events].reverse().filter(e=>day(e.published)&&e.published<=asOf).sort(sortNew);
    const before=events.find(e=>e.published<=after);
    for(const e of events){
      const recent=e.published>after;
      const sources=list(e.sources).filter(s=>day(s.published)&&s.published>after&&s.published<=asOf);
      if(recent||sources.length)rows.push({
        p,e,previous:before,extra:!recent,published:recent?e.published:sources.map(s=>s.published).sort().at(-1),
        sources:sources.length?sources:list(e.sources).filter(s=>!day(s.published)||s.published<=asOf)
      });
    }
  }
  return rows.sort(sortNew);
}
function planCards(rows){
  return rows.map(({p,date,kind,due})=>'<a href="#'+project(p)+'" class="dt-reminder"><time class="'+(due?'dt-late':'')+'">'+date+'</time>'+
    '<span>'+esc(names[p.region])+' · '+esc(due?'到期待核':kind)+'</span><strong>'+esc(p.name)+'</strong><small>'+esc(p.next)+'</small></a>').join('');
}
function eventCard(x){
  const {p,e,previous,extra,published,sources}=x;
  const old=extra?'补充来源':previous?'上期为“'+previous.status+'”':'首次收录';
  const code=['停运','退出','延期','减产','检修'].includes(e.type)?' dt-caution':'';
  const when=e.date?'发生期 '+e.date:e.planned?'计划期 '+e.planned:'实际日期待核';
  return '<article class="dt-event"><div class="dt-meta"><time>'+published+' 披露</time><span>'+esc(region(p))+'</span>'+
    '<span>'+esc(p.industry)+'</span></div><div class="dt-line">'+anchor(project(p),p.name)+
    '<span class="dt-status'+code+'">'+esc(extra?'补充报道':e.status)+'</span></div>'+
    '<p>'+esc(e.summary)+'</p><div class="dt-context">'+esc(old)+'　·　'+esc(when)+'</div>'+
    '<div class="dt-next"><b>预测核对</b><span>'+esc(p.forecast)+'</span></div>'+
    '<div class="dt-sources">'+sources.map(source).join('')+'</div></article>';
}
// 供需动态与项目台账分别读取。项目资料未同步时仍能浏览公开通报。
function news(host){
  const data=root.LabIntelData||{}, days=list(data.digest?.days);
  const topics=list(data.hotspots?.topics), latest=days[0];
  const total=data.digest?._isStub?data.metaStats?.digestItems:days.reduce((n,d)=>n+list(d.items).length,0);
  const items=days.flatMap(d=>list(d.items).map(it=>({it,date:d.date}))).slice(0,10);
  const shortcuts=anchor('hotspot/daily','全部收录动态'+(total?' · '+total+' 条':'')+' →','dt-action')+
    anchor('hotspot/supply','电源电网动态')+anchor('hotspot/market','政策市场动态');
  const expanded=({it,date})=>'<details class="dt-digest"><summary><time>'+esc(date.slice(5))+'</time>'+
    '<span>'+esc(it.title)+'</span></summary><div class="dt-story"><div class="dt-meta">'+
      '<span>收录日 '+esc(date)+'</span><span>'+esc(it.region||'地区未标明')+'</span>'+
      list(it.topics).map(t=>'<span>'+esc(t)+'</span>').join('')+'</div><p>'+esc(it.summary)+'</p>'+
      '<div class="dt-sources">'+list(it.sources).map(s=>source({...s,title:[s.publisher||s.title,s.date].filter(Boolean).join(' · ')})).join('')+
      (topics.some(t=>t.id===it.hotspot)?anchor('hotspot/'+it.hotspot,'相关专题 →'):'')+'</div></div></details>';
  const lead=latest?.overviewBrief||data.hotspots?.dailyOverview?.brief;
  host.innerHTML='<section class="dt-page dt-news" data-dt-lead>'+
    head('供需动态',latest?'最近收录 '+latest.date+'　·　展开标题查看内容与原始出处。':'按收录日期查看供需变化和原始出处。',shortcuts)+
    '<div class="dt-columns"><div>'+(lead?'<section class="dt-bulletin"><h2>供需要点</h2><p>'+esc(lead)+'</p></section>':'')+
    '<section class="dt-box dt-timeline">'+heading('最近收录',anchor('hotspot/daily','检索历史动态 →'))+
      (items.length?items.map(expanded).join(''):tip('近期记录暂未载入，请打开全部收录动态查询。'))+
    '</section></div><aside><section class="dt-box dt-actions">'+heading('项目跟踪',anchor('hotspot/projects','查看台账 →'))+
      '<div data-dt-alerts>'+anchor('hotspot/changes','项目新披露')+anchor('hotspot/review','待核线索')+anchor('hotspot/calendar','项目复核日历')+'</div></section>'+
    '<section class="dt-box">'+heading('热点专题',anchor('hotspot/topics','全部专题 →'))+
      topics.map(t=>'<a class="dt-mini" href="#hotspot/'+esc(t.id)+'"><small>'+esc(t.updated)+' 更新</small>'+esc(t.short||t.title)+'</a>').join('')+
    '</section></aside></div></section>';
  root.LabReading?.quick(host,items);
  const panel=host.querySelector('[data-dt-alerts]');
  Promise.all([readPublic('projects'),readPublic('candidates').catch(()=>null)]).then(([data,review])=>{
    if(!panel.isConnected)return;
    const asOf=review?.asOf>data.asOf?review.asOf:data.asOf;
    const rows=changes(data,shift(asOf,-30),asOf);
    const plan=reviewPlan(data,review||{},asOf);
    const n=rows.filter(x=>!x.extra).length;
    const task=(route,label,summary)=>'<a class="dt-mini" href="#hotspot/'+route+'">'+label+'<small>'+esc(summary)+'</small></a>';
    panel.innerHTML=task('changes','项目新披露','近30天 · '+n+' 条事件 · '+(rows.length-n)+' 条补充报道')+
      task('review','待核线索',review?review.candidates.length+' 条待核，尚未计入预测':'线索暂未同步')+
      task('calendar','项目复核日历',plan.filter(x=>x.due).length+' 项到期 · 未来30天 '+plan.filter(x=>!x.due&&x.date<=shift(asOf,30)).length+' 项')+
      '<p class="dt-caption">统计截至 '+esc(asOf)+'</p>';
  }).catch(()=>{
    if(panel.isConnected)panel.insertAdjacentHTML('beforeend',tip('项目资料暂未同步，可进入台账重试。'));
  });
}
function disclosures(host,ctx){
  const {data,review,asOf,plan,candidates}=ctx;
  const last=shift(asOf,-1);
  const links=anchor('hotspot/projects','查看项目台账 →','dt-action')+anchor('hotspot/review','待核线索')+
    anchor('hotspot/assessment','查看方案已采纳项');
  host.innerHTML='<section class="dt-page">'+head('项目新披露','按公开披露日比较两次起报之间的项目进度。补充报道只增加出处。',links)+
    '<div class="dt-period"><label>上次起报日 <input type="date" data-dt-start min="2000-01-01" max="'+last+'" value="'+shift(asOf,-30)+'"></label>'+
    '<span>至 <b>'+asOf+'</b>　不含起报日</span><div class="dt-switch">'+[7,30,90].map(n=>'<button type="button" data-dt-days="'+n+'">近'+n+'天</button>').join('')+'</div></div>'+
    '<div data-dt-window></div></section>';
  const from=host.querySelector('[data-dt-start]'),out=host.querySelector('[data-dt-window]');
  const due=plan.filter(r=>r.due),soon=plan.filter(r=>!r.due&&r.date<=shift(asOf,30));
  function draw(after){
    if(!day(after)||after<"2000-01-01"||after>=asOf){out.innerHTML=tip('起报日需早于本期资料截止日。');return}
    host.querySelectorAll('[data-dt-days]').forEach(b=>b.setAttribute('aria-pressed',String(shift(asOf,-Number(b.dataset.dtDays))===after)));
    const rows=changes(data,after,asOf), evidence=rows.filter(r=>r.extra).length;
    const alerts=due.concat(soon),total=new Set(rows.map(x=>x.p.id)).size;
    const show=(r,n,cap,note)=>'<a href="#'+r+'"><span>'+cap+'</span><strong>'+n+'</strong><small>'+note+'</small></a>';
    out.innerHTML='<nav class="dt-figures" aria-label="跟踪概况">'+
      show('hotspot/projects',data.projects.length,'跟踪对象','含项目与区域线索')+
      show('hotspot/review',review.unavailable?'—':candidates.length,'待核线索',review.unavailable?'未能读取线索':'尚未计入预测')+
      show('hotspot/projects/due',due.length,'到期待核','核实进度与原计划')+
      show('hotspot/calendar',soon.length,'未来30天复核','按建议复核日统计')+'</nav>'+
      '<div class="dt-columns"><section class="dt-box">'+heading('项目新披露',anchor('hotspot/projects','全量台账 →'))+
      '<p class="dt-caption" role="status">'+total+' 个对象 · '+(rows.length-evidence)+' 条事件 · '+evidence+' 条补充报道</p>'+
      '<div data-dt-events></div></section><aside><section class="dt-box">'+heading('近期复核',anchor('hotspot/calendar','日历 →'))+
      '<p class="dt-caption">按建议核查时间排列，实际进度需查原文。</p>'+
      (alerts.length?planCards(alerts.slice(0,4)):tip('目前没有到期或未来30天需复核的项目。'))+'</section>'+
      '<section class="dt-box">'+heading('待核线索',anchor('hotspot/review','全部线索 →'))+
      (candidates.length?candidates.slice(0,3).map(c=>'<a class="dt-mini" href="#hotspot/review/'+esc(c.id)+'"><small>'+esc(names[c.region])+' · '+esc(c.type)+'</small>'+esc(c.title)+'</a>').join(''):tip(review.unavailable?'未能读取线索。':'本批暂无待核线索。'))+
      '</section></aside></div>';
    const body=out.querySelector('[data-dt-events]');
    let count=4;
    function drawCards(){
      body.innerHTML=rows.length?rows.slice(0,count).map(eventCard).join('')+(rows.length>count?'<button class="dt-more" type="button" data-dt-more>继续展开（余 '+(rows.length-count)+' 条）</button>':''):
        tip('区间内没有新披露。可扩大日期范围或查阅全量台账。');
      body.querySelector('[data-dt-more]')?.addEventListener('click',()=>{count+=8;drawCards()});
    }
    drawCards();
  }
  from.addEventListener('change',()=>draw(from.value));
  host.querySelectorAll('[data-dt-days]').forEach(b=>b.addEventListener('click',()=>{
    from.value=shift(asOf,-Number(b.dataset.dtDays));draw(from.value);
  }));
  draw(shift(asOf,-30));
}

function downloadDecisions(records){
  const payload=JSON.stringify({version:1,decisions:records},null,2)+'\n';
  const url=URL.createObjectURL(new Blob([payload],{type:'application/json'})),a=document.createElement('a');
  a.href=url;a.download='decisions.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
}
function reviewPage(host,ctx,detail){
  const {candidates,data,asOf,review}=ctx, projects=byProject(data.projects);
  const rows=candidates.slice().sort((a,b)=>Number(b.id===detail)-Number(a.id===detail));
  const dict=new Map();
  const filters=(kind,values,title)=>'<select aria-label="'+title+'" data-dt-'+kind+'>'+options(values,title)+'</select>';
  host.innerHTML='<section class="dt-page">'+
    head('待核线索','按公开材料识别项目和进展。先核对项目归属、生产范围和披露日期，线索不改动台账或预测。',anchor('hotspot/projects','重大用电项目')+anchor('hotspot/changes','项目新披露'))+
    '<div class="dt-box">'+
    '<div class="dt-tools">'+filters('region',Object.values(names),'全部省区')+filters('kind',[...new Set(rows.map(c=>c.type))],'全部类型')+
    '<input type="search" data-dt-q aria-label="搜索待核线索" placeholder="查找企业、地市、项目或原文">'+
    '<button type="button" data-dt-export disabled>导出处置记录</button></div>'+
    '<p class="dt-caption">复核意见仅在本页保留，切换页面前请导出。转入项目台账需另行核实原文并补录。</p>'+
    '<p role="status" data-dt-count></p><div data-dt-items></div></div></section>';
  const q=s=>host.querySelector('[data-dt-'+s+']'),out=q('items');
  const clean=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
  function update(){
    const records=[...dict.values()].filter(v=>v.decision);
    const valid=records.filter(r=>r.reason.trim());
    q('export').disabled=!valid.length||valid.length!==records.length;
    q('export').textContent='导出处置记录（'+valid.length+'）';
    q('count').textContent='截至 '+asOf+'　符合条件 '+out.querySelectorAll('article').length+' 条，共 '+rows.length+' 条'+
      (records.length!==valid.length?'。请为每条处置记录填写依据。':'');
    return valid;
  }
  function draw(){
    const term=clean(q('q').value),reg=q('region').value,kind=q('kind').value;
    const matches=rows.filter(c=>(!reg||reg===names[c.region])&&(!kind||kind===c.type||list(c.signals).includes(kind))&&
      clean([c.title,c.brief,c.summary,c.source,projects.get(c.projectId)?.name,names[c.region]].join(' ')).includes(term));
    out.innerHTML=matches.map(c=>{
      const p=projects.get(c.projectId),entry=dict.get(c.id);
      return '<article data-lead="'+esc(c.id)+'" class="dt-event"><div class="dt-meta"><time>'+esc(c.published||'日期待核')+' 披露</time>'+
        '<span>'+esc(names[c.region])+'</span><span>首次获取 '+esc(c.firstSeen)+'</span></div>'+
        '<div class="dt-line"><h3>'+esc(c.title)+'</h3><span class="dt-status dt-caution">'+esc(c.type)+' · 待核</span></div>'+
        (c.brief?'<p>'+esc(c.brief)+'</p>':'')+
        '<div class="dt-next"><b>核查提示</b><span>'+esc(c.summary)+'</span></div>'+
        '<div class="dt-sources">'+list(c.evidence||[c]).map(source).join('')+(p?anchor(project(p),'核对 '+p.name):'<span>待核对项目归属</span>')+'</div>'+
        '<div class="dt-decision"><label>处理建议 <select data-decision aria-label="处理建议 '+esc(c.title)+'">'+
        [['','保留待核'],['duplicate','重复线索'],['dismiss','排除线索']].map(([key,t])=>'<option value="'+key+'"'+(entry?.decision===key?' selected':'')+'>'+t+'</option>').join('')+
        '</select></label><input type="text" maxlength="180" aria-label="处置依据" placeholder="填写重复或排除的依据" value="'+esc(entry?.reason||'')+'"'+(entry?.decision?'':' hidden')+'></div></article>';
    }).join('')||tip(review.unavailable?'线索文件未能读取。':'暂无符合条件的待核线索。');
    update();
  }
  function note(event){
    const a=event.target.closest('[data-lead]');if(!a)return;
    const sel=a.querySelector('[data-decision]'),reason=a.querySelector('input');
    reason.hidden=!sel.value;
    const id=a.dataset.lead;
    const day=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
    if(sel.value)dict.set(id,{id,decision:sel.value,reason:reason.value.trim(),date:day});
    else dict.delete(id);
    update();
  }
  q('q').addEventListener('input',draw);q('region').addEventListener('change',draw);q('kind').addEventListener('change',draw);
  out.addEventListener('input',note);
  q('export').addEventListener('click',()=>{const valid=update();if(!q('export').disabled)downloadDecisions(valid)});
  draw();
}
function focusItems(digest,focus){
  const market=focus==='market';
  return list(digest.days).flatMap(group=>list(group.items).flatMap(item=>{
    const tags=list(item.topics);
    if(market?!tags.some(t=>/政策|电力市场|电碳与绿证|绿电交易/.test(t)):
      !(item.projectStage||tags.includes('电力工程')||/机组检修|机组退役|电源投产|输变电工程/.test(item.title)))return [];
    const category=market?(tags.includes('政策')?'政策':tags.some(t=>/电碳与绿证|绿电交易/.test(t))?'电碳与绿证':'电力市场'):
      (item.projectStage||(/检修|停运|退役/.test(item.title)?'检修与退出':'其他进展'));
    return [{date:group.date,category,item}];
  }));
}
async function digestPage(host,focus,digestItems){
  const market=focus==='market',data=root.LabIntelData||{};
  if(data.digest?._isStub&&root.LabEnsureChunk)await root.LabEnsureChunk('digest');
  if(!host.isConnected)return;
  const dig=root.LabIntelData?.digest||{},rows=focusItems(dig,focus);
  host.innerHTML='<section class="dt-page">'+head(market?'政策市场动态':'电源电网动态',
    market?'按收录日期检索政策、市场交易和价格变化。执行范围和生效时间可在原文核对。':'跟踪电源、电网和储能项目的公开进度。供电条件变化单独列示，不直接计入用户新增用电。',
    (market?anchor('policy','政策原文库'):anchor('load/risk','迎峰风险推演'))+anchor('hotspot/daily','全部收录动态'))+
    '<div class="dt-box"><div class="dt-tools"><select data-dt-cat aria-label="类型">'+options([...new Set(rows.map(x=>x.category))],'全部类型')+'</select>'+
    '<select data-dt-year aria-label="年份">'+options([...new Set(rows.map(x=>x.date.slice(0,4)))],'全部年份')+'</select>'+
    '<input data-dt-q type="search" aria-label="搜索地区、机构或关键词" placeholder="搜索地区、机构或关键词"></div>'+
    (dig._isStub?tip('完整资料暂未载入，当前只显示近期记录。请稍后重试。'):'')+
    '<p data-dt-hit role="status"></p><div data-dt-rows class="hs"></div></div></section>';
  const cat=host.querySelector('[data-dt-cat]'),y=host.querySelector('[data-dt-year]'),search=host.querySelector('[data-dt-q]');
  const results=host.querySelector('[data-dt-rows]');
  function draw(){
    const q=search.value.trim().toLowerCase();
    const hits=rows.filter(({item,date,category})=>(!cat.value||category===cat.value)&&date.startsWith(y.value)&&
      (!q||[item.title,item.summary,item.region,...list(item.topics),...list(item.sources).map(s=>s.publisher)].join(' ').toLowerCase().includes(q)));
    let n=10;
    function fill(){
      host.querySelector('[data-dt-hit]').textContent='符合条件 '+hits.length+' 条，显示 '+Math.min(n,hits.length)+' 条';
      const days=new Map();
      for(const r of hits.slice(0,n)){
        if(!days.has(r.date))days.set(r.date,[]);
        days.get(r.date).push(r.item);
      }
      results.innerHTML=[...days].map(([date,items])=>'<section class="hs-day"><header><time>'+esc(date)+'</time></header>'+
        digestItems(items,data.hotspots?.topics||[])+'</section>').join('')||
        tip('没有匹配记录，请更换关键词或筛选范围。');
      if(n<hits.length){
        results.insertAdjacentHTML('beforeend','<button type="button" class="dt-more">显示更多</button>');
        results.querySelector('.dt-more').addEventListener('click',()=>{n+=15;fill()});
      }
    }
    fill();
  }
  cat.addEventListener('change',draw);y.addEventListener('change',draw);search.addEventListener('input',draw);draw();
}

async function readPublic(kind){
  const resp=await fetch('./data/tracking/'+kind+'.json',{cache:'no-cache'});
  if(!resp.ok)throw Error('读取项目数据失败');
  const v=await resp.json();
  if(v?.version!==1||!day(v.asOf)||!Array.isArray(v[kind]))throw Error('项目数据版本不符');
  return v;
}
async function render(host,focus,detail,{digestItems}){
  const retry=()=>render(host,focus,detail,{digestItems});
  let mount=host;
  try{
    if(!focus){news(host);return}
    if(focus==='supply'||focus==='market'){
      host.innerHTML=tip('正在核对动态归档…');
      await digestPage(host,focus,digestItems);return;
    }
    if(focus==='calendar'){
      host.innerHTML='<div data-dt-plans></div>';
      mount=host.querySelector('[data-dt-plans]');
    }
    mount.innerHTML=tip('正在读取五省区项目进度…');
    const [data,review]=await Promise.all([readPublic('projects'),readPublic('candidates')
      .catch(()=>({asOf:'',candidates:[],unavailable:true}))]);
    if(!mount.isConnected)return;
    const asOf=review.asOf>data.asOf?review.asOf:data.asOf;
    const ctx={data,review,asOf,candidates:[...review.candidates].sort(sortNew),plan:reviewPlan(data,review,asOf)};
    if(focus==='projects'){
      const title='公开资料截至 '+data.asOf+'，可按披露日回看项目进度。仅用于核查，不自动调整预测。';
      mount.innerHTML='<section class="dt-page">'+head('重大用电项目',title,
        anchor('hotspot/changes','项目新披露','dt-action')+
        anchor('hotspot/review','待核线索'+(review.unavailable?'':' '+ctx.candidates.length))+
        anchor('hotspot/calendar','复核日历')+anchor('hotspot/assessment','查看方案已采纳项')+
        anchor('hotspot/planning','规划研究 ↗'))+'<div data-dt-projects></div></section>';
      root.LabTrackingProjects.render(mount.querySelector('[data-dt-projects]'),{
        data,review,projectId:detail==='due'?'':detail,filter:detail==='due'?'due':''
      });
    }else if(focus==='review')reviewPage(mount,ctx,detail);
    else if(focus==='calendar'){
      const near=ctx.plan.filter(r=>r.date<=shift(asOf,30));
      mount.innerHTML='<section class="dt-page dt-calendar"><div class="dt-box">'+
        head('项目复核日历','统计资料的预计发布时间见数据栏。',anchor('data/calendar','数据发布日历 ↗')+anchor('hotspot/projects','返回项目台账 →'))+
        '<p class="dt-caption">截至 '+asOf+'，展示到期和未来30天的建议复核安排。复核日不表示项目已投产或复产。</p>'+
        (near.length?'<details open><summary>查看 '+near.length+' 项复核安排（到期 '+near.filter(r=>r.due).length+' 项）</summary><div class="dt-dates">'+planCards(near)+'</div></details>':tip('近期暂无复核安排。'))+'</div></section>';
    }else if(focus==='changes')disclosures(mount,ctx);
    else news(mount);
    if(review.unavailable)mount.insertAdjacentHTML('afterbegin','<p class="dt-empty" role="alert">待核线索未能加载。当前只显示已整理的项目资料。</p>');
  }catch(error){
    if(!mount?.isConnected)return;
    mount.innerHTML='<div class="dt-empty" role="alert">跟踪资料未能载入，请检查本地预览服务与数据版本。 <button type="button" data-dt-retry>重新读取</button>　'+(focus==='calendar'?anchor('data/calendar','查看数据发布日历 ↗'):anchor('hotspot/daily','查看收录动态'))+'</div>';
    mount.querySelector('[data-dt-retry]')?.addEventListener('click',retry);
    root.console?.warn('动态跟踪加载失败',error);
  }
}
const api={render,changes,reviewPlan,focusItems,day};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
else root.LabTracking=api;
})(typeof window==='undefined'?globalThis:window);
