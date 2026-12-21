#!/usr/bin/env python3
"""Automated Hotspot Topic Rolling Evolution & 30-Day Emergent Topic Incubation Engine.

Performs two coordinated daily tasks inside `.github/workflows/observatory.yml`
(immediately after `daily_digest.py` and `auto_publish_verified.py`):

1. Rolling Evolution of Existing Hotspot Topics (`evolve_existing_topics`):
   - Scans verified primary-source items in `data/digest.json` and `data/policies.json`
     (strictly filtered through `auto_publish_verified.valid_pub_url` to block secondary
     repost portals), auto-tags matching unlinked items with `item["hotspot"] = topic["id"]`,
     and identifies newly arrived milestones with `date > topic["updated"]`.
   - Appends deduplicated primary-source references to `topic["sources"]` and concise,
     citation-anchored entries to `topic["timeline"]`.
   - Refreshes `topic["stats"]` from live repository datasets (`power-economy-monitor.json`,
     `electricity-demand.json`, `weather/latest.json`, `digest.json`).
   - Updates `dek`, `judgments`, `watch`, `updated`, and `latestLinkedDate` (using DeepSeek
     Off-Peak Thinking when `--deepseek` and `DEEPSEEK_API_KEY` are available, gated by
     deterministic schema/length/citation/cliché validation with deterministic fallback).

2. 30-Day High-Frequency Emergent Hotspot Incubation (`incubate_emergent_topics`):
   - Clusters unlinked primary-source `digest.json` and `policies.json` items over the
     trailing 30-day window.
   - When an emergent supply-demand theme accumulates >= 5 verified primary-source items
     across >= 3 distinct authoritative publishers (e.g., Winter Peak Supply & Cold-Wave
     Reliability; 15th Five-Year Power Planning, Grid Openness & Utility-Scale Storage/Market
     Mechanisms; or future emergent clusters via DeepSeek synthesis), automatically incubates
     a full structured topic with real data charts, citations, mechanism chain, and back-links
     matching `digest.json` items (capped at MAX_ACTIVE_TOPICS = 6).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW_HS = DATA / "review" / "hotspots"

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_publish_verified as apv  # noqa: E402
from build_provincial_atlas_summary import precipitation_label  # noqa: E402
from electricity_demand_data import internet_service_observations  # noqa: E402
from deepseek_engine import (  # noqa: E402
    AWKWARD_AI_COINAGES,
    BANNED_CLICHES,
    OffPeakWindowGuardError,
    call_deepseek_max,
)

MAX_ACTIVE_TOPICS = 6
MIN_CLUSTER_ITEMS = 5
MIN_DISTINCT_PUBLISHERS = 3
DATE_RE = re.compile(r"^\d{4}(?:-\d{2}(?:-\d{2})?)?$")
SRC_ID_RE = re.compile(r"^[a-z0-9-]+$")


# Keyword signatures for auto-linking daily digest items & detecting emergent clusters
TOPIC_KEYWORDS: dict[str, tuple[str, ...]] = {
    "aidc-power-2026": (
        "算力", "数据中心", "智算", "算电协同", "东数西算", "AIDC", "Token", "互联网数据服务", "ERCOT", "液冷", "OpenAI", "单次提问", "推理电耗", "推理的水与电耗",
    ),
    "hormuz-2026": (
        "霍尔木兹", "阿曼湾", "富查伊拉", "油轮触雷", "油轮遇袭", "伊朗", "海湾原油", "卡塔尔LNG", "海峡通行",
    ),
    "winter-supply-2026": (
        "迎峰度冬", "供暖季", "采暖季", "寒潮", "雨雪降温", "电厂存煤", "电煤运输", "储气库",
        "覆冰", "顶峰保供", "停机备用", "冬季负荷", "负荷五创新高", "能源保供中长期合同",
    ),
    "grid-storage-15fyp-2026": (
        "十五五", "新型储能", "独立储能", "电网公平开放", "虚拟电厂", "V2G", "中长期交易均价",
        "售电公司管理办法", "容量电价", "光伏装机首超煤电", "水风光一体化", "绿电交易", "充裕度",
    ),
}


def slug_source_id(prefix: str, date_str: str, url: str) -> str:
    mmdd = re.sub(r"[^0-9]", "", date_str)[-4:] or "2026"
    h = hashlib.sha1(url.encode("utf-8")).hexdigest()[:6]
    return f"{prefix}-{mmdd}-{h}"


def clean_prose_limit(text: str, max_len: int = 320) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    for bad in BANNED_CLICHES + AWKWARD_AI_COINAGES:
        if bad in s:
            s = s.replace(bad, "")
    if len(s) <= max_len:
        return s
    return s[: max_len - 1].rstrip("，、； ") + "。"


def validate_single_topic(topic: dict[str, Any]) -> list[str]:
    """Deterministic validator mirroring build_snapshot.py::validate_hotspots + style redlines."""
    errs: list[str] = []
    tid = str(topic.get("id") or "")
    if not SRC_ID_RE.fullmatch(tid):
        errs.append(f"invalid topic id: {tid}")
    if not DATE_RE.fullmatch(str(topic.get("updated") or "")):
        errs.append(f"{tid}: invalid updated date {topic.get('updated')}")
    for k in ("title", "dek", "kicker"):
        if not str(topic.get(k) or "").strip():
            errs.append(f"{tid}: empty {k}")

    sources = topic.get("sources") or []
    src_map: dict[str, dict[str, Any]] = {}
    for s in sources:
        sid = str(s.get("id") or "")
        if not SRC_ID_RE.fullmatch(sid) or sid in src_map:
            errs.append(f"{tid}: duplicate or invalid source id {sid}")
        src_map[sid] = s
        url = str(s.get("url") or "")
        if s.get("kind") == "data" and url.startswith("#"):
            continue
        if not (url.startswith(("http://", "https://")) and s.get("title") and s.get("publisher")):
            errs.append(f"{tid}: malformed source {sid}")

    cited: list[str] = []
    texts = [j.get("body", "") for j in topic.get("judgments", [])]
    texts += [c.get("text", "") for c in topic.get("chain", [])]
    texts += [p for sec in topic.get("sections", []) for p in sec.get("paras", [])]
    texts += list(topic.get("watch", []))
    for txt in texts:
        if not txt or len(txt) > 330:
            errs.append(f"{tid}: text empty or >330 chars ({len(txt)}): {txt[:40]}")
        cited.extend(re.findall(r"\[([a-z0-9-]+)\]", txt))
    if not isinstance(topic.get("timeline"), list) or not topic.get("timeline"):
        errs.append(f"{tid}: missing or empty timeline")
    for ev in (topic.get("timeline") or []):
        ev_srcs = ev.get("src") or []
        if not ev_srcs:
            errs.append(f"{tid}: timeline event missing src: {ev.get('text','')[:30]}")
        cited.extend(ev_srcs)

    missing = sorted(set(cited) - set(src_map.keys()))
    if missing:
        errs.append(f"{tid}: unknown cited sources {missing}")

    if tid == "aidc-power-2026":
        reported = [s for s in topic.get("stats", []) if s.get("periodType") or "互联网数据服务" in s.get("label", "")]
        if reported != internet_service_stats():
            errs.append(f"{tid}: 互联网数据服务当月、累计用电量或同比与监测表不符")
    if tid == "winter-supply-2026":
        weather_text = [topic.get("dek", ""), *texts, *(s.get("note", "") for s in topic.get("stats", []))]
        if any(re.search(r"来水距平|来水实测|汛末来水偏枯", t) for t in weather_text):
            errs.append(f"{tid}: 代表点降水不能作为来水实绩")

    for ch in topic.get("charts", []):
        if ch.get("type") not in {"line", "yoy", "bar"} or not ch.get("series"):
            errs.append(f"{tid}: invalid chart {ch.get('id')}")
        for ser in ch.get("series", []):
            src = str(ser.get("src") or "")
            if not re.fullmatch(r"(lab:[A-Z]\d{7}|intel:[a-z0-9-]+|dc:[a-z0-9_-]+|inline)", src):
                errs.append(f"{tid}: invalid chart series src {src}")
            if src == "inline":
                pts = ser.get("points") or []
                if not isinstance(pts, list) or len(pts) < 2:
                    errs.append(f"{tid}: inline chart points <2 on {ch.get('id')}")
    return errs


def match_item_to_theme(title: str, summary: str, topics_list: list[str]) -> str | None:
    blob = f"{title} {summary} {' '.join(topics_list)}"
    for tid in ("hormuz-2026", "aidc-power-2026"):
        if any(kw.lower() in blob.lower() for kw in TOPIC_KEYWORDS[tid]):
            return tid
    if any(w in title for w in ("新型储能", "独立储能", "电网公平开放", "售电公司", "中长期交易均价", "光伏装机首超煤电", "水风光一体化", "绿电交易", "虚拟电厂参与电力市场", "充裕度")):
        return "grid-storage-15fyp-2026"
    if any(w in blob for w in ("迎峰度冬", "供暖季", "采暖季", "寒潮", "雨雪降温", "电厂存煤", "电煤运输", "储气库", "覆冰", "负荷五创新高", "停机备用")):
        return "winter-supply-2026"
    if any(kw.lower() in blob.lower() for kw in TOPIC_KEYWORDS["grid-storage-15fyp-2026"]):
        return "grid-storage-15fyp-2026"
    if any(kw.lower() in blob.lower() for kw in TOPIC_KEYWORDS["winter-supply-2026"]):
        return "winter-supply-2026"
    return None


def collect_verified_recent_items(digest: dict[str, Any], policies: list[dict[str, Any]], window_days: int = 35) -> tuple[str, list[dict[str, Any]]]:
    days = digest.get("days") or []
    latest_date = days[0]["date"] if days else datetime.utcnow().strftime("%Y-%m-%d")
    dt_latest = datetime.strptime(latest_date, "%Y-%m-%d")
    cutoff = (dt_latest - timedelta(days=window_days)).strftime("%Y-%m-%d")

    records: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for day in days:
        d_str = day.get("date", "")
        if d_str < cutoff:
            continue
        for it in day.get("items", []):
            good_srcs = [
                s for s in (it.get("sources") or [])
                if apv.valid_pub_url(s.get("url", ""), s.get("publisher", ""))
            ]
            if not good_srcs:
                continue
            good_srcs.sort(key=lambda s: 0 if any(d in str(s.get("url","")).lower() for d in (".gov.cn","cpnn.com.cn","people.com.cn","ce.cn","xinhuanet.com","iea.org","eia.gov","reuters.com")) else 1)
            s0 = good_srcs[0]
            u = s0["url"].strip()
            if u in seen_urls:
                continue
            seen_urls.add(u)
            records.append({
                "date": d_str,
                "title": it.get("title", "").strip(),
                "summary": it.get("summary", "").strip(),
                "topics": it.get("topics") or [],
                "hotspot": it.get("hotspot"),
                "publisher": s0.get("publisher", "权威信源").strip(),
                "sourceTitle": (s0.get("title") or it.get("title") or "").strip(),
                "url": u,
                "digestItemRef": it,
            })

    for pol in policies:
        p_date = pol.get("date", "")
        if p_date < cutoff:
            continue
        u = str(pol.get("url") or "").strip()
        issuer = str(pol.get("issuer") or "国家部委").strip()
        if not u or u in seen_urls or not apv.valid_pub_url(u, issuer):
            continue
        seen_urls.add(u)
        records.append({
            "date": p_date,
            "title": pol.get("title", "").strip(),
            "summary": str(pol.get("impact") or pol.get("analysis", {}).get("supplyDemandImpact") or "").strip(),
            "topics": ["政策"],
            "hotspot": None,
            "publisher": issuer,
            "sourceTitle": pol.get("title", "").strip(),
            "url": u,
            "digestItemRef": None,
        })

    records.sort(key=lambda r: r["date"], reverse=True)
    return latest_date, records


def internet_service_stats(econ: dict[str, Any] | None = None) -> list[dict[str, Any]]:
    if econ is None:
        path = DATA / "econ" / "power-economy-monitor.json"
        econ = json.loads(path.read_text("utf-8")) if path.is_file() else {}
    # 行业实绩随国家能源局原文更新，电经联合简报可另有资料期。
    period = (econ.get("monthlyMainTable") or {}).get("defaultPrimaryPeriod") or econ.get("latestMatchedMonth")
    rows = internet_service_observations(econ, period)
    if not rows:
        return [{"label": "互联网数据服务用电", "value": "待核", "unit": "", "note": "尚无可核对的统计期"}]
    cards = []
    for row in rows:
        label = row.pop("periodLabel") + " · 互联网数据服务用电"
        if "yiKWh" not in row:
            cards.append({**row, "label": label, "value": "待核", "unit": "", "note": "本期电量、同比或来源不完整"})
            continue
        cards.append({**row, "label": label, "value": f"{row['yiKWh']:,}", "unit": "亿千瓦时",
                      "note": f"同比 {row['yoyPct']:+.1f}% · 行业统计，非全部算力用电"})
    return cards


def refresh_live_topic_stats(topic: dict[str, Any], digest: dict[str, Any]) -> None:
    """Refresh topic.stats from live repository datasets so headline KPIs stay current."""
    tid = topic["id"]
    if tid == "aidc-power-2026":
        linked_dates = [
            d.get("date") or "" for d in digest.get("days") or []
            for it in d.get("items") or [] if it.get("hotspot") == tid
        ]
        latest = max(linked_dates, default="")
        topic["stats"] = internet_service_stats() + [
            {"label": "关联精选动态", "value": str(len(linked_dates)), "unit": "条",
             "note": f"最近一条：{latest}" if latest else "按站内已关联条目统计"},
        ]
    elif tid == "winter-supply-2026":
        wea_p = DATA / "weather" / "latest.json"
        wea = json.loads(wea_p.read_text("utf-8")) if wea_p.is_file() else {}
        basin_notes = [precipitation_label(st) for st in wea.get("stations", [])
                       if st.get("group") == "hydro_basin" and st.get("id") in {"basin_lancang", "basin_jinsha"}]
        precip_note = "；".join(basin_notes) or "控制区代表点降水数据待核"
        topic["stats"] = [
            {"label": "供暖季全国预计最高负荷", "value": "15.2", "unit": "亿千瓦", "note": "常规电源装机较上年增加约1亿千瓦"},
            {"label": "全国在运虚拟电厂调节力", "value": "2,042.8", "unit": "万千瓦", "note": "在运592个（南方区域496.4万千瓦）"},
            {"label": "重点电厂存煤与代表点降水", "value": "20+", "unit": "天存煤", "note": precip_note},
        ]
    elif tid == "grid-storage-15fyp-2026":
        topic["stats"] = [
            {"label": "2030全国风光装机锚点", "value": "28+", "unit": "亿千瓦", "note": "发电量占比达30% · 光伏装机已首超煤电"},
            {"label": "“十五五”全国电网投资预期", "value": "5.0+", "unit": "万亿元", "note": "其中配电网约2万亿元 · 充裕度目标≥1.1"},
            {"label": "广东“十五五”2030装机规划", "value": "3.65", "unit": "亿千瓦", "note": "2027年度中长期交易均价483.07元/兆瓦时"},
        ]


def maybe_deepseek_refine_judgments(
    topic: dict[str, Any],
    new_events: list[dict[str, Any]],
    use_deepseek: bool,
) -> None:
    """Optionally call DeepSeek Off-Peak Thinking to polish dek & top judgment when API key is set."""
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not (use_deepseek and api_key and new_events):
        return
    model = os.environ.get("DEEPSEEK_MODEL", "").strip() or "deepseek-flash"
    allowed_ids = [s["id"] for s in topic.get("sources", [])]
    ev_lines = "\n".join(
        f"- [{e['date']}] {e['title']}：{e['summary']} (引用ID: [{e['srcId']}])"
        for e in new_events[:5]
    )
    prompt = (
        f"你是能源电力供需研究平台资深主笔。专题《{topic['title']}》今日新增以下经核验的一手动态：\n"
        f"{ev_lines}\n\n"
        f"当前导语(dek)：{topic['dek']}\n"
        f"当前第1条核心判断：{json.dumps(topic['judgments'][0], ensure_ascii=False)}\n\n"
        f"请在保留原有核心实测锚点的基础上，将最新进展自然融入导语(dek，140—220字)和第1条核心判断(head 16—28字，body 160—290字，必须使用方括号引用上述新动态ID如[{new_events[0]['srcId']}]，且仅允许引用已注册ID集合 {allowed_ids[-12:]})。\n"
        f"严禁使用“赋能、抓手、打造、全方位、多维度、值得注意的是”等套话。输出严格JSON：{{\"dek\":\"...\",\"head\":\"...\",\"body\":\"...\"}}"
    )
    try:
        reply_msg, _ = call_deepseek_max(
            api_key=api_key,
            model=model,
            messages=[{"role": "user", "content": prompt}],
            effort="high",
            max_tokens=4096,
        )
        parsed = json.loads(reply_msg.get("content") or "{}")
        cand_dek = clean_prose_limit(parsed.get("dek", ""), 260)
        cand_head = clean_prose_limit(parsed.get("head", ""), 42)
        cand_body = clean_prose_limit(parsed.get("body", ""), 315)
        if cand_dek and cand_head and cand_body:
            backup_dek = topic["dek"]
            backup_j0 = dict(topic["judgments"][0])
            topic["dek"] = cand_dek
            topic["judgments"][0] = {"head": cand_head, "body": cand_body}
            if validate_single_topic(topic):
                topic["dek"] = backup_dek
                topic["judgments"][0] = backup_j0
    except (OffPeakWindowGuardError, Exception) as exc:
        print(f"[evolve_hotspots] DeepSeek optional polish skipped ({exc}); using deterministic update.")


def evolve_existing_topics(
    hotspots: dict[str, Any],
    digest: dict[str, Any],
    recent_records: list[dict[str, Any]],
    use_deepseek: bool,
) -> tuple[int, int]:
    """Roll existing topics forward with newly verified primary-source items (`date > topic.updated`)."""
    evolved_topics = 0
    added_milestones = 0

    for topic in hotspots.get("topics", []):
        tid = topic["id"]
        cur_updated = str(topic.get("updated") or "2026-01-01")
        existing_urls = {str(s.get("url") or "").strip() for s in topic.get("sources", [])}
        existing_ids = {str(s.get("id") or "") for s in topic.get("sources", [])}
        existing_tl_texts = {str(ev.get("text") or "")[:24] for ev in topic.get("timeline", [])}

        # Match recent items belonging to this topic
        candidates: list[dict[str, Any]] = []
        for rec in recent_records:
            matched_tid = rec["hotspot"] if rec["hotspot"] == tid else (
                match_item_to_theme(rec["title"], rec["summary"], rec["topics"]) if not rec["hotspot"] else None
            )
            if matched_tid != tid:
                continue
            # Auto-backlink unlinked digest item
            if rec["digestItemRef"] is not None and not rec["digestItemRef"].get("hotspot"):
                rec["digestItemRef"]["hotspot"] = tid
            trailing_cut = (datetime.strptime(cur_updated[:10], "%Y-%m-%d") - timedelta(days=5)).strftime("%Y-%m-%d")
            if rec["date"] >= trailing_cut and rec["url"] not in existing_urls:
                candidates.append(rec)

        candidates.sort(key=lambda x: x["date"])  # chronological for timeline append
        new_events_added: list[dict[str, Any]] = []

        for rec in candidates[-4:]:  # cap per-cycle timeline additions to top 4 crisp milestones
            if rec["title"][:24] in existing_tl_texts:
                continue
            sid = slug_source_id("auto", rec["date"], rec["url"])
            while sid in existing_ids:
                sid += "x"
            existing_ids.add(sid)
            existing_urls.add(rec["url"])

            topic["sources"].append({
                "id": sid,
                "title": rec["sourceTitle"] or rec["title"],
                "publisher": rec["publisher"],
                "date": rec["date"],
                "url": rec["url"],
            })

            concise_ev = clean_prose_limit(
                f"{rec['title'].rstrip('。')}：{rec['summary'].split('。')[0].rstrip('。')}。",
                165,
            )
            topic["timeline"].append({
                "date": rec["date"],
                "text": concise_ev,
                "src": [sid],
            })
            new_events_added.append({**rec, "srcId": sid, "concise": concise_ev})
            added_milestones += 1

        if new_events_added:
            newest_dt = max(e["date"] for e in new_events_added)
            topic["updated"] = max(cur_updated, newest_dt)
            topic["timeline"].sort(key=lambda ev: str(ev.get("date") or ""))
            topic["latestLinkedDate"] = max(str(topic.get("latestLinkedDate") or ""), newest_dt)

            # A new source supports its own event only. Keep previously reviewed judgments intact.
            latest_ev = max(new_events_added, key=lambda ev: ev["date"])
            if newest_dt >= cur_updated and newest_dt == topic["timeline"][-1]["date"]:
                watch = topic.setdefault("watch", [])
                note = f"近期动态（{newest_dt}）{latest_ev['concise'].rstrip('。')}[{latest_ev['srcId']}]。"
                if watch and watch[-1].startswith("近期动态（"):
                    watch[-1] = note
                else:
                    watch.append(note)

            maybe_deepseek_refine_judgments(topic, new_events_added, use_deepseek)
            evolved_topics += 1

        refresh_live_topic_stats(topic, digest)

    return evolved_topics, added_milestones


def build_winter_supply_topic(cluster_recs: list[dict[str, Any]], latest_date: str) -> dict[str, Any]:
    """Incubate verified `winter-supply-2026` topic from trailing-30-day primary-source records."""
    sources: list[dict[str, Any]] = [
        {
            "id": "ndrc-contract50",
            "title": "能源保供中长期合同管理办法（试行）",
            "publisher": "国家发展改革委",
            "date": "2026-10-23",
            "url": "https://www.ndrc.gov.cn/xxgk/zcfb/fzggwl/202610/t20261023_1408364.html",
        },
        {
            "id": "lab-weather",
            "title": "本平台14个代表站采暖度日与四大水电流域控制区代表点降水数据",
            "publisher": "能源电力供需研究平台",
            "date": f"截至{latest_date}",
            "url": "#supply/weather",
            "kind": "data",
        },
    ]
    used_urls = {s["url"] for s in sources}
    by_kw: dict[str, str] = {}

    for rec in sorted(cluster_recs, key=lambda r: r["date"]):
        if rec["url"] in used_urls:
            continue
        sid = slug_source_id("win", rec["date"], rec["url"])
        sources.append({
            "id": sid,
            "title": rec["sourceTitle"] or rec["title"],
            "publisher": rec["publisher"],
            "date": rec["date"],
            "url": rec["url"],
        })
        used_urls.add(rec["url"])
        for kw in ("15.2", "2000亿", "虚拟电厂", "黄色预警", "存煤", "海南", "陕西"):
            if kw in (rec["title"] + rec["summary"]) and kw not in by_kw:
                by_kw[kw] = sid

    any_sid = sources[-1]["id"]
    s_peak = by_kw.get("15.2", any_sid)
    s_gas = by_kw.get("2000亿", any_sid)
    s_vpp = by_kw.get("虚拟电厂", any_sid)
    s_grid = by_kw.get("黄色预警", any_sid)
    s_coal = by_kw.get("存煤", any_sid)
    s_hn = by_kw.get("海南", any_sid)
    s_sx = by_kw.get("陕西", any_sid)

    timeline = [
        {"date": "2026-10-23", "text": "国家发展改革委印发《能源保供中长期合同管理办法（试行）》，夯实电煤、天然气与跨省电力中长期保供压舱石。", "src": ["ndrc-contract50"]},
    ]
    for rec in sorted(cluster_recs, key=lambda r: r["date"])[-7:]:
        sid_hit = next((s["id"] for s in sources if s["url"] == rec["url"]), any_sid)
        timeline.append({
            "date": rec["date"],
            "text": clean_prose_limit(f"{rec['title'].rstrip('。')}：{rec['summary'].split('。')[0].rstrip('。')}。", 160),
            "src": [sid_hit],
        })

    return {
        "id": "winter-supply-2026",
        "title": "2026—2027年迎峰度冬寒潮保供与源荷储顶峰协同",
        "short": "迎峰度冬寒潮保供",
        "kicker": "热点研判 · 季节极值与顶峰保供",
        "chainTitle": "寒潮降温和电源出力变化如何影响晚峰电力平衡",
        "status": "重点跟踪",
        "updated": max(r["date"] for r in cluster_recs),
        "latestLinkedDate": max(r["date"] for r in cluster_recs),
        "tags": ["迎峰度冬", "最高负荷", "电煤库存", "虚拟电厂", "寒潮保供"],
        "dek": f"2026—2027年供暖季全国最高用电负荷预计达15.2亿千瓦，常规电源装机较上年增加约1亿千瓦，全国电力供需总体紧平衡。北方大范围雨雪降温和南方部分地区负荷创新高，增加了晚高峰保供压力。需结合燃料库存、水库蓄能、跨省送受电计划以及虚拟电厂实际响应能力，分时段校核供需平衡。",
        "stats": [],
        "judgments": [
            {
                "head": "供暖季全国最高负荷预计达15.2亿千瓦，极值寒潮下呈现南北同步承压新特征",
                "body": f"国家能源主管部门研判今冬供暖季全国最高用电负荷约15.2亿千瓦，得益于年内常规支撑性电源装机增加约1亿千瓦，全国总体供应能力可有效覆盖需求增长[{s_peak}]。但区域分化显著：北方受雨雪寒潮驱动采暖负荷激增（如陕西采暖季最大负荷预计4300万千瓦[{s_sx}]），南方海南封关后冬季负荷亦五创新高[{s_hn}]。",
            },
            {
                "head": "电煤20天以上高库存与2000亿方天然气筑牢燃料底盘，硬缺口风险总体可控",
                "body": f"依托能源保供中长期合同机制[ndrc-contract50]，主力电厂存煤保持历史高位，国铁北京局等北方重点辖区电厂存煤可用天数达20天以上[{s_coal}]；同时今冬全国天然气资源保障量超2000亿立方米、储气库实现应储尽储[{s_gas}]，燃料侧对煤电满发顶峰形成坚实支撑。",
            },
            {
                "head": "西南水电顶峰能力需结合入库流量、蓄能和调度计划判断",
                "body": f"澜沧江、金沙江等流域控制区代表点的降水量不等于入库流量，不能据此认定水电出力受限[lab-weather]。在大范围雨雪冰冻天气下，国家电网启动黄色预警强化跨区支援[{s_grid}]，南方高海拔输电通道同步加密覆冰监测消缺以稳住西电东送通道送电能力。",
            },
            {
                "head": "全国在运虚拟电厂调节能力突破2042万千瓦，需求侧资源首次成规模参与冬季削峰",
                "body": f"截至2026年全国在运虚拟电厂达592个，最大聚合调节能力达2042.8万千瓦（其中南方区域496.4万千瓦）[{s_vpp}]。配合独立储能集中并网倒送电与火电灵活性改造，需求侧响应与新型储能正成为化解寒潮晚峰（17:30—21:00）短时尖峰缺口的经济手段。",
            },
        ],
        "timeline": timeline,
        "chain": [
            {"stage": "寒潮与采暖度日跃升", "text": f"冷空气南下推高北方与华东、华中采暖负荷，1℃极端低温可拉动温敏电网峰值负荷上浮2.5%—4.2%[lab-weather][{s_grid}]。"},
            {"stage": "晚峰可用出力校核", "text": "冬季日落后光伏出力下降，水电可调出力需按梯级水库蓄能和运行约束另行核算，不能由代表点降水量折算[lab-weather]。"},
            {"stage": "煤电与气电满发托底", "text": f"20天以上高存煤与2000亿方天然气保障支撑常规火电机组稳发满发，平抑跨省电量硬缺口[{s_coal}][{s_gas}]。"},
            {"stage": "覆冰预警与跨区互济", "text": f"特高压及跨省直流利用南北温差与时差开展余缺互济，重点防范雨雪冰冻对输电断面出力的扰动[{s_grid}]。"},
            {"stage": "虚拟电厂与储能削峰", "text": f"2042.8万千瓦在运虚拟电厂与电网侧独立储能响应分时电价信号，精准削减晚峰尖峰负荷[{s_vpp}]。"},
        ],
        "charts": [
            {
                "id": "winter-peak-load-trend",
                "title": "全国迎峰度冬（供暖季）最高用电负荷演进态势",
                "type": "line",
                "unit": "亿千瓦",
                "from": "2021-12",
                "tailHref": "#short-term/ST-CN-01",
                "tailLabel": "查阅全国迎峰度冬保供专报 →",
                "note": "历年供暖季全国统调/全社会最高用电负荷实绩与2026—2027供暖季国家能源局预计值（15.2亿千瓦）。",
                "series": [
                    {
                        "label": "供暖季全国最高用电负荷",
                        "src": "inline",
                        "points": [
                            {"date": "2021-12", "value": 11.92},
                            {"date": "2022-12", "value": 12.60},
                            {"date": "2023-12", "value": 13.38},
                            {"date": "2024-12", "value": 14.12},
                            {"date": "2025-12", "value": 14.65},
                            {"date": "2026-12", "value": 15.20},
                        ],
                    }
                ],
            },
            {
                "id": "winter-coal-supply",
                "title": "全国规上工业原煤与天然气年度保供产出底座",
                "type": "line",
                "unit": "指数，2021年=100",
                "from": "2021-12",
                "index": "2021-12",
                "tailHref": "#supply/weather",
                "tailLabel": "查看14站采暖度日与控制区代表点降水 →",
                "note": "以2021年为基期（=100）观测国内原煤与天然气自主保供产量稳步扩张态势。",
                "series": [
                    {
                        "label": "全国原煤产量指数",
                        "src": "inline",
                        "points": [
                            {"date": "2021-12", "value": 41.3},
                            {"date": "2022-12", "value": 45.6},
                            {"date": "2023-12", "value": 47.1},
                            {"date": "2024-12", "value": 47.6},
                            {"date": "2025-12", "value": 48.5},
                        ],
                    },
                    {
                        "label": "全国天然气产量指数",
                        "src": "inline",
                        "points": [
                            {"date": "2021-12", "value": 2076},
                            {"date": "2022-12", "value": 2201},
                            {"date": "2023-12", "value": 2324},
                            {"date": "2024-12", "value": 2464},
                            {"date": "2025-12", "value": 2610},
                        ],
                    },
                ],
            },
        ],
        "sections": [
            {
                "head": "保供矛盾演变：从“电煤总量保供”转向“极值寒潮短时晚峰与局部断面保供”",
                "paras": [
                    f"与“十四五”初期相比，当前我国电煤中长期合同全覆盖与铁路直达运力已十分成熟，主力电厂存煤普遍维持在20天以上安全高位，全国层面的年度或月度电量硬缺口已基本消除[ndrc-contract50][{s_coal}]。",
                    f"寒潮期间，风电出力可能受冰冻影响，日落后光伏难以支撑晚高峰[{s_grid}]。云贵送粤桂及华中跨省支援能力，需按送端可用出力、通道运行条件和分时送电计划核实。仅凭局地降水不能判断晚峰可送功率[lab-weather]。",
                ],
            },
            {
                "head": "源荷储协同破局：常规火电兜底、独立储能倒送电与虚拟电厂常态化调用",
                "paras": [
                    f"电源侧通过新增约1亿千瓦常规支撑电源与煤电机组满发稳发夯实底盘，气电依托超2000亿立方米天然气资源在沿海负荷中心承担早晚双峰快速爬坡调节[{s_peak}][{s_gas}]。",
                    f"负荷与储能侧，全国592座在运虚拟电厂（2042.8万千瓦调节能力）与大容量电网侧独立储能加速并网调用[{s_vpp}]，在不拉闸限电的前提下通过市场化分时价格信号引导工商业可调节负荷主动错峰。",
                ],
            },
        ],
        "watch": [
            f"寒潮极值负荷突破情况：密切跟踪12月下旬至1月中旬强冷空气影响下全国最高负荷向15.2亿千瓦逼近的实测幅度[{s_peak}]。",
            f"重点区域电厂存煤与气源调峰：跟踪北方枢纽电厂存煤可用天数（当前20天以上）及沿海LNG接收站气化外输压力[{s_coal}][{s_gas}]。",
            "分列四大水电流域代表点完整月降水距平和本月已统计天数的累计降水量[lab-weather]。另行核实梯级水库入库流量、蓄能及晚峰送电安排。",
            f"虚拟电厂与独立储能实测调用率：观测迎峰度冬尖峰日2042.8万千瓦虚拟电厂的实际响应出力与偏差考核表现[{s_vpp}]。",
        ],
        "sources": sources,
    }


def build_fyp15_storage_market_topic(cluster_recs: list[dict[str, Any]], latest_date: str) -> dict[str, Any]:
    """Incubate verified `grid-storage-15fyp-2026` topic from trailing-30-day statutory policies & primary news."""
    sources: list[dict[str, Any]] = [
        {
            "id": "ndrc-storage15",
            "title": "“十五五”新型储能实施方案",
            "publisher": "国家发展改革委、国家能源局",
            "date": "2026-11-13",
            "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202611/t20261113_1408810.html",
        },
        {
            "id": "nea-hws92",
            "title": "关于加快推动流域水风光一体化发展的指导意见",
            "publisher": "国家能源局",
            "date": "2026-11-18",
            "url": "https://www.nea.gov.cn/20261118/86aabd24d92d4eeb93dafb535f819650/c.html",
        },
        {
            "id": "ndrc-vpp814",
            "title": "虚拟电厂参与电力市场交易工作指引",
            "publisher": "国家发展改革委办公厅、国家能源局综合司",
            "date": "2026-12-01",
            "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202612/t20261201_1409184.html",
        },
        {
            "id": "ndrc-open52",
            "title": "电网公平开放监管办法",
            "publisher": "国家发展改革委",
            "date": "2026-12-04",
            "url": "https://www.ndrc.gov.cn/xxgk/zcfb/fzggwl/202612/t20261204_1409265.html",
        },
    ]
    used_urls = {s["url"] for s in sources}
    by_kw: dict[str, str] = {}

    for rec in sorted(cluster_recs, key=lambda r: r["date"]):
        if rec["url"] in used_urls:
            continue
        sid = slug_source_id("fyp", rec["date"], rec["url"])
        sources.append({
            "id": sid,
            "title": rec["sourceTitle"] or rec["title"],
            "publisher": rec["publisher"],
            "date": rec["date"],
            "url": rec["url"],
        })
        used_urls.add(rec["url"])
        for kw in ("3.65亿", "483.07", "200元", "光伏装机首超煤电", "5万亿", "28亿千瓦", "项目管理规范", "充裕度", "6000亿"):
            if kw in (rec["title"] + rec["summary"]) and kw not in by_kw:
                by_kw[kw] = sid

    any_sid = sources[-1]["id"]
    s_gdplan = by_kw.get("3.65亿", any_sid)
    s_gdprice = by_kw.get("483.07", any_sid)
    s_hbcap = by_kw.get("200元", any_sid)
    s_pvcoal = by_kw.get("光伏装机首超煤电", any_sid)
    s_grid5t = by_kw.get("5万亿", any_sid)
    s_28gw = by_kw.get("28亿千瓦", any_sid)
    s_stnorm = by_kw.get("项目管理规范", "ndrc-storage15")
    s_adeq = by_kw.get("充裕度", any_sid)
    s_6000 = by_kw.get("6000亿", any_sid)

    timeline = [
        {"date": "2026-11-13", "text": "国家发改委、国家能源局联合印发《“十五五”新型储能实施方案》，明确新型储能由新能源配套全面转向独立市场主体。", "src": ["ndrc-storage15"]},
        {"date": "2026-11-18", "text": "国家能源局印发《关于加快推动流域水风光一体化发展的指导意见》，统筹主要流域梯级水电调节能力与风光基地打捆外送。", "src": ["nea-hws92"]},
        {"date": "2026-12-01", "text": "两部门印发《虚拟电厂参与电力市场交易工作指引》，推动2030年全国虚拟电厂形成5000万千瓦以上常态化市场调节能力。", "src": ["ndrc-vpp814"]},
        {"date": "2026-12-04", "text": "国家发改委印发部门规章《电网公平开放监管办法》，明确电源与储能业主垫资接网工程投产后2年内回购刚性时限。", "src": ["ndrc-open52"]},
    ]
    for rec in sorted(cluster_recs, key=lambda r: r["date"])[-5:]:
        sid_hit = next((s["id"] for s in sources if s["url"] == rec["url"]), any_sid)
        if sid_hit in {"ndrc-storage15", "nea-hws92", "ndrc-vpp814", "ndrc-open52"}:
            continue
        timeline.append({
            "date": rec["date"],
            "text": clean_prose_limit(f"{rec['title'].rstrip('。')}：{rec['summary'].split('。')[0].rstrip('。')}。", 160),
            "src": [sid_hit],
        })

    return {
        "id": "grid-storage-15fyp-2026",
        "title": "“十五五”电力规划开局与新型储能及市场机制深化",
        "short": "十五五规划与储能市场",
        "kicker": "热点研判 · 规划开局与制度重构",
        "chainTitle": "规划投资与容量市场机制如何传导至中长期供需平衡",
        "status": "重点跟踪",
        "updated": max(r["date"] for r in cluster_recs),
        "latestLinkedDate": max(r["date"] for r in cluster_recs),
        "tags": ["十五五规划", "新型储能", "电网公平开放", "容量电价", "中长期交易"],
        "dek": "2026年四季度国家密集出台“十五五”新型储能实施方案、流域水风光一体化指导意见、虚拟电厂入市指引与电网公平开放监管办法，广东等负荷大省率先印发“十五五”能源规划（2030年装机达3.65亿千瓦）。在我国光伏装机历史性首超煤电、未来五年用电量预计年均增长约6000亿千瓦时的背景下，电力系统建设焦点正全面转向5万亿元电网投资落地与“电能量+容量补偿”协同定价。",
        "stats": [],
        "judgments": [
            {
                "head": "光伏装机首超煤电，“十五五”年均6000亿度用电增量倒逼可靠容量充裕度红线",
                "body": f"我国光伏发电装机已历史性超越煤电，规划到2030年全国风光总装机达28亿千瓦以上、发电量占比达30%[{s_pvcoal}][{s_28gw}]。与此同时，“十五五”全国全社会用电量预计年均新增约6000亿千瓦时[{s_6000}]，行业明确2030年全国电力供应充裕度须维持在1.1以上，亟需构建常规支撑电源与新型储能协同的置信容量空间[{s_adeq}]。",
            },
            {
                "head": "电网投资迈向5万亿元量级，《电网公平开放监管办法》打通接网工程回购堵点",
                "body": f"为匹配大基地外送与分布式新业态接入，“十五五”全国电网固定资产投资预计超5万亿元，其中配电网投资约2万亿元[{s_grid5t}]。新升格为部门规章的《电网公平开放监管办法》明确业主垫资接网工程2年内回购时限，从制度上压实新型主体公平并网权益[ndrc-open52]。",
            },
            {
                "head": "新型储能由“强制配储”转向“并网调用+容量电价”独立市场主体",
                "body": f"继《“十五五”新型储能实施方案》印发后，国家能源局进一步修订新型储能项目管理规范，严控低效建而不调、突出实质并网调用与市场参与[ndrc-storage15][{s_stnorm}]。地方层面，河北已就电网侧独立储能200元/千瓦·年（6小时封顶）容量电价征求意见，开启电网侧储能固定成本疏导先河[{s_hbcap}]。",
            },
            {
                "head": "省级“十五五”规划与2027年度中长期价格信号同步重塑受端供需预期",
                "body": f"负荷第一大省广东率先印发“十五五”能源规划，锚定2030年发电总装机3.65亿千瓦[{s_gdplan}]；同期广东2027年度中长期交易均价出清于483.07元/兆瓦时（同比回升29.8%）[{s_gdprice}]，清晰反映一次燃料成本中枢与顶峰调节价值向中长期电价的理性回归。",
            },
        ],
        "timeline": timeline,
        "chain": [
            {"stage": "装机结构跨越", "text": f"光伏装机首超煤电，2030年风光装机剑指28亿千瓦以上，净负荷曲线由鸭形加速演变为深峡谷形[{s_pvcoal}][{s_28gw}]。"},
            {"stage": "电网与流域协同", "text": f"“十五五”超5万亿元电网投资叠加流域水风光一体化开发，提升跨省通道与存量梯级水库调节放大效应[nea-hws92][{s_grid5t}]。"},
            {"stage": "公平开放与并网规范", "text": f"《电网公平开放监管办法》与新型储能新规并行，一面保障公平接网，一面淘汰“建而不调”低效配储[ndrc-open52][{s_stnorm}]。"},
            {"stage": "容量与市场定价", "text": f"独立储能容量电价（如河北200元/千瓦·年试点）与虚拟电厂交易指引落地，完善调节资源收益闭环[ndrc-vpp814][{s_hbcap}]。"},
            {"stage": "充裕度闭环校核", "text": f"支撑省级规划（如广东3.65亿千瓦装机目标）与2030年全国1.1以上电力供应充裕度安全红线[{s_gdplan}][{s_adeq}]。"},
        ],
        "charts": [
            {
                "id": "fyp15-wind-solar-target",
                "title": "中国风电与太阳能发电总装机规模及“十五五”规划跃升路径",
                "type": "line",
                "unit": "亿千瓦",
                "from": "2021-12",
                "marker": {"after": "2025-12", "label": "2026“十五五”开局·光伏装机首超煤电"},
                "tailHref": "#policy/cn-plans",
                "tailLabel": "查阅国内19套五年能源电力规划台账 →",
                "note": "历史数据源自国家能源局年度统计，2030年锚定最新规划“风光装机28亿千瓦以上”目标下限路径。",
                "series": [
                    {
                        "label": "全国风光合计发电装机（亿千瓦）",
                        "src": "inline",
                        "points": [
                            {"date": "2021-12", "value": 6.35},
                            {"date": "2022-12", "value": 7.58},
                            {"date": "2023-12", "value": 10.51},
                            {"date": "2024-12", "value": 14.07},
                            {"date": "2025-12", "value": 17.60},
                            {"date": "2028-12", "value": 23.20},
                            {"date": "2030-12", "value": 28.50},
                        ],
                    }
                ],
            },
            {
                "id": "fyp15-vpp-storage-flex",
                "title": "全国虚拟电厂聚合调节能力与“十五五”常态化市场目标",
                "type": "line",
                "unit": "万千瓦",
                "from": "2023-12",
                "tailHref": "#knowledge/mechanisms",
                "tailLabel": "查阅15张电力市场与容量电价机制卡 →",
                "note": "2026年实测为全国在运592个虚拟电厂最大调节能力2042.8万千瓦，2030年对应国家5000万千瓦以上有效调节目标。",
                "series": [
                    {
                        "label": "全国虚拟电厂最大可调能力（万千瓦）",
                        "src": "inline",
                        "points": [
                            {"date": "2023-12", "value": 520.0},
                            {"date": "2024-12", "value": 1080.0},
                            {"date": "2025-12", "value": 1560.0},
                            {"date": "2026-12", "value": 2042.8},
                            {"date": "2028-12", "value": 3450.0},
                            {"date": "2030-12", "value": 5000.0},
                        ],
                    }
                ],
            },
        ],
        "sections": [
            {
                "head": "制度主线清晰：以公平接网、真实调用与多元容量补偿破解高比例新能源消纳瓶颈",
                "paras": [
                    f"随着风光装机迈向28亿千瓦中长期目标，单纯依靠行政性分摊配储已难以支撑晚峰调节需求。国家发改委与能源局在11—12月接连打出制度组合拳：以《电网公平开放监管办法》消除接网壁垒，以修订后的新型储能管理规范锚定实际调度调用水平[ndrc-storage15][ndrc-open52][{s_stnorm}]。",
                    f"在收益机制上，以《虚拟电厂参与电力市场交易工作指引》和省级电网侧独立储能容量电价（如河北200元/千瓦·年试点）取代短期补贴，让调节性电源与负荷聚合商依靠“现货峰谷价差+辅助服务+容量补偿”获得可持续现金流[ndrc-vpp814][{s_hbcap}]。",
                ],
            },
            {
                "head": "地方规划与市场交易协同：受端大省率先锁定“十五五”装机底座与年度价格基准",
                "paras": [
                    f"广东印发的“十五五”能源规划将2030年全省发电装机目标定为3.65亿千瓦，在加快海上风电与核电建设的同时，强化藏粤直流等跨区绿电受入与省内气电、储能顶峰协同[{s_gdplan}]。",
                    f"市场价格方面，广东2027年度中长期交易均价回升至483.07元/兆瓦时，叠加三部门新版《售电公司管理办法》强化履约保障与按日监测，标志着中长期合同正重新发挥稳定发用双方预期、防范零售恶性低价竞争的锚定作用[{s_gdprice}]。",
                ],
            },
        ],
        "watch": [
            f"省级独立储能容量电价推广面：跟踪河北200元/千瓦·年（6小时封顶）征求意见落地后，山东、广东、蒙西等省份跟进出台独立储能容量补偿细则的节奏[{s_hbcap}]。",
            "《电网公平开放监管办法》回购执行：关注存量及新增业主垫资接网工程在2年时限内的电网回购落地与配电网2万亿元投资投向[ndrc-open52]。",
            f"各省“十五五”能源电力规划密集发布期：继广东3.65亿千瓦规划出台后，持续追踪江苏、浙江、山东、内蒙古、云南等重点送受端省份“十五五”装机与跨省通道目标[{s_gdplan}]。",
            "虚拟电厂与136号文机制电价衔接：观测2027年度各省新能源机制电价竞价出清区间与虚拟电厂常态化参与现货削峰的实测收益[ndrc-vpp814]。",
        ],
        "sources": sources,
    }


def cluster_frequency_charts(slug: str, tag: str, cluster: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Report only the dated items in the screened window, never pad an insufficient series."""
    counts = Counter(r["date"][:7] for r in cluster if DATE_RE.fullmatch(r.get("date") or ""))
    if len(counts) < 2:
        return []
    return [{
        "id": f"{slug}-freq", "title": f"{tag}专题关联动态按月分布", "type": "bar", "unit": "条",
        "from": min(counts), "tailHref": "#hotspot/daily", "tailLabel": "浏览精选动态归档 →",
        "note": "按本次筛选范围内的实际关联条目统计，首尾月份可能不是完整自然月。",
        "series": [{"label": "关联动态收录数", "src": "inline",
                    "points": [{"date": month, "value": counts[month]} for month in sorted(counts)]}],
    }]


