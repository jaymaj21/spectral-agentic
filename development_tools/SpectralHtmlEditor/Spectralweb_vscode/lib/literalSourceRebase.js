'use strict';

// Bounded, reversible text-node edit. No normalization of unrelated HTML
// and no replacement of markup, entities, synthetic line-break tokens or attachments.
// Direct LF inside one proven literal text node is allowed only when the
// exact inverse can reconstruct the original HTML bytes.
const {createHash}=require('node:crypto');
const {inspectEditorHtml,literalSourceNodes,createEditorBoundaryIndex}=require('./semanticRichDiff');
const {projectSource,projectionOrigins,compactProjectionOrigins,editHunks}=require('./sourceProjection');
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
        const a=i?origins.ends[i-1]:0,b=i<origins.length?origins.starts[i]:source.length;
        if(a!==b)throw Error('literal source boundary hides ambiguous characters');
        return a;
    }
    const from=boundary(start),to=boundary(end);
    for(let i=start+1;i<end;i++)if(origins.ends[i-1]!==origins.starts[i])
        throw Error('literal source edit contains discontinuous characters');
    if(source.slice(from,to).replace(/\r\n?/g,'\n')!==expected)
        throw Error('literal source edit contains normalized or hidden characters');
}
function transform(input,target){
    const old=projectSource(input.authority),next=projectSource(target);
    if(input.projection!==old)throw Error('input projection mismatch');
    const hunks=wholeLineAffixes(old,next)??editHunks(old,next);
    if(hunks===null||hunks.length>64)throw Error('literal rebase diff budget exceeded');
    if(!hunks.length)return {value:inspectFragment(input.fragment,target),edits:[]};
    const {raw,nodes}=literalSourceNodes(input.fragment),origins=projectionOrigins(raw);
    let multilineNodes,separatedNodes,oldAuthorityOrigins,newAuthorityOrigins,delta=0;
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
                oldAuthorityOrigins=compactProjectionOrigins(input.authority,old);newAuthorityOrigins=compactProjectionOrigins(target,next);
            }
            exactAuthorityRange(input.authority,oldAuthorityOrigins,h.start,h.end,removed);
            exactAuthorityRange(target,newAuthorityOrigins,h.start+delta,h.start+delta+h.text.length,h.text);
        }
        const targetStart=h.start+delta;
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
        const contains=n=>literalLF?
            a>n.pStart&&b<n.pEnd:a>=n.pStart&&b<=n.pEnd&&(a!==b||a>n.pStart&&a<n.pEnd);
        let node=(literalLF?multilineNodes:nodes).find(contains);
        if(!node&&!literalLF){
            // A certified unchanged entity elsewhere in the same text
            // node need not forbid editing an ordinary literal run.
            // Never widen LF splicing or resolve insertion on a barrier.
            if(!separatedNodes){
                const proof=literalSourceNodes(input.fragment,{allowEntitySeparatedLiteralRuns:true});
                if(proof.raw!==raw)throw Error('entity-separated literal origin mismatch');
                separatedNodes=proof.nodes;
            }
            node=separatedNodes.find(contains);
            if(node){
                oldAuthorityOrigins??=compactProjectionOrigins(input.authority,old);
                newAuthorityOrigins??=compactProjectionOrigins(target,next);
                exactAuthorityRange(input.authority,oldAuthorityOrigins,h.start,h.end,removed);
                exactAuthorityRange(target,newAuthorityOrigins,targetStart,targetStart+h.text.length,h.text);
                if(/[\x00-\x08\x0b-\x1f\x7f-\x9f\uD800-\uDFFF]/.test(h.text))
                    throw Error('entity-separated source edit includes nonliteral characters');
            }
        }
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
// Narrow exact-source fallback: inserting/deleting one uniquely
// identifiable whole literal line block at an INTERIOR source row start
// following a plain root <br>. The literal text is spliced as LF, not a
// new rich tag. Never choose between existing rich atoms, enter a wrapper,
// absorb a BR/entity, or infer hidden source characters. The exact
// independent inverse must restore the original fragment.
function uniqueInteriorWholeLines(old,next){
    if(old.length===next.length||Math.abs(old.length-next.length)>512||
        old.startsWith('\uFEFF')||next.startsWith('\uFEFF'))return null;
    const inserting=next.length>old.length,smaller=inserting?old:next,larger=inserting?next:old,difference=larger.length-smaller.length;
    let prefix=0,suffix=0;
    while(prefix<smaller.length&&smaller[prefix]===larger[prefix])prefix++;
    while(suffix<smaller.length&&smaller[smaller.length-1-suffix]===larger[larger.length-1-suffix])suffix++;
    let choice=null;
    for(let k=Math.max(1,smaller.length-suffix);k<=Math.min(prefix,smaller.length-1);k++){
        if(smaller[k-1]!=='\n'&&(smaller[k-1]!=='\r'||smaller[k]==='\n'))continue;
        const physical=larger.slice(k,k+difference);
        // Determine uniqueness BEFORE filtering allowed inserted material.
        // Another raw row cut that explains the bytes remains an
        // ambiguity, including an alternate split/coalescence of CR/LF.
        // Never resolve that ambiguity by discarding the ineligible cut.
        if(larger!==smaller.slice(0,k)+physical+smaller.slice(k))continue;
        if(choice)return null;
        choice={k,physical};
    }
    if(!choice)return null;
    const {k,physical}=choice;
    if(larger[k-1]==='\r'&&larger[k]==='\n'||!/[\r\n]$/.test(physical)||
        physical.endsWith('\r')&&larger[k+difference]==='\n')return null;
    const literal=physical.replace(/\r\n?/g,'\n');
    if(!literal.endsWith('\n'))return null;
    const rows=literal.slice(0,-1).split('\n');
    if(rows.some(x=>!x||x!==x.trim()||/[<>&\x00-\x1f\x7f-\x9f\u00A0\u200B-\u200D\uFEFF]/.test(x))||
        projectSource(literal)!==literal.slice(0,-1))return null;
    return {inserting,logicalStart:smaller.slice(0,k).replace(/\r\n?/g,'\n').length,literal};
}
function exactRootLineTransform(input,target){
    const edit=uniqueInteriorWholeLines(input.authority,target);
    if(!edit)throw Error('No unique complete interior literal line edit.');
    const normalize=s=>s.replace(/\r\n?/g,'\n');
    const before=createEditorBoundaryIndex(input.fragment,{compactExactBatch:true});
    if(before.raw!==normalize(input.authority)||before.duplicateIds.size)throw Error('Exact raw source projection required for root line splice.');
    function uniqueCut(q){
        const a=before.resolve(q,'before-rich'),b=before.resolve(q,'after-rich');
        if(a.rawHtmlOffset!==b.rawHtmlOffset)throw Error('Rich material at root line cut makes affinity ambiguous.');
        return a;
    }
    const cut=uniqueCut(edit.logicalStart),start=cut.rawHtmlOffset,end=edit.inserting?start:uniqueCut(edit.logicalStart+edit.literal.length).rawHtmlOffset;
    if(cut.kind!=='child-boundary'||cut.parentPath.length!==0||
        !/<br\s*\/?\s*>$/i.test(input.fragment.slice(Math.max(0,start-32),start))||
        !input.fragment[end]||input.fragment[end]==='<')
        throw Error('Root line cut is not immediately after a plain BR and before literal text.');
    const removed=input.fragment.slice(start,end),inserted=edit.inserting?edit.literal:'';
    if(removed!==(edit.inserting?'':edit.literal))throw Error('Root line deletion crosses markup or nonliteral text.');
    const out=input.fragment.slice(0,start)+inserted+input.fragment.slice(end);
    if(Buffer.from(out,'utf8').toString('utf8')!==out)throw Error('Invalid Unicode in root line splice.');
    const verified=createEditorBoundaryIndex(out);
    if(verified.raw!==normalize(target)||verified.duplicateIds.size)throw Error('Exact root line output source projection failed.');
    const value=inspectFragment(out,target);
    if(!sameInventory(input,value))throw Error('Root line splice changed original rich inventory.');
    return {value,edits:[{start,end,beforeHash:hash(removed),afterHash:hash(inserted)}]};
}
function reversibleLiteralRebase(input,target){
    try{
        const forward=transform(input,target);
        const reverse=transform(forward.value,input.authority);
        if(reverse.value.fragment!==input.fragment)throw Error('literal source edit did not reverse to exact original editor bytes');
        return forward;
    }catch(original){
        try{
            const forward=exactRootLineTransform(input,target),reverse=exactRootLineTransform(forward.value,input.authority);
            if(reverse.value.fragment!==input.fragment)throw Error('Root line splice did not reverse to exact original editor bytes.');
            return forward;
        }catch(_){throw original;}
    }
}
module.exports={reversibleLiteralRebase,inspectFragment};
