export interface LyricWord { time: number; text: string; end?: number }
export interface LyricLine { time: number; text: string; words?: LyricWord[] }

const seconds = (m:string, s:string) => Number(m)*60 + Number(s.replace(',', '.'));

function readWords(body: string, start: number): LyricWord[] | undefined {
  const tags = [...body.matchAll(/<(\d{1,3}):(\d{2}(?:[.,]\d{1,3})?)>/g)];
  if (!tags.length || body.slice(0, tags[0].index).trim()) return;
  const words: LyricWord[] = [];
  for (const [i, tag] of tags.entries()) {
    const time = seconds(tag[1],tag[2]);
    const prev = words[words.length-1];
    if (seconds('0',tag[2]) >= 60 || time < start || (prev && time <= prev.time)) return;
    if (prev) prev.end = time;
    const text = body.slice(tag.index!+tag[0].length, tags[i+1]?.index);
    if (text.trim()) words.push({time,text});
    else if (i !== tags.length-1) return;
  }
  return words.length ? words : undefined;
}

export function parseLrc(text: string): { lines: LyricLine[]; offsetSec: number } {
  const lines: LyricLine[]=[];
  const offset=text.match(/\[offset:\s*([+-]?\d+)\s*\]/i);
  const offsetSec=offset ? Number(offset[1])/1000 : 0;
  for(const raw of text.split(/\r?\n/)){
    const tags=[...raw.matchAll(/\[(\d{1,3}):(\d{2}(?:[.,]\d{1,3})?)\]/g)];
    if(!tags.length)continue;
    const body=raw.slice(tags[tags.length-1].index!+tags[tags.length-1][0].length).trim();
    const content=body.replace(/<\d{1,3}:\d{2}(?:[.,]\d{1,3})?>/g,'').trim();
    const anchor=seconds(tags[0][1],tags[0][2]);
    const words=readWords(body,anchor);
    for(const tag of tags){
      if(seconds('0',tag[2])>=60)continue;
      const time=seconds(tag[1],tag[2]);
      const shifted=words?.map(w=>({...w,time:w.time+(time-anchor),end:w.end===undefined?undefined:w.end+(time-anchor)}));
      lines.push({time,text:content,words:shifted});
    }
  }
  lines.sort((a,b)=>a.time-b.time);
  return {lines:lines.filter((line,i)=>!i || line.time!==lines[i-1].time || line.text!==lines[i-1].text),offsetSec};
}

export function activeLyricIndex(lines:LyricLine[], time:number):number {
  let lo=0,hi=lines.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(lines[mid].time<=time)lo=mid+1;else hi=mid;}
  return lo-1;
}

// Exact markers take precedence. Only estimate between known boundaries, never over plain text.
export function lyricSegments(line:LyricLine, until:number, estimate:boolean) {
  if (line.words?.length && line.words.every(w=>!(until>line.time) || w.time<until)) {
    const segments=line.words.map(w=>({
      ...w, end:Math.min(w.end ?? w.time+0.65, until>line.time ? until : Infinity)
    }));
    return {segments, exact:true};
  }
  if (!estimate || !line.text || !(until>line.time)) return;
  const parts=line.text.match(/\S+\s*/gu) ?? [];
  if (!parts.length) return;
  const weights=parts.map(p=>Math.max(1,[...p.trim()].length));
  const sum=weights.reduce((a,b)=>a+b,0);
  const span=Math.min(until-line.time, Math.max(2.5,sum*.22));
  let elapsed=0;
  const segments=parts.map((text,i)=>{
    const time=line.time+span*elapsed/sum;
    elapsed+=weights[i];
    return {text,time,end:line.time+span*elapsed/sum};
  });
  return {segments, exact:false};
}

export function wordFill(time:number,start:number,end:number) {
  if (time<=start) return 0;
  if (time>=end) return 100;
  return (time-start)/(end-start)*100;
}
