#!/usr/bin/env python3
"""Batch 0c: Full-Text Prose Number Reconciliation Engine (Shadow & Enforce Modes).

Implements Section 4.2 of `docs/phase2-blueprint.md`:
1. Rule 1 — Exemption Whitelist:
   Calendar/fiscal years & year spans (1970–2065), months/dates/quarters, ordinals/list numbers,
   structural counts (7x7, 49篇, 35国, 31省, 27国, 10国, 16部门, 18电网, 8760h, 4h/2h, 15分钟),
   official policy document codes (〔2024〕1128号, 136号文, FERC 2222, Order 1920, PDP8),
   and standard hydrological/reliability/degree-day constants (90%/95%保证率, 24℃/26℃/18℃, 1℃, 5500大卡).
2. Rule 2 — Range Auto-Splitting:
   Interval expressions (e.g., '36%—38%', '4—6 GW', '2.80%—6.47%') are split into lower and upper
   bounds and verified independently (or matched against authoritative parameter/forecast bands).
3. Rule 3 — Power-Industry Standard Unit Conversion Table:
   Bidirectional equivalence across:
   - Energy: 万亿千瓦时(万亿度) <-> TWh(太瓦时) <-> 亿千瓦时(亿度) <-> GWh(吉瓦时)
   - Capacity/Load: 亿千瓦 <-> GW(吉瓦) <-> 万千瓦 <-> MW(兆瓦)
   - Tariff: 元/千瓦时(元/度) <-> 元/兆瓦时(元/MWh)
4. Rule 4 — 0.5 Last-Digit Rounding Tolerance:
   For a prose number formatted with `d` decimal places, matches truth values within `±(0.5 * 10^-d)`
   (plus half-significant-unit tolerance ONLY when explicitly preceded by approximate markers 约/超/逾/近
   on round numbers >= 100).

Shadow Mode Rollout & Circuit Breaker:
- Default `--mode shadow` (2-week observation window: 2026-12-10 to 2026-12-24):
  General pool misses are advisory; configured claim mismatches fail in both modes.
  Writes `prose-number-audit-latest.{json,md}` to `--output-dir` or data/review/reconciliation.
- `--mode enforce` also returns failure for general misses. A batch flag rate above 50%
  triggers a warning; this script never moves cards or changes approval state.
- Pool hit rates do not measure semantic accuracy or authorize a change of mode.
"""
from __future__ import annotations

from demand_comparison import comparison
from annual_claims import check_annual_claims
from trend_evidence import check_evidence

import argparse
import datetime as dt
import json
import math
import re
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
AUDIT_DIR = ROOT / "data" / "review" / "reconciliation"

SHADOW_START_DATE = "2026-12-10"
SHADOW_END_DATE = "2026-12-24"
HARD_GATE_FP_THRESHOLD_PCT = 5.0
CIRCUIT_BREAKER_BATCH_REJECT_PCT = 50.0

# Canonical base units for cross-unit equivalence:
#   energy -> TWh
#   power  -> GW
#   price  -> CNY_per_MWh
UNIT_TO_CANONICAL: list[tuple[re.Pattern[str], str, float]] = [
    (re.compile(r"^(?:万亿千瓦时|万亿度)"), "energy_twh", 1000.0),
    (re.compile(r"^(?:太瓦时|TWh)\b", re.I), "energy_twh", 1.0),
    (re.compile(r"^(?:亿千瓦时|亿度)"), "energy_twh", 0.1),
    (re.compile(r"^(?:吉瓦时|GWh)\b", re.I), "energy_twh", 0.001),
    (re.compile(r"^(?:亿千瓦)"), "power_gw", 100.0),
    (re.compile(r"^(?:吉瓦|GW)\b", re.I), "power_gw", 1.0),
    (re.compile(r"^(?:万千瓦)"), "power_gw", 0.01),
    (re.compile(r"^(?:兆瓦|MW)\b", re.I), "power_gw", 0.001),
    (re.compile(r"^(?:元/千瓦时|元/度|元/kWh)\b", re.I), "price_mwh", 1000.0),
    (re.compile(r"^(?:元/兆瓦时|元/MWh)\b", re.I), "price_mwh", 1.0),
]

# Pre-clean patterns that are unambiguously non-metric identifiers (Rule 1 Whitelist)
PRE_MASK_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("policy_doc_code", re.compile(r"〔\d{4}〕\d+号")),
    ("policy_short_code", re.compile(r"(?<!\d)\d{2,4}\s*号(?:文|令|公告|通知|意见|方案)?")),
    ("intl_order_code", re.compile(r"(?:Order|FERC|PDP|RUPTL|GX|COP|tier|Tier|Scope)\s*[-#]?\s*\d{1,4}[A-Za-z]*", re.I)),
    ("year_range", re.compile(r"\b(?:19[7-9]\d|20[0-6]\d)\s*[—–\-~至到/]\s*(?:19[7-9]\d|20[0-6]\d)\s*(?:年|财年)?")),
    ("single_year", re.compile(r"\b(?:19[7-9]\d|20[0-6]\d)\s*(?:年|财年|年代|年底|年初|年中|年末|前|后|版|度)")),
    ("month_span", re.compile(r"\b(?:1[0-2]|[1-9])\s*[—–\-~至]\s*(?:1[0-2]|[1-9])\s*月")),
    ("date_month_day", re.compile(r"\b(?:1[0-2]|[1-9])\s*月(?:\s*(?:[12]\d|3[01]|[1-9])\s*日)?")),
    ("quarter_code", re.compile(r"\bQ[1-4]\b|(?:第)?[一二三四1-4]季度")),
    ("matrix_or_ratio_code", re.compile(r"\b7\s*[×xX]\s*7\b|\b1\s*\+\s*N\b|\bN\s*-\s*1\b|\b24\s*[×xX]\s*7\b")),
    ("ordinal_item", re.compile(r"第\s*\d{1,3}\s*(?:次|批|梯队|阶段|产业|版|条|款|项|位|名|大|轮|代|层)")),
    ("paren_ordinal", re.compile(r"[（(]\s*\d{1,2}\s*[)）]")),
    ("standard_duration", re.compile(r"(?<!\d)(?:8760|8784|24|48|72|168)\s*(?:小时|h(?![a-z]))", re.I)),
    ("storage_or_granularity_duration", re.compile(r"(?<!\d)(?:1|2|4|6|8|5|15|30|60)\s*(?:小时|h(?![a-z])|分钟|min)", re.I)),
    ("degree_day_baseline", re.compile(r"(?:CDD|HDD)\s*(?:18|22|24|26)\b|(?:18|24|26|1)\s*(?:℃|°C)", re.I)),
    ("coal_calorific_std", re.compile(r"\b(?:5500|5000|4500|7000)\s*(?:大卡|kcal)", re.I)),
    ("hydro_reliability_std", re.compile(r"\bP(?:50|75|90|95)\b|(?:50|75|90|95)%\s*(?:保证率|分位|置信)")),
    ("structural_entity_count", re.compile(
        r"\b(?:49\s*篇|35\s*(?:个|国)|31\s*(?:个|省)|27\s*国|10\s*(?:国|省)|6\s*(?:国|套|大)|"
        r"5\s*省|18\s*个|16\s*(?:个|部门)|20\s*年|10\s*年|5\s*年|15\s*年|30\s*年|35\s*年|"
        r"100%|零碳|双碳|V1G|V2G|V2H|800V|500kV|220kV|110kV|10kV|±800kV|±500kV)\b", re.I
    )),
]

