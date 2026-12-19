"""Test project discovery using synthetic feeds, a temporary registry, and no network."""
from contextlib import ExitStack, redirect_stderr, redirect_stdout
from datetime import datetime
from io import StringIO
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import daily_digest as daily

DAY = "2026-11-14"
NOW = datetime(2026, 11, 14, 13, 15, tzinfo=daily.CHINA)
TITLE = "海南凯美特化工装置检修完成恢复生产"
HREF = "https://news.google.com/rss/articles/TEST"
ORIGINAL = "https://epaper.cs.com.cn/sample/notice.html"


class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW


def rss(title=TITLE, url=HREF, source="中国证券报"):
    return (f"<rss><channel><item><title>{title}</title><link>{url}</link><source>{source}</source>"
            "<pubDate>Sat, 14 Nov 2026 01:00:00 GMT</pubDate></item></channel></rss>").encode()


class ProjectDiscovery(unittest.TestCase):
    def setUp(self):
        ctx = ExitStack()
        self.addCleanup(ctx.close)
        self.data = Path(ctx.enter_context(tempfile.TemporaryDirectory()))
        self.path = self.data / "tracking" / "projects.json"
        self.leads = self.path.with_name("candidates.json")
        self.path.parent.mkdir()
        self.projects = [{"id": "hn-test", "name": "海南凯美特", "region": "hn",
                          "aliases": ["本地未公开别名"], "events": [], "reviewOn": DAY}]
        self.write_registry(DAY)
        ctx.enter_context(patch.multiple(daily, DATA=self.data, REVIEW=self.data / "review", datetime=Clock))
        self.stderr = ctx.enter_context(redirect_stderr(StringIO()))
        ctx.enter_context(redirect_stdout(StringIO()))
        self.net = ctx.enter_context(patch.object(daily, "urlopen", side_effect=AssertionError("network")))
        self.fetch = ctx.enter_context(patch.object(daily, "fetch", return_value=(rss(), "utf-8")))
        self.resolve = ctx.enter_context(patch.object(daily, "resolve_google", return_value=ORIGINAL))
        self.collect = ctx.enter_context(patch.object(daily, "collect", return_value=([], [])))
        self.draft = ctx.enter_context(patch.object(daily, "draft_single_day"))
        self.model = ctx.enter_context(patch.object(daily, "draft_digest_with_loop"))

    def tearDown(self):
        self.model.assert_not_called()
        self.net.assert_not_called()

    def write_registry(self, day):
        registry = {"version": 1, "asOf": day, "projects": self.projects}
        self.path.write_text(json.dumps(registry), encoding="utf-8")

    def call(self, *args):
        with patch.object(sys, "argv", ["daily_digest.py", *args]):
            daily.main()

    def test_standalone_checks_public_sources_without_touching_digest_or_registry(self):
        before = self.path.read_bytes()
        self.call("--projects-only", "--dry-run")
        self.assertFalse(self.leads.exists())
        self.call("--projects-only")
        first = self.leads.read_bytes()
        self.call("--projects-only")
        self.assertEqual(first, self.leads.read_bytes())
        self.assertEqual(before, self.path.read_bytes())
        self.assertFalse((self.data / "digest.json").exists())
        self.collect.assert_not_called()
        self.draft.assert_not_called()
        result = json.loads(first)
        self.assertEqual(len(result["candidates"]), 1)
        self.assertEqual(result["candidates"][0]["url"], ORIGINAL)
        self.assertEqual(result["candidates"][0]["type"], "复产")
        self.assertTrue(result["reviews"][0]["due"])
        self.assertEqual(self.resolve.call_count, 3)
        queries = " ".join(unquote(call.args[0]) for call in self.fetch.call_args_list)
        self.assertNotIn("本地未公开别名", queries)
        self.assertTrue(all(area in queries for area in ("广东", "广西", "云南", "贵州", "海南")))

    def test_project_feed_stays_out_of_daily_selection(self):
        regular = [{"title": "广西氧化铝项目试生产", "date": DAY,
                    "publisher": "防城港日报", "url": "https://paper.fcgtvb.com/fixture/1.html"}]
        self.collect.return_value = (regular, [])
        self.draft.side_effect = lambda *args: self.assertTrue(self.leads.is_file())
        self.call("--catchup-days", "0", "--fallback-only")
        self.draft.assert_called_once()
        self.assertEqual([item["title"] for item in self.draft.call_args.args[2]], ["广西氧化铝项目试生产"])
        rows = json.loads(self.leads.read_bytes())["candidates"]
        self.assertEqual({item["region"] for item in rows}, {"hn", "gx"})

    def test_already_published_day_updates_only_the_project_list(self):
        saved = self.data / "digest.json"
        saved.write_text(json.dumps({"days": [{"date": DAY, "items": [{"title": "已发布"}]}]}))
        before = saved.read_bytes()
        self.call("--catchup-days", "0")
        self.assertTrue(self.leads.is_file())
        self.assertEqual(before, saved.read_bytes())
        self.draft.assert_not_called()
        self.collect.assert_not_called()

    def test_no_backfill_from_a_later_registry(self):
        self.call("--date", "2026-11-10", "--fallback-only")
        self.write_registry("2026-11-15")
        self.call("--projects-only")
        self.path.unlink()
        self.call("--projects-only")
        self.fetch.assert_not_called()
        self.assertFalse(self.leads.exists())

    def test_unresolved_and_reposted_links_are_not_added(self):
        for bad in (None, HREF, "https://finance.sina.com.cn/example.html", "javascript:alert(1)"):
            self.resolve.return_value = bad
            self.call("--projects-only")
            self.assertEqual(json.loads(self.leads.read_bytes())["candidates"], [])

    def test_direct_source_survives_a_timeout_and_aggregator_throttling(self):
        listing = """
        <li><a href="/content/post_1.html">广州智算中心项目节能报告审查意见公示</a>2026-11-13</li>
        <li><a href="/content/post_2.html">广州数据中心项目计划2026-11-13投产</a></li>
        <li><a href="//else.example.org/doc">广州电池工厂生产线投产</a>2026-11-12</li>
        <li><a href="/content/post_3.html">广州汽车工厂停产</a>2026-11-15</li>"""

        def source(url, **kwargs):
            if "fgw.gz.gov.cn" in url:
                return listing.encode(), "utf-8"
            if "google.com" in url:
                return rss(), "utf-8"
            raise TimeoutError

        self.fetch.side_effect = source
        self.resolve.side_effect = HTTPError(HREF, 429, "rate limited", None, None)
        self.call("--projects-only")
        self.assertIn("遇到限流", self.stderr.getvalue())
        rows = json.loads(self.leads.read_bytes())["candidates"]
        self.assertEqual([row["url"] for row in rows], ["https://fgw.gz.gov.cn/content/post_1.html"])

    def test_failure_preserves_previous_version_and_does_not_block_digest(self):
        self.call("--projects-only")
        old = self.leads.read_bytes()
        self.fetch.side_effect = TimeoutError
        self.call("--catchup-days", "0")
        self.assertEqual(self.leads.read_bytes(), old)
        self.assertIn("项目跟踪未更新", self.stderr.getvalue())
        self.draft.assert_called_once()

    def test_resolution_is_bounded_and_skips_supply_or_future_rows(self):
        self.fetch.return_value = (rss(source=""), "utf-8")
        rows = [{"title": TITLE, "url": HREF + str(n), "date": DAY, "publisher": "测试来源"}
                for n in range(20)]
        rows[0]["date"] = DAY + " 23:30"
        rows[1]["title"] = "海南发电厂机组检修"
        daily.collect_project_leads(NOW, rows, self.projects)
        self.assertEqual(self.resolve.call_count, 8)
        self.assertEqual(self.resolve.call_args_list[0].args, (HREF + "2",))
        self.assertEqual(rows[2]["url"], HREF + "2")


if __name__ == "__main__":
    unittest.main()
