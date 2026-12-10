#!/usr/bin/env python3
"""Validate China-US-Japan-Europe (2028 / 2030 / 2035 / 2040) AI & Data Center Electricity Forecast
and International Government / Think-Tank Benchmark Comparison Module (#tools/aidc-forecast).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]

REPOST_BLACKLIST = {
    "sohu.com", "sina.com.cn", "eastmoney.com", "163.com", "10jqka.com.cn",
    "toutiao.com", "baijiahao.baidu.com", "qq.com", "ifeng.com", "xueqiu.com",
}


def fail(msg: str) -> None:
    print(f"[AIDC-4REG-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> int:
    aidc_path = ROOT / "data" / "forecast" / "aidc-4region-2028-2040.json"
    b6_path = ROOT / "data" / "forecast" / "dual-scale-forecast-benchmarks.json"
    js_path = ROOT / "aidc-4region.js"

    for p in (aidc_path, b6_path, js_path):
        if not p.is_file():
            fail(f"Missing required file: {p}")

    d = json.loads(aidc_path.read_text(encoding="utf-8"))
    b6 = json.loads(b6_path.read_text(encoding="utf-8"))

    # 1. Verify exact key horizon years [2025, 2028, 2030, 2035, 2040]
    if d.get("keyHorizonYears") != [2025, 2028, 2030, 2035, 2040]:
        fail(f"Expected keyHorizonYears [2025, 2028, 2030, 2035, 2040], got {d.get('keyHorizonYears')}")

    # 2. Verify all 4 target economies (CN, US, JP, EU) + monotonic scenario ordering & PUE physical bounds
    econs = {e["id"]: e for e in d.get("economies", [])}
    if set(econs.keys()) != {"CN", "US", "JP", "EU"}:
        fail(f"Expected economies {{'CN','US','JP','EU'}}, got {set(econs.keys())}")

    for eid, ec in econs.items():
        hist = ec["historicalDcTWh"]
        for yr in ("2020", "2021", "2022", "2023", "2024", "2025"):
            if yr not in hist or float(hist[yr]) <= 0:
                fail(f"Missing or non-positive historicalDcTWh[{yr}] on {eid}")
        scens = ec["scenarios"]
        for sk in ("conservative", "baseline", "high_ai"):
            tmap = scens[sk]["targetTotalTWh"]
            vals = [hist["2025"]] + [tmap[y] for y in ("2028", "2030", "2035", "2040")]
            if not all(vals[i] < vals[i + 1] for i in range(len(vals) - 1)):
                fail(f"Non-increasing horizon trajectory on {eid}.{sk}: {vals}")
            pmap = scens[sk]["fleetPue"]
            pvals = [ec["base2025Physical"]["fleetPue"]] + [pmap[y] for y in ("2028", "2030", "2035", "2040")]
            if not all(1.10 <= pv <= 1.55 for pv in pvals):
                fail(f"PUE out of physical bounds [1.10, 1.55] on {eid}.{sk}: {pvals}")
            if not all(pvals[i] >= pvals[i + 1] - 1e-6 for i in range(len(pvals) - 1)):
                fail(f"Expected fleet PUE to improve (non-increasing) from 2025->2040 on {eid}.{sk}: {pvals}")

        for hy in ("2028", "2030", "2035", "2040"):
            c_v = scens["conservative"]["targetTotalTWh"][hy]
            b_v = scens["baseline"]["targetTotalTWh"][hy]
            h_v = scens["high_ai"]["targetTotalTWh"][hy]
            if not (c_v < b_v < h_v):
                fail(f"Scenario ordering violation conservative < baseline < high_ai on {eid} {hy}: {c_v}, {b_v}, {h_v}")

    # 3. Verify 100% numeric parity on China baseline between aidc-4region-2028-2040.json and #tools/midlong-forecast
    cn_ml = next(r for r in b6["regionsMidLong"] if r["id"] == "CN")
    cn_ec = econs["CN"]
    if abs(cn_ec["historicalDcTWh"]["2025"] * 10.0 - cn_ml["base2025"]["stock2025AidcYiKwh"]) > 1e-5:
        fail("China 2025 base mismatch vs dual-scale-forecast-benchmarks.json")
    if abs(cn_ec["scenarios"]["baseline"]["targetTotalTWh"]["2030"] * 10.0 - cn_ml["scenarios"]["baseline"]["aidc2030YiKwh"]) > 1e-5:
        fail("China 2030 baseline mismatch vs dual-scale-forecast-benchmarks.json")
    if abs(cn_ec["scenarios"]["baseline"]["targetTotalTWh"]["2035"] * 10.0 - cn_ml["scenarios"]["baseline"]["aidc2035YiKwh"]) > 1e-5:
        fail("China 2035 baseline mismatch vs dual-scale-forecast-benchmarks.json")

    # 4. Verify authoritative government/grid/think-tank benchmarks across all 4 regions + primary URL hygiene
    bms = d.get("institutionBenchmarks", [])
    if len(bms) < 16:
        fail(f"Expected >= 16 verified institution benchmarks, got {len(bms)}")
    by_reg = {r: 0 for r in ("CN", "US", "JP", "EU", "GLOBAL")}
    has_null_unstated = 0
    for bm in bms:
        rid = bm.get("regionId")
        if rid not in by_reg:
            fail(f"Unknown benchmark regionId: {rid}")
        by_reg[rid] += 1
        url = bm.get("sourceUrl", "")
        host = (urlsplit(url).hostname or "").lower()
        if not host:
            fail(f"Missing valid sourceUrl on {bm.get('id')}: {url}")
        for bad in REPOST_BLACKLIST:
            if host == bad or host.endswith("." + bad):
                fail(f"Secondary repost domain forbidden on {bm.get('id')}: {url}")
        hz = bm.get("horizonsTWh", {})
        if any(hz.get(y) is None for y in ("2028", "2030", "2035", "2040")):
            has_null_unstated += 1
        if not any(isinstance(hz.get(y), (int, float)) and hz[y] > 0 for y in ("2028", "2030", "2035", "2040")):
            fail(f"Benchmark {bm.get('id')} has zero populated forecast horizon years")

    for r in ("CN", "US", "JP", "EU"):
        if by_reg[r] < 3:
            fail(f"Expected >= 3 authoritative benchmarks for {r}, got {by_reg[r]}")
    if has_null_unstated < 5:
        fail("Expected unstated report years to remain honestly null ('未单列') rather than artificially interpolated")

    # 5. Zero browser persistent storage guardrail on aidc-4region.js
    js_code = js_path.read_text(encoding="utf-8")
    for forbidden in ("localStorage.setItem", "sessionStorage.setItem", "indexedDB.open"):
        if forbidden in js_code:
            fail(f"Zero-retention violation: {forbidden} found in aidc-4region.js")

    print(
        f"[AIDC-4REG-OK] economies=4 (CN/US/JP/EU) | horizons=[2028,2030,2035,2040] | "
        f"benchmarks={len(bms)} ({by_reg}) | CN parity=100% | unstated_null_preserved={has_null_unstated}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
