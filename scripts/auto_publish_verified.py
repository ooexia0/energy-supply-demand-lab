#!/usr/bin/env python3
"""Automatically verify and publish pending drafts strictly from data/review/{digest,views,policies}/.

Governance Redlines (AGENTS.md Section 三, aligned with Phase-2 0b remediation):
1. Narrowed Scope: ONLY `digest` (2026精选动态), `views` (机构与两报观点摘编), and `policies` (日常单篇政策五维提要)
   are eligible for deterministic auto-publish. Knowledge mechanism cards (`knowledge`), benchmark tables,
   and statutory planning ledgers (`strategy`) MUST NEVER be auto-published here (strictly human-authored/approved).
2. Primary-Publisher Enforcement: Blocks both news aggregators (`AGGREGATORS`) and secondary portal reposts
   (`SECONDARY_REPOST_PORTALS`: 搜狐、新浪财经、东方财富、网易、同花顺、今日头条、百家号、腾讯网、凤凰网、和讯、金融界、中金在线、雪球等)
   from automatic promotion, quarantining secondary-portal candidates in `data/review/` for human verification.
3. Weekly Spot-Check Audit Trail: Automatically generates `data/review/spotcheck/weekly-spotcheck-latest.{json,md}`
   sampling recent auto-published items (with verbatim quotes & direct URLs) and recording quarantined repost counts.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data"
REVIEW = DATA / "review"
CHINA = timezone(timedelta(hours=8))

ALLOWED_AUTO_PUBLISH_SCOPES = frozenset({"digest", "views", "policies"})
FORBIDDEN_AUTO_PUBLISH_SCOPES = frozenset({"knowledge", "mechanisms", "benchmarks", "strategy", "plans"})

sys.path.insert(0, str(Path(__file__).resolve().parent))
import editorial_gate as gate  # noqa: E402
from views_collect import CATEGORIES, KINDS, THEMES, TOPICS, infer_theme, report_progress, squash  # noqa: E402
from policy_notes import issuer_label  # noqa: E402
from publish_digest import (  # noqa: E402
    AGGREGATORS, SECONDARY_REPOST_PORTALS, as_date, build_overview_brief,
    eligible_sources, is_secondary_repost_source,
    retained, sync_hotspots, valid_pub_url,
)


def trim_clean(text: str, max_len: int) -> str:
    s = re.sub(r"\s+", " ", str(text or "")).strip()
    if len(s) <= max_len:
        return s
    cut = s[: max_len - 1].rstrip("，、；：,;: ")
    return cut + ("…" if not cut.endswith("。") else "")


def enforce_scope_guard() -> None:
    """Hard guardrail preventing accidental hook-up of knowledge/strategy queues."""
    overlap = ALLOWED_AUTO_PUBLISH_SCOPES & FORBIDDEN_AUTO_PUBLISH_SCOPES
    if overlap:
        raise RuntimeError(f"Scope redline violation in auto_publish_verified: {overlap}")



def _infer_digest_project_stage(title: str, summary: str) -> str | None:
    txt = f"{title} {summary}"
    if not re.search(r"(特高压|输变电|换流站|变电站|柔直|跨省通道|直流工程|交流环网|送出工程|抽水蓄能|核电|水电站|水风光|光热电站|海上风电|燃机|气电|煤电项目|独立储能|储能项目|新能源基地|电网投资)", txt):
        return None
    if any(x in title for x in ("零售签约", "电价", "股价", "油轮", "霍尔木兹")):
        return None
    if re.search(r"(正式投产|全容量投产|建成投运|投入运行|首次并网|吊装并网|完成倒送电|新增并网|累计并网)", title):
        return "并网投产"
    if re.search(r"(开工建设|正式开工|全面开工|首基铁塔|混凝土浇筑|进入安装|加紧建设|组塔施工)", txt):
        return "开工建设"
    if re.search(r"(获核准|核准批复|决定核准|投资计划|规划新增投产)", txt):
        return "规划核准"
    return None


def auto_publish_digests() -> tuple[int, int, int]:
    digest_path = DATA / "digest.json"
    digest = json.loads(digest_path.read_text(encoding="utf-8")) if digest_path.exists() else {"schemaVersion": 1, "days": []}
    days_by_date: dict[str, dict] = {d["date"]: d for d in digest.get("days", [])}
    seen_titles = {
        re.sub(r"[\W_]+", "", it["title"].lower())[:36]
        for d in days_by_date.values()
        for it in d.get("items", [])
    }

    seen_urls = {gate.article_key(s.get('url')) for day in days_by_date.values()
                 for it in day.get('items', []) for s in it.get('sources', []) if isinstance(s, dict)}
    now = datetime.now(CHINA)
    rev_dir = REVIEW / "digest"
    if not rev_dir.is_dir():
        return 0, sum(len(d["items"]) for d in days_by_date.values()), 0

    added_items = 0
    draft_updates = []
    quarantined_reposts = 0
    for path in sorted(rev_dir.glob("*.json")):
        draft = json.loads(path.read_text(encoding="utf-8"))
        # Never reopen historical decisions or consume a manually approved draft.
        if (not gate.pending(draft, now) or not isinstance(draft.get('items'), list)
                or not isinstance(draft.get('candidates', []), list)):
            continue
        day_date = draft.get("date")
        cutoff = as_date(day_date)
        if not cutoff or cutoff.isoformat() != day_date or cutoff > now.date():
            continue
        existing_day = days_by_date.get(day_date, {
            "date": day_date,
            "process": "多源自动采集与DeepSeek深度提炼，经一手原发出处核验自动发布（每周人工抽查留痕）",
            "items": [],
        })
        existing_day_keys = {re.sub(r"[\W_]+", "", it["title"].lower())[:36] for it in existing_day["items"]}

        day_added = 0
        draft_dirty = False
        for raw in draft.get("items", []):
            if (not retained(raw) or not gate.current(raw, cutoff, now) or raw.get('autoPublication')
                    or raw.get('publishedAt') or not isinstance(raw.get('sources'), list)):
                continue
            title = trim_clean(gate.text(raw.get('title')), 54)
            summary = trim_clean(gate.text(raw.get('summary')), 350)
            if len(title) < 6 or len(summary) < 25:
                continue
            tkey = re.sub(r"[\W_]+", "", title.lower())[:36]
            if tkey in existing_day_keys or tkey in seen_titles:
                continue
            candidates = draft.get('candidates') or []
            eligible = eligible_sources({**raw, 'sources': [s for s in raw['sources'] if gate.current(s, cutoff, now)]}, cutoff)
            good_sources, urls = [], set()
            for src in eligible:
                key = gate.article_key(src['url'])
                if not gate.primary(src['url'], src['publisher']) or key in urls:
                    continue
                # Scheduled spot/technical supplements have no RSS candidate list.
                if candidates and not any(gate.matching_article(src, c, cutoff, now) for c in candidates):
                    continue
                urls.add(key)
                good_sources.append(src)
            if not good_sources:
                if any(isinstance(s, dict) and is_secondary_repost_source(s.get("url"), s.get("publisher"))
                       for s in raw.get("sources") or []):
                    quarantined_reposts += 1
                    raw["quarantineReason"] = "secondary_repost_portal"
                    draft_dirty = True
                continue
            if all(gate.article_key(s['url']) in seen_urls for s in good_sources[:4]):
                continue
            entry = {
                "title": title,
                "summary": summary,
                "topics": [t for t in raw.get('topics') or [] if gate.text(t)][:3] or ["电力供需"],
                "sources": good_sources[:4],
            }
            if raw.get("region"):
                entry["region"] = str(raw["region"]).strip()
            if raw.get("hotspot"):
                entry["hotspot"] = str(raw["hotspot"]).strip()
            p_stage = raw.get("projectStage") if raw.get("projectStage") in {"规划核准", "开工建设", "并网投产"} else _infer_digest_project_stage(title, summary)
            if p_stage:
                entry["projectStage"] = p_stage
                if "电力工程" not in entry["topics"]:
                    entry["topics"] = ["电力工程"] + entry["topics"][:2]
            existing_day["items"].append(entry)
            raw['autoPublication'] = gate.receipt(entry, now)
            seen_urls.update(gate.article_key(s['url']) for s in entry['sources'])
            existing_day_keys.add(tkey)
            seen_titles.add(tkey)
            added_items += 1
            day_added += 1

        if day_added:
            # Draft overviews can still contain facts from rejected or isolated items.
            existing_day["overviewBrief"] = build_overview_brief(existing_day["items"], day_date)
            days_by_date[day_date] = existing_day
            gate.mark_batch(draft, day_added == len(draft['items']), now)
        if day_added or draft_dirty:
            draft_updates.append((path, draft))

    if added_items:
        digest["days"] = sorted(days_by_date.values(), key=lambda d: d["date"], reverse=True)[:400]
        digest_path.write_text(json.dumps(digest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        sync_hotspots(digest, DATA / "hotspots.json")
    # Do not mark pending evidence as published if writing the edition failed.
    _write_updates(draft_updates)

    total_items = sum(len(d["items"]) for d in digest["days"])
    return added_items, total_items, quarantined_reposts


def _write_updates(updates):
    # An edition write must succeed before any of its review receipts advance.
    for path, draft in updates:
        path.write_text(json.dumps(draft, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def auto_publish_views() -> tuple[int, int, int]:
    views_path = DATA / "views.json"
    if not views_path.exists():
        return 0, 0, 0
    data = json.loads(views_path.read_text(encoding="utf-8-sig"))
    rows = data.setdefault('views', [])
    ids = {v['id'] for v in rows}
    pairs = {(gate.article_key(v['source']['url']), squash(v['quote'])) for v in rows}
    fields = ("id", "theme", "speaker", "speakerRole", "relay", "category", "kind", "topics", "judgement", "quote", "quoteZh", "metric", "source")
    now = datetime.now(CHINA)
    updates = []
    added = quarantined_reposts = 0
    for path in sorted((REVIEW / 'views').glob('*.json')):
        draft = json.loads(path.read_text(encoding='utf-8-sig'))
        if not isinstance(draft, dict):
            continue
        # Backfill names carry a date, not an exception to the time fence.
        check = {**draft, 'date': gate.text(draft['date']).removeprefix('backfill-')} if 'date' in draft else draft
        if not gate.pending(check, now) or not isinstance(draft.get('views'), list):
            continue
        cutoff = as_date(check['date']) if 'date' in check else now.date()
        candidates = draft.get('candidates')
        if not isinstance(candidates, list):
            continue
        file_added = 0
        draft_dirty = False
        for view in draft['views']:
            if (not gate.current(view, cutoff, now) or view.get('decision') not in (None, '', 'pending', 'approved')
                    or view.get('autoPublication') or view.get('publishedAt') or view.get('status') == 'published'):
                continue
            src = view.get('source')
            if not gate.current(src, cutoff, now):
                continue
            if is_secondary_repost_source(src.get('url'), src.get('publisher')):
                quarantined_reposts += 1
                view['quarantineReason'] = 'secondary_repost_portal'
                draft_dirty = True
                continue
            if not gate.exact_view(view, candidates, cutoff, now):
                continue
            speaker, judgement, quote = (gate.text(view.get(k)) for k in ('speaker', 'judgement', 'quote'))
            if not speaker or not judgement or not quote or len(judgement) > 80:
                continue
            if speaker in {"业内", "业内人士", "机构研报", "市场人士", "分析人士", "专家"}:
                continue
            if (gate.text(view.get('category')) not in CATEGORIES or gate.text(view.get('kind')) not in KINDS
                    or not isinstance(view.get('topics', []), list)):
                continue
            vid = gate.text(view.get('id'))
            pair = (gate.article_key(src['url']), squash(quote))
            if not vid or vid in ids or pair in pairs:
                continue
            topics = [t for t in (view.get('topics') or []) if t in TOPICS] or ['电力供需']
            theme = view.get('theme') if view.get('theme') in THEMES else infer_theme(topics, f'{judgement} {quote}')
            if theme not in THEMES:
                continue
            out = {k: view.get(k) for k in fields if view.get(k) not in (None, '', [])}
            out.update(id=vid, theme=theme, topics=topics, speaker=speaker, judgement=judgement, quote=quote,
                       category=view['category'].strip(), kind=view['kind'].strip())
            out['source'] = {k: gate.text(src[k]) for k in ('url', 'publisher', 'title')}
            out['source']['date'] = as_date(src['date']).isoformat()
            rows.append(out)
            ids.add(vid)
            pairs.add(pair)
            # Never manufacture an editorial decision from an automatic check.
            view['autoPublication'] = gate.receipt(out, now, sourceId=view['sourceId'])
            added += 1
            file_added += 1
        if file_added:
            gate.mark_batch(draft, file_added == len(draft['views']), now)
        if file_added or draft_dirty:
            updates.append((path, draft))
    if added:
        rows.sort(key=lambda v: (v['source']['date'], v['id']), reverse=True)
        data['updated'] = now.date().isoformat()
        views_path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding='utf-8')
    _write_updates(updates)
    return added, len(rows), quarantined_reposts


def auto_publish_policies() -> tuple[int, int]:
    cat_path = DATA / 'policies.json'
    if not cat_path.exists():
        return 0, 0
    catalog = json.loads(cat_path.read_text(encoding='utf-8-sig'))
    rows = catalog['items']
    by_id = {p['id']: p for p in rows}
    seen = {gate.article_key(p.get('url')) for p in rows if p.get('reviewStatus') == 'reviewed'}
    now = datetime.now(CHINA)
    index = DATA / 'policy-text' / 'index.json'
    documents = None
    updates = []
    for path in sorted((REVIEW / 'policies').glob('*.json')):
        draft = json.loads(path.read_text(encoding='utf-8-sig'))
        if not gate.pending(draft, now) or not isinstance(draft.get('highlights'), list):
            continue
        pid = gate.text(draft.get('id'))
        item = by_id.get(pid)
        if not pid or not item or item.get('reviewStatus') != 'pending' or not index.is_file():
            continue
        key = gate.article_key(item.get('url'))
        impact, ana = gate.text(draft.get('impact')), draft.get('analysis')
        if (not key or key in seen or not 0 < len(impact) <= 160 or not gate.complete_analysis(ana)
                or sum(p['id'] == pid for p in rows) != 1):
            continue
        if documents is None:
            documents = json.loads(index.read_text(encoding='utf-8-sig'))['documents']
        sections = gate.policy_sections(item, draft, documents.get(pid), now)
        accepted = gate.verified_highlights(draft, sections, now)
        if len(accepted) < 2:
            continue
        valid_hl = [draft['highlights'][i]['text'].strip() for i in accepted]
        item.update(
            highlights=valid_hl, impact=impact, analysis=ana, reviewStatus='reviewed',
            reviewedOn=now.date().isoformat(),
            locator=str(draft.get('locator') or item.get('locator') or '').strip(),
            noteProcess='DeepSeek深度起草，原文引语逐字核验自动发布（纳入每周人工抽查台账）',
        )
        if item.get('issuer') == '发文机关待复核' and draft.get('issuers'):
            item['issuer'], item['issuers'] = issuer_label(draft['issuers']), draft['issuers']
        if draft.get('relevance') in ('high', 'medium', 'low'):
            item['relevance'] = draft['relevance']
        terms = [t for t in draft.get('keyTerms') or [] if gate.text(t) and any(t in h for h in valid_hl)]
        if terms:
            item['keyTerms'] = terms
        item.pop('highlightKind', None)
        seen.add(key)
        proof = [{k: gate.text(draft['highlights'][i].get(k)) for k in ('text', 'quote', 'locator')} for i in accepted]
        draft['autoPublication'] = gate.receipt(item, now, highlightIndexes=accepted, evidence=proof)
        gate.mark_batch(draft, len(accepted) == len(draft['highlights']), now)
        updates.append((path, draft))
    if updates:
        cat_path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + "\n", encoding='utf-8')
        _write_updates(updates)
    return len(updates), sum(1 for p in rows if p.get('reviewStatus') == 'reviewed')


def _deterministic_sample(items: list[dict], key_fn, week_tag: str, max_k: int) -> list[dict]:
    ranked = sorted(
        items,
        key=lambda x: hashlib.sha256(f"{week_tag}:{key_fn(x)}".encode("utf-8")).hexdigest(),
    )
    return ranked[:max_k]


_LAYERS = {'digest': ('sampledDigest', '精选动态', 5), 'views': ('sampledViews', '各方观点', 5),
           'policies': ('sampledPolicies', '政策提要', 4)}


def _audit_pool(scope, rows, start, now):
    """Only count dated automatic receipts linked to the exact edition, never an article's source date."""
    public = {gate.fingerprint(row): (day, row) for day, row in rows}
    pool, unmatched, policy_drafts = {}, [], {}
    for path in sorted((REVIEW / scope).glob('*.json')):
        draft = json.loads(path.read_text(encoding='utf-8-sig'))
        if not isinstance(draft, dict):
            continue
        if scope == 'policies':
            records = [draft]
            policy_drafts[draft.get('id')] = (path, draft)
        else:
            records = draft.get('items' if scope == 'digest' else 'views') or []
        for i, candidate in enumerate(records):
            proof = candidate.get('autoPublication') if isinstance(candidate, dict) else None
            if not isinstance(proof, dict) or not gate.current(proof, now.date(), now):
                continue
            stamp = proof.get('publishedAt')
            if not as_date(stamp) or as_date(stamp) < start:
                continue
            sha = gate.text(proof.get('sha256'))
            day, row = public.get(sha, ('', None))
            origin = f'{scope}/{path.name}' + (f'#{i}' if scope != 'policies' else '')
            if (not row or (scope == 'digest' and day != draft.get('date'))
                    or (scope != 'digest' and row.get('id') != candidate.get('id'))):
                unmatched.append(origin)
                continue
            entry = {**row, 'publishedAt': stamp, 'sha256': sha, 'origin': origin, 'basis': 'autoPublication'}
            if scope == 'digest':
                src = row['sources'][0]
                entry.update(date=day, id=f"{day}:{row['title']}", url=src['url'], publisher=src['publisher'])
            elif scope == 'views':
                entry.update(sourceId=proof.get('sourceId'), url=row['source']['url'], publisher=row['source']['publisher'])
            else:
                entry['evidence'] = proof.get('evidence', [])
                entry['quotes'] = [h['quote'] for h in entry['evidence']]
            pool[sha] = entry
    # Older single-policy records have an explicit per-item auto process/date. A day-level
    # process or an "approved" view alone cannot identify who published an individual row.
    if scope == 'policies':
        for sha, (_, row) in public.items():
            day = as_date(row.get('reviewedOn'))
            if (sha in pool or row.get('reviewStatus') != 'reviewed' or not day or not start <= day <= now.date()
                    or not gate.text(row.get('noteProcess')).startswith('DeepSeek深度起草，原文引语逐字核验自动发布')):
                continue
            path, old = policy_drafts.get(row['id'], (None, {}))
            if old.get('autoPublication'):
                continue  # a mismatched receipt cannot fall back to the old process marker
            evidence = []
            if old.get('status') == 'published' and old.get('url') == row.get('url'):
                evidence = [{k: h.get(k, '') for k in ('text', 'quote', 'locator')} for h in old.get('highlights', [])
                            if h.get('text') in row.get('highlights', []) and h.get('quoteFound') is True and h.get('quote')]
            pool[sha] = {**row, 'sha256': sha, 'basis': 'noteProcess+reviewedOn', 'publishedAt': day.isoformat(),
                         'origin': f'policies/{path.name}' if evidence else 'policies.json', 'evidence': evidence,
                         'quotes': [h['quote'] for h in evidence]}
    return list(pool.values()), unmatched


