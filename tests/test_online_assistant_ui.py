"""在隔离浏览器中演练 Pages 与登录窗口。全部请求由本地文件和测试替身响应。"""
import json
from pathlib import Path
import re
import unittest
from urllib.parse import unquote, urlsplit

import test_dynamic_tracking_ui as ui

ROOT = Path(__file__).resolve().parents[1]
BASE = "https://ooexia0.github.io/energy-supply-demand-lab/"
QUESTION = "广东如果想要完成明年的碳减排目标，其在核电零碳电力证书方面可以做什么吗？"
BRIDGE = (ROOT / "assistant-online.js").read_text(encoding="utf-8")
SERVICE = re.search(r"const service='(https://[^'/]+)'", BRIDGE)[1]

# 测试替身只实现受保护窗口的协议，不跳转登录页，也不访问模型。
PORTAL = """<!doctype html><meta charset="utf-8">
<script>
const parentOrigin="https://ooexia0.github.io";
addEventListener("message", async e=>{
  if(e.origin!==parentOrigin||e.source!==opener)return;
  const {version,id,type,payload}=e.data;
  const reply=(msg)=>opener.postMessage({version,id,...msg},parentOrigin);
  if(type==="hello")reply({type:"ready"});
  if(type==="analyze"){
    const res=await fetch("/capture",{method:"POST",body:JSON.stringify(payload)});
    reply(await res.json());
  }
});
</script>"""


