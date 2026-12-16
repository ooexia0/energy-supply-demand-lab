"""Validate Step-2 quantitative analysis datasets, LMDI zero-residual identity, NBS Input-Output matrix, international reports, 36 verified parameters, and zero-retention browser privacy invariants."""
from __future__ import annotations

import csv
import json
import math
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def log_mean(a: float, b: float) -> float:
    if a <= 0 or b <= 0:
        return 0.0
    if abs(a - b) < 1e-9:
        return a
    return (a - b) / (math.log(a) - math.log(b))


def main() -> int:
    # 1. Verify 10-year monthly degree-days table (2017–2026 across 14 stations >= 1,600 rows)
    dd_path = ROOT / "data" / "weather" / "monthly-degree-days.csv"
    assert dd_path.is_file(), "Missing data/weather/monthly-degree-days.csv"
    rows = list(csv.DictReader(dd_path.read_text(encoding="utf-8-sig").splitlines()))
    stations = {r["station_id"] for r in rows}
    min_ym = min(r["year_month"] for r in rows)
    assert len(stations) == 14, f"Expected 14 stations, got {len(stations)}"
    assert min_ym <= "2017-01", f"Expected degree-days starting 2017-01 for backtesting, got {min_ym}"
    assert len(rows) >= 1600, f"Expected >= 1600 monthly degree-day rows, got {len(rows)}"

    # 2. Verify authoritative international reports & 36 verified parameters
    rep_data = json.loads((ROOT / "data" / "literature" / "intl-reports.json").read_text("utf-8"))
    assert len(rep_data.get("reports", [])) >= 10, "Expected >= 10 flagship international/domestic reports"
    param_data = json.loads((ROOT / "data" / "literature" / "verified-parameters.json").read_text("utf-8"))
    entries = param_data.get("entries", [])
    assert len(entries) >= 36, f"Expected >= 36 verified benchmark parameters, got {len(entries)}"
    param_ids = {e["paramId"] for e in entries}
    assert len(param_ids) == len(entries), "Duplicate paramId in verified-parameters.json"
    for e in entries:
        lo, hi = e["valueRange"]
        assert lo <= e["recommendedBase"] <= hi, f"Parameter {e['paramId']} base {e['recommendedBase']} outside [{lo}, {hi}]"

    # 3. Verify NBS Input-Output 16-sector electricity linkage matrix
    io_data = json.loads((ROOT / "data" / "ingest" / "china-io-power-linkage-2020.json").read_text("utf-8"))
    sectors = io_data.get("sectors", [])
    assert len(sectors) == 16, f"Expected 16 consolidated IO sectors, got {len(sectors)}"
    for s in sectors:
        assert 0 < s["directKwhPerWanYuan"] < s["totalKwhPerWanYuan"], f"Invalid IO direct/total ratio on {s['sectorId']}"
        assert 0.4 <= s["shortRunMarginalRatio"] <= 1.0, f"Invalid marginal ratio on {s['sectorId']}"
        driver_sum = sum(s["upstreamDrivers"].values())
        assert abs(driver_sum - 100.0) < 0.5, f"Upstream drivers on {s['sectorId']} sum to {driver_sum} != 100"

    # 4. Verify 10-region sectoral benchmark dataset & exact zero-residual LMDI identity
    bench = json.loads((ROOT / "data" / "ingest" / "provincial-sector-benchmarks.json").read_text("utf-8"))
    regions = bench.get("regions", [])
    assert len(regions) == 10, f"Expected 10 benchmark regions, got {len(regions)}"
    for reg in regions:
        for yr0, yrT in (("2020", "2024"), ("2024", "2025"), ("2020", "2025")):
            y0, yT = reg["years"][yr0], reg["years"][yrT]
            G0 = sum(s["gdpYi"] for s in y0["sectors"])
            GT = sum(s["gdpYi"] for s in yT["sectors"])
            E0 = sum(s["elecYiKwh"] for s in y0["sectors"]) + y0["residentialElecYiKwh"]
            ET = sum(s["elecYiKwh"] for s in yT["sectors"]) + yT["residentialElecYiKwh"]
            d_act = d_str = d_int = 0.0
            target={s["id"]:s for s in yT["sectors"]}
            assert len(target)==len(yT["sectors"])==len(y0["sectors"])
            assert set(target)=={s["id"] for s in y0["sectors"]}
            for b_sec in y0["sectors"]:
                t_sec=target[b_sec["id"]]
                assert min(b_sec["gdpYi"],t_sec["gdpYi"],b_sec["elecYiKwh"],t_sec["elecYiKwh"])>0
                w = log_mean(t_sec["elecYiKwh"], b_sec["elecYiKwh"])
                d_act += w * math.log(GT / G0)
                d_str += w * math.log((t_sec["gdpYi"] / GT) / (b_sec["gdpYi"] / G0))
                d_int += w * math.log((t_sec["elecYiKwh"] / t_sec["gdpYi"]) / (b_sec["elecYiKwh"] / b_sec["gdpYi"]))
            d_res = yT["residentialElecYiKwh"] - y0["residentialElecYiKwh"]
            residual = abs((ET - E0) - (d_act + d_str + d_int + d_res))
            assert residual < 1e-7, f"Non-zero LMDI residual {residual} on {reg['regionCode']} {yr0}->{yrT}"

    # 5. Verify zero browser persistent storage calls in step2-tools.js
    js_code = (ROOT / "step2-tools.js").read_text("utf-8")
    for forbidden_call in ("localStorage.setItem", "sessionStorage.setItem", "indexedDB.open"):
        assert forbidden_call not in js_code, f"Zero-retention violation: {forbidden_call} found in step2-tools.js"

    print(
        f"Step-2 validation passed: {len(rows)} weather degree-day rows (from {min_ym}), "
        f"{len(rep_data['reports'])} flagship reports, {len(entries)} verified parameters, "
        f"{len(sectors)} IO sectors, and 10-region zero-residual LMDI verified."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
