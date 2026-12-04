import test from 'node:test';import assert from 'node:assert/strict';import * as echarts from 'echarts';
import {demoModel} from '../.compiled/core/demo.js';import {toECharts} from '../.compiled/adapters/echarts.js';
test('real ECharts SVG SSR smoke test',()=>{const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(demoModel()));const svg=chart.renderToSVGString();assert.match(svg,/<svg/);assert.match(svg,/Demo temperature/);assert.match(svg,/Demo power/);assert.match(svg,/<path/);}finally{chart.dispose();}});
