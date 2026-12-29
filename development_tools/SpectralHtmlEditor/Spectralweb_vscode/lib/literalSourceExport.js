'use strict';
// Explicit new-only isolated export. No live editor, canonical save, Git
// checkout changes, arbitrary evaluator or implicit write from a preview.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {captureLocalProposal}=require('../spectral-source-insertion-preview.cjs');
const {destination,writeReviewedPair}=require('./semanticMergeExport');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const receiptName='spectral-source-insertion-receipt.json';
const hash=x=>createHash('sha256').update(x).digest('hex');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const physical=s=>[s.dev,s.ino].map(String).join(':');
function regularLocal(p){
    if(typeof p!=='string'||!p.length||/^[\\/]{2}/.test(p)||/[\x00-\x1f]/.test(p))throw Error('Named local input required.');
    const file=path.resolve(p),canonical=fs.realpathSync(file),s=fs.lstatSync(file,{bigint:true});
    if(!s.isFile()||comparable(file)!==comparable(canonical)||/^[\\/]{2}/.test(canonical))throw Error('Input must be a regular local file; aliases/symlinks refused.');
    return {file,canonical:comparable(canonical),physical:physical(s)};
}
function contains(root,child){
    const r=path.relative(comparable(root),comparable(child));
    return r===''||(!path.isAbsolute(r)&&r!=='..'&&!r.startsWith('..'+path.sep));
}
function exists(p){
    try{fs.lstatSync(p);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}
}
function gitMarker(p){
    // A reserved, demonstrably empty .git directory is not a worktree.
    // All nonempty directories, files, symlinks and inaccessible markers
    // still refuse. This also handles protected empty cloud placeholders.
    let st;try{st=fs.lstatSync(p);}catch(e){if(e.code==='ENOENT')return false;throw e;}
    if(!st.isDirectory())return true;
    const dir=fs.opendirSync(p);try{return dir.readSync()!==null;}finally{dir.closeSync();}
}
function repositoryAncestor(directory){
    // Local markers only; do not run Git, follow refs, access remotes or
    // scan repository contents. Include linked worktree/admin/bare markers.
    for(let dir=path.resolve(directory);;dir=path.dirname(dir)){
        if(path.basename(dir).toLowerCase()==='.git'||gitMarker(path.join(dir,'.git'))||
            (exists(path.join(dir,'HEAD'))&&((exists(path.join(dir,'objects'))&&exists(path.join(dir,'refs')))||
                (exists(path.join(dir,'commondir'))&&exists(path.join(dir,'gitdir'))))))return dir;
        if(path.dirname(dir)===dir)return null;
    }
}
function guardLocalExportLocations(inputPaths,dst,outputDir,approvalPath){
    const selected=inputPaths.map(regularLocal);
    if(new Set(selected.map(v=>v.canonical)).size!==selected.length||new Set(selected.map(v=>v.physical)).size!==selected.length)
        throw Error(selected.length===3?'Three distinct input files required; aliases/hardlinks refused.':'Distinct input files required; aliases/hardlinks refused.');
    const parent=path.dirname(path.resolve(outputDir));
    if(comparable(parent)!==comparable(dst.parent)||comparable(fs.realpathSync(parent))!==comparable(parent)||
        !fs.lstatSync(parent).isDirectory())
        throw Error('Choose an existing real local output parent, not an alias.');
    if(selected.some(v=>contains(path.dirname(v.file),dst.directory))||
        repositoryAncestor(parent)||path.resolve(dst.directory).split(path.sep).some(x=>x.toLowerCase()==='.git'))
        throw Error('Choose a NEW isolated output directory outside all selected input folders and Git repositories.');
    if(approvalPath){
        const a=regularLocal(approvalPath);
        if(selected.some(v=>v.canonical===a.canonical||v.physical===a.physical)||contains(dst.directory,a.file))
            throw Error('Approval file must be distinct from inputs and outside the new output folder.');
    }
    return selected;
}
function guardLocations(options,dst){return guardLocalExportLocations([options.source,options.companion,options.items],dst,options.outputDir,options.approvalPath);}
function exactBase64(b64,expectedSha,expectedBytes){
    if(typeof b64!=='string')throw Error('Complete candidate byte data missing.');
    const bytes=Buffer.from(b64,'base64');
    if(bytes.toString('base64')!==b64||hash(bytes)!==expectedSha||bytes.length!==expectedBytes)
        throw Error('Complete candidate byte evidence differs.');
    return bytes;
}
function prepareLiteralExport(options,{verifyAdditional=null}={}){
    if(!options||typeof options.source!=='string'||typeof options.outputDir!=='string'||
        (options.legacy!==undefined&&typeof options.legacy!=='boolean')||
        (options.documentEol!==undefined&&!['lf','crlf','cr'].includes(options.documentEol)))
        throw Error('Explicit local source, companion, items and new output directory required.');
    const name=path.basename(path.resolve(options.source)),dst=destination(options.outputDir,name);
    if([dst.sourceName,dst.companionName].some(n=>n.toLowerCase()===receiptName))
        throw Error('Source name conflicts with the fixed publication receipt.');
    const initial=guardLocations(options,dst);
    const cap=captureLocalProposal({'--source':initial[0].file,'--companion':initial[1].file,'--items':initial[2].file,
        '--legacy':options.legacy===true,'--document-eol':options.documentEol,'--complete-candidate':true});
    const p=JSON.parse(cap.output),c=p.completeCandidate;
    if(c?.status!=='verified-complete-candidate'||c.proof.notSaved!==true||c.proof.fullCompanionInverseVerified!==true)
        throw Error('Verified complete companion candidate required.');
    const source=exactBase64(c.sourceFileBase64,p.sourceCandidateFileSha256,p.sourceCandidateBytes),
        companion=exactBase64(c.companionFileBase64,c.companionFileSha256,c.companionFileBytes);
    const env=splitEnvelope(companion.toString('utf8'),source.toString('utf8'));
    if(env.metadata.sourceFileName!==name)
        throw Error('Original companion sourceFileName must exactly match the selected source basename.');
    const proofDigest=hash(JSON.stringify({proof:c.proof,contexts:c.annotationContext,insertions:p.insertions,itemsSha256:c.itemsFileSha256}));
    const approvalTemplate={format:'spectral-literal-source-export-approval-v1',inputBindingSha256:cap.inputBindingSha256,
        originalSourceSha256:p.sourceBeforeFileSha256,originalCompanionSha256:p.companionBeforeFileSha256,itemsFileSha256:c.itemsFileSha256,
        mappingMode:p.mappingMode,allowLegacy:options.legacy===true,documentEol:options.documentEol??null,proofSha256:proofDigest,
        sourceSha256:p.sourceCandidateFileSha256,companionSha256:c.companionFileSha256,sourceBytes:source.length,companionBytes:companion.length,
        directory:dst.directory,sourceName:dst.sourceName,companionName:dst.companionName,parentIdentitySha256:hash(dst.parentIdentity),approved:false};
    const recheckInputs=()=>{
        const now=guardLocations(options,dst);
        if(now.some((v,i)=>v.physical!==initial[i].physical||v.canonical!==initial[i].canonical))
            throw Error('Original input identity changed after review.');
        cap.verify();
        if(verifyAdditional)verifyAdditional();
    };
    recheckInputs();
    const prepared={dst,approvalTemplate,source,companion,sourceBytes:source.length,companionBytes:companion.length,recheckInputs,receiptName,
        makeReceipt:approval=>({format:'spectral-literal-source-export-receipt-v1',approval,
            sourceBytes:source.length,companionBytes:companion.length,proof:c.proof,annotationContext:c.annotationContext,
            status:'complete',notice:'New isolated snapshot only. Original active markup/metadata including save provenance retained, not sanitized. No canonical save or native edit. Review before opening.'})};
    return {prepared,proof:c.proof,annotationContext:c.annotationContext,insertionCount:p.insertions.length,
        // Bounded, explicit preview only for native approval; exact inputs
        // and full additions remain bound by the proof and items digest.
        insertionPreview:p.insertions.slice(0,3).map(x=>({line:x.line,column:x.column,bytes:x.insertedBytes,
            text:Array.from(x.insertedText).slice(0,120).join(''),clipped:Array.from(x.insertedText).length>120}))};
}
function previewLiteralExport(options,approval,extra){
    const {prepared,proof,annotationContext}=prepareLiteralExport(options,extra);
    if(approval!==undefined)return writeReviewedPair(prepared,approval);
    return {status:'approval-required',approvalTemplate:prepared.approvalTemplate,proof,annotationContext,
        notice:'No files written. Review the exact complete-candidate and context evidence, then explicitly approve these bound new-only output bytes and destination.'};
}
module.exports={prepareLiteralExport,previewLiteralExport,guardLocations,guardLocalExportLocations};
