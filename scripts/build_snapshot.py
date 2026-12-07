"""Validate the public datasets and serialize a single offline-capable browser snapshot."""
import json
import math
import re
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
DATE = re.compile(r"^\d{4}(?:-\d{2}(?:-\d{2})?)?$")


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
            check(bool(DATE.fullmatch(p["period"])) and isinstance(p["value"], (int,float))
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
            check(chart["type"] in {"line", "yoy"} and chart.get("series"), f"hotspots: chart {chart.get('id')}")
            for series in chart["series"]:
                check(re.fullmatch(r"(lab:[A-Z]\d{7}|intel:[a-z0-9-]+)", series["src"]), series["src"])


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
    text = json.dumps(contents, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    text = text.replace("<", r"\u003c").replace("\u2028",r"\u2028").replace("\u2029",r"\u2029")
    path = DATA / "snapshot.js"
    path.write_text("window.LabIntelData=" + text + ";\n", encoding="utf-8")
    print(f"{len(contents['policies']['items'])} policies, "
          f"{len(contents['energy']['series'])} international/domestic series, "
          f"{len(contents['provinces']['series'])} provincial series, "
          f"{len(hotspots['topics'])} hotspot topics, {len(digest['days'])} digest days")


if __name__ == "__main__":
    build()
