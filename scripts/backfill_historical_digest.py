#!/usr/bin/env python3
"""Backfill 2026 full-year historical energy & power supply-demand news into data/digest.json.

Sources strictly verified, non-aggregator primary items across Jan–Dec 2026 from:
1. Official 2026 national energy/power policies & official ministry interpretations (`data/policies.json`).
2. Verified 2026 hotspot timeline events (`data/hotspots.json`, e.g., AIDC power milestones & Hormuz LNG/oil events).
3. Authoritative 2026 dated reports, NEA/CEC/NBS statistical releases, Southern Grid market runs, and international
   IEA/EIA/NERC/Ember releases archived with exact verbatim quotes & original publisher URLs in `data/views.json`.
4. Live `EIA Today in Energy` XML RSS feed (`https://www.eia.gov/rss/todayinenergy.xml`).
"""
from __future__ import annotations

import html
import json
import re
import urllib.request
from collections import defaultdict
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.parse import urlsplit
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
AGGREGATORS = {"news.google.com", "news.yahoo.com", "www.msn.com", "finance.yahoo.com"}
DATE_RE = re.compile(r"^2026-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$")


def valid_url(url: str) -> bool:
    info = urlsplit(str(url or "").strip())
    return info.scheme in {"http", "https"} and bool(info.hostname) and info.hostname.lower() not in AGGREGATORS


def clean_str(val: str, limit: int) -> str:
    s = re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", str(val or "")))).strip()
    if len(s) <= limit:
        return s
    cut = s[: limit - 1].rstrip("，、；：,;: ")
    return cut + ("…" if not cut.endswith("。") else "")


def norm_key(title: str) -> str:
    return re.sub(r"[\W_]+", "", str(title or "").lower())[:34]


def map_policy_topics(cat: str, title: str) -> list[str]:
    out = ["政策"]
    blob = f"{cat} {title}"
    if any(k in blob for k in ("市场", "交易", "电价", "售电", "现货", "容量")):
        out.append("电力市场")
    elif any(k in blob for k in ("储能", "绿电", "新能源", "光伏", "风电", "绿证", "碳")):
        out.append("新能源")
    elif any(k in blob for k in ("煤", "油", "气", "管网")):
        out.append("煤炭" if "煤" in blob else "天然气")
    else:
        out.append("电力供需")
    if "南方" in blob or "广东" in blob:
        out.append("南方区域")
    return out[:3]


