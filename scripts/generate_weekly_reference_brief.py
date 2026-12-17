#!/usr/bin/env python3
"""Compile a point-in-time weekly reference brief for review, not automatic release.

Default: data/review/reconciliation/weekly/<issue>-<cutoff>-<hash>.json.
Only closed Beijing dates with a same-day local Git snapshot are eligible.
After checking the originals, set status=approved, reviewer and reviewedOn
(YYYY-MM-DD), copy issueSha256 to approvedSha256 and pass --publish-reviewed
PATH. This binds a decision to one issue and revision, not to a person's identity.
The text must still match a fresh compilation. AI suggestions stay in review only.
"""
from __future__ import annotations

import argparse
import calendar
import csv
import datetime as dt
import hashlib
import io
import json
import math
import os
import re
import subprocess
import unicodedata
import zipfile
from pathlib import Path
from urllib.parse import urlsplit

from deepseek_engine import (
    EXECUTIVE_BRIEFING_CHARTER,
    get_deepseek_pricing_window,
    get_scenario_settings,
    run_iterative_briefing_loop,
)
from publish_digest import CHINA, as_date, available_by, eligible_sources, retained, valid_pub_url

ROOT = Path(__file__).resolve().parents[1]
OUT_PATH = ROOT / "data" / "briefs" / "weekly-reference-briefs.json"
REVIEW_DIR = ROOT / "data" / "review" / "reconciliation" / "weekly"
LAB_CODES = {
    "S5134468": ("秦皇岛港 Q5500 动力煤现货平仓价", "元/吨"),
    "S5134474": ("广州港进口 Q5500 动力煤到岸价", "元/吨"),
    "T5299188": ("全国样本区域电厂电煤库存可用天数", "天"),
    "H6006939": ("南方电厂电煤库存可用天数", "天"),
    "S5122457": ("广东广州液化天然气到货价", "元/吨"),
}
ENERGY_CODES = {
    "intl-brent": "布伦特原油现货月均价",
    "intl-gas-eu": "欧洲天然气基准价（TTF）",
    "intl-lng-jp": "日本进口液化天然气到岸均价",
}


def _calendar_date(value) -> dt.date | None:
    """Cutoffs and review dates are calendar days, not timestamps or ISO week numbers."""
    parsed = as_date(value)
    return parsed if parsed and parsed.isoformat() == value else None


def _available(record, cutoff):
    # Some feeds use different revision stamps; check these before projecting away metadata.
    if not retained(record) or not available_by(record, cutoff):
        return False
    for key in ("date", "updatedOn", "updatedDate", "modified", "modifiedAt", "modifiedOn", "lastModified",
                "revisedOn", "revisedDate", "revisionAt", "versionOn", "releasedOn", "collectedAt", "fetchedAt"):
        if key in record:
            day = as_date(record[key])
            if not day or day > cutoff:
                return False
    return True


def _is_clean_url(u: str | None, publisher: str = "") -> bool:
    if not valid_pub_url(u, publisher):
        return False
    host = urlsplit(u).hostname.lower().strip(".")
    return host != "cls.cn" and not host.endswith(".cls.cn")


def _period_end(period: str) -> dt.date | None:
    """A monthly average cannot be observed before the last day of the month."""
    if re.fullmatch(r"\d{4}-\d{2}", str(period)):
        first = as_date(period + "-01")
        return first.replace(day=calendar.monthrange(first.year, first.month)[1]) if first else None
    return as_date(period)


def _fuel_row(code, label, unit, points, end_date, source, source_ref):
    # Exclude late releases/revisions even when the observation itself was earlier.
    values = {}
    for p in points:
        period = _period_end(p.get("period"))
        if not period or period > end_date or not _available(p, end_date) or p.get("value") in (None, ""):
            continue
        value = float(p["value"])
        if not math.isfinite(value):
            raise ValueError(f"{code}: non-finite value at {period}")
        if period in values and values[period][1] != value:
            raise ValueError(f"{code}: conflicting versions at {period}")
        values[period] = (p["period"], value)
    if not values:
        return None
    if not source or not source_ref or not unit:
        raise ValueError(f"{code}: missing source or unit")
    ordered = sorted(values)
    period, value = values[ordered[-1]]
    note = "无可比上期"
    if len(ordered) > 1:
        previous, base = values[ordered[-2]]
        diff = value - base
        if abs(diff) < 1e-6:
            note = f"与 {previous} 持平"
        elif code in LAB_CODES:
            note = f"较 {previous} {'增加' if diff > 0 else '减少'} {abs(diff):.1f} {unit}"
        elif base:
            note = f"较上期（{previous}）{'上涨' if diff > 0 else '回落'} {abs(diff / base):.1%}"
    return {
        "indicator": label, "latestPeriod": period,
        "latestValue": (f"{value:.1f}" if code in LAB_CODES else str(value)) + f" {unit}",
        "changeNote": note, "seriesId": code, "source": source, "sourceRef": source_ref,
    }


