"""Refresh independent upstream sources and keep the last usable observation on failure."""
import json
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from build_snapshot import DATA, ROOT, build, validate


def refresh(job):
    key, script = job
    path = DATA / (key + ".json")
    original = path.read_bytes()
    try:
        result = subprocess.run(
            [sys.executable, str(ROOT / "scripts" / script)], cwd=ROOT,
            timeout=430, check=False
        )
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        validate(key, data)
        if result.returncode and data["sync"].get("status") not in {"failed", "error", "partial", "unavailable"}:
            raise RuntimeError(f"source process exited {result.returncode}")
    except (OSError, ValueError, KeyError, TypeError, RuntimeError, subprocess.TimeoutExpired) as exc:
        data = json.loads(original.decode("utf-8-sig"))
        data["sync"].update(
            status="failed",
            lastAttempt=datetime.now(timezone(timedelta(hours=8))).date().isoformat(),
            message="本轮采集未完成，沿用上次核实的数据。"
        )
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"::warning::{key} kept its previous snapshot ({exc})")
    status = data["sync"].get("status", "unknown")
    if status in {"partial", "failed", "error", "unavailable"}:
        print(f"::warning::{key}: {status}")
    return key, status


if __name__ == "__main__":
    jobs = [("policies", "sync_policy.py"), ("energy", "sync_energy.py"), ("provinces", "sync_provinces.py")]
    with ThreadPoolExecutor(max_workers=3) as pool:
        statuses = list(pool.map(refresh, jobs))
    build()
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as out:
            out.write("## 数据源更新\n\n")
            for name, status in statuses:
                out.write(f"- {name} — {status}\n")
