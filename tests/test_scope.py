"""Offline checks for period, statistical coverage and observation boundaries."""
import copy
import csv
import io
import json
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import build_provincial_atlas_summary as atlas
import electricity_demand_data as demand
import evolve_hotspots as hotspots


def read_json(path):
    return json.loads((ROOT / path).read_text(encoding='utf-8'))


class HotspotScope(unittest.TestCase):
    def setUp(self):
        self.topic = next(t for t in read_json('data/hotspots.json')['topics'] if t['id'] == 'aidc-power-2026')
        self.econ = read_json('data/econ/power-economy-monitor.json')
        self.obs = next(s for s in self.econ['emergingSubsectorsTable']['subsectors'] if s['id'] == 'EMERG-05')['observations']

    def test_november_release_and_backlinks(self):
        url = 'https://www.nea.gov.cn/20261219/e8a65c880f0d4788b346a5f23eb93fe9/c.html'
        digest = read_json('data/digest.json')
        refreshed = copy.deepcopy(self.topic)
        hotspots.refresh_live_topic_stats(refreshed, digest)
        self.assertEqual(refreshed['stats'], self.topic['stats'])
        for stat, period, kind, label, kwh, yoy in zip(self.topic['stats'], ('2026-11', '2026-01_11'),
                ('monthly', 'cumulative'), ('11月当月', '1—11月累计'), ('97', '989'), ('+36.3%', '+40.3%')):
            self.assertEqual((stat['periodId'], stat['periodType'], stat['value'], stat['sourceUrl']), (period, kind, kwh, url))
            self.assertIn(label, stat['label'])
            self.assertIn(yoy, stat['note'])
            self.assertIn('非全部算力', stat['note'])
        self.assertEqual(self.topic['stats'][-1]['value'], str(sum(it.get('hotspot') == self.topic['id'] for d in digest['days'] for it in d['items'])))
        self.assertFalse(hotspots.validate_single_topic(self.topic))
        self.topic['stats'][0]['note'] = self.topic['stats'][0]['note'].replace('36.3%', '40.3%')
        self.assertTrue(hotspots.validate_single_topic(self.topic))

    def test_observations_not_first_row_or_fixed_defaults(self):
        self.econ['monthlyMainTable']['defaultPrimaryPeriod'] = '2026-10'
        self.econ['monthlyMainTable']['periods'].reverse()
        self.obs['2026-10']['status'] = 'unpublished'
        month, ytd = hotspots.internet_service_stats(self.econ)
        self.assertNotIn('40.8', str(month))
        self.assertIsNone(month.get('yiKWh'))
        self.assertEqual(ytd['value'], '892')
        self.econ['monthlyMainTable']['defaultPrimaryPeriod'] = '2026-09'
        month, ytd = hotspots.internet_service_stats(self.econ)
        self.assertEqual(month['periodId'], '2026-09')
        self.assertIsNone(month.get('yiKWh'))  # No September single-month EMERG-05 observation.
        self.assertEqual(ytd['value'], '793')
        self.assertIn('41.6%', ytd['note'])
        self.assertNotIn('40.8', str(hotspots.internet_service_stats({})))
        hotspots.refresh_live_topic_stats(self.topic, {'days': []})
        self.assertEqual(self.topic['stats'][-1]['value'], '0')
        self.assertNotIn('同步至', self.topic['stats'][-1]['note'])

    def test_no_synthetic_history_when_few_months_are_available(self):
        records = [{'date': '2026-12-11'}, {'date': '2026-12-12'}]
        self.assertEqual(hotspots.cluster_frequency_charts('test', '测试', records), [])
        records.append({'date': '2026-11-22'})
        chart, = hotspots.cluster_frequency_charts('test', '测试', records)
        self.assertEqual(chart['series'][0]['points'], [{'date': '2026-11', 'value': 1}, {'date': '2026-12', 'value': 2}])

    def test_incomplete_or_mistagged_observations_are_not_relabelled(self):
        self.econ['monthlyMainTable']['defaultPrimaryPeriod'] = '2026-10'
        row = self.obs['2026-10']
        for key, value in [('yiKWh', '未发布'), ('yoyPct', float('nan')), ('sourceUrl', 'https://example.com/')]:
            with self.subTest(key=key), patch.dict(row, {key: value}):
                self.assertNotIn('34.7%', str(hotspots.internet_service_stats(self.econ)[0]))
        current = next(p for p in self.econ['monthlyMainTable']['periods'] if p['periodId'] == '2026-10')
        current['periodType'] = 'cumulative'
        self.assertNotIn('34.7%', str(hotspots.internet_service_stats(self.econ)[0]))


