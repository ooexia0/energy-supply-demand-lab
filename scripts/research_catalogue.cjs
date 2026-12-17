// Export the same public entries used by the gallery and its offline download.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
for (const name of ['core','scope','applications','general','theory-a','theory-b','theory-c',
                    'policy','frameworks','cases','design','methods','model-notes','gallery'])
  require('../rt-' + name);
const source = fs.readFileSync(path.join(root,'app.js'),'utf8');
const models = [...source.matchAll(/\{id:"([^"]+)",tier:"[^"]+",tab:"([^"]+)"/g)].map(([,id,tab])=>({id,tab}));
const {rows,cases} = RTGallery.catalogue(RTCore.context(models));
const brief = x => ({name:x.name,kind:RTGallery.kinds[x.kind],intro:x.intro,limit:x.limit});
if (process.argv[2]==='--methods') {
  process.stdout.write(JSON.stringify(Object.fromEntries(rows.map(x=>[x.id,brief(x)]))));
} else {
  const rounds = require('../lab-records').rounds;
  const window = {};
  // The browser directory only needs a window to register its public API.
  require('node:vm').runInNewContext(fs.readFileSync(path.join(root,'page-directory.js'),'utf8'), {window});
  const entries = window.LabDirectory.researchEntries();
  const item = x=>({...brief(x),id:x.id,group:x.group,example:x.example,question:x.question,
    tags:[...x.tags,...x.levels.map(k=>RTScope.levelNames[k])],methods:x.methods});
  process.stdout.write(JSON.stringify({rows:rows.map(item),cases:cases.map(item),rounds,entries}));
}
