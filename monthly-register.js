/* 月度台账。使用不可变的归档底表和按资料日期追加的批次。浏览器和命令行共用。 */
(function(root){
'use strict';
const names={cn:'全国',gd:'广东',gx:'广西',yn:'云南',gz:'贵州',hn:'海南'};
const ids=Object.keys(names), provinces=ids.slice(1);
const columns=['类别','地区','统计期','单月电量','累计电量','工业增加值同比','产品产量','城市','制冷度日','采暖度日','分项电量','资料日期','来源'];
const kindFields={用电:[3,4],工业:[5,6],气温:[7,8,9],分项:[10]};
const areas=Object.fromEntries(ids.map(k=>[names[k],k]));
const year=t=>Number(t.slice(0,4));
const shift=(t,n)=>{const i=year(t)*12+Number(t.slice(5))-1+n;return Math.floor(i/12)+'-'+String(1+i%12).padStart(2,'0')};
const next=t=>shift(t,t.endsWith('-12')?2:1);
const prev=t=>shift(t,-12);
const pair=t=>t.endsWith('-02');
const byTime=(a,b)=>a.ym.localeCompare(b.ym);
function requireValue(ok,text){if(!ok)throw Error(text)}
function parseCSV(input){
  const text=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n');
  requireValue(text.length<3000000,'文件过大，请分批导入');
  const rows=[];
  for(const [idx,line] of text.split('\n').entries()){
    if(!line.trim())continue;
    const cells=[];
    let part='',quoted=false,ended=false;
    for(let j=0;j<line.length;j++){
      const c=line[j];
      if(quoted&&c==='"'&&line[j+1]==='"'){part+='"';j++}
      else if(quoted&&c==='"'){quoted=false;ended=true}
      else if(c===','&&!quoted){cells.push(part.trim());part='';ended=false}
      else if(!quoted&&c==='"'&&!part&&!ended)quoted=true;
      else{requireValue(!ended&&(quoted||c!=='"'),'第 '+(idx+1)+' 行引号位置不符');part+=c}
    }
    requireValue(!quoted,'第 '+(idx+1)+' 行引号未闭合，来源请写在一行内');
    cells.push(part.trim());rows.push(cells);
  }
  requireValue(rows.length>0&&rows.shift().join('|')===columns.join('|'),'请使用平台下载的 CSV 模板，保留原表头和全部列');
  return rows;
}
function encode(rows){
  const cell=x=>'"'+String(x??'').replace(/"/g,'""')+'"';
  return '\ufeff'+rows.map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}
function record(fields,n,source){
  const [kind,region,ym,m,y,iva,product,site,c,h,parts,published,origin]=fields;
  const id=areas[region], tag='第 '+n+' 行 '+region+' '+ym+' ';
  const check=(v,e)=>requireValue(v,tag+e);
  function val(raw,name,minimum=0,max=10000000){
    check(/^-?\d+(\.\d+)?$/.test(raw)&&Number(raw)>=minimum&&Number(raw)<=max,name+'缺少或超出范围');
    return Number(raw);
  }
  check(fields.length===columns.length,'列数不符。来源含逗号时请给整格加双引号');
  check(Object.hasOwn(kindFields,kind)&&Object.hasOwn(areas,region),'类别或地区不符');
  check(/^20\d\d-(0[1-9]|1[012])$/.test(ym),'统计期请填 YYYY-MM');
  check(/^\d{4}-\d\d-\d\d$/.test(published)&&Number.isFinite(Date.parse(published))&&
    new Date(published).toISOString().slice(0,10)===published&&published>=shift(ym,1)+'-01','资料日期应为统计月结束后的有效日期');
  check(origin&&origin.length<=180&&!/^[=+\-@]|[\u0000-\u001f]/.test(origin),'请填写可核对的来源，不能使用公式');
  for(let i=3;i<=10;i++)check(!fields[i]||kindFields[kind].includes(i),'多填了“'+columns[i]+'”，不同类别请分行');
  const entry={id,kind,ym,published,origin,site};
  const base=source.monthly.asOf;
  if(kind==='气温'){
    const area=source.cities.regions.find(r=>r.id===id);
    check(id==='cn'?site==='十城加权':area.sites.some(s=>s.name===site),'请按模板填写城市名称');
    check(ym>(id==='cn'?source.climate.metEnd:source.cities.metEnd),'原版气温已归档，不能覆盖');
    entry.dd=[val(c,'制冷度日',0,1500),val(h,'采暖度日',0,2500)];
  }else{
    check(ym>base,'原版资料已归档，请从 '+next(base)+' 开始补录');
    check(!ym.endsWith('-01'),'1—2 月合并计入 02 期，不能另报 1 月');
    if(kind==='用电'){
      const combined=pair(ym),residual=id==='cn'&&ym.endsWith('-12');
      if(combined)check(!m,'1—2 月只填累计，单月留空');
      entry.actual=combined||(!m&&residual)?null:val(m,'单月电量',.000001);
      entry.ytd=val(y,'累计电量',.000001);
      check(entry.actual===null||entry.actual<entry.ytd,'单月电量必须小于累计，请确认单位为亿千瓦时');
    }else if(kind==='工业'){
      check(id!=='cn'&&!pair(ym),'工业指标仅录入五省区 3—12 月单月数据');
      entry.iva=val(iva,'工业增加值同比',-100,1000);
      entry.output=val(product,'产品产量',.000001,1e12);
    }else{
      const g=source.sector.groups.find(r=>r.id===id);
      check(g,'仅支持全国、广西和海南的既有分项口径');
      entry.values=parts.split('|').map(t=>val(t.trim(),'分项电量',.000001));
      check(entry.values.length===g.names.length,'需依次录入 '+g.names.join('、')+'，用 | 分隔');
    }
  }
  entry.key=[kind,id,ym,site].join('/');
  return entry;
}
// Excel 常把月份保存为 2026/11/1 或 Nov-26，把日期保存为 2026/12/15。
function normalizeDate(text,monthOnly=false){
  const m=/^(20\d\d)[年\/-](\d{1,2})(?:月|[\/-](\d{1,2})|月(\d{1,2})日)?$/.exec(text);
  if(m){
    const month=m[1]+'-'+m[2].padStart(2,'0'),day=m[3]||m[4];
    if(monthOnly&&(!day||+day===1))return month;
    if(!monthOnly&&day)return month+'-'+day.padStart(2,'0');
  }
  const f=/^([A-Za-z]{3})-(\d{2})$/.exec(text);
  if(monthOnly&&f){
    const index='jan feb mar apr may jun jul aug sep oct nov dec'.split(' ').indexOf(f[1].toLowerCase());
    if(index!==-1)return '20'+f[2]+'-'+String(index+1).padStart(2,'0');
  }
  return text;
}
function decode(text,source){
  const raw=parseCSV(text);
  return raw.flatMap((r,i)=>{
    if(r.length===columns.length&&!r.slice(3,7).some(Boolean)&&!r.slice(8).some(Boolean))return [];
    if(r.length===columns.length){
      r[2]=normalizeDate(r[2],true);
      r[11]=normalizeDate(r[11]);
    }
    return [{...record(r,i+2,source),fields:r}];
  });
}
function checkSources(source){
  const t=source.monthly.asOf;
  for(const key of ['national','sector','industry','cities','project','climate']){
    requireValue(source[key]?.asOf===t,'归档版本不一致，请核对 '+key);
  }
  for(const id of provinces){
    const a=source.monthly.regions.find(r=>r.id===id);
    requireValue(a?.history.at(-1)?.ym===t,'缺少归档月表 '+names[id]);
  }
  requireValue(source.national.rows.at(-1).ym===t,'全国与分省归档月份不一致');
}
function assemble(source,events,edition='latest'){
  const base=source.monthly.asOf;
  const selected=new Map();
  const versions=new Set();
  for(const item of events){
    const key=item.key+'/'+item.published;
    requireValue(!versions.has(key),names[item.id]+' '+item.ym+' '+item.kind+' 同一资料日期有重复记录');
    versions.add(key);
    if(edition==='base'||(edition!=='latest'&&item.published>edition))continue;
    const last=selected.get(item.key);
    if(!last||last.published<item.published)selected.set(item.key,item);
  }
  const chosen=[...selected.values()].sort(byTime);
  const register={source,base,edition,chosen,areas:{},warnings:[],editions:[...new Set(events.map(x=>x.published))].sort()};
  for(const id of ids){
    const region=source.monthly.regions.find(x=>x.id===id);
    const data=id==='cn'?source.national.rows.map(x=>({ym:x.ym,actual:pair(x.ym)?null:x.levels[0],ytd:x.ytd[0],published:x.published,origin:x.url,gap:x.gap,residual:x.kind==='residual'})):
      region.history.map(x=>({ym:x.ym,actual:x.monthly,ytd:x.ytd,gap:x.gap,origin:region.monthlyId+' / '+region.ytdId}));
    const current=chosen.filter(x=>x.id===id);
    const map=new Map(data.map(x=>[x.ym,x]));
    let asOf=base;
    for(const input of current.filter(q=>q.kind==='用电')){
      const x={...input},last=map.get(asOf);
      requireValue(x.ym===next(asOf),names[id]+' 缺少 '+next(asOf)+'，不能跳到 '+x.ym);
      if(!pair(x.ym)){
        const delta=x.ytd-last.ytd;
        requireValue(delta>0,names[id]+' '+x.ym+' 年内累计未递增');
        if(x.actual===null){x.actual=delta;x.residual=true}
        x.gap=+(delta-x.actual).toFixed(6);
      }else x.gap=null;
      data.push(x);map.set(x.ym,x);asOf=x.ym;
    }
    for(const row of data){
      if(Math.abs(row.gap)>=.01)register.warnings.push({id,...row});
    }
    const parts=current.filter(q=>q.kind==='分项');
    for(const x of parts){
      const row=map.get(x.ym);
      if(!row)continue;
      const total=pair(x.ym)?row.ytd:row.actual;
      requireValue(Math.abs(x.values.reduce((a,b)=>a+b,0)-total)<(id==='cn'?2.001:.030001),
        names[id]+' '+x.ym+' 分项合计与用电总量不匹配');
    }
    register.areas[id]={id,name:names[id],map,data,asOf,current,parts};
  }
  const south=provinces.map(k=>register.areas[k].asOf).sort();
  register.common=south[0];
  register.last=[south.at(-1),register.areas.cn.asOf].sort().at(-1);
  register.waiting=provinces.filter(k=>register.areas[k].asOf<south.at(-1));
  return register;
}
function load(source,events,edition='latest'){
  checkSources(source);
  return assemble(source,events,edition);
}
function template(reg){
  const rows=[columns];
  function add(type,key,ym,site=''){rows.push([type,names[key],ym,'','','','',site,'','','','',''])}
  const scope=reg.areas;
  for(const id of ids)add('用电',id,next(scope[id].asOf));
  for(const g of reg.source.sector.groups){
    let t=next(g.history.at(-1).ym);
    while(scope[g.id].parts.some(x=>x.ym===t))t=next(t);
    add('分项',g.id,t);
  }
  for(const id of provinces){
    let t=next(reg.base);
    while(pair(t)||scope[id].current.some(q=>q.kind==='工业'&&t===q.ym))t=next(t);
    add('工业',id,t);
  }
  for(const id of ids){
    const sites=id==='cn'?['十城加权']:reg.source.cities.regions.find(q=>q.id===id).sites.map(s=>s.name);
    for(const site of sites){
      let t=shift(id==='cn'?reg.source.climate.metEnd:reg.source.cities.metEnd,1);
      while(scope[id].current.some(q=>q.site===site&&t===q.ym))t=shift(t,1);
      add('气温',id,t,site);
    }
  }
  return encode(rows);
}
const api={names,ids,provinces,columns,parseCSV,encode,decode,load,template,shift,year,prev,next,pair};
if(typeof module==='object'&&module.exports)module.exports=api;
else root.MonthlyRegister=api;
})(globalThis);
