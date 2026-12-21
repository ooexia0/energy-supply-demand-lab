#!/usr/bin/env python3
"""Build a route-linked search index from selected platform sources and research tools.

The index provides excerpts, not complete original documents or evidence of review.
"""
from __future__ import annotations

import gzip
import json
import re
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

if __package__:
    from .south_monthly import compile_study, excerpts
    from .crude_imports import validate_topic, explanation
    from .electricity_demand_data import internet_service_observations
else:
    from south_monthly import compile_study, excerpts
    from crude_imports import validate_topic, explanation
    from electricity_demand_data import internet_service_observations

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
PUB = ROOT / "assets" / "public-data"
OUT_PATH = PUB / "rag-corpus.json"


def _load_json(rel: str) -> Any:
    p = ROOT / rel
    if not p.is_file():
        return None
    return json.loads(p.read_text(encoding="utf-8-sig"))


def _clean(text: Any, max_len: int = 0) -> str:
    # Source payloads include both JSON null and Python None. A missing value
    # is not a zero (or an observation of the string "None").
    s = re.sub(r"\s+", " ", str(text if text is not None else "")).strip()
    s = re.sub(r"(?<![A-Za-z0-9_])(?:None|null)(?![A-Za-z0-9_])", "未提供", s)
    if max_len and len(s) > max_len:
        return s[: max_len - 1].rstrip() + "…"
    return s


def _fmt_num(v: Any, digits: int = 2) -> str:
    if v is None or v == "":
        return "—"
    if isinstance(v, (int, float)):
        if float(v).is_integer():
            return f"{int(v)}"
        return f"{float(v):.{digits}f}".rstrip("0").rstrip(".")
    return str(v)


def _extract_knowledge_js() -> dict[str, Any]:
    """Use Node VM to deterministically parse the 6 `knowledge-*.js` empirical modules."""
    js_files = [
        "knowledge-content.js",
        "knowledge-guide.js",
        "knowledge-measurements.js",
        "knowledge-findings-a.js",
        "knowledge-findings-b.js",
        "knowledge-sources.js",
    ]
    if not all((ROOT / f).is_file() for f in js_files):
        return {}
    node_code = r"""
const fs = require('fs'), vm = require('vm'), path = require('path');
const root = process.argv[1];
const ctx = { window: {} };
ctx.globalThis = ctx.window;
ctx.self = ctx.window;
vm.createContext(ctx);
for (const f of ['knowledge-content.js','knowledge-guide.js','knowledge-measurements.js','knowledge-findings-a.js','knowledge-findings-b.js','knowledge-sources.js']) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx);
}
process.stdout.write(JSON.stringify({
  content: ctx.window.LabKnowledgeContent || {},
  handbook: ctx.window.LabHandbook || {},
  measurements: ctx.window.LabKnowledgeMeasurements || [],
  findings: ctx.window.LabKnowledgeFindings || {},
  sources: ctx.window.LabKnowledgeSources || {}
}));
"""
    res = subprocess.run(
        ["node", "-e", node_code, str(ROOT)],
        capture_output=True,
        text=True,
        check=True,
    )
    return json.loads(res.stdout)


def research_catalogue():
    raw = subprocess.check_output(["node", "scripts/research_catalogue.cjs"], cwd=ROOT)
    return json.loads(raw)


def add_research_entries(add, usage):
    """Only index published catalogue data. Never read user drafts or dialogue history."""
    menu = research_catalogue()
    names = {x["id"]: x["name"] for x in menu["rows"]}
    for group, family in [("rows", "M21_methods"), ("cases", "M22_examples")]:
        for item in menu[group]:
            key = item["id"]
            related = [names[k] for k in item.get("methods", [])]
            words = [item["name"], item["group"], item["kind"], *item["tags"], *related]
            intro = item["intro"]
            if key == "p08":
                words += ["政策效应", "政策评估", "对照组设计", "平行趋势"]
                intro += "先划定政策覆盖对象和生效时间，再选同期未受影响、事前走势相近的对象作对照，核查其他政策冲击和外溢影响。"
            if key in usage:
                rule = usage[key]
                label = "暂缓正式引用" if rule["level"] == "暂缓" else rule["level"]
                intro = f"【{label}】{rule['note']} {intro}"
            body = f"{intro} 适用边界：{item['limit']} 应用举例：{item['example']}"
            if related:
                body += " 可选方法：" + "、".join(related) + "。"
            add(("case:" if group == "cases" else "method:") + key, family,
                item["kind"], item["name"], "#methods/read/" + key,
                " ".join(filter(None, words)), body)
    for row in menu["rounds"]:
        n = str(row["round"])
        extra = {48:"研究工作台 研究任务 研究流程", 70:"本机自检 版本核对 资源完整性"}.get(row["round"], "")
        add("workbench:" + n, "M23_workbench", row["group"], row["title"],
            "#load/lab/" + n, f"第{n}轮 {row['group']} {row['title']} {extra}", row["description"])

    def entry(key, title, words, note):
        add("entry:" + key, "M24_research_routes", "功能导航", title, "#" + key,
            f"{title} {words}", note)

    for row in menu["entries"]:
        key, note = row["key"], row["note"]
        words = ""
        if key == "load/risk/endurance":
            words = "连续多日 限气 断供 减供 日供气 库存 跨日 七天 逐时 保供测算"
            note += "按同一时段比较日供气量与小时流量受限的情景，结果取决于输入假设。"
        elif key == "load/scenarios":
            words = "保存研究包 导出研究包 下载研究包 恢复研究包 核对研究包"
            note = "进入研究情景管理与对比，点击“保存研究包”下载文件。用“核对研究包”检查内容，需要继续工作时选择“恢复研究包”。研究包可能包含本机补录数据，请妥善保管。"
        elif key == "data/updates":
            words = "补录数据 数据更新 修订台账"
        entry(key, row["title"], words, note)
    entry("directory", "功能与页面索引", "全站目录 查找功能", "按栏目和关键词查找站内页面，可将检索结果导出为 CSV。")
    entry("methods", "研究方法库", "综合研究工具箱 理论 模型 框架", "查阅适用问题、应用举例、材料要求和使用边界。")
    entry("methods/cases", "应用案例", "示范课题 研究设计", "从示例了解研究问题、方法组合、资料要求和研究步骤。")
    entry("methods/chat", "课题选法与方案助手", "选方法 课题匹配 AI 选法", "输入课题，按对象和问题匹配方法。网页默认本地匹配，连接个人 API 请使用本机版。")
    entry("methods/studio", "课题工作台", "研究对象 研究范围", "选择研究对象、研究问题和资料条件，组织研究方案。")
    entry("methods/design", "研究方案设计", "研究设计 方案草稿", "整理研究问题、方法路径、证据和成果用途。")
    entry("methods/compare", "多层次研判", "国家 行业 公司 企业", "按不同层次核对影响传导、主体行为和需要补充的证据。")


