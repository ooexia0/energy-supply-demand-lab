"""Monthly demand benchmarks, offline. Normal builds never issue forecasts.

Only `python scripts/forecast_replay.py --freeze` registers a new local batch,
for today (Beijing time), at most once per month. Keep the JSON: its `frozen`
entries are the dated originals, NOT reproducible from a later series revision.
"""
from __future__ import annotations

import argparse
import csv
import hashlib
import io
import json
import math
import zipfile
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

DATA = Path(__file__).resolve().parents[1] / 'data'
SOURCE = DATA / 'lab-series/batch-3-02.zip'
OUTPUT = DATA / 'forecast/monthly-replay.json'
REGIONS = {'gd': ('S5108119', '中国:广东:用电量'), 'hn': ('M6310014', '海南:全社会用电量:当月值')}
LEADS = (1, 3, 6, 12)
METHODS = ('same', 'trend')
# Independent anchors for the existing two 2026-12-13 batches. A valid hash
# chain alone does not prevent replacing or deleting the entire chain.
FIRST_BATCH = {
    'gd': '2ad199d6749a1fd950da0c2ab4c93ffa63de7bb6cdb635cc3639607affaf2900',
    'hn': 'bf7bfe0510ebe2df34da7c96e85f31383dbbf9b582f8a838ce398e943e297220',
}
MODEL = 'seasonal-6pair-v1'
START = '2016-01'  # first full year with a six-pair history for both provinces at 12 months
LAG, CAL_MONTHS, LEVEL = 2, 60, 90


def today():
    return datetime.now(timezone(timedelta(hours=8))).date().isoformat()


def shift(month, n):
    y, m = divmod(int(month[:4]) * 12 + int(month[5:7]) - 1 + n, 12)
    return f'{y:04}-{m+1:02}'


def digest(obj):
    raw = json.dumps(obj, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(',', ':'))
    return hashlib.sha256(raw.encode()).hexdigest()


def read_series(code):
    """Statistical dates are not publication dates. Never fill holes from a different series."""
    with zipfile.ZipFile(SOURCE) as archive:
        text = archive.read(code + '.csv').decode('utf-8-sig')
    result = {}
    for row in csv.DictReader(io.StringIO(text)):
        d = date.fromisoformat(row['统计日期'])
        ym = d.isoformat()[:7]
        if ((d + timedelta(days=1)).day != 1 or ym in result or row['单位'] != '万千瓦时'
                or row['指标代码'] != code or (code, row['指标名称']) not in REGIONS.values()):
            raise ValueError(f'{code}: duplicate month or invalid series metadata at {ym}')
        raw = row['数值'].strip()
        value = float(Decimal(raw).scaleb(-4)) if raw else None
        if value is not None and (not math.isfinite(value) or value < 0):
            raise ValueError(f'{code}: invalid observation at {ym}')
        result[ym] = value
    return result


def cycles(rows):
    """Count disjoint complete March–February cycles, including the whole following winter."""
    months = {r['target'] for r in rows}
    return sum(all(shift(m, i) in months for i in range(12)) for m in months if m.endswith('-03'))


def comparable(row):
    return all(row[k] is not None for k in ('actual', *METHODS))


def point(values, issued, lead, previous=()):
    """Use a fixed two-month embargo, even when an older period is present in today's file."""
    if lead not in LEADS:
        raise ValueError('Unsupported lead')
    origin = date.fromisoformat(issued).isoformat()[:7]
    cutoff, target = shift(origin, -LAG), shift(origin, lead)
    visible = {ym: x for ym, x in values.items() if ym <= cutoff and x is not None}
    # At +12, last year's target month is the issue month itself: unavailable.
    years = 2 if lead == 12 else 1
    base_month = shift(target, -12 * years)
    same = visible.get(base_month)
    lo = shift(cutoff, -11)
    pairs = sorted(m for m in visible if m >= lo and shift(m, -12) in visible)[-6:]
    num = round(math.fsum(visible[m] for m in pairs), 8)
    den = round(math.fsum(visible[shift(m, -12)] for m in pairs), 8)
    trend = None
    if same is not None and len(pairs) == 6 and den > 0:
        trend = round(same * (num / den) ** years, 8)
    row = dict(issued=issued, lead=lead, target=target, cutoff=cutoff, lastInput=max(visible, default=None),
               baseMonth=base_month, same=same, pairs=pairs, recent=num if pairs else None,
               prior=den if pairs else None, trend=trend, bounds=None)
    # Only errors already knowable on this issue date, same lead and same evidence class.
    first = shift(cutoff, 1 - CAL_MONTHS)
    prior = [r for r in previous if r['lead'] == lead and first <= r['target'] <= cutoff
             and comparable(r) and r.get('observedOn', issued) <= issued]
    row.update(calibrationN=len(prior), calibrationCycles=cycles(prior))
    if trend is not None and len(prior) >= 24 and row['calibrationCycles'] >= 2:
        rank = math.ceil((len(prior) + 1) * LEVEL / 100)
        row['bounds'] = {}
        for key in METHODS:
            radius = sorted(abs(r[key] - r['actual']) for r in prior)[rank - 1]
            row['bounds'][key] = [max(0, round(row[key] - radius, 8)), round(row[key] + radius, 8)]
    return row


