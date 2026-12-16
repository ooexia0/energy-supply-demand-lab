"""Offline regression tests; November numbers below are synthetic, not observations."""
import copy
import io
import json
import os
import sys
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import Mock, patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import generate_monthly_econ_brief as monthly
import validate_batch4 as gate


def add_november(nbs, econ):
    """Add independent, dated monthly and YTD records, not renamed October rows."""
    nbs['2026-11'] = {
        'month': '2026-11', 'publishDate': '2026-12-16',
        'sourceUrl': 'https://www.stats.gov.cn/sj/zxfb/202612/t20261216_fixture.html',
        'indicators': {
            name: {'value': value, 'yoyPct': rate, 'unit': unit}
            for name, value, rate, unit in [
                ('规模以上工业发电量', 8123.5, 2.9, '亿千瓦时'), ('水力发电量', 900.1, 5.6, '亿千瓦时'),
                ('火力发电量', 5000.0, 2.0, '亿千瓦时'), ('核能发电量', 422.4, 1.0, '亿千瓦时'),
                ('风力发电量', 1101.0, -1.3, '亿千瓦时'), ('太阳能发电量', 700.0, 6.2, '亿千瓦时'),
                ('原煤', 38000.0, -1.2, '万吨'), ('天然气', 210.2, 1.7, '亿立方米'),
                ('原油加工量', 6000.5, 0.1, '万吨'),
            ]
        },
    }
    periods = econ['monthlyMainTable']['periods']
    for cum in (False, True):
        amount, rate = (98442, 3.8) if cum else (9000, 4.2)
        volumes = [1436, 62886, None, 11929, 19623, 14497] if cum else [130, 6000, None, 1200, 1800, 1070]
        sectors = []
        for row, value in zip(periods[0]['sectors'], [amount] + volumes):
            # All fixture sectors have the same growth; current and prior weights coincide.
            pull = round(rate * value / amount, 2) if value is not None else None
            sectors.append({
                'id': row['id'], 'label': row['label'], 'status': 'unpublished' if value is None else 'published',
                'yiKWh': value or '未发布', 'yoyPct': rate if value else '未发布',
                'pullPp': pull if value else '未发布', 'sharePct': round(value / amount * 100, 2) if value else '未发布',
                'disclosureFreq': '测试', 'note': '',
            })
        periods.append({
            'periodId': '2026-01_11' if cum else '2026-11', 'periodType': 'cumulative' if cum else 'monthly',
            'periodLabel': '2026年1—11月（累计）' if cum else '2026年11月（当月）',
            'publishDate': '2026-12-20', 'sourceName': '国家能源局《2026年1-11月份全社会用电量》',
            'sourceUrl': 'https://www.nea.gov.cn/20261220/fixture/c.html',
            'nbsGenYiKWh': None if cum else 8123.5, 'nbsGenYoYPct': None if cum else 2.9,
            'nbsIndVaYoYPct': None, 'totalYiKWh': amount, 'totalYoYPct': rate, 'sectors': sectors,
            'climateCoupling': {'climateTag': '测试期无气温资料'},
        })


