'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const {readHistoryPairs,readHistoryTriples,readHistoryBaseline}=require('./gitReviewObjects');
try{parentPort.postMessage({ok:true,value:(workerData.working===true?readHistoryBaseline:workerData.three===true?readHistoryTriples:readHistoryPairs)(workerData.args)});}
catch(e){parentPort.postMessage({ok:false,error:String(e?.message??'Historical read failed.')});}
