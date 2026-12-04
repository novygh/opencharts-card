import * as echarts from 'echarts';
import {registerCard} from '../.compiled/lovelace/card.js';
registerCard(el=>echarts.init(el,undefined,{renderer:'canvas'}));
