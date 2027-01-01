'use strict';
const {parentPort,workerData}=require('node:worker_threads');
const {readHistoryPairs,readHistoryTriples,readHistoryBaseline,readIndexTriples,recheckIndexIdentity}=require('./gitReviewObjects');
try{if([workerData.working===true,workerData.three===true,workerData.index===true,workerData.indexCheck===true].filter(Boolean).length>1)throw Error('Choose one exact Git review mode.');
    parentPort.postMessage({ok:true,value:(workerData.indexCheck===true?({identity,repo})=>recheckIndexIdentity(identity,repo):workerData.index===true?readIndexTriples:workerData.working===true?readHistoryBaseline:workerData.three===true?readHistoryTriples:readHistoryPairs)(workerData.args)});}
catch(e){parentPort.postMessage({ok:false,error:String(e?.message??'Git review read failed.')});}
