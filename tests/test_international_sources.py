"""Offline fixtures for six publisher channels and their use by weekly and daily jobs."""
import io
import json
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
import editorial_gate as gate
import institutional_feeds as streams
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
                patch.object(views, 'collect_supplement', return_value=([], 'HTTP 403', True)), \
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

    def test_author_feed_requires_both_identifiers_and_no_repost(self):
        handle, did = streams.ACCOUNTS['ember_energy']
        record = {'$type': 'app.bsky.feed.post', 'createdAt': '2026-12-17T09:00:00Z', 'text': TEXT}
        post = dict(author=dict(handle=handle, did=did), record=record,
                    uri=f'at://{did}/app.bsky.feed.post/3mwaypea6ob23')
        bad = [dict(post=post, reason={'$type': 'repost'}), dict(post=dict(post, author=dict(handle=handle, did='wrong'))),
               dict(post=dict(post, author=dict(handle='wrong', did=did))),
               dict(post=dict(post, record=dict(record, reply={'root': {}}))),
               dict(post=dict(post, uri=post['uri'] + '?spoof'))]
        with patch.object(streams, '_request', return_value=json.dumps({'feed': bad + [{'post': post}]})):
            rows, note, failed = streams.collect_supplement('ember_energy', SINCE, UNTIL, 20)
        self.assertFalse(failed, note)
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0]['text'], TEXT)
        candidate = dict(rows[0], id='a1')
        source = {k: candidate[k] for k in ('title', 'publisher', 'url', 'date')}
        view = dict(source=source, quoteCheck='exact', quote=TEXT[:54], sourceId='a1')
        now = datetime(2026, 12, 20, tzinfo=views.CHINA)
        def accepted(v, c):
            return gate.exact_view(v, [c], now.date(), now)
        self.assertTrue(accepted(view, candidate))
        self.assertFalse(accepted(view, dict(candidate, institutionalFeed='iea')))
        self.assertFalse(accepted(view, dict(candidate, institutionalFeed='')))
        self.assertFalse(accepted(dict(view, quote='Unrelated fabricated quote'), candidate))
        wrong = source['url'].replace(did, 'did:plc:another')
        self.assertFalse(accepted(dict(view, source=dict(source, url=wrong)), dict(candidate, url=wrong)))
        self.assertFalse(gate.primary(source['url'], source['publisher']))

    def test_ember_uses_homepage_for_stale_featured_articles(self):
        key = 'ember_insights'
        response = [listing(key, '21 April 2026'), HTML, listing(key), HTML]
        with patch.object(src, 'fetch_official', side_effect=response) as get:
            rows, note, failed = src.collect_channel(key, SINCE, UNTIL, check=True)
        self.assertFalse(failed, note)
        self.assertEqual(rows[0]['date'], '2026-12-18')
        self.assertEqual(get.call_args_list[2].args[1], 'https://ember-energy.org/')

    def test_newsletter_requires_full_text_and_publisher(self):
        key = 'ember_insights'
        identity = 'The Electrotech Revolution'
        url = 'https://www.electrotech-revolution.com/p/annual-review'
        xml = (f'<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>{identity}</title>'
               f'<item><title>Electricity demand outlook</title><link>{url}</link>'
               '<pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate>'
               f'<description>{TEXT}</description><content:encoded>{TEXT} End.</content:encoded></item></channel></rss>')
        with patch.object(streams, '_request', return_value=xml):
            rows, note, failed = streams.collect_supplement(key, SINCE, UNTIL, 10)
            self.assertFalse(failed, note)
            self.assertEqual(rows[0]['url'], url)
            self.assertTrue(streams.original_item(rows[0], rows[0]))
        for bad in (xml.replace(identity, 'Other source'), xml.replace('content:encoded', 'preview'),
                    xml.replace('https://www.', 'https://other.example/')):
            with patch.object(streams, '_request', return_value=bad):
                self.assertFalse(streams.collect_supplement(key, SINCE, UNTIL, 10)[0])

    def test_oxford_programme_uses_exact_account(self):
        url = 'https://sites.libsyn.com/450990/website/oies-podcast-market-update'
        index = f'<a href="{url}">OIES Podcast – Market update</a>'
        page = '<h2>OIES Podcast – Market update</h2><p>Dec 15, 2026</p>' + HTML
        with patch.object(streams, 'fetch_official', side_effect=[index, page]):
            rows, note, failed = streams.collect_supplement('oxford_energy', SINCE, UNTIL, 10)
        self.assertFalse(failed, note)
        self.assertEqual(rows[0]['url'], url)
        self.assertTrue(streams.original_item(rows[0], rows[0]))
        self.assertFalse(streams.verified_link('oxford_energy', url.replace('450990', '999999')))

    def test_podcast_requires_collection_episode_and_author_text(self):
        for key, (collection, name) in streams.PODCASTS.items():
            url = f'https://podcasts.apple.com/us/podcast/oil-outlook/id{collection}?i=1000807409593'
            show = dict(collectionId=collection, kind='podcast', collectionName=name)
            item = dict(collectionId=collection, kind='podcast-episode', trackId=1000807409593,
                        trackName='Oil market outlook', description=TEXT + ' […] The post OIES Podcast',
                        trackViewUrl=url, releaseDate='2026-12-14T10:57:00Z')
            for row in (item, dict(item, trackId=111), dict(item, collectionId=1234), dict(item, description='Short')):
                with patch.object(streams, 'fetch_official', side_effect=HTTPError('', 403, '', {}, None)), \
                        patch.object(streams, '_request', return_value=json.dumps({'results': [show, row]})):
                    rows, note, failed = streams.collect_supplement(key, SINCE, UNTIL, 10)
                self.assertEqual(bool(rows), row is item, note)
                if rows:
                    self.assertEqual(rows[0]['text'], TEXT)
                    self.assertTrue(streams.original_item(rows[0], rows[0]))

    def test_empty_insights_cross_checked_without_polling_unrelated_sources(self):
        now = datetime(2026, 12, 20, tzinfo=views.CHINA)
        with patch.object(views, 'report_progress'), \
                patch.object(views, 'collect_channel', return_value=([], '旧文', False)), \
                patch.object(views, 'collect_supplement', return_value=([], '旧文', False)) as other:
            self.assertEqual(views.collect_international(now, 8, 10), ([], []))
            other.assert_called_once_with('ember_insights', SINCE, UNTIL, 10)
