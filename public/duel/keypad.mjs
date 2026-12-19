// Local-only entry: no network request until an LP change is submitted.
export const MAX_LP_ENTRY=999999;
export function editAmount(current,key){
  if(key==='clear')return '';
  if(key==='backspace')return current.slice(0,-1);
  if(!/^(?:[0-9]|00|000)$/.test(key))return current;
  const next=(current+key).replace(/^0+(?=\d)/,'');
  return next.length<=6&&Number(next)<=MAX_LP_ENTRY?next:current;
}
export function lpCommand(player,amount,sign){
  if(![0,1].includes(player)||![-1,1].includes(sign)||!/^\d{1,6}$/.test(amount))return null;
  const n=Number(amount);
  return n>=1&&n<=MAX_LP_ENTRY?{type:'lp',i:player,n:sign*n}:null;
}
