"""Offline preview receipts and selection history. Never writes into an existing preview."""
import argparse
from contextlib import closing
import hashlib
import json
from pathlib import Path
import re
import sqlite3

MANIFEST = 'release-manifest.json'
DATABASE = 'local-release.sqlite3'


def outside_preview(path):
    for parent in (path, *path.parents):
        if parent.name == '_site' or (parent / MANIFEST).exists() or (parent / 'index.html').exists():
            raise ValueError(f'Keep outputs and history outside existing previews: {parent}')


def check_sequence(n):
    if type(n) is not int or not 0 < n < 2**63:
        raise ValueError('Use a positive integer sequence below 2**63.')
    return n


def _inventory(site):
    files = {}

    def visit(folder):
        for path in folder.iterdir():
            if path.is_symlink() or getattr(path, 'is_junction', lambda: False)():
                raise ValueError(f'Linked entry: {path}')
            if path.is_dir():
                visit(path)
            elif not path.is_file():
                raise ValueError(f'Not a regular file: {path}')
            elif path != site / MANIFEST:
                with path.open('rb') as stream:
                    digest = hashlib.sha256()
                    for block in iter(lambda: stream.read(1024 * 1024), b''):
                        digest.update(block)
                    name = path.relative_to(site).as_posix()
                    files[name] = {'bytes': stream.tell(), 'sha256': digest.hexdigest()}

    visit(site)
    return files