def attach_actual(row, actual, waiting=False):
    status = ('no_base' if row['same'] is None else 'no_trend' if row['trend'] is None else
              'scored' if actual is not None else 'pending' if waiting else 'missing')
    return {**row, 'actual': actual, 'status': status}


def backtest(values, lead, end):
    """Pseudo-out-of-sample only. Day 13 and the lag are design assumptions, not release metadata."""
    rows = []
    target = START
    while target <= end:
        issued = shift(target, -lead) + '-13'
        prediction = point(values, issued, lead, rows)
        rows.append(attach_actual(prediction, values.get(target)))
        target = shift(target, 1)
    return rows


def summarize(rows):
    valid = [r for r in rows if comparable(r)]
    # Select the actual summer peak only after all four observations are present, never when fitting.
    actual = {r['target']: r['actual'] for r in rows if r['actual'] is not None}
    peaks = set()
    for year in {ym[:4] for ym in actual}:
        summer = [year + f'-{m:02}' for m in range(6, 10)]
        if all(ym in actual for ym in summer):
            peaks.add(max(summer, key=actual.get))
    peak = [r for r in valid if r['target'] in peaks]
    intervals = [r for r in valid if r['bounds']]
    n_cycles, i_cycles = cycles(valid), cycles(intervals)
    enough = len(intervals) >= 24 and i_cycles >= 2
    waiting = sum(r.get('awaitingActual', False) for r in rows)
    s = dict(valid=len(valid), excluded=len(rows) - len(valid), missingActual=len(rows) - len(actual) - waiting,
             awaitingActual=waiting,
             cycles=n_cycles, qualified=len(valid) >= 24 and n_cycles >= 2,
             peakCount=len(peak), peakMonths=[r['target'] for r in peak],
             intervalN=len(intervals), intervalCycles=i_cycles, intervalQualified=enough)
    total = math.fsum(r['actual'] for r in valid)
    for key in METHODS:
        errors = [r[key] - r['actual'] for r in valid]
        s[key] = dict(
            wapePct=round(100 * math.fsum(map(abs, errors)) / total, 6) if total else None,
            biasPct=round(100 * math.fsum(errors) / total, 6) if total else None,
            peakMae=round(math.fsum(abs(r[key] - r['actual']) for r in peak) / len(peak), 6) if peak else None,
            coveragePct=None, meanWidth=None)
        if enough:
            hits = sum(r['bounds'][key][0] <= r['actual'] <= r['bounds'][key][1] for r in intervals)
            width = math.fsum(r['bounds'][key][1] - r['bounds'][key][0] for r in intervals)
            s[key].update(coveragePct=round(100 * hits / len(intervals), 6), meanWidth=round(width / len(intervals), 6))
    return s


def report(rows):
    return dict(rows=rows, summary=[dict(lead=h, **summarize([r for r in rows if r['lead'] == h])) for h in LEADS])


def tracking(batches):
    """Follow up only against the FIRST later local archive containing the outcome, not live data."""
    rows = []
    for i, batch in enumerate(batches):
        for forecast in batch['forecasts']:
            target = forecast['target']
            observation = next((b for b in batches[i + 1:] if b['values'].get(target) is not None), None)
            outcome = observation['values'][target] if observation else None
            waiting = target > shift(batches[-1]['issued'][:7], -LAG)
            rows.append(dict(attach_actual(forecast, outcome, waiting), batch=batch['sha256'],
                             awaitingActual=waiting, observedOn=observation['issued'] if observation else None))
    return report(rows)


