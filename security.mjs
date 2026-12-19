import {isIP} from 'node:net';
export const staging=process.env.STM_MODE==='staging';
export const cookieFlags=()=>`HttpOnly; SameSite=Strict; Path=/${staging?'; Secure':''}`;

const mailProvider = () => process.env.STM_MAIL_PROVIDER || 'resend';

export function startupCheck() {
  if (!['local', 'staging'].includes(process.env.STM_MODE || 'local'))
    throw Error('Public deployment disabled pending hosting audit');

  if (staging) {
    const provider = mailProvider();

    const configured = provider === 'brevo'
      ? Boolean(process.env.BREVO_API_KEY && process.env.BREVO_MAIL_FROM)
      : provider === 'resend'
        ? Boolean(process.env.RESEND_API_KEY && process.env.STM_MAIL_FROM)
        : false;

    if (!/^https:\/\/[^/]+$/.test(process.env.STM_ORIGIN || '') || !configured)
      throw Error('Staging requires HTTPS origin and mail configuration');
  }
}

export async function sendCode(mail, purpose, raw) {
  if (!staging) {
    console.log(`[LOCAL MAIL ONLY] ${purpose} ${mail}: ${raw}`);
    return;
  }

  const subject = 'Sideckeurs - ' + purpose;
  const text = `Code: ${raw}\nExpires in 30 minutes. Ignore if not requested.`;

  let url, headers, body;

  if (mailProvider() === 'brevo') {
    url = 'https://api.brevo.com/v3/smtp/email';
    headers = {
      'api-key': process.env.BREVO_API_KEY,
      'Content-Type': 'application/json'
    };
    body = {
      sender: {
        name: process.env.BREVO_MAIL_NAME || 'Sideckeurs',
        email: process.env.BREVO_MAIL_FROM
      },
      to: [{email: mail}],
      subject,
      textContent: text
    };
  } else {
    url = 'https://api.resend.com/emails';
    headers = {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json'
    };
    body = {
      from: process.env.STM_MAIL_FROM,
      to: [mail],
      subject,
      text
    };
  }

  const r = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000)
  });

  if (!r.ok) throw Error('Mail delivery unavailable');
}
export function limiter(max,windowMs,capacity=10000){const map=new Map();return (key,now=Date.now())=>{let e=map.get(key);if(!e||e.until<=now){if(map.size>=capacity){for(const [k,v] of map)if(v.until<=now)map.delete(k);if(map.size>=capacity)return false;}e={n:0,until:now+windowMs};map.set(key,e);}return ++e.n<=max;};}

const candidateCSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src https://www.youtube-nocookie.com https://player.twitch.tv",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'"
].join('; ');

export function headers(res){
if(process.env.STM_CSP_REPORT_ONLY==='1'){
  res.setHeader(
    'Content-Security-Policy-Report-Only',
    candidateCSP
  );
}
for(const [k,v] of Object.entries({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'SAMEORIGIN','Permissions-Policy':'camera=(), microphone=(), geolocation=()','Content-Security-Policy':process.env.STM_CSP_ENFORCE==='1'?candidateCSP:"object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'"}))res.setHeader(k,v);if(staging)res.setHeader('Strict-Transport-Security','max-age=31536000');}

