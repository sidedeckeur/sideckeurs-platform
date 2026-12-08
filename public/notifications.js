// Shared administrative notification presentation; never mounted in OBS outputs.
const messages={
 "Sign in required":["Connexion requise","Sign in required"],
 "Connexion requise":["Connexion requise","Sign in required"],
 "Forbidden":["Accès refusé","Access denied"],
 "Tournament already started":["Tournoi déjà commencé","Tournament already started"],
 "Invalid match":["Match invalide","Invalid match"],
 "Maximum 10 sons":["Maximum 10 sons","Maximum 10 sounds"],
 "Maximum 150 images":["Maximum 150 images","Maximum 150 images"],
 "Image locale invalide":["Image locale invalide","Invalid local image"],
 "Identifiant image invalide":["Identifiant image invalide","Invalid image identifier"],
 "Bibliothèque trop volumineuse (20 Mo)":["Bibliothèque trop volumineuse (20 Mo)","Library too large (20 MB)"]
};
export function localizeNotice(message,en=false){const text=String(message??'');return Object.hasOwn(messages,text)?messages[text][en?1:0]:text;}
export function notify(target,message){if(!target)return;target.setAttribute('role','status');target.setAttribute('aria-live','polite');target.setAttribute('aria-atomic','true');target.textContent=localizeNotice(message,typeof localStorage!=='undefined'&&localStorage.getItem('stm-lang')==='en');target.classList.toggle('stm-notification',!!message);}
