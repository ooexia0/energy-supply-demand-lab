"""国家能源局原发通报按单月、累计分段，监测表与滚动台账分别复核。"""
import csv
import json
from pathlib import Path
import sys
import unittest
from unittest.mock import patch
from io import BytesIO
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import nea_actuals as nea
import electricity_demand_data as demand_data
import build_batch1_assets as calendar

URL = "https://www.nea.gov.cn/20261219/e8a65c880f0d4788b346a5f23eb93fe9/c.html"
# 以下数据仅为分段解析测试，刻意按两种顺序拼接。
MONTH = "11月份，全社会用电量达到5000亿千瓦时，同比增长3%。第一产业用电量100亿千瓦时，同比增长3%。第二产业用电量3000亿千瓦时，同比增长3%。第三产业用电量1400亿千瓦时，同比增长3%。城乡居民生活用电量500亿千瓦时，同比增长3%。"
YTD = MONTH.replace("11月份，", "1—11月，").replace("达到", "累计").replace("亿千瓦时", "0亿千瓦时").replace("增长3%", "下降1%")
HEAD = "<h1>2026年11月份全社会用电量同比增长3%</h1>发布时间：2026-12-19 来源：国家能源局"

class AuthorityTest(unittest.TestCase):
    def test_separate_periods(self):
        for html in (HEAD + MONTH + YTD, HEAD + YTD + MONTH):
            pair = nea.parse_release(html, URL)
            self.assertEqual(pair["monthly"]["total"], [5000, 3])
            self.assertEqual(pair["cumulative"]["total"], [50000, -1])
            self.assertEqual(pair["cumulative"]["residential"], [5000, -1])
            self.assertEqual(nea.sector_period(pair)["secondaryYiKWh"], 30000)

    def test_reject_invalid_source_or_missing_observation(self):
        for head, body, url in [(HEAD, MONTH + YTD, URL.replace(".cn/", ".cn.fake/")),
                                (HEAD, MONTH, URL), (HEAD, YTD, URL),
                                (HEAD.replace("同比", "预计同比"), MONTH + YTD, URL),
                                (HEAD.replace("12-19", "12-18"), MONTH + YTD, URL),
                                (HEAD, MONTH.replace("5000", "6000") + YTD, URL),
                                (HEAD, MONTH.replace("达到5000", "暂未公布") + YTD, URL),
                                (HEAD, MONTH + YTD.replace("1—11", "1—10"), URL)]:
            with self.subTest(head=head, url=url), self.assertRaises(ValueError):
                nea.parse_release(head + body, url)

    def test_list_without_release_verb_and_offline_rerun(self):
        article = BytesIO((HEAD + MONTH + YTD).encode())
        article.geturl = lambda: URL
        listing = {"datasource": [{"showTitle": "2026年11月份全社会用电量同比增长3%", "publishUrl": URL}]}
        with (patch.object(nea, "read", return_value=[]),
              patch.object(demand_data, "urlopen", side_effect=[BytesIO(json.dumps(listing).encode()), article])):
            rows = demand_data.sync_nea_national_bulletins([])
        self.assertEqual([(p["totalYiKWh"], p["secondaryYiKWh"]) for p in rows], [(50000, 30000)])
        with patch.object(demand_data, "urlopen", side_effect=OSError("offline")):
            actual = demand_data.sync_nea_national_bulletins([])
            self.assertEqual(demand_data.sync_nea_national_bulletins(list(actual)), actual)
            self.assertIn(98162, [r["totalYiKWh"] for r in actual])

    def test_official_actuals_match_all_views(self):
        releases = nea.read()
        cal = json.loads((ROOT / "data/calendar/release-calendar.json").read_text(encoding="utf-8"))
        entry = next(r for r in cal["items"] if r["id"] == "CAL-05")
        self.assertEqual(entry, next(r for r in calendar.build_release_calendar()["items"] if r["id"] == "CAL-05"))
        self.assertEqual(entry["latestConfirmedPeriod"], releases[-1]["month"])
        self.assertEqual(entry["officialUrl"], releases[-1]["url"])
        self.assertEqual(entry["windowStatus"], "confirmed_current_cycle")
        doc = json.loads((ROOT/"data/econ/power-economy-monitor.json").read_text(encoding="utf-8"))
        demand = json.loads((ROOT/"assets/public-data/electricity-demand.json").read_text(encoding="utf-8"))
        with (ROOT/"data/forecast/monthly-updates.csv").open(encoding="utf-8-sig") as f:
            ledger = list(csv.reader(f))[1:]
        for release in releases:
            ym = release["month"]
            self.assertEqual([r for r in ledger if r[1:3] == ["全国", ym] and r[0] in ("用电", "分项")
                              and r[-2] == release["published"]], nea.ledger_rows(release))
            self.assertIn(nea.sector_period(release), demand["china"]["national"]["sectoralPeriods"])
            for pid, kind in [(ym, "monthly"), (ym[:4] + "-01_" + ym[-2:], "cumulative")]:
                row, = [p for p in doc["monthlyMainTable"]["periods"] if p["periodId"] == pid]
                self.assertEqual([row["periodType"], row["sourceUrl"], row["publishDate"]],
                                 [kind, release["url"], release["published"]])
                for part in ("total", *nea.PARTS):
                    val, = [s for s in row["sectors"] if s["id"] == part]
                    self.assertEqual([val["yiKWh"], val["yoyPct"]], release[kind][part])

    def test_november_views(self):
        doc = json.loads((ROOT/"data/econ/power-economy-monitor.json").read_text(encoding="utf-8"))
        p = {row["periodId"]: row for row in doc["monthlyMainTable"]["periods"]}
        for pid, total, rate, residential, internet, charge in (
            ("2026-11", 8720, 4.3, 1124, 97, 196), ("2026-01_11", 98162, 3.7, 14551, 989, 1697)):
            row = p[pid]
            self.assertEqual((row["totalYiKWh"], row["totalYoYPct"], row["sourceUrl"]), (total, rate, URL))
            self.assertEqual(row["sectors"][-1]["yiKWh"], residential)
            subs = doc["emergingSubsectorsTable"]["subsectors"]
            self.assertEqual([s["observations"][pid]["yiKWh"] for s in subs[-2:]], [internet, charge])
        demand = json.loads((ROOT/"assets/public-data/electricity-demand.json").read_text(encoding="utf-8"))
        ytd = [r for r in demand["china"]["national"]["sectoralPeriods"] if r["period"] == "2026年1—11月"]
        self.assertEqual([(p["totalYiKWh"], p["residentialYoYPct"]) for p in ytd], [(98162, -0.3)])
        with (ROOT/"data/forecast/monthly-updates.csv").open(encoding="utf-8-sig") as f:
            self.assertEqual([r for r in list(csv.reader(f))[1:] if r[-1] == URL],
                             nea.ledger_rows(next(r for r in nea.read() if r["month"] == "2026-11")))
