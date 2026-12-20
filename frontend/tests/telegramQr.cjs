const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const {renderToStaticMarkup}=require('react-dom/server');
const code=ts.transpileModule(fs.readFileSync('src/components/auth/SyncModal.tsx','utf8'),{
 compilerOptions:{target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}
}).outputText;
const sample={code:'123456',deep_link:'https://t.me/ExampleBot?start=sync_123456',poll_token:'private-poll-value',expires_in:600};
async function setup(data=sample) {
 let i=0,poll,closed=false,user=null,token;
 const slots=[],effects=[];
 const react={
  useRef(value){const n=i++;return slots[n]??={current:value}},
  useState(value){const n=i++;if(!(n in slots))slots[n]=value;return [slots[n],v=>slots[n]=v]},
  useEffect(fn,deps){const n=i++;if(!slots[n]||deps.some((d,k)=>slots[n][k]!==d))effects.push(fn);slots[n]=deps}
 };
 const state=()=>({user,loginWithToken:async v=>{token=v;user={telegram_id:1}}});
 const mocks={react,'react-dom':{createPortal:el=>el},'../../platform/nativeBridge':{isNativeClient:()=>true},
  '../../store/userStore':{useUserStore:Object.assign(fn=>fn(state()),{getState:state})},
  '../../hooks/useTelegram':{useTelegram:()=>({haptic:{notification(){}}})},
  '../../api/client':{api:{requestSyncCode:async()=>data,checkSyncCode:async(c,t)=>{
    assert.equal(c,data.code);assert.equal(t,data.poll_token);return {status:'confirmed',auth_token:'session'}
  }}}};
 const ctx={exports:{},require:n=>mocks[n]||require(n),window:{location:{origin:'https://example.org'}},document:{body:{}},
 localStorage:{getItem:()=>null},setInterval:(f,ms)=>{if(ms===2000)poll=f;return ms},clearInterval(){},setTimeout:f=>f(),clearTimeout(){}};
 vm.runInNewContext(code,ctx);
 async function render(){i=0;const el=ctx.exports.SyncModal({isOpen:true,onClose:()=>closed=true});effects.splice(0).forEach(f=>f());await new Promise(r=>setImmediate(r));return renderToStaticMarkup(el)}
 await render();const html=await render();
 return {html,confirm:async()=>{await poll();await render();assert.equal(token,'session');assert.ok(closed)}};
}
test('Telegram QR and button use the same one-time link, confirmation closes login',async()=>{
 const {html,confirm}=await setup();
 assert.ok(html.includes('QR-код для входа'));assert.ok(html.includes(sample.deep_link));assert.ok(!html.includes(sample.poll_token));
 await confirm();
});
test('Reject non-Telegram destinations and mismatched codes',async()=>{
 for(const deep_link of ['https://t.me.example.org/ExampleBot?start=sync_123456',sample.deep_link+'1',sample.deep_link.replace('123456','654321')]){
  const {html}=await setup({...sample,deep_link});assert.ok(!html.includes('QR-код для входа'));assert.ok(html.includes('Получить новый код'));
 }
});
