"""Build global major countries primary energy, electricity, and multi-metric electrification dataset (2000–2026)."""
import argparse
import csv
import io
import json
import math
import os
import re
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
URL_ENERDATA_PAGE = "https://yearbook.enerdata.net/electricity/share-electricity-final-consumption.html"
URL_ENERDATA_API = "https://api-yearbook.enerdata.net/values?fullCode[]=pcelctotcf_%25&pagination=false&locale=en"
URL_EMBER_EU_ELEC = "https://files.ember-energy.org/public-downloads/energy/outputs/electrification_datatool_public_release_file.csv"
URL_EMBER_MONTHLY_EV = "https://files.ember-energy.org/public-downloads/transport/outputs/monthly_ev_sales.csv"
URL_OWID_EV = "https://ourworldindata.org/grapher/electric-car-sales-share.csv?v=1&csvType=full&useColumnShortNames=true"
URL_WB_ACCESS = "https://api.worldbank.org/v2/country/all/indicator/EG.ELC.ACCS.ZS?date=2010:2025&format=json&per_page=10000"
URL_EIA_MER = "https://www.eia.gov/totalenergy/data/browser/csv.php?tbl={}"

YEARS = list(range(2010, 2026))
YEAR_INDEX = {str(y): idx for idx, y in enumerate(YEARS)}

ELEC_RATE_YEARS = list(range(2000, 2026))
ELEC_RATE_INDEX = {y: idx for idx, y in enumerate(ELEC_RATE_YEARS)}

EV_YEARS = list(range(2015, 2026))
EV_INDEX = {str(y): idx for idx, y in enumerate(EV_YEARS)}

