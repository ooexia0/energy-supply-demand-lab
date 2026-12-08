"""Build global major countries primary energy & electricity panorama dataset (2010–2026)."""
import argparse
import csv
import io
import json
import math
import os
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
DEST = ROOT / "assets" / "public-data"
UA = os.environ.get(
    "PUBLIC_DATA_UA",
    "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)",
)

URL_OWID = "https://catalog.ourworldindata.org/energy/owid_energy/owid_energy.csv"
URL_EMBER_YEARLY = "https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_yearly_global.csv"
URL_EMBER_MONTHLY = "https://files.ember-energy.org/public-downloads/generation/outputs/release_generation_monthly_global.csv"

YEARS = list(range(2010, 2026))
YEAR_INDEX = {str(y): idx for idx, y in enumerate(YEARS)}

# (id, zh_name, en_name, region_group, is_aggregate, owid_match, ember_match, keywords)
ECONOMIES = [
    ("CHN", "中国", "China", "亚太与东亚", False, ("iso", "CHN"), ("iso", "CHN"), "中国 china 东亚 亚太 g20 金砖"),
    ("USA", "美国", "United States", "北美", False, ("iso", "USA"), ("iso", "USA"), "美国 usa us 北美 g7 g20 oecd"),
    ("IND", "印度", "India", "亚太与东亚", False, ("iso", "IND"), ("iso", "IND"), "印度 india 南亚 亚太 g20 金砖"),
    ("JPN", "日本", "Japan", "亚太与东亚", False, ("iso", "JPN"), ("iso", "JPN"), "日本 japan 东亚 亚太 g7 g20 oecd"),
    ("KOR", "韩国", "South Korea", "亚太与东亚", False, ("iso", "KOR"), ("iso", "KOR"), "韩国 korea 东亚 亚太 g20 oecd"),
    ("AUS", "澳大利亚", "Australia", "亚太与东亚", False, ("iso", "AUS"), ("iso", "AUS"), "澳大利亚 澳洲 australia 大洋洲 亚太 g20 oecd"),

    ("IDN", "印度尼西亚", "Indonesia", "东南亚", False, ("iso", "IDN"), ("iso", "IDN"), "印尼 印度尼西亚 indonesia 东南亚 东盟 asean g20"),
    ("VNM", "越南", "Vietnam", "东南亚", False, ("iso", "VNM"), ("iso", "VNM"), "越南 vietnam 东南亚 东盟 asean"),
    ("MYS", "马来西亚", "Malaysia", "东南亚", False, ("iso", "MYS"), ("iso", "MYS"), "马来西亚 大马 malaysia 柔佛 东南亚 东盟 asean"),
    ("THA", "泰国", "Thailand", "东南亚", False, ("iso", "THA"), ("iso", "THA"), "泰国 thailand 东南亚 东盟 asean"),
    ("SGP", "新加坡", "Singapore", "东南亚", False, ("iso", "SGP"), ("iso", "SGP"), "新加坡 singapore 东南亚 东盟 asean"),
    ("PHL", "菲律宾", "Philippines", "东南亚", False, ("iso", "PHL"), ("iso", "PHL"), "菲律宾 philippines 东南亚 东盟 asean"),

    ("CAN", "加拿大", "Canada", "北美", False, ("iso", "CAN"), ("iso", "CAN"), "加拿大 canada 北美 g7 g20 oecd"),
    ("MEX", "墨西哥", "Mexico", "北美", False, ("iso", "MEX"), ("iso", "MEX"), "墨西哥 mexico 北美 拉美 g20 oecd"),

    ("DEU", "德国", "Germany", "欧洲", False, ("iso", "DEU"), ("iso", "DEU"), "德国 germany 欧洲 欧盟 eu g7 g20 oecd"),
    ("FRA", "法国", "France", "欧洲", False, ("iso", "FRA"), ("iso", "FRA"), "法国 france 欧洲 欧盟 eu 核电 g7 g20 oecd"),
    ("GBR", "英国", "United Kingdom", "欧洲", False, ("iso", "GBR"), ("iso", "GBR"), "英国 uk britain 欧洲 g7 g20 oecd"),
    ("ITA", "意大利", "Italy", "欧洲", False, ("iso", "ITA"), ("iso", "ITA"), "意大利 italy 欧洲 欧盟 eu g7 g20 oecd"),
    ("ESP", "西班牙", "Spain", "欧洲", False, ("iso", "ESP"), ("iso", "ESP"), "西班牙 spain 欧洲 欧盟 eu oecd"),
    ("POL", "波兰", "Poland", "欧洲", False, ("iso", "POL"), ("iso", "POL"), "波兰 poland 欧洲 欧盟 eu 煤电 oecd"),
    ("NLD", "荷兰", "Netherlands", "欧洲", False, ("iso", "NLD"), ("iso", "NLD"), "荷兰 netherlands 欧洲 欧盟 eu ttf oecd"),
    ("SWE", "瑞典", "Sweden", "欧洲", False, ("iso", "SWE"), ("iso", "SWE"), "瑞典 sweden 北欧 欧洲 欧盟 eu 水电 核电 oecd"),
    ("NOR", "挪威", "Norway", "欧洲", False, ("iso", "NOR"), ("iso", "NOR"), "挪威 norway 北欧 欧洲 水电 天然气 oecd"),
    ("TUR", "土耳其", "Türkiye", "欧洲", False, ("iso", "TUR"), ("iso", "TUR"), "土耳其 turkey turkiye 欧亚 g20 oecd"),

    ("RUS", "俄罗斯", "Russia", "中东·欧亚·新兴", False, ("iso", "RUS"), ("iso", "RUS"), "俄罗斯 russia 欧亚 油气 煤炭 g20 金砖"),
    ("SAU", "沙特阿拉伯", "Saudi Arabia", "中东·欧亚·新兴", False, ("iso", "SAU"), ("iso", "SAU"), "沙特 saudi 中东 opec 产油国 g20"),
    ("ARE", "阿联酋", "United Arab Emirates", "中东·欧亚·新兴", False, ("iso", "ARE"), ("iso", "ARE"), "阿联酋 uae 迪拜 阿布扎比 中东 opec 金砖"),
    ("IRN", "伊朗", "Iran", "中东·欧亚·新兴", False, ("iso", "IRN"), ("iso", "IRN"), "伊朗 iran 中东 霍尔木兹 天然气 opec 金砖"),
    ("QAT", "卡塔尔", "Qatar", "中东·欧亚·新兴", False, ("iso", "QAT"), ("iso", "QAT"), "卡塔尔 qatar 中东 lng 液化天然气"),
    ("BRA", "巴西", "Brazil", "中东·欧亚·新兴", False, ("iso", "BRA"), ("iso", "BRA"), "巴西 brazil 拉美 南美 水电 深水油田 g20 金砖"),
    ("ZAF", "南非", "South Africa", "中东·欧亚·新兴", False, ("iso", "ZAF"), ("iso", "ZAF"), "南非 south africa 非洲 理查兹湾 煤炭 g20 金砖"),

    ("WRL", "全球合计", "World", "全球与区域组织", True, ("name", "World"), ("name", "World"), "全球 世界 world global 合计"),
    ("G20", "二十国集团（G20）", "G20", "全球与区域组织", True, ("name", "G20 (Ember)"), ("name", "G20"), "g20 二十国集团"),
    ("EU", "欧盟 27 国（EU）", "European Union (27)", "全球与区域组织", True, ("name", "European Union (27)"), ("name", "EU"), "欧盟 eu 欧洲联盟 27国"),
    ("ASEAN", "东盟十国（ASEAN）", "ASEAN", "全球与区域组织", True, ("name", "ASEAN (Ember)"), ("name", "ASEAN"), "东盟 asean 东南亚十国"),
]


