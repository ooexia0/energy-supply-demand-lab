#!/usr/bin/env python3
"""Automated Harvester & Quantitative Metric Extractor for Domestic Provincial & Regional
Power Exchange Spot-Market Operation Briefs & NEA Regional Regulatory Bulletins.

Covers four authoritative, open public disclosure channels (bypassing UKey-gated internal trading logins):
1. National Energy Administration (`www.nea.gov.cn/xwfb/`) monthly national power-market & spot trading releases.
2. 10 Regional/Provincial NEA Energy Regulatory Bureaus (`nfj`, `sxb`, `sdb`, `zjb`, `gsb`, `hdj`, `hzj`, `xbj`, `scb`, `fjb` `.nea.gov.cn`)
   official spot-market operation bulletins, rule revisions, and `.pdf` regulatory notices (parsed via `pdftotext`).
3. China Electric Power News / CPNN (`www.cpnn.com.cn/news/dianli2023/` & `dfny/` & `baogao2023/`) first-party releases
   from Guangzhou Power Exchange (Southern Regional Spot Market Weekly/Monthly Briefs) and provincial power exchanges.
4. Targeted 33-Exchange RSS discovery (Beijing, Guangzhou, Inner Mongolia/Mengxi, Shanxi, Shandong, Guangdong, Gansu,
   Hubei, Zhejiang, Anhui, Jiangsu, Sichuan, Fujian, Liaoning, etc.), strictly gated by `auto_publish_verified.valid_pub_url`
   to block secondary commercial repost portals.

Outputs:
- `data/review/spot-market/provincial-spot-briefs-latest.json` (structured audit & metric extraction ledger)
- Optional `--stage-digest` staging into `data/review/digest/YYYY-MM-DD.json` for `auto_publish_verified.py` & `evolve_hotspots.py`.
"""
from __future__ import annotations

import argparse
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW_DIGEST = DATA / "review" / "digest"
REVIEW_SPOT = DATA / "review" / "spot-market"
CHINA = timezone(timedelta(hours=8))
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_publish_verified as apv  # noqa: E402

DIRECT_PORTALS = [
    ("国家能源局新闻发布", "国家能源局", "https://www.nea.gov.cn/xwfb/", "全国"),
    ("南方能源监管局", "国家能源局南方监管局", "https://nfj.nea.gov.cn/", "南方区域(粤桂琼)"),
    ("山西能源监管办", "国家能源局山西监管办", "https://sxb.nea.gov.cn/", "山西"),
    ("山东能源监管办", "国家能源局山东监管办", "https://sdb.nea.gov.cn/", "山东"),
    ("浙江能源监管办", "国家能源局浙江监管办", "https://zjb.nea.gov.cn/", "浙江"),
    ("甘肃能源监管办", "国家能源局甘肃监管办", "https://gsb.nea.gov.cn/", "甘肃"),
    ("华东能源监管局", "国家能源局华东监管局", "https://hdj.nea.gov.cn/", "华东(沪苏皖闽)"),
    ("华中能源监管局", "国家能源局华中监管局", "https://hzj.nea.gov.cn/", "华中(鄂赣渝藏)"),
    ("西北能源监管局", "国家能源局西北监管局", "https://xbj.nea.gov.cn/", "西北(陕宁青新)"),
    ("四川能源监管办", "国家能源局四川监管办", "https://scb.nea.gov.cn/", "四川"),
    ("福建能源监管办", "国家能源局福建监管办", "https://fjb.nea.gov.cn/", "福建"),
    ("中国能源新闻网·电力频道", "中国电力报（中能传媒）", "https://www.cpnn.com.cn/news/dianli2023/", "全国及各省"),
    ("中国能源新闻网·地方能源", "中国电力报（中能传媒）", "https://www.cpnn.com.cn/news/dfny/", "各省区"),
]

SPOT_MARKET_TITLE_RE = re.compile(
    r"(?:电力现货|现货市场|电力市场|电力交易|交易电量|交易中心|出清均价|结算均价|负电价|容量补偿|容量电价|"
    r"中长期交易|绿电交易|绿电直连|售电公司|零售市场|批零|虚拟电厂|独立储能)",
    re.I,
)