class ProvincialScope(unittest.TestCase):
    def test_difference_not_exchange_and_distinct_official_series(self):
        data = read_json('assets/public-data/provincial-supply-demand-atlas.json')
        raw = read_json('assets/public-data/electricity-demand.json')
        for p in raw['china']['provinces']:
            s, out = p['snapshot'], data['provinces'][p['code']]
            self.assertAlmostEqual(out['demandMinusGen'], s['demand2025'] - s['gen2025'], places=2)
            self.assertEqual(out['genDemandRatioPct'], round(100 * s['gen2025'] / s['demand2025'], 1))
            self.assertNotRegex(out['role'], '送端|受端|净外送|净受入|自给')
            self.assertEqual(out['netImport'], out['demandMinusGen'])  # Legacy readers.
        self.assertEqual(data['provinces']['44']['demandMinusGen'], 2118.73)
        self.assertEqual(data['provinces']['53']['demandMinusGen'], -1816.44)
        self.assertTrue(all(c['kind'] == 'configuration' for c in data['corridors']))
        self.assertEqual([c['vol'] for c in data['corridors'] if c['to'] == '44'], [1816, 423, 380])
        self.assertIn('非实绩', data['scopeNotes']['corridors'])

    def test_precipitation_and_missingness(self):
        st = {'name': '测试控制区', 'monthly': [{'ym': '2026-12', 'days': 11, 'partial': True,
              'precipMm': 0, 'precipAnomPct': -100.0}]}
        label = atlas.precipitation_label(st)
        self.assertIn('降水', label)
        self.assertIn('11天', label)
        self.assertIn('0.0毫米', label)
        self.assertNotRegex(label, '来水|距平|%')
        st['monthly'][0].update(days=27, partial=False)
        self.assertIn('非整月', atlas.precipitation_label(st))
        st['monthly'][0]['precipMm'] = None
        self.assertNotIn('0.0毫米', atlas.precipitation_label(st))
        winter = next(t for t in read_json('data/hotspots.json')['topics'] if t['id'] == 'winter-supply-2026')
        hotspots.refresh_live_topic_stats(winter, {})
        self.assertNotRegex(json.dumps(winter, ensure_ascii=False), '来水距平|来水实测|来水偏枯|汛末偏枯')
        self.assertIn('降水', winter['stats'][-1]['note'])
        self.assertNotIn('-100.0%', winter['stats'][-1]['note'])

    def test_china_csv_in_memory(self):
        payload = read_json('assets/public-data/electricity-demand.json')
        streams = {}
        class Buffer(io.StringIO):
            def __exit__(self, *args):
                pass
        def capture(path, *args, **kwargs):
            streams[path.name] = Buffer()
            return streams[path.name]
        with patch.object(Path, 'open', capture):
            demand.write_csv_exports(payload)
        rows = list(csv.reader(io.StringIO(streams['china-provincial-demand.csv'].getvalue())))
        self.assertIn('规上发电', rows[0][19])
        self.assertNotIn('自给率', rows[0][20])
        self.assertEqual(next(row for row in rows if row[1] == '53')[19:22], ['-1816.44', '162.1', '1925.0'])
        self.assertFalse(any('受端' in r[22] or '送端' in r[22] for r in rows[1:]))
        for missing in (None, float('nan'), '未发布'):
            self.assertEqual(demand.provincial_comparison(missing, 10)[:2], (None, None))


if __name__ == '__main__':
    unittest.main()
