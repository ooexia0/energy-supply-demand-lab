import io, csv, json, re
from urllib.request import Request,urlopen
from concurrent.futures import ThreadPoolExecutor
from openpyxl import load_workbook
urls = {
 'bpa':'https://transmission.bpa.gov/Business/Operations/Wind/OPITabularReports/WindGenTotalLoadYTD_2025.xlsx',
 'uk':'https://api.neso.energy/dataset/8f2fe0af-871c-488d-8bad-960426f24601/resource/b2bde559-3455-4021-b179-dfe60c0337b0/download/demanddata_2025.csv',
 'au':'https://www.nemweb.com.au/Reports/CURRENT/WebData/NEM/PRICEANDDEMAND/PRICE_AND_DEMAND_202501_NSW1.CSV',
 'ember':'https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_monthly.csv',
 'year':'https://files.ember-energy.org/public-downloads/generation/outputs/release_chn_subnational_generation_yearly.csv',
 'map':'https://geo.datav.aliyun.com/areas_v3/bound/100000_full.json'}
def check(v):
 k,u=v
 try:
  with urlopen(Request(u,headers={'User-Agent':'Mozilla/5.0 (public electricity research)'}),timeout=30) as r: b=r.read(32000000)
  print('SOURCE',k,len(b),flush=True)
  if k=='bpa':
   wb=load_workbook(io.BytesIO(b),read_only=True,data_only=True);print('BPA SHEETS',wb.sheetnames)
   for s in wb.worksheets:
    print(s.title, list(s.values.__iter__().__next__())[:15],flush=True)
    for row in s.iter_rows(max_row=15,max_col=8,values_only=True):print('BPA ROW',s.title,str(row)[:340])
  elif k=='map':
   js=json.loads(b);print('MAP',[(f['properties'].get('name'),f['properties'].get('adcode'),f['geometry']['type']) for f in js['features']])
  else:
   rows=list(csv.DictReader(io.StringIO(b.decode('utf-8-sig'))));print(k,'shape',list(rows[0]),len(rows),str(rows[0])[:1000],str(rows[-1])[:340])
   if k in ('ember','year'): print(k,'regions',sorted(set(r.get('Province','') for r in rows)),'fuels',sorted(set(r.get('Electricity source','') for r in rows)))
 except Exception as e:print('ERROR',k,type(e).__name__,str(e)[:320],flush=True)
with ThreadPoolExecutor(max_workers=6) as pool:list(pool.map(check,urls.items()))
