'use strict';
// Local host pure planning shared by a future proposal-only session and
// separately invoked native human review. No file write / edit / Save.
const path=require('node:path'),{createHash}=require('node:crypto');
const {planNativeLiteralSourceInsert}=require('./vscodeLiteralSourcePlan');
const {makeProof}=require('./literalAnchorTransport');
const {validateLocalLiteralSourceItems}=require('./sipLiteralSourcePreview');
const {canonical}=require('./sipProtocol');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
function fallbackMode(error){
    if(error?.code==='UNMAPPABLE_TARGET'&&error.message==='Literal source insertion requires the exact raw editor projection (EOL-only normalization).')return 'legacy';
    if(error?.message==='Literal insertion touches an existing rich or named line scope.')return 'scope';
    return null;
}
function planReviewedLiteralMode(vscode,document,fragment,items,mode='exact'){
    if(!['exact','scope','legacy'].includes(mode))throw Error('Unknown source review mode.');
    const eol=document.eol===vscode.EndOfLine.CRLF?'\r\n':document.eol===vscode.EndOfLine.LF?'\n':null;
    validateLocalLiteralSourceItems(document.getText(),items,eol);
    const allowLegacy=mode==='legacy',allowScopeExpansion=mode!=='exact';
    const plan=planNativeLiteralSourceInsert(vscode,document,fragment,items,{allowLegacy});
    const transport=makeProof(document.getText(),fragment,items,{documentEol:eol,allowLegacy,allowScopeExpansion});
    if(plan.editorCandidateFragment!==transport.proposal.editorHtml||plan.sourceCandidateText!==transport.proposal.sourceText||plan.proof.sourceBytesAdded>4096||
        plan.proof.mappingMode!==transport.proposal.mappingMode||plan.proof.rawProjectionExact!==transport.proposal.rawProjectionExact||
        (mode==='legacy'?plan.proof.mappingMode!=='unique-normalized-origin':plan.proof.mappingMode!=='exact-raw-eol'))throw Error('Independent native/transport proof differs.');
    return Object.freeze({mode,plan,transport});
}
// This is staged read-only evidence; it is not a mode approval by a remote
// caller. Local UI must still present explicit choice, complete exact modal.
function preflightForProposal(vscode,document,fragment,items){
    try{return planReviewedLiteralMode(vscode,document,fragment,items,'exact');}
    catch(e){const mode=fallbackMode(e);if(!mode)throw e;return planReviewedLiteralMode(vscode,document,fragment,items,mode);}
}
// Bind current saved physical source/companion identity+bytes, native source
// physical convention, actual live rich generation/epoch/hash (not cached
// editorHtml) and URI. Never disclose these paths/identities in wire replies.
function captureLocalInputBinding({source,companion,document,snapshot,generation}){
    if(typeof generation!=='string'||!generation||!Number.isSafeInteger(document.version)||!Number.isSafeInteger(snapshot.epoch)||
        !source?.canonical||!source?.identity||!companion?.canonical||!companion?.identity)throw Error('Local input evidence missing.');
    return sha(canonical({format:'spectral-local-source-proposal-binding-v1',source:[source.canonical,source.identity,source.sha256],
        companion:[companion.canonical,companion.identity,companion.sha256],uri:document.uri.toString(),version:document.version,eol:document.eol,
        generation,epoch:snapshot.epoch,sourceTextSha256:sha(document.getText()),editorSha256:sha(snapshot.editorHtml),projectionSha256:sha(snapshot.plainText)}));
}
module.exports={fallbackMode,planReviewedLiteralMode,preflightForProposal,captureLocalInputBinding};
