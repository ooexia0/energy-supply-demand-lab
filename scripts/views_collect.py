"""Collect stated views on energy and power development and draft them for review.

Sources cover macro energy-power strategy, electricity demand & emerging loads,
power generation installed capacity & mix, electricity markets, and primary
energy markets across official briefings, industry bodies, research institutes,
academics, media commentary and international organisations (see FEEDS). For
every article whose text can be read, DeepSeek extracts explicit judgements:
who made them, what research theme they belong to, what they concluded and a
verbatim quote (plus a Chinese translation for foreign-language quotes). The
script checks that each quote really appears in the article text and writes the
drafts to data/review/views/YYYY-MM-DD.json with status "pending". Nothing is
published here: a reviewer checks each view against the original, sets its
decision to "approved" or "rejected" and runs scripts/publish_views.py.

Environment: DEEPSEEK_API_KEY (required unless --dry-run), DEEPSEEK_MODEL,
DEEPSEEK_BASE_URL. Python 3.10+, standard library only.
"""

import argparse
import json
import os
import re
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin
from urllib.request import Request, urlopen
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
from daily_digest import (BROWSER, CHINA, STYLE, call_deepseek, clean, fetch, gnews,  # noqa: E402
                          normal, parse_feed, resolve_all)

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
VIEWS = DATA / 'views.json'
REVIEW = DATA / 'review' / 'views'

CATEGORIES = {
    'cn-official': '国内官方与行业组织',
    'cn-research': '国内研究机构与报告',
    'cn-media': '国内媒体与专家',
    'intl-org': '国际组织与定期报告',
    'intl-media': '国外媒体、智库与专家',
}
THEMES = [
    '宏观能源电力战略',
    '电力需求与新型负荷',
    '发电装机与电源结构',
    '电力市场与体制机制',
    '一次能源与燃料市场',
]
TOPICS = ['油气与地缘', '煤炭', '电力供需', '新能源与转型', '电力市场与价格', '南方区域']
KINDS = {'forecast': '预测', 'assessment': '形势判断', 'risk': '风险提示', 'advice': '政策建议'}

