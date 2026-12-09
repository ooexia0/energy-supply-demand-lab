"""Draft research notes for pending policies with DeepSeek and park them for review.

For each policy in data/policies.json whose reviewStatus is "pending" and that has
no draft yet, the script reads the official text collected in
data/policy-text/index.json and asks the model for two or three clause summaries
and the effect on supply-demand modelling. Every summary must carry a verbatim
quote from the official text; the script checks each quote against the source and
records the result, so a reviewer can see at once which statements are grounded.

Drafts go to data/review/policies/<id>.json with status "pending". Nothing is
published here: a reviewer checks each draft against the original, edits it,
sets status to "approved" and runs scripts/publish_policy_notes.py.

Environment: DEEPSEEK_API_KEY (required), DEEPSEEK_MODEL, DEEPSEEK_BASE_URL.
Python 3.10+, standard library only.
"""

import argparse
import json
import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from daily_digest import CHINA, STYLE, call_deepseek  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "policies.json"
TEXTS = ROOT / "data" / "policy-text" / "index.json"
REVIEW = ROOT / "data" / "review" / "policies"
LIMIT_CHARS = 14000
CJK = r"[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]"
PAGE_NUMBER = re.compile(r"^[—\-－–]?\s*\d{1,3}\s*[—\-－–]?$")

# Reviewed notes already on the site, used as style references.
EXAMPLES = ["security-contract-50", "southern-market-715", "storage-1565", "grid-openness-52"]


def tidy(text):
    """Undo PDF line wrapping: spaces inside Chinese text and bare page numbers."""
    text = re.sub(rf"(?<={CJK})\s+(?={CJK})", "", str(text)).strip()
    return "" if PAGE_NUMBER.fullmatch(text) else text


def squeeze(text):
    return re.sub(r"\s+", "", str(text))


def source_text(doc):
    parts = [tidy(p) for p in doc.get("paragraphs", [])]
    for attachment in doc.get("attachments", []):
        paragraphs = [p for p in attachment.get("paragraphs", []) if isinstance(p, str)]
        if attachment.get("alternateFor") or not paragraphs:
            continue
        parts.append("【附件】" + tidy(attachment.get("title", "")))
        parts += [tidy(p) for p in paragraphs]
    text = "\n".join(p for p in parts if p)
    return text, len(text) > LIMIT_CHARS


AGENCIES = ["国家发展改革委办公厅", "国家发展改革委", "国家能源局综合司", "国家能源局", "工业和信息化部办公厅",
            "工业和信息化部", "国务院国资委", "市场监管总局办公厅", "市场监管总局", "财政部", "生态环境部",
            "住房城乡建设部", "交通运输部", "商务部", "国家数据局", "国家统计局", "应急部", "国家矿山安监局",
            "农业农村部", "中国气象局", "国家林业和草原局", "国家乡村振兴局", "自然资源部", "水利部"]


def agencies(line):
    found, rest = [], line
    while rest:
        name = next((a for a in AGENCIES if rest.startswith(a)), None)
        if not name:
            return None
        found.append(name)
        rest = rest[len(name):]
    return found


def signatories(doc, number=""):
    """Read the issuing agencies from the signature block above the closing date."""
    paragraphs = [squeeze(p) for p in doc.get("paragraphs", [])]
    dates = [k for k, p in enumerate(paragraphs) if re.fullmatch(r"20\d\d年\d{1,2}月\d{1,2}日", p)]
    if not dates:
        return []
    found, k = [], dates[-1] - 1
    while k >= 0 and agencies(paragraphs[k]):
        found = agencies(paragraphs[k]) + found
        k -= 1
    if found and number.startswith("发改") and found[0] not in ("国家发展改革委", "国家发展改革委办公厅"):
        # Long signature lists are sometimes cut at the top of the web page; the number names the lead agency.
        lead = "国家发展改革委办公厅" if number.startswith("发改办") else "国家发展改革委"
        found = [lead] + [a for a in found if a != lead]
    return found


def issuer_label(names):
    return "、".join(names[:2]) + f"等{len(names)}部门" if len(names) > 3 else "、".join(names)


def system_prompt(examples):
    style = STYLE.read_text(encoding="utf-8") if STYLE.exists() else ""
    shots = "\n\n".join(
        f"示例：{p['title']}\n要点：" + json.dumps(p["highlights"], ensure_ascii=False) +
        f"\n对供需研究的影响：{p['impact']}\n条文位置：{p.get('locator', '')}" for p in examples)
    return (
        "你是能源电力智库的政策研究员，为能源电力供需研究平台整理国家政策的五维深度研究要点。分析须紧扣政策原文具体内容，"
        "先明确政策面向的对象与新出现的关键表述，再开展宏观战略制度定位与细面条款机制剖析，最后落脚到对能源电力供需研究的影响。\n\n"
        "工作要求：\n"
        "1. 只依据给出的官方原文。不引用原文以外的数字、日期和机构，不推测原文没有写的内容。\n"
        "2. highlights 写 2 至 3 条，每条不超过 90 字，用自己的话转述对供需研究最有用的条款：目标数字、实施时间、"
        "适用对象、价格或交易规则、考核与约束。不写“为了贯彻”“具有重要意义”一类的背景。\n"
        "3. 每条 highlight 附 quote：从原文中逐字摘录支撑这条转述的一句或半句，不超过 80 字，不得改写一个字；"
        "附 locator：条款位置，例如“第十三条”“附件第二部分”。\n"
        "4. impact 不超过 120 字，写研究人员据此应怎样调整测算：调整哪个参数、增加哪种情景、核对哪项数据。"
        "文件与电力供需关系不大时，直说影响有限并说明原因，不要硬凑。\n"
        "5. keyTerms 列 1 至 3 个在 highlights 中出现的关键词或数字，用于页面标注。\n"
        "6. relevance 判断文件与电力供需研究的相关程度：high/medium/low。\n"
        "7. reviewNote 写给复核人：哪些转述需要回原文重点核对，哪些地方你没有把握。原文被截断时说明。\n"
        "8. 只输出一个 JSON 对象，不要输出任何解释。\n\n"
        '输出格式：{"analysis":{"targets":["面向主体"],"newExpressions":[{"term":"新表述","note":"制度内涵","locator":"条款位置"}],'
        '"macro":"宏观层面背景与制度定位分析","micro":"细面条款、权责与量化机制拆解","supplyDemandImpact":"对能源电力供需研究的影响"},'
        '"highlights":[{"text":"关键条款转述","quote":"原文摘录","locator":"条款位置"}],'
        '"impact":"测算操作提示","locator":"汇总条文位置","keyTerms":["关键词"],'
        '"relevance":"high/medium/low","confidence":"high/medium/low","reviewNote":"复核提示"}\n\n'
        f"以下是平台已发布的研究要点，写法和详略以此为准：\n\n{shots}\n\n以下是平台的写作规范，必须遵守：\n\n{style}"
    )


