#!/usr/bin/env node
'use strict';
const {readHistoryPairs}=require('./lib/gitReviewObjects');
const {compareEditorHtml}=require('./lib/semanticRichDiff');
const {buildDiffAnnotationAudit}=require('./lib/diffAnnotationReviewAudit');
const {summary}=require('./spectral-diff.cjs');
const usage='Usage: node spectral-git-review.cjs --repo ROOT --left REF --right REF --source REPO/PATH --companion REPO/PATH [--json] [--audit]\nREF: HEAD, full object ID or fully qualified local ref. Read-only committed blob inspection, no checkout or fetch.';
function parseArgs(args){
    const o={},values=new Set(['repo','left','right','source','companion']),flags=new Set(['json','audit']);
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    for(let i=0;i<args.length;i++){
        const a=args[i];if(!a.startsWith('--'))throw Error('Unknown argument.');
        const k=a.slice(2);if(Object.hasOwn(o,k))throw Error('Duplicate option.');
        if(values.has(k)){if(i+1===args.length)throw Error('Missing option value.');o[k]=args[++i];}
        else if(flags.has(k))o[k]=true;else throw Error('Unknown option.');
    }
    if([...values].some(x=>!Object.hasOwn(o,x)))throw Error('All five input options are required.');
    return o;
}
function review(o){
    const {inputs,evidence}=readHistoryPairs(o),L=inputs.left,R=inputs.right;
    const diff=compareEditorHtml(L.html,R.html,{leftSource:L.source,rightSource:R.source,leftSourceHash:L.sourceSha256,rightSourceHash:R.sourceSha256});
    // Only compute full annotation evidence when explicitly requested;
    // the audit enforces strict verified projection and nonstale metadata.
    const audit=o.audit?buildDiffAnnotationAudit(inputs):undefined;
    return {format:'spectral-git-review-v1',evidence,diff,...(audit?{audit}:{}),
        notice:'Historical committed blobs only; no working-tree navigation, source writes, merge or approval.'};
}
const safeOutput=s=>s.replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        const result=review(o);
        if(o.json||o.audit)console.log(safeOutput(JSON.stringify(result,null,2)));
        else{
            console.log('Historical Git review (committed blobs only)');
            for(const side of ['left','right'])console.log(safeOutput(side+': '+JSON.stringify(result.evidence[side])));
            console.log(safeOutput(summary(result.diff)));
        }
        if(!result.diff.comparable||!result.diff.source.available||!result.diff.projectionsVerified)process.exitCode=2;
    }catch(e){console.error(safeOutput('Spectral Git review: '+JSON.stringify(e.message)+'\n'+usage));process.exitCode=2;}
}
if(require.main===module)main();
module.exports={review,parseArgs};
