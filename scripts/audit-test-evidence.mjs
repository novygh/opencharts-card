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
const eq=(a,b)=>JSON.stringify([...a].sort())===JSON.stringify([...b].sort());
if(contractSummary.leafInvalidObject.observed!==865||!eq(contractSummary.leafInvalidObject.accepted,['series.data.meta'])||contractSummary.containerInvalidType.observed!==190||!eq(contractSummary.containerInvalidType.accepted,['yaxis.title'])||contractSummary.containerUnknownChild.rejected!==190)throw Error('Negative contract regression; review observed exceptions explicitly');
const sensitivityRows=leaf.map(r=>({path:r.path,outcomes:outcomes(r.path,'sensitivity')}));
const sensitive=sensitivityRows.filter(r=>Object.values(r.outcomes).some(v=>v.removal==='changed'||v.alternative==='changed')),required=sensitivityRows.filter(r=>Object.values(r.outcomes).some(v=>v.removal==='required')&&!sensitive.includes(r)),unresolved=sensitivityRows.filter(r=>!sensitive.includes(r)&&!required.includes(r));
const sensitivitySummary={total:sensitivityRows.length,changed:sensitive.length,required:required.length,unchangedOrNoAlternative:unresolved.map(r=>r.path),meaning:'Observable translator output changes or removal rejection; not semantic equivalence, not proof of actual rendering.'};
writeFileSync(base+'sensitivity-evidence.json',JSON.stringify({summary:sensitivitySummary,rows:sensitivityRows},null,2)+'\n');console.log('TRANSLATION_SENSITIVITY '+JSON.stringify(sensitivitySummary));

if(unresolved.length)throw Error('Previously demonstrated translation sensitivity regressed: '+unresolved.map(r=>r.path).join(', '));

 // Keep observations beyond the pinned declaration/default inventory visible.
 // Aliases and arbitrary user metadata must not inflate the canonical denominator.
const inventoryPaths=new Set(inventory.rows.map(r=>r.path));
const explicit={
 'fill.gradient.fill':{kind:'legacy-inert',reason:'Legacy nested fixture property accepted without an independent rendering effect.'},
 'plotOptions.radialBar.dataLabels.name.formatter':{kind:'mapped-runtime',reason:'Radial name formatter accepted and translated outside the declaration/default inventory.'}
};
const observed=[...new Set(evidence.flatMap(e=>e.accepted))].filter(p=>!inventoryPaths.has(p)).sort();
const supplemental=observed.map(path=>{
 const canonical=path.startsWith('responsive.options.')?path.slice('responsive.options.'.length):null;
 const acceptedIn=evidence.filter(e=>e.accepted.includes(path)).map(e=>e.suite);
 if(canonical&&(inventoryPaths.has(canonical)||Object.hasOwn(explicit,canonical)))return {path,kind:'responsive-alias',canonical,acceptedIn};
 if(path.startsWith('series.data.meta.'))return {path,kind:'user-metadata',acceptedIn};
 return {path,...(Object.hasOwn(explicit,path)?explicit[path]:{kind:'unclassified'}),acceptedIn};
});
const supplementalSummary={observed:supplemental.length,counts:Object.fromEntries([...new Set(supplemental.map(r=>r.kind))].sort().map(k=>[k,supplemental.filter(r=>r.kind===k).length])),meaning:'Observed accepted paths outside pinned inventory; not an exhaustive documentation/runtime inventory.'};
writeFileSync(base+'supplemental-evidence.json',JSON.stringify({summary:supplementalSummary,rows:supplemental},null,2)+'\n');
console.log('SUPPLEMENTAL_EVIDENCE '+JSON.stringify(supplementalSummary));
const unknown=supplemental.filter(r=>r.kind==='unclassified'),missingExplicit=Object.keys(explicit).filter(p=>!observed.includes(p));
if(unknown.length||missingExplicit.length)throw Error('Supplemental path evidence changed: '+JSON.stringify({unknown:unknown.map(r=>r.path),missingExplicit}));
