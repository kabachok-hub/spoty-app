const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { Play, Pause } = require('lucide-react');

const fixture = { id: 'daily-mix-1', query: 'example', title: 'Микс 1', subtitle: 'Только для тебя' };
const player = { isPlaying: false, togglePlay() {} };
const modules = {
  react: React, 'lucide-react': { Play, Pause },
  '../../hooks/useTelegram': { useTelegram: () => ({ haptic: { impact() {} } }) },
  '../../store/settingsStore': { useSettingsStore: selector => selector({ language: 'ru' }) },
  '../../store/playerStore': { usePlayerStore: selector => selector(player) },
  '../../platform/useBrowseWarmup': { warmMixStart() {} },
};
const source = fs.readFileSync(path.join(__dirname, '../src/components/cards/MixCard.tsx'), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: {
  jsx: ts.JsxEmit.React, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
} }).outputText;
const exportsObject = {};
vm.runInNewContext(code, { exports: exportsObject, require: id => modules[id], clearTimeout, setTimeout });
const render = (compact, mix = fixture) => renderToStaticMarkup(React.createElement(exportsObject.MixCard, {
  mix, compact, onClick() {}, onPlay() {},
}));

test('all mix cards omit decorative equalizer bars but retain the artwork or title and play control', () => {
  for (const compact of [false, true]) {
    const markup = render(compact, { ...fixture, cover_url: '/fixture-cover.svg' });
    assert.match(markup, /fixture-cover\.svg/);
    assert.match(markup, /Микс 1/);
    assert.match(markup, /Только для тебя/);
    assert.doesNotMatch(markup, /mix-mark/);
    assert.match(markup, /aria-label="Включить · Микс 1"/);
  }
  assert.match(render(false), /aria-label="Открыть · Микс 1"/);
  assert.doesNotMatch(render(false), /mix-mark/);
  assert.match(render(false), /Микс 1/);
});

test('the active match can still show Pause on full and compact cards', () => {
  Object.assign(player, { isPlaying: true, currentTrack: { playback_context: { id: fixture.id, query: fixture.query } } });
  assert.match(render(false), /aria-label="Пауза · Микс 1"/);
  assert.match(render(true), /aria-pressed="true"[^>]*aria-label="Пауза · Микс 1"/);
});

test('the radio heading stays accessible without decorative waveform art', () => {
  const radioSource = fs.readFileSync(path.join(__dirname, '../src/components/layout/MoodRadio.tsx'), 'utf8');
  const radioCode = ts.transpileModule(radioSource, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
  } }).outputText;
  const radioModules = {
    ...modules,
    '../../hooks/useArtistVisibility': {useArtistVisibility:()=>({artist:()=>true,recording:()=>true})},
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': require('lucide-react'),
    '../../store/userStore': { useUserStore: fn => fn({}) },
    '../../services/moodRadio': { MOOD_STATIONS: [{id: 'night', title: 'Ночная', idea: 'Спокойный темп'}] },
  };
  const exp = {};
  vm.runInNewContext(radioCode, { exports: exp, require: id => radioModules[id] });
  const markup = renderToStaticMarkup(React.createElement(exp.MoodRadio));
  assert.match(markup, /<h2[^>]*>Радио по настроению<\/h2>/);
  assert.match(markup, /<button[^>]*aria-pressed="false"/);
  assert.match(markup, /Ночная/);
});
