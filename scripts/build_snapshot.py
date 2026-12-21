"""Validate the public datasets and serialize an on-demand chunked, offline-capable browser snapshot."""
import hashlib
import json
import math
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
CHUNKS = DATA / "chunks"
DATE = re.compile(r"^\d{4}(?:-\d{2}(?:-\d{2})?)?$")
AGGREGATORS = {"news.google.com", "news.yahoo.com", "www.msn.com", "finance.yahoo.com"}
VIEW_CATEGORIES = {
    "cn-official",
    "cn-broker",
    "cn-research",
    "cn-media",
    "intl-org",
    "intl-broker",
    "intl-media",
}
VIEW_KINDS = {"forecast", "assessment", "risk", "advice"}
VIEW_TOPICS = {
    "电力供需",
    "算力与AI用电",
    "电网与电力装备",
    "新能源与转型",
    "储能与氢能",
    "电力市场与价格",
    "电碳与绿证",
    "南方区域",
    "煤炭",
    "油气与地缘",
}
VIEW_THEMES = {
    "宏观能源电力战略",
    "算力电力与数字基建",
    "电力需求与终端电气化",
    "发电装机与电源结构",
    "电网投资与电力装备",
    "新能源产业链与氢储",
    "电力市场与电碳机制",
    "一次能源与燃料市场",
}

CPNN_RE = re.compile(r"中国电力报|中国能源新闻网|中国电力新闻网|中能传媒|中能观察|cpnn\.com\.cn", re.I)
ZGNYB_RE = re.compile(r"中国能源报|paper\.people\.com\.cn/zgnyb|cnenergynews\.cn", re.I)


def check(condition, detail):
    if not condition:
        raise ValueError(detail)


def link(value):
    info = urlsplit(value)
    return info.scheme in {"http", "https"} and bool(info.hostname)


def validate(key, data):
    check(data.get("schemaVersion") == 1, f"{key}: schema")
    check(isinstance(data.get("sync"), dict), f"{key}: missing synchronization information")
    if key == "policies":
        items = data["items"]
        ids = {item["id"] for item in items}
        categories = {c["id"] for c in data["categories"]}
        check(len(ids) == len(items) and bool(items), "Invalid policy list")
        for item in items:
            check(item["category"] in categories and link(item["url"]), item["id"])
            check(item["reviewStatus"] in {"reviewed", "pending"}, item["id"])
            check(bool(DATE.fullmatch(item["date"])), item["id"])
            if item.get("analysis"):
                ana = item["analysis"]
                check(isinstance(ana.get("targets"), list) and bool(ana["targets"]), f"{item['id']}: targets")
                check(isinstance(ana.get("newExpressions"), list) and bool(ana["newExpressions"]), f"{item['id']}: newExpressions")
                for k in ("macro", "micro", "supplyDemandImpact"):
                    check(text_ok(ana.get(k)), f"{item['id']}: analysis.{k}")
            if item.get("interpretations"):
                interps = item["interpretations"]
                for off in interps.get("official", []):
                    check(text_ok(off.get("title")) and text_ok(off.get("summary")) and link(off.get("url", "")), f"{item['id']}: official interp")
                for exp in interps.get("expert", []):
                    has_who = text_ok(exp.get("speaker")) or text_ok(exp.get("org")) or text_ok(exp.get("author"))
                    check(has_who and text_ok(exp.get("title")) and text_ok(exp.get("summary")) and link(exp.get("url", "")), f"{item['id']}: expert interp")
        return
    series = data["series"]
    check(len(series) == len({s["id"] for s in series}) and bool(series), key)
    for s in series:
        points = s["points"]
        check(s["kind"] in {"supply", "price"} and link(s["sourceUrl"]), s["id"])
        check(all(s.get(k) for k in ("name", "unit", "frequency", "region", "basis", "sourceName")), s["id"])
        check(bool(points), s["id"])
        dates = [p["period"] for p in points]
        check(dates == sorted(set(dates)), "Unsorted or duplicate periods: " + s["id"])
        for p in points:
            check(bool(DATE.fullmatch(p["period"])) and isinstance(p["value"], (int, float))
                  and math.isfinite(p["value"]), s["id"])
            if p.get("url"):
                check(link(p["url"]), s["id"])


def text_ok(value, limit=None):
    return isinstance(value, str) and bool(value.strip()) and (limit is None or len(value) <= limit)


