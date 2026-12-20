"""Shared offline checks against the exact files served by Pages."""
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
    sync_playwright = expect = None


ROOT = Path(__file__).resolve().parents[1]
# No server is started. Resolve every request from the staged bundle and test
# relative paths under a subdirectory, as on the public site.
BASE = "http://127.0.0.1/energy-supply-demand-lab/"


@unittest.skipUnless(sync_playwright, "Requires the optional playwright package")
class LabBrowser(unittest.TestCase):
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
            current = page.locator('.nav [aria-current="page"]')
            expect(current).to_have_text("研究" if address.startswith("#hotspot/planning") else "动态跟踪")
            expect(page.locator('#subbar [aria-current="page"]')).to_have_count(1)
        self.assertEqual(page.locator("[data-module-retry]").count(), 0)
        self.assertLessEqual(page.evaluate(
            "() => document.documentElement.scrollWidth - document.documentElement.clientWidth"
        ), 1, address)
