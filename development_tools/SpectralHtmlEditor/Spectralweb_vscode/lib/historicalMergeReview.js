'use strict';
const {createHash}=require('node:crypto');
const {reviewCombined}=require('./semanticCombinedReview');
const {buildAnnotationReviewAudit}=require('./annotationReviewAudit');
const {verifyHistoryCapture}=require('./gitReviewObjects');
const sides=['base','left','right'],hash=x=>createHash('sha256').update(x).digest('hex');
const exact=(x,k)=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(y=>Object.hasOwn(x,y));
function historyBinding(evidence){
    // Requested alias is descriptive: a fully qualified ref and its
    // resolved full ID are interchangeable if the pinned commits match.
    const commits=Object.fromEntries(sides.map(s=>{const e=evidence[s];return [s,{commit:e.commit,source:e.source,companion:e.companion}];}));
    return hash(JSON.stringify({format:'spectral-git-merge-history-binding-v1',objectFormat:evidence.objectFormat,ancestry:evidence.ancestry,commits}));
}
function reviewHistoricalMerge(capture,manifest,{audit=false}={}){
    const {inputs,evidence}=capture;
    if(evidence?.mode!=='immutable-committed-blobs'||evidence.ancestry?.baseAncestorOfLeft!==true||evidence.ancestry?.baseAncestorOfRight!==true)
        throw Error('Verified explicit common ancestor evidence required.');
    if(!verifyHistoryCapture(capture,sides))throw Error('Historical merge byte evidence does not match captured inputs.');
    const opts={},htmls=[];
    for(const side of sides){
        const i=inputs[side];opts[side+'Source']=i.source;opts[side+'SourceHash']=i.sourceSha256;htmls.push(i.html);
    }
    const bindingSha256=historyBinding(evidence),history={...evidence,bindingSha256,evidenceSha256:hash(JSON.stringify(evidence))};
    let inner;
    if(manifest!==undefined){
        if(!exact(manifest,['format','historyBindingSha256','choices'])||manifest.format!=='spectral-git-merge-choices-v1'||
            manifest.historyBindingSha256!==bindingSha256||!manifest.choices||typeof manifest.choices!=='object')
            throw Error('Historical choice manifest is invalid or belongs to different pinned commit/blob evidence.');
        inner=manifest.choices;
    }
    const review=reviewCombined(...htmls,opts,inner,{includeAllOutputAnnotations:audit});
    const choicesTemplate=review.choicesTemplate?{format:'spectral-git-merge-choices-v1',historyBindingSha256:bindingSha256,choices:review.choicesTemplate}:null;
    const annotationAudit=audit&&review.status==='verified-combined-preview'?{...buildAnnotationReviewAudit(review),gitHistory:history,
        historicalChoices:choicesTemplate,historyNotice:'Historical choices additionally bind pinned commit/blob identity; annotation checklist still binds exact original and output bytes.'}:null;
    return {format:'spectral-git-merge-review-v1',history,status:review.status,choicesTemplate,review,...(annotationAudit?{annotationAudit}:{}),
        notice:'Explicit pinned common ancestor and two branches; '+(evidence.pathMapping?'all three pairs selected explicitly, no automatic rename inference; ':'')+'verified preview only. No checkout, source/companion write, index change, commit or export approval.'};
}
module.exports={reviewHistoricalMerge,historyBinding};
