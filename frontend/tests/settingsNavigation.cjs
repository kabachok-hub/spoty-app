const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const source = fs.readFileSync(path.join(__dirname, '../src/components/settings/SettingsModal.tsx'), 'utf8');
// The CommonJS fixture needs Vite's normal (non-Lab) build-time value.
const code = ts.transpileModule(source.replaceAll('import.meta.env.VITE_SPOTY_LAB','undefined'), { compilerOptions: {
  jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
} }).outputText;
function render(tab) {
  const component = name => () => React.createElement('section', { 'data-fixture': name });
  const fixtures = {
    react: { ...React, useState: initial => React.useState(initial === 'general' ? tab : initial) },
    'react/jsx-runtime': require('react/jsx-runtime'),
    'lucide-react': require('lucide-react'),
    './SoundOptions': { SoundOptions: component('sound-options') },
    '../player/LyricsSettings': { LyricsSettings: component('karaoke') },
    './SectionReset': { SectionReset: component('reset') },
    './GeneralSettings': { GeneralSettings: component('account-language-updates') },
    './AppearancePresets': { AppearancePresets: component('appearance') },
    './PerformanceSettings': { PerformanceSettings: component('performance') },
    './BackgroundWorkshop': { BackgroundWorkshop: () => React.createElement('section', null, 'Мастерская') },
    './EqualizerModal': { EqualizerModal: ({ isOpen }) => isOpen ? React.createElement('div', { role:'dialog' }) : null },
    './CanvasSettings': { CanvasSettings: component('canvas') },
    '../../api/client': {},
    '../../store/settingsStore': { useSettingsStore: selector => selector({ isSettingsOpen:true, language:'ru', equalizerPreset:'flat' }), EQUALIZER_PRESETS:{flat:{label:'Ровный'}} },
    '../../store/customizationStore': { useCustomizationStore: selector => selector({ savedBgUrls:[], customBgUrl:'', glassMode:'glass', bgDim:30, bgBlur:8, bgPosition:'center', coverFilter:'none', appearanceMode:'default', glassOpacity:0.7, glassBlur:16, bgType:'none', seekbarThumb:'classic' }), THEME_PRESETS:{}, VIDEO_PRESETS:[] },
    '../../store/userStore': { useUserStore: selector => selector({}) },
    '../../store/navigationStore': { useNavigationStore: selector => selector({}) },
    '../../hooks/useTelegram': { useTelegram: () => ({haptic:{impact(){},selection(){}},setupBackButton(){}}) },
    '../../hooks/playbackDiagnostics': { mobileMiniAppPlatform: () => true },
    '../player/BackgroundPlaybackHelp': {},
    '../onboarding/TasteSetup': {},
    '../layout/LiveBackground': {},
    '../../platform/spoty-settings-design.css': {},
  };
  const exp = {};
  vm.runInNewContext(code, { exports: exp, require: id => fixtures[id], localStorage:{ getItem:() => null }, window:{} });
  return renderToStaticMarkup(React.createElement(exp.SettingsModal));
}

test('the settings dialog exposes all categories and a named active panel', () => {
  const html = render('general');
  assert.match(html, /role="dialog" aria-modal="true" aria-labelledby="spoty-settings-title"/);
  assert.match(html, /aria-label="Закрыть настройки"/);
  const nav = html.match(/<nav aria-label="Разделы настроек"[^>]*>(.*?)<\/nav>/s)[1];
  for (const label of ['Основные','Внешний вид','Фон','Плеер','Навигация','Звук','Профиль','Тексты песен','Медиатека','Быстродействие','Рекомендации','Устройства']) assert.ok(nav.includes(label));
  assert.equal((nav.match(/aria-controls="spoty-settings-section"/g) || []).length, 12);
  assert.equal((nav.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(html, /id="spoty-settings-section" role="region" aria-labelledby="spoty-settings-section-title"/);
  assert.match(html, /<h3 id="spoty-settings-section-title">Основные<\/h3>/);
  assert.match(html, /data-fixture="account-language-updates"/);
});

test('the sound section still exposes audio controls and names the nested EQ trigger', () => {
  const html = render('audio');
  assert.match(html, /<h3 id="spoty-settings-section-title">Звук<\/h3>/);
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /5-полосный эквалайзер/);
  assert.match(html, /data-fixture="sound-options"/);
  assert.doesNotMatch(html, /Язык|Моя статистика прослушиваний|Открыть в браузере/);
  assert.match(render('general'), /Открыть в браузере/);
});

test('customization ranges keep a native accessible label and an announced numeric value', () => {
  const html = render('background');
  assert.match(html, /<h3 id="spoty-settings-section-title">Фон и прозрачность<\/h3>/);
  const labelled = [...html.matchAll(/<label for="([^"]+)">([^<]+)<\/label>/g)];
  assert.ok(labelled.length >= 2);
  for (const [, id] of labelled) assert.ok(html.includes('id="' + id + '" type="range" aria-valuetext='));
});

test('lyrics and performance controls have dedicated sections', () => {
  assert.match(render('lyrics'), /data-fixture="karaoke"/);
  assert.match(render('performance'), /data-fixture="performance"/);
  assert.match(render('general'), /aria-label="Поиск настроек"/);
});
test('shared styles allow only known themes, built-in videos and bounded effects', () => {
  const appearance = fs.readFileSync(path.join(__dirname, '../src/components/settings/AppearancePresets.tsx'), 'utf8');
  const compiled = ts.transpileModule(appearance, { compilerOptions: {
    jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS,
  } }).outputText;
  const exp = {};
  vm.runInNewContext(compiled, { exports: exp, require: id => id.endsWith('customizationStore')
    ? { THEME_PRESETS:{mint:{}}, VIDEO_PRESETS:[{id:'safe'}] } : {} });
  const base = {spoty:1,theme:'mint',glassMode:'glass',glassBlur:8,glassOpacity:70,accentOverride:'',
    navStyle:'floating',playerStyle:'vinyl',videoPresetId:'safe'};
  const decode = extra => exp.decodeLook(JSON.stringify({...base, ...extra}));
  const decoded = decode({customBgUrl:'file:///test', token:'never-copy'});
  assert.equal(decoded.bgType,'video_preset');
  assert.equal(decoded.customBgUrl,undefined);
  assert.equal(decoded.token,undefined);
  for(const field of [{theme:'constructor'},{videoPresetId:'https://example.org/'},{accentOverride:'url(test)'},{glassBlur:-1},{glassOpacity:101},{navStyle:7},{spoty:2}]) {
    assert.throws(()=>decode(field));
  }
});
