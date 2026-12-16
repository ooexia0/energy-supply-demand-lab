"""CI gate validating `data/trends/domain-trends.json` and any `data/review/trends/*.json` files.

Enforces:
1. Complete 7x7 matrix coverage (WRL, CHN, USA, EU, JPN, IND, ASEAN ×
   energy, demand, generation, planning, industry, forecast, business = 49 cards).
2. Strict engine & badge isolation (A-3): EVERY live card in `data/trends/domain-trends.json` MUST be produced
   by `engine == "deepseek-iterative-briefing-loop"` with an explicit DeepSeek multi-round synthesis badge.
   Template fallback outputs (`deterministic-anchor-monograph` / `platform-anchor-monograph-v2`) are strictly
   rejected from production `domain-trends.json` and quarantined to `data/review/trends/` only.
3. Strict trigger-event whitelist enforcement.
4. 100% of `boundEntityIds` and `computedAnchors[].refEntityId` must exist in `data/knowledge-graph.json`.
5. Numeric consistency: pre-computed anchor values must match live `world-energy.json` / `electricity-demand.json`
   snapshots (including ASEAN-6 primary energy sum) and appear faithfully in card prose.
6. Complete chart benchmark schemas for Charts 1–6 (`planningBenchmarks`, `forecastBenchmarks`, `matrixBenchmarks`).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from demand_comparison import binding_errors as domestic_errors
from synthesize_domain_trends import (ALLOWED_TRIGGERS, ASEAN6_IDS, DOMAINS, TARGETS,
                                      validate_card_structure, validate_single_card)
from reconcile_prose_numbers import run_reconciliation
from trend_evidence import check_evidence

ROOT = Path(__file__).resolve().parents[1]
TRENDS_PATH = ROOT / "data" / "trends" / "domain-trends.json"
KG_PATH = ROOT / "data" / "knowledge-graph.json"
WE_PATH = ROOT / "assets" / "public-data" / "world-energy.json"
ED_PATH = ROOT / "assets" / "public-data" / "electricity-demand.json"


def main(mode="shadow", *, output_dir: Path | None = None) -> int:
    if not TRENDS_PATH.is_file():
        print("Missing data/trends/domain-trends.json", file=sys.stderr)
        return 1

    kg = json.loads(KG_PATH.read_text("utf-8"))
    valid_kg_ids = {n["id"] for n in kg.get("nodes", [])}

    we = {x["id"]: x["snapshot"] for x in json.loads(WE_PATH.read_text("utf-8"))["economies"]}
    ed = {x["id"]: x["snapshot"] for x in json.loads(ED_PATH.read_text("utf-8"))["global"]["economies"]}
    asean6_pe = round(sum(we[c]["totalEnergyTWh"] for c in ASEAN6_IDS), 1)

    payload = json.loads(TRENDS_PATH.read_text("utf-8"))
    cards = payload.get("cards", [])
    expected_pairs = {(t, d) for t in TARGETS for d in DOMAINS}
    got_pairs = {(c.get("targetId"), c.get("domainId")) for c in cards}
    assert len(expected_pairs) == 49, f"Expected 49 target×domain combinations, got {len(expected_pairs)}"
    assert len(cards) == len(expected_pairs) and got_pairs == expected_pairs, f"7x7 matrix mismatch: missing {expected_pairs - got_pairs} or duplicate card"
    assert len({c['cardId'] for c in cards}) == len(cards), 'Duplicate trend card ID'

    for card in cards:
        meta = card.get("synthesisMeta") or {}
        engine = meta.get("engine")
        assert engine == "deepseek-iterative-briefing-loop", (
            f"{card['cardId']} blocked from live production: expected engine=='deepseek-iterative-briefing-loop', "
            f"got {engine!r} (template fallback output is strictly prohibited from live domain-trends.json)"
        )
        assert not meta.get("quarantinedTemplateFallback"), (
            f"{card['cardId']} blocked: quarantined template fallback card found in production domain-trends.json"
        )
        badge = str(card.get("reviewBadge") or "")
        assert ("DeepSeek 专报级多轮思考合成" in badge or "DeepSeek 深度思考合成" in badge), (
            f"{card['cardId']} invalid production synthesis badge (template fallback badges not allowed): {badge}"
        )
        validate_single_card(card, valid_kg_ids)
        for anc in card.get("computedAnchors", []):
            assert anc.get("refEntityId") in valid_kg_ids, f"{card['cardId']} anchor refEntityId {anc.get('refEntityId')} not in KG"
            aid = anc["anchorId"]
            tid = card["targetId"]
            if aid == f"WE-{tid}-PE2025":
                assert abs(anc["value"] - round(we[tid]["totalEnergyTWh"], 1)) < 0.2
            elif aid == "WE-ASEAN-PE6_2025":
                assert abs(anc["value"] - asean6_pe) < 0.2
            elif aid == f"ED-{tid}-DEM2025" or aid == f"FC-{tid}-BASE2025":
                assert abs(anc["value"] - round(ed[tid]["demandTWh"], 1)) < 0.2
            elif aid == f"WE-{tid}-CAP2025":
                assert abs(anc["value"] - round(we[tid]["totalCapGW"], 1)) < 0.2

    # Verify Chart 4 planning radar benchmarks (all 7 objects x 6 dimensions)
    pb = payload.get("planningBenchmarks", {})
    assert len(pb.get("dimensions", [])) == 6
    assert set(pb.get("objects", {}).keys()) == set(TARGETS.keys())

    # Verify Chart 5 multi-institution forecast fan & upward revision benchmarks (all 7 objects)
    fb = payload.get("forecastBenchmarks", {}).get("objects", {})
    assert set(fb.keys()) == set(TARGETS.keys())
    for tid, fobj in fb.items():
        assert len(fobj.get("historicalActual", [])) == 6, f"{tid} historicalActual length != 6"
        for bkey in ("low", "mid", "high"):
            assert len(fobj.get("fanBands", {}).get(bkey, [])) == 5, f"{tid} fanBands.{bkey} length != 5"
        assert len(fobj.get("institutions2030", [])) >= 3, f"{tid} institutions2030 < 3"
        assert len(fobj.get("revisions", [])) == 3, f"{tid} revisions != 3"

    # Verify Chart 6 dual-mode heatmap matrices (all 7 objects x 6 columns each)
    mb = payload.get("matrixBenchmarks", {})
    ind_m = mb.get("industryMatrix", {})
    biz_m = mb.get("businessMatrix", {})
    assert len(ind_m.get("columns", [])) == 6 and len(ind_m.get("rows", [])) == 7
    assert len(biz_m.get("columns", [])) == 6 and len(biz_m.get("rows", [])) == 7

    # Also validate any review queue draft-*.json files if present (skip archive-manifest.json)
    rev_dir = ROOT / "data" / "review" / "trends"
    rev_checked = 0
    pending_conflicts = 0
    if rev_dir.is_dir():
        for rf in sorted(rev_dir.glob("draft-*.json")):
            r_data = json.loads(rf.read_text("utf-8"))
            assert r_data.get("triggerEvent") in ALLOWED_TRIGGERS
            for rc in r_data.get("cards", []):
                if 'trendEvidenceVersion' in r_data:
                    validate_single_card(rc, valid_kg_ids)
                    continue
                # Historical drafts may predate the new clauses. Keep every
                # pre-existing check, flag new conflicts without rewriting the
                # queue or treating pending material as the active edition.
                validate_card_structure(rc, valid_kg_ids)
                errors = domestic_errors(rc)
                if errors:
                    raise ValueError(f"{rc['cardId']}: 口径核对失败：{'；'.join(errors)}")
                problems, _ = check_evidence(rc)
                if problems:
                    pending_conflicts += 1
                    print(f"[PENDING ONLY] {rf.name} {rc['cardId']} 定向口径待复核，不得用于发布。", file=sys.stderr)
            rev_checked += 1

    # Batch 0c: Execute full-text prose number reconciliation in 2-week shadow mode
    rc, summary = run_reconciliation(mode=mode, trends_path=TRENDS_PATH, output_dir=output_dir)
    if rc and mode == "enforce":
        return rc
    if rc:
        raise ValueError("趋势专报对象或口径不匹配，请核对原始依据")

    print(
        f"Domain trends verified: {len(cards)} Full-Matrix (7x7) DeepSeek iterative-loop monographs & 6 chart benchmark suites, "
        f"engine, graph and selected bindings ({summary['boundClaimCards']} cards, {summary['boundClaimCount']} current-status fields) checked; "
        f"general tokens in shadow mode (draft files: {rev_checked}, pending cards with scope conflicts: {pending_conflicts})."
    )
    return 0


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description='Validate the trend edition without publishing it')
    parser.add_argument('--output-dir', type=Path, help='Custom shadow audit directory')
    raise SystemExit(main(output_dir=parser.parse_args().output_dir))
