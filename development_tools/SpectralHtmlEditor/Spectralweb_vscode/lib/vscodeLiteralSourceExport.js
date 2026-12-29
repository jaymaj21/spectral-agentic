'use strict';
// Separate native local command. Explicit file/destination pickers and
// native approval only; no message bridge, native edit, Save or execution.
const fs=require('node:fs'),path=require('node:path');
const {selectProposalInputs}=require('./vscodeSourceProposalReview');
const {localPath,readLocalReviewSnapshot,verifyLocalSnapshots}=require('./vscodeReviewInputs');
const {readLocalAssetSnapshot,requireSameAsset}=require('./sipLocalAssetSnapshot');
const {MAX_FRAME_BYTES}=require('./sipProtocol');
const {prepareLiteralExport}=require('./literalSourceExport');
const {writeReviewedPair}=require('./semanticMergeExport');
const comparable=p=>process.platform==='win32'?path.resolve(p).toLowerCase():path.resolve(p);
const button='Export new isolated pair';
function parentSnapshot(uri){
    const filename=localPath(uri),canonical=fs.realpathSync(filename),st=fs.lstatSync(filename,{bigint:true});
    if(!st.isDirectory()||/^[\\/]{2}/.test(canonical)||comparable(canonical)!==comparable(filename))
        throw Error('Choose an existing real local output parent, not an alias or symlink.');
    return {filename,canonical:comparable(canonical),identity:[st.dev,st.ino,st.birthtimeNs??st.birthtimeMs].map(String).join(':')};
}
function folderName(name){
    if(typeof name!=='string'||!/^[\p{L}\p{N}_][\p{L}\p{N}_. -]{0,119}$/u.test(name)||
        /[ .]$/.test(name)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))
        return 'Enter a portable single new folder name, no path/separators or reserved name.';
}
const display=s=>JSON.stringify(String(s)).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,c=>c.split('').map(x=>'\\u'+x.charCodeAt(0).toString(16).padStart(4,'0')).join(''));
async function exportIsolatedLiteralProposal(vscode,provider){
    let publishing=false;
    try{
        const selection=await selectProposalInputs(vscode,provider);if(!selection)return;
        const [source,companion,items]=selection.before.map(v=>v.filename);
        // Pin the exact saved bytes before asking for a destination.
        const saved=[readLocalReviewSnapshot(source,'source'),readLocalReviewSnapshot(companion,'html')];
        const request=readLocalAssetSnapshot(items,{maxBytes:MAX_FRAME_BYTES,label:'Asset'});
        let parentUri,parent;
        const recheck=()=>{
            selection.recheck();
            verifyLocalSnapshots(saved);
            requireSameAsset(request,readLocalAssetSnapshot(items,{maxBytes:MAX_FRAME_BYTES,label:'Asset'}),'Asset');
            if(parent){
                const now=parentSnapshot(parentUri);
                if(now.identity!==parent.identity||now.canonical!==parent.canonical)
                    throw Error('Selected output parent changed after selection.');
            }
        };
        recheck();
        const parents=await vscode.window.showOpenDialog({canSelectFiles:false,canSelectFolders:true,canSelectMany:false,openLabel:'Select existing isolated output parent (outside input folders and repositories)'});
        if(parents===undefined||parents.length===0)return;
        if(!Array.isArray(parents)||parents.length!==1)throw Error('Select exactly one local output parent.');
        parentUri=parents[0];parent=parentSnapshot(parentUri);recheck();
        const name=await vscode.window.showInputBox({title:'New isolated folder',prompt:'Enter a new folder name (never an existing folder)',validateInput:folderName});
        if(name===undefined)return;
        if(folderName(name))throw Error(folderName(name));recheck();
        const outputDir=path.join(parent.filename,name);
        const result=prepareLiteralExport({source,companion,items,outputDir,legacy:selection.legacy,documentEol:selection.documentEol},
            {verifyAdditional:recheck});
        const {prepared,proof,annotationContext,insertionCount,insertionPreview}=result,a=prepared.approvalTemplate;
        const detail=[
            'New folder: '+display(a.directory),
            'Source input: '+display(source)+'\nCompanion input: '+display(companion)+'\nItems input: '+display(items),
            'Proposed source '+display(a.sourceName)+' ('+a.sourceBytes+' bytes)\nSHA-256: '+a.sourceSha256,
            'Proposed companion '+display(a.companionName)+' ('+a.companionBytes+' bytes)\nSHA-256: '+a.companionSha256,
            'Original source SHA-256: '+a.originalSourceSha256+'\nOriginal companion SHA-256: '+a.originalCompanionSha256+'\nItems SHA-256: '+a.itemsFileSha256,
            'Insertion items: '+insertionCount+'; retained rich records: '+proof.inventoryRecords+'; context changed: '+annotationContext.summary.contextChanged+'; mapping uncertain: '+annotationContext.summary.mappingUncertain+'.',
            'Literal additions (bounded preview, original source indices):\n'+insertionPreview.map(i=>i.line+'.'+i.column+' · '+i.bytes+' bytes · '+display(i.text)+(i.clipped?' [clipped]':'')).join('\n')+(insertionCount>insertionPreview.length?'\nAdditional insertions not shown: '+(insertionCount-insertionPreview.length):''),
            'For the complete insertion text and surrounding context, cancel if necessary and run Spectral Web: Review Literal Source Insertion Proposal first.',
            'Mode: '+a.mappingMode+'; document EOL: '+(a.documentEol??'verbatim only')+'.',
            'This creates a new isolated snapshot plus a verification receipt. Original source, companion, editor and Git remain unchanged. Original active markup and metadata are retained, not sanitized. Review before opening; this is not Save or a live edit.'
        ].join('\n\n');
        prepared.recheckInputs();
        const choice=await vscode.window.showWarningMessage('Export the exact verified source and companion to a NEW isolated folder?',{modal:true,detail},button);
        if(choice!==button)return;
        // This approval only authorizes the exact host-captured template.
        prepared.recheckInputs();publishing=true;
        const published=writeReviewedPair(prepared,{...a,approved:true});
        try{await vscode.window.showInformationMessage('Spectral: exported verified isolated pair to '+display(published.directory)+'. Originals unchanged.');}catch{/* already verified and committed */}
        return published;
    }catch(error){
        // A post-creation failure can retain uncertain/foreign output. No
        // "no files written" claim after entering publication.
        const message=error?.message??'Unable to verify the isolated proposal.';
        const detail=String(message).replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,c=>c.split('').map(x=>'\\u'+x.charCodeAt(0).toString(16).padStart(4,'0')).join('')).slice(0,800);
        try{await vscode.window.showWarningMessage('Spectral: '+detail+(publishing?' Inspect the reported output location if anything remains.':' No files written.'));}catch{}
    }
}
module.exports={exportIsolatedLiteralProposal,parentSnapshot,folderName,display};
