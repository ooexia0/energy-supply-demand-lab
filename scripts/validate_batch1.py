#!/usr/bin/env python3
"""Release Calendar Anti-Omission Checker & Batch-1 Asset Validator.

1. Generates `data/review/calendar/overdue-window-reminders.{json,md}` listing every authoritative
   data/report release item that has entered or passed its expected release window without being
   confirmed for the current cycle — providing the deterministic anti-omission checklist feed
   required at the bottom of the weekly briefing (`docs/phase2-blueprint.md` §3.5.1).
2. Validates `data/knowledge/core-terms.json` (30 terms, 100% anchored to the 6 supply-demand themes
   and valid `data/knowledge-graph.json` entity IDs), `data/calendar/release-calendar.json` (35 items),
   and `data/sources/primary-sources-directory.json` (80+ primary official portals, 0 secondary repost domains).
"""
from __future__ import annotations

import datetime as dt
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import auto_publish_verified as apv  # noqa: E402


def main() -> int:
    kg_path = ROOT / "data" / "knowledge-graph.json"
    terms_path = ROOT / "data" / "knowledge" / "core-terms.json"
    cal_path = ROOT / "data" / "calendar" / "release-calendar.json"
    src_path = ROOT / "data" / "sources" / "primary-sources-directory.json"

    for p in (kg_path, terms_path, cal_path, src_path):
        assert p.is_file(), f"Missing required Batch-1 file: {p}"

    kg = json.loads(kg_path.read_text("utf-8"))
    valid_kg_ids = {n["id"] for n in kg.get("nodes", [])}

    # 1. Validate 30 core terms & 6 supply-demand theme anchors
    terms_obj = json.loads(terms_path.read_text("utf-8"))
    theme_ids = {t["id"] for t in terms_obj.get("sixThemes", [])}
    assert len(theme_ids) == 6, f"Expected 6 supply-demand themes, got {len(theme_ids)}"
    terms = terms_obj.get("terms", [])
    assert len(terms) >= 30, f"Expected >= 30 core terms in Batch 1, got {len(terms)}"
    seen_term_ids = set()
    for t in terms:
        tid = t["id"]
        assert tid not in seen_term_ids, f"Duplicate term id: {tid}"
        seen_term_ids.add(tid)
        assert t.get("themeId") in theme_ids, f"{tid} invalid themeId {t.get('themeId')}"
        kg_refs = t.get("kgEntityIds") or []
        assert len(kg_refs) >= 1, f"{tid} must bind >= 1 Knowledge Graph entity ID"
        for eid in kg_refs:
            assert eid in valid_kg_ids, f"{tid} references unknown KG entity ID: {eid}"
        for req_field in ("term", "formulaOrRule", "definition", "typicalPitfall", "usageGuide", "authoritySource"):
            assert len(str(t.get(req_field) or "").strip()) >= 10, f"{tid} missing or too short {req_field}"

    # 2. Validate 35 release calendar items & emit weekly anti-omission reminder list
    cal_obj = json.loads(cal_path.read_text("utf-8"))
    cal_items = cal_obj.get("items", [])
    assert len(cal_items) == 35, f"Expected 35 release calendar items, got {len(cal_items)}"
    ref_today = cal_obj.get("referenceDate") or dt.date.today().isoformat()
    pending_reminders = []
    for item in cal_items:
        url = item.get("officialUrl", "")
        info = urlsplit(url)
        assert info.scheme in {"http", "https"} and info.hostname, f"{item['id']} invalid officialUrl: {url}"
        assert not apv.is_secondary_repost_source(url, item.get("org", "")), f"{item['id']} uses secondary portal: {url}"
        if item.get("windowStatus") in {"in_window_pending", "overdue_pending"}:
            pending_reminders.append({
                "id": item["id"],
                "title": item["title"],
                "org": item["org"],
                "frequency": item["frequency"],
                "expectedWindow": f"{item['nextWindowStart']} 至 {item['nextWindowEnd']}",
                "latestConfirmedPeriod": item["latestConfirmedPeriod"],
                "officialUrl": item["officialUrl"],
                "inPlatformRoute": item["inPlatformRoute"],
            })

    rem_dir = ROOT / "data" / "review" / "calendar"
    rem_dir.mkdir(parents=True, exist_ok=True)
    rem_json = rem_dir / "overdue-window-reminders.json"
    rem_md = rem_dir / "overdue-window-reminders.md"
    rem_payload = {
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "referenceDate": ref_today,
        "pendingWindowCount": len(pending_reminders),
        "items": pending_reminders,
    }
    rem_json.write_text(json.dumps(rem_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    md_lines = [
        "# 本周已进入预计发布窗口待核实入库清单（周报末尾自动防漏项源）",
        "",
        f"- **统计基准日**：`{ref_today}`（共 `{len(pending_reminders)}` 项正处于预计发数窗口或待人工打勾确认）",
        "",
    ]
    for r in pending_reminders:
        md_lines.append(
            f"- **{r['title']}**（{r['org']} · `{r['frequency']}`）｜预计窗口：`{r['expectedWindow']}`｜"
            f"站内已确认最新期次：`{r['latestConfirmedPeriod']}`｜[官方直达]({r['officialUrl']})"
        )
    rem_md.write_text("\n".join(md_lines) + "\n", encoding="utf-8")

    # 3. Validate 80+ primary official data source websites (0 secondary repost domains!)
    src_obj = json.loads(src_path.read_text("utf-8"))
    sites = src_obj.get("sites", [])
    cat_ids = {c["id"] for c in src_obj.get("categories", [])}
    assert len(sites) >= 80, f"Expected >= 80 primary source portals, got {len(sites)}"
    seen_site_ids = set()
    for s in sites:
        sid = s["id"]
        assert sid not in seen_site_ids, f"Duplicate site id: {sid}"
        seen_site_ids.add(sid)
        assert s.get("categoryId") in cat_ids, f"{sid} invalid categoryId"
        info = urlsplit(s.get("url", ""))
        assert info.scheme in {"http", "https"} and info.hostname, f"{sid} invalid URL: {s.get('url')}"
        assert not apv.is_secondary_repost_source(s["url"], s["name"]), (
            f"{sid} blocked: secondary repost portal forbidden in primary sources directory ({s['url']})"
        )
        assert len(str(s.get("keyData") or "").strip()) >= 8, f"{sid} missing keyData"
        assert len(str(s.get("basisTip") or "").strip()) >= 8, f"{sid} missing basisTip"

    print(
        f"[BATCH-1-VALIDATED] terms={len(terms)} (100% KG-anchored across 6 themes) | "
        f"calendar={len(cal_items)} (active_window_reminders={len(pending_reminders)}) | "
        f"primary_sources={len(sites)} (0 secondary repost domains)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
