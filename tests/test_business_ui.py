"""Business paths in the public, offline package. Counts follow the packaged data."""
import json
import unittest
from browser_case import LabBrowser, expect


class BusinessUI(LabBrowser):
    def data(self, path):
        return json.loads((self.site / path).read_text(encoding="utf-8-sig"))

    def test_energy_balances_keep_missing_values_for_every_economy(self):
        self.goto("#world", ".we-suff-list")
        page = self.page
        for e in self.data("assets/public-data/world-energy.json")["economies"]:
            page.locator('[data-weid="' + e["id"] + '"]').click()
            self.assertEqual(self.issues, [], e["id"])
            text = page.locator(".we-suff-list").inner_text()
            self.assertNotIn("净进口依赖", text)
            self.assertNotIn("净出口资源国", text)
            self.assertNotRegex(text, r"null|NaN|undefined")
            for i, fuel in enumerate(("coal", "oil", "gas")):
                snap = e["snapshot"]
                item = page.locator(".we-suff-item").nth(i)
                if any(snap.get(fuel + key) is None for key in ("ProdTWh", "ConsTWh", "SelfSuffPct")):
                    self.assertIn("缺测", item.inner_text(), e["id"] + fuel)
                    self.assertEqual(item.locator(".we-suff-track").count(), 0)
            self.assertIn(e["id"], page.locator(".pl-charthead").inner_text())
            if not e["hasPrimary"]:
                self.assertIn("暂无", page.locator(".pl-chart").inner_text())
                page.locator('[data-we="lens"]').select_option("elec")
            self.assertGreater(page.locator(".pl-chart svg").count(), 0, e["id"])
            if not e["hasPrimary"]:
                page.locator('[data-we="lens"]').select_option("primary")

    def test_search_covers_entire_literature_and_source_indexes(self):
        self.goto("#data", ".dh-kinds button")
        sites = self.data("data/sources/primary-sources-directory.json")["sites"]
        papers = self.data("data/literature/catalog.json")["papers"]
        p = self.page
        self.assertIn(str(len(sites)), p.locator('.gov-subview-bar a[href="#data/sources-nav"]').inner_text())
        self.assertIn(str(len(papers)), p.locator('.gov-subview-bar a[href="#literature"]').inner_text())
        self.assertEqual(int(p.locator('[data-kind="学术文献跟踪"] small').inner_text()), len(papers))
        p.locator("#dh-q").fill(papers[-1]["title"])
        expect(p.locator('.dh-results a[href^="#literature"]').first).to_have_text(papers[-1]["title"])

    def test_source_totals_ignore_outdated_metadata(self):
        path = "data/sources/primary-sources-directory.json"
        directory = self.data(path)
        directory["stats"] = {"domesticSites": 1234, "internationalSites": 4321, "byCategory": {}}
        self.responses[path] = {"json": directory}
        self.goto("#data/sources-nav", "[data-src-cat]")
        page = self.page
        self.assertNotIn("42·42", page.locator("#main-content").inner_text())
        for scope in ["domestic", "international"]:
            total = sum(x["scope"] == scope for x in directory["sites"])
            button = page.locator('[data-src-scope="' + scope + '"]')
            self.assertIn("(" + str(total) + ")", button.inner_text())
            button.click()
            expect(page.locator("#b1-src-status")).to_contain_text(str(total) + " / " + str(len(directory["sites"])))
        self.assertEqual(page.locator("[data-src-cat]").count(), len(directory["categories"]) + 1)

    def test_overview_distinguishes_alerts_and_industry_news(self):
        self.goto("#overview", "[data-ot=all]")
        p = self.page
        self.assertEqual(p.locator("[data-ot=all]").inner_text().strip(), "全部提醒")
        self.assertTrue(p.locator('.ob-tools a[href="#hotspot/daily"]').is_visible())
        p.locator("[data-ot=all]").click()
        expect(p.locator(".ob-dialog[open] .ob-title")).to_contain_text("复核安排")

    def test_topic_link_preserves_id_on_first_visit_and_clears_only_on_request(self):
        topic = "aidc-power-2026"
        all_rows = [i for day in self.data("data/chunks/digest.json")["days"] for i in day["items"]]
        linked = [i for i in all_rows if i.get("hotspot") == topic]
        tag = "算力与AI用电"
        self.goto("#hotspot/" + topic, ".hs-mast-topic")
        p = self.page
        link = p.locator('a[href="#hotspot/daily/' + topic + '"]')
        expect(link).to_contain_text(str(len(linked)))
        link.click()
        count = p.locator("[data-dg-count]")
        expect(count).to_have_text(str(len(linked)))
        expect(p.locator('[data-dg-return]')).to_have_attribute("href", "#hotspot/" + topic)
        p.locator("[data-dg-tag]").select_option(tag)
        expect(count).to_have_text(str(sum(tag in i.get("topics", []) for i in linked)))
        p.locator("[data-dg-clear]").click()
        expect(count).to_have_text(str(len(all_rows)))
        self.assertEqual(p.url.split("#")[1], "hotspot/daily")
        p.go_back()
        expect(count).to_have_text(str(len(linked)))

    def test_monthly_release_kept_separate_from_forecast_inputs(self):
        self.goto("#load/updates", ".rr-cards")
        section = self.page.locator("[data-release-window]")
        expect(section).to_contain_text("统计期")
        expect(section).to_contain_text("公开日")
        expect(section).to_contain_text("收录日")
        expect(section).to_contain_text("五省区共同期")
        expect(section).to_contain_text(self.data("data/forecast/national-study.json")["asOf"])
        self.assertTrue(section.locator('a[href="#hotspot/daily"]').count())


    def test_two_indexes_use_the_same_unique_addresses_and_old_terms(self):
        self.goto("#directory", "#page-results table")
        p = self.page
        addresses = p.locator("#page-results tbody th a").evaluate_all("(xs)=>xs.map(x=>x.hash)")
        self.assertGreaterEqual(len(addresses), 169)
        self.assertEqual(len(addresses), len(set(addresses)))
        p.locator('.page-list input[type="search"]').fill("精选动态归档")
        expect(p.locator('#page-results tbody th a')).to_have_attribute("href", "#hotspot/daily")
        p.locator("[data-business]").click()
        expect(p.locator("[data-lr-hit]")).to_have_attribute("href", "#hotspot/daily")
        p.locator("[data-gov=all]").click()
        task_addresses = p.locator("[data-lr-hit]").evaluate_all("(xs)=>xs.map(x=>x.hash)")
        self.assertCountEqual(addresses, task_addresses)
        p.locator('[data-gov-field="search"]').fill("第 63 轮 归因")
        expect(p.locator("[data-lr-hit]")).to_have_attribute("href", "#load/lab/63")


    def test_county_total_is_readable_but_cannot_enter_an_imported_forecast(self):
        self.check_unusable_revision("gx-longlin", "县域")

    def test_foreign_plan_id_cannot_replace_another_project(self):
        self.check_unusable_revision("gd-turing", "计划编号")

    def check_unusable_revision(self, project, warning):
        self.goto("#load/scenarios", "[data-study-file=restore]")
        page = self.page
        page.on("dialog", lambda d: d.accept())
        # 在脱机浏览器中构造旧版情景。读取及复算历史文件仍应可用。
        files = page.evaluate("""async project => {
          const L=LabRolling, current=LabScenarioUI.workspace.capture();
          const {source,publicRows}=L.packageContext();
          const data=await (await fetch('./data/tracking/projects.json')).json();
          const p=data.projects.find(v=>v.id===project);
          const params={mode:'launch',year:2027,oldStart:'',newStart:'2027-01-01',annual:10000,
            utilization:100,ramp:[100],peakDate:'',peakMW:null,gridPct:null,simultaneousPct:null};
          const entry=ProjectRevisions.record(p,data.asOf,params,p.events.at(-1).id);
          entry.reason='离线测试';entry.coverage='none';
          if(project==='gd-turing'){
            entry.legacy=data.projects.find(p=>p.id==='gd-hengsuan').legacyId;
            entry.coverage='catalog';
          }
          const settings=ProjectRevisions.replace({...L.book.options,includeProjects:true},entry);
          const pkg=structuredClone(current);
          pkg.book.items.push({id:22,title:'错误归属',settings});
          const bench=await (await fetch('./data/forecast/dual-scale-forecast-benchmarks.json')).json();
          return {config:JSON.stringify({format:'lab-scenario-v1',version:'2026-10',title:'旧版导入',settings}),
            archive:await LabStudyPackage.save(pkg,{manifest:LabScriptManifest,api:LabBatch6Forecast,
              source,publicRows,bench}),before:JSON.stringify(L.book.list())};
        }""", project)
        for key, selector, message in [
            ("config", "[data-sc-field=config]", "[data-sc-message]"),
            ("archive", "[data-study-file=restore]", "[data-study-result]"),
        ]:
            page.locator(selector).set_input_files({"name": key+".json", "mimeType": "application/json",
                                                   "buffer": files[key].encode()})
            expect(page.locator(message).first).to_contain_text(warning)
            self.assertEqual(page.evaluate("JSON.stringify(LabRolling.book.list())"), files["before"])
        self.assertFalse(page.locator("[data-study-action=apply]").count())
        expect(page.locator("[data-study-action=report]")).to_be_visible()
        if project == "gd-turing":
            # 恢复真实编号后应能正常作为新方案导入。
            record = json.loads(files["config"])
            project_row = next(x for x in self.data("data/tracking/projects.json")["projects"] if x["id"] == project)
            record["settings"]["projectRevisions"][0]["legacy"] = project_row["legacyId"]
            page.locator("[data-sc-field=config]").set_input_files({
                "name": "valid.json", "mimeType": "application/json", "buffer": json.dumps(record).encode()})
            page.wait_for_function("LabRolling.book.title.includes('旧版导入')")
            self.assertEqual(page.evaluate("LabRolling.book.options.projectRevisions[0].legacy"), project_row["legacyId"])


    def test_project_disclosures_and_two_independent_calendars(self):
        self.goto("#overview", "[data-ot=all]")
        p = self.page
        link=p.locator('.ob-tools a[href="#hotspot/changes"]')
        self.assertTrue(link.is_visible())
        link.click()
        self.ready("#hotspot/changes", "[data-dt-events]")
        expect(p.locator('#subbar [aria-current]')).to_have_attribute("href","#hotspot/projects")
        if self.data("data/tracking/candidates.json")["asOf"] == "2026-12-20":
            expect(p.locator("[data-dt-window]")).to_contain_text("1 条事件 · 1 条补充报道")
        self.goto("#hotspot/calendar", "[data-dt-plans]")
        self.assertFalse(p.locator("#b1-cal-status").count())
        self.goto("#data/calendar", "#b1-cal-status")
        self.assertFalse(p.locator("[data-dt-plans]").count())
        cal=self.data("data/calendar/release-calendar.json")
        expect(p.locator("#b1-cal-tbody tr")).to_have_count(len(cal["items"]))
        expect(p.locator('[data-nav="data"]')).to_have_attribute("aria-current","page")
        self.assertTrue(p.locator('#main-content a[href="#hotspot/calendar"]').count())
        self.goto("#data", ".dh-kinds button")
        p.locator('[data-kind="权威数据发布日历"]').click()
        expect(p.locator('.dh-results a[href="#data/calendar"]')).to_have_count(len(cal["items"]))

    def test_mobile_forecast_keeps_inputs_and_current_scheme_first(self):
        self.page.set_viewport_size({"width":390,"height":844})
        self.goto("#load/monthly",".rr-cards")
        p=self.page
        nav=p.locator("#subbar")
        self.assertLess(nav.bounding_box()["height"],145)
        self.assertEqual(nav.locator("a").count(),15)
        for path in ("#load/updates","#load/scenarios","#load/tracking"):
            self.assertEqual(nav.locator('a[href="'+path+'"]').count(),1)
        self.assertLess(p.locator(".rr-cards").first.bounding_box()["y"],830)
        self.assertLess(p.locator('[data-sc-field="active"]').first.bounding_box()["y"],700)
        expect(p.locator('#subbar [aria-current="page"]')).to_have_count(1)

    def test_digest_filters_distinguish_location_and_topic(self):
        self.goto("#hotspot/daily", "[data-dg-count]")
        tags=self.page.locator("[data-dg-tag] option")
        days=self.data("data/chunks/digest.json")["days"]
        rows=[i for d in days for i in d["items"]]
        self.assertEqual(tags.count(),len({tag for it in rows for tag in it["topics"]})+1)
        p=self.page
        self.assertEqual(p.locator("[data-dg-theme]").count(),9)
        p.locator("[data-dg-region]").select_option("南方区域")
        p.locator("[data-dg-tag]").select_option("南方区域")
        n=sum(i.get("region")=="南方区域" and "南方区域" in i["topics"] for i in rows)
        expect(p.locator("[data-dg-count]")).to_have_text(str(n))
        p.locator("[data-dg-clear]").click()
        p.locator("[data-dg-from]").fill(days[0]["date"])
        expect(p.locator("[data-dg-count]")).to_have_text(str(len(days[0]["items"])))
        p.locator("[data-dg-clear]").click()
        p.locator("[data-dg-tag]").select_option("算力与AI用电")
        p.locator("[data-dg-topic]").select_option("aidc-power-2026")
        expect(p.locator("[data-dg-tag]")).to_have_value("算力与AI用电")
        expect(p.locator("[data-dg-count]")).to_have_text(str(sum(i.get("hotspot")=="aidc-power-2026" and "算力与AI用电" in i["topics"] for i in rows)))

    def test_mobile_digest_shows_matches_and_preserves_folded_filters(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        self.goto("#hotspot/daily/aidc-power-2026", "[data-dg-count]")
        day = p.locator("[data-dg-results] .hs-day").first
        expect(day).to_be_visible()
        self.assertLess(day.bounding_box()["y"], 700)
        toggle = p.locator("[data-dg-toggle]")
        expect(toggle).to_contain_text("算力")
        toggle.click()
        p.locator("[data-dg-tag]").select_option("算力与AI用电")
        n = p.locator("[data-dg-count]").inner_text()
        toggle.click()
        expect(toggle).to_contain_text("算力与AI用电")
        expect(p.locator("[data-dg-count]")).to_have_text(n)
        expect(p.locator("[data-dg-tag]")).to_be_hidden()
        expect(p.locator("[data-dg-q]")).to_be_visible()
        p.locator("[data-dg-clear]").click()
        expect(toggle).not_to_contain_text("算力与AI用电")

    def test_calendar_is_still_reachable_if_project_list_fails(self):
        self.responses["data/tracking/projects.json"]={"status":503,"body":""}
        self.goto("#hotspot/calendar","[data-dt-retry]")
        self.assertTrue(self.page.locator('#main-content a[href="#data/calendar"]').count())
        self.page.locator('#main-content a[href="#data/calendar"]').first.click()
        self.ready("#data/calendar","#b1-cal-status")

    def test_forecast_replay_fits_small_mobile(self):
        self.page.set_viewport_size({"width":360,"height":800})
        self.goto("#tools/forecast",".rt-bars")
        self.assertLessEqual(self.page.evaluate("document.documentElement.scrollWidth"),360)

    def test_calendar_window_status_is_qualified_by_its_own_reference_date(self):
        self.goto("#data/calendar", "#b1-cal-status")
        p = self.page
        date = self.data("data/calendar/release-calendar.json")["referenceDate"]
        self.assertIn(date, p.locator("#main-content .pg-mast").inner_text())
        self.assertNotIn("自动同步至周报", p.locator("#main-content").inner_text())
        p.evaluate("location.hash = 'briefs/weekly'")
        expect(p.locator(".b4-goto-econ").first).to_be_visible()
        self.assertIn("#briefs/WEEKLY-", p.url)
        expect(p.locator(".b4-goto-econ").first).to_have_attribute("href","#data/calendar")

    def test_smallest_forecast_grids_and_calendar_do_not_widen_page(self):
        self.page.set_viewport_size({"width": 320, "height": 780})
        for route in ["tools/weather-norm", "tools/model-ensemble", "tools/midlong-forecast/CSG", "data/calendar"]:
            with self.subTest(route=route):
                self.goto("#" + route, "#b1-cal-status" if route == "data/calendar" else ".s2-grid2")

    def test_news_can_be_read_without_project_file(self):
        self.responses["data/tracking/projects.json"]={"status":503,"body":""}
        self.goto("#hotspot","[data-dt-lead]")
        expect(self.page.locator(".dt-digest").first).to_be_visible()
        self.assertTrue(self.page.locator('#main-content a[href="#hotspot/daily"]').count())


if __name__ == "__main__":
    unittest.main(verbosity=2)
