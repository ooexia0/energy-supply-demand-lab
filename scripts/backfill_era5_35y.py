"""Standalone decade-chunked 35+ year ERA5 backfill (1991–present) across 14 power-load & hydropower basin stations.

Design requirements (docs/phase2-blueprint.md §3(六).1 & §5 Batch 6):
1. Decoupled from daily 15-minute `weather-sync.yml` incremental runs.
2. Requests split by 10-year chunks (`1991–2000`, `2001–2010`, `2011–2020`, `2021–present`) with local disk cache
   (`data/weather/archive-cache/{station_id}.json`) and per-chunk checkpoint resume (`{station_id}.checkpoints.json`).
3. Populates:
   - `data/weather/monthly-degree-days.csv` (1991-01 .. present, ~6,048 station-months, referenced to 1991–2020 WMO 30y normal)
   - `data/weather/latest.json` (updated with 1991–2020 WMO 30y anomaly baseline)
   - `data/weather/era5-extremes-1991-2026.json` (compact annual block maxima & declustered daily POT exceedances for
     35+ year GEV and POT-GPD return-period fitting without committing raw daily cache to Git).
"""
from __future__ import annotations

import argparse
import json
import math
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from sync_weather import (
    CACHE_DIR,
    STATIONS,
    WEATHER_DIR,
    build_station_analytics,
    fetch_archive_span,
    http_get_json,
    load_existing_monthly_csv,
    parse_daily_block,
    write_weather_outputs,
)
import urllib.parse
from sync_weather import DAILY_VARS

EXTREMES_JSON = WEATHER_DIR / "era5-extremes-1991-2026.json"


def decade_chunks(start_year: int, cutoff: date) -> list[tuple[str, str, str]]:
    chunks: list[tuple[str, str, str]] = []
    bounds = [
        ("1991_2000", date(max(start_year, 1991), 1, 1), date(2000, 12, 31)),
        ("2001_2010", date(max(start_year, 2001), 1, 1), date(2010, 12, 31)),
        ("2011_2020", date(max(start_year, 2011), 1, 1), date(2020, 12, 31)),
        ("2021_present", date(max(start_year, 2021), 1, 1), cutoff),
    ]
    for label, s_dt, e_dt in bounds:
        if e_dt < date(start_year, 1, 1) or s_dt > cutoff:
            continue
        actual_end = min(e_dt, cutoff)
        if s_dt <= actual_end:
            chunks.append((label, s_dt.isoformat(), actual_end.isoformat()))
    return chunks


def decluster_exceedances(events: list[tuple[str, float]], threshold: float, min_gap_days: int = 5) -> list[dict]:
    """Extract independent cluster peaks above `threshold` separated by at least `min_gap_days`."""
    clusters: list[list[tuple[date, str, float]]] = []
    for d_str, val in events:
        if val <= threshold:
            continue
        d_obj = date.fromisoformat(d_str)
        if not clusters or (d_obj - clusters[-1][-1][0]).days > min_gap_days:
            clusters.append([(d_obj, d_str, val)])
        else:
            clusters[-1].append((d_obj, d_str, val))
    peaks = []
    for cl in clusters:
        best = max(cl, key=lambda x: x[2])
        peaks.append({"d": best[1], "val": round(best[2], 2), "excess": round(best[2] - threshold, 2), "clusterDays": len(cl)})
    return peaks


