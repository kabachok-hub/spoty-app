import { useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';
import { useCustomizationStore, THEME_PRESETS, VIDEO_PRESETS, ThemeId, GlassMode } from '../../store/customizationStore';
import { DEFAULT_CUSTOMIZATION as defaults } from '../../store/defaultCustomization';

type Store = ReturnType<typeof useCustomizationStore.getState>;
type Look = Pick<Store,'theme'|'accentOverride'|'glassMode'|'glassOpacity'|'glassBlur'>;
type Bundle = Look & Partial<Pick<Store,'playerStyle'|'navStyle'|'videoPresetId'|'bgType'>>;
const themes: [string, ThemeId, GlassMode, number, number][] = [
  ['Классика','neutral','normal',95,0],
  ['Полночь','sky','normal',100,0],
  ['Стекло','mint','glass',65,18],
  ['Неон','violet','glass',80,8],
  ['Минимализм','slate','off',100,0],
  ['AMOLED','amoled','off',100,0],
  ['В цвет обложки','adaptive','glass',78,10],
];
function readLook(s: Store): Look {
  const { theme, accentOverride, glassMode, glassOpacity, glassBlur } = s;
  return { theme, accentOverride, glassMode, glassOpacity, glassBlur };
}
function encode(s: Store) {
  const preset = s.bgType === 'video_preset' && VIDEO_PRESETS.some(p=>p.id === s.videoPresetId);
  return JSON.stringify({ spoty:1, ...readLook(s), navStyle:s.navStyle, playerStyle:s.playerStyle,
    ...(preset ? {videoPresetId:s.videoPresetId} : {}) });
}
export function decodeLook(code:string): Bundle {
  if(code.length>1024) throw Error();
  const v=JSON.parse(code);
  if(v?.spoty !== 1 || typeof v.theme !== 'string' || !Object.prototype.hasOwnProperty.call(THEME_PRESETS,v.theme)
    || typeof v.accentOverride !== 'string' || !/^(?:#[0-9a-f]{6})?$/i.test(v.accentOverride)
    || !['off','normal','glass'].includes(v.glassMode)
    || !Number.isInteger(v.glassOpacity) || v.glassOpacity<35 || v.glassOpacity>100
    || !Number.isInteger(v.glassBlur) || v.glassBlur<0 || v.glassBlur>32
    || !['classic','large','vinyl'].includes(v.playerStyle)
    || !['compact','floating','default'].includes(v.navStyle)
    || (v.videoPresetId !== undefined && !VIDEO_PRESETS.some(p=>p.id===v.videoPresetId))) throw Error();
  return { ...readLook(v), navStyle:v.navStyle, playerStyle:v.playerStyle,
    ...(v.videoPresetId ? {videoPresetId:v.videoPresetId,bgType:'video_preset' as const} : {}) };
}
function apply(v: Bundle) {
  const s = useCustomizationStore.getState();
  s.setTheme(v.theme);
  s.setAccentOverride(v.accentOverride);
  s.setGlassMode(v.glassMode);
  s.setGlassOpacity(v.glassOpacity);
  s.setGlassBlur(v.glassBlur);
  if(v.playerStyle) s.setPlayerStyle(v.playerStyle);
  if(v.navStyle) s.setNavStyle(v.navStyle);
  if(v.videoPresetId) s.setVideoPresetId(v.videoPresetId);
  if(v.bgType) s.setBgType(v.bgType);
}
export function AppearancePresets() {
  const [previous,setPrevious] = useState<Bundle>();
  const [code,setCode]=useState('');
  const [notice,setNotice]=useState('');
  const current=useCustomizationStore(s=>s.theme);
  const mode=useCustomizationStore(s=>s.glassMode);
  const opacity=useCustomizationStore(s=>s.glassOpacity);
  const blur=useCustomizationStore(s=>s.glassBlur);
  const custom=useCustomizationStore(s=>s.accentOverride);
  function choose(v:Bundle) {
    const s=useCustomizationStore.getState();
    setPrevious({...readLook(s), playerStyle:v.playerStyle && s.playerStyle, navStyle:v.navStyle && s.navStyle,
      bgType:v.bgType && s.bgType, videoPresetId:v.videoPresetId && s.videoPresetId});
    apply(v);
    setNotice('Оформление применено');
  }
  async function copy() {
    const result=encode(useCustomizationStore.getState());
    try { await navigator.clipboard.writeText(result); setNotice('Код скопирован'); }
    catch { setCode(result); setNotice('Скопируйте код из поля вручную'); }
  }
  return <section className="settings-looks">
    <h3 className="font-semibold text-sm">Готовые стили</h3>
    <div className="settings-look-grid">{themes.map(([label,theme,glassMode,glassOpacity,glassBlur])=>{
      const active=!custom && theme===current && mode===glassMode && opacity===glassOpacity && blur===glassBlur;
      const cfg=THEME_PRESETS[theme];
      return <button key={theme} aria-pressed={active} onClick={()=>choose({theme,glassMode,glassOpacity,glassBlur,accentOverride:''})}>
        <span aria-hidden="true" style={{background:'linear-gradient(125deg,'+cfg.bgDark+','+cfg.accent+'77)',color:cfg.accent}}>
          <i/><i/><i/>{active && <Check size={18}/>}
        </span>{label}
      </button>;
    })}</div>
    <div className="flex flex-wrap gap-3 text-xs">
      <button onClick={()=>choose({theme:defaults.theme,glassMode:defaults.glassMode,glassOpacity:defaults.glassOpacity,glassBlur:defaults.glassBlur,accentOverride:''})}>Сбросить стиль</button>
      {previous && <button className="flex items-center gap-1" onClick={()=>{apply(previous);setPrevious(undefined);setNotice('Изменение отменено')}}><RotateCcw size={14}/>Отменить</button>}
    </div>
    <details>
      <summary>Поделиться оформлением</summary>
      <p>Код включает тему, стекло, стиль плеера и навигации. Из обоев передаются только встроенные видео. Личные файлы и ссылки остаются на устройстве.</p>
      <button className="spoty-setting-action" onClick={copy}><Copy size={15}/> Скопировать мой код</button>
      <textarea aria-label="Код оформления" placeholder="Вставьте код оформления" value={code} maxLength={1024} onChange={e=>setCode(e.target.value)}/>
      <button className="spoty-setting-action" disabled={!code.trim()} onClick={()=>{
        try { choose(decodeLook(code)); setCode(''); } catch { setNotice('Проверьте код оформления'); }
      }}>Применить код</button>
    </details>
    <p role="status">{notice}</p>
  </section>;
}
