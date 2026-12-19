#!/usr/bin/env python3
"""First-Party Frontier AI, Cloud Infrastructure & Global Energy Technical Disclosure Harvester
with Linked-PDF Deep Parsing and Quantitative Key-Metric Extraction.

Solves two structural blind spots in traditional government/utility-only energy crawlers:
1. Source Coverage: Directly polls first-party RSS/Atom/API feeds from OpenAI, Google AI,
   Microsoft Research, NVIDIA, Ember, Carbon Brief, U.S. EIA, Oxford Energy (OIES), and
   arXiv cross-disciplinary (`cs.CY` / `cs.DC` / `cs.AI` / `eess.SY`) AI-power preprints,
   bypassing Google News aggregator throttling.
2. Quantitative Extraction: Automatically follows linked first-party technical PDFs embedded
   inside announcement posts (e.g., `cdn.openai.com/pdf/inference-energy-and-water-use.pdf`
   inside `openai.com/index/how-much-water-and-electricity-does-ai-use`), extracts full text
   via `pdftotext`, and deterministically parses per-query `Wh`, `mL` (direct & indirect grid
   water), `g CO2e`, `PUE`/`WUE`, `MW`/`GW`/`TWh`, percentiles (median / P90 / mean), and
   efficiency trajectories into `data/review/frontier-ai-energy/extracted-metrics-latest.json`
   and `data/review/digest/` for `auto_publish_verified.py` & `evolve_hotspots.py`.
"""
from __future__ import annotations

import argparse
import html
import json
import re
import shutil
import subprocess
import tempfile
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

from international_sources import AGENT as UA, collect_channel

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW_DIGEST = DATA / "review" / "digest"
REVIEW_FRONTIER = DATA / "review" / "frontier-ai-energy"
CHINA = timezone(timedelta(hours=8))

FRONTIER_FEEDS = [
    {
        "id": "openai_news",
        "publisher": "OpenAI",
        "url": "https://openai.com/news/rss.xml",
        "kind": "rss",
        "requireEnergyFilter": True,
        "defaultHotspot": "aidc-power-2026",
        "defaultTopics": ["电力供需", "国际"],
    },
    {
        "id": "google_ai",
        "publisher": "Google AI",
        "url": "https://blog.google/technology/ai/rss/",
        "kind": "rss",
        "requireEnergyFilter": True,
        "defaultHotspot": "aidc-power-2026",
        "defaultTopics": ["电力供需", "国际"],
    },
    {
        "id": "microsoft_research",
        "publisher": "Microsoft Research",
        "url": "https://www.microsoft.com/en-us/research/feed/",
        "kind": "rss",
        "requireEnergyFilter": True,
        "defaultHotspot": "aidc-power-2026",
        "defaultTopics": ["电力供需", "国际"],
    },
    {
        "id": "nvidia_blog",
        "publisher": "NVIDIA",
        "url": "https://blogs.nvidia.com/feed/",
        "kind": "rss",
        "requireEnergyFilter": True,
        "defaultHotspot": "aidc-power-2026",
        "defaultTopics": ["电力供需", "国际"],
    },
    {
        "id": "ember_energy",
        "publisher": "Ember",
        "kind": "official",
        "requireEnergyFilter": False,
        "defaultHotspot": "",
        "defaultTopics": ["电力供需", "新能源", "国际"],
    },
    {
        "id": "carbon_brief",
        "publisher": "Carbon Brief",
        "url": "https://www.carbonbrief.org/feed/",
        "kind": "rss",
        "requireEnergyFilter": True,
        "defaultHotspot": "",
        "defaultTopics": ["电力供需", "新能源", "国际"],
    },
    {
        "id": "eia_today",
        "publisher": "U.S. EIA",
        "kind": "official",
        "requireEnergyFilter": False,
        "defaultHotspot": "",
        "defaultTopics": ["电力供需", "天然气", "国际"],
    },
    {
        "id": "oxford_energy",
        "publisher": "Oxford Institute for Energy Studies",
        "kind": "official",
        "requireEnergyFilter": False,
        "defaultHotspot": "",
        "defaultTopics": ["天然气", "电力市场", "国际"],
    },
    {
        "id": "arxiv_ai_power",
        "publisher": "arXiv (AI & Power Infrastructure)",
        "url": (
            "https://export.arxiv.org/api/query?search_query="
            "all:(%22data+center%22+OR+%22LLM+inference%22+OR+%22AI+inference%22)+AND+"
            "all:(%22electricity%22+OR+%22watt-hours%22+OR+%22power+grid%22+OR+%22water+consumption%22+OR+%22load+flexibility%22)"
            "&sortBy=submittedDate&sortOrder=descending&max_results=8"
        ),
        "kind": "atom",
        "requireEnergyFilter": True,
        "defaultHotspot": "aidc-power-2026",
        "defaultTopics": ["电力供需", "国际"],
    },
]

