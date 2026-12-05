// Read-only API surface inventory. Does not import, execute or distribute ApexCharts.
import ts from 'typescript';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const pin={commit:'4e9289cad269ac7a99a7615cb3790d0e15888e27',types:'dba9850dfd3e4613a0fe545eab97ae67eb0a504a',defaults:'c2f340209327b0b1ffdbba39e02b36555cc71d29'};
function load(path,sha,kind){
 const b=readFileSync(path),actual=createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
 if(actual!==sha)throw Error('Pinned reference integrity mismatch: '+path+' '+actual);
 return ts.createSourceFile(path,b.toString('utf8'),ts.ScriptTarget.Latest,true,kind);
}
const types=load('.compiled/reference/apexcharts.d.ts',pin.types,ts.ScriptKind.TS);
const defaults=load('.compiled/reference/Options.js',pin.defaults,ts.ScriptKind.JS);
const rows=new Map(),decls=new Map(),members=new Map();
function name(n){return n&&(ts.isIdentifier(n)||ts.isStringLiteral(n)||ts.isNumericLiteral(n))?n.text:undefined;}
function record(path,source,kind){
 if(!path)return;
 const row=rows.get(path)??{path,sources:new Set(),kinds:new Set()};
 row.sources.add(source);row.kinds.add(kind);rows.set(path,row);
}
function find(n){if(ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n))decls.set(n.name.text,n);ts.forEachChild(n,find);}
find(types);
const root=decls.get('ApexOptions');if(!root||!ts.isInterfaceDeclaration(root))throw Error('Missing ApexOptions interface');
function walkMembers(nodes,p,ancestors){
 for(const n of nodes){
  const k=name(n.name);if(k===undefined)continue;const path=p?p+'.'+k:k;
  if(ts.isMethodSignature(n)){record(path,'types','callback');continue;}
  if(ts.isPropertySignature(n)){record(path,'types','property');walkType(n.type,path,ancestors);}
 }
}
function walkType(n,p,ancestors){
 if(!n)return;
 if(ts.isTypeLiteralNode(n)){walkMembers(n.members,p,ancestors);return;}
 if(ts.isArrayTypeNode(n)){walkType(n.elementType,p,ancestors);return;}
 if(ts.isParenthesizedTypeNode(n)){walkType(n.type,p,ancestors);return;}
 if(ts.isUnionTypeNode(n)||ts.isIntersectionTypeNode(n)){for(const x of n.types)walkType(x,p,ancestors);return;}
 if(ts.isFunctionTypeNode(n)){record(p,'types','callback');return;}
 if(n.kind===ts.SyntaxKind.AnyKeyword||n.kind===ts.SyntaxKind.UnknownKeyword){record(p,'types','opaque');return;}
 if(ts.isTypeReferenceNode(n)){
  const ref=n.typeName.getText(types);
  if(ref==='Array'||ref==='ReadonlyArray'){for(const t of n.typeArguments??[])walkType(t,p,ancestors);return;}
  if(ref==='Function'){record(p,'types','callback');return;}
  const d=decls.get(ref);if(!d){record(p,'types','external-type');return;}
  if(ancestors.has(ref)){record(p,'types','recursive-type');return;}
  const next=new Set([...ancestors,ref]);if(ts.isTypeAliasDeclaration(d))walkType(d.type,p,next);else walkMembers(d.members,p,next);
 }
}
walkMembers(root.members,'',new Set(['ApexOptions']));
// Independent semantic traversal of the declaration file, not the syntactic alias map.
const program=ts.createProgram([types.fileName],{strictNullChecks:true,skipLibCheck:true,noEmit:true,target:ts.ScriptTarget.ESNext});
const checker=program.getTypeChecker(),semanticSource=program.getSourceFile(types.fileName);
let semanticRoot;function findRoot(n){if(ts.isInterfaceDeclaration(n)&&n.name.text==='ApexOptions')semanticRoot=n;ts.forEachChild(n,findRoot);}findRoot(semanticSource);
if(!semanticRoot)throw Error('Missing semantic ApexOptions root');
const semantic=new Set();
function inspectType(t,p,ancestors=new Set()){
 if(!t||ancestors.has(t)||t.flags&(ts.TypeFlags.Any|ts.TypeFlags.Unknown|ts.TypeFlags.Never))return;
 const next=new Set([...ancestors,t]);
 if(t.isUnionOrIntersection()){for(const part of t.types)inspectType(part,p,next);return;}
 if(checker.isArrayType(t)||checker.isTupleType(t)){for(const part of checker.getTypeArguments(t))inspectType(part,p,next);return;}
 if(!(t.flags&ts.TypeFlags.Object)||t.getCallSignatures().length)return;
 for(const prop of checker.getPropertiesOfType(t)){
  const decl=prop.declarations?.find(d=>d.getSourceFile()===semanticSource);if(!decl)continue;
  const path=p?p+'.'+prop.name:prop.name;semantic.add(path);inspectType(checker.getTypeOfSymbolAtLocation(prop,decl),path,next);
 }
}
inspectType(checker.getTypeAtLocation(semanticRoot),'');
const syntaxTyped=new Set([...rows].filter(([,r])=>r.sources.has('types')).map(([p])=>p));
const independent={semanticPaths:semantic.size,syntacticPaths:syntaxTyped.size,semanticOnly:[...semantic].filter(p=>!syntaxTyped.has(p)).sort(),syntaxOnly:[...syntaxTyped].filter(p=>!semantic.has(p)).sort()};
console.log('ENGINE_DECLARATION_CROSSCHECK '+JSON.stringify(independent));
if(independent.semanticOnly.length||independent.syntaxOnly.length)throw Error('Independent declaration traversal differs; investigate without silently changing classification');
let rootDefaults;
function collect(n){
 if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isPropertyAccessExpression(n.left)&&n.left.expression.kind===ts.SyntaxKind.ThisKeyword&&ts.isObjectLiteralExpression(n.right))members.set(n.left.name.text,n.right);
 if(ts.isMethodDeclaration(n)&&name(n.name)==='init'&&n.body){const ret=n.body.statements.find(ts.isReturnStatement);if(ret&&ret.expression&&ts.isObjectLiteralExpression(ret.expression))rootDefaults=ret.expression;}
 ts.forEachChild(n,collect);
}
collect(defaults);if(!rootDefaults)throw Error('Missing default option object');
function walkValue(n,p,seen){
 if(ts.isObjectLiteralExpression(n)){for(const prop of n.properties){if(!ts.isPropertyAssignment(prop))continue;const k=name(prop.name);if(k===undefined)continue;const path=p?p+'.'+k:k;record(path,'defaults','property');walkValue(prop.initializer,path,seen);}return;}
 if(ts.isArrayLiteralExpression(n)){for(const e of n.elements)walkValue(e,p,seen);return;}
 if(ts.isPropertyAccessExpression(n)&&n.expression.kind===ts.SyntaxKind.ThisKeyword){const k=n.name.text;if(members.has(k)&&!seen.has(k))walkValue(members.get(k),p,new Set([...seen,k]));}
}
walkValue(rootDefaults,'',new Set());
const statusText=readFileSync('docs/engine-option-status.json','utf8');
// JSON.parse alone silently discards duplicate object keys. Check the original syntax tree first.
const statusAst=ts.parseJsonText('status.json',statusText);function checkKeys(n){if(ts.isObjectLiteralExpression(n)){const seen=new Set();for(const prop of n.properties){if(!ts.isPropertyAssignment(prop))throw Error('Invalid status property');const k=name(prop.name);if(k===undefined||seen.has(k))throw Error('Duplicate or invalid status object key: '+k);seen.add(k);}}ts.forEachChild(n,checkKeys);}checkKeys(statusAst);
const status=JSON.parse(statusText);if(status.schemaVersion!==1||!Array.isArray(status.mappedSubset)||status.mappedSubset.some(k=>typeof k!=='string'||!k)||!status.reviewedLimitations||Array.isArray(status.reviewedLimitations)||typeof status.reviewedLimitations!=='object'||Object.values(status.reviewedLimitations).some(v=>typeof v!=='string'||!v.trim()))throw Error('Invalid status schema');
const mapped=new Set(status.mappedSubset),reviewed=status.reviewedLimitations;
if(mapped.size!==status.mappedSubset.length)throw Error('Duplicate mapped status key');
const paths=[...rows.keys()].sort(),pathSet=new Set(paths);
for(const k of [...mapped,...Object.keys(reviewed)])if(!pathSet.has(k))throw Error('Status references unknown pinned API path: '+k);
for(const k of mapped)if(Object.hasOwn(reviewed,k))throw Error('Conflicting status: '+k);
const report=paths.map(path=>{
 const r=rows.get(path),container=paths.some(p=>p.startsWith(path+'.'));
 return {path,sources:[...r.sources].sort(),kinds:[...r.kinds].sort(),container,status:mapped.has(path)?'mapped-subset':Object.hasOwn(reviewed,path)?'reviewed-limitation':container?'container-unreviewed':'pending',...(Object.hasOwn(reviewed,path)?{reason:reviewed[path]}:{})};
});
for(const p of ['chart.events.mounted','yaxis.seriesName','annotations.points.marker.size','stroke.dashArray','plotOptions.radialBar','responsive.options','tooltip.custom'])if(!pathSet.has(p))throw Error('Inventory missed expected nested path: '+p);
if(paths.length<350)throw Error('Suspiciously short inventory: '+paths.length);
const counts={};for(const row of report)counts[row.status]=(counts[row.status]??0)+1;
const leaves=report.filter(r=>!r.container),leafCounts={};for(const r of leaves)leafCounts[r.status]=(leafCounts[r.status]??0)+1;
const containers=report.filter(r=>r.container),containerCounts={};for(const r of containers)containerCounts[r.status]=(containerCounts[r.status]??0)+1;
if(paths.length!==1061||leaves.length!==871||containers.length!==190)throw Error('Pinned inventory drift; independently review extraction before updating expected counts');
if(leafCounts.pending||leafCounts['container-unreviewed']||Object.values(leafCounts).reduce((a,b)=>a+b,0)!==leaves.length||Object.values(containerCounts).reduce((a,b)=>a+b,0)!==containers.length)throw Error('Incomplete or inconsistent inventory classification');
if((leafCounts['mapped-subset']??0)+(leafCounts['reviewed-limitation']??0)!==leaves.length)throw Error('Leaf statuses must be exhaustive and disjoint');
mkdirSync('.compiled/compatibility',{recursive:true});
writeFileSync('.compiled/compatibility/engine-options.json',JSON.stringify({pin,independent,counts,leafCounts,containerCounts,rows:report},null,2)+'\n');
writeFileSync('.compiled/compatibility/engine-options.md',['# ApexCharts 5.3.3 API inventory','', 'Public declaration keys and default configuration keys only; no source code or default values are redistributed. Mapped-subset is not parity. Arrays share a path with their items. Opaque/callback/recursive entries need further review.','',...Object.entries(counts).map(([k,v])=>'- '+k+': '+v),'','| Path | Reference | Status |','|---|---|---|',...report.map(r=>'| '+r.path+' | '+r.sources.join(', ')+' | '+r.status+' |')].join('\n')+'\n');
console.log('ENGINE_INVENTORY '+JSON.stringify({paths:paths.length,leaves:leaves.length,containers:containers.length,counts,leafCounts,containerCounts,pin}));

 // Secondary, bounded syntax audit of chart-specific defaults and direct
 // assignments during config normalization. Only property names are emitted.