# (id, zh_name, en_name, region_group, is_aggregate, owid_match, ember_match, enerdata_code, keywords)
ECONOMIES = [
    ("CHN", "中国", "China", "亚太与东亚", False, ("iso", "CHN"), ("iso", "CHN"), "chn", "中国 china 东亚 亚太 g20 金砖 中电联"),
    ("USA", "美国", "United States", "北美", False, ("iso", "USA"), ("iso", "USA"), "usa", "美国 usa us 北美 g7 g20 oecd"),
    ("IND", "印度", "India", "亚太与东亚", False, ("iso", "IND"), ("iso", "IND"), "nde", "印度 india 南亚 亚太 g20 金砖"),
    ("JPN", "日本", "Japan", "亚太与东亚", False, ("iso", "JPN"), ("iso", "JPN"), "jpn", "日本 japan 东亚 亚太 g7 g20 oecd"),
    ("KOR", "韩国", "South Korea", "亚太与东亚", False, ("iso", "KOR"), ("iso", "KOR"), "cor", "韩国 korea 东亚 亚太 g20 oecd"),
    ("AUS", "澳大利亚", "Australia", "亚太与东亚", False, ("iso", "AUS"), ("iso", "AUS"), "aus", "澳大利亚 澳洲 australia 大洋洲 亚太 g20 oecd"),

    ("IDN", "印度尼西亚", "Indonesia", "东南亚", False, ("iso", "IDN"), ("iso", "IDN"), "idn", "印尼 印度尼西亚 indonesia 东南亚 东盟 asean g20"),
    ("VNM", "越南", "Vietnam", "东南亚", False, ("iso", "VNM"), ("iso", "VNM"), "vnm", "越南 vietnam 东南亚 东盟 asean"),
    ("MYS", "马来西亚", "Malaysia", "东南亚", False, ("iso", "MYS"), ("iso", "MYS"), "mys", "马来西亚 大马 malaysia 柔佛 东南亚 东盟 asean"),
    ("THA", "泰国", "Thailand", "东南亚", False, ("iso", "THA"), ("iso", "THA"), "tha", "泰国 thailand 东南亚 东盟 asean"),
    ("SGP", "新加坡", "Singapore", "东南亚", False, ("iso", "SGP"), ("iso", "SGP"), "sgp", "新加坡 singapore 东南亚 东盟 asean"),
    ("PHL", "菲律宾", "Philippines", "东南亚", False, ("iso", "PHL"), ("iso", "PHL"), "phl", "菲律宾 philippines 东南亚 东盟 asean"),

    ("CAN", "加拿大", "Canada", "北美", False, ("iso", "CAN"), ("iso", "CAN"), "can", "加拿大 canada 北美 g7 g20 oecd"),
    ("MEX", "墨西哥", "Mexico", "北美", False, ("iso", "MEX"), ("iso", "MEX"), "mex", "墨西哥 mexico 北美 拉美 g20 oecd"),

    ("DEU", "德国", "Germany", "欧洲", False, ("iso", "DEU"), ("iso", "DEU"), "rfa", "德国 germany 欧洲 欧盟 eu g7 g20 oecd"),
    ("FRA", "法国", "France", "欧洲", False, ("iso", "FRA"), ("iso", "FRA"), "fra", "法国 france 欧洲 欧盟 eu 核电 g7 g20 oecd"),
    ("GBR", "英国", "United Kingdom", "欧洲", False, ("iso", "GBR"), ("iso", "GBR"), "gbr", "英国 uk britain 欧洲 g7 g20 oecd"),
    ("ITA", "意大利", "Italy", "欧洲", False, ("iso", "ITA"), ("iso", "ITA"), "ita", "意大利 italy 欧洲 欧盟 eu g7 g20 oecd"),
    ("ESP", "西班牙", "Spain", "欧洲", False, ("iso", "ESP"), ("iso", "ESP"), "esp", "西班牙 spain 欧洲 欧盟 eu oecd"),
    ("POL", "波兰", "Poland", "欧洲", False, ("iso", "POL"), ("iso", "POL"), "pol", "波兰 poland 欧洲 欧盟 eu 煤电 oecd"),
    ("NLD", "荷兰", "Netherlands", "欧洲", False, ("iso", "NLD"), ("iso", "NLD"), "nld", "荷兰 netherlands 欧洲 欧盟 eu ttf oecd"),
    ("SWE", "瑞典", "Sweden", "欧洲", False, ("iso", "SWE"), ("iso", "SWE"), "swe", "瑞典 sweden 北欧 欧洲 欧盟 eu 水电 核电 oecd"),
    ("NOR", "挪威", "Norway", "欧洲", False, ("iso", "NOR"), ("iso", "NOR"), "nor", "挪威 norway 北欧 欧洲 水电 天然气 电气化标杆 oecd"),
    ("TUR", "土耳其", "Türkiye", "欧洲", False, ("iso", "TUR"), ("iso", "TUR"), "tur", "土耳其 turkey turkiye 欧亚 g20 oecd"),

    ("RUS", "俄罗斯", "Russia", "中东·欧亚·新兴", False, ("iso", "RUS"), ("iso", "RUS"), "rus", "俄罗斯 russia 欧亚 油气 煤炭 g20 金砖"),
    ("SAU", "沙特阿拉伯", "Saudi Arabia", "中东·欧亚·新兴", False, ("iso", "SAU"), ("iso", "SAU"), "sau", "沙特 saudi 中东 opec 产油国 g20"),
    ("ARE", "阿联酋", "United Arab Emirates", "中东·欧亚·新兴", False, ("iso", "ARE"), ("iso", "ARE"), "are", "阿联酋 uae 迪拜 阿布扎比 中东 opec 金砖"),
    ("IRN", "伊朗", "Iran", "中东·欧亚·新兴", False, ("iso", "IRN"), ("iso", "IRN"), "irn", "伊朗 iran 中东 霍尔木兹 天然气 opec 金砖"),
    ("QAT", "卡塔尔", "Qatar", "中东·欧亚·新兴", False, ("iso", "QAT"), ("iso", "QAT"), "qat", "卡塔尔 qatar 中东 lng 液化天然气"),
    ("BRA", "巴西", "Brazil", "中东·欧亚·新兴", False, ("iso", "BRA"), ("iso", "BRA"), "bra", "巴西 brazil 拉美 南美 水电 深水油田 g20 金砖"),
    ("ZAF", "南非", "South Africa", "中东·欧亚·新兴", False, ("iso", "ZAF"), ("iso", "ZAF"), "zaf", "南非 south africa 非洲 理查兹湾 煤炭 g20 金砖"),

    ("WRL", "全球合计", "World", "全球与区域组织", True, ("name", "World"), ("name", "World"), "monde", "全球 世界 world global 合计"),
    ("G20", "二十国集团（G20）", "G20", "全球与区域组织", True, ("name", "G20 (Ember)"), ("name", "G20"), None, "g20 二十国集团"),
    ("EU", "欧盟 27 国（EU）", "European Union (27)", "全球与区域组织", True, ("name", "European Union (27)"), ("name", "EU"), None, "欧盟 eu 欧洲联盟 27国"),
    ("ASEAN", "东盟十国（ASEAN）", "ASEAN", "全球与区域组织", True, ("name", "ASEAN (Ember)"), ("name", "ASEAN"), "asean", "东盟 asean 东南亚十国"),
]

G20_MEMBER_IDS = [
    "CHN", "USA", "IND", "JPN", "KOR", "AUS", "IDN", "CAN", "MEX",
    "DEU", "FRA", "GBR", "ITA", "TUR", "RUS", "SAU", "BRA", "ZAF", "EU",
]