def fnum(val, digits=2):
    if val is None or val == "":
        return None
    try:
        x = float(val)
        return round(x, digits) if math.isfinite(x) else None
    except ValueError:
        return None


def fetch_csv_stream(url, cache_dir=None, cache_name=None):
    if cache_dir and cache_name:
        cp = Path(cache_dir) / cache_name
        if cp.is_file():
            return cp.open("r", encoding="utf-8-sig", newline="")
    req = Request(url, headers={"User-Agent": UA})
    with urlopen(req, timeout=90) as resp:
        raw = resp.read().decode("utf-8-sig", errors="replace")
    if cache_dir and cache_name:
        Path(cache_dir).mkdir(parents=True, exist_ok=True)
        (Path(cache_dir) / cache_name).write_text(raw, encoding="utf-8")
    return io.StringIO(raw)


def empty_vec():
    return [None] * len(YEARS)


def parse_owid(cache_dir):
    owid_iso_map = {m[1]: eid for eid, *_, m, _, _ in ECONOMIES if m[0] == "iso"}
    owid_name_map = {m[1]: eid for eid, *_, m, _, _ in ECONOMIES if m[0] == "name"}

    store = {}
    for eid, *_ in ECONOMIES:
        store[eid] = {
            "total": empty_vec(),
            "perCapita": empty_vec(),
            "elecPerCapita": empty_vec(),
            "elecShare": empty_vec(),
            "fossilShare": empty_vec(),
            "lowCarbonShare": empty_vec(),
            "coal": empty_vec(),
            "oil": empty_vec(),
            "gas": empty_vec(),
            "nuclear": empty_vec(),
            "hydro": empty_vec(),
            "wind": empty_vec(),
            "solar": empty_vec(),
            "biofuels": empty_vec(),
            "coalProd": empty_vec(),
            "oilProd": empty_vec(),
            "gasProd": empty_vec(),
        }

    col_pairs = [
        ("total", "total_energy_twh", 2),
        ("perCapita", "total_energy_per_capita_kwh", 1),
        ("elecPerCapita", "electricity_generation_per_capita_kwh", 1),
        ("elecShare", "electricity_share_of_total_energy_pct", 2),
        ("fossilShare", "fossil_fuels_energy_share_pct", 2),
        ("lowCarbonShare", "low_carbon_energy_share_pct", 2),
        ("coal", "coal_energy_twh", 2),
        ("oil", "oil_energy_twh", 2),
        ("gas", "gas_energy_twh", 2),
        ("nuclear", "nuclear_energy_twh", 2),
        ("hydro", "hydro_energy_twh", 2),
        ("wind", "wind_energy_twh", 2),
        ("solar", "solar_energy_twh", 2),
        ("biofuels", "biofuels_energy_twh", 2),
        ("coalProd", "coal_production_twh", 2),
        ("oilProd", "oil_production_twh", 2),
        ("gasProd", "gas_production_twh", 2),
    ]

    with fetch_csv_stream(URL_OWID, cache_dir, "owid_energy_2026.csv") as fp:
        for row in csv.DictReader(fp):
            yr = row.get("year", "")
            idx = YEAR_INDEX.get(yr)
            if idx is None:
                continue
            iso = row.get("iso_code", "")
            nm = row.get("country", "")
            eid = owid_iso_map.get(iso) if iso else owid_name_map.get(nm)
            if not eid and nm in owid_name_map:
                eid = owid_name_map[nm]
            if not eid:
                continue
            rec = store[eid]
            for key, col, dg in col_pairs:
                v = fnum(row.get(col), dg)
                if v is not None:
                    rec[key][idx] = v
    return store


