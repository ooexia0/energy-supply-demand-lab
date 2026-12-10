#!/usr/bin/env python3
"""Validate Batch 6: Dual-Scale Forecast Workbench, 35+ Year ERA5 Backfill, GEV/POT Return-Period Fits,
Haikou 2024 Temperature Bridge, Honest Provincial Rolling Backtests, 2026–2035 Multi-Scenario Dual-Caliber
Peak Load, 4-Category Emerging-Load De-duplication Matrix, and 8760h Method Boundary Guardrails.
"""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def fail(msg: str) -> None:
    print(f"[BATCH6-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> int:
    # 1. Verify 35+ Year (1991–2026) ERA5 backfill outputs & daily sync anti-truncation logic
    dd_csv = ROOT / "data" / "weather" / "monthly-degree-days.csv"
    latest_json = ROOT / "data" / "weather" / "latest.json"
    ext_json = ROOT / "data" / "weather" / "era5-extremes-1991-2026.json"
    backfill_py = ROOT / "scripts" / "backfill_era5_35y.py"
    backfill_yml = ROOT / ".github" / "workflows" / "era5-35y-backfill.yml"
    sync_py = ROOT / "scripts" / "sync_weather.py"

    for p in (dd_csv, latest_json, ext_json, backfill_py, backfill_yml, sync_py):
        if not p.is_file():
            fail(f"Missing required Batch 6 weather file: {p}")

    dd_rows = list(csv.DictReader(dd_csv.read_text(encoding="utf-8-sig").splitlines()))
    stations = {r["station_id"] for r in dd_rows}
    min_ym = min(r["year_month"] for r in dd_rows)
    max_ym = max(r["year_month"] for r in dd_rows)
    if len(stations) != 14:
        fail(f"Expected 14 stations in monthly-degree-days.csv, got {len(stations)}")
    if min_ym != "1991-01":
        fail(f"Expected 35+ year degree-days starting 1991-01, got {min_ym}")
    if len(dd_rows) < 6000:
        fail(f"Expected >= 6000 monthly degree-day rows (1991-2026 x 14 stations), got {len(dd_rows)}")

    latest_obj = json.loads(latest_json.read_text(encoding="utf-8"))
    if latest_obj.get("climatologyBaseline") != "1991-2020 WMO 30-year ERA5 standard":
        fail(f"Expected WMO 1991-2020 30-year baseline in latest.json, got {latest_obj.get('climatologyBaseline')}")

    ext_obj = json.loads(ext_json.read_text(encoding="utf-8"))
    if ext_obj.get("stationCount") != 14 or int(ext_obj.get("totalStationDailyObs", 0)) < 175000:
        fail(f"Invalid era5-extremes-1991-2026.json counts: {ext_obj.get('stationCount')} stations, {ext_obj.get('totalStationDailyObs')} daily obs")
    for st in ext_obj.get("stations", []):
        if len(st.get("annualBlocks", [])) < 35:
            fail(f"Station {st['id']} has < 35 annual blocks: {len(st.get('annualBlocks', []))}")

    # Verify daily sync_weather.py preserves committed pre-2017 CSV rows and workflow_dispatch manual separation
    sync_code = sync_py.read_text(encoding="utf-8")
    if "load_existing_monthly_csv" not in sync_code or "1991 <= yr <= 2020" not in sync_code:
        fail("sync_weather.py missing pre-2017 CSV preservation or 1991-2020 WMO 30-year climatology logic")
    yml_code = backfill_yml.read_text(encoding="utf-8")
    if "workflow_dispatch:" not in yml_code or "schedule:" in yml_code:
        fail("era5-35y-backfill.yml must be manual workflow_dispatch ONLY (must not have schedule cron)")

    # 2. Verify Batch 6 Dual-Scale Forecast Benchmark dataset
    bench_path = ROOT / "data" / "forecast" / "dual-scale-forecast-benchmarks.json"
    if not bench_path.is_file():
        fail("Missing data/forecast/dual-scale-forecast-benchmarks.json")
    bench = json.loads(bench_path.read_text(encoding="utf-8"))

    # 2a. Haikou 2024 & 2026 temperature gap bridge
    hk_bridge = bench.get("haikouTemperatureBridge", {})
    patched_2024 = hk_bridge.get("patched2024Months", [])
    if len(patched_2024) != 12:
        fail(f"Expected all 12 months of 2024 Haikou temperatures bridged, got {len(patched_2024)}")
    bridged_series = hk_bridge.get("bridgedMonthlySeries1996_2026", {})
    for m in range(1, 13):
        ym24 = f"2024-{m:02d}"
        if ym24 not in bridged_series or not (12.0 <= float(bridged_series[ym24]["tMean"]) <= 34.0):
            fail(f"Invalid bridged Haikou temperature for {ym24}")

    # 2b. 14-station GEV & POT return-period fits with 95% confidence intervals
    fits = bench.get("extremeFits14Stations", {})
    if len(fits) != 14:
        fail(f"Expected 14 station extreme fits, got {len(fits)}")
    for sid, fobj in fits.items():
        for key in ("gevPeakMonthCdd24", "gevPeakMonthCdd26", "gevMax5dHeatwaveCdd24", "gevPeakMonthHdd18", "gevDrySeasonDeficitPct"):
            rls = fobj[key]["returnLevels"]
            vals = [rls[t]["gevEstimate"] for t in ("T2yr", "T5yr", "T10yr", "T20yr")]
            if not (vals[0] <= vals[1] + 1e-6 and vals[1] <= vals[2] + 1e-6 and vals[2] <= vals[3] + 1e-6):
                fail(f"Non-monotonic GEV return levels on {sid}.{key}: {vals}")
            for t in ("T2yr", "T5yr", "T10yr", "T20yr"):
                rl = rls[t]
                if not (rl["ci95Low"] <= rl["gevEstimate"] + 1e-6 and rl["gevEstimate"] <= rl["ci95High"] + 1e-6):
                    fail(f"GEV estimate outside 95% CI on {sid}.{key}.{t}: {rl}")
            if abs(rls["T20yr"]["expectedExceedancesInSample"] - 1.8) > 0.15:
                fail(f"Unexpected 20-yr expected exceedance count on {sid}: {rls['T20yr']['expectedExceedancesInSample']}")

        pot_s = fobj["potSummerDailyTmean"]["returnLevels"]
        if pot_s:
            pvals = [pot_s[t]["potEstimate"] for t in ("T2yr", "T5yr", "T10yr", "T20yr")]
            if not (pvals[0] <= pvals[1] + 1e-6 and pvals[1] <= pvals[2] + 1e-6 and pvals[2] <= pvals[3] + 1e-6):
                fail(f"Non-monotonic POT summer return levels on {sid}: {pvals}")

    # 2c. 11 Short-term regions honest out-of-sample backtest & 0%-5% evening PV guardrail
    st_regs = {r["id"]: r for r in bench.get("regionsShortTerm", [])}
    if len(st_regs) < 11 or not {"gd", "hn", "cn", "js", "zj", "sd", "gx", "yn", "gz", "sh", "bj"}.issubset(st_regs.keys()):
        fail(f"Missing short-term forecast regions: {list(st_regs.keys())}")
    gd_wape = st_regs["gd"]["backtestSummary"]["wapeWeatherCalPct"]
    hn_wape = st_regs["hn"]["backtestSummary"]["wapeWeatherCalPct"]
    if not (hn_wape > gd_wape):
        fail(f"Expected Hainan out-of-sample WAPE ({hn_wape}%) > Guangdong ({gd_wape}%) per statistical reality")
    if "5.32%—14.58%" not in st_regs["hn"]["legacyWapeRangeNote"] or "2.80%—6.47%" not in st_regs["gd"]["legacyWapeRangeNote"]:
        fail("Missing explicit disclosure of legacy Hainan (5.32%-14.58%) vs Guangdong (2.80%-6.47%) backtest WAPE benchmarks")
    for rid, r in st_regs.items():
        pv_coef = float(r["peakBalance"]["defaultEveningPvFactorPct"])
        if not (0.0 <= pv_coef <= 5.0):
            fail(f"Evening peak PV factor {pv_coef}% on {rid} violates 0%-5% guardrail")

    # 2d. 11 Mid-to-long-term (2026-2035) regions, dual peak-load calibers & 4-category de-duplication matrix
    ml_regs = {r["id"]: r for r in bench.get("regionsMidLong", [])}
    if len(ml_regs) < 11 or not {"CN", "CSG", "GD", "GX", "YN", "GZ", "HI", "JS", "ZJ", "SD", "SC"}.issubset(ml_regs.keys()):
        fail(f"Missing mid/long-term forecast regions: {list(ml_regs.keys())}")
    for rid, r in ml_regs.items():
        b25 = r["base2025"]
        if not (b25["wholeSocietyPeakLoad2025WanKw"] > b25["dispatchPeakLoad2025WanKw"] > 0):
            fail(f"Expected wholeSocietyPeakLoad > dispatchPeakLoad on {rid}")
        stripped = b25["totalDemandYiKwh"] - b25["stock2025AidcYiKwh"] - b25["stock2025EvTotalYiKwh"] - b25["stock2025GreenH2YiKwh"]
        if stripped <= 0:
            fail(f"Invalid 2025 stripped traditional base on {rid}: {stripped}")
        if r["scenarios"]["baseline"]["greenH2OnDefault"] is not False or r["scenarios"]["conservative"]["greenH2OnDefault"] is not False:
            fail(f"Green hydrogen must default to OFF (optional 2030-2035 switch) in baseline/conservative on {rid}")
        if not r.get("officialPlanOverlay", {}).get("pointsDemandYiKwh", {}).get("2030"):
            fail(f"Missing 2030 official plan overlay anchor on {rid}")

    dedup = bench.get("emergingLoadDedupMatrix", [])
    if len(dedup) != 4 or {d["driverKey"] for d in dedup} != {"aidc", "ev", "elec_sub", "green_h2"}:
        fail(f"Expected 4 emerging-load de-duplication categories, got {[d.get('driverKey') for d in dedup]}")

    # 3. Verify #tools/load-balance verbatim §2.2.2 method boundary statement & zero persistent storage across all tool scripts
    s2_js = (ROOT / "step2-tools.js").read_text(encoding="utf-8")
    required_boundary = "本工具基于实测负荷曲线聚合分析与公开典型参数开展规划前端调节资源粗略成本量级对比，非机组组合生产模拟，非工程投资决策依据（未计入全生命周期财务折旧、电网工程替代投资价值与地方政策补贴差异），不含电网断面潮流约束"
    if required_boundary not in s2_js:
        fail("step2-tools.js (#tools/load-balance) missing verbatim §2.2.2 method boundary disclaimer")
    if "state.addSolarMW * 0.065" in s2_js:
        fail("step2-tools.js still uses legacy 6.5% evening PV factor instead of 0%-5% guardrail")

    for js_name in ("batch6-forecast.js", "step2-tools.js", "realtools.js"):
        code = (ROOT / js_name).read_text(encoding="utf-8")
        for forbidden in ("localStorage.setItem", "sessionStorage.setItem", "indexedDB.open"):
            if forbidden in code:
                fail(f"Zero-retention privacy violation: {forbidden} found in {js_name}")

    print(
        f"[BATCH6-OK] 35+y ERA5 ({len(dd_rows):,} rows, {min_ym}..{max_ym}, WMO 1991-2020 baseline) | "
        f"14-station GEV+POT 95% CIs | Haikou 2024 ({len(patched_2024)}m) bridged | "
        f"{len(st_regs)} short-term & {len(ml_regs)} mid/long-term regions | 4-driver dedup matrix & 8760h boundary verified."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
