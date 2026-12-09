"""Validate the public datasets and serialize a single offline-capable browser snapshot."""
import json
import math
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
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
            check(text_ok(item.get("title"), 40) and text_ok(item.get("summary"), 220), f"digest: item in {day['date']}")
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


def build():
    contents = {}
    for key in ("policies", "energy", "provinces"):
        data = json.loads((DATA / (key + ".json")).read_text(encoding="utf-8-sig"))
        validate(key, data)
        contents[key] = data
    hotspots = json.loads((DATA / "hotspots.json").read_text(encoding="utf-8-sig"))
    validate_hotspots(hotspots)
    contents["hotspots"] = hotspots
    digest = json.loads((DATA / "digest.json").read_text(encoding="utf-8-sig"))
    validate_digest(digest)
    contents["digest"] = digest
    views_path = DATA / "views.json"
    if views_path.exists():
        views = json.loads(views_path.read_text(encoding="utf-8-sig"))
        validate_views(views)
        contents["views"] = views
    else:
        views = {"views": [], "reports": [], "comparisons": []}
    text = json.dumps(contents, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    text = text.replace("<", r"\u003c").replace("\u2028", r"\u2028").replace("\u2029", r"\u2029")
    path = DATA / "snapshot.js"
    path.write_text("window.LabIntelData=" + text + ";\n", encoding="utf-8")
    print(f"{len(contents['policies']['items'])} policies, "
          f"{len(contents['energy']['series'])} international/domestic series, "
          f"{len(contents['provinces']['series'])} provincial series, "
          f"{len(hotspots['topics'])} hotspot topics, {len(digest['days'])} digest days, "
          f"{len(views['views'])} views ({len(views.get('reports', []))} reports, {len(views.get('comparisons', []))} comparisons)")


if __name__ == "__main__":
    build()
