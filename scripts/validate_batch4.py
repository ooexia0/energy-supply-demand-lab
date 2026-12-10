#!/usr/bin/env python3
"""Strict automated validator for Batch 4 ('Power-to-Economy' Monitor & Monthly Coupling Brief)."""
from __future__ import annotations

import csv
import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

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

    # Verify parity with electricity-demand.json
    demand = json.loads(DEMAND_JSON.read_text(encoding="utf-8"))
    nea_periods = {sp["period"]: sp for sp in demand["china"]["national"]["sectoralPeriods"]}
    p_ytd10 = next(p for p in periods if p["periodId"] == "2026-01_10")
    if p_ytd10["totalYiKWh"] != nea_periods["2026年1—10月"]["totalYiKWh"] or p_ytd10["totalYoYPct"] != nea_periods["2026年1—10月"]["yoyPct"]:
        fail("2026-01_10 total electricity mismatch vs electricity-demand.json")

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
    if brief_doc.get("latestMatchedMonth") != "2026-10":
        fail(f"expected latestMatchedMonth='2026-10', got {brief_doc.get('latestMatchedMonth')}")
    briefs = brief_doc.get("briefs", [])
    if len(briefs) < 2:
        fail(f"expected >=2 compiled monthly briefs (2026-10 and 2026-09), got {len(briefs)}")

    b_oct = briefs[0]
    if b_oct.get("briefId") != "BRIEF-ECON-2026-10" or not b_oct.get("triggerStatus", {}).get("dualSourceReady"):
        fail("first brief must be BRIEF-ECON-2026-10 with dualSourceReady=True")

    with ENERGY_CSV.open(encoding="utf-8-sig") as f:
        csv_rows = [r for r in csv.DictReader(f) if r.get("统计期") == "2026-10" and r.get("地区") == "全国"]
    csv_gen = next(r for r in csv_rows if r.get("指标") == "规模以上工业发电量")
    csv_hydro = next(r for r in csv_rows if r.get("指标") == "水力发电量")

    oct_blob = json.dumps(b_oct, ensure_ascii=False)
    for token in ("8,709", "89,442", "+1.6%", "+3.7%", str(csv_gen["当月值"]), f"{csv_gen['同比(%)']}%", f"{csv_hydro['同比(%)']}%", "+59.4%", "+34.7%"):
        if token not in oct_blob:
            fail(f"BRIEF-ECON-2026-10 missing verified numeric anchor '{token}'")

    for b in briefs:
        for src in b.get("sources", []):
            check_url(src["url"], f"{b['briefId']}.sources")

    print(
        f"[BATCH4-VALID-OK] periods={len(periods)} (unpubMainRows={unpublished_main_cells}) | "
        f"emerging=6 (pubCells={emerg_pub}, unpubCells={emerg_unpub}) | "
        f"products={len(prods)} | guardrails=4 | DPV=鲁苏浙冀粤 & Captive=鲁疆蒙桂滇 | "
        f"monthlyBriefs={len(briefs)} (latest={brief_doc['latestMatchedMonth']}, 100% numeric parity)"
    )


if __name__ == "__main__":
    main()
