'use strict';
// Native user workflow: select one saved ancestor, assign selected note IDs,
// verify and approve one new isolated pair. No remote channel or live editing.
const path=require('node:path');
const {guard,pick}=require('./vscodeSourceProposalReview');
const {readLocalReviewSnapshot,verifyLocalSnapshots}=require('./vscodeReviewInputs');
const {parentSnapshot,folderName,display}=require('./vscodeLiteralSourceExport');
const {reviewLegacyNoteIdentity}=require('./legacyNoteIdentityPromotion');
const {splitEnvelope}=require('./semanticCompanionEnvelope');
const {prepareIdentityExport}=require('./legacyNoteIdentityExport');
const {writeReviewedPair}=require('./semanticMergeExport');
const button='Export prepared ancestor';
async function prepareLegacyNoteAncestor(vscode,provider){
    const uris=[],saved=[],before=[];let parent, parentUri,publishing=false;
    const recheck=()=>{
        const now=guard(vscode,provider,uris);
        if(now.some((v,i)=>v.physical!==before[i]?.physical||v.canonical!==before[i]?.canonical))
            throw Error('Selected ancestor identity changed. Rerun with fresh saved originals.');
        verifyLocalSnapshots(saved);
        if(parent){
            const n=parentSnapshot(parentUri);
            if(n.identity!==parent.identity||n.canonical!==parent.canonical)throw Error('Output parent changed.');
        }
    };
    async function next(label,filters,kind){
        recheck();const uri=await pick(vscode,label,filters);if(!uri)return false;
        recheck();uris.push(uri);const now=guard(vscode,provider,uris);
        if(before.some((v,i)=>v.physical!==now[i].physical||v.canonical!==now[i].canonical))throw Error('Selected ancestor identity changed.');
        before.push(now.at(-1));saved.push(readLocalReviewSnapshot(now.at(-1).filename,kind));recheck();return true;
    }
    try{
        if(!await next('Select saved common ancestor source',undefined,'source'))return;
        if(!await next('Select saved ancestor Spectral companion',{HTML:['html','htm']},'html'))return;
        const [S,H]=saved;
        if(splitEnvelope(H.text,S.text).metadata.sourceFileName!==path.basename(S.filename))throw Error('Selected companion sourceFileName does not match the chosen source basename.');
        const review=reviewLegacyNoteIdentity(H.text,S.text,S.sha256);
        if(review.status==='blocked')throw Error(review.reason);
        if(!review.candidates.length){await vscode.window.showInformationMessage('Spectral: no eligible anonymous legacy notes. No files written.');return;}
        const rows=review.candidates.map(r=>({label:'Legacy note '+r.ordinal+' · '+(r.sourceMappingUnique?'line '+r.sourceLine:'source position uncertain'),
            description:'Assign '+r.proposedId,detail:display(r.notePreview),picked:false}));
        const selected=await vscode.window.showQuickPick(rows,{title:'Prepare stable note IDs in one common ancestor',placeHolder:'Select notes individually before branching; no implicit identity migration',canPickMany:true,matchOnDetail:true,matchOnDescription:true});
        if(selected===undefined||Array.isArray(selected)&&selected.length===0)return;
        if(!Array.isArray(selected)||selected.some(r=>!rows.includes(r))||new Set(selected).size!==selected.length)throw Error('Invalid or duplicate note selection.');
        const chosen=new Set(selected.map(r=>rows.indexOf(r)));
        const manifest={...review.choiceTemplate,choices:review.choiceTemplate.choices.map((c,i)=>({...c,assign:chosen.has(i)}))};
        recheck();
        const parents=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,openLabel:'Select existing isolated output parent (outside input folders and repositories)'});
        if(parents===undefined||parents.length===0)return;
        if(!Array.isArray(parents)||parents.length!==1)throw Error('Select exactly one output parent.');
        parentUri=parents[0];parent=parentSnapshot(parentUri);recheck();
        const name=await vscode.window.showInputBox({title:'New prepared ancestor folder',prompt:'Enter a NEW isolated folder name',validateInput:folderName});
        if(name===undefined)return;
        if(folderName(name))throw Error(folderName(name));recheck();
        const {prepared,evidence}=prepareIdentityExport({source:S.filename,companion:H.filename,outputDir:path.join(parent.filename,name)},
            {manifest,sourceSha256:S.sha256,companionSha256:H.sha256,recheck});
        const a=prepared.approvalTemplate;
        const detail=[
            'Selected '+evidence.assigned.length+' of '+review.candidates.length+' eligible notes; '+review.skippedAnonymousOrdinals.length+' unsupported anonymous notes unchanged.',
            'Only exact ID attributes added. '+evidence.proof.originalInventoryCount+' original editor records retained; exact inverse verified.',
            'Source SHA-256 (unchanged): '+a.sourceSha256,
            'Original companion SHA-256: '+a.originalCompanionSha256,
            'Prepared companion SHA-256: '+a.companionSha256,
            'New folder: '+display(a.directory),
            'Use this SAME prepared snapshot as the base of future branches. This cannot establish identity after branches have already diverged.',
            'Original saved files, live editors and Git stay unchanged. Existing source URI, save provenance and active markup are retained, not sanitized. Review before opening.'
        ].join('\n\n');
        prepared.recheckInputs();
        if(await vscode.window.showWarningMessage('Export a new ancestor with these explicit stable note IDs?',{modal:true,detail},button)!==button)return;
        prepared.recheckInputs();publishing=true;
        const published=writeReviewedPair(prepared,{...a,approved:true});
        try{await vscode.window.showInformationMessage('Spectral: prepared ancestor exported to '+display(published.directory)+'. Original files unchanged.');}catch{}
        return published;
    }catch(e){
        let message=display(e?.message??'Unable to verify prepared ancestor.').slice(0,900);
        try{await vscode.window.showWarningMessage('Spectral: '+message+(publishing?' Inspect the reported output location if anything remains.':' No files written.'));}catch{}
    }
}
module.exports={prepareLegacyNoteAncestor};
