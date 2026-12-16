"""Local, dated inputs only: python -B -m unittest discover -s tests -p 'test_forecast_replay.py'."""
import copy
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from unittest.mock import patch

from scripts import forecast_replay as fr


def sample():
    return {fr.shift('2013-01', n): 100 + n % 12 for n in range(180)}


class ReplayTest(unittest.TestCase):
    def test_origin_precedes_target_and_ignores_unavailable_data(self):
        data = sample()
        for h in fr.LEADS:
            forecast = fr.point(data, '2024-12-13', h)
            self.assertEqual(forecast['target'], fr.shift('2024-12', h))
            self.assertEqual(forecast['cutoff'], '2024-10')
            self.assertEqual(forecast['baseMonth'], fr.shift(forecast['target'], -24 if h == 12 else -12))
            self.assertLessEqual(forecast['baseMonth'], forecast['cutoff'])
            self.assertEqual(forecast['trend'], forecast['same'])
            changed = {k: v if k <= '2024-10' else 99999 for k, v in data.items()}
            self.assertEqual(fr.point(changed, '2024-12-13', h), forecast)
        with self.assertRaises(ValueError):
            fr.point(data, '2024-12-13', 0)

    def test_frozen_revision_and_first_observed_outcome_are_not_replaced(self):
        history = sample()
        frozen = []
        fr.append_batch(frozen, history, '2024-12-13', 'S5108119')
        origin = copy.deepcopy(frozen[0])
        for k in ('2024-03', '2024-10', '2025-03'):
            history[k] = 666
        fr.append_batch(frozen, history, '2025-04-13', 'S5108119')
        before = fr.tracking(frozen)['rows']
        self.assertIsNone(next(r for r in before if r['lead'] == 3)['actual'])  # Mar not yet visible
        fr.append_batch(frozen, history, '2025-05-13', 'S5108119')
        history['2025-03'] = 888
        fr.append_batch(frozen, history, '2025-06-13', 'S5108119')
        self.assertEqual(frozen[0], origin)
        self.assertEqual(origin['values']['2024-10'], 109)
        self.assertNotIn('2024-11', origin['values'])
        result = fr.tracking(frozen)['rows']
        march = next(r for r in result if r['lead'] == 3)
        self.assertEqual((march['same'], march['actual'], march['observedOn']), (102, 666, '2025-05-13'))
        self.assertFalse(march['bounds'])  # pseudo observations are never calibration evidence here
        with self.assertRaises(ValueError):
            fr.append_batch(frozen, history, '2025-06-14', 'S5108119')
        with self.assertRaises(ValueError):
            fr.append_batch(frozen, history, '2024-10-13', 'S5108119')
        frozen[0]['values']['2024-10'] = 9
        with self.assertRaises(ValueError):
            fr.validate_batches(frozen, 'S5108119')

    def test_trend_compounds_only_for_two_year_base_and_uses_six_pairs(self):
        data = sample()
        for k in data:
            if k.startswith('2024-'):
                data[k] *= 1.1
        data['2024-08'] = None
        p = fr.point(data, '2024-12-13', 12)
        self.assertEqual(p['pairs'], ['2024-04', '2024-05', '2024-06', '2024-07', '2024-09', '2024-10'])
        self.assertAlmostEqual(p['trend'], 111 * 1.1 ** 2)
        for k in p['pairs']:
            data[k] = None
        self.assertIsNone(fr.point(data, '2024-12-13', 12)['trend'])

    def test_shared_windows_missing_is_not_zero_and_peak_month_is_actual(self):
        rows = [dict(target=f'2023-{i:02}', lead=1, actual=actual, same=same, trend=trend, bounds=None)
                for i, (actual, same, trend) in enumerate([
                    (0, 5, 0), (None, 10, 10), (500, 200, None), (10, 9, 10), (20, 20, 21), (15, 16, 13),
                    (40, 31, 43), (25, 70, 21), (10, 11, 10)], 1)]
        s = fr.summarize(rows)
        self.assertEqual((s['valid'], s['missingActual'], s['excluded'], s['peakCount']), (7, 1, 2, 1))
        self.assertAlmostEqual(s['same']['wapePct'], 100 * (5 + 1 + 1 + 9 + 45 + 1) / 120, places=5)
        self.assertAlmostEqual(s['trend']['biasPct'], -100 * 2 / 120, places=5)
        self.assertEqual(s['same']['peakMae'], 9)
        self.assertFalse(s['qualified'])
        self.assertIsNone(s['same']['coveragePct'])
        self.assertIsNone(fr.summarize([rows[0]])['same']['wapePct'])
        self.assertIsNone(fr.summarize([r for r in rows if r['target'] != '2023-06'])['same']['peakMae'])

    def test_interval_and_metrics_are_prospective_or_withheld(self):
        data = sample()
        for k in data:
            if k >= '2020-01':
                data[k] += 2
        rows = fr.backtest(data, 6, '2025-10')
        scored = fr.summarize(rows)
        self.assertTrue(scored['qualified'])
        self.assertTrue(scored['intervalQualified'])
        interval_rows = [r for r in rows if r['bounds']]
        expected = sum(r['bounds']['same'][0] <= r['actual'] <= r['bounds']['same'][1] for r in interval_rows)
        self.assertAlmostEqual(scored['same']['coveragePct'], 100 * expected / len(interval_rows), places=5)
        width = sum(r['bounds']['same'][1] - r['bounds']['same'][0] for r in interval_rows)
        self.assertAlmostEqual(scored['same']['meanWidth'], width / len(interval_rows), places=5)
        last = rows[-1]
        changed = {k: v if k <= last['cutoff'] else 1e6 for k, v in data.items()}
        rerun = fr.backtest(changed, 6, '2025-10')[-1]
        self.assertNotEqual(last['actual'], rerun['actual'])
        for key in ('same', 'trend', 'bounds', 'calibrationN'):
            self.assertEqual(last[key], rerun[key])
        sparse = fr.backtest({k: v for k, v in data.items() if not k.endswith('-01')}, 6, '2025-10')
        self.assertGreater(fr.summarize(sparse)['valid'], 24)
        self.assertFalse(fr.summarize(sparse)['qualified'])
        self.assertFalse(any(r['bounds'] for r in sparse))
        self.assertIsNone(fr.summarize(sparse)['trend']['meanWidth'])

    def test_refuse_wrong_metric_units_invalid_values_and_duplicate_months(self):
        header = '统计日期,数值,单位,指标代码,指标名称\n'
        row = '2022-03-31,0,万千瓦时,S5108119,中国:广东:用电量\n'
        with tempfile.TemporaryDirectory() as tmp, patch.object(fr, 'SOURCE', Path(tmp) / 'data.zip'):
            def load(text):
                with zipfile.ZipFile(fr.SOURCE, 'w') as z:
                    z.writestr('S5108119.csv', header + text)
                return fr.read_series('S5108119')
            self.assertEqual(load(row), {'2022-03': 0})
            self.assertEqual(load(row.replace(',0,', ',,')), {'2022-03': None})
            for bad in [row + row, row.replace('用电量', '发电量'), row.replace('万千瓦时', '亿千瓦时'),
                        row.replace(',0,', ',NaN,'), row.replace(',0,', ',-1,'), row.replace('31,', '30,')]:
                with self.subTest(bad=bad), self.assertRaises(ValueError):
                    load(bad)

    def test_real_source_gaps_raw_precision_and_idempotent_build(self):
        gd = fr.read_series('S5108119')
        hn = fr.read_series('M6310014')
        self.assertEqual((gd['2026-10'], hn['2026-10']), (928.72056186, 51.11))
        self.assertIsNone(gd.get('2023-01'))  # no revised/calibrated Power-Lab backfill
        self.assertIsNone(hn.get('2026-01'))
        with tempfile.TemporaryDirectory() as tmp, patch.object(fr, 'today', return_value='2026-12-13'):
            output = Path(tmp) / 'replay.json'
            w = fr.build_monthly_replay(output)
            self.assertEqual(w['regions']['gd']['frozen'], [])  # normal builds cannot register issues
            fr.build_monthly_replay(output, freeze=True)
            first = output.read_bytes()
            rerun = fr.build_monthly_replay(output)
            self.assertEqual(first, output.read_bytes())
            self.assertEqual(json.loads(first), rerun)
            for rid in ('gd', 'hn'):
                r = rerun['regions'][rid]
                self.assertFalse(r['pseudo']['eligibleForExAnte'])
                self.assertEqual(len(r['frozen']), 1)
                self.assertEqual(r['registered']['rows'][0]['issued'], '2026-12-13')
                self.assertTrue(all(s['valid'] == 0 for s in r['registered']['summary']))
                self.assertEqual([s['lead'] for s in r['pseudo']['summary']], [1, 3, 6, 12])
                self.assertEqual(r['registered']['rows'][0]['status'], 'no_base')
                self.assertEqual(r['registered']['rows'][1]['status'], 'pending')
                self.assertTrue(all(rw['actual'] is None for rw in r['registered']['rows']))
                self.assertTrue(all(s['missingActual'] == 0 and s['awaitingActual'] == 1 for s in r['registered']['summary']))
            with patch.object(fr, 'read_series', side_effect=lambda code: {**(gd if code == 'S5108119' else hn), '2026-03': 10000}):
                revised = fr.build_monthly_replay(output)['regions']['gd']
            self.assertNotEqual(revised['pseudo']['sha256'], rerun['regions']['gd']['pseudo']['sha256'])
            self.assertEqual(revised['frozen'], rerun['regions']['gd']['frozen'])
            self.assertEqual(revised['registered'], rerun['regions']['gd']['registered'])


