import type {ChartPresentation} from './model.js';
// Public named palette color values from the ApexCharts 5.3.3 API reference.
// Data only; no upstream engine code is used.
const palettes:Readonly<Record<string,readonly string[]>>={
 palette1:'#008FFB #00E396 #FEB019 #FF4560 #775DD0'.split(' '),
 palette2:'#3F51B5 #03A9F4 #4CAF50 #F9CE1D #FF9800'.split(' '),
 palette3:'#33B2DF #546E7A #D4526E #13D8AA #A5978B'.split(' '),
 palette4:'#4ECDC4 #C7F464 #81D4FA #FD6A6A #546E7A'.split(' '),
 palette5:'#2B908F #F9A3A4 #90EE7E #FA4443 #69D2E7'.split(' '),
 palette6:'#449DD1 #F86624 #EA3546 #662E9B #C5D86D'.split(' '),
 palette7:'#D7263D #1B998B #2E294E #F46036 #E2C044'.split(' '),
 palette8:'#662E9B #F86624 #F9C80E #EA3546 #43BCCD'.split(' '),
 palette9:'#5C4742 #A5978B #8D5B4C #5A2A27 #C4BBAF'.split(' '),
 palette10:'#A300D6 #7D02EB #5653FE #2983FF #00B1F2'.split(' ')
};
export function themePalette(p:ChartPresentation,count:number):readonly string[]|undefined{
 const t=p.theme,m=t?.monochrome;
 if(m?.enabled){
  const rgb=[1,3,5].map(i=>parseInt(m.color.slice(i,i+2),16)),target=m.shadeTo==='light'?255:0;
  return Array.from({length:Math.max(1,count)},(_,i)=>'#'+rgb.map(v=>(v+Math.round((target-v)*m.intensity*i/Math.max(1,count))).toString(16).padStart(2,'0')).join(''));
 }
 return p.colors??palettes[t?.palette??(t?.mode==='dark'?'palette4':t?.mode==='light'?'palette1':'')];
}