# (category hint, label, Google News query or RSS URL, English search?)
FEEDS = [
    # 国内官方与行业组织：供需形势、战略规划、装机与电煤保供
    ('cn-official', '国家能源局', '国家能源局 新闻发布会 OR 例行发布会 电力 OR 能源 形势 OR 装机', False),
    ('cn-official', '能源战略规划', '国家能源局 OR 国家发展改革委 "新型能源体系" OR "新型电力系统" OR "能源强国" 规划', False),
    ('cn-official', '中电联供需与装机', '中电联 全社会用电量 OR 电力供需 OR 发电装机 预测 OR 报告', False),
    ('cn-official', '电网企业与南方区域', '国家电网 OR 南方电网 迎峰度冬 OR 迎峰度夏 OR 用电负荷 OR 西电东送 OR 南方五省区', False),
    ('cn-official', '煤炭与核能协会', '中国煤炭工业协会 OR 中国核能行业协会 供需 OR 装机 OR 预测 OR 蓝皮书', False),
    # 国内研究机构、院士与智库：需求预测、装机演变、宏观战略与碳排放双控
    ('cn-research', '电力能源研究机构', '国网能源研究院 OR 电力规划设计总院 OR 南网能源院 OR 中国能源研究会 报告 OR 展望 OR 预测', False),
    ('cn-research', '电力需求与新兴负荷', '"电力需求" OR "全社会用电量" OR "算力用电" OR "终端电气化" OR "虚拟电厂" 预测 OR 十五五', False),
    ('cn-research', '发电装机与电源转型', '"发电装机" OR "电源结构" OR "置信出力" OR "新型储能" OR "煤电转型" 预测 OR 2030', False),
    ('cn-research', '宏观战略与院士观点', '中国电机工程学会 OR 国家气候战略中心 OR 院士 "新型电力系统" OR "碳排放双控" OR "能源转型"', False),
    ('cn-research', '研究报告与蓝皮书', '能源 OR 电力 研究报告 发布 展望 OR 预测 OR 蓝皮书', False),
    # 国内媒体与专家评论
    ('cn-media', '中央媒体评论', '人民日报 OR 新华社 OR 经济日报 OR 求是 能源 OR 电力 OR 新型电网 评论 OR 观察', False),
    ('cn-media', '行业媒体与专家', '中国能源报 OR 中国电力报 专家 OR 院士 电力供需 OR 发电装机 OR 电力市场', False),
    ('cn-media', '市场与燃料观点', '专家 认为 OR 预计 电力市场 OR 现货电价 OR 动力煤 OR LNG', False),
    # 国际组织与定期报告：电力时代、装机展望、油气市场
    ('intl-org', 'IEA检索', 'site:iea.org', True),
    ('intl-org', 'IEA电力与世界能源展望', 'IEA "World Energy Outlook" OR "Electricity" demand OR capacity OR electrification China', True),
    ('intl-org', 'IEA/OPEC/EIA油气月报', 'IEA OR OPEC OR EIA forecast oil OR LNG OR electricity demand 2027', True),
    ('intl-org', 'IRENA/Ember/World Bank', 'IRENA OR Ember OR "World Bank" OR IEF electricity OR renewable capacity outlook report', True),
    ('intl-org', 'EIA press', 'https://www.eia.gov/rss/press_rss.xml', True),
    ('intl-org', 'EIA Today in Energy', 'https://www.eia.gov/rss/todayinenergy.xml', True),
    # 国外媒体、投行与智库
    ('intl-media', 'Reuters columns', 'Reuters column oil OR LNG OR power OR electricity grid', True),
    ('intl-media', 'FT/Bloomberg/BNEF', '"Financial Times" OR Bloomberg OR BloombergNEF electricity demand OR power capacity OR energy outlook', True),
    ('intl-media', 'Think tanks & banks', '"Oxford Institute for Energy Studies" OR "Goldman Sachs" OR "Wood Mackenzie" OR IEEFA oil OR LNG OR power forecast', True),
    ('intl-media', 'Carbon Brief', 'https://www.carbonbrief.org/feed/', True),
    ('intl-media', 'Rigzone', 'https://www.rigzone.com/news/rss/rigzone_latest.aspx', True),
    ('intl-media', 'Energy Monitor', 'https://www.energymonitor.ai/feed/', True),
    ('intl-media', '牛津能源研究所', 'https://www.oxfordenergy.org/publications/feed/', True),
]

# Publisher pages without a usable feed: (category, label, list page, article link pattern, English?)
LISTS = [
    ('cn-official', '国家能源局', 'https://www.nea.gov.cn/xwzx/', r'/(20\d{6})/[0-9a-f]{32}/c\.html', False),
    ('cn-official', '国家发展改革委', 'https://www.ndrc.gov.cn/xwdt/xwfb/', r't(20\d{6})_\d+\.html$', False),
    ('cn-media', '中国电力新闻网', 'https://www.cpnn.com.cn/', r'/t(20\d{6})_\d+\.html$', False),
    ('cn-media', '中国电力网', 'http://www.chinapower.com.cn/', r'/(?:xw|zx|dl|gd|sj)[\w/]*/(20\d{6})/\d+\.html', False),
    ('cn-media', '新华网能源', 'http://www.news.cn/energy/', r'/(20\d{6})/[0-9a-f]{32}/c\.html$', False),
    ('cn-media', '中国经济网能源', 'http://www.ce.cn/cysc/ny/', r'/t(20\d{6})_\d+\.shtml$', False),
    ('intl-org', 'IEA', 'https://www.iea.org/news', r'^/(?:news|commentaries)/[a-z0-9-]{12,}$', True),
    ('intl-org', 'Ember', 'https://ember-energy.org/latest-insights/', r'/latest-insights/[a-z0-9-]{12,}/?$', True),
]


