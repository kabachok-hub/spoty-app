const assert=require('node:assert/strict'), ts=require('typescript'), fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/hooks/useAudioPlayer.ts','utf8').split('async function playWithDeadline')[1].split('export async function playNextTrackSync')[0];
async function run(jobs){
 let now=0,id=0,resolve,failed=false, state={isPlaying:true,playbackIntent:1,playbackNotice:null};
 const timers=new Map();
 const ctx={Date:{now:()=>now},setTimeout:(fn,t)=>{timers.set(++id,{fn,t:now+t});return id},clearTimeout:k=>timers.delete(k),
 usePlayerStore:{getState:()=>state,setState:v=>Object.assign(state,v)},api:{playbackLoad:async()=>jobs},AbortController,DOMException};
 vm.runInNewContext(ts.transpile('async function playWithDeadline'+src,{target:ts.ScriptTarget.ES2020}),ctx);
 const p=ctx.playWithDeadline({src:'spoty://app/local-audio?track_id=3',play:()=>new Promise(r=>resolve=r),addEventListener(){},removeEventListener(){}}).catch(e=>{assert.equal(e.name,'TimeoutError');failed=true});
 while(timers.size){
  const [k,v]=[...timers].sort((a,b)=>a[1].t-b[1].t)[0];
  if(v.t>120000)break;
  timers.delete(k);now=v.t;await v.fn();await new Promise(setImmediate);
 }
 assert.equal(failed,jobs===1);
 if(jobs>1)assert.match(state.playbackNotice,/10/);
 resolve();await p;assert.equal(state.playbackNotice,null);assert.equal(timers.size,0);
}
Promise.all([run(1),run(10)]).then(()=>console.log('deadline ok'));
