"""本地公开候选池回归。只在临时目录构造公开、未来、重复和待核材料。"""
from pathlib import Path
import json
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from overview_signals import build_pool  # noqa: E402


def news(when, code="a", title="广西电力负荷变化", fact="全区负荷同比增长。"):
    return {"date": when, "items": [{"title": title, "summary": fact, "topics": ["电力供需"],
            "sources": [{"date": when, "publisher": "国家能源局",
                         "url": "https://www.nea.gov.cn/demo/"+code}]}]}


def project(code="gx-al", review="2026-12-26", published="2026-09-07"):
    return {"id": code, "name": "铝厂"+code, "region": "gx", "reviewOn": review,
            "next": "实际启用产线", "forecast": "核实当月投产进度。",
            "events": [{"id": code+"-plan", "type": "计划", "planned": "2026-12",
                        "published": published, "status": "节能审查已披露", "date": None,
                        "summary": "预计十二月投产，仍待核实。",
                        "sources": [{"title": "广西发改委 · 审查", "published": published,
                                     "url": "https://fgw.gx.gov.cn/notice/"+code}]}]}


class Signals(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)

    def write(self, name, value):
        path = self.root / "data" / (name+".json")
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(json.dumps(value, ensure_ascii=False), encoding="utf-8")

    def pool(self, day="2026-12-19"):
        return build_pool(self.root, day)

    def test_publication_date_windows_not_collection_date(self):
        days = [news(d, d, d+" 全国用电量") for d in
                ("2026-11-19", "2026-11-20", "2026-12-12", "2026-12-13", "2026-12-20")]
        days[0]["date"] = "2026-12-19"
        days[3]["date"] = "2026-12-18"
        self.write("digest", {"days": days})
        items = self.pool()["items"]
        self.assertEqual({e["date"]: e["window"] for e in items},
                         {"2026-11-20": "30d", "2026-12-12": "30d", "2026-12-13": "7d"})
        self.assertEqual(items[0]["recordedOn"], "2026-12-18")
        self.assertFalse(self.pool("2027-02-01")["items"])
        with self.assertRaises(ValueError):
            self.pool("2026-02-29")

    def test_only_known_public_sources_and_no_private_or_pending(self):
        a = news("2026-12-18")
        rows = []
        for url in ("https://www.nea.gov.cn.evil.invalid/test", "http://www.nea.gov.cn/test",
                    "https://evil.invalid@nea.gov.cn/test", "javascript:alert(1)",
                    "https://www.nea.gov.cn/test?token=demo", "https://www.nea.gov.cn/",
                    "https://www.sohu.com/demo", "https://localhost/data"):
            item = news("2026-12-18")["items"][0]
            item["sources"][0]["url"] = url
            rows.append(item)
        a["items"] = rows
        self.write("digest", {"days": [a]})
        for path in ("review/digest", "tracking/candidates", "tracking/decisions", "tracking/public-leads"):
            self.write(path, {"days": [news("2026-12-18")]})
        self.assertEqual(self.pool()["items"], [])

    def test_reviewed_policy_overrides_same_news_and_trial_is_limited(self):
        day = news("2026-12-18", "first?utm_source=feed")
        self.write("digest", {"days": [day]})
        policy = {"id": "new-policy", "title": "煤炭洗选试点通知", "issuer": "国家能源局",
                  "url": "https://www.nea.gov.cn/demo/first", "reviewStatus": "reviewed",
                  "highlights": ["支持项目开展试点。"], "issuedDate": "2026-11-23", "date": "2026-12-18"}
        self.write("policies", {"items": [policy, dict(policy, reviewStatus="pending", id="bad",
                                                      url="https://www.nea.gov.cn/demo/bad")]})
        items = self.pool()["items"]
        self.assertEqual(len(items), 1)
        self.assertEqual(items[0]["route"], "#policy/new-policy")
        self.assertNotEqual(items[0]["issuedDate"], items[0]["date"])
        self.assertIn("试点", items[0]["attention"])

    def test_review_window_is_not_commissioning_or_updated_fact(self):
        projects = [project("gx-old", "2026-12-11"), project("gx-due", "2026-12-19"),
                    project("gx-later", "2026-12-27"), project("gx-up", "2026-12-26")]
        self.write("tracking/projects", {"asOf": "2026-12-19", "projects": projects})
        out = self.pool()
        self.assertEqual(out["stats"]["reviews"], 2)
        self.assertEqual({v["date"] for v in out["items"]}, {"2026-12-19", "2026-12-26"})
        for v in out["items"]:
            self.assertEqual((v["kind"], v["window"]), ("复核", "review"))
            self.assertEqual(v["date"], v["reviewOn"])
            self.assertEqual(v["published"], "2026-09-07")
            self.assertEqual(v["planned"], "2026-12")
            self.assertFalse(v["eventDate"])
            self.assertNotIn("已投产", v["fact"])
        self.assertFalse(self.pool("2026-12-18")["items"])

    def test_event_date_and_supplementary_disclosure(self):
        p = project("gx-latest", "2027-03-02")
        p["events"][0]["sources"].append({"title": "广西发改委 · 补充公告", "published": "2026-12-11",
                                        "url": "https://fgw.gx.gov.cn/notice/followup"})
        q = project("gx-invalid", "2027-01-11", "2026-12-11")
        q["events"][0].update(date="2026-12-30", status="已投运")
        self.write("tracking/projects", {"asOf": "2026-12-19", "projects": [p, q]})
        events = self.pool()["items"]
        self.assertEqual(len(events), 1)
        self.assertEqual(events[0]["status"], "补充披露")
        self.assertEqual(events[0]["firstPublished"], "2026-09-07")
        self.assertEqual(events[0]["date"], "2026-12-11")
        self.assertFalse(self.pool("2026-12-10")["items"])

    def test_peak_periods_and_non_southern_name(self):
        self.write("digest", {"days": [
            news("2026-12-18", "a", "全国最大负荷14.53亿千瓦", "12月15日全国最大负荷达14.53亿千瓦。"),
            news("2026-12-17", "b", "全国用电负荷创新高", "12月15—16日全国用电负荷最高达14.64亿千瓦。"),
            news("2026-12-15", "c", "全国最大电力负荷达14.53亿千瓦"),
            news("2026-12-14", "d", "河北南网新能源全量参与市场交易")
        ]})
        items = self.pool()["items"]
        self.assertEqual(len(items), 3)
        self.assertEqual(next(e for e in items if "河北" in e["title"])["region"], "河北")
        self.assertIn("2026-12-15", [e["eventDate"] for e in items])
        self.assertIn("2026-12-16", [e.get("periodEnd") for e in items])

    def test_heavy_news_volume_keeps_reviews_and_projects(self):
        self.write("digest", {"days": [news("2026-12-19", str(i), f"全国用电量研究{i}") for i in range(70)]})
        reviews = [project("gx-review"+str(i), "2026-12-21") for i in range(5)]
        self.write("tracking/projects", {"asOf": "2026-12-19",
                   "projects": reviews+[project("gx-project", "2026-12-30", "2026-11-22")]})
        self.write("policies", {"items": [{"id": "public-policy", "date": "2026-11-21",
                   "reviewStatus": "reviewed", "title": "电力市场交易规则", "issuer": "国家能源局",
                   "url": "https://www.nea.gov.cn/demo/policy", "highlights": ["政策核对样例。"]}]})
        pool = self.pool()
        self.assertEqual(pool, self.pool())
        items = pool["items"]
        self.assertEqual(len(items), 45)
        self.assertEqual(len({v["id"] for v in items}), len(items))
        self.assertEqual(sum(v["kind"] == "复核" for v in items), 5)
        self.assertLessEqual(sum(v["kind"] == "复核" for v in items[:8]), 1)
        self.assertTrue(any(t["kind"] == "项目" for t in items))
        self.assertTrue(any(t["route"] == "#policy/public-policy" for t in items))
        self.assertEqual(items, sorted(items, key=lambda v: -v["priority"]))


if __name__ == "__main__":
    unittest.main()
