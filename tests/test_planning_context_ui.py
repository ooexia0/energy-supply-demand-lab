"""Planning task selection and unsaved local inputs in the staged site."""
import unittest

from browser_case import BASE, LabBrowser, expect


class PlanningContextUI(LabBrowser):
    def setUp(self):
        super().setUp()
        self.prompts = []
        self.discard = False

        def respond(dialog):
            self.prompts.append(dialog.message)
            if self.discard:
                dialog.accept()
            else:
                dialog.dismiss()

        self.page.on("dialog", respond)

    def open_task(self, path):
        self.goto("#hotspot/planning/" + path, "[data-pd-project]")

    def current_draft(self):
        return self.page.locator(".pd-desk").evaluate("""desk => ({
            url: location.hash,
            task: desk.querySelector('.pd-modes [aria-current]').innerText,
            project: desk.querySelector('.pd-focus h2').textContent,
            values: [...desk.querySelectorAll('select,input')].map(node => node.value),
            origin: desk.querySelector('[data-pd-origin]').textContent,
            result: desk.querySelector('[data-pd-output]').innerText
        })""")

    def test_eligible_project_follows_task_links(self):
        self.open_task("industry/gz-telecom")
        p = self.page
        self.assertEqual(p.locator(".pd-header h1").inner_text(), "规划研究工作台")
        for task in ("demand", "compute", "economy", "industry"):
            url = f"#hotspot/planning/{task}/gz-telecom"
            p.locator(f'.pd-modes a[href^="#hotspot/planning/{task}"]').click()
            expect(p.locator(".pd-modes [aria-current]")).to_have_attribute("href", url)
            self.assertEqual(p.url, BASE + url)
            expect(p.locator("[data-pd-project]")).to_have_value("gz-telecom")
            expect(p.locator(".pd-focus h2")).to_contain_text("贵州信息园")
        self.assertFalse(self.prompts)

    def test_region_sample_follows_task_links_without_a_supplied_id(self):
        self.open_task("industry")
        p = self.page
        region = p.locator("[data-pd-region]")
        project = p.locator("[data-pd-project]")
        region.select_option("gz")
        expect(project).to_have_value("gz-telecom")
        demand = p.locator('.pd-modes a[href^="#hotspot/planning/demand"]')
        self.assertEqual(demand.get_attribute("href"), "#hotspot/planning/demand/gz-telecom")
        demand.click()
        expect(p.locator("[data-pd-number=annual]")).to_be_visible()
        expect(project).to_have_value("gz-telecom")
        self.open_task("industry")
        expect(p.locator("[data-pd-number=increase]")).to_be_visible()
        region.select_option("gx")
        selected = project.input_value()
        p.locator('.pd-modes a[href^="#hotspot/planning/compute"]').click()
        expect(p.locator("[data-pd-result] [role=alert]")).to_contain_text("不适用")
        self.assertEqual(p.url, BASE + "#hotspot/planning/compute/" + selected)
        expect(project).to_have_value("")
        expect(p.locator("[data-pd-export]")).to_be_disabled()
        self.assertFalse(self.prompts)

    def test_loading_demo_protects_manual_and_edited_values_but_clear_is_explicit(self):
        self.open_task("industry")
        p = self.page
        number = p.locator("[data-pd-number=increase]")
        demo = p.locator("[data-pd-demo]")
        for index in (1, 2):
            self.discard = False
            number.fill("453123")
            before = self.current_draft()
            demo.click()
            self.assertEqual(len(self.prompts), 2 * index - 1)
            self.assertEqual(self.current_draft(), before)
            self.discard = True
            demo.click()
            self.assertEqual(len(self.prompts), 2 * index)
            expect(number).to_have_value("10000")
            expect(p.locator("[data-pd-origin]")).to_have_text("教学假设，非项目实绩")
        demo.click()
        number.fill("19827")
        p.locator("[data-pd-clear]").click()
        expect(number).to_have_value("")
        p.locator("[data-pd-year]").select_option("2030")
        self.assertEqual(len(self.prompts), 4)

    def test_unsuitable_project_requires_an_explicit_choice(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        for project, message in (("yn-honghe", "不适用"), ("gd-missing", "未找到")):
            self.open_task("compute/" + project)
            select = p.locator("[data-pd-project]")
            expect(select).to_have_value("")
            expect(p.locator("[data-pd-result] [role=alert]")).to_contain_text(message)
            expect(p.locator("[data-pd-export]")).to_be_disabled()
            expect(p.locator("[data-pd-number]")).to_have_count(0)
            p.locator("[data-pd-year]").select_option("2030")
            expect(select).to_have_value("")
            select.select_option("gz-telecom")
            expect(p.locator(".pd-focus h2")).to_contain_text("贵州信息园")
            expect(p.locator("[data-pd-export]")).to_be_enabled()
            self.assertEqual(p.url, BASE + "#hotspot/planning/compute/gz-telecom")
            self.assertLessEqual(p.evaluate(
                "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
            ), 1)
        p.locator("[data-pd-region]").select_option("gx")
        expect(select).to_be_disabled()
        expect(p.locator("[data-pd-result]")).to_contain_text("暂无可核实")
        p.locator("[data-pd-region]").select_option("gd")
        expect(select).to_have_value("")
        expect(p.locator("[data-pd-result]")).to_contain_text("研究范围")
        p.locator("[data-pd-region]").select_option("gz")
        expect(select).to_have_value("gz-telecom")
        self.assertFalse(self.prompts)

    def test_cancel_manual_changes_keeps_selectors_subject_and_result(self):
        self.open_task("industry/yn-honghe")
        p = self.page
        for key, value in (("increase", "81234561"), ("within", "20"), ("outside", "110")):
            p.locator(f"[data-pd-number={key}]").fill(value)
        expect(p.locator(".pd-values")).to_be_visible()
        before = self.current_draft()
        for i, (selector, value) in enumerate(
            (("region", "gd"), ("year", "2035"), ("project", "gx-longlin")), 1
        ):
            p.locator(f"[data-pd-{selector}]").select_option(value)
            self.assertEqual(len(self.prompts), i)
            self.assertEqual(self.current_draft(), before)
        p.locator('[data-pd-pick]:not([data-pd-pick="yn-honghe"])').first.click()
        self.assertEqual(len(self.prompts), 4)
        self.assertEqual(self.current_draft(), before)
        self.discard = True
        p.locator("[data-pd-project]").select_option("gx-longlin")
        self.assertEqual(len(self.prompts), 5)
        self.assertEqual(p.url, BASE + "#hotspot/planning/industry/gx-longlin")
        expect(p.locator("[data-pd-number=increase]")).to_have_value("")
        expect(p.locator(".pd-values")).to_have_count(0)
        p.locator("[data-pd-year]").select_option("2035")
        self.assertEqual(len(self.prompts), 5)
        self.assertNotIn("81234561", str(self.prompts))

    def test_edited_demo_guards_task_and_public_question_handoff_once(self):
        self.open_task("industry/yn-honghe")
        p = self.page
        p.locator("[data-pd-demo]").click()
        p.locator("[data-pd-number=increase]").fill("83571239")
        before = self.current_draft()
        p.locator('.pd-modes a[href^="#hotspot/planning/economy"]').click()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(len(self.prompts), 1)
        self.assertEqual(self.current_draft(), before)
        p.locator("[data-pd-ask]").click()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(len(self.prompts), 2)
        self.assertEqual(self.current_draft(), before)
        self.assertEqual(p.evaluate("LabPlanningDesk.takeQuestion()"), "")
        self.discard = True
        p.locator("[data-pd-ask]").click()
        self.ready("#methods/chat", "[data-rc-input]")
        self.assertEqual(len(self.prompts), 3)
        question = p.locator("[data-rc-input]").input_value()
        self.assertIn(before["project"], question)
        self.assertNotIn("83571239", question)

    def test_reverted_seed_and_demo_are_clean_on_navigation_and_unload(self):
        self.open_task("compute/gd-turing")
        p = self.page

        def blocks_unload():
            return p.evaluate("!dispatchEvent(new Event('beforeunload', {cancelable:true}))")

        kw = p.locator("[data-pd-number=kw]")
        self.assertFalse(blocks_unload())
        for demo, year in ((False, "2030"), (True, "2035")):
            if demo:
                p.locator("[data-pd-demo]").click()
            initial = kw.input_value()
            kw.fill("65001")
            self.assertTrue(blocks_unload())
            kw.fill(initial)
            self.assertFalse(blocks_unload())
            p.locator("[data-pd-year]").select_option(year)
            self.assertEqual(p.locator("[data-pd-year]").input_value(), year)
        p.locator("[data-pd-demo]").click()
        p.locator("[data-pd-region]").select_option("gd")
        p.locator("[data-pd-clear]").click()
        self.goto("#hotspot/projects", "[data-tp-project]")
        self.assertFalse(self.prompts)

    def test_back_can_be_cancelled_then_retried(self):
        self.goto("#hotspot/projects", "[data-tp-project]")
        self.open_task("industry/yn-honghe")
        p = self.page
        p.locator("[data-pd-number=within]").fill("589")
        before = self.current_draft()
        p.go_back()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(len(self.prompts), 1)
        self.assertEqual(self.current_draft(), before)
        self.discard = True
        p.go_back()
        self.ready("#hotspot/projects", "[data-tp-project]")
        self.assertEqual(len(self.prompts), 2)

    def test_legacy_cancel_two_step_jump_asks_only_once(self):
        p = self.page
        p.add_init_script("Object.defineProperty(window, 'navigation', {value: undefined})")
        self.goto("#hotspot", "[data-dt-lead]")
        self.goto("#hotspot/projects", "[data-tp-project]")
        self.open_task("industry/yn-honghe")
        p.locator("[data-pd-number=within]").fill("8193751")
        before = self.current_draft()
        with p.expect_event("dialog"):
            p.evaluate("history.go(-2)")
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(len(self.prompts), 1)
        self.assertEqual(self.current_draft(), before)
        self.discard = True
        p.evaluate("history.go(-2)")
        self.ready("#hotspot", "[data-dt-lead]")
        self.assertEqual(len(self.prompts), 2)

    def test_legacy_history_cancel_keeps_the_previous_page(self):
        p = self.page
        p.add_init_script("Object.defineProperty(window, 'navigation', {value: undefined})")
        self.goto("#hotspot", "[data-dt-lead]")
        self.goto("#hotspot/projects", "[data-tp-project]")
        self.open_task("industry/yn-honghe")
        p.locator("[data-pd-number=within]").fill("8193751")
        before = self.current_draft()
        p.go_back()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(len(self.prompts), 1)
        self.assertEqual(self.current_draft(), before)
        self.assertNotIn("8193751", str(p.evaluate("history.state")))
        self.discard = True
        p.go_back()
        expect(p).to_have_url(BASE + "#hotspot/projects")
        self.ready("#hotspot/projects", "[data-tp-project]")
        self.assertEqual(len(self.prompts), 2)
        p.go_back()
        self.ready("#hotspot", "[data-dt-lead]")
        self.assertEqual(len(self.prompts), 2)

    def test_legacy_cancelled_link_and_forward_leave_earlier_entries_usable(self):
        p = self.page
        p.add_init_script("Object.defineProperty(window, 'navigation', {value: undefined})")
        self.goto("#hotspot/projects", "[data-tp-project]")
        self.open_task("industry/yn-honghe")
        p.locator("[data-pd-number=outside]").fill("1258")
        before = self.current_draft()
        p.locator('.pd-modes a[href^="#hotspot/planning/economy"]').click()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(self.current_draft(), before)
        self.assertEqual(len(self.prompts), 1)
        p.go_forward()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(self.current_draft(), before)
        self.assertEqual(len(self.prompts), 2)
        p.locator('.pd-modes a[href^="#hotspot/planning/demand"]').click()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(self.current_draft(), before)
        self.assertEqual(len(self.prompts), 3)
        self.discard = True
        p.go_back()
        self.ready("#hotspot/projects", "[data-tp-project]")
        self.assertEqual(len(self.prompts), 4)

    def test_legacy_forward_after_clean_navigation_can_be_cancelled_and_retried(self):
        p = self.page
        p.add_init_script("Object.defineProperty(window, 'navigation', {value: undefined})")
        self.open_task("industry/yn-honghe")
        self.goto("#hotspot/projects", "[data-tp-project]")
        p.go_back()
        self.ready("#hotspot/planning/industry/yn-honghe", "[data-pd-number=outside]")
        p.locator("[data-pd-number=outside]").fill("1258")
        before = self.current_draft()
        p.go_forward()
        expect(p).to_have_url(BASE + before["url"])
        self.assertEqual(self.current_draft(), before)
        self.assertEqual(len(self.prompts), 1)
        self.discard = True
        p.go_forward()
        self.ready("#hotspot/projects", "[data-tp-project]")
        self.assertEqual(len(self.prompts), 2)

    def test_exported_inputs_do_not_change_forecast(self):
        p = self.page
        forecast = '[data-sc-field="includeProjects"]'
        self.goto("#load/projects", forecast)
        original = p.locator("[data-sc-scope] table").first.inner_text()
        self.open_task("demand/gd-turing")
        p.locator("[data-pd-demo]").click()
        p.locator("[data-pd-number=annual]").fill("83456719")
        with p.expect_download() as file:
            p.locator("[data-pd-export]").click()
        text = file.value.path().read_text(encoding="utf-8-sig")
        self.assertIn("83456719", text)
        self.assertIn("教学假设已调整", text)
        self.assertIn("未计入预测或规划", text)
        self.discard = True
        p.locator('.pd-tools a[href="#load/projects"]').click()
        self.ready("#load/projects", forecast)
        self.assertFalse(p.locator(forecast).is_checked())
        self.assertEqual(p.locator("[data-sc-scope] table").first.inner_text(), original)
        self.assertNotIn("83456719", p.locator("#main-content").inner_text())


if __name__ == "__main__":
    unittest.main(verbosity=2)
