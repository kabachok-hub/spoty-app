const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const ts = require('typescript');
const jsx = require('react/jsx-runtime');

const page = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../src/pages/ArtistPage.tsx'), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
}).outputText;
const flush = () => new Promise(setImmediate);

function setup(language = 'ru') {
  const calls = [];
  const slots = [];
  let cursor = 0;
  let effects = [];
  const noop = () => {};
  const request = (name) => (id) => new Promise((resolve, reject) => {
    calls.push({ name, id, resolve, reject });
  });
  const api = { getArtist: request('profile'), getArtistTopTracks: request('tracks'), getArtistAlbums: request('albums') };
  const react = {
    useState(initial) {
      const index = cursor++;
      const slot = slots[index] ??= { value: initial };
      return [slot.value, (update) => { slot.value = typeof update === 'function' ? update(slot.value) : update; }];
    },
    useEffect(effect, deps) {
      const index = cursor++;
      const previous = slots[index];
      if (!previous || deps.some((dep, i) => !Object.is(dep, previous.deps[i]))) {
        effects.push(() => {
          previous?.cleanup?.();
          slots[index] = { deps, cleanup: effect() };
        });
      }
    },
  };
  const settings = { language, soundcloudSearch: false, t: (key) => key };
  const navigation = { openAlbum: noop };
  const mocks = {
    '../hooks/useArtistVisibility': {useArtistVisibility:()=>({artist:()=>true,recording:()=>true})},
    'react': react,
    'react/jsx-runtime': jsx,
    'lucide-react': Object.fromEntries(['Play', 'Pause', 'Shuffle', 'Check', 'Plus', 'BadgeCheck'].map((name) => [name, name])),
    '../api/client': { api, apiClient: { get: async () => ({ data: [] }) } },
    '../store/playerStore': { usePlayerStore: (select) => select({}) },
    '../store/userStore': { useUserStore: (select) => select({ isFollowing: () => false }) },
    '../store/settingsStore': { useSettingsStore: (select) => select(settings) },
    '../store/navigationStore': { useNavigationStore: (select) => select(navigation) },
    '../hooks/useTelegram': { useTelegram: () => ({ setupBackButton: noop }) },
    '../components/cards/TrackRow': { TrackRow: 'track-row' },
    '../components/ui/Skeleton': { Skeleton: 'skeleton' },
    '../components/ui/ScrollableRow': { ScrollableRow: 'scrollable-row' },
  };
  const context = { exports: {}, require(name) { assert.ok(mocks[name], name); return mocks[name]; } };
  vm.runInNewContext(page, context);
  return {
    calls,
    req(name, id = 'a') { return calls.findLast((call) => call.name === name && call.id === id); },
    render(artistId = 'a') {
      cursor = 0;
      effects = [];
      const tree = context.exports.ArtistPage({ artistId, onBack: noop });
      effects.forEach((effect) => effect());
      return tree;
    },
  };
}

function walk(tree) {
  if (Array.isArray(tree)) return tree.flatMap(walk);
  if (!tree || typeof tree !== 'object') return [tree];
  if (typeof tree.type === 'function') return walk(tree.type(tree.props));
  return [tree, ...walk(tree.props?.children)];
}
const shown = (tree, text) => walk(tree).includes(text);
const buttons = (tree, label) => walk(tree).filter((node) => node?.type === 'button' && node.props.children === label);
const artist = (id) => ({ id, name: 'Artist ' + id });
const release = { id: 'release-1', title: 'Release one' };

test('tracks failure leaves profile and releases; retry only requests tracks', async () => {
  const app = setup();
  app.render();
  app.req('profile').resolve(artist('a'));
  app.req('albums').resolve([release]);
  await flush();
  assert.ok(shown(app.render(), 'Artist a'), 'profile need not wait for tracks');
  app.req('tracks').reject(new Error('offline'));
  await flush();
  let view = app.render();
  assert.ok(shown(view, 'Artist a'));
  assert.ok(shown(view, 'Release one'));
  assert.ok(shown(view, 'Не удалось загрузить популярные треки.'));
  buttons(view, 'Повторить')[0].props.onClick();
  app.render();
  assert.deepEqual(app.calls.map((call) => call.name), ['profile', 'tracks', 'albums', 'tracks']);
  app.req('tracks').resolve([{ id: 'track-1' }]);
  await flush();
  view = app.render();
  assert.ok(walk(view).some((node) => node?.type === 'track-row'));
  assert.equal(buttons(view, 'Повторить').length, 0);
});

test('release failure leaves profile and playable tracks; retry only requests releases', async () => {
  const app = setup();
  app.render();
  app.req('profile').resolve(artist('a'));
  app.req('tracks').resolve([{ id: 'track-1' }]);
  app.req('albums').reject(new Error('timeout'));
  await flush();
  const view = app.render();
  assert.ok(shown(view, 'Artist a'));
  assert.ok(walk(view).some((node) => node?.type === 'track-row'));
  assert.ok(shown(view, 'Не удалось загрузить релизы.'));
  buttons(view, 'Повторить')[0].props.onClick();
  app.render();
  assert.deepEqual(app.calls.map((call) => call.name), ['profile', 'tracks', 'albums', 'albums']);
});

test('temporary profile failure is retryable; confirmed missing artist is distinct', async () => {
  const app = setup('en');
  app.render();
  app.req('profile').reject({ response: { status: 404, data: { detail: 'Not Found' } } });
  app.req('tracks').resolve([]);
  app.req('albums').resolve([release]);
  await flush();
  let view = app.render();
  assert.ok(shown(view, 'Could not load the artist page.'));
  assert.ok(!shown(view, 'Artist not found.'));
  buttons(view, 'Try again')[0].props.onClick();
  app.render();
  assert.deepEqual(app.calls.map((call) => call.name), ['profile', 'tracks', 'albums', 'profile']);
  app.req('profile').resolve(artist('a'));
  await flush();
  view = app.render();
  assert.ok(shown(view, 'Artist a'));
  assert.ok(shown(view, 'Release one'));

  const missing = setup();
  missing.render();
  missing.req('profile').reject({ response: { status: 404, data: { detail: 'Artist not found' } } });
  await flush();
  view = missing.render();
  assert.ok(shown(view, 'Исполнитель не найден.'));
  buttons(view, 'Повторить')[0].props.onClick();
  missing.render();
  assert.deepEqual(missing.calls.map((call) => call.name), ['profile', 'tracks', 'albums', 'profile']);
});

test('late results from the previous artist cannot replace the current one', async () => {
  const app = setup();
  app.render('a');
  app.req('profile', 'a').resolve(artist('a'));
  await flush();
  assert.ok(shown(app.render('a'), 'Artist a'));
  assert.ok(!shown(app.render('b'), 'Artist a'));
  app.req('profile', 'b').resolve(artist('b'));
  app.req('tracks', 'b').resolve([]);
  app.req('albums', 'b').resolve([{ id: 'b-album', title: 'Current release' }]);
  app.req('tracks', 'a').reject(new Error('previous request failed'));
  app.req('albums', 'a').resolve([{ id: 'old-album', title: 'Old release' }]);
  await flush();
  const view = app.render('b');
  assert.ok(shown(view, 'Artist b'));
  assert.ok(shown(view, 'Current release'));
  assert.ok(!shown(view, 'Old release'));
  assert.ok(!shown(view, 'Не удалось загрузить популярные треки.'));
});
