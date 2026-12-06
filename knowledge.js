(() => {
  'use strict';
  const {topics,provinces,caseFigures,provincialCases}=window.LabKnowledgeContent;
  const archive=window.LabKnowledgeSources;
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const topicById=Object.fromEntries(topics.map(t=>[t.id,t]));
  const colors=['#096c70','#a95615','#694d9e','#22623f'];
  const sourceFor=term=>archive.items.find(s=>s.title.includes(term));
  const original=s=>'<a class="k-original" href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+esc(s.title)+' ↗</a>';
  const internal=(id,label)=>'<a href="#knowledge/'+id+'">'+esc(label)+'</a>';
  const shortNav=()=>'<nav class="k-crumb" aria-label="专栏导航"><a href="#knowledge">供需分析知识</a><span aria-hidden="true">/</span>';
  function sourceStrip(terms) {
    const sources=[...new Set(terms.map(sourceFor).filter(Boolean))];
    return '<ul class="k-links">'+sources.map(s=>'<li>'+original(s)+'<small>'+esc(s.date)+'</small></li>').join('')+'</ul>';
  }
  function applicationTable(table){
    if(!table)return '';
    return '<section class="k-article k-application"><h2>'+esc(table.title)+'</h2><div class="k-tablewrap"><table><thead><tr>'+table.columns.map(label=>'<th scope="col">'+esc(label)+'</th>').join('')+'</tr></thead><tbody>'+table.rows.map(([signal,data,method,term])=>{
      const source=sourceFor(term);
      const link=source?'<a class="k-original" href="'+esc(source.url)+'" target="_blank" rel="noopener noreferrer" aria-label="'+esc(source.title)+'">查看原文 ↗</a>':'';
      return '<tr><th scope="row">'+esc(signal)+'</th><td>'+esc(data)+'</td><td>'+esc(method)+link+'</td></tr>';
    }).join('')+'</tbody></table></div></section>';
  }
  function figure(chart){
    return '<figure class="k-figure"><figcaption><strong>'+esc(chart.title)+'</strong><span>'+esc(chart.credit||'教学算例')+' · '+esc(chart.unit)+'</span></figcaption><canvas height="245" role="img" aria-label="'+esc(chart.title)+'，具体数值见下方数据表"></canvas><div class="k-legend">'+chart.series.map(([name],i)=>'<span><i style="background:'+colors[i]+'"></i>'+esc(name)+'</span>').join('')+'</div><p>'+esc(chart.note)+'</p>'+(chart.source?sourceStrip([chart.source]):'')+'<details><summary>查看图表数值</summary><div class="k-tablewrap"><table><thead><tr><th scope="col">观测点</th>'+chart.series.map(([n])=>'<th scope="col">'+esc(n)+'</th>').join('')+'</tr></thead><tbody>'+chart.labels.map((l,i)=>'<tr><th scope="row">'+esc(l)+'</th>'+chart.series.map(([,v])=>'<td>'+v[i]+'</td>').join('')+'</tr>').join('')+'</tbody></table></div></details></figure>';
  }
  const observers=[];
  function paintGraph(canvas,c){
    if(!canvas) return;
    function draw(){
      const w=Math.max(240,Math.floor(canvas.getBoundingClientRect().width)), h=w<480?185:220;
      const scale=Math.min(3,window.devicePixelRatio||1);
      canvas.width=w*scale;canvas.height=h*scale;canvas.style.height=h+'px';
      const ctx=canvas.getContext('2d');if(!ctx)return;
      ctx.scale(scale,scale);
      const nums=c.series.flatMap(([,v])=>v),max=Math.max(...nums);
      const raw=max/4,unit=Math.pow(10,Math.floor(Math.log10(raw||1)));
      const jump=([1,2,2.5,5,10].find(v=>v>=raw/unit)||10)*unit;
      const top=Math.ceil(max/jump)*jump, L=36,R=24,T=13,B=h-34;
      const domain=c.labels.map((s,i)=>/^\d+(?:\.\d+)?时$/.test(s)?parseFloat(s):i);
      const x=i=>c.kind==='bar' ? L+(w-L-R)*(i+.5)/c.labels.length : L+(w-L-R)*(domain[i]-domain[0])/(domain.at(-1)-domain[0]||1);
      const y=v=>B-(B-T)*v/(top||1);
      ctx.font='11px "Microsoft YaHei",sans-serif';
      ctx.lineWidth=1;ctx.textAlign='right';ctx.fillStyle='#53685f';
      for(let value=0;value<=top+.001;value+=jump){
        const yy=y(value);ctx.strokeStyle='#dce5dd';ctx.beginPath();ctx.moveTo(L,yy);ctx.lineTo(w-R,yy);ctx.stroke();ctx.fillText(String(+value.toFixed(2)),L-6,yy+4);
      }
      ctx.textAlign='center';
      c.labels.forEach((l,i)=>{if(c.kind!=='bar'&&w<550&&c.labels.length>4&&i%2===1&&i!==c.labels.length-1)return;ctx.fillText(l.replace('元/吨',''),x(i),B+20,Math.max(37,(w-L-R)/c.labels.length+7));});
      c.series.forEach(([,vals],j)=>{
        if(c.kind==='bar'){
          const bw=Math.min(62,(w-L-R)/c.labels.length*.54);
          ctx.fillStyle=colors[j];
          vals.forEach((v,i)=>{ctx.fillRect(x(i)-bw/2,y(v),bw,B-y(v));ctx.fillText(String(v),x(i),Math.max(11,y(v)-5));});
          return;
        }
        ctx.strokeStyle=colors[j];ctx.lineWidth=j===c.series.length-1?3:2.3;
        ctx.setLineDash(j===1?[6,4]:j===3?[2,2]:[]);
        ctx.beginPath();vals.forEach((v,i)=>i?ctx.lineTo(x(i),y(v)):ctx.moveTo(x(i),y(v)));ctx.stroke();ctx.setLineDash([]);
        ctx.fillStyle=colors[j];vals.forEach((v,i)=>{ctx.beginPath();ctx.arc(x(i),y(v),2.6,0,Math.PI*2);ctx.fill();});
      });
    }
    draw();
    if(window.ResizeObserver){const resize=new ResizeObserver(draw);resize.observe(canvas.parentElement);observers.push(resize);}
  }
  function home(mount){
    const featured=topics[0],n=archive.items.length;
    mount.innerHTML='<div class="labk"><header class="k-mast"><div class="k-mastcopy"><h1>供需分析知识</h1><p>从一次天气过程、一条负荷曲线或一笔跨省送电，追到影响电力供需的具体环节。各专题结合南方五省区案例，附有分析步骤、数据口径和原文。</p><div class="k-actions">'+internal('sources','检索 '+n+' 篇原文')+internal('regions','查阅五省区案例')+'</div></div><div class="k-cover"><div class="k-coverlabel">本期导读 · 源荷平衡</div><strong>日落之后，谁来补上供给？</strong><div class="k-mini" aria-hidden="true">'+[5,7,12,23,38,56,73,80,85,73,62,46,27,15,7,4].map(v=>'<i style="height:'+v+'%"></i>').join('')+'</div>'+internal(featured.id,'看净负荷与晚峰爬坡 →')+'</div></header><section aria-labelledby="k-index"><div class="k-heading"><h2 id="k-index">分析专题</h2></div><div class="k-topicgrid">'+topics.map(t=>'<a class="k-topic" href="#knowledge/'+t.id+'"><strong>'+esc(t.title)+'</strong><span>'+esc(t.question)+'</span><i aria-hidden="true">↗</i></a>').join('')+'</div></section><div class="k-bottom"><div><h2>南方五省区</h2><p>以本地供需特征选择切入点。</p><div class="k-provs">'+provinces.map((v,i)=>internal('region-'+i,v[0])).join('')+'</div></div><div><h2>原文与收录范围</h2><p>'+esc(archive.scope)+'</p>'+internal('sources','查看篇目、日期及原文 ↗')+'</div></div></div>';
  }
  function topicPage(mount,t){
    const charts=[t.chart,caseFigures[t.id]].filter(Boolean);
    mount.innerHTML='<article class="labk">'+shortNav()+'<span>'+esc(t.title)+'</span></nav><header class="k-lead"><span>分析专题</span><h1>'+esc(t.title)+'</h1><h2>'+esc(t.question)+'</h2><p>'+esc(t.lead)+'</p></header><div class="k-detailgrid"><div><section class="k-article"><h2>原文中的观察</h2><p>'+esc(t.caseText)+'</p></section>'+charts.map(figure).join('')+applicationTable(t.applicationTable)+'<section class="k-article"><h2>实验室分析步骤</h2><ol class="k-steps">'+t.steps.map(([label,body])=>'<li><strong>'+esc(label)+'</strong><p>'+esc(body)+'</p></li>').join('')+'</ol></section></div><aside><section class="k-note"><h2>需要的数据</h2><p>'+esc(t.data)+'</p><a href="#resources/observations">查平台数据 →</a></section><section class="k-note"><h2>口径核查</h2><p>'+esc(t.check)+'</p></section><section class="k-note"><h2>五省区怎么用</h2><p>'+esc(t.apply)+'</p></section></aside></div><section class="k-article"><h2>原文依据</h2>'+sourceStrip(t.sources)+internal('sources-'+t.id,'检索本专题全部篇目 →')+'</section><nav class="k-provs" aria-label="其他专题">'+topics.filter(x=>x!==t).map(x=>internal(x.id,x.title)).join('')+'</nav></article>';
    mount.querySelectorAll('canvas').forEach((canvas,i)=>paintGraph(canvas,charts[i]));
  }
  function regions(mount,i){
    const chosen=Number.isInteger(i)&&i>=0&&i<provinces.length;
    const rows=chosen?[[i,provinces[i]]]:provinces.map((v,i)=>[i,v]);
    mount.innerHTML='<div class="labk">'+shortNav()+'<span>五省区案例</span></nav><header class="k-lead"><h1>'+esc(chosen?provinces[i][0]+'供需分析':'南方五省区案例')+'</h1><p>先确认本省约束，再与送受端和相邻省区交叉验证。每个入口附有原作者的地区分析。</p></header><nav class="k-provs" aria-label="五省区">'+internal('regions','全部')+provinces.map((r,k)=>internal('region-'+k,r[0])).join('')+'</nav><div class="k-regions">'+rows.map(([idx,[name,label,body,term,topic]])=>'<article class="k-region"><div class="k-regionhead"><span>'+esc(name)+'</span><h2>'+esc(label)+'</h2></div><p>'+esc(body)+'</p><h3>原文案例</h3><p>'+esc(provincialCases[idx].facts)+'</p><div class="k-tablewrap"><table><thead><tr><th>研判环节</th><th>对照数据</th></tr></thead><tbody>'+provincialCases[idx].fields.map(([label,data])=>'<tr><th scope="row">'+esc(label)+'</th><td>'+esc(data)+'</td></tr>').join('')+'</tbody></table></div><div class="k-regionlinks">'+internal(topic,'阅读专题 · '+topicById[topic].title)+'</div>'+sourceStrip([term,...provincialCases[idx].more])+'</article>').join('')+'</div></div>';
  }
  function catalogue(mount,pre){
    const groups=[...new Set(archive.items.flatMap(r=>r.regions))].sort((a,b)=>a.localeCompare(b,'zh-CN'));
    const state={q:'',tag:topicById[pre]?pre:'',region:'',year:'',page:0};
    const options=(values,current)=>values.map(([key,name])=>'<option value="'+esc(key)+'"'+(key===current?' selected':'')+'>'+esc(name)+'</option>').join('');
    const years=[...new Set(archive.items.map(s=>s.date.slice(0,4)))].sort().reverse();
    mount.innerHTML='<div class="labk">'+shortNav()+'<span>原文篇目库</span></nav><header class="k-lead"><h1>原文篇目库</h1><p>'+esc(archive.scope)+'</p></header><form class="k-filters" role="search"><label>检索题名或内容<input type="search" name="q" placeholder="例如 金沙江、午间、煤价"></label><label>专题<select name="tag"><option value="">全部专题</option>'+options(topics.map(t=>[t.id,t.title]),state.tag)+'</select></label><label>地区<select name="region"><option value="">全部地区</option>'+options(groups.map(g=>[g,g]),'')+'</select></label><label>发表年份<select name="year"><option value="">全部年份</option>'+options(years.map(y=>[y,y]),'')+'</select></label></form><div class="k-results" aria-live="polite"></div><div class="k-sourcelist"></div><div class="k-pages"></div></div>';
    const form=mount.querySelector('form'),list=mount.querySelector('.k-sourcelist'),results=mount.querySelector('.k-results'),pages=mount.querySelector('.k-pages');
    function show(){
      const q=state.q.toLowerCase().trim();
      const selected=archive.items.filter(s=>(!state.tag||s.tags.includes(state.tag))&&(!state.region||s.regions.includes(state.region))&&(!state.year||s.date.startsWith(state.year))&&(!q||[s.title,s.note,s.kind,...s.regions,...s.tags.map(id=>topicById[id].title)].join(' ').toLowerCase().includes(q)));
      const size=12,totalPages=Math.ceil(selected.length/size);
      state.page=Math.max(0,Math.min(state.page,totalPages-1));
      const rows=selected.slice(state.page*size,state.page*size+size);
      results.textContent='共 '+selected.length+' 篇'+(rows.length?' · 按发表日期从近到远排列':'');
      list.innerHTML=rows.length?rows.map(s=>'<article class="k-source"><time datetime="'+s.date+'">'+s.date+'</time><div><h2>'+original(s)+'</h2>'+(s.note?'<p>'+esc(s.note)+'</p>':'')+'<small>'+esc([s.kind,...s.regions,...s.tags.map(t=>topicById[t].title)].filter(Boolean).join(' · '))+'</small></div></article>').join(''):'<p class="k-empty">没有符合当前条件的篇目。可放宽年份、地区或关键词。</p>';
      pages.innerHTML=totalPages>1?'<button type="button" data-dir="-1"'+(state.page===0?' disabled':'')+'>上一页</button><span>第 '+(state.page+1)+' / '+totalPages+' 页</span><button type="button" data-dir="1"'+(state.page+1===totalPages?' disabled':'')+'>下一页</button>':'';
    }
    form.addEventListener('submit',e=>e.preventDefault());
    form.addEventListener('input',e=>{state[e.target.name]=e.target.value;state.page=0;show();});
    pages.addEventListener('click',e=>{const b=e.target.closest('button');if(b){state.page+=Number(b.dataset.dir);show();results.scrollIntoView({block:'start'});}});
    show();
  }
  window.LabKnowledge={render(mount,id=''){
    observers.splice(0).forEach(observer=>observer.disconnect());
    if(topicById[id])topicPage(mount,topicById[id]);
    else if(id==='regions'||/^region-[0-4]$/.test(id))regions(mount,id==='regions'?undefined:Number(id.slice(7)));
    else if(id==='sources'||id.startsWith('sources-'))catalogue(mount,id.slice(8));
    else home(mount);
  }};
})();
