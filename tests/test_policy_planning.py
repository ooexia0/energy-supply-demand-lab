"""Offline regressions for the cited clauses, 31-province shares and special-report builders."""
from __future__ import annotations

import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from decimal import Decimal

ROOT = Path(__file__).resolve().parents[1]
PAN = Path('data/planning/china-15fyp-panorama.json')
ATLAS = Path('assets/public-data/provincial-supply-demand-atlas.json')
DOMESTIC = Path('data/planning/domestic-plans.json')
REPORTS = Path('data/briefs/special-research-reports.json')
FYP = 'SPECIAL-15FYP-2026-2030'
IDS = ['SPECIAL-AIDC-2028-2040', 'SPECIAL-EV-V2G-2028-2040', 'SPECIAL-H2-ELEC-2028-2040', FYP]


def load(path: Path):
    return json.loads(path.read_text(encoding='utf-8-sig'))


def save(path: Path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


class PolicyEvidence(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.policy = load(ROOT / 'data/policy-text/index.json')['documents']
        cls.pan = load(ROOT / PAN)
        cls.reports = load(ROOT / REPORTS)['briefs']

    def test_capacity_price_original_clause_and_current_limits(self):
        cards = load(ROOT / 'data/knowledge/mechanism-cards.json')['cards']
        card = next(c for c in cards if c['id'] == 'MECH-07')
        docs = {d['docCode']: d['url'] for d in card['basisDocuments']}
        self.assertEqual(docs['发改价格〔2023〕1501号'], self.policy['coal-capacity-1501']['url'])
        self.assertEqual(docs['发改价格〔2026〕114号'], self.policy['capacity-114']['url'])
        original = next(s for s in self.policy['coal-capacity-1501']['paragraphs'] if s.startswith('（四）容量电费考核。'))
        clause = original.split('。')[1]
        limits = card['keyParametersAndBoundaries']
        self.assertIn(clause, limits)
        self.assertIn('二（四）', limits)
        self.assertIn('发改价格〔2026〕114号', limits)
        self.assertIn('五（三）', limits)
        self.assertIn('省级', limits)
        self.assertIn('待人工终审', card['effectiveAndCutoffDate'])
        self.assertEqual(card['lastManualVerifiedDate'], '2026-12-10')
        self.assertEqual(card['reviewStatus'], 'pending_manual_review')
        self.assertNotIn('全国所有省份', card['coreMechanism'])

    def test_distribution_capacity_is_not_installed_capacity(self):
        attachment = next(a for a in self.policy['power-plan-942']['attachments'] if a['format'] == 'pdf')
        table = '\n'.join(attachment['paragraphs'])
        metric = next(m for m in self.pan['statutoryIndicators15'] if m['metric'] == '配电网承载分布式新能源能力')
        self.assertRegex(table, r'8\s+配电网承载分布式新能源能力（亿千瓦）\s+5\s+9\s+预期性')
        self.assertEqual((float(metric['val2025']), float(metric['val2030']), metric['attr']), (5, 9, '预期性'))
        self.assertIn('942号', metric['sourceDoc'])
        self.assertIn('专栏1第8项', metric['sourceDoc'])
        self.assertEqual(metric['sourceUrl'], attachment['url'])
        self.assertIn('80%', metric['note'])
        self.assertIn('并网装机', metric['note'])
        self.assertRegex(''.join(self.reports[3]['keyTakeaways']), r'配电网承载分布式新能源能力[^。]*5亿千瓦[^。]*9亿千瓦[^。]*80%')

    def test_each_group_against_its_own_unrounded_atlas_denominator(self):
        atlas = load(ROOT / ATLAS)['provinces']
        rows = self.pan['provinces31']
        self.assertEqual(len(rows), 31)
        self.assertEqual({r['code'] for r in rows}, set(atlas))
        demand = {r['name']: Decimal(str(atlas[r['code']]['demand2025'])) for r in rows}
        total = sum(demand.values())
        self.assertEqual(total, Decimal('103681.96'))
        groups = self.pan['archetypes4']
        self.assertEqual([len(a['provinces']) for a in groups], [10, 7, 6, 8])
        self.assertCountEqual([p for a in groups for p in a['provinces']], demand.keys())
        prose = ''.join(next(s for s in self.reports[3]['sections'] if s['sectionId'] == 'SEC-15FYP-4')['paragraphs'])
        self.assertIn(f'{total:,.2f}', prose)
        for i, group in enumerate(groups):
            members = [r for r in rows if r['archetypeId'] == group['id']]
            self.assertCountEqual(group['provinces'], [r['name'] for r in members])
            for row in members:
                self.assertEqual(Decimal(str(row['actual2025']['demandYiKwh'])), demand[row['name']])
            pct = sum(demand[n] for n in group['provinces']) / total * 100
            self.assertEqual(f"{group['shareDemand2025Pct']:.2f}", f'{pct:.2f}')
            self.assertRegex(prose, '第' + '一二三四'[i] + r'类[^。]*?' + re.escape(f'{pct:.2f}%'))

    def test_provincial_difference_is_not_an_interchange_measurement(self):
        rows = self.pan['provinces31']
        for p in rows:
            a = p['actual2025']
            self.assertAlmostEqual(a['netImportYiKwh'], a['demandYiKwh'] - a['genYiKwh'], places=2)
            self.assertEqual(a['selfSuffPct'], round(a['genYiKwh'] * 100 / a['demandYiKwh'], 1))
            self.assertNotRegex(str(p), r'净受入|净外送|自给率|外电依赖')
        table = self.reports[3]['sections'][3]['customTables'][0]
        self.assertIn('统计差额', table['headers'][2])
        self.assertEqual(table['rows'][0]['bal2025'], '9589.70（+2118.73）')
        for row in table['rows']:
            self.assertEqual(len(row['prov'].split(' / ')), len(row['bal2025'].split(' / ')))
            self.assertEqual(len(row['prov'].split(' / ')), len(row['clean2025'].split(' / ')))

    def test_no_static_verification_claim(self):
        self.assertEqual([b['briefId'] for b in self.reports], IDS)
        for report in self.reports:
            audit = report['numericAudit']
            self.assertEqual(audit['scope'], 'unverified')
            self.assertEqual(audit['checks'], [])
            self.assertTrue(all((ROOT / fn).is_file() for fn in audit['sourceFiles']))
            self.assertFalse({'verifiedAnchors', 'matchedAnchors', 'matchRatePct'} & audit.keys())
            for text in [audit['auditRule'], report['toolbarStatusText']]:
                self.assertIn('未独立核验', text)
                self.assertNotRegex(text, '100%|核验通过|核验已通过')


class ReportBuildCopies(unittest.TestCase):
    """Execute only the two specified builders, in a disposable miniature checkout."""
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        for rel in [PAN, DOMESTIC, REPORTS, ATLAS, 'scripts/build_15fyp_panorama.py',
                    'scripts/build_special_aidc_report.py', 'scripts/brief_review.py', 'data/forecast/aidc-4region-2028-2040.json',
                    'data/forecast/dual-scale-forecast-benchmarks.json', 'data/econ/power-economy-monitor.json',
                    'assets/public-data/world-energy.json']:
            (self.root / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(ROOT / rel, self.root / rel)
        self.path = self.root / REPORTS

    def run_builder(self, script='build_special_aidc_report.py', *, succeeds=True):
        env = {**os.environ, 'DEEPSEEK_API_KEY': '', 'DEEPSEEK_BRIEF_POLISH': '0', 'PYTHONUTF8': '1'}
        result = subprocess.run([sys.executable, '-B', 'scripts/' + script], cwd=self.root, env=env,
                                capture_output=True, text=True, encoding='utf-8', timeout=20)
        self.assertEqual(result.returncode == 0, succeeds, result.stdout + result.stderr)
        return result.stdout + result.stderr

    def test_weekly_build_preserves_other_reports_and_metadata(self):
        doc = load(self.path)
        doc['briefs'][3]['manualNote'] = '本地手工修订保留'
        extra = dict(doc['briefs'][3], briefId='SPECIAL-OTHER')
        doc['briefs'].append(extra)
        doc['totalMonographs'] = 5
        doc['latestBriefId'] = extra['briefId']
        doc['edition'] = 'retain'
        save(self.path, doc)
        # Omit a builder-owned report so that a no-op copy cannot pass this test.
        incomplete = load(self.path)
        incomplete['briefs'].pop(1)
        incomplete['totalMonographs'] -= 1
        save(self.path, incomplete)
        self.run_builder()
        merged = load(self.path)
        self.assertEqual([b['briefId'] for b in merged['briefs']], IDS + [extra['briefId']])
        self.assertEqual(merged['briefs'][3:], doc['briefs'][3:])
        self.assertEqual({k: v for k, v in merged.items() if k != 'briefs'},
                         {k: v for k, v in doc.items() if k != 'briefs'})
        for b in merged['briefs'][:3]:
            self.assertEqual(b['numericAudit']['scope'], 'unverified')
            self.assertEqual(b['numericAudit']['checks'], [])
            self.assertIn('未独立核验', b['toolbarStatusText'])
        first = self.path.read_bytes()
        self.run_builder()
        self.assertEqual(self.path.read_bytes(), first)

    def test_missing_or_broken_foreign_reports_do_not_publish_partial_series(self):
        original = load(self.path)
        fourth = original['briefs'][3]
        for bad in [original['briefs'][:3], original['briefs'] + [fourth],
                    original['briefs'][:3] + [dict(fourth, sections=[])],
                    original['briefs'][:3] + [dict(fourth, sections=[fourth['sections'][0]] * 5)],
                    original['briefs'][:3] + [dict(fourth, sources=[])]]:
            with self.subTest(n=len(bad)):
                save(self.path, dict(original, briefs=bad, totalMonographs=len(bad)))
                before = self.path.read_bytes()
                self.assertIn(FYP, self.run_builder(succeeds=False))
                self.assertEqual(before, self.path.read_bytes())
        self.path.unlink()
        self.assertIn(FYP, self.run_builder(succeeds=False))
        self.assertFalse(self.path.exists())

    def test_planning_drafts_match_corrected_fields_on_original_data(self):
        self.run_builder('build_15fyp_panorama.py')
        review = self.root / 'data/review/planning'
        draft = load(review / PAN.name)
        published = load(ROOT / PAN)
        for section in ('statutoryIndicators15', 'archetypes4', 'headlineStats', 'scopeNotes'):
            self.assertEqual(draft[section], published[section])
        draft_report = load(review / (FYP + '.json'))
        reviewed = load(self.path)['briefs'][3]
        for field in ('keyTakeaways', 'numericAudit', 'toolbarStatusText'):
            self.assertEqual(draft_report[field], reviewed[field])
        self.assertEqual(draft_report['sections'][3], reviewed['sections'][3])

    def test_planning_draft_recomputes_each_share_without_overwriting_reviewed_files(self):
        atlas = load(self.root / ATLAS)
        atlas['provinces']['44']['demand2025'] += 1000
        save(self.root / ATLAS, atlas)
        existing = {p: (self.root / p).read_bytes() for p in [PAN, DOMESTIC, REPORTS]}
        self.run_builder('build_15fyp_panorama.py')
        for path, data in existing.items():
            self.assertEqual((self.root / path).read_bytes(), data)
        review = self.root / 'data/review/planning'
        pan = load(review / PAN.name)
        report = load(review / (FYP + '.json'))
        prose = ''.join(s for section in report['sections'] for s in section['paragraphs'])
        for group in pan['archetypes4']:
            group_sum = sum(r['actual2025']['demandYiKwh'] for r in pan['provinces31'] if r['archetypeId'] == group['id'])
            pct = round(group_sum / 104681.96 * 100, 2)
            self.assertEqual(group['shareDemand2025Pct'], pct)
            self.assertIn(f'{pct:.2f}%', prose)

    def test_reject_invalid_group_membership_or_demand(self):
        for patch in [dict(name='江苏'), dict(demand2025=None), dict(demand2025=0)]:
            with self.subTest(patch=patch):
                atlas = load(ROOT / ATLAS)
                atlas['provinces']['44'].update(patch)
                save(self.root / ATLAS, atlas)
                self.run_builder('build_15fyp_panorama.py', succeeds=False)
                self.assertFalse((self.root / 'data/review/planning' / PAN.name).exists())


if __name__ == '__main__':
    unittest.main()
