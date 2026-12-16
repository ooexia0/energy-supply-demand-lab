#!/usr/bin/env python3
"""Detect dual arrival of NBS industrial statistics & NEA electricity statistics and compile
the structured Monthly Power-Economy Coupling Brief (《月度电力与经济耦合简报》).

Strictly adheres to `docs/writing-style.md` and `scripts/deepseek_engine.py` (`EXECUTIVE_BRIEFING_CHARTER`):
  - High-elevation institutional opening judgment in every analytical section.
  - Authentic Chinese power-industry terminology modeled on CEC / State Grid ERI / EPPEI / CSG ERI monographs.
  - Zero redundant sign phrasing ("同比增长 +", "同比下降 -"), zero naked English abbreviations ("pp", "CDD24=", "HDD18")
    or circled manual numbers ("① ②") in narrative prose.
  - Optional `--deepseek-polish` hook invoking `deepseek_engine.run_iterative_briefing_loop` when `DEEPSEEK_API_KEY`
    is configured during off-peak automated runs.

Outputs:
  - data/briefs/monthly-power-econ-briefs.json
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import re
from datetime import date, datetime, timedelta, timezone
from tempfile import NamedTemporaryFile
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
ENERGY_CSV = ROOT / "data" / "energy-statistics.csv"
ECON_JSON = ROOT / "data" / "econ" / "power-economy-monitor.json"
OUT_PATH = ROOT / "data" / "briefs" / "monthly-power-econ-briefs.json"
MONTH = re.compile(r"\d{4}-(?:0[1-9]|1[0-2])")
AUDIT_RULE = (
    "仅比对所列月报指标与本地用电监测表、国家统计局能源统计表的同口径数值。"
    "未逐项核对全文，未回查原发网页，不代表人工审定。"
)
DUAL_RULE = (
    "按国家统计局全国能源统计表与国家能源局分产业用电监测表共同收录的最新单月整编；"
    "分别核对当月、年内累计用电数据，核对范围以各期明细为准。"
)


def _load_nbs_months(path: Path | None = None) -> dict[str, dict]:
    with (path or ENERGY_CSV).open(encoding="utf-8-sig") as f:
        rows = list(csv.DictReader(f))
    by_month: dict[str, dict] = {}
    for r in rows:
        ym = (r.get("统计期") or "").strip()
        region = (r.get("地区") or "").strip()
        if not MONTH.fullmatch(ym) or region != "全国" or (r.get("原始发布机构") or "").strip() != "国家统计局":
            continue
        bucket = by_month.setdefault(
            ym,
            {
                "month": ym,
                "publishDate": (r.get("发布日期") or "").strip(),
                "sourceUrl": (r.get("原始发布网址") or "").strip(),
                "indicators": {},
            },
        )
        ind = (r.get("指标") or "").strip()
        if (ind in bucket["indicators"] or bucket["publishDate"] != r["发布日期"].strip()
                or bucket["sourceUrl"] != r["原始发布网址"].strip()):
            raise ValueError(f"{ym} 国家统计局{ind}重复或同月来源不一致")
        bucket["indicators"][ind] = {
            "unit": (r.get("单位") or "").strip(),
            "value": float(r["当月值"]) if r.get("当月值") not in (None, "") else None,
            "bulletinRounded": float(r["公报列示当月值"]) if r.get("公报列示当月值") not in (None, "") else None,
            "yoyPct": float(r["同比(%)"]) if r.get("同比(%)") not in (None, "") else None,
            "scope": (r.get("统计范围") or "").strip(),
        }
    return by_month


def _load_econ_monitor() -> dict:
    return json.loads(ECON_JSON.read_text(encoding="utf-8"))


def _fmt_signed(val: float | int | str, suffix: str = "%") -> str:
    """Signed formatter strictly for KPI badges and tabular metadata."""
    if not _number(val):
        return "未收录"
    return f"{'+' if val > 0 else ''}{val}{suffix}"


def _prose_yoy(val: float | int | None, prefix: str = "同比", rise_verb: str = "增长", fall_verb: str = "下降") -> str:
    """Idiomatic Chinese prose formatter without redundant '+' or double-negative '-'."""
    if not _number(val):
        return f"{prefix}数据未收录"
    if val > 0:
        return f"{prefix}{rise_verb} {val}%"
    if val < 0:
        return f"{prefix}{fall_verb} {abs(val)}%"
    return f"{prefix}持平"


def _prose_pull(val: float | int | str | None, target: str = "") -> str:
    """Idiomatic Chinese contribution percentage-point phrase."""
    if not isinstance(val, (int, float)):
        return "未单列"
    if val >= 0:
        return f"拉动{target}增长 {val:.2f} 个百分点" if abs(val * 100 - round(val * 10) * 10) > 0.1 else f"拉动{target}增长 {val:.1f} 个百分点"
    abs_v = abs(val)
    return f"下拉{target}增速 {abs_v:.2f} 个百分点" if abs(abs_v * 100 - round(abs_v * 10) * 10) > 0.1 else f"下拉{target}增速 {abs_v:.1f} 个百分点"


def _number(value) -> bool:
    return type(value) in (float, int) and math.isfinite(value)


def matched_months(nbs_months: dict, econ: dict) -> list[str]:
    """Intersect actual monthly rows, never the monitor's last-updated label or a YTD row."""
    ids = [p["periodId"] for p in econ["monthlyMainTable"]["periods"]]
    if len(ids) != len(set(ids)):
        raise ValueError("用电监测表统计期重复")
    common = sorted((ym for ym in ids if MONTH.fullmatch(ym) and ym in nbs_months), reverse=True)
    if not common:
        raise ValueError("国家统计局能源统计与国家能源局用电监测没有共同单月")
    return common