def parse_ember_yearly(cache_dir):
    em_iso_map = {m[1]: eid for eid, *_, _, m, _ in ECONOMIES if m[0] == "iso"}
    em_name_map = {m[1]: eid for eid, *_, _, m, _ in ECONOMIES if m[0] == "name"}

    fields = [
        "gen", "demand", "netImports", "coal", "gas", "otherFossil",
        "nuclear", "hydro", "wind", "solar", "bioenergy", "otherRenew", "clean",
        "cleanShare", "windSolarShare", "coalShare", "gasShare", "nuclearShare", "hydroShare",
        "emissions", "intensity",
        "capTotal", "capCoal", "capGas", "capOtherFossil", "capNuclear",
        "capHydro", "capWind", "capSolar", "capBio", "capOtherRenew", "capClean",
    ]
    store = {eid: {k: empty_vec() for k in fields} for eid, *_ in ECONOMIES}

    gen_map = {
        "Total generation": ("gen", None, "capTotal"),
        "Demand": ("demand", None, None),
        "Net imports": ("netImports", None, None),
        "Coal": ("coal", "coalShare", "capCoal"),
        "Gas": ("gas", "gasShare", "capGas"),
        "Other fossil": ("otherFossil", None, "capOtherFossil"),
        "Nuclear": ("nuclear", "nuclearShare", "capNuclear"),
        "Hydro": ("hydro", "hydroShare", "capHydro"),
        "Wind": ("wind", None, "capWind"),
        "Solar": ("solar", None, "capSolar"),
        "Bioenergy": ("bioenergy", None, "capBio"),
        "Other renewables": ("otherRenew", None, "capOtherRenew"),
        "Clean": ("clean", "cleanShare", "capClean"),
        "Wind and solar": (None, "windSolarShare", None),
    }

    with fetch_csv_stream(URL_EMBER_YEARLY, cache_dir, "ember_yearly.csv") as fp:
        for row in csv.DictReader(fp):
            idx = YEAR_INDEX.get(row.get("Year", ""))
            if idx is None:
                continue
            iso = row.get("ISO 3 code", "")
            area = row.get("Area", "")
            eid = em_iso_map.get(iso) if iso else em_name_map.get(area)
            if not eid:
                continue
            src = row.get("Electricity source", "")
            rec = store[eid]
            g_val = fnum(row.get("Generation (TWh)"), 2)
            sh_val = fnum(row.get("Share of generation (%)"), 2)
            cap_val = fnum(row.get("Capacity (GW)"), 2)

            if src in gen_map:
                gk, shk, capk = gen_map[src]
                if gk and g_val is not None:
                    rec[gk][idx] = g_val
                if shk and sh_val is not None:
                    rec[shk][idx] = sh_val
                if capk and cap_val is not None:
                    rec[capk][idx] = cap_val

            if src == "Total generation":
                em_val = fnum(row.get("Emissions (MtCO2e)"), 2)
                ci_val = fnum(row.get("Emissions intensity (gCO2e/kWh)"), 1)
                if em_val is not None:
                    rec["emissions"][idx] = em_val
                if ci_val is not None:
                    rec["intensity"][idx] = ci_val

    cap_part_keys = (
        "capCoal", "capGas", "capOtherFossil", "capNuclear",
        "capHydro", "capWind", "capSolar", "capBio", "capOtherRenew",
    )
    for eid, rec in store.items():
        prev_cap = None
        for i in range(len(YEARS)):
            if rec["capTotal"][i] is None:
                parts = [rec[k][i] for k in cap_part_keys if rec[k][i] is not None]
                s_cap = round(sum(parts), 2) if parts else None
                # Guard against partial 1-fuel preliminary releases (e.g. only bioenergy reported for latest year)
                if s_cap and len(parts) >= 4 and (prev_cap is None or s_cap >= prev_cap * 0.65):
                    rec["capTotal"][i] = s_cap
                else:
                    # Clear partial capacity components on incomplete year so stacked chart stays clean
                    for k in cap_part_keys + ("capClean",):
                        rec[k][i] = None
            if rec["capTotal"][i] is not None:
                prev_cap = rec["capTotal"][i]
                if rec["capClean"][i] is None:
                    cparts = [
                        rec[k][i] for k in ("capNuclear", "capHydro", "capWind", "capSolar", "capBio", "capOtherRenew")
                        if rec[k][i] is not None
                    ]
                    if cparts:
                        rec["capClean"][i] = round(sum(cparts), 2)
    return store


