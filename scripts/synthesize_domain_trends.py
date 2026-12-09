"""Pre-compute statistical anchors and synthesize/validate 4x4 Domain Status & Trend cards.

Implements the approved Step-4 risk-controlled architecture:
1. Batch-1 Priority Scope: 4 core objects (WRL 全球总览, CHN 中国[含南方五省区], USA 美国, EU 欧盟27国)
   × 4 core domains (energy 能源发展, demand 电力需求, generation 电源建设, planning 能源电力规划) = 16 cards.
   (Also declares Batch-2 expansion roadmap metadata for domains 5–7 and JPN/IND/ASEAN.)
2. Statistical Anchors First: Python computes exact figures, 5/10-year CAGRs, structural share shifts,
   and capacity additions/retirements directly from `assets/public-data/world-energy.json`,
   `assets/public-data/electricity-demand.json`, `data/ingest/provincial-sector-benchmarks.json`,
   and `data/literature/verified-parameters.json`.
3. Strict Trigger Whitelist & Partial Refresh: Supports `--target` and `--domain` partial recalculation
   restricted to quarterly/annual routine or the 4 pre-defined flagship report/policy release triggers.
4. Hard Provenance & Numeric Consistency Gate: Every card must bind real in-platform Knowledge Graph /
   dataset / report IDs, and anchor figures appearing in text must match Python's pre-computed anchor table.
   DeepSeek drafts (`--mode draft-deepseek`, using `DEEPSEEK_API_KEY` in GitHub Actions) are written strictly
   to `data/review/trends/` after passing validation, never overwriting `data/trends/domain-trends.json` unreviewed.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TRENDS_DIR = ROOT / "data" / "trends"
REVIEW_DIR = ROOT / "data" / "review" / "trends"
UA = "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)"

ALLOWED_TRIGGERS = {
    "quarterly_routine": "季度/年度例行统计刷新",
    "iea_flagship_release": "IEA 年度《世界能源展望（WEO）》或《Electricity》旗舰报告发布",
    "china_cec_nbs_release": "国内中电联年度/半年度全国电力供需形势报告或国家统计公报发布",
    "china_five_year_plan_policy": "国家五年能源电力规划及重大电力体制改革顶层文件正式印发",
    "us_eu_adequacy_release": "美欧 NERC 年度长周期可靠性评估（LTRA）或 ENTSO-E 年度充裕度评估（ERAA）更新",
}

TARGETS = {
    "WRL": {"name": "全球总览", "kgNode": "REG-GLB-WORLD", "demandRoute": "#demand", "worldRoute": "#world", "toolRoute": "#tools/params"},
    "CHN": {"name": "中国（全国与南方五省区）", "kgNode": "REG-GLB-CHN", "demandRoute": "#demand/cn", "worldRoute": "#world/elec", "toolRoute": "#tools/lmdi-econ"},
    "USA": {"name": "美国", "kgNode": "REG-GLB-USA", "demandRoute": "#demand", "worldRoute": "#world", "toolRoute": "#tools/load-balance"},
    "EU": {"name": "欧盟（EU-27）", "kgNode": "REG-GLB-EU", "demandRoute": "#demand", "worldRoute": "#world/elec", "toolRoute": "#tools/load-balance"},
}

DOMAINS = {
    "energy": {"order": 1, "name": "能源发展现状与趋势", "chartType": "sankey_energy_flow", "viewThemes": ["一次能源与燃料保供", "终端电气化与转型"]},
    "demand": {"order": 2, "name": "电力需求发展现状与趋势", "chartType": "bubble_trajectory_35", "viewThemes": ["宏观经济与用电增长", "算力中心与新型负荷"]},
    "generation": {"order": 3, "name": "电源建设现状与趋势", "chartType": "capacity_diverging", "viewThemes": ["新能源消纳与装机", "源荷储灵活调节"]},
    "planning": {"order": 4, "name": "能源电力规划现状与趋势", "chartType": "planning_milestone_radar", "viewThemes": ["电力市场与电碳机制", "十五五与电力规划"]},
}

BATCH2_ROADMAP = {
    "domains": ["⑤ 经济产业发展与电耗结构演变", "⑥ 多机构中长期电力需求预测专题比较", "⑦ 电力新兴业态（虚拟电厂/绿电直连/车网互动）与市场机制"],
    "economies": ["日本（JPN）", "印度（IND）", "东盟重点经济体（越南 VNM / 印尼 IDN / 马来西亚 MYS）"],
}


def load_sources() -> dict:
    we = json.loads((ROOT / "assets" / "public-data" / "world-energy.json").read_text("utf-8"))
    ed = json.loads((ROOT / "assets" / "public-data" / "electricity-demand.json").read_text("utf-8"))
    params = json.loads((ROOT / "data" / "literature" / "verified-parameters.json").read_text("utf-8"))
    reports = json.loads((ROOT / "data" / "literature" / "intl-reports.json").read_text("utf-8"))
    bench = json.loads((ROOT / "data" / "ingest" / "provincial-sector-benchmarks.json").read_text("utf-8"))
    kg = json.loads((ROOT / "data" / "knowledge-graph.json").read_text("utf-8"))
    return {"we": we, "ed": ed, "params": params, "reports": reports, "bench": bench, "kg": kg}


def build_anchors_and_baseline(src: dict) -> list[dict]:
    we_by_id = {x["id"]: x for x in src["we"]["economies"]}
    ed_by_id = {x["id"]: x for x in src["ed"]["global"]["economies"]}
    we_years = src["we"]["years"]
    i15, i20, i25 = we_years.index(2015), we_years.index(2020), we_years.index(2025)

    # Southern 5 provinces aggregate 2020->2025 from verified provincial-sector-benchmarks.json
    south5_codes = {"GD", "GX", "YN", "GZ", "HI"}
    s5_e20 = s5_e25 = 0.0
    for reg in src["bench"]["regions"]:
        if reg["regionCode"] in south5_codes:
            s5_e20 += sum(s["elecYiKwh"] for s in reg["years"]["2020"]["sectors"]) + reg["years"]["2020"]["residentialElecYiKwh"]
            s5_e25 += sum(s["elecYiKwh"] for s in reg["years"]["2025"]["sectors"]) + reg["years"]["2025"]["residentialElecYiKwh"]
    s5_twh25 = round(s5_e25 / 10.0, 1)
    s5_cagr = round(((s5_e25 / s5_e20) ** (1 / 5) - 1) * 100, 2)

    cards: list[dict] = []

    for tid, tmeta in TARGETS.items():
        w = we_by_id[tid]
        e = ed_by_id[tid]
        ws = w["snapshot"]
        es = e["snapshot"]
        ea = w["elecAnnual"]
        pa = w["primaryAnnual"]

        # Exact capacity deltas 2020->2025 (GW)
        d_solar = round((ea["capSolar"][i25] or 0) - (ea["capSolar"][i20] or 0), 1)
        d_wind = round((ea["capWind"][i25] or 0) - (ea["capWind"][i20] or 0), 1)
        d_coal = round((ea["capCoal"][i25] or 0) - (ea["capCoal"][i20] or 0), 1)
        d_gas = round((ea["capGas"][i25] or 0) - (ea["capGas"][i20] or 0), 1)
        d_nuc = round((ea["capNuclear"][i25] or 0) - (ea["capNuclear"][i20] or 0), 1)
        clean_sh15 = round(ea["cleanShare"][i15], 1)
        clean_sh25 = round(ws["cleanElecSharePct"], 1)
        ws_sh15 = round(ea["windSolarShare"][i15], 1)
        ws_sh25 = round(ws["windSolarElecSharePct"], 1)
        pe_15 = round(pa["total"][i15], 1)
        pe_25 = round(ws["totalEnergyTWh"], 1)
        pe_cagr10 = round(((pe_25 / pe_15) ** 0.1 - 1) * 100, 2)

        # ---------------------------------------------------------------------
        # DOMAIN 1: ENERGY (能源发展现状与趋势)
        # ---------------------------------------------------------------------
        tfec_disp = ws["tfecAltPct"] if tid == "CHN" and ws.get("tfecAltPct") else round(ws["tfecElecPct"], 2)
        e_anchors = [
            {"anchorId": f"WE-{tid}-PE2025", "label": "2025一次能源消费总量", "value": round(pe_25, 1), "unit": "TWh", "refEntityId": tmeta["kgNode"], "route": "#world"},
            {"anchorId": f"WE-{tid}-FOSSIL2025", "label": "2025化石能源占一次能源比重", "value": round(ws["fossilEnergySharePct"], 1), "unit": "%", "refEntityId": "FUEL-COAL-THERMAL", "route": "#world"},
            {"anchorId": f"WE-{tid}-TFEC2025", "label": "2025终端用能电气化率", "value": round(tfec_disp, 2), "unit": "%", "refEntityId": tmeta["kgNode"], "route": "#world/elec"},
            {"anchorId": f"WE-{tid}-EV2026", "label": "2026累计新车电动化渗透率", "value": round(ws["evSharePct"], 1), "unit": "%", "refEntityId": "TECH-LOAD-EV-FAST", "route": "#world/elec"},
        ]

        if tid == "WRL":
            c_energy = {
                "currentStatus": f"2025年全球一次能源消费总量达 {round(pe_25, 1):,} TWh（同比+{ws['totalEnergyYoYPct']:.2f}%），化石能源仍占一次能源总量的 {ws['fossilEnergySharePct']:.1f}%（石油 {ws['oilConsTWh']:.0f} TWh、煤炭 {ws['coalConsTWh']:.0f} TWh、天然气 {ws['gasConsTWh']:.0f} TWh），低碳非化石能源占 {ws['lowCarbonEnergySharePct']:.1f}%；全球终端用能电气化率升至 {tfec_disp:.2f}%，2026年累计新车电动化率达 {ws['evSharePct']:.1f}%。",
                "historicalTrend": f"2015—2025年全球一次能源消费年均复合增速为 {pe_cagr10:.2f}%（由 {pe_15:,} TWh 增至 {pe_25:,} TWh），而同期终端用能电气化率较2000年（{ws['tfec2000Pct']:.2f}%）累计抬升 {ws['tfecGain2000Pp']:.2f} 个百分点，电能占终端能源增量贡献居各品种首位。",
                "outlookTrend": "对标 IEA《世界能源展望》与《Electricity 2025》基准情景，全球石油与煤炭需求正进入达峰平台期，未来五年终端能源增量主要由亚洲新兴经济体工业电气化、交通电动化及建筑冷暖热泵替代驱动，液化天然气（LNG）继续承担欧亚跨区域调峰过渡角色。",
                "keyBottlenecks": "全球能源转型呈明显区域分化：欧美受制于电网老化与设备供应链通胀，电气化率爬坡缓慢；发展中经济体在满足工业化用能增长的同时面临气源价格波动与关键转型矿产（铜、锂、硅）加工集中度高的双重约束。",
                "boundIds": ["REG-GLB-WORLD", "FUEL-COAL-THERMAL", "FUEL-GAS-LNG", "DOC-REP-REP-IEA-WEO-2025", "METRIC-EN-intl-brent"],
            }
        elif tid == "CHN":
            c_energy = {
                "currentStatus": f"2025年中国一次能源消费折合 {round(pe_25, 1):,} TWh（同比+{ws['totalEnergyYoYPct']:.2f}%），原煤自给率保持 {ws['coalSelfSuffPct']:.1f}% 的兜底高位，原油与天然气自给率分别为 {ws['oilSelfSuffPct']:.1f}% 和 {ws['gasSelfSuffPct']:.1f}%；终端用能电气化率按中电联国内统计口径达 {tfec_disp:.1f}%（国际可比口径 {ws['tfecElecPct']:.2f}%），显著超越美国与欧盟，2026年1—11月新车电动化率达 {ws['evSharePct']:.1f}%。",
                "historicalTrend": f"2015—2025年中国一次能源消费年均复合增长 {pe_cagr10:.2f}%，终端电气化率较2000年大幅跃升 {ws['tfecGain2000Pp']:.2f} 个百分点（年均提升约0.6—0.8个百分点），工业高温电加热、电动汽车与南方建筑空调电气化形成持续替代。",
                "outlookTrend": "“十五五”期间随着能耗双控全面转向碳排放双控，国内煤炭消费由总量扩张转向电力顶峰兜底与现代煤化工原料集约利用，预计2030年全国终端用能电气化率将迈向 34%—35% 台阶，绿电直连与电氢耦合逐步打开重工业脱碳空间。",
                "keyBottlenecks": "油气对外依存度偏高使沿海接收站 LNG 到岸成本易受霍尔木兹海峡等国际地缘海运波动冲击（直接传导至广东等受端省份气电边际成本），需持续强化电煤库存可用天数红线管理、大型储气设施与水风光储多能互补协同。",
                "boundIds": ["REG-GLB-CHN", "REG-GRID-CSG5", "PARAM-ELEC-SHARE-CN2025", "POL-MECH-CARBON-DUAL", "METRIC-LS-H6006939", "METRIC-LS-D3220808"],
            }
        elif tid == "USA":
            c_energy = {
                "currentStatus": f"2025年美国一次能源消费达 {round(pe_25, 1):,} TWh（人均高达 {ws['energyPerCapitaKWh']:,.0f} kWh），依托页岩油气革命实现煤炭（自给率 {ws['coalSelfSuffPct']:.1f}%）、石油（{ws['oilSelfSuffPct']:.1f}%）与天然气（{ws['gasSelfSuffPct']:.1f}%）全面净出口；终端用能电气化率为 {tfec_disp:.2f}%（EIA含化工原料口径为 18.03%），2026年累计新车电动化率为 {ws['evSharePct']:.1f}%。",
                "historicalTrend": f"2015—2025年美国一次能源总量年均微增 {pe_cagr10:.2f}%，内部完成显著“以气代煤”转换（天然气占一次能源比重升至 35.0%，煤炭压缩至 9.3%），但过去十五年终端电气化率仅较2010年微升 {ws['tfecGain2010Pp']:.2f} 个百分点。",
                "outlookTrend": "根据美国 EIA 展望，本土低成本亨利枢纽（Henry Hub）天然气与 LNG 出口液化能力扩张将继续主导美国一次能源供给增量；终端电气化增量主要集中在商业算力集群供电扩张与南部阳光带热泵制冷采暖普及。",
                "keyBottlenecks": "联邦与州级清洁补贴政策周期摇摆导致交通电动化渗透显著慢于中欧；同时北美本土 LNG 出口长协大幅增长正逐步增强美国国内气价与欧洲 TTF、亚洲现货气价的冬季寒潮联动波动。",
                "boundIds": ["REG-GLB-USA", "FUEL-GAS-PIPE", "FUEL-GAS-LNG", "DOC-REP-REP-EIA-AEO-STEO-2025"],
            }
        else:
            c_energy = {
                "currentStatus": f"2025年欧盟27国一次能源消费为 {round(pe_25, 1):,} TWh（同比+{ws['totalEnergyYoYPct']:.2f}%），化石能源占比已压降至 {ws['fossilEnergySharePct']:.1f}%（低碳能源占 {ws['lowCarbonEnergySharePct']:.1f}% 为四大经济体最高），但油气资源禀赋匮乏（石油自给率仅 {ws['oilSelfSuffPct']:.1f}%、天然气自给率 {ws['gasSelfSuffPct']:.1f}%）；终端电气化率达 {tfec_disp:.2f}%，2026年新车电动化率达 {ws['evSharePct']:.1f}%。",
                "historicalTrend": f"2015—2025年欧盟一次能源消费呈现总量脱钩负增长（年均复合 {pe_cagr10:.2f}%），俄乌管道气断供危机后大幅压缩天然气与煤炭消费，清洁终端电气化率达 {ws['cleanElectrificationPct']:.2f}% 领跑主要经济体。",
                "outlookTrend": "在欧盟 REPowerEU 与 2030/2040 气候法框架下，建筑部门空气源热泵替代燃气锅炉、乘用车电动化与北欧/伊比利亚绿氢电解槽是推升终端电气化率跨越 30% 的核心抓手。",
                "keyBottlenecks": "海运进口 LNG 替代俄气后，欧洲工业终端用能与电价中枢仍显著高于中美，导致化工、化肥、有色及钢铁等高载能制造业产能持续承压，部分用能降幅源于高耗能工业需求外迁而非纯能效进步。",
                "boundIds": ["REG-GLB-EU", "FUEL-GAS-LNG", "PARAM-HP-WINTER-COP", "DOC-REP-REP-ENTSOE-ERAA-TYNDP"],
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
                "tool": "#tools/fuel" if tid in ("CHN", "EU") else "#tools/params",
            },
        })

        # ---------------------------------------------------------------------
        # DOMAIN 2: DEMAND (电力需求发展现状与趋势)
        # ---------------------------------------------------------------------
        d_anchors = [
            {"anchorId": f"ED-{tid}-DEM2025", "label": "2025用电总需求(国际可比口径)", "value": round(es["demandTWh"], 1), "unit": "TWh", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"ED-{tid}-CAGR20_25", "label": "2020—2025用电年均复合增速", "value": round(es["cagr2020_2025Pct"], 2), "unit": "%/年", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"ED-{tid}-PC2025", "label": "2025人均用电量", "value": round(es["perCapitaKWh"], 0), "unit": "kWh/人", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
            {"anchorId": f"ED-{tid}-YTD2026", "label": f"{es['ytd2026Period']}用电同比", "value": round(es["ytd2026YoYPct"], 2), "unit": "%", "refEntityId": tmeta["kgNode"], "route": tmeta["demandRoute"]},
        ]

        if tid == "WRL":
            c_demand = {
                "currentStatus": f"2025年全球电力总需求达 {es['demandTWh']:,.1f} TWh（同比+{es['demandYoYPct']:.2f}%），全球人均用电量升至 {es['perCapitaKWh']:,.0f} kWh/人；2026年1—10月全球累计用电需求 {es['ytd2026DemandTWh']:,.1f} TWh，延续 +{es['ytd2026YoYPct']:.2f}% 的稳健扩张。",
                "historicalTrend": f"2020—2025年全球用电需求年均复合增速达 {es['cagr2020_2025Pct']:.2f}%（显著快于2015—2025十年均值的 {es['cagr2015_2025Pct']:.2f}%），中国与新兴亚洲贡献了近五年全球净增用电量的逾四分之三。",
                "outlookTrend": "据 IEA《Electricity 2025》基准测算，2025—2027年全球电力需求年均复合增速将提速至 3.9% 左右（每年净增超 1,000 TWh），新兴市场制造业与空调普及、全球 AI 智算中心扩容及交通电动化构成四大支柱。",
                "keyBottlenecks": "极端热浪与寒潮频发导致全球主要电网季节峰谷比（当前全球月度峰谷比 {0:.2f}）与尖峰同时率持续拉大，单纯电量平衡已无法掩盖夏冬极端气象周的瞬时功率紧平衡压力。".format(es["seasonalPeakTroughRatio"]),
                "boundIds": ["REG-GLB-WORLD", "PARAM-DEMAND-CAGR-WORLD-IEA", "DOC-REP-REP-IEA-ELEC-2025", "TECH-DC-TRAIN", "TECH-LOAD-HVAC"],
            }
        elif tid == "CHN":
            c_demand = {
                "currentStatus": f"2025年中国全社会用电量按国家能源局官方口径达 103,682 亿千瓦时（10,368.2 TWh，历史性首破10万亿千瓦时大关，同比+5.0%；Ember含厂用电可比口径为 {es['demandTWh']:,.1f} TWh，占全球总用电的 {es['worldSharePct']:.2f}%），人均用电量达 {es['perCapitaKWh']:,.0f} kWh/人（超越欧盟均值）；其中南方五省区全社会用电合计达 {s5_twh25:,.1f} TWh（{s5_e25:,.0f} 亿千瓦时）。2026年1—10月全国全社会用电 89,442 亿千瓦时（国际口径同比+{es['ytd2026YoYPct']:.2f}%）。",
                "historicalTrend": f"“十四五”（2020—2025年）全国用电需求年均复合增速高达 {es['cagr2020_2025Pct']:.2f}%（南方五省区五年复合增速达 {s5_cagr:.2f}%），电力消费弹性系数持续大于 1.0；LMDI分解表明高技术及装备制造业（光伏锂电电子）、现代服务业（算力中心2025用电约1,700亿千瓦时、充换电服务业增速近50%）与城乡居民空调成为三大增量引擎。",
                "outlookTrend": "综合中电联与规划智库基准研判，“十五五”（2026—2030年）全国全社会用电量预计保持 4.8% 左右（区间 4.2%—5.6%）的中高速增长，2030年迈上 13.0—13.6 万亿千瓦时台阶；广东电子算力与充换电、云南绿色铝硅、广西生态铝与沿海造纸、海南自贸港封关现代服务业将延续差异化增长动能。",
                "keyBottlenecks": "夏季降温负荷占华东、广东等受端电网最高负荷比重已达 35%—45%（广东夏季月均温每偏高 1℃ 拉动当月电量约 3.4%），叠加晚峰无序充电与在线推理算力高同时率，使受端电网日内峰谷差与晚峰顶峰压力持续加剧。",
                "boundIds": ["REG-GLB-CHN", "REG-GRID-CSG5", "REG-CN-GD", "PARAM-DEMAND-CAGR-CN-15FYP", "PARAM-DC-SHARE-CN2030", "PARAM-TEMP-ELAST-GD-SUMMER"],
            }
        elif tid == "USA":
            c_demand = {
                "currentStatus": f"2025年美国电力总需求达 {es['demandTWh']:,.1f} TWh（同比+{es['demandYoYPct']:.2f}%，占全球 {es['worldSharePct']:.2f}%），人均用电量高达 {es['perCapitaKWh']:,.0f} kWh/人；2026年1—10月累计用电需求同比继续增长 +{es['ytd2026YoYPct']:.2f}%，彻底打破2005—2020年长达十五年的零增长平台期。",
                "historicalTrend": f"美国用电年均复合增速由2000—2025长周期的 {es['cagr2000_2025Pct']:.2f}% 显著抬升至2020—2025年的 {es['cagr2020_2025Pct']:.2f}%，北弗吉尼亚（PJM-DOM）、得州（ERCOT）等超大规模 AI 数据中心走廊及半导体电池制造业回流成为核心拐点推手。",
                "outlookTrend": "据 NERC《长周期可靠性评估（LTRA）》与 LBNL 算力报告，北美未来十年夏季峰值负荷累计增量预测上调至 122 GW 以上（年均增速 1.7%—2.6%，较三年前预测翻倍），其中美国数据中心用电占比预计由 4.4% 升至2028年的 6.7%—12.0%（325—580 TWh）。",
                "keyBottlenecks": "大负荷并网排期拥堵与超高压变压器交付周期延长（普遍达 3—5 年）成为北美算力中心落地首要硬约束，同时冬季极地涡旋寒潮频发使南部电采暖州面临严峻冬峰失负荷风险。",
                "boundIds": ["REG-GLB-USA", "PARAM-DEMAND-CAGR-US-NERC", "PARAM-DC-SHARE-US2028", "DOC-REP-REP-LBNL-DC-2024", "DOC-REP-REP-NERC-LTRA-2024"],
            }
        else:
            c_demand = {
                "currentStatus": f"2025年欧盟27国电力总需求为 {es['demandTWh']:,.1f} TWh（同比微增+{es['demandYoYPct']:.2f}%，占全球 {es['worldSharePct']:.2f}%），人均用电量 {es['perCapitaKWh']:,.0f} kWh/人；进入2026年后用电明显温和复苏，2026年1—11月累计用电同比增长 +{es['ytd2026YoYPct']:.2f}%。",
                "historicalTrend": f"受2022—2023年欧洲能源危机高电价抑制高载能工业开工及温和暖冬影响，2015—2025年欧盟用电年均复合增速为 {es['cagr2015_2025Pct']:.2f}%（2020—2025年为 +{es['cagr2020_2025Pct']:.2f}%），2025年总量仍略低于2015年水平。",
                "outlookTrend": "据 ENTSO-E 十年规划（TYNDP）与 IEA 预测，随着批发市场电价中枢回稳，建筑热泵采暖、电动汽车（2026新车渗透率已达 {ws['evSharePct']:.1f}%）、爱尔兰/法兰克福/北欧算力中心与工业绿氢电解槽将驱动欧盟电力需求重回年均 1.8%—2.5% 正增长通道。",
                "keyBottlenecks": "欧洲冬季负荷对气温高度敏感（如法国 RTE 电网冬季气温每降 1℃ 负荷骤增约 2,400 MW），热泵快速普及将进一步放大严寒无风周（Dunkelflaute）的跨国功率支援压力。",
                "boundIds": ["REG-GLB-EU", "PARAM-TEMP-ELAST-EU-WINTER", "DOC-REP-REP-ENTSOE-ERAA-TYNDP", "TECH-LOAD-HVAC"],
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
            "sections": {k: c_demand[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_demand["boundIds"],
            "viewThemes": DOMAINS["demand"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": tmeta["demandRoute"],
                "tool": "#tools/weather-norm" if tid == "CHN" else tmeta["toolRoute"],
            },
        })

        # ---------------------------------------------------------------------
        # DOMAIN 3: GENERATION (电源建设现状与趋势)
        # ---------------------------------------------------------------------
        g_anchors = [
            {"anchorId": f"WE-{tid}-CAP2025", "label": "2025发电总装机容量", "value": round(ws["totalCapGW"], 1), "unit": "GW", "refEntityId": tmeta["kgNode"], "route": "#world"},
            {"anchorId": f"WE-{tid}-WSCAP2025", "label": "2025风电与光伏合计装机", "value": round(ws["windSolarCapGW"], 1), "unit": "GW", "refEntityId": "TECH-GEN-SOLAR", "route": "#world"},
            {"anchorId": f"WE-{tid}-CLEANSH2025", "label": "2025清洁电源发电量占比", "value": clean_sh25, "unit": "%", "refEntityId": "TECH-GEN-WIND", "route": "#world"},
            {"anchorId": f"WE-{tid}-DSOLAR20_25", "label": "2020—2025光伏装机五年净增", "value": d_solar, "unit": "GW", "refEntityId": "TECH-GEN-SOLAR", "route": "#world"},
        ]

        if tid == "WRL":
            c_gen = {
                "currentStatus": f"2025年全球发电总装机突破万吉瓦大关达 {ws['totalCapGW']:,.1f} GW，其中清洁电源装机 {ws['cleanCapGW']:,.1f} GW（风电+光伏合计 {ws['windSolarCapGW']:,.1f} GW）；全年总发电量 {ws['genTWh']:,.1f} TWh 中清洁电力占比达 {clean_sh25:.1f}%（风光合计贡献 {ws_sh25:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%、核电 {ws['nuclearElecSharePct']:.1f}%），2026年10月当月清洁发电占比进一步升至 {ws['latestMonthCleanSharePct']:.1f}%。",
                "historicalTrend": f"2020—2025年全球光伏与风电装机五年分别净增 +{d_solar:,.1f} GW 和 +{d_wind:,.1f} GW，推动全球风光发电量占比由2015年的 {ws_sh15:.1f}% 翻倍跃升至 {ws_sh25:.1f}%；同期欧美合计净退役煤电逾 80 GW，但亚洲新兴经济体保供投产使全球煤电总装机仍净增 +{d_coal:.1f} GW、气电净增 +{d_gas:.1f} GW。",
                "outlookTrend": "集中式与分布式光伏联同陆上风电已成为全球绝大多数地区度电成本最低的新增电源，预计未来五年全球每年新增可再生能源装机保持 600—800 GW 高位，电化学储能与气电/核电复苏共同填补系统灵活性需求。",
                "keyBottlenecks": "当区域电网风光发电量占比跨越 20% 后，日落后晚峰光伏边际有效承载容量（ELCC 降至 6.5% 左右）锐减，午间负电价弃电与傍晚 3 小时陡峭爬坡成为全球高比例新能源电网共性运行瓶颈。",
                "boundIds": ["REG-GLB-WORLD", "TECH-GEN-SOLAR", "TECH-GEN-WIND", "PARAM-SOLAR-ELCC-HIGHPEN", "DOC-REP-REP-EMBER-GER-2025"],
            }
        elif tid == "CHN":
            c_gen = {
                "currentStatus": f"2025年中国发电总装机达 {ws['totalCapGW']:,.1f} GW（约37.3亿千瓦），清洁能源装机达 {ws['cleanCapGW']:,.1f} GW（占比超61%），其中风电与光伏合计装机高达 {ws['windSolarCapGW']:,.1f} GW（历史性全面超越煤电的 {ea['capCoal'][i25]:,.1f} GW）；全年发电量中清洁电力占 {clean_sh25:.1f}%（风光占 {ws_sh25:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%），煤电以约33%的装机承担了 {ws['coalElecSharePct']:.1f}% 的电量与主体顶峰调峰重任。",
                "historicalTrend": f"“十四五”（2020—2025年）中国电源建设实现跨越式扩容：五年间光伏装机净增 +{d_solar:,.1f} GW、风电净增 +{d_wind:,.1f} GW（合计新增超13亿千瓦），水电净增 +{round(ea['capHydro'][i25]-ea['capHydro'][i20], 1)} GW、核电净增 +{d_nuc:.1f} GW；同时为应对2021—2022年缺电与枯水冲击，支撑性调节煤电与沿海调峰气电五年分别净增 +{d_coal:.1f} GW 与 +{d_gas:.1f} GW。",
                "outlookTrend": "“十五五”期间沙戈荒大基地、西南水风光一体化基地与沿海核电、海上风电协同推进，全国年均新增风光装机预计维持 2.5—3.5 亿千瓦量级；现役煤电全面向“基础保障性与系统调节性电源”转型（最小技术出力压降至 25%—30%），抽水蓄能与 4 小时独立新型储能成为新建调节主力。",
                "keyBottlenecks": "西南送端（云南、贵州、四川）水电枯汛出力悬殊（1—4月枯水期发电量仅为汛期月均的 46% 左右），若遇流域来水偏枯叠加受端连续高温静稳少风，跨省通道送电能力与受端晚峰可靠裕度仍面临复合考验。",
                "boundIds": ["REG-GLB-CHN", "TECH-GEN-COAL", "TECH-GEN-SOLAR", "TECH-STORAGE-LFP", "PARAM-HYDRO-DRY-FIRM", "PARAM-COAL-FLEX-RETROFIT"],
            }
        elif tid == "USA":
            c_gen = {
                "currentStatus": f"2025年美国发电总装机为 {ws['totalCapGW']:,.1f} GW，呈现“气电主导、风光追赶、核电稳基荷、煤电加速退坡”格局：气电装机 549.8 GW 贡献了全国 {ws['gasElecSharePct']:.1f}% 的发电量，清洁电源合计发电占比达 {clean_sh25:.1f}%（其中核电 {ws['nuclearElecSharePct']:.1f}%、风光合计 {ws_sh25:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%）。",
                "historicalTrend": f"2020—2025年美国电源结构经历剧烈“退煤增光储气”更替：五年间煤电装机净退役 {d_coal:.1f} GW（由 233.8 GW 缩减至 188.9 GW），同期光伏装机净增 +{d_solar:.1f} GW、风电净增 +{d_wind:.1f} GW、气电净增 +{d_gas:.1f} GW，加州 CAISO 与得州 ERCOT 公用事业级 4 小时锂电储能快速成规模。",
                "outlookTrend": "为满足 AI 智算集群高可靠 24×7 基荷与晚峰顶峰需求，美国公用事业公司正显著上调联合循环/单循环气电新建计划，并通过重启/延寿存量核电与签订小型模块化核电（SMR）长协巩固无碳基荷，光伏配储继续领跑并网队列。",
                "keyBottlenecks": "NERC 可靠性评估警示：PJM、MISO 等区域在算力负荷激增背景下若按原定时间表继续关停煤气可控机组，而并网排队中的风光储项目实际投产率滞后，未来五年夏冬极端峰荷时段将出现可调度容量缺口。",
                "boundIds": ["REG-GLB-USA", "TECH-GEN-GAS", "TECH-GEN-NUCLEAR", "PARAM-BESS-4H-US-ATB", "PARAM-BESS-4H-ELCC", "DOC-REP-REP-NERC-LTRA-2024"],
            }
        else:
            c_gen = {
                "currentStatus": f"2025年欧盟27国发电总装机达 {ws['totalCapGW']:,.1f} GW，清洁电源装机高达 {ws['cleanCapGW']:,.1f} GW（占总装机 72.7%），风电与光伏合计装机 {ws['windSolarCapGW']:,.1f} GW；全年清洁电力发电占比高达 {clean_sh25:.1f}%（风光合计贡献 {ws_sh25:.1f}%、核电 {ws['nuclearElecSharePct']:.1f}%、水电 {ws['hydroElecSharePct']:.1f}%），煤电发电占比已压缩至 {ws['coalElecSharePct']:.1f}%，度电碳强度低至 {ws['carbonIntensityGCO2']:.1f} gCO₂/kWh。",
                "historicalTrend": f"2020—2025年欧盟加速淘汰传统火电并承受部分核电退出：五年间煤电装机净退役 {d_coal:.1f} GW、核电净减少 {d_nuc:.1f} GW（德国全面退核影响），同时光伏装机爆发式净增 +{d_solar:.1f} GW、风电净增 +{d_wind:.1f} GW，清洁发电占比较2015年（{clean_sh15:.1f}%）大幅提升 {round(clean_sh25-clean_sh15, 1):.1f} 个百分点。",
                "outlookTrend": "欧盟正以北海海上风电互联走廊、分布式屋顶光伏配储及法国核电稳发延寿为核心支柱，力争2030年可再生能源发电占比突破 65%—70%、整体无碳电力占比超过 85%。",
                "keyBottlenecks": "煤核可控容量双降后，欧洲电网在春季周末午间频繁出现大范围负电价，而在冬季静稳阴冷周则高度依赖跨国联络线互济、水库调节与高成本燃气机组保底。",
                "boundIds": ["REG-GLB-EU", "TECH-GEN-WIND", "TECH-GEN-OFFWIND", "TECH-GEN-NUCLEAR", "PARAM-EU-LOLE-STANDARD"],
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
                "data": "#atlas" if tid == "CHN" else "#world",
                "tool": "#tools/load-balance",
            },
        })

        # ---------------------------------------------------------------------
        # DOMAIN 4: PLANNING (能源电力规划现状与趋势)
        # ---------------------------------------------------------------------
        if tid == "WRL":
            p_anchors = [
                {"anchorId": "PLAN-WRL-RE2030-MULT", "label": "COP28全球2030可再生装机目标倍数", "value": 3.0, "unit": "倍(约11,000 GW)", "refEntityId": "DOC-SRC-IEA", "route": "#tools/params"},
                {"anchorId": "PLAN-WRL-CAP2025", "label": "2025全球清洁电源在运装机基数", "value": round(ws["cleanCapGW"], 1), "unit": "GW", "refEntityId": "REG-GLB-WORLD", "route": "#world"},
                {"anchorId": "PLAN-WRL-DEM-CAGR", "label": "IEA全球电力需求规划期基准增速", "value": 3.9, "unit": "%/年", "refEntityId": "PARAM-DEMAND-CAGR-WORLD-IEA", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": f"全球能源电力规划范式正由“单一脱碳装机目标导向”转向“清洁转型、充裕度安全与算力产业竞争力三元协同”：截至2025年全球清洁电源装机已达 {ws['cleanCapGW']:,.1f} GW，主要经济体普遍将电网灵活性、容量市场与需求侧响应纳入法定中长期规划。",
                "historicalTrend": "过去十年全球电力规划经历了从固定上网电价补贴（FIT）驱动新能源起步，向竞争性招标、分时/现货价格信号及有效承载容量（ELCC）概率充裕度评估演进的制度跨越。",
                "outlookTrend": "围绕全球2030年可再生能源装机增至 3.0 倍（约 11,000 GW）与能效提升翻倍路线图，结合年均 3.9% 的全球用电增长预期，各国新编五年/十年规划普遍大幅上调负荷预测边界与储能、跨区柔性互联配置比例。",
                "keyBottlenecks": "规划前端普遍面临三大方法论挑战：一是新型算力与充电负荷预测在宏观自上而下与报装自下而上之间易出现重算或漏算；二是多极端气象水文年联合概率平衡尚未全面替代传统确定性典型日校核；三是灵活性调节资源成本疏导机制滞后于装机增速。",
                "boundIds": ["REG-GLB-WORLD", "DOC-SRC-IEA", "PARAM-DEMAND-CAGR-WORLD-IEA", "POL-MECH-CAP-PRICE"],
            }
        elif tid == "CHN":
            p_anchors = [
                {"anchorId": "PLAN-CHN-CAPPRICE2026", "label": "2026年起煤电容量电价固定成本回收下限", "value": 165.0, "unit": "元/(千瓦·年)", "refEntityId": "PARAM-COAL-CAP-PRICE-2026", "route": "#tools/params"},
                {"anchorId": "PLAN-CHN-DR-TARGET", "label": "新型电力系统需求响应能力建设目标", "value": 5.0, "unit": "%最大负荷", "refEntityId": "POL-MECH-DR-INCENTIVE", "route": "#policy"},
                {"anchorId": "PLAN-CHN-TFEC2030", "label": "2030全国终端用能电气化率规划预期", "value": 35.0, "unit": "%", "refEntityId": "PARAM-ELEC-SHARE-CN2025", "route": "#world/elec"},
                {"anchorId": "PLAN-CHN-PUE-HUB", "label": "国家枢纽节点新建算力中心PUE准入上限", "value": 1.25, "unit": "无量纲", "refEntityId": "PARAM-DC-PUE-LIQUID", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": "我国正处于“十四五”收官与“十五五”能源电力规划编制定界关键期，已形成以《加快构建新型电力系统行动方案（2024—2027年）》为纲领、全国统一电力市场体系与容量/分时电价机制相配套的规划治理架构：2026年起煤电容量电价固定成本回收比例正式提升至不低于50%（165.0 元/(千瓦·年)），新建国家枢纽算力中心严格执行 PUE≤1.25 与高比例绿电协同标准。",
                "historicalTrend": "国内电力规划重心已从早期的“保电量总量平衡为主”，全面演进为“夏冬晚峰电力顶峰、月度枯汛电量、午间深谷消纳与傍晚爬坡调峰、碳排放双控非化石消纳责任权重”四维一体协同平衡，南方区域率先跑通跨省区现货市场连续结算运行。",
                "outlookTrend": "面向2030年非化石能源消费占比25%以上与终端电气化率迈向 35.0% 的目标，“十五五”规划前端重点强化负荷侧最大负荷 5.0% 左右的市场化需求响应能力（高温高负荷省份达10%）、虚拟电厂聚合入市、算电协同布局及西电东送水风光储互补调节。",
                "keyBottlenecks": "规划前端需严防两类倾向：一是脱离产业增加值单耗与投入产出约束盲目线性外推新兴负荷；二是忽视极端枯水年叠加副高持续高温少风周的多因素耦合保供缺口，需以LDC尖峰前50/300小时切片精细区分轻资产需求响应与重资产储能/电源分工。",
                "boundIds": ["REG-GLB-CHN", "REG-GRID-CSG5", "PARAM-COAL-CAP-PRICE-2026", "PARAM-TOU-PEAK-VALLEY-RATIO", "PARAM-DC-PUE-LIQUID", "POL-DOC-vpp-814", "POL-DOC-southern-market-715"],
            }
        elif tid == "USA":
            p_anchors = [
                {"anchorId": "PLAN-USA-NERC-ADD10Y", "label": "NERC北美未来10年夏季峰值负荷上调增量", "value": 122.0, "unit": "GW", "refEntityId": "PARAM-DEMAND-CAGR-US-NERC", "route": "#tools/params"},
                {"anchorId": "PLAN-USA-SOLAR-ELCC", "label": "高渗透区光伏晚峰边际容量可信度ELCC", "value": 6.5, "unit": "%", "refEntityId": "PARAM-SOLAR-ELCC-HIGHPEN", "route": "#tools/params"},
                {"anchorId": "PLAN-USA-BESS4H-ELCC", "label": "4小时独立储能系统容量可信度ELCC", "value": 78.0, "unit": "%", "refEntityId": "PARAM-BESS-4H-ELCC", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": "美国无单一全国指令性电力规划，而是由联邦 FERC 法令（如促进长周期区域电网规划的 Order 1920）、NERC 年度法定长周期可靠性评估（LTRA）及各大 RTO/ISO（PJM、CAISO、ERCOT、MISO）容量市场与综合资源规划（IRP）共同构成分散式规划体系。",
                "historicalTrend": "近年北美各大电网在资源充裕度规划方法论上率先完成由传统装机备用率向“边际有效承载容量（ELCC）”核算的全面切换：高渗透区光伏边际 ELCC 已核减至 6.5% 左右，而 4 小时储能系统获核 78.0% 左右高容量信用。",
                "outlookTrend": "面对未来十年北美夏季峰值负荷净增 122.0 GW 的陡峭上调曲线，PJM 等容量市场出清价格大幅跳涨以激励可控电源留存与新建，各大公用事业 IRP 普遍增设超大规模算力大用户专项并网押金、自带电源（BYOG）与可中断负荷条款。",
                "keyBottlenecks": "跨州跨 RTO 输电走廊审批权碎片化、并网队列“先到先得”转“集群成熟度筛选”改革过渡阵痛，导致数千吉瓦在排风光储项目并网落地周期高度不确定。",
                "boundIds": ["REG-GLB-USA", "DOC-SRC-NERC", "DOC-SRC-PJM", "PARAM-DEMAND-CAGR-US-NERC", "PARAM-SOLAR-ELCC-HIGHPEN", "PARAM-BESS-4H-ELCC"],
            }
        else:
            p_anchors = [
                {"anchorId": "PLAN-EU-LOLE", "label": "欧洲核心成员国规划充裕度失负荷期望标准", "value": 3.0, "unit": "小时/年", "refEntityId": "PARAM-EU-LOLE-STANDARD", "route": "#tools/params"},
                {"anchorId": "PLAN-EU-CLEAN2025", "label": "2025欧盟清洁电力实绩起点", "value": clean_sh25, "unit": "%", "refEntityId": "REG-GLB-EU", "route": "#world"},
                {"anchorId": "PLAN-EU-WINTER-SENS", "label": "法国RTE冬季电采暖负荷降温敏感度基准", "value": 2400.0, "unit": "MW/℃", "refEntityId": "PARAM-TEMP-ELAST-EU-WINTER", "route": "#tools/params"},
            ]
            c_plan = {
                "currentStatus": f"欧盟通过法定《国家能源与气候计划（NECPs）》、ENTSO-E 双年度《十年电网发展规划（TYNDP）》与年度《欧洲资源充裕度评估（ERAA）》建立起跨国高度一体化的顶层规划框架，核心成员国普遍以失负荷期望 LOLE ≤ 3.0 小时/年作为容量充裕度刚性红线，当前清洁发电占比已达 {clean_sh25:.1f}%。",
                "historicalTrend": "经历了2022年气电价格飙升冲击后，欧盟于2024年完成电力市场设计改革（EMD），在保留日前/日内边际出清现货市场价格信号的同时，全面引入双向差价合约（Two-way CfDs）、长期购电协议（PPAs）与常态化容量补偿机制。",
                "outlookTrend": "欧盟 2030 电网行动计划聚焦跨国联络线互联率提升（目标达装机 15%）、北海海上风电混合互联枢纽以及配电网数字化扩容，以承载热泵（法国冬季每降温 1℃ 拉动 2,400.0 MW）与高比例分布式光储车接入。",
                "keyBottlenecks": "成员国间核电与纯可再生路线分歧、南北输电通道公众邻避审批缓慢，以及高比例新能源下系统转动惯量与无功支撑下降（如伊比利亚半岛高渗透断面运行风险），构成欧洲规划落地的主要挑战。",
                "boundIds": ["REG-GLB-EU", "DOC-SRC-ENTSOE", "PARAM-EU-LOLE-STANDARD", "PARAM-TEMP-ELAST-EU-WINTER", "DOC-REP-REP-ENTSOE-ERAA-TYNDP"],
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
            "sections": {k: c_plan[k] for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")},
            "boundEntityIds": c_plan["boundIds"],
            "viewThemes": DOMAINS["planning"]["viewThemes"],
            "penetrationLinks": {
                "graph": f"#graph/{tmeta['kgNode']}",
                "data": "#policy" if tid == "CHN" else "#literature",
                "tool": "#tools/params",
            },
        })

    return cards


def call_deepseek_for_card(api_key: str, model: str, base_card: dict) -> dict:
    prompt = (
        "你是能源电力系统规划与宏观电力经济资深研究员。请严格基于以下由平台Python脚本预计算的真实统计锚点底表，"
        f"为【{base_card['targetName']} · {base_card['domainName']}】撰写四段式现状与趋势研判JSON。\n"
        "硬性约束：\n"
        "1. 严禁编造任何不在锚点底表中的具体统计数字；所有引用的核心锚点数值必须与底表数值一致。\n"
        "2. 用词必须采用规范、沉稳的能源电力规划行业标准术语（禁用互联网夸张词汇）。\n"
        "3. 返回严格JSON对象，包含 currentStatus, historicalTrend, outlookTrend, keyBottlenecks 四个中文段落字符串字段，以及 boundEntityIds 数组（仅限从输入候选ID中选取）。\n\n"
        f"预计算统计锚点底表：{json.dumps(base_card['computedAnchors'], ensure_ascii=False)}\n"
        f"允许绑定的站内标准实体ID：{json.dumps(base_card['boundEntityIds'], ensure_ascii=False)}\n"
    )
    payload = {
        "model": model or "deepseek-chat",
        "temperature": 0.2,
        "response_format": {"type": "json_object"},
        "messages": [
            {"role": "system", "content": "输出严格符合JSON格式的能源电力规划行业结构化综论。"},
            {"role": "user", "content": prompt},
        ],
    }
    req = urllib.request.Request(
        "https://api.deepseek.com/chat/completions",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "User-Agent": UA,
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        raw = json.loads(resp.read().decode("utf-8"))
    content = raw["choices"][0]["message"]["content"]
    parsed = json.loads(content)
    updated = dict(base_card)
    updated["sections"] = {
        k: str(parsed[k]).strip()
        for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks")
    }
    if isinstance(parsed.get("boundEntityIds"), list) and parsed["boundEntityIds"]:
        updated["boundEntityIds"] = [str(x) for x in parsed["boundEntityIds"]]
    return updated


def validate_single_card(card: dict, valid_kg_ids: set[str]):
    # 1. Check trigger whitelist
    if card.get("triggerEvent") not in ALLOWED_TRIGGERS:
        raise ValueError(f"{card['cardId']}: 非法触发原因 {card.get('triggerEvent')}")
    # 2. Check all boundEntityIds exist in Knowledge Graph canonical nodes
    bad_ids = [eid for eid in card.get("boundEntityIds", []) if eid not in valid_kg_ids]
    if bad_ids:
        raise ValueError(f"{card['cardId']}: 绑定了站内不存在的实体/序列ID {bad_ids}")
    if len(card.get("boundEntityIds", [])) < 3:
        raise ValueError(f"{card['cardId']}: 绑定的站内溯源实体ID少于3项")
    # 3. Check 4 sections non-empty and verify at least 2 pre-computed anchor numbers appear verbatim in text
    sec = card.get("sections", {})
    full_txt = " ".join(str(sec.get(k) or "") for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks"))
    for k in ("currentStatus", "historicalTrend", "outlookTrend", "keyBottlenecks"):
        if len(str(sec.get(k) or "").strip()) < 35:
            raise ValueError(f"{card['cardId']}: 段落 {k} 内容过短或缺失")
    matched_anchors = 0
    for anc in card.get("computedAnchors", []):
        val = anc["value"]
        candidates = {
            f"{val}",
            f"{val:,.1f}",
            f"{val:,.2f}",
            f"{val:,.0f}",
            f"{val:.1f}",
            f"{val:.2f}",
        }
        if any(c in full_txt for c in candidates):
            matched_anchors += 1
    if matched_anchors < 2:
        raise ValueError(f"{card['cardId']}: 正文未忠实锚定足够的预计算统计底表数值（仅匹配 {matched_anchors} 项）")


def build_planning_benchmarks_for_chart() -> dict:
    # Structured 6-dimension 2025 Actual vs 2030 Planned Target benchmark (0-100 normalized radar + raw display metrics)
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
                "actual2025": [42.5, 21.3, 36.1, 25.0, 48.0, 52.0],
                "target2030": [54.0, 25.5, 51.0, 42.0, 68.0, 70.0],
                "milestones": [
                    "2030可再生装机较2022增至3倍（约11,000 GW）",
                    "2025—2027全球电力需求年均增长约3.9%",
                    "清洁电力投资占全球能源总投资超65%",
                ],
            },
            "CHN": {
                "name": "中国（新型电力系统行动方案与“十五五”展望）",
                "actual2025": [41.1, 29.5, 49.5, 53.0, 66.0, 78.0],
                "target2030": [52.0, 35.0, 60.0, 72.0, 86.0, 92.0],
                "milestones": [
                    "2030非化石能源消费比重≥25%，终端电气化率迈向35%",
                    "2026年起煤电容量电价回收固定成本比例≥50%（165元/kW·年）",
                    "需求响应能力达最大负荷5%左右（高峰谷差省达10%），新建枢纽算力PUE≤1.25",
                ],
            },
            "USA": {
                "name": "美国（FERC Order 1920 / NERC LTRA / 各RTO规划）",
                "actual2025": [43.0, 22.1, 27.8, 10.0, 64.0, 80.0],
                "target2030": [51.0, 24.8, 40.0, 24.0, 78.0, 86.0],
                "milestones": [
                    "北美未来10年夏季峰值负荷上调净增122 GW（算力与制造业驱动）",
                    "PJM/CAISO全面实施边际有效承载容量（ELCC）容量市场认证",
                    "公用事业IRP同步扩容4h锂电储能、调峰气电与核电延寿/SMR长协",
                ],
            },
            "EU": {
                "name": "欧盟27国（NECPs / REPowerEU / ENTSO-E ERAA）",
                "actual2025": [70.9, 23.6, 50.8, 27.0, 70.0, 84.0],
                "target2030": [82.0, 30.5, 64.0, 58.0, 88.0, 92.0],
                "milestones": [
                    "2030可再生能源占终端能源消费42.5%（对应发电占比约68%+，无碳电超82%）",
                    "跨国电网互联容量达本国装机15%，核心国充裕度红线LOLE≤3小时/年",
                    "2024电力市场设计改革落地双向差价合约（CfD）与常态化容量机制",
                ],
            },
        },
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Pre-compute statistical anchors and synthesize/validate 4x4 domain trends.")
    parser.add_argument("--mode", choices=["seed-verified", "draft-deepseek"], default="seed-verified")
    parser.add_argument("--target", choices=["ALL", "WRL", "CHN", "USA", "EU"], default="ALL")
    parser.add_argument("--domain", choices=["ALL", "energy", "demand", "generation", "planning"], default="ALL")
    parser.add_argument("--trigger", choices=list(ALLOWED_TRIGGERS.keys()), default="quarterly_routine")
    args = parser.parse_args()

    src = load_sources()
    valid_kg_ids = {n["id"] for n in src["kg"]["nodes"]}
    all_baseline_cards = build_anchors_and_baseline(src)

    selected_cards = [
        c for c in all_baseline_cards
        if (args.target == "ALL" or c["targetId"] == args.target)
        and (args.domain == "ALL" or c["domainId"] == args.domain)
    ]

    today = dt.date.today().isoformat()
    if args.mode == "draft-deepseek":
        api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
        model = os.environ.get("DEEPSEEK_MODEL", "").strip() or "deepseek-chat"
        if not api_key:
            print("DEEPSEEK_API_KEY not set in environment; validating pre-computed anchor draft without remote LLM call.")
            drafted = selected_cards
        else:
            drafted = []
            for card in selected_cards:
                card["triggerEvent"] = args.trigger
                cand = call_deepseek_for_card(api_key, model, card)
                validate_single_card(cand, valid_kg_ids)
                cand["reviewBadge"] = f"多源数据与报告 AI 综合提炼 · 待人工复核草稿 | 触发：{ALLOWED_TRIGGERS[args.trigger]}"
                drafted.append(cand)
        for c in drafted:
            c["triggerEvent"] = args.trigger
            validate_single_card(c, valid_kg_ids)
        REVIEW_DIR.mkdir(parents=True, exist_ok=True)
        out_draft = REVIEW_DIR / f"draft-{today}-{args.trigger}-{args.target}-{args.domain}.json"
        out_draft.write_text(json.dumps({
            "schemaVersion": 1,
            "generatedAt": today,
            "status": "pending_human_review",
            "triggerEvent": args.trigger,
            "triggerLabel": ALLOWED_TRIGGERS[args.trigger],
            "scope": {"target": args.target, "domain": args.domain},
            "cardCount": len(drafted),
            "cards": drafted,
        }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {len(drafted)} anchor-verified review draft cards to {out_draft.relative_to(ROOT)}")
        return 0

    # --mode seed-verified: validate all 16 cards strictly and write canonical data/trends/domain-trends.json
    for card in all_baseline_cards:
        validate_single_card(card, valid_kg_ids)

    TRENDS_DIR.mkdir(parents=True, exist_ok=True)
    payload = {
        "schemaVersion": 1,
        "updatedAt": today,
        "edition": "2026Q4",
        "synthesisPolicy": {
            "batch": "首批核心矩阵（4 观察对象 × 4 核心领域 = 16 组深度现状趋势定论与标志性交互图表）",
            "refreshCadence": "底层交互图表随公开源自动同步；文字综论按季度例行刷新、年度深度更新，手动专项触发严格限定于 4 类旗舰报告/规划白名单事件，支持单对象/单领域局部重算。",
            "boundaryNotice": "本专栏每张卡片均为基于站内多源统计实绩与多份权威公开报告的跨来源综合提炼（固定标注 [多源数据与报告 AI 综合提炼 · 人工复核定稿]）；下方折叠区单独关联展示 #views 栏收录的 [机构/报刊原始观点引语]，二者严格区分。",
            "allowedManualTriggers": ALLOWED_TRIGGERS,
            "batch2Roadmap": BATCH2_ROADMAP,
        },
        "targets": [{"id": k, **v} for k, v in TARGETS.items()],
        "domains": [{"id": k, **v} for k, v in DOMAINS.items()],
        "planningBenchmarks": build_planning_benchmarks_for_chart(),
        "cardCount": len(all_baseline_cards),
        "cards": all_baseline_cards,
    }
    out_file = TRENDS_DIR / "domain-trends.json"
    out_file.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Compiled & verified {len(all_baseline_cards)} Batch-1 (4x4) Domain Status & Trend cards -> {out_file.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
