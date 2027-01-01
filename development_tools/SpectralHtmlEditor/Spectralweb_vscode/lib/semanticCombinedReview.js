'use strict';

// Two-step conflict review, bound to the original six complete inputs.
// First explicitly resolve source hunks, then (only after reversible
// literal rebases) review competing rich records at the chosen source.
const {createHash}=require('node:crypto');
const {reviewMerge}=require('./semanticMergeReview');
const {reviewRich}=require('./semanticRichReview');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {reversibleLiteralRebase}=require('./literalSourceRebase');
const {compareAnnotationContexts}=require('./annotationContextReview');
const {traceOutputAnnotations}=require('./outputAnnotationProvenance');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const sides=['base','left','right'];
const exactKeys=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&JSON.stringify(Object.keys(x).sort())===JSON.stringify([...k].sort());
const good=x=>x.projectionVerified&&x.metadataMatchesFile===true&&x.inventoryConfidence==='bounded-balanced'&&!x.warnings.some(w=>w.startsWith('duplicate editor ID'));
function rebaseCompanion(html,original,source,{includeTrace=false}={}){
    const env=splitEnvelope(html,original);
    const old=inspectEditorHtml(html,{sourceText:original,sourceByteHash:hash(original)});
    if(!good(old))throw Error('original metadata, projection, inventory or IDs unverified');
    if(original===source)return {html,edits:[],shellHash:env.shellHash,originalHash:hash(html),normalizedHash:hash(html),annotationContext:compareAnnotationContexts(old,old,{includeAll:includeTrace}),...(includeTrace?{rebasedInventory:old}:{})};
    const rebased=reversibleLiteralRebase({...old,fragment:env.fragment},source);
    const serialized=JSON.stringify(source).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    const ops=[{...env.editor,text:rebased.value.fragment},{...env.plain,text:serialized}].sort((a,b)=>a.start-b.start);
    let cursor=0,out='';
    for(const op of ops){if(op.start<cursor)throw Error('overlapping envelope ranges');out+=html.slice(cursor,op.start)+op.text;cursor=op.end;}
    out+=html.slice(cursor);
    const checked=splitEnvelope(out,source),inv=inspectEditorHtml(out,{sourceText:source,sourceByteHash:hash(source)});
    if(!good(inv)||checked.shellHash!==env.shellHash||checked.fragment!==rebased.value.fragment||checked.metadata.savedAt!==env.metadata.savedAt||
       inv.editorHash!==rebased.value.editorHash||inv.inventory.length!==rebased.value.inventory.length)
        throw Error('rebased companion envelope did not verify');
    return {html:out,edits:rebased.edits,shellHash:env.shellHash,originalHash:hash(html),normalizedHash:hash(out),annotationContext:compareAnnotationContexts(old,inv,{includeAll:includeTrace}),...(includeTrace?{rebasedInventory:inv}:{})};
}
function reviewCombined(baseHtml,leftHtml,rightHtml,options={},manifest,{includeAllOutputAnnotations=false}={}){
    const initial=reviewMerge(baseHtml,leftHtml,rightHtml,options);
    const reviewId=initial.reviewId;
    const common={format:'spectral-combined-review-v1',reviewId,inputs:initial.inputs,requiresReview:true,mergeReady:false};
    const blocked=(code,reason,extra={})=>({...common,status:'blocked',code,reason,...extra});
    if(manifest!==undefined&&(!exactKeys(manifest,['format','reviewId','source','rich'])||manifest.format!=='spectral-combined-choices-v1'||
       manifest.reviewId!==reviewId||manifest.source===null||typeof manifest.source!=='object'||(manifest.rich!==null&&typeof manifest.rich!=='object')))
        throw Error('combined manifest invalid or belongs to different original input bytes');
    const sourceReview=manifest===undefined?initial:reviewMerge(baseHtml,leftHtml,rightHtml,options,manifest.source);
    const choicesTemplate={format:'spectral-combined-choices-v1',reviewId,source:sourceReview.choicesTemplate,rich:null};
    if(sourceReview.status==='unavailable')return blocked('source-unavailable',sourceReview.reason,{sourceReview});
    if(sourceReview.status==='needs-source-choices'){
        if(manifest?.rich!==null&&manifest?.rich!==undefined)throw Error('rich choices require completed source choices');
        return {...common,status:'needs-source-choices',sourceReview,choicesTemplate};
    }
    const source=sourceReview.source.candidate.text,sha=sourceReview.source.candidate.sha256;
    const htmls={base:baseHtml,left:leftHtml,right:rightHtml},rebased={},normalizedOptions={traceAnnotationOrigins:true};
    try{
        for(const s of sides){
            rebased[s]=rebaseCompanion(htmls[s],options[s+'Source'],source,{includeTrace:true});
            if(rebased[s].shellHash!==rebased.base.shellHash)throw Error('original outer companion shells differ');
            normalizedOptions[s+'Source']=source;normalizedOptions[s+'SourceHash']=sha;
        }
    }catch(e){return blocked('source-rebase-refused',e.message,{sourceReview,choicesTemplate});}
    const rebaseProof=Object.fromEntries(sides.map(s=>{const {html,annotationContext,rebasedInventory,...rest}=rebased[s];return [s,rest];}));
    const annotationContext={scope:'original-branch-to-chosen-source',reviewId,candidateSourceSha256:sha,
        branches:Object.fromEntries(sides.map(s=>{const {allRecords,...publicContext}=rebased[s].annotationContext;return [s,publicContext];})),
        notice:'Diagnostic only: preserved payloads can still explain outdated code. Local context is not semantic validation or authorship history; these are branch records, not necessarily selected output annotations.'};
    // The inner choice IDs bind the actual rebased companion bytes; the
    // outer review ID additionally binds the original source and HTML
    // bytes. Never treat rebased inputs as new user-approved originals.
    const p=reviewRich(rebased.base.html,rebased.left.html,rebased.right.html,normalizedOptions,manifest?.rich??undefined);
    choicesTemplate.rich=p.choicesTemplate??null;
    if(p.status==='needs-rich-choices')return {...common,status:'needs-rich-choices',sourceReview,richReview:p,choicesTemplate,rebaseProof,annotationContext};
    if(p.status!=='verified-rich-choice-preview')
        return blocked('rich-review-refused',p.reason,{sourceReview,richReview:p,choicesTemplate,rebaseProof,annotationContext});
    if(p.sourceCandidate!==source||p.sourceSha256!==sha||hash(p.companionHtml)!==p.companionSha256)
        return blocked('final-verification-failed','final source or companion digest mismatch',{sourceReview,choicesTemplate,rebaseProof,annotationContext});
    let outputAnnotationProvenance;
    try{
        const final=inspectEditorHtml(p.companionHtml,{sourceText:source,sourceByteHash:sha});
        outputAnnotationProvenance=traceOutputAnnotations({reviewId,choicesSha256:hash(JSON.stringify(choicesTemplate)),sourceSha256:sha,
            companionSha256:p.companionSha256,final,routes:p.annotationOrigins,richGroups:p.groups,richChoices:p.choicesTemplate,includeAll:includeAllOutputAnnotations===true,
            branches:Object.fromEntries(sides.map(s=>[s,{context:rebased[s].annotationContext,rebased:rebased[s].rebasedInventory}]))});
    }catch(e){return blocked('annotation-provenance-refused',e.message,{sourceReview,choicesTemplate,rebaseProof,annotationContext});}
    return {...common,status:'verified-combined-preview',sourceReview,richReview:{groups:p.groups,choicesTemplate:p.choicesTemplate,normalizedReviewId:p.reviewId,
        inputs:p.inputs,normalizedHtmlHashes:p.normalizedHtmlHashes,selections:p.selections,...(p.mixedStage?{mixedStage:p.mixedStage,stageBindingSha256:p.stageBindingSha256}:{})},
        choicesTemplate,rebaseProof,annotationContext,outputAnnotationProvenance,sourceCandidate:source,sourceSha256:sha,sourceBytes:p.sourceBytes,
        companionHtml:p.companionHtml,companionSha256:p.companionSha256,companionBytes:p.companionBytes,
        proof:{...p.proof,originalInputHashesBound:true,allSourceRebasesReversible:true,finalSourceCandidateExact:true},
        notice:'Explicit source choices and rich choices verified with reversible literal rebases; review all annotation context. Complete inert preview only; no files written.'};
}
module.exports={reviewCombined,rebaseCompanion};
