#!/usr/bin/env node
'use strict';
const {readHistoryTriples,explicitMergePaths}=require('./lib/gitReviewObjects');
const {reviewHistoricalMerge}=require('./lib/historicalMergeReview');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {summary}=require('./spectral-merge-combined-review.cjs');
const {renderReviewHtml}=require('./lib/semanticReviewPage');
const usage='Usage: node spectral-git-merge-review.cjs --repo ROOT --base REF --left REF --right REF --source REPO/PATH --companion REPO/PATH [--left-source REPO/PATH --left-companion REPO/PATH --right-source REPO/PATH --right-companion REPO/PATH] [--choices FILE.json] [--json | --audit | --page]\nExplicit common ancestor; committed blob preview only, no writes or merge application.';
function parseArgs(args){
    const o={},required=['repo','base','left','right','source','companion'],values=new Set([...required,'choices','left-source','left-companion','right-source','right-companion']),flags=new Set(['json','audit','page']);
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    for(let i=0;i<args.length;i++){
        const a=args[i];if(!a.startsWith('--'))throw Error('Unknown argument.');
        const k=a.slice(2),field=k.replace(/^(left|right)-(source|companion)$/,(_,side,kind)=>side+kind[0].toUpperCase()+kind.slice(1));if(Object.hasOwn(o,field))throw Error('Duplicate option.');
        if(values.has(k)){if(i+1===args.length)throw Error('Missing option value.');o[field]=args[++i];}
        else if(flags.has(k))o[k]=true;else throw Error('Unknown option.');
    }
    if(required.some(k=>!Object.hasOwn(o,k)))throw Error('All six input options are required.');
    explicitMergePaths(o.leftSource,o.leftCompanion,o.rightSource,o.rightCompanion);
    if([o.json,o.audit,o.page].filter(Boolean).length>1)throw Error('Choose full JSON, audit-only JSON or offline page.');
    return o;
}
const safe=s=>s.replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        const manifestFile=o.choices?readLocalReviewSnapshot(o.choices,'source'):null;
        if(manifestFile&&manifestFile.bytes>1024*1024)throw Error('Choice manifest exceeds byte budget.');
        const manifest=manifestFile?parseChoiceManifest(manifestFile.text.startsWith('\uFEFF')?manifestFile.text.slice(1):manifestFile.text):undefined;
        const result=reviewHistoricalMerge(readHistoryTriples(o),manifest,{audit:o.audit===true});
        if(manifestFile)verifyLocalSnapshots([manifestFile]);
        let output;
        if(o.page)output=renderReviewHtml(result);
        else if(o.audit){
            // Audit mode does not emit complete companion/source payloads.
            const {review,...meta}=result;
            output=JSON.stringify({...meta,review:{status:review.status,reviewId:review.reviewId,inputs:review.inputs,
                sourceSha256:review.sourceSha256,companionSha256:review.companionSha256,reason:review.reason??null}},null,2);
        }else if(o.json)output=JSON.stringify(result,null,2);
        else output=['Historical Git three-way review (read-only)',...['base','left','right'].map(s=>s+': '+JSON.stringify(result.history[s])),
            'Pinned history binding SHA-256 '+result.history.bindingSha256,summary(result.review),
            'Use --json and copy the OUTER historical choicesTemplate, resolve source choices before rich choices, and rerun with --choices.'].join('\n');
        if(Buffer.byteLength(output)>32*1024*1024)throw Error('Historical review exceeds output byte budget; no truncated report emitted.');
        if(o.page){process.stdout.write(output);return;}
        console.log(safe(output));
        process.exitCode=result.status==='verified-combined-preview'?0:result.status==='blocked'?2:1;
    }catch(e){console.error(safe('Spectral Git merge review: '+JSON.stringify(e.message)+'\n'+usage));process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,main};
