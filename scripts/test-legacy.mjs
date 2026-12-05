import {translationEvidence} from './translation-evidence.mjs';
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
await build({plugins:[translationEvidence('legacy')],entryPoints:['test/legacy.test.ts'],bundle:true,platform:'node',format:'cjs',outfile:'.compiled/legacy.test.cjs'});
const r=spawnSync(process.execPath,['--test','.compiled/legacy.test.cjs'],{stdio:'inherit'});
if(r.error) throw r.error;
process.exitCode=r.status??1;
