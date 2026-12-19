"""Offline checks for automatic admissions only. Human-reviewed imports have a separate contract."""
from __future__ import annotations

import hashlib
import json
import re
from datetime import datetime
from urllib.parse import parse_qsl, urlencode, urlsplit

from policy_notes import signatories, source_text, squeeze
from publish_digest import CHINA, as_date, available_by, valid_pub_url
from views_collect import quote_check, squash
from institutional_feeds import original_item


# Publisher, not speaker/relay. Unknown pairs stay in review; neither a suffix in
# the URL path nor a label supplied by an extraction model is proof of origin.
_PUBLISHERS = {
    'nea.gov.cn': '国家能源局|国家能源局政府信息公开|国家能源局综合司',
    'ndrc.gov.cn': '国家发展改革委|国家发展改革委办公厅|国家发改委|国家发展和改革委员会',
    'www.gov.cn': '国务院|国务院办公厅|中国政府网',
    'mee.gov.cn': '生态环境部', 'miit.gov.cn': '工业和信息化部', 'mof.gov.cn': '财政部',
    'stats.gov.cn': '国家统计局', 'sasac.gov.cn': '国有资产监督管理委员会|国务院国资委',
    'chinamine-safety.gov.cn': '国家矿山安全监察局', 'npc.gov.cn': '全国人大常委会|中国人大网',
    'cec.org.cn': '中国电力企业联合会|中电联', 'sgcc.com.cn': '国家电网|国家电网有限公司',
    'csg.cn': '南方电网|中国南方电网有限责任公司',
    'cpnn.com.cn': '中国电力报|中国电力报（中能传媒）|中国电力新闻网|中国能源新闻网',
    'chinapower.com.cn': '中国电力网', 'paper.people.com.cn': '中国能源报|人民日报',
    'people.com.cn': '人民网', 'news.cn': '新华网|新华网能源|新华社', 'xinhuanet.com': '新华网|新华社|经济参考报',
    'ce.cn': '中国经济网能源|中国经济网|经济日报', 'chinanews.com.cn': '中国新闻网|中国新闻社',
    '21jingji.com': '21财经|21世纪经济报道', 'stdaily.com': '中国科技网|科技日报',
    'yicai.com': '第一财经', 'cls.cn': '财联社', 'dahecube.com': '大河财立方', 'stockstar.com': '证券之星',
    'solarbe.com': '碳索储能网|碳索氢能网', 'sxcoal.com': '中国煤炭资源网', 'cyol.com': '中青在线',
    'caixin.com': '财新|财新网', 'bjnews.com.cn': '新京报', 'bastillepost.com': '巴士的報', 'tvb.com': 'TVB',
    'iea.org': 'IEA|国际能源署|International Energy Agency|IEA - International Energy Agency',
    'eia.gov': '美国能源信息署|EIA|U.S. EIA|EIA Today in Energy',
    'ieefa.org': 'Institute for Energy Economics and Financial Analysis (IEEFA)|IEEFA',
    'renewable-ei.org': '自然エネルギー財団', 'pv-magazine-china.com': 'pv magazine China',
    'ember-energy.org': 'Ember', 'oxfordenergy.org': 'Oxford Institute for Energy Studies',
    'openai.com': 'OpenAI', 'research.google': 'Google AI', 'blog.google': 'Google AI',
    'microsoft.com': 'Microsoft Research', 'nvidia.com': 'NVIDIA', 'arxiv.org': 'arXiv (AI & Power Infrastructure)',
    'rigzone.com': 'Rigzone', 'carbonbrief.org': 'Carbon Brief', 'energymonitor.ai': 'Energy Monitor',
    'datacenterknowledge.com': 'Data Center Knowledge', 'icis.com': 'ICIS', 'solarquarter.com': 'SolarQuarter',
    'datacenters.economictimes.indiatimes.com': 'ET Datacenters', 'centredaily.com': 'Centre Daily Times',
    'heygotrade.com': 'Gotrade', 'okenergytoday.com': 'Oklahoma Energy Today', 'energyintel.com': 'Energy Intelligence',
    'energynewsbeat.co': 'Energy News Beat', 'globaloilshock.com': 'globaloilshock.com', 'coinpaper.com': 'Coinpaper',
    'boereport.com': 'BOE Report', 'ogj.com': 'Oil & Gas Journal', 'cwibc.co.id': 'cwibc.co.id',
    'reuters.com': 'Reuters|路透社', 'bloomberg.com': 'Bloomberg|Bloomberg.com|彭博社', 'cnbc.com': 'CNBC',
    'wanaen.com': 'WANA News Agency', 'azernews.az': 'AzerNews', 'anews.com.tr': 'A News', 'rudaw.net': 'Rudaw',
    'aa.com.tr': 'Anadolu Ajansı', 'ukrmedia.news': 'UkrMedia News', 'briefs.co': 'Briefs Finance',
    'energyconnects.com': 'Energy Connects', 'communityimpact.com': 'Community Impact',
}
_DOMAINS = {}
for _domain, _aliases in _PUBLISHERS.items():
    for _alias in _aliases.split('|'):
        _DOMAINS.setdefault(_alias.casefold(), set()).add(_domain)