def _load_fuel_and_hydro_snapshot(end_date: dt.date, data_dir) -> list[dict]:
    """Read only the supplied cutoff snapshot (local path or in-memory git archive)."""
    rows = {}

    def add(code, row):
        if row is None:
            return
        if code in rows and rows[code] != row:
            raise ValueError(f"{code}: conflicting source versions in the same snapshot")
        rows[code] = row

    for zp in sorted((data_dir / "lab-series").iterdir(), key=lambda p: p.name):
        if not zp.name.endswith(".zip"):
            continue
        with zipfile.ZipFile(io.BytesIO(zp.read_bytes())) as zf:
            for entry in zf.infolist():
                name = entry.filename
                code = Path(name).stem
                if code not in LAB_CODES:
                    continue
                label, unit = LAB_CODES[code]
                points = []
                for r in csv.DictReader(io.StringIO(zf.read(entry).decode("utf-8-sig"))):
                    if r.get("指标代码") != code or r.get("单位") != unit:
                        raise ValueError(f"{name}: inconsistent indicator or unit")
                    point = {"period": r["统计日期"], "value": r["数值"]}
                    for column, key in (("发布日期", "publishedAt"), ("修订日期", "revisionDate"),
                                        ("更新日期", "updatedAt"), ("版本日期", "versionDate"), ("入库日期", "availableAt")):
                        if r.get(column):
                            point[key] = r[column]
                    points.append(point)
                add(code, _fuel_row(code, label, unit, points, end_date, f"Wind（{code}）",
                                    f"data/lab-series/{zp.name}#{name}"))

    energy = json.loads((data_dir / "energy.json").read_text(encoding="utf-8"))
    if _available(energy, end_date):
        for series in energy.get("series", []):
            code = series.get("id")
            if code not in ENERGY_CODES or not _available(series, end_date):
                continue
            url = series.get("sourceUrl")
            if not _is_clean_url(url):
                raise ValueError(f"{code}: missing original source URL")
            unit = str(series.get("unit") or "").replace("美元/MMBtu", "美元/百万英热单位")
            add(code, _fuel_row(code, ENERGY_CODES[code], unit, series.get("points", []), end_date,
                                series.get("sourceName"), url))
    return [rows[k] for k in (*LAB_CODES, *ENERGY_CODES) if k in rows]


def _load_anti_omission_reminders(ref_date: dt.date, data_dir=None) -> list[dict] | None:
    """None means no contemporaneous calendar; [] means a confirmed empty checklist."""
    data_dir = data_dir or ROOT / "data"
    for rel in ("calendar/release-calendar.json", "review/calendar/overdue-window-reminders.json"):
        path = data_dir / rel
        # Python 3.9's zipfile.Path.is_file() can be true for a missing entry.
        if not path.exists() or not path.is_file():
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        if _calendar_date(doc.get("referenceDate")) != ref_date or not _available(doc, ref_date):
            continue
        out = []
        for it in doc["items"]:
            if not _available(it, ref_date):
                raise ValueError(f"{it.get('id')}: unavailable calendar version")
            if it.get("confirmedCurrentCycle") or it.get("windowStatus") == "confirmed_current_cycle":
                continue
            ws = it.get("nextWindowStart") or it.get("windowStart")
            we = it.get("nextWindowEnd") or it.get("windowEnd")
            if not ws and not we and it.get("expectedWindow"):
                ws, _, we = it["expectedWindow"].partition(" 至 ")
            start, end = _calendar_date(ws), _calendar_date(we)
            if not start or not end or start > end:
                raise ValueError(f"{it.get('id')}: invalid release window")
            if start > ref_date:
                continue
            if not _is_clean_url(it.get("officialUrl")):
                raise ValueError(f"{it.get('id')}: unavailable calendar source")
            overdue = ref_date > end
            out.append({
                "id": it["id"], "title": it["title"], "org": it.get("org") or it.get("publisher", ""),
                "frequency": it.get("frequency", ""), "expectedWindow": f"{start} 至 {end}",
                "windowStatus": "overdue_pending" if overdue else "in_window_pending",
                "windowStatusLabel": "已逾窗口待核录" if overdue else "已入发布窗口待确认",
                "latestConfirmedPeriod": it.get("latestConfirmedPeriod") or "待核",
                "officialUrl": it["officialUrl"], "inPlatformRoute": it.get("inPlatformRoute") or "#hotspot/calendar",
            })
        return out
    return None


