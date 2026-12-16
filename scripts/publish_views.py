"""Publish reviewed views from data/review/views/*.json to data/views.json.

Usage:
  python scripts/publish_views.py data/review/views/2026-12-08.json [more drafts]

A draft must have status "approved". Only views whose decision is "approved"
are published, and each needs:
  - a speaker, a category from views_collect.CATEGORIES, a theme from
    views_collect.THEMES and a judgement of at most 80 characters;
  - a quote found verbatim in the article (quoteCheck "exact"), or
    "verified": true set by the reviewer after checking the original;
  - a source URL that points to the publisher, not a news aggregator.
Views already published (same id, or same URL and quote) are skipped.
Existing periodic reports and forecast comparisons in data/views.json are
preserved. After publishing, run python scripts/build_snapshot.py.
"""

import json
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlsplit

sys.path.insert(0, str(Path(__file__).resolve().parent))
from views_collect import CATEGORIES, KINDS, THEMES, TOPICS, infer_theme  # noqa: E402
from editorial_gate import fingerprint  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
VIEWS = ROOT / 'data' / 'views.json'
CHINA = timezone(timedelta(hours=8))
AGGREGATORS = {'news.google.com', 'news.yahoo.com', 'www.msn.com', 'finance.yahoo.com'}
FIELDS = ('id', 'theme', 'speaker', 'speakerRole', 'relay', 'category', 'kind', 'topics', 'judgement', 'quote', 'quoteZh', 'metric', 'source')


def fail(message):
    raise SystemExit('Not published: ' + message)


def load_views():
    if VIEWS.exists():
        loaded = json.loads(VIEWS.read_text(encoding='utf-8-sig'))
        loaded.setdefault('themes', THEMES)
        loaded.setdefault('reports', [])
        loaded.setdefault('comparisons', [])
        return loaded
    return {
        'schemaVersion': 1,
        'updated': '',
        'process': '大模型抽取起草，核对原文后发布',
        'themes': THEMES,
        'views': [],
        'reports': [],
        'comparisons': [],
    }


def clean_view(view):
    vid = view.get('id', '')
    for key in ('speaker', 'judgement', 'quote'):
        if not str(view.get(key) or '').strip():
            fail(f'{vid}: {key} missing')
    if view.get('category') not in CATEGORIES:
        fail(f'{vid}: unknown category {view.get("category")!r}')
    if view.get('kind') not in KINDS:
        fail(f'{vid}: unknown kind {view.get("kind")!r}')
    if len(view['judgement']) > 80:
        fail(f'{vid}: judgement longer than 80 characters')
    if view.get('quoteCheck') != 'exact' and view.get('verified') is not True:
        fail(f'{vid}: quote not found verbatim; replace it with a continuous quote or set verified after checking')
    source = view.get('source') or {}
    info = urlsplit(source.get('url', ''))
    if info.scheme not in ('http', 'https') or not info.hostname or info.hostname in AGGREGATORS:
        fail(f'{vid}: source URL must point to the publisher')
    if not source.get('date', '')[:10]:
        fail(f'{vid}: source date missing')
    topics = [t for t in view.get('topics', []) if t in TOPICS]
    theme = view.get('theme') if view.get('theme') in THEMES else infer_theme(topics, f"{view.get('judgement', '')} {view.get('quote', '')}")
    out = {k: view.get(k) for k in FIELDS if view.get(k) not in (None, '', [])}
    out['theme'] = theme
    out['topics'] = topics
    out['source'] = {k: source.get(k, '') for k in ('title', 'publisher', 'date', 'url')}
    out['source']['date'] = out['source']['date'][:10]
    return out


def main(paths):
    if not paths:
        fail('give at least one draft file')
    data = load_views()
    existing = {v['id']: fingerprint(v) for v in data['views']}
    ids = set(existing)
    pairs = {(v['source']['url'], v['quote']) for v in data['views']}
    added = 0
    for path in paths:
        draft = json.loads(Path(path).read_text(encoding='utf-8'))
        if draft.get('status') != 'approved':
            fail(f'{path}: status must be approved')
        # An automatically published row is not a human approval. Skip it only if its
        # exact edition still exists; every other row still needs a manual decision.
        remaining = [v for v in draft.get('views', []) if v.get('id') not in existing or
                     (v.get('autoPublication') or {}).get('sha256') != existing[v['id']]]
        pending = [v.get('id') for v in remaining if v.get('decision') not in ('approved', 'rejected')]
        if pending:
            fail(f'{path}: undecided views {pending[:5]}')
        for view in remaining:
            if view.get('decision') != 'approved':
                continue
            item = clean_view(view)
            if item['id'] in ids or (item['source']['url'], item['quote']) in pairs:
                continue
            data['views'].append(item)
            ids.add(item['id'])
            pairs.add((item['source']['url'], item['quote']))
            added += 1
        draft['status'] = 'published'
        draft['publishedAt'] = datetime.now(CHINA).isoformat(timespec='seconds')
        Path(path).write_text(json.dumps(draft, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    data['views'].sort(key=lambda v: (v['source']['date'], v['id']), reverse=True)
    data['updated'] = datetime.now(CHINA).strftime('%Y-%m-%d')
    VIEWS.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{added} views published; {len(data["views"])} in total. Run python scripts/build_snapshot.py next.')


if __name__ == '__main__':
    main(sys.argv[1:])
