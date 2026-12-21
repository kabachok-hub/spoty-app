export type HistoryRange='today'|'yesterday'|'week'|'month';

export function utcTime(value:string) {
  return Date.parse(/(?:z|[+-]\d\d:\d\d)$/i.test(value) ? value : value+'Z');
}

export function historyBounds(range:HistoryRange, now=new Date()) {
  const midnight=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const day=(offset:number)=>new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset).getTime();
  if (range==='yesterday') return {start:day(-1),end:midnight.getTime()};
  return {start:day(range==='week'?-6:range==='month'?-30:0),end:day(1)};
}

// Do not replace the previous queue for autoplay extensions, skips or one-off insertions.
export function replacedQueue(old:{id:string}[],next:{id:string}[]) {
  if (!old.length || !next.length || old===next) return false;
  if (next.length>old.length && old.every((t,i)=>next[i].id===t.id)) return false;
  return old.length!==next.length || old.some((t,i)=>t.id!==next[i].id);
}
