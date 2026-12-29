'use strict';

// Optional narrow, source-neutral neighbourhood declaration for source-
// indexed SIP notes. It augments, never replaces or refreshes, the
// whole-document declaration. Neither hash authenticates an author.
const {createHash}=require('node:crypto');
const {ATTR:NOTE_ATTR,parseNoteContext}=require('./noteContextEvidence');
const {lineStarts,lineAt}=require('./annotationContextReview');
const ATTR='data-spectral-note-anchor-context',VERSION='sip-note-anchor-context-v1',MAX_CONTEXT=8192,MAX_OFFSET=2000000;
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
const sha=x=>typeof x==='string'&&x.length===64&&/^[0-9a-f]{64}$/.test(x);
const splitScalar=(s,i)=>i>0&&i<s.length&&s.charCodeAt(i-1)>=0xd800&&s.charCodeAt(i-1)<=0xdbff&&s.charCodeAt(i)>=0xdc00&&s.charCodeAt(i)<=0xdfff;
function neighborhood(source,starts,offset,domain=VERSION){
    if(typeof source!=='string'||!Number.isSafeInteger(offset)||offset<0||offset>source.length||offset>MAX_OFFSET||
        splitScalar(source,offset)||source[offset-1]==='\r'&&source[offset]==='\n')return null;
    const line=lineAt(starts,offset),first=Math.max(0,line-1),last=Math.min(starts.length-1,line+1);
    const start=starts[first],end=starts[last+1]??source.length;
    if(end-start>MAX_CONTEXT||offset<start||offset>end)return null;
    const text=source.slice(start,end);
    if(Buffer.from(text,'utf8').toString('utf8')!==text)return null;
    return {sha256:hash(JSON.stringify([domain,text,offset-start])),firstLine:first+1,lastLine:last+1};
}
function binding(noteDeclaration,offset,contextSha256){return hash(JSON.stringify([VERSION,noteDeclaration,offset,contextSha256]));}
function declareNoteAnchorContext(noteDeclaration,source,offset,starts=null){
    const base=parseNoteContext(noteDeclaration);
    // Caller uses the actual authenticated document text; also refuse if
    // its exact hash differs from the associated whole-text declaration.
    if(typeof source!=='string'||!base||hash(source)!==base.sourceTextSha256)return null;
    const n=neighborhood(source,starts??lineStarts(source),offset);if(!n)return null;
    return VERSION+':'+offset+':'+n.sha256+':'+binding(noteDeclaration,offset,n.sha256);
}
function parseNoteAnchorContext(value){
    if(typeof value!=='string'||value.length>180)return null;
    const [version,offset,contextSha256,bindingSha256,...extra]=value.split(':');
    if(extra.length||version!==VERSION||typeof offset!=='string'||!/^(?:0|[1-9][0-9]{0,6})$/.test(offset)||/[\r\n]/.test(offset)||
        Number(offset)>MAX_OFFSET||!sha(contextSha256)||!sha(bindingSha256))return null;
    return {format:VERSION,capturedUtf16Offset:Number(offset),contextSha256,bindingSha256};
}
// Current extent is compared only at a uniquely mapped zero-width source
// boundary, never by a search for another occurrence of the old text.
function inspectNoteAnchorContext(attrs,base,{source=null,starts=null,anchor=null,sourceProjectionVerified=false}={}){
    if(!Object.hasOwn(attrs,ATTR))return null;
    const declared=parseNoteAnchorContext(attrs[ATTR]);
    if(!declared)return {format:VERSION,declared:false,binding:'unverified',sourceNeighborhood:'unverified'};
    const n=attrs[NOTE_ATTR],a=declared;
    const bindingStatus=!parseNoteContext(n)?'unverified':
        binding(n,a.capturedUtf16Offset,a.contextSha256)===a.bindingSha256?'matches-declaration':'differs-from-declaration';
    const start=anchor?.sourceStartRange,end=anchor?.sourceEndRange;
    const point=sourceProjectionVerified===true&&anchor?.sourceMappingUnique===true&&Array.isArray(start)&&Array.isArray(end)&&
        start.length===2&&end.length===2&&start[0]===start[1]&&start[0]===end[0]&&end[0]===end[1]?start[0]:null;
    const current=bindingStatus==='matches-declaration'&&base?.declared===true&&base.sourceText!=='unverified'&&point!==null&&starts?
        neighborhood(source,starts,point):null;
    return {...a,declared:true,binding:bindingStatus,sourceNeighborhood:!current?'unverified':
        current.sha256===a.contextSha256?'matches-declaration':'differs-from-declaration',
        ...(current?{currentContextSha256:current.sha256,currentUtf16Offset:point,positionShifted:point!==a.capturedUtf16Offset,
            currentFirstLine:current.firstLine,currentLastLine:current.lastLine}:{})};
}
module.exports={ATTR,VERSION,MAX_CONTEXT,MAX_OFFSET,declareNoteAnchorContext,parseNoteAnchorContext,inspectNoteAnchorContext,neighborhood};
