import { revealAppUpdate, openAppUpdate, useUpdateTransfer } from '../../platform/appUpdates';
export function UpdateAction() {
  const { phase, progress, launchFailed, permissionRequired } = useUpdateTransfer();
  return <div className="space-y-2">
    <button className="spoty-setting-action" disabled={phase === 'downloading' || phase === 'installing'} onClick={() => void openAppUpdate()}>
      {launchFailed ? 'Повторить установку' : phase === 'downloading' ? `Скачивание ${progress}%` : phase === 'downloaded' ? 'Установить и перезапустить' : phase === 'installing' ? 'Обновляем и перезапускаем…' : phase === 'error' ? 'Повторить скачивание' : 'Скачать обновление'}
    </button>
    {phase === 'downloading' && <progress className="w-full accent-green-500" aria-label="Скачивание обновления" value={progress} max={100} />}
    {typeof window !== 'undefined' && window.SpotyDesktop && (phase === 'downloaded' || launchFailed) &&
      <button className="spoty-setting-action" onClick={() => void revealAppUpdate()}>Показать установщик в папке</button>}
    <p role="status"  className="text-sm text-zinc-400">{launchFailed ? 'Файл скачан, но установщик не запустился. Повторите установку или откройте файл из папки.' : phase === 'error' ? 'Не удалось скачать или проверить обновление. Попробуйте ещё раз.' : permissionRequired ? 'Разрешите установку из Spoty в системных настройках, затем снова нажмите «Установить обновление».' : phase === 'downloaded' ? 'Обновление скачано. Приложение закроется, тихо обновится и откроется заново.' : 'Обновление скачивается из GitHub внутри приложения без лишних загрузчиков.'}</p>
  </div>;
}
