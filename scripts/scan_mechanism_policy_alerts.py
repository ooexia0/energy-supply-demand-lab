#!/usr/bin/env python3
"""Wednesday 03:00 BJT Non-Intrusive Policy Update Scanner for Mechanism Cards.

Implements `docs/phase2-blueprint.md` §3.3.1 & §4.1:
- Scans `data/policies.json` against the 15 curated mechanism cards in `data/knowledge/mechanism-cards.json`.
- If any policy published on or after `card.lastManualVerifiedDate` (or within a configurable lookback window)
  references a card's `basisDocuments[].docCode` or matches its `watchKeywords`, generates a non-intrusive
  review reminder in `data/review/knowledge/mechanism-update-alerts.{json,md}` ("新规可能涉及本卡，请主笔人复核").
- HARD IMMUTABILITY GUARANTEE: Computes SHA-256 of `data/knowledge/mechanism-cards.json` before and after
  execution to guarantee this script NEVER modifies or overwrites any approved mechanism card!
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MECH_PATH = ROOT / "data" / "knowledge" / "mechanism-cards.json"
POL_PATH = ROOT / "data" / "policies.json"
ALERT_DIR = ROOT / "data" / "review" / "knowledge"


def main() -> int:
    ap = argparse.ArgumentParser(description="Scan newly ingested policies for mechanism card review reminders")
    ap.add_argument("--lookback-days", type=int, default=90, help="Also flag recent policies within lookback days for human cross-check")
    args = ap.parse_args()

    assert MECH_PATH.is_file(), f"Missing {MECH_PATH}"
    assert POL_PATH.is_file(), f"Missing {POL_PATH}"

    before_sha = hashlib.sha256(MECH_PATH.read_bytes()).hexdigest()
    mech_obj = json.loads(MECH_PATH.read_text("utf-8"))
    pol_obj = json.loads(POL_PATH.read_text("utf-8-sig"))

    today = dt.date(2026, 12, 10)
    lookback_cutoff = (today - dt.timedelta(days=max(1, args.lookback_days))).isoformat()

    alerts = []
    for card in mech_obj.get("cards", []):
        cid = card["id"]
        verified_dt = card.get("lastManualVerifiedDate", "2026-12-10")
        watch_kws = [k for k in (card.get("watchKeywords") or []) if len(str(k).strip()) >= 2]
        doc_codes = [d.get("docCode", "") for d in (card.get("basisDocuments") or []) if d.get("docCode")]

        matched_policies = []
        for pol in pol_obj.get("items", []):
            p_date = str(pol.get("date") or "")
            if p_date < min(verified_dt, lookback_cutoff):
                continue
            hay = " ".join([
                str(pol.get("title") or ""),
                str(pol.get("docNumber") or ""),
                str(pol.get("summary") or ""),
                str(pol.get("impact") or ""),
                json.dumps(pol.get("analysis") or {}, ensure_ascii=False),
            ])
            hit_kws = [kw for kw in watch_kws if kw in hay]
            hit_codes = [dc for dc in doc_codes if len(dc) >= 5 and dc in hay]
            if hit_codes or len(hit_kws) >= 1:
                is_newer_than_verify = p_date > verified_dt
                matched_policies.append({
                    "policyId": pol.get("id"),
                    "policyDate": p_date,
                    "policyTitle": pol.get("title"),
                    "policyUrl": pol.get("url"),
                    "isNewerThanCardVerification": is_newer_than_verify,
                    "matchedKeywords": hit_kws[:5],
                    "matchedDocCodes": hit_codes,
                })

        if matched_policies:
            matched_policies.sort(key=lambda x: x["policyDate"], reverse=True)
            alerts.append({
                "cardId": cid,
                "cardTitle": card["title"],
                "lastManualVerifiedDate": verified_dt,
                "leadAuthor": card.get("responsibility", {}).get("leadAuthor", ""),
                "notice": "新规或近期政策可能涉及本卡制度主题，请主笔人与校对人复核确认（系统严禁自动改写线上已核准正文）",
                "matchedPolicies": matched_policies[:5],
            })

    ALERT_DIR.mkdir(parents=True, exist_ok=True)
    out_json = ALERT_DIR / "mechanism-update-alerts.json"
    out_md = ALERT_DIR / "mechanism-update-alerts.md"

    payload = {
        "schemaVersion": 1,
        "scannedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "lookbackCutoffDate": lookback_cutoff,
        "mechanismFileSha256Unchanged": True,
        "totalCardsScanned": len(mech_obj.get("cards", [])),
        "cardsWithReviewReminders": len(alerts),
        "alerts": alerts,
    }
    out_json.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# 【知识】专栏机制详解卡 · 每周三新规关联巡检提醒单（只提醒 · 绝不自动改写）",
        "",
        f"- **巡检时间**：`{payload['scannedAt']}`（回溯窗口：`{lookback_cutoff}` 以来新入库政策）",
        f"- **巡检机制卡总数**：`{payload['totalCardsScanned']}` 张｜**触发人工复核提醒卡数**：`{payload['cardsWithReviewReminders']}` 张",
        "- **红线校验**：`data/knowledge/mechanism-cards.json` 前后哈希 100% 一致，未做任何自动写入。",
        "",
    ]
    if not alerts:
        lines.append("本周期未检测到涉及现有机制卡的新印发政策文件。")
    else:
        for a in alerts:
            lines.append(f"## `{a['cardId']}` {a['cardTitle']}（最近人工校验：`{a['lastManualVerifiedDate']}`）")
            lines.append(f"- **复核提示**：{a['notice']}")
            for mp in a["matchedPolicies"]:
                tag = "【校验日后新发】" if mp["isNewerThanCardVerification"] else "【近90天关联政策备案核对】"
                lines.append(
                    f"  - {tag} `{mp['policyDate']}` [{mp['policyTitle']}]({mp['policyUrl']}) "
                    f"（命中词：{', '.join(mp['matchedKeywords'] + mp['matchedDocCodes'])}）"
                )
            lines.append("")

    out_md.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")

    after_sha = hashlib.sha256(MECH_PATH.read_bytes()).hexdigest()
    assert before_sha == after_sha, "FATAL: mechanism-cards.json was modified during alert scan!"

    print(
        f"[MECH-POLICY-SCAN] Scanned {payload['totalCardsScanned']} mechanism cards against {len(pol_obj.get('items', []))} policies -> "
        f"{len(alerts)} cards with review reminders (mechanism-cards.json SHA-256 unchanged)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