# Regex capturing single numbers or ranges: e.g. "55,826" or "36%—38%" or "4—6 GW"
RANGE_OR_NUM_RE = re.compile(
    r"(?P<prefix>[约超逾近达占增减降±+\-−]?)"
    r"(?P<n1>\d{1,3}(?:,\d{3})+|\d+)(?P<d1>\.\d+)?"
    r"(?P<u1>%|个百分点)?"
    r"(?:\s*(?P<sep>[—–~～至到\-])\s*"
    r"(?P<n2>\d{1,3}(?:,\d{3})+|\d+)(?P<d2>\.\d+)?"
    r"(?P<u2>%|个百分点)?)?"
)


def _collect_floats_recursive(obj: Any, pool: set[float], max_depth: int = 7) -> None:
    if max_depth <= 0 or obj is None:
        return
    if isinstance(obj, bool):
        return
    if isinstance(obj, (int, float)):
        v = float(obj)
        if math.isfinite(v):
            pool.add(v)
            pool.add(abs(v))
        return
    if isinstance(obj, str):
        for m in re.finditer(r"(?<!\d)(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?!\d)", obj):
            raw = (m.group(1) + (m.group(2) or "")).replace(",", "")
            try:
                v = float(raw)
                if math.isfinite(v):
                    pool.add(v)
            except ValueError:
                pass
        return
    if isinstance(obj, list):
        for item in obj[:400]:
            _collect_floats_recursive(item, pool, max_depth - 1)
        return
    if isinstance(obj, dict):
        for k, val in obj.items():
            if k in {"sections", "reasoningContent", "draftHistory"}:
                continue
            _collect_floats_recursive(val, pool, max_depth - 1)


TARGET_ECONOMY_SCOPE: dict[str, set[str]] = {
    "WRL": {"WRL", "G20", "OECD", "CHN", "USA", "EU", "IND", "JPN", "ASEAN"},
    "CHN": {"CHN", "WRL"},
    "USA": {"USA", "WRL", "CAN"},
    "EU": {"EU", "WRL", "DEU", "FRA", "GBR", "ESP", "ITA", "NLD", "BEL", "SWE", "POL", "NOR"},
    "JPN": {"JPN", "WRL", "KOR"},
    "IND": {"IND", "WRL"},
    "ASEAN": {"ASEAN", "WRL", "IDN", "THA", "MYS", "VNM", "SGP", "PHL"},
}