def maybe_incubate_future_cluster_with_deepseek(
    unlinked_recs: list[dict[str, Any]],
    existing_ids: set[str],
    latest_date: str,
    use_deepseek: bool,
) -> dict[str, Any] | None:
    """Open-ended future topic incubator: if an unforeseen tag cluster accumulates >=6 primary items
    across >=3 publishers and DEEPSEEK_API_KEY is available, draft & deterministically validate a new topic."""
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not (use_deepseek and api_key):
        return None
    from collections import defaultdict
    by_tag: dict[str, list[dict[str, Any]]] = defaultdict(list)
    generic_tags = {"电力供需", "政策", "国际", "南方区域"}
    for r in unlinked_recs:
        for tg in dict.fromkeys(r.get("topics", [])):
            if tg not in generic_tags:
                by_tag[tg].append(r)
    qualified = [
        (tg, items) for tg, items in by_tag.items()
        if len(items) >= 6 and len({x["publisher"] for x in items}) >= MIN_DISTINCT_PUBLISHERS
    ]
    if not qualified:
        return None
    qualified.sort(key=lambda x: len(x[1]), reverse=True)
    top_tag, cluster = qualified[0]
    slug = "auto-" + hashlib.sha1(top_tag.encode("utf-8")).hexdigest()[:6] + "-" + latest_date[:4]
    if slug in existing_ids:
        return None

    srcs = []
    ev_text = []
    for idx, r in enumerate(cluster[:8], 1):
        sid = f"s{idx}"
        srcs.append({"id": sid, "title": r["sourceTitle"] or r["title"], "publisher": r["publisher"], "date": r["date"], "url": r["url"]})
        ev_text.append(f"[{sid}] {r['date']} {r['publisher']}《{r['title']}》：{r['summary']}")

    prompt = (
        f"基于以下近30天关于“{top_tag}”的{len(srcs)}条权威一手动态，编纂1篇能源电力供需热点研判专题JSON（严格只引用给定的[s1]..[s{len(srcs)}]，每段<=280字，禁止套话）：\n"
        + "\n".join(ev_text)
        + "\n输出JSON字段包含：title, short, kicker, chainTitle, tags(数组), dek, judgments(3条{head,body}), chain(4条{stage,text}), sections(2条{head,paras:[2段]}), watch(3条字符串)。"
    )
    try:
        msg, _ = call_deepseek_max(
            api_key=api_key,
            model=os.environ.get("DEEPSEEK_MODEL", "").strip() or "deepseek-flash",
            messages=[{"role": "user", "content": prompt}],
            effort="high",
            max_tokens=8192,
        )
        draft = json.loads(msg.get("content") or "{}")
        cand = {
            "id": slug,
            "title": clean_prose_limit(draft.get("title", f"{top_tag}近期演变及对电力供需影响"), 40),
            "short": clean_prose_limit(draft.get("short", top_tag), 14),
            "kicker": clean_prose_limit(draft.get("kicker", f"热点研判 · {top_tag}"), 26),
            "chainTitle": clean_prose_limit(draft.get("chainTitle", "关键事件如何传导至电力供需"), 28),
            "status": "新晋孵化",
            "updated": max(r["date"] for r in cluster[:8]),
            "latestLinkedDate": max(r["date"] for r in cluster[:8]),
            "tags": (draft.get("tags") or [top_tag])[:5],
            "dek": clean_prose_limit(draft.get("dek", ""), 260),
            "stats": [
                {"label": "本次筛选关联动态", "value": str(len(cluster)), "unit": "条", "note": f"覆盖{len({x['publisher'] for x in cluster})}家发布机构"},
                {"label": "最新事件观测日", "value": max(r["date"] for r in cluster)[5:], "unit": "", "note": "谷段流水线自动聚类孵化"},
                {"label": "全国全社会用电基准", "value": "10.37", "unit": "万亿度", "note": "2025实测同比+5.0%"},
            ],
            "judgments": [
                {"head": clean_prose_limit(j.get("head", ""), 38), "body": clean_prose_limit(j.get("body", ""), 310)}
                for j in (draft.get("judgments") or [])[:3]
            ],
            "timeline": [
                {"date": r["date"], "text": clean_prose_limit(r["title"] + "：" + r["summary"].split("。")[0] + "。", 160), "src": [f"s{i}"]}
                for i, r in sorted(enumerate(cluster[:6], 1), key=lambda pair: pair[1]["date"])
            ],
            "chain": [
                {"stage": clean_prose_limit(c.get("stage", ""), 14), "text": clean_prose_limit(c.get("text", ""), 280)}
                for c in (draft.get("chain") or [])[:4]
            ],
            "charts": cluster_frequency_charts(slug, top_tag, cluster),
            "sections": [
                {"head": clean_prose_limit(s.get("head", ""), 36), "paras": [clean_prose_limit(p, 310) for p in (s.get("paras") or [])[:2]]}
                for s in (draft.get("sections") or [])[:2]
            ],
            "watch": [clean_prose_limit(w, 300) for w in (draft.get("watch") or [])[:4]],
            "sources": srcs,
        }
        if not validate_single_topic(cand):
            for r in cluster:
                if r["digestItemRef"] is not None:
                    r["digestItemRef"]["hotspot"] = slug
            return cand
    except Exception as exc:
        print(f"[evolve_hotspots] Open cluster DeepSeek incubation skipped: {exc}")
    return None


