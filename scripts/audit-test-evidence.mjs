import {readFileSync,writeFileSync} from 'node:fs';
const base='.compiled/compatibility/';
const inventory=JSON.parse(readFileSync(base+'engine-options.json','utf8'));
const suites=['legacy','upstream-config','upstream-runtime'];
const evidence=suites.map(s=>({suite:s,...JSON.parse(readFileSync(base+'evidence-'+s+'.json','utf8'))}));
const rows=inventory.rows.filter(r=>!r.container).map(r=>({path:r.path,status:r.status,acceptedIn:evidence.filter(e=>e.accepted.includes(r.path)).map(e=>e.suite),rejectedIn:evidence.filter(e=>e.rejected.includes(r.path)).map(e=>e.suite)}));
const mapped=rows.filter(r=>r.status==='mapped-subset'),accepted=mapped.filter(r=>r.acceptedIn.length),missing=mapped.filter(r=>!r.acceptedIn.length);
if(!accepted.length)throw Error('Missing translation evidence');
const summary={mappedLeaves:mapped.length,observedSuccessfulTranslation:accepted.length,notObservedInSuccessfulTranslation:missing.length,meaning:'Path supplied in a config whose translator returned successfully, not per-path functional assertion, browser coverage or parity.'};
writeFileSync(base+'translation-evidence.json',JSON.stringify({summary,rows},null,2)+'\n');
console.log('TRANSLATION_EVIDENCE '+JSON.stringify(summary));

if(missing.length)throw Error('Previously observed mapped translation paths no longer exercised: '+missing.map(r=>r.path).join(', '));
// A rejected mutation is one observed negative contract, not full validation or functional parity.
function outcomes(path,kind){return Object.fromEntries(evidence.filter(e=>e.probes?.[kind]?.[path]).map(e=>[e.suite,e.probes[kind][path]]));}
const probes=inventory.rows.filter(r=>r.status==='mapped-subset'||r.container).map(r=>({path:r.path,container:r.container,invalidObject:outcomes(r.path,'invalidObject'),invalidContainerType:outcomes(r.path,'invalidContainerType'),unknownChild:outcomes(r.path,'unknownChild')}));
const leaf=probes.filter(r=>!r.container),containers=probes.filter(r=>r.container);
const count=(rows,kind)=>({observed:rows.filter(r=>Object.keys(r[kind]).length).length,rejected:rows.filter(r=>Object.values(r[kind]).length&&Object.values(r[kind]).every(v=>v==='rejected')).length,accepted:rows.filter(r=>Object.values(r[kind]).includes('accepted')).map(r=>r.path)});
const contractSummary={leafInvalidObject:count(leaf,'invalidObject'),containerInvalidType:count(containers,'invalidContainerType'),containerUnknownChild:count(containers,'unknownChild'),containerCount:containers.length,meaning:'Single or multiple actual mutations of accepted synthetic fixtures. A rejection is limited negative evidence, not full semantic compatibility.'};
writeFileSync(base+'behavior-contract-evidence.json',JSON.stringify({summary:contractSummary,rows:probes},null,2)+'\n');
console.log('BEHAVIOR_CONTRACTS '+JSON.stringify(contractSummary));
