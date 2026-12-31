'use strict';

// Dedicated read-only two-way diff. Reuse immutable local snapshots,
// exact semantic inventory comparison and same closed thumbnails.
// No merge choices or source/companion writes, arbitrary paths or remote messages.
// Complete annotation audit is a separate user-picked new JSON report.
const {randomBytes}=require('node:crypto');
const {createStaleReviewRestart}=require('./vscodeStaleReviewRestart');
const path=require('node:path');
const {buildDiffAnnotationAudit,checkDiffAnnotationReview}=require('./diffAnnotationReviewAudit');
const {createAnnotationAuditActions}=require('./vscodeAnnotationAuditActions');
const {inspectEditorHtml,compareInspections,itemView}=require('./semanticRichDiff');
const {lineStarts,context}=require('./annotationContextReview');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {renderVisualDiffHtml}=require('./visualDiffPage');
const {openFidelityDiffPanel}=require('./vscodeFidelityDiff');
const {createNativeRenderedLanePager,handleRenderedLanePageRequest}=require('./renderedLanePaging');
const shared=require('./vscodeReviewInputs');
const {sortedDiffChanges,createDiffChangePager,handleDiffPageRequest,createDiffContextPager,handleContextPageRequest}=require('./diffChangePaging');
const {openSourceSnapshot,snapshotInputs,verifySnapshots,dirtyInput,fileOverview,sourceDifference,selectInputs,selectConventionalPairs,confirmConventionalPairs,explorerSelection,localPath,MAX_HTML,hash,exact,err}=shared;
const sides=['left','right'],labels={left:'Left / earlier',right:'Right / later'};
const MAX_CHANGE=180,MAX_AMBIGUOUS=40,MAX_AMBIGUOUS_ITEMS=12,MAX_CONTEXT=180;
const strongMethods=new Set(['identical-fragment','stable-id','exact-subtree-and-anchor','exact-content-and-anchor']);
function outerEnvelope(a,b,sa,sb){
    try{
        const x=splitEnvelope(a,sa),y=splitEnvelope(b,sb);
        return {status:x.shellHash===y.shellHash?'same-shell':'different-shell',leftShellSha256:x.shellHash,rightShellSha256:y.shellHash,
            savedAtChanged:(x.metadata.savedAt??null)!==(y.metadata.savedAt??null)};
    }catch{return {status:'unavailable',reason:'Outer companion envelope or metadata source could not be verified.'};}
}
function contextDifferences(L,R,matches,inputId,{onComplete=null}={}){
    const sameSource=L.sourceHash===R.sourceHash;
    const reliable=L.projectionVerified&&R.projectionVerified&&L.sourceBytesVerified&&R.sourceBytesVerified&&
        L.inventoryConfidence==='bounded-balanced'&&R.inventoryConfidence==='bounded-balanced'&&
        L.metadataMatchesFile!==false&&R.metadataMatchesFile!==false&&!([...L.warnings,...R.warnings].some(w=>w.startsWith('duplicate editor ID')));
    const startsL=lineStarts(L.authority),startsR=lineStarts(R.authority);
    const records=[],summary={matchedAnnotations:0,changedContext:0,uncertain:0,shiftOnly:0,localUnchanged:0,sourceUnchanged:0};
    for(const m of matches??[]){
        const a=L.inventory[m.leftOrdinal-1],b=R.inventory[m.rightOrdinal-1];
        if(!a||!b||a.category!=='annotation'||b.category!=='annotation'||a.kind!==b.kind)continue;
        summary.matchedAnnotations++;
        // A stable ID is an identity clue, never an authorship claim.
        // Weaker correspondence can be useful for review but cannot
        // certify freshness or a unique causal relationship.
        const candidate=!strongMethods.has(m.method);
        const x=reliable?context(L.authority,startsL,a.anchor):null,y=reliable?context(R.authority,startsR,b.anchor):null;
        const projectedChanged=a.anchor.contextKey!==b.anchor.contextKey;
        const rawChanged=x&&y?x.sha256!==y.sha256:null;
        const shifted=a.anchor.projectionStart!==b.anchor.projectionStart||a.anchor.projectionEnd!==b.anchor.projectionEnd||
            JSON.stringify(a.anchor.sourceStartRange)!==JSON.stringify(b.anchor.sourceStartRange)||
            JSON.stringify(a.anchor.sourceEndRange)!==JSON.stringify(b.anchor.sourceEndRange);
        const uncertain=candidate||!x||!y||!x.mappingUnique||!y.mappingUnique;
        const status=!reliable?'uncertain':projectedChanged||rawChanged===true?'context-changed':uncertain?'uncertain':
            shifted?'shift-only':sameSource?'source-unchanged':'local-unchanged';
        summary[{'context-changed':'changedContext','uncertain':'uncertain','shift-only':'shiftOnly','source-unchanged':'sourceUnchanged','local-unchanged':'localUnchanged'}[status]]++;
        records.push({leftOrdinal:a.ordinal,rightOrdinal:b.ordinal,leftId:a.id,rightId:b.id,kind:a.kind,method:m.method,status,
            flags:{candidateCorrespondence:candidate,uncertain,projectedChanged,rawChanged,shifted,payloadUnchanged:a.rawHash===b.rawHash&&a.semanticHash===b.semanticHash&&a.kind===b.kind},
            leftPayloadSha256:a.rawHash,rightPayloadSha256:b.rawHash,before:x,after:y});
    }
    const rank={'context-changed':0,uncertain:1,'shift-only':2,'local-unchanged':3,'source-unchanged':4};
    const sorted=[...records].sort((a,b)=>rank[a.status]-rank[b.status]||Number(a.kind==='formatting')-Number(b.kind==='formatting')||a.leftOrdinal-b.leftOrdinal);
    if(typeof onComplete==='function')onComplete(sorted);
    return {summary,reliable,records:sorted.slice(0,MAX_CONTEXT),omitted:Math.max(0,records.length-MAX_CONTEXT),
        evidenceSha256:hash(JSON.stringify({inputId,leftSourceSha256:L.sourceHash,rightSourceSha256:R.sourceHash,records})),
        notice:'Local source context only, not an authorship or freshness certificate. Weaker matches are candidate correspondences. Unpaired ambiguous records are not given invented context matches.'};
}
function priorityRecords(report,contextReport){
    const priority={left:[],right:[]};
    for(const x of report.rich?.changes??[]){
        if(x.category!=='annotation'||x.kind==='formatting')continue;
        if(x.before)priority.left.push(x.before.ordinal);if(x.after)priority.right.push(x.after.ordinal);
    }
    for(const a of report.rich?.ambiguous??[]){
        for(const x of a.before)priority.left.push(x.ordinal);for(const x of a.after)priority.right.push(x.ordinal);
    }
    for(const x of contextReport.records.filter(x=>x.status==='context-changed'||x.status==='uncertain')){
        priority.left.push(x.leftOrdinal);priority.right.push(x.rightOrdinal);
    }
    return priority;
}
function buildVisualDiff(input,{session=null,revision=1,onPaging=null,onContextPaging=null}={}){
    const sL=input.snapshots[0],hL=input.snapshots[1],sR=input.snapshots[2],hR=input.snapshots[3];
    const L=inspectEditorHtml(hL.text,{sourceText:sL.text,sourceByteHash:sL.sha256});
    const R=inspectEditorHtml(hR.text,{sourceText:sR.text,sourceByteHash:sR.sha256});
    const report=compareInspections(L,R,{includeMatches:true});
    const inputId=hash(JSON.stringify([sL.sha256,hL.sha256,sR.sha256,hR.sha256]));
    const source=sourceDifference(sL.text,sR.text);
    let completeContext=null;
    const rawContext=contextDifferences(L,R,report.rich?.matches??[],inputId,{onComplete:typeof onContextPaging==='function'?x=>{completeContext=x;}:null});
    const priority=priorityRecords(report,rawContext);
    const branches={left:fileOverview(sL,hL,'left',{inventory:L,priorityOrdinals:priority.left}),right:fileOverview(sR,hR,'right',{inventory:R,priorityOrdinals:priority.right})};
    const compare=report.rich;
    const strong=report.projectionsVerified&&L.metadataMatchesFile!==false&&R.metadataMatchesFile!==false&&
        L.inventoryConfidence==='bounded-balanced'&&R.inventoryConfidence==='bounded-balanced'&&
        ![...L.warnings,...R.warnings].some(w=>w.startsWith('duplicate editor ID'));
    const chosen=compare?sortedDiffChanges(compare.changes).slice(0,MAX_CHANGE):[];
    const rich=compare?{summary:compare.summary,matched:compare.matched,changes:chosen,omitted:Math.max(0,compare.changes.length-chosen.length),
        ambiguous:compare.ambiguous.slice(0,MAX_AMBIGUOUS).map(x=>({kind:x.kind,reason:x.reason,before:x.before.slice(0,MAX_AMBIGUOUS_ITEMS),after:x.after.slice(0,MAX_AMBIGUOUS_ITEMS),
            beforeCount:x.before.length,afterCount:x.after.length})),ambiguousOmitted:Math.max(0,compare.ambiguous.length-MAX_AMBIGUOUS)}:null;
    let richPaging=null;
    if(strong&&rich?.omitted>0&&typeof onPaging==='function'){
        const pager=createDiffChangePager({changes:compare.changes,inputId,inventory:{left:L,right:R},leftHtml:hL.text,rightHtml:hR.text});
        richPaging=pager.metadata;onPaging(pager);
    }
    let contextPaging=null;
    if(strong&&rawContext.reliable&&rawContext.omitted>0&&completeContext&&typeof onContextPaging==='function'){
        const pager=createDiffContextPager({records:completeContext,inputId,inventory:{left:L,right:R}});
        contextPaging=pager.metadata;onContextPaging(pager);
    }
    return {format:'spectral-visual-diff-v1',inputId,session,revision,branches,source,rich,rawContext,...(richPaging?{richPaging}:{}),...(contextPaging?{contextPaging}:{}),diagnostics:{left:report.left,right:report.right,
        editorMarkupChanged:report.editorMarkupChanged,unclassifiedMarkupChange:report.unclassifiedMarkupChange,
        comparable:report.comparable,classificationVerified:strong,companionBytesChanged:hL.sha256!==hR.sha256,
        outer:outerEnvelope(hL.text,hR.text,sL.text,sR.text)},
        notice:'Two-way comparison of exact saved source and companion bytes only. This panel does not merge or write source/companion files. Optional annotation audit is a separate new-only JSON report. Rich identity and context findings are diagnostics, not automatic reattachment or semantic correctness.'};
}
function navigationOffset(result,side,target){
    if(!sides.includes(side))throw err('Unknown source selection.');
    if(target===null)return null;
    if(exact(target,['kind','index'])&&target.kind==='source-hunk'&&Number.isSafeInteger(target.index)){
        const h=result.source.hunks?.[target.index];if(!h||target.index<0)throw err('Unknown source hunk.');
        return side==='left'?h.start:h.targetStart;
    }
    if(exact(target,['kind','ordinal'])&&target.kind==='annotation'&&Number.isSafeInteger(target.ordinal)&&target.ordinal>0){
        const branch=result.branches[side],list=[...branch.richItems,...(branch.noteContextReview?.rows??[]),...(branch.mediaContextReview?.rows??[]),...(branch.rasterAudioContextReview?.rows??[])],r=list.find(x=>x.ordinal===target.ordinal);
        if(r&&r.sourceLocation&&Number.isSafeInteger(r.sourceOffset))return r.sourceOffset;
        const key=side==='left'?'before':'after',all=[...(result.rich?.changes??[]).map(c=>c[key]).filter(Boolean),
            ...(result.rich?.ambiguous??[]).flatMap(g=>g[key])];
        const a=all.find(x=>x.ordinal===target.ordinal)?.anchor;
        if(a?.sourceMappingUnique&&a.sourceStartRange?.[0]===a.sourceStartRange?.[1]&&Number.isSafeInteger(a.sourceStartRange[0]))
            return a.sourceStartRange[0];
        throw err('No exact source boundary for this displayed record.');
    }
    throw err('Invalid source navigation target.');
}
function resolveDiffNavigation(result,pager,side,target,contextPager=null){
    if(!['paged-annotation','paged-context'].includes(target?.kind))return navigationOffset(result,side,target);
    const selected=target.kind==='paged-context'?contextPager:pager;
    if(!selected||!exact(target,['kind','requestId','ordinal']))throw err('Invalid page navigation target.');
    return selected.navigation(side,target);
}
function openDiffReviewPanel(vscode,context,files,preparedInput=null,provenance=null){
    const input=preparedInput??snapshotInputs(vscode,files,sides),session=randomBytes(16).toString('hex'),revision=1;
    if(preparedInput)verifySnapshots(vscode,input.snapshots);
    let pager=null,contextPager=null,renderedLanePager=createNativeRenderedLanePager(input);
    const result=buildVisualDiff(input,{session,revision,onPaging:x=>{pager=x;},onContextPaging:x=>{contextPager=x;}});
    result.renderedLanePaging=true;
    result.fidelityReviewAvailable=result.diagnostics.classificationVerified;
    const page=renderVisualDiffHtml(result);
    if(Buffer.byteLength(page,'utf8')>MAX_HTML)throw err('Diff exceeds webview display budget.');
    verifySnapshots(vscode,input.snapshots);
    const panel=vscode.window.createWebviewPanel('spectralweb.diffReview','Spectral Visual Diff',vscode.ViewColumn.Beside,
        {enableScripts:true,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:true});
    let disposed=false,stale=false,busy=false,messageSub,disposeSub,changeSub,showSub;
    const close=()=>{disposed=true;pager?.retire();pager=null;contextPager?.retire();contextPager=null;renderedLanePager?.retire();renderedLanePager=null;messageSub?.dispose();changeSub?.dispose();showSub?.dispose();disposeSub?.dispose();};
    const restart=createStaleReviewRestart({vscode,input,sides,labels,mode:'Diff',provenance,
        isLive:()=>stale&&!disposed,isBusy:()=>busy,
        open:(newFiles,prepared,selection)=>openDiffReviewPanel(vscode,context,newFiles,prepared,selection),
        retire:()=>panel.dispose()});
    const invalidate=()=>{
        if(stale||disposed)return;
        stale=true;pager?.retire();pager=null;contextPager?.retire();contextPager=null;renderedLanePager?.retire();renderedLanePager=null;
        panel.webview.html=restart?.page()??'<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body><h1>Diff review is stale</h1><p>A selected input changed, became unavailable, or has unsaved edits. Close and reopen Spectral Web: Open Visual Diff Review. Nothing was written.</p></body></html>';
    };
    const check=()=>{if(disposed||stale)return false;try{verifySnapshots(vscode,input.snapshots);return true;}catch{invalidate();return false;}};
    const currentAudit=()=>{
        if(!result.diagnostics.classificationVerified||!check())return null;
        const snapshots=input.snapshots;
        const pair=i=>({source:snapshots[i].text,sourceSha256:snapshots[i].sha256,
            html:snapshots[i+1].text,htmlSha256:snapshots[i+1].sha256});
        const audit=buildDiffAnnotationAudit({left:pair(0),right:pair(2)});
        if(audit.binding.comparisonId!==result.inputId)throw err('Complete audit did not match the displayed exact comparison.');
        return check()?audit:null;
    };
    const auditActions=createAnnotationAuditActions({vscode,check,currentAudit,
        available:()=>result.diagnostics.classificationVerified,checkDeclaration:checkDiffAnnotationReview,
        defaultDirectory:path.dirname(input.snapshots[0].filename),
        defaultName:()=> 'Spectral-diff-annotation-audit-'+result.inputId.slice(0,12)+'.json',
        reply:(kind,message)=>{
            if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type:kind==='result'?'diffAuditResult':'diffAuditReset',session,revision,message})).catch(()=>{});
        }});
    try{
        messageSub=panel.webview.onDidReceiveMessage(async m=>{
            if(stale){await restart?.handle(m);return;}
            if(disposed||stale||!m||m.session!==session||m.revision!==revision)return;
            const sendPage=(type,payload)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type,session,revision,...payload})).catch(()=>{});};
            if(handleDiffPageRequest(m,{pager,check,send:sendPage,isBusy:()=>busy,setBusy:x=>{busy=x;}}))return;
            if(handleContextPageRequest(m,{pager:contextPager,check,send:sendPage,isBusy:()=>busy,setBusy:x=>{busy=x;}}))return;
            if(handleRenderedLanePageRequest(m,{pager:renderedLanePager,check,send:sendPage,isBusy:()=>busy,setBusy:x=>{busy=x;}}))return;
            if(busy)return;
            const reply=message=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type:'diffInputsChecked',session,revision,message})).catch(()=>{});};
            if(exact(m,['type','session','revision'])&&m.type==='openFidelityDiff'){
                if(!result.fidelityReviewAvailable||!check())return;
                busy=true;try{openFidelityDiffPanel(vscode,context,input);}
                catch(e){reply('Rich layout preview unavailable: '+(e?.message??'verification failed')+'. Source-aligned review remains available.');}
                finally{busy=false;}return;
            }
            if(exact(m,['type','session','revision'])&&m.type==='checkDiffInputs'){
                if(check())reply('All four saved input files still match.');return;
            }
            if(exact(m,['type','session','revision'])&&['saveDiffAnnotationAudit','checkDiffAnnotationDeclarations'].includes(m.type)){
                busy=true;
                try{if(m.type==='saveDiffAnnotationAudit')await auditActions.save();else await auditActions.checkDeclarations();}
                catch(e){if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type:'diffAuditError',session,revision,message:'Annotation review action was not completed: '+(e?.message??'unknown error')})).catch(()=>{});}
                finally{busy=false;}
                return;
            }
            // A narrow local navigation action, no raw input path or
            // numeric editor range from the browser. Resolve the shown
            // record/hunk ordinal against the host's verified result.
            if(!exact(m,['type','session','revision','side','target'])||m.type!=='openDiffSource')return;
            busy=true;
            try{
                const offset=resolveDiffNavigation(result,pager,m.side,m.target,contextPager);
                const snapshot=input.snapshots[sides.indexOf(m.side)*2];
                const opened=await openSourceSnapshot(vscode,snapshot,offset,check);
                if(opened.status==='opened')reply(opened.exactSelection===false?'Opened selected source; exact cursor location unavailable.':'Opened selected source.');
            }catch{reply('Source navigation could not be verified. Nothing was written.');}
            finally{busy=false;}
        });
        changeSub=vscode.workspace.onDidChangeTextDocument?.(e=>{if(e.document?.isDirty&&dirtyInput(vscode,input.snapshots))invalidate();});
        showSub=panel.onDidChangeViewState?.(e=>{if(e.webviewPanel.visible&&!busy)check();});
        disposeSub=panel.onDidDispose(close);context.subscriptions.push(panel);
        if(!stale)panel.webview.html=page;return panel;
    }catch(e){close();panel.dispose();throw e;}
}
async function openVisualDiffReview(vscode,context){
    try{
        const files=await selectInputs(vscode,sides,labels,'Diff');
        if(!files)return;
        return openDiffReviewPanel(vscode,context,files,null,'explicit');
    }catch(e){vscode.window.showWarningMessage('Spectral Diff: '+(e?.message??'Diff could not be opened.'));}
}
async function openPairedVisualDiffReview(vscode,context){
    try{
        const selected=await selectConventionalPairs(vscode,sides,labels,'Diff');
        if(selected)return openDiffReviewPanel(vscode,context,selected.files,selected.input,'paired');
    }catch(e){vscode.window.showWarningMessage('Spectral Paired Diff: '+(e?.message??'Review could not be opened.'));}
}
async function openExplorerPairedDiff(vscode,context,primary,selected){
    try{
        if(vscode.workspace.isTrusted===false)throw Error('Open a trusted local workspace to review saved pairs.');
        const ordered=explorerSelection(primary,selected),files={};
        for(const [i,side] of sides.entries()){
            const source=ordered[i];files[side]={source,html:vscode.Uri.file(localPath(source)+'.html')};
        }
        const approved=await confirmConventionalPairs(vscode,files,sides,labels,{distinct:true});
        if(approved)return openDiffReviewPanel(vscode,context,approved.files,approved.input,'paired');
    }catch(e){vscode.window.showWarningMessage('Spectral Diff: '+(e?.message??'Selected pair comparison unavailable.'));}
}
module.exports={openExplorerPairedDiff,openVisualDiffReview,openPairedVisualDiffReview,openDiffReviewPanel,buildVisualDiff,contextDifferences,navigationOffset,resolveDiffNavigation};
