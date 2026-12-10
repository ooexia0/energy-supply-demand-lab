"""Synchronize daily & monthly weather, degree-days (CDD/HDD), and hydropower basin precipitation via Open-Meteo.

Implements the three-segment seamless series without API keys:
1. Historical finalized segment (<= T-6): Open-Meteo Historical Archive API (ERA5-Land / ERA5 reanalysis).
2. Recent assimilated observation segment (T-5 .. T-1): Open-Meteo Forecast API (past_days=8).
3. 14-day operational forecast segment (T .. T+13): Open-Meteo Forecast API (forecast_days=14).

Batch 6 upgrade:
- Preserves any pre-start_year (e.g., 1991–2016) historical records in both local `archive-cache/` and committed
  `data/weather/monthly-degree-days.csv` so daily lightweight incremental runs (`--start-year 2017`) never truncate
  the 35+ year (1991–present) series.
- Computes monthly temperature and precipitation anomalies against the WMO standard 30-year baseline (`1991–2020`)
  whenever 1991–2020 monthly history is available (falling back to 2018–2025 only if pre-2017 data is absent).

Outputs:
- data/weather/latest.json: Station metadata, 2017-present monthly CDD/HDD/temp/precipitation anomalies (referenced
  to 1991–2020 normals), recent 45-day daily observations + 14-day ahead forecast with explicit tier tags.
- data/weather/monthly-degree-days.csv: UTF-8-BOM researcher-ready monthly table across all 14 stations (1991-present).
"""
from __future__ import annotations

import argparse
import csv
import json
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"
ROOT = Path(__file__).resolve().parents[1]
WEATHER_DIR = ROOT / "data" / "weather"
CACHE_DIR = WEATHER_DIR / "archive-cache"
CSV_PATH = WEATHER_DIR / "monthly-degree-days.csv"

DAILY_VARS = ",".join([
    "temperature_2m_mean",
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_sum",
    "shortwave_radiation_sum",
    "wind_speed_10m_max",
])

STATIONS = [
    # 南方五省区核心负荷中心
    {"id": "guangzhou", "name": "广州", "province": "广东", "group": "south_load", "role": "南方受端核心负荷中心", "lat": 23.1291, "lon": 113.2644, "entityId": "REG-CN-GD"},
    {"id": "nanning", "name": "南宁", "province": "广西", "group": "south_load", "role": "广西负荷中心", "lat": 22.8170, "lon": 108.3665, "entityId": "REG-CN-GX"},
    {"id": "kunming", "name": "昆明", "province": "云南", "group": "south_load", "role": "云南高原负荷中心", "lat": 25.0389, "lon": 102.7183, "entityId": "REG-CN-YN"},
    {"id": "guiyang", "name": "贵阳", "province": "贵州", "group": "south_load", "role": "贵州冬夏双峰负荷中心", "lat": 26.6470, "lon": 106.6302, "entityId": "REG-CN-GZ"},
    {"id": "haikou", "name": "海口", "province": "海南", "group": "south_load", "role": "海南常年降温负荷中心", "lat": 20.0440, "lon": 110.1999, "entityId": "REG-CN-HI"},
    # 全国重点对标负荷中心
    {"id": "nanjing", "name": "南京", "province": "江苏", "group": "national_load", "role": "长三角江苏制造业负荷中心", "lat": 32.0603, "lon": 118.7969, "entityId": "REG-CN-JS"},
    {"id": "hangzhou", "name": "杭州", "province": "浙江", "group": "national_load", "role": "长三角浙江负荷中心", "lat": 30.2741, "lon": 120.1551, "entityId": "REG-CN-ZJ"},
    {"id": "jinan", "name": "济南", "province": "山东", "group": "national_load", "role": "华北山东夏冷冬暖负荷中心", "lat": 36.6512, "lon": 117.1201, "entityId": "REG-CN-SD"},
    {"id": "shanghai", "name": "上海", "province": "上海", "group": "national_load", "role": "华东高密度商业与工业负荷中心", "lat": 31.2304, "lon": 121.4737, "entityId": "REG-CN-SH"},
    {"id": "beijing", "name": "北京", "province": "北京", "group": "national_load", "role": "京津冀冬季电采暖与夏季降温中心", "lat": 39.9042, "lon": 116.4074, "entityId": "REG-CN-BJ"},
    # 西电东送四大重点水电流域控制代表区
    {"id": "basin_lancang", "name": "澜沧江流域(景洪控制区)", "province": "云南", "group": "hydro_basin", "role": "滇电外送主力梯级水电流域代表区", "lat": 22.0088, "lon": 100.7971, "entityId": "REG-BASIN-LANCANG"},
    {"id": "basin_jinsha", "name": "金沙江下游(攀枝花控制区)", "province": "云南/四川", "group": "hydro_basin", "role": "金沙江干流巨型水电送端来水代表区", "lat": 26.5823, "lon": 101.7186, "entityId": "REG-BASIN-JINSHA"},
    {"id": "basin_hongshui", "name": "红水河流域(天生桥/百色区)", "province": "广西/贵州", "group": "hydro_basin", "role": "南网西电东送南通道红水河梯级流域", "lat": 23.9022, "lon": 106.6183, "entityId": "REG-BASIN-HONGSHUI"},
    {"id": "basin_wujiang", "name": "乌江流域(构皮滩/遵义区)", "province": "贵州", "group": "hydro_basin", "role": "黔电水火互济主力乌江梯级水电流域", "lat": 27.7257, "lon": 106.9272, "entityId": "REG-BASIN-WUJIANG"},
]