const runtimePins={Defaults:'d5a0158776963d8de83420a24bfd0d0df7968e67',Config:'efc4b91d364562bbdb7862182e3317660106c829'};
const chartDefaults=load('.compiled/reference/Defaults.js',runtimePins.Defaults,ts.ScriptKind.JS);
const chartConfig=load('.compiled/reference/Config.js',runtimePins.Config,ts.ScriptKind.JS);
const runtimeRows=new Map(),overrideMethods=new Set();
function observeRuntime(path,source){
 if(!path)return;
 const e=runtimeRows.get(path)??new Set();e.add(source);runtimeRows.set(path,e);
}
function visitLiteral(n,p,source){
 if(ts.isObjectLiteralExpression(n))for(const prop of n.properties){
  if(!ts.isPropertyAssignment(prop))continue;
  const k=name(prop.name);if(k===undefined)continue;
  const path=p?p+'.'+k:k;observeRuntime(path,source);visitLiteral(prop.initializer,path,source);
 }
 else if(ts.isArrayLiteralExpression(n))for(const item of n.elements)visitLiteral(item,p,source);
}
function findOverrides(n){
 if(ts.isClassDeclaration(n)&&n.name?.text==='Defaults')for(const method of n.members){
  if(!ts.isMethodDeclaration(method)||!method.body)continue;
  const methodName=name(method.name);
  for(const statement of method.body.statements){
   if(ts.isReturnStatement(statement)&&statement.expression&&ts.isObjectLiteralExpression(statement.expression)){
    overrideMethods.add(methodName);visitLiteral(statement.expression,'','Defaults.'+methodName);
   }
   if(ts.isVariableStatement(statement)&&(methodName==='brush'||methodName==='sparkline'))for(const decl of statement.declarationList.declarations){
    if(ts.isIdentifier(decl.name)&&decl.name.text==='ret'&&decl.initializer&&ts.isObjectLiteralExpression(decl.initializer)){
     overrideMethods.add(methodName);visitLiteral(decl.initializer,'','Defaults.'+methodName);
    }
   }
  }
 }
 ts.forEachChild(n,findOverrides);
}
findOverrides(chartDefaults);
const expectedOverrides=['area','bar','boxPlot','brush','bubble','candlestick','donut','funnel','heatmap','line','pie','polarArea','radar','radialBar','rangeArea','rangeBar','scatter','slope','sparkline','stackedBars','treemap'];
if(JSON.stringify([...overrideMethods].sort())!==JSON.stringify(expectedOverrides.sort()))throw Error('Chart-default method extraction changed: '+JSON.stringify([...overrideMethods].sort()));
function assignmentPath(n){
 if(ts.isIdentifier(n))return [n.text];
 if(n.kind===ts.SyntaxKind.ThisKeyword)return ['this'];
 if(ts.isPropertyAccessExpression(n)){const prefix=assignmentPath(n.expression);return prefix&&[...prefix,n.name.text];}
 if(ts.isElementAccessExpression(n)&&n.argumentExpression&&ts.isNumericLiteral(n.argumentExpression))return assignmentPath(n.expression);
}
function scanAssignments(n,file){
 if(ts.isBinaryExpression(n)&&n.operatorToken.kind===ts.SyntaxKind.EqualsToken){
  const chain=assignmentPath(n.left);
  if(chain){
   const start=chain[0]==='opts'||chain[0]==='config'?1:chain[0]==='this'&&chain[1]==='opts'||chain[0]==='w'&&chain[1]==='config'?2:0;
   if(start&&chain.length>start){
    const path=chain.slice(start).join('.');
    observeRuntime(path,file+'.assignment');
    visitLiteral(n.right,path,file+'.assignment');
   }
  }
 }
 ts.forEachChild(n,child=>scanAssignments(child,file));
}
scanAssignments(chartDefaults,'Defaults');scanAssignments(chartConfig,'Config');
const reviewedRuntime={
 'fill.gradient.inverse':{classification:'reviewed-default-only',reason:'Present in Defaults.bubble, absent from the pinned public declaration and initial option union; the pinned Fill module reads inverseColors. No independent public rendering contract established; not mapped or treated as a supported alias.'}
};
const runtimeOnly=[...runtimeRows].sort(([a],[b])=>a.localeCompare(b)).map(([path,sources])=>({path,sources:[...sources].sort(),...(pathSet.has(path)?{classification:'canonical'}:Object.hasOwn(reviewedRuntime,path)?reviewedRuntime[path]:{classification:'review-candidate'})}));
const runtimeSummary={overrideMethods:[...overrideMethods].sort(),paths:runtimeOnly.length,canonical:runtimeOnly.filter(r=>r.classification==='canonical').length,reviewedDefaultOnly:runtimeOnly.filter(r=>r.classification==='reviewed-default-only').map(r=>r.path),reviewCandidates:runtimeOnly.filter(r=>r.classification==='review-candidate').map(r=>r.path),meaning:'Bounded static chart-default object and direct assignment path scan; no runtime execution, no full default value or dynamic-path analysis.'};
writeFileSync('.compiled/compatibility/engine-runtime-paths.json',JSON.stringify({pin:pin.commit,blobPins:runtimePins,summary:runtimeSummary,rows:runtimeOnly},null,2)+'\n');
console.log('ENGINE_RUNTIME_PATHS '+JSON.stringify(runtimeSummary));
const reviewedPaths=runtimeOnly.filter(r=>r.classification==='reviewed-default-only').map(r=>r.path);
if(runtimeSummary.reviewCandidates.length||Object.keys(reviewedRuntime).some(p=>!reviewedPaths.includes(p)))throw Error('Runtime-only path evidence changed: '+JSON.stringify({unknown:runtimeSummary.reviewCandidates,reviewedPaths}));

if(process.argv.includes('--require-parity'))throw Error('Full parity is not certified. Every mapped subset, pending option and reviewed limitation must be resolved and independently verified before this gate can be enabled.');
