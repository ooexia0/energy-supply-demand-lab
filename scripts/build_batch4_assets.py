#!/usr/bin/env python3
"""Build Batch 4 structured data assets for the 'Power-to-Economy' (电力看经济) monitoring hub.

Outputs:
  - data/econ/power-economy-monitor.json

Strictly enforces all statistical rules from docs/phase2-blueprint.md §3(四):
  1. Monthly fixed main table aligned to official monthly public granularity (primary, secondary
     with four high-energy-intensive sectors & high-tech/equipment manufacturing broken out where
     officially disclosed, tertiary, residential), coupled with ERA5 monthly CDD/HDD climate tags.
  2. Multi-frequency emerging sub-industry observation table (6 sub-industries) with explicit
     official source, real publication frequency, NBS '三新' vs Customs '新三样' caliber distinction,
     and strict '未发布' display whenever a period lacks official public data (zero interpolation).
  3. NBS 12 key industrial products official comparable YoY % vs sector electricity comparison,
     enforcing all 4 statistical guardrails (no cross-year raw output division; Jan-Feb combined
     & Spring Festival shift alignment; retail/export paired with PPI & volume index; fixed structural
     reminders for distributed PV provinces [鲁苏浙冀粤] and captive power provinces [鲁疆蒙桂滇]).
"""
from __future__ import annotations

import csv
import json
from pathlib import Path

if __package__:
    from . import nea_actuals
else:
    import nea_actuals

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "econ"


def _load_weather_summary() -> dict[str, dict]:
    csv_path = ROOT / "data" / "weather" / "monthly-degree-days.csv"
    with csv_path.open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))

    def month_load_avg(ym: str) -> dict:
        sub = [r for r in rows if r["year_month"] == ym and r["group"] != "hydro_basin"]
        if not sub:
            return {}
        n = len(sub)
        return {
            "stations": n,
            "tMeanC": round(sum(float(r["t_mean_c"]) for r in sub) / n, 2),
            "tAnomC": round(sum(float(r["t_anom_c"]) for r in sub) / n, 2),
            "cdd24": round(sum(float(r["cdd24"]) for r in sub) / n, 1),
            "hdd18": round(sum(float(r["hdd18"]) for r in sub) / n, 1),
        }

    def range_load_sum(yms: list[str]) -> dict:
        pts = [month_load_avg(ym) for ym in yms]
        pts = [p for p in pts if p]
        if not pts:
            return {}
        return {
            "months": len(pts),
            "avgTAnomC": round(sum(p["tAnomC"] for p in pts) / len(pts), 2),
            "cumCdd24": round(sum(p["cdd24"] for p in pts), 1),
            "cumHdd18": round(sum(p["hdd18"] for p in pts), 1),
        }

    def hydro_month(ym: str) -> list[dict]:
        sub = [r for r in rows if r["year_month"] == ym and r["group"] == "hydro_basin"]
        return [
            {
                "stationId": r["station_id"],
                "basinName": r["station_name"],
                "province": r["province"],
                "precipMm": float(r["precip_mm"]),
                "precipAnomPct": float(r["precip_anom_pct"]),
            }
            for r in sub
        ]

    oct26 = month_load_avg("2026-10")
    oct25 = month_load_avg("2025-10")
    sep26 = month_load_avg("2026-09")
    sep25 = month_load_avg("2025-09")
    ytd26_10 = range_load_sum([f"2026-{m:02d}" for m in range(1, 11)])
    ytd25_10 = range_load_sum([f"2025-{m:02d}" for m in range(1, 11)])
    janfeb26 = range_load_sum(["2026-01", "2026-02"])
    janfeb25 = range_load_sum(["2025-01", "2025-02"])
    h1_26 = range_load_sum([f"2026-{m:02d}" for m in range(1, 7)])
    h1_25 = range_load_sum([f"2025-{m:02d}" for m in range(1, 7)])
    q13_26 = range_load_sum([f"2026-{m:02d}" for m in range(1, 10)])
    q13_25 = range_load_sum([f"2025-{m:02d}" for m in range(1, 10)])
    full25 = range_load_sum([f"2025-{m:02d}" for m in range(1, 13)])
    full24 = range_load_sum([f"2024-{m:02d}" for m in range(1, 13)])

    return {
        "2026-10": {
            "current": oct26,
            "priorYear": oct25,
            "deltaCdd24": round(oct26["cdd24"] - oct25["cdd24"], 1),
            "deltaHdd18": round(oct26["hdd18"] - oct25["hdd18"], 1),
            "hydroBasins": hydro_month("2026-10"),
            "climateTag": (
                f"10大负荷中心均温距平 +{oct26['tAnomC']}℃，当月平均 CDD24={oct26['cdd24']}℃·日"
                f"（较上年10月华东华中异常秋老虎期少 {abs(round(oct26['cdd24'] - oct25['cdd24'], 1))}℃·日）、"
                f"HDD18={oct26['hdd18']}℃·日（同比少 {abs(round(oct26['hdd18'] - oct25['hdd18'], 1))}℃·日），"
                "同期居民生活用电同比下降6.4%。"
                "10月规上水电同比下降18.9%。控制区降水不等于入库流量，水电出力还受蓄水和运行安排影响。"
            ),
        },
        "2026-01_10": {
            "current": ytd26_10,
            "priorYear": ytd25_10,
            "deltaCdd24": round(ytd26_10["cumCdd24"] - ytd25_10["cumCdd24"], 1),
            "deltaHdd18": round(ytd26_10["cumHdd18"] - ytd25_10["cumHdd18"], 1),
            "climateTag": (
                f"1—10月10大负荷中心累计 CDD24={ytd26_10['cumCdd24']}℃·日（同比 "
                f"{ytd26_10['cumCdd24'] - ytd25_10['cumCdd24']:+.1f}℃·日）、累计 HDD18={ytd26_10['cumHdd18']}℃·日"
                f"（同比 {ytd26_10['cumHdd18'] - ytd25_10['cumHdd18']:+.1f}℃·日）；同期"
                "居民生活用电同比下降0.8%。气温的独立影响有待测算。"
            ),
        },
        "2026-09": {
            "current": sep26,
            "priorYear": sep25,
            "deltaCdd24": round(sep26["cdd24"] - sep25["cdd24"], 1),
            "deltaHdd18": round(sep26["hdd18"] - sep25["hdd18"], 1),
            "hydroBasins": hydro_month("2026-09"),
            "climateTag": (
                f"9月10大负荷中心平均 CDD24={sep26['cdd24']}℃·日，同期"
                "居民生活用电同比下降6.0%，规上水电发电量同比下降18.1%。控制区降水仅作气象参照。"
            ),
        },
        "2026-01_09": {
            "current": q13_26,
            "priorYear": q13_25,
            "deltaCdd24": round(q13_26["cumCdd24"] - q13_25["cumCdd24"], 1),
            "deltaHdd18": round(q13_26["cumHdd18"] - q13_25["cumHdd18"], 1),
            "climateTag": (
                f"前三季度10大负荷中心累计 CDD24={q13_26['cumCdd24']}℃·日、累计 HDD18={q13_26['cumHdd18']}℃·日，"
                "同期居民生活用电同比下降0.3%。"
            ),
        },
        "2026-01_06": {
            "current": h1_26,
            "priorYear": h1_25,
            "deltaCdd24": round(h1_26["cumCdd24"] - h1_25["cumCdd24"], 1),
            "deltaHdd18": round(h1_26["cumHdd18"] - h1_25["cumHdd18"], 1),
            "climateTag": (
                f"上半年10大负荷中心累计 HDD18={h1_26['cumHdd18']}℃·日、CDD24={h1_26['cumCdd24']}℃·日；"
                "同期居民生活用电同比增长3.1%，规上水电发电量同比增长9.3%。"
            ),
        },
        "2026-01_02": {
            "current": janfeb26,
            "priorYear": janfeb25,
            "deltaCdd24": round(janfeb26["cumCdd24"] - janfeb25["cumCdd24"], 1),
            "deltaHdd18": round(janfeb26["cumHdd18"] - janfeb25["cumHdd18"], 1),
            "climateTag": (
                f"1—2月合并期10大负荷中心累计 HDD18={janfeb26['cumHdd18']}℃·日，"
                "合并观察可减轻春节错月影响，1—2月全社会用电同比增长6.1%。"
            ),
        },
        "2025-full": {
            "current": full25,
            "priorYear": full24,
            "deltaCdd24": round(full25["cumCdd24"] - full24["cumCdd24"], 1),
            "deltaHdd18": round(full25["cumHdd18"] - full24["cumHdd18"], 1),
            "climateTag": (
                f"2025全年10大负荷中心累计 CDD24={full25['cumCdd24']}℃·日、HDD18={full25['cumHdd18']}℃·日；"
                "7月（10,226亿千瓦时）、8月（10,154亿千瓦时）连续两月单月破万亿度，10月居民生活用电同比增长23.9%。"
            ),
        },
        "2024-full": {
            "current": full24,
            "priorYear": {},
            "deltaCdd24": None,
            "deltaHdd18": None,
            "climateTag": (
                f"2024全年10大负荷中心累计 CDD24={full24['cumCdd24']}℃·日、HDD18={full24['cumHdd18']}℃·日；"
                "一季度低温雨雪叠加闰年多1天、盛夏长时高温共同拉动城乡居民生活用电全年高增 +10.6%。"
            ),
        },
    }


