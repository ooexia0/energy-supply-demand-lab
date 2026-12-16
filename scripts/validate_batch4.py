#!/usr/bin/env python3
"""Strict automated validator for Batch 4 ('Power-to-Economy' Monitor & Monthly Coupling Brief)."""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

if __package__:
    from . import generate_monthly_econ_brief as monthly
else:
    import generate_monthly_econ_brief as monthly

ROOT = Path(__file__).resolve().parents[1]
ECON_PATH = ROOT / "data" / "econ" / "power-economy-monitor.json"
BRIEF_PATH = ROOT / "data" / "briefs" / "monthly-power-econ-briefs.json"
ENERGY_CSV = ROOT / "data" / "energy-statistics.csv"
DEMAND_JSON = ROOT / "assets" / "public-data" / "electricity-demand.json"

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


def fail(msg: str) -> None:
    print(f"[BATCH4-FAIL] {msg}", file=sys.stderr)
    sys.exit(1)


def check_url(u: str, ctx: str) -> None:
    parts = urlsplit(u)
    if parts.scheme not in {"http", "https"} or not parts.hostname:
        fail(f"{ctx}: invalid URL '{u}'")
    host = parts.hostname.lower()
    if host in SECONDARY_REPOST_DOMAINS or any(host.endswith("." + d) for d in SECONDARY_REPOST_DOMAINS):
        fail(f"{ctx}: secondary repost portal prohibited: '{u}'")


def validate_monthly_briefs(doc: dict, nbs_months: dict, econ: dict, demand: dict) -> int:
    """Check the actual intersection, then replay each check from its labelled source field."""
    common = monthly.matched_months(nbs_months, econ)
    latest = common[0]
    briefs = doc.get("briefs", [])
    months = [b.get("targetMonth", "") for b in briefs]
    if (doc.get("latestMatchedMonth") != latest or not months or months[0] != latest
            or months != sorted(set(months), reverse=True) or not set(common).issubset(months)):
        raise ValueError(f"expected unique, descending briefs covering {common}; latest common month is {latest}")
    if doc.get("sourceFingerprint") != monthly.source_fingerprint(latest, nbs_months[latest], econ):
        raise ValueError(f"{latest} source fingerprint out of date")

    # This public series covers only some periods. A missing new YTD there is not a proxy for another month.
    demand_periods = {s["period"]: s for s in demand["china"]["national"]["sectoralPeriods"]}
    periods = {p["periodId"]: p for p in econ["monthlyMainTable"]["periods"]}
    count = 0
    for b in briefs:
        ym = b["targetMonth"]
        if not monthly.MONTH.fullmatch(ym) or b.get("briefId") != f"BRIEF-ECON-{ym}":
            raise ValueError(f"invalid monthly brief ID for {ym}")
        year, mm = ym.split("-")
        for pid, key in ((ym, f"{year}年{int(mm)}月"), (f"{year}-01_{mm}", f"{year}年1—{int(mm)}月")):
            if key in demand_periods and pid in periods:
                ref = demand_periods[key]
                p = periods[pid]
                if (p.get("totalYiKWh"), p.get("totalYoYPct")) != (ref["totalYiKWh"], ref["yoyPct"]):
                    raise ValueError(f"{pid} total electricity mismatch vs electricity-demand.json")
        if ym not in common:
            if b.get("numericAudit") != monthly.pending_audit():
                raise ValueError(f"{ym} missing historical source; audit must be pending")
            continue
        replayed = monthly.audit_brief(b, nbs_months[ym], econ)
        if b.get("numericAudit") != replayed:
            raise ValueError(f"{ym} numericAudit does not match replayed checks")
        count += len(replayed["checks"])
    return count


