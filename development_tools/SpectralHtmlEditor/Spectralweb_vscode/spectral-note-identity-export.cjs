#!/usr/bin/env node
'use strict';
const {previewIdentityExport}=require('./lib/legacyNoteIdentityExport');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./lib/vscodeReviewInputs');
const {parseChoiceManifest}=require('./lib/semanticMergeReview');
const usage='Usage: node spectral-note-identity-export.cjs --source ANCESTOR --companion ANCESTOR.html --choices FILE.json --output-dir NEW_ISOLATED_DIR [--approve FILE.json]\nNo output files until exact approval; never overwrites an ancestor or changes live editors/Git.';
function parseArgs(args){
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    const o={},keys=new Set(['source','companion','choices','output-dir','approve']);
    for(let i=0;i<args.length;i+=2){
        const a=args[i],k=a.slice(2);
        if(!a.startsWith('--')||!keys.has(k)||Object.hasOwn(o,k)||i+1===args.length||args[i+1].startsWith('--'))throw Error('Invalid option.');
        o[k]=args[i+1];
    }
    if(['source','companion','choices','output-dir'].some(k=>!o[k]))throw Error('Missing required option.');
    return o;
}
function main(argv=process.argv.slice(2)){
    try{
        const o=parseArgs(argv);if(o.help){console.log(usage);return;}
        const a=o.approve?readLocalReviewSnapshot(o.approve,'source'):null;
        if(a&&a.bytes>1024*1024)throw Error('Approval exceeds byte budget.');
        const approval=a?parseChoiceManifest(a.text.startsWith('\uFEFF')?a.text.slice(1):a.text):undefined;
        const r=previewIdentityExport({source:o.source,companion:o.companion,choices:o.choices,outputDir:o['output-dir'],approvalPath:o.approve,verifyAdditional:a?()=>verifyLocalSnapshots([a]):null},approval);
        console.log(JSON.stringify(r,null,2));process.exitCode=r.status==='exported'?0:1;
    }catch(e){console.error('Spectral identity export: '+JSON.stringify(e.message)+'\n'+usage);process.exitCode=2;}
}
if(require.main===module)main();
module.exports={parseArgs,main};