def _maybe_polish_weekly_takeaways(headline_summary: list[str], end_s: str, pending_cnt: int) -> list[str]:
    api_key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not api_key or os.environ.get("DEEPSEEK_BRIEF_POLISH", "0") != "1":
        return headline_summary
    win = get_deepseek_pricing_window()
    if not win["isOffPeak"] and os.environ.get("ALLOW_PEAK_DEEPSEEK", "0") != "1":
        return headline_summary
    model, rounds, effort = get_scenario_settings("trends")
    polished, _ = run_iterative_briefing_loop(
        api_key=api_key,
        model=model,
        system_prompt=f"{EXECUTIVE_BRIEFING_CHARTER}\n请对《每周能源电力供需参阅周报》的四条核心研判提要进行庄重平实的专报级润色，严格保留全部数字与日期。",
        initial_user_prompt=json.dumps({"keyTakeaways": headline_summary}, ensure_ascii=False, indent=2),
        output_schema_hint='{"keyTakeaways": ["...", "...", "...", "..."]}',
        extract_blocks_fn=lambda obj: list(obj.get("keyTakeaways", [])),
        total_rounds=rounds,
        effort=effort,
        required_anchors=[end_s, str(pending_cnt)],
        min_total_chars=360,
        max_total_chars=1200,
    )
    cand = polished.get("keyTakeaways")
    if isinstance(cand, list) and len(cand) == len(headline_summary):
        return cand
    return headline_summary