def http_get_json(url: str, retries: int = 6) -> dict:
    for attempt in range(retries):
        req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            if exc.code == 429 and attempt < retries - 1:
                time.sleep(6.0 * (attempt + 1))
                continue
            if attempt == retries - 1:
                raise
            time.sleep(2.0 * (attempt + 1))
        except Exception:
            if attempt == retries - 1:
                raise
            time.sleep(2.0 * (attempt + 1))
    return {}


def parse_daily_block(payload: dict) -> dict[str, dict]:
    daily = payload.get("daily") or {}
    times = daily.get("time") or []
    t_mean = daily.get("temperature_2m_mean") or []
    t_max = daily.get("temperature_2m_max") or []
    t_min = daily.get("temperature_2m_min") or []
    precip = daily.get("precipitation_sum") or []
    rad = daily.get("shortwave_radiation_sum") or []
    wind = daily.get("wind_speed_10m_max") or []

    out: dict[str, dict] = {}
    for i, day_str in enumerate(times):
        tm = t_mean[i] if i < len(t_mean) else None
        tx = t_max[i] if i < len(t_max) else None
        tn = t_min[i] if i < len(t_min) else None
        if tm is None and tx is not None and tn is not None:
            tm = round((tx + tn) / 2.0, 2)
        if tm is None:
            continue
        pr = precip[i] if i < len(precip) and precip[i] is not None else 0.0
        rd = rad[i] if i < len(rad) and rad[i] is not None else None
        wd = wind[i] if i < len(wind) and wind[i] is not None else None
        out[day_str] = {
            "tMean": round(float(tm), 2),
            "tMax": round(float(tx), 2) if tx is not None else round(float(tm), 2),
            "tMin": round(float(tn), 2) if tn is not None else round(float(tm), 2),
            "precipMm": round(float(pr), 2),
            "solarMj": round(float(rd), 2) if rd is not None else None,
            "windMaxKmh": round(float(wd), 1) if wd is not None else None,
        }
    return out


def fetch_archive_span(st: dict, span_start: str, span_end: str, sleep_sec: float = 0.8) -> dict[str, dict]:
    if span_start > span_end:
        return {}
    time.sleep(sleep_sec)
    params = urllib.parse.urlencode({
        "latitude": st["lat"],
        "longitude": st["lon"],
        "start_date": span_start,
        "end_date": span_end,
        "daily": DAILY_VARS,
        "timezone": "Asia/Shanghai",
    })
    arch_data = http_get_json(f"https://archive-api.open-meteo.com/v1/archive?{params}")
    parsed = parse_daily_block(arch_data)
    for vals in parsed.values():
        vals["tier"] = "era5_final"
    return parsed