def _article_date(link: str) -> str | None:
    stamp = re.search(r"/t?(\d{4})(\d{2})(\d{2})(?:/|_)", urlsplit(link).path)
    return "-".join(stamp.groups()) if stamp else None


def beijing_today() -> str:
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()


def _check_release(ym: str, entry: dict, domain: str) -> None:
    published = entry.get("publishDate", "")
    url = urlsplit(entry.get("sourceUrl", ""))
    host = url.hostname or ""
    if (not re.fullmatch(r"\d{4}-\d\d-\d\d", published) or date.fromisoformat(published).strftime("%Y-%m") <= ym
            or published > beijing_today() or url.scheme not in ("http", "https") or not (host == domain or host.endswith("." + domain))):
        raise ValueError(f"{ym} {domain} 发布日期或原发链接不符")
    # Both source sites currently include the release date in their article paths.
    stamp = _article_date(entry["sourceUrl"])
    if stamp and stamp != published:
        raise ValueError(f"{ym} {domain} 链接日期与发布日期不一致")


def check_sector_pulls(period: dict) -> None:
    """Reconstruct each previous-year weight, even when the report agrees with its source table."""
    pid = period['periodId']
    total, rate = period.get('totalYiKWh'), period.get('totalYoYPct')
    if not (_number(total) and total > 0 and _number(rate) and rate > -100):
        raise ValueError(f'{pid} 分项拉动缺少有效的同期总量基数')
    parts = [('primary', '第一产业'), ('secondary', '第二产业'),
             ('tertiary', '第三产业'), ('residential', '城乡居民')]
    # A sub-sector has its own pull, but is never a fifth additive component.
    tech = [r for r in period['sectors'] if r.get('id') == 'sec_high_tech_eq']
    if len(tech) != 1 or not str(tech[0].get('label')).startswith('其中：高技术及装备制造业'):
        raise ValueError(f'{pid} 高技术及装备制造业行缺失、重复或名称不符')
    row = tech[0]
    # A combined issue may disclose growth only. A share or pull then has no numeric basis.
    if row.get('status') == 'published' and row.get('yiKWh') == '未发布':
        if (row.get('pullPp') != '未发布' or row.get('sharePct') != '未发布'
                or not _number(row.get('yoyPct')) or row['yoyPct'] <= -100):
            raise ValueError(f'{pid} 仅披露增速时，需有效同比，不能填入占比或拉动')
    elif row.get('status') == 'published':
        parts.append(('sec_high_tech_eq', '其中：高技术及装备制造业'))
    elif row.get('status') != 'unpublished' or any(row.get(k) not in ('未发布',None) for k in ('yiKWh','sharePct','pullPp','yoyPct')):
        raise ValueError(f'{pid} 高技术及装备制造业未披露电量时不能填入拉动值')
    for code, label in parts:
        matches = [r for r in period['sectors'] if r.get('id') == code]
        row = matches[0] if len(matches) == 1 else {}
        amount, growth, pull = (row.get(k) for k in ('yiKWh', 'yoyPct', 'pullPp'))
        if not (row.get('status') == 'published' and str(row.get('label')).startswith(label)
                and _number(amount) and 0 <= amount <= total and _number(growth) and growth > -100 and _number(pull)):
            raise ValueError(f'{pid} {label}拉动缺少唯一可比的用电量和同比')
        expected = (amount / (1 + growth / 100)) / (total / (1 + rate / 100)) * growth
        if not math.isfinite(expected) or abs(pull - round(expected, 2)) > 1e-8:
            raise ValueError(f'{pid} {label}拉动与上年同期比重复算结果不符：{pull} / {expected:.2f} 个百分点')


def _month_sources(ym: str, nbs: dict, econ: dict) -> tuple[dict, dict]:
    if not MONTH.fullmatch(ym) or nbs.get("month") != ym:
        raise ValueError(f"{ym} 国家统计局统计期不符")
    _check_release(ym, nbs, "stats.gov.cn")
    for name in ("规模以上工业发电量", "水力发电量"):
        row = nbs["indicators"].get(name, {})
        if row.get("unit") != "亿千瓦时" or not all(_number(row.get(k)) for k in ("value", "yoyPct")):
            raise ValueError(f"{ym} 国家统计局{name}缺少有效当月值、同比或单位")

    year, mm = ym.split("-")
    periods = {p["periodId"]: p for p in econ["monthlyMainTable"]["periods"]}
    cumulative = f"{year}-01_{mm}"
    # This series explicitly reports both time bases. Never substitute an earlier YTD.
    for pid, kind in ((ym, "monthly"), (cumulative, "cumulative")):
        p = periods.get(pid, {})
        span = r"1[-—–至]" if kind == "cumulative" else ""
        if (p.get("periodType") != kind or not re.match(fr"{year}年{span}0?{int(mm)}月", p.get("periodLabel", ""))
                or not re.search(fr"{year}年(?:1[-—–至])?0?{int(mm)}月", p.get("sourceName", ""))):
            raise ValueError(f"{pid} 当月/累计记录缺失，或统计期与原发标题不符")
        _check_release(ym, p, "nea.gov.cn")
        totals = [r for r in p["sectors"] if r["id"] == "total"]
        if (len(totals) != 1 or totals[0].get("status") != "published"
                or not all(_number(p.get(k)) for k in ("totalYiKWh", "totalYoYPct"))
                or (totals[0].get("yiKWh"), totals[0].get("yoyPct")) != (p["totalYiKWh"], p["totalYoYPct"])):
            raise ValueError(f"{pid} 全社会用电量或同比与本期合计行不符")
        check_sector_pulls(p)
    # A newly keyed optional release may still point to the preceding month's article.
    comparison = econ["industrialProductsComparison"]
    macro = comparison["macroPriceReference"]["periods"].get(ym, {})
    links = [comparison.get("sourceUrls", {}).get(pid) for pid in (ym, cumulative)]
    for link in links + macro.get("sourceUrls", [])[:1]:
        if link:
            _check_release(ym, {"sourceUrl": link, "publishDate": _article_date(link) or nbs["publishDate"]}, "stats.gov.cn")
    gen = nbs["indicators"]["规模以上工业发电量"]
    for key, field in (("nbsGenYiKWh", "value"), ("nbsGenYoYPct", "yoyPct")):
        if periods[ym].get(key) is not None and periods[ym][key] != gen[field]:
            raise ValueError(f"{ym} 用电监测表 {key} 与国家统计局同月值不符")
    return periods[ym], periods[cumulative]