# Strict energy/power/water relevance gate for general AI/tech feeds
ENERGY_TITLE_OR_BODY_RE = re.compile(
    r"\b(?:electricity|electric\s+power|energy\s+use|energy\s+consumption|power\s+consumption|"
    r"watt-hours?|kilowatt|megawatt|gigawatt|terawatt|data\s+cent(?:er|re)s?\s+(?:power|energy|water|grid|load|flexibility)|"
    r"pue|wue|power\s+grid|grid\s+reliability|water\s+and\s+electricity|water\s+and\s+energy|"
    r"water\s+consumption|cooling\s+water|clean\s+energy|nuclear\s+power|geothermal|solar|wind\s+power)\b",
    re.I,
)

# High-precision quantitative metric regexes covering both micro (Wh/query, mL/query, g CO2e) and macro (MW/GW/TWh/%)
METRIC_PATTERNS = [
    ("per_query_energy", re.compile(r"\b\d+(?:\.\d+)?\s*(?:[Ww]att-hours?|kWh|Wh|[Jj]oules?|kJ)(?:\s*per\s+(?:query|prompt|request|token))?\b")),
    ("water_volume", re.compile(r"\b\d+(?:\.\d+)?\s*(?:millilit(?:er|re)s?|mL|lit(?:er|re)s?|gallons?|L/kWh)\b", re.I)),
    ("carbon_emissions", re.compile(r"\b\d+(?:\.\d+)?\s*(?:grams?|g|kg|Mt)\s*(?:of\s+)?CO[2₂](?:e|-equivalent)?\b", re.I)),
    ("macro_power_energy", re.compile(r"\b\d+(?:,\d{3})*(?:\.\d+)?\s*(?:MW|GW|MWh|GWh|TWh)\b")),
    ("efficiency_ratio", re.compile(r"\b(?:PUE|WUE)\s*(?:of|=|:)?\s*\d+(?:\.\d+)?|\b\d+(?:\.\d+)?%\s*(?:reduction|fall|drop|lower|increase|rise|share)\b", re.I)),
]

PDF_LINK_RE = re.compile(r'href=["\'](https?://[^"\']+?\.pdf(?:\?[^"\']*)?)["\']', re.I)


def http_fetch(url: str, timeout: int = 22, max_bytes: int = 4_000_000) -> bytes:
    for attempt in range(2):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read(max_bytes)
        except Exception:
            if attempt == 1:
                return b""
            time.sleep(1.2)
    return b""


def clean_text(raw: str) -> str:
    txt = html.unescape(re.sub(r"<[^>]+>", " ", raw or ""))
    return re.sub(r"\s+", " ", txt).strip()


def extract_pdf_text(pdf_url: str, max_chars: int = 18000) -> str:
    if not shutil.which("pdftotext"):
        return ""
    pdf_bytes = http_fetch(pdf_url, timeout=28, max_bytes=6_000_000)
    if not pdf_bytes or not pdf_bytes.startswith(b"%PDF"):
        return ""
    try:
        with tempfile.NamedTemporaryFile(suffix=".pdf") as tf:
            tf.write(pdf_bytes)
            tf.flush()
            out = subprocess.check_output(["pdftotext", tf.name, "-"], text=True, timeout=20)
            return re.sub(r"\s+", " ", out).strip()[:max_chars]
    except Exception:
        return ""


