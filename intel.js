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
  function link(rawURL, label, className="") {
    try {
      const url = new URL(rawURL);
      if (!["https:", "http:"].includes(url.protocol)) return "";
      const cls = className ? ' class="'+esc(className)+'"' : "";
      return '<a'+cls+' href="'+esc(url.href)+'" target="_blank" rel="noopener noreferrer">'+esc(label)+' ↗</a>';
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

  const DOC_NUM_LINE = /^(?:(?:国办发|国办函|发改[\u4e00-\u9fff]{1,6}|国能[\u4e00-\u9fff]{1,6})〔20\d{2}〕\d+号|(?:中华人民共和国)?[\u4e00-\u9fff]*令\s*第?\d+号|第\d+号)$/;
  const ADOPT_LINE = /^[（(]\d{4}年\d{1,2}月\d{1,2}日.+?(?:通过|公布|修订)[）)]$/;
  const SIGN_DATE_LINE = /^20\d{2}年\d{1,2}月\d{1,2}日$|^(?:199\d|200\d)年\d{1,2}月\d{1,2}日$/;
  const SIGN_AGENCY_LINE = /^(?:国务院(?:办公厅)?|国家发展和改革委员会|国家发展改革委(?:办公厅)?|国家能源局(?:综合司)?|工业和信息化部(?:办公厅)?|财政部|生态环境部|住房(?:和)?城乡建设部|交通运输部|商务部|国家数据局|国家统计局|市场监管总局|国务院国资委|应急管理部|国家矿山安监局|自然资源部|水利部|农业农村部|国家乡村振兴局|(?:主任|局长|总理)[：:][\u4e00-\u9fff]{2,6})(?:[\s　]+(?:国家发展改革委(?:办公厅)?|国家能源局(?:综合司)?|工业和信息化部(?:办公厅)?|财政部|生态环境部|住房(?:和)?城乡建设部|交通运输部|商务部|国家数据局|国家统计局|市场监管总局|国务院国资委))*$/;

  function renderStructuredTable(rawBlock, query) {
    const rows = rawBlock.replace(/^【表格】\n?/, "").split("\n").map(r => r.split("\t"));
    if (!rows.length) return "";
    const head = rows[0];
    const body = rows.slice(1);
    return '<div class="li-doc-tablewrap" tabindex="0" role="region" aria-label="公文附表"><table class="li-doc-table"><thead><tr>' +
      head.map(c => '<th scope="col">' + markMatches(c, query) + '</th>').join("") +
      '</tr></thead>' +
      (body.length ? '<tbody>' + body.map(r => '<tr>' + head.map((_, idx) => '<td>' + markMatches(r[idx] || "", query) + '</td>').join("") + '</tr>').join("") + '</tbody>' : '') +
      '</table></div>';
  }

  function formatClauseLead(line, query) {
    // Highlight statutory article prefix ("第一条 ") or numbered clause lead ("（一）推动虚拟电厂调节能力分级。")
    const artMatch = line.match(/^(第[〇零一二三四五六七八九十百千\d]+条)(\s+)(.+)$/);
    if (artMatch) {
      return '<strong class="li-clause-lead">' + markMatches(artMatch[1], query) + '</strong> ' + markMatches(artMatch[3], query);
    }
    const subMatch = line.match(/^([（(][一二三四五六七八九十百\d]+[）)])([^。；：]{2,26}[。：])(.+)$/);
    if (subMatch) {
      return '<strong class="li-clause-lead">' + markMatches(subMatch[1] + subMatch[2], query) + '</strong>' + markMatches(subMatch[3], query);
    }
    const numLead = line.match(/^([（(][一二三四五六七八九十百\d]+[）)]|\d{1,2}[.．、])(.+)$/);
    if (numLead) {
      return '<strong class="li-clause-lead">' + markMatches(numLead[1], query) + '</strong>' + markMatches(numLead[2], query);
    }
    return markMatches(line, query);
  }

  function bodyText(paragraphs, query, namespace) {
    const lines = list(paragraphs).map(p => String(p ?? "").startsWith("【表格】\n") ? String(p) : text(p)).filter(Boolean);
    if (!lines.length) return "";
    const chapters = [];
    // Identify trailing signature block indices (agency lines immediately preceding closing date)
    const signIndices = new Set();
    for (let k = lines.length - 1; k >= Math.max(0, lines.length - 8); k--) {
      if (SIGN_DATE_LINE.test(lines[k]) || SIGN_AGENCY_LINE.test(lines[k])) {
        signIndices.add(k);
      } else if (signIndices.size > 0) {
        break;
      }
    }

    const content = lines.map((line, i) => {
      if (line.startsWith("【表格】\n")) {
        return renderStructuredTable(line, query);
      }
      // Top centered title / issuing header
      if (i <= 2 && !signIndices.has(i) && line.length <= 54 && !/[。！？；]$/.test(line) && !line.endsWith("：")) {
        if (DOC_NUM_LINE.test(line)) {
          return '<p class="li-doc-num li-doc-rule">' + markMatches(line, query) + '</p>';
        }
        if (ADOPT_LINE.test(line)) {
          return '<p class="li-doc-num">' + markMatches(line, query) + '</p>';
        }
        if (i === 0 || (i === 1 && !DOC_NUM_LINE.test(lines[0]) && lines[0].length <= 30 && !/^(?:第[一二三]|一、|目录)/.test(line))) {
          const isIssuerBanner = i === 0 && lines[1] && /(?:通知|意见|办法|规定|规划|方案|规则|指引|复函|决定|条例|法)$/.test(lines[1]) && !/(?:通知|意见|办法|规定|规划|方案|规则|指引|复函|决定|条例|法)$/.test(line);
          return '<div class="' + (isIssuerBanner ? 'li-doc-issuer' : 'li-doc-title') + '">' + markMatches(line, query) + '</div>';
        }
      }
      if (i <= 4 && DOC_NUM_LINE.test(line)) {
        return '<p class="li-doc-num li-doc-rule">' + markMatches(line, query) + '</p>';
      }
      if (i <= 3 && ADOPT_LINE.test(line)) {
        return '<p class="li-doc-num">' + markMatches(line, query) + '</p>';
      }
      // Salutation (主送机关)
      if (i <= 5 && line.endsWith("：") && !/[。！？]/.test(line) && line.length >= 8 &&
          /(?:人民政府|发展改革委|能源局|派出机构|公司|各部委|直属机构|工业和信息化|生态环境|有关企业)/.test(line)) {
        return '<p class="li-doc-salutation">' + markMatches(line, query) + '</p>';
      }
      // Signature block at tail
      if (signIndices.has(i)) {
        return '<p class="li-doc-sign">' + markMatches(line, query) + '</p>';
      }
      // Major chapter / section heading
      const majorHeading = line.length <= 56 && !/[。！？；]/.test(line) &&
        /^(?:目\s*录|第[〇零一二三四五六七八九十百千\d]+[编篇章节](?:[\s　]|$)|[一二三四五六七八九十百]+[、．])/.test(line);
      if (majorHeading) {
        const id = namespace + "-" + i;
        chapters.push('<option value="' + id + '">' + esc(line) + '</option>');
        return '<h4 id="' + id + '" tabindex="-1">' + markMatches(line, query) + '</h4>';
      }
      // Callout box title (专栏1 ...) or standalone sub-heading （一）...
      const subHeading = line.length <= 48 && !/[。！？；]/.test(line) &&
        /^(?:专栏\s*\d+|附[件表录]\s*[一二三四五六七八九十\d]*(?:[\s　:：]|$)|[（(][一二三四五六七八九十百]+[）)])/.test(line);
      if (subHeading) {
        const id = namespace + "-" + i;
        const isCallout = /^专栏/.test(line);
        if (isCallout || chapters.length < 40) {
          chapters.push('<option value="' + id + '">　' + esc(line) + '</option>');
        }
        return '<h5 id="' + id + '" tabindex="-1" class="' + (isCallout ? 'li-callout-head' : 'li-subhead') + '">' + markMatches(line, query) + '</h5>';
      }
      // Bullet item
      if (/^[▪•●◆■]\s*/.test(line)) {
        return '<p class="li-doc-bullet">' + markMatches(line, query) + '</p>';
      }
      return '<p class="li-doc-p">' + formatClauseLead(line, query) + '</p>';
    }).join("");

    const jump = chapters.length > 1
      ? '<label class="li-section-jump"><span>章节快速定位</span><select aria-label="定位正文章节"><option value="">跳转至章节 / 专栏（共 ' + chapters.length + ' 节）</option>' + chapters.join("") + '</select></label>'
      : "";
    return jump + '<div class="li-legal-text">' + content + '</div>';
  }

  function readerAttachments(attachments) {
    const raw = list(attachments).filter(a => a && (attachmentURL(a, true) || attachmentURL(a, false) || list(a.paragraphs).length));
    if (raw.length <= 1) return raw;
    // Map alternateFor replacements (e.g. clean DOCX replacing legacy WPS)
    const altByTarget = new Map();
    for (const a of raw) {
      if (a.alternateFor && list(a.paragraphs).length) {
        altByTarget.set(a.alternateFor, a);
      }
    }
    const hasRichNonOfd = raw.some(a => text(a.format).toLowerCase() !== "ofd" && (list(a.paragraphs).length || attachmentURL(a, true)));
    const extraLinks = [];
    const filtered = [];
    for (const a of raw) {
      const fmt = text(a.format).toLowerCase();
      if (fmt === "ofd" && hasRichNonOfd && !list(a.paragraphs).length && !attachmentURL(a, true)) {
        if (a.url) extraLinks.push({url: a.url, label: "官方 OFD 版式原件"});
        continue;
      }
      if (altByTarget.has(a.url)) {
        const better = altByTarget.get(a.url);
        if (list(better.paragraphs).length >= list(a.paragraphs).length) {
          if (a.url) extraLinks.push({url: a.url, label: "官方 " + fmt.toUpperCase() + " 原件"});
          continue;
        }
      }
      filtered.push(a);
    }
    if (filtered.length && extraLinks.length) {
      filtered[0] = {...filtered[0], _extraOfficialLinks: [...list(filtered[0]._extraOfficialLinks), ...extraLinks]};
    }
    return filtered.length ? filtered : raw;
  }

  function attachmentReader(attachments, active, query) {
    const entries = readerAttachments(attachments);
    if (!entries.length) return "";
    const selectedIndex = Math.min(active, entries.length - 1);
    const entry = entries[selectedIndex];
    const title = text(entry.title).replace(/\.(pdf|docx?|wps|ofd)$/i, "") || "政策附件";
    const local = attachmentURL(entry, true), source = attachmentURL(entry, false);
    const previewPath = attachmentURL({path: entry.previewPath}, true);
    const format = text(entry.format).toLowerCase();
    const documents = entries.length > 1
      ? '<div class="li-attach-options" role="group" aria-label="选择附件">' +
        entries.map((a, i) => trigger("attachment", String(i), text(a.title) || "附件 " + (i + 1), i === selectedIndex, "li-attach-option")).join("") +
        '</div>'
      : "";
    const pdf = Boolean(previewPath) || format === "pdf" || /\.pdf(?:$|[?#])/i.test(local || source);
    const frame = previewPath || local || (source.startsWith("https:") && /\.gov\.cn$/i.test(new URL(source).hostname) ? source : "");
    const body = list(entry.paragraphs).filter(p => typeof p === "string" && p.trim());
    const fileLink = local ? '<a target="_blank" rel="noopener noreferrer" href="' + esc(local) + '">下载本地缓存原件（' + esc(format.toUpperCase() || "FILE") + '） ↗</a>' : "";
    const extraLinks = list(entry._extraOfficialLinks).map(x => link(x.url, x.label));
    const links = [fileLink, link(source, "官方附件源地址"), ...extraLinks].filter(Boolean).join("");
    const picture = /^(?:png|jpe?g|webp)$/.test(format) && local;
    const preview = pdf && frame ? '<iframe class="li-pdf" loading="lazy" src="' + esc(frame) + '#view=FitH" title="' + esc(title) + ' PDF 原件"></iframe>' :
      picture ? '<a class="li-attachment-image" target="_blank" rel="noopener noreferrer" href="' + esc(local) + '"><img loading="lazy" src="' + esc(local) + '" alt="' + esc(title) + '"></a>' : "";
    return '<section class="li-attachments" aria-label="正式文件正文与附件"><div class="li-attach-head"><h3>' + esc(entries.length > 1 ? "政策正式文本与附件" : title) + '</h3><span>' + (entries.length > 1 ? entries.length + " 份文件" : (format ? format.toUpperCase() + " 正式文本" : "正式文本")) + '</span></div>' +
      documents +
      (body.length ? '<div class="li-attachment-body">' + bodyText(body, query, "pa") + '</div>' : "") +
      (body.length && preview ? '<details class="li-facsimile"><summary>' + (pdf ? '展开核对 PDF 原始红头版式文件' : '查看附件原图') + '</summary>' + preview + '</details>' : preview) +
      '<div class="li-file-links">' + links + '</div></section>';
  }

  const ORG_TYPES = [
    ["国家级规划院与智库", "li-badge-thinktank", "规划院与智库"],
    ["高校与科研院所", "li-badge-univ", "高校与科研院所"],
    ["电网与交易机构", "li-badge-grid", "电网与交易机构"],
    ["发电与能源企业", "li-badge-enterprise", "发电与能源企业"],
    ["行业协会与监管机构", "li-badge-assoc", "行业协会与监管机构"]
  ];
  const ORG_TYPE_MAP = Object.fromEntries(ORG_TYPES.map(([k, cls, short]) => [k, {cls, short}]));

  function classifyExpertOrg(ex) {
    const explicit = text(ex?.orgType);
    if (ORG_TYPE_MAP[explicit]) return explicit;
    const probe = [ex?.org, ex?.speaker, ex?.author, ex?.role].map(text).join(" ");
    if (/大学|学院|高校|中国科学院|中国工程院|社科院|社会科学院|法学/.test(probe)) return "高校与科研院所";
    if (/国家电网|南方电网|内蒙古电力|蒙西电网|电力交易中心|调度控制中心|电网有限公司|供电/.test(probe) && !/研究院|经研院|能源院/.test(probe)) return "电网与交易机构";
    if (/规划设计总院|电规总院|水电总院|能源研究所|研究院|经研院|能源院|研究中心|宏观经济|发展研究中心|智库/.test(probe)) return "国家级规划院与智库";
    if (/联合会|中电联|协会|联盟|促进会|专委会|监管办|监管局|负荷管理中心/.test(probe)) return "行业协会与监管机构";
    if (/国家能源集团|国家能源投资|华能|华电|大唐|国家电投|三峡|中核|中广核|国家管网|中国石油|中石油|中国石化|中石化|中国海油|中海油|协鑫|集团|公司|企业/.test(probe)) return "发电与能源企业";
    return "国家级规划院与智库";
  }

  function renderInterpretationsSection(item, standalone, activeFilter = "all") {
    const interps = item.interpretations || {};
    const officials = list(interps.official);
    const experts = list(interps.expert).map(ex => ({...ex, _orgType: classifyExpertOrg(ex)}));
    if (!officials.length && !experts.length) {
      return standalone ? '<div class="li-empty">该政策的官方解读与权威解读正在补充核校。</div>' : '';
    }
    const countsByType = {};
    for (const ex of experts) countsByType[ex._orgType] = (countsByType[ex._orgType] || 0) + 1;
    const validFilter = activeFilter === "official"
      ? (officials.length ? "official" : "all")
      : (ORG_TYPE_MAP[activeFilter] && countsByType[activeFilter] ? activeFilter : "all");

    const filterButtons = [
      trigger("interp-filter", "all", "全部（" + (officials.length + experts.length) + "）", validFilter === "all", "li-chip li-interp-chip"),
      officials.length ? trigger("interp-filter", "official", "官方解读（" + officials.length + "）", validFilter === "official", "li-chip li-interp-chip") : "",
      ...ORG_TYPES.map(([key, , short]) => countsByType[key]
        ? trigger("interp-filter", key, short + "（" + countsByType[key] + "）", validFilter === key, "li-chip li-interp-chip")
        : "")
    ].filter(Boolean).join("");

    const showOfficial = validFilter === "all" || validFilter === "official";
    const visibleExperts = validFilter === "official" ? [] : (validFilter === "all" ? experts : experts.filter(ex => ex._orgType === validFilter));

    const offCards = showOfficial ? officials.map(o => {
      const kind = text(o.kind || o.type) || "官方政策解读";
      const src = text(o.source) || item.issuer || "发文机关";
      const linkText = kind.includes("答记者问") ? "阅读官方答记者问原文" : kind.includes("一图") ? "查看官方一图读懂原文" : kind.includes("发布会") ? "查看新闻发布会实录" : "阅读官方政策解读原文";
      return '<article class="li-interp-card li-interp-official">' +
        '<div class="li-interp-top"><span class="li-interp-badge">' + esc(kind) + '</span><span class="li-interp-org">' + esc(src) + '</span>' + (o.date ? '<time>' + esc(o.date) + '</time>' : '') + '</div>' +
        '<h4>' + esc(o.title) + '</h4>' +
        '<p>' + esc(o.summary) + '</p>' +
        (o.url ? '<div class="li-interp-foot">' + link(o.url, linkText + (src ? "（" + src.split(/[\/、]/)[0].trim() + "）" : ""), "li-interp-link") + '</div>' : '') +
      '</article>';
    }).join("") : "";

    const expCards = visibleExperts.map(ex => {
      const meta = ORG_TYPE_MAP[ex._orgType] || {cls: "li-badge-expert", short: "权威解读"};
      const org = text(ex.org);
      const author = text(ex.author);
      const speaker = text(ex.speaker);
      const role = text(ex.role);
      const primaryOrg = org || speaker || "受邀权威机构";
      let personText = author || (org && speaker && speaker !== org ? speaker.replace(org, "").replace(/^[·\s—-]+/, "") : "") || role;
      if (personText === primaryOrg) personText = "";
      const platform = text(ex.source);
      const rightMeta = [platform && ('来源：' + platform), ex.date].filter(Boolean).join(" · ");
      return '<article class="li-interp-card li-interp-expert">' +
        '<div class="li-interp-top">' +
          '<span class="li-interp-badge ' + meta.cls + '">' + esc(meta.short) + '</span>' +
          '<strong class="li-interp-speaker">' + esc(primaryOrg) + '</strong>' +
          (personText ? '<span class="li-interp-role">' + esc(personText) + '</span>' : '') +
          (rightMeta ? '<time>' + esc(rightMeta) + '</time>' : '') +
        '</div>' +
        '<h4>' + esc(ex.title) + '</h4>' +
        '<p>' + esc(ex.summary) + '</p>' +
        (ex.url ? '<div class="li-interp-foot">' + link(ex.url, "阅读专家解读原文" + (platform ? "（" + platform + "）" : ""), "li-interp-link") + '</div>' : '') +
      '</article>';
    }).join("");

    const summaryBar = '<div class="li-interp-summary">' +
      '<div class="li-interp-counts">共收录 <strong>' + (officials.length + experts.length) + '</strong> 篇配套解读：官方发布/答记者问 <strong>' + officials.length + '</strong> 篇 · 受邀高校、规划院、电网与能源企业等权威解读 <strong>' + experts.length + '</strong> 篇</div>' +
      '<div class="li-interp-filters" role="group" aria-label="按机构类型筛选解读">' + filterButtons + '</div>' +
    '</div>';

    return '<section class="li-interp-wrap' + (standalone ? ' li-interp-standalone' : '') + '" aria-label="官方解读与权威专家解读">' +
      (standalone ? '' : '<div class="li-sec-head"><h3>五、官方解读与受邀高校 / 智库 / 央国企专家系列解读</h3><span>新闻发布会与答记者问 · 规划总院 · 高校学者 · 电网与发电油气企业多元视角</span></div>') +
      summaryBar +
      (offCards ? '<div class="li-interp-group">' + (standalone ? '<h3 class="li-group-label">官方解读 · 新闻发布会 / 答记者问 / 司局解读（' + officials.length + ' 篇）</h3>' : '') + offCards + '</div>' : '') +
      (expCards ? '<div class="li-interp-group">' + (standalone ? '<h3 class="li-group-label">受邀权威解读 · 高校学者 / 国家级规划院与智库 / 电网与能源企业 / 行业协会（' + visibleExperts.length + ' 篇）</h3>' : '') + expCards + '</div>' : '') +
      '</section>';
  }

  function policyView(root, data, focus) {
    const items = list(data.items).filter(p => p && p.id && p.title).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const categories = list(data.categories);
    const categoryLabel = id => categories.find(c => c.id === id)?.label || id || "未分类";
    const years = [...new Set(items.map(p => String(p.date || "").slice(0, 4)).filter(y => /^\d{4}$/.test(y)))].sort().reverse();
    let category = "all", year = "", search = "", selected = items.find(p => p.id === focus)?.id;
    const [, , reading, origin] = location.hash.split('/');
    const openText = reading === "document" && selected;
    const returnCard = openText && /^MECH-\d{2,3}$/.test(origin) ? origin : "";
    let corpus, searchIndex = new Map(), failed = false, view = !openText && items.find(p => p.id === selected)?.reviewStatus === "reviewed" ? "research" : "document", attachment = 0, interpFilter = "all", hitPosition = -1;
    if (!selected && categories.some(c => c.id === focus)) category = focus;
    root.classList.add("li-policy-view");
    if(openText)root.classList.add("bn-document-first");
    root.innerHTML = '<div class="li-policy-controls"><div class="li-chipset" role="group" aria-label="筛选政策专题"></div>' +
      '<div class="li-policy-filters"><label class="li-search"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke-width="2"><circle cx="8" cy="8" r="5"/><path d="m12 12 5 5"/></svg><input type="search" aria-label="检索标题、文号、适用对象、新表述或全文" placeholder="检索标题、文号、新表述、解读或全文"></label>' +
      '<label class="li-year">发布年份 <select aria-label="筛选发布年份"><option value="">全部年份</option>' + years.map(y => '<option>' + y + '</option>').join("") + '</select></label></div></div>' +
      '<div class="li-pgrid"><section class="li-list"><h2 class="li-list-title" aria-live="polite"></h2><div class="li-scroll-list"></div></section><article class="li-detail" aria-label="所选政策详情"></article></div>' + syncDetails(data);
    const chips = root.querySelector(".li-chipset"), feed = root.querySelector(".li-scroll-list"), detail = root.querySelector(".li-detail");
    const relatedResearch = {
      "vpp-814": ["#tools/security", "用典型日模型比较移峰前后的晚峰缺口"],
      "vpp-357": ["#tools/security", "推演5000万千瓦虚拟电厂对尖峰负荷的削峰效应"],
      "storage-1565": ["#tools/security", "校验3小时储能时长在连续晚峰下的电量支撑边界"],
      "capacity-114": ["#load", "从实测净负荷曲线提取全年最长高峰持续时长"],
      "hydro-wind-solar-92": ["#energy/yn-hydro-monthly", "查看云南水电发电量的丰枯季变化"],
      "southern-market-715": ["#overview/south", "进入南方五省区电力供需与西电东送专题"],
      "power-plan-942": ["#demand/cn", "对照国内31省区发用电平衡与跨省净外送序列"],
      "auto-803a72cc7fc56269": ["#world/elec", "对比全球主要经济体与中国35%终端电气化率演进"],
      "renewables-1067": ["#hotspot/aidc-power-2026", "查看算电协同绿电消纳与置信出力专题研判"],
      "direct-green-650": ["#hotspot/aidc-power-2026", "测算高比例绿电直连与算力园区供电匹配度"],
      "auto-66d9b0e83c3cc3db": ["#hotspot/aidc-power-2026", "查看园区多用户绿电直连与算电协同分析"],
      "ev-grid-1721": ["#load/hvac", "结合终端降温采暖与充电分时曲线分析移峰潜力"],
      "oil-gas-1055": ["#energy/cn-gas-production", "查看全国规上工业天然气产量与进口价格走势"],
      "coal-979": ["#energy/cn-coal-production", "查看全国规上工业原煤产量与港口煤价序列"]
    };

    function researchPanel(item) {
      const reviewed = item.reviewStatus === "reviewed";
      const automated = reviewed && /自动发布/.test(item.noteProcess || '');
      const reviewNote = automated ? '<p class="bs-correction">自动摘编 · 程序核对了所引原文。下列分析不属于发文机关解读，也不代表已经人工审定。</p>' : '';
      const related = reviewed && relatedResearch[item.id];
      const highlights = list(item.highlights).map(h => typeof h === "string" ? h : text(h?.text)).filter(Boolean);
      const ana = item.analysis || {};
      const targets = list(ana.targets).filter(Boolean);
      const exprs = list(ana.newExpressions).filter(e => e && e.term);
      const customTerms = [...list(item.keyTerms), ...exprs.map(e => text(e.term)).filter(t => t.length <= 16)];

      if (!ana.macro && !targets.length) {
        return '<div class="li-analysis">' + reviewNote + '<h3>' + (reviewed ? '政策重点 · 要点转述' : '原文片段 · 自动摘取') + '</h3>' +
          (highlights.length ? '<ul class="li-highlights">' + highlights.map(v => '<li>' + highlight(v, item.category, customTerms) + '</li>').join('') + '</ul>' : '<p class="li-data-source">研究要点正在整理。</p>') +
          '<section class="li-impact' + (reviewed ? '' : ' li-pending') + '"><h3>' + (reviewed ? '对供需研究的影响' : '研究要点整理中') + '</h3><p>' +
          esc(reviewed ? (item.impact || "具体影响待补充。") : "这份文件的研究要点正在整理，可先阅读全文与附件。") + '</p>' +
          (related ? '<a class="li-research-link" href="' + related[0] + '">' + related[1] + ' →</a>' : '') + '</section></div>';
      }

      const targetsBlock = targets.length
        ? '<section class="li-ana-section"><div class="li-sec-head"><h3>一、政策面向对象与适用主体</h3><span>权责覆盖范围</span></div>' +
          '<div class="li-target-list">' + targets.map(t => '<span class="li-target-pill">' + esc(t) + '</span>').join("") + '</div></section>'
        : "";

      const exprBlock = exprs.length
        ? '<section class="li-ana-section"><div class="li-sec-head"><h3>二、新出现的关键表述与制度突破</h3><span>核心提法 · 条文锚点</span></div>' +
          '<div class="li-expr-grid">' + exprs.map(e =>
            '<div class="li-expr-card">' +
              '<div class="li-expr-head"><strong>“' + esc(e.term) + '”</strong>' + (e.locator ? '<span class="li-expr-loc">' + esc(e.locator) + '</span>' : '') + '</div>' +
              '<p>' + esc(e.note) + '</p>' +
            '</div>'
          ).join("") + '</div></section>'
        : "";

      const macroMicroBlock = (ana.macro || ana.micro)
        ? '<section class="li-ana-section"><div class="li-sec-head"><h3>三、宏观制度定位与细面条款拆解</h3><span>战略演进 vs 执行机制</span></div>' +
          '<div class="li-dual-grid">' +
            (ana.macro ? '<div class="li-dual-card li-dual-macro"><div class="li-dual-tag">宏观层面 · 背景与制度定位</div><p>' + highlight(ana.macro, item.category, customTerms) + '</p></div>' : '') +
            (ana.micro ? '<div class="li-dual-card li-dual-micro"><div class="li-dual-tag">细面层面 · 核心条款与量化机制</div><p>' + highlight(ana.micro, item.category, customTerms) + '</p></div>' : '') +
          '</div>' +
          (highlights.length ? '<details class="li-clause-digest"><summary>查看原文关键量化条款速览（' + highlights.length + ' 条）</summary><ul class="li-highlights">' + highlights.map(v => '<li>' + highlight(v, item.category, customTerms) + '</li>').join('') + '</ul></details>' : '') +
          '</section>'
        : "";

      const impactText = text(ana.supplyDemandImpact || item.impact);
      const impactBlock = '<section class="li-impact"><h3>四、对能源电力供需研究的影响（研究落脚点）</h3><p>' +
        highlight(impactText || "具体影响待补充。", item.category, customTerms) + '</p>' +
        (item.impact && ana.supplyDemandImpact && item.impact !== ana.supplyDemandImpact
          ? '<p class="li-impact-sub"><strong>测算操作提示：</strong>' + esc(item.impact) + '</p>'
          : '') +
        (related ? '<a class="li-research-link" href="' + related[0] + '">' + related[1] + ' →</a>' : '') +
        '</section>';

      const interpBlock = renderInterpretationsSection(item, false, interpFilter);

      const footer = (item.locator || item.reviewedOn)
        ? '<div class="li-source">' +
          (item.locator ? '<span>核心依据条文　' + esc(item.locator) + '</span>' : '') +
          (item.reviewedOn ? '<span>' + (automated ? '引文程序核对日期　' : '资料核对日期　') + esc(item.reviewedOn) + '</span>' : '') +
          '<button type="button" class="li-inline-jump" data-reading="document">对照阅读公文全文 ↗</button>' +
          '</div>'
        : "";

      return '<div class="li-analysis">' + reviewNote + targetsBlock + exprBlock + macroMicroBlock + impactBlock + interpBlock + footer + '</div>';
    }

    function officialPanel(item) {
      if (!corpus && !failed) return '<p class="li-document-status" role="status">正在加载官方公文全文…</p>';
      const doc = corpus?.[item.id];
      const paragraphs = list(doc?.paragraphs).map(p => String(p ?? "").startsWith("【表格】\n") ? String(p) : text(p)).filter(Boolean);
      const parts = attachmentReader(doc?.attachments, attachment, search.trim());
      const original = link(doc?.url || item.url, "前往官方发布页");
      if (!doc || (!paragraphs.length && !parts)) {
        return '<div class="li-document-status"><p>' + (failed ? '全文资料暂未载入。' : '该文件的完整正文正在收录。') + '</p>' +
          (original || '') + (failed ? ' <button type="button" data-retry>重新加载</button>' : '') + '</div>';
      }
      const isNotice = doc.status === "notice";
      const content = paragraphs.length ? bodyText(paragraphs, search.trim(), "pd") : "";
      const noticeFirst = paragraphs.join("");
      const foldNotice = parts && (isNotice || (noticeFirst.length < 1300 && /印发给你们|现予公布|随文印发|现印发|请认真贯彻执行|请结合实际/.test(noticeFirst)));
      const label = foldNotice ? "发布通知与正式公文全文" : isNotice ? "发布通知" : "公文正文";
      return '<div class="li-reader"><div class="li-reader-label"><span>' + label + '</span>' +
        (parts && content && !foldNotice ? '<button type="button" data-goto-attachments>跳至附件正文 ↓</button>' : '') + '</div>' +
        (content ? (foldNotice ? '<details class="li-notice"><summary>展开阅读发文通知函头（' + esc(item.number || "发布通知") + '）</summary>' + content + '</details>' : content) : '') +
        (isNotice && !parts ? '<p class="li-document-status">已收录官方发布通知。配套正式文件可在官方发布页查阅。</p>' : '') +
        parts + '</div>';
    }

    function selectPolicy(item, showMatch = false) {
      if (selected !== item?.id) {
        view = item?.reviewStatus === "reviewed" && !search.trim() ? "research" : "document";
        attachment = 0;
        interpFilter = "all";
      }
      selected = item?.id;
      feed.querySelectorAll('[data-policy-id]').forEach(b => b.setAttribute("aria-pressed", String(b.dataset.policyId === selected)));
      if (!item) {
        detail.innerHTML = '<div class="li-empty">暂无匹配政策，请调整专题、年份或关键词。</div>';
        return;
      }
      const wanted = search.trim().toLowerCase();
      const doc = corpus?.[item.id];
      if (showMatch && wanted && !list(doc?.paragraphs).some(p => text(p).toLowerCase().includes(wanted))) {
        const match = readerAttachments(doc?.attachments).findIndex(a => [a.title, ...list(a.paragraphs)].some(p => text(p).toLowerCase().includes(wanted)));
        if (match !== -1) attachment = match;
      }
      const official = link(item.url, "官方发布页");
      const interpCount = list(item.interpretations?.official).length + list(item.interpretations?.expert).length;
      const panelHtml = view === "document"
        ? officialPanel(item)
        : view === "interp"
          ? renderInterpretationsSection(item, true, interpFilter)
          : researchPanel(item);

      const back = returnCard && item.id === focus
        ? '<a class="bn-doc-link" href="#knowledge/mechanisms-' + returnCard + '">← 返回机制卡 ' + returnCard + '</a>' : '';
      const status = item.reviewStatus === "reviewed" ? "" :
        '<p class="bn-pending" data-policy-review>平台研究要点待核。适用主体、生效日期及过渡条款请查阅正式文件。</p>';
      const catalog = openText ? '<a class="bn-doc-link bn-catalog" href="#policy">浏览国家政策库</a>' : '';
      detail.innerHTML = back + catalog + status + '<div class="li-date">' + esc(categoryLabel(item.category)) + '</div><h2>' + esc(item.title) + '</h2>' +
        '<div class="li-meta">' + [list(item.issuers).length > 3 ? list(item.issuers).join('、') : item.issuer, item.number, item.date && (item.dateType || "公开日期") + ' ' + item.date, item.issuedDate && item.issuedDate !== item.date && '成文日期 ' + item.issuedDate].filter(Boolean).map(v => '<span>' + esc(v) + '</span>').join('') + '</div>' +
        '<div class="li-modebar"><div class="li-modes" role="group" aria-label="政策阅读内容">' +
        trigger("reading", "research", "研究要点（五维分析）", view === "research", "li-mode") +
        trigger("reading", "interp", "官方与权威解读" + (interpCount ? "（" + interpCount + "）" : ""), view === "interp", "li-mode") +
        trigger("reading", "document", "全文与附件", view === "document", "li-mode") +
        '</div>' + official + (window.LabSelections?.policy(item) || '') + '</div><div class="li-document-panel">' + panelHtml + '</div><div data-kg-policy-slot></div>';
      if (window.LabKnowledgeGraph) {
        window.LabKnowledgeGraph.mountWidget(detail.querySelector("[data-kg-policy-slot]"), "policy", item.id);
      }
      hitPosition = -1;
      const hits = detail.querySelectorAll(".li-legal-text .li-hit, .li-doc-table .li-hit").length;
      if (hits && view === "document") {
        detail.querySelector(".li-document-panel").insertAdjacentHTML("afterbegin",
          '<div class="li-match-bar"><span aria-live="polite">本文 ' + hits + ' 处匹配</span><div><button type="button" data-hit="-1" aria-label="上一处匹配">上一处</button><button type="button" data-hit="1" aria-label="下一处匹配">下一处</button></div></div>');
      }
    }

    function itemMetaSearchText(p) {
      const ana = p.analysis || {};
      const interps = p.interpretations || {};
      return [
        p.title, p.number, p.issuer, ...list(p.issuers),
        ...list(p.highlights), p.impact, categoryLabel(p.category),
        ...list(ana.targets), ...list(ana.newExpressions).flatMap(e => [e?.term, e?.note]),
        ana.macro, ana.micro, ana.supplyDemandImpact,
        ...list(interps.official).flatMap(o => [o?.title, o?.source, o?.kind, o?.type, o?.summary]),
        ...list(interps.expert).flatMap(ex => [ex?.org, ex?.orgType, ex?.author, ex?.speaker, ex?.role, ex?.source, ex?.title, ex?.summary])
      ].filter(Boolean).join(" ").toLowerCase();
    }

    function filter() {
      const wanted = search.trim().toLowerCase();
      const visible = items.filter(p => (category === "all" || p.category === category) && (!year || String(p.date).startsWith(year)) &&
        (!wanted || itemMetaSearchText(p).includes(wanted) || searchIndex.get(p.id)?.includes(wanted)));
      root.querySelector(".li-list-title").textContent = "政策目录 · " + visible.length + " 份";
      feed.innerHTML = visible.map(p => {
        const ic = list(p.interpretations?.official).length + list(p.interpretations?.expert).length;
        return '<button type="button" class="li-record" data-policy-id="' + esc(p.id) + '">' +
          '<small>' + esc(p.date || "日期待核") + ' · ' + esc(categoryLabel(p.category)) + (p.number ? ' · ' + esc(p.number) : '') + (ic ? ' · 解读 ' + ic + '篇' : '') + '</small>' +
          '<span>' + markMatches(p.title, search.trim()) + '</span>' +
        '</button>';
      }).join('');
      selectPolicy(visible.find(p => p.id === selected) || visible[0], true);
    }

    function load() {
      failed = false;
      loadPolicyIndex().then(collection => {
        if (!root.isConnected) return;
        corpus = collection;
        for (const [id, doc] of Object.entries(collection)) {
          const all = list(doc.paragraphs).concat(...list(doc.attachments).map(a => [a.title, ...list(a.paragraphs)]));
          searchIndex.set(id, all.filter(v => typeof v === "string").join("\n").toLowerCase());
        }
        filter();
      }).catch(() => { if (root.isConnected) { failed = true; filter(); } });
    }

    chips.innerHTML = [{id: "all", label: "全部专题"}, ...categories].map(c => trigger("category", c.id, c.label, c.id === category, "li-chip")).join('');
    chips.addEventListener("click", e => {
      const b = e.target.closest("button[data-category]"); if (!b) return;
      category = b.dataset.category; chips.querySelectorAll("button").forEach(c => c.setAttribute("aria-pressed", String(c === b))); filter();
    });
    feed.addEventListener("click", e => {
      const b = e.target.closest("[data-policy-id]"); if (!b) return;
      selectPolicy(items.find(p => p.id === b.dataset.policyId), true);
      const target = "#policy/" + encodeURIComponent(selected);
      if (location.hash !== target) history.replaceState(history.state, "", target);
      if (matchMedia("(max-width:650px)").matches) detail.scrollIntoView({block: "start"});
    });
    detail.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-retry")) { load(); }
      else if (b.dataset.hit) {
        const hits = detail.querySelectorAll(".li-legal-text .li-hit, .li-doc-table .li-hit");
        if (!hits.length) return;
        const delta = Number(b.dataset.hit);
        if (hitPosition >= 0 && hits[hitPosition]) hits[hitPosition].classList.remove("li-current-hit");
        hitPosition = hitPosition < 0 ? (delta > 0 ? 0 : hits.length - 1) : (hitPosition + delta + hits.length) % hits.length;
        const hit = hits[hitPosition];
        const folded = hit.closest("details");
        if (folded) folded.open = true;
        hit.classList.add("li-current-hit"); hit.scrollIntoView({block: "center"});
        detail.querySelector(".li-match-bar span").textContent = "第 " + (hitPosition + 1) + " / " + hits.length + " 处";
      }
      else if (b.hasAttribute("data-goto-attachments")) { detail.querySelector(".li-attachments")?.scrollIntoView({block: "start"}); }
      else if (b.dataset.interpFilter) {
        interpFilter = b.dataset.interpFilter;
        selectPolicy(items.find(p => p.id === selected));
        detail.querySelector('[data-interp-filter="' + CSS.escape(interpFilter) + '"]')?.focus({preventScroll: true});
      }
      else if (b.dataset.reading || b.dataset.attachment !== undefined) {
        if (b.dataset.reading) view = b.dataset.reading;
        else attachment = Number(b.dataset.attachment);
        selectPolicy(items.find(p => p.id === selected));
        const selector = b.dataset.reading ? '.li-modes [data-reading="' + view + '"]' : '[data-attachment="' + attachment + '"]';
        detail.querySelector(selector)?.focus({preventScroll: true});
      }
    });
    detail.addEventListener("change", e => {
      if (!e.target.closest(".li-section-jump") || !e.target.value) return;
      const heading = document.getElementById(e.target.value);
      if (heading) {
        const folded = heading.closest("details");
        if (folded) folded.open = true;
        heading.scrollIntoView({block: "start"});
        heading.focus({preventScroll: true});
      }
    });
    root.querySelector(".li-year select").addEventListener("change", e => { year = e.target.value; filter(); });
    root.querySelector(".li-search input").addEventListener("input", e => { search = e.target.value; filter(); });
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
      panel.innerHTML='<div class="li-date">'+[s.region,s.commodity,s.frequency].filter(Boolean).map(esc).join(" · ")+'</div><h2>'+esc(s.name)+'</h2>'+
        '<div class="li-statrow"><div><strong class="li-statnum">'+number(last.value)+'</strong><span class="li-unit">'+esc(unit)+'</span></div><span class="li-delta">'+esc(deltaCaption(points,unit))+'</span></div>'+
        '<div class="li-meta"><span>最新统计期 '+esc(last.period)+'</span><span>'+points.length+' 期观测</span></div><div class="li-trend"></div>'+
        '<label class="li-cursor"><span>查看各期</span><input type="range" min="0" max="'+(points.length-1)+'" value="'+(points.length-1)+'" step="1" aria-label="查看各期观测"'+(points.length===1?' disabled':'')+'><output></output></label>'+
        '<div class="li-data-source"><p><strong>指标口径</strong>　'+esc(s.basis || "详见原始来源。")+'</p><p><strong>来源</strong>　'+(source || esc(s.sourceName || "来源待补充"))+'　'+sourceFor(last)+'</p><p><strong>统计范围</strong>　'+esc(first.period)+' 至 '+esc(last.period)+(s.updatedAt?'　序列维护日期 '+esc(dateOnly(s.updatedAt)):'')+'</p></div>'+
        coverageNotes().map(note=>'<p class="li-limits">'+esc(note)+'</p>').join('')+
        '<details class="li-history"><summary>查看逐期数据与出处（'+points.length+'期）</summary><div class="li-tablewrap" tabindex="0" role="region" aria-label="历史观测值"><table><thead><tr><th scope="col">统计期</th><th scope="col">观测值（'+esc(unit)+'）</th><th scope="col">来源</th></tr></thead><tbody>'+
        [...points].reverse().map(p=>'<tr><th scope="row">'+esc(p.period)+'</th><td>'+number(p.value)+'</td><td>'+ (link(p.url || s.sourceUrl,"原表") || '见序列说明')+'</td></tr>').join('')+
        '</tbody></table></div></details><div data-kg-energy-slot></div>';
      chart(panel,s,points);
      if (window.LabKnowledgeGraph) {
        window.LabKnowledgeGraph.mountWidget(panel.querySelector("[data-kg-energy-slot]"), "energy", s.id);
      }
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
    if(view==="policy") {
      if(datasets.policies?._isStub && window.LabEnsureChunk) {
        root.innerHTML='<p class="li-document-status" role="status">正在按需加载国家能源电力政策五维研判与权威解读库…</p>';
        window.LabEnsureChunk("policies").then(full=>{if(root.isConnected)policyView(root,full||{},focus);}).catch(()=>{if(root.isConnected)root.innerHTML='<div class="li-empty">政策分包暂未加载，请刷新页面重试。</div>';});
        return;
      }
      policyView(root,datasets.policies || {},focus);
    } else energyView(root,datasets.energy || {},datasets.provinces || {},focus);
  }};
})();
