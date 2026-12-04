import test from 'node:test';import assert from 'node:assert/strict';
import {demoModel,validateDemoConfig} from '../.compiled/core/demo.js';
import {toECharts,EChartsRenderer} from '../.compiled/adapters/echarts.js';
const m=demoModel();
test('line and column mapping, second axis',()=>{const o=toECharts(m);assert.equal(o.series[0].type,'line');assert.equal(o.series[1].type,'bar');assert.equal(o.series[0].step,'end');assert.equal(o.series[1].yAxisIndex,1);assert.equal(o.yAxis[1].position,'right');});
test('preserve timestamps, nulls and source arrays',()=>{const o=toECharts(m);assert.deepEqual(o.series[0].data,m.series[0].points);o.series[0].data[0][1]=99;assert.equal(m.series[0].points[0][1],20);assert.equal(o.series[0].data[2][1],null);});
test('area and curve mapping',()=>{const o=toECharts({...m,series:[{...m.series[0],kind:'area',curve:'monotoneCubic'}]});assert.equal(o.series[0].type,'line');assert.equal(o.series[0].areaStyle.opacity,.7);assert.equal(o.series[0].smoothMonotone,'x');});
test('scatter mapping',()=>{assert.equal(toECharts({...m,series:[{...m.series[0],kind:'scatter'}]}).series[0].type,'scatter');});
test('reject missing axes and invalid values',()=>{assert.throws(()=>toECharts({...m,axes:[]}));assert.throws(()=>toECharts({...m,series:[{...m.series[0],axis:'missing'}]}));assert.throws(()=>toECharts({...m,series:[{...m.series[0],points:[[0,Infinity]]}]}));});
test('reject unsorted points, duplicate ids, invalid bounds',()=>{assert.throws(()=>toECharts({...m,series:[{...m.series[0],points:[[2,1],[1,1]]}]}));assert.throws(()=>toECharts({...m,series:[m.series[0],m.series[0]]}));assert.throws(()=>toECharts({...m,start:5,end:1}));});
test('strict demo configuration; no silent ignoring',()=>{assert.doesNotThrow(()=>validateDemoConfig({type:'custom:opencharts-card',demo:true}));for(const c of [{type:'custom:apexcharts-card',demo:true},{type:'custom:opencharts-card',series:[]},{type:'custom:opencharts-card',demo:true,apex_config:{}}])assert.throws(()=>validateDemoConfig(c));});
test('renderer lifecycle with mock engine',()=>{const calls=[];const r=new EChartsRenderer({setOption:(o,s)=>calls.push(['option',s]),resize:()=>calls.push(['resize']),dispose:()=>calls.push(['dispose'])});r.render(m);r.resize();r.dispose();r.dispose();r.resize();assert.throws(()=>r.render(m));assert.deepEqual(calls,[['option',{notMerge:true}],['resize'],['dispose']]);});

import {sanitizeTooltipHtml,tooltipResultHtml} from '../.compiled/core/tooltip-html.js';
test('custom tooltip HTML allowlist prevents active content and preserves ordinary markup',()=>{
 const input='<table><tr><td colspan="2" style="font-weight:bold; color:red;position:fixed; background-image:url(x)">A &amp; B</td></tr></table><svg><script>alert(1)</script></svg><a href="javascript:bad()">Link</a><img src=x onerror=bad()><div onpointerenter="bad()" class="safe" style="padding:4px;display:flex">OK</div>';
 const result=sanitizeTooltipHtml(input);assert.match(result,/<td colspan="2" style="font-weight:bold;color:red">A &amp; B<\/td>/);assert.match(result,/<div class="safe" style="padding:4px;display:flex">OK<\/div>/);assert.doesNotMatch(result,/<(?:svg|script|a|img)\b|onpointerenter|onerror|href=|url\(|position:fixed/);assert.equal(sanitizeTooltipHtml('<b>open<i>x</b>y'),'<b>open<i>x</i></b>y');assert.equal(sanitizeTooltipHtml('a < b & c'),'a &lt; b &amp; c');assert.equal(tooltipResultHtml(42),'42');assert.equal(tooltipResultHtml({outerHTML:'<b>x</b>'}),undefined);
});
