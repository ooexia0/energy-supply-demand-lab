"""Check the packaged atlas, 18 multi-year (2025–2026) grid curves, global Data Center load, global HVAC cooling/heating load, and World Energy & Electrification datasets."""
import csv
import io
import json
import math
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile
from zoneinfo import ZoneInfo

DATA = Path(__file__).resolve().parents[1] / "assets" / "public-data"

EXPECTED_IDS = {
    "caiso", "pjm", "pjm_dom", "ercot", "miso", "isone", "nyiso", "bpa",
    "smard", "rte", "neso", "ree", "terna", "elia", "svk",
    "tepco", "aemo", "aemo_vic",
}


def read(path):
    return json.loads((DATA / path).read_text(encoding="utf-8"))


def atlas():
    geo = read("china-areas.json")
    shapes = {f["code"] for f in geo["features"] if f["d"].startswith("M")}
    assert len(shapes) == 35 and {"sea", "71", "81", "82"} <= shapes
    for freq, item in read("generation.json")["frequencies"].items():
        periods = item["periods"]
        assert periods == sorted(set(periods))
        assert {"total", "hydro", "wind", "solar", "coalpower", "nuclear"} == set(item["metrics"])
        assert len(item["metrics"]["total"]) == 31
        for group in item["metrics"].values():
            for code, values in group.items():
                assert code in shapes and len(values) == len(periods)
                assert all(v is None or math.isfinite(v) for v in values)
        print(freq, periods[0], periods[-1], len(item["metrics"]["total"]))


def curves():
    manifest = read("manifest.json")
    inventory = manifest["series"]
    assert {s["id"] for s in inventory} == EXPECTED_IDS, f"Got IDs: {[s['id'] for s in inventory]}"
    assert manifest.get("years") == [2025, 2026]

    for s in inventory:
        assert s.get("region") in {"北美", "欧洲", "亚太"}
        assert s.get("years") == [2025, 2026]
        assert s["peakMW"] >= s["avgMW"] >= s["minMW"] > 0
        zone = ZoneInfo(s["zone"])
        months_2025 = [m for m in s["months"] if m["id"].startswith("2025-")]
        months_2026 = [m for m in s["months"] if m["id"].startswith("2026-")]
        assert len(months_2025) == 12
        assert len(months_2026) >= 11, f"{s['id']} 2026 months only {len(months_2026)}"

        total_count = total_missing = 0
        last_global = None

        for y_str, y_months in (("2025", months_2025), ("2026", months_2026)):
            y_meta = s["byYear"][y_str]
            y_count = y_missing = 0
            with ZipFile(DATA / y_meta["download"]) as packed:
                assert len(packed.namelist()) == 1 and not packed.testzip()
                with packed.open(packed.namelist()[0]) as raw:
                    records = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"))
                    for idx_m, month in enumerate(y_months):
                        data = read(f'curves/{s["id"]}/{month["id"]}.json')
                        assert data["start"] == month["start"] and data["step"] == s["step"]
                        assert len(data["values"]) == month["expected"]
                        observed = sum(v is not None for v in data["values"])
                        assert observed == month["count"]
                        if not month.get("partial"):
                            assert observed >= month["expected"] * 0.80, f'{s["id"]} {month["id"]} {observed}/{month["expected"]}'
                        else:
                            assert idx_m == len(y_months) - 1 and observed >= 1
                        y_count += observed
                        y_missing += month["expected"] - observed
                        for i, value in enumerate(data["values"]):
                            t = data["start"] + i * s["step"]
                            assert last_global is None or t == last_global + s["step"]
                            last_global = t
                            row = next(records)
                            utc = datetime.fromisoformat(row["UTC"])
                            local = datetime.fromisoformat(row["local_time_with_offset"])
                            assert utc.timestamp() == t and local == utc
                            assert local.utcoffset() == utc.astimezone(zone).utcoffset()
                            assert local.strftime("%Y-%m") == month["id"]
                            assert row["operator"] == s["id"] and row["source_field"] == s["field"]
                            assert (float(row["demand_MW"]) if row["demand_MW"] else None) == value
                    assert next(records, None) is None
            assert (y_count, y_missing) == (y_meta["count"], y_meta["missing"])
            total_count += y_count
            total_missing += y_missing

        assert (total_count, total_missing) == (s["count"], s["missing"])
        y25, y26 = s["byYear"]["2025"], s["byYear"]["2026"]
        print(
            f'{s["id"]:9s} [{s["region"]} · {s["step"]//60:2d}m] '
            f'2025={y25["count"]:6d} (peak {y25["peakMW"]:8.1f}) | '
            f'2026={y26["count"]:6d} through {y26["latestLocal"]} (peak {y26["peakMW"]:8.1f} on {y26["peakDate"]})'
        )


def datacenters():
    dc = read("datacenter-load.json")
    profiles = dc.get("profiles", [])
    assert len(profiles) == 9, f"Expected 9 DC profiles, got {len(profiles)}"
    assert {p["region"] for p in profiles} == {"国内", "东南亚", "欧美"}
    for p in profiles:
        for sk in ("summer", "winter"):
            sv = p["seasons"][sk]
            assert len(sv["points"]) >= 160
            assert sv["peakMW"] >= sv["avgMW"] >= sv["minMW"] > 0
            assert 1.0 <= sv["avgPue"] <= 3.5
    assert len(dc.get("irelandCSO", {}).get("quarters", [])) >= 40
    assert len(dc.get("regionalBuildout", {}).get("markets", [])) == 7
    assert (DATA / "datacenter-profiles.csv").is_file()
    print(f"datacenters: {len(profiles)} profiles, {len(dc['irelandCSO']['quarters'])} Ireland CSO quarters, {len(dc['openDatasets'])} open repositories verified")