def _compile_issue(
    end_date: dt.date,
    digest_days: list[dict],
    policies: list[dict],
    views: list[dict],
    fuel_rows: list[dict],
    reminders: list[dict] | None,
) -> dict:
    start_date = end_date - dt.timedelta(days=6)
    start_s, end_s = start_date.isoformat(), end_date.isoformat()
    iso_year, iso_week, _ = end_date.isocalendar()
    brief_id = f"WEEKLY-{iso_year}-W{iso_week:02d}"
    issue_code = f"{iso_year}年第{iso_week}周（{start_s} 至 {end_s}）"

    # Use the actual nested sources of retained items. No unrelated latest-day fallback.
    week_digest = []
    for day in sorted(digest_days, key=lambda d: d.get("date", ""), reverse=True):
        dd = _calendar_date(day.get("date"))
        if not dd or not start_date <= dd <= end_date or not _available(day, end_date):
            continue
        for item in day.get("items", []):
            if not _available(item, dd):
                continue
            sources = [s for s in item.get("sources") or [] if _available(s, dd)]
            src = next((s for s in eligible_sources({**item, "sources": sources}, dd)
                        if _is_clean_url(s["url"], s["publisher"])), None)
            if src and item.get("title") and item.get("summary"):
                week_digest.append({
                    "date": dd.isoformat(), "title": item["title"], "summary": item["summary"],
                    "source": src["publisher"], "url": src["url"], "sourceDate": as_date(src["date"]).isoformat(),
                })
    top_digest = week_digest[:8]

    pol_entries = []
    for p in sorted(policies, key=lambda x: x.get("date", ""), reverse=True):
        published = as_date(p.get("date"))
        if not published or not end_date - dt.timedelta(days=35) <= published <= end_date:
            continue
        reviewed = _calendar_date(p.get("reviewedOn"))
        analysis = p.get("analysis") or {}
        # A revised interpretation cannot inherit the review of an earlier version.
        if (p.get("reviewStatus") != "reviewed" or not reviewed or not published <= reviewed <= end_date
                or not _available(p, reviewed) or not _available(analysis, reviewed)
                or not _is_clean_url(p.get("url"))):
            continue
        takeaway = analysis.get("supplyDemandImpact") or analysis.get("macro") or p.get("impact")
        if takeaway:
            pol_entries.append({"date": p["date"], "id": p["id"], "title": p["title"], "url": p["url"],
                                "supplyDemandTakeaway": takeaway, "reviewedOn": p["reviewedOn"]})
        if len(pol_entries) == 4:
            break

    view_entries = []
    for v in views:
        src = v["source"] if isinstance(v.get("source"), dict) else v
        date = as_date(src.get("date"))
        if not date or not end_date - dt.timedelta(days=14) <= date <= end_date:
            continue
        pub, url = src.get("publisher"), src.get("url")
        speaker = v.get("speaker") or src.get("title")
        claim = v.get("claim") or v.get("quote") or v.get("summary")
        if (not pub or not speaker or not claim or not _is_clean_url(url, pub)
                or not all(_available(x, end_date) for x in (v, src))):
            continue
        view_entries.append({"date": date.isoformat(), "publisher": pub, "speakerOrTitle": speaker,
                             "claim": claim, "url": url})
    view_entries = sorted(view_entries, key=lambda v: v["date"], reverse=True)[:6]

    fuel = {}
    for row in fuel_rows:
        period = _period_end(row.get("latestPeriod"))
        if not period or period > end_date or not _available(row, end_date):
            raise ValueError(f"{brief_id}: out-of-window fuel observation or revision")
        if not all(row.get(k) for k in ("seriesId", "source", "sourceRef", "latestValue")):
            raise ValueError(f"{brief_id}: unattributed fuel observation")
        if row["seriesId"] in fuel:
            raise ValueError(f"{brief_id}: duplicate fuel series")
        fuel[row["seriesId"]] = row

    def reading(code):
        return fuel[code]["latestValue"].split()[0] if code in fuel else "待核"

    stock = reading("T5299188")
    south = fuel.get("H6006939", {}).get("latestValue", "待核")
    price = f"{reading('S5134468')} / {reading('S5122457')}" if fuel else "待核"

    fuel_notes = [f"{r['latestPeriod']}，{r['indicator']}为 {r['latestValue']}" for r in fuel_rows
                  if r["seriesId"] in ("T5299188", "S5134468", "S5122457")]
    available = reminders is not None
    reminder_items = reminders or []
    for r in reminder_items:
        ws, _, we = str(r.get("expectedWindow", "")).partition(" 至 ")
        if (not _calendar_date(ws) or not _calendar_date(we) or not ws <= we or ws > end_s
                or not _is_clean_url(r.get("officialUrl")) or not _available(r, end_date)):
            raise ValueError(f"{brief_id}: invalid calendar item")
    pending = len(reminder_items)
    rule = ("按本期发布日历列示已进入或超过预计发布窗口、尚待确认入库的项目。预计窗口并非实际发布日期。"
            if available else "未留存截至本期的发布日历，无法复原当时的待确认项目。表中所列条数为零，不代表当时没有待确认项目。")
    headline_summary = [
        f"本周有原文可查的行业动态共 {len(week_digest)} 条，选列 {len(top_digest)} 条。"
        + ("；".join(d["title"].rstrip("。") for d in top_digest[:2]) + "。" if top_digest else ""),
        (f"近期经复核的政策文件共选列 {len(pol_entries)} 份，包括"
         + "、".join(f"《{p['title']}》" for p in pol_entries[:2]) + "。" if pol_entries
         else "未查到截至本期已复核的政策解读，不引用后续补录的研判。"),
        "；".join(fuel_notes) + "。" if fuel_notes else "未取得可核对版本的同期燃料监测数据，不列相关数值。",
        f"截至 {end_s}，有 {pending} 项统计数据或报告已进入预计发布窗口，尚待确认入库。" if available else rule,
    ]
    return {
        "briefId": brief_id,
        "briefType": "weekly_reference",
        "issueCode": issue_code,
        "windowStart": start_s,
        "windowEnd": end_s,
        "compiledDate": end_s,
        "periodTitle": f"《每周能源电力供需参阅周报》· {iso_year}年第{iso_week}周",
        "editorialStandard": "docs/writing-style.md & scripts/deepseek_engine.py (EXECUTIVE_BRIEFING_CHARTER)",
        "scheduleNote": "按统计截止日汇总可追溯的动态、政策、观点和燃料监测数据，附当期日历核查清单，复核后发布。",
        "headlineMetrics": [
            {"label": "当周可追溯动态", "value": str(len(week_digest)), "unit": "条", "sub": f"选列 {len(top_digest)} 条"},
            {"label": "近期政策跟踪", "value": str(len(pol_entries)), "unit": "份", "sub": "仅列截止日前已复核的解读"},
            {"label": "报刊与机构观点", "value": str(len(view_entries)), "unit": "条", "sub": "按原文发布日期选列"},
            {"label": "样本电厂存煤可用", "value": stock, "unit": "天" if "T5299188" in fuel else "", "sub": f"南方电厂 {south}"},
            {"label": "秦皇岛煤 / 广州LNG", "value": price, "unit": "元/吨" if fuel else "", "sub": "各指标统计期见表 2" if fuel else "缺少同期版本"},
            {"label": "日历待确认项目", "value": str(pending) if available else "待核", "unit": "项" if available else "", "sub": "预计发布窗口见表 3" if available else "缺少当期日历"},
        ],
        "keyTakeaways": headline_summary,
        "coreTakeaways": headline_summary[:1],
        "curatedDynamics": top_digest,
        "policyHighlights": pol_entries,
        "pressAndAgencyViews": view_entries,
        "fuelAndHydroTable": fuel_rows,
        "calendarAntiOmissionChecklist": {
            "referenceDate": end_s, "pendingCount": pending, "snapshotAvailable": available,
            "ruleStatement": rule, "items": reminder_items,
        },
    }


