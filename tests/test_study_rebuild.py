"""Frozen inputs must be reproducible across float-sum implementations."""
import sys
import unittest
from contextlib import ExitStack
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_batch6_assets as weather
import build_cities_study as cities
import build_climate_study as climate
import build_industry_study as industry
import build_project_study as project
import build_sector_study as sector


def sequential_sum(values, start=0):
    for value in values:
        start += value
    return start


class FrozenInputs(unittest.TestCase):
    def test_old_float_accumulation_and_rolling_weather(self):
        with TemporaryDirectory() as directory, ExitStack() as stack:
            folder = Path(directory)
            csv_path = Path("data/weather/monthly-degree-days.csv")
            (folder / csv_path).parent.mkdir(parents=True)
            cutoff = climate.WEATHER[-1]
            self.assertEqual(cutoff, cities.MONTHS[-1])
            src = (ROOT / csv_path).read_text("utf-8-sig").splitlines()
            # Simulate a daily sync with a provisional field after the frozen window.
            rows = [s for s in src[1:] if s.split(",")[4] <= cutoff]
            extra = rows[-1].split(",")
            extra[4:7] = [weather.shift_ym(cutoff, 1), "1", "pending"]
            (folder / csv_path).write_text("\n".join([src[0], *rows, ",".join(extra)]), "utf-8")
            def revised_weather(**kwargs):
                with patch.object(weather, "ROOT", folder):
                    return weather.load_era5_monthly(**kwargs)

            with self.assertRaises(ValueError):
                revised_weather()
            for builder in (climate, cities):
                stack.enter_context(patch.object(builder, "load_era5_monthly", revised_weather))
            stack.enter_context(patch.object(weather, "sum", sequential_sum, create=True))
            for module in (industry, sector, climate, cities, project):
                with self.subTest(module=module.__name__):
                    original = module.DEST
                    output = folder / original.name
                    with patch.object(module, "DEST", output), patch.object(module, "sum", sequential_sum, create=True):
                        module.build()
                    self.assertEqual(output.read_bytes(), original.read_bytes(), original.name)
