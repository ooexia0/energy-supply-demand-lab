import copy
import json
import os
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import generate_monthly_econ_brief as monthly
import build_special_aidc_report as special
from brief_review import hold_candidate


class EditorialReview(unittest.TestCase):
    def test_review_rerun_preserves_signature(self):
        with TemporaryDirectory() as tmp:
            items = [{'briefId': 'FIRST', 'keyTakeaways': ['研究稿']}]
            path = hold_candidate(Path(tmp), 'monthly', items)
            signed = {**json.loads(path.read_text('utf-8')), 'status': 'approved', 'reviewer': 'Test'}
            path.write_text(json.dumps(signed), encoding='utf-8')
            self.assertEqual(hold_candidate(Path(tmp), 'monthly', items), path)
            self.assertEqual(json.loads(path.read_text('utf-8')), signed)

    def test_monthly_polish_stays_out_of_public_artifact(self):
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {'DEEPSEEK_API_KEY': ''}):
            path = Path(tmp) / 'fixture.json'
            original = monthly.OUT_PATH.read_bytes()
            path.write_bytes(original)
            with patch.object(monthly, 'OUT_PATH', path), patch.object(monthly, 'ROOT', Path(tmp)), \
                 patch.object(sys, 'argv', ['monthly', '--force', '--deepseek-polish']):
                monthly.main()
            self.assertEqual(path.read_bytes(), original)
            draft = next((Path(tmp) / 'data/review/reconciliation/monthly').glob('*.json'))
            self.assertEqual(json.loads(draft.read_text('utf-8'))['status'], 'pending_human_review')

    def test_special_polish_cannot_overwrite_signed_edition(self):
        with TemporaryDirectory() as tmp, patch.dict(os.environ, {'DEEPSEEK_API_KEY': ''}):
            archive = json.loads(special.OUT_PATH.read_text('utf-8'))
            a, b, c = archive['briefs'][:3]
            retained = {r['briefId']:r for r in archive['briefs'][3:]}
            with patch.object(special, 'ROOT', Path(tmp)), patch.object(special, '_write_archive') as save, \
                 patch.object(special, '_read_archive', return_value=(b'', copy.deepcopy(archive), retained)), \
                 patch.object(special, 'build_aidc_monograph', return_value=a), \
                 patch.object(special, 'build_ev_v2g_monograph', return_value=b), \
                 patch.object(special, 'build_h2_electrification_monograph', return_value=c), \
                 patch.object(sys, 'argv', ['special', '--deepseek-polish']):
                special.main()
            save.assert_not_called()
            draft = next((Path(tmp) / 'data/review/reconciliation/special').glob('*.json'))
            self.assertEqual(len(json.loads(draft.read_text('utf-8'))['issues']), 3)


class SundayRebuild(unittest.TestCase):
    def test_sunday_draft_does_not_overwrite_editorial_work_on_same_day_retry(self):
        import synthesize_domain_trends as trends
        source=trends.load_sources()
        with TemporaryDirectory() as tmp,patch.dict(os.environ,{'DEEPSEEK_API_KEY':''}), \
            patch.object(trends,'ROOT',Path(tmp)),patch.object(trends,'TRENDS_DIR',Path(tmp)/'live'), \
            patch.object(trends,'REVIEW_DIR',Path(tmp)/'queue'),patch.object(trends,'load_sources',return_value=source), \
            patch.object(trends,'call_deepseek_for_card',side_effect=AssertionError('network')), \
            patch.object(sys,'argv',['synth','--mode','draft-deepseek','--trigger','weekly_routine','--auto-publish']):
            trends.TRENDS_DIR.mkdir();live=trends.TRENDS_DIR/'domain-trends.json';original=(ROOT/'data/trends/domain-trends.json').read_bytes();live.write_bytes(original)
            sample={c['cardId']:c for c in json.loads(original)['cards']}
            def fixture(_key,_model,card,**kw):return copy.deepcopy(sample[card['cardId']])
            with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'offline-fixture'}),patch.object(trends,'call_deepseek_for_card',side_effect=fixture):
                self.assertEqual(trends.main(),0)
            path,=trends.REVIEW_DIR.glob('draft*.json');candidate=json.loads(path.read_bytes());self.assertEqual(candidate['cardCount'],49)
            self.assertEqual(candidate['status'],'pending_human_review');candidate['reviewer']='模拟评阅';candidate['status']='returned'
            saved=json.dumps(candidate).encode();path.write_bytes(saved)
            with patch.dict(os.environ,{'DEEPSEEK_API_KEY':'offline-fixture'}),patch.object(trends,'call_deepseek_for_card',side_effect=fixture):
                self.assertEqual(trends.main(),0)
            self.assertTrue(path.read_bytes()==saved,'replaying the same draft reset the reviewer record')
            self.assertEqual(len(list(trends.REVIEW_DIR.glob('draft*.json'))),1)
            self.assertEqual(live.read_bytes(),original)

    def test_no_key_means_no_template_draft_and_no_change_to_published_text(self):
        import synthesize_domain_trends as trends
        with TemporaryDirectory() as tmp,patch.dict(os.environ,{'DEEPSEEK_API_KEY':''}), \
             patch.object(trends,'TRENDS_DIR',Path(tmp)/'live'),patch.object(trends,'REVIEW_DIR',Path(tmp)/'queue'), \
             patch.object(sys,'argv',['synth','--mode','draft-deepseek','--auto-publish']):
            self.assertEqual(trends.main(),0);self.assertEqual(list(Path(tmp).iterdir()),[])

    def test_retention_never_deletes_pending_or_reviewed_records_and_saves_index_first(self):
        import archive_old_drafts as archive
        with TemporaryDirectory() as tmp,patch.object(archive,'REVIEW_DIR',Path(tmp)):
            where=Path(tmp)/'trends';where.mkdir();day=archive.dt.date(2026,12,13)
            for n,status in enumerate(('pending_human_review','returned','approved','superseded','published','pending_human_review')):
                (where/f'draft-2026-12-0{n+1}.json').write_text(json.dumps(dict(status=status,cards=[],reviewer='review' if n==4 else '')))
            with patch.object(archive,'save_manifest',side_effect=OSError('locked')),self.assertRaises(OSError):
                archive.prune_trends_drafts(1,day)
            self.assertEqual(len(list(where.glob('draft*'))),6)
            self.assertEqual(archive.prune_trends_drafts(1,day)[0],1)
            self.assertFalse((where/'draft-2026-12-04.json').exists());self.assertEqual(len(list(where.glob('draft*'))),5)
