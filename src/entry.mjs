import * as echarts from 'echarts';
import {registerCard} from '../.compiled/lovelace/card.js';
import {DataPipeline} from './legacy/pipeline.ts';
registerCard(el=>echarts.init(el,undefined,{renderer:'canvas'}),(config,templates)=>new DataPipeline(config,templates));
