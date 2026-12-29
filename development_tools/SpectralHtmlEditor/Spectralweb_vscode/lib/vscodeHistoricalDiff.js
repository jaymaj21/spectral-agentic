'use strict';
// Native read-only historical review. The worker reads committed blobs,
// never checkout files; source navigation is an in-memory read-only URI.
const {randomBytes}=require('node:crypto');
const {explicitReviewPaths}=require('./gitReviewObjects');
const {buildVisualDiff,resolveDiffNavigation}=require('./vscodeVisualDiff');
const {handleDiffPageRequest,handleContextPageRequest}=require('./diffChangePaging');
const {renderVisualDiffHtml}=require('./visualDiffPage');
const {buildDiffAnnotationAudit,checkDiffAnnotationReview}=require('./diffAnnotationReviewAudit');
const {createAnnotationAuditActions}=require('./vscodeAnnotationAuditActions');
const {hash,exact,MAX_HTML,dirtyInput,openSourceSnapshot}=require('./vscodeReviewInputs');
const {readWorkingPair,verifyWorkingPair,buildWorkingVisualDiff,workingAuditInputs}=require('./vscodeWorkingDiffInputs');
const {readInWorker,historyInput,readOnlyNavigation,verifyHistoryCapture,createHistoricalSourceRegistry,pickHistoryArgs}=require('./vscodeHistoricalSource');
const SIDES=['left','right'];
function buildHistoricalVisualDiff(capture,options={}){
    if(!verifyHistoryCapture(capture,SIDES))throw Error('Historical byte evidence does not match captured inputs.');
    const input=historyInput(capture,SIDES),result=buildVisualDiff(input,options);
    return {...result,history:{...capture.evidence,evidenceSha256:hash(JSON.stringify(capture.evidence))},
        notice:'Historical comparison of pinned committed source and companion bytes. '+(capture.evidence.pathMapping?'Paths explicitly selected independently; no automatic rename detection. ':'')+'Current checkout files are not used, even if they change. Source links open read-only captured revision documents. No merge or source writes. Optional audit is a separate new JSON file.'};
}
function createHistoricalDiffController(vscode,context,registry=createHistoricalSourceRegistry(vscode,context)){
    function panelFor(capture,repo,working=null){
        if(vscode.workspace.isTrusted===false)throw Error('Use a trusted local workspace for historical review.');
        const session=randomBytes(16).toString('hex'),revision=1,pinnedSides=working?['left']:SIDES;
        if(working)verifyWorkingPair(vscode,capture,working);
        let pager=null,contextPager=null;const options={session,revision,onPaging:x=>{pager=x;},onContextPaging:x=>{contextPager=x;}};
        const result=working?buildWorkingVisualDiff(capture,working,options):buildHistoricalVisualDiff(capture,options);
        const pinnedDigest=working?result.workingComparison.baselineEvidenceSha256:result.history.evidenceSha256;
        const comparisonDigest=working?result.workingComparison.bindingSha256:pinnedDigest;
        const page=renderVisualDiffHtml(result);
        if(Buffer.byteLength(page,'utf8')>MAX_HTML)throw Error('Historical diff exceeds webview display budget.');
        if(working)verifyWorkingPair(vscode,capture,working);
        const panel=vscode.window.createWebviewPanel(working?'spectralweb.workingDiffReview':'spectralweb.historicalDiffReview',working?'Spectral Git vs Saved Working Copy':'Spectral Historical Visual Diff',vscode.ViewColumn.Beside,
            {enableScripts:true,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:true});
        let selection;try{selection=registry.captureEntries(capture,pinnedSides,session);}catch(e){panel.dispose();throw e;}
        const {selected,release}=selection;
        let disposed=false,stale=false,busy=false,messageSub,disposeSub,showSub,changeSub;
        const close=()=>{disposed=true;pager?.retire();pager=null;contextPager?.retire();contextPager=null;release();messageSub?.dispose();showSub?.dispose();changeSub?.dispose();disposeSub?.dispose();};
        const invalidate=()=>{
            if(disposed||stale)return;stale=true;pager?.retire();pager=null;contextPager?.retire();contextPager=null;release();
            panel.webview.html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body>'+(working?'<h1>Saved working-copy review is stale</h1><p>Saved working files, unsaved edits, worktree identity or trust changed. Save or review the current files and reopen. Nothing was written.</p>':'<h1>Historical review unavailable</h1><p>Captured evidence or workspace trust could not be confirmed. Close and reopen the review. Nothing was written.</p>')+'</body></html>';
        };
        const check=()=>{
            if(disposed||stale)return false;
            if(vscode.workspace.isTrusted===false||!verifyHistoryCapture(capture,pinnedSides,pinnedDigest)){
                invalidate();return false;
            }
            if(working)try{verifyWorkingPair(vscode,capture,working);}catch{invalidate();return false;}
            return true;
        };
        const audit=()=>{
            if(!result.diagnostics.classificationVerified||!check())return null;
            const a=buildDiffAnnotationAudit(working?workingAuditInputs(capture,working):capture.inputs);
            if(a.binding.comparisonId!==result.inputId)throw Error('Complete audit did not match captured bytes.');
            return check()?(working?{...a,gitWorkingComparison:result.workingComparison,historyNotice:'Committed baseline versus saved working-copy evidence is additive. Existing declarations bind exact four content hashes, not commit identity or unsaved drafts.'}:{...a,gitHistory:result.history,historyNotice:'Git history provenance is additive. Existing review declarations bind exact source and companion content, not commit identity.'}):null;
        };
        const sendPayload=(type,payload)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type,session,revision,...payload})).catch(()=>{});};
        const send=(type,message)=>sendPayload(type,{message});
        const actions=createAnnotationAuditActions({vscode,available:()=>result.diagnostics.classificationVerified,check,currentAudit:audit,
            checkDeclaration:checkDiffAnnotationReview,defaultDirectory:repo,defaultName:()=> (working?'Spectral-working-copy-annotation-audit-':'Spectral-history-annotation-audit-')+comparisonDigest.slice(0,12)+'.json',
            reply:(kind,message)=>send(kind==='result'?'diffAuditResult':'diffAuditReset',message)});
        try{
            messageSub=panel.webview.onDidReceiveMessage(async m=>{
                if(disposed||stale||!m||m.session!==session||m.revision!==revision)return;
                if(handleDiffPageRequest(m,{pager,check,send:sendPayload,isBusy:()=>busy,setBusy:x=>{busy=x;}}))return;
                if(handleContextPageRequest(m,{pager:contextPager,check,send:sendPayload,isBusy:()=>busy,setBusy:x=>{busy=x;}}))return;
                if(busy)return;
                if(exact(m,['type','session','revision'])&&m.type==='checkDiffInputs'){
                    if(check())send('diffInputsChecked',working?'Pinned baseline and both saved working files still match. Unsaved drafts and index contents are not included.':'All four captured committed blobs still match their fingerprints. Current checkout ignored.');return;
                }
                if(exact(m,['type','session','revision'])&&['saveDiffAnnotationAudit','checkDiffAnnotationDeclarations'].includes(m.type)){
                    busy=true;try{if(m.type==='saveDiffAnnotationAudit')await actions.save();else await actions.checkDeclarations();}
                    catch(e){send('diffAuditError','Historical audit action was not completed: '+(e?.message??'unknown error'));}
                    finally{busy=false;}return;
                }
                if(!exact(m,['type','session','revision','side','target'])||m.type!=='openDiffSource')return;
                busy=true;
                try{
                    if(!check())return;
                    const offset=resolveDiffNavigation(result,pager,m.side,m.target,contextPager);
                    if(working&&m.side==='right'){
                        const opened=await openSourceSnapshot(vscode,working.snapshots[0],offset,check);
                        if(opened.status==='opened')send('diffInputsChecked',opened.exactSelection===false?'Opened saved working source; exact cursor location unavailable.':'Opened selected saved working source.');
                    }else{
                        const answer=await readOnlyNavigation(vscode,selected[m.side],offset,check);
                        if(answer)send('diffInputsChecked',answer);
                    }
                }catch{send('diffInputsChecked','Historical source navigation could not be verified. Nothing was written.');}
                finally{busy=false;}
            });
            if(working)changeSub=vscode.workspace.onDidChangeTextDocument?.(e=>{if(e.document?.isDirty&&dirtyInput(vscode,working.snapshots))invalidate();});
            showSub=panel.onDidChangeViewState?.(e=>{if(e.webviewPanel.visible&&!busy)check();});
            disposeSub=panel.onDidDispose(close);context.subscriptions.push(panel);panel.webview.html=page;return panel;
        }catch(e){close();panel.dispose();throw e;}
    }
    async function open(mapped=false){
        try{
            const args=await pickHistoryArgs(vscode,{mapped});if(!args)return;
            const capture=await readInWorker(args);
            if(vscode.workspace.isTrusted===false)return;
            return panelFor(capture,args.repo);
        }catch(e){vscode.window.showWarningMessage('Spectral Historical Diff: '+(e?.message??'Could not open historical comparison.'));}
    }
    async function openWorking(activeUri,mapped=false){
        try{
            const args=await pickHistoryArgs(vscode,{working:true,activeUri,mapped});if(!args)return;
            const capture=await readInWorker(args,{working:true});if(vscode.workspace.isTrusted===false)return;
            const working=readWorkingPair(vscode,capture,explicitReviewPaths(args.rightSource,args.rightCompanion));return panelFor(capture,args.repo,working);
        }catch(e){vscode.window.showWarningMessage('Spectral Working Copy Diff: '+(e?.message??'Could not compare saved working files.'));}
    }
    return {open,openWorking,panelFor};
}
module.exports={createHistoricalDiffController,buildHistoricalVisualDiff,readInWorker};
