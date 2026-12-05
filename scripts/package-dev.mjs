import {readFile,mkdir,copyFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const pkg=JSON.parse(await readFile('package.json','utf8'));
const hacs=JSON.parse(await readFile('hacs.json','utf8'));
if(hacs.filename!==pkg.name+'.js'||hacs.hide_default_branch!==true)throw Error('Invalid DEV HACS manifest');
const root='dist/dev-package';await mkdir(root,{recursive:true});
const sources={'opencharts-card.js':'dist/opencharts-card.js','THIRD-PARTY-NOTICES.txt':'dist/THIRD-PARTY-NOTICES.txt','hacs.json':'hacs.json','INSTALL-DEV.md':'docs/INSTALL-DEV.md','migrate.py':'tools/migrate.py'};
const sha256={};
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
for(const [name,source] of Object.entries(sources)){
 const bytes=await readFile(source);
 if(!bytes.length)throw Error('Empty distribution file '+name);
 sha256[name]=hash(bytes);
 await copyFile(source,join(root,name));
}
const info=JSON.stringify({name:pkg.name,version:pkg.version,commit:process.env.GITHUB_SHA??'local',stability:'development',sha256},null,2)+'\n';
await writeFile(join(root,'build-info.json'),info);
// Include every delivered file except the checksum list itself. Do not make
// the build-info manifest self-referential.
const sums={...sha256,'build-info.json':hash(info)};
await writeFile(join(root,'SHA256SUMS'),Object.keys(sums).sort().map(n=>sums[n]+'  '+n).join('\n')+'\n');
console.log('DEV_PACKAGE '+JSON.stringify({version:pkg.version,commit:process.env.GITHUB_SHA??'local',bytes:(await stat(join(root,hacs.filename))).size,sha256,checksums:Object.keys(sums).length}));
