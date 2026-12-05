import test from 'node:test';import assert from 'node:assert/strict';import * as echarts from 'echarts';
import {demoModel} from '../.compiled/core/demo.js';import {toECharts} from '../.compiled/adapters/echarts.js';
test('real ECharts SVG SSR smoke test',()=>{const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(demoModel()));const svg=chart.renderToSVGString();assert.match(svg,/<svg/);assert.match(svg,/Demo temperature/);assert.match(svg,/Demo power/);assert.match(svg,/<path/);}finally{chart.dispose();}});

test('real SVG rendering preserves default geometry when optional styles are absent',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const options=toECharts(demoModel());assert.equal(Object.hasOwn(options.xAxis.axisTick,'length'),false);assert.equal(Object.hasOwn(options.xAxis.axisLine.lineStyle,'width'),false);chart.setOption(options);const svg=chart.renderToSVGString();assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
});

test('real SVG renders advanced circular and radial layouts without invalid geometry',()=>{
 for(const chartKind of ['donut','radialBar']){
  const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:600,height:400});
  try{const base=demoModel(),m={...base,chartKind,series:base.series.map((s,i)=>({...s,scalar:i+5,points:[]})),presentation:chartKind==='donut'?{pie:{startAngle:-90,endAngle:90,scale:0.8,hole:0.5,minLabelAngle:10,offsetX:10}}:{radial:{startAngle:-90,endAngle:90,hole:0.5,inverseOrder:true,track:{strokeRatio:0.8,margin:4,background:'#aaaaaa',opacity:0.5}}}};
   chart.setOption(toECharts(m,undefined,{width:600,height:400}));const svg=chart.renderToSVGString();assert.match(svg,/<path/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);
  }finally{chart.dispose();}
 }
});

test('real SVG displays explicit chart title and subtitle',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const m={...demoModel(),presentation:{title:{text:'Independent title',align:'center'},subtitle:{text:'Independent subtitle'}}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/Independent title/);assert.match(svg,/Independent subtitle/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
});

test('real SVG renders native patterned fills and custom marker symbols',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,series:base.series.map((s,i)=>({...s,kind:i?'column':'area'})),presentation:{fill:{pattern:{style:['slantedLines','squares'],width:8,height:8,strokeWidth:2}}}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<pattern/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
});

test('real SVG renders transposed horizontal time columns',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,series:base.series.map(s=>({...s,kind:'column'})),presentation:{bar:{horizontal:true,height:'50%'}}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<path/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
});

test('real SVG renders donut center summary and background',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,chartKind:'donut',series:base.series.map((s,i)=>({...s,scalar:i+5,points:[]})),presentation:{pie:{hole:0.6,holeBackground:'#eeeeee',labels:{show:true,total:{show:true,label:'Center summary'}}}}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/Center summary/);assert.match(svg,/>11</);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}
 finally{chart.dispose();}
});

test('real ECharts y/xy zoom and x auto-scale update coordinate bounds',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),t=base.start,h=3600000,series=[{...base.series[0],axis:'value',points:[[t,100],[t+h,10],[t+2*h,20],[t+3*h,30],[t+4*h,40],[t+5*h,90]]}],m={...base,axes:[{id:'value'}],series,presentation:{zoom:{enabled:true,pan:true,slider:false,axisType:'x',autoScaleY:true}}};
 chart.setOption(toECharts(m));chart.dispatchAction({type:'dataZoom',start:20,end:60});const extent=chart.getModel().getComponent('yAxis',0).axis.scale.getExtent();assert.equal(extent[0],10);assert.equal(extent[1],30);
 chart.setOption(toECharts({...m,axes:[{id:'value',min:0,max:100}],presentation:{zoom:{enabled:true,pan:true,slider:false,axisType:'xy'}}}),{notMerge:true});
 chart.dispatchAction({type:'dataZoom',batch:[{dataZoomId:'opencharts-zoom-x',start:20,end:60},{dataZoomId:'opencharts-zoom-y',start:25,end:75}]});assert.deepEqual(chart.getModel().getComponent('yAxis',0).axis.scale.getExtent(),[25,75]);const svg=chart.renderToSVGString();assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);
 }finally{chart.dispose();}
});

