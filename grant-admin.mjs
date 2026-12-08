import fs from 'node:fs';import {grantSuperadmin} from './accounts.mjs';
const file='local-data.json',db=JSON.parse(fs.readFileSync(file));grantSuperadmin(db,process.argv[2]);fs.writeFileSync(file+'.tmp',JSON.stringify(db),{mode:0o600});fs.renameSync(file+'.tmp',file);console.log('Role granted. No administration panel is enabled.');
