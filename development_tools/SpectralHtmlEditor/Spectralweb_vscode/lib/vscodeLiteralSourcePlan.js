'use strict';
// Read-only internal planning building block, NOT a SIP grant or native edit.
// No document save, WorkspaceEdit, TextEditor.edit, DOM mutation or publisher.
// Exact saved bytes and native buffer/version are independently checked.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {localPath,readLocalReviewSnapshot,verifyLocalSnapshots}=require('./vscodeReviewInputs');
const {previewLiteralSourceBatch,previewLegacyLiteralSourceBatch,undoLiteralSourcePreview}=require('./sipLiteralSourcePreview');
const sha=s=>createHash('sha256').update(s).digest('hex');
const fail=m=>{throw Object.assign(Error(m),{code:'NATIVE_SOURCE_PLAN_REFUSED'});};
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const eolCompatible=(s,eol)=>eol==='\n'?!s.includes('\r'):!/[\r\n]/.test(s.replace(/\r\n/g,''));
const scalarBoundary=(s,i)=>!(i>0&&i<s.length&&/[\uD800-\uDBFF]/.test(s[i-1])&&/[\uDC00-\uDFFF]/.test(s[i]));
const crlfBoundary=(s,i)=>!(i>0&&i<s.length&&s[i-1]==='\r'&&s[i]==='\n');
function documentEol(vscode,doc){
    if(vscode?.EndOfLine?.LF===undefined||vscode?.EndOfLine?.CRLF===undefined||
        vscode.EndOfLine.LF===vscode.EndOfLine.CRLF)fail('Native document EOL enumeration unavailable.');
    if(doc.eol===vscode.EndOfLine.LF)return '\n';
    if(doc.eol===vscode.EndOfLine.CRLF)return '\r\n';
    fail('Unsupported native document EOL.');
}
function nativePath(doc){
    let filename;
    try{filename=localPath(doc.uri);const canonical=fs.realpathSync(filename);
        if(comparable(filename)!==comparable(canonical)||/^[\\/]{2}/.test(canonical))fail('Native source must not be an alias or symlink.');
    }catch(e){if(e.code==='NATIVE_SOURCE_PLAN_REFUSED')throw e;fail('Named local native source required.');}
    return filename;
}
function validateClean(doc){
    if(!doc||doc.isDirty!==false||doc.isClosed!==false||doc.isUntitled===true||
        !Number.isSafeInteger(doc.version)||doc.version<1||typeof doc.getText!=='function'||
        typeof doc.positionAt!=='function'||typeof doc.offsetAt!=='function')
        fail('Clean open named versioned native document required.');
}
function lineStarts(source){
    const lines=[0];for(const m of source.matchAll(/\r\n|\n/g))lines.push(m.index+m[0].length);return lines;
}
function checkedPosition(doc,source,starts,offset){
    if(!Number.isSafeInteger(offset)||offset<0||offset>source.length||!scalarBoundary(source,offset)||!crlfBoundary(source,offset))
        fail('Not a scalar-safe native insertion boundary.');
    // Derive expected native line/UTF16 character independently of the API.
    let lo=0,hi=starts.length;
    while(lo+1<hi){const m=(lo+hi)>>1;if(starts[m]<=offset)lo=m;else hi=m;}
    const line=lo,character=offset-starts[lo],p=doc.positionAt(offset);
    if(!p||p.line!==line||p.character!==character||doc.offsetAt(p)!==offset)
        fail('Native position/offset roundtrip does not match exact source.');
    return Object.freeze({line,character});
}
function freezeEdits(edits){return Object.freeze(edits.map(e=>Object.freeze({...e,position:Object.freeze(e.position)})));}

/**
 * Plan only. Callers cannot infer authorization or native execution success.
 * Fragment must be captured rich editor state; items are strict local
 * proposal objects, not executable strings. Future live paths must bind and
 * independently verify the exact current DOM/revision and consent.
 */
