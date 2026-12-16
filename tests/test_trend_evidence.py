"""Offline regressions: a hit in a numeric pool is not a match for a claim."""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import reconcile_prose_numbers as audit
import trend_evidence as evidence
from synthesize_domain_trends import validate_single_card


class TrendEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = json.loads((ROOT / 'data/trends/domain-trends.json').read_text('utf-8'))
        cls.cards = {c['cardId'][6:]: c for c in cls.payload['cards']}

    def reject(self, c):
        # Even a fully permissive shadow pool cannot overrule a scoped mismatch.
        with patch.object(audit, 'verify_single_value', return_value=(True, 'pool_hit')):
            result = audit.reconcile_card(c, {}, [], set())
        self.assertFalse(result['pass'])
        self.assertTrue(result['bindingErrors'])
        with self.assertRaisesRegex(ValueError, '口径'):
            validate_single_card(c, set(c['boundEntityIds']))

    def test_real_edition_and_source_locators(self):
        for name, c in self.cards.items():
            if not (c['domainId'] in ('demand', 'generation') or name in ('JPN-ENERGY', 'CHN-ENERGY')):
                continue
            with self.subTest(name=name):
                validate_single_card(c, set(c['boundEntityIds']))
                result = audit.reconcile_card(c, {}, [], set())
                self.assertFalse(result['bindingErrors'])
                self.assertGreaterEqual(len(result['boundClaims']), 3)
                for claim in result['boundClaims']:
                    self.assertEqual(claim['targetId'], c['targetId'])
                    self.assertTrue(claim['source'] and claim['field'] and claim['period'] and claim['unit'])

    def test_swaps_with_all_the_original_numbers_still_present(self):
        for name, x, y in [('JPN-ENERGY', '85.7%', '31.47%'), ('CHN-ENERGY', '29.5%', '60.6%'),
                           ('CHN-DEMAND', '3.7%', '3.18%'), ('WRL-DEMAND', '2.78%', '3.08%'),
                           ('USA-DEMAND', '2.89%', '14.17%'), ('EU-DEMAND', '0.51%', '2.63%'),
                           ('IND-DEMAND', '8.36%', '11.46%'), ('ASEAN-DEMAND', '5.19%', '5.44%'),
                           ('EU-GENERATION', '23.3%', '30.2%'), ('USA-GENERATION', '1,333.2', '370.4')]:
            with self.subTest(name=name):
                c = copy.deepcopy(self.cards[name])
                s = c['sections']['currentStatus']
                self.assertIn(x, s)
                self.assertIn(y, s)
                c['sections']['currentStatus'] = s.replace(x, '@@').replace(y, x).replace('@@', y)
                self.reject(c)

    def test_same_number_wrong_scope_direction_period_or_unit(self):
        for name, before, after in [
            ('USA-DEMAND', '2025年美国', '2025年日本'), ('EU-DEMAND', '欧盟27国', '欧盟28国'),
            ('JPN-ENERGY', '日本', '韩国'), ('CHN-ENERGY', '中电联口径', '国际可比口径'),
            ('JPN-ENERGY', '下降0.75%', '增长0.75%'), ('JPN-ENERGY', '85.7%', '85.7个百分点'),
            ('JPN-ENERGY', '4,578.5太瓦时', '4,578.5吉瓦时'), ('JPN-DEMAND', '-3.22%', '3.22%'),
            ('USA-DEMAND', '2026年1—10月', '2026年10月'), ('CHN-DEMAND', '89,442亿千瓦时', '89,442万千瓦时'),
            ('IND-GENERATION', '清洁电源发电量占比为27.1%', '东盟清洁电源发电量占比为27.1%'),
            ('WRL-GENERATION', '10,195.1 GW', '10,195.1 GWh'), ('CHN-GENERATION', '2025年', '2024年'),
            ('ASEAN-GENERATION', '风电与光伏合计装机', '光伏装机'), ('JPN-GENERATION', '33.0%', '33.0个百分点')]:
            with self.subTest(name=name, before=before):
                c = copy.deepcopy(self.cards[name])
                s = c['sections']['currentStatus']
                self.assertIn(before, s)
                c['sections']['currentStatus'] = s.replace(before, after)
                self.reject(c)

    def test_tampered_anchors_or_object_do_not_supply_their_own_evidence(self):
        for key, value in [('label', '2024化石能源占一次能源比重'), ('value', 31.47), ('unit', '个百分点'),
                           ('anchorId', 'WE-CHN-FOSSIL2025'), ('refEntityId', 'REG-GLB-CHN')]:
            c = copy.deepcopy(self.cards['JPN-ENERGY'])
            c['computedAnchors'][1][key] = value
            if key == 'value':
                c['sections']['currentStatus'] = c['sections']['currentStatus'].replace('85.7%', '31.47%')
            self.reject(c)
        for key, value in [('targetId', 'IND'), ('targetName', '印度'), ('cardId', 'TREND-IND-GENERATION'), ('domainId', 'planning')]:
            c = copy.deepcopy(self.cards['ASEAN-GENERATION'])
            c[key] = value
            self.reject(c)

    def test_source_revision_and_missing_period_block_even_unchanged_card(self):
        c = self.cards['JPN-ENERGY']
        data = json.loads((ROOT / evidence.WORLD).read_text('utf-8'))
        snap = next(row['snapshot'] for row in data['economies'] if row['id'] == 'JPN')
        for field, value in [('primaryYear', 2024), ('evSharePeriod', None), ('fossilEnergySharePct', 86.9),
                             ('totalEnergyTWh', None), ('tfecElecPct', 30.47)]:
            with self.subTest(field=field), patch.dict(snap, {field: value}), patch.object(evidence, '_load', return_value=data):
                self.reject(c)

    def test_only_equivalent_display_changes_are_tolerated(self):
        c = copy.deepcopy(self.cards['JPN-ENERGY'])
        text = c['sections']['currentStatus']
        c['sections']['currentStatus'] = text.replace('4,578.5太瓦时', '4578.5 TWh').replace('85.7%', '85.7 ％')
        validate_single_card(c, set(c['boundEntityIds']))
        c['sections']['currentStatus'] += '。' + text
        self.reject(c)

    def test_japan_correction_is_not_a_new_forecast_or_approval(self):
        c = self.cards['JPN-ENERGY']
        self.assertEqual(self.payload['updatedAt'], '2026-12-10')
        self.assertEqual(c['updatedPeriod'], '2026Q4')
        self.assertIn('勘误', c['correctionNote'])
        self.assertIn('复核', c['reviewBadge'])
        self.assertNotIn('4,500', ''.join(c['sections'].values()))
        self.assertIn('4,578.5太瓦时', c['sections']['currentStatus'])
        for value in ('4,500太瓦时', '4.5万亿千瓦时', '4,578.5 TWh'):
            bad = copy.deepcopy(c)
            bad['sections']['outlookTrend'] += f'2030年日本一次能源消费总量约为{value}。'
            self.reject(bad)

    def test_shadow_returns_error_and_writes_only_to_explicit_directory(self):
        bad = copy.deepcopy(self.cards['USA-DEMAND'])
        bad['sections']['currentStatus'] = bad['sections']['currentStatus'].replace('2025年美国', '2024年美国')
        with tempfile.TemporaryDirectory() as tmp:
            src, out = Path(tmp) / 'test.json', Path(tmp) / 'audit'
            src.write_text(json.dumps({'cards': [bad]}), encoding='utf-8')
            with patch.object(audit, 'build_target_scoped_pools', return_value={}), \
                    patch.object(audit, 'build_authoritative_truth_pool', return_value=({}, [], set())), \
                    patch.object(audit, 'verify_single_value', return_value=(True, 'pool_hit')):
                rc, summary = audit.run_reconciliation(trends_path=src, output_dir=out)
            self.assertEqual(rc, 1)
            self.assertEqual(summary['bindingFailures'], 1)
            self.assertFalse(summary['readyForHardGate'])
            self.assertEqual(summary, json.loads((out / 'prose-number-audit-latest.json').read_text('utf-8')))
            self.assertIn('TREND-USA-DEMAND', (out / 'prose-number-audit-latest.md').read_text('utf-8'))


if __name__ == '__main__':
    unittest.main()
