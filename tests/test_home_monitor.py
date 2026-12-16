import json
from pathlib import Path
import sys
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
from build_snapshot import home_demand


class HomeMonitor(unittest.TestCase):
    def setUp(self):
        self.doc = json.loads((ROOT / 'data/econ/power-economy-monitor.json').read_text('utf-8'))

    def test_two_frequencies(self):
        rows = home_demand(self.doc, '2026-10')
        self.assertEqual([(r['totalYiKWh'], r['totalYoYPct']) for r in rows.values()],
                         [(8709, 1.6), (89442, 3.7)])
        self.assertEqual(home_demand(self.doc, None), {})
        self.assertEqual(home_demand(self.doc, '2999-10'), {})

    def test_refuse_mixed_period_or_missing_source(self):
        for row in self.doc['monthlyMainTable']['periods']:
            if row['periodId'] == '2026-10':
                row['periodType'] = 'cumulative'
            if row['periodId'] == '2026-01_10':
                row['sourceUrl'] = ''
        self.assertEqual(home_demand(self.doc, '2026-10'), {})