def main() -> None:
    if not ECON_PATH.is_file():
        fail(f"missing {ECON_PATH}")
    if not BRIEF_PATH.is_file():
        fail(f"missing {BRIEF_PATH}")

    econ = json.loads(ECON_PATH.read_text(encoding="utf-8"))
    brief_doc = json.loads(BRIEF_PATH.read_text(encoding="utf-8"))

    # 1. Validate Monthly Main Table
    main_tbl = econ.get("monthlyMainTable", {})
    periods = main_tbl.get("periods", [])
    if len(periods) < 8:
        fail(f"monthlyMainTable.periods expected >=8, got {len(periods)}")

    period_ids = {p["periodId"] for p in periods}
    for req_pid in ("2026-10", "2026-01_10", "2026-09", "2026-01_09", "2026-01_06", "2026-01_02", "2025-full", "2024-full"):
        if req_pid not in period_ids:
            fail(f"missing required periodId '{req_pid}' in monthlyMainTable")

    expected_row_ids = ["total", "primary", "secondary", "sec_high_energy", "sec_high_tech_eq", "tertiary", "residential"]
    unpublished_main_cells = 0
    for p in periods:
        pid = p["periodId"]
        check_url(p["sourceUrl"], f"monthlyMainTable[{pid}]")
        clim = p.get("climateCoupling", {})
        if not clim.get("climateTag"):
            fail(f"monthlyMainTable[{pid}] missing climateCoupling.climateTag")
        rids = [r["id"] for r in p["sectors"]]
        if rids != expected_row_ids:
            fail(f"monthlyMainTable[{pid}] sector row order mismatch: {rids}")
        monthly.check_sector_pulls(p)
        by_id = {r["id"]: r for r in p["sectors"]}
        pull_sum = sum(float(by_id[k]["pullPp"]) for k in ("primary", "secondary", "tertiary", "residential"))
        if abs(pull_sum - float(p["totalYoYPct"])) > 0.16:
            fail(f"monthlyMainTable[{pid}] pull sum {pull_sum:.2f} != totalYoYPct {p['totalYoYPct']}")
        for r in p["sectors"]:
            if r["status"] == "unpublished":
                unpublished_main_cells += 1
                if r["yiKWh"] != "未发布" or r["yoyPct"] != "未发布":
                    fail(f"monthlyMainTable[{pid}].{r['id']} unpublished row must strictly use '未发布'")

    if unpublished_main_cells < 5:
        fail("expected unpublished sub-period rows in monthlyMainTable to strictly show '未发布' without interpolation")

    # Keep the original historical comparison, independently of which issue is newest.
    demand = json.loads(DEMAND_JSON.read_text(encoding="utf-8"))
    if not any(s["period"] == "2026年1—10月" for s in demand["china"]["national"]["sectoralPeriods"]):
        fail("missing historical 2026年1—10月 reference in electricity-demand.json")

    # 2. Validate 6 Emerging Sub-Sectors Table
    emerg = econ.get("emergingSubsectorsTable", {})
    subs = emerg.get("subsectors", [])
    if len(subs) != 6:
        fail(f"expected 6 emerging subsectors, got {len(subs)}")
    req_sub_names = {
        "新能源汽车整车制造",
        "光伏设备及元器件制造",
        "风能原动设备制造",
        "锂离子电池制造",
        "互联网数据服务（算力中心）",
        "充换电服务业",
    }
    if {s["name"] for s in subs} != req_sub_names:
        fail(f"emerging subsector names mismatch: {[s['name'] for s in subs]}")

    cal = emerg.get("caliberDistinction", {})
    if "三新" not in cal.get("sanXinIndustrial", "") or "新三样" not in cal.get("xinSanYangExport", ""):
        fail("emergingSubsectorsTable missing NBS '三新' vs Customs '新三样' caliber distinction")

    cols = [c["colId"] for c in emerg.get("columns", [])]
    emerg_pub = 0
    emerg_unpub = 0
    for s in subs:
        if not s.get("sourceOrg") or not s.get("realFrequency") or not s.get("frequencyBadge"):
            fail(f"{s['id']} missing sourceOrg/realFrequency/frequencyBadge")
        obs = s.get("observations", {})
        for cid in cols:
            if cid not in obs:
                fail(f"{s['id']} missing column {cid}")
            cell = obs[cid]
            if cell["status"] == "unpublished":
                emerg_unpub += 1
                if cell["display"] != "未发布":
                    fail(f"{s['id']}[{cid}] unpublished cell must display '未发布', got '{cell['display']}'")
            elif cell["status"] == "published":
                emerg_pub += 1
                check_url(cell["sourceUrl"], f"{s['id']}[{cid}]")
            else:
                fail(f"{s['id']}[{cid}] invalid status '{cell['status']}'")

    if emerg_pub < 15 or emerg_unpub < 20:
        fail(f"unexpected emerging cell distribution: pub={emerg_pub}, unpub={emerg_unpub}")

    # 3. Validate 12 Key Industrial Products & 4 Statistical Guardrails
    ind_cmp = econ.get("industrialProductsComparison", {})
    prods = ind_cmp.get("products", [])
    if len(prods) != 12:
        fail(f"expected 12 NBS key industrial products, got {len(prods)}")

    req_prod_names = {
        "粗钢",
        "生铁",
        "水泥",
        "平板玻璃",
        "十种有色金属",
        "原铝（电解铝）",
        "化学纤维",
        "太阳能电池（光伏电池）",
        "新能源汽车",
        "集成电路",
        "工业机器人",
        "微型计算机设备",
    }
    if {pr["name"] for pr in prods} != req_prod_names:
        fail(f"12 industrial product names mismatch: {[pr['name'] for pr in prods]}")

    for pid_key, u in ind_cmp.get("sourceUrls", {}).items():
        check_url(u, f"industrialProductsComparison.sourceUrls[{pid_key}]")

    for pr in prods:
        for req_p in ("2026-10", "2026-01_10", "2026-01_02", "2026-01_06", "2025-full"):
            p_entry = pr.get("periods", {}).get(req_p)
            if not p_entry or not isinstance(p_entry.get("officialComparableYoYPct"), (int, float)):
                fail(f"product {pr['name']} missing officialComparableYoYPct for {req_p}")

    guards = ind_cmp.get("fourStatisticalGuardrails", [])
    if len(guards) != 4:
        fail(f"expected 4 statistical guardrails, got {len(guards)}")

    alerts = ind_cmp.get("provincialSelfGenAlerts", {})
    if alerts.get("distributedPvProvinces", {}).get("shortCodes") != ["鲁", "苏", "浙", "冀", "粤"]:
        fail("distributedPvProvinces must strictly list ['鲁', '苏', '浙', '冀', '粤']")
    if alerts.get("captivePowerProvinces", {}).get("shortCodes") != ["鲁", "疆", "蒙", "桂", "滇"]:
        fail("captivePowerProvinces must strictly list ['鲁', '疆', '蒙', '桂', '滇']")

    macro_oct = ind_cmp.get("macroPriceReference", {}).get("periods", {}).get("2026-10", {})
    if macro_oct.get("ppiYoYPct") != 5.7 or macro_oct.get("retailNominalYoYPct") != 0.4:
        fail("macroPriceReference[2026-10] PPI/retail actuals mismatch")

    # 4. Validate Monthly Power-Economy Coupling Briefs
    briefs = brief_doc.get("briefs", [])
    if not {"2026-09", "2026-10"}.issubset({b.get("targetMonth") for b in briefs}):
        fail("missing historical monthly briefs for September or October 2026")
    try:
        checked = validate_monthly_briefs(brief_doc, monthly._load_nbs_months(ENERGY_CSV), econ, demand)
    except (ValueError, KeyError, TypeError, IndexError) as exc:
        fail(str(exc))

    for b in briefs:
        for src in b.get("sources", []):
            check_url(src["url"], f"{b['briefId']}.sources")

    print(
        f"[BATCH4-VALID-OK] periods={len(periods)} (unpubMainRows={unpublished_main_cells}) | "
        f"emerging=6 (pubCells={emerg_pub}, unpubCells={emerg_unpub}) | "
        f"products={len(prods)} | guardrails=4 | DPV=鲁苏浙冀粤 & Captive=鲁疆蒙桂滇 | "
        f"monthlyBriefs={len(briefs)} (latest={brief_doc['latestMatchedMonth']}, replayedLocalFields={checked}; not a full-text audit)"
    )


if __name__ == "__main__":
    main()
