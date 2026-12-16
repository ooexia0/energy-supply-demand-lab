"""Offline editorial admissions and audit replay. All writes go to a new temp tree."""
import copy
import json
import sys
import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import auto_publish_verified as auto
import publish_policy_notes as manual_policy
import publish_views as manual_views


class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 12, 13, 18, tzinfo=tz)


def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False), encoding='utf-8')


class GateTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / 'data'
        self.review = self.data / 'review'
        redirect = patch.multiple(auto, DATA=self.data, REVIEW=self.review, datetime=Clock)
        redirect.start()
        self.addCleanup(redirect.stop)
        self.vpath = self.review / 'views/a.json'
        self.vout = self.data / 'views.json'
        self.ppath = self.review / 'policies/p.json'
        self.pout = self.data / 'policies.json'
        self.index = self.data / 'policy-text/index.json'
        self.dpath = self.review / 'digest/a.json'
        self.dout = self.data / 'digest.json'
        self.src = {'title': '迎峰度冬电力供需情况', 'publisher': '中国电力报',
                    'url': 'https://www.cpnn.com.cn/news/article.html', 'date': '2026-12-12 10:00'}
        self.quote = '冬季用电负荷受持续低温影响较大。'
        self.view = {'id': 'v', 'decision': 'pending', 'speaker': '测试机构', 'category': 'cn-official',
                     'kind': 'assessment', 'quoteCheck': 'exact', 'judgement': '冬季用电负荷受气温影响。',
                     'quote': self.quote, 'source': self.src, 'sourceId': 'c'}
        self.batch = {'status': 'pending', 'date': '2026-12-12', 'views': [self.view],
                      'candidates': [{**self.src, 'id': 'c', 'text': '原文：' + self.quote}]}
        self.digest = {'title': '迎峰度冬电力供需情况', 'summary': '持续低温天气可能推高区域用电负荷，需跟踪天气形势及供需变化。',
                       'sources': [self.src]}
        self.cat = {'id': 'p', 'title': '关于做好电力保供工作的通知', 'date': '2026-12-11',
                    'url': 'https://www.ndrc.gov.cn/zcfb/p.html', 'issuer': '国家发展改革委',
                    'sourceName': '国家发展改革委', 'reviewStatus': 'pending'}
        self.note = {'id': 'p', 'title': self.cat['title'], 'url': self.cat['url'], 'status': 'pending',
                     'highlights': [{'text': '监测供需变化。', 'quote': '加强电力供需监测', 'quoteFound': True},
                                    {'text': '落实保供责任。', 'quote': '落实电力保供责任', 'quoteFound': True}],
                     'impact': '关注迎峰度冬供需变化。',
                     'analysis': {'targets': ['电网企业'], 'newExpressions': [{'term': '电力保供', 'note': '明确责任'}],
                                  'macro': '宏观要求', 'micro': '责任划分', 'supplyDemandImpact': '供需影响'}}
        self.doc = {'status': 'full', 'pageVerified': True, 'url': self.cat['url'],
                    'paragraphs': ['加强电力供需监测。'],
                    'attachments': [{'url': 'https://www.ndrc.gov.cn/zcfb/p.pdf',
                                     'paragraphs': ['落实电力保供责任。']}]}
        write(self.vout, {'views': [], 'reports': ['原有报告']})
        write(self.pout, {'items': [self.cat]})
        write(self.index, {'documents': {'p': self.doc}})

    def test_only_pending_files_never_reopen_or_consume_manual_decisions(self):
        for override in ({'status': s} for s in ('approved', 'published', 'partial', 'rejected', 'withdrawn', 'quarantined', '')):
            self.assert_blocked_batch(override)
        for override in ({'decision': 'rejected'}, {'publishedAt': '2026-12-12'}, {'drop': True},
                         {'reviewStatus': 'quarantined'}, {'quarantineReason': '人工隔离'},
                         {'date': '2026-02-30'}, {'date': '2026-12-14'}, {'generatedAt': '2026-12-13T11:30:00Z'}):
            self.assert_blocked_batch(override)

    def assert_blocked_batch(self, override):
        with self.subTest(override=override):
            drafts = [(self.vpath, self.batch), (self.ppath, self.note),
                      (self.dpath, {'status': 'pending', 'date': '2026-12-12', 'items': [self.digest]})]
            for path, batch in drafts:
                write(path, {**batch, **override})
            self.assertEqual(auto.auto_publish_views()[0], 0)
            self.assertEqual(auto.auto_publish_policies()[0], 0)
            self.assertEqual(auto.auto_publish_digests()[0], 0)
            for path, batch in drafts:
                self.assertEqual(read(path), {**batch, **override})

    def test_view_rechecks_the_matching_candidate_not_a_boolean(self):
        for bad in ({'quoteCheck': q, 'verified': True} for q in ('missing', 'spliced', '', None)):
            self.assert_no_view(view=bad)
        for bad in ({'decision': 'rejected'}, {'drop': True}, {'status': 'withdrawn'},
                    {'quarantineReason': 'manual'}, {'sourceId': 'other'}, {'quote': '原文没有这句判断。'},
                    {'quote': '   '}, {'publishedAt': '2026-12-10'}, {'reviewStatus': 'rejected'}):
            self.assert_no_view(view=bad)
        for bad in ({'text': '不同的原文'}, {'quarantineReason': 'manual'}, {'id': 'other'},
                    {'url': 'https://www.cpnn.com.cn/other'}, {'title': '另一篇报道'}):
            self.assert_no_view(candidate=bad)
        for bad in ({'date': '2026-12-12坏日期'}, {'date': '2026-02-30'}, {'date': '2026-12-13'},
                    {'date': '2026-12-12T21:00:00Z'}, {'publisher': '国家能源局'},
                    {'url': 'https://www.cpnn.com.cn.evil.example/a'}, {'url': 'https://evil.example/cpnn.com.cn'},
                    {'url': 'https://www.cpnn.com.cn@evil.example/a'}, {'url': 'https://www.cpnn.com.cn/'},
                    {'url': 'https://[bad'}, {'decision': 'rejected'}, {'reviewStatus': 'quarantined'}):
            self.assert_no_view(source=bad, candidate=bad)
        for bad in ([], [self.batch['candidates'][0]] * 2):
            write(self.vpath, {**self.batch, 'candidates': bad})
            self.assertEqual(auto.auto_publish_views()[0], 0)

    def assert_no_view(self, view=None, source=None, candidate=None):
        with self.subTest(view=view, source=source, candidate=candidate):
            d = copy.deepcopy(self.batch)
            d['views'][0].update(view or {})
            d['views'][0]['source'].update(source or {})
            d['candidates'][0].update(candidate or {})
            write(self.vpath, d)
            self.assertEqual(auto.auto_publish_views()[0], 0)
            self.assertEqual(read(self.vpath), d)

    def test_partial_view_replay_keeps_unverified_rows_and_manual_route(self):
        hold = {**self.view, 'id': 'hold', 'quote': '这条仅待人工核实。', 'quoteCheck': 'missing', 'verified': True}
        reject = {**self.view, 'id': 'reject', 'decision': 'rejected'}
        repost = {**self.view, 'id': 'repost', 'source': {**self.src, 'url': 'https://news.qq.com/x'}}
        duplicate = {**self.view, 'id': 'dup', 'sourceId': 'd',
                     'source': {**self.src, 'url': self.src['url'] + '?utm_source=feed#test'}}
        self.batch['candidates'].append({**duplicate['source'], 'text': self.quote, 'id': 'd'})
        self.batch['views'] += [hold, reject, repost, duplicate]
        write(self.vpath, self.batch)
        self.assertEqual(auto.auto_publish_views(), (1, 1, 1))
        d = read(self.vpath)
        self.assertEqual(d['status'], 'partial')
        self.assertNotIn('publishedAt', d)
        self.assertEqual(d['views'][1:3], [hold, reject])
        self.assertEqual(d['views'][3]['quarantineReason'], 'secondary_repost_portal')
        self.assertTrue(d['views'][0]['autoPublication'])
        self.assertEqual(read(self.vout)['reports'], ['原有报告'])
        self.assertEqual(auto.auto_publish_views(), (0, 1, 0))
        self.assertEqual(read(self.vpath), d)
        self.assertEqual(manual_views.clean_view(hold)['quote'], hold['quote'])
        # The residual manual pass may skip only the exact row already present in this temp edition.
        d['status'] = 'approved'
        d['views'] = [d['views'][0], {**hold, 'decision': 'approved'}, reject]
        write(self.vpath, d)
        with patch.multiple(manual_views, VIEWS=self.vout, datetime=Clock), patch('builtins.print'):
            manual_views.main([self.vpath])
        self.assertEqual({v['id'] for v in read(self.vout)['views']}, {'v', 'hold'})

    def test_policy_requires_two_distinct_true_hits_in_catalogue_text(self):
        for override in ({'verified': True, 'quoteFound': x} for x in (False, None, 'true', 1)):
            self.assert_no_policy(highlight=override)
        for bad in ({'quote': ''}, {'quote': '原文没有的条款'}, {'quote': '加强 电力供需监测'},
                    {'text': '监测供需变化。'}, {'decision': 'rejected'}, {'quarantineReason': '隔离'}, {'drop': True}):
            self.assert_no_policy(highlight=bad)
        for bad in ({'reviewStatus': 'reviewed'}, {'reviewStatus': 'rejected'}, {'date': '2026-12-14'},
                    {'date': '2026-02-30'}, {'issuedDate': '2027-01-01'}, {'sourceName': '国家能源局'},
                    {'issuer': '国家能源局'}, {'quarantineReason': 'manual'}):
            self.assert_no_policy(cat=bad)
        for bad in ({'title': '另一篇政策'}, {'url': 'https://www.ndrc.gov.cn/other'}, {'analysis': {}},
                    {'analysis': {**self.note['analysis'], 'targets': [' ']}}):
            self.assert_no_policy(draft=bad)
        for bad in ({'url': 'https://www.ndrc.gov.cn/other'}, {'pageVerified': False}, {'attachments': []},
                    {'attachments': [{**self.doc['attachments'][0], 'url': 'https://evil.example/p.pdf'}]}):
            self.assert_no_policy(doc=bad)
        for url in ('https://www.ndrc.gov.cn.evil.example/p', 'https://www.nea.gov.cn/p', 'https://news.sohu.com/a'):
            self.assert_no_policy(cat={'url': url}, draft={'url': url}, doc={'url': url})
        self.assert_no_policy(cat={'issuer': '发文机关待复核'}, draft={'issuers': ['无据署名']})
        self.index.unlink()
        write(self.pout, {'items': [self.cat]})
        write(self.ppath, self.note)
        self.assertEqual(auto.auto_publish_policies(), (0, 0))

    def assert_no_policy(self, cat=None, draft=None, doc=None, highlight=None):
        with self.subTest(cat=cat, draft=draft, doc=doc, highlight=highlight):
            d = copy.deepcopy(self.note)
            d.update(draft or {})
            d['highlights'][1].update(highlight or {})
            write(self.ppath, d)
            write(self.index, {'documents': {'p': {**self.doc, **(doc or {})}}})
            write(self.pout, {'items': [{**self.cat, **(cat or {})}]})
            before = self.pout.read_bytes()
            self.assertEqual(auto.auto_publish_policies()[0], 0)
            self.assertEqual(self.pout.read_bytes(), before)
            self.assertEqual(read(self.ppath), d)

    def test_policy_partial_only_verified_highlights_and_no_duplicate(self):
        hold = {'text': '人工附件待核。', 'verified': True, 'quoteFound': False}
        self.note['highlights'].append(hold)
        write(self.ppath, self.note)
        write(self.ppath.with_name('q.json'), {**self.note, 'id': 'q'})
        write(self.pout, {'items': [self.cat, {**self.cat, 'id': 'q', 'url': self.cat['url'] + '#part'}]})
        write(self.index, {'documents': {'p': self.doc, 'q': self.doc}})
        self.assertEqual(auto.auto_publish_policies(), (1, 1))
        self.assertEqual(read(self.pout)['items'][0]['highlights'], ['监测供需变化。', '落实保供责任。'])
        d = read(self.ppath)
        self.assertEqual(d['status'], 'partial')
        self.assertNotIn('publishedAt', d)
        self.assertEqual(d['highlights'][-1], hold)
        self.assertEqual(auto.auto_publish_policies(), (0, 1))
        self.assertEqual(manual_policy.note(self.note, 'fixture')[0][-1], hold['text'])

    def test_digest_mismatched_domain_rejected_and_partial_item_receipt(self):
        bad = {**self.digest, 'title': '来源名称与原发域名不符', 'sources': [{**self.src, 'publisher': '国家能源局'}]}
        dup = {**self.digest, 'title': '相同报道换标题再次入库',
               'sources': [{**self.src, 'url': self.src['url'] + '?utm_medium=feed'}]}
        write(self.dpath, {'date': '2026-12-12', 'status': 'pending', 'items': [bad, self.digest, dup]})
        self.assertEqual(auto.auto_publish_digests(), (1, 1, 0))
        d = read(self.dpath)
        self.assertEqual(d['status'], 'partial')
        self.assertNotIn('publishedAt', d)
        self.assertEqual(d['items'][0], bad)
        self.assertTrue(d['items'][1]['autoPublication'])
        self.assertEqual(read(self.dout)['days'][0]['items'][0]['title'], self.digest['title'])

    def test_failed_catalogue_write_does_not_advance_candidate(self):
        write(self.vpath, self.batch)
        write(self.ppath, self.note)
        for dest, draft, run in ((self.vout, self.vpath, auto.auto_publish_views),
                                 (self.pout, self.ppath, auto.auto_publish_policies)):
            before = draft.read_bytes()
            real_write = Path.write_text
            def fail_output(path, *args, **kwargs):
                if path == dest:
                    raise OSError('fixture disk error')
                return real_write(path, *args, **kwargs)
            with patch.object(Path, 'write_text', fail_output), self.assertRaises(OSError):
                run()
            self.assertEqual(draft.read_bytes(), before)

    def test_real_december_view_batch_and_policy_copy(self):
        data = ROOT / 'data'
        batch = read(data / 'review/views/2026-12-12.json')
        self.assertEqual(len(batch['views']), 83)
        batch.pop('publishedAt')
        batch['status'] = 'pending'
        for v in batch['views']:
            if v.get('quarantineReason') == 'secondary_repost_portal':
                v.pop('quarantineReason')
            if v.get('decision') == 'approved':
                v['decision'] = 'pending'
        write(self.vpath, batch)
        self.assertEqual(auto.auto_publish_views(), (80, 80, 3))
        pid = 'auto-14db9a3d44e0456d'
        note = read(data / f'review/policies/{pid}.json')
        note.pop('publishedAt')
        note['status'] = 'pending'
        item = next(p for p in read(data / 'policies.json')['items'] if p['id'] == pid)
        for field in ('reviewedOn', 'analysis', 'highlights', 'impact', 'noteProcess'):
            item.pop(field, None)
        item.update(reviewStatus='pending', issuer='发文机关待复核')
        doc = read(data / 'policy-text/index.json')['documents'][pid]
        write(self.ppath, note)
        write(self.pout, {'items': [item]})
        write(self.index, {'documents': {pid: doc}})
        self.assertEqual(auto.auto_publish_policies(), (1, 1))
        self.assertEqual(len(read(self.pout)['items'][0]['highlights']), 3)
        self.assertEqual(auto.auto_publish_policies(), (0, 1))
        self.assertEqual(auto.auto_publish_views(), (0, 80, 0))

    def test_legacy_ledger_rollover_does_not_guess_human_or_automatic_status(self):
        p = self.review / 'spotcheck/weekly-spotcheck-latest.json'
        write(p, {'weekTag': '2026-W49', 'sampledViews': [{'id': 'old', 'comment': '原始记录'}]})
        p.with_suffix('.md').write_text('上期复核备注。', encoding='utf-8')
        write(self.vout, {'views': [self.view]})
        write(self.pout, {'items': [{**self.cat, 'id': day, 'reviewStatus': 'reviewed', 'reviewedOn': day,
                                    'noteProcess': 'DeepSeek深度起草，原文引语逐字核验自动发布'}
                                   for day in ('2026-12-06', '2026-12-07', '2026-12-14', '2026-02-30')]})
        auto.generate_weekly_spotcheck_ledger(0, 0)
        self.assertEqual(read(p)['sampledViews'], [])
        self.assertEqual([r['id'] for r in read(p)['population']['policies']], ['2026-12-07'])
        self.assertEqual(read(p)['sampledPolicies'][0]['quotes'], [])
        archived, = p.parent.glob('archive/2026-W49-*.json')
        self.assertEqual(read(archived)['sampledViews'][0]['comment'], '原始记录')
        self.assertEqual(archived.with_suffix('.md').read_text(encoding='utf-8'), '上期复核备注。')

    def test_audit_uses_seven_publication_days_and_preserves_reviews_and_evidence(self):
        # Publication time, not source date, controls the audit window.
        self.view['source']['date'] = self.batch['candidates'][0]['date'] = '2026-11-30'
        write(self.vpath, self.batch)
        write(self.ppath, self.note)
        write(self.dpath, {'status': 'pending', 'date': '2026-12-12', 'items': [self.digest]})
        self.assertEqual(auto.auto_publish_views()[0], 1)
        self.assertEqual(auto.auto_publish_digests()[0], 1)
        self.assertEqual(auto.auto_publish_policies()[0], 1)
        manual = {**self.cat, 'id': 'other', 'reviewStatus': 'reviewed', 'reviewedOn': '2026-12-12'}
        write(self.pout, {'items': read(self.pout)['items'] + [manual]})
        md = auto.generate_weekly_spotcheck_ledger(2, 1)
        path = md.with_suffix('.json')
        ledger = read(path)
        self.assertEqual((ledger['windowStart'], ledger['windowEnd']), ('2026-12-07', '2026-12-13'))
        self.assertEqual(ledger['recentPublishedCounts'], {'digest7d': 1, 'views7d': 1, 'policies7d': 1})
        for scope in ('digest', 'views', 'policies'):
            self.assertEqual(len(ledger['population'][scope]), ledger['recentPublishedCounts'][scope + '7d'])
        self.assertEqual(ledger['sampledViews'][0]['quote'], self.quote)
        self.assertEqual(ledger['sampledPolicies'][0]['quotes'], [h['quote'] for h in self.note['highlights']])
        self.assertEqual(ledger['sampledDigest'][0]['sources'], [self.src])
        ledger['reviewNotes'] = '请保留待复核意见'
        ledger['sampledViews'][0]['comment'] = '尚需对照原文'
        write(path, ledger)
        md.write_text(md.read_text(encoding='utf-8').replace('[ ]', '[x]', 1) + '\n待复核备注。\n', encoding='utf-8')
        old = path.read_bytes(), md.read_bytes()
        auto.generate_weekly_spotcheck_ledger(0, 0)
        self.assertEqual(read(path)['reviewNotes'], ledger['reviewNotes'])
        self.assertEqual(read(path)['sampledViews'][0]['comment'], '尚需对照原文')
        self.assertIn('[x]', md.read_text(encoding='utf-8'))
        self.assertIn('待复核备注。', md.read_text(encoding='utf-8'))
        write(self.vout, {'views': []})
        auto.generate_weekly_spotcheck_ledger(0, 0)
        self.assertEqual(read(path)['recentPublishedCounts']['views7d'], 0)
        self.assertTrue(any(p.read_bytes() == old[0] and p.with_suffix('.md').read_bytes() == old[1]
                            for p in path.parent.glob('archive/*.json')))
        snapshot = {p: p.read_bytes() for p in path.parent.rglob('*') if p.is_file()}
        auto.generate_weekly_spotcheck_ledger(0, 0)
        self.assertEqual(snapshot, {p: p.read_bytes() for p in path.parent.rglob('*') if p.is_file()})


if __name__ == '__main__':
    unittest.main()
