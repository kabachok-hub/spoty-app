// Public MP3 links are supplied by Spoty's catalogue matcher. Never forward cookies,
// authorization, renderer headers, or follow redirects to a different host.
const rates = [44100,48000,32000];
const bitrates = [0,32,40,48,56,64,80,96,112,128,160,192,224,256,320];
const cap = 1024*1024;
function allowed(raw) {
  if (typeof raw !== 'string' || raw.length>2048 ||
      !/^https:\/\/(?:ru-cdn[0-9]{1,2}\.drivemusic\.me\/dl\/online\/|cdn[0-9]{1,3}\.deliciousoranges\.com\/s[0-9]+\/get\/music\/)[^?#\\\s]+\.mp3$/.test(raw)) return false;
  try {
    const url = new URL(raw);
    return /^\/(?:dl\/online|s\d+\/get\/music)\//.test(url.pathname);
  } catch { return false; }
}

function audioOffset(b) {
  if (b.toString('ascii',0,3)!=='ID3') return 0;
  let size=0;
  for (const byte of b.subarray(6,10)) {
    if (byte>127) throw Error('Invalid ID3 tag');
    size=size*128+byte;
  }
  if (size>cap) throw Error('Large ID3 tag');
  return size+10+(b[3]===4 && (b[5]&16)?10:0);
}

// MPEG-1 Layer III. Reject snippets, unexpected versions and uncertain lengths.
function validate(b,size,seconds) {
  const offset=audioOffset(b);
  let pos=offset, rate, bitrate, frames=0;
  for (let i=0;i<8;i++) {
    if (b[pos]!==255 || (b[pos+1]&254)!==250) return false;
    const sr=rates[(b[pos+2]>>2)&3], br=bitrates[b[pos+2]>>4];
    if (!sr || !br || (i && (rate!==sr || (!frames && bitrate!==br)))) return false;
    if (!i) {
      rate=sr; bitrate=br;
      const at=pos+4+((b[pos+3]>>6)===3?17:32)+((b[pos+1]&1)?0:2);
      const tag=b.toString('ascii',at,at+4);
      if (tag==='Xing' || tag==='Info') {
        if (!(b.readUInt32BE(at+4)&1)) return false;
        frames=b.readUInt32BE(at+8);
        if (!frames) return false;
      } else if (b.toString('ascii',pos+36,pos+40)==='VBRI') return false;
    }
    pos+=Math.floor(144000*br/sr)+((b[pos+2]>>1)&1);
  }
  const actual=frames ? frames*1152/rate : (size-offset)*8/(1000*bitrate);
  return Math.abs(actual-seconds)<=4;
}

async function openAudio(fetcher,url,seconds,signal,connected) {
  if (!allowed(url)) throw Error('Invalid origin');
  const res=await fetcher(url,{credentials:'omit',redirect:'error',signal});
  const size=Number(res.headers.get('content-length'));
  if (res.status!==200 || !res.body || !Number.isSafeInteger(size) || size<350000 || size>32*1024*1024 ||
      !/^(?:audio\/(?:mpeg|mp3)|application\/octet-stream)(;|$)/i.test(res.headers.get('content-type')||'')) {
    await res.body?.cancel().catch(()=>{});
    throw Error('Invalid response');
  }
  const reader=res.body.getReader();
  const chunks=[];
  let length=0, need=10;
  try {
    while (length<need) {
      const item=await reader.read();
      if (item.done) throw Error('Truncated audio');
      chunks.push(item.value);
      length+=item.value.length;
      if (need===10 && length>=10) need=audioOffset(Buffer.concat(chunks,10))+16384;
    }
    if (!validate(Buffer.concat(chunks,need),size,seconds)) throw Error('Incorrect recording');
    connected();
    let received=length;
    const body=new ReadableStream({
      start(c){ for (const chunk of chunks) c.enqueue(chunk); chunks.length=0; },
      async pull(c){
        const {value,done}=await reader.read();
        if (done) {
          if (received!==size) throw Error('Truncated audio');
          c.close();
        } else {
          received+=value.length;
          if (received>size) { await reader.cancel(); throw Error('Incorrect length'); }
          c.enqueue(value);
        }
      },
      cancel(reason){return reader.cancel(reason);}
    });
    return new Response(body,{status:206,headers:{'content-type':'audio/mpeg','content-length':String(size),
      'accept-ranges':'bytes','content-range':'bytes 0-'+(size-1)+'/'+size,'cache-control':'no-store'}});
  } catch(err) { void reader.cancel().catch(()=>{}); throw err; }
}

async function resolveAudio(fetcher,server,params,request,remember) {
  const seconds=Number(params.get('duration'));
  if (!Number.isInteger(seconds) || seconds<45 || seconds>720 || !params.get('q')?.includes(' - ')) return;
  const controller=new AbortController();
  const signal=AbortSignal.any([controller.signal,request.signal]);
  const timer=setTimeout(()=>controller.abort(),params.has('early')?1500:3500);
  let success=false;
  try {
    const query=new URLSearchParams({track_id:params.get('track_id'),q:params.get('q'),duration:String(seconds)});
    const hints=await fetcher(server+'/api/v1/stream/direct?'+query,{credentials:'omit',redirect:'error',signal});
    if (hints.status!==200 || !/application\/json/i.test(hints.headers.get('content-type')||'')) return;
    const {sources}=await hints.json();
    if (!Array.isArray(sources)) return;
    const candidates=sources.slice(0,2);
    if (candidates[1]?.url?.includes?.('.deliciousoranges.com/')) candidates.reverse();
    for (const row of candidates) {
      if (signal.aborted) break;
      const trial=new AbortController();
      const cut=sources.length>1 ? setTimeout(()=>trial.abort(),params.has('early')?700:1600) : null;
      try {
        const response=await openAudio(fetcher,row?.url,seconds,AbortSignal.any([signal,trial.signal]),()=>clearTimeout(timer));
        remember?.({url:row.url,size:Number(response.headers.get('content-length')),at:Date.now()});
        success=true;
        return response;
      } catch { trial.abort(); }
      finally { clearTimeout(cut); }
    }
  } finally { clearTimeout(timer); if (!success) controller.abort(); }
}
async function seekAudio(fetcher, entry, range, req) {
  const match=/^bytes=(\d+)-(\d*)$/.exec(range);
  if (!match || !allowed(entry.url)) return;
  const start=Number(match[1]), end=Math.min(entry.size-1,Number(match[2]||entry.size-1));
  if (start>end) return;
  const deadline=new AbortController();
  const timer=setTimeout(()=>deadline.abort(),1600);
  try {
    const response=await fetcher(entry.url,{credentials:'omit',redirect:'error',headers:{Range:range},
      signal:AbortSignal.any([deadline.signal,req.signal])});
    if (response.status===206 && response.headers.get('content-range')==='bytes '+start+'-'+end+'/'+entry.size &&
        Number(response.headers.get('content-length'))===end-start+1 && response.body) {
      return new Response(response.body,{status:206,headers:{'content-type':'audio/mpeg','accept-ranges':'bytes',
        'content-range':response.headers.get('content-range'),'content-length':String(end-start+1),'cache-control':'no-store'}});
    }
    void response.body?.cancel().catch(()=>{});
  } finally {clearTimeout(timer);}
}
module.exports={resolveAudio,seekAudio,allowed,validate};