test('real ECharts initializes native brush and emits a selected coordinate range',async()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,axes:[{id:'temperature'}],series:[base.series[0]],presentation:{selection:{enabled:true,axisType:'x'},zoom:{enabled:true,pan:true,slider:false,area:{fill:'#00ff00',fillOpacity:0.2}}}};
 chart.setOption(toECharts(m));let event;chart.on('brushEnd',e=>event=e);const range=[base.start+3600000,base.start+7200000];chart.dispatchAction({type:'brushEnd',areas:[{brushType:'lineX',coordRange:range}]});assert.deepEqual(event.areas[0].coordRange,range);assert.match(chart.renderToSVGString(),/<svg/);
 }finally{chart.dispose();}
});

test('real SVG renders shadows and sparkline without non-finite geometry',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,presentation:{sparkline:true,shadow:{enabled:true,blur:4,color:'#000',opacity:0.5},dataLabels:{enabled:true,colors:['#f00','#0f0'],shadow:{enabled:true,blur:2},background:{enabled:true,fill:'#fff',opacity:0.5}}}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<filter/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);assert.doesNotMatch(svg,/Demo temperature/);}
 finally{chart.dispose();}
});

test('real SVG supports Y-bound callbacks and separated same-side value axes',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,axes:base.axes.map((a,i)=>({...a,opposite:false,min:undefined,max:undefined,minFormatter:i===0?v=>v-2:undefined,maxFormatter:i===0?v=>v+2:undefined}))};chart.setOption(toECharts(m));const opts=chart.getOption();assert.ok(opts.yAxis[1].offset>0);const extent=chart.getModel().getComponent('yAxis',0).axis.scale.getExtent();assert.ok(extent[0]<=Math.min(...m.series[0].points.flatMap(p=>p[1]===null?[]:[p[1]]))-2);assert.match(chart.renderToSVGString(),/<svg/);}
 finally{chart.dispose();}
});

test('real SVG displays free text and per-series legend color markers',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,presentation:{freeText:[{x:200,y:80,text:'Independent annotation',color:'#112233'}],legend:{labelColors:['#123456','#654321'],markerColors:['#ff0000','#00ff00']}}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/Independent annotation/);assert.match(svg,/Demo temperature/);assert.match(svg,/Demo power/);assert.match(svg,/#ff0000/i);}
 finally{chart.dispose();}
});

test('real ECharts percent stack occupies the 0 to 100 value axis',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),t=base.start,m={...base,axes:[{id:'a'}],series:[{...base.series[0],kind:'column',axis:'a',stack:'s',points:[[t,2],[t+3600000,4]]},{...base.series[1],axis:'a',stack:'s',points:[[t,6],[t+3600000,4]]}],presentation:{stacking:{enabled:true,type:'100%'}}};
 chart.setOption(toECharts(m));assert.deepEqual(chart.getModel().getComponent('yAxis',0).axis.scale.getExtent(),[0,100]);assert.equal(chart.getOption().series[0].data[0][1],25);assert.match(chart.renderToSVGString(),/<svg/);}
 finally{chart.dispose();}
});

test('real SVG renders split forecast and styled stack total without nonfinite paths',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),m={...base,presentation:{forecast:{count:2,opacity:0.3,dash:5,width:2}}};chart.setOption(toECharts(m));let svg=chart.renderToSVGString();assert.match(svg,/stroke-dasharray="5,5"/);assert.match(svg,/Demo temperature/);assert.equal(chart.getOption().series.length,3);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);
 const t=base.start,stack={...base,axes:[{id:'a'}],series:[{...base.series[0],kind:'column',axis:'a',stack:'s',points:[[t,2],[t+3600000,4]]},{...base.series[1],axis:'a',stack:'s',points:[[t,6],[t+3600000,4]]}],presentation:{bar:{total:{enabled:true,formatter:v=>'Total '+v}}}};chart.setOption(toECharts(stack),{notMerge:true});svg=chart.renderToSVGString();assert.match(svg,/Total 8/);
 }finally{chart.dispose();}
});

