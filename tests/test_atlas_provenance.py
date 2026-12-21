"""Comparable map values require matching definitions, periods and provenance."""
import json
import unittest
from pathlib import Path

from scripts.build_provincial_atlas_summary import precipitation_label, summer_reference


class AtlasProvenance(unittest.TestCase):
    def test_daily_load_only(self):
        evidence = {"status": "verified", "sourceUrl": "https://example.org/published"}
        record = lambda text: summer_reference({"summer1CElasticity": dict(evidence, value=text)})
        for text in ("最高负荷+5%/℃", "空调负荷占比51%", "日间负荷+4%/℃", "待核", "同比3.2%"):
            with self.subTest(label=text):
                self.assertIsNone(record(text)["val"])
        self.assertEqual(record("日均负荷仅 +2.9%/℃（夏季）")["val"], 2.9)
        self.assertIsNone(summer_reference({"summer1CElasticity": {"value": "日均负荷+3%/℃", "status": "verified"}})["val"])
        self.assertIsNone(summer_reference({"summer1CElasticity": dict(evidence, value="日均负荷+3%/℃", status="pending")})["val"])

    def test_partial_month_and_missing_precipitation(self):
        def label(days, amount, partial=False):
            return precipitation_label({"name": "代表点", "monthly": [
                {"ym": "2024-02", "days": days, "precipMm": amount, "partial": partial}
            ]})

        self.assertIn("非整月", label(28, 20))
        self.assertIn("非整月", label(29, 20, True))
        self.assertIn("（整月）", label(29, 0))
        for value in (None, float("nan"), -2):
            self.assertIn("待核", label(18, value))
        self.assertIn("待核", precipitation_label({}))

    def test_index_matches_atlas_weather(self):
        public = Path(__file__).resolve().parents[1] / "assets" / "public-data"
        atlas = json.loads((public / "provincial-supply-demand-atlas.json").read_text(encoding="utf8"))
        corpus = json.loads((public / "rag-corpus.json").read_text(encoding="utf8"))
        bodies = {part["i"]: part["b"] for part in corpus["chunks"]}
        for code, entry in atlas["provinces"].items():
            with self.subTest(province=code):
                body = bodies[f"prov:{code}"]
                weather = (entry.get("weatherText") or "").strip()
                if weather:
                    self.assertIn(f"保供与气象水文特征：{weather}。", body)
                else:
                    self.assertNotIn("保供与气象水文特征", body)
