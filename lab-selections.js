/* 不同栏目对“选材”的含义不同，按各自的业务对象保留时期、原文与适用范围。 */
(function(root){
'use strict';
const ui=root.LabStudio;
if(!ui)return;
const put=ui.saveButton;
const source=(url,title,date)=>({url,title,date});
const paragraph=(value,limit=170)=>{
 const s=String(value||'').trim();if(s.length<=limit)return s;
 const part=s.slice(0,limit),end=Math.max(part.lastIndexOf('。'),part.lastIndexOf('！'),part.lastIndexOf('？'));
 return end>limit*.4?part.slice(0,end+1):part+'…';
};
function policy(item){
 const reviewed=item.reviewStatus==='reviewed';
 const authority=(item.issuers||[]).join('、')||item.issuer||'';
 const content=reviewed?paragraph(item.analysis?.supplyDemandImpact||item.impact||item.analysis?.macro):'';
 const head=[authority,item.number,(item.dateType||'公开日期')+' '+(item.date||'待核')].filter(Boolean).join('　·　');
 return put({key:'policy:'+item.id,kind:reviewed?'政策研究 · 供需影响':'政策文件 · 研究要点待核',
  title:item.title,summary:content||head,note:(content?head+'。':'')+'适用主体、生效时间及过渡条款以正式文件为准。',
  sources:[source(item.url,'官方发布页',item.dateType==='栏目收录日期'?undefined:item.date),source('#policy/'+item.id,'研究要点与全文')]});
}
function view(v){
 const src=v.source||{},who=[v.speaker,v.speakerRole].filter(Boolean).join('　·　');
 const refs=[source(src.url,src.publisher||src.title,src.date),source('#views/'+v.id,'观点与原文对照')];
 const exact=ui.safe(src.url)&&!/^https?:\/\/[^/]+\/?$/.test(src.url);
 return put({key:'view:'+v.id,kind:'各方观点 · '+(v.theme||v.category||'行业观察'),title:v.judgement,
  summary:who,note:(v.relay?'刊载或转述媒体为'+v.relay+'。':'')+(exact?'该观点按原始发表时点收录，引用时请核对上下文。':'当前原文地址待核，引用前请核对原文。'),sources:refs});
}
function method(x,url,lead,question){
 return put({key:'method:'+x.id,kind:'方法与案例 · '+x.group,title:x.name,summary:paragraph(lead),
  note:question?'应用举例　'+paragraph(question):'',sources:[source(url,'介绍与用法')]});
}
function graph(c,edges,nodes){
 const rows=edges.slice(0,3).map(({neighbor,edge,dir})=>{
  const other=nodes.get(neighbor);
  return [(dir==='out'?'→ ':'← ')+edge.relLabel,other?.label||neighbor,''];
 });
 return put({key:'kg:'+c.id,kind:'知识图谱 · 关联检索',title:c.label,
  summary:'图谱收录 '+edges.length+' 条直接关联。'+(edges.length>3?'以下列出前三条。':''),
  stats:rows,note:'箭头表示图谱中的关联方向。每条关系的依据与出处可在图谱中核对。',sources:[source(c.route||'#knowledge','业务原页'),source('#knowledge','知识图谱')]});
}
function load(rows,desc,scale,foot,clock,kind){
 const local=rows.some(r=>r.kind==='local');
 const header=desc+'，按本地时标计算典型日峰时。'+scale+'。';
 return put({key:JSON.stringify(['load',desc,scale,rows.map(r=>[r.id,r.name,r.peak,r.night,r.count])]),
  kind:'负荷与保供 · 典型日',title:'各地典型日负荷峰时对照',summary:header,
  stats:rows.map(r=>[r.name,clock(r.peak),kind(r)+' · 晚峰 '+clock(r.night)]),
  note:foot+(local?' 含本地输入，仅用于本次对照。':''),
  sources:[...rows.filter(r=>r.kind!=='local'&&r.source).map(r=>source(r.source,r.name)),source('#load/compare','负荷曲线对照')]});
}
function task(item){
 return put({key:'study:'+item.round,kind:'研究设计 · '+item.group,title:item.title,summary:paragraph(item.description),
  note:'本页仅介绍研究任务，测算结果与核对记录可在研究工作台查看。',sources:[source('#load/lab/'+item.round,'研究工作台')]});
}
root.LabSelections={policy,view,method,graph,load,task};
})(typeof window==='undefined'?globalThis:window);
