'use strict';
const {itemView}=require('./semanticRichDiff');
const {analyze,normalizeOrderGroups,verifyOrderOutput,hash,sides,optionsOrder,exact}=require('./semanticOrderGroupProof');
const {previewCompanion}=require('./semanticCompanionEnvelope');
function reviewMultiOrderedAdditions(base,left,right,options,manifest){
    let a;try{a=analyze(base,left,right,options,'strict');}catch(e){return {format:'spectral-multi-ordered-addition-review-v1',status:'blocked',reason:e.message};}
    const template={format:'spectral-multi-ordered-addition-choice-v1',bindingSha256:a.binding,choices:a.groups.map(g=>({id:g.id,choose:null}))};
    const common={format:'spectral-multi-ordered-addition-review-v1',bindingSha256:a.binding,inputFingerprints:a.inputs,groups:a.groups.map(g=>({id:g.id,...g.evidence,
        alternatives:Object.fromEntries(['left','right'].map(s=>[s,g.items[s].map(itemView)]))})),requiresReview:true,mergeReady:false};
    const selectedChoices=new Map();
    if(manifest!==undefined){
        if(!exact(manifest,['format','bindingSha256','choices'])||manifest.format!==template.format||manifest.bindingSha256!==a.binding||!Array.isArray(manifest.choices)||manifest.choices.length!==a.groups.length)throw Error('Invalid or stale ordered group choices.');
        for(const [i,c] of manifest.choices.entries()){if(!exact(c,['id','choose'])||c.id!==a.groups[i].id||![null,...optionsOrder].includes(c.choose))throw Error('Unknown, duplicate or reordered group choice.');selectedChoices.set(c.id,c.choose);}
    }
    const choiceTemplate={...template,choices:template.choices.map(c=>({...c,choose:selectedChoices.get(c.id)??null}))};
    if(choiceTemplate.choices.some(c=>c.choose===null))return {...common,status:'needs-order-choices',choiceTemplate};
    try{
        const {normalized,orig,selectedById,decisions}=normalizeOrderGroups(a,selectedChoices);
        const r=previewCompanion(normalized.base,normalized.left,normalized.right,{...options,traceAnnotationOrigins:true});
        if(r.status!=='verified-companion-preview')throw Error('Bounded merge assembly refused: '+r.reason);
        const origins=verifyOrderOutput(a,r,orig,selectedById,r.assemblyOrigins);
        return {...common,status:'verified-multi-ordered-addition-preview',choiceTemplate,decisions,sourceCandidate:a.source,companionHtml:r.companionHtml,sourceSha256:r.sourceSha256,sourceBytes:r.sourceBytes,companionSha256:r.companionSha256,companionBytes:r.companionBytes,selections:r.selections,originalAnnotationOrigins:origins,
            proof:{...r.proof,exactProjection:true,explicitGroupOrderVerified:true,groupCount:a.groups.length,normalizedHtmlHashes:Object.fromEntries(sides.map(s=>[s,hash(normalized[s])]))},
            notice:'Inert preview; no original writes, publication or live authority.'};
    }catch(e){return {...common,status:'blocked',reason:e.message};}
}
module.exports={reviewMultiOrderedAdditions};