test('real SVG renders circular gradients and independently styled radial tracks and labels',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),gradient={direction:'vertical',shade:'dark',intensity:0.5,inverse:false,from:1,to:0.8,stops:[0,30,70,100]},series=base.series.map((s,i)=>({...s,scalar:i+5,points:[]}));chart.setOption(toECharts({...base,chartKind:'donut',series,presentation:{gradient}}));let svg=chart.renderToSVGString();assert.match(svg,/<radialGradient/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);
 const m={...base,chartKind:'radialBar',series,presentation:{radial:{startAngle:-90,endAngle:90,track:{startAngle:-120,endAngle:120,background:'#ff0000',shadow:{enabled:true,blur:3}},barLabels:{enabled:true,formatter:n=>'Ring '+n}}}};chart.setOption(toECharts(m),{notMerge:true});svg=chart.renderToSVGString();assert.match(svg,/Ring Demo temperature/);assert.match(svg,/#ff0000/i);assert.match(svg,/<filter/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);
 }finally{chart.dispose();}
});

test('tooltip normalizes wrapped samples and preserves raw percent-stack values',()=>{
 const base=demoModel(),t=base.start;
 const options=toECharts({...base,presentation:{tooltip:{showX:false}}});
 const format=options.tooltip.formatter;
 const normal=format([{seriesId:'temperature',value:[t,20]},{seriesId:'power',value:[t,0]}]);
 assert.equal(format([{seriesId:'temperature',value:{value:[t,20]}},{seriesId:'power',value:{value:[t,0]}}]),normal);
 assert.match(normal,/Demo temperature: 20/);
 assert.match(normal,/Demo power: 0/);
 const m={...base,axes:[{id:'a'}],series:base.series.map((s,i)=>({...s,kind:'column',axis:'a',stack:'s',points:[[t,i?6:2]]})),presentation:{stacking:{enabled:true,type:'100%'},tooltip:{showX:false}}};
 const percent=toECharts(m).tooltip.formatter([{seriesId:'temperature',value:{value:[t,25]}},{seriesId:'power',value:{value:[t,75]}}]);
 assert.match(percent,/Demo temperature: 2/);assert.match(percent,/Demo power: 6/);
});

