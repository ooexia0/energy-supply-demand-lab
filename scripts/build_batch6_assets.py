#!/usr/bin/env python3
"""Build Batch 6 statistical & multi-scenario datasets for the Dual-Scale Forecast Workbench.

Produces `data/forecast/dual-scale-forecast-benchmarks.json`:
1. 35+ year (1991–2026, N=36 annual blocks) extreme value return-period fits across all 14 stations:
   - Generalized Extreme Value (GEV) via Hosking (1990) L-moments / Probability Weighted Moments (PWM)
     with 600-iteration deterministic bootstrap 95% confidence intervals for 2/5/10/20-year return levels.
   - Peaks-Over-Threshold Generalized Pareto (POT-GPD) on 5-day declustered daily heatwave & coldwave peaks
     with 600-iteration bootstrap 95% confidence intervals.
   - Explicit side-by-side comparison against unstable raw empirical Weibull quantiles (explaining why 36-year
     samples have only 36*0.05 = 1.80 expected 20-year exceedances).
2. Short-term 12-month rolling forecast & peak-month adequacy benchmarks across 11 focus regions:
   - Seamlessly bridges Haikou (`M5452145`) missing 2024-01..2024-12 and 2026-01..2026-11 monthly mean temperatures
     via 29-year (`1996–2025`) monthly NBS-vs-ERA5 station bias calibration (and bridges Guangzhou 2026).
   - Retains the rolling historical comparison (WAPE & MAPE). Observed target-month degree days are
     available only after the fact: these errors are neither operational accuracy nor prediction intervals.
   - Provides provincial peak-month supply-demand & effective capacity balance parameters (enforcing evening-peak
     PV confidence factor `0%–5%`).
3. Mid-to-long-term ("15th Five-Year Plan" 2026–2030 to 2035) multi-scenario electricity & dual-caliber peak-load
   baselines across 11 regions (`CN`, `CSG`, `GD`, `GX`, `YN`, `GZ`, `HI`, `JS`, `ZJ`, `SD`, `SC`), wired directly to:
   - Batch 2 Empirical Lookup Table 1 (`data/knowledge/empirical-tables.json`) cooling/heating 1°C elasticities
   - Batch 3 Official 5-Year Plan Ledgers (`data/planning/domestic-plans.json`) & Split Forecast Comparisons
   - Mandatory 4-Category Emerging-Load Base-Year De-duplication Matrix (`智算与数据中心`, `电动汽车充换电`,
     `工业热泵/电锅炉与建筑电能替代`, `绿氢制取［2030—2035远期可选开关］`).
"""
from __future__ import annotations

import csv
import json
import math
import random
import zipfile
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "forecast"
OUT_JSON = OUT_DIR / "dual-scale-forecast-benchmarks.json"


# =============================================================================
# 1. Extreme Value Theory: GEV (L-moments / PWM) & POT-GPD + Bootstrap 95% CIs
# =============================================================================

def sample_lmoments(values: list[float]) -> tuple[float, float, float, float]:
    """Unbiased sample L-moments (l1, l2, l3, tau3) via Hosking (1990) PWMs."""
    x = sorted(float(v) for v in values if v is not None and math.isfinite(v))
    n = len(x)
    if n < 6:
        mean_v = sum(x) / max(1, n)
        return mean_v, 0.0, 0.0, 0.0
    b0 = sum(x) / n
    b1 = sum((i / (n - 1)) * x[i] for i in range(n)) / n
    b2 = sum((i * (i - 1) / ((n - 1) * (n - 2))) * x[i] for i in range(n)) / n
    l1 = b0
    l2 = 2.0 * b1 - b0
    l3 = 6.0 * b2 - 6.0 * b1 + b0
    tau3 = (l3 / l2) if abs(l2) > 1e-9 else 0.0
    return l1, max(0.0, l2), l3, max(-0.85, min(0.85, tau3))


def fit_gev_lmoments(values: list[float]) -> dict[str, float]:
    """Fit GEV(mu, sigma, xi) in Coles (2001) sign convention via Hosking (1990) L-moments."""
    l1, l2, _, tau3 = sample_lmoments(values)
    if l2 <= 1e-8:
        return {"mu": l1, "sigma": 0.0, "xi": 0.0, "l1": l1, "l2": 0.0, "tau3": 0.0}

    # Hosking (1990) initial approximation for k = -xi
    c = 2.0 / (3.0 + tau3) - math.log(2.0) / math.log(3.0)
    k = 7.8590 * c + 2.9554 * (c ** 2)
    # Refine k by 6 Newton-Raphson iterations on 2*(1 - 3^-k)/(1 - 2^-k) - 3 = tau3
    for _ in range(6):
        if abs(k) < 1e-6:
            break
        two_k = 2.0 ** (-k)
        three_k = 3.0 ** (-k)
        denom = 1.0 - two_k
        if abs(denom) < 1e-9:
            break
        g_val = 2.0 * (1.0 - three_k) / denom - 3.0 - tau3
        dg_dk = 2.0 * (
            three_k * math.log(3.0) * denom - (1.0 - three_k) * two_k * math.log(2.0)
        ) / (denom ** 2)
        if abs(dg_dk) > 1e-9:
            k -= g_val / dg_dk
    # Bound shape parameter within [-0.42, 0.42] for physical upper-tail & finite-variance stability on N=36
    k = max(-0.42, min(0.42, k))
    xi = -k

    if abs(k) < 1e-5:
        sigma = l2 / math.log(2.0)
        mu = l1 - 0.5772156649 * sigma
    else:
        g1 = math.gamma(1.0 + k)
        sigma = (l2 * k) / ((1.0 - (2.0 ** (-k))) * g1)
        mu = l1 - sigma * (1.0 - g1) / k

    return {"mu": mu, "sigma": max(1e-6, sigma), "xi": xi, "l1": l1, "l2": l2, "tau3": tau3}


def gev_quantile(params: dict[str, float], return_period_yr: float) -> float:
    mu, sigma, xi = params["mu"], params["sigma"], params["xi"]
    if sigma <= 1e-8 or return_period_yr <= 1.0001:
        return mu
    y_p = -math.log(1.0 - 1.0 / return_period_yr)
    if abs(xi) < 1e-5:
        return mu - sigma * math.log(y_p)
    return mu + (sigma / xi) * ((y_p ** (-xi)) - 1.0)


def empirical_weibull_quantile(values: list[float], return_period_yr: float) -> float:
    """Weibull plotting-position (i / (n + 1)) linear interpolation of empirical quantile."""
    x = sorted(float(v) for v in values if v is not None and math.isfinite(v))
    n = len(x)
    if not x:
        return 0.0
    p_nonexceed = 1.0 - 1.0 / return_period_yr
    rank_pos = p_nonexceed * (n + 1)  # 1-indexed position
    if rank_pos <= 1.0:
        return x[0]
    if rank_pos >= n:
        return x[-1]
    idx_lo = int(math.floor(rank_pos)) - 1
    frac = rank_pos - math.floor(rank_pos)
    return x[idx_lo] * (1.0 - frac) + x[idx_lo + 1] * frac


def fit_gev_with_bootstrap(values: list[float], rng: random.Random, n_boot: int = 600, floor_zero: bool = True) -> dict:
    clean = [float(v) for v in values if v is not None and math.isfinite(v)]
    n = len(clean)
    base_fit = fit_gev_lmoments(clean)
    periods = (2, 5, 10, 20)
    boot_draws: dict[int, list[float]] = {T: [] for T in periods}

    if n >= 10 and base_fit["sigma"] > 1e-5:
        for _ in range(n_boot):
            sample_b = [clean[rng.randrange(n)] for _ in range(n)]
            fb = fit_gev_lmoments(sample_b)
            for T in periods:
                q = gev_quantile(fb, float(T))
                if floor_zero:
                    q = max(0.0, q)
                boot_draws[T].append(q)

    return_levels = {}
    for T in periods:
        pt = gev_quantile(base_fit, float(T))
        if floor_zero:
            pt = max(0.0, pt)
        emp = empirical_weibull_quantile(clean, float(T))
        if floor_zero:
            emp = max(0.0, emp)
        draws = sorted(boot_draws[T])
        if draws:
            lo = draws[int(0.025 * (len(draws) - 1))]
            hi = draws[int(0.975 * (len(draws) - 1))]
        else:
            lo = hi = pt
        return_levels[f"T{T}yr"] = {
            "returnPeriodYr": T,
            "exceedanceProb": round(1.0 / T, 4),
            "expectedExceedancesInSample": round(n / T, 2),
            "gevEstimate": round(pt, 2),
            "ci95Low": round(min(lo, pt), 2),
            "ci95High": round(max(hi, pt), 2),
            "empiricalWeibull": round(emp, 2),
        }

    return {
        "method": "GEV (Hosking L-moments / PWM + 600x Bootstrap 95% CI)",
        "sampleYears": n,
        "sampleMax": round(max(clean), 2) if clean else 0.0,
        "sampleMean": round(sum(clean) / n, 2) if n else 0.0,
        "mu": round(base_fit["mu"], 3),
        "sigma": round(base_fit["sigma"], 3),
        "xi": round(base_fit["xi"], 4),
        "lSkewnessTau3": round(base_fit["tau3"], 4),
        "returnLevels": return_levels,
    }


def fit_pot_gpd_with_bootstrap(pot_block: dict, rng: random.Random, n_boot: int = 600) -> dict:
    """Fit Generalized Pareto Distribution (GPD) via L-moments on declustered daily exceedances."""
    thresh = float(pot_block.get("thresholdC") if "thresholdC" in pot_block else pot_block.get("thresholdDegDay", 0.0))
    total_years = max(1.0, float(pot_block.get("totalYears", 36.0)))
    exc_list = [float(e["excess"]) for e in pot_block.get("exceedances", []) if float(e["excess"]) > 0]
    m = len(exc_list)
    rate_lambda = m / total_years

    def solve_gpd(ys: list[float]) -> tuple[float, float]:
        l1, l2, _, _ = sample_lmoments(ys)
        if l2 <= 1e-8:
            return max(1e-4, l1), 0.0
        # Hosking & Wallis (1987): k_gpd = l1/l2 - 2, xi_gpd = -k_gpd, scale beta = l1*(1 + k_gpd)
        k_gpd = max(-0.35, min(0.45, (l1 / l2) - 2.0))
        beta = max(1e-5, l1 * (1.0 + k_gpd))
        xi_gpd = -k_gpd
        return beta, xi_gpd

    def gpd_rl(beta: float, xi_gpd: float, lam: float, T: float) -> float:
        m_T = lam * T
        if m_T <= 1.001:
            return thresh
        if abs(xi_gpd) < 1e-5:
            return thresh + beta * math.log(m_T)
        return thresh + (beta / xi_gpd) * ((m_T ** xi_gpd) - 1.0)

    periods = (2, 5, 10, 20)
    if m < 12:
        return {
            "method": "POT-GPD (insufficient exceedances)",
            "threshold": round(thresh, 2),
            "clusterCount": m,
            "annualRateLambda": round(rate_lambda, 2),
            "returnLevels": {},
        }

    beta0, xi0 = solve_gpd(exc_list)
    boot_draws: dict[int, list[float]] = {T: [] for T in periods}
    for _ in range(n_boot):
        sb = [exc_list[rng.randrange(m)] for _ in range(m)]
        # Also account for Poisson cluster arrival rate uncertainty
        lam_b = max(0.6, rng.gauss(rate_lambda, math.sqrt(rate_lambda / total_years)))
        bb, xb = solve_gpd(sb)
        for T in periods:
            boot_draws[T].append(gpd_rl(bb, xb, lam_b, float(T)))

    rls = {}
    for T in periods:
        pt = gpd_rl(beta0, xi0, rate_lambda, float(T))
        draws = sorted(boot_draws[T])
        lo = draws[int(0.025 * (len(draws) - 1))]
        hi = draws[int(0.975 * (len(draws) - 1))]
        rls[f"T{T}yr"] = {
            "returnPeriodYr": T,
            "potEstimate": round(pt, 2),
            "ci95Low": round(min(lo, pt), 2),
            "ci95High": round(max(hi, pt), 2),
        }

    return {
        "method": "POT-GPD (5-day declustered L-moments + Poisson-GPD 600x Bootstrap 95% CI)",
        "threshold": round(thresh, 2),
        "clusterCount": m,
        "totalYears": total_years,
        "annualRateLambda": round(rate_lambda, 2),
        "scaleBeta": round(beta0, 3),
        "shapeXi": round(xi0, 4),
        "returnLevels": rls,
    }


# =============================================================================
# 2. Helper Readers & Short-Term Historical Weather Replay
# =============================================================================

def shift_ym(ym: str, delta: int) -> str:
    t = int(ym[:4]) * 12 + int(ym[5:7]) - 1 + delta
    return f"{t // 12}-{t % 12 + 1:02d}"


def read_zip_series(code: str) -> dict[str, float]:
    for zf in sorted((ROOT / "data" / "lab-series").glob("*.zip")):
        with zipfile.ZipFile(zf) as z:
            fn = f"{code}.csv"
            if fn in z.namelist():
                out = {}
                for line in z.read(fn).decode("utf-8-sig").splitlines()[1:]:
                    ps = line.split(",")
                    if len(ps) >= 2 and len(ps[0]) >= 7 and ps[1].strip():
                        try:
                            out[ps[0][:7]] = float(ps[1])
                        except ValueError:
                            pass
                return out
    return {}


def load_era5_monthly(*, through: str | None = None) -> dict[str, dict[str, dict]]:
    by_st: dict[str, dict[str, dict]] = defaultdict(dict)
    with (ROOT / "data" / "weather" / "monthly-degree-days.csv").open("r", encoding="utf-8-sig") as f:
        for r in csv.DictReader(f):
            sid = r["station_id"]
            ym = r["year_month"]
            # Freeze each study at its published cutoff before parsing rolling rows.
            if through is not None and ym > through:
                continue
            by_st[sid][ym] = {
                "days": int(float(r["observed_days"])),
                "tMean": float(r["t_mean_c"]),
                "tAnom": float(r["t_anom_c"]),
                "cdd24": float(r["cdd24"]),
                "cdd26": float(r["cdd26"]),
                "hdd18": float(r["hdd18"]),
                "precipMm": float(r["precip_mm"]),
                "precipAnomPct": float(r["precip_anom_pct"]),
            }
    return by_st


