'use strict';

// Read-only proof for a narrowly recognized *native* path-identity change.
// Never evaluate HTML, open any URI, edit a working file or normalize an
// arbitrary outer shell. Normalized candidates exist only in memory and
// only after an explicit choice bound to all original pinned inputs.
const {createHash}=require('node:crypto');
const path=require('node:path').posix;
const {splitEnvelope,flatMetadata}=require('./semanticCompanionEnvelope');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {verifyHistoryCapture,literalPath}=require('./gitReviewObjects');
const {historyBinding}=require('./historicalMergeReview');
const sides=['base','left','right'];
const hash=s=>createHash('sha256').update(s,'utf8').digest('hex');
const escapeHtml=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
const safeName=s=>typeof s==='string'&&s.length>0&&Buffer.from(s,'utf8').toString('utf8')===s&&!/[\/\\\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(s)&&s!=='.'&&s!=='..';
const exact=(x,k)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===k.length&&k.every(v=>Object.hasOwn(x,v));
function uriMatches(uri,repoPath){
    // Data only. Compare a decoded path suffix to the declared Git path;
    // never resolve it, follow it, use it as a filesystem path, or infer a
    // working location. Canonical local file URI only; no remote authority.
    if(typeof uri!=='string'||!uri.startsWith('file:///')||uri.length>8192||/[?#\\\x00-\x20\x7f]/.test(uri)||uri.startsWith('file:////'))return false;
    try{
        const parts=uri.slice(8).split('/').map(p=>decodeURIComponent(p));
        if(parts.some((p,i)=>!safeName(p)||(p.includes(':')&&!(i===0&&/^[A-Za-z]:$/.test(p)))))return false;
        const want=literalPath(repoPath).split('/');
        return parts.length>=want.length&&want.every((p,i)=>p===parts[parts.length-want.length+i]);
    }catch{return false;}
}
function checkedIdentity(html,source,repoPath){
    const env=splitEnvelope(html,source),name=env.metadata.sourceFileName,uri=env.metadata.sourceUri;
    // Scope includes the exact native generator's head/title and editor
    // opening shape. Other HTML variants remain in the conservative path.
    if(!safeName(name)||name!==path.basename(literalPath(repoPath))||!uriMatches(uri,repoPath))
        throw Error('Native path identity does not match selected committed source path.');
    const head=/^<!doctype html>\r?\n<html lang="en">\r?\n<head>\r?\n  <meta charset="utf-8">\r?\n  <meta name="generator" content="Spectral Web Rich Editor for VS Code">\r?\n  <title>/;
    const h=head.exec(html);
    if(!h)throw Error('Unrecognized native identity title boundary.');
    const encoded=escapeHtml(name),titleStart=h[0].length,titleTail=' Spectral Web layer</title>';
    if(html.slice(titleStart,titleStart+encoded.length+titleTail.length)!==encoded+titleTail||
       !/^\r?\n<\/head>\r?\n<body>\r?\n/.test(html.slice(titleStart+encoded.length+titleTail.length)))
        throw Error('Native title identity was not exact.');
    const openPrefix='<div id="editor" class="editor" contenteditable="true" data-source-file="',open=openPrefix+encoded+'">';
    const openStart=html.indexOf(open);
    if(openStart<0||html.lastIndexOf(open)!==openStart||!/^\r?\n$/.test(html.slice(openStart+open.length,env.editor.start)))
        throw Error('Native editor identity attribute was not exact.');
    const metas=[...html.matchAll(/<script\s+id=["']spectralweb-metadata["']\s+type=["']application\/json["']\s*>([\s\S]*?)<\/script>/gi)];
    if(metas.length!==1)throw Error('Native metadata identity boundary was not exact.');
    const m=metas[0],jsonStart=m.index+m[0].indexOf('>')+1,parsed=flatMetadata(m[1]);
    if(parsed.value.sourceFileName!==name||parsed.value.sourceUri!==uri)throw Error('Native identity metadata mismatch.');
    const field=k=>{const f=parsed.fields.get(k);if(!f||typeof f.text!=='string')throw Error('Missing identity metadata string.');return {field:k,start:jsonStart+f.start,end:jsonStart+f.end};};
    const spans=[{field:'title',start:titleStart,end:titleStart+encoded.length},{field:'editorName',start:openStart+openPrefix.length,end:openStart+openPrefix.length+encoded.length},field('sourceFileName'),field('sourceUri')].sort((a,b)=>a.start-b.start);
    // No touching any editor or authoritative source content.
    for(const s of spans)if(s.start>=s.end||s.start<env.editor.end&&s.end>env.editor.start||s.start<env.plain.end&&s.end>env.plain.start)throw Error('Identity span overlaps content.');
    const inv=inspectEditorHtml(html,{sourceText:source,sourceByteHash:hash(source)});
    if(!inv.projectionVerified||inv.metadataMatchesFile!==true||inv.inventoryConfidence!=='bounded-balanced'||inv.warnings.some(x=>x.startsWith('duplicate editor ID')))throw Error('Exact source/rich inventory not verified.');
    return {html,source,env,inv,name,uri,spans,repoPath,values:Object.fromEntries(spans.map(s=>[s.field,html.slice(s.start,s.end)]))};
}
function splice(x,values){
    let cursor=0,out='';for(const s of x.spans){
        if(s.start<cursor)throw Error('Overlapping identity spans.');
        out+=x.html.slice(cursor,s.start)+values[s.field];cursor=s.end;
    }return out+x.html.slice(cursor);
}
function analyze(capture){
    if(!verifyHistoryCapture(capture,sides)||capture.evidence.pathMapping!=='explicitly-selected-three-pairs'||capture.evidence.ancestry?.baseAncestorOfLeft!==true||capture.evidence.ancestry?.baseAncestorOfRight!==true)
        throw Error('Explicit pinned three-pair history required.');
    const originals=Object.fromEntries(sides.map(s=>[s,checkedIdentity(capture.inputs[s].html,capture.inputs[s].source,capture.evidence[s].source.path)]));
    // Substitute only the four proven identity fields in inert copies,
    // then compare their remaining exact outer shell pieces. The original
    // saved timestamp remains branch-specific under existing envelope rules.
    const canonical=Object.fromEntries(sides.map(s=>[s,splitEnvelope(splice(originals[s],originals.base.values),originals[s].source)]));
    if(sides.some(s=>canonical[s].shellHash!==canonical.base.shellHash||JSON.stringify(canonical[s].pieces)!==JSON.stringify(canonical.base.pieces)))throw Error('Outer shell still differs after masking only four path-identity values.');
    const evidence=Object.fromEntries(sides.map(s=>{
        const x=originals[s];
        return [s,{sourcePath:x.repoPath,sourceSha256:hash(x.source),companionSha256:hash(x.html),name:x.name,uriSha256:hash(x.uri),
            identityTokensSha256:hash(JSON.stringify(x.values)),editorSha256:x.inv.editorHash,inventoryCount:x.inv.inventory.length,originalShellSha256:x.env.shellHash}];
    }));
    const binding=hash(JSON.stringify({format:'spectral-native-path-identity-choice-v1',historyBindingSha256:historyBinding(capture.evidence),evidence,maskedShellSha256:canonical.base.shellHash}));
    return {originals,evidence,binding,maskedShellSha256:canonical.base.shellHash};
}
function reviewIdentityShell(capture){
    try{
        const a=analyze(capture);
        return {format:'spectral-native-path-identity-review-v1',status:'identity-choice-required',identityBindingSha256:a.binding,inputs:a.evidence,
            maskedShellSha256:a.maskedShellSha256,choiceTemplate:{format:'spectral-native-path-identity-choice-v1',identityBindingSha256:a.binding,choose:null},
            notice:'Known native title, editor name, filename and file URI differ only within selected identity fields. URI evidence is hashed; no URI is opened. Explicitly choose a branch identity for an inert preview; no source or companion files are written.'};
    }catch(e){return {format:'spectral-native-path-identity-review-v1',status:'blocked',reason:e.message};}
}
function normalizeIdentityShell(capture,choice){
    const a=analyze(capture);
    if(!exact(choice,['format','identityBindingSha256','choose'])||choice.format!=='spectral-native-path-identity-choice-v1'||choice.identityBindingSha256!==a.binding||!sides.includes(choice.choose))
        throw Error('Explicit native identity choice missing, stale or invalid.');
    const target=a.originals[choice.choose],normalized={},proof={};
    for(const s of sides){
        const x=a.originals[s],out=splice(x,target.values),y=checkedIdentity(out,x.source,target.repoPath);
        if(y.env.fragment!==x.env.fragment||y.env.metadata.plainText!==x.source||y.env.metadata.savedAt!==x.env.metadata.savedAt||y.inv.editorHash!==x.inv.editorHash||
           JSON.stringify(y.inv.inventory)!==JSON.stringify(x.inv.inventory)||splice(y,x.values)!==x.html)
            throw Error('Normalized identity shell changed source, rich records or failed exact inverse.');
        normalized[s]={...capture.inputs[s],html:out,htmlSha256:hash(out)};
        proof[s]={oldHtmlSha256:hash(x.html),normalizedHtmlSha256:hash(out),sourceSha256:hash(x.source),editorSha256:x.inv.editorHash,inventoryCount:x.inv.inventory.length,exactInverse:true};
    }
    const resultShells=sides.map(s=>splitEnvelope(normalized[s].html,normalized[s].source).shellHash);
    if(resultShells.some(h=>h!==resultShells[0]))throw Error('Chosen identity did not yield exact common outer shell.');
    return {normalized,proof,choice:{...choice},identityBindingSha256:a.binding,targetName:target.name,targetUriSha256:hash(target.uri),normalizedShellSha256:resultShells[0],
        notice:'Inert normalized copies only. Original immutable Git capture unchanged. Source bytes, rich fragment, inventory and all nonidentity shell bytes retained; no output authorization.'};
}
module.exports={reviewIdentityShell,normalizeIdentityShell,uriMatches};
