import {performance} from 'node:perf_hooks';
import {writeFileSync,mkdirSync} from 'node:fs';
import {strict as assert} from 'node:assert';
import * as echarts from 'echarts';
import {toECharts} from '../.compiled/adapters/echarts.js';
const results=[],start=Date.UTC(2026,0,1),step=60000;
for(const seriesCount of [1,4])for(const count of [1000,10000]){
 const model={start,end:start+(count-1)*step,axes:[{id:'y',min:-20,max:20}],series:Array.from({length:seriesCount},(_,j)=>({id:'s'+j,name:'Series '+j,kind:'line',curve:'straight',axis:'y',points:Array.from({length:count},(_,i)=>[start+i*step,Math.sin(i/23+j)*15])}))};
 global.gc?.();const before=process.memoryUsage().heapUsed;const t=performance.now();const options=toECharts(model);const translated=performance.now();const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:1000,height:500});let svg,configured,rendered;
 try{chart.setOption(options);configured=performance.now();svg=chart.renderToSVGString();rendered=performance.now();assert.match(svg,/<svg/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
 assert.equal(chart.isDisposed(),true);global.gc?.();
 results.push({series:seriesCount,pointsPerSeries:count,totalPoints:seriesCount*count,translationMs:translated-t,setOptionMs:configured-translated,svgMs:rendered-configured,svgBytes:Buffer.byteLength(svg),heapDeltaAfterDispose:process.memoryUsage().heapUsed-before});
}
mkdirSync('.compiled/compatibility',{recursive:true});writeFileSync('.compiled/compatibility/render-benchmark.json',JSON.stringify({node:process.version,platform:process.platform,arch:process.arch,method:'single-process SVG SSR synthetic series, one run per case, no Apex or real HA comparison; heap delta is not a leak certification',results},null,2)+'\n');
console.log('RENDER_BENCHMARK '+JSON.stringify(results));
