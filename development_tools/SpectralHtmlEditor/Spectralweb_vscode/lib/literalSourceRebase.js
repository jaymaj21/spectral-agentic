'use strict';

// Bounded, reversible text-node edit. No normalization of unrelated HTML
// and no replacement of markup, entities, synthetic line-break tokens or attachments.
// Direct LF inside one proven literal text node is allowed only when the
// exact inverse can reconstruct the original HTML bytes.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,literalSourceNodes}=require('./semanticRichDiff');
const {projectSource,projectionOrigins,editHunks}=require('./sourceProjection');
const {extractEditorInnerHtml}=require('./spectralwebCore');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
function inspectFragment(fragment,source){
    const html='<html><body><div id="editor" data-source-file="preview">\n'+fragment+'\n</div></body></html>';
    if(extractEditorInnerHtml(html)!==fragment)throw Error('editor framing mismatch');
    const out=inspectEditorHtml(html,{sourceText:source,sourceByteHash:hash(source)});
    if(!out.projectionVerified||out.inventoryConfidence!=='bounded-balanced'||out.warnings.some(x=>x.startsWith('duplicate editor ID')))
        throw Error('unverified literal rebase projection');
    return {...out,fragment};
}
function sameInventory(old,next){
    if(old.inventory.length!==next.inventory.length)return false;
    return old.inventory.every((a,i)=>{
        const b=next.inventory[i];
        return a.kind===b.kind&&a.id===b.id&&a.category===b.category&&
            a.rawHash===b.rawHash&&a.semanticHash===b.semanticHash&&
            (a.rawHashScope!=='subtree'||a.subtreeHash===b.subtreeHash);
    });
}
// A pure whole-line prepend/append is structurally clearer than an
// arbitrary minimal character alignment (which can match letters from
// a new comment to the old first line). Require a single exact occurrence
// of the retained projection, whole-line affixes, and a bounded edit.
// Its reverse sees exactly the same unique retained text.
function wholeLineAffixes(old,next){
    function split(smaller,larger){
        if(!smaller||larger.length<=smaller.length||larger.length-smaller.length>512)return null;
        const at=larger.indexOf(smaller);
        if(at<0||at!==larger.lastIndexOf(smaller))return null;
        const prefix=larger.slice(0,at),suffix=larger.slice(at+smaller.length);
        if(prefix&&!prefix.endsWith('\n')||suffix&&!suffix.startsWith('\n'))return null;
        return {prefix,suffix,at};
    }
    const inserted=split(old,next);
    if(inserted)return [inserted.prefix&&{start:0,end:0,text:inserted.prefix},
        inserted.suffix&&{start:old.length,end:old.length,text:inserted.suffix}].filter(Boolean);
    const deleted=split(next,old);
    if(deleted)return [deleted.prefix&&{start:0,end:deleted.at,text:''},
        deleted.suffix&&{start:deleted.at+next.length,end:old.length,text:''}].filter(Boolean);
    return null;
}
// A new LF edit must be literal in both authoritative source versions,
// not just in their normalization. A hidden delimiter/whitespace gap,
// collapsed lines or transformed invisibles cannot authorize this path.
// CRLF/CR alone may normalize to one editor LF; source bytes stay exact.
function exactAuthorityRange(source,origins,start,end,expected){
    function boundary(i){
        const a=i?origins[i-1].end:0,b=i<origins.length?origins[i].start:source.length;
        if(a!==b)throw Error('literal LF source boundary hides ambiguous characters');
        return a;
    }
    const from=boundary(start),to=boundary(end),part=origins.slice(start,end);
    if(part.some((x,i)=>i&&part[i-1].end!==x.start)||source.slice(from,to).replace(/\r\n?/g,'\n')!==expected)
        throw Error('literal LF source edit contains normalized or hidden characters');
}
function transform(input,target){
    const old=projectSource(input.authority),next=projectSource(target);
    if(input.projection!==old)throw Error('input projection mismatch');
    const hunks=wholeLineAffixes(old,next)??editHunks(old,next);
    if(hunks===null||hunks.length>64)throw Error('literal rebase diff budget exceeded');
    if(!hunks.length)return {value:inspectFragment(input.fragment,target),edits:[]};
    const {raw,nodes}=literalSourceNodes(input.fragment),origins=projectionOrigins(raw);
    let multilineNodes,oldAuthorityOrigins,newAuthorityOrigins,delta=0;
    const ops=[];
    for(const h of hunks){
        const removed=old.slice(h.start,h.end),literalLF=h.text.includes('\n')||removed.includes('\n');
        if(/[<>&\r\u200B-\u200D\uFEFF\u00A0]/.test(h.text)||removed.includes('\r'))
            throw Error('source edit touches an entity or nonliteral text');
        if(literalLF){
            if(!multilineNodes){
                const proof=literalSourceNodes(input.fragment,{allowLiteralLF:true});
                if(proof.raw!==raw)throw Error('literal LF origin mismatch');
                multilineNodes=proof.nodes;
                oldAuthorityOrigins=projectionOrigins(input.authority);newAuthorityOrigins=projectionOrigins(target);
            }
            exactAuthorityRange(input.authority,oldAuthorityOrigins,h.start,h.end,removed);
            exactAuthorityRange(target,newAuthorityOrigins,h.start+delta,h.start+delta+h.text.length,h.text);
        }
        delta+=h.text.length-(h.end-h.start);
        let a,b;
        if(h.start===h.end){
            // A gap strictly inside one visible text node: both neighboring
            // code units must be contiguous, no invisible whitespace/markup.
            const left=origins[h.start-1],right=origins[h.start];
            if(left&&right&&left.end===right.start)a=b=right.start;
            else if(literalLF&&!left&&right&&h.start===0)a=b=right.start;
            else if(literalLF&&left&&!right&&h.start===old.length)a=b=left.end;
            else throw Error('ambiguous source insertion boundary');
            // At a projected document edge the raw text node must still
            // have literal material on BOTH sides of the cut. Never pick
            // one of several adjacent rich anchors, or add/remove tags.
        }else{
            const part=origins.slice(h.start,h.end);
            if(part.length!==h.end-h.start||part.some((x,i)=>x.end!==x.start+1||(i&&part[i-1].end!==x.start)))
                throw Error('source selection has discontinuous literal origins');
            a=part[0].start;b=part.at(-1).end;
            if(raw.slice(a,b)!==old.slice(h.start,h.end))throw Error('source selection has normalized hidden characters');
        }
        const node=(literalLF?multilineNodes:nodes).find(n=>literalLF?
            a>n.pStart&&b<n.pEnd:a>=n.pStart&&b<=n.pEnd&&(a!==b||a>n.pStart&&a<n.pEnd));
        if(!node)throw Error('source edit crosses a markup or nonliteral node boundary');
        const start=node.start+a-node.pStart,end=node.start+b-node.pStart;
        if(input.fragment.slice(start,end)!==raw.slice(a,b))throw Error('literal raw offset mismatch');
        ops.push({start,end,text:h.text,beforeHash:hash(input.fragment.slice(start,end))});
    }
    let cursor=0,out='';
    for(const op of ops){
        if(op.start<cursor)throw Error('overlapping literal text replacements');
        out+=input.fragment.slice(cursor,op.start)+op.text;cursor=op.end;
    }
    out+=input.fragment.slice(cursor);
    if(Buffer.from(out,'utf8').toString('utf8')!==out)throw Error('invalid Unicode in rebased editor');
    const value=inspectFragment(out,target);
    if(!sameInventory(input,value))throw Error('literal rebase changed a rich payload or inventory order');
    return {value,edits:ops.map(({start,end,text,beforeHash})=>({start,end,beforeHash,afterHash:hash(text)}))};
}
function reversibleLiteralRebase(input,target){
    const forward=transform(input,target);
    const reverse=transform(forward.value,input.authority);
    if(reverse.value.fragment!==input.fragment)throw Error('literal source edit did not reverse to exact original editor bytes');
    return forward;
}
module.exports={reversibleLiteralRebase,inspectFragment};
