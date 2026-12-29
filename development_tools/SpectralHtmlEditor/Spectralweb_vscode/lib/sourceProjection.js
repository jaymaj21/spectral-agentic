'use strict';

// The rich renderer has a legacy lossy projection (invisible characters,
// CRLF, trailing whitespace, blank runs, trim). Attach origins to every
// projected UTF-16 code unit so an edit cannot silently normalize unrelated
// source. Preserve existing disk/document text unless a verified edit changes
// that projection. No compiler-visible text comes from arbitrary HTML here.
function projectSource(text) {
    return text.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
        .replace(/\r\n|\r/g, '\n')
        .replace(/[ \t]+\n/g, '\n')
        .replace(/\n{3,}/g, '\n\n').trim();
}
function projectionOrigins(raw) {
    const tokens=[];
    for(let i=0;i<raw.length;){
        const start=i,c=raw[i++];
        if(c==='\r'){
            if(raw[i]==='\n')i++;
            tokens.push({ch:'\n',start,end:i});
        } else {
            tokens.push({ch:/[\u200B-\u200D\uFEFF\u00A0]/.test(c)?' ':c,start,end:i});
        }
    }
    const noTrail=[];
    for(const t of tokens){
        if(t.ch==='\n'){
            while(noTrail.length&&/[ \t]/.test(noTrail.at(-1).ch))noTrail.pop();
        }
        noTrail.push(t);
    }
    const collapsed=[];
    for(let i=0;i<noTrail.length;){
        if(noTrail[i].ch!=='\n'){collapsed.push(noTrail[i++]);continue;}
        let j=i+1;
        while(j<noTrail.length&&noTrail[j].ch==='\n')j++;
        collapsed.push(noTrail[i]);
        if(j-i>1)collapsed.push(noTrail[j-1]);
        i=j;
    }
    let a=0,b=collapsed.length;
    while(a<b&&/\s/.test(collapsed[a].ch))a++;
    while(b>a&&/\s/.test(collapsed[b-1].ch))b--;
    const result=collapsed.slice(a,b);
    if(result.map(t=>t.ch).join('')!==projectSource(raw))throw Error('Source projection origin mismatch');
    return result;
}

