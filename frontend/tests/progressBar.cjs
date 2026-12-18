const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const source = fs.readFileSync(path.join(__dirname, '../src/components/player/ProgressBar.tsx'), 'utf8');
const code = ts.transpileModule(source, {
  compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;
const listeners = new Map();
const seeks = [];
const player = { currentTime: 80, duration: 180, isPlaying: true, seek: time => seeks.push(time) };
const hooks = [];
let cursor = 0;
let dispose;
const React = {
  createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
  useId: () => 'progress',
  useState(initial) {
    const index = cursor++;
    if (!(index in hooks)) hooks[index] = initial;
    return [hooks[index], value => { hooks[index] = value; }];
  },
  useRef(initial) {
    const index = cursor++;
    return hooks[index] ??= { current: initial };
  },
  useMemo: fn => fn(),
  useEffect: effect => { dispose ??= effect(); },
};
const modules = {
  react: React,
  '../../hooks/useAudioPlayer': { peekActiveAudio: () => null },
  '../../store/playerStore': { usePlayerStore: selector => selector(player) },
  '../../store/customizationStore': {
    useCustomizationStore: selector => selector({ sliderStyle: 'classic', seekbarThumb: 'classic' }),
  },
};
const moduleStub = { exports: {} };
vm.runInNewContext(code, {
  exports: moduleStub.exports,
  require: name => modules[name],
  window: {
    addEventListener: (name, fn) => listeners.set(name, fn),
    removeEventListener: (name, fn) => { if (listeners.get(name) === fn) listeners.delete(name); },
  },
});
const render = () => {
  cursor = 0;
  const tree = moduleStub.exports.ProgressBar({});
  const bar = tree.children[0];
  bar.props.ref.current = { getBoundingClientRect: () => ({ left: 20, width: 200 }) };
  return bar;
};

const pointer = (clientX, pointerId = 1) => ({ clientX, pointerId, pointerType: 'touch' });
const deliver = (name, event) => {
  assert.ok(listeners.has(name), name + ' listener is registered');
  listeners.get(name)(event);
};

render().props.onPointerDown(pointer(120));
deliver('pointermove', pointer(160));
deliver('pointercancel', pointer(0));
assert.deepEqual(seeks, [], 'cancelling while dragging leaves playback at its original time');
assert.equal(listeners.size, 0, 'cancelling removes all drag listeners');
assert.equal(render().children[0], false, 'cancelling clears the drag preview');

render().props.onPointerDown(pointer(120));
deliver('pointercancel', pointer(0, 2));
deliver('pointerup', pointer(170));
assert.deepEqual(seeks, [135], 'another pointer does not cancel the original pointer; releasing it seeks once');
assert.equal(listeners.size, 0, 'releasing removes all drag listeners');

render().props.onPointerDown(pointer(40));
dispose();
assert.equal(listeners.size, 0, 'unmount removes an in-progress drag');
assert.deepEqual(seeks, [135], 'unmount does not seek');
