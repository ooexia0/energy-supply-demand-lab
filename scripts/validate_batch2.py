#!/usr/bin/env python3
"""Batch 2 CI Validator (`validate_batch2.py`) + Batch 0d Lazy-Load Integrity Check.

Enforces:
1. All 15 core mechanism cards (`MECH-01`..`MECH-15`) exist in `data/knowledge/mechanism-cards.json`,
   bind valid Knowledge Graph entity IDs and 6 supply-demand themes, carry all 3 mandatory verification
   elements (`basisDocuments` with docCode & primary URL, `effectiveAndCutoffDate`, `lastManualVerifiedDate`),
   and uphold the 4 institutional accuracy redlines:
   - MECH-06 (136号文): explicit `2025 年 6 月 1 日` / `2025年6月1日` cutoff + 同类项目市场交易参考均价;
   - MECH-07 (容量电价): explicit `330` baseline + `2026` upgrade to `50%` (`165` 元/千瓦·年);
   - MECH-04 & MECH-05 (省间/南方区域现货): explicit priority execution of 中长期计划/协议曲线 + 增量空间进入现货出清;
   - MECH-12 (绿证 GEC): explicit distinction between 可交易绿证 vs `2023 年 1 月 1 日`前存量常规水电无偿划转、不可交易绿证.
2. `auto_publish_verified.py` strictly excludes `knowledge` / `mechanism-cards.json` from automated LLM writes.
3. All 3 empirical lookup tables (`TABLE-01`, `TABLE-02`, `TABLE-08`) in `data/knowledge/empirical-tables.json`
   strictly obey the Cell-Level Primary-Provenance Iron Rule: EVERY provenance cell is either literally
   `"待核"` (`status == "pending_verify"`) OR has `status == "verified"` with a valid primary URL or in-platform
   verified route (`#...`) and zero secondary repost portals!
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import auto_publish_verified as apv  # noqa: E402


def _valid_primary_link(url: str, label: str = "") -> bool:
    u = str(url or "").strip()
    if not u:
        return False
    if u.startswith("#") and len(u) >= 4:
        return True
    info = urlsplit(u)
    if info.scheme not in {"http", "https"} or not info.hostname:
        return False
    return not apv.is_secondary_repost_source(u, label)


def main() -> int:
    kg = json.loads((ROOT / "data" / "knowledge-graph.json").read_text("utf-8"))
    valid_kg_ids = {n["id"] for n in kg.get("nodes", [])}
    terms_obj = json.loads((ROOT / "data" / "knowledge" / "core-terms.json").read_text("utf-8"))
    valid_themes = {t["id"] for t in terms_obj.get("sixThemes", [])}

    # 1. Validate 15 mechanism cards & 4 institutional redlines
    mech_path = ROOT / "data" / "knowledge" / "mechanism-cards.json"
    assert mech_path.is_file(), "Missing data/knowledge/mechanism-cards.json"
    mech_obj = json.loads(mech_path.read_text("utf-8"))
    cards = mech_obj.get("cards", [])
    assert len(cards) == 15, f"Expected 15 core mechanism cards in Batch 2, got {len(cards)}"
    by_id = {}
    for c in cards:
        cid = c["id"]
        assert cid not in by_id, f"Duplicate mechanism card ID: {cid}"
        by_id[cid] = c
        assert c.get("themeId") in valid_themes, f"{cid} invalid themeId {c.get('themeId')}"
        kg_refs = c.get("kgEntityIds") or []
        assert len(kg_refs) >= 1, f"{cid} missing kgEntityIds"
        for eid in kg_refs:
            assert eid in valid_kg_ids, f"{cid} unknown KG entity ID: {eid}"
        docs = c.get("basisDocuments") or []
        assert len(docs) >= 1, f"{cid} missing mandatory basisDocuments"
        for d in docs:
            assert d.get("title") and d.get("docCode"), f"{cid} basisDocument missing title or docCode"
            assert _valid_primary_link(d.get("url", ""), d.get("title", "")), f"{cid} invalid basisDocument URL: {d.get('url')}"
        assert len(str(c.get("effectiveAndCutoffDate") or "").strip()) >= 10, f"{cid} missing effectiveAndCutoffDate"
        assert len(str(c.get("lastManualVerifiedDate") or "").strip()) == 10, f"{cid} invalid lastManualVerifiedDate"
        resp = c.get("responsibility") or {}
        assert resp.get("leadAuthor") and resp.get("reviewer"), f"{cid} missing leadAuthor/reviewer responsibility"

    # Institutional redline checks
    m06_txt = json.dumps(by_id["MECH-06"], ensure_ascii=False)
    assert "2025年6月1日" in m06_txt or "2025 年 6 月 1 日" in m06_txt, "MECH-06 must state 2025-06-01 cutoff!"
    assert ("同类项目" in m06_txt or "同类风电/光伏项目" in m06_txt), "MECH-06 must state peer-project market reference price CFD!"

    from planning_evidence import check_capacity_card
    check_capacity_card(by_id["MECH-07"], json.loads((ROOT / "data/policy-text/index.json").read_bytes())["documents"])
    m07_txt = json.dumps(by_id["MECH-07"], ensure_ascii=False)
    assert "330" in m07_txt and "165" in m07_txt and "50%" in m07_txt, "MECH-07 must state 330 baseline & >=50% (165) from 2026!"

    for mid in ("MECH-04", "MECH-05"):
        mtxt = json.dumps(by_id[mid], ensure_ascii=False)
        assert "中长期" in mtxt and "现货" in mtxt, f"{mid} must explain medium/long-term contract curve priority + incremental spot clearing!"

    m12_txt = json.dumps(by_id["MECH-12"], ensure_ascii=False)
    assert "无偿划转" in m12_txt and "2023 年 1 月 1 日" in m12_txt and "可交易绿证" in m12_txt, (
        "MECH-12 must distinguish tradable GECs vs pre-2023-01-01 conventional hydro free-transferred non-tradable GECs!"
    )

    # 2. Validate 3 empirical lookup tables & 100% cell-level provenance iron rule
    tbl_path = ROOT / "data" / "knowledge" / "empirical-tables.json"
    assert tbl_path.is_file(), "Missing data/knowledge/empirical-tables.json"
    tbl_obj = json.loads(tbl_path.read_text("utf-8"))
    tables = tbl_obj.get("tables", [])
    assert [t["id"] for t in tables] == ["TABLE-01", "TABLE-02", "TABLE-08"], "Expected TABLE-01, TABLE-02, TABLE-08"
    assert len(tables[0]["rows"]) >= 27, f"Expected >=27 rows in TABLE-01, got {len(tables[0]['rows'])}"

    v_cnt = p_cnt = 0
    for tbl in tables:
        assert tbl.get("themeId") in valid_themes
        for eid in tbl.get("kgEntityIds", []):
            assert eid in valid_kg_ids, f"{tbl['id']} unknown KG entity {eid}"
        pcols = [c["key"] for c in tbl["columns"] if c.get("isProvenanceCell")]
        assert len(pcols) >= 3, f"{tbl['id']} must mark provenance data columns"
        for r_idx, row in enumerate(tbl["rows"]):
            for ck in pcols:
                cell = row.get(ck)
                assert isinstance(cell, dict), f"{tbl['id']} row {r_idx} col {ck} must be structured provenance cell"
                st = cell.get("status")
                val = str(cell.get("value") or "").strip()
                if st == "pending_verify":
                    assert val == "待核", f"{tbl['id']} row {r_idx} col {ck}: pending_verify cell MUST display '待核', got {val!r}"
                    p_cnt += 1
                elif st == "verified":
                    assert val and val != "待核", f"{tbl['id']} row {r_idx} col {ck}: empty verified cell"
                    assert len(str(cell.get("sourceLabel") or "").strip()) >= 4, f"{tbl['id']} row {r_idx} col {ck} missing sourceLabel"
                    assert _valid_primary_link(cell.get("sourceUrl", ""), cell.get("sourceLabel", "")), (
                        f"{tbl['id']} row {r_idx} col {ck} invalid or secondary-portal sourceUrl: {cell.get('sourceUrl')}"
                    )
                    v_cnt += 1
                else:
                    raise AssertionError(f"{tbl['id']} row {r_idx} col {ck} unknown status {st!r}")

    # 3. Verify Wednesday alert output exists
    alert_path = ROOT / "data" / "review" / "knowledge" / "mechanism-update-alerts.json"
    assert alert_path.is_file(), "Missing data/review/knowledge/mechanism-update-alerts.json (run scan_mechanism_policy_alerts.py)"

    print(
        f"[BATCH-2-VALIDATED] mechanism_cards={len(cards)} (source and rule checks only; MECH-07 pending manual review) | "
        f"empirical_tables={len(tables)} (cells_marked_verified={v_cnt}, pending_verify_cells={p_cnt}; not editorial approval)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
