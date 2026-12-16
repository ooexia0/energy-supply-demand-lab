"""2026Q4 national planning note: check the archived national texts, not provincial tariffs."""
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = 'data/policy-text/index.json'
CARD = 'TREND-CHN-PLANNING'
DOCS = {
    'coal-capacity-1501': ('发改价格〔2023〕1501号','https://www.ndrc.gov.cn/xwdt/tzgg/202311/t20231110_1361899.html'),
    'capacity-114': ('发改价格〔2026〕114号','https://www.ndrc.gov.cn/xxgk/zcfb/tz/202601/t20260130_1403524.html'),
    'power-plan-942': ('发改能源〔2026〕942号','https://www.ndrc.gov.cn/xxgk/zcfb/tz/202608/t20260803_1406883.html'),
}
SHA = '4587dabc2ac4f76d7b9db7d62f72b4079f08df0ac9ad8611c43e0bf1ed3597c0'
PDF = 'https://www.ndrc.gov.cn/xxgk/zcfb/tz/202608/P020260803594268920789.pdf'
CLAUSES = [
    '发改能源〔2026〕942号附件专栏1列出全国预期性指标：配电网承载分布式新能源能力由2025年的5亿千瓦提高至2030年的9亿千瓦',
    '到2030年，需求侧削峰能力占最大负荷比重超过5%，电能占终端能源消费比重达到35%',
    '发改价格〔2026〕114号要求，煤电机组固定成本回收比例不低于50%，各地可结合实际进一步提高',
    '按发改价格〔2023〕1501号规定的固定成本标准和上述比例下限折算，每千瓦每年为165元，并非各省统一结算电价',
]
SOURCES = [{'title': name, 'url': url} for name,url in DOCS.values()] + [{'title':'942号附件 · 专栏1','url':PDF}]

def anchors():
    out=[]
    for key, label, value, unit, doc in [
        ('DIST2025','2025年配电网承载分布式新能源能力',5,'亿千瓦','power-plan-942'),
        ('DIST2030','2030年配电网承载能力预期目标',9,'亿千瓦','power-plan-942'),
        ('TFEC2030','2030年电能占终端能源消费比重预期目标',35,'%','power-plan-942'),
        ('CAPPRICE2026','煤电固定成本按回收比例下限折算',165,'元/(千瓦·年)','capacity-114'),
    ]:
        out.append(dict(anchorId='PLAN-CHN-'+key,label=label,value=value,unit=unit,
                        refEntityId='POL-DOC-'+doc,route='#policy/'+doc))
    return out


def require(ok, note):
    if not ok:
        raise ValueError(note)


# Frozen extracts, not a declaration of current provincial rules. A new text
# requires an explicit comparison including negatives, exceptions and dates.
CAPACITY_ORIGINALS = {
    'coal-capacity-1501': ((7,8,9,10,11,12,13,16,19), 'f8110ebbcf7a452c992e80283306002615a8f32d80237fbddf05e8025ac29a42'),
    'capacity-114': ((7,11,13,14,15,22,23), 'b653975e813417fb6cfe81b4a5ada6793fd3b18d2d3089149c34425b782d2783'),
}


def capacity_paragraphs(docs):
    for key,(indices,sha) in CAPACITY_ORIGINALS.items():
        name,url = DOCS[key]
        doc = docs[key]
        text = doc['paragraphs']
        require(doc['pageVerified'] is True and doc['url']==url and text.count(name)==1, key+' 文号或来源不符')
        body = '\n'.join(text[n] for n in indices)
        require(hashlib.sha256(body.encode()).hexdigest()==sha, name+' 条款变更，复核原文及适用条件后再调整引用')
    return docs['coal-capacity-1501']['paragraphs'],docs['capacity-114']['paragraphs']


def check_capacity_card(card,docs):
    old,new=capacity_paragraphs(docs)
    for key in CAPACITY_ORIGINALS:
        name,url=DOCS[key]
        require([d['url'] for d in card['basisDocuments'] if d['docCode']==name]==[url], name+' 制度卡出处错误')
    scope=card['keyParametersAndBoundaries']
    require(card['id']=='MECH-07' and card.get('reviewStatus')=='pending_manual_review' and
            '待人工终审' in card['effectiveAndCutoffDate'], '制度卡勘误须另行终审，不能沿用旧核对日期')
    require(all(part in scope for part in ('适用于合规在运的公用煤电机组，不含燃煤自备电厂、不符合国家规划或不满足能耗、环保和灵活调节能力等要求的机组',
            old[12].split('。')[1], '上述阶梯不能直接作为各省现行统一结算规则',
            '114号三（三）、五（三）及省级实施细则', '可靠容量补偿机制建立后，相关机组不再执行原有容量电价',
            '由省级价格主管部门会同有关方面明确')), '煤电适用条件、考核或机制衔接错误')
    return old,new