def _services(econ: dict, ym: str) -> list[dict]:
    subs = econ["emergingSubsectorsTable"]["subsectors"]
    result = []
    for sid, name in (("EMERG-06", "充换电服务业"), ("EMERG-05", "互联网数据服务")):
        matches = [s for s in subs if s.get('id') == sid]
        if len(matches) != 1 or not matches[0]['name'].startswith(name):
            raise ValueError(f"{sid} 行业重复、缺失或名称不符")
        cell = matches[0]["observations"].get(ym, {})
        if cell.get('status') == 'published':
            amount = cell.get('yiKWh')
            rate = cell.get('yoyPct')
            if rate not in (None, '未发布') and (not _number(rate) or rate < -100):
                raise ValueError(f'{ym} {name}用电同比无效')
            if amount not in (None, '未发布') and (not _number(amount) or amount < 0):
                raise ValueError(f'{ym} {name}用电量无效')
        result.append(cell if cell.get("status") == "published" else {})
    return result


def _product_rows(econ: dict, ym: str, cum_id: str) -> list[dict]:
    prods = econ["industrialProductsComparison"]["products"]
    prod_rows = []
    for pr in prods:
        pm = pr["periods"].get(ym)
        pc = pr["periods"].get(cum_id)
        if pm:
            prod_rows.append(
                {
                    "name": pr["name"],
                    "groupLabel": pr["groupLabel"],
                    "unit": pr["unit"],
                    "monthOutput": pm["output"],
                    "monthComparableYoYPct": pm["officialComparableYoYPct"],
                    "cumOutput": pc["output"] if pc else "未发布",
                    "cumComparableYoYPct": pc["officialComparableYoYPct"] if pc else "未发布",
                    "mappedIndustry": pr["mappedIndustry"],
                    "industryVaYoYPct": pm["industryVaYoYPct"],
                }
            )
    return prod_rows


def _sector_text(rows, key, name):
    row = rows.get(key, {})
    if not _number(row.get("yiKWh")):
        return f"{name}用电量未收录"
    return (f"{name}用电量 {row['yiKWh']:,} 亿千瓦时（{_prose_yoy(row.get('yoyPct'))}，"
            f"{_prose_pull(row.get('pullPp'), '全社会用电')}）")


def _service_notes(services):
    service_notes = []
    for name, cell in zip(("充换电服务业", "互联网数据服务"), services):
        amount = f"{cell['yiKWh']:,} 亿千瓦时，" if _number(cell.get("yiKWh")) else ""
        service_notes.append(f"{name}用电量{amount}{_prose_yoy(cell.get('yoyPct'))}")
    return service_notes


def _sector_paragraphs(mon, cum, services, month_num):
    """Keep the labelled statistical sentences separate from free commentary."""
    sec_map_mon, sec_map_cum = ({r['id']: r for r in p['sectors']} for p in (mon, cum))
    sectors = (("primary", "第一产业"), ("secondary", "第二产业"), ("tertiary", "第三产业"), ("residential", "城乡居民生活"))
    industry = _sector_text(sec_map_mon, "sec_high_tech_eq", "高技术及装备制造业")
    service_notes = _service_notes(services)
    return [
        "分产业用电量及其同比变化反映了当月用电需求的构成。" + "；".join(_sector_text(sec_map_mon, *item) for item in sectors) + "。",
        f"1—{month_num}月累计，" + "；".join(_sector_text(sec_map_cum, *item) for item in sectors) + "。",
        f"{industry}；" + "；".join(service_notes) + "。上述行业已计入相应产业，不重复加总。",
    ]


def _check_detail_fields(ym, mon, cum, nbs, metrics, sections, services):
    expected = _sector_paragraphs(mon, cum, services, int(ym[-2:]))
    if sections[1].get('paragraphs') != expected:
        raise ValueError(f'{ym} 当月或累计分项正文与对应行业、增速、拉动或不重复加总说明不符')
    inds = nbs['indicators']
    wind, solar = (_fmt_signed(inds.get(k, {}).get('yoyPct')) for k in ('风力发电量', '太阳能发电量'))
    if metrics[5].get('sub') != f'风电 {wind} · 光伏 {solar}':
        raise ValueError(f'{ym} 风电或光伏同比错列')
    if metrics[2].get('unit') != '可比价同比' or metrics[2].get('value') != _fmt_signed(mon.get('nbsIndVaYoYPct')):
        raise ValueError(f'{ym} 规上工业增加值同比不符')
    # Old and new editions use two unit layouts. Neither may swap quantities.
    values = [c.get('yiKWh') for c in services]
    labels = [f'{v:,}亿千瓦时' if _number(v) else '未收录' for v in values]
    valid = {'当月 ' + ' / '.join(labels)}
    if all(map(_number, values)):
        valid.add(f'当月 {values[0]:,}亿 / {values[1]:,}亿千瓦时')
    elif not any(map(_number, values)):
        valid.add('当月电量未收录')
    if metrics[4].get('sub') not in valid:
        raise ValueError(f'{ym} 两项服务业电量顺序、单位或缺项标注不符')


