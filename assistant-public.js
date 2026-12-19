/* 公开研判为逐项核对后的摘编。保留生成当时的公开证据和模型表，不存储浏览者提问。
   生成记录 https://github.com/ooexia0/energy-supply-demand-lab/actions/runs/50496528451 */
(function(g){
'use strict';
const records=[
  {
    "id": "nuclear",
    "title": "广东核电证书与减排目标",
    "date": "2026-12-19",
    "model": "deepseek-flash",
    "question": "广东如果想要完成2027年的碳减排目标，其在核电零碳电力证书方面可以做什么吗？",
    "analysis": {
      "summary": "广东可先核清2027年核电交易电量和证书归属。核电零碳电力证书暂不交易，不能单独购证补足减排缺口。能否计入具体考核，还要看相应的考核指标和核算办法。",
      "findings": [
        {
          "text": "核电零碳电力证书随电量划转。用户直购或由售电公司代理购买的，证书划至用户账户。电网企业代理购买、无法明确购售电关系的，划至用户所在省级账户。通知自2027年1月1日起施行。",
          "refs": [
            "S1",
            "S5"
          ]
        },
        {
          "text": "对跨省受入核电，逐月核对广东购电合同和结算记录。省间常规交易全部结算电量均可明确“一对一”购售电关系时，按结算电量认定。否则，合同电量和结算电量按月取小。",
          "refs": [
            "S2",
            "S4"
          ]
        },
        {
          "text": "证书可用于非化石能源电力消费声明和产品碳足迹管理，与可再生能源绿证独立核发、分开统计。现有条款不足以把证书数量直接折算为碳减排量。",
          "refs": [
            "S3"
          ]
        }
      ],
      "next": "先明确考核指标和核算边界，再按月对照购售电合同、结算单与证书划转记录，分别列出可认定电量及待核部分。"
    },
    "items": [
      {
        "title": "关于核发核电零碳电力证书的通知(发改能源〔2026〕1770号)",
        "kind": "政策",
        "date": "2026-12-17",
        "source": "国家政策 · 国家发展改革委、国家能源局 · 正文第11段 · 公开日期",
        "text": "六、核电零碳电力证书随核电电量划转至相关账户，暂不交易。电力用户直接购买或售电公司代理购买核电电量的，对应证书划转至电力用户账户。电网企业代理购买核电电量、无法明确购售电关系的，对应证书划转至电力用户所在行政区域的省级账户。核电厂自发自用电量对应证书核发至核电厂营运单位账户。",
        "verified": true,
        "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202612/t20261217_1410678.html",
        "href": "#policy/auto-5c0d304b3ca320db",
        "action": "",
        "id": "S1"
      },
      {
        "title": "非化石能源电力消费核算指南（试行）（发改能源〔2026〕622号）",
        "kind": "政策",
        "date": "2026-06-01",
        "source": "国家政策 · 国家发展改革委、国家能源局、生态环境部、国家统计局、国家数据局 · 附件1 · 第11段 · 公开日期",
        "text": "对于核电电力消费量，省级行政区域受入（送出）规模、地级行政区域和电力用户下网规模以电能量交易进行认定。",
        "verified": true,
        "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202606/P020260601561979770878.pdf",
        "href": "#policy/nonfossil-622",
        "action": "",
        "id": "S2"
      },
      {
        "title": "关于核发核电零碳电力证书的通知(发改能源〔2026〕1770号)",
        "kind": "政策",
        "date": "2026-12-17",
        "source": "国家政策 · 国家发展改革委、国家能源局 · 正文第7段 · 公开日期",
        "text": "二、核电零碳电力证书是体现核能发电环境属性的证明，是核电生产与消费的基础凭证，可用于非化石能源电力消费声明（认证）、各类产品碳足迹管理等。现阶段核电零碳电力证书与可再生能源绿色电力证书独立核发管理、分开统计。",
        "verified": true,
        "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202612/t20261217_1410678.html",
        "href": "#policy/auto-5c0d304b3ca320db",
        "action": "",
        "id": "S3"
      },
      {
        "title": "非化石能源电力消费核算指南（试行）（发改能源〔2026〕622号）",
        "kind": "政策",
        "date": "2026-06-01",
        "source": "国家政策 · 国家发展改革委、国家能源局、生态环境部、国家统计局、国家数据局 · 附件1 · 第32段 · 公开日期",
        "text": "2.省间电能量交易认定量。包括省间常规电能量（含核电）交易的非化石能源电量和绿电交易电量。省间常规电能量交易所有结算电量均可明确“一对一”购售电关系的，以结算电量作为认定量；否则，以合同电量与结算电量两者“按月取小”作为认定量。绿电交易认定量以绿证结算电量为准。电能量交易认定量计入购电省份，并从售电省份相应扣除。",
        "verified": true,
        "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202606/P020260601561979770878.pdf",
        "href": "#policy/nonfossil-622",
        "action": "",
        "id": "S4"
      },
      {
        "title": "关于核发核电零碳电力证书的通知(发改能源〔2026〕1770号)",
        "kind": "政策",
        "date": "2026-12-17",
        "source": "国家政策 · 国家发展改革委、国家能源局 · 正文第15段 · 公开日期",
        "text": "本通知自2027年1月1日起施行。",
        "verified": true,
        "url": "https://www.ndrc.gov.cn/xxgk/zcfb/tz/202612/t20261217_1410678.html",
        "href": "#policy/auto-5c0d304b3ca320db",
        "action": "",
        "id": "S5"
      }
    ],
    "forecast": null
  },
  {
    "id": "south",
    "title": "五省区用电增长看哪里",
    "date": "2026-12-19",
    "model": "deepseek-flash",
    "question": "2027年南方五省区用电量预测及分省同比。哪些省份的增量和增速最值得关注？说明数据口径。",
    "analysis": {
      "summary": "按截至2026年10月的公开月表测算，2027年南方五省区用电量合计20,044.86亿千瓦时，同比增长5.14%。广东增量最大，广西增速最高。",
      "findings": [
        {
          "text": "广东预计增加554.65亿千瓦时，占五省区增量的一半以上。广西预计增长6.00%，增量为178.18亿千瓦时，居五省区第二。",
          "refs": [
            "S1",
            "S2"
          ]
        },
        {
          "text": "海南预计增长5.41%，增速略高于广东。由于基数较小，预计增加31.90亿千瓦时，对五省区增量的影响相对有限。",
          "refs": [
            "S1",
            "S2"
          ]
        },
        {
          "text": "模型采用近六个可比单月的趋势和常年气温，未叠加项目修正。上年同期基数含预测值，五省区加总未另计西电东送线损。",
          "refs": [
            "S1"
          ]
        }
      ],
      "next": "补齐后续月份实绩后重算同比，分省核实项目增量是否已计入基数。与经营区数据比较时单列西电东送线损。"
    },
    "items": [],
    "forecast": {
      "title": "2027年 · 五省区合计用电量",
      "summary": "2027年（预测）五省区合计 20,044.86 亿千瓦时，同比增长5.14%。广东增量最大，较上年同期增加554.65 亿千瓦时。",
      "asOf": "2026-10",
      "note": "公开月表截至2026年10月，电量单位为亿千瓦时，同比按同组上年同期复算。1—2月合并。采用近六个可比单月趋势与常年气温法，未叠加项目修正。同期基数含模型预测值。五省区按共同资料期加总，未另计西电东送线损，与经营区公布口径分列。",
      "columns": [
        "地区",
        "口径",
        "用电量",
        "上年同期",
        "同比",
        "增量"
      ],
      "rows": [
        [
          "五省区合计",
          "预测",
          "20,044.86",
          "19,064.98",
          "+5.14%",
          "+979.88"
        ],
        [
          "广东",
          "预测",
          "10,859.12",
          "10,304.47",
          "+5.38%",
          "+554.65"
        ],
        [
          "广西",
          "预测",
          "3,149.43",
          "2,971.25",
          "+6.00%",
          "+178.18"
        ],
        [
          "云南",
          "预测",
          "3,198.03",
          "3,070.15",
          "+4.17%",
          "+127.88"
        ],
        [
          "贵州",
          "预测",
          "2,217.01",
          "2,129.74",
          "+4.10%",
          "+87.26"
        ],
        [
          "海南",
          "预测",
          "621.27",
          "589.37",
          "+5.41%",
          "+31.90"
        ]
      ],
      "links": [
        {
          "label": "五省区月度预测",
          "href": "#load/monthly"
        },
        {
          "label": "月表与统计口径",
          "href": "#load/updates"
        }
      ]
    }
  },
  {
    "id": "compute",
    "title": "广东数据中心投产与新增用电",
    "date": "2026-12-19",
    "model": "deepseek-flash",
    "question": "广东数据中心项目投产进度如何？做用电量预测时，怎样避免将规划规模当作已投产负荷？",
    "analysis": {
      "summary": "广州四个数据中心项目披露的是预计投产月份和年用电量上限。预测2027年用电增量时，应逐项核实送电、上架和负荷爬坡进度。",
      "findings": [
        {
          "text": "图灵新智运预计2027年2月投产，节能审查列明年用电量不高于7629.33万千瓦时。可先将这一上限用于情景测算。",
          "refs": [
            "S2"
          ]
        },
        {
          "text": "琶洲算谷芯越、恒算广州和科力新能均预计2027年12月投产。即使如期投产，也不能把全年用电上限全部计入当年增量。",
          "refs": [
            "S1",
            "S3",
            "S4"
          ]
        },
        {
          "text": "仅凭节能审查意见无法确认实际投产状态。宜分别跟踪开工、验收和送电时间，再按实际运行月份和利用水平修正。",
          "refs": [
            "S1",
            "S2",
            "S3",
            "S4"
          ]
        }
      ],
      "next": "对照报装容量、送电记录和实测负荷，为各项目设置如期和延期两种情景，扣除已纳入基准预测的部分。"
    },
    "items": [
      {
        "title": "琶洲算谷芯越智算中心 · 节能审查已披露",
        "kind": "项目",
        "date": "2026-09-16",
        "source": "广东 · 广州市发展改革委 · 琶洲算谷芯越智算中心节能审查意见",
        "text": "广州市发展改革委的节能审查意见列明，项目预计2027年12月投产，年用电量不高于6381.71万千瓦时。",
        "verified": false,
        "url": "https://fgw.gz.gov.cn/zmhd/zsk/gcjs/content/post_11006749.html",
        "href": "#hotspot/projects/gd-xinyue",
        "action": "",
        "id": "S1"
      },
      {
        "title": "图灵新智运推理算力中心 · 节能审查已披露",
        "kind": "项目",
        "date": "2026-09-07",
        "source": "广东 · 广州市发展改革委 · 图灵新智运推理算力中心节能审查意见",
        "text": "广州市发展改革委的节能审查意见列明，项目预计2027年2月投产，年用电量不高于7629.33万千瓦时。",
        "verified": false,
        "url": "https://fgw.gz.gov.cn/tzgg/xmgg/content/post_10993859.html",
        "href": "#hotspot/projects/gd-turing",
        "action": "",
        "id": "S2"
      },
      {
        "title": "恒算广州智算产业赋能中心 · 节能审查已披露",
        "kind": "项目",
        "date": "2026-09-07",
        "source": "广东 · 广州市发展改革委 · 恒算广州智算产业赋能中心节能审查意见",
        "text": "广州市发展改革委的节能审查意见列明，项目预计2027年12月投产，年用电量不高于6420.53万千瓦时。",
        "verified": false,
        "url": "https://fgw.gz.gov.cn/tzgg/xmgg/content/post_10993848.html",
        "href": "#hotspot/projects/gd-hengsuan",
        "action": "",
        "id": "S3"
      },
      {
        "title": "科力新能高效低碳智算中心 · 节能审查已披露",
        "kind": "项目",
        "date": "2026-08-21",
        "source": "广东 · 广州市发展改革委 · 科力新能高效低碳智算中心节能审查意见",
        "text": "广州市发展改革委的节能审查意见列明，项目预计2027年12月投产，年用电量不高于7069.88万千瓦时。",
        "verified": false,
        "url": "https://fgw.gz.gov.cn/tzgg/xmgg/content/post_10974085.html",
        "href": "#hotspot/projects/gd-keli",
        "action": "",
        "id": "S4"
      }
    ],
    "forecast": null
  },
  {
    "id": "maintenance",
    "title": "海南凯美特检修后的电量修正",
    "date": "2026-12-19",
    "model": "deepseek-flash",
    "question": "海南凯美特检修和复产情况如何？修正月度用电量预测前还需要核实哪些信息？",
    "analysis": {
      "summary": "海南凯美特装置已恢复生产，公告没有给出确切复产日。测算月度用电影响时，应先核实实际停产天数和复产后的负荷水平。",
      "findings": [
        {
          "text": "海南装置于6月28日随上游海南炼化同步停车，原计划检修80天。上游调整安排后，检修期延长，复产时间取决于供气和检修进度。",
          "refs": [
            "S2",
            "S3"
          ]
        },
        {
          "text": "截至11月14日公告披露时，海南装置已恢复正常生产。公告中仍在检修的是安庆装置。不能把披露日直接当成海南装置复产日。",
          "refs": [
            "S1"
          ]
        },
        {
          "text": "应分月核对停产、低负荷运行和恢复生产三个阶段，避免按原计划检修天数一次性扣减电量。",
          "refs": [
            "S1",
            "S2",
            "S3"
          ]
        }
      ],
      "next": "核对复产记录、上游供气进度及停产前后的日用电量，再按实际复产时间修正相应月份。"
    },
    "items": [
      {
        "title": "海南凯美特生产装置 · 已恢复正常生产",
        "kind": "项目",
        "date": "2026-11-14",
        "source": "海南 · 凯美特气 · 子公司检修进展公告",
        "text": "截至11月14日公告披露时，海南装置已恢复正常生产。公告未列明确切复产日，同文仍在检修的是安庆装置。",
        "verified": false,
        "url": "https://epaper.cs.com.cn/zgzqb/html/2026-11/14/nw.D110000zgzqb_20261114_4-B021.htm",
        "href": "#hotspot/projects/hn-kaimeite",
        "action": "",
        "id": "S1"
      },
      {
        "title": "海南凯美特生产装置 · 确认实际停车、检修延期",
        "kind": "项目",
        "date": "2026-10-10",
        "source": "海南 · 凯美特气 · 海南装置检修进展公告",
        "text": "公司在10月公告中确认，海南装置已于6月28日开始与海南炼化同步停车。 受上游检修安排调整影响，海南装置检修时间同步延长，复产日期取决于上游供气和检修进度。",
        "verified": false,
        "url": "https://epaper.cs.com.cn/zgzqb/html/2026-10/10/nw.D110000zgzqb_20261010_7-B003.htm",
        "href": "#hotspot/projects/hn-kaimeite",
        "action": "",
        "id": "S2"
      },
      {
        "title": "海南凯美特生产装置 · 计划停车检修",
        "kind": "项目",
        "date": "2026-06-27",
        "source": "海南 · 凯美特气 · 海南装置例行停车检修公告",
        "text": "公司公告，海南装置计划从6月28日起随上游海南炼化同步停车，预计检修80天。",
        "verified": false,
        "url": "https://epaper.cs.com.cn/zgzqb/html/2026-06/27/nw.D110000zgzqb_20260627_1-B002.htm",
        "href": "#hotspot/projects/hn-kaimeite",
        "action": "",
        "id": "S3"
      }
    ],
    "forecast": null
  }
];
const normalize=s=>String(s||'').normalize('NFKC').replace(/[\s。？?!！,，]/g,'');
function exact(query,today){
  let text=normalize(query);
  // 只有相对年份和案例年份相符时才直接展开。案例本身始终使用绝对年份。
  if(/^2026-/.test(today))text=text.replace('明年','2027年');
  return records.find(x=>normalize(x.question)===text)?.id;
}
function related(query){
  if(/截至|截止|回看|起报|之前|当时|20\d\d[年./-]\d{1,2}月?/.test(query))return;
  if(/广东|广州/.test(query)&&/核电.*证书|零碳电力证书|发改能源〔2026〕1770号/.test(query))return 'nuclear';
  if(/广东|广州/.test(query)&&/数据中心|智算中心|图灵新智运|琶洲算谷/.test(query))return 'compute';
  if(/凯美特/.test(query)&&!/安庆/.test(query))return 'maintenance';
  if(/五省区|南方区域/.test(query)&&/2027年/.test(query)&&/用电|电量/.test(query))return 'south';
}
function read(id,C){
  const x=records.find(row=>row.id===id);
  if(!x)return;
  const question=x.question;
  const result=C.organize(question,x.forecast,{items:x.items});
  result.next='';result.head='';result.suggestions=[];
  const request=C.requestFor({query:question,result});
  const analysis=C.validateAnalysis(x.analysis,request);
  const publication={id,date:x.date,model:x.model,analysis};
  return {question,query:question,result,publication};
}
const api=Object.freeze({exact,related,read,entries:records.map(({id,title,date})=>({id,title,date}))});
if(typeof module==='object'&&module.exports)module.exports=api;
else g.LabPublicResearch=api;
})(globalThis);