// Myers edit script, limited by edit distance and total trace work; match
// unchanged characters rather than replacing the middle of the entire file.
// Trim common ends first, which is important for very large documents.
function editHunks(oldText,newText,maxDistance=512,maxWork=4000000) {
    // Treat supplementary Unicode scalars as indivisible diff units.
    // Otherwise independently edited high and low surrogates can
    // appear disjoint and silently synthesize a third valid codepoint.
    // Keep the external coordinate contract in UTF-16 units.
    const scalar=/[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(oldText)||/[\uD800-\uDBFF][\uDC00-\uDFFF]/.test(newText);
    const A=scalar?Array.from(oldText):oldText,B=scalar?Array.from(newText):newText;
    let offsets=null;
    if(scalar){offsets=new Uint32Array(A.length+1);for(let i=0;i<A.length;i++)offsets[i+1]=offsets[i]+A[i].length;}
    const finish=hunks=>{
        if(scalar)hunks=hunks.map(h=>({start:offsets[h.start],end:offsets[h.end],text:h.text}));
        let replay='',cursor=0;
        for(const h of hunks){replay+=oldText.slice(cursor,h.start)+h.text;cursor=h.end;}
        if(replay+oldText.slice(cursor)!==newText)throw Error('Source projection diff replay mismatch');
        return hunks;
    };
    let first=0,tail=0;
    while(first<A.length&&first<B.length&&A[first]===B[first])first++;
    while(tail<A.length-first&&tail<B.length-first&&A[A.length-1-tail]===B[B.length-1-tail])tail++;
    const a=A.slice(first,A.length-tail),b=B.slice(first,B.length-tail);
    if(!a.length||!b.length)return finish(a.length||b.length?[{start:first,end:first+a.length,text:scalar?b.join(''):b}]:[]);
    let v=new Map([[1,0]]),trace=[],work=0,found=false;
    for(let d=0;d<=Math.min(a.length+b.length,maxDistance);d++){
        trace.push(new Map(v));
        for(let k=-d;k<=d;k+=2){
            if(++work>maxWork)return null;
            let x=k===-d||(k!==d&&(v.get(k-1)??-Infinity)<(v.get(k+1)??-Infinity))
                ? v.get(k+1) : v.get(k-1)+1;
            let y=x-k;
            while(x<a.length&&y<b.length&&a[x]===b[y]){x++;y++;if(++work>maxWork)return null;}
            v.set(k,x);
            if(x>=a.length&&y>=b.length){found=true;break;}
        }
        if(found)break;
    }
    if(!found)return null;
    let x=a.length,y=b.length;
    const operations=[];
    for(let d=trace.length-1;d>=0;d--){
        const prev=trace[d],k=x-y;
        const pk=k===-d||(k!==d&&(prev.get(k-1)??-Infinity)<(prev.get(k+1)??-Infinity))?k+1:k-1;
        const px=prev.get(pk)??0,py=px-pk;
        while(x>px&&y>py){operations.push(['=',a[--x]]);y--;}
        if(d){
            if(x===px)operations.push(['+',b[--y]]);
            else operations.push(['-',a[--x]]);
        }
    }
    operations.reverse();
    const hunks=[];let pos=first,h=null;
    for(const [op,ch] of operations){
        if(op==='='){if(h){hunks.push(h);h=null;}pos++;}
        else {
            if(!h)h={start:pos,end:pos,text:''};
            if(op==='-'){pos++;h.end++;}
            else h.text+=ch;
        }
    }
    if(h)hunks.push(h);
    // Convert scalar ranges, then independently replay exact UTF-16.
    return finish(hunks);
}

function reconcileSourceEdit(raw,edited,preferredEol) {
    const old=projectSource(raw);
    if(edited===raw||edited===old)return {text:raw,hunks:[]};
    if(projectSource(edited)!==edited)throw Error('Rich edit is not a valid renderer source projection');
    const eol=preferredEol || (raw.includes('\r\n')?'\r\n':raw.includes('\r')&&!raw.includes('\n')?'\r':'\n');
    // Uniform ordinary LF/CRLF source is injective under this projection.
    // Large replacements are safe here without allocating a diff trace.
    if(raw===old.replace(/\n/g,eol))return {text:edited.replace(/\n/g,eol),hunks:null};
    if(raw.length>2000000)throw Error('Source projection with hidden formatting is too large for safe rich editing; use the plain-text view');
    const tokens=projectionOrigins(raw);
    if(!tokens.length)throw Error('Source consists of hidden whitespace; edit it in the plain-text view');
    const hunks=editHunks(old,edited);
    if(hunks===null)throw Error('Rich edit too large to preserve hidden source formatting safely; use the plain-text view');
    const patches=[];
    for(const h of hunks){
        const inserted=h.text.replace(/\n/g,eol);
        if(h.start===h.end){
            const left=h.start?tokens[h.start-1].end:0;
            const right=h.start<tokens.length?tokens[h.start].start:raw.length;
            // Keep outer hidden whitespace attached to its original line.
            // When prepending/appending complete lines, previously hidden
            // whitespace may become visible in the renderer. Account for
            // that material without duplicating it or moving indentation.
            if(h.start===0&&right>0&&h.text.includes('\n')){
                const exposed=projectSource('x'+raw.slice(0,right)+'y').slice(1,-1);
                const alternatives=[{start:0,end:0,text:inserted}];
                if(exposed&&h.text.endsWith(exposed))alternatives.push({
                    start:0,end:0,text:h.text.slice(0,-exposed.length).replace(/\n/g,eol)
                });
                patches.push(alternatives);
            }else if(h.start===tokens.length&&right>left&&h.text.includes('\n')){
                const exposed=projectSource('x'+raw.slice(left)+'y').slice(1,-1);
                const alternatives=[{start:right,end:right,text:inserted}];
                if(exposed&&h.text.startsWith(exposed))alternatives.push({
                    start:right,end:right,text:h.text.slice(exposed.length).replace(/\n/g,eol)
                });
                patches.push(alternatives);
            }else{
                // For an interior invisible gap choose a side only if the
                // resulting projected text proves it.
                const candidates=h.start===0?[right]:h.start===tokens.length?[left]:left===right?[left]:[left,right];
                patches.push(candidates.map(p=>({start:p,end:p,text:inserted})));
            }
        }else{
            const first=tokens[h.start],last=tokens[h.end-1];
            if((h.start===0&&first.start>0||h.end===tokens.length&&last.end<raw.length)&&
                (old.slice(h.start,h.end).includes('\n')||h.text.includes('\n')))
                throw Error('Rich edit crosses a trimmed source boundary; use the plain-text view');
            // A deletion/replacement crossing data hidden by the legacy
            // projection is ambiguous. Refuse rather than erase the hidden
            // data (e.g. whitespace inside a string or a collapsed line).
            for(let i=h.start;i<h.end;i++){
                const t=tokens[i],actual=raw.slice(t.start,t.end);
                if(actual!==t.ch&&!(t.ch==='\n'&&/^(?:\r\n|\r)$/.test(actual)))
                    throw Error('Rich edit crosses a source character hidden by rendering; use the plain-text view');
                if(i>h.start&&tokens[i-1].end!==t.start)
                    throw Error('Rich edit crosses hidden source whitespace; use the plain-text view');
            }
            patches.push([{start:first.start,end:last.end,text:inserted}]);
        }
    }
    // Bounded proof search over insertions adjacent to omitted whitespace.
    // Reject ties, not arbitrary selections. Typical edits use one candidate.
    let combinations=1;
    for(const p of patches){combinations*=p.length;if(combinations>64)throw Error('Too many ambiguous whitespace boundaries; use the plain-text view');}
    if(combinations*Math.max(raw.length,edited.length)>16000000)throw Error('Source projection verification exceeds safe work budget; use the plain-text view');
    const valid=new Set();
    function verify(i,at,text){
        if(i===patches.length){
            const candidate=text+raw.slice(at);
            if(projectSource(candidate)===edited)valid.add(candidate);
            return;
        }
        for(const p of patches[i])if(p.start>=at)verify(i+1,p.end,text+raw.slice(at,p.start)+p.text);
    }
    // Avoid deep recursion for large numbers of independent edits.
    if(patches.length>512)throw Error('Too many independent source changes; use the plain-text view');
    verify(0,0,'');
    if(valid.size!==1)throw Error('Rich edit cannot be mapped uniquely without changing hidden source formatting; use the plain-text view');
    return {text:valid.values().next().value,hunks};
}
module.exports={projectSource,projectionOrigins,editHunks,reconcileSourceEdit};