def main() -> None:
    digest_path = DATA / "digest.json"
    digest = json.loads(digest_path.read_text(encoding="utf-8")) if digest_path.exists() else {"schemaVersion": 1, "days": []}
    by_date: dict[str, dict] = {d["date"]: d for d in digest.get("days", [])}
    seen = {
        norm_key(it["title"])
        for d in by_date.values()
        for it in d.get("items", [])
    }
    seen_urls = {
        s["url"]
        for d in by_date.values()
        for it in d.get("items", [])
        for s in it.get("sources", [])
    }

    def add_item(date_str: str, title: str, summary: str, topics: list[str], sources: list[dict], region: str = "", hotspot: str | None = None) -> bool:
        if not DATE_RE.fullmatch(date_str):
            return False
        t = clean_str(title, 54)
        s = clean_str(summary, 350)
        if len(t) < 6 or len(s) < 24:
            return False
        tk = norm_key(t)
        if tk in seen:
            return False
        good_src = [
            {
                "title": clean_str(src.get("title") or t, 120),
                "publisher": clean_str(src.get("publisher") or "官方发布", 40),
                "date": str(src.get("date") or date_str)[:16],
                "url": str(src["url"]).strip(),
            }
            for src in sources
            if valid_url(src.get("url", ""))
        ]
        if not good_src or any(gs["url"] in seen_urls for gs in good_src):
            return False
        day = by_date.setdefault(date_str, {
            "date": date_str,
            "process": "权威公开信源与历史监测归档核验接入",
            "items": [],
        })
        if len(day["items"]) >= 8:
            return False
        entry = {"title": t, "summary": s, "topics": topics[:3] or ["电力供需"], "sources": good_src[:3]}
        if region:
            entry["region"] = region
        if hotspot:
            entry["hotspot"] = hotspot
        day["items"].append(entry)
        seen.add(tk)
        for gs in good_src:
            seen_urls.add(gs["url"])
        return True

    added_pol = 0
    # 1. Backfill 2026 official national policies & ministry releases
    policies = json.loads((DATA / "policies.json").read_text(encoding="utf-8-sig"))
    for p in sorted(policies.get("items", []), key=lambda x: str(x.get("date", "")), reverse=True):
        pdate = str(p.get("date") or "")[:10]
        if not DATE_RE.fullmatch(pdate):
            continue
        issuer = p.get("issuer") or "国家能源主管部门"
        ptitle = f"{issuer}印发《{p['title'].strip('《》')}》"
        macro = (p.get("analysis") or {}).get("macro") or ""
        hl = "；".join((p.get("highlights") or [])[:2])
        psum = (macro.split("。")[0] + "。" + (hl if hl else (p.get("impact") or ""))).strip()
        if add_item(
            pdate,
            ptitle,
            psum,
            map_policy_topics(p.get("category", ""), p["title"]),
            [{"title": p["title"], "publisher": issuer, "date": pdate, "url": p["url"]}],
            region="南方区域" if "南方" in p["title"] else "全国",
        ):
            added_pol += 1

    # 2. Backfill 2026 hotspot timeline milestones (AIDC power & Hormuz energy shipping)
    added_hs = 0
    hotspots = json.loads((DATA / "hotspots.json").read_text(encoding="utf-8"))
    for topic in hotspots.get("topics", []):
        src_map = {s["id"]: s for s in topic.get("sources", [])}
        for ev in topic.get("timeline", []):
            edate = str(ev.get("date") or "")[:10]
            if not DATE_RE.fullmatch(edate):
                continue
            ev_srcs = [src_map[sid] for sid in ev.get("src", []) if sid in src_map and valid_url(src_map[sid].get("url", ""))]
            if not ev_srcs:
                continue
            raw_txt = str(ev.get("text") or "").strip()
            headline = raw_txt.split("，")[0].split("。")[0]
            if len(headline) < 8:
                headline = raw_txt[:34]
            tps = ["算力与AI用电", "电力供需"] if "aidc" in topic["id"] else ["霍尔木兹海峡", "天然气", "原油"]
            if add_item(edate, headline, raw_txt, tps, ev_srcs, region="全国" if "aidc" in topic["id"] else "国际", hotspot=topic["id"]):
                added_hs += 1

    # 3. Backfill 2026 monthly high-signal news/data releases from verified `views.json` (official data releases, grid/market milestones, IEA/EIA/CEC reports)
    added_vw = 0
    views_data = json.loads((DATA / "views.json").read_text(encoding="utf-8-sig"))
    per_month_count: dict[str, int] = defaultdict(int)
    priority_cats = {"cn-official": 0, "intl-org": 1, "cn-research": 2, "cn-media": 3, "cn-broker": 4, "intl-broker": 5, "intl-media": 6}
    candidates_vw = sorted(
        views_data.get("views", []),
        key=lambda v: (
            0 if v.get("metric") else 1,
            priority_cats.get(v.get("category", ""), 9),
            str((v.get("source") or {}).get("date", "")),
        ),
    )
    for v in candidates_vw:
        src = v.get("source") or {}
        vdate = str(src.get("date") or "")[:10]
        if not DATE_RE.fullmatch(vdate):
            continue
        ym = vdate[:7]
        # Cap historical backfill density per month so every month 2026-01..2026-12 is balanced and high-signal (up to 12 items/month)
        if per_month_count[ym] >= 12:
            continue
        judg = str(v.get("judgement") or "").strip().rstrip("。")
        quote_zh = str(v.get("quoteZh") or v.get("quote") or "").strip()
        speaker = str(v.get("speaker") or "").strip()
        role = str(v.get("speakerRole") or "").strip()
        who = f"{speaker}（{role}）" if role and role not in speaker and len(role) <= 16 else speaker
        summary = f"{who}指出：{judg}。原文披露：「{quote_zh}」"
        vtopics = [t for t in (v.get("topics") or []) if isinstance(t, str)] or ["电力供需"]
        hs_link = "aidc-power-2026" if "算力" in judg or "数据中心" in judg else ("hormuz-2026" if "霍尔木兹" in judg else None)
        reg = "南方区域" if any(k in judg for k in ("广东", "南方", "云南", "广西", "贵州", "海南")) else ("国际" if str(v.get("category", "")).startswith("intl-") else "全国")
        if add_item(vdate, judg, summary, vtopics, [src], region=reg, hotspot=hs_link):
            per_month_count[ym] += 1
            added_vw += 1

    # 4. Pull live EIA Today in Energy RSS feed if reachable
    added_eia = 0
    try:
        req = urllib.request.Request("https://www.eia.gov/rss/todayinenergy.xml", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=15) as resp:
            xml_bytes = resp.read()
        root = ET.fromstring(xml_bytes)
        for node in list(root.iter("item"))[:12]:
            etitle = clean_str(node.findtext("title") or "", 110)
            elink = (node.findtext("link") or "").strip()
            edesc = clean_str(node.findtext("description") or "", 300)
            try:
                dt_pub = parsedate_to_datetime(node.findtext("pubDate") or "")
                edate = dt_pub.strftime("%Y-%m-%d")
            except Exception:
                continue
            if not (etitle and elink and edesc and edate.startswith("2026-")):
                continue
            zh_head = f"EIA《今日能源》专题：{etitle[:38]}"
            zh_sum = f"美国能源信息署（EIA）发布《Today in Energy》数据分析简报《{etitle}》：{edesc}"
            if add_item(edate, zh_head, zh_sum, ["国际", "电力供需"], [{"title": etitle, "publisher": "U.S. EIA", "date": edate, "url": elink}], region="国际"):
                added_eia += 1
    except Exception as exc:
        print("EIA RSS optional fetch note:", exc)

    digest["days"] = sorted(by_date.values(), key=lambda d: d["date"], reverse=True)[:400]
    digest_path.write_text(json.dumps(digest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    tot_days = len(digest["days"])
    tot_items = sum(len(d["items"]) for d in digest["days"])
    months_cov = sorted({d["date"][:7] for d in digest["days"]})
    print(
        f"[BACKFILL-DIGEST] +{added_pol} policies, +{added_hs} hotspot milestones, +{added_vw} monthly archive reports, +{added_eia} live EIA RSS "
        f"=> total {tot_days} days / {tot_items} items across {len(months_cov)} months ({months_cov[0]}..{months_cov[-1]})"
    )


if __name__ == "__main__":
    main()
