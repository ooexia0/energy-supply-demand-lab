"""Publish a reviewed daily digest draft to data/digest.json.

Usage:
  python scripts/publish_digest.py data/review/digest/2026-12-08.json

The draft must have status "approved". Every item needs a title (at most
58 characters), a summary (at most 380 characters) and at least one source
whose URL points to the original article rather than a news aggregator.
After publishing, run python scripts/build_snapshot.py to refresh the site data.
"""

import json
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DIGEST = ROOT / "data" / "digest.json"
CHINA = timezone(timedelta(hours=8))
KEEP_DAYS = 400

AGGREGATORS = {
    "news.google.com",
    "news.yahoo.com",
    "www.msn.com",
    "finance.yahoo.com",
}

# Secondary commercial repost portals quarantined from automatic publication (A-6)
SECONDARY_REPOST_PORTALS = {
    "sohu.com",
    "sina.com.cn",
    "sina.cn",
    "163.com",
    "eastmoney.com",
    "10jqka.com.cn",
    "toutiao.com",
    "ixigua.com",
    "baijiahao.baidu.com",
    "mbd.baidu.com",
    "qq.com",
    "ifeng.com",
    "hexun.com",
    "jrj.com.cn",
    "cnfol.com",
    "xueqiu.com",
    "zaker.com",
    "36kr.com",
}

SECONDARY_PORTAL_NAME_RE = re.compile(
    r"(?:^|[·|\s(（/])(?:搜狐|新浪|网易|东方财富|财富号|同花顺|今日头条|百家号|腾讯新闻|腾讯网|企鹅号|凤凰网|凤凰财经|和讯网|金融界|中金在线|雪球)"
)


def _host_matches(host: str, domain_set: set[str]) -> bool:
    h = host.lower().strip(".")
    if not h:
        return False
    return any(h == d or h.endswith("." + d) for d in domain_set)


def is_secondary_repost_source(url: str, publisher: str = "") -> bool:
    try:
        info = urlsplit(str(url or "").strip())
    except ValueError:
        return False
    host = (info.hostname or "").lower()
    # mp.weixin.qq.com hosts first-party WeChat Official Account articles (e.g. TerraQuanta / Power Exchanges), distinct from Tencent News (news.qq.com / new.qq.com)
    if host != "mp.weixin.qq.com" and (_host_matches(host, AGGREGATORS) or _host_matches(host, SECONDARY_REPOST_PORTALS)):
        return True
    pub_clean = str(publisher or "").strip()
    if pub_clean and SECONDARY_PORTAL_NAME_RE.match(pub_clean):
        return True
    return False


def valid_pub_url(url: str, publisher: str = "") -> bool:
    if not isinstance(url, str) or not url or re.search(r"[\s\\]", url):
        return False
    try:
        info = urlsplit(url)
        if info.scheme not in {"http", "https"} or not info.hostname or info.username is not None:
            return False
        _ = info.port  # Reject malformed and out-of-range ports.
    except ValueError:
        return False
    return not is_secondary_repost_source(url, publisher)


def as_date(value):
    """Source dates may be ISO timestamps or local publication times in Beijing."""
    if not isinstance(value, str) or not re.match(r"^\d{4}-\d{2}-\d{2}(?:$|[ T])", value):
        return None
    try:
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return (parsed.astimezone(CHINA) if parsed.tzinfo else parsed).date()


def available_by(record, cutoff):
    """Check explicit version/release stamps in addition to the observation date."""
    for field in ("publishedAt", "publishedOn", "publishedDate", "availableAt", "availableDate", "availableOn",
                  "releaseDate", "releasedAt", "updated", "updatedAt", "reviewedOn", "reviewedAt", "revisionDate",
                  "revisedAt", "versionDate", "versionAt", "asOf", "generatedAt"):
        if field in record:
            value = as_date(record[field])
            if not value or value > cutoff:
                return False
    return True


def retained(item):
    return (isinstance(item, dict) and not item.get("drop") and not item.get("quarantineReason")
            and item.get("decision") in (None, "", "approved")
            and item.get("status") not in ("pending", "rejected", "quarantined", "withdrawn")
            and item.get("reviewStatus") not in ("pending", "rejected", "quarantined", "withdrawn"))


def eligible_sources(item, cutoff):
    """Never backfill missing publisher, title, publication date or URL from the draft."""
    if not retained(item) or not available_by(item, cutoff):
        return []
    sources = []
    for source in item.get("sources") or []:
        if not retained(source) or not available_by(source, cutoff):
            continue
        keys = ("title", "publisher", "date", "url")
        if not all(isinstance(source.get(k), str) and source[k].strip() for k in keys):
            continue
        clean = {k: source[k].strip() for k in keys}
        published = as_date(clean["date"])
        if published and published <= cutoff and valid_pub_url(clean["url"], clean["publisher"]):
            sources.append(clean)
    return sources


