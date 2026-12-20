import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import update_readme_stats as stats


class ReleaseStats(unittest.TestCase):
    def test_navigation_counts_are_not_additive(self):
        rendered = stats.table(stats.ROOT)
        self.assertIn("个导航地址，含", rendered)
        self.assertIn("原试用版 91 项", rendered)
        self.assertNotIn("另有 41 个研究专题", rendered)

    def test_refresh_is_scoped_and_idempotent(self):
        before, after = "正文\n" + stats.START, stats.END + "\n后文"
        template = before + "\n旧统计\n" + after
        block = stats.table(stats.ROOT)
        rendered = stats.update(template, block)
        self.assertEqual(rendered, before + "\n\n" + block + "\n\n" + after)
        self.assertEqual(rendered, stats.update(rendered, block))
        for invalid in [before, after, after + before, template + stats.START]:
            with self.assertRaises(ValueError):
                stats.update(invalid, block)