def feed_url(query, english, days):
    return query if query.startswith('http') else gnews(f'{query} when:{days}d', english)


def infer_theme(topics, text=''):
    """Fallback mapping from topics/keywords to the 5 research dimensions."""
    blob = ' '.join(topics or []) + ' ' + (text or '')
    if re.search(r'能源强国|新型能源体系|碳排放双控|异步互联|三步走|零碳电力系统|十五五.*规划', blob):
        return '宏观能源电力战略'
    if re.search(r'装机|核电|光伏|风电|抽水蓄能|新型储能|置信出力|煤电.*转型', blob):
        return '发电装机与电源结构'
    if re.search(r'用电量|电力需求|最大负荷|尖峰负荷|算力|数据中心|充换电|电气化率|制冷', blob):
        return '电力需求与新型负荷'
    if '电力市场与价格' in (topics or []) or re.search(r'现货市场|电力市场|电价|绿证|接网', blob):
        return '电力市场与体制机制'
    if any(t in (topics or []) for t in ('油气与地缘', '煤炭')):
        return '一次能源与燃料市场'
    if '新能源与转型' in (topics or []):
        return '发电装机与电源结构'
    return '电力需求与新型负荷'


# ---- collection ----

def seen_keys(today):
    """Titles and URLs already published or drafted, so a view is not drafted twice."""
    titles, urls = set(), set()
    if VIEWS.exists():
        for view in json.loads(VIEWS.read_text(encoding='utf-8-sig')).get('views', []):
            titles.add(normal(view.get('source', {}).get('title', '')))
            urls.add(view.get('source', {}).get('url', ''))
    for path in sorted(REVIEW.glob('*.json'))[-10:]:
        if path.stem == today:
            continue
        draft = json.loads(path.read_text(encoding='utf-8'))
        for c in draft.get('candidates', []):
            titles.add(normal(c.get('title', '')))
            urls.add(c.get('url', ''))
    titles.discard('')
    urls.discard('')
    return titles, urls


def collect(now, days, per_feed):
    since = now - timedelta(days=days)
    found, errors = [], []
    for category, label, query, english in FEEDS:
        url = feed_url(query, english, days)
        for attempt in range(2):
            try:
                items = parse_feed(label, fetch(url), since)[:per_feed]
                for item in items:
                    item['category'] = category
                    item['english'] = english
                found += items
                break
            except (HTTPError, URLError, TimeoutError, ET.ParseError, OSError) as error:
                if attempt:
                    errors.append(f'{label}: {error}')
                time.sleep(2)
        time.sleep(0.5)
    cutoff = since.strftime('%Y-%m-%d')
    for category, label, url, pattern, english in LISTS:
        try:
            page = get_page(url)
        except (HTTPError, URLError, TimeoutError, OSError) as error:
            errors.append(f'{label}: {error}')
            continue
        links, kept = set(), 0
        for href, text in re.findall(r'(?is)<a[^>]+href=["\']([^"\']+)["\'][^>]*>(.*?)</a>', page):
            title = re.sub(r'^(News|Commentary|Press release|Report)\s+', '', clean(text))
            match, full = re.search(pattern, href), urljoin(url, href)
            if not match or len(title) < 8 or full in links:
                continue
            links.add(full)
            stamp = ''.join(g for g in match.groups() if g)
            date = f'{stamp[:4]}-{stamp[4:6]}-{stamp[6:]}' if stamp else ''
            if date and date < cutoff:
                continue
            found.append({'title': title, 'publisher': label, 'date': date, 'url': full, 'feed': label,
                          'snippet': '', 'category': category, 'english': english})
            kept += 1
            if kept >= per_feed:
                break
    unique, keys = [], set()
    for item in sorted(found, key=lambda i: i['date'] or '9999', reverse=True):
        key = normal(item['title'])
        if key and key not in keys:
            keys.add(key)
            unique.append(item)
    return unique, errors


