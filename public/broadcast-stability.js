// Polling policy shared by the read-only output and tests.
export function retryDelay(failures){return Math.min(8000,1000*2**Math.min(3,Math.max(0,failures-1)))}
export function failurePolicy(status,age){return status===403||status===404||age>=5000?'clear':'retain'}
export function connectionLabel(d){return ({simulation:'Simulation',live:'Données réelles',unavailable:'Données indisponibles',static:'Composition statique',black:'Écran noir'})[d?.dataStatus]||'En attente'}
