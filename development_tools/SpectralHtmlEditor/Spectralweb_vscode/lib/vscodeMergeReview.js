'use strict';

// Local user-selected three-way merge panel. No path, arbitrary file
// writes, shell, command execution or general RPC accepted from the
// webview. Host owns six exact snapshots and native file pickers.
const fs=require('node:fs'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const {createStaleReviewRestart}=require('./vscodeStaleReviewRestart');
const {reviewCombined}=require('./semanticCombinedReview');
const {renderReviewHtml}=require('./semanticReviewPage');
const {createMergeRenderedLanePager,handleRenderedLanePageRequest}=require('./renderedLanePaging');
const {openFidelityMergePanel}=require('./vscodeFidelityMerge');
const {previewExport}=require('./semanticMergeExport');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {buildAnnotationReviewAudit,checkAnnotationReview}=require('./annotationReviewAudit');
const {createAnnotationAuditActions}=require('./vscodeAnnotationAuditActions');
const sides=['base','left','right'],labels={base:'Ancestor (base)',left:'Left branch',right:'Right branch'};
const shared=require('./vscodeReviewInputs');
const {localPath,verifySnapshots,dirtyInput,fileOverview,openSourceSnapshot,MAX_HTML,hash,exact,err}=shared;
const snapshotInputs=(vscode,files)=>shared.snapshotInputs(vscode,files,sides);
const branchOverview=inputs=>shared.branchOverview(inputs,sides);
const sourceDifferences=inputs=>Object.fromEntries(['left','right'].map(side=>[side,shared.sourceDifference(inputs.options.baseSource,inputs.options[side+'Source'])]));
function outputOverview(review){
    if(review.status!=='verified-combined-preview')return null;
    const s={filename:'Verified source candidate (not saved)',text:review.sourceCandidate,sha256:review.sourceSha256,bytes:review.sourceBytes},
        h={filename:'Verified Spectral companion candidate (not saved)',text:review.companionHtml,sha256:review.companionSha256,bytes:review.companionBytes};
    if(hash(s.text)!==s.sha256||hash(h.text)!==h.sha256)throw err('Verified output preview fingerprint mismatch.');
    const result=fileOverview(s,h,'output');
    if(!result.projectionVerified)throw err('Verified output preview projection mismatch.');
    return result;
}
function choiceLayer(actual,expected){
    if(!expected||!exact(actual,['format','reviewId','choices'])||actual.format!==expected.format||actual.reviewId!==expected.reviewId||
        !Array.isArray(actual.choices)||actual.choices.length!==expected.choices.length||actual.choices.length>1024)
        throw err('Choice list is not bound to this displayed review.');
    // Require complete exact displayed IDs in order; no unknown IDs,
    // duplicate entries, paths or arbitrary fields are accepted.
    for(let i=0;i<actual.choices.length;i++){
        const a=actual.choices[i],b=expected.choices[i];
        const allowed=expected.format==='spectral-rich-choices-v1'&&/^(?:rich-order|multi-order)-[0-9a-f]{64}$/.test(b.id)?[null,'base','left','right','left-then-right','right-then-left']:[null,'base','left','right'];
        if(!exact(a,['id','choose'])||a.id!==b.id||!allowed.includes(a.choose))throw err('Invalid conflict choice.');
    }
    return {format:actual.format,reviewId:actual.reviewId,choices:actual.choices.map(c=>({id:c.id,choose:c.choose}))};
}
function checkedChoices(message,expected){
    if(!expected||!exact(message,['format','reviewId','source','rich'])||
        message.format!==expected.format||message.reviewId!==expected.reviewId)throw err('Invalid combined choice message.');
    const source=choiceLayer(message.source,expected.source);
    const sourceChanged=source.choices.some((c,i)=>c.choose!==expected.source.choices[i].choose);
    if(sourceChanged&&message.rich!==null)throw err('Source choices changed; discard previous rich choices.');
    let rich=null;
    if(message.rich!==null){
        const prev=expected.rich?.choices??[],orderOnly=prev.filter(c=>/^multi-order-[0-9a-f]{64}$/.test(c.id));
        const mixed=prev.some(c=>/^mixed-atomic-[0-9a-f]{64}$/.test(c.id));
        if(mixed&&Array.isArray(message.rich.choices)&&message.rich.choices.length===orderOnly.length){
            rich=choiceLayer(message.rich,{...expected.rich,choices:orderOnly});
            if(!rich.choices.some((c,i)=>c.choose!==orderOnly[i].choose))throw err('Ordinary choices may only be reset when an order choice changes.');
        }else{
            rich=choiceLayer(message.rich,expected.rich);
            if(mixed&&rich.choices.some((c,i)=>/^multi-order-[0-9a-f]{64}$/.test(c.id)&&c.choose!==prev[i].choose))
                throw err('Order choices changed; discard previous ordinary choices and recompute.');
        }
    }
    return {format:expected.format,reviewId:expected.reviewId,source,rich};
}
const selectInputs=vscode=>shared.selectInputs(vscode,sides,labels,'Merge');
function mergeNavigationOffset(overview,sourceDiffs,review,side,target){
    if(!sides.includes(side))throw err('Unknown original branch.');
    if(target===null)return null;
    if(exact(target,['kind','branch','index'])&&target.kind==='branch-hunk'&&['left','right'].includes(target.branch)&&
        (side==='base'||side===target.branch)&&Number.isSafeInteger(target.index)&&target.index>=0){
        const h=sourceDiffs[target.branch]?.hunks?.[target.index];if(!h)throw err('Unknown displayed source hunk.');
        return side==='base'?h.start:h.targetStart;
    }
    if(exact(target,['kind','ordinal'])&&target.kind==='annotation'&&Number.isSafeInteger(target.ordinal)&&target.ordinal>0){
        const branch=overview[side],row=[...branch.richItems,...(branch.noteContextReview?.rows??[]),...(branch.mediaContextReview?.rows??[]),...(branch.rasterAudioContextReview?.rows??[])].find(x=>x.ordinal===target.ordinal);
        if(row?.sourceLocation&&Number.isSafeInteger(row.sourceOffset))return row.sourceOffset;
        const found=(review.sourceReview?.rich?.decisions??[]).map(d=>side==='base'?d.base:d[side]?.item).filter(Boolean).find(x=>x.ordinal===target.ordinal)?.anchor;
        if(found?.sourceMappingUnique&&found.sourceStartRange?.[0]===found.sourceStartRange?.[1]&&Number.isSafeInteger(found.sourceStartRange[0]))return found.sourceStartRange[0];
        throw err('No proven source position for the displayed original record.');
    }
    throw err('Invalid original source navigation target.');
}
function openMergeReviewPanel(vscode,context,files,preparedInput=null,provenance=null,openFidelityInitially=false){
    const input=preparedInput??snapshotInputs(vscode,files);
    if(preparedInput)verifySnapshots(vscode,input.snapshots);
    const overview=branchOverview(input),sourceDiffs=sourceDifferences(input);
    const session=randomBytes(16).toString('hex');
    let revision=1,disposed=false,busy=false,stale=false,review,pendingExport=null,exported=null,renderedLanePager=null,laneRevision=0,fidelityPanel=null;
    const compute=choices=>reviewCombined(input.htmls.base,input.htmls.left,input.htmls.right,input.options,choices);
    review=compute();
    verifySnapshots(vscode,input.snapshots);
    const exportFiles=Object.fromEntries(sides.map((side,i)=>[side,{source:input.snapshots[2*i].filename,html:input.snapshots[2*i+1].filename}]));
    const render=(value=review,rev=revision,pending=pendingExport,completed=exported,fidelityOpen=false)=>renderReviewHtml(
        pending?{status:'approval-required',review:value,approvalTemplate:pending.approval}:value,
        {webview:{session,revision:rev,branches:overview,sourceDiffs,output:outputOverview(value),exported:completed,renderedLanePaging:true,fidelityOpenForRevision:fidelityOpen===true,fidelityMergeAvailable:overview.left.projectionVerified&&overview.right.projectionVerified}});
    const ensurePage=page=>{if(Buffer.byteLength(page,'utf8')>MAX_HTML)throw err('Review exceeds webview display budget.');return page;};
    const first=render();
    if(Buffer.byteLength(first,'utf8')>MAX_HTML)throw err('Review exceeds webview display budget.');
    verifySnapshots(vscode,input.snapshots);
    const panel=vscode.window.createWebviewPanel('spectralweb.mergeReview','Spectral Merge Review',vscode.ViewColumn.Beside,
        {enableScripts:true,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:true});
    let messageSub,disposeSub,changeSub,showSub;
    const retireFidelity=()=>{try{fidelityPanel?.retire();}catch{}};
    const closeFidelity=()=>{try{fidelityPanel?.dispose();}catch{}fidelityPanel=null;};
    const close=()=>{disposed=true;closeFidelity();renderedLanePager?.retire();renderedLanePager=null;messageSub?.dispose();changeSub?.dispose();showSub?.dispose();disposeSub?.dispose();};
    const restart=createStaleReviewRestart({vscode,input,sides,labels,mode:'Merge',provenance,
        isLive:()=>stale&&!disposed,isBusy:()=>busy,
        open:(newFiles,prepared,selection)=>openMergeReviewPanel(vscode,context,newFiles,prepared,selection),
        retire:()=>panel.dispose()});
    const invalidate=()=>{
        if(disposed||stale)return;
        stale=true;revision++;retireFidelity();renderedLanePager?.retire();renderedLanePager=null;
        // Replace old verified outputs and controls with an inert page.
        panel.webview.html=restart?.page()??'<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body><h1>Merge review is stale</h1><p>A selected input changed, became unavailable, or has unsaved edits. Close this panel and run Spectral Web: Open Visual Merge Review again. Nothing was written.</p></body></html>';
    };
    const reply=(type,message)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type,session,revision,message})).catch(()=>{});};
    const check=()=>{if(disposed||stale)return false;try{verifySnapshots(vscode,input.snapshots);return true;}catch{invalidate();return false;}};
    // Both the original technical review and the faithful preview-only
    // choice controls use this exact same manifest validator, compute,
    // live snapshot recheck, revision retirement and no-write update.
    const applyPreviewChoices=(choices,expectedReview,expectedRevision,reopenFidelity=false)=>{
        if(review!==expectedReview||revision!==expectedRevision||!check())return false;
        const validated=checkedChoices(choices,review.choicesTemplate);
        const next=compute(validated);
        if(!check())return false;
        const page=ensurePage(render(next,revision+1,null,null,reopenFidelity));
        if(disposed||stale||review!==expectedReview||revision!==expectedRevision||!check())return false;
        review=next;pendingExport=null;exported=null;revision++;retireFidelity();panel.webview.html=page;
        return true;
    };
    const openCurrentFidelity=()=>{
        const rev=revision,current=review;
        if(!overview.left.projectionVerified||!overview.right.projectionVerified||!check())return;
        closeFidelity();
        fidelityPanel=openFidelityMergePanel(vscode,context,input,current,rev,
            ()=>!disposed&&!stale&&revision===rev&&review===current,{
                validate:checkedChoices,
                apply:(choices,authority)=>{
                    if(busy||disposed||stale||review!==current||revision!==rev||authority.revision!==rev||authority.reviewId!==current.reviewId)return false;
                    busy=true;
                    try{
                        if(!applyPreviewChoices(choices,current,rev,true))return false;
                        // Recreate the faithful layout from the new exact
                        // verified host revision, not old companion data.
                        // The original review already advanced, even if
                        // rendering the new rich panel fails; no files saved.
                        try{openCurrentFidelity();}
                        catch(e){reply('mergeReviewError','Choice applied to preview, but refreshed rich layout unavailable: '+(e?.message??'verification failed')+'. Return to the original review.');}
                        return true;
                    }catch{reply('mergeReviewError','Choice could not be verified. No files changed.');return false;}
                    finally{busy=false;}
                }
            });
    };
    // Full trace is recomputed only in the host on an explicit
    // native audit action. Ordinary panel never receives allRecords.
    const currentAudit=()=>{
        if(review.status!=='verified-combined-preview'||!check())return null;
        const full=reviewCombined(input.htmls.base,input.htmls.left,input.htmls.right,input.options,
            review.choicesTemplate,{includeAllOutputAnnotations:true});
        if(full.status!=='verified-combined-preview'||full.reviewId!==review.reviewId||
            full.sourceSha256!==review.sourceSha256||full.companionSha256!==review.companionSha256||
            full.outputAnnotationProvenance.evidenceSha256!==review.outputAnnotationProvenance.evidenceSha256||
            full.outputAnnotationProvenance.choicesSha256!==review.outputAnnotationProvenance.choicesSha256)
            throw err('Complete audit did not match the displayed verified output.');
        const audit=buildAnnotationReviewAudit(full);
        return check()?audit:null;
    };
    const auditActions=createAnnotationAuditActions({vscode,check,currentAudit,
        available:()=>review.status==='verified-combined-preview',checkDeclaration:checkAnnotationReview,
        defaultDirectory:path.dirname(input.snapshots[0].filename),
        defaultName:()=> 'Spectral-annotation-audit-'+review.reviewId.slice(0,12)+'.json',
        reply:(kind,message)=>reply(kind==='result'?'mergeReviewAuditResult':'mergeReviewReset',message)});
    const prepareNativeExport=async()=>{
        if(review.status!=='verified-combined-preview'||!check())return;
        const picked=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,
            title:'Spectral Merge: choose existing parent for NEW reviewed output folder',openLabel:'Choose export parent'});
        if(!picked?.length){reply('mergeReviewReset','Export cancelled; no files written.');return;}
        if(picked.length!==1)throw err('Select exactly one local parent folder.');
        const parent=localPath(picked[0]);
        if(!fs.statSync(parent).isDirectory())throw err('Select an existing local folder.');
        if(!check())return;
        // Local trusted destination, not a filename or path from webview.
        const directory=path.join(parent,'Spectral-merge-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomBytes(4).toString('hex'));
        const metadata=splitEnvelope(review.companionHtml,review.sourceCandidate).metadata;
        let name=metadata.sourceFileName;
        if(name===undefined){
            name=await vscode.window.showInputBox({title:'Source filename in new output folder',value:path.basename(input.snapshots[0].filename),
                prompt:'Choose a single local source filename. The companion will be named <source>.html.'});
            if(name===undefined){reply('mergeReviewReset','Export cancelled; no files written.');return;}
        }
        if(!check())return;
        const candidate=previewExport(exportFiles,review.choicesTemplate,directory,name);
        if(candidate.status!=='approval-required'||candidate.review.reviewId!==review.reviewId||
            candidate.review.sourceSha256!==review.sourceSha256||candidate.review.companionSha256!==review.companionSha256||
            candidate.review.outputAnnotationProvenance.evidenceSha256!==review.outputAnnotationProvenance.evidenceSha256)
            throw err('New-only export preview did not match the current verified review.');
        if(!check())return;
        const pending={directory,name,approval:candidate.approvalTemplate};
        const page=ensurePage(render(review,revision+1,pending,null));
        if(!check())return;
        pendingExport=pending;exported=null;revision++;retireFidelity();panel.webview.html=page;
    };
    const confirmNativeExport=async()=>{
        if(!pendingExport||review.status!=='verified-combined-preview'||!check())return;
        const p=pendingExport,a=p.approval;
        // This modal is a separate native user approval of the exact
        // new destination. A posted webview message alone cannot write.
        const selected=await vscode.window.showWarningMessage('Export this verified source and companion to a NEW folder?',
            {modal:true,detail:a.directory+'\n'+a.sourceName+' + '+a.companionName+'\nSource SHA-256: '+a.sourceSha256+'\nCompanion SHA-256: '+a.companionSha256+'\nOriginal inputs will not be overwritten.'},'Export verified pair');
        if(selected!=='Export verified pair'){reply('mergeReviewReset','Export cancelled; no files written.');return;}
        if(pendingExport!==p||!check())return;
        const done=previewExport(exportFiles,review.choicesTemplate,p.directory,p.name,{...a,approved:true});
        if(done.status!=='exported')throw err('Export not completed. Reopen the review before retrying.');
        // The established exclusive new-directory export wrote the
        // receipt last and verified the exact output pair and originals.
        pendingExport=null;exported={directory:done.directory,sourceName:done.sourceName,companionName:done.companionName,receiptName:done.receiptName};
        revision++;retireFidelity();
        if(!disposed&&!stale){
            try{panel.webview.html=ensurePage(render());}
            catch{vscode.window.showInformationMessage('Spectral exported the verified pair to '+done.directory+'.');}
        }
    };
    try{
        messageSub=panel.webview.onDidReceiveMessage(async m=>{
            if(stale){await restart?.handle(m);return;}
            if(disposed||stale||!m||m.session!==session||m.revision!==revision)return;
            if(m.type==='mergeRenderedLanePage'){
                // Each native review revision gets its own read-only pager;
                // merged scope exists only for the current verified output.
                if(!renderedLanePager||laneRevision!==revision){
                    renderedLanePager?.retire();
                    renderedLanePager=createMergeRenderedLanePager(input,review);laneRevision=revision;
                }
                const send=(type,payload)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type,session,revision,...payload})).catch(()=>{});};
                handleRenderedLanePageRequest(m,{pager:renderedLanePager,check,send,isBusy:()=>busy,setBusy:x=>{busy=x;},mode:'merge'});return;
            }
            if(m.type==='retireFidelityMerge'&&exact(m,['type','session','revision'])){retireFidelity();return;}
            if(busy)return;
            if(m.type==='openFidelityMerge'&&exact(m,['type','session','revision'])){
                if(!overview.left.projectionVerified||!overview.right.projectionVerified||!check())return;
                busy=true;
                try{
                    openCurrentFidelity();
                }catch(e){reply('mergeReviewError','Rich layout preview unavailable: '+(e?.message??'verification failed')+'. Source-aligned review remains available.');}
                finally{busy=false;}
                return;
            }
            if(m.type==='checkInputs'&&exact(m,['type','session','revision'])){if(check())reply('mergeReviewChecked','All six saved inputs still match.');return;}
            if(m.type==='openMergeSource'&&exact(m,['type','session','revision','side','target'])){
                busy=true;
                try{
                    const offset=mergeNavigationOffset(overview,sourceDiffs,review,m.side,m.target);
                    const opened=await openSourceSnapshot(vscode,input.snapshots[sides.indexOf(m.side)*2],offset,check);
                    if(opened.status==='opened')reply('mergeReviewChecked',opened.exactSelection===false?'Opened selected original source; exact cursor location unavailable.':'Opened selected original source.');
                }catch{reply('mergeReviewError','Original source navigation could not be verified. Nothing was written.');}
                finally{busy=false;}
                return;
            }
            if(['saveAnnotationAudit','checkAnnotationDeclarations'].includes(m.type)&&exact(m,['type','session','revision'])){
                busy=true;
                try{
                    if(m.type==='saveAnnotationAudit')await auditActions.save();else await auditActions.checkDeclarations();
                }catch(e){reply('mergeReviewError','Annotation review action was not completed: '+(e?.message??'unknown error'));}
                finally{busy=false;}
                return;
            }
            if(m.type==='prepareExport'&&exact(m,['type','session','revision'])||
                m.type==='confirmExport'&&exact(m,['type','session','revision','approved'])&&m.approved===true){
                busy=true;
                try{if(m.type==='prepareExport')await prepareNativeExport();else await confirmNativeExport();}
                catch(e){reply('mergeReviewError','Export was not completed: '+(e?.message??'unknown error'));}
                finally{busy=false;}
                return;
            }
            if(m.type!=='applyChoices'||!exact(m,['type','session','revision','choices']))return;
            busy=true;
            try{
                applyPreviewChoices(m.choices,review,revision);
            }catch{reply('mergeReviewError','Choice could not be verified. No files changed. Check the current review and try again.');}
            finally{busy=false;}
        });
        // Dirty in-memory edits invalidate immediately. Saved external
        // edits are rechecked on focus and on each explicit review action.
        changeSub=vscode.workspace.onDidChangeTextDocument?.(e=>{
            if(e.document?.isDirty&&dirtyInput(vscode,input.snapshots))invalidate();
        });
        showSub=panel.onDidChangeViewState?.(e=>{if(e.webviewPanel.visible&&!busy&&!stale)check();});
        disposeSub=panel.onDidDispose(close);
        context.subscriptions.push(panel);
        if(!stale){
            panel.webview.html=first;
            if(openFidelityInitially===true){
                try{openCurrentFidelity();}
                catch(e){reply('mergeReviewError','Rich layout preview unavailable: '+(e?.message??'verification failed')+'. Source-aligned review remains available.');}
            }
        }
        return panel;
    }catch(e){close();panel.dispose();throw e;}
}
async function openVisualMergeReview(vscode,context){
    try{
        const files=await selectInputs(vscode);
        if(!files)return;
        return openMergeReviewPanel(vscode,context,files,null,'explicit');
    }catch(e){vscode.window.showWarningMessage('Spectral Merge: '+(e?.message??'Review could not be opened.'));}
}
async function openPairedVisualMergeReview(vscode,context){
    try{
        const selected=await shared.selectConventionalPairs(vscode,sides,labels,'Merge');
        if(selected)return openMergeReviewPanel(vscode,context,selected.files,selected.input,'paired');
    }catch(e){vscode.window.showWarningMessage('Spectral Paired Merge: '+(e?.message??'Review could not be opened.'));}
}
module.exports={openVisualMergeReview,openPairedVisualMergeReview,openMergeReviewPanel,selectInputs,checkedChoices,snapshotInputs,branchOverview,sourceDifferences,outputOverview,mergeNavigationOffset};