def _ledger_md(payload, previous_md):
    lines = [f"# 自动发布内容每周人工抽查台账（{payload['weekTag']}）", '',
             f"- 统计窗口：{payload['windowStart']} 至 {payload['windowEnd']}（北京时间，含首尾）",
             '- 抽样分母：本期有逐条自动发布凭据且与正式版本一致的记录。历史政策可依据逐篇自动发布标识和核对日期入列。',
             '- 不依据报道日期、整期说明或人工核对状态推定自动发布。未能对上正式版本的凭据单列，不计入抽样。',
             '- 勾选与复核意见由人工填写；重跑前的台账保存在同目录 archive 下。', '']
    marker = '## 人工复核意见'
    # Preserve checkmarks and inline remarks only on the identical sampled version.
    prior = {line.rsplit('<!-- ', 1)[-1].split(' -->', 1)[0]: line for line in previous_md.splitlines()
             if line.startswith('- [') and '<!-- ' in line}
    for scope, (field, label, _) in _LAYERS.items():
        items = payload[field]
        count = len(payload['population'][scope])
        missing = len(payload['unmatchedReceipts'][scope])
        lines += [f'## {label}（抽样 {len(items)} / 入列 {count}，凭据不匹配 {missing}）', '']
        for entry in items:
            if scope == 'digest':
                body = f"{entry['title']}：{entry['summary']}"
            elif scope == 'views':
                body = f"{entry['speaker']}：{entry['judgement']} · 原文：「{entry['quote']}」"
            else:
                quotes = '；'.join(f'「{q}」' for q in entry['quotes']) or '旧稿未留可对应的引语，待核'
                body = f"{entry.get('title') or entry['id']}：{entry.get('impact') or '旧稿未留影响说明'} · 原文：{quotes}"
            key = entry['sha256']
            link = f"[原文核对]({entry['url']})" if valid_pub_url(entry.get('url')) else '旧稿原发链接待核'
            lines.append(prior.get(key, f"- [ ] {body}（{link}） <!-- {key} -->"))
        lines.append('')
    counts = payload['quarantinedSecondaryRepostsThisRun']
    lines += [f"本轮拦截二次转载：动态 {counts['digest']} 条、观点 {counts['views']} 条。", '', marker]
    notes = previous_md.partition(marker)[2] or '\n'
    return '\n'.join(lines) + notes