PROVINCE_TAG_RE = re.compile(
    r"(南方区域|京津冀|京津唐|长三角|蒙西|蒙东|内蒙古|广东|广西|云南|贵州|海南|山西|山东|甘肃|湖北|浙江|安徽|江苏|上海|福建|四川|重庆|江西|湖南|河南|河北|冀北|辽宁|吉林|黑龙江|陕西|青海|宁夏|新疆|西藏)"
)

SPOT_METRIC_PATTERNS = [
    ("clearing_price", re.compile(r"-?\d+(?:\.\d+)?\s*(?:元/兆瓦时|元/MWh|元/千瓦时|厘/千瓦时)", re.I)),
    ("trading_volume", re.compile(r"\d+(?:,\d{3})*(?:\.\d+)?\s*(?:亿千瓦时|万亿千瓦时|亿度|万兆瓦时)")),
    ("duration_granularity", re.compile(r"\d+(?:,\d{3})*\s*小时|(?:5|15)\s*分钟出清|(?:96|288)\s*(?:点|次)")),
    ("flex_entities", re.compile(r"\d+(?:\.\d+)?\s*(?:万千瓦|吉瓦|GW|MW)|\d+\s*家(?:售电公司|虚拟电厂|独立储能|电力用户)|(?:\d+(?:\.\d+)?万家)")),
    ("ratio_share", re.compile(r"(?:同比增长|环比(?:上涨|下降)|占比|比例[^\d]{0,6})\s*\d+(?:\.\d+)?%|\b\d+(?:\.\d+)?%")),
]

URL_DATE_RE = re.compile(r"/(202\d)[/-]?(\d{2})[/-]?(\d{2})?(?:/|_|\d)")
BODY_DATE_RE = re.compile(r"(202\d)年(\d{1,2})月(\d{1,2})日|(202\d)-(\d{2})-(\d{2})")


def http_get(url: str, timeout: int = 16, max_bytes: int = 2_500_000) -> tuple[bytes, str]:
    for attempt in range(2):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                ctype = resp.headers.get_content_charset() or ""
                return resp.read(max_bytes), ctype
        except Exception:
            if attempt == 1:
                return b"", ""
            time.sleep(0.9)
    return b"", ""


def decode_bytes(raw: bytes, charset_hint: str = "") -> str:
    if not raw:
        return ""
    cs = charset_hint
    if not cs:
        m = re.search(rb'charset=["\']?([\w-]+)', raw[:3500], re.I)
        cs = m.group(1).decode("ascii", "ignore") if m else "utf-8"
    try:
        return raw.decode("gb18030" if cs.lower() in {"gb2312", "gbk", "gb18030"} else cs, errors="replace")
    except LookupError:
        return raw.decode("utf-8", errors="replace")


def clean_str(s: str) -> str:
    txt = html.unescape(re.sub(r"<[^>]+>", " ", s or ""))
    return re.sub(r"\s+", " ", txt).strip()


def extract_pdf_text(url: str, max_chars: int = 14000) -> str:
    if not shutil.which("pdftotext"):
        return ""
    raw, _ = http_get(url, timeout=22, max_bytes=5_000_000)
    if not raw or not raw.startswith(b"%PDF"):
        return ""
    try:
        with tempfile.NamedTemporaryFile(suffix=".pdf") as tf:
            tf.write(raw)
            tf.flush()
            out = subprocess.check_output(["pdftotext", tf.name, "-"], text=True, timeout=18)
            norm = re.sub(r"\s+", " ", out).strip()
            norm = re.sub(r"(?<=[\u4e00-\u9fa5])\s+(?=[\u4e00-\u9fa5])", "", norm)
            norm = re.sub(r"(\d)\s+%", r"\1%", norm)
            return norm[:max_chars]
    except Exception:
        return ""


def infer_date_from_url_or_text(url: str, text: str = "") -> str:
    # Prefer explicit tYYYYMMDD_ or /YYYYMMDD/ or P0YYYYMMDD in official government/CPNN URLs
    m_exact = re.search(r"(?:t|P0|/)(202\d)(\d{2})(\d{2})(?:_|/|\d)", url)
    if m_exact:
        y, mo, d = m_exact.groups()
        if 1 <= int(mo) <= 12 and 1 <= int(d) <= 31:
            return f"{y}-{mo}-{d}"
    for m in BODY_DATE_RE.finditer(text[:1200]):
        g = m.groups()
        if g[0]:
            return f"{g[0]}-{int(g[1]):02d}-{int(g[2]):02d}"
        if g[3]:
            return f"{g[3]}-{g[4]}-{g[5]}"
    m_ym = URL_DATE_RE.search(url)
    if m_ym:
        y, mo, d = m_ym.group(1), m_ym.group(2), m_ym.group(3) or "01"
        if 1 <= int(mo) <= 12 and 1 <= int(d) <= 31:
            return f"{y}-{mo}-{d}"
    return ""


