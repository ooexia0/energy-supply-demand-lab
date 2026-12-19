"""Build the public overview digest from released evidence. Never reads user sessions."""
import argparse
from datetime import date, datetime, timedelta, timezone
import hashlib
import json
import os
from pathlib import Path
import re
import tempfile
from urllib.parse import urlsplit

if __package__:
    from . import deepseek_engine as engine, overview_deepseek as ai
    from .overview_signals import build_pool
else:
    import deepseek_engine as engine
    import overview_deepseek as ai
    from overview_signals import build_pool

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = Path("assets/public-data/overview-brief.json")
BEIJING = timezone(timedelta(hours=8))
FIELDS = ("id", "kind", "region", "date", "title", "fact", "attention", "source",
          "url", "route", "published", "reviewOn", "eventDate", "planned", "status", "window")
TEMPLATE = "overview-v1"


def encode(obj):
    return json.dumps(obj, ensure_ascii=False, sort_keys=True, allow_nan=False,
                      separators=(",", ":")).encode("utf-8")


def clean_pool(raw):
    """Do not transport collector-specific metadata, private fields or provisional leads."""
    today = date.fromisoformat(raw["asOf"])
    rows = []
    seen = set()
    for source in raw["items"]:
        item = {k: source[k].strip() for k in FIELDS if isinstance(source.get(k), str)}
        if not all(item.get(k) for k in ("id", "date", "kind", "title", "fact", "attention", "route")):
            continue
        if item["id"] in seen or not re.fullmatch(r"[A-Za-z0-9_-]{1,80}", item["id"]):
            continue
        if item["kind"] in ("待核", "线索") or item["route"].startswith("#hotspot/review"):
            continue
        if not re.fullmatch(r"#[a-zA-Z0-9/_.?=&%~-]+", item["route"]):
            continue
        try:
            day = date.fromisoformat(item["date"])
            disclosed = date.fromisoformat(item.get("published") or item["date"])
            if disclosed > today:
                continue
            if item["kind"] == "复核":
                if item.get("reviewOn") != item["date"] or day > today + timedelta(days=7):
                    continue
            elif day > today or day < today - timedelta(days=29):
                continue
            url = urlsplit(item.get("url", ""))
            if item.get("url") and (url.scheme != "https" or not url.hostname or url.username or url.password):
                continue
        except ValueError:
            continue
        item["priority"] = int(source.get("priority", 0))
        item["region"] = item.get("region") or "全国"
        seen.add(item["id"])
        rows.append(item)
    return {"asOf": today.isoformat(), "items": rows[:45]}


def fingerprint(pool):
    # Include both model and prompt changes, and same-day corrections as well as new dates.
    h = hashlib.sha256(encode([TEMPLATE, engine.get_scenario_settings("daily_digest")[0], pool]))
    h.update(Path(ai.__file__).read_bytes())
    return h.hexdigest()


def shortlist(rows, chosen=()):
    """Balance immediate developments, rule changes and follow-up work."""
    out = []
    def pick(row):
        if row and row["id"] not in out:
            out.append(row["id"])
    for uid in chosen:
        pick(next((r for r in rows if r["id"] == uid), None))
    for test in (lambda x: x["kind"] not in ("政策", "复核") and x.get("window") != "30d",
                 lambda x: x["kind"] == "政策",
                 lambda x: x["kind"] == "项目" and x.get("window") != "30d",
                 lambda x: x["kind"] == "复核",
                 lambda x: x["kind"] == "项目"):
        pick(next((r for r in rows if test(r)), None))
    for row in rows:
        if row["kind"] != "复核":
            pick(row)
    for row in rows:
        pick(row)
    return out[:10]


def assemble(pool, tag, ai_result=None):
    rows = pool["items"]
    summary = ai_result or {"headline": "", "highlights": []}
    matches = {h["id"]: h for h in summary["highlights"]}
    order = shortlist(rows, matches)
    published = [r["date"] for r in rows if r["kind"] != "复核"]
    return {"version": 1, "asOf": pool["asOf"], "latest": max(published, default=""),
            "inputHash": tag, "method": "deepseek" if matches else "rules",
            "summary": summary, "ticker": order, "items": rows}


def atomic_write(path, doc):
    payload = encode(doc) + b"\n"
    if path.exists() and path.read_bytes() == payload:
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode="wb", dir=path.parent, suffix=".tmp", delete=False) as out:
        tmp = Path(out.name)
        out.write(payload)
    try:
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def generate(root, as_of, *, deepseek=False, force=False, output=None):
    pool = clean_pool(build_pool(root, as_of))
    path = output or root / OUTPUT
    tag = fingerprint(pool)
    if path.is_file():
        try:
            old = json.loads(path.read_bytes())
            if old.get("asOf", "") > as_of:
                raise RuntimeError("拒绝用较早的总览替换较新资料。")
            if not force and old.get("inputHash") == tag and old.get("method") == "deepseek":
                doc = assemble(pool, tag, ai.validate_brief(old["summary"], pool))
                atomic_write(path, doc)
                return doc, "cached"
        except (OSError, ValueError, KeyError, TypeError, AttributeError, ai.OverviewAIError):
            pass
    # Write a dated, rules-only version first. A bad response or timeout cannot freeze alerts.
    plain = assemble(pool, tag)
    atomic_write(path, plain)
    if not deepseek or not pool["items"] or not os.environ.get("DEEPSEEK_API_KEY", "").strip():
        return plain, "rules"
    if os.getenv("DEEPSEEK_ENFORCE_OFFPEAK", "").lower() in ("1", "true", "yes"):
        if not engine.get_deepseek_pricing_window()["isOffPeak"]:
            return plain, "outside-window"
    try:
        result = ai.validate_brief(ai.enhance(pool), pool)
        doc = assemble(pool, tag, result)
        atomic_write(path, doc)
        return doc, "generated"
    except Exception:
        # Never print a network exception, credentials or a raw model reply in CI.
        return plain, "verified-fallback"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--as-of", default=datetime.now(BEIJING).date().isoformat())
    parser.add_argument("--deepseek", action="store_true", help="使用已有环境变量，默认离线生成")
    parser.add_argument("--force", action="store_true", help="忽略已核验的同版缓存")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    doc, state = generate(ROOT, date.fromisoformat(args.as_of).isoformat(), deepseek=args.deepseek,
                          force=args.force, output=args.output)
    print(f"总览 {doc['asOf']} | {len(doc['items'])} 条 | {state}")
    if state == "verified-fallback":
        print("::warning::DeepSeek 生成或核验未通过，已保留当期规则筛选结果。")


if __name__ == "__main__":
    main()