def _calc_pull_pp(part_yi: float | None, part_yoy: float | None, total_yi: float, total_yoy: float) -> float | None:
    """Exact base-period share pull contribution in percentage points: w_{i,0} * g_i."""
    if part_yi is None or part_yoy is None:
        return None
    base_total = total_yi / (1.0 + total_yoy / 100.0)
    base_part = part_yi / (1.0 + part_yoy / 100.0)
    share0 = base_part / base_total
    return round(share0 * part_yoy, 2)


def _sector_row(
    row_id: str,
    label: str,
    level: int,
    yi_kwh: float | None,
    yoy_pct: float | None,
    total_yi: float,
    total_yoy: float,
    disclosure_freq: str,
    note: str = "",
) -> dict:
    if yi_kwh is None and yoy_pct is None:
        return {
            "id": row_id,
            "label": label,
            "level": level,
            "status": "unpublished",
            "yiKWh": "未发布",
            "sharePct": "未发布",
            "yoyPct": "未发布",
            "pullPp": "未发布",
            "disclosureFreq": disclosure_freq,
            "note": note or "当期国家能源局月度快报未单列公开，严禁人工插值。",
        }
    share = round(yi_kwh / total_yi * 100.0, 2) if yi_kwh is not None else None
    pull = _calc_pull_pp(yi_kwh, yoy_pct, total_yi, total_yoy) if (yi_kwh is not None and yoy_pct is not None) else None
    return {
        "id": row_id,
        "label": label,
        "level": level,
        "status": "published",
        "yiKWh": yi_kwh if yi_kwh is not None else "未发布",
        "sharePct": share if share is not None else "未发布",
        "yoyPct": yoy_pct if yoy_pct is not None else "未发布",
        "pullPp": pull if pull is not None else "未发布",
        "disclosureFreq": disclosure_freq,
        "note": note,
    }


