'use strict';

// This traces mechanical assembly, not authorship. Alternatives are
// exact compatible records at the same normalized anchor; they are
// not alternative claims about who actually wrote an explanation.
const {createHash}=require('node:crypto');
const {buildStableChoiceEvidence}=require('./stableRichChoiceEvidence');
const {buildNoteContextQueue,buildMediaContextQueue,buildRasterAudioContextQueue,captureContextRisk}=require('./noteContextReview');
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const sides=['base','left','right'],MAX_ROWS=180,MAX_EQUIVALENT_ORDINALS=8;
const placement=a=>JSON.stringify([a.anchor.parentId,a.anchor.key,a.anchor.contextKey,
    a.anchor.projectionStart,a.anchor.projectionEnd,a.anchor.sourceStartRange,a.anchor.sourceEndRange]);
const payload=a=>JSON.stringify([a.id,a.kind,a.category,a.rawHashScope,a.rawHash,a.semanticHash,
    a.rawHashScope==='subtree'?a.subtreeHash:null]);
const key=a=>JSON.stringify([payload(a),placement(a)]);
const risky=r=>r.status==='context-changed'||r.flags.mappingUncertain;
function compatibleIndex(inventory,contextByOrdinal){
    const map=new Map();
    for(const a of inventory){
        if(a.category!=='annotation')continue;
        const c=contextByOrdinal.get(a.ordinal);
        if(!c||c.payloadSha256!==a.rawHash||c.kind!==a.kind||c.id!==a.id||c.payloadScope!==a.rawHashScope)
            throw Error('original branch context is not bound to the rebased payload');
        const k=key(a);
        if(!map.has(k))map.set(k,{count:0,ordinals:[],changedContext:0,uncertainContext:0});
        const g=map.get(k);g.count++;
        if(g.ordinals.length<MAX_EQUIVALENT_ORDINALS)g.ordinals.push(a.ordinal);
        if(c.status==='context-changed')g.changedContext++;
        if(c.flags.mappingUncertain)g.uncertainContext++;
    }
    return map;
}
function traceOutputAnnotations({reviewId,choicesSha256,sourceSha256,companionSha256,final,branches,routes,richGroups,richChoices,includeAll=false}){
    if(!final.projectionVerified||!final.sourceBytesVerified||final.sourceHash!==sourceSha256||
        final.inventoryConfidence!=='bounded-balanced')throw Error('unverified output inventory');
    const output=final.inventory.filter(a=>a.category==='annotation');
    if(!Array.isArray(routes)||routes.length!==output.length)throw Error('incomplete output construction trace');
    const contexts={},compatible={},branchEvidence={};
    for(const s of sides){
        const b=branches[s];
        if(!b||b.context.candidateSourceSha256!==sourceSha256||b.context.candidateEditorSha256!==b.rebased.editorHash)
            throw Error('branch context not bound to chosen source/editor');
        if(!Array.isArray(b.context.allRecords)||b.context.allRecords.length!==b.context.summary.annotations)
            throw Error('incomplete branch context evidence');
        contexts[s]=new Map(b.context.allRecords.map(c=>[c.ordinal,c]));
        if(contexts[s].size!==b.context.allRecords.length)throw Error('duplicate branch context ordinal');
        compatible[s]=compatibleIndex(b.rebased.inventory,contexts[s]);
        branchEvidence[s]=b.context.evidenceSha256;
    }
    const records=[],summary={annotations:0,contextReview:0,uncertain:0,shiftOnly:0,localUnchanged:0,sourceUnchanged:0,
        explicitChoices:0,carrierRetained:0,donorReplacement:0,donorInsertion:0,multipleCompatible:0,alternativeContextRisk:0};
    const byKind=Object.create(null),usedOrigins=new Set();
    for(let i=0;i<output.length;i++){
        const a=output[i],r=routes[i];
        if(!r||r.outputOrdinal!==a.ordinal||!Number.isSafeInteger(r.ordinal)||r.ordinal<1||r.payloadSha256!==a.rawHash||!sides.includes(r.side)||
            !['explicit-rich-choice','carrier-retained','donor-replacement','donor-insertion'].includes(r.rule))
            throw Error('output route failed ordinal or payload verification');
        const identity=r.side+':'+r.ordinal;
        if(usedOrigins.has(identity))throw Error('one branch record was assigned to multiple output records');
        usedOrigins.add(identity);
        const x=branches[r.side].rebased.inventory[r.ordinal-1],c=contexts[r.side].get(r.ordinal);
        if(!x||!c||payload(x)!==payload(a)||c.payloadSha256!==a.rawHash)
            throw Error('output payload not proven to originate at traced branch ordinal');
        const moved=placement(x)!==placement(a);
        const alternatives=[];
        for(const s of sides){
            const g=compatible[s].get(key(a));
            if(g)alternatives.push({side:s,...g,omittedOrdinals:g.count-g.ordinals.length});
        }
        const compatibleCount=alternatives.reduce((n,g)=>n+g.count,0);
        // Exact placement match should always include the traced record.
        // A transplanted payload with changed placement gets an explicit
        // review warning, not a fabricated anchor correspondence.
        if(!moved&&!compatible[r.side].has(key(a)))throw Error('traced original missing from compatible records');
        const alternativeRisk=alternatives.some(g=>g.changedContext>0||g.uncertainContext>0);
        let status;
        if(moved||c.status==='context-changed'){status='context-review';summary.contextReview++;}
        else if(c.flags.mappingUncertain){status='uncertain';summary.uncertain++;}
        else if(c.status==='shift-only'){status='shift-only';summary.shiftOnly++;}
        else if(c.status==='source-unchanged'){status='source-unchanged';summary.sourceUnchanged++;}
        else{status='local-unchanged';summary.localUnchanged++;}
        summary.annotations++;byKind[a.kind]=(byKind[a.kind]||0)+1;
        summary[{'explicit-rich-choice':'explicitChoices','carrier-retained':'carrierRetained','donor-replacement':'donorReplacement','donor-insertion':'donorInsertion'}[r.rule]]++;
        if(compatibleCount>1)summary.multipleCompatible++;
        if(alternativeRisk&&!risky(c)&&!moved)summary.alternativeContextRisk++;
        records.push({outputOrdinal:a.ordinal,id:a.id,kind:a.kind,payloadSha256:a.rawHash,payloadScope:a.rawHashScope,
            notePreview:a.notePreview??null,...(a.styledExplanation?{styledExplanation:a.styledExplanation}:{}),...(a.typedLink?{typedLink:a.typedLink}:{}),...(a.noteContext?{noteContext:a.noteContext}:{}),...(a.mediaContext?{mediaContext:a.mediaContext}:{}),origin:{side:r.side,ordinal:r.ordinal,rule:r.rule,contextStatus:c.status,
                contextFlags:c.flags,before:c.before,after:c.after},
            outputAnchor:{line:a.anchor.line,column:a.anchor.column,sourceStartRange:a.anchor.sourceStartRange,sourceEndRange:a.anchor.sourceEndRange},
            placementChanged:moved,status,compatibleCount,compatible:alternatives,alternativeContextRisk:alternativeRisk&&!risky(c)&&!moved});
    }
    const priority={'context-review':0,uncertain:1,'shift-only':3,'local-unchanged':4,'source-unchanged':5};
    const rank=r=>r.alternativeContextRisk||captureContextRisk(r)?Math.min(priority[r.status],2):priority[r.status];
    const evidenceSha256=hash(JSON.stringify({reviewId,choicesSha256,sourceSha256,companionSha256,branchEvidence,records}));
    const ordered=[...records].sort((a,b)=>rank(a)-rank(b)||Number(a.kind==='formatting')-Number(b.kind==='formatting')||a.outputOrdinal-b.outputOrdinal);
    const stableChoiceNavigation=buildStableChoiceEvidence({reviewId,choicesSha256,sourceSha256,companionSha256,evidenceSha256,summary},
        records,branches,final,richGroups,richChoices);
    return {format:'spectral-output-annotation-provenance-v1',reviewId,choicesSha256,sourceSha256,companionSha256,branchEvidence,evidenceSha256,
        ...(stableChoiceNavigation?{stableChoiceNavigation}:{}),
        summary,byKind,noteContextReview:buildNoteContextQueue(final.inventory),mediaContextReview:buildMediaContextQueue(final.inventory),rasterAudioContextReview:buildRasterAudioContextQueue(final.inventory),records:ordered.slice(0,MAX_ROWS),omitted:Math.max(0,records.length-MAX_ROWS),...(includeAll===true?{allRecords:records}:{}),
        notice:'Mechanical construction trace only, not authorship or semantic correctness. Compatible records match exact payload and anchor; repeated anonymous records can have multiple equivalents. Review changed or uncertain context, including other compatible versions.'};
}
module.exports={traceOutputAnnotations};
