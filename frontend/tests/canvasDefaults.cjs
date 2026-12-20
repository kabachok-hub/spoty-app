const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('src/store/trackCanvas.ts','utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const saved = new Map();
const localStorage = { getItem: key => saved.get(key) ?? null, setItem: (key,value) => saved.set(key,value) };
function boot(storage) {
  const context = {exports:{}, require:()=>require('zustand'), localStorage:storage};
  vm.runInNewContext(js,context);
  return context.exports.useCanvasStore.getState();
}
assert.equal(boot(localStorage).enabled,true);
assert.equal(saved.get('spoty_canvas_enabled_v1'),'true');
boot(localStorage).setEnabled(false);
assert.equal(boot(localStorage).enabled,false);
boot(localStorage).setEnabled(true);
assert.equal(boot(localStorage).enabled,true);
assert.equal(boot(undefined).enabled,true);
