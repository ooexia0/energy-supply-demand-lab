"""逐段核对润色前后的数字、日期、单位和增减方向，不通过则沿用数据生成的底稿。"""
import re

TOKEN = re.compile(
    r"(?:同比|环比|高于|低于|持平|增长|上升|上涨|增加|下降|回落|减少|下跌|拉低|下拉|拉动)"
    r"|[+−-]?\d+(?:\.\d+)?(?:万亿千瓦时|亿千瓦时|万千瓦|亿千瓦|千瓦时|千瓦|万吨|亿立方米|元/吨|元/千瓦时|个百分点|%|摄氏度·日|天|年|月|日|项|条)?"
)


def signature(text):
    normalized = re.sub(r"(?<=\d),(?=\d{3}(?:\D|$))", "", re.sub(r"\s+", "", text))
    return TOKEN.findall(normalized.replace("％", "%").replace("−", "-"))


def preserves_evidence(original, candidate):
    return (isinstance(candidate, list) and len(candidate) == len(original)
            and all(isinstance(new, str) and new.strip() and signature(old) == signature(new)
                    for old, new in zip(original, candidate)))