def build_target_scoped_pools() -> dict[str, tuple[dict[str, set[float]], list[tuple[float, float]], set[float]]]:
    """Builds target-scoped authoritative truth pools so unrelated countries do not dilute percentage checks."""
    we = json.loads((ROOT / "assets" / "public-data" / "world-energy.json").read_text("utf-8"))
    ed = json.loads((ROOT / "assets" / "public-data" / "electricity-demand.json").read_text("utf-8"))
    vp = json.loads((ROOT / "data" / "literature" / "verified-parameters.json").read_text("utf-8"))
    dt_obj = json.loads((ROOT / "data" / "trends" / "domain-trends.json").read_text("utf-8"))

    # Shared parameter & benchmark baseline (small, curated, non-noisy)
    shared_raw: set[float] = set()
    shared_intervals: list[tuple[float, float]] = []
    _collect_floats_recursive(vp, shared_raw)
    for entry in vp.get("entries", []):
        rng = entry.get("valueRange")
        if isinstance(rng, list) and len(rng) == 2 and all(isinstance(x, (int, float)) for x in rng):
            lo, hi = float(rng[0]), float(rng[1])
            if lo <= hi:
                shared_intervals.append((lo, hi))

    sys.path.insert(0, str(ROOT / "scripts"))
    import synthesize_domain_trends as sdt
    src = sdt.load_sources()
    we_by_id = {x["id"]: x for x in src["we"]["economies"]}
    asean6 = sdt.compute_asean6_primary(we_by_id, src["we"]["years"])
    fc_bench = sdt.build_forecast_benchmarks(src)
    plan_bench = sdt.build_planning_benchmarks_for_chart()
    mtx_bench = dt_obj.get("matrixBenchmarks", {})

    we_years = we.get("years", [])
    we_idx = {y: i for i, y in enumerate(we_years)}
    ed_years = ed.get("global", {}).get("years", [])
    ed_idx = {y: i for i, y in enumerate(ed_years)}

    out: dict[str, tuple[dict[str, set[float]], list[tuple[float, float]], set[float]]] = {}
    for tid, allowed_econs in TARGET_ECONOMY_SCOPE.items():
        raw = set(shared_raw)
        intervals = list(shared_intervals)
        canon: dict[str, set[float]] = {"energy_twh": set(), "power_gw": set(), "price_mwh": set()}

        # Target-specific planning, forecast & matrix benchmarks
        _collect_floats_recursive((plan_bench.get("objects") or {}).get(tid), raw)
        fobj = (fc_bench.get("objects") or {}).get(tid) or {}
        _collect_floats_recursive(fobj, raw)
        for lo, hi in zip(fobj.get("fanBands", {}).get("low", []), fobj.get("fanBands", {}).get("high", [])):
            if lo <= hi:
                intervals.append((float(lo), float(hi)))
                canon["energy_twh"].update([float(lo), float(hi)])
        for mkey in ("industryMatrix", "businessMatrix"):
            for r in (mtx_bench.get(mkey, {}).get("rows") or []):
                if r.get("id") in {tid, "WRL"}:
                    _collect_floats_recursive(r, raw)

        # Target-scoped economies from world-energy.json (snapshots + key milestone years 2000/2015/2020/2024/2025)
        for econ in we.get("economies", []):
            if econ.get("id") not in allowed_econs:
                continue
            snap = econ.get("snapshot", {})
            _collect_floats_recursive(snap, raw)
            pe_tot = snap.get("totalEnergyTWh")
            if isinstance(pe_tot, (int, float)) and pe_tot > 0:
                for fk in ("coalConsTWh", "oilConsTWh", "gasConsTWh"):
                    fv = snap.get(fk)
                    if isinstance(fv, (int, float)):
                        raw.add(round(float(fv) / float(pe_tot) * 100.0, 2))
            for k, v in snap.items():
                if not isinstance(v, (int, float)):
                    continue
                fv = float(v)
                if "TWh" in k:
                    canon["energy_twh"].add(fv)
                elif "GW" in k:
                    canon["power_gw"].add(fv)
                elif ("Pct" in k or "Share" in k) and 0.0 <= fv <= 100.0:
                    raw.add(round(100.0 - fv, 2))
            for arr_group in (econ.get("primaryAnnual", {}), econ.get("elecAnnual", {})):
                for sname, arr in arr_group.items():
                    if not isinstance(arr, list):
                        continue
                    is_twh = sname in {"total", "coal", "oil", "gas", "nuclear", "hydro", "wind", "solar", "otherRenew", "genTotal", "genCoal", "genGas", "genHydro", "genNuclear", "genWind", "genSolar"}
                    is_gw = sname.startswith("cap")
                    for y in (2000, 2010, 2015, 2020, 2022, 2023, 2024, 2025):
                        if y in we_idx and we_idx[y] < len(arr) and isinstance(arr[we_idx[y]], (int, float)):
                            fv = float(arr[we_idx[y]])
                            raw.add(fv)
                            if is_twh:
                                canon["energy_twh"].add(fv)
                            elif is_gw:
                                canon["power_gw"].add(fv)
                    for y0, y1 in ((2015, 2025), (2020, 2025), (2015, 2020), (2024, 2025), (2000, 2025)):
                        if y0 in we_idx and y1 in we_idx:
                            i0, i1 = we_idx[y0], we_idx[y1]
                            if i0 < len(arr) and i1 < len(arr) and isinstance(arr[i0], (int, float)) and isinstance(arr[i1], (int, float)):
                                v0, v1 = float(arr[i0]), float(arr[i1])
                                raw.add(abs(v1 - v0))
                                if is_twh:
                                    canon["energy_twh"].add(abs(v1 - v0))
                                elif is_gw:
                                    canon["power_gw"].add(abs(v1 - v0))
                                if v0 > 0 and v1 > 0:
                                    raw.add(abs(((v1 / v0) ** (1.0 / (y1 - y0)) - 1.0) * 100.0))
                                    raw.add(abs((v1 / v0 - 1.0) * 100.0))

        # Target-scoped economies from electricity-demand.json
        for econ in ed.get("global", {}).get("economies", []):
            if econ.get("id") not in allowed_econs:
                continue
            snap = econ.get("snapshot", {})
            _collect_floats_recursive(snap, raw)
            if isinstance(snap.get("demandTWh"), (int, float)):
                canon["energy_twh"].add(float(snap["demandTWh"]))
            dem_arr = econ.get("annual", {}).get("demand", [])
            for y in (2000, 2010, 2015, 2020, 2021, 2022, 2023, 2024, 2025):
                if y in ed_idx and ed_idx[y] < len(dem_arr) and isinstance(dem_arr[ed_idx[y]], (int, float)):
                    fv = float(dem_arr[ed_idx[y]])
                    raw.add(fv)
                    canon["energy_twh"].add(fv)
            for y0, y1 in ((2000, 2025), (2015, 2025), (2020, 2025), (2024, 2025)):
                if y0 in ed_idx and y1 in ed_idx:
                    i0, i1 = ed_idx[y0], ed_idx[y1]
                    if i0 < len(dem_arr) and i1 < len(dem_arr) and dem_arr[i0] and dem_arr[i1]:
                        v0, v1 = float(dem_arr[i0]), float(dem_arr[i1])
                        raw.add(abs(v1 - v0))
                        canon["energy_twh"].add(abs(v1 - v0))
                        if v0 > 0 and v1 > 0:
                            raw.add(abs(((v1 / v0) ** (1.0 / (y1 - y0)) - 1.0) * 100.0))

        if tid == "ASEAN":
            _collect_floats_recursive(asean6, raw)
            for k, v in asean6.items():
                if isinstance(v, (int, float)) and "TWh" in k:
                    canon["energy_twh"].add(float(v))

        if tid in {"CHN", "WRL"}:
            _collect_floats_recursive(ed.get("china", {}).get("national"), raw)
            south5_yi = 0.0
            for prov in ed.get("china", {}).get("provinces", []):
                ps = prov.get("snapshot", {})
                _collect_floats_recursive(ps, raw)
                if isinstance(ps.get("demand2025"), (int, float)):
                    canon["energy_twh"].add(float(ps["demand2025"]) * 0.1)
                    if prov.get("code") in {"GD", "GX", "YN", "GZ", "HI"}:
                        south5_yi += float(ps["demand2025"])
            if south5_yi > 0:
                canon["energy_twh"].add(round(south5_yi * 0.1, 1))
                raw.add(round(south5_yi, 1))
            for rel in ("data/ingest/provincial-sector-benchmarks.json", "data/ingest/china-io-power-linkage-2020.json", "data/hotspots.json"):
                rp = ROOT / rel
                if rp.is_file():
                    _collect_floats_recursive(json.loads(rp.read_text("utf-8")), raw)
            bench = src["bench"]
            s5_20 = s5_25 = 0.0
            for reg in bench.get("regions", []):
                if reg.get("regionCode") in {"GD", "GX", "YN", "GZ", "HI"}:
                    y20 = reg.get("years", {}).get("2020", {})
                    y25 = reg.get("years", {}).get("2025", {})
                    s5_20 += sum(s.get("elecYiKwh", 0) for s in y20.get("sectors", [])) + y20.get("residentialElecYiKwh", 0)
                    s5_25 += sum(s.get("elecYiKwh", 0) for s in y25.get("sectors", [])) + y25.get("residentialElecYiKwh", 0)
            if s5_25 > 0:
                canon["energy_twh"].add(round(s5_25 / 10.0, 1))
                raw.add(round(s5_25, 1))
                if s5_20 > 0:
                    raw.add(round(((s5_25 / s5_20) ** 0.2 - 1.0) * 100.0, 2))

        # Target-scoped computedAnchors across that target's 7 cards
        for c in dt_obj.get("cards", []):
            if c.get("targetId") in {tid, "WRL"}:
                for anc in c.get("computedAnchors", []):
                    val = anc.get("value")
                    unit = str(anc.get("unit") or "")
                    if isinstance(val, (int, float)):
                        fv = float(val)
                        raw.add(fv)
                        if unit == "TWh":
                            canon["energy_twh"].add(fv)
                        elif unit == "GW":
                            canon["power_gw"].add(fv)
                        elif unit == "%" and 0 <= fv <= 100:
                            raw.add(round(100.0 - fv, 2))

        for twh in list(canon["energy_twh"]):
            raw.update([twh, twh / 1000.0, twh * 10.0])
        for gw in list(canon["power_gw"]):
            raw.update([gw, gw / 100.0, gw * 100.0, gw * 1000.0])
        for pmwh in list(canon["price_mwh"]):
            raw.update([pmwh, pmwh / 1000.0])

        out[tid] = (canon, intervals, raw)
    return out


