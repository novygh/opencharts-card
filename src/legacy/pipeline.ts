// OpenCharts data-to-model bridge; keeps GraphEntry independent of rendering.
import GraphEntry from './graphEntry';
import type {HomeAssistant} from './ha';
import type {ChartModel,Axis,Series,Point,HeaderValue} from '../core/model';
import {validateModel,mapLegacyAxes} from '../core/model';
import {structuredKind,structuredRows,structuredPrimary,structuredFields,structuredExtent} from '../core/structured';
import type {DataParsing,StructuredKind} from '../core/model';
import {normalize,spanDates,interval,type Normalized} from './normalize';

import {translateApex,translateAxis,type AxisPresentation} from './apex-compat';
import type {ChartPresentation} from '../core/model';
import {validateActions} from '../lovelace/actions';
import {moment} from './const';
import type {DurationFormatter,PerSeries} from '../core/model';
import {parseBound,resolveAxis,precision} from './presentation';
import {themePalette} from '../core/palette';
import {resolveHours12} from '../core/format';
function perSeriesValue<T>(value:PerSeries<T>|undefined,index:number):T|undefined{return Array.isArray(value)?value[index]:value as T|undefined;}
// Layout merge (not template merge): arrays append to native defaults.
function layoutMember<T>(base:PerSeries<T>,override:PerSeries<T>|undefined,i:number):T|undefined{
 if(override===undefined)return perSeriesValue(base,i);
 if(Array.isArray(base)&&Array.isArray(override))return i<base.length?base[i]:override[i-base.length];
 return perSeriesValue(override,i);
}
export function durationFormatter(unit:import('./types-config').ChartCardPrettyTime|undefined):DurationFormatter|undefined{
 if(unit===undefined)return undefined;
 return value=>value===null?'N/A':(moment.duration(value,unit) as any).format('y[y] d[d] h[h] m[m] s[s] S[ms]',{trim:'both'});
}
const topAllowed=new Set(['type','series','config_templates','all_series_config','graph_span','span','cache','color_list','chart_type','stacked','yaxis','update_interval','update_delay','header','locale','hours_12','apex_config','now','experimental','brush','show','layout','section_mode','style','card_mod','view_layout','visibility','grid_options','index','view_index']);
const seriesAllowed=new Set(['entity','attribute','name','type','stack_group','color','opacity','curve','stroke_width','extend_to','invert','data_generator','statistics','offset','time_delta','fill_raw','show','group_by','transform','yaxis_id','index','ignore_history','unit','float_precision','stroke_dash','color_threshold','min','max','header_actions']);
const showAllowed=new Set(['in_legend','legend_value','in_header','in_chart','name_in_header','null_in_header','zero_in_header','offset_in_name','extremas','header_color_threshold','in_brush','hidden_by_default','as_duration','datalabels']);
const axisAllowed=new Set(['id','show','opposite','min','max','align_to','decimals','apex_config']);
function keys(object:object,allowed:Set<string>,prefix:string,ignoreUnknown=false):void{
 if(!object||typeof object!=='object'||Array.isArray(object))throw Error('Invalid configuration object: '+prefix);
 for(const key of Object.keys(object))if(!allowed.has(key)&&!ignoreUnknown)throw Error('Unsupported in data-model prototype: '+prefix+key);
}
export {mapLegacyAxes} from '../core/model';

