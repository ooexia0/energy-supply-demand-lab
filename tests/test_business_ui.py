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


if __name__ == "__main__":
    unittest.main(verbosity=2)
