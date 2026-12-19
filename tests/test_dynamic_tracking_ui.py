"""Offline browser checks for 动态跟踪. Run python -B tests/test_dynamic_tracking_ui.py.

Set TRACKING_SITE_DIR to check an existing staged site instead of building in a
temporary directory. Playwright with Chromium or a local Chrome is optional.
"""
import csv
from datetime import date, timedelta
import io
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest
from urllib.parse import unquote, urlsplit

try:
    from playwright.sync_api import Error, expect, sync_playwright
except ImportError:
    sync_playwright = None


ROOT = Path(__file__).resolve().parents[1]
# No server is started. Resolve every request from the staged bundle and test
# relative paths under a subdirectory, as on the public site.
BASE = "http://127.0.0.1/energy-supply-demand-lab/"
PROJECT = '[data-tp-project="hn-kaimeite"]'
AREA = '[data-tp-region="hn"]'
FORECAST = '[data-sc-field="includeProjects"]'


@unittest.skipUnless(sync_playwright, "Requires the optional playwright package")
class TrackingUI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        runner = sync_playwright().start()
        cls.addClassCleanup(runner.stop)
        chromium = runner.chromium
        if Path(chromium.executable_path).is_file():
            cls.browser = chromium.launch(headless=True, executable_path=chromium.executable_path)
        else:
            try:
                cls.browser = chromium.launch(headless=True, channel="chrome")
            except Error as exc:
                if "not found" in str(exc) or "doesn't exist" in str(exc):
                    raise unittest.SkipTest("Install Chromium or Chrome for offline UI tests") from exc
                raise
        cls.addClassCleanup(cls.browser.close)
        if "TRACKING_SITE_DIR" in os.environ:
            cls.site = Path(os.environ["TRACKING_SITE_DIR"]).resolve()
        else:
            sys.path.insert(0, str(ROOT / "scripts"))
            try:
                from package_site import _stage
            finally:
                sys.path.pop(0)
            staging = tempfile.TemporaryDirectory(prefix="tracking-ui-")
            cls.addClassCleanup(staging.cleanup)
            cls.site = Path(staging.name).resolve()
            _stage(ROOT, cls.site)

    def test_packaged_public_files(self):
        folder = self.site / "data" / "tracking"
        self.assertEqual({f.name for f in folder.iterdir()}, {"projects.json", "candidates.json", "planning.json"})
        registry = json.loads((folder / "projects.json").read_text(encoding="utf-8"))
        self.assertEqual({p["region"] for p in registry["projects"]}, {"gd", "gx", "yn", "gz", "hn"})
        review = json.loads((folder / "candidates.json").read_text(encoding="utf-8"))
        self.assertIsInstance(review["candidates"], list)
        self.assertNotIn("archive", review)
        self.assertNotIn("decisions", review)

    def setUp(self):
        context = self.browser.new_context(
            viewport={"width": 1380, "height": 900}, locale="zh-CN",
            timezone_id="Asia/Shanghai", service_workers="block", accept_downloads=True,
        )
        self.addCleanup(context.close)
        self.issues = []
        self.responses = {}
        context.route("**/*", self.serve)
        self.page = context.new_page()
        self.page.set_default_timeout(10_000)
        self.page.on("pageerror", lambda error: self.issues.append(str(error)))
        self.page.add_init_script("""
          window.__trackingStorageWrites = [];
          for (const [obj, method] of [[Storage.prototype, 'setItem'], [indexedDB, 'open']]) {
            const fn = obj[method];
            obj[method] = function (...args) {
              window.__trackingStorageWrites.push(method + ' ' + args[0]);
              return fn.apply(this, args);
            };
          }
        """)

    def serve(self, route):
        req = route.request
        if req.method != "GET" or not req.url.startswith(BASE):
            self.issues.append(f"unexpected request: {req.method} {req.url}")
            route.abort()
            return
        name = unquote(urlsplit(req.url[len(BASE):]).path) or "index.html"
        if name in self.responses:
            route.fulfill(**self.responses[name])
            return
        path = (self.site / name).resolve()
        if not path.is_relative_to(self.site) or not path.is_file():
            self.issues.append("missing local file: " + name)
            route.fulfill(status=404, body="")
            return
        route.fulfill(path=path)

    def tearDown(self):
        if self.page.url.startswith(BASE):
            self.assertEqual(self.page.evaluate(
                "() => [localStorage.length, sessionStorage.length, ...window.__trackingStorageWrites]"
            ), [0, 0])
        self.assertEqual(self.issues, [])

    def goto(self, address, selector):
        page = self.page
        if page.url == "about:blank":
            page.goto(BASE + address)
        else:
            page.evaluate("(dest) => {location.hash = dest}", address)
        self.ready(address, selector)

    def ready(self, address, selector):
        page = self.page
        expect(page.locator("#main-content " + selector).first).to_be_visible(timeout=15_000)
        self.assertEqual(urlsplit(page.url).fragment, address[1:])
        if address.startswith("#hotspot"):
            expect(page.locator('[data-nav="hotspot"][aria-current="page"]')).to_have_text("动态跟踪")
            expect(page.locator('#subbar [aria-current="page"]')).to_have_count(1)
        self.assertEqual(page.locator("[data-module-retry]").count(), 0)
        self.assertLessEqual(page.evaluate(
            "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
        ), 1, address)

    def test_confirm_legacy_study_and_reopen_download(self):
        self.goto("#load/scenarios", "[data-study-action=save]")
        page = self.page
        original = ROOT / "docs" / "branch1-round100-standard.json"
        restore = page.locator("[data-study-file=restore]")
        review = page.locator("[data-study-result]")
        apply = review.locator("[data-study-action=apply]")
        before = page.locator("[data-study-name]").inner_text()
        restore.set_input_files(original)
        expect(review).to_contain_text("原版和新版资料分别复算")
        expect(review).to_contain_text("第 100 轮工作台")
        expect(apply).to_have_text("确认迁移旧版方案")
        review.locator("[data-study-action=cancel]").click()
        expect(page.locator("[data-study-name]")).to_have_text(before)
        restore.set_input_files(original)
        apply.click()
        expect(review).to_contain_text("已迁移，请另存新版研究包")
        with page.expect_download() as download:
            page.locator("[data-study-action=save]").click()
        with tempfile.TemporaryDirectory() as folder:
            local = Path(folder) / "verified.json"
            download.value.save_as(local)
            saved = json.loads(local.read_text(encoding="utf-8-sig"))
            archive = json.loads(original.read_text(encoding="utf-8-sig"))
            self.assertEqual(saved["body"]["session"], archive["body"]["session"])
            self.assertNotEqual(saved["sha256"], archive["sha256"])
            page.locator("[data-study-file=check]").set_input_files(local)
            expect(review).to_contain_text("全部一致")
            page.reload()
            restore.set_input_files(local)
            expect(apply).to_have_text("确认恢复")
            apply.click()
            expect(review).to_contain_text("恢复后核对")
            expect(review).to_contain_text("全部一致")

    def test_overview_brief_cycle_and_sources(self):
        page = self.page
        self.goto("#overview", "[data-ot=detail]")
        hero = page.locator("#home-editorial-hero")
        bar = page.locator("[data-home-alerts]")
        brief = page.locator(".ob-section")
        self.assertLess(bar.bounding_box()["y"], hero.bounding_box()["y"])
        self.assertLess(hero.bounding_box()["y"], brief.bounding_box()["y"])
        expect(brief.locator(".ob-item")).to_have_count(3)
        self.assertIn(brief.locator(".ob-origin").inner_text(), ("规则筛选", "DeepSeek 提炼"))
        before = bar.locator("[data-ot=detail]").inner_text()
        bar.locator("[data-ot=next]").click()
        self.assertNotEqual(before, bar.locator("[data-ot=detail]").inner_text())
        bar.locator("[data-ot=detail]").click()
        dialog = page.locator(".ob-dialog")
        expect(dialog).to_be_visible()
        expect(dialog.locator(".ob-detail")).to_contain_text("原始依据")
        expect(dialog.locator(".ob-source a")).to_have_attribute("rel","noreferrer noopener")
        page.keyboard.press("Escape")
        bar.locator("[data-ot=all]").click()
        dialog.locator("[data-ob-query]").fill("绝对无此数据.12345")
        expect(dialog.locator("[data-ob-count]")).to_have_text("匹配 0 条")
        dialog.locator("[data-ob-query]").fill("")
        dialog.locator("[data-ob-scope]").select_option("政策")
        expect(dialog.locator(".ob-detail .ob-meta b")).to_have_text("政策")
        dialog.locator("[data-ob-close]").click()
        brief.locator("[data-ob-open=review]").click()
        expect(dialog.locator(".ob-detail .ob-meta b")).to_have_text("建议复核")
        project = dialog.locator(".ob-links a").first.get_attribute("href").split("/")[-1]
        dialog.locator(".ob-links a").nth(1).click()
        expect(page.locator("[data-pd-project]")).to_have_value(project)
        expect(page.locator('#subbar [aria-current="page"]')).to_have_text("AI＋规划")
        self.goto("#overview", "[data-ot=detail]")
        expect(page.locator(".ovt")).to_have_count(1)

    def test_overview_mobile_and_planning_tasks(self):
        page = self.page
        page.set_viewport_size({"width": 390,"height": 844})
        self.goto("#overview", ".ob-section")
        page.locator(".ob-item").last.click()
        expect(page.locator("dialog.ob-dialog")).to_be_visible()
        self.assertLessEqual(page.locator(".ob-dialog").evaluate("d=>d.scrollWidth-d.clientWidth"),1)
        page.locator("[data-ob-close]").click()
        page.locator('.ob-tools a[href="#hotspot/planning"]').click()
        self.ready("#hotspot/planning",".pd-desk")
        for task in ("compute", "demand", "economy", "industry"):
            self.goto("#hotspot/planning/"+task,".pd-desk")
            expect(page.locator("[data-pd-year]").first).to_be_visible()
            expect(page.locator("[data-pd-output]").first).to_be_visible()
        page.locator("[data-pd-ask]").first.click()
        self.ready("#methods/chat", "[data-rc-input]")
        self.assertTrue(page.locator("[data-rc-input]").input_value())

    def test_overview_refresh_after_idle_does_not_interrupt_reading(self):
        path = "assets/public-data/overview-brief.json"
        body = json.loads((self.site / path).read_text(encoding="utf-8"))
        page = self.page
        page.clock.install()
        self.goto("#overview", ".ob-section")
        body.update(inputHash="simulated-second-batch",method="rules",summary={})
        self.responses[path]={"json":body}
        page.locator("[data-ot=all]").click()
        page.clock.fast_forward(901000)
        expect(page.locator(".ob-dialog")).to_be_visible()
        expect(page.locator(".ob-updated")).to_have_count(0)
        page.locator("[data-ob-close]").click()
        page.locator("a[data-nav=overview]").focus()
        page.clock.fast_forward(901000)
        expect(page.locator(".ob-updated")).to_be_visible()
        expect(page.locator(".ovt")).to_have_count(1)

    def test_overview_ai_provenance_and_offline_fallback(self):
        path = "assets/public-data/overview-brief.json"
        data = json.loads((self.site/path).read_text(encoding="utf-8"))
        signal = data["items"][0]
        # Use an isolated fixture; the served public file is never changed by this test.
        data.update(method="deepseek",summary={"headline":"复核重点项目和市场变化",
            "highlights":[dict(id=signal["id"],title="核查项目进度",fact=signal["fact"],
                               level="重点",attention="核对公开资料与原计划",url="https://example.org/invalid")]})
        self.responses[path]={"json":data}
        self.goto("#overview",".ob-section")
        page=self.page
        expect(page.locator(".ob-origin")).to_have_text("DeepSeek 提炼")
        expect(page.locator(".ob-lead")).to_have_text("复核重点项目和市场变化")
        page.locator(".ob-item").first.click()
        self.assertEqual(page.locator(".ob-source a").get_attribute("href"),signal["url"])
        page.keyboard.press("Escape")
        self.goto("#hotspot","[data-dt-events]")
        self.responses[path]={"status":503,"body":""}
        self.goto("#overview", "[data-home-alerts] a")
        expect(page.locator("#home-editorial-hero")).to_be_visible()
        expect(page.locator("[data-home-brief] a").first).to_have_attribute("href","#hotspot")

    def test_memory_chat_scope_recall_redaction_and_pause(self):
        p = self.page
        self.goto("#methods/chat", "[data-rc-input]")
        p.locator('[data-rc-act="memory"]').click()
        m = p.locator(".rm-dialog")
        m.locator("[data-rm=add]").click()
        note = "五省区月度用电预测合并核对春节错期，再逐月解释。"
        m.locator("[name=text]").fill(note)
        m.locator("[name=source]").fill("内部测试来源")
        m.locator("[data-rm-submit]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(1)
        m.locator("[data-rm=close]").click()
        q = "南方五省区月度用电预测"
        p.locator("[data-rc-input]").fill(q)
        p.locator("[data-rc-input]").press("Enter")
        expect(p.locator("[data-rc-recalled]")).to_contain_text(note)
        expect(p.locator("[data-rc-local-pick]")).to_be_visible()
        with p.expect_download() as downloaded:
            p.locator("[data-rc-act=save]").click()
        text = downloaded.value.path().read_text(encoding="utf-8-sig")
        self.assertIn(q, text)
        self.assertNotIn(note, text)
        self.assertNotIn("内部测试来源", text)
        p.locator("[data-rc-act=remember]").click()
        expect(m.locator("[name=text]")).to_have_value(q)
        m.locator("[data-rm=cancel]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(1)
        m.locator("[data-rm=pause]").click()
        expect(p.locator("[data-rc-recalled]")).to_have_count(0)
        m.locator("[data-rm=pause]").click()
        expect(p.locator("[data-rc-recalled]")).to_have_count(1)
        m.locator("[data-rm=project]").click()
        m.locator("[name=project]").fill("算力用电")
        m.locator("button[type=submit]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(0)
        expect(p.locator(".rc-round")).to_have_count(0)
        m.locator("[data-rm-project]").select_option("五省区用电预测")
        expect(p.locator("[data-rc-recalled]")).to_contain_text(note)
        m.locator("[data-rm=delete]").click()
        m.locator("[data-rm=apply]").click()
        expect(p.locator("[data-rc-recalled]")).to_have_count(0)
        expect(m.locator("[data-rm-row]")).to_have_count(0)
        self.assertNotIn(note, p.locator("body").inner_text())

    def test_memory_portable_snapshot_and_review(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        self.goto("#overview", "[data-ob-memory]")
        p.locator("[data-ob-memory]").click()
        m = p.locator(".rm-dialog")
        m.locator("[data-rm=add]").click()
        m.locator("[name=text]").fill("研究资料")
        m.locator("[name=reviewOn]").fill("2020-01-01")
        m.locator("[data-rm-submit]").click()
        m.locator("[data-rm=edit]").click()
        m.locator("[name=text]").fill("海南项目投产节点待核对")
        m.locator("[data-rm-submit]").click()
        expect(m.locator("details")).to_contain_text("研究资料")
        m.locator("[data-rm=review]").click()
        expect(m.locator(".rm-check")).to_contain_text("到期")
        self.assertLessEqual(m.evaluate("d=>d.scrollWidth-d.clientWidth"), 1)
        self.assertEqual(p.evaluate("LabMemoryUI.context('海南')"), [])
        m.locator("[data-rm=files]").click()
        with p.expect_download() as info:
            m.locator("[data-rm=export]").click()
        raw = info.value.path().read_bytes()
        expect(m.locator("[data-rm=export]")).to_be_visible()
        p.reload()
        p.locator("[data-ob-memory]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(0)
        m.locator("[data-rm=files]").click()
        f = m.locator("[data-rm-file]")
        f.set_input_files({"name": "bad.json", "mimeType": "application/json", "buffer": b'{"items":[]}'})
        expect(m.locator("[data-rm-message]")).to_be_visible()
        f.set_input_files({"name": "memory.json", "mimeType": "application/json", "buffer": raw})
        expect(m.locator(".rm-import")).to_contain_text("海南")
        self.assertEqual(p.evaluate("LabMemoryUI.status().count"), 0)
        m.locator("[data-rm=apply]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(1)
        m.locator("[data-rm=files]").click()
        m.locator("[data-rm=clear]").click()
        m.locator("[data-rm=apply]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(0)

    def test_memory_candidates_exclude_private_inputs(self):
        p = self.page
        self.goto("#overview", ".ob-section")
        p.locator(".ob-item").first.click()
        source = p.locator(".ob-source a").get_attribute("href")
        p.locator("[data-ob-remember]").click()
        m = p.locator(".rm-dialog")
        expect(m.locator("[name=url]")).to_have_value(source)
        m.locator("[data-rm-submit]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(1)
        m.locator("[data-rm=close]").click()
        p.locator("[data-ob-close]").click()
        self.goto("#hotspot/planning/compute", "[data-pd-remember]")
        p.locator("[data-pd-number]").first.fill("74693")
        p.locator("[data-pd-remember]").click()
        self.assertNotIn("74693", m.locator("[name=text]").input_value())
        expect(m.locator("[name=kind]")).to_have_value("待办")
        m.locator("[data-rm=close]").click()
        self.goto("#hotspot/assessment", "[data-pr-cover]")
        p.locator("[data-pr-reason]").fill("私有说明不得写入")
        p.locator("[data-pr-remember]").click()
        self.assertNotIn("私有说明", m.locator("[name=text]").input_value())
        m.locator("[data-rm=cancel]").click()
        expect(m.locator("[data-rm-row]")).to_have_count(1)

    def test_navigation_and_original_tools(self):
        page = self.page
        self.goto("#load/projects", FORECAST)
        before = page.locator("[data-sc-scope] table").first.inner_text()
        self.assertFalse(page.locator(FORECAST).is_checked())
        page.locator('[data-nav="hotspot"]').click()
        self.ready("#hotspot", '.dt-page h1:has-text("本期变化")')
        links = page.locator('#subbar a[href^="#hotspot"]').evaluate_all(
            "(links) => links.map(link => link.hash)"
        )
        self.assertEqual(links, ["#hotspot", "#hotspot/projects", "#hotspot/planning", "#hotspot/supply",
                                 "#hotspot/market", "#hotspot/topics", "#hotspot/calendar"])
        for key, title in (("supply", "电源与电网"), ("market", "政策与市场")):
            page.locator(f'#subbar a[href="#hotspot/{key}"]').click()
            self.ready("#hotspot/" + key, '.dt-page h1:has-text("' + title + '")')
            page.locator("[data-dt-q]").fill("无匹配资料-abc-13756")
            expect(page.locator("[data-dt-rows] .hs-day")).to_have_count(0)
            page.locator("[data-dt-q]").clear()
            expect(page.locator("[data-dt-rows] .hs-day").first).to_be_visible()
        self.goto("#hotspot/review", '.dt-page h1:has-text("待核线索")')
        self.goto("#hotspot/daily", "[data-dg-results] .gov-digest-match")
        page.locator("[data-dg-year]").select_option(label="2026")
        page.locator("[data-dg-q]").fill("无匹配资料-abc-13756")
        expect(page.locator("[data-dg-results] .gov-digest-match")).to_have_count(0)
        page.locator("[data-dg-q]").clear()
        expect(page.locator("[data-dg-results] .gov-digest-match")).to_be_visible()
        self.goto("#hotspot/calendar", '[data-cal-scope="domestic"]')
        expect(page.locator("[data-dt-plans]")).to_contain_text("项目复核日历")
        domestic = page.locator('[data-cal-scope="domestic"]')
        domestic.click()
        expect(domestic).to_have_attribute("aria-pressed", "true")
        self.goto("#hotspot/topics", ".hs-topics")
        for topic, anchor in (("aidc-power-2026", "[data-park-export]"),
                              ("hormuz-2026", "[data-fs-results]")):
            page.locator(f'.hs-topics a[href="#hotspot/{topic}"]').first.click()
            expect(page.locator(anchor).first).to_be_attached()
            self.ready("#hotspot/" + topic, ".hs-mast-topic")
            self.goto("#hotspot/topics", ".hs-topics")
        page.locator('#subbar a[href="#hotspot/projects"]').click()
        self.ready("#hotspot/projects", AREA)
        page.locator(AREA).click()
        page.locator(PROJECT).click()
        expect(page.locator(".tp-detail")).to_contain_text("凯美特")
        self.goto("#load/projects", FORECAST)
        self.assertFalse(page.locator(FORECAST).is_checked())
        self.assertEqual(page.locator("[data-sc-scope] table").first.inner_text(), before)

    def test_period_and_review_export(self):
        # A fixed lead keeps the workflow test independent of whether the
        # current queue has any unreviewed material. No source files change.
        path = "data/tracking/candidates.json"
        sample = json.loads((self.site / path).read_text(encoding="utf-8"))
        sample["candidates"] = [dict(
            id="review-example", region="gx", projectId=None, type="投产",
            title="测试生产线投产", url="https://example.org/item", source="测试资料",
            published=sample["asOf"], firstSeen=sample["asOf"], summary="待核实",
        )]
        self.responses[path] = {"json": sample}
        page = self.page
        self.goto("#hotspot", "[data-dt-start]")
        start = page.locator("[data-dt-start]")
        end = date.fromisoformat(start.get_attribute("max")) + timedelta(days=1)
        for days in (7, 90):
            page.locator(f'[data-dt-days="{days}"]').click()
            expect(start).to_have_value((end - timedelta(days=days)).isoformat())
        page.locator('.dt-figures a[href="#hotspot/review"]').click()
        self.ready("#hotspot/review", "[data-decision]")
        export = page.locator("[data-dt-export]")
        # 审核发生在资料截止日之后。北京时间已到次日，UTC 仍是前一天。
        page.clock.set_fixed_time(end.isoformat() + "T16:30:00Z")
        page.locator("[data-decision]").select_option("duplicate")
        expect(export).to_be_disabled()
        reason = "与上一条公告重复（界面测试）"
        page.locator('[data-lead] input[type="text"]').fill(reason)
        page.locator("[data-dt-region]").select_option(label="云南")
        expect(page.locator("[data-lead]")).to_have_count(0)
        page.locator("[data-dt-region]").select_option(label="广西")
        expect(page.locator("[data-decision]")).to_have_value("duplicate")
        with page.expect_download() as download:
            export.click()
        decisions = json.loads(download.value.path().read_text(encoding="utf-8"))
        self.assertEqual(decisions["decisions"], [
            dict(id="review-example", decision="duplicate", reason=reason, date=(end + timedelta(days=1)).isoformat())
        ])
        self.goto("#hotspot", "[data-dt-start]")
        self.goto("#hotspot/review", "[data-decision]")
        expect(export).to_be_disabled()
        expect(page.locator("[data-decision]")).to_have_value("")

    def test_data_failure_and_retry(self):
        key = "data/tracking/projects.json"
        self.responses[key] = {"status": 503, "body": ""}
        page = self.page
        self.goto("#hotspot/projects", "[data-dt-retry]")
        del self.responses[key]
        page.locator("[data-dt-retry]").click()
        expect(page.locator(AREA)).to_be_visible()
        self.responses["data/tracking/candidates.json"] = {"status": 503, "body": ""}
        self.goto("#hotspot", "[data-dt-start]")
        expect(page.locator('[role="alert"]').first).to_contain_text("待核线索")
        expect(page.locator('.dt-figures a[href="#hotspot/review"] strong')).to_have_text("—")

    def test_trial_review_is_local_and_respects_cutoff(self):
        page = self.page
        self.goto("#hotspot/projects/gd-turing", "[data-tp-study]")
        page.locator("[data-tp-study]").click()
        review = page.locator("dialog.tw-panel")
        expect(review).to_contain_text("供区待核")
        for year in ("2027", "2030", "2035"):
            expect(review.locator("dt", has_text=year)).to_be_visible()
        result = review.locator("[data-tw-result]")
        expect(result).to_contain_text("-1,336.35")
        expect(result).to_contain_text("-597.46")
        expect(result).to_contain_text("网供同时负荷待核")
        expect(result.locator("tbody tr")).to_have_count(12)
        review.locator("[data-tw-brief]").click()
        materials = review.locator("textarea").input_value()
        self.assertIn("fgw.gz.gov.cn", materials)
        self.assertIn("-1,336.35", materials)
        review.locator('[name="oldStart"]').fill("")
        expect(result).to_contain_text("+2,462.98")
        expect(review.locator("textarea")).to_be_hidden()
        review.locator('[name="annual"]').fill("")
        expect(result).to_contain_text("电量待核")
        review.locator("[data-tw-close]").click()
        page.locator("[data-tp-study]").click()
        expect(result).to_contain_text("-1,336.35")
        page.keyboard.press("Escape")
        page.locator("[data-tp-cutoff]").fill("2026-11-01")
        expect(page.locator("[data-tp-study]")).to_have_count(0)

    def test_cross_month_outage_on_mobile(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 843})
        self.goto("#hotspot/projects/hn-kaimeite", "[data-tp-study]")
        page.locator("[data-tp-study]").click()
        review = page.locator("dialog.tw-panel")
        expect(review.locator('[name="mode"]')).to_have_value("outage")
        expect(review.locator("[data-tw-result]")).to_contain_text("电量待核")
        for key, value in dict(year="2027", oldStart="2027-04-29", oldEnd="2027-05-01",
                               newStart="2027-04-29", newEnd="2027-05-04", runningMW="15", residualMW="5").items():
            review.locator(f'[name="{key}"]').fill(value)
        expect(review.locator(".tw-totals")).to_contain_text("-72.00")
        self.assertTrue(review.evaluate("el => el.scrollWidth <= el.clientWidth + 1"))
        review.locator('[name="mode"]').select_option("exit")
        expect(review.locator('[name="newEnd"]')).to_have_count(0)
        expect(review.locator("[data-tw-result]")).to_contain_text("电量待核")
        review.locator("[data-tw-close]").click()

    def test_adopt_separate_scenario_and_follow_revisions(self):
        page = self.page
        self.goto("#hotspot/projects/gd-turing", "[data-tp-study]")
        page.locator("[data-tp-study]").click()
        page.locator("[data-tw-next]").click()
        self.ready("#hotspot/assessment", "[data-pr-cover]")
        expect(page.locator(".pr-sensitivity")).to_contain_text("2,462.98")
        expect(page.locator(".pr-sensitivity")).to_contain_text("-1,336.35")
        expect(page.locator("[data-pr-apply]")).to_be_disabled()
        page.locator("[data-pr-cover]").select_option("prior")
        expect(page.locator(".pr-metrics")).to_contain_text("-597.46")
        expect(page.locator(".pr-years")).to_contain_text("2035")
        page.locator("[data-pr-plan]").select_option("prior")
        page.locator("[data-pr-reason]").fill("研究情景，按上版核对供区时序")
        expect(page.locator("[data-pr-apply]")).to_be_disabled()
        page.locator("[data-pr-confirm]").check()
        page.locator("[data-pr-apply]").click()
        expect(page.locator(".pr-success")).to_be_visible()
        expect(page.locator("[data-pr-book] option")).to_have_count(2)
        with page.expect_download() as downloaded:
            page.locator("[data-pr-download]").click()
        csvtext = downloaded.value.path().read_text(encoding="utf-8-sig")
        self.assertIn("2027-05", csvtext)
        self.assertIn("fgw.gz.gov.cn", csvtext)
        self.assertIn("按上版核对供区时序", csvtext)
        self.goto("#load/monthly", "[data-project-trace]")
        expect(page.locator("[data-project-trace]")).to_contain_text("-1,336.35")
        self.goto("#load/scenarios", "[data-project-trace]")
        expect(page.locator("[data-project-trace]")).to_contain_text("图灵新智运")
        self.goto("#load/tracking", "[data-project-trace]")
        self.goto("#hotspot/assessment", "[data-pr-remove]")
        page.locator("[data-pr-book]").select_option("1")
        expect(page.locator("[data-pr-book]")).to_have_value("1")
        self.goto("#load/monthly", "[data-rfield=region]")
        expect(page.locator("[data-project-trace]")).to_have_count(0)
        page.locator("[data-sc-field=active]").first.select_option("2")
        expect(page.locator("[data-project-trace]")).to_contain_text("图灵新智运")

    def test_workbench_public_question_and_mobile(self):
        page = self.page
        page.set_viewport_size({"width": 390, "height": 844})
        self.goto("#hotspot/assessment", "[data-pr-cover]")
        page.locator("[data-pr-cover]").select_option("manual")
        expect(page.locator("[data-pr-apply]")).to_be_disabled()
        for field in page.locator("[data-pr-manual] input").all():
            field.fill("0")
        expect(page.locator(".pr-metrics")).to_contain_text("2,462.98")
        page.locator("[data-pr-reason]").fill("本地私有依据不带出")
        page.locator("[data-pr-brief]").click()
        self.assertIn("6—8月", page.locator("[data-pr-text]").input_value())
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
        page.locator("[data-pr-ask]").click()
        self.ready("#methods/chat", "[data-rc-input]")
        question = page.locator("[data-rc-input]").input_value()
        self.assertIn("图灵新智运", question)
        self.assertNotIn("本地私有依据", question)
        self.assertNotIn("2462", question)
        self.assertNotIn("2027-05", question)

    def test_hainan_evidence_cutoff_and_export(self):
        page = self.page
        self.goto("#hotspot/projects", AREA)
        page.locator(AREA).click()
        page.locator("[data-tp-industry]").select_option(label="工业气体")
        page.locator("[data-tp-search]").fill("凯美特")
        expect(page.locator("[data-tp-project]")).to_have_count(1)
        page.locator(PROJECT).click()
        expect(page.locator(".tp-table tr.tp-active button")).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        detail = page.locator(".tp-detail")
        expect(detail).to_contain_text("凯美特")
        expect(detail).to_contain_text("2026-11-14")
        expect(detail.locator('a[href^="https://"]').first).to_be_attached()
        page.locator("[data-tp-cutoff]").fill("2026-10-10")
        expect(detail).to_contain_text("2026-10-10")
        expect(detail).not_to_contain_text("2026-11-14")
        expect(detail).not_to_contain_text("已恢复正常生产")
        expect(detail).to_contain_text("检修延期")
        page.locator("[data-tp-type]").select_option(label="延期")
        with page.expect_download() as download:
            page.locator("[data-tp-download]").click()
        raw = download.value.path().read_text(encoding="utf-8-sig")
        self.assertIn("凯美特", raw)
        self.assertNotIn("2026-11-14", raw)
        self.assertNotIn("宏合", raw)
        rows = list(csv.reader(io.StringIO(raw)))
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[1][rows[0].index("事件类型")], "延期")
        self.assertTrue(all(len(row) == len(rows[0]) for row in rows))
        page.locator("[data-tp-reset]").click()
        self.assertGreater(page.locator("[data-tp-project]").count(), 1)
        self.goto("#hotspot/projects/due", "[data-tp-due]")
        expect(page.locator("[data-tp-due]")).to_have_attribute("aria-pressed", "true")

    def test_old_event_visibility_and_repeated_evidence(self):
        page = self.page
        self.goto("#hotspot/projects/yn-muguang", ".tp-detail")
        expect(page.locator(".tp-detail")).to_contain_text("穆光")
        cutoff = page.locator("[data-tp-cutoff]")
        # Stopping production in December did not make the later October notice
        # available to an earlier forecast.
        cutoff.fill("2026-10-13")
        expect(page.locator('[data-tp-project="yn-muguang"]')).to_have_count(0)
        cutoff.fill("2026-10-14")
        expect(page.locator('[data-tp-project="yn-muguang"]')).to_have_count(1)
        self.goto("#hotspot/projects/gz-telecom", ".tp-detail")
        detail = page.locator(".tp-detail")
        expect(detail).to_contain_text("贵州信息园")
        acceptance = detail.locator(".tp-event").filter(has_text="2026-09-20")
        expect(acceptance).to_have_count(1)
        expect(acceptance.locator("a")).to_have_count(2)
        cutoff.fill("2026-11-30")
        expect(acceptance.locator("a")).to_have_count(1)

    def test_mobile_direct_link_and_back(self):
        page = self.page
        page.set_viewport_size({"width": 375, "height": 812})
        self.goto("#hotspot/projects/hn-kaimeite", ".tp-detail")
        expect(page.locator(".tp-detail")).to_contain_text("凯美特")
        expect(page.locator(".tp-detail")).to_contain_text("2026-11-14")
        page.locator(".tp-back").click()
        expect(page.locator(".tp-list")).to_be_visible()
        page.locator(AREA).click()
        page.locator(PROJECT).click()
        expect(page.locator(".tp-detail")).to_contain_text("凯美特")
        self.goto("#hotspot", '.dt-page h1:has-text("本期变化")')
        self.goto("#hotspot/supply", '.dt-page h1:has-text("电源与电网")')
        self.goto("#hotspot/market", '.dt-page h1:has-text("政策与市场")')
        self.goto("#hotspot/review", '.dt-page h1:has-text("待核线索")')


if __name__ == "__main__":
    unittest.main(verbosity=2)
