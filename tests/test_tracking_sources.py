"""公开项目资料的口径、时间顺序和来源回归检查。仅访问仓库内文件。"""
import json
import unittest
from datetime import date
from pathlib import Path
from urllib.parse import urlsplit


DATA = Path(__file__).resolve().parents[1] / "data"
TYPES = set("计划 建设 投产 爬坡 检修 延期 减产 停运 复产 退出 置换 实绩 核查".split())


def load_data(path):
    return json.loads((DATA / path).read_text(encoding="utf-8"))


def source_key(url):
    """有无 www 或 PDF 页码不影响资料归属。"""
    parts = urlsplit(url)
    return parts.hostname.removeprefix("www."), parts.path, parts.query


def period_start(value):
    """只为检查先后次序补齐日期，不改动资料中年月的原始精度。"""
    parts = value.split("-")
    return date.fromisoformat("-".join(parts + ["01"] * (3 - len(parts))))


class TrackingSources(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.register = load_data("tracking/projects.json")
        cls.items = {p["id"]: p for p in cls.register["projects"]}
        cls.events = {e["id"]: e for p in cls.items.values() for e in p["events"]}

    def test_identity_and_provenance(self):
        cutoff = date.fromisoformat(self.register["asOf"])
        self.assertEqual(self.register["version"], 1)
        self.assertEqual(len(self.items), len(self.register["projects"]))
        self.assertEqual(len(self.events), sum(len(p["events"]) for p in self.items.values()))
        self.assertEqual({p["region"] for p in self.items.values()}, {"gd", "gx", "yn", "gz", "hn"})
        for pid, project in self.items.items():
            with self.subTest(project=pid):
                self.assertRegex(pid, r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
                for field in ("city", "name", "industry", "scope", "forecast", "planning", "next"):
                    self.assertTrue(project[field].strip(), field)
                self.assertIsInstance(project["aliases"], list)
                if project["reviewOn"]:
                    date.fromisoformat(project["reviewOn"])
                self.assertTrue(project["events"])
                known = [e["published"] for e in project["events"] if e["published"]]
                self.assertEqual(known, sorted(known))

        for eid, event in self.events.items():
            with self.subTest(event=eid):
                self.assertRegex(eid, r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
                self.assertIn(event["type"], TYPES)
                self.assertTrue(event["status"].strip() and event["summary"].strip())
                self.assertTrue(event["sources"])
                published = []
                urls = set()
                for source in event["sources"]:
                    url = urlsplit(source["url"])
                    self.assertEqual(url.scheme, "https")
                    self.assertTrue(url.hostname and source["title"].strip())
                    self.assertNotIn(source["url"], urls)
                    urls.add(source["url"])
                    if source["published"]:
                        self.assertLessEqual(date.fromisoformat(source["published"]), cutoff)
                        published.append(source["published"])
                self.assertEqual(event["published"], min(published, default=None))
                if event["planned"]:
                    self.assertRegex(event["planned"], r"^\d{4}-\d\d(-\d\d)?$")
                    period_start(event["planned"])
                if event["date"]:
                    when = period_start(event["date"])
                    self.assertLessEqual(when, date.fromisoformat(event["published"]) if published else cutoff)

    def test_forecast_sources_covered_once(self):
        original = load_data("forecast/project-study.json")
        for record in original["plan"] + original["track"]:
            with self.subTest(record=record["name"]):
                matches = [
                    (p, e) for p in self.items.values() for e in p["events"]
                    if any(source_key(s["url"]) == source_key(record["url"]) for s in e["sources"])
                ]
                self.assertEqual(len(matches), 1)
                project, event = matches[0]
                self.assertEqual(project["name"], record["name"])
                if "id" in record:
                    self.assertEqual(project["legacyId"], record["id"])
                    self.assertEqual(event["published"], record["issued"])
                    self.assertEqual(event["planned"], record["start"])
                    self.assertIsNone(event["date"])
                    self.assertEqual(event["type"], "计划")
                else:
                    self.assertEqual(project["region"], record["region"])
        self.assertEqual(self.events["gx-longlin-stock"]["type"], "核查")

    def test_maintenance_and_resumption_dates(self):
        planned = self.events["hn-kaimeite-maintenance"]
        self.assertIsNone(planned["date"])
        self.assertEqual(planned["planned"], "2026-06-28")
        stop = self.events["hn-kaimeite-stopped"]
        self.assertEqual((stop["date"], stop["published"]), ("2026-06-28", "2026-10-10"))
        self.assertEqual(self.events["hn-kaimeite-delay"]["type"], "延期")
        restart = self.events["hn-kaimeite-reopen"]
        self.assertEqual(restart["published"], "2026-11-14")
        self.assertIsNone(restart["date"])  # 公告称已经复产，具体恢复日未披露。
        self.assertEqual(self.events["gz-tongzi-reopen"]["date"], "2025-09-25")
        self.assertEqual(self.events["gz-tongzi-reopen"]["published"], "2025-09-27")

    def test_dismantling_and_duplicate_coverage(self):
        stop = self.events["yn-muguang-stop"]
        removal = self.events["yn-muguang-retire"]
        self.assertEqual((stop["date"], removal["date"]), ("2025-12", "2026-05"))
        self.assertEqual(stop["published"], removal["published"])
        self.assertEqual(stop["published"], "2026-10-14")
        building = self.events["gz-telecom-civil"]
        self.assertEqual((building["date"], building["published"]), ("2026-09-20", "2026-09-22"))
        self.assertEqual(building["type"], "建设")
        self.assertIn("2026-12-01", [s["published"] for s in building["sources"]])
        self.assertEqual(self.events["yn-honghe-power-facility"]["type"], "建设")


if __name__ == "__main__":
    unittest.main()