def load_existing_monthly_csv() -> dict[str, dict[str, dict]]:
    """Read previously committed monthly-degree-days.csv so incremental runs never drop pre-2017 backfilled history."""
    by_station: dict[str, dict[str, dict]] = defaultdict(dict)
    if not CSV_PATH.is_file():
        return by_station
    try:
        rows = list(csv.DictReader(CSV_PATH.read_text(encoding="utf-8-sig").splitlines()))
    except Exception:
        return by_station
    for r in rows:
        sid = (r.get("station_id") or "").strip()
        ym = (r.get("year_month") or "").strip()
        if not sid or not ym:
            continue
        sol_raw = (r.get("solar_mj_m2_avg") or "").strip()
        by_station[sid][ym] = {
            "ym": ym,
            "days": int(float(r.get("observed_days") or 30)),
            "tMean": round(float(r.get("t_mean_c") or 0.0), 2),
            "tMax": round(float(r.get("t_max_c") or 0.0), 2),
            "tMin": round(float(r.get("t_min_c") or 0.0), 2),
            "cdd24": round(float(r.get("cdd24") or 0.0), 1),
            "cdd26": round(float(r.get("cdd26") or 0.0), 1),
            "hdd18": round(float(r.get("hdd18") or 0.0), 1),
            "precipMm": round(float(r.get("precip_mm") or 0.0), 1),
            "solarMjAvg": round(float(sol_raw), 2) if sol_raw != "" else None,
        }
    return by_station