def build_authoritative_truth_pool() -> tuple[dict[str, set[float]], list[tuple[float, float]], set[float]]:
    """Builds the authoritative platform truth pool from structured datasets & derived metrics."""
    global_raw: set[float] = set()
    canonical_pools: dict[str, set[float]] = {
        "energy_twh": set(),
        "power_gw": set(),
        "price_mwh": set(),
    }
    valid_intervals: list[tuple[float, float]] = []

    # 1. Load world-energy.json & compute standard shares, CAGRs, 5y/10y deltas, and complements
    we_path = ROOT / "assets" / "public-data" / "world-energy.json"
    if we_path.is_file():
        we = json.loads(we_path.read_text("utf-8"))
        _collect_floats_recursive(we, global_raw)
        years = we.get("years", [])
        idx_map = {y: i for i, y in enumerate(years)}
        for econ in we.get("economies", []):
            snap = econ.get("snapshot", {})
            for k, v in snap.items():
                if not isinstance(v, (int, float)):
                    continue
                fv = float(v)
                global_raw.add(fv)
                if "TWh" in k:
                    canonical_pools["energy_twh"].add(fv)
                elif "GW" in k:
                    canonical_pools["power_gw"].add(fv)
                elif "Pct" in k or "Share" in k:
                    if 0.0 <= fv <= 100.0:
                        global_raw.add(round(100.0 - fv, 2))
                        global_raw.add(round(100.0 - fv, 1))
            # Derived 5-year and 10-year CAGRs, differences, ratios across annual series
            for arr_group in (econ.get("primaryAnnual", {}), econ.get("elecAnnual", {})):
                for sname, arr in arr_group.items():
                    if not isinstance(arr, list):
                        continue
                    is_twh = sname in {"total", "coal", "oil", "gas", "nuclear", "hydro", "wind", "solar", "otherRenew", "genTotal", "genCoal", "genGas", "genHydro", "genNuclear", "genWind", "genSolar"}
                    is_gw = sname.startswith("cap")
                    for v in arr:
                        if isinstance(v, (int, float)):
                            fv = float(v)
                            if is_twh:
                                canonical_pools["energy_twh"].add(fv)
                            elif is_gw:
                                canonical_pools["power_gw"].add(fv)
                    for y0, y1 in ((2015, 2025), (2020, 2025), (2015, 2020), (2024, 2025), (2000, 2025)):
                        if y0 in idx_map and y1 in idx_map:
                            i0, i1 = idx_map[y0], idx_map[y1]
                            if i0 < len(arr) and i1 < len(arr) and isinstance(arr[i0], (int, float)) and isinstance(arr[i1], (int, float)):
                                v0, v1 = float(arr[i0]), float(arr[i1])
                                diff = v1 - v0
                                global_raw.add(abs(diff))
                                if is_twh:
                                    canonical_pools["energy_twh"].add(abs(diff))
                                elif is_gw:
                                    canonical_pools["power_gw"].add(abs(diff))
                                if v0 > 0 and v1 > 0:
                                    span = y1 - y0
                                    cagr = ((v1 / v0) ** (1.0 / span) - 1.0) * 100.0
                                    global_raw.add(abs(cagr))
                                    global_raw.add(v1 / v0)
                                    global_raw.add((v1 / v0 - 1.0) * 100.0)

        # Also add ASEAN-6 aggregate truth values
        sys.path.insert(0, str(ROOT / "scripts"))
        try:
            import synthesize_domain_trends as sdt
            src = sdt.load_sources()
            we_by_id = {x["id"]: x for x in src["we"]["economies"]}
            asean6 = sdt.compute_asean6_primary(we_by_id, src["we"]["years"])
            _collect_floats_recursive(asean6, global_raw)
            for k, v in asean6.items():
                if isinstance(v, (int, float)) and "TWh" in k:
                    canonical_pools["energy_twh"].add(float(v))
            fc_bench = sdt.build_forecast_benchmarks(src)
            mtx_bench = sdt.build_industry_and_business_matrices(src) if hasattr(sdt, "build_industry_and_business_matrices") else {}
            plan_bench = sdt.build_planning_benchmarks_for_chart()
            _collect_floats_recursive(fc_bench, global_raw)
            _collect_floats_recursive(mtx_bench, global_raw)
            _collect_floats_recursive(plan_bench, global_raw)
            if hasattr(sdt, "build_anchors_and_baseline") and mtx_bench:
                base_cards = sdt.build_anchors_and_baseline(src, asean6, fc_bench, mtx_bench)
                for bc in base_cards:
                    _collect_floats_recursive(bc.get("computedAnchors"), global_raw)
                    # Extract pre-computed deterministic stats embedded in baseline card skeleton
                    for sec_txt in (bc.get("sections") or {}).values():
                        _collect_floats_recursive(sec_txt, global_raw)
            # Forecast fan intervals (2026..2030 low..high)
            for fobj in (fc_bench.get("objects") or {}).values():
                lows = fobj.get("fanBands", {}).get("low", [])
                highs = fobj.get("fanBands", {}).get("high", [])
                for lo, hi in zip(lows, highs):
                    if lo <= hi:
                        valid_intervals.append((float(lo), float(hi)))
                        canonical_pools["energy_twh"].update([float(lo), float(hi)])
        except Exception:
            pass

    # 2. Load electricity-demand.json (global + China national + 31 provinces)
    ed_path = ROOT / "assets" / "public-data" / "electricity-demand.json"
    if ed_path.is_file():
        ed = json.loads(ed_path.read_text("utf-8"))
        _collect_floats_recursive(ed, global_raw)
        ed_years = ed.get("global", {}).get("years", [])
        ed_idx = {y: i for i, y in enumerate(ed_years)}
        for econ in ed.get("global", {}).get("economies", []):
            snap = econ.get("snapshot", {})
            if isinstance(snap.get("demandTWh"), (int, float)):
                canonical_pools["energy_twh"].add(float(snap["demandTWh"]))
            dem_arr = econ.get("annual", {}).get("demand", [])
            for v in dem_arr:
                if isinstance(v, (int, float)):
                    canonical_pools["energy_twh"].add(float(v))
            for y0, y1 in ((2000, 2025), (2015, 2025), (2020, 2025), (2024, 2025), (2010, 2025)):
                if y0 in ed_idx and y1 in ed_idx:
                    i0, i1 = ed_idx[y0], ed_idx[y1]
                    if i0 < len(dem_arr) and i1 < len(dem_arr) and dem_arr[i0] and dem_arr[i1]:
                        v0, v1 = float(dem_arr[i0]), float(dem_arr[i1])
                        global_raw.add(abs(v1 - v0))
                        canonical_pools["energy_twh"].add(abs(v1 - v0))
                        if v0 > 0 and v1 > 0:
                            cagr = ((v1 / v0) ** (1.0 / (y1 - y0)) - 1.0) * 100.0
                            global_raw.add(abs(cagr))
        for sp in ed.get("china", {}).get("national", {}).get("sectoralPeriods", []):
            if isinstance(sp.get("totalYiKWh"), (int, float)):
                canonical_pools["energy_twh"].add(float(sp["totalYiKWh"]) * 0.1)
        south5_codes = {"GD", "GX", "YN", "GZ", "HI"}
        south5_yi = 0.0
        for prov in ed.get("china", {}).get("provinces", []):
            ps = prov.get("snapshot", {})
            if isinstance(ps.get("demand2025"), (int, float)):
                canonical_pools["energy_twh"].add(float(ps["demand2025"]) * 0.1)
                if prov.get("code") in south5_codes:
                    south5_yi += float(ps["demand2025"])
        if south5_yi > 0:
            canonical_pools["energy_twh"].add(round(south5_yi * 0.1, 1))
            global_raw.add(round(south5_yi, 1))
    # Also compute Southern-5-Provinces sum from provincial-sector-benchmarks.json
    bench_path = ROOT / "data" / "ingest" / "provincial-sector-benchmarks.json"
    if bench_path.is_file():
        bench = json.loads(bench_path.read_text("utf-8"))
        s5_20 = s5_25 = 0.0
        for reg in bench.get("regions", []):
            if reg.get("regionCode") in {"GD", "GX", "YN", "GZ", "HI"}:
                y20 = reg.get("years", {}).get("2020", {})
                y25 = reg.get("years", {}).get("2025", {})
                s5_20 += sum(s.get("elecYiKwh", 0) for s in y20.get("sectors", [])) + y20.get("residentialElecYiKwh", 0)
                s5_25 += sum(s.get("elecYiKwh", 0) for s in y25.get("sectors", [])) + y25.get("residentialElecYiKwh", 0)
        if s5_25 > 0:
            canonical_pools["energy_twh"].add(round(s5_25 / 10.0, 1))
            global_raw.add(round(s5_25, 1))
            if s5_20 > 0:
                global_raw.add(round(((s5_25 / s5_20) ** 0.2 - 1.0) * 100.0, 2))

    # 3. Load verified-parameters.json (including parameter [low, high] ranges!)
    vp_path = ROOT / "data" / "literature" / "verified-parameters.json"
    if vp_path.is_file():
        vp = json.loads(vp_path.read_text("utf-8"))
        _collect_floats_recursive(vp, global_raw)
        for entry in vp.get("entries", []):
            rng = entry.get("valueRange")
            if isinstance(rng, list) and len(rng) == 2 and all(isinstance(x, (int, float)) for x in rng):
                lo, hi = float(rng[0]), float(rng[1])
                if lo <= hi:
                    valid_intervals.append((lo, hi))

    # 4. Load additional structured platform datasets (exclude card prose sections!)
    for rel in (
        "data/ingest/provincial-sector-benchmarks.json",
        "data/ingest/china-io-power-linkage-2020.json",
        "data/literature/intl-reports.json",
        "data/energy.json",
        "data/provinces.json",
        "data/policies.json",
        "data/views.json",
        "data/hotspots.json",
        "assets/public-data/datacenter-load.json",
        "assets/public-data/hvac-load.json",
    ):
        p = ROOT / rel
        if p.is_file():
            try:
                _collect_floats_recursive(json.loads(p.read_text("utf-8-sig")), global_raw)
            except Exception:
                pass

    # 5. Load non-prose structured benchmark fields from domain-trends.json
    dt_path = ROOT / "data" / "trends" / "domain-trends.json"
    if dt_path.is_file():
        dt_obj = json.loads(dt_path.read_text("utf-8"))
        _collect_floats_recursive(dt_obj.get("planningBenchmarks"), global_raw)
        _collect_floats_recursive(dt_obj.get("forecastBenchmarks"), global_raw)
        _collect_floats_recursive(dt_obj.get("matrixBenchmarks"), global_raw)
        for c in dt_obj.get("cards", []):
            for anc in c.get("computedAnchors", []):
                val = anc.get("value")
                unit = str(anc.get("unit") or "")
                if isinstance(val, (int, float)):
                    fv = float(val)
                    global_raw.add(fv)
                    if unit == "TWh":
                        canonical_pools["energy_twh"].add(fv)
                    elif unit == "GW":
                        canonical_pools["power_gw"].add(fv)
                    elif unit == "%" and 0 <= fv <= 100:
                        global_raw.add(round(100.0 - fv, 2))

    # Cross-populate unit conversions into global_raw as well for seamless matching
    for twh in list(canonical_pools["energy_twh"]):
        global_raw.add(twh)
        global_raw.add(twh / 1000.0)   # 万亿千瓦时
        global_raw.add(twh * 10.0)     # 亿千瓦时
    for gw in list(canonical_pools["power_gw"]):
        global_raw.add(gw)
        global_raw.add(gw / 100.0)     # 亿千瓦
        global_raw.add(gw * 100.0)     # 万千瓦
        global_raw.add(gw * 1000.0)    # MW
    for pmwh in list(canonical_pools["price_mwh"]):
        global_raw.add(pmwh)
        global_raw.add(pmwh / 1000.0)  # 元/千瓦时

    return canonical_pools, valid_intervals, global_raw