def _compile_snapshot(ref_date, data_dir):
    def load(filename):
        obj = json.loads((data_dir / filename).read_text(encoding="utf-8-sig"))
        if not _available(obj, ref_date):
            raise ValueError(f"{filename}: unavailable version at {ref_date}")
        return obj

    days = load("digest.json")["days"]
    if not any(_calendar_date(d.get("date")) == ref_date and _available(d, ref_date) for d in days):
        raise MissingSnapshotError(f"{ref_date}: no digest for the cutoff day in the local snapshot")
    return _compile_issue(ref_date, days, load("policies.json")["items"],
                          load("views.json")["views"], _load_fuel_and_hydro_snapshot(ref_date, data_dir),
                          _load_anti_omission_reminders(ref_date, data_dir))


class MissingSnapshotError(ValueError):
    """The local history is insufficient; do not substitute a newer dataset."""


def compile_as_of(ref_date: dt.date) -> dict:
    """Use the last first-parent snapshot on a closed Beijing day, never the working tree."""
    today = dt.datetime.now(CHINA).date()
    if type(ref_date) is not dt.date or ref_date > today:
        raise ValueError("invalid or future weekly cutoff")
    if ref_date == today:
        raise MissingSnapshotError(f"{ref_date}: cutoff day has not closed in Beijing")

    def git(*args):
        try:
            return subprocess.check_output(["git", *args], cwd=ROOT, env={**os.environ, "GIT_NO_LAZY_FETCH": "1"})
        except subprocess.CalledProcessError as exc:
            raise MissingSnapshotError(f"{ref_date}: incomplete local Git snapshot") from exc

    # --until alone can return a stale snapshot from a different day.
    record = git("log", "-1", "--first-parent", f"--until={ref_date}T23:59:59+08:00", "--format=%H %ct")
    revision, _, stamp = record.decode().strip().partition(" ")
    if (not re.fullmatch(r"[0-9a-f]{40}(?:[0-9a-f]{24})?", revision) or not stamp.isdigit()
            or dt.datetime.fromtimestamp(int(stamp), CHINA).date() != ref_date):
        raise MissingSnapshotError(f"{ref_date}: no local snapshot; preserve the archive and flag incomplete history")
    data = git("archive", "--format=zip", revision, "--", "data/digest.json", "data/policies.json",
               "data/views.json", "data/energy.json", "data/lab-series", "data/calendar/release-calendar.json")
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            issue = _compile_snapshot(ref_date, zipfile.Path(archive, "data/"))
    except (FileNotFoundError, zipfile.BadZipFile) as exc:
        raise MissingSnapshotError(f"{ref_date}: missing or unreadable files in {revision}") from exc
    issue["sourceVersion"] = revision
    issue["historyStatus"] = "snapshot"
    return issue