ENERGY = re.compile(
    r'能源|电力|电网|用电|发电|装机|负荷|算力|电气化|电价|煤|石油|原油|油价|天然气|LNG|新能源|光伏|风电|核电|水电|储能|虚拟电厂|碳排放|双碳|减排|'
    r'oil|crude|\bgas\b|power|electric|energy|coal|solar|wind|grid|nuclear|renewable|storage|emission|OPEC',
    re.I,
)
NOISE = re.compile(
    r'sign in|sign up|subscribe|newsletter|cookie|javascript|skip to|view all|log in|all rights reserved|you are connecting|'
    r'版权所有|责任编辑|免责声明|扫一扫|分享到|查看余下全文|当前位置|https?://',
    re.I,
)


def get_page(url, limit=2_000_000):
    """Fetch a page and decode it, honouring GBK/GB2312 pages."""
    response = urlopen(Request(url, headers={'User-Agent': BROWSER}), timeout=20)
    raw = response.read(limit)
    charset = response.headers.get_content_charset() or ''
    if not charset:
        meta = re.search(rb'charset=["\']?([\w-]+)', raw[:3000])
        charset = meta.group(1).decode() if meta else 'utf-8'
    try:
        return raw.decode('gb18030' if charset.lower() in ('gb2312', 'gbk') else charset, 'replace')
    except LookupError:
        return raw.decode('utf-8', 'replace')


def page_text(url, limit=6000):
    """Article paragraphs without navigation, sign-up prompts or footers."""
    response = urlopen(Request(url, headers={'User-Agent': BROWSER}), timeout=20)
    raw = response.read(2_000_000)
    charset = response.headers.get_content_charset() or ''
    if not charset:
        meta = re.search(rb'charset=["\']?([\w-]+)', raw[:3000])
        charset = meta.group(1).decode() if meta else 'utf-8'
    try:
        page = raw.decode('gb18030' if charset.lower() in ('gb2312', 'gbk') else charset, 'replace')
    except LookupError:
        page = raw.decode('utf-8', 'replace')
    found = (re.search(r'(?is)(?:article:published_time|datePublished|pubdate|publishdate)["\']?\s*(?:content=|:)\s*["\']?(20\d{2}-\d{2}-\d{2})', page)
             or re.search(r'(?is)<time[^>]+datetime=["\'](20\d{2}-\d{2}-\d{2})', page))
    published = found.group(1) if found else ''
    best = ''
    for strip in ('script|style|nav|footer|header|aside|form', 'script|style|nav|footer|aside'):
        cleaned = re.sub(rf'(?is)<({strip})[^>]*>.*?</\1>', ' ', page)
        text = ' '.join(keep_paragraphs(re.findall(r'(?is)<p[^>]*>(.*?)</p>', focus(cleaned))))
        if len(text) >= 200:
            return text[:limit], published
        best = max(best, text, key=len)
    box = re.search(r'(?is)<div[^>]+class=["\'][^"\']*(?:TRS_Editor|article-content|article_con|detail|zw|content)[^"\']*["\'][^>]*>(.*)', page)
    if box:
        body = re.sub(r'(?is)<(script|style)[^>]*>.*?</\1>', ' ', box.group(1)[:60000])
        text = ' '.join(keep_paragraphs(re.split(r'(?i)</div>|<br\s*/?>|</p>', body)))
        best = max(best, text, key=len)
    return best[:limit], published


def focus(page):
    """Narrow to the <article> or <main> block when it holds the body."""
    for tag in ('article', 'main'):
        block = re.search(rf'(?is)<{tag}[^>]*>(.*)</{tag}>', page)
        if block and len(block.group(1)) > 2000:
            return block.group(1)
    return page