test('real SVG renders two-color line and area thresholds with native area baseline',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{const base=demoModel(),m={...base,axes:[{id:'a',min:-10,max:10}],series:[{...base.series[0],kind:'area',axis:'a',points:[[base.start,-5],[base.start+3600000,5]]}],presentation:{lineThreshold:{value:0,above:'#ff0000',below:'#0000ff'},areaFillTo:'end'}};chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<linearGradient/);assert.match(svg,/(?:#ff0000|rgb\(255,0,0\))/i);assert.match(svg,/(?:#0000ff|rgb\(0,0,255\))/i);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('real SVG custom annotation overlay projects shifted geometry without extending axis bounds',()=>{
 const base=demoModel(),m={...base,presentation:{annotations:[{axis:'x',value:base.start+60000,end:base.start+120000,offsetX:8,offsetY:3,fillColor:'#33aa55',label:'Shifted range',labelStyle:{position:'center'}},{axis:'y',value:22,width:'50%',offsetX:12,color:'#ee5500',label:'Half width',labelStyle:{position:'center'}}]}};
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(base));const before=chart.convertToPixel({yAxisIndex:0},22);chart.setOption(toECharts(m),{notMerge:true});const svg=chart.renderToSVGString();assert.equal(chart.convertToPixel({yAxisIndex:0},22),before);assert.match(svg,/Shifted range/);assert.match(svg,/Half width/);assert.match(svg,/#ee5500/i);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('native pie labels with radial offset and hollow raster clipping render finite SVG',()=>{
 const b=demoModel(),series=b.series.map((s,i)=>({...s,scalar:i+5,points:[]})),chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts({...b,series,chartKind:'donut',presentation:{pie:{hole:0.5,labelOffset:10},dataLabels:{enabled:true,formatter:v=>'Offset '+v}}}));assert.match(chart.renderToSVGString(),/Offset/);const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=';chart.setOption(toECharts({...b,series,chartKind:'radialBar',presentation:{radial:{hole:0.5,holeImage:{path:png,width:50,height:50,clipped:true}}}}),{notMerge:true});const svg=chart.renderToSVGString();assert.match(svg,/<image/);assert.match(svg,/<clipPath/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('native image tile paint and independent stroke gradient survive SVG rendering',()=>{
 const b=demoModel(),png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZsAAAAASUVORK5CYII=',m={...b,series:b.series.map(s=>({...s,kind:'area'})),presentation:{fill:{kind:'image',image:{sources:png,width:12,height:18}},stroke:{fill:{kind:'gradient'},gradient:{direction:'horizontal',shade:'light',intensity:0.5,inverse:false,from:1,to:1,stops:[0,100]}}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<pattern/);assert.match(svg,/<image/);assert.match(svg,/<linearGradient/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('real SVG grid foreground is rendered above series and duplicate tick labels are suppressed',()=>{
 const b=demoModel(),m={...b,series:b.series.map(s=>({...s,color:'#ee6600'})),presentation:{grid:{front:true,color:'#1234ab',horizontal:true,vertical:true},x:{labelDuplicates:false,formatter:()=> 'Repeated tick'}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.ok(svg.includes('#1234ab')&&svg.includes('#ee6600'));assert.ok(svg.lastIndexOf('#1234ab')>svg.indexOf('#ee6600'));assert.equal((svg.match(/>Repeated tick</g)||[]).length,1);}finally{chart.dispose();}
});

test('native custom legend SVG icon is embedded in real SVG export',()=>{
 const b=demoModel(),m={...b,presentation:{legend:{markerSize:10,markerOffsetX:2,markerHTML:()=>'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="#ff0000"/></svg>'}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<image/);assert.match(svg,/data:image\/svg\+xml/);}finally{chart.dispose();}
});

test('polar area renders native equal-angle sectors and custom ring/spoke graphics in SVG',()=>{
 const base=demoModel(),m={...base,chartKind:'polarArea',series:base.series.map((s,i)=>({...s,scalar:i+5,points:[]})),presentation:{polarArea:{ringWidth:2,ringColor:'#abc123',spokeWidth:2,spokeColors:['#123abc']}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#abc123/);assert.match(svg,/#123abc/);assert.match(svg,/<path/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('heatmap native SVG uses per-cell range colors, actual values and category labels',()=>{
 const base=demoModel(),m={...base,presentation:{engineType:'heatmap',heatmap:{shades:false,ranges:[{from:0,to:10,color:'#c321ab',foreground:'#ffffff'}]}},series:base.series.map((s,i)=>({...s,points:[[base.start,2],[base.end,8]],name:'Heat row '+i,color:'#123456',dataLabels:true}))},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#c321ab/);assert.match(svg,/Heat row 0/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('native radar SVG renders aligned history polygons with independent ring styles',()=>{
 const base=demoModel(),m={...base,presentation:{engineType:'radar',radar:{size:110,strokeColors:['#abc321'],strokeWidths:[1,3],connectorColors:['#123abc'],fillColors:['#eeeeee','#ffffff']},x:{categories:['A','B','C']}},series:base.series.map((s,i)=>({...s,points:[[base.start,2+i],[(base.start+base.end)/2,4+i],[base.end,8+i]],name:'Radar series '+i,color:'#e50055'}))},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#abc321/);assert.match(svg,/#123abc/);assert.match(svg,/#e50055/);assert.match(svg,/Radar series 0/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('real SVG renders circular strokes and named heatmap range keys',()=>{
 const b=demoModel(),circle={...b,chartKind:'donut',series:b.series.map((s,i)=>({...s,scalar:i+5,points:[]})),presentation:{stroke:{width:[3,4],colors:['#ff1234','#1234ff'],dash:[0,3]}}},heat={...b,presentation:{engineType:'heatmap',heatmap:{ranges:[{from:0,to:10,color:'#123abc',name:'Comfort range'}]}},series:b.series.map(s=>({...s,points:[[b.start,2],[b.end,8]]}))};for(const [m,expected] of [[circle,'#ff1234'],[heat,'Comfort range']]){const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.ok(svg.includes(expected));assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}}
});

test('native treemap SVG renders source rectangles and range paint',()=>{
 const b=demoModel(),m={...b,chartKind:'treemap',series:b.series.map((s,i)=>({...s,scalar:i+5,points:[]})),presentation:{treemap:{radius:3,shades:false,ranges:[{from:0,to:10,color:'#e234a1',foreground:'#112233'}]}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#e234a1/);assert.match(svg,/Demo temperature/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('native grouped legend renders each stack member in SVG',()=>{
 const b=demoModel(),m={...b,series:[...b.series.map((s,i)=>({...s,stack:'group-'+i,kind:'column'})),{...b.series[0],id:'third',name:'Third grouped',stack:'group-0',kind:'column'}],presentation:{legend:{cluster:true,clusterOrientation:'vertical'}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/Third grouped/);assert.match(svg,/Demo temperature/);}finally{chart.dispose();}
});

test('grouped treemap renders native group-title and source cells in SVG',()=>{
 const b=demoModel(),m={...b,chartKind:'treemap',series:b.series.map(s=>({...s,points:[[b.start,2],[b.end,8]],color:'#224466'})),presentation:{treemap:{shades:false,seriesTitle:{show:true,background:'#eeddaa',color:'#121212',size:14,borderColor:'#ab1234',borderWidth:2}}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#eeddaa/);assert.match(svg,/#224466/);assert.match(svg,/Demo temperature/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('heatmap category grouping displays the span titles in native SVG',()=>{
 const b=demoModel(),m={...b,presentation:{engineType:'heatmap',x:{categoryGroups:{groups:[{title:'Morning samples',cols:2}],style:{color:'#bc1234',size:14}}}},series:b.series.map(s=>({...s,points:[[b.start,2],[b.end,8]]}))},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/Morning samples/);assert.match(svg,/#bc1234/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});

test('structured candle, OHLC, split-box and bubble SVG renders real source geometry',()=>{
 const b=demoModel(),cases=[['candlestick',{candlestick:{upward:'#123abc',downward:'#ab123c'}},[[2,9,1,7],[8,10,3,4]],'#123abc'],['candlestick',{candlestick:{mode:'ohlc',upward:'#123abc'}},[[2,9,1,7],[8,10,3,4]],'#123abc'],['boxPlot',{boxPlot:{upper:'#e123ab',lower:'#123abe'}},[[1,2,4,6,9],[2,3,5,7,10]],'#e123ab'],['bubble',{bubble:{minRadius:3,maxRadius:15}},[[2,3],[8,9]],'#e123ab']];
 for(const [kind,p,values,color] of cases){const s={...b.series[0],color:'#e123ab',structuredPoints:[[b.start,values[0]],[b.end,values[1]]],points:[[b.start,2],[b.end,8]]},m={...b,series:[s],presentation:{engineType:kind,...p}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.ok(svg.includes(color),kind+' missing color');assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}}
});

test('range series SVG renders intervals, dumbbell endpoints and bands',()=>{
 const b=demoModel(),s={...b.series[0],color:'#ef1234',points:[[b.start,7],[b.end,9]],structuredPoints:[[b.start,[2,7]],[b.end,[4,9]]]},cases=[{engineType:'rangeBar',bar:{radius:3}},{engineType:'rangeBar',bar:{horizontal:true,rangeGroupRows:true,dumbbell:true,dumbbellColors:[['#123abc','#abc123']]}},{engineType:'rangeArea'}];for(const p of cases){const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts({...b,series:[s],presentation:p}));const svg=chart.renderToSVGString();assert.match(svg,/#ef1234/);if(p.bar?.dumbbell){assert.match(svg,/#123abc/);assert.match(svg,/#abc123/);}assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}}
});

test('slope and funnel render native stage labels and source marks in SVG',()=>{
 const b=demoModel(),s={...b.series[0],name:'Stage values',color:'#123abc',kind:'column',points:[[b.start,8],[b.end,2]]},cases=[{...b,series:[{...s,kind:'line'}],presentation:{slope:true,x:{categories:['Earlier','Later']}}},{...b,series:[s],presentation:{bar:{horizontal:true,funnel:true,funnel3d:true},x:{categories:['Earlier','Later']}}}];for(const m of cases){const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#123abc/);assert.match(svg,/Earlier/);assert.match(svg,/Later/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}}
});

test('shifted independent axis border is rendered in actual native SVG',()=>{
 const b=demoModel(),m={...b,presentation:{x:{border:{show:true,color:'#aabb12',offset:[3,7]},showBorder:true}},axes:[b.axes[0]],series:[{...b.series[0],axis:b.axes[0].id}]},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#aabb12/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});


test('partial-width X border renders as a native SVG line with independent thickness',()=>{
 const b=demoModel(),m={...b,presentation:{x:{border:{show:true,color:'#aabb13',span:'50%',width:3},showBorder:true}},axes:[b.axes[0]],series:[{...b.series[0],axis:b.axes[0].id}]},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#aabb13/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});


test('allowlisted annotation SVG survives actual engine SVG export',()=>{
 const b=demoModel(),m={...b,presentation:{annotations:[{axis:'point',value:b.start+3600000,y:21,customSVG:{graphic:{tag:'svg',attrs:{viewBox:'0 0 24 24'},children:[{tag:'rect',attrs:{width:'24',height:'24',fill:'#e713a7'},children:[]}]},width:24,height:24,offsetX:0,offsetY:0}}]}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/data:image\/svg\+xml/);assert.match(decodeURIComponent(svg),/#e713a7/);}finally{chart.dispose();}
});


test('per-point column paint reaches the native SVG renderer without changing source values',()=>{
 const b=demoModel(),s={...b.series[1],pointAppearance:{[b.series[1].points[2][0]]:{x:b.series[1].points[2][0],y:2,fillColor:'#e713a7',strokeColor:'#123abc'},[b.series[1].points[3][0]]:{x:b.series[1].points[3][0],y:3,fill:{kind:'pattern',colors:['#abc123'],pattern:{style:'circles',width:8,height:8,strokeWidth:1}}}}},m={...b,series:[s],axes:[b.axes[1]]},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#e713a7/);assert.match(svg,/#123abc/);assert.match(svg,/#abc123/);assert.deepEqual(m.series[0].points,b.series[1].points);}finally{chart.dispose();}
});


test('shifted complete numeric X axis renders its title, labels and border in real SVG',()=>{
 const b=demoModel(),m={...b,presentation:{x:{axisType:'numeric',min:b.start,max:b.end,interval:3600000,offset:[12,-4],title:'Moved X axis',showBorder:true,border:{color:'#ba1289'},showLabels:true,showTicks:true}},axes:[b.axes[0]],series:[{...b.series[0],axis:b.axes[0].id}]},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/Moved X axis/);assert.match(svg,/#ba1289/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}
});


test('grouped column goals and point width overrides render real SVG in both orientations',()=>{const b=demoModel(),s=b.series[1],t=s.points[2][0];for(const horizontal of [false,true]){const m={...b,axes:[b.axes[1]],series:[{...s,pointAppearance:{[t]:{x:t,y:2,fillColor:'#e17ab3',...(horizontal?{barHeightOffset:7}:{columnWidthOffset:7}),goals:[{value:3,strokeColor:'#125abc',strokeWidth:8,strokeHeight:3,strokeDashArray:4,strokeLineCap:'round'}]}}}],presentation:{bar:{horizontal,hideZeroBarsWhenGrouped:true}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/#e17ab3/);assert.match(svg,/#125abc/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}}});


test('signed treemap renders both signs as finite positive-area SVG cells',()=>{const b=demoModel(),m={...b,chartKind:'treemap',series:[{...b.series[0],points:[[b.start,-8],[b.end,8]],color:'#808080'}],presentation:{treemap:{reverseNegative:true,intensity:0.5,ranges:[{from:-8,to:8,color:'#808080'}]},dataLabels:{enabled:true,formatter:v=>'signed='+v}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{const o=toECharts(m);assert.deepEqual(o.series[0].data[0].children.map(n=>[n.value,n.ocSignedValue]),[[8,-8],[8,8]]);chart.setOption(o);const svg=chart.renderToSVGString();assert.match(svg,/signed=-8/);assert.match(svg,/signed=8/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}});


test('isolated marker in a null-delimited line renders native SVG at the actual sample',()=>{const b=demoModel(),s={...b.series[0],width:6,points:[[b.start, null],[(b.start+b.end)/2,21],[b.end,null]],color:'#b713a7'},m={...b,series:[s],axes:[b.axes[0]],presentation:{markerSize:0,markers:{showNullDataPoints:true,borderWidth:0,colors:'#b713a7'}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{const o=toECharts(m);assert.equal(o.series[0].data[1].symbolSize,12);assert.deepEqual(o.series[0].data[1].value,s.points[1]);chart.setOption(o);assert.match(chart.renderToSVGString(),/#b713a7/);chart.setOption(toECharts({...m,presentation:{...m.presentation,markers:{...m.presentation.markers,showNullDataPoints:false}}}),{notMerge:true});assert.equal(toECharts({...m,presentation:{markerSize:0,markers:{showNullDataPoints:false}}}).series[0].showSymbol,false);}finally{chart.dispose();}});


test('pattern stroke renders a real SVG stroke paint server rather than a solid fallback',()=>{const b=demoModel(),m={...b,series:[{...b.series[0],width:12}],axes:[b.axes[0]],presentation:{stroke:{fill:{kind:'pattern',colors:['#e713a7'],pattern:{style:'verticalLines',width:12,height:8,strokeWidth:2}}}}},chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});try{chart.setOption(toECharts(m));const svg=chart.renderToSVGString();assert.match(svg,/<pattern/);assert.match(svg,/<image/);assert.match(svg,/stroke="url\(#/);assert.doesNotMatch(svg.replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);}finally{chart.dispose();}});

test('radial and pie visibility defaults agree with partial legend state, center graphics and CSV',async()=>{
 const {csvExport}=await import('../.compiled/core/export.js');
 const base=demoModel(),series=base.series.map((s,i)=>({...s,scalar:i?75:25,points:[],hiddenInitially:i===1}));
 const m={...base,chartKind:'radialBar',series,presentation:{radial:{track:{startAngle:-120,endAngle:120},barLabels:{enabled:true}}}};
 const options=toECharts(m,undefined,{width:800,height:400},undefined,{temperature:true});
 assert.deepEqual(options.legend.selected,{temperature:true,power:false});
 const graphic=id=>options.graphic.find(g=>g.id===id);
 assert.equal(graphic('opencharts-track-power').ignore,true);
 assert.equal(graphic('opencharts-bar-label-power').ignore,true);
 assert.equal(graphic('opencharts-center-name').style.text,'Demo temperature');
 assert.doesNotMatch(csvExport(m,{temperature:true}),/Demo power/);
 const restored=toECharts(m,undefined,{width:800,height:400},'power',{temperature:false,power:true});
 assert.deepEqual(restored.legend.selected,{temperature:false,power:true});
 assert.equal(restored.graphic.find(g=>g.id==='opencharts-center-name').style.text,'Demo power');
 assert.match(csvExport(m,{temperature:false,power:true}),/Demo power,75/);
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{chart.setOption(options);assert.match(chart.renderToSVGString(),/<svg/);assert.equal(chart.getModel().isSeriesFiltered(chart.getModel().getSeriesByIndex(1)),true);
 const pie=toECharts({...m,chartKind:'pie',presentation:{}},undefined,{width:800,height:400},undefined,{temperature:false,power:true});chart.setOption(pie,{notMerge:true});assert.deepEqual(chart.getOption().legend[0].selected,{temperature:false,power:true});assert.match(chart.renderToSVGString(),/<svg/);
 }finally{chart.dispose();}
});

test('stack labels preserve distinct legacy ordinal and engine-neutral geometry contracts',()=>{
 const b=demoModel(),t=b.start,series=[{id:'one',name:'One',kind:'column',axis:'y',stack:'a',dataLabels:'total',points:[[t,2],[t,99],[t+1000,3]]},{id:'two',name:'Two',kind:'column',axis:'y',stack:'a',points:[[t,-1],[t+1000,null]]},{id:'other',name:'Other',kind:'column',axis:'y',stack:'b',points:[[t,100]]},{id:'hidden',name:'Hidden',kind:'column',axis:'y',stack:'a',hiddenInitially:true,points:[[t,1000]]}];
 const m={...b,legacyLabelRules:true,axes:[{id:'y'}],series},o=toECharts(m),format=o.series[0].label.formatter;assert.equal(format({value:[t,2]}),'101');assert.equal(format({value:[t,99],dataIndex:1}),'99');assert.equal(format({value:[t+1000,3]}),'3');
 const selected={one:true,two:false,other:true,hidden:true},number=new Intl.NumberFormat(undefined,{maximumFractionDigits:1});
 const q=toECharts(m,undefined,undefined,undefined,selected);assert.equal(q.series[0].label.formatter({value:[t,2]}),number.format(1102));
 const neutral={...m,legacyLabelRules:false},g=toECharts(neutral),gf=g.series[0].label.formatter;assert.equal(gf({value:[t,2]}),'1');assert.equal(gf({value:[t+1000,3]}),'3');
 const h=toECharts(neutral,undefined,undefined,undefined,selected);assert.equal(h.series[0].label.formatter({value:[t,2]}),number.format(1002));
});

test('real logarithmic ECharts X zoom filters positive values and restores full extent',()=>{
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:800,height:400});
 try{const base=demoModel(),t=base.start,h=3600000,series=[{...base.series[0],axis:'value',points:[[t,1],[t+h,10],[t+2*h,100],[t+3*h,1000],[t+4*h,10000],[t+5*h,100000]]}],m={...base,axes:[{id:'value',log:true}],series,presentation:{zoom:{enabled:true,pan:true,slider:false,axisType:'x',autoScaleY:true},selection:{enabled:true,axisType:'x'}}};
 const extent=()=>chart.getModel().getComponent('yAxis',0).axis.scale.getExtent().map(v=>Math.round(Math.log10(v)));
 chart.setOption(toECharts(m));assert.deepEqual(extent(),[0,5]);chart.dispatchAction({type:'dataZoom',dataZoomId:'opencharts-zoom-x',start:20,end:60});assert.deepEqual(extent(),[1,3]);assert.doesNotMatch(chart.renderToSVGString().replace(/>[^<]*</g,'><'),/(?:NaN|Infinity)(?=[ ,)"<])/);chart.dispatchAction({type:'dataZoom',dataZoomId:'opencharts-zoom-x',start:0,end:100});assert.deepEqual(extent(),[0,5]);
 }finally{chart.dispose();}
});
