const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const sameFile = (a, b) => a.dev === b.dev && a.ino === b.ino && a.size === b.size
  && a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;

function newer(a, b) {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

async function verifyInstaller({ file, size, digest }) {
  const handle = await fs.promises.open(file, 'r');
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || before.size !== BigInt(size)) throw Error('Update not verified');
    const hash = crypto.createHash('sha256');
    for await (const chunk of handle.createReadStream({ autoClose: false, start: 0, end: size - 1 })) hash.update(chunk);
    const after = await handle.stat({ bigint: true });
    if (!sameFile(before, after) || hash.digest('hex') !== digest) throw Error('Update not verified');
    return after;
  } finally {
    await handle.close();
  }
}

function createUpdater({ directory, version, fetch, launch, quit }) {
  let state = { phase: 'idle', progress: 0 }, verified = null;
  const status = () => ({ ...state });

  async function download(v) {
    let ownedPart = null;
    try {
      const response = await fetch(`https://api.github.com/repos/kabachok-hub/spoty-app/releases/tags/v${v}`, {
        credentials: 'omit', headers: { Accept: 'application/vnd.github+json' }, signal: AbortSignal.timeout(15000),
      });
      if (!response.ok) throw Error();
      const text = await response.text();
      if (text.length > 2e6) throw Error();
      const release = JSON.parse(text), asset = release.assets?.find(a => a.name === 'Spoty-Setup.exe' && a.state === 'uploaded');
      if (release.draft || release.tag_name !== `v${v}` || !asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest)
        || !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 300e6) throw Error();
      const url = `https://github.com/kabachok-hub/spoty-app/releases/download/v${v}/Spoty-Setup.exe`;
      if (asset.browser_download_url !== url) throw Error();
      const digest = asset.digest.slice(7);
      await fs.promises.mkdir(directory, { recursive: true });
      const file = path.join(directory, `Spoty-${v}.exe`);
      // Reuse a prior download only after checking against fresh release metadata.
      const candidate = { file, size: asset.size, digest };
      try {
        const stat = await fs.promises.lstat(file);
        if (stat.isFile() && stat.size === asset.size) {
          const identity = await verifyInstaller(candidate);
          if (sameFile(identity, fs.lstatSync(file, { bigint: true }))) {
            verified = candidate;
            state = { phase: 'downloaded', progress: 100 };
            return;
          }
        }
      } catch (error) {
        if (error.code !== 'ENOENT' && error.message !== 'Update not verified') throw error;
      }
      const part = `${file}.${crypto.randomUUID()}.part`;
      const out = await fs.promises.open(part, 'wx');
      ownedPart = part;
      try {
        const result = await fetch(url, { credentials: 'omit', signal: AbortSignal.timeout(600000) });
        if (!result.ok || !result.body) throw Error();
        let size = 0;
        const hash = crypto.createHash('sha256');
        for await (const chunk of result.body) {
          size += chunk.length;
          if (size > asset.size) throw Error();
          hash.update(chunk);
          await out.writeFile(chunk);
          state = { phase: 'downloading', progress: Math.floor(size / asset.size * 100) };
        }
        if (size !== asset.size || hash.digest('hex') !== digest) throw Error();
      } finally {
        await out.close();
      }
      await fs.promises.rename(part, file);
      ownedPart = null;
      verified = { file, size: asset.size, digest };
      state = { phase: 'downloaded', progress: 100 };
    } catch {
      if (ownedPart) await fs.promises.unlink(ownedPart).catch(() => {});
      state = { phase: 'error', progress: 0 };
    }
  }

  return {
    status,
    start(v) {
      if (state.phase === 'downloading' || state.phase === 'installing') return status();
      if (typeof v !== 'string' || !/^\d+\.\d+\.\d+$/.test(v) || !newer(v, version)) throw Error('Invalid version');
      verified = null;
      state = { phase: 'downloading', progress: 0 };
      void download(v);
      return status();
    },
    async reveal(show) {
      const current = verified;
      if (!current || !['downloaded', 'error'].includes(state.phase)) throw Error('Update not verified');
      const identity = await verifyInstaller(current);
      if (current !== verified || !sameFile(identity, fs.lstatSync(current.file, { bigint: true }))) {
        throw Error('Update not verified');
      }
      show(current.file);
      return status();
    },
    async install() {
      if (!['downloaded', 'error'].includes(state.phase) || !verified) throw Error('Update not verified');
      const installer = verified;
      verified = null;
      state = { phase: 'installing', progress: 100 };
      try {
        const identity = await verifyInstaller(installer);
        // Bind verification to the file still at the launch path, without yielding between this check and launch.
        if (!sameFile(identity, fs.lstatSync(installer.file, { bigint: true }))) throw Error('Update not verified');
      } catch {
        state = { phase: 'error', progress: 0 };
        throw Error('Update not verified');
      }
      try {
        const error = await launch(installer.file);
        if (error) throw Error();
        quit();
      } catch {
        verified = installer;
        state = { phase: 'error', progress: 100, launchFailed: true };
        throw Error('Installer failed');
      }
      return status();
    },
  };
}

// NSIS owns the restart, so it launches the installed copy from its actual location.
function launchInstaller(file, spawn) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, ['/S', '--updated', '--force-run'], {
      cwd: path.dirname(file), detached: true, stdio: 'ignore', windowsHide: true,
    });
    // A successful spawn alone doesn't mean NSIS accepted the update.
    let timer;
    function failed(error) {
      clearTimeout(timer);
      reject(error);
    }
    child.once('error', failed);
    child.once('exit', code => {
      if (code !== 0) failed(Error('Installer exited before handoff'));
    });
    child.once('spawn', () => {
      child.unref();
      timer = setTimeout(() => resolve(''), 650);
    });
  });
}

module.exports = { createUpdater, launchInstaller };