# Official CEC (China Electricity Council)《中国电气化年度发展报告 2025/2026》benchmark data
CHINA_CEC_OFFICIAL = {
    "source": "中国电力企业联合会《中国电气化年度发展报告 2026》（2026年9月发布）",
    "sourceUrl": "https://www.xinhuanet.com/20260924/145e74c278954a35b4b3cdd1110d005f/c.html",
    "secondaryUrl": "http://finance.people.com.cn/n1/2026/0923/c1004-40804359.html",
    "year": 2025,
    "nationalSeries": {
        2015: 22.1,
        2018: 24.4,
        2019: 24.9,
        2020: 25.5,
        2021: 26.9,
        2022: 27.1,
        2023: 27.9,
        2024: 28.8,
        2025: 29.5,
    },
    "target2030": 35.0,
    "sectors2025": {
        "all": 29.5,
        "industry": 28.0,
        "buildings": 58.0,
        "transport": 6.9,
        "rural": 49.6,
        "highTechMfg": 68.0,
        "consumerMfg": 45.8,
        "energyIntensive4": 18.2,
        "commercialRetail": 68.6,
    },
    "regions2025": [
        {"name": "粤港澳大湾区", "value": 41.1, "yoyPp": 1.2, "note": "广东全省超 40%，连续位居全国重点区域第一"},
        {"name": "长三角区域", "value": 34.6, "yoyPp": 1.5, "note": "浙江、江苏终端电气化率均超过 35%"},
        {"name": "成渝经济圈", "value": 30.2, "yoyPp": 1.0, "note": "首次突破 30%，与日本终端电气化水平相当"},
        {"name": "京津冀区域", "value": 23.0, "yoyPp": 0.8, "note": "钢铁建材高载能工业比重较高，电代煤稳步推进"},
        {"name": "东部地区合计", "value": 30.9, "yoyPp": 1.4, "note": "高技术制造与现代服务业双轮驱动"},
        {"name": "西部地区合计", "value": 30.4, "yoyPp": 1.5, "note": "青海、云南绿电富集省份电气化率均超 35%"},
        {"name": "中部地区合计", "value": 27.2, "yoyPp": 1.0, "note": "装备制造与城乡居民电气化稳步提升"},
        {"name": "东北地区合计", "value": 17.2, "yoyPp": 1.1, "note": "冬季集中供暖燃煤燃气占比较高"},
    ],
}


def fnum(val, digits=2):
    if val is None or val == "":
        return None
    try:
        x = float(val)
        return round(x, digits) if math.isfinite(x) else None
    except ValueError:
        return None


def fetch_text(url, cache_dir=None, cache_name=None, headers=None):
    if cache_dir and cache_name:
        cp = Path(cache_dir) / cache_name
        if cp.is_file():
            return cp.read_text(encoding="utf-8-sig")
    hdrs = {"User-Agent": UA}
    if headers:
        hdrs.update(headers)
    req = Request(url, headers=hdrs)
    with urlopen(req, timeout=90) as resp:
        raw = resp.read().decode("utf-8-sig", errors="replace")
    if cache_dir and cache_name:
        Path(cache_dir).mkdir(parents=True, exist_ok=True)
        (Path(cache_dir) / cache_name).write_text(raw, encoding="utf-8")
    return raw


def fetch_csv_stream(url, cache_dir=None, cache_name=None):
    if cache_dir and cache_name:
        cp = Path(cache_dir) / cache_name
        if cp.is_file():
            return cp.open("r", encoding="utf-8-sig", newline="")
    raw = fetch_text(url, cache_dir, cache_name)
    return io.StringIO(raw)


def empty_vec(n=None):
    return [None] * (n if n is not None else len(YEARS))


def parse_owid(cache_dir):
    owid_iso_map = {m[1]: eid for eid, *_, m, _, _, _ in ECONOMIES if m[0] == "iso"}
    owid_name_map = {m[1]: eid for eid, *_, m, _, _, _ in ECONOMIES if m[0] == "name"}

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
    em_iso_map = {m[1]: eid for eid, *_, _, m, _, _ in ECONOMIES if m[0] == "iso"}
    em_name_map = {m[1]: eid for eid, *_, _, m, _, _ in ECONOMIES if m[0] == "name"}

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
                if s_cap and len(parts) >= 4 and (prev_cap is None or s_cap >= prev_cap * 0.65):
                    rec["capTotal"][i] = s_cap
                else:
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
    em_iso_map = {m[1]: eid for eid, *_, _, m, _, _ in ECONOMIES if m[0] == "iso"}
    em_name_map = {m[1]: eid for eid, *_, _, m, _, _ in ECONOMIES if m[0] == "name"}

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


def parse_enerdata_tfec_electrification(cache_dir):
    """Fetch 2000–2025 Share of electricity in total final energy consumption (%) from Enerdata Yearbook 2026."""
    cache_file = Path(cache_dir) / "enerdata_pcelctotcf.json" if cache_dir else None
    if cache_file and cache_file.is_file():
        vals = json.loads(cache_file.read_text(encoding="utf-8"))
    else:
        html = fetch_text(URL_ENERDATA_PAGE)
        m = re.search(r'eyJ[A-Za-z0-9_-]+\.eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+', html)
        if not m:
            raise ValueError("Unable to locate Enerdata public JWT token")
        token = m.group(0)
        raw = fetch_text(
            URL_ENERDATA_API,
            cache_dir=cache_dir,
            cache_name="enerdata_pcelctotcf.json",
            headers={"Authorization": f"Bearer {token}", "Accept": "application/json"},
        )
        vals = json.loads(raw)

    by_zone = defaultdict(lambda: empty_vec(len(ELEC_RATE_YEARS)))
    for item in vals:
        zc = item.get("zoneCode")
        yr = int(str(item.get("date", "0000"))[:4])
        idx = ELEC_RATE_INDEX.get(yr)
        v = fnum(item.get("value"), 2)
        if zc and idx is not None and v is not None:
            by_zone[zc][idx] = v

    out = {}
    for eid, *_, zc, _ in ECONOMIES:
        if zc and zc in by_zone:
            out[eid] = by_zone[zc]
        else:
            out[eid] = empty_vec(len(ELEC_RATE_YEARS))
    return out