def audit_brief(brief: dict, nbs: dict, econ: dict) -> dict:
    """Replay selected *rendered* facts against period-specific local sources, including after polish."""
    ym = brief["targetMonth"]
    mon, cum = _month_sources(ym, nbs, econ)
    year, mm = ym.split("-")
    m = int(mm)
    trigger = brief.get("triggerStatus", {})
    if (brief.get("briefId") != f"BRIEF-ECON-{ym}" or brief.get("briefType") != "monthly_power_economy"
            or not brief.get("periodTitle", "").startswith(f"{year}年{m}月（及1—{m}月累计）")
            or not brief.get("issueCode", "").startswith(f"{year}年第{m}期")
            or trigger.get("dualSourceReady") is not True or trigger.get("nbsIndustrialMonth") != ym
            or trigger.get("neaElectricityMonth") != ym or trigger.get("nbsPublishDate") != nbs["publishDate"]
            or trigger.get("neaPublishDate") != mon["publishDate"]
            or brief.get("compiledDate", "") < max(mon["publishDate"], cum["publishDate"], nbs["publishDate"])):
        raise ValueError(f"{ym} 期号、标题、成稿日期或双源触发记录错误")
    sources = {(s["url"], s["publishDate"]): s["title"] for s in brief.get("sources", [])}
    for src in (mon, cum, nbs):
        title = sources.get((src["sourceUrl"], src["publishDate"]), "")
        if (src is nbs and f"{year}年{m}月" not in title) or (src is not nbs and title != src["sourceName"]):
            raise ValueError(f"{ym} 缺少与统计期对应的原发链接、标题或日期")

    metrics = brief.get("headlineMetrics", [])
    sections = brief.get("sections", [])
    if (len(metrics) != 6 or [s.get("sectionId") for s in sections] != ['SEC-1', 'SEC-2', 'SEC-3', 'SEC-4']
            or not brief.get("keyTakeaways") or len(sections[0].get("paragraphs", [])) < 2):
        raise ValueError(f"{ym} 月报结构不完整")
    narrative = ''.join(brief['keyTakeaways'] + [p for sec in sections for p in sec.get('paragraphs', [])])
    if any(phrase in narrative for phrase in ('呈现分布式分流特征', '来水转枯致使', '来水转枯带动', '客观反映户用与规模以下')):
        raise ValueError(f'{ym} 存在已撤回的归因，须核实统计范围和独立证据')
    summary = brief["keyTakeaways"][0]
    demand_text, generation_text = sections[0]["paragraphs"][:2]
    checks = []

    def record(pid, indicator, unit, location, raw, source, expected):
        # Parse just the labelled field (including sign), never search the whole document for a number.
        if not _number(expected) or not isinstance(raw, str) or raw not in (
            (_fmt_signed(expected),) if unit == "%" else (str(expected), f"{expected:,}")
        ):
            raise ValueError(f"{pid} {indicator} {location}：月报 {raw!r} 与底表 {expected!r} 不符")
        checks.append({
            "periodId": pid, "indicator": indicator, "unit": unit, "location": location,
            "briefValue": float(raw.rstrip("%").replace(",", "")), "source": source, "sourceValue": expected,
        })

    for i, (period, label, table) in enumerate(((mon, f"{m}月全社会用电", "sectorPullTable"),
                                              (cum, f"1—{m}月累计用电", "cumulativeSectorPullTable"))):
        metric = metrics[i]
        pid = period["periodId"]
        if (metric.get("label") != label or metric.get("unit") != "亿千瓦时"
                or not metric.get("sub", "").startswith("同比 ") or sections[1].get(table) != period["sectors"]):
            raise ValueError(f"{pid} 月报指标名称、单位或分产业用电表与底表不符")
        source = "power-economy-monitor.json · monthlyMainTable."
        record(pid, "全社会用电量", "亿千瓦时", f"headlineMetrics[{i}].value", metric["value"],
               source + "totalYiKWh", period["totalYiKWh"])
        record(pid, "全社会用电量同比", "%", f"headlineMetrics[{i}].sub", metric["sub"].removeprefix("同比 "),
               source + "totalYoYPct", period["totalYoYPct"])
        volume = f"{period['totalYiKWh']:,} 亿千瓦时"
        rate = _prose_yoy(period["totalYoYPct"])
        lead = f"{m}月当月全国全社会用电量" if not i else f"1—{m}月累计"
        body = f"{year}年{m}月全国全社会用电量" if not i else f"1—{m}月全国全社会用电量累计达"
        if (not re.search(r"(?<!\d)" + re.escape(f"{lead} {volume}（{rate}）"), summary)
                or not re.search(r"(?<!\d)" + re.escape(f"{body} {volume}，{rate}。"), demand_text)):
            raise ValueError(f"{pid} 提要或正文的全社会用电量、同比与统计期不符")

    gen = nbs["indicators"]["规模以上工业发电量"]
    hydro = nbs["indicators"]["水力发电量"]
    gen_fact = f"规模以上工业发电量 {gen['value']} 亿千瓦时（{_prose_yoy(gen['yoyPct'])}）"
    if (gen_fact not in summary or gen_fact not in generation_text
            or metrics[2].get("label") != f"{m}月规上工业增加值" or not metrics[2].get("sub", "").startswith("规上发电 ")
            or metrics[5].get("label") != f"{m}月规上水电 / 风光" or metrics[5].get("unit") != "水电同比"):
        raise ValueError(f"{ym} 规上发电或水电指标口径不符")
    raw = generation_text.split("规模以上工业发电量 ", 1)[1].split(" 亿千瓦时", 1)[0]
    record(ym, "规模以上工业发电量", "亿千瓦时", "SEC-1.paragraphs[1]", raw, "energy-statistics.csv · 当月值", gen["value"])
    record(ym, "规模以上工业发电量同比", "%", "headlineMetrics[2].sub", metrics[2]["sub"].removeprefix("规上发电 "),
           "energy-statistics.csv · 同比(%)", gen["yoyPct"])
    record(ym, "水力发电量同比", "%", "headlineMetrics[5].value", metrics[5]["value"],
           "energy-statistics.csv · 同比(%)", hydro["yoyPct"])

    # The manufacturing badge also contains two time bases. Historical editions can omit
    # the YTD subtitle, but cannot exchange rates; the industrial table is period-bound too.
    tech = metrics[3]
    current, ytd = ({r["id"]: r for r in p["sectors"]}["sec_high_tech_eq"] for p in (mon, cum))
    sub = f"当月 {_fmt_signed(current['yoyPct'])}"
    if (tech.get("label") != "高技术装备制造用电" or tech.get("unit") != "亿千瓦时"
            or tech.get("sub") not in (sub, f"{sub} / 累计 {_fmt_signed(ytd['yoyPct'])}")
            or tech.get("value") != (f"{current['yiKWh']:,}" if _number(current.get("yiKWh")) else "未收录")):
        raise ValueError(f"{ym} 高技术装备制造用电量或当月、累计同比不符")
    if sections[2].get("productTable") != _product_rows(econ, ym, cum["periodId"]):
        raise ValueError(f"{ym} 工业品表与本期当月、累计统计值不符")

    services = metrics[4]
    rates = services.get("value", "").split(" / ")
    if services.get("label") != "充换电 / 互联网数据服务" or services.get("unit") != "当月同比" or len(rates) != 2:
        raise ValueError(f"{ym} 新兴服务业指标名称或时间口径不符")
    cells = _services(econ, ym)
    _check_detail_fields(ym, mon, cum, nbs, metrics, sections, cells)
    for i, (name, cell) in enumerate(zip(("充换电服务业", "互联网数据服务"), cells)):
        if not _number(cell.get("yoyPct")):
            if rates[i] != "未收录":
                raise ValueError(f"{ym} {name}无当期同比，不得填数")
            continue
        if cell.get("sourceUrl") != mon["sourceUrl"]:
            raise ValueError(f"{ym} {name}当月原发来源不符")
        record(ym, name + "用电量同比", "%", f"headlineMetrics[4].value[{i}]", rates[i],
               f"power-economy-monitor.json · EMERG-0{6-i}.observations.yoyPct", cell["yoyPct"])
    return {"scope": "monthly-local-v1", "auditRule": AUDIT_RULE, "checks": checks}


