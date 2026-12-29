#!/usr/bin/env node
'use strict';
const {file,parseArgs:parseDiffArgs}=require('./spectral-diff.cjs');
const {parseAnnotationReview,serializeAudit,MAX_REVIEW_BYTES}=require('./lib/annotationReviewAudit');
const {buildDiffAnnotationAudit,checkDiffAnnotationReview}=require('./lib/diffAnnotationReviewAudit');
const usage='Usage: node spectral-diff-annotation-audit.cjs LEFT.html RIGHT.html --left-source LEFT.js --right-source RIGHT.js [--review-file review.json]\nRead-only complete two-way annotation audit or declaration check. Exit 0 audit/all marked reviewed/no annotations, 1 incomplete/needs rework, 2 unverified or invalid.';
function parseArgs(argv){
    let reviewFile;const rest=[];
    for(let i=0;i<argv.length;i++){
        if(argv[i]==='--review-file'){
            if(reviewFile!==undefined||!argv[i+1]||argv[i+1].startsWith('-'))throw Error('one --review-file local path is allowed');
            reviewFile=argv[++i];
        }else rest.push(argv[i]);
    }
    return {...parseDiffArgs(rest),reviewFile};
}
const quote=x=>JSON.stringify(x??null).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);
        if(o.help){console.log(usage);return;}
        const inputs={};
        for(const side of ['left','right']){
            if(!o[side+'Source'])throw Error('Missing --'+side+'-source');
            const source=file(o[side+'Source'],8*1024*1024),html=file(o[side],32*1024*1024);
            inputs[side]={source:source.text,sourceSha256:source.hash,html:html.text,htmlSha256:html.hash};
        }
        const audit=buildDiffAnnotationAudit(inputs);
        if(o.reviewFile){
            const declared=parseAnnotationReview(file(o.reviewFile,MAX_REVIEW_BYTES).text);
            const receipt=checkDiffAnnotationReview(audit,declared);
            console.log(serializeAudit(receipt));process.exitCode=['all-records-marked-reviewed','no-annotation-records'].includes(receipt.status)?0:1;
        }else{console.log(serializeAudit(audit));process.exitCode=0;}
    }catch(e){console.error('Spectral two-way annotation audit: '+quote(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,main};
