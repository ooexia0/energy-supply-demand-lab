#!/usr/bin/env python3
"""Deterministically compiles the 31-province multi-dimensional supply-demand
summary (`assets/public-data/provincial-supply-demand-atlas.json`) for
`<province-energy-map>` (`#overview` & `#atlas`) from authoritative repo tables.
"""
from __future__ import annotations

import calendar
import json
import math
import re
from pathlib import Path

if __package__:
    from .electricity_demand_data import internet_service_observations, provincial_comparison
else:
    from electricity_demand_data import internet_service_observations, provincial_comparison

ROOT = Path(__file__).resolve().parents[1]


def short_prov(s: str) -> str:
    return re.sub(r"维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市", "", str(s or "")).strip()


def precipitation_label(st: dict) -> str:
    """Report accumulated point precipitation; never turn a partial month into an anomaly."""
    month = (st.get("monthly") or [{}])[-1]
    name = st.get("name") or "流域代表点"
    ym, days, mm = month.get("ym"), month.get("days"), month.get("precipMm")
    if (not re.fullmatch(r"\d{4}-(?:0[1-9]|1[0-2])", str(ym or ""))
            or not isinstance(days, int) or days <= 0 or not isinstance(mm, (int, float))
            or not math.isfinite(mm) or mm < 0):
        return f"{name}降水数据待核"
    full = not month.get("partial") and days == calendar.monthrange(int(ym[:4]), int(ym[5:]))[1]
    period = "整月" if full else f"已统计{days}天，非整月"
    return f"{name} {ym}降水{mm:.1f}毫米（{period}）"


def summer_reference(row: dict) -> dict:
    """Only an explicitly verified, daily-average % per degree is comparable."""
    cell = row.get("summer1CElasticity") or {}
    label = str(cell.get("value") or "").strip()
    if cell.get("status") != "verified" or not cell.get("sourceUrl") or label == "待核":
        return {"val": None}
    match = re.fullmatch(r"日均负荷(?:仅)?\s*\+?(\d+(?:\.\d+)?)\s*[%％]\s*/\s*℃(?:（[^（）]*）)?", label)
    return {
        "val": float(match.group(1)) if match else None,
        "text": label,
        "source": cell.get("sourceLabel"),
        "url": cell["sourceUrl"],
    }