def fetch_station(st: dict, start_year: int, cst_today: date) -> tuple[str, dict[str, dict], date]:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file = CACHE_DIR / f"{st['id']}.json"
    cached_days: dict[str, dict] = {}
    if cache_file.is_file():
        try:
            cached_days = json.loads(cache_file.read_text(encoding="utf-8"))
        except Exception:
            cached_days = {}

    era5_cutoff = cst_today - timedelta(days=6)
    start_date_str = f"{start_year}-01-01"

    if cached_days:
        earliest_cached = min(cached_days.keys())
        if start_date_str < earliest_cached:
            backfill_end = (date.fromisoformat(earliest_cached) - timedelta(days=1)).isoformat()
            cached_days.update(fetch_archive_span(st, start_date_str, backfill_end))
        latest_cached = max(cached_days.keys())
        if latest_cached < era5_cutoff.isoformat():
            inc_start = max(date.fromisoformat(start_date_str), date.fromisoformat(latest_cached) - timedelta(days=10))
            cached_days.update(fetch_archive_span(st, inc_start.isoformat(), era5_cutoff.isoformat()))
    else:
        cached_days.update(fetch_archive_span(st, start_date_str, era5_cutoff.isoformat()))

    # CRITICAL: Preserve any pre-start_year (e.g. 1991-2016) backfilled records already present in archive-cache!
    final_only = {k: v for k, v in sorted(cached_days.items()) if k <= era5_cutoff.isoformat()}
    cache_file.write_text(json.dumps(final_only, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    time.sleep(0.25)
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
    inferred_today = cst_today
    if len(fc_dates) >= 9:
        inferred_today = date.fromisoformat(fc_dates[8])

    merged = dict(final_only)
    for d_key, vals in fc_days.items():
        d_obj = date.fromisoformat(d_key)
        if d_key in merged and merged[d_key].get("tier") == "era5_final":
            continue
        vals["tier"] = "recent_obs" if d_obj < inferred_today else "forecast_14d"
        merged[d_key] = vals

    return st["id"], dict(sorted(merged.items())), inferred_today


def build_station_analytics(
    st: dict,
    days: dict[str, dict],
    ref_today: date,
    prior_monthly: dict[str, dict] | None = None,
    latest_json_min_ym: str = "2017-01",
) -> tuple[dict, list[list], str]:
    by_ym: dict[str, list[tuple[str, dict]]] = defaultdict(list)
    for d_key, rec in days.items():
        if rec["tier"] == "forecast_14d":
            continue
        by_ym[d_key[:7]].append((d_key, rec))

    # Build raw monthly aggregates from daily data first
    raw_monthly: dict[str, dict] = {}
    if prior_monthly:
        for ym, pm in prior_monthly.items():
            raw_monthly[ym] = dict(pm)

    for ym in sorted(by_ym.keys()):
        entries = by_ym[ym]
        n_days = len(entries)
        # Do not let a partial edge month from incremental cache overwrite a full 28-31 day committed historical month
        if ym in raw_monthly and ym < latest_json_min_ym and n_days < 25 and raw_monthly[ym]["days"] >= 28:
            continue
        t_avg = round(sum(x[1]["tMean"] for x in entries) / n_days, 2)
        t_max = round(max(x[1]["tMax"] for x in entries), 2)
        t_min = round(min(x[1]["tMin"] for x in entries), 2)
        cdd24 = round(sum(max(0.0, x[1]["tMean"] - 24.0) for x in entries), 1)
        cdd26 = round(sum(max(0.0, x[1]["tMean"] - 26.0) for x in entries), 1)
        hdd18 = round(sum(max(0.0, 18.0 - x[1]["tMean"]) for x in entries), 1)
        precip = round(sum(x[1]["precipMm"] for x in entries), 1)
        sol_vals = [x[1]["solarMj"] for x in entries if x[1]["solarMj"] is not None]
        solar_avg = round(sum(sol_vals) / len(sol_vals), 2) if sol_vals else None
        raw_monthly[ym] = {
            "ym": ym,
            "days": n_days,
            "tMean": t_avg,
            "tMax": t_max,
            "tMin": t_min,
            "cdd24": cdd24,
            "cdd26": cdd26,
            "hdd18": hdd18,
            "precipMm": precip,
            "solarMjAvg": solar_avg,
        }

    # Prefer WMO standard 30-year baseline (1991-2020) when >= 20 years per month are available
    wmo_temp: dict[str, list[float]] = defaultdict(list)
    wmo_prec: dict[str, list[float]] = defaultdict(list)
    recent_temp: dict[str, list[float]] = defaultdict(list)
    recent_prec: dict[str, list[float]] = defaultdict(list)
    for ym, rec in raw_monthly.items():
        if rec["days"] < 25:
            continue
        yr = int(ym[:4])
        mm = ym[5:7]
        if 1991 <= yr <= 2020:
            wmo_temp[mm].append(rec["tMean"])
            wmo_prec[mm].append(rec["precipMm"])
        if 2018 <= yr <= 2025:
            recent_temp[mm].append(rec["tMean"])
            recent_prec[mm].append(rec["precipMm"])

    use_wmo_30y = all(len(wmo_temp.get(f"{m:02d}", [])) >= 20 for m in range(1, 13))
    clim_temp = wmo_temp if use_wmo_30y else recent_temp
    clim_prec = wmo_prec if use_wmo_30y else recent_prec
    clim_label = "1991-2020 WMO 30-year ERA5 standard" if use_wmo_30y else "2018-2025 recent baseline"

    monthly_rows = []
    csv_rows = []
    for ym in sorted(raw_monthly.keys()):
        rec = raw_monthly[ym]
        mm = ym[5:7]
        n_days = rec["days"]
        t_avg = rec["tMean"]
        t_max = rec["tMax"]
        t_min = rec["tMin"]
        cdd24 = rec["cdd24"]
        cdd26 = rec["cdd26"]
        hdd18 = rec["hdd18"]
        precip = rec["precipMm"]
        solar_avg = rec["solarMjAvg"]

        base_t = sum(clim_temp[mm]) / len(clim_temp[mm]) if clim_temp[mm] else t_avg
        base_p = sum(clim_prec[mm]) / len(clim_prec[mm]) if clim_prec[mm] else precip
        t_anom = round(t_avg - base_t, 2)
        days_in_ref = 30.0
        scaled_p = precip * (days_in_ref / n_days) if n_days < 25 else precip
        p_anom_pct = round(((scaled_p - base_p) / base_p) * 100.0, 1) if base_p > 5.0 else 0.0

        row_obj = {
            "ym": ym,
            "days": n_days,
            "tMean": t_avg,
            "tAnom": t_anom,
            "tMax": t_max,
            "tMin": t_min,
            "cdd24": cdd24,
            "cdd26": cdd26,
            "hdd18": hdd18,
            "precipMm": precip,
            "precipAnomPct": p_anom_pct,
            "solarMjAvg": solar_avg,
            "partial": n_days < 27,
        }
        if ym >= latest_json_min_ym:
            monthly_rows.append(row_obj)
        csv_rows.append([
            st["id"], st["name"], st["province"], st["group"], ym, n_days,
            t_avg, t_anom, t_max, t_min, cdd24, cdd26, hdd18, precip, p_anom_pct, solar_avg if solar_avg is not None else "",
        ])

    window_start = (ref_today - timedelta(days=45)).isoformat()
    recent_daily = []
    fc_cdd26 = 0.0
    fc_hdd18 = 0.0
    fc_precip = 0.0
    fc_tmax = -999.0
    fc_tmin = 999.0
    for d_key, rec in days.items():
        if d_key < window_start:
            continue
        cdd_d = round(max(0.0, rec["tMean"] - 26.0), 2)
        hdd_d = round(max(0.0, 18.0 - rec["tMean"]), 2)
        recent_daily.append({
            "d": d_key,
            "tier": rec["tier"],
            "tMean": rec["tMean"],
            "tMax": rec["tMax"],
            "tMin": rec["tMin"],
            "cdd26": cdd_d,
            "hdd18": hdd_d,
            "precipMm": rec["precipMm"],
            "solarMj": rec["solarMj"],
            "windMaxKmh": rec["windMaxKmh"],
        })
        if rec["tier"] == "forecast_14d":
            fc_cdd26 += cdd_d
            fc_hdd18 += hdd_d
            fc_precip += rec["precipMm"]
            fc_tmax = max(fc_tmax, rec["tMax"])
            fc_tmin = min(fc_tmin, rec["tMin"])

    latest_obs = next((x for x in reversed(recent_daily) if x["tier"] != "forecast_14d"), None)
    station_obj = {
        **st,
        "climatologyBaseline": clim_label,
        "historicalStartYm": min(raw_monthly.keys()) if raw_monthly else latest_json_min_ym,
        "latestObsDate": latest_obs["d"] if latest_obs else "",
        "latestObsTemp": latest_obs["tMean"] if latest_obs else None,
        "forecast14dSummary": {
            "maxTemp": round(fc_tmax, 1) if fc_tmax > -900 else None,
            "minTemp": round(fc_tmin, 1) if fc_tmin < 900 else None,
            "sumCdd26": round(fc_cdd26, 1),
            "sumHdd18": round(fc_hdd18, 1),
            "sumPrecipMm": round(fc_precip, 1),
            "alertTag": (
                "高温降温负荷关注" if fc_tmax >= 35.0 or fc_cdd26 >= 25.0
                else ("寒潮采暖负荷关注" if fc_tmin <= 2.0 or fc_hdd18 >= 110.0 else "气温平稳")
            ),
        },
        "monthly": monthly_rows,
        "dailyWindow": recent_daily,
    }
    return station_obj, csv_rows, clim_label


def write_weather_outputs(
    stations_out: list[dict],
    all_csv_rows: list[list],
    cst_now: datetime,
    ref_today: date,
    clim_label: str,
) -> None:
    min_csv_ym = min((r[4] for r in all_csv_rows), default="1991-01")
    payload = {
        "schemaVersion": 2,
        "updatedAt": cst_now.strftime("%Y-%m-%dT%H:%M:%S+08:00"),
        "referenceDate": ref_today.isoformat(),
        "source": "Open-Meteo Historical Weather API (ECMWF ERA5 / ERA5-Land) + Open-Meteo 14-Day Forecast API",
        "sourceUrl": "https://open-meteo.com/en/docs/historical-weather-api",
        "license": "CC-BY 4.0",
        "climatologyBaseline": clim_label,
        "monthlyCsvSpan": f"{min_csv_ym}..{max((r[4] for r in all_csv_rows), default='')}",
        "monthlyCsvRowCount": len(all_csv_rows),
        "degreeDayThresholds": {
            "cdd24": "sum(max(0, T_mean - 24.0)) — 南方及全国舒适度制冷启动基准",
            "cdd26": "sum(max(0, T_mean - 26.0)) — 公共建筑空调控温与尖峰制冷基准",
            "hdd18": "sum(max(0, 18.0 - T_mean)) — 冬季采暖度日标准基准",
        },
        "tiers": {
            "era5_final": "ERA5-Land / ERA5 历史定版再分析实测（T-6日及以前）",
            "recent_obs": "近5日同化实况监测（T-5至T-1日）",
            "forecast_14d": "未来14日数值气象预报（T至T+13日，不计入历史月度实绩）",
        },
        "stations": stations_out,
    }

    out_json = WEATHER_DIR / "latest.json"
    out_json.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    with CSV_PATH.open("w", encoding="utf-8-sig", newline="") as f:
        writer = csv.writer(f)
        writer.writerow([
            "station_id", "station_name", "province", "group", "year_month", "observed_days",
            "t_mean_c", "t_anom_c", "t_max_c", "t_min_c", "cdd24", "cdd26", "hdd18",
            "precip_mm", "precip_anom_pct", "solar_mj_m2_avg",
        ])
        writer.writerows(all_csv_rows)


def main() -> int:
    parser = argparse.ArgumentParser(description="Sync Open-Meteo reanalysis + forecast weather and degree days.")
    parser.add_argument("--start-year", type=int, default=2017)
    args = parser.parse_args()

    cst_now = datetime.now(timezone(timedelta(hours=8)))
    cst_today = cst_now.date()
    WEATHER_DIR.mkdir(parents=True, exist_ok=True)

    prior_csv_by_station = load_existing_monthly_csv()

    results_by_id: dict[str, dict[str, dict]] = {}
    inferred_dates: list[date] = []
    for idx, st in enumerate(STATIONS, 1):
        print(f"[{idx}/{len(STATIONS)}] Syncing {st['name']} ({st['id']})...", flush=True)
        sid, merged_days, inf_today = fetch_station(st, args.start_year, cst_today)
        results_by_id[sid] = merged_days
        inferred_dates.append(inf_today)

    ref_today = min(inferred_dates) if inferred_dates else cst_today
    stations_out = []
    all_csv_rows: list[list] = []
    clim_labels: set[str] = set()
    for st in STATIONS:
        st_obj, rows, c_lbl = build_station_analytics(
            st,
            results_by_id[st["id"]],
            ref_today,
            prior_monthly=prior_csv_by_station.get(st["id"]),
        )
        stations_out.append(st_obj)
        all_csv_rows.extend(rows)
        clim_labels.add(c_lbl)

    active_clim = "1991-2020 WMO 30-year ERA5 standard" if "1991-2020 WMO 30-year ERA5 standard" in clim_labels else next(iter(clim_labels), "2018-2025 recent baseline")
    write_weather_outputs(stations_out, all_csv_rows, cst_now, ref_today, active_clim)

    print(
        f"Saved {WEATHER_DIR / 'latest.json'} ({len(stations_out)} stations, baseline={active_clim}) "
        f"and {CSV_PATH} ({len(all_csv_rows)} station-months)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