def inspect_page_and_pdfs(url: str) -> dict[str, Any]:
    """Fetch HTML page, discover any linked first-party technical PDFs, and extract structured metrics."""
    if url.lower().endswith(".pdf"):
        pdf_txt = extract_pdf_text(url)
        metrics = extract_quantitative_metrics(pdf_txt)
        return {"pageText": pdf_txt[:3000], "linkedPdfs": [url], "pdfExcerpt": pdf_txt[:3500], "metrics": metrics}

    raw_bytes = http_fetch(url, timeout=22, max_bytes=1_800_000)
    if not raw_bytes:
        return {"pageText": "", "linkedPdfs": [], "pdfExcerpt": "", "metrics": {}}

    html_str = raw_bytes.decode("utf-8", errors="replace")
    pdf_urls = []
    for m in PDF_LINK_RE.finditer(html_str):
        pu = m.group(1)
        if pu not in pdf_urls:
            pdf_urls.append(pu)

    cleaned_html = re.sub(r"(?is)<(script|style|nav|footer|svg)[^>]*>.*?</\1>", " ", html_str)
    paras = [clean_text(p) for p in re.findall(r"(?is)<(?:p|li)[^>]*>(.*?)</(?:p|li)>", cleaned_html)]
    paras = [p for p in paras if len(p) >= 20]
    page_text = " ".join(paras)[:4500]

    pdf_excerpt = ""
    if pdf_urls:
        pdf_excerpt = extract_pdf_text(pdf_urls[0], max_chars=18000)

    combined = f"{page_text} {pdf_excerpt}"
    metrics = extract_quantitative_metrics(combined)
    return {
        "pageText": page_text[:2600],
        "linkedPdfs": pdf_urls[:3],
        "pdfExcerpt": pdf_excerpt[:3000],
        "metrics": metrics,
    }


def extract_quantitative_metrics(text: str) -> dict[str, Any]:
    """Extract structured quantitative energy, power, water, and carbon metrics + high-density sentences."""
    if not text:
        return {"mentions": {}, "keySentences": []}
    mentions: dict[str, list[str]] = {}
    for key, pat in METRIC_PATTERNS:
        hits = []
        for m in pat.finditer(text):
            val = re.sub(r"\s+", " ", m.group(0)).strip()
            if val not in hits:
                hits.append(val)
            if len(hits) >= 10:
                break
        if hits:
            mentions[key] = hits

    # Score sentences by density of quantitative power/water/percentile tokens
    sents = re.split(r"(?<=[.。!?])\s+", text)
    scored_sents = []
    for s in sents:
        s_clean = s.strip()
        if len(s_clean) < 35 or len(s_clean) > 360:
            continue
        score = sum(len(pat.findall(s_clean)) * 2 for _, pat in METRIC_PATTERNS)
        if re.search(r"\b(?:median|mean|average|90th\s+percentile|P90|pretraining|indirect\s+water|onsite\s+water|PUE|WUE)\b", s_clean, re.I):
            score += 3
        if score >= 3:
            scored_sents.append((score, s_clean))
    scored_sents.sort(key=lambda x: x[0], reverse=True)
    top_sents = []
    for _, sc in scored_sents:
        if sc not in top_sents:
            top_sents.append(sc)
        if len(top_sents) >= 8:
            break
    return {"mentions": mentions, "keySentences": top_sents}


def parse_feed_entries(feed_cfg: dict[str, Any], since_dt: datetime) -> list[dict[str, Any]]:
    if feed_cfg["kind"] == "official":
        keys = [feed_cfg["id"]]
        if feed_cfg["id"] == "ember_energy":
            keys.append("ember_insights")
        rows = []
        for key in keys:
            items, status, failed = collect_channel(key, since_dt.date().isoformat(), datetime.now(CHINA).date().isoformat())
            if failed:
                print(f"[FRONTIER] {key} {status}")
            for item in items:
                row = {field: item[field] for field in ("title", "publisher", "url", "date", "snippet")}
                row.update(feedId=feed_cfg["id"], defaultHotspot=feed_cfg["defaultHotspot"],
                           defaultTopics=feed_cfg["defaultTopics"])
                rows.append(row)
        return rows
    raw = http_fetch(feed_cfg["url"])
    if not raw:
        return []
    try:
        root = ET.fromstring(raw)
    except ET.ParseError:
        return []

    out = []
    if feed_cfg["kind"] == "rss":
        for node in root.iter("item"):
            title = clean_text(node.findtext("title") or "")
            link = (node.findtext("link") or "").strip()
            desc = clean_text(node.findtext("description") or "")
            pub_raw = node.findtext("pubDate") or ""
            try:
                pub_dt = parsedate_to_datetime(pub_raw).astimezone(CHINA)
            except Exception:
                continue
            if not title or not link or pub_dt < since_dt:
                continue
            if feed_cfg["requireEnergyFilter"] and not ENERGY_TITLE_OR_BODY_RE.search(f"{title} {desc}"):
                continue
            out.append({
                "feedId": feed_cfg["id"],
                "publisher": feed_cfg["publisher"],
                "title": title,
                "url": link,
                "date": pub_dt.strftime("%Y-%m-%d"),
                "snippet": desc[:320],
                "defaultHotspot": feed_cfg["defaultHotspot"],
                "defaultTopics": feed_cfg["defaultTopics"],
            })
    else:
        ns = {"a": "http://www.w3.org/2005/Atom"}
        for ent in root.findall("a:entry", ns):
            title = clean_text(ent.findtext("a:title", "", ns))
            link = (ent.findtext("a:id", "", ns) or "").strip()
            desc = clean_text(ent.findtext("a:summary", "", ns))
            pub_raw = (ent.findtext("a:published", "", ns) or "")[:10]
            if not title or not link or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", pub_raw):
                continue
            pub_dt = datetime.strptime(pub_raw, "%Y-%m-%d").replace(tzinfo=CHINA)
            if pub_dt < since_dt:
                continue
            if feed_cfg["requireEnergyFilter"] and not ENERGY_TITLE_OR_BODY_RE.search(f"{title} {desc}"):
                continue
            out.append({
                "feedId": feed_cfg["id"],
                "publisher": feed_cfg["publisher"],
                "title": title,
                "url": link,
                "date": pub_raw,
                "snippet": desc[:320],
                "defaultHotspot": feed_cfg["defaultHotspot"],
                "defaultTopics": feed_cfg["defaultTopics"],
            })
    return out




