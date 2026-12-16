"""Read-only, version-bound addenda. Never rewrite a historical edition or fetch a later view."""
import json
from pathlib import Path

if __package__:
    from . import generate_weekly_reference_brief as weekly
else:
    import generate_weekly_reference_brief as weekly

BRIEFS = Path(__file__).resolve().parents[1] / 'data/briefs'
# Compiled from the last local first-parent revision on 2026-12-10 (Beijing).
# The hash pins an extract, not an editorial signature. CI need not have full history.
ADDITIONS = {'WEEKLY-2026-W50': 'd54c7775fa58487072c95fc0fc01caba5e9b68ed30fbb30f49dd43da5bb6913f'}


def reading_notes(archive=None, notes=None):
    if archive is None:
        archive = json.loads((BRIEFS/'weekly-reference-briefs.json').read_bytes())
    if notes is None:
        notes = json.loads((BRIEFS/'weekly-reading-notes.json').read_bytes())
    if len(notes) != len(ADDITIONS) or {n['briefId'] for n in notes} != ADDITIONS.keys():
        raise ValueError('周报校读附注重复或缺失')
    for n in notes:
        uid = n['briefId']
        issue, = [b for b in archive['briefs'] if b['briefId'] == uid]
        row, = [v for v in issue['pressAndAgencyViews'] if v['url'] == n['url']]
        if (weekly._issue_sha256(n) != ADDITIONS[uid] or issue['historyStatus'] != 'snapshot'
                or issue['sourceVersion'] != n['sourceVersion'] or n['reviewStatus'] != 'pending'
                or not issue['windowStart'] <= n['publication'] <= issue['windowEnd'] < n['editedOn']
                or row != dict(date=n['publication'], publisher=n['publisher'], speakerOrTitle=n['speaker'],
                               claim=n['original'], url=n['url']) or not n['claim'].startswith(row['claim'][:-1])):
            raise ValueError(uid + ': 校读附注、原刊或截止日来源版本不符')
    return notes


def replay(archive, notes):
    """Compare the five evidence groups without demanding post-cutoff Git history in CI."""
    rows = []
    for issue in archive['briefs']:
        uid = issue['briefId']
        try:
            ref = weekly.compile_as_of(weekly.dt.date.fromisoformat(issue['windowEnd']))
        except weekly.MissingSnapshotError as exc:
            rows.append(dict(id=uid, status='missing', reason=str(exc)))
            continue
        if ref['sourceVersion'] != issue.get('sourceVersion'):
            raise ValueError(uid + ': 截止日版本不同，不能复用附注')
        views = [dict(v) for v in issue['pressAndAgencyViews']]
        for n in notes:
            if n['briefId'] == uid:
                item, = [v for v in views if v['url'] == n['url'] and v['claim'] == n['original']]
                item['claim'] = n['claim']
        corrected = {**issue, 'pressAndAgencyViews': views}
        fields = ['curatedDynamics', 'policyHighlights', 'pressAndAgencyViews', 'fuelAndHydroTable',
                  'calendarAntiOmissionChecklist']
        mismatch = [k for k in fields if corrected[k] != ref[k]]
        if mismatch:
            raise ValueError(f'{uid} 截止日资料差异：{mismatch}')
        rows.append(dict(id=uid, status='compared', version=ref['sourceVersion'],
                         originalDifferences=[k for k in fields if issue[k] != ref[k]],
                         counts={k: len(ref[k]['items'] if k == fields[-1] else ref[k]) for k in fields}))
    return rows
