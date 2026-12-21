// Pick a dominant hue instead of averaging complementary colors into grey.
export function lyricInk(data: Uint8ClampedArray): string {
  const bins = Array.from({length:12},()=>({score:0, rgb:[0,0,0]}));
  for(let i=0;i<data.length;i+=4){
    const r=data[i],g=data[i+1],b=data[i+2];
    const hi=Math.max(r,g,b), lo=Math.min(r,g,b), delta=hi-lo;
    if(data[i+3]<150 || delta<24 || delta<hi*.18) continue;
    const hue=hi===r?(g-b)/delta:hi===g?2+(b-r)/delta:4+(r-g)/delta;
    const bin=bins[(Math.round(hue*2)+12)%12];
    const weight=delta*delta;
    bin.score+=weight;
    for(let k=0;k<3;k++)bin.rgb[k]+=weight*data[i+k];
  }
  const best=bins.reduce((a,b)=>a.score>=b.score?a:b);
  if(!best.score)return '#58f5c2';
  const low=Math.min(...best.rgb),span=Math.max(...best.rgb)-low;
  const hue=best.rgb.map(channel=>(channel-low)/span);
  // Keep the fill legible against a dark player even for deep reds and blues.
  for(let floor=68;floor<=244;floor+=4){
    const rgb=hue.map(c=>Math.round(floor+(255-floor)*c));
    const luminance=rgb.reduce((sum,c,k)=>sum+[.2126,.7152,.0722][k]*((c/255+.055)/1.055)**2.4,0);
    if(luminance>=.52)return '#'+rgb.map(c=>c.toString(16).padStart(2,'0')).join('');
  }
  return '#58f5c2';
}
