import copy
import json
from pathlib import Path
import sys
import unittest

ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'scripts'))
import planning_evidence as plan
from trend_evidence import check_evidence


class NationalPlanningTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.docs=json.loads((ROOT/plan.INDEX).read_bytes())['documents']
        cls.card=next(c for c in json.loads((ROOT/'data/trends/domain-trends.json').read_bytes())['cards'] if c['cardId']==plan.CARD)

    def test_official_text_exact_columns_and_lower_bound(self):
        errors, fields=check_evidence(self.card)
        self.assertFalse(errors)
        self.assertEqual([r['value'] for r in fields],[5,9,5,35,50,165])
        self.assertEqual(fields,plan.evidence(self.docs))
        self.assertIn('严格大于',fields[2]['field'])

    def test_swapping_document_number_policy_level_scope_or_inequality_stops_review(self):
        for old,new in [('全国预期性','南方电网预期性'),('超过5%','达到5%'),('需求侧削峰能力','需求响应签约容量'),
                        ('不低于50%','等于50%'),('114号','1501号'),('9亿千瓦','9亿千瓦时'),('并非各省统一','即各省统一')]:
            with self.subTest(old=old):
                b=copy.deepcopy(self.card);s=b['sections']['currentStatus'];self.assertIn(old,s)
                b['sections']['currentStatus']=s.replace(old,new);self.assertTrue(check_evidence(b)[0])
        b=copy.deepcopy(self.card);b['policySources'][1]['url']=b['policySources'][0]['url'];self.assertTrue(check_evidence(b)[0])

    def test_official_records_cannot_be_interchanged(self):
        for doc,i,old,new in [('coal-capacity-1501',12,'10%','50%'),('capacity-114',23,'省级','国家'),('capacity-114',7,'不低于','等于')]:
            q=copy.deepcopy(self.docs[doc]);a=q['paragraphs'];a[i]=a[i].replace(old,new)
            with self.assertRaises(ValueError):plan.evidence({**self.docs,doc:q})
        q=copy.deepcopy(self.docs['power-plan-942']);a=q['attachments'][0]
        a['paragraphs']=[x.replace('5\t9\t预期性','9\t5\t预期性') for x in a['paragraphs']]
        with self.assertRaises(ValueError):plan.evidence({**self.docs,'power-plan-942':q})

    def test_omitted_exclusions_cross_province_annual_and_storage_limits_are_errors(self):
        for key, i, a, b in [('coal-capacity-1501',7,'不执行','也执行'),
                              ('coal-capacity-1501',12,'按合同约定','不按合同约定'),
                              ('coal-capacity-1501',12,'累计发生三次','连续发生三次'),
                              ('coal-capacity-1501',19,'2024年1月1日','2025年1月1日'),
                              ('capacity-114',11,'未参与配储','已参与配储'),
                              ('capacity-114',11,'可给予','必须给予'),
                              ('capacity-114',14,'不重复补偿','可重复补偿'),
                              ('capacity-114',22,'不得给予','允许给予'),
                              ('capacity-114',23,'应扣减','不扣减')]:
            doc=copy.deepcopy(self.docs[key]); p=doc['paragraphs']; self.assertIn(a,p[i]); p[i]=p[i].replace(a,b)
            with self.subTest(file=key,clause=i,change=a), self.assertRaises(ValueError):
                plan.evidence({**self.docs,key:doc})

    def test_mechanism_card_cannot_be_promoted_by_editing_a_label_or_losing_its_scope(self):
        cards=json.loads((ROOT/'data/knowledge/mechanism-cards.json').read_bytes())['cards']
        card=next(c for c in cards if c['id']=='MECH-07')
        plan.check_capacity_card(card, self.docs)
        for before,after in [('不含燃煤自备','包括燃煤自备'),('不能直接','可以直接'),('月内发生两次','月内发生一次')]:
            with self.subTest(before=before),self.assertRaises(ValueError):
                plan.check_capacity_card({**card,'keyParametersAndBoundaries':card['keyParametersAndBoundaries'].replace(before,after)},self.docs)
        with self.assertRaises(ValueError):plan.check_capacity_card({**card,'reviewStatus':'approved'},self.docs)
