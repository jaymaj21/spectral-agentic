'use strict';

// Consistent native-picker workflow for both exact merge and two-way
// comparisons. Comparison-specific host builders verify their original
// inputs and evidence; only a trusted fixed message invokes these
// actions and no picker path, content or command comes from a webview.
const path=require('node:path');
const {dirtyInput}=require('./vscodeReviewInputs');
const {parseAnnotationReview,serializeAudit}=require('./annotationReviewAudit');
const {readDeclaredReview,verifyDeclaredReview,writeNewAudit}=require('./vscodeAnnotationAuditFiles');
function createAnnotationAuditActions({vscode,available,check,currentAudit,checkDeclaration,defaultDirectory,defaultName,reply}){
    async function save(){
        if(!available()||!check())return;
        const defaultUri=vscode.Uri?.file?.(path.join(defaultDirectory,defaultName()));
        const uri=await vscode.window.showSaveDialog({title:'Save complete annotation audit as a NEW JSON file (no overwrite)',saveLabel:'Save new audit',
            filters:{JSON:['json']},...(defaultUri?{defaultUri}:{})});
        if(!uri){reply('reset','Audit save cancelled; no files written.');return;}
        if(!check())return;
        const audit=currentAudit();
        if(!audit||!check())return;
        const text=serializeAudit(audit);
        if(!check())return;
        const written=writeNewAudit(uri,text);
        if(!check()){
            vscode.window.showWarningMessage('Created exact captured audit at '+written.filename+' but an original has changed. Reopen the review before using it as current evidence.');
            return;
        }
        reply('result','Saved complete audit: '+audit.binding.recordCount+' records, all initially unreviewed. '+written.filename+
            ' · audit file SHA-256 '+written.sha256+'. Separate from export approval.');
    }
    async function checkDeclarations(){
        if(!available()||!check())return;
        const picked=await vscode.window.showOpenDialog({canSelectFiles:true,canSelectFolders:false,canSelectMany:false,
            title:'Check declared annotation review JSON against the current exact comparison',openLabel:'Check declarations',filters:{JSON:['json']}});
        if(!picked?.length){reply('reset','Review check cancelled; no files written.');return;}
        if(picked.length!==1)throw Error('Select exactly one local review JSON file.');
        if(!check())return;
        const declared=readDeclaredReview(picked[0]);
        if(dirtyInput(vscode,[declared]))throw Error('Selected declaration has unsaved edits. Save it, then check again.');
        const audit=currentAudit();
        if(!audit||!check())return;
        const receipt=checkDeclaration(audit,parseAnnotationReview(declared.text));
        verifyDeclaredReview(declared);
        if(dirtyInput(vscode,[declared]))throw Error('Selected declaration has unsaved edits. Check again.');
        if(!check())return;
        const s=receipt.summary;
        reply('result','Declaration check: '+s.reviewed+' marked reviewed, '+s.unreviewed+' unreviewed, '+s.needsRework+
            ' needs rework; '+receipt.binding.recordCount+' total. Receipt SHA-256 '+receipt.receiptSha256+
            '. Reviewer declarations only; no correctness or export approval claim.');
    }
    return {save,checkDeclarations};
}
module.exports={createAnnotationAuditActions};
