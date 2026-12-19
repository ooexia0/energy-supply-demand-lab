"""First-party publications distributed separately from the main web sites.

Only the institution's own text is evidence. Links, embeds, audio, search results,
reader comments and the contents of related reports are never used as its text.
"""
import json
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from http.client import HTTPException
from urllib.parse import urlencode
from xml.etree import ElementTree as ET

from international_sources import CHANNELS, SourceError, _request, plain, reason, visible

# Match both the verified domain handle and its stable account identifier.
ACCOUNTS = {
    'iea': ('iea.org', 'did:plc:ppavi77mhpt7smqco4zeswop'),
    'ember_energy': ('ember-energy.org', 'did:plc:dabqc2c73f6wm3sdq4sofdzf'),
}
SUBSCRIPTIONS = {
    'oxford_energy': ('https://feeds.libsyn.com/450990/rss', 'Oxford Institute for Energy Studies',
                      r'https://(?:sites\.libsyn\.com/450990/(?:website/)?|www\.oxfordenergy\.org/(?:podcasts?|publications)/)oies-podcast-[a-z0-9-]+/?'),
    'iea_audio': ('https://feeds.transistor.fm/everything-energy', 'Everything Energy',
                  r'https://(?:(?:everything-?energy|iea)\.transistor\.fm/episodes/|www\.iea\.org/podcasts/everything-energy/)[a-z0-9-]+/?'),
    'ember_insights': ('https://www.electrotech-revolution.com/feed', 'The Electrotech Revolution',
                       r'https://www\.electrotech-revolution\.com/p/[a-z0-9-]+/?'),
}
BYLINES = {
    'iea': 'IEA（官方短讯）',
    'ember_energy': 'Ember（官方短讯）',
    'oxford_energy': 'Oxford Institute for Energy Studies（节目说明）',
    'iea_audio': 'IEA（Everything Energy 节目说明）',
    'ember_insights': 'Ember Futures（The Electrotech Revolution）',
}


def verified_link(key, url):
    if key in ACCOUNTS:
        did = ACCOUNTS[key][1]
        return bool(re.fullmatch(r'https://bsky\.app/profile/' + re.escape(did) + r'/post/[a-z2-7]{13}', url))
    return key in SUBSCRIPTIONS and bool(re.fullmatch(SUBSCRIPTIONS[key][2], url))


def original_item(source, candidate):
    """Restrict the additional channels to exact URLs in a matching weekly collection record."""
    key = candidate.get('institutionalFeed')
    return (isinstance(key, str) and key in BYLINES and source.get('publisher') == BYLINES[key]
            and verified_link(key, source.get('url', '')) and len(candidate.get('text') or '') >= 200)


def posts(key):
    handle, did = ACCOUNTS[key]
    query = urlencode({'actor': did, 'filter': 'posts_no_replies', 'limit': 50})
    doc = json.loads(_request('https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed?' + query))
    for entry in doc.get('feed', []):
        post = entry.get('post') or {}
        author = post.get('author') or {}
        record = post.get('record') or {}
        prefix = f'at://{did}/app.bsky.feed.post/'
        if (author.get('did') != did or author.get('handle') != handle or entry.get('reason')
                or not post.get('uri', '').startswith(prefix) or record.get('reply')
                or record.get('$type') != 'app.bsky.feed.post'):
            continue
        try:
            stamp = datetime.fromisoformat(record.get('createdAt', '').replace('Z', '+00:00'))
        except (ValueError, TypeError):
            continue
        url = 'https://bsky.app/profile/' + did + '/post/' + post['uri'][len(prefix):]
        body = record.get('text') or ''
        if not isinstance(body, str):
            continue
        title = ' '.join(body.split())[:100]
        yield url, title, stamp, body.strip()


def subscription(key):
    endpoint, identity, _ = SUBSCRIPTIONS[key]
    feed = ET.fromstring(_request(endpoint)).find('channel')
    if feed is None or identity.casefold() not in (feed.findtext('title') or '').casefold():
        raise SourceError('订阅名称不符')
    for item in feed.findall('item')[:60]:
        try:
            stamp = parsedate_to_datetime(item.findtext('pubDate') or '')
        except (ValueError, TypeError, OverflowError):
            continue
        url = (item.findtext('link') or '').strip().split('?')[0].split('#')[0]
        title = plain(item.findtext('title') or '')
        content = item.findtext('{http://purl.org/rss/1.0/modules/content/}encoded')
        # Newsletter descriptions are previews. For podcasts, the published
        # episode description itself is the source, never the audio or a transcript.
        if key != 'ember_insights':
            content = item.findtext('description') or content
        yield url, title, stamp, plain(visible(content or ''))


def collect_supplement(key, since, until, limit):
    byline = BYLINES[key]
    source = 'iea' if key == 'iea_audio' else key
    found, matched, readable, newest, urls = [], 0, 0, '', set()
    now = datetime.now(timezone.utc)
    try:
        for url, title, stamp, body in (posts(key) if key in ACCOUNTS else subscription(key)):
            if not verified_link(key, url) or url in urls or not stamp.tzinfo or stamp > now:
                continue
            day = stamp.date().isoformat()
            if day > until:
                continue
            matched += 1
            urls.add(url)
            if not 8 <= len(title) <= 350 or len(re.sub(r'https?://\S+', '', body).strip()) < 200:
                continue
            readable += 1
            newest = max(newest, day)
            if day >= since:
                found.append(dict(title=title, url=url, date=day, publisher=byline, feed=byline,
                                  text=body[:6000], category=CHANNELS[source].category, english=True,
                                  isDirect=True, officialChannel=source, institutionalFeed=key))
    except (OSError, HTTPException, ValueError, ET.ParseError, TypeError, AttributeError) as exc:
        return [], f'{byline} {reason(exc)}', True
    found.sort(key=lambda item: item['date'], reverse=True)
    note = f'{byline} 链接匹配 {matched}，可读 {readable}，窗口内 {len(found)}'
    if newest:
        note += f'，最近 {newest}'
    return found[:limit], note, not matched or not readable