def mask_exempt_tokens(text: str) -> tuple[str, list[dict[str, str]]]:
    """Rule 1: Replace exempt dates, doc numbers, ordinals, and constants with spaces of equal length."""
    exempted: list[dict[str, str]] = []
    buf = text
    for rule_name, pat in PRE_MASK_PATTERNS:
        def _repl(m: re.Match[str]) -> str:
            s = m.group(0)
            if any(ch.isdigit() for ch in s):
                exempted.append({"rule": rule_name, "token": s})
            return " " * len(s)
        buf = pat.sub(_repl, buf)
    return buf, exempted


def detect_unit(after_text: str) -> tuple[str | None, float, str]:
    s = after_text.lstrip()
    for pat, dim, factor in UNIT_TO_CANONICAL:
        m = pat.match(s)
        if m:
            return dim, factor, m.group(0)
    return None, 1.0, ""


def rounding_tolerance(int_part: str, dec_part: str | None, approx_prefix: str) -> float:
    """Rule 4: 0.5 last-digit tolerance, plus explicit approximate-marker coarse tolerance."""
    clean_int = int_part.replace(",", "")
    if dec_part:
        d = len(dec_part) - 1  # exclude '.'
        return 0.5 * (10.0 ** (-d)) + 1e-9
    base_tol = 0.5 + 1e-9
    # If explicitly marked approximate (约/超/逾/近) on a round integer with trailing zeros (e.g. "约11,000 GW", "超1,000 TWh")
    if approx_prefix in {"约", "超", "逾", "近"} and len(clean_int) >= 3 and clean_int.endswith("0"):
        trailing_zeros = len(clean_int) - len(clean_int.rstrip("0"))
        coarse_unit = 10.0 ** min(trailing_zeros, 3)
        return max(base_tol, 0.5 * coarse_unit + 1e-9)
    return base_tol


