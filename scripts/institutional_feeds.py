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

from international_sources import (CHANNELS, Channel, SourceError, _request, article, fetch_official,
                                   index_entries, plain, reason, visible)

# Match both the verified domain handle and its stable account identifier.
ACCOUNTS = {
    'iea': ('iea.org', 'did:plc:ppavi77mhpt7smqco4zeswop'),
    'ember_energy': ('ember-energy.org', 'did:plc:dabqc2c73f6wm3sdq4sofdzf'),
}
PODCASTS = {
    'oxford_energy': (1230521700, 'Oxford Institute for Energy Studies'),
    'iea_audio': (1512991587, 'Everything Energy'),
}
OIES = Channel('OIES Podcast', 'Oxford Institute for Energy Studies', 'sites.libsyn.com',
               ('/450990/website', '/450990/website/'), r'/450990/(?:website/)?oies-podcast-[a-z0-9-]+/?')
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
    if key == 'oxford_energy' and re.fullmatch('https://sites[.]libsyn[.]com' + OIES.article, url):
        return True
    if key in PODCASTS:
        collection = PODCASTS[key][0]
        return bool(re.fullmatch(rf'https://podcasts\.apple\.com/us/podcast/(?:[a-z0-9-]+/)?id{collection}\?i=\d+', url))
    return key == 'ember_insights' and bool(re.fullmatch(r'https://www\.electrotech-revolution\.com/p/[a-z0-9-]+/?', url))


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


def newsletter():
    feed = ET.fromstring(_request('https://www.electrotech-revolution.com/feed')).find('channel')
    if feed is None or 'the electrotech revolution' not in (feed.findtext('title') or '').casefold():
        raise SourceError('订阅名称不符')
    for item in feed.findall('item')[:60]:
        try:
            stamp = parsedate_to_datetime(item.findtext('pubDate') or '')
        except (ValueError, TypeError, OverflowError):
            continue
        url = (item.findtext('link') or '').strip().split('?')[0].split('#')[0]
        title = plain(item.findtext('title') or '')
        content = item.findtext('{http://purl.org/rss/1.0/modules/content/}encoded')
        yield url, title, stamp, plain(visible(content or ''))


def podcast_notes(key):
    """Use only issuer-written episode notes in the specified show. Never fetch audio."""
    collection, identity = PODCASTS[key]
    endpoint = f'https://itunes.apple.com/lookup?id={collection}&entity=podcastEpisode&country=US&limit=12'
    results = json.loads(_request(endpoint))['results']
    if not any(row.get('collectionId') == collection and row.get('kind') == 'podcast'
               and identity.casefold() in str(row.get('collectionName', '')).casefold() for row in results):
        raise SourceError('节目身份不符')
    for row in results:
        if row.get('collectionId') != collection or row.get('kind') != 'podcast-episode':
            continue
        episode = row.get('trackId')
        url = str(row.get('trackViewUrl', '')).split('&')[0]
        if not isinstance(episode, int) or not url.endswith(f'?i={episode}'):
            continue
        try:
            stamp = datetime.fromisoformat(row['releaseDate'].replace('Z', '+00:00'))
        except (KeyError, ValueError, TypeError):
            continue
        body = plain(visible(row.get('description') or ''))
        body = re.split(r'\[…\]|\[\.\.\.\]|The post OIES Podcast', body)[0].strip()
        yield url, plain(row.get('trackName') or ''), stamp, body


def oxford_notes(since, until):
    """The original programme archive uses a fixed numeric account and per-episode pages."""
    base = 'https://sites.libsyn.com/450990/website'
    entries = index_entries(OIES, base, fetch_official(OIES, base))
    for url, title, stamp in entries[:5]:
        if stamp and not since <= stamp <= until:
            continue
        _, body, published = article(fetch_official(OIES, url))
        if published or stamp:
            yield url, title, datetime.fromisoformat(published or stamp).replace(tzinfo=timezone.utc), body


def collect_supplement(key, since, until, limit):
    byline = BYLINES[key]
    source = 'iea' if key == 'iea_audio' else key
    if key == 'oxford_energy':
        items, status, _ = read_rows(key, source, byline, oxford_notes(since, until), since, until, limit)
        if items:
            return items, status, False
        rows, note, failed = read_rows(key, source, byline, podcast_notes(key), since, until, limit)
        return rows, f'Libsyn {status}，Apple Podcasts {note}', failed
    stream = posts(key) if key in ACCOUNTS else podcast_notes(key) if key in PODCASTS else newsletter()
    return read_rows(key, source, byline, stream, since, until, limit)


def read_rows(key, source, byline, stream, since, until, limit):
    found, matched, readable, newest, urls = [], 0, 0, '', set()
    now = datetime.now(timezone.utc)
    try:
        for url, title, stamp, body in stream:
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
    except (OSError, HTTPException, ValueError, ET.ParseError, TypeError, AttributeError, KeyError) as exc:
        return [], f'{byline} {reason(exc)}', True
    found.sort(key=lambda item: item['date'], reverse=True)
    note = f'{byline} 链接匹配 {matched}，可读 {readable}，窗口内 {len(found)}'
    if newest:
        note += f'，最近 {newest}'
    return found[:limit], note, not matched or not readable