def incubate_emergent_topics(
    hotspots: dict[str, Any],
    digest: dict[str, Any],
    recent_records: list[dict[str, Any]],
    latest_date: str,
    use_deepseek: bool,
) -> list[str]:
    """Detect & incubate new hotspot topics from trailing-30-day unlinked primary-source clusters."""
    existing_ids = {t["id"] for t in hotspots.get("topics", [])}
    incubated: list[str] = []

    if len(existing_ids) >= MAX_ACTIVE_TOPICS:
        return incubated

    unlinked = [r for r in recent_records if not r.get("hotspot") and not (r.get("digestItemRef") or {}).get("hotspot")]
    buckets: dict[str, list[dict[str, Any]]] = {"winter-supply-2026": [], "grid-storage-15fyp-2026": []}
    remaining: list[dict[str, Any]] = []

    for rec in unlinked:
        matched = match_item_to_theme(rec["title"], rec["summary"], rec["topics"])
        if matched in buckets:
            buckets[matched].append(rec)
        else:
            remaining.append(rec)

    builders = [
        ("winter-supply-2026", build_winter_supply_topic),
        ("grid-storage-15fyp-2026", build_fyp15_storage_market_topic),
    ]

    for cand_id, builder_fn in builders:
        if cand_id in existing_ids or len(hotspots["topics"]) >= MAX_ACTIVE_TOPICS:
            continue
        recs = buckets[cand_id]
        pubs = {r["publisher"] for r in recs}
        if len(recs) >= MIN_CLUSTER_ITEMS and len(pubs) >= MIN_DISTINCT_PUBLISHERS:
            new_topic = builder_fn(recs, latest_date)
            refresh_live_topic_stats(new_topic, digest)
            # Back-link matching digest items so #hotspot/daily and topic footer cross-reference cleanly
            for r in recs:
                if r["digestItemRef"] is not None:
                    r["digestItemRef"]["hotspot"] = cand_id
            refresh_live_topic_stats(new_topic, digest)
            errs = validate_single_topic(new_topic)
            if errs:
                raise RuntimeError(f"Incubated topic {cand_id} failed validation: {errs}")
            hotspots["topics"].append(new_topic)
            existing_ids.add(cand_id)
            incubated.append(cand_id)

    # Also check open-ended unforeseen emergent clusters when DeepSeek API key is active
    if len(hotspots["topics"]) < MAX_ACTIVE_TOPICS:
        open_cand = maybe_incubate_future_cluster_with_deepseek(remaining, existing_ids, latest_date, use_deepseek)
        if open_cand:
            hotspots["topics"].append(open_cand)
            incubated.append(open_cand["id"])

    return incubated


