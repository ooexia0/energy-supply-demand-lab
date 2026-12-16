"""Keep automatic supplements separate from reviewed editions and held evidence."""
from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from tempfile import NamedTemporaryFile


def published_days(data: Path) -> set[str]:
    path = data / "digest.json"
    if not path.exists():
        return set()
    return {row["date"] for row in json.loads(path.read_bytes())["days"] if row.get("items")}


def editable(document: dict, day: str, now) -> bool:
    from editorial_gate import current, pending

    if not pending(document, now) or document.get("date") != day:
        return False
    rows = document.get("items", [])
    if not isinstance(rows, list) or not isinstance(document.get("candidates", []), list):
        return False
    for row in [document, *rows]:
        if not current(row, now.date(), now):
            return False
        if any(row.get(flag) for flag in ("hold", "manualHold", "reviewedAt", "reviewedBy",
                                          "reviewed", "publishedAt", "autoPublication")):
            return False
        if any(row.get(key) not in (None, "", "pending") for key in ("decision", "status", "reviewStatus")):
            return False
    return True


def open_draft(folder: Path, day: str, now, published: set[str]) -> dict | None:
    """Return None for a locked day. A malformed existing file must never be replaced."""
    if day in published:
        return None
    try:
        parsed = date.fromisoformat(day)
    except (ValueError, TypeError):
        return None
    if parsed.isoformat() != day or parsed > now.date():
        return None
    path = folder / f"{day}.json"
    if not path.is_file():
        return {"date": day, "status": "pending", "items": []}
    existing = json.loads(path.read_bytes())
    return existing if editable(existing, day, now) else None


def save_draft(path: Path, previous: dict, draft: dict) -> None:
    """A new review decision made during collection takes precedence over this run."""
    with NamedTemporaryFile(dir=path.parent, suffix=".tmp", delete=False) as stream:
        temp = Path(stream.name)
        stream.write((json.dumps(draft, ensure_ascii=False, indent=1) + "\n").encode("utf-8"))
    try:
        if path.exists() and json.loads(path.read_bytes()) != previous:
            raise RuntimeError(f"{path.name} changed during collection; the saved review was retained.")
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