def build_rag_corpus() -> dict[str, Any]:
    chunks: list[dict[str, str]] = []
    seen_ids: set[str] = set()
    usage = _load_json('data/knowledge/tool-usage.json') or {}

    def add(cid: str, mod: str, cat: str, title: str, route: str, kw: str, body: str) -> None:
        uid = cid
        n = 2
        while uid in seen_ids:
            uid = f"{cid}_{n}"
            n += 1
        seen_ids.add(uid)
        if route.startswith('#tools/') and route[7:] in usage:
            rule = usage[route[7:]]
            label = '暂缓正式引用' if rule['level'] == '暂缓' else rule['level']
            body = f"【{label}】{rule['note']} {body}"
        chunks.append({
            "i": uid,
            "m": mod,
            "c": _clean(cat),
            "t": _clean(title),
            "r": route if route.startswith("#") else f"#{route}",
            "k": _clean(kw),
            "b": _clean(body, 1400),
        })

    # ------------------------------------------------------------------
    # M00. Platform Architecture & Navigation Directory
    # ------------------------------------------------------------------
    add(
        "nav:architecture",
        "M00_platform_architecture",
        "平台架构总览",
        "能源电力供需研究平台栏目与工具索引",
        "#overview",
        "平台架构 栏目 导航 全部内容 功能 模块 目录 研究栏目",
        "总览（#overview）可直达常用分析，功能与页面索引见 #directory。用电预测包括五省区（#load/monthly）、全国（#load/national）和起报日检验（#tools/forecast/gd）。负荷与保供可查逐时匹配（#load/match）、广东晚峰供气（#tools/fuel/peak）。电力看经济包括区域对比（#econ/south）。动态跟踪（#hotspot）收录五省区重大用电项目（#hotspot/projects）、电源与电网、政策与市场、专题及数据日历。"
        "数据（#data）：电力看经济、国际比较、分省发用电、气象与逐时负荷；政策（#policy）：原文与规划；"
        "观点（#views）：机构观点和预测对照；知识（#knowledge）：制度、参数、案例及图谱；"
        "研究（#briefs、#short-term、#trends）：周报、月报、专项及区域专报；"
        "研究工作台（#workbench）可做研究专题，版本核对见 #verify。工具包括方法库（#methods）、课题选法（#methods/chat）和定量模型（#tools）。"
        + "；".join(f"{row['name']}（#tools/{code}）" for code, row in usage.items()),
    )

    # ------------------------------------------------------------------
    # M01. Hotspots (4+ auto-evolving topics + daily overview)
    # ------------------------------------------------------------------
    # 项目检索只引用已整理的公开记录，不把自动提取的待核候选当作进展。
    tracking = _load_json("data/tracking/projects.json") or {}
    if tracking:
        add("tracking:index", "M01_hotspots", "动态跟踪", "南方五省区重大用电项目动态跟踪",
            "#hotspot/projects", "投产 爬坡 检修 复产 停运 退役 关停 置换 进度 重大项目",
            "按省区、行业和披露日期查看进度，核对计划与实际。待核线索不进入正式预测。")
    for project in tracking.get("projects", []):
        region = {"gd": "广东", "gx": "广西", "yn": "云南", "gz": "贵州", "hn": "海南"}[project["region"]]
        events = sorted(project["events"], key=lambda e: e.get("published") or "", reverse=True)
        history = " ".join(f"{e.get('published') or '日期待核'}披露（{e['status']}）{e['summary']}" for e in events)
        add("tracking:" + project["id"], "M01_hotspots", "动态跟踪 · 重大用电项目",
            region + " " + project["name"], "#hotspot/projects/" + project["id"],
            " ".join([region, project["city"], project["industry"], *project.get("aliases", []),
                      *(e["type"] for e in events)]),
            history + " 待核事项包括" + project["next"] + "。项目进展未自动计入预测。")
    hs = _load_json("data/hotspots.json") or {}
    if hs.get("dailyOverview"):
        do = hs["dailyOverview"]
        add(
            "hotspot:daily_overview",
            "M01_hotspots",
            "动态跟踪·每日总览",
            f"每日供需动态（{do.get('date', '')}）",
            "#hotspot/daily",
            f"热点 每日动态 最新动态 今日综述 {do.get('date', '')}",
            f"更新日期 {do.get('date', '')}（归集 {do.get('itemCount', '')} 条一手动态）：{do.get('brief', '')}",
        )
    for tp in hs.get("topics", []):
        tid = tp["id"]
        stats_txt = "；".join(
            f"{s['label']}：{s['value']}{s.get('unit', '')} {s.get('note') or s.get('sub') or ''}"
            for s in tp.get('stats', []) if s.get('label') and s.get('value') is not None
        )
        judg_txt = " ".join(f"[{j.get('head')}] {j.get('body')}" for j in tp.get("judgments", []))
        tl_txt = "；".join(f"{e.get('date','')} {_clean(e.get('text') or e.get('detail') or e.get('title'), 95)}" for e in (tp.get("timeline") or [])[-6:])
        sec_txt = " ".join(
            f"【{s.get('head') or s.get('heading') or '分析'}】" + " ".join(_clean(p, 140) for p in (s.get("paras") or [])[:2])
            for s in (tp.get("sections") or [])
        )
        add(
            f"hotspot:{tid}",
            "M01_hotspots",
            "热点专题",
            f"{tp.get('title')}（更新至 {tp.get('updated')}）",
            f"#hotspot/{tid}",
            f"{tp.get('short','')} {' '.join(tp.get('tags', []))} 热点专题 追踪 {tid}",
            (f"关键指标：{stats_txt}。" if stats_txt else "") + f"导语：{tp.get('dek','')} 核心判断：{judg_txt} 最新时间线：{tl_txt}",
        )
        if tid == 'hormuz-2026':
            check = validate_topic(tp)
            add('hotspot:oil:2026-10','M01_hotspots','原油进口量核对','2026年1—10月中国原油进口量及累计同比',
                '#hotspot/hormuz-2026','进口原油 海关总署 原油进口 54.5万吨 版本差异',
                re.sub(r'\[[a-z0-9-]+\]', '', explanation(check))+' 原表：'+check['url'])
            add('hotspot:gas:peak','M01_hotspots','广东晚峰条件试算','广东晚高峰增发气电需要多少气？',
                '#tools/fuel','天然气 LNG 发电 顶峰 气量 受电 燃料供给 广东 保供',
                '情景算例，不是广东实际缺口。'+next(para for sec in tp['sections'] for para in sec['paras'] if '连续3小时增发100万千瓦' in para))
        if sec_txt:
            add(
                f"hotspot:{tid}:deep",
                "M01_hotspots",
                "热点专题深度拆解",
                f"{tp.get('title')} · 传导链条与深度分析",
                f"#hotspot/{tid}",
                f"{tp.get('short','')} {' '.join(tp.get('tags', []))} 传导机制 观察指标",
                f"{sec_txt} 重点跟踪指标：{'；'.join(tp.get('watch') or [])}",
            )

    # ------------------------------------------------------------------
    watch = _load_json("data/forecast/guangdong-fuel-watch.json")
    if watch:
        series = watch["series"]
        gas = series["gas"]
        quarter, oil, lng = watch["transit"][-1]
        add("hotspot:hormuz-gas-evidence", "M01_hotspots", "热点专题",
            "从霍尔木兹海峡油气通行到广东气电供气", "#hotspot/hormuz-2026",
            "霍尔木兹 海峡 LNG 原油 气态天然气 进口量 交付 广州 到货价 广东气电",
            f"美国能源信息署短期能源展望表4显示，{quarter}海峡石油及石油产品日均运输量为{oil}万桶，"
            f"液化天然气为{lng}亿立方英尺。{gas['date']}广州液化天然气到货价为{gas['latest']:g}元/吨"
            f"（{gas['source']}）。广东电厂实际可用气量还需核实合同交付、库存、海上气及管道气补充情况。")
        add("forecast:gd-gas-balance", "M19_forecast_workbenches", "供需情景测算",
            "广东气电燃料成本、限气与增购电力测算", "#tools/security/gd-gas",
            "现货比例 气耗 气源受限 月待替代电量 跨省增购 午后 晚峰 顶峰能力",
            "按参考发电量和随现货变价的气量占比测算全年燃料支出变化。供气约束另外输入，"
            "晚峰少供量包含在月少供量内。高温偏枯情景下依次比较气电减发、煤电增发和外购补充。"
            "外购取计划、送端余力、通道余量三者的最小值。储能仅用于分时平衡。")

    # M02. Curated 2026 Primary-Source News Digest (data/digest.json)
    # ------------------------------------------------------------------
    dg = _load_json("data/digest.json") or {}
    days = dg.get("days") or []
    # Latest 25 days: individual day chunks for high precision; older 90 days: grouped by 5-day windows so 100% of 238 items are searchable!
    for idx, day in enumerate(days[:25]):
        dt_str = day.get("date", "")
        items_txt = " | ".join(
            f"《{it.get('title')}》({','.join(it.get('tags') or [])})：{_clean(it.get('summary'), 170)}"
            for it in (day.get("items") or [])
        )
        kw_tags = " ".join(t for it in (day.get("items") or []) for t in (it.get("tags") or []))
        add(
            f"digest:{dt_str}",
            "M02_digest",
            "每日精选一手动态",
            f"{dt_str} 能源电力一手动态精选",
            "#hotspot/daily",
            f"{dt_str} 每日动态 快讯 新闻 {kw_tags}",
            items_txt,
        )
    older = days[25:]
    for g_idx in range(0, len(older), 5):
        grp = older[g_idx : g_idx + 5]
        d_hi, d_lo = grp[0].get("date", ""), grp[-1].get("date", "")
        lines = []
        kws = []
        for day in grp:
            for it in day.get("items") or []:
                lines.append(f"[{day.get('date')}]《{it.get('title')}》：{_clean(it.get('summary'), 125)}")
                kws.extend(it.get("tags") or [])
                kws.append(it.get("title", ""))
        add(
            f"digest:{d_lo}_{d_hi}",
            "M02_digest",
            "2026历史一手动态归档",
            f"{d_lo} 至 {d_hi} 能源电力权威动态归档",
            "#hotspot/daily",
            f"{d_lo} {d_hi} 动态归档 {' '.join(kws[:24])}",
            "；".join(lines),
        )

    # ------------------------------------------------------------------
    # M03. White-A4 Special Monographs (3) + Monthly (2) + Weekly (2) Briefs
    # ------------------------------------------------------------------
    sp_data = _load_json("data/briefs/special-research-reports.json") or {}
    for br in sp_data.get("briefs") or []:
        bid = br["briefId"]
        title = br.get("periodTitle") or br.get("shortTabTitle") or bid
        hm = "；".join(f"{m.get('label')}: {m.get('value')}{m.get('unit','')}({m.get('sub','')})" for m in (br.get("headlineMetrics") or []))
        kt = " ".join(f"({i+1}){_clean(t, 180)}" for i, t in enumerate(br.get("keyTakeaways") or []))
        add(
            f"brief:{bid}:overview",
            "M03_special_periodic_briefs",
            "白底A4专项深度研究专报",
            f"{title}（核心指标与总体结论）",
            f"#briefs/{bid}",
            f"{bid} {br.get('shortTabTitle','')} 白底专刊 深度专报 2028 2030 2035 2040",
            f"研究稿，情景数值待核。边界声明：{_clean(br.get('scopeBoundary'), 120)} 核心指标：{hm}。核心结论：{kt}",
        )
        for sec in br.get("sections") or []:
            sid = sec.get("sectionId", "sec")
            paras = " ".join(_clean(p, 260) for p in (sec.get("paragraphs") or []))
            tbl_txt = ""
            for tb in sec.get("customTables") or []:
                th = "/".join(str(c) for c in (tb.get("headers") or tb.get("columns") or []))
                rows = "；".join(
                    ",".join(str(cell) for cell in (r if isinstance(r, list) else list(r.values())))
                    for r in (tb.get("rows") or [])[:8]
                )
                tbl_txt += f" 附表《{tb.get('caption') or tb.get('title','')}》[{th}]：{rows}。"
            add(
                f"brief:{bid}:{sid}",
                "M03_special_periodic_briefs",
                "白底A4专报分章精要",
                f"{br.get('shortTabTitle', title)} · {sec.get('heading','')}",
                f"#briefs/{bid}",
                f"{bid} {br.get('shortTabTitle','')} {sec.get('heading','')}",
                f"研究稿，情景数值待核。{paras}{tbl_txt}",
            )

    mo_data = _load_json("data/briefs/monthly-power-econ-briefs.json") or {}
    for br in mo_data.get("briefs") or []:
        bid = br["briefId"]
        hm = "；".join(f"{m.get('label')}: {m.get('value')}{m.get('unit','')}({m.get('sub','')})" for m in (br.get("headlineMetrics") or []))
        kt = " ".join(_clean(x, 180) for x in (br.get("keyTakeaways") or []))
        secs = " ".join(f"【{s.get('heading')}】{' '.join(_clean(p, 160) for p in (s.get('paragraphs') or [])[:2])}" for s in (br.get("sections") or []))
        add(
            f"brief:{bid}",
            "M03_special_periodic_briefs",
            "月度电力与经济耦合简报",
            br.get("periodTitle", bid),
            f"#briefs/{bid}",
            f"{bid} {br.get('targetMonth','')} 月度简报 电力看经济 月报",
            f"仅比对部分底表字段，全文待核。核心指标：{hm}。核心要点：{kt} 章节摘要：{secs}",
        )

    wk_data = _load_json("data/briefs/weekly-reference-briefs.json") or {}
    for br in wk_data.get("briefs") or []:
        bid = br["briefId"]
        hm = "；".join(f"{m.get('label')}: {m.get('value')}{m.get('unit','')}({m.get('sub','')})" for m in (br.get("headlineMetrics") or []))
        kt = " ".join(_clean(x, 180) for x in (br.get("keyTakeaways") or []))
        fh = "；".join(
            f"{r.get('indicator') or r.get('name','')}:{r.get('latestPeriod','')} {r.get('latestValue') or r.get('latest') or r.get('value','')}({r.get('changeNote') or r.get('change') or r.get('note','')})"
            for r in (br.get("fuelAndHydroTable") or [])[:8]
            if isinstance(r, dict)
        )
        add(
            f"brief:{bid}",
            "M03_special_periodic_briefs",
            "每周能源电力供需参阅周报",
            br.get("periodTitle", bid),
            f"#briefs/{bid}",
            f"{bid} {br.get('issueCode','')} 周报 参阅周报 {br.get('windowStart','')} {br.get('windowEnd','')}",
            ("历史快照不完整，未收录项待核。" if br.get("historyStatus") == "incomplete" else "周度汇编，引用前须复核。") +
            f"窗口：{br.get('windowStart')}至{br.get('windowEnd')}。指标：{hm}。要闻与研判：{kt} 燃料与水情：{fh}",
        )

    # ------------------------------------------------------------------
    # M04. Short-Term Regional Peak-Supply Reports (11 reports)
    # ------------------------------------------------------------------
    st_data = _load_json("data/short-term/short-term-reports.json") or {}
    for rp in st_data.get("reports") or []:
        rid = rp["id"]
        km = "；".join(f"{m.get('label')}: {m.get('value')}({m.get('sub','')})" for m in (rp.get("keyMetrics") or []))
        secs = " ".join(f"【{s.get('heading')}】{_clean(s.get('body'), 180)}" for s in (rp.get("sections") or []))
        add(
            f"shortterm:{rid}",
            "M04_short_term_reports",
            "短期供需与迎峰保供专报",
            f"{rp.get('title')}（{rp.get('tightnessLevel','')} · {rp.get('updatedDate','')}）",
            f"#short-term/{rid}",
            f"{rid} {rp.get('groupTag','')} {rp.get('regionRole','')} {rp.get('seasonPhase','')} 迎峰保供 短期专报 {rp.get('tightnessLevel','')}",
            f"研究稿，待人工复核。{rp.get('headlineJudgment','')} 适用范围：{rp.get('boundary','')} 关键指标：{km}。详细研判：{secs}",
        )

    # ------------------------------------------------------------------
    # M05. 49 Country × Domain Mid/Long-Term Trend Monographs (7×7)
    # ------------------------------------------------------------------
    dt_data = _load_json("data/trends/domain-trends.json") or {}
    for card in dt_data.get("cards") or []:
        cid = card["cardId"]
        tgt = card["targetId"]
        dom = card["domainId"]
        route = f"#trends/{tgt}-{dom}"
        ref = card.get('regionalComparison')
        if ref:
            add(f'comparison:{cid}', 'M05_domain_trends_49', '国内全社会用电量比较',
                '“十四五”南方五省区与全国用电增速比较', route,
                '南方五省区 全国 用电 增速 年均 十四五 电量 对比 比较 南方电网',
                ref['statement'] + ' 原文见报告复算依据。不能由此推断产业转移贡献。')
        anchors = card.get("computedAnchors") or []
        if isinstance(anchors, list):
            anc_txt = "，".join(f"{a.get('label')}:{_fmt_num(a.get('value'))}{a.get('unit','')}" for a in anchors[:10] if isinstance(a, dict))
        elif isinstance(anchors, dict):
            anc_txt = "，".join(f"{k}={_fmt_num(v)}" for k, v in list(anchors.items())[:10] if not isinstance(v, (dict, list)))
        else:
            anc_txt = ""
        secs = card.get("sections") or {}
        sec_labels = [
            ("currentStatus", "现状"),
            ("historicalTrend", "历史演变"),
            ("structuralDivergence", "结构分化"),
            ("outlookTrend", "远期趋势"),
            ("keyBottlenecks", "关键瓶颈"),
            ("planningImplications", "规划启示"),
        ]
        # Never serve a disputed edition as current evidence. The signed text remains unchanged.
        disputed = {"TREND-CHN-DEMAND": {"historicalTrend": "7.31%", "structuralDivergence": "1839.7"},
                    "TREND-JPN-ENERGY": {"outlookTrend": "4,500"}}
        skip = {k for k, token in disputed.get(cid, {}).items() if token in str(secs.get(k, ""))}
        sec_summary = " ".join(f"【{lbl}】{_clean(secs.get(k, ''), 135)}" for k, lbl in sec_labels if secs.get(k) and k not in skip)
        if skip:
            sec_summary += " 部分段落的数字与底表尚未核对一致，暂不引用。"
        add(
            f"trend:{tgt}-{dom}",
            "M05_domain_trends_49",
            "7×7国别领域中长期趋势专报",
            f"{card.get('targetName')} · {card.get('domainName')}（{dt_data.get('edition','2026Q4')}）",
            route,
            f"{cid} {tgt} {dom} {card.get('targetName','')} {card.get('domainName','')} {' '.join(card.get('viewThemes') or [])} 趋势专报 49篇",
            (ref['statement'] if ref else card.get('correctionNote','')) + f"研究稿，引用前须复核。指标：{anc_txt}。{sec_summary}",
        )

    # ------------------------------------------------------------------
    # M06. Power-Economy High-Frequency Monitor (#econ)
    # ------------------------------------------------------------------
    ec_data = _load_json("data/econ/power-economy-monitor.json") or {}
    mm = ec_data.get("monthlyMainTable") or {}
    for per in mm.get("periods") or []:
        pid = per.get("periodId", "")
        secs = "；".join(
            f"{s.get('label') or s.get('name','')}: 用电{_fmt_num(s.get('yiKWh'))}亿度(同比{_fmt_num(s.get('yoyPct'))}%, 拉动{_fmt_num(s.get('pullPp'))}pp)"
            for s in (per.get("sectors") or [])
        )
        add(
            f"econ:period:{pid}",
            "M06_econ_monitor",
            "电力看经济·月度主表",
            f"电力看经济主表 · {per.get('periodLabel', pid)}",
            "#econ",
            f"电力看经济 {pid} {per.get('periodLabel','')} 三次产业 居民用电 规上工业增加值 高技术装备制造",
            f"全社会用电量 {_fmt_num(per.get('totalYiKWh'))} 亿千瓦时（同比 {_fmt_num(per.get('totalYoYPct'))}%），"
            f"规上工业发电量 {_fmt_num(per.get('nbsGenYiKWh'))} 亿千瓦时（同比 {_fmt_num(per.get('nbsGenYoYPct'))}%），"
            f"规上工业增加值同比 {_fmt_num(per.get('nbsIndVaYoYPct'))}%。{per.get('twoYearCagrNote','')} 气温耦合：{per.get('climateCoupling','')} 分部门：{secs}",
        )
    # Separate period-bound observations from mixed-period report excerpts. Do not
    # use the facility total or an industry-wide proxy when a month is missing.
    endpoints = set()
    for entry in mm.get('periods') or []:
        match = re.fullmatch(r'(\d{4})-(?:01_)?(0[1-9]|1[0-2])', str(entry.get('periodId') or ''))
        if match:
            endpoints.add('-'.join(match.groups()))
    for endpoint in sorted(endpoints):
        for row in internet_service_observations(ec_data, endpoint):
            if 'yiKWh' not in row:
                continue
            add('econ:internet:' + row['periodId'], 'M06_econ_monitor', '分行业用电统计',
                row['periodLabel'] + '全国互联网数据服务用电', '#econ',
                row['periodId'] + ' 互联网数据服务 当期电量 同比 行业用电',
                f"{row['periodLabel']}，全国互联网数据服务用电{row['yiKWh']:g}亿千瓦时，同比{row['yoyPct']:+g}%。"
                f"行业统计不等于全部算力用电。国家能源局原文：{row['sourceUrl']}")
    study = compile_study(ec_data)
    for rid, label, text in zip(('econ:south5','econ:south5:ytd'), ('10月当月','1—10月累计'), excerpts(study)):
        add(rid, 'M06_econ_monitor', '电力看经济·南方五省区', '2026年'+label+'南方五省区与全国用电对比',
            '#econ/south', '南方五省区 南方电网经营区 广东 广西 云南 贵州 海南 全社会用电 '+label, text)
    em_subs = (ec_data.get("emergingSubsectorsTable") or {}).get("subsectors") or []
    if em_subs:
        lines = []
        for s in em_subs:
            obs = [f"{k}:{v.get('display')}" for k, v in (s.get("observations") or {}).items() if v.get("status") == "published"]
            lines.append(f"{s.get('name')}({s.get('gbCode','')}, 披露频次:{s.get('frequencyBadge','')}): {', '.join(obs)}；实物对照:{s.get('physicalProxyNote','')}")
        add(
            "econ:emerging_subsectors",
            "M06_econ_monitor",
            "电力看经济·新动能细分赛道",
            "新三样、算力互联网数据服务、充换电与高技术细分行业用电真实披露台账",
            "#econ",
            "新三样 新能源汽车 光伏制造 锂电池 充换电 互联网数据服务 算力 电力看经济 细分行业",
            " | ".join(lines),
        )
    ipc = ec_data.get("industrialProductsComparison") or {}
    if ipc:
        prods = "；".join(
            f"{p.get('name') or p.get('product','')}: {_clean(json.dumps(p, ensure_ascii=False), 120)}"
            for p in (ipc.get("products") or [])[:15]
        )
        guards = "；".join(_clean(g, 120) for g in (ipc.get("fourStatisticalGuardrails") or []))
        alerts = _clean(json.dumps(ipc.get("provincialSelfGenAlerts") or {}, ensure_ascii=False), 480)
        add(
            "econ:industrial_products_selfgen",
            "M06_econ_monitor",
            "电力看经济·高载能实物量与表后光伏/自备电厂校核",
            "重点工业产品产量耗电对照、四大统计防坑护栏及鲁苏浙冀粤分布式光伏与鲁疆蒙桂滇自备电厂预警",
            "#econ",
            "高载能 粗钢 电解铝 水泥 多晶硅 自备电厂 分布式光伏 表后遮蔽 山东 新疆 内蒙古 广西 云南 江苏 浙江 河北 广东",
            f"统计护栏：{guards}。分省自备电厂与分布式光伏遮蔽预警：{alerts}。工业品耗电对照：{prods}",
        )

    # ------------------------------------------------------------------
    # M07. 31 China Provinces Full Supply-Demand, Fuel Mix & Monthly YTD Profiles
    # ------------------------------------------------------------------
    atlas = _load_json("assets/public-data/provincial-supply-demand-atlas.json") or {}
    ed_data = _load_json("assets/public-data/electricity-demand.json") or {}
    gen_data = _load_json("assets/public-data/generation.json") or {}
    prov_fuel = _load_json("data/provinces.json") or {}

    ed_cn_provs = {}
    raw_cn_p = (ed_data.get("china") or {}).get("provinces") or []
    if isinstance(raw_cn_p, list):
        for p in raw_cn_p:
            ed_cn_provs[str(p.get("code"))] = p
    elif isinstance(raw_cn_p, dict):
        ed_cn_provs = {str(k): v for k, v in raw_cn_p.items()}

    gen_yr = (gen_data.get("frequencies") or {}).get("yearly") or {}
    gen_periods = gen_yr.get("periods") or []
    gen_metrics = gen_yr.get("metrics") or {}

    # Index provincial coal/oil/gas series by province short/name
    fuel_by_region: dict[str, list[str]] = {}
    for s in prov_fuel.get("series") or []:
        reg = s.get("region", "")
        pts = s.get("points") or []
        latest = pts[-1] if pts else {}
        fuel_by_region.setdefault(reg, []).append(
            f"{s.get('name')}({latest.get('period','')}): {_fmt_num(latest.get('value'))}{s.get('unit','')}"
        )

    for code, pm in sorted((atlas.get("provinces") or {}).items(), key=lambda kv: kv[1].get("rank2025", 99)):
        pname = pm.get("name", "")
        pshort = pm.get("short", pname[:2])
        ed_p = ed_cn_provs.get(str(code)) or {}
        snap = ed_p.get("snapshot") or {}

        # Extract 2025 fuel breakdown from generation.json
        mix_parts = []
        if gen_periods and gen_periods[-1] == "2025":
            idx25 = len(gen_periods) - 1
            for fk, flbl in [("total", "总发电"), ("coalpower", "火电/煤电"), ("hydro", "水电"), ("wind", "风电"), ("solar", "光伏"), ("nuclear", "核电")]:
                arr = (gen_metrics.get(fk) or {}).get(str(code))
                if isinstance(arr, list) and len(arr) > idx25 and arr[idx25] is not None:
                    mix_parts.append(f"{flbl}{_fmt_num(arr[idx25])}亿度")

        # Match provincial fuel series
        f_notes = []
        for rk, rlist in fuel_by_region.items():
            if (pshort and pshort in rk) or (pname and pname[:2] in rk):
                f_notes.extend(rlist)

        gap = pm.get('demandGenerationGap', pm.get('netImport'))
        gap_lbl = f"发用电统计差额（全社会用电减规上发电）{_fmt_num(gap)}亿千瓦时，非跨省净受入实绩" if gap is not None else "缺少可对照的发用电差额"
        hist_d = ",".join(_fmt_num(x) for x in (pm.get("demHist") or []))
        hist_g = ",".join(_fmt_num(x) for x in (pm.get("genHist") or []))
        snap_txt = ""
        if snap:
            snap_txt = ' 工业与居民等分项请在分省页核对具体统计期。'
        weather = (pm.get("weatherText") or "").strip()
        weather_note = f"保供与气象水文特征：{weather}。" if weather else ""

        add(
            f"prov:{code}",
            "M07_provinces_31",
            "31省区源荷平衡与能源档案",
            f"{pname}（{pshort} · 行政码{code}）2020—2026发用电平衡、电源结构与一次能源台账",
            f"#demand/cn-{code}",
            f"{pname} {pshort} {ed_p.get('nameEn','')} {ed_p.get('region','')} 分省用电 规上发电 统计差额 电源结构 #atlas/{code}",
            f"2025年全社会用电量 {_fmt_num(pm.get('demand2025'))} 亿千瓦时（全国第{pm.get('rank2025')}位，十四五CAGR {_fmt_num(pm.get('cagr14'))}%，人均 {_fmt_num(pm.get('perCapita'))} 千瓦时），"
            f"规上发电量 {_fmt_num(pm.get('gen2025'))} 亿千瓦时，{gap_lbl}，发用电量比值 {_fmt_num(pm.get('selfSuff'))}%，清洁发电占比 {_fmt_num(pm.get('cleanPct'))}%。"
            f"2025分品种发电：{', '.join(mix_parts) or '见分省序列'}。2020—2025用电序列[{hist_d}]亿度，发电序列[{hist_g}]亿度。"
            f"{weather_note}{snap_txt}"
            + (f" 省内一次能源/燃料监测：{'；'.join(f_notes)}。" if f_notes else ""),
        )

    if atlas.get("corridors"):
        cor_txt = "；".join(
            f"{c.get('label')}({c.get('from')}->{c.get('to')}, 规模:{c.get('vol','')})"
            for c in (atlas.get("corridors") or [])
        )
        add(
            "prov:corridors_17",
            "M07_provinces_31",
            "跨省跨区输电通道",
            "全国17条重点跨省跨区特高压与西电东送/北电南送通道台账",
            "#atlas",
            "西电东送 北电南送 特高压 跨省跨区 送电通道 外送通道 联络线 21237亿千瓦时",
            f"2025年全国跨省跨区输送电量 21,237 亿千瓦时（同比+6.3%，占全社会用电 20.5%）。通道配置示意，所列规模不是实际输电量：{cor_txt}",
        )

    # ------------------------------------------------------------------
    # M08. 35 Global Economies Energy, Electrification & Electricity Demand
    # ------------------------------------------------------------------
    we_data = _load_json("assets/public-data/world-energy.json") or {}
    ed_glob_map = {e["id"]: e for e in ((ed_data.get("global") or {}).get("economies") or []) if e.get("id")}

    if we_data.get("chinaCecReport"):
        cec = we_data["chinaCecReport"]
        sb = "；".join(
            f"{b.get('name')}({b.get('year')}): 全终端{_fmt_num(b.get('all'))}%(工业{_fmt_num(b.get('industry'))}%/建筑{_fmt_num(b.get('buildings'))}%/交通{_fmt_num(b.get('transport'))}%)"
            for b in (we_data.get("sectoralBenchmarks") or [])
        )
        add(
            "world:electrification_benchmarks",
            "M08_world_35",
            "全球终端电气化率对标",
            "中外终端用能电气化率（工业/建筑/交通）权威对标与中电联2030目标",
            "#world/elec",
            "终端电气化率 电气化 工业电气化 建筑电气化 交通电气化 大湾区 欧美日对标 29.5% 35%",
            f"中电联报告：{ _clean(json.dumps(cec, ensure_ascii=False), 420) }。分部门国际对标：{sb}",
        )

    for ec in we_data.get("economies") or []:
        eid = ec["id"]
        ename = ec.get("name", eid)
        en_name = ec.get("nameEn", "")
        sn = ec.get("snapshot") or {}
        ed_g = (ed_glob_map.get(eid) or {}).get("snapshot") or {}
        add(
            f"world:{eid}",
            "M08_world_35",
            "全球35经济体能源与电力档案",
            f"{ename}（{en_name} · {eid}）一次能源、终端电气化率、装机与发用电全口径档案",
            "#world",
            f"{eid} {ename} {en_name} {ec.get('region','')} {' '.join(ec.get('keywords') or [])} 全球能源 电气化率 发电装机 用电量 #world/elec #demand",
            f"【一次能源({sn.get('primaryYear', 2025)})】总消费 {_fmt_num(sn.get('totalEnergyTWh'))} TWh(同比{_fmt_num(sn.get('totalEnergyYoYPct'))}%)，人均 {_fmt_num(sn.get('energyPerCapitaKWh'))} kWh，"
            f"化石占比 {_fmt_num(sn.get('fossilEnergySharePct'))}%(煤{_fmt_num(sn.get('coalConsTWh'))}/油{_fmt_num(sn.get('oilConsTWh'))}/气{_fmt_num(sn.get('gasConsTWh'))} TWh；"
            f"自给率：煤{_fmt_num(sn.get('coalSelfSuffPct'))}%/油{_fmt_num(sn.get('oilSelfSuffPct'))}%/气{_fmt_num(sn.get('gasSelfSuffPct'))}%)。"
            f"【电气化率】终端电气化率 {_fmt_num(sn.get('tfecElecPct'))}%(2000年{_fmt_num(sn.get('tfec2000Pct'))}%，提升+{_fmt_num(sn.get('tfecGain2000Pp'))}pp"
            + (f"；{sn.get('tfecAltLabel')}" if sn.get("tfecAltLabel") else "")
            + f")，电动车渗透率 {_fmt_num(sn.get('evSharePct'))}%({sn.get('evSharePeriod','')})。"
            f"【电力与装机({sn.get('elecYear', 2025)})】用电 {_fmt_num(sn.get('demandTWh') or ed_g.get('demand2025TWh'))} TWh，发电 {_fmt_num(sn.get('genTWh'))} TWh(同比{_fmt_num(sn.get('genYoYPct'))}%)，"
            f"人均用电 {_fmt_num(sn.get('elecPerCapitaKWh'))} kWh；总装机 {_fmt_num(sn.get('totalCapGW'))} GW(风光 {_fmt_num(sn.get('windSolarCapGW'))} GW)，"
            f"清洁发电占比 {_fmt_num(sn.get('cleanElecSharePct'))}%(风光{_fmt_num(sn.get('windSolarElecSharePct'))}%/煤电{_fmt_num(sn.get('coalElecSharePct'))}%/气电{_fmt_num(sn.get('gasElecSharePct'))}%/水电{_fmt_num(sn.get('hydroElecSharePct'))}%/核电{_fmt_num(sn.get('nuclearElecSharePct'))}%)，"
            f"电力碳强度 {_fmt_num(sn.get('carbonIntensityGCO2'))} gCO2/kWh。"
            + (f" 2026最新({sn.get('ytd2026Period','')}): 发电 {_fmt_num(sn.get('ytd2026GenTWh'))} TWh(同比{_fmt_num(sn.get('ytd2026YoYPct'))}%)。" if sn.get("ytd2026GenTWh") else ""),
        )

    # ------------------------------------------------------------------
    # M09. Primary Energy / Coal / Oil / Gas Series (33) & Lab Series Catalog (180)
    # ------------------------------------------------------------------
    en_data = _load_json("data/energy.json") or {}
    for s in en_data.get("series") or []:
        sid = s["id"]
        pts = s.get("points") or []
        recent = ", ".join(f"{p['period']}:{_fmt_num(p['value'])}" for p in pts[-6:])
        add(
            f"energy:{sid}",
            "M09_fuel_series",
            "一次能源与燃料价格序列",
            f"{s.get('name')}（{s.get('region')} · {s.get('unit')}）",
            f"#energy/{sid}",
            f"{sid} {s.get('commodity','')} {s.get('kind','')} {s.get('region','')} {s.get('name','')} 煤炭 原油 天然气 LNG 价格 产量 进口",
            f"口径：{s.get('basis','')}（频次：{s.get('frequency')}，来源：{s.get('sourceName')}）。近期实测序列（单位：{s.get('unit')}）：{recent}。",
        )

    cat_data = _load_json("data/lab-series/catalog.json") or {}
    by_topic: dict[str, list[str]] = {}
    for s in cat_data.get("series") or []:
        by_topic.setdefault(s.get("topic", "综合"), []).append(
            f"{s.get('code')}《{s.get('name')}》({s.get('region')},{s.get('frequency')},{s.get('unit')},{s.get('start')}~{s.get('end')},共{s.get('count')}期)"
        )
    for topic, items_list in by_topic.items():
        add(
            f"series:topic:{topic}",
            "M09_fuel_series",
            "长序列观测数据库目录",
            f"实验室9.5万点长序列库 · {topic}主题（共{len(items_list)}条序列）",
            "#series",
            f"序列浏览器 长序列 历史数据 {topic} 95380 180条",
            "；".join(items_list[:26]),
        )

    # ------------------------------------------------------------------
    # M10. 126 National Energy & Power Policies (5D Analysis + Interpretations)
    # ------------------------------------------------------------------
    pol_data = _load_json("data/policies.json") or {}
    if __package__:
        from .planning_evidence import capacity_excerpts
    else:
        from planning_evidence import capacity_excerpts
    mc_data = _load_json("data/knowledge/mechanism-cards.json") or {}
    cap_card, = [c for c in mc_data['cards'] if c['id']=='MECH-07']
    coal_terms,storage_terms = capacity_excerpts(cap_card,_load_json('data/policy-text/index.json')['documents'])
    for p in pol_data.get("items") or []:
        pid = p["id"]
        ana = p.get("analysis") or {}
        interps = p.get("interpretations") or {}
        off_i = "；".join(f"官方解读《{x.get('title')}》:{_clean(x.get('summary'), 90)}" for x in (interps.get("official") or [])[:2])
        exp_i = "；".join(f"{x.get('speaker') or x.get('org','')}《{x.get('title')}》:{_clean(x.get('summary'), 90)}" for x in (interps.get("expert") or [])[:2])
        targets = "、".join(
            (f"{x.get('term') or x.get('label') or x.get('target','')}:{x.get('value') or x.get('note','')}" if isinstance(x, dict) else str(x))
            for x in (ana.get("targets") or [])[:4]
        )
        new_exp = "、".join(
            (f"「{x.get('term','')}」({_clean(x.get('note',''), 65)})" if isinstance(x, dict) else str(x))
            for x in (ana.get("newExpressions") or [])[:3]
        )
        add(
            f"policy:{pid}",
            "M10_policies_126",
            "国家能源电力政策库",
            f"《{p.get('title')}》（{p.get('number') or p.get('issuer','')} · {p.get('date','')}）",
            f"#policy/{pid}",
            f"{pid} {p.get('number','')} {p.get('issuer','')} {p.get('category','')} {p.get('title','')} 国家政策 法规",
            ("政策分析待核。" if p.get('reviewStatus') != 'reviewed' else
             "自动摘编，仅核对引文，分析不代表人工审定。" if '自动发布' in (p.get('noteProcess') or '') else "") +
            ((storage_terms + ' ') if pid=='capacity-114' else '') +
            f"发文机关：{p.get('issuer','')}，文号：{p.get('number','无')}，日期：{p.get('date')}。要点：{'；'.join((p.get('highlights') or [])[:3])} "
            f"适用对象及目标：{targets}。新提法：{new_exp}。供需影响：{_clean(ana.get('supplyDemandImpact') or p.get('impact',''), 220)} "
            + (f"{off_i} {exp_i}" if (off_i or exp_i) else ""),
        )

    # ------------------------------------------------------------------
    # M11. 19 Domestic + 42 International Energy & Power Strategic Plans (61 total)
    # ------------------------------------------------------------------
    dom_plans = _load_json("data/planning/domestic-plans.json") or {}
    for ld in dom_plans.get("ledgers") or []:
        lid = ld["id"]
        inds = "；".join(
            f"{x.get('metric')}: 十四五[{x.get('target14th')}]->2025实绩[{x.get('actual2025')}]->十五五[{x.get('target15th')}]"
            for x in (ld.get("keyQuantitativeIndicators") or [])[:6]
        )
        add(
            f"plan:cn:{lid}",
            "M11_plans_61",
            "国内十四五/十五五规划台账",
            f"{ld.get('regionName')} · {ld.get('title')}",
            "#policy/cn-plans",
            f"{lid} {ld.get('regionName','')} {ld.get('groupLabel','')} 十四五规划 十五五规划 能源规划 电力规划 #policy/plan-compare",
            f"发布机构：{ld.get('issuingBody')}（口径：{ld.get('elecMetricBasis')}）。2025收官实绩：{_clean(ld.get('actual2025Completion'), 160)} "
            f"十五五目标导向：{_clean(ld.get('plan15thTargets'), 220)} 核心量化指标：{inds}",
        )

    intl_plans = _load_json("data/planning/international-plans.json") or {}
    for pl in intl_plans.get("plans") or []:
        pid = pl["id"]
        add(
            f"plan:intl:{pid}",
            "M11_plans_61",
            "国际能源电力战略规划台账",
            f"{pl.get('countryOrOrg')} · {pl.get('titleZh')}（{pl.get('titleOrig','')}）",
            "#policy/intl-plans",
            f"{pid} {pl.get('countryOrOrg','')} {pl.get('regionGroup','')} {pl.get('issuingBody','')} 国际规划 战略规划 财年口径 #policy/plan-compare",
            f"机构：{pl.get('issuingBody')}，规划期：{pl.get('planningHorizon')}（日历/财年口径：{pl.get('calendarBasis')}；电力口径：{pl.get('elecMetricBasis')}）。"
            f"2030目标：{_clean(pl.get('targets2030'), 200)} 2035及远期目标：{_clean(pl.get('targets2035OrLongTerm'), 180)} "
            f"保供与电网重点：{_clean(pl.get('supplySecurityAndGridFocus'), 180)}",
        )


    # Index National 1+6, Two-Grid & 31-Province 15th Five-Year Planning Panorama (#policy/15fyp)
    pan15 = _load_json("data/planning/china-15fyp-panorama.json") or {}
    if pan15.get("nationalSuite1Plus6"):
        s_txt = " | ".join(
            f"{x.get('order')}《{x.get('title')}》({x.get('docNo')}): {x.get('coreTargets')} 剖析:{x.get('deepAnalysis')}"
            for x in pan15["nationalSuite1Plus6"]
        )
        add(
            "plan15fyp:national_1plus6",
            "M11_plans_61",
            "全国与31省十五五能源及新型电力系统规划深度剖析",
            "国家“1+6”十五五能源与新型电力系统规划体系（884号/942号/1067号/1565号等）与五大范式跃迁全解",
            "#policy/15fyp",
            "十五五能源规划 新型电力系统规划 884号文 942号文 54亿千瓦 58亿吨标煤 双50% 3亿千瓦新型储能 9亿千瓦分布式 西电东送4.2亿",
            s_txt,
        )
    if pan15.get("twoGridsComparison"):
        g_txt = " | ".join(
            f"[{g.get('dim')}] 国家:{g.get('national')}; 国网:{g.get('sgcc')}; 南网:{g.get('csg')}"
            for g in pan15["twoGridsComparison"]
        )
        add(
            "plan15fyp:two_grids_sgcc_csg",
            "M11_plans_61",
            "国网与南网十五五新型电力系统规划横比",
            "国家电网（26省·4万亿投资·煤电35%最小出力）与南方电网（五省区·非化石电量64%·电气化率38%·需求响应8%）十五五路线图对比",
            "#policy/15fyp",
            "国家电网 南方电网 两网十五五规划 4万亿 5万亿 64% 6000万千瓦储能 煤电35% 零碳园区",
            g_txt,
        )
    for pv in pan15.get("provinces31") or []:
        a25 = pv.get("actual2025") or {}
        add(
            f"plan15fyp:prov:{pv.get('code')}",
            "M11_plans_61",
            "31省区十五五能源与新型电力系统规划剖析",
            f"{pv.get('name')}“十五五”能源与新型电力系统规划目标、供需矛盾与破局路径（{pv.get('archetypeName','')}）",
            "#policy/15fyp",
            f"{pv.get('name')} 十五五规划 能源规划 电力规划 新型电力系统 {' '.join(pv.get('tags2030') or [])}",
            f"文件状态：{pv.get('planDocStatus')}。2025年全社会用电{_fmt_num(a25.get('demandYiKwh'))}亿度(全国第{pv.get('rank2025')})，发电{_fmt_num(a25.get('genYiKwh'))}亿度，清洁占比{_fmt_num(a25.get('cleanPct'))}%，规上发电与用电比值{_fmt_num(a25.get('selfSuffPct'))}%。"
            f"2030目标锚点：{pv.get('targets2030')} 一号矛盾：{pv.get('coreBottleneck')} 破局路径：{pv.get('newPowerSystemPath')}",
        )

    # ------------------------------------------------------------------
    # M12. Views (501), Flagship Report Digests (18), Institutional Forecast Comparisons (11 + 17 split)
    # ------------------------------------------------------------------
    vw_data = _load_json("data/views.json") or {}
    for rp in vw_data.get("reports") or []:
        rid = rp["id"]
        add(
            f"view_report:{rid}",
            "M12_views_reports_comparisons",
            "权威旗舰报告导读",
            f"{rp.get('organization')}《{rp.get('title')}》（{rp.get('latestEdition')}）",
            "#views/reports",
            f"{rid} {rp.get('organization','')} {rp.get('title','')} 旗舰报告 定期报告 预计更新 {rp.get('nextExpected','')}",
            f"发布周期：{rp.get('frequency')}，最新期次：{rp.get('latestEdition')}（{rp.get('latestDate')}，下次预计：{rp.get('nextExpected')}）。"
            f"核心研判：{rp.get('coreJudgement')}",
        )

    for cmp in vw_data.get("comparisons") or []:
        cid = cmp["id"]
        fcs = "；".join(
            f"{f.get('org') or f.get('institution','')}: {f.get('value') or f.get('forecast','')}({_clean(f.get('note') or f.get('basis',''), 70)})"
            for f in (cmp.get("forecasts") or [])
        )
        add(
            f"view_cmp:{cid}",
            "M12_views_reports_comparisons",
            "多机构预测横比",
            f"{cmp.get('indicator')}（{cmp.get('period')}）多机构预测对比",
            "#views/compare",
            f"{cid} {cmp.get('indicator','')} {cmp.get('period','')} 多机构预测 机构对比 预测分歧",
            f"平台基准锚点：{cmp.get('platformBaseline')}。各机构预测明细：{fcs}",
        )

    fc_split = _load_json("data/views/forecast-comparisons-split.json") or {}
    if fc_split.get("shortTerm2026_2027"):
        st_lines = [
            f"{x.get('institution')}({x.get('publishDate')},{x.get('targetRegion')}): 增速[{x.get('demandGrowth2026_2027')}], 峰值[{x.get('peakLoadOutlook')}], 煤油气[{x.get('coalOilGasPrice')}], 现货保供[{x.get('spotAndAdequacy')}]"
            for x in fc_split["shortTerm2026_2027"]
        ]
        add(
            "view_cmp:split_short_2026_2027",
            "M12_views_reports_comparisons",
            "2026—2027短期多机构预测对比",
            "7大权威机构对2026—2027年用电增速、最高负荷、煤油气价格与现货保供预测横比",
            "#views/compare",
            "2026预测 2027预测 短期预测 中电联 国网 能源局 IEA EIA 券商 煤价 现货电价",
            " | ".join(st_lines),
        )
    if fc_split.get("midLongTerm2030_2060"):
        ml_lines = [
            f"{x.get('institution')}({x.get('horizonYear')},{x.get('targetRegion')}): 用电量[{x.get('demandForecast')}], 全社会峰值[{x.get('wholeSocietyPeakLoad')}], 统调峰值[{x.get('dispatchPeakLoad')}], 电气化率[{x.get('electrificationRate')}], 新动能[{x.get('capacityAndEmergingLoad')}]"
            for x in fc_split["midLongTerm2030_2060"]
        ]
        add(
            "view_cmp:split_midlong_2030_2060",
            "M12_views_reports_comparisons",
            "2030/2035/2060中长期多机构预测对比",
            "10大国内外权威机构对2030/2035/2060全社会用电量、双口径峰值负荷与电气化率预测横比",
            "#views/compare",
            "多机构 多机构预测 预测对比 2030预测 2035预测 2060预测 全社会用电量 统调最高负荷 中长期预测 十五五 电规总院 国网能源院 中电联 IEA 清华",
            " | ".join(ml_lines),
        )

    # Group all 501 views into compact ~5-item thematic batches (101 chunks covering 100% of all 501 views!)
    all_views = vw_data.get("views") or []
    by_theme_views: dict[str, list[dict[str, Any]]] = {}
    for v in all_views:
        by_theme_views.setdefault(v.get("theme") or "综合研判", []).append(v)
    for th, vlist in by_theme_views.items():
        for b_idx in range(0, len(vlist), 5):
            batch = vlist[b_idx : b_idx + 5]
            speakers = " ".join(f"{v.get('speaker','')} {' '.join(v.get('topics') or [])}" for v in batch)
            body_lines = []
            for v in batch:
                dt_v = (v.get("source") or {}).get("date", "")
                m_obj = v.get("metric")
                if isinstance(m_obj, dict):
                    met = f" [指标:{m_obj.get('name','')}={m_obj.get('value','')}{m_obj.get('unit','')}({m_obj.get('period','')})]"
                elif m_obj:
                    met = f" [指标:{m_obj}]"
                else:
                    met = ""
                body_lines.append(
                    f"• {v.get('speaker')}({v.get('speakerRole','')},{dt_v})：{v.get('judgement')}{met}——“{_clean(v.get('quote'), 95)}”"
                )
            route_v = "#views/broker" if all(v.get("category") in {"cn-broker", "intl-broker"} for v in batch) else "#views"
            add(
                f"views:{th}:{b_idx//5 + 1}",
                "M12_views_reports_comparisons",
                f"各方观点·{th}",
                f"{th}权威观点摘编（第{b_idx//5 + 1}组：{batch[0].get('speaker')}等）",
                route_v,
                f"各方观点 专家观点 研报 {th} {speakers}",
                " ".join(body_lines),
            )

    # ------------------------------------------------------------------
    # M13. Core Terms (30), Mechanism Cards (15), Empirical Tables (3) & Knowledge Graph
    # ------------------------------------------------------------------
    ct_data = _load_json("data/knowledge/core-terms.json") or {}
    for tm in ct_data.get("terms") or []:
        tid = tm["id"]
        add(
            f"term:{tid}",
            "M13_knowledge_terms_mechs_tables",
            "专业名词与统计口径词条",
            f"专业词条：{tm.get('term')}（{tid}）",
            f"#knowledge/terms-{tm.get('themeId','')}" if tm.get("themeId") else "#knowledge/terms",
            f"{tid} {tm.get('term','')} {tm.get('themeId','')} 名词解释 统计口径 公式 避坑指南",
            f"公式/规则：{tm.get('formulaOrRule','')}。定义：{_clean(tm.get('definition'), 220)} "
            f"常见误区：{_clean(tm.get('typicalPitfall'), 180)} 使用规范：{_clean(tm.get('usageGuide'), 160)} 权威依据：{tm.get('authoritySource','')}",
        )

    for cd in mc_data.get("cards") or []:
        cid = cd["id"]
        bounds = _clean(cd.get('keyParametersAndBoundaries'), 400)
        if cid == 'MECH-07':
            # Keep the assessment clause and the subsequent provincial boundary together, before truncation.
            bounds = bounds.replace('① ', '').replace('② ', '').replace('③ ', '') + coal_terms
        docs = "、".join(str(x.get("title") if isinstance(x, dict) else x) for x in (cd.get("basisDocuments") or [])[:4])
        add(
            f"mech:{cid}",
            "M13_knowledge_terms_mechs_tables",
            "核心市场与价格机制详解卡",
            f"机制卡 {cid}：{cd.get('title')}",
            f"#knowledge/mechanisms-{cid}",
            f"{cid} {cd.get('title','')} {' '.join(str(x.get('docCode','')) for x in cd.get('basisDocuments',[]) if isinstance(x,dict))} {' '.join(cd.get('watchKeywords') or [])} 市场机制 价格机制 绿证 容量电价 现货",
            ("本次修订待人工终审。" if cd.get('reviewStatus') == 'pending_manual_review' else "") +
            f"{bounds} "
            f"依据文件：{docs}（生效/划断：{cd.get('effectiveAndCutoffDate','')}）。"
            f"核心机制：{_clean(cd.get('coreMechanism'), 240)} "
            f"供需影响：{_clean(cd.get('supplyDemandImpact'), 200)}",
        )

    et_data = _load_json("data/knowledge/empirical-tables.json") or {}
    for tb in et_data.get("tables") or []:
        tbid = tb["id"]
        cols = tb.get("columns") or []
        rows = tb.get("rows") or []
        # Chunk rows in groups of 7 so every single province/row cell is 100% preserved and retrievable!
        for r_idx in range(0, max(1, len(rows)), 4):
            sub_rows = rows[r_idx : r_idx + 4]
            r_txts = []
            r_kws = []
            for r in sub_rows:
                parts = []
                for c in cols:
                    ck = c["key"]
                    val = r.get(ck)
                    if isinstance(val, dict):
                        v_str = val.get("value", "")
                    else:
                        v_str = str(val or "")
                    if ck == cols[0]["key"]:
                        r_kws.append(v_str)
                    parts.append(f"{c['label']}:{v_str}")
                r_txts.append("[" + " | ".join(parts) + "]")
            add(
                f"emptable:{tbid}:{r_idx//4 + 1}",
                "M13_knowledge_terms_mechs_tables",
                "通用经验结论速查表",
                f"{tb.get('title')}（第{r_idx//4 + 1}部分）",
                f"#knowledge/tables-{tbid}",
                f"{tbid} {tb.get('shortTitle','').replace(' ','')} {tb.get('title','')} {' '.join(r_kws)} 经验表 速查表",
                " ".join(r_txts),
            )


    spot_led = _load_json("data/knowledge/provincial-spot-ledger.json") or {}
    if spot_led.get("nationalSummary2026Ytd10"):
        ns = spot_led["nationalSummary2026Ytd10"]
        add(
            "spot_ledger:national_2026",
            "M13_knowledge_terms_mechs_tables",
            "全国及各省电力交易中心现货运行台账",
            f"全国各电力交易中心市场化与电力现货交易简况（{ns.get('period','')}）",
            "#knowledge/mechanisms",
            "全国电力市场交易简况 现货交易电量 省内现货 省间现货 北京电力交易中心 广州电力交易中心 内蒙古电力交易中心 售电公司 7151亿 804亿",
            f"2026年1—10月全国累计完成市场交易电量 {ns.get('totalMarketYiKwh')} 亿千瓦时(同比+{ns.get('totalMarketYoYPct')}%)，其中中长期 {ns.get('midLongTermYiKwh')} 亿度、"
            f"电力现货交易累计 {ns.get('spotTotalYiKwh')} 亿度(省内现货 {ns.get('intraProvSpotYiKwh')} 亿度 + 省间及南方区域现货 {ns.get('interProvAndRegionalSpotYiKwh')} 亿度，占市场总电量11.01%)、"
            f"绿电交易 {ns.get('greenPowerYtdYiKwh')} 亿度、电网代理购电 {ns.get('gridAgencyPurchaseYtdYiKwh')} 亿度；10月单月市场交易 {ns.get('octSingleMonthMarketYiKwh')} 亿度、现货交易 {ns.get('octSingleMonthSpotYiKwh')} 亿度。"
            f"分经营区：{ns.get('byGridZone')}",
        )
    for ex in spot_led.get("exchanges") or []:
        ex_id = ex["id"]
        add(
            f"spot_ledger:{ex_id}",
            "M13_knowledge_terms_mechs_tables",
            "各省电力交易中心现货运行简报台账",
            f"{ex.get('region')} · 现货运行状态与2026月度/周度出清实测台账",
            "#knowledge/cases",
            f"{ex_id} {ex.get('region','')} 电力交易中心 现货运行简报 出清均价 5分钟出清 负电价 报量报价 批零 虚拟电厂 独立储能",
            f"运行状态：{ex.get('status')}；出清颗粒度：{ex.get('granularity')}；用户侧与新型主体机制：{ex.get('userSideMode')}。"
            f"2026最新运行与出清实测：{ex.get('latest2026Metrics')} 披露渠道：{ex.get('briefChannel')}",
        )

    kg_data = _load_json("data/knowledge-graph.json") or {}
    if kg_data.get("stats"):
        st_kg = kg_data["stats"]
        top_nodes = sorted((kg_data.get("nodes") or []), key=lambda x: x.get("degree", 0), reverse=True)[:25]
        tn_txt = "、".join(f"{n.get('label')}({n.get('category')},度={n.get('degree')},路由={n.get('route')})" for n in top_nodes)
        add(
            "kg:overview",
            "M13_knowledge_terms_mechs_tables",
            "能源电力知识图谱",
            f"确定性知识图谱（{st_kg.get('totalNodes')}个实体节点 · {st_kg.get('totalEdges')}条因果与实证边）",
            "#graph",
            "知识图谱 实体 关联 节点 拓扑 因果链 611 816",
            f"图谱规模：{st_kg.get('totalNodes')}个规范实体节点、{st_kg.get('totalEdges')}条确定性关联边（关系族：{json.dumps(st_kg.get('edgesByFamily',{}), ensure_ascii=False)}）。核心高连接度枢纽节点：{tn_txt}",
        )

    # ------------------------------------------------------------------
    # M14. 6 Empirical `knowledge-*.js` Modules (10 Topics, 5 Provincial Handbooks, Measurements & 250 Cases)
    # ------------------------------------------------------------------
    kjs = _extract_knowledge_js()
    kc = kjs.get("content") or {}
    for tp in kc.get("topics") or []:
        steps_txt = " -> ".join(f"{s[0]}({_clean(s[1], 75)})" for s in (tp.get("steps") or []) if isinstance(s, list) and len(s) >= 2)
        add(
            f"kcontent:topic:{tp.get('id')}",
            "M14_empirical_cases_handbook",
            "知识专栏·十大分析方法论",
            f"供需与市场分析框架：{tp.get('title')}——{tp.get('question','')}",
            "#knowledge",
            f"{tp.get('id','')} {tp.get('title','')} 分析方法 净负荷 爬坡 现货 知识专栏",
            f"核心问题：{tp.get('question','')} 分析步骤：{steps_txt}。核查要点：{_clean(json.dumps(tp.get('check') or [], ensure_ascii=False), 200)}",
        )

    kh = kjs.get("handbook") or {}
    for idx_a, area in enumerate(kh.get("areas") or []):
        rows_txt = "；".join(f"[{r[0]}·{r[1]}]{r[2]}" for r in (area.get("rows") or [])[:8] if isinstance(r, list) and len(r) >= 3)
        add(
            f"khandbook:area:{idx_a+1}",
            "M14_empirical_cases_handbook",
            "重点省区现货与源荷实证手册",
            f"省域实证手册：{area.get('title')}",
            "#knowledge",
            f"{area.get('title','')} 现货电价 阻塞 气电 西电东送 实证手册",
            f"导读：{area.get('intro','')} 关键实测台账：{rows_txt}",
        )

    kmeas = kjs.get("measurements") or []
    if kmeas:
        # Group 153 empirical spot-market & grid measurements into batches of 8
        for m_idx in range(0, len(kmeas), 8):
            sub_m = kmeas[m_idx : m_idx + 8]
            m_lines = []
            for row in sub_m:
                if isinstance(row, list) and len(row) >= 7:
                    vals = row[6]
                    val_str = _clean(json.dumps(vals, ensure_ascii=False), 140) if isinstance(vals, (dict, list)) else str(vals)
                    m_lines.append(f"[{row[2]}]{row[3]}({row[4]}): {val_str}")
            add(
                f"kmeas:batch:{m_idx//8 + 1}",
                "M14_empirical_cases_handbook",
                "25观察区现货电价与运行实测表",
                f"全国25个现货观察区分位数与运行实测数据（第{m_idx//8 + 1}组）",
                "#knowledge",
                "现货均价 分位数 P25 P75 负电价 地板价 天花板 25省现货 蒙西 山西 山东 广东 浙江 甘肃",
                "；".join(m_lines),
            )

    # Join 250 empirical cases (`LabKnowledgeSources.items` + `LabKnowledgeFindings`)
    ksources = (kjs.get("sources") or {}).get("items") or []
    kfindings = kjs.get("findings") or {}
    # Map mid-idx from URL (`mid=2247497914&idx=1` -> `2247497914-1`)
    url_to_meta: dict[str, dict[str, Any]] = {}
    for it in ksources:
        u = it.get("url", "")
        m_mid = re.search(r"mid=(\d+)", u)
        m_idx = re.search(r"idx=(\d+)", u)
        if m_mid and m_idx:
            cid = f"{m_mid.group(1)}-{m_idx.group(1)}"
            url_to_meta[cid] = it

    # Batch 250 cases in pairs of 2 -> 125 dense chunks, every case ID & exact `#knowledge/case-<id>` preserved!
    all_case_ids = list(kfindings.keys())
    for c_idx in range(0, len(all_case_ids), 2):
        pair_ids = all_case_ids[c_idx : c_idx + 2]
        primary_id = pair_ids[0]
        titles = []
        kws = []
        bodies = []
        for cid in pair_ids:
            f_arr = kfindings.get(cid) or []
            headline = f_arr[1] if len(f_arr) > 1 else ""
            bullets = " ".join(str(x) for x in (f_arr[2] if len(f_arr) > 2 and isinstance(f_arr[2], list) else []))
            meta = url_to_meta.get(cid) or {}
            dt_c = meta.get("date", "")
            regs = ",".join(meta.get("regions") or [])
            tags = " ".join(meta.get("tags") or [])
            titles.append(meta.get("title") or headline or cid)
            kws.append(f"{cid} {regs} {tags} {headline}")
            bodies.append(f"【案例 {cid} ({dt_c}·{regs})《{meta.get('title') or headline}》路由:#knowledge/case-{cid}】核心发现({headline})：{bullets}")
        add(
            f"kcase:{primary_id}",
            "M14_empirical_cases_handbook",
            "电力市场与调度实证案例库(250篇)",
            " / ".join(titles),
            f"#knowledge/case-{primary_id}",
            "实证案例 现货复盘 电价 阻塞 " + " ".join(kws),
            " ".join(bodies),
        )

    # ------------------------------------------------------------------
    # M15. Verified Parameters (36), Academic Literature (58), Intl Reports (10) & Statistical Glossary (12)
    # ------------------------------------------------------------------
    vp_data = _load_json("data/literature/verified-parameters.json") or {}
    for ep in vp_data.get("entries") or []:
        pid = ep["paramId"]
        add(
            f"param:{pid}",
            "M15_literature_params",
            "权威核验技术经济参数库",
            f"参数 {ep.get('name')}（{pid} · {ep.get('region')}）",
            "#tools/params",
            f"{pid} {ep.get('entityId','')} {ep.get('name','')} {ep.get('category','')} {ep.get('region','')} 技术经济参数 LCOE 利用小时 弹性 投资成本 PUE",
            f"推荐基准值：{ep.get('recommendedBase')} {ep.get('unit','')}（合理区间：{ep.get('valueRange')} {ep.get('unit','')}，适用情景：{ep.get('scenarioCondition')}）。"
            f"权威出处：{ep.get('sourceOrgOrJournal')}《{ep.get('sourceTitle')}》({ep.get('year')})。原文引证：{_clean(ep.get('evidenceQuote'), 200)}",
        )

    ir_data = _load_json("data/literature/intl-reports.json") or {}
    for rp in ir_data.get("reports") or []:
        rid = rp["reportId"]
        raw_kf = rp.get("keyFindings") or []
        kf = _clean(raw_kf, 420) if isinstance(raw_kf, str) else "；".join(_clean(x, 140) for x in raw_kf[:5])
        add(
            f"intl_rep:{rid}",
            "M15_literature_params",
            "国际权威机构旗舰报告精读",
            f"{rp.get('org')}（{rp.get('orgZh','')}）《{rp.get('title')}》（{rp.get('year')}）",
            "#literature",
            f"{rid} {rp.get('org','')} {rp.get('orgZh','')} {rp.get('title','')} {rp.get('region','')} {rp.get('domain','')} 国际报告 文献",
            f"更新周期：{rp.get('updateCycle')}，覆盖区域：{rp.get('region')}。核心定量结论：{kf}",
        )
    if ir_data.get("openDatasetsZenodo"):
        zn = "；".join(f"《{d.get('title')}》({d.get('published')},{d.get('license')})" for d in ir_data["openDatasetsZenodo"])
        add(
            "intl_rep:zenodo_8",
            "M15_literature_params",
            "开源电力科研数据集",
            "Zenodo 8项国际开源电力系统与逐时负荷科研数据集清单",
            "#literature",
            "Zenodo 开源数据集 逐时负荷 欧洲电网 科研数据",
            zn,
        )

    sg_data = _load_json("data/literature/statistical-glossary.json") or {}
    for ge in sg_data.get("entries") or []:
        gid = ge["id"]
        add(
            f"glossary:{gid}",
            "M15_literature_params",
            "宏观与电力统计口径对照表",
            f"统计口径辨析：{ge.get('term')}",
            "#ontology",
            f"{gid} {ge.get('term','')} {ge.get('category','')} 统计口径 差异 规上 全社会",
            f"定义：{ge.get('definition','')} 典型口径差：{ge.get('typicalGap','')} 使用准则：{ge.get('usageRule','')}",
        )

    lit_data = _load_json("data/literature/catalog.json") or {}
    papers = lit_data.get("papers") or []
    for p_idx in range(0, len(papers), 3):
        sub_p = papers[p_idx : p_idx + 3]
        p_kws = " ".join(f"{p.get('title','')} {p.get('journal','')} {' '.join(p.get('topics') or [])}" for p in sub_p)
        p_body = " | ".join(
            f"《{p.get('title')}》({p.get('journal')},{p.get('year')},方法:{','.join(p.get('methods') or [])})：{_clean(p.get('candidateHint') or p.get('abstract',''), 160)}"
            for p in sub_p
        )
        add(
            f"paper:batch:{p_idx//3 + 1}",
            "M15_literature_params",
            "学术文献题录与定量方法库",
            f"能源电力核心期刊文献精要（第{p_idx//3 + 1}组：{sub_p[0].get('title','')[:22]}等）",
            "#literature",
            f"学术文献 论文 期刊 LMDI 负荷预测 弹性 {p_kws}",
            p_body,
        )

    # ------------------------------------------------------------------
    # M16. 16-Sector Input-Output Power Linkage & 10-Province LMDI Benchmarks
    # ------------------------------------------------------------------
    io_data = _load_json("data/ingest/china-io-power-linkage-2020.json") or {}
    if io_data.get("sectors"):
        secs_all = io_data["sectors"]
        for s_i in range(0, len(secs_all), 8):
            sub_sec = secs_all[s_i : s_i + 8]
            sec_names = " ".join(s.get("name", "") for s in sub_sec)
            sec_lines = [
                f"{s.get('name')}({s.get('gbCode')}): 直接耗电{_fmt_num(s.get('directKwhPerWanYuan'))}千瓦时/万元, 完全拉动{_fmt_num(s.get('totalKwhPerWanYuan'))}千瓦时/万元(短期边际比{_fmt_num(s.get('shortRunMarginalRatio'))}; 驱动:{s.get('upstreamDrivers','')})"
                for s in sub_sec
            ]
            add(
                f"io:china_16sectors:{s_i//8 + 1}",
                "M16_io_lmdi",
                "投入产出耗电系数矩阵",
                f"中国国民经济16归并部门投入产出电力直接与完全消耗拉动系数表（第{s_i//8 + 1}部分）",
                "#tools/lmdi-econ",
                f"投入产出表 直接消耗系数 完全消耗系数 万元产值耗电 出口拉动 投资拉动 16部门 LMDI {sec_names}",
                f"口径：{io_data.get('statisticalBasis','')}。部门系数明细：{'；'.join(sec_lines)}",
            )

    lmdi_data = _load_json("data/ingest/provincial-sector-benchmarks.json") or {}
    for reg in lmdi_data.get("regions") or []:
        rcode = reg.get("regionCode", "")
        add(
            f"lmdi:{rcode}",
            "M16_io_lmdi",
            "10省区LMDI产业结构与单耗分解",
            f"{reg.get('name')}（{reg.get('group','')}）2020—2025三次产业不变价增加值与用电LMDI分解台账",
            "#tools/lmdi-econ",
            f"LMDI 结构效应 单耗效应 强度效应 电量分解 {reg.get('name','')} {rcode} 不变价GDP 电耗",
            f"2020—2025分年三次产业与居民用电及不变价增加值序列：{_clean(json.dumps(reg.get('years'), ensure_ascii=False), 620)}。"
            f"2025重点工业实物产量增速：{_clean(json.dumps(reg.get('physicalOutputs2025YoY'), ensure_ascii=False), 180)}",
        )

    # ------------------------------------------------------------------
    # M17. 14 Cities & Hydro Basins Weather (HDD/CDD + 35-Year ERA5 Extremes)
    # ------------------------------------------------------------------
    wl_data = _load_json("data/weather/latest.json") or {}
    era_data = _load_json("data/weather/era5-extremes-1991-2026.json") or {}
    era_map = {s["id"]: s for s in (era_data.get("stations") or [])}
    for st in wl_data.get("stations") or []:
        sid = st["id"]
        es = era_map.get(sid) or {}
        f14 = st.get("forecast14dSummary") or {}
        ps = es.get("potSummerDailyTmean") or {}
        pw = es.get("potWinterDailyHdd18") or {}
        top_hot = sorted((ps.get("exceedances") or []), key=lambda x: x.get("val", 0), reverse=True)[:3]
        top_cold = sorted((pw.get("exceedances") or []), key=lambda x: x.get("val", 0), reverse=True)[:3]
        hot_str = ",".join(f"{x.get('d')}日均{x.get('val')}℃(持续{x.get('clusterDays')}天)" for x in top_hot)
        cold_str = ",".join(f"{x.get('d')}日HDD{x.get('val')}(持续{x.get('clusterDays')}天)" for x in top_cold)
        norms = es.get("normals1991_2020") or {}
        n07 = (norms.get("07") or {}).get("tMeanNormal")
        n01 = (norms.get("01") or {}).get("tMeanNormal")
        add(
            f"weather:{sid}",
            "M17_weather_hydro",
            "14代表站与流域气象水文极值库",
            f"{st.get('name')}（{st.get('province','')} · {st.get('role','')}）实时气象、14日度日预报与35年ERA5重现期极值",
            "#supply/weather",
            f"{sid} {st.get('name','')} {st.get('province','')} {st.get('group','')} 气象 气温 HDD CDD 制冷度日 采暖度日 极端高温 寒潮 流域来水 降水 #tools/weather-norm",
            f"定位：{st.get('role')}。最新实况({st.get('latestObsDate')})日均温 {_fmt_num(st.get('latestObsTemp'))}℃；"
            f"未来14天预报：最高{_fmt_num(f14.get('maxTemp'))}℃/最低{_fmt_num(f14.get('minTemp'))}℃，累计CDD26={_fmt_num(f14.get('sumCdd26'))}、HDD18={_fmt_num(f14.get('sumHdd18'))}、降水{_fmt_num(f14.get('sumPrecipMm'))}mm（{f14.get('alertTag','')}）。"
            f"1991—2020气候态常年值：1月均温{_fmt_num(n01)}℃、7月均温{_fmt_num(n07)}℃。"
            f"1991—2026年35年POT极值：夏季阈值{_fmt_num(ps.get('thresholdC'))}℃(共{ps.get('clusterCount')}次热浪，历史极值:{hot_str})；"
            f"冬季日HDD18阈值{_fmt_num(pw.get('thresholdDegDay'))}(共{pw.get('clusterCount')}次寒潮，历史极值:{cold_str})。",
        )

    # ------------------------------------------------------------------
    # M18. 18 Grid 8760h Load Curves, 9 AIDC Load Curves & 10 HVAC Load Curves
    # ------------------------------------------------------------------
    add("load_projects:increment","M18_load_curves","产业项目与用电增量核算",
        "五省区新增项目的达产进度、退出与重复计入检查","#load/projects",
        "产业项目 电解铝 工业硅 算力中心 数据中心 新能源汽车 充换电 投产 基数 趋势 增量 置换",
        "投产月、达产月数与稳定利用水平决定各期电量。已投项目同时从上年同月与近期趋势的两组电量中剔除，"
        "再加入当期项目预测。公开项目与教学算例分别计算。")
    add("load_cities:forecast","M18_load_curves","多城市气温加权与用电预测择优",
        "南方五省区多城市气温指标及逐月选择模型","#load/cities",
        "南方五省区 城市 省会 人口加权 制冷 采暖 用电预测 误差 影响 择优",
        "按人口和等权两种方法汇总城市度日数，逐省核对用电量预测误差。"
        "检验择优规则及省际误差抵消，可调整城市权重。")
    add("load_climate:effect","M18_load_curves","气温敏感性与用电增量分解",
        "气象电量、工业变化、春节分月与不同气温情景","#load/climate",
        "全国 南方五省区 用电增量 气象电量 制冷 采暖 春节错期 工业增加值 厄尔尼诺 预测 回测",
        "逐月核对气温同比变化、基础趋势、工业增速偏离和累计口径差额。"
        "对照十年均值、历史年份和高温寒冷情景。按月检验区分事前预测与当月资料回放。")
    add("load_sector:error","M18_load_curves","分行业用电预测与偏差分解",
        "分项独立预测、按总量校准与五省区经济变量检验","#load/sector",
        "广西 造纸 化工 有色 黑色 冶炼 海南 工业 全国 用电 偏差 充换电 互联网数据服务 数据中心",
        "以同一批月份比较直接预测总量和分项预测加总，逐项核对抵消的偏差。"
        "广西第二产业含七个单列行业与其余项，海南分工业和工业以外用电。互联网数据服务与算力中心分开列示。")
    add("load_national:cn","M18_load_curves","全国全社会用电量预测",
        "全国年度及月度用电预测、用电结构和跨年检验","#load/national",
        "全国 中国 国家能源局 全社会用电量 春节 预测 居民 三次产业 2026 2027 年末 目标增速",
        "截至2026年10月的全国月表。国家能源局公布1—10月累计89442亿千瓦时，同比增长3.7%。"
        "取近期用电走势，按前期天气差异和十城常年气温修正，比较各年10月以后用电及次年预测。1—2月合并，12月以全年减前11个月复算。")
    add("load_industry:south","M18_load_curves","五省区产业用电与预测检验",
        "规上工业增加值、重点产品产量及分产业用电贡献","#load/industry",
        "广东 集成电路 广西 云南 十种有色金属 贵州 磷矿石 海南 原油加工量 工业增加值 居民 分产业 分项 增量贡献 预测检验",
        "用此前已观测的六个可比月份构造经济变量，逐月拟合趋势及常年气温预测的误差，比较五省区28个共同月份。"
        "分省产量代表特定产品，不能按产量直接推算全省用电。广西分项采用自治区统计局月表，累计、占比及增速单独展示。")
    add("load_monthly:south", "M18_load_curves", "南方五省区月度用电与预测",
        "同月回测、1—2月合计和累计差异", "#load/monthly",
        "广东 广西 云南 贵州 海南 用电量 累计 春节错期 预测 回测 WAPE 线损",
        "五省区单月用电量更新至2026年10月，2024年以来有28个可比单月。1—2月只计合计。"
        "按上年同月、近六期趋势和历年同期气温分别试算，实况天气仅作事后回放。"
        "单月取直接发布值，年内进度取累计。五省区加总未另计西电东送线损。")
    add("load_match:balance", "M18_load_curves", "新能源消纳与源荷时序匹配",
        "风光余电、需求响应、储能连续多日晚峰支撑与回充", "#load/match",
        "源荷时序匹配 互济 输送损耗 同时 错时 直接匹配率 风光消纳 储能时长 荷电状态 连续晚峰 回充",
        "省区样本采用 CEpower 模型曲线。先核对本地直供，再比较先储后送与先送后储。互济受送端剩余风光、增量输送上限和受端空间限制。"
        "储能按功率乘时长确定容量。期末电量向下一小时结转。没有回充时不能把一个晚峰的能力重复用于次日。"
        "一单位光伏与一单位用电同时出现、没有其他刚性供电时，逐时直接匹配率为100%。完全错开且无储能时为0%。年度凭证不能证明逐时匹配。")
    study = _load_json("data/forecast/load-study.json") or {}
    if study:
        trial=study["test"]
        n=len(trial["dates"])
        add("load_study:compare", "M18_load_curves", "国内外典型日负荷对比",
            "南方五省区模型与境外运营商负荷对比", "#load/compare",
            "日内峰谷 午间低谷 晚峰 时区 夏令时 三小时爬坡 车网互动 充电移峰",
            "按本地钟点、月份和日型汇总完整日，比较全天峰值、午间最低点及晚峰。"
            "南方五省区为 CEpower 情景曲线。境外运营商数据与国内模型仅比较形状。"
            "试算固定充电电量，比较午间均摊、零点集中与凌晨分散三种安排。")
        add("load_study:holdout", "M18_load_curves", "逐时负荷预测检验",
            "加州与德国逐时负荷的样本外检验", "#load/compare",
            "逐时回测 上周同小时 近四周 同类日 中位数 WAPE 峰时误差 预测基准",
            f"从 {trial['start']} 至 {trial['end']} 选取两地共同有效的 {n} 天，分别比较上周同小时和前四周同一星期几的中位数。"
            "剔除目标日及历史窗口不满足完整 24 小时的样本。检验结果不代表广东实测精度。")
    man_data = _load_json("assets/public-data/manifest.json") or {}
    for sr in man_data.get("series") or []:
        sid = sr["id"]
        add(
            f"load_grid:{sid}",
            "M18_load_curves",
            "国际区域电网逐时负荷曲线库(18个)",
            f"{sr.get('name')}（{sr.get('operator')} · {sr.get('territory')}）逐时统调负荷实测序列",
            "#load",
            f"{sid} {sr.get('operator','')} {sr.get('region','')} {sr.get('territory','')} {' '.join(sr.get('keywords') or [])} 电网负荷曲线 8760 峰值负荷 谷值",
            f"调度机构：{sr.get('operator')}，粒度：{sr.get('step')}，口径：{sr.get('basis')}，时间跨度：{sr.get('startDate')}至{sr.get('latestDate')}。"
            f"历史最高负荷：{_fmt_num(sr.get('peakMW'))} {sr.get('unit','MW')}（出现于 {sr.get('peakLocal') or sr.get('peakDate')}），"
            f"最低负荷：{_fmt_num(sr.get('minMW'))} {sr.get('unit','MW')}，平均负荷：{_fmt_num(sr.get('avgMW'))} {sr.get('unit','MW')}。",
        )

    dc_load = _load_json("assets/public-data/datacenter-load.json") or {}
    if dc_load:
        prof_txt = "；".join(
            f"{p.get('name')}({p.get('region')},{p.get('location')},IT规模{_fmt_num(p.get('nominalItMW'))}MW): {_clean(p.get('basis'), 100)}"
            for p in (dc_load.get("profiles") or [])
        )
        ire_q = (dc_load.get("irelandCSO") or {}).get("quarters") or []
        ire_txt = f"爱尔兰CSO官方数据中心季度用电实测（最新至{ire_q[-1] if ire_q else ''}）"
        mkt_txt = _clean(json.dumps((dc_load.get("regionalBuildout") or {}).get("markets") or [], ensure_ascii=False), 320)
        add(
            "load_dc:profiles_9",
            "M18_load_curves",
            "算力中心日内负荷曲线与爱尔兰CSO实测",
            "9类典型智算/超算/云数据中心逐时负荷曲线、爱尔兰CSO实测与亚太算力集群在建规模",
            "#load/dc",
            "算力负荷曲线 数据中心负荷 训练集群 推理集群 液冷 PUE 爱尔兰数据中心 21% 亚太算力 基荷率",
            f"9条典型算力负荷廓线：{prof_txt}。{ire_txt}。区域算力在建容量：{mkt_txt}",
        )

    hvac_load = _load_json("assets/public-data/hvac-load.json") or {}
    if hvac_load:
        gs_txt = "；".join(
            f"{g.get('name')}({g.get('weatherAnchor')}): 舒适基荷{_fmt_num(g.get('mildBaseMW'))}MW, 夏季降温斜率+{_fmt_num(g.get('coolSlopeMWPerC'))}MW/℃(+{_fmt_num(g.get('coolPctPerC'))}%/℃), 冬季采暖斜率+{_fmt_num(g.get('heatSlopeMWPerDropC'))}MW/℃(+{_fmt_num(g.get('heatPctPerDropC'))}%/℃)"
            for g in (hvac_load.get("gridSensitivity") or [])
        )
        cb_txt = "；".join(
            f"{b.get('grid')}: 夏峰空调占比{b.get('sharePct')}({b.get('sensitivity')}, 峰值窗口:{b.get('peakWindow')})"
            for b in (hvac_load.get("chinaBenchmarks") or [])
        )
        hp_txt = "、".join(f"{p.get('name')}({p.get('location')})" for p in (hvac_load.get("profiles") or []))
        add(
            "load_hvac:curves_sensitivity",
            "M18_load_curves",
            "空调采暖负荷曲线与电网温敏回归",
            "10条建筑制冷/电采暖典型日负荷曲线、4大电网V型温度敏感度回归与中国省级电网空调峰值占比基准",
            "#load/hvac",
            "空调负荷 降温负荷 采暖负荷 温度敏感度 1度电弹性 热泵 商业楼宇 居民空调 V型曲线 ERCOT PJM TEPCO",
            f"电网实测温敏斜率：{gs_txt}。中国电网夏峰降温负荷基准：{cb_txt}。10条建筑HVAC典型曲线：{hp_txt}。",
        )

    # ------------------------------------------------------------------
    # M19. Quantitative Forecast & Attribution Workbenches (AIDC 4-Region + Dual-Scale 11-Region)
    # ------------------------------------------------------------------
    aidc_fc = _load_json("data/forecast/aidc-4region-2028-2040.json") or {}
    if aidc_fc.get("methodologySummary"):
        ms = aidc_fc["methodologySummary"]
        add(
            "forecast:aidc_methodology",
            "M19_forecast_workbenches",
            "中美日欧算力用电预测工作台·物理模型",
            "中、美、日、欧2028—2040年算力用电自下而上物理参数与三情景预测方法论",
            "#tools/aidc-forecast",
            "算力预测模型 物理公式 IT负荷 PUE 利用率 表后自供 2028 2030 2035 2040 中美日欧",
            f"核心物理公式：{ms.get('physicalFormula')}。实测参数锚点：{ms.get('meteredParameterAnchors')}。边界守则：{ms.get('boundaryGuardrail')}",
        )
    for ec in aidc_fc.get("economies") or []:
        eid = ec["id"]
        b25 = ec.get("base2025Physical") or {}
        sc_map = ec.get("scenarios") or {}
        sc_lines = []
        for sk, sv in sc_map.items():
            twh = sv.get("targetTotalTWh") or {}
            pue = sv.get("fleetPue") or {}
            sc_lines.append(
                f"{sv.get('label', sk)}: 2028={_fmt_num(twh.get('2028'))}TWh(PUE {_fmt_num(pue.get('2028'))}), "
                f"2030={_fmt_num(twh.get('2030'))}TWh(PUE {_fmt_num(pue.get('2030'))}), "
                f"2035={_fmt_num(twh.get('2035'))}TWh(PUE {_fmt_num(pue.get('2035'))}), "
                f"2040={_fmt_num(twh.get('2040'))}TWh(PUE {_fmt_num(pue.get('2040'))})"
            )
        add(
            f"forecast:aidc:{eid}",
            "M19_forecast_workbenches",
            "中美日欧算力用电预测工作台",
            f"{ec.get('name')}（{eid}）2025—2040年数据中心与智算用电量三情景预测及口径清洗",
            "#tools/aidc-forecast",
            f"算力预测 数据中心用电 AIDC {eid} {ec.get('name','')} {ec.get('nameEn','')} 2028 2030 2035 2040 PUE",
            f"口径清洗：{ec.get('scopeBoundaryCleaning','')}（{ec.get('fiscalOffsetNote','')}）。"
            f"2025物理基期：传统IT {_fmt_num(b25.get('convItGW'))}GW + AI训练 {_fmt_num(b25.get('aiTrainItGW'))}GW + AI推理 {_fmt_num(b25.get('aiInferItGW'))}GW，存量综合PUE={_fmt_num(b25.get('fleetPue'))}。"
            f"三情景预测：{'；'.join(sc_lines)}",
        )
    if aidc_fc.get("institutionBenchmarks"):
        by_reg_bm: dict[str, list[dict[str, Any]]] = {}
        for b in aidc_fc["institutionBenchmarks"]:
            by_reg_bm.setdefault(b.get("regionId", "ALL"), []).append(b)
        for r_id, blist in by_reg_bm.items():
            inst_names = " ".join(b.get("institution", "") for b in blist)
            bm_lines = [
                f"{b.get('institution')}《{b.get('reportTitle','')}》({b.get('publishDate')}): 预测={json.dumps(b.get('horizonsTWh'), ensure_ascii=False)} TWh；口径={b.get('caliber','')}；分歧原因={_clean(b.get('divergenceReason',''), 90)}"
                for b in blist
            ]
            add(
                f"forecast:aidc:benchmarks:{r_id}",
                "M19_forecast_workbenches",
                "算力用电预测·19家权威机构对标库",
                f"{r_id}算力用电权威机构预测对标（{len(blist)}家机构）",
                "#tools/aidc-forecast",
                f"19家机构 算力预测对标 {r_id} {inst_names} IEA EIA EPRI LBNL 高盛 电规总院 中电联 CRIEPI ICIS",
                " | ".join(bm_lines),
            )

    ds_fc = _load_json("data/forecast/dual-scale-forecast-benchmarks.json") or {}
    for rs in ds_fc.get("regionsShortTerm") or []:
        rid = rs["id"]
        fp = rs.get("fittedParams") or {}
        bt = rs.get("backtestSummary") or {}
        pb = rs.get("peakBalance") or {}
        add(
            f"forecast:short:{rid}",
            "M19_forecast_workbenches",
            "短期12个月滚动与气象校准预测工作台",
            f"{rs.get('name')}短期月度滚动用电预测、度日/春节剥离参数与迎峰顶峰裕度台账",
            "#load/national" if rid=="cn" else "#tools/forecast",
            f"{rid} {rs.get('name','')} {rs.get('stationName','')} 短期预测 气象还原 春节效应 WAPE 回测 顶峰平衡 #tools/weather-norm",
            f"2025年电量 {_fmt_num(rs.get('annual2025YiKwh'))} 亿度。分月序列截至 {rs['latestObservedYm']}，截止当期的历史趋势增速 {_fmt_num(rs.get('defaultTrailingGrowthPct'))}%。"
            f"回归参数：夏季1℃弹性 {_fmt_num(fp.get('equivSummerPctPer1C'))}%/℃(CDD24系数{_fmt_num(fp.get('betaCdd24PctPerDegDay'))})，"
            f"冬季1℃弹性 {_fmt_num(fp.get('equivWinterPctPer1C'))}%/℃(HDD18系数{_fmt_num(fp.get('betaHdd18PctPerDegDay'))})，春节权重系数 {_fmt_num(fp.get('betaCnyPctPerWeight'))}。"
            f"{bt['monthsEvaluated']}个月历史回放（{bt.get('windowStart')}至{bt.get('windowEnd')}），按当月实际天气与春节校正的 WAPE={_fmt_num(bt.get('wapeWeatherCalPct'))}%(对比朴素同月 {_fmt_num(bt.get('wapeNaiveSameMonthPct'))}%)。"
            + ("分月资料滞后，补齐近期分月基数后才可开展当期预测。" if rs["latestObservedYm"]<"2025-12" else "历史回放未检验天气预报误差。")
            + (f" 迎峰顶峰参数：2025夏峰{_fmt_num(pb.get('summerPeakLoad2025WanKw'))}万千瓦，煤电{_fmt_num(pb.get('coalCapWanKw'))}/气电{_fmt_num(pb.get('gasCapWanKw'))}/水电{_fmt_num(pb.get('hydroCapWanKw'))}/核电{_fmt_num(pb.get('nuclearCapWanKw'))}/风光{_fmt_num((pb.get('windCapWanKw') or 0)+(pb.get('solarCapWanKw') or 0))}万千瓦，外来可靠支撑{_fmt_num(pb.get('westToEastSummerFirmWanKw'))}万千瓦。" if pb else ""),
        )

    for rm in ds_fc.get("regionsMidLong") or []:
        rid = rm["id"]
        b25 = rm.get("base2025") or {}
        ov = rm.get("officialPlanOverlay") or {}
        scs = rm.get("scenarios") or {}
        base_sc = scs.get("baseline") or {}
        add(
            f"forecast:midlong:{rid}",
            "M19_forecast_workbenches",
            "十五五至2035双口径中长期负荷预测工作台",
            f"{rm.get('name')}“十五五”至2035年全社会vs统调双口径负荷预测与新动能去重基期台账",
            "#tools/midlong-forecast",
            f"{rid} {rm.get('name','')} 十五五预测 2030预测 2035预测 全社会最大负荷 公网统调最高负荷 表后光伏 自备电厂 去重",
            f"{b25.get('sectorBasis','')}。2025基期：全社会用电 {_fmt_num(b25.get('totalDemandYiKwh'))} 亿度，全社会最大负荷 {_fmt_num(b25.get('wholeSocietyPeakLoad2025WanKw'))} 万千瓦，"
            f"公网统调最高负荷 {_fmt_num(b25.get('dispatchPeakLoad2025WanKw'))} 万千瓦，表后分布式光伏装机 {_fmt_num(b25.get('btmDpvCap2025WanKw'))} 万千瓦，"
            f"自备电厂装机 {_fmt_num(b25.get('captivePowerCap2025WanKw'))} 万千瓦；已内嵌需剥离基期存量：算力 {_fmt_num(b25.get('stock2025AidcYiKwh'))} 亿度、充换电 {_fmt_num(b25.get('stock2025EvTotalYiKwh'))} 亿度、绿氢 {_fmt_num(b25.get('stock2025GreenH2YiKwh'))} 亿度。"
            f"基准情景({base_sc.get('label','')})：传统内生CAGR 26-30年{_fmt_num(base_sc.get('tradEndogenousCagr26_30Pct'))}%/31-35年{_fmt_num(base_sc.get('tradEndogenousCagr31_35Pct'))}%，"
            f"2030算力{_fmt_num(base_sc.get('aidc2030YiKwh'))}/充换电{_fmt_num(base_sc.get('ev2030YiKwh'))}/电能替代增量{_fmt_num(base_sc.get('elecSubAdd2030YiKwh'))}亿度。"
            f"规划锚点对照：{ov.get('note','')}",
        )

    if ds_fc.get("emergingLoadDedupMatrix"):
        dd_txt = " | ".join(
            f"({d.get('categoryNo')}){d.get('driverName')}[2025全国存量:{d.get('baseYear2025NationalStock')}, 现行归属:{d.get('embeddedStatisticalSector')}]: 去重法则={d.get('dedupAlgorithmRule')}; 负荷折算={d.get('peakLoadConversionRule')}"
            for d in ds_fc["emergingLoadDedupMatrix"]
        )
        add(
            "forecast:dedup_matrix_4",
            "M19_forecast_workbenches",
            "新动能增量预测防重算矩阵",
            "算力中心、充换电、传统电能替代、绿氢电制醇氨四大新动能2025基期存量剥离与峰值折算铁律",
            "#tools/midlong-forecast",
            "防重算 重复计算 基期存量剥离 1700亿 1680亿 算力 充换电 电能替代 绿氢 统调负荷折算 #tools/load-balance",
            f"{dd_txt}。调节资源边界：{ds_fc.get('loadBalanceBoundaryStatement','')}",
        )


    add(
        "forecast:batch8:pe_24_methods_matrix",
        "M19_forecast_workbenches",
        "电力—经济与供需预测量化模型体系索引",
        "电力—经济归因、区域景气扩散、产业链传导、外部冲击识别与混频分层协调量化模型全景导航",
        "#tools",
        "电力看经济 增速差 偏离份额 合成景气指数 扩散指数 时差相关 DEA DID 合成控制 MIDAS 分层预测协调 #tools",
        "平台定量工具体系涵盖季节日历分解、分层随机抽样逆概率估计、增长拉动贡献、100基准合成景气与50%荣枯扩散指数、负荷曲线聚类、区位商与Shift-Share偏离份额分解、历史峰值突破核定、两侧拉动差额与权重错位分解、LMDI无残差分解、气温度日对称校正、双重差分DID与合成控制SCM、16部门投入产出完全拉动、三口径消费弹性与ARDL长期弹性、产业链时差相关与ECM修复、耦合协调度、度电产出与DEA-BCC前沿效率、MIDAS混频季度经济预估、稳健MAD与CUSUM变点及KLR噪信比、大项目S型爬坡与PUE门禁、WLS三层预测零残差协调及全社会/售电/统调跨口径转换。",
    )
    add(
        "forecast:batch8:pe_gap_elasticity",
        "M19_forecast_workbenches",
        "电力经济增速差异分解",
        "两侧拉动差额分解法：拆解全社会用电增速与不变价经济增速差额、权重错位效应与行业量电背离",
        "#tools/pe-gap-elasticity",
        "电力经济增速差异分解 两侧拉动差额 权重错位 量电背离 居民消费拉动 #tools/pe-gap-elasticity",
        "年度核对采用全社会用电量公布同比减去实际GDP增速。两年总量反算值不替代公布同比。分项分摊估算不用于实际行业归因。",
    )
    add(
        "forecast:batch8:pe_elasticity",
        "M19_forecast_workbenches",
        "电力消费弹性与耦合协调分析",
        "多口径电力消费弹性（表观弹性、气象还原弹性、分布滞后长期均衡弹性）与10省耦合协调度评价",
        "#tools/pe-elasticity",
        "电力消费弹性 气象还原弹性 长期均衡弹性 耦合度 综合协调度 低分母失真 #tools/pe-elasticity",
        "并列测算期间表观增速比弹性、剥离气候春节扰动后的内生弹性与计入排产惯性的分布滞后长期均衡弹性，内置低分母失真提示，并横比全国与重点省区电力经济步调耦合度与综合协调度。",
    )
    add(
        "forecast:batch8:pe_shift_index",
        "M19_forecast_workbenches",
        "区位商与偏离—份额分解",
        "区域电量专业化区位商与偏离—份额三分量无残差分解（南方五省区与全国双参照系）",
        "#tools/pe-shift-index",
        "区位商 偏离份额分解 产业结构偏离 地区同业竞争 区域对比 #tools/pe-shift-index",
        "支持南方五省区合计或全国总计双参照基准，核算各产业电量区位商，并将省区实际用电增量无残差拆解为参照区域基准增长分量、产业结构偏离分量与地区同业竞争分量。",
    )
    add(
        "forecast:batch8:pe_prosperity",
        "M19_forecast_workbenches",
        "用电合成景气指数与扩散指数",
        "100基准多维合成用电景气指数与50%荣枯分水岭等权/电量加权增长扩散指数",
        "#tools/pe-prosperity",
        "用电合成景气指数 增长扩散指数 荣枯线 等权扩散 加权扩散 增速中位数 #tools/pe-prosperity",
        "取各省共同的24个月和上年同月实绩，用前18个月校准合计用电增速、增速中位数与等权扩散指数。另列电量加权扩散指数。",
    )
    add(
        "forecast:batch8:pe_anomaly",
        "M19_forecast_workbenches",
        "用电异常波动与结构变点检测",
        "历史峰值突破核定、稳健中位数偏差异常检测、累积和控制图与预警噪信比评估",
        "#tools/pe-anomaly",
        "用电异常波动 结构变点检测 稳健中位数偏差 累积和控制图 噪信比 极值突破 #tools/pe-anomaly",
        "在剥离常态天气日历期望基准后，采用抗极端尖峰掩盖的稳健中位数绝对偏差识别单期突发波动，结合累积和控制图捕捉产能持续台阶转移，并以命中率与误报噪信比校准预警阈值。",
    )
    add(
        "forecast:batch8:pe_chain_did",
        "M19_forecast_workbenches",
        "产业链时差相关与误差修正模型",
        "智能算力、新能源汽车与传统重工业产业链上下游用电时差交叉相关谱与协整误差修正模型",
        "#tools/pe-chain-did",
        "产业链时差相关 交叉相关谱 误差修正模型 先行指标 算力产业链 新能源汽车产业链 #tools/pe-chain-did",
        "扫描产业链上中游用电变化相对下游经济产出的先行与滞后相关系数谱（如算力数据中心上架用电领先信息服务产出2至3个季度），估计长期均衡误差修正速度并支持本地双序列内存测算。",
    )
    add(
        "forecast:batch8:pe_dea",
        "M19_forecast_workbenches",
        "度电产出核算与数据包络分析",
        "重点制造业度电实物产量核算与跨省可变规模报酬数据包络前沿效率及节电潜力分析",
        "#tools/pe-dea",
        "度电产出 度电增加值 数据包络分析 前沿效率 理论节电空间 集成电路单耗 #tools/pe-dea",
        "核算电子半导体等细分环节度电实物产量与单位综合电耗，并采用投入导向可变规模报酬数据包络分析法定位各省效率前沿标杆组合与同产出理论节电空间。",
    )
    add(
        "forecast:batch8:pe_did",
        "M19_forecast_workbenches",
        "双重差分与合成控制效应评估",
        "外部冲击双重差分法、最优非负权重合成控制反事实评估与分层随机抽样逆概率估计",
        "#tools/pe-did",
        "双重差分 合成控制法 反事实净效应 外部冲击 低基数剥离 分层抽样逆概率加权 #tools/pe-did",
        "先核对回测月表的共同月份。仅在教学模式下加入假设冲击。未明确事件和检验平行趋势时不解释政策净效应。",
    )
    add(
        "forecast:batch8:pe_midas_reconcile",
        "M19_forecast_workbenches",
        "混频数据抽样回归（MIDAS）",
        "以季度GDP实绩和月度用电示例演示混频估计",
        "#tools/pe-midas-reconcile",
        "混频数据抽样回归 MIDAS 季度GDP实时预估 指数滞后权重 错位信息集 #tools/pe-midas-reconcile",
        "工业和高技术装备用电为示例输入。前6个有效季度训练，后5个季度逐季留出，比较混频模型与季度自回归。误差不代表实际预测能力。",
    )
    add(
        "forecast:batch8:pe_ramp",
        "M19_forecast_workbenches",
        "新建重大项目投产爬坡电量测算",
        "百兆瓦级工业项目与智算中心S型生长曲线18个月投产爬坡电量测算及报装口径防重复校验",
        "#tools/pe-ramp",
        "重大项目投产爬坡 生长曲线 智算中心上架 供电报装容量 电能利用效率防重算 #tools/pe-ramp",
        "以生长曲线刻画大型产线与智算集群从接电联调、分批爬坡至稳定达产的18个月净增电量三情景，严格区分服务器设备功率口径与供电报装总表有功容量口径以防重复相乘电能利用效率。",
    )
    add(
        "forecast:batch8:pe_reconcile",
        "M19_forecast_workbenches",
        "分层预测加权最小二乘协调",
        "区域总量—分省—分产业三层加权最小二乘预测协调与售电/全社会/统调发受电跨口径转换",
        "#tools/pe-reconcile",
        "分层预测协调 加权最小二乘 总分闭合 售电量 全社会用电量 统调发受电量 口径转换 #tools/pe-reconcile",
        "按各层预测误差方差加权最小二乘投影消除区域总量、五省预测与细分产业独立预测之间的加总矛盾，并显式加减自备电厂、表后分布式光伏与线损厂用电衔接三大统计口径。",
    )
    add(
        "forecast:batch7:econ_coupling",
        "M19_forecast_workbenches",
        "电力—经济双向耦合预测与景气反演工作台",
        "10省区“电力—经济”正向预测、保供上限反向产出拖累反馈与高频电量反演GDP回测模型",
        "#tools/econ-coupling",
        "电力经济双向耦合 电力看经济 景气反演 GDP预测 投入产出 保供约束 弹性系数 #tools/econ-coupling",
        "整合10省区2020-2025不变价分产业增加值、16部门列昂惕夫完全消耗系数与电力看经济月度主表：正向推演2026-2035分产业用电并评估供电/双控上限对GDP的反向约束；反向拉取气象春节还原后的常温内生电量增速，按电耗权重与GDP权重纠偏反演不变价GDP与二产增加值增速（附10省区样本外盲测MAE）。",
    )
    add(
        "forecast:batch7:leap_forecast",
        "M19_forecast_workbenches",
        "LEAP终端多部门能源需求与新电气化推演台",
        "基于SEI LEAP方法论的中国及重点区域2025—2040工业、建筑、交通、算力与绿氢终端能流与电气化率预测",
        "#tools/leap-forecast",
        "LEAP LEAP模型 终端能源预测 终端用能电气化率 电能替代 热泵 电炉钢 标煤 电热当量 等价值 #tools/leap-forecast",
        "以中电联2026报告（2025全国终端电气化率29.5%、大湾区41.1%、长三角34.6%、2030目标35%）与全球35国平衡表为基期，按工业、建筑、交通、数字算力与绿氢支路推演2025-2040终端分品种能耗(TFEC)、电气化率、终端直燃CO2减排及折算全社会用电量，支持一键同步四国算力预测台。",
    )
    add(
        "forecast:batch7:flex_demand",
        "M19_forecast_workbenches",
        "新型柔性负荷聚合与需求侧削峰填谷测算台",
        "充电、算力、商业空调与工业负荷的移峰、回补和风光消纳",
        "#tools/flex-demand",
        "柔性负荷 需求响应 虚拟电厂 移峰回补 有序充电 工业中断 算力错峰 余电消纳 #tools/flex-demand",
        "纯移峰在完整周期内移出电量等于回补电量。工业中断和回补附加用电另列。实际削峰按响应前后全天最大净负荷之差判断，不能按可调功率上限直接扣减。五省区可带入可调功率，在储能和跨区互济条件相同的前提下另算风光余电净减少量。",
    )
    add(
        "forecast:batch7:green_power_carbon",
        "M19_forecast_workbenches",
        "产业电碳算协同与绿电消纳核算台",
        "分省清洁电量、外购电假设与用电成本情景对照",
        "#tools/green-power-carbon",
        "电碳算 东数西算 东产西移 绿电直连 绿证 碳双控 电碳因子 24/7逐时绿电 #tools/green-power-carbon",
        "年度签约比例用于项目成本及排放情景，不能证明小时交付。逐时匹配请使用新能源消纳与源荷时序匹配页，另行核对同小时风光、负荷、储能和可用互济能力。",
    )
    add(
        "forecast:batch7:model_ensemble",
        "M19_forecast_workbenches",
        "多模型预测交叉对账与工具链总控台",
        "分地区对照已确认的年度电量和峰值口径",
        "#tools/model-ensemble",
        "多模型对比 交叉对账 集成预测 自上而下 自下而上 工具联动 LabToolBus #tools/model-ensemble",
        "只读取使用者明确确认的计算副本。地区、基数和年份需要相符，缺少数据不得补数，零权重不出结果。组合差异不是预测区间。",
    )

    # ------------------------------------------------------------------
    # M20. 35 Data Release Calendar Items & 84 Primary Official Data Portals
    # ------------------------------------------------------------------
    cal_data = _load_json("data/calendar/release-calendar.json") or {}
    cal_items = cal_data.get("items") or []
    for c_idx in range(0, len(cal_items), 5):
        sub_c = cal_items[c_idx : c_idx + 5]
        c_kws = " ".join(f"{x.get('title','')} {x.get('org','')}" for x in sub_c)
        c_body = " | ".join(
            f"{x.get('org')}《{x.get('title')}》({x.get('frequency')}, 窗口:{x.get('windowRule')}, 下次:{x.get('nextWindowStart')}~{x.get('nextWindowEnd')}, 状态:{x.get('windowStatusLabel')}, 最新已发:{x.get('latestConfirmedPeriod')}): {_clean(x.get('keyMetricsAndBasisTip'), 95)}"
            for x in sub_c
        )
        add(
            f"calendar:batch:{c_idx//5 + 1}",
            "M20_calendar_sources",
            "国内外数据发布日历",
            f"统计与旗舰报告发布时间表（第{c_idx//5 + 1}组：{sub_c[0].get('org','')}等）",
            "#data/calendar",
            f"发布日历 发数日历 什么时候公布 发布时间 统计局 能源局 中电联 IEA EIA {c_kws}",
            c_body,
        )

    src_dir = _load_json("data/sources/primary-sources-directory.json") or {}
    cat_names = {c["id"]: c["name"] for c in (src_dir.get("categories") or [])}
    sites_by_cat: dict[str, list[dict[str, Any]]] = {}
    for st in src_dir.get("sites") or []:
        sites_by_cat.setdefault(st.get("categoryId", "other"), []).append(st)
    for cat_id, slist in sites_by_cat.items():
        cname = cat_names.get(cat_id, cat_id)
        for s_idx in range(0, len(slist), 7):
            sub_s = slist[s_idx : s_idx + 7]
            s_kws = " ".join(f"{x.get('name','')} {x.get('region','')}" for x in sub_s)
            s_body = " | ".join(
                f"{x.get('name')}({x.get('region')},{x.get('frequency')},{x.get('url')}): 核心数据[{_clean(x.get('keyData'), 75)}]; 口径提示[{_clean(x.get('basisTip'), 70)}]"
                for x in sub_s
            )
            add(
                f"sources:{cat_id}:{s_idx//7 + 1}",
                "M20_calendar_sources",
                f"108个一手数据源导航·{cname}",
                f"{cname}权威数据源名录（第{s_idx//7 + 1}组）",
                "#data/sources-nav",
                f"一手数据源 数据网站 官网 哪里查 {cname} {s_kws}",
                s_body,
            )

    # 仅收入同版公布量、增速及复核提示，不把行业权重分摊作为归因。
    for row in _load_json("data/econ/annual-review.json")["rows"]:
        region, year, code = row["region"], row["year"], row["code"]
        growth = (f"用电量增长{row['publishedGrowth']}%，增速差{row['growthGap']:+g}个百分点。"
                  if row["growthGap"] is not None else "公布用电同比待核，暂不计算增速差。")
        add(f"annual:{code}:{year}", "M19_forecast_workbenches", "年度用电与经济核对",
            f"{year}年{region}全社会用电量与实际GDP增速差",
            f"#tools/pe-gap-elasticity/{code}/{year}", f"{region} 增速差 用电量 经济 {year} 公布同比",
            f"{year}年{region}全社会用电量{row['reported']}亿千瓦时，实际GDP增长{row['gdpGrowth']}%。"
            f"{growth}{row['decision']}。行业权重估算不用于实际归因。出处见{row['sourceName']}和{row['gdpSource']}。")
    add("forecast:monthly-constraints","M19_forecast_workbenches","迎峰电力电量平衡",
        "月度煤电可发上限与晚峰供电能力","#tools/security","迎峰 煤电 月度 可用率 日历小时 待替代 缺电",
        "按地区最近一个有效月份确定起点。按装机、月日历小时、可用率和燃料折合小时校核煤电可发上限。按月列示待替代电量，另算晚峰容量余缺，不能直接认定缺电。")
    # A canonical entry for every registered tool, including the ones whose
    # detailed descriptions are indexed under related subjects.
    for tool_id, rule in usage.items():
        add(f'tool:{tool_id}', 'M19_forecast_workbenches', '定量工具与适用范围',
            rule['name'], f'#tools/{tool_id}', f"{rule['name']} {tool_id} {rule['level']}",
            '打开工具可查输入条件、计算原理和适用范围。')

    add_research_entries(add, usage)
    # Compute module summary stats
    mod_counts: dict[str, int] = {}
    routes_set: set[str] = set()
    for ch in chunks:
        mod_counts[ch["m"]] = mod_counts.get(ch["m"], 0) + 1
        routes_set.add(ch["r"])

    domain_terms = [
        "政策效应","对照组","研究包","连续多日","限气","课题选法","研究工作台","方法库","数据更新","版本核对",
        "北京","天津","河北","山西","内蒙古","蒙西","蒙东","辽宁","吉林","黑龙江","上海","江苏","浙江","安徽","福建","江西","山东","河南","湖北","湖南","广东","广西","海南","重庆","四川","贵州","云南","西藏","陕西","甘肃","青海","宁夏","新疆",
        "全国","南方五省","南网","国网","长三角","珠三角","大湾区","京津冀","华东","华北","华中","西北","东北","西南",
        "中国","美国","欧盟","欧洲","日本","印度","东盟","德国","法国","英国","意大利","西班牙","韩国","澳大利亚","越南","印尼","马来西亚","泰国","新加坡","菲律宾","加拿大","墨西哥","巴西","俄罗斯","沙特","阿联酋","伊朗","卡塔尔","南非","土耳其","波兰","荷兰","瑞典","挪威","爱尔兰","得州",
        "算力","数据中心","智算","OpenAI","推理的水与电耗","单次提问","间接耗水","长尾均值","超算","液冷","训练","推理","绿氢","电制氢","电解槽","醇氨","充换电","新能源汽车","电动车","车网互动","锂电池","多晶硅","电解铝","粗钢","钢铁","水泥","化工","有色","高载能","高技术","装备制造","新三样",
        "全社会用电","统调负荷","最高负荷","最大负荷","尖峰负荷","峰谷差","净负荷","鸭子曲线","爬坡","利用小时","自备电厂","分布式光伏","表后光伏","虚拟电厂","需求响应","微电网","绿电直连","源网荷储","算电协同",
        "一次能源","终端电气化","电气化率","电能替代","热泵","煤电","火电","气电","水电","核电","风电","海上风电","光伏","太阳能","新型储能","抽水蓄能","构网型","自给率","跨省跨区","西电东送","北电南送","特高压","联络线","阻塞",
        "电力市场","现货市场","中长期","机制电价","差价结算","容量电价","辅助服务","调峰","调频","绿证","绿电","碳排放双控","碳双控","能耗双控","碳市场","碳强度","负电价","分时电价","输配电价","上网电价","工商业电价",
        "136号文","357号文","884号文","能源法","十四五","十五五","能源基本计划","迎峰度夏","迎峰度冬","保供","紧平衡","极端高温","热浪","寒潮","气温弹性","温度敏感度","制冷度日","采暖度日","空调负荷","降温负荷","采暖负荷","来水","枯水期","霍尔木兹","煤炭","动力煤","布伦特","原油","天然气",
        "LEAP","双向耦合","景气反演","电碳算","东数西算","多模型对账","柔性负荷","削峰填谷","投入产出","直接消耗","完全消耗","结构效应","单耗效应","去重","回测","春节效应","气象还原","知识图谱","机制卡","经验表","表1","表2","表8","多机构","预测对比","实证案例","核验参数","发数日历","发布日历","数据源","周报","月报","专报","专刊","统计局","能源局","发改委","中电联","电规总院"
    ]
    corpus = {
        "schemaVersion": 1,
        "domainTerms": domain_terms,
        "chipSets": {"hotspot": [["free", "重大用电项目", "南方五省区重大用电项目的投产、停运和复产进度如何核查？"], ["free", "❄️ 迎峰度冬保供", "迎峰度冬寒潮保供专题的核心指标与顶峰协同机制是什么？"], ["free", "📅 统计发数日历", "国家统计局和能源局每月发用电数据几号发布？"], ["free", "🖥️ 解读当前页", "请结合站内台账总结当前浏览页面的核心数据与结论"]], "policy": [["free", "📜 136号文机制", "发改价格136号文新能源入市与机制电价差价结算规则是什么？"], ["free", "🇨🇳 国内十五五规划", "国家和重点省区十五五能源电力规划的核心量化指标有哪些？"], ["free", "🌏 美欧日印规划对比", "美国、欧盟、日本第七次能源基本计划与印度的2030/2035目标有何差异？"], ["free", "🖥️ 解读当前页", "请提炼当前政策/规划页面的关键定量目标与供需影响"]], "data": [["free", "🌍 35国电气化率", "中美欧日印与东盟的一次能源结构及终端电气化率分别是多少？"], ["free", "📈 电力看经济新动能", "2026年1—10月电力看经济三次产业、充换电与算力用电增速如何？"], ["free", "⏱️ 国际电网与空调曲线", "ERCOT、PJM、TEPCO最高负荷及夏季1℃空调负荷敏感度是多少？"], ["free", "🖥️ 解读当前页", "请解读当前数据页面的核心表格指标与统计口径注意事项"]], "knowledge": [["free", "🌡️ 表1各省气温弹性", "经验表1中全国及粤苏浙川等重点电网夏冬1℃气温负荷弹性是多少？"], ["free", "⚡ 25省现货与负电价", "25个现货观察区电价分位数及蒙西、山东现货负电价案例有哪些发现？"], ["free", "🔬 36项核验技术参数", "核验参数库中煤电、光伏、储能、电解槽制氢电耗与PUE基准值是多少？"], ["free", "🖥️ 解读当前页", "请结合全站知识库解读当前页面的机制、参数或实证结论"]], "study": [["free", "⚡ 算力/V2G/绿氢专刊", "三篇白底A4深度专报对算力、V2G、绿氢2030—2040用电预测分别是多少？"], ["free", "🛡️ 11篇区域保供专报", "短期迎峰保供专报中华东、南方、华中、西北的紧平衡等级与核心矛盾如何？"], ["free", "🌐 49篇7×7国别趋势", "7×7趋势专报中中美欧与东盟在电力需求与商业模式演进上有何差异？"], ["free", "🖥️ 解读当前专报", "请提炼当前正在阅读的研究专报核心指标与结论"]], "tools": [["dualpeak", "📐 统调vs全社会去重", "十五五负荷预测为何区分全社会与统调最高负荷？新动能如何扣基期防重算？"], ["free", "🧮 16部门耗电系数", "16部门投入产出表中直接耗电系数与完全拉动系数最高的行业是哪些？"], ["free", "🏛️ 多机构预测对比", "中电联、电规总院、国网能源院、IEA对短期及2030/2035用电预测有何分歧？"], ["free", "🖥️ 解读当前工作台", "请概括当前工作台公开资料中的模型参数与方法边界"]]},
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "stats": {
            "totalChunks": len(chunks),
            "moduleFamilyCount": len(mod_counts),
            "distinctRoutes": len(routes_set),
            "moduleCounts": mod_counts,
        },
        "chunks": chunks,
    }

    PUB.mkdir(parents=True, exist_ok=True)
    raw_bytes = json.dumps(corpus, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode("utf-8")
    OUT_PATH.write_bytes(raw_bytes)
    gz_kb = len(gzip.compress(raw_bytes, compresslevel=6)) / 1024.0
    raw_kb = len(raw_bytes) / 1024.0
    print(
        f"rag-corpus.json={raw_kb:.1f} KB (gzip={gz_kb:.1f} KB) | "
        f"{len(chunks)} chunks across {len(mod_counts)} module families & {len(routes_set)} routes"
    )
    return corpus


if __name__ == "__main__":
    build_rag_corpus()
