const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const assert=require('node:assert/strict'),test=require('node:test');
const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
const js=ts.transpileModule(fs.readFileSync('src/components/settings/TransferStage.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX}}).outputText;
const context={exports:{},require:n=>n.endsWith('.css')?{}:require(n)};
vm.runInNewContext(js,context);
const render=props=>renderToStaticMarkup(React.createElement(context.exports.TransferStage,{source:'spotify',progress:'',skipped:[],close(){},...props}));
const existing={tracks:2,artists:0,albums:0,playlists:0};
const result={...existing,tracks:6,artists:3,existing,failures:[]};
test('login and reading do not claim a percentage',()=>{
 assert.match(render({progress:'Войди в Яндекс ID',source:'yandex'}),/Войди в Яндекс ID/);
 assert.doesNotMatch(render({progress:'Читаю треки'}),/%/);
});
test('counted transfer shows actual completion',()=>assert.match(render({count:[3,4]}),/75%/));
test('success counts exclude existing items',()=>assert.match(render({result}),/Добавлено 7 · Уже в медиатеке 2/));
test('failures and skipped lists avoid success wording',()=>{
 assert.match(render({result:{...result,failures:[{}]}}),/Перенесено частично/);
 assert.match(render({result,skipped:['Альбомы']}),/Перенесено частично/);
 assert.match(render({error:'Ошибка'}),/Перенос прерван/);
});