def build_monthly_main_table(weather: dict[str, dict]) -> dict:
    raw_periods = [
        {
            "periodId": "2026-10",
            "periodLabel": "2026年10月（当月）",
            "periodType": "monthly",
            "publishDate": "2026-11-23",
            "sourceName": "国家能源局《2026年1-10月份全社会用电量同比增长3.7%》",
            "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html",
            "nbsIndVaYoYPct": 4.8,
            "nbsGenYiKWh": 7939.7,
            "nbsGenYoYPct": -2.1,
            "totalYiKWh": 8709,
            "totalYoYPct": 1.6,
            "twoYearCagrNote": "上年10月基数高达+10.4%（2025年月度最高），以2024年10月为基准两年复合增速为+6.1%。",
            "rows": [
                ("total", "全社会用电量合计", 0, 8709, 1.6, "月度固定公开", "较9月回升0.4个百分点；高于同期规上工业发电量增速（-2.1%）3.7个百分点"),
                ("primary", "第一产业", 0, 124, 3.3, "月度固定公开", "现代设施农业、畜牧水产增氧温控电气化平稳推进"),
                ("secondary", "第二产业合计", 0, 5790, 1.8, "月度固定公开", "其中工业用电量 5,742 亿千瓦时（同比 +2.0%），对应当月规上工业增加值 +4.8%"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, None, None, "季报/年报披露（月度快报未单列）", "国家能源局10月快报未单列；对照统计局10月黑色冶金增加值-1.7%、有色-4.4%、非金属矿物-2.3%、化工+1.3%"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 1111, 6.5, "月度固定公开", "单月拉动全社会用电增长 +0.79 个百分点，贡献二产当月用电增量的 66%"),
                ("tertiary", "第三产业合计", 0, 1714, 6.3, "月度固定公开", "充换电（186亿，+59.4%）与互联网数据服务（99亿，+34.7%）合计拉动全社会 +1.11 个百分点"),
                ("residential", "城乡居民生活", 0, 1081, -6.4, "月度固定公开", "上年同期增长23.9%，以2024年10月为基准两年年均增长7.7%"),
            ],
        },
        {
            "periodId": "2026-01_10",
            "periodLabel": "2026年1—10月（累计）",
            "periodType": "cumulative",
            "publishDate": "2026-11-23",
            "sourceName": "国家能源局《2026年1-10月份全社会用电量同比增长3.7%》",
            "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html",
            "nbsIndVaYoYPct": 5.3,
            "nbsGenYiKWh": 82904,
            "nbsGenYoYPct": 1.8,
            "totalYiKWh": 89442,
            "totalYoYPct": 3.7,
            "twoYearCagrNote": "全社会用电累计增速（+3.7%）高于规上工业发电量累计增速（+1.8%）1.9个百分点，两项统计范围不同，不能将差额直接归因于分布式光伏自发自用。",
            "rows": [
                ("total", "全社会用电量合计", 0, 89442, 3.7, "月度固定公开", "二产与三产合计拉动 +3.80 个百分点，抵消了居民生活用电回落的影响"),
                ("primary", "第一产业", 0, 1306, 3.4, "月度固定公开", "乡村产业电气化稳步增长"),
                ("secondary", "第二产业合计", 0, 56886, 3.9, "月度固定公开", "其中工业用电量 56,372 亿千瓦时（同比 +4.1%），对应1—10月规上工业增加值 +5.3%"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, None, None, "季报/年报披露（月度快报未单列）", "国家能源局1—10月快报未单列定量增速，严守不插值原则如实标“未发布”"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 10729, 8.5, "月度固定公开", "累计突破1万亿千瓦时，高出制造业平均水平逾4个百分点，拉动全社会 +0.98 个百分点"),
                ("tertiary", "第三产业合计", 0, 17823, 6.8, "月度固定公开", "充换电（1,500亿，+55.9%）与互联网数据服务（892亿，+40.8%）持续领跑"),
                ("residential", "城乡居民生活", 0, 13427, -0.8, "月度固定公开", "与气温指标对照观察，尚未剥离天气影响"),
            ],
        },
        {
            "periodId": "2026-09",
            "periodLabel": "2026年9月（当月）",
            "periodType": "monthly",
            "publishDate": "2026-10-21",
            "sourceName": "国家能源局《2026年1-9月全社会用电量同比增长3.9%》",
            "sourceUrl": "https://www.nea.gov.cn/20261021/bab7b2135e424adeaacf169cb40115ae/c.html",
            "nbsIndVaYoYPct": None,
            "nbsGenYiKWh": 8293.6,
            "nbsGenYoYPct": -1.2,
            "totalYiKWh": 8997,
            "totalYoYPct": 1.2,
            "twoYearCagrNote": "9月上中旬受台风降雨影响华东华中南方降温需求下降，居民用电同比-6.0%。",
            "rows": [
                ("total", "全社会用电量合计", 0, 8997, 1.2, "月度固定公开", "高于同期规上工业发电量增速（-1.2%）2.4个百分点"),
                ("primary", "第一产业", 0, 135, 4.1, "月度固定公开", "秋收秋种及畜牧养殖用电平稳"),
                ("secondary", "第二产业合计", 0, 5800, 1.7, "月度固定公开", "其中工业用电量 5,751 亿千瓦时（同比 +1.8%）"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, None, None, "季报/年报披露（月度快报未单列）", "当期月度快报未单列公开"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 1167, 4.6, "月度固定公开", "单月拉动全社会用电增长 +0.58 个百分点"),
                ("tertiary", "第三产业合计", 0, 1852, 4.9, "月度固定公开", "充换电 168 亿千瓦时（+57.0%）、互联网数据服务 98 亿千瓦时（+35.4%）"),
                ("residential", "城乡居民生活", 0, 1210, -6.0, "月度固定公开", "受台风降雨致降温负荷回落影响"),
            ],
        },
        {
            "periodId": "2026-01_09",
            "periodLabel": "2026年1—9月（前三季度）",
            "periodType": "cumulative",
            "publishDate": "2026-10-21",
            "sourceName": "国家能源局《2026年1-9月全社会用电量同比增长3.9%》",
            "sourceUrl": "https://www.nea.gov.cn/20261021/bab7b2135e424adeaacf169cb40115ae/c.html",
            "nbsIndVaYoYPct": None,
            "nbsGenYiKWh": None,
            "nbsGenYoYPct": None,
            "totalYiKWh": 80734,
            "totalYoYPct": 3.9,
            "twoYearCagrNote": "前三季度高技术及装备制造、充换电、算力中心三大新动能合计贡献超四成新增电量。",
            "rows": [
                ("total", "全社会用电量合计", 0, 80734, 3.9, "月度固定公开", "前三季度总体平稳向优"),
                ("primary", "第一产业", 0, 1182, 3.4, "月度固定公开", "农业农村电气化稳步推进"),
                ("secondary", "第二产业合计", 0, 51098, 4.1, "月度固定公开", "其中工业用电量 50,632 亿千瓦时（同比 +4.3%）"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, None, None, "季报/年报披露（月度快报未单列）", "国家能源局1—9月快报未单列定量值"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 9619, 8.7, "月度固定公开", "拉动全社会用电增长 +0.99 个百分点"),
                ("tertiary", "第三产业合计", 0, 16109, 6.8, "月度固定公开", "充换电 1,315 亿千瓦时（+55.4%）、互联网数据服务 793 亿千瓦时（+41.6%）"),
                ("residential", "城乡居民生活", 0, 12346, -0.3, "月度固定公开", "基本与上年同期持平"),
            ],
        },
        {
            "periodId": "2026-01_06",
            "periodLabel": "2026年1—6月（上半年）",
            "periodType": "cumulative",
            "publishDate": "2026-07-30",
            "sourceName": "国家能源局《2026年上半年全国电力供需与全社会用电通报》",
            "sourceUrl": "https://www.nea.gov.cn/20260730/3ce671c387574eeeb120fc3825be0399/c.html",
            "nbsIndVaYoYPct": 5.4,
            "nbsGenYiKWh": 47501,
            "nbsGenYoYPct": 3.5,
            "totalYiKWh": 50999,
            "totalYoYPct": 5.3,
            "twoYearCagrNote": "上半年工业用电 32,760 亿千瓦时（+5.3%），风光发电量占全社会用电量比重达 24.6%。",
            "rows": [
                ("total", "全社会用电量合计", 0, 50999, 5.3, "月度固定公开", "高于同期规上工业发电量增速（+3.5%）1.8个百分点"),
                ("primary", "第一产业", 0, 711, 4.9, "月度固定公开", "夏收夏种排灌及设施农业支撑"),
                ("secondary", "第二产业合计", 0, 33057, 5.1, "月度固定公开", "其中工业用电量 32,760 亿千瓦时（+5.3%），对应上半年规上工业增加值 +5.4%"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, None, None, "季报/年报披露", "该期快报未单列定量值"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 6008, 9.8, "月度固定公开", "国家能源局披露上半年高技术及装备制造用电 6,008 亿千瓦时（+9.8%），增量占制造业总增量的 45.5%"),
                ("tertiary", "第三产业合计", 0, 9916, 8.0, "月度固定公开", "充换电 810 亿千瓦时（+56.9%）、互联网数据服务 494 亿千瓦时（+44.0%），合计拉高全社会 0.9 个百分点"),
                ("residential", "城乡居民生活", 0, 7315, 3.1, "月度固定公开", "上半年城乡居民生活用电温和增长 +3.1%"),
            ],
        },
        {
            "periodId": "2026-01_02",
            "periodLabel": "2026年1—2月（春节合并期）",
            "periodType": "jan_feb_merged",
            "publishDate": "2026-03-17",
            "sourceName": "国家能源局《2026年1-2月份全社会用电量同比增长6.1%》",
            "sourceUrl": "https://xbj.nea.gov.cn/dtyw/hyxx/index_9.html",
            "nbsIndVaYoYPct": 6.3,
            "nbsGenYiKWh": 15718,
            "nbsGenYoYPct": 4.1,
            "totalYiKWh": 16546,
            "totalYoYPct": 6.1,
            "twoYearCagrNote": "1—2月合并统计对齐国家统计局规上工业口径，消除2025年（除夕1月28日）与2026年（除夕2月16日）春节公历错月干扰。",
            "rows": [
                ("total", "全社会用电量合计", 0, 16546, 6.1, "1—2月合并公开", "与同期规上工业增加值（+6.3%）高度吻合"),
                ("primary", "第一产业", 0, 223, 7.4, "1—2月合并公开", "冬季设施农业保温补光用电较快增长"),
                ("secondary", "第二产业合计", 0, 10279, 6.3, "1—2月合并公开", "复工复产节奏平稳，扭转上年低基数效应"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, None, None, "季报/年报披露", "1—2月快报未单列公开"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, None, 10.6, "1—2月合并公开（仅增速）", "官方通报同比增速 +10.6%，快报未单列绝对电量"),
                ("tertiary", "第三产业合计", 0, 3231, 8.3, "1—2月合并公开", "春节文旅出行带动充换电（+55.1%）与互联网数据服务（+46.2%）高增"),
                ("residential", "城乡居民生活", 0, 2813, 2.7, "1—2月合并公开", "1月寒潮采暖与2月回暖相抵后温和增长"),
            ],
        },
        {
            "periodId": "2025-full",
            "periodLabel": "2025年全年（1—12月）",
            "periodType": "annual",
            "publishDate": "2026-01-21",
            "sourceName": "国家能源局《2025年全社会用电量同比增长5.0%》及中电联《2025-2026年度全国电力供需形势分析预测报告》",
            "sourceUrl": "https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html",
            "nbsIndVaYoYPct": 5.9,
            "nbsGenYiKWh": 97159,
            "nbsGenYoYPct": 2.2,
            "totalYiKWh": 103682,
            "totalYoYPct": 5.0,
            "twoYearCagrNote": "年度用电量全球首次突破10万亿千瓦时（同期全口径发电量105,752.5亿千瓦时，+4.8%；规上工业发电量97,159亿千瓦时，+2.2%）。",
            "rows": [
                ("total", "全社会用电量合计", 0, 103682, 5.0, "年度公报完整公开", "同期不变价 GDP +5.0%，宏观电力消费弹性系数 1.00"),
                ("primary", "第一产业", 0, 1494, 9.9, "年度公报完整公开", "乡村电气化保持近两位数高增"),
                ("secondary", "第二产业合计", 0, 66366, 3.7, "年度公报完整公开", "新旧动能加速转换，传统高载能放缓与高端制造扩张分化显著"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, 25510, 1.8, "中电联年度报告公开", "中电联披露全年同比 +1.8%（分季 Q1 +1.1%、Q2 +0.7%、Q3 +3.2%、Q4 +2.3%，其中有色 +1.7%）；电量衔接站内分省基准库"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 11790, 9.0, "年度整编公开", "衔接站内2020—2025分省行业整编库及中电联年度通报，增速高出二产整体5.3个百分点"),
                ("tertiary", "第三产业合计", 0, 19942, 8.2, "年度公报完整公开", "充换电 +48.8%、信息传输软件和信息技术服务业 +17.0%，全国算力中心总用电 1,700 亿千瓦时"),
                ("residential", "城乡居民生活", 0, 15880, 6.3, "年度公报完整公开", "7—8月连续单月破万亿度及10月南方晚秋高温共同推升"),
            ],
        },
        {
            "periodId": "2024-full",
            "periodLabel": "2024年全年（1—12月）",
            "periodType": "annual",
            "publishDate": "2025-01-20",
            "sourceName": "国家能源局《2024年全社会用电量同比增长6.8%》及中电联《中国电力行业年度发展报告2025》",
            "sourceUrl": "https://www.nea.gov.cn/20250120/4f7f249bac714e7693adecac996d742f/c.html",
            "nbsIndVaYoYPct": 5.8,
            "nbsGenYiKWh": 94181,
            "nbsGenYoYPct": 4.6,
            "totalYiKWh": 98521,
            "totalYoYPct": 6.8,
            "twoYearCagrNote": "各季度同比分别增长 9.8%、6.5%、7.6%、3.6%，呈现前高后低特征。",
            "rows": [
                ("total", "全社会用电量合计", 0, 98521, 6.8, "年度公报完整公开", "二产、三产、居民分别拉动约 3.36、1.80、1.56 个百分点"),
                ("primary", "第一产业", 0, 1357, 6.3, "年度公报完整公开", "农林牧渔电气化持续提升"),
                ("secondary", "第二产业合计", 0, 63874, 5.1, "年度公报完整公开", "对全社会用电增长贡献率达 49.9%"),
                ("sec_high_energy", "其中：四大高载能行业合计", 1, 25059, 2.2, "中电联年报/基准库公开", "钢铁建材承压与有色化工增长相抵后低速增长"),
                ("sec_high_tech_eq", "其中：高技术及装备制造业合计", 1, 10815, 10.3, "国家能源局/中电联公开", "高出制造业平均增速5.2个百分点（新能源整车+34.3%、风电设备+26.6%、光伏设备+19.2%）"),
                ("tertiary", "第三产业合计", 0, 18348, 9.9, "年度公报完整公开", "充换电服务业 811 亿千瓦时（+50.9%），互联网和相关服务 +21.7%"),
                ("residential", "城乡居民生活", 0, 14942, 10.6, "年度公报完整公开", "一季度寒潮闰年与盛夏高温双重拉动"),
            ],
        },
    ]

    formatted_periods = []
    for p in raw_periods:
        rows_out = []
        for row_id, label, level, yi, yoy, freq, note in p["rows"]:
            r = _sector_row(row_id, label, level, yi, yoy, p["totalYiKWh"], p["totalYoYPct"], freq, note)
            if row_id == "total":
                r["pullPp"] = p["totalYoYPct"]
                r["sharePct"] = 100.0
            rows_out.append(r)
        formatted_periods.append(
            {
                "periodId": p["periodId"],
                "periodLabel": p["periodLabel"],
                "periodType": p["periodType"],
                "publishDate": p["publishDate"],
                "sourceName": p["sourceName"],
                "sourceUrl": p["sourceUrl"],
                "nbsIndVaYoYPct": p["nbsIndVaYoYPct"],
                "nbsGenYiKWh": p["nbsGenYiKWh"],
                "nbsGenYoYPct": p["nbsGenYoYPct"],
                "totalYiKWh": p["totalYiKWh"],
                "totalYoYPct": p["totalYoYPct"],
                "twoYearCagrNote": p["twoYearCagrNote"],
                "climateCoupling": weather.get(p["periodId"], {}),
                "sectors": rows_out,
            }
        )

    if __package__:
        from .south_monthly import load_inputs, validate_inputs
    else:
        from south_monthly import load_inputs, validate_inputs
    gx = validate_inputs(load_inputs())['广西','2026-10']
    southern_oct_strip = [
        {
            "province": "广东",
            "period": "2026-10",
            "wholeSocietyYiKWh": 928.72,
            "wholeSocietyYoYPct": 6.81,
            "industrialElecNote": "1—9月规上工业累计用电 4,329.11 亿千瓦时（+7.6%），10月全社会单月较上年同月（869.50亿）增长 +6.81%",
            "indVaYoYPct": 5.5,
            "seriesCode": "S5108119 / M0004462",
            "toolHref": "#tools/econ",
        },
        {
            "province": "广西",
            "period": "2026-10",
            "wholeSocietyYiKWh": gx['value'],
            "wholeSocietyYoYPct": gx['yoy'],
            "industrialElecNote": f"广西电网初步数据。工业用电{gx['industrial']}亿千瓦时，同比增长{gx['industrialYoy']}%；第三产业增长{gx['servicesYoy']}%。",
            "indVaYoYPct": -1.5,
            "seriesCode": "M6314426 / M6314439 / M0004465",
            "toolHref": "#tools/lmdi-econ",
        },
        {
            "province": "云南",
            "period": "2026-10",
            "wholeSocietyYiKWh": "未发布",
            "wholeSocietyYoYPct": "未发布",
            "industrialElecNote": "10月规上工业增加值增长1.9%。累计电量差分仅作旁证，不作为单月直接发布值。",
            "indVaYoYPct": 1.9,
            "seriesCode": "M0004480 / S0029488",
            "toolHref": "#tools/lmdi-econ",
        },
        {
            "province": "贵州",
            "period": "2026-10",
            "wholeSocietyYiKWh": "未发布",
            "wholeSocietyYoYPct": "未发布",
            "industrialElecNote": "规上工业增加值与全社会用电量统计范围不同，不据工业增速补推缺失电量。",
            "indVaYoYPct": 9.5,
            "seriesCode": "M0004477 / S0029481",
            "toolHref": "#tools/econ",
        },
        {
            "province": "海南",
            "period": "2026-10",
            "wholeSocietyYiKWh": 51.11,
            "wholeSocietyYoYPct": 11.11,
            "industrialElecNote": "10月全社会用电 51.11 亿千瓦时（同比 +11.11%），其中工业用电 16.41 亿千瓦时（+0.67%）。工业用电、规上工业增加值与全社会用电范围不同。",
            "indVaYoYPct": -17.6,
            "seriesCode": "M6310014 / M6407518 / M0004468",
            "toolHref": "#tools/econ",
        },
    ]

    return {
        "defaultPrimaryPeriod": "2026-10",
        "defaultComparePeriod": "2026-01_10",
        "periods": formatted_periods,
        "southernProvincesLatest": southern_oct_strip,
        "linkedTools": [
            {"label": "粤琼黔分行业月度拉动测算", "href": "#tools/econ"},
            {"label": "10省区标准 LMDI 分解与 16 部门投入产出传导", "href": "#tools/lmdi-econ"},
            {"label": "10省区气象度日与春节错期还原回测", "href": "#tools/weather-norm"},
        ],
    }


