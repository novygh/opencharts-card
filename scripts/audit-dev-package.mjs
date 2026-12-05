import {readFile,readdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const root='dist/dev-package',files=(await readdir(root)).sort(),expected=['INSTALL-DEV.md','SHA256SUMS','THIRD-PARTY-NOTICES.txt','build-info.json','hacs.json','migrate.py','opencharts-card.js'].sort();
if(JSON.stringify(files)!==JSON.stringify(expected))throw Error('Unexpected DEV package contents');
const json=async name=>JSON.parse(await readFile(join(root,name),'utf8')),manifest=await json('hacs.json'),info=await json('build-info.json'),pkg=JSON.parse(await readFile('package.json','utf8')),sourceManifest=JSON.parse(await readFile('hacs.json','utf8'));
if(JSON.stringify(manifest)!==JSON.stringify(sourceManifest)||manifest.name!=='OpenCharts Card'||manifest.filename!=='opencharts-card.js'||manifest.hide_default_branch!==true||info.name!==pkg.name||info.version!==pkg.version||info.stability!=='development'||info.commit!==(process.env.GITHUB_SHA??'local'))throw Error('Invalid HACS/DEV identity');
if(!/^\d+\.\d+\.\d+-dev\.\d+$/.test(info.version))throw Error('Not a DEV version');
const sources={'opencharts-card.js':'dist/opencharts-card.js','THIRD-PARTY-NOTICES.txt':'dist/THIRD-PARTY-NOTICES.txt','hacs.json':'hacs.json','INSTALL-DEV.md':'docs/INSTALL-DEV.md','migrate.py':'tools/migrate.py'};
const payload=Object.keys(sources).sort(),hash=bytes=>createHash('sha256').update(bytes).digest('hex');
if(JSON.stringify(Object.keys(info.sha256??{}).sort())!==JSON.stringify(payload))throw Error('Unexpected manifest checksum records');
const sums=[];
for(const name of [...payload,'build-info.json'].sort()){
 const bytes=await readFile(join(root,name)),digest=hash(bytes);
 if(name!=='build-info.json'&&(info.sha256[name]!==digest||!bytes.equals(await readFile(sources[name]))))throw Error('Package payload mismatch: '+name);
 sums.push(digest+'  '+name);
}
if(await readFile(join(root,'SHA256SUMS'),'utf8')!==sums.join('\n')+'\n')throw Error('Package checksum list mismatch');
for(const f of files){const s=await stat(join(root,f));if(!s.isFile()||!s.size)throw Error('Invalid package file '+f);}
console.log('DEV_PACKAGE_AUDIT '+JSON.stringify({files:files.length,manifest:manifest.filename,checksums:sums.length,sourcePayloads:payload.length,stability:info.stability,meaning:'Offline package contract only; HACS registry/install not exercised.'}));