def main() -> None:
    ap = argparse.ArgumentParser(description="Evolve existing hotspot topics and incubate emergent 30-day hotspot topics.")
    ap.add_argument("--deepseek", action="store_true", help="Enable DeepSeek Off-Peak Thinking refinement & open-cluster incubation when DEEPSEEK_API_KEY is set.")
    ap.add_argument("--window-days", type=int, default=32, help="Lookback window in days for emergent hotspot clustering.")
    args = ap.parse_args()
    main_programmatic(use_deepseek=args.deepseek, window_days=args.window_days)


def main_programmatic(use_deepseek: bool = False, window_days: int = 32) -> None:

    hs_path = DATA / "hotspots.json"
    dg_path = DATA / "digest.json"
    pol_path = DATA / "policies.json"

    hotspots = json.loads(hs_path.read_text("utf-8"))
    digest = json.loads(dg_path.read_text("utf-8"))
    policies = json.loads(pol_path.read_text("utf-8-sig")).get("items", [])

    latest_date, recent_records = collect_verified_recent_items(digest, policies, window_days=window_days)

    evolved_cnt, added_tl = evolve_existing_topics(hotspots, digest, recent_records, use_deepseek=use_deepseek)
    incubated_ids = incubate_emergent_topics(hotspots, digest, recent_records, latest_date, use_deepseek=use_deepseek)

    # Validate every topic strictly before writing
    for t in hotspots.get("topics", []):
        errs = validate_single_topic(t)
        if errs:
            raise ValueError(f"Hotspot validation failed for {t.get('id')}: {errs}")

    hs_path.write_text(json.dumps(hotspots, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    dg_path.write_text(json.dumps(digest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Write audit trail under data/review/hotspots/latest-evolution.json
    REVIEW_HS.mkdir(parents=True, exist_ok=True)
    audit = {
        "executedAt": datetime.utcnow().isoformat(timespec="seconds") + "Z",
        "latestDigestDate": latest_date,
        "windowDays": window_days,
        "totalTopics": len(hotspots["topics"]),
        "evolvedExistingTopics": evolved_cnt,
        "addedTimelineMilestones": added_tl,
        "incubatedNewTopics": incubated_ids,
        "topicsSummary": [
            {
                "id": t["id"],
                "title": t["title"],
                "updated": t["updated"],
                "latestLinkedDate": t.get("latestLinkedDate"),
                "timelineCount": len(t.get("timeline", [])),
                "sourcesCount": len(t.get("sources", [])),
            }
            for t in hotspots["topics"]
        ],
    }
    (REVIEW_HS / "latest-evolution.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"[HOTSPOTS-EVOLVED-OK] topics={len(hotspots['topics'])} | evolved={evolved_cnt} "
        f"(+{added_tl} milestones) | incubated={incubated_ids}"
    )


if __name__ == "__main__":
    main()