def text(value):
    return value.strip() if isinstance(value, str) else ''


def article_key(url):
    """Keep article query identifiers, ignore fragments, trackers and transport differences."""
    if not valid_pub_url(url) or re.search(r'[\x00-\x1f\x7f]', url):
        return ''
    parsed = urlsplit(url)
    if parsed.port not in (None, 443 if parsed.scheme == 'https' else 80):
        return ''
    host = parsed.hostname.lower().rstrip('.')
    if not re.fullmatch(r'(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}', host):
        return ''
    query = sorted((k, v) for k, v in parse_qsl(parsed.query, keep_blank_values=True)
                   if not k.lower().startswith('utm_') and k.lower() not in ('gclid', 'fbclid', 'rss'))
    path = parsed.path.rstrip('/')
    if not path and not query:
        return ''
    return host.removeprefix('www.') + path + ('?' + urlencode(query) if query else '')


def primary(url, publisher):
    name = text(publisher).strip('《》').casefold()
    if not name or not valid_pub_url(url, name) or not article_key(url):
        return False
    info = urlsplit(url)
    host = info.hostname.lower().rstrip('.')
    if name == '中国能源报' and not info.path.startswith('/zgnyb/'):
        return False
    if re.fullmatch(r'国家能源局[\u4e00-\u9fff]{2,5}监管[局办]', name):
        name = '国家能源局'
    return any(host == d or (not d.startswith('www.') and host.endswith('.' + d)) for d in _DOMAINS.get(name, ()))


def current(row, cutoff, now):
    """Reject explicit holds and invalid or later dates, including intraday release stamps."""
    if not isinstance(row, dict) or any(row.get(k) for k in ('drop', 'quarantineReason', 'quarantined', 'rejected', 'withdrawn', 'isolated')):
        return False
    if any(text(row.get(k)).casefold() in {'rejected', 'reject', 'quarantined', 'withdrawn', 'blocked', 'isolated', 'dropped', 'hold'}
           for k in ('status', 'decision', 'reviewStatus')):
        return False
    try:
        if not available_by(row, cutoff):
            return False
        for field in ('date', 'issuedDate', 'checkedAt', 'publishedAt', 'generatedAt', 'updatedAt', 'availableAt', 'releasedAt'):
            if field not in row or (field == 'issuedDate' and row[field] is None):
                continue
            day = as_date(row[field])
            if not day or day > cutoff:
                return False
            if day == now.date():
                stamp = datetime.fromisoformat(row[field].replace('Z', '+00:00'))
                if (stamp if stamp.tzinfo else stamp.replace(tzinfo=CHINA)) > now:
                    return False
    except (ValueError, OverflowError):
        return False
    return True


def pending(draft, now):
    if (not isinstance(draft, dict) or draft.get('status') != 'pending' or draft.get('publishedAt')
            or draft.get('autoPublication') or draft.get('decision') not in (None, '', 'pending')):
        return False
    return current(draft, now.date(), now)


def matching_article(source, candidate, cutoff, now):
    return (current(candidate, cutoff, now) and all(text(source.get(k)) == text(candidate.get(k))
            for k in ('url', 'publisher', 'title', 'date')))


