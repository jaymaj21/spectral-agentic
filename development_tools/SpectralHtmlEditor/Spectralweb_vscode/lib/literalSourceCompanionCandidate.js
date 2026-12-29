'use strict';
// Strict complete companion assembly for the *already verified* literal
// source proposal. Inert local bytes only, no file writes, shell execution,
// native source mutation, new timestamp or canonical save.
const {createHash}=require('node:crypto');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {undoLiteralSourcePreview}=require('./sipLiteralSourcePreview');
const {compareAnnotationContexts}=require('./annotationContextReview');
const sha=x=>createHash('sha256').update(x,'utf8').digest('hex');
const good=x=>x.projectionVerified&&x.metadataMatchesFile===true&&x.inventoryConfidence==='bounded-balanced'&&
    !x.warnings.some(w=>w.startsWith('duplicate editor ID'));
const fail=(code,message)=>{throw Object.assign(Error(message),{code});};
const records=i=>i.inventory.map(x=>[x.ordinal,x.kind,x.category,x.id,x.rawHashScope,x.rawHash,x.semanticHash,
    x.rawHashScope==='subtree'?x.subtreeHash:null]);
function substitute(original,ops){
    let last=0,out='',inverse=[];
    for(const op of ops){
        if(!Number.isSafeInteger(op.start)||!Number.isSafeInteger(op.end)||op.start<last||op.end<op.start||op.end>original.length)
            fail('COMPANION_ROUNDTRIP_FAILED','Companion replacement span invalid.');
        out+=original.slice(last,op.start);const start=out.length;
        out+=op.text;inverse.push({start,end:out.length,original:original.slice(op.start,op.end),replacement:op.text});
        last=op.end;
    }
    out+=original.slice(last);
    let recovered=out;
    for(const op of inverse.slice().reverse()){
        if(recovered.slice(op.start,op.end)!==op.replacement)fail('COMPANION_ROUNDTRIP_FAILED','Companion inverse span differs.');
        recovered=recovered.slice(0,op.start)+op.original+recovered.slice(op.end);
    }
    if(recovered!==original)fail('COMPANION_ROUNDTRIP_FAILED','Companion inverse did not recover exact original.');
    return {out,inverse};
}
function assembleLiteralSourceCompanion(sourceFileText,originalHtml,proposal,{includeAllImpact=false}={}){
    if(typeof sourceFileText!=='string'||typeof originalHtml!=='string'||
        Buffer.from(sourceFileText,'utf8').toString('utf8')!==sourceFileText||
        Buffer.from(originalHtml,'utf8').toString('utf8')!==originalHtml)
        fail('UNVERIFIED_COMPANION_ENVELOPE','Exact UTF-8 original source and companion required.');
    const bom=sourceFileText.startsWith('\uFEFF'),source=bom?sourceFileText.slice(1):sourceFileText;
    let env;
    try{env=splitEnvelope(originalHtml,sourceFileText);}
    catch{fail('UNVERIFIED_COMPANION_ENVELOPE','Original full companion envelope or declared raw source unverified.');}
    const before=inspectEditorHtml(originalHtml,{sourceText:sourceFileText,sourceByteHash:sha(sourceFileText)});
    if(!good(before))fail('UNVERIFIED_COMPANION_ENVELOPE','Original metadata, projection, inventory or IDs unverified.');
    if(!proposal||proposal.richInventoryPreserved!==true||proposal.rawEditorSpliceExact!==true||
        proposal.normalizedProjectionVerified!==true||proposal.sourceBeforeSha256!==sha(source)||
        proposal.editorBeforeSha256!==sha(env.fragment))
        fail('COMPANION_ROUNDTRIP_FAILED','Exact literal source proposal required.');
    let inverse;
    try{inverse=undoLiteralSourcePreview(proposal.sourceText,proposal.editorHtml,proposal);}
    catch{fail('COMPANION_ROUNDTRIP_FAILED','Literal source or rich inverse unverified.');}
    if(inverse.sourceText!==source||inverse.editorHtml!==env.fragment)
        fail('COMPANION_ROUNDTRIP_FAILED','Literal proposal did not invert to these originals.');
    const candidate=(bom?'\uFEFF':'')+proposal.sourceText;
    if(Buffer.from(candidate,'utf8').toString('utf8')!==candidate||
        Buffer.byteLength(candidate)-Buffer.byteLength(sourceFileText)!==proposal.sourceBytesAdded)
        fail('COMPANION_ROUNDTRIP_FAILED','Physical source candidate byte addition unverified.');
    // Script type is application/json, but escape HTML-significant text
    // within the JSON token so no literal closing script tag is introduced.
    const serialized=JSON.stringify(candidate).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    const ops=[{...env.editor,text:proposal.editorHtml},{...env.plain,text:serialized}].sort((a,b)=>a.start-b.start);
    const {out}=substitute(originalHtml,ops);
    if(Buffer.byteLength(out,'utf8')>16*1024*1024)fail('LIMIT','Complete companion candidate exceeds local budget.');
    let reopened;
    try{reopened=splitEnvelope(out,candidate);}
    catch{fail('COMPANION_ROUNDTRIP_FAILED','Complete companion envelope failed inert reopening.');}
    if(reopened.shellHash!==env.shellHash||reopened.fragment!==proposal.editorHtml||
        reopened.metadata.savedAt!==env.metadata.savedAt||
        reopened.metadata.sourceFileName!==env.metadata.sourceFileName)
        fail('COMPANION_ROUNDTRIP_FAILED','Preserved companion shell or metadata changed.');
    const after=inspectEditorHtml(out,{sourceText:candidate,sourceByteHash:sha(candidate)});
    if(!good(after)||after.editorHash!==proposal.editorAfterSha256)
        fail('COMPANION_ROUNDTRIP_FAILED','Complete companion source projection or inventory did not verify.');
    const oldRecords=records(before),newRecords=records(after),oldHash=sha(JSON.stringify(oldRecords));
    if(JSON.stringify(oldRecords)!==JSON.stringify(newRecords))
        fail('COMPANION_INVENTORY_CHANGED','Ordered rich payload or tags changed.');
    let context;
    try{context=compareAnnotationContexts(before,after,{includeAll:includeAllImpact===true});}
    catch{fail('COMPANION_INVENTORY_CHANGED','Annotation context or ordered payload proof unavailable.');}
    return {format:'spectral-literal-complete-companion-v1',status:'verified-complete-candidate',sourceCandidate:candidate,companionHtml:out,
        sourceSha256:sha(candidate),companionSha256:sha(out),sourceBytes:Buffer.byteLength(candidate),companionBytes:Buffer.byteLength(out),
        proof:{originalSourceSha256:sha(sourceFileText),originalCompanionSha256:sha(originalHtml),originalShellSha256:env.shellHash,
            candidateShellSha256:reopened.shellHash,editorBeforeSha256:before.editorHash,editorAfterSha256:after.editorHash,
            richInventorySha256:oldHash,inventoryRecords:oldRecords.length,richInventoryPreserved:true,outerBytesPreserved:true,
            metadataExact:true,completeCompanionRoundTrip:true,fullCompanionInverseVerified:true,literalInverseVerified:true,
            physicalSourceSha256:sha(candidate),sourceBytesAdded:proposal.sourceBytesAdded,rawProjectionExact:proposal.rawProjectionExact,
            rawEditorSpliceExact:true,normalizedProjectionVerified:true,savedAtInherited:env.metadata.savedAt??null,notSaved:true},
        annotationContext:{summary:context.summary,byKind:context.byKind,evidenceSha256:context.evidenceSha256,
            noteContextSummary:context.noteContextSummary,mediaContextSummary:context.mediaContextSummary,
            rasterAudioContextSummary:context.rasterAudioContextSummary,notice:'Payload integrity is not explanation freshness; changed or uncertain contexts need review.'},
        impactRows:{records:context.records,omitted:context.omitted,...(includeAllImpact===true?{allRecords:context.allRecords}:{})},
        notice:'Inert complete candidate data only. Existing active markup is preserved, not sanitized. Not a save, live edit or authorization to write.'};
}
module.exports={assembleLiteralSourceCompanion};
