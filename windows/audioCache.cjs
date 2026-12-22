const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { Readable } = require('node:stream');
const MiB = 1024 * 1024;
const MAX = 32 * MiB;
const TTL = 30 * 86400000;
const limits = [0, 500, 1024, 3072, 5120];
const types = { mp3:'audio/mpeg', m4a:'audio/mp4' };
const digest = value => createHash('sha256').update(value).digest('hex');

const { resolveAudio, seekAudio } = require('./directAudio.cjs');
// Pinned exceptions keep their full-file checksum check.
const catalog = new Map([
  ['sp_7kSpl8d5G1FaljqVVwh8ki', ['https://s.muzrecord.com/mp3/public_files/2026-05/cupsize-semnadcat-nozhevyh.mp3','d3cc7b0cf09505e016c0f969af92a8c58ba0a3d78eea713942bf339704134cfb']],
  ['sp_7GzdGIKWiDUrJQxn57EsK3', ['https://s.muzrecord.com/mp3/public_files/2026-05/cupsize-budka.mp3','92a997a1daf4603fc86d14d883df364bbc487de93252940cf6c9b49264d5b146']],
]);

async function local(file, req, type) {
  const fd = await fs.open(file,'r');
  try {
    const size = (await fd.stat()).size;
    const range = req.headers.get('range');
    let start = 0, end = size - 1;
    const headers = { 'Content-Type':type, 'Accept-Ranges':'bytes','Cache-Control':'no-store' };
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (match?.[1]) {
        start = Number(match[1]);
        if (match[2]) end = Math.min(end,Number(match[2]));
      } else if (match?.[2]) start = Math.max(0,size-Number(match[2]));
      else start = size;
      if (start > end) {
        await fd.close();
        return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
      }
      headers['Content-Range'] = 'bytes '+start+'-'+end+'/'+size;
    }
    headers['Content-Length'] = String(end-start+1);
    const stream = req.method === 'HEAD' ? null : fd.createReadStream({start,end});
    if (!stream) await fd.close();
    return new Response(stream ? Readable.toWeb(stream,{strategy:{highWaterMark:2}}) : null,
      { status:range ? 206 : 200, headers });
  } catch (e) { await fd.close().catch(()=>{}); throw e; }
}

