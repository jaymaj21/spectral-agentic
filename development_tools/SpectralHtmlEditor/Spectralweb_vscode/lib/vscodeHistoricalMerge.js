'use strict';
// Three committed revisions, no working-tree authority. New-only export
// requires explicit separate native confirmation of exact history/output.
// All semantic merge rules remain in the ordinary combined review core.
const {randomBytes}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const {reviewHistoricalMerge}=require('./historicalMergeReview');
const {previewHistoricalExport}=require('./historicalMergeExport');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {renderReviewHtml}=require('./semanticReviewPage');
const {branchOverview,sourceDifferences,outputOverview,mergeNavigationOffset,checkedChoices}=require('./vscodeMergeReview');
const {readInWorker,historyInput,readOnlyNavigation,verifyHistoryCapture,createHistoricalSourceRegistry,pickHistoryArgs}=require('./vscodeHistoricalSource');
const {createAnnotationAuditActions}=require('./vscodeAnnotationAuditActions');
const {checkAnnotationReview}=require('./annotationReviewAudit');
const {MAX_HTML,exact,localPath}=require('./vscodeReviewInputs');
const SIDES=['base','left','right'];
function createHistoricalMergeController(vscode,context,registry=createHistoricalSourceRegistry(vscode,context)){
    function panelFor(capture,repo){
        if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,SIDES))throw Error('Historical merge capture is unavailable.');
        const session=randomBytes(16).toString('hex'),input=historyInput(capture,SIDES),overview=branchOverview(input),sourceDiffs=sourceDifferences(input);
        let result=reviewHistoricalMerge(capture),revision=1,disposed=false,busy=false,stale=false,pendingExport=null,exported=null;
        const digest=result.history.evidenceSha256,binding=result.history.bindingSha256;
        const render=(r=result,rev=revision,pending=pendingExport,completed=exported)=>{
            const shown=pending?{...r,status:'approval-required',approvalTemplate:pending.approval}:r;
            const html=renderReviewHtml(shown,{webview:{session,revision:rev,branches:overview,sourceDiffs,output:outputOverview(r.review),exported:completed}});
            if(Buffer.byteLength(html,'utf8')>MAX_HTML)throw Error('Historical merge exceeds webview display budget.');
            return html;
        };
        const first=render();
        if(!verifyHistoryCapture(capture,SIDES,digest))throw Error('Historical evidence changed while preparing preview.');
        const panel=vscode.window.createWebviewPanel('spectralweb.historicalMergeReview','Spectral Historical Visual Merge',vscode.ViewColumn.Beside,
            {enableScripts:true,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:true});
        let selection;try{selection=registry.captureEntries(capture,SIDES,session);}catch(e){panel.dispose();throw e;}
        const {selected,release}=selection;
        let messageSub,disposeSub,showSub;
        const close=()=>{disposed=true;release();messageSub?.dispose();showSub?.dispose();disposeSub?.dispose();};
        const invalidate=()=>{
            if(disposed||stale)return;stale=true;revision++;release();
            panel.webview.html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body><h1>Historical merge unavailable</h1><p>Captured evidence or workspace trust could not be confirmed. Close and reopen the review. Nothing was written.</p></body></html>';
        };
        const check=()=>{
            if(disposed||stale)return false;
            if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,SIDES,digest)){invalidate();return false;}
            return true;
        };
        const reply=(type,message)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type,session,revision,message})).catch(()=>{});};
        const audit=()=>{
            if(result.status!=='verified-combined-preview'||!check())return null;
            const full=reviewHistoricalMerge(capture,result.choicesTemplate,{audit:true}),a=result.review,b=full.review;
            if(full.status!=='verified-combined-preview'||!full.annotationAudit||full.history.bindingSha256!==binding||
                full.history.evidenceSha256!==digest||a.reviewId!==b.reviewId||a.sourceSha256!==b.sourceSha256||a.companionSha256!==b.companionSha256||
                a.outputAnnotationProvenance.evidenceSha256!==b.outputAnnotationProvenance.evidenceSha256||
                a.outputAnnotationProvenance.choicesSha256!==b.outputAnnotationProvenance.choicesSha256)
                throw Error('Complete historical audit did not match displayed output.');
            return check()?full.annotationAudit:null;
        };
        const actions=createAnnotationAuditActions({vscode,check,currentAudit:audit,available:()=>result.status==='verified-combined-preview',
            checkDeclaration:checkAnnotationReview,defaultDirectory:repo,defaultName:()=> 'Spectral-historical-merge-audit-'+binding.slice(0,12)+'.json',
            reply:(kind,message)=>reply(kind==='result'?'mergeReviewAuditResult':'mergeReviewReset',message)});
        const prepareNativeExport=async()=>{
            if(result.status!=='verified-combined-preview'||!check())return;
            const picked=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,
                title:'Spectral Historical Merge: choose existing parent OUTSIDE repository for NEW reviewed output',openLabel:'Choose outside export parent'});
            if(!picked?.length){reply('mergeReviewReset','Historical export cancelled; no files written.');return;}
            if(picked.length!==1)throw Error('Select exactly one local outside-repository parent.');
            const parent=localPath(picked[0]);if(!fs.statSync(parent).isDirectory())throw Error('Select an existing local folder.');
            if(!check())return;
            const directory=path.join(parent,'Spectral-historical-merge-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(4).toString('hex'));
            const metadata=splitEnvelope(result.review.companionHtml,result.review.sourceCandidate).metadata;
            let name=metadata.sourceFileName;
            if(name===undefined){
                name=await vscode.window.showInputBox({title:'Source filename in new historical output folder',value:path.posix.basename(capture.evidence.base.source.path),
                    prompt:'Choose a portable single source filename. The companion will be named <source>.html.'});
                if(name===undefined){reply('mergeReviewReset','Historical export cancelled; no files written.');return;}
            }
            if(!check())return;
            const candidate=previewHistoricalExport(capture,result.choicesTemplate,directory,name);
            if(candidate.status!=='approval-required'||candidate.history.bindingSha256!==binding||candidate.history.evidenceSha256!==digest||
                candidate.review.reviewId!==result.review.reviewId||candidate.review.sourceSha256!==result.review.sourceSha256||
                candidate.review.companionSha256!==result.review.companionSha256||
                candidate.review.outputAnnotationProvenance.evidenceSha256!==result.review.outputAnnotationProvenance.evidenceSha256)
                throw Error('Historical export preview did not match displayed verified review.');
            if(!check())return;
            const pending={directory,name,approval:candidate.approvalTemplate};
            const page=render(result,revision+1,pending,null);if(!check())return;
            pendingExport=pending;exported=null;revision++;panel.webview.html=page;
        };
        const confirmNativeExport=async()=>{
            if(!pendingExport||result.status!=='verified-combined-preview'||!check())return;
            const p=pendingExport,a=p.approval;
            const choice=await vscode.window.showWarningMessage('Export this exact historical source and companion to a NEW outside-repository folder?',
                {modal:true,detail:a.directory+'\n'+a.sourceName+' + '+a.companionName+'\nHistory binding SHA-256: '+a.historyBindingSha256+
                    '\nHistorical choices SHA-256: '+a.historicalChoicesSha256+'\nSource SHA-256: '+a.sourceSha256+
                    '\nCompanion SHA-256: '+a.companionSha256+'\nOriginal Git checkout, history and inputs will not be modified.'},'Export verified historical pair');
            if(choice!=='Export verified historical pair'){reply('mergeReviewReset','Historical export cancelled; no files written.');return;}
            if(pendingExport!==p||!check())return;
            // Host recomputes from captured immutable evidence and the
            // precise approval; a webview checkbox/message alone is not authority.
            const done=previewHistoricalExport(capture,result.choicesTemplate,p.directory,p.name,{...a,approved:true},
                {verifyAdditional:()=>{if(!check())throw Error('Historical review is no longer available.');}});
            if(done.status!=='exported')throw Error('Historical export not completed.');
            pendingExport=null;exported={directory:done.directory,sourceName:done.sourceName,companionName:done.companionName,receiptName:done.receiptName};
            revision++;
            if(!disposed&&!stale){
                try{panel.webview.html=render();}
                catch{vscode.window.showInformationMessage('Spectral exported the verified historical pair to '+done.directory+'.');}
            }
        };
        try{
            messageSub=panel.webview.onDidReceiveMessage(async m=>{
                if(disposed||stale||busy||!m||m.session!==session||m.revision!==revision)return;
                if(m.type==='checkInputs'&&exact(m,['type','session','revision'])){
                    if(check())reply('mergeReviewChecked','All six captured committed blobs still match. Current checkout ignored.');return;
                }
                if(m.type==='openMergeSource'&&exact(m,['type','session','revision','side','target'])){
                    busy=true;
                    try{
                        if(!check())return;
                        const offset=mergeNavigationOffset(overview,sourceDiffs,result.review,m.side,m.target);
                        const answer=await readOnlyNavigation(vscode,selected[m.side],offset,check);
                        if(answer)reply('mergeReviewChecked',answer);
                    }catch{reply('mergeReviewError','Historical source navigation could not be verified. Nothing was written.');}
                    finally{busy=false;}return;
                }
                if(['saveAnnotationAudit','checkAnnotationDeclarations'].includes(m.type)&&exact(m,['type','session','revision'])){
                    busy=true;
                    try{if(m.type==='saveAnnotationAudit')await actions.save();else await actions.checkDeclarations();}
                    catch(e){reply('mergeReviewError','Historical annotation review action was not completed: '+(e?.message??'unknown error'));}
                    finally{busy=false;}return;
                }
                if(m.type==='prepareExport'&&exact(m,['type','session','revision'])||
                    m.type==='confirmExport'&&exact(m,['type','session','revision','approved'])&&m.approved===true){
                    busy=true;
                    try{if(m.type==='prepareExport')await prepareNativeExport();else await confirmNativeExport();}
                    catch(e){reply('mergeReviewError','Historical export was not completed: '+(e?.message??'unknown error'));}
                    finally{busy=false;}return;
                }
                if(m.type!=='applyChoices'||!exact(m,['type','session','revision','choices']))return;
                busy=true;
                try{
                    if(!check())return;
                    const inner=checkedChoices(m.choices,result.review.choicesTemplate);
                    const next=reviewHistoricalMerge(capture,{format:'spectral-git-merge-choices-v1',historyBindingSha256:binding,choices:inner});
                    if(next.history.bindingSha256!==binding||next.history.evidenceSha256!==digest||!check())return;
                    const page=render(next,revision+1,null,null);
                    if(!check())return;
                    result=next;pendingExport=null;exported=null;revision++;panel.webview.html=page;
                }catch{reply('mergeReviewError','Historical choice could not be verified. No files changed.');}
                finally{busy=false;}
            });
            showSub=panel.onDidChangeViewState?.(e=>{if(e.webviewPanel.visible&&!busy)check();});
            disposeSub=panel.onDidDispose(close);context.subscriptions.push(panel);panel.webview.html=first;return panel;
        }catch(e){close();panel.dispose();throw e;}
    }
    async function open(mapped=false){
        try{
            const args=await pickHistoryArgs(vscode,{three:true,mapped});if(!args)return;
            const capture=await readInWorker(args,{three:true});
            if(vscode.workspace.isTrusted===false)return;
            return panelFor(capture,args.repo);
        }catch(e){vscode.window.showWarningMessage('Spectral Historical Merge: '+(e?.message??'Could not open historical merge.'));}
    }
    return {open,panelFor};
}
module.exports={createHistoricalMergeController};