def exact_view(view, candidates, cutoff, now):
    source = view.get('source')
    if (view.get('quoteCheck') != 'exact' or not current(source, cutoff, now)
            or not all(text(source.get(k)) for k in ('url', 'title', 'publisher', 'date'))
            or not valid_pub_url(source.get('url'), source.get('publisher')) or not article_key(source['url'])):
        return False
    source_id = text(view.get('sourceId'))
    matches = [c for c in candidates if isinstance(c, dict) and c.get('id') == source_id]
    return (bool(source_id) and len(matches) == 1 and matching_article(source, matches[0], cutoff, now)
            and (original_item(source, matches[0]) if matches[0].get('institutionalFeed')
                 else primary(source['url'], source['publisher']))
            and quote_check(text(view.get('quote')), text(matches[0].get('text'))) == 'exact')


def policy_sections(item, draft, doc, now):
    """Match the catalog, draft and local official copy; never concatenate unrelated attachments."""
    url = item.get('url')
    issuer = text(item.get('issuer'))
    publisher = text(item.get('sourceName')) or issuer.split('、')[0]
    if (not current(item, now.date(), now) or not current(doc, now.date(), now)
            or item.get('reviewStatus') != 'pending' or not text(item.get('date'))
            or not issuer or not primary(url, publisher) or not urlsplit(url).hostname.endswith('.gov.cn')
            or not text(item.get('title')) or text(draft.get('title')) != text(item.get('title'))
            or not (draft.get('url') == url == doc.get('url')) or doc.get('pageVerified', True) is not True
            or doc.get('status') not in (None, 'full') or (doc.get('id') and doc['id'] != item['id'])):
        return []
    if issuer == '发文机关待复核':
        names = signatories(doc, text(item.get('number')))
        if not names or names != draft.get('issuers'):
            return []
    else:
        names = issuer.split('、')
    if not any(primary(url, re.sub(r'等.*部门$', '', name)) for name in names):
        return []
    sections = [doc]
    for a in doc.get('attachments') or []:
        if (current(a, now.date(), now) and not a.get('alternateFor') and primary(a.get('url'), publisher)):
            sections.append(a)
    return [squeeze(source_text({'paragraphs': [p for p in part['paragraphs'] if isinstance(p, str)]})[0])
            for part in sections if isinstance(part.get('paragraphs'), list)]


def verified_highlights(draft, sections, now):
    accepted, quotes, texts = [], set(), set()
    for i, h in enumerate(draft.get('highlights') or []):
        if not current(h, now.date(), now) or h.get('quoteFound') is not True:
            continue
        value, quote = text(h.get('text')), squeeze(text(h.get('quote')))
        qkey = squash(quote).strip('.,;:!?')
        tkey = squash(value).strip('.,;:!?')
        if not qkey or not tkey or len(value) > 110 or qkey in quotes or tkey in texts:
            continue
        if any(quote in part for part in sections):
            accepted.append(i)
            quotes.add(qkey)
            texts.add(tkey)
    return accepted


def complete_analysis(analysis):
    if not isinstance(analysis, dict):
        return False
    targets, expressions = analysis.get('targets'), analysis.get('newExpressions')
    return (isinstance(targets, list) and bool(targets) and all(text(x) for x in targets)
            and isinstance(expressions, list) and bool(expressions)
            and all((text(x.get('term')) and text(x.get('note'))) if isinstance(x, dict) else text(x) for x in expressions)
            and all(text(analysis.get(k)) for k in ('macro', 'micro', 'supplyDemandImpact')))


def fingerprint(row):
    return hashlib.sha256(json.dumps(row, sort_keys=True, ensure_ascii=False, separators=(',', ':')).encode()).hexdigest()


def receipt(row, now, **extra):
    return {'publishedAt': now.isoformat(timespec='seconds'), 'sha256': fingerprint(row), **extra}


def mark_batch(draft, complete, now):
    # "partial" keeps both the rejected evidence and any undecided rows safe from recollection.
    draft['status'] = 'published' if complete else 'partial'
    if complete:
        draft['publishedAt'] = now.isoformat(timespec='seconds')