def generate_weekly_spotcheck_ledger(quarantined_digest: int, quarantined_views: int) -> Path:
    now = datetime.now(CHINA)
    start = now.date() - timedelta(days=6)
    year, week, _ = now.isocalendar()
    week_tag = f'{year}-W{week:02d}'
    spot_dir = REVIEW / 'spotcheck'
    spot_dir.mkdir(parents=True, exist_ok=True)
    json_out = spot_dir / 'weekly-spotcheck-latest.json'
    md_out = json_out.with_suffix('.md')
    raw_json = json_out.read_bytes() if json_out.exists() else b''
    raw_md = md_out.read_bytes() if md_out.exists() else b''
    old = json.loads(raw_json) if raw_json else {}
    previous = old if old.get('weekTag') == week_tag else {}
    previous_md = raw_md.decode('utf-8-sig').replace('\r\n', '\n') if previous else ''

    def load(name, key):
        path = DATA / f'{name}.json'
        return json.loads(path.read_text('utf-8-sig')).get(key, []) if path.exists() else []

    rows = {
        'digest': [(d['date'], it) for d in load('digest', 'days') for it in d.get('items', [])],
        'views': [('', v) for v in load('views', 'views')],
        'policies': [('', p) for p in load('policies', 'items')],
    }
    inventory = {}
    for scope in ('digest', 'views'):
        sources = [r.get('sources') if scope == 'digest' else [r.get('source') or {}] for _, r in rows[scope]]
        inventory[scope] = sum(1 for group in sources if group and all(
            is_secondary_repost_source(s.get('url'), s.get('publisher')) for s in group))
    payload = {
        **previous, 'schemaVersion': 2, 'weekTag': week_tag, 'windowStart': start.isoformat(),
        'windowEnd': now.date().isoformat(), 'allowedAutoPublishScopes': sorted(ALLOWED_AUTO_PUBLISH_SCOPES),
        'quarantinedSecondaryRepostsThisRun': {'digest': quarantined_digest, 'views': quarantined_views},
        'historicalSecondaryRepostInventory': inventory, 'recentPublishedCounts': {},
        'population': {}, 'unmatchedReceipts': {}, 'coverage': {},
    }
    for scope, (field, _, limit) in _LAYERS.items():
        pool, unmatched = _audit_pool(scope, rows[scope], start, now)
        payload['unmatchedReceipts'][scope] = unmatched
        payload['population'][scope] = [{k: row[k] for k in ('id', 'sha256', 'publishedAt', 'origin', 'basis')}
                                        for row in pool]
        prior = {row.get('sha256'): row for row in previous.get(field, []) if row.get('sha256')}
        # Sampling is stable within the week: fill vacancies, never evict an annotated item for a new arrival.
        by_sha = {row['sha256']: row for row in pool}
        keep = [by_sha[sha] for sha in prior if sha in by_sha]
        fresh = [x for x in pool if x['sha256'] not in prior]
        sample = keep + _deterministic_sample(fresh, lambda x: x['sha256'], week_tag, max(0, limit - len(keep)))
        payload[field] = [{**prior.get(x['sha256'], {}), **x} for x in sample]
        payload['recentPublishedCounts'][scope + '7d'] = len(pool)
        payload['coverage'][scope] = {'sampled': len(sample), 'denominator': len(pool)}

    rendered = _ledger_md(payload, previous_md)
    if payload == old and rendered == previous_md:
        return md_out
    if raw_json or raw_md:
        # Byte-exact paired snapshots preserve even free-form notes and legacy samples when the window changes.
        archive = spot_dir / 'archive'
        archive.mkdir(exist_ok=True)
        tag = gate.text(old.get('weekTag'))
        prefix = tag if re.fullmatch(r'\d{4}-W\d{2}', tag) else 'legacy'
        version = hashlib.sha256(raw_json + b'\0' + raw_md).hexdigest()[:20]
        for ext, content in [('json', raw_json), ('md', raw_md)]:
            target = archive / f'{prefix}-{version}.{ext}'
            if content and not target.exists():
                target.write_bytes(content)
    json_out.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    md_out.write_text(rendered, encoding='utf-8')
    return md_out


