"""五省区项目跟踪的离线回归测试。只读合成样本并写临时目录。"""
import hashlib
import json
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import track_demand_projects as tracker

DAY = "2026-10-13"
URL = "https://company.example.org/report/20"


def article(title="海南凯美特停车检修", **updates):
    row = {"title": title, "url": URL, "date": "2026-10-12 14:00", "publisher": "企业公告"}
    row.update(updates)
    return row


def project(pid, region, name, **updates):
    return dict({"id": pid, "region": region, "name": name, "events": []}, **updates)


def write(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False), encoding="utf-8")


class ProjectTrackingTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.data = Path(tmp.name) / "data"
        self.folder = self.data / "tracking"
        self.folder.mkdir(parents=True)
        self.registry = self.folder / "projects.json"
        self.output = self.folder / "candidates.json"
        self.projects = [
            project("hn-1", "hn", "海南凯美特气体有限公司", aliases=["海南凯美特"], reviewOn="2026-10-10"),
            project("yn-1", "yn", "云南宏合低碳铝项目", aliases=["宏合铝厂", "云南宏合"]),
            project("gz-1", "gz", "贵安电信B5、B6机楼", aliases=["中国电信云计算贵州信息园"]),
            project("gd-1", "gd", "黄埔示范智算中心", events=[
                {"type": "计划", "published": "2026-10-01", "planned": "2027-02",
                 "sources": [{"url": URL + "0", "published": "2026-10-01"}]}]),
        ]
        self.seed()
        write(self.data / "digest.json", {"days": []})

    def seed(self):
        write(self.registry, {"version": 1, "asOf": DAY, "projects": self.projects})

    def run_update(self, rows=None, cutoff=DAY, **kwargs):
        return tracker.update_candidates(rows, as_of=cutoff, data_dir=self.data, **kwargs)

    def test_latest_status_is_not_automatically_written_to_ledger(self):
        before = self.registry.read_bytes()
        inputs = [
            article("海南凯美特预计6月28日起停车检修80天", date="2026-06-27"),
            article("海南凯美特因上游调整检修延期", url=URL+"a", date="2026-10-10"),
            article("海南凯美特已复产，安庆凯美特检修延期", url=URL+"b", date="2026-11-14"),
        ]
        old = self.run_update(inputs)
        self.assertEqual([c["type"] for c in old["candidates"]], ["延期", "计划"])
        new = self.run_update(inputs, "2026-11-15")
        self.assertEqual([c["type"] for c in new["candidates"]], ["复产", "延期", "计划"])
        first = new["candidates"][0]
        self.assertEqual((first["region"], first["projectId"]), ("hn", "hn-1"))
        self.assertNotIn("延期", first["signals"])
        self.assertEqual(first["firstSeen"], "2026-11-15")
        self.assertEqual(first["published"], "2026-11-14")
        self.assertNotIn("date", first)
        self.assertEqual(new["candidates"][-1]["firstSeen"], DAY)
        self.assertEqual(self.registry.read_bytes(), before)
        self.assertEqual({p.name for p in self.folder.iterdir()}, {"projects.json", "candidates.json"})

    def test_known_alias_new_project_and_multiple_events(self):
        rows = [
            article("宏合铝厂一期投产后逐步达产"),
            article("广西防城港氧化铝项目正式投运", url=URL+"x"),
            article("中国电信云计算贵州信息园土建竣工，尚未投产", url=URL+"y"),
            article("黄埔示范智算中心生产线退役", url=URL+"z"),
        ]
        self.assertTrue(tracker.is_project_lead(rows[0], {"projects": self.projects}))
        by_region = {r["region"]: r for r in self.run_update(rows)["candidates"]}
        self.assertEqual(by_region["yn"]["projectId"], "yn-1")
        self.assertEqual(set(by_region["yn"]["signals"]), {"爬坡", "投产"})
        self.assertEqual(by_region["gz"]["type"], "核查")
        self.assertEqual(by_region["gd"]["type"], "退出")
        self.assertIsNone(by_region["gx"]["projectId"])

    def test_supply_projects_region_conflicts_and_ambiguous_aliases(self):
        self.projects.append(project("yn-2", "yn", "云南同名项目", aliases=["宏合铝厂"]))
        self.seed()
        for title in ("贵州算力园区配套供电工程投产", "云南宏合间隔扩建工程投运",
                      "海南某核电厂检修", "福建水泥厂生产线投运", "南方数据中心项目开工",
                      "广东广西化工项目竣工", "宏合铝厂开始投产", "供需形势年度综述"):
            with self.subTest(title=title):
                self.assertFalse(tracker.is_project_lead(article(title), self.projects))
        self.assertFalse(self.run_update([article(region="云南")])["candidates"])

    def test_proposed_and_negated_resumption_cannot_mean_operation(self):
        for wording, kind in (("暂不复产", "核查"), ("计划恢复生产", "计划"), ("拟恢复运行", "计划"),
                              ("已恢复生产", "复产"), ("尚未复产", "核查"), ("尚未明确复产时间", "核查")):
            with self.subTest(wording=wording):
                leads = self.run_update([article("海南凯美特" + wording)], dry_run=True)
                self.assertEqual(leads["candidates"][0]["type"], kind)

    def test_one_notice_can_report_multiple_projects(self):
        # 广州一线已经有该原文，仍需跟踪另一条产线。
        self.projects.append(project("gd-2", "gd", "花都化纤厂"))
        self.seed()
        same_source = article("黄埔示范智算中心投产。花都化纤厂恢复运行", url=URL+"0")
        rows = self.run_update([same_source])["candidates"]
        self.assertEqual([(r["projectId"], r["type"]) for r in rows], [("gd-2", "复产")])

    def test_only_manual_public_source_can_add_brief(self):
        manual = self.folder / "public-leads.json"
        title = "海南示范聚酰胺项目试车"
        news = article(title, snippet="采集内容未核，不得直接展示", brief="外部字段无效")
        row = self.run_update([news])["candidates"][0]
        self.assertNotIn("brief", row)
        self.assertNotIn("采集内容", str(row))
        records = [
            article(title, snippet="已进入试车阶段，后续需跟踪负荷爬坡。", url=URL+"#page=1"),
            article("广西铝合金项目场平工作完成", url=URL+"21", snippet="下一步核实建设进度。"),
            article("贵州示范煤矿关闭退出通告", url=URL+"22"),
            article("广东化纤项目装置开车", url=URL+"23"),
        ]
        write(manual, records)
        new = {i["region"]: i for i in self.run_update([news])["candidates"]}
        self.assertEqual(new["hn"]["brief"], records[0]["snippet"])
        self.assertEqual(new["gx"]["type"], "建设")
        self.assertEqual(new["gz"]["type"], "退出")
        self.assertEqual(new["gd"]["type"], "投产")
        self.assertNotIn("brief", new["gd"])
        manual.unlink()
        self.assertFalse(any("brief" in r for r in self.run_update()["candidates"]))

    def test_plant_recovery_is_distinct_from_downstream_and_neighboring_loads(self):
        self.projects.append(project("gx-1", "gx", "隆林县电解铝存量", aliases=["隆林电解铝"]))
        self.seed()
        rows = [
            article("区域经济动向", region="hn", snippet="海南炼化装置完成检修，转入正常生产。"),
            article("市领导到隆林调研", region="gx", url=URL+"x",
                    snippet="广西安喆尔铝合金杆线材项目仍在建设，需与同一报道中的电解铝项目分别跟踪。"),
            article("贵州自愿申请关闭煤矿的通告", url=URL+"y"),
            article("清溪项目动向", region="gd", url=URL+"z", snippet="东莞电池产业园整体搬迁后全面投产。"),
            article("铜仁项目进展", region="gz", url=URL+"w", snippet="铜仁锂电池材料项目在推进场平与环评。"),
        ]
        result = self.run_update(rows)["candidates"]
        self.assertEqual(len(result), 5)
        self.assertTrue(all(r["projectId"] is None for r in result))
        by_url = {r["url"]: r for r in result}
        self.assertEqual(by_url[URL]["type"], "复产")
        self.assertEqual(by_url[URL+"x"]["type"], "建设")
        self.assertEqual(by_url[URL+"y"]["type"], "退出")
        self.assertEqual(set(by_url[URL+"z"]["signals"]), {"置换", "投产"})
        self.assertEqual(by_url[URL+"w"]["type"], "建设")

    def test_digest_and_raw_sources_same_article_or_same_title(self):
        title = "海南凯美特停车检修"
        write(self.data / "digest.json", {"days": [
            {"date": DAY, "items": [{"title": title, "region": "海南", "sources": [article()]}]},
            {"date": "2026-10-16", "items": [{"title": "海南凯美特复工", "sources": [
                article("海南凯美特复产", url=URL+"future")]}]},
        ]})
        rows = [article(url=URL + "?utm_source=digest#page=2"), article(url=URL+"2", publisher="企业官网")]
        result = self.run_update(rows)
        self.assertEqual(len(result["candidates"]), 1)
        item = result["candidates"][0]
        self.assertEqual(len(item["evidence"]), 2)
        self.assertNotIn("text", item)
        old = self.output.read_bytes()
        self.assertEqual(self.run_update(list(reversed(rows))), result)
        self.assertEqual(self.output.read_bytes(), old)
        # 原文离开每日资讯窗口也不能丢失尚未核实的线索。
        write(self.data / "digest.json", {"days": []})
        self.assertEqual(self.run_update()["candidates"], [item])
        event = {"published": DAY, "type": "检修", "sources": [{"url": URL+"2#page=3"}]}
        self.projects[0]["events"].append(event)
        self.seed()
        after = self.run_update(rows)
        self.assertFalse(after["candidates"])
        self.assertEqual(after["archive"][0]["decision"], "recorded")
        self.assertEqual(len(after["archive"][0]["evidence"]), 2)

    def test_duplicate_ledger_article_and_time_precision(self):
        repeat = article("黄埔示范智算中心预计2月投产", url=URL+"0?utm_medium=x")
        result = self.run_update([repeat])
        self.assertEqual(result["candidates"], [])
        self.assertEqual([r["due"] for r in result["reviews"]], [True, False])
        self.assertEqual(result["reviews"][1]["reviewOn"], "2027-02-01")
        self.assertTrue(self.run_update(cutoff="2027-02-01")["reviews"][1]["due"])
        self.assertEqual(json.loads(self.registry.read_bytes())["projects"][3]["events"][0]["planned"], "2027-02")

    def test_bad_links_withdrawals_invalid_and_future_dates(self):
        rows = [article(url=v) for v in (None, "", "javascript:alert('x')", "file:///Local", "http://localhost/a",
                                       "https://127.0.0.1/abc", "https://news.google.com/articles/a", "http://[",
                                       "https://x.com:invalid/doc", "https://abc:test@evil.org/doc",
                                       "https://portal.sina.com.cn/doc", "https://www.foo.local/info")]
        rows.extend([article(status="rejected"), article(withdrawn=True), article(drop=True),
                     article(date="2026-10-13T17:12:34Z"), article(availableOn="2027-01-01"),
                     article(date="2026-02-29"), article(publisher=""), None, {}, 1])
        self.assertFalse(self.run_update(rows)["candidates"])
        undated = article()
        del undated["date"]
        item = self.run_update([undated])["candidates"][0]
        self.assertIsNone(item["published"])
        self.assertEqual(item["type"], "核查")

    def test_review_decision_is_not_public_or_requeued(self):
        oid = self.run_update([article()])["candidates"][0]["id"]
        reason = "内部调查发现不属于本项目"
        write(self.folder / "decisions.json", {"version": 1, "decisions": [
            {"id": oid, "date": DAY, "decision": "dismiss", "reason": reason}]})
        for _ in range(2):
            new = self.run_update([article()])
            self.assertFalse(new["candidates"])
            self.assertEqual(new["archive"][0]["decision"], "dismiss")
            self.assertNotIn(reason, self.output.read_text(encoding="utf-8"))

    def test_no_writes_on_failure_or_preview(self):
        self.run_update([article()], dry_run=True)
        self.assertFalse(self.output.exists())
        self.run_update([article()])
        before = self.output.read_bytes()
        with self.assertRaises(ValueError):
            self.run_update([], "2026-10-10")
        write(self.data / "digest.json", {"days": "异常"})
        with self.assertRaises(ValueError):
            self.run_update()
        self.assertEqual(self.output.read_bytes(), before)
        self.registry.unlink()
        with self.assertRaises(FileNotFoundError):
            self.run_update()
        self.assertEqual(self.output.read_bytes(), before)

    def test_freeze_does_not_overwrite_or_backfill(self):
        snapshot = self.data.parent / "freeze.json"
        self.run_update([article()], freeze=snapshot)
        packet = json.loads(snapshot.read_bytes())
        expected = packet.pop("sha256")
        self.assertEqual(expected, hashlib.sha256(tracker._dump(packet)).hexdigest())
        self.assertEqual(packet["asOf"], DAY)
        self.assertEqual(packet["tracking"]["candidates"][0]["published"], "2026-10-12")
        before = self.output.read_bytes()
        with self.assertRaises(FileExistsError):
            self.run_update([article("海南凯美特已经复产", url=URL+"2")], freeze=snapshot)
        self.assertEqual(self.output.read_bytes(), before)
        with self.assertRaises(ValueError):
            self.run_update(freeze=self.folder / "do-not-publish.json")
        self.assertFalse((self.folder / "do-not-publish.json").exists())


if __name__ == "__main__":
    unittest.main()