def _check_complete(issue):
    end = _calendar_date(issue.get("windowEnd"))
    if (not end or issue.get("compiledDate") != end.isoformat()
            or issue.get("windowStart") != (end - dt.timedelta(days=6)).isoformat()
            or issue.get("briefId") != f"WEEKLY-{end.isocalendar().year}-W{end.isocalendar().week:02d}"):
        raise ValueError("inconsistent weekly issue dates or identifier")
    for key in ("curatedDynamics", "policyHighlights", "pressAndAgencyViews", "fuelAndHydroTable"):
        if not issue.get(key):
            raise ValueError(f"{issue['briefId']}: no verified records for {key}; last edition retained")
    if not any(d.get("date") == end.isoformat() for d in issue["curatedDynamics"]):
        raise ValueError("no attributable digest item on the cutoff day")
    calendar_info = issue["calendarAntiOmissionChecklist"]
    if (calendar_info.get("snapshotAvailable") is not True or calendar_info.get("referenceDate") != end.isoformat()
            or calendar_info.get("pendingCount") != len(calendar_info["items"])):
        raise ValueError("no contemporaneous release calendar; last edition retained")


def _issue_sha256(issue):
    # Keep the previous filename prefix; bind approval to all 256 bits, including sourceVersion.
    return hashlib.sha256(json.dumps(issue, sort_keys=True, allow_nan=False).encode()).hexdigest()


def _review_path(issue, digest):
    return REVIEW_DIR / f"{issue['briefId']}-{issue['windowEnd']}-{digest[:12]}.json"


def _named_reviewer(name):
    if not isinstance(name, str):
        return False
    name = unicodedata.normalize("NFKC", name).strip().casefold()
    if not re.fullmatch(r"[^\W\d_]+(?:[ ·.'-][^\W\d_]+)*", name):
        return False
    key = re.sub(r"[ ·.'-]", "", name)
    return (len(set(key)) >= 2 and key not in {
        "ai", "bot", "auto", "admin", "editor", "reviewer", "system", "unknown", "none", "null", "na", "tbd", "todo",
        "pending", "placeholder", "张三", "李四", "王五", "编辑", "编辑部", "审核", "审核人", "审核员", "审稿人",
        "复核", "复核人", "审校人", "负责人", "姓名", "未填", "未指定", "匿名",
    } and not any(token in key for token in ("待", "某", "占位", "未核", "填写", "测试", "系统", "自动", "人工", "test", "xxx")))


