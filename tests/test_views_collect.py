"""观点周采离线回归。使用真实抓取函数和解析器，仅替换 HTTP 响应。"""
import io
import os
import subprocess
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime
from email.message import Message
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'scripts'))
import daily_digest
import views_collect as views


class ViewsCollection(unittest.TestCase):
    def test_real_fetch_to_parser_keeps_dates_and_deduplicates(self):
        article = ('<item><title>电力需求年度展望</title><source>国家能源局</source>'
                   '<link>https://www.nea.gov.cn/test-view.html</link>'
                   '<pubDate>Fri, 18 Dec 2026 18:00:00 GMT</pubDate></item>')
        old = article.replace('年度', '历史').replace('18 Dec', '04 Dec')
        response = io.BytesIO(('<?xml version="1.0" encoding="UTF-8"?><rss><channel>' +
                               article * 2 + old + '</channel></rss>').encode())
        response.headers = Message()
        response.headers['Content-Type'] = 'application/rss+xml; charset=utf-8'
        now = datetime(2026, 12, 20, tzinfo=views.CHINA)
        with patch.object(daily_digest, 'urlopen', return_value=response), \
             patch.object(views, 'FEEDS', views.FEEDS[:1]), patch.object(views, 'LISTS', []), \
             patch.object(views, 'collect_zgnyb_epaper', return_value=([], [])), \
             patch.object(views, 'collect_international', return_value=([], [])), \
             patch.object(views.time, 'sleep'):
            rows, errors = views.collect(now, 8, 20)
        self.assertEqual(errors, [])
        self.assertEqual([(x['date'], x['title']) for x in rows], [('2026-12-19 02:00', '电力需求年度展望')])

    def test_cli_failure_stops_the_workflow(self):
        # 运行真实命令行入口，异常不能仅记录日志后以成功退出。
        env = dict(os.environ, DEEPSEEK_API_KEY='', GITHUB_STEP_SUMMARY='')
        proc = subprocess.run([sys.executable, '-X', 'utf8', '-B', 'scripts/views_collect.py',
                               '--name', 'offline-test-missing-key'], cwd=ROOT, env=env,
                              capture_output=True, timeout=20)
        self.assertNotEqual(proc.returncode, 0)
        self.assertIn(b'Views draft failed', proc.stderr)
        self.assertIn(b'DEEPSEEK_API_KEY', proc.stderr)

    def exercise(self, collection, body=None, model_result=None):
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            summary = folder / 'summary.md'
            env = {'DEEPSEEK_API_KEY': 'offline', 'GITHUB_STEP_SUMMARY': str(summary)}
            with patch.dict(os.environ, env), patch.object(sys, 'argv', ['views_collect.py']), \
                 patch.object(views, 'REVIEW', folder), patch.object(views, 'collect', return_value=collection), \
                 patch.object(views, 'seen_keys', return_value=(set(), set())), patch.object(views, 'resolve_all'), \
                 patch.object(views, 'read_article', return_value=body), \
                 patch.object(views, 'run_batches', return_value=model_result) as batches, redirect_stdout(io.StringIO()):
                views.main()
                self.assertFalse(list(folder.glob('*.json')))
                return summary.read_text(encoding='utf-8'), batches.call_count

    def test_healthy_empty_window_and_source_failure_differ(self):
        status, calls = self.exercise(([], []))
        self.assertEqual(calls, 0)
        self.assertIn('没有符合条件的新文章', status)
        with self.assertRaisesRegex(RuntimeError, '采集错误'):
            self.exercise(([], ['request failed']))

    def test_all_articles_or_all_model_calls_failed(self):
        row = {'title': '电力需求研究', 'url': 'https://www.nea.gov.cn/test.html',
               'category': 'cn-official', 'date': datetime.now(views.CHINA).date().isoformat()}
        with self.assertRaisesRegex(RuntimeError, '正文读取失败'):
            self.exercise(([row], []), {**row, 'enrichError': 'timeout'})
        with self.assertRaisesRegex(RuntimeError, '观点提炼失败'):
            self.exercise(([row], []), {**row, 'text': '电力' * 120, 'relevant': True},
                          ([], [], ['model unavailable'], {'batches': 0}))


if __name__ == '__main__':
    unittest.main()
