const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ctx = vm.createContext({localStorage: {getItem: () => null}});
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'app.js'), 'utf8').replace(/\binit\(\);\s*$/, ''), ctx);
const event = {id:'synthetic-1',type:'craving',ts:'2026-01-01T12:00:00Z',note:'synthetic'};
test('valid backup normalizes fields', () => {
  const out = ctx.normalizeBackup({events:[{...event,unexpected:'ignore'}],settings:{goal:'reduce'}});
  assert.equal(out.events[0].ts,'2026-01-01T12:00:00.000Z');
  assert.equal(out.events[0].unexpected,undefined);
  assert.equal(out.settings.goal,'reduce');
});
test('rejects malformed, injected ID, unknown type and duplicate records', () => {
  for (const events of [[{...event,id:'" onclick="bad'}],[{...event,type:'unknown'}],[{...event,ts:'bad'}],[event,event]]) {
    assert.throws(() => ctx.normalizeBackup({events}));
  }
});
test('formula-like CSV values are escaped', () => {
  assert.equal(ctx.csvCell('=1+1'), '"\'=1+1"');
  assert.equal(ctx.csvCell('normal'), '"normal"');
});
test('four-hour matching is descriptive and does not reuse a craving', () => {
  const bong = {id:'synthetic-2',type:'bong',ts:'2026-01-01T14:00:00Z'};
  assert.equal(ctx.matchCravings([event,bong,{...bong,id:'synthetic-3'}]).length,1);
  assert.equal(ctx.matchCravings([event,{...bong,ts:'2026-01-01T17:00:00Z'}]).length,0);
});
