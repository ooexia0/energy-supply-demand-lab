"""Exercise the real supervisor with local files and a network-free child process."""
import contextlib
import copy
import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT/'scripts'))
import refresh_data as job


class RefreshIntegrity(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root=Path(temp.name)
        (self.root/'scripts').mkdir(); (self.root/'data').mkdir()
        for name in ['sync_policy.py','sync_provinces.py','sync_energy.py','local_prices.py','build_snapshot.py']:
            (self.root/'scripts'/name).write_text('# offline fixture','utf8')
        for p in (patch.object(job,'DATA',self.root/'data'),patch.object(job,'ROOT',self.root),
                  patch.object(job,'today',return_value='2026-12-14',create=True)):
            p.start();self.addCleanup(p.stop)
        self.load('energy')

    def load(self,key):
        self.key=key
        self.script={'provinces':'sync_provinces.py','energy':'sync_energy.py','policies':'sync_policy.py'}[key]
        self.path=job.DATA/(key+'.json')
        self.old=json.loads((ROOT/'data'/(key+'.json')).read_bytes())
        self.old['asOf']='2026-12-12'
        if key=='policies':
            # Reconstruct the dated fixture before simulating a refresh. The current
            # catalogue also contains policies published after the simulated run.
            self.old['items']=[row for row in self.old['items'] if row['date']<=self.old['asOf']]
            self.assertGreaterEqual(len(self.old['items']),2)
        self.old['sync'].update(lastAttempt='2026-12-12',lastSuccess='2026-12-12')
        self.original=json.dumps(self.old).encode();self.path.write_bytes(self.original)
        self.new=copy.deepcopy(self.old);self.new['asOf']='2026-12-14'
        self.new['sync'].update(status='ok',lastAttempt='2026-12-14',lastSuccess='2026-12-14')
        for s in self.new['sync']['sources']:
            if s['status']!='archive':s.update(status='ok',lastSuccess='2026-12-14',lastAttempt='2026-12-14')

    def run_child(self,code=0,*,malformed=False,timeout=False,race=False):
        def fake(command,**opts):
            target=Path(command[1]).parent.parent/'data'/self.path.name
            target.write_bytes(b'{' if malformed else json.dumps(self.new).encode())
            if race:self.path.write_bytes(self.original+b'\n')
            if timeout:raise subprocess.TimeoutExpired('sync',430)
            return subprocess.CompletedProcess(command,code)
        with patch.object(job.subprocess,'run',side_effect=fake),contextlib.redirect_stdout(io.StringIO()):
            return job.refresh((self.key,self.script))[1]

    def kept(self,**kw):
        self.assertEqual(self.run_child(**kw),'failed')
        doc=json.loads(self.path.read_bytes())
        self.assertEqual(doc['sync']['lastAttempt'],'2026-12-14')
        self.assertEqual(doc['sync']['lastSuccess'],self.old['sync']['lastSuccess'])
        self.assertEqual({**doc,'sync':self.old['sync']},self.old)

    def test_nonzero_partial_wrongly_reported_success_and_corrupt_children(self):
        for what in ['timeout','malformed','failed','partial','wrong-success','stale','future','invalid-day','lost-row','rolled-back','unrelated-unit','bool','half-status','stale-source']:
            with self.subTest(what=what):
                self.load('energy');rows=self.new['series'];sync=self.new['sync']
                rows[0]['points'][-1]['value']+=1
                if what in ('failed','partial'):sync['status']=what
                if what=='partial':sync['lastSuccess']='2026-12-12';sync['sources'][2]['status']='error'
                if what=='stale':sync.update(lastAttempt='2026-12-12',lastSuccess='2026-12-12')
                if what=='future':self.new['asOf']='2026-12-15'
                if what=='invalid-day':rows[0]['points'][-1]['period']='2025-02-30'
                if what=='lost-row':rows.pop()
                if what=='rolled-back':rows[1]['points'].pop()
                if what=='unrelated-unit':rows[1]['unit']='MW'
                if what=='bool':rows[0]['points'][-1]['value']=True
                if what=='stale-source':sync['sources'][1]['lastSuccess']='2026-12-11'
                if what=='half-status':sync['sources'][0]['status']='error'
                self.kept(malformed=what=='malformed',timeout=what=='timeout',code=int(what in ('partial','wrong-success')))

    def test_partial_does_not_claim_success_or_change_failed_series(self):
        for changed in (False, True):
            self.load('provinces');s=self.new['sync'];s.update(status='partial',lastSuccess='2026-12-12')
            s['sources'][0].update(status='error',lastSuccess='2026-12-12')
            self.new['series'][5]['points'][-1]['value']+=1
            if changed:
                self.new['series'][0]['points'][-1]['value']+=1
                self.kept()
            else:
                self.assertEqual(self.run_child(),'partial');self.assertEqual(json.loads(self.path.read_bytes()),self.new)

    def test_fresh_policy_timestamp_accepted_but_missing_policy_is_not(self):
        for drop in (False, True):
            self.load('policies');stamp='2026-12-14T12:01:02+08:00'
            self.new['sync'].update(lastAttempt=stamp,lastSuccess=stamp)
            if drop:self.new['items'].pop();self.kept()
            else:
                self.assertEqual(self.run_child(),'ok')
                self.assertEqual(json.loads(self.path.read_bytes()),self.new)

    def test_fresh_policy_timestamp_does_not_allow_future_disclosures(self):
        self.load('policies')
        stamp='2026-12-14T12:01:02+08:00'
        self.new['sync'].update(lastAttempt=stamp,lastSuccess=stamp)
        self.new['items'][0]['date']='2026-12-15'
        self.kept()

    def test_late_worker_must_not_replace_intervening_revision(self):
        with self.assertRaises(RuntimeError):self.run_child(race=True)
        self.assertEqual(self.path.read_bytes(), self.original+b'\n')

    def test_real_child_writes_only_a_disposable_copy(self):
        marker=self.root/'visited.txt'
        (self.root/'scripts'/self.script).write_text(f'''from pathlib import Path
import json
p=Path(__file__).resolve().parents[1]/'data'/'energy.json'
Path({str(marker)!r}).write_text(str(p))
p.write_bytes(b'not json')
''','utf8')
        with contextlib.redirect_stdout(io.StringIO()):self.assertEqual(job.refresh((self.key,self.script))[1],'failed')
        child=Path(marker.read_text());self.assertNotEqual(child,self.path);self.assertFalse(child.exists())
        self.assertEqual(json.loads(self.path.read_bytes())['series'],self.old['series'])
