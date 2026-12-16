"""Offline point-in-time and provenance regressions for R04."""
import copy
import datetime as dt
import json
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import generate_weekly_reference_brief as weekly

END = dt.date(2026, 12, 3)
URL = 'https://example.org/original'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')


class FixedTime(dt.datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 13, 12, tzinfo=tz)


class WeeklyTests(unittest.TestCase):
    def setUp(self):
        clock = patch.object(weekly.dt, 'datetime', FixedTime)
        clock.start()
        self.addCleanup(clock.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / 'data'
        self.source = {'title': '公开原文', 'date': str(END), 'publisher': '发布单位', 'url': URL}
        self.item = {'title': '本周能源电力动态', 'summary': '来源与日期完整的公开信息。', 'sources': [self.source]}
        self.day = {'date': str(END), 'items': [self.item]}
        self.policy = {'date': str(END), 'id': 'p', 'title': '已审政策', 'reviewStatus': 'reviewed',
                       'reviewedOn': str(END), 'url': URL, 'impact': '已审定的政策影响。'}
        self.view = {'source': self.source, 'speaker': '发言人', 'quote': '可追溯的观点。'}
        self.cal = {'id': 'CAL-01', 'title': '示例统计', 'org': '统计机构', 'frequency': '周',
                    'nextWindowStart': '2026-12-01', 'nextWindowEnd': '2026-12-04',
                    'windowStatus': 'in_window_pending', 'latestConfirmedPeriod': '2026-11',
                    'officialUrl': URL, 'inPlatformRoute': '#hotspot/calendar'}

    def fuel(self):
        energy = {'asOf': str(END), 'series': [{'id': 'intl-brent', 'unit': '美元/桶',
            'sourceName': '发布机构', 'sourceUrl': URL, 'points': [
                {'period': '2026-12', 'value': 999},
                {'period': '2026-11', 'value': 888, 'publishedAt': '2026-12-04'},
                {'period': '2026-11', 'value': 44, 'publishedAt': '2026-12-02'},
                {'period': '2026-10', 'value': 40}]}]}
        write(self.data / 'energy.json', energy)
        lab = self.data / 'lab-series'
        lab.mkdir(exist_ok=True)
        with zipfile.ZipFile(lab / 'test.zip', 'w') as z:
            z.writestr('T5299188.csv', '统计日期,数值,单位,指标代码,指标名称,原始来源\n'
                       '2026-12-04,22.4,天,T5299188,样本电厂,来源机构\n'
                       '2026-11-27,22.1,天,T5299188,样本电厂,来源机构\n'
                       '2026-11-20,21.1,天,T5299188,样本电厂,来源机构\n')
        return weekly._load_fuel_and_hydro_snapshot(END, self.data)

    def reminders(self, items=None, ref=str(END)):
        write(self.data / 'calendar/release-calendar.json', {
            'referenceDate': ref, 'updatedAt': ref, 'items': [self.cal] if items is None else items})
        return weekly._load_anti_omission_reminders(END, self.data)

    def compile(self, days=None, rows=None):
        return weekly._compile_issue(END, [self.day] if days is None else days, [self.policy], [self.view],
                                     self.fuel() if rows is None else rows, self.reminders())

    def test_ordered_observations_month_end_and_later_revision(self):
        rows = self.fuel()
        self.assertEqual([r['latestPeriod'] for r in rows], ['2026-11-27', '2026-11'])
        self.assertEqual(rows[0]['latestValue'], '22.1 天')
        self.assertIn('2026-11-20', rows[0]['changeNote'])
        self.assertEqual(float(rows[1]['latestValue'].split()[0]), 44)
        self.assertIn('10.0%', rows[1]['changeNote'])
        issue = self.compile(rows=rows)
        lead = json.dumps([issue['keyTakeaways'], issue['headlineMetrics']], ensure_ascii=False)
        self.assertIn('22.1', lead)
        self.assertNotIn('22.4', lead)
        self.assertNotIn('483.07', lead)
        for override in ({'latestPeriod': '2026-12-04'}, {'latestPeriod': '2026-12'},
                         {'versionDate': '2026-12-04'}, {'latestPeriod': 'invalid'}):
            with self.subTest(override=override), self.assertRaises(ValueError):
                self.compile(rows=[{**rows[0], **override}])

    def test_no_future_or_out_of_window_fallback_and_no_unsourced_items(self):
        self.item['sources'].insert(0, {**self.source, 'url': 'https://news.sohu.com/repost'})
        good = self.compile()['curatedDynamics'][0]
        self.assertEqual((good['source'], good['url']), ('发布单位', URL))
        for delta in (1, -7):
            self.assertFalse(self.compile(days=[{**self.day, 'date': str(END + dt.timedelta(days=delta))}])['curatedDynamics'])
        for bad in ({'sources': []}, {'sources': [{**self.source, 'url': ''}]},
                    {'sources': [{**self.source, 'date': '2026-12-04'}]},
                    {'sources': [{**self.source, 'url': 'https://finance.sina.cn/1'}]},
                    {'quarantineReason': 'manual'}, {'updatedAt': '2026-12-04'}):
            with self.subTest(bad=bad):
                day = {**self.day, 'items': [{**self.item, **bad}]}
                issue = self.compile(days=[day])
                self.assertFalse(issue['curatedDynamics'])
                self.assertNotIn(self.item['title'], ''.join(issue['keyTakeaways']))
        self.policy['reviewedOn'] = '2026-12-05'
        self.view['source']['publishedAt'] = '2026-12-04'
        issue = self.compile()
        self.assertFalse(issue['policyHighlights'])
        self.assertFalse(issue['pressAndAgencyViews'])

    def test_calendar_uses_actual_fields_and_never_backfills_a_newer_snapshot(self):
        upcoming = {**self.cal, 'id': 'future', 'nextWindowStart': '2026-12-04'}
        confirmed = {**self.cal, 'id': 'done', 'windowStatus': 'confirmed_current_cycle'}
        result = self.reminders([self.cal, upcoming, confirmed])
        self.assertEqual([i['expectedWindow'] for i in result], ['2026-12-01 至 2026-12-04'])
        self.assertIsNone(self.reminders(ref='2026-12-10'))
        self.assertEqual(self.reminders([]), [])
        for override in ({'nextWindowEnd': None}, {'nextWindowEnd': '2026-11-15'}, {'officialUrl': ''}):
            with self.subTest(override=override), self.assertRaises(ValueError):
                self.reminders([{**self.cal, **override}])

    def test_no_local_history_never_reads_current_data_as_a_substitute(self):
        with patch.object(weekly.subprocess, 'check_output', return_value=b''), \
                patch.object(weekly, '_compile_snapshot') as loader:
            with self.assertRaisesRegex(ValueError, 'no local snapshot'):
                weekly.compile_as_of(END)
            loader.assert_not_called()

    def test_default_stages_once_no_publication_or_reopening_a_rejection(self):
        issue = self.compile()
        out = self.data / 'briefs/weekly-reference-briefs.json'
        review = self.data / 'review/reconciliation/weekly'
        with patch.multiple(weekly, OUT_PATH=out, REVIEW_DIR=review), \
                patch.object(weekly, 'compile_as_of', return_value=issue), \
                patch.object(weekly, '_maybe_polish_weekly_takeaways', return_value=['建议稿']) as suggestion, \
                patch.object(sys, 'argv', ['test', '--reference-date', str(END)]):
            weekly.main()
            path, = review.glob('*.json')
            stored = read(path)
            self.assertEqual(stored['status'], 'pending')
            self.assertNotIn('建议稿', stored['issue']['keyTakeaways'])
            self.assertEqual(stored['suggestedTakeaways'], ['建议稿'])
            stored['status'] = 'rejected'
            write(path, stored)
            weekly.main()
            suggestion.assert_called_once()
            self.assertEqual(read(path), stored)
            self.assertFalse(out.exists())

    def test_unverified_or_modified_draft_cannot_replace_archive(self):
        issue = self.compile()
        draft = self.data / 'review/reconciliation/weekly/candidate.json'
        out = self.data / 'briefs/weekly-reference-briefs.json'
        original = {'schemaVersion': 1, 'briefs': [{'briefId': 'WEEKLY-2026-W48', 'windowEnd': '2026-11-26'}]}
        write(out, original)
        with patch.object(weekly, 'OUT_PATH', out):
            for status, mutation in [('pending', ''), ('rejected', ''), ('approved', 'link'), ('approved', 'swap')]:
                candidate = copy.deepcopy(issue)
                if mutation == 'link':
                    candidate['curatedDynamics'][0]['url'] = ''
                if mutation == 'swap':
                    a, b = candidate['fuelAndHydroTable']
                    a['latestValue'], b['latestValue'] = b['latestValue'], a['latestValue']
                write(draft, {'status': status, 'reviewer': '测试复核', 'reviewedOn': str(END), 'issue': candidate})
                with self.assertRaises(ValueError):
                    weekly._publish_reviewed(draft, issue)
                self.assertEqual(read(out), original)
            write(draft, {'status': 'approved', 'reviewer': '测试复核', 'reviewedOn': str(END), 'issue': issue})
            weekly._publish_reviewed(draft, issue)
            saved = read(out)
            self.assertEqual(saved['briefs'][1:], original['briefs'])
            self.assertEqual(saved['briefs'][0]['reviewStatus'], 'approved')

    def test_archives_keep_dates_sources_and_explicit_missing_history(self):
        doc = read(ROOT / 'data/briefs/weekly-reference-briefs.json')
        by_id = {b['briefId']: b for b in doc['briefs']}
        old, new = by_id['WEEKLY-2026-W49'], by_id['WEEKLY-2026-W50']
        self.assertEqual(old['windowEnd'], '2026-12-03')
        self.assertIn('历史版本不完整', old['periodTitle'])
        self.assertFalse(old['calendarAntiOmissionChecklist']['snapshotAvailable'])
        self.assertNotEqual(old['fuelAndHydroTable'], new['fuelAndHydroTable'])
        self.assertNotIn('22.4', ''.join(old['keyTakeaways']))
        self.assertIn('22.4', ''.join(new['keyTakeaways']))
        self.assertEqual(new['calendarAntiOmissionChecklist']['pendingCount'], 7)
        days = {d['date']: d['items'] for d in read(ROOT / 'data/digest.json')['days']}
        for issue in (old, new):
            self.assertNotIn('None', json.dumps(issue))
            self.assertTrue(issue['curatedDynamics'])
            for d in issue['curatedDynamics']:
                self.assertTrue(issue['windowStart'] <= d['date'] <= issue['windowEnd'])
                self.assertTrue(weekly._is_clean_url(d['url']))
                self.assertTrue(any(s['url'] == d['url'] and s['publisher'] == d['source']
                                    for item in days[d['date']] if item['title'] == d['title'] for s in item['sources']))
            for row in issue['fuelAndHydroTable']:
                self.assertLessEqual(row['latestPeriod'], issue['windowEnd'])
            for r in issue['calendarAntiOmissionChecklist']['items']:
                self.assertRegex(r['expectedWindow'], r'^\d{4}-\d{2}-\d{2} 至 \d{4}-\d{2}-\d{2}$')
                self.assertLessEqual(r['expectedWindow'][:10], issue['windowEnd'])


if __name__ == '__main__':
    unittest.main()