def source_ok(source):
    url = source.get("url", "")
    return text_ok(source.get("title")) and text_ok(source.get("publisher")) and (
        link(url) or (source.get("kind") == "data" and url.startswith("#")))


def validate_hotspots(data):
    check(data.get("schemaVersion") == 1 and data.get("topics"), "hotspots: schema")
    seen = set()
    for topic in data["topics"]:
        tid = topic.get("id", "")
        check(re.fullmatch(r"[a-z0-9-]+", tid) and tid not in seen, f"hotspots: id {tid}")
        seen.add(tid)
        check(bool(DATE.fullmatch(topic.get("updated", ""))), f"hotspots: updated {tid}")
        for key in ("title", "dek", "kicker"):
            check(text_ok(topic.get(key)), f"hotspots: {key} {tid}")
        sources = {s["id"]: s for s in topic.get("sources", [])}
        check(len(sources) == len(topic.get("sources", [])), f"hotspots: duplicate sources {tid}")
        for source in sources.values():
            check(source_ok(source), f"hotspots: source {source.get('id')}")
        cited = []
        texts = [j["body"] for j in topic.get("judgments", [])] + [c["text"] for c in topic.get("chain", [])]
        texts += [p for s in topic.get("sections", []) for p in s["paras"]] + topic.get("watch", [])
        for text in texts:
            check(len(text) <= 330, f"hotspots: paragraph longer than 330 characters in {tid}")
            cited += re.findall(r"\[([a-z0-9-]+)\]", text)
        check(isinstance(topic.get("timeline"), list) and len(topic["timeline"]) >= 4, f"hotspots: timeline {tid}")
        cited += [ref for event in topic.get("timeline", []) for ref in event["src"]]
        missing = sorted(set(cited) - sources.keys())
        check(not missing, f"hotspots: unknown sources {missing} in {tid}")
        for chart in topic.get("charts", []):
            check(chart["type"] in {"line", "yoy", "bar"} and chart.get("series"), f"hotspots: chart {chart.get('id')}")
            for series in chart["series"]:
                check(re.fullmatch(r"(lab:[A-Z]\d{7}|intel:[a-z0-9-]+|dc:[a-z0-9_-]+|inline)", series["src"]), series["src"])
                if series["src"] == "inline":
                    check(isinstance(series.get("points"), list) and len(series["points"]) >= 2, f"hotspots: inline points {chart.get('id')}")


