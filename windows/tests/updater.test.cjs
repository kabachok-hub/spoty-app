const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { createUpdater } = require('../updater.cjs');

const oldVersion = '0.2.6', version = '0.2.7';
const basename = `Spoty-${version}.exe`;
const payload = Buffer.from('synthetic installer; never execute');
const digest = 'sha256:' + crypto.createHash('sha256').update(payload).digest('hex');
const url = `https://github.com/kabachok-hub/spoty-app/releases/download/v${version}/Spoty-Setup.exe`;
const deferred = () => {
  let resolve;
  const promise = new Promise((done) => { resolve = done; });
  return { promise, resolve };
};
async function settled(updater) {
  for (let i = 0; i < 200 && updater.status().phase === 'downloading'; i++) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  assert.notEqual(updater.status().phase, 'downloading', 'fixture transfer should finish');
  return updater.status();
}

function fixture(t, { assetOverrides = {}, launch, body = () => [payload] } = {}) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'spoty-updater-test-'));
  t.after(() => {
    for (const entry of fs.readdirSync(directory)) fs.unlinkSync(path.join(directory, entry));
    fs.rmdirSync(directory);
  });
  const calls = [], launched = [];
  let quits = 0, downloads = 0;
  const asset = {
    name: 'Spoty-Setup.exe', state: 'uploaded', size: payload.length, digest,
    browser_download_url: url, ...assetOverrides,
  };
  const updater = createUpdater({
    directory, version: oldVersion,
    fetch: async (target, options) => {
      calls.push({ target, options });
      return target.includes('api.github.com')
        ? { ok: true, text: async () => JSON.stringify({ tag_name: 'v' + version, assets: [asset] }) }
        : { ok: true, body: body(++downloads) };
    },
    launch: async (file) => { launched.push(file); return launch ? launch(file) : ''; },
    quit: () => { quits++; },
  });
  return { updater, directory, calls, launched, file: path.join(directory, basename), get quits() { return quits; } };
}

test('verified download does not launch before explicit install; concurrent install/start cannot duplicate it', async (t) => {
  const unblock = deferred();
  const f = fixture(t, { launch: () => unblock.promise });
  f.updater.start(version);
  assert.equal((await settled(f.updater)).phase, 'downloaded');
  assert.equal(f.launched.length, 0);
  assert.ok(f.calls.every(({ options }) => options.credentials === 'omit'));
  const installing = f.updater.install();
  assert.equal(f.updater.status().phase, 'installing');
  assert.equal(f.updater.start('0.2.8').phase, 'installing');
  await assert.rejects(f.updater.install(), /Update not verified/);
  unblock.resolve('');
  await installing;
  assert.deepEqual(f.launched, [f.file]);
  assert.equal(f.quits, 1);
  assert.equal(f.calls.length, 2);
});

test('invalid length, hash, missing digest and unexpected asset URL never launch', async (t) => {
  for (const assetOverrides of [
    { digest: 'sha256:' + '0'.repeat(64) }, { size: payload.length + 1 },
    { size: String(payload.length) }, { digest: null }, { browser_download_url: 'https://other.invalid/setup.exe' },
  ]) {
    const f = fixture(t, { assetOverrides });
    f.updater.start(version);
    assert.deepEqual(await settled(f.updater), { phase: 'error', progress: 0 });
    await assert.rejects(f.updater.install());
    assert.equal(f.launched.length, 0);
    assert.deepEqual(fs.readdirSync(f.directory), []);
  }
});

test('modified and missing installers set error, and a fresh verified download can be retried', async (t) => {
  const f = fixture(t);
  assert.throws(() => f.updater.start('0.2.5'));
  assert.throws(() => f.updater.start('../0.2.7'));
  f.updater.start(version);
  await settled(f.updater);
  fs.writeFileSync(f.file, Buffer.alloc(payload.length, 42)); // same size, different bytes
  await assert.rejects(f.updater.install(), /Update not verified/);
  assert.equal(f.updater.status().phase, 'error');
  f.updater.start(version);
  assert.equal((await settled(f.updater)).phase, 'downloaded');
  fs.unlinkSync(f.file);
  await assert.rejects(f.updater.install(), /Update not verified/);
  assert.equal(f.updater.status().phase, 'error');
  assert.deepEqual(f.launched, []);
  f.updater.start(version);
  await settled(f.updater);
  await f.updater.install();
  assert.deepEqual(f.launched, [f.file]);
});

