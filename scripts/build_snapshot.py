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


def build():
    contents = {}
    for key in ("policies", "energy", "provinces"):
        data = json.loads((DATA / (key + ".json")).read_text(encoding="utf-8-sig"))
        validate(key, data)
        contents[key] = data
    text = json.dumps(contents, ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    text = text.replace("<", r"\u003c").replace("\u2028",r"\u2028").replace("\u2029",r"\u2029")
    path = DATA / "snapshot.js"
    path.write_text("window.LabIntelData=" + text + ";\n", encoding="utf-8")
    print(f"{len(contents['policies']['items'])} policies, "
          f"{len(contents['energy']['series'])} international/domestic series, "
          f"{len(contents['provinces']['series'])} provincial series")


if __name__ == "__main__":
    build()
