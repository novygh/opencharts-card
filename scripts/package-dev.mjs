import {readFile,mkdir,copyFile,writeFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const pkg=JSON.parse(await readFile('package.json','utf8'));
const hacs=JSON.parse(await readFile('hacs.json','utf8'));
if(hacs.filename!==pkg.name+'.js'||hacs.hide_default_branch!==true)throw Error('Invalid DEV HACS manifest');
const root='dist/dev-package';await mkdir(root,{recursive:true});
const list=['opencharts-card.js','THIRD-PARTY-NOTICES.txt'];
const sha256={};
for(const name of list){
 const bytes=await readFile(join('dist',name));
 if(!bytes.length)throw Error('Empty distribution file '+name);
 sha256[name]=createHash('sha256').update(bytes).digest('hex');
 await copyFile(join('dist',name),join(root,name));
}
await copyFile('hacs.json',join(root,'hacs.json'));
await copyFile('docs/INSTALL-DEV.md',join(root,'INSTALL-DEV.md'));
await copyFile('tools/migrate.py',join(root,'migrate.py'));
await writeFile(join(root,'SHA256SUMS'),list.map(n=>sha256[n]+'  '+n).join('\n')+'\n');
await writeFile(join(root,'build-info.json'),JSON.stringify({name:pkg.name,version:pkg.version,commit:process.env.GITHUB_SHA??'local',stability:'development',sha256},null,2)+'\n');
console.log('DEV_PACKAGE '+JSON.stringify({version:pkg.version,commit:process.env.GITHUB_SHA??'local',bytes:(await stat(join(root,hacs.filename))).size,sha256}));
