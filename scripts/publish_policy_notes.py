"""Publish reviewed policy research notes to data/policies.json.

Usage:
  python scripts/publish_policy_notes.py                 # every approved draft
  python scripts/publish_policy_notes.py <id> [<id> ...] # only these drafts

A draft in data/review/policies/<id>.json is published only when its status is
"approved". Each highlight must be at most 110 characters and either carry a
quote found verbatim in the official text or be marked "verified": true by the
reviewer after checking an attachment the quote check cannot read. The impact
must be 1-160 characters. Published drafts are marked "published".
After publishing, run python scripts/build_snapshot.py.
"""

import json
import sys
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from policy_notes import CATALOG, REVIEW, CHINA, issuer_label  # noqa: E402


def fail(name, message):
    raise SystemExit(f"Not published ({name}): {message}")


def note(draft, name):
    highlights = []
    for h in draft.get("highlights", []):
        if h.get("drop"):
            continue
        text = str(h.get("text") or "").strip()
        if not text or len(text) > 110:
            fail(name, f"highlight missing or longer than 110 characters: {text!r}")
        if not (h.get("quoteFound") or h.get("verified")):
            fail(name, f"quote not found in the official text; check the source and set verified: true, or drop it: {text!r}")
        highlights.append(text)
    if not highlights:
        fail(name, "no highlights left after review")
    impact = str(draft.get("impact") or "").strip()
    if not 0 < len(impact) <= 160:
        fail(name, "impact missing or longer than 160 characters")
    return highlights, impact


def main():
    wanted = set(sys.argv[1:])
    catalog = json.loads(CATALOG.read_text(encoding="utf-8-sig"))
    by_id = {p["id"]: p for p in catalog["items"]}
    today = datetime.now(CHINA).date().isoformat()
    published = []
    for path in sorted(REVIEW.glob("*.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        if wanted and draft.get("id") not in wanted:
            continue
        if draft.get("status") != "approved":
            if wanted:
                fail(path.name, f"status is {draft.get('status')!r}; set it to 'approved' after review")
            continue
        item = by_id.get(draft.get("id"))
        if item is None:
            fail(path.name, "policy is no longer in the catalogue")
        highlights, impact = note(draft, path.name)
        item.update(highlights=highlights, impact=impact, reviewStatus="reviewed", reviewedOn=today,
                    locator=str(draft.get("locator") or item.get("locator") or "").strip(),
                    noteProcess="大模型起草，核对原文后发布")
        if isinstance(draft.get("analysis"), dict) and draft["analysis"].get("macro"):
            item["analysis"] = draft["analysis"]
        if item.get("issuer") == "发文机关待复核" and draft.get("issuers"):
            item["issuer"], item["issuers"] = issuer_label(draft["issuers"]), draft["issuers"]
        if draft.get("relevance") in ("high", "medium", "low"):
            item["relevance"] = draft["relevance"]
        terms = [t for t in draft.get("keyTerms", []) if any(t in h for h in highlights)]
        if terms:
            item["keyTerms"] = terms
        item.pop("highlightKind", None)
        draft["status"] = "published"
        draft["publishedAt"] = datetime.now(CHINA).isoformat(timespec="seconds")
        path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        published.append(item["title"])
    if not published:
        print("No approved policy drafts to publish.")
        return
    CATALOG.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Published research notes for {len(published)} policies. Run python scripts/build_snapshot.py next.")
    for title in published:
        print(" -", title)


if __name__ == "__main__":
    main()