function planNativeLiteralSourceInsert(vscode,document,fragment,items,{allowLegacy=false}={}){
    if(vscode?.workspace?.isTrusted!==true)fail('Trusted workspace required for native source planning.');
    if(typeof allowLegacy!=='boolean')fail('Explicit legacy mode must be boolean.');
    validateClean(document);
    const filename=nativePath(document),uri=document.uri.toString(),version=document.version,eol=documentEol(vscode,document);
    const disk=readLocalReviewSnapshot(filename,'source'),bom=disk.text.startsWith('\uFEFF'),source=bom?disk.text.slice(1):disk.text;
    if(document.getText()!==source||!eolCompatible(source,eol))
        fail('Saved UTF-8 source and native text/EOL differ; mixed/CR-only or normalized source refused.');
    const choose=allowLegacy?previewLegacyLiteralSourceBatch:previewLiteralSourceBatch;
    const proposal=choose(source,fragment,items,{documentEol:eol});
    const inverse=undoLiteralSourcePreview(proposal.sourceText,proposal.editorHtml,proposal);
    if(inverse.sourceText!==source||inverse.editorHtml!==fragment)fail('Literal proposal inverse failed.');
    if(!eolCompatible(proposal.sourceText,eol))fail('Proposed insertion cannot preserve the native document EOL.');
    const starts=lineStarts(source),edits=[];
    for(const p of proposal.plans){
        const position=checkedPosition(document,source,starts,p.sourceOffset);
        if(!eolCompatible(p.text,eol))fail('Inserted EOL cannot be represented exactly in native buffer.');
        // Explicitly coalesce equal source offsets in the verified rich-plan
        // order; native edit-builder insertion tie order is never authority.
        const last=edits.at(-1);
        if(last?.offset===p.sourceOffset){last.text+=p.text;last.items.push(p.ordinal);}
        else edits.push({offset:p.sourceOffset,position,text:p.text,items:[p.ordinal]});
    }
    // Replay against original text independently, descending so all offsets
    // refer to the same original source. Derive exact inverse range offsets.
    let replay=source,previous=source.length+1;
    for(const e of edits.slice().reverse()){
        if(e.offset>=previous)fail('Native edit ranges overlap or repeat.');
        previous=e.offset;replay=replay.slice(0,e.offset)+e.text+replay.slice(e.offset);
    }
    if(replay!==proposal.sourceText)fail('Native edit replay differs from exact source proposal.');
    let delta=0;
    for(const e of edits){
        e.inverseStart=e.offset+delta;e.inverseEnd=e.inverseStart+e.text.length;delta+=e.text.length;
        e.fileByteOffset=Buffer.byteLength(source.slice(0,e.offset),'utf8')+(bom?3:0);
        e.insertedBytes=Buffer.byteLength(e.text,'utf8');e.items=Object.freeze(e.items.slice());
    }
    let undone=replay;
    for(const e of edits.slice().reverse()){
        if(undone.slice(e.inverseStart,e.inverseEnd)!==e.text)fail('Native inverse range differs from literal insertion.');
        undone=undone.slice(0,e.inverseStart)+undone.slice(e.inverseEnd);
    }
    if(undone!==source)fail('Native edit inverse did not recover exact text.');
    const physical=Buffer.from((bom?'\uFEFF':'')+replay,'utf8'),physicalSha=sha(physical),itemsSha=sha(JSON.stringify(items));
    if(physical.length!==disk.bytes+proposal.sourceBytesAdded)fail('Physical candidate byte addition differs.');
    const frozen=freezeEdits(edits),proof=Object.freeze({
        format:'spectral-native-literal-source-plan-v1',status:'read-only-plan',documentUri:uri,documentVersion:version,eol:eol==='\n'?'lf':'crlf',
        encoding:bom?'utf8-bom':'utf8',sourceBeforeFileSha256:disk.sha256,sourceCandidateFileSha256:physicalSha,
        sourceBeforeBytes:disk.bytes,sourceCandidateBytes:physical.length,sourceBytesAdded:proposal.sourceBytesAdded,
        editorBeforeSha256:sha(fragment),editorCandidateSha256:sha(proposal.editorHtml),itemsSha256:itemsSha,
        mappingMode:proposal.mappingMode,rawProjectionExact:proposal.rawProjectionExact,sourceReplayVerified:true,
        richInventoryPreserved:proposal.richInventoryPreserved,inverseVerified:true,edits:frozen
    });
    const recheck=(currentDoc,currentFragment,currentItems)=>{
        if(vscode?.workspace?.isTrusted!==true)fail('Workspace trust changed.');
        validateClean(currentDoc);
        if(currentDoc!==document||currentDoc.uri.toString()!==uri||currentDoc.version!==version||
            comparable(nativePath(currentDoc))!==comparable(filename)||documentEol(vscode,currentDoc)!==eol||
            currentDoc.getText()!==source||currentFragment!==fragment||sha(JSON.stringify(currentItems))!==itemsSha)
            fail('Native document, version, rich snapshot or items changed; recompute the plan.');
        verifyLocalSnapshots([disk],'Saved source identity or bytes changed; recompute the plan.');
        for(const e of frozen){
            const p=checkedPosition(currentDoc,source,starts,e.offset);
            if(p.line!==e.position.line||p.character!==e.position.character)fail('Native position changed.');
        }
        if(currentDoc.version!==version||currentDoc.getText()!==source||currentDoc.isDirty!==false||currentDoc.isClosed!==false)
            fail('Native document changed during verification.');
        return true;
    };
    recheck(document,fragment,items);
    return Object.freeze({proof,recheck,sourceCandidateText:replay,editorCandidateFragment:proposal.editorHtml});
}
module.exports={planNativeLiteralSourceInsert};
