#!/usr/bin/env node
'use strict';
const {readHistoryTriples,explicitMergePaths}=require('./lib/gitReviewObjects');
const {previewHistoricalExport}=require('./lib/historicalMergeExport');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const usage='Usage: node spectral-git-merge-export.cjs --repo ROOT --base REF --left REF --right REF --source REPO/PATH --companion REPO/PATH [--left-source REPO/PATH --left-companion REPO/PATH --right-source REPO/PATH --right-companion REPO/PATH] --output-dir NEW_OUTSIDE_REPO --source-name NAME [--choices FILE.json] [--approve APPROVAL.json]\nNo output until exact new-only approval; never applies to checkout.';
function parseArgs(args){
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    const o={},required=['repo','base','left','right','source','companion','output-dir','source-name'],allowed=new Set([...required,'choices','approve','left-source','left-companion','right-source','right-companion']);
    for(let i=0;i<args.length;i+=2){
        const a=args[i],k=a.slice(2),field=k.replace(/^(left|right)-(source|companion)$/,(_,side,kind)=>side+kind[0].toUpperCase()+kind.slice(1));if(!a.startsWith('--')||!allowed.has(k)||Object.hasOwn(o,field)||i+1===args.length)throw Error('Invalid or duplicate option.');
        o[field]=args[i+1];
    }
    if(required.some(k=>!Object.hasOwn(o,k)))throw Error('All input/destination options required.');
    explicitMergePaths(o.leftSource,o.leftCompanion,o.rightSource,o.rightCompanion);
    return o;
}
function main(){
    try{
        const o=parseArgs(process.argv.slice(2));if(o.help){console.log(usage);return;}
        const snapshots=[];
        function readJSON(file){
            if(file===undefined)return undefined;
            const x=readLocalReviewSnapshot(file,'source');if(x.bytes>1024*1024)throw Error('Manifest exceeds byte budget.');
            snapshots.push(x);return parseChoiceManifest(x.text.startsWith('\uFEFF')?x.text.slice(1):x.text);
        }
        const manifest=readJSON(o.choices),approval=readJSON(o.approve),capture=readHistoryTriples(o);
        const result=previewHistoricalExport(capture,manifest,o['output-dir'],o['source-name'],approval,{verifyAdditional:()=>verifyLocalSnapshots(snapshots)});
        // Candidate media is not dumped by this CLI: use review --page/--json.
        const {review,...output}=result;console.log(JSON.stringify(output,null,2));
        process.exitCode=result.status==='exported'?0:result.status==='approval-required'?1:2;
    }catch(e){console.error('Spectral historical export: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs};
