"""Collect the complete official article and its formal attachments for each policy."""
import argparse
import hashlib
import io
import json
import os
import re
import shutil
import subprocess
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import unquote, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener
from xml.etree import ElementTree

from bs4 import BeautifulSoup, Comment, NavigableString, Tag

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "policies.json"
INDEX = ROOT / "data" / "policy-text" / "index.json"
FILES = ROOT / "assets" / "policies"
FORMATS = {"pdf", "doc", "docx", "wps", "ofd", "xls", "xlsx"}
BLOCKS = {"p", "div", "h1", "h2", "h3", "h4", "h5", "li", "section", "article",
          "header", "main", "tr", "center", "dl", "dd", "dt", "blockquote", "pre"}
SELECTORS = (".TRS_Editor", ".trs_editor", "#UCAP-CONTENT", ".pages_content", "#Zoom",
             "#zoom", "#detail", "#articleContent", ".article-content", ".article_content",
             ".art_content", ".bjj", ".article_con", ".detail_con", ".contentMain",
             ".zwxl-article", ".text_con", ".textContent", "article")
END = re.compile(r"^(?:相关政策与解读|相关链接|相关解读|相关文章|相关报道|附件下载：?$|打印本页|关闭窗口|"
                 r"扫一扫在手机打开当前页|网站地图|联系我们|网站声明|责任编辑[：:]|编辑[：:]|排行榜|"
                 r"主办[：:]|版权所有|分享[到：:]|返回顶部|浏览次数[：:]|字号[：:])")
READER_AIDS = re.compile(r"答记者问|政策解读|图解|一图读懂|媒体报道|新闻发布会")
NOTICE = re.compile(r"现印发|印发给你们|印发你们|请遵照执行|现予发布|现予公布|请认真贯彻执行")
EXT = re.compile(r"\.(pdf|docx?|wps|ofd|xlsx?)(?:$|[?#])", re.I)
CHINA = timezone(timedelta(hours=8))


def official(raw, base):
    url = urljoin(base, str(raw or "").strip())
    host = urlsplit(url)
    if (host.scheme not in {"http", "https"} or not host.hostname or
            not (host.hostname == "gov.cn" or host.hostname.endswith(".gov.cn")) or
            host.username or host.password or host.port):
        raise ValueError("不是公开的官方政策地址")
    return url


class OfficialRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, official(newurl, req.full_url))


def download(url, limit, referer=None):
    headers = {"User-Agent": "Mozilla/5.0 (compatible; EnergySupplyDemandLab/1.0)",
               "Accept": "*/*"}
    if referer:
        headers["Referer"] = referer
    req = Request(official(url, url), headers=headers)
    with build_opener(OfficialRedirect()).open(req, timeout=11) as response:
        if int(response.headers.get("Content-Length") or 0) > limit:
            raise ValueError("文件超过单份缓存上限")
        raw = response.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("文件超过单份缓存上限")
        return raw, response.geturl(), response.headers.get_content_charset()


def clean(value):
    return re.sub(r"[\s\u200b\u200c\ufeff]+", " ", str(value)).strip()


def compact(value):
    return re.sub(r"[^\w\u4e00-\u9fff]", "", value)


def lines(node):
    chunks = []

    def visit(item):
        if isinstance(item, Comment):
            return
        if isinstance(item, NavigableString):
            chunks.append(re.sub(r"[\r\n\t]+", " ", str(item)))
            return
        if not isinstance(item, Tag) or item.name in {"script","style","noscript","nav","iframe","footer"}:
            return
        if item.name in BLOCKS or item.name == "br":
            chunks.append("\n")
        if item.name in {"td","th"}:
            chunks.append("　")
        for child in item.children:
            visit(child)
        if item.name in BLOCKS:
            chunks.append("\n")

    visit(node)
    return [clean(p) for p in "".join(chunks).splitlines() if clean(p)]