def main() -> None:
    enforce_scope_guard()
    d_add, d_tot, d_quar = auto_publish_digests()
    v_add, v_tot, v_quar = auto_publish_views()
    if os.environ.get('GITHUB_WORKFLOW') == 'Views collection':
        report_progress(f'观点库实际新增 {v_add} 条，累计 {v_tot} 条，隔离二次转载 {v_quar} 条。',
                        warning=v_add == 0)
    p_add, p_tot = auto_publish_policies()
    spot_md = generate_weekly_spotcheck_ledger(d_quar, v_quar)
    print(
        f"[AUTO-PUBLISH] digest: +{d_add} items (total {d_tot}, quarantined_reposts={d_quar}) | "
        f"views: +{v_add} exact-verified views (total {v_tot}, quarantined_reposts={v_quar}) | "
        f"policies: +{p_add} verbatim-verified 5D notes (reviewed {p_tot}) | "
        f"spotcheck={spot_md.relative_to(ROOT)}"
    )


    try:
        import evolve_hotspots
        evolve_hotspots.main_programmatic(use_deepseek=bool(os.environ.get("DEEPSEEK_API_KEY")))
    except Exception as exc:
        print(f"[auto_publish_verified] evolve_hotspots error: {exc}", file=sys.stderr)
        raise


if __name__ == "__main__":
    main()
