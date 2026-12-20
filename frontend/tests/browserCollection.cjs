const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const assert=require('node:assert/strict'),test=require('node:test');
const js=ts.transpileModule(fs.readFileSync('src/services/browserCollection.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
function flow(nativeCall) {
  const context={require:()=>({nativeCall}),exports:{},setTimeout:f=>f()};
  vm.runInNewContext(js,context);
  return context.exports.collectLibrary;
}
for(const service of ['spotify','yandex']) test('Browser library '+service,async()=>{
  let path,closed=false,reads=0;
  const collect=flow(async(_,data)=>{
    if(data.action==='close'){closed=true;return {}}
    if(service==='yandex' && data.action==='start') assert.equal(data.route,'/collection/playlists');
    if(service==='yandex') assert.notEqual(data.route,'/collection/tracks');
    if(data.route){path=data.route;reads=0;return {id:'one'}}
    const type=path.startsWith('/collection/') ? path.split('/')[2].slice(0,-1) : 'track';
    const href='/'+type+'/'+'a'.repeat(22);
    const item={href,name:'Example',artist:'Test'};
    const rows=[item,item];
    if(service==='yandex' && type==='playlist') rows.push({href:'/users/test/playlists/3',name:'Мне нравится'});
    if(++reads>1 && type==='track') rows.push({...item,href:href.replace(/a{22}/,'b'.repeat(22))});
    return {snapshot:{path,rows,end:true,height:1200}};
  });
  const {library}=await collect(service,new AbortController().signal,()=>{});
  assert.equal(library.tracks.length,2);
  assert.equal(library.artists.length,1);
  assert.equal(library.albums.length,1);
  assert.equal(library.playlists.length,1);
  assert.equal(library.playlists[0].tracks.length,2);
  assert.equal(library.tracks[0].id,service==='spotify'?'a'.repeat(22):'');
  assert.ok(closed);
});
test('Closing the browser cancels before any transfer',async()=>{
  const collect=flow(async(_,d)=>d.action==='start'?{id:'one'}:{closed:true});
  await assert.rejects(collect('spotify',new AbortController().signal,()=>{}),/отменён/);
});

for(const legacy of [false,true]) test('Yandex delayed tracks after '+(legacy?'empty likes':'no likes link'),async()=>{
  let path,reads=0;
  const collect=flow(async(_,data)=>{
    if(data.action==='close')return {};
    if(data.route){path=data.route;reads=0;return {id:'one'}}
    const rows=[];
    if(legacy && path==='/collection/playlists')rows.push({href:'/users/test/playlists/3',name:'Мне нравится'});
    if(path==='/collection/tracks' && ++reads>=14)rows.push({href:'/album/12/track/1',name:'Test',artist:'Singer'});
    return {snapshot:{path:path==='/collection/tracks'?'/playlists/lk.abc-123':path,signed:true,rows,end:true,height:500}};
  });
  const {library,skipped}=await collect('yandex',new AbortController().signal,()=>{});
  assert.equal(library.tracks[0].name,'Test');
  assert.ok(!skipped.includes('Любимые треки'));
});

test('Yandex removes accessibility labels before catalogue matching',async()=>{
 let path;
 const collect=flow(async(_,data)=>{
   if(data.action==='close')return {};
   if(data.route){path=data.route;return {id:'one'}}
   const rows=path==='/collection/artists'?['Артист тёмный принц Есть ваш лайк','Артист недели'].map((name,i)=>({name,href:'/artist/'+i})):[];
   return {snapshot:{path,signed:true,rows,end:true,height:500}};
 });
 const {library}=await collect('yandex',new AbortController().signal,()=>{});
 assert.equal(library.artists[0].name,'тёмный принц');
 assert.equal(library.artists[1].name,'Артист недели');
});

test('Yandex retries an empty signed section once within the same login',async()=>{
 let path,starts=0,reloads=0;
 const collect=flow(async(_,data)=>{
   if(data.action==='close')return {};
   if(data.action==='start')starts++;
   if(data.route){path=data.route;if(path==='/collection/tracks')reloads++;return {id:'one'}}
   const rows=path==='/collection/tracks' && reloads===2?[{name:'Title',artist:'Singer',href:'/track/1'}]:[];
   return {snapshot:{path,signed:true,rows,end:true,height:500}};
 });
 const {library}=await collect('yandex',new AbortController().signal,()=>{});
 assert.equal(starts,1);
 assert.equal(reloads,2);
 assert.equal(library.tracks.length,1);
});

test('one Yandex likes playlist from two card links opens once and is not copied as a playlist',async()=>{
 const liked='/playlists/lk.abc-123',routes=[];
 let path;
 const collect=flow(async(_,data)=>{
   if(data.action==='close')return {};
   if(data.route){path=data.route;routes.push(path);return {id:'one'}}
   const rows=path==='/collection/playlists'?Array(2).fill({href:liked,name:'Мне нравится'}):
     path===liked?[{href:'/album/1/track/2',artist:'Singer',name:'Title'}]:[];
   return {snapshot:{path,signed:true,rows,end:true,height:500}};
 });
 const {library}=await collect('yandex',new AbortController().signal,()=>{});
 assert.equal(routes.filter(route=>route===liked).length,1);
 assert.ok(!routes.includes('/collection/tracks'));
 assert.equal(library.tracks.length,1);
 assert.equal(library.playlists.length,0);
});

test('Yandex track credits without a like suffix reach the catalogue as plain names',async()=>{
 let path;
 const collect=flow(async(_,data)=>{
   if(data.action==='close')return {};
   if(data.route){path=data.route;return {id:'one'}}
   const rows=path==='/collection/tracks'?[{name:'Title',artist:'Артист Singer',href:'/track/1'}]:[];
   return {snapshot:{path,signed:true,rows,end:true,height:500}};
 });
 const {library}=await collect('yandex',new AbortController().signal,()=>{});
 assert.equal(library.tracks[0].artist,'Singer');
});

test('confirmed empty albums are separate from unreadable playlists',async()=>{
 let path;
 const collect=flow(async(_,data)=>{
   if(data.action==='close')return {};
   if(data.route){path=data.route;return {id:'one'}}
   const rows=path==='/collection/tracks'?[{name:'Title',artist:'Singer',href:'/track/1'}]:[];
   return {snapshot:{path,signed:true,rows,end:true,height:500,layout:{yandex:{empty:path==='/collection/albums'}}}};
 });
 const {emptySections,skipped}=await collect('yandex',new AbortController().signal,()=>{});
 assert.equal(emptySections.join(), 'Альбомы');
 assert.ok(!skipped.includes('Альбомы') && skipped.includes('Плейлисты'));
});
