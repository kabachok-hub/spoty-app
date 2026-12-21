import React from 'react';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import './karaoke.css';

const modes = { line:'По строкам', karaoke:'Караоке', cinema:'Кино' };
const inks = {
  cover:'var(--spoty-cover-color,#58f5c2)',
  accent:'color-mix(in srgb, var(--accent-color,#1DB954) 65%, white)',
  white:'#ffffff',
};
export type LyricsPreferences = {
  mode:keyof typeof modes; tint:keyof typeof inks; size:number; bold:boolean;
  delay:number;
};
const defaults:LyricsPreferences={mode:'karaoke', tint:'cover', size:100, bold:true, delay:0};
export const useLyricsPrefs=create<LyricsPreferences>()(persist(()=>defaults, {name:'spoty-lyrics-v1'}));
export function lyricsStyle(p:LyricsPreferences) {
  return {
    '--lyric-ink':inks[p.tint] || inks.white,
    '--lyric-scale':p.size/100,
    '--lyric-weight':p.bold ? 700 : 500,
  } as React.CSSProperties;
}

export function LyricsSettings(){
  const p=useLyricsPrefs();
  const patch=useLyricsPrefs.setState;
  return <section className="spoty-setting-section lyric-options">
    <h3>Подсветка текста</h3>
    <div className="lyric-sample" style={lyricsStyle(p)} data-mode={p.mode} aria-label="Пример оформления текста">
      <small>Гаснут огни</small>
      <strong>Музыка {p.mode==='line' ? 'внутри меня' : <><span className="spoty-word" style={{backgroundPosition:'46% 0'}}>внутри</span> <span style={{color:'#828996'}}>меня</span></>}</strong>
      <small>И город засыпает</small>
    </div>
    <div className="lyric-modes">{(Object.keys(modes) as LyricsPreferences['mode'][]).map(mode=>
      <button key={mode} type="button" aria-pressed={p.mode===mode} onClick={()=>patch({mode})}>{modes[mode]}</button>)}</div>
    {p.mode!=='line' && <p className="text-xs leading-relaxed py-3">Если у слов нет точных меток, Spoty рассчитает подсветку по времени строк. Она может расходиться с вокалом.</p>}
    <div className="lyric-colors" role="group" aria-label="Цвет подсветки">
      <span>Цвет подсветки</span>
      <div>{(['cover','accent','white'] as const).map(tint=>
        <button key={tint} type="button" aria-pressed={p.tint===tint} onClick={()=>patch({tint})}>
          <i aria-hidden="true" style={{background:inks[tint]}}/>
          {{cover:'Из обложки',accent:'Акцент',white:'Белый'}[tint]}
        </button>)}</div>
    </div>
    <label className="spoty-setting-row"><span>Жирный шрифт</span><input type="checkbox" checked={p.bold} onChange={e=>patch({bold:e.target.checked})}/></label>
    <label className="lyric-slider">Размер текста · {p.size}%<input type="range" min="80" max="150" step="5" value={p.size} onChange={e=>patch({size:e.target.valueAsNumber})}/></label>
    <label className="lyric-slider">Задержка для всех песен · {p.delay>0?'+':''}{p.delay} мс
      <input type="range" min="-3000" max="3000" step="50" value={p.delay} onChange={e=>patch({delay:e.target.valueAsNumber})}/>
      <span><small>Раньше</small><small>Позже</small></span>
    </label>
    <button className="spoty-setting-action" type="button" onClick={()=>patch(defaults)}>Сбросить настройки текста</button>
  </section>;
}