def keep_paragraphs(chunks):
    kept = []
    for p in (clean(x) for x in chunks):
        latin = sum(ch.isascii() for ch in p) > 0.7 * max(len(p), 1)
        sentence = re.search(r'[.!?;:]\s|[.!?\"”’)]$', p) if latin else re.search(r'[。！？；：]', p)
        if len(p) >= (80 if latin else 25) and sentence and not NOISE.search(p) and p not in kept:
            kept.append(p)
    return kept


def read_article(candidate):
    """Attach a longer excerpt: quotes are checked against this text."""
    if 'news.google.com' in candidate['url']:
        candidate.setdefault('enrichError', 'link not resolved')
        return candidate
    try:
        candidate['text'], published = page_text(candidate['url'])
        if published and not candidate.get('date'):
            candidate['date'] = published
    except Exception as error:  # noqa: BLE001
        candidate['enrichError'] = str(error)[:120]
    head = candidate['title'] + ' ' + candidate.get('text', '')[:1500]
    candidate['relevant'] = bool(ENERGY.search(head))
    return candidate


def squash(text):
    """Normalise text for quote matching: drop spaces, quotes and punctuation width differences."""
    text = (text or '').lower()
    text = text.translate(str.maketrans('，。；：！？（）“”‘’', ',.;:!?()""\'\''))
    return re.sub(r'[\s"\'`]+', '', text)


def quote_check(quote, text):
    """Return 'exact', 'spliced' (parts joined by ellipses, all present in order) or 'missing'."""
    q, t = squash(quote), squash(text)
    if len(q) < 8 or not t:
        return 'missing'
    if q in t:
        return 'exact'
    parts = [p for p in re.split(r'\.{2,}|…+', q) if len(p) >= 6]
    if len(parts) < 2:
        return 'missing'
    pos = 0
    for p in parts:
        pos = t.find(p, pos)
        if pos < 0:
            return 'missing'
        pos += len(p)
    return 'spliced'


# ---- extraction ----

def system_prompt():
    style = STYLE.read_text(encoding='utf-8') if STYLE.exists() else ''
    return (
        '你是能源电力研究平台的观点编辑。从给定文章正文中抽取围绕“宏观能源电力战略、电力需求与新型负荷、发电装机与电源结构、'
        '电力市场与体制机制、一次能源与燃料市场”五大维度的明确判断，供研究员核对后收录。\n'
        '收录标准：必须是明确机构或署名个人作出的判断、预测、风险提示或政策建议（拒绝“业内”“机构研报”等匿名主体，拒绝非能源电力行业的泛商业宣传）；'
        '单纯报道事实、数据或政策条文的不收；记者自己的叙述不收，评论员署名文章可收；同一篇文章最多抽取3条。\n'
        '引语 quote 必须从正文逐字复制一段连续原文（中文15–120字，英文一到两句），不得改写、拼接或加省略号。\n'
        '若 quote 为英文或其他外文，必须同时在 quoteZh 给出准确平实的中文译文；中文引语则 quoteZh 设为空字符串。\n'
        '媒体转述他人观点时，speaker 写原发言人或机构，relay 写转述媒体。外文观点的 judgement 用中文转述。\n'
        'theme 必须从 ' + json.dumps(THEMES, ensure_ascii=False) + ' 中选最贴切的一项。\n'
        'category 取值：' + json.dumps(CATEGORIES, ensure_ascii=False) + '，按发言主体而不是刊登媒体判断。\n'
        'kind 取值：' + json.dumps(KINDS, ensure_ascii=False) + '。topics 从 ' + json.dumps(TOPICS, ensure_ascii=False) + ' 中选1–2个。\n'
        '预测类若有数值，填 metric：{"name":指标,"value":数值或区间文字（不要重复写unit里的单位）,"unit":单位,"period":时间范围}，否则为 null。\n'
        'judgement 是一句话判断，不超过60字，先说结论；措辞平实，严禁使用“赋能、抓手、助力、打造、聚焦、压舱石”等词。约束力弱的表述（力争、预计、可能）保留原有分寸。\n'
        '只输出 JSON：{"views":[{"sourceId","theme","speaker","speakerRole","relay","category","kind","topics","judgement","quote","quoteZh","metric","reviewNote"}],"skipped":"简述未收录的原因"}。\n'
        '没有符合标准的观点时 views 为空数组。\n\n写作规范摘要：\n' + style[:2500]
    )


