"""Regression fixtures for the scheduled digest. No live sources or model clients."""
from contextlib import ExitStack
from datetime import datetime
import json
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import daily_digest as daily
import digest_drafts as drafts
import sync_frontier_ai_energy as frontier
import sync_provincial_spot_briefs as spot

DAY = "2026-12-15"
NOW = datetime(2026, 12, 15, 12, 20, tzinfo=daily.CHINA)


class Clock(datetime):
    @classmethod
    def now(cls, tz=None):
        return NOW


class DailyUpdate(unittest.TestCase):
    def setUp(self):
        ctx = ExitStack()
        self.addCleanup(ctx.close)
        self.data = Path(ctx.enter_context(tempfile.TemporaryDirectory()))
        self.review = self.data / "review" / "digest"
        self.review.mkdir(parents=True)
        self.path = self.review / (DAY + ".json")
        self.args = SimpleNamespace(force=False, fallback_only=True, model="", loop_rounds=0, dry_run=False)
        ctx.enter_context(patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}))
        for module, key in [(daily, "REVIEW"), (frontier, "REVIEW_DIGEST"), (spot, "REVIEW_DIGEST")]:
            ctx.enter_context(patch.multiple(module, ROOT=self.data, DATA=self.data, datetime=Clock, **{key: self.review}))
        for key, replacement in (("enrich", lambda c: c), ("resolve_all", lambda _: None),
                                 ("data_notes", lambda _: []), ("hotspot_topics", lambda: []),
                                 ("get_scenario_settings", lambda *a: ("offline", 3, "max"))):
            ctx.enter_context(patch.object(daily, key, replacement))
        self.model = ctx.enter_context(patch.object(daily, "draft_digest_with_loop",
                                                   side_effect=AssertionError("unexpected model")))
        self.rows = [dict(title=f"测试电力供需动态{i}", url=f"https://www.nea.gov.cn/test/{i}",
                          date=DAY, publisher="国家能源局", feed="离线测试", isDirect=True,
                          text="此条为电力供需实验室离线测试，所有数据仅作程序核对。" * 4) for i in range(4)]

    def write(self, **fields):
        doc = dict(date=DAY, status="pending", items=[])
        doc.update(fields)
        self.path.write_text(json.dumps(doc, ensure_ascii=False), encoding="utf-8")
        return doc

    def run_day(self, rows=None):
        daily.draft_single_day(DAY, NOW, self.rows if rows is None else rows, [], self.args, "")

    def test_held_and_reviewed_days_are_immutable_for_all_three_ingests(self):
        self.args.force = True
        item = dict(self.rows[0], keySentences=["合成测试样例说明，现货市场材料尚待复核。" * 3],
                    metrics={"mentions": ["123"]})
        for flags in ({"status":"partial"}, {"status":"approved"}, {"status":"published"},
                      {"reviewStatus":"hold"}, {"hold":True}, {"decision":"rejected"},
                      {"items":[{"title":"保留", "reviewedBy":"test"}]}):
            self.write(**flags)
            before = self.path.read_bytes()
            self.run_day()
            self.assertEqual(spot.stage_spot_digest_items([item]), 0)
            self.assertEqual(frontier.stage_frontier_digest_drafts([item]), 0)
            self.assertEqual(before, self.path.read_bytes())
        self.model.assert_not_called()

    def test_pending_evidence_and_previous_items_survive_a_retry(self):
        previous = self.write(items=[{"title":"人工补充", "sources":[{"url":"local"}]}],
                              candidates=[{"id":"prior", "text":"此前的原文"}], note="不变")
        self.run_day()
        doc = json.loads(self.path.read_bytes())
        self.assertEqual(doc["items"][0], previous["items"][0])
        self.assertEqual(doc["candidates"][0], previous["candidates"][0])
        self.assertEqual((doc["status"], doc["loopRounds"], doc["note"]), ("pending", 0, "不变"))
        self.assertEqual(len(doc["items"]), 5)
        self.args.force = True
        self.run_day()
        self.assertEqual(doc, json.loads(self.path.read_bytes()))
        self.model.assert_not_called()

    def test_no_future_sources_even_after_enrichment(self):
        rows = [*self.rows, dict(self.rows[0], title="次日材料", date="2026-12-16")]
        def late(row):
            return dict(row, date=DAY+" 13:00") if row["url"].endswith("/1") else row
        with patch.object(daily, "enrich", late):
            self.run_day(rows)
        self.assertEqual([c["title"] for c in json.loads(self.path.read_bytes())["candidates"]],
                         [self.rows[i]["title"] for i in (0, 2, 3)])

    def test_catchup_skips_even_one_published_item_and_counts_calendar_days(self):
        (self.data / "digest.json").write_text(json.dumps({"days":[{"date":"2026-12-14",
                                                "items":[{"title":"已发布"}]}]}), encoding="utf-8")
        with patch.object(sys, "argv", ["main", "--catchup-days", "2", "--fallback-only"]), \
             patch.object(daily, "collect", return_value=([], [])) as collect, \
             patch.object(daily, "draft_single_day") as draft:
            daily.main()
        self.assertEqual([c.args[0] for c in draft.call_args_list], ["2026-12-13", DAY])
        self.assertGreaterEqual(collect.call_args.args[1], 96)

    def test_review_written_during_collection_wins(self):
        previous = self.write()
        reviewed = self.write(status="approved")
        with self.assertRaises(RuntimeError):
            drafts.save_draft(self.path, previous, previous)
        self.assertEqual(json.loads(self.path.read_bytes()), reviewed)
        self.assertFalse(list(self.review.glob("*.tmp")))

    def test_all_four_scheduled_invocations_enforce_cost_window(self):
        workflow = (ROOT / ".github/workflows/observatory.yml").read_text(encoding="utf-8")
        self.assertEqual(workflow.count("DEEPSEEK_ENFORCE_OFFPEAK:"), 4)
        self.assertEqual(workflow.count("DEEPSEEK_ENFORCE_OFFPEAK: \x24{{ github.event_name == 'schedule' && '1' || '0' }}"), 4)
        self.assertIn("daily_digest.py --catchup-days 2", workflow)
        step = workflow.split("      - name: Prepare sourced overview alerts", 1)[1].split("      - name:", 1)[0]
        self.assertIn("github.event_name == 'schedule' || (github.event_name == 'workflow_dispatch' && inputs.digest)", step)
        self.assertIn("DEEPSEEK_API_KEY: ${{ secrets.DEEPSEEK_API_KEY }}", step)
        self.assertIn("DEEPSEEK_MODEL: ${{ vars.DEEPSEEK_MODEL }}", step)
        self.assertIn("build_overview_brief.py --deepseek", step)
        self.assertLess(workflow.index("scripts/auto_publish_verified.py"), workflow.index("build_overview_brief.py"))
        self.assertLess(workflow.index("build_overview_brief.py"), workflow.index("git_safe_commit_push.py"))
        self.assertTrue(all(schedule in workflow for schedule in ("30 21 * * *", "20 4 * * *", "15 11 * * *")))
