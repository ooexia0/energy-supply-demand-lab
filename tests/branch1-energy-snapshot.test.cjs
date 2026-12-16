const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const read = name => fs.readFileSync(path.join(__dirname, '..', 'data', name), 'utf8');

test('首页同步还原全部能源序列和逐点来源，不需要发起网络请求', () => {
  const window = {};
  const code = read('snapshot.js');
  assert.ok(Buffer.byteLength(code) < 400 * 1024);
  vm.runInNewContext(code, {window});
  assert.deepEqual(JSON.parse(JSON.stringify(window.LabIntelData.energy)), JSON.parse(read('energy.json')));
});
