"""Validate data/ontology/entity-glossary.json for ID uniqueness, category completeness, and cross-reference integrity."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
GLOSSARY_PATH = ROOT / "data" / "ontology" / "entity-glossary.json"
EXPECTED_CATEGORIES = {
    "region", "industry", "fuel_mineral", "tech_agent",
    "policy_mechanism", "literature_report", "metric_parameter",
}


def main() -> int:
    if not GLOSSARY_PATH.is_file():
        print("Missing data/ontology/entity-glossary.json", file=sys.stderr)
        return 1
    data = json.loads(GLOSSARY_PATH.read_text(encoding="utf-8"))
    entities = data.get("entities") or {}
    if set(entities.keys()) != EXPECTED_CATEGORIES:
        print(f"Category mismatch: got {set(entities.keys())}", file=sys.stderr)
        return 1

    seen_ids: set[str] = set()
    errors: list[str] = []
    for cat, items in entities.items():
        if not items:
            errors.append(f"Category '{cat}' is empty.")
        for item in items:
            eid = item.get("id")
            if not eid or not item.get("name"):
                errors.append(f"Entity missing id/name in '{cat}': {item}")
                continue
            if eid in seen_ids:
                errors.append(f"Duplicate entity ID across glossary: {eid}")
            seen_ids.add(eid)

    # Verify all boundEntityId references in metric_parameter exist in seen_ids
    for item in entities.get("metric_parameter", []):
        bound = item.get("boundEntityId")
        if bound and bound not in seen_ids:
            errors.append(f"Parameter {item['id']} references unknown boundEntityId '{bound}'")

    if errors:
        for e in errors:
            print(e, file=sys.stderr)
        return 1
    print(f"Ontology entity glossary verified: 7 categories, {len(seen_ids)} unique canonical entities, 0 broken references.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
