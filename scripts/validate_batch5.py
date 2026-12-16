#!/usr/bin/env python3
"""Strict automated validator for Batch 5 (11 Short-Term Reliability Reports & Weekly Reference Brief)."""
from __future__ import annotations

import json
import math
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from .build_batch5_assets import build_document
else:
    from build_batch5_assets import build_document

import generate_weekly_reference_brief as week

ROOT = Path(__file__).resolve().parents[1]
ST_PATH = ROOT / "data" / "short-term" / "short-term-reports.json"
WK_PATH = ROOT / "data" / "briefs" / "weekly-reference-briefs.json"

SECONDARY_REPOST_DOMAINS = {
    "finance.sina.com.cn",
    "news.sina.com.cn",
    "163.com",
    "www.163.com",
    "sohu.com",
    "www.sohu.com",
    "news.qq.com",
    "new.qq.com",
    "ifeng.com",
    "news.ifeng.com",
    "eastmoney.com",
    "wap.eastmoney.com",
    "cls.cn",
    "www.cls.cn",
    "36kr.com",
    "xueqiu.com",
    "toutiao.com",
    "baijiahao.baidu.com",
}


def fail(msg: str) -> None:
    print(f"[BATCH5-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def check_url(u: str, ctx: str) -> None:
    parts = urlsplit(u)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        fail(f"{ctx}: invalid URL '{u}'")
    host = parts.hostname.lower()
    if host in SECONDARY_REPOST_DOMAINS or any(host.endswith("." + d) for d in SECONDARY_REPOST_DOMAINS):
        fail(f"{ctx}: secondary repost portal prohibited: '{u}'")


def validate_short_term(doc: dict) -> None:
    """Recompute this issue from dated local evidence, never from report text.

    A matching number elsewhere in the file is not evidence for this object.
    Validate both machine-readable facts and their rendered wording, including
    the explicit limits on missing cells, computed estimates and causal claims.
    """
    expected = build_document()
    reports = doc.get('reports')
    if not isinstance(reports, list) or len(reports) != 11:
        raise ValueError('expected 11 short-term reports')
    if {k:v for k,v in doc.items() if k != 'reports'} != {k:v for k,v in expected.items() if k != 'reports'}:
        raise ValueError('short-term issue date, scope or catalogue metadata changed')
    if sum(r['track'] == 'domestic' for r in reports) != 9 or sum(r['track'] == 'international_quarterly' for r in reports) != 2:
        raise ValueError('short-term domestic / international split must be 9 / 2')
    for r, ref in zip(reports, expected['reports']):
        rid = ref['id']
        if r.get('id') != rid or r.keys() != ref.keys():
            raise ValueError(f'{rid}: report ID, order or field set changed')
        if len(r['keyMetrics']) != 4 or len(r['sections']) != 4 or len(r['sources']) < 2:
            raise ValueError(f'{rid}: expected four metrics, four sections and original references')
        for i, (item, fact) in enumerate(zip(r['keyMetrics'], ref['keyMetrics'])):
            value = item.get('amount')
            if item.get('kind') == 'missing':
                if value is not None or 'yoyPct' in item:
                    raise ValueError(f'{rid}: missing observation cannot be imputed')
            elif type(value) not in (float, int) or not math.isfinite(value):
                raise ValueError(f'{rid}: non-finite or non-numeric observation')
            if not item['sourceIds'] or not set(item['sourceIds']).issubset(r['evidenceSources']) or item != fact:
                raise ValueError(f'{rid}: metric {i+1} scope, period, kind, unit, value, label or source mismatch')
        for i, (section, original) in enumerate(zip(r['sections'], ref['sections'])):
            text = section['body']
            if not 110 <= len(text) <= 330 or len(text.split('。')[0]) < 14 or not section['heading']:
                raise ValueError(f'{rid}: section {i+1} outside short-report length or opening rules')
            if section != original:
                raise ValueError(f'{rid}: section {i+1} diverges from dated evidence or conditional interpretation')
        for key in ref.keys() - {'keyMetrics', 'sections'}:
            if r[key] != ref[key]:
                raise ValueError(f'{rid}: {key} differs from original references or dated correction')
    east, northwest = reports[7:9]
    if ('外来电' not in east['title'] or '外送' not in northwest['title'] or
            east['coreContradiction'] == northwest['coreContradiction']):
        raise ValueError('East China and Northwest must remain separate receiving and sending studies')


# The two corrected, pending legacy editions are not assumed to have a review
# signature. Their exact content is grandfathered, not the issue ID by itself.
PENDING_ARCHIVE = {
    'WEEKLY-2026-W49': '106a6801ef3ea3e1b1afc6e70fce85e60bf650005b5957011f0393f6846deb06',
    'WEEKLY-2026-W50': '4beb2d473b2d18e41d93575b25eb4c5847142a86746c18b5e8cf15d40e67360c',
}


def _week_evidence(issue, complete=True):
    uid = issue['briefId']
    end = week._calendar_date(issue['windowEnd'])
    start = week._calendar_date(issue['windowStart'])
    if not start or not end or start != end - week.dt.timedelta(days=6) or end.isoformat() != issue['compiledDate']:
        raise ValueError(f'{uid}: invalid weekly window')
    if complete:
        week._check_complete(issue)
        if (issue.get('historyStatus') != 'snapshot' or not re.fullmatch(r'[a-f0-9]{40}(?:[a-f0-9]{24})?', issue.get('sourceVersion', ''))):
            raise ValueError(f'{uid}: missing source snapshot')
    for field in ('curatedDynamics', 'pressAndAgencyViews', 'policyHighlights'):
        for row in issue[field]:
            date = week._calendar_date(row['date'])
            if (not date or not week._is_clean_url(row['url']) or not week._available(row, end)
                    or (field != 'policyHighlights' and date < start)):
                raise ValueError(f'{uid}: {field} outside window or missing source')
            if field == 'curatedDynamics':
                published = week._calendar_date(row['sourceDate'])
                if not published or published > date:
                    raise ValueError(f'{uid}: invalid original publication date')
            if field == 'policyHighlights':
                reviewed = week._calendar_date(row['reviewedOn'])
                if not reviewed or not date <= reviewed <= end:
                    raise ValueError(f'{uid}: policy review outside window')
    for row in issue['fuelAndHydroTable']:
        period = week._period_end(row['latestPeriod'])
        if not period or period > end or not week._available(row, end) or not row['sourceRef']:
            raise ValueError(f'{uid}: missing or later fuel evidence')
    cal = issue['calendarAntiOmissionChecklist']
    if not complete and (cal.get('snapshotAvailable') is not False or cal['items'] or issue['fuelAndHydroTable'] or issue['policyHighlights']):
        raise ValueError(f'{uid}: incomplete archive must not contain later additions')
    for item in cal['items']:
        a, _, b = item['expectedWindow'].partition(' 至 ')
        lo, hi = week._calendar_date(a), week._calendar_date(b)
        if (not lo or not hi or lo > hi or lo > end or not week._is_clean_url(item['officialUrl']) or
                not all(item.get(k) for k in ('id', 'title', 'org', 'latestConfirmedPeriod', 'inPlatformRoute'))):
            raise ValueError(f'{uid}: invalid planned release window or source')


def validate_new_week(issue):
    _week_evidence(issue)
    body = {k:v for k,v in issue.items() if k not in ('reviewStatus','reviewer','reviewedOn','preparedOn','approvedSha256')}
    cutoff, prepared, reviewed = (week._calendar_date(issue.get(k)) for k in ('windowEnd','preparedOn','reviewedOn'))
    if (issue.get('reviewStatus') != 'approved' or not week._named_reviewer(issue.get('reviewer'))
            or not prepared or not reviewed or not cutoff < prepared <= reviewed <= week.dt.datetime.now(week.CHINA).date()
            or 'publicationBlock' in issue or issue.get('approvedSha256') != week._issue_sha256(body)):
        raise ValueError(f"{issue['briefId']}: approval not bound to the archived text and source version")


def validate_weekly(doc):
    briefs = doc['briefs']
    ids = [x['briefId'] for x in briefs]
    if (not set(PENDING_ARCHIVE).issubset(ids) or len(set(ids)) != len(ids)
            or any(a['windowEnd'] <= b['windowEnd'] for a,b in zip(briefs,briefs[1:]))
            or doc['latestIssueId'] != ids[0] or doc['updatedAt'] != briefs[0]['windowEnd']
            or doc['antiOmissionPendingCount'] != briefs[0]['calendarAntiOmissionChecklist']['pendingCount']):
        raise ValueError('weekly index, retained editions or issue order inconsistent')
    for b in briefs:
        uid = b['briefId']
        if uid in PENDING_ARCHIVE:
            _week_evidence(b, complete=b.get('historyStatus')!='incomplete')
            if b['reviewStatus'] != 'pending' or week._issue_sha256(b) != PENDING_ARCHIVE[uid]:
                raise ValueError(f'{uid}: changed pending archive; document a separate correction')
        else:
            validate_new_week(b)


def main() -> None:
    if not ST_PATH.is_file():
        fail(f"missing {ST_PATH}")
    if not WK_PATH.is_file():
        fail(f"missing {WK_PATH}")

    st_doc = json.loads(ST_PATH.read_text(encoding="utf-8"))
    wk_doc = json.loads(WK_PATH.read_text(encoding="utf-8"))

    # 1. Validate the short-term issue independently of the weekly archive.
    try:
        validate_short_term(st_doc)
    except (ValueError, KeyError, IndexError, TypeError, AttributeError, OSError) as exc:
        fail(f'short-term evidence: {exc}')
    for report in st_doc['reports']:
        for src in report['sources']:
            check_url(src['url'], f"{report['id']}.sources")

    try:
        from weekly_reading import reading_notes
        validate_weekly(wk_doc)
        if reading_notes(wk_doc) != json.JSONDecoder().raw_decode(
                (ROOT/'data/snapshot.js').read_text('utf8').removeprefix('window.LabIntelData='))[0].get('weeklyReadingNotes'):
            raise ValueError('周报校读附注与预览不符，请重编快照')
    except (ValueError, KeyError, IndexError, TypeError, AttributeError) as exc:
        fail(f'weekly evidence: {exc}')
    wk_briefs = wk_doc['briefs']
    latest_wk = wk_briefs[0]
    rem_items = latest_wk['calendarAntiOmissionChecklist']['items']
    print(
        f"[BATCH5-VALID-OK] shortTermReports=11 (9 domestic [EastChina vs Northwest split] + 2 intl quarterly) | "
        f"weeklyBriefs={len(wk_briefs)} (latest={latest_wk['briefId']}, trailingAntiOmissionItems={len(rem_items)}, all weekly windows checked; historical issues remain pending)"
    )


if __name__ == "__main__":
    main()
