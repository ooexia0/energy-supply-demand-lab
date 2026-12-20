"""Follow a provincial peak study through the packaged, offline site."""
import unittest
from browser_case import LabBrowser, expect


class RiskContextUI(LabBrowser):
    def field(self, key):
        return self.page.locator(f'[data-pr="{key}"]').first

    def tab(self, key):
        button = self.page.locator(f'[data-pr-tab="{key}"]')
        button.click()
        expect(button).to_have_attribute("aria-pressed", "true")
        self.assert_width()

    def assert_width(self):
        self.assertLessEqual(self.page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        ), 1)

    def start(self, width=1380):
        self.page.set_viewport_size({"width": width, "height": 844})
        self.goto("#load/risk", ".pr-tabs")
        self.field("id").select_option("yn")
        months = self.field("ym").locator("option").all_text_contents()
        self.ym = months[-2]
        self.field("ym").select_option(self.ym)
        return months

    def test_month_region_and_hydro_case_follow_the_study(self):
        self.start()
        page = self.page
        stamp = page.evaluate("LabScenarioUI.workspace.stamp()")
        self.tab("hydro")
        expect(page.locator(".ph-readout")).to_contain_text(self.ym)
        self.field("waterCase").select_option("dry")
        self.field("waterMethod").select_option("base")
        self.tab("calibration")
        expect(page.locator("[data-pr-body] h3").first).to_contain_text("云南 · " + self.ym)
        self.field("id").select_option("gx")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.tab("exchange")
        expect(page.locator("[data-pr-context]")).to_contain_text("五省区")
        expect(page.locator("[data-pr-context]")).to_contain_text("送端")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.goto("#load/risk/hydro", ".ph-readout")
        self.assertEqual(self.field("id").input_value(), "gx")
        self.assertEqual(self.field("waterCase").input_value(), "dry")
        self.assertEqual(self.field("waterMethod").input_value(), "base")
        expect(page.locator(".ph-readout")).to_contain_text(self.ym)
        expect(page.locator("[data-pr-context]")).to_contain_text("全期")
        self.tab("inspect")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.assertEqual(page.evaluate("LabScenarioUI.workspace.stamp()"), stamp)

    def test_saved_window_cannot_override_another_month(self):
        months = self.start()
        page = self.page
        self.tab("endurance")
        self.assertEqual(self.field("enArea").input_value(), "yn")
        form = page.locator('[data-pr-form="endurance"]')
        form.locator("..").locator("summary").first.click()
        form.locator('[name="days"]').fill("8")
        form.locator('[type="submit"]').click()
        page.locator('[data-pr-act="enSave"]').click()
        self.assertEqual(page.evaluate("LabScenarioUI.risk.conditions().ym"), self.ym)
        self.tab("inspect")
        self.field("ym").select_option(months[1])
        self.tab("endurance")
        self.assertEqual(form.locator('[name="ym"]').input_value(), months[1])
        self.assertEqual(form.locator('[name="days"]').input_value(), "7")
        expect(page.locator(".en-meta").first).to_contain_text(self.ym)
        self.field("enArea").select_option("gz")
        self.tab("cost")
        self.assertEqual(self.field("costMonth").input_value(), months[1])
        self.tab("robust")
        self.assertEqual(self.field("rbMonth").input_value(), months[1])
        self.tab("repair")
        self.assertEqual(page.locator('[data-pr-form="repair"] [name="area"]').input_value(), "gz")
        expect(page.locator("[data-pr-context]")).to_contain_text("贵州")
        self.tab("inspect")
        self.assertEqual(self.field("id").input_value(), "gz")
        self.assertEqual(self.field("ym").input_value(), months[1])
        self.assertEqual(page.evaluate("LabScenarioUI.risk.conditions().days"), 8)

    def test_visible_links_return_to_the_same_province_month_and_day(self):
        self.start(390)
        page = self.page
        self.tab("endurance")
        self.field("enDay").select_option("3")
        trace = page.locator("[data-pr-gas]")
        for unit in ("日供气", "万立方米/小时", "回补", "万千瓦时"):
            expect(trace).to_contain_text(unit)
        for address, selector in (("#tools/fuel/peak", ".fuel-security"),
                                  ("#load/tracking/execution", ".ex-panel")):
            context = page.locator("[data-pr-context]")
            expect(context).to_contain_text("广东")
            link = context.locator(f'a[href="{address}"]')
            expect(link).to_be_visible()
            link.click()
            self.ready(address, selector)
            page.go_back()
            expect(page.locator(".en-panel")).to_be_visible()
            self.assertEqual(self.field("enArea").input_value(), "yn")
            self.assertEqual(self.field("enDay").input_value(), "3")
            expect(context).to_contain_text(self.ym)
            self.assert_width()
        page.reload()
        expect(page.locator(".pr-tabs")).to_be_visible()
        self.tab("inspect")
        self.assertNotEqual(self.field("id").input_value(), "yn")

    def test_monthly_units_and_preview_boundaries_on_small_screen(self):
        self.start(320)
        page = self.page
        scope = page.locator("[data-pr-context]")
        for label in ("云南", self.ym, "备用", "顶峰", "万千瓦", "待替代电量", "亿千瓦时"):
            expect(scope).to_contain_text(label)
        self.tab("relief")
        expect(scope).to_contain_text("广东")
        self.field("rvWeather").select_option("hot")
        self.tab("endurance")
        expect(page.locator(".en-meta").first).to_contain_text("高温")
        expect(scope).to_contain_text("预览")
        self.assertFalse(page.locator('[data-pr-act="enSave"]').count())
        self.tab("inspect")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.tab("exchange")
        self.tab("calibration")
        self.tab("hydro")
        self.tab("endurance")
        self.tab("repair")

    def test_saved_scope_and_chosen_plan_are_distinct_from_a_trial(self):
        self.start()
        page = self.page
        stamp = page.evaluate("LabScenarioUI.workspace.stamp()")
        self.tab("exchange")
        page.locator('[data-pr-body] a[href="#load/risk/relief"]').click()
        self.ready("#load/risk/relief", '[data-pr="rvChoice"]')
        self.assertEqual(self.field("rvWeather").input_value(), "current")
        self.field("rvWeather").select_option("hot")
        self.field("rvChoice").select_option("gas")
        self.tab("cost")
        self.assertEqual(self.field("costRow").input_value(), "gas")
        self.field("costRow").select_option("response")
        self.tab("robust")
        self.assertEqual(self.field("rbChoice").input_value(), "response")
        self.field("rbChoice").select_option("coal")
        self.tab("repair")
        form = page.locator('[data-pr-form="repair"]')
        self.assertEqual(form.locator('[name="plan"]').input_value(), "coal")
        self.assertEqual(form.locator('[name="area"]').input_value(), "yn")
        self.assertFalse(page.locator('[data-pr-act="spSave"]').count())
        self.tab("relief")
        page.locator('[data-pr-act="rvDemo"]').click()
        expect(page.locator("[data-pr-context]")).to_contain_text("教学")
        self.tab("inspect")
        self.assertEqual(self.field("id").input_value(), "yn")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.assertEqual(page.evaluate("LabScenarioUI.workspace.stamp()"), stamp)

    def test_expanded_mobile_forms_have_no_overlapping_inputs(self):
        self.start(320)
        page = self.page
        for key in ("relief", "endurance", "cost", "robust", "repair", "calibration", "exchange"):
            self.tab(key)
            page.locator("[data-pr-body] details").evaluate_all(
                "(items) => items.forEach(item => item.open = true)")
            for width in (320, 390):
                with self.subTest(tab=key, width=width):
                    page.set_viewport_size({"width": width, "height": 844})
                    self.assert_width()
                    overflow = page.locator("[data-pr-form] label").evaluate_all(
                        """labels => labels.filter(x => x.clientWidth && x.scrollWidth > x.clientWidth+1)
                        .map(x=>x.querySelector('input,select')?.name)""")
                    self.assertEqual(overflow, [])

    def test_switching_scenarios_keeps_location_but_drops_unapplied_choices(self):
        self.start()
        page = self.page
        page.evaluate("""() => {
          const book = LabRolling.book, first = book.active;
          book.add('常温方案', ResearchScenarios.initial());
          book.select(first);
        }""")
        self.tab("hydro")
        self.field("waterCase").select_option("dry")
        page.locator('[data-sc-field="active"]').select_option(label="常温方案")
        self.assertEqual(self.field("id").input_value(), "yn")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.assertEqual(self.field("waterCase").input_value(), "central")
        expect(page.locator("[data-pr-context]")).to_contain_text("常温方案")
        self.tab("repair")
        page.locator('[data-pr-act="spSave"]').click()
        self.assertEqual(page.evaluate("LabScenarioUI.risk.repair().area"), "yn")
        self.tab("inspect")
        self.field("id").select_option("gz")
        self.tab("repair")
        self.assertEqual(page.locator('[data-pr-form="repair"] [name="area"]').input_value(), "gz")
        expect(page.locator("[data-pr-context]")).to_contain_text("未套用")
        self.assertEqual(page.evaluate("LabScenarioUI.risk.repair().area"), "yn")


if __name__ == "__main__":
    unittest.main(verbosity=2)