CNY_DATES = {
    2012: "2012-01-23", 2013: "2013-02-10", 2014: "2014-01-31",
    2015: "2015-02-19", 2016: "2016-02-08", 2017: "2017-01-28", 2018: "2018-02-16",
    2019: "2019-02-05", 2020: "2020-01-25", 2021: "2021-02-12", 2022: "2022-02-01",
    2023: "2023-01-22", 2024: "2024-02-10", 2025: "2025-01-29", 2026: "2026-02-17",
    2027: "2027-02-06", 2028: "2028-01-26",
}


def cny_month_weight(ym: str) -> float:
    yr = int(ym[:4])
    mo = int(ym[5:7])
    cny_s = CNY_DATES.get(yr)
    if not cny_s or mo > 3:
        return 0.0
    from datetime import date as _date
    cny_d = _date.fromisoformat(cny_s)
    w_sum = 0.0
    for off in range(-8, 13):
        dt = cny_d + timedelta(days=off)
        if dt.year == yr and dt.month == mo:
            w = 1.0 if -2 <= off <= 6 else ((9 + off) / 7.0 * 0.65 if off < -2 else (13 - off) / 7.0 * 0.70)
            w_sum += max(0.0, w)
    return round(w_sum, 3)


# These aggregates enter sealed study inputs. Built-in float sum changed in
# Python 3.12. Use the same compensated calculation across supported runtimes.
def weather_adjustment(weather, ym, bc, bh, bny, cutoff=None):
    """Compare the previous ten available same-month degree days with the actual prior year."""
    cutoff = cutoff or shift_ym(ym, -1)
    prior = shift_ym(ym, -12)
    keys = sorted(k for k,v in weather.items() if k <= cutoff and k < ym and k[5:] == ym[5:]
                  and v["days"] >= 25)[-10:]
    if len(keys) != 10 or prior not in keys:
        raise ValueError(f"Missing ten prior observations for {ym}")
    def change(field):
        return math.fsum(weather[k][field] for k in keys) / len(keys) - weather[prior][field]
    dc, dh = change("cdd24"), change("hdd18")
    factor = 1 + bc * dc + bh * dh + bny * (cny_month_weight(ym) - cny_month_weight(prior))
    return {"first":keys[0], "last":keys[-1], "deltaCdd":round(dc,2), "deltaHdd":round(dh,2),
            "factor":round(max(.75, min(1.30, factor)), 9)}


def run_rolling_forecast_backtest(
    elec_map: dict[str, float],
    dd_map: dict[str, dict],
    temp_override: dict[str, float] | None = None,
    bt_window_months: int = 36,
    estimate_normal: bool = False,
    fixed_origin: bool = False,
) -> dict:
    """Rolling comparison. Coefficients use prior months, but realized target weather is ex post.
    - Model 0: Naive prior-year same-month (`base`)
    - Model 1: Trailing 6-month YoY trend (`trend`)
    - Model 2: Trailing trend + Spring Festival calendar shift + Summer/Winter degree-day (CDD24 + HDD18) elasticity (`weatherCal`)
    """
    ks = sorted(k for k, v in elec_map.items() if v is not None and v > 0)

    def trailing_g(before_ym: str) -> float | None:
        ms = [m for m in ks if m < before_ym and shift_ym(m, -12) in elec_map][-6:]
        if len(ms) < 3:
            return None
        num = math.fsum(elec_map[m] for m in ms)
        den = math.fsum(elec_map[shift_ym(m, -12)] for m in ms)
        return (num / den - 1.0) if den > 0 else None

    rows = []
    for k in ks:
        b = shift_ym(k, -12)
        g = trailing_g(k)
        if b not in elec_map or g is None:
            continue
        wk = dd_map.get(k)
        wb = dd_map.get(b)
        if not wk or not wb or wk["days"] < 25 or wb["days"] < 25:
            continue
        tk = temp_override.get(k, wk["tMean"]) if temp_override else wk["tMean"]
        tb = temp_override.get(b, wb["tMean"]) if temp_override else wb["tMean"]
        actual = elec_map[k]
        base = elec_map[b]
        resid = actual / (base * (1.0 + g)) - 1.0
        rows.append({
            "ym": k,
            "baseYm": b,
            "actual": round(actual, 2),
            "base": round(base, 2),
            "g": g,
            "resid": resid,
            "tCur": round(tk, 2),
            "tBase": round(tb, 2),
            "dT": round(tk - tb, 2),
            "cdd24Cur": wk["cdd24"],
            "cdd24Base": wb["cdd24"],
            "dCdd24": round(wk["cdd24"] - wb["cdd24"], 1),
            "hdd18Cur": wk["hdd18"],
            "hdd18Base": wb["hdd18"],
            "dHdd18": round(wk["hdd18"] - wb["hdd18"], 1),
            "dCny": round(cny_month_weight(k) - cny_month_weight(b), 3),
        })

    def fit_causal(before_ym: str) -> tuple[float, float, float, int]:
        pool = [
            r for r in rows
            if "2010-01" <= r["ym"] < before_ym
            and not r["ym"].startswith(("2020", "2021", "2022"))
        ]
        if len(pool) < 15:
            return 0.0018, 0.0008, -0.011, len(pool)
        # Sequential orthogonalized ridge estimation enforcing physical signs: b_cdd >= 0, b_hdd >= 0, b_cny <= 0
        # 1) CNY effect on Jan-Mar months
        cny_pool = [r for r in pool if abs(r["dCny"]) > 0.15]
        if len(cny_pool) >= 4:
            b_cny = math.fsum(r["dCny"] * r["resid"] for r in cny_pool) / (math.fsum(r["dCny"] ** 2 for r in cny_pool) + 2.0)
            b_cny = min(0.0, max(-0.045, b_cny))
        else:
            b_cny = -0.008
        # 2) Summer CDD24 sensitivity on warm months
        hot_pool = [r for r in pool if max(r["cdd24Cur"], r["cdd24Base"]) >= 15.0]
        if len(hot_pool) >= 8:
            b_cdd = math.fsum(r["dCdd24"] * (r["resid"] - b_cny * r["dCny"]) for r in hot_pool) / (
                math.fsum(r["dCdd24"] ** 2 for r in hot_pool) + 250.0
            )
            b_cdd = max(0.0, min(0.006, b_cdd))
        else:
            b_cdd = 0.0
        # 3) Winter HDD18 sensitivity on cold months (excluding heavy CNY distortion via residualization)
        cold_pool = [r for r in pool if max(r["hdd18Cur"], r["hdd18Base"]) >= 60.0]
        if len(cold_pool) >= 8:
            b_hdd = math.fsum(r["dHdd18"] * (r["resid"] - b_cny * r["dCny"]) for r in cold_pool) / (
                math.fsum(r["dHdd18"] ** 2 for r in cold_pool) + 600.0
            )
            b_hdd = max(0.0, min(0.0035, b_hdd))
        else:
            b_hdd = 0.0
        return b_cdd, b_hdd, b_cny, len(pool)

    # Compare all three methods on the same months with observed weather.
    post23 = [r for r in rows if r["ym"] >= "2023-01"]
    test_rows = post23 if len(post23) >= 18 else rows[-min(len(rows), bt_window_months):]

    e0 = e1 = e2 = sum_act = 0.0
    apes_full = []
    bt_details = []
    for r in test_rows:
        bc, bh, bny, _ = fit_causal(r["ym"])
        pred_trend = r["base"] * (1.0 + r["g"])
        adj_factor = 1.0 + bc * r["dCdd24"] + bh * r["dHdd18"] + bny * r["dCny"]
        pred_full = pred_trend * max(0.75, min(1.30, adj_factor))
        e0 += abs(r["base"] - r["actual"])
        e1 += abs(pred_trend - r["actual"])
        e2 += abs(pred_full - r["actual"])
        sum_act += r["actual"]
        ape = abs(pred_full - r["actual"]) / r["actual"] * 100.0
        apes_full.append(ape)
        bt_details.append({
            "ym": r["ym"],
            "actual": r["actual"],
            "base": r["base"],
            "predTrend": round(pred_trend, 2 if fixed_origin else 6),
            "predWeatherCal": round(pred_full, 2 if fixed_origin else 6),
            "apePct": round(ape, 2 if fixed_origin else 6),
            **({} if fixed_origin else {"dCny": r["dCny"]}),
            "dCdd24": r["dCdd24"],
            "dHdd18": r["dHdd18"],
        })

        if estimate_normal:
            # The target month's observed weather is deliberately excluded.
            normal = weather_adjustment(dd_map, r["ym"], bc, bh, bny)
            bt_details[-1]["predNormal"] = round(pred_trend * normal["factor"], 6)
            bt_details[-1]["normal"] = normal
            bt_details[-1]["trendMonths"] = [m for m in ks if m < r["ym"] and shift_ym(m,-12) in elec_map][-6:]

    last_ym = ks[-1]
    bc_fin, bh_fin, bny_fin, n_fit = fit_causal(shift_ym(last_ym, 1))
    latest_g = trailing_g(shift_ym(last_ym, 1))
    if latest_g is None:
        latest_g = 0.045

    # Also compute per-1°C summer sensitivity (%/°C) for intuitive researcher display (~30 days/summer month)
    pct_per_1c_summer = round(bc_fin * 30.5 * 100.0, 2)
    pct_per_1c_winter = round(bh_fin * 30.0 * 100.0, 2)

    apes_sorted = sorted(apes_full)
    p90_ape = apes_sorted[min(len(apes_sorted) - 1, int(0.90 * len(apes_sorted)))] if apes_sorted else 0.0
    norm_rows = [d for d in bt_details if not ("2022-03" <= d["ym"] <= "2022-06" or "2023-03" <= d["ym"] <= "2023-05")]
    norm_act = math.fsum(d["actual"] for d in norm_rows)
    norm_err = math.fsum(abs(d["predWeatherCal"] - d["actual"]) for d in norm_rows)
    if not test_rows:
        raise ValueError("No matched months for historical weather replay")
    wape_ex_shock = round(norm_err / norm_act * 100.0, 2) if norm_act > 0 else round(e2 / sum_act * 100.0, 2)
    evaluated = {r['ym'] for r in test_rows}
    first, last = test_rows[0]['ym'], test_rows[-1]['ym']
    missing = []
    ym = first
    while ym < last:
        if ym not in evaluated:
            missing.append(ym)
        ym = shift_ym(ym, 1)

    return {
        "latestObservedYm": last_ym,
        "totalMonthlyPoints": len(ks),
        "defaultTrailingGrowthPct": round(latest_g * 100.0, 2),
        "fittedParams": {
            "fitSampleMonths": n_fit,
            "betaCdd24PctPerDegDay": round(bc_fin * 100.0, 4),
            "betaHdd18PctPerDegDay": round(bh_fin * 100.0, 4),
            "betaCnyPctPerWeight": round(bny_fin * 100.0, 3),
            "equivSummerPctPer1C": pct_per_1c_summer,
            "equivWinterPctPer1C": pct_per_1c_winter,
        },
        "backtestSummary": {
            "windowStart": first,
            "windowEnd": last,
            "monthsEvaluated": len(test_rows),
            "missingMonths": missing,
            "weatherInput": "observed_target_month",
            "eligibleForExAnte": False,
            "wapeNaiveSameMonthPct": round(e0 / sum_act * 100.0, 2) if sum_act > 0 else 0.0,
            "wapeTrendOnlyPct": round(e1 / sum_act * 100.0, 2) if sum_act > 0 else 0.0,
            "wapeWeatherCalPct": round(e2 / sum_act * 100.0, 2) if sum_act > 0 else 0.0,
            "mapeWeatherCalPct": round(math.fsum(apes_full) / len(apes_full), 2) if apes_full else 0.0,
            "p90MonthlyApePct": round(p90_ape, 2),
            "wapeExLockdownShockPct": wape_ex_shock,
        },
        "recentHistory36m": [[k, round(elec_map[k], 2)] for k in ks[-36:]],
        "backtestSeries": bt_details[-24:],
        **({} if fixed_origin else {"backtestFullSeries": bt_details}),
    }


def build_station_fits() -> dict:
    rng = random.Random(20261210)
    ext_raw = json.loads((ROOT / "data" / "weather" / "era5-extremes-1991-2026.json").read_text("utf-8"))

    # -------------------------------------------------------------------------
    # PART 1: 35+ Year (1991–2026) GEV & POT-GPD Return-Period Fits (14 Stations)
    # -------------------------------------------------------------------------
    station_fits = {}
    for st in ext_raw["stations"]:
        sid = st["id"]
        blocks = st["annualBlocks"]
        pm_cdd24 = [b["peakMonthCdd24"] for b in blocks]
        pm_cdd26 = [b["peakMonthCdd26"] for b in blocks]
        m5_cdd24 = [b["max5dCdd24"] for b in blocks]
        pm_hdd18 = [b["peakMonthHdd18"] for b in blocks]

        # Dry-season precipitation deficit (%) relative to 1991–2020 normal dry-season sum
        wmo_dry_blocks = [b["drySeasonPrecipMm"] for b in blocks if 1991 <= b["year"] <= 2020]
        normal_dry_mm = sum(wmo_dry_blocks) / len(wmo_dry_blocks) if wmo_dry_blocks else 250.0
        dry_deficits_pct = [max(0.0, (normal_dry_mm - b["drySeasonPrecipMm"]) / max(10.0, normal_dry_mm) * 100.0) for b in blocks]

        station_fits[sid] = {
            "stationId": sid,
            "stationName": st["name"],
            "province": st["province"],
            "group": st["group"],
            "sampleSpan": f"{blocks[0]['year']}–{blocks[-1]['year']} ({len(blocks)} 完整年度, {st['dailyObsCount']:,} 日度样本)",
            "normals1991_2020": st["normals1991_2020"],
            "drySeasonNormalMm": round(normal_dry_mm, 1),
            "gevPeakMonthCdd24": fit_gev_with_bootstrap(pm_cdd24, rng),
            "gevPeakMonthCdd26": fit_gev_with_bootstrap(pm_cdd26, rng),
            "gevMax5dHeatwaveCdd24": fit_gev_with_bootstrap(m5_cdd24, rng),
            "gevPeakMonthHdd18": fit_gev_with_bootstrap(pm_hdd18, rng),
            "gevDrySeasonDeficitPct": fit_gev_with_bootstrap(dry_deficits_pct, rng),
            "potSummerDailyTmean": fit_pot_gpd_with_bootstrap(st["potSummerDailyTmean"], rng),
            "potWinterDailyHdd18": fit_pot_gpd_with_bootstrap(st["potWinterDailyHdd18"], rng),
        }

    return station_fits


