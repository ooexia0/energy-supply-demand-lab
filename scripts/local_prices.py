"""Read localized prices from dated public monthly reports and municipal notices."""
import re
from datetime import date, timedelta
from urllib.parse import urljoin, urlparse

from sync_energy import Page, text_page


GUANGZHOU = "https://fgw.gz.gov.cn/ztzl/gzsfzggwzdlyxxgkzl/ys/"
MONITORS = ("https://www.chinaprice.cn/nzsn/index.jhtml",
            "https://www.chinaprice.cn/sydzqk/index.jhtml",
            "https://jgjc.ndrc.gov.cn/sydzqk/index.jhtml",
            "https://jgjc.ndrc.gov.cn/sp/index.jhtml")
PORT_REPORTS = ("https://stock.finance.sina.com.cn/stock/go.php/vReport_List/kind/search/"
                "index.phtml?industry=sw2_410100&t1=33")
ARTICLE_HOSTS = {"fgw.gz.gov.cn", "www.gz.gov.cn", "www.chinaprice.cn", "jgjc.ndrc.gov.cn",
                 "stock.finance.sina.com.cn"}


def article_url(base, href):
    url = urljoin(base, href)
    parts = urlparse(url)
    if parts.scheme in ("http", "https") and parts.hostname in ARTICLE_HOSTS:
        return url
    return ""


def guangzhou_point(html, url):
    body = Page(html).compact
    rule = re.search(r"(?:自|从)(\d{4})年(\d{1,2})月(\d{1,2})日起[，,]"
                     r"[^。；]{0,40}?非居民管道燃气销售最高限价([^。；]{0,100})", body)
    if not rule:
        raise ValueError("广州通知未识别到生效日期与非居民销售限价")
    prices = re.findall(r"(\d+(?:\.\d+)?)元[/／]立方米", rule[4])
    if not prices or len(prices) > 2:
        raise ValueError("广州通知的非居民最高限价表述发生变化")
    effective = date(*(int(n) for n in rule.groups()[:3]))
    return {"period": effective.isoformat(), "value": float(prices[-1]), "url": url}


def guangzhou_price():
    links = Page(text_page(GUANGZHOU)).links
    for href, title in links:
        url = article_url(GUANGZHOU, href)
        if (url and "非居民管道燃气销售价格" in title and "通知" in title
                and all(word not in title for word in ("解读", "意见稿", "征求意见"))):
            return [guangzhou_point(text_page(url), url)]
    raise ValueError("广州发改委栏目未检出定价通知")


def haikou_point(html, url, period):
    page = Page(html)
    year, month = map(int, period.split("-"))
    heading = rf"{year}年0?{month}月36个大中城市其[他它]能源价格行情表"
    if not re.search(heading, page.compact):
        raise ValueError("监测报告未找到目标月份和能源行情表")
    column = None
    unit_checked = False
    for row in page.rows:
        cells = [re.sub(r"\s+", "", cell) for cell in row]
        if not cells:
            continue
        if cells[0] in ("规格等级", "品种名称"):
            column = cells.index("工业用天然气") if "工业用天然气" in cells else None
            unit_checked = False
        elif column is not None and len(cells) > column:
            if cells[0] == "计量单位":
                unit_checked = cells[column].replace("／", "/") == "元/立方米"
            if cells[0] == "海口市" and unit_checked and re.fullmatch(r"\d+(?:\.\d+)?", cells[column]):
                return {"period": period, "value": float(cells[column]), "url": url}
    raise ValueError("监测表中海口市工业用天然气列、单位或数值缺失")


def latest_monitor(index):
    entries = {}
    for href, title in Page(text_page(index)).links:
        match = re.search(r"中国市场价格监测报告\s*(\d{4})[.．](\d{1,2})\s*[-－]\s*3", title)
        url = article_url(index, href)
        if match and url and re.search(r"/\d+\.jhtml(?:\?|$)", url):
            report = date(int(match[1]), int(match[2]), 1)
            entries[report] = url
    if not entries:
        raise ValueError("未发现价格监测月报第三分册链接")
    report = max(entries)
    last_month = (date.today().replace(day=1) - timedelta(days=1)).replace(day=1)
    if report < last_month:
        raise ValueError("目录只列出较早的月报：" + report.strftime("%Y-%m"))
    url = entries[report]
    period = (report - timedelta(days=1)).strftime("%Y-%m")
    return haikou_point(text_page(url), url, period)


def haikou_price():
    errors = []
    for index in MONITORS:
        try:
            return [latest_monitor(index)]
        except (OSError, ValueError) as exc:
            errors.append(str(exc))
    raise ValueError("海口天然气月报未取得：" + " / ".join(errors))


def guangzhou_port_point(html, url):
    body = Page(html).compact
    if "长城证券" not in body:
        raise ValueError("周报发布机构未通过校验")
    match = re.search(r"煤价[：:](\d{4})年(\d{1,2})月(\d{1,2})日[，,][^。]{0,220}?"
                      r"印尼、澳洲、山西省广州港5500[Kk]动力煤库提价分别为"
                      r"[\d,.]+、[\d,.]+、([\d,]+(?:\.\d+)?)元/吨", body)
    if not match:
        raise ValueError("未找到指定产地、热值、交货方式及周度日期")
    day = date(*map(int, match.groups()[:3]))
    return {"period": day.isoformat(), "value": float(match[4].replace(",", "")), "url": url}


def guangzhou_port_price():
    for href, title in Page(text_page(PORT_REPORTS)).links:
        url = article_url(PORT_REPORTS, href)
        if url and "/vReport_Show/" in url and "电力及公用事业行业周报" in title:
            article = text_page(url)
            if "长城证券" in article:
                return [guangzhou_port_point(article, url)]
    raise ValueError("电力行业研报目录未检出长城证券周报")