def main() -> None:
    ed = json.loads((ROOT / "assets/public-data/electricity-demand.json").read_text(encoding="utf-8"))
    geo = json.loads((ROOT / "assets/public-data/china-areas.json").read_text(encoding="utf-8"))
    emp = json.loads((ROOT / "data/knowledge/empirical-tables.json").read_text(encoding="utf-8"))
    wea = json.loads((ROOT / "data/weather/latest.json").read_text(encoding="utf-8"))
    plans = json.loads((ROOT / "data/planning/domestic-plans.json").read_text(encoding="utf-8"))
    st_rep = json.loads((ROOT / "data/short-term/short-term-reports.json").read_text(encoding="utf-8"))

    t1 = next(t for t in emp["tables"] if t["id"] == "TABLE-01")
    temp_by_prov: dict[str, dict] = {}
    for row in t1["rows"]:
        p_short = short_prov(str(row.get("region", "")).split("（")[0])
        temp_by_prov[p_short] = summer_reference(row)

    plan_by_prov: dict[str, dict] = {}
    for pl in plans.get("ledgers", []):
        reg = short_prov(pl.get("regionName") or "")
        if reg and "全国" not in reg:
            plan_by_prov[reg] = {"id": pl["id"], "title": pl["title"]}

    st_by_prov: dict[str, dict] = {}
    south_set = {"广东", "广西", "云南", "贵州", "海南"}
    east_set = {"上海", "江苏", "浙江", "安徽", "福建"}
    nw_nc_set = {"内蒙古", "山西", "陕西", "甘肃", "青海", "宁夏", "新疆", "河北", "山东"}
    for r in st_rep.get("reports", []):
        title = r.get("title", "")
        for p in ed["china"]["provinces"]:
            ps = short_prov(p["name"])
            if ps in title:
                st_by_prov[ps] = {"id": r["id"], "title": title}
    for p in ed["china"]["provinces"]:
        ps = short_prov(p["name"])
        if ps not in st_by_prov:
            if ps in south_set:
                st_by_prov[ps] = {"id": "ST-CSG-02", "title": "南方区域五省区迎峰保供专报"}
            elif ps in east_set:
                st_by_prov[ps] = {"id": "ST-EC-08", "title": "华东受端电网迎峰保供专报"}
            elif ps in nw_nc_set:
                st_by_prov[ps] = {"id": "ST-NW-09", "title": "华北西北送端基地保供专报"}
            else:
                st_by_prov[ps] = {"id": "ST-CN-01", "title": "全国短期电力供需与迎峰保供专报"}

    weather_by_prov: dict[str, list[str]] = {}
    temperature_by_prov: dict[str, dict] = {}
    for st in wea.get("stations", []):
        if st.get("group") == "hydro_basin":
            label = precipitation_label(st)
        elif st.get("latestObsTemp") is not None:
            label = f"{st.get('latestObsDate', '')} {st['name']}日均气温 {st['latestObsTemp']}℃"
            temperature_by_prov[short_prov(st["province"])] = {
                "name": st["name"], "date": st.get("latestObsDate"), "value": st["latestObsTemp"]
            }
        else:
            continue
        for province in (st.get("province") or "").split("/"):
            weather_by_prov.setdefault(short_prov(province), []).append(label)

    y_periods = [str(y) for y in ed["china"]["annualYears"][-6:]]
    centers = {f["code"]: f.get("center") for f in geo["features"] if f.get("center")}

    provinces: dict[str, dict] = {}
    for p in ed["china"]["provinces"]:
        code = p["code"]
        sn = p["snapshot"]
        ps = short_prov(p["name"])
        t_info = temp_by_prov.get(ps, {"val": None})
        weather = "；".join(weather_by_prov.get(ps, []))
        difference, ratio, comparison = provincial_comparison(sn["demand2025"], sn["gen2025"])

        provinces[code] = {
            "code": code,
            "name": p["name"],
            "short": ps,
            "rank2025": sn.get("rank2025"),
            "demand2025": round(float(sn["demand2025"]), 2),
            "yoy2025": round(float(sn["yoy2025Pct"]), 2) if sn.get("yoy2025Pct") is not None else None,
            "cagr14": round(float(sn["cagr14thFypPct"]), 2) if sn.get("cagr14thFypPct") is not None else None,
            "perCapita": int(sn["perCapitaKWh"]) if sn.get("perCapitaKWh") is not None else None,
            "gen2025": round(float(sn["gen2025"]), 2) if sn.get("gen2025") is not None else None,
            "cleanPct": round(float(sn["cleanShareGenPct"]), 1) if sn.get("cleanShareGenPct") is not None else None,
            "demandMinusGen": difference,
            "genDemandRatioPct": ratio,
            "netImport": difference,  # Legacy numeric alias; see scopeNotes.
            "selfSuff": ratio,
            "role": comparison,
            "tempVal": t_info["val"],
            "summerReference": t_info,
            "cityTemperature": temperature_by_prov.get(ps),
            "weatherText": weather,
            "basis": sn.get("basis2025"),
            "source": sn.get("sourceName"),
            "sourceUrl": sn.get("sourceUrl"),
            "planId": (plan_by_prov.get(ps) or {}).get("id"),
            "stId": st_by_prov[ps]["id"],
            "demHist": [round(float(x), 1) if x is not None else None for x in (p.get("annualDemand") or [])[-6:]],
            "genHist": [round(float(x), 1) if x is not None else None for x in (p.get("annualGen") or [])[-6:]],
        }

    corridor_defs = [
        ("53", "44", "滇电送粤主通道", 1816),
        ("52", "44", "黔电送粤通道", 423),
        ("42", "44", "三峡及华中送粤", 380),
        ("53", "45", "云电送桂互济", 295),
        ("15", "13", "蒙电送京津冀华北", 1680),
        ("15", "37", "蒙电外送山东特高压", 1120),
        ("15", "32", "蒙电南送江苏华东", 640),
        ("14", "32", "晋电外送江苏雁淮", 820),
        ("14", "13", "晋电送京津冀鲁", 695),
        ("65", "34", "疆电外送吉泉直流", 1150),
        ("65", "41", "疆电外送天中直流", 480),
        ("51", "33", "川电东送白浙/宾金", 1017),
        ("51", "31", "川电东送复奉直流", 620),
        ("64", "37", "宁电外送银东直流", 560),
        ("64", "33", "宁电外送灵绍直流", 540),
        ("62", "43", "陇电入湘祁韶直流", 390),
        ("63", "41", "青豫特高压绿电通道", 310),
    ]
    corridors = [
        {
            "from": s_c,
            "to": d_c,
            "p1": [round(centers[s_c][0], 1), round(centers[s_c][1], 1)],
            "p2": [round(centers[d_c][0], 1), round(centers[d_c][1], 1)],
            "label": lbl,
            "kind": "configuration",
            "vol": vol,
        }
        for s_c, d_c, lbl, vol in corridor_defs
        if s_c in centers and d_c in centers
    ]

    # This historical pulse is scoped to October 2026, independent of the rolling topic.
    econ_path = ROOT / "data/econ/power-economy-monitor.json"
    econ = json.loads(econ_path.read_text(encoding="utf-8")) if econ_path.is_file() else {}
    month, ytd = internet_service_observations(econ, "2026-10")
    out = {
        "schemaVersion": 1,
        "scopeNotes": {
            "demandMinusGen": "全社会用电量减规模以上工业发电量的统计差额（亿千瓦时），非跨省交换电量。netImport 仅为兼容旧版的同值字段。",
            "genDemandRatioPct": "规上发电量与全社会用电量之比（%），不代表供电自给程度。selfSuff 仅为兼容旧版的同值字段。",
            "tempVal": "仅取有明确出处的夏季日均负荷温敏系数（%/℃）。尖峰占比、最高负荷弹性及分时段数据不得代填。",
            "weatherText": "代表点降水并非流域来水。非整月仅列已统计天数及累计降水量，不作整月比较。",
            "corridors": "通道方向为示意，vol 为配置值（亿千瓦时），非实绩，不代表高峰可用功率。",
            "dataService": "互联网数据服务行业用电，非全部算力用电。",
        },
        "weatherSource": wea.get("sourceUrl"),
        "years": y_periods,
        "nationalPulse": {
            "demand2025YiKwh": 103682,
            "demand2025YoYPct": 5.0,
            "ytd2026Period": "2026年1—10月",
            "ytd2026DemandYiKwh": 89442,
            "ytd2026YoYPct": 3.7,
            "evChargingYtdYoYPct": 55.9,
            "dataServiceMonthPeriod": month["periodLabel"],
            "dataServiceMonthYiKwh": month.get("yiKWh"),
            "dataServiceMonthYoYPct": month.get("yoyPct"),
            "dataServiceYtdYiKwh": ytd.get("yiKWh"),
            "dataServiceYtdYoYPct": ytd.get("yoyPct"),
            "dataServiceSourceUrl": month.get("sourceUrl") or ytd.get("sourceUrl"),
            "interProvDeliveryYiKwh": 21237,
            "interProvYoYPct": 6.3,
            "marketSharePct": 64.0,
            "tfecElecPct": 29.5,
            "gbaElecPct": 41.1,
            "euElecPct": 23.6,
            "usElecPct": 22.1,
        },
        "provinces": provinces,
        "corridors": corridors,
    }
    out_path = ROOT / "assets/public-data/provincial-supply-demand-atlas.json"
    out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"[PROVINCIAL-ATLAS-OK] {out_path} ({out_path.stat().st_size / 1024:.1f} KB, {len(provinces)} provinces)")


if __name__ == "__main__":
    main()
