"""Atomic, fail-safe periodic refresher for public research datasets (weekly & semi-monthly tiers).

Each dataset job backs up its target files in assets/public-data/, executes the upstream
collector, and runs its corresponding validator in validate_public_research.py. If an upstream
publisher is temporarily unreachable or returns malformed data, that dataset cleanly restores
its previous verified snapshot and emits a GitHub Actions warning without blocking other datasets.
"""
import argparse
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PUB = ROOT / "assets" / "public-data"

JOBS = {
    "map": {
        "label": "全国31省区分电源发电量空间图集 (Ember/NBS)",
        "cmd": [sys.executable, "scripts/public_research_data.py", "--section", "map"],
        "validator": "atlas",
        "paths": ["china-areas.json", "generation.json"],
        "timeout": 360,
    },
    "curves": {
        "label": "北美·欧洲·亚太18个电力系统实测负荷曲线 (2025–2026)",
        "cmd": [sys.executable, "scripts/public_research_data.py", "--section", "curves"],
        "validator": "curves",
        "paths": ["manifest.json", "curves", "downloads"],
        "timeout": 900,
    },
    "demand": {
        "label": "全球35个主要经济体与国内31省区用电需求及NEA月报",
        "cmd": [sys.executable, "scripts/electricity_demand_data.py"],
        "validator": "electricity_demand",
        "paths": ["electricity-demand.json", "world-electricity-demand.csv", "china-provincial-demand.csv"],
        "timeout": 420,
    },
    "datacenter": {
        "label": "爱尔兰CSO数据中心季度独立抄表与亚太算力园区装机台账",
        "cmd": [sys.executable, "scripts/datacenter_load_data.py", "--refresh-dynamic"],
        "validator": "datacenters",
        "paths": ["datacenter-load.json", "datacenter-profiles.csv"],
        "timeout": 240,
    },
    "world": {
        "label": "全球35个主要经济体一次能源、电力装机与多口径终端电气化率",
        "cmd": [sys.executable, "scripts/world_energy_data.py"],
        "validator": "world_energy",
        "paths": ["world-energy.json", "world-energy-summary.csv", "world-electrification.csv"],
        "timeout": 480,
    },
    "hvac": {
        "label": "全球欧美·东南亚·国内空调降温与电采暖逐时负荷曲线",
        "cmd": [sys.executable, "scripts/hvac_load_data.py"],
        "validator": "hvac_loads",
        "paths": ["hvac-load.json", "hvac-profiles.csv"],
        "timeout": 480,
    },
}

TIERS = {
    "weekly": ["map", "demand", "datacenter", "curves"],
    "semimonthly": ["world", "datacenter", "hvac"],
    "all": ["map", "demand", "datacenter", "world", "hvac", "curves"],
}


def copy_entry(src_base: Path, dst_base: Path, rel: str):
    src = src_base / rel
    dst = dst_base / rel
    if dst.exists():
        if dst.is_dir():
            shutil.rmtree(dst)
        else:
            dst.unlink()
    if not src.exists():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    if src.is_dir():
        shutil.copytree(src, dst)
    else:
        shutil.copy2(src, dst)


def run_validator(fn_name: str):
    code = f"import sys; sys.path.insert(0, 'scripts'); import validate_public_research as v; v.{fn_name}()"
    res = subprocess.run([sys.executable, "-c", code], cwd=ROOT, capture_output=True, text=True, timeout=180)
    if res.returncode != 0:
        raise RuntimeError(res.stderr.strip() or res.stdout.strip() or f"validator {fn_name} failed")


def run_job(key: str):
    job = JOBS[key]
    print(f"=== [{key}] Refreshing: {job['label']} ===")
    with tempfile.TemporaryDirectory(prefix=f"backup_{key}_") as tmp:
        backup_dir = Path(tmp)
        for rel in job["paths"]:
            copy_entry(PUB, backup_dir, rel)
        try:
            res = subprocess.run(job["cmd"], cwd=ROOT, timeout=job["timeout"], check=False)
            if res.returncode != 0:
                raise RuntimeError(f"collector exited with code {res.returncode}")
            run_validator(job["validator"])
            print(f"  [OK] {key} refreshed and validated.")
            return key, "updated"
        except Exception as exc:
            for rel in job["paths"]:
                copy_entry(backup_dir, PUB, rel)
            print(f"::warning::[{key}] kept previous verified snapshot ({exc})")
            return key, f"kept_previous ({exc})"


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--tier", choices=list(TIERS.keys()), default="weekly")
    parser.add_argument("--only", choices=list(JOBS.keys()), help="refresh a single dataset key")
    args = parser.parse_args()

    keys = [args.only] if args.only else TIERS[args.tier]
    results = [run_job(k) for k in keys]

    summary_path = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary_path:
        with open(summary_path, "a", encoding="utf-8") as out:
            out.write("## 公开研究数据集定时同步\n\n")
            for k, st in results:
                out.write(f"- **{k}**（{JOBS[k]['label']}）：`{st}`\n")


if __name__ == "__main__":
    main()
