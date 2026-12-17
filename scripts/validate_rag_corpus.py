#!/usr/bin/env python3
"""Validator for the Full-Platform AI Guide RAG Corpus (`assets/public-data/rag-corpus.json`)."""
from __future__ import annotations

import json
import sys
from pathlib import Path
if __package__:
    from .build_rag_corpus import research_catalogue
else:
    from build_rag_corpus import research_catalogue

ROOT = Path(__file__).resolve().parents[1]
CORPUS_PATH = ROOT / "assets" / "public-data" / "rag-corpus.json"


def fail(msg: str) -> None:
    print(f"[RAG-CORPUS-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    if not CORPUS_PATH.is_file():
        fail(f"Missing {CORPUS_PATH}")

    raw_bytes = CORPUS_PATH.read_bytes()
    if len(raw_bytes) < 500 * 1024 or len(raw_bytes) > 4500 * 1024:
        fail(f"Unexpected rag-corpus.json size: {len(raw_bytes)/1024:.1f} KB")

    data = json.loads(raw_bytes.decode("utf-8"))
    if data.get("schemaVersion") != 1:
        fail(f"Invalid schemaVersion: {data.get('schemaVersion')}")

    chunks = data.get("chunks") or []
    if len(chunks) < 900:
        fail(f"Expected >= 900 full-platform chunks, got {len(chunks)}")

    ids = set()
    by_mod: dict[str, int] = {}
    for ch in chunks:
        cid = ch.get("i", "")
        if not cid or cid in ids:
            fail(f"Empty or duplicate chunk id: {cid}")
        ids.add(cid)
        for req in ("m", "c", "t", "r", "k", "b"):
            if not isinstance(ch.get(req), str) or not ch[req].strip():
                fail(f"Chunk {cid} missing non-empty string field '{req}'")
        if not ch["r"].startswith("#"):
            fail(f"Chunk {cid} route must start with '#': {ch['r']}")
        by_mod[ch["m"]] = by_mod.get(ch["m"], 0) + 1

    usage = json.loads((ROOT / 'data/knowledge/tool-usage.json').read_text('utf-8'))
    tool_entries = {c['i'][5:]: c for c in chunks if c['i'].startswith('tool:')}
    if set(tool_entries) != set(usage) or len(usage) != 26:
        fail('Missing tool scope records or stale tool routes')
    for key, ref in usage.items():
        entry = tool_entries[key]
        if entry['t'] != ref['name'] or entry['r'] != '#tools/' + key or ref['note'] not in entry['b']:
            fail('Tool index does not match usage record: ' + key)

    menu = research_catalogue()
    index = {x['i']: x for x in chunks}
    for category, prefix in [('rows','method:'), ('cases','case:')]:
        for item in menu[category]:
            key = item['id']
            doc = index.get(prefix + key, {})
            if (doc.get('r') != '#methods/read/' + key or doc.get('t') != item['name']
                    or item['limit'] not in doc['b'] or (key in usage and usage[key]['note'] not in doc['b'])):
                fail('Missing or stale method, example or use limitation: ' + key)
    for row in menu['rounds']:
        number = str(row['round'])
        doc = index.get('workbench:' + number, {})
        if doc.get('r') != '#load/lab/' + number or doc.get('t') != row['title']:
            fail('Missing or stale workbench entry: ' + number)
    for key in [x['key'] for x in menu['entries']] + ['methods', 'methods/chat', 'methods/cases',
                'methods/studio', 'methods/design', 'methods/compare', 'directory']:
        if index.get('entry:' + key, {}).get('r') != '#' + key:
            fail('Missing research route: ' + key)

    pol_cnt = len(json.loads((ROOT / "data" / "policies.json").read_text(encoding="utf-8-sig"))["items"])
    hot_cnt = len(json.loads((ROOT / "data" / "hotspots.json").read_text(encoding="utf-8"))["topics"])

    expected_mins = {
        "M00_platform_architecture": 1,
        "M01_hotspots": hot_cnt * 2,
        "M02_digest": 35,
        "M03_special_periodic_briefs": 20,
        "M04_short_term_reports": 11,
        "M05_domain_trends_49": 49,
        "M06_econ_monitor": 10,
        "M07_provinces_31": 32,
        "M08_world_35": 36,
        "M09_fuel_series": 40,
        "M10_policies_126": pol_cnt,
        "M11_plans_61": 61,
        "M12_views_reports_comparisons": 125,
        "M13_knowledge_terms_mechs_tables": 50,
        "M14_empirical_cases_handbook": 150,
        "M15_literature_params": 75,
        "M16_io_lmdi": 12,
        "M17_weather_hydro": 14,
        "M18_load_curves": 20,
        "M19_forecast_workbenches": 30,
        "M20_calendar_sources": 20,
        "M21_methods": 134,
        "M22_examples": 22,
        "M23_workbench": 41,
        "M24_research_routes": 20,
    }
    for mod, min_cnt in expected_mins.items():
        actual = by_mod.get(mod, 0)
        if actual < min_cnt:
            fail(f"Module {mod} under-indexed: got {actual}, expected >= {min_cnt}")

    required_ids = [
        "nav:architecture",
        "brief:SPECIAL-AIDC-2028-2040:overview",
        "brief:SPECIAL-EV-V2G-2028-2040:overview",
        "brief:SPECIAL-H2-ELEC-2028-2040:overview",
        "shortterm:ST-CN-01",
        "trend:CHN-demand",
        "trend:USA-planning",
        "trend:ASEAN-energy",
        "prov:44",
        "prov:15",
        "world:CHN",
        "world:USA",
        "world:EU",
        "mech:MECH-06",
        "io:china_16sectors:1",
        "io:china_16sectors:2",
        "weather:guangzhou",
        "load_dc:profiles_9",
        "load_hvac:curves_sensitivity",
        "forecast:aidc:CN",
        "forecast:midlong:CN",
        "forecast:dedup_matrix_4",
    ]
    for rid in required_ids:
        if rid not in ids:
            fail(f"Missing required canonical RAG chunk id: {rid}")

    print(
        f"[RAG-CORPUS-OK] {len(chunks)} chunks | {len(by_mod)} module families | "
        f"{len(raw_bytes)/1024:.1f} KB | module minimums and exact tool entries checked"
    )


if __name__ == "__main__":
    main()
