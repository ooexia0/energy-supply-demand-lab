"""Validate Phase-1 Domain Knowledge Graph (`data/knowledge-graph.json`) against `data/ontology/entity-glossary.json`."""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ONT_PATH = ROOT / "data" / "ontology" / "entity-glossary.json"
KG_PATH = ROOT / "data" / "knowledge-graph.json"

ALLOWED_FAMILIES = {
    "REL-METRIC-BELONGS-TO",
    "REL-POLICY-EVOLVES-OR-TARGETS",
    "REL-DOC-SUPPORTS-PARAMETER",
    "REL-INDUSTRY-IO-UPSTREAM",
}


def main() -> int:
    if not KG_PATH.is_file():
        print("Missing data/knowledge-graph.json", file=sys.stderr)
        return 1

    ont = json.loads(ONT_PATH.read_text("utf-8"))
    ont_ids = {item["id"] for group in ont["entities"].values() for item in group}

    kg = json.loads(KG_PATH.read_text("utf-8"))
    assert kg.get("compilationMode") == "phase1_strict_deterministic_rules"
    assert 20 <= int(kg.get("frontendRenderCap", 0)) <= 35

    nodes = kg.get("nodes", [])
    edges = kg.get("edges", [])
    node_ids = {n["id"] for n in nodes}

    # 1. Every graph node must exist in canonical 7-category entity glossary
    unregistered = node_ids - ont_ids
    assert not unregistered, f"Unregistered graph nodes outside entity-glossary.json: {sorted(unregistered)[:10]}"

    # 2. Every edge endpoint must exist, have non-empty evidence & mechanical rule, and belong to the 4 deterministic families
    seen = set()
    fam_counts = {f: 0 for f in ALLOWED_FAMILIES}
    for idx, e in enumerate(edges):
        s, t = e.get("source"), e.get("target")
        assert s in node_ids and t in node_ids, f"Edge #{idx} broken endpoint: {s} -> {t}"
        assert s != t, f"Self-loop edge not allowed: {s}"
        fam = e.get("relFamily")
        assert fam in ALLOWED_FAMILIES, f"Disallowed relation family: {fam}"
        fam_counts[fam] += 1
        assert len(str(e.get("evidence") or "").strip()) >= 8, f"Edge #{idx} missing verbatim evidence"
        assert len(str(e.get("rule") or "").strip()) >= 5, f"Edge #{idx} missing mechanical rule identifier"
        key = (s, t, e.get("relLabel"))
        assert key not in seen, f"Duplicate edge: {key}"
        seen.add(key)

    for fam, cnt in fam_counts.items():
        assert cnt >= 15, f"Deterministic family {fam} has too few compiled edges ({cnt})"

    # 3. Verify O(1) lookup tables cover 180 Wind series, 62 primary energy series, 118 policies, and 36 verified parameters
    lk = kg.get("lookup", {})
    assert len(lk.get("bySeriesCode", {})) >= 180, "Incomplete Wind series lookup in knowledge-graph.json"
    assert len(lk.get("byEnergyId", {})) >= 60, "Incomplete primary energy series lookup in knowledge-graph.json"
    assert len(lk.get("byPolicyId", {})) >= 118, "Incomplete policy lookup in knowledge-graph.json"
    assert len(lk.get("byParamId", {})) >= 36, "Incomplete parameter lookup in knowledge-graph.json"

    print(
        f"Knowledge Graph verified: {len(nodes)} canonical nodes, {len(edges)} deterministic edges, "
        f"0 unregistered nodes, all 4 rule families populated ({fam_counts})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
