"""Exercise packaging and local selection only against disposable, tiny fixtures."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
from tempfile import TemporaryDirectory
import unittest
from zipfile import ZipFile

SCRIPTS = Path(__file__).resolve().parents[1] / 'scripts'
sys.path.insert(0, str(SCRIPTS))
import local_release as release
from package_site import package_site


class LocalReleaseTests(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.src = self.base / 'source'
        self.store = self.base / 'record'

        def write(name, obj):
            path = self.src / name
            path.parent.mkdir(parents=True, exist_ok=True)
            text = obj if isinstance(obj, str) else json.dumps(obj, separators=(',', ':'))
            path.write_bytes(text.encode())

        write('index.html', '<head><link href="./style.css"><script src="./data/snapshot.js"></script>'
              '<script src="./app.js"></script></head>')
        write('app.js', 'load("lazy.js");')
        write('lazy.js', 'window.value=1;')
        write('style.css', 'body{}')
        write('assets/lab-wordmark.png', 'fixture')
        write('data/energy-statistics.csv', 'date,value\n2026-10,0\n')
        write('data/policies.json', {'items': [{'id': 'x'}]})
        write('data/policy-text/index.json', {'schemaVersion': 1, 'documents': {'x': {}}})
        write('data/lab-series/catalog.json', {'seriesCount': 1, 'observationCount': 1, 'series': [
            {'code': 'A0000001', 'count': 1, 'start': '2026', 'end': '2026'}]})
        with ZipFile(self.src / 'data/lab-series/batch-test.zip', 'w') as data:
            data.writestr('A0000001.csv', 'year,value\n2026,0\n')
        chunks = {}
        for i, key in enumerate(('digest', 'views', 'policies')):
            raw = json.dumps({'value': i, 'text': '<示例>'}, ensure_ascii=False, separators=(',', ':'))
            chunks[key] = {'_chunkHash': hashlib.sha256(raw.encode()).hexdigest()[:12]}
            write(f'data/chunks/{key}.json', raw)
            escaped = raw.replace('<', r'\u003c')
            write(f'data/chunks/{key}.js', 'window.LabIntelChunks=window.LabIntelChunks||{};'
                  f'window.LabIntelChunks["{key}"]={escaped};\n')
        write('data/snapshot.js', 'window.LabIntelData=' + json.dumps(chunks) + ';\n')

    def build(self, seq, suffix=''):
        site = self.base / f'preview-{seq}{suffix}'
        package_site(self.src, site, sequence=seq)
        return site

    def test_real_styles_are_bundled_in_source_order_and_sealed(self):
        import re
        html = (SCRIPTS.parent / 'index.html').read_text('utf8')
        tags = re.findall(r'<link rel="stylesheet" href="\./[a-z0-9-]+\.css">', html)
        self.assertEqual(len(tags), html.count('rel="stylesheet"'))
        parts = []
        for tag in tags:
            name = tag.split('./')[1].split('"')[0]
            shutil.copyfile(SCRIPTS.parent / name, self.src / name)
            parts.append((self.src / name).read_bytes().removeprefix(b'\xef\xbb\xbf'))
        index = self.src / 'index.html'
        index.write_text(index.read_text('utf8').replace('<link href="./style.css">','\n'.join(tags)), 'utf8')
        site = self.build(1)
        page = (site / 'index.html').read_text('utf8')
        combined = b'\n'.join(parts)
        version = hashlib.sha256(combined).hexdigest()[:12]
        self.assertEqual(page.count('rel="stylesheet"'), 1)
        self.assertIn(f'href="./lab-styles.{version}.css"', page)
        self.assertEqual((site / 'lab-styles.css').read_bytes(), combined)
        self.assertEqual((site / f'lab-styles.{version}.css').read_bytes(), combined)
        release.verify(site, 1)
        (self.src / 'rt-gallery.css').write_text('@import "other.css";', 'utf8')
        with self.assertRaisesRegex(ValueError, 'CSS directives'):
            self.build(2)

    def activate(self, site, seq, digest=None):
        if digest is None:
            digest = release.verify(site, seq)['sha256']
        return release.select(self.store, seq, site=site, sha256=digest)

    def test_cli_legacy_and_independent_preview(self):
        scripts = self.src / 'scripts'
        scripts.mkdir()
        for name in ('package_series.py', 'package_site.py', 'local_release.py'):
            shutil.copyfile(SCRIPTS / name, scripts / name)

        def cli(name, *args, ok=True):
            proc = subprocess.run([sys.executable, '-B', scripts / name, *args], cwd=self.src,
                                  capture_output=True, encoding='utf-8', errors='replace')
            self.assertEqual(proc.returncode == 0, ok, proc.stderr)
            return json.loads(proc.stdout) if ok and proc.stdout.strip() else None

        cli('package_site.py')
        legacy = self.src / '_site'
        self.assertTrue((legacy / 'index.html').is_file())
        self.assertFalse((legacy / release.MANIFEST).exists())
        (legacy / 'old.js').write_text('old')
        cli('package_site.py', ok=False)
        site = self.base / 'other'
        cli('package_site.py', '--output', site, ok=False)
        cli('package_site.py', '--output', site, '--sequence', '0', ok=False)
        self.assertFalse(site.exists())
        result = cli('package_site.py', '--output', site, '--sequence', '12')
        self.assertEqual((legacy / 'old.js').read_text(), 'old')
        self.assertFalse((site / 'old.js').exists())
        self.assertTrue((site / 'data/energy-statistics.csv').is_file())
        self.assertIn('window.LabScriptManifest=', (site / 'index.html').read_text('utf-8'))
        self.assertEqual(result, cli('local_release.py', 'verify', site, '--sequence', '12'))
        cli('local_release.py', 'verify', site, '--sequence', '11', ok=False)
        cli('local_release.py', 'activate', site, '--sequence', '12', '--store', self.store,
            '--sha256', result['sha256'])
        self.assertEqual(cli('local_release.py', 'history', '--store', self.store)['current']['sequence'], 12)
        cli('local_release.py', 'restore', '--store', self.store, ok=False)

    def test_refuse_reuse_or_nested_outputs_and_state(self):
        site = self.build(1)
        empty = self.base / 'empty'
        empty.mkdir()
        for target in (site, empty, site / 'sub', self.src / '_site' / 'sub'):
            with self.subTest(target=target), self.assertRaises((ValueError, FileExistsError)):
                package_site(self.src, target, sequence=2)
        with self.assertRaises(ValueError):
            release.select(site / 'store', 1, site=site, sha256=release.verify(site, 1)['sha256'])
        self.assertEqual(list(empty.iterdir()), [])
        self.assertFalse((site / 'store').exists())
        self.assertFalse((self.src / '_site').exists())
        release.verify(site, 1)

    def test_briefing_assets_cannot_be_left_out_of_a_new_manifest(self):
        (self.src / 'briefing.js').write_text('window.LabBriefing={};', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, 'briefing.css'):
            self.build(42)

    def test_missing_or_mixed_build_inputs_never_get_a_release(self):
        for path, replacement in [('lazy.js', None), ('data/energy-statistics.csv', None),
                                  ('index.html', b'<head><script src="./data/snapshot.js"></script></head>'),
                                  ('data/snapshot.js', b'window.LabIntelData=null;'),
                                  ('data/chunks/views.json', b'{}'), ('data/chunks/views.js', b'old'),
                                  ('data/chunks/digest.js', None), ('data/policy-text/index.json', b'{}')]:
            with self.subTest(path=path):
                target = self.src / path
                original = target.read_bytes()
                if replacement is None:
                    target.unlink()
                else:
                    target.write_bytes(replacement)
                with self.assertRaises((ValueError, FileNotFoundError)):
                    self.build(2)
                self.assertFalse((self.base / 'preview-2').exists())
                target.write_bytes(original)

    def test_late_release_and_explicit_restore_do_not_reset_high_water_mark(self):
        a, c = self.build(1), self.build(3)
        self.activate(a, 1)
        self.activate(c, 3)
        b = self.build(2)  # Finishes later than 3, despite starting from an older input.
        with self.assertRaises(ValueError):
            self.activate(b, 2)
        with self.assertRaises(ValueError):
            release.select(self.store, 2)  # Verified, but never selected.
        self.assertEqual(release.history(self.store)['current']['sequence'], 3)
        self.assertEqual(release.select(self.store, 1)['site'], str(a.resolve()))
        for site, seq in ((b, 2), (c, 3)):
            with self.assertRaises(ValueError):
                self.activate(site, seq)
        log = release.history(self.store)
        self.assertEqual(log['current']['sequence'], 1)
        self.assertEqual([row['action'] for row in log['events'] if not row['error']],
                         ['activate', 'activate', 'restore'])
        self.assertEqual(len(log['events']), 7)
        self.activate(self.build(4), 4)

    def test_mismatch_missing_tamper_extra_and_manifest_damage_keep_old_site(self):
        old, candidate = self.build(1), self.build(2)
        self.activate(old, 1)
        digest = release.verify(candidate, 2)['sha256']
        with self.assertRaises(ValueError):
            self.activate(candidate, 2, '0' * 64)
        with self.assertRaises(ValueError):
            self.activate(candidate, 3, digest)
        for name, data in [('lazy.js', b'window.value=0;'), ('data/chunks/views.json', None),
                           ('stale.js', b'extra'), (release.MANIFEST, b'{}')]:
            with self.subTest(name=name):
                path = candidate / name
                original = path.read_bytes() if path.exists() else None
                if data is None:
                    path.unlink()
                else:
                    path.write_bytes(data)
                with self.assertRaises(ValueError):
                    self.activate(candidate, 2, digest)
                self.assertEqual(release.history(self.store)['current']['site'], str(old.resolve()))
                if original is None:
                    path.unlink()
                else:
                    path.write_bytes(original)
        self.activate(candidate, 2, digest)

    def test_restore_rechecks_original_digest_even_for_valid_replacement(self):
        old, current = self.build(1), self.build(2)
        self.activate(old, 1)
        self.activate(current, 2)
        (self.src / 'lazy.js').write_text('window.value=9;')
        replacement = self.build(1, '-different')
        old.rename(self.base / 'old-original')
        replacement.rename(old)
        release.verify(old, 1)
        with self.assertRaises(ValueError):
            release.select(self.store, 1)
        self.assertEqual(release.history(self.store)['current']['site'], str(current.resolve()))

    def test_concurrent_verified_selection_serializes_before_explicit_restore(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Barrier
        first=self.build(1);self.activate(first,1)
        sites={n:self.build(n) for n in (2,3)}
        ready=Barrier(2)
        def activate(n):
            digest=release.verify(sites[n],n)['sha256'];ready.wait(timeout=8)
            try:self.activate(sites[n],n,digest)
            except ValueError as e:
                if 'not newer' not in str(e):raise
                return False
            return True
        with ThreadPoolExecutor(max_workers=2) as pool:
            a,b=pool.map(activate,[2,3]);self.assertTrue(b)
        self.assertEqual(release.history(self.store)['current']['sequence'],3)
        release.select(self.store,1)
        with self.assertRaises(ValueError):self.activate(sites[2],2)
        events=release.history(self.store)['events'];self.assertEqual(len(events),5)
        self.assertEqual([e['sequence']for e in events if not e['error']],([1,2,3,1] if a else [1,3,1]))

    def test_cannot_seal_disconnected_weekly_addendum(self):
        folder=self.src/'data/briefs';folder.mkdir();note=folder/'weekly-reading-notes.json'
        note.write_text('[{"briefId":"another"}]')
        with self.assertRaisesRegex(ValueError,'[Ww]eekly'):self.build(71)
        note.unlink();p=self.src/'data/snapshot.js';s=p.read_text('utf8');p.write_text(s.replace('={','={"weeklyReadingNotes":[{"briefId":"missing"}],',1))
        with self.assertRaisesRegex(ValueError,'[Ww]eekly'):self.build(72)

    def test_pointer_health_reports_lost_files_without_rewriting_selection_history(self):
        a=self.build(1);self.activate(a,1);log=release.history(self.store)
        self.assertTrue(log['health']['verified'])
        (a/'style.css').write_bytes(b'changed');now=release.history(self.store)
        self.assertFalse(now['health']['verified']);self.assertIn('style.css',now['health']['error'])
        self.assertEqual(log['events'],now['events'])
