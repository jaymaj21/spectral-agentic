'use strict';

// Complete companion preview, as inert JSON text. Never render or execute
// the input shell. Preserve every outer byte other than the authoritative
// plainText JSON string, and explicitly report inherited save provenance.
const {createHash}=require('node:crypto');
const {extractEditorInnerHtml}=require('./spectralwebCore');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {previewThreeWay}=require('./semanticMergePreview');
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const refused=(code,reason,extra={})=>({status:'blocked',code,reason,requiresReview:true,mergeReady:false,...extra});
function flatMetadata(raw){
    if(raw.length>8*1024*1024)throw Error('metadata exceeds analysis budget');
    const value=JSON.parse(raw);
    if(!value||Array.isArray(value)||typeof value!=='object')throw Error('metadata must be an object');
    const fields=new Map();let i=0;
    const ws=()=>{while(i<raw.length&&/[ \t\r\n]/.test(raw[i]))i++;};
    function consume(c){ws();if(raw[i++]!==c)throw Error('invalid metadata framing');}
    function string(){
        ws();const start=i;
        if(raw[i++]!=='"')throw Error('expected metadata string');
        while(i<raw.length){
            const c=raw[i++];
            if(c==='\\'){i++;continue;}
            if(c==='"')return {start,end:i,text:JSON.parse(raw.slice(start,i))};
        }
        throw Error('unterminated metadata string');
    }
    consume('{');ws();
    while(raw[i]!=='}'){
        const key=string().text;
        if(fields.has(key)||fields.size>=128)throw Error('duplicate metadata key or field budget exceeded');
        consume(':');ws();let token;
        if(raw[i]==='"')token=string();
        else{
            const start=i;
            while(i<raw.length&&!/[\s,}]/.test(raw[i]))i++;
            if(i===start)throw Error('missing metadata value');
            const v=JSON.parse(raw.slice(start,i));
            if(v!==null&&typeof v==='object')throw Error('nested metadata requires explicit review');
            token={start,end:i,text:v};
        }
        fields.set(key,token);ws();
        if(raw[i]===','){i++;ws();continue;}
        if(raw[i]!=='}')throw Error('unsupported nested metadata');
    }
    consume('}');ws();if(i!==raw.length)throw Error('unexpected metadata suffix');
    if(value.format!=='spectralweb-vscode-html'||value.version!==1||typeof value.plainText!=='string')
        throw Error('unsupported companion metadata version');
    if(fields.has('savedAt')&&(typeof value.savedAt!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value.savedAt)||
        !Number.isFinite(Date.parse(value.savedAt))||new Date(value.savedAt).toISOString()!==value.savedAt))
        throw Error('unsupported savedAt metadata');
    return {value,fields};
}
function splitEnvelope(html,source){
    if(Buffer.from(html,'utf8').toString('utf8')!==html)throw Error('companion is not valid UTF-8 text');
    // Use the same native editor extraction boundary, but reject multiple
    // candidates (including conservative refusal of lookalikes in scripts).
    const opens=[...html.matchAll(/<div\b[^>]*\sid=["']editor["'][^>]*>/gi)];
    const meta=[...html.matchAll(/<script\s+id=["']spectralweb-metadata["']\s+type=["']application\/json["']\s*>([\s\S]*?)<\/script>/gi)];
    const editorIds=[...html.matchAll(/\sid\s*=\s*["']editor["']/gi)];
    const metadataIds=[...html.matchAll(/\sid\s*=\s*["']spectralweb-metadata["']/gi)];
    if(opens.length!==1||meta.length!==1||editorIds.length!==1||metadataIds.length!==1)throw Error('expected exactly one editor and one metadata record');
    const m=html.match(/(<div\b[^>]*id=["']editor["'][^>]*>)([\s\S]*)<\/div>\s*(?:<script\b|<\/body>|<\/html>|$)/i);
    if(!m||m.index!==opens[0].index||m[1]!==opens[0][0])throw Error('unverified editor envelope boundary');
    const inner=m[2],rawStart=m.index+m[1].length;
    let lead,trail;
    if(/\bdata-source-file\s*=/.test(m[1])&&/^\r?\n/.test(inner)&&/\r?\n$/.test(inner)){
        lead=inner.startsWith('\r\n')?2:1;trail=inner.endsWith('\r\n')?2:1;
        if(lead+trail>inner.length)throw Error('overlapping editor framing delimiters');
    }else{
        lead=inner.length-inner.trimStart().length;trail=inner.length-inner.trimEnd().length;
        if(lead+trail>inner.length)throw Error('ambiguous whitespace-only editor envelope');
    }
    const fragment=extractEditorInnerHtml(html);
    const editor={name:'editor',start:rawStart+lead,end:rawStart+inner.length-trail};
    if(html.slice(editor.start,editor.end)!==fragment)throw Error('editor framing does not round-trip');
    // The native writer places metadata after the closing editor div.
    // Require that suffix shape and use its exact raw position.
    const after=rawStart+inner.length;
    if(meta[0].index<after+6||!/^<\/div>\s*$/i.test(html.slice(after,meta[0].index)))
        throw Error('metadata is not immediately after editor closing boundary');
    if(!/^\s*(?:<script\b[\s\S]*?<\/script>\s*)*<\/body>\s*<\/html>\s*$/i.test(html.slice(meta[0].index+meta[0][0].length)))
        throw Error('unsupported companion trailer');
    const opening=meta[0][0].indexOf('>')+1,jsonStart=meta[0].index+opening;
    const parsed=flatMetadata(meta[0][1]);
    if(parsed.value.plainText!==source)throw Error('metadata source does not exactly match supplied source bytes');
    const span=(name)=>{const f=parsed.fields.get(name);return {name,start:jsonStart+f.start,end:jsonStart+f.end};};
    const plain=span('plainText'),spans=[editor,plain];
    if(parsed.fields.has('savedAt'))spans.push(span('savedAt'));
    spans.sort((a,b)=>a.start-b.start);
    let cursor=0;const pieces=[];
    for(const x of spans){if(x.start<cursor)throw Error('overlapping envelope spans');pieces.push(html.slice(cursor,x.start),x.name);cursor=x.end;}
    pieces.push(html.slice(cursor));
    return {html,fragment,editor,plain,shellHash:hash(JSON.stringify(pieces)),pieces,metadata:parsed.value};
}
function previewCompanion(baseHtml,leftHtml,rightHtml,options={}){
    const htmls={base:baseHtml,left:leftHtml,right:rightHtml},env={};
    for(const side of ['base','left','right']){
        if(typeof options[side+'Source']!=='string'||hash(options[side+'Source'])!==options[side+'SourceHash'])
            return refused('unverified-source','three exact source files are required');
        try{env[side]=splitEnvelope(htmls[side],options[side+'Source']);}
        catch(e){return refused('unverified-envelope',side+': '+e.message);}
    }
    const shells=Object.fromEntries(Object.entries(env).map(([s,x])=>[s,x.shellHash]));
    if(env.base.shellHash!==env.left.shellHash||env.base.shellHash!==env.right.shellHash)
        return refused('outer-shell-change','outer companion bytes differ beyond editor text, declared source and save timestamp; explicit shell review required',{shells});
    const p=previewThreeWay(baseHtml,leftHtml,rightHtml,options);
    if(p.status!=='verified-preview')return refused('editor-preview-refused',p.reason,{preview:p});
    const source=p.sourceCandidate??options[p.carrier+'Source'];
    if(hash(source)!==p.sourceSha256)return refused('source-hash-mismatch','preview source bytes not verified');
    const carrier=env[p.carrier],serialized=JSON.stringify(source).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
    const edits=[{...carrier.editor,text:p.editorFragment},{...carrier.plain,text:serialized}].sort((a,b)=>a.start-b.start);
    let cursor=0,out='';
    for(const e of edits){out+=carrier.html.slice(cursor,e.start)+e.text;cursor=e.end;}
    out+=carrier.html.slice(cursor);
    try{
        const checked=splitEnvelope(out,source);
        if(checked.shellHash!==carrier.shellHash||checked.fragment!==p.editorFragment||checked.metadata.savedAt!==carrier.metadata.savedAt)
            throw Error('companion shell/fragment/metadata did not round-trip');
        const check=inspectEditorHtml(out,{sourceText:source,sourceByteHash:p.sourceSha256});
        if(!check.projectionVerified||check.metadataMatchesFile!==true||check.editorHash!==p.editorSha256||check.inventory.length!==p.proof.inventoryRecords)
            throw Error('companion source and rich inventory did not verify');
    }catch(e){return refused('envelope-verification-failed',e.message);}
    return {status:'verified-companion-preview',sourceCandidate:source,sourceSha256:p.sourceSha256,sourceBytes:Buffer.byteLength(source),
        companionHtml:out,companionSha256:hash(out),companionBytes:Buffer.byteLength(out),editorSha256:p.editorSha256,
        carrier:p.carrier,donor:p.donor,shells,provenance:{shellFrom:p.carrier,savedAtInherited:carrier.metadata.savedAt??null,savedAtInputs:Object.fromEntries(Object.entries(env).map(([s,x])=>[s,x.metadata.savedAt??null])),notSaved:true},
        proof:{...p.proof,outerBytesPreserved:true,commonShellVerified:true,metadataExact:true,companionRoundTrip:true},
        selections:p.selections,sourceRebase:p.sourceRebase,...(p.assemblyOrigins?{assemblyOrigins:p.assemblyOrigins}:{}),requiresReview:true,mergeReady:false,
        notice:'Complete companion TEXT carried in JSON only. Original scripts and active markup are preserved, not sanitized. Do not render as trusted HTML; no files written or saved.'};
}
module.exports={previewCompanion,splitEnvelope,flatMetadata};
