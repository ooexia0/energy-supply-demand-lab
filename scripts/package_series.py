"""Publish one CSV per research indicator and one complete download."""
import csv
import io
import json
import re
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

CATALOG_FIELDS = {
    "code": "指标代码", "name": "指标名称", "topic": "主题", "region": "地区",
    "frequency": "频率", "unit": "单位", "source": "原始来源", "start": "首个统计期",
    "end": "末个统计期", "count": "观测数", "batch": "采集批次", "note": "口径说明",
}


def package_series(source: Path, destination: Path):
    catalog_bytes = (source / "catalog.json").read_bytes()
    catalog = json.loads(catalog_bytes)
    by_code = {s["code"]: s for s in catalog["series"]}
    if len(by_code) != len(catalog["series"]) or len(by_code) != catalog["seriesCount"]:
        raise ValueError("Research series catalog has inconsistent or duplicate codes.")
    point_dir = destination / "points"
    point_dir.mkdir(parents=True, exist_ok=True)
    index = io.StringIO(newline="")
    writer = csv.writer(index)
    writer.writerow(CATALOG_FIELDS.values())
    writer.writerows([s.get(k, "") for k in CATALOG_FIELDS] for s in catalog["series"])
    seen = set()
    count = 0
    with ZipFile(destination / "energy-monitoring.zip", "w", ZIP_DEFLATED) as download:
        download.writestr("指标目录.csv", index.getvalue().encode("utf-8-sig"))
        for archive in sorted(source.glob("batch-*.zip")):
            with ZipFile(archive) as part:
                for name in part.namelist():
                    code = name.removesuffix(".csv")
                    if not re.fullmatch(r"[A-Z]\d{7}\.csv", name) or code in seen or code not in by_code:
                        raise ValueError(f"Unexpected or duplicate data file {name}")
                    payload = part.read(name)
                    rows = list(csv.reader(io.StringIO(payload.decode("utf-8-sig"), newline="")))
                    series = by_code[code]
                    if len(rows) != series["count"] + 1 or rows[1][0] != series["start"] or rows[-1][0] != series["end"]:
                        raise ValueError(f"Observation counts or dates disagree for {code}")
                    seen.add(code)
                    count += len(rows) - 1
                    (point_dir / name).write_bytes(payload)
                    download.writestr("观测数据/" + name, payload)
    if seen != by_code.keys() or count != catalog["observationCount"]:
        raise ValueError("Archived observations and the research series catalog disagree.")
    (destination / "catalog.json").write_bytes(catalog_bytes)
