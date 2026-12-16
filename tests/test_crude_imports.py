import json
import unittest
from pathlib import Path
from scripts import crude_imports as ci


class CrudeReconciliation(unittest.TestCase):
    def test_same_vintage_in_numerator_and_denominator(self):
        c=ci.reconcile()
        self.assertEqual((c['published'],c['prior'],c['yoy']),(39989.5,47094,-15.1))
        self.assertEqual((c['series'],c['seriesPrior'],c['seriesYoy']),(40044,47212,-15.2))
        self.assertAlmostEqual(c['delta'],c['throughSeptember']+c['october']+c['vintage'])
        self.assertEqual((c['throughSeptember'],c['october'],c['vintage']),(53.1,0.2,1.2))
        self.assertEqual(c['priorDelta'],118.0)

    def test_missing_month_wrong_series_and_duplicates(self):
        rows=[r for r in ci.monthly_rows() if '2025-01'<=r['统计日期'][:7]<='2026-10']
        for bad in [rows[1:],rows+[rows[0]],rows[:-1]+[{**rows[-1],'单位':'吨'}],
                    rows[:-1]+[{**rows[-1],'数值':'nan'}],rows[:-1]+[{**rows[-1],'指标代码':'S0071174'}]]:
            with self.assertRaises(ValueError): ci.reconcile(bad)

    def test_monthly_fuel_means_are_not_last_quotes(self):
        topics=json.loads((Path(__file__).resolve().parents[1]/'data/hotspots.json').read_text('utf8'))['topics']
        h=next(t for t in topics if t['id']=='hormuz-2026')
        self.assertIn('84.4%和39.3%',ci.fuel_price_comparison())
        s=next(s for s in h['chain'] if s['stage']=='国内燃料')
        s['text']=s['text'].replace('84.4%和39.3%','75.0%和40.3%')
        with self.assertRaisesRegex(ValueError,'同频率'): ci.validate_topic(h)

    def test_revision_is_not_silently_applied(self):
        topics=json.loads((Path(__file__).resolve().parents[1]/'data/hotspots.json').read_text('utf8'))['topics']
        h=next(t for t in topics if t['id']=='hormuz-2026')
        self.assertEqual(ci.validate_topic(h)['delta'],54.5)
        section=next(s for s in h['sections'] if '原油进口累计量' in s['head'])
        section['paras'][0]=section['paras'][0].replace('54.5','5.4')
        with self.assertRaises(ValueError): ci.validate_topic(h)
