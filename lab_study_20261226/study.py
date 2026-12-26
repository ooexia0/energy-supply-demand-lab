"""One public-data research exercise. All evidence is already in the selected lab revision."""
import hashlib,json,math,re
from pathlib import Path
ROOT=Path(__file__).resolve().parent
SITE=ROOT.parent
if SITE.name=='assistant-work-1226' and ROOT.name=='trial':SITE=SITE.parent/'presentation-1226'/'source'
FILES=('data/econ/nea-actuals.json','data/econ/power-economy-monitor.json','data/econ/annual-review.json','data/tracking/projects.json')
def compact(x):return json.dumps(x,ensure_ascii=False,separators=(',',':'),sort_keys=True,allow_nan=False)
def digest(obj):return hashlib.sha256(compact(obj).encode()).hexdigest()
def check(x):
 if not x:raise ValueError('Research record check failed')
def val(x):return round(x,4)
def delta(z):return z[0]*z[1]/(100+z[1])
def num(t):return type(t)in (float,int) and math.isfinite(t)
def inputs():
 data=[json.loads((SITE/f).read_text('utf-8-sig'))for f in FILES]
 nea,archive,annual,projects=data
 note=next(k for k in nea if k['month']=='2026-11')
 keys=['total','primary','secondary','tertiary','residential']
 names=['全社会','第一产业','第二产业','第三产业','城乡居民']
 monthly={}
 refs={}
 for record in archive['monthlyMainTable']['periods']:
  tag=record['periodId']
  if tag not in ('2026-09','2026-10','2026-11','2026-01_11'):continue
  q='M'+tag[-2:] if '_'not in tag else 'Y11'
  z={i['id']:[i['yiKWh'],i['yoyPct']]for i in record['sectors']if i['id']in keys}
  check(all(num(v)for k in keys for v in z[k])and abs(sum(z[k][0]for k in keys[1:])-z['total'][0])<=2)
  if q in ['M11','Y11']:
   a=note['monthly'if q=='M11'else 'cumulative']
   check(all(a[k]==z[k]for k in keys))
   z.update(charge=a['charge'],internet=a['internet'])
  monthly[q]=z
  refs[q]=[record['sourceName'],record['sourceUrl']]
 check(set(monthly)=={'M09','M10','M11','Y11'}and monthly['M11']['total']==[8720,4.3])
 months={q:{k if k not in keys else names[keys.index(k)]:v for k,v in z.items()} for q,z in monthly.items()}
 levels={}
 for q,z in monthly.items():
  denom=z['total'][0]/(1+z['total'][1]/100)
  levels[q]={names[i]:[val(delta(z[k])),val(delta(z[k])/denom*100)]for i,k in enumerate(keys[1:],1)}
 changes={name:val(levels['M11'][name][1]-levels['M10'][name][1])for name in names[1:]}
 n=monthly['M11']
 ua=delta(n['charge']);ub=delta(n['internet']);ut=delta(n['tertiary'])
 check(ut>ua+ub>0 and changes['城乡居民']>changes['第三产业'])
 codes=['GD','GX','YN','GZ','HI'];years=['2024','2025'];areas={};s={}
 for y in years:
  a={row['code']:row for row in annual['rows']if row['year']==int(y)and row['code']in ['CN']+codes}
  check(len(a)==6)
  for k,v in a.items():
   check(num(v['total']) and v['total']>0)
   refs[k+y[-2:]]=[y+'年'+v['region']+' · '+v['sourceName'],v['sourceUrl']]
  areas[y]={q['region']:q['total']for q in a.values()}
  nums={a[c]['region']:a[c]['total']for c in codes};nums['五省区合计']=sum(nums.values())
  s[y]={g:v*100/a['CN']['total']for g,v in nums.items()}
 areasDelta={k:val(s['2025'][k]-s['2024'][k])for k in s['2025']}
 inc=sum(areas['2025'][k]-areas['2024'][k]for k in areas['2025']if k!='全国')
 totalinc=areas['2025']['全国']-areas['2024']['全国']
 check(totalinc>inc>0)
 projects_by_id={x['id']:x for x in projects['projects']}
 raw={}
 for i,k in enumerate(('gd-turing','gd-hengsuan','gd-keli','gd-xinyue'),1):
  p=projects_by_id[k];e=p['events'][0];code='P'+str(i)
  match=re.search(r'预计2027年(\d+)月投产，年用电量不高于([\d.]+)万千瓦时',e['summary'])
  check(match and e['type']=='计划'and e['planned']=='2027-'+match[1].zfill(2))
  raw[code]=[p['name'],int(match[1]),float(match[2]),e['published']]
  refs[code]=[e['sources'][0]['title'],e['sources'][0]['url']]
 check(len(raw)==4 and all(x[1].startswith(('https://','http://'))for x in refs.values()))
 def estimate(d=0,r=1):
  return sum(v*(max(0,13-m-d)/12)*r for _,m,v,_ in raw.values())
 scenarios={str(d)+'个月、'+str(round(r*100))+'%':val(estimate(d,r))for d in [0,1,3]for r in [1,.5]}
 caps=sum(t[2]for t in raw.values())
 values={k:val((13-m)*v/12)for k,(_,m,v,_) in raw.items()}
 check(abs(sum(values.values())-estimate())<.0003)
 data={
 '行业':dict(资料编号=['M09','M10','M11','Y11'],口径='2026年全国。M为当月，Y11为1—11月。各项依次为电量（亿千瓦时）、同比（%）。charge为充换电服务业，internet为互联网数据服务业，两项已含在第三产业内。',原表=months,
  核算=dict(方法='按公布同比反推上年同期电量。每项为估算同比增量（亿千瓦时）、对全社会用电增长的拉动（百分点）。月度各期分母为各自上年同月全社会电量，分项合计可能有取整差异。',分项=levels,从10月到11月各项拉动变化百分点=changes,两项服务业合计增量亿千瓦时=val(ua+ub),两项占第三产业增量百分比=val((ua+ub)*100/ut),第三产业其余行业增量亿千瓦时=val(ut-ua-ub)),
  复算=dict(月度增量对照='各月单独比较第二、第三产业，再单列1—11月累计。两项服务业仅作第三产业内部拆分。',扣除城乡居民后其余行业拉动之和由10月到11月变化百分点=val(sum(v for k,v in changes.items()if k!='城乡居民')),三季度末到11月居民电量同比增速百分比=[monthly[q]['residential'][1]for q in ['M09','M10','M11']],缺项='缺同温度、同工作日和分地区可比实绩。')),
 '项目':dict(资料编号=list(raw),口径='广州四个算力项目。依次为项目名、预计2027年投产月份、节能审查中年用电上限（万千瓦时）、披露日。均不是实绩。',原表=raw,
  核算=dict(假设='按月初投产，等月长。年用电上限均摊至12个月，从投产月起计入至年末。仅为情景，既不是实际负荷也不是投产年法定上限。',年用电上限之和万千瓦时=val(caps),如期投产按月折算万千瓦时=values,如期投产按月合计万千瓦时=val(estimate())),
  复算=dict(方法='每个组合包含全体项目投产统一推迟的月数、运行期间用电量占按月折算值的百分比。跨年月份不计入。',情景万千瓦时=scenarios,缺项='没有分批投产、上架率、实测用电、原预测已含电量或峰时功率。')),
 '区域':dict(资料编号=[k for k in refs if k[-2:]in ['24','25']],口径='各地区分年全社会用电量（亿千瓦时）。广东、广西、云南、贵州、海南按行政区合计。使用表内公布量，省级资料部分为初步统计或媒体转引，不保证同一修订批次。',原表=areas,
  核算=dict(各年用电量占全国比重百分比={y:{k:val(t)for k,t in s[y].items()}for y in years},各省及五省区合计比重变化百分点=areasDelta,全国增量亿千瓦时=val(totalinc),五省区增量亿千瓦时=val(inc)),
  复算=dict(五省区增量占全国增量百分比=val(inc*100/totalinc),扣除广东后其余四地用电占全国比重变化百分点=val(areasDelta['五省区合计']-areasDelta['广东']),缺项='缺长时间序列、气象、行业用电结构和可比价地区生产总值，仅能比较两年。'))
 }
 return data,refs
def bulletin(data):
 out={}
 for k,v in data.items():
  pick=['M11','Y11'] if k=='行业' else list(v['原表'])
  out[k]=dict(口径=v['口径'],原表={n:v['原表'][n] for n in pick})
 return out
def check_analysis(d):
 check(list(d)==['行业','项目','区域'])
 for k in d:check(all(z in d[k] for z in ('原表','核算','复算','口径','资料编号')))
if __name__=='__main__':
 d,r=inputs();check_analysis(d)
 print('Input checks passed',digest([d,r]),len(r))
