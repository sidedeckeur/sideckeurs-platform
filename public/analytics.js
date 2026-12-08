export const stat=a=>{let w=a.filter(v=>v==='win').length,l=a.filter(v=>v==='loss').length;return {w,l,d:a.length-w-l,n:a.length,rate:a.length?100*w/a.length:null}};
export const shade=v=>v===null?'#414047':`hsl(${v*1.2},62%,${v>35&&v<70?35:30}%)`;
export const keys=['all','first','second','unknown','pre','post','matches'];
export function aggregate(rows,group,turn='',phase=''){let map=new Map;for(const r of rows){const [k,name]=group(r);let x=map.get(k)||{name,key:k,...Object.fromEntries(keys.map(k=>[k,[]]))};if((r.mode>1||r.readonly)&&!turn&&!phase)x.matches.push(r.result);r.games.forEach((g,i)=>{let ph=g.phase||(i?'post':'pre');if(turn&&g.turn!==turn||phase&&phase!==ph)return;x[g.turn].push(g.result);x.all.push(g.result);if(ph!=='unknown')x[ph].push(g.result)});map.set(k,x)}return [...map.values()]}
export const versionKey=r=>JSON.stringify([r.deckId,r.snapshot.list]);
export function versionGroups(rows){return aggregate(rows,r=>[versionKey(r),r.snapshot.name+' · '+(r.version==='current'?'Snapshot':new Date(Number(r.version)).toLocaleDateString())]);}
export function trend(rows,turn='',phase=''){return aggregate(rows.filter(r=>r.date),r=>[r.date,r.date],turn,phase).sort((a,b)=>a.key.localeCompare(b.key))}
export const csvCell=v=>'"'+String(v??'').replace(/^[=+\-@\t\r]/,"'$&").replaceAll('"','""')+'"';
export function exportRows(rows){return [['Matchup',...keys.flatMap(k=>[k+' W',k+' L',k+' D',k+' N',k+' %'])],...rows.map(r=>[r.name,...keys.flatMap(k=>{let s=stat(r[k]);return [s.w,s.l,s.d,s.n,s.rate===null?'':s.rate.toFixed(1)]})])].map(r=>r.map(csvCell).join(',')).join('\r\n')}