function createCache(root, server, fetcher) {
  const activeLinks = new Map();
  const prefs = path.join(root,'options.json');
  const items = new Map(), writing = new Set(), versions = new Map();
  let limit = 1024, direct = true, epoch = 0, bytes = 0, serial = Promise.resolve();
  const exclusive = fn => {
    const job = serial.then(fn);
    serial = job.catch(()=>{});
    return job;
  };
  async function remove(key) {
    const row = items.get(key);
    if (!row) return;
    await fs.rm(row.file,{force:true});
    bytes -= row.size;
    items.delete(key);
  }
  async function prune() {
    const now = Date.now();
    for (const [key,row] of [...items].sort((a,b)=>a[1].at-b[1].at)) {
      if (bytes <= limit * MiB && row.at > now-TTL) break;
      await remove(key);
    }
  }
  const ready = exclusive(async()=>{
    await fs.mkdir(root,{recursive:true});
    try {
      const p = JSON.parse(await fs.readFile(prefs,'utf8'));
      if (limits.includes(p.limit)) limit=p.limit;
      direct = p.direct !== false;
    } catch {}
    for (const name of await fs.readdir(root)) {
      const file = path.join(root,name);
      if (/^[a-f0-9-]+\.part$/.test(name)) { await fs.rm(file,{force:true}); continue; }
      const m = /^([a-f0-9]{64})\.(mp3|m4a)$/.exec(name);
      if (!m) continue;
      const stat = await fs.lstat(file);
      if (!stat.isFile() || !stat.size || stat.size>MAX || items.has(m[1])) {
        await fs.rm(file,{force:true}); continue;
      }
      items.set(m[1],{file,type:types[m[2]],size:stat.size,at:stat.mtimeMs});
      bytes += stat.size;
    }
    await prune();
  }).catch(()=>{limit=0;});
  async function settings(data={}) {
    await ready;
    return exclusive(async()=>{
      if (data.clear || data.limit === 0 || data.direct === false) activeLinks.clear();
      if (data.clear || data.limit === 0) {
        epoch++;
        for (const key of [...items.keys()]) await remove(key);
      }
      if (limits.includes(data.limit) || typeof data.direct === 'boolean') {
        limit = limits.includes(data.limit) ? data.limit : limit;
        if (typeof data.direct==='boolean') direct=data.direct;
        await fs.writeFile(prefs,JSON.stringify({limit,direct}));
        await prune();
      }
      return {limit,direct,bytes,count:items.size};
    });
  }
  async function save(key, ext, tmp, size, generation) {
    await exclusive(async()=>{
      if (!limit || generation!==epoch || items.has(key)) return;
      const file = path.join(root,key+'.'+ext);
      await fs.rename(tmp,file);
      items.set(key,{file,size,at:Date.now(),type:types[ext]});
      bytes += size;
      await prune();
    });
  }
  async function pinned(req, pair, key) {
    const generation = epoch, tmp = path.join(root,randomUUID()+'.part');
    const signal = AbortSignal.any([req.signal,AbortSignal.timeout(new URL(req.url).searchParams.has('early') ? 1800 : 5500)]);
    let fd;
    try {
      const res = await fetcher(pair[0],{signal,redirect:'error',credentials:'omit'});
      if (res.status!==200 || !res.body) throw Error('unavailable');
      fd = await fs.open(tmp,'wx');
      const hash = createHash('sha256');
      let size=0;
      for await (const chunk of res.body) {
        if ((size+=chunk.length)>MAX) throw Error('size');
        hash.update(chunk);
        await fd.writeFile(chunk);
      }
      await fd.close();
      if (hash.digest('hex')!==pair[1]) throw Error('mismatch');
      if (!limit && generation===epoch) return await local(tmp,req,types.mp3);
      await save(key,'mp3',tmp,size,generation);
      return await local(items.get(key).file,req,types.mp3);
    } finally {
      await fd?.close().catch(()=>{});
      await fs.rm(tmp,{force:true}).catch(()=>{});
    }
  }
  // Forward each chunk immediately. Stop caching if disk writes fall behind.
  function capture(res,key,ext,length) {
    const generation=epoch, tmp=path.join(root,randomUUID()+'.part');
    const reader=res.body.getReader();
    writing.add(key);
    let received=0, pending=0, failed=false, finished=false, fd;
    let io=fs.open(tmp,'wx').then(f=>{fd=f;}).catch(()=>{failed=true;});
    async function finish(ok) {
      if (finished) return;
      finished=true;
      try {
        await io;
        await fd?.close();
        if (ok && !failed && received===length) await save(key,ext,tmp,length,generation);
      } catch {} finally {
        writing.delete(key);
        await fs.rm(tmp,{force:true}).catch(()=>{});
      }
    }
    const body = new ReadableStream({
      async pull(controller) {
        try {
          const {done,value} = await reader.read();
          if (finished) return;
          if (done) { controller.close(); void finish(true); return; }
          received+=value.byteLength;
          if (pending+value.byteLength>2*MiB || received>length || generation!==epoch) failed=true;
          if (!failed) {
            const copy=Buffer.from(value);
            pending+=copy.length;
            io=io.then(async()=>{if (!failed) await fd.writeFile(copy);})
              .catch(()=>{failed=true;}).finally(()=>{pending-=copy.length;});
          }
          controller.enqueue(value);
        } catch(e) { controller.error(e); void finish(false); }
      },
      cancel(reason) { void finish(false); return reader.cancel(reason); }
    });
    return new Response(body,{status:res.status,headers:res.headers});
  }
  async function handle(req) {
    const url=new URL(req.url), p=url.searchParams;
    const id=p.get('track_id'), version=p.get('recording_version') || '0';
    if (!id || id.length>256 || !/^\d{1,16}$/.test(version)) return new Response(null,{status:400});
    const bypass=p.has('retry');
    const manual=p.has('manual');
    for (const name of [...p.keys()]) {
      if (!['track_id','recording_version','duration','q','early','standby'].includes(name)) p.delete(name);
    }
    const range=req.headers.get('range');
    const headers=range?{Range:range}:{};
    const network=()=>fetcher(server+'/api/v1/stream?'+p,{method:req.method,headers,signal:req.signal,credentials:'omit',redirect:'error'});
    await ready;
    const key=digest(id);
    if (bypass || (version!=='0' && versions.get(key)!==version)) {
      activeLinks.delete(key);
      versions.set(key,version);
      if (versions.size>512) versions.delete(versions.keys().next().value);
      epoch++;
      await exclusive(()=>remove(key)).catch(()=>{});
    }
    const row=items.get(key);
    if (!bypass && limit && row) {
      try {
        const response=await local(row.file,req,row.type);
        if (Date.now()-row.at>60000) {
          row.at=Date.now();
          const now=new Date(row.at);
          void fs.utimes(row.file,now,now).catch(()=>{});
        }
        return response;
      } catch { await exclusive(()=>remove(key)).catch(()=>{}); }
    }
    if (req.method!=='GET') return network();
    const previous=activeLinks.get(key);
    if (direct && previous && range && range!=='bytes=0-' && Date.now()-previous.at<600000) {
      try {
        const partial=await seekAudio(fetcher,previous,range,req);
        if (partial) return partial;
      } catch (e) { if (req.signal.aborted) throw e; }
      activeLinks.delete(key);
    }
    if (writing.has(key) || writing.size>=2 || (range && range!=='bytes=0-')) return network();
    activeLinks.delete(key);
    if (!bypass && direct && catalog.has(id) && !versions.has(key)) {
      writing.add(key);
      try { return await pinned(req,catalog.get(id),key); }
      catch(e) { if (req.signal.aborted) throw e; }
      finally { writing.delete(key); }
    }
    const generation=epoch;
    let res;
    if (!bypass && direct && !catalog.has(id) && !versions.has(key)) {
      try {
        res=await resolveAudio(fetcher,server,p,req,entry=>{
          if (!direct || generation!==epoch) return;
          activeLinks.set(key,entry);
          if (activeLinks.size>8) activeLinks.delete(activeLinks.keys().next().value);
        });
      }
      catch(e) { if (req.signal.aborted) throw e; }
      if (res && !range) {
        const headers=new Headers(res.headers);
        headers.delete('content-range');
        res=new Response(res.body,{headers});
      }
    }
    if (!res) res=await network();
    const length=Number(res.headers.get('content-length'));
    const type=res.headers.get('content-type')?.split(';')[0];
    const ext=type==='audio/mpeg'?'mp3':type==='audio/mp4'||type==='audio/x-m4a'?'m4a':null;
    const full=res.status===200 || (res.status===206 && res.headers.get('content-range')==='bytes 0-'+(length-1)+'/'+length);
    if (manual || generation!==epoch || !full || !ext || !res.body || !Number.isSafeInteger(length) || length<10000 || length>MAX ||
        res.headers.has('content-encoding') || writing.has(key) || writing.size>=2 || !limit) return res;
    return capture(res,key,ext,length);
  }
  return {handle,settings};
}
module.exports={createCache};
