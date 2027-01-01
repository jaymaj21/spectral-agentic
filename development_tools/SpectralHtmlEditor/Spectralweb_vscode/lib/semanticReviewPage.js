'use strict';

// Self-contained offline review page. Never insert supplied code, note
// markup, URLs or companion HTML into the executable DOM. All content is
// data; locally authored script creates only text nodes and controls.
const {createHash}=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const asset=name=>fs.readFileSync(path.join(__dirname,'../media',name),'utf8').replace(/\r\n?/g,'\n');
const digest=s=>createHash('sha256').update(s,'utf8').digest('base64');
function reviewData(result,{boundedNative=false}={}){
    const relocated=result.format==='spectral-git-relocated-merge-review-v1';
    if(relocated&&!result.review)return {status:result.status,reason:result.reason??null,identityOnly:true,
        history:result.history,relocation:{identity:result.identity,choicesTemplate:result.choicesTemplate??null}};
    const p=result.review??result;
    if(p.format!=='spectral-combined-review-v1')throw Error('expected combined review or export preview');
    const source=p.sourceReview?.source,rich=p.richReview,allDecisions=p.sourceReview?.rich?.decisions??[];
    // Native UI was already bounded to 80 visible decisions, but the
    // page used to serialize every decision anyway (including literal
    // rich text). Prioritize and bound the actual delivered data, not
    // the authoritative review, choices, ambiguity or export proof.
    const category=d=>(d.base??d.left?.item??d.right?.item)?.category==='annotation';
    const styled=d=>Boolean(d.base?.styledExplanation||d.left?.item?.styledExplanation||d.right?.item?.styledExplanation);
    const richDecisions=boundedNative?[...allDecisions].sort((a,b)=>
        Number(b.status==='conflict')-Number(a.status==='conflict')||Number(category(b))-Number(category(a))||
        Number(styled(b))-Number(styled(a))).slice(0,80):allDecisions;
    const {allRecords,...boundedProvenance}=p.outputAnnotationProvenance??{};
    // Keep the page bounded; no full input documents, arbitrary URLs or
    // unused nested reports. Exact verified output is included as text.
    return {status:p.status,reason:p.reason??result.reason??null,reviewId:p.reviewId,inputs:p.inputs,
        ...((result.format==='spectral-git-merge-review-v1'||relocated)&&result.history?{history:result.history}:{}),
        ...(result.format==='spectral-git-index-merge-review-v1'&&result.indexConflict?{indexConflict:result.indexConflict}:{}),
        ...(relocated?{relocation:{identity:result.identity,normalization:result.normalization,choicesTemplate:result.choicesTemplate}}:{}),
        sourceGroups:source?.groups??[],independentEdits:source?.independentEdits??0,
        richGroups:rich?.groups??[],mixedStage:rich?.mixedStage??null,mixedStageBindingSha256:rich?.stageBindingSha256??null,explicitAnonymousNoteSlotEvidence:p.proof?.anonymousNoteSlotEvidence??null,explicitDeletionDecisions:p.proof?.explicitDeletionDecisions??null,explicitAdditionDecisions:p.proof?.explicitAdditionDecisions??null,explicitOrderedAdditionDecision:p.proof?.explicitOrderedAdditionDecision??null,explicitOrderedAdditionDecisions:p.proof?.explicitOrderedAdditionDecisions??null,unsupported:rich?.unsupported??[],ambiguities:rich?.ambiguities??p.sourceReview?.rich?.ambiguities??[],
        richDecisions,richDecisionsTotal:allDecisions.length,annotationContext:p.annotationContext??null,outputAnnotationProvenance:p.outputAnnotationProvenance?boundedProvenance:null,choicesTemplate:p.choicesTemplate??null,
        sourceCandidate:source?.candidate?.text??null,
        complete:p.status==='verified-combined-preview'?{source:p.sourceCandidate,companion:p.companionHtml,
            sourceSha256:p.sourceSha256,companionSha256:p.companionSha256,sourceBytes:p.sourceBytes,companionBytes:p.companionBytes}:null,
        approvalTemplate:result.status==='approval-required'?result.approvalTemplate:null};
}
function renderReviewHtml(result,{webview=null}={}){
    if(result.format==='spectral-git-index-merge-review-v1'&&webview){
        const preview=webview.indexConflictPreviewOnly===true&&webview.previewOnly===true&&webview.indexExportOnly!==true;
        const isolated=webview.indexExportOnly===true&&webview.previewOnly===false&&webview.indexConflictPreviewOnly!==true;
        if((!preview&&!isolated)||webview.navigationAvailable!==false||webview.auditAvailable!==false||
            (webview.fidelityMergeAvailable===true&&webview.indexFidelityReadOnly!==true)||webview.renderedLanePaging===true||
            (preview&&(webview.exported||result.approvalTemplate))||
            (isolated&&(webview.exported||result.approvalTemplate)&&result.review.status!=='verified-combined-preview')||
            (isolated&&result.approvalTemplate&&(result.approvalTemplate.format!=='spectral-git-index-merge-export-approval-v1'||
                result.approvalTemplate.indexBindingSha256!==result.indexConflict.bindingSha256||
                result.approvalTemplate.sourceSha256!==result.review.sourceSha256||result.approvalTemplate.companionSha256!==result.review.companionSha256)))
            throw Error('Index review host mode must explicitly constrain preview, navigation, audit and export.');
    }
    if(result.format==='spectral-git-relocated-merge-review-v1'&&webview&&webview.previewOnly!==true&&webview.relocationExportOnly!==true)throw Error('Relocation host mode must explicitly constrain export.');
    const data=JSON.stringify({...reviewData(result,{boundedNative:Boolean(webview)}),...(webview?{webview}:{})}).replace(/[<>&\u2028\u2029]/g,c=>'\\u'+c.charCodeAt(0).toString(16).padStart(4,'0'));
    const css=asset('merge-review.css')+(webview?.renderedLanePaging?'\n'+asset('rendered-source-lane.css'):''),js=(webview?asset('sipStaticSvg.js')+'\n'+asset('review-raster.js')+'\n'+asset('sipInlineWav.js')+'\n'+asset('review-audio.js')+'\n'+asset('review-payload.js')+'\n':'')+asset('note-context-review.js')+'\n'+(webview?.renderedLanePaging?asset('rendered-lane-style.js')+'\n'+asset('rendered-source-lane.js')+'\n':'')+asset('merge-review.js');
    if(/<\/script/i.test(js)||/<\/style/i.test(css))throw Error('unexpected review asset boundary');
    // Strict CSP allows only precisely these authored script/style bytes.
    // Data script is inert application/json; encoded '<' cannot close it.
    const csp="default-src 'none'; script-src 'sha256-"+digest(js)+"'; style-src 'sha256-"+digest(css)+"'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-src 'none'"+(webview?"; img-src data:; media-src data:":"");
    return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">\n'+
        '<meta http-equiv="Content-Security-Policy" content="'+csp+'"><title>Spectral merge review</title><style>'+css+'</style></head>\n'+
        '<body><header><div class="brand">SPECTRAL <span>MERGE REVIEW</span></div><h1>Review code and explanations together</h1>'+
        (result.format==='spectral-git-index-merge-review-v1'?(webview?.indexExportOnly?'<p>Captured Git unmerged index stages 1 (base), 2 (ours), 3 (theirs). Export only to a separately approved new outside-repository folder; nothing is applied to Git.</p></header>':'<p>Captured Git unmerged index stages 1 (base), 2 (ours), 3 (theirs), not working-tree conflict markers. Read-only preview; nothing is applied. Re-run to verify current stages.</p></header>'):result.format==='spectral-git-relocated-merge-review-v1'?(webview?.relocationExportOnly?'<p>Explicit native identity, source and rich choices. A separately approved new outside-repository pair only; no Git or original writes.</p></header>':'<p>Explicit native path identity, source and rich choices for pinned Git revisions. Inert preview only; no output or Git writes.</p></header>'):result.format==='spectral-git-merge-review-v1'?(webview&&!webview.previewOnly?'<p>Historical Git merge review of pinned committed blobs. Choose source conflicts, then rich annotations. Export only after explicit approval to a new outside-repository folder; no checkout is modified.</p></header>':'<p>Historical Git merge review of pinned committed blobs. Choose source conflicts first, then rich annotations. No checkout or source file is written.</p></header>'):webview?'<p>Local VS Code merge review. Choose source conflicts, then rich annotation conflicts. Export only after explicit approval to a new folder; reopen if an original changes.</p></header>':'<p>Choose source conflicts first, then rich annotations. No files are changed by this page.</p></header>')+
        '<main id="review"><noscript>This offline review requires its own local script. It never runs input markup.</noscript></main>'+
        '<script type="application/json" id="review-data">'+data+'</script><script>'+js+'</script></body></html>\n';
}
module.exports={renderReviewHtml,reviewData};
