// 从仓库中正式验收过的模型实现生成单文件 Worker，避免维护第二份模型逻辑。
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const read=path=>readFile(new URL(path,import.meta.url),'utf8');
const model=await read('../../scripts/online-deepseek.mjs');
const gateway=await read('./gateway.mjs');
const dependency="import {generateAnalysis,validateInput} from '../../scripts/online-deepseek.mjs';";
assert(gateway.includes(dependency));
const source=model.replace(/^export (?:async )?function /gm,line=>line.slice('export '.length))
  +'\n'+gateway.replace(dependency,'');
assert(!/^\s*import\b/m.test(source));
assert(!/sk-[a-zA-Z0-9]{25,}/.test(source));
const dir=new URL('./dist/server/',import.meta.url);
await mkdir(dir,{recursive:true});
await writeFile(new URL('index.js',dir),source);
console.log('研究助手服务已构建，未写入运行凭据。');
