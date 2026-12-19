"""Official English-language channels shared by the weekly and daily collectors."""
import html
import re
import time
from dataclasses import dataclass
from datetime import date
from email.utils import parsedate_to_datetime
from functools import lru_cache
from http.client import HTTPException
from urllib.error import HTTPError
from urllib.parse import urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree as ET

AGENT = 'EnergySupplyDemandLab/1.0 (+https://ooexia0.github.io/energy-supply-demand-lab/)'


@dataclass(frozen=True)
class Channel:
    label: str
    publisher: str
    host: str
    paths: tuple[str, ...]
    article: str
    category: str = 'intl-org'


# EIA disallows /rss. Its public article and press directories are separate.
CHANNELS = {
    'eia_today': Channel('EIA Today in Energy', 'U.S. EIA', 'www.eia.gov',
                         ('/todayinenergy/', '/'), r'/todayinenergy/detail\.php\?id=\d+'),
    'eia_press': Channel('EIA press', 'U.S. EIA', 'www.eia.gov',
                         ('/pressroom/releases.php', '/pressroom/'), r'/pressroom/releases/press\d+\.php'),
    'iea': Channel('IEA', 'IEA', 'www.iea.org', ('/news', '/'),
                   r'/(?:news|commentaries)/[a-z0-9-]{8,}/?'),
    'oxford_energy': Channel('牛津能源研究所', 'Oxford Institute for Energy Studies', 'www.oxfordenergy.org',
                             ('/publications/', '/publications/feed/'), r'/publications/[a-z0-9-]{8,}/?', 'intl-media'),
    'ember_energy': Channel('Ember Electricity Insights', 'Ember', 'ember-energy.org',
                            ('/latest-updates/', '/feed/'), r'/latest-(?:updates|insights)/[a-z0-9-]{8,}/?'),
    'ember_insights': Channel('Ember', 'Ember', 'ember-energy.org',
                              ('/latest-insights/', '/'), r'/latest-insights/[a-z0-9-]{8,}/?'),
}


class SourceError(ValueError):
    """Safe diagnostic, never contains remote markup."""


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def _request(url):
    req = Request(url, headers={'User-Agent': AGENT, 'Accept': 'text/html, application/xml, text/plain, */*;q=0.5'})
    with build_opener(NoRedirect).open(req, timeout=14) as resp:
        return resp.read(3_000_000).decode('utf-8-sig', 'replace')


@lru_cache(maxsize=8)
def _rules(host):
    rules = RobotFileParser()
    try:
        body = _request(f'https://{host}/robots.txt')
    except HTTPError as exc:
        if exc.code not in (404, 410):
            raise SourceError(f'robots HTTP {exc.code}') from exc
        body = ''
    if re.search(r'(?i)<(?:html|!doctype)', body):
        raise SourceError('robots 返回验证页')
    rules.parse(body.splitlines())
    # On Python versions using first match, a broad Allow: / must not hide a more specific rule.
    for group in [*rules.entries, rules.default_entry]:
        if group:
            group.rulelines.sort(key=lambda r: len(r.path), reverse=True)
    return rules


def fetch_official(channel, url):
    for _ in range(3):
        parts = urlsplit(url)
        if (parts.scheme != 'https' or parts.netloc != channel.host or parts.path.startswith('/rss')
                or not (parts.path in channel.paths or re.fullmatch(channel.article, parts.path + (
                    '?' + parts.query if parts.query else ''), re.I))):
            raise SourceError('跳转超出授权栏目')
        if not _rules(channel.host).can_fetch(AGENT, url):
            raise SourceError('robots 禁止采集')
        try:
            page = _request(url)
        except HTTPError as exc:
            if exc.code not in (301, 302, 303, 307, 308) or not exc.headers.get('Location'):
                raise
            url = urljoin(url, exc.headers['Location'])
            continue
        if re.search(r'(?i)<title[^>]*>\s*(?:just a moment|access denied|attention required|verify you are human)', page):
            raise SourceError('站点验证页')
        return page
    raise SourceError('重定向过多')


