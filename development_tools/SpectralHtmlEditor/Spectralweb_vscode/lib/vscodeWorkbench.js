'use strict';
// Native, local-user command launcher only. There is no data-driven command
// name, webview/remote bridge, permission grant or file access here. Existing
// handlers retain their own checks and native authorization dialogs.
const action=(label,description,detail,command,target='independent',withSave=null)=>Object.freeze({label,description,detail,command,target,withSave});
const category=(label,description,detail,actions)=>Object.freeze({label,description,detail,actions:Object.freeze(actions)});
const CATEGORIES=Object.freeze([
    category('Edit & explain','Open, explain and save your document','Works with the current source or rich editor.',[
        action('Open rich editor','Current source','Open the selected source with its Spectral HTML companion. Reconciliation may retain a recovery copy.','spectralweb.openRichEditor','source'),
        action('Inspect captured explanations','Read-only review','Inspect saved note, diagram, styled text or media context; optional new audit from the review.','spectralweb.inspectCapturedExplanations'),
        action('Record audio explanation','Edit rich layer','Record from the microphone after local confirmation; source remains plain.','spectralweb.insertAudioRecording','rich'),
        action('Save rich HTML layer','Current companion','Explicitly save the current rich companion through the ordinary guarded save path.','spectralweb.saveRichLayer','rich'),
        action('Inspect saved explanations for active pair','Confirm current saved pair','Use the focused source or rich editor and its conventional .html companion; unsaved drafts are not included.','spectralweb.inspectActiveExplanations','activePair')
    ]),
    category('Review & merge','Compare saved files or Git history','Review source and explanation changes separately; originals stay untouched during review.',[
        action('Visual diff · two saved versions','Review; optional new audit','Select two saved source/HTML pairs, compare code and enrichments.','spectralweb.openVisualDiffReview'),
        action('Visual merge · three saved versions','Review; optional new pair','Select base/left/right; resolve source and rich conflicts, then explicitly approve an isolated export.','spectralweb.openVisualMergeReview'),
        action('Saved working copy vs Git','Review; optional new audit','Compare the saved pair (not staged or unsaved content) to a pinned revision.','spectralweb.openWorkingDiffReview'),
        action('Historical visual diff','Review; optional new audit','Compare two pinned local Git revisions, without a checkout.','spectralweb.openHistoricalDiffReview'),
        action('Historical visual merge','Review; optional new pair','Choose base/left/right local Git revisions, resolve conflicts and explicitly approve a new isolated pair.','spectralweb.openHistoricalMergeReview'),
        action('Paired visual diff · conventional .html companions','Two source picks + confirmation','Select two saved source files and verify their conventional .html companions before opening read-only review.','spectralweb.openPairedVisualDiffReview'),
        action('Paired visual merge · conventional .html companions','Three source picks + confirmation','Select base/left/right sources, verify their conventional .html companions and explicitly confirm the paired review.','spectralweb.openPairedVisualMergeReview'),
        action('Historical diff · moved or renamed pairs','Review; explicit paths','Select independent source and companion paths for each committed revision. No automatic rename inference.','spectralweb.openMappedHistoricalDiffReview'),
        action('Saved working diff · moved or renamed pair','Review; explicit paths','Select baseline and saved source/companion paths independently; no staged or unsaved or fabricated inputs.','spectralweb.openMappedWorkingDiffReview'),
        action('Historical merge · moved or renamed pairs','Review; optional new isolated pair','Select source/HTML paths of the common ancestor and both branches independently. Preserve outer-shell safety and review conflicts before export.','spectralweb.openMappedHistoricalMergeReview'),
        action('Native renamed identity merge preview','Preview only · no export','Explicitly select a native branch filename and URI identity, then review source and rich conflicts. No checkout, audit or output writes.','spectralweb.openRelocatedHistoricalMergeReview'),
        action('Native renamed identity merge + isolated export','Review; optional new isolated pair','Explicit identity, source and rich choices followed by a separate native approval for new outside-repository output only.','spectralweb.openRelocatedHistoricalMergeExportReview'),
        action('Prepare stable legacy note IDs','New isolated ancestor','Explicitly prepare a shared saved ancestor before branching; original source and annotations stay untouched.','spectralweb.prepareLegacyNoteAncestor')
    ]),
    category('Source proposals','Preview literal AI source insertions','Inspect effects on code and explanations before any separate publication.',[
        action('Review literal source insertion','Read-only','Select saved source, companion and insertion-items JSON; verify candidate offsets and inverse.','spectralweb.reviewSourceProposal'),
        action('Check native insertion readiness','Read-only','Verify compatibility with the saved native TextDocument; no edit is applied.','spectralweb.reviewNativeSourceReadiness'),
        action('Review explanation impact','Read-only','Inspect changed or uncertain source context with risk-prioritized explanation rows.','spectralweb.reviewLiteralAnnotationImpact'),
        action('Save complete impact audit','Create NEW JSON only','Write all ordered impact records after choosing a new local filename; no source/companion writes.','spectralweb.saveLiteralImpactAudit'),
        action('Export isolated literal proposal','Create NEW pair only','Explicitly approve complete source and companion candidate in a separate fresh folder. No live edit.','spectralweb.exportIsolatedLiteralProposal'),
        action('Review and insert literal source','Local unsaved edit','Select a bounded JSON proposal, review every addition and explicitly adopt into clean native and rich editors; no automatic Save.','spectralweb.reviewAndInsertLiteralSource','rich'),
        action('Start AI source proposal session','Proposal-only; no edit','Give an AI a token to stage one bounded literal source proposal, never direct source mutation or Save.','spectralweb.startSipSourceProposalSession','rich'),
        action('Review incoming source proposal','Explicit local approval','Revoke the proposal token, verify exact current source and rich view, and offer complete local review.','spectralweb.reviewIncomingSourceProposal','rich'),
        action('Stop source proposal session','Discard pending proposal','Revoke this source-only proposal token and listener without editing the document.','spectralweb.stopSipSourceProposalSession','rich')
    ]),
    category('AI augmentation','Secure local SIP/1 sessions','Use the documented typed protocol with a named rich editor. No source edits or arbitrary evaluation.',[
        action('Notes only','Narrowest permission','Insert source-neutral native notes at verified positions or editor edges.','spectralweb.startSipNoteSession','rich','spectralweb.startSipNoteSaveSession'),
        action('Notes + static SVG','Diagram permission','Also insert validated static SVG diagrams.','spectralweb.startSipDiagramSession','rich','spectralweb.startSipDiagramSaveSession'),
        action('Styled explanations','Notes, SVG, styled text','Also insert bounded literal formatted text.','spectralweb.startSipExplanationSession','rich','spectralweb.startSipExplanationSaveSession'),
        action('Image explanations','Include static PNG','Also insert bounded validated static PNG.','spectralweb.startSipImageSession','rich','spectralweb.startSipImageSaveSession'),
        action('Audio explanations','Include PCM WAV','Also insert bounded inline PCM WAV audio.','spectralweb.startSipAudioSession','rich','spectralweb.startSipAudioSaveSession'),
        action('Staged media explanations','Larger bounded assets','Also stage supported PNG/WAV in memory within existing limits.','spectralweb.startSipStagedMediaSession','rich','spectralweb.startSipStagedMediaSaveSession'),
        action('Stop typed SIP session','Revoke current editor session','Close the active rich editor’s typed command listener.','spectralweb.stopSipNoteSession','rich')
    ])
]);
const SAVE_OPTIONS=Object.freeze([
    Object.freeze({label:'Insert only (recommended)',description:'No remote Save grant',detail:'You save the rich document manually later.'}),
    Object.freeze({label:'Insert + current-file Save',description:'Separate Save grant',detail:'Only the bound named document’s normal rich companion, when source is already confirmed saved. No Save As or source edits.'})
]);
const display=({label,description,detail})=>({label,description,detail});
// VS Code returns the selected item from the offered array. Use the array
// position, not an ID/label supplied by the selection or injected arguments.
async function choose(vscode,options,title,placeHolder){
    const offered=options.map(display);
    const selected=await vscode.window.showQuickPick(offered,{title,placeHolder,matchOnDescription:true,matchOnDetail:true,
        canPickMany:false,ignoreFocusOut:false});
    if(selected===undefined)return -1;
    return offered.indexOf(selected);
}
function activeRich(provider){
    const active=[...provider.panelsByDocument.entries()].filter(([,panel])=>panel.active===true);
    return active.length===1?active[0]:null;
}
async function openSpectralWorkbench(vscode,provider){
    // Never silently retarget a current-document action while navigating
    // menus. Independent saved-file review remains available from anywhere.
    const originalRich=activeRich(provider),originalSource=vscode.window.activeTextEditor?.document;
    const categoryIndex=await choose(vscode,CATEGORIES,'Spectral Workbench · Choose a workflow','Select a task category');
    if(categoryIndex<0)return;
    const group=CATEGORIES[categoryIndex];
    const actionIndex=await choose(vscode,group.actions,'Spectral Workbench · '+group.label,'Choose a specific action');
    if(actionIndex<0)return;
    const chosen=group.actions[actionIndex];
    let command=chosen.command;
    if(chosen.withSave){
        const index=await choose(vscode,SAVE_OPTIONS,'Spectral Workbench · SIP permission','Select the narrower insert-only grant, or explicitly include Save');
        if(index<0)return;
        if(index===1)command=chosen.withSave;
    }
    if(chosen.target==='rich'){
        const current=activeRich(provider);
        if(!originalRich||!current||current[0]!==originalRich[0]||current[1]!==originalRich[1]){
            vscode.window.showInformationMessage('Spectral: Focus the intended named rich editor, then reopen Workbench. No action was started.');return;
        }
    }else if(chosen.target==='activePair'){
        const current=activeRich(provider);
        if(originalRich?(!current||current[0]!==originalRich[0]||current[1]!==originalRich[1]):
            (current||!originalSource||vscode.window.activeTextEditor?.document!==originalSource)){
            vscode.window.showInformationMessage('Spectral: Focus the intended saved pair, then reopen Workbench. No action was started.');return;
        }
    }else if(chosen.target==='source'&&(!originalSource||vscode.window.activeTextEditor?.document!==originalSource)){
        vscode.window.showInformationMessage('Spectral: Focus the intended source editor, then reopen Workbench. No action was started.');return;
    }
    // Fixed command catalog only, no URI, grant, path, source, or other
    // forwarded caller/picker arguments. Existing handlers do the actual work.
    // Return the actual promise: do not invent completion or swallow failure.
    return vscode.commands.executeCommand(command);
}
module.exports={openSpectralWorkbench};
