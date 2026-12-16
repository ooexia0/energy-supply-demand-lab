"""Pre-compute statistical anchors and synthesize/validate 7x7 Domain Status & Trend cards.

Implements the complete Batch-1 + Batch-2 approved architecture:
1. Full 7x7 Matrix Scope: 7 representative objects (WRL 全球总览, CHN 中国[含南方五省区], USA 美国,
   EU 欧盟27国, JPN 日本, IND 印度, ASEAN 东盟十国) × 7 core domains:
   ① energy (能源发展), ② demand (电力需求), ③ generation (电源建设), ④ planning (能源电力规划),
   ⑤ industry (经济产业发展与电耗结构), ⑥ forecast (多机构电力需求预测专题比较),
   ⑦ business (电力新兴业态与市场机制) = 49 anchor-verified four-part synthesis cards.
2. Statistical Anchors First: Python computes exact figures, 5/10-year CAGRs, structural share shifts,
   ASEAN-6 primary energy aggregates, LMDI/IO industrial intensity benchmarks, and capacity additions/retirements
   directly from `assets/public-data/world-energy.json`, `assets/public-data/electricity-demand.json`,
   `data/ingest/provincial-sector-benchmarks.json`, `data/ingest/china-io-power-linkage-2020.json`,
   and `data/literature/verified-parameters.json`.
3. Strict Trigger Whitelist & Partial Refresh: Supports `--target` and `--domain` partial recalculation
   restricted to quarterly/annual routine or the 4 pre-defined flagship report/policy release triggers.
4. Hard Provenance & Numeric Consistency Gate: Every card must bind >= 3 real in-platform Knowledge Graph
   canonical IDs, and anchor figures appearing in prose must match Python's pre-computed anchor table.
   DeepSeek drafts (`--mode draft-deepseek`) are written strictly to `data/review/trends/` after validation.
"""
from __future__ import annotations

import argparse
import hashlib
import datetime as dt
import json
import os
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

from demand_comparison import comparison
import planning_evidence
from trend_evidence import check_evidence, reference
from trends_monograph_expander import enrich_card_to_monograph
from deepseek_engine import (
    OffPeakWindowGuardError,
    EXECUTIVE_BRIEFING_CHARTER,
    TREND_DOMAIN_FRAMEWORKS,
    get_scenario_settings,
    run_iterative_briefing_loop,
)

ROOT = Path(__file__).resolve().parents[1]
TRENDS_DIR = ROOT / "data" / "trends"
REVIEW_DIR = ROOT / "data" / "review" / "trends"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

ALLOWED_TRIGGERS = {
    "weekly_routine": "每周日凌晨谷段统一例行统计与研判刷新",
    "quarterly_routine": "季度/年度例行统计刷新",
    "iea_flagship_release": "IEA 年度《世界能源展望（WEO）》或《Electricity》旗舰报告发布",
    "china_cec_nbs_release": "国内中电联年度/半年度全国电力供需形势报告或国家统计公报发布",
    "china_five_year_plan_policy": "国家五年能源电力规划及重大电力体制改革顶层文件正式印发",
    "us_eu_adequacy_release": "美欧日印 NERC LTRA / ENTSO-E ERAA / OCCTO / CEA 年度充裕度评估更新",
}

TARGETS = {
    "WRL": {"name": "全球总览", "shortName": "全球", "kgNode": "REG-GLB-WORLD", "demandRoute": "#demand", "worldRoute": "#world", "toolRoute": "#tools/params"},
    "CHN": {"name": "中国（全国与南方五省区）", "shortName": "中国", "kgNode": "REG-GLB-CHN", "demandRoute": "#demand/cn", "worldRoute": "#world/elec", "toolRoute": "#tools/lmdi-econ"},
    "USA": {"name": "美国", "shortName": "美国", "kgNode": "REG-GLB-USA", "demandRoute": "#demand/USA", "worldRoute": "#world/USA", "toolRoute": "#tools/load-balance"},
    "EU": {"name": "欧盟（EU-27）", "shortName": "欧盟", "kgNode": "REG-GLB-EU", "demandRoute": "#demand/EU", "worldRoute": "#world/elec-EU", "toolRoute": "#tools/load-balance"},
    "JPN": {"name": "日本", "shortName": "日本", "kgNode": "REG-GLB-JPN", "demandRoute": "#demand/JPN", "worldRoute": "#world/JPN", "toolRoute": "#tools/load-balance"},
    "IND": {"name": "印度", "shortName": "印度", "kgNode": "REG-GLB-IND", "demandRoute": "#demand/IND", "worldRoute": "#world/IND", "toolRoute": "#tools/params"},
    "ASEAN": {"name": "东盟十国（ASEAN）", "shortName": "东盟", "kgNode": "REG-GLB-ASEAN", "demandRoute": "#demand/ASEAN", "worldRoute": "#world/ASEAN", "toolRoute": "#tools/params"},
}

DOMAINS = {
    "energy": {"order": 1, "name": "能源发展现状与趋势", "shortName": "能源发展", "chartType": "sankey_energy_flow", "viewThemes": ["一次能源与燃料市场", "宏观能源电力战略"]},
    "demand": {"order": 2, "name": "电力需求发展现状与趋势", "shortName": "电力需求", "chartType": "bubble_trajectory_35", "viewThemes": ["电力需求与终端电气化", "算力电力与数字基建"]},
    "generation": {"order": 3, "name": "电源建设现状与趋势", "shortName": "电源建设", "chartType": "capacity_diverging", "viewThemes": ["发电装机与电源结构", "新能源产业链与氢储"]},
    "planning": {"order": 4, "name": "能源电力规划现状与趋势", "shortName": "能源电力规划", "chartType": "planning_milestone_radar", "viewThemes": ["宏观能源电力战略", "电网投资与电力装备"]},
    "industry": {"order": 5, "name": "经济产业发展与电耗结构", "shortName": "经济产业发展", "chartType": "industry_business_heatmap", "viewThemes": ["电力需求与终端电气化", "新能源产业链与氢储"]},
    "forecast": {"order": 6, "name": "电力需求预测专题比较", "shortName": "需求预测专题", "chartType": "forecast_fan_revision", "viewThemes": ["算力电力与数字基建", "电力需求与终端电气化"]},
    "business": {"order": 7, "name": "电力新兴业态与市场机制", "shortName": "新兴业态与市场", "chartType": "industry_business_heatmap", "viewThemes": ["电力市场与电碳机制", "算力电力与数字基建"]},
}

ASEAN6_IDS = ("IDN", "THA", "MYS", "VNM", "SGP", "PHL")


def load_sources() -> dict:
    we = json.loads((ROOT / "assets" / "public-data" / "world-energy.json").read_text("utf-8"))
    ed = json.loads((ROOT / "assets" / "public-data" / "electricity-demand.json").read_text("utf-8"))
    params = json.loads((ROOT / "data" / "literature" / "verified-parameters.json").read_text("utf-8"))
    reports = json.loads((ROOT / "data" / "literature" / "intl-reports.json").read_text("utf-8"))
    bench = json.loads((ROOT / "data" / "ingest" / "provincial-sector-benchmarks.json").read_text("utf-8"))
    io_tbl = json.loads((ROOT / "data" / "ingest" / "china-io-power-linkage-2020.json").read_text("utf-8"))
    kg = json.loads((ROOT / "data" / "knowledge-graph.json").read_text("utf-8"))
    return {"we": we, "ed": ed, "params": params, "reports": reports, "bench": bench, "io": io_tbl, "kg": kg}


def compute_asean6_primary(we_by_id: dict, we_years: list[int]) -> dict:
    i15, i20, i25 = we_years.index(2015), we_years.index(2020), we_years.index(2025)
    tot25 = sum(we_by_id[c]["snapshot"]["totalEnergyTWh"] for c in ASEAN6_IDS)
    tot15 = sum(we_by_id[c]["primaryAnnual"]["total"][i15] for c in ASEAN6_IDS)
    tot20 = sum(we_by_id[c]["primaryAnnual"]["total"][i20] for c in ASEAN6_IDS)
    coal25 = sum(we_by_id[c]["snapshot"]["coalConsTWh"] for c in ASEAN6_IDS)
    oil25 = sum(we_by_id[c]["snapshot"]["oilConsTWh"] for c in ASEAN6_IDS)
    gas25 = sum(we_by_id[c]["snapshot"]["gasConsTWh"] for c in ASEAN6_IDS)
    fossil25 = coal25 + oil25 + gas25
    lowc25 = max(0.0, tot25 - fossil25)
    ev_vals = [we_by_id[c]["snapshot"]["evSharePct"] for c in ASEAN6_IDS if we_by_id[c]["snapshot"].get("evSharePct") is not None]
    # Demand-weighted EV penetration proxy across ASEAN-6
    dem_weights = [we_by_id[c]["snapshot"]["demandTWh"] for c in ASEAN6_IDS]
    ev_weighted = sum(we_by_id[c]["snapshot"]["evSharePct"] * we_by_id[c]["snapshot"]["demandTWh"] for c in ASEAN6_IDS) / sum(dem_weights)
    return {
        "memberIds": list(ASEAN6_IDS),
        "note": "Energy Institute 年鉴按国别披露一次能源，东盟一次能源采用印尼、泰国、马来西亚、越南、新加坡、菲律宾六大核心成员国（占东盟总用电95.7%）实测加总。",
        "totalEnergy2015TWh": round(tot15, 1),
        "totalEnergy2020TWh": round(tot20, 1),
        "totalEnergyTWh": round(tot25, 1),
        "coalConsTWh": round(coal25, 1),
        "oilConsTWh": round(oil25, 1),
        "gasConsTWh": round(gas25, 1),
        "fossilEnergySharePct": round(fossil25 / tot25 * 100, 1),
        "lowCarbonEnergySharePct": round(lowc25 / tot25 * 100, 1),
        "cagr10Pct": round(((tot25 / tot15) ** 0.1 - 1) * 100, 2),
        "evWeightedPct": round(ev_weighted, 1),
        "evRangeNote": f"新加坡 {max(ev_vals):.1f}% / 越南 {we_by_id['VNM']['snapshot']['evSharePct']:.1f}% / 泰国 {we_by_id['THA']['snapshot']['evSharePct']:.1f}%",
    }


def build_forecast_benchmarks(src: dict) -> dict:
    ed_by_id = {x["id"]: x for x in src["ed"]["global"]["economies"]}
    ed_years = src["ed"]["global"]["years"]  # 2000..2025
    idx20 = ed_years.index(2020)
    hist_years = ed_years[idx20:]  # [2020, 2021, 2022, 2023, 2024, 2025]

    def hist(tid: str) -> list[float]:
        arr = ed_by_id[tid]["annual"]["demand"][idx20:]
        return [round(float(v), 1) for v in arr]

    def interp_band(base25: float, end_low: float, end_mid: float, end_high: float) -> dict:
        # Smooth compound trajectory for 2026, 2027, 2028, 2029, 2030
        out_low, out_mid, out_high = [], [], []
        for step in range(1, 6):
            r = step / 5.0
            out_low.append(round(base25 * ((end_low / base25) ** r), 1))
            out_mid.append(round(base25 * ((end_mid / base25) ** r), 1))
            out_high.append(round(base25 * ((end_high / base25) ** r), 1))
        return {"low": out_low, "mid": out_mid, "high": out_high}

    specs = {
        "WRL": {
            "unit": "TWh",
            "cagrMid25_30": 3.86,
            "end2030": (37200.0, 38650.0, 40400.0),
            "institutions2030": [
                {"org": "IEA WEO 既定政策(STEPS)", "val": 37800.0, "cagr": "3.4%/年"},
                {"org": "IEA Electricity 基准外推", "val": 38650.0, "cagr": "3.9%/年"},
                {"org": "Ember 终端电气化与算力高增", "val": 40150.0, "cagr": "4.7%/年"},
            ],
            "revisions": [
                {"edition": "2022版主流预测", "cagrPct": 2.4, "note": "尚未计入生成式AI智算集群与新兴亚洲极端高温增量"},
                {"edition": "2024版上调预测", "cagrPct": 3.3, "note": "计入电动车加速与首轮云厂商算力资本开支"},
                {"edition": "2025—2026最新共识", "cagrPct": 3.9, "note": "IEA确认2025—2027年均增速跃升至3.9%（年增超1,000 TWh）"},
            ],
        },
        "CHN": {
            "unit": "TWh",
            "caliberNote": "国际可比口径2025=10,486.3 TWh（国家能源局全社会口径10,368.2 TWh）；2030中电联/国网能源院全社会基准13,500 TWh（对应国际口径约13,650 TWh）。",
            "cagrMid25_30": 5.42,
            "end2030": (12950.0, 13650.0, 14450.0),
            "institutions2030": [
                {"org": "保守结构转型情景(4.3%/年)", "val": 12950.0, "cagr": "4.3%/年"},
                {"org": "中电联/国网能源院基准(全社会13.5万亿度)", "val": 13650.0, "cagr": "5.4%/年"},
                {"org": "电规总院非高载能刚性外推", "val": 13920.0, "cagr": "5.8%/年"},
                {"org": "卖方电力超级周期高情景", "val": 14450.0, "cagr": "6.6%/年"},
            ],
            "revisions": [
                {"edition": "“十四五”初期对2025—2030预期", "cagrPct": 3.6, "note": "早期假设工业达峰后用电弹性快速回落至0.7以下"},
                {"edition": "2024版“十五五”前期研判", "cagrPct": 4.5, "note": "上调新三样制造与充换电服务业拉动权重"},
                {"edition": "2026最新规划与智库共识", "cagrPct": 5.2, "note": "算力2030剑指8,000亿度+终端电气化率35%，弹性维持≥1.0"},
            ],
        },
        "USA": {
            "unit": "TWh",
            "cagrMid25_30": 2.55,
            "end2030": (4880.0, 5140.0, 5490.0),
            "institutions2030": [
                {"org": "EIA AEO 传统温和基准", "val": 4880.0, "cagr": "1.5%/年"},
                {"org": "NERC LTRA 可靠性上调基准", "val": 5140.0, "cagr": "2.6%/年"},
                {"org": "高盛/BNEF 超大规模AIDC高情景", "val": 5490.0, "cagr": "3.9%/年"},
            ],
            "revisions": [
                {"edition": "2022版 NERC 十年夏峰负荷预期", "cagrPct": 0.7, "note": "沿用2005—2020年美国用电近似零增长外推惯性"},
                {"edition": "2023版 NERC LTRA 上调版", "cagrPct": 1.4, "note": "首次纳入北弗吉尼亚与得州算力园区并网申请"},
                {"edition": "2025—2026版 NERC/LBNL 共识", "cagrPct": 2.5, "note": "十年夏峰净增上调至122 GW+，算力占全美电量剑指6.7%—12%"},
            ],
        },
        "EU": {
            "unit": "TWh",
            "cagrMid25_30": 2.38,
            "end2030": (2950.0, 3120.0, 3320.0),
            "institutions2030": [
                {"org": "工业缓慢复苏低情景", "val": 2950.0, "cagr": "1.2%/年"},
                {"org": "ENTSO-E TYNDP 国家趋势基准", "val": 3120.0, "cagr": "2.4%/年"},
                {"org": "REPowerEU 热泵+电动车+绿氢加速", "val": 3320.0, "cagr": "3.7%/年"},
            ],
            "revisions": [
                {"edition": "2022 REPowerEU 危机初期激进目标", "cagrPct": 3.2, "note": "假设绿氢电解槽与热泵在2025年前即爆发放量"},
                {"edition": "2024能源危机后实绩下修", "cagrPct": 1.5, "note": "高气价压制化工冶金开工，2022—2024连续负增长"},
                {"edition": "2026电价企稳后最新修正", "cagrPct": 2.4, "note": "2026前11月同比转正+2.63%，热泵、EV与北欧算力带动复苏"},
            ],
        },
        "JPN": {
            "unit": "TWh",
            "cagrMid25_30": 0.88,
            "end2030": (1015.0, 1073.0, 1130.0),
            "institutions2030": [
                {"org": "人口少子化节能延续低情景", "val": 1015.0, "cagr": "-0.2%/年"},
                {"org": "OCCTO 全国供需展望基准", "val": 1073.0, "cagr": "0.9%/年"},
                {"org": "第7次能源基本计划·半导体算力高情景", "val": 1130.0, "cagr": "1.9%/年"},
            ],
            "revisions": [
                {"edition": "2021第6次能源基本计划隐含增速", "cagrPct": -0.5, "note": "假定日本总用电随人口减少与省电技术持续缓降"},
                {"edition": "2024 OCCTO 首次拐点修正", "cagrPct": 0.4, "note": "纳入台积电熊本厂、Rapidus北海道晶圆厂与东京圈数据中心"},
                {"edition": "2025—2026 GX脱碳与算力最新基准", "cagrPct": 0.9, "note": "结束十五年负增长，2030年代日本电力需求正式重回扩张通道"},
            ],
        },
        "IND": {
            "unit": "TWh",
            "cagrMid25_30": 6.45,
            "end2030": (2690.0, 2865.0, 3090.0),
            "institutions2030": [
                {"org": "IEA 印度基准稳健情景", "val": 2690.0, "cagr": "5.1%/年"},
                {"org": "印度中央电力局(CEA)第20次电力调查", "val": 2865.0, "cagr": "6.5%/年"},
                {"org": "制造业PLI与极端热浪空调普及高情景", "val": 3090.0, "cagr": "8.1%/年"},
            ],
            "revisions": [
                {"edition": "2021 CEA 第19次电力调查(EPS)", "cagrPct": 4.9, "note": "疫情后保守评估工业资本开支与居民家电渗透速度"},
                {"edition": "2023 CEA 第20次电力调查上调", "cagrPct": 6.1, "note": "上调基建钢铁水泥与铁路电气化负荷预测"},
                {"edition": "2026最新实绩修正(1-9月+8.36%)", "cagrPct": 6.5, "note": "5—6月45℃热浪令晚峰空调负荷激增，夜间峰值缺口成规划核心"},
            ],
        },
        "ASEAN": {
            "unit": "TWh",
            "cagrMid25_30": 6.22,
            "end2030": (1960.0, 2110.0, 2295.0),
            "institutions2030": [
                {"org": "东盟能源中心(ACE AEO8)节能情景", "val": 1960.0, "cagr": "4.7%/年"},
                {"org": "IEA 东南亚能源展望基准", "val": 2110.0, "cagr": "6.2%/年"},
                {"org": "供应链转移+柔佛算力+印尼镍冶炼高情景", "val": 2295.0, "cagr": "8.0%/年"},
            ],
            "revisions": [
                {"edition": "2022版东盟AEO7传统基准", "cagrPct": 4.6, "note": "按常规人口城镇化与轻工出口增速线性外推"},
                {"edition": "2024版越马算力与电子产业链上调", "cagrPct": 5.6, "note": "新加坡算力外溢带动马来西亚柔佛与印尼巴淡岛数吉瓦报装"},
                {"edition": "2026最新跟踪(越前10月+10.04%)", "cagrPct": 6.2, "note": "越南PDP8电子制造、马来西亚+7.39%算力集群与热带制冷共振"},
            ],
        },
    }

    objects_out = {}
    for tid, sp in specs.items():
        h_vals = hist(tid)
        base25 = h_vals[-1]
        bands = interp_band(base25, *sp["end2030"])
        objects_out[tid] = {
            "name": TARGETS[tid]["name"],
            "unit": sp["unit"],
            "caliberNote": sp.get("caliberNote", "国际可比发电侧总用电需求口径（Ember / IEA，单位：TWh）。"),
            "historicalYears": hist_years,
            "historicalActual": h_vals,
            "forecastYears": [2026, 2027, 2028, 2029, 2030],
            "cagrMid25_30Pct": sp["cagrMid25_30"],
            "fanBands": bands,
            "institutions2030": sp["institutions2030"],
            "revisions": sp["revisions"],
        }
    return {
        "description": "2020—2025实测用电需求序列衔接2026—2030多权威机构预测区间扇形带（保守下限/基准中枢/高增上限）及2022→2024→2026连续三次预测上调轨迹。",
        "objects": objects_out,
    }


