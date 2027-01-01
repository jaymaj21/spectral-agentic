const vscode = require('vscode');
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { randomUUID } = require('crypto');
const { createNoteSession } = require('./lib/sipSession');
const { startSipLoopback } = require('./lib/sipLoopback');
const { fingerprint, readRegular, exactSource, saveCurrentCompanion, failed: sipSaveFailed } = require('./lib/sipCurrentSave');
const {sameRecord,parentRecord,verifyParent,writeRecovery,publishSource}=require('./lib/localRichCommit');
const {splitEnvelope,flatMetadata}=require('./lib/semanticCompanionEnvelope');
const { createSipEditorBridge, createSipEditorAdapter, verifyNoteReceipt, validSnapshot } = require('./lib/sipEditorAdapter');
const { verifyPassiveLinkReceipt } = require('./lib/sipLinkTransaction');
const { reconcileRichLayer } = require('./lib/reconcileRichLayer');
const {recognizeTypedLink}=require('./lib/sipLink');
const {inspectEditorHtml,createEditorBoundaryIndex}=require('./lib/semanticRichDiff');
const { formatReconciliationReport } = require('./lib/reconciliationReport');
const { projectSource, reconcileSourceEdit, minimalSourceReplacement } = require('./lib/sourceProjection');

const { openVisualMergeReview, openPairedVisualMergeReview } = require('./lib/vscodeMergeReview');
const { openVisualDiffReview, openPairedVisualDiffReview, openExplorerPairedDiff, openDiffReviewPanel } = require('./lib/vscodeVisualDiff');
const { openStandaloneHtmlDiffReview, openExplorerStandaloneDiff, standaloneLayout } = require('./lib/vscodeStandaloneHtmlDiff');
const { localPath, readLocalReviewSnapshot, verifySnapshots, verifyLocalSnapshots, dirtyInput } = require('./lib/vscodeReviewInputs');
const { createLiveMergePlan, resolveLiveMerge, sourceReview, verifyLiveCandidateMarkup, nativeEolCompatible, reconcileLiveSourcePreview, verifyLiveAppendMarkup, verifyLiveNativeLineMarkup, verifyLiveNativeSpliceMarkup } = require('./lib/liveRichThreeWay');
const { beginAppendEvidence, advanceAppendEvidence, provesWholeLineAppend } = require('./lib/nativeAppendEvidence');
const { capture: captureNativeOrigins, replay: replayNativeOrigins, wholeLinePlan } = require('./lib/nativeEditOrigins');
const { saveRecordingRecovery } = require('./lib/localRecordingRecovery');
const { createHistoricalDiffController } = require('./lib/vscodeHistoricalDiff');
const { createHistoricalMergeController } = require('./lib/vscodeHistoricalMerge');
const { createIndexConflictReviewController } = require('./lib/vscodeIndexConflictReview');
const { createRelocatedHistoricalMergeController } = require('./lib/vscodeRelocatedHistoricalMerge');
const { createHistoricalSourceRegistry } = require('./lib/vscodeHistoricalSource');
const { exportIsolatedLiteralProposal } = require('./lib/vscodeLiteralSourceExport');
const { prepareLegacyNoteAncestor } = require('./lib/vscodeLegacyNoteIdentity');
const { runLocalLiteralAdoption } = require('./lib/vscodeLiteralSourceAdoption');
const { createSourceProposalSession } = require('./lib/sipSourceProposalSession');
const { createReadOnlySourceProposalAdapter } = require('./lib/vscodeSourceProposalAdapter');
const { openSourceProposalReview } = require('./lib/vscodeSourceProposalReview');
const { saveLiteralImpactAudit } = require('./lib/vscodeLiteralImpactAudit');
const { openSpectralWorkbench } = require('./lib/vscodeWorkbench');
const { openSpectralShowcase, maybeLaunchSpectralShowcase } = require('./lib/vscodeShowcase');
const { openSingleNoteInspection, openSingleExplanationInspection, openActiveExplanationInspection } = require('./lib/vscodeSingleNoteContext');

const {richPersistenceStatus,confirmedRichSave}=require('./lib/richPersistenceFeedback');
const {createHost: createOpeningPerformance}=require('./media/opening-performance');
const {canUseCompactPlainOpening}=require('./lib/plainOpeningTransport');
const {performance: openingPerformanceClock}=require('node:perf_hooks');
const VIEW_TYPE = 'spectralweb.richEditor';

