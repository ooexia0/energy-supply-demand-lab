#!/usr/bin/env python3
"""Automatically verify and publish pending drafts strictly from data/review/{digest,views,policies}/.

Governance Redlines (AGENTS.md Section 三, aligned with Phase-2 0b remediation):
1. Narrowed Scope: ONLY `digest` (2026精选动态), `views` (机构与两报观点摘编), and `policies` (日常单篇政策五维提要)
   are eligible for deterministic auto-publish. Knowledge mechanism cards (`knowledge`), benchmark tables,
   and statutory planning ledgers (`strategy`) MUST NEVER be auto-published here (strictly human-authored/approved).
2. Primary-Publisher Enforcement: Blocks both news aggregators (`AGGREGATORS`) and secondary portal reposts
   (`SECONDARY_REPOST_PORTALS`: 搜狐、新浪财经、东方财富、网易、同花顺、今日头条、百家号、腾讯网、凤凰网、和讯、金融界、中金在线、雪球等)
   from automatic promotion, quarantining secondary-portal candidates in `data/review/` for human verification.
3. Weekly Spot-Check Audit Trail: Automatically generates `data/review/spotcheck/weekly-spotcheck-latest.{json,md}`
   sampling recent auto-published items (with verbatim quotes & direct URLs) and recording quarantined repost counts.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW = DATA / "review"
CHINA = timezone(timedelta(hours=8))

ALLOWED_AUTO_PUBLISH_SCOPES = frozenset({"digest", "views", "policies"})
FORBIDDEN_AUTO_PUBLISH_SCOPES = frozenset({"knowledge", "mechanisms", "benchmarks", "strategy", "plans"})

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

DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

sys.path.insert(0, str(Path(__file__).resolve().parent))
from views_collect import CATEGORIES, KINDS, THEMES, TOPICS, infer_theme  # noqa: E402
from policy_notes import issuer_label  # noqa: E402


def _host_matches(host: str, domain_set: set[str]) -> bool:
    h = host.lower().strip(".")
    if not h:
        return False
    return any(h == d or h.endswith("." + d) for d in domain_set)


def is_secondary_repost_source(url: str, publisher: str = "") -> bool:
    info = urlsplit(str(url or "").strip())
    host = (info.hostname or "").lower()
    # mp.weixin.qq.com hosts first-party WeChat Official Account articles (e.g. TerraQuanta / Power Exchanges), distinct from Tencent News (news.qq.com / new.qq.com)
    if host != "mp.weixin.qq.com" and (_host_matches(host, AGGREGATORS) or _host_matches(host, SECONDARY_REPOST_PORTALS)):
        return True
    pub_clean = str(publisher or "").strip()
    if pub_clean and SECONDARY_PORTAL_NAME_RE.match(pub_clean):
        return True
    return False


def valid_pub_url(url: str, publisher: str = "") -> bool:
    info = urlsplit(str(url or "").strip())
    if info.scheme not in {"http", "https"} or not info.hostname:
        return False
    return not is_secondary_repost_source(url, publisher)


def trim_clean(text: str, max_len: int) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(s) <= max_len:
        return s
    cut = s[: max_len - 1].rstrip("，、；：,;: ")
    return cut + ("…" if not cut.endswith("。") else "")


def enforce_scope_guard() -> None:
    """Hard guardrail preventing accidental hook-up of knowledge/strategy queues."""
    overlap = ALLOWED_AUTO_PUBLISH_SCOPES & FORBIDDEN_AUTO_PUBLISH_SCOPES
    if overlap:
        raise RuntimeError(f"Scope redline violation in auto_publish_verified: {overlap}")



def _infer_digest_project_stage(title: str, summary: str) -> str | None:
    txt = f"{title} {summary}"
    if not re.search(r"(特高压|输变电|换流站|变电站|柔直|跨省通道|直流工程|交流环网|送出工程|抽水蓄能|核电|水电站|水风光|光热电站|海上风电|燃机|气电|煤电项目|独立储能|储能项目|新能源基地|电网投资)", txt):
        return None
    if any(x in title for x in ("零售签约", "电价", "股价", "油轮", "霍尔木兹")):
        return None
    if re.search(r"(正式投产|全容量投产|建成投运|投入运行|首次并网|吊装并网|完成倒送电|新增并网|累计并网)", title):
        return "并网投产"
    if re.search(r"(开工建设|正式开工|全面开工|首基铁塔|混凝土浇筑|进入安装|加紧建设|组塔施工)", txt):
        return "开工建设"
    if re.search(r"(获核准|核准批复|决定核准|投资计划|规划新增投产)", txt):
        return "规划核准"
    return None


def auto_publish_digests() -> tuple[int, int, int]:
    digest_path = DATA / "digest.json"
    digest = json.loads(digest_path.read_text(encoding="utf-8")) if digest_path.exists() else {"schemaVersion": 1, "days": []}
    days_by_date: dict[str, dict] = {d["date"]: d for d in digest.get("days", [])}
    seen_titles = {
        re.sub(r"[\W_]+", "", it["title"].lower())[:36]
        for d in days_by_date.values()
        for it in d.get("items", [])
    }

    rev_dir = REVIEW / "digest"
    if not rev_dir.is_dir():
        return 0, sum(len(d["items"]) for d in days_by_date.values()), 0

    added_items = 0
    quarantined_reposts = 0
    for path in sorted(rev_dir.glob("*.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        day_date = str(draft.get("date") or path.stem)[:10]
        if not DATE_RE.fullmatch(day_date):
            continue
        existing_day = days_by_date.get(day_date, {
            "date": day_date,
            "process": "多源自动采集与DeepSeek深度提炼，经一手原发出处核验自动发布（每周人工抽查留痕）",
            "items": [],
        })
        existing_day_keys = {re.sub(r"[\W_]+", "", it["title"].lower())[:36] for it in existing_day["items"]}

        day_added = 0
        draft_dirty = False
        for raw in draft.get("items", []):
            if raw.get("drop"):
                continue
            title = trim_clean(raw.get("title", ""), 54)
            summary = trim_clean(raw.get("summary", ""), 350)
            if len(title) < 6 or len(summary) < 25:
                continue
            tkey = re.sub(r"[\W_]+", "", title.lower())[:36]
            if tkey in existing_day_keys or tkey in seen_titles:
                continue
            good_sources = []
            had_repost = False
            for s in raw.get("sources", []):
                u = str(s.get("url") or "").strip()
                pub = str(s.get("publisher") or "").strip()
                stitle = trim_clean(s.get("title") or title, 120)
                sdate = str(s.get("date") or day_date).strip()[:16]
                if is_secondary_repost_source(u, pub):
                    had_repost = True
                    continue
                if valid_pub_url(u, pub) and pub and stitle:
                    good_sources.append({"title": stitle, "publisher": pub, "date": sdate, "url": u})
            if not good_sources:
                if had_repost:
                    quarantined_reposts += 1
                    if raw.get("quarantineReason") != "secondary_repost_portal":
                        raw["quarantineReason"] = "secondary_repost_portal"
                        draft_dirty = True
                continue
            entry = {
                "title": title,
                "summary": summary,
                "topics": [str(t) for t in raw.get("topics", []) if str(t).strip()][:3] or ["电力供需"],
                "sources": good_sources[:4],
            }
            if raw.get("region"):
                entry["region"] = str(raw["region"]).strip()
            if raw.get("hotspot"):
                entry["hotspot"] = str(raw["hotspot"]).strip()
            p_stage = raw.get("projectStage") if raw.get("projectStage") in {"规划核准", "开工建设", "并网投产"} else _infer_digest_project_stage(title, summary)
            if p_stage:
                entry["projectStage"] = p_stage
                if "电力工程" not in entry["topics"]:
                    entry["topics"] = ["电力工程"] + entry["topics"][:2]
            existing_day["items"].append(entry)
            existing_day_keys.add(tkey)
            seen_titles.add(tkey)
            added_items += 1
            day_added += 1

        ov_brief = trim_clean(draft.get("overviewBrief", ""), 240)
        if ov_brief and len(ov_brief) >= 24:
            existing_day["overviewBrief"] = ov_brief
        if existing_day["items"]:
            days_by_date[day_date] = existing_day
        if (day_added > 0 and draft.get("status") == "pending") or draft_dirty:
            if day_added > 0 and draft.get("status") == "pending":
                draft["status"] = "published"
                draft["publishedAt"] = datetime.now(CHINA).isoformat(timespec="seconds")
            path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    digest["days"] = sorted(days_by_date.values(), key=lambda d: d["date"], reverse=True)[:400]
    digest_path.write_text(json.dumps(digest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Synchronize Hotspot Overview (`data/hotspots.json`) daily pulse & topic latest linked dates
    hs_path = DATA / "hotspots.json"
    if hs_path.exists() and digest["days"]:
        hs = json.loads(hs_path.read_text(encoding="utf-8"))
        latest_d = digest["days"][0]
        brief_txt = str(latest_d.get("overviewBrief") or "").strip()
        if not brief_txt:
            top_titles = [it["title"].rstrip("。；;") for it in latest_d.get("items", [])[:3] if it.get("title")]
            brief_txt = "；".join(top_titles) + "。" if top_titles else ""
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

    total_items = sum(len(d["items"]) for d in digest["days"])
    return added_items, total_items, quarantined_reposts


def auto_publish_views() -> tuple[int, int, int]:
    views_path = DATA / "views.json"
    if not views_path.exists():
        return 0, 0, 0
    data = json.loads(views_path.read_text(encoding="utf-8-sig"))
    ids = {v["id"] for v in data.get("views", [])}
    pairs = {(v["source"]["url"], v["quote"]) for v in data.get("views", [])}

    rev_dir = REVIEW / "views"
    if not rev_dir.is_dir():
        return 0, len(data.get("views", [])), 0

    fields = ("id", "theme", "speaker", "speakerRole", "relay", "category", "kind", "topics", "judgement", "quote", "quoteZh", "metric", "source")
    added = 0
    quarantined_reposts = 0
    for path in sorted(rev_dir.glob("*.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        file_added = 0
        draft_dirty = False
        for view in draft.get("views", []):
            if view.get("decision") == "rejected":
                continue
            if view.get("quoteCheck") != "exact" and view.get("verified") is not True:
                continue
            speaker = str(view.get("speaker") or "").strip()
            judgement = str(view.get("judgement") or "").strip()
            quote = str(view.get("quote") or "").strip()
            if not speaker or not judgement or not quote or len(judgement) > 80:
                continue
            if speaker in {"业内", "业内人士", "机构研报", "市场人士", "分析人士", "专家"}:
                continue
            if view.get("category") not in CATEGORIES or view.get("kind") not in KINDS:
                continue
            src = view.get("source") or {}
            s_url = str(src.get("url") or "").strip()
            s_date = str(src.get("date") or "")[:10]
            s_title = str(src.get("title") or "").strip()
            s_pub = str(src.get("publisher") or "").strip()
            if is_secondary_repost_source(s_url, s_pub):
                quarantined_reposts += 1
                if view.get("quarantineReason") != "secondary_repost_portal":
                    view["quarantineReason"] = "secondary_repost_portal"
                    draft_dirty = True
                continue
            if not (valid_pub_url(s_url, s_pub) and DATE_RE.fullmatch(s_date) and s_title and s_pub):
                continue
            vid = str(view.get("id") or f"auto-{s_date}-{len(ids)+1:04d}").strip()
            if vid in ids or (s_url, quote) in pairs:
                continue
            topics = [t for t in (view.get("topics") or []) if t in TOPICS]
            if not topics:
                topics = ["电力供需"]
            theme = view.get("theme") if view.get("theme") in THEMES else infer_theme(topics, f"{judgement} {quote}")
            if theme not in THEMES:
                continue
            out = {k: view.get(k) for k in fields if view.get(k) not in (None, "", [])}
            out["id"] = vid
            out["theme"] = theme
            out["topics"] = topics
            out["source"] = {"title": s_title, "publisher": s_pub, "date": s_date, "url": s_url}
            data["views"].append(out)
            ids.add(vid)
            pairs.add((s_url, quote))
            view["decision"] = "approved"
            added += 1
            file_added += 1
        if file_added > 0 or draft_dirty:
            if file_added > 0:
                draft["status"] = "published"
                draft["publishedAt"] = datetime.now(CHINA).isoformat(timespec="seconds")
            path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

    if added > 0:
        data["views"].sort(key=lambda v: (v["source"]["date"], v["id"]), reverse=True)
        data["updated"] = datetime.now(CHINA).strftime("%Y-%m-%d")
        views_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    return added, len(data["views"]), quarantined_reposts


def auto_publish_policies() -> tuple[int, int]:
    cat_path = DATA / "policies.json"
    if not cat_path.exists():
        return 0, 0
    catalog = json.loads(cat_path.read_text(encoding="utf-8-sig"))
    by_id = {p["id"]: p for p in catalog.get("items", [])}
    rev_dir = REVIEW / "policies"
    if not rev_dir.is_dir():
        return 0, sum(1 for p in catalog["items"] if p.get("reviewStatus") == "reviewed")

    today = datetime.now(CHINA).date().isoformat()
    published_cnt = 0
    for path in sorted(rev_dir.glob("*.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        pid = draft.get("id")
        item = by_id.get(pid)
        if not item or item.get("reviewStatus") == "reviewed":
            continue
        # Ensure official policy URL itself is not a secondary portal repost
        if is_secondary_repost_source(item.get("url", ""), item.get("issuer", "")):
            continue
        valid_hl = []
        for h in draft.get("highlights", []):
            if h.get("drop"):
                continue
            txt = str(h.get("text") or "").strip()
            if txt and len(txt) <= 110 and (h.get("quoteFound") or h.get("verified")):
                valid_hl.append(txt)
        impact = str(draft.get("impact") or "").strip()
        ana = draft.get("analysis") if isinstance(draft.get("analysis"), dict) else {}
        ana_ok = (
            isinstance(ana.get("targets"), list) and bool(ana["targets"])
            and isinstance(ana.get("newExpressions"), list) and bool(ana["newExpressions"])
            and all(isinstance(ana.get(k), str) and bool(ana.get(k).strip()) for k in ("macro", "micro", "supplyDemandImpact"))
        )
        if len(valid_hl) < 2 or not (0 < len(impact) <= 160) or not ana_ok:
            continue
        item.update(
            highlights=valid_hl,
            impact=impact,
            analysis=ana,
            reviewStatus="reviewed",
            reviewedOn=today,
            locator=str(draft.get("locator") or item.get("locator") or "").strip(),
            noteProcess="DeepSeek深度起草，原文引语逐字核验自动发布（纳入每周人工抽查台账）",
        )
        if item.get("issuer") == "发文机关待复核" and draft.get("issuers"):
            item["issuer"], item["issuers"] = issuer_label(draft["issuers"]), draft["issuers"]
        if draft.get("relevance") in ("high", "medium", "low"):
            item["relevance"] = draft["relevance"]
        terms = [t for t in draft.get("keyTerms", []) if any(t in h for h in valid_hl)]
        if terms:
            item["keyTerms"] = terms
        item.pop("highlightKind", None)
        draft["status"] = "published"
        draft["publishedAt"] = datetime.now(CHINA).isoformat(timespec="seconds")
        path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        published_cnt += 1

    if published_cnt > 0:
        cat_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    reviewed_total = sum(1 for p in catalog["items"] if p.get("reviewStatus") == "reviewed")
    return published_cnt, reviewed_total


def _deterministic_sample(items: list[dict], key_fn, week_tag: str, max_k: int) -> list[dict]:
    ranked = sorted(
        items,
        key=lambda x: hashlib.sha256(f"{week_tag}:{key_fn(x)}".encode("utf-8")).hexdigest(),
    )
    return ranked[:max_k]


def generate_weekly_spotcheck_ledger(quarantined_digest: int, quarantined_views: int) -> Path:
    """Generate a deterministic weekly human spot-check ledger under `data/review/spotcheck/` (A-1)."""
    now_cn = datetime.now(CHINA)
    today_s = now_cn.date().isoformat()
    iso_yr, iso_wk, _ = now_cn.isocalendar()
    week_tag = f"{iso_yr}-W{iso_wk:02d}"
    cutoff_s = (now_cn.date() - timedelta(days=7)).isoformat()

    digest = json.loads((DATA / "digest.json").read_text("utf-8")) if (DATA / "digest.json").is_file() else {"days": []}
    views = json.loads((DATA / "views.json").read_text("utf-8-sig")) if (DATA / "views.json").is_file() else {"views": []}
    policies = json.loads((DATA / "policies.json").read_text("utf-8-sig")) if (DATA / "policies.json").is_file() else {"items": []}

    recent_digest = [
        {"date": d["date"], **it}
        for d in digest.get("days", [])
        if d.get("date", "") >= cutoff_s
        for it in d.get("items", [])
    ]
    recent_views = [
        v for v in views.get("views", [])
        if str((v.get("source") or {}).get("date") or "") >= cutoff_s
    ]
    recent_policies = [
        p for p in policies.get("items", [])
        if str(p.get("reviewedOn") or "") >= cutoff_s
    ]

    # Count legacy secondary-portal items currently in historical dataset for transparent tracking
    legacy_repost_digest = sum(
        1 for d in digest.get("days", [])
        for it in d.get("items", [])
        if all(is_secondary_repost_source(s.get("url", ""), s.get("publisher", "")) for s in (it.get("sources") or []))
    )
    legacy_repost_views = sum(
        1 for v in views.get("views", [])
        if is_secondary_repost_source((v.get("source") or {}).get("url", ""), (v.get("source") or {}).get("publisher", ""))
    )

    sampled_digest = _deterministic_sample(recent_digest, lambda x: x.get("title", ""), week_tag, 5)
    sampled_views = _deterministic_sample(recent_views, lambda x: x.get("id", ""), week_tag, 5)
    sampled_policies = _deterministic_sample(recent_policies, lambda x: x.get("id", ""), week_tag, 4)

    spot_dir = REVIEW / "spotcheck"
    spot_dir.mkdir(parents=True, exist_ok=True)
    json_out = spot_dir / "weekly-spotcheck-latest.json"
    md_out = spot_dir / "weekly-spotcheck-latest.md"

    payload = {
        "schemaVersion": 1,
        "weekTag": week_tag,
        "windowStart": cutoff_s,
        "windowEnd": today_s,
        "allowedAutoPublishScopes": sorted(ALLOWED_AUTO_PUBLISH_SCOPES),
        "quarantinedSecondaryRepostsThisRun": {
            "digest": quarantined_digest,
            "views": quarantined_views,
        },
        "historicalSecondaryRepostInventory": {
            "digest": legacy_repost_digest,
            "views": legacy_repost_views,
        },
        "recentPublishedCounts": {
            "digest7d": len(recent_digest),
            "views7d": len(recent_views),
            "policies7d": len(recent_policies),
        },
        "sampledDigest": [
            {
                "date": x["date"],
                "title": x["title"],
                "publisher": (x.get("sources") or [{}])[0].get("publisher", ""),
                "url": (x.get("sources") or [{}])[0].get("url", ""),
            }
            for x in sampled_digest
        ],
        "sampledViews": [
            {
                "id": v["id"],
                "speaker": v["speaker"],
                "judgement": v["judgement"],
                "quote": v["quote"],
                "publisher": (v.get("source") or {}).get("publisher", ""),
                "url": (v.get("source") or {}).get("url", ""),
            }
            for v in sampled_views
        ],
        "sampledPolicies": [
            {
                "id": p["id"],
                "title": p["title"],
                "number": p.get("number", ""),
                "reviewedOn": p.get("reviewedOn", ""),
                "impact": p.get("impact", ""),
                "url": p.get("url", ""),
            }
            for p in sampled_policies
        ],
    }
    json_out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    md_lines = [
        f"# 自动发布内容每周人工抽查台账（{week_tag}）",
        "",
        f"- **统计窗口**：`{cutoff_s}` 至 `{today_s}`",
        "- **自动发布允许范围**：仅限 `digest`（精选动态）、`views`（原文逐字核验观点）、`policies`（单篇政策五维提要）；【知识】机制卡、速查表与五年规划台账严禁自动发布",
        f"- **近 7 日自动入库量**：动态 `{len(recent_digest)}` 条 · 观点 `{len(recent_views)}` 条 · 政策要点 `{len(recent_policies)}` 份",
        f"- **本轮拦截隔离的二次转载门户候选**：动态 `{quarantined_digest}` 条 · 观点 `{quarantined_views}` 条（已拦截搜狐/新浪财经/东财/网易/同花顺等二次转载源直接入库）",
        "",
        "## 一、近 7 日精选动态抽查样本",
        "",
    ]
    if sampled_digest:
        for x in sampled_digest:
            src0 = (x.get("sources") or [{}])[0]
            md_lines.append(f"- [ ] `{x['date']}` **{x['title']}**（来源：{src0.get('publisher', '')} · [原文核对]({src0.get('url', '')})）")
    else:
        md_lines.append("- 近 7 日无新增自动发布动态样本。")

    md_lines.extend(["", "## 二、近 7 日各方观点逐字引语抽查样本", ""])
    if sampled_views:
        for v in sampled_views:
            src = v.get("source") or {}
            md_lines.append(
                f"- [ ] `{v['id']}` **{v['speaker']}**：{v['judgement']} "
                f"（原文引语：「{v['quote'][:65]}」 · 来源：{src.get('publisher', '')} · [原文核对]({src.get('url', '')})）"
            )
    else:
        md_lines.append("- 近 7 日无新增自动发布观点样本。")

    md_lines.extend(["", "## 三、近 7 日政策五维提要抽查样本", ""])
    if sampled_policies:
        for p in sampled_policies:
            num_s = f"（{p['number']}）" if p.get("number") else ""
            md_lines.append(f"- [ ] `{p.get('reviewedOn', '')}` **{p['title']}**{num_s}：{p.get('impact', '')}（[官方原文]({p.get('url', '')})）")
    else:
        md_lines.append("- 近 7 日无新增自动发布政策提要样本。")

    md_out.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    return md_out


def main() -> None:
    enforce_scope_guard()
    d_add, d_tot, d_quar = auto_publish_digests()
    v_add, v_tot, v_quar = auto_publish_views()
    p_add, p_tot = auto_publish_policies()
    spot_md = generate_weekly_spotcheck_ledger(d_quar, v_quar)
    print(
        f"[AUTO-PUBLISH] digest: +{d_add} items (total {d_tot}, quarantined_reposts={d_quar}) | "
        f"views: +{v_add} exact-verified views (total {v_tot}, quarantined_reposts={v_quar}) | "
        f"policies: +{p_add} verbatim-verified 5D notes (reviewed {p_tot}) | "
        f"spotcheck={spot_md.relative_to(ROOT)}"
    )


    try:
        import evolve_hotspots
        evolve_hotspots.main_programmatic(use_deepseek=bool(os.environ.get("DEEPSEEK_API_KEY")))
    except Exception as exc:
        print(f"[auto_publish_verified] evolve_hotspots error: {exc}", file=sys.stderr)
        raise


if __name__ == "__main__":
    main()
