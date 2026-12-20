#!/usr/bin/env python3
"""Batch 3 CI Validator (`validate_batch3.py`).

Enforces:
1. `data/planning/domestic-plans.json`:
   - Exact 19 ledgers: 4 national top-level + 5 Southern provinces (粤桂滇黔琼) + 10 benchmark provinces
     (苏浙鲁川鄂皖蒙晋甘新).
   - Every referenced `inPlatformPolicyIds` exists in `data/policies.json`.
   - Every provincial 2025 completion figure matches `assets/public-data/electricity-demand.json`.
   - Triple anti-rot URLs (`portalDirectoryUrl`, `directDocUrl`, `archiveFallbackUrl` on `web.archive.org`)
     + `lastLinkVerifiedDate` + zero secondary repost portals.
2. `data/planning/international-plans.json`:
   - Exact 42 plans: 19 Tier-1 (美欧日韩) + 23 Tier-2 (南亚/东南亚/新兴代表与国际组织).
   - Explicit `calendarBasis` (Japan, India, Australia explicitly flagged as 财年!) and `elecMetricBasis`.
   - Triple anti-rot URLs + `lastLinkVerifiedDate` + zero secondary repost portals.
3. `data/views/forecast-comparisons-split.json`:
   - Split cleanly into `shortTerm2026_2027` and `midLongTerm2030_2060`.
   - `midLongTerm2030_2060` explicitly carries BOTH `wholeSocietyPeakLoad` (全社会最大负荷) and
     `dispatchPeakLoad` (统调最高用电负荷) columns plus `scenarioAssumption`.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import auto_publish_verified as apv  # noqa: E402


def _check_url(u: str, label: str = "") -> None:
    info = urlsplit(str(u or "").strip())
    assert info.scheme in {"http", "https"} and info.hostname, f"Invalid URL: {u}"
    assert not apv.is_secondary_repost_source(u, label), f"Secondary repost portal forbidden: {u}"


def main() -> int:
    pol_ids = {p["id"] for p in json.loads((ROOT / "data" / "policies.json").read_text("utf-8-sig"))["items"]}
    ed = json.loads((ROOT / "assets" / "public-data" / "electricity-demand.json").read_text("utf-8"))
    ed_by_name = {p["name"]: p["snapshot"]["demand2025"] for p in ed["china"]["provinces"]}

    # 1. Domestic 19 planning ledgers
    dom = json.loads((ROOT / "data" / "planning" / "domestic-plans.json").read_text("utf-8"))
    ledgers = dom.get("ledgers", [])
    assert len(ledgers) == 19, f"Expected 19 domestic planning ledgers, got {len(ledgers)}"
    nat = [x for x in ledgers if x["group"] == "national_top"]
    s5 = [x for x in ledgers if x["group"] == "south5"]
    top10 = [x for x in ledgers if x["group"] == "top10_benchmark"]
    assert len(nat) == 4 and len(s5) == 5 and len(top10) == 10, "Expected 4 national + 5 south5 + 10 benchmark"
    assert {x["regionName"] for x in s5} == {"广东", "广西", "云南", "贵州", "海南"}
    assert {x["regionName"] for x in top10} == {"江苏", "浙江", "山东", "四川", "湖北", "安徽", "内蒙古", "山西", "甘肃", "新疆"}

    for item in ledgers:
        for pid in item.get("inPlatformPolicyIds", []):
            assert pid in pol_ids, f"{item['id']} references unknown policy ID {pid}"
        _check_url(item["portalDirectoryUrl"], item["issuingBody"])
        _check_url(item["directDocUrl"], item["issuingBody"])
        assert item["archiveFallbackUrl"].startswith("https://web.archive.org/web/"), f"{item['id']} invalid archive URL"
        assert len(item.get("lastLinkVerifiedDate", "")) == 10
        for req in ("plan14thOriginal", "plan14thMidtermEval", "actual2025Completion", "plan15thTargets", "calendarBasis", "elecMetricBasis"):
            assert len(str(item.get(req) or "").strip()) >= 8, f"{item['id']} missing {req}"
        if item["group"] in {"south5", "top10_benchmark"}:
            d25 = ed_by_name[item["regionName"]]
            assert str(round(float(d25), 2)) in item["actual2025Completion"] or str(round(float(d25), 1)) in item["actual2025Completion"], (
                f"{item['id']} 2025 actual mismatch vs electricity-demand.json ({d25})"
            )

    # 2. International 42 strategic plans
    intl = json.loads((ROOT / "data" / "planning" / "international-plans.json").read_text("utf-8"))
    plans = intl.get("plans", [])
    assert len(plans) == 42, f"Expected 42 international strategic plans, got {len(plans)}"
    t1 = [x for x in plans if x["tier"] == "tier1"]
    t2 = [x for x in plans if x["tier"] == "tier2"]
    assert len(t1) == 19 and len(t2) == 23, f"Expected 19 Tier-1 + 23 Tier-2, got {len(t1)} + {len(t2)}"
    fiscal_countries = {x["countryOrOrg"] for x in plans if x.get("isFiscalYear")}
    assert {"日本", "印度", "澳大利亚"}.issubset(fiscal_countries), f"Fiscal year basis missing on JP/IN/AU: {fiscal_countries}"

    for p in plans:
        _check_url(p["portalDirectoryUrl"], p["issuingBody"])
        _check_url(p["directDocUrl"], p["issuingBody"])
        assert p["archiveFallbackUrl"].startswith("https://web.archive.org/web/"), f"{p['id']} invalid archive URL"
        assert len(p.get("lastLinkVerifiedDate", "")) == 10
        for req in ("calendarBasis", "elecMetricBasis", "targets2030", "targets2035OrLongTerm", "supplySecurityAndGridFocus"):
            assert len(str(p.get(req) or "").strip()) >= 6, f"{p['id']} missing {req}"

    # 3. Link health status file exists
    lh_path = ROOT / "data" / "planning" / "link-health-status.json"
    assert lh_path.is_file(), "Missing data/planning/link-health-status.json"
    lh = json.loads(lh_path.read_text("utf-8"))
    assert lh.get("totalPlansChecked") == 61, f"Expected 61 plans checked in link-health-status.json, got {lh.get('totalPlansChecked')}"

    # 4. Split forecast comparison tables
    fc = json.loads((ROOT / "data" / "views" / "forecast-comparisons-split.json").read_text("utf-8"))
    st_rows = fc.get("shortTerm2026_2027", [])
    ml_rows = fc.get("midLongTerm2030_2060", [])
    assert len(st_rows) >= 6, "Expected >= 6 short-term comparison rows"
    assert len(ml_rows) >= 8, "Expected >= 8 mid/long-term comparison rows"
    for r in ml_rows:
        assert r.get("referenceKind") in ("outlook", "planning", "mixed", "unverified"), (
            f"midLongTerm row missing source classification: {r.get('institution')}"
        )
        for req in ("institution", "horizonYear", "demandForecast", "wholeSocietyPeakLoad", "dispatchPeakLoad", "electrificationRate", "scenarioAssumption"):
            assert len(str(r.get(req) or "").strip()) >= 2, f"midLongTerm row missing {req}: {r}"

    print(
        f"[BATCH-3-VALIDATED] domestic_ledgers=19 (4 nat + 5 south5 + 10 top10, 100% actuals parity) | "
        f"intl_plans=42 (19 T1 + 23 T2, fiscal/calendar & triple-URL verified) | "
        f"split_forecasts={len(st_rows)} short + {len(ml_rows)} mid/long (wholeSociety vs dispatch peak split)."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
