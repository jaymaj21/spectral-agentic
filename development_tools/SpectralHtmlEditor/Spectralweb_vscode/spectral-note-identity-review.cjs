#!/usr/bin/env node
'use strict';
// Read-only local ancestor review. No live editor or file writes.
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const {reviewLegacyNoteIdentity}=require('./lib/legacyNoteIdentityPromotion');
const usage='Usage: node spectral-note-identity-review.cjs --source FILE --companion FILE.html [--choices FILE.json] [--candidate-json]\nPrepare one common ancestor before branching. Use the choiceTemplate to explicitly select notes; no files are written or applied. Never redirect output over input files.';
function parseArgs(args){
    if(args.length===1&&['-h','--help'].includes(args[0]))return {help:true};
    const o={},keys=new Set(['source','companion','choices']);
    for(let i=0;i<args.length;i++){
        const a=args[i],k=a.slice(2);
        if(!a.startsWith('--')||Object.hasOwn(o,k))throw Error('Invalid or duplicate option.');
        if(k==='candidate-json'){o[k]=true;continue;}
        if(!keys.has(k)||i+1===args.length||args[i+1].startsWith('--'))throw Error('Unknown or missing option.');
        o[k]=args[++i];
    }
    if(!o.source||!o.companion||o['candidate-json']&&!o.choices)throw Error('Source and companion required; candidate JSON requires explicit choices.');
    return o;
}
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        const source=readLocalReviewSnapshot(o.source,'source'),companion=readLocalReviewSnapshot(o.companion,'html'),snapshots=[source,companion];
        if(source.canonical===companion.canonical||source.identity===companion.identity)throw Error('Source and companion must be distinct files.');
        let manifest;
        if(o.choices){
            const c=readLocalReviewSnapshot(o.choices,'source');
            if(c.bytes>1024*1024||snapshots.some(s=>s.canonical===c.canonical||s.identity===c.identity))throw Error('Choice manifest must be a distinct file within budget.');
            snapshots.push(c);manifest=parseChoiceManifest(c.text.startsWith('\uFEFF')?c.text.slice(1):c.text);
        }
        const result=reviewLegacyNoteIdentity(companion.text,source.text,source.sha256,manifest);
        verifyLocalSnapshots(snapshots);
        const {sourceCandidate,companionHtml,...info}=result;
        const out=o['candidate-json']&&result.status==='verified-identity-promotion-preview'?result:info;
        const encoded=JSON.stringify(out,null,2);
        if(Buffer.byteLength(encoded)>32*1024*1024)throw Error('Review output exceeds byte budget; no truncated candidate emitted.');
        console.log(encoded.replace(/[\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0')));
        process.exitCode=result.status==='blocked'?2:result.status==='needs-identity-promotion-choice'?1:0;
    }catch(e){console.error('Spectral identity review: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,main};