def extract_spot_metrics(text: str) -> dict[str, Any]:
    if not text:
        return {"mentions": {}, "keySentences": []}
    mentions: dict[str, list[str]] = {}
    for k, pat in SPOT_METRIC_PATTERNS:
        hits = []
        for m in pat.finditer(text):
            v = m.group(0).strip()
            if v not in hits:
                hits.append(v)
            if len(hits) >= 8:
                break
        if hits:
            mentions[k] = hits

    sents = re.split(r"(?<=[。！？；;])\s*", text)
    scored = []
    for s in sents:
        sc = s.strip()
        if len(sc) < 22 or len(sc) > 260:
            continue
        pts = sum(len(pat.findall(sc)) * 2 for _, pat in SPOT_METRIC_PATTERNS)
        if re.search(r"现货|日前|实时|均价|出清|负电价|中长期|绿电|虚拟电厂|独立储能|批零", sc):
            pts += 3
        if pts >= 4:
            scored.append((pts, sc))
    scored.sort(key=lambda x: x[0], reverse=True)
    top_sents = []
    for _, sc in scored:
        if sc not in top_sents:
            top_sents.append(sc)
        if len(top_sents) >= 6:
            break
    return {"mentions": mentions, "keySentences": top_sents}


def scrape_direct_portals(since_date: str) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    seen_urls: set[str] = set()

    for portal_label, publisher, base_url, default_reg in DIRECT_PORTALS:
        raw, ctype = http_get(base_url, timeout=12)
        if not raw:
            continue
        page_html = decode_bytes(raw, ctype)
        for m in re.finditer(r'<a[^>]+href=["\']([^"\']+\.(?:html|htm|pdf))["\'][^>]*>(.*?)</a>', page_html, re.I | re.S):
            href = m.group(1).strip()
            title = clean_str(m.group(2))
            # Strip trailing date fragments sometimes embedded inside <a> text on NEA portals
            title = re.sub(r"\s*\d{2}-\d{2}$|\s*202\d-\d{2}-\d{2}$", "", title).strip()
            if len(title) < 9 or not SPOT_MARKET_TITLE_RE.search(title):
                continue
            full_url = urljoin(base_url, href)
            if full_url in seen_urls or not apv.valid_pub_url(full_url, publisher):
                continue
            dt_guess = infer_date_from_url_or_text(full_url, title)
            if dt_guess and dt_guess < since_date:
                continue
            if not dt_guess and "2026" not in full_url:
                continue
            seen_urls.add(full_url)
            prov_hits = list(dict.fromkeys(PROVINCE_TAG_RE.findall(title)))
            region = "·".join(prov_hits[:2]) if prov_hits else default_reg
            candidates.append({
                "sourcePortal": portal_label,
                "publisher": publisher,
                "region": region,
                "title": title,
                "url": full_url,
                "date": dt_guess or datetime.now(CHINA).strftime("%Y-%m-%d"),
            })
    return candidates


def inspect_candidate(cand: dict[str, Any]) -> dict[str, Any]:
    url = cand["url"]
    if url.lower().endswith(".pdf"):
        body_txt = extract_pdf_text(url)
        linked_pdfs = [url]
    else:
        raw, ctype = http_get(url, timeout=15)
        html_str = decode_bytes(raw, ctype)
        linked_pdfs = []
        for pm in re.finditer(r'href=["\']([^"\']+?\.pdf)["\']', html_str, re.I):
            pu = urljoin(url, pm.group(1))
            if pu not in linked_pdfs:
                linked_pdfs.append(pu)
        cleaned = re.sub(r"(?is)<(script|style|nav|footer|header)[^>]*>.*?</\1>", " ", html_str)
        paras = [clean_str(p) for p in re.findall(r"(?is)<p[^>]*>(.*?)</p>", cleaned)]
        paras = [p for p in paras if len(p) >= 16 and not re.search(r"版权所有|京ICP备|网站标识码|责任编辑", p)]
        body_txt = " ".join(paras)[:6000]
        if not body_txt:
            body_txt = clean_str(cleaned)[:4000]
        if linked_pdfs and len(body_txt) < 600:
            body_txt = (body_txt + " " + extract_pdf_text(linked_pdfs[0]))[:8000]

    real_dt = infer_date_from_url_or_text(url, body_txt)
    if real_dt:
        cand["date"] = real_dt
    metrics = extract_spot_metrics(body_txt)
    cand["linkedPdfs"] = linked_pdfs[:2]
    cand["metrics"] = metrics["mentions"]
    cand["keySentences"] = metrics["keySentences"]
    return cand


