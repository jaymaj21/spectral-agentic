#!/usr/bin/env node
'use strict';
// Disk-only baseline comparison. No Git index, editor buffer, filter,
// checkout, write or shell operation is involved.
const {readHistoryBaseline}=require('./lib/gitReviewObjects');
const {readWorkingPairFromDisk,verifyWorkingPairOnDisk,workingComparisonEvidence,buildWorkingVisualDiff,workingAuditInputs}=require('./lib/vscodeWorkingDiffInputs');
const {compareEditorHtml}=require('./lib/semanticRichDiff');
const {buildDiffAnnotationAudit}=require('./lib/diffAnnotationReviewAudit');
const {renderVisualDiffHtml}=require('./lib/visualDiffPage');
const {summary}=require('./spectral-diff.cjs');
const usage='Usage: node spectral-git-working-review.cjs --repo ROOT [--baseline REF] --source REPO/PATH --companion REPO/PATH [--json | --audit | --page] [--exit-code]\nCommitted Git baseline (default HEAD) vs exact saved worktree disk. No staged or unsaved buffers, no writes.';
function parseArgs(args){
    const o={},required=['repo','source','companion'],values=new Set([...required,'baseline']),flags=new Set(['json','audit','page','exit-code']);
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    for(let i=0;i<args.length;i++){
        const a=args[i];if(!a.startsWith('--'))throw Error('Unknown argument.');
        const k=a.slice(2);if(Object.hasOwn(o,k))throw Error('Duplicate option.');
        if(values.has(k)){if(i+1===args.length)throw Error('Missing option value.');o[k]=args[++i];}
        else if(flags.has(k))o[k]=true;else throw Error('Unknown option.');
    }
    if(required.some(k=>!Object.hasOwn(o,k)))throw Error('Repo, source and companion required.');
    if([o.json,o.audit,o.page].filter(Boolean).length>1||o.page&&o['exit-code'])throw Error('Choose JSON, complete audit, or offline page; page cannot use --exit-code.');
    return o;
}
function review(o){
    const capture=readHistoryBaseline({...o,left:o.baseline??'HEAD'}),working=readWorkingPairFromDisk(capture);
    const evidence=workingComparisonEvidence(capture,working),inputs=workingAuditInputs(capture,working);
    const {left:L,right:R}=inputs,diff=compareEditorHtml(L.html,R.html,{leftSource:L.source,rightSource:R.source,leftSourceHash:L.sourceSha256,rightSourceHash:R.sourceSha256});
    const result={format:'spectral-git-working-review-v1',evidence,diff,notice:'Committed baseline versus saved disk only; no index, unsaved buffers, source writes or merge.'};
    if(o.audit)result.audit={...buildDiffAnnotationAudit(inputs),gitWorkingComparison:evidence};
    const page=o.page?renderVisualDiffHtml(buildWorkingVisualDiff(capture,working)):null;
    verifyWorkingPairOnDisk(capture,working);
    return {result,page};
}
const safe=s=>s.replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        const {result,page}=review(o);
        const output=o.page?page:o.json||o.audit?JSON.stringify(result,null,2):
            'Git baseline vs saved working copy\n'+JSON.stringify(result.evidence,null,2)+'\n'+summary(result.diff);
        if(Buffer.byteLength(output)>32*1024*1024)throw Error('Review exceeds output byte budget.');
        if(o.page){process.stdout.write(output);return;}
        console.log(safe(output));
        const d=result.diff;
        if(!d.comparable||!d.rich||!d.source.available||!d.projectionsVerified||d.left.metadataMatchesFile===false||d.right.metadataMatchesFile===false||
            d.left.inventoryConfidence!=='bounded-balanced'||d.right.inventoryConfidence!=='bounded-balanced'||[...d.left.warnings,...d.right.warnings].some(w=>w.startsWith('duplicate editor ID')))process.exitCode=2;
        else if(o['exit-code']&&(d.source.changed||result.evidence.baseline.companion.sha256!==result.evidence.working.companion.sha256||d.editorMarkupChanged||d.rich.changes.length||d.rich.ambiguous.length))process.exitCode=1;
    }catch(e){console.error(safe('Spectral working review: '+JSON.stringify(e.message)+'\n'+usage));process.exitCode=2;}
}
if(require.main===module)main();
module.exports={review,parseArgs};