def clean_body(raw, item, need_start=False):
    rows = [p for p in raw if p and p not in ("附件：","附件:", "附件", "[打印]","[ 打印 ]","打印")]
    title = compact(item["title"])
    if need_start:
        matches = [i for i,p in enumerate(rows) if i < 130 and
                   (p == item["title"] or (len(title) > 6 and title in compact(p) and
                                            len(compact(p)) < len(title)*1.7))]
        if matches:
            rows = rows[matches[-1]:]
        else:
            number = compact(item.get("number",""))
            num_at = next((i for i,p in enumerate(rows) if number and number in compact(p)
                           and len(p) <= len(number)+20),None)
            if num_at is None:
                raise ValueError("未定位到与目录标题一致的正文")
            rows = rows[num_at:]
    result = []
    for p in rows:
        if (not result and re.fullmatch(r"[\w\u4e00-\u9fff、－-]+(?:[,，][\w\u4e00-\u9fff、－-]+){5,}",p)
                and len(p)<180):
            continue
        if re.fullmatch(r"\d{18,}|Aa|大中小|[Xx]|[《》\[\]【】]+",p):
            continue
        if END.match(p) and len("".join(result)) > 60 and not p.startswith("附件下载"):
            break
        if (re.match(r"^(?:公开事项名称|索引号|主办单位|制发日期|发布日期|发布时间|来源)\s*[:：]",p)
                or p in {"正文","目录项的基本信息","大 中 小","字号：大 中 小"}):
            continue
        if (p.startswith(("附：","附:","政策解读：","政策解读:")) and READER_AIDS.search(p)
                or (len(p)<180 and (p.endswith("答记者问") or p.endswith("政策解读")))):
            continue
        if not result or result[-1] != p:
            result.append(p)
    if item["id"].endswith("-law"):
        last = next((i for i in reversed(range(len(result)))
                     if re.match(r"^第[一二三四五六七八九十百〇零]+条", result[i])
                     and re.search(r"本法自.+施行",result[i])),None)
        if last is not None:
            result = result[:last+1]
    return result


def attachments(node, base):
    entries = {}
    for tag in node.select("a[href],iframe[src],embed[src],object[data]"):
        raw = tag.get("href") or tag.get("src") or tag.get("data")
        try:
            url = official(raw, base)
        except (ValueError, TypeError):
            continue
        ext = EXT.search(unquote(url))
        label = clean(tag.get_text(" ",strip=True) or tag.get("title") or "")
        if not ext or READER_AIDS.search(label):
            continue
        kind = ext[1].lower()
        name = label if label and not label.isdigit() else "官方附件（" + kind.upper() + "）"
        entries.setdefault(url, {"title":name, "url":url, "format":kind})
    directory = urlsplit(base).path.rsplit("/",1)[0]+"/"
    for image in node.select("img[src]"):
        try:
            url = official(image["src"], base)
        except ValueError:
            continue
        path = urlsplit(url).path
        fmt = path.rsplit(".",1)[-1].lower()
        if fmt not in {"jpg","jpeg","png","webp"} or not path.startswith(directory) or directory=="/":
            continue
        if re.search("logo|qrcode|share|icon|banner|dayin|/images/",path,re.I):
            continue
        label = clean(image.get("alt") or image.get("title") or "")
        prev = image.find_previous(["p","b","strong","center"])
        context = clean(prev.get_text(" ",strip=True)) if prev else ""
        if not label and ("附件" in context or "附表" in context) and len(context)<100:
            label = context
        entries.setdefault(url,{"title":label or "公文原图","format":fmt,"url":url})
    return list(entries.values())


def parse_page(raw, source, charset, item):
    for enc in dict.fromkeys((charset, "utf-8-sig", "gb18030")):
        if not enc:
            continue
        try:
            html = raw.decode(enc)
            break
        except (UnicodeError, LookupError):
            continue
    else:
        raise ValueError("政策页面编码无法识别")
    soup = BeautifulSoup(html, "html.parser")
    body = soup.body or soup
    candidates = []
    for rank,selector in enumerate(SELECTORS):
        for node in soup.select(selector):
            ps = clean_body(lines(node), item)
            count = len("".join(ps))
            if count >= 60:
                candidates.append((rank, -count, ps, node))
    if candidates:
        _,_,ps,node = min(candidates, key=lambda c:(c[0],c[1]))
    else:
        node = body
        ps = clean_body(lines(body),item,need_start=True)
    assets = attachments(node, source)
    # NDRC lists attachments alongside the article body in a separate block.
    for block in (soup.select(".fj, .attachment, .attachments, .fujian, .adjunct, .articleAttachment")
                  or [body]):
        known = {a["url"] for a in assets}
        for a in attachments(block,source):
            if a["url"] not in known:
                assets.append(a)
                known.add(a["url"])
    if len("".join(ps)) < 60 and not assets:
        raise ValueError("未识别到完整、可核对的公文正文或附件")
    return ps, assets


def office_xml(raw):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        member = z.getinfo("word/document.xml")
        if member.file_size > 24*1024*1024:
            raise ValueError("解压后的文件超过限额")
        doc = ElementTree.fromstring(z.read(member))
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    return [p for row in doc.iter(ns+"p")
            if (p:=clean("".join(n.text or "" for n in row.iter(ns+"t"))))]