def _check_dependencies(site, files):
    # A consistent hash list alone cannot detect a file already missing when it was made.
    def require(name):
        if name not in files:
            raise ValueError(f'Missing required file: {name}')
        return files[name]['sha256']

    for name in ('index.html', 'app.js', 'data/snapshot.js', 'data/energy-statistics.csv',
                 'assets/lab-wordmark.png', 'assets/lab-series/catalog.json', 'assets/lab-series/energy-monitoring.zip'):
        require(name)
    html = (site / 'index.html').read_text('utf-8')
    policy_index = 'data/policy-text/index.json'
    policy_hash = require(policy_index)[:12]
    if f'name="policy-text-version" content="{policy_hash}"' not in html:
        raise ValueError('Policy reading index version mismatch.')
    for doc in json.loads((site / policy_index).read_bytes())['documents'].values():
        for attachment in doc.get('attachments', []):
            if attachment.get('path'):
                require(attachment['path'].removeprefix('./'))
    match = re.search(r'window\.LabScriptManifest=(\{.*?\});</script>', html)
    if not match:
        raise ValueError('Missing script manifest in index.html.')
    scripts = json.loads(match[1])
    app = (site / 'app.js').read_text('utf-8')
    for script in re.findall(r'''["'](?:\./)?([\w-]+\.js)["']''', app):
        if script not in scripts:
            raise ValueError(f'Missing lazy script: {script}')
    for name, url in scripts.items():
        if url != f'./{name[:-3]}.{require(name)[:12]}.js' or require(url[2:]) != require(name):
            raise ValueError(f'Lazy script version mismatch: {name}')
    entries = {'app.js', 'data/snapshot.js'}
    for url in re.findall(r'(?:href|src)="\./([^"?]+)"', html):
        digest = require(url)
        if url.endswith(('.js', '.css')):
            alias = url.replace(f'.{digest[:12]}.', '.')
            if alias == url or require(alias) != digest:
                raise ValueError(f'Browser asset version mismatch: {url}')
            entries.discard(alias)
    if entries:
        raise ValueError(f'Missing script reference in index.html: {sorted(entries)}')

    # The HTTP and file:// loaders use different chunk files. Check both against the snapshot.
    text = (site / 'data/snapshot.js').read_text('utf-8')
    if not text.startswith('window.LabIntelData='):
        raise ValueError('Invalid snapshot entry point.')
    snapshot, _ = json.JSONDecoder().raw_decode(text.removeprefix('window.LabIntelData='))
    note_path = 'data/briefs/weekly-reading-notes.json'
    if note_path in files or (isinstance(snapshot, dict) and 'weeklyReadingNotes' in snapshot):
        require(note_path)
        notes = json.loads((site / note_path).read_bytes())
        if not isinstance(notes,list) or not notes or notes != snapshot.get('weeklyReadingNotes'):
            raise ValueError('Weekly reading notes differ from the snapshot.')
        archive_path='data/briefs/weekly-reference-briefs.json'
        require(archive_path)
        archive=json.loads((site / archive_path).read_bytes())
        seen=set()
        for note in notes:
            uid=note.get('briefId')
            issues=[b for b in archive['briefs'] if b.get('briefId')==uid]
            if (uid in seen or len(issues)!=1 or not note.get('sourceVersion') or
                    note['sourceVersion']!=issues[0].get('sourceVersion') or note.get('reviewStatus')!='pending' or
                    sum(v.get('url')==note.get('url') and v.get('claim')==note.get('original') and
                        v.get('date')==note.get('publication') for v in issues[0]['pressAndAgencyViews'])!=1):
                raise ValueError('Weekly note is not bound to a unique archived extract.')
            seen.add(uid)
    if isinstance(snapshot, dict) and snapshot.get('southMonthly'):
        for name in ('data/econ/south-monthly-sources.json', 'data/econ/power-economy-monitor.json',
                     'data/forecast/monthly-replay.json', 'data/forecast/dual-scale-forecast-benchmarks.json',
                     'assets/public-data/rag-corpus.json', 'park-schedule.js', 'regional-reconciliation.js',
                     'fuel-security.js', 'batch6-forecast.js', 'batch4-econ.js'):
            require(name)
        for source in snapshot['southMonthly']['sources'].values():
            if source['url'].startswith('./'):
                require(source['url'][2:])
        for code in ('S0027235', 'S5122457', 'S5134474', 'S5111905', 'S0071174', 'S0117127'):
            require(f'assets/lab-series/points/{code}.csv')
    # Preserve verification of earlier releases; enforce the additional research
    # attachments on builds that actually offer one-page briefing sheets.
    if 'briefing.js' in scripts:
        for name in ('briefing.css', 'batch5-short-term.js', 'domain-trends.js',
                     'data/short-term/short-term-reports.json', 'data/trends/domain-trends.json',
                     'data/briefs/weekly-reference-briefs.json', 'data/briefs/monthly-power-econ-briefs.json',
                     'data/briefs/special-research-reports.json', 'assets/public-data/world-energy.json',
                     'assets/public-data/electricity-demand.json'):
            require(name)
        short = json.loads((site / 'data/short-term/short-term-reports.json').read_bytes())
        for report in short['reports']:
            for src in report['evidenceSources'].values():
                if src['url'].startswith('./'):
                    require(src['url'][2:])
    # Old releases have neither a readings section nor a reader that requests it.
    if isinstance(snapshot,dict) and ('decisionReadings' in snapshot or 'decisionDigest' in snapshot or
            ('briefing.js' in scripts and 'decisionReadings' in (site/'briefing.js').read_text('utf8'))):
        if __package__:
            from . import decision_readings as readings
        else:
            import decision_readings as readings
        notes = snapshot.get('decisionReadings')
        if not notes or readings.digest(notes) != snapshot.get('decisionDigest'):
            raise ValueError('Missing or inconsistent decision readings.')
        sources = readings.originals(json.loads((site/'data/short-term/short-term-reports.json').read_bytes()),
                                     json.loads((site/'data/briefs/monthly-power-econ-briefs.json').read_bytes()),
                                     snapshot.get('southMonthly'))
        readings.verify_links(notes, sources)
        readings.verify_files(snapshot.get('decisionSources'), require)
        for note in notes.values():
            for _,url in note['sources']:
                if url.startswith('./'):
                    require(url[2:])
    for key in ('policies', 'views', 'digest'):
        base = f'data/chunks/{key}'
        stub = snapshot.get(key) if isinstance(snapshot, dict) else None
        if not isinstance(stub, dict) or stub.get('_chunkHash') != require(base + '.json')[:12]:
            raise ValueError(f'Snapshot chunk version mismatch: {key}')
        require(base + '.js')
        js = (site / (base + '.js')).read_text('utf-8').strip()
        prefix = 'window.LabIntelChunks=window.LabIntelChunks||{};' + f'window.LabIntelChunks["{key}"]='
        raw = (site / (base + '.json')).read_text('utf-8')
        escaped = raw.replace('<', r'\u003c').replace('\u2028', r'\u2028').replace('\u2029', r'\u2029')
        if js != prefix + escaped + ';':
            raise ValueError(f'Offline chunk version mismatch: {key}')


def _manifest(sequence, files):
    record = {'schema': 1, 'sequence': check_sequence(sequence), 'files': files}
    return (json.dumps(record, sort_keys=True, separators=(',', ':'), ensure_ascii=False) + '\n').encode()


def seal(site, sequence):
    with (site / MANIFEST).open('xb') as out:
        out.write(_manifest(sequence, _inventory(site)))
    return verify(site, sequence)


