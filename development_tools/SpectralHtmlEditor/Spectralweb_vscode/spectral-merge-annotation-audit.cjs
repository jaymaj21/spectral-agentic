#!/usr/bin/env node
'use strict';
const {file}=require('./spectral-diff.cjs');
const {parseReviewArgs}=require('./spectral-merge-review.cjs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {reviewCombined}=require('./lib/semanticCombinedReview');
const {buildAnnotationReviewAudit,checkAnnotationReview,parseAnnotationReview,serializeAudit,MAX_REVIEW_BYTES}=require('./lib/annotationReviewAudit');
const usage='Usage: node spectral-merge-annotation-audit.cjs BASE.html LEFT.html RIGHT.html --base-source BASE.js --left-source LEFT.js --right-source RIGHT.js [--choices choices.json] [--review-file review.json]\nOutputs read-only complete JSON audit/template, or recomputed declared-review receipt. No files written. Exit 0 complete audit/all marked reviewed/no annotations, 1 pending choices/unreviewed/needs-rework, 2 unverified or invalid.';
function parseArgs(argv){
    let reviewFile;const rest=[];
    for(let i=0;i<argv.length;i++){
        if(argv[i]==='--review-file'){
            if(reviewFile!==undefined||!argv[i+1]||argv[i+1].startsWith('-'))throw Error('one --review-file local path is allowed');
            reviewFile=argv[++i];
        }else rest.push(argv[i]);
    }
    return {...parseReviewArgs(rest),reviewFile};
}
const quote=x=>JSON.stringify(x??null).replace(/[\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);
        if(o.help){console.log(usage);return;}
        const opts={};
        for(const side of ['base','left','right']){
            if(!o[side+'Source'])throw Error('Missing --'+side+'-source');
            const x=file(o[side+'Source'],8*1024*1024);opts[side+'Source']=x.text;opts[side+'SourceHash']=x.hash;
        }
        const [b,l,r]=o.files.map(f=>file(f,32*1024*1024).text);
        const choices=o.choices?parseChoiceManifest(file(o.choices,1024*1024).text):undefined;
        const preview=reviewCombined(b,l,r,opts,choices,{includeAllOutputAnnotations:true});
        if(preview.status!=='verified-combined-preview'){
            if(o.reviewFile)throw Error('Cannot validate a checklist while the exact output is unverified or choices are pending.');
            console.log(serializeAudit({format:'spectral-annotation-audit-unavailable-v1',status:preview.status,
                reason:preview.reason??null,reviewId:preview.reviewId,choicesTemplate:preview.choicesTemplate??null,
                notice:'Complete merge choices and verification first. No annotation checklist or write authority.'}));
            process.exitCode=preview.status==='blocked'?2:1;
            return;
        }
        const audit=buildAnnotationReviewAudit(preview);
        if(o.reviewFile){
            const declared=parseAnnotationReview(file(o.reviewFile,MAX_REVIEW_BYTES).text);
            const receipt=checkAnnotationReview(audit,declared);
            console.log(serializeAudit(receipt));
            process.exitCode=['all-records-marked-reviewed','no-annotation-records'].includes(receipt.status)?0:1;
        }else{
            console.log(serializeAudit(audit));
            process.exitCode=0;
        }
    }catch(e){console.error('Spectral annotation audit: '+quote(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,main};
