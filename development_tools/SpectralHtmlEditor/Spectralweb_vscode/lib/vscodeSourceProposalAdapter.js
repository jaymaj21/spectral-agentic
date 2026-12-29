'use strict';
// Read-only host adapter for a locally granted proposal session.
// Binds exact saved native source/companion, actual live rich snapshot and
// strict literal items. No file creation, editor changes, Save or review UI.
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {localPath,readLocalReviewSnapshot,verifyLocalSnapshots,dirtyInput}=require('./vscodeReviewInputs');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {validSnapshot}=require('./sipEditorAdapter');
const {projectSource}=require('./sourceProjection');
const {preflightForProposal,captureLocalInputBinding}=require('./vscodeReviewedLiteralPlan');
const {canonical}=require('./sipProtocol');
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const phys=p=>{const s=fs.statSync(p,{bigint:true});return s.dev+':'+s.ino;};
const safeFile=p=>{if(comparable(fs.realpathSync(p))!==comparable(p)||/^[\\/]{2}/.test(p))throw Error('Local named regular originals only.');};
const sameState=(a,b)=>a.documentIdentity===b.documentIdentity&&a.revision===b.revision&&a.sourceHash===b.sourceHash&&a.name===b.name;
const sameSnap=(a,b)=>a.epoch===b.epoch&&a.editorHtml===b.editorHtml&&a.plainText===b.plainText;
function dirtyAlias(vscode,refs){
    if(dirtyInput(vscode,refs))return true;const ids=new Set(refs.map(s=>phys(s.filename)));
    return (vscode.workspace.textDocuments||[]).some(d=>{if(!d.isDirty||d.uri?.scheme!=='file')return false;try{return ids.has(phys(localPath(d.uri)));}catch{return false;}});
}
function createReadOnlySourceProposalAdapter(vscode,provider,control,companionFor){
    if(typeof control?.adapter?.getState!=='function')throw Error('Local editor state adapter required.');
    const document=control.document,key=document.uri.toString();
    const getState=({signal})=>control.adapter.getState({signal});
    async function prepareProposal({expectedRevision,items,itemsSha256,signal}){
        if(signal?.aborted)throw Error('Source proposal session revoked.');
        const state=provider.stateByDocument.get(key),sourceText=document.getText(),version=document.version,eol=document.eol,generation=state?.refreshGeneration;
        let source,companion,before;
        const guard=()=>{
            const off=scope=>vscode.workspace.getConfiguration?.('files',scope)?.get('autoSave','off')==='off';
            if(signal?.aborted||!state||provider.stateByDocument.get(key)!==state||provider.sipControls.get(key)!==control||!control.current()||control.panel.visible===false||
                control.sessionKind!=='source-proposal'||provider.localLiteralAdoption||provider.commandServers.size||provider.legacyStarting||
                [...provider.sipControls.values()].some(c=>c!==control&&(c.session||c.listener))||provider.richSourceSaves.has(key)||
                state.refreshGeneration!==generation||!state.refreshReady||state.conflicted||state.combinedAdoptionUncertain||state.initialRefreshBlocked||state.initialProjectionRejected||
                state.sipSaveRequiresReview||state.pendingRefresh||control.refreshTask||state.plainText!==sourceText||state.editorHtml!==state.lastSavedEditorHtml||
                vscode.workspace.isTrusted!==true||!off(document.uri)||!off(document)||document.isDirty!==false||document.isClosed!==false||document.isUntitled===true||
                document.version!==version||document.eol!==eol||document.getText()!==sourceText)throw Error('Current clean source proposal binding not verified.');
            if(source&&companion){verifyLocalSnapshots([source,companion]);if(dirtyAlias(vscode,[source,companion]))throw Error('Dirty original or alias.');}
        };
        const capture=()=>control.enqueueEdit(async()=>{guard();const r=await control.bridge.snapshot(signal);if(!r.ok)throw Error('Live snapshot unavailable.');const s=validSnapshot(r.snapshot);guard();return s;});
        const checkRich=s=>{if(s.plainText!==projectSource(sourceText)||s.plainText!==state.cleanLivePlain||s.editorHtml!==state.cleanLiveHtml||(before&&!sameSnap(before,s)))throw Error('Independent rich draft or changed snapshot.');};
        try{
            guard();if(sha(canonical(items))!==itemsSha256)throw Error('Literal item digest mismatch.');
            const bindingState=await getState({signal});guard();if(bindingState.revision!==expectedRevision||bindingState.sourceHash!==sha(sourceText))throw Error('Revision changed.');
            const s=localPath(document.uri),h=localPath(companionFor(document.uri));safeFile(s);safeFile(h);if(phys(s)===phys(h))throw Error('Distinct originals required.');
            source=readLocalReviewSnapshot(s,'source');companion=readLocalReviewSnapshot(h,'html');guard();
            if(companion.sha256!==state.companionFingerprint||source.text.replace(/^\uFEFF/,'')!==sourceText)throw Error('Saved source or companion changed.');
            const inspection=inspectEditorHtml(companion.text,{sourceText:source.text,sourceByteHash:source.sha256});
            if(!inspection.projectionVerified||inspection.inventoryConfidence!=='bounded-balanced')throw Error('Canonical companion not verified.');
            before=await capture();checkRich(before);guard();
            const evidence=captureLocalInputBinding({source,companion,document,snapshot:before,generation});
            const planned=preflightForProposal(vscode,document,before.editorHtml,items);
            planned.plan.recheck(document,before.editorHtml,items);guard();checkRich(await capture());guard();
            const after=await getState({signal});guard();if(!sameState(after,bindingState)||after.revision!==expectedRevision)throw Error('Revision changed during pure preparation.');
            if(captureLocalInputBinding({source,companion,document,snapshot:before,generation})!==evidence)throw Error('Physical input binding changed.');
            const p=planned.plan.proof;return {...bindingState,itemsSha256,candidateSourceSha256:p.sourceCandidateFileSha256,editorCandidateSha256:p.editorCandidateSha256,
                proposedSourceBytesAdded:p.sourceBytesAdded,documentEol:p.eol,mappingMode:p.mappingMode,mode:planned.mode,inputBindingSha256:evidence};
        }catch(e){if(signal?.aborted)throw e;return {rejected:['BAD_TARGET','UNMAPPABLE_TARGET','SOURCE_CONFLICT','UNSUPPORTED_CONTENT','UNSAFE_CONTENT','LIMIT'].includes(e?.code)?e.code:'SOURCE_CONFLICT'};}
    }
    return Object.freeze({getState,prepareProposal});
}
module.exports={createReadOnlySourceProposalAdapter};