class FrozenLedger(unittest.TestCase):
    def setUp(self):
        self.payload=json.loads(fr.OUTPUT.read_bytes())

    def test_altered_inputs_rehashed_and_orphan_month_must_not_replace_registered_batch(self):
        for kind in ('delete-one','delete-both','rehash','orphan'):
            doc=copy.deepcopy(self.payload); reg=doc['regions']['gd']; batches=reg['frozen']
            if kind=='rehash':
                values={**batches[0]['values'],'2026-10':1.23};issued=batches[0]['issued']
                batches.clear();fr.append_batch(batches,values,issued,reg['code'])
            elif kind=='orphan':
                fr.append_batch(batches,batches[0]['values'],'2027-01-13',reg['code'])
            else:
                batches.clear()
                if kind=='delete-both':doc['regions']['hn']['frozen'].clear()
            reg['registered']=fr.tracking(batches)
            with self.subTest(kind=kind), tempfile.TemporaryDirectory() as tmp,patch.object(fr,'today',return_value='2027-02-13'):
                f=Path(tmp)/'replay.json';f.write_bytes(json.dumps(doc).encode());before=f.read_bytes()
                with self.assertRaises(ValueError):fr.build_monthly_replay(f)
                self.assertEqual(before,f.read_bytes())

    def test_reject_invalid_period_negative_or_boolean_observation_even_with_new_digest(self):
        for k,v in [('2024-01',True),('2024-02',-1),('2024-13',1),('2024-03-31',1)]:
            with self.subTest(k=k),self.assertRaises(ValueError):
                rows=[];fr.append_batch(rows,{**sample(),k:v},'2025-01-13','S5108119')
                fr.validate_batches(rows,'S5108119')

    def test_archive_recalculated_not_claimed_by_status_or_summary(self):
        fr.validate_replay(self.payload)
        for change in (lambda r:r['registered']['rows'][1].update(status='scored',actual=0),
                       lambda r:r['registered']['rows'][1].update(observedOn='2026-12-13'),
                       lambda r:r['registered']['summary'][0].update(qualified=True,valid=24),
                       lambda r:r['pseudo'].update(eligibleForExAnte=True),
                       lambda r:r['pseudo']['rows'][8].update(trend=12345),
                       lambda r:r.update(code='M6310014')):
            doc=copy.deepcopy(self.payload);change(doc['regions']['gd'])
            with self.subTest(change=change),self.assertRaises(ValueError):fr.validate_replay(doc)

    def test_paired_outcomes_mature_in_temporary_copies_only(self):
        with tempfile.TemporaryDirectory() as tmp:
            f=Path(tmp)/'replay.json';first=fr.OUTPUT.read_bytes();f.write_bytes(first)
            values={c:{**fr.read_series(c),'2027-03':123} for c,_ in fr.REGIONS.values()}
            for day in ('2027-04-13','2027-05-13','2027-06-13'):
                if day=='2027-06-13':
                    for v in values.values():v['2027-03']=456
                with patch.object(fr,'today',return_value=day), patch.object(fr,'read_series',side_effect=values.__getitem__):
                    doc=fr.build_monthly_replay(f,freeze=True);fr.validate_replay(doc)
                    for rid,reg in doc['regions'].items():
                        self.assertEqual(reg['frozen'][0],self.payload['regions'][rid]['frozen'][0])
                        obs=reg['registered']['rows'][1]
                        self.assertEqual(obs['actual'],None if day=='2027-04-13' else 123)
                        self.assertFalse(reg['registered']['summary'][1]['qualified'])
            self.assertEqual(first,fr.OUTPUT.read_bytes())


if __name__ == '__main__':
    unittest.main()
