const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createCache}=require('../audioCache.cjs');
const {allowed}=require('../directAudio.cjs');
const link='https://ru-cdn1.drivemusic.me/dl/online/a.mp3';
const offset=131082;
const data=Buffer.alloc(offset+1600000);
data.write('ID3');data[3]=3;data[7]=8;
for(let i=0;i<8;i++) Buffer.from([255,251,144,0]).copy(data,offset+417*i);
const req=(extra='',range='bytes=0-')=>new Request('spoty://app/local-audio?track_id=900&q=Artist+-+Track&duration=100&early=true'+extra,{headers:{range}});
async function setup(t,cdn,url=link){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'spoty-direct-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true,maxRetries:3}));
  const calls=[];
  const cache=createCache(dir,'https://api.test',async(u,opts)=>{
    calls.push(u);
    if(u.includes('/stream/direct?'))return Response.json({sources:[{url}]});
    if(u.startsWith('https://api.test/stream') || u.includes('/api/v1/stream?'))return new Response('server');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.redirect,'error');
    return cdn(opts);
  });
  await cache.settings({limit:0});
  return {cache,calls};
}
const mp3=()=>new Response(data,{headers:{'content-type':'audio/mpeg','content-length':data.length}});
test('automatic direct track with embedded artwork and byte seek',async t=>{
  const {cache,calls}=await setup(t,opts=>opts.headers?new Response(data.subarray(40,50),{status:206,headers:{'content-range':'bytes 40-49/'+data.length,'content-length':'10'}}):mp3());
  assert.equal((await (await cache.handle(req())).arrayBuffer()).byteLength,data.length);
  assert.equal((await (await cache.handle(req('','bytes=40-49'))).arrayBuffer()).byteLength,10);
  assert.deepEqual(calls.slice(1),[link,link]);
});
test('untrusted domains, redirects and malformed sources',()=>{
  for(const u of [link.replace('.me/','.me.example/'),link+'?redirect=x',link.replace('https','http'),link.replace('a.mp3','../../a.mp3')])assert.equal(allowed(u),false);
});
for(const [name,cdn] of Object.entries({
  unavailable:()=>new Response(null,{status:403}),
  invalid:()=>new Response('html'),
  duration:()=>new Response(data,{headers:{'content-type':'audio/mpeg','content-length':2900000}}),
  timeout:opts=>new Promise((_,reject)=>opts.signal.addEventListener('abort',()=>reject(Error('timeout'))))
}))test(name+' uses server',async t=>{
  const {cache,calls}=await setup(t,cdn);
  assert.equal(await (await cache.handle(req())).text(),'server');
  assert.equal(calls.length,3);
});
test('disabled and retry go straight to server',async t=>{
  const {cache,calls}=await setup(t,mp3);
  await cache.settings({direct:false});
  await cache.handle(req());
  await cache.settings({direct:true});
  await cache.handle(req('&retry=1'));
  assert.equal(calls.length,2);
});
