import {readFile,readdir,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const root='dist/dev-package',files=(await readdir(root)).sort(),expected=['INSTALL-DEV.md','SHA256SUMS','THIRD-PARTY-NOTICES.txt','build-info.json','hacs.json','migrate.py','opencharts-card.js'].sort();
if(JSON.stringify(files)!==JSON.stringify(expected))throw Error('Unexpected DEV package contents');
const json=async name=>JSON.parse(await readFile(join(root,name),'utf8')),manifest=await json('hacs.json'),info=await json('build-info.json'),pkg=JSON.parse(await readFile('package.json','utf8')),sourceManifest=JSON.parse(await readFile('hacs.json','utf8'));
if(JSON.stringify(manifest)!==JSON.stringify(sourceManifest)||manifest.name!=='OpenCharts Card'||manifest.filename!=='opencharts-card.js'||manifest.hide_default_branch!==true||info.name!==pkg.name||info.version!==pkg.version||info.stability!=='development')throw Error('Invalid HACS/DEV identity');
if(!/^\d+\.\d+\.\d+-dev\.\d+$/.test(info.version))throw Error('Not a DEV version');
const sums=(await readFile(join(root,'SHA256SUMS'),'utf8')).trim().split('\n');for(const name of ['opencharts-card.js','THIRD-PARTY-NOTICES.txt']){const hash=createHash('sha256').update(await readFile(join(root,name))).digest('hex');if(info.sha256[name]!==hash||!sums.includes(hash+'  '+name))throw Error('Package checksum mismatch: '+name);}
if(sums.length!==2)throw Error('Unexpected checksum records');
for(const f of files){const s=await stat(join(root,f));if(!s.isFile()||!s.size)throw Error('Invalid package file '+f);}
console.log('DEV_PACKAGE_AUDIT '+JSON.stringify({files:files.length,manifest:manifest.filename,checksums:2,stability:info.stability,meaning:'Offline package contract only; HACS registry/install not exercised.'}));