def verify_single_value(
    val: float,
    tol: float,
    unit_dim: str | None,
    unit_factor: float,
    canonical_pools: dict[str, set[float]],
    valid_intervals: list[tuple[float, float]],
    global_raw: set[float],
    in_approx_context: bool = False,
) -> tuple[bool, str]:
    # 1. Small structural integers (0..12) without decimals are narrative counts ("三大", "2倍", "4类")
    if val == int(val) and 0 <= val <= 12 and tol >= 0.5:
        return True, "small_structural_integer"

    # 2. Check canonical unit-converted pool first (Rule 3 + Rule 4)
    if unit_dim and unit_dim in canonical_pools:
        canon_val = val * unit_factor
        canon_tol = tol * unit_factor
        pool = canonical_pools[unit_dim]
        for truth in pool:
            if abs(canon_val - truth) <= canon_tol:
                return True, f"unit_converted_match({unit_dim})"
            if in_approx_context and truth != 0 and abs(canon_val - truth) / abs(truth) <= 0.025:
                return True, f"approx_2.5pct_match({unit_dim})"

    # 3. Check raw global truth pool within 0.5 last-digit tolerance (Rule 4)
    for truth in global_raw:
        if abs(val - truth) <= tol:
            return True, "exact_or_0.5ulp_match"
        if in_approx_context and truth != 0 and abs(val - truth) / abs(truth) <= 0.025:
            return True, "approx_2.5pct_match"

    # 4. Check if value falls inside a verified authoritative benchmark interval
    if in_approx_context:
        for lo, hi in valid_intervals:
            if (lo - tol) <= val <= (hi + tol):
                return True, "benchmark_interval_containment"

    return False, "unmatched"