def _maybe_polish_with_deepseek(brief: dict) -> dict:
    """Optional DeepSeek multi-round institutional polish when DEEPSEEK_API_KEY & DEEPSEEK_BRIEF_POLISH=1 are set."""
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key or os.environ.get("DEEPSEEK_BRIEF_POLISH", "0") != "1":
        return brief
    from deepseek_engine import (
        EXECUTIVE_BRIEFING_CHARTER, get_deepseek_pricing_window,
        get_scenario_settings, run_iterative_briefing_loop,
    )
    win = get_deepseek_pricing_window()
    if not win["isOffPeak"] and os.environ.get("ALLOW_PEAK_DEEPSEEK", "0") != "1":
        return brief

    model, rounds, effort = get_scenario_settings("trends")
    draft_payload = {
        "keyTakeaways": brief["keyTakeaways"],
        "sections": [
            {"sectionId": s["sectionId"], "heading": s["heading"], "paragraphs": s["paragraphs"]}
            for s in brief["sections"]
        ],
    }
    anchors = [
        f"{brief['headlineMetrics'][0]['value']}",
        str(int(brief["targetMonth"].split("-")[1])) + "月",
    ]
    sys_prompt = (
        f"{EXECUTIVE_BRIEFING_CHARTER}\n"
        "请在不改动任何统计数值、单位、指标口径与 JSON 字段结构的前提下，对《月度电力与经济耦合简报》的提要与四节正文做行业专报级文字润色。"
        "第一条提要、第一节前两段和第二节全部统计句为固定对照内容，必须原样保留。"
    )
    user_prompt = f"待润色简报初稿 JSON：\n{json.dumps(draft_payload, ensure_ascii=False, indent=2)}"
    polished, tele = run_iterative_briefing_loop(
        api_key=api_key,
        model=model,
        system_prompt=sys_prompt,
        initial_user_prompt=user_prompt,
        output_schema_hint='{"keyTakeaways": ["..."], "sections": [{"sectionId": "SEC-1", "heading": "...", "paragraphs": ["..."]}]}',
        extract_blocks_fn=lambda obj: list(obj.get("keyTakeaways", []))
        + [p for s in obj.get("sections", []) for p in s.get("paragraphs", [])],
        total_rounds=rounds,
        effort=effort,
        required_anchors=anchors,
        min_total_chars=1200,
        max_total_chars=3600,
    )
    if isinstance(polished.get("keyTakeaways"), list) and len(polished["keyTakeaways"]) == len(brief["keyTakeaways"]):
        brief["keyTakeaways"] = polished["keyTakeaways"]
    pol_sec_map = {s.get("sectionId"): s.get("paragraphs") for s in polished.get("sections", []) if isinstance(s, dict)}
    for s in brief["sections"]:
        cand_p = pol_sec_map.get(s["sectionId"])
        if isinstance(cand_p, list) and len(cand_p) == len(s["paragraphs"]):
            s["paragraphs"] = cand_p
    brief["deepseekPolishMeta"] = {
        "model": tele["model"],
        "roundsExecuted": tele["roundsExecuted"],
        "finalScore45": tele["finalScore45"],
    }
    return brief