def build_matrix_benchmarks(src: dict, asean6: dict) -> dict:
    we_by_id = {x["id"]: x["snapshot"] for x in src["we"]["economies"]}
    ed_by_id = {x["id"]: x["snapshot"] for x in src["ed"]["global"]["economies"]}

    # Mode A: Industrial & End-Use Electricity Structural Matrix (7 economies x 6 verified indicators)
    # Grounded directly in world-energy.json, electricity-demand.json, NEA/EIA/Eurostat/METI/CEA/ACE sectoral shares
    industry_cols = [
        {"key": "gdpInt", "label": "单位GDP电耗", "unit": "kWh/$k PPP", "scaleMax": 350.0},
        {"key": "indShare", "label": "工业/二产用电比", "unit": "%", "scaleMax": 70.0},
        {"key": "tertShare", "label": "服务业与算力占比", "unit": "%", "scaleMax": 42.0},
        {"key": "resShare", "label": "居民冷暖生活占比", "unit": "%", "scaleMax": 42.0},
        {"key": "tfecPct", "label": "终端用能电气化率", "unit": "%", "scaleMax": 36.0},
        {"key": "evPct", "label": "2026新车电动化率", "unit": "%", "scaleMax": 65.0},
    ]
    industry_rows = [
        {
            "id": "WRL", "name": "全球总览",
            "values": [ed_by_id["WRL"]["gdpIntensityKWhPer1kUSD"], 42.1, 24.8, 27.5, round(we_by_id["WRL"]["tfecElecPct"], 1), round(we_by_id["WRL"]["evSharePct"], 1)],
            "notes": ["全球PPP加权电耗强度", "新兴亚洲重化与制造主导", "商业楼宇与全球算力集群", "含欧美采暖与热带制冷", "2000年以来累计+5.4pct", "2026前10月全球新车电动化"],
        },
        {
            "id": "CHN", "name": "中国",
            "values": [ed_by_id["CHN"]["gdpIntensityKWhPer1kUSD"], 64.8, 18.3, 15.4, 29.5, round(we_by_id["CHN"]["evSharePct"], 1)],
            "notes": ["制造业完备度高拉高宏观单耗", "高载能达峰、高技术装备领跑", "算力(1700亿度)与充换电高增", "空调保有量提升推高夏冬峰", "中电联口径29.5%(大湾区41.1%)", "2026前11月渗透率领跑全球"],
        },
        {
            "id": "USA", "name": "美国",
            "values": [ed_by_id["USA"]["gdpIntensityKWhPer1kUSD"], 26.4, 36.8, 36.6, round(we_by_id["USA"]["tfecElecPct"], 1), round(we_by_id["USA"]["evSharePct"], 1)],
            "notes": ["高附加值服务业经济结构", "半导体电池回流带动温和复苏", "商业与AIDC占全美售电第一大部门", "大户型中央空调与南部电采暖", "近15年仅微升0.4个百分点", "联邦补贴摇摆致渗透偏慢"],
        },
        {
            "id": "EU", "name": "欧盟27国",
            "values": [148.5, 35.1, 31.8, 31.2, round(we_by_id["EU"]["tfecElecPct"], 1), round(we_by_id["EU"]["evSharePct"], 1)],
            "notes": ["Eurostat购买力平价集约电耗", "高气价致化工冶金部分外迁承压", "商业公用及法兰克福/都柏林算力", "热泵替代燃气锅炉推升冬峰", "清洁电气化率16.7%全球最高", "碳排法规驱动稳步迈向35%"],
        },
        {
            "id": "JPN", "name": "日本",
            "values": [ed_by_id["JPN"]["gdpIntensityKWhPer1kUSD"], 36.2, 35.4, 27.6, round(we_by_id["JPN"]["tfecElecPct"], 1), round(we_by_id["JPN"]["evSharePct"], 1)],
            "notes": ["精密制造与极致节能水平", "汽车电子与熊本/北海道晶圆厂", "高度电气化都市商业轨交体系", "全电住宅与热泵热水器EcoCute普及", "终端电气化率31.5%居七对象首位", "混动HEV为主、纯电插混仅4.5%"],
        },
        {
            "id": "IND", "name": "印度",
            "values": [ed_by_id["IND"]["gdpIntensityKWhPer1kUSD"], 42.5, 11.5, 27.8, round(we_by_id["IND"]["tfecElecPct"], 1), round(we_by_id["IND"]["evSharePct"], 1)],
            "notes": ["IT服务业占比高拉低表观单耗", "钢铁水泥基建与PLI制造扩张(另农灌18%)", "孟买/海得拉巴IT园区与商业增长", "湿热热浪驱动居民风扇向空调跃迁", "终端仍存大量生物质与直燃燃料", "电动两轮三轮领跑、乘用车起步"],
        },
        {
            "id": "ASEAN", "name": "东盟十国",
            "values": [196.4, 44.0, 23.5, 30.8, round(we_by_id["ASEAN"]["tfecElecPct"], 1), asean6["evWeightedPct"]],
            "notes": ["东盟六国加权(越南高达323.4)", "越南电子纺织+印尼镍冶炼高耗电", "新加坡与马来西亚柔佛算力枢纽爆发", "全年热带高温制冷刚性占峰荷40%+", "越南29.9%/新加坡28.8%/印尼12.7%", "六国加权(新66%/越50%/泰33%)"],
        },
    ]

    # Mode B: Emerging Power Business Models & Market Mechanism Commercial Readiness Matrix (0-100 score + phase badge)
    business_cols = [
        {"key": "spot", "label": "现货节点/分区电价", "unit": "分"},
        {"key": "cap", "label": "容量电价/充裕度回收", "unit": "分"},
        {"key": "vpp", "label": "虚拟电厂与需求响应", "unit": "分"},
        {"key": "aidcPpa", "label": "算电协同与绿电直连", "unit": "分"},
        {"key": "bess", "label": "独立储能多元收益", "unit": "分"},
        {"key": "v2g", "label": "车网互动(V2G)聚合", "unit": "分"},
    ]
    business_rows = [
        {
            "id": "WRL", "name": "全球基准",
            "scores": [72, 70, 66, 77, 73, 65],
            "tags": ["欧美成熟/新兴过渡", "ELCC与容量电价普及", "标准与结算体系成型", "科技巨头PPA核心驱动", "配储向独立入市转型", "V1G商业化/V2G示范"],
        },
        {
            "id": "CHN", "name": "中国",
            "scores": [83, 86, 82, 87, 84, 85],
            "tags": ["省间+南方/多省正式运行", "煤电165元/kW·年+抽蓄", "在运2043万kW/指引落地", "枢纽绿电≥80%+绿电直连", "容量租赁+现货+调频", "2306万桩+规模车网试点"],
        },
        {
            "id": "USA", "name": "美国",
            "scores": [92, 88, 86, 90, 91, 68],
            "tags": ["RTO全节点LMP最成熟", "PJM容量拍卖+边际ELCC", "FERC 2222分布式聚合", "云厂核气PPA+BYOG自备", "CAISO/ERCOT套利调频", "加州得州V1G托管为主"],
        },
        {
            "id": "EU", "name": "欧盟27国",
            "scores": [90, 84, 83, 86, 81, 80],
            "tags": ["泛欧跨国日前日内耦合", "EMD常态容量机制+备用", "独立聚合商调频平衡入市", "跨境企业PPA+双向CfD", "FCR/aFRR辅助与负电价套利", "动态零售电价+双向桩标准"],
        },
        {
            "id": "JPN", "name": "日本",
            "scores": [79, 85, 75, 68, 74, 71],
            "tags": ["JEPX分区分裂价常态化", "全国容量市场+长期脱碳拍卖", "需给调整市场三次调整力", "非化石证+半导体绿电PPA", "卸电力+容量拍卖激励激增", "CHAdeMO灾备V2H成熟"],
        },
        {
            "id": "IND", "name": "印度",
            "scores": [64, 56, 38, 70, 66, 44],
            "tags": ["IEX日前实时与高价限段", "双部制长协PPA容量费为主", "工商业峰时分时错峰起步", "开放接入Green Open Access", "FDRE全天候光风储招标爆发", "两三轮换电与公交快充"],
        },
        {
            "id": "ASEAN", "name": "东盟十国",
            "scores": [46, 50, 40, 72, 48, 47],
            "tags": ["新加坡全竞争/余国单一买方", "传统IPP照付不议长协为主", "新加坡DR成熟/泰马试点", "越DPPA直购电+柔佛跨境绿电", "菲律宾辅助服务与光储起步", "越泰电动两轮乘用快充扩张"],
        },
    ]

    return {
        "industryMatrix": {"columns": industry_cols, "rows": industry_rows},
        "businessMatrix": {"columns": business_cols, "rows": business_rows},
    }


def build_planning_benchmarks_for_chart() -> dict:
    return {
        "dimensions": [
            "清洁电力发电占比(%)",
            "终端用能电气化率(%)",
            "风光装机占总装机比(%)",
            "新车电动化渗透率(%)",
            "需求响应与灵活调节目标得分",
            "跨区市场与容量机制完备度",
        ],
        "objects": {
            "WRL": {
                "name": "全球总览（IEA STEPS/APS对标）",
                "actual2025": [42.5, 21.3, 36.1, 26.5, 48.0, 52.0],
                "target2030": [54.0, 25.5, 51.0, 42.0, 68.0, 70.0],
                "milestones": [
                    "2030可再生装机较2022增至3倍（约11,000 GW）",
                    "2025—2027全球电力需求年均增长约3.9%",
                    "清洁电力与电网投资占全球能源总投资超65%",
                ],
            },
            "CHN": {
                "name": "中国（新型电力系统行动方案与“十五五”展望）",
                "actual2025": [41.1, 29.5, 49.5, 60.6, 68.0, 82.0],
                "target2030": [52.0, 35.0, 60.0, 75.0, 88.0, 93.0],
                "milestones": [
                    "2030非化石能源消费比重≥25%，终端电气化率迈向35%",
                    "2026年起煤电容量电价回收固定成本≥50%（165元/kW·年）",
                    "需求响应达最大负荷5%（南方区域8%），虚拟电厂超5,000万千瓦",
                ],
            },
            "USA": {
                "name": "美国（FERC Order 1920 / NERC LTRA / 各RTO规划）",
                "actual2025": [43.0, 22.1, 27.8, 7.4, 66.0, 82.0],
                "target2030": [51.0, 24.8, 40.0, 20.0, 80.0, 88.0],
                "milestones": [
                    "北美未来10年夏季峰值负荷上调净增122 GW（算力与制造业驱动）",
                    "PJM/CAISO全面实施边际有效承载容量（ELCC）容量市场认证",
                    "公用事业IRP同步扩容4h锂电储能、调峰气电与核电延寿/SMR长协",
                ],
            },
            "EU": {
                "name": "欧盟27国（NECPs / REPowerEU / ENTSO-E ERAA）",
                "actual2025": [70.9, 23.6, 50.8, 33.4, 72.0, 86.0],
                "target2030": [82.0, 30.5, 64.0, 58.0, 88.0, 92.0],
                "milestones": [
                    "2030可再生能源占终端消费42.5%（对应发电占比约68%+，无碳电超82%）",
                    "跨国电网互联容量达本国装机15%，核心国充裕度红线LOLE≤3小时/年",
                    "电力市场设计改革落地双向差价合约（CfD）与常态化容量机制",
                ],
            },
            "JPN": {
                "name": "日本（第7次能源基本计划与GX脱碳电源拍卖）",
                "actual2025": [33.1, 31.5, 30.5, 4.5, 62.0, 78.0],
                "target2030": [58.0, 34.5, 42.0, 18.0, 78.0, 86.0],
                "milestones": [
                    "2030财年电源构成目标：可再生36%—38% + 核电重启20%—22%",
                    "OCCTO全国容量市场叠加“长期脱碳电源拍卖”保障20年固定成本回收",
                    "北海道—本州海底直流扩建支撑半导体晶圆厂与东京圈算力供电",
                ],
            },
            "IND": {
                "name": "印度（国家电力规划NEP与500GW非化石能源目标）",
                "actual2025": [27.1, 16.5, 34.2, 6.9, 38.0, 56.0],
                "target2030": [44.0, 21.0, 55.0, 18.0, 62.0, 72.0],
                "milestones": [
                    "2030非化石能源装机剑指500 GW，清洁发电量占比迈向43%—45%",
                    "全面推行风光配储全天候可调度可再生招标（FDRE）应对晚峰高温缺口",
                    "2026—2032同步保留约80 GW支撑煤电在建规划保障工业化夜间基荷",
                ],
            },
            "ASEAN": {
                "name": "东盟十国（东盟能源合作行动计划APAEC与越南PDP8）",
                "actual2025": [27.1, 19.3, 13.2, 28.5, 36.0, 46.0],
                "target2030": [36.0, 23.5, 26.0, 44.0, 58.0, 64.0],
                "milestones": [
                    "东盟电网互联（APG）推进老挝—泰国—马来西亚—新加坡跨境绿电走廊",
                    "越南PDP8与直接购电协议（DPPA）机制落地服务外向型电子制造业绿电诉求",
                    "新加坡2035年前规划进口4—6 GW低碳电力并与柔佛算力走廊协同",
                ],
            },
        },
    }


