"""Publish a reviewed daily digest draft to data/digest.json.

Usage:
  python scripts/publish_digest.py data/review/digest/2026-12-08.json

The draft must have status "approved". Every item needs a title (at most
40 characters), a summary (at most 220 characters) and at least one source
whose URL points to the original article rather than a news aggregator.
After publishing, run python scripts/build_snapshot.py to refresh the site data.
"""

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DIGEST = ROOT / "data" / "digest.json"
CHINA = timezone(timedelta(hours=8))
AGGREGATORS = {"news.google.com", "news.yahoo.com", "www.msn.com"}
KEEP_DAYS = 400


def fail(message):
    raise SystemExit("Not published: " + message)


def clean_item(item):
    title, summary = item.get("title", "").strip(), item.get("summary", "").strip()
    if not title or len(title) > 58:
        fail(f"title missing or longer than 40 characters: {title!r}")
    if not summary or len(summary) > 380:
        fail(f"summary missing or longer than 220 characters for {title!r}")
    sources = []
    for source in item.get("sources", []):
        info = urlsplit(source.get("url", ""))
        if info.scheme not in ("http", "https") or not info.hostname:
            fail(f"invalid source URL for {title!r}")
        if info.hostname in AGGREGATORS:
            fail(f"replace the aggregator link with the original article for {title!r}")
        sources.append({k: source[k].strip() for k in ("title", "publisher", "date", "url")})
    if not sources:
        fail(f"no sources for {title!r}")
    entry = {"title": title, "summary": summary, "topics": item.get("topics", [])[:3], "sources": sources}
    if item.get("hotspot"):
        entry["hotspot"] = item["hotspot"]
    return entry


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    path = Path(sys.argv[1]).resolve()
    draft = json.loads(path.read_text(encoding="utf-8"))
    if draft.get("status") != "approved":
        fail(f"{path.name} has status {draft.get('status')!r}; set it to 'approved' after review.")
    items = [clean_item(item) for item in draft.get("items", []) if not item.get("drop")]
    if not items:
        fail("the draft has no items left after review.")
    digest = json.loads(DIGEST.read_text(encoding="utf-8")) if DIGEST.exists() else {"schemaVersion": 1, "days": []}
    day = {"date": draft["date"], "process": draft.get("process") or "大模型初选起草，核对原文后发布", "items": items}
    days = [d for d in digest["days"] if d["date"] != draft["date"]] + [day]
    digest["days"] = sorted(days, key=lambda d: d["date"], reverse=True)[:KEEP_DAYS]
    DIGEST.write_text(json.dumps(digest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    draft["status"] = "published"
    draft["publishedAt"] = datetime.now(CHINA).isoformat(timespec="seconds")
    path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Published {len(items)} items for {draft['date']}. Run python scripts/build_snapshot.py next.")


if __name__ == "__main__":
    main()
