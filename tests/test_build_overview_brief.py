"""Integration checks for the scheduled overview. All model requests are mocked."""
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import build_overview_brief as builder


class BriefIntegration(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.out = Path(tmp.name) / "brief.json"
        env = patch.dict(os.environ, {"DEEPSEEK_API_KEY": "sk-test-overview-sentinel",
                                      "DEEPSEEK_MODEL": "deepseek-flash",
                                      "DEEPSEEK_ENFORCE_OFFPEAK": "1",
                                      "DEEPSEEK_BASE_URL": ""})
        env.start()
        self.addCleanup(env.stop)
        pricing = patch.object(builder.engine, "get_deepseek_pricing_window", return_value={"isOffPeak": True})
        self.window = pricing.start()
        self.addCleanup(pricing.stop)
        self.raw = dict(asOf="2026-12-19",items=[
            dict(id="sig-aaa12345678901", kind="项目", region="广东", title="广州算力中心设备调试",
                 date="2026-12-18",published="2026-12-18", fact="广州算力中心正在调试设备。", source="示例机构",
                 url="https://example.org/notice",route="#hotspot/projects/gd-turing",
                 attention="核实设备送电日期和实际上架率。", priority=85, window="7d", private="do-not-write")])
        pool = patch.object(builder, "build_pool", return_value=self.raw)
        pool.start()
        self.addCleanup(pool.stop)
        self.output = {"headline":"关注算力设备调试与实际用电的时间差","highlights":[
            {"id":self.raw["items"][0]["id"], "title":"广州算力中心设备调试","choice":1,
             "attention":"核对送电与实际上架进度。","level":"重点"}]}

    def run_case(self, ai=True, **kw):
        return builder.generate(ROOT, self.raw["asOf"], output=self.out, deepseek=ai, **kw)

    def test_validated_ai_uses_public_source_only_and_cache_tracks_changes(self):
        with patch.object(builder.engine,"call_deepseek_max",return_value=(self.output,{})) as api:
            doc,why=self.run_case()
            self.assertEqual((why,doc["method"]),("generated","deepseek"))
            self.assertEqual(doc["summary"]["highlights"][0]["fact"],self.raw["items"][0]["fact"])
            self.assertEqual(doc["items"][0]["url"],"https://example.org/notice")
            self.assertNotIn("do-not-write",str(api.call_args.kwargs["messages"]))
            self.assertEqual(self.run_case()[1],"cached")
            self.assertEqual(api.call_count,1)
            self.raw["items"][0]["fact"]="广州算力中心完成调试，尚未披露实际用电。"
            self.assertEqual(self.run_case()[1],"generated")
            self.assertEqual(api.call_count,2)
        for s in ["do-not-write","sk-test-overview-sentinel","api_key","reasoning_content"]:
            self.assertNotIn(s,self.out.read_text(encoding="utf8"))

    def test_failure_uses_current_rules_not_previous_summary(self):
        with patch.object(builder.engine,"call_deepseek_max",return_value=(self.output,{})):
            self.run_case()
        self.raw["items"][0]["title"]="更新后的项目进度"
        with patch.object(builder.ai,"enhance",side_effect=RuntimeError("do-not-write")):
            doc,state=self.run_case()
        self.assertEqual((doc["method"],state),("rules","verified-fallback"))
        self.assertEqual(doc["items"][0]["title"],"更新后的项目进度")
        self.assertEqual(doc["summary"]["highlights"],[])
        self.assertNotIn("do-not-write",self.out.read_text(encoding="utf8"))

    def test_tampered_cache_cant_change_source_or_disclose_false_facts(self):
        with patch.object(builder.engine,"call_deepseek_max",return_value=(self.output,{})):
            doc,_=self.run_case()
        doc["items"][0]["url"]="https://example.com/unverified"
        doc["summary"]["highlights"][0]["fact"]="改变了上次事实"
        builder.atomic_write(self.out,doc)
        fixed,_=self.run_case(False)
        self.assertEqual(fixed["method"],"rules")
        self.assertNotIn("unverified",self.out.read_text(encoding="utf8"))

    def test_peak_time_no_key_and_no_input_do_not_call_model(self):
        with patch.object(builder.ai,"enhance") as model:
            self.window.return_value={"isOffPeak":False}
            self.assertEqual(self.run_case()[1],"outside-window")
            with patch.dict(os.environ,{"DEEPSEEK_API_KEY":""}):
                self.assertEqual(self.run_case()[1],"rules")
            self.raw["items"]=[]
            self.assertEqual(self.run_case()[0]["ticker"],[])
            model.assert_not_called()

    def test_only_due_reviews_allow_future_dates(self):
        self.raw["items"][0].update(date="2026-12-21")
        self.assertEqual(self.run_case(False)[0]["items"],[])
        self.raw["items"][0].update(kind="复核",reviewOn="2026-12-21")
        self.assertEqual(len(self.run_case(False)[0]["items"]),1)
        self.raw["items"][0].update(route="#hotspot/review")
        self.assertEqual(self.run_case(False)[0]["items"],[])

    def test_no_rollback_to_prior_date(self):
        self.run_case(False)
        self.raw["asOf"]="2026-12-18"
        with self.assertRaises(RuntimeError):
            self.run_case(False)
        self.assertEqual(json.loads(self.out.read_bytes())["asOf"],"2026-12-19")


if __name__ == '__main__':
    unittest.main()