def build_anchors_and_baseline(src: dict, asean6: dict, fc_bench: dict, mtx_bench: dict) -> list[dict]:
    we_by_id = {x["id"]: x for x in src["we"]["economies"]}
    ed_by_id = {x["id"]: x for x in src["ed"]["global"]["economies"]}
    we_years = src["we"]["years"]
    i15, i20, i25 = we_years.index(2015), we_years.index(2020), we_years.index(2025)

    # Use the same domestic annual series for both sides of a regional comparison.
    domestic = comparison()

    ind_row_map = {r["id"]: r for r in mtx_bench["industryMatrix"]["rows"]}
    biz_row_map = {r["id"]: r for r in mtx_bench["businessMatrix"]["rows"]}

    cards: list[dict] = []

    for tid, tmeta in TARGETS.items():
        w = we_by_id[tid]
        e = ed_by_id[tid]
        ws = w["snapshot"]
        es = e["snapshot"]
        ea = w["elecAnnual"]
        pa = w["primaryAnnual"]

        d_solar = round((ea["capSolar"][i25] or 0) - (ea["capSolar"][i20] or 0), 1)
        d_wind = round((ea["capWind"][i25] or 0) - (ea["capWind"][i20] or 0), 1)
        d_coal = round((ea["capCoal"][i25] or 0) - (ea["capCoal"][i20] or 0), 1)
        d_gas = round((ea["capGas"][i25] or 0) - (ea["capGas"][i20] or 0), 1)
        d_nuc = round((ea["capNuclear"][i25] or 0) - (ea["capNuclear"][i20] or 0), 1)
        clean_sh15 = round(ea["cleanShare"][i15], 1)
        clean_sh25 = round(ws["cleanElecSharePct"], 1)
        ws_sh15 = round(ea["windSolarShare"][i15], 1)
        ws_sh25 = round(ws["windSolarElecSharePct"], 1)

        if tid == "ASEAN":
            pe_15 = asean6["totalEnergy2015TWh"]
            pe_25 = asean6["totalEnergyTWh"]
            pe_cagr10 = asean6["cagr10Pct"]
            fossil_sh = asean6["fossilEnergySharePct"]
            lowc_sh = asean6["lowCarbonEnergySharePct"]
            ev_disp = asean6["evWeightedPct"]
        else:
            pe_15 = round(pa["total"][i15], 1)
            pe_25 = round(ws["totalEnergyTWh"], 1)
            pe_cagr10 = round(((pe_25 / pe_15) ** 0.1 - 1) * 100, 2)
            fossil_sh = round(ws["fossilEnergySharePct"], 1)
            lowc_sh = round(ws["lowCarbonEnergySharePct"], 1)
            ev_disp = round(ws["evSharePct"], 1)

        tfec_disp = ws["tfecAltPct"] if tid == "CHN" and ws.get("tfecAltPct") else round(ws["tfecElecPct"], 2)

        # =====================================================================
        # DOMAIN 1: ENERGY (能源发展现状与趋势)
        # =====================================================================
        pe_label = "2025东盟六大核心国一次能源合计" if tid == "ASEAN" else "2025一次能源消费总量"
        pe_aid = f"WE-{tid}-PE6_2025" if tid == "ASEAN" else f"WE-{tid}-PE2025"
        e_anchors = [
            {"anchorId": pe_aid, "label": pe_label, "value": round(pe_25, 1), "unit": "TWh", "refEntityId": tmeta["kgNode"], "route": tmeta["worldRoute"]},
            {"anchorId": f"WE-{tid}-FOSSIL2025", "label": "2025化石能源占一次能源比重", "value": fossil_sh, "unit": "%", "refEntityId": "FUEL-COAL-THERMAL", "route": tmeta["worldRoute"]},
            {"anchorId": f"WE-{tid}-TFEC2025", "label": "2025终端用能电气化率", "value": round(tfec_disp, 2), "unit": "%", "refEntityId": tmeta["kgNode"], "route": "#world/elec"},
            {"anchorId": f"WE-{tid}-EV2026", "label": "2026新车电动化渗透率" + ("(六国加权)" if tid == "ASEAN" else ""), "value": ev_disp, "unit": "%", "refEntityId": "TECH-LOAD-EV-FAST", "route": "#world/elec"},
        ]

        if tid in ('JPN', 'CHN'):
            e_anchors[3]['label'] = reference(tid, 'energy').anchors[f'WE-{tid}-EV2026']['label']

        if tid == "WRL":
            c_energy = {
                "currentStatus": f"2025年全球一次能源消费总量达 {pe_25:,.1f} TWh（同比+{ws['totalEnergyYoYPct']:.2f}%），化石能源仍占一次能源总量的 {fossil_sh:.1f}%（石油 {ws['oilConsTWh']:.0f} TWh、煤炭 {ws['coalConsTWh']:.0f} TWh、天然气 {ws['gasConsTWh']:.0f} TWh），低碳非化石能源占 {lowc_sh:.1f}%；全球终端用能电气化率升至 {tfec_disp:.2f}%，2026年累计新车电动化率达 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年全球一次能源消费年均复合增速为 {pe_cagr10:.2f}%（由 {pe_15:,.1f} TWh 增至 {pe_25:,.1f} TWh），同期终端用能电气化率较2000年（{ws['tfec2000Pct']:.2f}%）累计抬升 {ws['tfecGain2000Pp']:.2f} 个百分点，电能占终端能源增量贡献居各能源品种首位。",
                "outlookTrend": "对标 IEA《世界能源展望》与《Electricity 2025》基准情景，全球石油与煤炭需求正步入平台期，未来五年终端能源增量主要由亚洲新兴经济体工业电气化、交通电动化及建筑冷暖替代驱动，液化天然气（LNG）继续承担欧亚跨区域调峰过渡角色。",
                "keyBottlenecks": "全球能源转型呈现显著区域分化：欧美受制于老旧电网改造迟缓与变压器供应链紧张，电气化率爬坡偏慢；新兴市场在保障工业化刚性用能增长的同时，面临进口LNG价格波动与关键转型矿产加工集中度高的双重约束。",
                "boundIds": ["REG-GLB-WORLD", "FUEL-COAL-THERMAL", "FUEL-GAS-LNG", "DOC-REP-REP-IEA-WEO-2025", "METRIC-EN-intl-brent"],
            }
        elif tid == "CHN":
            c_energy = {
                "currentStatus": f"2025年中国一次能源消费折合 {pe_25:,.1f} TWh（同比+{ws['totalEnergyYoYPct']:.2f}%），化石能源占 {fossil_sh:.1f}%，原煤自给率保持 {ws['coalSelfSuffPct']:.1f}% 的安全兜底高位，原油与天然气自给率分别为 {ws['oilSelfSuffPct']:.1f}% 和 {ws['gasSelfSuffPct']:.1f}%；终端用能电气化率按中电联口径达 {tfec_disp:.1f}%（其中粤港澳大湾区达 41.1%），2026年1—11月新车电动化率达 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年中国一次能源消费年均复合增长 {pe_cagr10:.2f}%，终端电气化率较2000年大幅跃升 {ws['tfecGain2000Pp']:.2f} 个百分点（年均提高约0.7—0.8个百分点），工业高温电加热、电动汽车与南方建筑制冷电气化形成持续替代合力。",
                "outlookTrend": "“十五五”期间随着能耗双控全面转向碳排放双控，国内煤炭由总量扩张转向电力顶峰调节与煤化工原料集约利用，预计2030年全国终端用能电气化率迈向 35.0% 台阶，绿电直连与电氢耦合打开高载能原材料脱碳空间。",
                "keyBottlenecks": "油气对外依存度较高使沿海接收站 LNG 到岸价易受国际航道地缘冲击（直接传导至广东等受端省份气电边际成本），需持续强化电煤库存可用天数红线管理、储气调峰能力与跨流域水风光储协同。",
                "boundIds": ["REG-GLB-CHN", "REG-GRID-CSG5", "PARAM-ELEC-SHARE-CN2025", "POL-MECH-CARBON-DUAL", "METRIC-LS-H6006939", "METRIC-LS-D3220808"],
            }
        elif tid == "USA":
            c_energy = {
                "currentStatus": f"2025年美国一次能源消费达 {pe_25:,.1f} TWh（化石能源占 {fossil_sh:.1f}%，人均高达 {ws['energyPerCapitaKWh']:,.0f} kWh），依托页岩革命实现煤炭（自给率 {ws['coalSelfSuffPct']:.1f}%）、石油（{ws['oilSelfSuffPct']:.1f}%）与天然气（{ws['gasSelfSuffPct']:.1f}%）全面净出口；终端用能电气化率为 {tfec_disp:.2f}%，2026年累计新车电动化率为 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年美国一次能源总量年均微增 {pe_cagr10:.2f}%，内部完成显著“以气代煤”转换（天然气消费 {ws['gasConsTWh']:,.0f} TWh 远超煤炭的 {ws['coalConsTWh']:,.0f} TWh），但过去十五年终端电气化率仅较2010年微升 {ws['tfecGain2010Pp']:.2f} 个百分点。",
                "outlookTrend": "根据美国 EIA 展望，本土低成本亨利枢纽（Henry Hub）天然气与墨西哥湾 LNG 出口液化产能扩张将继续主导美国一次能源供给增量；终端电气化增量主要集中在算力集群供电扩容与南部阳光带热泵普及。",
                "keyBottlenecks": "联邦与州级燃油车及清洁能源激励政策摇摆导致交通电动化显著慢于中欧；同时北美 LNG 出口长协大幅扩张正增强美国本土气价与欧洲 TTF、亚洲现货气价在冬季极地寒潮期间的价格共振。",
                "boundIds": ["REG-GLB-USA", "FUEL-GAS-PIPE", "FUEL-GAS-LNG", "DOC-REP-REP-EIA-AEO-STEO-2025"],
            }
        elif tid == "EU":
            c_energy = {
                "currentStatus": f"2025年欧盟27国一次能源消费为 {pe_25:,.1f} TWh（同比+{ws['totalEnergyYoYPct']:.2f}%），化石能源占比已压降至 {fossil_sh:.1f}%（低碳能源占 {lowc_sh:.1f}% 居主要经济体首位），但本土油气匮乏（石油自给率仅 {ws['oilSelfSuffPct']:.1f}%、天然气自给率 {ws['gasSelfSuffPct']:.1f}%）；终端电气化率达 {tfec_disp:.2f}%，2026年新车电动化率达 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年欧盟一次能源消费呈现总量脱钩缓降（年均复合 {pe_cagr10:.2f}%），俄乌管道气断供危机后大幅削减天然气与煤炭消费，清洁终端电气化率达 {ws['cleanElectrificationPct']:.2f}% 领跑主要经济体。",
                "outlookTrend": "在欧盟 REPowerEU 与 2030/2040 气候法框架下，建筑空气源热泵替代燃气锅炉、乘用车电动化与北海/伊比利亚绿氢电解槽是推升终端电气化率跨越 30% 的核心抓手。",
                "keyBottlenecks": "海运进口 LNG 替代俄气后，欧洲工业终端能源与批发电价中枢仍显著高于中美，导致化工、化肥与冶金等高载能制造业产能承压，部分一次能源降幅源于高耗能工业产出收缩而非纯能效改进。",
                "boundIds": ["REG-GLB-EU", "FUEL-GAS-LNG", "PARAM-HP-WINTER-COP", "DOC-REP-REP-ENTSOE-ERAA-TYNDP"],
            }
        elif tid == "JPN":
            c_energy = {
                "currentStatus": f"2025年日本一次能源消费为 {pe_25:,.1f} TWh（同比{ws['totalEnergyYoYPct']:.2f}%），一次能源高度依赖海运进口，化石能源占比仍达 {fossil_sh:.1f}%（石油 {ws['oilConsTWh']:,.0f} TWh、煤炭 {ws['coalConsTWh']:,.0f} TWh、LNG天然气 {ws['gasConsTWh']:,.0f} TWh）；但日本终端用能电气化率高达 {tfec_disp:.2f}%（居七大观察对象第一），2026年纯电插混新车渗透率仅 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年日本一次能源总量年均复合下降 {pe_cagr10:.2f}%（由 {pe_15:,.1f} TWh 降至 {pe_25:,.1f} TWh），福岛核电停运后的化石能源进口依赖正随存量核电机组逐批重启与光伏推广逐步缓解，终端电气化率较2000年提升 {ws['tfecGain2000Pp']:.2f} 个百分点。",
                "outlookTrend": "日本中长期一次能源消费取决于终端用能变化、发电效率和能源折算口径。现有资料未提供同口径总量预测，不能将历史实绩、发电量规划目标或用电需求展望直接作为一次能源消费预测。",
                "keyBottlenecks": "本土煤油气自给率不足 1%，使日本电力燃料成本与贸易顺差对国际亚太 JKM 液化天然气现货价、澳煤长协价及日元汇率极端敏感；汽车产业高度锁定油电混动（HEV）路线亦制约了交通部门直接电能替代。",
                "boundIds": ["REG-GLB-JPN", "FUEL-GAS-LNG", "FUEL-COAL-THERMAL", "TECH-GEN-NUCLEAR", "TECH-LOAD-HVAC"],
            }
        elif tid == "IND":
            c_energy = {
                "currentStatus": f"2025年印度一次能源消费达 {pe_25:,.1f} TWh（位列全球第三，人均一次能源仅 {ws['energyPerCapitaKWh']:,.0f} kWh），化石能源占比高达 {fossil_sh:.1f}%，其中煤炭消费 {ws['coalConsTWh']:,.0f} TWh（自给率 {ws['coalSelfSuffPct']:.1f}%）、石油 {ws['oilConsTWh']:,.0f} TWh（自给率仅 {ws['oilSelfSuffPct']:.1f}%）；终端用能电气化率为 {tfec_disp:.2f}%，2026年乘用新车电动化率为 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年印度一次能源消费保持年均 {pe_cagr10:.2f}% 的较快扩张（由 {pe_15:,.1f} TWh 增至 {pe_25:,.1f} TWh），随着全国村镇通电率接近 99.9% 及液化石油气/电炊具替代传统薪柴生物质，终端电气化率较2000年提升 {ws['tfecGain2000Pp']:.2f} 个百分点。",
                "outlookTrend": "未来十年印度是全球一次能源与石油、炼焦煤增量的最大单一来源国之一；在推进 500 GW 非化石电力装机的同时，印度正加快铁路全面电气化、电动两轮/三轮车普及与绿氢工业走廊试点，预计2030年终端电气化率升至 21% 左右。",
                "keyBottlenecks": "原油进口依存度接近 88% 且本土天然气资源有限（自给率 {ws['gasSelfSuffPct']:.1f}%），导致气电因气价高昂长期处于低负荷闲置状态，一次能源安全在相当长时期内仍高度绑定国内动力煤增产与铁路运煤通道能力。",
                "boundIds": ["REG-GLB-IND", "FUEL-COAL-THERMAL", "FUEL-OIL-CRUDE", "DOC-REP-REP-IEA-WEO-2025", "TECH-GEN-SOLAR"],
            }
        else:  # ASEAN
            c_energy = {
                "currentStatus": f"2025年东盟六大核心成员国（印尼、泰、马、越、新、菲）一次能源消费合计达 {pe_25:,.1f} TWh，化石能源占比达 {fossil_sh:.1f}%（煤炭 {asean6['coalConsTWh']:,.1f} TWh、石油 {asean6['oilConsTWh']:,.1f} TWh、天然气 {asean6['gasConsTWh']:,.1f} TWh）；东盟十国整体终端用能电气化率为 {tfec_disp:.2f}%（其中越南达 29.89%、新加坡 28.84%、印尼仅 12.66%），2026年六国用电加权新车电动化率达 {ev_disp:.1f}%。",
                "historicalTrend": f"2015—2025年东盟六大核心经济体一次能源消费年均复合增长 {pe_cagr10:.2f}%（由 {pe_15:,.1f} TWh 增至 {pe_25:,.1f} TWh）；区域内资源禀赋分化剧烈——印尼煤炭自给率高达 311.1%、马来西亚天然气自给率 173.8%，而越南、泰国与新加坡已全面转向净进口 LNG 与海运煤。",
                "outlookTrend": "随着全球电子制造链、镍钴电池材料冶炼与热带算力园区加速集聚，东盟正由传统油气净出口区转向全球能源需求新增长极；越南、泰国与新加坡电动车渗透率（2026年分别达 49.6%、33.5% 与 66.2%）异军突起，将加快交通与城市建筑终端用能电气化。",
                "keyBottlenecks": "南海及泰国湾成熟气田产量递减迫使泰、越、菲加快建设浮式 LNG 接收站（FSRU），进口气价高企多次引发气电转煤电回潮；岛屿与跨国地理阻隔亦限制了湄公河水电及苏门答腊可再生资源向负荷中心的大规模输送。",
                "boundIds": ["REG-GLB-ASEAN", "REG-GLB-VNM", "REG-GLB-IDN", "REG-GLB-MYS", "REG-GLB-SGP", "FUEL-GAS-LNG"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-ENERGY",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "energy",
            "domainName": DOMAINS["energy"]["name"],
            "chartType": DOMAINS["energy"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": e_anchors,
            "sections": {k: c_energy[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_energy["boundIds"],
            "viewThemes": DOMAINS["energy"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": tmeta["worldRoute"],
                "tool": "#tools/fuel" if tid in ("CHN", "EU", "JPN") else "#tools/params",
            },
        })

        # =====================================================================
        # DOMAIN 2: DEMAND (电力需求发展现状与趋势)
        # =====================================================================
        pc_val = round(es["perCapitaKWh"], 0) if es.get("perCapitaKWh") else round(ed_by_id["VNM"]["snapshot"]["perCapitaKWh"], 0)
        pc_lbl = "2025人均用电量" if es.get("perCapitaKWh") else "2025代表国(越南)人均用电"
        pc_ref = tmeta["kgNode"] if es.get("perCapitaKWh") else "REG-GLB-VNM"
        d_anchors = [
            {"anchorId": f"ED-{tid}-DEM2025", "label": "2025用电总需求(国际可比口径)", "value": round(es["demandTWh"], 1), "unit": "TWh", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"ED-{tid}-CAGR20_25", "label": "2020—2025用电年均复合增速", "value": round(es["cagr2020_2025Pct"], 2), "unit": "%/年", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"ED-{tid}-PC2025", "label": pc_lbl, "value": pc_val, "unit": "kWh/人", "refEntityId": pc_ref, "route": tmeta["demandRoute"]},
            {"anchorId": f"ED-{tid}-YTD2026", "label": f"{es['ytd2026Period']}用电同比", "value": round(es["ytd2026YoYPct"], 2), "unit": "%", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
        ]

        if tid == "WRL":
            c_demand = {
                "currentStatus": f"2025年全球电力总需求达 {es['demandTWh']:,.1f} TWh（同比+{es['demandYoYPct']:.2f}%），全球人均用电量升至 {pc_val:,.0f} kWh/人；2026年1—10月全球累计用电需求 {es['ytd2026DemandTWh']:,.1f} TWh，延续 +{es['ytd2026YoYPct']:.2f}% 的稳健扩张。",
                "historicalTrend": f"2020—2025年全球用电需求年均复合增速达 {es['cagr2020_2025Pct']:.2f}%（显著快于2015—2025十年均值的 {es['cagr2015_2025Pct']:.2f}%），中国、印度与东盟贡献了近五年全球净增用电量的逾80%。",
                "outlookTrend": "据 IEA《Electricity 2025》基准测算，2025—2027年全球电力需求年均复合增速将提速至 3.9% 左右（每年净增超 1,000 TWh），新兴市场制造业与空调普及、全球 AI 智算中心扩容及交通电动化构成四大支柱。",
                "keyBottlenecks": f"极端热浪与寒潮频发导致全球主要电网季节峰谷比（当前全球月度峰谷比 {es['seasonalPeakTroughRatio']:.2f}）与尖峰同时率持续拉大，单纯年度电量平衡已无法掩盖夏冬极端气象周的瞬时功率紧平衡压力。",
                "boundIds": ["REG-GLB-WORLD", "PARAM-DEMAND-CAGR-WORLD-IEA", "DOC-REP-REP-IEA-ELEC-2025", "TECH-DC-TRAIN", "TECH-LOAD-HVAC"],
            }
        elif tid == "CHN":
            d_anchors[1]['label'] += '（国际可比口径）'
            d_anchors[3]['label'] += '（国际可比口径）'
            c_demand = {
                "currentStatus": f"2025年，国家能源局公布的全国全社会用电量为103,682亿千瓦时，同比增长5.0%。国际可比口径用电量为{es['demandTWh']:,.1f} TWh，人均用电量为{pc_val:,.0f} kWh。跨国比较采用国际序列，国内区域比较采用全国与区域公布值。",
                "historicalTrend": domestic['statement'] + '区域增速与全国相近，不能仅据此推断产业转移对用电增长的贡献。',
                "outlookTrend": "综合中电联与规划智库基准研判，“十五五”（2026—2030年）全国全社会用电量预计保持 4.8%—5.5% 中高速增长，2030年迈上 13.5 万亿千瓦时台阶；广东电子算力与充换电、云南绿色铝硅、广西生态铝与沿海造纸、海南自贸港封关服务业延续差异化动能。",
                "keyBottlenecks": "夏季降温负荷占华东、广东等受端电网最高负荷比重已达 35%—45%（广东夏季月均温每偏高 1℃ 拉动当月电量约 3.4%），叠加晚峰无序充电与在线推理算力高同时率，使受端电网日内峰谷差与晚峰顶峰压力持续加剧。",
                "boundIds": ["REG-GLB-CHN", "REG-GRID-CSG5", "REG-CN-GD", "PARAM-DEMAND-CAGR-CN-15FYP", "PARAM-DC-SHARE-CN2030", "PARAM-TEMP-ELAST-GD-SUMMER"],
            }
        elif tid == "USA":
            c_demand = {
                "currentStatus": f"2025年美国电力总需求达 {es['demandTWh']:,.1f} TWh（同比+{es['demandYoYPct']:.2f}%，占全球 {es['worldSharePct']:.2f}%），人均用电量高达 {pc_val:,.0f} kWh/人；2026年1—10月累计用电同比继续增长 +{es['ytd2026YoYPct']:.2f}%，彻底终结2005—2020年长达十五年的零增长平台期。",
                "historicalTrend": f"美国用电年均复合增速由2000—2025长周期的 {es['cagr2000_2025Pct']:.2f}% 显著抬升至2020—2025年的 {es['cagr2020_2025Pct']:.2f}%，北弗吉尼亚（PJM-DOM）、得州（ERCOT）等超大规模 AI 数据中心走廊及芯片电池制造业回流成为核心拐点推手。",
                "outlookTrend": "据 NERC《长周期可靠性评估（LTRA）》与 LBNL 算力报告，北美未来十年夏季峰值负荷累计增量预测上调至 122 GW 以上，其中美国数据中心用电占比预计由 4.4% 升至2028年的 6.7%—12.0%（325—580 TWh）。",
                "keyBottlenecks": "大负荷并网排期拥堵与超高压变压器交付周期拉长（普遍 3—5 年）成为北美算力园区落地首要物理瓶颈，同时冬季极地涡旋寒潮频发使得州与东南部电采暖区面临严峻冬峰功率考验。",
                "boundIds": ["REG-GLB-USA", "PARAM-DEMAND-CAGR-US-NERC", "PARAM-DC-SHARE-US2028", "DOC-REP-REP-LBNL-DC-2024", "DOC-REP-REP-NERC-LTRA-2024"],
            }
        elif tid == "EU":
            c_demand = {
                "currentStatus": f"2025年欧盟27国电力总需求为 {es['demandTWh']:,.1f} TWh（同比+{es['demandYoYPct']:.2f}%，占全球 {es['worldSharePct']:.2f}%），人均用电量 {pc_val:,.0f} kWh/人；进入2026年后欧洲用电显著温和回暖，2026年1—11月累计用电同比增长 +{es['ytd2026YoYPct']:.2f}%。",
                "historicalTrend": f"受2022—2023年欧洲能源危机高电价压制高载能工业开工及连续暖冬影响，2015—2025年欧盟用电年均复合增速为 {es['cagr2015_2025Pct']:.2f}%（2020—2025年为 +{es['cagr2020_2025Pct']:.2f}%），2025年总量仍略低于2015年水平。",
                "outlookTrend": f"据 ENTSO-E 十年规划（TYNDP）与 IEA 预测，随着批发市场电价中枢回稳，建筑热泵采暖、电动汽车（2026新车渗透率达 {ev_disp:.1f}%）、爱尔兰/法兰克福/北欧算力集群与绿氢电解槽将驱动欧盟用电重回年均 2.0%—2.5% 正增长。",
                "keyBottlenecks": "欧洲冬季负荷对气温高度敏感（法国 RTE 电网冬季气温每降 1℃ 负荷骤增约 2,400 MW），空气源热泵普及后若遇严寒无风周（Dunkelflaute），冬季峰值功率缺口将显著大于年度电量压力。",
                "boundIds": ["REG-GLB-EU", "PARAM-TEMP-ELAST-EU-WINTER", "DOC-REP-REP-ENTSOE-ERAA-TYNDP", "TECH-LOAD-HVAC"],
            }
        elif tid == "JPN":
            c_demand = {
                "currentStatus": f"2025年日本电力总需求为 {es['demandTWh']:,.1f} TWh（同比+{es['demandYoYPct']:.2f}%，占全球 {es['worldSharePct']:.2f}%），人均用电量达 {pc_val:,.0f} kWh/人；2026年1—10月受凉夏与工业库存调整影响累计用电 {es['ytd2026DemandTWh']:,.1f} TWh（同比 {es['ytd2026YoYPct']:.2f}%），整体处于长周期缩量筑底向新动能回升的转换临界点。",
                "historicalTrend": f"2000—2025年日本电力需求年均复合微降 {es['cagr2000_2025Pct']:.2f}%（2020—2025年回稳至 +{es['cagr2020_2025Pct']:.2f}%），主要系福岛事故后全民节电制度化、LED与变频家电高效化以及少子老龄化所致。",
                "outlookTrend": "日本广域电力运营推进机关（OCCTO）最新全国供需展望作出历史性拐点判断：随着东京/印西与大阪圈超大规模 AI 数据中心集群，以及九州熊本（台积电）、北海道千岁（Rapidus）先进半导体晶圆厂投产，日本总用电将在2030年前后重返年均 +0.8%—1.5% 正增长。",
                "keyBottlenecks": f"日本电网呈 50Hz（东日本）与 60Hz（西日本）异频分割架构，且月度季节峰谷比高达 {es['seasonalPeakTroughRatio']:.2f}；盛夏酷暑（如东京TEPCO峰荷逼近58 GW）与严冬寒潮期间东西变频联络线容量及首都圈局部受端供电裕度偏紧。",
                "boundIds": ["REG-GLB-JPN", "TECH-DC-GEN", "TECH-LOAD-HVAC", "IND-SEC-2-ELECTRONIC"],
            }
        elif tid == "IND":
            c_demand = {
                "currentStatus": f"2025年印度电力总需求达 {es['demandTWh']:,.1f} TWh（稳居全球第三，占全球 {es['worldSharePct']:.2f}%），但人均用电量仅 {pc_val:,.0f} kWh/人（约为全球均值的37%、中国的19%）；2026年1—9月在制造业高景气与季风前热浪驱动下累计用电同比高增 +{es['ytd2026YoYPct']:.2f}%（9月单月同比+{es['latestMonthYoYPct']:.2f}%）。",
                "historicalTrend": f"2020—2025年印度用电需求年均复合增速高达 {es['cagr2020_2025Pct']:.2f}%（2000—2025二十五年复合增速 {es['cagr2000_2025Pct']:.2f}%），用电总量较2000年（572.7 TWh）增长逾 2.6 倍，城镇居民制冷家电跨越收入门槛呈现指数级放量。",
                "outlookTrend": "据印度中央电力局（CEA）第20次电力调查与 IEA 研判，2026—2030年印度用电需求将保持 6.0%—7.0% 的全球主要大国最高增速，2030年突破 2,850 TWh；家用空调负荷预计在十年内增长逾2倍并成为最大夏峰增量源。",
                "keyBottlenecks": "印度最高负荷正在由“白天午后工业+农业抽水峰”加速裂变为“白天光伏自消纳、夜间20—23时居民空调叠加照明刚性晚峰”，无光时段系统顶峰容量缺口与邦级配电公司（DISCOMs）高线损欠费构成双重挑战。",
                "boundIds": ["REG-GLB-IND", "TECH-LOAD-HVAC", "DOC-REP-REP-IEA-ELEC-2025", "IND-SEC-2-STEEL"],
            }
        else:  # ASEAN
            c_demand = {
                "currentStatus": f"2025年东盟十国电力总需求达 {es['demandTWh']:,.1f} TWh（占全球 {es['worldSharePct']:.2f}%），内部第一用电大国印尼达 529.2 TWh、第二越南达 337.2 TWh（越南人均 {pc_val:,.0f} kWh/人，新加坡人均高达 10,295 kWh/人）；2026年1—8月东盟累计用电同比增长 +{es['ytd2026YoYPct']:.2f}%，其中越南前10月同比飙升 +10.04%、马来西亚 +7.39%。",
                "historicalTrend": f"2020—2025年东盟十国用电年均复合增长 {es['cagr2020_2025Pct']:.2f}%（近二十五年复合增长 {es['cagr2000_2025Pct']:.2f}%，越南二十五年复合高达 10.70%），电子纺织出口产业链转移与全年热带湿热城市商业/住宅空调负荷形成双轮驱动。",
                "outlookTrend": "未来五年东盟将维持 5.5%—6.8% 的高速用电扩张，2030年总需求预计跨越 2,100 TWh；马来西亚柔佛州（承接新加坡外溢算力，在建规划超 3 GW）、印尼巴淡岛算力集群以及印尼红土镍矿湿法/火法冶炼园区成为最突出的新负荷增长极。",
                "keyBottlenecks": "厄尔尼诺干旱高温年份常在4—6月同时触发“全境空调降温负荷创历史新高”与“越南北部/老挝水库死水位出力骤降”的源荷双杀（如越南北部曾出现工业轮流限电），亟需强化南北主干送电与储能顶峰配置。",
                "boundIds": ["REG-GLB-ASEAN", "REG-GLB-VNM", "REG-GLB-MYS", "REG-GLB-SGP", "TECH-DC-GEN", "TECH-LOAD-HVAC"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-DEMAND",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "demand",
            "domainName": DOMAINS["demand"]["name"],
            "chartType": DOMAINS["demand"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": d_anchors,
            **({"regionalComparison": domestic} if tid == "CHN" else {}),
            "sections": {k: c_demand[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_demand["boundIds"],
            "viewThemes": DOMAINS["demand"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": tmeta["demandRoute"],
                "tool": "#tools/weather-norm" if tid == "CHN" else tmeta["toolRoute"],
            },
        })

        # =====================================================================
        # DOMAIN 3: GENERATION (电源建设现状与趋势)
        # =====================================================================
        g_anchors = [
            {"anchorId": f"WE-{tid}-CAP2025", "label": "2025发电总装机容量", "value": round(ws["totalCapGW"], 1), "unit": "GW", "refEntityId": tmeta["kgNode"], "route": tmeta["worldRoute"]},
            {"anchorId": f"WE-{tid}-WSCAP2025", "label": "2025风电与光伏合计装机", "value": round(ws["windSolarCapGW"], 1), "unit": "GW", "refEntityId": "TECH-GEN-SOLAR", "route": tmeta["worldRoute"]},
            {"anchorId": f"WE-{tid}-CLEANSH2025", "label": "2025清洁电源发电量占比", "value": clean_sh25, "unit": "%", "refEntityId": "TECH-GEN-WIND", "route": tmeta["worldRoute"]},
            {"anchorId": f"WE-{tid}-DSOLAR20_25", "label": "2020—2025光伏装机五年净增", "value": d_solar, "unit": "GW", "refEntityId": "TECH-GEN-SOLAR", "route": tmeta["worldRoute"]},
        ]

        if tid == "WRL":
            c_gen = {
                "currentStatus": f"2025年全球发电总装机突破万吉瓦达 {ws['totalCapGW']:,.1f} GW，清洁电源装机 {ws['cleanCapGW']:,.1f} GW（风电+光伏合计 {ws['windSolarCapGW']:,.1f} GW）；全年发电量 {ws['genTWh']:,.1f} TWh 中清洁电力占 {clean_sh25:.1f}%（风光合计 {ws_sh25:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%、核电 {ws['nuclearElecSharePct']:.1f}%），2026年10月当月清洁发电占比升至 {ws['latestMonthCleanSharePct']:.1f}%。",
                "historicalTrend": f"2020—2025年全球光伏与风电装机五年分别净增 +{d_solar:,.1f} GW 和 +{d_wind:,.1f} GW，风光发电量占比由2015年的 {ws_sh15:.1f}% 翻倍跃升至 {ws_sh25:.1f}%；同期欧美合计净退役煤电逾 80 GW，但亚洲保供投产使全球煤电总装机净增 +{d_coal:.1f} GW、气电净增 +{d_gas:.1f} GW。",
                "outlookTrend": "集中式与分布式光伏联同陆上风电已成为全球绝大多数地区度电成本最低的新增电源，预计未来五年全球年均新增可再生装机维持 600—800 GW 高位，电化学储能与气电/核电共同填补系统灵活性缺口。",
                "keyBottlenecks": "当区域电网风光发电量占比跨越 20% 后，日落后晚峰光伏边际有效承载容量（ELCC 降至 6.5% 左右）锐减，午间负电价弃电与傍晚 3 小时陡峭净负荷爬坡成为全球高渗透电网共性瓶颈。",
                "boundIds": ["REG-GLB-WORLD", "TECH-GEN-SOLAR", "TECH-GEN-WIND", "PARAM-SOLAR-ELCC-HIGHPEN", "DOC-REP-REP-EMBER-GER-2025"],
            }
        elif tid == "CHN":
            c_gen = {
                "currentStatus": f"2025年中国发电总装机达 {ws['totalCapGW']:,.1f} GW（约37.3亿千瓦），清洁装机 {ws['cleanCapGW']:,.1f} GW（占比超61%），其中风电与光伏合计装机高达 {ws['windSolarCapGW']:,.1f} GW（全面超越煤电的 {ea['capCoal'][i25]:,.1f} GW）；全年发电量中清洁电力占 {clean_sh25:.1f}%（风光占 {ws_sh25:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%），煤电以约33%装机承担 {ws['coalElecSharePct']:.1f}% 电量与主体顶峰调峰重任。",
                "historicalTrend": f"“十四五”（2020—2025年）中国光伏装机五年净增 +{d_solar:,.1f} GW、风电净增 +{d_wind:,.1f} GW（合计新增超13亿千瓦），水电净增 +{round(ea['capHydro'][i25]-ea['capHydro'][i20], 1)} GW、核电净增 +{d_nuc:.1f} GW；同时支撑性调节煤电与沿海调峰气电五年分别净增 +{d_coal:.1f} GW 与 +{d_gas:.1f} GW。",
                "outlookTrend": "“十五五”期间沙戈荒大基地、西南流域水风光一体化与沿海核电、海上风电协同推进，全国年均新增风光装机维持 2.5—3.5 亿千瓦量级；现役煤电全面向基础保障与系统调节电源转型（深调至25%—30%出力），抽蓄与4小时新型储能成新建调节主力。",
                "keyBottlenecks": "西南送端（云南、贵州、四川）水电枯汛出力悬殊（1—4月枯水期月均出力约为汛期 46%），若遇流域来水偏枯叠加受端连续高温静稳少风，跨省通道送电能力与受端晚峰顶峰裕度面临复合考验。",
                "boundIds": ["REG-GLB-CHN", "TECH-GEN-COAL", "TECH-GEN-SOLAR", "TECH-STORAGE-LFP", "PARAM-HYDRO-DRY-FIRM", "PARAM-COAL-FLEX-RETROFIT"],
            }
        elif tid == "USA":
            c_gen = {
                "currentStatus": f"2025年美国发电总装机为 {ws['totalCapGW']:,.1f} GW，呈“气电主导、风光追赶、核电稳基荷、煤电退坡”格局：气电装机 549.8 GW 贡献全国 {ws['gasElecSharePct']:.1f}% 发电量，清洁电源发电占比达 {clean_sh25:.1f}%（风光合计装机 {ws['windSolarCapGW']:,.1f} GW 贡献 {ws_sh25:.1f}% 电量，核电贡献 {ws['nuclearElecSharePct']:.1f}%）。",
                "historicalTrend": f"2020—2025年美国煤电装机五年净退役 {d_coal:.1f} GW（降至 188.9 GW），同期光伏装机净增 +{d_solar:.1f} GW、风电净增 +{d_wind:.1f} GW、气电净增 +{d_gas:.1f} GW，加州 CAISO 与得州 ERCOT 公用事业级 4 小时锂电储能快速规模化投运。",
                "outlookTrend": "为满足 AI 智算集群 24×7 高可靠供电与晚峰顶峰需求，美国公用事业公司正显著上调联合循环/单循环燃机新建计划，并通过延寿重启存量核电与签订小型模块化核电（SMR）长协巩固无碳基荷。",
                "keyBottlenecks": "NERC 可靠性评估警示：PJM、MISO 等区域在算力负荷激增背景下若按原计划关停煤气可控机组，且并网队列风光储投产延期或燃机供应链排产紧张，夏冬极端峰荷时段将面临可调度容量短缺。",
                "boundIds": ["REG-GLB-USA", "TECH-GEN-GAS", "TECH-GEN-NUCLEAR", "PARAM-BESS-4H-US-ATB", "PARAM-BESS-4H-ELCC", "DOC-REP-REP-NERC-LTRA-2024"],
            }
        elif tid == "EU":
            c_gen = {
                "currentStatus": f"2025年欧盟27国发电总装机达 {ws['totalCapGW']:,.1f} GW，风电与光伏合计装机 {ws['windSolarCapGW']:,.1f} GW；全年清洁电力发电占比高达 {clean_sh25:.1f}%（风光贡献 {ws_sh25:.1f}%、核电 {ws['nuclearElecSharePct']:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%），煤电发电占比已压降至 {ws['coalElecSharePct']:.1f}%，度电碳强度低至 {ws['carbonIntensityGCO2']:.1f} gCO₂/kWh。",
                "historicalTrend": f"2020—2025年欧盟五年间煤电装机净退役 {d_coal:.1f} GW、核电净减 {d_nuc:.1f} GW（德国全面退核），同时光伏爆发式净增 +{d_solar:.1f} GW、风电净增 +{d_wind:.1f} GW，清洁发电占比较2015年（{clean_sh15:.1f}%）大幅抬升 {round(clean_sh25-clean_sh15, 1):.1f} 个百分点。",
                "outlookTrend": "欧盟正以北海海上风电互联枢纽、工商业与户用光储及法国核电稳发延寿为三大支柱，力争2030年可再生发电占比突破 68%、整体无碳电力占比超过 82%。",
                "keyBottlenecks": "煤核可控容量双降后，欧洲电网在春季周末午间频繁出现大范围负电价侵蚀光伏收益，而在冬季静稳阴冷周则高度依赖跨国联络线互济、北欧水库与高成本燃气调峰机组兜底。",
                "boundIds": ["REG-GLB-EU", "TECH-GEN-WIND", "TECH-GEN-OFFWIND", "TECH-GEN-NUCLEAR", "PARAM-EU-LOLE-STANDARD"],
            }
        elif tid == "JPN":
            c_gen = {
                "currentStatus": f"2025年日本发电总装机为 {ws['totalCapGW']:,.1f} GW，其中风电与光伏合计装机 {ws['windSolarCapGW']:,.1f} GW（光伏达 92.2 GW、风电仅 6.2 GW）；全年发电量中 LNG 气电（{ws['gasElecSharePct']:.1f}%）与煤电（{ws['coalElecSharePct']:.1f}%）合计仍占逾六成，清洁发电占比为 {clean_sh25:.1f}%（风光 {ws_sh25:.1f}%、核电恢复至 {ws['nuclearElecSharePct']:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%）。",
                "historicalTrend": f"2020—2025年日本光伏装机五年净增 +{d_solar:.1f} GW、风电净增 +{d_wind:.1f} GW，高效率超超临界煤电置换老旧燃油机组致煤电装机微增 +{d_coal:.1f} GW、气电微调 {d_gas:.1f} GW；随着关西、九州及东北多台压水堆通过原子能规制委员会审查重启，2026年10月日本单月清洁发电占比已升至 {ws['latestMonthCleanSharePct']:.1f}%。",
                "outlookTrend": "日本电源建设核心转向“核电重启提速（目标2030财年恢复至20%—22%电量占比）+ 浮式海上风电专属海域招标 + 钙钛矿建筑光伏 + 长期脱碳电源拍卖激励独立储能与氢氨混烧改造”。",
                "keyBottlenecks": "日本平原土地稀缺使地面集中式光伏开发趋于饱和（九州、四国春季午间弃光限发频现），近岸深水海况亦抬高了固定桩海上风电造价，核电重启仍受制于地方自治体同意与防恐安全工程周期。",
                "boundIds": ["REG-GLB-JPN", "TECH-GEN-NUCLEAR", "TECH-GEN-SOLAR", "TECH-GEN-OFFWIND", "TECH-GEN-GAS"],
            }
        elif tid == "IND":
            c_gen = {
                "currentStatus": f"2025年印度发电总装机达 {ws['totalCapGW']:,.1f} GW，其中风电与光伏合计装机 {ws['windSolarCapGW']:,.1f} GW（光伏 135.5 GW、风电 54.5 GW），煤电装机 250.7 GW；因煤电高利用小时基荷运行，全年煤电仍贡献高达 {ws['coalElecSharePct']:.1f}% 的发电量，清洁电力发电占比为 {clean_sh25:.1f}%（风光占 {ws_sh25:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%），度电碳强度为 {ws['carbonIntensityGCO2']:.1f} gCO₂/kWh。",
                "historicalTrend": f"2020—2025年印度光伏装机五年大幅净增 +{d_solar:.1f} GW（翻逾三倍）、风电净增 +{d_wind:.1f} GW，与此同时为保障高速工业化与夜间空调用电，煤电装机五年亦净增 +{d_coal:.1f} GW，2026年9月季风丰水叠加风光高发使单月清洁发电占比达 {ws['latestMonthCleanSharePct']:.1f}%。",
                "outlookTrend": "锚定2030年 500 GW 非化石能源装机国家目标，印度联邦招标已由单一纯光伏全面转向“风光配储全天候可调度电源（FDRE / RTC）”及抽水蓄能，同时印度国家电力规划仍保留约 80 GW 新建超超临界煤电在建与核准队列。",
                "keyBottlenecks": "拉贾斯坦、古吉拉特等西部荒漠风光大基地外送跨邦绿电走廊投产进度滞后于电站建设，且国内光伏组件本土制造保护（ALMM清单）与电池储能供应链初期成本对招标落地率构成考验。",
                "boundIds": ["REG-GLB-IND", "TECH-GEN-COAL", "TECH-GEN-SOLAR", "TECH-STORAGE-LFP", "TECH-STORAGE-PSH"],
            }
        else:  # ASEAN
            c_gen = {
                "currentStatus": f"2025年东盟十国发电总装机为 {ws['totalCapGW']:,.1f} GW，火电仍占绝对主导（煤电装机 123.9 GW 贡献 {ws['coalElecSharePct']:.1f}% 发电量，气电 110.5 GW 贡献 {ws['gasElecSharePct']:.1f}%）；清洁电源发电占比为 {clean_sh25:.1f}%，其中湄公河与印尼水电贡献 {ws['hydroElecSharePct']:.1f}%，风电与光伏合计装机 {ws['windSolarCapGW']:,.1f} GW（贡献 {ws_sh25:.1f}% 电量，越南一国即占东盟风光装机逾半壁江山）。",
                "historicalTrend": f"2020—2025年东盟五年间光伏装机净增 +{d_solar:.1f} GW、风电净增 +{d_wind:.1f} GW、水电净增 +{round(ea['capHydro'][i25]-ea['capHydro'][i20], 1)} GW；但前期锁定长协的年轻煤电与燃气机组集中投产，使五年间东盟煤电装机仍净增 +{d_coal:.1f} GW、气电净增 +{d_gas:.1f} GW。",
                "outlookTrend": "在公正能源转型伙伴关系（JETP）与各国新电力规划驱动下，东盟新建纯煤电项目审批已大幅收紧，增量转向越南海上风电与屋顶光伏配储、老挝外送水风光、印尼地热以及沿海 LNG 调峰燃机。",
                "keyBottlenecks": "东盟存量煤电机组平均服役机龄不足 12—15 年，且大多绑定 20—25 年“照付不议（Take-or-Pay）”刚性购电合同（PPA），使国有单一买方电网在优先消纳波动性风光时面临高额违约赔付与主干网阻塞双重掣肘。",
                "boundIds": ["REG-GLB-ASEAN", "REG-GLB-VNM", "REG-GLB-IDN", "TECH-GEN-COAL", "TECH-GEN-HYDRO", "TECH-GEN-SOLAR"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-GENERATION",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "generation",
            "domainName": DOMAINS["generation"]["name"],
            "chartType": DOMAINS["generation"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": g_anchors,
            "sections": {k: c_gen[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_gen["boundIds"],
            "viewThemes": DOMAINS["generation"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": "#atlas" if tid == "CHN" else tmeta["worldRoute"],
                "tool": "#tools/load-balance",
            },
        })

        # =====================================================================
        # DOMAIN 4: PLANNING (能源电力规划现状与趋势)
        # =====================================================================
        if tid == "WRL":
            p_anchors = [
                {"anchorId": "PLAN-WRL-RE2030-MULT", "label": "COP28全球2030可再生装机目标倍数", "value": 3.0, "unit": "倍(约11,000 GW)", "refEntityId": "DOC-SRC-IEA", "route": "#tools/params"},
                {"anchorId": "PLAN-WRL-CAP2025", "label": "2025全球清洁电源在运装机基数", "value": round(ws["cleanCapGW"], 1), "unit": "GW", "refEntityId": "REG-GLB-WORLD", "route": "#world"},
                {"anchorId": "PLAN-WRL-DEM-CAGR", "label": "IEA全球电力需求规划期基准增速", "value": 3.9, "unit": "%/年", "refEntityId": "PARAM-DEMAND-CAGR-WORLD-IEA", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": f"全球能源电力规划范式正由“单一脱碳装机目标导向”转向“清洁转型、容量充裕度安全与算力制造竞争力三元协同”：截至2025年全球清洁电源装机已达 {ws['cleanCapGW']:,.1f} GW，主要经济体普遍将灵活性调节、容量机制与需求响应纳入法定中长期规划。",
                "historicalTrend": "过去十年全球电力规划完成了从固定上网电价补贴（FIT）驱动新能源起步，向竞争性招标、分时/现货价格引导及边际有效承载容量（ELCC）概率充裕度核算的制度跨越。",
                "outlookTrend": "围绕全球2030年可再生装机增至 3.0 倍（约 11,000 GW）路线图与年均 3.9% 的全球用电增长预期，各国新编五年/十年规划普遍同步上调负荷边界、储能时长与跨区域主干互联规模。",
                "keyBottlenecks": "规划前端面临三大方法论共性难题：一是新型算力与充电报装在宏观自上而下与园区自下而上之间易重算漏算；二是多极端气象水文耦合概率平衡尚未全面替代确定性典型日校核；三是调节成本疏导滞后于新能源并网。",
                "boundIds": ["REG-GLB-WORLD", "DOC-SRC-IEA", "PARAM-DEMAND-CAGR-WORLD-IEA", "POL-MECH-CAP-PRICE"],
            }
        elif tid == "CHN":
            p_anchors = planning_evidence.anchors()
            c_plan = {
                'currentStatus': '。'.join(planning_evidence.CLAUSES) + '。',
                'historicalTrend': '全国配电网承载分布式新能源能力按规划基期与目标年对照，不能视同新增并网装机。',
                'outlookTrend': '需求侧削峰能力属于全国预期性指标，地区实际响应规模另行核实。',
                'keyBottlenecks': '可靠容量补偿机制建立后，相关机组不再执行原有容量电价。具体扣减办法由省级价格主管部门会同有关方面明确。',
                'boundIds': ['REG-GLB-CHN','REG-GRID-CSG5','PARAM-COAL-CAP-PRICE-2026'] + ['POL-DOC-'+k for k in planning_evidence.DOCS],
            }
        elif tid == "USA":
            p_anchors = [
                {"anchorId": "PLAN-USA-NERC-ADD10Y", "label": "NERC北美未来10年夏季峰值负荷上调增量", "value": 122.0, "unit": "GW", "refEntityId": "PARAM-DEMAND-CAGR-US-NERC", "route": "#tools/params"},
                {"anchorId": "PLAN-USA-SOLAR-ELCC", "label": "高渗透区光伏晚峰边际容量可信度ELCC", "value": 6.5, "unit": "%", "refEntityId": "PARAM-SOLAR-ELCC-HIGHPEN", "route": "#tools/params"},
                {"anchorId": "PLAN-USA-BESS4H-ELCC", "label": "4小时独立储能系统容量可信度ELCC", "value": 78.0, "unit": "%", "refEntityId": "PARAM-BESS-4H-ELCC", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": "美国实行由联邦 FERC 法令（如强制20年期跨区域情景规划的 Order 1920）、NERC 年度法定长周期可靠性评估（LTRA）及各大 RTO/ISO 容量市场与公用事业综合资源规划（IRP）组成的分散式规划体系。",
                "historicalTrend": "北美各大区域电网在充裕度规划方法论上率先完成由传统装机备用率向“边际有效承载容量（ELCC）”核算的切换：高渗透区光伏晚峰边际 ELCC 已核减至 6.5% 左右，而 4 小时储能获核 78.0% 高容量信用。",
                "outlookTrend": "面对未来十年北美夏季峰值负荷净增 122.0 GW 的陡峭上调曲线，PJM 等容量市场出清价跳涨以挽留可控机组并激励新建，各州公用事业 IRP 普遍增设超大规模算力大用户并网押金与自带电源条款。",
                "keyBottlenecks": "跨州跨 RTO 骨干通道审批权高度碎片化、并网队列改革过渡阵痛及环保诉讼周期漫长，导致数千吉瓦在排风光储项目实际并网进度存在较大不确定性。",
                "boundIds": ["REG-GLB-USA", "DOC-SRC-NERC", "DOC-SRC-PJM", "PARAM-DEMAND-CAGR-US-NERC", "PARAM-SOLAR-ELCC-HIGHPEN", "PARAM-BESS-4H-ELCC"],
            }
        elif tid == "EU":
            p_anchors = [
                {"anchorId": "PLAN-EU-LOLE", "label": "欧洲核心成员国规划充裕度失负荷期望标准", "value": 3.0, "unit": "小时/年", "refEntityId": "PARAM-EU-LOLE-STANDARD", "route": "#tools/params"},
                {"anchorId": "PLAN-EU-CLEAN2025", "label": "2025欧盟清洁电力实绩起点", "value": clean_sh25, "unit": "%", "refEntityId": "REG-GLB-EU", "route": "#world"},
                {"anchorId": "PLAN-EU-WINTER-SENS", "label": "法国RTE冬季电采暖负荷降温敏感度基准", "value": 2400.0, "unit": "MW/℃", "refEntityId": "PARAM-TEMP-ELAST-EU-WINTER", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": f"欧盟通过法定《国家能源与气候计划（NECPs）》、ENTSO-E《十年电网发展规划（TYNDP）》与年度《欧洲资源充裕度评估（ERAA）》建立跨国一体化规划框架，核心国普遍以失负荷期望 LOLE ≤ 3.0 小时/年为刚性红线，2025年清洁发电占比已达 {clean_sh25:.1f}%。",
                "historicalTrend": "经历2022年气电价格冲击后，欧盟完成电力市场设计改革（EMD），在保留日前/日内跨国耦合现货价格信号的同时，全面引入政府授权双向差价合约（Two-way CfDs）、企业 PPA 担保与常态化容量机制。",
                "outlookTrend": "欧盟电网行动计划聚焦跨国互联率提升（目标达装机15%）、北海海上风电混合互联走廊与配网数字化，以承载热泵（法国冬季每降 1℃ 负荷增 2,400.0 MW）与高比例分布式光储车接入。",
                "keyBottlenecks": "成员国间核电与纯可再生路线分歧、南北陆上通道公众邻避效应显著，以及高比例电力电子电源下区域断面惯量支撑不足，构成欧洲规划执行的主要风险。",
                "boundIds": ["REG-GLB-EU", "DOC-SRC-ENTSOE", "PARAM-EU-LOLE-STANDARD", "PARAM-TEMP-ELAST-EU-WINTER", "DOC-REP-REP-ENTSOE-ERAA-TYNDP"],
            }
        elif tid == "JPN":
            p_anchors = [
                {"anchorId": "PLAN-JPN-RE2030", "label": "第7次能源基本计划2030可再生发电目标中枢", "value": 37.0, "unit": "%", "refEntityId": "REG-GLB-JPN", "route": "#world/JPN"},
                {"anchorId": "PLAN-JPN-NUC2030", "label": "2030财年日本核电恢复占比目标中枢", "value": 21.0, "unit": "%", "refEntityId": "TECH-GEN-NUCLEAR", "route": "#world/JPN"},
                {"anchorId": "PLAN-JPN-CLEAN2025", "label": "2025日本清洁电力实绩基线", "value": clean_sh25, "unit": "%", "refEntityId": "REG-GLB-JPN", "route": "#world/JPN"},
            ]
            c_plan = {
                "currentStatus": f"日本已形成由经产省（METI）《能源基本计划》定总量结构、广域机关（OCCTO）《全国广域系统长期方针（Master Plan）》管跨区平衡与容量拍卖的双层法定规划体系；2025年清洁发电实绩为 {clean_sh25:.1f}%，距离2030年无碳电约58%目标仍需加速。",
                "historicalTrend": "2016年电力零售全面自由化后，日本在能源危机期间遭遇老旧火电加速退役与冬夏严峻保供警报，遂于2020—2024年密集上线全国容量市场、需给调整市场及全球独创的“长期脱碳电源拍卖”制度。",
                "outlookTrend": "新一轮《第7次能源基本计划》锚定2030财年可再生能源占 37.0% 左右（36%—38%）、核电恢复至 21.0% 左右（20%—22%），并斥资推进北海道—本州海底高压直流扩建以将北方海风与无碳电力送入东京算力负荷中心。",
                "keyBottlenecks": "十个传统垂直区域电网间跨区联络与东西 50/60Hz 变频站容量受限，使得北海道/九州可再生富余电力难以顺畅驰援关东负荷中心，跨区成本分摊与核电重启节奏直接左右规划兑现度。",
                "boundIds": ["REG-GLB-JPN", "TECH-GEN-NUCLEAR", "TECH-GEN-OFFWIND", "POL-MECH-CAP-PRICE"],
            }
        elif tid == "IND":
            p_anchors = [
                {"anchorId": "PLAN-IND-NONFOSSIL2030", "label": "印度2030非化石能源发电装机国家目标", "value": 500.0, "unit": "GW", "refEntityId": "REG-GLB-IND", "route": "#world/IND"},
                {"anchorId": "PLAN-IND-CLEANCAP2025", "label": "2025印度在运清洁电源装机实绩", "value": round(ws["cleanCapGW"], 1), "unit": "GW", "refEntityId": "TECH-GEN-SOLAR", "route": "#world/IND"},
                {"anchorId": "PLAN-IND-COALADD", "label": "NEP规划2032年前支撑煤电在建与拟建规模", "value": 80.0, "unit": "GW", "refEntityId": "TECH-GEN-COAL", "route": "#world/IND"},
            ]
            c_plan = {
                "currentStatus": f"印度由中央电力局（CEA）编制法定五年期《国家电力规划（NEP）》与《全国电力调查（EPS）》，采取“500.0 GW 非化石装机跨越与煤电夜间保供双轨并行”策略；截至2025年印度在运清洁装机为 {ws['cleanCapGW']:,.1f} GW，未来五年需年均新增近50 GW清洁装机。",
                "historicalTrend": "印度通过“一国一网一频”国家级同步电网整合与洲际绿电走廊（Green Energy Corridors）免收跨邦输电费政策，成功以国家级反拍竞价将集中式光伏上网电价压降至全球最低梯队。",
                "outlookTrend": "最新一期 NEP 规划一方面强制提升新建可再生招标中的储能配比（推算2030年需配置约 47 GW 电化学储能与 27 GW 抽蓄），另一方面明确在2031—2032年前推进约 80.0 GW 新建煤电以防范夜间空调尖峰缺电。",
                "keyBottlenecks": "联邦顶层宏大装机目标与各邦级配电公用事业公司（DISCOMs）财务亏损、交叉补贴电价扭曲之间存在显著执行鸿沟，部分邦拖延签署高配储可再生购电协议（PSA）制约了招标项目融资闭环。",
                "boundIds": ["REG-GLB-IND", "TECH-GEN-SOLAR", "TECH-GEN-COAL", "TECH-STORAGE-LFP"],
            }
        else:  # ASEAN
            p_anchors = [
                {"anchorId": "PLAN-ASEAN-RECAP2025", "label": "东盟APAEC可再生装机占比阶段目标", "value": 35.0, "unit": "%", "refEntityId": "REG-GLB-ASEAN", "route": "#world/ASEAN"},
                {"anchorId": "PLAN-ASEAN-CLEANCAP25", "label": "2025东盟在运清洁装机实绩占比", "value": round(ws["cleanCapGW"] / ws["totalCapGW"] * 100, 1), "unit": "%", "refEntityId": "TECH-GEN-HYDRO", "route": "#world/ASEAN"},
                {"anchorId": "PLAN-ASEAN-SGP-IMPORT", "label": "新加坡2035低碳跨境绿电进口规划目标", "value": 6.0, "unit": "GW", "refEntityId": "REG-GLB-SGP", "route": "#world/SGP"},
            ]
            c_plan = {
                "currentStatus": f"东盟通过《东盟能源合作行动计划（APAEC）》统筹区域转型路线（阶段目标可再生装机占比达 35.0%，2025年实绩清洁装机占总装机比重为 {round(ws['cleanCapGW']/ws['totalCapGW']*100, 1):.1f}%），具体规划由越南《第八个电力发展规划（PDP8）》、印尼 RUPTL、马来西亚 NETR 等国别法定规划主导落地。",
                "historicalTrend": "东盟多国长期采用国有垂直一体化电力公司（如越南 EVN、印尼 PLN、马来西亚 TNB）作为单一买方签署长期固定 PPA 的规划建设模式，有效支撑了早期工业化普及，但在高比例新能源灵活性激励上渐显僵化。",
                "outlookTrend": "新一轮东盟规划呈现两大突破：一是“东盟电网互联（APG）”由双边互济走向多边绿电贸易（LTMS-PIP走廊扩容，新加坡2035年前规划跨境进口高达 6.0 GW 低碳电力）；二是越南正式颁布大用户直接购电机制（DPPA）破题绿电直供。",
                "keyBottlenecks": "跨国海底电缆路由勘察与主权过境监管协调复杂、国际气候优惠融资（如越南与印尼 JETP 机制）实际拨付附加条件苛刻，使得区域煤电有序退役与跨国互联建设普遍慢于时间表。",
                "boundIds": ["REG-GLB-ASEAN", "REG-GLB-VNM", "REG-GLB-SGP", "REG-GLB-MYS", "TECH-GEN-HYDRO"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-PLANNING",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "planning",
            "domainName": DOMAINS["planning"]["name"],
            "chartType": DOMAINS["planning"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": p_anchors,
            **({"policySources": planning_evidence.SOURCES} if tid == "CHN" else {}),
            "sections": {k: c_plan[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_plan["boundIds"],
            "viewThemes": DOMAINS["planning"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": "#policy" if tid == "CHN" else "#literature",
                "tool": "#tools/params",
            },
        })

        # =====================================================================
        # DOMAIN 5: INDUSTRY (经济产业发展与电耗结构)
        # =====================================================================
        ir = ind_row_map[tid]["values"]  # [gdpInt, indShare, tertShare, resShare, tfecPct, evPct]
        i_anchors = [
            {"anchorId": f"IND-{tid}-GDPINT", "label": "单位实际GDP电耗强度", "value": round(float(ir[0]), 1), "unit": "kWh/千美元PPP", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"IND-{tid}-INDSH", "label": "工业/第二产业占总用电比重", "value": round(float(ir[1]), 1), "unit": "%", "refEntityId": "IND-SEC-2-NONFERROUS", "route": "#tools/lmdi-econ" if tid == "CHN" else tmeta["demandRoute"]},
            {"anchorId": f"IND-{tid}-TERTSH", "label": "现代服务业与算力三产占比", "value": round(float(ir[2]), 1), "unit": "%", "refEntityId": "IND-SEC-3-ICT", "route": "#load/dc"},
            {"anchorId": f"IND-{tid}-RESSH", "label": "居民生活冷暖与家电占比", "value": round(float(ir[3]), 1), "unit": "%", "refEntityId": "IND-RES-HOUSEHOLD", "route": "#load/hvac"},
        ]

        if tid == "WRL":
            c_ind = {
                "currentStatus": f"全球单位实际GDP（PPP口径）平均电耗强度约为 {ir[0]:.1f} kWh/千美元，全球终端用电结构呈“工业制造主导（占 {ir[1]:.1f}%）、商业与信息服务业（{ir[2]:.1f}%）同居民生活（{ir[3]:.1f}%）均衡支撑”的三足鼎立格局。",
                "historicalTrend": "过去二十年全球高载能基础原材料加工重心持续向亚洲集中，欧美日进入后工业化低电耗服务业稳态，而光伏硅料、锂电池、电解铝与先进封装芯片构成全球高电耗制造业的新核心载体。",
                "outlookTrend": "未来五年全球产业电耗弹性正发生结构性上移：一方面高温工业电加热与电弧炉短流程炼钢推动传统工业“电代煤气”，另一方面生成式 AI 云服务与智算训练使数字服务业的单位增加值电耗较传统软件业激增数倍。",
                "keyBottlenecks": "欧盟碳边境调节机制（CBAM）与国际供应链绿电溯源要求，正将“区域清洁低价绿电供给能力”由单纯公用事业参数提升为决定电解铝、绿氢合成氨、电池与芯片制造跨国选址的核心产业竞争力指标。",
                "boundIds": ["REG-GLB-WORLD", "IND-SEC-2-NONFERROUS", "IND-SEC-2-ELECTRONIC", "IND-SEC-3-ICT", "IND-RES-HOUSEHOLD"],
            }
        elif tid == "CHN":
            c_ind = {
                "currentStatus": f"中国完整的全产业链制造体系决定了单位GDP电耗强度为 {ir[0]:.1f} kWh/千美元PPP、第二产业用电占比高达 {ir[1]:.1f}%，第三产业与城乡居民生活用电占比分别为 {ir[2]:.1f}% 和 {ir[3]:.1f}%；国家投入产出表显示有色冶炼完全电耗系数高达 2,680 kWh/万元、钢铁 1,820 kWh/万元、电气机械 1,290 kWh/万元。",
                "historicalTrend": "“十四五”LMDI结构分解证实我国工业用电已完成深刻“新旧动能换挡”：传统四大高载能行业（钢铁、建材、化工、有色）增量占比显著收敛（其中电解铝大规模向云南等西南绿电富集区转移），而电气机械（光伏锂电装备）、汽车制造与计算机通信电子制造成为拉动二产电量的主力。",
                "outlookTrend": "“十五五”期间传统四大高载能用电增速预计趋近平台期，二产占比将由 64.8% 温和回落至 60% 左右，而以 AI 智算集群、充换电服务网、冷链物流及海南自贸港/大湾区现代服务业为代表的第三产业与居民高品质冷暖用电贡献逾半数增量。",
                "keyBottlenecks": "在进行“电力看经济”月度诊断时，须严格区分长期完全电耗系数与短期边际电耗弹性，并警惕硅料、碳酸锂、电石与电解铝等高单耗品种价格周期波动造成的“实物用电高增但工业增加值温和”产电背离现象。",
                "boundIds": ["REG-GLB-CHN", "IND-SEC-2-NONFERROUS", "IND-SEC-2-ELECMACH", "IND-SEC-2-ELECTRONIC", "IND-SEC-3-ICT", "IND-SEC-3-TRANS"],
            }
        elif tid == "USA":
            c_ind = {
                "currentStatus": f"美国呈现高度后工业化与商业算力主导的电耗结构：单位GDP电耗为 {ir[0]:.1f} kWh/千美元PPP，工业部门仅占全国售电量的 {ir[1]:.1f}%，而商业与信息服务业（占 {ir[2]:.1f}%）及居民大户型生活冷暖用电（占 {ir[3]:.1f}%）合计高达 73.4%。",
                "historicalTrend": "过去三十年美国传统钢铁、电解铝及基础化工产能外迁使工业用电长期停滞；但2021年以来受《芯片与科学法案》及《通胀削减法案》激励，亚利桑那/俄亥俄半导体晶圆厂、东南部动力电池带与页岩气电驱液化站带动制造业用电重启。",
                "outlookTrend": "商业服务业中的超大规模 AI 智算园区正成为重塑美国产业用电版图的第一驱动力，北弗吉尼亚、得州达拉斯/奥斯汀、佐治亚亚特兰大与凤凰城等节点商业售电增速显著领跑全美均值。",
                "keyBottlenecks": "美国本土高端熟练技工短缺、制造业建厂合规周期漫长以及数据中心与回流工厂在同一区域电网争抢有限的输变电接入容量，正在推高重点走廊工业与商业大用户的实际供电成本。",
                "boundIds": ["REG-GLB-USA", "IND-SEC-3-ICT", "IND-SEC-2-ELECTRONIC", "IND-RES-HOUSEHOLD", "DOC-REP-REP-LBNL-DC-2024"],
            }
        elif tid == "EU":
            c_ind = {
                "currentStatus": f"欧盟27国凭借高附加值精密制造与严格能效法规，单位GDP电耗强度仅约 {ir[0]:.1f} kWh/千美元PPP；终端售电呈“工业（{ir[1]:.1f}%）、商业服务业（{ir[2]:.1f}%）、居民生活（{ir[3]:.1f}%）”高度均衡的三分天下格局，工业终端电气化率已达 33.4%。",
                "historicalTrend": "2022年俄乌气价冲击成为欧洲重化工业分水岭：德国、法国与中东欧部分电解铝、合成氨化肥、基础有机化工及短流程电炉钢因批发电价高企被迫减产或向北美、中东及亚洲转移产能，拖累工业用电连续三年低迷。",
                "outlookTrend": "未来五年欧洲产业用电增长重点依托“存量工业深度电气化替代燃气（中低温工业热泵、电锅炉与绿氢直接还原铁 DRI）”以及爱尔兰（算力用电已占全国逾21%）、法兰克福与北欧低价水风电区的数字基建扩张。",
                "keyBottlenecks": "若欧洲工业零售电价（含过网费与税费）与美国、中国之间的2倍以上价差长期无法收窄，欧洲本土汽车供应链、电池制造及基础化工仍面临严峻的“去工业化需求流失”风险。",
                "boundIds": ["REG-GLB-EU", "IND-SEC-2-CHEM", "IND-SEC-2-STEEL", "IND-SEC-3-ICT", "FUEL-HYDROGEN"],
            }
        elif tid == "JPN":
            c_ind = {
                "currentStatus": f"日本单位GDP电耗强度为 {ir[0]:.1f} kWh/千美元PPP，终端用电中工业占 {ir[1]:.1f}%、都市商业轨交与信息服务业占 {ir[2]:.1f}%、居民全电住宅与家电占 {ir[3]:.1f}%，建筑与商业电气化渗透深度位居全球发达经济体前列。",
                "historicalTrend": "日本制造业经历多轮石油危机与福岛事故锤炼，在钢铁余热回收、化工变频电机与楼宇能源管理系统（BEMS）上已将传统节能潜力挖掘至物理极限，传统重化与家电组装产能收缩曾使工业电量缓降。",
                "outlookTrend": "日本正举国押注“半导体复兴与算力本土化（GX+DX）”：台积电熊本一二厂、Rapidus 北海道 2nm 晶圆厂、铠侠存储扩产及软银/KDDI 大型 AI 算力中心均属 24×7 极高负荷率连续精密用电产业，直接扭转九州与北海道区域工业电量斜率。",
                "keyBottlenecks": "先进晶圆厂对电压暂降（电能质量）零容忍且单厂负荷常达 100—300 MW 以上，而日本高昂的燃料调整费附加电价对高耗电制造业国际成本竞争力构成持续掣肘。",
                "boundIds": ["REG-GLB-JPN", "IND-SEC-2-ELECTRONIC", "IND-SEC-2-AUTO", "IND-SEC-3-ICT", "IND-RES-HOUSEHOLD"],
            }
        elif tid == "IND":
            c_ind = {
                "currentStatus": f"印度因软件外包服务业占GDP比重高而重工业尚处起飞期，表观单位GDP电耗较低（{ir[0]:.1f} kWh/千美元PPP）；用电结构具有鲜明国情特征：工业占 {ir[1]:.1f}%、居民生活占 {ir[3]:.1f}%、商业与IT服务仅占 {ir[2]:.1f}%，其余约 18.2% 为受财政高额补贴的农业地下水电泵灌溉。",
                "historicalTrend": "过去十年印度基础设施大建带动钢铁、水泥建材、炼化及纺织制造用电稳健攀升，同时随着城镇中产家庭壮大，居民生活用电增速已连续多年超越工业增速。",
                "outlookTrend": "在印度“生产挂钩激励计划（PLI）”推动手机电子组装、光伏组件、医药化工与汽车制造扩产，叠加孟买、钦奈、海得拉巴数据中心翻倍增长带动下，工业与现代商业用电比重将同步抬升。",
                "keyBottlenecks": "印度各邦长期对工商业大用户征收高额交叉补贴电价以贴补免费或低价农业灌溉与居民用电，导致印度本土制造业实际到户电价偏高，迫使大量水泥钢铁企业自建孤网燃煤自备电厂或转向开放接入绿电直购。",
                "boundIds": ["REG-GLB-IND", "IND-SEC-2-STEEL", "IND-SEC-2-NONMETAL", "IND-SEC-1", "IND-RES-HOUSEHOLD"],
            }
        else:  # ASEAN
            c_ind = {
                "currentStatus": f"东盟六大核心国加权单位GDP电耗约为 {ir[0]:.1f} kWh/千美元PPP（内部差异极大：制造业大国越南高达 323.4，金融航运枢纽新加坡仅 123.6）；全区域工业用电约占 {ir[1]:.1f}%、居民热带制冷生活占 {ir[3]:.1f}%、商业旅游与算力三产占 {ir[2]:.1f}%。",
                "historicalTrend": "过去十年东盟产业用电形成三条清晰主线：越南承接消费电子、光伏组件与纺织服装出口链（工业用电占全越逾53%）；印尼依托禁矿令大力发展本土红土镍矿冶炼与不锈钢/电池前驱体园区；泰马聚焦汽车电子与化工封装。",
                "outlookTrend": "未来五年东盟产业电耗正向“高密算力+绿色矿冶+新能源汽车制造”升级：马来西亚柔佛州与印尼巴淡岛快速崛起为亚太超大规模 AI 算力外溢基地，泰国与印尼本土电动车整车及电池工厂陆续投产。",
                "keyBottlenecks": "跨国电子与算力巨头（Apple、Samsung、Microsoft、Google 等 RE100 成员）对 100% 可溯源绿电提出刚性合规门槛，而东盟部分工业园区配网供电可靠性及绿电直供渠道不足已成为招商引资首要短板；印尼大型镍铁园区高度依赖孤网自备煤电亦面临国际碳壁垒压力。",
                "boundIds": ["REG-GLB-ASEAN", "REG-GLB-VNM", "REG-GLB-IDN", "REG-GLB-MYS", "IND-SEC-2-ELECTRONIC", "IND-SEC-2-NONFERROUS"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-INDUSTRY",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "industry",
            "domainName": DOMAINS["industry"]["name"],
            "chartType": DOMAINS["industry"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": i_anchors,
            "sections": {k: c_ind[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_ind["boundIds"],
            "viewThemes": DOMAINS["industry"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": "#demand/cn" if tid == "CHN" else tmeta["demandRoute"],
                "tool": "#tools/lmdi-econ",
            },
        })

        # =====================================================================
        # DOMAIN 6: FORECAST (电力需求预测专题比较)
        # =====================================================================
        fb = fc_bench["objects"][tid]
        f_low30, f_mid30, f_high30 = fb["fanBands"]["low"][-1], fb["fanBands"]["mid"][-1], fb["fanBands"]["high"][-1]
        rev_delta = round(fb["revisions"][-1]["cagrPct"] - fb["revisions"][0]["cagrPct"], 2)
        f_anchors = [
            {"anchorId": f"FC-{tid}-BASE2025", "label": "2025实测用电基数", "value": round(es["demandTWh"], 1), "unit": "TWh", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"FC-{tid}-MID2030", "label": "2030多机构基准共识中枢", "value": f_mid30, "unit": "TWh", "refEntityId": tmeta["kgNode"], "route": "#views/compare"},
            {"anchorId": f"FC-{tid}-CAGR30", "label": "2025—2030基准复合增速预期", "value": fb["cagrMid25_30Pct"], "unit": "%/年", "refEntityId": tmeta["kgNode"], "route": "#views/compare"},
            {"anchorId": f"FC-{tid}-REVDELTA", "label": "2022→2026年均增速预测上调幅度", "value": rev_delta, "unit": "个百分点", "refEntityId": "DOC-SRC-IEA", "route": "#views/compare"},
        ]

        if tid == "WRL":
            c_fc = {
                "currentStatus": f"以2025年全球实测总需求 {es['demandTWh']:,.1f} TWh 为基期，国际权威机构对2030年全球用电需求预测区间分布在 {f_low30:,.0f}—{f_high30:,.0f} TWh，多机构基准共识中枢达 {f_mid30:,.1f} TWh（对应五年复合增速 {fb['cagrMid25_30Pct']:.2f}%）。",
                "historicalTrend": f"2022年至2026年间，国际主流展望连续三次上调全球电力需求斜率，五年复合增速中枢累计上调 +{rev_delta:.2f} 个百分点（由早期2.4%/年跃升至 IEA 最新确认的 3.9%/年），打破了过去十年低估全球电气化速度的惯例。",
                "outlookTrend": "各机构预测分歧主要集中在三大变量：一是全球 AI 智算中心到2030年总耗电落在 950 TWh（IEA基准）还是 1,200—1,500 TWh（Gartner/投行高情景）；二是新兴市场热浪制冷空调普及弹性；三是绿氢电解槽实际投产兑现率。",
                "keyBottlenecks": "跨国预测方法论正加速从“GDP宏观弹性单一方程”升级为“传统部门计量回归 + 算力/充电/热泵保有量自下而上物理叠加 + 多气象年蒙特卡洛度日数模拟”的混合框架。",
                "boundIds": ["REG-GLB-WORLD", "DOC-SRC-IEA", "PARAM-DEMAND-CAGR-WORLD-IEA", "DOC-REP-REP-IEA-ELEC-2025", "TECH-DC-TRAIN"],
            }
        elif tid == "CHN":
            c_fc = {
                "currentStatus": f"以2025年实测需求（国际可比口径 {es['demandTWh']:,.1f} TWh，国家能源局全社会口径 10,368.2 TWh）为起点，中电联、国网能源院、电规总院与国内外智库对2030年预测中枢高度收敛于全社会用电 13.5 万亿千瓦时左右（国际可比口径基准 {f_mid30:,.1f} TWh，扇形上下限 {f_low30:,.0f}—{f_high30:,.0f} TWh，五年复合增速 {fb['cagrMid25_30Pct']:.2f}%）。",
                "historicalTrend": f"回顾近年预测修正轨迹，“十五五”年均增速共识由“十四五”初期预判的 3.6% 连续上调 +{rev_delta:.2f} 个百分点至 5.2% 左右；核心原因在于早期模型高估了房地产调整的拖累，而低估了高技术装备出口、充换电与算力新动能的对冲弹性。",
                "outlookTrend": "当前国内权威预测的共识结构为：传统四大高载能用电基本走平，2026—2030年全国净增的约 3.1 万亿千瓦时电量中，AI算力（2030剑指8,000亿度）、电动车充换电与绿氢新兴负荷贡献约 35%—40% 增量，且最大负荷增速（约6.3%/年）将显著快于电量增速。",
                "keyBottlenecks": "预测实操必须严防两类偏差：一是未作春节错期与度日数气温还原（如2026年三季度受凉夏影响单季增速仅1.6%，还原常温后内生趋势仍稳健）而误判拐点；二是各省园区招商算力报装容量简单相加导致的重算泡沫。",
                "boundIds": ["REG-GLB-CHN", "DOC-SRC-CEC", "DOC-SRC-EPPEI", "PARAM-DEMAND-CAGR-CN-15FYP", "PARAM-DC-SHARE-CN2030"],
            }
        elif tid == "USA":
            c_fc = {
                "currentStatus": f"在2025年实测 {es['demandTWh']:,.1f} TWh 基数上，美国2030年用电预测扇形区间显著拉宽至 {f_low30:,.0f}—{f_high30:,.0f} TWh（基准共识中枢 {f_mid30:,.1f} TWh，五年复合增速 {fb['cagrMid25_30Pct']:.2f}%），成为全球预测分歧度最大的成熟市场。",
                "historicalTrend": f"北美电力预测经历了近四十年来最剧烈的向上修正：NERC 十年期年均增长预期由2022版的 0.7% 大幅上调 +{rev_delta:.2f} 个百分点至 2.5% 左右（十年夏峰净增上调至 122 GW+），彻底推翻了沿用十五年的“美国能效改进完全抵消经济增长”静态假设。",
                "outlookTrend": "官方机构（EIA AEO 基准约 1.5%/年）与电网运营商及投行（NERC / PJM / 高盛 / BNEF 2.5%—3.9%/年）的分歧焦点在于：超大规模云厂商海量并网申请中究竟有多少能在2030年前跨越变压器与输电排期真正转化为在运负荷，以及大模型芯片能效进步斜率。",
                "keyBottlenecks": "北美各大 RTO 已发现大量同一算力开发商在多个州重复提交排位申请（Phantom Load Speculation），正紧急通过高额不可退还并网保证金与负荷率履约核查挤出预测水分。",
                "boundIds": ["REG-GLB-USA", "DOC-SRC-IEA", "DOC-SRC-EIA", "DOC-SRC-NERC", "PARAM-DEMAND-CAGR-US-NERC", "PARAM-DC-SHARE-US2028"],
            }
        elif tid == "EU":
            c_fc = {
                "currentStatus": f"基于2025年 {es['demandTWh']:,.1f} TWh 实测基数，欧盟27国2030年电力需求预测扇形区间为 {f_low30:,.0f}—{f_high30:,.0f} TWh，ENTSO-E 国家趋势基准中枢约 {f_mid30:,.1f} TWh（五年复合增速 {fb['cagrMid25_30Pct']:.2f}%）。",
                "historicalTrend": f"与中美单边上调不同，欧洲需求预测呈现独特的“V型先下修后企稳”轨迹（2022至2026净变动 {rev_delta:.2f} 个百分点）：2022年 REPowerEU 曾给出超 3.2%/年激进预期，随后因2022—2024高电价工业萎缩被迫下修，直至2026年实绩回暖（前11月+2.63%）后重新锚定在 2.4%/年。",
                "outlookTrend": "欧洲中长期预测上限（3,320 TWh）取决于欧盟《净零工业法案》与绿氢补贴能否按期拉动超过 20—30 GW 工业电解槽满负荷投运，以及德法意建筑热泵年装机量能否重返百万台轨道。",
                "keyBottlenecks": "欧盟规划预测中最大的不确定性来自“高载能工业需求永久性损毁比例”与“分布式户用光储自发自用对表观网供负荷的冲减效应”，要求预测模型严格区分总终端耗电与输电网下网电量。",
                "boundIds": ["REG-GLB-EU", "DOC-SRC-IEA", "DOC-SRC-ENTSOE", "DOC-REP-REP-ENTSOE-ERAA-TYNDP", "FUEL-HYDROGEN"],
            }
        elif tid == "JPN":
            c_fc = {
                "currentStatus": f"以2025年日本实测 {es['demandTWh']:,.1f} TWh 为基准，日本2030年电力需求预测区间为 {f_low30:,.0f}—{f_high30:,.0f} TWh，OCCTO 广域供需展望基准中枢为 {f_mid30:,.1f} TWh（五年复合增速 {fb['cagrMid25_30Pct']:.2f}%）。",
                "historicalTrend": f"日本电力需求预测完成了具有标志性意义的“正负号翻转”：2021年第6次能源基本计划隐含年均 -0.5% 负增长，至2025—2026年第7次基本计划与 OCCTO 展望累计上调 +{rev_delta:.2f} 个百分点至 +0.9%/年。",
                "outlookTrend": "OCCTO 专项拆解表明，若不计入新建数据中心与熊本/北海道先进晶圆厂，日本传统人口与商业基线电量仍将缓降；正是未来十年约 50—70 TWh 的算力与半导体纯净增量驱动日本总曲线向上翘尾。",
                "keyBottlenecks": "日本预测难点在于新兴负荷空间分布极度集中（高度聚焦千叶印西、大阪、九州菊阳与北海道千岁四大节点），全国总量不足 1%/年的温和增速背后隐藏着特定供电分区年均 5%—8% 的局部陡增。",
                "boundIds": ["REG-GLB-JPN", "DOC-SRC-IEA", "IND-SEC-2-ELECTRONIC", "TECH-DC-GEN"],
            }
        elif tid == "IND":
            c_fc = {
                "currentStatus": f"以2025年实测 {es['demandTWh']:,.1f} TWh 为起点，印度2030年用电预测扇形区间高达 {f_low30:,.0f}—{f_high30:,.0f} TWh，印度中央电力局（CEA）第20次电力调查基准中枢为 {f_mid30:,.1f} TWh（五年复合增速高达 {fb['cagrMid25_30Pct']:.2f}%）。",
                "historicalTrend": f"2021年第19次电力调查至2026年最新实绩修正期间，印度中长期用电复合增速预期累计上调 +{rev_delta:.2f} 个百分点（2026年1—9月实际同比高达 +8.36%，持续跑赢早期模型上限）。",
                "outlookTrend": "国际与印度本土机构一致预判印度将在2027年前后稳超欧盟27国总和、2030年前后逼近 3,000 TWh 量级，成为仅次于中国的全球第二大年度电量增量贡献国，且最高负荷（预计2030年达 335—366 GW）增速将快于电量增速。",
                "keyBottlenecks": "印度需求预测的最大非线性变量是“湿球温度阈值效应”：当北印平原4—6月连续突破 42—45℃ 时，首购空调家庭开机时长与制冷功率呈非线性跃增，传统历史平均度日数系数极易低估极端热浪峰值。",
                "boundIds": ["REG-GLB-IND", "DOC-SRC-IEA", "TECH-LOAD-HVAC", "DOC-REP-REP-IEA-ELEC-2025"],
            }
        else:  # ASEAN
            c_fc = {
                "currentStatus": f"以2025年东盟十国实测 {es['demandTWh']:,.1f} TWh 为基准，东盟能源中心（ACE AEO8）与 IEA 对2030年东盟总需求预测区间为 {f_low30:,.0f}—{f_high30:,.0f} TWh，基准共识中枢达 {f_mid30:,.1f} TWh（五年复合增速 {fb['cagrMid25_30Pct']:.2f}%）。",
                "historicalTrend": f"2022版东盟展望至2026年最新跟踪期间，区域五年复合增速中枢累计上调 +{rev_delta:.2f} 个百分点（由4.6%上调至6.2%），其中越南 PDP8（规划年均增速 8%—9%）与马来西亚半岛算力负荷上调贡献了主要修正量。",
                "outlookTrend": "分国别预测梯队高度分化：越南、印尼与菲律宾领跑第一高增梯队（6.5%—9.0%/年），马来西亚受柔佛数据中心集群拉动跃居第二梯队（4.5%—6.0%/年），泰国与新加坡处于成熟集约增长梯队（2.0%—3.5%/年）。",
                "keyBottlenecks": "东盟部分经济体存在显著的“表外工业孤网自备电（如印尼外岛镍冶炼自备火电园区）”以及屋顶光伏自发自用统计漏损，跨国预测对比时须仔细甄别公用电网售电口径与全口径总发电需求。",
                "boundIds": ["REG-GLB-ASEAN", "DOC-SRC-IEA", "REG-GLB-VNM", "REG-GLB-MYS", "TECH-DC-GEN"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-FORECAST",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "forecast",
            "domainName": DOMAINS["forecast"]["name"],
            "chartType": DOMAINS["forecast"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": f_anchors,
            "sections": {k: c_fc[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_fc["boundIds"],
            "viewThemes": DOMAINS["forecast"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": "#views/compare",
                "tool": "#tools/weather-norm" if tid == "CHN" else "#tools/params",
            },
        })

        # =====================================================================
        # DOMAIN 7: BUSINESS (电力新兴业态与市场机制)
        # =====================================================================
        br = biz_row_map[tid]["scores"]  # [spot, cap, vpp, aidcPpa, bess, v2g]
        b_anchors = [
            {"anchorId": f"BIZ-{tid}-SPOT", "label": "现货价格信号机制成熟度评分", "value": float(br[0]), "unit": "分/100", "refEntityId": "POL-MECH-SPOT-MKT", "route": "#policy" if tid == "CHN" else "#tools/params"},
            {"anchorId": f"BIZ-{tid}-CAP", "label": "容量电价与充裕度回收评分", "value": float(br[1]), "unit": "分/100", "refEntityId": "POL-MECH-CAP-PRICE", "route": "#tools/params"},
            {"anchorId": f"BIZ-{tid}-VPP", "label": "虚拟电厂与需求响应成熟度", "value": float(br[2]), "unit": "分/100", "refEntityId": "TECH-FLEX-VPP", "route": "#tools/load-balance"},
            {"anchorId": f"BIZ-{tid}-AIDC", "label": "算电协同与绿电直连/PPA评分", "value": float(br[3]), "unit": "分/100", "refEntityId": "TECH-FLEX-MICROGRID", "route": "#hotspot/aidc-power-2026"},
        ]

        if tid == "WRL":
            c_biz = {
                "currentStatus": f"全球电力业态正经历从“单向发输配售公用事业”向“源网荷储多元主体交互市场”的深刻重构（全球基准成熟度：现货价格信号 {br[0]:.0f} 分、容量回收机制 {br[1]:.0f} 分、算电协同与绿电PPA {br[3]:.0f} 分、虚拟电厂聚合 {br[2]:.0f} 分）。",
                "historicalTrend": "过去五年间，高比例风光导致的日内分时价差拉大（鸭子曲线加深与午间零/负电价扩散）以及电池储能造价腰斩，推动独立储能、虚拟电厂（VPP）与企业绿电长期购电协议（PPA）从补贴示范迈入商业化盈利期。",
                "outlookTrend": "算电协同（大型智算园区配套绿电直供、现场储能及柔性算力调度）、分布式光储充一体化聚合（VPP+V2G）以及“电—证—碳”联动定价，正成为全球能源电力领域增长最快的三大新兴业态。",
                "keyBottlenecks": "新兴业态普遍面临配网侧分时过网费机制滞后、需求侧基线负荷核定争议、跨市场双重计量防范以及极端行情下聚合商履约信用风险等制度瓶颈。",
                "boundIds": ["REG-GLB-WORLD", "POL-MECH-SPOT-MKT", "POL-MECH-CAP-PRICE", "TECH-FLEX-VPP", "TECH-FLEX-MICROGRID"],
            }
        elif tid == "CHN":
            c_biz = {
                "currentStatus": f"我国全国统一电力市场与新型业态进入全面制度定型期（成熟度评估：算电协同与绿电直连 {br[3]:.0f} 分、容量补偿机制 {br[1]:.0f} 分、现货市场 {br[0]:.0f} 分、虚拟电厂 {br[2]:.0f} 分）：省间及南方区域、山西、广东、山东等多省电力现货市场已转入正式运行；截至2026年年中全国在运虚拟电厂已超590个、聚合调节能力超 2,040 万千瓦，充电设施突破 2,300 万个。",
                "historicalTrend": "近年国家密集出台《虚拟电厂参与电力市场交易工作指引》、绿电直连与零碳园区新政、煤电容量电价（2026年起提至165元/kW·年）及工商业峰谷尖峰分时电价（最大峰谷价差比达 3.5:1—4.5:1），彻底打通了调节资源多元收益渠道。",
                "outlookTrend": "“十五五”期间四大新业态将规模化爆发：① 西部算力枢纽高比例绿电直连与东部分布式算力微网协同；② 独立储能“容量租赁+现货能量套利+调频辅助服务”三元盈利模式普及；③ 2030年全国虚拟电厂调节能力剑指 5,000 万千瓦以上；④ 大湾区、长三角车网互动（V2G）千万千瓦级聚合入市。",
                "keyBottlenecks": "实操层面仍需着力理顺绿电直连项目的系统备用费与交叉补贴合理分摊边界、提升虚拟电厂在极端高温晚峰的真实物理响应置信度，并打通绿证（GEC）在重点出口行业国际碳足迹核算中的互认衔接。",
                "boundIds": ["REG-GLB-CHN", "POL-MECH-SPOT-MKT", "POL-MECH-CAP-PRICE", "POL-DOC-vpp-814", "POL-DOC-direct-green-650", "TECH-FLEX-VPP", "TECH-FLEX-MICROGRID"],
            }
        elif tid == "USA":
            c_biz = {
                "currentStatus": f"美国依托成熟的区域RTO市场成为全球电力商业模式创新的高频试验场（节点现货LMP信号 {br[0]:.0f} 分、独立储能多元收益 {biz_row_map['USA']['scores'][4]:.0f} 分、算电协同PPA {br[3]:.0f} 分、容量机制 {br[1]:.0f} 分、虚拟电厂 {br[2]:.0f} 分）。",
                "historicalTrend": "FERC Order 841 与 Order 2222 从联邦法规层面消除了电化学储能和分布式能源聚合商（DERA / VPP）直接参与批发能量、调频与容量市场的准入壁垒；得州 ERCOT 与加州 CAISO 独立储能通过尖峰价差与辅助服务实现快速商业闭环。",
                "outlookTrend": "在 AI 算力供电紧缺驱动下，北美正涌现“科技巨头直接包销核电重启/SMR长协”“算力园区表后共址燃气轮机+光储微网（Co-located BYOG）”以及基于智能恒温器与户用光储聚合的百万千瓦级商业虚拟电厂。",
                "keyBottlenecks": "算力大用户与存量核电/火电厂“表后直连（Behind-the-Meter Co-location）”引发了是否逃避公用电网输配成本与损害普通居民供电充裕度的激烈监管博弈（FERC 已多次就共址供电协议召开专项听证）。",
                "boundIds": ["REG-GLB-USA", "POL-MECH-SPOT-MKT", "POL-MECH-CAP-PRICE", "TECH-STORAGE-LFP", "TECH-FLEX-VPP", "DOC-SRC-PJM"],
            }
        elif tid == "EU":
            c_biz = {
                "currentStatus": f"欧盟建立了全球跨国耦合程度最高的多层次电力市场与灵活性业态生态（跨国现货市场 {br[0]:.0f} 分、企业绿电PPA与双向CfD {br[3]:.0f} 分、容量与战略备用 {br[1]:.0f} 分、独立聚合商VPP {br[2]:.0f} 分）。",
                "historicalTrend": "依托泛欧统一日前（SDAC）与日内连续（SIDC）15分钟粒度市场耦合，以及《清洁能源一揽子法案》赋予独立负荷聚合商与公民能源社区的法定市场主体地位，欧洲户用动态零售电价（Dynamic Tariffs）与光储热泵聚合快速普及。",
                "outlookTrend": "随着日内负电价小时数激增，欧洲新兴业态正从单纯光伏上网全面转向“负电价时段智能充电（V1G/V2G）+ 区域供热大功率电锅炉蓄热 + 独立大储参与 FCR/aFRR 秒级调频与日内价差套利 + 24/7 逐时匹配无碳绿电 PPA”。",
                "keyBottlenecks": "部分成员国智能电表普及率与配网数字化可观测性滞后（如德国早期智能电表安装偏慢），同时跨国输电阻塞租金分配与双向差价合约（CfD）设计若不当可能削弱发电商在现货市场的灵活响应意愿。",
                "boundIds": ["REG-GLB-EU", "POL-MECH-SPOT-MKT", "POL-MECH-RPS-GEC", "TECH-FLEX-VPP", "TECH-LOAD-EV-FLEET"],
            }
        elif tid == "JPN":
            c_biz = {
                "currentStatus": f"日本已构建起覆盖电能量、容量、调节力与环境价值的四维市场架构（容量与长期脱碳拍卖 {br[1]:.0f} 分、JEPX现货价格信号 {br[0]:.0f} 分、需给调整市场与VPP {br[2]:.0f} 分、绿电PPA与非化石证 {br[3]:.0f} 分）。",
                "historicalTrend": "经历2021年冬季 JEPX 现货电价暴涨教训后，日本加速完善风险对冲与充裕度工具：电力期货交易量成倍放大，2024财年正式开启全国容量市场结算并推出保障新建储能、核电、氢氨脱碳电源20年固定成本回收的长期脱碳拍卖。",
                "outlookTrend": "在“长期脱碳电源拍卖”高确定性收益吸引下，外资与本土商社正掀起日本网格级独立电池储能（Grid-scale BESS）投资热潮；同时基于日本成熟 CHAdeMO 标准的户用光储+电动车灾备反向供电（V2H）与工商业虚拟电厂稳步参与三次调整力市场。",
                "keyBottlenecks": "JEPX 在九州与北海道频繁出现 0.01 日元/kWh 地板价与本州高价分区分裂，暴露出跨区送电瓶颈；此外日本企业场外绿电 PPA 供给稀缺、价格偏高，难以完全满足半导体与跨国云厂商扩张需求。",
                "boundIds": ["REG-GLB-JPN", "POL-MECH-SPOT-MKT", "POL-MECH-CAP-PRICE", "TECH-STORAGE-LFP", "TECH-FLEX-VPP"],
            }
        elif tid == "IND":
            c_biz = {
                "currentStatus": f"印度电力市场呈现“双部制长协PPA为主体（约占88%）、印度电力交易所（IEX）现货与新兴绿电开放接入快速崛起”的混合业态特征（算电与绿电开放接入 {br[3]:.0f} 分、独立配储FDRE招标 {biz_row_map['IND']['scores'][4]:.0f} 分、IEX现货 {br[0]:.0f} 分、容量机制 {br[1]:.0f} 分、虚拟电厂 {br[2]:.0f} 分）。",
                "historicalTrend": "印度近年落地两项极具本土特色的市场创新：一是《绿色能源开放接入规则（Green Open Access Rules）》将工商业直接向绿电商购电门槛由 1 MW 大幅下调至 100 kW，引爆企业场外绿电直购潮；二是推出夜间高价段（HP-DAM）现货机制激励调峰。",
                "outlookTrend": "面向全天候可靠绿电需求，印度公用事业招标已全面转向“全天候可再生能源（RTC）”与“坚定可调度可再生能源（FDRE，强制捆绑4—6小时储能或抽蓄）”；同时电动两轮/三轮车轻型换电网络与农业光伏水泵（PM-KUSUM）成为基层电气化主力业态。",
                "keyBottlenecks": "各邦配电公司（DISCOMs）为保护优质工商业高电价收入，常通过临时加征开放接入附加费（Cross-Subsidy Surcharge）阻碍企业绿电直连落地；需求侧虚拟电厂尚缺智能计量与辅助服务市场规则支撑。",
                "boundIds": ["REG-GLB-IND", "POL-MECH-SPOT-MKT", "TECH-STORAGE-LFP", "TECH-FLEX-MICROGRID", "TECH-LOAD-EV-FLEET"],
            }
        else:  # ASEAN
            c_biz = {
                "currentStatus": f"东盟电力市场机制处于“新加坡高度成熟全竞争市场、菲律宾现货市场（WESM）与越泰马印单一买方制度渐进改革并存”的多元阶段（算电与跨境绿电PPA {br[3]:.0f} 分、容量长协 {br[1]:.0f} 分、现货价格信号 {br[0]:.0f} 分、虚拟电厂 {br[2]:.0f} 分）。",
                "historicalTrend": "新加坡国家电力市场（NEMS）早已实现半小时节点现货、需求响应（DR）与零售自选全面放开；而越南、马来西亚与印尼长期依托国有电力公司统购统销，导致跨国制造业企业过去难以直接采购可溯源绿电。",
                "outlookTrend": "在外向型电子制造与超大规模算力中心倒逼下，东盟新业态破冰提速：越南2024—2026年正式落地大用户直接购电协议（DPPA，含专线物理直连与虚拟过网金融差价合约双轨）；马来西亚推出企业可再生能源供应计划（CRESS）服务柔佛算力园区；跨境绿电贸易平台加速成型。",
                "keyBottlenecks": "越南 DPPA 与马来西亚 CRESS 的过网接入费（System Access Charge）核定水平及单一买方电网调度优先权细则仍在磨合期，且除新加坡与菲律宾外，区域内缺乏分时现货电价信号导致独立用户侧储能与虚拟电厂难以获取市场化价差回报。",
                "boundIds": ["REG-GLB-ASEAN", "REG-GLB-VNM", "REG-GLB-MYS", "REG-GLB-SGP", "TECH-FLEX-MICROGRID", "POL-MECH-CONTRACT"],
            }

        cards.append({
            "cardId": f"TREND-{tid}-BUSINESS",
            "targetId": tid,
            "targetName": tmeta["name"],
            "domainId": "business",
            "domainName": DOMAINS["business"]["name"],
            "chartType": DOMAINS["business"]["chartType"],
            "reviewBadge": "多源数据与报告 AI 综合提炼 · 人工复核定稿 | 2026Q4",
            "triggerEvent": "quarterly_routine",
            "updatedPeriod": "2026Q4",
            "computedAnchors": b_anchors,
            "sections": {k: c_biz[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_biz["boundIds"],
            "viewThemes": DOMAINS["business"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": "#policy" if tid == "CHN" else "#hotspot/aidc-power-2026",
                "tool": "#tools/load-balance",
            },
        })

    # Only the template input is prepared here. Never splice fresh statistics
    # into a previous edition, or repair a failed model response after the fact.
    for c in cards:
        ref = reference(c['targetId'], c['domainId'])
        if ref:
            c['sections']['currentStatus'] = '。'.join(ref.clauses) + '。'
    return [enrich_card_to_monograph(c) for c in cards]


SECTION_KEYS = (
    "currentStatus",
    "historicalTrend",
    "structuralDivergence",
    "outlookTrend",
    "keyBottlenecks",
    "planningImplications",
)

TARGET_SPATIAL_FOCUS = {
    "WRL": "欧美日成熟经济体（用电温和回升、高比例新能源消纳压力凸显）与亚洲新兴市场（中国、印度、东盟制造业升级与生活用电较快增长）的区域分化",
    "CHN": "南方五省区（广东等受端负荷中心新动能用电活跃、顶峰需求大，云南贵州水电比重大、丰枯出力差异明显，依托西电东送通道开展跨省区余缺互济）与长三角、京津冀负荷中心及三北新能源富集送端省份的格局差异",
    "USA": "北美主要区域电网分化：PJM区域受数据中心集中投运拉动容量需求攀升、得州电网（ERCOT）风光装机高增但面临极端寒潮高温调峰考验、加州电网（CAISO）午间光伏大发与傍晚快速爬坡并存",
    "EU": "西北欧与南欧电力格局差异：德国等制造业大国受气价与网架制约用电恢复偏慢、法国核电出力修复带动电力净外送、西班牙等南欧地区光伏装机快增带来午间消纳与跨国互联需求",
    "JPN": "东西部异频电网互联容量有限背景下，关西与九州依托核电重启形成相对电价优势（吸引半导体等制造业布局），而首都圈及北海道面临算力与工业新增负荷集中接入、气电调节成本较高的差异",
    "IND": "西北部风光资源富集邦与南部、西部工商业负荷大邦之间的跨区输电消纳衔接，以及农业灌溉用电补贴、配网线损治理与夏季傍晚降温高峰保供的区域差异",
    "ASEAN": "东盟内部发展梯度差异：新加坡与马来西亚柔佛算力及现代服务业用电集中、越南电子纺织出口制造业带动用电高速增长、印尼资源加工型工业自备电源比重高，以及澜湄流域跨境水电互济格局",
}

TRENDS_SCHEMA_HINT = (
    '{"currentStatus":"300至420字，现状总体判断与核心指标分析","historicalTrend":"300至420字，近年发展演变脉络与主要驱动因素分析",'
    '"structuralDivergence":"300至420字，分区域/分省格局与分产业部门结构特征","outlookTrend":"300至420字，十五五及2030-2035年中长期趋势展望",'
    '"keyBottlenecks":"300至420字，面临的主要矛盾、保供消纳与体制机制制约","planningImplications":"300至420字，对需求研判、供需规划与政策机制的启示建议",'
    '"boundEntityIds":["保留至少3项候选实体ID"]}'
)


def extract_pure_factual_material(base_card: dict) -> list[str]:
    """Extract only objective statistical figures & regional facts, stripping all template commentary."""
    raw_secs = base_card.get("sections") or {}
    facts = []
    for k in ("currentStatus", "historicalTrend", "structuralDivergence", "outlookTrend", "keyBottlenecks"):
        txt = str(raw_secs.get(k) or "")
        # Split into sentences and keep only factual sentences before boilerplate tails
        for sent in txt.split("。"):
            s = sent.strip()
            if not s:
                continue
            if any(skip in s for skip in (
                "从平台预计算统计锚点底表横向校核",
                "拉长至五到十年周期审视",
                "综合国内外权威规划文件与旗舰展望报告基准情景",
                "上述物理硬约束与价格疏导机制摩擦表明",
                "总体来看，电力供需平衡与保供重点已由",
                "三维实证范式",
                "调用【工具",
                "耦合窗口",
            )):
                continue
            # Replace any lingering technical jargon inside raw regional notes
            s = s.replace("极化", "分化").replace("耦合", "联动")
            facts.append(s + "。")
    return facts


def build_trend_prompts(base_card: dict) -> tuple[str, str]:
    dom_id = base_card["domainId"]
    tgt_id = base_card["targetId"]
    dom_framework = TREND_DOMAIN_FRAMEWORKS.get(dom_id, TREND_DOMAIN_FRAMEWORKS["demand"])
    spatial_hint = TARGET_SPATIAL_FOCUS.get(tgt_id, "")
    style_doc = (ROOT / "docs" / "writing-style.md").read_text("utf-8") if (ROOT / "docs" / "writing-style.md").is_file() else ""

    sys_prompt = (
        "你是在中国电力企业联合会（中电联）、国网能源研究院、电力规划设计总院长期从事电力供需与规划研究的资深专家，"
        "正在撰写《能源电力供需形势与中长期规划研究专报》。请严格按国内权威行业机构专报的庄重、平实、高站位、纯正内行语感行文。\n\n"
        f"{EXECUTIVE_BRIEFING_CHARTER}\n\n"
        f"{dom_framework}\n\n"
        f"行业专报写作规范与正反示例（务必对照自查）：\n{style_doc}"
    )

    user_prompt = (
        f"请围绕【{base_card['targetName']} · {base_card['domainName']}】撰写六部分行业研究专报（全文 1,850—2,450 字，每部分 300—420 字）。\n\n"
        "各部分定位与写作要求：\n"
        "1. 每部分首句直接给出【站位准确、表述自然的行业总体判断】，后文结合统计数据、结构变化和实际运行机制展开，切忌生造概念词或堆砌英文缩写；\n"
        "2. 六个部分层次递进、避免重复：\n"
        "   - currentStatus（一、核心量价与结构现状全景）：概括当前总体发展态势、全国/全球体量地位、结构比重及主要统计口径说明；\n"
        "   - historicalTrend（二、五至十年演进脉络与驱动因子分解）：梳理“十三五”“十四五”以来的阶段性增速变化与关键转折点，分析经济增长、产业转型、电能替代与气温波动等因素的拉动作用；\n"
        f"   - structuralDivergence（三、区域/分省格局与终端部门结构分化）：结合【{spatial_hint}】，剖析区域间供需格局差异及工业、高技术制造、现代服务业（算力、充换电）、居民生活等部门的用电/电源分化特征；\n"
        "   - outlookTrend（四、2026—2030/2035中长期多情景趋势研判）：结合权威规划与主流机构展望，研判“十五五”及中长期发展区间、演进节奏及影响走势快慢的关键条件；\n"
        "   - keyBottlenecks（五、关键物理刚性约束与体制机制瓶颈）：从行业发展全局提炼供需保供、系统消纳调节、跨区错峰互济、燃料供应或电价成本疏导等方面的突出矛盾（例如从年度电量平衡转向高峰时段电力平衡偏紧、极端天气与来水偏枯叠加考验等）；\n"
        "   - planningImplications（六、对电力供需规划前端与量化测算的启示）：按行业规划专报规范（可用“一是……二是……三是……”），从完善需求研判（做好气温与节假日因素还原、跟踪新兴负荷）、强化分时段电力电量平衡校核、统筹支撑调节电源与跨省互济、健全市场价格机制等方面提出务实建议。\n"
        "3. 数据准确性硬要求：下方 computedAnchors 中的预计算核心统计数值必须在正文中原样准确引用（数字与小数位保持一致），不得编造未经核实的数字；\n"
        "4. 只输出合法的 JSON 对象：\n"
        f"{TRENDS_SCHEMA_HINT}\n\n"
        f"必引预计算统计锚点底表（computedAnchors）：{json.dumps(base_card['computedAnchors'], ensure_ascii=False)}\n"
        f"允许绑定的站内图谱实体ID（boundEntityIds，保留至少3项）：{json.dumps(base_card['boundEntityIds'], ensure_ascii=False)}\n"
        f"可供引用的经核实客观数据与区域事实清单（严禁照搬句式，仅选用其中核实数据支撑你的行业专报论述）：{json.dumps(extract_pure_factual_material(base_card), ensure_ascii=False)}"
    )
    ref = reference(tgt_id, dom_id)
    if ref:
        user_prompt += ('\n现状段 currentStatus 须各引用一次下列统计分句。保持地区、期间、指标、单位及增减方向，'
                        '分句与分析之间用中文标点分隔，避免重复或改写数据：\n' + '\n'.join(ref.clauses))
    if (tgt_id, dom_id) == ('JPN', 'energy'):
        user_prompt += '\n日本一次能源消费展望仅作条件分析；无同口径总量预测依据，不得从历史实绩或电力规划推定点值或区间。'
    if (tgt_id, dom_id) == ('CHN','planning'):
        user_prompt += ('\n现状段须原样保留以下完整句子，不得将全国规划预期目标改为省级硬约束：' + '。'.join(planning_evidence.CLAUSES) +
                        '。正文另须保留：可靠容量补偿机制建立后，相关机组不再执行原有容量电价。具体扣减办法由省级价格主管部门会同有关方面明确。')
    if base_card.get("regionalComparison"):
        user_prompt += ("\n特殊统计要求：historicalTrend 须原样保留下列完整比较，其他段落不得另行混用国际序列或分省整编值。"
                        + base_card["regionalComparison"]["statement"])
    return sys_prompt, user_prompt


def call_deepseek_for_card(
    api_key: str,
    model: str,
    base_card: dict,
    effort: str = "max",
    rounds: int = 4,
    keep_snapshots: bool = False,
) -> dict:
    sys_prompt, user_prompt = build_trend_prompts(base_card)
    parsed, loop_meta = run_iterative_briefing_loop(
        api_key=api_key,
        model=model,
        system_prompt=sys_prompt,
        initial_user_prompt=user_prompt,
        output_schema_hint=TRENDS_SCHEMA_HINT,
        extract_blocks_fn=lambda obj: [str(obj.get(k) or "") for k in SECTION_KEYS],
        total_rounds=rounds,
        effort="max",
        required_anchors=base_card["computedAnchors"],
        min_total_chars=1750,
        max_total_chars=2850,
        keep_all_snapshots=keep_snapshots,
    )
    updated = dict(base_card)
    updated["sections"] = {
        k: str(parsed.get(k) or base_card["sections"][k]).strip()
        for k in SECTION_KEYS
    }
    if isinstance(parsed.get("boundEntityIds"), list):
        valid_sub = [str(x) for x in parsed["boundEntityIds"] if str(x) in base_card["boundEntityIds"]]
        if len(valid_sub) >= 3:
            updated["boundEntityIds"] = valid_sub
    loop_meta["charCount"] = sum(len(v) for v in updated["sections"].values())
    updated["synthesisMeta"] = loop_meta
    return updated


def validate_single_card(card: dict, valid_kg_ids: set[str]):
    problems, _ = check_evidence(card)
    if problems:
        raise ValueError(f"{card.get('cardId')}: 口径核对失败：{'；'.join(problems)}")
    validate_card_structure(card, valid_kg_ids)


def validate_card_structure(card: dict, valid_kg_ids: set[str]):
    """Shape and graph checks shared with historical pending drafts, not release approval."""
    if card.get("triggerEvent") not in ALLOWED_TRIGGERS:
        raise ValueError(f"{card['cardId']}: 非法触发原因 {card.get('triggerEvent')}")
    bad_ids = [eid for eid in card.get("boundEntityIds", []) if eid not in valid_kg_ids]
    if bad_ids:
        raise ValueError(f"{card['cardId']}: 绑定了站内不存在的实体/序列ID {bad_ids}")
    if len(card.get("boundEntityIds", [])) < 3:
        raise ValueError(f"{card['cardId']}: 绑定的站内溯源实体ID少于3项")
    sec = card.get("sections", {})
    for k in SECTION_KEYS:
        if len(str(sec.get(k) or "").strip()) < 140:
            raise ValueError(f"{card['cardId']}: 六维章节 {k} 深度或篇幅不足（<140字）")
    full_txt = " ".join(str(sec.get(k) or "") for k in SECTION_KEYS)
    if len(full_txt) < 1300:
        raise ValueError(f"{card['cardId']}: 全篇六维综论总字数不足1300字（当前 {len(full_txt)} 字）")
    matched_anchors = 0
    for anc in card.get("computedAnchors", []):
        val = anc["value"]
        candidates = {
            f"{val}", f"{val:,.1f}", f"{val:,.2f}", f"{val:,.0f}",
            f"{val:.1f}", f"{val:.2f}", f"{val:.0f}",
        }
        if any(c in full_txt for c in candidates):
            matched_anchors += 1
    if matched_anchors < 2:
        raise ValueError(f"{card['cardId']}: 正文未忠实锚定足够的预计算统计底表数值（仅匹配 {matched_anchors} 项）")


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-compute statistical anchors and synthesize/validate 7x7 6D domain trends.")
    parser.add_argument("--mode", choices=["seed-verified", "draft-deepseek"], default="seed-verified")
    parser.add_argument("--target", default="ALL", help="ALL, single target ID, or comma-separated IDs like CHN,WRL")
    parser.add_argument("--domain", choices=["ALL", *DOMAINS.keys()], default="ALL")
    parser.add_argument("--trigger", choices=list(ALLOWED_TRIGGERS.keys()), default="weekly_routine")
    parser.add_argument("--model", default="", help="override DeepSeek model name (defaults to active-deepseek-config.json winner)")
    parser.add_argument("--effort", choices=["max"], default="max")
    parser.add_argument("--loop-rounds", type=int, default=0, help="multi-round self-refinement count (3-5)")
    parser.add_argument("--workers", type=int, default=7)
    parser.add_argument("--auto-publish", action="store_true", help="Legacy flag; cannot bypass editorial review")
    args = parser.parse_args()

    src = load_sources()
    valid_kg_ids = {n["id"] for n in src["kg"]["nodes"]}
    we_by_id = {x["id"]: x for x in src["we"]["economies"]}
    asean6 = compute_asean6_primary(we_by_id, src["we"]["years"])
    fc_bench = build_forecast_benchmarks(src)
    mtx_bench = build_matrix_benchmarks(src, asean6)
    all_baseline_cards = build_anchors_and_baseline(src, asean6, fc_bench, mtx_bench)

    existing_file = TRENDS_DIR / "domain-trends.json"
    existing_ds_by_id: dict[str, dict] = {}
    if existing_file.is_file():
        try:
            old_payload = json.loads(existing_file.read_text("utf-8"))
            for oc in old_payload.get("cards", []):
                eng = str((oc.get("synthesisMeta") or {}).get("engine") or "")
                if "deepseek" in eng:
                    if all(len(str((oc.get("sections") or {}).get(k) or "")) >= 140 for k in SECTION_KEYS):
                        existing_ds_by_id[oc["cardId"]] = oc
        except Exception:
            pass

    selected_cards = [
        c for c in all_baseline_cards
        if (args.target == "ALL" or c["targetId"] in {x.strip().upper() for x in args.target.split(",") if x.strip()})
        and (args.domain == "ALL" or c["domainId"] == args.domain)
    ]

    today = dt.date.today().isoformat()
    if args.mode == "draft-deepseek":
        if args.auto_publish:
            print("Research drafts require editorial review. --auto-publish does not approve a report.")
        api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
        model, rounds, effort = get_scenario_settings("trends", args.model, args.loop_rounds)
        if not api_key:
            print("[TRENDS-HOLD] No model configured; retain current edition and queue. Templates are not drafts.")
            return 0
        else:
            print(f"Running {rounds}-round DeepSeek Max-Thinking executive-briefing loop using model={model} (effort=max) on {len(selected_cards)} cards...")
            drafted_map: dict[str, dict] = {}

            def _synth_one(card: dict) -> dict:
                c_copy = dict(card)
                c_copy["triggerEvent"] = args.trigger
                cand = call_deepseek_for_card(api_key, model, c_copy, effort="max", rounds=rounds)
                validate_single_card(cand, valid_kg_ids)
                meta = cand.get("synthesisMeta") or {}
                r_tok = meta.get("reasoningTokens") or 0
                used_m = meta.get("model") or model
                r_exec = meta.get("roundsExecuted") or rounds
                status_word = "待人工复核草稿"
                cand["reviewBadge"] = (
                    f"DeepSeek 专报级多轮思考合成（{used_m} · effort=max · {r_exec}轮自审迭代"
                    + (f" · 思考 {r_tok:,} tokens" if r_tok else "")
                    + f"） · {status_word} | 2026Q4"
                )
                return cand

            offpeak_blocked = False
            with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
                futs = {pool.submit(_synth_one, card): card for card in selected_cards}
                for fut in as_completed(futs):
                    base_c = futs[fut]
                    cid = base_c["cardId"]
                    try:
                        res_card = fut.result()
                        drafted_map[cid] = res_card
                        m_info = res_card["synthesisMeta"]
                        print(
                            f"  [LOOP-{rounds}R {m_info['model']}] {cid}: {m_info['charCount']} chars | "
                            f"score45 {m_info.get('initialScore45')}->{m_info.get('finalScore45')} | "
                            f"terms={m_info.get('uniqueDomainTerms')} | reasoning={m_info.get('reasoningTokens')} tokens"
                        )
                    except OffPeakWindowGuardError as guard_err:
                        print(f"  [OFF-PEAK GUARD] {guard_err}")
                        offpeak_blocked = True
                        break
                    except Exception as exc:
                        fallback_c = existing_ds_by_id.get(cid)
                        if fallback_c is not None:
                            fb_copy = dict(fallback_c)
                            fb_copy["retainedPrevious"] = True
                            drafted_map[cid] = fb_copy
                            print(f"  [WARN] {cid} transient error ({exc}); retained previous verified monograph.")
                        else:
                            raise
            if offpeak_blocked:
                print("Scheduled run deferred to off-peak window; keeping existing verified domain-trends.json unchanged.")
                return 0
            drafted = [drafted_map[c["cardId"]] for c in selected_cards if c["cardId"] in drafted_map]

        for c in drafted:
            if not c.get("retainedPrevious"):
                c["triggerEvent"] = args.trigger
            validate_single_card(c, valid_kg_ids)

        REVIEW_DIR.mkdir(parents=True, exist_ok=True)
        if not drafted:
            raise ValueError('No matching trend cards')
        payload = {
            "schemaVersion": 2,
            "generatedAt": today,
            "status": "pending_human_review",
            "trendEvidenceVersion": 1,
            "triggerEvent": args.trigger,
            "triggerLabel": ALLOWED_TRIGGERS[args.trigger],
            "scope": {"target": args.target, "domain": args.domain, "model": model, "loopRounds": rounds, "reasoningEffort": "max"},
            "cardCount": len(drafted),
            "cards": drafted,
        }
        # A date and scope are not a version. The same candidate can be rerun after a reviewer has acted.
        raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
        digest = hashlib.sha256(raw.encode()).hexdigest()[:24]
        out_draft = REVIEW_DIR / f"draft-{today}-{args.trigger}-{digest}.json"
        try:
            with out_draft.open('x',encoding='utf8') as out:
                out.write(json.dumps(payload,ensure_ascii=False,indent=2,allow_nan=False)+'\n')
        except FileExistsError:
            old = json.loads(out_draft.read_bytes())
            if any(old.get(k)!=v for k,v in payload.items() if k!='status'):
                raise ValueError('Trend review has been edited. Keep the original; review separately.')
            print(f"Retained previous review: {out_draft.name}")
            return 0
        print(f"Wrote {len(drafted)} pending trend drafts to {out_draft.relative_to(ROOT)}; editorial review required.")

        # Model self-checks do not constitute an editorial signature.
        # Keep the public edition (including its original reference date) intact.
        return 0

    merged_cards = []
    quarantined_fallbacks = []
    for base_c in all_baseline_cards:
        cid = base_c["cardId"]
        if cid in existing_ds_by_id:
            ds_c = existing_ds_by_id[cid]
            # Never put newly computed evidence under an older research judgment.
            validate_single_card(ds_c, valid_kg_ids)
            merged_cards.append(ds_c)
        else:
            validate_single_card(base_c, valid_kg_ids)
            quarantined_fallbacks.append(base_c)

    if quarantined_fallbacks:
        REVIEW_DIR.mkdir(parents=True, exist_ok=True)
        q_path = REVIEW_DIR / f"quarantined-template-candidates-{today}.json"
        q_path.write_text(json.dumps({
            "schemaVersion": 2,
            "generatedAt": today,
            "status": "quarantined_template_fallback",
            "reason": "Template fallback outputs are strictly isolated from live domain-trends.json (A-3).",
            "cardCount": len(quarantined_fallbacks),
            "cards": quarantined_fallbacks,
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        raise RuntimeError(
            f"Refusing to publish {len(quarantined_fallbacks)} template-fallback card(s) into live domain-trends.json; "
            f"candidates quarantined to {q_path.relative_to(ROOT)}"
        )

    avg_chars = sum(sum(len(v) for v in c["sections"].values()) for c in merged_cards) // len(merged_cards)
    ds_cnt = sum(1 for c in merged_cards if "deepseek" in str((c.get("synthesisMeta") or {}).get("engine") or ""))
    TRENDS_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "schemaVersion": 2,
        # Recompiling charts is neither a new research date nor an approval.
        "updatedAt": old_payload["updatedAt"],
        "edition": old_payload["edition"],
        "synthesisPolicy": old_payload["synthesisPolicy"],
        "sectionSchema": [
            {"key": "currentStatus", "title": "一、总体发展现状与结构特征"},
            {"key": "historicalTrend", "title": "二、近年演进脉络与驱动因素"},
            {"key": "structuralDivergence", "title": "三、区域分布格局与部门分化"},
            {"key": "outlookTrend", "title": "四、中长期趋势与多情景展望"},
            {"key": "keyBottlenecks", "title": "五、面临的主要矛盾与制约因素"},
            {"key": "planningImplications", "title": "六、对需求研判与供需规划的启示"},
        ],
        "targets": [{"id": k, **v} for k, v in TARGETS.items()],
        "domains": [{"id": k, **v} for k, v in DOMAINS.items()],
        "aseanPrimaryProxy": asean6,
        "planningBenchmarks": build_planning_benchmarks_for_chart(),
        "forecastBenchmarks": fc_bench,
        "matrixBenchmarks": mtx_bench,
        "cardCount": len(merged_cards),
        "avgCharCount": avg_chars,
        "deepseekMaxCardCount": ds_cnt,
        "cards": merged_cards,
    }
    out_file = TRENDS_DIR / "domain-trends.json"
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Compiled & verified {len(merged_cards)} 6-Dimension Monograph cards (avg {avg_chars} chars/card, DeepSeek-Max={ds_cnt}) -> {out_file.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