def hvac_loads():
    hv = read("hvac-load.json")
    profiles = hv.get("profiles", [])
    assert len(profiles) == 10, f"Expected 10 HVAC profiles, got {len(profiles)}"
    assert {p["region"] for p in profiles} == {"国内", "东南亚", "欧美"}
    for p in profiles:
        for sk in ("summer", "winter"):
            sv = p["seasons"][sk]
            assert len(sv["points"]) == 168, f"{p['id']} {sk} has {len(sv['points'])} points"
            assert len(sv["diurnal24"]) == 24
            assert sv["peakTotal"] >= sv["avgTotal"] >= sv["minTotal"] > 0
            assert sv["peakHvac"] >= sv["avgHvac"] >= 0
    vcurves = hv.get("gridSensitivity", [])
    assert {v["id"] for v in vcurves} == {"ercot", "rte", "tepco", "caiso"}
    assert len(hv.get("chinaBenchmarks", [])) >= 5
    assert len(hv.get("openDatasets", [])) >= 14
    assert (DATA / "hvac-profiles.csv").is_file()
    print(f"hvac-load: {len(profiles)} profiles, {len(vcurves)} empirical V-curves, {len(hv['openDatasets'])} open repositories verified")


def world_energy():
    we = read("world-energy.json")
    years = we.get("years", [])
    er_years = we.get("electrificationYears", [])
    assert years == list(range(2010, 2026)), f"Unexpected years: {years}"
    assert er_years == list(range(2000, 2026)), f"Unexpected electrificationYears: {er_years}"
    econs = we.get("economies", [])
    assert len(econs) == 35, f"Expected 35 economies, got {len(econs)}"
    ids = {e["id"] for e in econs}
    assert {"CHN", "USA", "IND", "JPN", "DEU", "FRA", "GBR", "RUS", "SAU", "IDN", "VNM", "MYS", "SGP", "WRL", "EU", "ASEAN"} <= ids
    n_primary_2025 = 0
    n_monthly_2026 = 0
    n_tfec_2025 = 0
    for e in econs:
        snap = e["snapshot"]
        assert snap["genTWh"] is not None and snap["genTWh"] > 0, f"{e['id']} missing genTWh"
        assert len(e["elecAnnual"]["gen"]) == len(years)
        assert len(e["primaryAnnual"]["total"]) == len(years)
        assert len(e["electrification"]["tfecPct"]) == len(er_years)
        if snap["tfecElecPct"] is not None and 5.0 <= snap["tfecElecPct"] <= 70.0:
            n_tfec_2025 += 1
        if snap["primaryYear"] == 2025 and snap["totalEnergyTWh"]:
            n_primary_2025 += 1
        if snap["latestMonth"] and snap["latestMonth"].startswith("2026-"):
            n_monthly_2026 += 1
    assert n_tfec_2025 == 35, f"Expected 35 economies with TFEC electrification rate, got {n_tfec_2025}"
    assert len(we.get("sectoralBenchmarks", [])) >= 10
    assert n_primary_2025 >= 30, f"Only {n_primary_2025} economies have 2025 primary energy"
    assert n_monthly_2026 >= 28, f"Only {n_monthly_2026} economies have 2026 monthly electricity"
    assert (DATA / "world-energy-summary.csv").is_file()
    assert (DATA / "world-electrification.csv").is_file()
    print(f"world-energy: {len(econs)} economies ({n_tfec_2025}/35 with 2000–2025 TFEC electrification, {len(we['sectoralBenchmarks'])} sectoral benchmarks)")


def electricity_demand():
    ed = read("electricity-demand.json")
    g = ed["global"]
    cn = ed["china"]
    assert g["years"] == list(range(2000, 2026))
    assert len(g["economies"]) == 35
    n_m26 = 0
    for e in g["economies"]:
        s = e["snapshot"]
        assert s["demandTWh"] and s["demandTWh"] > 0, f"{e['id']} missing demandTWh"
        assert len(e["annual"]["demand"]) == 26
        if (s.get("latestMonth") or "").startswith("2026-"):
            n_m26 += 1
    assert n_m26 >= 30, f"Only {n_m26} economies have 2026 monthly demand"
    assert len(g["sectoralStructure"]) >= 10

    assert cn["annualYears"] == list(range(2007, 2026))
    assert len(cn["monthlyPeriods2006_2023"]) == 214
    provs = cn["provinces"]
    assert len(provs) == 31
    sum_2025 = sum(p["snapshot"]["demand2025"] for p in provs)
    assert abs(sum_2025 - 103682.0) < 1.0, f"31-province 2025 sum {sum_2025} != 103682"
    for p in provs:
        assert len(p["annualDemand"]) == 19
        assert len(p["monthly2006_2023"]) == 214
        assert p["snapshot"]["perCapitaKWh"] > 1000
        assert p["snapshot"]["cagr14thFypPct"] is not None
    assert (DATA / "world-electricity-demand.csv").is_file()
    assert (DATA / "china-provincial-demand.csv").is_file()
    print(f"electricity-demand: 35 global economies ({n_m26} with 2026 monthly), 31 China provinces (2025 sum={sum_2025:.2f} 亿kWh) verified")


if __name__ == "__main__":
    atlas()
    curves()
    datacenters()
    hvac_loads()
    world_energy()
    electricity_demand()