function activate(context) {
    const provider = new SpectralWebEditorProvider(context);

    context.subscriptions.push(vscode.window.registerCustomEditorProvider(
        VIEW_TYPE,
        provider,
        {
            webviewOptions: { retainContextWhenHidden: true },
            supportsMultipleEditorsPerDocument: false
        }
    ));

    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openWorkbench', () => openSpectralWorkbench(vscode, provider)));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openShowcase', () => openSpectralShowcase(vscode, context)));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openRichEditor', async (uri) => {
        const target = uri || vscode.window.activeTextEditor?.document.uri;
        if (!target) {
            vscode.window.showInformationMessage('Open a source file first.');
            return;
        }
        await provider.openRichForUri(target);
    }));

    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.refreshRichView', () => provider.refreshActiveRichView()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.measureRichOpening', () => provider.openMeasuredRichForUri(vscode.window.activeTextEditor?.document.uri)));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.showOpeningPerformance', () => provider.showOpeningPerformance()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openVisualMergeReview', async () => { await openVisualMergeReview(vscode, context); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openVisualDiffReview', async () => { await openVisualDiffReview(vscode, context); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openPairedVisualDiffReview', async () => { await openPairedVisualDiffReview(vscode, context); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openExplorerPairedDiff', async (uri, selected) => { await openExplorerPairedDiff(vscode, context, uri, selected); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openExplorerStandaloneDiff', async (uri, selected) => { await openExplorerStandaloneDiff(vscode, context, uri, selected); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openStandaloneHtmlDiffReview', async () => { await openStandaloneHtmlDiffReview(vscode, context); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openPairedVisualMergeReview', async () => { await openPairedVisualMergeReview(vscode, context); }));
    const historicalRegistry = createHistoricalSourceRegistry(vscode, context);
    const historicalDiff = createHistoricalDiffController(vscode, context, historicalRegistry);
    const historicalMerge = createHistoricalMergeController(vscode, context, historicalRegistry);
    const indexConflictReview = createIndexConflictReviewController(vscode,context);
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openIndexConflictReview', async uri=>{await indexConflictReview.open(uri);}));
    const relocatedMerge = createRelocatedHistoricalMergeController(vscode, context, historicalRegistry);
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openHistoricalDiffReview', async () => { await historicalDiff.open(); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openWorkingDiffReview', async (uri) => { await historicalDiff.openWorking(uri); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openMappedHistoricalDiffReview', async () => { await historicalDiff.open(true); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openMappedWorkingDiffReview', async (uri) => { await historicalDiff.openWorking(uri,true); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openHistoricalMergeReview', async () => { await historicalMerge.open(); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openMappedHistoricalMergeReview', async () => { await historicalMerge.open(true); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openRelocatedHistoricalMergeReview', async () => { await relocatedMerge.open(); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.openRelocatedHistoricalMergeExportReview', async () => { await relocatedMerge.open(true); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.inspectCapturedNotes', async (uri) => { await openSingleNoteInspection(vscode, context, uri); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.prepareLegacyNoteAncestor', () => prepareLegacyNoteAncestor(vscode, provider)));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.exportIsolatedLiteralProposal', async () => { await exportIsolatedLiteralProposal(vscode, provider); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.reviewNativeSourceReadiness', async () => { await openSourceProposalReview(vscode, provider, {readiness:true}); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.reviewAndInsertLiteralSource', () => runLocalLiteralAdoption(vscode,provider,companionHtmlUri)));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipSourceProposalSession', () => provider.startActiveSipSourceProposalSession()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.reviewIncomingSourceProposal', () => provider.reviewIncomingSourceProposal()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.stopSipSourceProposalSession', () => provider.stopActiveSipSourceProposalSession()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.saveLiteralImpactAudit', async () => { await saveLiteralImpactAudit(vscode, provider); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.reviewLiteralAnnotationImpact', async () => { await openSourceProposalReview(vscode, provider, {impact:true}); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.reviewSourceProposal', async () => { await openSourceProposalReview(vscode, provider); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.inspectCapturedExplanations', async (uri) => { await openSingleExplanationInspection(vscode, context, uri); }));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.inspectActiveExplanations', () => openActiveExplanationInspection(vscode, context, provider)));

    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.saveRichLayer', async () => {
        await provider.saveActiveRichLayer();
    }));

    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.insertAudioRecording', () => {
        const panel = [...provider.panelsByDocument.values()].find(panel => panel.active);
        if (!panel) return vscode.window.showInformationMessage('Open a Spectral Web rich editor first.');
        return panel.webview.postMessage({ type: 'insertAudioRecording' });
    }));

    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.insertLocalPassiveReference', () => provider.insertLocalPassiveReference()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.reuseLocalPassiveReference', () => provider.insertLocalPassiveReference({reuse:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipPassiveReferenceSession', () => provider.startActiveSipNoteSession({allowPassiveLinksOnly:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipNoteSession', () => provider.startActiveSipNoteSession()));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipNoteSaveSession', () => provider.startActiveSipNoteSession({allowSave:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipDiagramSession', () => provider.startActiveSipNoteSession({allowSvg:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipDiagramSaveSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowSave:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipExplanationSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipExplanationSaveSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowSave:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipImageSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipImageSaveSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowSave:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipAudioSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipAudioSaveSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowSave:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipStagedMediaSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowStage:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.startSipStagedMediaSaveSession', () => provider.startActiveSipNoteSession({allowSvg:true,allowStyledText:true,allowPng:true,allowWav:true,allowStage:true,allowSave:true})));
    context.subscriptions.push(vscode.commands.registerCommand('spectralweb.stopSipNoteSession', () => provider.stopActiveSipNoteSession()));
    context.subscriptions.push({ dispose: () => provider.disposeSipControls() });

    context.subscriptions.push(vscode.workspace.onDidSaveTextDocument(async (document) => {
        try { await provider.handleOrdinarySourceSave(document); }
        catch (error) { vscode.window.showWarningMessage(error.message); }
    }));
    void maybeLaunchSpectralShowcase(vscode, context);
}

function deactivate() {}

class SpectralWebEditorProvider {
    constructor(context) {
        this.context = context;
        this.panelsByDocument = new Map();
        this.stateByDocument = new Map();
        this.openingPerformance=createOpeningPerformance(()=>openingPerformanceClock.now());
        this.openingPerformanceOutput=null;
        this.applyingEdit = new Map();
        this.richSourceSaves = new Set();
        this.sourceSaveWarnings = new WeakMap();
        this.commandServers = new Map();
        this.pendingCommandExecutions = new Map();
        this.sipControls = new Map();
        this.sipStarting = false;
        this.legacyStarting = false;
        this.directRichOpenIntents=new Map();
        this.htmlFirstPanels=new Map();
    }

    async resolveCustomTextEditor(document, webviewPanel) {
        const key = document.uri.toString();
        const openingPerf=this.openingPerformance.claim(key);
        const oldSip = this.sipControls.get(key);
        if (oldSip) { oldSip.bridge.dispose(); void this.stopSipControl(oldSip); }
        this.stopCommandServersForDocument(key);
        this.panelsByDocument.set(key, webviewPanel);

        webviewPanel.webview.options = {
            enableScripts: true,
            localResourceRoots: [
                vscode.Uri.joinPath(this.context.extensionUri, 'media'),
                vscode.Uri.joinPath(this.context.extensionUri, 'plugins')
            ]
        };

        const openingText = document.getText(),openingVersion=document.version;
        if(openingPerf){this.openingPerformance.source(openingPerf,openingText.length);this.openingPerformance.mark(openingPerf,'sourceRead');}
        // Give large opens visible feedback before async companion reads or reconciliation.
        if(openingText.length>=262144)webviewPanel.webview.html='<!doctype html><html><head><meta charset="UTF-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'"><title>Opening Spectral</title></head><body><p role="status">Opening large Spectral source. Checking source and rich companion before editing...</p></body></html>';
        let companionFingerprint, sipSaveRequiresReview = false, initialRefreshBlocked = false;
        let editorHtml, openingBase=openingText,directRichOpen=false,plainOpeningEvidence=null;
        const intent=this.directRichOpenIntents.get(key);
        this.directRichOpenIntents.delete(key);
        if(intent && intent.expires>Date.now()){
            const observed=await readRegular(localPath(document.uri)+'.html');
            if(observed&&fingerprint(observed.bytes)===intent.fingerprint){
                // Explicit saved companion opens its verified rich source,
                // even if plain differs. No write until local rich Save.
                editorHtml=intent.editorHtml;openingBase=intent.source;
                companionFingerprint=intent.fingerprint;directRichOpen=true;
                initialRefreshBlocked=sipSaveRequiresReview=openingBase!==openingText;
            }else vscode.window.showWarningMessage('The selected rich companion changed before opening; using the normal safe source review.');
        }
        if(editorHtml===undefined)editorHtml=await this.loadInitialEditorHtml(document,(bytes,reviewRequired=false,refreshBlocked=reviewRequired,generated=null)=>{
            companionFingerprint=fingerprint(bytes);sipSaveRequiresReview=reviewRequired;initialRefreshBlocked=refreshBlocked;
            if(bytes===null&&generated)plainOpeningEvidence={...generated,openingVersion};
        });
        const refreshGeneration=randomUUID();
        if(openingPerf){
            this.openingPerformance.companion(openingPerf,sipSaveRequiresReview?'review':companionFingerprint===null?'absent':typeof companionFingerprint==='string'?'present':'unknown');
            this.openingPerformance.mark(openingPerf,'companionChecked');this.openingPerformance.bind(openingPerf,refreshGeneration);
        }
        this.stateByDocument.set(key, {
            refreshGeneration,refreshReady:false,
            richTitle:webviewPanel.title||basename(document.uri),
            editorHtml,
            lastSavedEditorHtml: editorHtml,
            companionFingerprint,
            sipSaveRequiresReview,initialRefreshBlocked,
            savedSourceText:document.isDirty===false?openingText:undefined,
            directRichOpen,
            plainText: openingBase,appendEvidence:beginAppendEvidence(openingText,openingVersion),nativeOrigins:captureNativeOrigins(openingText,openingVersion),
            conflicted: openingBase!==document.getText()||openingText!==document.getText()
        });
        this.updateRichPersistenceTitle(document,webviewPanel);
        if(openingPerf)this.openingPerformance.mark(openingPerf,'statePrepared');


        const lifetime = new AbortController();
        let editQueue = Promise.resolve();
        const enqueueEdit = fn => {
            const next = editQueue.then(() => {
                if (lifetime.signal.aborted || this.panelsByDocument.get(key) !== webviewPanel) {
                    throw new Error('Spectral editor has closed; stale message ignored.');
                }
                return fn();
            });
            editQueue = next.catch(() => {});
            return next;
        };
        // Each SIP session is bound to this exact panel and named document.
        const current = () => !lifetime.signal.aborted && this.panelsByDocument.get(key) === webviewPanel;
        const recoverSipSnapshot = async (source, snapshot) => {
            const uri = recoveryHtmlUri(document.uri);
            const html = buildSpectralHtmlDocument({sourceFileName:basename(document.uri),
                sourceUri:key,plainText:source,editorHtml:snapshot.editorHtml});
            try {
                await vscode.workspace.fs.writeFile(uri,Buffer.from(html,'utf8'));
                vscode.window.showWarningMessage('Unconfirmed SIP note draft preserved in ' + basename(uri) + '. Reopen/review before retrying.');
            } catch (_) {
                vscode.window.showWarningMessage('SIP note draft could not be recovered; keep the rich editor open and review it before retrying.');
            }
        };
        const bridge = createSipEditorBridge(webviewPanel.webview, {
            onLateInsert: async (fields, context, reply) => {
                // Only a correlated, previously dispatched note batch can
                // reach this path. A late successful receipt is recovery,
                // not an implicit source edit or canonical save.
                try {
                    const recovered=context.kind==='passive-links'?verifyPassiveLinkReceipt(context.source,fields.expected,context.items,reply):
                        verifyNoteReceipt(fields.expected,context.items??fields.items,reply,fields.anchors);
                    await recoverSipSnapshot(context.source,recovered);
                }
                catch (_) { vscode.window.showWarningMessage('Late SIP note receipt could not be verified; inspect the editor before retrying.'); }
            }
        });
        const control = {document,panel:webviewPanel,bridge,current,enqueueEdit,signal:lifetime.signal,session:null,listener:null,timer:null};
        control.adapter = createSipEditorAdapter({
            document,identity:randomUUID(),name:basename(document.uri),bridge,enqueueEdit,
            getHostState:()=>this.stateByDocument.get(key),projectSource:projectSourceText,isCurrent:current,
            acceptSnapshot:(state,snapshot)=>{
                // No WorkspaceEdit or canonical companion write.
                state.editorHtml=snapshot.editorHtml;
                state.sipEpoch=snapshot.epoch;
                this.updateRichPersistenceTitle(document,webviewPanel);
            },
            recoverSnapshot:recoverSipSnapshot,
            saveBoundDocument: verified => this.saveRichLayerForDocument(document,verified)
        });
        this.sipControls.set(key,control);
        webviewPanel.webview.onDidReceiveMessage(async (message) => {
            if (!message || typeof message.type !== 'string') {
                return;
            }

            if (message.type === 'sipSnapshotResult' || message.type === 'sipInsertNotesResult' || message.type === 'richRefreshApplyResult' || message.type === 'richRefreshProbeResult') {
                bridge.receive(message);
                return;
            }

            if(message.type==='openingPerformanceResult'){
                if(openingPerf&&current()&&Object.keys(message).length===3&&Object.hasOwn(message,'generation')&&Object.hasOwn(message,'stages')&&
                    this.stateByDocument.get(key)?.refreshGeneration===message.generation)
                    this.openingPerformance.rendererResult(openingPerf,message.generation,message.stages);
                return;
            }

            if (message.type === 'richViewReady') {
                try {
                    // Opening snapshot is immutable in the webview and tied to this
                    // generation. A late acknowledgement may arrive after a plain save.
                    const accepted=await enqueueEdit(async()=>{
                        const state=this.stateByDocument.get(key), snapshot=validSnapshot(message.snapshot);
                        if(!state || state.refreshReady || state.initialProjectionRejected ||
                            message.generation!==state.refreshGeneration ||
                            state.editorHtml!==state.lastSavedEditorHtml ||
                            snapshot.plainText!==projectSourceText(state.plainText))return false;
                        Object.assign(state,{refreshReady:true,cleanLiveHtml:snapshot.editorHtml,cleanLivePlain:snapshot.plainText});
                        return true;
                    });
                    const state=this.stateByDocument.get(key);
                    if(openingPerf&&accepted&&current())this.openingPerformance.accepted(openingPerf,message.generation);
                    if(current() && state?.refreshReady && message.generation===state.refreshGeneration){
                        // A suspended view may miss this advisory acknowledgement;
                        // it must not prevent the pending saved-source refresh.
                        try{await webviewPanel.webview.postMessage({type:'richViewReadyAccepted',generation:state.refreshGeneration});}catch(_){}
                    }
                    if(accepted&&current())this.updateRichPersistenceTitle(document,webviewPanel);
                if(accepted && current() && webviewPanel.visible!==false && state?.pendingRefresh)
                        await this.resumePendingRichRefresh(document,control);
                }catch(_){ /* remain conservative; manual retry or reopening still works */ }
                return;
            }

            if (message.type === 'refreshRichView') {
                if(current() && message.generation===this.stateByDocument.get(key)?.refreshGeneration)
                    await this.requestRichRefresh(control);
                return;
            }

            if (message.type === 'initialProjectionMismatch') {
                try {
                    await enqueueEdit(async () => {
                        const state = this.stateByDocument.get(key);
                        if (!state || state.conflicted || state.plainText !== document.getText()) {
                            throw new Error('Source changed during Spectral opening; reopen the rich editor.');
                        }
                        // The previous implementation could save current metadata with
                        // stale markup. Check the real DOM projection as well as metadata.
                        state.conflicted = true;
                        state.initialProjectionRejected=true;
                        state.sipSaveRequiresReview = true;
                        const bytes = await vscode.workspace.fs.readFile(companionHtmlUri(document.uri));
                        const backup = recoveryHtmlUri(document.uri);
                        await vscode.workspace.fs.writeFile(backup, bytes);
                        state.editorHtml = textToSpectralHtml(state.plainText);
                        state.lastSavedEditorHtml = state.editorHtml;
                        state.conflicted = state.plainText !== document.getText();
                        if(current())this.updateRichPersistenceTitle(document,webviewPanel,true);
                        vscode.window.showWarningMessage('Inconsistent Spectral HTML preserved in ' +
                            basename(backup) + '. Opened current source.');
                    });
                } catch (error) { vscode.window.showWarningMessage(error.message); }
                return;
            }

            if (message.type === 'openPassiveTypedLink') {
                try {await this.openPassiveTypedLink(control,message);}
                catch(error){vscode.window.showWarningMessage('Reference link not opened: '+error.message);}
                return;
            }

            if (message.type === 'changed') {
                try { await enqueueEdit(() => this.applyWebviewChange(document, message));if(current())this.updateRichPersistenceTitle(document,webviewPanel); }
                catch (error) { if(current())this.updateRichPersistenceTitle(document,webviewPanel,true);vscode.window.setStatusBarMessage(error.message, 5000); }
                return;
            }

            if (message.type === 'saveRichLayer') {
                try { await enqueueEdit(() => this.saveRichLayerForDocument(document)); }
                catch (error) { vscode.window.showWarningMessage(error.message); }
                return;
            }

            if (message.type === 'exportCopy') {
                try {
                    const kind = message.format === 'svg' ? 'svg' : 'html';
                    const source = document.uri;
                    const dest = await vscode.window.showSaveDialog({
                        defaultUri: source.with({ path: source.path + '.export.' + kind }),
                        filters: { [kind.toUpperCase()]: [kind] },
                        saveLabel: 'Export Copy'
                    });
                    if (!dest) return;
                    const sameFile = (a, b) => a.toString() === b.toString() ||
                        (a.scheme === 'file' && b.scheme === 'file' && process.platform === 'win32'
                            && a.fsPath.toLowerCase() === b.fsPath.toLowerCase());
                    if (sameFile(dest, source) || sameFile(dest, companionHtmlUri(source))) {
                        throw Error('Choose a different name from the source and its companion.');
                    }
                    const contents = kind === 'svg' ? message.markup : buildSpectralHtmlDocument({
                        sourceFileName: basename(source), sourceUri: source.toString(),
                        plainText: message.plainText, editorHtml: message.editorHtml
                    });
                    await vscode.workspace.fs.writeFile(dest, Buffer.from(contents, 'utf8'));
                    if (kind === 'html' && message.copyToClipboard === true) {
                        try { await vscode.env.clipboard.writeText(contents); }
                        catch { vscode.window.showWarningMessage('File exported, but clipboard copy failed.'); }
                    }
                    vscode.window.setStatusBarMessage('Exported ' + basename(dest), 3000);
                } catch (error) {
                    vscode.window.showErrorMessage('Export failed: ' + error.message);
                }
                return;
            }

            if (message.type === 'saveAll') {
                const human=message.intent==='rich-commit'&&!message.requestId;
                const feedback=async status=>{
                    if(!human||!current()||typeof message.generation!=='string'||!Number.isSafeInteger(message.sipEpoch))return;
                    try{await webviewPanel.webview.postMessage({type:'richPersistenceResult',generation:message.generation,sipEpoch:message.sipEpoch,status});}catch{/* save outcome is independent of advisory UI */}
                };
                try {
                    const completed=await enqueueEdit(async () => {
                        if(human){
                            if(await this.commitHumanRichView(document,message,control)===false)return false;
                        }else{
                            await this.applyWebviewChange(document, message);
                            await this.saveDocumentAndRichLayer(document);
                        }
                        // A confirmed explicit save is also a fresh, safe baseline
                        // if the startup readiness message was lost or rejected.
                        const state=this.stateByDocument.get(key);
                        if(state && message.generation===state.refreshGeneration &&
                            Number.isSafeInteger(message.sipEpoch) && message.sipEpoch>=0 &&
                            message.plainText===projectSourceText(state.plainText) &&
                            message.editorHtml===state.lastSavedEditorHtml){
                            Object.assign(state,{refreshReady:true,initialProjectionRejected:false,
                                cleanLiveHtml:message.editorHtml,cleanLivePlain:message.plainText,sipEpoch:message.sipEpoch});
                        }
                        return true;
                    });
                    if(current())this.updateRichPersistenceTitle(document,webviewPanel,completed!==true);
                    await feedback(completed!==true?'cancelled':confirmedRichSave(this.stateByDocument.get(key),document.isDirty,message)?'saved':'unconfirmed');
                    if (message.requestId) await webviewPanel.webview.postMessage({
                        type: 'saveAllResult', requestId: message.requestId, ok: true,
                        result: { sourceUri: document.uri.toString(), companionUri: companionHtmlUri(document.uri).toString() }
                    });
                } catch (error) {
                    if(current())this.updateRichPersistenceTitle(document,webviewPanel,true);
                    await feedback('failed');
                    if (message.requestId) await webviewPanel.webview.postMessage({
                        type: 'saveAllResult', requestId: message.requestId, ok: false, error: error.message
                    });
                    else if (error.code === 'SPECTRAL_SOURCE_SAVE_UNCONFIRMED' || error.code === 'SPECTRAL_PROJECTION_UNSAFE' || error.code === 'SPECTRAL_STALE_SNAPSHOT') {
                        vscode.window.showWarningMessage(error.message);
                    } else vscode.window.showErrorMessage('Spectral save failed: ' + error.message);
                }
                return;
            }

            if (message.type === 'recordAudio') {
                await this.handleAudioRecording(webviewPanel.webview, message.requestId, lifetime.signal);
                return;
            }

            if (message.type === 'readSvgFile') {
                await this.handleReadSvgFile(webviewPanel.webview, document, message);
                return;
            }

            if (message.type === 'readFileContent') {
                await this.handleReadFileContent(webviewPanel.webview, document, message);
                return;
            }

            if (message.type === 'recordingRecovery') {
                // Fixed local recovery filename. Never accept a path,
                // command, source write, or canonical companion write.
                if(Object.keys(message).sort().join('|')!=='dataUrl|requestId|type'||typeof message.requestId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(message.requestId))return;
                try{
                    if(!current()||vscode.workspace.isTrusted===false)throw Error('Recording recovery requires the current trusted local editor.');
                    const result=await saveRecordingRecovery(localPath(document.uri),message.dataUrl);
                    await webviewPanel.webview.postMessage({type:'recordingRecoveryResult',requestId:message.requestId,ok:true,...result});
                }catch(error){
                    await webviewPanel.webview.postMessage({type:'recordingRecoveryResult',requestId:message.requestId,ok:false,error:error.message});
                }
                return;
            }

            if (message.type === 'renderPlantUmlSvg') {
                await this.handleRenderPlantUmlSvg(webviewPanel.webview, document, message);
                return;
            }

            if (message.type === 'startCmdServer') {
                await this.handleStartCmdServer(webviewPanel.webview, document, message);
                return;
            }

            if (message.type === 'stopCmdServer') {
                await this.handleStopCmdServer(webviewPanel.webview, document, message);
                return;
            }

            if (message.type === 'cmdServerEvalResult') {
                this.handleCmdServerEvalResult(webviewPanel.webview, message);
                return;
            }

        });

        const changeSubscription = vscode.workspace.onDidChangeTextDocument((event) => {
            if (event.document.uri.toString() !== key ||
                this.applyingEdit.get(key) === event.document.getText()) {
                return;
            }
            const state = this.stateByDocument.get(key);
            if (!state) return;
            // Only the native host event provides edit identity. A renderer,
            // stale text comparison or SIP caller cannot grant append evidence.
            state.appendEvidence=advanceAppendEvidence(state.appendEvidence,event.contentChanges,event.document.getText(),event.document.version);
            state.nativeOrigins=replayNativeOrigins(state.nativeOrigins,event.contentChanges,event.document.getText(),event.document.version);
            if(state.plainText===event.document.getText())return;
            state.conflicted = true;
            void this.stopSipControl(control);
            webviewPanel.webview.postMessage({
                type: 'externalTextChanged',
                plainText: event.document.getText()
            });
        });

        // A hidden/suspended webview may not acknowledge messages. Defer
        // ordinary-save reconciliation until it becomes visible, rather
        // than rebuilding its HTML or discarding an unsent rich draft.
        const visibilitySubscription=webviewPanel.onDidChangeViewState?.(async()=>{
            if(!current()||webviewPanel.visible===false)return;
            // VS Code may announce visibility before the suspended webview
            // has resumed its JS. Give the message bridge a chance to wake.
            await new Promise(resolve=>setTimeout(resolve,150));
            await this.resumePendingRichRefresh(document,control);
        });
        if(openingPerf)this.openingPerformance.mark(openingPerf,'panelSetup');
        const openingPage=this.getWebviewHtml(webviewPanel.webview, document, editorHtml, refreshGeneration,{measureOpening:!!openingPerf,plainOpeningEvidence});
        if(openingPerf)this.openingPerformance.mark(openingPerf,'htmlBuilt');
        webviewPanel.webview.html = openingPage;
        if(openingPerf)this.openingPerformance.mark(openingPerf,'htmlHandedOff');

        webviewPanel.onDidDispose(async () => {
            if(openingPerf)this.openingPerformance.end(openingPerf,'closed-before-complete');
            lifetime.abort();
            bridge.dispose();
            void this.stopSipControl(control);
            if (this.sipControls.get(key) === control) this.sipControls.delete(key);
            changeSubscription.dispose();
            visibilitySubscription?.dispose();
            if (this.panelsByDocument.get(key) !== webviewPanel) return;
            this.stopCommandServersForDocument(key);
            this.panelsByDocument.delete(key);
            const state = this.stateByDocument.get(key);
            this.stateByDocument.delete(key);
            // Recover a host-received unsaved snapshot on close, not on
            // an unrelated subsequent text save. Never write the companion.
            try {
                const recovery = await this.recoverAcknowledgedDraft(document, state);
                if (recovery) vscode.window.setStatusBarMessage(
                    'Unsaved Spectral snapshot preserved in ' + basename(recovery), 6000);
            } catch (error) {
                if (!this.stateByDocument.has(key)) this.stateByDocument.set(key,state);
                vscode.window.showWarningMessage('Could not preserve the closing Spectral snapshot: ' + error.message);
            }
        });
    }

    updateRichPersistenceTitle(document,panel,forceDirty=false){
        const key=document.uri.toString(),state=this.stateByDocument.get(key);
        if(!state||this.panelsByDocument.get(key)!==panel||!state.richTitle)return;
        const status=richPersistenceStatus(state,document.isDirty);
        panel.title=(forceDirty||status==='dirty'||status==='review'?'● ':'')+state.richTitle;
    }

    async applyWebviewChange(document, message) {
        const key = document.uri.toString();
        if (typeof message.plainText !== 'string' || typeof message.editorHtml !== 'string') {
            throw new Error('Invalid Spectral edit message.');
        }
        const { plainText, editorHtml } = message;
        const state = this.stateByDocument.get(key);
        if (!state) throw new Error('Spectral editor is no longer open.');
        if(state.refreshReady && message.generation!==state.refreshGeneration){
            const snapshot=validSnapshot({epoch:Number.isSafeInteger(message.sipEpoch)?message.sipEpoch:0,plainText,editorHtml});
            const uri=await this.preserveRefreshDraft(document,state,snapshot);
            const error=Error('An older rich-view snapshot was preserved in '+basename(uri)+'; source and companion remain unchanged.');
            error.code='SPECTRAL_STALE_SNAPSHOT';throw error;
        }
        if (Number.isSafeInteger(state.sipEpoch) &&
            (!Number.isSafeInteger(message.sipEpoch) || message.sipEpoch < state.sipEpoch)) {
            const error = new Error('Older editor snapshot ignored. Current SIP notes are preserved; save the current rich view again if needed.');
            error.code = 'SPECTRAL_STALE_SNAPSHOT';
            throw error;
        }
        if (state.conflicted || document.getText() !== state.plainText) {
            state.conflicted = true;
            // Keep each conflicting session's latest draft separate from the canonical
            // companion. Never apply stale plain text, even if source subsequently reverts.
            if (!state.recoveryUri || state.recoveryHtml !== editorHtml ||
                state.recoveryText !== plainText) {
                const recoveryUri = state.recoveryUri || recoveryHtmlUri(document.uri);
                const recovery = buildSpectralHtmlDocument({
                    sourceFileName: basename(document.uri), sourceUri: document.uri.toString(),
                    plainText, editorHtml
                });
                await vscode.workspace.fs.writeFile(recoveryUri, Buffer.from(recovery, 'utf8'));
                Object.assign(state, { recoveryUri, recoveryHtml: editorHtml, recoveryText: plainText });
            }
            throw new Error('Source changed outside Spectral. Draft preserved in ' +
                basename(state.recoveryUri) + '; reopen the rich editor.');
        }

        // The existing webview projection normalizes whitespace. If it did not
        // change, an annotation-only edit must never rewrite the source bytes.
        if (plainText === state.plainText || plainText === projectSourceText(state.plainText)) {
            state.editorHtml = editorHtml;
            if (Number.isSafeInteger(state.sipEpoch)) state.sipEpoch=message.sipEpoch;
            return;
        }

        let replacement;
        try {
            const eol = vscode.EndOfLine ? (document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n') : undefined;
            replacement = reconcileSourceEdit(state.plainText, plainText, eol).text;
        } catch (error) {
            // Preserve the rejected rich draft, not the canonical source or
            // companion. The user can undo or edit authoritative plain text.
            const recoveryUri = state.projectionRecoveryUri || recoveryHtmlUri(document.uri);
            if (state.projectionRecoveryHtml !== editorHtml || state.projectionRecoveryText !== plainText || !state.projectionRecoveryUri) {
                const recovery = buildSpectralHtmlDocument({
                    sourceFileName: basename(document.uri), sourceUri: key, plainText, editorHtml
                });
                await vscode.workspace.fs.writeFile(recoveryUri, Buffer.from(recovery, 'utf8'));
                Object.assign(state, { projectionRecoveryUri: recoveryUri, projectionRecoveryHtml: editorHtml, projectionRecoveryText: plainText });
            }
            const rejected = new Error(error.message + '. Source and companion left unchanged; rich draft preserved in ' + basename(recoveryUri));
            rejected.code = 'SPECTRAL_PROJECTION_UNSAFE';
            throw rejected;
        }
        // Apply only the replay-verified changed span. Replacing a whole
        // megabyte-scale buffer for one keystroke forces unnecessary native
        // editor/language-service invalidation and large IPC payloads.
        const span=minimalSourceReplacement(state.plainText,replacement);
        if(!span){state.editorHtml=editorHtml;if(Number.isSafeInteger(state.sipEpoch))state.sipEpoch=message.sipEpoch;return;}
        const first=document.positionAt(span.start),last=document.positionAt(span.end);
        if(typeof document.offsetAt==='function'&&(document.offsetAt(first)!==span.start||document.offsetAt(last)!==span.end))
            throw Error('Native source range could not be verified. No edit was applied.');
        const edit=new vscode.WorkspaceEdit();
        edit.replace(document.uri,new vscode.Range(first,last),span.text);
        this.applyingEdit.set(key, replacement);
        try {
            if (!await vscode.workspace.applyEdit(edit)) {
                throw new Error('Spectral source edit was rejected.');
            }
            if (state.conflicted || document.getText() !== replacement) {
                state.conflicted = true;
                throw new Error('Source changed during Spectral edit; reopen the rich editor.');
            }
            Object.assign(state, { plainText: document.getText(), editorHtml,appendEvidence:beginAppendEvidence(document.getText(),document.version),nativeOrigins:captureNativeOrigins(document.getText(),document.version) });
            if (Number.isSafeInteger(state.sipEpoch)) state.sipEpoch=message.sipEpoch;
        } finally {
            this.applyingEdit.delete(key);
        }
    }

    async insertLocalPassiveReference({reuse=false}={}) {
        const control=[...this.sipControls.values()].find(c=>c.panel.active&&c.current());
        const available=()=>vscode.workspace.isTrusted&&control?.current()&&control.panel.active&&
            control.document.uri.scheme==='file'&&!control.document.isUntitled&&!this.localLiteralAdoption&&
            !this.sipStarting&&!this.legacyStarting&&!this.commandServers.size&&
            ![...this.sipControls.values()].some(c=>c.session||c.listener);
        if(!available())return vscode.window.showInformationMessage('Open a trusted named Spectral rich editor with no active command listener.');
        try{
            const before=reuse?await control.adapter.getReusablePassiveReferences({signal:control.signal}):
                await control.adapter.getState({signal:control.signal});
            if(!available())return;
            let reference=null;
            if(reuse){
                if(!before.references.length)return vscode.window.showInformationMessage('No uniquely verified reusable references in this document.');
                const rows=before.references.map(ref=>({label:ref.label,description:ref.id,
                    detail:ref.target.kind==='https'?ref.target.url:'#'+ref.target.id,reference:ref}));
                const picked=await vscode.window.showQuickPick(rows,{title:'Reuse passive reference (new identity)',
                    placeHolder:before.total+' reusable; '+before.omitted+' beyond picker limit; '+before.unavailable+' unverified or ambiguous',
                    matchOnDescription:true,matchOnDetail:true});
                // Only the exact locally offered row can supply descriptor data.
                if(!rows.includes(picked)||!available())return;
                reference=picked.reference;
            }
            const label=await vscode.window.showInputBox({title:'Reference label',prompt:'Literal source-neutral text',...(reference?{value:reference.label}:{})});
            if(label===undefined)return;
            const value=await vscode.window.showInputBox({title:'Reference target',prompt:'Literal https:// URL or #exact-editor-id',
                ...(reference?{value:reference.target.kind==='https'?reference.target.url:'#'+reference.target.id}:{})});
            if(value===undefined)return;
            const index=await vscode.window.showInputBox({title:'Source insertion index',value:'end',prompt:'Line.scalar-offset (e.g. 2.3), end, editor-start or editor-end'});
            if(index===undefined||!available())return;
            const target=value.startsWith('#')?{kind:'editor-id',id:value.slice(1)}:{kind:'https',url:value};
            const position=['editor-start','editor-end'].includes(index)?{kind:'editor-edge',at:index.slice(7)}:
                {kind:'index',space:'source',index,affinity:'after-rich'};
            const result=await control.adapter.insertPassiveLinks({expectedRevision:before.revision,items:[{target:position,payload:{kind:'link',label,target}}],signal:control.signal});
            if(result.rejected)throw Error('Reference could not be inserted: '+result.rejected);
            vscode.window.showInformationMessage('Passive reference inserted; source unchanged. Ctrl+S in the rich view when ready.');
        }catch(error){vscode.window.showWarningMessage('Spectral reference was not confirmed: '+error.message);}
    }

    async startActiveSipNoteSession({allowSave=false,allowSvg=false,allowStyledText=false,allowPng=false,allowWav=false,allowStage=false,allowPassiveLinksOnly=false}={}) {
        const control=[...this.sipControls.values()].find(c=>c.panel.active && c.current());
        if(!control||control.document.uri.scheme!=='file'||control.document.isUntitled)
            return vscode.window.showInformationMessage('Open a named local Spectral rich editor first.');
        if(this.localLiteralAdoption)return vscode.window.showInformationMessage('Finish or cancel the local literal source review before starting a listener.');
        if(this.sipStarting||this.legacyStarting||control.session||this.commandServers.size||
            [...this.sipControls.values()].some(c=>c.sessionKind==='source-proposal'&&(c.session||c.listener)))
            return vscode.window.showWarningMessage('Stop the existing SIP or prototype command listener before starting this session.');
        this.sipStarting=true;
        let session=null,listener=null;
        try {
            const choice=await vscode.window.showWarningMessage(
                allowPassiveLinksOnly ? 'Start a local SIP/1 passive reference session? Its token permits ONLY bounded source-neutral reference labels at verified source positions, pointing to an exact editor ID or literal HTTPS URL. It cannot open links, run code, edit source, Save, insert other media or read files. A trusted local human click and separate native consent are required to open an external URL. The token will be copied to your clipboard.' :
                allowStage ? (allowSave ? 'Start a local SIP/1 staged media explanation session with Save? Its token permits notes, static SVG, styled explanations, bounded PNG and PCM WAV (inline up to 393216 bytes, staged WAV up to 1 MiB and 30 seconds, staged PNG up to 393216 bytes), plus normal rich companion Save only when source is already confirmed saved. Staging is in memory, expires after five minutes. No source edits, dirty source Save, Save As, other media, paths, external URLs or arbitrary HTML. The token will be copied to your clipboard.' :
                    'Start a local SIP/1 staged media explanation session? Its token permits notes, static SVG, styled explanations, bounded PNG and PCM WAV (inline up to 393216 bytes, staged WAV up to 1 MiB and 30 seconds, staged PNG up to 393216 bytes). Staging is in memory, expires after five minutes. No source editing, Save, other media, paths, external URLs or arbitrary HTML. The token will be copied to your clipboard.') :
                allowWav ? (allowSave ? 'Start a local SIP/1 audio explanation session with Save? Its token permits notes, static SVG, styled literal explanations, bounded inline PNG and PCM WAV audio, plus normal rich companion Save only when source is already confirmed saved. No source editing, dirty source Save, Save As, other media, paths, external URLs or arbitrary HTML. The token will be copied to your clipboard.' :
                    'Start a local SIP/1 audio explanation session? Its token permits notes, static SVG, styled literal explanations, bounded inline PNG and PCM WAV audio at verified source positions or editor edges. No source editing, Save, other media, paths, external URLs or arbitrary HTML. The token will be copied to your clipboard.') :
                allowPng ? (allowSave ? 'Start a local SIP/1 image explanation session with Save? Its token permits native notes, static SVG, styled literal explanations, bounded inline static PNG images (re-encoded without metadata), and normal rich companion Save only when source is already confirmed saved. No source editing, dirty source Save, Save As, other media, paths, external URLs or arbitrary HTML. The token will be copied to your clipboard.' :
                    'Start a local SIP/1 image explanation session? Its token permits native notes, static SVG, styled literal explanations and bounded inline static PNG images (re-encoded without metadata) at verified source positions or editor edges. No source editing, Save, other media, paths, external URLs or arbitrary HTML. The token will be copied to your clipboard.') :
                allowStyledText ? (allowSave ? 'Start a local SIP/1 explanation session with Save? Its token permits native notes, validated static SVG, bounded styled literal explanations and saving only the normal rich companion of this named document when source is already confirmed saved. No source editing, dirty source Save, Save As or arbitrary HTML. The token will be copied to your clipboard.' :
                    'Start a local SIP/1 explanation session? Its token permits native notes, validated static SVG, and bounded styled literal explanations at verified source positions or editor edges. No source editing, Save or arbitrary HTML. The token will be copied to your clipboard.') :
                allowSvg ? (allowSave ? 'Start a local SIP/1 diagram session with Save? Its token permits native notes, validated static SVG diagrams and saving only the normal rich companion of this named document when source is already confirmed saved. No source editing, dirty source Save, Save As or arbitrary HTML. The token will be copied to your clipboard.' :
                    'Start a local SIP/1 diagram session? Its token permits native notes and validated static SVG diagrams at verified source positions or editor edges. No source editing, Save or arbitrary HTML. The token will be copied to your clipboard.') :
                allowSave ? 'Start a local SIP/1 session with Save? Its token permits native notes and saving the normal rich companion of the current named document, only when its source is already confirmed saved. No source editing, dirty source save or Save As. The token will be copied to your clipboard.' :
                    'Start a local SIP/1 session? Its token permits native notes at verified source positions or editor edges in this document only. No source editing or Save is granted. The token will be copied to your clipboard.',
                {modal:true},'Start and copy token');
            if(choice!=='Start and copy token'||!control.current()||!control.panel.active||this.localLiteralAdoption||this.legacyStarting||this.commandServers.size||
                [...this.sipControls.values()].some(c=>c.sessionKind==='source-proposal'&&(c.session||c.listener)))return;
            session=await createNoteSession(control.adapter,{positionKinds:['editor-edge','source','index'],indexSpaces:['source'],allowSave,allowSvg,allowStyledText,allowPng,allowWav,allowStage,allowPassiveLinksOnly});
            if(!control.current())throw Error('Editor closed.');
            listener=await startSipLoopback(session);
            if(!control.current())throw Error('Editor closed.');
            control.session=session;control.listener=listener;control.sessionKind='rich';
            control.timer=setInterval(()=>{
                if(session.isRevoked()||!control.current())void this.stopSipControl(control);
            },5000);
            control.timer.unref?.();
            await vscode.env.clipboard.writeText(session.token);
            if(control.session!==session||!control.current())throw Error('Session closed.');
            vscode.window.showInformationMessage('SIP/1 note session listening on 127.0.0.1:'+listener.port+
                '. Token copied. Use Spectral Web: Stop SIP Note Session to revoke it.');
        } catch (_) {
            if(control.session===session)await this.stopSipControl(control);
            else if(listener)await listener.stop().catch(()=>{});
            else if(session)session.revoke();
            vscode.window.showWarningMessage('SIP/1 session was not started. Check the current rich view and try again.');
        } finally {this.sipStarting=false;}
    }

    async startActiveSipSourceProposalSession() {
        const control=[...this.sipControls.values()].find(c=>c.panel.active&&c.current());
        if(!control||control.document.uri.scheme!=='file'||control.document.isUntitled)
            return vscode.window.showInformationMessage('Open a named local Spectral rich view first.');
        if(this.localLiteralAdoption||this.sipStarting||this.legacyStarting||this.commandServers.size||
            [...this.sipControls.values()].some(c=>c.session||c.listener))
            return vscode.window.showInformationMessage('Finish local review and stop existing command listeners before starting a source proposal session.');
        const doc=control.document,key=doc.uri.toString(),state=this.stateByDocument.get(key),off=scope=>vscode.workspace.getConfiguration?.('files',scope)?.get('autoSave','off')==='off';
        if(vscode.workspace.isTrusted!==true||doc.isDirty!==false||!state?.refreshReady||state.conflicted||state.sipSaveRequiresReview||
            state.editorHtml!==state.lastSavedEditorHtml||!off(doc.uri)||!off(doc))
            return vscode.window.showInformationMessage('Save and review the source and rich view, and turn off Auto Save before starting a source proposal session.');
        this.sipStarting=true;let session=null,listener=null,announced=null;
        try{
            const choice=await vscode.window.showWarningMessage('Start a source-proposal-only SIP/1 session for the current named document? The token can submit one bounded literal source proposal. It cannot edit, execute code, inspect files, insert rich content or Save. A separate local Review Incoming Source Proposal command and explicit approval are required; keep Auto Save off. Token will be copied.',{modal:true},'Start source proposal session');
            if(choice!=='Start source proposal session'||!control.current()||!control.panel.active||this.localLiteralAdoption||this.legacyStarting||this.commandServers.size||
                [...this.sipControls.values()].some(c=>c.session||c.listener))return;
            if(vscode.workspace.isTrusted!==true||doc.isDirty!==false||this.stateByDocument.get(key)!==state||state.conflicted||state.sipSaveRequiresReview||!off(doc.uri)||!off(doc))
                throw Error('Current document changed during confirmation.');
            const nativeVersion=doc.version,opening=await control.enqueueEdit(()=>control.bridge.snapshot(control.signal));
            const clean=opening.ok?validSnapshot(opening.snapshot):null;
            if(!clean||!control.current()||!control.panel.active||doc.version!==nativeVersion||doc.isDirty!==false||
                state.conflicted||state.editorHtml!==state.lastSavedEditorHtml||clean.editorHtml!==state.cleanLiveHtml||clean.plainText!==state.cleanLivePlain)
                throw Error('The live rich editor is not clean.');
            session=await createSourceProposalSession(createReadOnlySourceProposalAdapter(vscode,this,control,companionHtmlUri));
            if(!control.current())throw Error('Editor closed.');
            control.session=session;control.sessionKind='source-proposal';
            listener=await startSipLoopback({revoke:session.revoke,isRevoked:session.isRevoked,handle:async bytes=>{
                const reply=await session.handle(bytes);
                if(reply.ok&&reply.op==='source.propose'&&reply.result.proposalId!==announced&&control.session===session){
                    announced=reply.result.proposalId;
                    try{void Promise.resolve(vscode.window.showInformationMessage('A literal source proposal is staged for this document (expires within five minutes). Nothing has been edited. Focus the rich tab and run Spectral Web: Review Incoming Source Proposal.')).catch(()=>{});}catch{}
                }
                return reply;
            }});
            control.listener=listener;if(!control.current()||control.session!==session)throw Error('Editor closed.');
            control.timer=setInterval(()=>{if(session.isRevoked()||!control.current())void this.stopSipControl(control);},5000);control.timer.unref?.();
            await vscode.env.clipboard.writeText(session.token);
            if(control.session!==session||!control.current())throw Error('Session closed.');
            vscode.window.showInformationMessage('Source proposal session listening on 127.0.0.1:'+listener.port+'. Token copied. No remote editing or Save granted.');
        }catch(_){
            if(control.session===session)await this.stopSipControl(control);else if(listener)await listener.stop().catch(()=>{});else session?.revoke();
            vscode.window.showWarningMessage('Source proposal session was not started. Check the clean current rich view and try again.');
        }finally{this.sipStarting=false;}
    }

    async reviewIncomingSourceProposal() {
        const control=[...this.sipControls.values()].find(c=>c.panel.active&&c.current()&&c.sessionKind==='source-proposal'&&c.session);
        if(!control)return vscode.window.showInformationMessage('Focus the named rich view with an active source proposal session.');
        if(this.localLiteralAdoption)return vscode.window.showInformationMessage('Finish the current local source review first.');
        const session=control.session,incoming=await session.takeForLocalReview();
        if(control.session!==session||!control.current())return vscode.window.showInformationMessage('The proposal session or editor closed; no local edit was applied.');
        if(incoming.status!=='requires-local-approval'){
            if(session.isRevoked())await this.stopSipControl(control);
            return vscode.window.showInformationMessage(incoming.status==='busy'?'The source proposal is still being prepared. Retry local review when ready.':'No current verified source proposal is pending. Start a new session if needed.');
        }
        await this.stopSipControl(control); // token revoked by take before any user review
        if(!control.current()||!control.panel.active)return vscode.window.showInformationMessage('The intended rich view is no longer active. No source proposal was applied.');
        return runLocalLiteralAdoption(vscode,this,companionHtmlUri,{incoming,targetControl:control});
    }

    async stopActiveSipSourceProposalSession() {
        const control=[...this.sipControls.values()].find(c=>c.panel.active&&c.sessionKind==='source-proposal'&&c.session);
        if(!control)return vscode.window.showInformationMessage('No active source proposal session in this editor.');
        await this.stopSipControl(control);vscode.window.showInformationMessage('Source proposal session stopped; any pending proposal discarded.');
    }

    async stopSipControl(control) {
        clearInterval(control.timer);control.timer=null;
        const session=control.session,listener=control.listener;
        control.session=null;control.listener=null;control.sessionKind=undefined;
        session?.revoke();
        if(listener)await listener.stop().catch(()=>{});
    }

    async stopActiveSipNoteSession() {
        const control=[...this.sipControls.values()].find(c=>c.panel.active&&c.session&&c.sessionKind!=='source-proposal');
        if(!control)return vscode.window.showInformationMessage('No active SIP note session in this editor.');
        await this.stopSipControl(control);
        vscode.window.showInformationMessage('SIP/1 note session stopped.');
    }

    disposeSipControls() {
        for(const c of this.sipControls.values()){c.bridge.dispose();void this.stopSipControl(c);}
        this.sipControls.clear();
    }

    async saveActiveRichLayer() {
        const first=[...this.htmlFirstPanels.values()].find(c=>c.panel.active);
        if(first){try{await first.save();}catch(e){vscode.window.showWarningMessage(e.message);}return;}
        const activePanel = [...this.panelsByDocument.entries()].find(([, panel]) => panel.active);
        if (!activePanel) {
            vscode.window.showInformationMessage('No active Spectral Web rich editor.');
            return;
        }

        const documentUri = vscode.Uri.parse(activePanel[0]);
        const document = vscode.workspace.textDocuments.find(doc => doc.uri.toString() === documentUri.toString());
        if (!document) {
            vscode.window.showInformationMessage('The active Spectral Web document is not available.');
            return;
        }

        try {
            const control = this.sipControls.get(document.uri.toString());
            if (control) await control.enqueueEdit(() => this.saveRichLayerForDocument(document));
            else await this.saveRichLayerForDocument(document);
        }
        catch (error) { vscode.window.showWarningMessage(error.message); }
    }

    async recoverAcknowledgedDraft(document, state) {
        if (!state || state.editorHtml === state.lastSavedEditorHtml) return null;
        const editorHtml = state.editorHtml, plainText = state.plainText;
        if (state.recoveryUri && state.recoveryHtml === editorHtml && state.recoveryText === plainText) return null;
        if (state.ordinaryRecovery && state.ordinaryRecoveryHtml === editorHtml &&
            state.ordinaryRecoveryText === plainText) {
            await state.ordinaryRecovery;
            return null;
        }
        const uri = recoveryHtmlUri(document.uri);
        const html = buildSpectralHtmlDocument({
            sourceFileName: basename(document.uri), sourceUri: document.uri.toString(), plainText, editorHtml
        });
        const pending = (state.ordinaryRecovery || Promise.resolve()).catch(() => {})
            .then(() => vscode.workspace.fs.writeFile(uri, Buffer.from(html, 'utf8')))
            .then(() => uri);
        Object.assign(state, { ordinaryRecovery: pending, ordinaryRecoveryHtml: editorHtml,
            ordinaryRecoveryText: plainText });
        try { return await pending; }
        catch (error) {
            if (state.ordinaryRecovery === pending) state.ordinaryRecovery = undefined;
            throw error;
        }
    }

    // A TextDocument save event does not identify which editor/tab initiated it.
    // Only explicit rich saves may write the canonical companion.
    // A standalone saved Spectral .html companion can be the sole
    // surviving representation. Derive only the adjacent suffixless
    // name from the selected path, never follow sourceUri metadata.
    async resolveRichSourceUri(uri) {
        if(!uri||uri.scheme!=='file'||!uri.fsPath?.toLowerCase().endsWith('.html'))return uri;
        const filename=localPath(uri);
        // Ordinary HTML is still a valid source file. Only the explicitly
        // identified Spectral companion envelope enters this recovery flow.
        const observed=await readRegular(filename);
        if(!observed)return uri;
        const html=observed.bytes.toString('utf8');
        if(!Buffer.from(html,'utf8').equals(observed.bytes))return uri;
        const meta=extractCompanionMetadata(html),fragment=extractEditorInnerHtml(html);
        const standaloneMarker=/data-spectral-standalone\s*=\s*["']true["']/i.test(html);
        const metadataMarker=/\bid\s*=\s*(?:["']spectralweb-metadata["']|spectralweb-metadata(?=[\s>/]))/i.test(html);
        const editorHint=/\bid\s*=\s*(?:["']editor["']|editor(?=[\s>/]))/i.test(html);
        // A marker mentioned in an ordinary comment or script is not
        // an actual attribute of the verified editor element.
        let checkedLayout=null;
        if(!meta&&!metadataMarker&&standaloneMarker)try{checkedLayout=standaloneLayout(html);}catch{/* explicit local mode selection below */}
        if(!meta&&!metadataMarker&&!checkedLayout?.standalone){
            if(!editorHint&&!standaloneMarker)return uri; // ordinary HTML programming source
            // A generic editor ID also occurs in unrelated web applications.
            // Do not infer standalone source authority from that ID alone.
            // Keep legacy unmarked exports deliberately accessible.
            const asSource='Open HTML markup as source',asRich='Open as standalone Spectral HTML';
            const selected=await vscode.window.showWarningMessage('This HTML contains an editor element but no Spectral source declaration.',{modal:true,
                detail:'Open its HTML markup as ordinary source, or explicitly treat its verified editor content as a standalone Spectral document. Neither option creates a suffixless source on opening.'},asSource,asRich);
            if(selected===asSource)return uri;
            if(selected!==asRich)return null;
            if(!sameRecord(observed,await readRegular(filename)))throw Error('The selected HTML changed during mode selection. Reopen and choose again.');
        }
        const sourcePath=filename.slice(0,-5),sourceUri=vscode.Uri.file(sourcePath);
        if(!path.basename(sourcePath))throw Error('The HTML filename does not identify an adjacent source.');
        if(meta&&meta.sourceFileName!==basename(sourceUri))throw Error('The embedded source filename does not match this adjacent suffixless source.');
        const dirty=()=> (vscode.workspace.textDocuments??[]).some(doc=>doc.isDirty&&doc.uri?.scheme==='file'&&
            (process.platform==='win32'?doc.uri.fsPath.toLowerCase()===filename.toLowerCase():doc.uri.fsPath===filename));
        if(dirty())throw Error('Save the selected HTML companion before opening its corresponding rich editor.');
        const existing=await readRegular(sourcePath);
        if(existing){
            if(!meta||fragment===null)throw Error('An adjacent source already exists. Open its normal rich editor to reconcile; standalone HTML cannot silently replace that source.');
            verifyLiveCandidateMarkup(meta.plainText,fragment,fragment);
            this.directRichOpenIntents.set(sourceUri.toString(),{source:meta.plainText,editorHtml:fragment,fingerprint:fingerprint(observed.bytes),expires:Date.now()+10000});
            return sourceUri;
        }
        if(vscode.workspace.isTrusted===false)throw Error('Trust this local workspace before opening an HTML-only rich editor.');
        const layout=checkedLayout??standaloneLayout(html);
        if(layout.declaredMetadataRaw!==null)flatMetadata(layout.declaredMetadataRaw); // duplicate or invalid declarations are not source authority
        if(Boolean(meta)!==Boolean(layout.declaredMetadata)||meta&&(layout.declaredMetadata.plainText!==meta.plainText||layout.declaredMetadata.sourceFileName!==meta.sourceFileName))throw Error('The selected companion has ambiguous source metadata.');
        const base=meta?meta.plainText:layout.source;
        verifyLiveCandidateMarkup(base,layout.fragment,layout.fragment);
        await this.openHtmlFirstEditor({sourceUri,companionUri:uri,observed,base,fragment:layout.fragment,derived:!meta});
        return null;
    }

    async openHtmlFirstEditor({sourceUri,companionUri,observed,base,fragment,derived}) {
        const key=sourceUri.toString(),sourcePath=localPath(sourceUri),companionPath=localPath(companionUri);
        const existing=this.htmlFirstPanels.get(key);
        if(existing){existing.panel.reveal?.(undefined,false);return;}
        if(this.panelsByDocument.has(key))throw Error('A rich draft for the same source is already open. Review that editor before opening another.');
        const parent=await parentRecord(sourcePath);
        const dirtyInput=()=> (vscode.workspace.textDocuments??[]).some(d=>d.isDirty&&d.uri?.scheme==='file'&&
            [sourcePath,companionPath].some(p=>process.platform==='win32'?p.toLowerCase()===d.uri.fsPath.toLowerCase():p===d.uri.fsPath));
        const checkAbsent=async()=>{
            await verifyParent(parent);
            if(vscode.workspace.isTrusted===false||dirtyInput()||await readRegular(sourcePath)||!sameRecord(observed,await readRegular(companionPath)))
                throw Error('Source appeared, companion changed, or an input has unsaved edits. Nothing was overwritten. Reopen/review both versions.');
        };
        await checkAbsent();
        let shell=null;
        if(!derived)try{
            const candidate=splitEnvelope(observed.bytes.toString('utf8'),base);
            // Only retain metadata bound to this exact location (or an
            // envelope with no location declaration). A stale declared path
            // is not silently carried into the new pair.
            if(candidate.fragment===fragment&&(!Object.hasOwn(candidate.metadata,'sourceUri')||candidate.metadata.sourceUri===key))
                shell=candidate;
        }catch{/* recover original and use a clearly disclosed native shell */}
        const title='Spectral: '+basename(sourceUri)+' (HTML only)';
        const panel=vscode.window.createWebviewPanel('spectralweb.htmlFirstEditor',title,vscode.ViewColumn?.Beside,
            {enableScripts:true,enableCommandUris:false,retainContextWhenHidden:true,localResourceRoots:[
                vscode.Uri.joinPath(this.context.extensionUri,'media'),vscode.Uri.joinPath(this.context.extensionUri,'plugins')]});
        const generation=randomUUID(),lifetime=new AbortController(),bridge=createSipEditorBridge(panel.webview);
        let closed=false,busy=false,completed=false,invalid=false,ready=false,draft=null,baseline=null;
        const control={panel,save:null};
        const current=()=>!closed&&!completed&&!invalid&&!lifetime.signal.aborted&&this.htmlFirstPanels.get(key)===control&&
            vscode.workspace.isTrusted!==false&&panel.active===true&&panel.visible!==false&&!dirtyInput();
        const same=(a,b)=>a&&b&&a.epoch===b.epoch&&a.plainText===b.plainText&&a.editorHtml===b.editorHtml;
        const contentSame=(a,b)=>a&&b&&a.plainText===b.plainText&&a.editorHtml===b.editorHtml;
        const unsaved=()=>!!baseline&&!!draft&&!contentSame(baseline,draft);
        const updateTitle=()=>{if(!closed)panel.title=(unsaved()?'* ':'')+title+(completed?' (paired files saved)':'');};
        const acceptDraft=next=>{
            if(next.epoch>=Math.max(baseline?.epoch??0,draft?.epoch??0)){
                draft=next;updateTitle();
            }
        };
        const compose=(proposed,editorHtml)=>{
            if(!shell)return buildSpectralHtmlDocument({sourceFileName:basename(sourceUri),sourceUri:key,plainText:proposed,editorHtml});
            // splitEnvelope's alternating literal spans and known field
            // names make this edit independent of script/style contents.
            const serialized=JSON.stringify(proposed).replace(/[<>&]/g,c=>({'<':'\\u003c','>':'\\u003e','&':'\\u0026'}[c]));
            const savedAt=new Date().toISOString();
            const changes={editor:editorHtml,plainText:serialized,savedAt:JSON.stringify(savedAt)};
            const candidate=shell.pieces.map((piece,i)=>i%2===1?changes[piece]:piece).join('');
            const checked=splitEnvelope(candidate,proposed);
            if(checked.shellHash!==shell.shellHash||checked.fragment!==editorHtml||
                checked.metadata.sourceUri!==shell.metadata.sourceUri||
                (shell.metadata.savedAt!==undefined&&checked.metadata.savedAt!==savedAt))
                throw Error('The saved HTML shell cannot be round-tripped exactly. No files were written.');
            verifyLiveCandidateMarkup(proposed,editorHtml,checked.fragment);
            return candidate;
        };
        const snapshot=async()=>{const reply=await bridge.snapshot(lifetime.signal);if(!reply.ok)throw Error('Live rich snapshot was not confirmed.');return validSnapshot(reply.snapshot);};
        const parse=m=>validSnapshot({epoch:m.sipEpoch,plainText:m.plainText,editorHtml:m.editorHtml});
        const save=async pending=>{
            if(ready)acceptDraft(pending);
            if(busy||!current()||!ready)throw Error('Use the active verified HTML-only rich editor; no source or companion was written.');
            busy=true;let recovery=[],written=null;
            try{
                if(!same(pending,await snapshot())||draft&&pending.epoch<draft.epoch)throw Error('The rich draft changed. Save again.');
                const proposed=reconcileSourceEdit(base,pending.plainText).text;
                if(projectSourceText(proposed)!==pending.plainText)throw Error('Cannot derive the exact intended source safely.');
                verifyLiveCandidateMarkup(proposed,pending.editorHtml,pending.editorHtml);
                const bytes=Buffer.from(proposed,'utf8'),html=Buffer.from(compose(proposed,pending.editorHtml),'utf8');
                if(bytes.toString('utf8')!==proposed)throw Error('Source is not lossless UTF-8.');
                const checkLive=async()=>{
                    if(!current()||!same(pending,await snapshot())||!current())throw Error('The rich draft or editor changed. Save again.');
                    await verifyParent(parent);
                };
                const preflight=async()=>{await checkLive();await checkAbsent();if(!current())throw Error('Editor is no longer current.');};
                await preflight();
                const prefix=sourcePath+'.spectral-recovery-'+randomUUID();
                recovery.push(await writeRecovery(prefix+'.companion.html',observed.bytes));
                recovery.push(await writeRecovery(prefix+'.rich-draft.html',html));
                await preflight();
                written=await publishSource({filename:sourcePath,old:null,bytes,parent,verify:preflight});
                const recheck=async()=>{
                    try{await checkLive();return current()&&sameRecord(written,await readRegular(sourcePath));}catch{return false;}
                };
                const result=await saveCurrentCompanion({sourcePath,companionPath,source:proposed,expectedBytes:html,
                    expectedCompanion:fingerprint(observed.bytes),recheck,stillCurrent:current,recover:async()=>true});
                if(result.errorCode)throw Error('Source creation succeeded, but the HTML commit was not confirmed. The original companion and rich draft are recoverable. Reopen/review before saving again.');
                completed=true;baseline=pending;updateTitle();
                vscode.window.showInformationMessage('Spectral created '+basename(sourceUri)+' and saved both views. Previous HTML and rich draft preserved.');
                let after;
                try{after=await snapshot();acceptDraft(after);}
                catch{vscode.window.showWarningMessage('Both files were saved. Could not verify the current in-memory editor after Save; review it before closing.');return;}
                if(unsaved()){vscode.window.showWarningMessage('Both files were saved, but newer unsaved changes remain in this tab. Review/copy them into the paired editor before closing.');return;}

                // Once a real native source exists, return to the ordinary
                // paired custom editor (and its plain-save reconciliation).
                try{
                    await vscode.commands.executeCommand('vscode.openWith',sourceUri,VIEW_TYPE);
                    const final=await snapshot();
                    if(contentSame(pending,final))panel.dispose();
                    else{acceptDraft(final);vscode.window.showWarningMessage('Both files were saved, but newer rich changes remain in the HTML-only tab. Review them before closing it.');}
                }catch{vscode.window.showWarningMessage('Both files were saved. Open the new source using Open Rich Editor to continue; close the HTML-only tab only after reviewing it.');}
            }catch(error){
                if(written)invalid=true;
                throw Error(error.message+(recovery.length?' Recovery copies: '+recovery.map(x=>path.basename(x)).join(', ')+'.':''));
            }finally{busy=false;}
        };
        control.save=async()=>save(await snapshot());
        this.htmlFirstPanels.set(key,control);
        const report=error=>vscode.window.showWarningMessage('Spectral HTML-only save: '+error.message);
        const sub=panel.webview.onDidReceiveMessage(async m=>{
            if(!m||closed)return;
            if(m.type==='sipSnapshotResult'){bridge.receive(m);return;}
            if(m.type==='initialProjectionMismatch'){invalid=true;report(Error('Opening HTML projection does not verify; no save is permitted.'));return;}
            if(m.generation!==generation)return;
            try{
                if(m.type==='richViewReady'&&!ready){
                    const opened=validSnapshot(m.snapshot);
                    if(opened.plainText!==projectSourceText(base))throw Error('Opening HTML projection differs from its source; no save is permitted.');
                    verifyLiveCandidateMarkup(base,fragment,opened.editorHtml);
                    baseline=opened;ready=true;updateTitle();await panel.webview.postMessage({type:'richViewReadyAccepted',generation});
                }else if(m.type==='changed'&&ready){
                    acceptDraft(parse(m));
                }else if(m.type==='saveAll'&&m.intent==='rich-commit'&&!m.requestId){await save(parse(m));}
                else if(m.type==='refreshRichView')vscode.window.setStatusBarMessage('No saved plain source yet. Rich Ctrl+S creates both views.',6000);
            }catch(error){report(error);}
        });
        panel.onDidDispose(()=>{
            closed=true;lifetime.abort();bridge.dispose();sub?.dispose();
            if(this.htmlFirstPanels.get(key)===control)this.htmlFirstPanels.delete(key);
            if(unsaved())
                vscode.window.showWarningMessage('HTML-only editor closed with unsaved rich changes. '+(completed?'The last explicit save remains on disk.':'Unsaved rich changes were not confirmed in both files.'));
        });
        const renderedDocument={uri:sourceUri,getText:()=>base};
        this.context.subscriptions?.push(panel);
        panel.webview.html=this.getWebviewHtml(panel.webview,renderedDocument,fragment,generation,{htmlFirst:true,derived,preserveShell:!!shell});
        vscode.window.showInformationMessage('Opened HTML-only rich editor. Ctrl+S creates the adjacent plain source and saves both views; nothing has been written. '+(shell?'First Save preserves the original outer HTML shell; custom outer styles are not applied in this preview.':'First Save generates a standard Spectral shell; original outer styles and other shell content remain in the recovery copy.'));
    }

    async openRichForUri(uri) {
        try{
            const target=await this.resolveRichSourceUri(uri);
            if(target){
                try{await vscode.commands.executeCommand('vscode.openWith',target,VIEW_TYPE);}
                finally{this.directRichOpenIntents.delete(target.toString());}
            }
            return target;
        }catch(error){vscode.window.showWarningMessage('Could not open Spectral rich view: '+error.message);return null;}
    }

    // Explicit local one-shot measurement, independent of persistence,
    // source authority and every remote command capability.
    async openMeasuredRichForUri(uri){
        if(uri?.scheme!=='file'||!uri.fsPath||/\.html?$/i.test(uri.fsPath)){
            vscode.window.showInformationMessage('Select a named plain source tab (not a rich HTML companion) before measuring its opening.');return;
        }
        const run=this.openingPerformance.begin();
        try{
            const target=await this.resolveRichSourceUri(uri);
            if(!target||this.panelsByDocument.has(target.toString())){
                this.openingPerformance.end(run,'unavailable');
                vscode.window.showInformationMessage('Close the existing Spectral rich view before measuring a new opening.');return;
            }
            if(!this.openingPerformance.target(run,target.toString()))return;
            try{await vscode.commands.executeCommand('vscode.openWith',target,VIEW_TYPE);}
            finally{this.directRichOpenIntents.delete(target.toString());}
        }catch(error){
            this.openingPerformance.end(run,'failed');
            vscode.window.showWarningMessage('Could not open measured Spectral rich view: '+error.message);
        }
    }
    showOpeningPerformance(){
        if(!this.openingPerformanceOutput){
            this.openingPerformanceOutput=vscode.window.createOutputChannel('Spectral Opening Timing');
            this.context.subscriptions.push(this.openingPerformanceOutput);
        }
        const output=this.openingPerformanceOutput;output.clear();
        output.appendLine(JSON.stringify(this.openingPerformance.report(),null,2));output.show(true);
    }

    // Native approval is mandatory for external navigation; a webview
    // message (even one claiming a human gesture) is not itself authority.
    async openPassiveTypedLink(control,message) {
        const {document,panel}=control,key=document.uri.toString();
        const state=this.stateByDocument.get(key);
        const current=()=>Boolean(state)&&typeof message.generation==='string'&&control.current()&&panel.active&&panel.visible!==false&&vscode.workspace.isTrusted!==false&&
            document.uri.scheme==='file'&&!document.isUntitled&&this.stateByDocument.get(key)===state&&
            state?.refreshGeneration===message.generation&&!this.commandServers.size&&!this.legacyStarting;
        if(!current()||!Number.isSafeInteger(message.epoch))throw Error('Active trusted named rich editor required.');
        const p=recognizeTypedLink(message.raw,message.id);
        if(!p||p.target.kind!=='https')throw Error('Only a canonical passive HTTPS reference may request external navigation.');
        const observe=async()=>{
            const reply=await control.bridge.snapshot(control.signal);
            if(!reply.ok)throw Error('Live reference evidence unavailable.');
            const s=validSnapshot(reply.snapshot);
            if(s.epoch!==message.epoch||!current())throw Error('Reference changed; click it again.');
            const meta=JSON.stringify({format:'spectralweb-vscode-html',version:1,plainText:s.plainText}).replace(/</g,'\\u003c');
            const envelope='<div id="editor" class="editor">\n'+s.editorHtml+'\n</div>\n<script id="spectralweb-metadata" type="application/json">'+meta+'</script>';
            const inv=inspectEditorHtml(envelope,{sourceText:s.plainText,sourceByteHash:fingerprint(Buffer.from(s.plainText,'utf8'))});
            const matches=inv.inventory.filter(x=>x.id===p.id);
            // Inventory counts only semantic records; an authored or inside-
            // media ID collision must also refuse, including the editor root.
            const identities=createEditorBoundaryIndex(s.editorHtml);
            if(p.id==='editor'||!identities.ids.has(p.id)||identities.duplicateIds.has(p.id)||
                !inv.projectionVerified||!inv.analysisAvailable||matches.length!==1||matches[0].rawHash!==fingerprint(Buffer.from(p.html,'utf8'))||
                matches[0].typedLink?.target.url!==p.target.url)throw Error('The exact unique canonical reference is not in the current rich snapshot.');
            return s;
        };
        const before=await observe();
        const yes='Open HTTPS reference';
        const choice=await vscode.window.showWarningMessage('Open an external reference from the rich editor?',{modal:true,detail:p.target.url},yes);
        if(choice!==yes)return false;
        const after=await observe();
        if(before.editorHtml!==after.editorHtml||before.plainText!==after.plainText||!current())
            throw Error('Rich content changed during confirmation; click the reference again.');
        const destination=vscode.Uri.parse(p.target.url,true);
        if(new URL(destination.toString()).href!==p.target.url)throw Error('Native URL serialization differs from the approved reference.');
        return vscode.env.openExternal(destination);
    }

    async refreshActiveRichView() {
        // Prefer the actually active rich panel; otherwise the active plain
        // file determines the only permitted target (never an unrelated tab).
        const active=[...this.sipControls.values()].find(c=>c.panel.active && c.current());
        if(active)return this.requestRichRefresh(active);
        const document=vscode.window.activeTextEditor?.document;
        if(!document||document.uri.scheme!=='file'||document.isUntitled)
            return vscode.window.showInformationMessage('Open a named source file first.');
        let target=document.uri;
        // If the selected plain tab is actually a saved Spectral companion,
        // use its adjacent source. Dirty HTML is never used as authority.
        if(document.isDirty===false && target.fsPath?.toLowerCase().endsWith('.html')){
            try{target=await this.resolveRichSourceUri(target);}
            catch(error){return vscode.window.showWarningMessage(error.message);}
            if(!target)return;
        }
        const key=target.toString();
        let control=this.sipControls.get(key);
        if(control?.current()){
            this.directRichOpenIntents.delete(key);
            control.panel.reveal?.(undefined,false);
            return this.requestRichRefresh(control);
        }
        if(document.isDirty!==false){
            this.directRichOpenIntents.delete(key);
            return vscode.window.showInformationMessage('Save the plain source first; Spectral refresh does not save or discard either editor.');
        }
        try{await vscode.commands.executeCommand('vscode.openWith',target,VIEW_TYPE);}
        finally{this.directRichOpenIntents.delete(key);}
        control=this.sipControls.get(key);
        if(control?.current())return this.requestRichRefresh(control);
    }

    async requestRichRefresh(control) {
        const {document}=control;
        if(document.isDirty!==false)return vscode.window.showInformationMessage('Save the plain source first; Spectral refresh does not save or discard either editor.');
        const state=this.stateByDocument.get(document.uri.toString());
        if(!state || !control.current())return;
        if(state.plainText===document.getText() && !state.conflicted)
            return vscode.window.setStatusBarMessage('Spectral rich view already shows the current source; rich edits unchanged.',6000);
        try {
            await this.handleOrdinarySourceSave(document,{manual:true});
            if(control.current()&&!state.refreshReady&&!state.initialProjectionRejected)
                await control.panel.webview.postMessage({type:'richViewReadyRequest',generation:state.refreshGeneration});
        }
        catch(error){vscode.window.showWarningMessage('Spectral refresh not confirmed: '+error.message);}
    }

    async resumePendingRichRefresh(document,control) {
        const state=this.stateByDocument.get(document.uri.toString()),pending=state?.pendingRefresh;
        if(!control.current()||control.panel.visible===false||!pending)return;
        if(document.isDirty!==false||document.version!==pending.version||document.getText()!==pending.source)return;
        if(!state.refreshReady)return; // late immutable opening acknowledgement will retry
        state.pendingRefresh=undefined;
        try{await this.handleOrdinarySourceSave(document);}
        catch(error){vscode.window.showWarningMessage(error.message);}
    }

    async handleOrdinarySourceSave(document,{manual=false}={}) {
        const key = document.uri.toString();
        if (this.richSourceSaves.has(key)) return;
        const current = document.getText();
        const state = this.stateByDocument.get(key);
        if (state && state.plainText !== current) state.conflicted = true;
        if(state&&document.isDirty===false)state.savedSourceText=current;
        const recovery = await this.recoverAcknowledgedDraft(document, state);
        let bytes;
        try { bytes = await vscode.workspace.fs.readFile(companionHtmlUri(document.uri)); }
        catch (error) {
            if (error.code === 'FileNotFound' || error.code === 'ENOENT') {
                if (recovery) vscode.window.setStatusBarMessage('Spectral snapshot preserved in ' + basename(recovery), 6000);
                return;
            }
            throw error;
        }
        const html = Buffer.from(bytes).toString('utf8');
        const metadata = extractCompanionMetadata(html);
        if (!metadata && extractEditorInnerHtml(html) === null) return;
        if(state&&state.conflicted&&state.plainText!==current&&
            (this.sipControls.get(key)?.panel.visible===false||!state.refreshReady&&!state.initialProjectionRejected)&&document.isDirty===false&&Number.isSafeInteger(document.version)){
            state.pendingRefresh={source:current,version:document.version};
            const waiting=!state.refreshReady?'the rich view has supplied its opening snapshot':'the rich tab becomes visible';
            const recovered=recovery?' A separate rich-view snapshot was preserved in '+basename(recovery)+'.':'';
            const notice='Source saved; Spectral companion left unchanged.'+recovered+' Reconciliation will be attempted when '+waiting+'. Ctrl+Alt+Shift+R retries safely.';
            // Without an opening acknowledgement the visible view might never
            // resume; explain the fallback once, rather than only a status flash.
            if(!state.refreshReady&&this.sipControls.get(key)?.panel.visible!==false&&
                (this.sourceSaveWarnings.get(document)!==current||recovery)){
                this.sourceSaveWarnings.set(document,current);
                vscode.window.showInformationMessage(notice);
            }else vscode.window.setStatusBarMessage(notice,8000);
            return;
        }
        if(state)state.pendingRefresh=undefined;
        if(state && state.conflicted && state.plainText!==current){
            const control=this.sipControls.get(key);
            // Coalesce readiness, reveal and manual requests for the same saved
            // version while a conditional refresh is in flight. A newer save
            // still queues separately and invalidates the old verification.
            if(control?.refreshTask?.version===document.version && control.refreshTask.source===current)return;
            const task={version:document.version,source:current};
            if(control)control.refreshTask=task;
            try{if(await this.attemptOrdinaryRefresh(document,state,current,Buffer.from(bytes)))return;}
            finally{if(control?.refreshTask===task)control.refreshTask=undefined;}
        }
        if(manual){
            const reason=state?.initialRefreshBlocked||state?.initialProjectionRejected?'the opening preview requires annotation review'
                :state?.combinedAdoptionUncertain?'a previous combined adoption needs review'
                :state&&fingerprint(Buffer.from(bytes))!==state.companionFingerprint?'the companion changed outside this view'
                :this.commandServers.size?'a legacy command server is active'
                :'the current source and rich view could not be verified';
            return vscode.window.showInformationMessage('Spectral refresh retained both versions: '+reason+'. Review or reopen the rich view; no file was overwritten.');
        }
        if(state && !state.conflicted && state.autoRefreshedSource===current && state.plainText===current)return;
        const recovered = recovery ? ' A separate rich-view snapshot was preserved in ' + basename(recovery) + '.' : '';
        if (metadata?.plainText === current) {
            this.sourceSaveWarnings.delete(document);
            if (recovery) vscode.window.setStatusBarMessage('Source saved.' + recovered +
                ' Use the rich editor to save its companion.', 8000);
            return;
        }
        if (this.sourceSaveWarnings.get(document) === current && !recovery) return;
        this.sourceSaveWarnings.set(document, current);
        vscode.window.showInformationMessage('Source saved; Spectral companion left unchanged.' +
            recovered + (state?' Use Ctrl+Alt+Shift+R in the rich view to retry safely, or reopen for review.':' Open the rich editor to attempt reconciliation; original annotations remain recoverable.'));
    }

    // An ordinary save is authoritative for source only. The live view may
    // receive a verified preview, never an implicit source/companion write.
    async preserveRefreshDraft(document, state, snapshot) {
        if (state.refreshDraft?.editorHtml === snapshot.editorHtml &&
            state.refreshDraft?.plainText === snapshot.plainText) return state.refreshDraft.uri;
        const uri = recoveryHtmlUri(document.uri);
        let raw = snapshot.plainText;
        try {
            const eol = vscode.EndOfLine ? (document.eol === vscode.EndOfLine.CRLF ? '\r\n' : '\n') : undefined;
            raw = reconcileSourceEdit(state.plainText, snapshot.plainText, eol).text;
        } catch (_) { /* preserve exact observed projection in recovery only */ }
        const bytes = Buffer.from(buildSpectralHtmlDocument({sourceFileName:basename(document.uri),
            sourceUri:document.uri.toString(),plainText:raw,editorHtml:snapshot.editorHtml}), 'utf8');
        await vscode.workspace.fs.writeFile(uri,bytes);
        if(!Buffer.from(await vscode.workspace.fs.readFile(uri)).equals(bytes))throw Error('Rich draft recovery could not be verified.');
        state.refreshDraft={...snapshot,uri};
        return uri;
    }

    async attemptOrdinaryRefresh(document,state,current,companionBytes) {
        const key=document.uri.toString(),control=this.sipControls.get(key);
        if(!control || !state.refreshReady || state.combinedAdoptionUncertain || state.initialRefreshBlocked ||
            document.uri.scheme!=='file' || document.isDirty!==false ||
            !Number.isSafeInteger(document.version) || this.commandServers.size ||
            fingerprint(companionBytes)!==state.companionFingerprint)return false;
        const version=document.version, generation=state.refreshGeneration, oldSource=state.plainText;
        const generationMatches=()=>state.refreshGeneration===generation && state.plainText===oldSource;
        const companion=companionHtmlUri(document.uri);
        const dirtyCompanion=()=> (vscode.workspace.textDocuments||[]).some(d=>d.isDirty &&
            (d.uri.toString()===companion.toString() || (process.platform==='win32' && d.uri.scheme==='file' &&
                d.uri.fsPath.toLowerCase()===companion.fsPath.toLowerCase())));
        const still=()=>control.current() && this.stateByDocument.get(key)===state && generationMatches() &&
            state.conflicted && document.version===version && document.getText()===current &&
            document.isDirty===false && !dirtyCompanion() && !this.commandServers.size;
        const verify=async()=>{
            if(!still())return null;
            try{
                const actual=Buffer.from(await vscode.workspace.fs.readFile(document.uri));
                const expected=Buffer.from(current,'utf8');
                if(!actual.equals(expected)&&!actual.equals(Buffer.concat([Buffer.from([0xef,0xbb,0xbf]),expected])))return null;
                const observed=Buffer.from(await vscode.workspace.fs.readFile(companion));
                if(!observed.equals(companionBytes)||!still())return null;
                return actual;
            }catch(_){return null;}
        };
        const snapshot=async()=>{const r=await control.bridge.snapshot(control.signal);if(!r.ok)throw Error('Live rich snapshot unavailable.');return validSnapshot(r.snapshot);};
        const same=(a,b)=>a.epoch===b.epoch&&a.plainText===b.plainText&&a.editorHtml===b.editorHtml;
        const backup=async()=>{
            let uri=state.refreshCompanionBackup?.uri;
            if(!uri||state.refreshCompanionBackup.fingerprint!==state.companionFingerprint||
                !Buffer.from(await vscode.workspace.fs.readFile(uri).catch(()=>[])).equals(companionBytes)){
                uri=recoveryHtmlUri(document.uri);
                await vscode.workspace.fs.writeFile(uri,companionBytes);
                if(!Buffer.from(await vscode.workspace.fs.readFile(uri)).equals(companionBytes))throw Error('Companion recovery could not be verified.');
                state.refreshCompanionBackup={uri,fingerprint:state.companionFingerprint};
            }
            return uri;
        };
        const merge=async(s,dirty)=>{
            if(!await verify() || s.plainText!==projectSourceText(oldSource))return false;
            const eol=vscode.EndOfLine?(document.eol===vscode.EndOfLine.CRLF?'\r\n':'\n'):undefined;
            const appendProof=provesWholeLineAppend(state.appendEvidence,oldSource,current,version);
            const nativePlan=wholeLinePlan(state.nativeOrigins,oldSource,current,version);
            const result=reconcileLiveSourcePreview(s.editorHtml,oldSource,current,eol,appendProof,nativePlan);
            // Even retained annotations on a changed line can be semantically
            // ambiguous. Leave the live draft intact when review is needed.
            if(result.html===null || result.unresolved!==0 || (result.conflicts||[]).some(c=>c.status==='retained-needs-review')){
                const uri=await backup();
                await this.notifyReconciliation(document,uri,result,'retained');
                return true;
            }
            await backup();
            if(!await verify())return false;
            const nextGeneration=randomUUID(),expectedProjection=projectSourceText(current);
            let candidate=result.html,verifiedPrepared=null;
            if(result.verifiedNativeAppend||result.verifiedNativeLines||result.verifiedNativeSplice){
                // A detached parse must preserve every original annotation,
                // opaque element and source-line identity before the live CAS.
                const prepared=await control.bridge.probePreview({generation,nextGeneration,expected:s,
                    candidate,expectedProjection,deadline:Date.now()+4500},control.signal);
                if(!prepared.ok||prepared.generation!==generation||prepared.epoch!==s.epoch||
                    prepared.plainText!==expectedProjection||typeof prepared.preparedHtml!=='string'||!await verify()){
                    vscode.window.showInformationMessage('Native edit preview could not verify the live layout; rich view retained. Ctrl+Alt+Shift+R retries safely.');
                    return true;
                }
                if(result.verifiedNativeAppend)verifyLiveAppendMarkup(oldSource,s.editorHtml,current,prepared.preparedHtml);
                else if(result.verifiedNativeSplice)verifyLiveNativeSpliceMarkup(oldSource,s.editorHtml,current,prepared.preparedHtml,nativePlan.evidence);
                else verifyLiveNativeLineMarkup(oldSource,s.editorHtml,current,prepared.preparedHtml,nativePlan);
                candidate=verifiedPrepared=prepared.preparedHtml;
                if(!await verify())return false;
            }
            const reply=await control.bridge.refreshPreview({generation,nextGeneration,expected:s,
                candidate,expectedProjection,deadline:Date.now()+4500},control.signal);
            if(!reply.ok){
                const reason=reply.reason==='editor-changed-or-busy'?'editor changed or a note/media/edit operation is still open':String(reply.reason||'refresh refused');
                vscode.window.showInformationMessage('Saved source unchanged; rich view retained ('+reason+'). Finish the active operation and press Ctrl+Alt+Shift+R to retry, or reopen for review.');
                return true;
            }
            const after=validSnapshot(reply.snapshot);
            if(reply.generation!==nextGeneration||reply.preparedHtml!==after.editorHtml||
                after.plainText!==expectedProjection||after.epoch<=s.epoch||
                (verifiedPrepared!==null&&after.editorHtml!==verifiedPrepared)||!await verify())
                throw Error('Rich refresh could not be confirmed. Keep the view open and reopen/review; source and companion were not written.');
            Object.assign(state,{plainText:current,editorHtml:after.editorHtml,refreshGeneration:nextGeneration,appendEvidence:beginAppendEvidence(current,document.version),nativeOrigins:captureNativeOrigins(current,document.version),
                sipEpoch:after.epoch,conflicted:false,sipSaveRequiresReview:true,autoRefreshedSource:current});
            if(!dirty)Object.assign(state,{lastSavedEditorHtml:after.editorHtml,cleanLiveHtml:after.editorHtml,cleanLivePlain:after.plainText});
            this.sourceSaveWarnings.delete(document);
            this.updateRichPersistenceTitle(document,control.panel);
            vscode.window.setStatusBarMessage('Spectral merged saved source into the open rich preview; companion unchanged. Save rich view explicitly when reviewed.',8000);
            return true;
        };
        const review=async(s)=>{
            const bytes=await verify();
            if(!bytes||!same(s,await snapshot())||!await verify())throw Error('Source or rich draft changed; save/review again.');
            const eol=vscode.EndOfLine?(document.eol===vscode.EndOfLine.CRLF?'\r\n':'\n'):undefined;
            const proposed=reconcileSourceEdit(oldSource,s.plainText,eol).text;
            const token=randomUUID(),saved=document.uri.with({path:document.uri.path+'.spectral-source-recovery-'+token+'.txt'}),
                candidate=document.uri.with({path:document.uri.path+'.spectral-rich-version-'+token+'.txt'});
            const candidateBytes=Buffer.concat([bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))?Buffer.from([0xef,0xbb,0xbf]):Buffer.alloc(0),Buffer.from(proposed,'utf8')]);
            await vscode.workspace.fs.writeFile(saved,bytes);
            await vscode.workspace.fs.writeFile(candidate,candidateBytes);
            if(!Buffer.from(await vscode.workspace.fs.readFile(saved)).equals(bytes)||
                !Buffer.from(await vscode.workspace.fs.readFile(candidate)).equals(candidateBytes))throw Error('Source review copies could not be verified.');
            if(!await verify()||!same(s,await snapshot()))throw Error('Versions changed; recovery copies kept, review not opened.');
            await vscode.commands.executeCommand('vscode.diff',saved,candidate,'Spectral: saved source ↔ rich draft (isolated copies)');
            const adopt='Use rich version in source buffer';
            // Review is an isolated diff. Only a second, explicit user action
            // may adopt the reviewed candidate, and then only in the native
            // unsaved source buffer. The normal rich Ctrl+S remains a separate
            // decision. The original saved source bytes and HTML are recoverable.
            Promise.resolve(vscode.window.showInformationMessage('Review the isolated source diff. Use the rich version to replace the current source buffer (not the saved file). The previous saved source and rich draft are preserved.',adopt)).then(choice=>{
                if(choice!==adopt)return;
                return control.enqueueEdit(async()=>{
                    if(!await verify()||!same(s,await snapshot())||!await verify())throw Error('Source or rich draft changed; review again before adopting.');
                    if(!Buffer.from(await vscode.workspace.fs.readFile(saved)).equals(bytes)||
                        !Buffer.from(await vscode.workspace.fs.readFile(candidate)).equals(candidateBytes))throw Error('The isolated review files changed; review again before adopting.');
                    await backup();
                    const autoSaveOff=()=>!vscode.workspace.getConfiguration||vscode.workspace.getConfiguration('files',document.uri).get('autoSave','off')==='off';
                    if(!autoSaveOff())throw Error('Turn off VS Code Auto Save before adopting the rich version into an unsaved source buffer. The isolated review and recoveries remain available.');
                    const target=await vscode.window.showTextDocument(document,{preview:false,viewColumn:vscode.ViewColumn?.Beside});
                    if(!target||target.document!==document||!await verify()||!same(s,await snapshot())||!await verify()||!still()||!autoSaveOff())
                        throw Error('Source, rich draft or Auto Save changed; nothing was replaced.');
                    // TextEditor.edit is bound to the editor's current document
                    // version; do not use filesystem writes or a generic
                    // asynchronous WorkspaceEdit to replace the source here.
                    if(proposed!==current){
                        const range=new vscode.Range(document.positionAt(0),document.positionAt(current.length));
                        this.applyingEdit.set(key,proposed);
                        try{
                            if(!await target.edit(builder=>builder.replace(range,proposed),{undoStopBefore:true,undoStopAfter:true})||
                                document.getText()!==proposed)throw Error('Native source edit was not confirmed; review current buffer. No file was saved.');
                        }finally{this.applyingEdit.delete(key);}
                    }
                    // Do not re-enable implicit rich edits if a further live
                    // change arrived during native edit. The reviewed source
                    // buffer is recoverable, but still not saved.
                    const actual=await snapshot();
                    if(!control.current()||this.stateByDocument.get(key)!==state||
                        document.getText()!==proposed||!same(s,actual))throw Error('Rich draft changed during adoption; inspect the unsaved source buffer and saved recovery copies.');
                    Object.assign(state,{plainText:proposed,editorHtml:s.editorHtml,sipEpoch:s.epoch,appendEvidence:beginAppendEvidence(proposed,document.version),nativeOrigins:captureNativeOrigins(proposed,document.version),
                        conflicted:false,sipSaveRequiresReview:true,autoRefreshedSource:proposed});
                    await control.panel.webview.postMessage({type:'richVersionAdopted',generation:state.refreshGeneration});
                    vscode.window.showInformationMessage('Rich version adopted in the current source buffer; saved source and canonical HTML remain unchanged. Review and save from the rich editor when ready.');
                });
            }).catch(error=>vscode.window.showWarningMessage(error.message));
        };
        const reviewCombined=async(s)=>{
            const verifyCurrent=async()=>{
                const initial=await verify();
                if(!initial||!same(s,await snapshot()))throw Error('Source or rich draft changed; save/review again.');
                const final=await verify();
                if(!final||!final.equals(initial))throw Error('Saved source changed during review.');
                return final;
            };
            if(vscode.workspace.isTrusted===false)throw Error('Open a trusted local workspace to review this combination.');
            const bytes=await verifyCurrent();
            const eol=vscode.EndOfLine?(document.eol===vscode.EndOfLine.CRLF?'\r\n':'\n'):undefined;
            const plan=createLiveMergePlan({base:oldSource,plain:current,richProjection:s.plainText,richHtml:s.editorHtml,eol});
            // New private, exclusive folder alongside the local source. No
            // existing filename (including the canonical companion) is ever
            // a write target. Input variants remain frozen for later review.
            await backup();
            if(!(await verifyCurrent()).equals(bytes))throw Error('Saved source changed; review again.');
            const directory=await fs.promises.mkdtemp(path.join(path.dirname(localPath(document.uri)),'.spectral-live-review-'));
            const dirStat=await fs.promises.lstat(directory,{bigint:true}),dirReal=await fs.promises.realpath(directory);
            const checkDirectory=async()=>{
                const stat=await fs.promises.lstat(directory,{bigint:true});
                if(!stat.isDirectory()||stat.dev!==dirStat.dev||stat.ino!==dirStat.ino||await fs.promises.realpath(directory)!==dirReal)
                    throw Error('The isolated review directory changed; review again.');
            };
            const copies=new Map(),bom=bytes.equals(Buffer.from(current,'utf8'))?Buffer.alloc(0):Buffer.from([0xef,0xbb,0xbf]);
            const physical=text=>Buffer.concat([bom,Buffer.from(text,'utf8')]);
            const uriOf=name=>vscode.Uri.file(path.join(directory,name));
            const write=async(name,data)=>{
                const file=uriOf(name),value=Buffer.isBuffer(data)?data:Buffer.from(data,'utf8'),kind=name.endsWith('.txt')?'source':'html';
                if(value.length>(kind==='source'?2:8)*1024*1024)throw Error('Isolated review copy exceeds its input byte budget.');
                await checkDirectory();
                await fs.promises.writeFile(file.fsPath,value,{flag:'wx',mode:0o600});
                await checkDirectory();
                const captured=readLocalReviewSnapshot(file.fsPath,kind);
                if(captured.sha256!==fingerprint(value)||captured.bytes!==value.length)
                    throw Error('An isolated review copy could not be verified.');
                copies.set(file.fsPath,{file,value,captured});
                return file;
            };
            const checkCopies=async()=>{
                await checkDirectory();
                try{verifySnapshots(vscode,[...copies.values()].map(c=>c.captured));}
                catch(_){throw Error('An isolated review copy changed or has unsaved edits; review again.');}
                await checkDirectory();
            };
            const companionFor=(file,sourceBytes,html)=>buildSpectralHtmlDocument({sourceFileName:path.basename(file.fsPath),
                sourceUri:file.toString(),plainText:sourceBytes.toString('utf8'),editorHtml:html});
            await write('base-source.txt',physical(plan.base));
            const saved=await write('saved-plain-source.txt',bytes);
            const richSourceBytes=physical(plan.rich);
            const richSource=await write('rich-draft-source.txt',richSourceBytes);
            const richCompanion=await write('rich-draft-source.txt.html',companionFor(richSource,richSourceBytes,plan.richHtml));
            const report={...sourceReview(plan),physicalInputCopies:{
                baseSourceSha256:fingerprint(physical(plan.base)),savedSourceSha256:fingerprint(bytes),
                richDraftSourceSha256:fingerprint(richSourceBytes),richDraftHtmlSha256:fingerprint(copies.get(richCompanion.fsPath).value),
                reconstructedCopiesUseSavedEncodingBom:Boolean(bom.length)
            }};
            const reviewFile=await write('source-review.json',JSON.stringify(report,null,2)+'\n');
            await checkCopies();await verifyCurrent();
            const showReport=async file=>{
                const text=await vscode.workspace.openTextDocument(file);
                await vscode.window.showTextDocument(text,{preview:false,viewColumn:vscode.ViewColumn?.Beside});
            };
            const adoptCombined=async(result)=>{
                const proposed=result.source,changed=proposed!==current,expectedProjection=projectSourceText(proposed);
                const autoSaveOff=()=>vscode.workspace.getConfiguration?.('files',document.uri)?.get('autoSave','off')==='off'&&
                    vscode.workspace.getConfiguration?.('files',document)?.get('autoSave','off')==='off';
                const safeEnvironment=()=>control.current()&&this.stateByDocument.get(key)===state&&
                    generationMatches()&&state.conflicted&&!state.combinedAdoptionUncertain&&control.panel.visible!==false&&
                    vscode.workspace.isTrusted!==false&&autoSaveOff()&&!this.commandServers.size;
                // VS Code's native buffer has a uniform EOL convention.
                // Never use an implicit normalization of a reviewed mixed
                // newline candidate as an adoption.
                const compatibleEol=()=>{
                    const nativeEol=vscode.EndOfLine?(document.eol===vscode.EndOfLine.CRLF?'\r\n':'\n'):(current.includes('\r\n')?'\r\n':'\n');
                    return nativeEolCompatible(proposed,nativeEol);
                };
                if(!safeEnvironment())throw Error('Keep the original rich tab visible in a trusted local workspace and turn off Auto Save before adopting. Nothing was changed.');
                if(!compatibleEol())throw Error('Combined source has non-native or mixed line endings. Keep the exact isolated candidate for review; nothing was changed.');
                await verifyCurrent();await checkCopies();await backup();
                // Capture actual regular file identities, not merely equal
                // decoded text. The snapshot helper also detects dirty open
                // aliases in the original source and companion.
                const originalSource=readLocalReviewSnapshot(localPath(document.uri),'source'),
                    originalCompanion=readLocalReviewSnapshot(localPath(companion),'html');
                if(originalSource.sha256!==fingerprint(bytes)||originalCompanion.sha256!==fingerprint(companionBytes))
                    throw Error('Original files changed; review again.');
                verifySnapshots(vscode,[originalSource,originalCompanion]);
                const target=await vscode.window.showTextDocument(document,{preview:false,viewColumn:vscode.ViewColumn?.Beside});
                if(!target||target.document!==document||!safeEnvironment())throw Error('The named native source editor or original rich tab is unavailable. Nothing was changed.');
                await checkCopies();await verifyCurrent();verifySnapshots(vscode,[originalSource,originalCompanion]);
                if(!safeEnvironment()||!still()||!compatibleEol())throw Error('Source, Auto Save or rich tab changed before probe. Nothing was changed.');
                const nextGeneration=randomUUID();
                const fields={generation,nextGeneration,expected:s,candidate:result.editorHtml,expectedProjection};
                const probe=await control.bridge.probePreview({...fields,deadline:Date.now()+4500},control.signal);
                if(!probe.ok)throw Error('Combined adoption was refused before any native edit: '+String(probe.reason||'browser probe unavailable')+'. Both editors were retained.');
                const prepared=validSnapshot({epoch:probe.epoch,plainText:probe.plainText,editorHtml:probe.preparedHtml});
                if(probe.generation!==generation||prepared.epoch!==s.epoch||prepared.plainText!==expectedProjection||
                    verifyLiveCandidateMarkup(proposed,result.editorHtml,prepared.editorHtml)!==result.annotationAndOpaqueCount)
                    throw Error('Browser preparation could not verify the reviewed rich layer. Nothing was changed.');
                // Preparation is detached and read-only. Recheck all
                // original versions after the probe before native mutation.
                await checkCopies();await verifyCurrent();verifySnapshots(vscode,[originalSource,originalCompanion]);
                if(!safeEnvironment()||!still()||!compatibleEol())throw Error('Source, Auto Save or rich tab changed before adoption. Nothing was changed.');
                let nativeAttempted=false,browserAttempted=false,expectedVersion=version;
                const verifyNative=()=>{
                    if(!safeEnvironment()||document.version!==expectedVersion||document.getText()!==proposed||document.isDirty!==changed||!compatibleEol())
                        throw Error('The native source buffer or environment changed during adoption.');
                    verifyLocalSnapshots([originalSource,originalCompanion],'Saved source or companion bytes/identity changed during adoption.');
                    const otherDocuments=(vscode.workspace.textDocuments||[]).filter(d=>d!==document);
                    if(dirtyInput({workspace:{textDocuments:otherDocuments}},[originalSource,originalCompanion]))
                        throw Error('An original file alias has unsaved edits.');
                };
                try{
                    if(changed){
                        // Synchronous version check immediately precedes the
                        // native TextEditor.edit call. Its undo stops are
                        // intentional; no source disk write or WorkspaceEdit.
                        const range=new vscode.Range(document.positionAt(0),document.positionAt(current.length));
                        this.applyingEdit.set(key,proposed);nativeAttempted=true;
                        try{
                            if(!await target.edit(builder=>builder.replace(range,proposed),{undoStopBefore:true,undoStopAfter:true}))
                                throw Error('The native source edit was rejected.');
                        }finally{this.applyingEdit.delete(key);}
                        expectedVersion=version+1;
                    }
                    verifyNative();await checkCopies();
                    if(!same(s,await snapshot()))throw Error('Rich draft changed before the final compare-and-swap.');
                    verifyNative();
                    // No new source write follows a lost/late rich receipt.
                    // The generation/epoch CAS independently rejects a new
                    // pending media action or changed rich draft.
                    browserAttempted=true;
                    const reply=await control.bridge.refreshPreview({...fields,deadline:Date.now()+4500},control.signal);
                    if(!reply.ok)throw Error('Final rich compare-and-swap refused: '+String(reply.reason||'unknown reason')+'.');
                    const after=validSnapshot(reply.snapshot);
                    if(reply.generation!==nextGeneration||reply.preparedHtml!==prepared.editorHtml||
                        after.editorHtml!==prepared.editorHtml||after.plainText!==expectedProjection||after.epoch<=s.epoch||
                        verifyLiveCandidateMarkup(proposed,result.editorHtml,after.editorHtml)!==result.annotationAndOpaqueCount)
                        throw Error('Final rich receipt did not match the verified preparation.');
                    verifyNative();await checkCopies();
                    if(!same(after,await snapshot()))throw Error('Rich preview changed immediately after adoption.');
                    verifyNative();
                    Object.assign(state,{plainText:proposed,editorHtml:after.editorHtml,refreshGeneration:nextGeneration,appendEvidence:beginAppendEvidence(proposed,document.version),nativeOrigins:captureNativeOrigins(proposed,document.version),
                        sipEpoch:after.epoch,conflicted:false,sipSaveRequiresReview:true,autoRefreshedSource:proposed,
                        combinedAdoptionUncertain:false});
                    this.sourceSaveWarnings.delete(document);
                    // The in-memory operation is confirmed. Record bounded
                    // local evidence at that instant; receipt publication or
                    // a missing status delivery cannot revoke that outcome.
                    const confirmedAt=new Date().toISOString();
                    void Promise.resolve(control.panel.webview.postMessage({type:'combinedVersionAdopted',generation:nextGeneration})).catch(()=>{});
                    vscode.window.showInformationMessage('Combined version adopted in the current source buffer and rich preview. The saved source and canonical HTML are unchanged. Review, then explicitly save from the rich editor.');
                    try{await write('adoption-result.json',JSON.stringify({
                        format:'spectral-live-combined-adoption-v1',status:'verified-unsaved-editor-adoption',reviewId:result.reviewId,
                        confirmedAt,originalSavedSourceSha256:originalSource.sha256,originalCompanionSha256:originalCompanion.sha256,
                        logicalSourceSha256:result.sourceSha256,preparedEditorSha256:fingerprint(Buffer.from(after.editorHtml,'utf8')),
                        nativeDocumentVersion:expectedVersion,richGeneration:nextGeneration,richEpoch:after.epoch,
                        sourceBufferChanged:changed,savedFilesVerifiedUnchangedAtConfirmation:true,
                        notice:'This records the confirmed adoption at the specified instant, not a persisted commit or later editor state.'
                    },null,2)+'\n');}
                    catch(_){vscode.window.setStatusBarMessage('Combined version adopted, but the isolated adoption receipt could not be written.',6000);}
                }catch(error){
                    const unchanged=control.current()&&this.stateByDocument.get(key)===state&&document.version===version&&document.getText()===current&&document.isDirty===false;
                    if((nativeAttempted&&!unchanged)||browserAttempted){
                        // Never silently undo a native edit or another user
                        // action, and never guess a timed-out rich generation.
                        state.conflicted=true;state.combinedAdoptionUncertain=true;state.sipSaveRequiresReview=true;
                        // Preserve the newest observable rich draft as well
                        // as the already isolated ancestor/draft/candidate.
                        // This may contain independent user edits after CAS.
                        let recovered='';
                        if(control.current()&&control.panel.visible!==false){
                            try{
                                const observed=await snapshot();
                                const uri=await this.preserveRefreshDraft(document,state,observed);
                                recovered=' Latest observed rich draft preserved in '+basename(uri)+'.';
                            }catch(_){recovered=' Keep the current rich editor open if its latest draft could not be captured.';}
                        }
                        vscode.window.showWarningMessage('Combined adoption only partially confirmed: '+error.message+' The native source buffer may contain the requested unsaved version; the rich draft or preview is retained or unconfirmed. No file was saved by Spectral.'+recovered+' Use native Undo if needed, inspect the isolated recovery copies, then reopen/review before saving.');
                        return;
                    }
                    throw Error(error.message+' No rich preview was replaced. The reviewed copies remain available.');
                }
            };
            const publish=async manifest=>{
                await verifyCurrent();await checkCopies();
                const result=resolveLiveMerge(plan,manifest);
                if(result.status!=='verified-preview'){
                    // Never export a partial or stripped rich companion as
                    // a successful merge. The exact input rich draft is in
                    // the review folder and ordinary recovery copy.
                    const {html:_ignored,...evidence}=result.reconciliation??{};
                    const file=await write('review-result.json',JSON.stringify({
                        format:'spectral-live-combined-review-v1',reviewId:plan.reviewId,
                        status:result.status,sourceChoices:manifest?.choices??[],reason:result.reason??'Source conflict choices incomplete.',reconciliation:evidence
                    },null,2)+'\n');
                    await checkCopies();await showReport(file);
                    vscode.window.showWarningMessage('Combined rich preview could not verify every annotation or source decision. Original versions were retained; see the isolated review.');
                    return;
                }
                const candidateBytes=physical(result.source);
                const candidate=await write('combined-source.txt',candidateBytes);
                const candidateCompanion=await write('combined-source.txt.html',companionFor(candidate,candidateBytes,result.editorHtml));
                // Both pairs use the actual source bytes in their metadata.
                // The inert inventory proof includes known annotations and
                // opaque atoms, never executing the user-provided markup.
                const audit=await write('review-result.json',JSON.stringify({
                    format:'spectral-live-combined-review-v1',reviewId:plan.reviewId,status:'verified-isolated-preview',
                    inputs:plan.hashes,sourceChoices:result.choices,
                    sourceSha256:fingerprint(candidateBytes),logicalSourceSha256:result.sourceSha256,
                    editorSha256:result.editorSha256,htmlSha256:fingerprint(copies.get(candidateCompanion.fsPath).value),
                    annotationAndOpaqueCount:result.annotationAndOpaqueCount,
                    notice:'Preview only. The captured source and rich draft are not current-file commit authority. No original file or editor was changed.'
                },null,2)+'\n');
                await checkCopies();await verifyCurrent();
                await vscode.commands.executeCommand('vscode.diff',saved,candidate,'Spectral: saved source ↔ combined source (isolated copies)');
                // A separate explicit request opens the existing native
                // inert visual diff on the captured rich/combined pairs.
                // This does not change the live editor or grant remote Save.
                const visual='Review combined rich layer',receipt='Open review receipt',adopt='Use combined version in unsaved editors';
                const offerAdoption=()=>vscode.window.showInformationMessage('Review the captured rich comparison. Only if intended, adopt the combined source and rich preview into the unsaved editors. Keep Auto Save off; explicit rich Ctrl+S is a separate decision.',adopt);
                Promise.resolve(vscode.window.showInformationMessage('Combined preview created from both source versions and the rich draft. All original files and the open rich draft are unchanged. Review the isolated source diff; compare rich layers or explicitly adopt into unsaved editors.',visual,receipt,adopt)).then(async choice=>{
                    if(choice!==visual&&choice!==receipt&&choice!==adopt)return;
                    await checkCopies();
                    if(choice===receipt){await showReport(audit);choice=await offerAdoption();}
                    else if(choice===visual){
                        openDiffReviewPanel(vscode,this.context,{
                            left:{source:richSource,html:richCompanion},right:{source:candidate,html:candidateCompanion}
                        });
                        choice=await offerAdoption();
                    }
                    if(choice===adopt)return control.enqueueEdit(()=>adoptCombined(result));
                }).catch(error=>vscode.window.showWarningMessage(error.message));
            };
            if(plan.status==='blocked'){
                await showReport(reviewFile);
                vscode.window.showWarningMessage('Combined review could not establish unambiguous source edits: '+plan.reason+' All source versions and the rich draft are preserved.');
                return;
            }
            if(plan.status!=='source-conflicts')return publish(undefined);
            await showReport(reviewFile);
            const resolveChoice='Resolve source conflicts';
            // Opening the exact full-input report is separate from any
            // source group choices. Do not hold the edit queue on a dialog.
            Promise.resolve(vscode.window.showWarningMessage('Both source versions changed overlapping regions. Inspect the exact conflict alternatives and choose explicitly; no files or editors will be replaced.',resolveChoice)).then(async answer=>{
                if(answer!==resolveChoice)return;
                const choices=[];
                for(let i=0;i<report.conflicts.length;i++){
                    const conflict=report.conflicts[i];
                    const options=[['base','Keep ancestor'],['left','Use saved plain source'],['right','Use rich draft source']].map(([choose,label])=>({
                        choose,label,description:conflict.alternatives[choose].length+' UTF-16 units',
                        detail:JSON.stringify(conflict.alternatives[choose]).slice(0,180)
                    }));
                    const picked=await vscode.window.showQuickPick(options,{
                        title:'Spectral source conflict '+(i+1)+' of '+report.conflicts.length,
                        placeHolder:'See source-review.json for the complete exact alternatives; Esc cancels.'
                    });
                    if(!picked||!options.some(o=>o.choose===picked.choose))return;
                    choices.push({id:conflict.id,choose:picked.choose});
                }
                return control.enqueueEdit(async()=>{
                    // Recheck the exact captured source, rich draft, source
                    // version and bytes of every displayed isolated input.
                    await verifyCurrent();await checkCopies();
                    return publish({format:'spectral-source-choices-v1',reviewId:plan.reviewId,choices});
                });
            }).catch(error=>vscode.window.showWarningMessage(error.message));
        };
        return control.enqueueEdit(async()=>{
            try{
                if(!generationMatches() && state.plainText===current && !state.conflicted)return true;
                if(!await verify())return false;
                let s;
                try{s=await snapshot();}
                catch(error){
                    // Retry only the read-only snapshot after a transient resume
                    // failure. Never electronically repeat a possibly applied swap.
                    if(!control.current()||control.panel.visible===false||!await verify())throw error;
                    await new Promise(resolve=>setTimeout(resolve,200));
                    if(!await verify())return false;
                    s=await snapshot();
                }
                if(!await verify())return false;
                const dirty=state.editorHtml!==state.lastSavedEditorHtml||s.editorHtml!==state.cleanLiveHtml||s.plainText!==state.cleanLivePlain;
                if(!dirty)return await merge(s,false);
                const uri=await this.preserveRefreshDraft(document,state,s);
                if(!await verify())return false;
                const mergeChoice='Merge saved source into rich draft',keepChoice='Keep rich draft',reviewChoice='Review rich version',combinedChoice='Review combined version';
                const choices=s.plainText===projectSourceText(oldSource)?[mergeChoice,keepChoice,reviewChoice]:[combinedChoice,keepChoice,reviewChoice];
                // Do not wait for user interaction on the save-event queue.
                // Every choice is revalidated against the exact live snapshot.
                Promise.resolve(vscode.window.showWarningMessage('Plain source saved; the rich view also has independent edits. Neither version was replaced. Draft preserved in '+basename(uri)+'.',...choices)).then(choice=>{
                    if(choice===keepChoice){vscode.window.setStatusBarMessage('Rich draft retained; saved source and companion unchanged.',6000);return;}
                    if(choice!==mergeChoice&&choice!==reviewChoice&&choice!==combinedChoice)return;
                    return control.enqueueEdit(async()=>{
                        if(!await verify()||!same(s,await snapshot()))throw Error('Source or rich draft changed; save/review again.');
                        if(choice===reviewChoice)return review(s);
                        if(choice===combinedChoice)return reviewCombined(s);
                        if(!await merge(s,true))throw Error('Rich refresh not confirmed; both versions retained.');
                    });
                }).catch(error=>vscode.window.showWarningMessage(error.message));
                return true;
            }catch(error){
                if(control.current()&&control.panel.visible===false&&document.isDirty===false&&document.version===version&&document.getText()===current){
                    state.pendingRefresh={source:current,version};return true;
                }
                vscode.window.showWarningMessage('Spectral refresh not confirmed: '+error.message+' Source and companion were not written. Keep the rich draft open; Ctrl+Alt+Shift+R retries safely, or reopen for review.');
                return true;
            }
        });
    }


    async saveRichLayerForDocument(document, verifiedSip = null) {
        const key = document.uri.toString();
        const state = this.stateByDocument.get(key);
        if (!state) {
            throw new Error('Spectral editor is no longer open; companion not saved.');
        }

        if (state.conflicted || document.getText() !== state.plainText) {
            state.conflicted = true;
            throw new Error('Source changed outside Spectral; canonical rich layer not overwritten. Reopen the rich editor.');
        }
        const companionUri = companionHtmlUri(document.uri);
        const html = buildSpectralHtmlDocument({
            sourceFileName: basename(document.uri),
            sourceUri: document.uri.toString(),
            plainText: document.getText(),
            editorHtml: state.editorHtml ?? textToSpectralHtml(document.getText())
        });

        let sipResult = null;
        const bytes = Buffer.from(html, 'utf8');
        if (verifiedSip) {
            // The remote Save subset is intentionally limited to already
            // persisted named local source. Dirty source requires the user's
            // own ordinary Ctrl+S (which may involve save providers/prompts).
            const companionKey = companionUri.toString();
            const companionDirty = () => (vscode.workspace.textDocuments || []).some(d =>
                d.isDirty && (d.uri.toString() === companionKey || (process.platform === 'win32' &&
                    d.uri.scheme === 'file' && d.uri.fsPath.toLowerCase() === companionUri.fsPath.toLowerCase())));
            if (document.uri.scheme !== 'file' || document.isUntitled || document.isDirty !== false ||
                state.sipSaveRequiresReview || companionDirty() ||
                verifiedSip.state !== state || verifiedSip.source !== document.getText() ||
                verifiedSip.snapshot.editorHtml !== state.editorHtml || verifiedSip.signal?.aborted)
                return sipSaveFailed('SAVE_REQUIRES_USER','unconfirmed','not-attempted');
            sipResult = await saveCurrentCompanion({sourcePath:document.uri.fsPath,companionPath:companionUri.fsPath,
                source:verifiedSip.source,expectedBytes:bytes,expectedCompanion:state.companionFingerprint,
                recheck:async()=>document.isDirty===false && !companionDirty() && !state.sipSaveRequiresReview && await verifiedSip.recheck(),
                stillCurrent:()=>document.isDirty===false && !companionDirty() && !state.sipSaveRequiresReview && verifiedSip.stillCurrent(),
                matchesExisting:existing=>{
                    const text=existing.toString('utf8'),meta=extractCompanionMetadata(text);
                    return Buffer.from(text,'utf8').equals(existing) && meta?.sourceUri===key &&
                        meta.plainText===verifiedSip.source && extractEditorInnerHtml(text)===verifiedSip.snapshot.editorHtml;
                },
                recover:async()=>Boolean(await this.recoverAcknowledgedDraft(document,state))
            });
            if (sipResult.errorCode) return sipResult;
            state.companionFingerprint=sipResult.companionFingerprint;
        } else {
            if(state.autoRefreshedSource!==undefined){
                const actual=Buffer.from(await vscode.workspace.fs.readFile(companionUri));
                if(fingerprint(actual)!==state.companionFingerprint ||
                    (vscode.workspace.textDocuments||[]).some(d=>d.isDirty&&d.uri.toString()===companionUri.toString()))
                    throw Error('Companion changed since automatic refresh; original and preview retained. Reopen/review before saving.');
            }
            await vscode.workspace.fs.writeFile(companionUri, bytes);
            state.companionFingerprint=fingerprint(bytes);
            state.sipSaveRequiresReview=false; // only explicit human rich Save acknowledges a reconciliation preview
            state.initialRefreshBlocked=false;
        }
        state.lastSavedEditorHtml = state.editorHtml;
        const panel=this.panelsByDocument.get(key);if(panel)this.updateRichPersistenceTitle(document,panel);
        state.appendEvidence=beginAppendEvidence(state.plainText,document.version);
        state.nativeOrigins=captureNativeOrigins(state.plainText,document.version);
        if(state.refreshReady)Object.assign(state,{cleanLiveHtml:state.editorHtml,cleanLivePlain:projectSourceText(state.plainText)});
        state.autoRefreshedSource=undefined;
        this.sourceSaveWarnings.delete(document);
        state.ordinaryRecovery = undefined;
        state.ordinaryRecoveryHtml = undefined;
        state.ordinaryRecoveryText = undefined;
        vscode.window.setStatusBarMessage(`Spectral Web HTML layer saved: ${basename(companionUri)}`, 3000);
        if (sipResult) {
            if(panel&&verifiedSip?.snapshot&&state.refreshGeneration&&Number.isSafeInteger(verifiedSip.snapshot.epoch)){
                try{await panel.webview.postMessage({type:'richPersistenceResult',external:true,status:'saved',generation:state.refreshGeneration,sipEpoch:verifiedSip.snapshot.epoch});}catch{/* advisory only */}
            }
            return {source:sipResult.source,rich:sipResult.rich,status:sipResult.status};
        }
    }

    // Local visible Ctrl+S is distinct from an ordinary plain-tab save or
    // a legacy/request-response or typed remote Save. A competing source
    // requires explicit native approval and verified recovery of originals.
    async commitHumanRichView(document,message,control) {
        const key=document.uri.toString(),state=this.stateByDocument.get(key);
        if(!state||!control?.current())throw Error('Spectral rich editor is no longer current.');
        if(control.panel.active!==true||control.panel.visible===false||document.uri.scheme!=='file'||document.isUntitled||vscode.workspace.isTrusted===false){
            // Keep the pre-existing ordinary rich Save path for editors
            // that are not eligible for the new local conflict authority.
            // applyWebviewChange still refuses stale or competing source.
            if(!state.conflicted&&document.getText()===state.plainText){
                await this.applyWebviewChange(document,message);
                await this.saveDocumentAndRichLayer(document);
                return;
            }
            throw Error('Open the active named local rich editor in a trusted workspace before replacing competing source.');
        }
        const sourcePath=localPath(document.uri),companionPath=sourcePath+'.html';
        const sourceDisk=await readRegular(sourcePath),companionDisk=await readRegular(companionPath);
        const changedCompanion=fingerprint(companionDisk?.bytes??null)!==state.companionFingerprint;
        const competingDisk=Boolean(sourceDisk&&!exactSource(sourceDisk,document.getText())&&
            (typeof state.savedSourceText!=='string'||!exactSource(sourceDisk,state.savedSourceText)));
        // Compatible ordinary rich edits continue through the established
        // source-projection inverse, native Save and companion path.
        if(sourceDisk && !changedCompanion && !competingDisk && !state.conflicted && document.getText()===state.plainText &&
            (document.isDirty!==false || exactSource(sourceDisk,document.getText()))) {
            await this.applyWebviewChange(document,message);
            await this.saveDocumentAndRichLayer(document);
            return;
        }
        const noSessions=()=>!this.commandServers.size&&!this.legacyStarting&&!this.sipStarting&&
            ![...this.sipControls.values()].some(c=>c.session||c.listener);
        if(this.localLiteralAdoption||!noSessions())
            throw Error('Stop command sessions and complete any pending source review before replacing the source from the rich view.');
        const lease={kind:'human-rich-commit'};
        let writtenSource=false,recoveries=[];
        const parent=await parentRecord(sourcePath);
        const original={text:document.getText(),version:document.version,dirty:document.isDirty};
        const generation=state.refreshGeneration,base=state.plainText;
        const pending=validSnapshot({epoch:message.sipEpoch,plainText:message.plainText,editorHtml:message.editorHtml});
        const matches=(a,b)=>a.epoch===b.epoch&&a.plainText===b.plainText&&a.editorHtml===b.editorHtml;
        const sameDocument=()=>control.current()&&this.stateByDocument.get(key)===state&&
            state.refreshGeneration===generation&&this.localLiteralAdoption===lease&&noSessions()&&
            vscode.workspace.isTrusted!==false&&!document.isClosed;
        const dirtyCompanion=()=> (vscode.workspace.textDocuments??[]).some(d=>d.isDirty&&d.uri?.scheme==='file'&&
            (process.platform==='win32'?d.uri.fsPath.toLowerCase()===companionPath.toLowerCase():d.uri.fsPath===companionPath));
        const snapshot=async()=>{
            const reply=await control.bridge.snapshot(control.signal);
            if(!reply.ok)throw Error('Current rich snapshot could not be verified.');
            return validSnapshot(reply.snapshot);
        };
        const checkLive=async()=>{
            if(!sameDocument()||dirtyCompanion()||!matches(pending,await snapshot())||!sameDocument())
                throw Error('Source or rich draft, command session, or companion editor changed; retry the rich save.');
            await verifyParent(parent);
        };
        const checkOriginal=async()=>{
            await checkLive();
            if(document.version!==original.version||document.getText()!==original.text||document.isDirty!==original.dirty||
                !sameRecord(sourceDisk,await readRegular(sourcePath))||!sameRecord(companionDisk,await readRegular(companionPath))||
                !sameDocument())throw Error('The original file or buffer changed during rich save; nothing was overwritten.');
        };
        if(this.localLiteralAdoption||!noSessions())throw Error("Another source operation or command session started; retry.");
        this.localLiteralAdoption=lease;
        try{
            if(message.generation!==generation||Number.isSafeInteger(state.sipEpoch)&&pending.epoch<state.sipEpoch||
                !Number.isSafeInteger(original.version))throw Error('An older rich snapshot cannot commit the current source.');
            const eol=vscode.EndOfLine?(document.eol===vscode.EndOfLine.CRLF?'\r\n':'\n'):'\n';
            let proposed,normalized=false;
            try{
                proposed=reconcileSourceEdit(base,pending.plainText,eol).text;
                if(!nativeEolCompatible(proposed,eol))throw Error('Native source uses a different EOL convention.');
            }catch(_){
                // If the old raw-to-visible inverse is ambiguous, the
                // deliberate authority choice can use the literal visible
                // rich projection, but only with an explicit warning.
                if(projectSourceText(pending.plainText)!==pending.plainText)throw Error('Rich source projection is invalid.');
                proposed=pending.plainText.replace(/\n/g,eol);normalized=true;
            }
            if(projectSourceText(proposed)!==pending.plainText)throw Error('Rich source projection cannot be verified.');
            verifyLiveCandidateMarkup(proposed,pending.editorHtml,pending.editorHtml);
            await checkOriginal();
            const conflicts=state.conflicted||original.text!==base||changedCompanion||competingDisk||
                Boolean(sourceDisk&&!original.dirty&&!exactSource(sourceDisk,original.text));
            if(conflicts||normalized){
                const yes='Save rich version and preserve previous copies';
                const choice=await vscode.window.showWarningMessage(
                    'Save the rich editor as the current source and companion?',{modal:true,
                        detail:'The rich view will take precedence. Exact existing source, any unsaved plain buffer, and the old companion will be preserved in separate recovery files before any replacement.'+
                        (normalized?' The visible rich text will use the current line ending; hidden formatting in the older raw source cannot be reconstructed and will remain in the recovery copy.':'')},yes);
                if(choice!==yes){vscode.window.setStatusBarMessage('Rich commit cancelled; both versions unchanged.',5000);return false;}
            }
            await checkOriginal();
            const token=randomUUID(),prefix=sourcePath+'.spectral-recovery-'+token;
            if(sourceDisk)recoveries.push(await writeRecovery(prefix+'.source.txt',sourceDisk.bytes));
            if(original.dirty||!sourceDisk||sourceDisk&&!exactSource(sourceDisk,original.text))
                recoveries.push(await writeRecovery(prefix+'.unsaved-source.txt',Buffer.from(original.text,'utf8')));
            if(companionDisk)recoveries.push(await writeRecovery(prefix+'.companion.html',companionDisk.bytes));
            const html=Buffer.from(buildSpectralHtmlDocument({sourceFileName:basename(document.uri),sourceUri:key,
                plainText:proposed,editorHtml:pending.editorHtml}),'utf8');
            recoveries.push(await writeRecovery(prefix+'.rich-draft.html',html));
            await checkOriginal();
            this.richSourceSaves.add(key);
            // Retain source-buffer Undo and use the native version-bound
            // edit if a different plain buffer is being intentionally replaced.
            if(original.text!==proposed){
                const target=await vscode.window.showTextDocument(document,{preview:false,preserveFocus:true,viewColumn:vscode.ViewColumn?.Beside});
                if(!target||target.document!==document)throw Error('Native source editor could not be opened.');
                await checkOriginal();
                const range=new vscode.Range(document.positionAt(0),document.positionAt(original.text.length));
                this.applyingEdit.set(key,proposed);
                try{
                    if(!await target.edit(builder=>builder.replace(range,proposed),{undoStopBefore:true,undoStopAfter:true})||
                        document.getText()!==proposed||document.version!==original.version+1)
                        throw Error('Native version-bound rich source replacement was not confirmed.');
                }finally{this.applyingEdit.delete(key);}
            }
            const editVersion=document.version;
            const checkIntended=async()=>{
                await checkLive();
                if(document.version!==editVersion||document.getText()!==proposed||
                    !sameRecord(companionDisk,await readRegular(companionPath)))
                    throw Error('Source buffer or companion changed before commit.');
            };
            await checkIntended();
            // Suppress ordinary-save notifications only for this explicit
            // save's lifetime; plain Ctrl+S elsewhere never writes companions.
            try{
                let onDisk=await readRegular(sourcePath);
                if(!sameRecord(sourceDisk,onDisk))throw Error('Source file changed during preparation.');
                if(!onDisk || (!document.isDirty && !exactSource(onDisk,proposed))){
                    // Named missing files are created exclusively; a clean
                    // buffer whose disk bytes disagree needs guarded publish.
                    const bom=sourceDisk?.bytes.subarray(0,3).equals(Buffer.from([0xef,0xbb,0xbf]))?Buffer.from([0xef,0xbb,0xbf]):Buffer.alloc(0);
                    onDisk=await publishSource({filename:sourcePath,old:onDisk,bytes:Buffer.concat([bom,Buffer.from(proposed,'utf8')]),
                        parent,verify:checkIntended});
                    writtenSource=true;
                }
                if(document.isDirty){
                    if(!sameRecord(onDisk,await readRegular(sourcePath)))throw Error('Source changed before native Save.');
                    await checkIntended();
                    // Use the normal native Save lifecycle; do not bypass a
                    // cancelled save or write the companion if a formatter
                    // changes the source away from the rich projection.
                    const saved=await document.save();
                    const persisted=await readRegular(sourcePath);
                    if(!saved&&!exactSource(persisted,proposed))throw Error('Native source save was not confirmed.');
                    writtenSource=writtenSource||exactSource(persisted,proposed);
                }
                const persisted=await readRegular(sourcePath);
                if(document.getText()!==proposed||document.isDirty!==false||!exactSource(persisted,proposed))
                    throw Error('The source could not be confirmed as the exact rich version; companion not written.');
                writtenSource=true;
                const committedVersion=document.version;
                const still=()=>sameDocument()&&!dirtyCompanion()&&document.getText()===proposed&&
                    document.version===committedVersion&&document.isDirty===false;
                const recheck=async()=>{
                    if(!still())return false;
                    try{await checkLive();return still();}catch(_){return false;}
                };
                const result=await saveCurrentCompanion({sourcePath,companionPath,source:proposed,expectedBytes:html,
                    expectedCompanion:fingerprint(companionDisk?.bytes??null),recheck,stillCurrent:still,recover:async()=>true});
                if(result.errorCode)throw Error('Source saved; companion commit was not confirmed. Previous versions and rich draft remain recoverable.');
                Object.assign(state,{plainText:proposed,savedSourceText:proposed,editorHtml:pending.editorHtml,lastSavedEditorHtml:pending.editorHtml,
                    appendEvidence:beginAppendEvidence(proposed,document.version),nativeOrigins:captureNativeOrigins(proposed,document.version),
                    conflicted:false,sipEpoch:pending.epoch,refreshReady:true,initialProjectionRejected:false,initialRefreshBlocked:false,
                    cleanLiveHtml:pending.editorHtml,cleanLivePlain:pending.plainText,sipSaveRequiresReview:false,
                    companionFingerprint:result.companionFingerprint,autoRefreshedSource:undefined,pendingRefresh:undefined,
                    combinedAdoptionUncertain:false,ordinaryRecovery:undefined,ordinaryRecoveryHtml:undefined,ordinaryRecoveryText:undefined});
                this.sourceSaveWarnings.delete(document);
                vscode.window.showInformationMessage('Spectral saved the rich version to both files. Previous copies: '+recoveries.map(x=>path.basename(x)).join(', '));
            }finally{this.richSourceSaves.delete(key);}
        }catch(error){
            const recoveryText=recoveries.length?' Recovery copies: '+recoveries.map(x=>path.basename(x)).join(', ')+'.':'';
            if(writtenSource||recoveries.length||document.getText()!==original.text){state.conflicted=true;state.sipSaveRequiresReview=true;}
            throw Error(error.message+recoveryText);
        }finally{
            this.richSourceSaves.delete(key);
            if(this.localLiteralAdoption===lease)this.localLiteralAdoption=undefined;
        }
    }

    async saveDocumentAndRichLayer(document) {
        const key = document.uri.toString();
        this.richSourceSaves.add(key);
        try {
            if (document.isDirty) {
                const expected = document.getText();
                const saved = await document.save();
                if (!saved) {
                    // A false result may mean another save already completed.
                    // Verify exact UTF-8 source bytes (with or without BOM);
                    // never reinterpret an unconfirmed/cancelled write as success.
                    let persisted = false;
                    try {
                        const bytes = Buffer.from(await vscode.workspace.fs.readFile(document.uri));
                        const plain = Buffer.from(expected, 'utf8');
                        const bom = Buffer.concat([Buffer.from([0xef,0xbb,0xbf]), plain]);
                        persisted = document.getText() === expected && (bytes.equals(plain) || bytes.equals(bom));
                    } catch {}
                    if (!persisted) {
                        const recovery = await this.recoverAcknowledgedDraft(document, this.stateByDocument.get(key));
                        const detail = recovery ? ' Rich-view snapshot preserved in ' + basename(recovery) + '.' : '';
                        const error = new Error('Source save was not confirmed; the Spectral companion was not changed.' +
                            detail + ' Save the source again, then save the rich view.');
                        error.code = 'SPECTRAL_SOURCE_SAVE_UNCONFIRMED';
                        throw error;
                    }
                }
            }
            await this.saveRichLayerForDocument(document);
            const state=this.stateByDocument.get(key);if(state)state.savedSourceText=document.getText();
        } finally {
            this.richSourceSaves.delete(key);
        }
    }

    async notifyReconciliation(document,backup,result,outcome='open') {
        const retainedReview=(result.conflicts||[]).filter(c=>c.status==='retained-needs-review').length;
        const failed=result.html===null;
        const reviewNeeded=failed||result.unresolved>0||retainedReview>0;
        let reportUri=null;
        if(reviewNeeded){
            const path=document.uri.path+'.spectral-review-'+randomUUID()+'.md';
            try {
                reportUri=backup.with({path});
                const report=formatReconciliationReport({sourceName:basename(document.uri),recoveryName:basename(backup),result});
                await vscode.workspace.fs.writeFile(reportUri,Buffer.from(report,'utf8'));
            } catch(error) {
                reportUri=null;
                vscode.window.setStatusBarMessage('Could not create reconciliation review; original HTML recovery is still available.',6000);
            }
        }
        const description=outcome==='retained'
            ? 'Automatic Spectral refresh requires review. Open rich view retained; saved source and canonical HTML unchanged. Original companion preserved in '+basename(backup)+'.'
            : failed
            ? 'Automatic Spectral reconciliation could not verify this layout ('+(result.reason||'unknown companion format')+'). Opened current source without enrichments; original companion preserved in ' + basename(backup) + '.'
            : 'Spectral reconciled current source: '+result.retained+' rich block(s) retained, '+result.unresolved+' unresolved fragment(s).'+
              (retainedReview?' '+retainedReview+' retained fragment(s) on edited lines need semantic review.':'')+
              ' Original companion preserved in '+basename(backup)+'. Review the preview before explicitly saving the rich layer.';
        const message=description+(reportUri?' Review details: '+basename(reportUri)+'.':'');
        const choice=reportUri?'Review annotations':null;
        const warning=outcome==='retained'||failed||result.unresolved>0;
        const selected=warning ? (choice?vscode.window.showWarningMessage(message,choice):vscode.window.showWarningMessage(message))
            : (choice?vscode.window.showInformationMessage(message,choice):vscode.window.showInformationMessage(message));
        // Do not block opening the preview on the notification. Only open
        // the report if the user asks; never open the recovery HTML as code.
        if(choice)Promise.resolve(selected).then(async answer=>{
            if(answer!==choice)return;
            const review=await vscode.workspace.openTextDocument(reportUri);
            await vscode.window.showTextDocument(review,{preview:true});
        }).catch(error=>vscode.window.showWarningMessage('Could not open Spectral review: '+error.message));
    }

    async loadInitialEditorHtml(document, observeCompanion = () => {}) {
        const companionUri = companionHtmlUri(document.uri);
        let bytes;
        try {
            bytes = await vscode.workspace.fs.readFile(companionUri);
        } catch (error) {
            // Do not mistake a permission/read failure for a missing companion.
            if (error.code !== 'FileNotFound' && error.code !== 'ENOENT') throw error;
            const source=document.getText(),version=document.version,html=textToSpectralHtml(source);
            observeCompanion(null,false,false,{source,version,html});
            return html;
        }
        const html = Buffer.from(bytes).toString('utf8');
        const editorHtml = extractEditorInnerHtml(html);
        const metadata = extractCompanionMetadata(html);
        const requiresReview = editorHtml === null || metadata?.plainText !== document.getText();
        observeCompanion(Buffer.from(bytes), requiresReview);
        if (!requiresReview) {
            return editorHtml;
        }
        // Preserve the original before attempting any automatic reconciliation.
        // Reopening is a preview: canonical companion bytes remain untouched
        // until an explicit rich save. Unresolved material remains recoverable.
        const backup = recoveryHtmlUri(document.uri);
        await vscode.workspace.fs.writeFile(backup, bytes);
        const latest = document.getText();
        if (editorHtml !== null && typeof metadata?.plainText === 'string') {
            const result = reconcileRichLayer(editorHtml, metadata.plainText, latest);
            await this.notifyReconciliation(document,backup,result);
            if(result.html!==null){
                // A complete clean reconciliation is a safe live baseline,
                // even though the canonical companion still needs explicit Save.
                observeCompanion(Buffer.from(bytes),true,result.unresolved!==0 || (result.conflicts||[]).some(c=>c.status==='retained-needs-review'));
                return result.html;
            }
        } else {
            await this.notifyReconciliation(document,backup,{html:null,retained:0,unresolved:null,conflicts:[],reason:'unverifiable companion metadata or editor markup'});
        }
        return textToSpectralHtml(document.getText());
    }

    async handleAudioRecording(webview, requestId, signal) {
        const result = { type: 'audioRecordingResult', requestId };
        if (this.recordingAudio) {
            return webview.postMessage({ ...result, error: 'Another recording is in progress.' });
        }
        this.recordingAudio = true;
        try {
            const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spectralweb-audio-'));
            try {
                const file = path.join(dir, 'recording.wav');
                await this.runAudioRecorder(file, signal);
                // Cancel and closing the Java dialog both exit successfully without a file.
                if (!signal.aborted && fs.existsSync(file)) {
                    const wav = await fs.promises.readFile(file);
                    if (!wav.length) throw new Error('No audio captured.');
                    result.dataUrl = 'data:audio/wav;base64,' + wav.toString('base64');
                }
            } finally {
                await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 5 });
            }
        } catch (error) {
            result.error = error.message;
        } finally {
            this.recordingAudio = false;
        }
        if (!signal.aborted) await webview.postMessage(result);
    }

    async runAudioRecorder(file, signal) {
        const jar = path.join(this.context.extensionUri.fsPath, 'SpectralMultimediaHelper', 'target', 'SpectralMultimediaHelper.jar');
        if (!fs.existsSync(jar)) {
            throw new Error('Missing SpectralMultimediaHelper.jar. Run npm run build:audio in the extension folder.');
        }
        // The webview can also be scripted. Require a native user action before opening the mic.
        const start = await vscode.window.showInformationMessage(
            'Record audio from the default microphone?', { modal: true }, 'Start recording');
        if (start !== 'Start recording' || signal.aborted) return;
        const java = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', 'java') : 'java';
        // A broken Java launcher can hang before the Stop dialog appears. Only time out startup.
        try {
            await execFilePromise(java, ['-version'], { windowsHide: true, timeout: 10000, signal });
        } catch {
            throw new Error('Could not start Java. Set JAVA_HOME to a working JDK and restart VS Code.');
        }
        await execFilePromise(java, ['-jar', jar, 'record', file], {
            cwd: path.dirname(file), windowsHide: true, signal
        });
    }

    async handleReadSvgFile(webview, document, message) {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        try {
            const uri = this.resolveSvgFileUri(document, message.filename);
            const bytes = await vscode.workspace.fs.readFile(uri);
            const text = Buffer.from(bytes).toString('utf8');
            await webview.postMessage({
                type: 'svgFileReadResult',
                requestId,
                ok: true,
                text
            });
        } catch (error) {
            await webview.postMessage({
                type: 'svgFileReadResult',
                requestId,
                ok: false,
                error: error && error.message ? error.message : String(error)
            });
        }
    }

    async handleReadFileContent(webview, document, message) {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        try {
            const uri = this.resolveFileUri(document, message.filename);
            const bytes = await vscode.workspace.fs.readFile(uri);
            const text = Buffer.from(bytes).toString('utf8');
            await webview.postMessage({
                type: 'fileContentReadResult',
                requestId,
                ok: true,
                text
            });
        } catch (error) {
            await webview.postMessage({
                type: 'fileContentReadResult',
                requestId,
                ok: false,
                error: error && error.message ? error.message : String(error)
            });
        }
    }

    async handleRenderPlantUmlSvg(webview, document, message) {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        try {
            const source = await this.resolvePlantUmlSource(document, message);
            const svg = await this.renderPlantUmlSourceToSvg(source);
            await webview.postMessage({
                type: 'plantUmlSvgResult',
                requestId,
                ok: true,
                svg
            });
        } catch (error) {
            await webview.postMessage({
                type: 'plantUmlSvgResult',
                requestId,
                ok: false,
                error: error && error.message ? error.message : String(error)
            });
        }
    }

    legacyPanelCurrent(documentKey, webview) {
        const panel=this.panelsByDocument.get(documentKey);
        return vscode.workspace.isTrusted===true&&panel?.active===true&&panel.webview===webview;
    }

    async confirmLegacyPrototype(document,port) {
        return vscode.window.showWarningMessage('Start UNSAFE legacy JavaScript evaluator on local port '+port+'?',
            {modal:true,detail:'This unauthenticated development prototype executes arbitrary received JavaScript. Any local process can send commands. Prefer the constrained authenticated SIP/1 commands. This temporary listener is limited to the active trusted editor and expires after ten minutes. Document: '+document.uri.toString()},
            'Start unsafe prototype');
    }

    unsafeLegacyHostEnabled() {
        return process.env.SPECTRAL_ENABLE_UNSAFE_LEGACY === "1";
    }

    legacyEntryCurrent(entry) {
        return this.unsafeLegacyHostEnabled()&&!!entry&&Date.now()<entry.expiresAt&&this.legacyPanelCurrent(entry.documentKey,entry.webview);
    }

    legacyAcceptCurrent(serverKey,entry) {
        if(this.legacyEntryCurrent(entry))return true;
        if(entry&&this.commandServers.get(serverKey)===entry)void this.closeCommandServer(serverKey,entry).catch(()=>{});
        return false;
    }

    async handleStartCmdServer(webview, document, message) {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        const port = Number(message.port);
        let ownsStart=false;
        try {
            if(!this.unsafeLegacyHostEnabled())throw Error("Legacy network evaluation is disabled by default. Use authenticated SIP/1; isolated developers must explicitly launch with SPECTRAL_ENABLE_UNSAFE_LEGACY=1.");
            if(this.localLiteralAdoption)throw Error('Finish or cancel the local literal source review before starting a listener.');
            if(this.sipStarting||[...this.sipControls.values()].some(c=>c.session))
                throw Error('Stop the SIP/1 session before starting the legacy prototype evaluator.');
            if(this.legacyStarting||this.commandServers.size)throw Error('Stop the existing prototype or wait for its native confirmation.');
            if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Port must be an integer from 1 to 65535.');
            const documentKey=document.uri.toString(),serverKey=documentKey+'\n'+port;
            if(document.uri.scheme!=='file'||document.isUntitled||!this.legacyPanelCurrent(documentKey,webview))
                throw Error('Unsafe prototype requires an active named local rich editor in a trusted workspace.');
            this.legacyStarting=true;ownsStart=true;
            const choice=await this.confirmLegacyPrototype(document,port);
            if(choice!=='Start unsafe prototype')throw Error('Unsafe prototype consent declined. Use authenticated SIP/1 instead.');
            if(!this.unsafeLegacyHostEnabled()||!this.legacyPanelCurrent(documentKey,webview)||this.localLiteralAdoption||this.sipStarting||[...this.sipControls.values()].some(c=>c.session)||this.commandServers.size)
                throw Error('Editor, trust or command session changed during confirmation.');
            const server=net.createServer(socket=>this.handleCommandSocket(webview,serverKey,socket));
            const entry={server,documentKey,webview,port,sockets:new Set(),expiresAt:Date.now()+10*60*1000,timer:null};
            this.commandServers.set(serverKey,entry);
            try{
                await new Promise((resolve,reject)=>{
                    const onError=error=>{server.off('listening',onListening);reject(error);};
                    const onListening=()=>{server.off('error',onError);resolve();};
                    server.once('error',onError);server.once('listening',onListening);
                    server.listen({host:'127.0.0.1',port,exclusive:true});
                });
                if(this.commandServers.get(serverKey)!==entry||!this.legacyEntryCurrent(entry)){
                    if(this.commandServers.get(serverKey)===entry)await this.closeCommandServer(serverKey,entry);
                    throw Error('Editor or trust changed while starting prototype.');
                }
            }catch(error){if(this.commandServers.get(serverKey)===entry)this.commandServers.delete(serverKey);throw error;}
            entry.timer=setTimeout(()=>{if(this.commandServers.get(serverKey)===entry)void this.closeCommandServer(serverKey,entry).catch(()=>{});},Math.max(0,entry.expiresAt-Date.now()));
            entry.timer.unref?.();
            server.on('error',error=>{vscode.window.showErrorMessage('Spectral unsafe prototype server error: '+error.message);});
            try {
                const delivered=await webview.postMessage({type:'cmdServerControlResult',requestId,ok:true,action:'start',port});
                if(delivered!==true)throw Error('Prototype start acknowledgement was not delivered.');
            }catch(error){
                if(this.commandServers.get(serverKey)===entry)await this.closeCommandServer(serverKey,entry);
                throw error;
            }
        }catch(error){
            try{await webview.postMessage({type:'cmdServerControlResult',requestId,ok:false,action:'start',port,error:error?.message??String(error)});}
            catch{/* Disposed webview: no live unauthorized or unacknowledged listener remains. */}
        }finally{if(ownsStart)this.legacyStarting=false;}
    }

    async handleStopCmdServer(webview, document, message) {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        const port = Number(message.port);
        try {
            if (!Number.isInteger(port) || port < 1 || port > 65535) {
                throw new Error('Port must be an integer from 1 to 65535.');
            }
            const serverKey = `${document.uri.toString()}\n${port}`;
            const entry = this.commandServers.get(serverKey);
            if (!entry) {
                throw new Error(`No command server is listening on port ${port} for this editor.`);
            }
            await this.closeCommandServer(serverKey, entry);
            await webview.postMessage({ type: 'cmdServerControlResult', requestId, ok: true, action: 'stop', port });
        } catch (error) {
            await webview.postMessage({
                type: 'cmdServerControlResult', requestId, ok: false, action: 'stop', port,
                error: error && error.message ? error.message : String(error)
            });
        }
    }

    handleCommandSocket(webview, serverKey, socket) {
        const entry = this.commandServers.get(serverKey);
        if (!this.legacyAcceptCurrent(serverKey,entry)||entry.webview!==webview||entry.sockets.size>=4) {
            socket.destroy();
            return;
        }
        entry.sockets.add(socket);
        socket.setEncoding('utf8');
        socket.spectralCommandQueue = [];
        socket.spectralCommandQueueBytes=0;
        socket.spectralCommandBusy = false;
        let buffer = '';
        socket.on('data', chunk => {
            if(!this.legacyAcceptCurrent(serverKey,entry)){socket.destroy();return;}
            buffer += chunk;
            if (Buffer.byteLength(buffer, 'utf8') > 1024 * 1024) {
                socket.end('Error: command exceeds 1 MiB\0');
                return;
            }
            let delimiter;
            while ((delimiter = buffer.indexOf('\0')) !== -1) {
                const command = buffer.slice(0, delimiter);
                buffer = buffer.slice(delimiter + 1);
                if (!command.trim()) {
                    socket.write('Error: empty command\0');
                    continue;
                }
                const bytes=Buffer.byteLength(command,'utf8');
                if(socket.spectralCommandQueue.length>=32||socket.spectralCommandQueueBytes+bytes>1024*1024){socket.destroy();return;}
                socket.spectralCommandQueue.push(command);socket.spectralCommandQueueBytes+=bytes;
            }
            this.dispatchNextSocketCommand(webview, serverKey, socket);
        });
        socket.on('close', () => {
            entry.sockets.delete(socket);
            for (const [requestId, pending] of this.pendingCommandExecutions) {
                if (pending.socket === socket) this.pendingCommandExecutions.delete(requestId);
            }
        });
        socket.on('error', () => {});
    }

    dispatchNextSocketCommand(webview, serverKey, socket) {
        if (socket.destroyed || socket.spectralCommandBusy || !socket.spectralCommandQueue.length) return;
        if(!this.legacyAcceptCurrent(serverKey,this.commandServers.get(serverKey))){socket.destroy();return;}
        const command = socket.spectralCommandQueue.shift();
        socket.spectralCommandQueueBytes-=Buffer.byteLength(command,'utf8');
        const requestId = getNonce();
        socket.spectralCommandBusy = true;
        this.pendingCommandExecutions.set(requestId, { socket, serverKey, webview });
        const entry=this.commandServers.get(serverKey);
        const abort=()=>{if(this.commandServers.get(serverKey)===entry&&entry)void this.closeCommandServer(serverKey,entry).catch(()=>{});};
        try{
            Promise.resolve(webview.postMessage({ type: 'cmdServerCommand', requestId, command })).then(delivered => {
                if(delivered!==true)abort();
            },abort);
        }catch{abort();}
    }

    handleCmdServerEvalResult(webview,message) {
        const requestId = typeof message.requestId === 'string' ? message.requestId : '';
        const pending = this.pendingCommandExecutions.get(requestId);
        if (!pending||pending.webview!==webview) return;
        this.pendingCommandExecutions.delete(requestId);
        if(!this.legacyAcceptCurrent(pending.serverKey,this.commandServers.get(pending.serverKey))){pending.socket.destroy();return;}
        if (pending.socket.destroyed) return;
        const prefix = message.ok ? 'Result: ' : 'Error: ';
        const value = message.ok ? message.result : message.error;
        pending.socket.write(`${prefix}${String(value == null ? '' : value).replace(/\0/g, '\\0')}\0`);
        pending.socket.spectralCommandBusy = false;
        this.dispatchNextSocketCommand(pending.webview, pending.serverKey, pending.socket);
    }

    failPendingCommand(requestId, error) {
        const pending = this.pendingCommandExecutions.get(requestId);
        if (!pending) return;
        this.pendingCommandExecutions.delete(requestId);
        if (!pending.socket.destroyed) {
            pending.socket.write(`Error: ${error}\0`);
            pending.socket.spectralCommandBusy = false;
            this.dispatchNextSocketCommand(pending.webview, pending.serverKey, pending.socket);
        }
    }

    async closeCommandServer(serverKey, entry) {
        this.commandServers.delete(serverKey);
        clearTimeout(entry.timer);
        for (const socket of entry.sockets) socket.destroy();
        for (const [requestId, pending] of this.pendingCommandExecutions) {
            if (pending.serverKey === serverKey) this.pendingCommandExecutions.delete(requestId);
        }
        await new Promise(resolve => entry.server.close(resolve));
    }

    stopCommandServersForDocument(documentKey) {
        for (const [serverKey, entry] of this.commandServers) {
            if (entry.documentKey === documentKey) this.closeCommandServer(serverKey, entry).catch(() => {});
        }
    }

    async resolvePlantUmlSource(document, message) {
        if (typeof message.source === 'string' && message.source.trim()) {
            return message.source;
        }
        if (typeof message.filename === 'string' && message.filename.trim()) {
            const uri = this.resolveFileUri(document, message.filename);
            const bytes = await vscode.workspace.fs.readFile(uri);
            return Buffer.from(bytes).toString('utf8');
        }
        throw new Error('No PlantUML source supplied.');
    }

    async renderPlantUmlSourceToSvg(source) {
        const jarPath = vscode.Uri.joinPath(this.context.extensionUri, 'media', 'plantuml.jar').fsPath;
        if (!fs.existsSync(jarPath)) {
            throw new Error(`PlantUML jar not found: ${jarPath}`);
        }

        const tempDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'spectralweb-plantuml-'));
        const inputPath = path.join(tempDir, 'diagram.puml');
        const outputPath = path.join(tempDir, 'diagram.svg');
        try {
            await fs.promises.writeFile(inputPath, source, 'utf8');
            await execFilePromise('java', ['-jar', jarPath, '-tsvg', inputPath], {
                cwd: tempDir,
                timeout: 30000,
                maxBuffer: 20 * 1024 * 1024
            });
            const svg = await fs.promises.readFile(outputPath, 'utf8');
            if (!/<svg[\s>]/i.test(svg)) {
                throw new Error('PlantUML did not produce SVG output.');
            }
            return svg;
        } finally {
            await fs.promises.rm(tempDir, { recursive: true, force: true }).catch(() => {});
        }
    }

    resolveSvgFileUri(document, filename) {
        const raw = String(filename || '').trim();
        if (!raw) {
            throw new Error('No SVG filename supplied.');
        }
        if (!/\.svg$/i.test(raw)) {
            throw new Error('insertSvgFile only reads .svg files.');
        }
        return this.resolveFileUri(document, raw);
    }

    resolveFileUri(document, filename) {
        const raw = String(filename || '').trim();
        if (!raw) {
            throw new Error('No filename supplied.');
        }
        if (/^[a-zA-Z]:[\\/]/.test(raw) || raw.startsWith('\\\\') || raw.startsWith('/')) {
            return vscode.Uri.file(raw);
        }
        if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(raw)) {
            return vscode.Uri.parse(raw);
        }

        const baseDir = document.uri.with({ path: dirnamePath(document.uri.path) });
        const parts = raw.split(/[\\/]+/).filter(Boolean);
        return vscode.Uri.joinPath(baseDir, ...parts);
    }

    getWebviewHtml(webview, document, initialEditorHtml, refreshGeneration, options={}) {
        const nonce = getNonce();
        const scriptUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'editor.js'));
        const mediaScript = name => webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', name));
        const styleUri = webview.asWebviewUri(vscode.Uri.joinPath(this.context.extensionUri, 'media', 'editor.css'));
        const pluginScriptTags = this.getPluginScriptTags(webview, nonce);
        const documentState=this.stateByDocument.get(document.uri.toString());
        const sourceText=documentState?.directRichOpen?documentState.plainText:(typeof document.getText==='function'?document.getText():undefined);
        const compactOpening=canUseCompactPlainOpening({state:documentState,evidence:options.plainOpeningEvidence,document,sourceText,initialEditorHtml,refreshGeneration,htmlFirst:options.htmlFirst});
        // Keep exact generated HTML in the host state for normal verification/save.
        // Avoid transmitting its duplicate only with the direct loader's exact witness.
        const state = JSON.stringify({
            sourceFileName: basename(document.uri),
            sourceUri: document.uri.toString(),
            richLayerFileName: `${basename(document.uri)}.html`,
            ...(compactOpening?{plainOpeningTransport:'source-v1'}:{initialEditorHtml}),
            generatedPlainOpening: !options.htmlFirst && this.stateByDocument.get(document.uri.toString())?.companionFingerprint === null,
            richPersistenceFeedback: !options.htmlFirst,
            richPersistenceStatus: richPersistenceStatus(this.stateByDocument.get(document.uri.toString()),document.isDirty),
            refreshGeneration,
            sourceText,
            editorFunctionNames: [...fs.readFileSync(
                vscode.Uri.joinPath(this.context.extensionUri, 'media', 'editor.js').fsPath, 'utf8'
            ).matchAll(/^    (?:async )?function ([A-Za-z_$][\w$]*)\(/gm)].map(match => match[1]).filter(name=>!['currentSipEpoch','captureSipSnapshot','handleSipSnapshot','handleSipInsertNotes','sipLiveAnchorResolver','richRefreshBusy','handleRichRefreshApply','getPlainTextFrom','getEditorHtmlFrom','captureDeferredEditorAction','claimDeferredEditorAction','cancelDeferredEditorAction','openDeferredFilePicker','readDeferredFile','insertCapturedMedia','beginDeferredSvgInsertion','completeDeferredSvgInsertion','startDeferredRecording','finishDeferredRecording','retainRecoveredRecording','insertRecoveredRecording','updateRecordingRecoveryStrip','handleRecordingRecoveryResult','buildRecordedMedia','browserRecordingPermission','finishBrowserRecording','failBrowserRecording','readDeferredFile','insertCapturedMedia','deferredCursorCurrent','claimDeferredToken','highlightPatternImpl','walkEditorHighlightStreams','captureEditorRegexStreams','sameEditorRegexStreams','runEditorSearchBox','beginEditorRegexOperation','editorRegexFlags','editorRegexStamp','ownsEditorRegex','sameEditorRegexStamp','runEditorInteractiveRegex','runEditorPopupHighlight','runEditorRegexBatch','doubleClickRangeContainsPoint','getDoubleClickTokenAtOffset','projectGeneratedPlainOpening'].includes(name))
        }).replace(/[<>&]/g, char => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026' }[char]));

        return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data:; media-src ${webview.cspSource} data: blob:; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}' 'unsafe-eval'; worker-src blob:;">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleUri}">
  <title>Spectral Web Rich Editor</title>
</head>
<body>
  <script id="spectralweb-state" type="application/json"${options.measureOpening?' data-measure-opening="true"':''}>${state}</script>
  <main class="shell">
    ${options.htmlFirst?'<p role="status">HTML-only rich editor. Ctrl+S creates the adjacent source and saves both views. '+(options.derived?'Source is derived from the selected HTML; no independent source file exists.':'Source text comes from the verified saved companion metadata.')+(options.preserveShell?' First Save preserves the original outer HTML shell; its custom outer styles are not applied in this preview. Subsequent normal rich saves use the standard shell.':' First Save generates the standard Spectral HTML shell; custom outer styles and shell content are retained only in the original HTML recovery copy, not imported into this view.')+' Unsaved changes are marked by * in the tab title. Close only after saving any desired changes.</p>':''}
    <div class="toolbars" id="top_toolbars" style="display: none;">
      <div class="toolbar" role="toolbar" aria-label="Spectral Web formatting toolbar">
        <details class="toolbar-menu">
          <summary title="Search options">Options</summary>
          <div class="toolbar-menu-panel">
            <label><input type="checkbox" id="showSearchResults" title="Show listing of search results"> Show search results</label>
            <label><input type="checkbox" id="doubleClickMultiwordMode" title="Double-click highlights adjacent space-separated tokens"> Double-click phrase tokens</label>
            <label><input type="checkbox" id="doubleClickPunctuationTokenMode" title="Double-click highlights tokens joined by punctuation separators"> Double-click punctuation tokens</label>
            <label><input type="checkbox" id="doubleClickHyphenatedMode" title="Double-click highlights a full hyphenated token"> Double-click hyphenated tokens</label>
            <label><input type="checkbox" id="svgPanMode"> Drag SVGs to pan</label>
            <button type="button" id="import-files">Insert files...</button>
            <button type="button" id="export-copy">Export HTML copy...</button>
            <button type="button" id="local-perf-toggle" aria-pressed="false" title="Opt in to local content-free timing of highlight and rich serialization operations">Start performance diagnostics</button>
            <button type="button" id="local-perf-report" title="View local timing counters only; no source, search or filename">Show performance report</button>
            <label><input type="checkbox" id="copy-on-export"> Copy HTML on export</label>
          </div>
        </details>
        <button type="button" data-command="bold" id="boldButton" title="Boldface the selection">B</button>
        <button type="button" data-command="italic" id="italicsButton" title="Italicize the selection">I</button>
        <button type="button" data-command="underline" id="underlineButton" title="Underline the selection">U</button>
        <button type="button" data-remove-style="fontWeight" id="removeBoldButton" title="Remove boldface from selection">not B</button>
        <button type="button" data-remove-style="fontStyle" id="removeItalicsButton" title="Remove italics from selection">not I</button>
        <button type="button" data-remove-style="textDecoration" id="removeUnderlineButton" title="Remove underline from selection">not U</button>
        <button type="button" id="first-half-bold" title="Make left half of words bold faced">Bold L</button>
        <button type="button" id="second-half-bold" title="Make right half of words bold faced">Bold R</button>
        <button type="button" id="set-target" title="Set target" aria-label="Set target"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></svg></button>
        <button type="button" id="link-target" title="Create link to target" aria-label="Create link to target"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-2 2m3 6a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l2-2"/></svg></button>
        <button type="button" id="external-link" title="Create external link" aria-label="Create external link"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M13 4h7v7m0-7-9 9m8 1v6H4V5h6"/></svg></button>
        <button type="button" id="clear-formatting" title="Clear highlighting/formatting from selection" aria-label="Clear highlighting/formatting from selection"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="m4 13 9-9a2 2 0 0 1 3 0l4 4a2 2 0 0 1 0 3l-9 9H8l-4-4a2 2 0 0 1 0-3Zm4-4 8 8m-5 3h10"/></svg></button>
        <button type="button" id="clear-highlights" title="Clear temporary highlighting" aria-label="Clear temporary highlighting"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="m4 15 8-8 5 5-8 8H4zm6-6 5 5M16 4l1 1m3 3 1 1M3 22h18"/></svg></button>
        <button type="button" id="iconize-images" title="Replace selected images with reveal buttons" aria-label="Replace selected images with reveal buttons"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><rect x="3" y="4" width="14" height="12" rx="2"/><path d="m5 13 3-3 3 3 2-2 2 2m3 4h4m-2-2v4m-5 2h7"/></svg></button>
        <button type="button" id="scale-images" title="Scale selected or nearest image by percent" aria-label="Scale selected or nearest image by percent"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5M9 15l6-6m-4 0h4v4"/></svg></button>
        <button type="button" id="insert-media-file" title="Embed an image, audio, or video file">+ Media</button>
        <button type="button" id="insert-audio-recording" title="Insert audio recording (Ctrl+L)">Record audio</button>
        <button type="button" id="insert-svg-file" title="Insert an editable inline SVG file">+ SVG</button>
        <input type="color" id="editorBgColor" title="Editor Background Color" value="#e3e3e3">
        <button type="button" id="set-default-font" title="Apply the chosen font and size as editor defaults">DF</button>
        <button type="button" id="copy-editor" title="Copy editor content to clipboard" aria-label="Copy editor content to clipboard"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></button>
        <button type="button" id="insert-html" title="Insert literal HTML or convert selected text to HTML">HTML</button>
        <button type="button" id="render-markdown" title="Render editor Markdown to HTML">Render MD</button>
        <button type="button" id="copy-markdown" title="Copy selection or editor as Markdown">Copy MD</button>
        <button type="button" id="js-command" title="Run JavaScript command inside the Spectral webview">JS Cmd</button>
        <button type="button" id="insert-note" title="Create note" aria-label="Create note"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M4 4h16v10l-6 6H4Zm10 16v-6h6M8 8h8m-8 4h4"/></svg></button>
        <button type="button" id="insert-attachment" title="Add attachment" aria-label="Add attachment"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="m8 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l8-8a7 7 0 0 1 10 10l-7 7"/></svg></button>
      </div>
      <div class="toolbar" role="toolbar" aria-label="Spectral Web options toolbar">
        <button type="button" id="toggle-dark-mode" aria-pressed="false" title="Toggle dark mode and invert highlight colors">Dark mode</button>
        <select id="fontChooser" title="Font for highlighters">
          <option value="No Selection">No Font Selection</option>
          <option value="Arial">Arial</option>
          <option value="Verdana">Verdana</option>
          <option value="Times New Roman">Times New Roman</option>
          <option value="Courier New">Courier New</option>
          <option value="OpenDyslexic">OpenDyslexic</option>
          <option value="OpenDyslexicMono">OpenDyslexicMono</option>
            <option value="Aptos">Aptos</option>
            <option value="Atkinson Hyperlegible">Atkinson Hyperlegible</option>
            <option value="Bahnschrift">Bahnschrift</option>
            <option value="Calibri">Calibri</option>
            <option value="Cambria">Cambria</option>
            <option value="Cascadia Code">Cascadia Code</option>
            <option value="Cascadia Mono">Cascadia Mono</option>
            <option value="Comic Sans MS">Comic Sans MS</option>
            <option value="Consolas">Consolas</option>
            <option value="DejaVu Sans">DejaVu Sans</option>
            <option value="DejaVu Sans Mono">DejaVu Sans Mono</option>
            <option value="Fira Code">Fira Code</option>
            <option value="Georgia">Georgia</option>
            <option value="Helvetica">Helvetica</option>
            <option value="IBM Plex Mono">IBM Plex Mono</option>
            <option value="Inter">Inter</option>
            <option value="JetBrains Mono">JetBrains Mono</option>
            <option value="Liberation Mono">Liberation Mono</option>
            <option value="Menlo">Menlo</option>
            <option value="Monaco">Monaco</option>
            <option value="Noto Sans">Noto Sans</option>
            <option value="Roboto">Roboto</option>
            <option value="Segoe UI">Segoe UI</option>
            <option value="Source Code Pro">Source Code Pro</option>
            <option value="Tahoma">Tahoma</option>
            <option value="Trebuchet MS">Trebuchet MS</option>
            <option value="Ubuntu Mono">Ubuntu Mono</option>
        </select>
        <button type="button" id="browse-fonts" aria-haspopup="dialog" title="Browse fonts with previews">Fonts…</button>
        <select id="sizeChooser" title="Font size for highlighters">
          <option value="0" selected>No Size Selection</option>
          <option value="1">Small</option>
          <option value="3">Normal</option>
          <option value="5">Large</option>
          <option value="7">Huge</option>
        </select>
        <input type="color" id="colorChooser" title="Foreground color for highlighters" value="#000000">
        <label><input type="checkbox" id="editableToggle" checked> Editable</label>
        <label><input type="checkbox" id="wrapToggle" checked> Wrap lines</label>
        <label><input type="checkbox" id="caseInsensitive" checked> Ignore Case</label>
        <button type="button" id="find-replace" title="Find and replace" aria-label="Find and replace"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><circle cx="10" cy="10" r="5"/><path d="m14 14 5 5m-4-15h5v5"/></svg></button>
        <button type="button" id="speak-selection" title="Read aloud the selected text" aria-label="Read aloud the selected text"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M3 9h4l5-4v14l-5-4H3Zm13 0a5 5 0 0 1 0 6m3-9a9 9 0 0 1 0 12"/></svg></button>
        <button type="button" id="stop-speaking" title="Stop reading aloud" aria-label="Stop reading aloud"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><rect x="6" y="6" width="12" height="12" rx="1"/></svg></button>
        <button type="button" data-transform-case="upper" title="Uppercase selection" aria-label="Uppercase selection"><svg aria-hidden="true" focusable="false" width="20" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace" font-size="13" font-weight="600">AB</text></svg></button>
        <button type="button" data-transform-case="lower" title="Lowercase selection" aria-label="Lowercase selection"><svg aria-hidden="true" focusable="false" width="20" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace" font-size="13" font-weight="600">ab</text></svg></button>
        <button type="button" data-transform-case="title" title="Title-case selection" aria-label="Title-case selection"><svg aria-hidden="true" focusable="false" width="20" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace" font-size="13" font-weight="600">Ab</text></svg></button>
        <button type="button" data-transform-case="camel" title="Camel-case selection" aria-label="Camel-case selection"><svg aria-hidden="true" focusable="false" width="20" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace" font-size="13" font-weight="600">aB</text></svg></button>
        <button type="button" data-transform-case="snake" title="Snake-case selection" aria-label="Snake-case selection"><svg aria-hidden="true" focusable="false" width="20" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace" font-size="13" font-weight="600">a_b</text></svg></button>
        <button type="button" data-transform-case="kebab" title="Kebab-case selection" aria-label="Kebab-case selection"><svg aria-hidden="true" focusable="false" width="20" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><text x="12" y="16" text-anchor="middle" fill="currentColor" stroke="none" font-family="monospace" font-size="13" font-weight="600">a-b</text></svg></button>
        <button type="button" id="increment-integers" title="Increment integers inside regex matches" aria-label="Increment integers inside regex matches"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M3 12h8m-4-4v8m7-6 4-4v12m-3 0h6"/></svg></button>
        <button type="button" id="word-count-selection" title="Word count for selection">WC</button>
        <button type="button" id="reflow-selection" title="Reflow selected text to a column width" aria-label="Reflow selected text to a column width"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M4 6h16M4 10h13a3 3 0 0 1 0 6h-6m3-3-3 3 3 3M4 20h5"/></svg></button>
        <button type="button" id="explain-selection" title="Add explanation around selection">Explain</button>
        <button type="button" id="reverse-lines" title="Reverse selected lines, or all lines with no selection" aria-label="Reverse selected lines, or all lines with no selection"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M4 6h8M4 12h6m-6 6h8m6-14v16m-3-13 3-3 3 3m-6 10 3 3 3-3"/></svg></button>
        <button type="button" id="toggleCursorModeBtn" title="Add cursors to selection or interactively add cursors" aria-label="Add cursors to selection or interactively add cursors"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M3 4h8M7 4v16m-4 0h8m2-8h8m-4-4v8"/></svg></button>
        <button type="button" id="clear-cursors" title="Clear all cursors" aria-label="Clear all cursors"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M3 4h8M7 4v16m-4 0h8m3-11 6 6m0-6-6 6"/></svg></button>
        <button type="button" id="enumerate-cursors" title="Insert incrementing labels at cursors" aria-label="Insert incrementing labels at cursors"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M3 4h8M7 4v16m-4 0h8m4-11 2-2v10m-2 0h4"/></svg></button>
        <button type="button" id="alignWithCursorsBtn" title="Align with cursors" aria-label="Align with cursors"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><path d="M4 4v16m4-12h12M8 12h8m-8 4h12"/></svg></button>
        <button type="button" id="sanitize-html" title="Guarded source-preserving line-break normalization (not security sanitization)">Normalize HTML</button>
        <button type="button" id="help-button" title="Help screen" aria-label="Help screen"><svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:middle;pointer-events:none"><circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3h.01"/></svg></button>
      </div>
      <div class="toolbar" role="toolbar" aria-label="Spectral Web regex highlighter toolbar">
        <input type="text" id="searchBox1" data-search-colid="1" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#f0f583" data-colid="1" id="hlButton1" class="hlButton">H</button>
        <input type="text" id="searchBox2" data-search-colid="2" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#fd9f9f" data-colid="2" id="hlButton2" class="hlButton">H</button>
        <input type="text" id="searchBox3" data-search-colid="3" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#aafba2" data-colid="3" id="hlButton3" class="hlButton">H</button>
        <input type="text" id="searchBox4" data-search-colid="4" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#a5f8f8" data-colid="4" id="hlButton4" class="hlButton">H</button>
        <input type="text" id="searchBox5" data-search-colid="5" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#f997f9" data-colid="5" id="hlButton5" class="hlButton">H</button>
        <input type="text" id="searchBox6" data-search-colid="6" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#ccddf7" data-colid="6" id="hlButton6" class="hlButton">H</button>
        <input type="text" id="searchBox7" data-search-colid="7" placeholder="Enter regex, press enter">
        <button type="button" data-highlight="#e3e3e3" data-colid="7" id="hlButton7" class="hlButton">H</button>
        <button type="button" id="multi-regex-highlight" title="Highlight multiple regexes">H*</button>
      </div>
      <div class="toolbar" id="statusBar">
        <textarea id="statusText" rows="2" readonly></textarea>
        <span id="status" aria-live="polite"></span>
      </div>
      <div class="toolbar spectral-plugin-toolbar" id="spectral-plugin-toolbar" role="toolbar" aria-label="Spectral Web plugin toolbar"></div>
    </div>
    <div id="recording-recovery-strip" hidden style="padding:6px" role="status"><span id="recording-recovery-status">Recording retained.</span> <button type="button" id="insert-recovered-recording">Insert retained recording at caret</button></div>
    <div id="spectral-opening-status" role="status" aria-live="polite" style="padding:6px">Opening and verifying rich source...</div>
    <div id="rich-persistence-status" role="status" aria-live="polite" style="padding:4px 6px" hidden></div>
    <div id="editor" class="editor" contenteditable="true" spellcheck="false" aria-label="Spectral Web editor"></div>
  </main>
  <script nonce="${nonce}" src="${mediaScript('imageAnnotation.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('latex.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('markdown.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('sipStaticSvg.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('sipInlinePng.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('sipInlineWav.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('sipTypedLink.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('rich-refresh.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('deferred-editor-actions.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('local-performance.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('dense-search-index.js')}"></script>
  <script nonce="${nonce}" src="${mediaScript('regex-search-worker.js')}"></script>
  ${options.measureOpening?`<script nonce="${nonce}" src="${mediaScript('opening-performance.js')}"></script>`:''}
  <script nonce="${nonce}" src="${mediaScript('rich-persistence.js')}"></script>
  <script nonce="${nonce}" src="${scriptUri}"></script>
  ${pluginScriptTags}
</body>
</html>`;
    }

    getPluginScriptTags(webview, nonce) {
        const pluginDir = vscode.Uri.joinPath(this.context.extensionUri, 'plugins');
        let entries = [];
        try {
            entries = fs.readdirSync(pluginDir.fsPath, { withFileTypes: true });
        } catch {
            return '';
        }

        const pluginFiles = entries
            .filter(entry => entry.isFile())
            .map(entry => entry.name)
            .filter(name => name === 'plugins.js' || /^plugin_.*\.js$/i.test(name))
            .sort((a, b) => {
                if (a === 'plugins.js') return -1;
                if (b === 'plugins.js') return 1;
                return a.localeCompare(b);
            });

        return pluginFiles.map(name => {
            const uri = webview.asWebviewUri(vscode.Uri.joinPath(pluginDir, name));
            return `<script nonce="${nonce}" src="${escapeHtml(String(uri))}"></script>`;
        }).join('\n  ');
    }
}

function companionHtmlUri(sourceUri) {
    return vscode.Uri.joinPath(sourceUri.with({ path: dirnamePath(sourceUri.path) }), `${basename(sourceUri)}.html`);
}

function recoveryHtmlUri(sourceUri) {
    return vscode.Uri.joinPath(sourceUri.with({ path: dirnamePath(sourceUri.path) }),
        `${basename(sourceUri)}.recovery-${randomUUID()}.html`);
}

function extractCompanionMetadata(html) {
    // Match only the stored metadata record, not occurrences in source or notes.
    const match = html.match(/<script\s+id=["']spectralweb-metadata["']\s+type=["']application\/json["']\s*>([\s\S]*?)<\/script>\s*(?:<script[\s\S]*?<\/script>\s*)*<\/body>\s*<\/html>\s*$/i);
    if (!match) return null;
    try {
        const record = JSON.parse(match[1]);
        return record.format === 'spectralweb-vscode-html' && record.version === 1 &&
            typeof record.plainText === 'string' ? record : null;
    } catch { return null; }
}

function projectSourceText(text) {
    return projectSource(text);
}

function dirnamePath(path) {
    const index = path.lastIndexOf('/');
    return index <= 0 ? '/' : path.slice(0, index);
}

function basename(uri) {
    const path = typeof uri === 'string' ? uri : uri.path;
    const index = path.lastIndexOf('/');
    return index >= 0 ? decodeURIComponent(path.slice(index + 1)) : decodeURIComponent(path);
}

function execFilePromise(file, args, options) {
    return new Promise((resolve, reject) => {
        execFile(file, args, options, (error, stdout, stderr) => {
            if (error) {
                const detail = String(stderr || stdout || error.message || error).trim();
                reject(new Error(detail || `Command failed: ${file}`));
                return;
            }
            resolve({ stdout, stderr });
        });
    });
}

function textToSpectralHtml(text) {
    return escapeHtml(text)
        .replace(/\r\n/g, '<br/>')
        .replace(/\n/g, '<br/>');
}

function extractEditorInnerHtml(html) {
    const match = String(html || '').match(/(<div\b[^>]*id=["']editor["'][^>]*>)([\s\S]*)<\/div>\s*(?:<script\b|<\/body>|<\/html>|$)/i);
    if (!match) {
        return null;
    }
    // Spectral writes one framing newline on either side of the editor markup.
    // Remove only those newlines so inline SVGs and adjacent whitespace round-trip.
    if (/\bdata-source-file\s*=/.test(match[1]) && /^\r?\n/.test(match[2]) && /\r?\n$/.test(match[2])) {
        return match[2].replace(/^\r?\n/, '').replace(/\r?\n$/, '');
    }
    return match[2].trim();
}

function buildSpectralHtmlDocument({ sourceFileName, sourceUri, plainText, editorHtml }) {
    const metadata = JSON.stringify({
        format: 'spectralweb-vscode-html',
        version: 1,
        sourceFileName,
        sourceUri,
        savedAt: new Date().toISOString(),
        plainText
    }, null, 2).replace(/[<>&]/g, char => ({ '<': '\\u003c', '>': '\\u003e', '&': '\\u0026' }[char]));

    return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="generator" content="Spectral Web Rich Editor for VS Code">
  <title>${escapeHtml(sourceFileName)} Spectral Web layer</title>
</head>
<body>
${spectralInlineStyle()}
${spectralInlineScript()}
${textPopupHtml()}
${imageViewerHtml()}
<div id="editor" class="editor" contenteditable="true" data-source-file="${escapeHtml(sourceFileName)}">
${editorHtml}
</div>
<script id="spectralweb-metadata" type="application/json">${metadata}</script>
</body>
</html>
`;
}

