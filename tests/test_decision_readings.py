"""Checks for the fixed research edition, not evidence of approval."""
import copy
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import decision_readings as dr
import research_review as review


class ReadingsTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.source = dr.inputs()
        cls.notes = dr.compose(cls.source)

    def test_five_distinct_questions_and_originals(self):
        self.assertEqual(set(self.notes), {'ST-CN-01','ST-CSG-02','ST-GD-03','BRIEF-ECON-2026-10','SOUTH-2026-10'})
        self.assertEqual(len({n['title'] for n in self.notes.values()}),5)
        for key,n in self.notes.items():
            self.assertEqual(n['reviewStatus'],'pending_manual_review')
            self.assertEqual(n['base'],dr.digest(self.source['originals'][key]))
            self.assertGreaterEqual(len(n['sources']),2)
            self.assertTrue(all(len(r)==len(n['rows'][0]) for r in n['rows']))
            self.assertTrue(all(len(t)<=330 for t in [n['lead'],n['limit'],n['action'],*(s[1] for s in n['sections'])]))
        self.assertNotIn('BRIEF-ECON-2026-09',self.notes)

    def test_marginal_pull_is_not_the_current_pull_or_ytd_difference(self):
        cn=self.notes['ST-CN-01']; rows={r[0]:r[1:] for r in cn['rows'][1:]}
        self.assertEqual(rows['第三产业'],['0.97','1.19','+0.21'])  # not 1.19 - 0.97
        self.assertEqual(rows['第二产业'],['1.09','1.19','+0.10'])
        self.assertAlmostEqual(float(rows['城乡居民'][-1]),.01)
        self.assertIn('0.09',cn['method']);self.assertIn('同比',cn['title'])
        mo=self.notes['BRIEF-ECON-2026-10']; text=json.dumps(mo,ensure_ascii=False)
        for k in ['66.2%','39.4%','0.97','0.81','0.30','不重复']:self.assertIn(k,text)
        self.assertNotIn('0.98',text)

    def test_provincial_generation_and_electricity_demand_are_not_interchangeable(self):
        r=self.notes['ST-CSG-02'];text=json.dumps(r,ensure_ascii=False)
        for k in ['95.83','92.21','3.62','181.70','云南','贵州','初步','受电']:self.assertIn(k,text)
        gap=self.notes['SOUTH-2026-10'];rows={v[0]:v[-1] for v in gap['rows'][1:]}
        self.assertEqual([rows[k] for k in ('第一产业','第二产业','第三产业','城乡居民')],['+0.08','+1.39','+0.70','+0.89'])
        self.assertIn('0.04',gap['method'])

    def test_quote_denominator_calendar_and_comparisons(self):
        gd=self.notes['ST-GD-03']; text=json.dumps(gd,ensure_ascii=False)
        for k in ['8.63%','0.46%','76.76%','27.21%','21次','4次','到厂','小时']:self.assertIn(k,text)
        for bad in ('date','code','unit','value','duplicate','missing'):
            rows=copy.deepcopy(self.source['quotes']['S5122457'])
            if bad=='date':rows[0]['统计日期']='2025-11-31'
            if bad=='code':rows[0]['指标代码']='S5134474'
            if bad=='unit':rows[0]['单位']='元/千克'
            if bad=='value':rows[0]['数值']='NaN'
            if bad=='duplicate':rows[0]=rows[1]
            if bad=='missing':rows.pop()
            with self.subTest(bad=bad),self.assertRaises(ValueError):dr.quote_stats('S5122457',rows)

    def test_change_to_selected_data_or_original_blocks_carry_over(self):
        for name in ('article','approval','date','county','quote','subsector','period'):
            d=copy.deepcopy(self.source)
            if name=='article': d['originals']['ST-CN-01']['sections'][0]['body']+='已正式签发'
            if name=='approval': d['originals']['ST-CSG-02']['approvedBy']='示例'
            if name=='date': d['monitor']['monthlyMainTable']['periods'][0]['publishDate']='2026-12-16'
            if name=='county':
                rows=d['generation']['frequencies']['monthly']['metrics']['total']; rows['45'],rows['44']=rows['44'],rows['45']
            if name=='quote':d['quotes']['S5134474'][0]['数值']='1099'
            if name=='subsector':d['monitor']['emergingSubsectorsTable']['subsectors'][-1]['observations']['2026-10']['yiKWh']=99
            if name=='period':d['monitor']['monthlyMainTable']['periods'].append(d['monitor']['monthlyMainTable']['periods'][0])
            with self.subTest(name=name),self.assertRaises(ValueError):dr.compose(d)
        d=copy.deepcopy(self.source);d['monitor']['monthlyMainTable']['periods'].insert(0,{'periodId':'2027-02'})
        self.assertEqual(dr.compose(d),self.notes)

    def test_review_questions_and_sources_cover_interpretation_not_only_four_cards(self):
        pack=review.inventory();rows={r['id']:r for r in pack['items']}
        for k,v in self.notes.items():
            self.assertIn('审校稿',rows[k]['question']);self.assertIn(v['title'],rows[k]['question'])
            self.assertTrue({x[1] for x in v['sources']} <= {x['url']for x in rows[k]['refs']})
        self.assertTrue(any('customs.gov.cn' in x['url']for x in rows['ST-CN-01']['refs']))
        self.assertTrue(any('20261021' in x['url']for x in rows['ST-CN-01']['refs']))
        self.assertFalse(review.inspect(pack,[])['complete'])

    def test_detached_or_self_approved_editions_fail_bundle_check(self):
        dr.verify_links(self.notes,self.source['originals'])
        for bad in ['original','swapped','signature','table','empty']:
            a=copy.deepcopy(self.notes);b=copy.deepcopy(self.source['originals']);k='ST-GD-03'
            if bad=='original':b[k]['keyMetrics'][0]['amount']=1
            if bad=='swapped':a[k]=a['ST-CN-01']
            if bad=='signature':a[k]['reviewStatus']='approved'
            if bad=='table':a[k]['rows'][1][1]='0.00'
            if bad=='empty':del a[k]
            with self.subTest(bad=bad),self.assertRaises(ValueError):dr.verify_links(a,b)

    def test_what_changes_the_judgement(self):
        def text(uid):return ' '.join(x[1] for x in self.notes[uid]['sections'])
        for key, nums in {
            dr.CN: ['14.48%', '13.47%'], dr.CSG: ['173.16', '8.54'],
            dr.MO: ['0.74%', '2.89%', '67.81', '102.38'],
            dr.SOUTH: ['59.47%', '63.48%', '1.55', '0.16'],
            dr.GD: ['59.22', '95.83', '小时']
        }.items():
            for x in nums:
                with self.subTest(key=key,x=x):self.assertIn(x,text(key))

    def test_package_uses_the_files_that_back_this_snapshot(self):
        hashes=dr.input_hashes()
        self.assertIn('assets/lab-series/points/S5122457.csv',hashes)
        self.assertIn('assets/public-data/generation.json',hashes)
        dr.verify_files(hashes,lambda name:hashes[name])
        for k in hashes:
            with self.subTest(file=k), self.assertRaises(ValueError):
                dr.verify_files(hashes,lambda name:'0'*64 if k==name else hashes[name])
        with self.assertRaises(ValueError):dr.verify_files({},lambda name:hashes[name])