def parse_ember_eu_sectoral(cache_dir):
    """Parse 2000–2025 sectoral final energy electrification (All sectors, Industry, Buildings, Transport) for EU & European countries."""
    eu_ids = {"EU", "DEU", "FRA", "GBR", "ITA", "ESP", "POL", "NLD", "SWE", "NOR"}
    store = {
        eid: {
            "all": empty_vec(len(ELEC_RATE_YEARS)),
            "industry": empty_vec(len(ELEC_RATE_YEARS)),
            "buildings": empty_vec(len(ELEC_RATE_YEARS)),
            "transport": empty_vec(len(ELEC_RATE_YEARS)),
        }
        for eid in eu_ids
    }
    sec_map = {
        ("", "All sectors"): "all",
        ("All sectors", "Industry"): "industry",
        ("All sectors", "Buildings"): "buildings",
        ("All sectors", "Transport"): "transport",
    }
    with fetch_csv_stream(URL_EMBER_EU_ELEC, cache_dir, "ember_eu_electrification.csv") as fp:
        for row in csv.DictReader(fp):
            if row.get("FUEL") != "Electricity":
                continue
            yr = int(row.get("YEAR", "0") or 0)
            idx = ELEC_RATE_INDEX.get(yr)
            if idx is None:
                continue
            cc = row.get("COUNTRY_CODE", "")
            cr = row.get("COUNTRY_OR_REGION", "")
            eid = "EU" if cr == "EU" else (cc if cc in eu_ids else None)
            if not eid:
                continue
            sk = sec_map.get((row.get("PARENT_SECTOR_NAME", ""), row.get("SECTOR_NAME", "")))
            if not sk:
                continue
            v = fnum(row.get("SHARE_OF_CONSUMPTION_PCT"), 2)
            if v is not None:
                store[eid][sk][idx] = v
    return store


def parse_us_eia_sectoral(cache_dir):
    """Parse 2000–2025 U.S. sectoral end-use electrification from EIA Monthly Energy Review Tables 2.2–2.5."""
    tables = {
        "T02.02": ("ESRCBUS", "TNRCBUS"),  # Residential
        "T02.03": ("ESCCBUS", "TNCCBUS"),  # Commercial
        "T02.04": ("ESICBUS", "TNICBUS"),  # Industrial
        "T02.05": ("ESACBUS", "TNACBUS"),  # Transportation
    }
    vals = defaultdict(dict)
    for tbl, (es_code, tn_code) in tables.items():
        raw = fetch_text(URL_EIA_MER.format(tbl), cache_dir, f"eia_{tbl}.csv")
        for row in csv.DictReader(io.StringIO(raw)):
            ym = row.get("YYYYMM", "")
            if len(ym) == 6 and ym.endswith("13"):
                yr = int(ym[:4])
                if yr in ELEC_RATE_INDEX:
                    msn = row.get("MSN", "")
                    if msn in (es_code, tn_code):
                        v = fnum(row.get("Value"), 3)
                        if v is not None:
                            vals[yr][msn] = v

    res = {
        "all": empty_vec(len(ELEC_RATE_YEARS)),
        "industry": empty_vec(len(ELEC_RATE_YEARS)),
        "buildings": empty_vec(len(ELEC_RATE_YEARS)),
        "transport": empty_vec(len(ELEC_RATE_YEARS)),
    }
    for yr, idx in ELEC_RATE_INDEX.items():
        d = vals.get(yr, {})
        if "ESRCBUS" in d and "ESCCBUS" in d and "TNRCBUS" in d and "TNCCBUS" in d:
            res["buildings"][idx] = round((d["ESRCBUS"] + d["ESCCBUS"]) / (d["TNRCBUS"] + d["TNCCBUS"]) * 100.0, 2)
        if "ESICBUS" in d and "TNICBUS" in d and d["TNICBUS"] > 0:
            res["industry"][idx] = round(d["ESICBUS"] / d["TNICBUS"] * 100.0, 2)
        if "ESACBUS" in d and "TNACBUS" in d and d["TNACBUS"] > 0:
            res["transport"][idx] = round(d["ESACBUS"] / d["TNACBUS"] * 100.0, 2)
        if all(k in d for k in ("ESRCBUS", "ESCCBUS", "ESICBUS", "ESACBUS", "TNRCBUS", "TNCCBUS", "TNICBUS", "TNACBUS")):
            es_tot = d["ESRCBUS"] + d["ESCCBUS"] + d["ESICBUS"] + d["ESACBUS"]
            tn_tot = d["TNRCBUS"] + d["TNCCBUS"] + d["TNICBUS"] + d["TNACBUS"]
            res["all"][idx] = round(es_tot / tn_tot * 100.0, 2)
    return res


