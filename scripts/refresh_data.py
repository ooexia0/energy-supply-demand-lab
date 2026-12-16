"""Run each collector on an isolated copy. Replace only a validated current observation."""
import json
import os
import shutil
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from tempfile import NamedTemporaryFile, TemporaryDirectory

from build_snapshot import DATA, ROOT, build, validate

CHINA = timezone(timedelta(hours=8))
JOBS = {'policies':'sync_policy.py', 'energy':'sync_energy.py', 'provinces':'sync_provinces.py'}


def today():
    return datetime.now(CHINA).date().isoformat()


def day(stamp):
    if not isinstance(stamp,str):
        raise ValueError('Missing collection date')
    if len(stamp)==10:
        return date.fromisoformat(stamp).isoformat()
    dt=datetime.fromisoformat(stamp)
    if dt.tzinfo is None:
        raise ValueError('Missing collection time zone')
    return dt.astimezone(CHINA).date().isoformat()


def source_id(key, sid):
    if key=='provinces':
        if '-hydro-' in sid:
            return 'ember-'+sid.rsplit('-',1)[-1]
        return 'nbs-annual' if sid.endswith('-year') else sid
    if sid in ('intl-brent','intl-henry'):
        return sid[5:]
    if sid.startswith('intl-'):
        return 'worldbank'
    if sid=='cn-price-crude-import':
        return 'cn-crude-import'
    if sid.startswith('cn-'):
        return 'cn-prices' if '-price-' in sid else 'cn-production'
    return 'owid'


def check_result(key, before, result, stamp):
    validate(key,result)
    sync=result['sync']; status=sync['status']
    if (day(sync['lastAttempt']) != stamp or result['asOf'] != stamp or
            status not in ('ok','partial') or before['asOf']>stamp):
        raise ValueError('Stale or unsuccessful collector result')
    if status=='ok' and day(sync['lastSuccess'])!=stamp:
        raise ValueError('Last success does not match this run')
    if status=='partial' and sync.get('lastSuccess')!=before['sync'].get('lastSuccess'):
        raise ValueError('Partial refresh cannot advance last full success')
    sources={s['id']:s['status'] for s in sync['sources']}
    active=set(sources.values())-{'archive'}
    if (len(sources)!=len(sync['sources']) or not active or not active.issubset({'ok','partial','error','failed'}) or
            (status=='ok')!=(active=={'ok'}) or not active.intersection({'ok','partial'}) or
            not all(s['id'] in sources for s in before['sync']['sources'])):
        raise ValueError('Source coverage or status mismatch')
    if any(s['status']=='ok' and day(s.get('lastSuccess'))!=stamp for s in sync['sources']):
        raise ValueError('A successful source carries an older verification date')
    if key=='policies':
        old={r['id']:r for r in before['items']}; incoming={r['id']:r for r in result['items']}
        if not old.keys()<=incoming.keys() or any(r['date']>stamp for r in incoming.values()):
            raise ValueError('Policy records missing or dated in the future')
        for uid,row in incoming.items():
            if uid not in old and row['reviewStatus']!='pending':
                raise ValueError('New policy has not been reviewed')
            if uid in old and (row['reviewStatus']!=old[uid]['reviewStatus'] or row.get('analysis')!=old[uid].get('analysis')):
                raise ValueError('Collector cannot change policy review decisions')
        return
    series={s['id']:s for s in result['series']}
    for old in before['series']:
        sid=old['id']; item=series[sid]
        if any(item[k]!=old[k] for k in ('region','kind','unit','frequency')):
            raise ValueError(f'{sid}: changed measurement basis')
        if not {p['period'] for p in old['points']}.issubset(p['period'] for p in item['points']):
            raise ValueError(f'{sid}: lost historical observations')
        if sources.get(source_id(key,sid))!='ok' and item['points']!=old['points']:
            raise ValueError(f'{sid}: observations changed without verified source')
    for sid,item in series.items():
        for p in item['points']:
            period=p['period']
            date.fromisoformat(period+{4:'-01-01',7:'-01',10:''}[len(period)])
            if period>stamp or type(p['value']) not in (int,float):
                raise ValueError(f'{sid}: invalid or future observation')


def collect(key,script,original):
    # Collector paths are relative to __file__. Copy only their local imports and one input.
    with TemporaryDirectory(prefix='lab-source-') as tmp:
        root=Path(tmp); scripts=root/'scripts'; scripts.mkdir(); (root/'data').mkdir()
        names=[script]
        if key=='provinces':
            names.extend(['build_snapshot.py','sync_energy.py','local_prices.py'])
        for name in names:
            shutil.copyfile(ROOT/'scripts'/name,scripts/name)
        path=root/'data'/(key+'.json');path.write_bytes(original)
        result=subprocess.run([sys.executable,str(scripts/script)],cwd=root,timeout=430,check=False)
        if result.returncode:
            raise RuntimeError(f'source process exited {result.returncode}')
        return json.loads(path.read_bytes())


def refresh(job):
    key,script=job
    if JOBS[key]!=script:
        raise ValueError('Unknown collector')
    path=DATA/(key+'.json'); original=path.read_bytes(); before=json.loads(original)
    validate(key,before)
    try:
        data=collect(key,script,original)
        check_result(key,before,data,today())
    except (OSError,ValueError,KeyError,TypeError,IndexError,AttributeError,RuntimeError,subprocess.TimeoutExpired) as exc:
        data=before
        data['sync'].update(status='failed',lastAttempt=today(),message='本轮采集未完成，沿用上次核实的数据。')
        print(f'::warning::{key} kept its previous snapshot ({exc})')
    with NamedTemporaryFile(dir=DATA,prefix=key+'-',suffix='.tmp',delete=False) as file:
        temp=Path(file.name)
    try:
        temp.write_text(json.dumps(data,ensure_ascii=False,indent=1 if key=='provinces' else 2,allow_nan=False)+'\n',encoding='utf-8')
        if path.read_bytes()!=original:
            raise RuntimeError(f'{key}: concurrent update; refusing to overwrite the newer snapshot')
        temp.replace(path)
    finally:
        temp.unlink(missing_ok=True)
    status=data['sync']['status']
    if status!='ok':print(f'::warning::{key}: {status}')
    return key,status


if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=3) as pool:
        statuses=list(pool.map(refresh,JOBS.items()))
    build()
    summary=os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        with open(summary,'a',encoding='utf-8') as out:
            out.write('## 数据源更新\n\n')
            for name,status in statuses:
                out.write(f'- {name} — {status}\n')