function spectralInlineStyle() {
    return `<style id="inline-style">
:root { --spectral-editor-font: Consolas, "Courier New", monospace; }
body { font-family: Arial, sans-serif; margin: 20px; background: #e3e3e3; color: #111111; }
.editor { font-family: var(--spectral-editor-font); font-size: medium; border: 1px solid #ccc; min-height: 600px; padding: 10px; margin-top: 5px; outline: none; width: 100%; box-sizing: border-box; overflow: auto; white-space: pre-wrap; word-break: break-word; overflow-wrap: break-word; background: #e3e3e3; color: #111111; }
.editor svg { max-width: 100%; height: auto; }
abbrev { text-decoration: underline dotted #888; text-underline-offset: 2px; cursor: help; }
.line-number { font-family: monospace; color: #777; margin-right: 0.5em; user-select: none; }
.image-button-reveal { display: inline-block; padding: 2px 6px; margin: 0 2px; border: 1px solid #888; border-radius: 4px; background: #eee; color: #111; cursor: pointer; font: 12px/1 Arial, sans-serif; }
audio { vertical-align: middle; }
video { max-width: 100%; background: #000; }
.note-button { width: 24px; height: 24px; background-color: #ffeb3b; border: 1px solid #999; border-radius: 4px; cursor: pointer; font-size: 14px; line-height: 1; text-align: center; padding: 0; }
.highlight1 { background-color: #f0f583; }
.highlight2 { background-color: #fd9f9f; }
.highlight3 { background-color: #aafba2; }
.highlight4 { background-color: #a5f8f8; }
.highlight5 { background-color: #f997f9; }
.highlight6 { background-color: #ccddf7; }
.highlight7 { background-color: #e3e3e3; }
.spectral-attachment { color: blue; text-decoration: underline; cursor: pointer; }
#textPopup { display: none; position: fixed; top: 15%; left: 50%; transform: translateX(-50%); width: min(760px, calc(100vw - 32px)); background: #fffef8; color: #111111; border: 1px solid #777; box-shadow: 0 2px 18px rgba(0,0,0,0.35); padding: 10px; z-index: 10; }
#popupTextarea { box-sizing: border-box; width: 100%; height: 260px; resize: vertical; margin-bottom: 8px; font-family: var(--spectral-editor-font); }
#imageViewerPopup { display: none; position: fixed; inset: 24px; background: #fff; color: #111; border: 1px solid #777; box-shadow: 0 2px 18px rgba(0,0,0,0.35); z-index: 11; }
.image-viewer-header { padding: 6px 10px; border-bottom: 1px solid #ddd; }
#imageViewerBody { height: calc(100% - 42px); display: flex; align-items: center; justify-content: center; overflow: auto; background: #f8f8f8; }
#imageViewerBody img { max-width: 100%; max-height: 100%; height: auto; }
</style>`;
}