def parse_ev_electrification(cache_dir):
    """Combine OWID annual EV sales share (2015–2025) + Ember Monthly EV registrations (through late 2026)."""
    iso_ids = {eid for eid, *_, is_agg, _, _, _, _ in ECONOMIES if not is_agg}
    annual = {eid: empty_vec(len(EV_YEARS)) for eid, *_ in ECONOMIES}
    ytd_2026 = {}

    with fetch_csv_stream(URL_OWID_EV, cache_dir, "owid_ev_share.csv") as fp:
        for row in csv.DictReader(fp):
            yr = row.get("year", "")
            idx = EV_INDEX.get(yr)
            if idx is None:
                continue
            code = row.get("code", "")
            ent = row.get("entity", "")
            eid = "WRL" if code == "OWID_WRL" or ent == "World" else ("EU" if ent == "European Union (27)" else (code if code in iso_ids else None))
            if eid:
                v = fnum(row.get("ev_sales_share"), 2)
                if v is not None:
                    annual[eid][idx] = v

    # Supplement 2019–2025 annual & 2026 YTD from Ember Monthly EV Sales (61 countries)
    dec_or_latest = defaultdict(dict)
    with fetch_csv_stream(URL_EMBER_MONTHLY_EV, cache_dir, "ember_monthly_ev.csv") as fp:
        for row in csv.DictReader(fp):
            if row.get("Drivetrain") != "Electric vehicle (BEV+PHEV)":
                continue
            iso = row.get("ISO 3 code", "")
            area = row.get("Area", "")
            eid = "WRL" if area == "World" else ("EU" if area == "EU" else (iso if iso in iso_ids else None))
            if not eid:
                continue
            dt = row.get("Date", "")[:7]
            yr = dt[:4]
            m_sh = fnum(row.get("Share of registrations (%)"), 2)
            ytd_sh = fnum(row.get("Year-to-date share of registrations (%)"), 2) or fnum(row.get("Rolling 12-month share of registrations (%)"), 2) or m_sh
            if yr in EV_INDEX and ytd_sh is not None:
                prev_dt, _ = dec_or_latest[eid].get(yr, ("", None))
                if dt >= prev_dt:
                    dec_or_latest[eid][yr] = (dt, ytd_sh)
            if yr == "2026" and ytd_sh is not None:
                prev_dt = ytd_2026.get(eid, {}).get("latestMonth", "")
                if dt >= prev_dt:
                    ytd_2026[eid] = {
                        "latestMonth": dt,
                        "monthSharePct": m_sh,
                        "ytdSharePct": ytd_sh,
                    }

    for eid, yr_dict in dec_or_latest.items():
        for yr, (_, val) in yr_dict.items():
            idx = EV_INDEX[yr]
            if annual[eid][idx] is None:
                annual[eid][idx] = val

    return annual, ytd_2026