def append_batch(batches, values, issued, code):
    if date.fromisoformat(issued).isoformat()!=issued:
        raise ValueError(f'{code}: invalid issue date')
    for month, value in values.items():
        if (date.fromisoformat(month+'-01').isoformat()[:7]!=month or
                (value is not None and (type(value) not in (float,int) or not math.isfinite(value) or value<0))):
            raise ValueError(f'{code}: invalid frozen input at {month}')
    if batches and issued[:7] <= batches[-1]['issued'][:7]:
        raise ValueError('A frozen month cannot be replaced or backdated')
    cutoff = shift(issued[:7], -LAG)
    visible = {k: v for k, v in values.items() if k <= cutoff}
    batch = dict(code=code, issued=issued, model=MODEL, values=visible, forecasts=[],
                 previous=batches[-1]['sha256'] if batches else None)
    # A newly captured outcome may calibrate a new forecast, never an existing one.
    prior = tracking([*batches, batch])['rows']
    batch['forecasts'] = [point(visible, issued, h, prior) for h in LEADS]
    batch['sha256'] = digest(batch)
    batches.append(batch)


def validate_batches(batches, code):
    verified = []
    for batch in batches:
        if batch['issued'] > today():
            raise ValueError(f'{code}: future issue date')
        append_batch(verified, batch['values'], batch['issued'], code)
        if batch != verified[-1]:
            raise ValueError(f"{code}: changed inputs, forecast or digest at {batch['issued']}")


def check_registry(regions):
    if set(regions) != set(REGIONS):
        raise ValueError('Frozen regional registry incomplete')
    dates = set()
    for rid, (code, _) in REGIONS.items():
        reg = regions[rid]
        batches = reg['frozen']
        if reg['code'] != code or not batches or batches[0]['sha256'] != FIRST_BATCH[rid]:
            raise ValueError(f'{rid}: missing or changed first local batch or source ID')
        validate_batches(batches, code)
        dates.add(tuple(b['issued'] for b in batches))
        if digest(reg['registered']) != digest(tracking(batches)):
            raise ValueError(f'{rid}: recorded outcomes or scores differ from dated archives')
    if len(dates) != 1:
        raise ValueError('Issue dates differ across the two local series')


def calculate(old, as_of, freeze=False):
    payload = dict(model=MODEL, unit='亿千瓦时', start=START, lag=LAG, level=LEVEL,
                   calibrationMonths=CAL_MONTHS, source='data/lab-series/batch-3-02.zip', regions={})
    for rid, (code, _) in REGIONS.items():
        frozen = list(old[rid]['frozen']) if old is not None else []
        cutoff = shift(as_of[:7], -LAG)
        values = {k: v for k, v in read_series(code).items() if k <= cutoff}
        end = max(k for k, v in values.items() if v is not None)
        if freeze:
            append_batch(frozen, values, as_of, code)
        pseudo = report([row for h in LEADS for row in backtest(values, h, end)])
        pseudo.update(eligibleForExAnte=False, end=end, values=values, sha256=digest(values))
        payload['regions'][rid] = dict(code=code, frozen=frozen, registered=tracking(frozen), pseudo=pseudo)
    return payload


def validate_replay(payload):
    """Replay actuals from earliest eligible archives and pseudo outcomes from current inputs. No writes."""
    check_registry(payload['regions'])
    expected = calculate(payload['regions'], today())
    if digest(expected) != digest(payload):
        raise ValueError('Monthly benchmark data, units, cutoff, methods or retrospective scores differ from source')
    return {rid: {status:sum(row['status']==status for row in reg['registered']['rows'])
                  for status in ('scored','pending','missing','no_base','no_trend')}
            for rid,reg in payload['regions'].items()}


def build_monthly_replay(path=OUTPUT, *, freeze=False):
    """Rebuild only the pseudo panel; require existing dated records before changing the real ledger."""
    old = json.loads(path.read_text('utf-8'))['regions'] if path.is_file() else None
    if path.resolve()==OUTPUT.resolve() and old is None:
        raise ValueError('Missing frozen ledger; restore the existing file instead of recreating history')
    if old is not None and (path.resolve()==OUTPUT.resolve() or any(r.get('frozen') or r['registered']['rows'] for r in old.values())):
        check_registry(old)
    payload = calculate(old, today(), freeze)
    text = json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False) + '\n'
    # One dated row per line so a newly added month is reviewable in version control.
    text = text.replace('},{"issued":', '},\n{"issued":')
    if not path.is_file() or path.read_bytes() != text.encode('utf-8'):
        temp = path.with_suffix('.json.tmp')
        temp.write_bytes(text.encode('utf-8'))
        temp.replace(path)
    return payload


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--freeze', action='store_true', help='Register a new batch for today; not for routine builds')
    result = build_monthly_replay(freeze=parser.parse_args().freeze)
    for rid, region in result['regions'].items():
        print(rid, 'registered:', len(region['frozen']), 'pseudo N:', [s['valid'] for s in region['pseudo']['summary']])