def draft_one(item, doc, prompt, key, model, base):
    text, truncated = source_text(doc)
    body = text[:LIMIT_CHARS] + ("\n……（原文较长，以下从略）" if truncated else "")
    payload = {"title": item["title"], "issuer": item.get("issuer"), "number": item.get("number"),
               "date": item.get("issuedDate") or item.get("date"), "text": body}
    messages = [{"role": "system", "content": prompt},
                {"role": "user", "content": "请整理这份政策的研究要点：\n" + json.dumps(payload, ensure_ascii=False)}]
    result, usage = call_deepseek(key, model, base, messages)
    plain = squeeze(text)
    highlights = []
    for raw in result.get("highlights", [])[:3]:
        entry = {k: str(raw.get(k) or "").strip() for k in ("text", "quote", "locator")}
        if not entry["text"]:
            continue
        entry["quoteFound"] = bool(entry["quote"]) and squeeze(entry["quote"]) in plain
        highlights.append(entry)
    impact = str(result.get("impact") or "").strip()
    return {
        "schemaVersion": 1, "id": item["id"], "title": item["title"], "url": item["url"],
        "category": item["category"], "status": "pending",
        "generatedAt": datetime.now(CHINA).isoformat(timespec="seconds"), "model": model, "usage": usage,
        "sourceChars": len(text), "truncated": truncated,
        "analysis": result.get("analysis") if isinstance(result.get("analysis"), dict) else {},
        "highlights": highlights, "impact": impact,
        "locator": str(result.get("locator") or "").strip(),
        "keyTerms": [str(t) for t in result.get("keyTerms", []) if str(t) and any(str(t) in h["text"] for h in highlights)][:3],
        "relevance": result.get("relevance", "medium"), "confidence": result.get("confidence", "medium"),
        "issuers": signatories(doc, item.get("number", "")),
        "reviewNote": str(result.get("reviewNote") or ""),
        "checks": {
            "quotesFound": f"{sum(h['quoteFound'] for h in highlights)}/{len(highlights)}",
            "lengthOK": all(len(h["text"]) <= 110 for h in highlights) and 0 < len(impact) <= 160,
        },
        "reviewChecklist": [
            "打开 url 和附件原文，核对每条转述与 quote、条款位置一致；quoteFound 为 false 的条目必须找到原文出处或删去",
            "impact 写成可操作的测算调整；与供需关系不大的文件如实写明影响有限",
            "按 docs/writing-style.md 修改措辞，核对完成后将 status 改为 approved，再运行 python scripts/publish_policy_notes.py",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--limit", type=int, default=6, help="maximum number of new drafts in this run")
    parser.add_argument("--id", action="append", default=[], help="draft only these policy ids (repeatable)")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        print("DEEPSEEK_API_KEY is not set; skipping policy note drafts.")
        return
    model = os.environ.get("DEEPSEEK_MODEL", "").strip() or "deepseek-flash"
    base = os.environ.get("DEEPSEEK_BASE_URL", "").strip() or "https://api.deepseek.com"
    catalog = json.loads(CATALOG.read_text(encoding="utf-8-sig"))
    texts = json.loads(TEXTS.read_text(encoding="utf-8"))["documents"]
    by_id = {p["id"]: p for p in catalog["items"]}
    prompt = system_prompt([by_id[i] for i in EXAMPLES if i in by_id and by_id[i]["reviewStatus"] == "reviewed"])
    REVIEW.mkdir(parents=True, exist_ok=True)
    queue = []
    for item in sorted(catalog["items"], key=lambda p: p["date"], reverse=True):
        if args.id and item["id"] not in args.id:
            continue
        if item["reviewStatus"] != "pending" or (REVIEW / f"{item['id']}.json").exists():
            continue
        doc = texts.get(item["id"])
        if not doc or len(source_text(doc)[0]) < 200:
            print(f"skip {item['id']}: official text not collected yet")
            continue
        queue.append((item, doc))
    queue = queue[:max(0, args.limit)]
    if not queue:
        print("No pending policy needs a draft.")
        return

    def work(pair):
        item, doc = pair
        try:
            draft = draft_one(item, doc, prompt, key, model, base)
        except Exception as error:  # One failed policy must not stop the others.
            return item["id"], f"failed: {error}"
        (REVIEW / f"{item['id']}.json").write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        return item["id"], f"quotes {draft['checks']['quotesFound']}, relevance {draft['relevance']}"

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        for policy_id, status in pool.map(work, queue):
            print(policy_id, status)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # Drafting must never block the data refresh or the deployment.
        print("Policy note drafting failed:", error, file=sys.stderr)
