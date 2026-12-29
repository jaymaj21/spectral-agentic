'use strict';
// Local-user invoked native preview only. No export, audit write, arbitrary
// paths, remote execution or command URI. Original pinned history/identity
// and exact ordered inner choices stay in host-owned state.
const {randomBytes,createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {previewRelocationExport}=require('./relocatedHistoricalMergeExport');
const {reviewRelocatedHistoricalMerge}=require('./relocatedHistoricalMergeReview');
const {renderReviewHtml}=require('./semanticReviewPage');
const {branchOverview,sourceDifferences,outputOverview,mergeNavigationOffset,checkedChoices}=require('./vscodeMergeReview');
const {readInWorker,historyInput,readOnlyNavigation,verifyHistoryCapture,createHistoricalSourceRegistry,pickHistoryArgs}=require('./vscodeHistoricalSource');
const {MAX_HTML,exact,localPath}=require('./vscodeReviewInputs');
const sides=['base','left','right'];
const hash=x=>createHash('sha256').update(x,'utf8').digest('hex');
function createRelocatedHistoricalMergeController(vscode,context,registry=createHistoricalSourceRegistry(vscode,context)){
    function panelFor(capture,{allowExport=false}={}){
        if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,sides))throw Error('Trusted pinned Git history required.');
        let result=reviewRelocatedHistoricalMerge(capture),revision=1,disposed=false,busy=false,stale=false,pending=null,exported=null;
        const session=randomBytes(16).toString('hex'),digest=result.history.evidenceSha256,binding=result.history.bindingSha256;
        const input=historyInput(capture,sides),overview=branchOverview(input),sourceDiffs=sourceDifferences(input);
        const render=(r,rev,request=null,completed=null)=>{
            // Identity-only stage needs no code/annotation previews at all.
            const webview={session,revision:rev,previewOnly:!allowExport,...(allowExport?{relocationExportOnly:true}:{}),...(r.review?{branches:overview,sourceDiffs,output:outputOverview(r.review),exported:completed}:{})};
            const shown=request?{...r,status:'approval-required',approvalTemplate:request.approval}:r;
            const html=renderReviewHtml(shown,{webview});
            if(Buffer.byteLength(html,'utf8')>MAX_HTML)throw Error('Relocation review exceeds display budget.');
            return html;
        };
        const first=render(result,revision);
        if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,sides,digest))throw Error('Pinned history changed while preparing relocation preview.');
        const panel=vscode.window.createWebviewPanel('spectralweb.relocatedHistoricalMergeReview','Spectral Native Identity Merge Preview',vscode.ViewColumn.Beside,
            {enableScripts:true,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:true});
        let selection;try{selection=registry.captureEntries(capture,sides,session);}catch(e){panel.dispose();throw e;}
        const {selected,release}=selection;
        let messageSub,disposeSub,showSub;
        const close=()=>{disposed=true;release();messageSub?.dispose();showSub?.dispose();disposeSub?.dispose();};
        const invalidate=()=>{
            if(disposed||stale)return;stale=true;revision++;release();
            panel.webview.html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body><h1>Relocation preview unavailable</h1><p>Captured history or workspace trust changed. Close and reopen. Nothing was written.</p></body></html>';
        };
        const check=()=>{if(disposed||stale)return false;if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,sides,digest)){invalidate();return false;}return true;};
        const reply=(type,message)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type,session,revision,message})).catch(()=>{});};
        const transition=manifest=>{
            const next=reviewRelocatedHistoricalMerge(capture,manifest);
            if(next.history.bindingSha256!==binding||next.history.evidenceSha256!==digest||!check())return;
            const page=render(next,revision+1);if(!check())return;
            result=next;pending=null;exported=null;revision++;panel.webview.html=page;
        };
        async function prepareExport(){
            if(!allowExport||result.status!=='verified-combined-preview'||!check())return;
            const picked=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,
                title:'Spectral Relocation Merge: choose existing parent OUTSIDE repository for NEW reviewed output',openLabel:'Choose outside export parent'});
            if(!picked?.length){reply('mergeReviewReset','Relocation export cancelled; no files written.');return;}
            if(picked.length!==1)throw Error('Select exactly one outside-repository parent.');
            const parent=localPath(picked[0]);if(!fs.statSync(parent).isDirectory())throw Error('Choose an existing local parent.');
            if(!check())return;
            const directory=path.join(parent,'Spectral-relocated-merge-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(4).toString('hex'));
            const name=result.normalization.targetName,candidate=previewRelocationExport(capture,result.choicesTemplate,directory,name);
            if(candidate.status!=='approval-required'||candidate.history.bindingSha256!==binding||candidate.history.evidenceSha256!==digest||
               candidate.approvalTemplate.normalizationSha256!==hash(JSON.stringify(result.normalization))||
               candidate.approvalTemplate.relocationChoicesSha256!==hash(JSON.stringify(result.choicesTemplate))||
               candidate.approvalTemplate.sourceSha256!==result.review.sourceSha256||candidate.approvalTemplate.companionSha256!==result.review.companionSha256)
                throw Error('Relocation export candidate did not match displayed verified preview.');
            const request={directory,name,approval:candidate.approvalTemplate},page=render(result,revision+1,request);
            if(!check())return;pending=request;exported=null;revision++;panel.webview.html=page;
        }
        async function confirmExport(){
            if(!allowExport||!pending||result.status!=='verified-combined-preview'||!check())return;
            const q=pending,a=q.approval,choice=await vscode.window.showWarningMessage('Export this exact native identity, source and companion to a NEW outside-repository folder?',
                {modal:true,detail:a.directory+'\n'+a.sourceName+' + '+a.companionName+'\nOriginal history SHA-256: '+a.historyBindingSha256+
                    '\nIdentity choice SHA-256: '+a.identityBindingSha256+'\nNormalization proof SHA-256: '+a.normalizationSha256+
                    '\nSource SHA-256: '+a.sourceSha256+'\nCompanion SHA-256: '+a.companionSha256+'\nHistorical URI remains metadata only. Git and originals are unchanged.'},'Export verified relocated pair');
            if(choice!=='Export verified relocated pair'){reply('mergeReviewReset','Relocation export cancelled; no files written.');return;}
            if(pending!==q||!check())return;
            const done=previewRelocationExport(capture,result.choicesTemplate,q.directory,q.name,{...a,approved:true},
                {verifyAdditional:()=>{if(!check())throw Error('Pinned relocation preview is no longer available.');}});
            if(done.status!=='exported')throw Error('Relocation export not completed.');
            pending=null;exported={directory:done.directory,sourceName:done.sourceName,companionName:done.companionName,receiptName:done.receiptName};
            revision++;
            if(!disposed&&!stale){try{panel.webview.html=render(result,revision,null,exported);}catch{vscode.window.showInformationMessage('Verified relocated pair exported to '+done.directory);}}
        }
        try{
            messageSub=panel.webview.onDidReceiveMessage(async m=>{
                if(disposed||stale||busy||!m||m.session!==session||m.revision!==revision)return;
                if(m.type==='checkInputs'&&exact(m,['type','session','revision'])){if(check())reply('mergeReviewChecked','All six captured committed blobs still match. No external file writes.');return;}
                // The separate export-enabled local command alone may prepare
                // a new output, and only through native picker + exact modal.
                // Preview-only mode ignores both messages completely.
                if(allowExport&&(m.type==='prepareExport'&&exact(m,['type','session','revision'])||m.type==='confirmExport'&&exact(m,['type','session','revision','approved'])&&m.approved===true)){
                    busy=true;try{if(m.type==='prepareExport')await prepareExport();else await confirmExport();}
                    catch(e){reply('mergeReviewError','Relocation export was not completed: '+(e?.message??'unknown error'));}finally{busy=false;}return;
                }
                // No other file/audit writes, arbitrary paths or external
                // commands. Stale revisions are inert.
                if(m.type==='chooseRelocationIdentity'&&exact(m,['type','session','revision','choose'])&&result.status==='needs-identity-choice'&&sides.includes(m.choose)){
                    busy=true;try{if(check())transition({...result.choicesTemplate,identity:{...result.choicesTemplate.identity,choose:m.choose}});}catch{reply('mergeReviewError','Identity proof or choice could not be verified. Nothing was written.');}finally{busy=false;}return;
                }
                if(m.type==='resetRelocationIdentity'&&exact(m,['type','session','revision'])&&result.review){
                    busy=true;try{if(check())transition(undefined);}catch{reply('mergeReviewError','Identity reset could not be verified. Reopen the preview.');}finally{busy=false;}return;
                }
                if(m.type==='openMergeSource'&&exact(m,['type','session','revision','side','target'])&&result.review){
                    busy=true;try{if(!check())return;const offset=mergeNavigationOffset(overview,sourceDiffs,result.review,m.side,m.target);const answer=await readOnlyNavigation(vscode,selected[m.side],offset,check);if(answer)reply('mergeReviewChecked',answer);}catch{reply('mergeReviewError','Pinned source navigation could not be verified.');}finally{busy=false;}return;
                }
                if(m.type==='applyChoices'&&exact(m,['type','session','revision','choices'])&&result.review&&result.choicesTemplate.combined){
                    busy=true;try{if(check())transition({...result.choicesTemplate,combined:checkedChoices(m.choices,result.choicesTemplate.combined)});}catch{reply('mergeReviewError','Source or rich choice could not be verified. Nothing was written.');}finally{busy=false;}
                }
            });
            showSub=panel.onDidChangeViewState?.(e=>{if(e.webviewPanel.visible&&!busy)check();});
            disposeSub=panel.onDidDispose(close);context.subscriptions.push(panel);panel.webview.html=first;return panel;
        }catch(e){close();panel.dispose();throw e;}
    }
    async function open(allowExport=false){
        try{const args=await pickHistoryArgs(vscode,{three:true,mapped:true});if(!args)return;
            const capture=await readInWorker(args,{three:true});if(vscode.workspace.isTrusted===false)return;return panelFor(capture,{allowExport});
        }catch(e){vscode.window.showWarningMessage('Spectral Native Identity Preview: '+(e?.message??'Could not open the pinned preview.'));}
    }
    return {open,panelFor};
}
module.exports={createRelocatedHistoricalMergeController};