def parse_wb_access(cache_dir):
    raw = fetch_text(URL_WB_ACCESS, cache_dir, "wb_elec_access.json")
    data = json.loads(raw)
    iso_ids = {eid for eid, *_, is_agg, _, _, _, _ in ECONOMIES if not is_agg}
    out = {}
    for item in data[1] if isinstance(data, list) and len(data) > 1 else []:
        iso = item.get("countryiso3code", "")
        val = fnum(item.get("value"), 2)
        dt = item.get("date", "")
        if val is None:
            continue
        eid = "WRL" if iso == "WLD" else ("EU" if iso == "EUU" else (iso if iso in iso_ids else None))
        if eid and dt > out.get(eid, ("", None))[0]:
            out[eid] = (dt, val)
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
    parser.add_argument("--cache-dir", default=None, help="Optional directory to cache upstream downloads")
    args = parser.parse_args()

    DEST.mkdir(parents=True, exist_ok=True)
    owid = parse_owid(args.cache_dir)
    em_y = parse_ember_yearly(args.cache_dir)
    em_m = parse_ember_monthly(args.cache_dir)
    tfec_enerdata = parse_enerdata_tfec_electrification(args.cache_dir)
    eu_sectoral = parse_ember_eu_sectoral(args.cache_dir)
    us_sectoral = parse_us_eia_sectoral(args.cache_dir)
    ev_annual, ev_2026 = parse_ev_electrification(args.cache_dir)
    wb_access = parse_wb_access(args.cache_dir)

    # Populate EU TFEC series from Ember/Eurostat Europe Electrification Data (2000–2025)
    tfec_enerdata["EU"] = list(eu_sectoral["EU"]["all"])

    # Compute G20 demand-weighted TFEC electrification rate (2000–2025) using 2010–2025 electricity demand weights
    g20_tfec = empty_vec(len(ELEC_RATE_YEARS))
    for r_idx, yr in enumerate(ELEC_RATE_YEARS):
        y_idx = YEAR_INDEX.get(str(max(yr, 2010)), 0)
        num = den = 0.0
        for mid in G20_MEMBER_IDS:
            rate = tfec_enerdata[mid][r_idx]
            w = em_y[mid]["gen"][y_idx]
            if rate is not None and w is not None and rate > 0:
                # Final energy proportional to (elec_gen / tfec_rate)
                tfec_est = w / (rate / 100.0)
                num += w
                den += tfec_est
        if den > 0:
            g20_tfec[r_idx] = round((num / den) * 100.0, 2)
    tfec_enerdata["G20"] = g20_tfec

    economies_out = []
    summary_rows = []
    elec_csv_rows = []

    for eid, zh_name, en_name, region_group, is_agg, _, _, _, kw in ECONOMIES:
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

        # Electrification metrics
        tfec_vec = tfec_enerdata[eid]
        tfec_idx, tfec_latest = last_valid(tfec_vec)
        tfec_year = ELEC_RATE_YEARS[tfec_idx] if tfec_idx is not None else 2025
        tfec_2000 = tfec_vec[0]
        tfec_2010 = tfec_vec[ELEC_RATE_INDEX[2010]]
        tfec_gain_2000 = round(tfec_latest - tfec_2000, 2) if (tfec_latest is not None and tfec_2000 is not None) else None
        tfec_gain_2010 = round(tfec_latest - tfec_2010, 2) if (tfec_latest is not None and tfec_2010 is not None) else None

        alt_tfec_vec = None
        alt_tfec_label = None
        alt_tfec_latest = None
        sectoral_obj = None

        if eid == "CHN":
            alt_tfec_vec = [CHINA_CEC_OFFICIAL["nationalSeries"].get(y) for y in ELEC_RATE_YEARS]
            alt_tfec_label = "中电联国内官方统计口径（2025=29.5%）"
            alt_tfec_latest = 29.5
            sec25 = CHINA_CEC_OFFICIAL["sectors2025"]
            sectoral_obj = {
                "year": 2025,
                "source": CHINA_CEC_OFFICIAL["source"],
                "sourceUrl": CHINA_CEC_OFFICIAL["sourceUrl"],
                "basis": "中电联《中国电气化年度发展报告 2026》终端部门电能占终端能源消费比重",
                "latest": {
                    "all": sec25["all"],
                    "industry": sec25["industry"],
                    "buildings": sec25["buildings"],
                    "transport": sec25["transport"],
                },
                "chinaDetails": CHINA_CEC_OFFICIAL,
            }
        elif eid == "USA":
            alt_tfec_vec = us_sectoral["all"]
            alt_tfec_label = "美国 EIA 含化工原料终端表口径（18.0%）"
            alt_tfec_latest = us_sectoral["all"][-1]
            sectoral_obj = {
                "year": 2025,
                "source": "美国能源信息署（U.S. EIA Monthly Energy Review Tables 2.2–2.5）",
                "sourceUrl": "https://www.eia.gov/totalenergy/data/monthly/",
                "basis": "电力终端零售电量占各部门终端直耗能源比重（工业分母含石化非能源原料；电动车家充计入居民/商业建筑电表）",
                "latest": {
                    "all": tfec_latest,
                    "industry": us_sectoral["industry"][-1],
                    "buildings": us_sectoral["buildings"][-1],
                    "transport": us_sectoral["transport"][-1],
                },
                "history": us_sectoral,
            }
        elif eid in eu_sectoral:
            esec = eu_sectoral[eid]
            if eid != "EU":
                alt_tfec_vec = esec["all"]
                alt_tfec_latest = esec["all"][-1]
                alt_tfec_label = f"欧盟 Eurostat 剔除化工原料口径（{alt_tfec_latest}%）"
            sectoral_obj = {
                "year": 2025,
                "source": "Ember / 欧盟统计局（Eurostat）欧洲分部门终端电气化数据库（2026 版）",
                "sourceUrl": "https://ember-energy.org/data/europe-electrification-data/",
                "basis": "剔除非能源用途化工原料后的终端各部门电力消费占比（2000—2025）",
                "latest": {
                    "all": esec["all"][-1],
                    "industry": esec["industry"][-1],
                    "buildings": esec["buildings"][-1],
                    "transport": esec["transport"][-1],
                },
                "history": esec,
            }

        ev_vec = ev_annual[eid]
        _, ev_2025 = last_valid(ev_vec)
        ev26_info = ev_2026.get(eid)
        ev_latest_pct = ev26_info["ytdSharePct"] if ev26_info else ev_2025
        ev_latest_period = (ev26_info["latestMonth"] + " 累计") if ev26_info else ("2025" if ev_2025 is not None else None)

        acc_year, acc_pct = wb_access.get(eid, (None, 100.0 if region_group in ("北美", "欧洲") else None))

        clean_share_25 = ea["cleanShare"][e_idx] if e_idx is not None else None
        clean_electrification_pct = (
            round(tfec_latest * clean_share_25 / 100.0, 2)
            if (tfec_latest is not None and clean_share_25 is not None)
            else None
        )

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

        primary_elec_pct = pa["elecShare"][p_idx] if p_idx is not None else None

        snap = {
            "primaryYear": p_year,
            "totalEnergyTWh": p_tot,
            "totalEnergyYoYPct": p_yoy,
            "energyPerCapitaKWh": pa["perCapita"][p_idx] if p_idx is not None else None,
            "elecShareEnergyPct": primary_elec_pct,
            "tfecElecYear": tfec_year,
            "tfecElecPct": tfec_latest,
            "tfecAltPct": alt_tfec_latest,
            "tfecAltLabel": alt_tfec_label,
            "tfec2000Pct": tfec_2000,
            "tfec2010Pct": tfec_2010,
            "tfecGain2000Pp": tfec_gain_2000,
            "tfecGain2010Pp": tfec_gain_2010,
            "cleanElectrificationPct": clean_electrification_pct,
            "evSharePct": ev_latest_pct,
            "evSharePeriod": ev_latest_period,
            "ev2025Pct": ev_2025,
            "accessElecPct": acc_pct,
            "accessElecYear": acc_year,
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
            "cleanElecSharePct": clean_share_25,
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
            "electrification": {
                "tfecPct": tfec_vec,
                "tfecAltPct": alt_tfec_vec,
                "tfecAltLabel": alt_tfec_label,
                "sectoral": sectoral_obj,
                "evAnnualPct": ev_vec,
                "ev2026": ev26_info,
            },
        })

        summary_rows.append([
            eid, zh_name, en_name, region_group,
            tfec_latest if tfec_latest is not None else "",
            alt_tfec_latest if alt_tfec_latest is not None else "",
            tfec_gain_2000 if tfec_gain_2000 is not None else "",
            clean_electrification_pct if clean_electrification_pct is not None else "",
            ev_latest_pct if ev_latest_pct is not None else "",
            p_year or "", p_tot if p_tot is not None else "", p_yoy if p_yoy is not None else "",
            snap["energyPerCapitaKWh"] if snap["energyPerCapitaKWh"] is not None else "",
            snap["fossilEnergySharePct"] if snap["fossilEnergySharePct"] is not None else "",
            primary_elec_pct if primary_elec_pct is not None else "",
            c_prod if c_prod is not None else "", o_prod if o_prod is not None else "", g_prod if g_prod is not None else "",
            e_year, e_gen if e_gen is not None else "", e_yoy if e_yoy is not None else "",
            cap_year or "", cap_tot if cap_tot is not None else "", cap_ws if cap_ws is not None else "",
            clean_share_25 if clean_share_25 is not None else "",
            snap["windSolarElecSharePct"] if snap["windSolarElecSharePct"] is not None else "",
            snap["elecPerCapitaKWh"] if snap["elecPerCapitaKWh"] is not None else "",
            snap["carbonIntensityGCO2"] if snap["carbonIntensityGCO2"] is not None else "",
            latest_month or "", ytd_2026_gen if ytd_2026_gen is not None else "", ytd_2026_yoy if ytd_2026_yoy is not None else "",
        ])

        for r_i, yr in enumerate(ELEC_RATE_YEARS):
            y_i = YEAR_INDEX.get(str(yr))
            ev_i = EV_INDEX.get(str(yr))
            sec_ind = sec_bld = sec_trn = ""
            if sectoral_obj:
                if "history" in sectoral_obj:
                    sec_ind = sectoral_obj["history"]["industry"][r_i] or ""
                    sec_bld = sectoral_obj["history"]["buildings"][r_i] or ""
                    sec_trn = sectoral_obj["history"]["transport"][r_i] or ""
                elif yr == sectoral_obj["year"]:
                    sec_ind = sectoral_obj["latest"]["industry"]
                    sec_bld = sectoral_obj["latest"]["buildings"]
                    sec_trn = sectoral_obj["latest"]["transport"]
            elec_csv_rows.append([
                eid, zh_name, region_group, yr,
                tfec_vec[r_i] if tfec_vec[r_i] is not None else "",
                alt_tfec_vec[r_i] if (alt_tfec_vec and alt_tfec_vec[r_i] is not None) else "",
                pa["elecShare"][y_i] if (y_i is not None and pa["elecShare"][y_i] is not None) else "",
                ea["cleanShare"][y_i] if (y_i is not None and ea["cleanShare"][y_i] is not None) else "",
                sec_ind, sec_bld, sec_trn,
                ev_vec[ev_i] if (ev_i is not None and ev_vec[ev_i] is not None) else "",
                acc_pct if (yr == 2024 and acc_pct is not None) else "",
            ])

    # Cross-country sectoral comparison benchmark table (2025)
    sectoral_benchmarks = []
    for eid in ("CHN", "NOR", "SWE", "FRA", "EU", "USA", "DEU", "GBR", "ITA", "ESP", "NLD", "POL"):
        e_obj = next(x for x in economies_out if x["id"] == eid)
        sec = e_obj["electrification"]["sectoral"]
        if sec:
            sectoral_benchmarks.append({
                "id": eid,
                "name": e_obj["name"],
                "year": sec["year"],
                "all": sec["latest"]["all"],
                "industry": sec["latest"]["industry"],
                "buildings": sec["latest"]["buildings"],
                "transport": sec["latest"]["transport"],
                "source": sec["source"],
                "sourceUrl": sec["sourceUrl"],
            })

    bundle = {
        "version": 2,
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
        "years": YEARS,
        "electrificationYears": ELEC_RATE_YEARS,
        "evYears": EV_YEARS,
        "chinaCecReport": CHINA_CEC_OFFICIAL,
        "sectoralBenchmarks": sectoral_benchmarks,
        "sources": [
            {
                "id": "enerdata-yearbook-2026",
                "name": "Enerdata 全球能源统计年鉴 2026（据 IEA / 联合国终端能源平衡表）",
                "scope": "2000—2025 全球主要国家电能占终端能源消费总比重（TFEC 电气化率 %）",
                "url": "https://yearbook.enerdata.net/electricity/share-electricity-final-consumption.html",
            },
            {
                "id": "cec-electrification-2026",
                "name": "中国电力企业联合会《中国电气化年度发展报告 2026》",
                "scope": "中国全社会、工业、建筑、交通、农村及四大区域终端用能电气化率官方口径",
                "url": "https://www.xinhuanet.com/20260924/145e74c278954a35b4b3cdd1110d005f/c.html",
            },
            {
                "id": "ember-eu-electrification",
                "name": "Ember / 欧盟统计局（Eurostat）欧洲分部门终端电气化数据库",
                "scope": "2000—2025 欧盟 27 国、英国、挪威工业、建筑与交通终端电气化率（CC BY 4.0）",
                "url": "https://ember-energy.org/data/europe-electrification-data/",
            },
            {
                "id": "eia-mer-enduse",
                "name": "美国能源信息署（U.S. EIA Monthly Energy Review）终端部门用能表",
                "scope": "2000—2025 美国居民、商业、工业与交通终端用能及电力零售占比",
                "url": "https://www.eia.gov/totalenergy/data/monthly/",
            },
            {
                "id": "ember-ev-2026",
                "name": "Ember / IEA 全球各国新车电动化渗透率高频数据库（至 2026 年 11 月）",
                "scope": "2015—2026 全球 61 个经济体纯电与插混（BEV+PHEV）新车销量渗透率",
                "url": "https://ember-energy.org/data/monthly-ev-sales/",
            },
            {
                "id": "owid-ei-2026",
                "name": "Energy Institute《世界能源统计年鉴 2026》/ Our World in Data",
                "scope": "2010—2025 一次能源总供给、品种结构、煤油气产量及发电占一次能源比重（CC BY 4.0）",
                "url": "https://catalog.ourworldindata.org/energy/owid_energy/",
            },
            {
                "id": "ember-power-2026",
                "name": "Ember 全球年度与月度电力数据库（至 2026 年 11 月）",
                "scope": "2010—2026 各国分电源装机容量（GW）、发电量（TWh）及清洁电力占比（CC BY 4.0）",
                "url": "https://ember-energy.org/data/yearly-electricity-data/",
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
        "tfec_electrification_2025_pct", "tfec_alt_official_pct", "tfec_gain_2000_2025_pp",
        "clean_electrification_2025_pct", "ev_sales_share_latest_pct",
        "primary_year", "primary_energy_TWh", "primary_yoy_pct", "energy_per_capita_kWh",
        "fossil_share_energy_pct", "electricity_share_primary_energy_pct",
        "coal_production_TWh", "oil_production_TWh", "gas_production_TWh",
        "electricity_year", "electricity_generation_TWh", "generation_yoy_pct",
        "capacity_year", "installed_capacity_GW", "wind_solar_capacity_GW",
        "clean_elec_share_pct", "wind_solar_elec_share_pct",
        "electricity_per_capita_kWh", "power_carbon_intensity_gCO2_kWh",
        "latest_month_2026", "ytd_2026_generation_TWh", "ytd_2026_yoy_pct",
    ])
    writer.writerows(summary_rows)
    (DEST / "world-energy-summary.csv").write_bytes(csv_buf.getvalue().encode("utf-8-sig"))

    elec_buf = io.StringIO(newline="")
    ew = csv.writer(elec_buf)
    ew.writerow([
        "code", "name_zh", "region_group", "year",
        "tfec_electrification_rate_pct", "official_or_ex_feedstock_tfec_pct",
        "primary_energy_elec_share_pct", "clean_power_generation_share_pct",
        "industry_electrification_pct", "buildings_electrification_pct", "transport_electrification_pct",
        "ev_new_sales_share_pct", "population_electricity_access_pct",
    ])
    ew.writerows(elec_csv_rows)
    (DEST / "world-electrification.csv").write_bytes(elec_buf.getvalue().encode("utf-8-sig"))

    n_tfec = sum(e["snapshot"]["tfecElecPct"] is not None for e in economies_out)
    n_sec = len(sectoral_benchmarks)
    print(f"Built world-energy.json ({out_json.stat().st_size} bytes) & world-electrification.csv: {n_tfec}/35 economies with 2000–2025 TFEC electrification, {n_sec} with sectoral breakdown!")


if __name__ == "__main__":
    main()
