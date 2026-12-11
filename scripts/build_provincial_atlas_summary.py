#!/usr/bin/env python3
"""Deterministically compiles the 31-province multi-dimensional supply-demand
summary (`assets/public-data/provincial-supply-demand-atlas.json`) for
`<province-energy-map>` (`#overview` & `#atlas`) from authoritative repo tables.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def short_prov(s: str) -> str:
    return re.sub(r"维吾尔自治区|壮族自治区|回族自治区|特别行政区|自治区|省|市", "", str(s or "")).strip()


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
        s_el = (row.get("summer1CElasticity") or {}).get("value", "")
        s_pk = (row.get("summerCoolingShare") or {}).get("value", "")
        m_pct = re.search(r"(\d+(?:\.\d+)?)\s*[%％]", str(s_el) + " " + str(s_pk))
        num_val = float(m_pct.group(1)) if m_pct else 3.2
        temp_by_prov[p_short] = {
            "val": round(num_val, 1),
            "elasticity": s_el if s_el and s_el != "待核" else "纳入全国温敏基准表",
            "peakShare": s_pk if s_pk and s_pk != "待核" else "季节性温敏负荷跟踪",
        }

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

    weather_by_prov: dict[str, dict] = {}
    for st in wea.get("stations", []):
        ps = short_prov((st.get("province") or "").split("/")[0].strip())
        last_m = (st.get("monthly") or [{}])[-1]
        if st.get("group") == "hydro_basin":
            anom = float(last_m.get("precipAnomPct") or 0.0)
            weather_by_prov[ps] = {
                "hydroAnomPct": round(anom, 1),
                "label": f"{st['name'][:3]}来水距平 {anom:+.1f}%",
            }
        else:
            weather_by_prov[ps] = {
                "tempObsC": st.get("latestObsTemp"),
                "label": f"{st['name']}实测 {st.get('latestObsTemp')}℃",
            }

    y_periods = [str(y) for y in ed["china"]["annualYears"][-6:]]
    centers = {f["code"]: f.get("center") for f in geo["features"] if f.get("center")}

    provinces: dict[str, dict] = {}
    for p in ed["china"]["provinces"]:
        code = p["code"]
        sn = p["snapshot"]
        ps = short_prov(p["name"])
        t_info = temp_by_prov.get(ps, {"val": 2.9, "elasticity": "纳入27省温敏基准", "peakShare": ""})
        w_info = weather_by_prov.get(ps, {})

        provinces[code] = {
            "code": code,
            "name": p["name"],
            "short": ps,
            "rank2025": sn.get("rank2025"),
            "demand2025": round(float(sn["demand2025"]), 2),
            "yoy2025": round(float(sn["yoy2025Pct"]), 2) if sn.get("yoy2025Pct") is not None else None,
            "cagr14": round(float(sn.get("cagr14thFypPct") or 0), 2),
            "perCapita": int(sn.get("perCapitaKWh") or 0),
            "gen2025": round(float(sn["gen2025"]), 2),
            "cleanPct": round(float(sn.get("cleanShareGenPct") or 0), 1),
            "netImport": round(float(sn["netImport2025"]), 2),
            "selfSuff": round(float(sn["selfSuffPct"]), 1),
            "role": sn.get("balanceRole") or "省级电网",
            "tempVal": t_info["val"],
            "weatherText": w_info.get("label") or (str(t_info["peakShare"])[:18] or "季节温敏跟踪省区"),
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
            "vol": vol,
        }
        for s_c, d_c, lbl, vol in corridor_defs
        if s_c in centers and d_c in centers
    ]

    out = {
        "schemaVersion": 1,
        "years": y_periods,
        "nationalPulse": {
            "demand2025YiKwh": 103682,
            "demand2025YoYPct": 5.0,
            "ytd2026Period": "2026年1—10月",
            "ytd2026DemandYiKwh": 89442,
            "ytd2026YoYPct": 3.7,
            "evChargingYtdYoYPct": 55.9,
            "dataServiceYtdYoYPct": 40.8,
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
