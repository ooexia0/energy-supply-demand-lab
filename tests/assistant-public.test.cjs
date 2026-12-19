const test=require('node:test'),assert=require('node:assert/strict');
const C=require('../assistant-core.js'),library=require('../assistant-public.js');
const q='广东如果想要完成明年的碳减排目标，其在核电零碳电力证书方面可以做什么吗？';
test('公开研判的匹配不引入未来信息，只有同一问题才直接展开',()=>{
  assert.equal(library.exact(q,'2026-12-19'),'nuclear');
  assert.equal(library.exact(q,'2027-01-01'),undefined);
  assert.equal(library.exact('广东核电证书可否交易？','2026-12-19'),undefined);
  assert.equal(library.related('广东核电证书可否交易？'),'nuclear');
  assert.equal(library.related('截至2026年10月10日海南凯美特检修进展如何？'),undefined);
  assert.equal(library.related('安庆凯美特复产情况'),undefined);
  assert.equal(library.related('广东数据中心用电量'),'compute');
  assert.equal(library.read('unknown',C),undefined);
});
test('公开研判的发文日期、证据编号、摘编标记和导出相互一致',async()=>{
  assert.equal(library.entries.length,4);
  const {generateAnalysis}=await import('../scripts/online-deepseek.mjs');
  for(const row of library.entries){
    const turn=library.read(row.id,C),pub=turn.publication,req=C.requestFor(turn);
    assert.equal(turn.analysis,undefined);
    assert.ok(turn.result.items.every(x=>x.date<=pub.date&&x.url.startsWith('https://')));
    assert.ok(req.sources.every(s=>pub.analysis.findings.some(f=>f.refs.includes(s.id))));
    assert.equal(library.exact(turn.question,pub.date),row.id);
    assert.match(C.exportText([turn]),/DeepSeek 公开研判.*2026-12-19.*非实时回答/);
    assert.doesNotMatch(C.exportText([turn]),/DeepSeek 辅助分析/);
    assert.doesNotMatch(JSON.stringify(turn),/用户选中的课题记忆|public-sample|2118\.73/);
    const fetcher=async()=>Response.json({model:pub.model,usage:{prompt_tokens:2,completion_tokens:1,total_tokens:3},
      choices:[{finish_reason:'stop',message:{content:JSON.stringify(pub.analysis)}}]});
    const got=await generateAnalysis(req,{apiKey:'dummy-public-test',now:new Date(pub.date),fetcher});
    assert.deepEqual(got.analysis,pub.analysis);
  }
});
