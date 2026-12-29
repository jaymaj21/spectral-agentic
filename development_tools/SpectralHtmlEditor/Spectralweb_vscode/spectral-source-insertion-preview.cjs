#!/usr/bin/env node
'use strict';
// Local read-only proposal. Never opens a listener, modifies source or
// companion, executes code, or creates an output path.
const {createHash}=require('node:crypto');
const path=require('node:path');
const {readLocalReviewSnapshot,verifyLocalSnapshots,localPath}=require('./lib/vscodeReviewInputs');
const {readLocalAssetSnapshot,requireSameAsset}=require('./lib/sipLocalAssetSnapshot');
const {readJson,MAX_FRAME_BYTES}=require('./lib/sipProtocol');
const {extractEditorInnerHtml}=require('./lib/spectralwebCore');
const {inspectEditorHtml}=require('./lib/semanticRichDiff');
const {previewLiteralSourceBatch,previewLegacyLiteralSourceBatch,undoLiteralSourcePreview}=require('./lib/sipLiteralSourcePreview');
const {renderSourceInsertionPreviewPage}=require('./lib/sourceInsertionPreviewPage');
const MAX_OUTPUT=24*1024*1024;
const sha=b=>createHash('sha256').update(b).digest('hex');
const usage='Usage: node spectral-source-insertion-preview.cjs --source FILE --companion FILE --items INSERTIONS.json [--legacy] [--document-eol lf|crlf|cr] [--candidate|--complete-candidate|--page|--impact-page|--impact-audit]\nRead-only source proposal; strict JSON array of source insertion items. Default reports exact offsets/hashes. --candidate includes exact UTF-8 source file bytes (base64) and inert editor fragment, NOT committed companion. --complete-candidate verifies exact native companion envelope and returns full candidate source/companion bytes as base64 (not saved, existing active markup not sanitized). --impact-page adds full-companion verified explanation context impact to a static review. --impact-audit returns complete ordered context evidence as inert JSON. --page emits a static inert review as HTML to stdout (no candidate markup or executable content). No writes or remote insert. Exit 0 verified proposal, 1 refused, 2 invalid input.';
class InputError extends Error{}
function parseArgs(argv){
    if(argv.length===1&&['--help','-h'].includes(argv[0]))return {help:true};
    const o={};for(let i=0;i<argv.length;i++){
        const flag=argv[i];if(!['--source','--companion','--items','--legacy','--document-eol','--candidate','--complete-candidate','--page','--impact-page','--impact-audit'].includes(flag)||Object.hasOwn(o,flag))
            throw new InputError('Unknown or duplicate argument.');
        if(['--legacy','--candidate','--complete-candidate','--page','--impact-page','--impact-audit'].includes(flag)){o[flag]=true;continue;}
        const v=argv[++i];if(typeof v!=='string'||!v.length||v.startsWith('-'))throw new InputError('Missing required option value.');
        o[flag]=v;
    }
    if(['--page','--candidate','--complete-candidate','--impact-page','--impact-audit'].filter(f=>o[f]).length>1)throw new InputError('Output modes --page, --candidate, --complete-candidate, --impact-page and --impact-audit are mutually exclusive.');
    if(!o['--source']||!o['--companion']||!o['--items'])throw new InputError('Explicit source, companion and items paths required.');
    if(o['--document-eol']&&!['lf','crlf','cr'].includes(o['--document-eol']))throw new InputError('Document EOL must be lf, crlf or cr.');
    return o;
}
function captureLocalProposal(o){
    let s,h,r,items;
    try{
        s=readLocalReviewSnapshot(o['--source'],'source');h=readLocalReviewSnapshot(o['--companion'],'html');
        r=readLocalAssetSnapshot(o['--items'],{maxBytes:MAX_FRAME_BYTES,label:'Asset'});
        if([s.canonical,h.canonical,r.canonical].some(p=>/^[\\/]{2}/.test(p))||new Set([s.canonical,h.canonical,r.canonical]).size!==3||
            new Set([s.identity,h.identity,r.identity]).size!==3)
            throw Error('Distinct local inputs required.');
        items=readJson(r.bytes);if(!Array.isArray(items)||items.length<1||items.length>128)throw Error('Bounded insertion array required.');
    }catch(_){throw new InputError('Unable to verify distinct local UTF-8 files and strict bounded insertion JSON.');}
    const bom=s.text.startsWith('\uFEFF'),source=bom?s.text.slice(1):s.text,fragment=extractEditorInnerHtml(h.text);
    if(fragment===null)throw new InputError('Verified editor fragment missing.');
    // Confirm the complete read-only companion inspection agrees with
    // the exact supplied source file (including its physical UTF8 BOM).
    const inv=inspectEditorHtml(h.text,{sourceText:s.text,sourceByteHash:s.sha256});
    if(!inv.projectionVerified||inv.inventoryConfidence!=='bounded-balanced')throw new InputError('Source and companion projection or bounded inventory is not verified.');
    const documentEol={lf:'\n',crlf:'\r\n',cr:'\r'}[o['--document-eol']];
    const preview=o['--legacy']?previewLegacyLiteralSourceBatch:previewLiteralSourceBatch;
    const p=preview(source,fragment,items,{documentEol});
    const inverse=undoLiteralSourcePreview(p.sourceText,p.editorHtml,p);
    if(inverse.sourceText!==source||inverse.editorHtml!==fragment)throw new InputError('Inverse verification failed.');
    const bytes=Buffer.from((bom?'\uFEFF':'')+p.sourceText,'utf8');
    const result={format:'spectral-literal-source-preview-v1',status:'verified-preview',sourceEncoding:bom?'utf8-bom':'utf8',
        sourceBeforeFileSha256:s.sha256,sourceCandidateFileSha256:sha(bytes),companionBeforeFileSha256:h.sha256,
        sourceBeforeBytes:s.bytes,sourceCandidateBytes:bytes.length,sourceBytesAdded:p.sourceBytesAdded,editorBeforeSha256:p.editorBeforeSha256,editorAfterSha256:p.editorAfterSha256,
        editorRawBeforeSha256:p.editorRawBeforeSha256,editorRawAfterSha256:p.editorRawAfterSha256,mappingMode:p.mappingMode,
        rawProjectionExact:p.rawProjectionExact,rawEditorSpliceExact:p.rawEditorSpliceExact,normalizedProjectionVerified:p.normalizedProjectionVerified,
        richInventoryPreserved:p.richInventoryPreserved,inverseVerified:true,
        insertions:p.plans.map(x=>({ordinal:x.ordinal,line:x.anchor.line,column:x.anchor.column,affinity:x.anchor.affinity,sourceUtf16Offset:x.sourceOffset,
            sourceByteOffset:x.anchor.byteOffset,fileByteOffset:x.anchor.byteOffset+(bom?3:0),rawEditorUtf16Offset:x.rawEditorOffset,
            editorHtmlUtf16Offset:x.htmlOffset,insertedText:x.text,insertedBytes:Buffer.byteLength(x.text,'utf8')})),
        notice:'Verified read-only proposal, not a committed companion or remote source insertion.'};
    if(bytes.length-s.bytes!==p.sourceBytesAdded)throw new InputError('Exact physical byte addition mismatch.');
    if(o['--candidate'])result.candidate={sourceFileBase64:bytes.toString('base64'),editorFragment:p.editorHtml};
    let impact=null,audit=null;
    if(o['--complete-candidate']||o['--impact-page']||o['--impact-audit']){
        const {assembleLiteralSourceCompanion}=require('./lib/literalSourceCompanionCandidate');
        const full=assembleLiteralSourceCompanion(s.text,h.text,p,{includeAllImpact:o['--impact-audit']===true});
        if(full.sourceSha256!==result.sourceCandidateFileSha256||full.proof.editorAfterSha256!==result.editorAfterSha256)
            throw new InputError('Complete companion candidate digest differs from literal proposal.');
        if(o['--impact-page'])impact={...full.annotationContext,...full.impactRows,proof:full.proof,companionSha256:full.companionSha256};
        else if(o['--impact-audit'])audit=require('./lib/literalAnnotationImpactAudit').buildLiteralImpactAudit(full,result,r.sha256);
        else result.completeCandidate={format:full.format,status:full.status,sourceFileBase64:bytes.toString('base64'),
            companionFileBase64:Buffer.from(full.companionHtml,'utf8').toString('base64'),companionFileSha256:full.companionSha256,
            companionFileBytes:full.companionBytes,itemsFileSha256:r.sha256,proof:full.proof,annotationContext:full.annotationContext,notice:full.notice};
    }
    const output=o['--page']||o['--impact-page']?renderSourceInsertionPreviewPage(result,source,p.sourceText,r,null,impact):JSON.stringify(audit??result);
    if(Buffer.byteLength(output,'utf8')>MAX_OUTPUT)throw new InputError('Preview output exceeds local budget.');
    const verify=()=>{
        try{verifyLocalSnapshots([s,h]);requireSameAsset(r,readLocalAssetSnapshot(o['--items'],{maxBytes:MAX_FRAME_BYTES,label:'Asset'}),'Asset');}
        catch(_){throw new InputError('A selected input changed; rerun with fresh originals.');}
    };
    verify();
    // Local native readiness is a separate explicit host-only review. It
    // reuses this capture's exact inputs and never changes the CLI page/JSON.
    const withNativeReadiness=(vscode,doc)=>{
        if(o['--page']!==true||o['--candidate'])throw new InputError('Native readiness requires the static page.');
        verify();
        const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
        if(vscode.workspace.isTrusted!==true||!doc||doc.isClosed!==false||doc.isDirty!==false||doc.isUntitled===true||
            !Number.isSafeInteger(doc.version)||doc.version<1||comparable(localPath(doc.uri))!==comparable(s.filename))
            throw new InputError('Native source identity or clean document state not verified.');
        const version=doc.version,originalText=doc.getText(),eol=doc.eol,uri=doc.uri.toString();
        const nativeEol=eol===vscode.EndOfLine?.LF?'lf':eol===vscode.EndOfLine?.CRLF?'crlf':'unsupported';
        if(typeof originalText!=='string')throw new InputError('Native source text unavailable.');
        let nativePlan,readiness;
        try{
            const {planNativeLiteralSourceInsert}=require('./lib/vscodeLiteralSourcePlan');
            nativePlan=planNativeLiteralSourceInsert(vscode,doc,fragment,items,{allowLegacy:o['--legacy']===true});
            const proof=nativePlan.proof;
            if(proof.sourceBeforeFileSha256!==result.sourceBeforeFileSha256||proof.editorBeforeSha256!==result.editorBeforeSha256)
                throw new InputError('Native source/companion evidence changed during planning.');
            if(proof.sourceCandidateFileSha256!==result.sourceCandidateFileSha256||proof.editorCandidateSha256!==result.editorAfterSha256){
                readiness={status:'refused',reason:'Native document EOL produces a different candidate. Choose the confirmed native EOL and recompute.',version,eol:nativeEol};
                nativePlan=null;
            }else readiness={status:'verified-native-plan',version,eol:nativeEol,edits:proof.edits.map(e=>({line:e.position.line,character:e.position.character,fileByteOffset:e.fileByteOffset,insertedBytes:e.insertedBytes,itemCount:e.items.length}))};
        }catch(e){
            const reasons={
                'Saved UTF-8 source and native text/EOL differ; mixed/CR-only or normalized source refused.':'Native buffer text or EOL does not exactly match saved UTF-8 source.',
                'Proposed insertion cannot preserve the native document EOL.':'Literal insertion has an incompatible native EOL.',
                'Inserted EOL cannot be represented exactly in native buffer.':'Literal insertion has an incompatible native EOL.',
                'Unsupported native document EOL.':'Native document EOL is unsupported.',
                'Native position/offset roundtrip does not match exact source.':'Native coordinate roundtrip differs from the exact source boundary.'
            };
            const reason=e?.code==='NATIVE_SOURCE_PLAN_REFUSED'&&reasons[e.message];
            if(!reason)throw e;
            readiness={status:'refused',reason,version,eol:nativeEol};nativePlan=null;
        }
        const verifyNative=()=>{
            verify();
            if(vscode.workspace.isTrusted!==true||doc.isDirty!==false||doc.isClosed!==false||doc.version!==version||
                doc.uri.toString()!==uri||doc.getText()!==originalText||doc.eol!==eol)
                throw new InputError('Native source changed during readiness review. Rerun with fresh originals.');
            if(nativePlan)nativePlan.recheck(doc,fragment,items);
        };
        verifyNative();
        const page=renderSourceInsertionPreviewPage(result,source,p.sourceText,r,readiness);
        if(Buffer.byteLength(page,'utf8')>MAX_OUTPUT)throw new InputError('Preview output exceeds local budget.');
        verifyNative();
        return {output:page,verify:verifyNative};
    };
    const inputBindingSha256=sha(JSON.stringify([s,h,r].map(x=>({canonical:x.canonical,identity:x.identity,sha256:x.sha256}))));
    return {output,verify,withNativeReadiness,inputBindingSha256};
}
function previewLocal(o){
    return captureLocalProposal(o).output;
}
function main(argv=process.argv.slice(2)){
    try{const o=parseArgs(argv);if(o.help){console.log(usage);return 0;}console.log(previewLocal(o));return 0;}
    catch(e){
        // OS failures and arbitrary payload/path text are never reflected.
        const known=['BAD_TARGET','UNMAPPABLE_TARGET','UNSUPPORTED_CONTENT','SOURCE_CONFLICT','UNSAFE_CONTENT','LIMIT','UNVERIFIED_COMPANION_ENVELOPE','COMPANION_ROUNDTRIP_FAILED','COMPANION_INVENTORY_CHANGED','IMPACT_AUDIT_UNVERIFIED'];
        if(known.includes(e?.code)){console.error('Spectral source preview refused ('+e.code+'); no files written.');return 1;}
        console.error('Spectral source preview: '+(e instanceof InputError?e.message:'Unable to prove the selected local input.')+' No files written.\n'+usage);return 2;
    }
}
if(require.main===module)process.exitCode=main();
module.exports={parseArgs,previewLocal,captureLocalProposal,main};
