"""CI gate validating `data/trends/domain-trends.json` and any `data/review/trends/*.json` files.

Enforces:
1. Complete 4x4 Batch-1 coverage (WRL, CHN, USA, EU × energy, demand, generation, planning = 16 cards).
2. Explicit provenance badge `[多源数据与报告 AI 综合提炼 · 人工复核定稿 | ...]` distinct from `#views` raw quotes.
3. Strict trigger-event whitelist enforcement.
4. 100% of `boundEntityIds` and `computedAnchors[].refEntityId` must exist in `data/knowledge-graph.json`.
5. Numeric consistency: pre-computed anchor values must match live `world-energy.json` / `electricity-demand.json` snapshots and appear faithfully in card prose.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

from synthesize_domain_trends import ALLOWED_TRIGGERS, DOMAINS, TARGETS, validate_single_card

ROOT = Path(__file__).resolve().parents[1]
TRENDS_PATH = ROOT / "data" / "trends" / "domain-trends.json"
KG_PATH = ROOT / "data" / "knowledge-graph.json"
WE_PATH = ROOT / "assets" / "public-data" / "world-energy.json"
ED_PATH = ROOT / "assets" / "public-data" / "electricity-demand.json"


def main() -> int:
    if not TRENDS_PATH.is_file():
        print("Missing data/trends/domain-trends.json", file=sys.stderr)
        return 1

    kg = json.loads(KG_PATH.read_text("utf-8"))
    valid_kg_ids = {n["id"] for n in kg.get("nodes", [])}

    we = {x["id"]: x["snapshot"] for x in json.loads(WE_PATH.read_text("utf-8"))["economies"]}
    ed = {x["id"]: x["snapshot"] for x in json.loads(ED_PATH.read_text("utf-8"))["global"]["economies"]}

    payload = json.loads(TRENDS_PATH.read_text("utf-8"))
    cards = payload.get("cards", [])
    expected_pairs = {(t, d) for t in TARGETS for d in DOMAINS}
    got_pairs = {(c.get("targetId"), c.get("domainId")) for c in cards}
    assert got_pairs == expected_pairs, f"4x4 matrix mismatch: missing {expected_pairs - got_pairs}"

    for card in cards:
        badge = str(card.get("reviewBadge") or "")
        assert "多源数据与报告 AI 综合提炼 · 人工复核定稿" in badge, f"{card['cardId']} missing mandatory synthesis review badge"
        validate_single_card(card, valid_kg_ids)
        for anc in card.get("computedAnchors", []):
            assert anc.get("refEntityId") in valid_kg_ids, f"{card['cardId']} anchor refEntityId {anc.get('refEntityId')} not in KG"
            # Cross-verify headline energy & demand anchors directly against live world-energy.json & electricity-demand.json
            aid = anc["anchorId"]
            tid = card["targetId"]
            if aid == f"WE-{tid}-PE2025":
                assert abs(anc["value"] - round(we[tid]["totalEnergyTWh"], 1)) < 0.2
            elif aid == f"ED-{tid}-DEM2025":
                assert abs(anc["value"] - round(ed[tid]["demandTWh"], 1)) < 0.2
            elif aid == f"WE-{tid}-CAP2025":
                assert abs(anc["value"] - round(we[tid]["totalCapGW"], 1)) < 0.2

    # Verify planning radar benchmark dimensions
    pb = payload.get("planningBenchmarks", {})
    assert len(pb.get("dimensions", [])) == 6
    assert set(pb.get("objects", {}).keys()) == set(TARGETS.keys())

    # Also validate any review queue drafts if present
    rev_dir = ROOT / "data" / "review" / "trends"
    rev_checked = 0
    if rev_dir.is_dir():
        for rf in sorted(rev_dir.glob("*.json")):
            r_data = json.loads(rf.read_text("utf-8"))
            assert r_data.get("triggerEvent") in ALLOWED_TRIGGERS
            for rc in r_data.get("cards", []):
                validate_single_card(rc, valid_kg_ids)
            rev_checked += 1

    print(
        f"Domain trends verified: {len(cards)} Batch-1 (4x4) synthesis cards, "
        f"100% Knowledge Graph entity provenance & live dataset numeric match passed (review drafts checked: {rev_checked})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