def build_short_term_assets(*, fixed_origin=False) -> tuple[list[dict], dict, dict]:
    """Rebuild the monthly data in isolation, without writing files or running the GEV fits."""
    era_monthly = load_era5_monthly()
    ed_json = json.loads((ROOT / "assets" / "public-data" / "electricity-demand.json").read_text("utf-8"))
    pem_json = json.loads((ROOT / "data" / "econ" / "power-economy-monitor.json").read_text("utf-8"))
    # -------------------------------------------------------------------------
    # PART 2: Haikou 2024 & 2026 Temperature Bridge + 11-Region Historical Replay
    # -------------------------------------------------------------------------
    nbs_hk = read_zip_series("M5452145")
    nbs_gz = dict(read_zip_series("J6999432"))
    nbs_gz.update(read_zip_series("M5452143"))

    hk_monthly_bias = {}
    for m in range(1, 13):
        mm = f"{m:02d}"
        diffs = [
            nbs_hk[ym] - era_monthly["haikou"][ym]["tMean"]
            for ym in nbs_hk
            if ym[5:7] == mm and ym in era_monthly["haikou"]
        ]
        hk_monthly_bias[mm] = round(sum(diffs) / len(diffs), 3) if diffs else 0.0

    gz_monthly_bias = {}
    for m in range(1, 13):
        mm = f"{m:02d}"
        diffs = [
            nbs_gz[ym] - era_monthly["guangzhou"][ym]["tMean"]
            for ym in nbs_gz
            if ym[5:7] == mm and ym in era_monthly["guangzhou"]
        ]
        gz_monthly_bias[mm] = round(sum(diffs) / len(diffs), 3) if diffs else 0.0

    haikou_bridged_temps = {}
    haikou_patched_months = []
    for ym, rec in sorted(era_monthly["haikou"].items()):
        if rec["days"] < 25:
            continue
        if ym in nbs_hk:
            haikou_bridged_temps[ym] = {"tMean": round(nbs_hk[ym], 2), "source": "nbs_M5452145"}
        else:
            cal_v = round(rec["tMean"] + hk_monthly_bias[ym[5:7]], 2)
            haikou_bridged_temps[ym] = {"tMean": cal_v, "source": "era5_bias_calibrated"}
            if "2024-01" <= ym <= "2026-11":
                haikou_patched_months.append({"ym": ym, "era5RawC": rec["tMean"], "biasOffsetC": hk_monthly_bias[ym[5:7]], "calibratedC": cal_v})

    guangzhou_bridged_temps = {}
    for ym, rec in sorted(era_monthly["guangzhou"].items()):
        if rec["days"] < 25:
            continue
        if ym in nbs_gz:
            guangzhou_bridged_temps[ym] = {"tMean": round(nbs_gz[ym], 2), "source": "nbs_M5452143_J6999432"}
        else:
            cal_v = round(rec["tMean"] + gz_monthly_bias[ym[5:7]], 2)
            guangzhou_bridged_temps[ym] = {"tMean": cal_v, "source": "era5_bias_calibrated"}

    # Build monthly electricity dictionaries per focus region
    if fixed_origin:
        reference = json.loads((OUT_DIR / "fixed-origin-sources.json").read_text(encoding="utf8"))
        ed_json["china"]["monthlyPeriods2024_2026"] = reference["periods"]
        for row in ed_json["china"]["provinces"]:
            old = reference["provinces"][row["code"]]
            row["snapshot"].update(old["snapshot"])
            row["monthly2024_2026"] = old["values"]
    p06_23 = ed_json["china"]["monthlyPeriods2006_2023"]
    p24_26 = ed_json["china"]["monthlyPeriods2024_2026"]
    prov_by_code = {p["code"]: p for p in ed_json["china"]["provinces"]}

    def get_prov_monthly(code: str) -> dict[str, float]:
        p = prov_by_code[code]
        m = {}
        for k, v in zip(p06_23, p.get("monthly2006_2023") or []):
            if v is not None and v > 0:
                m[k] = float(v)
        for k, v in zip(p24_26, p.get("monthly2024_2026") or []):
            if v is not None and v > 0:
                m[k] = float(v)
        return m

    # Override GD & HN with authoritative full-history Wind monthly series (in 亿kWh)
    gd_monthly = get_prov_monthly("44")
    for k, v in read_zip_series("S5108119").items():
        if v > 0:
            gd_monthly[k] = round(v * 1e-4, 2)
    hn_monthly = get_prov_monthly("46")
    for k, v in read_zip_series("M6310014").items():
        if v > 0:
            hn_monthly[k] = round(v * 1e-4, 2)

    # National training panel: keep the historical aggregate separate from recent NEA releases.
    nea_months = {
        m["periodId"]: m for m in pem_json["monthlyMainTable"]["periods"]
        if m["periodType"] == "monthly" and m["periodId"] in p24_26 and m.get("totalYiKWh", 0) > 0
    }
    # Shared scenario origin, not an assertion that all regions have current monthly observations.
    if fixed_origin:
        # 冻结当时公布的单月值与起报边界；后续新增实绩仅用于事后评分。
        nea_months = reference["national"]
        cutoff = max(reference["periods"])
        gd_monthly = {ym:v for ym,v in gd_monthly.items() if ym <= cutoff}
        hn_monthly = {ym:v for ym,v in hn_monthly.items() if ym <= cutoff}
    start_ym = shift_ym(max(gd_monthly.keys() | hn_monthly.keys() | nea_months.keys()), 1)
    cn_monthly: dict[str, float] = {}
    for idx_m, ym in enumerate(p06_23):
        vals = [float(p["monthly2006_2023"][idx_m]) for p in ed_json["china"]["provinces"] if p.get("monthly2006_2023") and p["monthly2006_2023"][idx_m] is not None]
        if len(vals) >= 30:
            cn_monthly[ym] = round(sum(vals), 2)

    # Load-weighted national synthetic degree-days across the 10 load centers
    nat_weights = {
        "guangzhou": 0.19, "nanjing": 0.17, "jinan": 0.16, "hangzhou": 0.14,
        "nanning": 0.06, "kunming": 0.06, "guiyang": 0.05, "shanghai": 0.07,
        "beijing": 0.07, "haikou": 0.03,
    }

    def weighted_weather(ym: str, field: str, digits: int) -> float:
        # Preserve the archived order of accumulation at rounding ties (sum changed in Python 3.12).
        value = 0.0
        for station, weight in nat_weights.items():
            value += era_monthly[station][ym][field] * weight
        return round(value, digits)

    cn_dd: dict[str, dict] = {}
    all_yms = sorted(era_monthly["guangzhou"].keys())
    for ym in all_yms:
        if all(ym in era_monthly[s] for s in nat_weights):
            cn_dd[ym] = {
                "days": min(era_monthly[s][ym]["days"] for s in nat_weights),
                "tMean": weighted_weather(ym, "tMean", 2),
                "cdd24": weighted_weather(ym, "cdd24", 1),
                "cdd26": weighted_weather(ym, "cdd26", 1),
                "hdd18": weighted_weather(ym, "hdd18", 1),
            }

    SHORT_TERM_SPECS = [
        {
            "id": "gd", "code": "44", "name": "广东", "station": "guangzhou", "stationName": "广州",
            "annual2025YiKwh": 9589.7,
            "structuralErrorNote": "广东制造业、商贸服务业和居民用电占比较大。春节前后复工进度及台风期间降温可能改变单月用电节奏。",
            "peakBalance": {
                "hasMonthlyFuelSeries": True,
                "summerPeakLoad2025WanKw": 15800,
                "coalCapWanKw": 7450,
                "gasCapWanKw": 4520,
                "hydroCapWanKw": 980,
                "nuclearCapWanKw": 1614,
                "windCapWanKw": 1860,
                "solarCapWanKw": 4350,
                "bess4hCapWanKw": 420,
                "westToEastSummerFirmWanKw": 4300,
                "primaryBasin": "basin_lancang",
                "secondaryBasin": "basin_hongshui",
                "histMaxCoalMonthlyHours": 538,
                "defaultEveningPvFactorPct": 2.0,
                "defaultSummerWindFactorPct": 12.0,
            },
        },
        {
            "id": "hn", "code": "46", "name": "海南", "station": "haikou", "stationName": "海口",
            "annual2025YiKwh": 544.73,
            "structuralErrorNote": "海南月度用电规模较小，临港化工装置检修、旅游客流和台风等因素均可能影响月度用电。不同地区、不同检验期的误差不宜直接排名。",
            "peakBalance": {
                "hasMonthlyFuelSeries": True,
                "summerPeakLoad2025WanKw": 865,
                "coalCapWanKw": 348,
                "gasCapWanKw": 245,
                "hydroCapWanKw": 85,
                "nuclearCapWanKw": 130,
                "windCapWanKw": 215,
                "solarCapWanKw": 720,
                "bess4hCapWanKw": 95,
                "westToEastSummerFirmWanKw": 85,
                "primaryBasin": "basin_hongshui",
                "secondaryBasin": "basin_lancang",
                "histMaxCoalMonthlyHours": 565,
                "defaultEveningPvFactorPct": 1.5,
                "defaultSummerWindFactorPct": 14.0,
            },
        },
        {
            "id": "cn", "code": "00", "name": "全国总体", "station": "guangzhou", "stationName": "10大负荷中心加权合成",
            "annual2025YiKwh": 103682.0,
            "structuralErrorNote": "全国历史度日数按十个负荷中心加权合成。极端天气情景仅以广州站为例，不能代表全国同期的气温变化。",
            "peakBalance": {
                "hasMonthlyFuelSeries": False,
                "summerPeakLoad2025WanKw": 152000,
                "coalCapWanKw": 121000,
                "gasCapWanKw": 14200,
                "hydroCapWanKw": 38500,
                "nuclearCapWanKw": 6080,
                "windCapWanKw": 52000,
                "solarCapWanKw": 88600,
                "bess4hCapWanKw": 7800,
                "westToEastSummerFirmWanKw": 0,
                "primaryBasin": "basin_jinsha",
                "secondaryBasin": "basin_lancang",
                "histMaxCoalMonthlyHours": 515,
                "defaultEveningPvFactorPct": 2.5,
                "defaultSummerWindFactorPct": 13.0,
            },
        },
        {
            "id": "js", "code": "32", "name": "江苏", "station": "nanjing", "stationName": "南京",
            "annual2025YiKwh": 8895.4,
            "structuralErrorNote": "江苏制造业用电占比较大，梅雨期长短和盛夏高温均可能影响月度用电。",
            "peakBalance": {
                "hasMonthlyFuelSeries": False,
                "summerPeakLoad2025WanKw": 14700,
                "coalCapWanKw": 8350,
                "gasCapWanKw": 2280,
                "hydroCapWanKw": 120,
                "nuclearCapWanKw": 660,
                "windCapWanKw": 2650,
                "solarCapWanKw": 5600,
                "bess4hCapWanKw": 620,
                "westToEastSummerFirmWanKw": 3350,
                "primaryBasin": "basin_jinsha",
                "secondaryBasin": "basin_wujiang",
                "histMaxCoalMonthlyHours": 552,
                "defaultEveningPvFactorPct": 2.0,
                "defaultSummerWindFactorPct": 13.0,
            },
        },
        {
            "id": "zj", "code": "33", "name": "浙江", "station": "hangzhou", "stationName": "杭州",
            "annual2025YiKwh": 7266.5,
            "structuralErrorNote": "浙江纺织、电气机械等行业订单变化及春节前后复工节奏均可能影响月度用电。",
            "peakBalance": {
                "hasMonthlyFuelSeries": False,
                "summerPeakLoad2025WanKw": 12350,
                "coalCapWanKw": 5120,
                "gasCapWanKw": 1680,
                "hydroCapWanKw": 740,
                "nuclearCapWanKw": 1150,
                "windCapWanKw": 720,
                "solarCapWanKw": 4750,
                "bess4hCapWanKw": 410,
                "westToEastSummerFirmWanKw": 3950,
                "primaryBasin": "basin_jinsha",
                "secondaryBasin": "basin_lancang",
                "histMaxCoalMonthlyHours": 548,
                "defaultEveningPvFactorPct": 2.0,
                "defaultSummerWindFactorPct": 12.0,
            },
        },
        {
            "id": "sd", "code": "37", "name": "山东", "station": "jinan", "stationName": "济南",
            "annual2025YiKwh": 8670.7,
            "structuralErrorNote": "山东重化工业连续生产负荷较大。分布式光伏自发自用和自备电厂发电对统调网供负荷的影响，不能由全社会用电量直接推算。",
            "peakBalance": {
                "hasMonthlyFuelSeries": False,
                "summerPeakLoad2025WanKw": 11900,
                "coalCapWanKw": 9650,
                "gasCapWanKw": 480,
                "hydroCapWanKw": 90,
                "nuclearCapWanKw": 500,
                "windCapWanKw": 2720,
                "solarCapWanKw": 7150,
                "bess4hCapWanKw": 680,
                "westToEastSummerFirmWanKw": 2700,
                "primaryBasin": "basin_jinsha",
                "secondaryBasin": "basin_wujiang",
                "histMaxCoalMonthlyHours": 530,
                "defaultEveningPvFactorPct": 2.5,
                "defaultSummerWindFactorPct": 14.0,
            },
        },
        {
            "id": "gx", "code": "45", "name": "广西", "station": "nanning", "stationName": "南宁",
            "annual2025YiKwh": 2747.7,
            "structuralErrorNote": "广西有色冶炼、临港石化和造纸等行业项目投产可能改变工业用电增速，需结合生产安排研判。",
            "peakBalance": {
                "hasMonthlyFuelSeries": True,
                "summerPeakLoad2025WanKw": 4080,
                "coalCapWanKw": 2560,
                "gasCapWanKw": 185,
                "hydroCapWanKw": 1820,
                "nuclearCapWanKw": 456,
                "windCapWanKw": 1620,
                "solarCapWanKw": 1950,
                "bess4hCapWanKw": 260,
                "westToEastSummerFirmWanKw": 380,
                "primaryBasin": "basin_hongshui",
                "secondaryBasin": "basin_lancang",
                "histMaxCoalMonthlyHours": 525,
                "defaultEveningPvFactorPct": 1.5,
                "defaultSummerWindFactorPct": 15.0,
            },
        },
        {
            "id": "yn", "code": "53", "name": "云南", "station": "kunming", "stationName": "昆明",
            "annual2025YiKwh": 2925.38,
            "structuralErrorNote": "云南工业用电受电解铝等高载能行业生产安排及水电供给影响。昆明站制冷度日的历史估计系数为零，不据此推断全省用电不受高温影响。",
            "peakBalance": {
                "hasMonthlyFuelSeries": True,
                "summerPeakLoad2025WanKw": 4120,
                "coalCapWanKw": 1580,
                "gasCapWanKw": 40,
                "hydroCapWanKw": 8350,
                "nuclearCapWanKw": 0,
                "windCapWanKw": 1780,
                "solarCapWanKw": 3650,
                "bess4hCapWanKw": 240,
                "westToEastSummerFirmWanKw": -3400,
                "primaryBasin": "basin_lancang",
                "secondaryBasin": "basin_jinsha",
                "histMaxCoalMonthlyHours": 560,
                "defaultEveningPvFactorPct": 2.5,
                "defaultSummerWindFactorPct": 18.0,
            },
        },
        {
            "id": "gz", "code": "52", "name": "贵州", "station": "guiyang", "stationName": "贵阳",
            "annual2025YiKwh": 2048.71,
            "structuralErrorNote": "贵州冬季低温可能增加居民电采暖负荷。磷煤化工、电解铝及数据中心负荷变化需另行核实。",
            "peakBalance": {
                "hasMonthlyFuelSeries": True,
                "summerPeakLoad2025WanKw": 3180,
                "coalCapWanKw": 3880,
                "gasCapWanKw": 30,
                "hydroCapWanKw": 2290,
                "nuclearCapWanKw": 0,
                "windCapWanKw": 860,
                "solarCapWanKw": 2380,
                "bess4hCapWanKw": 220,
                "westToEastSummerFirmWanKw": -650,
                "primaryBasin": "basin_wujiang",
                "secondaryBasin": "basin_hongshui",
                "histMaxCoalMonthlyHours": 545,
                "defaultEveningPvFactorPct": 1.0,
                "defaultSummerWindFactorPct": 11.0,
            },
        },
        {
            "id": "sh", "code": "31", "name": "上海", "station": "shanghai", "stationName": "上海",
            "annual2025YiKwh": 2088.9,
            "structuralErrorNote": "上海服务业和居民用电受夏季制冷、冬季采暖影响较大，需区分气温与经济活动变化。",
            "peakBalance": {
                "hasMonthlyFuelSeries": False,
                "summerPeakLoad2025WanKw": 4160,
                "coalCapWanKw": 1620,
                "gasCapWanKw": 980,
                "hydroCapWanKw": 0,
                "nuclearCapWanKw": 0,
                "windCapWanKw": 145,
                "solarCapWanKw": 430,
                "bess4hCapWanKw": 90,
                "westToEastSummerFirmWanKw": 2050,
                "primaryBasin": "basin_jinsha",
                "secondaryBasin": "basin_lancang",
                "histMaxCoalMonthlyHours": 540,
                "defaultEveningPvFactorPct": 1.5,
                "defaultSummerWindFactorPct": 13.0,
            },
        },
        {
            "id": "bj", "code": "11", "name": "北京", "station": "beijing", "stationName": "北京",
            "annual2025YiKwh": 1447.5,
            "structuralErrorNote": "北京夏季制冷和冬季采暖用电受气温影响较大，节假日和服务业活动也会改变用电节奏。",
            "peakBalance": {
                "hasMonthlyFuelSeries": False,
                "summerPeakLoad2025WanKw": 3080,
                "coalCapWanKw": 90,
                "gasCapWanKw": 1150,
                "hydroCapWanKw": 110,
                "nuclearCapWanKw": 0,
                "windCapWanKw": 45,
                "solarCapWanKw": 180,
                "bess4hCapWanKw": 65,
                "westToEastSummerFirmWanKw": 2150,
                "primaryBasin": "basin_jinsha",
                "secondaryBasin": "basin_wujiang",
                "histMaxCoalMonthlyHours": 510,
                "defaultEveningPvFactorPct": 2.0,
                "defaultSummerWindFactorPct": 12.0,
            },
        },
    ]

    regions_short_term = []
    for sp in SHORT_TERM_SPECS:
        rid = sp["id"]
        if rid == "gd":
            e_map = gd_monthly
            d_map = era_monthly["guangzhou"]
            t_over = {k: v["tMean"] for k, v in guangzhou_bridged_temps.items()}
        elif rid == "hn":
            e_map = hn_monthly
            d_map = era_monthly["haikou"]
            t_over = {k: v["tMean"] for k, v in haikou_bridged_temps.items()}
        elif rid == "cn":
            e_map = cn_monthly
            d_map = cn_dd
            t_over = None
        else:
            e_map = get_prov_monthly(sp["code"])
            d_map = era_monthly[sp["station"]]
            t_over = None

        bt_res = run_rolling_forecast_backtest(e_map, d_map, temp_override=t_over, fixed_origin=fixed_origin)

        # Keep each reference year distinct. A projected 2026 value is only a base for 2027.
        ref_years = [2023, 2024, 2025] if "2025-10" in e_map else [2021, 2022, 2023]
        raw_m_avgs = {}
        for m in range(1, 13):
            vals_m = [e_map[f"{y}-{m:02d}"] for y in ref_years if f"{y}-{m:02d}" in e_map]
            if not vals_m:
                # Fallback if Jan/Feb were combined in the reference years.
                vals_m = [e_map[f"{y}-{m:02d}"] for y in (2019, 2021, 2022) if f"{y}-{m:02d}" in e_map]
            raw_m_avgs[m] = sum(vals_m) / len(vals_m) if vals_m else (sp["annual2025YiKwh"] / 12.0)
        tot_raw = sum(raw_m_avgs.values())
        baseline_2026_monthly = {}
        estimate_growth_pct = max(2.0, min(9.0, bt_res["defaultTrailingGrowthPct"]))
        for m in range(1, 13):
            mm = f"{m:02d}"
            ym26 = f"2026-{mm}"
            est25_m = sp["annual2025YiKwh"] * raw_m_avgs[m] / tot_raw
            if ym26 in e_map:
                anchor = {"valueYiKwh": round(e_map[ym26], 2), "isActual2026": True}
            elif rid == "cn" and ym26 in nea_months:
                obs = nea_months[ym26]
                anchor = {
                    "valueYiKwh": obs["totalYiKWh"], "isActual2026": True,
                    "sourceUrl": obs["sourceUrl"], "publishDate": obs["publishDate"],
                }
            else:
                anchor = {"valueYiKwh": round(est25_m * (1 + estimate_growth_pct / 100), 2), "isActual2026": False}
            if not anchor["isActual2026"] or f"2025-{mm}" not in e_map:
                anchor["est2025BaseYiKwh"] = round(est25_m, 2)
            baseline_2026_monthly[mm] = anchor

        bts = bt_res["backtestSummary"]
        legacy = {
            "gd": "原工具在 2023-03 至 2025-12 的 30 个有效月中，三种方法的 WAPE 为 2.80%—6.47%。",
            "hn": "原工具因海口气温缺月，仅比较 2023-02 至 2023-12 的 11 个月，三种方法的 WAPE 为 5.32%—14.58%。",
        }.get(rid, "")
        dyn_note = (
            f"{legacy}本次检验期为 {bts['windowStart']} 至 {bts['windowEnd']}，有效 {bts['monthsEvaluated']} 个月。"
            f"按相同样本计算，沿用上年同月、近期趋势、实际天气回代并修正春节错期的 WAPE 分别为 "
            f"{bts['wapeNaiveSameMonthPct']:.2f}%、{bts['wapeTrendOnlyPct']:.2f}%、{bts['wapeWeatherCalPct']:.2f}%。"
        )
        if rid == "cn":
            annual = next(v for v in ed_json["china"]["national"]["sectoralPeriods"] if v["period"] == "2025全年")
            annual_value, annual_url = annual["totalYiKWh"], annual["sourceUrl"]
            source = "国家能源局单月值"
            freshness = "全国历史检验采用分省合计，序列截至 2023-12。另取国家能源局公布的单月值作同期基数，不将累计值当作单月值"
        else:
            annual = prov_by_code[sp["code"]]["snapshot"]
            annual_value, annual_url = annual["demand2025"], annual["sourceUrl"]
            source = {"gd": "Wind S5108119", "hn": "Wind M6310014"}.get(rid, "分省月度用电序列")
            freshness = f"{source}截至 {bt_res['latestObservedYm']}，缺月采用季节分解估算"
        if annual_value != sp["annual2025YiKwh"]:
            raise ValueError(f"{rid}: 2025 annual total differs from electricity-demand.json")
        regions_short_term.append({
            **{k: sp[k] for k in ("id", "code", "name", "station", "stationName")},
            "dataFreshnessTier": freshness,
            "annual2025YiKwh": float(annual_value),
            "legacyWapeRangeNote": dyn_note,
            "accuracyGrade": "方法核验中，实际天气回代不代表事前预测精度",
            "structuralErrorNote": sp["structuralErrorNote"],
            "peakBalance": sp["peakBalance"],
            **bt_res,
            "seasonalAnchor2026": baseline_2026_monthly,
            "forecastBasis": {
                "startYm": start_ym,
                "monthlySource": source,
                "annual2025SourceUrl": annual_url,
                "seasonalReferenceYears": ref_years,
                "estimateGrowth2026Pct": estimate_growth_pct,
            },
        })

    hk_bridge = {
        "seriesCode": "M5452145",
        "stationId": "haikou",
        "calibrationOverlap": "1996—2025（剔除缺失的 2024 年共 29 个完整年度逐月配对校准）",
        "monthlyBiasOffsetNbsMinusEra5C": hk_monthly_bias,
        "patchedMonthsCount": len(haikou_patched_months),
        "patched2024Months": [x for x in haikou_patched_months if x["ym"].startswith("2024-")],
        "patched2026Months": [x for x in haikou_patched_months if x["ym"].startswith("2026-")],
        "bridgedMonthlySeries1996_2026": haikou_bridged_temps,
    }
    gz_bridge = {
        "seriesCodes": ["M5452143", "J6999432"],
        "stationId": "guangzhou",
        "monthlyBiasOffsetNbsMinusEra5C": gz_monthly_bias,
        "bridgedMonthlySeries2024_2026": {k: v for k, v in guangzhou_bridged_temps.items() if k >= "2024-01"},
    }
    return regions_short_term, hk_bridge, gz_bridge


