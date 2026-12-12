#!/usr/bin/env python3
"""Validate Automated Hotspot Rolling Evolution & 30-Day Emergent Topic Incubation."""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"

sys.path.insert(0, str(Path(__file__).resolve().parent))
import auto_publish_verified as apv  # noqa: E402
from deepseek_engine import AWKWARD_AI_COINAGES, BANNED_CLICHES  # noqa: E402
from evolve_hotspots import validate_single_topic  # noqa: E402


def fail(msg: str) -> None:
    print(f"[HOTSPOTS-EVO-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> None:
    hs_path = DATA / "hotspots.json"
    dg_path = DATA / "digest.json"
    obs_wf = ROOT / ".github" / "workflows" / "observatory.yml"

    if not hs_path.exists():
        fail("data/hotspots.json missing")
    hs = json.loads(hs_path.read_text("utf-8"))
    dg = json.loads(dg_path.read_text("utf-8"))

    topics = hs.get("topics") or []
    if len(topics) < 3 or len(topics) > 6:
        fail(f"Expected 3..6 active hotspot topics (including incubated 30d topics), got {len(topics)}")

    apv_wf = ROOT / "scripts" / "auto_publish_verified.py"
    if "evolve_hotspots" not in obs_wf.read_text("utf-8") and "evolve_hotspots" not in apv_wf.read_text("utf-8"):
        fail("evolve_hotspots is not wired into daily automation pipeline")

    linked_counts: dict[str, int] = {t["id"]: 0 for t in topics}
    for d in dg.get("days", []):
        for it in d.get("items", []):
            hid = it.get("hotspot")
            if hid in linked_counts:
                linked_counts[hid] += 1

    for t in topics:
        tid = t["id"]
        errs = validate_single_topic(t)
        if errs:
            fail(f"{tid} schema/citation validation failed: {errs}")
        tl = t.get("timeline") or []
        if len(tl) < 5:
            fail(f"{tid} timeline must have >=5 chronological milestones, got {len(tl)}")
        if len(t.get("judgments") or []) < 3:
            fail(f"{tid} must have >=3 core judgments")
        if linked_counts[tid] < 4:
            fail(f"{tid} must have >=4 back-linked items in data/digest.json, got {linked_counts[tid]}")

        # Enforce zero banned clichés in newly incubated topics and newly updated judgments
        if tid not in {"aidc-power-2026", "hormuz-2026"}:
            all_prose = " ".join(
                [t.get("dek", "")]
                + [j.get("body", "") for j in t.get("judgments", [])]
                + [p for s in t.get("sections", []) for p in s.get("paras", [])]
            )
            bad = [w for w in BANNED_CLICHES + AWKWARD_AI_COINAGES if w in all_prose]
            if bad:
                fail(f"{tid} contains banned clichés/coinages: {bad}")
            for s in t.get("sources", []):
                if s.get("kind") == "data":
                    continue
                if apv.is_secondary_repost_source(s.get("url", ""), s.get("publisher", "")):
                    fail(f"{tid} contains secondary repost portal source: {s}")

    summary = ", ".join(f"{t['id']}(upd={t['updated']},tl={len(t['timeline'])},dg={linked_counts[t['id']]})" for t in topics)
    print(f"[HOTSPOTS-EVO-VALID-OK] topics={len(topics)} | {summary}")


if __name__ == "__main__":
    main()
