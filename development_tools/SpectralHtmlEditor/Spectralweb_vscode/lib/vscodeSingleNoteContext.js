'use strict';

// Current explanation inspection uses explicitly picked saved files, or a
// separately confirmed conventional active-document pair. All authority
// lives in the host, never paths or offsets from the UI.
const fs=require('node:fs'),path=require('node:path'),{randomBytes}=require('node:crypto');
const {buildSingleNoteContextAudit,noteContextAuditView,buildSingleExplanationContextAudit,explanationContextAuditView}=require('./singleNoteContextAudit');
const {renderSingleNoteContextHtml,renderSingleExplanationContextHtml}=require('./singleNoteContextPage');
const {serializeAudit}=require('./annotationReviewAudit');
const {writeNewAudit}=require('./vscodeAnnotationAuditFiles');
const {localPath,snapshotInputs,verifySnapshots,dirtyInput,selectInputs,openSourceSnapshot,exact,MAX_HTML,err}=require('./vscodeReviewInputs');
const sides=['current'],labels={current:'Current document'};
function distinctPair(input){
    const [s,h]=input.snapshots;
    if(s.canonical===h.canonical||s.identity===h.identity)throw err('Source and companion must be distinct local files.');
    return {source:s.text,sourceSha256:s.sha256,html:h.text,htmlSha256:h.sha256};
}
function navigationOffset(view,target,sourceLength){
    if(target===null)return null;
    if(!exact(target,['kind','ordinal'])||(target.kind!=='note'&&(!['svg','img','audio'].includes(target.kind)||!view.mediaQueue))||!Number.isSafeInteger(target.ordinal)||target.ordinal<=0)
        throw err('Invalid captured explanation navigation target.');
    const queue=target.kind==='note'?view.queue:view.mediaQueue;
    const record=queue.rows.find(x=>x.ordinal===target.ordinal&&x.kind===target.kind);
    if(!record?.sourceLocation||!Number.isSafeInteger(record.sourceOffset)||record.sourceOffset<0||record.sourceOffset>sourceLength)
        throw err('No proven source position for this displayed annotation.');
    return record.sourceOffset;
}
function openContextPanel(vscode,context,files,explanations,capturedInput=null){
    const subject=explanations?'explanation':'note',capital=explanations?'Explanation':'Note',plural=explanations?'Explanations':'Notes';
    const commandPrefix='Single'+capital,statusType=explanations?'singleExplanationStatus':'singleNoteStatus';
    const build=explanations?buildSingleExplanationContextAudit:buildSingleNoteContextAudit;
    const asView=explanations?explanationContextAuditView:noteContextAuditView;
    const render=explanations?renderSingleExplanationContextHtml:renderSingleNoteContextHtml;
    const input=capturedInput??snapshotInputs(vscode,files,sides);
    if(capturedInput)verifySnapshots(vscode,input.snapshots);
    const pair=distinctPair(input);
    const audit=build(pair);
    // Do not display a complete inspection that cannot emit its full JSON.
    serializeAudit(audit);
    const view=asView(audit),session=randomBytes(16).toString('hex'),revision=1;
    const [source,companion]=input.snapshots;
    const page=render(audit,{webview:{session,revision,sourceName:path.basename(source.filename),companionName:path.basename(companion.filename)}});
    if(Buffer.byteLength(page,'utf8')>MAX_HTML)throw err(capital+' inspection exceeds webview display budget.');
    verifySnapshots(vscode,input.snapshots);
    const panel=vscode.window.createWebviewPanel('spectralweb.single'+capital+'Context','Spectral Captured '+plural,vscode.ViewColumn.Beside,
        {enableScripts:true,enableCommandUris:false,localResourceRoots:[],retainContextWhenHidden:true});
    let disposed=false,stale=false,busy=false,messageSub,disposeSub,changeSub,saveSub,showSub;
    const close=()=>{disposed=true;messageSub?.dispose();changeSub?.dispose();saveSub?.dispose();showSub?.dispose();disposeSub?.dispose();};
    const invalidate=()=>{
        if(stale||disposed)return;
        stale=true;
        panel.webview.html='<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"></head><body><h1>'+capital+' inspection is stale</h1><p>A selected input changed, became unavailable, or has unsaved edits. Close and reopen Spectral Web: Inspect Captured '+plural+'. No source or companion was written.</p></body></html>';
    };
    const check=()=>{if(disposed||stale)return false;try{verifySnapshots(vscode,input.snapshots);return true;}catch{invalidate();return false;}};
    const reply=(kind,message)=>{if(!disposed&&!stale)void Promise.resolve(panel.webview.postMessage({type:statusType,session,revision,kind,message})).catch(()=>{});};
    async function save(){
        if(!check())return;
        const name='Spectral-'+subject+'-context-audit-'+view.binding.inspectionId.slice(0,12)+'.json';
        const uri=await vscode.window.showSaveDialog({title:'Save complete current '+subject+' inspection as a NEW JSON file (no overwrite)',saveLabel:'Save new audit',
            filters:{JSON:['json']},defaultUri:vscode.Uri.file(path.join(path.dirname(source.filename),name))});
        if(!uri){reply('reset','Audit save cancelled; no files written.');return;}
        if(!check())return;
        const current=build(distinctPair(input));
        if(JSON.stringify(current.binding)!==JSON.stringify(view.binding))throw err('Complete audit did not match the displayed exact inspection.');
        const json=serializeAudit(current);
        if(!check())return;
        const written=writeNewAudit(uri,json);
        if(!check()){
            vscode.window.showWarningMessage('Created exact captured '+subject+' inspection at '+written.filename+' but a selected original has changed. Reopen before treating it as current evidence.');
            return;
        }
        reply('result','Saved complete current '+subject+' inspection: '+current.binding.recordCount+' '+subject+' records. '+written.filename+
            ' · audit file SHA-256 '+written.sha256+'. Observations only; no declaration or approval.');
    }
    try{
        messageSub=panel.webview.onDidReceiveMessage(async m=>{
            if(disposed||stale||busy||!m||m.session!==session||m.revision!==revision)return;
            if(exact(m,['type','session','revision'])&&m.type==='check'+commandPrefix+'Inputs'){
                if(check())reply('checked','Both saved originals still match.');return;
            }
            if(exact(m,['type','session','revision'])&&m.type==='save'+commandPrefix+'Audit'){
                busy=true;
                try{await save();}
                catch(e){reply('error','Current '+subject+' audit was not completed: '+(e?.message??'unknown error'));}
                finally{busy=false;}
                return;
            }
            if(!exact(m,['type','session','revision','target'])||m.type!=='open'+commandPrefix+'Source')return;
            busy=true;
            try{
                const offset=navigationOffset(view,m.target,source.text.length);
                const opened=await openSourceSnapshot(vscode,source,offset,check);
                if(opened.status==='opened')reply('result',opened.exactSelection===false?'Opened selected source; exact cursor location unavailable.':'Opened selected source.');
            }catch{reply('error','Source navigation could not be verified. Nothing was written.');}
            finally{busy=false;}
        });
        changeSub=vscode.workspace.onDidChangeTextDocument?.(e=>{if(e.document?.isDirty&&dirtyInput(vscode,input.snapshots))invalidate();});
        saveSub=vscode.workspace.onDidSaveTextDocument?.(()=>{if(!busy)check();});
        showSub=panel.onDidChangeViewState?.(e=>{if(e.webviewPanel.visible&&!busy)check();});
        disposeSub=panel.onDidDispose(close);context.subscriptions.push(panel);
        if(!stale)panel.webview.html=page;return panel;
    }catch(e){close();panel.dispose();throw e;}
}
function openSingleNotePanel(vscode,context,files){return openContextPanel(vscode,context,files,false);}
function openSingleExplanationPanel(vscode,context,files){return openContextPanel(vscode,context,files,true);}
async function openInspection(vscode,context,suggestedUri,explanations){
    const plural=explanations?'Explanations':'Notes';
    try{
        if(vscode.workspace.isTrusted===false)throw err('Open the local project in a trusted workspace to inspect captured '+plural.toLowerCase()+'.');
        // The existing source is a suggestion only: the actual two
        // paths are still explicitly selected in native file dialogs.
        let sourceSuggestion;
        const uri=suggestedUri??vscode.window.activeTextEditor?.document?.uri;
        try{if(uri&&fs.lstatSync(localPath(uri)).isFile())sourceSuggestion=uri;}catch{}
        const files=await selectInputs(vscode,sides,labels,(explanations?'Explanation':'Note')+' context inspection',{sourceSuggestion});
        if(!files)return;
        return openContextPanel(vscode,context,files,explanations);
    }catch(e){vscode.window.showWarningMessage('Spectral Captured '+plural+': '+(e?.message??'Inspection could not be opened.'));}
}
function openSingleNoteInspection(vscode,context,uri){return openInspection(vscode,context,uri,false);}
function openSingleExplanationInspection(vscode,context,uri){return openInspection(vscode,context,uri,true);}
function activeSavedSource(vscode,provider){
    if([...provider.htmlFirstPanels.values()].some(c=>c.panel.active))
        throw err('Save the HTML-only editor as a source/HTML pair first, or use the explicit two-file inspection.');
    const active=[...provider.panelsByDocument.values()].filter(p=>p.active);
    if(active.length){
        const controls=[...provider.sipControls.values()].filter(c=>c.panel===active[0]&&c.current());
        if(active.length!==1||controls.length!==1)throw err('Focus a single ready Spectral rich editor.');
        return controls[0].document;
    }
    return vscode.window.activeTextEditor?.document;
}
async function openActiveExplanationInspection(vscode,context,provider){
    try{
        if(vscode.workspace.isTrusted===false)throw err('Open the local project in a trusted workspace.');
        const document=activeSavedSource(vscode,provider);
        if(!document||document.isUntitled||document.isDirty)
            throw err('Focus a named, saved source or rich editor with no unsaved source edits.');
        const filename=localPath(document.uri);
        const companion=vscode.Uri.file(filename+'.html');
        if(!fs.existsSync(companion.fsPath))
            throw err('No conventional source + .html companion. Use Spectral Web: Inspect Captured Explanations to select files explicitly.');
        const files={current:{source:document.uri,html:companion}};
        const input=snapshotInputs(vscode,files,sides);
        distinctPair(input);
        const [s,h]=input.snapshots;
        const approved=await vscode.window.showWarningMessage('Inspect the saved explanation pair?',{
            modal:true,detail:'Read-only inspection of saved files, not unsaved rich drafts. No source or companion is written.\n\nSource: '+JSON.stringify(s.filename)+'\nSHA-256: '+s.sha256+'\n\nCompanion: '+JSON.stringify(h.filename)+'\nSHA-256: '+h.sha256
        },'Inspect saved pair');
        if(approved!=='Inspect saved pair')return;
        // Confirmation covers these exact captures, never a later re-read
        // with changed file identity or content.
        return openContextPanel(vscode,context,files,true,input);
    }catch(e){vscode.window.showWarningMessage('Spectral Saved Explanations: '+(e?.message??'Inspection could not be opened.'));}
}
module.exports={openSingleNoteInspection,openSingleNotePanel,openSingleExplanationInspection,openSingleExplanationPanel,openActiveExplanationInspection,navigationOffset};
