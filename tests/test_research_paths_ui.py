"""Business navigation, period alignment, provenance and model hand-offs."""
from browser_case import LabBrowser, expect


class ResearchPathsUI(LabBrowser):
    def test_each_submenu_has_a_unique_destination_and_an_active_link(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        cases = [
            ("#load/match", "#load/match", ["负荷与消纳", "电力电量平衡", "保供与复盘"]),
            ("#econ/south", "#econ/south", ["运行监测", "增长分解", "事件评估"]),
            ("#policy/plan-compare", "#policy/plan-compare", ["政策文件", "规划与对标"]),
            ("#views/compare", "#views/compare", ["观点库", "报告与预测"]),
            ("#graph", "#graph", ["术语与机制", "经验与案例", "图谱与词表"]),
            ("#ontology", "#ontology", ["术语与机制", "经验与案例", "图谱与词表"]),
            ("#load/lab/68", "#load/lab/68", ["研究任务", "报告与成果", "研究依据", "版本与验收"]),
            ("#load/lab/69", "#load/lab/69", ["研究任务", "报告与成果", "研究依据", "版本与验收"]),
            ("#load/lab/70", "#load/lab/70", ["研究任务", "报告与成果", "研究依据", "版本与验收"]),
        ]
        for address, current, labels in cases:
            with self.subTest(address=address):
                self.goto(address, "#model-mount")
                nav = p.locator("#subbar")
                expect(nav.locator(".bn-row b")).to_have_count(len(labels), timeout=1800)
                self.assertEqual(nav.locator(".bn-row b").all_text_contents(), labels)
                expect(nav.locator("[aria-current]")).to_have_attribute("href", current)
                expect(nav.locator("[aria-current]")).to_be_visible()
                self.assertLess(nav.bounding_box()["height"], 90)
                nav.locator("[data-bn-toggle]").click()
                items = nav.locator("a").evaluate_all("xs => xs.map(x => [x.hash, x.innerText])")
                self.assertTrue(all(href and name and name != "undefined" for href, name in items))
                self.assertEqual(len(items), len({href for href, _ in items}))

    def test_electricity_and_physical_output_compare_matching_periods_only(self):
        self.goto("#econ", "[data-main-pid]")
        p = self.page
        p.locator('[data-main-pid="2026-01_10"]').click()
        expect(p.locator("[data-prod-pid].is-active")).to_have_attribute(
            "data-prod-pid", "2026-01_10", timeout=1800)
        expect(p.locator("[data-econ-match]").first).to_contain_text("同一统计期")
        p.locator('[data-prod-pid="2026-10"]').click()
        for note in p.locator("[data-econ-match]").all():
            expect(note).to_contain_text("1—10月")
            expect(note).to_contain_text("不能直接对比")
        p.locator("[data-align-period]").last.click()
        expect(p.locator("[data-prod-pid].is-active")).to_have_attribute("data-prod-pid", "2026-01_10")
        p.locator('[data-main-pid="2026-09"]').click()
        expect(p.locator("[data-econ-match]").first).to_contain_text("缺少同期产量")
        expect(p.locator("[data-align-period]")).to_have_count(0)
        p.locator('[data-main-pid="2026-01_02"]').click()
        expect(p.locator("[data-prod-pid].is-active")).to_have_attribute("data-prod-pid", "2026-01_02")
        expect(p.locator("[data-econ-match]").first).to_contain_text("合并")
        expect(p.locator("[data-econ-method]")).to_contain_text("百分点")
        expect(p.locator("[data-econ-method]")).to_contain_text("因果")

    def test_policy_basis_opens_the_document_and_returns_to_the_same_card(self):
        self.page.set_viewport_size({"width": 390, "height": 844})
        self.goto("#knowledge/mechanisms-MECH-07", "#MECH-07")
        p = self.page
        card = p.locator("#MECH-07")
        expect(card).to_contain_text("待人工终审")
        expect(card.locator("[data-policy-basis]")).to_have_count(2, timeout=2500)
        address = "#policy/coal-capacity-1501/document/MECH-07"
        card.locator(f'a[href="{address}"]').click()
        self.ready(address, ".li-detail .li-reader")
        expect(p.locator('.li-detail [data-reading="document"]')).to_have_attribute("aria-pressed", "true")
        expect(p.locator(".li-detail .li-meta")).to_contain_text("1501号")
        self.assertLess(p.locator(".li-detail h2").bounding_box()["y"], 505)
        p.locator('.li-detail a[href="#knowledge/mechanisms-MECH-07"]').click()
        self.ready("#knowledge/mechanisms-MECH-07", "#MECH-07")
        expect(p.locator(".b2-mech-card")).to_have_count(1)

    def test_pending_analysis_and_institution_home_are_not_official_text(self):
        self.goto("#knowledge/mechanisms-MECH-01", "#MECH-01")
        p = self.page
        expect(p.locator("#MECH-01")).to_contain_text("原文待核", timeout=2000)
        self.goto("#knowledge/mechanisms-MECH-15", "#MECH-15")
        p.locator("#MECH-15 [data-policy-basis]").click()
        expect(p.locator(".li-detail [data-policy-review]")).to_contain_text("待核")
        expect(p.locator('.li-detail [data-reading="document"]')).to_have_attribute("aria-pressed", "true")

    def test_mixed_target_and_outlook_have_separate_groups_and_sources(self):
        self.goto("#policy/plan-compare", "[data-pc-tab]")
        p = self.page
        link = p.locator('#main-content a[href="#views/compare/midlong"]')
        expect(link).to_be_visible(timeout=1600)
        link.click()
        self.ready("#views/compare/midlong", "#b3-fc-host table")
        expect(p.locator('[data-fc-mode="midlong"]')).to_have_attribute("aria-pressed", "true")
        expect(p.locator("[data-fc-kind=outlook] tbody tr")).to_have_count(6)
        expect(p.locator("[data-fc-kind=planning] tbody tr")).to_have_count(3)
        expect(p.locator("[data-fc-kind=mixed] tbody tr")).to_have_count(1)
        host = p.locator("#b3-fc-host")
        expect(host).to_contain_text("不可直接排名")
        expect(host).to_contain_text("原始出处待核")
        expect(host.locator('a[href="#views/compare"]')).to_have_count(0)
        expect(host.locator('a[href="#policy/plan-compare"]')).to_be_visible()
        expect(host.locator('a[href="#load/scenarios"]')).to_be_visible()
        p.locator('[data-fc-mode="short"]').click()
        expect(host.locator("tbody tr")).to_have_count(7)
        expect(host).to_contain_text("原文待核")
        p.reload()
        expect(p.locator('[data-fc-mode="short"]')).to_have_attribute("aria-pressed", "true")

    def test_model_description_links_back_to_the_same_tool_and_scheme(self):
        p = self.page
        self.goto("#load/scenarios", "#model-mount")
        self.goto("#tools/forecast", "#tool-main")
        info = p.locator('[data-model-path] a[href="#methods/read/forecast"]')
        expect(info).to_be_visible(timeout=1800)
        info.click()
        self.ready("#methods/read/forecast", ".rg-detail")
        p.locator('.rg-actions a[href="#tools/forecast"]').click()
        self.ready("#tools/forecast", "#tool-main")
        route = p.locator("[data-model-path]")
        expect(route).to_contain_text("试算")
        route.locator('a[href="#load/scenarios"]').click()
        self.ready("#load/scenarios", "#model-mount")

    def test_topic_switch_and_current_task_fit_small_screen(self):
        p = self.page
        p.set_viewport_size({"width": 390, "height": 844})
        self.goto("#load/lab/42", ".lr-title")
        expect(p.locator("#subbar a[aria-current]")).to_have_attribute("href", "#load/lab/42", timeout=1500)
        expect(p.locator(".lr-chooser .lr-nav")).to_be_hidden()
        p.locator(".lr-chooser summary").click()
        expect(p.locator(".lr-chooser .lr-nav")).to_be_visible()
        self.goto("#load/lab/48", "[data-lr-hit]")
        self.assertLess(p.locator("[data-gov-field=search]").bounding_box()["y"], 520)

    def test_view_permalink_keeps_publication_and_source_together(self):
        self.goto("#views", ".vw-card")
        p = self.page
        card = p.locator(".vw-card").first
        link = card.locator("[data-view-link]")
        expect(link).to_be_visible(timeout=1500)
        address = "#views/" + card.get_attribute("id")
        source = card.locator('footer a[target="_blank"]').get_attribute("href")
        date = card.locator("time").get_attribute("datetime")
        self.assertTrue(source.startswith(("https://", "http://")))
        link.click()
        self.ready(address, ".vw-card")
        same = p.locator('.vw-card[id="' + address.split("/")[1] + '"]')
        expect(same.locator("time")).to_have_attribute("datetime", date)
        expect(same.locator('footer a[target="_blank"]')).to_have_attribute("href", source)

    def test_model_help_returns_to_the_current_subpage(self):
        p = self.page
        for key in ("security/gd-gas", "forecast/gd", "pe-did/compare", "midlong-forecast/CSG", "fuel/peak", "flex-demand/compare",
                    "pe-prosperity/compare", "pe-midas-reconcile/compare", "green-power-carbon/compare"):
            with self.subTest(view=key):
                model = key.split("/")[0]
                base = "#tools/" + key
                self.goto(base, "#tool-work-body")
                p.locator(f'[data-model-path] a[href="#methods/read/{model}"]').click()
                self.ready("#methods/read/" + model, ".rg-detail")
                back = p.locator(".rg-actions a.rg-action")
                self.assertEqual(back.get_attribute("href"), base)
                back.click()
                self.ready(base, "#tool-work-body")
        self.goto("#methods/read/forecast", ".rg-detail")
        self.assertEqual(p.locator(".rg-actions a.rg-action").get_attribute("href"), "#tools/forecast")

    def test_legacy_forecast_provenance_and_different_report_editions(self):
        p = self.page
        self.goto("#views/compare", "#b3-fc-host table")
        iea = p.locator("#b3-fc-host tr").filter(has_text="Electricity Mid-Year")
        expect(iea).to_contain_text("2025 版", timeout=1800)
        expect(iea).to_contain_text("版本待核")
        p.locator('[data-fc-mode="legacy"]').click()
        p.set_viewport_size({"width": 320, "height": 720})
        self.ready("#views/compare/legacy", "#comp-cn-electricity-demand")
        first = p.locator("#comp-cn-electricity-demand")
        expect(first.locator('[data-source-kind="outlook"]')).to_contain_text("国网能源研究院")
        expect(first.locator('[data-source-kind="mixed"]')).to_contain_text("杨昆")
        expect(first.locator('[data-source-kind="outlook"]')).not_to_contain_text("杨昆")
        expect(first).to_contain_text("原始出处待核")
        self.assertGreaterEqual(first.locator("tbody tr").count(), 9)
        expect(p.locator('#comp-power-installed-capacity-mix [data-source-kind="planning"]')).to_contain_text("南方电网")

    def test_multi_document_and_directory_links_are_qualified(self):
        for key in ("MECH-03", "MECH-08"):
            with self.subTest(card=key):
                self.goto("#knowledge/mechanisms-" + key, "#" + key)
                expect(self.page.locator("#" + key)).to_contain_text("原文待核", timeout=1500)

    def test_task_and_published_outputs_remain_distinct(self):
        self.goto("#load/lab/48", "[data-lr-hit]")
        p = self.page
        expect(p.locator('[data-lr-hit][href^="#load/lab/"]')).to_have_count(41)
        nav = p.locator("#subbar")
        expect(nav.locator('a[href="#load/lab/69"]')).to_contain_text("草稿", timeout=1800)
        expect(nav.locator('a[href="#briefs"]')).to_contain_text("已发布")
        expect(nav.locator('a[href="#load/lab/70"]')).to_contain_text("复核")
        self.goto("#briefs", "#model-mount")
        expect(p.locator("[data-report-path]")).to_contain_text("草稿")
        expect(p.locator('[data-report-path] a[href="#load/lab/69"]')).to_be_visible()