def stage_frontier_digest_drafts(inspected: list[dict[str, Any]]) -> int:
    """Stage high-signal frontier AI & global energy items with extracted metrics into data/review/digest/
    so `auto_publish_verified.py` deterministically promotes verified primary-source items."""
    import os as _os
    REVIEW_DIGEST.mkdir(parents=True, exist_ok=True)
    digest_path = DATA / "digest.json"
    from digest_drafts import open_draft, save_draft

    now = datetime.now(CHINA)
    published = set()
    existing_urls: set[str] = set()
    if digest_path.is_file():
        for d in json.loads(digest_path.read_text(encoding="utf-8")).get("days", []):
            if d.get("items"):
                published.add(d["date"])
            for it in d.get("items", []):
                for s in it.get("sources", []):
                    if s.get("url"):
                        existing_urls.add(s["url"].rstrip("/"))

    staged = 0
    by_date: dict[str, list[dict[str, Any]]] = {}
    for item in inspected:
        if open_draft(REVIEW_DIGEST, item.get("date"), now, published) is None:
            continue
        u_norm = item["url"].rstrip("/")
        if u_norm in existing_urls:
            continue
        # Only auto-stage items that carry concrete quantitative metrics or linked technical PDFs
        has_metrics = bool(item.get("metrics", {}).get("mentions"))
        has_pdf = bool(item.get("linkedPdfs"))
        if not (has_metrics or has_pdf):
            continue

        # Optional DeepSeek Chinese executive translation if DEEPSEEK_API_KEY is available in CI
        zh_title = ""
        zh_summary = ""
        if _os.environ.get("DEEPSEEK_API_KEY"):
            try:
                import sys as _sys
                _sys.path.insert(0, str(ROOT / "scripts"))
                from deepseek_engine import call_deepseek_max
                prompt = (
                    "请将以下前沿AI或国际能源机构一手技术披露提炼为中文能源电力动态简讯（严格保留全部实测数字、分位数与单位，严禁编造）：\n"
                    f"机构：{item['publisher']} | 日期：{item['date']} | 原标题：{item['title']}\n"
                    f"摘要：{item.get('snippet','')}\n"
                    f"提取定量指标：{json.dumps(item.get('metrics',{}).get('mentions',{}), ensure_ascii=False)}\n"
                    f"原文关键句：{' '.join(item.get('keySentences',[])[:4])}\n"
                    '请仅输出JSON：{"title": "不超过48字的平实中文标题（含核心数值）", "summary": "150-280字平实中文摘要，写清样本口径、核心电耗/水耗/装机指标及对电力供需规划的启示"}'
                )
                resp_txt, _ = call_deepseek_max(prompt, system_prompt="你是能源电力供需研究平台首席编辑，只输出合法JSON。", max_tokens=1200)
                m_js = re.search(r"\{[\s\S]*\}", resp_txt or "")
                if m_js:
                    parsed = json.loads(m_js.group(0))
                    zh_title = str(parsed.get("title") or "").strip()[:52]
                    zh_summary = str(parsed.get("summary") or "").strip()[:340]
            except Exception:
                pass

        if not (zh_title and zh_summary):
            # Deterministic Chinese wrapper preserving verbatim extracted figures when running without API key
            mentions_flat = []
            for vals in (item.get("metrics", {}).get("mentions") or {}).values():
                mentions_flat.extend(vals[:3])
            m_str = "、".join(mentions_flat[:6])
            ks_str = " ".join(item.get("keySentences") or [])[:210]
            zh_title = f"{item['publisher']}发布一手技术报告：{item['title'][:34]}"[:52]
            zh_summary = f"{item['publisher']}于{item['date']}公开发布《{item['title']}》一手研究" + (
                f"（提取关键定量指标：{m_str}）。原文要点：{ks_str}" if m_str else f"：{ks_str or item.get('snippet','')}"
            )
            zh_summary = zh_summary[:340]

        sources = [{"title": item["title"][:110], "publisher": item["publisher"], "date": item["date"], "url": item["url"]}]
        for pu in (item.get("linkedPdfs") or [])[:1]:
            if item["publisher"].lower().split()[0] in pu.lower() or "openai.com" in pu or "oxfordenergy.org" in pu:
                sources.append({"title": f"{item['title'][:90]} (PDF)", "publisher": item["publisher"], "date": item["date"], "url": pu})

        rec: dict[str, Any] = {
            "title": zh_title,
            "summary": zh_summary,
            "topics": item.get("defaultTopics") or ["电力供需", "国际"],
            "sources": sources,
            "region": "国际",
        }
        if item.get("defaultHotspot"):
            rec["hotspot"] = item["defaultHotspot"]
        by_date.setdefault(item["date"], []).append(rec)

    for d_str, new_items in by_date.items():
        draft_p = REVIEW_DIGEST / f"{d_str}.json"
        previous = open_draft(REVIEW_DIGEST, d_str, now, published)
        if previous is None:
            continue
        draft = {**previous, "items": list(previous.get("items", []))}
        cur_urls = {s.get("url", "").rstrip("/") for it in draft.get("items", []) for s in it.get("sources", [])}
        added_here = 0
        for ni in new_items:
            u0 = ni["sources"][0]["url"].rstrip("/")
            if u0 not in cur_urls:
                draft.setdefault("items", []).append(ni)
                cur_urls.add(u0)
                added_here += 1
                staged += 1
        if added_here:
            draft["status"] = "pending"
            save_draft(draft_p, previous, draft)
    return staged