export function exportAccount(db,a){const p=structuredClone(db._profiles[a.profile]);delete p.key;p.events=(p.events||[]).map(({key,...e})=>e);delete p.wishShare;const b=structuredClone(db._broadcast?.[a.profile]||{});delete b.links;return {account:{
  id:a.id,
  email:a.email,
  verified:a.verified,
  legal:structuredClone(a.legal??null)
},profile:p,cardLoans:Object.values(db._cardLoans||{}).filter(l=>l.lender===a.id||l.borrower===a.id).map(({requestId,...l})=>structuredClone(l)),duel:structuredClone(db._duels?.[a.profile]?.state||null),broadcast:b};}
export function deleteAccount(db,a){const p=db._profiles[a.profile];if((p.events||[]).some(l=>db[l.event]?.key===l.key))throw Error('Delete owned tournaments before deleting account');for(const l of p.events||[]){const player=db[l.event]?.players?.find(x=>x.key===l.key);if(player){player.key=crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','').slice(0,16);player.name='Deleted player';player.deck='';player.list='';delete player.deckSnapshot;}}for(const q of Object.values(db._profiles)){if(!q.community)continue;q.community.friends=(q.community.friends||[]).filter(x=>x!==a.id);q.community.requests=(q.community.requests||[]).filter(x=>x.from!==a.id);}for(const [k,s] of Object.entries(db._sessions||{}))if(s.id===a.id)delete db._sessions[k];for(const k of ['_profiles','_duels','_broadcast'])if(db[k])delete db[k][a.profile];for(const [id,l] of Object.entries(db._cardLoans||{})){if(l.lender===a.id)delete db._cardLoans[id];else if(l.borrower===a.id){l.borrower=null;if(l.createdBy===a.id)l.createdBy=null;if(l.updatedBy===a.id)l.updatedBy=null;l.rev++;l.updated=Date.now();}}delete db._accounts[a.id];}
// Validate actual file headers for uploaded inline media, not just declared MIME.
export function validateMedia(value){const stack=[value];while(stack.length){const x=stack.pop();if(x&&typeof x==='object'){stack.push(...Object.values(x));continue;}if(typeof x!=='string'||!x.startsWith('data:'))continue;const m=x.match(/^data:(image\/(?:png|jpeg|webp)|audio\/(?:mpeg|mp3|wav|x-wav|ogg|webm));base64,([A-Za-z0-9+/]+={0,2})$/);if(!m)throw Error('Invalid media data');const b=Buffer.from(m[2],'base64'),type=m[1],str=(a,z)=>b.subarray(a,z).toString('ascii');let valid=type==='image/png'?b.subarray(0,8).equals(Buffer.from('89504e470d0a1a0a','hex')):type==='image/jpeg'?b[0]===255&&b[1]===216&&b[2]===255:type==='image/webp'?str(0,4)==='RIFF'&&str(8,12)==='WEBP':type.endsWith('wav')?str(0,4)==='RIFF'&&str(8,12)==='WAVE':type==='audio/ogg'?str(0,4)==='OggS':type==='audio/webm'?b.subarray(0,4).equals(Buffer.from('1a45dfa3','hex')):str(0,3)==='ID3'||(b[0]===255&&(b[1]&224)===224);if(!valid)throw Error('Invalid media signature');}}

export function clientIP(req) {
  const peer = req.socket.remoteAddress || 'local';

  const loopback = [
    '127.0.0.1',
    '::1',
    '::ffff:127.0.0.1'
  ].includes(peer);

  if (staging && loopback) {
    const ip = req.headers['x-sideckeurs-client-ip'];
    if (typeof ip === 'string' && isIP(ip)) return ip;
  }

  return peer;
}

export function createMailGuard() {
  let recent = [];

  return (db, save, mail, ip, now = Date.now()) => {
    const hour = 3600000;
    const day = 86400000;

    recent = recent.filter(x => x.at > now - hour);

    const history = db._mailQuota ?? [];

    if (!Array.isArray(history) ||
        history.some(t => !Number.isFinite(t))) {
      throw Error('Invalid mail quota state');
    }

    const daily = history.filter(t => t > now - day);

    if (daily.length >= 250) return false;

    const byMail = recent.filter(x => x.mail === mail);
    const byIP = recent.filter(x => x.ip === ip);

    if (byMail.some(x => x.at > now - 60000))
      return false;

    if (byMail.length >= 5) return false;
    if (byIP.length >= 15) return false;

    db._mailQuota = [...daily, now];
    save();

    recent.push({mail, ip, at: now});

    return true;
  };
}