def reconcile_card(
    card: dict[str, Any],
    canonical_pools: dict[str, set[float]],
    valid_intervals: list[tuple[float, float]],
    global_raw: set[float],
    *, use_context: bool = True,
) -> dict[str, Any]:
    sections = card.get("sections") or {}
    card_exempt: list[dict[str, str]] = []
    checked_tokens: list[dict[str, Any]] = []
    unmatched_tokens: list[dict[str, Any]] = []

    # Also add card-local computedAnchors & their complements
    local_raw = set(global_raw)
    problems, claims = check_evidence(card)
    if not problems and card.get('regionalComparison'):
        ref = comparison()
        local_raw.update(ref['ratesPct'].values())
        local_raw.update(row['yiKWh'] for row in ref['observations'])
    for anc in card.get("computedAnchors", []):
        if isinstance(anc.get("value"), (int, float)):
            fv = float(anc["value"])
            local_raw.add(fv)
            if anc.get("unit") == "%" and 0 <= fv <= 100:
                local_raw.add(round(100.0 - fv, 2))

    for sec_key, sec_text in sections.items():
        if not isinstance(sec_text, str) or not sec_text.strip():
            continue
        decisions = check_annual_claims(sec_text) if use_context else {}
        masked, ex = mask_exempt_tokens(sec_text)
        card_exempt.extend(ex)

        for m in RANGE_OR_NUM_RE.finditer(masked):
            after = masked[m.end(): m.end() + 16]
            before_ctx = sec_text[max(0, m.start() - 8): m.start() + 1]
            approx_flag = bool(m.group("prefix") in {"约", "超", "逾", "近"}) or any(
                w in before_ctx for w in ("约", "超", "逾", "近", "左右", "以上", "以内", "迈向", "剑指", "接近", "突破", "站稳", "上下")
            )
            unit_dim, unit_factor, unit_str = detect_unit(after)

            # Rule 2: If range expression (n1 .. sep .. n2), split into two endpoints!
            endpoints = [(m.group("n1"), m.group("d1"), m.group("u1") or m.group("u2") or unit_str)]
            is_range = m.group("n2") is not None
            if is_range:
                endpoints.append((m.group("n2"), m.group("d2"), m.group("u2") or unit_str))

            for idx, (n_int, n_dec, u_tok) in enumerate(endpoints):
                raw_str = (n_int + (n_dec or "")).replace(",", "")
                val = float(raw_str)
                # Secondary year check if bare 4-digit year slipped past without suffix
                if not n_dec and 1990 <= val <= 2060 and not unit_dim and u_tok not in {"%", "个百分点"}:
                    card_exempt.append({"rule": "bare_year", "token": raw_str})
                    continue

                tol = rounding_tolerance(n_int, n_dec, "约" if approx_flag else "")
                eff_dim = None if u_tok in {"%", "个百分点"} else unit_dim
                eff_factor = 1.0 if eff_dim is None else unit_factor

                ok, reason = verify_single_value(
                    val=val,
                    tol=tol,
                    unit_dim=eff_dim,
                    unit_factor=eff_factor,
                    canonical_pools=canonical_pools,
                    valid_intervals=valid_intervals,
                    global_raw=local_raw,
                    in_approx_context=approx_flag or is_range,
                )
                ok, reason = decisions.get(m.start("n1" if idx==0 else "n2"), (ok,reason))
                snippet = sec_text[max(0, m.start() - 14): min(len(sec_text), m.end() + 16)].strip()
                rec = {
                    "section": sec_key,
                    "display": n_int + (n_dec or "") + (u_tok if u_tok in {"%", "个百分点"} else (" " + unit_str if unit_str else "")),
                    "value": val,
                    "tolerance": round(tol, 6),
                    "isRangeEndpoint": is_range,
                    "matched": ok,
                    "matchType": reason,
                    "context": snippet,
                }
                checked_tokens.append(rec)
                if not ok:
                    unmatched_tokens.append(rec)

    by_type: dict[str, int] = {}
    for rec in checked_tokens:
        reason = rec['matchType']
        by_type[reason] = by_type.get(reason, 0) + 1
    return {
        "cardId": card.get("cardId"),
        "targetId": card.get("targetId"),
        "domainId": card.get("domainId"),
        "exemptCount": len(card_exempt),
        "checkedCount": len(checked_tokens),
        "matchedCount": len(checked_tokens) - len(unmatched_tokens),
        "unmatchedCount": len(unmatched_tokens),
        "pass": not unmatched_tokens and not problems,
        "bindingErrors": problems,
        "boundClaims": claims,
        "matchTypes": [r["matchType"] for r in checked_tokens],
        "matchTypeBreakdown": by_type,
        "unmatchedSamples": unmatched_tokens[:10],
    }


def write_audit_artifacts(summary: dict[str, Any], output_dir: Path | None = None) -> tuple[Path, Path]:
    destination = output_dir or AUDIT_DIR
    destination.mkdir(parents=True, exist_ok=True)
    json_path = destination / "prose-number-audit-latest.json"
    md_path = destination / "prose-number-audit-latest.md"
    json_path.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    lines = [
        "# 报告正文全量数字对账审计台账（第 0c 子批 · 影子观察期）",
        "",
        f"- **审计时间**：`{summary['generatedAt']}`",
        f"- **当前运行模式**：`{summary['mode']}`（影子观察期：`{summary['shadowWindow']['start']}` 至 `{summary['shadowWindow']['end']}`，误报率须另行抽样评估，不根据数值命中率切换模式，单批次熔断保护阈值：`> {summary['circuitBreakerBatchRejectPct']}%`）",
        f"- **核查报告范围**：`{summary['totalCards']}` 篇分领域现状与趋势专报",
        f"- **白名单免检词元数（年份/文号/序号/标准常数）**：`{summary['totalExemptTokens']}` 处",
        f"- **纳入实质数字对账词元数（含区间端点拆分）**：`{summary['totalCheckedTokens']}` 处",
        f"- **普通数值池命中（含近似值及结构计数，不代表事实核实）**：`{summary['totalMatchedTokens']}` 处（命中率 **`{summary['tokenMatchRatePct']}%`**，未命中率 **`{summary['tokenUnmatchedRatePct']}%`**）",
        f"- **现状段定向核对**：`{summary['boundClaimCards']}` 篇、`{summary['boundClaimCount']}` 个统计字段；另保留中国用电历史段国内区域比较。底表、对象、统计期和单位见 JSON 的 `boundEvidence`。程序核对不代替人工审定。",
        f"- **定向核对冲突**：`{summary['bindingFailures']}` 篇；即使普通数值池全部命中，口径冲突仍须退回复核。",
        f"- **未发现数值池遗漏或已配置口径冲突的篇数（非内容审核）**：`{summary['cleanCards']}/{summary['totalCards']}` 篇（待复核篇数：`{summary['flaggedCards']}` 篇）",
        "",
        "## 普通数值池匹配方式（按词元统计，与定向核对分开）",
        "",
    ]
    for mtype, cnt in sorted(summary["matchTypeBreakdown"].items(), key=lambda x: -x[1]):
        lines.append(f"- `{mtype}`：`{cnt}` 处")

    if summary["flaggedCardDetails"]:
        lines.extend(["", "## 待复核明细（口径冲突拦截，普通数字未命中在观察模式下记录）", ""])
        for item in summary["flaggedCardDetails"]:
            lines.append(f"### `{item['cardId']}`（核对 {item['checkedCount']} 处，待复核 {item['unmatchedCount']} 处）")
            for reason in item.get('bindingErrors', []):
                lines.append(f"- 对象或口径核对失败：{reason}")
            for u in item["unmatchedSamples"]:
                lines.append(f"- [{u['section']}] `{u['display']}` — 上下文：{u['context']}")
            lines.append("")

    md_path.write_text("\n".join(lines).rstrip() + "\n", encoding="utf-8")
    return json_path, md_path


