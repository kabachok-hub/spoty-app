import { useState, type FormEvent } from 'react';

export function soundCloudTrackUrl(input: string): string | undefined {
  try {
    const url = new URL(input.trim());
    if (url.origin !== 'https://soundcloud.com' && url.origin !== 'https://www.soundcloud.com') return;
    if (url.username || url.password || !/^\/[a-z0-9_-]+\/[a-z0-9_-]+\/?$/i.test(url.pathname)) return;
    return `https://soundcloud.com${url.pathname.replace(/\/$/, '')}`;
  } catch {
    return undefined;
  }
}

export function SoundCloudPlayer() {
  const [input, setInput] = useState('');
  const [track, setTrack] = useState<string>();
  const [invalid, setInvalid] = useState(false);
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const url = soundCloudTrackUrl(input);
    setInvalid(!url);
    if (url) setTrack(url);
  };

  return <details className="mt-3 text-sm">
    <summary>Плеер SoundCloud</summary>
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
      <label className="min-w-0 flex-1">
        Публичная ссылка на трек
        <input type="url" value={input} onChange={event => { setInput(event.target.value); setInvalid(false); }}
          placeholder="https://soundcloud.com/исполнитель/трек" required maxLength={2048}
          className="mt-1 block w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2" />
      </label>
      <button type="submit" className="spoty-setting-action">Открыть плеер</button>
    </form>
    {invalid && <p role="alert" className="mt-2 text-rose-300">Нужна полная ссылка на трек с soundcloud.com.</p>}
    {track && <div className="mt-3 space-y-2">
      <iframe key={track} title="SoundCloud" loading="lazy" height="166"
        className="w-full rounded-lg border-0"
        src={`https://w.soundcloud.com/player/?url=${encodeURIComponent(track)}&auto_play=false`} />
      <div className="flex flex-wrap items-center gap-3">
        <a className="text-emerald-300" href={track} target="_blank" rel="noreferrer">Открыть на SoundCloud</a>
        <button type="button" onClick={() => setTrack(undefined)} className="text-zinc-300">Закрыть плеер</button>
      </div>
    </div>}
  </details>;
}
