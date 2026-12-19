"""离线端到端检查。只用临时记忆目录和模拟模型应答，不读用户凭据。"""
from pathlib import Path
import json
import sys
import tempfile
import unittest
from unittest.mock import patch

try:
    from playwright.sync_api import Error, expect, sync_playwright
except ImportError:
    sync_playwright = None

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
sys.path.insert(0, str(ROOT / "tests"))
import assistant_deepseek as provider
import local_memory
import preview_local
from package_site import _stage
from test_local_memory import listening


@unittest.skipUnless(sync_playwright, "Requires the optional Playwright package")
class UnifiedAssistant(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runtime = sync_playwright().start()
        cls.addClassCleanup(runtime.stop)
        chrome = runtime.chromium
        try:
            options = {} if Path(chrome.executable_path).is_file() else {"channel": "chrome"}
            cls.browser = chrome.launch(headless=True, **options)
        except Error as exc:
            if "not found" in str(exc) or "doesn't exist" in str(exc):
                raise unittest.SkipTest("Install Chromium or Chrome for offline UI tests") from exc
            raise
        cls.addClassCleanup(cls.browser.close)
        temp = tempfile.TemporaryDirectory(prefix="lab-assistant-ui-")
        cls.addClassCleanup(temp.cleanup)
        cls.folder = Path(temp.name)
        cls.site = cls.folder / "site"
        cls.site.mkdir()
        _stage(ROOT, cls.site)
        cls.index = cls.site / "index.html"
        cls.page_source = cls.index.read_bytes()

    def setUp(self):
        self.index.write_bytes(self.page_source)
        self.issues = []
        self.api_calls = []
        self.memory = local_memory.MemoryStore(self.folder / self._testMethodName)
        fake = patch.object(provider, "_request")
        self.model = fake.start()
        self.addCleanup(fake.stop)
        self.model.return_value = {
            "summary": "核对广东基准预测。",
            "findings": [{"text": "广东用电量采用公开月表测算。", "refs": ["S1"]}],
            "next": "核查项目已含量。"
        }
        handler = preview_local.PublicSite
        if "public" not in self._testMethodName:
            service = provider._Service("deepseek-test", "high", "/chat/completions", "synthetic-test-secret")
            handler = local_memory.memory_handler(handler, self.site, self.memory, assistant=service)
        server = listening(self.site, handler)
        self.url = "http://127.0.0.1:" + str(server.__enter__()) + "/"
        self.addCleanup(server.__exit__, None, None, None)
        self.p = self.browser.new_page(viewport={"width": 1370, "height": 970}, locale="zh-CN",
                                       timezone_id="Asia/Shanghai", service_workers="block")
        self.addCleanup(self.p.close)
        self.p.set_default_timeout(14000)
        self.p.route("**/*", self.route)
        self.p.on("pageerror", lambda e: self.issues.append(str(e)))
        self.p.goto(self.url + "#overview", wait_until="domcontentloaded")
        self.d = self.p.locator(".ra-dialog")
        self.launch = self.p.locator("#aig-restore-pill")
        self.m = self.p.locator(".rm-dialog")
        self.turns = self.d.locator(".ra-round")

    def route(self, route):
        req = route.request
        if not req.url.startswith(self.url):
            self.issues.append("外部请求")
            route.abort()
            return
        if req.method == "POST":
            self.assertEqual(req.url, self.url + "__lab_assistant")
            self.api_calls.append(req.post_data_json)
        route.continue_()

    def tearDown(self):
        self.assertEqual(self.p.evaluate("localStorage.length + sessionStorage.length"), 0)
        self.assertEqual(self.issues, [])

    def open(self):
        self.launch.click()
        expect(self.d).to_be_visible(timeout=16000)
        self.assertLessEqual(self.p.evaluate("document.documentElement.scrollWidth - innerWidth"), 1)

    def click(self, action):
        self.d.locator("[data-ra=" + action + "]:visible").last.click()

    def ask(self, text):
        n = self.turns.count()
        self.d.locator("textarea").fill(text)
        self.d.locator("textarea").press("Enter")
        expect(self.turns).to_have_count(n + 1)
        return self.turns.last

    def test_public_evidence_forecast_followup_and_methods(self):
        self.open()
        self.click("case")
        card = self.turns.last
        expect(card.locator(".ra-model")).to_contain_text("10,859.12")
        expect(card.locator(".ra-source").first).to_contain_text("智算")
        expect(card.locator(".ra-source").nth(1)).to_contain_text("原文节选")
        expect(card).to_contain_text("审查上限")
        self.assertEqual(self.d.locator("[data-ra=analyze]").count(), 0)
        expect(self.ask("2027年南方五省区分省用电量预测及同比")).to_contain_text("20,044.86")
        expect(self.ask("广东呢？")).to_contain_text("10,859.12")
        expect(self.ask("如果增速上调1个百分点呢？")).to_contain_text("10,977.13")
        policy = self.ask("发改价格〔2025〕136号对新能源上网电价如何规定？")
        expect(policy).to_contain_text("通过市场交易形成")
        expect(policy.locator("a[target=_blank]").first).to_have_attribute("rel", "noopener noreferrer")
        project = self.ask("截至2026年10月10日，海南凯美特检修进展如何？")
        expect(project).to_contain_text("检修延期")
        self.assertNotIn("已恢复正常生产", project.text_content())
        self.click("method")
        expect(self.p.locator("[data-rc-input]")).to_have_value("截至2026年10月10日，海南凯美特检修进展如何？")
        self.p.locator("[data-rc-act=consult]").click()
        expect(self.d.locator("textarea")).to_have_value("截至2026年10月10日，海南凯美特检修进展如何？")
        self.assertFalse(self.api_calls)
        self.assertFalse(self.memory.path.exists())

    def test_memory_reopen_isolation_and_forget(self):
        self.open()
        self.ask("2027年广东用电量预测")
        self.click("remember")
        expect(self.m.locator("[name=text]")).to_have_value("2027年广东用电量预测")
        self.assertFalse(self.memory.path.exists())
        self.m.locator("[data-rm-submit]").click()
        expect(self.m.locator("[data-rm-row]")).to_have_count(1)
        self.m.locator("[data-rm=close]").click()
        self.p.reload()
        self.open()
        self.click("resume")
        expect(self.turns.last).to_contain_text("10,859.12", timeout=12000)
        self.assertEqual(self.d.locator("[data-ra=analyze]").count(), 0)
        self.assertEqual(self.d.locator("[data-ra=export]:visible").count(), 0)
        self.click("memory")
        self.m.locator("[data-rm=project]").click()
        self.m.locator("[name=project]").fill("碳排口径")
        self.m.locator("button[type=submit]").click()
        expect(self.turns).to_have_count(0)
        self.m.locator("[data-rm-project]").select_option("五省区用电预测")
        self.m.locator("[data-rm=delete]").click()
        self.m.locator("[data-rm=apply]").click()
        expect(self.m.locator("[data-rm-row]")).to_have_count(0)
        self.m.locator("[data-rm=close]").click()
        expect(self.turns).to_have_count(0)
        self.assertNotIn("2027年广东", self.memory.path.read_text("utf8"))
        self.model.assert_not_called()

    def test_preview_confirmation_selected_sources_and_redaction(self):
        self.open()
        self.click("memory")
        self.m.locator("[data-rm=add]").click()
        self.m.locator("[name=text]").fill("广东用电量预测的本地研究备注")
        self.m.locator("[data-rm-submit]").click()
        expect(self.m.locator("[data-rm-row]")).to_have_count(1)
        self.m.locator("[data-rm=close]").click()
        self.ask("2027年广东用电量预测，结合数据中心投产进展和节能审查政策")
        expect(self.turns.last.locator(".ra-notes")).to_have_count(1)
        self.click("analyze")
        self.assertFalse(self.api_calls)
        self.click("cancel")
        self.click("analyze")
        preview = self.d.locator("[data-ra-preview]")
        self.assertNotIn("本地研究备注", preview.inner_text())
        for checkbox in preview.locator("input").all():
            checkbox.uncheck()
        expect(self.d.locator("[data-ra=confirm]")).to_be_disabled()
        preview.locator("input[value=S1]").check()
        self.click("confirm")
        expect(self.d.locator(".ra-ai")).to_contain_text("核对广东基准预测")
        self.assertEqual(len(self.api_calls), 1)
        body = self.api_calls[0]
        self.assertEqual(set(body), {"question", "sources"})
        self.assertEqual([s["id"] for s in body["sources"]], ["S1"])
        self.assertEqual(body, self.model.call_args.args[-1])
        self.assertNotIn("本地研究备注", json.dumps(body, ensure_ascii=False))
        self.assertNotIn("synthetic-test-secret", self.p.content())
        self.click("reference")
        expect(self.d.locator(".ra-model")).to_be_focused()
        with self.p.expect_download() as record:
            self.click("export")
        text = record.value.path().read_text(encoding="utf-8-sig")
        self.assertIn("辅助分析", text)
        self.assertNotIn("本地研究备注", text)
        self.p.evaluate("window.dispatchEvent(new CustomEvent('lab:local-only'))")
        expect(self.d.locator("[data-ra=analyze]")).to_have_count(0)

    def test_public_mobile_and_planning_handoff(self):
        self.p.set_viewport_size({"width": 390, "height": 844})
        self.p.locator(".ob-item").first.click()
        self.p.locator("[data-ob-consult]").click()
        expect(self.d).to_be_visible(timeout=16000)
        self.assertIn("公开依据", self.d.locator("textarea").input_value())
        self.ask("2027年南方五省区分省用电量预测")
        self.assertLessEqual(self.d.evaluate("n=>n.scrollWidth-n.clientWidth"), 1)
        self.click("close")
        self.p.evaluate("location.hash='hotspot/planning/compute'")
        self.p.locator("[data-pd-number]").first.fill("7654321")
        self.p.locator("[data-pd-consult]").click()
        expect(self.d).to_be_visible(timeout=16000)
        self.assertNotIn("7654321", self.d.locator("textarea").input_value())
        self.assertTrue(self.d.locator("textarea").input_value())
        self.assertFalse(self.api_calls)


if __name__ == "__main__":
    unittest.main(verbosity=2)