// This is an internal integration milestone, not the public card configuration API.
export class DataPipeline{
 readonly normalized:Normalized;
 private readonly entries:GraphEntry[];
 private busy=false;
 readonly presentation:ChartPresentation;
 private readonly legacyAxes?:AxisPresentation[];
 private readonly brushStyle?:ChartPresentation;
 private readonly brushAxis?:AxisPresentation;
 private readonly rowKinds:readonly (StructuredKind|undefined)[];
 constructor(input:unknown,templates:Record<string,unknown>={},variant?:{normalized:Normalized;presentation:ChartPresentation;axes?:AxisPresentation[]}){
  this.normalized=variant?.normalized??normalize(input,templates);
  const c=this.normalized.config;
  if(c.layout!==undefined&&c.layout!=='minimal')throw Error('Unsupported layout: '+c.layout);
  // Native card axes replace the root Apex yaxis before the original layout
  // is built. Keep validation of ignored raw values, but never let them bind
  // or style a native axis. Responsive native-axis replacement remains guarded.
  let raw=c.apex_config;
  if(!variant&&c.yaxis?.length&&raw&&typeof raw==='object'&&!Array.isArray(raw)&&'yaxis' in raw&&raw.yaxis!==undefined){translateApex({yaxis:raw.yaxis});const {yaxis:ignored,...rest}=raw;raw=rest;}
  const translated=variant??translateApex(raw);this.presentation={...translated.presentation,minimal:c.layout==='minimal'};this.legacyAxes=translated.axes;
  if(c.yaxis?.some(a=>translateAxis(a.apex_config,'yaxis.apex_config').seriesNames))throw Error('Use native yaxis_id for named native axes');
  if(c.yaxis?.length&&this.legacyAxes)throw Error('Unsupported combination: apex_config.yaxis and yaxis');
  if(c.yaxis?.some(a=>{const x=translateAxis(a.apex_config,'yaxis.apex_config');return (x.minFormatter&&parseBound(a.min).kind!=='auto')||(x.maxFormatter&&parseBound(a.max).kind!=='auto')||((x.minFormatter||x.maxFormatter)&&a.align_to!==undefined);}))throw Error('Unsupported yaxis bound callbacks with explicit native bounds or align_to');
  if(this.legacyAxes&&(!this.legacyAxes.length||this.legacyAxes.length>c.series_in_graph.length))throw Error('Unsupported apex_config.yaxis count');
  const hasBrush=c.series_in_brush.length>0;
  const hasMainThresholds=!!c.experimental?.color_threshold&&c.series_in_graph.some(s=>!!s.color_threshold?.length);
  // Pinned history refresh replaces gradient direction and color stops when
  // thresholds participate. Limit this mapping to unambiguous scalar area
  // gradients and solid column paint, without competing color/opacity arrays.
  const compatibleThresholdFill=(fill:ChartPresentation['fill'],members:typeof c.series_in_graph)=>!!fill&&!this.presentation.responsive?.length&&(!c.chart_type||c.chart_type==='line')&&members.every(s=>['line','area','column'].includes(s.type??'line'))&&(!fill.colors||fill.colors.length>0);
  // Validation of supported rendering options is separate from the upstream YAML schema.
  // Bypass only exact-property checks for native card data. Unknown native
  // keys are inert; known-value checks, renderer allowlists and action safety remain.
  const nativeKeys=(object:object,allowed:Set<string>,prefix:string)=>keys(object,allowed,prefix,c.experimental?.disable_config_validation===true);
  const source:any={...c};delete source.series_in_graph;delete source.series_in_brush;delete source.useCompress;
  if(c.show)nativeKeys(c.show,new Set(['loading','last_updated','version']),'show.');
  nativeKeys(source,topAllowed,'');
  if(c.experimental)nativeKeys(c.experimental,new Set(['color_threshold','disable_config_validation','brush','hidden_by_default']),'experimental.');
  if(c.now)nativeKeys(c.now,new Set(['show','color','label']),'now.');
  if(c.header)nativeKeys(c.header,new Set(['show','title','show_states','colorize_states','standard_format','disable_actions','title_actions','floating']),'header.');
  // Standard HA headers do not render the custom clickable title; validated actions are inert.
  validateActions(c.header?.title_actions,'header.title_actions');
  if(c.locale!==undefined)new Intl.NumberFormat(c.locale);
  if(c.brush)nativeKeys(c.brush,new Set(['selection_span','apex_config']),'brush.');
  if(c.span)nativeKeys(c.span,new Set(['start','end','offset']),'span.');
  if(c.brush?.selection_span!==undefined)interval(c.brush.selection_span,'brush.selection_span');
  if(hasBrush&&!c.series_in_graph.length)throw Error('Brush requires at least one visible main series');
  // The pinned card constructs and evaluates brush layout only when at least
  // one series participates. Inactive brush config must not affect the main chart.
  if(hasBrush&&c.brush?.apex_config!==undefined){
   const b=c.brush.apex_config;
   keys(b,new Set(['chart','stroke','fill','dataLabels','grid','xaxis','yaxis','markers','plotOptions','parsing']),'brush.apex_config.');
   if(b.xaxis){keys(b.xaxis,new Set(['labels','axisBorder','axisTicks','tickAmount','stepSize','min','max','range','position','title']),'brush.apex_config.xaxis.');}
   if(b.yaxis){keys(b.yaxis,new Set(['show','min','max','tickAmount','stepSize','decimalsInFloat','reversed','forceNiceScale','labels','axisBorder','axisTicks','opposite','logarithmic','logBase','title']),'brush.apex_config.yaxis.');}
   if(b.markers)keys(b.markers,new Set(['size','colors','strokeColors','strokeWidth','strokeOpacity','strokeDashArray','fillOpacity','shape','offsetX','offsetY','showNullDataPoints']),'brush.apex_config.markers.');
   if(b.grid){keys(b.grid,new Set(['show','borderColor','strokeDashArray','xaxis','yaxis','row','column','position','padding']),'brush.apex_config.grid.');for(const k of ['xaxis','yaxis'] as const){const v=b.grid[k];if(v){keys(v,new Set(['lines']),'brush.apex_config.grid.'+k+'.');if(v.lines)keys(v.lines,new Set(['show','offsetX','offsetY']),'brush.apex_config.grid.'+k+'.lines.');}}}
   if(b.chart)keys(b.chart,new Set(['height','stacked','stackType','stackOnlyBar','dropShadow','foreColor','fontFamily','type']),'brush.apex_config.chart.');
   if(b.stroke)keys(b.stroke,new Set(['show','width','curve','colors','dashArray','lineCap','fill']),'brush.apex_config.stroke.');
   if(b.fill)keys(b.fill,new Set(['opacity','colors','type','gradient','pattern','image']),'brush.apex_config.fill.');
   if(b.plotOptions)keys(b.plotOptions,new Set(['candlestick','boxPlot','bubble','bar']),'brush.apex_config.plotOptions.');
   const translated=translateApex(b),translatedBrush=translated.presentation,axis=translated.axes?.[0],x=translatedBrush.x;
   if(translatedBrush.engineType!==undefined&&!structuredKind(translatedBrush.engineType))throw Error('Explicit brush chart.type requires a structured tuple geometry');
   if(!structuredKind(translatedBrush.engineType)&&(b.plotOptions||b.parsing))throw Error('Brush plotOptions/parsing require an explicit structured chart.type');
   // Each original brush history refresh overwrites authored min/max with
   // the history window. Only range remains an effective domain override.
   if(x){if(x.range!==undefined){const selection=c.brush?.selection_span?interval(c.brush.selection_span,'brush.selection_span'):this.normalized.graphSpan/4;if(selection>x.range)throw Error('Brush xaxis.range must contain selection_span');const main=this.presentation.x;if(main?.range!==undefined&&main.range>x.range)throw Error('Main xaxis.range exceeds independent brush domain');}delete x.min;delete x.max;}
   if(translated.axes&&translated.axes.length!==1)throw Error('Brush requires exactly one independent value axis');
   const shifted=(v:readonly number[]|undefined)=>!!v?.some(n=>n!==0);
   if(x?.allTicks)throw Error('Unsupported brush X tickAmount dataPoints on datetime axis');
   if((shifted(axis?.ticksStyle?.offset)||shifted(translatedBrush.grid?.horizontalOffset))&&(!axis||axis.minFormatter||axis.maxFormatter||translatedBrush.stacking?.type==='100%'||!axis.log&&(axis.min===undefined||axis.max===undefined||axis.interval===undefined||axis.nice)))throw Error('Shifted brush Y ticks/grid require fixed linear bounds and stepSize or a compatible logarithmic axis');
   if(axis?.min!==undefined&&axis.max!==undefined&&axis.min>axis.max)throw Error('Invalid brush axis bounds');
   if(translatedBrush.stacking?.type==='100%'&&(axis?.min!==undefined||axis?.max!==undefined||axis?.minFormatter||axis?.maxFormatter))throw Error('Brush percentage axis requires automatic 0–100 bounds');
   if(axis?.log&&((translatedBrush.stacking?.enabled??!!c.stacked)||axis.minFormatter||axis.maxFormatter||axis.interval!==undefined||axis.min!==undefined&&axis.min<=0||axis.max!==undefined&&axis.max<=0||c.series_in_brush.filter(s=>s.type==='column').length))throw Error('Unsupported logarithmic brush axis with stacks, callbacks, intervals, columns or nonpositive bounds');
   this.brushAxis=axis;
   {
    if(translatedBrush.height!==undefined&&typeof translatedBrush.height!=='number')throw Error('Unsupported non-pixel brush.apex_config.chart.height');
    if(translatedBrush.stacking?.type==='100%'){
     if(!(translatedBrush.stacking.enabled??!!c.stacked))throw Error('Brush percentage stacking requires stacking');
     if(c.chart_type==='scatter'||c.series_in_brush.some(s=>s.invert||c.experimental?.color_threshold&&s.color_threshold?.length))throw Error('Unsupported percentage stacking in brush with scatter, inversions or thresholds');
    }
    const overview=c.series_in_brush,count=overview.length;
    const brushFill=translatedBrush.fill,brushStroke=translatedBrush.stroke?.fill;
    for(const [name,fill,gradient] of [['fill',brushFill,translatedBrush.gradient],['stroke.fill',brushStroke,translatedBrush.stroke?.gradient]] as const)if(fill){
     if(Array.isArray(fill.kind)&&fill.kind.length!==count)throw Error('Invalid brush.apex_config.'+name+'.type series count');
     if(Array.isArray(fill.image?.sources)&&fill.image.sources.length!==count)throw Error('Invalid brush.apex_config.'+name+'.image.src series count');
     if(gradient){
      const stops=gradient.colorStops;if(stops&&Array.isArray(stops[0])&&stops.length!==count)throw Error('Invalid brush.apex_config.'+name+'.gradient.colorStops series count');
      for(const v of [gradient.from,gradient.to])if(Array.isArray(v)&&v.length>count)throw Error('Invalid brush.apex_config.'+name+'.gradient opacity array exceeds series count');
     }
    }
    if(brushFill&&overview.some((s,i)=>{const kind=perSeriesValue(brushFill.kind,i);return kind!==undefined&&kind!=='solid'&&(!['line','area','column'].includes(s.type??'line')||c.experimental?.color_threshold&&!!s.color_threshold?.length)&&!(c.experimental?.color_threshold&&overview.some(v=>v.color_threshold?.length)&&compatibleThresholdFill(brushFill,overview));}))throw Error('Unsupported complex brush fill for non-area/non-column or threshold series');
    if(brushFill&&c.experimental?.color_threshold&&overview.some(s=>s.color_threshold?.length)&&!compatibleThresholdFill(brushFill,overview))throw Error('Unsupported combination: brush fill and color_threshold');
    // The independently generated overview follows the same Line/Bar paint
    // branch as the main chart. The generated width array takes precedence
    // over an appended authored array, just as in the actual overview model.
    const brushColumnStroke=!!brushStroke&&c.chart_type!=='scatter'&&!translatedBrush.bar?.horizontal&&!translatedBrush.bar?.ranges?.length&&!translatedBrush.bar?.distributed&&overview.every(s=>s.type==='column'||s.type==='area');
    const brushThresholdStroke=!!brushStroke&&!brushStroke.image&&overview.every(s=>s.type==='area'||s.type==='column')&&(!overview.some(s=>s.type==='column')||brushColumnStroke);
    if(brushStroke&&(c.chart_type==='scatter'||overview.some(s=>s.type==='column')&&!brushColumnStroke||c.experimental?.color_threshold&&overview.some(s=>s.color_threshold?.length)&&!brushThresholdStroke))throw Error('Unsupported brush stroke.fill for incompatible column, scatter or threshold series');
    this.brushStyle=translatedBrush;
   }
  }
  if(hasBrush&&this.presentation.x?.range!==undefined&&this.presentation.x.range>(this.brushStyle?.x?.range??this.normalized.graphSpan))throw Error('Main xaxis.range exceeds brush domain');
  const stacked=this.presentation.stacking?.enabled??!!c.stacked;
  const percentStack=stacked&&this.presentation.stacking?.type==='100%';
  const onlyBar=this.presentation.stacking?.onlyBar??true;
  const mixed=c.series_in_graph.some(s=>s.type==='column')&&c.series_in_graph.some(s=>s.type!=='column');
  if(this.presentation.stacking?.type==='100%'&&!stacked)throw Error('chart.stackType 100% requires stacking');
  const circular=!!c.chart_type&&['pie','donut','radialBar'].includes(c.chart_type);
  if(c.chart_type&&!['line','scatter','pie','donut','radialBar'].includes(c.chart_type))throw Error('Unsupported chart_type: '+c.chart_type);
  const meta=this.presentation.seriesAppearance,type=this.presentation.engineType,labels=this.presentation.circularLabels;
  const explicitScalarVariant=!!variant&&!c.chart_type&&['line','area','bar'].includes(type??'line')&&c.series_in_graph.every(s=>['line','area','column'].includes(s.type??'line'))&&!this.presentation.bar?.horizontal;
  if(type!==undefined&&!explicitScalarVariant&&!((type==='heatmap'||type==='radar'||type==='treemap'||structuredKind(type))&&(!c.chart_type||c.chart_type==='line'))&&!((type==='polarArea'||type==='treemap')&&c.chart_type==='pie')&&type!==(c.chart_type??'line')&&!(type==='area'&&!c.chart_type&&c.series_in_graph.every(s=>s.type==='area'))&&!(type==='bar'&&!c.chart_type&&c.series_in_graph.every(s=>s.type==='column')))throw Error('Unsupported apex_config.chart.type change of HA data shape');
  const compound=structuredKind(type),brushType=this.brushStyle?.engineType,typedBrush=structuredKind(brushType);
  // The MIT card constructs the brush independently and forwards the same
  // raw GraphEntry rows only to the configured members. Do not reinterpret a
  // shared row as a scalar or as a different tuple arity.
  this.rowKinds=c.series.map(s=>{
   const main=compound?type:undefined,overview=typedBrush?brushType:undefined,inBrush=c.series_in_brush.includes(s);
   if(inBrush&&s.show.in_chart&&main!==overview)throw Error('Structured brush shared series require matching main and overview chart.type');
   return inBrush&&!s.show.in_chart?overview:main;
  });
  const mainParsing=(i:number,presentation=this.presentation):DataParsing|undefined=>{const s=presentation.seriesAppearance?.[c.series_in_graph.indexOf(c.series[i])]?.parsing,root=presentation.parsing;if(!s&&!root)return undefined;return {x:s?.x??root?.x,y:s?.y??root?.y,z:s?.z??root?.z};};
  const variantParsers=c.series.map(()=>[] as {breakpoint:number;mapping:DataParsing;kind?:StructuredKind}[]);
  const parsingFor=(i:number):DataParsing|undefined=>{const s=c.series[i],inBrush=c.series_in_brush.includes(s),main=mainParsing(i),overview=this.brushStyle?.parsing;if(inBrush&&typedBrush){if(s.show.in_chart&&JSON.stringify(main)!==JSON.stringify(overview))throw Error('Structured brush shared series require matching parsing');return s.show.in_chart?main:overview;}return inBrush&&!s.show.in_chart&&compound?undefined:main;};
  for(const [i,s] of c.series.entries()){const mapping=parsingFor(i),kind=this.rowKinds[i];if(kind&&(!s.data_generator||s.group_by.func!=='raw'||s.ignore_history||s.invert||s.statistics||s.transform||s.show.extremas||s.type==='column'||s.type==='area'||s.show.as_duration||c.header?.show_states&&s.show.in_header))throw Error('Structured chart requires raw data_generator tuples and compatible timeline options');if(!mapping)continue;if(!s.data_generator)throw Error('apex_config.parsing requires data_generator for each affected series');if(mapping.z!==undefined&&kind!=='bubble')throw Error('parsing.z requires bubble');if(Array.isArray(mapping.y)&&(!kind||mapping.y.length!==(kind==='bubble'&&mapping.z!==undefined?1:structuredFields[kind].length)))throw Error('Invalid parsing.y field count for chart type');}
  if(typedBrush){const b=this.brushStyle!,bar=b.bar,range=brushType==='rangeBar',dumbbell=range&&bar?.dumbbell&&(!b.markers||Object.keys(b.markers).length===0);
   if(circular||!['line',undefined].includes(c.chart_type)||this.presentation.slope||this.presentation.bar?.horizontal||this.presentation.bar?.funnel||['radar','heatmap','treemap'].includes(type??'')||(b.stacking?.enabled??!!c.stacked)||b.stacking?.type==='100%'||b.fill||b.stroke?.fill||b.stroke?.curve||!dumbbell&&(b.markers||b.markerSize!==undefined)||c.series_in_brush.some(s=>c.experimental?.color_threshold&&s.color_threshold?.length)||b.candlestick&&brushType!=='candlestick'||b.boxPlot&&brushType!=='boxPlot'||b.bubble&&brushType!=='bubble'||bar&&!range||bar&&(bar.horizontal||bar.rangeGroupRows||bar.distributed||bar.ranges||bar.background!==undefined||bar.total||bar.radiusWhenStacked||bar.dumbbellColors&&(!bar.dumbbell||bar.dumbbellColors.length!==c.series_in_brush.length)))throw Error('Unsupported structured brush geometry, stacking or paint');
  }
  if(this.presentation.candlestick&&type!=='candlestick'||this.presentation.boxPlot&&type!=='boxPlot'||this.presentation.bubble&&type!=='bubble')throw Error('Structured plotOptions require matching chart.type');
  if((this.presentation.tooltip?.zTitle!==undefined||this.presentation.tooltip?.zFormatter)&&type!=='bubble')throw Error('tooltip.z requires bubble chart');
  // Ordinary horizontal bars retain logical X data/time; selectionDrawn
  // maps the horizontal rectangle fraction to that X domain. Restrict
  // this contract to independent fixed linear domains and X selection.
  const horizontalBarGesture=type==='bar'&&!!this.presentation.bar?.horizontal&&!c.yaxis&&!stacked&&!hasBrush&&!this.presentation.responsive?.length&&!this.presentation.bar.funnel&&c.series_in_graph.every(s=>s.type==='column')&&this.presentation.x?.min!==undefined&&this.presentation.x.max!==undefined&&this.presentation.x.max>this.presentation.x.min&&this.presentation.x.range===undefined&&this.presentation.x.axisType!=='category'&&this.legacyAxes?.length===1&&this.legacyAxes.every(a=>!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter&&a.min!==undefined&&a.max!==undefined&&a.max>a.min)&&(!this.presentation.selection?.enabled||this.presentation.selection.axisType==='x'&&!this.presentation.selection.y)&&!this.presentation.linkedBrush?.autoScaleY&&!this.presentation.zoom?.enabled;
  const horizontalRangeGesture=type==='rangeBar'&&!!this.presentation.bar?.horizontal&&!c.yaxis&&!this.presentation.responsive?.length&&!hasBrush&&this.legacyAxes?.length===1&&this.legacyAxes.every(a=>!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter&&a.min!==undefined&&a.max!==undefined&&a.max>a.min)&&!this.presentation.zoom?.autoScaleY&&!this.presentation.selection?.y;
  // Data.js sets isRangeBar only for horizontal rangeBar. Vertical range
  // columns follow ordinary logical X and per-mapped-axis Y rectangle ratios.
  // Native HA history bounds and explicit raw automatic axes may use the
  // actual native extent; reversed/log/callback and unresolved nice gestures
  // remain distinct contracts. Do not infer a rectangle from tuple primary Y.
  const tupleGestureAxes=this.legacyAxes??c.yaxis?.map(a=>translateAxis(a.apex_config,'yaxis.apex_config'))??[{}];
  const linearGestureAxes=(axes:readonly AxisPresentation[])=>axes.length>0&&axes.every(a=>!a.log&&(a.min===undefined||a.max===undefined||a.max>a.min));
  // Complete responsive variants are recursively validated below. Allow a
  // structured variant to replace axis topology and gesture mode, not data
  // shape by inference; each variant still passes the same geometry guards.
  const responsiveTupleGesture=!this.presentation.responsive?.length||this.presentation.responsive.every(r=>structuredKind(r.options.engineType??type)&&!r.options.bar?.horizontal&&!r.options.linkedBrush?.enabled&&!r.options.group);
  const linearTupleGesture=compound&&!this.presentation.bar?.horizontal&&!hasBrush&&responsiveTupleGesture&&!this.presentation.linkedBrush?.enabled&&!this.presentation.group&&linearGestureAxes(tupleGestureAxes);
  const positiveTupleLog=compound&&!c.yaxis&&!this.presentation.bar?.horizontal&&!hasBrush&&responsiveTupleGesture&&!this.presentation.linkedBrush?.enabled&&!this.presentation.group&&tupleGestureAxes.some(a=>a.log)&&tupleGestureAxes.every(a=>(a.min===undefined||a.max===undefined||a.max>a.min)&&(!a.log||!a.minFormatter&&!a.maxFormatter&&(a.min===undefined||a.min>0)&&(a.max===undefined||a.max>0)));
  const structuredMultiZoom=(linearTupleGesture||positiveTupleLog)&&!this.presentation.selection?.enabled&&this.presentation.zoom?.wheel===false&&this.presentation.zoom.initialMode==='zoom'&&!this.presentation.zoom.autoScaleY;
  const structuredSelection=(linearTupleGesture||positiveTupleLog)&&!this.presentation.zoom?.enabled;
  // The rangeBar path has one raw point identity per rectangle in the pinned
  // Graphics.pathMouseDown contract. Restrict native point selection/state
  // to a single non-dumbbell range series without simultaneous gestures.
  const rangePointInteraction=type==='rangeBar'&&c.series_in_graph.length===1&&!this.presentation.bar?.dumbbell&&!hasBrush&&!this.presentation.zoom?.enabled&&!this.presentation.selection?.enabled&&!this.presentation.linkedBrush?.enabled&&!this.presentation.responsive?.length&&!this.presentation.group;
  if(compound){const p=this.presentation,dumbbellSize=type==='rangeBar'&&p.bar?.dumbbell&&(!p.markers||Object.keys(p.markers).length===0);if(circular||stacked||hasBrush&&(p.bar?.horizontal||p.zoom?.enabled)||p.group||p.zoom?.enabled&&((p.zoom.axisType==='y'||p.zoom.axisType==='xy')&&!structuredMultiZoom||type==='rangeBar'&&p.bar?.horizontal&&!horizontalRangeGesture)||p.selection?.enabled&&(p.selection.axisType!=='x'&&!structuredSelection||!!p.bar?.horizontal&&!horizontalRangeGesture||!!p.zoom?.enabled)||p.bar&&type!=='rangeBar'||p.pie||p.radial||p.polarArea||p.heatmap||p.radar||p.treemap||p.forecast?.count||p.lineThreshold||p.annotations?.length||p.fill||p.stroke?.fill||p.stroke?.curve||p.states&&!rangePointInteraction||!dumbbellSize&&(p.markers||p.markerSize!==undefined)||p.markerHoverSize!==undefined||p.events?.markerClick||p.events?.dataPointSelection&&!rangePointInteraction||c.header?.show_states||hasMainThresholds)throw Error('Structured chart requires raw data_generator tuples and compatible timeline options');}
  const rangeOptions=this.presentation.bar;
  if(rangeOptions&&(rangeOptions.rangeOverlap!==undefined||rangeOptions.rangeGroupRows!==undefined||rangeOptions.dumbbell!==undefined||rangeOptions.dumbbellColors)&&type!=='rangeBar')throw Error('Range bar options require chart.type rangeBar');
  if(type==='rangeBar'&&rangeOptions){if(rangeOptions.rangeGroupRows&&!rangeOptions.horizontal||rangeOptions.dumbbellColors&&!rangeOptions.dumbbell||rangeOptions.dumbbellColors&&rangeOptions.dumbbellColors.length!==c.series_in_graph.length||rangeOptions.distributed||rangeOptions.ranges||rangeOptions.background!==undefined||rangeOptions.total||rangeOptions.radiusWhenStacked)throw Error('Unsupported rangeBar grouping, styling or endpoint colors');if(rangeOptions.horizontal&&(this.legacyAxes&&this.legacyAxes.length!==1||c.yaxis&&c.yaxis.length!==1||this.presentation.x?.min!==undefined||this.presentation.x?.max!==undefined||this.presentation.x?.range!==undefined||this.presentation.x?.interval!==undefined||this.presentation.x?.axisType==='numeric'||this.presentation.events?.xAxisLabelClick||c.now?.show))throw Error('Unsupported horizontal rangeBar numeric bounds, axis events or multiple axes');}
  if(this.presentation.radar&&type!=='radar')throw Error('Unsupported plotOptions.radar outside radar');
  const funnel=this.presentation.bar?.funnel,slope=this.presentation.slope;
  if(this.presentation.bar?.funnel3d!==undefined&&!funnel)throw Error('isFunnel3d requires isFunnel');
  if(slope||funnel){const p=this.presentation,x=p.x;if(circular||compound||type==='heatmap'||type==='radar'||type==='treemap'||stacked||hasBrush||c.now?.show||p.zoom?.enabled||p.selection?.enabled||p.group||p.linkedBrush?.enabled||p.annotations?.length||p.forecast?.count||p.lineThreshold||p.fill||p.sparkline||p.states||p.markers?.discrete?.length||hasMainThresholds||c.series_in_graph.some(s=>s.show.extremas)||x&&(x.min!==undefined||x.max!==undefined||x.range!==undefined||x.interval!==undefined||x.crosshair||x.pointerLabel||x.floating||x.axisType==='numeric')||slope&&funnel)throw Error('Unsupported slope/funnel with incompatible axis, data or interaction options');}
  if(slope&&(c.series_in_graph.some(s=>(s.type??'line')!=='line')||c.chart_type==='scatter'||this.presentation.bar))throw Error('Slope chart requires line series');
  if(funnel&&(!this.presentation.bar?.horizontal||c.series_in_graph.length!==1||c.series_in_graph.some(s=>s.type!=='column'||s.invert||c.experimental?.hidden_by_default&&s.show.hidden_by_default)||this.presentation.legend?.markerClick||this.presentation.events?.xAxisLabelClick||this.presentation.events?.dataPointSelection||this.presentation.bar?.background!==undefined||this.presentation.bar?.total||this.presentation.bar?.ranges||this.presentation.stroke?.fill||this.presentation.stroke?.dash!==undefined||this.presentation.markers||this.presentation.markerSize!==undefined||this.presentation.markerHoverSize!==undefined||c.yaxis||this.legacyAxes||this.presentation.grid))throw Error('Funnel requires one horizontal column series without numeric axes or incompatible styling');
  const decorationAxes=this.legacyAxes??c.yaxis?.map(a=>translateAxis(a.apex_config,'yaxis.apex_config'))??[],shift=(v:readonly number[]|undefined)=>!!v?.some(n=>n!==0),deco=this.presentation.x;
  if(shift(deco?.offset)||(deco?.border?.span!==undefined&&deco.border.span!=='100%')||shift(deco?.border?.offset)||shift(deco?.ticksStyle?.offset)||shift(this.presentation.grid?.verticalOffset)||shift(this.presentation.grid?.horizontalOffset)||decorationAxes.some(a=>shift(a.border?.offset)||shift(a.ticksStyle?.offset))){
   const p=this.presentation,xTicks=shift(deco?.offset)||shift(deco?.ticksStyle?.offset)||shift(p.grid?.verticalOffset),yTicks=shift(p.grid?.horizontalOffset)||decorationAxes.some(a=>shift(a.ticksStyle?.offset));
   // Runtime shifted ticks read the native scale after each layout. Initial
   // fixed numeric bounds/steps are still required; no new nice-scale math.
   if(circular||compound||slope||funnel||type==='heatmap'||type==='radar'||type==='treemap'||hasBrush&&xTicks&&(deco?.axisType==='numeric'||shift(deco?.offset))||p.bar?.horizontal||p.sparkline||deco?.floating||decorationAxes.some(a=>yTicks&&a.log&&(a.minFormatter||a.maxFormatter)||a.showAlways!==undefined||a.showForNull!==undefined))throw Error('Unsupported shifted axis decorations with incompatible geometry or dynamic axes');
   if(shift(deco?.offset)&&(deco?.axisType==='numeric'&&(deco.min===undefined||deco.max===undefined||deco.interval===undefined)||deco?.labelColors?.length||deco.trim||deco.labelMaxHeight!==undefined||deco.labelMinHeight!==undefined||p.events?.xAxisLabelClick||deco.crosshair||deco.pointerLabel))throw Error('Shifted X axis group requires compatible datetime or explicit numeric bounds and stepSize without incompatible label or pointer options');
   if((shift(deco?.ticksStyle?.offset)||shift(p.grid?.verticalOffset))&&deco?.axisType==='numeric'&&deco.interval===undefined)throw Error('Shifted X ticks/grid require numeric xaxis with explicit stepSize');
   if(decorationAxes.some((a,i)=>(shift(a.ticksStyle?.offset)||i===0&&shift(p.grid?.horizontalOffset))&&!a.log&&(!a.interval||a.nice||a.minFormatter||a.maxFormatter))||shift(p.grid?.horizontalOffset)&&!decorationAxes.length)throw Error('Shifted Y ticks/grid require explicit yaxis.stepSize');
  }
  const xType=this.presentation.x?.axisType,categoryLabels=this.presentation.x?.categories||this.presentation.x?.overwriteCategories;
  if((xType==='category'||categoryLabels)&&type!=='heatmap'&&type!=='radar'&&!slope&&!funnel)throw Error('Unsupported apex_config.xaxis category labels outside heatmap/radar');
  if((this.presentation.x?.categoryGroups||this.presentation.x?.tickPlacement!==undefined||this.presentation.x?.allTicks)&&type!=='heatmap'&&!(slope&&!this.presentation.x?.categoryGroups))throw Error('Unsupported categorical tick/group options outside heatmap');
  if(xType==='numeric'&&(circular||type==='heatmap'||type==='radar'))throw Error('Unsupported numeric xaxis outside normal timeline');
  if(this.presentation.x?.decimals!==undefined&&xType!=='numeric')throw Error('Unsupported xaxis.decimalsInFloat without numeric axis');
  if(type==='radar'){const p=this.presentation,x=p.x;if(circular||stacked||hasBrush||c.now?.show||p.zoom?.enabled||p.group||p.selection?.enabled||p.linkedBrush?.enabled||p.bar||p.pie||p.radial||p.polarArea||p.heatmap||p.forecast?.count||p.lineThreshold||p.annotations?.length||p.states||p.sparkline||hasMainThresholds||c.series_in_graph.some(s=>s.show.extremas||s.type==='column'||s.type==='area')||p.stroke?.fill||p.markers?.discrete?.length||p.markers?.onClick||p.markers?.onDblClick||p.events?.markerClick||p.events?.dataPointSelection||p.events?.xAxisLabelClick||p.grid||x&&(x.min!==undefined||x.max!==undefined||x.range!==undefined||x.interval!==undefined||x.crosshair||x.pointerLabel||x.floating||x.position||x.title||x.border||x.ticksStyle)||this.legacyAxes&&this.legacyAxes.length!==1||c.yaxis&&c.yaxis.length!==1||this.legacyAxes?.some(a=>a.log||a.minFormatter||a.maxFormatter)||c.yaxis?.some(a=>{const x=translateAxis(a.apex_config,'yaxis.apex_config');return x.log||x.minFormatter||x.maxFormatter;}))throw Error('Unsupported radar with incompatible geometry, axis or point-level interactions');}
  if(this.presentation.heatmap&&type!=='heatmap')throw Error('Unsupported plotOptions.heatmap outside heatmap');
  if(type==='heatmap'){const p=this.presentation,x=p.x,axes=this.legacyAxes??c.yaxis?.map(a=>translateAxis(a.apex_config,'yaxis.apex_config'))??[];if(circular||stacked||hasBrush||axes.length>1||c.yaxis?.some(a=>a.min!==undefined||a.max!==undefined||a.align_to!==undefined)||axes.some(a=>a.min!==undefined||a.max!==undefined||a.log||a.interval!==undefined||a.ticks!==undefined||a.minFormatter||a.maxFormatter||a.floating||a.pointerLabel||a.crosshair||a.nice)||c.now?.show||p.zoom?.enabled||p.group||p.selection?.enabled||p.linkedBrush?.enabled||p.bar||p.pie||p.radial||p.polarArea||p.forecast?.count||p.lineThreshold||p.markers||p.markerSize!==undefined||p.fill||p.annotations?.length||p.sparkline||hasMainThresholds||c.series_in_graph.some(s=>s.show.extremas||s.type==='column'||s.type==='area')||p.stroke&&(p.stroke.curve!==undefined||p.stroke.dash!==undefined||p.stroke.fill!==undefined||p.stroke.cap!==undefined)||x&&(x.min!==undefined||x.max!==undefined||x.range!==undefined||x.interval!==undefined||x.crosshair||x.pointerLabel||x.floating))throw Error('Unsupported heatmap with timeline-only geometry, data transformations or interactions');}
  if(this.presentation.treemap&&type!=='treemap')throw Error('Unsupported plotOptions.treemap outside treemap');
  if(type==='treemap'){const p=this.presentation;if(circular&&p.treemap?.seriesTitle||!circular&&(c.yaxis||this.legacyAxes||hasBrush||c.now?.show||p.zoom?.enabled||p.selection?.enabled||p.group||p.linkedBrush?.enabled||p.annotations?.length||p.x||p.grid||p.forecast?.count||p.lineThreshold||p.bar||p.markers||p.markerSize!==undefined||p.markerHoverSize!==undefined||stacked||c.series_in_graph.some(s=>s.type==='column'||s.type==='area'||s.show.extremas))||p.events?.markerClick||p.events?.xAxisLabelClick||p.pie||p.radial||p.polarArea||p.states||p.fill||p.legend?.show===true||p.legend?.markerClick||p.events?.legendClick||p.events?.dataPointSelection||p.stroke?.cap||p.stroke?.dash!==undefined||c.series_in_graph.some(s=>c.experimental?.hidden_by_default&&s.show.hidden_by_default))throw Error('Unsupported treemap with incompatible geometry, legend or point selection');}
  if(this.presentation.polarArea&&type!=='polarArea')throw Error('Unsupported plotOptions.polarArea outside polarArea');
  if(type==='polarArea'&&(this.presentation.pie||this.presentation.radial))throw Error('Unsupported polarArea with pie/radial geometry');
  if(labels?.length&&type!=='radar'&&(!circular||labels.length!==c.series_in_graph.length))throw Error('Invalid apex_config.labels: circular labels must match visible series');
  const customBars=!!this.presentation.bar?.hideZeroBarsWhenGrouped||!!meta?.some(s=>s.data?.some(d=>d.goals?.length||d.columnWidthOffset!==undefined||d.barHeightOffset!==undefined));
  if(customBars){const p=this.presentation,b=p.bar;if(circular||compound||slope||funnel||type==='heatmap'||type==='radar'||type==='treemap'||stacked||c.series_in_graph.some(s=>s.type!=='column'||s.invert||s.show.extremas)||hasBrush||hasMainThresholds||c.now?.show||p.zoom?.enabled||p.selection?.enabled||p.group||p.linkedBrush?.enabled||p.annotations?.length||p.forecast?.count||p.states||p.events?.dataPointSelection||p.sparkline||b?.background!==undefined||decorationAxes.length>1||decorationAxes.some(a=>a.log||a.floating||a.showAlways!==undefined||a.showForNull!==undefined)||meta?.some(s=>s.data?.some(d=>(b?.horizontal?d.columnWidthOffset!==undefined:d.barHeightOffset!==undefined))))throw Error('Unsupported custom grouped bar geometry with incompatible axis, paint, point offsets or interactions');}
  if(meta){if(circular||meta.length>c.series_in_graph.length)throw Error('Unsupported apex_config.series: timeline metadata must match visible HA series');for(const [i,s] of meta.entries()){const kind=c.chart_type==='scatter'?'scatter':c.series_in_graph[i]?.type??'line';if(s.kind&&s.kind!==kind)throw Error('Unsupported apex_config.series['+i+'].type change of HA data shape');if(s.group!==undefined&&(!stacked||mixed&&onlyBar&&kind!=='column'))throw Error('Unsupported apex_config.series['+i+'].group without compatible stacking');if(s.data?.length){const p=this.presentation;if(kind!=='column'||compound||type==='heatmap'||type==='radar'||type==='treemap'||type==='polarArea'||p.bar?.horizontal&&!customBars||p.bar?.funnel||stacked||hasBrush||p.forecast?.count||p.states||!customBars&&(p.fill||p.bar?.distributed||p.bar?.ranges?.length)||c.experimental?.color_threshold&&c.series_in_graph[i]?.color_threshold?.length)throw Error('Unsupported apex_config.series['+i+'].data point overlays outside ordinary unstacked vertical columns with simple series paint');}}}
  const forecast=this.presentation.forecast;
  // Bar.draw applies forecast fill-opacity after the per-rectangle paint is
  // selected. Independent nonstacked columns can preserve that paint and
  // multiply its alpha without dimming the forecast stroke.
  const complexColumnForecast=!hasBrush&&!this.presentation.responsive?.length&&!this.presentation.states&&!this.presentation.fill?.image&&!customBars&&!meta?.some(s=>s.data?.length)&&c.series_in_graph.every(s=>s.type==='column');
  if(forecast?.count&&(circular||c.chart_type==='scatter'||stacked||this.presentation.group||this.presentation.events?.dataPointSelection||!complexColumnForecast&&(this.presentation.gradient||this.presentation.fill?.pattern)||this.presentation.markers?.discrete?.length||hasMainThresholds&&!(complexColumnForecast&&!this.presentation.gradient&&!this.presentation.fill?.pattern)))throw Error('Unsupported forecastDataPoints with circular, scatter, stacked, grouped, selected or complex-colored charts');
  if(this.presentation.bar?.total?.enabled&&(!stacked||!c.series_in_graph.some(s=>s.type==='column')||mixed&&!onlyBar))throw Error('Unsupported bar total outside compatible column stacks');
  const z=this.presentation.zoom;
  // Raw linear nice windows can resolve independent authored steps and default
  // tick budgets. Mixed raw and nice mapped axes share the first resolved
  // interval count. Native history bounds are fixed overrides.
  const niceAxes=(axes:readonly AxisPresentation[])=>axes.every(a=>!a.nice||(!a.log||!a.minFormatter&&!a.maxFormatter)&&(a.ticks===undefined||Number.isInteger(a.ticks)&&a.ticks>0)&&(a.interval===undefined||a.interval>0)&&(a.min===undefined||a.max===undefined||a.max>a.min) );
  const responsiveTupleWindow=z?.axisType!=='y'&&z?.axisType!=='xy'&&responsiveTupleGesture;
  const standaloneTupleLog=!c.yaxis&&!this.presentation.bar?.horizontal&&z?.axisType!=='y'&&z?.axisType!=='xy'&&decorationAxes.length>0&&decorationAxes.every(a=>!a.log||!a.minFormatter&&!a.maxFormatter&&(a.min===undefined||a.min>0)&&(a.max===undefined||a.max>0));
  if(compound&&z?.enabled&&z.autoScaleY&&(this.presentation.responsive?.length&&!responsiveTupleWindow||decorationAxes.some(a=>a.log&&!standaloneTupleLog)||!niceAxes(decorationAxes)))throw Error('Structured chart autoscale requires compatible linear raw or automatic native bounds');
  if(this.presentation.linkedBrush?.enabled&&(circular||hasBrush||this.presentation.bar?.horizontal&&!horizontalRangeGesture&&!horizontalBarGesture||this.presentation.group||z?.enabled||stacked||this.presentation.sparkline))throw Error('Unsupported chart.brush with circular, HA overview, horizontal, grouped, zoom, stacked or sparkline source');
  if(z?.enabled&&(z.axisType==='y'||z.axisType==='xy'||z.autoScaleY)){
   const logAxis=decorationAxes.find(a=>a.log),multi=(c.yaxis?.length??this.legacyAxes?.length??1)>1,scalarMulti=multi&&!compound&&z.axisType!=='y'&&z.axisType!=='xy'&&!this.presentation.responsive?.length&&!this.presentation.bar?.horizontal&&!decorationAxes.some(a=>a.log||a.nice||a.minFormatter||a.maxFormatter);
   const multiGesture=multi&&(!compound||structuredMultiZoom)&&(z.axisType==='y'||z.axisType==='xy')&&(!this.presentation.responsive?.length||compound&&(linearTupleGesture||positiveTupleLog))&&!this.presentation.bar?.horizontal&&!this.presentation.selection?.enabled&&!this.presentation.linkedBrush?.enabled&&z.wheel===false&&z.initialMode==='zoom'&&decorationAxes.every(a=>compound||!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter);
   const logGesture=compound?positiveTupleLog&&structuredMultiZoom:!!logAxis&&!multi&&!c.yaxis&&!this.presentation.responsive?.length&&!this.presentation.bar?.horizontal&&!this.presentation.selection?.enabled&&!this.presentation.linkedBrush?.enabled&&!this.presentation.group&&!z.autoScaleY&&z.wheel===false&&z.initialMode==='zoom'&&(!logAxis.nice||compound&&positiveTupleLog)&&(!logAxis.reversed||compound&&positiveTupleLog)&&!logAxis.minFormatter&&!logAxis.maxFormatter&&(logAxis.min===undefined||logAxis.min>0)&&(logAxis.max===undefined||logAxis.max>0)&&(logAxis.min===undefined||logAxis.max===undefined||logAxis.max>logAxis.min);
   if(circular||hasBrush||stacked||(multi&&!scalarMulti&&!multiGesture&&(!compound||z.axisType==='y'||z.axisType==='xy'))||logAxis&&(!logGesture&&(z.axisType==='y'||z.axisType==='xy')||logAxis.minFormatter||logAxis.maxFormatter))throw Error('Unsupported y/xy zoom or autoScaleYaxis with multiple, incompatible log, stacked, brush or circular axes');
   if(z.autoScaleY&&!scalarMulti&&!compound&&c.yaxis?.some(a=>a.align_to!==undefined||[a.min,a.max].some(v=>typeof v==='string'&&v!=='auto')))throw Error('Unsupported autoScaleYaxis with aligned, soft or offset native bounds');
  }
  if(this.presentation.group&&(!this.presentation.zoom?.enabled||circular||hasBrush||this.presentation.bar?.horizontal||z?.axisType==='y'||z?.axisType==='xy'))throw Error('Unsupported apex_config.chart.group without normal timeline x zoom');
  const selection=this.presentation.selection;
  // The reference assigns each mapped series the resolved scale endpoints
  // before calculating its Y ratio. Standalone linear selection can use
  // each actual native axis extent, including HA-resolved history bounds.
  // Multi-axis zoom, authored initial rectangles, reversed/log axes and
  // explicit nice/formatter variants retain their existing restrictions.
  const multiSelection=!!selection?.enabled&&!z?.enabled&&!stacked&&!compound&&!this.presentation.responsive?.length&&!selection.x&&!selection.y&&decorationAxes.length>1&&decorationAxes.every(a=>!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter);
  const logSelection=compound?positiveTupleLog&&structuredSelection:!!selection?.enabled&&!z?.enabled&&!stacked&&!c.yaxis&&!this.presentation.responsive?.length&&!this.presentation.linkedBrush?.enabled&&(!selection.x&&!selection.y||compound&&positiveTupleLog)&&this.legacyAxes?.length===1&&this.legacyAxes.every(a=>a.log&&(!a.nice||compound&&positiveTupleLog)&&(!a.reversed||compound&&positiveTupleLog)&&!a.minFormatter&&!a.maxFormatter&&(a.min===undefined||a.min>0)&&(a.max===undefined||a.max>0)&&(a.min===undefined||a.max===undefined||a.max>a.min));
  if(selection?.enabled&&(circular||hasBrush||this.presentation.bar?.horizontal&&!horizontalRangeGesture&&!horizontalBarGesture||selection.axisType!=='x'&&((c.yaxis?.length??this.legacyAxes?.length??1)!==1&&!multiSelection&&!structuredSelection||!logSelection&&(this.legacyAxes?.some(a=>a.log)||c.yaxis?.some(a=>translateAxis(a.apex_config,'yaxis.apex_config').log)))))throw Error('Unsupported chart.selection with circular, brush, horizontal, multiple or log Y axes');
  if(this.presentation.sparkline&&(circular||z?.enabled||selection?.enabled||hasBrush||(this.presentation.annotations?.length||this.presentation.freeText?.length||this.presentation.freeImages?.length)))throw Error('Unsupported chart.sparkline with circular, zoom, selection, brush or annotations');
  if(this.presentation.shadow?.series?.some(i=>i>=c.series_in_graph.length))throw Error('Invalid chart.dropShadow.enabledOnSeries');

  if(this.presentation.events?.brushScrolled&&!hasBrush&&!this.presentation.linkedBrush?.enabled)throw Error('Unsupported chart.events.brushScrolled without experimental.brush');
  if(this.presentation.events?.xAxisLabelClick&&(circular||this.presentation.bar?.horizontal))throw Error('Unsupported chart.events.xAxisLabelClick outside vertical timeline');
  if(this.presentation.events?.selection&&!selection?.enabled)throw Error('Unsupported chart.events.selection without chart.selection.enabled');
  if(z?.area&&hasBrush)throw Error('Unsupported zoomedArea with brush overview');
  for(const event of ['zoomed','beforeZoom','beforeResetZoom','scrolled'] as const)if(this.presentation.events?.[event]&&(!this.presentation.zoom?.enabled||circular))throw Error('Unsupported apex_config.chart.events.'+event+' without timeline zoom');
  // Radial progress has native pointer events but no selected graphic
  // binding. The renderer owns the reference's single logical series of
  // ring ordinals and projects the active paint onto the progress path.
  if(this.presentation.legend?.markerClick&&(this.presentation.legend.toggle===false||this.presentation.legend.customItems))throw Error('Unsupported legend.markers.onClick with noninteractive legend');
  if(this.presentation.legend?.customItems&&this.presentation.legend.customItems.length!==c.series_in_graph.length)throw Error('Invalid apex_config.legend.customLegendItems series count');
  if(this.presentation.theme?.monochrome?.enabled&&this.presentation.bar?.distributed)throw Error('Unsupported monochrome with distributed bars');
  if(this.presentation.pie&&!['pie','donut'].includes(c.chart_type))throw Error('Unsupported plotOptions.pie outside pie/donut');
  if((this.presentation.pie?.hole!==undefined||this.presentation.pie?.holeBackground!==undefined||this.presentation.pie?.labels)&&c.chart_type!=='donut')throw Error('Unsupported plotOptions.pie.donut.size outside donut');
  if(this.presentation.radial&&c.chart_type!=='radialBar')throw Error('Unsupported plotOptions.radialBar outside radialBar');
  // Horizontal source annotations use physical X = numeric bar value, not
  // the timeline domain (Helpers.getX1X2 invertAxis). Ordinal Y, point
  // annotations and custom overlays need a separate coordinate contract.
  const horizontalValueAnnotations=type==='bar'&&!stacked&&!hasBrush&&!this.presentation.responsive?.length&&(c.yaxis?.length??this.legacyAxes?.length??1)===1&&!decorationAxes.some(a=>a.log)&&this.presentation.annotations?.every(a=>a.axis==='x'&&!a.offsetX&&!a.offsetY&&a.width===undefined&&!a.labelStyle?.events&&a.labelStyle?.position!=='center');
  if(type!=='rangeBar'&&this.presentation.bar?.horizontal&&(c.series_in_graph.some(s=>s.type!=='column')||hasBrush||c.now?.show||this.presentation.annotations?.length&&!horizontalValueAnnotations||this.presentation.zoom?.enabled||c.series_in_graph.some(s=>s.show.extremas)))throw Error('Unsupported horizontal bars with mixed series, brush, zoom, annotations, extrema or now marker');
  // Both Bar and BarStacked call Helpers.getPathFillColor on the raw member
  // value before Fill creates paint. Normal signed stacks retain that value;
  // percentage stacks have a distinct transformed-value/path contract.
  // The range-selected fill/outline is now projected independently, so
  // ordinary nonzero borders no longer require a separate paint guard.
  const normalStackPaint=stacked&&!percentStack&&type==='bar'&&!this.presentation.responsive?.length&&!this.presentation.states&&!meta?.some(s=>s.data?.length||s.color)&&c.series_in_graph.every(s=>s.type==='column');
  // Theme.pushExtraColors repeats the generated color/callback array by
  // point ordinal. For an explicit all-column chart there is no combo
  // branch that indexes a nonexistent series object by that ordinal.
  const thresholdBarPaint=hasMainThresholds&&type==='bar'&&(!stacked||normalStackPaint)&&!hasBrush&&!customBars&&!this.presentation.responsive?.length&&!meta?.some(s=>s.color||s.data?.length)&&c.series_in_graph.every(s=>s.type==='column')&&!this.presentation.fill?.image&&!Array.isArray(this.presentation.fill?.pattern?.style);
  const rangePaint=type!=='rangeBar'&&(!stacked||normalStackPaint)&&!hasBrush&&!customBars&&(!hasMainThresholds||thresholdBarPaint)&&c.series_in_graph.every(s=>s.type==='column')&&!this.presentation.fill?.image;
  const distributedPaint=rangePaint&&type==='bar'&&!meta?.some(s=>s.data?.length||s.color)&&(typeof this.presentation.fill?.opacity==='number'||!this.presentation.gradient&&!this.presentation.fill?.pattern)&&!Array.isArray(this.presentation.fill?.pattern?.style)&&!Array.isArray(this.presentation.gradient?.from)&&!Array.isArray(this.presentation.gradient?.to)&&!Array.isArray(this.presentation.gradient?.colorStops?.[0]);
  if(this.presentation.bar?.distributed&&(stacked&&!(normalStackPaint&&rangePaint)||(!distributedPaint&&(this.presentation.gradient||this.presentation.fill?.pattern||this.presentation.bar.ranges?.length))||c.experimental?.color_threshold&&c.series_in_graph.some(s=>s.color_threshold?.length)&&!thresholdBarPaint))throw Error('Unsupported distributed bars with stacking, complex fill or color ranges');
  if(type!=='rangeBar'&&this.presentation.bar&&c.series_in_graph.every(s=>s.type!=='column'))throw Error('Unsupported plotOptions.bar without column series');
  if(this.presentation.lineThreshold&&(circular||c.chart_type==='scatter'||c.series_in_graph.every(s=>s.type==='column')||stacked||hasBrush||this.presentation.forecast?.count||this.presentation.gradient||this.presentation.fill?.pattern||c.experimental?.color_threshold&&c.series_in_graph.some(s=>s.color_threshold?.length)))throw Error('Unsupported plotOptions.line.colors with non-line/area, stacked, brush, forecast or conflicting color configuration');
  if(this.presentation.areaFillTo!==undefined&&(circular||c.chart_type==='scatter'||c.series_in_graph.every(s=>s.type!=='area')||this.presentation.areaFillTo==='end'&&(stacked||hasBrush)))throw Error('Unsupported plotOptions.area.fillTo outside compatible area chart');
  if(this.presentation.bar?.ranges?.length&&(!rangePaint&&this.presentation.gradient||c.experimental?.color_threshold&&c.series_in_graph.some(s=>s.type==='column'&&s.color_threshold?.length)&&!thresholdBarPaint))throw Error('Unsupported bar color ranges with gradient or color_threshold');
  const radialCap=c.chart_type==='radialBar'&&this.presentation.stroke&&Object.keys(this.presentation.stroke).every(k=>k==='cap')&&this.presentation.stroke.cap!=='square';
  const sectorStroke=circular&&c.chart_type!=='radialBar'&&this.presentation.stroke&&Object.keys(this.presentation.stroke).every(k=>['show','width','dash','colors','cap'].includes(k));
  if(circular&&((this.presentation.stroke&&!radialCap&&!sectorStroke)||this.presentation.markerHoverSize!==undefined||this.presentation.annotations?.length||this.presentation.minimal||this.presentation.tooltip?.dateFormat||this.presentation.tooltip?.xFormatter||this.presentation.tooltip?.showX!==undefined||hasBrush||c.yaxis||this.legacyAxes||c.now?.show||stacked||this.presentation.zoom?.enabled||this.presentation.x||this.presentation.grid||this.presentation.bar||this.presentation.markerSize!==undefined||this.presentation.markers))throw Error('Unsupported timeline presentation for circular chart');
  if(stacked&&(circular||c.chart_type==='scatter'||c.series_in_graph.some(s=>!['column','area','line'].includes(s.type??'line'))||this.legacyAxes?.some(a=>a.log)||c.yaxis?.some(a=>translateAxis(a.apex_config,'yaxis.apex_config').log)))throw Error('Unsupported stacked circular, scatter or log axes');
  if(percentStack&&(c.series_in_graph.some(s=>s.invert||s.show.extremas||!!(c.experimental?.color_threshold&&s.color_threshold?.length))||this.presentation.annotations?.length||this.presentation.bar?.ranges?.length||this.presentation.x?.floating||this.presentation.selection?.enabled||c.yaxis?.some(a=>a.align_to!==undefined||[a.min,a.max].some(v=>typeof v==='string'&&v!=='auto')||!!translateAxis(a.apex_config,'yaxis.apex_config').minFormatter||!!translateAxis(a.apex_config,'yaxis.apex_config').maxFormatter)||this.legacyAxes?.some(a=>a.minFormatter||a.maxFormatter)))throw Error('Unsupported percentage stacking with inversions, extrema, thresholds, annotations or dynamic Y bounds');
  c.series.forEach((s,i)=>{
   nativeKeys(s,seriesAllowed,'series['+i+'].');nativeKeys(s.show,showAllowed,'series['+i+'].show.');
   nativeKeys(s.group_by,new Set(['duration','func','fill','start_with_last']),'series['+i+'].group_by.');
   if(s.statistics)nativeKeys(s.statistics,new Set(['type','period','align']),'series['+i+'].statistics.');
   precision(s);
   // The pinned MIT formatter uses percent only in pie/donut. On a timeline
   // it is the ordinary value branch; pie/donut total is also an ordinary value.
   // Radial labels are independent of every per-series root label mode.
   if(s.color_threshold?.length){


    if(c.experimental?.color_threshold&&s.show.in_chart&&this.presentation.gradient&&!compatibleThresholdFill(this.presentation.fill,c.series_in_graph))throw Error('Unsupported combination: gradient and color_threshold');
    for(const [j,t] of s.color_threshold.entries()){
     nativeKeys(t,new Set(['value','color','opacity']),'series['+i+'].color_threshold['+j+'].');
     if(!Number.isFinite(t.value)||t.opacity!==undefined&&(!Number.isFinite(t.opacity)||t.opacity<0||t.opacity>1))throw Error('Invalid color threshold: series['+i+'].color_threshold['+j+']');
    }
   }
   if((s.min!==undefined||s.max!==undefined)&&c.chart_type!=='radialBar')throw Error('Unsupported series min/max outside radialBar');
   if(c.chart_type==='radialBar'&&(!Number.isFinite(s.min??0)||!Number.isFinite(s.max??100)||(s.min??0)>=(s.max??100)))throw Error('Invalid radialBar min/max: series['+i+']');
   if(circular&&(s.show.extremas||s.invert||s.time_delta||s.stroke_dash!==undefined||s.stroke_width!==undefined||s.curve!==undefined||s.yaxis_id!==undefined))throw Error('Unsupported timeline series option on circular chart: series['+i+']');

   if(s.stroke_dash!==undefined){const dash=Array.isArray(s.stroke_dash)?s.stroke_dash:[s.stroke_dash];if(!dash.length||dash.length>32||dash.some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>1000)||Array.isArray(s.stroke_dash)&&!dash.some(v=>v>0))throw Error('Unsupported series['+i+'].stroke_dash');}
   validateActions(s.header_actions,'series['+i+'].header_actions',s.entity);
   // Without the experimental flag, the pinned card simply does not hide the series.

   if(s.stack_group!==undefined&&(!stacked||mixed&&onlyBar&&s.type!=='column'))throw Error('stack_group requires stacked series');
  });
  const fillKinds=this.presentation.fill?.kind;
  const circularThresholdFill=circular&&!this.presentation.responsive?.length&&!this.presentation.fill?.image&&!this.presentation.gradient&&(fillKinds==='solid'||fillKinds==='pattern'||Array.isArray(fillKinds)||fillKinds===undefined);
  const strokeFill=this.presentation.stroke?.fill;
  // Bar.draw uses the ordinary stroke color, not stroke.fill. A mixed area/column
  // chart can therefore use independent area stroke paint when every column has
  // an explicit zero border and no per-point/custom geometry can restore it.
  const ordinaryColumnStroke=!!strokeFill&&!stacked&&!this.presentation.responsive?.length&&!customBars&&!meta?.some(s=>s.data?.length)&&!this.presentation.bar?.ranges?.length&&!this.presentation.bar?.distributed&&!this.presentation.forecast?.count&&c.series_in_graph.every(s=>s.type==='area'||s.type==='column');
  const mixedAreaStroke=!!strokeFill&&mixed&&!stacked&&!hasBrush&&!this.presentation.responsive?.length&&!customBars&&!meta?.some(s=>s.data?.length)&&c.series_in_graph.some(s=>s.type==='area')&&c.series_in_graph.every((s,i)=>s.type==='area'||s.type==='column'&&(perSeriesValue(this.presentation.stroke?.width,i)??s.stroke_width)===0);
  const thresholdAreaStroke=!!strokeFill&&!strokeFill.image&&!this.presentation.responsive?.length&&!this.presentation.forecast?.count&&!stacked&&c.series_in_graph.every(s=>s.type==='area'||s.type==='column')&&(!c.series_in_graph.some(s=>s.type==='column')||ordinaryColumnStroke);
  // Line._handlePaths uses the same resolved area-outline paint for the
  // forecast clip. Only width/dash differ; bar fill-opacity is independent.
  const forecastAreaStroke=!!strokeFill&&!strokeFill.image&&!stacked&&!hasBrush&&!this.presentation.responsive?.length&&!this.presentation.states&&c.series_in_graph.some(s=>s.type==='area')&&c.series_in_graph.every(s=>s.type==='area'||s.type==='column')&&(!c.series_in_graph.some(s=>s.type==='column')||mixedAreaStroke);
  if(strokeFill&&(circular||this.presentation.lineThreshold||this.presentation.forecast?.count&&!forecastAreaStroke||c.experimental?.color_threshold&&c.series_in_graph.some(s=>s.color_threshold?.length)&&!thresholdAreaStroke||!mixedAreaStroke&&!ordinaryColumnStroke&&c.series_in_graph.some(s=>s.type==='column')||c.chart_type==='scatter'))throw Error('Unsupported stroke.fill outside compatible ordinary timeline line/area/column');
  for(const [name,fill] of [['fill',this.presentation.fill],['stroke.fill',strokeFill]] as const)if(fill){if(Array.isArray(fill.kind)&&fill.kind.length!==c.series_in_graph.length)throw Error('Invalid apex_config.'+name+'.type series count');if(Array.isArray(fill.image?.sources)&&fill.image.sources.length!==c.series_in_graph.length)throw Error('Invalid apex_config.'+name+'.image.src series count');}
  if(this.presentation.fill?.image&&(this.presentation.lineThreshold||this.presentation.forecast?.count||this.presentation.bar?.ranges?.length||this.presentation.bar?.distributed))throw Error('Unsupported image fill with states, forecast, threshold, range or distributed colors');
  if(Array.isArray(fillKinds)&&fillKinds.length!==c.series_in_graph.length)throw Error('Invalid apex_config.fill.type series count');
  if(this.presentation.fill&&!(hasMainThresholds&&compatibleThresholdFill(this.presentation.fill,c.series_in_graph))&&c.series_in_graph.some((s,i)=>!circular&&(c.chart_type==='scatter'||!['line','area','column'].includes(s.type??'line'))))throw Error('Unsupported apex_config.fill for non-area/non-column series');
  if(this.presentation.fill&&hasMainThresholds&&!compatibleThresholdFill(this.presentation.fill,c.series_in_graph)&&!circularThresholdFill)throw Error('Unsupported combination: fill and color_threshold');
  if(this.presentation.markers?.discrete?.some(d=>d.seriesIndex>=c.series_in_graph.length))throw Error('Invalid apex_config.markers.discrete seriesIndex');
  if(this.presentation.fill?.pattern&&!rangePaint&&this.presentation.bar?.ranges?.length)throw Error('Unsupported pattern fill on range-colored chart');
  if(this.presentation.markers&&c.series_in_graph.some(s=>s.type==='column')&&Object.keys(this.presentation.markers).length)throw Error('Unsupported marker styling on column series');
  if(this.presentation.gradient){
   const stops=this.presentation.gradient.colorStops;if(stops&&Array.isArray(stops[0])&&stops.length!==c.series_in_graph.length)throw Error('Invalid apex_config.fill.gradient.colorStops series count');
   if(!circular&&!(hasMainThresholds&&compatibleThresholdFill(this.presentation.fill,c.series_in_graph))&&c.series_in_graph.some((s,i)=>(c.chart_type==='scatter'||!['line','area','column'].includes(s.type??'line'))&&(!Array.isArray(fillKinds)||fillKinds[i]==='gradient')))throw Error('Unsupported apex_config.fill.gradient for non-area/non-column series');
   for(const v of [this.presentation.gradient.from,this.presentation.gradient.to])if(Array.isArray(v)&&v.length>c.series_in_graph.length)throw Error('Invalid apex_config.fill.gradient opacity array exceeds series count');
  }
  const axisCount=c.yaxis?.length??this.legacyAxes?.length??1;
  for(const [i,a] of (this.presentation.annotations??[]).entries())if((a.axisIndex??0)>=axisCount||(a.seriesIndex??0)>=c.series_in_graph.length||!c.series_in_graph.length)throw Error('Invalid apex_config.annotations target: '+i);
  const ids=new Set<string>();
  c.yaxis?.forEach((a,i)=>{nativeKeys(a,axisAllowed,'yaxis['+i+'].');translateAxis(a.apex_config,'yaxis['+i+'].apex_config');if(ids.has(a.id??'default'))throw Error('Duplicate yaxis id');ids.add(a.id??'default');for(const v of [a.min,a.max])parseBound(v);if(a.align_to!==undefined&&(!Number.isFinite(a.align_to)||a.align_to<=0))throw Error('Invalid yaxis align_to');if(a.decimals!==undefined&&(!Number.isInteger(a.decimals)||a.decimals<0||a.decimals>20))throw Error('Invalid yaxis decimals');});
  if(!variant)for(const r of this.presentation.responsive??[]){
   // Parsing belongs to the source records, not the current viewport's
   // already projected tuples. A raw generator is evaluated once per
   // refresh; prevalidate every changed field projection before rendering.
   for(const [i,s] of c.series.entries()){
    if(!s.show.in_chart)continue;
    const original=mainParsing(i),next=mainParsing(i,r.options),from=this.rowKinds[i],to=structuredKind(r.options.engineType)?r.options.engineType:undefined,sharedRange=(from==='rangeBar'||from==='rangeArea')&&(to==='rangeBar'||to==='rangeArea'),shapeChange=from!==to&&!sharedRange,changed=JSON.stringify(original)!==JSON.stringify(next);
    if(!changed&&!shapeChange)continue;
    if(shapeChange&&!changed)throw Error('Unsupported responsive data shape or chart type change without explicit parser');
    // Shape changes are valid only when explicitly mapped raw records can
    // furnish every target dimension. Do not reinterpret existing tuples
    // as a different financial/range/bubble type with coincident arity.
    if(!changed||!original?.x||!original.y||!next?.x||!next.y||!s.data_generator||s.group_by.func!=='raw'||s.extend_to!==false||s.offset||s.time_delta||s.invert||s.statistics||s.transform||s.show.extremas||hasBrush||stacked||hasMainThresholds||c.yaxis||c.header?.show_states||circular||!to&&!['line','area','bar','scatter',undefined].includes(r.options.engineType)||!from&&!['line','area','bar','scatter',undefined].includes(type)||shapeChange&&(c.chart_type!=='line'||meta?.some(v=>v.kind)||r.options.seriesAppearance?.some(v=>v.kind))||meta?.some(v=>v.data?.length)||r.options.seriesAppearance?.some(v=>v.data?.length))throw Error('Unsupported responsive data shape or parsing change');
    variantParsers[i].push({breakpoint:r.breakpoint,mapping:next,kind:to});
   }
   if(r.axes&&(!r.axes.length||r.axes.length>c.series_in_graph.length))throw Error('Unsupported responsive.options.yaxis axis count');
   let config=r.axes&&c.yaxis?.length?{...c,yaxis:undefined}:c;
   const desktopType=this.presentation.engineType??c.chart_type??'line',mobileType=r.options.engineType??desktopType;
   if(mobileType!==desktopType){
    // RangeArea and rangeBar both consume the ordered low/high pair in
    // the pinned Data parser. They may change native geometry without a
    // new data request or coercing the two source values.
    const sharedRange=(desktopType==='rangeArea'||desktopType==='rangeBar')&&(mobileType==='rangeArea'||mobileType==='rangeBar')&&!hasBrush&&!stacked&&!hasMainThresholds&&!meta?.some(s=>s.kind||s.data?.length)&&!r.options.seriesAppearance?.some(s=>s.kind||s.data?.length);
    const explicitScalar=!c.chart_type&&['line','area','bar'].includes(desktopType)&&['line','area','bar'].includes(mobileType)&&c.series_in_graph.every(s=>['line','area','column'].includes(s.type??'line'))&&!hasBrush&&!stacked&&!hasMainThresholds&&!r.options.bar?.horizontal&&!r.options.bar?.funnel&&!r.options.slope&&!meta?.some(s=>s.data?.length||s.kind)&&!r.options.seriesAppearance?.some(s=>s.data?.length||s.kind);
    // Core.plotChartType preserves explicit series types even when the
    // responsive root type changes and the renderer enters combo mode.
    const reparsedShape=(structuredKind(desktopType)||structuredKind(mobileType))&&c.series_in_graph.every(s=>variantParsers[c.series.indexOf(s)].some(q=>q.breakpoint===r.breakpoint));
    if(!sharedRange&&!explicitScalar&&!reparsedShape){
    // Explicit native chart_type leaves series.type undefined upstream.
    // These scalar renderer variants can share the original HA history.
    if(c.chart_type!=='line'||desktopType!=='line'||!['area','bar'].includes(mobileType)||hasBrush||stacked||hasMainThresholds||meta?.some(s=>s.kind||s.data?.length||s.parsing)||r.options.bar?.horizontal||r.options.bar?.funnel||r.options.slope)throw Error('Unsupported responsive data shape or chart type change');
    const kind=mobileType==='bar'?'column':'area';r.seriesKind=kind;
    const series=c.series.map(s=>({...s,type:kind as 'column'|'area'}));config={...config,chart_type:undefined,series,series_in_graph:series.filter(s=>s.show.in_chart),series_in_brush:[]};
    }
   }
   try{new DataPipeline(input,templates,{normalized:{...this.normalized,config},presentation:r.options,axes:r.axes as AxisPresentation[]|undefined});}catch(error){throw Error('Invalid responsive.options at '+r.breakpoint+': '+String(error));}
  }
  this.entries=variant?[]:c.series.map((s,i)=>new GraphEntry(i,this.normalized.graphSpan,c.cache,s,c.span,parsingFor(i),this.rowKinds[i],variantParsers[i]));
 }
 setEditorMode(editMode:boolean):void{for(const entry of this.entries)entry.cache=this.normalized.config.cache&&!editMode;}
 private rawHeaderValue(i:number,hass:HomeAssistant):number|null{
  const s=this.normalized.config.series[i],state=hass.states[s.entity];if(!state)return null;
  const v=parseFloat(s.attribute?state.attributes?.[s.attribute]:state.state);return Number.isFinite(v)?v:null;
 }
 private headerValue(i:number,hass:HomeAssistant,value:number|null,color:string|undefined):HeaderValue|undefined{
  const c=this.normalized.config,s=c.series[i],state=hass.states[s.entity];
  if(!s.show.in_header||(value===null&&!s.show.null_in_header)||(value===0&&!s.show.zero_in_header))return undefined;
  const circular=!!c.chart_type&&['pie','donut','radialBar'].includes(c.chart_type);
  return {sourceIndex:i,name:(s.name??state?.attributes?.friendly_name??s.entity)+(s.show.offset_in_name&&s.offset?' ('+s.offset+')':''),value,unit:s.unit??state?.attributes?.unit_of_measurement,precision:precision(s),durationFormatter:durationFormatter(s.show.as_duration),showName:s.show.name_in_header,color:c.header?.colorize_states?color:undefined,thresholds:c.experimental?.color_threshold&&c.header?.colorize_states&&s.show.header_color_threshold?s.color_threshold:undefined,stepped:s.type==='column'||circular,entity:s.entity,actions:validateActions(s.header_actions,'series['+i+'].header_actions',s.entity)};
 }
 refreshRawHeader(model:ChartModel,hass:HomeAssistant):ChartModel{
  const c=this.normalized.config,header=model.header;if(!header||!c.header?.show_states||!c.series.some(s=>s.show.in_header==='raw'))return model;
  const previous=new Map(header.values.map(v=>[v.sourceIndex,v])),palette=themePalette(this.presentation,c.series_in_graph.length),values:HeaderValue[]=[];
  for(const [i,s] of c.series.entries()){
   const old=previous.get(i);
   if(s.show.in_header!=='raw'){if(old)values.push(old);continue;}
   const j=c.series_in_graph.indexOf(s),color=j<0?this.normalized.colors[i]:this.presentation.seriesAppearance?.[j]?.color??palette?.[j%palette.length]??this.normalized.colors[i];
   const next=this.headerValue(i,hass,this.rawHeaderValue(i,hass),color);
   if(next)values.push(old&&old.value===next.value&&old.name===next.name&&old.unit===next.unit?old:next);
  }
  return values.length===header.values.length&&values.every((v,i)=>v===header.values[i])?model:{...model,header:{...header,values}};
 }
 async update(hass:HomeAssistant,now=new Date(),serverZone?:string):Promise<ChartModel>{
  if(this.busy)throw Error('Data pipeline update already in progress');
  this.busy=true;
  try{
   const n=this.normalized,c=n.config,{start,end}=spanDates(n,now,serverZone);
   const circular=!!c.chart_type&&['pie','donut','radialBar'].includes(c.chart_type);
   // allSettled waits for every series before releasing the update lock on failure.
   const results=await Promise.allSettled(this.entries.map(async(entry,i)=>{
    entry.hass=hass;
    if(!hass.states[c.series[i].entity])return [];
    const offset=n.seriesOffsets[i];
    await entry._updateHistory(new Date(start.getTime()+offset),new Date(end.getTime()+offset));
    return entry.history;
   }));
   const stacked=this.presentation.stacking?.enabled??!!c.stacked,onlyBar=this.presentation.stacking?.onlyBar??true,mixed=c.series_in_graph.some(s=>s.type==='column')&&c.series_in_graph.some(s=>s.type!=='column');
   const initialAxes:Axis[]=c.yaxis?.length?c.yaxis.map(a=>({id:a.id??'default',show:a.show,opposite:a.opposite,min:typeof a.min==='number'?a.min:undefined,max:typeof a.max==='number'?a.max:undefined})):this.legacyAxes?.length?this.legacyAxes.map((a,i)=>({id:'legacy-'+i,...a})):[{id:'default'}];
   const visibleNames=c.series_in_graph.map((s,i)=>(this.presentation.engineType==='radar'?undefined:this.presentation.circularLabels?.[i])??this.presentation.seriesAppearance?.[i]?.name??((s.name??hass.states[s.entity]?.attributes.friendly_name??s.entity)+(s.show.offset_in_name&&s.offset?' ('+s.offset+')':'')));
   const mapped=mapLegacyAxes(this.legacyAxes,visibleNames);
   if(initialAxes.length>1&&(this.presentation.selection?.enabled&&this.presentation.selection.axisType!=='x'||this.presentation.zoom?.enabled&&this.presentation.zoom.axisType!=='x')){
    const members=c.series_in_graph.map((s,i)=>c.yaxis?.length?s.yaxis_id??initialAxes[0]!.id:initialAxes[mapped[i]??0]?.id);
    if(initialAxes.some(a=>!members.includes(a.id)))throw Error('Unsupported multi-axis selection with unmapped value axis');
   }
   const palette=themePalette(this.presentation,c.series_in_graph.length);
   const effectiveColor=(i:number)=>{const s=c.series[i],j=c.series_in_graph.indexOf(s);return j<0?n.colors[i]:this.presentation.seriesAppearance?.[j]?.color??palette?.[j%palette.length]??n.colors[i];};
   const allSeries:Series[]=c.series.flatMap((s,i)=>{
    const result=results[i];if(result.status==='rejected')throw result.reason;
    if(!s.show.in_chart&&!c.series_in_brush.includes(s))return [];
    const offset=n.seriesOffsets[i]-n.timeDeltas[i];
    const type=this.rowKinds[i],structured=type?structuredRows(result.value,type,offset):undefined;
    const points:Point[]=structured&&structuredKind(type)?structured.map(([t,v])=>[t,structuredPrimary(type,v)]):result.value.map(([t,v])=>[t-offset,v===null?null:s.invert?-v:v]);
    const extrema:import('../core/model').Extremum[]=[];
    const mode=s.show.extremas;
    if(mode&&!circular){
     // Use the pinned GraphEntry extrema contract, including its singleton
     // interval endpoints and first-on-tie behavior. Never annotate nulls.
     const range=this.entries[i].minMaxWithTimestamp(start.getTime()+n.seriesOffsets[i],end.getTime()+n.seriesOffsets[i],0);
     if(range){
      const {min,max}=range;
      const add=(p:Point,withTime:boolean)=>{if(p[1]!==null&&!extrema.some(e=>e.point[0]===p[0]-offset&&e.original===p[1]))extrema.push({point:[p[0]-offset,s.invert?-p[1]:p[1]],original:p[1],withTime});};
      if([true,'time','min','min+time'].includes(mode))add(min,mode==='time'||mode==='min+time');
      if([true,'time','max','max+time'].includes(mode))add(max,mode==='time'||mode==='max+time');
     }
    }
    const responsiveRows=hass.states[s.entity]?this.entries[i].responsiveHistories().map(({breakpoint,points:rows,kind})=>{
     const tuples=kind?structuredRows(rows,kind,offset):undefined;
     const projected:Point[]=tuples&&kind?tuples.map(([t,v])=>[t,structuredPrimary(kind,v)]):rows.map(([t,v])=>[t-offset,v]);let last=-Infinity;
     for(const [t,v] of projected){if(!Number.isFinite(t)||Math.abs(t)>8.64e15||t<last||v!==null&&!Number.isFinite(v))throw Error('Invalid responsive parsing rows at '+breakpoint);last=t;}
     return {breakpoint,points:projected,structuredPoints:tuples};
    }):[];
    const lastValue=result.value.length?result.value[result.value.length-1][1]:null;
    const scalar=circular?(lastValue??0):undefined;
    if(circular&&(scalar<0&&c.chart_type!=='radialBar'&&this.presentation.engineType!=='treemap'||!Number.isFinite(scalar)))throw Error('Invalid circular value: series['+i+']');
    if(!structured&&!circular&&!this.presentation.slope&&this.presentation.engineType!=='treemap'&&s.type!=='column'&&s.extend_to&&points.length){
     const last=points[points.length-1],target=s.extend_to==='now'?now.getTime():end.getTime();
     if(last[0]<target)points.push([target,last[1]]);
    }
    const kind=c.chart_type==='scatter'?'scatter':s.type??'line';
    const visibleIndex=c.series_in_graph.indexOf(s),styleIndex=Math.max(0,visibleIndex),stroke=this.presentation.stroke,appearance=visibleIndex<0?undefined:this.presentation.seriesAppearance?.[visibleIndex];
    const pointAppearance:Record<string,import('../core/model').PointAppearance>|undefined=appearance?.data?.length?{}:undefined;if(pointAppearance){const values=new Map(points.map(([x,y])=>[x,y]));for(const d of appearance.data){if(!values.has(d.x)&&(d.x<start.getTime()||d.x>end.getTime()))continue;if(!values.has(d.x)||values.get(d.x)!==d.y)throw Error('apex_config.series['+visibleIndex+'].data point does not match HA-owned sample at '+d.x);pointAppearance[String(d.x)]=d;}}
     return [{pointAppearance,responsiveRows:responsiveRows.length?responsiveRows:undefined,id:'series-'+i,name:visibleIndex<0?(s.name??hass.states[s.entity]?.attributes.friendly_name??s.entity)+(s.show.offset_in_name&&s.offset?' ('+s.offset+')':''):visibleNames[visibleIndex],zIndex:appearance?.zIndex,kind,structuredPoints:structured,points:circular?[]:points,scalar,scalarSource:circular?lastValue:undefined,radialMin:s.min,radialMax:s.max,extrema,inverted:s.invert,responsiveBase:{color:appearance?.color??n.colors[i],curve:s.curve??'smooth',width:s.stroke_width,dash:s.stroke_dash},curve:perSeriesValue(stroke?.curve,styleIndex)??s.curve??'smooth',color:effectiveColor(i),strokeColor:stroke?.colors?.[styleIndex],strokeCap:stroke?.cap,width:stroke?.show===false?0:perSeriesValue(stroke?.width,styleIndex)??s.stroke_width,opacity:s.opacity,axis:!s.show.in_chart?initialAxes[0].id:c.yaxis?.length===1?initialAxes[0].id:s.yaxis_id??(this.legacyAxes?.length>1?initialAxes[mapped[c.series_in_graph.indexOf(s)]??0].id:initialAxes[0].id),dash:perSeriesValue(stroke?.dash,styleIndex)??(s.stroke_dash),thresholds:c.experimental?.color_threshold&&s.color_threshold?.length?s.color_threshold:undefined,unit:s.unit??hass.states[s.entity]?.attributes.unit_of_measurement,precision:precision(s),legend:s.show.in_legend,legendValue:s.show.legend_value,durationFormatter:durationFormatter(s.show.as_duration),dataLabels:s.show.datalabels,hiddenInitially:appearance?.hidden??!!(c.experimental?.hidden_by_default&&s.show.hidden_by_default),stack:stacked&&(!mixed||!onlyBar||kind==='column')?appearance?.group??s.stack_group??'default':undefined}];
   });
   const series=allSeries.filter(s=>c.series[Number(s.id.slice(7))].show.in_chart);
   if(stacked&&this.presentation.stacking?.type==='100%'&&series.some(s=>s.points.some(p=>p[1]!==null&&p[1]<0))){
    const bar=this.presentation.bar,total=!!bar?.total?.enabled,radius=(bar?.radius??0)>0&&bar?.radiusWhenStacked!=='all';
    if(total||radius||this.presentation.responsive?.some(r=>r.options.bar?.total?.enabled||(r.options.bar?.radius??0)>0&&r.options.bar?.radiusWhenStacked!=='all')){
     const first=series[0],aligned=!!first&&new Set(first.points.map(p=>p[0])).size===first.points.length&&series.every(s=>s.points.length===first.points.length&&s.points.every((p,i)=>p[0]===first.points[i]![0]));
     // Raw ordinal totals and around-radius roles are defined for aligned
     // members. End-only same-sign corner flips need B-02 visual evidence.
     const simple=initialAxes.length===1&&series.every(s=>s.axis===first?.axis&&s.stack===first?.stack),reversed=!!(this.legacyAxes?.some(a=>a.reversed)||c.yaxis?.some(a=>translateAxis(a.apex_config,'yaxis.apex_config').reversed)),extended=!simple||!!bar?.horizontal||reversed;
     const fixedMulti=initialAxes.length===1||!c.yaxis&&!bar?.horizontal&&initialAxes.every(a=>a.min!==undefined&&a.max!==undefined&&a.max>a.min&&!a.log&&!a.nice&&!a.reversed&&!a.minFormatter&&!a.maxFormatter);
     // A group shared across different value axes has no single reference
     // pixel baseline. Keep it guarded rather than silently splitting it.
     const groupAxis=new Map<string,string|undefined>();let distinct=true;const implicitAxes=new Set<string|undefined>(),explicitDefaultAxes=new Set<string|undefined>();for(const [i,s] of series.entries()){if(s.stack===undefined){distinct=false;break;}const group=this.presentation.seriesAppearance?.[i]?.group??c.series[Number(s.id.slice(7))].stack_group;if(group===undefined){implicitAxes.add(s.axis);continue;}if(group==='default')explicitDefaultAxes.add(s.axis);if(groupAxis.has(group)&&groupAxis.get(group)!==s.axis){distinct=false;break;}groupAxis.set(group,s.axis);}if([...implicitAxes].some(a=>explicitDefaultAxes.has(a)))distinct=false;
     const valid=aligned&&fixedMulti&&distinct&&series.every(s=>s.kind==='column'&&s.stack!==undefined)&&first!.points.every((_,i)=>{let sum=0,pos=0,neg=0;for(const s of series){const v=s.points[i]![1]??0;sum+=v;if(v>0)pos++;else if(v<0)neg++;}return Number.isFinite(sum)&&(!radius||bar?.radiusApplication!=='end'||!extended&&pos<=1&&neg<=1);});
     if(!valid||reversed&&total||this.presentation.responsive?.length)throw Error('Signed percentage stacks with total annotations or last-only corner radii require aligned columns, compatible axis/group and radius mode');
    }
   }
   // Resolve stacked soft/aligned bounds against sums of like-signed values rather than individual samples.
   // Native card axis bounds use the original history window, before visual
   // time_delta, extend_to and the grouped chart's shortened display end.
   // Preserve the deliberately stack-aware geometry for actually stacked data.
   const structuredType=this.presentation.engineType;
   const nativeBounds=c.yaxis?.length?series.filter(s=>s.stack===undefined).map(s=>{
    const i=Number(s.id.slice(7)),shift=n.seriesOffsets[i];
    if(structuredKind(structuredType)&&s.structuredPoints){const points:Point[]=s.structuredPoints.flatMap(([t,v])=>v?structuredExtent(structuredType,v).map(value=>[t-n.timeDeltas[i]!,value] as Point):[]);return {...s,points};}
    const range=this.entries[i].minMaxWithTimestampForYAxis(start.getTime()+shift,end.getTime()+shift);
    const points:Point[]=range?[range.min,range.max].flatMap(p=>p[1]===null?[]:[[start.getTime(),s.inverted?-p[1]:p[1]] as Point]):[];
    return {...s,points};
   }):[];
   const boundsSeries:Series[]=nativeBounds.slice();
   if(c.yaxis?.length&&stacked){const groups=new Map<string,{series:Series;points:Map<number,[number,number]>}>();for(const s of series)if(s.stack!==undefined){const key=JSON.stringify([s.axis,s.stack]);let group=groups.get(key);if(!group){group={series:s,points:new Map()};groups.set(key,group);}for(const [t,v] of s.points)if(v!==null){const p=group.points.get(t)??[0,0];p[v<0?0:1]+=v;group.points.set(t,p);}}for(const g of groups.values())for(const sign of [0,1] as const)boundsSeries.push({...g.series,points:[...g.points.entries()].sort((a,b)=>a[0]-b[0]).map(([t,v])=>[t,v[sign]])});}
   const visible=c.series_in_graph;
   const chartEnd=visible.length&&visible.every(s=>s.group_by.func!=='raw')?end.getTime()-Math.min(...visible.map(s=>interval(s.group_by.duration,'group_by.duration'))):end.getTime();
   const axes=c.yaxis?.length?c.yaxis.map((a,i)=>{const extra=translateAxis(a.apex_config,'yaxis['+i+'].apex_config');const resolved=resolveAxis(a,boundsSeries,start.getTime(),chartEnd);const dynamic=(this.presentation.zoom?.enabled&&this.presentation.zoom.autoScaleY&&a.align_to===undefined&&(structuredKind(structuredType)||c.yaxis!.length===1))||(stacked&&a.align_to===undefined);return {...resolved,...extra,linkedAutoMin:parseBound(a.min).kind==='auto'&&extra.min===undefined&&!extra.minFormatter&&a.align_to===undefined,linkedAutoMax:parseBound(a.max).kind==='auto'&&extra.max===undefined&&!extra.maxFormatter&&a.align_to===undefined,min:extra.minFormatter?undefined:parseBound(a.min).kind==='fixed'?extra.min??resolved.min:dynamic&&parseBound(a.min).kind==='auto'?extra.min:resolved.min??extra.min,max:extra.maxFormatter?undefined:parseBound(a.max).kind==='fixed'?extra.max??resolved.max:dynamic&&parseBound(a.max).kind==='auto'?extra.max:resolved.max??extra.max,show:resolved.show??true};}):initialAxes;
   const header=c.header?.show?{title:c.header.title,standard:c.header.standard_format,floating:c.header.floating,disableActions:c.header.disable_actions,actions:validateActions(c.header.title_actions,'header.title_actions'),values:c.header.show_states?c.series.flatMap((s,i)=>{
    const state=hass.states[s.entity],mode=s.show.in_header;
    if(!mode)return [];
    const result=results[i];if(result.status==='rejected')throw result.reason;
    let value:number|null=null;
    if(state){
     if(mode==='raw')value=this.rawHeaderValue(i,hass);
     else if(mode==='before_now'||mode==='after_now')value=this.entries[i].nowValue(now.getTime()+n.seriesOffsets[i],mode==='before_now');
     else value=this.entries[i].lastState;
    }
    const item=this.headerValue(i,hass,value,effectiveColor(i));return item?[item]:[];
   }):[]}:undefined;
   const brushStyle=this.brushStyle;
   const brushHeight=brushStyle?.height;
   const brushMixed=c.series_in_brush.some(s=>s.type==='column')&&c.series_in_brush.some(s=>s.type!=='column');
   const brushStacked=brushStyle?.stacking?.enabled??!!c.stacked,brushOnlyBar=brushStyle?.stacking?.onlyBar??true;
   const brushWidths=c.chart_type==='scatter'?(this.presentation.stroke?.width??3):c.series_in_brush.map(s=>s.stroke_width??(s.type==='column'?0:5)),brushCurves=c.series_in_brush.map(s=>s.curve??'smooth'),brushOpacity=c.series_in_brush.map(s=>s.opacity??(s.type==='area'?0.7:1));
   // Pinned getBrushLayoutConfig intentionally calls getStrokeDash(config,false).
   // Preserve the main membership array before appending any authored overview array.
   const brushDashes=c.series_in_graph.map(s=>s.stroke_dash);
   const brush=c.series_in_brush.length?{series:allSeries.filter(s=>c.series[Number(s.id.slice(7))].show.in_brush).map((s,j)=>{
    const i=Number(s.id.slice(7)),source=c.series[i],stroke=brushStyle?.stroke,fill=brushStyle?.fill;
    // Main Apex overrides must never leak into the independently configured brush.
    return {...s,stack:brushStacked&&(!brushMixed||!brushOnlyBar||s.kind==='column')?(s.kind==='column'&&c.stacked?source.stack_group??'default':'default'):undefined,color:fill?.colors?.[j]??n.colors[i],thresholdBase:s.thresholds?.length?{color:n.colors[i],opacity:source.opacity}:undefined,strokeColor:stroke?.colors?.[j]??n.colors[i],strokeCap:stroke?.cap??'butt',curve:layoutMember(brushCurves,stroke?.curve,j)??'smooth',width:stroke?.show===false?0:layoutMember(brushWidths,stroke?.width,j)??(s.kind==='column'?0:5),dash:layoutMember<number|readonly number[]|undefined>(brushDashes,stroke?.dash,j),opacity:layoutMember(brushOpacity,fill?.opacity,j)??(s.kind==='area'?0.7:1)};
   }),selectionSpan:c.brush?.selection_span?interval(c.brush.selection_span,'brush.selection_span'):n.graphSpan/4,height:typeof brushHeight==='number'?brushHeight:120,percentStack:brushStacked&&brushStyle?.stacking?.type==='100%',structured:structuredKind(brushStyle?.engineType)?{engineType:brushStyle.engineType,candlestick:brushStyle.candlestick,boxPlot:brushStyle.boxPlot,bubble:brushStyle.bubble,bar:brushStyle.bar}:undefined,layout:brushStyle?{dataLabels:brushStyle.dataLabels,grid:brushStyle.grid,x:brushStyle.x,axis:this.brushAxis,foreground:brushStyle.foreground,fontFamily:brushStyle.fontFamily,markers:brushStyle.markers,markerSize:brushStyle.markerSize}:undefined,paint:brushStyle?{fill:brushStyle.fill,gradient:brushStyle.gradient,stroke:brushStyle.stroke,shadow:brushStyle.shadow}:undefined}:undefined;
   const model:ChartModel={legacyLabelRules:true,legacyThresholdMode:!!c.experimental?.color_threshold,legacyThresholdRefresh:!!c.experimental?.color_threshold&&c.series.some(s=>s.color_threshold!==undefined),status:{loading:c.show?.loading!==false,lastUpdated:c.show?.last_updated?now.getTime():undefined,version:c.show?.version?'OpenCharts Card v0.1.0-dev.0':undefined},sectionMode:c.section_mode,brush,chartKind:this.presentation.engineType==='treemap'?'treemap':this.presentation.engineType==='polarArea'?'polarArea':circular?c.chart_type as 'pie'|'donut'|'radialBar':'timeline',series,axes,start:start.getTime(),end:chartEnd,header,presentation:this.presentation,nowMarker:c.now?.show?{timestamp:now.getTime(),color:c.now.color,label:c.now.label}:undefined,locale:c.locale??hass.locale?.language,numberLocale:hass.locale?{language:hass.locale.language,number_format:hass.locale.number_format}:undefined,timeZone:serverZone,hours12:resolveHours12(c.hours_12,hass.locale,c.locale)};
   for(const axis of axes)if(axis.log){if((axis.min!==undefined&&axis.min<=0)||(axis.max!==undefined&&axis.max<=0)||series.some(s=>s.axis===axis.id&&(structuredKind(structuredType)&&s.structuredPoints?s.structuredPoints.some(([,v])=>v!==null&&structuredExtent(structuredType,v)[0]<=0):s.points.some(p=>p[1]!==null&&p[1]<=0))))throw Error('Logarithmic axis requires positive values: '+axis.id);}
   // Validate all responsive log variants before exposing a model, including
   // hidden breakpoints. A resize must never introduce nonpositive geometry.
   for(const variant of this.presentation.responsive??[]){const candidate=variant.axes??axes;if(!candidate.some(a=>a.log))continue;const mapping=variant.axes?mapLegacyAxes(candidate,series.map(s=>s.name)):series.map(s=>axes.findIndex(a=>a.id===s.axis));const variantKind=variant.options.engineType??structuredType;for(const [i,axis] of candidate.entries())if(axis.log){if(axis.minFormatter||axis.maxFormatter||(axis.min!==undefined&&axis.min<=0)||(axis.max!==undefined&&axis.max<=0)||series.some((s,j)=>{if(mapping[j]!==i)return false;const projection=s.responsiveRows?.find(r=>r.breakpoint===variant.breakpoint),tuples=projection?projection.structuredPoints:s.structuredPoints;return structuredKind(variantKind)&&tuples?tuples.some(([,v])=>v!==null&&structuredExtent(variantKind,v)[0]<=0):(projection?.points??s.points).some(([,v])=>v!==null&&v<=0);}))throw Error('Responsive logarithmic axis requires positive values and numeric bounds: '+variant.breakpoint);}}
   if(this.brushAxis?.log&&brush?.series.some(s=>structuredKind(brush.structured?.engineType)&&s.structuredPoints?s.structuredPoints.some(([,v])=>v!==null&&structuredExtent(brush.structured!.engineType as StructuredKind,v)[0]<=0):s.points.some(([,v])=>v!==null&&v<=0)))throw Error('Logarithmic brush axis requires positive values');
   validateModel(model);return model;
  }finally{this.busy=false;}
 }
}
