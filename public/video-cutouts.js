const WIDTH=1920,HEIGHT=1080;

// Official video slots keep their original centers horizontally and top anchor.
// Old saved official Preview/Program/OBS targets are upgraded in memory only.
export const officialVideoSlots=Object.freeze({
  field:Object.freeze({x:450,y:120,w:1020,h:900}),
  'cam-a':Object.freeze({x:33,y:120,w:384,h:216}),
  'cam-b':Object.freeze({x:1503,y:120,w:384,h:216})
});
export function officialFeatureModel(model){
  return {...model,videoCutouts:true,sources:model.sources.map(s=>officialVideoSlots[s.id]?{...s,...officialVideoSlots[s.id],background:false,rotation:0}:s)};
}
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function videoRects(m){
  if(!m.videoCutouts||m.transparent)return [];
  return m.sources.filter(s=>!s.hidden&&['camera','field'].includes(s.kind)&&s.rotation%360===0)
    .map(s=>({x:s.x,y:s.y,w:s.w,h:s.h}));
}
// Partition only the OPAQUE complement of the video slots. Each tile is a
// regular positioned rectangle with overflow hidden, so no SVG, CSS mask or
// clip-path implementation is required in the OBS browser. Adjacent tiles
// retain a continuous full-frame gradient or image.
export function videoBackgroundTiles(rects){
  if(!rects.length)return [];
  const ys=[...new Set([0,HEIGHT,...rects.flatMap(r=>[r.y,r.y+r.h])])].sort((a,b)=>a-b),out=[];
  for(let i=0;i<ys.length-1;i++){
    const low=ys[i],high=ys[i+1];
    const intervals=rects.filter(r=>r.y<=low&&r.y+r.h>=high).map(r=>[r.x,r.x+r.w]).sort((a,b)=>a[0]-b[0]);
    let x=0;
    const add=(left,right)=>{
      if(right<=left)return;
      const prev=out.find(r=>r.x===left&&r.w===right-left&&r.y+r.h===low);
      if(prev)prev.h+=high-low;else out.push({x:left,y:low,w:right-left,h:high-low});
    };
    for(const [left,right] of intervals){add(x,left);x=Math.max(x,right);}
    add(x,WIDTH);
  }
  return out;
}
const pct=(n,total)=> +(100*n/total).toFixed(8)+'%';
export function videoCutoutBackdrop(m){
  const rects=videoRects(m);if(!rects.length)return '';
  const tiles=videoBackgroundTiles(rects);
  let id='__video_background__';while(m.sources.some(s=>s.id===id))id+='_';
  const bg=m.backgroundImage?`url(${JSON.stringify(m.backgroundImage)}) center/cover no-repeat`:`radial-gradient(ellipse,#45192a,${m.background})`;
  const content=tiles.map(r=>`<div class="od-video-tile" style="position:absolute;overflow:hidden;left:${pct(r.x,WIDTH)};top:${pct(r.y,HEIGHT)};width:${pct(r.w,WIDTH)};height:${pct(r.h,HEIGHT)}"><div style="position:absolute;left:${pct(-r.x,r.w)};top:${pct(-r.y,r.h)};width:${pct(WIDTH,r.w)};height:${pct(HEIGHT,r.h)};background:${e(bg)}"></div></div>`).join('');
  return `<div class="od-video-backdrop" data-source="${id}" data-kind="video-backdrop" data-enter="none" data-exit="none" data-update="none" style="position:absolute;inset:0;pointer-events:none;background:transparent">${content}</div>`;
}
