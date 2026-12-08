"""Check the packaged atlas, native-resolution days and complete-year downloads."""
import csv
import io
import json
import math
from datetime import datetime
from pathlib import Path
from zipfile import ZipFile
from zoneinfo import ZoneInfo

DATA = Path(__file__).resolve().parents[1] / "assets" / "public-data"

EXPECTED_IDS = {
    "caiso", "pjm", "ercot", "miso", "isone", "nyiso", "bpa",
    "smard", "rte", "neso", "ree", "terna", "elia", "svk",
    "tepco", "aemo", "aemo_vic",
}


def read(path):
    return json.loads((DATA / path).read_text(encoding="utf-8"))


def atlas():
    geo = read("china-areas.json")
    shapes = {f["code"] for f in geo["features"] if f["d"].startswith("M")}
    assert len(shapes) == 35 and {"sea", "71", "81", "82"} <= shapes
    for freq, item in read("generation.json")["frequencies"].items():
        periods = item["periods"]
        assert periods == sorted(set(periods))
        assert {"total", "hydro", "wind", "solar", "coalpower", "nuclear"} == set(item["metrics"])
        assert len(item["metrics"]["total"]) == 31
        for group in item["metrics"].values():
            for code, values in group.items():
                assert code in shapes and len(values) == len(periods)
                assert all(v is None or math.isfinite(v) for v in values)
        print(freq, periods[0], periods[-1], len(item["metrics"]["total"]))


def curves():
    inventory = read("manifest.json")["series"]
    assert {s["id"] for s in inventory} == EXPECTED_IDS, f"Got IDs: {[s['id'] for s in inventory]}"
    for s in inventory:
        assert len(s["months"]) == 12
        assert s.get("region") in {"北美", "欧洲", "亚太"}
        assert s["peakMW"] >= s["avgMW"] >= s["minMW"] > 0
        count = missing = 0
        zone = ZoneInfo(s["zone"])
        last = None
        with ZipFile(DATA / s["download"]) as packed:
            assert len(packed.namelist()) == 1 and not packed.testzip()
            with packed.open(packed.namelist()[0]) as raw:
                records = csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"))
                for month in s["months"]:
                    data = read(f'curves/{s["id"]}/{month["id"]}.json')
                    assert data["start"] == month["start"] and data["step"] == s["step"]
                    assert len(data["values"]) == month["expected"]
                    observed = sum(v is not None for v in data["values"])
                    assert observed == month["count"]
                    count += observed
                    missing += month["expected"] - observed
                    for i, value in enumerate(data["values"]):
                        t = data["start"] + i * s["step"]
                        assert last is None or t == last + s["step"]
                        last = t
                        row = next(records)
                        utc = datetime.fromisoformat(row["UTC"])
                        local = datetime.fromisoformat(row["local_time_with_offset"])
                        assert utc.timestamp() == t and local == utc
                        assert local.utcoffset() == utc.astimezone(zone).utcoffset()
                        assert local.strftime("%Y-%m") == month["id"]
                        assert row["operator"] == s["id"] and row["source_field"] == s["field"]
                        assert (float(row["demand_MW"]) if row["demand_MW"] else None) == value
                assert next(records, None) is None
        assert (count, missing) == (s["count"], s["missing"])
        print(
            f'{s["id"]:9s} [{s["region"]} · {s["step"]//60:2d}m] '
            f'{count:6d} valid, {missing:4d} missing | '
            f'peak={s["peakMW"]:9.1f} MW ({s["peakLocal"]}) avg={s["avgMW"]:8.1f} MW min={s["minMW"]:8.1f} MW'
        )


if __name__ == "__main__":
    atlas()
    curves()
