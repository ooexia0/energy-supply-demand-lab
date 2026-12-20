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

    def test_explicit_return_from_gas_and_execution_keeps_the_active_day(self):
        self.start(390)
        page = self.page
        self.tab("endurance")
        self.field("enDay").select_option("3")
        context = page.locator("[data-pr-context]")
        for address, selector, source in (("#tools/fuel/peak", ".fuel-security", "[data-model-path]"),
                                          ("#load/tracking/execution", ".ex-panel", "[data-ex-origin]")):
            context.locator(f'a[href="{address}"]').click()
            self.ready(address, selector)
            origin = page.locator(source)
            if source == "[data-ex-origin]":
                for label in ("云南", self.ym, "暂无匹配", "独立"):
                    expect(origin).to_contain_text(label)
                expect(page.locator('[data-ex="version"]')).to_have_value("none")
            back = origin.locator('a[href="#load/risk/endurance"]')
            expect(back).to_be_visible()
            back.click()
            self.ready("#load/risk/endurance", ".en-panel")
            self.assertEqual(self.field("enArea").input_value(), "yn")
            self.assertEqual(self.field("enDay").input_value(), "3")
            expect(context).to_contain_text(self.ym)
        self.goto("#load/tracking/execution", ".ex-panel")
        self.assertFalse(page.locator("[data-ex-origin]").count())

    def test_execution_preselects_only_the_matching_archived_month_and_plan(self):
        page = self.page
        self.goto("#load/tracking/execution", ".ex-panel")
        # 本地生成已验证的测试台账。较新的同名异参版本和另一方案都不应挤掉匹配版本。
        info = page.evaluate("""async () => {
          const L=LabRolling, UI=LabScenarioUI, r=L.current(), o=L.book.options;
          const [bench,data]=await Promise.all([LabBatch6Forecast.loadBenchmarks(),PeakRisk.load()]);
          const ym=MonthlyRegister.shift(r.common,1);
          const plan=Interchange.replace(PeakRisk.settings(),[{
            ym,from:'yn',to:'gd',energy:100,power:2000,lossE:5,lossP:5,limit:2500,mode:'full',
            date:r.common+'-28',checkE:null,checkP:null,source:'离线测试计划'
          }]);
          UI.risk.set(plan);
          const study=UI.workspace.study, name=L.book.title;
          const archive=async(scheme,settings,delay,type='formal')=>{
            const supply=await SupplyReview.freeze(r,settings,plan,bench,LabBatch6Forecast,data,LabScriptManifest);
            return ForecastLog.capture(r,settings,{supply,study:study.name,version:study.version,
              scheme,note:'离线模拟',type},LabScriptManifest,()=>new Date(Date.now()-delay));
          };
          const match=await archive(name,o,15000);
          const different=await archive(name,{...o,summer:o.summer+5},10000);
          const trial=await archive(name,o,5000,'trial');
          const other=await archive('另一方案',o,0);
          L.addForecasts([match,different,trial,other]);
          if(ym<=IndicatorRegister.closed()){
            const row={ym,from:'云南',to:'广东',sentE:'90',receivedE:'85',
              published:MonthlyRegister.shift(ym,1)+'-01',source:'离线测试双端记录'};
            L.updateDeliveries(ExchangeReview.parse([ExchangeReview.codes.map(k=>row[k]??'')]));
          }
          return {ym,match:match.id,other:other.id,closed:ym<=IndicatorRegister.closed()};
        }""")
        self.start(320)
        link = page.locator('[data-pr-context] a[href="#load/tracking/execution"]')
        origin = page.locator("[data-ex-origin]")
        version = page.locator('[data-ex="version"]')
        link.click()
        self.ready("#load/tracking/execution", ".ex-panel")
        expect(version).to_have_value("none")
        expect(origin).to_contain_text("暂无匹配")
        origin.locator('a[href="#load/risk"]').click()
        self.ready("#load/risk", ".pr-tabs")
        self.field("ym").select_option(info["ym"])
        self.tab("exchange")
        link.click()
        self.ready("#load/tracking/execution", ".ex-panel")
        expect(version).to_have_value(info["match"])
        expect(page.locator('[data-ex="ym"]')).to_have_value(info["ym"])
        if info["closed"]:
            expect(page.locator('[data-ex="area"]')).to_have_value("yn")
        else:
            expect(origin).to_contain_text("未结束")
        origin.locator('a[href="#load/risk/exchange"]').click()
        self.ready("#load/risk/exchange", ".px-tiles")
        self.tab("relief")
        self.field("rvWeather").select_option("hot")
        self.tab("endurance")
        link.click()
        self.ready("#load/tracking/execution", ".ex-panel")
        expect(version).to_have_value("none")
        expect(origin).to_contain_text("试算")
        origin.locator('a[href="#load/risk/endurance"]').click()
        self.ready("#load/risk/endurance", ".en-panel")
        self.goto("#load/tracking/execution", ".ex-panel")
        expect(version).to_have_value(info["other"])
        self.assertFalse(origin.count())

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
        expect(page.locator(".pr-focus")).to_contain_text("广东需求响应")
        self.tab("robust")
        self.assertEqual(self.field("rbChoice").input_value(), "response")
        self.field("rbChoice").select_option("coal")
        expect(page.locator(".pr-focus")).to_contain_text("广东提高煤电可用率")
        self.tab("repair")
        form = page.locator('[data-pr-form="repair"]')
        self.assertEqual(form.locator('[name="plan"]').input_value(), "coal")
        self.assertEqual(form.locator('[name="area"]').input_value(), "yn")
        expect(page.locator(".pr-focus")).to_contain_text("广东提高煤电可用率")
        expect(page.locator(".pr-focus")).not_to_contain_text("广东增加气源")
        expect(page.locator("[data-pr-origin]")).to_contain_text("高温")
        expect(page.locator("[data-pr-origin]")).to_contain_text("广东增加气源")
        self.assertFalse(page.locator('[data-pr-act="spSave"]').count())
        self.tab("relief")
        page.locator('[data-pr-act="rvDemo"]').click()
        expect(page.locator("[data-pr-context]")).to_contain_text("教学")
        self.tab("inspect")
        self.assertEqual(self.field("id").input_value(), "yn")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.assertEqual(page.evaluate("LabScenarioUI.workspace.stamp()"), stamp)

    def test_submenu_keeps_trial_and_uses_the_same_execution_handoff(self):
        self.start()
        page = self.page
        self.tab("relief")
        self.field("rvWeather").select_option("hot")
        self.field("rvChoice").select_option("gas")
        page.locator('#subbar a[href="#load/risk/endurance"]').click()
        self.ready("#load/risk/endurance", ".en-panel")
        expect(page.locator("[data-pr-context]")).to_contain_text("广东增加气源", timeout=1600)
        page.locator('#subbar a[href="#load/risk/repair"]').click()
        self.ready("#load/risk/repair", '[data-pr-form="repair"]')
        expect(page.locator("[data-pr-origin]")).to_contain_text("高温")
        expect(page.locator("[data-pr-origin]")).to_contain_text("广东增加气源")
        self.assertFalse(page.locator('[data-pr-act="spSave"]').count())
        page.locator('#subbar a[href="#load/tracking/execution"]').click()
        self.ready("#load/tracking/execution", "[data-ex-origin]")
        expect(page.locator("[data-ex-origin]")).to_contain_text("云南")
        expect(page.locator("[data-ex-origin]")).to_contain_text(self.ym)
        expect(page.locator("[data-ex-origin]")).to_contain_text("试算不作实绩依据")

    def test_exit_demo_restores_the_original_weather_and_measures(self):
        self.start()
        page = self.page
        self.tab("relief")
        self.field("rvWeather").select_option("hot")
        self.field("rvChoice").select_option("gas")
        form = page.locator('[data-pr-form="relief"]')
        form.locator("..").locator("summary").first.click()
        form.locator('[name="gasHours"]').fill("268")
        form.locator('[type="submit"]').click()
        demo = page.locator('[data-pr-act="rvDemo"]')
        demo.click()
        expect(page.locator("[data-pr-context]")).to_contain_text("教学")
        self.field("rvChoice").select_option("coal")
        demo.click()
        self.assertEqual(self.field("rvWeather").input_value(), "hot")
        self.assertEqual(self.field("rvChoice").input_value(), "gas")
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.assertEqual(form.locator('[name="gasHours"]').input_value(), "268")
        expect(page.locator("[data-pr-context]")).to_contain_text("云南")

    def check_demo_return(self, via_tab):
        months = self.start(390)
        page = self.page
        stamp = page.evaluate("LabScenarioUI.workspace.stamp()")
        self.tab("relief")
        self.field("rvWeather").select_option("hot")
        self.field("rvChoice").select_option("gas")
        demo = page.locator('[data-pr-act="rvDemo"]')
        demo.click()
        june = next(ym for ym in months if ym.endswith("-06"))
        self.field("ym").select_option(june)
        self.field("rvChoice").select_option("coal")
        self.tab("endurance")
        self.field("enDay").select_option("5")
        for address, source in (("#tools/fuel/peak", "[data-model-path]"),
                                ("#load/tracking/execution", "[data-ex-origin]")):
            page.locator(f'[data-pr-context] a[href="{address}"]').click()
            self.ready(address, source)
            page.locator(source + ' a[href="#load/risk/endurance"]').click()
            self.ready("#load/risk/endurance", ".en-panel")
            self.assertEqual(self.field("enDay").input_value(), "5")
            expect(page.locator(".en-panel h3").first).to_contain_text(june)
        if via_tab:
            self.tab("relief")
        else:
            page.locator('[data-pr-act="enReturn"]').click()
        self.assertEqual(self.field("ym").input_value(), june)
        self.assertEqual(self.field("rvChoice").input_value(), "coal")
        expect(demo).to_have_text("退出算例")
        demo.click()
        self.assertEqual(self.field("ym").input_value(), self.ym)
        self.assertEqual(self.field("rvChoice").input_value(), "gas")
        self.assertEqual(self.field("rvWeather").input_value(), "hot")
        expect(page.locator("[data-pr-context]")).to_contain_text("云南")
        self.assertEqual(page.evaluate("LabScenarioUI.workspace.stamp()"), stamp)

    def test_demo_month_survives_two_round_trips_and_return_button(self):
        self.check_demo_return(False)

    def test_demo_month_survives_two_round_trips_and_relief_tab(self):
        self.check_demo_return(True)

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
