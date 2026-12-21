(()=>{"use strict";if("undefined"==typeof window||"undefined"==typeof document)return;if(window.LabAiGuideMounted)return;window.LabAiGuideMounted=!0;const e="https://api.deepseek.com/chat/completions",t="./assets/public-data/rag-corpus.json",n=e=>String(e??"").replace(/[&<>"']/g,(e=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[e]))),a=(e,t=1)=>Number.isFinite(Number(e))?Number(e).toLocaleString("zh-CN",{minimumFractionDigits:0,maximumFractionDigits:t}):"—",i=["whale","claude","rice"],r="采用研究简报语气，严格区分实绩、第三方观点、方法示范、情景假设和待核结论。仅依据所给公开材料作答，材料不足或口径冲突时明示原因，不推断净受入、真实缺口或政策效应。引用时注明对象、时期、单位、出处，暂缓引用的结果不得作为正式结论。",s={whale:{id:"whale",theme:"whale",badge:"数据与政策检索助手",swapLabel:"切换形象",placeholder:"输入指标、政策文号或工具名称…",restoreText:"数据检索",credit:"社区二创致敬：原型「溟月」(上善无形)·女仆装(ZipZipPipe)·CC BY-NC-SA 4.0",sysRole:"你是数据与政策检索助手。"+r,greet:"可检索站内政策、专题、统计数据和定量工具。请勿在提问中输入非公开信息。",pokes:["请注明需要查证的地区与统计期。","本地文件不会用于联网问答。"]},claude:{id:"claude",theme:"claude",badge:"数据与政策检索助手",swapLabel:"切换形象",placeholder:"输入指标、政策文号或工具名称…",restoreText:"数据检索",credit:"社区二创致敬：Claude大小姐设定(ZipZipPipe)",sysRole:"你是数据与政策检索助手。"+r,greet:"可检索站内政策、专题、统计数据和定量工具。请勿在提问中输入非公开信息。",pokes:["请注明需要查证的地区与统计期。","本地文件不会用于联网问答。"]},rice:{id:"rice",theme:"whale",badge:"数据与政策检索助手",swapLabel:"切换形象",placeholder:"输入指标、政策文号或工具名称…",restoreText:"数据检索",credit:"社区二创致敬：抱大盆白米饭的鲸鱼帽小肥鱼",sysRole:"你是数据与政策检索助手。"+r,greet:"可检索站内政策、专题、统计数据和定量工具。默认在本地检索。联网时会发送提问、近期对话和相关站内资料，不发送当前页面或工具输入。请勿在提问中输入非公开信息。",pokes:["按正式名称查找工具，可同时查看适用范围。","页面计算结果不会自动发送给联网模型。"]}};let l=["算力","绿氢","充换电","136号文","统调负荷","电气化率","现货市场","容量电价","迎峰度冬","十五五"];const c=new Set("的了是在有和与及对把被吗呢吧啊哦呀请问一下什么怎么多少哪些为什么如何这个那个目前平台站内帮我解读分析看看告诉关于以及或者如果".split("")),d=["idle","blink","talk","happy"],u=196,p=304,h={persona:"rice",bubbleOpen:!1,minimized:!0,privateMode:!1,keyDrawerOpen:!1,apiKey:"",model:"deepseek-flash",effort:"high",history:[],abortCtrl:null,ragCorpus:null,ragIndex:null,ragLoading:null,posX:null,posY:null,pokeIdx:0,activeProvCode:"44",provMap:null,isTalking:!1,happyUntil:0,blinkUntil:0,nextBlinkAt:2400,doubleBlinkPending:!1,lookX:0,lookY:0,targetLookX:0,targetLookY:0,swingAngle:0,swingVel:0,bounceY:0,bounceVel:0,isDragging:!1,particles:[]};function g(){if(h.provMap&&Object.keys(h.provMap).length)return h.provMap;if(window.LabUpgradeBundle?.provMulti)return h.provMap=window.LabUpgradeBundle.provMulti,h.provMap;const e="function"==typeof document.querySelector?document.querySelector("province-energy-map"):null;return e?.sd?.provinces?(h.provMap=e.sd.provinces,h.provMap):null}function f(e){const t=String(e||"").toLowerCase(),n=[],a=new Set,i=t.match(/[a-z0-9][a-z0-9_.-]{1,20}/g)||[];for(const e of i)n.push({term:e,boost:e.length>=3?2.4:1.6});for(const e of l){const i=e.toLowerCase();t.includes(i)&&!a.has(i)&&(a.add(i),n.push({term:"d:"+i,boost:i.length>=3?3.8:3}))}const o=t.match(/[\u4e00-\u9fa5]{2,}/g)||[];for(const e of o)for(let t=0;t<e.length-1;t++){const a=e[t],i=e[t+1];c.has(a)&&c.has(i)||n.push({term:a+i,boost:c.has(a)||c.has(i)?.45:1})}return n}function b(e){const t=Array.isArray(e?.chunks)?e.chunks:[],n=t.length||1,a=new Map,i=new Array(t.length);let o=0;for(let e=0;e<t.length;e++){const n=t[e],r=new Map,s=(e,t)=>{const n=f(e);for(const e of n)r.set(e.term,(r.get(e.term)||0)+t*e.boost)};s(n.t,3.2),s(n.k,2.6),s(n.c,1.5),s(n.r,1.8),s(n.b,1);const l=2*n.t.length+n.k.length+n.b.length;o+=l;for(const e of r.keys())a.set(e,(a.get(e)||0)+1);i[e]={ch:n,tf:r,len:l}}return{N:n,avgLen:o/n,df:a,docs:i}}async function m(){return h.ragIndex?h.ragIndex:window.LabRagCorpus?.chunks?(h.ragCorpus=window.LabRagCorpus,Array.isArray(h.ragCorpus.domainTerms)&&(l=h.ragCorpus.domainTerms),h.ragIndex=b(h.ragCorpus),h.ragIndex):"function"!=typeof fetch?null:(h.ragLoading||(h.ragLoading=fetch(t).then((e=>e.ok?e.json():null)).then((e=>e&&Array.isArray(e.chunks)?(h.ragCorpus=e,Array.isArray(e.domainTerms)&&(l=e.domainTerms),h.ragIndex=b(e),ee(),Q(),h.ragIndex):null)).catch((()=>null)).finally((()=>{h.ragLoading=null}))),h.ragLoading)}
// A scoped answer is a local quotation or a limitation, never a fuzzy hit.
function periodEvidence(query, docs) {
  const q=String(query).normalize('NFKC').replace(/\s/g,'').replace(/[−–―－]/g,'—')
    .replace(/(?:不要|不看|不问|不是|而非)(?:当月|单月|累计)/g,'')
    .replace(/前三季度/g,'前9月').replace(/(十一|十二|[一二三四五六七八九十])(?=个?月|小时|[至到—~-])/g,x=>x.length>1?x==='十一'?11:12:'〇一二三四五六七八九十'.indexOf(x))
    .replace(/前(\d+)个?月/g,'1—$1月').replace(/(\d{4})-01_(\d\d)/g,'$1年累计$2月')
    .replace(/(\d{4})[-/.](\d\d?)(?!\d|[-/.])月?/g,'$1年$2月')
    .replace(/(^|\D)0?1月?[到至—~-](?=\d+月)/g,'$1累计');
  const business=/(?:南方(?:电网)?|南网)经营(?:区|范围)/.test(q);
  const south=(business||/(?:南方(?:电网)?|南网)[五5]省|粤桂[云滇][贵黔]琼/.test(q)||
    ['广东','广西','云南','贵州','海南'].every(x=>q.includes(x)))&&/用电|增速|同比|增长|电量|十四五/.test(q);
  const net=/互联网数据服务/.test(q), oil=/原油.*进口|进口.*原油/.test(q);
  const gas=/晚高?峰|顶峰|缺电|电力缺口/.test(q)&&/气价|气电|供气|气量|气耗|燃气|天然气|增发.*气|LNG/i.test(q);
  const gap=/净受入|净外送|发用电.{0,4}差|受电差额|用电量?.{0,4}减.{0,6}发电/.test(q)||!gas&&/净受电/.test(q)||
    /规上发电/.test(q)&&/用电/.test(q)&&/差额|相差|缺口|相减/.test(q);
  const storage=/储能.*容量(?:电价|补偿)|容量(?:电价|补偿).*储能/.test(q);
  const coal=/(?<!\d)1501号|煤电.*(?:考核|扣|未达|申报出力|自备|适用|容量电[价费]|回收)|容量电[价费].*煤电/.test(q);
  const policy=coal||storage||/(?<!\d)(114|136)号|可靠容量补偿/.test(q);
  const hits=[south,net,oil,gas,gap,policy].filter(Boolean).length;
  if(!hits)return null;
  const one=test=>{const list=docs.filter(({ch})=>test(ch));return list.length===1?list[0].ch:null};
  const pick=id=>one(ch=>ch.i===id);
  const places=docs.filter(({ch})=>/^prov:\d+$/.test(ch.i)&&q.includes(ch.t.split('（')[0]));
  const place=places[0]?.ch;
  const foreign=docs.some(({ch})=>ch.i.startsWith('world:')&&ch.i!=='world:CHN'&&q.includes(ch.t.split('（')[0]))||/全球|沙特|欧洲|欧盟|东盟|海外|中东|分国|国别/.test(q);
  const id=coal?'mech:MECH-07':storage||/114号|可靠容量补偿/.test(q)?'policy:capacity-114':'policy:renewable-tariff-136';
  const rule=policy&&pick(id);
  const route=south?'#econ/south':net?'#econ':oil?'#hotspot/hormuz-2026':gas?'#tools/fuel':gap?place?.r||'#ontology':rule?.r||'#policy';
  const no=(b='缺少同口径资料。请核对统计期、地区和指标，分开查询。')=>({i:'scope:unavailable',r:route,c:'范围核对',t:'核对统计范围',b});
  if(hits>1)return no();
  if(gas){
    const ch=pick('hotspot:gas:peak'), amount=/\d+(?:\.\d+)?(?:万千瓦|小时|万?立方米)?/g;
    if(!ch||foreign||/气价|涨价|电价|价格|缺口|缺电|实绩|实际|导致|估价|成交|全国|两小时|[十百]万千瓦/.test(q)||places.some(x=>x.ch.i!=='prov:44')||
       q.match(amount)?.some(x=>!ch.b.match(amount)?.includes(x)))
      return no('资料不足。气价不能确定晚峰缺口或成交电价。请按增发功率、时长和气耗试算，并核对逐时供气、可用出力、净受电和负荷。');
    return ch;
  }
  if(/归因|导致|拉动|贡献|证明|引起|造成|带动|推动|因果|原因|影响|因为|所致|归功|驱动|政策效应|源于|使得/.test(q))return no('现有资料不足以证明因果关系，不能据此归因或估算贡献。');
  if(policy){
    const nums=q.match(/\d+号/g)||[], expected={'1501号':'2023','114号':'2026','136号':'2025'};
    const wrong=nums.some(n=>!expected[n]||!rule?.b.includes('〕'+n))||
      [...q.matchAll(/(\d{4})[)〕】\]]?(?:年(?:的)?(?:发改价格)?)?(\d+号)/g)].some(m=>expected[m[2]]!==m[1]);
    if(!rule||foreign||wrong||place||/省内|本省|当地|本地|省级标准|实际扣|粤东|粤西|珠三角|深圳|广州/.test(q)||
       coal&&/抽蓄|抽水蓄能|储能|风电|光伏|气电|燃气|应急备用/.test(q)||storage&&/136号/.test(q))
      return no('缺少相应适用依据。请核对文号、机组类别、所在地区和省级实施细则，不能直接套用全国文件计算实际结算金额。');
    const body=rule.b.split(/ 依据文件：|新提法：| 发文机关：/)[0];
    if(coal&&!/待人工终审.*公用煤电.*两次.*10%.*三次.*50%.*四次及以上.*100%.*114号.*省级.*自然年.*取消/.test(body)||
       id==='policy:capacity-114'&&!/未参与配储.*可给予.*清单.*不重复补偿.*不予补偿/.test(body))return no('缺少完整适用条件，请回查政策原文。');
    return {...rule,b:body};
  }
  const years=q.match(/(?:19|20)\d{2}/g)||[],year=years[0],months=q.match(/\d+月/g)||[];
  if(gap){
    if(places.length!==1||foreign||years.length!==1||!place.b.startsWith(year+'年')||/月|季度|半年|同比/.test(q)||!/差|减/.test(q))
      return no('缺少同口径送受电实绩。全社会用电量减规上发电量不能作为跨省净受入量或电力缺口。');
    return {...place,t:place.t.split('（')[0]+year+'年发用电统计差额',b:place.b.split('。')[0]+'。'};
  }
  if(foreign||/环比|季度|半年|全年|去年|今年|上月|本月|预测|情景|推演|工业|居民|制造业|分行业|产业|发电|充换电|规上|月\d+[日号]|\d月?[到至—~-]\d+月/.test(q))return no();
  if(south&&places.some(({ch})=>!/^prov:(44|45|46|52|53)$/.test(ch.i)))return no();
  if(south&&!business&&!months.length&&(/十四五/.test(q)||/2020年?[至—~-]2025/.test(q))&&years.every(v=>v==='2020'||v==='2025'))
    return pick('comparison:TREND-CHN-DEMAND')||no();
  const month=months[0]?.slice(0,-1).padStart(2,'0');
  const cum=/累计/.test(q),single=!cum||/当月|单月/.test(q)||months.length>1;
  if(new Set(years).size>1||new Set(months).size!==1||/十四五|十五五/.test(q))return no();
  if(south){
    if(business&&single||(!business||/不要.*经营区|高多少/.test(q))&&/加总|合计|求和/.test(q))
      return no('缺少所问范围的同口径实绩。经营区发布的累计增速不能代替五省区加总，也不能代替当月增速。');
  }else if(place||/分省|各省|各地|来源国|来自|自.+进口|从.+进口/.test(q))return no();
  if(net&&/全社会|峰值|负荷|电价|占比/.test(q)||oil&&(single||/进口额|出口|金额|均价|价格|气价|油价|天然气|煤炭|成品油|用电/.test(q)))return no();
  function row(ytd){
    const key=new RegExp('^'+(year||'\\d{4}')+'-'+(ytd&&!oil?'01_':'')+month+(south?(ytd?'累计':'当月'):'$'));
    if(south){
      const ch=pick('econ:south5'+(ytd?':ytd':''));
      return ch&&key.test(ch.b)&&ch.t.startsWith(ch.b.slice(0,4)+'年'+(ytd?'1—':'')+Number(month)+'月')?ch:null;
    }
    const prefix=oil?'hotspot:oil:':'econ:internet:';
    const ch=one(ch=>ch.i.startsWith(prefix)&&key.test(ch.i.slice(prefix.length)));
    if(!ch)return null;
    const period=ch.i.slice(prefix.length,prefix.length+4)+'年'+(ytd?'1—':'')+Number(month)+'月';
    const subject=oil?'海关总署公布的原油进口量':(ytd?'累计':'当月')+'，全国互联网数据服务用电';
    return ch.t.startsWith(period)&&ch.b.startsWith(period+subject)?ch:null;
  }
  const a=row(!single);
  if(!a)return no();
  if(!single||!cum)return south&&cum?{...a,t:a.t.replace('南方五省区','南方电网经营区')}:a;
  const b=row(true);
  return b&&a.b.slice(0,4)===b.b.slice(0,4)?{...a,t:south?'南方五省区当月与经营区累计用电':'互联网数据服务用电（当月与累计）',b:a.b+' '+b.b}:no();
}
// Navigation questions use the published entry itself and stay on this device.
function researchTarget(query){
  const q=String(query).normalize('NFKC').replace(/\s+/g,'');
  if(/研究包/.test(q)&&/保存|导出|下载|恢复|回读|核对|导入/.test(q))return 'entry:load/scenarios';
  if(/连续多[天日]|多[日天]连续|限气|供气受限|跨日|[七7]天/.test(q)&&
     /保供|库存|限气|供气/.test(q)&&/哪里|哪[里个儿]?测|入口|打开|怎么|如何|在哪|去哪/.test(q))return 'entry:load/risk/endurance';
  if(/对照组|参照组/.test(q)&&/设计|怎么选|如何选|构建|选取|设置/.test(q))return 'method:p08';
  if(/版本核对|本机自检|资源完整性检查/.test(q))return 'workbench:70';
  if(/功能索引|功能目录|页面索引/.test(q))return 'entry:directory';
  if(/课题选法|按课题选|根据课题选/.test(q))return 'entry:methods/chat';
  const round=q.match(/第([3-6]\d|70)轮/);
  if(round&&/工作台|打开|入口|在哪|查看/.test(q))return 'workbench:'+round[1];
  return '';
}
function y(e,t=18){const n=h.ragIndex;
const title=String(e||'').trim();
const named=n?.docs.find(({ch})=>ch.t===title&&/^(case:|workbench:)/.test(ch.i))?.ch;
const scoped=periodEvidence(e,n?.docs||[]);
if(scoped){
  const result=[{ch:scoped,score:10000,direct:true}];
  // Keep causal and measurement warnings first, with the matching example as a separate link.
  if(named&&named.r!==scoped.r)result.push({ch:named,score:9999});
  return result;
}
if(named)return [{ch:named,score:10000,direct:true}];
if(!n?.docs.length)return [];
const target=researchTarget(e);
const entry=target&&n.docs.find(({ch})=>ch.i===target);
if(entry)return [{ch:entry.ch,score:10000,direct:true}];
let a=String(e||"");if(a.length<22&&h.history.length>=2){const e=[...h.history].reverse().find((e=>"user"===e.role));if(e?.content){const t=l.filter((t=>e.content.includes(t))).slice(0,4);t.length&&(a+=" "+t.join(" "))}}const i=f(a),o=new Map;for(const e of i)o.set(e.term,Math.max(o.get(e.term)||0,e.boost));const r=String(window.location?.hash||"#overview").toLowerCase(),s=r.split("/")[0],c=/当前|本页|这页|这张表|这个图|屏幕上|正在看/.test(e),d=[];
for(let t=0;t<n.docs.length;t++){const a=n.docs[t];let i=0;const l=1.35*(.35+a.len/n.avgLen*.65);for(const[e,t]of o.entries()){const o=a.tf.get(e);if(!o)continue;const r=n.df.get(e)||1;i+=t*Math.log(1+(n.N-r+.5)/(r+.5))*(2.35*o/(o+l))}const u=a.ch.r.toLowerCase();
if(a.ch.i.startsWith("tool:") && a.ch.t === String(e).trim()) i += 10000;
r&&"#overview"!==r&&(u===r?i+=c?18:3.2:s.length>2&&u.startsWith(s)&&(i+=c?7.5:1.1)),/平台|有哪些|全部内容|目录|功能|架构|模块/.test(e)&&"nav:architecture"===a.ch.i&&(i+=25),i>.65&&d.push({ch:a.ch,score:i})}d.sort(((e,t)=>t.score-e.score));const u=t<=5?3:6,p=new Map,g=[];for(const e of d){const n=e.ch.m,a=p.get(n)||0;if(!(a>=u&&g.length<t-2)&&(p.set(n,a+1),g.push(e),g.length>=t))break}if(g.length<2){const e=n.docs.find((e=>"nav:architecture"===e.ch.i));e&&!g.some((e=>"nav:architecture"===e.ch.i))&&g.push({ch:e.ch,score:1})}return g}function v(e,t=3){const n=[],a=new Set;for(const i of e||[]){const e=i.ch||i;if(!e?.r||a.has(e.r))continue;a.add(e.r);const o=String(e.t||e.c||"对应栏目").replace(/（[^）]*）/g,"").replace(/《|》/g,"").trim().slice(0,17);if(n.push({label:"前往："+o+" ↗",href:e.r}),n.length>=t)break}return n}const w=document.createElement("aside");w.id="lab-ai-guide",w.className="aig-root",w.setAttribute("data-theme",s.rice.theme),w.setAttribute("aria-label","AI 研究向导与全站流式问答助手"),w.innerHTML='<div class="aig-card" id="aig-card"><div class="aig-bhead" id="aig-bhead" title="按住标题栏或角色均可自由拖动"><div class="aig-title-wrap" id="aig-credit-wrap" title="'+n(s.rice.credit)+'"><span class="aig-status-dot" id="aig-status-dot"></span><strong class="aig-badge" id="aig-badge">'+n(s.rice.badge)+'</strong></div><div class="aig-bacts"><button type="button" class="aig-bact-key" id="aig-btn-key" title="配置 DeepSeek API Key，启用联网问答">🔑 接入API</button><button type="button" class="aig-bact-swap" id="aig-btn-swap" title="切换数据与政策检索助手形象">'+n(s.rice.swapLabel)+'</button><button type="button" class="aig-bact-icon" id="aig-btn-quiet" title="收起对话，保留助手形象" aria-label="收起对话气泡">—</button><button type="button" class="aig-bact-icon" id="aig-btn-min" title="收起数据与政策检索助手" aria-label="收起数据与政策检索助手">×</button></div></div><div class="aig-key-drawer" id="aig-key-drawer" hidden><input type="password" class="aig-key-input" id="aig-key-input" autocomplete="off" placeholder="粘贴 DeepSeek API Key (sk-...)"><div class="aig-key-row2"><select class="aig-model-sel" id="aig-model-sel" aria-label="选择DeepSeek模型"><option value="deepseek-flash" selected>模型：DeepSeek Flash (V4.1)</option><option value="deepseek-v4-pro">模型：DeepSeek V4 Pro</option></select><select class="aig-model-sel" id="aig-effort-sel" aria-label="选择思考深度"><option value="disabled">思考：关闭 (极速直答)</option><option value="low">思考深度：轻度 (low)</option><option value="high" selected>思考深度：标准 (high)</option><option value="max">思考深度：极限 (max)</option></select></div><div class="aig-key-note" id="aig-key-note">密钥仅存内存。联网发送提问、近期对话及相关检索资料，不含工具表格。，绝不上传第三方</div><div class="aig-key-actions"><button type="button" class="aig-kbtn is-ghost" id="aig-key-clear">断开/清空</button><button type="button" class="aig-kbtn is-primary" id="aig-key-save">保存并启用流式对话</button></div></div><div class="aig-body"><div class="aig-thread" id="aig-thread"></div></div><div class="aig-chips" id="aig-chips" role="group" aria-label="快捷研究提问"></div><form class="aig-form" id="aig-form"><input type="text" class="aig-input" id="aig-input" autocomplete="off" placeholder="'+n(s.rice.placeholder)+'"><button type="button" class="aig-clear-chat" id="aig-clear-chat" title="清空当前多轮对话上下文">🧹</button><button type="submit" class="aig-send" id="aig-send">提问</button></form></div><div class="aig-stage" id="aig-stage" title="按住自由拖动 · 点击角色互动"><div class="aig-aura"></div><canvas class="aig-canvas" id="aig-canvas" width="392" height="548"></canvas><div class="aig-dock" id="aig-dock"><button type="button" data-aig-persona="rice" aria-pressed="true" title="默认形象">默认</button><button type="button" data-aig-persona="whale" aria-pressed="false" title="鲸鱼形象">鲸鱼</button><button type="button" data-aig-persona="claude" aria-pressed="false" title="另一形象">经典</button><button type="button" id="aig-btn-bubble" class="aig-dock-chat" aria-label="展开或收起对话框" title="展开/收起对话框">💬</button></div></div>';const M=document.createElement("button");M.type="button",M.id="aig-restore-pill",M.className="aig-restore-pill",M.hidden=!1,w.hidden=!0,M.textContent=window.LabOpenAssistant?"AI 研究助手":s.rice.restoreText,M.title=window.LabOpenAssistant?"AI 研究助手":"数据与政策检索助手",M.setAttribute("aria-label",M.title),document.body&&(document.body.appendChild(w),document.body.appendChild(M));// Keep the collapsed button outside charts and tables at every viewport size.
const header=document.querySelector?.('.topbar .top-inner');
if (header?.appendChild) {
  const toolbox=header.querySelector?.('.ls-actions');
  if(toolbox&&window.LabStudio){
    toolbox.querySelector('[data-ls=launch-ai]')?.remove();
    M.innerHTML='<span aria-hidden="true">AI</span><span>研究助手</span>';
    toolbox.insertBefore(M,toolbox.querySelector('[data-ls=report]'));
  }else header.appendChild(M);
  const tour=header.querySelector?.('#tour-start');
  if(tour)tour.title='研究导览';
}
const motionPref=window.matchMedia?.('(prefers-reduced-motion: reduce)');
let refreshGuideMotion=()=>{};
const x="function"==typeof Image&&"function"==typeof requestAnimationFrame,S=w.querySelector("#aig-canvas"),C=x&&S&&"function"==typeof S.getContext?S.getContext("2d"):null,L=w.querySelector("#aig-thread"),A=w.querySelector("#aig-badge"),I=w.querySelector("#aig-credit-wrap"),T=w.querySelector("#aig-btn-swap"),P=w.querySelector("#aig-btn-key"),q=w.querySelector("#aig-key-drawer"),E=w.querySelector("#aig-key-input"),D=w.querySelector("#aig-model-sel"),j=w.querySelector("#aig-effort-sel"),O=w.querySelector("#aig-key-note"),H=w.querySelector("#aig-input"),X=w.querySelector("#aig-send"),Y=w.querySelector("#aig-chips"),K=w.querySelector("#aig-card");
// Position the whole dialogue, not just the draggable character. Client width excludes scrollbars.
function guideCardOffset(x,y,width,height,cw,ch) {
  const clamp=(v,limit)=>Math.max(8,Math.min(v,limit-8));
  const left=x-cw-2>=8, right=x+u+2+cw<=width-8;
  const tx=left?x-cw-2:right?x+u+2:x+(u-cw)/2;
  const ty=left||right?y+p-ch-18:y>=ch+12?y-ch-4:y+p+ch+12<=height?y+p+4:y+p-ch-38;
  return [clamp(tx,width-cw)-x,clamp(ty,height-ch)-y];
}
function fitGuideCard(){
  if(w.hidden||K.hidden||!K.getBoundingClientRect)return;
  const doc=document.documentElement, v=window.visualViewport;
  const width=Math.min(doc.clientWidth,v?.width||Infinity),height=Math.min(doc.clientHeight,v?.height||Infinity);
  K.style.maxWidth=Math.max(1,width-16)+'px';K.style.maxHeight=Math.max(1,height-52)+'px';
  const box=K.getBoundingClientRect();if(!box.width)return;
  const pos=w.getBoundingClientRect();
  const [left,top]=guideCardOffset(pos.left-(v?.offsetLeft||0),pos.top-(v?.offsetTop||0),width,height,box.width,box.height);
  K.style.inset=`${top}px auto auto ${left}px`;
}
if(x && window.ResizeObserver){
  // Avoid changing the observed box during resize delivery (e.g. landscape rotation).
  const observer=new window.ResizeObserver(()=>requestAnimationFrame(fitGuideCard));
  observer.observe(K);
  window.visualViewport?.addEventListener('resize',fitGuideCard);
  window.visualViewport?.addEventListener('scroll',fitGuideCard);
}
function B(e,t){
  const doc=document.documentElement;
  h.posX=Math.max(6,Math.min((doc?.clientWidth||window.innerWidth||1280)-u-6,e));
  h.posY=Math.max(6,Math.min((doc?.clientHeight||window.innerHeight||800)-p-6,t));
  w.style.inset=`${h.posY}px auto auto ${h.posX}px`;
  fitGuideCard();
}
function V(){const e=window.innerWidth||1280,t=window.innerHeight||820;B(e-u-14,t-p-12)}function R(e){return String(e||"").split(/\r?\n/).map((e=>{let t=n(e);return t=t.replace(/\*\*([^*]+)\*\*/g,"<b>$1</b>"),t=t.replace(/`([^`]+)`/g,"<code>$1</code>"),t=t.replace(/\[([^\]]+)\]\((#[a-zA-Z0-9_/-]+)\)/g,'<a class="aig-inline-link" href="$2">$1 ↗</a>'),/^\s*[-•]\s+/.test(t)?'<div class="aig-li">• '+t.replace(/^\s*[-•]\s+/,"")+"</div>":t?"<div>"+t+"</div>":'<div style="height:4px"></div>'})).join("")}function N(){L&&(L.scrollTop=L.scrollHeight)}function W(e){const t=document.createElement("div");for(t.className="aig-turn aig-turn-user",t.textContent=e,L.appendChild(t);L.childElementCount>18&&L.children[0];)L.children[0].remove();N()}function z(e=""){const t=document.createElement("div");t.className="aig-turn aig-turn-bot";const a=e?'<div class="aig-mode-tag">'+n(e)+"</div>":"";for(t.innerHTML=a+'<details class="aig-think-box" hidden><summary>💭 深度思考链路</summary><div class="aig-think-body"></div></details><div class="aig-bot-text"></div><div class="aig-jump-wrap" hidden></div>',L.appendChild(t);L.childElementCount>18&&L.children[0];)L.children[0].remove();return N(),t}function U(e,t){const a=e.querySelector(".aig-jump-wrap");if(!a)return;const i=Array.isArray(t)?t.filter((e=>e&&e.label&&(e.href||e.onClick))):t&&t.label?[t]:[];if(!i.length)return a.hidden=!0,void(a.innerHTML="");a.hidden=!1,a.innerHTML=i.slice(0,3).map(((e,t)=>'<a class="aig-jump-btn'+(t>0?" is-alt":"")+'" href="'+n(e.href||"#overview")+'" data-jidx="'+t+'">'+n(e.label)+"</a>")).join(""),i.slice(0,3).forEach(((e,t)=>{if("function"==typeof e.onClick){const n=a.querySelector('[data-jidx="'+t+'"]');n&&(n.onclick=t=>{t.preventDefault(),e.onClick()})}}))}function G(e,t=null,n="talk",a=!1,i=""){
  if(!h.bubbleOpen && !h.minimized){h.bubbleOpen=true;K.hidden=false;}
  if(a)L.innerHTML='';
  if(n==='happy'){h.happyUntil=(typeof performance!=='undefined'?performance.now():Date.now())+1350;h.bounceVel=-5.6;oe(11);}
  else h.bounceVel=-2.8;
  // Local evidence is already complete. A new question must not cut off units or caveats.
  const turn=z(i);turn.querySelector('.aig-bot-text').innerHTML=R(e);U(turn,t);N();fitGuideCard();
}
function F(){return"claude"!==h.persona}function _(e){const t=g()?.[e],n=F();if(!t)return{text:"正在调取分省发用电资料，请稍候。",links:[]};h.activeProvCode=e;const r=t.name||t.short,c="**"+r+"** 2025年全社会用电量 **"+a(t.demand2025,1)+" 亿千瓦时**，规上发电量 **"+a(t.gen2025,1)+" 亿千瓦时**。两者为不同统计范围的序列，差额不能直接作为跨省净受入量。",d=Boolean(window.LabUpgradeBundle),u=t.short||r;return{text:c,links:d?[{label:"查看"+u+"保供专报 ↗",href:"#econ",onClick:()=>document.querySelector('[data-top-route="econ"]')?.click()}]:[{label:u+"发用电专页 ↗",href:"#demand/cn-"+e},{label:u+"四维地图 ↗",href:"#atlas/"+e}]}}function quote(ch){return '**'+ch.t+'**：'+ch.b}
async function Z(e,t=""){if("prov"===e)return _(h.activeProvCode||"44");const o=String(t||({aidc:"算力用电 数据中心",mech136:"136号文 新能源机制电价",dualpeak:"双口径 统调峰值"})[e]||"").trim();await m();{const e=y(o,4);if(e[0]?.direct)return{text:quote(e[0].ch),links:v(e)};if(e.length&&e[0].score>=2.2){const t=e.slice(0,3);return{text:"以下 **"+t.length+" 项**为检索结果，引用前请核对原始来源和统计范围：\n"+t.map(((e,t)=>{const limit=e.ch.i==="mech:MECH-07"?360:(t===0?230:140),n=e.ch.b.slice(0,limit)+(e.ch.b.length>limit?"…":"");return"- **["+e.ch.c+"] "+e.ch.t+"**："+n})).join("\n")+(h.apiKey||h.privateMode?"":"\n*(提示：点顶栏 🔑 填入 DeepSeek Key，可结合站内资料继续提问)*"),links:v(t,3)}}}const r=g();if(r&&!/\d{4}|月/.test(o)){const e=Object.values(r).filter((e=>{const t=e.short||String(e.name||"").slice(0,2);return t&&(o.includes(t)||o.includes(e.name))}));if(1===e.length)return _(e[0].code);if(e.length>1)return{text:"2025年全社会用电量与规上发电量（亿千瓦时），两者差额不代表跨省送受电量：\n"+e.slice(0,4).map((e=>"- **"+e.short+"**：用电 "+a(e.demand2025,1)+"，规上发电 "+a(e.gen2025,1))).join("\n"),links:[{label:"打开31省四维供需地图 ↗",href:"#atlas"}]}}return{text:"暂无足够的匹配资料。请尝试使用统计指标名称、政策文号或工具全名检索。",links:[{label:"浏览全站研究总览 ↗",href:"#overview"}]}}async function $(t,n="",a=""){const i=n||a;
if (i && !researchTarget(i) && window.LabLookupMethods && (/^#methods(?:\/|$)/.test(String(window.location?.hash||'')) || /理论模型|政策工具分类|研究框架|分析框架|研究方案设计|理论依据|推荐理论|峰荷定价理论|能源回弹效应|研究工具箱|多层次研判|国家创新系统|资源基础观|动态能力理论|五力模型/.test(i))){
  W(i);
  try{const res=await window.LabLookupMethods(i);G(res.text,res.links,"talk",!1,"研究方法 · 本地检索")}
  catch{G("方法条目暂时无法读取，请重新打开研究工具箱。",[{label:"研究工具箱",href:"#methods"}],"talk",!1,"本地检索")}
  Q();return
}
if(!h.privateMode&&Boolean(h.apiKey&&h.apiKey.trim())&&i)return void async function(t){h.abortCtrl&&(h.abortCtrl.abort(),h.abortCtrl=null),W(t);const n=s[h.persona],a=h.model||"deepseek-flash",i=h.effort||"high",o="disabled"===i?"关闭思考":"思考:"+i,r=z("⚡ "+a+" ("+o+") · 站内资料"),l=r.querySelector(".aig-bot-text"),c=r.querySelector(".aig-think-box"),d=r.querySelector(".aig-think-body");l.innerHTML='<span class="aig-loading">正在检索站内资料并连接 DeepSeek…</span>';const u=new AbortController;h.abortCtrl=u,h.isTalking=!0,w.classList.add("is-speaking"),X.textContent="停止";let p="",f="",b=null;try{b=await async function(e){await m();const t=[];const a=y(e,18);if(a.length){const e=a.map(((e,t)=>"["+(t+1)+"] 【"+e.ch.c+"】"+e.ch.t+" (路由:"+e.ch.r+")\n"+e.ch.b));t.push("【站内检索资料（共命中 "+a.length+" 条）】\n"+e.join("\n\n"))}else if(window.LabIntelData?.hotspots?.topics){const e=window.LabIntelData.hotspots.topics.map((e=>"- 《"+e.title+"》(#hotspot/"+e.id+")："+(e.judgments||[]).map((e=>e.head)).join("；")));t.push("【站内热点专题摘录】\n"+e.join("\n"))}const o=new Set(a.map((e=>e.ch.c)));return{contextText:t.join("\n\n"),topHits:a,jumpLinks:v(a,3),hitSummary:a.length?"已命中 "+a.length+" 条站内资料（"+[...o].slice(0,3).join("·")+"）":"未命中材料"}}(t);if(h.privateMode||u.signal.aborted||!h.apiKey)return;
if(b.topHits[0]?.direct) {
  l.innerHTML=R(quote(b.topHits[0].ch));U(r,b.jumpLinks);
  const label=r.querySelector('.aig-mode-tag');if(label)label.textContent='本地证据核对';
  return;
}
const s=r.querySelector(".aig-mode-tag");s&&b.topHits.length&&(s.textContent="⚡ "+a+" ("+o+") · 命中全站 "+b.topHits.length+" 条资料片段"),b.jumpLinks.length&&U(r,b.jumpLinks);if(h.privateMode||u.signal.aborted||!h.apiKey)return;const w=[{role:"system",content:n.sysRole+"\n\n回答规范：\n1) 严格依据下方【站内检索资料】中的精确数值、专报结论、政策文号、机制卡、文献参数与实证案例作答，关键数值与结论用 **加粗** 标出；\n2) 可在句末自然附上站内路由链接（格式如 `[查看专报](#briefs/SPECIAL-AIDC-2028-2040)`），方便用户一键跳转核阅；\n3) 默认控制在 150—300 字（若用户要求全面盘点、多国/多省对比或深度推演则完整详尽展开），直奔结论，不讲空话；\n4) 若问及站内未收录的微观变电站布点或潮流仿真，坦诚说明规划前端供需平衡边界。\n\n"+b.contextText},...h.history.slice(-8),{role:"user",content:t}],M=await fetch(e,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+h.apiKey.trim()},body:JSON.stringify("disabled"===i?{model:a,messages:w,stream:!0,max_tokens:4096,thinking:{type:"disabled"}}:{model:a,messages:w,stream:!0,max_tokens:16384,thinking:{type:"enabled"},reasoning_effort:i}),signal:u.signal});if(!M.ok){let e="HTTP "+M.status;try{const t=await M.json();t?.error?.message&&(e=t.error.message)}catch(e){}throw new Error(e)}const x=M.body?.getReader?M.body.getReader():null;if(x){const e=new TextDecoder("utf-8");let t="";for(;;){const{value:n,done:a}=await x.read();if(h.privateMode||u.signal.aborted)return;if(a)break;t+=e.decode(n,{stream:!0});const i=t.split("\n");t=i.pop()||"";for(const e of i){const t=e.trim();if(!t.startsWith("data:"))continue;const n=t.slice(5).trim();if(n&&"[DONE]"!==n)try{const e=JSON.parse(n),t=e?.choices?.[0]?.delta||{};t.reasoning_content&&(f+=t.reasoning_content,c.hidden=!1,d.textContent=f),t.content&&(p+=t.content,l.innerHTML=R(p)),N()}catch(e){}}}}else{const e=await M.json();if(h.privateMode||u.signal.aborted)return;p=e?.choices?.[0]?.message?.content||"",l.innerHTML=R(p)}if(h.privateMode||u.signal.aborted)return;p.trim()?(h.history.push({role:"user",content:t}),h.history.push({role:"assistant",content:p}),h.history.length>16&&(h.history=h.history.slice(-16))):f||(l.innerHTML=R("未收到有效文本回复，请检查模型状态或重试。"))}catch(e){if(e&&"AbortError"===e.name)l.innerHTML=R((p||"已手动停止当前生成。")+" *(已停止)*");else{const n=String(e?.message||"连接异常"),a=await Z("free",t);l.innerHTML=R("⚠️ **DeepSeek 接口调用未成功**（`"+n.slice(0,68)+"`）。以下为站内检索结果：\n"+a.text),U(r,a.links)}}finally{h.abortCtrl===u&&(h.abortCtrl=null),h.isTalking=!1,w.classList.remove("is-speaking"),X.textContent="提问",N()}}(i);i&&W(i);const o=await Z(t,i),r=h.ragCorpus?.stats?.totalChunks,l=r?"📚 全站"+r+"条索引 · 本地检索":"📚 本地检索";G(o.text,o.links,"talk",!1,l),Q()}function J(e){const t=_(e);G(t.text,t.links,"talk",!1,"🗺️ 地图联动 · 2025年发用电"),Q()}function Q(){const e=g()?.[h.activeProvCode]?.short||"广东",t=String(window.location?.hash||"#overview").toLowerCase();let a=(h.ragCorpus?.chipSets||{})[t.startsWith("#hotspot")?"hotspot":t.startsWith("#policy")?"policy":/^#(world|demand|load|data|econ|supply|energy|series)/.test(t)?"data":/^#(knowledge|graph|literature|ontology)/.test(t)?"knowledge":/^#(briefs|short-term|trends|research)/.test(t)?"study":/^#(tools|views)/.test(t)?"tools":""]||[["prov","📍 解读"+e+"供需","请结合站内实测解读"+e+"2025年用电、规上发电、电源结构与保供重点"],["aidc","⚡ 算力/V2G/绿氢专刊","中美日欧2028—2040算力预测及V2G、绿氢三大白底A4专报核心结论是什么？"],["free","🌏 35国电气化与规划","中国电气化率29.5%与欧美日对比如何？国内外十五五及2030电力规划目标有哪些？"],["free","📚 现货实证与气温弹性","经验表1各省1℃气温弹性、136号文机制卡与25省现货实证有哪些核心结论？"]];if(/^#methods(?:\/|$)/.test(t))a=[['free','国家治理','国家人工智能治理'],['free','行业竞争','行业竞争格局与五力模型'],['free','公司战略','公司战略与动态能力'],['free','政策工具','政策工具分类']];Y.innerHTML=a.map((([e,t,a])=>'<button type="button" class="aig-chip" data-aig-topic="'+e+'" data-aig-fullq="'+n(a)+'">'+n(t)+"</button>")).join("")}
// File readers and tool text boxes are dynamic. Capture before their own handlers
// and keep the lock for this document: derived tool-bus values may outlive a form.
function enterLocalMode(event) {
  const field = event.target;
  if (h.privateMode || !field?.matches) return;
  const hasFile = (field.matches('input[type="file"]') && field.files?.length) || event.dataTransfer?.files?.length;
  const inTool = field.closest?.('#tool-work-body, #hs-tool') || field.closest?.('#model-mount, .hs-tool');
  const localInput = inTool && (field.closest?.('.rt-page') || field.matches('textarea') || field.matches('[data-study-meta],[data-sc-title],[data-peak-edit]') || event.type === 'paste' ||
    (field.closest?.('.fuel-security, .park-schedule') && field.matches('input[type="number"], input[type="datetime-local"]')));
  if (!hasFile && !localInput) return;
  h.privateMode = true;
  window.dispatchEvent?.(new CustomEvent('lab:local-only'));
  h.abortCtrl?.abort();
  h.history = [];
  h.apiKey = E.value = '';
  O.textContent = '本地数据模式，当前页面不再连接外部模型。';
  h.keyDrawerOpen = false;
  E.disabled = P.disabled = q.hidden = true;
  h.isTalking=false;w.classList.remove('is-speaking');
  L.textContent = '正在使用本地数据，已关闭联网问答。刷新页面清空本地数据后可重新接入。';
  ee();
}
for (const event of ['change','input','paste','drop']) document.addEventListener(event, enterLocalMode, true);
function ee(){
  if (h.privateMode) {
    P.classList.remove('is-live');
    P.textContent = '仅本地检索';
    P.title = '已清除连接设置。刷新清空工具数据后可重新接入。';
    M.dataset.local='true';
    M.textContent = window.LabOpenAssistant?'研究助手 · 本地':'数据检索 · 仅本地';
    return;
  }
  const e=Boolean(h.apiKey&&h.apiKey.trim()),t="disabled"===h.effort?"无思考":h.effort,n="deepseek-v4-pro"===h.model?"V4-Pro":"Flash",a=h.ragCorpus?.stats?.totalChunks,i=a?" · 全站"+a+"条检索记录":"";P.classList.toggle("is-live",e),P.textContent=e?"🟢 "+n+"·"+t:"🔑 接入API",O.textContent=e?"✅ 已启用 "+h.model+"（思考："+t+i+"）":"密钥仅存内存。联网发送提问、近期对话及相关检索资料，不含工具表格。"+i}function te(e,t=!0){if(!s[e])return;h.persona=e;refreshGuideMotion();const n=s[e];w.setAttribute("data-theme",n.theme),M.setAttribute("data-theme",n.theme),A.textContent=n.badge,I.setAttribute("title",n.credit),T.textContent=n.swapLabel,H.setAttribute("placeholder",n.placeholder),M.textContent=window.LabOpenAssistant?(h.privateMode?"研究助手 · 本地":"AI 研究助手"):(h.privateMode?"数据检索 · 仅本地":n.restoreText),w.querySelectorAll("[data-aig-persona]").forEach((t=>{t.setAttribute("aria-pressed",String(t.dataset.aigPersona===e))})),ie(),t&&G(n.greet,null,"happy",!1)}x&&(V(),window.addEventListener("resize",(()=>{null!==h.posX&&null!==h.posY&&B(h.posX,h.posY)})),setTimeout((()=>{m()}),850));const ne={whale:{},claude:{},rice:{}};function ae(e=!1){const t="claude"===h.persona;return{kind:t?"star":"bubble",x:26+340*Math.random(),y:e?36+460*Math.random():495+30*Math.random(),r:t?3+4*Math.random():2.6+4.4*Math.random(),vy:t?-.25-.32*Math.random():-.42-.48*Math.random(),vx:.34*(Math.random()-.5),phase:Math.random()*Math.PI*2,alpha:.36+.48*Math.random(),burst:!1,life:1}}function ie(){h.particles=[];for(let e=0;e<13;e++)h.particles.push(ae(!0))}function oe(e=9){const t="claude"===h.persona;for(let n=0;n<e;n++){const e=.15*-Math.PI-Math.random()*Math.PI*.7,n=1.6+2.8*Math.random();h.particles.push({kind:t?"star":"bubble",x:196+68*(Math.random()-.5),y:145+52*(Math.random()-.5),r:3.5+4.5*Math.random(),vx:Math.cos(e)*n,vy:Math.sin(e)*n,phase:Math.random()*Math.PI*2,alpha:.94,burst:!0,life:1})}}function re(e,t,n,a,i,o){e.save(),e.translate(t,n),e.rotate(i),e.globalAlpha=Math.max(0,Math.min(1,o)),e.strokeStyle="#e87933",e.lineWidth=1.45,e.lineCap="round";for(let t=0;t<6;t++){const n=t*Math.PI/3;e.beginPath(),e.moveTo(0,0),e.lineTo(Math.cos(n)*a,Math.sin(n)*a),e.stroke()}e.fillStyle="#ffd699",e.beginPath(),e.arc(0,0,.28*a,0,2*Math.PI),e.fill(),e.restore()}function se(e,t){if(!e)return;let n=null,a=0,i=0,o=0,r=0,l=0,c=0,d=!1;e.addEventListener("pointerdown",(t=>{t.button&&0!==t.button||t.target.closest("button, a, input, select")||(n=t.pointerId,null!==h.posX&&null!==h.posY||V(),a=t.clientX,i=t.clientY,o=h.posX,r=h.posY,l=t.clientX,c="undefined"!=typeof performance?performance.now():Date.now(),d=!1,e.setPointerCapture?.(t.pointerId))})),e.addEventListener("pointermove",(e=>{if(null===n||e.pointerId!==n)return;const t=e.clientX-a,s=e.clientY-i;if(!d&&Math.hypot(t,s)>5&&(d=!0,h.isDragging=!0,w.classList.add("is-dragging")),d){const n="undefined"!=typeof performance?performance.now():Date.now(),a=Math.max(8,n-c),i=(e.clientX-l)/a;h.swingVel+=.048*-i,l=e.clientX,c=n,B(o+t,r+s)}}));const u=a=>{if(null!==n&&a.pointerId===n)if(e.releasePointerCapture?.(a.pointerId),n=null,d)h.isDragging=!1,w.classList.remove("is-dragging"),h.bounceVel=-3.8,h.happyUntil=("undefined"!=typeof performance?performance.now():Date.now())+850,oe(7);else if(t){const e=s[h.persona],t=e.pokes[h.pokeIdx%e.pokes.length];h.pokeIdx+=1,h.bubbleOpen=!0,K.hidden=!1,G(t,null,"happy",!1)}};e.addEventListener("pointerup",u),e.addEventListener("pointercancel",u)}se(w.querySelector("#aig-stage"),!0),se(w.querySelector("#aig-bhead"),!1),x&&window.addEventListener("pointermove",(e=>{if(h.minimized||null===h.posX)return;const t=h.posX+.5*u,n=h.posY+100,a=e.clientX-t,i=e.clientY-n;Math.hypot(a,i)<480?(h.targetLookX=Math.max(-1,Math.min(1,a/260)),h.targetLookY=Math.max(-1,Math.min(1,i/260))):(h.targetLookX=0,h.targetLookY=0)})),P.addEventListener('click',()=>{
  h.keyDrawerOpen=!h.keyDrawerOpen;
  q.hidden=!h.keyDrawerOpen;
  if(h.keyDrawerOpen){K.scrollTop=0;m();setTimeout(()=>E.focus({preventScroll:true}),20);}
  fitGuideCard();
}),w.querySelector("#aig-key-save").addEventListener("click",(async()=>{if(h.privateMode)return;const e=E.value.trim()||h.apiKey;if(h.model=D.value||"deepseek-flash",h.effort=j.value||"high",!e)return void(O.textContent="⚠️ 请先粘贴有效的 DeepSeek API Key（sk-... 开头）");h.apiKey=e,h.keyDrawerOpen=!1,q.hidden=!0,await m(),ee();if(h.privateMode)return;const t="disabled"===h.effort?"关闭思考·极速直答":"思考深度 `"+h.effort+"`",n=h.ragCorpus?.stats?.totalChunks;G("已设置模型 `"+h.model+"`，"+t+"。"+(n?"站内索引共 "+n+" 条。":"索引尚未就绪。")+"仅发送提问、近期对话及站内检索资料。请勿输入非公开信息。",null,"happy",!1,"已配置联网问答")})),w.querySelector("#aig-key-clear").addEventListener("click",(()=>{h.abortCtrl&&(h.abortCtrl.abort(),h.abortCtrl=null),h.apiKey="",E.value="",h.history=[],ee(),G("已断开连接并清空对话，当前仅使用站内资料检索。",null,"talk",!1)})),D.addEventListener("change",(()=>{h.model=D.value||"deepseek-flash",ee()})),j.addEventListener("change",(()=>{h.effort=j.value||"high",ee()})),w.querySelector("#aig-clear-chat").addEventListener("click",(()=>{h.abortCtrl&&(h.abortCtrl.abort(),h.abortCtrl=null),h.history=[],L.innerHTML="",G(s[h.persona].greet,null,"happy",!0)})),T.addEventListener("click",(()=>{const e=(i.indexOf(h.persona)+1)%i.length;te(i[e],!0)})),w.querySelector("#aig-dock").addEventListener("click",(e=>{const t=e.target.closest("[data-aig-persona]");t?t.dataset.aigPersona!==h.persona?te(t.dataset.aigPersona,!0):(h.bubbleOpen=!0,K.hidden=!1,h.bounceVel=-4.2):e.target.closest("#aig-btn-bubble")&&(h.bubbleOpen=!h.bubbleOpen,K.hidden=!h.bubbleOpen,h.bubbleOpen&&(h.bounceVel=-3.5));fitGuideCard()})),w.querySelector("#aig-btn-quiet").addEventListener("click",(()=>{h.bubbleOpen=!1,K.hidden=!0})),w.querySelector("#aig-btn-min").addEventListener("click",()=>{h.minimized=true;w.hidden=true;M.hidden=false;refreshGuideMotion();M.focus?.({preventScroll:true})}),window.LabQuickSearch=()=>{h.minimized=false;M.hidden=true;w.hidden=false;refreshGuideMotion();h.bubbleOpen=true;K.hidden=false;h.bounceVel=-4.5;fitGuideCard()},M.addEventListener("click",()=>window.LabOpenAssistant?window.LabOpenAssistant():window.LabQuickSearch()),Y.addEventListener("click",(e=>{const t=e.target.closest("[data-aig-topic]");if(!t)return;const n=t.dataset.aigTopic,a=t.dataset.aigFullq||t.textContent;"free"===n||h.apiKey&&h.apiKey.trim()?$(n,a):$(n,"",t.textContent.replace(/^[^\s]+\s*/,""))})),w.querySelector("#aig-form").addEventListener("submit",(e=>{if(e.preventDefault(),h.abortCtrl)return h.abortCtrl.abort(),void(h.abortCtrl=null);const t=H.value.trim();t&&(H.value="",$("free",t))})),document.addEventListener("click",(e=>{if(e.target.closest("#lab-ai-guide, #aig-restore-pill"))return;const t=e.target.closest(".at-main [data-area], [data-larea]");if(t){const e=t.dataset.area||t.dataset.larea;if(e&&"sea"!==e)return J(e)}const n=e.target.closest(".at-rank-row[data-pick-code]");return n&&n.dataset.pickCode?J(n.dataset.pickCode):void 0})),document.addEventListener("change",(e=>{const t=e.target;t&&!t.closest("#lab-ai-guide")&&t.matches?.('select[data-key="code"], select[data-mctl="code"], #leg-code')&&t.value&&"sea"!==t.value&&J(t.value)})),x&&window.addEventListener("hashchange",(()=>{if(Q(),h.minimized||!h.bubbleOpen)return;const e=String(window.location.hash||"").slice(1).match(/^(?:atlas|demand\/cn-)(\d{2})$/);e&&J(e[1])})),g(),ee(),Q(),G(s.rice.greet,null,"happy",!0),function(){if(!C)return;!function(){if(x)for(const e of i)for(const t of d){const n=new Image,a=window.LabAiGuideSprites?.[e]?.[t];n.src=a||"./assets/ai-guide/"+e+"_"+t+".webp",ne[e][t]=n}}(),ie();let frameId=null;
const e=S.width,t=S.height,n=a=>{frameId=null;if(!h.minimized&&!motionPref?.matches){const n=.001*a;C.clearRect(0,0,e,t),h.lookX+=.09*(h.targetLookX-h.lookX),h.lookY+=.09*(h.targetLookY-h.lookY),h.swingVel+=.16*-h.swingAngle,h.swingVel*=.84,h.swingAngle=Math.max(-.28,Math.min(.28,h.swingAngle+h.swingVel)),h.bounceVel+=.22*-h.bounceY,h.bounceVel*=.78,h.bounceY+=h.bounceVel;const c=function(e){if(e<h.happyUntil||h.isDragging)return"happy";if(e>=h.nextBlinkAt&&(h.blinkUntil=e+135,h.doubleBlinkPending?(h.doubleBlinkPending=!1,h.nextBlinkAt=e+2800+2500*Math.random()):Math.random()<.28?(h.doubleBlinkPending=!0,h.nextBlinkAt=e+250):h.nextBlinkAt=e+2900+2400*Math.random()),e<h.blinkUntil)return"blink";if(h.isTalking){const t=.001*e;return Math.sin(22*t)+.38*Math.sin(13.5*t)>.04?"talk":"idle"}return"idle"}(a),d=ne[h.persona]||{};let u=d[c];u&&u.complete&&u.naturalWidth||(u=d.idle);const p=Math.max(.65,1+.012*h.bounceY);if(C.save(),C.fillStyle="claude"===h.persona?"rgba(68, 38, 16, 0.28)":"rgba(10, 42, 58, 0.36)",C.beginPath(),C.ellipse(.5*e+24*h.swingAngle,526,68*p,10.5*p,0,0,2*Math.PI),C.fill(),C.restore(),u&&u.complete&&u.naturalWidth>0){const t=u.naturalWidth,a=u.naturalHeight,i=Math.min(498/a,348/t),o=t*i,r=a*i,s=.5*(e-o),l=524-r,c="rice"===h.persona,d="whale"===h.persona,p=Math.sin(n*(c?3.2:2.35)),g=c?-3.4*Math.abs(Math.sin(4.4*n)):0,f=h.isTalking?1.2*Math.sin(15.5*n):0,b=a/46,m=r/46;for(let e=0;e<46;e++){const i=e/46,r=Math.pow(Math.max(0,1-1.15*i),1.42),y=Math.sin(i*Math.PI),k=i>.38&&i<.9?Math.sin((i-.38)/.52*Math.PI):0,v=d||c?2.7:1.9,w=o*(1+.011*p*y),M=s+.5*(o-w)+(r*(2.6*Math.sin(1.7*n)+6*h.lookX)+k*Math.sin(n*(d||c?2.8:2.1)-1.1)*v+Math.pow(i,1.32)*h.swingAngle*68),x=l+e*m+(h.bounceY+g-Math.pow(1-i,1.18)*(2.5*p+f-2.2*h.lookY)-Math.abs(h.swingAngle)*i*7),S=Math.max(0,e*b-.3),L=Math.min(a-S,b+.65);C.drawImage(u,0,S,t,L,M,x,w,m+.65)}if(c){C.save();for(let e=0;e<3;e++){const t=(.55*n+.33*e)%1,a=s+o*(.78+.05*e)+3.5*Math.sin(3*n+e),i=l+.48*r-28*t;C.globalAlpha=.42*Math.sin(t*Math.PI),C.strokeStyle="#ffffff",C.lineWidth=2.2,C.lineCap="round",C.beginPath(),C.moveTo(a,i+7),C.quadraticCurveTo(a+4*Math.sin(4*n+e),i+3.5,a,i),C.stroke()}C.restore()}}for(let e=h.particles.length-1;e>=0;e--){const t=h.particles[e];if(t.x+=t.vx+.24*Math.sin(2.1*n+t.phase),t.y+=t.vy,t.burst){if(t.vy+=.055,t.life-=.024,t.life<=0){h.particles.splice(e,1);continue}}else t.y<22&&Object.assign(t,ae(!1));const a=t.alpha*(t.burst?t.life:.55+.45*Math.sin(2.6*n+t.phase));"bubble"===t.kind?(i=C,o=t.x,r=t.y,s=t.r,l=a,i.save(),i.globalAlpha=Math.max(0,Math.min(1,l)),i.strokeStyle="#7cf2de",i.fillStyle="rgba(91, 185, 255, 0.18)",i.lineWidth=1.35,i.beginPath(),i.arc(o,r,s,0,2*Math.PI),i.fill(),i.stroke(),i.fillStyle="#e9fffb",i.beginPath(),i.arc(o-.32*s,r-.32*s,Math.max(.9,.24*s),0,2*Math.PI),i.fill(),i.restore()):re(C,t.x,t.y,t.r,1.1*n+t.phase,a)}}var i,o,r,s,l;if(!h.minimized&&!motionPref?.matches)frameId=requestAnimationFrame(n)};
refreshGuideMotion=()=>{
  if(frameId!==null){window.cancelAnimationFrame?.(frameId);frameId=null;}
  if(h.minimized) return;
  if(!motionPref?.matches){frameId=requestAnimationFrame(n);return;}
  const img=ne[h.persona]?.idle;
  if(img?.naturalWidth){C.clearRect(0,0,e,t);const k=Math.min(e/img.naturalWidth,t/img.naturalHeight);
    C.drawImage(img,(e-img.naturalWidth*k)/2,t-img.naturalHeight*k,img.naturalWidth*k,img.naturalHeight*k);}
  else if(img) img.onload=refreshGuideMotion;
};
motionPref?.addEventListener?.('change',refreshGuideMotion);
refreshGuideMotion();}()})();
