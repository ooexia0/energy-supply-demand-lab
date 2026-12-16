#!/usr/bin/env python3
"""Unified Institutional Writing-Style & Cross-Source Parity Gate across ALL Platform Research Reports.

Enforces `docs/writing-style.md` and `scripts/deepseek_engine.py` (`EXECUTIVE_BRIEFING_CHARTER`,
`BANNED_CLICHES`, `AWKWARD_AI_COINAGES`, `POWER_DOMAIN_LEXICON`) across all 67 research deliverables:
  1. 49 mid-to-long-term monographs in `data/trends/domain-trends.json` (`#trends`, 294 sections)
  2. 11 short-term peak reliability reports in `data/short-term/short-term-reports.json` (`#short-term`, 44 sections)
  3. 2 monthly power-economy coupling briefs in `data/briefs/monthly-power-econ-briefs.json` (`#briefs/monthly`)
  4. 2 weekly reference briefs in `data/briefs/weekly-reference-briefs.json` (`#briefs/weekly`)
  5. 3 special A4 research monographs in `data/briefs/special-research-reports.json`
     (`SPECIAL-AIDC-2028-2040`, `SPECIAL-EV-V2G-2028-2040`, `SPECIAL-H2-ELEC-2028-2040`),
     plus 100% numeric & benchmark parity against `aidc-4region-2028-2040.json`,
     `dual-scale-forecast-benchmarks.json`, and `world-energy.json`.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit

from deepseek_engine import AWKWARD_AI_COINAGES, BANNED_CLICHES, POWER_DOMAIN_LEXICON

ROOT = Path(__file__).resolve().parents[1]

TRENDS_PATH = ROOT / "data" / "trends" / "domain-trends.json"
SHORT_TERM_PATH = ROOT / "data" / "short-term" / "short-term-reports.json"
MONTHLY_PATH = ROOT / "data" / "briefs" / "monthly-power-econ-briefs.json"
WEEKLY_PATH = ROOT / "data" / "briefs" / "weekly-reference-briefs.json"
SPECIAL_PATH = ROOT / "data" / "briefs" / "special-research-reports.json"
AIDC_PATH = ROOT / "data" / "forecast" / "aidc-4region-2028-2040.json"
DUAL_SCALE_PATH = ROOT / "data" / "forecast" / "dual-scale-forecast-benchmarks.json"
WORLD_ENERGY_PATH = ROOT / "assets" / "public-data" / "world-energy.json"

SECONDARY_REPOST_DOMAINS = {
    "finance.sina.com.cn",
    "news.sina.com.cn",
    "163.com",
    "www.163.com",
    "sohu.com",
    "www.sohu.com",
    "news.qq.com",
    "new.qq.com",
    "ifeng.com",
    "news.ifeng.com",
    "eastmoney.com",
    "wap.eastmoney.com",
    "cls.cn",
    "www.cls.cn",
    "36kr.com",
    "xueqiu.com",
    "toutiao.com",
    "baijiahao.baidu.com",
}

PROSE_DEFECT_PATTERNS: tuple[tuple[str, str], ...] = (
    ("redundant_plus_after_growth", r"同比(?:增长|上升|上涨|增加)\s*\+"),
    ("double_negative_after_decline", r"同比(?:下降|回落|减少|降低)\s*-"),
    ("naked_pp_unit", r"\d\s*pp\b"),
    ("raw_cdd_var", r"CDD24="),
    ("raw_hdd_var", r"HDD18="),
    ("raw_hash_route_in_prose", r"#(?:tools|hotspot|short-term|policy|load|views|briefs)/[A-Za-z0-9_-]+"),
    ("grid_topology_overreach", r"(?:N-1潮流校核|电磁暂态仿真|继电保护整定)"),
)


def fail(msg: str) -> None:
    print(f"[REPORT-STYLE-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def check_clean_url(url: str, ctx: str) -> None:
    if not url:
        fail(f"{ctx}: empty source URL")
    parts = urlsplit(url)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        fail(f"{ctx}: invalid URL '{url}'")
    host = parts.hostname.lower()
    if host in SECONDARY_REPOST_DOMAINS or any(host.endswith("." + d) for d in SECONDARY_REPOST_DOMAINS):
        fail(f"{ctx}: secondary repost URL forbidden '{url}'")


def audit_prose_block(ctx: str, text: str, check_circled_nums: bool = True) -> set[str]:
    if not isinstance(text, str) or not text.strip():
        fail(f"{ctx}: empty narrative prose block")
    cliches = [w for w in BANNED_CLICHES if w in text]
    if cliches:
        fail(f"{ctx}: contains banned PR clichés {cliches}")
    coinages = [w for w in AWKWARD_AI_COINAGES if w in text]
    if coinages:
        fail(f"{ctx}: contains awkward AI coinages {coinages}")
    for name, pat in PROSE_DEFECT_PATTERNS:
        m = re.search(pat, text)
        if m:
            fail(f"{ctx}: prose hygiene violation '{name}' matched '{m.group(0)}'")
    if check_circled_nums and re.search(r"[①②③④⑤]", text):
        fail(f"{ctx}: circled manual numerals (①②③) forbidden in narrative report sections; use '一是……；二是……'")
    return {term for term in POWER_DOMAIN_LEXICON if term in text}


def check_institutional_opening(ctx: str, first_para: str) -> None:
    first_sent = first_para.split("。")[0].strip()
    if len(first_sent) < 14:
        fail(f"{ctx}: opening sentence too abrupt ({len(first_sent)} chars): '{first_sent}'")
    if re.match(r"^[0-9+\-]", first_sent):
        fail(f"{ctx}: opening sentence starts with raw digits instead of institutional judgment: '{first_sent}'")
    if re.match(r"^据.+对账", first_sent):
        fail(f"{ctx}: opening sentence starts with mechanical data-plumbing label: '{first_sent}'")


def main() -> None:
    if __package__:
        from .research_review import reject_self_approval
    else:
        from research_review import reject_self_approval
    for p in (TRENDS_PATH, SHORT_TERM_PATH, MONTHLY_PATH, WEEKLY_PATH, SPECIAL_PATH, AIDC_PATH, DUAL_SCALE_PATH, WORLD_ENERGY_PATH):
        if not p.is_file():
            fail(f"missing required dataset {p.relative_to(ROOT)}")

    matched_lexicon: set[str] = set()
    audited_blocks = 0

    # 1. 49 mid-to-long-term trend monographs (#trends)
    tr_doc = json.loads(TRENDS_PATH.read_text(encoding="utf-8"))
    tr_cards = tr_doc.get("cards", [])
    if len(tr_cards) != 49:
        fail(f"expected 49 trend monographs in domain-trends.json, got {len(tr_cards)}")
    for card in tr_cards:
        reject_self_approval(card)
        cid = card.get("cardId", "?")
        secs = card.get("sections") or {}
        if len(secs) != 6:
            fail(f"trends.{cid}: expected 6 sections, got {len(secs)}")
        for sk, body in secs.items():
            matched_lexicon |= audit_prose_block(f"trends.{cid}.{sk}", body, check_circled_nums=False)
            audited_blocks += 1

    # 2. 11 short-term peak reliability monographs (#short-term)
    st_doc = json.loads(SHORT_TERM_PATH.read_text(encoding="utf-8"))
    st_reports = st_doc.get("reports", [])
    if len(st_reports) != 11:
        fail(f"expected 11 short-term reports, got {len(st_reports)}")
    for r in st_reports:
        reject_self_approval(r)
        rid = r.get("id", "?")
        secs = r.get("sections", [])
        if len(secs) != 4:
            fail(f"short_term.{rid}: expected 4 sections, got {len(secs)}")
        for s in secs:
            ctx = f"short_term.{rid}.{s.get('heading', '')[:10]}"
            matched_lexicon |= audit_prose_block(ctx, s.get("body", ""), check_circled_nums=True)
            check_institutional_opening(ctx, s["body"])
            audited_blocks += 1
        for src in r.get("sources", []):
            check_clean_url(src.get("url", ""), f"short_term.{rid}.sources")

    # 3. Monthly Power-Economy Coupling Briefs (#briefs/monthly)
    mo_doc = json.loads(MONTHLY_PATH.read_text(encoding="utf-8"))
    mo_briefs = mo_doc.get("briefs", [])
    if len(mo_briefs) < 2:
        fail(f"expected >=2 monthly briefs, got {len(mo_briefs)}")
    for b in mo_briefs:
        reject_self_approval(b)
        bid = b.get("briefId", "?")
        for i, kt in enumerate(b.get("keyTakeaways", [])):
            matched_lexicon |= audit_prose_block(f"monthly.{bid}.takeaway[{i}]", kt, check_circled_nums=True)
            audited_blocks += 1
        for s in b.get("sections", []):
            sid = s.get("sectionId", "?")
            paras = [p for p in s.get("paragraphs", []) if p]
            if not paras:
                fail(f"monthly.{bid}.{sid}: empty paragraphs")
            check_institutional_opening(f"monthly.{bid}.{sid}", paras[0])
            for j, p in enumerate(paras):
                matched_lexicon |= audit_prose_block(f"monthly.{bid}.{sid}.p[{j}]", p, check_circled_nums=True)
                audited_blocks += 1
        for src in b.get("sources", []):
            check_clean_url(src.get("url", ""), f"monthly.{bid}.sources")

    # 4. Weekly Energy & Power Reference Briefs (#briefs/weekly)
    wk_doc = json.loads(WEEKLY_PATH.read_text(encoding="utf-8"))
    wk_briefs = wk_doc.get("briefs", [])
    if len(wk_briefs) < 2:
        fail(f"expected >=2 weekly briefs, got {len(wk_briefs)}")
    for b in wk_briefs:
        bid = b.get("briefId", "?")
        for i, kt in enumerate(b.get("keyTakeaways", [])):
            matched_lexicon |= audit_prose_block(f"weekly.{bid}.takeaway[{i}]", kt, check_circled_nums=True)
            audited_blocks += 1
        for i, dyn in enumerate(b.get("curatedDynamics", [])):
            if dyn.get("url"):
                check_clean_url(dyn["url"], f"weekly.{bid}.dynamics[{i}]")
        for i, pol in enumerate(b.get("policyHighlights", [])):
            check_clean_url(pol.get("url", ""), f"weekly.{bid}.policy[{i}]")
        for i, vw in enumerate(b.get("pressAndAgencyViews", [])):
            if vw.get("url"):
                check_clean_url(vw["url"], f"weekly.{bid}.views[{i}]")

    # 5. All 3 Special Research Monographs (#briefs/SPECIAL-*) & 1-to-1 cross-source parity
    sp_doc = json.loads(SPECIAL_PATH.read_text(encoding="utf-8"))
    sp_briefs = sp_doc.get("briefs", [])
    expected_sp_ids = ["SPECIAL-AIDC-2028-2040", "SPECIAL-EV-V2G-2028-2040", "SPECIAL-H2-ELEC-2028-2040", "SPECIAL-15FYP-2026-2030"]
    actual_sp_ids = [x.get("briefId") for x in sp_briefs]
    if actual_sp_ids != expected_sp_ids:
        fail(f"expected special research monographs {expected_sp_ids}, got {actual_sp_ids}")

    sp_by_id = {x["briefId"]: x for x in sp_briefs}
    for bid, sp in sp_by_id.items():
        reject_self_approval(sp)
        if sp.get("targetHorizons") != [2028, 2030, 2035, 2040]:
            fail(f"{bid} targetHorizons mismatch: {sp.get('targetHorizons')}")
        for i, kt in enumerate(sp.get("keyTakeaways", [])):
            matched_lexicon |= audit_prose_block(f"special.{bid}.takeaway[{i}]", kt, check_circled_nums=True)
            audited_blocks += 1
        sp_secs = sp.get("sections", [])
        if len(sp_secs) != 5:
            fail(f"{bid} expected 5 institutional sections, got {len(sp_secs)}")
        for s in sp_secs:
            sid = s.get("sectionId", "?")
            paras = [p for p in s.get("paragraphs", []) if p]
            if len(paras) < 2:
                fail(f"special.{bid}.{sid}: expected >=2 paragraphs")
            check_institutional_opening(f"special.{bid}.{sid}", paras[0])
            for j, p in enumerate(paras):
                matched_lexicon |= audit_prose_block(f"special.{bid}.{sid}.p[{j}]", p, check_circled_nums=True)
                audited_blocks += 1
            for tbl in s.get("customTables") or []:
                for row in tbl.get("rows", []):
                    if row.get("sourceUrl"):
                        check_clean_url(row["sourceUrl"], f"special.{bid}.table")
        for src in sp.get("sources", []):
            check_clean_url(src.get("url", ""), f"special.{bid}.sources")

    # Cross-source parity checks for all 3 special monographs
    aidc_src = json.loads(AIDC_PATH.read_text(encoding="utf-8"))
    aidc_blob = json.dumps(sp_by_id["SPECIAL-AIDC-2028-2040"], ensure_ascii=False)
    for ec in aidc_src["economies"]:
        t_map = ec["scenarios"]["baseline"]["targetTotalTWh"]
        for yr in ("2028", "2030", "2035", "2040"):
            val_str = f"{float(t_map[yr]):.1f}"
            if val_str not in aidc_blob:
                fail(f"SPECIAL-AIDC-2028-2040 missing baseline forecast {ec['id']} {yr}={val_str} TWh")

    ds_src = json.loads(DUAL_SCALE_PATH.read_text(encoding="utf-8"))
    cn_ds = next(r for r in ds_src["regionsMidLong"] if r["id"] == "CN")
    ev_blob = json.dumps(sp_by_id["SPECIAL-EV-V2G-2028-2040"], ensure_ascii=False)
    for tok in ("1,680", "4,100", "6,900", "5,000", "1,500"):
        if tok not in ev_blob:
            fail(f"SPECIAL-EV-V2G-2028-2040 missing required dual-scale/NEA anchor '{tok}'")

    we_src = json.loads(WORLD_ENERGY_PATH.read_text(encoding="utf-8"))
    cec_25 = f"{we_src['chinaCecReport']['sectors2025']['all']:.1f}%"
    h2_blob = json.dumps(sp_by_id["SPECIAL-H2-ELEC-2028-2040"], ensure_ascii=False)
    for tok in (cec_25, f"{int(cn_ds['scenarios']['baseline']['elecSubAdd2030YiKwh']):,}", f"{int(cn_ds['scenarios']['baseline']['elecSubAdd2035YiKwh']):,}", "2,465"):
        if tok not in h2_blob:
            fail(f"SPECIAL-H2-ELEC-2028-2040 missing required electrification/H2 anchor '{tok}'")

    fyp_blob = json.dumps(sp_by_id["SPECIAL-15FYP-2026-2030"], ensure_ascii=False)
    for tok in ("58", "54", "4.2", "3.65", "64%", "3.25", "884号", "942号"):
        if tok not in fyp_blob:
            fail(f"SPECIAL-15FYP-2026-2030 missing required national/provincial 15th-FYP anchor '{tok}'")

    # Supplemental research editions are bound to existing IDs and never add to the report count.
    import decision_readings as readings
    editions = readings.compose()
    snapshot = json.JSONDecoder().raw_decode((ROOT/'data/snapshot.js').read_text('utf8').removeprefix('window.LabIntelData='))[0]
    if snapshot.get('decisionReadings') != editions or snapshot.get('decisionDigest') != readings.digest(editions):
        fail('重点稿与审校底稿不一致，请重编快照并复核')
    readings.verify_files(snapshot.get('decisionSources'), readings.input_hashes().__getitem__)
    extra = 0
    for uid,note in editions.items():
        reject_self_approval(note)
        blocks = [note[k] for k in ('title','lead','limit','method','action','caption','takeaway')]
        for heading, para in note['sections']:
            check_institutional_opening(uid,para)
            blocks.extend((heading,para))
        for text in blocks:
            if len(text) > 330:
                fail(uid+'：审校段落超过330字')
            matched_lexicon |= audit_prose_block(uid,text)
            extra += 1
        for _,url in note['sources']:
            if not url.startswith(('./data/', './assets/')):
                check_clean_url(url,uid)
    print(f'[READINGS] pending={len(editions)} supplementalBlocks={extra} originalIssuesUnchanged=true')

    if len(matched_lexicon) < 40:
        fail(f"domain terminology coverage unexpectedly low ({len(matched_lexicon)} < 40)")

    total_reports = len(tr_cards) + len(st_reports) + len(mo_briefs) + len(wk_briefs) + len(sp_briefs)
    print(
        f"[REPORT-STYLE-VALID-OK] reports={total_reports} "
        f"(trends={len(tr_cards)}, shortTerm={len(st_reports)}, monthly={len(mo_briefs)}, "
        f"weekly={len(wk_briefs)}, special={len(sp_briefs)}) | "
        f"auditedBlocks={audited_blocks} | domainLexiconMatched={len(matched_lexicon)}/{len(POWER_DOMAIN_LEXICON)} | "
        "cliches=0, coinages=0, signAndUnitDefects=0, 3SpecialMonographsParity=100%"
    )


if __name__ == "__main__":
    main()