def parse_ember_monthly(cache_dir):
    em_iso_map = {m[1]: eid for eid, *_, _, m, _ in ECONOMIES if m[0] == "iso"}
    em_name_map = {m[1]: eid for eid, *_, _, m, _ in ECONOMIES if m[0] == "name"}

    raw_by_econ = defaultdict(lambda: defaultdict(dict))
    src_keys = {
        "Total generation": "gen",
        "Demand": "demand",
        "Coal": "coal",
        "Gas": "gas",
        "Nuclear": "nuclear",
        "Hydro": "hydro",
        "Wind": "wind",
        "Solar": "solar",
        "Clean": "clean",
    }

    with fetch_csv_stream(URL_EMBER_MONTHLY, cache_dir, "ember_monthly.csv") as fp:
        for row in csv.DictReader(fp):
            dt = row.get("Date", "")[:7]
            if dt < "2024-01":
                continue
            iso = row.get("ISO 3 code", "")
            area = row.get("Area", "")
            eid = em_iso_map.get(iso) if iso else em_name_map.get(area)
            if not eid:
                continue
            src = row.get("Electricity source", "")
            if src not in src_keys:
                continue
            bucket = raw_by_econ[eid][dt]
            val = fnum(row.get("Generation (TWh)"), 2)
            if val is not None:
                bucket[src_keys[src]] = val
            if src == "Total generation":
                yoy = fnum(row.get("Generation YoY change (%)"), 2)
                ci = fnum(row.get("Emissions intensity (gCO2e/kWh)"), 1)
                if yoy is not None:
                    bucket["yoyPct"] = yoy
                if ci is not None:
                    bucket["intensity"] = ci
            elif src == "Clean":
                csh = fnum(row.get("Share of generation (%)"), 2)
                if csh is not None:
                    bucket["cleanShare"] = csh

    out = {}
    m_fields = ["gen", "demand", "yoyPct", "coal", "gas", "nuclear", "hydro", "wind", "solar", "clean", "cleanShare", "intensity"]
    for eid, *_ in ECONOMIES:
        months_dict = raw_by_econ.get(eid, {})
        valid_periods = sorted(p for p, d in months_dict.items() if d.get("gen") is not None)
        if not valid_periods:
            out[eid] = None
            continue
        series_obj = {"periods": valid_periods}
        for fk in m_fields:
            series_obj[fk] = [months_dict[p].get(fk) for p in valid_periods]
        out[eid] = series_obj
    return out


