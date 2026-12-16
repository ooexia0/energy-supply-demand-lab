"""Offline regression tests for editorial gate A03 (never run production publishers)."""
import copy
from datetime import datetime
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import auto_publish_verified as auto
import publish_digest as manual

DAY = '2026-12-12'
DRAFT = ROOT / f'data/review/digest/{DAY}.json'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


class FixedTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 13, 12, tzinfo=tz)


class DigestTests(unittest.TestCase):
    def setUp(self):
        for module in (manual, auto):
            clock = patch.object(module, 'datetime', FixedTime)
            clock.start()
            self.addCleanup(clock.stop)
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name)
        self.draft_path = self.data / f'review/digest/{DAY}.json'
        self.draft_path.parent.mkdir(parents=True)
        self.digest = self.data / 'digest.json'
        self.hotspots = self.data / 'hotspots.json'
        self.hotspots.write_text('{"topics": []}', encoding='utf-8')
        self.draft = read(DRAFT)
        self.draft['status'] = 'pending'
        self.draft.pop('publishedAt')
        for item in self.draft['items']:
            item.pop('quarantineReason', None)

    def write_copy(self):
        self.draft_path.write_text(json.dumps(self.draft, ensure_ascii=False), encoding='utf-8')

    def run_auto(self):
        with patch.multiple(auto, DATA=self.data, REVIEW=self.data / 'review'):
            return auto.auto_publish_digests()

    def run_manual(self):
        with patch.object(manual, 'DIGEST', self.digest), patch.object(sys, 'argv', ['manual', str(self.draft_path)]):
            manual.main()

    def test_nine_candidates_four_accepted_and_replay_safe(self):
        self.assertEqual(len(self.draft['items']), 9)
        self.write_copy()
        self.assertEqual(self.run_auto(), (4, 4, 5))
        day = read(self.digest)['days'][0]
        expected = '；'.join(i['title'] for i in day['items']) + '。'
        self.assertEqual(day['overviewBrief'], expected)
        self.assertEqual(read(self.hotspots)['dailyOverview'], {'brief': expected, 'date': DAY, 'itemCount': 4})
        self.assertNotEqual(expected, self.draft['overviewBrief'])
        for phrase in ('秦皇岛', '广东新能源', '江西', '3.7%', '旺季回调'):
            self.assertNotIn(phrase, expected)
        published = next(d for d in read(ROOT / 'data/digest.json')['days'] if d['date'] == DAY)
        self.assertEqual(day['items'], published['items'])
        self.assertEqual(published['overviewBrief'], expected)
        self.assertEqual(sum(bool(i.get('quarantineReason')) for i in read(self.draft_path)['items']), 5)
        originals = [p.read_bytes() for p in (self.digest, self.draft_path, self.hotspots)]
        self.assertEqual(self.run_auto()[0], 0)
        self.assertEqual(originals, [p.read_bytes() for p in (self.digest, self.draft_path, self.hotspots)])

    def test_no_reopening_reviewed_or_rejected_files(self):
        for status in ('published', 'rejected', 'approved', 'withdrawn', ''):
            with self.subTest(status=status):
                self.draft['status'] = status
                self.write_copy()
                before = self.draft_path.read_bytes()
                self.assertEqual(self.run_auto()[0], 0)
                self.assertEqual(self.draft_path.read_bytes(), before)
                self.assertFalse(self.digest.exists())

    def test_empty_links_drops_quarantine_rejections_and_late_sources(self):
        items = self.draft['items']
        items[0]['drop'] = True
        items[1]['decision'] = 'rejected'
        items[4]['quarantineReason'] = 'needs_manual_check'
        for s in items[8]['sources']:
            s['url'] = ''
        self.write_copy()
        self.assertEqual(self.run_auto()[0], 0)
        self.assertFalse(self.digest.exists())
        self.assertEqual(read(self.draft_path)['status'], 'pending')
        for invalid in ({'url': ''}, {'publisher': ' '}, {'date': ''}, {'date': '2026-02-30'},
                        {'date': '2026-12-13'}, {'updatedAt': '2026-12-12T17:00:00Z'},
                        {'url': 'https://news.google.com/rss/1'}, {'url': 'https://sub.sohu.com/1'},
                        {'url': 'https://[bad'}, {'url': 'https://un trusted/article'}):
            with self.subTest(invalid=invalid):
                it = copy.deepcopy(read(DRAFT)['items'][0])
                it['sources'] = [{**it['sources'][0], **invalid}]
                self.assertEqual(manual.build_overview_brief([it], DAY), '')

    def test_manual_requires_approval_uses_only_retained_items_and_preserves_fields(self):
        self.draft = read(DRAFT)
        self.write_copy()
        with self.assertRaises(SystemExit):
            self.run_manual()
        self.draft['status'] = 'approved'
        self.draft['items'][0]['drop'] = True
        self.draft['items'][1]['decision'] = 'rejected'
        self.draft['items'][4]['projectStage'] = '规划核准'
        self.write_copy()
        self.run_manual()
        day = read(self.digest)['days'][0]
        self.assertEqual(len(day['items']), 2)
        self.assertEqual(day['overviewBrief'], '；'.join(i['title'] for i in day['items']) + '。')
        self.assertEqual(day['items'][0]['projectStage'], '规划核准')
        self.assertEqual(day['items'][0]['region'], '全国')
        self.assertTrue(all(auto.valid_pub_url(s['url'], s['publisher']) for i in day['items'] for s in i['sources']))

    def test_reviewed_supplement_does_not_delete_existing_evidence(self):
        prior = copy.deepcopy(self.draft['items'][0])
        prior['editorialNote'] = '原审记录'
        day = {'date': DAY, 'items': [prior], 'process': '原审记录'}
        self.digest.write_text(json.dumps({'schemaVersion': 1, 'days': [day]}), encoding='utf-8')
        self.draft.update(status='approved', items=self.draft['items'][-1:])
        self.write_copy()
        self.run_manual()
        updated = read(self.digest)['days'][0]
        self.assertEqual(updated['items'][0], prior)
        self.assertEqual(len(updated['items']), 2)
        self.assertEqual(updated['process'], day['process'])

    def test_future_issue_never_published(self):
        self.draft['date'] = '2026-12-14'
        self.write_copy()
        self.assertEqual(self.run_auto(), (0, 0, 0))
        self.draft['status'] = 'approved'
        self.write_copy()
        with self.assertRaises(SystemExit):
            self.run_manual()
        self.assertFalse(self.digest.exists())

    def test_manual_fails_closed_before_writing(self):
        self.draft['status'] = 'approved'
        self.draft['items'] = self.draft['items'][:1]
        for url in ('', 'https://finance.sina.com.cn/1', 'https://news.yahoo.com/news/1'):
            with self.subTest(url=url):
                for s in self.draft['items'][0]['sources']:
                    s['url'] = url
                self.write_copy()
                with self.assertRaises(SystemExit):
                    self.run_manual()
                self.assertFalse(self.digest.exists())
                self.assertEqual(read(self.draft_path)['status'], 'approved')


if __name__ == '__main__':
    unittest.main()
