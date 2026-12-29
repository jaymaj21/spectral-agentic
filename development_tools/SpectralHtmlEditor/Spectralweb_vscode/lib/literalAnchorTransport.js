'use strict';
// Read-only anchor transport proof for an explicitly reviewed LOCAL literal source
// insertion batch. No SIP grant, editor mutation, publish or Save. The
// existing bounded source planner determines actual old source and raw HTML
// cuts including explicit before/after-rich affinity. Verify actual
// transported atom identity rather than an inventory-only multiset.
const {previewLiteralSourceBatch,previewLegacyLiteralSourceBatch,undoLiteralSourcePreview}=require('./sipLiteralSourcePreview');
const {inspectFragment}=require('./literalSourceRebase');
const {projectionOrigins}=require('./sourceProjection');
const {createEditorBoundaryIndex}=require('./semanticRichDiff');
const relevant=a=>a.category==='annotation'||a.category==='opaque'||['source-line','source-container'].includes(a.kind)||a.id!==null&&a.id!==undefined;
const contextual=a=>[a.noteContext?.localAnchor?.sourceNeighborhood??null,a.mediaContext?.localAnchor?.sourceNeighborhood??null];
const bounds=(source)=>{const o=projectionOrigins(source),m=new Map();for(let i=0;i<=o.length;i++)m.set(JSON.stringify([i?o[i-1].end:0,i<o.length?o[i].start:source.length]),i);return m;};
function scan(fragment,source){
    const r=inspectFragment(fragment,source);
    if(!r.projectionVerified||r.inventoryConfidence!=='bounded-balanced'||r.warnings.some(w=>w.startsWith('duplicate editor ID')))throw Error('Unverified literal source inventory.');
    return r.inventory.filter(relevant);
}
function makeProof(source,fragment,items,opts={}){
    if(opts.allowLegacy!==undefined&&typeof opts.allowLegacy!=='boolean')throw Error('Explicit legacy choice must be boolean.');
    if(opts.allowScopeExpansion!==undefined&&typeof opts.allowScopeExpansion!=='boolean')throw Error('Explicit source scope choice must be boolean.');
    const strictLayout=opts.allowLegacy===true||opts.allowScopeExpansion===true;
    const proposal=(opts.allowLegacy?previewLegacyLiteralSourceBatch:previewLiteralSourceBatch)(source,fragment,items,opts);
    const undo=undoLiteralSourcePreview(proposal.sourceText,proposal.editorHtml,proposal);
    if(undo.sourceText!==source||undo.editorHtml!==fragment)throw Error('Literal proposal inverse failed.');
    const before=scan(fragment,source),plans=proposal.plans;
    if(before.length*plans.length>1000000)throw Error('Literal anchor transport exceeds analysis budget.');
    const dest=bounds(proposal.sourceText);
    const expected=[],scopes=[];
    for(const atom of before){
        const start=atom.anchor.sourceStartRange,end=atom.anchor.sourceEndRange,range=atom.editorRange;
        if(!Array.isArray(start)||!Array.isArray(end)||start.length!==2||end.length!==2||
            [...start,...end].some(x=>!Number.isSafeInteger(x)||x<0||x>source.length)||start[0]>start[1]||end[0]>end[1]||start[0]>end[1]||
            !Number.isSafeInteger(range?.start)||!Number.isSafeInteger(range?.end))throw Error('Unverified original atom boundary.');
        const container=atom.kind==='source-container';
        const expanded=opts.allowScopeExpansion===true&&!atom.atomic&&atom.rawHashScope==='own-tags'&&
            ((atom.kind==='source-line'&&atom.category==='structure')||(atom.kind==='formatting'&&atom.category==='annotation'))&&
            atom.anchor.projectionEnd>atom.anchor.projectionStart&&atom.anchor.line===atom.anchor.endLine&&
            !/[\r\n]/.test(source.slice(start[0],end[1]));
        const extend=container||expanded;
        const inside=plans.filter(p=>p.htmlOffset>range.start&&p.htmlOffset<range.end);
        if(inside.length&&!extend)throw Error('Literal insertion touches an existing rich or named line scope.');
        if(expanded&&inside.length){
            // The source-line identity must remain exactly one logical line;
            // initially do not extend even a formatting span across new lines.
            if(inside.some(p=>/[\r\n]/.test(p.text)))throw Error('A retained source-line/formatting scope cannot gain a new line.');
            if(inside.some(p=>p.sourceOffset<start[0]||p.sourceOffset>end[1]))throw Error('Scope contains a cut outside its source envelope.');
            scopes.push({kind:atom.kind,id:atom.id??null,originalOrdinal:atom.ordinal,items:inside.map(p=>p.ordinal)});
        }
        if(strictLayout&&extend&&plans.some(p=>p.sourceOffset>start[1]&&p.sourceOffset<end[0]&&(p.htmlOffset<=range.start||p.htmlOffset>=range.end)))
            throw Error('Source cut and raw scope disagree.');
        const map=(raw,edge)=>{
            let shift=0;
            for(const p of plans){
                if(p.sourceOffset<raw)shift+=p.text.length;
                else if(p.sourceOffset===raw){
                    if(p.htmlOffset<=range.start)shift+=p.text.length;
                    else if(p.htmlOffset>=range.end){}
                    else if(extend&&edge==='end')shift+=p.text.length;
                    else if(!extend)throw Error('Ambiguous literal atom boundary affinity.');
                }
            }
            return raw+shift;
        };
        // Do not silently bridge an inserted segment through hidden raw
        // anchor intervals or any non-container annotation envelope.
        for(const [lo,hi] of [start,end]){
            if(plans.some(p=>p.sourceOffset>lo&&p.sourceOffset<hi))throw Error('Literal insertion touches an ambiguous hidden source interval.');
        }
        if(!extend&&plans.some(p=>p.sourceOffset>start[0]&&p.sourceOffset<end[1]))throw Error('Literal insertion crosses an existing source anchor.');
        const ns=start.map(v=>map(v,'start')),ne=end.map(v=>map(v,'end'));
        const ps=dest.get(JSON.stringify(ns)),pe=dest.get(JSON.stringify(ne));
        if(ps===undefined||pe===undefined)throw Error('Literal insertion makes an original boundary ambiguous.');
        const htmlStart=range.start+plans.filter(p=>p.htmlOffset<=range.start).reduce((n,p)=>n+p.markup.length,0);
        const htmlEnd=range.end+plans.filter(p=>p.htmlOffset<range.end).reduce((n,p)=>n+p.markup.length,0);
        expected.push({key:JSON.stringify([atom.category,atom.kind,atom.id??null,atom.rawHash,atom.anchor.parentId??null,ns,ne,ps,pe,...(strictLayout?[htmlStart,htmlEnd]:[])]),local:contextual(atom)});
    }
    function verifyPrepared(currentFragment){
        // The extended/legacy proof initially admits only the exact candidate
        // serialization. The original is already the live serialized DOM, so
        // any renderer repair or normalization is an explicit refusal.
        if(strictLayout&&currentFragment!==proposal.editorHtml)throw Error('Prepared exact layout differs; rich byte/anchor proof refused.');
        // The exact raw editor stream is authority in this narrow subset.
        // A normalized-equivalent browser payload must not introduce hidden
        // whitespace or extra compiler-visible raw characters.
        if(createEditorBoundaryIndex(currentFragment).raw!==proposal.editorRawAfter)
            throw Error('Prepared raw editor projection changed.');
        const actual=scan(currentFragment,proposal.sourceText);
        if(actual.length!==expected.length)throw Error('Prepared rich inventory changed.');
        // Inventory order is part of rich identity: adjacent different notes
        // at one source boundary must not be allowed to exchange places.
        for(let i=0;i<actual.length;i++){
            const a=actual[i],old=expected[i];
            const key=JSON.stringify([a.category,a.kind,a.id??null,a.rawHash,a.anchor.parentId??null,a.anchor.sourceStartRange,a.anchor.sourceEndRange,a.anchor.projectionStart,a.anchor.projectionEnd,...(strictLayout?[a.editorRange.start,a.editorRange.end]:[])]);
            const local=contextual(a);
            if(key!==old.key||!old.local.every((v,j)=>v!=='matches-declaration'||local[j]===v))
                throw Error('Literal insertion moved or reordered an original atom or invalidated its local context; review required.');
        }
        return expected.length;
    }
    verifyPrepared(proposal.editorHtml);
    return {proposal,verifyPrepared,identityCount:expected.length,scopeExpansions:Object.freeze(scopes.map(x=>Object.freeze({...x,items:Object.freeze(x.items)})))};
}
module.exports={makeProof};