def plain(markup):
    return ' '.join(html.unescape(re.sub(r'(?s)<[^>]*>', ' ', markup)).split())


def visible(markup):
    return re.sub(r'(?is)<(script|style|nav|footer|aside|form|svg)\b[^>]*>.*?</\1>', ' ', markup)


MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split()
MONTH = r'(?:' + '|'.join(MONTHS) + r')[a-z]*\.?'
STAMP = re.compile(rf'\b(?:20\d\d-\d\d-\d\d|{MONTH} \d{{1,2}},? 20\d\d|\d{{1,2}} {MONTH},? 20\d\d)(?!\d)', re.I)


def day_of(value):
    match = STAMP.search(value)
    if not match:
        return ''
    stamp = match[0].lower().replace(',', '')
    try:
        if '-' in stamp:
            return date.fromisoformat(stamp).isoformat()
        a, b, year = stamp.split()
        month, day = (b, a) if a.isdigit() else (a, b)
        return date(int(year), MONTHS.index(month[:3]) + 1, int(day)).isoformat()
    except ValueError:
        return ''


def published(page):
    for tag in re.findall(r'(?is)<meta\b[^>]+>', page):
        if re.search(r'(?i)(?:article:published_time|datePublished|pubdate|publishdate|DC.date.issued)["\']', tag):
            if stamp := day_of(tag):
                return stamp
    if found := re.search(r'(?i)"datePublished"\s*:\s*"([^"]+)"', page):
        return day_of(found[1])
    body = visible(page)
    if tag := re.search(r'(?is)<time\b(?![^>]*(?:updated|modified))[^>]*datetime=[^>]+>', body):
        if stamp := day_of(tag[0]):
            return stamp
    # EIA places a plain-text dateline immediately before/after the article heading.
    if heading := re.search(r'(?is)<h1\b.*?</h1>', body):
        before = plain(body[:heading.start()])[-64:]
        after = plain(body[heading.end():])[:175]
        for value in (before, after):
            if re.search(r'(?i)updated|modified', value):
                continue
            if stamp := day_of(value):
                return stamp
    # Libsyn prints the episode date in its own paragraph.
    for block in re.findall(r'(?is)<p\b[^>]*>(.*?)</p>', body)[:5]:
        if STAMP.fullmatch(plain(block)):
            return day_of(plain(block))
    return ''


def index_entries(channel, base, raw):
    """Return unique official URLs and optional dates. Never promote a list snippet to article text."""
    def links():
        if base.endswith('/feed/'):
            for item in ET.fromstring(raw).iter('item'):
                try:
                    stamp = parsedate_to_datetime(item.findtext('pubDate') or '').date().isoformat()
                except (ValueError, TypeError, OverflowError):
                    stamp = ''
                yield item.findtext('link') or '', plain(item.findtext('title') or ''), stamp
            return
        page = visible(raw)
        for link in re.finditer(r'''(?is)<a\b[^>]*?\bhref\s*=\s*["']([^"']+)["'][^>]*>(.*?)</a>''', page):
            label = plain(link[2])
            stamp = day_of(label) or day_of(link[2])
            if not stamp and channel.host == 'www.eia.gov':
                if '/pressroom/' in base:
                    nearby = page[link.end():link.end()+280].split('<a ')[0]
                else:
                    nearby = page[max(0, link.start()-320):link.start()].split('</a>')[-1]
                stamp = day_of(plain(nearby))
            if not stamp and channel.host == 'sites.libsyn.com':
                nearby = page[link.end():link.end()+420].split('<a ')[0]
                stamp = day_of(plain(nearby))
            title = re.search(r'(?is)<h[1-6]\b[^>]*>(.*?)</h[1-6]>', link[2])
            yield link[1], plain(title[1]) if title else STAMP.sub('', label).strip(), stamp

    rows = {}
    for href, title, stamp in links():
        try:
            parts = urlsplit(urljoin(base, html.unescape(href).strip()))
        except ValueError:
            continue
        if parts.netloc != channel.host or parts.scheme not in ('http', 'https'):
            continue
        path = parts.path
        if path == '/todayinenergy/detail.php':
            path += '?' + parts.query.split('&')[0]
        if not re.fullmatch(channel.article, path, re.I):
            continue
        url = f'https://{channel.host}{path}'
        prior, prior_day = rows.get(url, ('', ''))
        rows[url] = (title if len(title) > len(prior) else prior, stamp or prior_day)
    return [(url, title, day) for url, (title, day) in rows.items()]


