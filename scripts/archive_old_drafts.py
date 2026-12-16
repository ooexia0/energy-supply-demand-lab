#!/usr/bin/env python3
"""Archive and prune historical process drafts under `data/review/` to prevent `.git` bloat (A-10).

Rules:
1. Published / superseded process drafts in `data/review/{digest,views,literature}/` older than
   `--retention-days` (default: 90 days) are summarized into `data/review/archive-manifest.json`
   and removed from the active working tree. (Pending unreviewed drafts are NEVER deleted.)
2. Bulky multi-round trend drafts in `data/review/trends/draft-*.json` (60–260 KB each):
   keeps pending / annotated records and at least the `--keep-latest-trends` (default: 2) most recent draft files for immediate audit,
   recording compact metadata (filename, generatedAt, triggerEvent, cardCount, cardIds) of older
   runs into `data/review/trends/archive-manifest.json` and removing the superseded bulky JSON files.
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
from tempfile import NamedTemporaryFile
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REVIEW_DIR = ROOT / "data" / "review"
DATE_IN_NAME_RE = re.compile(r"(20\d{2}-\d{2}-\d{2})")


def extract_file_date(path: Path, payload: dict) -> dt.date | None:
    for candidate in (
        str(payload.get("generatedAt") or "")[:10],
        str(payload.get("date") or "")[:10],
        str(payload.get("publishedAt") or "")[:10],
    ):
        if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", candidate):
            try:
                return dt.date.fromisoformat(candidate)
            except ValueError:
                pass
    m = DATE_IN_NAME_RE.search(path.name)
    if m:
        try:
            return dt.date.fromisoformat(m.group(1))
        except ValueError:
            pass
    return None


def load_manifest(path: Path) -> dict:
    if path.is_file():
        saved = json.loads(path.read_text('utf8'))
        if not isinstance(saved.get('archivedEntries'),list):
            raise ValueError('Invalid archive manifest; refusing to prune')
        return saved
    return {"schemaVersion": 1, "archivedEntries": []}


def save_manifest(path: Path, manifest: dict) -> None:
    seen = set()
    deduped = []
    for entry in manifest.get("archivedEntries", []):
        key = entry.get("file")
        if key and key not in seen:
            seen.add(key)
            deduped.append(entry)
    manifest["archivedEntries"] = sorted(deduped, key=lambda x: (x.get("date", ""), x.get("file", "")), reverse=True)
    manifest["totalArchivedFiles"] = len(manifest["archivedEntries"])
    path.parent.mkdir(parents=True, exist_ok=True)
    with NamedTemporaryFile(dir=path.parent,delete=False) as f:
        tmp=Path(f.name)
    try:
        tmp.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
        tmp.replace(path)
    finally:
        tmp.unlink(missing_ok=True)


def archivable(obj):
    # Unknown states, pending work and human review records do not expire by age.
    if not isinstance(obj,dict) or obj.get('status') not in {'published','auto_published','superseded'}:
        return False
    return not any(obj.get(k) for k in ('review','reviewer','reviewedOn','notes','reviewNotes','approvedBy','approvedSha256'))


def finish_prune(manifest_path, manifest, candidates, today):
    if not candidates:
        return 0,0
    manifest['updatedAt']=today.isoformat()
    save_manifest(manifest_path,manifest)
    removed=freed=0
    for path,doc in candidates:
        raw=path.read_bytes()
        if json.loads(raw)!=doc:
            raise ValueError('Draft changed during archive; retaining '+path.name)
        path.unlink()
        removed+=1
        freed+=len(raw)
    return removed,freed


def prune_trends_drafts(keep_latest: int, today: dt.date) -> tuple[int, int]:
    trends_rev = REVIEW_DIR / "trends"
    if not trends_rev.is_dir():
        return 0, 0
    manifest_path = trends_rev / "archive-manifest.json"
    manifest = load_manifest(manifest_path)

    draft_files = sorted(trends_rev.glob("draft-*.json"))
    parsed_files: list[tuple[str, Path, dict]] = []
    for p in draft_files:
        try:
            obj = json.loads(p.read_text("utf-8"))
        except Exception:
            continue
        fdate = extract_file_date(p, obj)
        sort_key = f"{fdate.isoformat() if fdate else '0000-00-00'}_{p.name}"
        parsed_files.append((sort_key, p, obj))

    parsed_files.sort(key=lambda x: x[0], reverse=True)
    candidates = []
    kept = 0

    for _, p, obj in parsed_files:
        status = str(obj.get("status") or "")
        fdate = extract_file_date(p, obj) or today
        if kept < keep_latest:
            kept += 1
            continue
        if not archivable(obj):
            continue

        cards = obj.get("cards") or []
        manifest["archivedEntries"].append({
            "file": p.name,
            "date": fdate.isoformat(),
            "status": status or "archived",
            "triggerEvent": obj.get("triggerEvent", ""),
            "cardCount": len(cards),
            "cardIds": [c.get("cardId") for c in cards[:12] if c.get("cardId")],
            "sizeBytes": p.stat().st_size,
            "archivedOn": today.isoformat(),
        })
        candidates.append((p,obj))

    return finish_prune(manifest_path,manifest,candidates,today)


def prune_dated_review_queues(retention_days: int, today: dt.date) -> tuple[int, int]:
    manifest_path = REVIEW_DIR / "archive-manifest.json"
    manifest = load_manifest(manifest_path)
    cutoff = today - dt.timedelta(days=retention_days)
    candidates = []

    for sub in ("digest", "views", "literature", "policies"):
        sdir = REVIEW_DIR / sub
        if not sdir.is_dir():
            continue
        for p in sorted(sdir.glob("*.json")):
            try:
                obj = json.loads(p.read_text("utf-8"))
            except Exception:
                continue
            status = str(obj.get("status") or "")
            if not archivable(obj):
                continue
            fdate = extract_file_date(p, obj)
            if not fdate or fdate > cutoff:
                continue
            manifest["archivedEntries"].append({
                "file": f"{sub}/{p.name}",
                "date": fdate.isoformat(),
                "status": status or "expired_candidate",
                "sizeBytes": p.stat().st_size,
                "archivedOn": today.isoformat(),
            })
            candidates.append((p,obj))

    return finish_prune(manifest_path,manifest,candidates,today)


def main() -> int:
    parser = argparse.ArgumentParser(description="Archive and slim historical process drafts under data/review/.")
    parser.add_argument("--retention-days", type=int, default=90, help="Retention window in days for published drafts")
    parser.add_argument("--keep-latest-trends", type=int, default=2, help="Number of latest bulky trend draft files to keep inline")
    args = parser.parse_args()

    today = dt.date.today()
    t_cnt, t_bytes = prune_trends_drafts(max(1, args.keep_latest_trends), today)
    q_cnt, q_bytes = prune_dated_review_queues(max(14, args.retention_days), today)
    tot_kb = (t_bytes + q_bytes) / 1024.0
    print(
        f"[ARCHIVE-DRAFTS] Archived {t_cnt} superseded trend drafts + {q_cnt} >{args.retention_days}d queue files "
        f"(freed {tot_kb:.1f} KB in working tree)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
