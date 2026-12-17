#!/usr/bin/env python3
"""Conflict-free Git commit & push helper for multi-schedule GitHub Actions workflows.

Solves the multi-concurrency-group `git push` race condition (especially on single-line
derivative files like `data/snapshot.js` and `data/chunks/*`):
1. Commits ONLY the workflow's own disjoint source files first (excluding derivative snapshot/chunks).
2. Fetches & rebases onto the latest `origin/main` (up to 4 attempts with exponential backoff).
3. Rebuilds `data/snapshot.js` & `data/chunks/*` (when `--rebuild-snapshot` is passed) AFTER rebasing
   so derivative bundles always reflect the merged state of `origin/main` + this workflow's source changes
   without ever suffering a rebase merge conflict on `snapshot.js`.
4. Pushes cleanly to `origin/main`; if another workflow pushed during the 2-second snapshot build,
   resets derivative files to `HEAD~1`, rebases the clean source commit onto the new `origin/main`,
   rebuilds `snapshot.js`, and retries.
"""
from __future__ import annotations

import argparse
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DERIVATIVE_PATHS = ["data/snapshot.js", "data/chunks", "assets/public-data/rag-corpus.json"]


def run_git(args: list[str], check: bool = True) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        ["git", *args],
        cwd=str(ROOT),
        capture_output=True,
        text=True,
        check=check,
    )


def build_snapshot() -> None:
    subprocess.run(
        [sys.executable, "scripts/build_snapshot.py"],
        cwd=str(ROOT),
        check=True,
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Safe rebase-then-rebuild-snapshot git commit & push helper.")
    parser.add_argument("--message", "-m", required=True, help="Git commit message")
    parser.add_argument("--branch", default="main", help="Target remote branch (default: main)")
    parser.add_argument("--refresh-readme", action="store_true", help="Update the marked public statistics after rebuilding")
    parser.add_argument(
        "--rebuild-snapshot",
        action="store_true",
        help="Rebuild data/snapshot.js and data/chunks/* cleanly after each rebase before pushing",
    )
    parser.add_argument(
        "--paths",
        nargs="+",
        required=True,
        help="Source file/directory paths owned by this workflow (do NOT pass data/snapshot.js if --rebuild-snapshot is used)",
    )
    args = parser.parse_args()
    if args.refresh_readme:
        if not args.rebuild_snapshot:
            parser.error("--refresh-readme requires --rebuild-snapshot")
        run_git(["diff", "--quiet", "HEAD", "--", "README.md"])

    # Filter existing or tracked paths, excluding derivative bundle paths from the initial source commit
    source_paths: list[str] = []
    for p in args.paths:
        norm = p.rstrip("/")
        if args.rebuild_snapshot and norm in {"data/snapshot.js", "data/chunks", "assets/public-data/rag-corpus.json"}:
            continue
        if (ROOT / norm).exists():
            source_paths.append(p)
        else:
            # Check if git tracks deleted files under this path
            tracked = run_git(["ls-files", "--", p], check=False).stdout.strip()
            if tracked:
                source_paths.append(p)

    if not source_paths:
        print("[GIT-SAFE-PUSH] No matching source paths to stage; nothing to commit.")
        return 0

    # Discard any pre-rebase derivative changes so `git rebase` runs on a clean working tree
    if args.rebuild_snapshot:
        run_git(["checkout", "--", *DERIVATIVE_PATHS], check=False)

    run_git(["add", "-A", "--", *source_paths])
    if run_git(["diff", "--cached", "--quiet"], check=False).returncode == 0:
        print("[GIT-SAFE-PUSH] No source changes detected; skipping commit & push.")
        return 0

    run_git(["config", "user.name", "github-actions[bot]"])
    run_git(["config", "user.email", "41898282+github-actions[bot]@users.noreply.github.com"])
    run_git(["commit", "-m", args.message])
    source_only_sha = run_git(["rev-parse", "HEAD"]).stdout.strip()

    backoffs = [4, 9, 16, 25]
    for attempt, wait_s in enumerate(backoffs, start=1):
        # Always reset back to our clean source-only commit (or rebased source-only commit) before rebasing
        run_git(["reset", "--hard", source_only_sha])
        fetch_res = run_git(["fetch", "origin", args.branch], check=False)
        if fetch_res.returncode != 0:
            print(f"[GIT-SAFE-PUSH] Attempt {attempt}: git fetch failed ({fetch_res.stderr.strip()}); retrying in {wait_s}s...")
            time.sleep(wait_s)
            continue

        rebase_res = run_git(["rebase", f"origin/{args.branch}"], check=False)
        if rebase_res.returncode != 0:
            run_git(["rebase", "--abort"], check=False)
            print(f"[GIT-SAFE-PUSH] Attempt {attempt}: rebase conflict:\n{rebase_res.stderr}\n{rebase_res.stdout}", file=sys.stderr)
            return 1

        # Record the newly rebased source-only commit SHA in case push races and needs another round
        source_only_sha = run_git(["rev-parse", "HEAD"]).stdout.strip()

        if args.rebuild_snapshot:
            build_snapshot()
            if args.refresh_readme:
                subprocess.run([sys.executable, "scripts/update_readme_stats.py", "--write"], cwd=ROOT, check=True)
                run_git(["add", "--", "README.md"])
            run_git(["add", "-A", "--", *DERIVATIVE_PATHS])
            if run_git(["diff", "--cached", "--quiet"], check=False).returncode != 0:
                run_git(["commit", "--amend", "--no-edit"])

        push_res = run_git(["push", "origin", f"HEAD:{args.branch}"], check=False)
        if push_res.returncode == 0:
            final_sha = run_git(["rev-parse", "--short", "HEAD"]).stdout.strip()
            print(f"[GIT-SAFE-PUSH] Pushed {final_sha} cleanly to origin/{args.branch} on attempt {attempt}.")
            return 0

        print(
            f"[GIT-SAFE-PUSH] Attempt {attempt}: push rejected ({push_res.stderr.strip()[:200]}); "
            f"backing off {wait_s}s and rebasing source commit...",
            flush=True,
        )
        time.sleep(wait_s)

    print("[GIT-SAFE-PUSH] Exhausted 4 rebase-and-push attempts.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
