import { Music2, RefreshCw, Sparkles, BarChart3 } from 'lucide-react';
import { useUserStore } from '../../store/userStore';
import { useSettingsStore } from '../../store/settingsStore';
import { useNavigationStore } from '../../store/navigationStore';
import { openTasteSetup } from '../onboarding/TasteSetup';
import { APP_VERSION, openAppUpdate, useAppUpdates } from '../../platform/appUpdates';
import { isNativeClient } from '../../platform/nativeBridge';
import { UpdateAction } from './UpdateAction';
import { MixTuning } from './MixTuning';
import { SpotifyImport } from './SpotifyImport';

export function GeneralSettings({ section }: { section: 'general' | 'mixes' | 'library' }) {
  const user = useUserStore(s => s.user), language = useSettingsStore(s => s.language);
  const soundcloudSearch = useSettingsStore(s => s.soundcloudSearch);
  const explicitMode = useSettingsStore(s => s.explicitMode);
  const release = useAppUpdates(s => s.release), status = useAppUpdates(s => s.status), check = useAppUpdates(s => s.check);
  const close = () => useSettingsStore.getState().setSettingsOpen(false);
  return <div className="spoty-settings-general space-y-6">
    {section === 'mixes' && <>
      <MixTuning />
      {user && <section className="spoty-setting-section">
<button className="spoty-setting-row" onClick={() => { close(); openTasteSetup(); }}><Sparkles size={18}/><span>Музыкальные предпочтения<small>Артисты и рекомендации под ваш вкус</small></span><span>→</span></button>
      </section>}
    </>}
    {section === 'library' && <>
    <SpotifyImport key={user?.telegram_id} />
    <section className="spoty-setting-section">
      <h3>Поиск и лента</h3>
      <label className="spoty-setting-row">
        <span>Треки из SoundCloud <small>Показывать в поиске, в ленте и у исполнителей</small></span>
        <input
          type="checkbox"
          aria-label="Поиск в SoundCloud"
          checked={soundcloudSearch}
          onChange={e => useSettingsStore.getState().setSoundcloudSearch(e.target.checked)}
        />
      </label>
      <div className="space-y-2 pt-3 border-t border-white/10">
        <div className="text-sm font-medium">Ненормативная лексика (Explicit)</div>
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Фильтр ненормативной лексики">
          {([
            ['allow', 'Разрешить'],
            ['prefer_clean', 'Чистые версии'],
            ['block', 'Скрывать E'],
          ] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={explicitMode === value}
              onClick={() => useSettingsStore.getState().setExplicitMode(value)}
              className={`rounded-xl px-2 py-2.5 text-xs font-semibold border transition ${
                explicitMode === value
                  ? 'border-green-500 bg-green-500/15 text-white'
                  : 'border-white/10 bg-white/5 text-zinc-300 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-zinc-400">
          {explicitMode === 'allow'
            ? 'Показываем оригинальные записи без цензуры и помечаем треки значком E.'
            : explicitMode === 'prefer_clean'
            ? 'Подменяем явный трек на чистую версию, если она есть в каталоге.'
            : 'Скрываем треки с пометкой E в поиске, миксах и топе артиста.'}
        </p>
      </div>
    </section>
    </>}
    {section === 'general' && <>
    {isNativeClient() && <section className="spoty-setting-section"><h3>Обновления</h3><div className="spoty-setting-row"><span>Spoty <small>Установлена версия {APP_VERSION}</small></span><button disabled={status === 'checking'} onClick={() => void check(true)} className="spoty-setting-action"><RefreshCw size={16} className={status === 'checking' ? 'animate-spin' : ''}/>Проверить</button></div>
      <p role="status">{status === 'checking' ? 'Проверяем обновления…' : status === 'error' ? 'Не удалось связаться с GitHub. Попробуйте позже.' : release ? `Доступна версия ${release.version}` : status === 'ready' ? 'Установлена актуальная версия.' : 'Приложение сообщит, когда появится новая версия.'}</p>
      {release && <UpdateAction />}
    </section>}
    <section className="spoty-setting-section">
      <h3>Моя активность</h3>
      <button className="spoty-setting-row" onClick={()=>{ close(); window.dispatchEvent(new Event('spoty:history')); }}><Music2 size={18}/><span>История прослушиваний</span><span>→</span></button>
      {user && <>
      <button className="spoty-setting-row" onClick={() => { close(); useNavigationStore.getState().openStats(); }}><BarChart3 size={18}/><span>Статистика прослушиваний</span><span>→</span></button></>}
    </section>
    <section className="spoty-setting-section"><h3>Язык</h3><label className="spoty-setting-row"><span>Язык интерфейса</span><select aria-label="Язык интерфейса" value={language} onChange={e => useSettingsStore.getState().setLanguage(e.target.value as 'ru' | 'en')}><option value="ru">Русский</option><option value="en">English</option></select></label></section>
    </>}
  </div>;
}
