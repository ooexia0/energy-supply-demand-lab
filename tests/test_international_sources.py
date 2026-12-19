"""Offline fixtures for six publisher channels and their use by weekly and daily jobs."""
import io
import os
import sys
import tempfile
import unittest
from contextlib import redirect_stdout
from datetime import datetime
from pathlib import Path
from unittest.mock import patch
from urllib.error import HTTPError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'scripts'))
import daily_digest
import international_sources as src
import views_collect as views
import sync_frontier_ai_energy as frontier

TEXT = ('The electricity demand outlook considers the effect of industry and weather on generation. '
        'Peak power requirements depend on the time of day and seasonal variations in temperature. '
        'The forecast includes demand for new data centres and transport electrification.')
HTML = f'<article><h1>Electricity outlook and demand</h1><p>{TEXT}</p></article>'
SINCE, UNTIL = '2026-12-12', '2026-12-20'
PATHS = {
    'eia_today': '/todayinenergy/detail.php?id=68644',
    'eia_press': '/pressroom/releases/press594.php',
    'iea': '/news/electricity-use',
    'oxford_energy': '/publications/energy-market-outlook/',
    'ember_energy': '/latest-updates/new-electricity-data/',
    'ember_insights': '/latest-insights/the-grid-in-2026/',
}


def listing(key, day='18 December 2026'):
    label = f'<a href="{PATHS[key]}"><span>Electricity outlook and demand</span></a>'
    if key == 'eia_today':
        return f'<div>{day}</div><h1>{label}</h1>'
    if key == 'eia_press':
        return f'<h5>{label}</h5><p>{day}</p>'
    return label.replace('</a>', f'<span>{day}</span></a>')


