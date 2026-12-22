const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createCache}=require('../audioCache.cjs');
const bytes=Buffer.alloc(50000,43);
const request=(id='abc',range='bytes=0-',version=0)=>new Request('spoty://app/local-audio?track_id='+id+'&recording_version='+version,{headers:range?{range}:{}});
const body=()=>new Response(bytes,{status:206,headers:{'content-type':'audio/mpeg','content-length':bytes.length,'content-range':'bytes 0-49999/50000'}});
async function fixture(t,fetcher){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spoty-test-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true,maxRetries:3}));
  const open=()=>createCache(dir,'https://api.test',fetcher);
  return {cache:open(),dir,open};
}
async function settle(cache,count){
  for(let i=0;i<60;i++){
    if((await cache.settings()).count===count)return;
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  assert.fail('cache write');
}
test('full stream then offline after reboot, byte seeks and cleanup',async t=>{
  let calls=0;
  const {cache,open}=await fixture(t,()=>{calls++;return body()});
  assert.deepEqual(Buffer.from(await (await cache.handle(request())).arrayBuffer()),bytes);
  await settle(cache,1);
  const c=open();
  for(const [range,len] of [['bytes=9000-',41000],['bytes=-30',30],['bytes=1-33',33]]){
    const res=await c.handle(request('abc',range));
    assert.equal(res.status,206);
    assert.equal((await res.arrayBuffer()).byteLength,len);
  }
  assert.equal((await c.handle(request('abc','bytes=70000-'))).status,416);
  assert.equal(calls,1);
  await c.settings({limit:500,direct:false});
  assert.equal((await open().settings()).limit,500);
  assert.equal((await c.settings({clear:true})).bytes,0);
});
test('bad direct digest falls back and refreshed recordings skip stale disk bytes',async t=>{
  const calls=[];
  const {cache}=await fixture(t,url=>{calls.push(new URL(url).hostname);return url.includes('muzrecord')?new Response(bytes):body()});
  const id='sp_7GzdGIKWiDUrJQxn57EsK3';
  for(const version of [0,5]){
    await (await cache.handle(request(id,'bytes=0-',version))).arrayBuffer();
    await settle(cache,1);
  }
  assert.deepEqual(calls,['s.muzrecord.com','api.test','api.test']);
});
test('partial, cancelled and truncated bodies do not become hits',async t=>{
  const {cache,dir}=await fixture(t,url=>url.includes('short') ?
    new Response(bytes.subarray(0,12000),{headers:{'content-type':'audio/mpeg','content-length':bytes.length}}) : body());
  await (await cache.handle(request('short'))).arrayBuffer();
  await (await cache.handle(request('range','bytes=10-'))).arrayBuffer();
  const res=await cache.handle(request());
  await res.body.cancel();
  await new Promise(resolve=>setTimeout(resolve,80));
  assert.equal((await cache.settings()).count,0);
  assert.equal((await fs.readdir(dir)).length,0);
});
test('evict oldest, drop stale files and preserve unrelated files',async t=>{
  const {cache,open,dir}=await fixture(t,()=>body());
  await cache.settings({limit:500});
  await fs.writeFile(path.join(dir,'other'), 'keep');
  for(let i=0;i<18;i++){
    const file=path.join(dir,String(i).padStart(64,'0')+'.mp3');
    await fs.writeFile(file,'');
    await fs.truncate(file,30*1024*1024);
    await fs.utimes(file,1,i===0?1:Date.now()/1000-100+i);
  }
  const c=open();
  assert.equal((await c.settings()).count,16);
  await assert.rejects(fs.stat(path.join(dir,'1'.padStart(64,'0')+'.mp3')));
  assert.equal((await c.settings({limit:0})).count,0);
  assert.equal(await fs.readFile(path.join(dir,'other'),'utf8'),'keep');
});