def _build_brief_for_month(ym: str, nbs: dict, econ: dict) -> dict:
    mon_p, cum_p = _month_sources(ym, nbs, econ)
    year, month_str = ym.split("-")
    month_num = int(month_str)
    cum_id = cum_p["periodId"]
    sec_map_mon = {r["id"]: r for r in mon_p["sectors"]}
    sec_map_cum = {r["id"]: r for r in cum_p["sectors"]}
    inds = nbs["indicators"]
    gen = inds["规模以上工业发电量"]
    hydro = inds["水力发电量"]
    wind = inds.get("风力发电量", {})
    solar = inds.get("太阳能发电量", {})
    gen_yoy = gen["yoyPct"]
    spread = round(mon_p["totalYoYPct"] - gen_yoy, 1)
    spread_phrase = (f"全社会用电增速{'高于' if spread > 0 else '低于'}规模以上工业发电增速 {abs(spread):.1f} 个百分点"
                     if spread else "全社会用电与规模以上工业发电同比增速相同")
    services = _services(econ, ym)

    prod_rows = _product_rows(econ, ym, cum_id)
    macro_ref = econ["industrialProductsComparison"]["macroPriceReference"]["periods"].get(ym, {})
    nbs_pub = nbs["publishDate"]
    nea_pub = mon_p["publishDate"]
    compile_date = max(nbs_pub, nea_pub, cum_p["publishDate"])
    issue_code = f"{year}年第{month_num}期"
    title_period = f"{year}年{month_num}月（及1—{month_num}月累计）"
    month_total = f"{mon_p['totalYiKWh']:,} 亿千瓦时"
    cum_total = f"{cum_p['totalYiKWh']:,} 亿千瓦时"
    month_rate, cum_rate = (_prose_yoy(p["totalYoYPct"]) for p in (mon_p, cum_p))
    difference = mon_p["totalYoYPct"] - cum_p["totalYoYPct"]
    lead = (f"当月全社会用电增速{'高于' if difference > 0 else '低于'}年内累计增速。"
            if difference else "当月全社会用电增速与年内累计增速持平。")
    gen_fact = f"规模以上工业发电量 {gen['value']} 亿千瓦时（{_prose_yoy(gen_yoy)}）"

    paragraphs = _sector_paragraphs(mon_p, cum_p, services, month_num)
    industry = _sector_text(sec_map_mon, 'sec_high_tech_eq', '高技术及装备制造业')
    service_notes = _service_notes(services)

    product_notes = [f"{r['name']}{_prose_yoy(r['monthComparableYoYPct'])}" for r in prod_rows]
    products = (f"{month_num}月，" + "、".join(product_notes) + "。" if product_notes else
                f"本期未收录{month_num}月重点工业品产量，不据上期走势推断当月行业生产变化。")
    price_notes = []
    for key, name in (("retailNominalYoYPct", "社会消费品零售总额"),
                      ("indExportDeliveryNominalYoYPct", "规模以上工业出口交货值"),
                      ("ppiYoYPct", "工业生产者出厂价格")):
        if _number(macro_ref.get(key)):
            price_notes.append(name + _prose_yoy(macro_ref[key]))
    prices = (f"{month_num}月，" + "，".join(price_notes) + "。名义金额变化同时受数量、价格及产品结构影响。"
              if price_notes else "本期未收录同月价格和销售资料，暂不对工业品价格影响作定量判断。")

    generation = []
    for key in ("火力发电量", "水力发电量", "核能发电量", "风力发电量", "太阳能发电量", "原煤", "天然气", "原油加工量"):
        row = inds.get(key, {})
        if _number(row.get("value")):
            generation.append(f"{key} {row['value']} {row['unit']}（{_prose_yoy(row.get('yoyPct'))}）")
    climate = mon_p.get("climateCoupling", {})
    current = climate.get("current", {})
    weather = []
    for key, label in (("cdd24", "制冷度日数"), ("hdd18", "采暖度日数")):
        if _number(current.get(key)):
            weather.append(f"{label}为 {current[key]} 摄氏度·日")
    weather_note = (f"{month_num}月，监测城市平均" + "，".join(weather) + "。" if weather else
                    "本期未收录同月冷暖度日数，暂不估算气温变化对用电增速的影响。")
    hydro_fact = f"当月规模以上水电发电量 {hydro['value']} 亿千瓦时，{_prose_yoy(hydro['yoyPct'])}。"
    key_takeaways = [
        (f"{lead}{month_num}月当月全国全社会用电量 {month_total}（{month_rate}），"
         f"1—{month_num}月累计 {cum_total}（{cum_rate}）；当月{gen_fact}，{spread_phrase}。两项统计范围不同，不能据此测算分布式光伏自发自用电量。"),
        f"分行业看，{industry}；" + "；".join(service_notes) + "。",
        "分析工业生产与用电变化，应以同口径产量增速为依据。" + products,
        f"居民用电与水电出力需结合气温和流域来水情况研判。{_sector_text(sec_map_mon, 'residential', '城乡居民生活')}。{hydro_fact}",
    ]
    sections = [
        {
            "sectionId": "SEC-1", "heading": f"一、全国用电与规模以上工业发电情况（{month_num}月当月及累计）",
            "paragraphs": [
                (f"{lead}{year}年{month_num}月全国全社会用电量 {month_total}，{month_rate}。"
                 f"1—{month_num}月全国全社会用电量累计达 {cum_total}，{cum_rate}。"),
                (f"全社会用电和规模以上工业发电统计范围不同。{month_num}月{gen_fact}，{spread_phrase}。"
                 "两者之差不能直接用来推算分布式光伏自发自用电量。"),
                "分品种看，" + "、".join(generation) + "。",
            ],
        },
        {
            "sectionId": "SEC-2", "heading": "二、分产业用电及对全社会用电增速的影响",
            "paragraphs": paragraphs,
            "sectorPullTable": [dict(r) for r in mon_p["sectors"]],
            "cumulativeSectorPullTable": [dict(r) for r in cum_p["sectors"]],
        },
        {
            "sectionId": "SEC-3", "heading": "三、重点工业品产量及价格变化",
            "paragraphs": ["判断行业用电变化应区分实物产量、产值与价格因素。" + products, prices],
            "productTable": prod_rows,
        },
        {
            "sectionId": "SEC-4", "heading": "四、气温变化与水电出力",
            "paragraphs": ["气温和同期基数均会影响城乡居民生活用电增速。" + weather_note,
                           hydro_fact + "判断水电后续供应能力还需结合流域来水、库水位及蓄能情况。"],
        },
    ]
    sources = [
        {"title": mon_p["sourceName"], "url": mon_p["sourceUrl"], "publishDate": nea_pub},
        {"title": f"国家统计局《{year}年{month_num}月份规模以上工业生产主要数据》", "url": nbs["sourceUrl"], "publishDate": nbs_pub},
    ]
    if cum_p["sourceUrl"] != mon_p["sourceUrl"]:
        sources.append({"title": cum_p["sourceName"], "url": cum_p["sourceUrl"], "publishDate": cum_p["publishDate"]})
    if price_notes and macro_ref.get("sourceUrls"):
        link = macro_ref["sourceUrls"][0]
        sources.append({"title": f"国家统计局{year}年{month_num}月消费品零售数据",
                        "url": link, "publishDate": _article_date(link) or macro_ref.get("publishDate", "日期待核")})
    high_tech = sec_map_mon["sec_high_tech_eq"]
    high_tech_ytd = sec_map_cum["sec_high_tech_eq"]
    service_volumes = [f"{cell['yiKWh']:,}亿千瓦时" if _number(cell.get('yiKWh')) else "未收录" for cell in services]

    brief_obj = {
        "briefId": f"BRIEF-ECON-{ym}",
        "briefType": "monthly_power_economy",
        "issueCode": issue_code,
        "targetMonth": ym,
        "periodTitle": f"{title_period}《月度电力与经济耦合简报》",
        "compiledDate": compile_date,
        "editorialStandard": "docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)",
        "triggerStatus": {
            "nbsIndustrialMonth": ym,
            "nbsPublishDate": nbs_pub,
            "neaElectricityMonth": ym,
            "neaPublishDate": nea_pub,
            "dualSourceReady": True,
            "triggerMechanism": "按国家统计局与国家能源局同月资料整编。",
        },
        "headlineMetrics": [
            {"label": f"{month_num}月全社会用电", "value": f"{mon_p['totalYiKWh']:,}", "unit": "亿千瓦时", "sub": f"同比 {_fmt_signed(mon_p['totalYoYPct'])}"},
            {"label": f"1—{month_num}月累计用电", "value": f"{cum_p['totalYiKWh']:,}", "unit": "亿千瓦时", "sub": f"同比 {_fmt_signed(cum_p['totalYoYPct'])}"},
            {"label": f"{month_num}月规上工业增加值", "value": _fmt_signed(mon_p.get("nbsIndVaYoYPct")), "unit": "可比价同比", "sub": f"规上发电 {_fmt_signed(gen_yoy)}"},
            {"label": "高技术装备制造用电", "value": f"{high_tech['yiKWh']:,}" if _number(high_tech.get("yiKWh")) else "未收录",
             "unit": "亿千瓦时", "sub": f"当月 {_fmt_signed(high_tech['yoyPct'])} / 累计 {_fmt_signed(high_tech_ytd['yoyPct'])}"},
            {"label": "充换电 / 互联网数据服务", "value": " / ".join(_fmt_signed(cell.get('yoyPct')) for cell in services),
             "unit": "当月同比", "sub": "当月 " + " / ".join(service_volumes)},
            {"label": f"{month_num}月规上水电 / 风光", "value": _fmt_signed(hydro["yoyPct"]), "unit": "水电同比", "sub": f"风电 {_fmt_signed(wind.get('yoyPct'))} · 光伏 {_fmt_signed(solar.get('yoyPct'))}"},
        ],
        "keyTakeaways": key_takeaways,
        "sections": sections,
        "sources": sources,
    }
    final = _maybe_polish_with_deepseek(brief_obj)
    final["numericAudit"] = audit_brief(final, nbs, econ)
    return final