def attachment_text(raw, path, fmt):
    if fmt in {"docx","wps"} and raw.startswith(b"PK"):
        return office_xml(raw)
    if fmt == "pdf" and shutil.which("pdftotext"):
        args=["pdftotext","-nopgbrk","-enc","UTF-8",str(path),"-"]
    elif fmt in {"wps","doc"} and shutil.which("antiword"):
        args=["antiword",str(path)]
    else:
        return []
    proc = subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=28)
    if proc.returncode:
        return []
    raw_text = proc.stdout.decode("utf-8",errors="replace")
    ps = [clean(p) for p in re.split(r"\n\s*\n|\f",raw_text) if clean(p)]
    # Some embedded fonts return meaningless text; original facsimile stays readable.
    return ps if len(re.findall(r"[\u4e00-\u9fff]",raw_text))>=24 and "\ufffd" not in raw_text else []


def file_ok(raw,fmt):
    if len(raw)<35 or raw.lstrip().lower().startswith((b"<!doctype",b"<html")):
        return False
    if fmt=="pdf":
        return raw.startswith(b"%PDF-") and b"%%EOF" in raw[-8192:]
    if fmt in {"docx","xlsx","ofd"}:
        return raw.startswith(b"PK")
    if fmt in {"doc","wps","xls"}:
        return raw.startswith((b"\xd0\xcf\x11\xe0",b"PK",b"{\\rtf"))
    if fmt in {"jpg","jpeg"}:
        return raw.startswith(b"\xff\xd8\xff") and raw.rstrip().endswith(b"\xff\xd9")
    if fmt=="png":
        return raw.startswith(b"\x89PNG\r\n\x1a\n")
    if fmt=="webp":
        return raw.startswith(b"RIFF") and raw[8:12]==b"WEBP"
    return False


def cache_attachment(a, previous, referer):
    old = next((x for x in previous if x["url"]==a["url"] and x.get("path") and
                (ROOT/x["path"]).is_file()),None)
    if old and readable(old):
        return old
    raw = (ROOT/old["path"]).read_bytes() if old else download(a["url"],24*1024*1024,referer)[0]
    if not file_ok(raw,a["format"]):
        raise ValueError("下载结果与附件类型不符")
    digest = hashlib.sha256(raw).hexdigest()
    path = FILES / (digest[:24]+"."+a["format"])
    FILES.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=FILES,delete=False) as f:
        f.write(raw)
        tmp=Path(f.name)
    os.replace(tmp,path)
    info = dict(a,sha256=digest,path=path.relative_to(ROOT).as_posix())
    try:
        ps = attachment_text(raw,path,a["format"])
        if ps:
            info["paragraphs"] = ps
    except (ValueError,KeyError,subprocess.SubprocessError,zipfile.BadZipFile,ElementTree.ParseError):
        pass
    fmt = a["format"]
    if fmt in {"doc","docx","wps","xlsx","xls"} and not info.get("paragraphs") and shutil.which("libreoffice"):
        with tempfile.TemporaryDirectory() as tmp_dir:
            tmp=Path(tmp_dir)
            try:
                subprocess.run(["libreoffice","-env:UserInstallation="+(tmp/"profile").as_uri(),
                                "--headless","--convert-to","pdf","--outdir",str(tmp),str(path)],
                               capture_output=True,timeout=55)
                result = tmp/(path.stem+".pdf")
                if result.is_file():
                    pdf = result.read_bytes()
                    if file_ok(pdf,"pdf") and len(pdf)<24*1024*1024:
                        preview=FILES/(hashlib.sha256(pdf).hexdigest()[:24]+".pdf")
                        preview.write_bytes(pdf)
                        info["previewPath"]=preview.relative_to(ROOT).as_posix()
                        ps=attachment_text(pdf,preview,"pdf")
                        if ps:
                            info["paragraphs"]=ps
            except (OSError,subprocess.SubprocessError):
                pass
    return info


def readable(a):
    return bool(a.get("path") and (a["format"] in {"pdf","jpg","jpeg","png","webp"}
                                   or a.get("paragraphs") or a.get("previewPath")))


def attachment_set_readable(attachments):
    """Check that all formal attachments have a site-readable representation."""
    formats = {a["format"] for a in attachments}
    covered = {a["alternateFor"] for a in attachments if a.get("alternateFor") and readable(a)}
    return all(readable(a) or a["url"] in covered or (a["format"]=="ofd" and "pdf" in formats)
               for a in attachments)