def build_overview_brief(items, day_date):
    """Compose only whole titles from retained, attributable items, in published order."""
    cutoff = as_date(day_date)
    if not cutoff:
        return ""
    titles = []
    for item in items:
        if not eligible_sources(item, cutoff) or not (item.get("summary") or "").strip():
            continue
        title = (item.get("title") or "").strip().rstrip("。；;")
        if not title or title in titles:
            continue
        if len("；".join(titles + [title])) + 1 > 240:
            break
        titles.append(title)
    return "；".join(titles) + "。" if titles else ""


def sync_hotspots(digest, hs_path):
    # Synchronize Hotspot Overview (`data/hotspots.json`) daily pulse & topic latest linked dates
    if hs_path.exists() and digest["days"]:
        hs = json.loads(hs_path.read_text(encoding="utf-8"))
        latest_d = digest["days"][0]
        brief_txt = build_overview_brief(latest_d.get("items", []), latest_d["date"])
        new_ov = {
            "date": latest_d["date"],
            "itemCount": len(latest_d.get("items", [])),
            "brief": brief_txt,
        }
        hs_changed = hs.get("dailyOverview") != new_ov
        hs["dailyOverview"] = new_ov
        for topic in hs.get("topics", []):
            tid = topic.get("id")
            newest_link = next(
                (d["date"] for d in digest["days"] if any(it.get("hotspot") == tid for it in d.get("items", []))),
                None,
            )
            if newest_link and topic.get("latestLinkedDate") != newest_link:
                topic["latestLinkedDate"] = newest_link
                hs_changed = True
        if hs_changed:
            hs_path.write_text(json.dumps(hs, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def fail(message):
    raise SystemExit("Not published: " + message)


def clean_item(item, cutoff=None):
    title, summary = (item.get("title") or "").strip(), (item.get("summary") or "").strip()
    if not title or len(title) > 58:
        fail(f"title missing or longer than 58 characters: {title!r}")
    if not summary or len(summary) > 380:
        fail(f"summary missing or longer than 380 characters for {title!r}")
    sources = eligible_sources(item, cutoff or datetime.now(CHINA).date())
    if not sources:
        fail(f"no valid original sources available by the cutoff for {title!r}")
    entry = {"title": title, "summary": summary, "topics": item.get("topics", [])[:3], "sources": sources}
    for field in ("hotspot", "region", "projectStage"):
        if item.get(field):
            entry[field] = item[field]
    return entry


def main():
    if len(sys.argv) != 2:
        raise SystemExit(__doc__)
    path = Path(sys.argv[1]).resolve()
    draft = json.loads(path.read_text(encoding="utf-8"))
    if draft.get("status") != "approved":
        fail(f"{path.name} has status {draft.get('status')!r}; set it to 'approved' after review.")
    cutoff = as_date(draft.get("date"))
    if not cutoff or cutoff.isoformat() != draft["date"] or cutoff > datetime.now(CHINA).date():
        fail("invalid or future digest date")
    items = [clean_item(item, cutoff) for item in draft.get("items", []) if retained(item)]
    if not items:
        fail("the draft has no items left after review.")
    digest = json.loads(DIGEST.read_text(encoding="utf-8")) if DIGEST.exists() else {"schemaVersion": 1, "days": []}
    existing = next((d for d in digest["days"] if d["date"] == draft["date"]), None)
    day = dict(existing or {"date": draft["date"], "process": draft.get("process") or "大模型初选起草，核对原文后发布"})
    # A supplement must not silently delete previously reviewed items or their annotations.
    merged = {item["title"]: item for item in day.get("items", [])}
    for item in items:
        merged[item["title"]] = {**merged.get(item["title"], {}), **item}
    day["items"] = list(merged.values())
    day["overviewBrief"] = build_overview_brief(day["items"], day["date"])
    if not day["overviewBrief"]:
        fail("no attributable overview remains after review")
    days = [d for d in digest["days"] if d["date"] != draft["date"]] + [day]
    digest["days"] = sorted(days, key=lambda d: d["date"], reverse=True)[:KEEP_DAYS]
    DIGEST.write_text(json.dumps(digest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    sync_hotspots(digest, DIGEST.with_name("hotspots.json"))
    draft["status"] = "published"
    draft["publishedAt"] = datetime.now(CHINA).isoformat(timespec="seconds")
    path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"Published {len(items)} items for {draft['date']}. Run python scripts/build_snapshot.py next.")


if __name__ == "__main__":
    main()
