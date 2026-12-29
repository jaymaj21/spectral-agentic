#!/usr/bin/env node
'use strict';
// Private local explicit new-only export. Never applies to an existing file.
const {previewLiteralExport}=require('./lib/literalSourceExport');
const {readLocalAssetSnapshot,requireSameAsset}=require('./lib/sipLocalAssetSnapshot');
const {readJson,MAX_FRAME_BYTES}=require('./lib/sipProtocol');
const usage='Usage: node spectral-source-insertion-export.cjs --source FILE --companion FILE --items INSERTIONS.json --output-dir NEW_ISOLATED_DIRECTORY [--legacy] [--document-eol lf|crlf|cr] [--approve APPROVAL.json]\nPreview first (exit 1) with exact approval template. Explicit matching approved:true publishes a new isolated pair and receipt (exit 0). Refusal exit 2. Never overwrites or edits source, companion, checkout or native editor.';
function parseArgs(args){
    if(args.length===1&&['--help','-h'].includes(args[0]))return {help:true};
    const allowed=new Set(['source','companion','items','output-dir','legacy','document-eol','approve']),o={};
    for(let i=0;i<args.length;i++){
        const flag=args[i],k=flag.slice(2);
        if(!flag.startsWith('--')||!allowed.has(k)||Object.hasOwn(o,k))throw Error('Unknown or duplicate option.');
        if(k==='legacy'){o[k]=true;continue;}
        const v=args[++i];if(typeof v!=='string'||!v.length||v.startsWith('--'))throw Error('Missing required value.');
        o[k]=v;
    }
    if(['source','companion','items','output-dir'].some(k=>!Object.hasOwn(o,k)))throw Error('Explicit three inputs and new output directory required.');
    if(o['document-eol']!==undefined&&!['lf','crlf','cr'].includes(o['document-eol']))throw Error('Document EOL must be lf, crlf or cr.');
    return {source:o.source,companion:o.companion,items:o.items,outputDir:o['output-dir'],legacy:o.legacy===true,documentEol:o['document-eol'],approvalPath:o.approve};
}
function main(args=process.argv.slice(2)){
    try{
        const o=parseArgs(args);if(o.help){console.log(usage);return 0;}
        let approval,approvalSnapshot;
        if(o.approvalPath){
            approvalSnapshot=readLocalAssetSnapshot(o.approvalPath,{maxBytes:MAX_FRAME_BYTES,label:'Asset'});
            const b=approvalSnapshot.bytes;
            const bom=b[0]===0xef&&b[1]===0xbb&&b[2]===0xbf;
            approval=readJson(bom?b.subarray(3):b);
            if(!approval||typeof approval!=='object'||Array.isArray(approval))throw Error('Exact approval JSON object required.');
        }
        const result=previewLiteralExport(o,approval,{verifyAdditional:()=>{if(approvalSnapshot)requireSameAsset(approvalSnapshot,readLocalAssetSnapshot(o.approvalPath,{maxBytes:MAX_FRAME_BYTES,label:'Asset'}),'Asset');}});
        console.log(JSON.stringify(result,null,2));return result.status==='exported'?0:1;
    }catch(e){console.error('Spectral literal source export: '+JSON.stringify(e.message)+'\n'+usage);return 2;}
}
if(require.main===module)process.exitCode=main();
module.exports={parseArgs,main};