def capacity_excerpts(card,docs):
    old,new=check_capacity_card(card,docs)
    # Preserve the wording of the source for each distinct assessment period.
    coal = '1501号文二（四）另规定：'+old[12].split('。')[-2]+'。1501号文'+old[19].split('。')[0].removeprefix('本通知')+'。'+(
        '1501号文二（二）及114号文二（一）：固定成本标准为每年每千瓦330元，2026年起回收比例不低于50%，'
        '按下限折算为每千瓦每年165元，并非各省统一结算电价。')
    storage = ('发改价格〔2026〕114号：符合条件的电网侧独立新型储能，按顶峰能力折算的比例上限为1。适用对象及条件（国家文件摘录，地方办法待核）：二'+new[11]+
               '三（二）：'+new[14].split('。',1)[1]+ '三（三）：'+new[15].split('。')[1]+'。五（二）：'+new[22].split('。')[-2]+'。五（三）：'+new[23].split('。')[-2]+'。')
    return coal,storage


def evidence(docs):
    for key,(name,url) in DOCS.items():
        d=docs[key]
        require(d['pageVerified'] is True and d['url']==url and name in d['paragraphs'],key+' 原发链接或文号不符')
    old,new=capacity_paragraphs(docs)
    require('适用于合规在运的公用煤电机组' in old[7] and '燃煤自备电厂' in old[7] and
            '每年每千瓦330元' in old[8] and '2026年起，将各地通过容量电价回收固定成本的比例提升至不低于50%' in old[8] and
            '月内发生两次扣减当月容量电费的10%，发生三次扣减50%，发生四次及以上扣减100%' in old[12], '1501号适用范围、固定成本或考核阶梯不符')
    require('比例提升至不低于50%' in new[7] and '进一步提高' in new[7] and '可靠容量补偿机制建立后' in new[15] and
            '不再执行原有容量电价' in new[15] and '具体由省级价格主管部门会同有关方面明确' in new[23], '114号机制衔接或省级权限不符')
    pdf,=[x for x in docs['power-plan-942']['attachments'] if x['url']==PDF]
    require(pdf['sha256']==SHA and pdf['path']=='assets/policies/'+SHA[:24]+'.pdf' and
            hashlib.sha256((ROOT/pdf['path']).read_bytes()).hexdigest()==SHA, '942号附件版本不符')
    table,=[p for p in pdf['paragraphs'] if '配电网承载分布式新能源能力（亿千瓦）' in p]
    lines=[s.split('\t') for s in table.splitlines()]
    for row in [['序号','类别','指标','2025年','2030年','属性'],['1','综合','电能占终端能源消费比重','30%','35%','预期性'],
                ['8','','配电网承载分布式新能源能力（亿千瓦）','5','9','预期性'],['9','用电协同','需求侧削峰能力占最大负荷比重','>3%','>5%','预期性']]:
        require(lines.count(row)==1, '942号附件专栏1不符：'+row[2])
    return [dict(targetId='CHN',source=INDEX,field=field,period=period,unit=unit,value=value,displayValue=value) for field,period,unit,value in [
        ('power-plan-942.专栏1第8项.基期','2025','亿千瓦',5),('power-plan-942.专栏1第8项.预期','2030','亿千瓦',9),
        ('power-plan-942.专栏1第9项.预期下界（严格大于）','2030','%',5),('power-plan-942.专栏1第1项.预期','2030','%',35),
        ('capacity-114.二（一）煤电固定成本回收比例下限','2026','%',50),('coal-capacity-1501.二（二）×回收比例下限','2026','元/(千瓦·年)',330*50/100)]]


def check(card):
    try:
        require(card['cardId']==CARD and card['targetId']=='CHN' and card['domainId']=='planning' and
                card['targetName']=='中国（全国与南方五省区）','中国规划专报编号或对象不符')
        require(card['computedAnchors']==anchors() and card.get('policySources')==SOURCES, '中国规划指标、文件或引用范围不符')
        text=card['sections']['currentStatus']
        for sentence in CLAUSES:
            require(text.split('。').count(sentence)==1, '现状段须核对：'+sentence)
        all_text=''.join(card['sections'].values())
        for invalid in ('十四五”收官','容量电价统一为','与原有容量电价叠加','5.0%左右配置','南方电网将全国','按各省统一比例扣减'):
            require(invalid not in all_text, '需复核政策适用范围：'+invalid)
        require('可靠容量补偿机制建立后，相关机组不再执行原有容量电价' in all_text and
                '具体扣减办法由省级价格主管部门会同有关方面明确' in all_text,'缺少机制衔接或省级适用边界')
        return [], evidence(json.loads((ROOT/INDEX).read_bytes())['documents'])
    except (OSError,KeyError,TypeError,ValueError,IndexError) as exc:
        return ['中国规划口径：'+str(exc)], []