def notice_only(ps, assets):
    text = "".join(ps)
    return bool(assets) or (len(text)<900 and bool(NOTICE.search(text)) and
                             not re.search(r"第[一二三四五六七八九十]+[条章]|[（(]一[）)]",text))


def refresh_one(item, old, today, force):
    source = item["url"]
    try:
        age = (date.fromisoformat(today)-date.fromisoformat(old.get("checkedAt",""))).days
    except ValueError:
        age = 999
    old_files = old.get("attachments",[])
    cached = (attachment_set_readable(old_files) and
              all((ROOT/a[k]).is_file() for a in old_files for k in ("path","previewPath") if a.get(k)))
    if (not force and old.get("status")=="full" and old.get("url")==source and
            cached and old.get("pageVerified") and 0<=age<30):
        return old
    try:
        page, real, charset = download(source,5*1024*1024)
        if page.startswith(b"%PDF-"):
            ps,assets = [],[{"title":item["title"],"format":"pdf","url":real}]
        else:
            ps,assets = parse_page(page,real,charset,item)
        if old.get("url")==source and old.get("status")=="full":
            previous_length = sum(map(len,old.get("paragraphs",[])))
            if previous_length>1200 and sum(map(len,ps))<previous_length*0.65:
                raise ValueError("本次获取的正文显著短于此前已核验版本")
        page_ok = True
    except Exception as exc:
        ps,assets = old.get("paragraphs",[]),old.get("attachments",[])
        page_ok = False
        if not ps and not assets:
            print(f"{item['id']}: {str(exc)[:110]}", flush=True)
            return {"status":"unavailable","url":source,"paragraphs":[],"attachments":[],
                    "checkedAt":today,"message":"本次未取得可核验的官方正文，保留官方入口。"}

    if old.get("url")==source and not assets and old.get("attachments"):
        assets = old["attachments"]
    formats = {a["format"] for a in assets}
    results=[]
    for a in assets:
        if a["format"]=="ofd" and "pdf" in formats:
            results.append(a)
            continue
        try:
            results.append(cache_attachment(a,old.get("attachments",[]),source))
        except Exception as exc:
            print(f"{item['id']}: {a['format']} {str(exc)[:105]}",flush=True)
            results.append(a)
    active = [a for a in results if a["format"]!="ofd" or "pdf" not in formats]
    primary_urls = {a["url"] for a in active}
    alternates = [a for a in old.get("attachments",[]) if a.get("alternateFor") in primary_urls
                  and readable(a) and (ROOT/a["path"]).is_file()]
    for a in alternates:
        if a["url"] not in {r["url"] for r in results}:
            results.append(a)
    covered = {a["alternateFor"] for a in alternates}
    complete = (all(readable(a) or a["url"] in covered for a in active)
                if active else not notice_only(ps,assets))
    if old.get("status")=="full" and not complete and cached:
        return dict(old,checkedAt=today,pageVerified=False,message="本次核对未完成，阅读上次已核验的全文。")
    status = "full" if complete else "notice"
    doc={"status":status,"url":source,"paragraphs":ps,"attachments":results,
         "checkedAt":today,"pageVerified":page_ok}
    if status=="notice":
        doc["message"]="已收录官网发布页，正式附件的本地全文仍在核对。"
    elif not page_ok:
        doc["message"]="本次发布页未能刷新，保留此前已核验的原文。"
    return doc


def refresh(force=False):
    items = json.loads(CATALOG.read_text("utf-8-sig"))["items"]
    old = json.loads(INDEX.read_text("utf-8-sig"))["documents"] if INDEX.is_file() else {}
    today=datetime.now(CHINA).date().isoformat()
    with ThreadPoolExecutor(max_workers=6) as pool:
        docs=dict(zip((x["id"] for x in items),pool.map(
            lambda x:refresh_one(x,old.get(x["id"],{}),today,force),items)))
    INDEX.parent.mkdir(parents=True,exist_ok=True)
    tmp=INDEX.with_suffix(".tmp")
    tmp.write_text(json.dumps({"schemaVersion":1,"documents":docs},ensure_ascii=False,
                              separators=(",",":"))+"\n",encoding="utf-8")
    tmp.replace(INDEX)
    counts={k:sum(d["status"]==k for d in docs.values()) for k in ("full","notice","unavailable")}
    print(f"Policy readers: {counts}",flush=True)


if __name__=="__main__":
    cli=argparse.ArgumentParser()
    cli.add_argument("--force",action="store_true",help="recheck previously verified sources")
    refresh(cli.parse_args().force)
