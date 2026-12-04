import test from 'node:test';import assert from 'node:assert/strict';import * as echarts from 'echarts';
import {demoModel} from '../.compiled/core/demo.js';import {toECharts} from '../.compiled/adapters/echarts.js';
test('real ECharts SVG SSR smoke test',()=>{const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(demoModel()));const svg=chart.renderToSVGString();assert.match(svg,/<svg/);assert.match(svg,/Demo temperature/);assert.match(svg,/Demo power/);assert.match(svg,/<path/);}finally{chart.dispose();}});

test('real SVG rendering preserves default geometry when optional styles are absent',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const options=toECharts(demoModel());assert.equal(Object.hasOwn(options.xAxis.axisTick,'length'),false);assert.equal(Object.hasOwn(options.xAxis.axisLine.lineStyle,'width'),false);chart.setOption(options);const svg=chart.renderToSVGString();assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
});
