const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const assert = require('node:assert/strict');
const test = require('node:test');
const js = ts.transpileModule(fs.readFileSync('src/components/settings/SpotifyImport.tsx','utf8'), {
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}
}).outputText;
for (const status of ['ready','error','switched']) test('Spotify OAuth automatic transfer: '+status,async()=>{
  const slots=[], effects=[], calls=[];
  let i, owner=45;
  const react={
    useState(value){const n=i++; if(!(n in slots)) slots[n]=value; return [slots[n], v=>slots[n]=v]},
    useRef(value){const n=i++; return slots[n]??={current:value}},
    useEffect(fn,deps){const n=i++;if(!slots[n]||deps.some((x,k)=>x!==slots[n][k])) effects.push(fn); slots[n]=deps}
  };
  const state=()=>({user:{telegram_id:owner},refreshPlaylists(){},refreshFavorites(){}});
  const useUserStore=Object.assign(fn=>fn(state()),{getState:state,setState(){}});
  const library={tracks:[{name:'song'}],artists:[],albums:[],playlists:[]};
  const mocks={
    react,'react/jsx-runtime':require('react/jsx-runtime'),'lucide-react':{FileUp:()=>null},
    './SoundCloudPlayer':{SoundCloudPlayer:()=>null},'../../store/userStore':{useUserStore},
    '../../api/client':{api:{getMyFollowing:async()=>[]},apiClient:{
      post:async()=>({data:{id:'session',authorize_url:'https://accounts.spotify.com/authorize'}}),
      get:async path=>{
        if(path.endsWith('/config'))return {data:{enabled:true}};
        if(status==='switched')owner=46;
        return {data:{status:status==='error'?'error':'ready',library}};
      }}},
    '../../platform/nativeBridge':{isNativeClient:()=>true,nativeCall:async()=>{}},
    '../../services/spotifyImport':{parseSpotifyLibrary:files=>files[0],importSpotifyLibrary:async(lib,id,getOwner,progress,options)=>{
      calls.push([lib===library,id,options.dryRun]);return {failures:[]};
    }}
  };
  const context={exports:{},require:n=>mocks[n]||{},AbortController,URL,setTimeout,clearTimeout};
  vm.runInNewContext(js,context);
  async function render(){
    i=0; const el=context.exports.SpotifyImport();
    effects.splice(0).forEach(fn=>fn());
    await new Promise(resolve=>setImmediate(resolve));return el;
  }
  function find(e){if(!e?.props)return; if(e.props.children==='Перенести из Spotify')return e;
    for(const c of [e.props.children].flat()){const hit=find(c);if(hit)return hit}}
  await render();
  find(await render()).props.onClick();
  await new Promise(resolve=>setImmediate(resolve));
  await render();await render();
  assert.deepEqual(calls,status==='ready'?[[true,45,false]]:[]);
});