class MonthlyBriefTest(unittest.TestCase):
    def setUp(self):
        env = patch.dict(os.environ, {'DEEPSEEK_API_KEY': '', 'DEEPSEEK_BRIEF_POLISH': '0'})
        env.start()
        self.addCleanup(env.stop)
        self.nbs = monthly._load_nbs_months()
        self.econ = monthly._load_econ_monitor()
        self.archive = json.loads(monthly.OUT_PATH.read_text(encoding='utf-8'))
        self.demand = json.loads(gate.DEMAND_JSON.read_text(encoding='utf-8'))
        self.october = next(b for b in self.archive['briefs'] if b['targetMonth'] == '2026-10')
        # Freeze the historical window for synthetic rollover cases, even after a real November arrives.
        self.nbs = {ym: n for ym, n in self.nbs.items() if ym in ('2026-09', '2026-10')}
        self.archive['briefs'] = [b for b in self.archive['briefs'] if b['targetMonth'] in self.nbs]
        self.archive['latestMatchedMonth'] = '2026-10'
        self.archive['sourceFingerprint'] = monthly.source_fingerprint('2026-10', self.nbs['2026-10'], self.econ)
        table = self.econ['monthlyMainTable']
        table['periods'] = [p for p in table['periods'] if p['periodId'] not in ('2026-11', '2026-01_11')]
        emerging = self.econ['emergingSubsectorsTable']
        emerging['columns'] = [c for c in emerging['columns'] if c['colId'] != '2026-11']
        for s in emerging['subsectors']:
            s['observations'].pop('2026-11', None)
        comparison = self.econ['industrialProductsComparison']
        for pid in ('2026-11', '2026-01_11'):
            comparison['sourceUrls'].pop(pid, None)
        for product in comparison['products'] + [comparison['macroPriceReference']]:
            product['periods'].pop('2026-11', None)
        national = self.demand['china']['national']
        national['sectoralPeriods'] = [p for p in national['sectoralPeriods'] if not p['period'].endswith('11月')]

        clock=patch.object(monthly,'beijing_today',return_value='2026-12-20',create=True)
        self.clock=clock.start();self.addCleanup(clock.stop)

    def invoke(self, root, *args):
        with patch.object(monthly,'OUT_PATH',root/'archive.json'),patch.object(monthly,'ROOT',root), \
             patch.object(monthly,'_load_nbs_months',return_value=self.nbs),patch.object(monthly,'_load_econ_monitor',return_value=self.econ), \
             patch.object(sys,'argv',['monthly',*args]),redirect_stdout(io.StringIO()):
            monthly.main()

    def temp_archive(self):
        from tempfile import TemporaryDirectory
        folder=TemporaryDirectory();self.addCleanup(folder.cleanup)
        root=Path(folder.name);file=root/'archive.json';file.write_bytes(json.dumps(self.archive).encode())
        return root,file,file.read_bytes()

    def test_as_of_blocks_both_sources_until_last_release_day_before_polish(self):
        root,f,old=self.temp_archive();add_november(self.nbs,self.econ)
        for cutoff in ('2026-12-14','2026-12-16','2026-12-19'):
            self.clock.return_value=cutoff
            with patch.object(monthly,'_maybe_polish_with_deepseek',side_effect=AssertionError('preview premature')):
                with self.assertRaises(SystemExit):self.invoke(root)
            self.assertEqual(f.read_bytes(),old)
        self.clock.return_value='2026-12-20';self.invoke(root)
        issued=f.read_bytes();self.assertEqual(json.loads(issued)['briefs'][1:],self.archive['briefs'])
        self.invoke(root);self.assertEqual(f.read_bytes(),issued)
        self.clock.return_value='2026-12-19'
        with self.assertRaises(ValueError):self.validate(json.loads(issued))

    def test_current_revision_and_forced_rebuild_are_review_copies_only(self):
        for flag in ((),('--force',)):
            root,f,old=self.temp_archive();self.archive['sourceFingerprint']='revision';f.write_bytes(json.dumps(self.archive).encode());old=f.read_bytes()
            self.invoke(root,*flag);self.invoke(root,*flag)
            self.assertEqual(f.read_bytes(),old)
            path,=(root/'data/review/reconciliation/monthly').glob('*.json')
            self.assertEqual(json.loads(path.read_bytes())['status'],'pending_human_review')

    def test_unchanged_wording_cannot_silently_accept_changed_source(self):
        root,f,_=self.temp_archive()
        current=monthly.compile_archive(self.nbs,self.econ,{},False)
        current['sourceFingerprint']='changed-even-if-same-wording';old=json.dumps(current).encode();f.write_bytes(old)
        self.invoke(root);self.assertEqual(f.read_bytes(),old)
        path,=(root/'data/review/reconciliation/monthly').glob('*.json')
        row=json.loads(path.read_bytes())['issues'][0]
        self.assertEqual(row['sourceRevision']['before'],current['sourceFingerprint'])
        self.assertEqual(row['sourceRevision']['after'],self.archive['sourceFingerprint'])

    def test_rollover_must_not_hide_old_source_revision(self):
        root,f,old=self.temp_archive();add_november(self.nbs,self.econ)
        self.nbs['2026-10']['indicators']['原煤']['value']+=1
        with self.assertRaises(SystemExit):self.invoke(root)
        self.assertEqual(f.read_bytes(),old)

    def test_interrupted_rename_keeps_the_entire_previous_edition(self):
        root,f,old=self.temp_archive();add_november(self.nbs,self.econ)
        with patch.object(Path,'replace',side_effect=OSError('fixture lock')),self.assertRaises(OSError):self.invoke(root)
        self.assertEqual(f.read_bytes(),old);self.assertEqual(list(root.iterdir()),[f])

    def validate(self, doc=None):
        gate.validate_monthly_briefs(doc or self.archive, self.nbs, self.econ, self.demand)

    def compile(self):
        return monthly.compile_archive(self.nbs, self.econ, self.archive)

    def test_repository_archive_is_current_and_regeneration_is_a_noop(self):
        nbs = monthly._load_nbs_months()
        econ = monthly._load_econ_monitor()
        archive = json.loads(monthly.OUT_PATH.read_text(encoding='utf-8'))
        self.assertEqual(monthly.compile_archive(nbs, econ, archive), archive)

    def test_growth_only_row_never_hides_quantities_or_invalid_percentages(self):
        p=next(p for p in self.econ['monthlyMainTable']['periods'] if p['periodId']=='2026-01_02')
        monthly.check_sector_pulls(p)
        for field,value in [('label','其中：其他行业'),('yoyPct',-101),('sharePct',0.55),('pullPp',0.5)]:
            a=copy.deepcopy(p)
            next(x for x in a['sectors'] if x['id']=='sec_high_tech_eq')[field]=value
            with self.subTest(field=field), self.assertRaises(ValueError):monthly.check_sector_pulls(a)
        e=copy.deepcopy(self.econ)
        for bad in [True,-110,'33.4']:
            e['emergingSubsectorsTable']['subsectors'][-1]['observations']['2026-10']['yoyPct']=bad
            with self.subTest(rate=bad),self.assertRaises(ValueError):monthly._services(e,'2026-10')

    def test_labeled_industry_pulls_badges_and_prose_cannot_disagree(self):
        for case in ('volumes','wind','valueAdded','subPull','amount','serviceBody','resident','ytd','double','serviceCode','source'):
            b,e=copy.deepcopy(self.october),copy.deepcopy(self.econ)
            f=b['headlineMetrics'];p=b['sections'][1]['paragraphs']
            if case=='volumes':f[4]['sub']='当月 99亿 / 186亿千瓦时'
            if case=='wind':f[5]['sub']='风电 +31.0% · 光伏 +33.7%'
            if case=='valueAdded':f[2]['value']='+5.3%'
            if case=='subPull':
                b['sections'][1]['cumulativeSectorPullTable'][4]['pullPp']=e['monthlyMainTable']['periods'][1]['sectors'][4]['pullPp']=0.98
            if case=='amount':p[2]=p[2].replace('1,111','1,117')
            if case=='serviceBody':p[2]=p[2].replace('186 ','99 ')
            if case=='resident':p[0]=p[0].replace('0.86','1.86')
            if case=='ytd':p[1]=p[1].replace('2.48','1.32')
            if case=='double':p[2]=p[2].replace('不重复加总','另行计入总量')
            if case=='serviceCode':e['emergingSubsectorsTable']['subsectors'].append(e['emergingSubsectorsTable']['subsectors'][-1])
            if case=='source':e['emergingSubsectorsTable']['subsectors'][-1]['observations']['2026-10']['yiKWh']=False
            with self.subTest(case=case),self.assertRaises(ValueError):monthly.audit_brief(b,self.nbs['2026-10'],e)

    def test_archived_october_actuals_and_idempotence(self):
        self.validate()
        self.assertEqual(self.compile(), self.archive)
        checks = self.october['numericAudit']['checks']
        actual = {(r['periodId'], r['indicator']): r['briefValue'] for r in checks}
        for period, name, value in [
            ('2026-10', '全社会用电量', 8709), ('2026-10', '全社会用电量同比', 1.6),
            ('2026-01_10', '全社会用电量', 89442), ('2026-01_10', '全社会用电量同比', 3.7),
            ('2026-10', '规模以上工业发电量', 7939.7), ('2026-10', '规模以上工业发电量同比', -2.1),
            ('2026-10', '水力发电量同比', -18.9), ('2026-10', '充换电服务业用电量同比', 59.4),
            ('2026-10', '互联网数据服务用电量同比', 34.7),
        ]:
            self.assertEqual(actual[period, name], value)
        for b in self.archive['briefs']:
            audit = b['numericAudit']
            self.assertNotIn('matchRatePct', audit)
            self.assertNotIn('None', json.dumps(b, ensure_ascii=False))
            self.assertTrue(audit['checks'])
            for row in audit['checks']:
                self.assertEqual(row['briefValue'], row['sourceValue'])
                self.assertTrue(row['source'] and row['location'])

    def test_swapped_monthly_and_cumulative_yoy_not_saved_by_other_occurrences(self):
        metrics = self.october['headlineMetrics']
        metrics[0]['sub'], metrics[1]['sub'] = metrics[1]['sub'], metrics[0]['sub']
        with self.assertRaises(ValueError):
            self.validate()

    def test_same_swapped_pulls_in_source_and_report_are_not_a_match(self):
        # Matching the source and preserving the total do not bind a bar to the correct industry.
        for pid, key in [('2026-10', 'sectorPullTable'), ('2026-01_10', 'cumulativeSectorPullTable')]:
            with self.subTest(period=pid):
                source = copy.deepcopy(self.econ)
                issue = copy.deepcopy(self.october)
                period = next(p for p in source['monthlyMainTable']['periods'] if p['periodId'] == pid)
                for table in (period['sectors'], issue['sections'][1][key]):
                    rows = {r['id']: r for r in table}
                    a, b = rows['secondary'], rows['residential']
                    a['pullPp'], b['pullPp'] = b['pullPp'], a['pullPp']
                with self.assertRaisesRegex(ValueError, pid + '.*拉动'):
                    monthly.audit_brief(issue, self.nbs['2026-10'], source)

    def test_swapped_table_total_yoy(self):
        sec = self.october['sections'][1]
        a, b = sec['sectorPullTable'][0], sec['cumulativeSectorPullTable'][0]
        a['yoyPct'], b['yoyPct'] = b['yoyPct'], a['yoyPct']
        with self.assertRaises(ValueError):
            self.validate()

    def test_swapped_narrative_yoy_or_wrong_object(self):
        for field in (self.october['keyTakeaways'], self.october['sections'][0]['paragraphs']):
            original = field[0]
            field[0] = original.replace('1.6%', 'SWAP').replace('3.7%', '1.6%').replace('SWAP', '3.7%')
            with self.assertRaises(ValueError):
                self.validate()
            field[0] = original
        self.october['headlineMetrics'][4]['value'] = '+34.7% / +59.4%'
        with self.assertRaises(ValueError):
            self.validate()

    def test_industry_badge_and_product_periods_cannot_be_reversed(self):
        metric = self.october['headlineMetrics'][3]
        with patch.dict(metric, {'sub': '当月 +8.5% / 累计 +6.5%'}), self.assertRaises(ValueError):
            self.validate()
        steel = self.october['sections'][2]['productTable'][0]
        steel['monthComparableYoYPct'], steel['cumComparableYoYPct'] = steel['cumComparableYoYPct'], steel['monthComparableYoYPct']
        with self.assertRaises(ValueError):
            self.validate()

    def test_audit_is_replayed_not_trusted(self):
        self.october['numericAudit']['checks'][0]['sourceValue'] = -1
        with self.assertRaises(ValueError):
            self.validate()
        self.october['numericAudit'] = {'matchedAnchors': 32, 'verifiedAnchors': 32, 'matchRatePct': 100}
        with self.assertRaises(ValueError):
            self.validate()

    def test_new_common_month_preserves_history_and_has_no_old_material(self):
        before = copy.deepcopy(self.archive)
        add_november(self.nbs, self.econ)
        with self.assertRaises(ValueError):
            self.validate()  # the original archive is no longer current
        doc = self.compile()
        self.validate(doc)
        self.assertEqual(doc['latestMatchedMonth'], '2026-11')
        self.assertEqual(doc['briefs'][1:], before['briefs'])
        new = doc['briefs'][0]
        self.assertEqual(new['headlineMetrics'][0]['sub'], '同比 +4.2%')
        self.assertEqual(new['headlineMetrics'][1]['sub'], '同比 +3.8%')
        self.assertEqual(new['compiledDate'], '2026-12-20')
        text = json.dumps(new, ensure_ascii=False)
        for stale in ('10月', '2026-10', '2026-01_10', 'None', '8,709', '89,442', '59.4%', '34.7%', '928.72', '25.99'):
            self.assertNotIn(stale, text)
        self.assertIn('未收录', text)
        new['headlineMetrics'][0]['sub'], new['headlineMetrics'][1]['sub'] = ('同比 +3.8%', '同比 +4.2%')
        with self.assertRaises(ValueError):
            self.validate(doc)

    def test_full_batch_gate_accepts_new_month_with_its_own_emerging_data(self):
        add_november(self.nbs, self.econ)
        src = self.econ['monthlyMainTable']['periods'][-2]['sourceUrl']
        for sub in self.econ['emergingSubsectorsTable']['subsectors']:
            if sub['id'] in ('EMERG-05', 'EMERG-06'):
                sub['observations']['2026-11'] = {
                    'status': 'published', 'sourceUrl': src, 'yiKWh': 123,
                    'yoyPct': 24.5 if sub['id'] == 'EMERG-05' else -0.4,
                }
        doc = self.compile()
        self.assertEqual(doc['briefs'][0]['headlineMetrics'][4]['value'], '-0.4% / +24.5%')
        self.demand['china']['national']['sectoralPeriods'].append({'period': '2026年1—11月', 'totalYiKWh': 98442, 'yoyPct': 3.8})
        output = io.StringIO()
        with (patch.object(monthly, '_load_nbs_months', return_value=self.nbs),
              patch.object(gate, 'ECON_PATH', Mock()) as e,
              patch.object(gate, 'BRIEF_PATH', Mock()) as b,
              patch.object(gate, 'DEMAND_JSON', Mock()) as d, redirect_stdout(output)):
            e.read_text.return_value = json.dumps(self.econ)
            b.read_text.return_value = json.dumps(doc)
            d.read_text.return_value = json.dumps(self.demand)
            gate.main()
        self.assertIn('latest=2026-11', output.getvalue())
        self.demand['china']['national']['sectoralPeriods'][-1]['yoyPct'] = 4.2
        with self.assertRaises(ValueError):
            self.validate(doc)

    def test_old_source_rolling_out_keeps_original_text_and_date_but_not_verification(self):
        del self.nbs['2026-09']
        doc = self.compile()
        self.validate(doc)
        current, previous = doc['briefs'][-1], self.archive['briefs'][-1]
        self.assertEqual(current, {**previous, 'numericAudit': monthly.pending_audit()})
        self.assertTrue(previous['numericAudit']['checks'])

    def test_after_polish_swapped_yoy_is_rejected(self):
        add_november(self.nbs, self.econ)
        def fake_polish(brief):
            brief['keyTakeaways'][0] = brief['keyTakeaways'][0].replace('4.2%', 'SWAP').replace('3.8%', '4.2%').replace('SWAP', '3.8%')
            return brief
        with patch.object(monthly, '_maybe_polish_with_deepseek', fake_polish), self.assertRaises(ValueError):
            self.compile()

    def test_single_source_does_not_advance(self):
        old_econ = copy.deepcopy(self.econ)
        add_november(self.nbs, self.econ)
        nov_econ, self.econ = self.econ, old_econ
        self.assertEqual(self.compile(), self.archive)
        self.econ = nov_econ
        del self.nbs['2026-11']
        self.assertEqual(self.compile(), self.archive)

    def test_renamed_old_sources_and_missing_cumulative_rejected(self):
        add_november(self.nbs, self.econ)
        periods = self.econ['monthlyMainTable']['periods']
        for record, field, wrong in [
            (self.nbs['2026-11'], 'month', '2026-10'),
            (self.nbs['2026-11'], 'sourceUrl', self.nbs['2026-10']['sourceUrl']),
            (periods[-2], 'publishDate', '2026-11-23'),
            (periods[-2], 'periodLabel', '2026年10月（当月）'),
            (periods[-1], 'sourceName', periods[0]['sourceName']),
            (periods[-1], 'sourceUrl', periods[0]['sourceUrl']),
            (periods[-1], 'totalYoYPct', 4.2),
            (self.nbs['2026-11']['indicators']['水力发电量'], 'yoyPct', None),
        ]:
            with self.subTest(field=field), patch.dict(record, {field: wrong}), self.assertRaises(ValueError):
                self.compile()
        periods.pop()
        with self.assertRaises(ValueError):
            self.compile()

    def test_prior_macro_release_is_not_a_new_month_source(self):
        add_november(self.nbs, self.econ)
        macro = self.econ['industrialProductsComparison']['macroPriceReference']['periods']
        macro['2026-11'] = copy.deepcopy(macro['2026-10'])
        with self.assertRaises(ValueError):
            self.compile()

    def test_relabelled_old_report_rejected_even_if_trigger_edited(self):
        add_november(self.nbs, self.econ)
        doc = self.compile()
        current = doc['briefs'][0]
        for key in ('sources', 'keyTakeaways', 'sections', 'headlineMetrics', 'numericAudit', 'periodTitle', 'triggerStatus'):
            with self.subTest(key=key), patch.dict(current, {key: self.october[key]}), self.assertRaises(ValueError):
                self.validate(doc)
        current['sections'][2] = self.october['sections'][2]
        with self.assertRaises(ValueError):
            self.validate(doc)


if __name__ == '__main__':
    unittest.main()