def article(page):
    body = visible(page)
    if main := re.search(r'(?is)<(?:article|main)\b[^>]*>(.*?)</(?:article|main)>', body):
        body = main[1]
    title = re.search(r'(?is)<h1\b[^>]*>(.*?)</h1>', body)
    paragraphs = []
    for block in re.findall(r'(?is)<p\b[^>]*>(.*?)</p>', body):
        value = plain(block)
        if (len(value) >= 80 and re.search(r'[.!?]', value) and value not in paragraphs
                and not re.search(r'(?i)cookie|subscribe|newsletter|all rights reserved|sign up|javascript|privacy policy|https?://', value)):
            paragraphs.append(value)
    return plain(title[1]) if title else '', ' '.join(paragraphs)[:6000], published(page)


def reason(exc):
    if isinstance(exc, HTTPError):
        return f'HTTP {exc.code}'
    return str(exc) if isinstance(exc, SourceError) else type(exc).__name__


def collect_channel(key, since, until, limit=20, *, check=False):
    """Get dated first-party texts. A diagnostic may sample an older page but never returns it as news."""
    channel = CHANNELS[key]
    notes, items = [], []
    for path in channel.paths:
        base = f'https://{channel.host}{path}'
        try:
            entries = index_entries(channel, base, fetch_official(channel, base))
            if not entries:
                raise SourceError('目录无可识别原文链接')
        except (OSError, HTTPException, ValueError, ET.ParseError) as exc:
            notes.append(f'{path} {reason(exc)}')
            if (isinstance(exc, HTTPError) and exc.code in (401, 429)) or reason(exc).startswith('robots'):
                break
            continue
        notes.append(f'{path} 目录 {len(entries)}')
        ordered = sorted(entries, key=lambda row: row[2], reverse=True)
        recent = [row for row in ordered if not row[2] or since <= row[2] <= until]
        batch = (recent or ordered)[:1] if check else recent[:limit]
        failed, readable, last_day = [], 0, ''
        for n, (url, label, stamp) in enumerate(batch):
            if n:
                time.sleep(0.5)
            try:
                title, body, day = article(fetch_official(channel, url))
                title = title if len(title) >= 10 else label
                day = day or stamp
                if len(body) < 200 or not 8 <= len(title) <= 350:
                    raise SourceError('标题或正文不足')
                if not day or day > until:
                    raise SourceError('日期缺失或超前')
            except (OSError, HTTPException, ValueError) as exc:
                failed.append(reason(exc))
                if isinstance(exc, HTTPError) and exc.code in (401, 403, 429):
                    break
                continue
            readable += 1
            last_day = max(day, last_day)
            if day >= since:
                items.append(dict(title=title, publisher=channel.publisher, url=url, date=day,
                                  text=body, snippet=body[:320], feed=channel.label, category=channel.category,
                                  english=True, isDirect=True, officialChannel=key))
        notes.append(f'原文可读 {readable}/{len(batch)}，窗口内 {len(items)}' + (f'，样本日期 {last_day}' if last_day else ''))
        if failed:
            notes.append(f'原文异常 {len(failed)}（{failed[0]}）')
        # The JS insights directory can expose only pinned articles even when
        # the publisher's public home page lists newly published analysis.
        if key == 'ember_insights' and path == channel.paths[0] and not items and not failed:
            notes.append('核对首页最新研究')
            continue
        return items, '，'.join(notes), bool(failed)
    return [], '，'.join(notes), True
