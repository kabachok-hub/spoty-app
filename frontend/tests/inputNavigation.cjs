const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
function loadHook(file, deps, window) {
  const source = fs.readFileSync(path.join(__dirname, '../src/hooks', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, window, require(id) { assert.ok(id in deps, id); return deps[id]; } });
  return exports;
}
const react = { useCallback: fn => fn, useEffect: () => {} };
function gtk() {
  const handlers = new Set(), calls = [];
  let visible = false;
  const button = {
    show() { visible = true; }, hide() { visible = false; },
    onClick(fn) { handlers.add(fn); }, offClick(fn) { handlers.delete(fn); },
  };
  const tg = { BackButton: button, ready() {}, expand() {} };
  const { useTelegram } = loadHook('useTelegram.ts', { react }, { Telegram: { WebApp: tg } });
  return { button, calls, handlers, register: useTelegram().setupBackButton,
    visible: () => visible, press: () => [...handlers].forEach(fn => fn()) };
}
test('Telegram native Back closes exactly one top surface, even after a page registers again', async () => {
  const k = gtk();
  const page = k.register(true, () => k.calls.push('page'));
  const player = k.register(true, () => k.calls.push('player'), 'player');
  const queue = k.register(true, () => k.calls.push('queue'), 'queue');
  page();
  const page2 = k.register(true, () => k.calls.push('page'));
  assert.equal(k.handlers.size, 1);
  k.press(); assert.deepEqual(k.calls, ['queue']);
  queue(); k.press(); assert.deepEqual(k.calls, ['queue', 'player']);
  const settings = k.register(true, () => k.calls.push('settings'), 'settings');
  k.press(); assert.deepEqual(k.calls, ['queue', 'player', 'settings']);
  player(); k.press(); assert.equal(k.calls.at(-1), 'settings'); // Remove non-top owner.
  settings(); k.press(); assert.equal(k.calls.at(-1), 'page');
  page2(); page2(); await Promise.resolve();
  assert.equal(k.handlers.size, 0); assert.equal(k.visible(), false);
});
test('Telegram Back cleanup is safe when replaced during a StrictMode cycle; outside Telegram it is a no-op', async () => {
  const k = gtk(), old = k.register(true, () => k.calls.push('old'));
  old(); const active = k.register(true, () => k.calls.push('new')); old(); await Promise.resolve();
  k.press(); assert.deepEqual(k.calls, ['new']); assert.equal(k.visible(), true);
  active(); await Promise.resolve();
  assert.equal(k.visible(), false);
  const x = loadHook('useTelegram.ts', { react }, {});
  assert.doesNotThrow(() => x.useTelegram().setupBackButton(true, () => {}, 'queue'));
});
test('global media shortcuts respect browser modifiers, handled events and interactive controls', () => {
  let keydown;
  const calls = [];
  const player = { currentTrack: { id: 'one' }, duration: 100, currentTime: 28, volume: .5,
    togglePlay: () => calls.push('play'), nextTrack: () => calls.push('next'),
    seek: t => calls.push(t), toggleNowPlaying: () => calls.push('panel'), setFullscreen: () => calls.push('full') };
  const { useKeyboardShortcuts } = loadHook('useKeyboardShortcuts.ts', {
    react: { useEffect: fn => fn() }, '../store/playerStore': { usePlayerStore: selector => selector(player) },
  }, { addEventListener(type, cb) { if (type === 'keydown') keydown = cb; }, removeEventListener() {} });
  useKeyboardShortcuts();
  const body = { tagName:'BODY', closest: () => null };
  function press(code, overrides = {}) {
    const event = { code, target: body, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; }, ...overrides };
    keydown(event); return event.defaultPrevented;
  }
  for (const [code, args] of [
    ['Space', {target:{tagName:'BUTTON',closest:() => ({tagName:'BUTTON'})}}],
    ['Space', {target:{tagName:'svg',closest:() => ({tagName:'BUTTON'})}}],
    ['KeyF', {ctrlKey:true}], ['KeyL', {metaKey:true}], ['ArrowLeft', {altKey:true}],
    ['Space', {isComposing:true}], ['ArrowRight', {target:{tagName:'INPUT',closest:() => ({tagName:'INPUT'})}}],
  ]) assert.equal(press(code, args), false);
  press('Space', {defaultPrevented: true});
  assert.deepEqual(calls, []);
  assert.equal(press('Space'), true);
  press('ArrowRight'); press('ArrowRight', {shiftKey:true}); press('KeyL');
  assert.deepEqual(calls, ['play', 33, 'next', 'panel']);
});