@unittest.skipUnless(ui.sync_playwright, "Requires Playwright")
class OnlineAssistantUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        # 使用与动态跟踪验收相同的已打包网站、浏览器及清理流程。
        ui.TrackingUI.setUpClass.__func__(cls)

    def setUp(self):
        self.captured = []
        self.opened = []
        self.issues = []
        self.result = {"type": "result", "output": {
            "analysis": {"summary": "模型返回的测试分析。", "findings": [
                {"text": "核对本轮引用的依据。", "refs": ["S1"]}], "next": "核查统计口径。"},
            "model": "deepseek-flash"}}
        context = self.browser.new_context(locale="zh-CN", timezone_id="Asia/Shanghai",
                                           service_workers="block", accept_downloads=True)
        self.addCleanup(context.close)
        context.route("**/*", self.serve)
        self.p = context.new_page()
        self.p.set_default_timeout(15000)
        self.p.on("pageerror", lambda e: self.issues.append(str(e)))
        self.p.goto(BASE, wait_until="domcontentloaded")
        self.p.locator("#aig-restore-pill").click()
        self.dialog = self.p.locator(".ra-dialog")
        self.box = self.dialog.locator("textarea")
        self.preview = self.dialog.locator("[data-ra-preview]")
        self.ai = self.dialog.locator(".ra-ai")
        if self._testMethodName != "test_official_release_before_activation":
            ui.expect(self.dialog.locator("[data-ra-send]")).to_have_text("DeepSeek 提问")

    def serve(self, route):
        req = route.request
        if req.url.startswith(BASE) and req.method == "GET":
            relative = unquote(urlsplit(req.url[len(BASE):]).path) or "index.html"
            path = (self.site / relative).resolve()
            if path.is_file() and path.is_relative_to(self.site):
                if relative == "index.html" and self._testMethodName != "test_official_release_before_activation":
                    html = path.read_text(encoding="utf-8")
                    tag = '<meta name="lab-online-service" content="' + SERVICE + '">'
                    route.fulfill(content_type="text/html", body=html.replace("<head>", "<head>" + tag, 1))
                    return
                route.fulfill(path=path)
                return
        if req.url == SERVICE + "/" and req.method == "GET":
            self.opened.append(req.url)
            route.fulfill(content_type="text/html", body=PORTAL)
            return
        if req.url == SERVICE + "/capture" and req.method == "POST":
            self.captured.append(json.loads(req.post_data))
            route.fulfill(json=self.result)
            return
        self.issues.append("非预期请求 " + req.method + " " + req.url)
        route.abort()

    def tearDown(self):
        self.assertEqual(self.p.evaluate("localStorage.length + sessionStorage.length"), 0)
        self.assertEqual(self.issues, [])

    def act(self, name):
        self.dialog.locator("[data-ra=" + name + "]:visible").last.click()

    def ask(self, question):
        self.box.fill(question)
        self.box.press("Enter")
        ui.expect(self.preview).to_be_visible()

    def test_official_release_before_activation(self):
        ui.expect(self.dialog.locator("[data-ra-info]")).to_contain_text("未调用 DeepSeek")
        self.box.fill(QUESTION)
        self.box.press("Enter")
        ui.expect(self.dialog.locator(".ra-source").first).to_contain_text("1770")
        ui.expect(self.dialog.locator(".ra-source")).to_have_count(6)
        self.assertIn("622", self.dialog.text_content())
        self.assertNotIn("未找到足以回答", self.dialog.inner_text())
        ui.expect(self.dialog.locator("[data-ra=analyze]")).to_have_count(0)
        self.assertEqual(self.opened, [])
        self.assertEqual(self.captured, [])

    def test_policy_preview_choice_and_citations(self):
        self.ask(QUESTION)
        ui.expect(self.preview).to_contain_text("1770")
        self.assertEqual(self.opened, [])
        self.act("cancel")
        self.assertEqual(self.opened, [])
        self.act("analyze")
        for source in self.preview.locator("[data-ra-check]").all():
            source.uncheck()
        ui.expect(self.preview.locator("[data-ra=confirm]")).to_be_disabled()
        self.preview.locator("input[value=S1]").check()
        self.act("confirm")
        ui.expect(self.ai).to_contain_text("模型返回的测试分析")
        ui.expect(self.ai).to_contain_text("deepseek-flash")
        self.assertEqual(len(self.opened), 1)
        self.assertEqual(len(self.captured), 1)
        body = self.captured[0]
        self.assertEqual(body["question"], QUESTION)
        self.assertEqual([row["id"] for row in body["sources"]], ["S1"])
        self.assertIn("原文节选", body["sources"][0]["text"])
        self.act("reference")
        ui.expect(self.dialog.locator("[data-source=S1]")).to_be_focused()

    def test_optional_memory_and_forecast(self):
        self.act("memory")
        m = self.p.locator(".rm-dialog")
        m.locator("[data-rm=add]").click()
        note = "广东用电量预测应单列研究口径甲"
        m.locator("[name=text]").fill(note)
        m.locator("[data-rm-submit]").click()
        m.locator("[data-rm=close]").click()
        self.ask("2027年广东全社会用电量预测，结合核电零碳电力证书核对")
        ui.expect(self.preview).to_contain_text("1770")
        self.assertNotIn(note, self.preview.inner_text())
        self.act("choose-memory")
        select = self.preview.locator("[data-ra-memory]")
        ui.expect(select).not_to_be_checked()
        select.check()
        ui.expect(self.preview.locator(".ra-question")).to_contain_text(note)
        select.uncheck()
        self.assertNotIn(note, self.preview.locator(".ra-question").inner_text())
        select.check()
        ui.expect(self.preview).to_contain_text("10,859.12")
        self.assertEqual(self.opened, [])
        self.act("confirm")
        ui.expect(self.ai).to_contain_text("含所选记忆")
        self.assertIn(note, self.captured[0]["question"])
        self.assertEqual(set(self.captured[0]), {"question", "sources"})
        self.assertNotIn(note, json.dumps(self.captured[0]["sources"], ensure_ascii=False))
        with self.p.expect_download() as record:
            self.act("export")
        exported = record.value.path().read_text(encoding="utf-8-sig")
        self.assertNotIn("模型返回的测试分析", exported)
        self.assertNotIn(note, exported)
        self.act("memory")
        m.locator("[data-rm=delete]").click()
        m.locator("[data-rm=apply]").click()
        m.locator("[data-rm=close]").click()
        ui.expect(self.ai).to_have_count(0)

    def test_guest_mobile_and_local_only(self):
        self.p.set_viewport_size({"width": 375, "height": 790})
        self.box.fill(QUESTION)
        self.act("local")
        ui.expect(self.dialog.locator(".ra-source").first).to_contain_text("1770")
        self.assertEqual(self.opened, [])
        self.act("analyze")
        self.assertLessEqual(self.dialog.evaluate("n=>n.scrollWidth - n.clientWidth"), 1)
        self.result = {"type": "error", "code": "sign_in"}
        self.act("confirm")
        ui.expect(self.dialog.locator("[data-ra-tip]")).to_contain_text("登录")
        ui.expect(self.ai).to_have_count(0)
        self.act("analyze")
        self.p.evaluate("window.dispatchEvent(new CustomEvent('lab:local-only'))")
        ui.expect(self.preview).to_have_count(0)
        ui.expect(self.dialog.locator("[data-ra=analyze]")).to_have_count(0)
        ui.expect(self.dialog.locator("[data-ra-send]")).to_have_text("提问")
        self.assertEqual(len(self.opened), 1)

    def test_reject_unselected_reference(self):
        self.ask(QUESTION)
        self.result["output"]["analysis"]["findings"][0]["refs"] = ["S99"]
        self.act("confirm")
        ui.expect(self.dialog.locator("[data-ra-tip]")).to_contain_text("未通过格式或引用核对")
        ui.expect(self.ai).to_have_count(0)
        ui.expect(self.dialog.locator(".ra-source").first).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
