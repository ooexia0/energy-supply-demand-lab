"""逐项目检查规划复核事项的对象、区域和资料时点。"""
import json
import unittest
from datetime import date
from pathlib import Path


DATA = Path(__file__).resolve().parents[1] / "data" / "tracking"


class TrackingPlanning(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.register = json.loads((DATA / "projects.json").read_text(encoding="utf-8"))
        cls.planning = json.loads((DATA / "planning.json").read_text(encoding="utf-8"))
        cls.projects = {p["id"]: p for p in cls.register["projects"]}
        cls.items = cls.planning["items"]

    def test_one_record_per_project_and_all_horizons(self):
        self.assertEqual(self.planning["version"], 1)
        self.assertCountEqual([x["id"] for x in self.items], [p["id"] for p in self.register["projects"]])
        for row in self.items:
            with self.subTest(project=row["id"]):
                project = self.projects[row["id"]]
                self.assertIn(project["city"], row["place"])
                # 公开资料只指明所在地，不能据此推定实际电网供区。
                self.assertEqual(row["area"], "供区待核")
                actions = [row[key].strip() for key in ("near", "mid", "far")]
                self.assertTrue(all(actions))
                self.assertEqual(len(set(actions)), 3)

    def test_evidence_from_same_project_available_at_cutoff(self):
        cutoff = date.fromisoformat(self.planning["asOf"])
        self.assertLessEqual(cutoff, date.fromisoformat(self.register["asOf"]))
        for row in self.items:
            with self.subTest(project=row["id"]):
                events = {event["id"]: event for event in self.projects[row["id"]]["events"]}
                self.assertTrue(row["basis"])
                self.assertEqual(len(row["basis"]), len(set(row["basis"])))
                for eid in row["basis"]:
                    self.assertIn(eid, events)
                    event = events[eid]
                    self.assertLessEqual(date.fromisoformat(event["published"]), cutoff)
                    self.assertTrue(any(s["published"] and date.fromisoformat(s["published"]) <= cutoff
                                        for s in event["sources"]))


if __name__ == "__main__":
    unittest.main()
