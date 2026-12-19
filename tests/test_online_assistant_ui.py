"""在隔离浏览器中演练免登录的 Pages 在线问答。全部请求由本地文件和测试替身响应。"""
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

ORIGIN = "https://ooexia0.github.io"
ENDPOINT = SERVICE + "/api/analyze"
CORS = {"Access-Control-Allow-Origin": ORIGIN, "Access-Control-Allow-Methods": "POST",
        "Access-Control-Allow-Headers": "content-type,x-lab-request"}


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
        self.status = 200
        self.headers = []
        self.result = {
            "analysis": {"summary": "模型返回的测试分析。", "findings": [
                {"text": "核对本轮引用的依据。", "refs": ["S1"]}], "next": "核查统计口径。"},
            "model": "deepseek-flash", "reasoning_effort": "max", "usage": {"prompt_tokens": 90, "completion_tokens": 35, "total_tokens": 125}}
        context = self.browser.new_context(locale="zh-CN", timezone_id="Asia/Shanghai",
                                           service_workers="block", accept_downloads=True)
        self.addCleanup(context.close)
        context.route("**/*", self.serve)
        self.p = context.new_page()
        context.on("page", lambda page: self.opened.append(page))
        context.add_cookies([{"url": SERVICE, "name": "private", "value": "synthetic",
                              "sameSite": "None", "secure": True}])
        self.p.set_default_timeout(15000)
        self.p.on("pageerror", lambda e: self.issues.append(str(e)))
        self.p.goto(BASE, wait_until="domcontentloaded")
        self.p.locator("#aig-restore-pill").click()
        self.dialog = self.p.locator(".ra-dialog")
        self.box = self.dialog.locator("textarea")
        self.preview = self.dialog.locator("[data-ra-preview]")
        self.ai = self.dialog.locator(".ra-ai")
        if not self._testMethodName.startswith("test_official_release_"):
            ui.expect(self.dialog.locator("[data-ra-send]")).to_have_text("DeepSeek 提问")

    def serve(self, route):
        req = route.request
        if req.url.startswith(BASE) and req.method == "GET":
            relative = unquote(urlsplit(req.url[len(BASE):]).path) or "index.html"
            path = (self.site / relative).resolve()
            if path.is_file() and path.is_relative_to(self.site):
                if relative == "index.html":
                    html = path.read_text(encoding="utf-8")
                    # 分别构造正式启用和未启用的静态包。开关缺失时不能发出任何请求。
                    html = re.sub(r'<meta\b[^>]*\bname="lab-online-service"[^>]*>', '', html)
                    if not self._testMethodName.startswith("test_official_release_"):
                        tag = '<meta name="lab-online-service" content="' + SERVICE + '">'
                        html = html.replace("<head>", "<head>" + tag, 1)
                    route.fulfill(content_type="text/html", body=html)
                    return
                route.fulfill(path=path)
                return
        if req.url == ENDPOINT and req.method == "OPTIONS":
            route.fulfill(status=204, headers=CORS)
            return
        if req.url == ENDPOINT and req.method == "POST":
            self.captured.append(json.loads(req.post_data))
            self.headers.append(req.all_headers())
            route.fulfill(status=self.status, headers=CORS, json=self.result)
            return
        self.issues.append("非预期请求 " + req.method + " " + req.url)
        route.abort()

    def tearDown(self):
        self.assertEqual(self.p.evaluate("localStorage.length + sessionStorage.length"), 0)
        self.assertEqual(self.issues, [])
        self.assertEqual(self.opened, [])
        for request in self.headers:
            self.assertEqual(request["origin"], ORIGIN)
            self.assertEqual(request["content-type"], "application/json")
            self.assertRegex(request["x-lab-request"], r"^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$")
            self.assertFalse({"cookie", "referer", "authorization"}.intersection(request))

    def act(self, name):
        self.dialog.locator("[data-ra=" + name + "]:visible").last.click()

    def review(self, question):
        self.box.fill(question)
        self.act("review")
        ui.expect(self.preview).to_be_visible()

    def test_direct_method_and_recommendations(self):
        self.p.set_viewport_size({"width": 390, "height": 812})
        question = "如何对人工智能时代下的电力需求进行预测"
        self.result["analysis"]["next"] = "下一步核实接电进度。"
        self.box.fill(question)
        self.box.press("Enter")
        ui.expect(self.ai).to_be_visible()
        ui.expect(self.ai.locator(".ra-hint")).to_have_text("下一步核实接电进度。")
        ui.expect(self.dialog.get_by_role("button", name="自选资料与记忆")).to_have_count(1)
        ui.expect(self.dialog.get_by_role("button", name="调整本轮资料")).to_be_visible()
        ui.expect(self.preview).to_have_count(0)
        ui.expect(self.dialog.locator(".ra-model")).to_have_count(0)
        self.assertEqual(len(self.captured), 1)
        self.assertEqual(self.captured[0]["question"], question)
        titles = [s["title"] for s in self.captured[0]["sources"]]
        self.assertIn("算力用电", titles[0])
        self.assertIn("中长期", titles[1])
        self.assertNotIn("五省区合计用电量", str(titles))
        nav = self.dialog.get_by_role("navigation", name="相关模块与工具")
        ui.expect(nav).to_be_visible()
        self.assertEqual([a.get_attribute("href") for a in nav.locator("a").all()],
                         ["#tools/aidc-forecast", "#tools/midlong-forecast", "#hotspot/projects"])
        ui.expect(nav.locator("small")).to_have_count(1)
        ui.expect(self.dialog.locator(".ra-sources[open]")).to_have_count(0)
        self.act("reference")
        ui.expect(self.dialog.locator(".ra-sources[open] [data-source=S1]")).to_be_focused()
        self.assertLessEqual(self.dialog.evaluate("el=>el.scrollWidth-el.clientWidth"), 1)
        self.box.fill("需要哪些数据？")
        self.dialog.locator("[data-ra-send]").click()
        ui.expect(self.ai).to_have_count(2)
        self.assertEqual(len(self.captured), 2)
        self.assertIn(question, self.captured[-1]["question"])
        self.assertIn("需要哪些数据", self.captured[-1]["question"])
        self.assertNotIn("模型返回的测试分析", str(self.captured[-1]))
        nav.last.locator("a").first.click()
        ui.expect(self.dialog).not_to_be_visible()
        self.assertTrue(self.p.url.endswith("#tools/aidc-forecast"))

    def test_direct_excludes_notes_and_local_search_history(self):
        self.act("memory")
        m = self.p.locator(".rm-dialog")
        m.locator("[data-rm=add]").click()
        note = "广东用电量预测应按课题私有假设核对"
        m.locator("[name=text]").fill(note)
        m.locator("[data-rm-submit]").click()
        m.locator("[data-rm=close]").click()
        self.box.fill("广东2027年用电量预测，内部假设乙")
        self.act("local")
        ui.expect(self.dialog.locator(".ra-model")).to_be_visible()
        self.assertFalse(self.captured)
        self.box.fill("需要核对什么用电依据？")
        self.box.press("Enter")
        ui.expect(self.dialog.locator(".ra-round")).to_have_count(2)
        ui.expect(self.dialog.locator(".ra-pending")).to_have_count(0)
        self.box.fill("广东2027年全社会用电量预测")
        self.box.press("Enter")
        ui.expect(self.dialog.locator(".ra-round").last.locator(".ra-ai")).to_be_visible()
        self.assertNotIn("内部假设乙", str(self.captured))
        self.assertNotIn(note, str(self.captured))
        self.assertIn("10,859.12", str(self.captured[-1]))
        ui.expect(self.preview).to_have_count(0)

    def test_direct_ungrounded_method_and_quota(self):
        self.p.evaluate("window.LabAssistantEvidence={search:async()=>({items:[]})}")
        self.result["analysis"]["findings"][0]["refs"] = []
        self.box.fill("电力需求访谈应该如何设计？")
        self.box.press("Enter")
        ui.expect(self.ai).to_contain_text("研究建议 · 无站内依据")
        self.assertEqual(len(self.captured), 1)
        self.assertEqual(self.captured[0]["mode"], "method")
        self.assertEqual(self.captured[0]["sources"], [])
        self.status = 429
        self.result = {"code": "quota_exhausted"}
        self.box.fill("2027年广东全社会用电量预测")
        self.box.press("Enter")
        ui.expect(self.dialog.locator("[data-ra-tip]")).to_contain_text("额度已用完")
        ui.expect(self.dialog.locator(".ra-model")).to_contain_text("10,859.12")
        self.assertEqual(len(self.captured), 2)

    def test_official_release_before_activation(self):
        self.box.fill("发改价格〔2025〕136号对新能源上网电价如何规定？")
        self.box.press("Enter")
        ui.expect(self.dialog.locator(".ra-source").first).to_contain_text("136")
        ui.expect(self.dialog.locator(".ra-published")).to_have_count(0)
        ui.expect(self.ai).to_have_count(0)
        self.assertNotIn("未找到足以回答", self.dialog.inner_text())
        ui.expect(self.dialog.locator("[data-ra=analyze]")).to_have_count(0)
        self.assertEqual(self.opened, [])
        self.assertEqual(self.captured, [])

    def test_official_release_public_analysis_and_refresh(self):
        ui.expect(self.dialog.locator(".ra-shelf [data-ra=publication]")).to_have_count(4)
        self.box.fill(QUESTION)
        self.box.press("Enter")
        published = self.dialog.locator(".ra-published")
        ui.expect(published).to_contain_text("非实时回答")
        ui.expect(published).to_contain_text("2026-12-19")
        ui.expect(published).to_contain_text("暂不交易")
        ui.expect(published).to_contain_text("按月取小")
        ui.expect(self.ai).to_have_count(0)
        published.locator("[data-ref=S4]").first.click()
        source = self.dialog.locator("[data-source=S4]")
        ui.expect(source).to_be_focused()
        ui.expect(source).to_contain_text("622")
        ui.expect(source.locator('a[href^="https://www.ndrc.gov.cn/"]')).to_have_count(1)
        self.act("refresh")
        ui.expect(self.dialog.locator(".ra-round")).to_have_count(2)
        ui.expect(self.dialog.locator(".ra-round").last.locator(".ra-published")).to_have_count(0)
        ui.expect(self.dialog.locator(".ra-round").last.locator(".ra-related")).to_contain_text("广东核电")
        self.assertEqual(self.captured, [])

    def test_official_release_mobile_library(self):
        self.p.set_viewport_size({"width": 390, "height": 810})
        for i, (name, expected) in enumerate([("south", "20,044.86"), ("compute", "7629.33"), ("maintenance", "11月14日")]):
            if i:
                self.dialog.locator(".ra-catalog > summary").click()
            self.dialog.locator("[data-report=" + name + "]:visible").first.click()
            ui.expect(self.dialog.locator(".ra-published")).to_have_count(i + 1)
            ui.expect(self.dialog.locator(".ra-published").last).to_contain_text(expected)
            self.assertLessEqual(self.dialog.evaluate("el => el.scrollWidth - el.clientWidth"), 1)
        self.assertEqual(self.captured, [])

    def test_public_reading_does_not_consume_live_quota(self):
        self.dialog.locator("[data-report=nuclear]").click()
        ui.expect(self.dialog.locator(".ra-published")).to_be_visible()
        ui.expect(self.ai).to_have_count(0)
        ui.expect(self.preview).to_have_count(0)
        self.assertEqual(self.captured, [])
        self.act("analyze")
        ui.expect(self.preview).to_contain_text("无需登录")
        self.assertEqual(self.captured, [])

    def test_policy_preview_choice_and_citations(self):
        self.review(QUESTION)
        ui.expect(self.preview).to_contain_text("1770")
        self.assertEqual(self.captured, [])
        self.act("cancel")
        self.assertEqual(self.captured, [])
        self.act("analyze")
        for source in self.preview.locator("[data-ra-check]").all():
            source.uncheck()
        ui.expect(self.preview.locator("[data-ra=confirm]")).to_be_disabled()
        self.preview.locator("input[value=S1]").check()
        self.act("confirm")
        ui.expect(self.ai).to_contain_text("模型返回的测试分析")
        ui.expect(self.ai).to_contain_text("deepseek-flash")
        ui.expect(self.ai).to_contain_text("最高思考强度")
        self.assertEqual(len(self.captured), 1)
        body = self.captured[0]
        self.assertEqual(body["question"], QUESTION)
        self.assertEqual([row["id"] for row in body["sources"]], ["S1"])
        self.assertIn("原文节选", body["sources"][0]["text"])
        self.act("reference")
        ui.expect(self.dialog.locator("[data-source=S1]")).to_be_focused()

    def test_scope_and_actual_citations_on_combined_question(self):
        self.p.set_viewport_size({"width": 390, "height": 844})
        q = "2027年广东全社会用电量预测是多少？结合核电零碳电力证书的划转规则，说明为什么不能直接用这一预测值计算广东的减排量。"
        self.review(q)
        for part in ["10,859.12", "1770号", "622号", "随核电电量划转", "按月取小", "2027年1月1日"]:
            ui.expect(self.preview).to_contain_text(part)
        scope = self.preview.locator("[data-ra-coverage]")
        ui.expect(scope).to_contain_text("已选 6 段")
        self.preview.locator("input[value=S1]").uncheck()
        ui.expect(scope).to_contain_text("已选 5 段")
        ui.expect(scope).to_contain_text("本轮未选用电模型")
        self.preview.locator("input[value=S1]").check()
        self.assertEqual(self.captured, [])
        self.result["analysis"]["findings"][0]["refs"] = ["S1", "S2"]
        self.act("confirm")
        ui.expect(self.ai).to_be_visible()
        self.dialog.locator(".ra-sources > summary").click()
        ui.expect(self.dialog.locator(".ra-sources")).to_contain_text("回答引用 2 / 6 段")
        ui.expect(self.dialog.locator(".ra-sources")).to_contain_text("回答未引用已选的政策原文 · 622号")
        self.assertEqual(self.captured[0]["question"], q)
        self.assertEqual(len(self.captured[0]["sources"]), 6)
        self.assertLessEqual(self.dialog.evaluate("el=>el.scrollWidth-el.clientWidth"), 1)
        self.review("换成广西呢？")
        ui.expect(self.preview.locator(".ra-question")).not_to_contain_text("广东")
        ui.expect(self.preview).to_contain_text("广西")
        ui.expect(self.preview).to_contain_text("1770号")
        ui.expect(self.preview).to_contain_text("622号")
        self.act("cancel")
        self.assertEqual(len(self.captured), 1)

    def test_optional_memory_and_forecast(self):
        self.act("memory")
        m = self.p.locator(".rm-dialog")
        m.locator("[data-rm=add]").click()
        note = "广东用电量预测应单列研究口径甲"
        m.locator("[name=text]").fill(note)
        m.locator("[data-rm-submit]").click()
        m.locator("[data-rm=close]").click()
        self.review("2027年广东全社会用电量预测，结合核电零碳电力证书核对")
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
        self.assertEqual(self.captured, [])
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
        self.assertEqual(self.captured, [])
        self.act("analyze")
        self.assertLessEqual(self.dialog.evaluate("n=>n.scrollWidth - n.clientWidth"), 1)
        self.status = 429
        self.result = {"code": "rate_limited", "extra": "不可显示的远端诊断"}
        self.act("confirm")
        ui.expect(self.dialog.locator("[data-ra-tip]")).to_contain_text("调用上限")
        self.assertNotIn("不可显示的远端诊断", self.dialog.inner_text())
        self.assertEqual(len(self.captured), 1)
        ui.expect(self.ai).to_have_count(0)
        self.act("analyze")
        self.p.evaluate("window.dispatchEvent(new CustomEvent('lab:local-only'))")
        ui.expect(self.preview).to_have_count(0)
        ui.expect(self.dialog.locator("[data-ra=analyze]")).to_have_count(0)
        ui.expect(self.dialog.locator("[data-ra-send]")).to_have_text("提问")

    def test_changed_gateway_or_withdrawn_question(self):
        self.review(QUESTION)
        self.p.evaluate("""() => {
            document.querySelector('meta[name="lab-online-service"]').content='https://wrong.invalid';
        }""")
        self.assertFalse(self.p.evaluate("window.LabOnlineAssistant.available()"))
        self.act("confirm")
        self.assertEqual(self.captured, [])
        self.p.evaluate("""service => {
            document.querySelector('meta[name="lab-online-service"]').content=service;
        }""", SERVICE)
        self.assertTrue(self.p.evaluate("window.LabOnlineAssistant.available()"))
        code = self.p.evaluate("""async () => {
            const ctl = new AbortController(); ctl.abort();
            try {
                await window.LabOnlineAssistant.analyze(
                    {question:'政策试问', sources:[{id:'S1',title:'公开政策',text:'条款摘录'}]},
                    {signal:ctl.signal});
            } catch (e) { return e.code; }
        }""")
        self.assertEqual(code, "aborted")
        self.assertEqual(self.captured, [])

    def test_open_research_method_with_no_local_document(self):
        self.p.evaluate("""window.LabAssistantEvidence={search: async()=>({items:[]})}""")
        self.result["analysis"]["findings"][0]["refs"] = []
        self.review("电网规划如何设计企业用电访谈提纲？")
        ui.expect(self.preview).to_contain_text("咨询研究方法")
        self.assertEqual(self.captured, [])
        self.act("confirm")
        ui.expect(self.ai).to_contain_text("研究建议 · 无站内依据")
        ui.expect(self.ai.locator("[data-ra=reference]")).to_have_count(0)
        self.assertEqual(self.captured, [{"mode":"method","question":"电网规划如何设计企业用电访谈提纲？","sources":[]}])

    def test_unexpected_reasoning_setting(self):
        self.review(QUESTION)
        self.result["reasoning_effort"] = "low"
        self.act("confirm")
        ui.expect(self.dialog.locator("[data-ra-tip]")).to_contain_text("未通过格式或引用核对")
        ui.expect(self.ai).to_have_count(0)

    def test_reject_unselected_reference(self):
        self.review(QUESTION)
        self.result["analysis"]["findings"][0]["refs"] = ["S99"]
        self.act("confirm")
        ui.expect(self.dialog.locator("[data-ra-tip]")).to_contain_text("未通过格式或引用核对")
        ui.expect(self.ai).to_have_count(0)
        ui.expect(self.dialog.locator(".ra-source").first).to_be_visible()


if __name__ == "__main__":
    unittest.main(verbosity=2)