def validate_digest(data):
    check(data.get("schemaVersion") == 1 and isinstance(data.get("days"), list), "digest: schema")
    dates = [day["date"] for day in data["days"]]
    check(dates == sorted(set(dates), reverse=True), "digest: days must be unique and newest first")
    for day in data["days"]:
        check(bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", day["date"])) and day.get("items"), f"digest: {day.get('date')}")
        for item in day["items"]:
            check(text_ok(item.get("title"), 58) and text_ok(item.get("summary"), 380), f"digest: item in {day['date']}")
            check(bool(item.get("sources")) and all(source_ok(s) for s in item["sources"]),
                  f"digest: sources for {item['title']}")


def validate_views(data):
    check(data.get("schemaVersion") == 1 and isinstance(data.get("views"), list) and bool(data["views"]), "views: schema")
    check(bool(DATE.fullmatch(data.get("updated", ""))), "views: updated date")
    seen_ids = set()
    for v in data["views"]:
        vid = v.get("id", "")
        check(text_ok(vid) and vid not in seen_ids, f"views: duplicate or empty id {vid}")
        seen_ids.add(vid)
        check(v.get("category") in VIEW_CATEGORIES, f"views: category {vid}")
        check(v.get("kind") in VIEW_KINDS, f"views: kind {vid}")
        if v.get("theme"):
            check(v["theme"] in VIEW_THEMES, f"views: theme {vid}")
        check(isinstance(v.get("topics"), list) and set(v["topics"]) <= VIEW_TOPICS, f"views: topics {vid}")
        check(text_ok(v.get("speaker")) and text_ok(v.get("judgement"), 80) and text_ok(v.get("quote")), f"views: text {vid}")
        src = v.get("source") or {}
        host = urlsplit(src.get("url", "")).hostname or ""
        check(source_ok(src) and host not in AGGREGATORS, f"views: source {vid}")
        check(bool(DATE.fullmatch(src.get("date", ""))), f"views: source date {vid}")
    reports = data.get("reports", [])
    rep_ids = {r.get("id") for r in reports}
    check(len(rep_ids) == len(reports), "views: duplicate report ids")
    for r in reports:
        for k in ("id", "title", "organization", "frequency", "latestEdition", "nextExpected", "coreJudgement"):
            check(text_ok(r.get(k)), f"views: report {r.get('id')} missing {k}")
        check(r.get("category") in VIEW_CATEGORIES and link(r.get("url", "")), f"views: report link/cat {r.get('id')}")
        check(bool(DATE.fullmatch(r.get("latestDate", ""))), f"views: report date {r.get('id')}")
    comparisons = data.get("comparisons", [])
    comp_ids = {c.get("id") for c in comparisons}
    check(len(comp_ids) == len(comparisons), "views: duplicate comparison ids")
    for c in comparisons:
        for k in ("id", "indicator", "period", "platformBaseline"):
            check(text_ok(c.get(k)), f"views: comparison {c.get('id')} missing {k}")
        check(isinstance(c.get("forecasts"), list) and bool(c["forecasts"]), f"views: comparison forecasts {c.get('id')}")


def _safe_json_text(obj):
    raw = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    return raw.replace("<", r"\u003c").replace("\u2028", r"\u2028").replace("\u2029", r"\u2029")


def _write_chunk(name, obj):
    CHUNKS.mkdir(parents=True, exist_ok=True)
    json_bytes = json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    digest = hashlib.sha256(json_bytes).hexdigest()[:12]
    (CHUNKS / f"{name}.json").write_bytes(json_bytes)
    js_body = (
        "window.LabIntelChunks=window.LabIntelChunks||{};"
        f"window.LabIntelChunks[{json.dumps(name)}]=" + _safe_json_text(obj) + ";\n"
    )
    (CHUNKS / f"{name}.js").write_text(js_body, encoding="utf-8")
    return digest


def _is_broker(cat):
    return cat in {"cn-broker", "intl-broker"}


def _press_paper(v):
    src = v.get("source") or {}
    blob = " ".join(str(x) for x in (
        src.get("publisher"), v.get("relay"), v.get("speaker"), v.get("speakerRole"), src.get("url")
    ) if x)
    if CPNN_RE.search(blob):
        return "中国电力报"
    if ZGNYB_RE.search(blob):
        return "中国能源报"
    return ""


def _pick_home_views(vlist):
    buckets = [
        lambda v: bool(_press_paper(v)),
        lambda v: _is_broker(v.get("category")) and v.get("theme") in {"算力电力与数字基建", "电网投资与电力装备"},
        lambda v: v.get("theme") in {"宏观能源电力战略", "电力需求与终端电气化", "电力市场与电碳机制"},
    ]
    picked = []
    picked_ids = set()
    for match in buckets:
        for v in vlist:
            vid = v.get("id")
            if vid not in picked_ids and match(v):
                picked.append(v)
                picked_ids.add(vid)
                break
    for v in vlist:
        if len(picked) >= 3:
            break
        vid = v.get("id")
        if vid not in picked_ids:
            picked.append(v)
            picked_ids.add(vid)
    return picked


def _build_policies_stub(policies, chunk_hash):
    items = policies.get("items", [])
    off_total = sum(len(((p.get("interpretations") or {}).get("official") or [])) for p in items)
    exp_total = sum(len(((p.get("interpretations") or {}).get("expert") or [])) for p in items)
    reviewed_non_low = sorted(
        [p for p in items if p.get("reviewStatus") == "reviewed" and p.get("relevance") != "low"],
        key=lambda p: str(p.get("date", "")),
        reverse=True,
    )
    featured_ids = {p["id"] for p in reviewed_non_low[:5]}
    stub_items = []
    for p in items:
        entry = {
            "id": p["id"],
            "title": p["title"],
            "category": p["category"],
            "date": p["date"],
            "reviewStatus": p["reviewStatus"],
            "url": p["url"],
        }
        for opt_k in ("relevance", "number", "issuer", "dateType", "issuedDate"):
            if p.get(opt_k) is not None:
                entry[opt_k] = p[opt_k]
        if p["id"] in featured_ids:
            if p.get("impact"):
                entry["impact"] = p["impact"]
            macro = (p.get("analysis") or {}).get("macro")
            if isinstance(macro, str) and macro.strip():
                entry["analysis"] = {"macro": macro.split("。")[0] + "。"}
        stub_items.append(entry)
    sync_raw = policies.get("sync") or {}
    stub_sync = {k: sync_raw[k] for k in ("lastAttempt", "lastSuccess", "status", "message") if k in sync_raw}
    return {
        "schemaVersion": 1,
        "_isStub": True,
        "_chunkHash": chunk_hash,
        "categories": policies.get("categories", []),
        "sync": stub_sync,
        "stats": {
            "total": len(items),
            "reviewed": sum(1 for p in items if p.get("reviewStatus") == "reviewed"),
            "offTotal": off_total,
            "expTotal": exp_total,
        },
        "items": stub_items,
    }


def _build_views_stub(views_obj, chunk_hash):
    vlist = views_obj.get("views", [])
    reports = views_obj.get("reports", [])
    comparisons = views_obj.get("comparisons", [])
    cpnn_count = sum(1 for v in vlist if _press_paper(v) == "中国电力报")
    zgnyb_count = sum(1 for v in vlist if _press_paper(v) == "中国能源报")
    press_list = [v for v in vlist if bool(_press_paper(v))]
    press_months = {
        str((v.get("source") or {}).get("date", ""))[:7]
        for v in press_list
        if re.match(r"^2026-\d{2}", str((v.get("source") or {}).get("date", "")))
    }
    latest = vlist[0] if vlist else None
    latest_press = press_list[0] if press_list else None
    return {
        "schemaVersion": 1,
        "_isStub": True,
        "_chunkHash": chunk_hash,
        "updated": views_obj.get("updated", ""),
        "stats": {
            "totalCount": len(vlist),
            "brokerCount": sum(1 for v in vlist if _is_broker(v.get("category"))),
            "pressCount": len(press_list),
            "cpnnCount": cpnn_count,
            "zgnybCount": zgnyb_count,
            "pressMonthsCount": len(press_months),
            "metricCount": sum(1 for v in vlist if v.get("metric")),
            "reportsCount": len(reports),
            "reportsCnCount": sum(1 for r in reports if str(r.get("category", "")).startswith("cn-")),
            "comparisonsCount": len(comparisons),
            "latestView": {
                "date": (latest.get("source") or {}).get("date", ""),
                "speaker": latest.get("speaker", ""),
                "judgement": latest.get("judgement", ""),
            } if latest else None,
            "latestPress": {
                "date": (latest_press.get("source") or {}).get("date", ""),
                "paper": _press_paper(latest_press),
                "speaker": latest_press.get("speaker", ""),
            } if latest_press else None,
        },
        "views": _pick_home_views(vlist),
        "reports": [],
        "comparisons": [],
    }


def _pack_energy(energy):
    """Store an identical observation URL once per series, keeping source JSON intact."""
    series = []
    for row in energy["series"]:
        points = row.get("points", [])
        url = points[0].get("url") if points else None
        if (isinstance(url, str) and url and len(points) > 1 and
                all(point.get("url") == url for point in points)):
            row = {**row, "_pointUrl": url, "points": [
                {k: v for k, v in point.items() if k != "url"} for point in points
            ]}
        series.append(row)
    return {**energy, "series": series}


CHUNK_LOADER_JS = """for(const series of window.LabIntelData.energy.series){
  if(!series._pointUrl)continue;
  for(const point of series.points)point.url=series._pointUrl;
  delete series._pointUrl;
}
window.LabIntelChunks=window.LabIntelChunks||{};
window.LabEnsureChunk=(function(){
  const pending={};
  return function(key){
    const store=window.LabIntelData||(window.LabIntelData={});
    const cur=store[key];
    if(cur&&!cur._isStub)return Promise.resolve(cur);
    const cached=window.LabIntelChunks[key];
    if(cached&&!cached._isStub){store[key]=cached;return Promise.resolve(cached);}
    if(pending[key])return pending[key];
    const h=cur&&cur._chunkHash?("?v="+encodeURIComponent(cur._chunkHash)):"";
    const base="./data/chunks/"+encodeURIComponent(key);
    let req;
    if(typeof location!=="undefined"&&location.protocol==="file:"){
      req=new Promise((resolve,reject)=>{
        const s=document.createElement("script");
        s.src=base+".js"+h;
        s.onload=()=>{s.remove();const d=window.LabIntelChunks[key];if(!d)reject(new Error("Empty offline chunk: "+key));else{store[key]=d;resolve(d);}};
        s.onerror=()=>{s.remove();reject(new Error("Offline chunk load failed: "+key));};
        document.head.append(s);
      });
    }else{
      req=fetch(base+".json"+h).then(r=>{if(!r.ok)throw new Error("Chunk HTTP "+r.status+": "+key);return r.json();}).then(d=>{store[key]=d;window.LabIntelChunks[key]=d;return d;});
    }
    pending[key]=req.catch(e=>{delete pending[key];throw e;});
    return pending[key];
  };
})();
"""


def home_demand(monitor, period):
    """Two published observations, never a prior month relabelled to fill a gap."""
    if not isinstance(period, str) or not re.fullmatch(r'\d{4}-\d{2}', period):
        return {}
    year, month = period.split('-')
    if not 1 <= int(month) <= 12:
        return {}
    rows = monitor.get('monthlyMainTable', {}).get('periods', [])
    out = {}
    for typ, key in [('monthly', period), ('cumulative', f'{year}-01_{month}')]:
        matches = [r for r in rows if r.get('periodId') == key and r.get('periodType') == typ]
        if len(matches) != 1:
            continue
        row = matches[0]
        if not link(row.get('sourceUrl', '')) or not row.get('publishDate'):
            continue
        if any(type(row.get(k)) not in (int, float) or not math.isfinite(row[k])
               for k in ['totalYiKWh', 'totalYoYPct']):
            continue
        out[typ] = {k: row[k] for k in ('periodId', 'totalYiKWh', 'totalYoYPct', 'publishDate', 'sourceUrl')}
    return out


def build():
    raw_full = {}
    for key in ("policies", "energy", "provinces"):
        data = json.loads((DATA / (key + ".json")).read_text(encoding="utf-8-sig"))
        validate(key, data)
        raw_full[key] = data
    hotspots = json.loads((DATA / "hotspots.json").read_text(encoding="utf-8-sig"))
    validate_hotspots(hotspots)
    from build_hormuz_watch import build as build_hormuz_watch
    build_hormuz_watch()
    from build_load_study import build as build_load_study
    build_load_study()
    from build_match_study import build as build_match_study
    build_match_study()
    from build_monthly_study import build as build_monthly
    build_monthly()
    from build_national_study import build as build_national
    build_national()
    from build_industry_study import build as build_industry
    build_industry()
    from build_sector_study import build as build_sector
    build_sector()
    from build_climate_study import build as build_climate
    build_climate()
    from build_cities_study import build as build_cities
    build_cities()
    from build_project_study import build as build_projects
    build_projects()
    digest = json.loads((DATA / "digest.json").read_text(encoding="utf-8-sig"))
    validate_digest(digest)
    views_path = DATA / "views.json"
    if views_path.exists():
        views = json.loads(views_path.read_text(encoding="utf-8-sig"))
        validate_views(views)
    else:
        views = {"schemaVersion": 1, "updated": "2026-01-01", "views": [], "reports": [], "comparisons": []}

    policies_hash = _write_chunk("policies", raw_full["policies"])
    views_hash = _write_chunk("views", views)
    digest_hash = _write_chunk("digest", digest)

    import datetime as _dt
    digest_days = digest.get("days", [])
    total_dg_items = sum(len(d.get("items", [])) for d in digest_days)
    dates_2026 = sorted(d["date"] for d in digest_days if str(d.get("date", "")).startswith("2026-"))
    if dates_2026:
        span_cal_days = (_dt.date.fromisoformat(dates_2026[-1]) - _dt.date(2026, 1, 1)).days + 1
        cov_pct = round(len(dates_2026) / max(1, span_cal_days) * 100, 1)
    else:
        span_cal_days = 365
        cov_pct = 0.0

    digest_stub = {
        "schemaVersion": 1,
        "_isStub": len(digest_days) > 5,
        "_chunkHash": digest_hash,
        "stats": {
            "totalDays": len(digest_days),
            "days2026": len(dates_2026),
            "spanCalendarDays2026": span_cal_days,
            "coveragePct2026": cov_pct,
            "totalItems": total_dg_items,
            "months": sorted({d["date"][:7] for d in digest_days}, reverse=True),
        },
        "days": digest_days[:3],
    }

    kg_path = DATA / "knowledge-graph.json"
    ont_path = DATA / "ontology" / "entity-glossary.json"
    tr_path = DATA / "trends" / "domain-trends.json"
    kg_obj = json.loads(kg_path.read_text(encoding="utf-8")) if kg_path.is_file() else {}
    ont_obj = json.loads(ont_path.read_text(encoding="utf-8")) if ont_path.is_file() else {}
    tr_obj = json.loads(tr_path.read_text(encoding="utf-8")) if tr_path.is_file() else {}
    kg_nodes_list = kg_obj.get("nodes", [])
    kg_connected = sum(1 for n in kg_nodes_list if int(n.get("degree") or 0) > 0)
    kg_total_nodes = len(kg_nodes_list)
    # Use the latest published month. Missing observations are never drawn as zero.
    monitor = json.loads((DATA / "econ" / "power-economy-monitor.json").read_text(encoding="utf-8"))
    periods = monitor["monthlyMainTable"]["periods"]
    monthly = sorted((p for p in periods if p.get("periodType") == "monthly"
                      and re.fullmatch(r"\d{4}-\d{2}", p["periodId"]) and isinstance(p.get("totalYiKWh"), (int, float))),
                     key=lambda p: p["periodId"])
    pulse = None
    if monthly:
        m = monthly[-1]
        sectors = {s["id"]: s for s in m["sectors"]}
        selected = [("全社会用电量", "total"), ("第二产业", "secondary"),
                    ("第三产业", "tertiary"), ("城乡居民生活", "residential")]
        rows = []
        for label, key in selected:
            r = sectors.get(key, {})
            rows.append({"name": label, "value": r.get("yiKWh"), "rate": r.get("yoyPct"), "pull": r.get("pullPp")})
        period = m["periodId"]
        ytd = next((p for p in periods if p.get("periodId") == period[:4] + "-01_" + period[5:]), {})
        pulse = {"label": m["periodLabel"].split("（")[0], "rows": rows,
                 "primary": sectors.get("primary", {}).get("pullPp"), "sourceTitle": m["sourceName"],
                 "source": m["sourceUrl"], "date": m["publishDate"], "ytd": ytd.get("totalYoYPct")}
    meta_stats = {
        "economicPulse": pulse,
        "kgNodes": kg_total_nodes,
        "kgConnectedNodes": kg_connected,
        "kgIsolatedNodes": max(0, kg_total_nodes - kg_connected),
        "kgEdges": len(kg_obj.get("edges", [])),
        "ontologyCategories": len(ont_obj.get("categorySummary") or ont_obj.get("entities") or {}),
        "ontologyEntities": int(ont_obj.get("totalEntities") or kg_total_nodes),
        "digestDays": len(digest_days),
        "digestItems": total_dg_items,
        "digestSpanCalendarDays": span_cal_days,
        "digestCoveragePct": cov_pct,
        "policiesTotal": len(raw_full["policies"].get("items", [])),
        "policiesReviewed": sum(1 for p in raw_full["policies"].get("items", []) if p.get("reviewStatus") == "reviewed"),
        "viewsTotal": len(views.get("views", [])),
        "trendsCards": len(tr_obj.get("cards", [])),
        "knowledgeTerms": len(json.loads((DATA / "knowledge" / "core-terms.json").read_text(encoding="utf-8")).get("terms", [])) if (DATA / "knowledge" / "core-terms.json").is_file() else 30,
        "knowledgeMechanisms": len(json.loads((DATA / "knowledge" / "mechanism-cards.json").read_text(encoding="utf-8")).get("cards", [])) if (DATA / "knowledge" / "mechanism-cards.json").is_file() else 15,
        "knowledgeTables": len(json.loads((DATA / "knowledge" / "empirical-tables.json").read_text(encoding="utf-8")).get("tables", [])) if (DATA / "knowledge" / "empirical-tables.json").is_file() else 3,
        "knowledgeCases": 250,
        "releaseCalendarItems": len(json.loads((DATA / "calendar" / "release-calendar.json").read_text(encoding="utf-8")).get("items", [])) if (DATA / "calendar" / "release-calendar.json").is_file() else 35,
        "releaseCalendarPending": sum(1 for x in (json.loads((DATA / "calendar" / "release-calendar.json").read_text(encoding="utf-8")).get("items", []) if (DATA / "calendar" / "release-calendar.json").is_file() else []) if x.get("windowStatus") in {"in_window_pending", "overdue_pending"}),
        "primarySourceSites": len(json.loads((DATA / "sources" / "primary-sources-directory.json").read_text(encoding="utf-8")).get("sites", [])) if (DATA / "sources" / "primary-sources-directory.json").is_file() else 84,
        "domesticPlans": len(json.loads((DATA / "planning" / "domestic-plans.json").read_text(encoding="utf-8")).get("ledgers", [])) if (DATA / "planning" / "domestic-plans.json").is_file() else 19,
        "internationalPlans": len(json.loads((DATA / "planning" / "international-plans.json").read_text(encoding="utf-8")).get("plans", [])) if (DATA / "planning" / "international-plans.json").is_file() else 42,
        "econProducts": len(json.loads((DATA / "econ" / "power-economy-monitor.json").read_text(encoding="utf-8")).get("industrialProductsComparison", {}).get("products", [])) if (DATA / "econ" / "power-economy-monitor.json").is_file() else 12,
        "econEmergingSubsectors": len(json.loads((DATA / "econ" / "power-economy-monitor.json").read_text(encoding="utf-8")).get("emergingSubsectorsTable", {}).get("subsectors", [])) if (DATA / "econ" / "power-economy-monitor.json").is_file() else 6,
        "monthlyBriefsCount": len(json.loads((DATA / "briefs" / "monthly-power-econ-briefs.json").read_text(encoding="utf-8")).get("briefs", [])) if (DATA / "briefs" / "monthly-power-econ-briefs.json").is_file() else 0,
        "monthlyBriefLatestMonth": json.loads((DATA / "briefs" / "monthly-power-econ-briefs.json").read_text(encoding="utf-8")).get("latestMatchedMonth") if (DATA / "briefs" / "monthly-power-econ-briefs.json").is_file() else None,
        "shortTermReports": len(json.loads((DATA / "short-term" / "short-term-reports.json").read_text(encoding="utf-8")).get("reports", [])) if (DATA / "short-term" / "short-term-reports.json").is_file() else 0,
        "weeklyBriefsCount": len(json.loads((DATA / "briefs" / "weekly-reference-briefs.json").read_text(encoding="utf-8")).get("briefs", [])) if (DATA / "briefs" / "weekly-reference-briefs.json").is_file() else 0,
        "specialBriefsCount": len(json.loads((DATA / "briefs" / "special-research-reports.json").read_text(encoding="utf-8")).get("briefs", [])) if (DATA / "briefs" / "special-research-reports.json").is_file() else 0,
        "weeklyAntiOmissionPending": json.loads((DATA / "briefs" / "weekly-reference-briefs.json").read_text(encoding="utf-8")).get("antiOmissionPendingCount") if (DATA / "briefs" / "weekly-reference-briefs.json").is_file() else None,
        "weatherMonthlyRows": int(json.loads((DATA / "weather" / "latest.json").read_text(encoding="utf-8")).get("monthlyCsvRowCount", 6048)) if (DATA / "weather" / "latest.json").is_file() else 6048,
        "weatherHistoryStartYm": "1991-01",
        "dualScaleForecastRegions": len(json.loads((DATA / "forecast" / "dual-scale-forecast-benchmarks.json").read_text(encoding="utf-8")).get("regionsMidLong", [])) if (DATA / "forecast" / "dual-scale-forecast-benchmarks.json").is_file() else 0,
    }

    # Keep 31-province multi-dimensional supply-demand atlas summary synced
    import build_provincial_atlas_summary
    build_provincial_atlas_summary.main()
    from annual_review import build as build_annual_review
    build_annual_review()

    def _lead_snippet(txt, lim=126):
        t = str(txt or "").strip()
        return (t[:lim] + "…") if len(t) > lim else t

    from decision_readings import compose, digest as decision_digest, input_hashes
    decision_notes = compose()

    def reading_lead(uid, default):
        note = decision_notes.get(uid)
        return '审校稿待复核｜' + note['title'] + '。' + note['limit'] if note else default

    sp_list = []
    if (DATA / "briefs" / "special-research-reports.json").is_file():
        sp_obj = json.loads((DATA / "briefs" / "special-research-reports.json").read_text(encoding="utf-8"))
        for b in (sp_obj.get("briefs") or sp_obj.get("reports") or [])[:4]:
            secs = b.get("sections") or []
            lead = b.get("executiveSummary") or (secs[0].get("paragraphs", [""])[0] if secs else "")
            sp_list.append({
                "id": b["briefId"],
                "issue": b.get("issueCode", ""),
                "title": b.get("periodTitle", ""),
                "lead": _lead_snippet(lead, 128),
            })

    per_list = []
    if (DATA / "briefs" / "monthly-power-econ-briefs.json").is_file():
        mo_obj = json.loads((DATA / "briefs" / "monthly-power-econ-briefs.json").read_text(encoding="utf-8"))
        for b in (mo_obj.get("briefs") or [])[:2]:
            tk = (b.get("keyTakeaways") or b.get("coreTakeaways") or b.get("highlights") or [""])[0]
            per_list.append({
                "id": b["briefId"],
                "tag": "月度电经耦合简报",
                "date": b.get("compiledDate", ""),
                "title": b.get("periodTitle", ""),
                "lead": _lead_snippet(reading_lead(b["briefId"], tk), 118),
            })
    if (DATA / "briefs" / "weekly-reference-briefs.json").is_file():
        wk_obj = json.loads((DATA / "briefs" / "weekly-reference-briefs.json").read_text(encoding="utf-8"))
        for b in (wk_obj.get("briefs") or [])[:2]:
            tk = (b.get("keyTakeaways") or b.get("coreTakeaways") or b.get("highlights") or ["本期详见周报及所列统计窗口。"])[0]
            per_list.append({
                "id": b["briefId"],
                "tag": "每周参阅周报",
                "date": b.get("compiledDate", ""),
                "title": b.get("periodTitle") or b.get("title") or b.get("issueCode", ""),
                "lead": _lead_snippet(tk, 118),
            })

    st_list = []
    if (DATA / "short-term" / "short-term-reports.json").is_file():
        st_obj = json.loads((DATA / "short-term" / "short-term-reports.json").read_text(encoding="utf-8"))
        for r in (st_obj.get("reports") or [])[:6]:
            st_list.append({
                "id": r["id"],
                "region": r.get("regionName") or r.get("region") or "区域保供",
                "title": r.get("title", ""),
                "lead": _lead_snippet(reading_lead(r["id"], r.get("headlineJudgment") or r.get("summary") or ""), 115),
            })

    econ_file = DATA / 'econ' / 'power-economy-monitor.json'
    monitor = json.loads(econ_file.read_text('utf-8')) if econ_file.is_file() else {}
    from weekly_reading import reading_notes
    from south_monthly import compile_study
    from forecast_replay import build_monthly_replay
    from crude_imports import validate_topic
    build_monthly_replay()  # independent, lazy file; never register or overwrite a dated issue here
    oil_topic = next((t for t in hotspots['topics'] if t['id']=='hormuz-2026'), None)
    snapshot_contents = {
        'southMonthly': compile_study(monitor),
        'weeklyReadingNotes': reading_notes(),
        'decisionReadings': decision_notes,
        'decisionDigest': decision_digest(decision_notes),
        'decisionSources': input_hashes(),
        'crudeImports': validate_topic(oil_topic) if oil_topic else None,
        'homeDemand': home_demand(monitor, monthly[-1]["periodId"] if monthly else None),
        "metaStats": meta_stats,
        "toolUsage": json.loads((DATA / "knowledge" / "tool-usage.json").read_text(encoding="utf-8")),
        "flagshipBriefs": {
            "specials": sp_list,
            "periodic": per_list,
            "shortTerm": st_list,
        },
        "policies": _build_policies_stub(raw_full["policies"], policies_hash),
        "energy": _pack_energy(raw_full["energy"]),
        "provinces": raw_full["provinces"],
        "hotspots": hotspots,
        "digest": digest_stub,
        "views": _build_views_stub(views, views_hash),
    }

    text = _safe_json_text(snapshot_contents)
    path = DATA / "snapshot.js"
    path.write_text("window.LabIntelData=" + text + ";\n" + CHUNK_LOADER_JS, encoding="utf-8")
    snap_kb = path.stat().st_size / 1024
    pol_kb = (CHUNKS / "policies.json").stat().st_size / 1024
    vw_kb = (CHUNKS / "views.json").stat().st_size / 1024
    from build_rag_corpus import build_rag_corpus
    build_rag_corpus()
    print(
        f"snapshot.js={snap_kb:.1f} KB (chunks: policies={pol_kb:.1f} KB, views={vw_kb:.1f} KB) | "
        f"{len(raw_full['policies']['items'])} policies, "
        f"{len(raw_full['energy']['series'])} international/domestic series, "
        f"{len(raw_full['provinces']['series'])} provincial series, "
        f"{len(hotspots['topics'])} hotspot topics, {len(digest['days'])} digest days, "
        f"{len(views['views'])} views ({len(views.get('reports', []))} reports, {len(views.get('comparisons', []))} comparisons)"
    )


if __name__ == "__main__":
    build()
