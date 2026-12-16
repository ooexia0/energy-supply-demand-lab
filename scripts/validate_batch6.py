#!/usr/bin/env python3
"""Validate Batch 6: Dual-Scale Forecast Workbench, 35+ Year ERA5 Backfill, GEV/POT Return-Period Fits,
Haikou 2024 Temperature Bridge, Historical Weather Replay, 2026–2035 Multi-Scenario Dual-Caliber
Peak Load, 4-Category Emerging-Load De-duplication Matrix, and 8760h Method Boundary Guardrails.
"""
from __future__ import annotations

import csv
import json
import math
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def fail(msg: str) -> None:
    print(f"[BATCH6-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def month_index(ym: str) -> int:
    d = date.fromisoformat(ym + "-01")
    return d.year * 12 + d.month - 1


def validate_short_term_regions(regions: list[dict]) -> None:
    """Check evidence and period alignment, not which region or method 'should' win."""
    ids = {r["id"] for r in regions}
    if len(ids) != len(regions) or not {"gd", "hn", "cn", "js", "zj", "sd", "gx", "yn", "gz", "sh", "bj"} <= ids:
        raise ValueError("Missing or duplicate short-term regions")
    reference = json.loads((ROOT / "data/forecast/fixed-origin-sources.json").read_text(encoding="utf8"))
    provinces = reference["provinces"]
    national = reference["national"]
    last_month = max([r["latestObservedYm"] for r in regions] + list(national))
    for r in regions:
        rid = r["id"]
        if not 0 <= r["peakBalance"]["defaultEveningPvFactorPct"] <= 5:
            raise ValueError(f"{rid}: evening PV factor outside 0%-5%")
        bt = r["backtestSummary"]
        if bt.get("weatherInput") != "observed_target_month" or bt.get("eligibleForExAnte") is not False:
            raise ValueError(f"{rid}: realized weather cannot enter ex-ante statistics")
        for key in ("wapeNaiveSameMonthPct", "wapeTrendOnlyPct", "wapeWeatherCalPct", "mapeWeatherCalPct"):
            if not math.isfinite(bt[key]) or bt[key] < 0:
                raise ValueError(f"{rid}: invalid {key}")
        lo, hi = month_index(bt["windowStart"]), month_index(bt["windowEnd"])
        gaps = [month_index(ym) for ym in bt["missingMonths"]]
        if gaps != sorted(set(gaps)) or any(not lo < m < hi for m in gaps) or hi - lo + 1 != bt["monthsEvaluated"] + len(gaps):
            raise ValueError(f"{rid}: inconsistent replay window or gaps")
        history = dict(r["recentHistory36m"])
        kept = [month_index(pt["ym"]) for pt in r["backtestSeries"]]
        valid = [m for m in range(lo, hi + 1) if m not in gaps]
        if not valid or kept != valid[-24:]:
            raise ValueError(f"{rid}: historical evidence missing, duplicated or shifted")
        for pt in r["backtestSeries"]:
            if pt["ym"] in history and history[pt["ym"]] != pt["actual"]:
                raise ValueError(f"{rid}: replay actual conflicts with history at {pt['ym']}")

        basis = r["forecastBasis"]
        if month_index(basis["startYm"]) != month_index(last_month) + 1 or not basis["annual2025SourceUrl"]:
            raise ValueError(f"{rid}: incorrect shared horizon or missing annual source")
        estimate_pct = max(2.0, min(9.0, r["defaultTrailingGrowthPct"]))
        if basis["estimateGrowth2026Pct"] != estimate_pct:
            raise ValueError(f"{rid}: inconsistent 2026 estimate growth")
        if rid == "cn":
            actuals = {ym: p["totalYiKWh"] for ym, p in national.items()}
        else:
            values = provinces[r["code"]].get("values") or []
            actuals = {ym: v for ym, v in zip(reference["periods"], values) if v is not None}
        for i in range(12):
            year, month = divmod(month_index(basis["startYm"]) + i - 12, 12)
            mm = f"{month + 1:02d}"
            ym = f"{year}-{mm}"
            anchor = r["seasonalAnchor2026"][mm]
            if year == 2025:
                if actuals.get(ym) != history.get(ym):
                    raise ValueError(f"{rid}: missing or mismatched prior-year actual {ym}")
                if ym in history:
                    continue
            elif year == 2026:
                if anchor["isActual2026"] is not (ym in actuals):
                    raise ValueError(f"{rid}: incorrect actual/estimate flag {ym}")
                if ym in actuals:
                    if anchor["valueYiKwh"] != actuals[ym] or (rid != "cn" and history.get(ym) != actuals[ym]):
                        raise ValueError(f"{rid}: incorrect monthly actual {ym}")
                    continue
            else:
                raise ValueError(f"{rid}: missing base-year model for {ym}")
            est25 = anchor["est2025BaseYiKwh"]
            if not math.isfinite(est25) or est25 <= 0:
                raise ValueError(f"{rid}: invalid seasonal base {ym}")
            # Both stored values are rounded independently to 0.01 亿千瓦时.
            if not anchor["isActual2026"] and not math.isclose(anchor["valueYiKwh"], est25 * (1 + estimate_pct / 100), abs_tol=0.011):
                raise ValueError(f"{rid}: 2025 base and 2026 projection confused for {mm}")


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

    # 2c. Short-term prior-year bases, observed-weather replay and 0%-5% evening PV guardrail
    fixed = json.loads((ROOT / "data/forecast/fixed-origin.json").read_text(encoding="utf-8"))
    st_regs = fixed["regionsShortTerm"]
    try:
        validate_short_term_regions(st_regs)
    except (KeyError, TypeError, ValueError) as exc:
        fail(f"Invalid short-term evidence: {exc}")

    # Independent ledger: never mistake retrospective weather or pseudo outcomes for a registered issue.
    if __package__:
        from .forecast_replay import validate_replay
    else:
        from forecast_replay import validate_replay
    try:
        ledger = json.loads((ROOT/'data/forecast/monthly-replay.json').read_bytes())
        print('[MONTHLY-REPLAY]', validate_replay(ledger))
    except (OSError, KeyError, TypeError, ValueError, IndexError) as exc:
        fail(f'Invalid monthly benchmark ledger: {exc}')

    # 2c. 11 Short-term regions honest out-of-sample backtest & 0%-5% evening PV guardrail
    st_regs = {r["id"]: r for r in bench.get("regionsShortTerm", [])}
    if len(st_regs) < 11 or not {"gd", "hn", "cn", "js", "zj", "sd", "gx", "yn", "gz", "sh", "bj"}.issubset(st_regs.keys()):
        fail(f"Missing short-term forecast regions: {list(st_regs.keys())}")
    # 用逐月误差核验各地区结果，避免预设某地的误差必须更高。
    for rid,reg in st_regs.items():
        series = reg["backtestFullSeries"]
        summary = reg["backtestSummary"]
        if month_index(reg["forecastBasis"]["startYm"]) != month_index(reg["latestObservedYm"]) + 1:
            fail(f"Rolling forecast must follow the latest local actual on {rid}")
        if summary.get("weatherInput") != "observed_target_month" or summary.get("eligibleForExAnte") is not False:
            fail(f"Historical weather replay mislabelled on {rid}")
        dates = [r["ym"] for r in series]
        if not dates or dates!=sorted(set(dates)) or len(series)!=summary["monthsEvaluated"]:
            fail(f"Missing or duplicate backtest months on {rid}")
        if [dates[0],dates[-1]]!=[summary["windowStart"],summary["windowEnd"]] or series[-24:]!=reg["backtestSeries"]:
            fail(f"Backtest windows inconsistent on {rid}")
        if any(r["actual"]<=0 or r["base"]<=0 for r in series):
            fail(f"Invalid same-month measurements on {rid}")
        volume = sum(r["actual"] for r in series)
        for key,field in (("base","wapeNaiveSameMonthPct"),("predTrend","wapeTrendOnlyPct"),("predWeatherCal","wapeWeatherCalPct")):
            wape = sum(abs(r[key]-r["actual"]) for r in series)*100/volume
            if abs(summary[field]-wape)>0.00501:
                fail(f"Cannot reproduce {field} on {rid}: {wape}")
        mape=sum(abs(r["predWeatherCal"]/r["actual"]-1) for r in series)*100/len(series)
        if abs(mape-summary["mapeWeatherCalPct"])>0.00501:
            fail(f"Cannot reproduce MAPE on {rid}")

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
    required_boundary = "本工具基于所选合成曲线、公开负荷样本或本地输入与典型参数开展规划前端调节资源粗略成本量级对比，非机组组合生产模拟，非工程投资决策依据（未计入全生命周期财务折旧、电网工程替代投资价值与地方政策补贴差异），不含电网断面潮流约束。"
    if required_boundary not in s2_js or bench.get("loadBalanceBoundaryStatement") != required_boundary:
        fail("Load-balance method boundary must match the curve sources and §2.2.2 exclusions")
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
