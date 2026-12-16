// 年度实绩、取整差和模型假设分别列示。研究页和打印页读取同一行。
(() => {
  'use strict';
  const esc = x => String(x ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n = (v,d=2) => v==null ? '—' : Number(v).toLocaleString('zh-CN',{maximumFractionDigits:d});
  const pct = x=>x==null?'待核':n(x)+'%';
  const diff = x=>x==null?'待核':(x>0?'+':'')+n(x);
  const link = (url,label)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(label)+' ↗</a>';
  const names = ['第一产业','第二产业','第三产业','城乡居民生活'];
  function summary(r) {
    const gap=r.growthGap, title=r.region+'用电增速';
    if(gap==null) return [r.region+'全社会用电量为'+n(r.reported)+'亿千瓦时',
      '根据两年公布总量反算，用电量增长约'+pct(r.ratioGrowth)+'。尚未核到同口径发布增速，暂不计算增速差。'];
    const subject=r.code==='CN'?'国内生产总值':'地区生产总值';
    return [title+(gap===0?'与经济增速持平':(gap>0?'高于':'低于')+'经济增速'+n(Math.abs(gap))+'个百分点'),
      r.year+'年，'+r.region+'全社会用电量为'+n(r.reported)+'亿千瓦时，同比增长'+pct(r.publishedGrowth)+'。同期，'+subject+'按不变价格计算增长'+pct(r.gdpGrowth)+'。'];
  }
  function partNote(r) {
    if(!r.reportedParts.length) return '现有资料未同时列出三次产业及居民生活用电量，暂不判断各项拉动。';
    const total=Number(r.reported)+r.difference;
    if(Math.abs(r.difference)>r.tolerance) return '三次产业和居民生活用电合计'+n(total)+'亿千瓦时，比公布总量'+(r.difference>0?'多':'少')+
      Math.abs(r.difference).toFixed(2)+'亿千瓦时，超过按公布精度计算的最大取整差'+n(r.tolerance,4)+'亿千瓦时。核清差额前，暂不分行业解释增速差。';
    return '三次产业和居民生活用电合计'+n(total)+'亿千瓦时，与公布总量的差额在取整范围内。行业归因还需同口径的基期用电量和可比价增加值。';
  }
  function chart(r) {
    const bars=[['全社会用电量',r.publishedGrowth],['实际GDP',r.gdpGrowth]];
    if(r.publishedGrowth==null) bars[0]=['用电量（反算）',r.ratioGrowth];
    const max=Math.ceil(Math.max(...bars.map(x=>Number(x[1])))/2)*2;
    return '<figure><figcaption>'+r.year+'年'+r.region+'用电量与实际GDP同比增速（%）</figcaption>'+
      bars.map(([name,v],i)=>'<div class="ar-bar"><span>'+name+'</span><div><i style="width:'+(v/max*100)+'%"></i></div><b>'+pct(v)+'</b></div>').join('')+
      '<div class="ar-bar ar-axis"><span></span><div><span>0</span><span>'+n(max/2)+'</span><span>'+max+'</span></div><b></b></div></figure>';
  }
  function report(r, base) {
    const [head,text]=summary(r);
    const growth = r.partGrowth?.length===4 ? '<p>分产业看，第一、第二、第三产业用电量分别增长'+
      r.partGrowth.slice(0,3).map(x=>x+'%').join('、')+'，城乡居民生活用电量增长'+r.partGrowth[3]+'%。</p>' : '';
    const compare = r.ratioGrowth!=null && r.publishedGrowth!=null ?
      '<p>用'+base.year+'年和'+r.year+'年的用电总量反算，增速为'+pct(r.ratioGrowth)+'。'+
        (r.decision.includes('待核可比基数') ? '反算结果与公布增速的差异超出取整范围，需核对可比基数及后续修订。':'反算结果与公布增速的差异在取整范围内。')+'</p>':'';
    return '<article class="ar-report"><header><span>电力看经济　/　年度观察</span><span>'+r.region+'　'+r.year+' 年</span></header>'+
      '<h2>'+head+'</h2><p>'+text+'</p>'+growth+chart(r)+
      '<section><h3>统计口径与复核事项</h3><p>'+partNote(r)+'</p>'+compare+
      '<p>增速差按全社会用电量公布同比减去实际GDP增速计算。居民生活用电单列，不与生产部门增加值配对。</p></section>'+
      '<footer>用电量取自'+link(r.sourceUrl,r.sourceName)+(r.year===2025?'，上年总量取自'+link(base.sourceUrl,base.sourceName):'')+
      '。实际GDP增速取自'+link(r.gdpUrl,r.gdpSource)+'。</footer></article>';
  }
  const tr = cells=>'<tr>'+cells.map(c=>'<td>'+c+'</td>').join('')+'</tr>';
  function evidence(r, pair) {
    const rows=pair.map(x=>tr([x.year,x.reported,...(x.reportedParts.length?x.reportedParts:['—','—','—','—']),
      diff(x.difference),n(x.tolerance,4),link(x.sourceUrl,x.sourceName)])).join('');
    return '<section class="ar-evidence"><h3>'+r.region+'年度原表核对</h3><p>单位为亿千瓦时。差额为四项合计减公布总量，横线表示本版未收齐数据。</p>'+
      '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>年度</th><th>全社会</th>'+
      names.map(x=>'<th>'+x+'</th>').join('')+'<th>差额</th><th>最大取整差</th><th>用电来源</th></tr></thead><tbody>'+rows+'</tbody></table></div>'+
      pair.map(x=>'<p><b>'+x.year+'年</b>　'+esc(x.decision)+'。实际GDP增速 '+pct(x.gdpGrowth)+'，见'+link(x.gdpUrl,x.gdpSource)+'。</p>').join('')+
      '<p>最大取整差为总量与各项末位计量单位之和的一半。行业模型中的分摊值仅用于试算，不进入上方汇报。</p></section>';
  }
  function register(rows) {
    return '<details class="ar-register"><summary>查看全国及九省区两年核对表（'+rows.length+' 组）</summary>'+
      '<div class="s2-table-wrap"><table class="s2-table"><thead><tr><th>地区</th><th>年度</th><th>公布电量</th><th>站内基准</th><th>用电同比</th><th>实际GDP增速</th><th>差值（百分点）</th><th>处理意见</th></tr></thead><tbody>'+
      rows.map(r=>tr(['<button type="button" data-ar-code="'+esc(r.code)+'" data-ar-year="'+r.year+'">'+esc(r.region)+'</button>',
        r.year,r.reported,n(r.total),pct(r.publishedGrowth),pct(r.gdpGrowth),diff(r.growthGap),esc(r.decision)])).join('')+'</tbody></table></div></details>';
  }
  function render(mount,rows,openModel) {
    const parts=(window.location?.hash||'').split('/');
    let code=rows.some(r=>r.code===parts[2])?parts[2]:'YN';
    let year=parts[3]==='2024'?2024:2025;
    let brief=false;
    const bind=(q,ev,fn)=>mount.querySelector(q)?.addEventListener(ev,fn);
    function paint() {
      const pair=rows.filter(x=>x.code===code), r=pair.find(x=>x.year===year);
      const select=(c,y)=>{
        code=c;year=y;
        if(window.history?.replaceState) window.history.replaceState(null,'','#tools/pe-gap-elasticity/'+code+'/'+year);
        paint();
      };
      mount.innerHTML='<div class="annual-view'+(brief?' is-brief':'')+'"><div class="s2-toolbar ar-toolbar">'+
        '<label>地区 <select id="ar-region">'+rows.filter(x=>x.year===year).map(x=>'<option value="'+x.code+'"'+(x.code===code?' selected':'')+'>'+x.region+'</option>').join('')+'</select></label>'+
        '<label>年度 <select id="ar-year">'+pair.map(x=>'<option'+(x.year===year?' selected':'')+'>'+x.year+'</option>').join('')+'</select></label>'+
        '<button class="s2-btn" id="ar-mode">'+(brief?'返回研究页':'一页汇报')+'</button><button class="s2-btn is-ghost" id="ar-print">打印 / 存为 PDF</button>'+
        '<a class="s2-btn is-ghost" href="./data/econ/annual-review.csv" download>下载 20 组底表</a>'+
        '<button class="s2-btn is-ghost" id="ar-model">分解方法演示</button></div>'+
        report(r,pair[0])+(brief?'':evidence(r,pair)+register(rows))+'</div>';
      bind('#ar-region','change',e=>select(e.target.value,year));
      bind('#ar-year','change',e=>select(code,Number(e.target.value)));
      bind('#ar-mode','click',()=>{brief=!brief;paint();});
      bind('#ar-print','click',()=>window.print());
      bind('#ar-model','click',()=>openModel(code));
      mount.querySelectorAll('[data-ar-code]').forEach(el=>el.addEventListener('click',()=>{
        select(el.dataset.arCode,Number(el.dataset.arYear));
        mount.querySelector('.annual-view')?.scrollIntoView({block:'start'});
      }));
    }
    paint();
  }
  window.LabAnnualReview={render};
})();
