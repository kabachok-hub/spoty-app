const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), ts = require('typescript');
const calls = [];
const apiClient = { get(path, {signal}) {
  return new Promise((resolve,reject) => calls.push({path, signal, reject, resolve, finish: () => resolve({
    status:200, data:new Blob(['clip'],{type:'video/mp4'})
  })}));
}};
const context = {exports:{}, require:()=>({apiClient}), AbortController, setTimeout};
vm.runInNewContext(ts.transpileModule(fs.readFileSync('src/services/remoteCanvas.ts','utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,context);
const {remoteCanvas,clearRemoteCanvas} = context.exports;
(async()=>{
  const warm = new AbortController(), player = new AbortController();
  const next = remoteCanvas(1,'12',warm.signal);
  warm.abort();
  const current = remoteCanvas(1,'12',player.signal);
  assert.equal(calls.length,1);
  calls[0].finish();
  assert.equal(await next,undefined);
  const clip = await current;
  assert.equal(clip.size,4);
  assert.equal(await remoteCanvas(1,'12',player.signal),clip);
  assert.equal(calls.length,1);
  const old = remoteCanvas(1,'13',player.signal);
  clearRemoteCanvas(2);
  assert.ok(calls[1].signal.aborted);
  calls[1].finish();
  assert.equal(await old,undefined);
  const fresh = remoteCanvas(2,'12',player.signal);
  assert.equal(calls.length,3);
  calls[2].finish();
  assert.notEqual(await fresh,clip);
  const retry = context.exports.canvasRetryDelay;
  const failed = remoteCanvas(2,'14',player.signal);
  calls.at(-1).reject(new Error('offline'));
  await failed;
  assert.ok(retry('14') > 0 && retry('14') <= 2500);
  const missing = remoteCanvas(2,'15',player.signal);
  calls.at(-1).resolve({status:204});
  await missing;
  assert.ok(retry('15') > 60000);
  console.log('Canvas handoff, cache and account isolation passed');
})().catch(err=>{console.error(err);process.exitCode=1});