def build_emerging_subsectors_table() -> dict:
    observation_columns = [
        {"colId": "2024-full", "label": "2024全年"},
        {"colId": "2025-Q1_H1", "label": "2025年季报/半年报"},
        {"colId": "2025-full", "label": "2025全年"},
        {"colId": "2026-01_02", "label": "2026年1—2月"},
        {"colId": "2026-01_06", "label": "2026年1—6月"},
        {"colId": "2026-01_09", "label": "2026年1—9月"},
        {"colId": "2026-10", "label": "2026年10月当月"},
        {"colId": "2026-01_10", "label": "2026年1—10月累计"},
    ]

    items = [
        {
            "id": "EMERG-01",
            "name": "新能源汽车整车制造",
            "gbCode": "GB/T 4754 C3612（属第二产业 · 汽车制造业）",
            "sourceOrg": "中国电力企业联合会（中电联） / 国家能源局新闻发布会",
            "realFrequency": "季度 / 半年度 / 年度报告披露（月度快报不单列定量值）",
            "frequencyBadge": "季报 / 年报 / 不定期通报",
            "caliberGroup": "国家统计局“三新”工业制造端 + 海关“新三样”终端整车交集",
            "physicalProxyNote": "同步对照统计局月度规上新能源汽车实物产量：2026年10月 202.7 万辆（+17.1%），1—10月 1,448.2 万辆（+12.7%）",
            "observations": {
                "2024-full": {"status": "published", "display": "同比 +34.3%", "yoyPct": 34.3, "yiKWh": "未发布", "sourceUrl": "https://www.cpnn.com.cn/news/hy/202507/t20250711_1815774.html"},
                "2025-Q1_H1": {"status": "published", "display": "Q1日均 +40.6% / H1 +13.0%", "yoyPct": 13.0, "yiKWh": "未发布", "sourceUrl": "https://www.cpnn.com.cn/news/dianli2023/202504/t20250425_1794104.html"},
                "2025-full": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布", "note": "全国能源工作会议仅定性披露1—11月超20%，全年精确值未单列公报"},
                "2026-01_02": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_06": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_09": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布", "note": "能源局1—10月快报仅定性提及用电量较高，未披露四位码定量增速"},
            },
        },
        {
            "id": "EMERG-02",
            "name": "光伏设备及元器件制造",
            "gbCode": "GB/T 4754 C3825（属第二产业 · 电气机械和器材制造业）",
            "sourceOrg": "中国电力企业联合会（中电联）定期供需报告",
            "realFrequency": "季度 / 年度报告不定期披露（月度快报不单列；注：多晶硅棒前道常计入化学原料或非金属矿物大类）",
            "frequencyBadge": "季报 / 年报披露",
            "caliberGroup": "国家统计局战略性新兴/“三新”工业口径（区别于海关太阳能电池出口金额）",
            "physicalProxyNote": "同步对照统计局月度太阳能电池（光伏电池）产量：2026年10月 7,310 万千瓦（-1.3%），1—10月 65,117 万千瓦（-12.6%，行业自律控产去库）",
            "observations": {
                "2024-full": {"status": "published", "display": "同比 +19.2%（Q1 +69.4%）", "yoyPct": 19.2, "yiKWh": "未发布", "sourceUrl": "https://www.cpnn.com.cn/news/hy/202507/t20250711_1815774.html"},
                "2025-Q1_H1": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2025-full": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_02": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_06": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_09": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
            },
        },
        {
            "id": "EMERG-03",
            "name": "风能原动设备制造",
            "gbCode": "GB/T 4754 C3414（属第二产业 · 通用设备制造业）",
            "sourceOrg": "中国电力企业联合会（中电联）定期供需报告",
            "realFrequency": "季度 / 年度报告不定期披露（月度快报不单列）",
            "frequencyBadge": "季报 / 年报披露",
            "caliberGroup": "国家统计局“三新”清洁能源装备制造口径（不属于外贸出口“新三样”）",
            "physicalProxyNote": "同步对照统计局通用设备制造业增加值（10月 +8.5% / 1—10月 +8.2%）及发电机组产量（1—10月 29,887 万千瓦，-1.1%；2025全年 +37.6%）",
            "observations": {
                "2024-full": {"status": "published", "display": "同比 +26.6%", "yoyPct": 26.6, "yiKWh": "未发布", "sourceUrl": "https://www.cpnn.com.cn/news/hy/202507/t20250711_1815774.html"},
                "2025-Q1_H1": {"status": "published", "display": "Q1日均 +46.4%", "yoyPct": 46.4, "yiKWh": "未发布", "sourceUrl": "https://www.cpnn.com.cn/news/dianli2023/202504/t20250425_1794104.html"},
                "2025-full": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布", "note": "全国能源工作会议仅定性披露1—11月超30%，全年精确值未单列"},
                "2026-01_02": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_06": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_09": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
            },
        },
        {
            "id": "EMERG-04",
            "name": "锂离子电池制造",
            "gbCode": "GB/T 4754 C3841（属第二产业 · 电气机械和器材制造业）",
            "sourceOrg": "工信部电子信息司 / 国家统计局（投资与实物产量口径）",
            "realFrequency": "四位码行业用电量无固定公开渠道；工信部双月/季度公布全国锂电池产量(GWh)，统计局不定期披露行业投资增速",
            "frequencyBadge": "不定期通报（电量未单列）",
            "caliberGroup": "外贸“新三样”（锂离子蓄电池）核心对应项；国内生产端归入电气机械大类",
            "physicalProxyNote": "统计局披露2026年上半年锂离子电池制造业固定资产投资同比 +24.4%（1—4月 +28.8%），极片涂布烘烤与化成工序为连续稳定负荷",
            "observations": {
                "2024-full": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2025-Q1_H1": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2025-full": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_02": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_06": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布", "note": "仅披露上半年行业投资 +24.4%，四位码用电量未公开"},
                "2026-01_09": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2026-01_10": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
            },
        },
        {
            "id": "EMERG-05",
            "name": "互联网数据服务（算力中心）",
            "gbCode": "GB/T 4754 I6450（属第三产业 · 互联网和相关服务；另含国家能源局年度全口径算力设施专项统计）",
            "sourceOrg": "国家能源局月度通报 + 年度全国算力中心专项统计",
            "realFrequency": "月度公开（I6450互联网数据服务用电量）+ 年度公开（跨行业全口径算力中心总用电量）",
            "frequencyBadge": "月度 + 年度双轨公开",
            "caliberGroup": "国家统计局数字经济/“三新”服务业核心项（注意：I6450不含电信运营商自用机房与制造企业自建智算中心）",
            "physicalProxyNote": "2025年国家能源局全口径算力中心总用电 1,700 亿千瓦时（占全社会 1.6%），近三年八大枢纽算力用电年均增约 39.5%",
            "observations": {
                "2024-full": {"status": "published", "display": "互联网和相关服务 +21.7%", "yoyPct": 21.7, "yiKWh": "未发布", "sourceUrl": "https://www.nea.gov.cn/20250120/4f7f249bac714e7693adecac996d742f/c.html"},
                "2025-Q1_H1": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2025-full": {"status": "published", "display": "全口径算力中心 1,700亿度（信息传输软件大类 +17.0%）", "yoyPct": 17.0, "yiKWh": 1700, "sourceUrl": "https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html"},
                "2026-01_02": {"status": "published", "display": "同比 +46.2%（电量未单列）", "yoyPct": 46.2, "yiKWh": "未发布", "sourceUrl": "https://xbj.nea.gov.cn/dtyw/hyxx/index_9.html"},
                "2026-01_06": {"status": "published", "display": "494 亿千瓦时（+44.0%）", "yoyPct": 44.0, "yiKWh": 494, "sourceUrl": "https://www.nea.gov.cn/20260715/ca1da417932c4fbfa26c0006f272d691/c.html"},
                "2026-01_09": {"status": "published", "display": "793 亿千瓦时（+41.6%）", "yoyPct": 41.6, "yiKWh": 793, "sourceUrl": "https://www.nea.gov.cn/20261021/bab7b2135e424adeaacf169cb40115ae/c.html"},
                "2026-10": {"status": "published", "display": "99 亿千瓦时（+34.7%）", "yoyPct": 34.7, "yiKWh": 99, "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
                "2026-01_10": {"status": "published", "display": "892 亿千瓦时（+40.8%）", "yoyPct": 40.8, "yiKWh": 892, "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
            },
        },
        {
            "id": "EMERG-06",
            "name": "充换电服务业",
            "gbCode": "电力行业用电分类单列项（归属第三产业；注：不含居民社区报装到户的私人慢充桩电量）",
            "sourceOrg": "国家能源局月度全社会用电通报 / 中电联",
            "realFrequency": "月度固定披露（自2026年起国家能源局月报稳定同步披露当月及累计电量与增速）",
            "frequencyBadge": "月度固定公开",
            "caliberGroup": "国家统计局“三新”现代服务业与终端交通电气化核心观测项",
            "physicalProxyNote": "2025年末全国新能源汽车保有量 4,397 万辆（年增 1,257 万辆）、充电桩产量 574.5 万个（+11.0%），存量车队扩张驱动充电电量维持 50%+ 高增",
            "observations": {
                "2024-full": {"status": "published", "display": "811 亿千瓦时（+50.9%）", "yoyPct": 50.9, "yiKWh": 811, "sourceUrl": "https://www.nea.gov.cn/20250120/4f7f249bac714e7693adecac996d742f/c.html"},
                "2025-Q1_H1": {"status": "unpublished", "display": "未发布", "yoyPct": "未发布", "yiKWh": "未发布"},
                "2025-full": {"status": "published", "display": "同比 +48.8%（约1,207亿度）", "yoyPct": 48.8, "yiKWh": "未发布", "sourceUrl": "https://www.nea.gov.cn/20260121/715f79826488476a9162da7c8bd77c80/c.html"},
                "2026-01_02": {"status": "published", "display": "同比 +55.1%（电量未单列）", "yoyPct": 55.1, "yiKWh": "未发布", "sourceUrl": "https://xbj.nea.gov.cn/dtyw/hyxx/index_9.html"},
                "2026-01_06": {"status": "published", "display": "810 亿千瓦时（+56.9%）", "yoyPct": 56.9, "yiKWh": 810, "sourceUrl": "https://www.nea.gov.cn/20260715/ca1da417932c4fbfa26c0006f272d691/c.html"},
                "2026-01_09": {"status": "published", "display": "1,315 亿千瓦时（+55.4%）", "yoyPct": 55.4, "yiKWh": 1315, "sourceUrl": "https://www.nea.gov.cn/20261021/bab7b2135e424adeaacf169cb40115ae/c.html"},
                "2026-10": {"status": "published", "display": "186 亿千瓦时（+59.4%）", "yoyPct": 59.4, "yiKWh": 186, "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
                "2026-01_10": {"status": "published", "display": "1,500 亿千瓦时（+55.9%）", "yoyPct": 55.9, "yiKWh": 1500, "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html"},
            },
        },
    ]

    caliber_distinction = {
        "title": "国家统计局“三新”工业/服务业口径 vs 海关总署外贸出口“新三样”口径严正辨析",
        "sanXinIndustrial": (
            "国家统计局“三新”（新产业、新业态、新商业模式）及高技术/装备制造业统计按《国民经济行业分类》（GB/T 4754-2017）法人主营活动归口，"
            "衡量国内全部生产基地（无论内销或出口）的不变价增加值、实物产量及生产厂区全口径耗电量，并涵盖风电装备、工业机器人、集成电路、算力服务、充换电等完整链条。"
        ),
        "xinSanYangExport": (
            "海关总署外贸出口“新三样”特指海关 HS 编码下的三类终端出口商品——电动载人汽车、锂离子蓄电池、太阳能电池，通常以人民币计价名义出口金额公布。"
            "当光伏组件或碳酸锂价格大幅波动时，名义出口金额增速与国内实物产量（GW / GWh / 万辆）及工厂用电增速会出现剧烈背离，研判产电耦合时严禁将海关出口额增速直接当作行业生产或用电增速。"
        ),
        "noInterpolationRule": (
            "缺失期次硬性准则：中电联与国家能源局对四位码细分制造业（新能源汽车整车、光伏设备、风电设备、锂电池）并非每月单列披露。"
            "凡当期官方未公开发布定量数值的期次，本表一律如实显示“未发布”，严禁采用大类增速折算、线性插值或季节平滑填补。"
        ),
    }

    return {
        "columns": observation_columns,
        "caliberDistinction": caliber_distinction,
        "subsectors": items,
    }


def build_industrial_products_comparison() -> dict:
    products = [
        {
            "id": "PROD-01",
            "name": "粗钢",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万吨",
            "mappedIndustry": "黑色金属冶炼和压延加工业",
            "unitElecBenchmark": "长流程转炉 150—220 kWh/吨；短流程电炉 380—450 kWh/吨",
            "periods": {
                "2026-10": {"output": 7083, "officialComparableYoYPct": -1.6, "industryVaYoYPct": -1.7},
                "2026-01_10": {"output": 79561, "officialComparableYoYPct": -2.8, "industryVaYoYPct": 1.4},
                "2026-01_06": {"output": 49995, "officialComparableYoYPct": -3.0, "industryVaYoYPct": 2.1},
                "2026-01_02": {"output": 16034, "officialComparableYoYPct": -3.6, "industryVaYoYPct": 2.2},
                "2025-full": {"output": 96081, "officialComparableYoYPct": -4.4, "industryVaYoYPct": 4.5},
            },
            "couplingDiagnosis": "10月粗钢降幅（-1.6%）显著小于生铁（-4.1%），表明废钢短流程电炉开工占比边际提升，加之特钢深加工拉长轧制工序，使黑色冶金用电韧性强于生铁产量。",
        },
        {
            "id": "PROD-02",
            "name": "生铁",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万吨",
            "mappedIndustry": "黑色金属冶炼和压延加工业（高炉长流程）",
            "unitElecBenchmark": "高炉鼓风、烧结球团与制氧综合电耗约 110—150 kWh/吨铁",
            "periods": {
                "2026-10": {"output": 6307, "officialComparableYoYPct": -4.1, "industryVaYoYPct": -1.7},
                "2026-01_10": {"output": 69152, "officialComparableYoYPct": -3.1, "industryVaYoYPct": 1.4},
                "2026-01_06": {"output": 42664, "officialComparableYoYPct": -2.8, "industryVaYoYPct": 2.1},
                "2026-01_02": {"output": 13770, "officialComparableYoYPct": -2.7, "industryVaYoYPct": 2.2},
                "2025-full": {"output": 83604, "officialComparableYoYPct": -3.0, "industryVaYoYPct": 4.5},
            },
            "couplingDiagnosis": "高炉长流程持续受粗钢产量调控与地产用钢收缩压制；部分大型钢企配套煤气余压余热自备发电，高炉减产时自备发电同步减少，公用网下网电量降幅可能小于生铁降幅。",
        },
        {
            "id": "PROD-03",
            "name": "水泥",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万吨",
            "mappedIndustry": "非金属矿物制品业",
            "unitElecBenchmark": "熟料煅烧与水泥粉磨综合电耗 78—92 kWh/吨",
            "periods": {
                "2026-10": {"output": 14375, "officialComparableYoYPct": -1.3, "industryVaYoYPct": -2.3},
                "2026-01_10": {"output": 127229, "officialComparableYoYPct": -7.9, "industryVaYoYPct": -2.9},
                "2026-01_06": {"output": 73585, "officialComparableYoYPct": -8.0, "industryVaYoYPct": -2.8},
                "2026-01_02": {"output": 17827, "officialComparableYoYPct": 6.8, "industryVaYoYPct": 2.5},
                "2025-full": {"output": 169314, "officialComparableYoYPct": -6.9, "industryVaYoYPct": -0.6},
            },
            "couplingDiagnosis": "1—2月受基建早春赶工拉动短暂正增（+6.8%），1—10月累计仍降 -7.9%，10月当月降幅收窄至 -1.3%；水泥磨机广泛参与错峰避峰生产，对晚峰负荷调节弹性大。",
        },
        {
            "id": "PROD-04",
            "name": "平板玻璃",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万重量箱",
            "mappedIndustry": "非金属矿物制品业",
            "unitElecBenchmark": "浮法熔窑连续保温与辅机电耗 12—18 kWh/重量箱",
            "periods": {
                "2026-10": {"output": 6821, "officialComparableYoYPct": -16.0, "industryVaYoYPct": -2.3},
                "2026-01_10": {"output": 73158, "officialComparableYoYPct": -7.9, "industryVaYoYPct": -2.9},
                "2026-01_06": {"output": 44683, "officialComparableYoYPct": -5.7, "industryVaYoYPct": -2.8},
                "2026-01_02": {"output": 14561, "officialComparableYoYPct": -3.5, "industryVaYoYPct": 2.5},
                "2025-full": {"output": 97591, "officialComparableYoYPct": -3.0, "industryVaYoYPct": -0.6},
            },
            "couplingDiagnosis": "受竣工端偏弱影响，下半年浮法产线集中冷修，10月当月产量同比下降 -16.0%，连续基荷型窑炉冷修直接拉低建材板块基础用电负荷。",
        },
        {
            "id": "PROD-05",
            "name": "十种有色金属",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万吨",
            "mappedIndustry": "有色金属冶炼和压延加工业",
            "unitElecBenchmark": "电解铝、精炼铜、铅锌冶炼加权平均电耗约 7,500—8,200 kWh/吨",
            "periods": {
                "2026-10": {"output": 685, "officialComparableYoYPct": -1.2, "industryVaYoYPct": -4.4},
                "2026-01_10": {"output": 6913, "officialComparableYoYPct": 2.0, "industryVaYoYPct": -1.9},
                "2026-01_06": {"output": 4151, "officialComparableYoYPct": 3.3, "industryVaYoYPct": -0.3},
                "2026-01_02": {"output": 1342, "officialComparableYoYPct": 3.9, "industryVaYoYPct": 3.9},
                "2025-full": {"output": 8175, "officialComparableYoYPct": 3.9, "industryVaYoYPct": 6.8},
            },
            "couplingDiagnosis": "电网与新能源用铜铝需求稳健支撑1—10月十种有色累计增长 +2.0%（站内广西10月有色用电 44.95 亿度、同比 +0.9%），是四大高载能中最具韧性的压舱石。",
        },
        {
            "id": "PROD-06",
            "name": "原铝（电解铝）",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万吨",
            "mappedIndustry": "有色金属冶炼和压延加工业（铝冶炼）",
            "unitElecBenchmark": "铝液综合交流电耗 13,300—13,500 kWh/吨（占全国全社会用电约 5.8%）",
            "periods": {
                "2026-10": {"output": 385, "officialComparableYoYPct": 1.8, "industryVaYoYPct": -4.4},
                "2026-01_10": {"output": 3885, "officialComparableYoYPct": 3.5, "industryVaYoYPct": -1.9},
                "2026-01_06": {"output": 2319, "officialComparableYoYPct": 3.8, "industryVaYoYPct": -0.3},
                "2026-01_02": {"output": 753, "officialComparableYoYPct": 3.0, "industryVaYoYPct": 3.9},
                "2025-full": {"output": 4502, "officialComparableYoYPct": 2.4, "industryVaYoYPct": 6.8},
            },
            "couplingDiagnosis": "全国4,500万吨产能天花板下开工率高位运行（1—10月 +3.5%，10月 +1.8%）；须重点剔除鲁、疆、蒙燃煤自备电厂供电与滇、桂丰枯水期电价响应对电网表观售电的分流。",
        },
        {
            "id": "PROD-07",
            "name": "化学纤维",
            "group": "high_energy",
            "groupLabel": "传统高载能与基础原材料",
            "unit": "万吨",
            "mappedIndustry": "化学纤维制造业 / 化学原料和化学制品链条",
            "unitElecBenchmark": "聚酯长丝、锦纶纺丝及加弹综合电耗 550—900 kWh/吨",
            "periods": {
                "2026-10": {"output": 699, "officialComparableYoYPct": -2.9, "industryVaYoYPct": 1.3},
                "2026-01_10": {"output": 6946, "officialComparableYoYPct": 0.2, "industryVaYoYPct": 3.3},
                "2026-01_06": {"output": 4205, "officialComparableYoYPct": 1.6, "industryVaYoYPct": 5.0},
                "2026-01_02": {"output": 1380, "officialComparableYoYPct": 6.9, "industryVaYoYPct": 7.6},
                "2025-full": {"output": 8701, "officialComparableYoYPct": 4.9, "industryVaYoYPct": 7.8},
            },
            "couplingDiagnosis": "江浙闽化纤集群连续纺丝负荷集中在受端沿海省份；1—10月累计微增 +0.2%，与下游纺织服装温和运行（1—10月纺织业增加值 +3.0%）相一致。",
        },
        {
            "id": "PROD-08",
            "name": "太阳能电池（光伏电池）",
            "group": "new_driver",
            "groupLabel": "高技术、装备制造与新动能产品",
            "unit": "万千瓦",
            "mappedIndustry": "电气机械和器材制造业（C3825）",
            "unitElecBenchmark": "电池片制绒扩散烧结约 5—7 万kWh/MW（全产业链含硅料拉晶约 35—45 万kWh/MW）",
            "periods": {
                "2026-10": {"output": 7310, "officialComparableYoYPct": -1.3, "industryVaYoYPct": 8.1},
                "2026-01_10": {"output": 65117, "officialComparableYoYPct": -12.6, "industryVaYoYPct": 7.2},
                "2026-01_06": {"output": 38118, "officialComparableYoYPct": -14.2, "industryVaYoYPct": 6.1},
                "2026-01_02": {"output": 9826, "officialComparableYoYPct": -7.8, "industryVaYoYPct": 8.7},
                "2025-full": {"output": 83274, "officialComparableYoYPct": 7.6, "industryVaYoYPct": 9.2},
            },
            "couplingDiagnosis": "2026年行业推进反内卷自律控产，1—10月产量同比 -12.6%（10月当月收窄至 -1.3%），但N型TOPCon/BC电池工艺延长及电网输变电设备旺销支撑电气机械大类增加值仍增 +7.2%。",
        },
        {
            "id": "PROD-09",
            "name": "新能源汽车",
            "group": "new_driver",
            "groupLabel": "高技术、装备制造与新动能产品",
            "unit": "万辆",
            "mappedIndustry": "汽车制造业（C3612）",
            "unitElecBenchmark": "冲压焊装涂装总装约 450—650 kWh/辆（不含上游动力电池及压铸铝耗电）",
            "periods": {
                "2026-10": {"output": 202.7, "officialComparableYoYPct": 17.1, "industryVaYoYPct": 0.9},
                "2026-01_10": {"output": 1448.2, "officialComparableYoYPct": 12.7, "industryVaYoYPct": 6.5},
                "2026-01_06": {"output": 739.9, "officialComparableYoYPct": 6.0, "industryVaYoYPct": 7.0},
                "2026-01_02": {"output": 160.4, "officialComparableYoYPct": -13.7, "industryVaYoYPct": 3.4},
                "2025-full": {"output": 1652.4, "officialComparableYoYPct": 25.1, "industryVaYoYPct": 11.5},
            },
            "couplingDiagnosis": "10月单月产量首超200万辆（202.7万辆，+17.1%，占当月汽车总产量66.6%），不仅拉动整车及一体化压铸用电，更直接放大下游充换电服务业用电（10月 +59.4%）。",
        },
        {
            "id": "PROD-10",
            "name": "集成电路",
            "group": "new_driver",
            "groupLabel": "高技术、装备制造与新动能产品",
            "unit": "亿块",
            "mappedIndustry": "计算机、通信和其他电子设备制造业",
            "unitElecBenchmark": "12英寸晶圆厂洁净室恒温恒湿+光刻刻蚀连续基荷，单座月产5万片厂年耗电 5—8 亿kWh",
            "periods": {
                "2026-10": {"output": 532, "officialComparableYoYPct": 21.9, "industryVaYoYPct": 19.4},
                "2026-01_10": {"output": 4976, "officialComparableYoYPct": 23.0, "industryVaYoYPct": 16.2},
                "2026-01_06": {"output": 2798, "officialComparableYoYPct": 23.1, "industryVaYoYPct": 14.8},
                "2026-01_02": {"output": 815, "officialComparableYoYPct": 12.4, "industryVaYoYPct": 14.2},
                "2025-full": {"output": 4843, "officialComparableYoYPct": 10.9, "industryVaYoYPct": 10.6},
            },
            "couplingDiagnosis": "AI算力芯片与车规芯片需求旺盛，1—10月集成电路产量高增 +23.0%（电子设备制造业增加值 +16.2%），24小时不间断洁净室负荷成为长三角、珠三角高技术用电核心增量。",
        },
        {
            "id": "PROD-11",
            "name": "工业机器人",
            "group": "new_driver",
            "groupLabel": "高技术、装备制造与新动能产品",
            "unit": "套",
            "mappedIndustry": "通用设备 / 专用设备制造业",
            "unitElecBenchmark": "本体制造单耗较低，但作为制造业自动化技改先导指标预示下游产线电气化强度提升",
            "periods": {
                "2026-10": {"output": 82846, "officialComparableYoYPct": 26.0, "industryVaYoYPct": 8.5},
                "2026-01_10": {"output": 874141, "officialComparableYoYPct": 32.3, "industryVaYoYPct": 8.2},
                "2026-01_06": {"output": 537689, "officialComparableYoYPct": 28.0, "industryVaYoYPct": 7.6},
                "2026-01_02": {"output": 143608, "officialComparableYoYPct": 31.1, "industryVaYoYPct": 8.9},
                "2025-full": {"output": 773074, "officialComparableYoYPct": 28.0, "industryVaYoYPct": 8.0},
            },
            "couplingDiagnosis": "大规模设备更新政策驱动1—10月工业机器人产量高增 +32.3%；注意2026前10月绝对产量（87.4万套）已超2025全年公布值（77.3万套），系新建达规入库所致，必须采用官方同口径同比！",
        },
        {
            "id": "PROD-12",
            "name": "微型计算机设备",
            "group": "new_driver",
            "groupLabel": "高技术、装备制造与新动能产品",
            "unit": "万台",
            "mappedIndustry": "计算机、通信和其他电子设备制造业（终端整机）",
            "unitElecBenchmark": "SMT贴片与整机组装属轻电耗环节（约 3—6 kWh/台）",
            "periods": {
                "2026-10": {"output": 1891, "officialComparableYoYPct": -22.7, "industryVaYoYPct": 19.4},
                "2026-01_10": {"output": 23152, "officialComparableYoYPct": -15.5, "industryVaYoYPct": 16.2},
                "2026-01_06": {"output": 14613, "officialComparableYoYPct": -11.6, "industryVaYoYPct": 14.8},
                "2026-01_02": {"output": 4196, "officialComparableYoYPct": -7.9, "industryVaYoYPct": 14.2},
                "2025-full": {"output": 33186, "officialComparableYoYPct": -2.9, "industryVaYoYPct": 10.6},
            },
            "couplingDiagnosis": "传统笔电整机外迁及换机放缓致产量下降（1—10月 -15.5%），但因整机组装耗电权重小，而高耗电晶圆制造（+23.0%）与AI服务器放量，电子制造业整体产值与用电仍大幅正增长。",
        },
    ]

    macro_price_reference = {
        "title": "宏观消费、外贸出口金额与价格/数量指数同屏参照（剔除名义价格失真）",
        "periods": {
            "2026-10": {
                "retailTotalYiYuan": 46463,
                "retailNominalYoYPct": 0.4,
                "retailExAutoYoYPct": 2.5,
                "cpiYoYPct": 0.7,
                "ppiYoYPct": 5.7,
                "ppiMomPct": 0.7,
                "indExportDeliveryYiYuan": 15580,
                "indExportDeliveryNominalYoYPct": 18.6,
                "customsTradeTotalWanYiYuan": 4.87,
                "customsTradeYoYPct": 31.2,
                "sourceUrls": [
                    "https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965839.html",
                    "https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965842.html",
                    "http://www.customs.gov.cn/customs/2026-11/10/article_2026111009562190673.html",
                ],
                "analysisNote": (
                    "2026年10月社零名义同比 +0.4%（主要受汽车零售额 -21.4% 拖累，除汽车外零售 +2.5%），"
                    "而同期第三产业实物用电量同比增长 +6.3%，主因文旅住宿餐饮等接触型服务、充换电（+59.4%）与算力服务（+34.7%）实物电量刚性扩张；"
                    "外贸端10月规上工业出口交货值名义高增 +18.6%，须结合当月 PPI 同比上涨 +5.7% 扣减价格涨幅后，评估制造业真实排产拉动（当月工业用电 +2.0%、制造业增加值实际 +5.4%）。"
                ),
            },
            "2026-01_10": {
                "retailTotalYiYuan": 416464,
                "retailNominalYoYPct": 1.0,
                "retailExAutoYoYPct": 2.8,
                "onlineServiceRetailYoYPct": 5.0,
                "ppiAvgYoYPct": 2.7,
                "indExportDeliveryYiYuan": 142786,
                "indExportDeliveryNominalYoYPct": 11.6,
                "customsExportWanYiYuan": 25.99,
                "customsExportNominalYoYPct": 17.6,
                "customsMechElecExportYoYPct": 25.2,
                "sourceUrls": [
                    "https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965839.html",
                    "http://www.customs.gov.cn/customs/2026-11/10/article_2026111009562190673.html",
                ],
                "analysisNote": (
                    "1—10月货物出口额人民币名义增长 +17.6%（机电产品出口 +25.2%），同期 PPI 累计平均同比 +2.7%，"
                    "扣除价格因素后机电装备实物出口仍保持两位数高增，直接支撑高技术及装备制造业用电累计高增 +8.5%；"
                    "网上服务零售额增长 +5.0% 则与第三产业用电（+6.8%）形成印证。"
                ),
            },
            "2025-full": {
                "retailTotalYiYuan": 501202,
                "retailNominalYoYPct": 3.7,
                "serviceRetailYoYPct": 5.5,
                "cpiYoYPct": 0.0,
                "ppiAvgYoYPct": -2.6,
                "customsExportYiYuan": 269890,
                "customsExportNominalYoYPct": 6.1,
                "exportVolumeVsValueExample": "2025年钢材出口数量 +7.5% vs 出口金额 -0.7%；汽车出口数量 +30.0% vs 出口金额 +22.0%",
                "sourceUrls": ["https://www.stats.gov.cn/sj/zxfb/202602/t20260228_1962662.html"],
                "analysisNote": (
                    "2025年全年 PPI 下降 -2.6%，导致钢材、光伏等行业出现典型的“实物出口量高增、名义金额微降”，"
                    "若不引入 PPI 与海关商品出口数量指数参照，极易低估国内工厂真实开机负荷。"
                ),
            },
        },
    }

    four_guardrails = [
        {
            "id": "GUARD-01",
            "title": "把关一：严用国家统计局官方同口径可比同比增速（严禁跨年绝对产量直接相除）",
            "summary": (
                "规模以上工业统计范围（年主营业务收入2,000万元及以上）每年动态纳入新建达规企业、剔除退规企业并对跨地区企业集团重复产量开展专项剔重。"
                "例如2026年1—10月工业机器人公布产量 87.41 万套已高于2025全年公布值 77.31 万套，直接跨年相除会严重失真，平台12类产品全部锁定统计局当期发布的同口径可比同比增速。"
            ),
        },
        {
            "id": "GUARD-02",
            "title": "把关二：1—2 月合并对齐与春节公历错期还原双视角切换",
            "summary": (
                "国家统计局规上工业报表 1 月免报、统一发布 1—2 月合并数；而公历春节落月每年漂移（2025年除夕为1月28日、2026年除夕为2月16日），"
                "单看 1 月或 2 月用电同比会产生 ±10 个百分点以上的假性波动。本页提供“1—2月合并期”直接对齐，并联动 #tools/weather-norm 提供春节停工落月权重还原。"
            ),
        },
        {
            "id": "GUARD-03",
            "title": "把关三：社零、出口等名义金额指标必配 PPI 与出口数量/价格参照",
            "summary": (
                "全社会用电量与工业品产量均系纯物理实物量指标，而社会消费品零售总额、海关进出口额及工业出口交货值均为未扣除价格因素的名义金额。"
                "如2025年 PPI 为 -2.6%（压低名义金额），2026年10月 PPI 转为 +5.7%（抬高名义出口交货值），本专区固定同屏列示 PPI、CPI 与重点商品出口量价对比。"
            ),
        },
        {
            "id": "GUARD-04",
            "title": "把关四：分布式光伏大省（鲁、苏、浙、冀、粤）与自备电厂大省（鲁、疆、蒙、桂、滇）表观售电量固定提示",
            "summary": (
                "2026年10月国家能源局全口径全社会用电量同比 +1.6%（8,709亿度），而国家统计局规上工业发电量同比 -2.1%（7,939.7亿度），两者相差3.7个百分点。"
                "两者统计范围不同。分布式光伏自发自用可能减少电网售电量，但不能由增速差反推其贡献。"
                "在自备电厂大省（山东、新疆、内蒙古、广西、云南），电解铝、铁合金、煤化工配套燃煤自备机组网外直供，研判工业景气时严禁将公用网表观售电增速直接等同于全口径工业用电增速。"
            ),
        },
    ]

    provincial_self_gen_alerts = {
        "distributedPvProvinces": {
            "provinces": ["山东（鲁）", "江苏（苏）", "浙江（浙）", "河北（冀）", "广东（粤）"],
            "shortCodes": ["鲁", "苏", "浙", "冀", "粤"],
            "mechanism": "户用与工商业屋顶分布式光伏装机居全国前列，企业表后“自发自用、余电上网”电量计入全社会用电量，但既不计入国家统计局规上工业发电量，也直接冲减电网公司公用网表观工商业售电量，并在晴天11:00—15:00形成显著统调午间负荷“深谷”。",
            "oct2026NationalSpreadNote": "2026年10月全国全社会用电（+1.6%）高于规上工业发电（-2.1%）达 +3.7 个百分点（1—10月累计高出 +1.9 个百分点），同时10月规上风电（+33.7%）、规上太阳能发电（+31.0%）高速增长。",
        },
        "captivePowerProvinces": {
            "provinces": ["山东（鲁）", "新疆（疆）", "内蒙古（蒙）", "广西（桂）", "云南（滇）"],
            "shortCodes": ["鲁", "疆", "蒙", "桂", "滇"],
            "mechanism": "电解铝、多晶硅、铁合金、氯碱煤化工等大工业配套大容量燃煤（或余热余压）自备电厂比例高。当煤价波动、自备厂检修、系统调峰调用或西南丰枯水期电价切换引发“自发转网购 / 网购转自发”时，电网表观售电量会出现脱离真实工业排产的跳变，必须以含自备自发自用的全社会工业用电口径为准。",
            "crossCheckHint": "山东（鲁）同时属于分布式光伏第一梯队与电解铝/炼化自备电厂大省，分析鲁网表观统调负荷与售电量时须做“表后光伏 + 自备火电”双重还原。",
        },
    }

    return {
        "periodOptions": [
            {"id": "2026-10", "label": "2026年10月（最新单月）"},
            {"id": "2026-01_10", "label": "2026年1—10月（最新累计）"},
            {"id": "2026-01_02", "label": "2026年1—2月（春节合并对齐）"},
            {"id": "2026-01_06", "label": "2026年1—6月（上半年）"},
            {"id": "2025-full", "label": "2025年全年（1—12月）"},
        ],
        "sourceName": "国家统计局规模以上工业生产月度公报及国民经济和社会发展统计公报",
        "sourceUrls": {
            "2026-10": "https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965842.html",
            "2026-01_10": "https://www.stats.gov.cn/sj/zxfb/202611/t20261116_1965842.html",
            "2026-01_06": "https://www.stats.gov.cn/sj/zxfbhjd/202607/t20260715_1964123.html",
            "2026-01_02": "https://www.stats.gov.cn/sj/zxfbhjd/202603/t20260316_1962782.html",
            "2025-full": "https://www.stats.gov.cn/sj/zxfb/202601/t20260119_1962329.html",
        },
        "fourStatisticalGuardrails": four_guardrails,
        "provincialSelfGenAlerts": provincial_self_gen_alerts,
        "macroPriceReference": macro_price_reference,
        "products": products,
    }


def apply_nea_release(payload: dict, release: dict) -> None:
    """同一份原发资料分别写入当月、累计和细分行业。统计局对账期独立。"""
    year, mm = release["month"].split("-")
    table, emerging = payload["monthlyMainTable"], payload["emergingSubsectorsTable"]
    cumulative = f"{year}-01_{mm}"
    new_month = release["month"]
    known = {p["periodId"] for p in table["periods"]}
    if known.intersection({new_month, cumulative}):
        raise ValueError(f"{new_month} 已有实绩，不覆盖原始记录")
    for kind, pid, label in (
        ("monthly", new_month, f"{year}年{int(mm)}月（当月）"),
        ("cumulative", cumulative, f"{year}年1—{int(mm)}月（累计）"),
    ):
        source = release[kind]
        amount, growth = source["total"]
        def note(name, key):
            if key not in source:
                return ""
            v, rate = source[key]
            return f"{name}用电量{v:,}亿千瓦时，同比{rate:+.1f}%。"
        sectors = []
        for key, title, field, sub, comment in [
            ("total", "全社会用电量合计", "total", 0, "全国全社会用电量。"),
            ("primary", "第一产业", "primary", 0, ""),
            ("secondary", "第二产业合计", "secondary", 0, note("其中，工业", "industrial")),
            ("sec_high_energy", "其中：四大高载能行业合计", None, 1, "本次通报未单列。"),
            ("sec_high_tech_eq", "其中：高技术及装备制造业合计", "advanced", 1, "已包含在第二产业中。"),
            ("tertiary", "第三产业合计", "tertiary", 0,
             note("充换电服务业", "charge") + note("互联网数据服务", "internet")),
            ("residential", "城乡居民生活", "residential", 0, ""),
        ]:
            v, rate = source.get(field, (None, None))
            sectors.append(_sector_row(key, title, sub, v, rate, amount, growth, "国家能源局月度通报",
                                       comment if v is not None else "本次通报未单列。"))
        table["periods"].append(dict(
            periodId=pid, periodLabel=label, periodType=kind, publishDate=release["published"],
            sourceName=f'国家能源局《{release["title"]}》', sourceUrl=release["url"],
            nbsIndVaYoYPct=None, nbsGenYiKWh=None, nbsGenYoYPct=None, totalYiKWh=amount,
            totalYoYPct=growth, twoYearCagrNote="", climateCoupling={"climateTag": "本期尚未匹配同期气象资料。"},
            sectors=sectors,
        ))
        emerging["columns"].append({"colId": pid, "label": label.replace("（", "").replace("）", "")})
        for s in emerging["subsectors"]:
            values = source.get({"EMERG-05": "internet", "EMERG-06": "charge"}.get(s["id"]))
            cell = dict(status="unpublished", display="未发布", yoyPct="未发布", yiKWh="未发布")
            if values:
                v, rate = values
                cell = dict(status="published", display=f"{v:,} 亿千瓦时（{rate:+.1f}%）",
                            yoyPct=rate, yiKWh=v, sourceUrl=release["url"])
            s["observations"][pid] = cell
    if new_month > table["defaultPrimaryPeriod"]:
        table.update(defaultPrimaryPeriod=new_month, defaultComparePeriod=cumulative)
    payload["updatedAt"] = max(payload["updatedAt"], release["published"])


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    weather = _load_weather_summary()
    main_table = build_monthly_main_table(weather)
    emerging = build_emerging_subsectors_table()
    products = build_industrial_products_comparison()

    payload = {
        "schemaVersion": 1,
        "moduleId": "batch4-power-economy-monitor",
        "title": "“电力看经济”高频联动监测数据库（按真实公开频次分层建表）",
        "updatedAt": "2026-12-13",
        "latestMatchedMonth": "2026-10",
        "boundaryStatement": (
            "严格遵循公开统计真实粒度：每月稳定公开的四分法与高技术装备制造列入月度固定主表；"
            "6类新动能细分行业单列多频次观察附表，未公开期次一律如实标“未发布”严禁插值；"
            "国家统计局12类重点工业品严守官方同口径可比同比增速，同步配套1—2月合并视角、PPI价格指数参照及鲁苏浙冀粤分布式光伏与鲁疆蒙桂滇自备电厂表观售电影响提示。"
        ),
        "monthlyMainTable": main_table,
        "emergingSubsectorsTable": emerging,
        "industrialProductsComparison": products,
    }

    for release in nea_actuals.read():
        apply_nea_release(payload, release)
    out_path = OUT_DIR / "power-economy-monitor.json"
    out_path.write_bytes((json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8"))
    print(
        f"[BATCH4-ECON-OK] wrote {out_path.relative_to(ROOT)} | "
        f"mainPeriods={len(main_table['periods'])} | "
        f"emergingSubsectors={len(emerging['subsectors'])} | "
        f"industrialProducts={len(products['products'])}"
    )


if __name__ == "__main__":
    main()
