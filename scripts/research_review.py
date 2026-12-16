"""Read-only review register for local handoff. Not a publisher or identity service.

python -B scripts/research_review.py [--history] [--decisions FILE] [--require-complete]
Writes JSON to stdout only. Keep exports and names outside the site and repository.
"""
from __future__ import annotations

import argparse
from functools import lru_cache
import hashlib
import json
from pathlib import Path
import re
import sys
import unicodedata

ROOT = Path(__file__).resolve().parents[1]
if __package__:
    sys.path.insert(0,str(ROOT/'scripts'))
import generate_weekly_reference_brief as week
import weekly_reading

CHECKS = ('scope', 'sources', 'reasoning', 'limitations')
EDITION = '2026-12-14'


def today():
    return week.dt.datetime.now(week.CHINA).date().isoformat()


def fingerprint(body, evidence):
    data = json.dumps([body, evidence],sort_keys=True,ensure_ascii=False,separators=(',',':'),allow_nan=False)
    return hashlib.sha256(data.encode()).hexdigest()


def reject_self_approval(record):
    labels = ' '.join(str(record.get(k,'')) for k in ('reviewBadge','toolbarStatusText','approval','reviewStatus'))
    if (record.get('reviewStatus') not in (None,'pending','pending_manual_review') or
            any(k in record for k in ('approvedSha256','approvedBy','signedBy','reviewedOn')) or
            re.search('人工(?:终审|审核|复核)通过|已(?:正式)?(?:签发|审定|批准)|正式发布|核验率100%',labels)):
        raise ValueError('稿内标记不能替代独立复核记录')


def load(name):
    return json.loads((ROOT/name).read_bytes())


def inventory(history=False):
    from trend_evidence import check_evidence
    from validate_batch4 import validate_monthly_briefs
    from validate_batch5 import validate_short_term, validate_weekly
    from generate_monthly_econ_brief import _load_nbs_months
    from planning_evidence import check_capacity_card, DOCS
    from south_monthly import compile_study

    from decision_readings import compose
    readings = compose()
    items = []
    seen = set()
    @lru_cache(maxsize=None)
    def digest_file(name):
        file = (ROOT/name).resolve()
        if not file.is_relative_to(ROOT) or file.suffix not in ('.json','.csv','.zip','.pdf'):
            raise ValueError('需核对站内资料位置：'+name)
        return hashlib.sha256(file.read_bytes()).hexdigest()

    def add(group,uid,route,title,body,refs,question,*,files=(),evidence=None,block='',extra_date=''):
        if uid in seen or not uid or not refs or not all(r.get('url') and r.get('title') for r in refs):
            raise ValueError(f'{uid}：目录重复或缺少资料定位')
        seen.add(uid)
        if group != '周报':
            reject_self_approval(body)
        if uid in readings:
            note = readings[uid]
            reject_self_approval(note)
            evidence = [evidence, note]
            title = note['title']
            extra_date = note['date']
            refs = list(refs)
            # Include textual citations too, not just the four headline statistics.
            linked = list(body.get('evidenceSources',{}).values()) + [dict(title=t,url=u) for t,u in note['sources']]
            for ref in linked:
                if not any(ref['url']==old['url'] for old in refs):
                    refs.append(ref)
            question = f"审校稿：{note['title']}。复算“{note['caption']}”，核对建议成立的前提。{question}"
        revision = max(EDITION, extra_date, body.get('compiledDate',''),body.get('correction',{}).get('date',''))
        basis = {'files':{f:digest_file(f) for f in files},'refs':refs,'evidence':evidence,
                 'edition':EDITION,'checklist':CHECKS,'question':question,'block':block,'route':route}
        items.append(dict(id=uid,group=group,title=title,route=route,refs=refs,question=question,block=block,
                          revision=revision,digest=fingerprint(body,basis)))

    econ_path='data/econ/power-economy-monitor.json'
    annex='data/econ/south-monthly-sources.json'
    world='assets/public-data/world-energy.json'
    demand='assets/public-data/electricity-demand.json'
    policy='data/policy-text/index.json'
    econ=load(econ_path)
    short=load('data/short-term/short-term-reports.json')
    validate_short_term(short)
    for b in short['reports']:
        refs = [b['evidenceSources'][k] for k in dict.fromkeys(k for m in b['keyMetrics'] for k in m['sourceIds'])]
        add('短期专报',b['id'],'#short-term/'+b['id'],b['regionName']+'｜'+b['headlineJudgment'].split('。')[0],
            b,refs,b['boundary'],files=[econ_path,annex,'data/lab-series/batch-3-02.zip'])
    monthly=load('data/briefs/monthly-power-econ-briefs.json')
    validate_monthly_briefs(monthly,_load_nbs_months(),econ,load(demand))
    for b in monthly['briefs']:
        checks=b['numericAudit']['checks']
        add('月报',b['briefId'],'#briefs/'+b['briefId'],b['periodTitle'],b,b['sources'],
            f'逐项复算当月、累计及分项拉动。底表仅覆盖{len(checks)}项，另核原文、解释及勘误时点。',
            files=[econ_path,'data/energy-statistics.csv'],block='' if checks else '该历史期缺同期双源资料。')
    weekly=load('data/briefs/weekly-reference-briefs.json')
    validate_weekly(weekly)
    notes=weekly_reading.reading_notes(weekly)
    for b in weekly['briefs']:
        uid=b['briefId']
        differences=[n for n in notes if n['briefId']==uid]
        refs=[dict(title=v.get('title') or v['publisher'],url=v['url']) for k in ('curatedDynamics','policyHighlights','pressAndAgencyViews') for v in b[k]]
        add('周报',uid,'#briefs/'+uid,b['periodTitle'],b,refs,
            '逐条核对原发日、截止日、原文和统计窗口。'+('重点核对第四条机构观点的残句、原刊及校读附注。' if differences else ''),
            evidence=differences,block='缺截止日完整快照，保留可追溯摘录，不恢复当时的全部判断。' if b['historyStatus']=='incomplete' else '')
    for b in load('data/briefs/special-research-reports.json')['briefs']:
        add('专项',b['briefId'],'#briefs/'+b['briefId'],b['shortTabTitle'],b,b['sources'],
            '逐表核对基准年、投产节奏、单位、利用率及重复计算。机构情景不等同于本平台正式预测。',
            files=b['numericAudit']['sourceFiles'])
    south=compile_study(econ)
    add('南方研究','SOUTH-'+south['period'],'#econ/south','南方经营区累计与五省区当月用电',south,
        list(south['sources'].values()),'核实云南、贵州缺项及广西初步数，不能用累计差分代替单月直接记录。',
        files=[econ_path,annex,'data/lab-series/batch-3-02.zip'])
    scoped,columns=0,0
    for c in load('data/trends/domain-trends.json')['cards']:
        errors,fields=check_evidence(c)
        if errors:raise ValueError(c['cardId']+str(errors))
        scoped+=int(bool(fields));columns+=len(fields)
        refs=c.get('policySources') or [dict(title=a['label'],url=a['route']) for a in c['computedAnchors']]
        add('趋势',c['cardId'],'#trends/'+c['targetId']+'-'+c['domainId'],c['targetName']+'｜'+c['domainName'],c,refs,
            f'本次核对对象和口径的字段为{len(fields)}项。其余数字、因果推断和展望逐段回查，不能凭数字匹配签发。',
            files=[world,demand]+([policy] if c.get('policySources') else []),evidence=fields)
    card,=[c for c in load('data/knowledge/mechanism-cards.json')['cards'] if c['id']=='MECH-07']
    docs=load(policy)['documents']
    check_capacity_card(card,docs)
    add('制度卡','MECH-07','#knowledge/mechanisms-MECH-07',card['title'],card,card['basisDocuments'],
        '逐项核对1501号二（四）、114号二（三）、三（二）（三）和五（二）（三）。分清月内阶梯、年度资格、适用机组和生效时点。',
        evidence=[docs[k] for k in ('coal-capacity-1501','capacity-114')],block='未附适用省份、时段和机组的现行实施细则，不确认地方结算标准。')
    plans=load('data/planning/china-15fyp-panorama.json')
    add('规划台账','PLAN-15FYP','#policy/15fyp','全国规划指标及31省区分组',plans,
        [dict(title=name,url=url) for name,url in [DOCS['power-plan-942']]],
        '核承载能力5亿至9亿千瓦，区分预期性与约束性指标；按31省区同一分母复算四类用电占比。',
        files=['assets/public-data/provincial-supply-demand-atlas.json'],evidence=docs['power-plan-942'])
    return dict(edition=EDITION,checks=list(CHECKS),items=items,scopedTrends=scoped,scopedFields=columns,
                history=weekly_reading.replay(weekly,notes) if history else None)


