import { useState } from 'react';
import { useCustomizationStore } from '../../store/customizationStore';
import { DEFAULT_CUSTOMIZATION as defaults } from '../../store/defaultCustomization';
import { useMixTuning } from '../../store/mixTuning';
import { useSettingsStore } from '../../store/settingsStore';
import { getVisualMode, setVisualMode } from '../../platform/visualPerformance';

// Return a section-local inverse action. Never clear a URL, uploaded file, or library data.
const sections = {
  background: {
    title: 'Сбросить кадр, стекло и эффекты',
    reset() {
      const s=useCustomizationStore.getState();
      const apply=(v:Pick<typeof s,'bgFit'|'bgPosition'|'bgBlur'|'bgDim'|'bgMobileEffect'|'glassMode'|'glassOpacity'|'glassBlur'>)=>{
        s.setBgFit(v.bgFit); s.setBgPosition(v.bgPosition); s.setBgBlur(v.bgBlur); s.setBgDim(v.bgDim);
        s.setBgMobileEffect(v.bgMobileEffect); s.setGlassMode(v.glassMode); s.setGlassOpacity(v.glassOpacity); s.setGlassBlur(v.glassBlur);
      };
      apply(defaults);
      return ()=>apply(s);
    },
  },
  player: {
    title: 'Сбросить вид плеера',
    reset() {
      const s=useCustomizationStore.getState();
      const apply=(v:Pick<typeof s,'playerStyle'|'sliderStyle'|'seekbarThumb'|'titleAlign'|'showArtistAvatar'>)=>{
        s.setPlayerStyle(v.playerStyle); s.setSliderStyle(v.sliderStyle); s.setSeekbarThumb(v.seekbarThumb);
        s.setTitleAlign(v.titleAlign); s.setShowArtistAvatar(v.showArtistAvatar);
      };
      apply({...defaults, seekbarThumb:'classic'});
      return ()=>apply(s);
    },
  },
  tabs: {
    title:'Сбросить навигацию',
    reset(){
      const s=useCustomizationStore.getState();
      s.setNavStyle(defaults.navStyle);
      return ()=>s.setNavStyle(s.navStyle);
    },
  },
  audio: {
    title:'Сбросить кроссфейд и выравнивание',
    reset(){
      const s=useSettingsStore.getState();
      s.setNormalizeAudio(false); s.setCrossfadeSeconds(0);
      return ()=>{s.setNormalizeAudio(s.normalizeAudio); s.setCrossfadeSeconds(s.crossfadeSeconds)};
    },
  },
  mixes: {
    title:'Сбросить характер миксов',
    reset(){
      const s=useMixTuning.getState();
      s.set('novelty',70); s.set('diversity',50);
      return ()=>{s.set('novelty',s.novelty);s.set('diversity',s.diversity)};
    },
  },
  performance: {
    title:'Восстановить сбалансированный режим',
    reset(){
      const mode=getVisualMode();
      setVisualMode('balanced');
      return ()=>setVisualMode(mode);
    },
  },
};

export function SectionReset({section}:{section:string}) {
  const [undo,setUndo]=useState<()=>void>();
  if(!Object.prototype.hasOwnProperty.call(sections,section)) return null;
  const item=sections[section as keyof typeof sections];
  return <div className="flex items-center justify-between flex-wrap gap-3 text-xs">
    <button className="spoty-setting-action" onClick={()=>{const restore=item.reset();setUndo(()=>restore)}}>{item.title}</button>
    {undo && <button className="spoty-setting-action" onClick={()=>{undo(); setUndo(undefined)}}>Отменить сброс</button>}
  </div>;
}
