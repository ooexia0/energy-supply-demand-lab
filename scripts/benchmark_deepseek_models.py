#!/usr/bin/env python3
"""Controlled A/B Benchmark & Multi-Round Convergence Evaluator for DeepSeek Models.

Empirically compares `deepseek-flash` (reasoning_effort="max") vs `deepseek-v4-pro`
(reasoning_effort="max") across all 4 production script scenarios AND across self-refinement
rounds (Round 1 -> Round 2 -> Round 3 -> Round 4 -> Round 5):
  1. `trends` (2 tasks: China Power Demand & China Generation Buildout, 5 rounds R1..R5)
  2. `policy_notes` (Full 33-paragraph national hydro-wind-solar policy, 4 rounds R1..R4)
  3. `daily_digest` (10 real news candidates with full scraped texts, 4 rounds R1..R4)
  4. `views_collect` (4 real industry press / institute commentary texts, 4 rounds R1..R4)

Scoring Architecture (100-Point Composite Rubric):
  - 45 pts Objective Deterministic Domain Audit (`audit_briefing_text`):
      * 15 pts: Exact statistical anchor / verbatim quote fidelity
      * 12 pts: 92-term power-system lexicon coverage & density
      * 10 pts: Zero banned clichés + length & planning-boundary discipline
      *  8 pts: First-sentence conclusion framing & structural contrast sharpness
  - 55 pts Dual-Model Anonymized Blind Cross-Judge (`0.5 * deepseek-v4-pro + 0.5 * deepseek-flash`,
    both at `reasoning_effort="max"`):
      * 12 pts: 专报提炼性与首句定论锐度 (abstraction_12)
      * 11 pts: 分析框架性与结构张力层次 (framework_11)
      * 12 pts: 电力物理平衡与市场传导机理穿透度 (mechanism_12)
      * 10 pts: 行业内专业语汇纯正度与专报凝练文风 (lexicon_style_10)
      * 10 pts: 结论达标度与规划前端/量化测算指导价值 (actionability_10)

Writes empirical results to:
  - `data/review/benchmarks/deepseek-model-loop-benchmark.json`
  - `data/review/benchmarks/active-deepseek-config.json` (auto-adopted by all 4 scripts)
  - `docs/deepseek-benchmark-report.md`
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
import daily_digest  # noqa: E402
import policy_notes  # noqa: E402
import synthesize_domain_trends as sdt  # noqa: E402
import views_collect  # noqa: E402
from deepseek_engine import (  # noqa: E402
    CONFIG_PATH,
    audit_briefing_text,
    call_deepseek_max,
)

ROOT = Path(__file__).resolve().parents[1]
BENCH_DIR = ROOT / "data" / "review" / "benchmarks"
REPORT_MD = ROOT / "docs" / "deepseek-benchmark-report.md"
MODELS = ("deepseek-flash", "deepseek-v4-pro")


def load_benchmark_inputs() -> dict[str, Any]:
    # 1. Trends cards (CHN-demand & CHN-generation)
    src = sdt.load_sources()
    we_by_id = {x["id"]: x for x in src["we"]["economies"]}
    asean6 = sdt.compute_asean6_primary(we_by_id, src["we"]["years"])
    fc_bench = sdt.build_forecast_benchmarks(src)
    mtx_bench = sdt.build_matrix_benchmarks(src, asean6)
    base_cards = {c["cardId"]: c for c in sdt.build_anchors_and_baseline(src, asean6, fc_bench, mtx_bench)}

    # 2. Policy text (`hydro-wind-solar-92`)
    pol_catalog = json.loads((ROOT / "data" / "policies.json").read_text("utf-8-sig"))["items"]
    pol_by_id = {p["id"]: p for p in pol_catalog}
    pol_texts = json.loads((ROOT / "data" / "policy-text" / "index.json").read_text("utf-8"))["documents"]
    target_pol_id = "hydro-wind-solar-92" if "hydro-wind-solar-92" in pol_texts else next(iter(pol_texts))
    pol_examples = [pol_by_id[i] for i in policy_notes.EXAMPLES if i in pol_by_id and pol_by_id[i]["reviewStatus"] == "reviewed"]

    # 3. Real news digest candidates
    dg_files = sorted((ROOT / "data" / "review" / "digest").glob("*.json"))
    dg_cands = []
    for f in reversed(dg_files):
        raw_d = json.loads(f.read_text("utf-8"))
        with_txt = [c for c in raw_d.get("candidates", []) if len(c.get("text", "")) >= 180]
        if len(with_txt) >= 8:
            dg_cands = with_txt[:10]
            break
    for idx, c in enumerate(dg_cands, 1):
        c["id"] = f"c{idx}"

    # 4. Real views press/institute articles
    vw_files = sorted((ROOT / "data" / "review" / "views").glob("*.json"))
    vw_cands = []
    for f in reversed(vw_files):
        raw_v = json.loads(f.read_text("utf-8"))
        with_txt = [c for c in raw_v.get("candidates", []) if len(c.get("text", "")) >= 350]
        if len(with_txt) >= 4:
            # Pick 2 industry newspaper + 2 research/official/broker articles
            press = [c for c in with_txt if c.get("publisher") in ("中国电力报", "中国能源报")][:2]
            others = [c for c in with_txt if c not in press][:4]
            vw_cands = (press + others)[:4]
            break
    for idx, c in enumerate(vw_cands, 1):
        c["id"] = f"a{idx}"

    return {
        "trends_demand": base_cards["TREND-CHN-DEMAND"],
        "trends_generation": base_cards["TREND-CHN-GENERATION"],
        "policy_item": pol_by_id[target_pol_id],
        "policy_doc": pol_texts[target_pol_id],
        "policy_prompt": policy_notes.system_prompt(pol_examples),
        "digest_payload": {
            "date": "2026-12-09",
            "hotspots": daily_digest.hotspot_topics(),
            "candidates": [{k: c.get(k, "") for k in ("id", "title", "publisher", "date", "snippet", "text")} for c in dg_cands],
        },
        "views_batch": vw_cands,
    }


def render_candidate_for_judge(task_key: str, snap: dict[str, Any]) -> str:
    if task_key.startswith("trends_"):
        return json.dumps({k: snap.get(k, "") for k in sdt.SECTION_KEYS}, ensure_ascii=False)
    if task_key == "policy_notes":
        return json.dumps({
            "analysis": snap.get("analysis"),
            "highlights": snap.get("highlights"),
            "impact": snap.get("impact"),
        }, ensure_ascii=False)
    if task_key == "daily_digest":
        return json.dumps({"items": (snap.get("items") or [])[:6]}, ensure_ascii=False)
    return json.dumps({"views": (snap.get("views") or [])[:6]}, ensure_ascii=False)


def blind_cross_judge_task(
    api_key: str,
    task_key: str,
    task_desc: str,
    candidates_by_tag: dict[str, dict[str, Any]],
) -> dict[str, dict[str, Any]]:
    """Have BOTH `deepseek-v4-pro` and `deepseek-flash` (at `effort=max`) blind-score all shuffled snapshots."""
    ordered_tags = sorted(
        candidates_by_tag.keys(),
        key=lambda t: hashlib.sha256((task_key + ":" + t).encode("utf-8")).hexdigest(),
    )
    anon_to_real: dict[str, str] = {}
    anon_payload: dict[str, str] = {}
    for idx, real_tag in enumerate(ordered_tags, 1):
        aid = f"Sample_{idx:02d}"
        anon_to_real[aid] = real_tag
        anon_payload[aid] = render_candidate_for_judge(task_key, candidates_by_tag[real_tag])

    judge_sys = (
        "你是国家级能源电力规划院与战略智库的匿名盲审总主审。"
        "你将收到同一研究任务下的若干份匿名候选专报稿件（已隐去生成模型与迭代轮次并随机打乱顺序）。"
        "请开启最高思考强度，以严苛、有区分度的标尺（拉开差距，避免扎堆给同分，精确到 0.5 分）对每份匿名样本逐项打分：\n"
        "1. abstraction_12（0–12分）：专报提炼性与首句定论锐度（首句是否一针见血给出机制/结构定论，绝无背景铺垫套话）；\n"
        "2. framework_11（0–11分）：分析框架性与结构张力（是否建立清晰的总量vs结构、装机vs有效容量ELCC、外生气象vs内生中枢等框架层次）；\n"
        "3. mechanism_12（0–12分）：行业机理穿透深度（是否穿透到负荷曲线、爬坡、度日数、来水距平、LMDI、现货边际电价LMP、容量回收等深层机理）；\n"
        "4. lexicon_style_10（0–10分）：能源电力专业语汇纯正度与专报凝练干脆文风（内行词准确、零公关虚词、无跨段车轱辘重复）；\n"
        "5. actionability_10（0–10分）：结论标准达成度、量化翻转阈值清晰度及对供需规划前端/模型参数校准的实操价值。\n"
        '严格只输出 JSON：{"scores": {"Sample_01": {"abstraction_12": 9.5, "framework_11": 9.0, "mechanism_12": 9.5, "lexicon_style_10": 8.5, "actionability_10": 8.5, "briefComment": "35字内犀利优缺点评语"}, ...}}'
    )
    judge_user = (
        f"【盲评任务场景】：{task_desc}\n"
        f"【待盲评匿名样本集合（共 {len(anon_payload)} 份）】：\n"
        + json.dumps(anon_payload, ensure_ascii=False)
    )

    judge_outputs: dict[str, dict[str, Any]] = {}
    with ThreadPoolExecutor(max_workers=2) as jpool:
        jfuts = {
            jpool.submit(
                call_deepseek_max,
                api_key,
                jm,
                [{"role": "system", "content": judge_sys}, {"role": "user", "content": judge_user}],
                effort="max",
            ): jm
            for jm in MODELS
        }
        for fut in as_completed(jfuts):
            jm = jfuts[fut]
            parsed, _ = fut.result()
            judge_outputs[jm] = parsed.get("scores") or {}

    combined: dict[str, dict[str, Any]] = {}
    dims = ("abstraction_12", "framework_11", "mechanism_12", "lexicon_style_10", "actionability_10")
    caps = {"abstraction_12": 12.0, "framework_11": 11.0, "mechanism_12": 12.0, "lexicon_style_10": 10.0, "actionability_10": 10.0}

    for aid, real_tag in anon_to_real.items():
        per_judge: dict[str, float] = {}
        dim_avgs: dict[str, float] = {d: 0.0 for d in dims}
        comments: dict[str, str] = {}
        valid_j = 0
        for jm in MODELS:
            sc_obj = judge_outputs.get(jm, {}).get(aid) or {}
            if sc_obj:
                valid_j += 1
                j_tot = 0.0
                for d in dims:
                    v = max(0.0, min(caps[d], float(sc_obj.get(d) or 0.0)))
                    dim_avgs[d] += v
                    j_tot += v
                per_judge[jm] = round(j_tot, 2)
                comments[jm] = str(sc_obj.get("briefComment") or "")
        if valid_j > 0:
            for d in dims:
                dim_avgs[d] = round(dim_avgs[d] / valid_j, 2)
        blind_total_55 = round(sum(dim_avgs.values()), 2)
        combined[real_tag] = {
            "blindScore55": blind_total_55,
            "dimensions": dim_avgs,
            "perJudgeTotals55": per_judge,
            "judgeComments": comments,
        }
    return combined


def select_optimal_round(round_scores: dict[int, float], round_latencies: dict[int, float]) -> int:
    """Select empirical optimal self-refinement round count within [3, 5].

    Starts at Round 3 (minimum required iterative depth) and advances to Round 4 or 5
    only when marginal composite score gain >= 0.55 pts on the 100-pt scale.
    """
    avail = sorted(r for r in round_scores if r >= 3)
    if not avail:
        return max(round_scores)
    chosen = avail[0]
    for r in avail[1:]:
        gain = round_scores[r] - round_scores[chosen]
        if gain >= 0.55:
            chosen = r
    return chosen


def main() -> int:
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key:
        print("ERROR: DEEPSEEK_API_KEY is required to run the live empirical model & loop benchmark.", file=sys.stderr)
        return 1

    inputs = load_benchmark_inputs()
    print("Loaded real benchmark inputs across 5 tasks (4 script families). Running 10 parallel Max-Thinking chains...")

    tasks_spec = [
        ("trends_demand", "trends", "现状与趋势六维专论 · 中国电力需求发展与负荷特性", 5),
        ("trends_generation", "trends", "现状与趋势六维专论 · 中国电源建设演进与调节裕度", 5),
        ("policy_notes", "policy_notes", "国家政策五维专报研判 ·《关于加快推动流域水风光一体化发展的指导意见》", 4),
        ("daily_digest", "daily_digest", "每日能源电力供需专报要闻 · 10篇多源实况报道筛选与三层提炼", 4),
        ("views_collect", "views_collect", "权威机构与两报核心论断摘编 · 4篇行业报刊与智库深度文章抽取", 4),
    ]

    def _run_chain(task_key: str, model: str, max_rounds: int) -> tuple[str, str, dict[str, Any]]:
        if task_key in ("trends_demand", "trends_generation"):
            base_card = dict(inputs[task_key])
            updated = sdt.call_deepseek_for_card(
                api_key=api_key,
                model=model,
                base_card=base_card,
                effort="max",
                rounds=max_rounds,
                keep_snapshots=True,
            )
            return task_key, model, updated["synthesisMeta"]
        if task_key == "policy_notes":
            _, meta, pol_txt, _ = policy_notes.draft_policy_with_loop(
                inputs["policy_item"],
                inputs["policy_doc"],
                inputs["policy_prompt"],
                api_key,
                model,
                "https://api.deepseek.com",
                rounds=max_rounds,
                keep_snapshots=True,
            )
            meta["_sourcePlain"] = pol_txt
            return task_key, model, meta
        if task_key == "daily_digest":
            _, meta = daily_digest.draft_digest_with_loop(
                api_key,
                model,
                "https://api.deepseek.com",
                inputs["digest_payload"],
                rounds=max_rounds,
                keep_snapshots=True,
            )
            return task_key, model, meta
        if task_key == "views_collect":
            _, meta = views_collect.extract_views_with_loop(
                inputs["views_batch"],
                api_key,
                model,
                "https://api.deepseek.com",
                rounds=max_rounds,
                keep_snapshots=True,
            )
            return task_key, model, meta
        raise ValueError(task_key)

    chain_results: dict[str, dict[str, dict[str, Any]]] = {t[0]: {} for t in tasks_spec}
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [
            pool.submit(_run_chain, t_key, m, r_cnt)
            for t_key, _, _, r_cnt in tasks_spec
            for m in MODELS
        ]
        for fut in as_completed(futs):
            t_key, m, meta = fut.result()
            chain_results[t_key][m] = meta
            print(
                f"  [CHAIN DONE] {t_key:18s} | {m:15s} | detScore45: {meta['initialScore45']} -> {meta['finalScore45']} | "
                f"reasoningTokens={meta['reasoningTokens']:,} | latency={meta['totalLatencySec']}s"
            )

    # Run Dual-Model Anonymized Blind Cross-Judge on ALL round snapshots per task
    print("Running Dual-Model Blind Cross-Judging (deepseek-v4-pro + deepseek-flash at effort=max)...")
    blind_by_task: dict[str, dict[str, dict[str, Any]]] = {}
    with ThreadPoolExecutor(max_workers=5) as bpool:
        bfuts = {}
        for t_key, _, t_desc, _ in tasks_spec:
            cands_map: dict[str, dict[str, Any]] = {}
            for m in MODELS:
                snaps = chain_results[t_key][m].get("snapshots") or {}
                for r_num, snap_obj in snaps.items():
                    cands_map[f"{m}:R{int(r_num)}"] = snap_obj
            bfuts[bpool.submit(blind_cross_judge_task, api_key, t_key, t_desc, cands_map)] = t_key
        for fut in as_completed(bfuts):
            t_key = bfuts[fut]
            blind_by_task[t_key] = fut.result()
            print(f"  [BLIND JUDGE DONE] {t_key}")

    # Assemble 100-pt scorecards across every (task, model, round)
    task_reports: dict[str, Any] = {}
    group_agg: dict[str, dict[str, dict[int, list[float]]]] = {}
    group_latency: dict[str, dict[str, dict[int, list[float]]]] = {}
    group_rtokens: dict[str, dict[str, dict[int, list[int]]]] = {}

    for t_key, grp, t_desc, max_r in tasks_spec:
        group_agg.setdefault(grp, {m: {} for m in MODELS})
        group_latency.setdefault(grp, {m: {} for m in MODELS})
        group_rtokens.setdefault(grp, {m: {} for m in MODELS})
        per_model_out: dict[str, Any] = {}

        for m in MODELS:
            meta = chain_results[t_key][m]
            snaps = meta.get("snapshots") or {}
            cum_lat = 0.0
            cum_rtok = 0
            rounds_detail = []
            for r_rec in meta["roundHistory"]:
                rn = int(r_rec["round"])
                cum_lat = round(cum_lat + float(r_rec["latencySec"]), 2)
                cum_rtok += int(r_rec["reasoningTokens"])
                b_info = blind_by_task[t_key].get(f"{m}:R{rn}", {"blindScore55": 0.0, "dimensions": {}, "perJudgeTotals55": {}, "judgeComments": {}})
                comp_100 = round(float(r_rec["deterministicScore45"]) + float(b_info["blindScore55"]), 2)
                rounds_detail.append({
                    **r_rec,
                    "cumulativeLatencySec": cum_lat,
                    "cumulativeReasoningTokens": cum_rtok,
                    "blindScore55": b_info["blindScore55"],
                    "blindDimensions": b_info["dimensions"],
                    "perJudgeTotals55": b_info["perJudgeTotals55"],
                    "judgeComments": b_info["judgeComments"],
                    "compositeScore100": comp_100,
                })
                group_agg[grp][m].setdefault(rn, []).append(comp_100)
                group_latency[grp][m].setdefault(rn, []).append(cum_lat)
                group_rtokens[grp][m].setdefault(rn, []).append(cum_rtok)

            final_snap = snaps.get(max_r) or snaps.get(str(max_r)) or {}
            r1_snap = snaps.get(1) or snaps.get("1") or {}
            per_model_out[m] = {
                "requestedModel": m,
                "servedModel": meta["model"],
                "rounds": rounds_detail,
                "round1Excerpt": render_candidate_for_judge(t_key, r1_snap)[:900],
                "finalExcerpt": render_candidate_for_judge(t_key, final_snap)[:1300],
            }
        task_reports[t_key] = {"group": grp, "description": t_desc, "maxRoundsTested": max_r, "models": per_model_out}

    # Decide optimal round count (within 3..5) and winning model for each of the 4 production script groups
    decisions: dict[str, dict[str, Any]] = {}
    active_scenarios_cfg: dict[str, dict[str, Any]] = {}

    for grp in ("trends", "policy_notes", "daily_digest", "views_collect"):
        model_candidates = {}
        for m in MODELS:
            avg_by_r = {r: round(sum(vals) / len(vals), 2) for r, vals in sorted(group_agg[grp][m].items())}
            lat_by_r = {r: round(sum(vals) / len(vals), 1) for r, vals in sorted(group_latency[grp][m].items())}
            tok_by_r = {r: round(sum(vals) / len(vals)) for r, vals in sorted(group_rtokens[grp][m].items())}
            opt_r = select_optimal_round(avg_by_r, lat_by_r)
            model_candidates[m] = {
                "avgScoreByRound": avg_by_r,
                "avgCumLatencyByRoundSec": lat_by_r,
                "avgCumReasoningTokensByRound": tok_by_r,
                "optimalRound": opt_r,
                "scoreAtOptimalRound": avg_by_r[opt_r],
                "gainOverRound1": round(avg_by_r[opt_r] - avg_by_r[1], 2),
                "latencyAtOptimalRoundSec": lat_by_r[opt_r],
                "reasoningTokensAtOptimalRound": tok_by_r[opt_r],
            }

        s_flash = model_candidates["deepseek-flash"]["scoreAtOptimalRound"]
        s_pro = model_candidates["deepseek-v4-pro"]["scoreAtOptimalRound"]
        # Pick higher empirical composite score; if within 0.40 pts (virtual tie), pick faster latency
        if abs(s_pro - s_flash) <= 0.40:
            winner = (
                "deepseek-flash"
                if model_candidates["deepseek-flash"]["latencyAtOptimalRoundSec"] <= model_candidates["deepseek-v4-pro"]["latencyAtOptimalRoundSec"]
                else "deepseek-v4-pro"
            )
            tie_note = f"两模型最优轮次综合得分差距仅 {abs(s_pro - s_flash):.2f} 分（打平区间），按实测响应时效优选 {winner}"
        else:
            winner = "deepseek-v4-pro" if s_pro > s_flash else "deepseek-flash"
            tie_note = f"{winner} 在最优迭代轮次下综合得分领先 {abs(s_pro - s_flash):.2f} 分（双盲交叉评审+客观指标合计）"

        win_rounds = model_candidates[winner]["optimalRound"]
        decisions[grp] = {
            "selectedModel": winner,
            "selectedLoopRounds": win_rounds,
            "reasoningEffort": "max",
            "rationale": tie_note,
            "comparison": model_candidates,
        }
        active_scenarios_cfg[grp] = {
            "model": winner,
            "rounds": win_rounds,
            "reasoning_effort": "max",
            "verifiedScore100": model_candidates[winner]["scoreAtOptimalRound"],
        }

    today = dt.date.today().isoformat()
    BENCH_DIR.mkdir(parents=True, exist_ok=True)
    CONFIG_PATH.write_text(json.dumps({
        "updatedAt": today,
        "SelectionMethod": "45-pt deterministic domain audit + 55-pt dual-model anonymized blind cross-judge across R1..R5 at reasoning_effort=max",
        "scenarios": active_scenarios_cfg,
    }, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    bench_json_path = BENCH_DIR / "deepseek-model-loop-benchmark.json"
    bench_payload = {
        "generatedAt": today,
        "reasoningEffort": "max",
        "modelsTested": list(MODELS),
        "decisions": decisions,
        "tasks": task_reports,
    }
    bench_json_path.write_text(json.dumps(bench_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    # Generate clean Markdown report
    md_lines = [
        "# DeepSeek 双模型（`deepseek-flash` vs `deepseek-v4-pro`）最大思考强度与多轮自审迭代实测评测报告",
        "",
        f"- **评测日期**：`{today}`",
        "- **思考强度锁定**：两款模型全程锁定 `thinking.type = \"enabled\"`、`reasoning_effort = \"max\"`（最高思考深度）",
        "- **评分体系（100分制）**：**45分程序化客观核验**（数据锚点/原文逐字引语保真 15分 + 92项电力规划专业术语覆盖度 12分 + 零公关套话与篇幅边界纪律 10分 + 首句定论与结构张力 8分） + **55分双模型匿名盲评交叉打分**（隐去模型名与轮次并打乱顺序，由 `deepseek-v4-pro` 与 `deepseek-flash` 双盲独立评审取均值，彻底消除自评偏见）。",
        "",
        "## 一、四大调用场景最终选型与最优自审迭代轮数定稿",
        "",
        "| 脚本场景 | 实测胜出模型 | 最优迭代轮数 | `deepseek-flash` (最优轮得分 / R1→R*提升) | `deepseek-v4-pro` (最优轮得分 / R1→R*提升) | 选型依据 |",
        "| --- | --- | --- | --- | --- | --- |",
    ]
    label_map = {
        "trends": "`synthesize_domain_trends.py`（#trends 六维专论）",
        "policy_notes": "`policy_notes.py`（#policy 政策五维专报）",
        "daily_digest": "`daily_digest.py`（#hotspot/daily 每日要闻）",
        "views_collect": "`views_collect.py`（#views 机构/两报论断）",
    }
    for grp, d in decisions.items():
        cf = d["comparison"]["deepseek-flash"]
        cp = d["comparison"]["deepseek-v4-pro"]
        md_lines.append(
            f"| {label_map[grp]} | **`{d['selectedModel']}`** | **{d['selectedLoopRounds']} 轮** | "
            f"{cf['scoreAtOptimalRound']} 分（R{cf['optimalRound']}, +{cf['gainOverRound1']}） | "
            f"{cp['scoreAtOptimalRound']} 分（R{cp['optimalRound']}, +{cp['gainOverRound1']}） | {d['rationale']} |"
        )

    md_lines.extend(["", "## 二、逐轮自我迭代（R1 → R5）收敛轨迹实测明细", ""])
    for grp, d in decisions.items():
        md_lines.append(f"### {label_map[grp]}")
        md_lines.append("")
        md_lines.append("| 轮次 | `deepseek-flash` (effort=max) 综合得分 / 累计思考tokens / 耗时 | `deepseek-v4-pro` (effort=max) 综合得分 / 累计思考tokens / 耗时 |")
        md_lines.append("| --- | --- | --- |")
        cf = d["comparison"]["deepseek-flash"]
        cp = d["comparison"]["deepseek-v4-pro"]
        all_rs = sorted(set(cf["avgScoreByRound"]) | set(cp["avgScoreByRound"]))
        for r in all_rs:
            sf = f"**{cf['avgScoreByRound'][r]} 分** / {cf['avgCumReasoningTokensByRound'][r]:,} tok / {cf['avgCumLatencyByRoundSec'][r]}s" if r in cf["avgScoreByRound"] else "—"
            sp = f"**{cp['avgScoreByRound'][r]} 分** / {cp['avgCumReasoningTokensByRound'][r]:,} tok / {cp['avgCumLatencyByRoundSec'][r]}s" if r in cp["avgScoreByRound"] else "—"
            md_lines.append(f"| 第 {r} 轮 | {sf} | {sp} |")
        md_lines.append("")

    REPORT_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print(f"\nBenchmark complete! Active config saved to {CONFIG_PATH.relative_to(ROOT)} and report saved to {REPORT_MD.relative_to(ROOT)}.")
    print(json.dumps(decisions, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
