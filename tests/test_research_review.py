"""Offline preflight only. Never store a reviewer decision in the project."""
import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
import research_review as rr


class ReviewTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.pack = rr.inventory()
        cls.rows = {x['id']: x for x in cls.pack['items']}

    def test_current_review_ids_bound_sources_and_zero_automatic_signoffs(self):
        self.assertEqual(len(self.rows),len(self.pack['items']))
        self.assertGreaterEqual(len(self.rows),71)
        self.assertEqual(len([r for r in self.rows.values() if r['group']=='短期专报']),11)
        self.assertTrue(all(len(r['digest'])==64 and r['route'].startswith('#') and r['refs'] for r in self.rows.values()))
        self.assertEqual(len(rr.inspect(self.pack,[])['pending']), len(self.rows))
        self.assertFalse(rr.inspect(self.pack,[])['complete'])
        self.assertTrue(self.rows['WEEKLY-2026-W49']['block'])
        self.assertTrue(self.rows['MECH-07']['block'])

    def test_decisions_bind_exact_content_sources_and_separate_reviewers(self):
        row=self.rows['ST-CN-01']; pack={'items':[row]}
        d=dict(id=row['id'],digest=row['digest'],author='样本甲',reviewer='样本乙',
               reviewedOn=rr.today(),status='checked',note='仅测试记录格式，核对统计期与来源',
               checks={k:True for k in rr.CHECKS})
        self.assertTrue(rr.inspect(pack,[d])['complete'])
        for diff in [dict(author='样本乙'),dict(author=' 样本 乙 '),dict(reviewer=''),dict(reviewer='审核人'),
                     dict(note=' '),dict(reviewedOn='2099-01-01'),dict(reviewedOn='2022-01-02'),
                     dict(digest='0'*64),dict(checks={}),dict(checks={**d['checks'],'scope':1}),dict(status='returned')]:
            with self.subTest(diff=diff):self.assertFalse(rr.inspect(pack,[{**d,**diff}])['complete'])
        for records in ([d,d],[{**d,'id':'UNKNOWN'}]):
            with self.assertRaises(ValueError):rr.inspect(pack,records)
        missing=self.rows['WEEKLY-2026-W49']
        self.assertFalse(rr.inspect({'items':[missing]},[{**d,'id':missing['id'],'digest':missing['digest']}])['complete'])
        for field in ('body','evidence'):
            payload={'body':{'title':'初稿'},'evidence':['附件甲']};a=rr.fingerprint(**payload)
            payload[field]=['changed'];self.assertNotEqual(a,rr.fingerprint(**payload))

    def test_self_endorsement_is_not_a_decision(self):
        card=json.loads((ROOT/'data/trends/domain-trends.json').read_bytes())['cards'][0]
        rr.reject_self_approval(card)
        for bad in [{'reviewBadge':card['reviewBadge']+' · 人工终审通过'}, {'reviewStatus':'approved'},
                    {'approvedSha256':'a'*64}, {'toolbarStatusText':'已正式签发'}]:
            with self.subTest(bad=bad),self.assertRaises(ValueError):rr.reject_self_approval({**card,**bad})
