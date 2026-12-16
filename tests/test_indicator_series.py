"""读取历史原表并在内存中核对。不会生成站点或修改归档。"""
import csv
import io
import json
import unittest
from pathlib import Path
from zipfile import ZipFile
from scripts.package_series import inspect_observations


class IndicatorObservationTests(unittest.TestCase):
    def test_issues_and_zero(self):
        metadata = {"code": "A0000001", "unit": "万吨"}
        tail = ["2026-11-30", "0", "万吨", "A0000001"]
        self.assertEqual(inspect_observations([tail], metadata)["value"], 0)
        for field, bad in [(1, "nan"), (1, ""), (1, "inf"), (2, "吨"), (3, "A0000002")]:
            row = tail.copy()
            row[field] = bad
            result = inspect_observations([row], metadata)
            self.assertIsNone(result["value"])
            self.assertTrue(result["issues"])
        self.assertTrue(inspect_observations([tail, tail], metadata)["issues"])
        self.assertTrue(inspect_observations([tail[:2]], metadata)["issues"])
        self.assertEqual(inspect_observations([["2026","0"]], {"code":"A0000001"})["value"], 0)

    def test_archived_data(self):
        root = Path(__file__).resolve().parents[1] / "data" / "lab-series"
        catalog = json.loads((root / "catalog.json").read_text(encoding="utf-8-sig"))
        by_code = {s["code"]: s for s in catalog["series"]}
        seen = set()
        points = 0
        for archive in root.glob("batch-*.zip"):
            with ZipFile(archive) as z:
                for name in z.namelist():
                    series = by_code[Path(name).stem]
                    rows = list(csv.reader(io.StringIO(z.read(name).decode("utf-8-sig"))))[1:]
                    check = inspect_observations(rows, series)
                    self.assertEqual(check["issues"], [], name)
                    self.assertEqual(check["period"], series["end"])
                    self.assertEqual(check["value"], float(rows[-1][1]))
                    seen.add(series["code"])
                    points += len(rows)
        self.assertEqual(len(seen), catalog["seriesCount"])
        self.assertEqual(points, catalog["observationCount"])