def source_fingerprint(ym: str, nbs: dict, econ: dict) -> str:
    """Hash actual inputs to this issue, not an update timestamp or unrelated later release."""
    mon, cum = _month_sources(ym, nbs, econ)
    products = econ["industrialProductsComparison"]
    relevant = [nbs, mon, cum, _services(econ, ym), products["macroPriceReference"]["periods"].get(ym),
                [(p["name"], p["periods"][ym], p["periods"].get(cum["periodId"]))
                 for p in products["products"] if ym in p["periods"]]]
    data = json.dumps(relevant, ensure_ascii=False, sort_keys=True, allow_nan=False)
    return hashlib.sha256(data.encode("utf-8")).hexdigest()[:16]


def pending_audit() -> dict:
    return {"scope": "unverified", "auditRule": "本次双源底表未覆盖该历史期次，数值待核。", "checks": []}


def compile_archive(nbs_months: dict, econ: dict, existing: dict, force: bool = False) -> dict:
    matched = matched_months(nbs_months, econ)
    latest = matched[0]
    fingerprint = source_fingerprint(latest, nbs_months[latest], econ)
    old = existing.get("briefs", [])
    archive = {b["targetMonth"]: b for b in old}
    if len(archive) != len(old) or any(not MONTH.fullmatch(ym) or ym > latest for ym in archive):
        raise ValueError("归档期次重复或双源资料倒退，停止覆盖月报")
    previous = existing.get('latestMatchedMonth')
    if previous and (previous not in archive or max(archive)!=previous):
        raise ValueError('月报封面与原归档期次不一致')
    if previous and previous < latest and previous in matched:
        if source_fingerprint(previous,nbs_months[previous],econ) != existing.get('sourceFingerprint'):
            raise ValueError(f'{previous} 既有底表修订，换期前须先核对旧稿')
    # If the upstream window rolls forward, retain the original issue without a current audit claim.
    for ym in archive.keys() - set(matched):
        archive[ym] = {**archive[ym], "numericAudit": pending_audit()}
    # A new release never re-polishes or rewrites prior editions. --force is latest only.
    for ym in matched:
        if ym not in archive or (ym == latest and (force or existing.get("sourceFingerprint") != fingerprint)):
            archive[ym] = _build_brief_for_month(ym, nbs_months[ym], econ)
        else:
            replayed = audit_brief(archive[ym], nbs_months[ym], econ)
            if archive[ym].get("numericAudit") == pending_audit():
                archive[ym] = {**archive[ym], "numericAudit": replayed}
            elif archive[ym].get("numericAudit") != replayed:
                raise ValueError(f"{ym} 已归档明细与同月底表不符，须复核历史稿")
    return {
        "schemaVersion": 1,
        "seriesTitle": "《月度电力与经济耦合简报》自动整编归档库",
        **existing,
        "latestMatchedMonth": latest,
        "sourceFingerprint": fingerprint,
        "editorialStandard": "docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)",
        "dualDetectionRule": DUAL_RULE,
        "printExportSpec": "支持浏览器原生一键打印 / 导出白底 A4 PDF（@media print 自动隐藏站点导航栏、切换纯白底黑字公报版式、表格防跨页截断）",
        "upcomingWeeklyBriefNotice": "与《每周能源电力供需参阅周报》及《专项深度研究专报》同页签并列归档。",
        "briefs": [archive[ym] for ym in sorted(archive, reverse=True)],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Auto-compile Monthly Power-Economy Coupling Brief when NBS + NEA match.")
    parser.add_argument("--force", action="store_true", help="Recompute the latest common month; revisions go to review, not into the archived issue.")
    parser.add_argument("--deepseek-polish", action="store_true", help="Run DeepSeek multi-round polish when DEEPSEEK_API_KEY is available.")
    args = parser.parse_args()
    if args.deepseek_polish:
        os.environ["DEEPSEEK_BRIEF_POLISH"] = "1"

    original = OUT_PATH.read_bytes() if OUT_PATH.is_file() else None
    existing = json.loads(original) if original is not None else {}
    try:
        payload = compile_archive(_load_nbs_months(), _load_econ_monitor(), existing, args.force)
    except (ValueError, KeyError, TypeError) as exc:
        raise SystemExit(f"[BRIEF-ERR] {exc}") from exc
    if existing == payload:
        print(f"[MONTHLY-BRIEF-SKIP] latestMatchedMonth={payload['latestMatchedMonth']} already up-to-date.")
        return
    previous = {b['briefId']: b for b in existing.get('briefs', [])}
    changed = [b for b in payload['briefs'] if b != previous.get(b['briefId'])]
    # Never silently replace a published issue, even during a forced weekend rebuild.
    # Removing an audit claim for an older issue is not a new editorial decision.
    revisions = [b for b in changed if b['briefId'] in previous and
                 {**previous[b['briefId']], 'numericAudit':b['numericAudit']} != b]
    source_changed = (existing.get('latestMatchedMonth') == payload['latestMatchedMonth'] and
                      existing.get('sourceFingerprint') != payload['sourceFingerprint'])
    if source_changed:
        # Equal rounded figures do not prove an unchanged release. Bind the review
        # copy to both source fingerprints, even if the narrative did not change.
        latest = payload['briefs'][0]
        revised = {**latest, 'sourceRevision': {'before': existing.get('sourceFingerprint'),
                                               'after': payload['sourceFingerprint']}}
        changed = [revised] + [b for b in changed if b['briefId'] != latest['briefId']]
    if (revisions or source_changed or (changed and (args.deepseek_polish or
            os.getenv('DEEPSEEK_BRIEF_POLISH') == '1' or any('deepseekPolishMeta' in b for b in changed)))):
        from brief_review import hold_candidate
        path = hold_candidate(ROOT, 'monthly', changed)
        print(f'[MONTHLY-BRIEF-HOLD] {path.name}: editorial review required; public archive unchanged.')
        return
    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=OUT_PATH.parent, suffix='.tmp', delete=False) as f:
        candidate = Path(f.name)
    try:
        candidate.write_text(json.dumps(payload,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf8')
        if original != (OUT_PATH.read_bytes() if OUT_PATH.is_file() else None):
            raise RuntimeError('月报在重编期间已有更新，停止替换')
        candidate.replace(OUT_PATH)
    finally:
        candidate.unlink(missing_ok=True)
    print(f"[MONTHLY-BRIEF-OK] latestMatchedMonth={payload['latestMatchedMonth']} | archived={len(payload['briefs'])}")


if __name__ == "__main__":
    main()
