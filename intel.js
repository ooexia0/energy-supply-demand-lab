(() => {
  "use strict";

  const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[char]);
  const text = value => typeof value === "string" ? value.trim() : "";
  const list = value => Array.isArray(value) ? value : [];
  const provinces = ["广东","广西","云南","贵州","海南"];
  const policyTerms = {
    supply:["电力电量平衡","跨省跨区","备用容量","煤电机组","顶峰能力","电力保供","容量电价","保障供应","煤炭储备","天然气管道","煤炭产能储备","库存制度","液化天然气接收站","煤炭运输通道"],
    market:["电力市场","现货市场","中长期交易","市场化交易","市场价格","容量补偿","价格机制","省间交易","分时电价","月内","交割周期","保供中长期合同","直接入市","中长期量价和曲线","电能量和绿证价格"],
    flex:["需求响应","可调节负荷","调节能力","虚拟电厂","车网互动","削峰填谷","需求侧管理","有序用电","负荷管理","响应速度","调节时长","储能时长","日内调节","削峰能力"],
    transition:["新能源消纳","可再生能源","消纳责任权重","绿证","绿色电力","非化石能源","新能源","消纳","水电调节","联合调度","非化石电力消费认定","置信出力","可靠替代指标","跨区域外送"],
    planning:["电源电网","供需协同","电力规划","系统调节","承载能力","合理利用率","安全裕度","供需平衡","负荷比重","省间送电","电力平衡","安全校核"]
  };
  function highlight(textValue,category,customTerms) {
    const value=String(textValue);
    const amounts=value.match(/\d+(?:\.\d+)?(?:万亿千瓦时|亿千瓦时|亿千瓦|万千瓦|亿吨\/年|小时|%)/g) || [];
    const terms=[...list(customTerms),...amounts,...list(policyTerms[category]),...Object.values(policyTerms).flat()]
      .filter(t=>typeof t==="string" && t && value.includes(t)).sort((a,b)=>b.length-a.length);
    const spans=[];
    for(const term of [...new Set(terms)]){
      const start=value.indexOf(term),end=start+term.length;
      if(spans.some(old=>start<old.end && end>old.start)) continue;
      spans.push({start,end});
      if(spans.length===2)break;
    }
    let result="",at=0;
    for(const span of spans.sort((a,b)=>a.start-b.start)){
      result+=esc(value.slice(at,span.start))+"<mark>"+esc(value.slice(span.start,span.end))+"</mark>";at=span.end;
    }
    return result+esc(value.slice(at));
  }
  const number = value => new Intl.NumberFormat("zh-CN", {
    maximumFractionDigits: value !== 0 && Math.abs(value) < 1 ? 4 : 2
  }).format(value);
  const dateOnly = value => /^\d{4}-\d{2}-\d{2}/.test(String(value || "")) ? String(value).slice(0,10) : text(value);
  function link(rawURL, label) {
    try {
      const url = new URL(rawURL);
      if (!["https:", "http:"].includes(url.protocol)) return "";
      return '<a href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';
    } catch { return ""; }
  }
  function trigger(attribute, value, label, selected, className) {
    return '<button type="button" data-'+attribute+'="'+esc(value)+'" aria-pressed="'+(selected ? 'true' : 'false')+'" class="'+className+'">'+esc(label)+'</button>';
  }
  function syncDetails(data) {
    const sync = data?.sync || {};
    const status = {archive:"按原表归档",pending:"待核对",ok:"正常",success:"正常",verified:"已核验",partial:"部分来源未更新",error:"本次采集失败",failed:"本次采集失败",seed:"首批整理",seeded:"首批整理",manual:"人工整理",curated:"人工整理",warning:"部分来源需核查",unchanged:"无新增",updated:"已更新",unavailable:"暂无法获取"};
    const sourceLines = list(sync.sources).map(s => {
      if (typeof s === "string") return esc(s);
      const name = text(s.name || s.sourceName || s.label || s.source || s.id);
      const detail = text(s.message || s.note || s.detail);
      const matched = status[s.status] || text(s.status);
      return [name && (link(s.url || s.sourceUrl,name) || esc(name)),esc(matched),esc(detail)].filter(Boolean).join(" · ");
    }).filter(Boolean);
    const summary = [sync.lastAttempt && '最近检查 '+dateOnly(sync.lastAttempt),sync.lastSuccess && '最近成功 '+dateOnly(sync.lastSuccess),status[sync.status] || text(sync.status)].filter(Boolean);
    return '<details class="li-sync"><summary>来源同步记录'+(summary.length ? ' · '+esc(summary.join(" / ")) : '')+'</summary>'+
      (sync.message ? '<p>'+esc(sync.message)+'</p>' : '')+
      (sourceLines.length ? '<ul>'+sourceLines.map(s=>'<li>'+s+'</li>').join('')+'</ul>' : '')+
      (data?.asOf ? '<p>清单日期 '+esc(dateOnly(data.asOf))+'。'+esc(data.dateBasis || '各指标实际统计期见观测序列。')+'</p>' : '')+'</details>';
  }
  let policyIndexRequest;
  function loadPolicyIndex() {
    if (policyIndexRequest) return policyIndexRequest;
    const version = document.querySelector('meta[name="policy-text-version"]')?.content;
    const suffix = version ? "?v=" + encodeURIComponent(version) : "";
    const file = "./data/policy-text/index.";
    if (location.protocol === "file:") {
      policyIndexRequest = new Promise((resolve, reject) => {
        if (window.LabPolicyTexts) { resolve(window.LabPolicyTexts); return; }
        const script = document.createElement("script");
        script.src = file + "js" + suffix;
        script.onload = () => { script.remove(); resolve(window.LabPolicyTexts); };
        script.onerror = () => { script.remove(); reject(new Error("Offline policy collection unavailable")); };
        document.head.append(script);
      });
    } else {
      policyIndexRequest = fetch(file + "json" + suffix).then(response => {
        if (!response.ok) throw new Error("Policy collection unavailable");
        return response.json();
      });
    }
    policyIndexRequest = policyIndexRequest.then(data => {
      if (data?.schemaVersion !== 1 || !data.documents) throw new Error("Invalid policy collection");
      return data.documents;
    }).catch(error => { policyIndexRequest = undefined; throw error; });
    return policyIndexRequest;
  }

  // Local reader assets can only resolve inside the packaged public policy directory.
  function attachmentURL(attachment, local) {
    try {
      const original = text(local ? attachment.path : attachment.url);
      if (!original) return "";
      const url = new URL(original, location.href);
      if (local) {
        const directory = new URL("./assets/policies/", location.href);
        if (url.origin !== directory.origin || url.protocol !== directory.protocol ||
            !url.pathname.startsWith(directory.pathname) || /%2e|%2f|%5c/i.test(url.pathname)) return "";
      } else if (!/^https?:$/.test(url.protocol)) return "";
      return url.href;
    } catch { return ""; }
  }
  function markMatches(value, phrase) {
    if (!phrase) return esc(value);
    const lower = value.toLowerCase(), query = phrase.toLowerCase();
    let at = 0, start, html = "";
    while ((start = lower.indexOf(query, at)) !== -1) {
      html += esc(value.slice(at,start)) + '<mark class="li-hit">' + esc(value.slice(start,start+query.length)) + '</mark>';
      at = start + query.length;
    }
    return html + esc(value.slice(at));
  }
  function bodyText(paragraphs, query, namespace) {
    const lines = list(paragraphs).map(text).filter(Boolean);
    const chapters = [];
    const content = lines.map((line,i) => {
      const heading = line.length <= 56 && !/[。！？；]/.test(line) &&
        /^(第[〇零一二三四五六七八九十百千\d]+[编篇章节]|[一二三四五六七八九十百]+[、．])/.test(line);
      const formatted = markMatches(line,query);
      if (!heading) return '<p>'+formatted+'</p>';
      const id = namespace + "-" + i;
      chapters.push('<option value="'+id+'">'+esc(line)+'</option>');
      return '<h4 id="'+id+'" tabindex="-1">'+formatted+'</h4>';
    }).join("");
    const jump = chapters.length>1 ? '<label class="li-section-jump">章节 <select aria-label="定位正文章节"><option value="">选择章节</option>'+chapters.join("")+'</select></label>' : "";
    return jump + '<div class="li-legal-text">'+content+'</div>';
  }
  function readerAttachments(attachments) {
    return list(attachments).filter(a=>a && (attachmentURL(a,true) || attachmentURL(a,false) || list(a.paragraphs).length));
  }
  function attachmentReader(attachments, active, query) {
    const entries = readerAttachments(attachments);
    if (!entries.length) return "";
    const selectedIndex = Math.min(active,entries.length-1);
    const entry = entries[selectedIndex];
    const title = text(entry.title) || "政策附件";
    const local = attachmentURL(entry,true), source = attachmentURL(entry,false);
    const previewPath = attachmentURL({path:entry.previewPath},true);
    const format = text(entry.format).toLowerCase();
    const documents = entries.map((a,i)=>trigger("attachment",String(i),text(a.title) || "附件 "+(i+1),i===selectedIndex,"li-attach-option")).join("");
    const pdf = Boolean(previewPath) || format==="pdf" || /\.pdf(?:$|[?#])/i.test(local || source);
    const frame = previewPath || local || (source.startsWith("https:") && /\.gov\.cn$/i.test(new URL(source).hostname) ? source : "");
    const body = list(entry.paragraphs).filter(p=>typeof p==="string" && p.trim());
    const fileLink = local ? '<a target="_blank" rel="noopener noreferrer" href="'+esc(local)+'">打开附件原件 ↗</a>' : "";
    const links = [fileLink,link(source,"官方附件")].filter(Boolean).join("");
    const picture = /^(?:png|jpe?g|webp)$/.test(format) && local;
    const preview = pdf && frame ? '<iframe class="li-pdf" loading="lazy" src="'+esc(frame)+'#view=FitH" title="'+esc(title)+' PDF 原件"></iframe>' :
      picture ? '<a class="li-attachment-image" target="_blank" rel="noopener noreferrer" href="'+esc(local)+'"><img loading="lazy" src="'+esc(local)+'" alt="'+esc(title)+'"></a>' : "";
    return '<section class="li-attachments" aria-label="文件附件"><div class="li-attach-head"><h3>文件附件</h3><span>'+entries.length+' 份</span></div>'+
      '<div class="li-attach-options" role="group" aria-label="选择附件">'+documents+'</div>'+
      (body.length?'<div class="li-attachment-body">'+bodyText(body,query,"pa")+'</div>':"")+
      (body.length && preview?'<details class="li-facsimile"><summary>'+(pdf?'查看 PDF 版式原件':'查看附件原图')+'</summary>'+preview+'</details>':preview)+
      '<div class="li-file-links">'+links+'</div></section>';
  }

  function policyView(root, data, focus) {
    const items = list(data.items).filter(p=>p && p.id && p.title).sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    const categories = list(data.categories);
    const categoryLabel = id => categories.find(c=>c.id === id)?.label || id || "未分类";
    const years = [...new Set(items.map(p=>String(p.date || "").slice(0,4)).filter(y=>/^\d{4}$/.test(y)))].sort().reverse();
    let category="all", year="", search="", selected=items.find(p=>p.id===focus)?.id;
    let corpus, searchIndex=new Map(), failed=false, view=items.find(p=>p.id===selected)?.reviewStatus==="reviewed"?"research":"document", attachment=0, hitPosition=-1;
    if(!selected && categories.some(c=>c.id===focus)) category=focus;
    root.classList.add("li-policy-view");
    root.innerHTML='<div class="li-policy-controls"><div class="li-chipset" role="group" aria-label="筛选政策专题"></div>'+
      '<div class="li-policy-filters"><label class="li-search"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke-width="2"><circle cx="8" cy="8" r="5"/><path d="m12 12 5 5"/></svg><input type="search" aria-label="检索标题、文号或全文" placeholder="检索标题、文号或全文"></label>'+
      '<label class="li-year">发布年份 <select aria-label="筛选发布年份"><option value="">全部年份</option>'+years.map(y=>'<option>'+y+'</option>').join("")+'</select></label></div></div>'+
      '<div class="li-pgrid"><section class="li-list"><h2 class="li-list-title" aria-live="polite"></h2><div class="li-scroll-list"></div></section><article class="li-detail" aria-label="所选政策详情"></article></div>'+syncDetails(data);
    const chips=root.querySelector(".li-chipset"), feed=root.querySelector(".li-scroll-list"), detail=root.querySelector(".li-detail");
    const relatedResearch = {
      "vpp-814": ["#tools/security", "用典型日模型比较移峰前后的晚峰缺口"],
      "hydro-wind-solar-92": ["#energy/yn-hydro-monthly", "查看云南水电发电量的丰枯季变化"],
      "power-plan-942": ["#tools/security", "推演高温少水条件下的供需平衡"],
      "oil-gas-1055": ["#energy/cn-gas-production", "查看全国规上工业天然气产量"],
      "coal-979": ["#energy/cn-coal-production", "查看全国规上工业原煤产量"]
    };
    function researchPanel(item) {
      const reviewed=item.reviewStatus==="reviewed", related=reviewed && relatedResearch[item.id];
      const highlights=list(item.highlights).map(h=>typeof h==="string"?h:text(h?.text)).filter(Boolean);
      return '<div class="li-analysis"><h3>'+(reviewed?'政策重点 · 要点转述':'原文片段 · 自动摘取')+'</h3>'+
        (highlights.length?'<ul class="li-highlights">'+highlights.map(v=>'<li>'+highlight(v,item.category,item.keyTerms)+'</li>').join('')+'</ul>':'<p class="li-data-source">研究要点正在整理。</p>')+
        '<section class="li-impact'+(reviewed?'':' li-pending')+'"><h3>'+ (reviewed?'对供需研究的影响':'研究要点整理中')+'</h3><p>'+
        esc(reviewed ? (item.impact || "具体影响待补充。") : "这份文件的研究要点正在整理，可先阅读全文与附件。")+'</p>'+
        (related?'<a class="li-research-link" href="'+related[0]+'">'+related[1]+' →</a>':'')+'</section>'+
        (item.locator||item.noteProcess?'<div class="li-source">'+(item.locator?'<span>相关条文　'+esc(item.locator)+'</span>':'')+(item.noteProcess?'<span>'+esc(item.noteProcess)+(item.reviewedOn?' · '+esc(item.reviewedOn):'')+'</span>':'')+'</div>':'')+'</div>';
    }
    function officialPanel(item) {
      if (!corpus && !failed) return '<p class="li-document-status" role="status">正在加载官方文件…</p>';
      const doc=corpus?.[item.id];
      const paragraphs=list(doc?.paragraphs).map(text).filter(Boolean);
      const parts=attachmentReader(doc?.attachments,attachment,search.trim());
      const original=link(doc?.url || item.url,"前往官方发布页");
      if (!doc || (!paragraphs.length && !parts)) {
        return '<div class="li-document-status"><p>'+ (failed?'全文资料暂未载入。':'该文件的完整正文正在收录。')+'</p>'+
          (original || '')+(failed?' <button type="button" data-retry>重新加载</button>':'')+'</div>';
      }
      const isNotice=doc.status==="notice";
      const content=paragraphs.length?bodyText(paragraphs,search.trim(),"pd"):"";
      const noticeFirst=paragraphs.join("");
      const foldNotice=parts && (isNotice || (noticeFirst.length<1300 && /印发给你们|现予公布|随文印发|现印发/.test(noticeFirst)));
      const label=foldNotice?"发布通知与正式附件":isNotice?"发布通知":"文件正文";
      return '<div class="li-reader"><div class="li-reader-label"><span>'+label+'</span>'+
        (parts && content && !foldNotice?'<button type="button" data-goto-attachments>查看附件 ↓</button>':'')+'</div>'+
        (content?(foldNotice?'<details class="li-notice"><summary>阅读发布通知</summary>'+content+'</details>':content):'')+
        (isNotice && !parts?'<p class="li-document-status">已收录官方发布通知。配套正式文件可在官方发布页查阅。</p>':'')+
        parts+'</div>';
    }
    function selectPolicy(item, showMatch=false) {
      if(selected!==item?.id) { view=item?.reviewStatus==="reviewed" && !search.trim() ? "research" : "document"; attachment=0; }
      selected=item?.id;
      feed.querySelectorAll('[data-policy-id]').forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.policyId===selected)));
      if (!item) { detail.innerHTML='<div class="li-empty">暂无匹配政策，请调整专题、年份或关键词。</div>'; return; }
      const wanted=search.trim().toLowerCase();
      const doc=corpus?.[item.id];
      if (showMatch && wanted && !list(doc?.paragraphs).some(p=>text(p).toLowerCase().includes(wanted))) {
        const match=readerAttachments(doc?.attachments).findIndex(a=>[a.title,...list(a.paragraphs)].some(p=>text(p).toLowerCase().includes(wanted)));
        if (match!==-1) attachment=match;
      }
      const official=link(item.url,"官方发布页");
      detail.innerHTML='<div class="li-date">'+esc(categoryLabel(item.category))+'</div><h2>'+esc(item.title)+'</h2>'+
        '<div class="li-meta">'+[list(item.issuers).length>3 ? list(item.issuers).join('、') : item.issuer,item.number,item.date && (item.dateType || "公开日期")+' '+item.date,item.issuedDate && item.issuedDate!==item.date && '成文日期 '+item.issuedDate].filter(Boolean).map(v=>'<span>'+esc(v)+'</span>').join('')+'</div>'+
        '<div class="li-modebar"><div class="li-modes" role="group" aria-label="政策阅读内容">'+
        trigger("reading","research","研究要点",view==="research","li-mode")+trigger("reading","document","全文与附件",view==="document","li-mode")+
        '</div>'+official+'</div><div class="li-document-panel">'+(view==="document"?officialPanel(item):researchPanel(item))+'</div>';
      hitPosition=-1;
      const hits=detail.querySelectorAll(".li-legal-text .li-hit").length;
      if (hits) detail.querySelector(".li-document-panel").insertAdjacentHTML("afterbegin",
        '<div class="li-match-bar"><span aria-live="polite">本文 '+hits+' 处匹配</span><div><button type="button" data-hit="-1" aria-label="上一处匹配">上一处</button><button type="button" data-hit="1" aria-label="下一处匹配">下一处</button></div></div>');
    }
    function filter() {
      const wanted=search.trim().toLowerCase();
      const visible=items.filter(p=>(category==="all" || p.category===category) && (!year || String(p.date).startsWith(year)) &&
        (!wanted || [p.title,p.number,p.issuer,...list(p.highlights),p.impact,categoryLabel(p.category)].filter(Boolean).join(" ").toLowerCase().includes(wanted) ||
          searchIndex.get(p.id)?.includes(wanted)));
      root.querySelector(".li-list-title").textContent="政策目录 · "+visible.length+" 份";
      feed.innerHTML=visible.map(p=>'<button type="button" class="li-record" data-policy-id="'+esc(p.id)+'"><small>'+esc(p.date || "日期待核")+' · '+esc(categoryLabel(p.category))+'</small><span>'+markMatches(p.title,search.trim())+'</span></button>').join('');
      selectPolicy(visible.find(p=>p.id===selected) || visible[0],true);
    }
    function load() {
      failed=false;
      loadPolicyIndex().then(collection=>{
        if (!root.isConnected) return;
        corpus=collection;
        for (const [id,doc] of Object.entries(collection)) {
          const all=list(doc.paragraphs).concat(...list(doc.attachments).map(a=>[a.title,...list(a.paragraphs)]));
          searchIndex.set(id,all.filter(v=>typeof v==="string").join("\n").toLowerCase());
        }
        filter();
      }).catch(()=>{ if (root.isConnected) { failed=true; filter(); } });
    }
    chips.innerHTML=[{id:"all",label:"全部专题"},...categories].map(c=>trigger("category",c.id,c.label,c.id===category,"li-chip")).join('');
    chips.addEventListener("click",e=>{
      const b=e.target.closest("button[data-category]");if(!b)return;
      category=b.dataset.category; chips.querySelectorAll("button").forEach(c=>c.setAttribute("aria-pressed",String(c===b))); filter();
    });
    feed.addEventListener("click",e=>{
      const b=e.target.closest("[data-policy-id]");if(!b)return;
      selectPolicy(items.find(p=>p.id===b.dataset.policyId),true);
      const target="#policy/"+encodeURIComponent(selected);
      if (location.hash!==target) history.replaceState(history.state,"",target);
      if (matchMedia("(max-width:650px)").matches) detail.scrollIntoView({block:"start"});
    });
    detail.addEventListener("click",e=>{
      const b=e.target.closest("button");if(!b)return;
      if(b.hasAttribute("data-retry")) { load(); }
      else if(b.dataset.hit) {
        const hits=detail.querySelectorAll(".li-legal-text .li-hit");
        const delta=Number(b.dataset.hit);
        if (hitPosition>=0) hits[hitPosition].classList.remove("li-current-hit");
        hitPosition=hitPosition<0?(delta>0?0:hits.length-1):(hitPosition+delta+hits.length)%hits.length;
        const hit=hits[hitPosition];
        const folded=hit.closest("details");
        if(folded) folded.open=true;
        hit.classList.add("li-current-hit"); hit.scrollIntoView({block:"center"});
        detail.querySelector(".li-match-bar span").textContent="第 "+(hitPosition+1)+" / "+hits.length+" 处";
      }
      else if(b.hasAttribute("data-goto-attachments")) { detail.querySelector(".li-attachments")?.scrollIntoView({block:"start"}); }
      else if(b.dataset.reading || b.dataset.attachment!==undefined) {
        if (b.dataset.reading) view=b.dataset.reading;
        else attachment=Number(b.dataset.attachment);
        selectPolicy(items.find(p=>p.id===selected));
        const selector=b.dataset.reading?'[data-reading="'+view+'"]':'[data-attachment="'+attachment+'"]';
        detail.querySelector(selector)?.focus({preventScroll:true});
      }
    });
    detail.addEventListener("change",e=>{
      if(!e.target.closest(".li-section-jump") || !e.target.value) return;
      const heading=document.getElementById(e.target.value);
      if(heading) { heading.scrollIntoView({block:"start"}); heading.focus({preventScroll:true}); }
    });
    root.querySelector(".li-year select").addEventListener("change",e=>{year=e.target.value;filter();});
    root.querySelector(".li-search input").addEventListener("input",e=>{search=e.target.value;filter();});
    filter(); load();
  }


  function parsePeriod(label) {
    if (!/^\d{4}(-\d{2}(-\d{2})?)?$/.test(label)) return NaN;
    const [year,month="01",day="01"] = label.split("-");
    const stamp=Date.UTC(Number(year),Number(month)-1,Number(day));
    const normalized=new Date(stamp).toISOString().slice(0,10);
    return normalized.startsWith(label) ? stamp : NaN;
  }
  function observations(series) {
    const values=new Map();
    for (const point of list(series.points)) {
      if (!point || typeof point.value!=="number" || !Number.isFinite(point.value)) continue;
      const stamp=parsePeriod(String(point.period));
      if (Number.isFinite(stamp)) values.set(stamp,{...point,stamp});
    }
    return [...values.values()].sort((a,b)=>a.stamp-b.stamp);
  }
  function deltaCaption(points,unit) {
    if(points.length<2) return "仅有一期观测";
    const a=points[points.length-2], b=points[points.length-1], delta=b.value-a.value;
    return '较 '+a.period+' '+(delta>0?'增加 '+number(delta):delta<0?'减少 '+number(-delta):'持平')+(delta===0?'':' '+unit);
  }
  function segments(points,isGap) {
    const all=[];
    for(let i=0;i<points.length;i++){
      if(i===0 || isGap(points[i-1],points[i])) all.push([]);
      all[all.length-1].push(points[i]);
    }
    return all;
  }
  function niceTicks(min, max, count=4) {
    if (min===max) { const pad=Math.abs(max)*.1 || 1; min-=pad; max+=pad; }
    const raw=(max-min)/count, power=Math.pow(10,Math.floor(Math.log10(raw)));
    const step=[1,2,2.5,5,10].map(m=>m*power).find(v=>v>=raw) || raw;
    const ticks=[];
    for (let v=Math.floor(min/step)*step; ticks.length<12; v+=step) { ticks.push(Number(v.toFixed(10))); if (v>=max-1e-9) break; }
    return ticks;
  }
  function chart(panel, series, points) {
    const svgHost=panel.querySelector(".li-trend");
    const slider=panel.querySelector("input[type=range]"),output=panel.querySelector("output");
    if(!points.length) return;
    const width=660,height=218,left=65,right=21,top=20,bottom=30;
    const ymax=points.reduce((a,b)=>Math.max(a,b.value),-Infinity);
    const ymin=points.reduce((a,b)=>Math.min(a,b.value),Infinity);
    const ticks=niceTicks(ymin===0 && ymax>=0 ? 0 : ymin, ymax);
    const low=ticks[0], high=ticks[ticks.length-1];
    const timeStart=points[0].stamp, timeSpan=points[points.length-1].stamp-timeStart;
    const x=p=>timeSpan ? left+(width-left-right)*(p.stamp-timeStart)/timeSpan : (width+left-right)/2;
    const y=p=>top+(height-top-bottom)*(high-p.value)/(high-low);
    const xEnd=width-right, yEnd=height-bottom, unit=series.unit || "";
    // A gap is left visible when one or more regular reporting intervals are absent.
    const maxGapDays={"年度":370,"月度":33,"周度":10,"旬度":14,"日度":5};
    const threshold=maxGapDays[series.frequency] || Infinity;
    const chunks=segments(points,(a,b)=>(b.stamp-a.stamp)/86400000>threshold);
    let grid="";
    for(const value of ticks){
      const yy=top+(yEnd-top)*(high-value)/(high-low);
      grid+='<path d="M'+left+' '+yy+'H'+xEnd+'" stroke="#c9d8d2" stroke-dasharray="3 5"/><text x="'+(left-8)+'" y="'+(yy+4)+'" text-anchor="end" font-size="12">'+esc(number(value))+'</text>';
    }
    const nTicks=Math.min(points.length,4);
    for(let i=0;i<nTicks;i++){
      const p=points[Math.round((points.length-1)*(nTicks===1?0:i/(nTicks-1)))];
      const anchor=i===0?'start':i===nTicks-1?'end':'middle';
      grid+='<text x="'+x(p)+'" y="'+(height-7)+'" text-anchor="'+anchor+'" font-size="12">'+esc(p.period)+'</text>';
    }
    const curve=chunks.map(part=>{
      if(part.length===1) return '<circle cx="'+x(part[0])+'" cy="'+y(part[0])+'" r="3" fill="#0b7d70"/>';
      const path=part.map((p,i)=>(i?'L':'M')+x(p).toFixed(2)+' '+y(p).toFixed(2)).join(' ');
      const area=path+' L'+x(part[part.length-1]).toFixed(2)+' '+yEnd+' L'+x(part[0]).toFixed(2)+' '+yEnd+' Z';
      return '<path d="'+area+'" fill="#0b7d70" opacity=".08"/><path d="'+path+'" fill="none" stroke="#0b7d70" stroke-width="2.4" stroke-linejoin="round"/>';
    }).join('');
    svgHost.innerHTML='<svg class="li-chart" role="img" viewBox="0 0 '+width+' '+height+'" aria-label="'+esc(series.name)+'趋势图"><title>'+esc(series.name)+'，单位'+esc(unit)+'。可使用日期滑块查看各期观测。</title>'+grid+curve+
      '<line class="li-cross" y1="'+top+'" y2="'+yEnd+'" stroke="#c27716" stroke-dasharray="3 3"/><circle class="li-dot" r="4" fill="#c27716" stroke="#fff" stroke-width="2"/></svg>';
    const cross=svgHost.querySelector(".li-cross"),dot=svgHost.querySelector(".li-dot");
    function move(index) {
      const p=points[index],xx=x(p);
      cross.setAttribute("x1",xx);cross.setAttribute("x2",xx);
      dot.setAttribute("cx",xx);dot.setAttribute("cy",y(p));
      output.textContent=p.period+" · "+number(p.value)+" "+unit;
      slider.setAttribute("aria-valuetext",output.textContent);
    }
    slider.addEventListener("input",()=>move(Number(slider.value)));
    svgHost.addEventListener("click",e=>{
      const svg=svgHost.querySelector("svg"), matrix=svg.getScreenCTM();if(!matrix)return;
      const coordinate=svg.createSVGPoint(); coordinate.x=e.clientX;coordinate.y=e.clientY;
      const px=coordinate.matrixTransform(matrix.inverse()).x;
      let nearest=0;
      points.forEach((p,i)=>{if(Math.abs(x(p)-px)<Math.abs(x(points[nearest])-px))nearest=i;});
      slider.value=String(nearest);move(nearest);
    });
    move(points.length-1);
  }

  function energyView(root, energy, provincial, focus) {
    const series=[...list(energy.series),...list(provincial.series)].filter(s=>s?.id && s.name);
    const coverage=[...list(energy.coverage),...list(provincial.coverage)];
    const target=series.find(s=>s.id===focus);
    let scope=target?.scope || "global", kind=target?.kind || "price";
    let region=target?.scope==="province" ? target.region : "广东", currentId=target?.id;
    root.innerHTML='<nav class="li-tabs" aria-label="能源市场范围"></nav><div class="li-energy-tools"><div class="li-chipset" role="group" aria-label="指标类型"></div><div class="li-region"></div></div>'+
      '<div class="li-egrid"><section class="li-series-list"><h2 aria-live="polite"></h2><div class="li-scroll-list"></div></section><section class="li-chart-panel" aria-label="指标详情"></section></div><div class="li-sync-wrap"></div>';
    const tabs=root.querySelector(".li-tabs"), kinds=root.querySelector(".li-chipset"),picker=root.querySelector(".li-region");
    const feed=root.querySelector(".li-scroll-list"), panel=root.querySelector(".li-chart-panel"),sync=root.querySelector(".li-sync-wrap");
    tabs.innerHTML=[["global","全球"],["china","中国"],["province","南方五省区"]].map(([id,title])=>trigger("scope",id,title,id===scope,"li-tab")).join('');
    kinds.innerHTML=[["price","价格"],["supply","供给"]].map(([id,title])=>trigger("kind",id,title,id===kind,"li-chip")).join('');
    function coverageNotes() {
      const wanted = scope==="province" ? region : scope==="china" ? "中国" : "全球";
      const notes=coverage.filter(c=>c && (!c.kind || c.kind===kind) && (!c.region || c.region===wanted) && (!c.scope || c.scope===scope)).map(c=>text(c.note)).filter(Boolean);
      return [...new Set(notes)];
    }
    function renderPanel(s) {
      currentId=s?.id;
      feed.querySelectorAll("[data-series]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.series===currentId)));
      if(!s) {
        const notes=coverageNotes();
        const location=scope==="province"?region:scope==="china"?"中国":"全球";
        panel.innerHTML='<div class="li-date">'+esc(location)+' · '+(kind==="price"?"价格":"供给")+'</div><h2>当前暂无已核验序列</h2><div class="li-empty">'+
          esc(notes.join(" ") || (location+"的"+(kind==="price"?"本地一次能源市场价格":"供给数据")+"尚未收录。"))+'</div>';
        return;
      }
      const points=observations(s), last=points.at(-1), first=points[0], unit=text(s.unit);
      if(!last) {panel.innerHTML='<h2>'+esc(s.name)+'</h2><div class="li-empty">该指标暂无可展示的有效观测。</div>';return;}
      const source=link(s.sourceUrl, s.sourceName || "查看原始来源");
      const sourceFor = p => (p.url && p.url!==s.sourceUrl ? link(p.url, "本期来源") : "");
      // Source-specific wording is carried with the series; a regulated price is never relabeled as a market quote.
      panel.innerHTML='<div class="li-date">'+[s.region,s.commodity,s.frequency].filter(Boolean).map(esc).join(" · ")+'</div><h2>'+esc(s.name)+'</h2>'+
        '<div class="li-statrow"><div><strong class="li-statnum">'+number(last.value)+'</strong><span class="li-unit">'+esc(unit)+'</span></div><span class="li-delta">'+esc(deltaCaption(points,unit))+'</span></div>'+
        '<div class="li-meta"><span>最新统计期 '+esc(last.period)+'</span><span>'+points.length+' 期观测</span></div><div class="li-trend"></div>'+
        '<label class="li-cursor"><span>查看各期</span><input type="range" min="0" max="'+(points.length-1)+'" value="'+(points.length-1)+'" step="1" aria-label="查看各期观测"'+(points.length===1?' disabled':'')+'><output></output></label>'+
        '<div class="li-data-source"><p><strong>指标口径</strong>　'+esc(s.basis || "详见原始来源。")+'</p><p><strong>来源</strong>　'+(source || esc(s.sourceName || "来源待补充"))+'　'+sourceFor(last)+'</p><p><strong>统计范围</strong>　'+esc(first.period)+' 至 '+esc(last.period)+(s.updatedAt?'　序列维护日期 '+esc(dateOnly(s.updatedAt)):'')+'</p></div>'+
        coverageNotes().map(note=>'<p class="li-limits">'+esc(note)+'</p>').join('')+
        '<details class="li-history"><summary>查看逐期数据与出处（'+points.length+'期）</summary><div class="li-tablewrap" tabindex="0" role="region" aria-label="历史观测值"><table><thead><tr><th scope="col">统计期</th><th scope="col">观测值（'+esc(unit)+'）</th><th scope="col">来源</th></tr></thead><tbody>'+
        [...points].reverse().map(p=>'<tr><th scope="row">'+esc(p.period)+'</th><td>'+number(p.value)+'</td><td>'+ (link(p.url || s.sourceUrl,"原表") || '见序列说明')+'</td></tr>').join('')+
        '</tbody></table></div></details>';
      chart(panel,s,points);
    }
    function refresh() {
      tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.scope===scope)));
      kinds.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.kind===kind)));
      picker.innerHTML=scope==="province"?'<label class="li-field">省区 <select aria-label="选择省区">'+provinces.map(name=>'<option'+(name===region?' selected':'')+'>'+esc(name)+'</option>').join('')+'</select></label>':'';
      const visible=series.filter(s=>s.scope===scope && s.kind===kind && (scope!=="province" || s.region===region));
      root.querySelector(".li-series-list h2").textContent="指标目录 · "+visible.length+" 组";
      feed.innerHTML=visible.map(s=>'<button type="button" class="li-series-btn" data-series="'+esc(s.id)+'"><small>'+[s.commodity,s.frequency].filter(Boolean).map(esc).join(" · ")+'</small><span>'+esc(s.name)+'</span></button>').join('');
      sync.innerHTML=syncDetails(scope==="province"?provincial:energy);
      renderPanel(visible.find(s=>s.id===currentId) || visible[0]);
    }
    tabs.addEventListener("click",e=>{const b=e.target.closest("[data-scope]");if(b){scope=b.dataset.scope;refresh();}});
    kinds.addEventListener("click",e=>{const b=e.target.closest("[data-kind]");if(b){kind=b.dataset.kind;refresh();}});
    picker.addEventListener("change",e=>{if(e.target.tagName==="SELECT"){region=e.target.value;refresh();picker.querySelector("select")?.focus();}});
    feed.addEventListener("click",e=>{const b=e.target.closest("[data-series]");if(b)renderPanel(series.find(s=>s.id===b.dataset.series));});
    refresh();
  }
  window.LabIntel = {render(container,view,focus) {
    const datasets=window.LabIntelData || {};
    const root=document.createElement("section");root.className="li-view";container.replaceChildren(root);
    if(view==="policy") policyView(root,datasets.policies || {},focus);
    else energyView(root,datasets.energy || {},datasets.provinces || {},focus);
  }};
})();
