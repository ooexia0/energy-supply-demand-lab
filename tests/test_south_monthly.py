import copy
import json
import unittest
from scripts import south_monthly as sm


class SouthernStudy(unittest.TestCase):
    def setUp(self):
        self.src = sm.load_inputs()
        self.doc = json.loads((sm.DATA / 'econ/power-economy-monitor.json').read_text('utf8'))

    def build(self):
        return sm.compile_study(self.doc, self.src)

    def test_direct_and_derived_do_not_mix(self):
        out = self.build()
        self.assertEqual(out['coverage'], 3)
        self.assertIsNone(out['aggregate'])
        self.assertEqual(out['gap'], 3.1)
        gd, gx, yn, gz, hn = out['rows']
        self.assertEqual([gd['monthly']['value'], gx['monthly']['value'], hn['monthly']['value']], [928.72,257.98,51.11])
        self.assertEqual(gx['ytd']['value'],2482.43)
        self.assertIsNone(yn['monthly'])
        self.assertEqual(out['delta']['value'],266.12)
        self.assertEqual(out['delta']['base'],264.14)
        self.assertEqual(out['delta']['yoy'],0.75)
        self.assertIsNone(gz['monthly']); self.assertIsNone(gz['ytd'])
        self.assertNotIn('value',gd['ytd'])
        self.assertEqual(gd['weather']['delta'],2.1)
        self.assertEqual(out['region']['sectors'][2]['contribution'],29.5)
        self.assertAlmostEqual(sum(s['pull'] for s in out['region']['sectors']) + out['residual'],6.8,places=3)

    def test_industrial_output_is_not_an_electricity_series(self):
        r = self.doc['monthlyMainTable']['southernProvincesLatest'][1]
        self.assertEqual(self.build()['rows'][1]['indSource'], 'M0004465')
        r['indVaYoYPct'] = 5.4  # 广西工业用电增速，非规上工业增加值
        with self.assertRaises(ValueError): self.build()
        r.update(indVaYoYPct=-1.5,seriesCode='M0004462')  # 广东，非广西
        with self.assertRaises(ValueError): self.build()

    def test_binding_scope_period_and_source(self):
        for key,val in [('periodId','2026-09'), ('province','广东'), ('source','csg'), ('value',float('nan')), ('value',2482.43)]:
            with self.subTest(key=key):
                self.src=sm.load_inputs();self.src['observations'][2][key]=val
                with self.assertRaises(ValueError): self.build()
        self.src=sm.load_inputs();self.src['sources']['yn09']['url']='https://stats.yn.gov.cn.evil.test/not-real.xlsx'
        with self.assertRaises(ValueError): self.build()
        self.src=sm.load_inputs();self.src['sources']['gx']['date']='2027-01-01'
        with self.assertRaises(ValueError): self.build()

    def test_issue_narrative_does_not_survive_changed_direction_or_bad_sector_data(self):
        for key,val in [('industrialYoy',-1.5),('industrialYoy',float('nan')),('services',-1),('servicesYoy',None)]:
            self.src=sm.load_inputs(); self.src['observations'][2][key]=val
            with self.assertRaises(ValueError): self.build()
        self.src=sm.load_inputs(); self.doc['monthlyMainTable']['periods'][1]['totalYoYPct']=7.2
        with self.assertRaises(ValueError): self.build()

    def test_fastest_sector_must_still_be_services(self):
        # A faster small sector barely moves the aggregate, but invalidates the ranking in the text.
        self.src['region']['sectors'][0]['yoy'] = 10.1
        with self.assertRaisesRegex(ValueError, '重审'):
            self.build()

    def test_reject_ambiguous_or_mismatched_records(self):
        self.src['observations'].append(copy.deepcopy(self.src['observations'][2]))
        with self.assertRaises(ValueError): self.build()
        self.src=sm.load_inputs(); self.src['region']['periodId']='2026-10'
        with self.assertRaises(ValueError): self.build()
        self.src=sm.load_inputs(); t=self.doc['monthlyMainTable']
        t['southernProvincesLatest'].append(t['southernProvincesLatest'][1])
        with self.assertRaises(ValueError): self.build()
        t['southernProvincesLatest'].pop();t['periods'][1]['periodType']='monthly'
        with self.assertRaises(ValueError): self.build()

    def test_weighted_only_for_five_compatible_bases(self):
        rows = [dict(province=p, monthly={'periodId':'2026-10','value':v,'base':b,'kind':'direct'})
                for p,v,b in zip(sm.PROVINCES,[110,200,100,100,100],[100,200,100,100,100])]
        result=sm.aggregate(rows, '2026-10')
        self.assertAlmostEqual(result['yoy'],100/60,places=4)
        self.assertAlmostEqual(sum(result['pull'].values()),result['yoy'],places=4)
        self.assertIsNone(sm.aggregate(rows[:-1],'2026-10'))
        self.assertIsNone(sm.aggregate(rows[:-1]+[rows[0]],'2026-10'))
        for key,val in [('base',0),('base',None),('base',True),('value',-1),('kind','derived'),('periodId','2025-10')]:
            changed=copy.deepcopy(rows);changed[0]['monthly'][key]=val
            self.assertIsNone(sm.aggregate(changed,'2026-10'))
        rows[0]['monthly']['value']=0
        self.assertLess(sm.aggregate(rows,'2026-10')['yoy'],0)

    def test_independent_period_not_relabelled_on_rollover(self):
        t=self.doc['monthlyMainTable']; t['periods'].append({'periodId':'2026-11','periodType':'monthly'})
        self.assertEqual(self.build()['period'],'2026-10')
        t['southernProvincesLatest'][0]['period']='2026-11'
        with self.assertRaises(ValueError): self.build()