test('interrupted transfer cleans only its partial, blocks another start until done, then retries', async (t) => {
  const suspended = deferred(), interrupt = deferred();
  const f = fixture(t, { body: (attempt) => (async function* () {
    if (attempt === 1) {
      yield payload.subarray(0, 3);
      suspended.resolve();
      await interrupt.promise;
      throw new Error('transfer interrupted');
    }
    yield payload;
  })() });
  const unrelated = path.join(f.directory, basename + '.part');
  fs.writeFileSync(unrelated, 'keep');
  f.updater.start(version);
  await suspended.promise;
  assert.equal(f.updater.start('0.2.8').phase, 'downloading');
  assert.equal(f.calls.length, 2, 'overlapping start did not initiate a request');
  assert.equal(fs.readdirSync(f.directory).length, 2, 'transfer created a distinct partial');
  interrupt.resolve();
  assert.equal((await settled(f.updater)).phase, 'error');
  assert.deepEqual(fs.readdirSync(f.directory), [path.basename(unrelated)]);
  assert.equal(fs.readFileSync(unrelated, 'utf8'), 'keep');
  f.updater.start(version);
  assert.equal((await settled(f.updater)).phase, 'downloaded');
  assert.deepEqual(fs.readdirSync(f.directory).sort(), [basename, path.basename(unrelated)].sort());
});

test('launch failure does not quit and permits another verified download', async (t) => {
  const f = fixture(t, { launch: () => 'installer not opened' });
  f.updater.start(version);
  await settled(f.updater);
  await assert.rejects(f.updater.install(), /Installer failed/);
  assert.equal(f.updater.status().phase, 'error');
  assert.equal(f.quits, 0);
  f.updater.start(version);
  assert.equal((await settled(f.updater)).phase, 'downloaded');
});

test('installer path must still identify the checked file at launch time', async (t) => {
  const f = fixture(t);
  f.updater.start(version);
  await settled(f.updater);
  const stat = fs.lstatSync;
  t.mock.method(fs, 'lstatSync', (file, options) => {
    const current = stat(file, options);
    return file === f.file && options?.bigint ? { ...current, ino: current.ino + 1n } : current;
  });
  await assert.rejects(f.updater.install(), /Update not verified/);
  assert.equal(f.updater.status().phase, 'error');
  assert.deepEqual(f.launched, []);
});

for (const opened of [true, false]) test('NSIS handoff ' + (opened ? 'starts before quit' : 'fails without quitting'), async t => {
  const { launchInstaller } = require('../updater.cjs');
  const child = new (require('node:events').EventEmitter)();
  let detached = false, started;
  child.unref = () => { detached = true; };
  const ready = new Promise(resolve => { started = resolve; });
  const f = fixture(t, { launch: file => launchInstaller(file, (target, args, options) => {
    assert.equal(target, f.file);
    assert.deepEqual(args, ['/S', '--updated', '--force-run']);
    assert.equal(options.cwd, f.directory);
    assert.equal(options.detached, true);
    started();
    return child;
  }) });
  f.updater.start(version);
  await settled(f.updater);
  const installing = f.updater.install();
  await ready;
  assert.equal(f.quits, 0);
  if (opened) {
    child.emit('spawn');
    await installing;
    assert.equal(f.quits, 1);
    assert.equal(detached, true);
  } else {
    child.emit('error', Error('access denied'));
    await assert.rejects(installing, /Installer failed/);
    assert.equal(f.quits, 0);
    assert.equal(f.updater.status().phase, 'error');
  }
});

test('launch failure keeps verified file for reveal and retry without download', async t => {
  let tries = 0;
  const f = fixture(t, { launch: () => ++tries === 1 ? 'blocked' : '' });
  f.updater.start(version);
  await settled(f.updater);
  await assert.rejects(f.updater.install());
  assert.equal(f.updater.status().launchFailed, true);
  let shown;
  await f.updater.reveal(file => { shown = file; });
  assert.equal(shown, f.file);
  await f.updater.install();
  assert.equal(f.quits, 1);
  assert.equal(f.calls.length, 2);
});

test('reuse verified download but never reveal a changed file', async t => {
  const f = fixture(t);
  f.updater.start(version);
  await settled(f.updater);
  f.updater.start(version);
  await settled(f.updater);
  assert.equal(f.calls.length, 3);
  fs.writeFileSync(f.file, 'changed');
  await assert.rejects(f.updater.reveal(() => assert.fail('invalid file shown')), /not verified/);
  await assert.rejects(f.updater.install(), /not verified/);
  assert.equal(f.quits, 0);
});

test('early installer failure does not close Spoty', async () => {
  const child = new (require('node:events').EventEmitter)();
  child.unref = () => {};
  const result = require('../updater.cjs').launchInstaller('test.exe', () => child);
  child.emit('spawn');
  child.emit('exit', 1);
  await assert.rejects(result, /before handoff/);
});
