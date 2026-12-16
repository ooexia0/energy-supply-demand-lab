"""Offline issue replay. No report, review queue or upstream table is modified."""
import json
import tempfile
import unittest
from copy import deepcopy
from pathlib import Path

from scripts import build_batch5_assets as build
from scripts import short_term_evidence as evidence
from scripts.validate_batch5 import validate_short_term


class ShortTermEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.anchors = evidence.load_anchors()
        cls.doc = build.build_document(cls.anchors)

    def test_offline_replay_and_local_issue_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / 'issue.json'
            build.write_document(self.doc, out)
            replay = json.loads(out.read_text('utf8'))
        self.assertEqual(replay, json.loads(build.OUT_PATH.read_text('utf8')))
        validate_short_term(replay)
        self.assertEqual(len(replay['reports']), 11)
        for report in replay['reports']:
            self.assertEqual(report['updatedDate'], '2026-12-10')
            self.assertEqual(report['correction']['status'], '待人工复核')
            self.assertEqual(report['correction']['date'], '2026-12-13')
            self.assertTrue(all(110 <= len(s['body']) <= 330 for s in report['sections']))
            self.assertTrue(all(s['date'] and s['dateType'] for s in report['evidenceSources'].values()))

    def reject(self, index, path, bad):
        doc = deepcopy(self.doc)
        obj = doc['reports'][index]
        for key in path[:-1]:
            obj = obj[key]
        original = obj[path[-1]]
        self.assertNotEqual(original, bad)
        obj[path[-1]] = bad
        with self.assertRaisesRegex(ValueError, doc['reports'][index]['id']):
            validate_short_term(doc)

    def test_wrong_object_unit_period_and_amount_even_if_old_numbers_remain(self):
        for index, key, val in [(0, 'periodId', '2026-01_10'), (1, 'scope', '南方五省区加总'),
                                (2, 'amount', 729.07), (3, 'kind', 'direct'),
                                (9, 'unit', '亿千瓦时'), (10, 'scope', '印度')]:
            with self.subTest(index=index, key=key):
                self.reject(index, ['keyMetrics', 0, key], val)
        self.reject(2, ['keyMetrics', 0, 'value'], '729.07 亿千瓦时')
        self.reject(1, ['evidenceSources', 'csg', 'date'], '2026-12-14')
        self.reject(0, ['evidenceSources', 'nea', 'url'], 'https://www.nea.gov.cn/')
        self.reject(4, ['correction', 'status'], '已核')

    def test_no_imputation_or_causal_relabeling_in_narrative(self):
        for index, extra in [(0, '互联网数据服务即全部算力中心。'), (1, '五省区10月用电同比增长6.8%。'),
                             (2, '当月缺电199.65亿千瓦时。'), (3, '降水偏少导致水电减发。'),
                             (4, '云南10月直接公布266.12亿千瓦时。'), (5, '贵州10月用电增长9.5%。'),
                             (6, '封关直接拉动全省用电。'), (7, '发用电差额即净受入。'),
                             (8, '发用电差额即净外送。'), (9, '气价直接决定电价。'), (10, '日本备用率为3%。')]:
            with self.subTest(index=index):
                text = self.doc['reports'][index]['sections'][0]['body']
                self.reject(index, ['sections', 0, 'body'], text + extra)

    def test_southern_overlap_and_missing_cells(self):
        _, south, gd, gx, yn, gz, hn = self.doc['reports'][:7]
        self.assertEqual((south['keyMetrics'][0]['scope'], south['keyMetrics'][0]['amount']), ('南方电网经营区', 6.8))
        self.assertEqual([r['keyMetrics'][0]['amount'] for r in (gd, gx, hn)], [928.72, 257.98, 51.11])
        self.assertEqual((yn['keyMetrics'][1]['kind'], yn['keyMetrics'][1]['amount']), ('derived', 266.12))
        self.assertEqual((gz['keyMetrics'][0]['kind'], gz['keyMetrics'][0]['amount']), ('missing', None))
        self.assertEqual([m['amount'] for m in gd['keyMetrics'][2:]], [8124.8, 1038.0])
        self.assertIn('54.5万吨', self.doc['reports'][0]['sections'][2]['body'])

    def test_observation_selection_never_uses_tail_or_fills_missing_as_zero(self):
        gen = evidence.read_json('assets/public-data/generation.json')
        original = evidence.provincial_generation(gen)
        table = gen['frequencies']['monthly']
        table['periods'].append('2026-11')
        for metric in table['metrics'].values():
            for series in metric.values():
                series.append(10000)
        self.assertEqual(original, evidence.provincial_generation(gen))
        idx = table['periods'].index('2026-10')
        table['metrics']['total']['44'][idx] = None
        with self.assertRaises(ValueError):
            evidence.provincial_generation(gen)
        gen = evidence.read_json('assets/public-data/generation.json')
        gen['unit'] = '万千瓦时'
        with self.assertRaises(ValueError):
            evidence.provincial_generation(gen)

    def test_source_changes_require_reassessment_not_a_relabelled_conclusion(self):
        a = deepcopy(self.anchors)
        a['gen']['贵州']['hydroDelta'] = 1
        with self.assertRaisesRegex(ValueError, '贵州'):
            build.build_document(a)
        a = deepcopy(self.anchors)
        a['local']['S5122457']['change'] = -10
        with self.assertRaisesRegex(ValueError, '广东'):
            build.build_document(a)
        with self.assertRaisesRegex(ValueError, '越期'):
            evidence.source('原发', 'https://www.nea.gov.cn/', '2026-12-14')

    def test_country_and_price_series_binding(self):
        demand = evidence.read_json('assets/public-data/electricity-demand.json')
        usa = next(r for r in demand['global']['economies'] if r['id'] == 'USA')
        usa['name'] = '日本'
        with self.assertRaises(ValueError):
            evidence.international_demand(demand)
        energy = evidence.read_json('data/energy.json')
        jp = next(r for r in energy['series'] if r['id'] == 'intl-lng-jp')
        original = evidence.fuel_prices(energy)
        jp['points'].append({'period':'2026-12', 'value':99})
        self.assertEqual(original, evidence.fuel_prices(energy))
        jp['points'].append({'period':'2026-11', 'value':0})
        with self.assertRaises(ValueError):
            evidence.fuel_prices(energy)
        jp['points'].pop()
        jp['unit'] = '美元/吨'
        with self.assertRaises(ValueError):
            evidence.fuel_prices(energy)
