'use strict';

// A narrow, local evidence chain for native TextDocument change events.
// Never infer edit identity from equal repeated text. Only actual versioned,
// replayable changes wholly beyond the last synchronized source can prove
// a whole-line append. This is not a source mutation or SIP command.
const MAX_SOURCE=2*1024*1024,MAX_EVENTS=128,MAX_CHANGES=512;
const exact=s=>typeof s==='string'&&Buffer.byteLength(s,'utf8')<=MAX_SOURCE&&Buffer.from(s,'utf8').toString('utf8')===s;
const versionOk=v=>Number.isSafeInteger(v)&&v>=0;
function boundary(s,i){
    if(i<0||i>s.length||!Number.isSafeInteger(i))return false;
    return !(i>0&&i<s.length&&((s.charCodeAt(i-1)>=0xd800&&s.charCodeAt(i-1)<=0xdbff&&s.charCodeAt(i)>=0xdc00&&s.charCodeAt(i)<=0xdfff)||
        (s[i-1]==='\r'&&s[i]==='\n')));
}
function beginAppendEvidence(source,version){
    if(!exact(source)||!versionOk(version)||!source)return null;
    return Object.freeze({base:source,current:source,version,events:0,changes:0});
}
function advanceAppendEvidence(evidence,changes,after,version){
    if(!evidence||!versionOk(version)||!exact(after)||!Array.isArray(changes))return null;
    if(!changes.length && version===evidence.version && after===evidence.current)return evidence;
    if(version!==evidence.version+1||!changes.length||evidence.events>=MAX_EVENTS||
        changes.length+evidence.changes>MAX_CHANGES)return null;
    const prior=evidence.current,base=evidence.base;
    const ops=[];
    for(const c of changes){
        if(!c||!Number.isSafeInteger(c.rangeOffset)||!Number.isSafeInteger(c.rangeLength)||c.rangeLength<0||
            c.rangeOffset<base.length||!boundary(prior,c.rangeOffset)||!boundary(prior,c.rangeOffset+c.rangeLength)||
            !exact(c.text))return null;
        ops.push({start:c.rangeOffset,end:c.rangeOffset+c.rangeLength,text:c.text});
    }
    ops.sort((a,b)=>a.start-b.start||a.end-b.end);
    let cursor=0,out='',lastStart=-1;
    for(const o of ops){
        // Same-offset insertions have an ordering ambiguity independent of
        // their text, as do overlapping native ranges.
        if(o.start<cursor||o.start===lastStart)return null;
        out+=prior.slice(cursor,o.start)+o.text;cursor=o.end;lastStart=o.start;
    }
    out+=prior.slice(cursor);
    if(out!==after||!after.startsWith(base))return null;
    return Object.freeze({base,current:after,version,events:evidence.events+1,changes:evidence.changes+ops.length});
}
function provesWholeLineAppend(evidence,base,current,version){
    if(!evidence||evidence.events<1||evidence.base!==base||evidence.current!==current||evidence.version!==version||
        !base||!current.startsWith(base)||!boundary(current,base.length)||!(/^(?:\r\n|\n|\r)/.test(current.slice(base.length))))return false;
    // The legacy editor projection may hide whitespace; require a genuine
    // complete new line, not merely a projection-invisible change.
    const {projectSource}=require('./sourceProjection'),old=projectSource(base),next=projectSource(current);
    return !!old&&next.startsWith(old+'\n')&&next.length>old.length;
}
module.exports={beginAppendEvidence,advanceAppendEvidence,provesWholeLineAppend};
