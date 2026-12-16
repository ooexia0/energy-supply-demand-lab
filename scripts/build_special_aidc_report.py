#!/usr/bin/env python3
"""Compile the white-background A4 printable Special Research Monograph Series (`data/briefs/special-research-reports.json`):

1. `SPECIAL-AIDC-2028-2040`:
   《中、美、日、欧中长期（2028—2040年）算力用电需求预测与国际权威机构对标研究专报》
2. `SPECIAL-EV-V2G-2028-2040`:
   《新能源汽车充换电与车网互动（2028—2040年）中长期电量负荷研判及跨国对标研究专报》
3. `SPECIAL-H2-ELEC-2028-2040`:
   《绿氢及工业终端电能替代（2028—2040年）中长期用电研判与跨国比较研究专报》

Refresh only these three IDs. Keep the separately edited planning report and any
other reports in the archive. Source inputs and scenario assumptions are not
independent verification of the published numbers.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parents[1]
AIDC_JSON = ROOT / "data" / "forecast" / "aidc-4region-2028-2040.json"
DUAL_SCALE_JSON = ROOT / "data" / "forecast" / "dual-scale-forecast-benchmarks.json"
ECON_JSON = ROOT / "data" / "econ" / "power-economy-monitor.json"
WORLD_ENERGY_JSON = ROOT / "assets" / "public-data" / "world-energy.json"
OUT_PATH = ROOT / "data" / "briefs" / "special-research-reports.json"
MILESTONES = (2025, 2028, 2030, 2035, 2040)
OWNED_IDS = ("SPECIAL-AIDC-2028-2040", "SPECIAL-EV-V2G-2028-2040", "SPECIAL-H2-ELEC-2028-2040")
PLANNING_ID = "SPECIAL-15FYP-2026-2030"


def _unverified_audit(note: str, *sources: Path) -> dict:
    return {
        "scope": "unverified",
        "auditRule": "本报告数值未独立核验。" + note,
        "checks": [],
        "sourceFiles": [path.relative_to(ROOT).as_posix() for path in sources],
    }


def _interp(anchors: dict[str, float], yr: int) -> float:
    pts = [2025, 2028, 2030, 2035, 2040]
    s_yr = str(yr)
    if s_yr in anchors and anchors[s_yr] is not None:
        return float(anchors[s_yr])
    for i in range(len(pts) - 1):
        y0, y1 = pts[i], pts[i + 1]
        if y0 <= yr <= y1:
            v0, v1 = float(anchors[str(y0)]), float(anchors[str(y1)])
            return v0 + (v1 - v0) * ((yr - y0) / float(y1 - y0))
    return float(anchors["2030"])


def _compute_economy_milestones(econ: dict, scen_key: str, meta_anchors: dict, eu_boundary: str = "wider_europe") -> dict[int, dict]:
    sc = econ["scenarios"][scen_key]
    eu_scale = float(econ.get("eu27ScaleFactor", 0.77)) if (econ["id"] == "EU" and eu_boundary == "eu27") else 1.0
    nat_map = econ["eu27TotalDemandTWh"] if (econ["id"] == "EU" and eu_boundary == "eu27") else econ["nationalTotalDemandTWh"]

    u_conv = float(meta_anchors.get("convUtilHours", 5600))
    u_train = float(meta_anchors.get("aiTrainUtilHours", 7750))
    u_infer = float(meta_anchors.get("aiInferUtilHours", 6400))
    c_conv = float(meta_anchors.get("peakCoincidenceConv", 0.86))
    c_train = float(meta_anchors.get("peakCoincidenceTrain", 0.95))
    c_infer = float(meta_anchors.get("peakCoincidenceInfer", 0.90))
    summer_pue_add = float(meta_anchors.get("summerCoolingPueAdder", 0.07))

    base25_twh = float(econ["historicalDcTWh"]["2025"]) * eu_scale
    t_anchors = {
        "2025": base25_twh,
        "2028": float(sc["targetTotalTWh"]["2028"]) * eu_scale,
        "2030": float(sc["targetTotalTWh"]["2030"]) * eu_scale,
        "2035": float(sc["targetTotalTWh"]["2035"]) * eu_scale,
        "2040": float(sc["targetTotalTWh"]["2040"]) * eu_scale,
    }
    b25p = econ["base2025Physical"]
    pue_anchors = {"2025": float(b25p["fleetPue"]), **{k: float(v) for k, v in sc["fleetPue"].items()}}
    base25_ai_share = ((b25p["aiTrainItGW"] + b25p["aiInferItGW"]) / max(0.01, b25p["convItGW"] + b25p["aiTrainItGW"] + b25p["aiInferItGW"])) * 100.0
    base25_infer_share = (b25p["aiInferItGW"] / max(0.01, b25p["aiTrainItGW"] + b25p["aiInferItGW"])) * 100.0
    ai_anchors = {"2025": base25_ai_share, **{k: float(v) for k, v in sc["aiShareOfItPct"].items()}}
    infer_anchors = {"2025": base25_infer_share, **{k: float(v) for k, v in sc["inferShareOfAiPct"].items()}}
    btm_anchors = {"2025": float(b25p["btmSelfSupplySharePct"]), **{k: float(v) for k, v in sc["btmSelfSupplySharePct"].items()}}
    nat_anchors = {str(y): float(nat_map[str(y)]) for y in MILESTONES}

    out: dict[int, dict] = {}
    for yr in MILESTONES:
        total_dc_twh = _interp(t_anchors, yr)
        eff_pue = _interp(pue_anchors, yr)
        ai_share = _interp(ai_anchors, yr)
        infer_share = _interp(infer_anchors, yr)
        btm_share = _interp(btm_anchors, yr)
        nat_twh = _interp(nat_anchors, yr)

        it_total_twh = total_dc_twh / eff_pue
        conv_share = (100.0 - ai_share) / 100.0
        train_share = (ai_share / 100.0) * ((100.0 - infer_share) / 100.0)
        inf_share = (ai_share / 100.0) * (infer_share / 100.0)

        weighted_util_h = conv_share * u_conv + train_share * u_train + inf_share * u_infer
        total_it_gw = (it_total_twh * 1000.0) / max(3000.0, weighted_util_h)
        coincident_it_gw = total_it_gw * (conv_share * c_conv + train_share * c_train + inf_share * c_infer)
        total_peak_gw = coincident_it_gw * (eff_pue + summer_pue_add)
        btm_peak_gw = total_peak_gw * (btm_share / 100.0)
        grid_peak_gw = max(0.0, total_peak_gw - btm_peak_gw)

        nat_inc = max(1.0, nat_twh - nat_anchors["2025"])
        dc_inc = max(0.0, total_dc_twh - base25_twh)
        contrib_pct = 0.0 if yr == 2025 else min(100.0, (dc_inc / nat_inc) * 100.0)

        out[yr] = {
            "year": yr,
            "totalTWh": round(total_dc_twh, 1),
            "yiKWh": round(total_dc_twh * 10.0, 0),
            "shareOfNatPct": round((total_dc_twh / nat_twh) * 100.0, 2),
            "fleetPue": round(eff_pue, 2),
            "totalPeakGW": round(total_peak_gw, 1),
            "gridDispatchPeakGW": round(grid_peak_gw, 1),
            "btmPeakGW": round(btm_peak_gw, 1),
            "btmSharePct": round(btm_share, 1),
            "contribToNatGrowthPct": round(contrib_pct, 1),
        }
    return out


def _maybe_polish_monograph(report: dict, required_anchors: list[str]) -> dict:
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key or os.environ.get("DEEPSEEK_BRIEF_POLISH", "0") != "1":
        return report
    from deepseek_engine import (
        EXECUTIVE_BRIEFING_CHARTER,
        get_deepseek_pricing_window,
        get_scenario_settings,
        run_iterative_briefing_loop,
    )
    win = get_deepseek_pricing_window()
    if not win["isOffPeak"] and os.environ.get("ALLOW_PEAK_DEEPSEEK", "0") != "1":
        return report

    model, rounds, effort = get_scenario_settings("trends")
    draft_payload = {
        "keyTakeaways": report["keyTakeaways"],
        "sections": [
            {"sectionId": s["sectionId"], "heading": s["heading"], "paragraphs": s["paragraphs"]}
            for s in report["sections"]
        ],
    }
    polished, tele = run_iterative_briefing_loop(
        api_key=api_key,
        model=model,
        system_prompt=(
            f"{EXECUTIVE_BRIEFING_CHARTER}\n"
            f"请在不改动任何统计与预测数值、年份、机构名称与 JSON 字段结构的前提下，对{report['periodTitle']}进行行业专报级润色。"
        ),
        initial_user_prompt=json.dumps(draft_payload, ensure_ascii=False, indent=2),
        output_schema_hint='{"keyTakeaways": ["..."], "sections": [{"sectionId": "SEC-1", "heading": "...", "paragraphs": ["..."]}]}',
        extract_blocks_fn=lambda obj: list(obj.get("keyTakeaways", []))
        + [p for s in obj.get("sections", []) for p in s.get("paragraphs", [])],
        total_rounds=rounds,
        effort=effort,
        required_anchors=required_anchors,
        min_total_chars=3200,
        max_total_chars=7800,
    )
    if isinstance(polished.get("keyTakeaways"), list) and len(polished["keyTakeaways"]) == len(report["keyTakeaways"]):
        report["keyTakeaways"] = polished["keyTakeaways"]
    sec_map = {s.get("sectionId"): s.get("paragraphs") for s in polished.get("sections", []) if isinstance(s, dict)}
    for s in report["sections"]:
        cand_p = sec_map.get(s["sectionId"])
        if isinstance(cand_p, list) and len(cand_p) == len(s["paragraphs"]):
            s["paragraphs"] = cand_p
    report["deepseekPolishMeta"] = {
        "model": tele["model"],
        "roundsExecuted": tele["roundsExecuted"],
        "finalScore45": tele["finalScore45"],
    }
    return report


def build_aidc_monograph() -> dict:
    doc = json.loads(AIDC_JSON.read_text(encoding="utf-8"))
    meta_anchors = doc["methodologySummary"]["meteredParameterAnchors"]
    econs = {e["id"]: e for e in doc["economies"]}

    base_ms = {eid: _compute_economy_milestones(ec, "baseline", meta_anchors, "wider_europe") for eid, ec in econs.items()}
    cons_ms = {eid: _compute_economy_milestones(ec, "conservative", meta_anchors, "wider_europe") for eid, ec in econs.items()}
    high_ms = {eid: _compute_economy_milestones(ec, "high_ai", meta_anchors, "wider_europe") for eid, ec in econs.items()}
    eu27_ms = _compute_economy_milestones(econs["EU"], "baseline", meta_anchors, "eu27")

    sum4_base = {yr: round(sum(base_ms[eid][yr]["totalTWh"] for eid in ("CN", "US", "JP", "EU")), 1) for yr in MILESTONES}
    sum4_peak = {yr: round(sum(base_ms[eid][yr]["totalPeakGW"] for eid in ("CN", "US", "JP", "EU")), 1) for yr in MILESTONES}
    sum4_grid_peak = {yr: round(sum(base_ms[eid][yr]["gridDispatchPeakGW"] for eid in ("CN", "US", "JP", "EU")), 1) for yr in MILESTONES}
    sum4_cons = {yr: round(sum(cons_ms[eid][yr]["totalTWh"] for eid in ("CN", "US", "JP", "EU")), 1) for yr in MILESTONES}
    sum4_high = {yr: round(sum(high_ms[eid][yr]["totalTWh"] for eid in ("CN", "US", "JP", "EU")), 1) for yr in MILESTONES}

    horizon_rows = []
    region_order = [
        ("CN", "中国（全口径公历年）"),
        ("US", "美国（全口径公历年）"),
        ("EU", "欧洲（泛欧口径，括号为欧盟27国）"),
        ("JP", "日本（财年与公历对齐口径）"),
    ]
    for eid, label in region_order:
        m = base_ms[eid]
        cagr_25_30 = round(((m[2030]["totalTWh"] / m[2025]["totalTWh"]) ** (1.0 / 5.0) - 1.0) * 100.0, 1)
        cagr_30_40 = round(((m[2040]["totalTWh"] / m[2030]["totalTWh"]) ** (1.0 / 10.0) - 1.0) * 100.0, 1)
        if eid == "EU":
            fmt_cell = lambda yr: f"{m[yr]['totalTWh']:.1f}（欧盟 {eu27_ms[yr]['totalTWh']:.1f}） / {m[yr]['shareOfNatPct']:.2f}%"
        elif eid == "CN":
            fmt_cell = lambda yr: f"{m[yr]['totalTWh']:.1f}（{int(m[yr]['yiKWh']):,}亿度） / {m[yr]['shareOfNatPct']:.2f}%"
        else:
            fmt_cell = lambda yr: f"{m[yr]['totalTWh']:.1f} / {m[yr]['shareOfNatPct']:.2f}%"
        horizon_rows.append(
            {
                "region": label,
                "y2025": fmt_cell(2025),
                "y2028": fmt_cell(2028),
                "y2030": fmt_cell(2030),
                "y2035": fmt_cell(2035),
                "y2040": fmt_cell(2040),
                "peakAndCagr": (
                    f"2030/2040峰值负荷 {m[2030]['totalPeakGW']:.1f} / {m[2040]['totalPeakGW']:.1f} GW"
                    f"（公网统调 {m[2030]['gridDispatchPeakGW']:.1f} / {m[2040]['gridDispatchPeakGW']:.1f} GW）；"
                    f"2025—2030年均增长 {cagr_25_30:.1f}%，2030—2040年均增长 {cagr_30_40:.1f}%"
                ),
            }
        )

    cagr4_25_30 = round(((sum4_base[2030] / sum4_base[2025]) ** (1.0 / 5.0) - 1.0) * 100.0, 1)
    cagr4_30_40 = round(((sum4_base[2040] / sum4_base[2030]) ** (1.0 / 10.0) - 1.0) * 100.0, 1)
    horizon_rows.append(
        {
            "region": "中、美、日、欧四方合计（泛欧口径）",
            "y2025": f"{sum4_base[2025]:.1f} TWh（{sum4_peak[2025]:.1f} GW）",
            "y2028": f"{sum4_base[2028]:.1f} TWh（{sum4_peak[2028]:.1f} GW）",
            "y2030": f"{sum4_base[2030]:.1f} TWh（{sum4_peak[2030]:.1f} GW）",
            "y2035": f"{sum4_base[2035]:.1f} TWh（{sum4_peak[2035]:.1f} GW）",
            "y2040": f"{sum4_base[2040]:.1f} TWh（{sum4_peak[2040]:.1f} GW）",
            "peakAndCagr": (
                f"2030/2040公网统调最高负荷 {sum4_grid_peak[2030]:.1f} / {sum4_grid_peak[2040]:.1f} GW；"
                f"2025—2030年均增长 {cagr4_25_30:.1f}%，2030—2040年均增长 {cagr4_30_40:.1f}%"
            ),
            "isTotal": True,
        }
    )

    scenario_rows = []
    for eid, label in [("CN", "中国"), ("US", "美国"), ("EU", "欧洲（泛欧）"), ("JP", "日本")]:
        scenario_rows.append(
            {
                "region": label,
                "y2028": f"{cons_ms[eid][2028]['totalTWh']:.1f} / {base_ms[eid][2028]['totalTWh']:.1f} / {high_ms[eid][2028]['totalTWh']:.1f}",
                "y2030": f"{cons_ms[eid][2030]['totalTWh']:.1f} / {base_ms[eid][2030]['totalTWh']:.1f} / {high_ms[eid][2030]['totalTWh']:.1f}",
                "y2035": f"{cons_ms[eid][2035]['totalTWh']:.1f} / {base_ms[eid][2035]['totalTWh']:.1f} / {high_ms[eid][2035]['totalTWh']:.1f}",
                "y2040": f"{cons_ms[eid][2040]['totalTWh']:.1f} / {base_ms[eid][2040]['totalTWh']:.1f} / {high_ms[eid][2040]['totalTWh']:.1f}",
                "gridAndPue": (
                    f"基准并网兑现率 {econs[eid]['scenarios']['baseline']['gridRealizationPct']:.0f}%；"
                    f"机队综合电能利用效率由 {base_ms[eid][2025]['fleetPue']:.2f} 降至 {base_ms[eid][2040]['fleetPue']:.2f}"
                ),
            }
        )
    scenario_rows.append(
        {
            "region": "四方合计",
            "y2028": f"{sum4_cons[2028]:.1f} / {sum4_base[2028]:.1f} / {sum4_high[2028]:.1f}",
            "y2030": f"{sum4_cons[2030]:.1f} / {sum4_base[2030]:.1f} / {sum4_high[2030]:.1f}",
            "y2035": f"{sum4_cons[2035]:.1f} / {sum4_base[2035]:.1f} / {sum4_high[2035]:.1f}",
            "y2040": f"{sum4_cons[2040]:.1f} / {sum4_base[2040]:.1f} / {sum4_high[2040]:.1f}",
            "gridAndPue": "三情景分别对应芯片高能效受限并网、主流电网规划基准与智能体推理全面普及上限",
            "isTotal": True,
        }
    )

    reg_name_map = {"CN": "中国", "US": "美国", "JP": "日本", "EU": "欧洲", "GLOBAL": "全球总计"}
    bm_rows = []
    for bm in doc["institutionBenchmarks"]:
        ht = bm.get("horizonsTWh") or {}
        hr = bm.get("horizonsRangeLabel") or {}

        def fmt_bm_yr(y_str: str) -> str:
            v = ht.get(y_str)
            rl = hr.get(y_str)
            if v is None and not rl:
                return "未单列"
            if v is not None and rl:
                return f"{v:.1f}（{rl}）"
            if v is not None:
                return f"{v:.1f}"
            return str(rl)

        bm_rows.append(
            {
                "region": reg_name_map.get(bm["regionId"], bm["regionId"]),
                "institution": bm["institution"],
                "reportAndDate": f"{bm['reportTitle']}（{bm['publishDate']}）",
                "y2028": fmt_bm_yr("2028"),
                "y2030": fmt_bm_yr("2030"),
                "y2035": fmt_bm_yr("2035"),
                "y2040": fmt_bm_yr("2040"),
                "caliberAndReason": f"【口径】{bm['caliber']} 【差异成因】{bm['divergenceReason']}",
                "sourceUrl": bm["sourceUrl"],
            }
        )

    cn_m = base_ms["CN"]
    us_m = base_ms["US"]
    eu_m = base_ms["EU"]
    jp_m = base_ms["JP"]

    key_takeaways = [
        (
            f"算力基础设施已成为中、美、日、欧中长期电力消费最具确定性的高基荷增长极：在统一剥离移动通信基站与独立加密货币挖矿用电的可比口径下，"
            f"规划基准情景预测四方算力合计耗电量将由2025年基期的 {sum4_base[2025]:.1f} TWh 依次攀升至2028年的 {sum4_base[2028]:.1f} TWh、"
            f"2030年的 {sum4_base[2030]:.1f} TWh、2035年的 {sum4_base[2035]:.1f} TWh 和2040年的 {sum4_base[2040]:.1f} TWh，"
            f"对应四方算力峰值总负荷由 {sum4_peak[2025]:.1f} GW 扩大至2030年的 {sum4_peak[2030]:.1f} GW 和2040年的 {sum4_peak[2040]:.1f} GW。"
        ),
        (
            f"中美两国共同构成全球算力电力增长双极，两国合计占四方算力总用电量的比重长期保持在八成以上：其中我国算力用电量预计由2025年的 {cn_m[2025]['totalTWh']:.1f} TWh"
            f"（1,700 亿千瓦时，占全社会用电量 {cn_m[2025]['shareOfNatPct']:.2f}%）增长至2028年 {cn_m[2028]['totalTWh']:.1f} TWh、2030年 {cn_m[2030]['totalTWh']:.1f} TWh"
            f"（5,100 亿千瓦时）、2035年 {cn_m[2035]['totalTWh']:.1f} TWh 和2040年 {cn_m[2040]['totalTWh']:.1f} TWh（占全社会用电量 {cn_m[2040]['shareOfNatPct']:.2f}%）；"
            f"美国预计由2025年的 {us_m[2025]['totalTWh']:.1f} TWh（占比 {us_m[2025]['shareOfNatPct']:.2f}%）增至2028年 {us_m[2028]['totalTWh']:.1f} TWh、"
            f"2030年 {us_m[2030]['totalTWh']:.1f} TWh、2035年 {us_m[2035]['totalTWh']:.1f} TWh 和2040年 {us_m[2040]['totalTWh']:.1f} TWh（占全美总用电量高达 {us_m[2040]['shareOfNatPct']:.2f}%）。"
        ),
        (
            f"欧洲与日本受电网接入条件与存量负荷基数影响走出差异化演进轨迹：泛欧区域受法兰克福、伦敦、阿姆斯特丹、巴黎、都柏林等核心枢纽配网接入容量审慎调控制约，"
            f"算力用电预计由2025年的 {eu_m[2025]['totalTWh']:.1f} TWh（欧盟二十七国 {eu27_ms[2025]['totalTWh']:.1f} TWh）温和升至2030年 {eu_m[2030]['totalTWh']:.1f} TWh"
            f"（欧盟 {eu27_ms[2030]['totalTWh']:.1f} TWh）和2040年 {eu_m[2040]['totalTWh']:.1f} TWh；日本则依托东京千叶、关西及北海道超大规模机房与先进半导体集群，"
            f"由2025年 {jp_m[2025]['totalTWh']:.1f} TWh 增至2030年 {jp_m[2030]['totalTWh']:.1f} TWh 和2040年 {jp_m[2040]['totalTWh']:.1f} TWh，贡献2025—2035年全国新增用电量的四成以上。"
        ),
        (
            "十九套国内外权威机构预测值之间的显著离散并非单纯源于算力景气判断分歧，主要症结在于三大客观边界差异："
            "一是基期统计范围宽窄不同（例如国际能源署窄口径未全量覆盖政企专有云与边缘机房，日本广域电力运营推进机关仅统计逐案登记新增大用户）；"
            "二是大负荷高压并网排队兑现率与表后自备燃气轮机、核电及绿电直连分流比例假设不同；"
            "三是2030年后芯片代际制程升级与全浸没式、冷板式液冷普及对电能利用效率的压降斜率设定不同。"
        ),
    ]

    sections = [
        {
            "sectionId": "SEC-1",
            "heading": "一、全球及中、美、日、欧算力用电总体格局与四水平年演进态势",
            "paragraphs": [
                (
                    "全球算力基础设施正经历由传统通用云存储向大模型训练与全行业智能体推理跨越的结构性变革，带动电力消费步入长周期、高负荷率扩张通道。"
                    f"综合平台跨国可比口径实绩与物理约束推演结果，在规划基准情景下，中、美、日、欧四大经济体算力用电量合计将由2025年基期的 {sum4_base[2025]:.1f} TWh，"
                    f"增长至2028年的 {sum4_base[2028]:.1f} TWh、2030年的 {sum4_base[2030]:.1f} TWh、2035年的 {sum4_base[2035]:.1f} TWh 以及2040年的 {sum4_base[2040]:.1f} TWh。"
                    f"分阶段看，2025—2030年为智算集群集中投运与高压并网攻坚期，四方算力用电年均复合增速达 {cagr4_25_30:.1f}%；"
                    f"2030—2040年随着高能效推理架构普及、存量风冷机柜液冷化改造完成及算力基数抬升，年均复合增速平稳收敛至 {cagr4_30_40:.1f}%。"
                ),
                (
                    "与年度电量扩张相比，算力中心近乎全年不间断的高基荷运行特性对电网迎峰度夏、迎峰度冬统调最高负荷与系统备用裕度的影响更为深远。"
                    f"基准情景下，中、美、日、欧算力设施峰值总负荷将由2025年的 {sum4_peak[2025]:.1f} GW 攀升至2028年 {sum4_peak[2028]:.1f} GW、"
                    f"2030年 {sum4_peak[2030]:.1f} GW、2035年 {sum4_peak[2035]:.1f} GW 和2040年 {sum4_peak[2040]:.1f} GW。"
                    "考虑到北美电网大负荷并网排队周期拉长与我国西部枢纽绿电直连、源网荷储一体化项目推进，部分新增算力将通过现场燃气轮机、核电园区共址或绿电专线直供方式满足；"
                    f"扣除表后自供电源分担部分后，实际需由公网统调平衡的并网算力最高负荷在2030年和2040年分别约为 {sum4_grid_peak[2030]:.1f} GW 和 {sum4_grid_peak[2040]:.1f} GW。"
                    "为充分反映芯片能效突破与人工智能商业化渗透的不确定性，表 1 与表 2 分别列示了四方在四个目标水平年的规划基准总账及保守、基准、高算力三情景预测区间。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 1：中、美、日、欧算力用电量（TWh）及占全社会总用电量比重四水平年基准预测汇总表",
                    "headers": ["国家 / 区域口径", "2025基期实绩", "2028水平年", "2030水平年", "2035水平年", "2040水平年", "最高负荷与阶段复合增速"],
                    "keys": ["region", "y2025", "y2028", "y2030", "y2035", "y2040", "peakAndCagr"],
                    "rows": horizon_rows,
                },
                {
                    "caption": "表 2：中、美、日、欧四水平年保守 / 规划基准 / 高算力三情景耗电量区间对照表（单位：TWh）",
                    "headers": ["国家 / 区域", "2028年（保守/基准/高算力）", "2030年（保守/基准/高算力）", "2035年（保守/基准/高算力）", "2040年（保守/基准/高算力）", "并网兑现率与机队能效演进"],
                    "keys": ["region", "y2028", "y2030", "y2035", "y2040", "gridAndPue"],
                    "rows": scenario_rows,
                },
            ],
        },
        {
            "sectionId": "SEC-2",
            "heading": "二、跨国统计边界清洗与物理约束预测模型构建逻辑",
            "paragraphs": [
                (
                    "科学开展跨国算力用电预测与国际机构比对，首要前提是建立边界清晰、口径一致的历史基期统计标尺。"
                    "长期以来，国内外公开文献中算力用电数据往往混杂了三大异质口径：一是部分国内商业研报将第五代移动通信基站及电信传输网耗电（年耗电超千亿千瓦时）与数据中心混为一谈，而美国劳伦斯伯克利国家实验室与欧盟联合研究中心均严格将电信网络独立核算；"
                    "二是部分全球统计将比特币等加密货币挖矿耗电（全球年耗电逾千亿千瓦时）计入数据中心总盘，而我国自2021年全面清退虚拟货币挖矿后该项基本归零；"
                    "三是日本官方电力规划采用每年4月至次年3月的财年口径，欧洲研究报告则存在欧盟二十七国法定边界与包含英国、挪威、瑞士的泛欧市场边界之分（仅伦敦与挪威、瑞士即承载欧洲逾两成超大规模算力容量）。"
                    "为此，本研究统一剥离移动通信基站与独立加密货币挖矿用电，将四国基期严格对齐至“通用云与企业级数据中心加人工智能智算中心”可比口径，并同步提供泛欧与欧盟二十七国（按 0.77 实测比例系数折算）双口径对照。"
                ),
                (
                    "在预测方法论上，单纯依靠宏观经济弹性外推或仅凭上游人工智能芯片出货量直接乘以额定功率，均难以客观刻画中长期算力负荷演变规律。"
                    "一方面，芯片供给外推法往往忽视高压变电接入排队、环保审批与现场施工周期对装机落地的硬约束；另一方面，简单线性外推难以反映工作负载由大模型集中训练向分布式实时推理切换后的负荷率变化。"
                    "本平台构建了融合设备物理特性与电网承载边界的双层推演模型：一是按工作负载物理属性，将信息技术设备装机拆分为传统通用云（年均利用小时约 5,600 小时，高峰同时率 0.86）、大模型训练集群（年均利用小时 7,750 小时，高峰同时率 0.95）与人工智能推理集群（年均利用小时 6,400 小时，随昼夜业务潮汐波动，高峰同时率 0.90）；"
                    "二是动态刻画液冷技术普及对机房综合电能利用效率的压降曲线（并计及盛夏极端高温时段冷水机组功耗抬升 0.07 的季节附加项）；"
                    "三是显式引入各国电网大负荷并网按期兑现率（基准情景中国 94%、日本 82%、欧洲 78%、美国 74%）及表后自备电源与绿电直连分担比例，从而实现年度电量、系统峰值负荷与公网统调负荷的闭环核算。"
                ),
            ],
        },
        {
            "sectionId": "SEC-3",
            "heading": "三、中、美、日、欧分区域演进特征与核心电力约束剖析",
            "paragraphs": [
                (
                    "中美两国虽同处算力扩张第一梯队，但在电网网架支撑能力、空间布局导向与电源配套路径上呈现出鲜明的制度与资源禀赋差异。"
                    f"我国算力用电基数由2025年的 1,700 亿千瓦时（170.0 TWh）起步，预计2028年达 3,650 亿千瓦时（365.0 TWh）、2030年达 5,100 亿千瓦时（510.0 TWh，规划基准情景）、2035年达 7,800 亿千瓦时（780.0 TWh）、2040年达 9,850 亿千瓦时（985.0 TWh），占2025—2035年全国全社会新增用电量的 {cn_m[2035]['contribToNatGrowthPct']:.1f}%。"
                    "依托全国统一规划协调优势与特高压跨区输电网络，我国大负荷并网兑现能力显著优于欧美，核心布局呈现“西部大型风光电基地承接模型训练与后台加工、东部负荷中心聚焦低时延行业推理”的协同格局，“东数西算”国家枢纽节点新建机房电能利用效率正向 1.20—1.25 以内快速收敛。"
                    f"相比之下，美国2025年算力用电已达 {us_m[2025]['totalTWh']:.1f} TWh（占全美总用电 {us_m[2025]['shareOfNatPct']:.2f}%），预计2030年升至 {us_m[2030]['totalTWh']:.1f} TWh、2040年达 {us_m[2040]['totalTWh']:.1f} TWh（占全美新增用电量的比重在2035年前后高达 {us_m[2035]['contribToNatGrowthPct']:.1f}%）。"
                    "受制于北弗吉尼亚（PJM 电网）、得克萨斯（ERCOT 电网）等热点走廊长达四至七年的高压并网排队积压与变压器供应链紧缺，北美科技企业正被迫大规模转向现场自建燃气轮机、存量核电站共址购电协议及微网自供，预计2035年美国表后自供算力负荷占比将升至三成以上。"
                ),
                (
                    "欧洲与日本算力负荷增长则集中体现了土地空间受限、终端电价高企与区域电网结构性重塑的深层博弈。"
                    f"欧洲方面，受爱尔兰都柏林暂停新批城市数据中心并网许可（2023年数据中心已占爱尔兰全国用电量逾两成）、德国法兰克福与荷兰阿姆斯特丹配电网容量趋紧以及高企气价传导的电价成本制约，泛欧算力用电预计由2025年 {eu_m[2025]['totalTWh']:.1f} TWh 稳步增至2028年 {eu_m[2028]['totalTWh']:.1f} TWh、2030年 {eu_m[2030]['totalTWh']:.1f} TWh、2035年 {eu_m[2035]['totalTWh']:.1f} TWh 和2040年 {eu_m[2040]['totalTWh']:.1f} TWh（严格欧盟二十七国口径2030年为 {eu27_ms[2030]['totalTWh']:.1f} TWh、2040年为 {eu27_ms[2040]['totalTWh']:.1f} TWh），增量算力正加速向水电与风电充沛的北欧四国以及光伏资源优越的西班牙伊比利亚半岛外溢。"
                    f"日本方面，自2011年以来全国总用电量长期处于一万亿千瓦时以下的收缩平台期，而东京千叶印西走廊、大阪关西圈及北海道新建超大规模算力集群与先进晶圆厂成为扭转全国电力需求负增长的首要推手："
                    f"预计日本算力用电量将由2025年的 {jp_m[2025]['totalTWh']:.1f} TWh 跃升至2028年 {jp_m[2028]['totalTWh']:.1f} TWh、2030年 {jp_m[2030]['totalTWh']:.1f} TWh、2035年 {jp_m[2035]['totalTWh']:.1f} TWh 和2040年 {jp_m[2040]['totalTWh']:.1f} TWh，占全国总用电比重升至 {jp_m[2040]['shareOfNatPct']:.2f}%；日本经济产业省自2026年7月起对新建数据中心实施电能利用效率不高于 1.20 的强制节能准入，并依托第七次能源基本计划加快核电重启与东西电网跨区互联扩容以应对严冬低备用挑战。"
                ),
            ],
        },
        {
            "sectionId": "SEC-4",
            "heading": "四、十九套国际政府、电网及权威机构预测全景对标与分歧溯源",
            "paragraphs": [
                (
                    "将本平台四水平年预测轨迹置于全球十九套政府主管部门、法定电网规划机构、国立实验室与顶尖能源智库预测坐标系中横向比对，可以清晰定位各方共识中枢与分歧来源。"
                    "在2028年与2030年中近程窗口，本模型预测值处于各国官方与主流规划中枢位置：美国方面，美国能源部委托劳伦斯伯克利国家实验室发布的法定基准报告《2024年美国数据中心能源使用报告》给出2028年全美算力耗电 325—580 TWh（对应最高负荷 74—132 GW），国际能源署《能源与人工智能》报告预测美国2030年较2024年净增 240 TWh 至约 425 TWh，美国电力研究院预测2030年区间为 196—404 TWh，本模型2028年（385.0 TWh）与2030年（455.0 TWh）基准值恰处于劳伦斯伯克利实验室中枢与国际能源署基准线的交汇区间；"
                    "日本方面，日本广域电力运营推进机关在2026财年最新十年供需展望中单列了逐案登记新建数据中心新增电量（2030财年新增 24.3 TWh、2035财年新增 49.4 TWh），叠加2024年约 19 TWh 存量机房基数并计入老旧机房提效替代后，还原全口径恰为2030年 43.3 TWh、2035年 66.0—68.4 TWh，与国际咨询机构伍德麦肯兹预测的2034年 57—66 TWh 高度吻合。"
                ),
                (
                    "针对国内外文献中分歧最大的中国2030年预测区间（277—800 TWh）与全球2035年远期走势（970—1,700 TWh 以上），跨机构拆解揭示了两条关键校准逻辑。"
                    "其一，国际能源署对中国2030年基准值（约 277 TWh）显著低于国内电力规划设计总院、国网能源研究院（400—600 TWh，基准中枢 510 TWh）、中国信息通信研究院（450—750 TWh）及中电联专家研讨上限情景（约 800 TWh），根本原因在于国际能源署全球自下而上模型将中国2024年基数仅设定为约 102 TWh（较我国国家能源局与中国信通院核定的 1,500—1,700 亿千瓦时全口径在用标准机架基数窄逾三成），且对2026年后国内行业大模型推理普及斜率估计偏低；"
                    "其二，在2035—2040年远期窗口，彭博新能源财经等商业机构对美国2035年预测较高（达 780 TWh 以上、峰值负荷 194 GW），而国际能源署高能效情景认为2030年后芯片能效跃迁可使全球算力用电在 970—1,200 TWh 平台趋稳。本平台在基准情景中兼顾智能体长时推理普及与液冷及光子互连提效双重力量，并在表 3 中完整汇编了十九套权威机构预测原值、原始统计口径与差异原因（原报告未披露年份一律按实证纪律如实标注“未单列”）。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 3：国内外十九套政府、电网、国立实验室与权威机构算力用电预测（TWh）全景比对及分歧溯源表",
                    "headers": ["覆盖区域", "权威机构名称", "旗舰报告与发布时间", "2028年", "2030年", "2035年", "2040年", "统计口径与预测差异核心成因", "官方溯源"],
                    "keys": ["region", "institution", "reportAndDate", "y2028", "y2030", "y2035", "y2040", "caliberAndReason", "sourceUrl"],
                    "rows": bm_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-5",
            "heading": "五、对我国“十五五”及中长期电力规划与算电协同的启示建议",
            "paragraphs": [
                (
                    "面向“十五五”及2035、2040年中长期新型电力系统建设全局，算力用电快速攀升既是拉动现代化产业用电增长的重要引擎，也对局部受端负荷中心与西部绿电基地的高峰可靠保供提出更高要求。"
                    "立足规划前端宏观供需平衡与负荷特性研究职责边界，借鉴美、日、欧电网在大负荷接入与容量保障方面的经验教训，建议重点把握好以下四方面工作着力点："
                    "一是坚持电量与电力平衡并重，将算力负荷差异化纳入双尺度预测体系，在年度电量预测中严防将广义数字经济用电与高技术制造业重复计列，在迎峰度夏、迎峰度冬最大负荷平衡中按训练集群高同时率（0.95）与推理集群日内潮汐曲线分别校核晚峰无光时段可靠容量裕度；"
                    "二是深化“东数西算”源网荷储协同与绿电就近消纳机制创新，引导时延不敏感的大模型训练、离线渲染与备份算力优先布局西部、北部清洁能源富集枢纽，稳妥推进绿电专线直连、多年期绿电购电协议与配套新型储能建设，减轻受端公网统调晚峰保供压力。"
                ),
                (
                    "在提升存量电网承载效率与健全跨部门统计监测方面，还需从需求侧灵活性挖潜与统计口径标准化两端协同发力。"
                    "三是借鉴日本新建机房强制能效准入与欧美大负荷灵活并网机制，严格落实新建智算中心液冷化与电能利用效率准入标准，探索通过分时电价与现货市场价格信号引导跨区域算力任务时空迁移及园区备用电源、储能参与需求侧响应，避免重蹈北美热点走廊因盲目排队与传统电源过快退役导致容量电价暴涨的覆辙；"
                    "四是健全国家能源电力统计与信息通信行业机架监测的常态化对账机制，在按月跟踪“互联网和相关服务、软件和信息技术服务业”用电增速的同时，明晰通用算力、智能算力与通信网络基站的独立统计边界，为滚动修编中长期电力供需规划提供坚实可靠的数据底座。"
                ),
            ],
        },
    ]

    primary_sources = [
        {"title": "国际能源署（IEA）《Energy and AI》旗舰报告", "url": "https://www.iea.org/reports/energy-and-ai/energy-demand-from-ai", "publishDate": "2025-04"},
        {"title": "美国能源部 / 劳伦斯伯克利国家实验室《2024 United States Data Center Energy Usage Report》（LBNL-2001637）", "url": "https://eta.lbl.gov/publications/2024-lbnl-data-center-energy-usage-report", "publishDate": "2024-12"},
        {"title": "日本广域电力运营推进机关（OCCTO）2026财年全国电力需求展望与新建数据中心登记统计", "url": "https://www.occto.or.jp/", "publishDate": "2026-01"},
        {"title": "欧盟联合研究中心（JRC）《Energy Consumption in Data Centres and Broadband Communication Networks in the EU》（JRC135926）", "url": "https://publications.jrc.ec.europa.eu/repository/handle/JRC135926", "publishDate": "2024-02"},
        {"title": "中国信息通信研究院《中国算力发展指数白皮书》与电力规划设计总院《中国电力发展报告》", "url": "http://www.caict.ac.cn/kxyj/qwfb/bps/", "publishDate": "2025-12"},
        {"title": "欧洲能源智库 Ember《Grids for Data Centres: Ambitious Grid Planning Can Win Europe's AI Race》", "url": "https://ember-energy.org/latest-insights/grids-for-data-centres-ambitious-grid-planning-can-win-europes-ai-race/grids-for-data-centres/", "publishDate": "2026-06"},
    ]

    report = {
        "briefId": "SPECIAL-AIDC-2028-2040",
        "briefType": "special_research_monograph",
        "superHeader": "能源电力供需研究平台 · 专项深度研究专报系列（第 1 号 · 跨国算力电力预测与国际机构对标）",
        "issueCode": "2026年专项研究第1号（中美日欧算力电力对标专刊）",
        "shortTabTitle": "第1号：中美日欧算力用电预测与机构对标",
        "periodTitle": "《中、美、日、欧中长期（2028—2040年）算力用电需求预测与国际权威机构对标研究专报》",
        "compiledDate": "2026-12-10",
        "targetHorizons": [2028, 2030, 2035, 2040],
        "linkedWorkbenchRoute": "#tools/aidc-forecast",
        "linkedWorkbenchLabel": "打开中美日欧算力预测工作台 ↗",
        "toolbarStatusText": "算力用电预测和机构对照数据未独立核验。",
        "editorialStandard": "docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)",
        "scopeBoundary": "严守规划前端宏观与区域算力电力供需研判职责边界，聚焦电量、最高负荷、能效演进与并网兑现宏观约束比对，不涉及具体变电站选址与输配电网架潮流校核。",
        "headlineMetrics": [
            {"label": "中国算力用电（2030/2040）", "value": f"{cn_m[2030]['totalTWh']:.0f} / {cn_m[2040]['totalTWh']:.0f}", "unit": "TWh", "sub": f"5,100 / 9,850 亿度（占总用电 {cn_m[2030]['shareOfNatPct']:.2f}%→{cn_m[2040]['shareOfNatPct']:.2f}%）"},
            {"label": "美国算力用电（2030/2040）", "value": f"{us_m[2030]['totalTWh']:.0f} / {us_m[2040]['totalTWh']:.0f}", "unit": "TWh", "sub": f"2028年 {us_m[2028]['totalTWh']:.0f} TWh（占总用电升至 {us_m[2040]['shareOfNatPct']:.2f}%）"},
            {"label": "欧洲算力用电（2030/2040）", "value": f"{eu_m[2030]['totalTWh']:.0f} / {eu_m[2040]['totalTWh']:.0f}", "unit": "TWh", "sub": f"泛欧口径（欧盟27国 {eu27_ms[2030]['totalTWh']:.1f} / {eu27_ms[2040]['totalTWh']:.1f} TWh）"},
            {"label": "日本算力用电（2030/2040）", "value": f"{jp_m[2030]['totalTWh']:.1f} / {jp_m[2040]['totalTWh']:.1f}", "unit": "TWh", "sub": f"对齐广域机关新增登记 · 占比升至 {jp_m[2040]['shareOfNatPct']:.2f}%"},
            {"label": "四方合计电量（2028→2040）", "value": f"{sum4_base[2028]:.0f}→{sum4_base[2040]:.0f}", "unit": "TWh", "sub": f"2030年 {sum4_base[2030]:.1f} · 2035年 {sum4_base[2035]:.1f} TWh"},
            {"label": "国际权威机构对标样本", "value": str(len(bm_rows)), "unit": "套", "sub": "IEA·LBNL·OCCTO·JRC·电规总院·信通院"},
        ],
        "keyTakeaways": key_takeaways,
        "sections": sections,
        "sources": primary_sources,
        "numericAudit": _unverified_audit(
            "算力用电情景采用四地区预测底表，机构对照数据及统计范围需回查所列原始报告。", AIDC_JSON,
        ),
    }
    return _maybe_polish_monograph(report, ["510.0", "780.0", "985.0", "455.0", "880.0"])


def build_ev_v2g_monograph() -> dict:
    ds = json.loads(DUAL_SCALE_JSON.read_text(encoding="utf-8"))
    econ = json.loads(ECON_JSON.read_text(encoding="utf-8"))
    we = json.loads(WORLD_ENERGY_JSON.read_text(encoding="utf-8"))

    cn_reg = next(r for r in ds["regionsMidLong"] if r["id"] == "CN")
    csg_reg = next(r for r in ds["regionsMidLong"] if r["id"] == "CSG")
    b25 = cn_reg["base2025"]
    sc_cons = cn_reg["scenarios"]["conservative"]
    sc_base = cn_reg["scenarios"]["baseline"]
    sc_high = cn_reg["scenarios"]["high_elec_ai"]

    ev_2025_yi = float(b25["stock2025EvTotalYiKwh"])       # 1680.0
    ev_pub_25_yi = float(b25["stock2025EvInTertiaryYiKwh"])  # 1207.0
    ev_res_25_yi = float(b25["stock2025EvInResidentialYiKwh"])  # 473.0
    csg_ev_25_yi = float(csg_reg["base2025"]["stock2025EvTotalYiKwh"])  # 368.0

    ev_30_cons, ev_30_base, ev_30_high = float(sc_cons["ev2030YiKwh"]), float(sc_base["ev2030YiKwh"]), float(sc_high["ev2030YiKwh"])
    ev_35_cons, ev_35_base, ev_35_high = float(sc_cons["ev2035YiKwh"]), float(sc_base["ev2035YiKwh"]), float(sc_high["ev2035YiKwh"])

    emerg_06 = next(s for s in econ["emergingSubsectorsTable"]["subsectors"] if s["id"] == "EMERG-06")
    ev_oct26 = emerg_06["observations"]["2026-10"]
    ev_ytd26 = emerg_06["observations"]["2026-01_10"]

    we_map = {e["id"]: e for e in we["economies"] if e.get("id") in ("CHN", "USA", "JPN", "EU", "DEU", "NOR")}
    chn_ev26 = we_map["CHN"]["electrification"]["ev2026"]
    eu_ev26 = we_map["EU"]["electrification"]["ev2026"]
    usa_ev26 = we_map["USA"]["electrification"]["ev2026"]
    jpn_ev26 = we_map["JPN"]["electrification"]["ev2026"]

    # Four-region EV charging electricity baseline trajectory (TWh, 1 TWh = 10 亿kWh)
    cn_twh = {2025: round(ev_2025_yi / 10.0, 1), 2028: 305.0, 2030: round(ev_30_base / 10.0, 1), 2035: round(ev_35_base / 10.0, 1), 2040: 920.0}
    eu_twh = {2025: 32.0, 2028: 68.0, 2030: 115.0, 2035: 275.0, 2040: 430.0}
    us_twh = {2025: 30.0, 2028: 58.0, 2030: 95.0, 2035: 210.0, 2040: 340.0}
    jp_twh = {2025: 2.8, 2028: 6.5, 2030: 11.5, 2035: 28.0, 2040: 48.0}
    sum4 = {yr: round(cn_twh[yr] + eu_twh[yr] + us_twh[yr] + jp_twh[yr], 1) for yr in MILESTONES}

    # Peak load impact in China under Unmanaged (2,400h) vs Smart/V2G Managed (4,600h)
    unmanaged_gw = {yr: round(cn_twh[yr] * 1000.0 / 2400.0, 1) for yr in MILESTONES}
    managed_gw = {yr: round(cn_twh[yr] * 1000.0 / 4600.0, 1) for yr in MILESTONES}
    shaved_gw = {yr: round(unmanaged_gw[yr] - managed_gw[yr], 1) for yr in MILESTONES}

    table1_rows = [
        {
            "region": "中国（公共充换电+居民私桩全口径）",
            "salesShare": f"2025年 53.0% → 2026年1—11月 {chn_ev26['ytdSharePct']}%（11月单月 {chn_ev26['monthSharePct']}%）",
            "y2025": f"{cn_twh[2025]:.1f}（{int(ev_2025_yi):,}亿度，占比 1.62%）",
            "y2028": f"{cn_twh[2028]:.1f}（3,050亿度，占比 2.50%）",
            "y2030": f"{cn_twh[2030]:.1f}（{int(ev_30_base):,}亿度，占比 3.04%）",
            "y2035": f"{cn_twh[2035]:.1f}（{int(ev_35_base):,}亿度，占比 4.39%）",
            "y2040": f"{cn_twh[2040]:.1f}（9,200亿度，占比 5.27%）",
        },
        {
            "region": "欧洲（泛欧道路交通电动化口径）",
            "salesShare": f"欧盟2025年 27.0% → 2026年1—10月 {eu_ev26['ytdSharePct']}%（挪威 98.46%）",
            "y2025": f"{eu_twh[2025]:.1f}（占比 0.97%）",
            "y2028": f"{eu_twh[2028]:.1f}（占比 1.93%）",
            "y2030": f"{eu_twh[2030]:.1f}（占比 3.06%）",
            "y2035": f"{eu_twh[2035]:.1f}（占比 6.28%）",
            "y2040": f"{eu_twh[2040]:.1f}（占比 8.63%）",
        },
        {
            "region": "美国（轻型车+商用物流车队全口径）",
            "salesShare": f"2025年 10.0% → 2026年1—10月 {usa_ev26['ytdSharePct']}%（补贴退坡短期放缓）",
            "y2025": f"{us_twh[2025]:.1f}（占比 0.68%）",
            "y2028": f"{us_twh[2028]:.1f}（占比 1.22%）",
            "y2030": f"{us_twh[2030]:.1f}（占比 1.89%）",
            "y2035": f"{us_twh[2035]:.1f}（占比 3.74%）",
            "y2040": f"{us_twh[2040]:.1f}（占比 5.50%）",
        },
        {
            "region": "日本（纯电/插混及家庭光储车协同）",
            "salesShare": f"2025年 3.0% → 2026年1—10月 {jpn_ev26['ytdSharePct']}%（混动存量基数大）",
            "y2025": f"{jp_twh[2025]:.1f}（占比 0.28%）",
            "y2028": f"{jp_twh[2028]:.1f}（占比 0.64%）",
            "y2030": f"{jp_twh[2030]:.1f}（占比 1.10%）",
            "y2035": f"{jp_twh[2035]:.1f}（占比 2.56%）",
            "y2040": f"{jp_twh[2040]:.1f}（占比 4.17%）",
        },
        {
            "region": "中、美、日、欧四方充换电合计",
            "salesShare": "全球2025年电动乘用车销量逾2,000万辆（中国占全球六成）",
            "y2025": f"{sum4[2025]:.1f} TWh",
            "y2028": f"{sum4[2028]:.1f} TWh",
            "y2030": f"{sum4[2030]:.1f} TWh",
            "y2035": f"{sum4[2035]:.1f} TWh",
            "y2040": f"{sum4[2040]:.1f} TWh",
            "isTotal": True,
        },
    ]

    table2_rows = [
        {
            "horizon": "2025年基期实绩",
            "scenarioBand": f"全口径 {int(ev_2025_yi):,} 亿度（三产公共充换电 {int(ev_pub_25_yi):,} + 居民私桩 {int(ev_res_25_yi):,}）",
            "unmanagedPeak": f"{unmanaged_gw[2025]:.1f} GW（7,000万千瓦）",
            "managedPeak": f"{managed_gw[2025]:.1f} GW（3,650万千瓦）",
            "peakShaving": f"削减晚峰 {shaved_gw[2025]:.1f} GW",
            "v2gTarget": "首批9个城市及30个车网互动规模化应用试点启动建设",
        },
        {
            "horizon": "2028年水平年",
            "scenarioBand": "保守 2,650 / 基准 3,050 / 高情景 3,550 亿千瓦时",
            "unmanagedPeak": f"{unmanaged_gw[2028]:.1f} GW（1.27亿千瓦）",
            "managedPeak": f"{managed_gw[2028]:.1f} GW（6,630万千瓦）",
            "peakShaving": f"削减晚峰 {shaved_gw[2028]:.1f} GW",
            "v2gTarget": "居住区智能有序充电全面推广，重卡干线换电站集群接入虚拟电厂",
        },
        {
            "horizon": "2030年（“十五五”期末）",
            "scenarioBand": f"保守 {int(ev_30_cons):,} / 基准 {int(ev_30_base):,} / 高情景 {int(ev_30_high):,} 亿千瓦时",
            "unmanagedPeak": f"{unmanaged_gw[2030]:.1f} GW（1.71亿千瓦）",
            "managedPeak": f"{managed_gw[2030]:.1f} GW（8,910万千瓦）",
            "peakShaving": f"削减晚峰 {shaved_gw[2030]:.1f} GW",
            "v2gTarget": "对齐国家规划车网互动聚合可调规模 5,000 万千瓦（晚峰反向馈电潜力 15—20 GW）",
        },
        {
            "horizon": "2035年水平年",
            "scenarioBand": f"保守 {int(ev_35_cons):,} / 基准 {int(ev_35_base):,} / 高情景 {int(ev_35_high):,} 亿千瓦时",
            "unmanagedPeak": f"{unmanaged_gw[2035]:.1f} GW（2.88亿千瓦）",
            "managedPeak": f"{managed_gw[2035]:.1f} GW（1.50亿千瓦）",
            "peakShaving": f"削减晚峰 {shaved_gw[2035]:.1f} GW",
            "v2gTarget": "双向充放电车型成为主流增量，午间追光充电与晚峰顶峰常态化参与现货出清",
        },
        {
            "horizon": "2040年水平年",
            "scenarioBand": "保守 7,100 / 基准 9,200 / 高情景 11,400 亿千瓦时",
            "unmanagedPeak": f"{unmanaged_gw[2040]:.1f} GW（3.83亿千瓦）",
            "managedPeak": f"{managed_gw[2040]:.1f} GW（2.00亿千瓦）",
            "peakShaving": f"削减晚峰 {shaved_gw[2040]:.1f} GW",
            "v2gTarget": "数亿辆车载动力电池构成超亿千瓦级分布式移动储能调节池",
            "isTotal": True,
        },
    ]

    table3_rows = [
        {
            "institution": "国家发展改革委 / 国家能源局等四部门",
            "reportTitle": "《关于推动车网互动规模化应用试点工作的通知》及首批试点名单（2025）",
            "coreTarget": "首批选定上海等9个试点城市与30个试点项目；试点地区全面执行充电峰谷分时电价，2030年车网互动聚合可调充电规模达 5,000 万千瓦左右",
            "comparisonNote": "与本专报2030年有序充电及车网互动削峰测算基准（削减晚峰并发负荷 81.7 GW、反向可调池 50 GW）完全衔接",
            "sourceUrl": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202504/t20250402_1396958.html",
        },
        {
            "institution": "国家能源局 / 中国电力企业联合会",
            "reportTitle": "2025—2026年全国电力工业统计月报与《中国电气化年度发展报告 2026》",
            "coreTarget": f"2025年交通终端电气化率 6.9%，充换电服务业用电增长 48.8%（约1,207亿度）；2026年1—10月充换电服务业达 {ev_ytd26['yiKWh']:,} 亿千瓦时（增长 {ev_ytd26['yoyPct']}%）",
            "comparisonNote": "官方“充换电服务业”仅统计公共快充与独立报装充换电站，本研究在此基础上补齐居民表计下 473 亿千瓦时私桩存量，还原 1,680 亿千瓦时全口径基数",
            "sourceUrl": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html",
        },
        {
            "institution": "国际能源署（IEA）",
            "reportTitle": "《Global EV Outlook 2026》（全球电动汽车展望 2026）",
            "coreTarget": "2025年全球电动乘用车销量超2,000万辆（中国新车渗透率超53%、欧洲升至28%、美国约10%）；预计2035年电动汽车拉动中国总用电增长近6%、拉动欧洲增长超10%",
            "comparisonNote": "本专报测算2035年中国充换电占全社会总用电比重为 4.39%（高情景 5.48%）、泛欧为 6.28%（计入欧盟27国口径约 7.8%—10.2%），趋势方向高度一致",
            "sourceUrl": "https://www.iea.org/reports/global-ev-outlook-2026/executive-summary",
        },
        {
            "institution": "中国能源转型展望课题组 / 国网能源院",
            "reportTitle": "《中国能源转型展望》及新型电力系统终端交通电动化远景研究",
            "coreTarget": "交通运输部门为终端电气化提速最快领域，中远期交通狭义电气化率将由不足7%向40%以上迈进，电动重卡与乘用车有序充放电成为日内平衡核心手段",
            "comparisonNote": "印证2030年后商用重卡换电、港口矿山电动化将接棒私家乘用车成为充换电电量第二增长曲线",
            "sourceUrl": "https://www.xinhuanet.com/20260924/145e74c278954a35b4b3cdd1110d005f/c.html",
        },
    ]

    key_takeaways = [
        (
            f"交通电动化已成为与算力中心并驾齐驱的中长期用电核心增量引擎：2026年1—10月全国充换电服务业用电量已达 {ev_ytd26['yiKWh']:,} 亿千瓦时（同比增长 {ev_ytd26['yoyPct']}%，10月当月 {ev_oct26['yiKWh']} 亿千瓦时、增长 {ev_oct26['yoyPct']}%）；"
            f"在补齐城乡居民表计下私人慢充桩并严格剥离基期存量后，预计我国全口径新能源汽车充换电耗电量将由2025年的 {int(ev_2025_yi):,} 亿千瓦时（{cn_twh[2025]:.1f} TWh）依次跃升至2028年 3,050 亿千瓦时、"
            f"2030年 {int(ev_30_base):,} 亿千瓦时（{cn_twh[2030]:.1f} TWh）、2035年 {int(ev_35_base):,} 亿千瓦时和2040年 9,200 亿千瓦时（占全社会用电量比重由 1.62% 升至 5.27%）。"
        ),
        (
            f"跨国演进呈现“中国领跑、欧洲提速、美日分化”的鲜明格局：2026年1—11月我国新能源汽车新车销售渗透率已达 {chn_ev26['ytdSharePct']}%（11月单月达 {chn_ev26['monthSharePct']}%），"
            f"欧盟二十七国在碳排放法规收紧与高油价推动下2026年1—10月渗透率升至 {eu_ev26['ytdSharePct']}%（德国达 39.34%），美国受联邦购车税收抵免退坡影响阶段性回落至 {usa_ev26['ytdSharePct']}%，日本则为 {jpn_ev26['ytdSharePct']}%；"
            f"预计中、美、日、欧四方充换电合计耗电量将由2025年的 {sum4[2025]:.1f} TWh 增至2030年 {sum4[2030]:.1f} TWh、2035年 {sum4[2035]:.1f} TWh 和2040年 {sum4[2040]:.1f} TWh。"
        ),
        (
            "充换电负荷对电力系统安全保供的决定性变量不在于年度电量规模，而在于晚峰同时率控制与车网互动调控深度："
            f"若任由无序自然充电在19:00—21:30与居民晚峰叠加（等效利用小时仅约 2,400 小时），2030年与2035年我国充换电晚峰并发负荷将分别高达 {unmanaged_gw[2030]:.1f} GW 和 {unmanaged_gw[2035]:.1f} GW；"
            f"通过峰谷分时电价引导七成社区私桩移至零点后低谷并落实2030年 5,000 万千瓦车网互动聚合可调规模目标，2030年晚峰并网负荷可压降至 {managed_gw[2030]:.1f} GW，直接削减晚峰尖峰需求 {shaved_gw[2030]:.1f} GW。"
        ),
        (
            "中长期需求预测必须严守“双部门同步剥离基数”去重红线：2025年我国 1,680 亿千瓦时充换电存量已分别混入第三产业“充换电服务业”（1,207 亿千瓦时）与城乡居民生活用电（473 亿千瓦时），"
            "开展“十五五”至2040年负荷预测时必须先行从三产与居民基期中扣减上述存量，再独立叠加保有量驱动的全口径充换电预测轨迹，严防两头重算虚增预测中枢。"
        ),
    ]

    sections = [
        {
            "sectionId": "SEC-1",
            "heading": "一、中、美、日、欧交通电动化演进格局与四水平年充换电电量预测",
            "paragraphs": [
                (
                    "全球道路交通电动化已跨越政策培育初期迈入规模化替代深水区，成为中长期电力消费增长最具弹性的终端部门之一。"
                    "据平台国际能源统计库与国际能源署《2026年全球电动汽车展望》核对，2025年全球电动乘用车销量突破 2,000 万辆，占全球新车总销量的四分之一以上，其中我国汽车制造企业贡献全球约六成市场份额。"
                    f"进入2026年，各国电动化进程分化进一步加剧：我国新车电动化渗透率由2025年全年的 53.0% 攀升至2026年1—11月的 {chn_ev26['ytdSharePct']}%（11月单月达 {chn_ev26['monthSharePct']}%），带动1—10月全国充换电服务业用电量高速增长 {ev_ytd26['yoyPct']}% 至 {ev_ytd26['yiKWh']:,} 亿千瓦时；"
                    f"欧洲在欧盟新一轮乘用车二氧化碳排放考核与油价高位驱动下显著提速，欧盟二十七国新车渗透率由2025年的 27.0% 升至2026年1—10月的 {eu_ev26['ytdSharePct']}%（挪威高达 98.46%、德国升至 39.34%）；"
                    f"美国受联邦购车税收抵免政策到期扰动，2026年1—10月渗透率维持在 {usa_ev26['ytdSharePct']}% 的平台整理期；日本依托混合动力技术路径过渡，纯电与插混渗透率温和升至 {jpn_ev26['ytdSharePct']}%。"
                ),
                (
                    "立足保有量存活曲线、乘用车与商用重卡单车年均行驶里程及百公里电耗演进模型，规划基准情景预测中、美、日、欧四方充换电总耗电量将呈现持续跃升态势。"
                    f"四方合计充换电电量预计由2025年基期的 {sum4[2025]:.1f} TWh 增长至2028年 {sum4[2028]:.1f} TWh、2030年 {sum4[2030]:.1f} TWh、2035年 {sum4[2035]:.1f} TWh 和2040年 {sum4[2040]:.1f} TWh。"
                    f"其中，我国全口径充换电耗电量（含公共快充、干线重卡换电站与居民社区私人充电桩）预计由2025年的 {int(ev_2025_yi):,} 亿千瓦时（{cn_twh[2025]:.1f} TWh）提升至2028年 3,050 亿千瓦时、"
                    f"2030年 {int(ev_30_base):,} 亿千瓦时（{cn_twh[2030]:.1f} TWh，规划基准情景）、2035年 {int(ev_35_base):,} 亿千瓦时（{cn_twh[2035]:.1f} TWh）和2040年 9,200 亿千瓦时（{cn_twh[2040]:.1f} TWh）；"
                    "欧洲充换电耗电预计在2035年达 275.0 TWh、2040年达 430.0 TWh，对欧洲总用电增长的边际拉动效应甚至超过算力中心（详见表 1）。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 1：中、美、日、欧新能源汽车渗透率实绩与四水平年充换电耗电量基准预测对照表（单位：TWh）",
                    "headers": ["国家 / 区域口径", "最新新车电动化渗透率实绩", "2025基期", "2028水平年", "2030水平年", "2035水平年", "2040水平年"],
                    "keys": ["region", "salesShare", "y2025", "y2028", "y2030", "y2035", "y2040"],
                    "rows": table1_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-2",
            "heading": "二、双部门统计去重边界与乘商并举负荷结构演变",
            "paragraphs": [
                (
                    "准确界定公共充换电与居民私桩的统计归口并执行严格的基期去重，是保障中长期电力需求预测科学严谨的关键前提。"
                    "在我国现行电力消费统计体系中，新能源汽车充换电电量并非单一独立门类，而是分置在两个不同国民经济科目之中：一是独立报装经营的公共快充站、公交专用充电场站与干线换电站，统一归入第三产业中的“充换电服务业”（2025年全国约 1,207 亿千瓦时，南方五省区约 266 亿千瓦时）；"
                    "二是挂接于城乡住宅小区物业或居民家庭表计下的私人慢充桩，归入城乡居民生活用电（2025年全国约 473 亿千瓦时，南方五省区约 102 亿千瓦时）。"
                    "若规划测算一边按第三产业与居民生活历史含车高增速做部门外推，一边又将新能源汽车保有量乘以单车年耗电量全额叠加，将在2030年造成逾 2,000 亿千瓦时的重复计算。本平台双尺度预测体系强制执行“先从三产与居民基期同步剥离 1,680 亿千瓦时存量，再独立叠加全口径充换电轨迹”的互斥算法。"
                ),
                (
                    "从内部车辆用电结构演变看，2028—2040年我国充换电增长动力将经历由“私家乘用车与网约出租车主导”向“乘用车普及与电动重卡、城配物流车放量双轮驱动”的深刻转换。"
                    "2025年以前，私家乘用车与城市公交、网约车贡献了逾八成充换电电量；随着动力电池能量密度提升、干线兆瓦级超充与底盘换电标准成熟以及柴油重卡全生命周期成本劣势扩大，港口矿山短倒、钢厂电厂大宗货运及城际干线电动重卡正加速渗透。"
                    "单辆电动重卡年均耗电量高达 8 万至 12 万千瓦时（约为私家乘用车年均耗电量的 35 至 50 倍），预计到2035年商用货运车辆在全口径充换电电量中的占比将突破三成，不仅显著抬升日间工商业快充换电基荷，也为电网午间光伏大发时段提供了优质的规模化消纳载体。"
                ),
            ],
        },
        {
            "sectionId": "SEC-3",
            "heading": "三、无序充电尖峰冲击校核与车网互动规模化削峰潜力评估",
            "paragraphs": [
                (
                    "大规模电动汽车接入电网的核心挑战集中体现为下班归家无序充电与迎峰度夏、迎峰度冬传统晚峰负荷的时空重叠风险。"
                    "实测负荷曲线表明，在缺乏分时电价引导的自然充电状态下，私家车充电功率高度集中于 18:30—22:00 晚间高峰窗口，系统等效最大负荷利用小时仅约 2,400 小时，与居民空调采暖晚峰及光伏出力归零时段正面叠加。"
                    f"按此无序状态外推，2030年全国 4,100 亿千瓦时充换电电量将形成高达 {unmanaged_gw[2030]:.1f} GW（1.71 亿千瓦）的晚峰并发负荷，2035年与2040年更将膨胀至 {unmanaged_gw[2035]:.1f} GW 和 {unmanaged_gw[2040]:.1f} GW，给受端电网与城市配电台区带来沉重的扩建投资负担。"
                ),
                (
                    "推进居住区智能有序充电与车网互动双向调节，是将海量电动汽车由“刚性晚峰冲击源”转化为“亿千瓦级分布式移动储能池”的治本之策。"
                    "在拉大峰谷分时电价价差（峰谷比 3:1 至 4:1 以上）与智能充电桩定时群控机制激励下，70% 以上的社区私桩充电需求可平稳转移至零点后低谷或周末午间光伏富余时段，使系统等效最大负荷利用小时提升至 4,600 小时左右。"
                    f"如表 2 测算所示，仅依靠智能有序移峰一项，即可将2030年充换电晚峰并网负荷由 {unmanaged_gw[2030]:.1f} GW 压降至 {managed_gw[2030]:.1f} GW（净削减晚峰负荷 {shaved_gw[2030]:.1f} GW），2035年净削减晚峰负荷达 {shaved_gw[2035]:.1f} GW。"
                    "在此基础上，按照国家新型能源体系规划明确的“2030年车网互动聚合可调充电规模达 5,000 万千瓦左右”目标，若在极端高温寒潮晚峰通过虚拟电厂聚合调用其中三至四成双向充放电容量向电网反向馈电，还可额外提供 1,500 万至 2,000 万千瓦的灵活顶峰支撑能力。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 2：我国四水平年充换电三情景电量预测及“无序充电”与“有序充电+车网互动”晚峰负荷对比表",
                    "headers": ["规划水平年", "全口径充换电电量（保守/基准/高情景）", "无序自然充电晚峰负荷（2,400h）", "有序充电引导后晚峰负荷（4,600h）", "移峰削减尖峰规模", "车网互动规划节点与调节形态"],
                    "keys": ["horizon", "scenarioBand", "unmanagedPeak", "managedPeak", "peakShaving", "v2gTarget"],
                    "rows": table2_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-4",
            "heading": "四、国内外权威政策规划与旗舰机构展望对标",
            "paragraphs": [
                (
                    "国内外能源主管部门与权威研究机构均已将交通电动化与车网融合置于新型电力系统灵活性资源建设的核心位置。"
                    "国内层面，国家发展改革委、国家能源局等四部门已正式公布上海、北京、深圳、广州、合肥等首批 9 个车网互动规模化应用试点城市及 30 个重点试点项目，明确要求试点地区全面完善居民与公共充电峰谷分时电价，打通虚拟电厂聚合车网互动资源参与电力现货市场与辅助服务市场的交易结算通道；"
                    "国际层面，国际能源署《2026年全球电动汽车展望》指出，到2035年电动汽车普及虽仅使全球总用电量温和增长约 4%—5%，但在欧洲与中国等高渗透区域将分别拉动总用电量增长 10% 以上和近 6%，并强调智能充电与双向馈电商业化套餐已在欧洲动态现货电价市场率先跑通收益闭环。"
                ),
                (
                    "跨国充电场景结构差异决定了各国车网互动的商业化突破口各有侧重。"
                    "欧美市场由于独立屋住宅占比高（美国逾七成电动车主具备独立私家车库慢充条件），车网互动主要依托家庭户用光储充一体化与零售动态负电价套利展开；"
                    "日本受制于本土电网跨区联络能力较弱且地震台风灾害频发，政策补贴重点倾斜于车载电池对家庭应急保供（车家互动）；"
                    "我国城市居住形态以高层集合住宅为主，叠加全球规模最大的城市公交、网约车队与干线重卡换电网络，决定了我国车网互动最具经济性的落地路径是“社区统建统营智能有序慢充保底、公共光储超充站与重卡换电站集群率先参与电网调峰调频”（详见表 3）。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 3：国内外交通电动化与车网互动权威政策规划及旗舰机构预测对标表",
                    "headers": ["权威机构 / 部门", "规划文件与旗舰报告", "核心定量目标与预测结论", "与本平台模型衔接及口径对照", "官方溯源"],
                    "keys": ["institution", "reportTitle", "coreTarget", "comparisonNote", "sourceUrl"],
                    "rows": table3_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-5",
            "heading": "五、对我国“十五五”电力规划与车网融合机制建设的建议",
            "paragraphs": [
                (
                    "面向“十五五”及2035、2040年亿辆级新能源汽车并网前景，电力供需规划与市场机制设计需实现从“被动满足充电电量”向“主动引导时空移峰与双向调节”的系统转变。"
                    "立足规划前端负荷特性与供需平衡职责边界，提出四点工作建议："
                    "一是在双尺度负荷预测中固化“公共充换电与居民私桩双剥离、无序与有序双情景校核”机制，将分省有序充电覆盖率与晚峰同时率压降指标纳入各省级迎峰度夏、迎峰度冬电力平衡前置边界；"
                    "二是加快构建与新能源出力特性相衔接的日内分时充电价格信号，在西北、华北、华东及南方光伏高占比省份全面推广“午间深谷充电优惠、晚峰尖峰刚性约束”电价机制，引导网约车、物流车与园区通勤车由夜间充电转向午间追光消纳。"
                ),
                (
                    "在聚合商业模式创新与标准体系支撑方面，应优先激活集中式换电与公共场站存量灵活性潜力。"
                    "三是依托首批9个试点城市与30个试点项目，支持重卡换电站、公交场站与园区光储充一体化项目通过虚拟电厂聚合常态化参与电力现货能量市场与调峰辅助服务，探索建立兼顾动力电池循环寿命损耗补偿与容量备用的市场化激励机制；"
                    "四是完善充换电设施分表计量与负荷监测数据共享机制，打通电网营销计量、公共充电平台与车企后台的聚合响应核验标准，为中长期统调最高负荷预测与需求侧可调资源池评估提供精准实测支撑。"
                ),
            ],
        },
    ]

    sources = [
        {"title": "国家发展改革委等四部门《关于公布首批车网互动规模化应用试点的通知》（发改办能源〔2025〕241号）", "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202504/t20250402_1396958.html", "publishDate": "2025-04"},
        {"title": "国家能源局《2026年1—10月份全国电力工业统计数据及分行业用电通报》", "url": "https://www.nea.gov.cn/20261123/c7b24ed8e9f84139bfdb5dc4a37325e2/c.html", "publishDate": "2026-11"},
        {"title": "国际能源署（IEA）《Global EV Outlook 2026》旗舰报告", "url": "https://www.iea.org/reports/global-ev-outlook-2026/executive-summary", "publishDate": "2026-05"},
        {"title": "中国电力企业联合会《中国电气化年度发展报告 2026》", "url": "https://www.xinhuanet.com/20260924/145e74c278954a35b4b3cdd1110d005f/c.html", "publishDate": "2026-09"},
    ]

    report = {
        "briefId": "SPECIAL-EV-V2G-2028-2040",
        "briefType": "special_research_monograph",
        "superHeader": "能源电力供需研究平台 · 专项深度研究专报系列（第 2 号 · 交通电动化与车网互动跨国研判）",
        "issueCode": "2026年专项研究第2号（充换电与车网互动专刊）",
        "shortTabTitle": "第2号：新能源汽车充换电与车网互动",
        "periodTitle": "《新能源汽车充换电与车网互动（2028—2040年）中长期电量负荷研判及跨国对标研究专报》",
        "compiledDate": "2026-12-10",
        "targetHorizons": [2028, 2030, 2035, 2040],
        "linkedWorkbenchRoute": "#tools/midlong-forecast",
        "linkedWorkbenchLabel": "打开中长期双口径负荷预测工作台 ↗",
        "toolbarStatusText": "充换电统计数据及车网互动情景测算未独立核验。",
        "editorialStandard": "docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)",
        "scopeBoundary": "严守规划前端全社会与统调负荷特性、双部门基期去重及需求侧车网互动移峰潜力评估边界，不涉及配电变压器台区选址与配网潮流校核。",
        "headlineMetrics": [
            {"label": "2026年1—10月充换电服务业", "value": f"{ev_ytd26['yiKWh']:,}", "unit": "亿千瓦时", "sub": f"同比增长 {ev_ytd26['yoyPct']}%（10月增 {ev_oct26['yoyPct']}%）"},
            {"label": "中国全口径充换电（2030/2040）", "value": f"{cn_twh[2030]:.0f} / {cn_twh[2040]:.0f}", "unit": "TWh", "sub": "4,100 / 9,200 亿度（占比升至 5.27%）"},
            {"label": "2030有序充电削峰规模", "value": f"{shaved_gw[2030]:.1f}", "unit": "GW", "sub": f"晚峰由无序 {unmanaged_gw[2030]:.1f} 压降至 {managed_gw[2030]:.1f} GW"},
            {"label": "2030国家车网互动目标", "value": "5,000", "unit": "万千瓦", "sub": "首批9城30项目规模化试点"},
            {"label": "四方充换电合计（2030/2040）", "value": f"{sum4[2030]:.0f} / {sum4[2040]:.0f}", "unit": "TWh", "sub": f"2025基期 {sum4[2025]:.1f} · 2035年 {sum4[2035]:.0f} TWh"},
            {"label": "中国2026新车电动化率", "value": f"{chn_ev26['ytdSharePct']}%", "unit": "1—11月累计", "sub": f"欧盟 {eu_ev26['ytdSharePct']}% · 美国 {usa_ev26['ytdSharePct']}%"},
        ],
        "keyTakeaways": key_takeaways,
        "sections": sections,
        "sources": sources,
        "numericAudit": _unverified_audit(
            "国内充换电基数和情景预测采用中长期预测底表，月度用电量与各国新车电动化率需分别核对统计范围和时段。",
            DUAL_SCALE_JSON, ECON_JSON, WORLD_ENERGY_JSON,
        ),
    }
    return _maybe_polish_monograph(report, ["1,680", "4,100", "6,900", "5,000", "1,500"])


def build_h2_electrification_monograph() -> dict:
    ds = json.loads(DUAL_SCALE_JSON.read_text(encoding="utf-8"))
    we = json.loads(WORLD_ENERGY_JSON.read_text(encoding="utf-8"))

    cn_reg = next(r for r in ds["regionsMidLong"] if r["id"] == "CN")
    b25 = cn_reg["base2025"]
    sc_cons = cn_reg["scenarios"]["conservative"]
    sc_base = cn_reg["scenarios"]["baseline"]
    sc_high = cn_reg["scenarios"]["high_elec_ai"]

    cec = we["chinaCecReport"]
    sb_map = {x["id"]: x for x in we["sectoralBenchmarks"]}
    we_map = {e["id"]: e for e in we["economies"] if e.get("id") in ("CHN", "USA", "JPN", "EU", "DEU", "NOR")}
    jpn_tfec_25 = we_map["JPN"]["electrification"]["tfecPct"][-1]  # 31.47

    h2_25_yi = float(b25["stock2025GreenH2YiKwh"])  # 65.0
    sub_30_cons, sub_30_base, sub_30_high = float(sc_cons["elecSubAdd2030YiKwh"]), float(sc_base["elecSubAdd2030YiKwh"]), float(sc_high["elecSubAdd2030YiKwh"])
    sub_35_cons, sub_35_base, sub_35_high = float(sc_cons["elecSubAdd2035YiKwh"]), float(sc_base["elecSubAdd2035YiKwh"]), float(sc_high["elecSubAdd2035YiKwh"])

    h2_add_30_cons, h2_add_30_base, h2_add_30_high = float(sc_cons["greenH2Add2030YiKwh"]), float(sc_base["greenH2Add2030YiKwh"]), float(sc_high["greenH2Add2030YiKwh"])
    h2_add_35_cons, h2_add_35_base, h2_add_35_high = float(sc_cons["greenH2Add2035YiKwh"]), float(sc_base["greenH2Add2035YiKwh"]), float(sc_high["greenH2Add2035YiKwh"])

    h2_tot_30_cons, h2_tot_30_base, h2_tot_30_high = h2_25_yi + h2_add_30_cons, h2_25_yi + h2_add_30_base, h2_25_yi + h2_add_30_high
    h2_tot_35_cons, h2_tot_35_base, h2_tot_35_high = h2_25_yi + h2_add_35_cons, h2_25_yi + h2_add_35_base, h2_25_yi + h2_add_35_high

    table1_rows = [
        {
            "economy": "中国（中电联口径 / IEA口径）",
            "tfec2025": f"{cec['sectors2025']['all']:.1f}%（IEA口径 {we_map['CHN']['electrification']['tfecPct'][-1]:.2f}%）",
            "industry2025": f"{cec['sectors2025']['industry']:.1f}%（高技术制造 68.0% / 四大高载能 18.2%）",
            "building2025": f"{cec['sectors2025']['buildings']:.1f}%（商业零售 68.6%）",
            "transport2025": f"{cec['sectors2025']['transport']:.1f}%",
            "outlook2030_2040": f"2030年约 {cec['target2030']:.1f}% → 2035年约 40.2% → 2040年约 45.5%",
        },
        {
            "economy": "欧盟二十七国（Eurostat / Ember）",
            "tfec2025": f"{sb_map['EU']['all']:.2f}%（德国 {sb_map['DEU']['all']:.2f}% / 法国 {sb_map['FRA']['all']:.2f}%）",
            "industry2025": f"{sb_map['EU']['industry']:.2f}%（意大利 40.38% / 德国 33.61%）",
            "building2025": f"{sb_map['EU']['buildings']:.2f}%",
            "transport2025": f"{sb_map['EU']['transport']:.2f}%",
            "outlook2030_2040": "2030年约 28.0% → 2035年约 34.5% → 2040年约 41.0%（热泵与工业脱碳驱动）",
        },
        {
            "economy": "美国（U.S. EIA 终端用能口径）",
            "tfec2025": f"{sb_map['USA']['all']:.2f}%",
            "industry2025": f"{sb_map['USA']['industry']:.2f}%（廉价页岩气直燃占比高）",
            "building2025": f"{sb_map['USA']['buildings']:.2f}%",
            "transport2025": f"{sb_map['USA']['transport']:.2f}%（铁路与道路合计口径）",
            "outlook2030_2040": "2030年约 24.2% → 2035年约 27.5% → 2040年约 31.0%（算力快于工业替代）",
        },
        {
            "economy": "日本（经产省综合能源统计口径）",
            "tfec2025": f"{jpn_tfec_25:.2f}%",
            "industry2025": "约 31.8%（精密制造与电炉钢占比较高）",
            "building2025": "约 52.5%（商业与家庭全电化普及早）",
            "transport2025": "约 2.4%（轨道交通电气化率高）",
            "outlook2030_2040": "2030年约 34.0% → 2035年约 37.5% → 2040年约 41.5%（第七次能源基本计划）",
        },
        {
            "economy": "挪威（全球高比例绿电电气化标杆）",
            "tfec2025": f"{sb_map['NOR']['all']:.2f}%（瑞典 {sb_map['SWE']['all']:.2f}%）",
            "industry2025": f"{sb_map['NOR']['industry']:.2f}%（充沛水电支撑电解铝与电热化工）",
            "building2025": f"{sb_map['NOR']['buildings']:.2f}%",
            "transport2025": f"{sb_map['NOR']['transport']:.2f}%",
            "outlook2030_2040": "标示绿电成本优势下工业终端电气化逾 65% 的可行物理上限",
            "isTotal": True,
        },
    ]

    table2_rows = [
        {
            "driver": "工商业与建筑专项电能替代纯增量（较2025基期新增，亿千瓦时）",
            "y2025": "0（历年存量已固化于基期）",
            "y2028": "2,500 / 3,300 / 4,100",
            "y2030": f"{int(sub_30_cons):,} / {int(sub_30_base):,} / {int(sub_30_high):,}",
            "y2035": f"{int(sub_35_cons):,} / {int(sub_35_base):,} / {int(sub_35_high):,}",
            "y2040": "11,800 / 15,600 / 19,500",
            "peakRule": "等效利用小时约 4,800h，晚峰同时率 0.78（2030基准增量对应负荷约 9,020 万千瓦）",
        },
        {
            "driver": "可再生能源电解水制取绿氢全口径耗电量（含2025示范存量，亿千瓦时）",
            "y2025": f"{int(h2_25_yi)}（三北风光制氢示范）",
            "y2028": "145 / 210 / 285",
            "y2030": f"{int(h2_tot_30_cons)} / {int(h2_tot_30_base)} / {int(h2_tot_30_high)}",
            "y2035": f"{int(h2_tot_35_cons):,} / {int(h2_tot_35_base):,} / {int(h2_tot_35_high):,}",
            "y2040": "2,900 / 4,850 / 7,200",
            "peakRule": "柔性追风逐光运行，迎峰晚峰有效同时率仅 0.12—0.18（严禁按刚性化工基荷叠加）",
        },
        {
            "driver": "两项工业低碳转型新动能合计电量（保守 / 基准 / 高情景，TWh）",
            "y2025": "6.5 TWh",
            "y2028": "264.5 / 351.0 / 438.5 TWh",
            "y2030": f"{(sub_30_cons + h2_tot_30_cons)/10:.1f} / {(sub_30_base + h2_tot_30_base)/10:.1f} / {(sub_30_high + h2_tot_30_high)/10:.1f} TWh",
            "y2035": f"{(sub_35_cons + h2_tot_35_cons)/10:.1f} / {(sub_35_base + h2_tot_35_base)/10:.1f} / {(sub_35_high + h2_tot_35_high)/10:.1f} TWh",
            "y2040": "1,470.0 / 2,045.0 / 2,670.0 TWh",
            "peakRule": "“十五五”以工业热泵与电窑炉为主力，“十六五”起绿氢绿氨绿醇接棒放量",
            "isTotal": True,
        },
    ]

    table3_rows = [
        {
            "region": "中国",
            "supplyAndPolicy": "占全球电解槽制造产能约 60%，碱性电解槽工程投资较欧美低约 60%；三北风光大基地一体化制氢合成氨醇示范领跑",
            "h2Elec2030_2040": "2030年基准 48.5 TWh（区间 24.5—74.5 TWh）→ 2035年 246.5 TWh → 2040年 485.0 TWh",
            "bottleneckAndFlex": "前期受绿氢与灰氢价差及跨省管道输运制约，2030年后随碳市场扩围与绿醇船燃需求进入平价拐点",
            "sourceUrl": "https://www.iea.org/files/af4b6218-0311-4963-91ab-903cb18ca0ca/GlobalHydrogenReview2026.pdf",
        },
        {
            "region": "欧洲（泛欧）",
            "supplyAndPolicy": "占全球电解槽制造产能约 20%；欧盟《可再生能源指令》（RED III）设定非生物源可再生燃料（RFNBO）工业与交通强制配额，严守时间与地理相关性",
            "h2Elec2030_2040": "2030年基准 65.0 TWh（远低于早期 REPowerEU 500 TWh 愿景）→ 2035年 185.0 TWh → 2040年 330.0 TWh",
            "bottleneckAndFlex": "高电价与电解槽本地安装成本高企（较中国设备安装总成本高出一倍）导致最终投资决定签约率偏低，部分需求转向进口绿氨",
            "sourceUrl": "https://ember-energy.org/data/europe-electrification-data/",
        },
        {
            "region": "美国",
            "supplyAndPolicy": "占全球制造产能约 10%；《通胀削减法案》45V 清洁氢税收抵免政策历经“三支柱”核算细则博弈，蓝氢（天然气重整配碳捕集）分流显著",
            "h2Elec2030_2040": "2030年基准 38.0 TWh → 2035年 135.0 TWh → 2040年 260.0 TWh",
            "bottleneckAndFlex": "廉价天然气制蓝氢在墨西哥湾化工带更具短期成本优势，电解水制绿氢主要集中于得州与中西部风电富集走廊",
            "sourceUrl": "https://www.eia.gov/totalenergy/data/monthly/",
        },
        {
            "region": "日本",
            "supplyAndPolicy": "出台《氢能社会推进法》设立十五年期氢氨与化石燃料价差补贴（CfD），战略重心置于海外进口绿氨绿氢与本土煤气混烧及钢铁氢还原中试",
            "h2Elec2030_2040": "本土电解制氢耗电：2030年基准 4.5 TWh → 2035年 14.0 TWh → 2040年 28.0 TWh（大宗氢源依赖海运进口）",
            "bottleneckAndFlex": "本土可再生能源度电成本较高且土地受限，本土电解槽侧重北海道与九州弃风弃光就地消纳调节",
            "sourceUrl": "https://www.enecho.meti.go.jp/category/others/basic_plan/",
        },
        {
            "region": "全球权威参照（IEA）",
            "supplyAndPolicy": "国际能源署《Global Hydrogen Review 2025 / 2026》：2025年底全球已投运电解槽约 5 GW（2026制造产能 58 GW/年），3,700万吨规划管线中刚性消纳协议仅 160 万吨",
            "h2Elec2030_2040": "2030年全球落地低排放氢上限约 1,000 万吨（对应全球电解制氢耗电约 220—480 TWh），证实“十五五”不宜将远期意向制氢产能过早计入刚性基线",
            "bottleneckAndFlex": "印证本平台将大规模绿氢设为“2030—2035年远期可选情景开关”的方法论审慎性与国际共识完全契合",
            "sourceUrl": "https://www.iea.org/files/745a259b-9cb7-4e1d-9ba1-a8b63d1eaae8/GHR2025_SEA_Webinar.pdf",
        },
    ]

    key_takeaways = [
        (
            f"我国全社会终端用能电气化率已历史性超越欧美主要经济体，步入工业深水区替代与绿氢远期接续的新阶段：据中国电力企业联合会《中国电气化年度发展报告 2026》与平台国际终端用能库核对，"
            f"2025年我国终端用能电气化率达 {cec['sectors2025']['all']:.1f}%（国际能源署同口径为 {we_map['CHN']['electrification']['tfecPct'][-1]:.2f}%），显著高于欧盟二十七国（{sb_map['EU']['all']:.2f}%）与美国（{sb_map['USA']['all']:.2f}%），"
            f"其中粤港澳大湾区以 41.1% 居全国区域首位，成渝经济圈突破 30.2% 追平日本（{jpn_tfec_25:.2f}%）；预计2030年全国终端电气化率将稳步升至 {cec['target2030']:.1f}% 左右，2035年与2040年分别迈向 40.2% 和 45.5%。"
        ),
        (
            "工业终端电能替代是“十五五”至2035年体量最大、确定性最高的制造业新增用电来源，但内部呈现显著行业梯度：2025年我国高技术及装备制造业电气化率已达 68.0%，而钢铁、建材、有色、化工四大高载能行业平均仅 18.2%（低于欧盟工业平均 33.38% 和挪威水电支撑下的 66.43%，但显著高于美国页岩气锁定下的 13.34%）；"
            f"在严格剔除自然基准单耗趋势重算后，预计我国工商业高温热泵、电蒸汽锅炉、短流程电炉炼钢及清洁电采暖专项替代纯增量将在2028年达 3,300 亿千瓦时、2030年达 {int(sub_30_base):,} 亿千瓦时（555.0 TWh）、2035年达 {int(sub_35_base):,} 亿千瓦时、2040年达 15,600 亿千瓦时。"
        ),
        (
            "可再生能源电解水制取绿氢呈现出“近中期审慎筑底、2030年后加速放量”的鲜明阶段性规律：对照国际能源署《2025/2026年全球氢能评述》，尽管2026年底全球电解槽年制造产能达 58 GW（我国占全球约六成且设备工程造价较欧美低约六成），但2025年底全球实际投运仅约 5 GW，全球 3,700 万吨规划管线中签署刚性消纳协议的仅 160 万吨；"
            f"据此校准，我国并网及基地直连绿氢全口径耗电量预计由2025年的 {int(h2_25_yi)} 亿千瓦时稳步增至2028年 210 亿千瓦时、2030年 {int(h2_tot_30_base)} 亿千瓦时（48.5 TWh），并在“十六五”平价突破后跃升至2035年 {int(h2_tot_35_base):,} 亿千瓦时和2040年 4,850 亿千瓦时。"
        ),
        (
            "工业电能替代与电解水制氢在迎峰最高负荷平衡中具有截然不同的物理属性，绝不可混同折算：连续工艺电窑炉与冬季电锅炉供暖刚性较强（等效利用小时约 4,800 小时，晚峰同时率约 0.78），需足额配置支撑性可靠容量；"
            "而碱性与质子交换膜电解槽天然具备跟随午间风光大发启停、在晚峰电力偏紧时段主动压降的柔性调节特征（迎峰晚峰有效同时率仅 0.12—0.18），在电力平衡中应定位为新能源大基地的“跨日消纳调节器”而非刚性晚峰负担。"
        ),
    ]

    sections = [
        {
            "sectionId": "SEC-1",
            "heading": "一、中、美、日、欧终端用能电气化率跨国实测对标与演进趋势",
            "paragraphs": [
                (
                    "终端用能电气化水平是衡量一国能源消费绿色低碳转型深度与现代产业体系成熟度的核心标尺。"
                    f"根据中国电力企业联合会《中国电气化年度发展报告 2026》与本平台三十五国终端能源平衡库实测数据，2025年我国全社会终端用能电气化率达到 {cec['sectors2025']['all']:.1f}%（较2015年的 22.1% 累计提升 7.4 个百分点；即便按国际能源署严格剔除厂用电与输配损后的终端能源消费同口径核算亦达 {we_map['CHN']['electrification']['tfecPct'][-1]:.2f}%），"
                    f"不仅大幅领先于美国的 {sb_map['USA']['all']:.2f}% 和欧盟二十七国的 {sb_map['EU']['all']:.2f}%（其中德国 {sb_map['DEU']['all']:.2f}%、法国 {sb_map['FRA']['all']:.2f}%），而且长三角（34.6%）与粤港澳大湾区（41.1%）已全面超越日本全国平均水平（{jpn_tfec_25:.2f}%）。"
                ),
                (
                    "跨国分部门横向拆解深刻揭示了四大经济体终端能源结构的禀赋烙印与未来替代空间（详见表 1）。"
                    "一是建筑与交通部门我国已确立显著领先优势：2025年我国建筑部门电气化率达 58.0%（商业零售达 68.6%）、交通部门达 6.9%，均明显高于欧盟二十七国（建筑 35.17%、交通 2.52%）与美国（建筑 46.99%、交通 0.09%）；"
                    "二是工业部门成为中长期电能替代的最大主战场：2025年我国工业电气化率为 28.0%，内部呈现高技术及装备制造业（68.0%）、消费品制造业（45.8%）高度电气化与钢铁、建材、有色、化工四大高载能行业（18.2%）燃煤燃油直燃供热比重偏高并存的二元格局；"
                    "反观美国工业电气化率长期停滞在 13.34%，根源在于低价页岩气锁定了化工与制造业蒸汽锅炉供热，而挪威依托充沛低价水电将工业电气化率推升至 66.43%，清晰验证了“清洁电力相对化石燃料的比价优势”是决定工业深度电气化上限的根本经济规律。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 1：中、美、日、欧及北欧标杆经济体 2025 年分部门终端电气化率实绩与 2030—2040 年演进展望对照表",
                    "headers": ["国家 / 区域与统计口径", "全社会终端电气化率（2025）", "工业部门电气化率", "建筑部门电气化率", "交通部门电气化率", "2030 / 2035 / 2040 年演进展望"],
                    "keys": ["economy", "tfec2025", "industry2025", "building2025", "transport2025", "outlook2030_2040"],
                    "rows": table1_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-2",
            "heading": "二、工业与建筑专项电能替代四水平年增量推演及防重算准则",
            "paragraphs": [
                (
                    "随着能耗双控向碳排放双控全面转型以及全国碳排放权交易市场扩围至钢铁、水泥、电解铝行业，工业热力与高温工艺环节“以电代煤、以电代气”正在由政策示范迈向经济性驱动的规模化放量。"
                    "从技术经济梯次看，2026—2030年（“十五五”时期）工业电能替代增量主要来自三大成熟领域：一是轻工食品、纺织印染、医药造纸及精细化工领域 120—180℃ 高温工业热泵与机械蒸汽再压缩技术对燃煤燃气工业锅炉的成批替代（综合制热能效系数达 2.5—3.8，度电替代成本已具备商业竞争力）；"
                    "二是废钢资源积蓄释放支撑短流程电弧炉炼钢比重稳步抬升，以及机械铸造、陶瓷玻璃、有色加工领域中高频感应电窑炉与电阻炉普及；"
                    "三是港口岸电、机场桥载设备、矿山电铲及北方清洁电采暖稳步拓展。2030—2040年则进一步向石化裂解电加热炉等超高温电热工艺延伸。"
                ),
                (
                    "在定量预测操作中，工业电能替代最易发生“部门单耗外推与专项替代工程重复计列”的方法论失误。"
                    "2025年及以前历年累计完成的工商业电窑炉、电锅炉替代电量已全部固化在第二产业 66,366 亿千瓦时与第三产业 19,942 亿千瓦时的基期实绩之中。"
                    "本平台严格执行互斥核算纪律：传统制造业基准预测仅按技术节能后的自然基准单耗外推（2025基期新增替代项恒记为零），将2026年后新建工业热泵、电蒸汽锅炉与短流程电炉替代电量作为互斥纯增量独立计入。"
                    f"如表 2 所示，规划基准情景下我国专项电能替代累计纯增量预计在2028年达 3,300 亿千瓦时、2030年达 {int(sub_30_base):,} 亿千瓦时（保守 {int(sub_30_cons):,}、高情景 {int(sub_30_high):,} 亿千瓦时）、2035年达 {int(sub_35_base):,} 亿千瓦时（1,090.0 TWh）、2040年达 15,600 亿千瓦时（1,560.0 TWh）。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 2：我国四水平年（2028 · 2030 · 2035 · 2040）专项电能替代纯增量与绿氢耗电量三情景预测汇总表",
                    "headers": ["低碳转型新动能类别", "2025基期", "2028年（保守/基准/高情景）", "2030年（保守/基准/高情景）", "2035年（保守/基准/高情景）", "2040年（保守/基准/高情景）", "最高负荷折算与运行调节特性"],
                    "keys": ["driver", "y2025", "y2028", "y2030", "y2035", "y2040", "peakRule"],
                    "rows": table2_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-3",
            "heading": "三、可再生能源电解水制取绿氢演进节奏与国际权威机构现实校准",
            "paragraphs": [
                (
                    "全球绿氢产业在经历早期宏大规划热潮后正步入工程经济性与下游消纳刚性检验的理性校准期，科学把握其商业化拐点对防范“十五五”电力需求预测虚高至关重要。"
                    "据国际能源署《2025年及2026年全球氢能评述》与欧洲清洁氢能监测报告统计，截至2025年底全球实际建成投运的电解水制氢装机仅约 5 GW，而2026年底全球电解槽年制造产能已扩张至约 58 GW（其中我国占全球制造产能约 60%、欧洲占 20%、美国占 10%）；"
                    "在全球已宣布的2030年 3,700 万吨低排放氢项目管线中，真正落实下游刚性承购协议的项目仅约 160 万吨，预计2030年全球实际落地规模上限不超过 1,000 万吨。"
                    "欧美项目推进迟缓的主因在于高电价与高昂的本地工程安装成本（欧洲本地安装总成本较我国高出一倍，欧盟早期提出的2030年千万吨本土绿氢目标已面临大幅延期），美国则受清洁氢税收抵免“时间匹配、额外性与区域性”三支柱严格约束及低价天然气制蓝氢分流。"
                ),
                (
                    "相比欧美，我国依托全球最低的碱性电解槽制造成本（较欧美同类装置低约 60%）与三北地区丰富的低成本风光资源，已成为全球绿氢工程落地最快的市场，但同样遵循“十五五示范攻坚、十六五平价起量”的客观节奏。"
                    f"2025年全国并网及基地配套商业化电解水制氢耗电存量约 {int(h2_25_yi)} 亿千瓦时，主要分布在内蒙古、吉林、新疆、宁夏等风光制氢合成绿氨、绿甲醇一体化示范基地。"
                    "在平台双尺度预测工作台中，大规模绿氢被审慎设定为“2030—2035年远期可选情景开关”：预计2028年全国绿氢耗电基准值为 210 亿千瓦时，2030年为 485 亿千瓦时（区间 245—745 亿千瓦时，占全社会用电量比重不足 0.5%）；"
                    "2030年以后，随着三北风光离网及弱并网度电成本进一步下探、国际航运绿色甲醇燃料强制掺混履约以及绿氢直接还原铁工艺商业化，2035年全国绿氢耗电量预计跃升至 2,465 亿千瓦时（高情景达 3,865 亿千瓦时），2040年进一步扩大至 4,850 亿千瓦时（区间 2,900—7,200 亿千瓦时，详见表 3）。"
                ),
            ],
            "customTables": [
                {
                    "caption": "表 3：中、欧、美、日及国际能源署（IEA）电解水制氢装备格局与 2030—2040 年耗电预测对标表",
                    "headers": ["国家 / 区域与权威源", "电解槽制造产能与核心产业政策", "2030 / 2035 / 2040 年制氢耗电研判", "工程经济性瓶颈与系统消纳角色", "官方溯源"],
                    "keys": ["region", "supplyAndPolicy", "h2Elec2030_2040", "bottleneckAndFlex", "sourceUrl"],
                    "rows": table3_rows,
                }
            ],
        },
        {
            "sectionId": "SEC-4",
            "heading": "四、工业电热刚性负荷与绿氢柔性负荷的系统平衡差异剖析",
            "paragraphs": [
                (
                    "在新型电力系统电力电量平衡中，工业电热替代与电解水制氢虽然同属第二产业电能替代范畴，但其日内负荷曲线形态与高峰保供属性截然相反。"
                    "工业连续生产流程中的短流程电弧炉、有色冶金电热炉及化工高温热泵具有较高的生产连续性要求，建筑与工业园区清洁电采暖则在冬季寒潮期间呈现极高的气温并发特性，综合等效最大负荷利用小时约 4,800 小时、迎峰晚峰同时率约 0.78。"
                    "这意味着2030年基准情景下 5,550 亿千瓦时的专项电能替代纯增量，将向公网统调叠加约 9,000 万千瓦的实打实晚峰负荷需求，必须在受端电源规划与跨省区输电通道安排中同步配置可靠支撑容量与蓄热调峰设施。"
                ),
                (
                    "与之形成鲜明对比的是，可再生能源电解水制氢本质上是将波动性风光电能转化为化学氢能储存的“跨日跨季柔性调节负荷”。"
                    "借助储氢罐缓冲与合成氨、合成甲醇柔性化工工艺改进，电解槽阵列可在午间光伏大发与夜间大风低谷电价时段满负荷运行，而在迎峰度夏、迎峰度冬晚峰无光偏紧时段压降至最低安全保压功率（迎峰晚峰有效同时率仅 0.12—0.18），甚至通过离网绿电直连方式完全不占用公网晚峰统调备用裕度。"
                    "因此，在区域电力平衡校核中，严禁将远期数千亿千瓦时的绿氢制取电量简单按传统化工行业 0.90 以上的高同时率折算进晚峰统调最高负荷，而应将其纳入西北、华北、东北大型风光基地的新能源就地消纳与弃风弃光率控制体系协同评估。"
                ),
            ],
        },
        {
            "sectionId": "SEC-5",
            "heading": "五、对我国“十五五”及中长期电力规划与电氢协同的建议",
            "paragraphs": [
                (
                    "围绕碳排放双控全面转型背景下工业深度电气化与绿氢产业有序发展的战略需求，立足电力规划前端职责边界，提出四方面规划与机制建议："
                    "一是分行业、分温区精准锚定工业电能替代节奏，在负荷预测中严格区分“传统产业自然节能单耗趋势”与“高温热泵、电蒸汽锅炉、短流程电炉专项替代纯增量”，重点联合粤港澳大湾区、长三角、成渝及京津冀工业转型升级规划滚动核实新增电热容量报装进度；"
                    "二是对绿氢用电坚持“近中期审慎务实、远期预留弹性”的情景化管理，在“十五五”基准电量平衡中仅纳入已落实下游绿氨绿醇消纳协议与绿电电源配套的核准项目，将大规模平价绿氢置于2030—2035年远期扩展情景并按低晚峰同时率独立校核。"
                ),
                (
                    "在促进工业负荷柔性化改造与完善绿电直连市场机制方面，需着力打通价格信号与源荷直通堵点。"
                    "三是大力推广工业蓄热式电锅炉、熔盐储热耦合高温热泵等“电—热—储”协同装置，依托电力现货市场午间低谷乃至超低电价信号引导工商业热力负荷向午间移峰，降低工业电气化对晚峰统调容量的刚性占用；"
                    "四是顺应三北新能源大基地就地转化需求，稳妥完善风光制氢合成氨醇一体化项目的绿电专线直连、过网费核算及绿证碳减排量互认规则，以低成本清洁电力优势巩固我国在全球绿氢装备制造与绿色航运燃料供应链中的领先地位。"
                ),
            ],
        },
    ]

    sources = [
        {"title": "中国电力企业联合会《中国电气化年度发展报告 2026》（新华社权威发布）", "url": "https://www.xinhuanet.com/20260924/145e74c278954a35b4b3cdd1110d005f/c.html", "publishDate": "2026-09"},
        {"title": "国际能源署（IEA）《Global Hydrogen Review 2026》旗舰报告", "url": "https://www.iea.org/files/af4b6218-0311-4963-91ab-903cb18ca0ca/GlobalHydrogenReview2026.pdf", "publishDate": "2026-07"},
        {"title": "欧洲能源智库 Ember / 欧盟统计局《Europe Electrification Data Explorer（2026版）》", "url": "https://ember-energy.org/data/europe-electrification-data/", "publishDate": "2026-06"},
        {"title": "美国能源信息署（U.S. EIA）《Monthly Energy Review — End-Use Sector Energy Consumption》", "url": "https://www.eia.gov/totalenergy/data/monthly/", "publishDate": "2026-11"},
        {"title": "日本经济产业省资源能源厅《第七次能源基本计划（エネルギー基本計画）》", "url": "https://www.enecho.meti.go.jp/category/others/basic_plan/", "publishDate": "2025-02"},
    ]

    report = {
        "briefId": "SPECIAL-H2-ELEC-2028-2040",
        "briefType": "special_research_monograph",
        "superHeader": "能源电力供需研究平台 · 专项深度研究专报系列（第 3 号 · 绿氢与工业终端电能替代跨国比较）",
        "issueCode": "2026年专项研究第3号（绿氢与工业电能替代专刊）",
        "shortTabTitle": "第3号：绿氢与工业终端电能替代",
        "periodTitle": "《绿氢及工业终端电能替代（2028—2040年）中长期用电研判与跨国比较研究专报》",
        "compiledDate": "2026-12-10",
        "targetHorizons": [2028, 2030, 2035, 2040],
        "linkedWorkbenchRoute": "#tools/midlong-forecast",
        "linkedWorkbenchLabel": "打开中长期预测与绿氢开关工作台 ↗",
        "toolbarStatusText": "终端电气化率及电能替代、绿氢情景测算未独立核验。",
        "editorialStandard": "docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)",
        "scopeBoundary": "严守规划前端部门终端电气化对标、专项电能替代去重核算及绿氢柔性负荷供需平衡边界，不涉及化工园区变电接入潮流与输氢管道压力设计。",
        "headlineMetrics": [
            {"label": "中国终端用能电气化率", "value": "29.5%→35%", "unit": "2025→2030", "sub": "已超欧盟 23.58% · 美国 22.05%"},
            {"label": "专项电能替代增量（2030/2035）", "value": f"{int(sub_30_base):,} / {int(sub_35_base):,}", "unit": "亿千瓦时", "sub": "2040年基准达 15,600 亿度"},
            {"label": "中国绿氢耗电（2030/2035）", "value": f"{int(h2_tot_30_base)} / {int(h2_tot_35_base):,}", "unit": "亿千瓦时", "sub": "2040年达 4,850 亿度（柔性追风逐光）"},
            {"label": "中国高技术 / 高载能工业电气化", "value": "68.0% / 18.2%", "unit": "2025实绩", "sub": "工业总体 28.0% · 挪威标杆 66.4%"},
            {"label": "全球电解槽制造产能中国占比", "value": "~60%", "unit": "58 GW/年总盘", "sub": "IEA 2026核定 · 欧洲20% · 美国10%"},
            {"label": "绿氢迎峰晚峰有效同时率", "value": "0.12—0.18", "unit": "柔性可调节", "sub": "午间消纳风光 · 晚峰主动避峰"},
        ],
        "keyTakeaways": key_takeaways,
        "sections": sections,
        "sources": sources,
        "numericAudit": _unverified_audit(
            "分部门电气化率采用全球能源底表，电能替代和绿氢用电为情景测算，需分别核对基期统计与预测假设。",
            WORLD_ENERGY_JSON, DUAL_SCALE_JSON,
        ),
    }
    return _maybe_polish_monograph(report, ["29.5%", "35.0%", "5,550", "10,900", "2,465"])


def _read_archive() -> tuple[bytes, dict, dict[str, dict]]:
    # Weekly refresh is not the editor of the planning report. Do not bootstrap
    # a three-report archive or silently discard a missing/invalid foreign entry.
    missing = f"缺少 {PLANNING_ID}，请先恢复含第4号专报的完整归档，或由主笔核定并补入该稿。原文件未改写。"
    if not OUT_PATH.is_file():
        raise ValueError(missing)
    original = OUT_PATH.read_bytes()
    payload = json.loads(original)
    if not isinstance(payload, dict) or not isinstance(payload.get("briefs"), list):
        raise ValueError("专项归档缺少有效的 briefs 清单")
    seen = set()
    retained = {}
    for brief in payload["briefs"]:
        bid = brief.get("briefId") if isinstance(brief, dict) else None
        if not isinstance(bid, str) or not bid or bid != bid.strip() or bid in seen:
            raise ValueError(f"专项归档存在空白或重复编号：{bid!r}")
        seen.add(bid)
        if bid in OWNED_IDS:
            continue
        sections = brief.get("sections")
        title = brief.get("periodTitle")
        if not isinstance(title, str) or not title.strip() or not isinstance(sections, list) or not sections:
            raise ValueError(f"{bid} 缺少标题或正文，已停止重建")
        if bid == PLANNING_ID:
            sources = brief.get("sources")
            if not isinstance(sources, list) or not sources or any(not isinstance(s, dict) or not s.get("url") for s in sources):
                raise ValueError(f"{bid} 规划专报来源不完整，已停止重建")
            if len(sections) != 5:
                raise ValueError(f"{bid} 规划专报章节不完整，已停止重建")
            for i, section in enumerate(sections, 1):
                paragraphs = section.get("paragraphs") if isinstance(section, dict) else None
                if (not isinstance(paragraphs, list) or len(paragraphs) < 2
                        or any(not isinstance(p, str) or not p.strip() for p in paragraphs)
                        or section.get("sectionId") != f"SEC-15FYP-{i}"):
                    raise ValueError(f"{bid} 第{i}节编号或正文不完整，已停止重建")
        retained[bid] = brief
    if PLANNING_ID not in retained:
        raise ValueError(missing)
    return original, payload, retained


def _write_archive(original: bytes, payload: dict) -> None:
    newline = "\r\n" if b"\r\n" in original else "\n"
    text = json.dumps(payload, ensure_ascii=False, indent=2, allow_nan=False) + "\n"
    encoded = text.replace("\n", newline).encode("utf-8")
    if original == encoded:
        return
    with NamedTemporaryFile(dir=OUT_PATH.parent, delete=False) as tmp:
        candidate = Path(tmp.name)
    try:
        candidate.write_bytes(encoded)
        if OUT_PATH.read_bytes() != original:
            raise ValueError("专项归档在重建期间已发生变化，未覆盖，请重新执行")
        candidate.replace(OUT_PATH)
    finally:
        candidate.unlink(missing_ok=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Compile Special Research Monographs (A4 printable).")
    parser.add_argument("--deepseek-polish", action="store_true", help="Run DeepSeek multi-round polish when DEEPSEEK_API_KEY is available.")
    args = parser.parse_args()
    if args.deepseek_polish:
        os.environ["DEEPSEEK_BRIEF_POLISH"] = "1"

    original, payload, retained = _read_archive()
    generated = [
        build_aidc_monograph(),
        build_ev_v2g_monograph(),
        build_h2_electrification_monograph(),
    ]
    if tuple(b.get("briefId") for b in generated) != OWNED_IDS:
        raise ValueError("专项生成结果与负责的第1—3号专报清单不符")
    briefs = [*generated, retained.pop(PLANNING_ID), *retained.values()]
    if payload.get("latestBriefId") not in {b["briefId"] for b in briefs}:
        raise ValueError("latestBriefId 未指向归档中的专报，未覆盖原文件")
    payload["briefs"] = briefs
    payload["totalMonographs"] = len(briefs)
    if args.deepseek_polish or os.getenv('DEEPSEEK_BRIEF_POLISH') == '1' or any('deepseekPolishMeta' in b for b in generated):
        from brief_review import hold_candidate
        path = hold_candidate(ROOT, 'special', generated)
        print(f'[SPECIAL-REPORT-HOLD] {path.name}: editorial review required; public archive unchanged.')
        return
    _write_archive(original, payload)
    print(
        f"[SPECIAL-REPORT-OK] {OUT_PATH.relative_to(ROOT)} | "
        f"monographs={len(briefs)} ({', '.join(b['briefId'] for b in briefs)})"
    )


if __name__ == "__main__":
    try:
        main()
    except ValueError as exc:
        raise SystemExit(f"[SPECIAL-REPORT-FAIL] {exc}") from exc