def _publish_reviewed(path: Path, expected: dict) -> None:
    draft = json.loads(path.read_text(encoding="utf-8"))
    reviewed = _calendar_date(draft.get("reviewedOn"))
    cutoff = _calendar_date(expected.get("windowEnd"))
    reviewer = draft.get("reviewer")
    if (draft.get("status") != "approved" or not retained(draft) or "publicationBlock" in draft
            or not isinstance(reviewer, str) or not reviewer.strip() or not reviewed or not cutoff
            or not cutoff <= reviewed <= dt.datetime.now(CHINA).date()):
        raise ValueError("weekly brief requires dated editorial approval")
    digest = _issue_sha256(expected)
    if _issue_sha256(draft.get("issue")) != digest:
        raise ValueError("weekly evidence or text changed; review a new draft")
    # The CLI always supplies a versioned snapshot. Unversioned legacy in-memory callers
    # may export only outside this project, never to a project archive or from a staged draft.
    managed = ("sourceVersion" in expected or OUT_PATH.resolve().is_relative_to(ROOT.resolve())
               or path.resolve().parent == REVIEW_DIR.resolve() or "issueSha256" in draft or "approvedSha256" in draft)
    if managed:
        prepared = _calendar_date(draft.get("preparedOn"))
        if (not _named_reviewer(reviewer) or not expected.get("sourceVersion")
                or not prepared or not cutoff < prepared <= reviewed
                or any(draft.get(k, expected[k]) != expected[k] for k in (
                    "briefId", "windowStart", "windowEnd", "compiledDate", "sourceVersion"))
                or draft.get("referenceDate", expected["windowEnd"]) != expected["windowEnd"]
                or path.is_symlink() or path.resolve() != _review_path(expected, digest).resolve()
                or draft.get("issueSha256") != digest or draft.get("approvedSha256") != digest):
            raise ValueError("approval must identify the exact dated, versioned weekly draft and SHA-256")
    _check_complete(expected)
    archive = json.loads(OUT_PATH.read_text(encoding="utf-8"))
    if any(b["windowEnd"] >= expected["windowEnd"] or b["briefId"] == expected["briefId"] for b in archive["briefs"]):
        raise ValueError("refusing to overwrite an archived issue; use a separate documented correction")
    issue = {**expected, "reviewStatus": "approved", "reviewer": draft["reviewer"], "reviewedOn": reviewed.isoformat()}
    if managed:
        issue.update(approvedSha256=digest, preparedOn=draft["preparedOn"])
    archive["briefs"].insert(0, issue)
    archive.update(updatedAt=issue["windowEnd"], latestIssueId=issue["briefId"],
                   antiOmissionPendingCount=issue["calendarAntiOmissionChecklist"]["pendingCount"])
    temp = OUT_PATH.with_suffix(".json.tmp")
    temp.write_text(json.dumps(archive, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    temp.replace(OUT_PATH)


def main() -> None:
    parser = argparse.ArgumentParser(description="Prepare a weekly reference brief for editorial review.")
    parser.add_argument("--reference-date", help="YYYY-MM-DD; defaults to the latest closed Beijing digest day.")
    parser.add_argument("--deepseek-polish", action="store_true", help="Include optional, unpublished suggestions.")
    parser.add_argument("--publish-reviewed", type=Path, help="Explicitly promote a checked, approved weekly draft.")
    args = parser.parse_args()
    ref = _calendar_date(args.reference_date)
    if args.reference_date is not None and not ref:
        raise ValueError("weekly cutoff must be a real YYYY-MM-DD calendar date")
    if args.publish_reviewed:
        path = args.publish_reviewed
        if path.is_symlink() or path.resolve().parent != REVIEW_DIR.resolve():
            raise ValueError("select the original staged weekly review file")
        approved = json.loads(path.read_text(encoding="utf-8"))
        cutoff = _calendar_date(approved.get("issue", {}).get("windowEnd"))
        if not cutoff or (ref and ref != cutoff):
            raise ValueError("weekly review date does not match the requested issue")
        _publish_reviewed(path, compile_as_of(cutoff))
        print(f"[WEEKLY-BRIEF-OK] {cutoff} approved; prior editions retained")
        return
    today = dt.datetime.now(CHINA).date()
    if not ref:
        digest = json.loads((ROOT / "data/digest.json").read_text(encoding="utf-8"))
        ref = max((date for day in digest["days"] if (date := _calendar_date(day.get("date")))
                   and date < today and retained(day)), default=None)
        if not ref:
            print("[WEEKLY-BRIEF-HOLD] no closed digest day available")
            return
    try:
        issue = compile_as_of(ref)
    except MissingSnapshotError as exc:
        if args.reference_date:
            raise
        print(f"[WEEKLY-BRIEF-HOLD] {exc}")
        return
    fingerprint = _issue_sha256(issue)
    path = _review_path(issue, fingerprint)
    if path.exists():
        print(f"[WEEKLY-BRIEF-HOLD] retaining existing review: {path.name}")
        return
    draft = {"status": "pending", "reviewer": "", "reviewedOn": "", "preparedOn": today.isoformat(),
             "issueSha256": fingerprint, "approvedSha256": "", "issue": issue}
    try:
        _check_complete(issue)
    except ValueError as exc:
        # Missing coverage is review evidence, not a reason to publish a blank edition.
        draft["publicationBlock"] = str(exc)
        print(f"[WEEKLY-BRIEF-HOLD] {exc}")
    else:
        if args.deepseek_polish:
            os.environ["DEEPSEEK_BRIEF_POLISH"] = "1"
        suggestions = _maybe_polish_weekly_takeaways(issue["keyTakeaways"], ref.isoformat(),
                                                     issue["calendarAntiOmissionChecklist"]["pendingCount"])
        if suggestions != issue["keyTakeaways"]:
            draft["suggestedTakeaways"] = suggestions
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("x", encoding="utf-8") as f:
        f.write(json.dumps(draft, ensure_ascii=False, indent=2) + "\n")
    print(f"[WEEKLY-BRIEF-REVIEW] {path}; public archive unchanged")


if __name__ == "__main__":
    main()