function spectralInlineScript() {
    return `<script id="inline-script">
var Base64 = {
  encode: function(input) { return btoa(unescape(encodeURIComponent(String(input || '')))); },
  decode: function(input) { try { return decodeURIComponent(escape(atob(input || ''))); } catch (err) { return ''; } }
};
var textPopupCallback = null;
let activeSpeech = null;

function setSpeechButtonState(targetId, speaking) {
    const button = targetId && document.getElementById(targetId + '-read-aloud');
    if (button) {
        button.textContent = speaking ? 'Stop reading' : 'Read aloud';
        button.setAttribute('aria-pressed', String(speaking));
    }
    const stopButton = document.getElementById('stopSpeakingBtn');
    if (stopButton) stopButton.style.display = speaking ? 'block' : 'none';
}

function reportSpeechStatus(message) {
    if (typeof setStatus === 'function') setStatus(message);
}

function cancelSpeech() {
    const previous = activeSpeech;
    activeSpeech = null;
    if (previous) setSpeechButtonState(previous.targetId, false);
    window.speechSynthesis?.cancel();
}

function speakText(text, targetId = '') {
    text = String(text || '').trim();
    if (!text) {
        reportSpeechStatus('No text to read aloud.');
        return;
    }
    if (!window.speechSynthesis || typeof SpeechSynthesisUtterance !== 'function') {
        reportSpeechStatus('Speech synthesis is not available.');
        return;
    }
    cancelSpeech();
    const utterance = new SpeechSynthesisUtterance(text);
    const run = { utterance, targetId };
    activeSpeech = run;
    setSpeechButtonState(targetId, true);
    const finish = message => {
        if (activeSpeech !== run) return;
        activeSpeech = null;
        setSpeechButtonState(targetId, false);
        reportSpeechStatus(message);
    };
    utterance.onend = () => finish('Finished reading aloud.');
    utterance.onerror = () => finish('Could not read the text aloud.');
    try {
        window.speechSynthesis.speak(utterance);
        reportSpeechStatus('Reading aloud.');
    } catch (_) {
        finish('Could not read the text aloud.');
    }
}

function togglePopupSpeech(targetId) {
    if (activeSpeech?.targetId === targetId) {
        stopSpeaking();
        return;
    }
    const target = document.getElementById(targetId);
    if (!target) return;
    speakText(target.matches('textarea,input') ? target.value : (target.innerText || target.textContent), targetId);
}

function stopSpeaking() {
    cancelSpeech();
    reportSpeechStatus('Speech stopped.');
}

function stopPopupSpeech(targetId) {
    if (activeSpeech?.targetId === targetId) stopSpeaking();
}

function showTextPopup(callback, heading, initialText) {
  stopPopupSpeech('popupTextarea');
  textPopupCallback = callback;
  document.getElementById('popupTextAreaHeading').innerText = heading || '';
  document.getElementById('popupTextarea').value = initialText || '';
  document.getElementById('textPopup').style.display = 'block';
  document.getElementById('popupTextarea').focus();
}
function submitTextPopup() {
  var text = document.getElementById('popupTextarea').value;
  closeTextPopup();
  if (textPopupCallback) textPopupCallback(text);
}
function closeTextPopup() { stopPopupSpeech('popupTextarea'); document.getElementById('textPopup').style.display = 'none'; }
function showImageFromButton(btn) {
  var html = Base64.decode(btn.getAttribute('data-imghtml') || '');
  var viewer = document.getElementById('imageViewerPopup');
  var body = document.getElementById('imageViewerBody');
  if (!viewer || !body) return;
  body.innerHTML = html;
  viewer.style.display = 'block';
}
function closeImageViewer() { document.getElementById('imageViewerPopup').style.display = 'none'; }
function dataUrlToBlob(dataURL) {
  var parts = String(dataURL || '').split(',');
  var mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
  var binary = atob(parts[1] || '');
  var bytes = new Uint8Array(binary.length);
  for (var i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}
function hydrateEmbeddedVideoSources(root) {
  (root || document).querySelectorAll('video[data-spectral-video-src], video[src^="data:video/"]').forEach(function(video) {
    var dataURL = video.getAttribute('data-spectral-video-src') || video.getAttribute('src') || '';
    if (!dataURL || dataURL.indexOf('data:video/') !== 0) return;
    video.setAttribute('data-spectral-video-src', dataURL);
    video.src = URL.createObjectURL(dataUrlToBlob(dataURL));
    video.load();
  });
}
function showNoteEditPopup(event) {
  var target = event.currentTarget || event.target;
  var initialMsg = Base64.decode(target.getAttribute('data-message') || '');
  showTextPopup(function(text) {
    target.setAttribute('data-message', Base64.encode(text));
  }, 'Edit Note:', initialMsg);
}
function noteButtonClickHandler(event) {
  event.preventDefault();
  showNoteEditPopup(event);
}
document.addEventListener('DOMContentLoaded', function() {
  document.querySelectorAll('#editor .note-button').forEach(function(btn) {
    btn.addEventListener('click', noteButtonClickHandler);
  });
  document.querySelectorAll('#editor a[data-select-id], #editor area[data-select-id]').forEach(function(anchor) {
    anchor.addEventListener('click', function(event) {
      event.preventDefault();
      selectText(anchor.getAttribute('data-select-id'));
    });
  });
  document.querySelectorAll('#editor .image-button-reveal').forEach(function(btn) {
    btn.addEventListener('click', function() { showImageFromButton(btn); });
  });
  hydrateEmbeddedVideoSources(document.getElementById('editor'));
});
function selectLinkTargetRange(range, element) {
    const targetId = element.getAttribute('data-spectral-link-target');
    const label = targetId && element.closest('text');
    if (label) {
        const parts = Array.from(label.querySelectorAll('[data-spectral-link-target]'))
            .filter(part => part.getAttribute('data-spectral-link-target') === targetId);
        if (parts.length) {
            range.setStartBefore(parts[0]);
            range.setEndAfter(parts[parts.length - 1]);
            return;
        }
    }
    range.selectNode(element);
}
function selectText(containerid) {
  var element = document.getElementById(containerid);
  if (!element) return;
  var range = document.createRange();
  selectLinkTargetRange(range, element);
  window.getSelection().removeAllRanges();
  window.getSelection().addRange(range);
  element.scrollIntoView();
}
</script>`;
}

function textPopupHtml() {
    return `<div id="textPopup">
  <div id="popupTextAreaHeading">Note</div>
  <textarea id="popupTextarea"></textarea>
  <div>
    <button type="button" id="popupTextarea-read-aloud" title="Read the popup text aloud; click again to stop" aria-pressed="false" onclick="togglePopupSpeech('popupTextarea')">Read aloud</button>
    <button type="button" onclick="submitTextPopup()">OK</button>
    <button type="button" onclick="closeTextPopup()">Cancel</button>
  </div>
</div>`;
}

function imageViewerHtml() {
    return `<div id="imageViewerPopup">
  <div class="image-viewer-header"><button type="button" onclick="closeImageViewer()">Close</button></div>
  <div id="imageViewerBody"></div>
</div>`;
}

function escapeHtml(text) {
    return String(text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getNonce() {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let text = '';
    for (let i = 0; i < 32; i++) {
        text += alphabet.charAt(Math.floor(Math.random() * alphabet.length));
    }
    return text;
}

module.exports = { activate, deactivate, SpectralWebEditorProvider, buildSpectralHtmlDocument };
