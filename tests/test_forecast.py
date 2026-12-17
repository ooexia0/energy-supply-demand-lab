"""Offline checks: python -B -m unittest discover -s tests -p 'test_forecast*.py'."""
import copy
import json
import unittest

from scripts import build_batch6_assets as builder
from scripts.validate_batch6 import validate_short_term_regions


class ForecastEvidenceTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.snapshot = json.loads((builder.OUT_DIR/"fixed-origin.json").read_text(encoding="utf-8"))["regionsShortTerm"]

    def test_regeneration_preserves_all_264_records_and_summary_windows(self):
        rebuilt, _, _ = builder.build_short_term_assets(fixed_origin=True)
        validate_short_term_regions(rebuilt)
        self.assertEqual(sum(len(r["backtestSeries"]) for r in rebuilt), 264)
        self.assertEqual(len(rebuilt), len(self.snapshot))
        for actual, archived in zip(rebuilt, self.snapshot):
            with self.subTest(region=actual["id"]):
                self.assertEqual(actual, archived)
                self.assertEqual(actual["forecastBasis"]["startYm"], "2026-11")
                self.assertFalse(actual["backtestSummary"]["eligibleForExAnte"])

    def test_independent_seasonal_decomposition_without_growth(self):
        # The nine regions without published Nov-Dec amounts use 2021-23 monthly profiles.
        for r in self.snapshot:
            if r["id"] in {"gd", "hn"}:
                continue
            with self.subTest(region=r["id"]):
                actuals = dict(r["recentHistory36m"])
                means = [sum(actuals[f"{y}-{m:02d}"] for y in (2021, 2022, 2023)) / 3 for m in range(1, 13)]
                for mm in ("11", "12"):
                    uninflated = r["annual2025YiKwh"] * means[int(mm) - 1] / sum(means)
                    anchor = r["seasonalAnchor2026"][mm]
                    self.assertEqual(anchor["est2025BaseYiKwh"], round(uninflated, 2))
                    self.assertNotEqual(anchor["valueYiKwh"], round(uninflated, 2))

    def test_counterfactual_realized_weather_changes_replay_but_not_prior_trend(self):
        electricity = {k: round(v / 10000, 2) for k, v in builder.read_zip_series("S5108119").items() if v > 0}
        weather = builder.load_era5_monthly()["guangzhou"]

        def july():
            result = builder.run_rolling_forecast_backtest(electricity, weather)
            self.assertIs(result["backtestSummary"]["eligibleForExAnte"], False)
            return next(row for row in result["backtestSeries"] if row["ym"] == "2026-07")

        original = july()
        weather["2026-07"]["cdd24"] += 40
        changed = july()
        self.assertEqual(original["predTrend"], changed["predTrend"])
        self.assertNotEqual(original["predWeatherCal"], changed["predWeatherCal"])
        electricity["2026-08"] *= 5
        self.assertEqual(july(), changed)  # A subsequent observation cannot change July.

    def test_validator_rejects_wrong_vintage_merged_total_and_ex_ante_label(self):
        mutations = [
            ("yn", lambda r: r["seasonalAnchor2026"]["11"].update(est2025BaseYiKwh=r["seasonalAnchor2026"]["11"]["valueYiKwh"])),
            ("gd", lambda r: r["recentHistory36m"].remove(["2025-11", 746.47])),
            ("cn", lambda r: r["seasonalAnchor2026"]["10"].update(valueYiKwh=89442)),
            ("hn", lambda r: r["backtestSummary"].update(eligibleForExAnte=True)),
            ("gd", lambda r: r["backtestSummary"].update(missingMonths=[])),
            ("sh", lambda r: r["backtestSeries"][0].update(ym="2026-11")),
        ]
        for rid, change in mutations:
            with self.subTest(region=rid):
                rows = copy.deepcopy(self.snapshot)
                change(next(r for r in rows if r["id"] == rid))
                with self.assertRaisesRegex(ValueError, rid):
                    validate_short_term_regions(rows)

    def test_validator_does_not_prescribe_regional_error_order(self):
        rows = copy.deepcopy(self.snapshot)
        for r in rows:
            if r["id"] == "hn":
                r["backtestSummary"]["wapeWeatherCalPct"] = 1.0
        validate_short_term_regions(rows)

    def test_zero_growth_and_empty_weather_do_not_manufacture_results(self):
        monthly = {builder.shift_ym("2017-01", i): 100.0 for i in range(84)}
        weather = builder.load_era5_monthly()["guangzhou"]
        self.assertEqual(builder.run_rolling_forecast_backtest(monthly, weather)["defaultTrailingGrowthPct"], 0)
        with self.assertRaisesRegex(ValueError, "No matched months"):
            builder.run_rolling_forecast_backtest(monthly, {})


if __name__ == "__main__":
    unittest.main()