class International(unittest.TestCase):
    def setUp(self):
        src._rules.cache_clear()
        self.addCleanup(src._rules.cache_clear)

    def test_six_real_paths(self):
        self.assertEqual(set(src.CHANNELS), set(PATHS))
        for key, path in PATHS.items():
            with self.subTest(key=key), patch.object(src, '_request', side_effect=[
                    'User-agent: *\nAllow: /\nDisallow: /rss', listing(key), HTML]) as get:
                src._rules.cache_clear()
                rows, note, failed = src.collect_channel(key, SINCE, UNTIL)
                self.assertFalse(failed, note)
                self.assertEqual(len(rows), 1)
                self.assertEqual(rows[0]['url'], 'https://' + src.CHANNELS[key].host + path)
                self.assertEqual(rows[0]['date'], '2026-12-18')
                self.assertEqual(rows[0]['text'], TEXT)
                self.assertEqual(get.call_count, 3)
                self.assertTrue(views.read_article(rows[0])['relevant'])
                self.assertEqual(daily_digest.enrich(rows[0])['text'], TEXT)

    def test_dateline_and_original_over_index(self):
        self.assertEqual(src.published('December 18, 2026' + HTML), '2026-12-18')
        self.assertEqual(src.published('<time datetime="2026-12-19T05:30Z"></time>'), '2026-12-19')
        self.assertEqual(src.published('<meta name="dateModified" content="2026-12-19">'), '')
        self.assertEqual(src.day_of('February 31, 2026'), '')
        for stamp, fail in [('2026-12-01', False), ('2026-12-30', True)]:
            page = f'<meta content="{stamp}" property="article:published_time">' + HTML
            with patch.object(src, 'fetch_official', side_effect=[listing('eia_press'), page]):
                rows, _, failed = src.collect_channel('eia_press', SINCE, UNTIL)
                self.assertEqual((rows, failed), ([], fail))

    def test_old_not_failure_and_check_can_verify_original(self):
        with patch.object(src, 'fetch_official', return_value=listing('eia_press', 'Dec 8, 2026')) as get:
            rows, _, failed = src.collect_channel('eia_press', SINCE, UNTIL)
            self.assertEqual((rows, failed, get.call_count), ([], False, 1))
        with patch.object(src, 'fetch_official', side_effect=[listing('eia_press', 'Dec 8, 2026'), HTML]):
            rows, note, failed = src.collect_channel('eia_press', SINCE, UNTIL, check=True)
            self.assertEqual((rows, failed), ([], False))
            self.assertIn('2026-12-08', note)

    def test_backup_does_not_hide_failures_or_promote_snippets(self):
        denied = HTTPError('', 403, 'Forbidden', {}, None)
        xml = '<rss><channel><item><title>Energy market outlook</title><link>https://www.oxfordenergy.org' + PATHS['oxford_energy'] + '</link><pubDate>Fri, 18 Dec 2026 14:00:00 GMT</pubDate></item></channel></rss>'
        with patch.object(src, 'fetch_official', side_effect=[denied, xml, HTML]):
            items, note, failed = src.collect_channel('oxford_energy', SINCE, UNTIL)
            self.assertEqual(len(items), 1)
            self.assertFalse(failed)
            self.assertIn('403', note)
            self.assertIn('/publications/feed/', note)
        with patch.object(src, 'fetch_official', side_effect=[listing('iea'), denied]):
            rows, note, failed = src.collect_channel('iea', SINCE, UNTIL)
            self.assertTrue(failed)
            self.assertFalse(rows)
            self.assertIn('原文异常', note)
        for raw in ('<html></html>', '<p>Enable JavaScript</p>', HTML):
            with patch.object(src, 'fetch_official', side_effect=[listing('iea', ''), raw]):
                self.assertTrue(src.collect_channel('iea', SINCE, UNTIL)[2])

    def test_reject_unrelated_hosts_redirects_and_disallowed_paths(self):
        channel = src.CHANNELS['iea']
        base = 'https://www.iea.org/news'
        offsite = listing('iea').replace('href="/', 'href="https://www.iea.org.fake/')
        rows = src.index_entries(channel, base, offsite + listing('iea') * 2)
        self.assertEqual(len(rows), 1)
        with patch.object(src, '_request', return_value='User-agent: *\nAllow: /\nDisallow: /news/') as get:
            with self.assertRaises(src.SourceError):
                src.fetch_official(channel, rows[0][0])
            with self.assertRaises(src.SourceError):
                src.fetch_official(src.CHANNELS['eia_today'], 'https://www.eia.gov/rss/feed.xml')
            self.assertEqual(get.call_count, 1)
        self.assertNotIn('Google-Agent', views.BROWSER)
        self.assertEqual(views.BROWSER, frontier.UA)

    def test_gives_first_party_a_slot_within_fixed_cap(self):
        other = [dict(title=f'Item {i}', url=str(i)) for i in range(20)]
        original = dict(title='Electricity data', officialChannel='iea', url='first')
        results = views.select_candidates(other + [original], set(), set(), 5)
        self.assertIn(original, results)
        self.assertEqual(len(results), 5)
        self.assertNotIn(original, views.select_candidates(other + [original], set(), {'first'}, 5))

    def test_action_recheck_never_redrafts_or_calls_model(self):
        with tempfile.TemporaryDirectory() as temp, patch.object(views, 'REVIEW', Path(temp)), \
                patch.dict(os.environ, GITHUB_ACTIONS='true', GITHUB_STEP_SUMMARY='', DEEPSEEK_API_KEY=''), \
                patch.object(views, 'collect_channel', return_value=([], 'HTTP 403', True)) as collect, \
                patch.object(views, 'run_batches') as model, redirect_stdout(io.StringIO()):
            target = Path(temp) / 'reviewed.json'
            target.write_text('{"status":"published"}', encoding='utf-8')
            for flags in (['--name', 'reviewed'], ['--check-sources']):
                with patch.object(sys, 'argv', ['views_collect.py', *flags]):
                    views.main()
            self.assertEqual(collect.call_count, 12)
            self.assertTrue(all(call.kwargs['check'] for call in collect.call_args_list))
            model.assert_not_called()
            self.assertEqual(target.read_text(encoding='utf-8'), '{"status":"published"}')

    def test_daily_and_frontier_reuse_canonical_publisher(self):
        day = datetime(2026, 12, 18, tzinfo=views.CHINA)
        with patch.object(src, 'fetch_official', side_effect=[listing('eia_today'), HTML] * 2), \
                patch.object(daily_digest, 'DIRECT_HTML_PORTALS', []):
            direct, errors = daily_digest.collect_direct_portals(day, day)
            self.assertFalse(errors)
            cfg = next(c for c in frontier.FRONTIER_FEEDS if c['id'] == 'eia_today')
            self.assertEqual(frontier.parse_feed_entries(cfg, day)[0]['url'], direct[0]['url'])
            self.assertEqual(direct[0]['publisher'], 'U.S. EIA')
