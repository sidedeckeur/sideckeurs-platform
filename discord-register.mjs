// Run once from a private terminal after configuring the Discord application.
// POST upserts our two commands only; it does not delete unrelated commands.
import {commands} from './discord.mjs';
const {STM_DISCORD_APPLICATION_ID:id,STM_DISCORD_BOT_TOKEN:token,STM_DISCORD_TEST_GUILD:guild}=process.env;
if(!/^\d{16,22}$/.test(id||'')||!token||guild&&!/^\d{16,22}$/.test(guild))throw Error('Configure application ID, bot token and optional test guild in environment variables.');
const endpoint='https://discord.com/api/v10/applications/'+id+(guild?'/guilds/'+guild:'')+'/commands';
for(const command of commands){
 const r=await fetch(endpoint,{method:'POST',headers:{Authorization:'Bot '+token,'Content-Type':'application/json'},body:JSON.stringify(command),signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Discord rejected /'+command.name+' (HTTP '+r.status+')');
 console.log('Registered /'+command.name);
}