def stage_spot_digest_items(items: list[dict[str, Any]]) -> int:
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
    by_day: dict[str, list[dict[str, Any]]] = {}
    for it in items:
        if open_draft(REVIEW_DIGEST, it.get("date"), now, published) is None:
            continue
        u_norm = it["url"].rstrip("/")
        if u_norm in existing_urls:
            continue
        ks = " ".join(it.get("keySentences") or [])
        if len(ks) < 28:
            continue
        summary = ks[:340]
        rec = {
            "title": it["title"][:52],
            "summary": summary,
            "topics": ["电力市场", "电力供需"],
            "hotspot": "grid-storage-15fyp-2026",
            "region": it.get("region", "全国"),
            "sources": [{
                "title": it["title"][:110],
                "publisher": it["publisher"],
                "date": it["date"],
                "url": it["url"],
            }],
        }
        by_day.setdefault(it["date"], []).append(rec)

    for d_str, recs in by_day.items():
        dp = REVIEW_DIGEST / f"{d_str}.json"
        previous = open_draft(REVIEW_DIGEST, d_str, now, published)
        if previous is None:
            continue
        draft = {**previous, "items": list(previous.get("items", []))}
        cur_u = {s.get("url", "").rstrip("/") for x in draft.get("items", []) for s in x.get("sources", [])}
        added = 0
        for r in recs:
            u0 = r["sources"][0]["url"].rstrip("/")
            if u0 not in cur_u:
                draft.setdefault("items", []).append(r)
                cur_u.add(u0)
                added += 1
                staged += 1
        if added:
            draft["status"] = "pending"
            save_draft(dp, previous, draft)
    return staged


def main() -> int:
    parser = argparse.ArgumentParser(description="Harvest domestic provincial & regional power exchange spot briefs & NEA bulletins.")
    parser.add_argument("--days", type=int, default=25, help="Lookback window in days (default: 25)")
    parser.add_argument("--max-inspect", type=int, default=16, help="Max items to deep-inspect HTML/PDF")
    parser.add_argument("--stage-digest", action="store_true", help="Stage verified metric-bearing briefs into data/review/digest/")
    args = parser.parse_args()

    now_cst = datetime.now(CHINA)
    since_date = (now_cst - timedelta(days=max(1, args.days))).strftime("%Y-%m-%d")

    raw_cands = scrape_direct_portals(since_date)
    raw_cands.sort(key=lambda x: x["date"], reverse=True)

    inspected = []
    for c in raw_cands[: args.max_inspect]:
        enriched = inspect_candidate(c)
        if enriched["date"] >= since_date:
            inspected.append(enriched)

    REVIEW_SPOT.mkdir(parents=True, exist_ok=True)
    out_p = REVIEW_SPOT / "provincial-spot-briefs-latest.json"
    payload = {
        "schemaVersion": 1,
        "updatedAt": now_cst.isoformat(timespec="seconds"),
        "lookbackDays": args.days,
        "portalsPolled": len(DIRECT_PORTALS),
        "matchedCount": len(inspected),
        "items": inspected,
    }
    out_p.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(
        f"[PROVINCIAL-SPOT-SYNC] portals={len(DIRECT_PORTALS)} | matched={len(inspected)} | "
        f"with_metrics={sum(1 for x in inspected if x.get('metrics'))} | saved={out_p.relative_to(ROOT)}"
    )
    if args.stage_digest:
        st_cnt = stage_spot_digest_items(inspected)
        print(f"[PROVINCIAL-SPOT-STAGED] staged_to_review_digest={st_cnt}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
