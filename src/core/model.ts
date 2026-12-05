export type Point = readonly [number, number | null];
export type StructuredKind='candlestick'|'boxPlot'|'bubble'|'rangeBar'|'rangeArea';
export type StructuredPoint=readonly [number,readonly number[]|null];
export type Curve = 'smooth' | 'straight' | 'stepline' | 'monotoneCubic';
export interface ColorThreshold { value:number; color?:string; opacity?:number }
export interface GradientStop {offset:number;color:string;opacity:number}
export interface Gradient { direction:'vertical'|'horizontal'|'diagonal1'|'diagonal2'; shade:'light'|'dark'; intensity:number; inverse:boolean; from:number|number[]; to:number|number[]; stops:number[]; toColors?:string[]; colorStops?:GradientStop[]|GradientStop[][] }
export interface TimeMarker { timestamp:number; color?:string; label?:string }
export type ExtremaMode = boolean|'time'|'min'|'max'|'min+time'|'max+time';
export interface Extremum { point:Point; original:number; withTime:boolean }
export type HeaderHaptic='success'|'warning'|'failure'|'light'|'medium'|'heavy'|'selection';
export type HeaderAction={haptic?:HeaderHaptic;action:'none'|'more-info'|'toggle'|'call-service'|'navigate'|'url'|'fire-dom-event'|'toggle-menu';browser_mod?:Record<string,unknown>;entity?:string;service?:string;service_data?:Record<string,unknown>;navigation_path?:string;url_path?:string;confirmation?:{text?:string;exemptions?:{user:string}[]}};
export interface HeaderActions {entity?:string;tap_action?:HeaderAction;hold_action?:HeaderAction;double_tap_action?:HeaderAction}
export type DurationFormatter=(value:number|null)=>string;
export interface TextStyle {cssClass?:string;color?:string;size?:number;family?:string;weight?:string|number}
export interface ChartText extends TextStyle {text?:string;align?:'left'|'center'|'right';offsetX?:number;offsetY?:number;margin?:number;floating?:boolean;verticalAlign?:'top'|'middle'|'bottom'}
export type AnnotationEvent='mouseEnter'|'mouseLeave'|'click';
export interface AnnotationImage {path:string;width:number;height:number;offsetX?:number;offsetY?:number}
export interface FreeImageAnnotation extends AnnotationImage {x:number;y:number}
export interface AnnotationText extends TextStyle {events?:Partial<Record<AnnotationEvent,ChartEventCallback>>;anchor?:'left'|'center'|'right';position?:'top'|'bottom'|'left'|'right'|'center';vertical?:boolean;background?:string;borderColor?:string;borderWidth?:number;borderRadius?:number;offsetX?:number;offsetY?:number;padding?:number[]}
export interface FreeTextAnnotation extends AnnotationText {x:number;y:number;text:string}
export interface Annotation { id?:string|number;offsetX?:number;offsetY?:number;width?:number|string;events?:Partial<Record<AnnotationEvent,ChartEventCallback>>;image?:AnnotationImage;customSVG?:{cssClass?:string;graphic:ToolbarSvgNode;width:number;height:number;offsetX:number;offsetY:number};axis:'x'|'y'|'point'; value:number; end?:number; y?:number; axisIndex?:number; seriesIndex?:number; color?:string; fillColor?:string; opacity?:number; dash?:number; label?:string; borderWidth?:number; labelStyle?:AnnotationText; markerSize?:number; markerCssClass?:string; markerOpacity?:number; markerBorder?:string; markerBorderWidth?:number; markerShape?:MarkerShape; markerOffset?:[number,number] }
export type PerSeries<T>=T|readonly T[];
export interface Crosshair {gradient?:{from:string;to:string;stops:number[];opacityFrom:number;opacityTo:number};show?:boolean;color?:string;width?:number;dash?:number;opacity?:number;front?:boolean;bandWidth?:number;fillColor?:string;shadow?:ShadowStyle}
export interface GridBands {colors?:readonly string[];opacity?:number}
export interface AxisDecoration {span?:number|string;offset?:[number,number];show?:boolean;color?:string;width?:number;length?:number;dash?:boolean;lineType?:'solid'|'dotted'|'dashed';}
export interface PointerLabel {enabled?:boolean;offset?:number;size?:number;family?:string;formatter?:LabelFormatter}
export type AxisBoundFormatter=(value:number)=>number;
export type DateScale='year'|'month'|'day'|'hour'|'minute'|'second';
export type PointMeta=null|boolean|number|string|PointMeta[]|{[key:string]:PointMeta};
export interface BarGoal {value:number;name?:string;strokeHeight?:number;strokeWidth?:number;strokeColor?:string;strokeDashArray?:number;strokeLineCap?:'butt'|'square'|'round'}
export interface PointAppearance {columnWidthOffset?:number;barHeightOffset?:number;goals?:readonly BarGoal[];x:number;y:number|null;meta?:PointMeta;fillColor?:string;strokeColor?:string;fill?:PaintFill;gradient?:Gradient}
export interface PointCallbackConfig {series:{name:string;data:{x:number;y:number|null;meta?:PointMeta}[]}[]}
export interface Series {
  pointAppearance?:Readonly<Record<string,PointAppearance>>;
  structuredPoints?:readonly StructuredPoint[];
  zIndex?:number;
  responsiveBase?:{color?:string;curve?:Curve;width?:number;dash?:number|readonly number[]};
  responsiveRows?:readonly {breakpoint:number;points:readonly Point[];structuredPoints?:readonly StructuredPoint[]}[];
  id: string; name: string; kind: 'line' | 'area' | 'column' | 'scatter';
  points: readonly Point[]; curve?: Curve; color?: string; width?: number; opacity?: number;
  strokeColor?:string; strokeCap?:'butt'|'square'|'round'; axis?: string; stack?: string; unit?:string; precision?:number; legend?:boolean; legendValue?:boolean; durationFormatter?:DurationFormatter; dataLabels?:boolean|'total'|'percent'; hiddenInitially?:boolean; dash?:number|readonly number[]; thresholds?:readonly ColorThreshold[]; thresholdBase?:{color?:string;opacity?:number}; extrema?:readonly Extremum[]; inverted?:boolean; scalar?:number; scalarSource?:number|null; radialMin?:number; radialMax?:number;
}
export type LabelFormatter=(value:string|number,timestamp?:number)=>string;
export interface Axis { id: string; linkedAutoMin?:boolean; linkedAutoMax?:boolean; seriesNames?:readonly string[]; seriesNamesExplicitArray?:boolean; opposite?: boolean; min?: number; max?: number; show?: boolean; decimals?:number; title?:string; ticks?:number; labelVisible?:boolean; labelDuplicates?:boolean; labelColor?:string; labelColors?:readonly string[]; labelSize?:number; formatter?:LabelFormatter; reversed?:boolean; log?:boolean; logBase?:number; interval?:number; rotate?:number; labelMargin?:number; labelAlign?:'left'|'center'|'right'; labelFamily?:string; labelWeight?:string|number;labelCssClass?:string; border?:AxisDecoration; ticksStyle?:AxisDecoration; crosshair?:Crosshair; nice?:boolean; labelOffset?:[number,number]; titleStyle?:TextStyle; titleRotate?:number; titleOffset?:[number,number]; labelMinWidth?:number; labelMaxWidth?:number; floating?:boolean; showAlways?:boolean; showForNull?:boolean; minFormatter?:AxisBoundFormatter; maxFormatter?:AxisBoundFormatter; pointerLabel?:PointerLabel; }
export interface HeaderValue { sourceIndex?:number; name:string; value:number|null; unit?:string; color?:string; precision:number; showName:boolean; durationFormatter?:DurationFormatter; thresholds?:readonly ColorThreshold[]; stepped?:boolean; entity?:string; actions?:HeaderActions; }
export interface ChartHeader { title?:string; standard?:boolean; floating?:boolean; disableActions?:boolean; actions?:HeaderActions; values:readonly HeaderValue[] }
export interface TooltipGlobals {seriesNames:string[];seriesTotals:number[];series:(number|(number|number[]|null)[])[];seriesX:number[][];colors:(string|undefined)[]}
export interface TooltipContext {seriesIndex:number;dataPointIndex:number;series:TooltipGlobals['series'];meta?:PointMeta;w:{globals:TooltipGlobals;config?:PointCallbackConfig}}
export type TooltipFormatter=(value:string|number,context?:TooltipContext)=>string;
export type DataLabelFormatter=(value:string|number|readonly number[],context?:TooltipContext)=>string;
export type CustomTooltipFormatter=(context:TooltipContext)=>unknown;
export interface TooltipValueStyle {formatter?:TooltipFormatter;title?:TooltipFormatter}
export type MarkerShape='circle'|'rect'|'diamond'|'triangle'|'line'|'cross'|'plus'|'star'|'sparkle';
export interface DiscreteMarker {seriesIndex:number;pointIndex:number;size?:number;shape?:MarkerShape;color?:string;border?:string}
export interface PatternFill {style:PerSeries<'horizontalLines'|'verticalLines'|'slantedLines'|'squares'|'circles'>;width:number;height:number;strokeWidth:number}
export interface MarkerStyle {showNullDataPoints?:boolean;onClick?:ChartEventCallback;onDblClick?:ChartEventCallback;shape?:PerSeries<MarkerShape>;discrete?:readonly DiscreteMarker[];borderOpacity?:PerSeries<number>;borderDash?:PerSeries<number>;colors?:PerSeries<string>;borderColors?:PerSeries<string>;borderWidth?:PerSeries<number>;opacity?:PerSeries<number>;offsetX?:number;offsetY?:number;hoverOffset?:number}
export interface ForecastPresentation {count:number;opacity?:number;width?:number;dash?:number}
export interface BarTotal extends TextStyle {enabled:boolean;formatter?:TooltipFormatter;offsetX?:number;offsetY?:number}
export interface BarPresentation {hideZeroBarsWhenGrouped?:boolean;funnel?:boolean;funnel3d?:boolean;rangeOverlap?:boolean;rangeGroupRows?:boolean;dumbbell?:boolean;dumbbellColors?:readonly (readonly string[])[];horizontal?:boolean;height?:string;distributed?:boolean;width?:string;radius?:number;radiusApplication?:'around'|'end';radiusWhenStacked?:'all'|'last';ranges?:readonly {from:number;to:number;color:string}[];background?:string;backgroundOpacity?:number;backgroundRadius?:number;labelPosition?:'top'|'center'|'bottom';labelOrientation?:'horizontal'|'vertical';labelMaxItems?:number;hideOverflowLabels?:boolean;total?:BarTotal}
export interface PiePresentation {startAngle?:number;endAngle?:number;scale?:number;offsetX?:number;offsetY?:number;expand?:boolean;minLabelAngle?:number;labelOffset?:number;hole?:number; holeBackground?:string; labels?:CenterLabels}
export interface RadialLabel {show?:boolean;size?:number;family?:string;weight?:string|number;color?:string;offsetY?:number;formatter?:LabelFormatter}
export interface CenterContext {globals:{seriesTotals:number[];series:number[];seriesNames:string[]}}
export interface CenterTotal extends Omit<RadialLabel,'formatter'|'offsetY'> {always?:boolean;label?:string;formatter?:(context:CenterContext)=>string}
export interface CenterLabels {show?:boolean;name?:RadialLabel;value?:RadialLabel;total?:CenterTotal}
export type FillKind='solid'|'gradient'|'pattern'|'image';
export interface RasterFill {sources:PerSeries<string>;width:number;height:number}
export interface PaintFill {kind?:PerSeries<FillKind>;implicitKind?:boolean;colors?:readonly string[];opacity?:PerSeries<number>;pattern?:PatternFill;image?:RasterFill}
export interface RadialBarLabels extends TextStyle {enabled:boolean;offsetX?:number;offsetY?:number;useSeriesColors?:boolean;formatter?:TooltipFormatter;onClick?:ChartEventCallback}
export interface RadialPresentation {inverseOrder?:boolean;startAngle?:number;endAngle?:number;offsetX?:number;offsetY?:number;hole?:number;holeBackground?:string;holeMargin?:number;holePosition?:'front'|'back';holeShadow?:ShadowStyle;holeImage?:AnnotationImage&{clipped:boolean};barLabels?:RadialBarLabels;track?:{startAngle?:number;endAngle?:number;shadow?:ShadowStyle;show?:boolean;background?:PerSeries<string>;opacity?:number;strokeRatio?:number;margin?:number};labels?:CenterLabels}
export interface ThemePresentation {mode?:'light'|'dark';palette?:string;monochrome?:{enabled:boolean;color:string;shadeTo:'light'|'dark';intensity:number}}
export type ExportFormat='csv'|'png'|'svg';
export interface ExportOptions {width?:number;scale?:number;csv?:{filename?:string;delimiter?:string;categoryHeader?:string;valueHeader?:string;categoryFormatter?:LabelFormatter;valueFormatter?:LabelFormatter};png?:{filename?:string};svg?:{filename?:string}}
export type StateFilter='none'|'lighten'|'darken';
export interface InteractionStates {hover?:StateFilter;active?:StateFilter;multiple?:boolean}
export interface ShadowStyle {enabled:boolean;color?:PerSeries<string>;opacity?:number;blur?:number;offsetX?:number;offsetY?:number;series?:readonly number[]}
export interface RangeStyle {fill?:string;fillOpacity?:number;stroke?:string;strokeOpacity?:number;strokeWidth?:number;dash?:number}
export interface NumericRange {min:number;max:number}
export interface SelectionPresentation {enabled:boolean;axisType:'x'|'y'|'xy';style?:RangeStyle;x?:NumericRange;y?:NumericRange;toolbar?:boolean;initialMode?:boolean}
export type ChartEventName='beforeMount'|'mounted'|'updated'|'click'|'dataPointMouseEnter'|'dataPointMouseLeave'|'legendClick'|'zoomed'|'selection'|'dataPointSelection'|'beforeZoom'|'beforeResetZoom'|'scrolled'|'animationEnd'|'mouseMove'|'mouseLeave'|'markerClick'|'xAxisLabelClick'|'brushScrolled';
export type ChartEventCallback=(...args:unknown[])=>unknown;
export interface ChartEventContext {id?:string;group?:string;w:{globals:TooltipGlobals;config?:PointCallbackConfig}}
export type LocaleToolbarKey='download'|'menu'|'selection'|'selectionZoom'|'zoomIn'|'zoomOut'|'pan'|'reset'|'exportToSVG'|'exportToPNG'|'exportToCSV';
export interface ChartLocale {name:string;months?:readonly string[];shortMonths?:readonly string[];days?:readonly string[];shortDays?:readonly string[];toolbar?:Partial<Record<LocaleToolbarKey,string>>}
export interface LineThreshold {value:number;above?:string;below?:string}
export interface ToolbarSvgNode {tag:string;attrs:Record<string,string>;children:ToolbarSvgNode[]}
export type ToolbarGraphic={text:string}|{svg:ToolbarSvgNode};
export interface CustomToolbarIcon {graphic:ToolbarGraphic;title?:string;index?:number;classes?:readonly string[];click?:ChartEventCallback}
export interface DataParsing {x?:string;y?:string|readonly string[];z?:string}
export interface SeriesAppearance {data?:readonly PointAppearance[];parsing?:DataParsing;name?:string;color?:string;group?:string;hidden?:boolean;zIndex?:number;kind?:Series['kind']}
export interface RadarPresentation {size?:number;offsetX?:number;offsetY?:number;strokeColors?:readonly string[];strokeWidths?:readonly number[];connectorColors?:readonly string[];fillColors?:readonly string[]}
export interface TreemapTitle extends TextStyle {show?:boolean;offsetX?:number;offsetY?:number;borderColor?:string;borderWidth?:number;borderRadius?:number;background?:string;padding?:number[]}
export interface TreemapPresentation {seriesTitle?:TreemapTitle;radius?:number;shades?:boolean;intensity?:number;reverseNegative?:boolean;distributed?:boolean;fillStroke?:boolean;inverse?:boolean;min?:number;max?:number;format?:'scale'|'truncate';ranges?:readonly {from:number;to:number;color:string;foreground?:string;name?:string}[]}
export interface HeatmapPresentation {radius?:number;shades?:boolean;intensity?:number;reverseNegative?:boolean;distributed?:boolean;fillStroke?:boolean;inverse?:boolean;min?:number;max?:number;ranges?:readonly {from:number;to:number;color:string;foreground?:string;name?:string}[]}
export interface ChartPresentation {
 parsing?:DataParsing;
 heatmap?:HeatmapPresentation;treemap?:TreemapPresentation;
 engineType?:'line'|'area'|'bar'|'scatter'|'pie'|'donut'|'radialBar'|'polarArea'|'heatmap'|'radar'|'treemap'|StructuredKind;candlestick?:{mode?:'candlestick'|'ohlc';upward?:PerSeries<string>;downward?:PerSeries<string>;wickFill?:boolean};boxPlot?:{upper?:PerSeries<string>;lower?:PerSeries<string>};bubble?:{scale?:boolean;minRadius?:number;maxRadius?:number};radar?:RadarPresentation;polarArea?:{ringWidth?:number;ringColor?:string;spokeWidth?:number;spokeColors?:readonly string[]};seriesAppearance?:readonly SeriesAppearance[];circularLabels?:readonly string[];
 toolbarGraphics?:Partial<Record<ZoomAction|'download',ToolbarGraphic>>; customToolbarIcons?:readonly CustomToolbarIcon[];
 slope?:boolean;lineThreshold?:LineThreshold; areaFillTo?:'origin'|'end';
 locales?:readonly ChartLocale[]; defaultLocale?:string;
 chartId?:string; group?:string; linkedBrush?:{enabled:boolean;targets:readonly string[];autoScaleY?:boolean}; forecast?:ForecastPresentation; stacking?:{enabled?:boolean;type?:'normal'|'100%';onlyBar?:boolean}; sparkline?:boolean; shadow?:ShadowStyle; toolbarOffset?:[number,number]; selection?:SelectionPresentation; events?:Partial<Record<ChartEventName,ChartEventCallback>>; theme?:ThemePresentation; states?:InteractionStates; exportOptions?:ExportOptions; download?:boolean; title?:ChartText; subtitle?:ChartText; noData?:ChartText; height?:number|'auto'; width?:string; chartOffsetX?:number; chartOffsetY?:number; parentHeightOffset?:number; redrawOnParentResize?:boolean; redrawOnWindowResize?:boolean; responsive?:readonly {breakpoint:number;options:ChartPresentation;axes?:readonly Partial<Axis>[];complete?:boolean;seriesKind?:Series['kind']}[]; background?:string; foreground?:string; fontFamily?:string; animations?:boolean; animationDuration?:number; updateAnimationDuration?:number; animationDelay?:number; animationGradualEnabled?:boolean; updateAnimationEnabled?:boolean; colors?:readonly string[]; legend?:{cluster?:boolean;clusterOrientation?:'horizontal'|'vertical';show?:boolean;position?:'top'|'bottom'|'left'|'right';align?:'left'|'center'|'right';fontSize?:number; color?:string; fontFamily?:string; fontWeight?:string|number; inverseOrder?:boolean; toggle?:boolean; gap?:number; single?:boolean; nullSeries?:boolean; zeroSeries?:boolean; formatter?:TooltipFormatter; markerSize?:number; width?:number; height?:number; offsetX?:number; offsetY?:number; floating?:boolean; customItems?:readonly string[]; highlight?:boolean; markerShape?:MarkerShape; markerBorderWidth?:number; markerOffsetX?:number;markerOffsetY?:number;markerHTML?:ChartEventCallback;markerClick?:ChartEventCallback; verticalGap?:number; labelColors?:readonly string[]; useSeriesColors?:boolean; markerColors?:readonly string[]; hoverFormatter?:TooltipFormatter};
 tooltip?:{zTitle?:string;zFormatter?:TooltipFormatter;custom?:PerSeries<CustomTooltipFormatter>;cssClass?:string;itemsDisplay?:'flex'|'block'|'inline'|'inline-block'|'inline-flex'|'grid'|'none';show?:boolean;shared?:boolean;showX?:boolean; dateFormat?:string; xFormatter?:TooltipFormatter; yFormatter?:TooltipFormatter;fillSeriesColor?:boolean;valueStyles?:TooltipValueStyle|readonly TooltipValueStyle[]; enabledOnSeries?:readonly number[];inverseOrder?:boolean;hideEmpty?:boolean;fontSize?:number;fontFamily?:string;theme?:'light'|'dark'; fixed?:{enabled?:boolean;position?:'topRight'|'topLeft'|'bottomRight'|'bottomLeft';offsetX?:number;offsetY?:number}; intersect?:boolean; followCursor?:boolean; marker?:{show?:boolean;colors?:readonly string[]}; highlight?:boolean};
 grid?:{verticalOffset?:[number,number];horizontalOffset?:[number,number];show?:boolean;front?:boolean;color?:string;dash?:number;horizontal?:boolean;vertical?:boolean; rows?:GridBands;columns?:GridBands; padding?:{top?:number;right?:number;bottom?:number;left?:number}};
 x?:{offset?:[number,number];categoryGroups?:{groups:readonly {title:string;cols:number}[];style?:TextStyle&{colors?:readonly string[]}};tickPlacement?:'on'|'between';allTicks?:boolean;axisType?:'datetime'|'category'|'numeric';categories?:readonly string[];overwriteCategories?:readonly string[];decimals?:number;showLabels?:boolean;labelDuplicates?:boolean;labelColor?:string;labelColors?:readonly string[];labelSize?:number;rotate?:number;showBorder?:boolean;showTicks?:boolean;formatter?:LabelFormatter; dateFormat?:string; datetimeUTC?:boolean; title?:string; position?:'top'|'bottom'; min?:number;max?:number; ticks?:number; hideOverlap?:boolean; labelFamily?:string;labelWeight?:string|number;labelCssClass?:string; border?:AxisDecoration;ticksStyle?:AxisDecoration;crosshair?:Crosshair; range?:number;interval?:number;labelOffset?:[number,number];titleStyle?:TextStyle;titleOffset?:[number,number];dateFormats?:Partial<Record<DateScale,string>>;labelMaxHeight?:number;labelMinHeight?:number;trim?:boolean;rotateAlways?:boolean;floating?:boolean;pointerLabel?:PointerLabel};
 bar?:BarPresentation; pie?:PiePresentation; radial?:RadialPresentation; markerSize?:PerSeries<number>; markerHoverSize?:number; markers?:MarkerStyle; fill?:PaintFill; stroke?:{fill?:PaintFill;gradient?:Gradient;show?:boolean;curve?:PerSeries<Curve>;width?:PerSeries<number>;dash?:PerSeries<number>;colors?:readonly string[];cap?:'butt'|'square'|'round'}; minimal?:boolean; annotations?:readonly Annotation[]; freeText?:readonly FreeTextAnnotation[]; freeImages?:readonly FreeImageAnnotation[]; dataLabels?:{enabled?:boolean;formatter?:DataLabelFormatter;size?:number;color?:string;colors?:readonly string[];distributed?:boolean;shadow?:ShadowStyle;family?:string;weight?:string|number;series?:readonly number[];anchor?:'left'|'center'|'right';offsetX?:number;offsetY?:number;background?:{enabled?:boolean;color?:string;fill?:string;radius?:number;padding?:number;borderWidth?:number;borderColor?:string;opacity?:number;shadow?:ShadowStyle}}; gradient?:Gradient; zoom?:{enabled:boolean;pan:boolean;slider:boolean;wheel?:boolean;axisType?:'x'|'y'|'xy';autoScaleY?:boolean;area?:RangeStyle;initialMode?:'pan'|'zoom'|'selection'; tools?:{zoom?:boolean;zoomin?:boolean;zoomout?:boolean;pan?:boolean;reset?:boolean}};
}
export interface NumberLocale {language?:string;number_format?:string}
export interface ChartModel {numberLocale?:NumberLocale; legacyLabelRules?:boolean; legacyThresholdMode?:boolean;legacyThresholdRefresh?:boolean; chartKind?:'timeline'|'pie'|'donut'|'radialBar'|'polarArea'|'treemap'; series: readonly Series[]; axes: readonly Axis[]; start?: number; end?: number; textColor?: string; locale?:string; timeZone?:string; hours12?:boolean; header?:ChartHeader; presentation?:ChartPresentation; nowMarker?:TimeMarker; status?:{loading:boolean;lastUpdated?:number;version?:string}; sectionMode?:boolean; brush?:{series:readonly Series[];selectionSpan:number;height:number;percentStack?:boolean;structured?:Pick<ChartPresentation,'engineType'|'candlestick'|'boxPlot'|'bubble'|'bar'>;layout?:Pick<ChartPresentation,'dataLabels'|'grid'|'x'|'foreground'|'fontFamily'|'markers'|'markerSize'>&{axis?:Partial<Axis>};paint?:Pick<ChartPresentation,'fill'|'gradient'|'stroke'|'shadow'>}; }
export type ZoomAction='zoom'|'zoomin'|'zoomout'|'pan'|'reset'|'selection';
export interface Renderer { render(model: ChartModel): void; resize(): void; dispose(): void }
export function validateModel(m: ChartModel): void {
  if (!m.axes.length || new Set(m.axes.map(a=>a.id)).size!==m.axes.length) throw Error('Invalid axes');
  if (new Set(m.series.map(s=>s.id)).size!==m.series.length) throw Error('Duplicate series ID');
  for(const a of m.axes) {
    if ([a.min,a.max].some(x=>x!==undefined&&!Number.isFinite(x)) || (a.min!==undefined&&a.max!==undefined&&a.min>a.max)) throw Error('Invalid axis bounds');
  }
  if ([m.start,m.end].some(x=>x!==undefined&&!Number.isFinite(x)) || (m.start!==undefined&&m.end!==undefined&&m.start>=m.end)) throw Error('Invalid time range');
  if(m.brush?.layout?.axis){const a=m.brush.layout.axis;if([a.min,a.max].some(x=>x!==undefined&&!Number.isFinite(x))||a.min!==undefined&&a.max!==undefined&&a.min>a.max)throw Error('Invalid brush axis bounds');}
  if(m.brush&&(!Number.isFinite(m.brush.height)||m.brush.height<=0||!Number.isFinite(m.brush.selectionSpan)||m.brush.selectionSpan<=0||new Set(m.brush.series.map(s=>s.id)).size!==m.brush.series.length))throw Error('Invalid brush configuration');
  for(const s of [...m.series,...(m.brush?.series??[])]) {
    if(s.axis!==undefined&&!m.axes.some(a=>a.id===s.axis)) throw Error('Unknown axis: '+s.axis);
    if(s.opacity!==undefined&&(!Number.isFinite(s.opacity)||s.opacity<0||s.opacity>1)) throw Error('Invalid opacity');
    if(s.width!==undefined&&(!Number.isFinite(s.width)||s.width<0)) throw Error('Invalid line width');
    if(s.dash!==undefined){const pattern=typeof s.dash==='number'?[s.dash]:s.dash;if(!pattern.length||pattern.length>32||pattern.some(v=>!Number.isFinite(v)||v<0)||typeof s.dash!=='number'&&!pattern.some(v=>v>0))throw Error('Invalid line dash pattern');}
    let last=-Infinity;
    for(const [t,v] of s.points) {if(!Number.isFinite(t)||t<last||(v!==null&&!Number.isFinite(v))) throw Error('Invalid or unsorted point'); last=t;}
  }
}

// Named axes follow the positional / explicit-name distinction of ApexCharts 5.3.3.
// Legacy string names can link series to the axis at the referenced series index.
export function mapLegacyAxes(axes:readonly Partial<Axis>[]|undefined,names:readonly string[]):number[]{
 if(!axes?.length)return names.map(()=>0);
 const map=names.map(()=>-1),free=new Set(names.map((_,i)=>i)),unused:number[]=[];
 const modern=names.length>axes.length||axes.some(a=>a.seriesNamesExplicitArray||(a.seriesNames?.length??0)>1);
 for(const [ai,a] of axes.entries()){
  let assigned=false;
  for(const name of a.seriesNames??[])for(const [si,actual] of names.entries())if(actual===name){
   assigned=true;
   if(modern){if(free.has(si)){map[si]=ai;free.delete(si);}}
   else if(si===ai){map[si]=ai;free.delete(si);}
   else{map[ai]=si;free.delete(ai);}
  }
  if(!assigned)unused.push(ai);
 }
 let last=axes.length-1;
 for(const ai of unused){last=ai;const first=free.values().next();if(!first.done){map[first.value]=ai;free.delete(first.value);}}
 for(const si of free)map[si]=last;
 return map;
}

