"""年度口径对照。原始行业权重保留在 build_step2_ingest_data.py 中。"""
import json
from pathlib import Path

from annual_review import GDP, SOURCES, gdp_source

ROOT = Path(__file__).resolve().parents[1]
GDP_2025 = {k:v[1] for k,v in GDP.items()}
GROUP = ("GD", "GX", "YN", "GZ", "HI")
PARTS = ("primaryYiKwh", "secondaryTotalYiKwh", "tertiaryTotalYiKwh", "residentialTotalYiKwh")
PUBLIC = ROOT / "assets/public-data/electricity-demand.json"
BENCH = ROOT / "data/ingest/provincial-sector-benchmarks.json"
FORECAST = ROOT / "data/forecast/dual-scale-forecast-benchmarks.json"


def allocate(total, weights, digits=4):
    """按原权重约束分配，舍入尾差给最大项，分摊结果不得标为实测。"""
    if not weights or min(weights) < 0 or sum(weights) <= 0 or total <= 0:
        raise ValueError("缺少有效权重或总量")
    parts = [round(total * v / sum(weights), digits) for v in weights]
    i = weights.index(max(weights))
    parts[i] = round(parts[i] + total - sum(parts), digits)
    return parts


def harmonize(regions):
    ch = json.loads(PUBLIC.read_text("utf-8-sig"))["china"]
    nat = ch["national"]
    provinces = {p["name"]: p for p in ch["provinces"]}
    for reg in regions:
        code, yrs = reg["regionCode"], reg["years"]
        prov = provinces.get(reg["name"])
        reg["gdpGrowth2025Pct"] = GDP_2025[code]
        reg["growthSource"] = gdp_source(code,1)[1]
        for yr, row in yrs.items():
            sectors = row["sectors"]
            if [s["id"] for s in sectors] != ["pri","sec_he","sec_eq","sec_oth","tert"]:
                raise ValueError("行业不匹配 " + code)
            raw = [s["elecYiKwh"] for s in sectors] + [row["residentialElecYiKwh"]]
            base = [raw[0], sum(raw[1:4]), raw[4], raw[5]]
            src, groups = "", None
            if code == "CN":
                total = nat["demandYiKWh"][nat["years"].index(int(yr))]
                n = next((v for v in nat["sectoralPeriods"] if v["period"] == yr + "全年"), None)
                if n:
                    groups = [n[k + "YiKWh"] for k in ("primary","secondary","tertiary","residential")]
                    src = n["sourceUrl"]
            else:
                total = prov["annualDemand"][ch["annualYears"].index(int(yr))]
            if yr in ("2024","2025"):
                _, _, _, src, terms = SOURCES[code][int(yr)-2024]
                if terms:
                    parts = list(map(float,terms.split()))
                    if groups is not None and groups!=parts:
                        raise ValueError("全国分项已变动，需复核年度核对表")
                    groups=parts
            if total is None:
                status = "未取得同口径年值，保留原算例，仅供演示"
                total = sum(raw)
            else:
                status = "公开分项，二产细分按权重估算" if groups else "年度总量约束，行业分项按原权重估算"
            # 公开分项不平时，原值与差额单列，模型独立沿用原始权重，不摊平公报差额。
            consistent = groups and abs(sum(groups)-total)<1e-8
            if groups and not consistent:
                status = "公开四项原值另列，模型沿用原行业权重估算，不作实际分项归因"
            amounts = list(groups) if consistent else allocate(total, base)
            electric = [amounts[0], *allocate(amounts[1], raw[1:4]), amounts[2]]
            for s, v in zip(sectors, electric):
                s["elecYiKwh"] = v
            row["residentialElecYiKwh"] = amounts[3]
            row["calibration"] = {
                "totalYiKwh":total, "originalSumYiKwh":round(sum(raw),4),
                "breakdown":status, "reportedFourSectors":groups,
                "reportedMinusTotal":round(sum(groups)-total,4) if groups else None,
                "sourceUrl":src, "table":"assets/public-data/electricity-demand.json",
                "status":"example" if status.startswith("未取得") else "benchmark",
                "fourSectorsYiKwh":amounts
            }
        comp = yrs["2025"]["sectors"]
        y0 = sum(s["gdpYi"] for s in yrs["2024"]["sectors"])
        y1 = y0 * (1 + GDP_2025[code]/100)
        for s,v in zip(comp, allocate(y1,[x["gdpYi"] for x in comp],6)):
            s["gdpYi"] = v
        reg["gdpNote"] = "2024年为原模型不变价基数，2025年按公布的实际增长率衔接。行业增加值为权重分摊估计。"


def align_forecast(forecast):
    """同一基年只读一份口径，五省区相加，线损如需计入应另列。"""
    data = json.loads(BENCH.read_text("utf-8-sig"))
    refs = {r["regionCode"]:r["years"]["2025"]["calibration"] for r in data["regions"]}
    for region in forecast["regionsMidLong"]:
        code = region["id"]
        b = region["base2025"]
        members = [refs[k] for k in GROUP] if code == "CSG" else [refs[code]]
        b["totalDemandYiKwh"] = round(sum(m["totalYiKwh"] for m in members),4)
        for i,key in enumerate(PARTS):
            b[key] = round(sum(m["fourSectorsYiKwh"][i] for m in members),4)
        b["sectorBasis"] = "五省区分项加总，未另计西电东送线损" if code=="CSG" else members[0]["breakdown"]
    for r in forecast["regionsShortTerm"]:
        code = "HI" if r["id"]=="hn" else r["id"].upper()
        if code in refs:
            r["annual2025YiKwh"] = refs[code]["totalYiKwh"]
    return forecast


if __name__ == "__main__":
    f = align_forecast(json.loads(FORECAST.read_text("utf-8-sig")))
    FORECAST.write_bytes(json.dumps(f, ensure_ascii=False, indent=2).encode("utf-8"))
