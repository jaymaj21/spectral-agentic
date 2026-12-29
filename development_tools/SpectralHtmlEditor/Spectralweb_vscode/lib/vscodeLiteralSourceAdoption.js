'use strict';
// Local-only native source adoption. No remote listener, eval,
// replacement/deletion, Save As, text execution, WorkspaceEdit or auto save.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createHash}=require('node:crypto'),{performance}=require('node:perf_hooks');
const {fallbackMode,planReviewedLiteralMode,captureLocalInputBinding}=require('./vscodeReviewedLiteralPlan');
const {validateLocalLiteralSourceItems}=require('./sipLiteralSourcePreview');
const {localPath,readLocalReviewSnapshot,verifyLocalSnapshots,verifySnapshots,dirtyInput}=require('./vscodeReviewInputs');
const {readLocalAssetSnapshot,requireSameAsset}=require('./sipLocalAssetSnapshot');
const {readJson,MAX_FRAME_BYTES,canonical}=require('./sipProtocol');
const {inspectEditorHtml}=require('./semanticRichDiff');
const {validSnapshot}=require('./sipEditorAdapter');
const {projectSource}=require('./sourceProjection');
const {beginAppendEvidence}=require('./nativeAppendEvidence');
const {capture:captureNativeOrigins}=require('./nativeEditOrigins');
const {adoptTransaction}=require('./literalAdoptionTransaction');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const display=s=>JSON.stringify(String(s)).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,c=>c.split('').map(x=>'\\u'+x.charCodeAt(0).toString(16).padStart(4,'0')).join(''));
const same=(a,b)=>a.epoch===b.epoch&&a.editorHtml===b.editorHtml&&a.plainText===b.plainText;
const approval='Insert in unsaved editors';
const sha=s=>createHash('sha256').update(s,'utf8').digest('hex');
const sameBinding=(a,b)=>a&&b&&a.documentIdentity===b.documentIdentity&&a.name===b.name&&a.revision===b.revision&&a.sourceHash===b.sourceHash;
const hex=s=>typeof s==='string'&&s.length===64&&/^[0-9a-f]{64}$/.test(s);
function realFile(p){if(comparable(fs.realpathSync(p))!==comparable(p)||/^[\\/]{2}/.test(p))throw Error('Named local regular files only; aliases and symlinks are refused.');}
function phys(p){const s=fs.statSync(p,{bigint:true});return s.dev+':'+s.ino;}
function hasDirtyAlias(vscode,snaps,exclude){
    const docs=(vscode.workspace.textDocuments||[]).filter(d=>d!==exclude);
    if(dirtyInput({workspace:{textDocuments:docs}},snaps))return true;
    const ids=new Set(snaps.map(s=>phys(s.filename)));
    return docs.some(d=>{if(!d.isDirty||d.uri?.scheme!=='file')return false;try{return ids.has(phys(localPath(d.uri)));}catch{return false;}});
}
function recoverFiles(source,companion,items,plan,prepared){
    const directory=fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()),'spectral-literal-adoption-')),id=phys(directory),captured=[];
    const writes=[['original-source.txt',Buffer.from(source.text,'utf8')],['original-companion.html',Buffer.from(companion.text,'utf8')],
        ['insertion-items.json',items.bytes],['candidate-source.txt',Buffer.from((plan.proof.encoding==='utf8-bom'?'\uFEFF':'')+plan.sourceCandidateText,'utf8')],
        ['candidate-editor.fragment.txt',Buffer.from(prepared.editorHtml,'utf8')]];
    const verify=()=>{if(phys(directory)!==id||comparable(fs.realpathSync(directory))!==comparable(directory))throw Error('Recovery directory changed.');verifyLocalSnapshots(captured,'Recovery file identity or bytes changed.');};
    try{for(const [name,bytes] of writes){const f=path.join(directory,name);fs.writeFileSync(f,bytes,{flag:'wx',mode:0o600});if(!fs.readFileSync(f).equals(bytes))throw Error('Recovery write could not be verified.');captured.push(readLocalReviewSnapshot(f,name.endsWith('source.txt')?'source':'html'));}verify();}
    catch(e){throw Error('Recovery staging incomplete: '+directory+' ('+String(e.message)+')');}
    return {directory,verify};
}
async function runLocalLiteralAdoption(vscode,provider,companionFor,{incoming=null,targetControl=null}={}){
    if(provider.localLiteralAdoption)return vscode.window.showInformationMessage('A local source insertion review is already open.');
    const control=targetControl||[...provider.sipControls.values()].find(c=>c.panel.active&&c.current());
    if(!control||!control.panel.active||!control.current()||(incoming&&!targetControl))return vscode.window.showInformationMessage('Open the named Spectral rich view before reviewing literal source insertions.');
    const {document}=control,key=document.uri.toString(),state=provider.stateByDocument.get(key);
    const lease={};provider.localLiteralAdoption=lease;
    const generation=state?.refreshGeneration,sourceText=document.getText(),version=document.version,eol=document.eol;
    let source,companion,itemsCapture,itemsPath,items,recoveryItems,plan,transport,before,backupDirectory,recovery,mode='exact';
    const autosaveOff=()=>vscode.workspace.getConfiguration?.('files',document.uri)?.get('autoSave','off')==='off'&&
        vscode.workspace.getConfiguration?.('files',document)?.get('autoSave','off')==='off';
    const noCommands=()=>!provider.sipStarting&&!provider.legacyStarting&&!provider.commandServers.size&&
        ![...provider.sipControls.values()].some(c=>c.session||c.listener);
    const environment=()=>{
        if(provider.localLiteralAdoption!==lease||!state||!control.current()||control.panel.visible===false||
            provider.sipControls.get(key)!==control||document.uri.toString()!==key||provider.stateByDocument.get(key)!==state||typeof generation!=='string'||!generation||state.refreshGeneration!==generation||!state.refreshReady||state.conflicted||
            state.combinedAdoptionUncertain||state.initialRefreshBlocked||state.initialProjectionRejected||state.sipSaveRequiresReview||
            state.pendingRefresh||control.refreshTask||provider.richSourceSaves.has(key)||state.plainText!==sourceText||
            state.editorHtml!==state.lastSavedEditorHtml||vscode.workspace.isTrusted!==true||!autosaveOff()||!noCommands()||document.eol!==eol)
            throw Error('A clean synchronized named rich view, trusted local workspace, no active listener and Auto Save off are required.');
    };
    const checkFiles=(after=false)=>{
        environment();
        if(!source||!companion)throw Error('Original file capture missing.');
        verifyLocalSnapshots([source,companion]);recovery?.verify();
        const refs=[source,companion];
        if(itemsCapture){realFile(itemsPath);requireSameAsset(itemsCapture,readLocalAssetSnapshot(itemsPath,{maxBytes:MAX_FRAME_BYTES,label:'Asset'}),'Asset');refs.push({filename:itemsPath,canonical:comparable(itemsCapture.canonical)});}
        if(hasDirtyAlias(vscode,refs,after?document:null))throw Error('A selected file or alias has unsaved edits.');
    };
    const assertNativeBefore=()=>{
        environment();if(incoming){
            if(incoming.status!=='requires-local-approval'||!Number.isFinite(incoming.expiresAt)||performance.now()>=incoming.expiresAt||
                !incoming.binding||!hex(incoming.itemsSha256)||!hex(incoming.candidateSourceSha256)||!hex(incoming.editorCandidateSha256)||!hex(incoming.inputBindingSha256)||
                !['exact','scope','legacy'].includes(incoming.mode)||!Array.isArray(incoming.items)||sha(canonical(incoming.items))!==incoming.itemsSha256)
                throw Error('Incoming proposal expired or local proof is invalid. Start a fresh proposal session.');
            if(items&&sha(canonical(items))!==incoming.itemsSha256)throw Error('Incoming literal items changed.');
            if(source&&companion&&before&&captureLocalInputBinding({source,companion,document,snapshot:before,generation})!==incoming.inputBindingSha256)
                throw Error('Incoming proposal physical/native/rich binding changed.');
        }
        if(document.isClosed!==false||document.isDirty!==false||document.isUntitled===true||document.version!==version||document.getText()!==sourceText)
            throw Error('The native source changed; review again.');
        if(source&&companion)checkFiles();
        if(plan)plan.recheck(document,before.editorHtml,items);
    };
    const capture=async()=>{const r=await control.bridge.snapshot(control.signal);if(!r.ok)throw Error('Live rich snapshot unavailable.');return validSnapshot(r.snapshot);};
    const verifyRichBefore=s=>{
        if(s.plainText!==projectSource(sourceText)||s.plainText!==state.cleanLivePlain||s.editorHtml!==state.cleanLiveHtml||
            (before&&!same(before,s)))throw Error('The rich view has independent edits or changed after review. Save/review first.');
    };
    try{
        assertNativeBefore();
        const sourcePath=localPath(document.uri),companionPath=localPath(companionFor(document.uri));realFile(sourcePath);realFile(companionPath);
        if(phys(sourcePath)===phys(companionPath))throw Error('Source and companion must be distinct files.');
        source=readLocalReviewSnapshot(sourcePath,'source');companion=readLocalReviewSnapshot(companionPath,'html');
        if(companion.sha256!==state.companionFingerprint||source.text.replace(/^\uFEFF/,'')!==sourceText)throw Error('Saved source or canonical companion changed; reopen/review.');
        const inv=inspectEditorHtml(companion.text,{sourceText:source.text,sourceByteHash:source.sha256});
        if(!inv.projectionVerified||inv.inventoryConfidence!=='bounded-balanced')throw Error('The saved companion does not verify against its source.');
        verifySnapshots(vscode,[source,companion]);
        if(incoming&&!sameBinding(await control.adapter.getState({signal:control.signal}),incoming.binding))throw Error('Incoming proposal revision changed.');
        before=await control.enqueueEdit(async()=>{assertNativeBefore();const s=await capture();verifyRichBefore(s);assertNativeBefore();return s;});
        if(incoming){
            if(!sameBinding(await control.adapter.getState({signal:control.signal}),incoming.binding))throw Error('Incoming proposal revision changed.');
            assertNativeBefore();
            // The one-shot local handoff contains only bounded typed items,
            // never a path or token. Canonical JSON is retained for recovery.
            recoveryItems={bytes:Buffer.from(canonical(incoming.items),'utf8')};items=readJson(recoveryItems.bytes);
        }else{
            const selected=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,filters:{JSON:['json']},openLabel:'Choose literal source insertion JSON'});
            if(selected===undefined||selected.length===0)return;
            if(!Array.isArray(selected)||selected.length!==1)throw Error('Select exactly one JSON file.');
            itemsPath=localPath(selected[0]);realFile(itemsPath);
            if([source.filename,companion.filename].some(p=>phys(p)===phys(itemsPath)))throw Error('The insertion JSON must be separate from both originals.');
            itemsCapture=readLocalAssetSnapshot(itemsPath,{maxBytes:MAX_FRAME_BYTES,label:'Asset'});
            recoveryItems=itemsCapture;items=readJson(itemsCapture.bytes);
        }
        if(!Array.isArray(items)||items.length<1||items.length>16)throw Error('Live insertion review supports 1–16 literal items; use isolated review for larger proposals.');
        validateLocalLiteralSourceItems(sourceText,items,document.eol===vscode.EndOfLine.CRLF?'\r\n':document.eol===vscode.EndOfLine.LF?'\n':null);
        assertNativeBefore();
        await control.enqueueEdit(async()=>{assertNativeBefore();verifyRichBefore(await capture());assertNativeBefore();});
        const compute=()=>{const computed=planReviewedLiteralMode(vscode,document,before.editorHtml,items,mode);plan=computed.plan;transport=computed.transport;};
        try{compute();}catch(error){
            // Never quietly fall back on malformed JSON or targets.
            const fallback=fallbackMode(error);if(!fallback)throw error;
            const needLegacy=fallback==='legacy';
            if(incoming&&fallback!==incoming.mode)throw Error('Incoming proposal review mode no longer matches preparation.');
            plan=undefined;transport=undefined;assertNativeBefore();
            const offer=needLegacy?{label:'Review unique legacy source positions',description:'Strict compatibility proof; same-line scope extension only',detail:'Exact native source stays authoritative; no hidden whitespace guessing. Full live prepared serialization must match exactly.'}:
                {label:'Review same-line source scope extension',description:'Exact raw source; preserve existing tags and styling',detail:'Extend only known source-line or non-atomic formatting own-tag scopes. No newline or annotation payload changes.'};
            const selectedMode=await vscode.window.showQuickPick([offer],{title:'A more specific local source proof is required',placeHolder:'Choose explicitly or cancel to keep the current editor unchanged',canPickMany:false});
            if(selectedMode===undefined)return;
            if(selectedMode!==offer)throw Error('Unrecognized local compatibility selection.');
            mode=needLegacy?'legacy':'scope';assertNativeBefore();
            await control.enqueueEdit(async()=>{assertNativeBefore();verifyRichBefore(await capture());assertNativeBefore();});compute();
        }
        if(plan.editorCandidateFragment!==transport.proposal.editorHtml||plan.sourceCandidateText!==transport.proposal.sourceText||
            plan.proof.sourceBytesAdded>4096)throw Error('The exact live proposal exceeds the bounded review or independent proof; use isolated review.');
        if(incoming&&(mode!==incoming.mode||plan.proof.mappingMode!==incoming.mappingMode||plan.proof.eol!==incoming.documentEol||
            plan.proof.sourceCandidateFileSha256!==incoming.candidateSourceSha256||plan.proof.editorCandidateSha256!==incoming.editorCandidateSha256||
            plan.proof.sourceBytesAdded!==incoming.proposedSourceBytesAdded))throw Error('Incoming proposal candidate no longer matches the staged proof.');
        const detail=[
            ...(incoming?['Incoming staged proposal: '+display(incoming.proposalId)+'. No remote mutation; local approval is required.']:[]),
            'Source: '+display(sourcePath), 'Saved source SHA-256: '+source.sha256,'Proposed source SHA-256: '+plan.proof.sourceCandidateFileSha256,
            'Verified original rich identities: '+transport.identityCount+'; code additions: '+plan.proof.sourceBytesAdded+' UTF-8 bytes.',
            'Mapping: '+plan.proof.mappingMode+'; mode: '+mode+'.',
            ...(mode==='exact'?[]:['Existing same-line source/formatting scopes extended (original tags preserved): '+(transport.scopeExpansions.map(x=>x.kind+(x.id?' '+display(x.id):' ordinal '+x.originalOrdinal)).join(', ')||'none')+'. Exact prepared serialization required.']),
            'All literal insertions (original coordinates; text shown JSON-escaped):',
            ...transport.proposal.plans.map(p=>(p.ordinal+1)+'. '+p.anchor.line+'.'+p.anchor.column+' '+p.anchor.affinity+' '+display(p.text)),
            'Nothing will be saved automatically. Both original files remain, and a separate recovery snapshot is created before any edit. Review explanations after changing the source; then explicitly save from rich editor. The native edit is undoable.'
        ].join('\n');
        if(detail.length>12000)throw Error('The complete literal review does not fit the modal; use isolated review.');
        assertNativeBefore();
        const choice=await vscode.window.showWarningMessage('Insert this exact reviewed literal source into both unsaved editors?',{modal:true,detail},approval);
        if(choice!==approval)return;
        assertNativeBefore();
        return await control.enqueueEdit(async()=>{
            assertNativeBefore();verifyRichBefore(await capture());assertNativeBefore();
            const target=await vscode.window.showTextDocument(document,{preview:false,viewColumn:vscode.ViewColumn?.Beside,preserveFocus:true});
            if(!target||target.document!==document)throw Error('The named native source editor is unavailable.');
            assertNativeBefore();verifyRichBefore(await capture());assertNativeBefore();
            const result=await adoptTransaction({vscode,document,target,bridge:control.bridge,signal:control.signal,generation,before,plan,transport,
                expectedProjection:projectSource(plan.sourceCandidateText),checkBefore:assertNativeBefore,checkAfter:()=>checkFiles(true),approvedLegacy:mode==='legacy',
                beforeNative:prepared=>{recovery=recoverFiles(source,companion,recoveryItems,plan,prepared);backupDirectory=recovery.directory;},
                markApplying:s=>provider.applyingEdit.set(key,s),unmarkApplying:()=>provider.applyingEdit.delete(key),
                accept:({after,nextGeneration,version:newVersion})=>{
                    const candidate=plan.sourceCandidateText;
                    Object.assign(state,{plainText:candidate,editorHtml:after.editorHtml,refreshGeneration:nextGeneration,sipEpoch:after.epoch,
                        appendEvidence:beginAppendEvidence(candidate,newVersion),nativeOrigins:captureNativeOrigins(candidate,newVersion),conflicted:false,
                        combinedAdoptionUncertain:false,sipSaveRequiresReview:true,autoRefreshedSource:candidate});
                    provider.sourceSaveWarnings.delete(document);
                },
                onUncertain:async()=>{
                    if(provider.stateByDocument.get(key)===state)Object.assign(state,{conflicted:true,combinedAdoptionUncertain:true,sipSaveRequiresReview:true});
                    // Never overwrite or auto-undo a partial native edit.
                    let observed='';if(control.current()&&control.panel.visible!==false){try{const s=await capture();const uri=await provider.preserveRefreshDraft(document,state,s);observed=' Latest observed rich draft preserved: '+display(uri.fsPath)+'.';}catch{observed=' Keep the rich tab open to retain any unconfirmed draft.';}}
                    try{vscode.window.showWarningMessage('Literal insertion only partially confirmed. Neither original file was saved by Spectral. Inspect both editors and use native Undo if appropriate. Recovery: '+display(backupDirectory)+'.'+observed);}catch{};
                }});
            if(result.status!=='verified-unsaved-editors')return {...result,recoveryDirectory:backupDirectory};
            try{void Promise.resolve(control.panel.webview.postMessage({type:'literalSourceAdopted',generation:result.nextGeneration})).catch(()=>{});}catch{}
            try{vscode.window.showInformationMessage('Literal source inserted in both unsaved editors. Saved source and canonical companion are unchanged. Review, then explicitly save from the rich editor. Recovery: '+display(backupDirectory));}catch{}
            return {...result,recoveryDirectory:backupDirectory};
        });
    }catch(error){
        const detail=String(error?.message||'Unable to verify the local insertion.').replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,' ').slice(0,900);
        vscode.window.showWarningMessage('Spectral literal insertion refused: '+detail+'. Neither original file was saved by Spectral.'+(backupDirectory?' Recovery: '+display(backupDirectory):''));
    }finally{if(provider.localLiteralAdoption===lease)provider.localLiteralAdoption=undefined;}
}
module.exports={runLocalLiteralAdoption};