def run_reconciliation(mode: str = "shadow", trends_path: Path | None = None, *,
                       output_dir: Path | None = None) -> tuple[int, dict[str, Any]]:
    tpath = trends_path or (ROOT / "data" / "trends" / "domain-trends.json")
    payload = json.loads(tpath.read_text("utf-8"))
    cards = payload.get("cards", [])

    scoped_pools = build_target_scoped_pools()
    fallback_pool = build_authoritative_truth_pool()

    card_results = []
    match_breakdown: dict[str, int] = {}
    total_exempt = total_checked = total_matched = total_unmatched = 0

    for c in cards:
        cp, vi, gr = scoped_pools.get(c.get('targetId'), fallback_pool)
        res = reconcile_card(c, cp, vi, gr)
        card_results.append(res)
        total_exempt += res["exemptCount"]
        total_checked += res["checkedCount"]
        total_matched += res["matchedCount"]
        total_unmatched += res["unmatchedCount"]

        res.pop("matchTypes", None)
        for reason, count in res["matchTypeBreakdown"].items():
            match_breakdown[reason] = match_breakdown.get(reason, 0) + count

    flagged_cards = [r for r in card_results if not r["pass"]]
    clean_count = len(card_results) - len(flagged_cards)
    match_rate = round((total_matched / total_checked * 100.0), 2) if total_checked else 100.0
    unmatched_rate = round((total_unmatched / total_checked * 100.0), 2) if total_checked else 0.0
    batch_reject_pct = round((len(flagged_cards) / len(card_results) * 100.0), 1) if card_results else 0.0
    circuit_breaker_tripped = (mode == "enforce" and batch_reject_pct > CIRCUIT_BREAKER_BATCH_REJECT_PCT)

    summary = {
        "schemaVersion": 1,
        "generatedAt": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "mode": mode,
        "shadowWindow": {"start": SHADOW_START_DATE, "end": SHADOW_END_DATE},
        "hardGateThresholdPct": HARD_GATE_FP_THRESHOLD_PCT,
        "circuitBreakerBatchRejectPct": CIRCUIT_BREAKER_BATCH_REJECT_PCT,
        "circuitBreakerTripped": circuit_breaker_tripped,
        # An unmatched-token rate does not measure false positives or semantic accuracy.
        "readyForHardGate": False,
        "bindingFailures": sum(bool(r['bindingErrors']) for r in card_results),
        "boundClaimCards": sum(bool(r['boundClaims']) for r in card_results),
        "boundClaimCount": sum(len(r['boundClaims']) for r in card_results),
        "boundEvidence": [{"cardId": r['cardId'], "section": "currentStatus", "claims": r['boundClaims'],
                           "bindingErrors": r['bindingErrors']} for r in card_results if r['boundClaims']],
        "totalCards": len(card_results),
        "cleanCards": clean_count,
        "flaggedCards": len(flagged_cards),
        "batchFlaggedPct": batch_reject_pct,
        "totalExemptTokens": total_exempt,
        "totalCheckedTokens": total_checked,
        "totalMatchedTokens": total_matched,
        "totalUnmatchedTokens": total_unmatched,
        "tokenMatchRatePct": match_rate,
        "tokenUnmatchedRatePct": unmatched_rate,
        "matchTypeBreakdown": match_breakdown,
        "flaggedCardDetails": flagged_cards,
    }

    _, md_path = write_audit_artifacts(summary, output_dir)
    report = md_path.relative_to(ROOT) if md_path.is_relative_to(ROOT) else md_path
    print(
        f"[PROSE-RECONCILE:{mode.upper()}] cards={clean_count}/{len(card_results)} clean | "
        f"tokens={total_matched}/{total_checked} matched ({match_rate}%, unmatched={unmatched_rate}%) | "
        f"exempt={total_exempt} | scoped={summary['boundClaimCards']} cards/{summary['boundClaimCount']} fields | "
        f"binding failures={summary['bindingFailures']} | report={report}"
    )

    if summary['bindingFailures']:
        return 1, summary
    if mode == "enforce" and flagged_cards:
        if circuit_breaker_tripped:
            print(
                f"[PROSE-RECONCILE:CIRCUIT-BREAKER] {batch_reject_pct}% of batch flagged (> {CIRCUIT_BREAKER_BATCH_REJECT_PCT}% threshold); "
                f"hold this batch for review; retain the previous edition.",
                file=sys.stderr,
            )
            return 2, summary
        return 1, summary

    return 0, summary


def main() -> int:
    ap = argparse.ArgumentParser(description="Full-text prose numeric reconciliation engine (Batch 0c)")
    ap.add_argument("--mode", choices=("shadow", "enforce"), default="shadow")
    ap.add_argument("--trends-file", default="")
    ap.add_argument("--output-dir", type=Path, help="Write audit files here instead of data/review/reconciliation")
    args = ap.parse_args()
    tfile = Path(args.trends_file) if args.trends_file else None
    rc, _ = run_reconciliation(mode=args.mode, trends_path=tfile, output_dir=args.output_dir)
    return rc


if __name__ == "__main__":
    raise SystemExit(main())
