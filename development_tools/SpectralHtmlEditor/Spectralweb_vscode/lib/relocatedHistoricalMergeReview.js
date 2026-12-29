'use strict';
// Explicit third (identity) gate for a native relocation. This is an inert
// prototype review only: no writer, CLI, host grant, or generic shell merge.
// All choices retain the ORIGINAL pinned Git history binding, and the inner
// review binds the proven normalized copies. Unknown outer bytes still block.
const {createHash}=require('node:crypto');
const {reviewIdentityShell,normalizeIdentityShell}=require('./semanticIdentityShell');
const {reviewCombined}=require('./semanticCombinedReview');
const {historyBinding}=require('./historicalMergeReview');
const {verifyHistoryCapture}=require('./gitReviewObjects');
const sides=['base','left','right'],hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
function reviewRelocatedHistoricalMerge(capture,manifest){
    if(!verifyHistoryCapture(capture,sides)||capture.evidence.pathMapping!=='explicitly-selected-three-pairs')throw Error('Explicit pinned three-pair history required.');
    const binding=historyBinding(capture.evidence),history={...capture.evidence,bindingSha256:binding,evidenceSha256:hash(JSON.stringify(capture.evidence))};
    const common={format:'spectral-git-relocated-merge-review-v1',history,notice:'Inert relocation preview only. No working file, Git history, index or output write.'};
    const identity=reviewIdentityShell(capture);
    if(identity.status!=='identity-choice-required')return {...common,status:'blocked',reason:identity.reason,identity};
    let choice={...identity.choiceTemplate},inner=null;
    if(manifest!==undefined){
        if(!exact(manifest,['format','historyBindingSha256','identity','combined'])||manifest.format!=='spectral-git-relocated-merge-choices-v1'||manifest.historyBindingSha256!==binding||
           !exact(manifest.identity,['format','identityBindingSha256','choose'])||manifest.identity.format!=='spectral-native-path-identity-choice-v1'||
           manifest.identity.identityBindingSha256!==identity.identityBindingSha256||![null,...sides].includes(manifest.identity.choose)||
           (manifest.combined!==null&&(typeof manifest.combined!=='object'||Array.isArray(manifest.combined))))throw Error('Relocation choice manifest is invalid/stale or belongs to different pinned inputs.');
        choice={...manifest.identity};inner=manifest.combined;
    }
    const template={format:'spectral-git-relocated-merge-choices-v1',historyBindingSha256:binding,identity:choice,combined:null};
    if(choice.choose===null){
        if(inner!==null)throw Error('Identity choice required before source or rich choices.');
        return {...common,status:'needs-identity-choice',identity,choicesTemplate:template};
    }
    const n=normalizeIdentityShell(capture,choice),htmls=sides.map(s=>n.normalized[s].html);
    const opts=Object.fromEntries(sides.flatMap(s=>[[s+'Source',n.normalized[s].source],[s+'SourceHash',n.normalized[s].sourceSha256]]));
    const review=reviewCombined(...htmls,opts,inner??undefined);
    const normalization={identityBindingSha256:n.identityBindingSha256,targetName:n.targetName,targetUriSha256:n.targetUriSha256,normalizedShellSha256:n.normalizedShellSha256,proof:n.proof,
        notice:'Exact inverse proof for each original companion; normalized input hashes bind the inner choices. Raw metadata URI is not used as a filesystem path.'};
    return {...common,status:review.status,identity,normalization,review,choicesTemplate:{...template,combined:review.choicesTemplate??null}};
}
module.exports={reviewRelocatedHistoricalMerge};