def verify(site, sequence, sha256=None):
    site = Path(site).resolve()
    raw = (site / MANIFEST).read_bytes()
    digest = hashlib.sha256(raw).hexdigest()
    if sha256 is not None and digest != sha256:
        raise ValueError('Manifest SHA-256 differs from the build receipt.')
    record = json.loads(raw)
    if not isinstance(record, dict) or record.get('sequence') != check_sequence(sequence):
        raise ValueError(f'Expected sequence {sequence}.')
    actual = _inventory(site)
    if raw != _manifest(sequence, actual):
        expected = record.get('files')
        if isinstance(expected, dict):
            for name in sorted(expected.keys() | actual.keys()):
                if expected.get(name) != actual.get(name):
                    kind = 'extra' if name not in expected else 'missing' if name not in actual else 'changed'
                    raise ValueError(f'{kind}: {name}')
        raise ValueError('Invalid manifest format or schema.')
    _check_dependencies(site, actual)
    return {'site': str(site), 'sequence': sequence, 'sha256': digest, 'files': len(actual),
            'bytes': sum(item['bytes'] for item in actual.values())}


def history(store):
    db_path = (Path(store) / DATABASE).resolve()
    with closing(sqlite3.connect(db_path.as_uri() + '?mode=ro', uri=True)) as db:
        db.row_factory = sqlite3.Row
        events = [dict(row) for row in db.execute('SELECT * FROM events ORDER BY id')]
    current = next((e for e in reversed(events) if e['error'] is None), None)
    # A past selection is not proof that the directory is still intact.
    health = {'verified': False, 'error': 'No successful selection'}
    if current:
        try:
            verify(current['site'],current['sequence'],current['sha256'])
            health = {'verified': True, 'error': None}
        except (OSError, ValueError) as exc:
            health['error'] = str(exc)
    return {'current': current, 'health': health, 'events': events}


def select(store, sequence, *, site=None, sha256=None):
    """Serialize validation and append. The latest successful event IS the local pointer."""
    check_sequence(sequence)
    store = Path(store).resolve()
    outside_preview(store)
    if site is not None and store.is_relative_to(Path(site).resolve()):
        raise ValueError('Keep the history directory outside the selected preview.')
    store.mkdir(parents=True, exist_ok=True)
    path = store / DATABASE
    if path.is_symlink() or (any(store.iterdir()) and not path.exists()):
        raise ValueError('Provide a dedicated local release history directory.')
    action = 'restore' if site is None else 'activate'
    error = None
    with closing(sqlite3.connect(path, timeout=60)) as db, db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('''CREATE TABLE IF NOT EXISTS events (
            id INTEGER PRIMARY KEY, utc TEXT DEFAULT CURRENT_TIMESTAMP, action TEXT NOT NULL,
            sequence INTEGER NOT NULL, site TEXT, sha256 TEXT, error TEXT)''')
        try:
            if action == 'activate':
                site = str(Path(site).resolve())
                high = db.execute('SELECT MAX(sequence) FROM events WHERE error IS NULL').fetchone()[0]
                if high is not None and sequence <= high:
                    raise ValueError(f'Sequence {sequence} is not newer than {high}.')
                if not sha256:
                    raise ValueError('Activation requires the build receipt SHA-256.')
            else:
                current = db.execute('SELECT sequence FROM events WHERE error IS NULL '
                                     'ORDER BY id DESC LIMIT 1').fetchone()
                previous = db.execute("SELECT site, sha256 FROM events WHERE action='activate' "
                                      'AND sequence=? AND error IS NULL', (sequence,)).fetchone()
                if not previous or not current or sequence >= current[0]:
                    raise ValueError('Choose a previously activated, older sequence to restore.')
                site, sha256 = previous
            receipt = verify(site, sequence, sha256)
        except (OSError, ValueError) as exc:
            error = str(exc)
        db.execute('INSERT INTO events(action,sequence,site,sha256,error) VALUES(?,?,?,?,?)',
                   (action, sequence, site, sha256, error))
    if error is not None:
        raise ValueError(error)
    return receipt


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='action', required=True)
    for action in ('verify', 'activate', 'restore', 'history'):
        cmd = commands.add_parser(action)
        if action in ('verify', 'activate'):
            cmd.add_argument('site', type=Path)
            cmd.add_argument('--sha256', required=action == 'activate', help='SHA-256 printed at build time')
        if action != 'verify':
            cmd.add_argument('--store', type=Path, required=True, help='Dedicated directory outside previews')
        if action != 'history':
            cmd.add_argument('--sequence', type=int, required=True)
    args = parser.parse_args()
    try:
        if args.action == 'verify':
            result = verify(args.site, args.sequence, args.sha256)
        elif args.action == 'history':
            result = history(args.store)
        elif args.action == 'activate':
            result = select(args.store, args.sequence, site=args.site, sha256=args.sha256)
        else:
            result = select(args.store, args.sequence)
    except (OSError, ValueError, sqlite3.Error) as exc:
        parser.error(str(exc))
    print(json.dumps(result, indent=2))


if __name__ == '__main__':
    main()
