"""Closed-day weekly snapshots and approval binding, entirely in a temporary archive."""
import copy
import datetime as dt
import hashlib
import io
import json
import sys
import tempfile
import unittest
import zipfile
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import generate_weekly_reference_brief as weekly

END = '2024-03-07'
TODAY = '2024-03-10'
REV = 'a' * 40
URL = 'https://example.org/source'


def write(path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False), encoding='utf-8')


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def fingerprint(issue):
    return hashlib.sha256(json.dumps(issue, sort_keys=True).encode()).hexdigest()


class Clock(dt.datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2024, 3, 10, 8, tzinfo=tz)


class WeeklyArchiveTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.review = self.root / 'data/review/reconciliation/weekly'
        self.out = self.root / 'data/briefs/weekly-reference-briefs.json'
        write(self.out, {'briefs': [{'windowEnd': '2024-02-29', 'briefId': 'WEEKLY-2024-W09'}]})
        self.original = self.out.read_bytes()
        self.rev = REV
        self.commit = '2024-03-07T15:59:59+00:00'
        source = {'title': '原文样本', 'date': END, 'publisher': '样本机构', 'url': URL}
        self.item = {'title': '样本动态', 'summary': '摘要甲', 'sources': [source]}
        self.policy = {'id': 'p', 'title': '样本政策', 'date': '2024-03-01', 'url': URL,
                       'reviewStatus': 'reviewed', 'reviewedOn': END, 'analysis': {'macro': '解读甲'}}
        self.view = {'source': source, 'quote': '观点甲'}
        self.docs = {
            'digest.json': {'days': [{'date': END, 'items': [self.item]}]},
            'policies.json': {'items': [self.policy]},
            'views.json': {'views': [self.view]},
            'energy.json': {'series': []},
            'calendar/release-calendar.json': {'referenceDate': END, 'items': []},
        }
        self.csv = ('统计日期,指标代码,单位,数值,修订日期\n'
                    '2024-03-01,T5299188,天,12,2024-03-04\n')
        for mock in (patch.multiple(weekly, ROOT=self.root, OUT_PATH=self.out, REVIEW_DIR=self.review),
                     patch.object(weekly.dt, 'datetime', Clock),
                     patch.object(weekly, '_maybe_polish_weekly_takeaways', side_effect=lambda text, *_: text),
                     patch.object(weekly.subprocess, 'check_output', side_effect=self.git)):
            mock.start()
            self.addCleanup(mock.stop)

    def git(self, cmd, **kwargs):
        self.assertEqual(kwargs['cwd'], self.root)
        self.assertEqual(kwargs['env']['GIT_NO_LAZY_FETCH'], '1')
        if cmd[:2] == ['git', 'log']:
            self.assertIn('--first-parent', cmd)
            self.assertIn('--until=' + END + 'T23:59:59+08:00', cmd)
            self.assertIn('--format=%H %ct', cmd)
            return f'{self.rev} {int(dt.datetime.fromisoformat(self.commit).timestamp())}\n'.encode()
        self.assertEqual(cmd[:4], ['git', 'archive', '--format=zip', self.rev])
        series, snapshot = io.BytesIO(), io.BytesIO()
        with zipfile.ZipFile(series, 'w') as lab:
            lab.writestr('T5299188.csv', self.csv)
        with zipfile.ZipFile(snapshot, 'w') as data:
            for name, doc in self.docs.items():
                data.writestr('data/' + name, json.dumps(doc))
            data.writestr('data/lab-series/series.zip', series.getvalue())
        return snapshot.getvalue()

    def cli(self, *args):
        with patch.object(sys, 'argv', ['weekly', *map(str, args)]), redirect_stdout(io.StringIO()):
            weekly.main()

    def stage(self):
        self.cli('--reference-date', END)
        path, = self.review.glob('*.json')
        return path, read(path)

    def fixture(self):
        # Only a temporary test envelope; no review file from the repository is opened.
        path, draft = self.stage()
        draft.update(status='approved', reviewer='样本甲', reviewedOn=TODAY,
                     approvedSha256=fingerprint(draft['issue']))
        return path, draft

    def deny(self, path, draft, *args):
        write(path, draft)
        with self.assertRaises(ValueError):
            self.cli('--publish-reviewed', path, *args)
        self.assertEqual(self.out.read_bytes(), self.original)
        self.assertEqual(read(path), draft)

    def test_only_closed_canonical_cutoffs_and_same_day_commit(self):
        with patch.object(weekly.subprocess, 'check_output') as git:
            for ref in ('2024-02-30', '20240307', '2024-W10-4', TODAY, '2024-03-11'):
                with self.subTest(ref=ref), self.assertRaises(ValueError):
                    self.cli('--reference-date', ref)
            git.assert_not_called()
        for stamp in ('2024-03-06T15:59:59+00:00', '2024-03-07T16:00:00+00:00'):
            self.commit = stamp
            with self.subTest(stamp=stamp), self.assertRaises(weekly.MissingSnapshotError):
                self.cli('--reference-date', END)
        self.assertFalse(self.review.exists())

    def test_default_selects_latest_valid_closed_digest_date(self):
        write(self.root / 'data/digest.json', {'days': [{'date': d} for d in
              ('2024-03-11', TODAY, '2024-03-32', END, '2024-03-05')]})
        self.cli()
        path, = self.review.glob('*.json')
        self.assertEqual(read(path)['issue']['windowEnd'], END)
        self.assertEqual(self.out.read_bytes(), self.original)

    def test_missing_cutoff_digest_or_calendar_cannot_be_promoted(self):
        self.docs['digest.json']['days'][0]['date'] = '2024-03-06'
        with self.assertRaises(weekly.MissingSnapshotError):
            self.cli('--reference-date', END)
        self.docs['digest.json']['days'][0]['date'] = END
        self.docs['calendar/release-calendar.json']['referenceDate'] = '2024-03-06'
        path, draft = self.fixture()
        self.assertIn('publicationBlock', draft)
        del draft['publicationBlock']
        self.deny(path, draft)

    def test_revisions_are_filtered_before_selecting_same_source(self):
        late = '2024-03-07T16:00:00Z'  # 00:00 next day in Beijing
        self.csv += '2024-03-01,T5299188,天,99,2024-03-08\n'
        revised = copy.deepcopy(self.item)
        revised['summary'] = '摘要乙'
        revised['sources'][0]['modifiedAt'] = late
        self.docs['digest.json']['days'][0]['items'].insert(0, revised)
        self.docs['policies.json']['items'].insert(0, {**self.policy, 'analysis': {'macro': '解读乙', 'updatedAt': late}})
        self.docs['views.json']['views'].insert(0, {**self.view, 'quote': '观点乙', 'revisedOn': late})
        _, draft = self.stage()
        issue = draft['issue']
        self.assertEqual([i['summary'] for i in issue['curatedDynamics']], ['摘要甲'])
        self.assertEqual([p['supplyDemandTakeaway'] for p in issue['policyHighlights']], ['解读甲'])
        self.assertEqual([v['claim'] for v in issue['pressAndAgencyViews']], ['观点甲'])
        self.assertEqual(issue['fuelAndHydroTable'][0]['latestValue'], '12.0 天')

    def test_review_must_follow_publication_and_last_policy_edit(self):
        self.policy['reviewedOn'] = '2024-02-29'
        self.docs['policies.json']['items'].append({**self.policy, 'reviewedOn': '2024-03-05',
            'analysis': {'macro': '复核后改写', 'updatedAt': '2024-03-06'}})
        self.view['source'] = {**self.view['source'], 'updatedOn': '2024-02-30'}
        _, draft = self.stage()
        self.assertFalse(draft['issue']['policyHighlights'])
        self.assertFalse(draft['issue']['pressAndAgencyViews'])
        self.assertIn('publicationBlock', draft)

    def test_new_draft_is_unapproved_and_valid_bound_fixture_appends_once(self):
        path, draft = self.stage()
        digest = fingerprint(draft['issue'])
        self.assertEqual(draft['issue']['sourceVersion'], REV)
        self.assertEqual(draft['issueSha256'], digest)
        self.assertEqual(draft['approvedSha256'], '')
        self.assertEqual(draft['status'], 'pending')
        self.assertEqual(self.out.read_bytes(), self.original)
        path, draft = self.fixture()
        write(path, draft)
        self.cli('--publish-reviewed', path)
        saved = read(self.out)['briefs']
        self.assertEqual(saved[0]['approvedSha256'], digest)
        self.assertEqual(saved[1:], json.loads(self.original)['briefs'])
        self.original = self.out.read_bytes()
        self.deny(path, draft)

    def test_rejects_swapped_dates_wrong_or_missing_digest_and_placeholder_approval(self):
        path, draft = self.fixture()
        self.deny(path, draft, '--reference-date', '2024-03-06')
        for changes in ({'approvedSha256': ''}, {'approvedSha256': '0' * 64}, {'issueSha256': '1' * 64},
                        {'reviewedOn': END}, {'reviewedOn': '2024-03-09'}, {'reviewedOn': '2024-03-11'},
                        {'reviewedOn': '2024-02-30'}, {'compiledDate': '2024-03-06'}, {'referenceDate': '2024-03-08'},
                        {'reviewedOn': TODAY + 'T00:00:00'}, {'status': 'rejected'}, {'publicationBlock': 'hold'}):
            with self.subTest(changes=changes):
                self.deny(path, {**draft, **changes})
        for label in ('待填写', '复核人', '某某', '张三', 'tBd', 'X X X', 'ＡＩ', '测试', '测试复核', '编辑部',
                      '系统审核', '---', '未\u200b核', 123):
            with self.subTest(reviewer=label):
                self.deny(path, {**draft, 'reviewer': label})
        for key in ('compiledDate', 'windowStart', 'sourceVersion'):
            changed = copy.deepcopy(draft)
            changed['issue'].pop(key)
            with self.subTest(key=key):
                self.deny(path, changed)
        self.deny(path.with_name('renamed.json'), draft)

    def test_review_does_not_transfer_to_a_rewritten_source_or_new_revision(self):
        path, approved = self.fixture()
        self.item['summary'] = '同一原文改写后的摘要'
        self.deny(path, approved)
        self.cli('--reference-date', END)
        new_path, = set(self.review.glob('*.json')) - {path}
        replacement = read(new_path)
        replacement.update({k: approved[k] for k in ('status', 'reviewer', 'reviewedOn', 'approvedSha256')})
        self.deny(new_path, replacement)
        self.item['summary'] = '摘要甲'
        self.rev = 'b' * 40
        self.deny(path, approved)
        self.cli('--reference-date', END)
        version_path, = set(self.review.glob('*.json')) - {path, new_path}
        next_version = read(version_path)
        next_version.update({k: approved[k] for k in ('status', 'reviewer', 'reviewedOn', 'approvedSha256')})
        self.deny(version_path, next_version)


if __name__ == '__main__':
    unittest.main()