def last_valid(vec):
    for i in range(len(vec) - 1, -1, -1):
        if vec[i] is not None:
            return i, vec[i]
    return None, None


def self_suff(prod, cons):
    if prod is None or cons is None or cons <= 0.5:
        return None
    return round((prod / cons) * 100.0, 1)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--cache-dir", default=None, help="Optional directory to cache upstream CSV downloads")
    args = parser.parse_args()

    DEST.mkdir(parents=True, exist_ok=True)
    owid = parse_owid(args.cache_dir)
    em_y = parse_ember_yearly(args.cache_dir)
    em_m = parse_ember_monthly(args.cache_dir)

    economies_out = []
    summary_rows = []

    for eid, zh_name, en_name, region_group, is_agg, _, _, kw in ECONOMIES:
        pa = owid[eid]
        ea = em_y[eid]
        em = em_m[eid]

        p_idx, p_tot = last_valid(pa["total"])
        p_year = YEARS[p_idx] if p_idx is not None else None
        p_prev = pa["total"][p_idx - 1] if (p_idx is not None and p_idx > 0) else None
        p_yoy = round((p_tot / p_prev - 1.0) * 100.0, 2) if (p_tot and p_prev) else None

        e_idx, e_gen = last_valid(ea["gen"])
        e_year = YEARS[e_idx] if e_idx is not None else 2025
        e_prev = ea["gen"][e_idx - 1] if (e_idx is not None and e_idx > 0) else None
        e_yoy = round((e_gen / e_prev - 1.0) * 100.0, 2) if (e_gen and e_prev) else None

        cap_idx, cap_tot = last_valid(ea["capTotal"])
        cap_year = YEARS[cap_idx] if cap_idx is not None else None
        cap_ws = None
        if cap_idx is not None:
            w_c = ea["capWind"][cap_idx] or 0.0
            s_c = ea["capSolar"][cap_idx] or 0.0
            if ea["capWind"][cap_idx] is not None or ea["capSolar"][cap_idx] is not None:
                cap_ws = round(w_c + s_c, 2)

        _, epc = last_valid(pa["elecPerCapita"])
        _, c_prod = last_valid(pa["coalProd"])
        _, o_prod = last_valid(pa["oilProd"])
        _, g_prod = last_valid(pa["gasProd"])

        c_cons = pa["coal"][p_idx] if p_idx is not None else None
        o_cons = pa["oil"][p_idx] if p_idx is not None else None
        g_cons = pa["gas"][p_idx] if p_idx is not None else None

        latest_month = None
        ytd_period = None
        ytd_2026_gen = None
        ytd_2026_yoy = None
        latest_m_gen = None
        latest_m_yoy = None
        latest_m_clean = None

        if em and em["periods"]:
            periods = em["periods"]
            latest_month = periods[-1]
            latest_m_gen = em["gen"][-1]
            latest_m_yoy = em["yoyPct"][-1]
            latest_m_clean = em["cleanShare"][-1]

            m26_indices = [i for i, p in enumerate(periods) if p.startswith("2026-")]
            if m26_indices:
                m26_months = [periods[i][5:7] for i in m26_indices]
                m25_map = {periods[i][5:7]: em["gen"][i] for i in range(len(periods)) if periods[i].startswith("2025-")}
                sum26 = sum(em["gen"][i] for i in m26_indices if em["gen"][i] is not None)
                matched25 = [m25_map[m] for m in m26_months if m25_map.get(m) is not None]
                ytd_2026_gen = round(sum26, 2)
                ytd_period = f"2026-01 至 {latest_month}"
                if len(matched25) == len(m26_indices) and sum(matched25) > 0:
                    ytd_2026_yoy = round((sum26 / sum(matched25) - 1.0) * 100.0, 2)

        snap = {
            "primaryYear": p_year,
            "totalEnergyTWh": p_tot,
            "totalEnergyYoYPct": p_yoy,
            "energyPerCapitaKWh": pa["perCapita"][p_idx] if p_idx is not None else None,
            "elecShareEnergyPct": pa["elecShare"][p_idx] if p_idx is not None else None,
            "fossilEnergySharePct": pa["fossilShare"][p_idx] if p_idx is not None else None,
            "lowCarbonEnergySharePct": pa["lowCarbonShare"][p_idx] if p_idx is not None else None,
            "coalConsTWh": c_cons,
            "oilConsTWh": o_cons,
            "gasConsTWh": g_cons,
            "coalProdTWh": c_prod,
            "oilProdTWh": o_prod,
            "gasProdTWh": g_prod,
            "coalSelfSuffPct": self_suff(pa["coalProd"][p_idx], c_cons) if p_idx is not None else None,
            "oilSelfSuffPct": self_suff(pa["oilProd"][p_idx], o_cons) if p_idx is not None else None,
            "gasSelfSuffPct": self_suff(pa["gasProd"][p_idx], g_cons) if p_idx is not None else None,
            "elecYear": e_year,
            "genTWh": e_gen,
            "genYoYPct": e_yoy,
            "demandTWh": ea["demand"][e_idx] if e_idx is not None else None,
            "netImportsTWh": ea["netImports"][e_idx] if e_idx is not None else None,
            "elecPerCapitaKWh": epc,
            "capYear": cap_year,
            "totalCapGW": cap_tot,
            "cleanCapGW": ea["capClean"][cap_idx] if cap_idx is not None else None,
            "windSolarCapGW": cap_ws,
            "cleanElecSharePct": ea["cleanShare"][e_idx] if e_idx is not None else None,
            "windSolarElecSharePct": ea["windSolarShare"][e_idx] if e_idx is not None else None,
            "coalElecSharePct": ea["coalShare"][e_idx] if e_idx is not None else None,
            "gasElecSharePct": ea["gasShare"][e_idx] if e_idx is not None else None,
            "nuclearElecSharePct": ea["nuclearShare"][e_idx] if e_idx is not None else None,
            "hydroElecSharePct": ea["hydroShare"][e_idx] if e_idx is not None else None,
            "emissionsMtCO2": ea["emissions"][e_idx] if e_idx is not None else None,
            "carbonIntensityGCO2": ea["intensity"][e_idx] if e_idx is not None else None,
            "latestMonth": latest_month,
            "ytd2026Period": ytd_period,
            "ytd2026GenTWh": ytd_2026_gen,
            "ytd2026YoYPct": ytd_2026_yoy,
            "latestMonthGenTWh": latest_m_gen,
            "latestMonthYoYPct": latest_m_yoy,
            "latestMonthCleanSharePct": latest_m_clean,
        }

        economies_out.append({
            "id": eid,
            "name": zh_name,
            "nameEn": en_name,
            "region": region_group,
            "isAggregate": is_agg,
            "hasPrimary": p_tot is not None,
            "hasMonthly": em is not None,
            "keywords": kw,
            "snapshot": snap,
            "primaryAnnual": pa,
            "elecAnnual": ea,
            "elecMonthly": em,
        })

        summary_rows.append([
            eid, zh_name, en_name, region_group,
            p_year or "", p_tot if p_tot is not None else "", p_yoy if p_yoy is not None else "",
            snap["energyPerCapitaKWh"] if snap["energyPerCapitaKWh"] is not None else "",
            snap["fossilEnergySharePct"] if snap["fossilEnergySharePct"] is not None else "",
            snap["elecShareEnergyPct"] if snap["elecShareEnergyPct"] is not None else "",
            c_prod if c_prod is not None else "", o_prod if o_prod is not None else "", g_prod if g_prod is not None else "",
            e_year, e_gen if e_gen is not None else "", e_yoy if e_yoy is not None else "",
            cap_year or "", cap_tot if cap_tot is not None else "", cap_ws if cap_ws is not None else "",
            snap["cleanElecSharePct"] if snap["cleanElecSharePct"] is not None else "",
            snap["windSolarElecSharePct"] if snap["windSolarElecSharePct"] is not None else "",
            snap["coalElecSharePct"] if snap["coalElecSharePct"] is not None else "",
            snap["gasElecSharePct"] if snap["gasElecSharePct"] is not None else "",
            snap["nuclearElecSharePct"] if snap["nuclearElecSharePct"] is not None else "",
            snap["hydroElecSharePct"] if snap["hydroElecSharePct"] is not None else "",
            snap["elecPerCapitaKWh"] if snap["elecPerCapitaKWh"] is not None else "",
            snap["carbonIntensityGCO2"] if snap["carbonIntensityGCO2"] is not None else "",
            latest_month or "", ytd_2026_gen if ytd_2026_gen is not None else "", ytd_2026_yoy if ytd_2026_yoy is not None else "",
        ])

    bundle = {
        "version": 1,
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "years": YEARS,
        "sources": [
            {
                "id": "owid-ei-2026",
                "name": "Energy Institute《世界能源统计年鉴 2026》/ Our World in Data",
                "scope": "2010—2025 一次能源总供给、品种结构、煤油气产量及人均能耗（CC BY 4.0）",
                "url": "https://catalog.ourworldindata.org/energy/owid_energy/",
                "rawUrl": URL_OWID,
            },
            {
                "id": "ember-yearly-2026",
                "name": "Ember 全球年度电力数据库（2026 版）",
                "scope": "2010—2025 分电源发电量（TWh）、发电装机容量（GW）、用电需求、跨国净进口及电力碳强度（CC BY 4.0）",
                "url": "https://ember-energy.org/data/yearly-electricity-data/",
                "rawUrl": URL_EMBER_YEARLY,
            },
            {
                "id": "ember-monthly-2026",
                "name": "Ember 全球月度电力高频数据库（更新至 2026 年 10—11 月）",
                "scope": "2024-01 至 2026-11 各国逐月发电量、用电需求、分电源出力与清洁电力占比（CC BY 4.0）",
                "url": "https://ember-energy.org/data/monthly-electricity-data/",
                "rawUrl": URL_EMBER_MONTHLY,
            },
        ],
        "economies": economies_out,
    }

    out_json = DEST / "world-energy.json"
    out_json.write_text(json.dumps(bundle, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")

    csv_buf = io.StringIO(newline="")
    writer = csv.writer(csv_buf)
    writer.writerow([
        "code", "name_zh", "name_en", "region_group",
        "primary_year", "primary_energy_TWh", "primary_yoy_pct", "energy_per_capita_kWh",
        "fossil_share_energy_pct", "electricity_share_energy_pct",
        "coal_production_TWh", "oil_production_TWh", "gas_production_TWh",
        "electricity_year", "electricity_generation_TWh", "generation_yoy_pct",
        "capacity_year", "installed_capacity_GW", "wind_solar_capacity_GW",
        "clean_elec_share_pct", "wind_solar_elec_share_pct", "coal_elec_share_pct",
        "gas_elec_share_pct", "nuclear_elec_share_pct", "hydro_elec_share_pct",
        "electricity_per_capita_kWh", "power_carbon_intensity_gCO2_kWh",
        "latest_month_2026", "ytd_2026_generation_TWh", "ytd_2026_yoy_pct",
    ])
    writer.writerows(summary_rows)
    (DEST / "world-energy-summary.csv").write_bytes(csv_buf.getvalue().encode("utf-8-sig"))

    n_countries = sum(not e["isAggregate"] for e in economies_out)
    n_monthly = sum(e["hasMonthly"] for e in economies_out)
    print(f"Built world-energy.json ({out_json.stat().st_size} bytes): {n_countries} countries + {len(economies_out) - n_countries} regional benchmarks ({n_monthly} with 2026 monthly series)")


if __name__ == "__main__":
    main()