def inspect(pack, decisions):
    """Check completeness, not authenticity. Missing or invalid entries never count."""
    expected={r['id']:r for r in pack['items']}
    if not expected or len(expected)!=len(pack['items']) or not isinstance(decisions,list):
        raise ValueError('复核清单为空、重复或格式不符')
    pending = {k:(r['block'] or '尚无复核意见') for k,r in expected.items()}
    seen=set()
    for d in decisions:
        uid=d['id']
        if uid not in expected or uid in seen:raise ValueError('复核编号未知或重复：'+str(uid))
        seen.add(uid)
        row=expected[uid]
        if row['block']:continue
        names=[d.get(key) for key in ('author','reviewer')]
        if d.get('digest')!=row['digest']:reason='正文或依据版本不同'
        elif d.get('status')!='checked':reason='待核、退回或需补资料'
        elif (not all(week._named_reviewer(n) for n in names) or
              len({re.sub(r"[\s.·'-]",'',unicodedata.normalize('NFKC',n).casefold()) for n in names})!=2):reason='主笔和复核人须分别署名'
        elif (not week._calendar_date(d.get('reviewedOn')) or not row['revision']<=d['reviewedOn']<=today()):reason='复核日期与版本不符'
        elif (not isinstance(d.get('note'),str) or not d['note'].strip() or not isinstance(d.get('checks'),dict)
              or not all(d['checks'].get(k) is True for k in CHECKS)):reason='需逐项确认并留明复核依据'
        else:
            pending.pop(uid)
            continue
        pending[uid]=reason
    return dict(total=len(expected),checked=len(expected)-len(pending),pending=pending,complete=not pending,
                note='只核对记录与版本，不验证签名身份，不替代审批，不触发发布。')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--history',action='store_true')
    parser.add_argument('--decisions',type=Path)
    parser.add_argument('--require-complete',action='store_true')
    args=parser.parse_args()
    pack=inventory(args.history)
    decisions=json.loads(args.decisions.read_bytes()) if args.decisions else []
    result=inspect(pack,decisions)
    print(json.dumps({'inventory':pack,'review':result},ensure_ascii=False,indent=2,allow_nan=False))
    if args.require_complete and not result['complete']:sys.exit(2)