def extract_station_extremes(st: dict, days: dict[str, dict]) -> dict:
    """Summarize 1991–2026 annual block maxima & declustered daily POT exceedances from daily ERA5 observations."""
    obs_items = [(d, rec) for d, rec in sorted(days.items()) if rec.get("tier") != "forecast_14d"]
    by_year: dict[int, list[tuple[str, dict]]] = defaultdict(list)
    by_ym: dict[str, list[tuple[str, dict]]] = defaultdict(list)
    for d, rec in obs_items:
        by_year[int(d[:4])].append((d, rec))
        by_ym[d[:7]].append((d, rec))

    # Compute 1991-2020 WMO 30-year monthly normals
    wmo_t: dict[str, list[float]] = defaultdict(list)
    wmo_p: dict[str, list[float]] = defaultdict(list)
    wmo_cdd24: dict[str, list[float]] = defaultdict(list)
    wmo_hdd18: dict[str, list[float]] = defaultdict(list)
    for ym, entries in by_ym.items():
        yr = int(ym[:4])
        mm = ym[5:7]
        if 1991 <= yr <= 2020 and len(entries) >= 27:
            wmo_t[mm].append(sum(x[1]["tMean"] for x in entries) / len(entries))
            wmo_p[mm].append(sum(x[1]["precipMm"] for x in entries))
            wmo_cdd24[mm].append(sum(max(0.0, x[1]["tMean"] - 24.0) for x in entries))
            wmo_hdd18[mm].append(sum(max(0.0, 18.0 - x[1]["tMean"]) for x in entries))

    normals_1991_2020 = {}
    for m in range(1, 13):
        mm = f"{m:02d}"
        normals_1991_2020[mm] = {
            "tMeanNormal": round(sum(wmo_t[mm]) / len(wmo_t[mm]), 2) if wmo_t[mm] else None,
            "precipNormalMm": round(sum(wmo_p[mm]) / len(wmo_p[mm]), 1) if wmo_p[mm] else None,
            "cdd24Normal": round(sum(wmo_cdd24[mm]) / len(wmo_cdd24[mm]), 1) if wmo_cdd24[mm] else 0.0,
            "hdd18Normal": round(sum(wmo_hdd18[mm]) / len(wmo_hdd18[mm]), 1) if wmo_hdd18[mm] else 0.0,
        }

    annual_blocks = []
    for yr in sorted(by_year.keys()):
        y_entries = by_year[yr]
        if len(y_entries) < 300:
            continue
        # Monthly CDD24, CDD26, HDD18 within year
        m_cdd24 = []
        m_cdd26 = []
        m_hdd18 = []
        summer_cdd24 = 0.0
        summer_cdd26 = 0.0
        winter_hdd18 = 0.0
        dry_season_precip = 0.0  # Jan-May + Nov-Dec dry-season inflow window
        flood_season_precip = 0.0  # Jun-Oct main flood window
        for m in range(1, 13):
            ym = f"{yr}-{m:02d}"
            me = by_ym.get(ym, [])
            if len(me) < 25:
                continue
            c24 = sum(max(0.0, x[1]["tMean"] - 24.0) for x in me)
            c26 = sum(max(0.0, x[1]["tMean"] - 26.0) for x in me)
            h18 = sum(max(0.0, 18.0 - x[1]["tMean"]) for x in me)
            pr = sum(x[1]["precipMm"] for x in me)
            m_cdd24.append(c24)
            m_cdd26.append(c26)
            m_hdd18.append(h18)
            if 5 <= m <= 10:
                summer_cdd24 += c24
                summer_cdd26 += c26
            if m in (1, 2, 12):
                winter_hdd18 += h18
            if m in (1, 2, 3, 4, 5, 11, 12):
                dry_season_precip += pr
            else:
                flood_season_precip += pr

        # Rolling 5-day peak CDD24 & 5-day peak HDD18 (synoptic heatwave / coldwave intensity)
        daily_c24 = [max(0.0, x[1]["tMean"] - 24.0) for x in y_entries]
        daily_h18 = [max(0.0, 18.0 - x[1]["tMean"]) for x in y_entries]
        max_5d_cdd24 = max(sum(daily_c24[i:i + 5]) for i in range(len(daily_c24) - 4))
        max_5d_hdd18 = max(sum(daily_h18[i:i + 5]) for i in range(len(daily_h18) - 4))

        annual_blocks.append({
            "year": yr,
            "days": len(y_entries),
            "peakMonthCdd24": round(max(m_cdd24) if m_cdd24 else 0.0, 1),
            "peakMonthCdd26": round(max(m_cdd26) if m_cdd26 else 0.0, 1),
            "summerCdd24": round(summer_cdd24, 1),
            "summerCdd26": round(summer_cdd26, 1),
            "peakMonthHdd18": round(max(m_hdd18) if m_hdd18 else 0.0, 1),
            "winterHdd18": round(winter_hdd18, 1),
            "max5dCdd24": round(max_5d_cdd24, 2),
            "max5dHdd18": round(max_5d_hdd18, 2),
            "annualTmaxC": round(max(x[1]["tMax"] for x in y_entries), 2),
            "annualTminC": round(min(x[1]["tMin"] for x in y_entries), 2),
            "drySeasonPrecipMm": round(dry_season_precip, 1),
            "floodSeasonPrecipMm": round(flood_season_precip, 1),
            "annualPrecipMm": round(sum(x[1]["precipMm"] for x in y_entries), 1),
        })

    # Declustered POT daily exceedances for summer daily Tmean (May-Oct) and winter daily coldness (18 - Tmean, Nov-Mar)
    summer_daily = [(d, rec["tMean"]) for d, rec in obs_items if 5 <= int(d[5:7]) <= 10]
    winter_daily = [(d, max(0.0, 18.0 - rec["tMean"])) for d, rec in obs_items if int(d[5:7]) in (11, 12, 1, 2, 3)]

    s_vals = sorted(v for _, v in summer_daily)
    s_thresh = round(s_vals[min(len(s_vals) - 1, int(0.94 * len(s_vals)))], 2) if s_vals else 28.0
    pot_summer_tmean = decluster_exceedances(summer_daily, s_thresh, min_gap_days=5)

    w_pos = sorted(v for _, v in winter_daily if v > 0.5)
    w_thresh = round(w_pos[min(len(w_pos) - 1, int(0.90 * len(w_pos)))], 2) if len(w_pos) >= 30 else 5.0
    pot_winter_hdd = decluster_exceedances(winter_daily, w_thresh, min_gap_days=5) if len(w_pos) >= 30 else []

    return {
        "id": st["id"],
        "name": st["name"],
        "province": st["province"],
        "group": st["group"],
        "lat": st["lat"],
        "lon": st["lon"],
        "dailyObsCount": len(obs_items),
        "firstObsDate": obs_items[0][0] if obs_items else "",
        "lastObsDate": obs_items[-1][0] if obs_items else "",
        "normals1991_2020": normals_1991_2020,
        "annualBlocks": annual_blocks,
        "potSummerDailyTmean": {
            "thresholdC": s_thresh,
            "minDeclusterGapDays": 5,
            "totalYears": round(len(obs_items) / 365.25, 2),
            "clusterCount": len(pot_summer_tmean),
            "exceedances": pot_summer_tmean,
        },
        "potWinterDailyHdd18": {
            "thresholdDegDay": w_thresh,
            "minDeclusterGapDays": 5,
            "totalYears": round(len(obs_items) / 365.25, 2),
            "clusterCount": len(pot_winter_hdd),
            "exceedances": pot_winter_hdd,
        },
    }


