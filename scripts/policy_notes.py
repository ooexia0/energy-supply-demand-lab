"""Draft five-dimension executive-briefing research notes for policies with DeepSeek Max-Thinking loop.

Reads official policy texts from `data/policy-text/index.json`, runs a multi-round
self-critique loop (`reasoning_effort="max"`) enforcing verbatim quote verification
against the official text at every iteration round, and writes verified drafts to
`data/review/policies/<id>.json`.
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
from daily_digest import CHINA, STYLE  # noqa: E402
from deepseek_engine import (  # noqa: E402
    EXECUTIVE_BRIEFING_CHARTER,
    PIPELINE_SCENARIO_FRAMEWORKS,
    get_scenario_settings,
    run_iterative_briefing_loop,
)

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / "data" / "policies.json"
TEXTS = ROOT / "data" / "policy-text" / "index.json"
REVIEW = ROOT / "data" / "review" / "policies"
LIMIT_CHARS = 14000
CJK = r"[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]"
PAGE_NUMBER = re.compile(r"^[—\-－–]?\s*\d{1,3}\s*[—\-－–]?$")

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
        lead = "国家发展改革委办公厅" if number.startswith("发改办") else "国家发展改革委"
        found = [lead] + [a for a in found if a != lead]
    return found


def issuer_label(names):
    return "、".join(names[:2]) + f"等{len(names)}部门" if len(names) > 3 else "、".join(names)


POLICY_SCHEMA_HINT = (
    '{"analysis":{"targets":["具体受规制或适用市场主体"],"newExpressions":[{"term":"首次出现或实质收紧的制度新表述","note":"制度边际增量与定价/权责内涵","locator":"精确条款位置"}],'
    '"macro":"80至180字专报定论式宏观制度定位（首句点破制度坐标与解决的机制失灵）","micro":"110至220字细面条款、准入/电价/调度调用/偏差考核传导链条拆解",'
    '"supplyDemandImpact":"90至180字对电力负荷预测、高峰时段有效供应能力、设备利用小时或市场电价成本疏导研究的结构性影响"},'
    '"highlights":[{"text":"不超过95字的高密度条款机制提炼","quote":"从官方原文一字不差连续复制的支撑原句（不超过80字）","locator":"精确条款位置"}],'
    '"impact":"不超过135字的可操作模型测算校准指令（写清调哪个参数、设哪种情景、核哪项指标）","locator":"汇总条文位置","keyTerms":["关键词"],'
    '"relevance":"high/medium/low","confidence":"high/medium/low","reviewNote":"复核提示"}'
)


def system_prompt(examples):
    style = STYLE.read_text(encoding="utf-8") if STYLE.exists() else ""
    shots = "\n\n".join(
        f"示例：{p['title']}\n要点：" + json.dumps(p["highlights"], ensure_ascii=False) +
        f"\n对供需研究的影响：{p['impact']}\n条文位置：{p.get('locator', '')}" for p in examples)
    return (
        "你是国家级能源电力规划智库的首席政策研究员，负责撰写国家能源电力政策的《五维决策专报研判》。\n\n"
        f"{EXECUTIVE_BRIEFING_CHARTER}\n\n"
        f"{PIPELINE_SCENARIO_FRAMEWORKS['policy_notes']}\n\n"
        "硬性约束：\n"
        "1. 严格只依据给出的官方政策原文，绝不引用原文以外的数字、日期、文号或推测未写明的细则。\n"
        "2. highlights 提炼 2 至 3 条最具量化或规则约束力的核心条款（每条 text ≤95字），每条必须附一字不差的连续原文摘录 quote（≤80字，禁止改标点或加省略号）及精确条款位置 locator。\n"
        "3. analysis 五个子字段必须首句立论、体现制度框架感与行业内行术语（统调机组、中长期与现货衔接、容量电价、绿电消纳、虚拟电厂聚合调节、考核监管等），严禁写“为了贯彻落实”“具有重要意义”。\n"
        "4. 只输出严格合法的 JSON 对象：\n"
        f"{POLICY_SCHEMA_HINT}\n\n"
        f"站内已核验标杆样例参考：\n\n{shots}\n\n平台专报写作规范：\n\n{style}"
    )


def draft_policy_with_loop(item, doc, prompt, key, model, base, rounds=3, keep_snapshots=False):
    text, truncated = source_text(doc)
    body = text[:LIMIT_CHARS] + ("\n……（原文较长，以下从略）" if truncated else "")
    payload = {
        "title": item["title"],
        "issuer": item.get("issuer"),
        "number": item.get("number"),
        "date": item.get("issuedDate") or item.get("date"),
        "text": body,
    }
    user_prompt = "请按五维决策专报标准深度研判以下国家政策原文：\n" + json.dumps(payload, ensure_ascii=False)

    def _extract_blocks(obj):
        ana = obj.get("analysis") or {}
        blocks = [
            str(ana.get("macro") or ""),
            str(ana.get("micro") or ""),
            str(ana.get("supplyDemandImpact") or ""),
            str(obj.get("impact") or ""),
        ]
        for h in (obj.get("highlights") or []):
            if isinstance(h, dict) and h.get("text"):
                blocks.append(str(h["text"]))
        return [b for b in blocks if b.strip()]

    def _extract_quotes(obj):
        pairs = []
        for h in (obj.get("highlights") or [])[:3]:
            if isinstance(h, dict):
                pairs.append((str(h.get("quote") or ""), text))
        return pairs

    result, loop_meta = run_iterative_briefing_loop(
        api_key=key,
        model=model,
        system_prompt=prompt,
        initial_user_prompt=user_prompt,
        output_schema_hint=POLICY_SCHEMA_HINT,
        extract_blocks_fn=_extract_blocks,
        total_rounds=rounds,
        effort="max",
        base_url=base,
        verbatim_quote_extractor=_extract_quotes,
        min_total_chars=450,
        max_total_chars=1700,
        keep_all_snapshots=keep_snapshots,
    )
    return result, loop_meta, text, truncated


def draft_one(item, doc, prompt, key, model, base, rounds=3):
    result, loop_meta, text, truncated = draft_policy_with_loop(item, doc, prompt, key, model, base, rounds=rounds)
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
        "generatedAt": datetime.now(CHINA).isoformat(timespec="seconds"),
        "model": loop_meta["model"],
        "reasoningEffort": "max",
        "loopRounds": rounds,
        "usage": loop_meta,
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
            "lengthOK": all(len(h["text"]) <= 115 for h in highlights) and 0 < len(impact) <= 165,
        },
        "reviewChecklist": [
            "打开 url 和附件原文，核对每条转述与 quote、条款位置一致；quoteFound 为 false 的条目必须找到原文出处或删去",
            "impact 写成可操作的测算调整；与供需关系不大的文件如实写明影响有限",
            "核对完成后由 auto_publish_verified.py 或 publish_policy_notes.py 发布",
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--limit", type=int, default=16, help="maximum number of new drafts in this weekly off-peak run")
    parser.add_argument("--id", action="append", default=[], help="draft only these policy ids (repeatable)")
    parser.add_argument("--model", default="", help="override DeepSeek model name")
    parser.add_argument("--loop-rounds", type=int, default=0, help="number of self-refinement rounds (3-5)")
    parser.add_argument("--workers", type=int, default=4)
    args = parser.parse_args()
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    if not key:
        print("DEEPSEEK_API_KEY is not set; skipping policy note drafts.")
        return
    model, rounds, _ = get_scenario_settings("policy_notes", args.model, args.loop_rounds)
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
        if not args.id and (item["reviewStatus"] != "pending" or (REVIEW / f"{item['id']}.json").exists()):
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
            draft = draft_one(item, doc, prompt, key, model, base, rounds=rounds)
        except Exception as error:
            return item["id"], f"failed: {error}"
        (REVIEW / f"{item['id']}.json").write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
        return item["id"], f"model={draft['model']} rounds={rounds} quotes={draft['checks']['quotesFound']} score={draft['usage']['finalScore45']}"

    with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
        for policy_id, status in pool.map(work, queue):
            print(policy_id, status)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Policy note drafting failed:", error, file=sys.stderr)