def main() -> int:
    parser = argparse.ArgumentParser(description="Harvest frontier AI & global energy primary disclosures + extract linked PDF metrics.")
    parser.add_argument("--days", type=int, default=7, help="Lookback window in days (default: 7)")
    parser.add_argument("--max-inspect", type=int, default=12, help="Max matched items to deep-inspect HTML/PDF")
    parser.add_argument("--stage-digest", action="store_true", help="Stage verified items with extracted metrics into data/review/digest/")
    args = parser.parse_args()

    now_cst = datetime.now(CHINA)
    since_dt = now_cst - timedelta(days=max(1, args.days))

    matched: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    for cfg in FRONTIER_FEEDS:
        for item in parse_feed_entries(cfg, since_dt):
            if item["url"] not in seen_urls:
                seen_urls.add(item["url"])
                matched.append(item)

    matched.sort(key=lambda x: x["date"], reverse=True)
    inspected = []
    for item in matched[: args.max_inspect]:
        deep = inspect_page_and_pdfs(item["url"])
        # Re-verify relevance after full page fetch
        full_blob = f"{item['title']} {item['snippet']} {deep['pageText']}"
        if not ENERGY_TITLE_OR_BODY_RE.search(full_blob):
            continue
        item["linkedPdfs"] = deep["linkedPdfs"]
        item["metrics"] = deep["metrics"]
        item["keySentences"] = deep["metrics"].get("keySentences", [])[:6]
        inspected.append(item)

    REVIEW_FRONTIER.mkdir(parents=True, exist_ok=True)
    out_file = REVIEW_FRONTIER / "extracted-metrics-latest.json"
    payload = {
        "schemaVersion": 1,
        "updatedAt": now_cst.isoformat(timespec="seconds"),
        "lookbackDays": args.days,
        "feedsPolled": len(FRONTIER_FEEDS),
        "matchedCount": len(inspected),
        "items": inspected,
    }
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"[FRONTIER-AI-ENERGY-SYNC] feeds={len(FRONTIER_FEEDS)} | matched={len(inspected)} | "
        f"with_pdfs={sum(1 for x in inspected if x.get('linkedPdfs'))} | saved={out_file.relative_to(ROOT)}"
    )
    if args.stage_digest:
        staged_cnt = stage_frontier_digest_drafts(inspected)
        print(f'[FRONTIER-AI-ENERGY-STAGED] staged_to_review_digest={staged_cnt}')
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
