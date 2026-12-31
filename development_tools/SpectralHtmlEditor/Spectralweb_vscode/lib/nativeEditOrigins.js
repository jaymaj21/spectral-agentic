'use strict';

// Exact native edit origin evidence. A run has a current length
// and either a contiguous original base offset or no origin. New text never
// inherits the identity of equal old bytes. No search or text diff can
// grant provenance. Used only by guarded local live merge.
const MAX_BYTES=2*1024*1024,MAX_EVENTS=128,MAX_CHANGES=512,MAX_RUNS=2048;
const exact=s=>typeof s==='string'&&Buffer.byteLength(s,'utf8')<=MAX_BYTES&&Buffer.from(s,'utf8').toString('utf8')===s;
const ver=v=>Number.isSafeInteger(v)&&v>=0;
function boundary(s,i){
    if(!Number.isSafeInteger(i)||i<0||i>s.length)return false;
    if(i===0||i===s.length)return true;
    const left=s.charCodeAt(i-1),right=s.charCodeAt(i);
    return !(left>=0xd800&&left<=0xdbff&&right>=0xdc00&&right<=0xdfff||left===13&&right===10);
}
function append(out,length,origin){
    if(!length)return;
    const prev=out.at(-1);
    if(prev&&(prev.origin===null&&origin===null||prev.origin!==null&&origin===prev.origin+prev.length))prev.length+=length;
    else out.push({length,origin});
    if(out.length>MAX_RUNS)throw Error('Origin run budget exceeded.');
}
function capture(base,version){
    if(!exact(base)||!ver(version))return null;
    return freeze(base,base,version,0,0,base.length?[{length:base.length,origin:0}]:[]);
}
function freeze(base,current,version,events,changes,runs){
    return Object.freeze({base,current,version,events,changes,runs:Object.freeze(runs.map(r=>Object.freeze(r)))});
}
function replay(evidence,changes,actual,version){
    if(!evidence||!Array.isArray(changes)||!exact(actual)||!ver(version))return null;
    if(!changes.length && version===evidence.version && actual===evidence.current)return evidence;
    if(version!==evidence.version+1||!changes.length||evidence.events>=MAX_EVENTS||
        evidence.changes+changes.length>MAX_CHANGES)return null;
    const before=evidence.current,ops=[];
    for(const c of changes){
        if(!c||!Number.isSafeInteger(c.rangeOffset)||!Number.isSafeInteger(c.rangeLength)||c.rangeLength<0||
            !boundary(before,c.rangeOffset)||!boundary(before,c.rangeOffset+c.rangeLength)||!exact(c.text))return null;
        ops.push({start:c.rangeOffset,end:c.rangeOffset+c.rangeLength,text:c.text});
    }
    ops.sort((a,b)=>a.start-b.start||a.end-b.end);
    const runs=[];let cursor=0,previousStart=-1,out='',runIndex=0,runStart=0;
    // Copy monotonically forward from the existing run sequence.
    function copy(from,to,retain){
        while(from<to){
            while(runIndex<evidence.runs.length&&runStart+evidence.runs[runIndex].length<=from){
                runStart+=evidence.runs[runIndex].length;runIndex++;
            }
            const r=evidence.runs[runIndex];
            if(!r||from<runStart)throw Error('Inconsistent origin run coverage.');
            const end=Math.min(to,runStart+r.length);
            if(retain)append(runs,end-from,r.origin===null?null:r.origin+from-runStart);
            from=end;
        }
    }
    try{
        for(const op of ops){
            if(op.start<cursor||op.start===previousStart)return null;
            copy(cursor,op.start,true);
            out+=before.slice(cursor,op.start)+op.text;
            copy(op.start,op.end,false);
            append(runs,op.text.length,null);cursor=op.end;previousStart=op.start;
        }
        copy(cursor,before.length,true);out+=before.slice(cursor);
        if(out!==actual||runs.reduce((n,r)=>n+r.length,0)!==actual.length)return null;
        let oldEnd=0,currentAt=0;
        for(const r of runs){
            if(!boundary(actual,currentAt)||!boundary(actual,currentAt+r.length))return null;
            if(r.origin!==null){
                if(r.origin<oldEnd||!boundary(evidence.base,r.origin)||!boundary(evidence.base,r.origin+r.length)||
                    evidence.base.slice(r.origin,r.origin+r.length)!==actual.slice(currentAt,currentAt+r.length))return null;
                oldEnd=r.origin+r.length;
            }
            currentAt+=r.length;
        }
        return freeze(evidence.base,actual,version,evidence.events+1,evidence.changes+ops.length,runs);
    }catch(_){return null;}
}
function mapRange(evidence,start,end){
    if(!evidence||!boundary(evidence.base,start)||!boundary(evidence.base,end)||start>=end)return null;
    let currentAt=0,wanted=start,mappedStart=null,mappedEnd=null;
    for(const r of evidence.runs){
        if(r.origin!==null){
            const a=Math.max(start,r.origin),b=Math.min(end,r.origin+r.length);
            if(a<b){
                const x=currentAt+a-r.origin,y=currentAt+b-r.origin;
                if(a!==wanted||mappedEnd!==null&&x!==mappedEnd)return null;
                if(mappedStart===null)mappedStart=x;
                mappedEnd=y;wanted=b;
            }
        }
        currentAt+=r.length;
    }
    if(wanted!==end||mappedStart===null||!boundary(evidence.current,mappedStart)||!boundary(evidence.current,mappedEnd)||
        evidence.base.slice(start,end)!==evidence.current.slice(mappedStart,mappedEnd))return null;
    return Object.freeze({start:mappedStart,end:mappedEnd});
}
function mapGap(evidence,at){
    if(!evidence||!boundary(evidence.base,at))return null;
    const len=evidence.base.length;
    let left=null,right=null;
    if(at>0){let a=at-1;while(a>0&&!boundary(evidence.base,a))a--;left=mapRange(evidence,a,at);if(!left)return null;}
    if(at<len){let b=at+1;while(b<len&&!boundary(evidence.base,b))b++;right=mapRange(evidence,at,b);if(!right)return null;}
    const a=left?.end??0,b=right?.start??evidence.current.length;
    return a===b&&boundary(evidence.current,a)?a:null;
}
const MAX_NATIVE_LINES=50000;
function rawLines(text){
    const lines=[];let start=0;
    for(const m of text.matchAll(/\r\n|\r|\n/g)){
        // Count the final row too. Refuse before allocating unbounded
        // per-line records on a newline-dense input.
        if(lines.length>=MAX_NATIVE_LINES-1)return null;
        const end=m.index+m[0].length;lines.push({start,contentEnd:m.index,end,text:text.slice(start,m.index)});start=end;
    }
    lines.push({start,contentEnd:text.length,end:text.length,text:text.slice(start)});
    return lines;
}
// Only complete raw source lines may be inserted, deleted or replaced.
// Non-line edits use the established conservative review path. Identity
// derives from actual retained runs, not equal line strings.
function wholeLinePlan(evidence,base,current,version){
    if(!evidence||!evidence.events||evidence.base!==base||evidence.current!==current||evidence.version!==version||base===current)return null;
    // Interior only. Do not regress the earlier safe prepend/append and
    // whole-document replacement workflows when an outer gap is touched.
    const first=evidence.runs[0],last=evidence.runs.at(-1);
    if(!first||first.origin!==0||last.origin===null||last.origin+last.length!==base.length)return null;
    const old=rawLines(base),next=rawLines(current);
    // Keep the exact 2 MiB source and 2 million placement-work budgets.
    // The old independent 20k-line ceiling excluded real 30–40k-line
    // source units even for three-run, single-line insertions.
    if(!old||!next||old.length*evidence.runs.length>2000000)return null;
    const oldCuts=new Set([...old.map(l=>l.start),base.length]),newCuts=new Set([...next.map(l=>l.start),current.length]);
    const byStart=new Map(next.map((l,i)=>[l.start,i]));
    let at=0;
    for(const r of evidence.runs){
        if(!newCuts.has(at)||!newCuts.has(at+r.length)||r.origin!==null&&(!oldCuts.has(r.origin)||!oldCuts.has(r.origin+r.length)))return null;
        // EOF without an actual line break is not a whole-line cut when the
        // existing line has acquired an appended same-line suffix.
        if(r.origin!==null&&r.origin+r.length===base.length&&at+r.length!==current.length&&!base.endsWith('\n')&&!base.endsWith('\r'))return null;
        at+=r.length;
    }
    const placements=[];
    // The line has to be an exact complete raw interval at the destination.
    // A synthetic final empty row can only follow an intact raw gap.
    for(const l of old){
        const range=l.start===l.end?null:mapRange(evidence,l.start,l.end);
        const gap=l.start===l.end?mapGap(evidence,l.start):null;
        const mapped=range?.start??gap,i=byStart.get(mapped),n=next[i];
        placements.push(n&&(range?range.end===n.end:n.start===n.end)&&n.text===l.text?i:null);
    }
    return Object.freeze({evidence,old:Object.freeze(old.map(Object.freeze)),next:Object.freeze(next.map(Object.freeze)),placements:Object.freeze(placements)});
}
module.exports={capture,replay,mapRange,mapGap,boundary,wholeLinePlan};
