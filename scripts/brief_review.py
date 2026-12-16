"""Hold model-edited reports outside the site's public brief archive."""
import hashlib
import json
from pathlib import Path


def hold_candidate(root: Path, series: str, issues: list[dict]) -> Path:
    if series not in {'monthly', 'special'} or not issues:
        raise ValueError('Unrecognised or empty review batch')
    payload = {'status': 'pending_human_review', 'reviewer': '', 'reviewedOn': '', 'issues': issues}
    text = json.dumps(payload, ensure_ascii=False, indent=2, sort_keys=True, allow_nan=False) + '\n'
    fingerprint = hashlib.sha256(text.encode('utf-8')).hexdigest()[:24]
    folder = root / 'data' / 'review' / 'reconciliation' / series
    folder.mkdir(parents=True, exist_ok=True)
    path = folder / f'{series}-{fingerprint}.json'
    try:
        with path.open('x', encoding='utf-8') as f:
            f.write(text)
    except FileExistsError:
        # Never reset an existing reviewer decision when the same draft is rerun.
        if json.loads(path.read_text('utf-8')).get('issues') != issues:
            raise ValueError('Review copy has been edited. Retain both the prior review and public archive.')
    return path
