/* 观点正文、机构报告和对照表，仅在进入观点栏目时加载。 */
'use strict';
window.LabViews.install(function({esc,clean,fmt,dateLabel,CATEGORIES,KINDS,THEMES,TOPICS,PAGE,store,seriesById,allSeries,isBroker,isPress,pressPaper,isCpnn,isZgnyb}){

function liveBaseline(comp){if(comp.id==="brent-oil-price"){const brent=seriesById("intl-brent");const last=brent?.points?.at(-1),prev=brent?.points?.at(-2);if(last&&prev){const pct=(last.value/prev.value-1)*100;return"平台实测（intl-brent）："+last.period+" 布伦特原油现货月均价 "+fmt(last.value,2)+" "+brent.unit+"，较 "+prev.period+"（"+fmt(prev.value,2)+" "+brent.unit+"）"+(pct>=0?"上升 ":"回落 ")+fmt(Math.abs(pct),1)+"%。"}}if(comp.id==="cn-thermal-coal-price"){const coal=seriesById("cn-price-coal"),gz=seriesById("gd-guangzhou-port-coal");const cl=coal?.points?.at(-1),gl=gz?.points?.at(-1);if(cl&&gl){return"平台实测：全国山西优混流通价（"+cl.period+"）"+fmt(cl.value,1)+" 元/吨；广州港山西产 Q5500 库提价（"+gl.period+"）"+fmt(gl.value,1)+" 元/吨。"}}return comp.platformBaseline||""}
function metricBadge(m){if(!m||!m.name)return"";const unit=m.unit?" "+m.unit:"";const period=m.period?"<small>· "+esc(m.period)+"</small>":"";return'<div class="vw-metric"><span>'+esc(m.name)+"</span><b>"+esc(m.value)+esc(unit)+"</b>"+period+"</div>"}
function viewSource(src){
  const label=esc(src.title||src.publisher||"查看原文")+(src.publisher&&src.title?"（"+esc(src.publisher)+"）":"");
  try{
    const url=new URL(src.url);
    if(/^https?:$/.test(url.protocol))return '<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+
      (url.pathname==='/'?'机构入口，原文待核　':'查看原文　')+label+' ↗</a>';
  }catch{ /* 缺少直达地址的摘录仅保留题名与发布方 */ }
  return '<span class="bn-pending">'+label+' · 原文待核</span>';
}
function renderCard(v){const src=v.source||{};const hasBilingual=Boolean(v.quoteZh);const paper=pressPaper(v);const catClass=isBroker(v.category)?"vw-tag is-cat is-cat-broker":"vw-tag is-cat";const quoteHtml=hasBilingual?'<span class="vw-q-label">原文引语（中文转述与外文原句对照）</span><p class="vw-q-zh">「'+esc(v.quoteZh)+'」</p><p class="vw-q-en" lang="en">“'+esc(v.quote)+"”</p>":'<span class="vw-q-label">原文连续引语</span><p class="vw-q-zh">「'+esc(v.quote)+"」</p>";return'<article class="vw-card" id="'+esc(v.id)+'" data-kind="'+esc(v.kind)+'"'+(paper?' data-press="'+esc(paper)+'"':"")+">"+'<div class="vw-head"><div class="vw-who"><strong class="vw-speaker">'+esc(v.speaker)+"</strong>"+(v.speakerRole?'<span class="vw-role">'+esc(v.speakerRole)+"</span>":"")+"</div>"+'<div class="vw-meta">'+(paper?'<span class="vw-tag is-press">《'+esc(paper)+"》观点</span>":"")+(v.theme?'<span class="vw-tag is-theme">'+esc(v.theme)+"</span>":"")+'<span class="vw-tag is-kind-'+esc(v.kind)+'">'+esc(KINDS[v.kind]||v.kind)+"</span>"+'<span class="'+catClass+'">'+esc(CATEGORIES[v.category]||v.category)+"</span>"+(v.topics||[]).map((t=>'<span class="vw-tag is-topic">'+esc(t)+"</span>")).join("")+'<time datetime="'+esc(src.date||"")+'">'+esc(src.date||"")+"</time></div></div>"+"<h3>"+esc(v.judgement)+"</h3>"+metricBadge(v.metric)+'<div class="vw-quote">'+quoteHtml+"</div>"+'<footer class="vw-foot">'+viewSource(src)+(window.LabSelections?.view(v)||'')+'<a data-view-link href="#views/'+encodeURIComponent(v.id)+'">本条链接</a>'+(v.relay?'<span class="vw-relay">刊载/转述媒体：'+esc(v.relay)+"</span>":"")+"</footer></article>"}
function renderLatest(mount,focus){const data=store();const items=(data.views||[]).map((v=>{const paper=pressPaper(v);const ym=/^\d{4}-\d{2}/.test(v.source?.date||"")?v.source.date.slice(0,7):"";return{...v,_paper:paper,_ym:ym,_search:clean([v.speaker,v.speakerRole,v.relay,paper,v.theme,CATEGORIES[v.category],KINDS[v.kind],isBroker(v.category)?"券商 投行 研报 卖方":"",paper?"两报 行业报刊 评论 专栏 "+paper:"",...v.topics||[],v.judgement,v.quote,v.quoteZh,v.metric?.name,v.metric?.value,v.metric?.period,v.source?.title,v.source?.publisher,v.source?.date].join(" "))}}));let theme="";let catScope="";let topic="";let kind="";let month="";let onlyMetric=false;let query="";let shown=PAGE;let targetId="";if(focus&&focus!=="reports"&&focus!=="compare"){let decoded=focus;try{decoded=decodeURIComponent(focus)}catch{decoded=focus}if(decoded==="broker")catScope="broker";else if(decoded==="press")catScope="press";else if(decoded==="cpnn")catScope="cpnn";else if(decoded==="zgnyb")catScope="zgnyb";else if(decoded.startsWith("q-"))query=decoded.slice(2);else if(decoded.startsWith("theme-")){const candidate=decoded.slice(6);if(THEMES.some((([t])=>t===candidate)))theme=candidate}else if(items.some((v=>v.id===decoded))){targetId=decoded}}const themeCounts=Object.fromEntries(THEMES.map((([t])=>[t,items.filter((v=>v.theme===t)).length])));const brokerCount=items.filter((v=>isBroker(v.category))).length;const cpnnCount=items.filter(isCpnn).length;const zgnybCount=items.filter(isZgnyb).length;const pressCount=items.filter(isPress).length;const allMonths=[...new Set(items.map((v=>v._ym)).filter(Boolean))].sort().reverse();const ymLabel=ym=>ym.slice(0,4)+"年"+Number(ym.slice(5,7))+"月";const catButtons=[["","全部主体",""],["press","两报观点 · 电力报/能源报 ("+pressCount+")","is-press-pill"],["cpnn","《中国电力报》 ("+cpnnCount+")","is-press-subpill"],["zgnyb","《中国能源报》 ("+zgnybCount+")","is-press-subpill"],["broker","券商与投行研报 ("+brokerCount+")","is-broker-pill"],["cn","国内主体",""],["intl","国际主体",""],...Object.entries(CATEGORIES).map((([k,label])=>[k,label,""]))];mount.innerHTML='<div class="vw">'+'<div class="vw-themes" role="group" aria-label="按八大研究维度筛选">'+'<button type="button" class="vw-theme-btn" data-theme="" aria-pressed="'+(theme==="")+'"><strong>全部研究维度</strong><span><span>能源电力与关联产业全链条</span><b>'+items.length+"</b></span></button>"+THEMES.map((([t,desc])=>'<button type="button" class="vw-theme-btn" data-theme="'+esc(t)+'" aria-pressed="'+(theme===t)+'"><strong>'+esc(t)+"</strong><span><span>"+esc(desc)+"</span><b>"+(themeCounts[t]||0)+"</b></span></button>")).join("")+"</div>"+'<section class="vw-toolbar" aria-label="检索与筛选">'+'<div class="vw-search-row"><div class="vw-searchbox"><input id="vw-q" type="search" autocomplete="off" value="'+esc(query)+'" placeholder="检索中国电力报、中国能源报、券商、专家或关键词，例如 中国电力报、中国能源报、算电协同、特高压、构网型储能、容量电价"><span class="vw-count" id="vw-count" aria-live="polite"></span></div>'+'<button type="button" class="vw-reset" id="vw-reset" hidden>重置筛选</button></div>'+'<div class="vw-filter-row"><div class="vw-cats" role="group" aria-label="按发言主体与权威报刊筛选">'+catButtons.map((([k,label,cls])=>'<button type="button"'+(cls?' class="'+cls+'"':"")+' data-cat="'+esc(k)+'" aria-pressed="'+(catScope===k)+'">'+esc(label)+"</button>")).join("")+'</div><div class="vw-selects">'+'<select id="vw-month" aria-label="按发布时间月份筛选"><option value="">全部月份</option>'+allMonths.map((ym=>'<option value="'+esc(ym)+'">'+esc(ymLabel(ym))+"</option>")).join("")+"</select>"+'<select id="vw-topic" aria-label="按话题筛选"><option value="">全部话题</option>'+TOPICS.map((t=>'<option value="'+esc(t)+'">'+esc(t)+"</option>")).join("")+"</select>"+'<select id="vw-kind" aria-label="按观点类型筛选"><option value="">全部观点类型</option>'+Object.entries(KINDS).map((([k,l])=>'<option value="'+esc(k)+'">'+esc(l)+"</option>")).join("")+"</select>"+'<label class="vw-metric-toggle"><input type="checkbox" id="vw-metric">仅看带量化指标</label>'+"</div></div></section>"+'<div class="vw-list" id="vw-list"></div></div>';const listEl=mount.querySelector("#vw-list");const countEl=mount.querySelector("#vw-count");const inputEl=mount.querySelector("#vw-q");const monthEl=mount.querySelector("#vw-month");const topicEl=mount.querySelector("#vw-topic");const kindEl=mount.querySelector("#vw-kind");const metricEl=mount.querySelector("#vw-metric");const resetEl=mount.querySelector("#vw-reset");function matchCat(v){if(catScope==="press")return isPress(v);if(catScope==="cpnn")return isCpnn(v);if(catScope==="zgnyb")return isZgnyb(v);if(catScope==="broker")return isBroker(v.category);if(catScope==="cn")return String(v.category).startsWith("cn-");if(catScope==="intl")return String(v.category).startsWith("intl-");if(catScope)return v.category===catScope;return true}
function syncControls(){const scopedList=items.filter((v=>matchCat(v)&&(!month||v._ym===month)));const catOnlyList=items.filter(matchCat);mount.querySelectorAll("[data-theme]").forEach((b=>{const t=b.dataset.theme;b.setAttribute("aria-pressed",String(t===theme));const numEl=b.querySelector("b");if(numEl)numEl.textContent=String(t?scopedList.filter((v=>v.theme===t)).length:scopedList.length)}));Array.from(monthEl.options).forEach((opt=>{if(!opt.value){opt.textContent="全部月份 ("+catOnlyList.length+")"}else{const mc=catOnlyList.filter((v=>v._ym===opt.value)).length;opt.textContent=ymLabel(opt.value)+" ("+mc+")"}}));mount.querySelectorAll("[data-cat]").forEach((b=>b.setAttribute("aria-pressed",String(b.dataset.cat===catScope))));resetEl.hidden=!(theme||catScope||month||topic||kind||onlyMetric||query.trim())}
function draw(){syncControls();const terms=clean(query).trim().split(/\s+/).filter(Boolean);const filtered=items.filter((v=>{if(theme&&v.theme!==theme)return false;if(!matchCat(v))return false;if(month&&v._ym!==month)return false;if(topic&&!(v.topics||[]).includes(topic))return false;if(kind&&v.kind!==kind)return false;if(onlyMetric&&!v.metric)return false;if(terms.length&&!terms.every((t=>v._search.includes(t))))return false;return true}));if(targetId){const idx=filtered.findIndex((v=>v.id===targetId));if(idx>=shown)shown=idx+5}countEl.textContent="显示 "+Math.min(shown,filtered.length)+" / "+filtered.length+" 条";if(!filtered.length){listEl.innerHTML='<div class="vw-empty">当前筛选条件下没有匹配的观点。请尝试放宽研究维度、月份、主体分类或减少检索词。</div>';return}listEl.innerHTML=filtered.slice(0,shown).map(renderCard).join("")+(filtered.length>shown?'<button type="button" class="vw-more" data-more>加载更多观点（剩余 '+(filtered.length-shown)+" 条）</button>":"");if(targetId){const escId=typeof CSS!=="undefined"&&CSS.escape?CSS.escape(targetId):targetId.replace(/([^a-zA-Z0-9_-])/g,"\\$1");const card=listEl.querySelector("#"+escId);targetId="";if(card){card.classList.add("hs-flash");requestAnimationFrame((()=>card.scrollIntoView({block:"center",behavior:"smooth"})))}}}mount.addEventListener("click",(e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.theme!==undefined){theme=b.dataset.theme;shown=PAGE;draw()}else if(b.dataset.cat!==undefined){catScope=b.dataset.cat;shown=PAGE;draw()}else if(b.hasAttribute("data-more")){shown+=PAGE;draw()}else if(b.id==="vw-reset"){theme="";catScope="";month="";topic="";kind="";onlyMetric=false;query="";shown=PAGE;inputEl.value="";monthEl.value="";topicEl.value="";kindEl.value="";metricEl.checked=false;draw()}}));inputEl.addEventListener("input",(()=>{query=inputEl.value;shown=PAGE;draw()}));monthEl.addEventListener("change",(()=>{month=monthEl.value;shown=PAGE;draw()}));topicEl.addEventListener("change",(()=>{topic=topicEl.value;shown=PAGE;draw()}));kindEl.addEventListener("change",(()=>{kind=kindEl.value;shown=PAGE;draw()}));metricEl.addEventListener("change",(()=>{onlyMetric=metricEl.checked;shown=PAGE;draw()}));draw()}
function renderReports(mount){const reports=store().reports||[];let scope="all";let freq="all";mount.innerHTML='<div class="vw"><div class="vw-chip-bar"><div class="vw-chip-group" role="group" aria-label="按机构类型筛选">'+[["all","全部报告",reports.length],["broker","券商与投行专题",reports.filter((r=>isBroker(r.category))).length],["cn","国内机构与规划",reports.filter((r=>String(r.category).startsWith("cn-"))).length],["intl","国际组织与机构",reports.filter((r=>String(r.category).startsWith("intl-"))).length]].map((([k,l,c])=>'<button type="button" data-scope="'+k+'" aria-pressed="'+(k===scope)+'">'+l+" <small>"+c+"</small></button>")).join("")+'</div><div class="vw-chip-group" role="group" aria-label="按发布周期筛选">'+[["all","全部周期"],["month","月度"],["quarter","季度 / 半年度"],["year","年度 / 规划与白皮书"]].map((([k,l])=>'<button type="button" data-freq="'+k+'" aria-pressed="'+(k===freq)+'">'+l+"</button>")).join("")+'</div></div><div class="vw-reports" id="vw-reports"></div></div>';const box=mount.querySelector("#vw-reports");const matchFreq=(f,key)=>{if(key==="all")return true;if(key==="month")return f.includes("月");if(key==="quarter")return f.includes("季")||f.includes("年中")||f.includes("半年");return f.includes("年")||f.includes("专题")||f.includes("不定期")};const orgKeyword=org=>org.replace(/（.*?）|\(.*?\)/g,"").split(/[、/]/)[0].trim();function draw(){mount.querySelectorAll("[data-scope]").forEach((b=>b.setAttribute("aria-pressed",String(b.dataset.scope===scope))));mount.querySelectorAll("[data-freq]").forEach((b=>b.setAttribute("aria-pressed",String(b.dataset.freq===freq))));const rows=reports.filter((r=>{if(scope==="broker"&&!isBroker(r.category))return false;if(scope==="cn"&&!String(r.category).startsWith("cn-"))return false;if(scope==="intl"&&!String(r.category).startsWith("intl-"))return false;return matchFreq(r.frequency||"",freq)}));box.innerHTML=rows.length?rows.map((r=>{const intl=String(r.category).startsWith("intl-");const broker=isBroker(r.category);const kw=orgKeyword(r.organization||"");return'<article class="vw-report" data-intl="'+intl+'" data-broker="'+broker+'">'+'<div class="vw-rep-top"><span class="vw-rep-org">'+esc(r.organization)+'</span><span class="vw-rep-freq">'+esc(r.frequency)+"</span></div>"+'<h3><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">'+esc(r.title)+"</a></h3>"+'<div class="vw-rep-dates"><span>最近一期：'+esc(r.latestEdition)+"（"+esc(r.latestDate)+"）</span>"+'<span class="vw-rep-next">预计下期：'+esc(r.nextExpected)+"</span></div>"+"<p>"+esc(r.coreJudgement)+"</p>"+'<div class="vw-rep-actions"><a href="'+esc(r.url)+'" target="_blank" rel="noopener noreferrer">阅读官方报告 / 研报解读 ↗</a>'+'<a class="vw-rep-filter" href="#views/q-'+encodeURIComponent(kw)+'">检索该机构观点 →</a></div></article>'})).join(""):'<div class="vw-empty">该筛选条件下暂无登记报告。</div>'}mount.addEventListener("click",(e=>{const b=e.target.closest("button");if(!b)return;if(b.dataset.scope){scope=b.dataset.scope;draw()}if(b.dataset.freq){freq=b.dataset.freq;draw()}}));draw()}
// 旧指标明细未带文件类型。只按已核对的完整来源署名分组，新署名留待核对，避免用关键词猜测。
const comparisonSources={
  outlook:new Set([
    "中电联（三季度供需报告）",
    "国网能源研究院",
    "舒印彪院士（中国电机工程学会）",
    "电力规划设计总院",
    "国际能源署（IEA 年中更新 & WEO）",
    "华泰证券（电力超级周期策略）",
    "瑞银（UBS 能源转型报告）",
    "国网能源研究院（韩兴阳）",
    "中电联（2026年三季度报告）",
    "电力规划设计总院《中国电力发展报告2026》",
    "中国核能行业协会《中国核能发展报告2026》",
    "中国电机工程学会（2026年会三步走路线）",
    "OPEC（11月石油市场月报）",
    "EIA（11月短期能源展望 / IEF汇编）",
    "IEA（11月石油月报 & WEO 2026）",
    "高盛 / 麦格理集团",
    "高盛研究部（Goldman Sachs）",
    "美国能源信息署（EIA STEO）",
    "摩根大通（J.P. Morgan）",
    "新疆煤炭交易中心",
    "Gartner（高德纳）",
    "摩根士丹利 / 麦肯锡",
    "彭博新能源财经（BNEF）",
    "华泰证券 / 光大证券",
    "光大证券 / 中国银河证券",
    "华泰证券 / 中金公司",
    "东吴证券 / 瑞银 / 银河证券",
    "摩根大通 / McCoy / 华源证券",
    "中关村储能联盟（CNESA 陈海生）",
    "东吴证券（曾朵红） vs 高盛",
    "中国光伏行业协会（王勃华）/ BNEF",
    "西南证券 / 中信证券 / 国泰海通",
    "长江证券 / 华创证券",
    "中金公司 / 广州发展调研",
    "中信证券（核电策略）",
    "广发证券 / 申万宏源",
    "国金证券 / 国元证券"
  ]),
  planning:new Set([
    "南方电网“十五五”新型电力系统规划",
    "《新型能源体系/新型电力系统“十五五”规划》",
    "国家电网 / 南方电网"
  ]),
  mixed:new Set([
    "《新型电力系统“十五五”规划》/ 杨昆",
    "国家能源局（谭洪江）/ 中电联（张琳）",
    "《新型电力系统“十五五”规划》/ 舒印彪",
    "国家能源局 / 中电联（杨昆）/ 电科院（李建锋）",
    "国家能源局（王宏志 / 万劲松 / 任育之）",
    "国家发改委 / 中电联 / 电规总院 / 舒印彪",
    "国家气候战略中心（柴麒敏）/ 生态环境部",
    "《煤炭工业发展“十五五”规划》/ 国家矿山安监局 / 中煤协",
    "国家能源局 / 中信证券",
    "国家发改委 / 国家能源局（万劲松）"
  ])
};
const sourceLabels={outlook:'机构预测与研究判断',planning:'规划及建设安排摘录',mixed:'规划、政策与解读合列',unverified:'资料性质待核'};
function indicatorTables(c){
  const groups=Object.fromEntries(Object.keys(sourceLabels).map(k=>[k,[]]));
  for(const f of c.forecasts||[]){
    const kind=Object.hasOwn(sourceLabels,f.referenceKind)?f.referenceKind:
      Object.keys(comparisonSources).find(k=>comparisonSources[k].has(f.institution))||'unverified';
    groups[kind].push(f);
  }
  return Object.entries(groups).filter(([,rows])=>rows.length).map(([kind,rows])=>{
    const title=sourceLabels[kind];
    return '<section class="bn-outlook" data-source-kind="'+kind+'"><h3>'+title+'（'+rows.length+' 条）</h3>'+
      '<div class="vw-tablewrap" role="region" aria-label="'+esc(c.indicator)+' · '+title+'" tabindex="0">'+
      '<table class="vw-table"><thead><tr><th scope="col">资料来源</th><th scope="col">资料日期</th>'+
      '<th scope="col">近期情况与判断</th><th scope="col">'+(kind==='planning'?'中长期安排':kind==='outlook'?'中长期判断':'中长期表述（性质待核）')+'</th><th scope="col">依据与假设</th></tr></thead><tbody>'+
      rows.map(f=>'<tr><th scope="row">'+esc(f.institution)+'</th><td class="vw-date">'+esc(f.date)+'</td>'+
        '<td class="vw-num">'+esc(f.shortTerm||f.target2026||"—")+'</td><td class="vw-num">'+esc(f.midLongTerm||f.target2027||"—")+'</td>'+
        '<td class="vw-basis">'+esc(f.basis)+'</td></tr>').join("")+'</tbody></table></div></section>';
  }).join('');
}
function renderLegacyCompare(mount){
  const comparisons=store().comparisons||[];
  let active='all';
  mount.innerHTML='<div class="vw"><div class="vw-jump" role="group" aria-label="选择预测对照指标">'+
    '<button type="button" data-comp="all" aria-pressed="true">全部 '+comparisons.length+' 组指标对照</button>'+
    comparisons.map(c=>'<button type="button" data-comp="'+esc(c.id)+'" aria-pressed="false">'+esc(c.indicator)+'</button>').join('')+
    '</div><div class="vw-comps" id="vw-comps"></div></div>';
  const box=mount.querySelector('#vw-comps');
  function draw(){
    mount.querySelectorAll('[data-comp]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.comp===active)));
    const list=active==='all'?comparisons:comparisons.filter(c=>c.id===active);
    box.innerHTML=list.map(c=>{
      const baseline=liveBaseline(c);
      return '<section class="vw-comp" id="comp-'+esc(c.id)+'"><div class="vw-comp-head"><h2>'+esc(c.indicator)+'</h2>'+
        '<span class="vw-comp-period">'+esc(c.period)+'</span></div><div class="vw-baseline"><div><strong>平台对照资料　</strong>'+
        esc(baseline.replace(/^平台实测(与政策)?基准：|^平台实测：/,""))+'</div>'+
        (c.seriesRef?'<a href="'+esc(c.seriesRef)+'">核对平台数据与工具 →</a>':'')+'</div>'+
        '<p class="bn-scope">以下为历史摘录，逐条原始出处待核。合列材料中的机构判断不能直接作为规划目标。<a href="#policy/plan-compare">查阅规划台账</a></p>'+
        indicatorTables(c)+'</section>';
    }).join('');
  }
  mount.addEventListener('click',e=>{
    const b=e.target.closest('[data-comp]');
    if(!b)return;
    active=b.dataset.comp;
    draw();
  });
  draw();
}
function renderCompare(mount){if(window.LabBatch3Planning?.renderSplitForecastCompare){window.LabBatch3Planning.renderSplitForecastCompare(mount,renderLegacyCompare);return}renderLegacyCompare(mount)}
return {renderLatest,renderReports,renderCompare};
});
