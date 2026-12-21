import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';

export function AvatarCrop({apply}:{apply:(src:string)=>void}) {
  const [file,setFile] = useState<File>();
  const [image,setImage] = useState<HTMLImageElement>();
  const [error,setError] = useState('');
  const [zoom,setZoom] = useState(1);
  const [x,setX] = useState(50);
  const [y,setY] = useState(50);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = ()=>{
      if(img.width*img.height > 24000000) {setError('Слишком большое разрешение. Выбери фото до 24 Мп.'); return;}
      setImage(img); setZoom(1); setX(50); setY(50);
    };
    img.onerror = ()=>setError('Не удалось прочитать фото');
    img.src=url;
    return ()=>{ img.onload=null; img.onerror=null; URL.revokeObjectURL(url); };
  },[file]);
  useEffect(()=>{
    if (!image) return;
    const size = Math.min(image.width,image.height)/zoom;
    const ctx = canvas.current?.getContext('2d');
    ctx?.clearRect(0,0,320,320);
    ctx?.drawImage(image,(image.width-size)*x/100,(image.height-size)*y/100,size,size,0,0,320,320);
  },[image,x,y,zoom]);
  return <section>
    <label className="pf-load"><Camera size={16}/> Выбрать фото
      <input type="file" className="sr-only" accept="image/jpeg,image/png,image/webp" onChange={event=>{
        const f=event.target.files?.[0]; event.target.value='';
        if (!f) return;
        setFile(undefined); setImage(undefined);
        if (!['image/png','image/jpeg','image/webp'].includes(f.type) || f.size>10*1024*1024) {setError('Выбери JPG, PNG или WebP до 10 МБ');return;}
        setError('');setFile(f);
      }}/>
    </label>
    {error && <p role="alert">{error}</p>}
    {image && <div>
      <canvas ref={canvas} width="320" height="320" className="w-32 h-32 rounded-full mx-auto"/>
      <label>Масштаб<input type="range" min="1" max="4" step="0.05" value={zoom} onChange={e=>setZoom(+e.target.value)}/></label>
      <label>По горизонтали<input type="range" value={x} onChange={e=>setX(+e.target.value)}/></label>
      <label>По вертикали<input type="range" value={y} onChange={e=>setY(+e.target.value)}/></label>
      <button type="button" onClick={()=>{if(canvas.current){apply(canvas.current.toDataURL('image/jpeg',.84));setFile(undefined);setImage(undefined);}}}>Применить кадр</button>
    </div>}
  </section>;
}
