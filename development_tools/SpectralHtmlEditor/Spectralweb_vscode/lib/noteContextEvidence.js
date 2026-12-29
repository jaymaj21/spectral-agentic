'use strict';
// Advisory capture of the source text and note identity/payload. This
// is reproducible evidence of a declaration, not a signature, author
// identity, timestamp, proof of correctness or permission to save.
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const ATTR='data-spectral-note-context',VERSION='sip-note-context-v1';
const sha=s=>typeof s==='string'&&s.length===64&&/^[0-9a-f]{64}$/.test(s);
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const noteId=id=>typeof id==='string'&&/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id)&&!/[\r\n]/.test(id);
const textValid=s=>typeof s==='string'&&s.length>0&&!s.includes('\0')&&Array.from(s).length<=65536&&Buffer.from(s,'utf8').toString('utf8')===s;
const binding=(sourceSha,id,text)=>hash(JSON.stringify([VERSION,sourceSha,id,text]));
function declareNoteContext(sourceSha,id,text){
    if(!sha(sourceSha)||!noteId(id)||!textValid(text))throw Error('Invalid note context declaration.');
    return VERSION+':'+sourceSha+':'+binding(sourceSha,id,text);
}
function parseNoteContext(value){
    if(typeof value!=='string'||value.length!==VERSION.length+130)return null;
    const [version,sourceTextSha256,bindingSha256]=value.split(':');
    if(version!==VERSION||!sha(sourceTextSha256)||!sha(bindingSha256))return null;
    return {format:VERSION,sourceTextSha256,bindingSha256};
}
function decodeNotePayload(encoded){
    if(typeof encoded!=='string'||!encoded.length||encoded.length>350000||encoded.length%4!==0||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))return null;
    try{
        const bytes=Buffer.from(encoded,'base64');
        if(bytes.toString('base64')!==encoded)return null;
        const s=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(bytes);
        return textValid(s)?s:null;
    }catch{return null;}
}
function observeCapturedSourceText(captured,{currentSourceTextSha256=null,currentSourceTextWithoutLeadingBomSha256=null}={}){
    const bomAmbiguous=sha(currentSourceTextSha256)&&currentSourceTextSha256!==captured&&
        sha(currentSourceTextWithoutLeadingBomSha256)&&currentSourceTextWithoutLeadingBomSha256===captured;
    return {sourceText:!sha(currentSourceTextSha256)||bomAmbiguous?'unverified':
        currentSourceTextSha256===captured?'matches-declaration':'differs-from-declaration',
        ...(bomAmbiguous?{sourceTextObservation:'leading-utf8-bom-ambiguous'}:{})};
}
function inspectNoteContext(attrs,{currentSourceTextSha256=null,currentSourceTextWithoutLeadingBomSha256=null}={}){
    if(!Object.hasOwn(attrs,ATTR))return null; // no claim: legacy/manual/unknown
    const declared=parseNoteContext(attrs[ATTR]);
    if(!declared)return {format:VERSION,declared:false,identityAndPayload:'unverified',sourceText:'unverified'};
    const payload=decodeNotePayload(attrs['data-message']);
    const checked=noteId(attrs.id)&&payload!==null;
    return {...declared,declared:true,identityAndPayload:!checked?'unverified':
        binding(declared.sourceTextSha256,attrs.id,payload)===declared.bindingSha256?'matches-declaration':'differs-from-declaration',
        ...observeCapturedSourceText(declared.sourceTextSha256,{currentSourceTextSha256,currentSourceTextWithoutLeadingBomSha256})};
}
module.exports={ATTR,VERSION,declareNoteContext,parseNoteContext,inspectNoteContext,observeCapturedSourceText};