def main() -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    cst_now = datetime.now(timezone(timedelta(hours=8)))
    station_fits = build_station_fits()
    regions_short_term, hk_bridge, gz_bridge = build_short_term_assets()
    dom_plans = json.loads((ROOT / "data" / "planning" / "domestic-plans.json").read_text("utf-8"))
    emp_tables = json.loads((ROOT / "data" / "knowledge" / "empirical-tables.json").read_text("utf-8"))
    fc_split = json.loads((ROOT / "data" / "views" / "forecast-comparisons-split.json").read_text("utf-8"))

    # -------------------------------------------------------------------------
    # PART 3: Mid-to-Long-Term (2026–2035) Multi-Scenario Demand, Dual-Caliber Peak Load & 4-Category De-duplication
    # -------------------------------------------------------------------------
    # Extract Table 1 empirical cooling/heating lookup parameters by region name
    t1_rows = emp_tables["tables"][0]["rows"]
    table1_by_region = {}
    for row in t1_rows:
        rname = row["region"]
        table1_by_region[rname] = {
            "regionLabel": rname,
            "summerCoolingShare": row["summerCoolingShare"]["value"],
            "summer1CElasticity": row["summer1CElasticity"]["value"],
            "winterHeatingShare": row["winterHeatingShare"]["value"],
            "winter1CElasticity": row["winter1CElasticity"]["value"],
            "sourceLabel": row["summer1CElasticity"]["sourceLabel"],
            "sourceUrl": row["summer1CElasticity"]["sourceUrl"],
        }

    # Map domestic-plans ledger IDs for instant provenance overlay
    plan_by_id = {l["id"]: l for l in dom_plans["ledgers"]}

    # 11 Regions for Mid-to-Long-Term Workbench (2025 Base Actual -> 2026..2035 Yearly)
    # Every base2025YiKwh matches official `electricity-demand.json` & `domestic-plans.json` 100%!
    # Every 4-category emerging load stock in 2025 is EXPLICITLY deducted from traditional tertiary/industrial/residential base
    # BEFORE projecting traditional endogenous growth and adding 2026–2035 emerging load trajectories!
    MIDLONG_SPECS = [
        {
            "id": "CN", "name": "全国总体", "planLedgerId": "CN-NAT-03", "stationId": "guangzhou",
            "table1Key": "全国总体（大型受端基准）", "table1SummerElastPctPerC": 4.5, "table1WinterElastPctPerC": 1.6,
            "base2025": {
                "totalDemandYiKwh": 103682.0,
                "primaryYiKwh": 1494.0,
                "secondaryTotalYiKwh": 66366.0,
                "tertiaryTotalYiKwh": 19942.0,
                "residentialTotalYiKwh": 15880.0,
                "wholeSocietyPeakLoad2025WanKw": 169500.0,  # ~16.95 亿千瓦（含分布式与自备电厂全口径）
                "dispatchPeakLoad2025WanKw": 151800.0,      # ~15.18 亿千瓦（全国统调最高负荷合成口径）
                "wholeMaxLoadHours2025": 6117,
                "btmDpvCap2025WanKw": 39500.0,
                "captivePowerCap2025WanKw": 18200.0,
                "captivePeakOffsetFactor": 0.78,
                # Stock of 4 emerging drivers ALREADY embedded inside 2025 base sectors (to be stripped before projection!):
                "stock2025AidcYiKwh": 1700.0,         # 剥离自第三产业 I6450 互联网数据服务(1450) + 二产高技术自建算力(250)
                "stock2025AidcInTertiaryYiKwh": 1450.0,
                "stock2025AidcInSecondaryYiKwh": 250.0,
                "stock2025EvTotalYiKwh": 1680.0,      # 剥离自第三产业充换电服务业(1207) + 居民社区私人慢充桩(473)
                "stock2025EvInTertiaryYiKwh": 1207.0,
                "stock2025EvInResidentialYiKwh": 473.0,
                "stock2025GreenH2YiKwh": 65.0,        # 2025 三北示范绿氢电解槽存量基数（剥离自二产化工）
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景（高能效约束·算力温和落地）",
                    "tradEndogenousCagr26_30Pct": 2.95, "tradEndogenousCagr31_35Pct": 1.85,
                    "aidc2030YiKwh": 3900.0, "aidc2035YiKwh": 5600.0,
                    "ev2030YiKwh": 3400.0, "ev2035YiKwh": 5400.0,
                    "elecSubAdd2030YiKwh": 4200.0, "elecSubAdd2035YiKwh": 8200.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 180.0, "greenH2Add2035YiKwh": 1150.0,
                    "btmDpvCap2030WanKw": 68000.0, "btmDpvCap2035WanKw": 95000.0,
                    "captiveCap2030WanKw": 17000.0, "captiveCap2035WanKw": 15500.0,
                },
                "baseline": {
                    "label": "“十五五”官方基准情景（对齐 2030 年 13.5 万亿千瓦时）",
                    "tradEndogenousCagr26_30Pct": 3.58, "tradEndogenousCagr31_35Pct": 2.28,
                    "aidc2030YiKwh": 5100.0, "aidc2035YiKwh": 7800.0,
                    "ev2030YiKwh": 4100.0, "ev2035YiKwh": 6900.0,
                    "elecSubAdd2030YiKwh": 5550.0, "elecSubAdd2035YiKwh": 10900.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 420.0, "greenH2Add2035YiKwh": 2400.0,
                    "btmDpvCap2030WanKw": 76000.0, "btmDpvCap2035WanKw": 112000.0,
                    "captiveCap2030WanKw": 16800.0, "captiveCap2035WanKw": 15000.0,
                },
                "high_elec_ai": {
                    "label": "高电气化与高算力上限情景（AI推理普及 + 工业热泵/重卡加速 + 远期绿氢开启）",
                    "tradEndogenousCagr26_30Pct": 4.02, "tradEndogenousCagr31_35Pct": 2.62,
                    "aidc2030YiKwh": 6800.0, "aidc2035YiKwh": 10600.0,
                    "ev2030YiKwh": 4950.0, "ev2035YiKwh": 8600.0,
                    "elecSubAdd2030YiKwh": 6900.0, "elecSubAdd2035YiKwh": 13600.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 680.0, "greenH2Add2035YiKwh": 3800.0,
                    "btmDpvCap2030WanKw": 85000.0, "btmDpvCap2035WanKw": 128000.0,
                    "captiveCap2030WanKw": 16500.0, "captiveCap2035WanKw": 14600.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "国家《新型能源体系建设“十五五”规划》（发改能源〔2026〕884号）及中电联/电规总院中长期参考锚点",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 103682.0, "2030": 135000.0, "2035": 157000.0},
                "pointsWholePeakWanKw": {"2025": 169500.0, "2030": 210000.0, "2035": 251000.0},
                "pointsDispatchPeakWanKw": {"2025": 151800.0, "2030": 191000.0, "2035": 226000.0},
                "note": "国家“十五五”规划预期2030年终端电气化率达35%左右、全社会用电量约13.5万亿千瓦时（统调最高负荷约18.5—19.5亿千瓦，全社会最大负荷约20.5—21.5亿千瓦）；2035年参考电规总院/国网能源院中枢约15.7万亿千瓦时。",
            },
        },
        {
            "id": "CSG", "name": "南方五省区合计（粤桂滇黔琼）", "planLedgerId": "CN-NAT-03", "stationId": "guangzhou",
            "table1Key": "广东", "table1SummerElastPctPerC": 4.8, "table1WinterElastPctPerC": 1.5,
            "base2025": {
                "totalDemandYiKwh": 17856.22,
                "primaryYiKwh": 396.0,
                "secondaryTotalYiKwh": 11026.22,
                "tertiaryTotalYiKwh": 3745.0,
                "residentialTotalYiKwh": 2689.0,
                "wholeSocietyPeakLoad2025WanKw": 27650.0,
                "dispatchPeakLoad2025WanKw": 25380.0,
                "wholeMaxLoadHours2025": 6458,
                "btmDpvCap2025WanKw": 5200.0,
                "captivePowerCap2025WanKw": 2280.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 395.0,
                "stock2025AidcInTertiaryYiKwh": 345.0,
                "stock2025AidcInSecondaryYiKwh": 50.0,
                "stock2025EvTotalYiKwh": 368.0,
                "stock2025EvInTertiaryYiKwh": 266.0,
                "stock2025EvInResidentialYiKwh": 102.0,
                "stock2025GreenH2YiKwh": 4.0,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 3.25, "tradEndogenousCagr31_35Pct": 2.05,
                    "aidc2030YiKwh": 840.0, "aidc2035YiKwh": 1220.0,
                    "ev2030YiKwh": 740.0, "ev2035YiKwh": 1180.0,
                    "elecSubAdd2030YiKwh": 690.0, "elecSubAdd2035YiKwh": 1350.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 22.0, "greenH2Add2035YiKwh": 160.0,
                    "btmDpvCap2030WanKw": 9400.0, "btmDpvCap2035WanKw": 13500.0,
                    "captiveCap2030WanKw": 2150.0, "captiveCap2035WanKw": 1980.0,
                },
                "baseline": {
                    "label": "南方区域“十五五”基准协同情景",
                    "tradEndogenousCagr26_30Pct": 3.88, "tradEndogenousCagr31_35Pct": 2.48,
                    "aidc2030YiKwh": 1080.0, "aidc2035YiKwh": 1650.0,
                    "ev2030YiKwh": 890.0, "ev2035YiKwh": 1490.0,
                    "elecSubAdd2030YiKwh": 910.0, "elecSubAdd2035YiKwh": 1820.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 48.0, "greenH2Add2035YiKwh": 310.0,
                    "btmDpvCap2030WanKw": 10800.0, "btmDpvCap2035WanKw": 15800.0,
                    "captiveCap2030WanKw": 2100.0, "captiveCap2035WanKw": 1900.0,
                },
                "high_elec_ai": {
                    "label": "高电气化与大湾区/贵安高算力情景",
                    "tradEndogenousCagr26_30Pct": 4.35, "tradEndogenousCagr31_35Pct": 2.85,
                    "aidc2030YiKwh": 1420.0, "aidc2035YiKwh": 2240.0,
                    "ev2030YiKwh": 1060.0, "ev2035YiKwh": 1840.0,
                    "elecSubAdd2030YiKwh": 1140.0, "elecSubAdd2035YiKwh": 2280.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 85.0, "greenH2Add2035YiKwh": 520.0,
                    "btmDpvCap2030WanKw": 12200.0, "btmDpvCap2035WanKw": 18200.0,
                    "captiveCap2030WanKw": 2050.0, "captiveCap2035WanKw": 1850.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "南方五省区规划台账汇总与南方区域电力市场建设规划锚点",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 17856.22, "2030": 23600.0, "2035": 27800.0},
                "pointsWholePeakWanKw": {"2025": 27650.0, "2030": 36800.0, "2035": 43800.0},
                "pointsDispatchPeakWanKw": {"2025": 25380.0, "2030": 34100.0, "2035": 40500.0},
                "note": "南方五省区2025实绩合计17,856.2亿千瓦时（统调最高负荷逾2.5亿千瓦）；“十五五”期间大湾区电子算力、海南自贸港及滇桂绿色制造协同支撑年均约5.7%复合增速。",
            },
        },
        {
            "id": "GD", "name": "广东", "planLedgerId": "CN-PROV-GD", "stationId": "guangzhou",
            "table1Key": "广东", "table1SummerElastPctPerC": 5.2, "table1WinterElastPctPerC": 0.9,
            "base2025": {
                "totalDemandYiKwh": 9589.7,
                "primaryYiKwh": 249.6,
                "secondaryTotalYiKwh": 5368.7,
                "tertiaryTotalYiKwh": 2384.8,
                "residentialTotalYiKwh": 1586.6,
                "wholeSocietyPeakLoad2025WanKw": 16850.0,
                "dispatchPeakLoad2025WanKw": 15800.0,
                "wholeMaxLoadHours2025": 5691,
                "btmDpvCap2025WanKw": 3150.0,
                "captivePowerCap2025WanKw": 960.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 215.0,
                "stock2025AidcInTertiaryYiKwh": 185.0,
                "stock2025AidcInSecondaryYiKwh": 30.0,
                "stock2025EvTotalYiKwh": 235.0,
                "stock2025EvInTertiaryYiKwh": 172.0,
                "stock2025EvInResidentialYiKwh": 63.0,
                "stock2025GreenH2YiKwh": 0.5,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 2.95, "tradEndogenousCagr31_35Pct": 1.90,
                    "aidc2030YiKwh": 430.0, "aidc2035YiKwh": 620.0,
                    "ev2030YiKwh": 465.0, "ev2035YiKwh": 720.0,
                    "elecSubAdd2030YiKwh": 340.0, "elecSubAdd2035YiKwh": 670.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 5.0, "greenH2Add2035YiKwh": 45.0,
                    "btmDpvCap2030WanKw": 5600.0, "btmDpvCap2035WanKw": 7800.0,
                    "captiveCap2030WanKw": 900.0, "captiveCap2035WanKw": 820.0,
                },
                "baseline": {
                    "label": "大湾区“十五五”基准情景（韶关算力枢纽+深远海风核协同）",
                    "tradEndogenousCagr26_30Pct": 3.55, "tradEndogenousCagr31_35Pct": 2.30,
                    "aidc2030YiKwh": 550.0, "aidc2035YiKwh": 840.0,
                    "ev2030YiKwh": 560.0, "ev2035YiKwh": 910.0,
                    "elecSubAdd2030YiKwh": 450.0, "elecSubAdd2035YiKwh": 900.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 12.0, "greenH2Add2035YiKwh": 95.0,
                    "btmDpvCap2030WanKw": 6400.0, "btmDpvCap2035WanKw": 9200.0,
                    "captiveCap2030WanKw": 880.0, "captiveCap2035WanKw": 800.0,
                },
                "high_elec_ai": {
                    "label": "高算力推理与高电气化情景",
                    "tradEndogenousCagr26_30Pct": 4.05, "tradEndogenousCagr31_35Pct": 2.65,
                    "aidc2030YiKwh": 730.0, "aidc2035YiKwh": 1150.0,
                    "ev2030YiKwh": 670.0, "ev2035YiKwh": 1120.0,
                    "elecSubAdd2030YiKwh": 570.0, "elecSubAdd2035YiKwh": 1140.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 25.0, "greenH2Add2035YiKwh": 180.0,
                    "btmDpvCap2030WanKw": 7200.0, "btmDpvCap2035WanKw": 10600.0,
                    "captiveCap2030WanKw": 860.0, "captiveCap2035WanKw": 780.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "广东省能源发展“十四五”收官实绩（9,589.7亿kWh）与“十五五”规划研究基准参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 9589.7, "2030": 12350.0, "2035": 14450.0},
                "pointsWholePeakWanKw": {"2025": 16850.0, "2030": 21800.0, "2035": 25600.0},
                "pointsDispatchPeakWanKw": {"2025": 15800.0, "2030": 20500.0, "2035": 24100.0},
                "note": "广东“十四五”原定2025年8,800亿kWh，实际2025收官达9,589.7亿kWh（首个近万亿用电大省）；省级“十五五”正式印发总量待核录，图中叠加省级规划前端研究基准锚点（2030统调最高负荷约2.05亿千瓦）。",
            },
        },
        {
            "id": "GX", "name": "广西", "planLedgerId": "CN-PROV-GX", "stationId": "nanning",
            "table1Key": "广西", "table1SummerElastPctPerC": 4.2, "table1WinterElastPctPerC": 1.6,
            "base2025": {
                "totalDemandYiKwh": 2747.7,
                "primaryYiKwh": 62.8,
                "secondaryTotalYiKwh": 1695.0,
                "tertiaryTotalYiKwh": 508.7,
                "residentialTotalYiKwh": 481.2,
                "wholeSocietyPeakLoad2025WanKw": 4520.0,
                "dispatchPeakLoad2025WanKw": 4080.0,
                "wholeMaxLoadHours2025": 6079,
                "btmDpvCap2025WanKw": 680.0,
                "captivePowerCap2025WanKw": 490.0,
                "captivePeakOffsetFactor": 0.80,
                "stock2025AidcYiKwh": 28.0,
                "stock2025AidcInTertiaryYiKwh": 25.0,
                "stock2025AidcInSecondaryYiKwh": 3.0,
                "stock2025EvTotalYiKwh": 38.0,
                "stock2025EvInTertiaryYiKwh": 26.0,
                "stock2025EvInResidentialYiKwh": 12.0,
                "stock2025GreenH2YiKwh": 0.5,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 3.50, "tradEndogenousCagr31_35Pct": 2.20,
                    "aidc2030YiKwh": 62.0, "aidc2035YiKwh": 95.0,
                    "ev2030YiKwh": 82.0, "ev2035YiKwh": 138.0,
                    "elecSubAdd2030YiKwh": 110.0, "elecSubAdd2035YiKwh": 215.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 4.0, "greenH2Add2035YiKwh": 35.0,
                    "btmDpvCap2030WanKw": 1280.0, "btmDpvCap2035WanKw": 1900.0,
                    "captiveCap2030WanKw": 470.0, "captiveCap2035WanKw": 430.0,
                },
                "baseline": {
                    "label": "向海图强临港工业与东盟算力基准情景",
                    "tradEndogenousCagr26_30Pct": 4.25, "tradEndogenousCagr31_35Pct": 2.65,
                    "aidc2030YiKwh": 85.0, "aidc2035YiKwh": 135.0,
                    "ev2030YiKwh": 100.0, "ev2035YiKwh": 172.0,
                    "elecSubAdd2030YiKwh": 145.0, "elecSubAdd2035YiKwh": 290.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 10.0, "greenH2Add2035YiKwh": 70.0,
                    "btmDpvCap2030WanKw": 1480.0, "btmDpvCap2035WanKw": 2200.0,
                    "captiveCap2030WanKw": 460.0, "captiveCap2035WanKw": 420.0,
                },
                "high_elec_ai": {
                    "label": "高电气化与北部湾绿氢材料高情景",
                    "tradEndogenousCagr26_30Pct": 4.80, "tradEndogenousCagr31_35Pct": 3.05,
                    "aidc2030YiKwh": 115.0, "aidc2035YiKwh": 185.0,
                    "ev2030YiKwh": 122.0, "ev2035YiKwh": 215.0,
                    "elecSubAdd2030YiKwh": 185.0, "elecSubAdd2035YiKwh": 365.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 18.0, "greenH2Add2035YiKwh": 115.0,
                    "btmDpvCap2030WanKw": 1720.0, "btmDpvCap2035WanKw": 2550.0,
                    "captiveCap2030WanKw": 450.0, "captiveCap2035WanKw": 400.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "广西壮族自治区能源发展“十四五”收官（2,747.7亿kWh）与“十五五”规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 2747.7, "2030": 3680.0, "2035": 4380.0},
                "pointsWholePeakWanKw": {"2025": 4520.0, "2030": 6050.0, "2035": 7250.0},
                "pointsDispatchPeakWanKw": {"2025": 4080.0, "2030": 5560.0, "2035": 6720.0},
                "note": "广西氧化铝/电解铝自备机组占比较高（自备电厂大省口径提示），全社会最大负荷与统调最高负荷常年存在约400—500万千瓦口径差。",
            },
        },
        {
            "id": "YN", "name": "云南", "planLedgerId": "CN-PROV-YN", "stationId": "kunming",
            "table1Key": "云南", "table1SummerElastPctPerC": 1.2, "table1WinterElastPctPerC": 1.8,
            "base2025": {
                "totalDemandYiKwh": 2925.38,
                "primaryYiKwh": 43.9,
                "secondaryTotalYiKwh": 2203.0,
                "tertiaryTotalYiKwh": 370.8,
                "residentialTotalYiKwh": 307.68,
                "wholeSocietyPeakLoad2025WanKw": 4480.0,
                "dispatchPeakLoad2025WanKw": 4120.0,
                "wholeMaxLoadHours2025": 6530,
                "btmDpvCap2025WanKw": 520.0,
                "captivePowerCap2025WanKw": 410.0,
                "captivePeakOffsetFactor": 0.80,
                "stock2025AidcYiKwh": 26.0,
                "stock2025AidcInTertiaryYiKwh": 22.0,
                "stock2025AidcInSecondaryYiKwh": 4.0,
                "stock2025EvTotalYiKwh": 34.0,
                "stock2025EvInTertiaryYiKwh": 24.0,
                "stock2025EvInResidentialYiKwh": 10.0,
                "stock2025GreenH2YiKwh": 2.5,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景（高载能严控新增）",
                    "tradEndogenousCagr26_30Pct": 3.45, "tradEndogenousCagr31_35Pct": 2.10,
                    "aidc2030YiKwh": 58.0, "aidc2035YiKwh": 92.0,
                    "ev2030YiKwh": 74.0, "ev2035YiKwh": 126.0,
                    "elecSubAdd2030YiKwh": 120.0, "elecSubAdd2035YiKwh": 235.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 10.0, "greenH2Add2035YiKwh": 65.0,
                    "btmDpvCap2030WanKw": 980.0, "btmDpvCap2035WanKw": 1480.0,
                    "captiveCap2030WanKw": 395.0, "captiveCap2035WanKw": 360.0,
                },
                "baseline": {
                    "label": "绿电+先进制造（水风光储一体化）基准情景",
                    "tradEndogenousCagr26_30Pct": 4.25, "tradEndogenousCagr31_35Pct": 2.60,
                    "aidc2030YiKwh": 78.0, "aidc2035YiKwh": 125.0,
                    "ev2030YiKwh": 90.0, "ev2035YiKwh": 156.0,
                    "elecSubAdd2030YiKwh": 160.0, "elecSubAdd2035YiKwh": 315.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 20.0, "greenH2Add2035YiKwh": 115.0,
                    "btmDpvCap2030WanKw": 1150.0, "btmDpvCap2035WanKw": 1750.0,
                    "captiveCap2030WanKw": 385.0, "captiveCap2035WanKw": 350.0,
                },
                "high_elec_ai": {
                    "label": "高绿电就地转化与高原绿氢氨醇高情景",
                    "tradEndogenousCagr26_30Pct": 4.85, "tradEndogenousCagr31_35Pct": 2.95,
                    "aidc2030YiKwh": 105.0, "aidc2035YiKwh": 172.0,
                    "ev2030YiKwh": 108.0, "ev2035YiKwh": 190.0,
                    "elecSubAdd2030YiKwh": 205.0, "elecSubAdd2035YiKwh": 400.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 35.0, "greenH2Add2035YiKwh": 180.0,
                    "btmDpvCap2030WanKw": 1350.0, "btmDpvCap2035WanKw": 2050.0,
                    "captiveCap2030WanKw": 375.0, "captiveCap2035WanKw": 340.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "云南省绿色能源发展“十四五”收官（2,925.4亿kWh）与“十五五”规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 2925.38, "2030": 3950.0, "2035": 4720.0},
                "pointsWholePeakWanKw": {"2025": 4480.0, "2030": 6020.0, "2035": 7180.0},
                "pointsDispatchPeakWanKw": {"2025": 4120.0, "2030": 5620.0, "2035": 6740.0},
                "note": "云南绿色铝硅与新能源电池材料连续三班运行，年最大负荷利用小时超6,500小时，显著高于东部商业受端省份。",
            },
        },
        {
            "id": "GZ", "name": "贵州", "planLedgerId": "CN-PROV-GZ", "stationId": "guiyang",
            "table1Key": "贵州", "table1SummerElastPctPerC": 1.4, "table1WinterElastPctPerC": 3.4,
            "base2025": {
                "totalDemandYiKwh": 2048.71,
                "primaryYiKwh": 26.2,
                "secondaryTotalYiKwh": 1329.0,
                "tertiaryTotalYiKwh": 386.1,
                "residentialTotalYiKwh": 307.41,
                "wholeSocietyPeakLoad2025WanKw": 3460.0,
                "dispatchPeakLoad2025WanKw": 3180.0,
                "wholeMaxLoadHours2025": 5921,
                "btmDpvCap2025WanKw": 390.0,
                "captivePowerCap2025WanKw": 310.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 105.0,
                "stock2025AidcInTertiaryYiKwh": 94.0,
                "stock2025AidcInSecondaryYiKwh": 11.0,
                "stock2025EvTotalYiKwh": 29.0,
                "stock2025EvInTertiaryYiKwh": 21.0,
                "stock2025EvInResidentialYiKwh": 8.0,
                "stock2025GreenH2YiKwh": 0.3,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 2.95, "tradEndogenousCagr31_35Pct": 1.90,
                    "aidc2030YiKwh": 235.0, "aidc2035YiKwh": 350.0,
                    "ev2030YiKwh": 62.0, "ev2035YiKwh": 106.0,
                    "elecSubAdd2030YiKwh": 82.0, "elecSubAdd2035YiKwh": 165.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 2.0, "greenH2Add2035YiKwh": 20.0,
                    "btmDpvCap2030WanKw": 720.0, "btmDpvCap2035WanKw": 1080.0,
                    "captiveCap2030WanKw": 295.0, "captiveCap2035WanKw": 270.0,
                },
                "baseline": {
                    "label": "东数西算贵安智算枢纽+磷煤新能源材料基准情景",
                    "tradEndogenousCagr26_30Pct": 3.55, "tradEndogenousCagr31_35Pct": 2.35,
                    "aidc2030YiKwh": 300.0, "aidc2035YiKwh": 465.0,
                    "ev2030YiKwh": 75.0, "ev2035YiKwh": 130.0,
                    "elecSubAdd2030YiKwh": 110.0, "elecSubAdd2035YiKwh": 220.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 5.0, "greenH2Add2035YiKwh": 35.0,
                    "btmDpvCap2030WanKw": 840.0, "btmDpvCap2035WanKw": 1260.0,
                    "captiveCap2030WanKw": 290.0, "captiveCap2035WanKw": 265.0,
                },
                "high_elec_ai": {
                    "label": "国家级大模型训练基地扩容高算力情景",
                    "tradEndogenousCagr26_30Pct": 4.05, "tradEndogenousCagr31_35Pct": 2.70,
                    "aidc2030YiKwh": 395.0, "aidc2035YiKwh": 625.0,
                    "ev2030YiKwh": 90.0, "ev2035YiKwh": 158.0,
                    "elecSubAdd2030YiKwh": 138.0, "elecSubAdd2035YiKwh": 275.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 8.0, "greenH2Add2035YiKwh": 50.0,
                    "btmDpvCap2030WanKw": 960.0, "btmDpvCap2035WanKw": 1450.0,
                    "captiveCap2030WanKw": 285.0, "captiveCap2035WanKw": 255.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "贵州省能源发展“十四五”收官（2,048.7亿kWh）与“十五五”算电协同规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 2048.71, "2030": 2780.0, "2035": 3360.0},
                "pointsWholePeakWanKw": {"2025": 3460.0, "2030": 4620.0, "2035": 5520.0},
                "pointsDispatchPeakWanKw": {"2025": 3180.0, "2030": 4320.0, "2035": 5190.0},
                "note": "贵安数据中心集群在全省用电占比居南方五省之首（2030基准算力耗电突破300亿kWh），必须在第三产业基期中严格剥离105亿kWh存量以防重算。",
            },
        },
        {
            "id": "HI", "name": "海南", "planLedgerId": "CN-PROV-HI", "stationId": "haikou",
            "table1Key": "海南", "table1SummerElastPctPerC": 4.9, "table1WinterElastPctPerC": 0.3,
            "base2025": {
                "totalDemandYiKwh": 544.73,
                "primaryYiKwh": 26.5,
                "secondaryTotalYiKwh": 206.5,
                "tertiaryTotalYiKwh": 204.7,
                "residentialTotalYiKwh": 107.03,
                "wholeSocietyPeakLoad2025WanKw": 945.0,
                "dispatchPeakLoad2025WanKw": 865.0,
                "wholeMaxLoadHours2025": 5764,
                "btmDpvCap2025WanKw": 460.0,
                "captivePowerCap2025WanKw": 85.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 9.5,
                "stock2025AidcInTertiaryYiKwh": 8.5,
                "stock2025AidcInSecondaryYiKwh": 1.0,
                "stock2025EvTotalYiKwh": 32.0,
                "stock2025EvInTertiaryYiKwh": 23.0,
                "stock2025EvInResidentialYiKwh": 9.0,
                "stock2025GreenH2YiKwh": 0.2,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 4.60, "tradEndogenousCagr31_35Pct": 3.10,
                    "aidc2030YiKwh": 22.0, "aidc2035YiKwh": 36.0,
                    "ev2030YiKwh": 68.0, "ev2035YiKwh": 108.0,
                    "elecSubAdd2030YiKwh": 28.0, "elecSubAdd2035YiKwh": 58.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 1.5, "greenH2Add2035YiKwh": 12.0,
                    "btmDpvCap2030WanKw": 820.0, "btmDpvCap2035WanKw": 1180.0,
                    "captiveCap2030WanKw": 80.0, "captiveCap2035WanKw": 75.0,
                },
                "baseline": {
                    "label": "自贸港封关运作+清洁能源岛2030禁售燃油车基准情景",
                    "tradEndogenousCagr26_30Pct": 5.45, "tradEndogenousCagr31_35Pct": 3.65,
                    "aidc2030YiKwh": 30.0, "aidc2035YiKwh": 50.0,
                    "ev2030YiKwh": 82.0, "ev2035YiKwh": 132.0,
                    "elecSubAdd2030YiKwh": 36.0, "elecSubAdd2035YiKwh": 74.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 3.0, "greenH2Add2035YiKwh": 22.0,
                    "btmDpvCap2030WanKw": 950.0, "btmDpvCap2035WanKw": 1380.0,
                    "captiveCap2030WanKw": 80.0, "captiveCap2035WanKw": 72.0,
                },
                "high_elec_ai": {
                    "label": "自贸港跨境数据中心与海风制醇高增长情景",
                    "tradEndogenousCagr26_30Pct": 6.10, "tradEndogenousCagr31_35Pct": 4.10,
                    "aidc2030YiKwh": 42.0, "aidc2035YiKwh": 72.0,
                    "ev2030YiKwh": 96.0, "ev2035YiKwh": 156.0,
                    "elecSubAdd2030YiKwh": 46.0, "elecSubAdd2035YiKwh": 92.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 6.0, "greenH2Add2035YiKwh": 38.0,
                    "btmDpvCap2030WanKw": 1100.0, "btmDpvCap2035WanKw": 1600.0,
                    "captiveCap2030WanKw": 78.0, "captiveCap2035WanKw": 70.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "海南省清洁能源岛“十四五”收官（544.7亿kWh）与自贸港“十五五”电力规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 544.73, "2030": 795.0, "2035": 1020.0},
                "pointsWholePeakWanKw": {"2025": 945.0, "2030": 1390.0, "2035": 1790.0},
                "pointsDispatchPeakWanKw": {"2025": 865.0, "2030": 1290.0, "2035": 1660.0},
                "note": "海南新能源汽车渗透率领跑全国（2030全面禁售燃油车），充换电占全社会用电比重预计由2025年近6%升至2030年逾10%，去重剥离尤为关键。",
            },
        },
        {
            "id": "JS", "name": "江苏", "planLedgerId": "CN-PROV-JS", "stationId": "nanjing",
            "table1Key": "江苏", "table1SummerElastPctPerC": 5.5, "table1WinterElastPctPerC": 1.9,
            "base2025": {
                "totalDemandYiKwh": 8895.4,
                "primaryYiKwh": 96.5,
                "secondaryTotalYiKwh": 6101.0,
                "tertiaryTotalYiKwh": 1556.3,
                "residentialTotalYiKwh": 1141.6,
                "wholeSocietyPeakLoad2025WanKw": 16150.0,
                "dispatchPeakLoad2025WanKw": 14700.0,
                "wholeMaxLoadHours2025": 5508,
                "btmDpvCap2025WanKw": 4450.0,
                "captivePowerCap2025WanKw": 1420.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 165.0,
                "stock2025AidcInTertiaryYiKwh": 135.0,
                "stock2025AidcInSecondaryYiKwh": 30.0,
                "stock2025EvTotalYiKwh": 158.0,
                "stock2025EvInTertiaryYiKwh": 112.0,
                "stock2025EvInResidentialYiKwh": 46.0,
                "stock2025GreenH2YiKwh": 1.5,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 2.85, "tradEndogenousCagr31_35Pct": 1.80,
                    "aidc2030YiKwh": 350.0, "aidc2035YiKwh": 510.0,
                    "ev2030YiKwh": 340.0, "ev2035YiKwh": 545.0,
                    "elecSubAdd2030YiKwh": 380.0, "elecSubAdd2035YiKwh": 740.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 8.0, "greenH2Add2035YiKwh": 65.0,
                    "btmDpvCap2030WanKw": 7600.0, "btmDpvCap2035WanKw": 10500.0,
                    "captiveCap2030WanKw": 1320.0, "captiveCap2035WanKw": 1200.0,
                },
                "baseline": {
                    "label": "长三角先进制造与东数西算长三角枢纽基准情景",
                    "tradEndogenousCagr26_30Pct": 3.45, "tradEndogenousCagr31_35Pct": 2.20,
                    "aidc2030YiKwh": 460.0, "aidc2035YiKwh": 700.0,
                    "ev2030YiKwh": 415.0, "ev2035YiKwh": 690.0,
                    "elecSubAdd2030YiKwh": 495.0, "elecSubAdd2035YiKwh": 980.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 18.0, "greenH2Add2035YiKwh": 130.0,
                    "btmDpvCap2030WanKw": 8600.0, "btmDpvCap2035WanKw": 12200.0,
                    "captiveCap2030WanKw": 1290.0, "captiveCap2035WanKw": 1160.0,
                },
                "high_elec_ai": {
                    "label": "高算力集群与沿海深远海风制氢高情景",
                    "tradEndogenousCagr26_30Pct": 3.92, "tradEndogenousCagr31_35Pct": 2.55,
                    "aidc2030YiKwh": 610.0, "aidc2035YiKwh": 960.0,
                    "ev2030YiKwh": 495.0, "ev2035YiKwh": 850.0,
                    "elecSubAdd2030YiKwh": 620.0, "elecSubAdd2035YiKwh": 1230.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 32.0, "greenH2Add2035YiKwh": 220.0,
                    "btmDpvCap2030WanKw": 9600.0, "btmDpvCap2035WanKw": 13800.0,
                    "captiveCap2030WanKw": 1260.0, "captiveCap2035WanKw": 1120.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "江苏省“十四五”收官实绩（8,895.4亿kWh）与“十五五”受端保供规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 8895.4, "2030": 11480.0, "2035": 13450.0},
                "pointsWholePeakWanKw": {"2025": 16150.0, "2030": 20800.0, "2035": 24400.0},
                "pointsDispatchPeakWanKw": {"2025": 14700.0, "2030": 19150.0, "2035": 22550.0},
                "note": "江苏屋顶分布式光伏突破4,400万千瓦，晴日午间统调网供负荷大幅下凹，但盛夏20:30晚峰统调负荷与全社会口径差距主要由工业自备电厂构成。",
            },
        },
        {
            "id": "ZJ", "name": "浙江", "planLedgerId": "CN-PROV-ZJ", "stationId": "hangzhou",
            "table1Key": "浙江", "table1SummerElastPctPerC": 5.8, "table1WinterElastPctPerC": 2.1,
            "base2025": {
                "totalDemandYiKwh": 7266.5,
                "primaryYiKwh": 40.6,
                "secondaryTotalYiKwh": 4831.8,
                "tertiaryTotalYiKwh": 1373.0,
                "residentialTotalYiKwh": 1021.1,
                "wholeSocietyPeakLoad2025WanKw": 13550.0,
                "dispatchPeakLoad2025WanKw": 12350.0,
                "wholeMaxLoadHours2025": 5363,
                "btmDpvCap2025WanKw": 3850.0,
                "captivePowerCap2025WanKw": 1120.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 145.0,
                "stock2025AidcInTertiaryYiKwh": 125.0,
                "stock2025AidcInSecondaryYiKwh": 20.0,
                "stock2025EvTotalYiKwh": 148.0,
                "stock2025EvInTertiaryYiKwh": 104.0,
                "stock2025EvInResidentialYiKwh": 44.0,
                "stock2025GreenH2YiKwh": 0.8,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 3.05, "tradEndogenousCagr31_35Pct": 1.95,
                    "aidc2030YiKwh": 310.0, "aidc2035YiKwh": 455.0,
                    "ev2030YiKwh": 315.0, "ev2035YiKwh": 505.0,
                    "elecSubAdd2030YiKwh": 295.0, "elecSubAdd2035YiKwh": 580.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 5.0, "greenH2Add2035YiKwh": 42.0,
                    "btmDpvCap2030WanKw": 6600.0, "btmDpvCap2035WanKw": 9200.0,
                    "captiveCap2030WanKw": 1050.0, "captiveCap2035WanKw": 960.0,
                },
                "baseline": {
                    "label": "数字经济与核海风外来电高比例受端基准情景",
                    "tradEndogenousCagr26_30Pct": 3.68, "tradEndogenousCagr31_35Pct": 2.38,
                    "aidc2030YiKwh": 405.0, "aidc2035YiKwh": 620.0,
                    "ev2030YiKwh": 385.0, "ev2035YiKwh": 635.0,
                    "elecSubAdd2030YiKwh": 385.0, "elecSubAdd2035YiKwh": 770.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 12.0, "greenH2Add2035YiKwh": 85.0,
                    "btmDpvCap2030WanKw": 7500.0, "btmDpvCap2035WanKw": 10600.0,
                    "captiveCap2030WanKw": 1020.0, "captiveCap2035WanKw": 920.0,
                },
                "high_elec_ai": {
                    "label": "高算力电商云集群与高电气化情景",
                    "tradEndogenousCagr26_30Pct": 4.18, "tradEndogenousCagr31_35Pct": 2.75,
                    "aidc2030YiKwh": 535.0, "aidc2035YiKwh": 845.0,
                    "ev2030YiKwh": 460.0, "ev2035YiKwh": 780.0,
                    "elecSubAdd2030YiKwh": 485.0, "elecSubAdd2035YiKwh": 965.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 22.0, "greenH2Add2035YiKwh": 145.0,
                    "btmDpvCap2030WanKw": 8400.0, "btmDpvCap2035WanKw": 12000.0,
                    "captiveCap2030WanKw": 990.0, "captiveCap2035WanKw": 890.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "浙江省能源发展“十四五”收官（7,266.5亿kWh）与“十五五”规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 7266.5, "2030": 9550.0, "2035": 11320.0},
                "pointsWholePeakWanKw": {"2025": 13550.0, "2030": 17850.0, "2035": 21150.0},
                "pointsDispatchPeakWanKw": {"2025": 12350.0, "2030": 16450.0, "2035": 19550.0},
                "note": "浙江最大负荷利用小时约5,360小时，峰谷差大、夏冬温敏弹性高，晚峰统调平衡高度依赖外来特高压直流、紧水滩/宁海等抽蓄及气电顶峰。",
            },
        },
        {
            "id": "SD", "name": "山东", "planLedgerId": "CN-PROV-SD", "stationId": "jinan",
            "table1Key": "山东", "table1SummerElastPctPerC": 4.7, "table1WinterElastPctPerC": 1.4,
            "base2025": {
                "totalDemandYiKwh": 8670.7,
                "primaryYiKwh": 145.4,
                "secondaryTotalYiKwh": 6307.1,
                "tertiaryTotalYiKwh": 1224.6,
                "residentialTotalYiKwh": 993.6,
                "wholeSocietyPeakLoad2025WanKw": 14650.0,
                "dispatchPeakLoad2025WanKw": 11900.0,
                "wholeMaxLoadHours2025": 5919,
                "btmDpvCap2025WanKw": 5450.0,
                "captivePowerCap2025WanKw": 3180.0,
                "captivePeakOffsetFactor": 0.80,
                "stock2025AidcYiKwh": 98.0,
                "stock2025AidcInTertiaryYiKwh": 82.0,
                "stock2025AidcInSecondaryYiKwh": 16.0,
                "stock2025EvTotalYiKwh": 118.0,
                "stock2025EvInTertiaryYiKwh": 84.0,
                "stock2025EvInResidentialYiKwh": 34.0,
                "stock2025GreenH2YiKwh": 3.5,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景（高耗能产能置换集约化）",
                    "tradEndogenousCagr26_30Pct": 2.45, "tradEndogenousCagr31_35Pct": 1.55,
                    "aidc2030YiKwh": 215.0, "aidc2035YiKwh": 325.0,
                    "ev2030YiKwh": 265.0, "ev2035YiKwh": 440.0,
                    "elecSubAdd2030YiKwh": 360.0, "elecSubAdd2035YiKwh": 710.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 16.0, "greenH2Add2035YiKwh": 115.0,
                    "btmDpvCap2030WanKw": 8600.0, "btmDpvCap2035WanKw": 11600.0,
                    "captiveCap2030WanKw": 2880.0, "captiveCap2035WanKw": 2550.0,
                },
                "baseline": {
                    "label": "胶东核海风+重化工绿色化改造基准情景",
                    "tradEndogenousCagr26_30Pct": 2.98, "tradEndogenousCagr31_35Pct": 1.92,
                    "aidc2030YiKwh": 280.0, "aidc2035YiKwh": 440.0,
                    "ev2030YiKwh": 325.0, "ev2035YiKwh": 555.0,
                    "elecSubAdd2030YiKwh": 470.0, "elecSubAdd2035YiKwh": 940.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 35.0, "greenH2Add2035YiKwh": 230.0,
                    "btmDpvCap2030WanKw": 9600.0, "btmDpvCap2035WanKw": 13200.0,
                    "captiveCap2030WanKw": 2800.0, "captiveCap2035WanKw": 2450.0,
                },
                "high_elec_ai": {
                    "label": "工业高温热泵替代与渤海海风绿氢化工高情景",
                    "tradEndogenousCagr26_30Pct": 3.45, "tradEndogenousCagr31_35Pct": 2.28,
                    "aidc2030YiKwh": 370.0, "aidc2035YiKwh": 590.0,
                    "ev2030YiKwh": 395.0, "ev2035YiKwh": 685.0,
                    "elecSubAdd2030YiKwh": 595.0, "elecSubAdd2035YiKwh": 1190.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 65.0, "greenH2Add2035YiKwh": 380.0,
                    "btmDpvCap2030WanKw": 10800.0, "btmDpvCap2035WanKw": 14800.0,
                    "captiveCap2030WanKw": 2720.0, "captiveCap2035WanKw": 2350.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "山东省能源发展“十四五”收官（8,670.7亿kWh）与“十五五”规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 8670.7, "2030": 10780.0, "2035": 12450.0},
                "pointsWholePeakWanKw": {"2025": 14650.0, "2030": 18250.0, "2035": 21100.0},
                "pointsDispatchPeakWanKw": {"2025": 11900.0, "2030": 15250.0, "2035": 17950.0},
                "note": "山东兼具全国第1级分布式光伏与超3,000万千瓦企业自备电厂，全社会最大负荷（约1.47亿千瓦）较统调直调最高负荷高出逾2,700万千瓦，是双口径辨析最典型的省份。",
            },
        },
        {
            "id": "SC", "name": "四川", "planLedgerId": "CN-PROV-SC", "stationId": "basin_jinsha",
            "table1Key": "四川", "table1SummerElastPctPerC": 5.6, "table1WinterElastPctPerC": 2.3,
            "base2025": {
                "totalDemandYiKwh": 4117.3,
                "primaryYiKwh": 43.0,
                "secondaryTotalYiKwh": 2488.7,
                "tertiaryTotalYiKwh": 839.9,
                "residentialTotalYiKwh": 745.7,
                "wholeSocietyPeakLoad2025WanKw": 7380.0,
                "dispatchPeakLoad2025WanKw": 6950.0,
                "wholeMaxLoadHours2025": 5579,
                "btmDpvCap2025WanKw": 720.0,
                "captivePowerCap2025WanKw": 420.0,
                "captivePeakOffsetFactor": 0.78,
                "stock2025AidcYiKwh": 76.0,
                "stock2025AidcInTertiaryYiKwh": 66.0,
                "stock2025AidcInSecondaryYiKwh": 10.0,
                "stock2025EvTotalYiKwh": 78.0,
                "stock2025EvInTertiaryYiKwh": 56.0,
                "stock2025EvInResidentialYiKwh": 22.0,
                "stock2025GreenH2YiKwh": 2.0,
            },
            "scenarios": {
                "conservative": {
                    "label": "保守集约情景",
                    "tradEndogenousCagr26_30Pct": 3.55, "tradEndogenousCagr31_35Pct": 2.25,
                    "aidc2030YiKwh": 172.0, "aidc2035YiKwh": 265.0,
                    "ev2030YiKwh": 175.0, "ev2035YiKwh": 295.0,
                    "elecSubAdd2030YiKwh": 185.0, "elecSubAdd2035YiKwh": 365.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 12.0, "greenH2Add2035YiKwh": 85.0,
                    "btmDpvCap2030WanKw": 1450.0, "btmDpvCap2035WanKw": 2250.0,
                    "captiveCap2030WanKw": 400.0, "captiveCap2035WanKw": 370.0,
                },
                "baseline": {
                    "label": "成渝双城先进制造+天府算力枢纽+水风光氢储基准情景",
                    "tradEndogenousCagr26_30Pct": 4.28, "tradEndogenousCagr31_35Pct": 2.72,
                    "aidc2030YiKwh": 225.0, "aidc2035YiKwh": 355.0,
                    "ev2030YiKwh": 215.0, "ev2035YiKwh": 365.0,
                    "elecSubAdd2030YiKwh": 245.0, "elecSubAdd2035YiKwh": 490.0,
                    "greenH2OnDefault": False, "greenH2Add2030YiKwh": 25.0, "greenH2Add2035YiKwh": 165.0,
                    "btmDpvCap2030WanKw": 1750.0, "btmDpvCap2035WanKw": 2680.0,
                    "captiveCap2030WanKw": 395.0, "captiveCap2035WanKw": 360.0,
                },
                "high_elec_ai": {
                    "label": "高算力与川西水风光绿氢高情景",
                    "tradEndogenousCagr26_30Pct": 4.82, "tradEndogenousCagr31_35Pct": 3.12,
                    "aidc2030YiKwh": 295.0, "aidc2035YiKwh": 475.0,
                    "ev2030YiKwh": 260.0, "ev2035YiKwh": 445.0,
                    "elecSubAdd2030YiKwh": 310.0, "elecSubAdd2035YiKwh": 620.0,
                    "greenH2OnDefault": True, "greenH2Add2030YiKwh": 45.0, "greenH2Add2035YiKwh": 260.0,
                    "btmDpvCap2030WanKw": 2050.0, "btmDpvCap2035WanKw": 3150.0,
                    "captiveCap2030WanKw": 385.0, "captiveCap2035WanKw": 350.0,
                },
            },
            "officialPlanOverlay": {
                "planSourceTitle": "四川省电源电网发展“十四五”收官（4,117.3亿kWh）与“十五五”规划台账参考线",
                "planRoute": "#policy/cn-plans",
                "compareRoute": "#views/compare",
                "pointsDemandYiKwh": {"2025": 4117.3, "2030": 5620.0, "2035": 6820.0},
                "pointsWholePeakWanKw": {"2025": 7380.0, "2030": 10150.0, "2035": 12350.0},
                "pointsDispatchPeakWanKw": {"2025": 6950.0, "2030": 9620.0, "2035": 11720.0},
                "note": "成都平原盛夏空调负荷弹性高达5.6%/℃（2022与2024夏峰连创新高），“十五五”通过川渝特高压交流、气电与负荷中心煤电补强丰枯急转保供韧性。",
            },
        },
    ]

    # Attach Table 1 verified metadata & Domestic Plan provenance URL to each mid-long region
    regions_mid_long = []
    for ml in MIDLONG_SPECS:
        ledger = plan_by_id.get(ml["planLedgerId"], {})
        t1_meta = table1_by_region.get(ml["table1Key"], {})
        regions_mid_long.append({
            **ml,
            "table1Provenance": t1_meta,
            "planLedgerMeta": {
                "ledgerId": ml["planLedgerId"],
                "title": ledger.get("title", ""),
                "issuingBody": ledger.get("issuingBody", ""),
                "directDocUrl": ledger.get("directDocUrl", ""),
                "actual2025Completion": ledger.get("actual2025Completion", ""),
            },
        })

    # Mandatory 4-Category Emerging-Load vs Base-Year De-duplication Matrix (`docs/phase2-blueprint.md` §3(六).2 line 157)
    dedup_matrix = [
        {
            "categoryNo": "①",
            "driverKey": "aidc",
            "driverName": "智算与数据中心（AIDC + 通用 IDC）",
            "baseYear2025NationalStock": "全国全口径约 1,700 亿千瓦时（其中统计局 I6450 互联网数据服务业约 1,450 亿千瓦时，二产高技术制造及通信企业自建算力机房约 250 亿千瓦时）",
            "embeddedStatisticalSector": "第三产业 → 信息传输、软件和信息技术服务业（互联网和相关服务 I64）+ 部分第二产业高技术制造业（计算机通信电子设备制造 C39）",
            "doubleCountingTrap": "若直接对 2025 年第三产业全口径（19,942 亿千瓦时）按含算力高增速（如 7%—8%）外推，再额外把 2026—2035 年新建智算中心机架耗电整体加总，会导致 1,700 亿千瓦时基期存量及其自然延伸部分被双重计入（2030 年虚增约 2,200—2,600 亿千瓦时）。",
            "dedupAlgorithmRule": "【先剥离存量、再独立叠加全口径算力轨迹】第一步从 2025 年第三产业与高技术制造基期中显式扣减存量算力耗电 E_DC,2025；第二步对剥离后的传统现代服务业仅按常规内生增速外推；第三步按机架规模、AI 训推上架率与 PUE 演进独立计入 2026—2035 全口径算力用电 E_DC,t。",
            "peakLoadConversionRule": "大型训练集群年利用小时 7,400—7,900h（近矩形基荷，晚峰同时率 ~0.95）；在线推理集群日内随晚间用网高峰波动（年利用小时 ~6,400—6,800h，晚峰同时率 ~0.90），综合按 7,100h 与 0.92 同时率折算全社会最大负荷增量。",
        },
        {
            "categoryNo": "②",
            "driverKey": "ev",
            "driverName": "电动汽车充换电（公共快充/重卡换电 + 居民社区私桩）",
            "baseYear2025NationalStock": "全国全口径约 1,680 亿千瓦时（其中能源局/中电联第三产业“充换电服务业”口径约 1,207 亿千瓦时，城乡居民生活表计下的私人慢充桩约 473 亿千瓦时）",
            "embeddedStatisticalSector": "第三产业（充换电服务业，归入商务及公共服务门类）+ 城乡居民生活用电（住宅小区车位报装私桩）",
            "doubleCountingTrap": "在采用保有量×单车年耗电量自下而上测算全口径电动汽车用电时，最易遗漏剥离已混入 2025 年第三产业的 1,207 亿千瓦时公共充电基数和居民生活的 473 亿千瓦时私桩基数，造成交通电动化增量与三产/居民趋势项两头重算。",
            "dedupAlgorithmRule": "【双部门同步剥离基数 + 保有量全口径独立建轨】从 2025 年第三产业基期显式剥离公共充换电存量 E_EV_pub,2025，从城乡居民生活基期显式剥离社区私桩存量 E_EV_res,2025；剥离后的传统商贸服务与居民家电采暖独立外推，再叠加 2026—2035 全口径新能源汽车充换电总量 E_EV,t。",
            "peakLoadConversionRule": "支持切换“无序自然充电”与“分时电价/V2G有序充电”：无序充电 19:00—21:30 晚峰高度扎堆（等效最高负荷利用小时仅 ~2,400h）；分时电价引导 70% 私桩移至零点后深谷后，晚峰等效同时率下降逾一半（等效利用小时提升至 ~4,600h）。",
        },
        {
            "categoryNo": "③",
            "driverKey": "elec_sub",
            "driverName": "工业热泵/电锅炉与建筑、港口岸电等专项电能替代",
            "baseYear2025NationalStock": "2025 年及以前历年累计完成的工商业电窑炉、电锅炉、热泵替代电量已全部固化在第二产业各制造部门与建筑/居民基期实绩中",
            "embeddedStatisticalSector": "第二产业（钢铁电炉短流程、化工建材工业热泵/电蒸汽锅炉、轻工烘干）+ 第三产业及居民建筑清洁电采暖",
            "doubleCountingTrap": "规划实践中常见错误是一边在部门法/弹性系数法里假定工业用电单耗因电气化升级而上升，一边又把发改/电网统计的“十五五每年新增 1,000+ 亿千瓦时电能替代专项工程量”直接加到总盘上，形成典型的单耗外推与专项工程重算。",
            "dedupAlgorithmRule": "【“不含新增替代的基准自然单耗趋势”与“专项替代独立增量”严格互斥】传统二产/三产部门仅按技术节能后的自然基准单耗外推（严禁在基准单耗中预埋新增替代弹性），2026—2035 年新增高温工业热泵、电锅炉与建筑热泵电量 ΔE_Sub,t 作为互斥纯增量单列相加（基期 ΔE_Sub,2025 ≡ 0）。",
            "peakLoadConversionRule": "工业连续工艺电窑炉/高温热泵负荷率较高，建筑采暖电锅炉冬季寒潮并发度高，综合按年等效最大负荷利用小时 ~4,800h 及晚峰同时率 0.78 折算最高负荷。",
        },
        {
            "categoryNo": "④",
            "driverKey": "green_h2",
            "driverName": "绿氢制取（可再生能源电解水制氢及绿氨/绿醇合成）",
            "baseYear2025NationalStock": "2025 年全国并网商业化绿氢电解槽耗电存量较小（约 65 亿千瓦时，主要集中在内蒙古、吉林、新疆、宁夏等三北风光制氢示范工程，东部受端省份近乎为零）",
            "embeddedStatisticalSector": "第二产业 → 化学原料和化学制品制造业（C26，网下绿电直连/离网制氢部分尚未纳入常规统调售电口径）",
            "doubleCountingTrap": "一方面容易把大量处于备案意向但缺乏消纳承接与管道经济性的规划制氢产能过早计入“十五五”前期刚性基线；另一方面容易把具备高度调节弹性的电解槽误按刚性化工基荷（同时率 0.9+）折算进晚峰统调最高负荷。",
            "dedupAlgorithmRule": "【默认设为 2030—2035 年远期可选情景开关】2025 基期先剥离已投运示范存量；在保守与官方基准情景中默认关闭远期大规模绿氢开关（仅保留已核准示范自然延续），开启开关（或切换高情景）后仅在 2030—2035 年按绿氢成本平价节奏独立叠加增量 ΔE_H2,t。",
            "peakLoadConversionRule": "电解水制氢天然跟随午间光伏/大风富余时段运行并在晚峰电力紧张时主动压降（柔性可中断负荷），迎峰晚峰最高负荷折算按高等效利用小时（对应晚峰有效同时率仅 0.12—0.18）计入，严禁按 1:1 刚性峰值叠加。",
        },
    ]

    payload = {
        "schemaVersion": 1,
        "moduleId": "batch6-dual-scale-forecast-workbench",
        "updatedAt": cst_now.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "title": "双尺度（短期12个月滚动与迎峰平衡 + “十五五”至2035中长期多情景）电力需求与最高负荷预测基准库",
        "weatherBackfillMeta": {
            "span": "1991-01 至 2026-12（36 个年度块 / 183,778 条站点日度 ERA5 再分析记录 / 6,048 行站点月度序列）",
            "climatologyStandard": "1991—2020 WMO 标准 30 年常年值基线",
            "stationCount": 14,
            "loadCenterCount": 10,
            "hydroBasinCount": 4,
            "chunkScript": "scripts/backfill_era5_35y.py",
            "manualWorkflow": ".github/workflows/era5-35y-backfill.yml",
            "dailySyncPreservationNote": "每日 weather-sync.yml 保持 15 分钟内轻量增量同步（默认 --start-year 2017），sync_weather.py 自动合并保留 1991—2016 已回补历史月度记录并以 1991—2020 常年值计算距平。",
            "statisticalRationale": "35—36 年样本对于二十年一遇（p=0.05）重现期的期望超越次数仅 1.75—1.80 次，直接取经验分位数极易受单个极端年跳变干扰；本库统一采用基于 L-矩（概率加权矩 PWM）的广义极值分布（GEV）与 5 日去聚簇超阈值广义帕累托分布（POT-GPD）拟合 5 年、10 年、20 年一遇高温/寒潮度日与流域枯水降水亏缺率，并经 600 次自助法（Bootstrap）给出 95% 置信区间。",
        },
        "haikouTemperatureBridge": hk_bridge,
        "guangzhouTemperatureBridge": gz_bridge,
        "extremeFits14Stations": station_fits,
        "regionsShortTerm": regions_short_term,
        "regionsMidLong": regions_mid_long,
        "emergingLoadDedupMatrix": dedup_matrix,
        "loadBalanceBoundaryStatement": "本工具基于所选合成曲线、公开负荷样本或本地输入与典型参数开展规划前端调节资源粗略成本量级对比，非机组组合生产模拟，非工程投资决策依据（未计入全生命周期财务折旧、电网工程替代投资价值与地方政策补贴差异），不含电网断面潮流约束。",
        "linkedForecastComparisonsCount": len(fc_split.get("midLongTerm2030_2060", [])),
    }

    from annual_basis import align_forecast
    align_forecast(payload)
    from build_monthly_study import refresh_five
    ed_json = json.loads((ROOT/"assets/public-data/electricity-demand.json").read_text(encoding="utf8"))
    era_monthly = load_era5_monthly()
    refresh_five(payload, ed_json, era_monthly)
    from build_national_study import refresh_national
    refresh_national(payload, ed_json, era_monthly)
    # 实绩滚动版按各地区实际可用月份起算。旧起报日的单独档案不随补录改变。
    for region in payload["regionsShortTerm"]:
        region["forecastBasis"]["startYm"] = shift_ym(region["latestObservedYm"], 1)
        region["forecastBasis"]["estimateGrowth2026Pct"] = max(2.0, min(9.0, region["defaultTrailingGrowthPct"]))
    OUT_JSON.write_bytes(json.dumps(payload, ensure_ascii=False, indent=2).encode("utf-8"))
    size_kb = OUT_JSON.stat().st_size / 1024.0
    print(
        f"Built {OUT_JSON} ({size_kb:.1f} KB): "
        f"14-station 36-year GEV+POT fits, {len(regions_short_term)} short-term rolling backtest regions "
        f"(Haikou patched {hk_bridge['patchedMonthsCount']} months), {len(regions_mid_long)} mid/long-term regions, "
        f"and {len(dedup_matrix)} emerging-load de-duplication matrix categories."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