def extract(batch, key, model, base):
    payload = [{k: c.get(k, '') for k in ('id', 'title', 'publisher', 'date', 'category', 'text')} for c in batch]
    messages = [{'role': 'system', 'content': system_prompt()},
                {'role': 'user', 'content': '请从以下文章中抽取观点：\n' + json.dumps(payload, ensure_ascii=False)}]
    result, usage = call_deepseek(key, model, base, messages)
    return result, usage


def build_views(result, by_id):
    views = []
    for raw in result.get('views', []) or []:
        c = by_id.get(raw.get('sourceId'))
        quote, judgement = str(raw.get('quote') or '').strip(), str(raw.get('judgement') or '').strip()
        speaker = str(raw.get('speaker') or '').strip()
        if not c or not quote or not judgement or not speaker or speaker in ('业内', '业内人士', '机构研报', '市场人士'):
            continue
        check = quote_check(quote, c.get('text', ''))
        category = raw.get('category') if raw.get('category') in CATEGORIES else c['category']
        topics = [t for t in raw.get('topics', []) if t in TOPICS][:2]
        theme = raw.get('theme') if raw.get('theme') in THEMES else infer_theme(topics, judgement + ' ' + quote)
        metric = raw.get('metric') if isinstance(raw.get('metric'), dict) and raw['metric'].get('name') else None
        views.append({
            'id': '', 'decision': 'pending',
            'theme': theme,
            'speaker': speaker, 'speakerRole': str(raw.get('speakerRole') or '').strip(),
            'relay': str(raw.get('relay') or '').strip(),
            'category': category, 'kind': raw.get('kind') if raw.get('kind') in KINDS else 'assessment',
            'topics': topics,
            'judgement': judgement, 'quote': quote,
            'quoteZh': str(raw.get('quoteZh') or '').strip(),
            'quoteCheck': check, 'metric': metric,
            'lengthWarning': len(judgement) > 60,
            'reviewNote': str(raw.get('reviewNote') or '').strip(),
            'source': {k: c.get(k, '') for k in ('title', 'publisher', 'date', 'url')},
            'sourceId': c['id'],
        })
    return views


# ---- main ----

