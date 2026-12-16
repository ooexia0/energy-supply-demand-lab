import copy
import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from reconcile_prose_numbers import reconcile_card
from synthesize_domain_trends import validate_single_card


class DemandScope(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        obj = json.loads((ROOT / 'data/trends/domain-trends.json').read_text('utf-8'))
        cls.card = next(c for c in obj['cards'] if c['cardId'] == 'TREND-CHN-DEMAND')

    def test_refuse_legacy_mix_even_when_numbers_exist(self):
        card = copy.deepcopy(self.card)
        card['sections'] = {'historicalTrend': '2020—2025年全国用电年均复合增速达6.29%，南方五省区达7.31%，高于全国约1个百分点。'}
        result = reconcile_card(card, {}, [], {6.29, 7.31, 1})
        self.assertFalse(result['pass'])
        self.assertTrue(result['bindingErrors'])

    def test_endpoints_are_independent_of_international_series(self):
        card = self.card
        expected = [(17994 / 13056) ** .2 - 1, (103682 / 75110) ** .2 - 1]
        self.assertAlmostEqual((expected[0] - expected[1]) * 100, -.034, places=3)
        self.assertIn('基本同步', card['sections']['historicalTrend'])
        for rate in expected:
            self.assertIn(f'{rate:.2%}', card['sections']['historicalTrend'])
        validate_single_card(card, set(card['boundEntityIds']))
        self.assertEqual(len(card['regionalComparison']['observations']), 4)

    def test_counterexamples_cannot_pass_card_or_token_gate(self):
        for before, after in [('6.63%', '6.66%'), ('6.66%', '6.29%'), ('6.63%', '6.63个百分点'),
                              ('2020—2025年', '2021—2025年'), ('17,994亿千瓦时', '17,994万千瓦时'),
                              ('基本同步', '领先全国约1个百分点'), ('南方五省区', '全国')]:
            with self.subTest(before=before):
                card = copy.deepcopy(self.card)
                old = card['sections']['historicalTrend']
                self.assertIn(before, old)
                text = old.replace(before, after)
                if before == '6.63%':
                    text = old.replace('6.66%', 'TEMP').replace(before, after).replace('TEMP', before)
                card['sections']['historicalTrend'] = text
                with self.assertRaisesRegex(ValueError, '口径'):
                    validate_single_card(card, set(card['boundEntityIds']))
                result = reconcile_card(card, {}, [], {6.66, 6.29, 6.63, 17994, 13056, 103682, 75110, 1})
                self.assertTrue(result['bindingErrors'])
                self.assertFalse(result['pass'])

    def test_modified_reference_is_rejected(self):
        for field, value in [('year', 2021), ('yiKWh', 18397), ('url', ''), ('region', 'CHN')]:
            card = copy.deepcopy(self.card)
            card['regionalComparison']['observations'][0][field] = value
            with self.assertRaisesRegex(ValueError, '口径'):
                validate_single_card(card, set(card['boundEntityIds']))