def backfill_station_35y(st: dict, start_year: int, cst_today: date, force_refetch: bool = False) -> tuple[dict[str, dict], date]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"{st['id']}.json"
    ckpt_file = CACHE_DIR / f"{st['id']}.checkpoints.json"

    cached_days: dict[str, dict] = {}
    if cache_file.is_file() and not force_refetch:
        try:
            cached_days = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            cached_days = {}

    checkpoints: dict[str, dict] = {}
    if ckpt_file.is_file() and not force_refetch:
        try:
            checkpoints = json.loads(ckpt_file.read_text(encoding="utf-8"))
        except Exception:
            checkpoints = {}

    era5_cutoff = cst_today - timedelta(days=6)
    chunks = decade_chunks(start_year, era5_cutoff)

    for label, c_start, c_end in chunks:
        # Check if chunk is already satisfied in cached_days
        has_start = c_start in cached_days
        has_end = c_end in cached_days
        if not force_refetch and has_start and has_end and checkpoints.get(label, {}).get("end") == c_end:
            print(f"    - [{st['id']}] chunk {label} ({c_start}..{c_end}) already cached, skipping.", flush=True)
            continue

        # If partially cached (e.g., 2017..2026 already in cache), only fetch the missing sub-range!
        fetch_s, fetch_e = c_start, c_end
        if not force_refetch and cached_days:
            existing_in_chunk = [k for k in cached_days.keys() if c_start <= k <= c_end]
            if existing_in_chunk:
                min_ex, max_ex = min(existing_in_chunk), max(existing_in_chunk)
                # Verify contiguous count roughly matches span
                span_expected = (date.fromisoformat(max_ex) - date.fromisoformat(min_ex)).days + 1
                if len(existing_in_chunk) >= span_expected - 2:
                    if min_ex == c_start and max_ex < c_end:
                        fetch_s = (date.fromisoformat(max_ex) + timedelta(days=1)).isoformat()
                    elif max_ex == c_end and min_ex > c_start:
                        fetch_e = (date.fromisoformat(min_ex) - timedelta(days=1)).isoformat()
                    elif min_ex == c_start and max_ex == c_end:
                        checkpoints[label] = {"start": c_start, "end": c_end, "days": len(existing_in_chunk)}
                        ckpt_file.write_text(json.dumps(checkpoints, indent=2), encoding="utf-8")
                        print(f"    - [{st['id']}] chunk {label} ({c_start}..{c_end}) verified from existing cache ({len(existing_in_chunk)} days).", flush=True)
                        continue

        print(f"    - [{st['id']}] fetching chunk {label}: {fetch_s} .. {fetch_e}", flush=True)
        fetched = fetch_archive_span(st, fetch_s, fetch_e, sleep_sec=0.45)
        cached_days.update(fetched)

        # Persist checkpoint immediately after each decade chunk for crash/rate-limit resume!
        final_only = {k: v for k, v in sorted(cached_days.items()) if k <= era5_cutoff.isoformat()}
        cache_file.write_text(json.dumps(final_only, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        chunk_count = sum(1 for k in final_only if c_start <= k <= c_end)
        checkpoints[label] = {"start": c_start, "end": c_end, "days": chunk_count}
        ckpt_file.write_text(json.dumps(checkpoints, indent=2), encoding="utf-8")
        cached_days = final_only

    # Also attach recent_obs + forecast_14d so latest.json stays completely fresh
    fc_params = urllib.parse.urlencode({
        "latitude": st["lat"],
        "longitude": st["lon"],
        "daily": DAILY_VARS,
        "past_days": 8,
        "forecast_days": 14,
        "timezone": "Asia/Shanghai",
    })
    fc_data = http_get_json(f"https://api.open-meteo.com/v1/forecast?{fc_params}")
    fc_days = parse_daily_block(fc_data)
    fc_dates = sorted(fc_days.keys())
    inferred_today = date.fromisoformat(fc_dates[8]) if len(fc_dates) >= 9 else cst_today

    merged = dict(cached_days)
    for d_key, vals in fc_days.items():
        d_obj = date.fromisoformat(d_key)
        if d_key in merged and merged[d_key].get("tier") == "era5_final":
            continue
        vals["tier"] = "recent_obs" if d_obj < inferred_today else "forecast_14d"
        merged[d_key] = vals

    return dict(sorted(merged.items())), inferred_today


def main() -> int:
    parser = argparse.ArgumentParser(description="One-time / manual decade-chunked 35+ year ERA5 backfill (1991-present).")
    parser.add_argument("--start-year", type=int, default=1991)
    parser.add_argument("--force", action="store_true", help="Ignore local decade checkpoints and refetch all chunks.")
    args = parser.parse_args()

    cst_now = datetime.now(timezone(timedelta(hours=8)))
    cst_today = cst_now.date()
    WEATHER_DIR.mkdir(parents=True, exist_ok=True)
    prior_csv = load_existing_monthly_csv()

    results_by_id: dict[str, dict[str, dict]] = {}
    inferred_dates: list[date] = []
    extremes_stations: list[dict] = []

    total_daily_records = 0
    for idx, st in enumerate(STATIONS, 1):
        print(f"[{idx}/{len(STATIONS)}] Backfilling 1991–present ERA5 for {st['name']} ({st['id']})...", flush=True)
        merged_days, inf_today = backfill_station_35y(st, args.start_year, cst_today, force_refetch=args.force)
        results_by_id[st["id"]] = merged_days
        inferred_dates.append(inf_today)
        ext = extract_station_extremes(st, merged_days)
        extremes_stations.append(ext)
        total_daily_records += ext["dailyObsCount"]

    ref_today = min(inferred_dates) if inferred_dates else cst_today
    stations_out = []
    all_csv_rows: list[list] = []
    clim_labels: set[str] = set()
    for st in STATIONS:
        st_obj, rows, c_lbl = build_station_analytics(
            st,
            results_by_id[st["id"]],
            ref_today,
            prior_monthly=prior_csv.get(st["id"]),
        )
        stations_out.append(st_obj)
        all_csv_rows.extend(rows)
        clim_labels.add(c_lbl)

    active_clim = "1991-2020 WMO 30-year ERA5 standard" if "1991-2020 WMO 30-year ERA5 standard" in clim_labels else next(iter(clim_labels), "2018-2025 recent baseline")
    write_weather_outputs(stations_out, all_csv_rows, cst_now, ref_today, active_clim)

    extremes_payload = {
        "schemaVersion": 1,
        "updatedAt": cst_now.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "referenceDate": ref_today.isoformat(),
        "source": "Open-Meteo Historical Weather API (ECMWF ERA5 / ERA5-Land, 1991–present daily reanalysis)",
        "climatologyBaseline": active_clim,
        "chunkStrategy": ["1991-2000", "2001-2010", "2011-2020", "2021-present"],
        "stationCount": len(extremes_stations),
        "totalStationDailyObs": total_daily_records,
        "monthlyCsvRowCount": len(all_csv_rows),
        "stations": extremes_stations,
    }
    EXTREMES_JSON.write_text(json.dumps(extremes_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(
        f"35+ year ERA5 backfill complete: {total_daily_records:,} station-day observations across "
        f"{len(extremes_stations)} stations -> {len(all_csv_rows):,} station-months ({active_clim})."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