def run_batches(readable, key, model, base, size, workers):
    by_id = {c['id']: c for c in readable}
    batches = [readable[i:i + size] for i in range(0, len(readable), size)]
    views, skipped, failures, usage = [], [], [], {}

    def one(batch):
        try:
            return extract(batch, key, model, base), None
        except RuntimeError as error:
            return None, str(error)

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for outcome, error in pool.map(one, batches):
            if error:
                failures.append(error[:300])
                continue
            result, used = outcome
            views += build_views(result, by_id)
            if result.get('skipped'):
                skipped.append(str(result['skipped'])[:300])
            for k, v in (used or {}).items():
                if isinstance(v, (int, float)):
                    usage[k] = usage.get(k, 0) + v
    return views, skipped, failures, usage


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument('--days', type=int, default=2, help='look-back window in days')
    parser.add_argument('--per-feed', type=int, default=12, help='items kept from each feed')
    parser.add_argument('--limit', type=int, default=60, help='maximum new articles per run')
    parser.add_argument('--batch', type=int, default=5, help='articles per model request')
    parser.add_argument('--workers', type=int, default=3)
    parser.add_argument('--name', default='', help='draft file name, defaults to today')
    parser.add_argument('--dry-run', action='store_true', help='collect and read articles without calling the model')
    args = parser.parse_args()

    now = datetime.now(CHINA)
    name = args.name or now.strftime('%Y-%m-%d')
    target = REVIEW / f'{name}.json'
    if target.exists() and json.loads(target.read_text(encoding='utf-8')).get('status') != 'pending':
        print(f'{target.name} has already been reviewed; leaving it unchanged.')
        return
    key = os.environ.get('DEEPSEEK_API_KEY', '').strip()
    if not key and not args.dry_run:
        print('DEEPSEEK_API_KEY is not set; skipping the views draft.')
        return

    collected, errors = collect(now, args.days, args.per_feed)
    titles, urls = seen_keys(name)
    candidates = [c for c in collected if normal(c['title']) not in titles and c['url'] not in urls][:args.limit]
    resolve_all(candidates)
    candidates = [c for c in candidates if c['url'] not in urls]
    with ThreadPoolExecutor(max_workers=8) as pool:
        candidates = list(pool.map(read_article, candidates))
    for n, c in enumerate(candidates, 1):
        c['id'] = f'a{n}'
    cutoff = (now - timedelta(days=args.days)).strftime('%Y-%m-%d')
    readable = [c for c in candidates if len(c.get('text', '')) >= 200 and c.get('relevant') and c.get('date', '')[:10] >= cutoff]
    by_category = {}
    for c in readable:
        by_category[c['category']] = by_category.get(c['category'], 0) + 1
    print(f'{len(collected)} items collected, {len(candidates)} new, {len(readable)} with readable text; by category {by_category}.')
    for error in errors:
        print('feed warning:', error)
    if args.dry_run:
        sample = [{k: c.get(k) for k in ('category', 'title', 'publisher', 'url', 'enrichError', 'relevant')} | {'text': (c.get('text') or '')[:160]}
                  for c in candidates[:8]]
        print(json.dumps(sample, ensure_ascii=False, indent=1))
        return
    if not readable:
        print('No readable new articles; no draft written.')
        return

    model = os.environ.get('DEEPSEEK_MODEL', '').strip() or 'deepseek-flash'
    base = os.environ.get('DEEPSEEK_BASE_URL', '').strip() or 'https://api.deepseek.com'
    views, skipped, failures, usage = run_batches(readable, key, model, base, args.batch, args.workers)
    for n, view in enumerate(views, 1):
        view['id'] = f'{name}-{n:03d}'
    REVIEW.mkdir(parents=True, exist_ok=True)
    draft = {
        'schemaVersion': 1, 'date': name, 'status': 'pending',
        'generatedAt': now.isoformat(timespec='seconds'), 'model': model, 'usage': usage,
        'window': {'days': args.days, 'byCategory': by_category},
        'process': '大模型抽取起草，核对原文后发布',
        'reviewChecklist': [
            '逐条打开来源，核对发言主体、职务、研究维度（theme）、引语和数值与原文一致',
            'quoteCheck 不是 exact 的条目，必须在原文中找到连续引语替换，找不到则 rejected',
            '外文引语须核对 quoteZh 中文译文准确无误；删去只是转述事实、没有判断的条目',
            '聚合链接换成原始报道链接；每条 decision 改为 approved 或 rejected',
            '全部处理后将 status 改为 approved，再运行 python scripts/publish_views.py',
        ],
        'views': views, 'skipped': skipped, 'modelFailures': failures, 'feedWarnings': errors,
        'candidates': [{k: c.get(k, '') for k in ('id', 'category', 'title', 'publisher', 'date', 'url', 'aggregatorUrl', 'enrichError', 'text')}
                       for c in candidates],
    }
    target.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
    exact = sum(v['quoteCheck'] == 'exact' for v in views)
    print(f'Draft with {len(views)} views ({exact} quotes found verbatim) written to {target.relative_to(ROOT)} for review.')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        print('Views draft failed:', error, file=sys.stderr)
