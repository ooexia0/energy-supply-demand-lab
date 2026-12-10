#!/usr/bin/env python3
"""Strict automated validator for Batch 5 (11 Short-Term Reliability Reports & Weekly Reference Brief)."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ST_PATH = ROOT / "data" / "short-term" / "short-term-reports.json"
WK_PATH = ROOT / "data" / "briefs" / "weekly-reference-briefs.json"

SECONDARY_REPOST_DOMAINS = {
    "finance.sina.com.cn",
    "news.sina.com.cn",
    "163.com",
    "www.163.com",
    "sohu.com",
    "www.sohu.com",
    "news.qq.com",
    "new.qq.com",
    "ifeng.com",
    "news.ifeng.com",
    "eastmoney.com",
    "wap.eastmoney.com",
    "cls.cn",
    "www.cls.cn",
    "36kr.com",
    "xueqiu.com",
    "toutiao.com",
    "baijiahao.baidu.com",
}


def fail(msg: str) -> None:
    print(f"[BATCH5-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def check_url(u: str, ctx: str) -> None:
    parts = urlsplit(u)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        fail(f"{ctx}: invalid URL '{u}'")
    host = parts.hostname.lower()
    if host in SECONDARY_REPOST_DOMAINS or any(host.endswith("." + d) for d in SECONDARY_REPOST_DOMAINS):
        fail(f"{ctx}: secondary repost portal prohibited: '{u}'")


def main() -> None:
    if not ST_PATH.is_file():
        fail(f"missing {ST_PATH}")
    if not WK_PATH.is_file():
        fail(f"missing {WK_PATH}")

    st_doc = json.loads(ST_PATH.read_text(encoding="utf-8"))
    wk_doc = json.loads(WK_PATH.read_text(encoding="utf-8"))

    # 1. Validate 11 Short-Term Supply-Demand & Peak Reliability Reports
    reports = st_doc.get("reports", [])
    if len(reports) != 11:
        fail(f"expected 11 short-term reports (9 domestic + 2 international), got {len(reports)}")

    dom = [r for r in reports if r.get("track") == "domestic"]
    intl = [r for r in reports if r.get("track") == "international_quarterly"]
    if len(dom) != 9 or len(intl) != 2:
        fail(f"track split mismatch: domestic={len(dom)}, international_quarterly={len(intl)}")

    expected_ids = [
        "ST-CN-01",
        "ST-CSG-02",
        "ST-GD-03",
        "ST-GX-04",
        "ST-YN-05",
        "ST-GZ-06",
        "ST-HN-07",
        "ST-EC-08",
        "ST-NW-09",
        "ST-INTL-10",
        "ST-INTL-11",
    ]
    if [r["id"] for r in reports] != expected_ids:
        fail(f"report ID sequence mismatch: {[r['id'] for r in reports]}")

    by_id = {r["id"]: r for r in reports}
    if "外来电" not in by_id["ST-EC-08"]["title"] or "外送" not in by_id["ST-NW-09"]["title"]:
        fail("ST-EC-08 (East China receiving-end) and ST-NW-09 (North/Northwest sending-end) must be independent specialized reports")
    if by_id["ST-EC-08"]["coreContradiction"] == by_id["ST-NW-09"]["coreContradiction"]:
        fail("ST-EC-08 and ST-NW-09 must articulate distinct receiving vs sending primary contradictions")

    for r in reports:
        rid = r["id"]
        secs = r.get("sections", [])
        if len(secs) != 4:
            fail(f"{rid} must have 4 standard sections, got {len(secs)}")
        for s in secs:
            if not s.get("heading") or len(s.get("body", "")) < 110:
                fail(f"{rid} section '{s.get('heading')}' too short or empty")
        if len(r.get("keyMetrics", [])) < 4:
            fail(f"{rid} must have >=4 keyMetrics")
        srcs = r.get("sources", [])
        if len(srcs) < 2:
            fail(f"{rid} must have >=2 primary official sources")
        for src in srcs:
            check_url(src["url"], f"{rid}.sources")

    st_blob = json.dumps(reports, ensure_ascii=False)
    for anchor in ("89,442", "928.72", "729.07", "447.84", "51.11", "355.18", "233.53", "177.71", "32.02"):
        if anchor not in st_blob:
            fail(f"short-term-reports.json missing live verified numeric anchor '{anchor}'")

    # 2. Validate Weekly Reference Brief & Trailing Release-Calendar Anti-Omission Checklist
    wk_briefs = wk_doc.get("briefs", [])
    if len(wk_briefs) < 2:
        fail(f"expected >=2 weekly reference briefs, got {len(wk_briefs)}")

    latest_wk = wk_briefs[0]
    for req_list in ("curatedDynamics", "policyHighlights", "pressAndAgencyViews", "fuelAndHydroTable"):
        if not latest_wk.get(req_list):
            fail(f"latest weekly brief missing non-empty '{req_list}'")

    for pol in latest_wk["policyHighlights"]:
        check_url(pol["url"], f"{latest_wk['briefId']}.policyHighlights")
    for vw in latest_wk["pressAndAgencyViews"]:
        check_url(vw["url"], f"{latest_wk['briefId']}.pressAndAgencyViews")
    for dg in latest_wk["curatedDynamics"]:
        if dg.get("url"):
            check_url(dg["url"], f"{latest_wk['briefId']}.curatedDynamics")

    anti = latest_wk.get("calendarAntiOmissionChecklist", {})
    rem_items = anti.get("items", [])
    if anti.get("pendingCount") != len(rem_items) or len(rem_items) < 1:
        fail(f"weekly brief trailing calendarAntiOmissionChecklist invalid: count={anti.get('pendingCount')}")
    for item in rem_items:
        for fk in ("id", "title", "org", "expectedWindow", "latestConfirmedPeriod", "officialUrl", "inPlatformRoute"):
            if not item.get(fk):
                fail(f"anti-omission item missing field '{fk}': {item}")
        check_url(item["officialUrl"], f"antiOmission[{item['id']}]")

    print(
        f"[BATCH5-VALID-OK] shortTermReports=11 (9 domestic [EastChina vs Northwest split] + 2 intl quarterly) | "
        f"weeklyBriefs={len(wk_briefs)} (latest={latest_wk['briefId']}, trailingAntiOmissionItems={len(rem_items)}, 0 secondary repost URLs)"
    )


if __name__ == "__main__":
    main()
