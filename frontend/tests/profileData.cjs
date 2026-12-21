const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict'), ts = require('typescript');
const js = ts.transpileModule(fs.readFileSync('src/components/profile/data.ts','utf8'),
  {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText;
const saved = new Map();
const localStorage = {getItem: key => saved.get(key)};
const context = {exports:{},localStorage};
vm.runInNewContext(js,context);
const {profileKey, readProfile, taste, makeCard, initial} = context.exports;
saved.set(profileKey(1),JSON.stringify({nickname:'test',avatar:'https://external',shareNow:'false'}));
assert.equal(readProfile(1).nickname,'test');
assert.equal(readProfile(1).avatar,'');
assert.equal(readProfile(1).shareNow,false);
assert.equal(readProfile(2).nickname,'');
const playing={title:'private',artist_name:'hidden'};
const card=makeCard({...initial, nickname:'music',bio:'secret',playlist:'not shared'},['indie'],playing);
assert.equal(card,'♫ Spoty\nmusic');
assert.match(makeCard({...initial,shareNow:true},[],playing),/private/);
assert.equal(JSON.stringify(taste([{genres:['Indie'],classified_genres:['indie']},{genres:['Indie']}])),JSON.stringify([['indie',2]]));
console.log('profile data tests passed');
