(function () {
    const vscode = acquireVsCodeApi();
    const editor = document.getElementById('editor');
    const status = document.getElementById('status');
    const statusText = document.getElementById('statusText');
    const stateEl = document.getElementById('spectralweb-state');
    const openingPerf=stateEl?.dataset?.measureOpening==='true'&&globalThis.SpectralOpeningPerformance?
        SpectralOpeningPerformance.renderer(()=>globalThis.performance.now()):null;
    const initialState = JSON.parse(stateEl.textContent || '{}');
    openingPerf?.mark('stateParsed');
    const commandCatalog = createCommandCatalog(window, () => {
        const entries = new Map();
        // Functions live in this IIFE, rather than on window as in standalone.
        for (const name of initialState.editorFunctionNames || []) {
            try {
                const fn = eval(name);
                if (typeof fn === 'function') entries.set(name, { name, path: name, fn });
            } catch { /* Ignore declarations in other lexical scopes. */ }
        }
        for (const [name, fn] of Object.entries(getCommandAliases())) {
            if (!entries.has(name)) entries.set(name, { name, path: name, fn });
        }
        for (const [name, fn] of pluginCommands) entries.set(name, { name, path: name, fn });
        return entries;
    });

    let richRefreshGeneration = typeof initialState.refreshGeneration === 'string' ? initialState.refreshGeneration : null;
    let richRefreshComposing = false;
    const richDeferredActions=SpectralDeferredActions.create({generation:()=>richRefreshGeneration,epoch:()=>currentSipEpoch()});
    const deferredPickers=new Map();
    let pendingBrowserRecording=null;
    const recoveredRecordings=[];
    editor.addEventListener('compositionstart',()=>{richRefreshComposing=true;});
    editor.addEventListener('compositionend',()=>{richRefreshComposing=false;});
    let sendTimer = null;
    let savedEditorRange = null;
    let textPopup = null;
    let popupHeading = null;
    let popupTextarea = null;
    let textPopupOkButton = null;
    let textPopupCloseButton = null;
    let textPopupCallback = null;
    let activeNoteButton = null;
    let lastTargetId = null;
    let findReplaceDialog = null;
    let cursorInsertMode = false;
    let doubleClickWordBridge = null;
    let uuidPickMode = false;
    let uuidPickClipboardText = "";
    let uuidPickClipboardWriteChain = Promise.resolve();
    let cursors = [];
    let savedEditorRangeForAbbrev = null;
    let lineNumbersShown = false;
    let toolbarsVisible = false;
    let fixedSwatch = null;
    const resultsByColor = new Map();
    const highlightEmphasis = {};
    let highlightForeground = null;
    let undoStack = [];
    let redoStack = [];
    let imageViewerPopup = null;
    let imageViewerBody = null;
    let helpPopup = null;
    let pendingAudioRecording = null;
    let mediaRecorder = null;
    let audioChunks = [];
    let videoMediaRecorder = null;
    let videoChunks = [];
    let videoStream = null;
    let videoRecordingStartedAt = 0;
    let recordingPopup = null;
    let recordingStatus = null;
    let recordingStopButton = null;
    let svgPicker = null;
    let jsCommandPopup = null;
    let jsCommandInput = null;
    let searchResultsPopup = null;
    let searchResultsTitle = null;
    let searchResultsList = null;

    let diffNotesPopup = null;
    let diffNotesBody = null;
    let diffNotesGranularity = null;
    let diffNotesPickState = null;
    let diffContext = null;
    let suppressNextCommandKeyup = false;
    const jsCommandHistory = [];
    const pluginCommands = new Map();
    const pendingSvgFileReads = new Map();
    const pendingFileContentReads = new Map();
    const pendingPlantUmlRenders = new Map();
    const pendingCmdServerControls = new Map();
    const pendingDocumentSaves = new Map();
    let jsCommandHistoryIndex = -1;

    const richPersistenceElement=document.getElementById('rich-persistence-status');
    const richPersistence=initialState.richPersistenceFeedback===true&&richPersistenceElement&&globalThis.SpectralRichPersistence?
        SpectralRichPersistence(status=>{
            const labels={checking:'Checking rich save state…',clean:'Rich layer saved',dirty:'● Unsaved rich changes',review:'● Rich preview needs review / Save',
                'source-only':'Source open · rich companion not yet saved',saving:'Saving rich view…',unconfirmed:'● Rich save not confirmed; keep the draft open'};
            richPersistenceElement.hidden=false;richPersistenceElement.dataset.state=status;
            richPersistenceElement.textContent=labels[status]||labels.checking;
        }):null;
    const openingStatus=document.getElementById('spectral-opening-status');
    if(openingStatus)openingStatus.textContent='Opening and verifying rich source…';
    // For a newly opened, companion-absent source the host generates
    // literal escaped source+BR markup. Recheck the exact generator
    // before taking the plain-only fast path; arbitrary companion
    // markup still goes through all hydration/verification.
    // Only the explicit source-only transport may omit markup. Never ignore
    // existing serialized rich content even if a marker claims otherwise.
    const compactOpening=initialState.plainOpeningTransport==='source-v1'&&initialState.generatedPlainOpening===true&&
        typeof initialState.sourceText==='string'&&!Object.hasOwn(initialState,'initialEditorHtml');
    const openingMarkup=compactOpening?textToSpectralHtml(initialState.sourceText):(initialState.initialEditorHtml||'');
    const generatedPlain=compactOpening||(initialState.generatedPlainOpening===true&&
        typeof initialState.sourceText==='string'&&openingMarkup===textToSpectralHtml(initialState.sourceText));
    editor.innerHTML=openingMarkup;
    openingPerf?.mark('markupAssigned');
    let openingPlain=generatedPlain?projectGeneratedPlainOpening(editor):null;
    let openingPlainOnly=openingPlain!==null,openingMismatch=false;
    if(!openingPlainOnly){hydrateEditorControls(editor);hydrateEmbeddedVideoSources(editor);openingPlain=getPlainText();}
    setStatus(`${initialState.sourceFileName || 'source'} -> ${initialState.richLayerFileName || 'rich layer'}`);
    // This is the actual live DOM projection, not the expected source.
    // Reuse it in the immutable readiness snapshot; previously large
    // fresh opens traversed the complete source twice synchronously.
    if(typeof initialState.sourceText==='string'&&openingPlain!==cleanInvisibleChars(initialState.sourceText)){
        // Never trust metadata alone. Preserve stale rich data on host.
        openingMismatch=true;
        vscode.postMessage({type:'initialProjectionMismatch'});
        editor.innerHTML=textToSpectralHtml(initialState.sourceText);
        openingPlain=projectGeneratedPlainOpening(editor);openingPlainOnly=openingPlain!==null;
        if(!openingPlainOnly)openingPlain=getPlainText();
        setStatus('Stale rich markup detected; opened current source.');
    }

    openingPerf?.mark('projectionChecked');
    let sipEpoch=0;
    const sipObserver=new MutationObserver(records=>{if(records.length)sipEpoch++;});
    sipObserver.observe(editor,{subtree:true,childList:true,attributes:true,characterData:true});
    const openingRefreshGeneration=richRefreshGeneration;
    // Exact rendered HTML is still independently captured. The generated
    // plain-only tree contains no transients/media to clone or strip.
    let openingRefreshSnapshot=openingRefreshGeneration?{epoch:currentSipEpoch(),plainText:openingPlain,
        editorHtml:openingPlainOnly?editor.innerHTML:getEditorHtmlForSave()}:null;
    openingPerf?.mark('snapshotPrepared');
    if(openingStatus)openingStatus.hidden=true;
    if(openingRefreshSnapshot)richPersistence?.initialize({...openingRefreshSnapshot,generation:richRefreshGeneration},
        openingMismatch?'review':initialState.richPersistenceStatus||'checking');
    function projectGeneratedPlainOpening(root){
        // Independently verify the browser's actual flat text+BR tree.
        // No CSS selector walk, clone, layout read or second projection.
        // A surprising element/attributed BR falls back to generic proof.
        const parts=[];
        for(const child of root.childNodes){
            if(child.nodeType===Node.TEXT_NODE)parts.push(child.textContent);
            else if(child.nodeType===Node.ELEMENT_NODE&&child.tagName.toUpperCase()==='BR'&&child.attributes.length===0)parts.push('\n');
            else return null;
        }
        return cleanInvisibleChars(parts.join(''));
    }
    function announceRichViewReady(){
        if(openingRefreshSnapshot&&richRefreshGeneration===openingRefreshGeneration)
            vscode.postMessage({type:'richViewReady',generation:openingRefreshGeneration,snapshot:openingRefreshSnapshot});
    }
    announceRichViewReady();
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)announceRichViewReady();});
    window.addEventListener('focus',announceRichViewReady);

    document.querySelectorAll('[data-command]').forEach(button => {
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => {
            editor.focus();
            document.execCommand(button.dataset.command, false, null);
            const emphasis = { bold: ['fontWeight', 'bold'], italic: ['fontStyle', 'italic'], underline: ['textDecoration', 'underline'] }[button.dataset.command];
            const active = document.queryCommandState(button.dataset.command);
            button.setAttribute('aria-pressed', String(active));
            if (emphasis) highlightEmphasis[emphasis[0]] = active ? emphasis[1] : '';
            scheduleSend();
        });
    });

    document.querySelectorAll('[data-highlight]').forEach(button => {
        button.setAttribute('aria-pressed', 'false');
        button.title += ' (Ctrl+click to change color)';
        button.addEventListener('mousedown', event => event.preventDefault());
        button.addEventListener('click', event => {
            if (event.ctrlKey || event.metaKey) {
                const picker = document.createElement('input');
                picker.type = 'color';
                picker.hidden = true;
                picker.value = button.dataset.highlight;
                picker.oninput = () => {
                    button.dataset.highlight = picker.value;
                    button.style.backgroundColor = picker.value;
                    document.getElementById('searchBox' + button.dataset.colid).style.backgroundColor = picker.value;
                };
                picker.onchange = picker.oncancel = () => picker.remove();
                document.body.appendChild(picker);
                picker.click();
            } else if (highlightSelectionIfNeeded(button.dataset.highlight, button.dataset.colid)) {
                scheduleSend();
            } else {
                fixedSwatch?.setAttribute('aria-pressed', 'false');
                fixedSwatch = fixedSwatch === button ? null : button;
                fixedSwatch?.setAttribute('aria-pressed', 'true');
                editor.classList.toggle('brush-active', Boolean(fixedSwatch));
            }
        });
    });

    document.querySelectorAll('[data-remove-style]').forEach(button => {
        button.addEventListener('click', () => {
            editor.focus();
            removeInlineStyle(button.dataset.removeStyle);
            highlightEmphasis[button.dataset.removeStyle] = button.dataset.removeStyle === 'textDecoration' ? 'none' : 'normal';
            scheduleSend();
        });
    });

    document.querySelectorAll('[data-transform-case]').forEach(button => {
        button.addEventListener('click', () => {
            transformSelectedText(button.dataset.transformCase);
        });
    });

    document.querySelectorAll('[data-unported]').forEach(button => {
        button.addEventListener('click', () => {
            setStatus(`${button.dataset.unported} is visible for Spectral parity but is not ported yet.`);
        });
    });

    document.querySelectorAll('[data-search-colid]').forEach(input => {
        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter') {
                return;
            }
            event.preventDefault();
            const value=input.value,colid=Number(input.dataset.searchColid);
            void runEditorSearchBox(value,colid,()=>input.value===value&&Number(input.dataset.searchColid)===colid);

        });
    });

    document.getElementById('editorBgColor').addEventListener('input', event => {
        editor.style.backgroundColor = event.target.value;
        scheduleSend();
    });

    document.getElementById('fontChooser').addEventListener('change', event => {
        if (event.target.value !== 'No Selection') {
            editor.focus();
            if (!applyStyleToSvgSelectionIfNeeded({ fontFamily: event.target.value })) {
                document.execCommand('fontName', false, event.target.value);
            }
            scheduleSend();
        }
    });

    document.getElementById('sizeChooser').addEventListener('change', event => {
        if (event.target.value !== '0') {
            editor.focus();
            if (!applyStyleToSvgSelectionIfNeeded({ fontSize: fontSizeFromChooserValue(event.target.value) })) {
                document.execCommand('fontSize', false, event.target.value);
            }
            scheduleSend();
        }
    });

    document.getElementById('colorChooser').addEventListener('input', event => {
        editor.focus();
        highlightForeground = event.target.value;
        document.execCommand('foreColor', false, event.target.value);
        scheduleSend();
    });

    document.getElementById('editableToggle').addEventListener('change', event => {
        editor.contentEditable = event.target.checked ? 'true' : 'false';
        editor.style.backgroundColor = event.target.checked ? document.getElementById('editorBgColor').value : 'var(--spectral-background)';
        setStatus(event.target.checked ? 'Editor is editable.' : 'Editor is read-only.');
    });

    document.getElementById('wrapToggle').addEventListener('change', event => {
        editor.style.whiteSpace = event.target.checked ? 'pre-wrap' : 'pre';
        editor.style.overflowX = event.target.checked ? 'hidden' : 'auto';
        setStatus(event.target.checked ? 'Line wrap enabled.' : 'Line wrap disabled.');
    });

    document.getElementById('set-default-font').addEventListener('click', () => {
        const font = document.getElementById('fontChooser').value;
        const size = document.getElementById('sizeChooser').value;
        if (font === 'No Selection' && size === '0') {
            setStatus('Choose a font or size, then click DF.');
            return;
        }

        if (font !== 'No Selection') {
            editor.style.fontFamily = font;
        }
        if (size !== '0') {
            editor.style.fontSize = fontSizeFromChooserValue(size);
        }
        setStatus('Default editor font updated.');
    });

    document.getElementById('first-half-bold').addEventListener('click', () => {
        firstHalfBoldWords(editor);
        setStatus('Bolded the first half of longer words.');
        scheduleSend();
    });

    document.getElementById('second-half-bold').addEventListener('click', () => {
        secondHalfBoldWords(editor);
        setStatus('Bolded the second half of longer words.');
        scheduleSend();
    });

    for (const id of ['set-target', 'link-target', 'external-link']) {
        document.getElementById(id).addEventListener('mousedown', event => event.preventDefault());
    }

    document.getElementById('set-target').addEventListener('click', () => {
        target();
    });

    document.getElementById('link-target').addEventListener('click', () => {
        link();
    });

    document.getElementById('external-link').addEventListener('click', () => {
        xlink();
    });

    document.getElementById('clear-highlights').addEventListener('click', () => {
        clearAllHighlight();
    });

    document.getElementById('clear-formatting').addEventListener('click', () => {
        clearFormattingInSelection();
    });

    document.getElementById('iconize-images').addEventListener('click', () => {
        replaceImagesInSelectionWithButtons();
    });

    document.getElementById('scale-images').addEventListener('click', () => {
        showImageScalingPopup();
    });

    document.getElementById('insert-svg-file').addEventListener('click', () => {
        insertSvg();
    });

    document.getElementById('insert-media-file').addEventListener('click', () => {
        insertMediaFileAtSavedRange();
    });
    document.getElementById('insert-audio-recording').addEventListener('click', insertAudioRecording);
    document.getElementById('insert-recovered-recording')?.addEventListener('click',insertRecoveredRecording);

    document.getElementById('copy-editor').addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(editor.innerHTML);
            setStatus(`Copied editor HTML (${editor.innerHTML.length} chars).`);
        } catch (error) {
            setStatus(`Clipboard copy failed: ${error.message}`);
        }
    });

    async function copySelectionOuterHtmlToClipboard() {
        const range = getCurrentEditorSelectionRange();
        if (!range) {
            setStatus('F6 copy: no editor selection.');
            return '';
        }

        const container = document.createElement('div');
        container.appendChild(range.cloneContents());
        const html = container.innerHTML;
        if (!html) {
            setStatus('F6 copy: selected editor content has no HTML.');
            return '';
        }

        try {
            await navigator.clipboard.writeText(html);
            setStatus(`F6 copy: selected HTML source copied (${html.length} chars).`);
            return html;
        } catch (error) {
            setStatus(`F6 copy failed: ${error.message}`);
            return '';
        }
    }

    document.getElementById('insert-html').addEventListener('click', () => {
        insertOrConvertHtml();
    });

    document.getElementById('render-markdown').addEventListener('click', () => {
        renderMarkdown();
    });

    document.getElementById('copy-markdown').addEventListener('click', () => {
        copyMarkdownToClipboard();
    });

    document.getElementById('js-command').addEventListener('click', () => {
        saveEditorRange();
        showJsCommandPopup();
    });

    document.getElementById('speak-selection').addEventListener('click', () => {
        speakSelection();
    });

    document.getElementById('stop-speaking').addEventListener('click', () => {
        stopSpeaking();
    });

    document.getElementById('word-count-selection').addEventListener('click', () => {
        wordCountSelection();
    });

    document.getElementById('increment-integers').addEventListener('click', () => {
        showIncrementIntegersPopup();
    });

    document.getElementById('reflow-selection').addEventListener('click', () => {
        showReflowPopup();
    });

    document.getElementById('explain-selection').addEventListener('click', () => {
        insertAbbrevAroundSelection();
    });

    document.getElementById('reverse-lines').addEventListener('click', () => {
        reverseLines();
    });

    document.getElementById('find-replace').addEventListener('click', () => {
        showFindReplaceDialog();
    });

    document.getElementById('toggleCursorModeBtn').addEventListener('click', () => {
        toggleCursorInsertMode();
    });

    document.getElementById('toggleCursorModeBtn').addEventListener('contextmenu', event => {
        event.preventDefault();
        cursorsAtSelectionLineEnds();
    });

    document.getElementById('clear-cursors').addEventListener('click', () => {
        if (getNonCollapsedEditorSelectionRange()) removeCursorsInSelection();
        else clearAllCursors();
    });

    document.getElementById('enumerate-cursors').addEventListener('click', () => {
        enumerateCursors();
    });

    document.getElementById('alignWithCursorsBtn').addEventListener('click', () => {
        alignWithCursors();
    });

    document.getElementById('alignWithCursorsBtn').addEventListener('contextmenu', event => {
        event.preventDefault();
        alignWithCursorsFromLeft();
    });

    document.getElementById('sanitize-html').addEventListener('click', () => {
        sanitizeHtml();
    });

    document.getElementById('multi-regex-highlight').addEventListener('click', () => {
        showMultiRegexHighlightPopup();
    });

    document.getElementById('help-button').addEventListener('click', () => {
        showHelpPopup();
    });

    document.getElementById('insert-note').addEventListener('click', () => {
        editor.focus();
        saveEditorRange();
        showNoteInputPopup();
    });

    document.getElementById('insert-attachment').addEventListener('click', () => {
        editor.focus();
        insertDownloadLinkAtSavedRange();
    });

    editor.addEventListener('click', handleUuidPickClick, true);
    editor.addEventListener('click', handleSvgTextEditClick, true);
    function handlePassiveTypedLinkClick(event) {
        const button=event.target?.closest?.('button.spectral-typed-link');
        if(!button||!editor.contains(button))return false;
        // Reserved carriers must never fall through to authored handlers,
        // including malformed/synthetic clicks. A prior picker can consume
        // the gesture, but cannot authorize reference navigation.
        const consumed=event.defaultPrevented;
        event.preventDefault();event.stopImmediatePropagation?.();
        if(consumed||event.isTrusted!==true||(event.button!==undefined&&event.button!==0)||
            event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return true;
        if(typeof SIPTypedLink==='undefined'){setStatus('Passive reference support unavailable.');return true;}
        const detail=SIPTypedLink.inspectLocalLink(editor,button);
        if(detail.status!=='verified'){
            const messages={
                invalid:'This is not a verified canonical passive reference.',
                'ambiguous-reference':'Reference identity is ambiguous (possibly copied). No target opened. Preserve the original and recreate any intended copy with a new reference.',
                'reserved-target':'The reference points to itself or the reserved editor root.',
                'missing-target':'Referenced editor ID is absent from this document.',
                'ambiguous-target':'Referenced editor ID is duplicated; no target opened.'
            };
            setStatus(messages[detail.status]||'Unverified passive reference.');return true;
        }
        const p=detail.reference;
        if(p.target.kind==='editor-id'){detail.target.scrollIntoView({block:'center'});return true;}
        vscode.postMessage({type:'openPassiveTypedLink',id:p.id,raw:p.html,generation:richRefreshGeneration,epoch:currentSipEpoch()});
        return true;
    }
    editor.addEventListener('click', handlePassiveTypedLinkClick,true);
    editor.addEventListener('input', scheduleSend);
    editor.addEventListener('copy', handleEditorCopy);
    editor.addEventListener('paste', handleEditorPaste);
    document.getElementById('import-files').addEventListener('click', importFiles);
    document.getElementById('export-copy').addEventListener('click', exportHtmlCopy);
    editor.addEventListener('keyup', saveEditorRange);
    editor.addEventListener('keydown', saveEditorRange);
    editor.addEventListener('click', saveEditorRange);
    editor.addEventListener('click', insertCursorOnMouseDown);
    editor.addEventListener('mouseup', saveEditorRange);
    editor.addEventListener('mouseup', () => {
        if (fixedSwatch && highlightSelectionIfNeeded(fixedSwatch.dataset.highlight, fixedSwatch.dataset.colid)) scheduleSend();
    });
    editor.addEventListener('focus', saveEditorRange);
    editor.addEventListener('dblclick', handleEditorDoubleClick);
    // Local operator explicitly enables these timings. The read-only
    // popup can be copied manually; no automatic transmission or source
    // metadata collection. Default off for ordinary editing.
    document.getElementById('local-perf-toggle')?.addEventListener('click',event=>{
        const meter=globalThis.SpectralLocalPerformance;
        if(!meter)return setStatus('Local performance diagnostics unavailable.');
        if(meter.isEnabled())meter.stop();else meter.start();
        const enabled=meter.isEnabled(),button=event.currentTarget;
        button.setAttribute('aria-pressed',String(enabled));
        button.textContent=enabled?'Stop performance diagnostics':'Start performance diagnostics';
        setStatus(enabled?'Local performance timing enabled. No code, search text or file identity recorded.':'Local performance timing stopped. Show the report to inspect the collected counters.');
    });
    document.getElementById('local-perf-report')?.addEventListener('click',()=>{
        const meter=globalThis.SpectralLocalPerformance;
        if(!meter)return setStatus('Local performance diagnostics unavailable.');
        if(textPopup&&textPopup.style.display!=='none'&&typeof textPopupCallback==='function')return setStatus('Finish or cancel the current note/text edit before opening performance diagnostics.');
        showTextPopup(JSON.stringify(meter.report(),null,2),'Local performance report (no source, query or file identity)');
    });

    document.addEventListener('keydown', event => {
        if ((event.ctrlKey || event.metaKey) && event.altKey && event.shiftKey && event.key.toLowerCase()==='r') {
            event.preventDefault();
            event.stopPropagation();
            if(!event.repeat){
                announceRichViewReady();
                vscode.postMessage({type:'refreshRichView',generation:richRefreshGeneration});
            }
        } else if (event.key === 'Escape' && diffNotesPickState) {
            event.preventDefault();
            cancelDiffNotesMode('diffnotes: note selection cancelled.');
        } else if (event.key === 'F8' || (uuidPickMode && event.key === 'Escape')) {
            event.preventDefault();
            if (uuidPickMode) cancelUuidPickMode();
            else startUuidPickMode();
        } else if (event.key === 'F9') {
            event.preventDefault();
            editNearestImageAnnotation();
        } else if (event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'h') {
            event.preventDefault();
            showHelpPopup();
        } else if (event.key === 'F6') {
            event.preventDefault();
            copySelectionOuterHtmlToClipboard();
        } else if (event.key === 'F7') {
            event.preventDefault();
            diffnotes();
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
            event.preventDefault();
            if(textPopup&&textPopup.style.display==='block'&&typeof textPopupCallback==='function'){
                setStatus('Finish or cancel the note/text edit before saving the rich view.');return;
            }
            window.clearTimeout(sendTimer);
            const snapshot={type:'saveAll',intent:'rich-commit',generation:richRefreshGeneration,
                sipEpoch:currentSipEpoch(),plainText:getPlainText(),editorHtml:getEditorHtmlForSave()};
            richPersistence?.beginSave(snapshot);
            vscode.postMessage(snapshot);
        } else if (event.ctrlKey && event.altKey && event.key === 'K') {
            event.preventDefault();
            keepHighlightLines();
        } else if (event.ctrlKey && event.altKey && event.key === 'D') {
            event.preventDefault();
            deleteHighlightLines();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'k') {
            event.preventDefault();
            keepCursorLines();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'd') {
            event.preventDefault();
            deleteCursorLines();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'b') {
            event.preventDefault();
            goToOuterBraceStart();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'm') {
            event.preventDefault();
            saveEditorRange();
            matchAndHighlightBrackets();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'c') {
            event.preventDefault();
            clearAllHighlight();
        } else if (event.ctrlKey && event.altKey && event.key === '1') {
            event.preventDefault();
            insertAbbrevAroundSelection();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'n') {
            event.preventDefault();
            toggleLineNumbers();
        } else if (event.ctrlKey && event.altKey && event.key === '/') {
            event.preventDefault();
            showMultiRegexHighlightPopup();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'q') {
            event.preventDefault();
            insertDownloadLinkAtSavedRange();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'r') {
            event.preventDefault();
            speakSelection();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'l') {
            event.preventDefault();
            startVideoRecording();
        } else if (event.ctrlKey && event.altKey && event.key === 's') {
            event.preventDefault();
            exportHtmlCopy();
        } else if (event.ctrlKey && event.altKey && event.key === 'S') {
            event.preventDefault();
            saveSnapshot();
        } else if (event.ctrlKey && event.altKey && event.key === 'p') {
            event.preventDefault();
            showImageScalingPopup();
        } else if (event.ctrlKey && event.altKey && event.key === 'P') {
            event.preventDefault();
            replaceImagesInSelectionWithButtons();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'z') {
            event.preventDefault();
            undoSnapshot();
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'y') {
            event.preventDefault();
            redoSnapshot();
        } else if (event.ctrlKey && event.altKey && event.key === 'V') {
            event.preventDefault();
            if (cursors.length > 0) {
                pasteClipboardHtmlAtCursors();
            } else {
                pasteSegmentsAcrossLines('end');
            }
        } else if (event.ctrlKey && event.altKey && event.key.toLowerCase() === 'v') {
            event.preventDefault();
            if (cursors.length > 0) {
                pasteClipboardHtmlAtCursors();
            } else {
                pasteSegmentsAcrossLines('start');
            }
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'm') {
            event.preventDefault();
            saveEditorRange();
            showNoteInputPopup();
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'q') {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            suppressNextCommandKeyup = true;
            showJsCommandPopup();
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'l') {
            event.preventDefault();
            if (!event.repeat) insertAudioRecording();
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'i') {
            event.preventDefault();
            insertOrConvertHtml();
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'b') {
            event.preventDefault();
            toggleTools();
        } else if ((event.ctrlKey || event.metaKey) && !event.altKey && /^[1-7]$/.test(event.key)) {
            event.preventDefault();
            sendSelectionToSearchBox(event.key);
        } else if (cursors.length === 0 && event.key === 'Enter' && event.target.closest('#editor') && editor.innerHTML !== '') {
            event.preventDefault();
            smartReturnPress();
        } else if (cursors.length === 0 && (event.key === '{' || event.key === '}') && event.target.closest('#editor')) {
            if (handleBraceKey(event.key)) {
                event.preventDefault();
            }
        } else if (cursors.length === 0 && event.key === 'Tab' && event.target.closest('#editor')) {
            event.preventDefault();
            indentSelectedLines(!event.shiftKey);
        } else if (cursors.length > 0 && !event.ctrlKey && !event.metaKey && event.target.closest('#editor')) {
            handleCursorKeydown(event);
        }
    }, true);

    document.addEventListener('keyup', event => {
        if (suppressNextCommandKeyup && event.key.toLowerCase() === 'q') {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
            suppressNextCommandKeyup = false;
        }
    }, true);

    window.addEventListener('message', event => {
        const message = event.data;
        if (!message || typeof message.type !== 'string') {
            return;
        }
        if (message.type === 'richViewReadyAccepted' && message.generation===openingRefreshGeneration) {
            openingRefreshSnapshot=null; // do not repeatedly send a large rich DOM on focus
        } else if(message.type==='richViewReadyRequest' && message.generation===richRefreshGeneration) {
            announceRichViewReady();
        } else if(message.type==='richPersistenceResult'){
            if(richPersistence&&message.external===true&&message.status==='saved'&&message.generation===richRefreshGeneration&&message.sipEpoch===currentSipEpoch()){
                const snapshot=captureSipSnapshot();
                if(snapshot.epoch===message.sipEpoch)richPersistence.initialize({...snapshot,generation:richRefreshGeneration},'clean');
            }else richPersistence?.result(message,richRefreshGeneration,currentSipEpoch());
        } else if (message.type === 'externalTextChanged') {
            richPersistence?.review();
            setStatus('Plain source changed outside rich editor; save source to attempt safe reconciliation. Rich edits are preserved.');
        } else if (message.type === 'richVersionAdopted' && message.generation===richRefreshGeneration) {
            setStatus('Rich version adopted in source buffer. Review and save from rich editor when ready.');
        } else if (message.type === 'combinedVersionAdopted' && message.generation===richRefreshGeneration) {
            setStatus('Combined version adopted in unsaved source and rich preview. Review and save explicitly when ready.');
        } else if (message.type === 'literalSourceAdopted' && message.generation===richRefreshGeneration) {
            setStatus('Literal source inserted in unsaved source and rich preview. Review and save explicitly when ready.');
        } else if (message.type === 'insertAudioRecording') {
            insertAudioRecording();
        } else if (message.type === 'audioRecordingResult') {
            finishAudioRecording(message);
        } else if (message.type === 'recordingRecoveryResult') {
            handleRecordingRecoveryResult(message);
        } else if (message.type === 'svgFileReadResult') {
            handleSvgFileReadResult(message);
        } else if (message.type === 'fileContentReadResult') {
            handleFileContentReadResult(message);
        } else if (message.type === 'plantUmlSvgResult') {
            handlePlantUmlSvgResult(message);
        } else if (message.type === 'cmdServerControlResult') {
            handleCmdServerControlResult(message);
        } else if (message.type === 'richRefreshApply' || message.type === 'richRefreshProbe') {
            handleRichRefreshApply(message);
        } else if (message.type === 'sipSnapshot') {
            handleSipSnapshot(message);
        } else if (message.type === 'sipInsertNotes') {
            handleSipInsertNotes(message);
        } else if (message.type === 'cmdServerCommand') {
            executeCmdServerCommand(message);
        } else if (message.type === 'saveAllResult') {
            const pending = pendingDocumentSaves.get(message.requestId);
            if (!pending) return;
            pendingDocumentSaves.delete(message.requestId);
            window.clearTimeout(pending.timeout);
            if (message.ok) pending.resolve(message.result);
            else pending.reject(new Error(message.error || 'Document save failed.'));
        }
    });

    // Hydrating a saved view is not a user edit. Do not send a synthetic
    // changed message at startup, which would mark harmless DOM normalization dirty.
    function scheduleSend() {
        if(typeof richPersistence!=='undefined')richPersistence?.edited();
        window.clearTimeout(sendTimer);
        sendTimer = window.setTimeout(sendChangeNow, 300);
    }

    const darkModeButton = document.getElementById('toggle-dark-mode');
    darkModeButton.addEventListener('click', () => {
        darken(!document.documentElement.classList.contains('spectral-dark'));
    });

    function darken(enabled = true) {
        const active = document.documentElement.classList.toggle('spectral-dark', Boolean(enabled));
        darkModeButton.setAttribute('aria-pressed', String(active));
    }

    function toggleTools() {
        toolbarsVisible = !toolbarsVisible;
        document.getElementById('top_toolbars').style.display = toolbarsVisible ? '' : 'none';
        setStatus(toolbarsVisible ? 'Toolbars shown.' : 'Toolbars hidden.');
    }

    function showJsCommandPopup() {
        ensureJsCommandPopup();
        jsCommandInput.value = '';
        jsCommandHistoryIndex = jsCommandHistory.length;
        jsCommandPopup.style.display = 'flex';
        focusJsCommandInput();
    }

    function focusJsCommandInput() {
        if (!jsCommandInput) {
            return;
        }
        jsCommandInput.focus({ preventScroll: true });
        jsCommandInput.select();
        window.requestAnimationFrame(() => {
            jsCommandInput.focus({ preventScroll: true });
            jsCommandInput.select();
        });
        window.setTimeout(() => {
            jsCommandInput.focus({ preventScroll: true });
            jsCommandInput.select();
        }, 0);
    }

    function hideJsCommandPopup() {
        ensureJsCommandPopup();
        jsCommandPopup.style.display = 'none';
    }

    function ensureJsCommandPopup() {
        if (jsCommandPopup) {
            return;
        }
        jsCommandPopup = document.createElement('div');
        jsCommandPopup.className = 'js-command-popup';

        const label = document.createElement('label');
        label.htmlFor = 'jsCommandInput';
        label.textContent = 'Cmd';

        jsCommandInput = document.createElement('input');
        jsCommandInput.id = 'jsCommandInput';
        jsCommandInput.type = 'text';
        jsCommandInput.autocomplete = 'off';
        jsCommandInput.spellcheck = false;
        jsCommandInput.addEventListener('keydown', handleJsCommandKeydown);

        jsCommandPopup.appendChild(label);
        jsCommandPopup.appendChild(jsCommandInput);
        document.body.appendChild(jsCommandPopup);
    }

    function handleJsCommandKeydown(event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            runJsCommand(jsCommandInput.value);
        } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            if (jsCommandHistoryIndex > 0) {
                jsCommandHistoryIndex -= 1;
                jsCommandInput.value = jsCommandHistory[jsCommandHistoryIndex];
            }
        } else if (event.key === 'ArrowDown') {
            event.preventDefault();
            if (jsCommandHistoryIndex < jsCommandHistory.length - 1) {
                jsCommandHistoryIndex += 1;
                jsCommandInput.value = jsCommandHistory[jsCommandHistoryIndex];
            } else {
                jsCommandHistoryIndex = jsCommandHistory.length;
                jsCommandInput.value = '';
            }
        } else if (event.key === 'Escape') {
            event.preventDefault();
            jsCommandInput.value = '';
            jsCommandInput.focus();
        }
    }

    function createCommandCatalog(root, getApplicationEntries) {
        function collect(maxDepth = 1, withApplication = true) {
            const entries = new Map();
            const seen = new Set();
            function walk(object, prefix, depth) {
                if (!object || seen.has(object) || depth > maxDepth) return;
                seen.add(object);
                let keys;
                try { keys = Object.getOwnPropertyNames(object); } catch { return; }
                for (const key of keys) {
                    if (['arguments', 'caller', '__cmdBaselineSnapshot__'].includes(key)) continue;
                    let value;
                    try { value = object[key]; } catch { continue; }
                    const path = prefix ? `${prefix}.${key}` : key;
                    if (typeof value === 'function') entries.set(path, { name: key, path, fn: value });
                    else if (value && typeof value === 'object' && depth < maxDepth
                        && !['Math', 'JSON', 'Intl', 'Atomics', 'Reflect'].includes(key)) walk(value, path, depth + 1);
                }
            }
            walk(root, '', 0);
            if (withApplication) {
                for (const [path, entry] of getApplicationEntries()) entries.set(path, entry);
            }
            return entries;
        }
        let baseline = new Set(collect(1, false).keys());
        return {
            resetCommandBaseline(maxDepth = 1) {
                baseline = new Set(collect(maxDepth).keys());
                return baseline.size;
            },
            commands(substring = '', { includeBuiltIns = true, maxDepth = 1, format = 'names' } = {}) {
                const needle = String(substring).toLowerCase();
                const results = [];
                for (const [path, entry] of collect(maxDepth)) {
                    if (['commands', 'resetCommandBaseline'].includes(path)) continue;
                    if (!entry.name.toLowerCase().includes(needle) && !path.toLowerCase().includes(needle)) continue;
                    const isBuiltIn = baseline.has(path);
                    if (!includeBuiltIns && isBuiltIn) continue;
                    const source = isBuiltIn ? 'built-in' : 'added';
                    results.push(format === 'entries' ? { ...entry, source }
                        : format === 'tagged' ? `${path} [${source}]` : path);
                }
                return results.sort((a, b) => (typeof a === 'string' ? a : a.path)
                    .localeCompare(typeof b === 'string' ? b : b.path));
            }
        };
    }

    function commands(substring = '', options = {}) {
        return commandCatalog.commands(substring, options);
    }

    function resetCommandBaseline(maxDepth = 1) {
        return commandCatalog.resetCommandBaseline(maxDepth);
    }

    function snippetToGetGithubDiffContent() {
        return 'copy(document.getElementById("diff-content-parent").outerHTML)';
    }

    async function runJsCommand(rawCommand) {
        const command = String(rawCommand || '').trim();
        if (!command) {
            jsCommandInput.focus();
            return;
        }
        jsCommandHistory.push(command);
        jsCommandHistoryIndex = jsCommandHistory.length;

        try {
            const result = await evaluateJsCommand(command);
            setStatus(result === undefined ? `JS Cmd ran: ${command}` : `JS Cmd result: ${String(result)}`);
            scheduleSend();
            jsCommandInput.value = '';
            jsCommandInput.focus();
        } catch (error) {
            setStatus(`JS Cmd error: ${error.message}`);
            console.error('[JS Cmd Error]', error);
        }
    }

    function hideCmd() {
        hideJsCommandPopup();
        return '';
    }

    function scrollEditorToEdge(edge) {
        if (edge === 'bottom') {
            const marker = document.createElement('span');
            marker.style.cssText = 'display:inline-block;width:1px;height:1px;overflow:hidden;';
            marker.setAttribute('data-spectral-scroll-marker', 'true');
            editor.appendChild(marker);
            editor.scrollTop = editor.scrollHeight;
            marker.scrollIntoView({ block: 'end', inline: 'nearest', behavior: 'auto' });
            marker.remove();
            editor.scrollTop = editor.scrollHeight;
            setStatus('Scrolled to editor bottom.');
            return '';
        }

        editor.scrollTop = 0;
        editor.scrollIntoView({ block: 'start', inline: 'nearest', behavior: 'auto' });
        const scroller = document.scrollingElement || document.documentElement;
        if (scroller) scroller.scrollTop = Math.min(scroller.scrollTop, editor.offsetTop);
        setStatus('Scrolled to editor top.');
        return '';
    }

    function placeCursorAtEnd() {
        editor.focus();
        window.getSelection().collapse(editor, editor.childNodes.length);
        saveEditorRange();
    }

    function scrollToBottom() {
        return scrollEditorToEdge('bottom');
    }

    function scrollToTop() {
        return scrollEditorToEdge('top');
    }

    function getCommandAliases() {
        return {
            uc: () => transformSelectedText('upper'),
            lc: () => transformSelectedText('lower'),
            tc: () => transformSelectedText('title'),
            camel: () => transformSelectedText('camel'),
            snake: () => transformSelectedText('snake'),
            kebab: () => transformSelectedText('kebab'),
            wc: () => wordCountSelection(),
            clear: () => clearAllHighlight(),
            clearhl: () => clearAllHighlight(),
            title: () => transformSelectedText('title'),
            save: saveSnapshot,
            undo: undoSnapshot,
            redo: redoSnapshot,
            help: showHelpPopup,
            keeplines: keepCursorLines,
            dellines: deleteCursorLines,
            keeplinesWithHighlights: keepHighlightLines,
            dellinesWithHighlights: deleteHighlightLines,
            instrclean: cleanInstrumentation,
            mdrender: () => renderMarkdown(),
            tomd: () => copyMarkdownToClipboard(),
            reflow: () => showReflowPopup(),
            insertmedia: () => insertMediaFileAtSavedRange(),
            media: () => insertMediaFileAtSavedRange(),
            insertSvg: () => insertSvg(),
            getIndex: () => getIndex(),
            cmdhelp: () => cmdhelp(),
            hideCmd: () => hideCmd(),
            yy: () => yankLinesFromCaret(1),
            dd: () => deleteYankLinesFromCaret(1),
            py: () => pasteClipboardAfterCurrentLine(),
            yp: () => yankPasteCurrentLine(1),
            sub: () => showSubstitutePopup(),
            replace: () => showSubstitutePopup(),
            hl: () => showHighlightPopup(),
            delete_empty_lines: () => delete_empty_lines(),
            deleteEmptyLines: () => deleteEmptyLines(),
            normalizeEditorDom: () => normalizeEditorDom(),
            copySelectionOuterHtmlToClipboard: () => copySelectionOuterHtmlToClipboard(),
            scrollToBottom: () => scrollToBottom(),
            scrollToTop: () => scrollToTop(),
            block_color: () => block_color(),
            nested_block_color: () => nested_block_color()
        };
    }

    async function evaluateJsCommand(command, { remote = false } = {}) {
        const normalizedCommand = command.replace(/\(\s*\)$/, '');
        const lineShortcut = parseLineCommand(command);
        if (lineShortcut) {
            if (lineShortcut.name === 'yy') return yankLinesFromCaret(lineShortcut.count);
            if (lineShortcut.name === 'dd') return deleteYankLinesFromCaret(lineShortcut.count);
            if (lineShortcut.name === 'py') return pasteClipboardAfterCurrentLine();
            if (lineShortcut.name === 'yp') return yankPasteCurrentLine(lineShortcut.count);
        }

        const aliases = getCommandAliases();
        if (remote) aliases.save = saveDocument;
        if (Object.prototype.hasOwnProperty.call(aliases, normalizedCommand)) {
            return aliases[normalizedCommand]();
        }
        if (pluginCommands.has(normalizedCommand)) {
            return runPluginCommand(normalizedCommand);
        }
        // The evaluator also accepts compound expressions, e.g. save(); uc().
        const { uc, lc, tc, title, wc, camel, snake, kebab, save, undo, redo, help,
            keeplines, dellines, keeplinesWithHighlights, dellinesWithHighlights,
            instrclean, mdrender, tomd, clearhl } = aliases;

        let toEval = command;
        if (!/[()=]/.test(toEval)) {
            toEval += '()';
        }
        if (/\bawait\b/.test(toEval)) {
            let asyncCommand;
            try { asyncCommand = eval(`(async () => (${toEval}))`); }
            catch (error) {
                if (!(error instanceof SyntaxError)) throw error;
                asyncCommand = eval(`(async () => { ${toEval} })`);
            }
            return asyncCommand();
        }
        return eval(toEval);
    }

    function parseLineCommand(command) {
        const text = String(command || '').trim();
        let match = text.match(/^(\d+)([yd])$/);
        if (match) {
            return { name: match[2] === 'y' ? 'yy' : 'dd', count: Number.parseInt(match[1], 10) || 1 };
        }
        match = text.match(/^(yy|dd|py|yp)(?:\(\s*(\d*)\s*\))?$/);
        if (!match) {
            return null;
        }
        return { name: match[1], count: Number.parseInt(match[2], 10) || 1 };
    }

    function registerPluginCommand(name, fn) {
        const commandName = String(name || '').trim();
        if (!commandName || typeof fn !== 'function') {
            throw new Error('Spectral.registerCommand(name, fn) requires a command name and function.');
        }
        pluginCommands.set(commandName, fn);
        return commandName;
    }

    function runPluginCommand(name, ...args) {
        const commandName = String(name || '').trim();
        const fn = pluginCommands.get(commandName);
        if (!fn) {
            throw new Error(`Unknown plugin command: ${commandName}`);
        }
        return fn(...args);
    }

    function addPluginToolbarButton(label, handler, options = {}) {
        if (typeof handler !== 'function') {
            throw new Error('Spectral.addToolbarButton(label, handler) requires a handler function.');
        }
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = String(label || 'Plugin');
        if (options.id) {
            button.id = String(options.id);
        }
        if (options.title) {
            button.title = String(options.title);
        }
        button.addEventListener('click', () => {
            try {
                const result = handler();
                if (result !== undefined) {
                    setStatus(String(result));
                }
                scheduleSend();
            } catch (error) {
                setStatus(`Plugin button error: ${error.message}`);
                console.error('[Spectral Plugin Button Error]', error);
            }
        });

        const toolbar = document.getElementById('spectral-plugin-toolbar')
            || document.querySelector('#top_toolbars .toolbar');
        if (!toolbar) {
            throw new Error('Plugin toolbar target not found.');
        }
        toolbar.appendChild(button);
        return button;
    }

    function saveSnapshot() {
        undoStack.push({
            html: getEditorHtmlForSave(),
            selection: savedEditorRange ? savedEditorRange.cloneRange() : null
        });
        redoStack = [];
        setStatus(`Snapshot saved. undo=${undoStack.length} redo=${redoStack.length}`);
    }

    function undoSnapshot() {
        if (!undoStack.length) {
            setStatus('No snapshot available to undo.');
            return;
        }
        redoStack.push({
            html: getEditorHtmlForSave(),
            selection: savedEditorRange ? savedEditorRange.cloneRange() : null
        });
        restoreSnapshot(undoStack.pop(), 'Snapshot undo restored.');
    }

    function redoSnapshot() {
        if (!redoStack.length) {
            setStatus('No snapshot available to redo.');
            return;
        }
        undoStack.push({
            html: getEditorHtmlForSave(),
            selection: savedEditorRange ? savedEditorRange.cloneRange() : null
        });
        restoreSnapshot(redoStack.pop(), 'Snapshot redo restored.');
    }

    function restoreSnapshot(snapshot, message) {
        if (!snapshot) {
            return;
        }
        clearAllCursors(false);
        lineNumbersShown = false;
        editor.innerHTML = snapshot.html || '';
        hydrateEditorControls(editor);
        if (snapshot.selection && editor.contains(snapshot.selection.commonAncestorContainer)) {
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(snapshot.selection);
            savedEditorRange = snapshot.selection.cloneRange();
        } else {
            savedEditorRange = null;
        }
        setStatus(`${message} undo=${undoStack.length} redo=${redoStack.length}`);
        scheduleSend();
    }

    function sendChangeNow() {
        const meter=globalThis.SpectralLocalPerformance,ticket=meter?.begin('rich-change-serialization');
        try{
            window.clearTimeout(sendTimer);
            const snapshot={type:'changed',generation:richRefreshGeneration,sipEpoch:currentSipEpoch(),
                plainText:getPlainText(),editorHtml:getEditorHtmlForSave()};
            if(typeof richPersistence!=='undefined')richPersistence?.observed(snapshot);
            vscode.postMessage(snapshot);
        }finally{meter?.finish(ticket);}
    }

    // Fixed-purpose SIP bridge: never calls the legacy evaluator or
    // general HTML insertion. The host independently verifies exact raw
    // markup, authoritative source/version and the returned note IDs.
    function currentSipEpoch() {
        if (sipObserver.takeRecords().length) sipEpoch++;
        return sipEpoch;
    }

    function captureSipSnapshot() {
        const epoch = currentSipEpoch();
        return { epoch, plainText: getPlainText(), editorHtml: getEditorHtmlForSave() };
    }

    function richRefreshBusy() {
        // An open note popup may contain edits not yet present in DOM.
        // Likewise, an outstanding media/file action owns a saved range.
        return Boolean(richRefreshComposing || richDeferredActions.busy() || pendingBrowserRecording || lineNumbersShown || textPopup?.style.display === 'block' ||
            [jsCommandPopup,imageViewerPopup,recordingPopup,diffNotesPopup,findReplaceDialog,searchResultsPopup].some(p=>p&&p.style.display!=='none'&&getComputedStyle(p).display!=='none') ||
            pendingAudioRecording || pendingImageMap || svgPicker || uuidPickMode || cursorInsertMode || diffNotesPickState ||
            cursors.length>0 || pendingSvgFileReads.size || pendingFileContentReads.size || pendingPlantUmlRenders.size ||
            pendingDocumentSaves.size || (mediaRecorder && mediaRecorder.state !== 'inactive') ||
            (videoMediaRecorder && videoMediaRecorder.state !== 'inactive'));
    }

    function handleRichRefreshApply(message) {
        const probing=message.type==='richRefreshProbe';
        const reply={type:probing?'richRefreshProbeResult':'richRefreshApplyResult',requestId:message.requestId,ok:false};
        try {
            // The probe uses the same detached candidate parser and live
            // guards. Its implementation never calls swap or accept.
            const operation=probing?SpectralRichRefresh.probe:SpectralRichRefresh.apply;
            const result=operation(message,{
                generation:()=>richRefreshGeneration,
                busy:richRefreshBusy,
                snapshot:captureSipSnapshot,
                prepare:html=>{
                    const template=document.createElement('template');template.innerHTML=html;
                    const scratch=document.createElement('div');scratch.append(template.content.cloneNode(true));
                    // Known legacy note/link event attributes are converted
                    // by the same hydration as normal open. Refuse other
                    // active controls instead of silently dropping markup.
                    hydrateEditorControls(scratch);
                    if(scratch.querySelector('script,iframe,object,embed,base,link,meta,foreignObject') ||
                        [...scratch.querySelectorAll('*')].some(node=>[...node.attributes].some(a=>/^on/i.test(a.name))))
                        throw new Error('Active markup requires manual review.');
                    return {root:scratch,plainText:getPlainTextFrom(scratch),editorHtml:getEditorHtmlFrom(scratch)};
                },
                swap:prepared=>{
                    const old=[...editor.childNodes],scrollTop=editor.scrollTop,scrollLeft=editor.scrollLeft;
                    const selection=window.getSelection(),range=selection?.rangeCount?selection.getRangeAt(0).cloneRange():null;
                    const videoUrls=root=>[...root.querySelectorAll('video[data-spectral-video-src]')].map(v=>v.getAttribute('src')).filter(s=>s?.startsWith('blob:'));
                    const oldUrls=videoUrls(editor);
                    const rollback=()=>{
                        const fresh=videoUrls(editor);
                        editor.replaceChildren(...old);
                        for(const uri of fresh)if(!oldUrls.includes(uri))try{URL.revokeObjectURL(uri);}catch{}
                        editor.scrollTop=scrollTop;editor.scrollLeft=scrollLeft;
                        if(range&&editor.contains(range.commonAncestorContainer))try{selection.removeAllRanges();selection.addRange(range);}catch{}
                    };
                    try {
                        editor.replaceChildren(...Array.from(prepared.root.childNodes));
                        hydrateEmbeddedVideoSources(editor);
                        editor.scrollTop=scrollTop;editor.scrollLeft=scrollLeft;
                    } catch(error){rollback();throw error;}
                    return {rollback,commit:()=>{for(const uri of oldUrls)try{URL.revokeObjectURL(uri);}catch{}}};
                },
                accept:generation=>{
                    richRefreshGeneration=generation;
                    if(typeof richPersistence!=='undefined')richPersistence?.review();
                    openingRefreshSnapshot=null;
                    window.clearTimeout(sendTimer);sendTimer=null;
                    // Prior rich undo/ranges describe the old source.
                    // Never allow them to replay over the new authority.
                    undoStack=[];redoStack=[];savedEditorRange=null;savedEditorRangeForAbbrev=null;lastTargetId=null;
                    const selection=window.getSelection();if(selection?.rangeCount&&editor.contains(selection.getRangeAt(0).commonAncestorContainer))selection.removeAllRanges();
                    setStatus('Rich preview updated. Explicitly save from the rich editor when reviewed.');
                }
            });
            Object.assign(reply,result);
        }catch(_){reply.reason='refresh-failed';}
        vscode.postMessage(reply);
    }


    function handleSipSnapshot(message) {
        try {
            vscode.postMessage({type:'sipSnapshotResult',requestId:message.requestId,ok:true,snapshot:captureSipSnapshot()});
        } catch (_) {
            vscode.postMessage({type:'sipSnapshotResult',requestId:message.requestId,ok:false});
        }
    }

    // Mirror the cleaned serialization's node indexing without reparsing
    // executable HTML or rebuilding the live editor. Removing cursor /
    // line-number transients and serializing adjacent text nodes collapses
    // them into one serialized text token. Keep only safe literal paths.
    function sipLiveAnchorResolver() {
        const cache = new Map();
        let work = 0;
        function children(parent) {
            if (cache.has(parent)) return cache.get(parent);
            const list = [];
            for (const node of parent.childNodes) {
                if (++work > 300000) throw new Error('Live anchor budget exceeded.');
                if (node.nodeType === 1 && ['cursor','cursor-marker','line-number'].some(c=>node.classList.contains(c))) continue;
                if (node.nodeType === 3) {
                    if (!node.data.length) continue;
                    const prev = list[list.length-1];
                    if (prev?.text) prev.nodes.push(node);
                    else list.push({text:true,nodes:[node]});
                } else list.push({text:false,nodes:[node]});
            }
            cache.set(parent,list);
            return list;
        }
        function walk(path) {
            if (!Array.isArray(path) || path.length > 128) throw new Error('Invalid anchor path.');
            let entry = {text:false,nodes:[editor]};
            for (const n of path) {
                if (entry.text || entry.nodes[0].nodeType !== 1 || !Number.isSafeInteger(n) || n < 0) throw new Error('Invalid anchor path.');
                entry = children(entry.nodes[0])[n];
                if (!entry) throw new Error('Missing live anchor.');
            }
            return entry;
        }
        return function resolve(anchor) {
            if (anchor.kind === 'edge') return {parent:editor,ref:anchor.at==='start'?editor.firstChild:null};
            if (anchor.kind === 'child-boundary') {
                const e = walk(anchor.parentPath);
                if (e.text || e.nodes[0].nodeType !== 1) throw new Error('Invalid anchor parent.');
                const parent=e.nodes[0],list=children(parent),i=anchor.childOffset;
                if (!Number.isSafeInteger(i) || i<0 || i>list.length) throw new Error('Invalid child boundary.');
                return {parent,ref:i<list.length?list[i].nodes[0]:null};
            }
            if (anchor.kind !== 'text') throw new Error('Unknown anchor kind.');
            const e=walk(anchor.path);
            if (!e.text) throw new Error('Missing text cluster.');
            const data=e.nodes.map(n=>n.data).join('');
            // DOM text containing CR is not assumed to normalize like
            // serialized HTML; reject instead of guessing. Snapshot equality
            // and final exact insertion proof certify the remaining mapping.
            work+=data.length;
            const at=anchor.textUtf16Offset;
            if (work>2000000 || data.includes('\r') || data.length!==anchor.decodedLength ||
                !Number.isSafeInteger(at) || at<=0 || at>=data.length ||
                (data.charCodeAt(at-1)>=0xd800 && data.charCodeAt(at-1)<=0xdbff &&
                 data.charCodeAt(at)>=0xdc00 && data.charCodeAt(at)<=0xdfff)) throw new Error('Invalid literal text boundary.');
            let remaining=at;
            for (const node of e.nodes) {
                if (remaining<=node.data.length) return {node,offset:remaining};
                remaining-=node.data.length;
            }
            throw new Error('Missing text boundary.');
        };
    }

    function handleSipInsertNotes(message) {
        const reply = (ok, extra) => vscode.postMessage({
            type:'sipInsertNotesResult',requestId:message.requestId,ok,...extra
        });
        let before, committed = false;
        const inserted = [];
        try {
            before = captureSipSnapshot();
            const expected = message.expected;
            if (!expected || before.epoch !== expected.epoch ||
                before.plainText !== expected.plainText || before.editorHtml !== expected.editorHtml) {
                reply(false,{rejected:'SOURCE_CONFLICT',snapshot:before});return;
            }
            if (!Array.isArray(message.items) || message.items.length < 1 || message.items.length > 128) {
                reply(false,{rejected:'BAD_TARGET',snapshot:before});return;
            }
            const used = new Set(Array.from(document.querySelectorAll('[id]'), n => n.id));
            // Reserve every supplied ID before allocating anonymous IDs.
            for (const item of message.items) {
                const p = item?.payload, t = item?.target;
                if (!p || !t || !['editor-edge','index','source'].includes(t.kind) ||
                    (t.kind==='editor-edge' && !['start','end'].includes(t.at)) ||
                    (t.kind==='index' && t.space!=='source') ||
                    (t.kind!=='editor-edge' && !message.anchors) ||
                    !['note','svg','png','wav','staged-wav','link'].includes(p.kind) ||
                    (['png','wav','staged-wav'].includes(p.kind) && (!message.anchors || typeof p.id!=='string')) ||
                    (p.kind==='svg' && (!message.anchors || !p.tree || typeof p.id!=='string')) ||
                    (p.kind==='link' && (!message.anchors || typeof p.id!=='string')) ||
                    (item.mediaContext !== undefined && (!['svg','png','wav','staged-wav'].includes(p.kind) || typeof item.mediaContext!=='string' ||
                        !/^sip-media-context-v1:(?:svg|styled-text|png|wav):[0-9a-f]{64}:[0-9a-f]{64}:[0-9a-f]{64}$/.test(item.mediaContext) || /[\r\n]/.test(item.mediaContext) ||
                        !(p.kind==='svg'?['svg','styled-text']:p.kind==='png'?['png']:['wav']).includes(item.mediaContext.split(':')[1]))) ||
                    (item.mediaAnchorContext !== undefined && (!['svg','png','wav','staged-wav'].includes(p.kind) || item.mediaContext===undefined || typeof item.mediaAnchorContext!=='string' ||
                        !/^sip-media-anchor-context-v1:(?:0|[1-9][0-9]{0,6}):[0-9a-f]{64}:[0-9a-f]{64}$/.test(item.mediaAnchorContext) || /[\r\n]/.test(item.mediaAnchorContext))) ||
                    (item.noteContext !== undefined && (p.kind!=='note' || typeof item.noteContext!=='string' ||
                        !/^sip-note-context-v1:[0-9a-f]{64}:[0-9a-f]{64}$/.test(item.noteContext) || /[\r\n]/.test(item.noteContext))) ||
                    (item.noteAnchorContext !== undefined && (p.kind!=='note' || item.noteContext===undefined || typeof item.noteAnchorContext!=='string' ||
                        !/^sip-note-anchor-context-v1:(?:0|[1-9][0-9]{0,6}):[0-9a-f]{64}:[0-9a-f]{64}$/.test(item.noteAnchorContext) || /[\r\n]/.test(item.noteAnchorContext))) ||
                    (p.kind==='note' && (typeof p.text !== 'string' || !p.text.length ||
                        Array.from(p.text).length > 65536 || p.text.includes('\u0000') ||
                        (p.label !== undefined && p.label !== 'N'))) ||
                    (p.id !== undefined && (typeof p.id !== 'string' ||
                        !/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(p.id) || /[\r\n]/.test(p.id) || used.has(p.id)))) {
                    reply(false,{rejected:'BAD_TARGET',snapshot:before});return;
                }
                if (p.id !== undefined) used.add(p.id);
            }

            const anchors=message.anchors;
            let groups=null;
            if (anchors) {
                try {
                    if (!Array.isArray(anchors)||anchors.length!==message.items.length) throw new Error('Invalid anchor batch.');
                    const resolve=sipLiveAnchorResolver(),byOffset=new Map();
                    for (let i=0;i<anchors.length;i++) {
                        const a=anchors[i],t=message.items[i].target;
                        if (!a || !Number.isSafeInteger(a.rawHtmlOffset) || a.rawHtmlOffset<0 || a.rawHtmlOffset>before.editorHtml.length ||
                            (t.kind==='editor-edge'?(a.kind!=='edge'||a.at!==t.at||a.rawHtmlOffset!==(t.at==='start'?0:before.editorHtml.length)):a.kind==='edge'))
                            throw new Error('Invalid anchor.');
                        const point=resolve(a);
                        if (!byOffset.has(a.rawHtmlOffset)) byOffset.set(a.rawHtmlOffset,{at:a.rawHtmlOffset,point,fragment:document.createDocumentFragment()});
                    }
                    groups=byOffset;
                } catch (_) { reply(false,{rejected:'UNMAPPABLE_TARGET',snapshot:before});return; }
            }
            const starts = document.createDocumentFragment(), ends = document.createDocumentFragment();
            const oldSelection = savedEditorRange ? savedEditorRange.cloneRange() : null;
            let totalPngPixels=0,totalWavSeconds=0;
            for (let i=0;i<message.items.length;i++) {
                const item=message.items[i],p = item.payload;
                const id = p.id || freshSpectralNoteId(used);
                if (!id) {reply(false,{rejected:'BAD_TARGET',snapshot:before});return;}
                let node;
                if(p.kind==='link'){
                    try{node=SIPTypedLink.createTypedLinkNode(document,p,id);}
                    catch(_){reply(false,{rejected:'UNSAFE_CONTENT',snapshot:before});return;}
                } else if(p.kind==='svg'){
                    try {
                        node=SIPStaticSvg.createStaticSvgNode(document,p.tree,id);
                    } catch (_) {reply(false,{rejected:'UNSAFE_CONTENT',snapshot:before});return;}
                } else if(p.kind==='png'){
                    try{
                        node=SIPInlinePng.createNode(document,p);totalPngPixels+=p.width*p.height;
                        if(totalPngPixels>SIPInlinePng.MAX_BATCH_PIXELS){reply(false,{rejected:'LIMIT',snapshot:before});return;}
                    }catch(_){reply(false,{rejected:'UNSAFE_CONTENT',snapshot:before});return;}
                } else if(p.kind==='wav'||p.kind==='staged-wav'){
                    try{
                        node=SIPInlineWav.createNode(document,p);totalWavSeconds+=p.frames/p.sampleRate;
                        if(totalWavSeconds>SIPInlineWav.MAX_BATCH_SECONDS){reply(false,{rejected:'LIMIT',snapshot:before});return;}
                    }catch(_){reply(false,{rejected:'UNSAFE_CONTENT',snapshot:before});return;}
                } else {
                    // Same native note button shape as makeMessageButton,
                    // deterministic attribute ordering for exact host proof.
                    node = document.createElement('button');
                    node.type = 'button';
                    node.className = 'note-button';
                    node.id = id;
                    node.setAttribute('data-message',base64EncodeUtf8(p.text));
                    if (item.noteContext !== undefined) node.setAttribute('data-spectral-note-context',item.noteContext);
                    if (item.noteAnchorContext !== undefined) node.setAttribute('data-spectral-note-anchor-context',item.noteAnchorContext);
                    node.textContent = 'N';
                    node.addEventListener('click',noteButtonClickHandler);
                }
                if (item.mediaContext !== undefined) node.setAttribute('data-spectral-media-context',item.mediaContext);
                if (item.mediaAnchorContext !== undefined) node.setAttribute('data-spectral-media-anchor-context',item.mediaAnchorContext);
                inserted.push(node);
                (groups?groups.get(anchors[i].rawHtmlOffset).fragment:item.target.at === 'start' ? starts : ends).appendChild(node);
            }
            let expectedHtml;
            if (groups) {
                const ordered=[...groups.values()].sort((a,b)=>a.at-b.at);
                let cursor=0;expectedHtml='';
                for (const g of ordered) {
                    expectedHtml+=before.editorHtml.slice(cursor,g.at)+Array.from(g.fragment.childNodes,n=>n.outerHTML).join('');
                    cursor=g.at;
                }
                expectedHtml+=before.editorHtml.slice(cursor);
                // Descending insertion keeps all original earlier offsets
                // valid, even if several notes split the same text node.
                for (const g of ordered.reverse()) {
                    if (g.point.node) {
                        const range=document.createRange();
                        range.setStart(g.point.node,g.point.offset);
                        range.collapse(true);
                        range.insertNode(g.fragment);
                    } else g.point.parent.insertBefore(g.fragment,g.point.ref);
                }
            } else {
                const startHtml = Array.from(starts.childNodes,n => n.outerHTML).join('');
                const endHtml = Array.from(ends.childNodes,n => n.outerHTML).join('');
                expectedHtml=startHtml+before.editorHtml+endHtml;
                editor.insertBefore(starts,editor.firstChild);
                editor.appendChild(ends);
            }
            const after = captureSipSnapshot();
            if (after.plainText !== before.plainText ||
                after.editorHtml !== expectedHtml ||
                after.epoch <= before.epoch) throw new Error('Source or rich projection changed.');
            // Exactly one undo entry. Do not use general changed/Save
            // messages: host accepts this dedicated verified snapshot.
            undoStack.push({html:before.editorHtml,selection:oldSelection});
            redoStack = [];
            window.clearTimeout(sendTimer);
            committed = true;
            if(typeof richPersistence!=='undefined')richPersistence?.edited();
            reply(true,{snapshot:after,insertedIds:inserted.map(n=>n.id)});
            setStatus('SIP/1 rich items inserted. Use Ctrl+S when ready to save.');
        } catch (_) {
            // Before the receipt, remove only nodes belonging to this
            // transaction. No rewriting existing source or DOM.
            if (committed) return; // Delivered or uncertain; never undo an acknowledged batch.
            for (const node of inserted) if (editor.contains(node)) node.remove();
            reply(false,{rejected:'SOURCE_CONFLICT',snapshot:captureSipSnapshot()});
        }
    }

    function getEditorHtmlForSave() { return getEditorHtmlFrom(editor); }

    function getEditorHtmlFrom(root) {
        // Plain source and most rich documents need no serialization
        // transformation. Avoid an entire DOM clone on each debounced edit.
        const needsTransform='.cursor, .cursor-marker, .line-number, video[data-spectral-video-src]';
        if(!root.querySelectorAll(needsTransform).length)return root.innerHTML;
        const clone = root.cloneNode(true);
        stripEditorTransientMarkers(clone);
        materializeEmbeddedVideoSources(clone);
        return clone.innerHTML;
    }

    function setStatus(text) {
        status.textContent = text;
        if (statusText) {
            statusText.value = text;
        }
    }

    const popupTextSearchStates = {};

    // Only the exact live popup element can retain a bounded search session.
    // Weak keys avoid retaining a discarded popup and its annotated DOM.
    const popupTextSearchElementSessions = new WeakMap();
    const popupTextSearchOverlayOwners = new WeakMap();
    const popupTextSearchOwnedOverlays = new WeakSet();

    function popupTextSearchRetireElement(target) {
        if (!target) return;
        const session = popupTextSearchElementSessions.get(target);
        if (session) {
            popupTextSearchElementSessions.delete(target);
            if (session.surface !== target && popupTextSearchOverlayOwners.get(session.surface) === target)
                popupTextSearchOverlayOwners.delete(session.surface);
            session.observer.disconnect();
        }
    }

    function popupTextSearchLiveElement(target, targetId, state, needle, surface = target, textValue = null) {
        const session = popupTextSearchElementSessions.get(target);
        if (!session) return null;
        if (!target.isConnected || document.getElementById(targetId) !== target ||
            !surface?.isConnected || session.surface !== surface || session.textValue !== textValue ||
            (textValue !== null && (!session.starts || !popupTextSearchOwnedOverlays.has(surface) || surface.parentNode !== target.parentNode ||
                document.getElementById(popupTextSearchOverlayId(targetId)) !== surface || (target.value || "") !== textValue)) ||
            session.needle !== needle || session.bg !== state.bg || session.fg !== state.fg ||
            session.current !== state.pos || session.observer.takeRecords().length) {
            popupTextSearchRetireElement(target);
            return null;
        }
        return session;
    }

    function popupTextSearchRememberElement(target, targetId, state, needle, groups, surface = target, textValue = null, starts = null) {
        if (!Array.isArray(groups) || !groups.length || groups.length > 20000 || !target.isConnected || document.getElementById(targetId) !== target ||
            typeof MutationObserver !== 'function') return null;
        if (!surface?.isConnected || (textValue !== null && (!Array.isArray(starts) || starts.length !== groups.length ||
            textValue.length > 2*1024*1024 || !popupTextSearchOwnedOverlays.has(surface) || surface.parentNode !== target.parentNode ||
            document.getElementById(popupTextSearchOverlayId(targetId)) !== surface || (target.value || "") !== textValue ||
            surface.textContent !== textValue || starts.some(at=>textValue.slice(at,at+needle.length)!==needle)))) return null;
        let total = 0;
        if (!groups.every(group=>Array.isArray(group) && (total += group.length) <= 20000)) return null;
        // Verify that every match has all its original literal pieces in order,
        // including parts crossing styled nodes. Never cache a partial render.
        if (!groups.every(group => group.length && group.every(span => surface.contains(span) &&
            span.dataset.popupSearchTarget === targetId) && group.map(span=>span.textContent).join('') === needle)) return null;
        const session = {needle,bg:state.bg,fg:state.fg,current:state.pos,groups,surface,textValue,starts,observer:null};
        let observer;
        try {
            observer = new MutationObserver(() => {
                if (popupTextSearchElementSessions.get(target) === session) popupTextSearchRetireElement(target);
            });
            session.observer = observer;
            observer.observe(surface,{subtree:true,childList:true,characterData:true,attributes:true});
        } catch (_) {
            observer?.disconnect();
            return null;
        }
        if (surface !== target) {
            const former = popupTextSearchOverlayOwners.get(surface);
            if (former && former !== target) popupTextSearchRetireElement(former);
            popupTextSearchOverlayOwners.set(surface,target);
        }
        popupTextSearchElementSessions.set(target,session);
        return session;
    }

    function popupTextSearchMoveElement(target, targetId, state, needle, direction) {
        const session = popupTextSearchLiveElement(target,targetId,state,needle);
        return popupTextSearchMoveSession(target,targetId,state,direction,session);
    }

    function popupTextSearchMoveSession(target,targetId,state,direction,session) {
        if (!session) return null;
        const count = session.groups.length, next = (session.current + direction + count) % count;
        const before = session.groups[session.current], after = session.groups[next];
        const expected = (group, current) => group.every(span => session.surface.contains(span) &&
            span.dataset.popupSearchTarget === targetId &&
            span.className === (current ? 'popup-search-hit popup-search-current' : 'popup-search-hit'));
        if (!expected(before,true) || (next !== session.current && !expected(after,false))) {
            popupTextSearchRetireElement(target);
            return null;
        }
        if (next !== session.current) {
            for (const span of before) {
                span.className = 'popup-search-hit';
                span.style.textDecoration = '';
            }
            for (const span of after) {
                span.className = 'popup-search-hit popup-search-current';
                span.style.textDecoration = 'underline';
            }
            // Drain only our known class/style changes. Any other observed
            // mutation invalidates the cache and forces a fresh literal search.
            const allowed = new Set([...before,...after]);
            const records = session.observer.takeRecords();
            if (records.some(record => record.type !== 'attributes' ||
                !allowed.has(record.target) || !['class','style'].includes(record.attributeName))) {
                popupTextSearchRetireElement(target);
                return null;
            }
        }
        session.current = state.pos = next;
        return {session,current:after[0],count};
    }

    function getPopupTextSearchState(targetId) {
        if (!popupTextSearchStates[targetId]) {
            popupTextSearchStates[targetId] = {
                bg: '#fff2a8',
                fg: '#000000',
                last: '',
                pos: -1
            };
        }
        return popupTextSearchStates[targetId];
    }

    function popupSearchControlId(targetId, suffix) {
        return `${targetId}_popupSearch_${suffix}`;
    }

    function popupTextSearchOverlayId(targetId) {
        return `${targetId}_popupSearch_overlay`;
    }

    function ensurePopupTextSearchControls(popup, target, insertBefore = target) {
        if (!popup || !target || !target.id) return null;
        const targetId = target.id;
        const existing = document.getElementById(popupSearchControlId(targetId, 'bar'));
        if (existing) return existing;

        const state = getPopupTextSearchState(targetId);
        const bar = document.createElement('div');
        bar.id = popupSearchControlId(targetId, 'bar');
        bar.className = 'popup-text-search-controls';
        bar.innerHTML = [
            `<label for="${popupSearchControlId(targetId, 'input')}">Find:</label>`,
            `<input id="${popupSearchControlId(targetId, 'input')}" type="text" class="popup-text-search-input">`,
            `<label>BG <input id="${popupSearchControlId(targetId, 'bg')}" type="color" value="${state.bg}"></label>`,
            `<label>FG <input id="${popupSearchControlId(targetId, 'fg')}" type="color" value="${state.fg}"></label>`,
            `<button type="button" id="${popupSearchControlId(targetId, 'clear')}">Clear</button>`,
            `<span id="${popupSearchControlId(targetId, 'count')}" class="popup-text-search-count"></span>`
        ].join('');

        if (targetId !== 'popupTextarea') bar.appendChild(createPopupReadAloudButton(targetId));
        popup.insertBefore(bar, insertBefore || target);

        const input = document.getElementById(popupSearchControlId(targetId, 'input'));
        const bg = document.getElementById(popupSearchControlId(targetId, 'bg'));
        const fg = document.getElementById(popupSearchControlId(targetId, 'fg'));
        const clear = document.getElementById(popupSearchControlId(targetId, 'clear'));

        input.addEventListener('keydown', event => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            popupTextSearchNext(targetId, event.shiftKey ? -1 : 1);
        });
        input.addEventListener('input', () => {
            state.generation = (state.generation || 0) + 1;
            popupTextSearchRetireElement(document.getElementById(targetId));
            if (input.value === '') popupTextSearchClear(targetId);
        });
        bg.addEventListener('input', () => {
            state.bg = bg.value;
            popupTextSearchRehighlight(targetId);
        });
        fg.addEventListener('input', () => {
            state.fg = fg.value;
            popupTextSearchRehighlight(targetId);
        });
        clear.addEventListener('click', () => popupTextSearchClear(targetId));

        return bar;
    }

    function popupTextSearchSetCount(targetId, text) {
        const count = document.getElementById(popupSearchControlId(targetId, 'count'));
        if (count) count.textContent = text || '';
    }

    function popupTextSearchRestoreInputFocus(targetId, stillCurrent = null) {
        const input = document.getElementById(popupSearchControlId(targetId, 'input'));
        if (!input) return;
        window.requestAnimationFrame(() => {
            if (stillCurrent && !stillCurrent()) return;
            input.focus();
            const end = input.value.length;
            input.setSelectionRange(end, end);
        });
    }

    function popupTextSearchClear(targetId) {
        const state = getPopupTextSearchState(targetId);
        const input = document.getElementById(popupSearchControlId(targetId, 'input'));
        const target = document.getElementById(targetId);
        if (input) input.value = '';
        state.last = '';
        state.pos = -1;
        if (target && target.matches('textarea,input')) {
            target.setSelectionRange(target.selectionStart || 0, target.selectionStart || 0);
        }
        popupTextSearchClearDomHighlights(targetId);
        popupTextSearchSetCount(targetId, '');
    }

    function popupTextSearchClearDomHighlights(targetId) {
        const target = document.getElementById(targetId);
        popupTextSearchRetireElement(target);
        const oldOverlay = document.getElementById(popupTextSearchOverlayId(targetId));
        if (oldOverlay) popupTextSearchRetireElement(popupTextSearchOverlayOwners.get(oldOverlay));
        const state = getPopupTextSearchState(targetId);
        state.generation = (state.generation || 0) + 1;
        if (!target) return;
        if (target.matches('textarea,input')) {
            const overlay = document.getElementById(popupTextSearchOverlayId(targetId));
            if (overlay && popupTextSearchOwnedOverlays.has(overlay)) {
                overlay.innerHTML = '';
                overlay.style.display = 'none';
            }
            target.classList.remove('popup-search-text-input');
            return;
        }
        target.querySelectorAll('span.popup-search-hit').forEach(span => {
            if (span.dataset.popupSearchTarget === targetId) {
                span.replaceWith(document.createTextNode(span.textContent || ''));
            }
        });
        target.normalize();
    }

    function popupTextSearchRehighlight(targetId) {
        const state = getPopupTextSearchState(targetId);
        const input = document.getElementById(popupSearchControlId(targetId, 'input'));
        if (!state.last && !(input && input.value)) return;
        const previous = state.pos;
        popupTextSearchRetireElement(document.getElementById(targetId));
        state.generation = (state.generation || 0) + 1;
        state.last = '';
        state.pos = previous - 1;
        popupTextSearchNext(targetId, 1);
    }

    function popupTextSearchNext(targetId, direction = 1) {
        const target = document.getElementById(targetId);
        const input = document.getElementById(popupSearchControlId(targetId, 'input'));
        if (!target || !input) return;

        const needle = input.value;
        if (!needle) {
            popupTextSearchClear(targetId);
            return;
        }

        const state = getPopupTextSearchState(targetId);
        if (needle !== state.last) {
            state.last = needle;
            state.pos = direction < 0 ? 0 : -1;
        }

        if (target.matches('textarea,input')) {
            popupTextSearchNextInTextInput(target, targetId, needle, direction);
        } else {
            popupTextSearchNextInElement(target, targetId, needle, direction);
        }
    }

    function popupTextSearchNextInTextInput(target, targetId, needle, direction) {
        const state = getPopupTextSearchState(targetId);
        const text = target.value || '';
        const overlay = document.getElementById(popupTextSearchOverlayId(targetId));
        const former = overlay && popupTextSearchOverlayOwners.get(overlay);
        if (former && former !== target) popupTextSearchRetireElement(former);
        const session = popupTextSearchLiveElement(target,targetId,state,needle,overlay,text);
        const moved = session && popupTextSearchMoveSession(target,targetId,state,direction,session);
        if (moved) {
            const start = session.starts[state.pos];
            target.setSelectionRange(start,start);
            popupTextSearchFinishTextInput(target,targetId,needle,text,state,overlay,moved.current,moved.count,session);
            return;
        }
        const starts = [];
        let idx = text.indexOf(needle);
        while (idx !== -1) {
            starts.push(idx);
            idx = text.indexOf(needle, idx + Math.max(needle.length, 1));
        }

        if (!starts.length) {
            popupTextSearchClearDomHighlights(targetId);
            popupTextSearchFinishTextInput(target,targetId,needle,text,state,null,null,0,null);
            return;
        }

        state.pos = ((state.pos + direction) % starts.length + starts.length) % starts.length;
        const start = starts[state.pos];
        target.setSelectionRange(start, start);
        const rendered = popupTextSearchRenderTextInputHighlights(target,targetId,starts,state.pos,needle.length,state.bg,state.fg);
        if (rendered.overlay) {
            target.classList.add('popup-search-text-input');
            target.style.setProperty('--popup-search-bg', state.bg);
            target.style.setProperty('--popup-search-fg', state.fg);
        } else target.classList.remove('popup-search-text-input');
        const remembered = popupTextSearchRememberElement(target,targetId,state,needle,rendered.groups,rendered.overlay,text,starts);
        popupTextSearchFinishTextInput(target,targetId,needle,text,state,rendered.overlay,rendered.current,starts.length,remembered);
    }

    function popupTextSearchFinishTextInput(target,targetId,needle,text,state,overlay,current,count,session) {
        const ticket = state.generation = (state.generation || 0) + 1;
        const input = document.getElementById(popupSearchControlId(targetId,'input'));
        const stillCurrent = () => state.generation === ticket && state.last === needle &&
            target.isConnected && document.getElementById(targetId) === target && (target.value || '') === text &&
            input && document.getElementById(popupSearchControlId(targetId,'input')) === input && input.value === needle &&
            (!overlay || (overlay.isConnected && document.getElementById(popupTextSearchOverlayId(targetId)) === overlay && overlay.parentNode === target.parentNode)) &&
            (!session || popupTextSearchLiveElement(target,targetId,state,needle,overlay,text) === session);
        if (current) window.requestAnimationFrame(() => {if (stillCurrent() && overlay.contains(current)) current.scrollIntoView({block:'center',inline:'nearest'});});
        popupTextSearchSetCount(targetId,count ? `${state.pos + 1}/${count}` : '0');
        popupTextSearchRestoreInputFocus(targetId,stillCurrent);
    }

    function popupTextSearchEnsureTextInputOverlay(target, targetId) {
        let overlay = document.getElementById(popupTextSearchOverlayId(targetId));
        if (overlay) {
            if (!popupTextSearchOwnedOverlays.has(overlay)) return null;
            if (overlay.parentNode !== target.parentNode) target.parentNode.insertBefore(overlay,target);
            return overlay;
        }
        overlay = document.createElement('div');
        overlay.id = popupTextSearchOverlayId(targetId);
        overlay.className = 'popup-text-search-overlay';
        popupTextSearchOwnedOverlays.add(overlay);
        overlay.style.display = 'none';
        popupTextSearchBindTemporaryDoubleClickHighlights(overlay);
        target.parentNode.insertBefore(overlay, target);
        return overlay;
    }

    function popupTextSearchRenderTextInputHighlights(target, targetId, starts, currentIndex, needleLength, bg, fg) {
        const overlay = popupTextSearchEnsureTextInputOverlay(target, targetId);
        if (!overlay) return {overlay:null,current:null,groups:null};
        const text = target.value || '';
        overlay.innerHTML = '';
        overlay.style.display = 'block';

        let cursor = 0;
        const groups = starts.length >= 256 && starts.length <= 20000 ? [] : null;
        let current = null;
        starts.forEach((start, index) => {
            if (start > cursor) {
                overlay.appendChild(document.createTextNode(text.slice(cursor, start)));
            }
            const span = document.createElement('span');
            span.className = index === currentIndex ? 'popup-search-hit popup-search-current' : 'popup-search-hit';
            span.dataset.popupSearchTarget = targetId;
            span.style.backgroundColor = bg;
            span.style.color = fg;
            if (index === currentIndex) span.style.textDecoration = 'underline';
            span.textContent = text.slice(start, start + needleLength);
            overlay.appendChild(span);
            if (groups) groups.push([span]);
            if (index === currentIndex) current = span;
            cursor = start + needleLength;
        });
        if (cursor < text.length) {
            overlay.appendChild(document.createTextNode(text.slice(cursor)));
        }

        return {overlay,current,groups};
    }

    function popupTextSearchBindTemporaryDoubleClickHighlights(element) {
        if (!element || element.dataset.popupTempDblclickBound === 'true') return;
        element.dataset.popupTempDblclickBound = 'true';
        element.addEventListener('dblclick', popupTextSearchTemporaryHighlightDoubleClick);
    }

    function popupTextSearchTemporaryHighlightDoubleClick(event) {
        const root = event.currentTarget;
        const selection = window.getSelection();
        const word = selection ? selection.toString().trim() : '';
        if (!word) return;
        popupTextSearchHighlightTemporaryOccurrences(root, word);
    }

    function popupTextSearchHighlightTemporaryOccurrences(root, word) {
        const color = randomHilightColor();
        const matches = [];
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!node.nodeValue || !parent || parent.closest('.popup-overlay-temp-highlight')) {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let node = walker.nextNode();
        while (node) {
            collectWholeWordMatches(node, word).forEach(match => matches.push(match));
            node = walker.nextNode();
        }

        matches.reverse().forEach(match => {
            const range = document.createRange();
            range.setStart(match.node, match.start);
            range.setEnd(match.node, match.end);
            const span = document.createElement('span');
            span.className = 'popup-overlay-temp-highlight';
            span.style.backgroundColor = color;
            range.surroundContents(span);
        });
        if (matches.length) {
            normalizeEditorDom(root, { quiet: true });
        }
    }

    function popupTextSearchNodeFilter(node) {
        const parent = node.parentElement;
        if (!parent) return NodeFilter.FILTER_REJECT;
        if (parent.closest('.popup-text-search-controls, .popup-search-hit, script, style, textarea, input, select, button')) {
            return NodeFilter.FILTER_REJECT;
        }
        return node.nodeValue ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
    }

    function popupTextSearchBuildIndex(target) {
        const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT, { acceptNode: popupTextSearchNodeFilter });
        const textNodes = [];
        let text = '';
        let node;
        while ((node = walker.nextNode())) {
            const start = text.length;
            text += node.nodeValue;
            textNodes.push({ node, start, end: text.length });
        }
        return { text, textNodes };
    }

    function popupTextSearchNextInElement(target, targetId, needle, direction) {
        const state = getPopupTextSearchState(targetId);
        const moved = popupTextSearchMoveElement(target,targetId,state,needle,direction);
        if (moved) {
            popupTextSearchFinishElement(target,targetId,needle,state,moved.current,moved.count,moved.session);
            return;
        }
        popupTextSearchClearDomHighlights(targetId);

        const { text, textNodes } = popupTextSearchBuildIndex(target);
        const ranges = [];
        let idx = text.indexOf(needle);
        while (idx !== -1) {
            ranges.push({ start: idx, end: idx + needle.length });
            idx = text.indexOf(needle, idx + Math.max(needle.length, 1));
        }

        if (!ranges.length) {
            popupTextSearchSetCount(targetId, '0');
            return;
        }

        state.pos = ((state.pos + direction) % ranges.length + ranges.length) % ranges.length;
        const groups = popupTextSearchApplyElementHighlights(targetId, textNodes, ranges, state.pos, state.bg, state.fg);
        const session = popupTextSearchRememberElement(target,targetId,state,needle,groups);
        const current = session ? session.groups[state.pos][0] : Array.from(target.querySelectorAll('span.popup-search-current')).find(span => span.dataset.popupSearchTarget === targetId);
        popupTextSearchFinishElement(target,targetId,needle,state,current,ranges.length,session);
    }

    function popupTextSearchFinishElement(target,targetId,needle,state,current,count,session) {
        const ticket = state.generation = (state.generation || 0) + 1;
        const input = document.getElementById(popupSearchControlId(targetId,'input'));
        const stillCurrent = () => state.generation === ticket && state.last === needle &&
            target.isConnected && document.getElementById(targetId) === target &&
            input && document.getElementById(popupSearchControlId(targetId,'input')) === input && input.value === needle &&
            (!session || popupTextSearchLiveElement(target,targetId,state,needle) === session);
        if (current) window.requestAnimationFrame(() => {if (stillCurrent() && target.contains(current)) current.scrollIntoView({block:'center',inline:'nearest'});});
        popupTextSearchSetCount(targetId, `${state.pos + 1}/${count}`);
        popupTextSearchRestoreInputFocus(targetId,stillCurrent);
    }

    function popupTextSearchCollectPieces(textNodes, ranges) {
        // Both inputs are in increasing document order: TreeWalker text
        // intervals and non-overlapping literal indexOf matches. Intersect
        // them once, retaining exact match identity across styled nodes.
        const pieces = [];
        let order = 0;
        for (let rangeIndex = 0; rangeIndex < ranges.length; rangeIndex++) {
            const range = ranges[rangeIndex];
            while (order < textNodes.length && textNodes[order].end <= range.start) order++;
            for (let i = order; i < textNodes.length; i++) {
                const { node, start, end } = textNodes[i];
                if (start >= range.end) break;
                const lo = Math.max(range.start, start), hi = Math.min(range.end, end);
                if (lo < hi) pieces.push({node, order: i, rangeIndex, spanStart: lo - start, spanEnd: hi - start});
            }
        }
        return pieces;
    }

    function popupTextSearchApplyElementHighlights(targetId, textNodes, ranges, currentIndex, bg, fg) {
        const pieces = popupTextSearchCollectPieces(textNodes, ranges);
        const makeSpan = rangeIndex => {
            const span = document.createElement('span');
            span.className = rangeIndex === currentIndex ? 'popup-search-hit popup-search-current' : 'popup-search-hit';
            span.dataset.popupSearchTarget = targetId;
            span.style.backgroundColor = bg;
            span.style.color = fg;
            if (rangeIndex === currentIndex) span.style.textDecoration = 'underline';
            return span;
        };
        // For dense popup searches, replace each ordinary HTML Text node
        // once with its literal text and hit spans. Do not restructure
        // its parent formatting, interpolate markup or touch the editor.
        // Keep the backwards Range path for small/unusual DOM nodes.
        const dense = pieces.length >= 256;
        const retain = dense && pieces.length <= 20000 && ranges.length <= 20000;
        for (let end = pieces.length; end > 0;) {
            const { node, order } = pieces[end - 1];
            let first = end - 1;
            while (first > 0 && pieces[first - 1].order === order) first--;
            const parent = node.parentNode, value = node.nodeValue;
            if (parent && dense && parent.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
                typeof value === 'string' && typeof parent.replaceChild === 'function' &&
                pieces[end - 1].spanEnd <= value.length) {
                const fragment = document.createDocumentFragment();
                let cursor = 0;
                for (let i = first; i < end; i++) {
                    const {rangeIndex,spanStart,spanEnd} = pieces[i];
                    if (spanStart > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, spanStart)));
                    const span = makeSpan(rangeIndex);
                    span.textContent = value.slice(spanStart, spanEnd);
                    fragment.appendChild(span);
                    if (retain) pieces[i].span = span;
                    cursor = spanEnd;
                }
                if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));
                parent.replaceChild(fragment, node);
            } else {
                for (let i = end - 1; i >= first; i--) {
                    const {rangeIndex,spanStart,spanEnd} = pieces[i];
                    if (!node.parentNode || spanStart >= spanEnd) continue;
                    const range = document.createRange();
                    range.setStart(node, spanStart);
                    range.setEnd(node, spanEnd);
                    const span = makeSpan(rangeIndex);
                    try {
                        range.surroundContents(span);
                    } catch (_) {
                        const fragment = range.extractContents();
                        span.appendChild(fragment);
                        range.insertNode(span);
                    }
                    if (retain) pieces[i].span = span;
                }
            }
            end = first;
        }
        if (!retain || pieces.some(piece=>!piece.span)) return null;
        const groups = Array.from({length:ranges.length},()=>[]);
        for (const piece of pieces) groups[piece.rangeIndex].push(piece.span);
        return groups;
    }

    function removeInlineStyle(styleName) {
        const commandByStyle = {
            fontWeight: 'bold',
            fontStyle: 'italic',
            textDecoration: 'underline'
        };
        const command = commandByStyle[styleName];
        if (!command) {
            return;
        }
        document.querySelector('[data-command="' + command + '"]')?.setAttribute('aria-pressed', 'false');
        if (!document.queryCommandState || document.queryCommandState(command)) {
            document.execCommand(command, false, null);
        }
    }

    function saveEditorRange() {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return;
        }
        const range = selection.getRangeAt(0);
        if (editor.contains(range.commonAncestorContainer)) {
            savedEditorRange = range.cloneRange();
        }
    }

    function getCurrentEditorSelectionRange() {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (!range.collapsed && editor.contains(range.commonAncestorContainer)) {
                return range.cloneRange();
            }
        }

        if (savedEditorRange && !savedEditorRange.collapsed && editor.contains(savedEditorRange.commonAncestorContainer)) {
            return savedEditorRange.cloneRange();
        }

        return null;
    }

    function getInsertionRange() {
        const selection = window.getSelection();
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (editor.contains(range.commonAncestorContainer) && range.collapsed) {
                return range.cloneRange();
            }
        }
        if (savedEditorRange && editor.contains(savedEditorRange.commonAncestorContainer)) {
            return savedEditorRange.cloneRange();
        }
        if (selection && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (editor.contains(range.commonAncestorContainer)) {
                return range.cloneRange();
            }
        }
        return null;
    }

    function getEditorSelectionRange() {
        const selection = window.getSelection();
        if (selection && selection.rangeCount) {
            const range = selection.getRangeAt(0);
            if (editor.contains(range.commonAncestorContainer)) {
                return range;
            }
        }
        if (savedEditorRange && editor.contains(savedEditorRange.commonAncestorContainer)) {
            return savedEditorRange.cloneRange();
        }
        return null;
    }

    function getNonCollapsedEditorSelectionRange() {
        const range = getEditorSelectionRange();
        return range && !range.collapsed ? range.cloneRange() : null;
    }

    function getEditorSelectionText() {
        const range = getNonCollapsedEditorSelectionRange();
        if (!range) return null;
        const container = document.createElement('div');
        container.appendChild(range.cloneContents());
        return cleanEditorSelectionText(extractTextWithLineBreaks(container));
    }

    function getEditorSelectionHtml() {
        const range = getNonCollapsedEditorSelectionRange();
        if (!range) return null;
        const container = document.createElement('div');
        container.appendChild(range.cloneContents());
        return container.innerHTML;
    }

    function toggleCursorInsertMode() {
        if (savedEditorRange && !savedEditorRange.collapsed) {
            cursorsAtSelectionLineStarts();
            return;
        }

        cursorInsertMode = !cursorInsertMode;
        const button = document.getElementById('toggleCursorModeBtn');
        button.classList.toggle('active', cursorInsertMode);
        editor.style.cursor = cursorInsertMode ? 'crosshair' : '';
        setStatus(cursorInsertMode ? 'Click in the editor to add cursors.' : 'Cursor insertion mode off.');
    }

    function insertCursorOnMouseDown(event) {
        if (!cursorInsertMode) {
            return;
        }
        event.preventDefault();

        const range = rangeFromPoint(event.clientX, event.clientY);
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            setStatus('Could not determine cursor location.');
            return;
        }

        range.collapse(true);
        addCursorAtRange(range);
        setStatus(`Cursor added. Total: ${cursors.length}`);
        scheduleSend();
    }

    function isUuidTokenChar(ch) {
        return /^[A-Za-z0-9._:-]$/.test(ch);
    }

    function isSvgTextElement(el) {
        return el && el.namespaceURI === 'http://www.w3.org/2000/svg' && /^(text|tspan|textPath)$/i.test(el.tagName || '');
    }

    function closestUuidTextScope(node) {
        const el = node && node.nodeType === Node.ELEMENT_NODE ? node : node?.parentElement;
        if (!el) return null;
        const svgText = el.closest && el.closest('text');
        if (svgText && svgText.namespaceURI === 'http://www.w3.org/2000/svg') return svgText;
        return el.closest && el.closest('div,p,li,tr,td,th,pre,section,article,blockquote,h1,h2,h3,h4,h5,h6,#editor');
    }

    function fragmentHasUuidBoundary(fragment) {
        const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null, false);
        let n;
        while ((n = walker.nextNode())) {
            if (n.nodeType === Node.TEXT_NODE) {
                if ((n.textContent || '').length > 0 && !/^[A-Za-z0-9._:-]*$/.test(n.textContent)) {
                    return true;
                }
            } else if (n.nodeType === Node.ELEMENT_NODE) {
                const tag = (n.tagName || '').toLowerCase();
                if (/^(br|div|p|li|tr|td|th|pre|section|article|blockquote|h[1-6])$/.test(tag)) {
                    return true;
                }
            }
        }
        return false;
    }

    function canCrossUuidTextBoundary(fromNode, toNode, direction) {
        if (!fromNode || !toNode) return false;

        const fromScope = closestUuidTextScope(fromNode);
        const toScope = closestUuidTextScope(toNode);
        if (fromScope !== toScope) return false;

        const range = document.createRange();
        try {
            if (direction === 'forward') {
                range.setStart(fromNode, fromNode.textContent.length);
                range.setEnd(toNode, 0);
            } else {
                range.setStart(toNode, toNode.textContent.length);
                range.setEnd(fromNode, 0);
            }
        } catch (_) {
            return false;
        }

        return !fragmentHasUuidBoundary(range.cloneContents());
    }
    function getUuidTokenAtRange(range) {
        const editor = document.getElementById('editor');
        if (!range || !editor || !editor.contains(range.startContainer)) return '';

        let node = range.startContainer;
        let offset = range.startOffset;

        if (node.nodeType !== Node.TEXT_NODE) {
            node = getNextTextNode(node);
            offset = 0;
        }
        if (!node || node.nodeType !== Node.TEXT_NODE) return '';

        const text = node.textContent || '';
        if (offset > 0 && (offset >= text.length || !isUuidTokenChar(text[offset])) && isUuidTokenChar(text[offset - 1])) {
            offset--;
        }

        const forwardParts = [];
        let forwardNode = node;
        let forwardOffset = offset;
        while (forwardNode) {
            const s = forwardNode.textContent || '';
            let i = forwardOffset;
            while (i < s.length && isUuidTokenChar(s[i])) i++;
            forwardParts.push(s.slice(forwardOffset, i));
            if (i < s.length) break;
            const nextNode = getNextTextNode(forwardNode);
            if (!canCrossUuidTextBoundary(forwardNode, nextNode, 'forward')) break;
            forwardNode = nextNode;
            forwardOffset = 0;
        }

        const backwardParts = [];
        let backwardNode = node;
        let backwardOffset = offset;
        while (backwardNode) {
            const s = backwardNode.textContent || '';
            let i = Math.min(backwardOffset, s.length);
            while (i > 0 && isUuidTokenChar(s[i - 1])) i--;
            backwardParts.push(s.slice(i, backwardOffset));
            if (i > 0) break;
            const prevNode = getPreviousTextNode(backwardNode);
            if (!canCrossUuidTextBoundary(backwardNode, prevNode, 'backward')) break;
            backwardNode = prevNode;
            backwardOffset = backwardNode ? backwardNode.textContent.length : 0;
        }

        return backwardParts.reverse().join('') + forwardParts.join('');
    }

    function cancelUuidPickMode(message = 'UUID picker cancelled.') {
        uuidPickMode = false;
        uuidPickClipboardText = '';
        editor.style.cursor = cursorInsertMode ? 'crosshair' : '';
        setStatus(message);
    }

    function startUuidPickMode() {
        svgPicker?.abort();
        pendingImageMap?.abort();
        if (diffNotesPickState) {
            cancelDiffNotesMode('diffnotes: note selection cancelled.');
        }
        uuidPickMode = true;
        uuidPickClipboardText = '';
        editor.style.cursor = 'copy';
        setStatus('Token picker: click tokens to append them to the clipboard; press F8 again when finished.');
    }

    async function handleUuidPickClick(event) {
        if (!uuidPickMode) return;

        const editor = document.getElementById('editor');
        if (!editor || !editor.contains(event.target)) {
            setStatus('Token picker is still active. Click a token in the editor, or press F8 when finished.');
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        const range = rangeFromPoint(event.clientX, event.clientY);
        const token = getUuidTokenAtRange(range);

        if (!token) {
            setStatus('No token found there. Token picker is still active; press F8 when finished.');
            return;
        }

        uuidPickClipboardText = uuidPickClipboardText
            ? `${uuidPickClipboardText} ${token}`
            : token;
        const clipboardText = uuidPickClipboardText;
        uuidPickClipboardWriteChain = uuidPickClipboardWriteChain
            .catch(() => {})
            .then(() => navigator.clipboard.writeText(clipboardText));
        try {
            await uuidPickClipboardWriteChain;
            if (uuidPickMode) setStatus('Clipboard: ' + clipboardText + ' — click another token or press F8.');
        } catch (err) {
            if (uuidPickMode) setStatus('Failed to copy accumulated tokens: ' + err + ' Press F8 to finish.');
        }
    }

    function rangeFromPoint(x, y) {
        if (document.caretRangeFromPoint) {
            return document.caretRangeFromPoint(x, y);
        }
        if (document.caretPositionFromPoint) {
            const position = document.caretPositionFromPoint(x, y);
            if (!position) {
                return null;
            }
            const range = document.createRange();
            range.setStart(position.offsetNode, position.offset);
            return range;
        }
        return null;
    }

    function addCursorAtRange(range) {
        const normalized = range.cloneRange();
        normalized.collapse(true);
        const span = document.createElement('span');
        span.className = 'cursor';
        span.setAttribute('contenteditable', 'false');
        normalized.insertNode(span);

        const after = document.createRange();
        after.setStartAfter(span);
        after.collapse(true);
        cursors.push({ span, range: after });
    }

    function cursorsAtSelectionLineStarts() {
        cursorsAtSelectionLineEdges('start');
    }

    function cursorsAtSelectionLineEnds() {
        cursorsAtSelectionLineEdges('end');
    }

    function cursorsAtSelectionLineEdges(edge) {
        const range = getCurrentEditorSelectionRange();
        if (!range || range.collapsed || !editor.contains(range.commonAncestorContainer)) {
            setStatus('No selected lines for cursor placement.');
            return;
        }

        const positions = cursorPositionsForRenderedSelectionLines(range, edge);
        if (!positions.length) {
            setStatus('No rendered selected lines for cursor placement.');
            return;
        }

        clearAllCursors(false);
        positions.reverse().forEach(position => {
            const cursorRange = document.createRange();
            cursorRange.setStart(position.node, position.offset);
            cursorRange.collapse(true);
            addCursorAtRange(cursorRange);
        });
        setStatus(`Added ${cursors.length} cursor(s) at selected line ${edge}s.`);
        scheduleSend();
    }

    function requestCmdServerControl(action, port) {
        const numericPort = Number(port);
        if (!Number.isInteger(numericPort) || numericPort < 1 || numericPort > 65535) {
            return Promise.reject(new Error('Port must be an integer from 1 to 65535.'));
        }
        const requestId = `cmd-server-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            pendingCmdServerControls.set(requestId, { resolve, reject });
            vscode.postMessage({ type: `${action}CmdServer`, requestId, port: numericPort });
        });
    }

    function handleCmdServerControlResult(message) {
        const pending = pendingCmdServerControls.get(message.requestId);
        if (!pending) return;
        pendingCmdServerControls.delete(message.requestId);
        if (message.ok) pending.resolve(message.port);
        else pending.reject(new Error(message.error || 'Command server operation failed.'));
    }

    async function executeCmdServerCommand(message) {
        try {
            const result = await evaluateJsCommand(String(message.command || ''), { remote: true });
            scheduleSend();
            vscode.postMessage({
                type: 'cmdServerEvalResult', requestId: message.requestId, ok: true,
                result: formatCmdServerResult(result)
            });
        } catch (error) {
            vscode.postMessage({
                type: 'cmdServerEvalResult', requestId: message.requestId, ok: false,
                error: error && error.message ? error.message : String(error)
            });
        }
    }

    function formatCmdServerResult(result) {
        if (result === undefined) return 'undefined';
        if (typeof result === 'string') return result;
        try {
            return JSON.stringify(result);
        } catch {
            return String(result);
        }
    }

    function cursorPositionsForRenderedSelectionLines(selectionRange, edge = 'start') {
        const byLine = new Map();
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!node.nodeValue || !parent) return NodeFilter.FILTER_REJECT;
                if (parent.closest('.line-number, .cursor, .cursor-marker, button, textarea, input, select, script, style, #textPopup, #findReplaceDialog')) {
                    return NodeFilter.FILTER_REJECT;
                }
                return selectionRange.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            }
        });

        let node;
        while ((node = walker.nextNode())) {
            collectCursorPositionsForTextNode(selectionRange, node, edge, byLine);
        }

        return Array.from(byLine.values())
            .sort((a, b) => a.top - b.top)
            .map(({ node, offset }) => ({ node, offset }));
    }

    function collectCursorPositionsForTextNode(selectionRange, node, edge, byLine) {
        const text = node.nodeValue || '';
        for (let i = 0; i < text.length; i += 1) {
            const charRange = document.createRange();
            charRange.setStart(node, i);
            charRange.setEnd(node, i + 1);
            if (!rangesOverlap(selectionRange, charRange)) {
                continue;
            }

            Array.from(charRange.getClientRects()).forEach(rect => {
                if (!rect || (rect.width === 0 && rect.height === 0)) return;
                const key = Math.round(rect.top);
                const existing = byLine.get(key);
                const metric = edge === 'end' ? rect.right : rect.left;
                const isBetter = !existing || (edge === 'end' ? metric > existing.metric : metric < existing.metric);
                if (isBetter) {
                    byLine.set(key, {
                        top: rect.top,
                        metric,
                        node,
                        offset: edge === 'end' ? i + 1 : i
                    });
                }
            });
        }
    }

    function rangesOverlap(a, b) {
        return a.compareBoundaryPoints(Range.END_TO_START, b) < 0 &&
            a.compareBoundaryPoints(Range.START_TO_END, b) > 0;
    }

    function selectedLineEdgeOffsets(plainText, startOffset, endOffset, edge = 'start') {
        const text = String(plainText || '');
        const start = Math.max(0, Math.min(Number.parseInt(startOffset, 10) || 0, text.length));
        const end = Math.max(start, Math.min(Number.parseInt(endOffset, 10) || start, text.length));
        const firstLineStart = text.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
        const offsets = [];
        let lineStart = firstLineStart;

        while (lineStart <= text.length && lineStart <= end) {
            const newline = text.indexOf('\n', lineStart);
            const lineEnd = newline < 0 ? text.length : newline;
            if (lineEnd >= start && lineStart <= end) {
                offsets.push(edge === 'end' ? lineEnd : lineStart);
            }
            if (newline < 0 || newline + 1 > end) {
                break;
            }
            lineStart = newline + 1;
        }

        return Array.from(new Set(offsets)).sort((a, b) => a - b);
    }

    function removeCursorsInSelection() {
        const selection = getNonCollapsedEditorSelectionRange();
        if (!selection) return 0;
        const removed = cursors.filter(cursor => selection.intersectsNode(cursor.span));
        const targets = new Set(removed);
        cursors = cursors.filter(cursor => !targets.has(cursor));
        removed.forEach(cursor => cursor.span.remove());
        setStatus('Removed ' + removed.length + ' selected cursors.');
        return removed.length;
    }

    function insertGeneratedTextAtCursors(generatorFn) {
        if (typeof generatorFn !== 'function') throw new TypeError('Expected a text generator.');
        const edits = cursors.slice().sort((a, b) =>
            b.range.compareBoundaryPoints(Range.START_TO_START, a.range)
        ).map(cursor => ({ cursor, text: String(generatorFn()) }));
        for (const { cursor, text } of edits) {
            cursor.span.before(document.createTextNode(text));
        }
        scheduleSend();
        return edits.length;
    }

    function clearAllCursors(report = true) {
        cursors.forEach(cursor => {
            if (cursor.span && cursor.span.parentNode) {
                cursor.span.remove();
            }
        });
        stripEditorTransientMarkers(editor, '.cursor');
        editor.normalize();
        cursors = [];
        cursorInsertMode = false;
        document.getElementById('toggleCursorModeBtn').classList.remove('active');
        editor.style.cursor = '';
        if (report) {
            setStatus('All cursors removed.');
            scheduleSend();
        }
    }

    function alignWithCursors() {
        alignWithCursorsByDeleting('right');
    }

    function alignWithCursorsFromLeft() {
        alignWithCursorsByDeleting('left');
    }

    function alignWithCursorsByDeleting(side) {
        if (!cursors.length) {
            setStatus('No cursors to align with.');
            return;
        }

        const offsets = cursors.map(cursor => plainOffsetForRangeStart(cursor.range))
            .filter(offset => offset >= 0)
            .sort((a, b) => b - a);

        clearAllCursors(false);
        const newRanges = [];
        let changed = 0;
        offsets.forEach(offset => {
            const edit = computeAlignWhitespaceEdit(getPlainTextForIndexing(), offset, side);
            if (edit.changed && deletePlainRange(edit.deleteStart, edit.deleteEnd)) {
                changed += 1;
            }

            const position = getTextPositionForPlainOffset(Math.min(edit.cursorOffset, getPlainTextForIndexing().length));
            if (position) {
                newRanges.push(createCollapsedRange(position.node, position.offset));
            }
        });

        hydrateEditorControls(editor);
        newRanges.reverse().forEach(range => addCursorAtRange(range));

        setStatus(`Aligned with cursors by deleting ${changed} ${side === 'left' ? 'preceding' : 'following'} space/tab character${changed === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function computeAlignWhitespaceEdit(plainText, offset, side = 'right') {
        const text = String(plainText || '');
        const cursorOffset = Math.max(0, Math.min(Number.parseInt(offset, 10) || 0, text.length));
        const direction = side === 'left' ? 'left' : 'right';
        const deleteStart = direction === 'left' ? cursorOffset - 1 : cursorOffset;

        if (deleteStart < 0 || deleteStart >= text.length) {
            return {
                changed: false,
                cursorOffset,
                deleteStart: -1,
                deleteEnd: -1
            };
        }

        const charToDelete = text.charAt(deleteStart);
        if (charToDelete !== ' ' && charToDelete !== '\t') {
            return {
                changed: false,
                cursorOffset,
                deleteStart: -1,
                deleteEnd: -1
            };
        }

        return {
            changed: true,
            cursorOffset: direction === 'left' ? deleteStart : cursorOffset,
            deleteStart,
            deleteEnd: deleteStart + 1
        };
    }

    function handleCursorKeydown(event) {
        if (event.key === 'Alt' || event.key === 'Shift' || event.key === 'Control' || event.key === 'Meta') {
            return;
        }

        if (event.key === 'Backspace') {
            event.preventDefault();
            editAtCursors('backspace');
        } else if (event.key === 'Delete') {
            event.preventDefault();
            editAtCursors('delete');
        } else if (event.key === 'Enter') {
            event.preventDefault();
            editAtCursors('insert', '\n');
        } else if (event.key === 'Tab') {
            event.preventDefault();
            editAtCursors('insert', '    ');
        } else if (event.key === 'ArrowLeft') {
            event.preventDefault();
            moveCursors('left');
        } else if (event.key === 'ArrowRight') {
            event.preventDefault();
            moveCursors('right');
        } else if (event.key.length === 1) {
            event.preventDefault();
            editAtCursors('insert', event.key);
        }
    }

    // Bind a user-originated asynchronous insertion to an actual DOM range
    // and the exact editor generation/epoch at invocation, not to whatever
    // selection exists after a picker/read/permission prompt.
    function captureDeferredEditorAction(kind,range,{collapseEnd=false,ttlMs=300000}={}) {
        let target=range;
        if(!target){
            target=document.createRange();
            target.selectNodeContents(editor);target.collapse(false);
        }
        const captured=SpectralDeferredActions.captureRange(editor,target,{collapseEnd});
        if(!captured)throw Error('Insertion point is outside the rich editor.');
        return {kind,captured,token:richDeferredActions.begin(kind,ttlMs)};
    }

    function claimDeferredEditorAction(context) {
        if(context&&richDeferredActions.claim(context.token,()=>SpectralDeferredActions.rangeCurrent(editor,context.captured)))
            return context.captured.range;
        setStatus((context?.kind||'Insertion')+' not inserted: the editor or insertion point changed, or the request expired. Retry at the intended location.');
        return null;
    }

    function cancelDeferredEditorAction(context) {
        if(context)richDeferredActions.cancel(context.token);
    }

    function claimDeferredToken(token,kind,checkTarget=()=>true) {
        if(richDeferredActions.claim(token,checkTarget))return true;
        setStatus(kind+' refused: the editor changed or the request expired. Retry at the intended location.');
        return false;
    }

    function deferredCursorCurrent(captured) {
        return captured.length===cursors.length&&captured.every((item,i)=>item===cursors[i]);
    }

    function openDeferredFilePicker(kind,range,options,onFiles) {
        const prior=deferredPickers.get(kind);
        if(prior&&richDeferredActions.valid(prior.context.token)){
            setStatus(kind+' already has an open file picker. Finish or cancel it first.');
            return false;
        }
        if(prior){
            prior.cancel();
        }
        let context;
        try{context=captureDeferredEditorAction(kind,range,{collapseEnd:!!options.collapseEnd});}
        catch(error){setStatus(kind+' could not start: '+error.message);return false;}
        // Each invocation owns its own input and closure. A late event
        // from an expired picker must never claim a newer picker's token.
        const input=document.createElement('input');
        input.type='file';input.hidden=true;
        if(options.accept)input.accept=options.accept;
        if(options.multiple)input.multiple=true;
        let settled=false;
        const detach=()=>{
            if(deferredPickers.get(kind)?.input===input)deferredPickers.delete(kind);
            input.remove();
        };
        const cancel=()=>{
            if(settled)return;
            settled=true;detach();cancelDeferredEditorAction(context);
        };
        deferredPickers.set(kind,{input,context,cancel});
        input.addEventListener('cancel',()=>{
            if(settled)return;
            cancel();setStatus(kind+' cancelled.');
        },{once:true});
        input.addEventListener('change',()=>{
            if(settled)return;
            settled=true;
            const files=Array.from(input.files||[]);detach();
            if(!files.length){cancelDeferredEditorAction(context);return;}
            if(!richDeferredActions.valid(context.token)){
                claimDeferredEditorAction(context);return;
            }
            try{
                const result=onFiles(context,files);
                Promise.resolve(result).catch(error=>{cancelDeferredEditorAction(context);setStatus(kind+' failed: '+error.message);});
            }catch(error){cancelDeferredEditorAction(context);setStatus(kind+' failed: '+error.message);}
        },{once:true});
        document.body.appendChild(input);
        try{input.click();return true;}
        catch(error){cancel();setStatus(kind+' could not open the file picker: '+error.message);return false;}
    }

    function readDeferredFile(context,file,mode,onRead) {
        if(!richDeferredActions.valid(context.token)){claimDeferredEditorAction(context);return;}
        const reader=new FileReader();
        reader.onload=()=>{
            const range=claimDeferredEditorAction(context);
            if(!range)return;
            try{onRead(reader.result,range);}
            catch(error){setStatus(context.kind+' failed: '+error.message);}
        };
        const failed=()=>{
            cancelDeferredEditorAction(context);
            setStatus('Could not read '+(file.name||'selected file')+'. Retry if needed.');
        };
        reader.onerror=failed;reader.onabort=failed;
        try{
            if(mode==='text')reader.readAsText(file);else reader.readAsDataURL(file);
        }catch(error){failed();}
    }

    function insertCapturedMedia(node,range) {
        saveSnapshot();
        giveNewSpectralMediaId(node,editor);
        range.collapse(false);
        insertNodeAtRange(node,range);
        scheduleSend();
        return node;
    }

    function handleEditorPaste(event) {
        const svgFile = Array.from(event.clipboardData?.files || []).find(file => file.type === 'image/svg+xml');
        if (svgFile && !cursors.length) {
            const range=getEditorSelectionRange()?.cloneRange();
            if(!range)return;
            event.preventDefault();
            try{
                const context=captureDeferredEditorAction('SVG clipboard image',range,{collapseEnd:true});
                readDeferredFile(context,svgFile,'data',(data,target)=>{
                    const img=document.createElement('img');img.src=data;img.alt=svgFile.name||'SVG image';
                    insertCapturedMedia(img,target);
                });
            }catch(error){setStatus('SVG paste failed: '+error.message);}
            return;
        }
        if (!cursors.length) {
            const previousNotes = new Set(spectralNoteNodes(editor));
            const previousMedia = new Set(spectralMediaNodes(editor));
            window.setTimeout(() => {
                refreshInsertedSpectralNotes(editor, editor, previousNotes);
                identifyInsertedSpectralMedia(editor, editor, previousMedia);
                hydrateEditorControls(editor);
                scheduleSend();
            }, 0);
            return;
        }

        event.preventDefault();
        const dataTransfer = event.clipboardData;
        if (!dataTransfer) {
            setStatus('Clipboard data is unavailable for multi-cursor paste.');
            return;
        }

        const html = dataTransfer.getData('text/html');
        if (html) {
            pasteHtmlAtCursors(html);
            return;
        }

        const imageFile = Array.from(dataTransfer.files || []).find(file => file.type && file.type.startsWith('image/'));
        if (imageFile) {
            let token;
            try{
                const captured=[...cursors];token=richDeferredActions.begin('multi-cursor image paste');
                const reader=new FileReader();
                reader.onload=()=>{
                    if(!claimDeferredToken(token,'Image paste',()=>deferredCursorCurrent(captured)))return;
                    pasteHtmlAtCursors(`<img src="${escapeHtmlAttribute(reader.result||'')}" />`);
                };
                reader.onerror=reader.onabort=()=>{richDeferredActions.cancel(token);setStatus('Image paste failed.');};
                reader.readAsDataURL(imageFile);
            }catch(error){if(token)richDeferredActions.cancel(token);setStatus('Image paste failed: '+error.message);}
            return;
        }

        const text = dataTransfer.getData('text/plain');
        if (text) {
            editAtCursors('insert', text);
            setStatus(`Pasted plain text into ${cursors.length} cursor${cursors.length === 1 ? '' : 's'}.`);
            return;
        }

        setStatus('Clipboard is empty.');
    }

    function exportHtmlCopy() {
        vscode.postMessage({ type: 'exportCopy', format: 'html', plainText: getPlainText(), editorHtml: getEditorHtmlForSave(),
            copyToClipboard: document.getElementById('copy-on-export').checked });
    }

    function getEditorHTML() {
        const html = getEditorHtmlForSave();
        showTextPopup(html);
        return html;
    }

    function setEditorHTML(value) {
        if (value === undefined) {
            showTextPopup(setEditorHTML, 'Replace editor HTML:', getEditorHtmlForSave());
            return;
        }
        saveSnapshot();
        clearAllCursors(false);
        editor.innerHTML = String(value);
        hydrateEditorControls(editor);
        hydrateEmbeddedVideoSources(editor);
        savedEditorRange = null;
        scheduleSend();
    }

    function importFiles() {
        const range=getEditorSelectionRange()?.cloneRange()||rangeFromIndex('end');
        return openDeferredFilePicker('File import',range,{multiple:true},async(context,files)=>{
            try {
                const fragment = document.createDocumentFragment();
                for (const file of files) {
                    const contents = await file.text();
                    if (fragment.hasChildNodes()) fragment.append(document.createElement('br'));
                    if (/\.svg$/i.test(file.name)) {
                        fragment.append(parseSvgText(contents));
                        continue;
                    }
                    const doc = /\.html?$/i.test(file.name) ? new DOMParser().parseFromString(contents, 'text/html') : null;
                    const layer = doc?.getElementById('editor');
                    if (!layer) {
                        fragment.append(document.createTextNode(contents.replace(/\r\n?/g, '\n')));
                        continue;
                    }
                    // Import content, not the standalone application's scripts or global styles.
                    inlineImportedPresentation(doc, layer);
                    hydrateEditorControls(layer);
                    layer.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,template,foreignObject').forEach(n => n.remove());
                    for (const el of layer.querySelectorAll('*')) {
                        for (const attr of Array.from(el.attributes)) {
                            if (/^on/i.test(attr.name) || /^(?:javascript|vbscript):/i.test(attr.value.replace(/\s/g, ''))) el.removeAttribute(attr.name);
                        }
                    }
                    while (layer.firstChild) fragment.append(layer.firstChild);
                }
                if (!fragment.lastChild){cancelDeferredEditorAction(context);return;}
                const range=claimDeferredEditorAction(context);
                if(!range)return;
                saveSnapshot();
                const last = fragment.lastChild;
                range.deleteContents();
                range.insertNode(fragment);
                range.setStartAfter(last);
                range.collapse(true);
                editor.focus();
                const sel = getSelection();
                sel.removeAllRanges();
                sel.addRange(range);
                savedEditorRange = range.cloneRange();
                hydrateEditorControls(editor);
                hydrateEmbeddedVideoSources(editor);
                scheduleSend();
                setStatus('Inserted ' + files.length + ' file(s).');
            } catch (error) {
                cancelDeferredEditorAction(context);
                setStatus('Import failed: ' + error.message);
            }
        });
    }

    function inlineImportedPresentation(doc, layer) {
        // Materialize only portable presentation. Do not install application CSS or
        // allow imported positioning and selectors to affect the VS Code shell.
        const allowed = ['color', 'background-color', 'font-family', 'font-size', 'font-weight',
            'font-style', 'text-decoration', 'white-space', 'text-align', 'vertical-align'];
        const explicit = new WeakMap();
        for (const style of doc.querySelectorAll('style')) {
            const sheet = new CSSStyleSheet();
            sheet.replaceSync(style.textContent);
            for (const rule of sheet.cssRules) {
                if (!(rule instanceof CSSStyleRule)) continue;
                let matches;
                try { matches = layer.querySelectorAll(rule.selectorText); } catch { continue; }
                for (const el of matches) {
                    if (!el.style) continue;
                    if (!explicit.has(el)) explicit.set(el, new Set(Array.from(el.style)));
                    for (const prop of allowed) {
                        const value = rule.style.getPropertyValue(prop);
                        if (value && !explicit.get(el).has(prop)) el.style.setProperty(prop, value);
                    }
                }
            }
        }
    }

    async function svg2clipboard() {
        const { markup, count } = buildEditorSvgMarkup();
        if (!count) throw Error('No inline SVG to copy.');
        await navigator.clipboard.writeText(markup);
        return count;
    }

    function savesvg() {
        const { markup, count } = buildEditorSvgMarkup();
        if (!count) throw Error('No inline SVG to export.');
        vscode.postMessage({ type: 'exportCopy', format: 'svg', markup });
        return count;
    }

    function pickSvg(prompt, action) {
        svgPicker?.abort();
        pendingImageMap?.abort();
        if (uuidPickMode) cancelUuidPickMode();
        if (!editor.querySelector('svg')) throw Error('Insert an inline SVG first.');
        const session = new AbortController();
        svgPicker = session;
        const previous = editor.style.cursor;
        editor.style.cursor = 'crosshair';
        session.signal.addEventListener('abort', () => {
            svgPicker = null;
            editor.style.cursor = previous;
        }, { once: true });
        window.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopImmediatePropagation();
            session.abort();
            setStatus('SVG edit cancelled.');
        }, { capture: true, signal: session.signal });
        editor.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            const svg = event.target.closest('svg');
            if (!svg) return;
            if (action(svg, event)) {
                session.abort();
                scheduleSend();
            }
        }, { capture: true, signal: session.signal });
        return prompt + ' (Escape cancels).';
    }

    function svgtext(value = 'text') {
        return pickSvg('Click where the label should start', (svg, event) => {
            const parent = svg.querySelector(':scope > g[data-spectral-svg-transform-root]') || svg;
            const p = new DOMPoint(event.clientX, event.clientY).matrixTransform(parent.getScreenCTM().inverse());
            if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return false;
            const label = document.createElementNS(svg.namespaceURI, 'text');
            label.textContent = String(value);
            label.setAttribute('x', p.x);
            label.setAttribute('y', p.y);
            label.setAttribute('dominant-baseline', 'middle');
            label.setAttribute('fill', document.getElementById('colorChooser').value);
            const font = document.getElementById('fontChooser').value;
            if (font !== 'No Selection') label.setAttribute('font-family', font);
            label.setAttribute('font-size', ({ 1: 10, 3: 16, 5: 24, 7: 32 })[document.getElementById('sizeChooser').value] || 16);
            Object.assign(label.style, highlightEmphasis);
            saveSnapshot();
            parent.append(label);
            setStatus('SVG label inserted.');
            return true;
        });
    }

    function add_svg_text() { return svgtext(); }
    function edit_svg_text(target = window.getSelection()?.anchorNode) {
        const editor = document.getElementById('editor');
        const element = typeof target === 'string' ? document.getElementById(target)
            : target?.nodeType === Node.ELEMENT_NODE ? target : target?.parentElement;
        const label = element?.closest('text');
        if (!label || label.namespaceURI !== 'http://www.w3.org/2000/svg' || !editor.contains(label)) {
            setStatus('Alt-click an inline SVG text label to edit it.');
            return false;
        }

        const nodes = [];
        const walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
            const node = walker.currentNode;
            if (node.data.trim() && node.parentElement.closest('text') === label &&
                !node.parentElement.closest('title, desc, style, script, metadata')) nodes.push(node);
        }
        if (!nodes.length) return false;
        const originals = nodes.map(node => node.data);
        const fields = originals.map((value, index) => ({
            name: 'svg-text-' + index,
            label: originals.length === 1 ? 'Text' : 'Text segment ' + (index + 1),
            value,
            multiline: /[\r\n]/.test(value)
        }));
        showInputDialog('Edit SVG text', fields, (...values) => {
            if (!editor.contains(label) || nodes.some((node, index) => !label.contains(node) || node.data !== originals[index])) {
                setStatus('SVG text changed while the dialog was open. Please reopen it.');
                return;
            }
            if (values.every((value, index) => value === originals[index])) return;
            saveSnapshot();
            nodes.forEach((node, index) => { node.data = values[index]; });
            // Imported highlights can have separate SVG background rectangles.
            for (const span of label.querySelectorAll('[data-spectral-svg-hl-rect-id]')) {
                const id = span.getAttribute('data-spectral-svg-hl-rect-id');
                const rect = label.ownerSVGElement.querySelector('rect[data-spectral-svg-hl-rect-id="' + CSS.escape(id) + '"]');
                if (!rect) continue;
                try {
                    const box = span.getBBox();
                    rect.setAttribute('x', String(box.x - 1.5));
                    rect.setAttribute('y', String(box.y - 1));
                    rect.setAttribute('width', String(box.width + 3));
                    rect.setAttribute('height', String(box.height + 2));
                } catch (_) { /* A hidden label may not have a bounding box. */ }
            }
            scheduleSend();
            setStatus('SVG text edited.');
        });
        return true;
    }

    function handleSvgTextEditClick(event) {
        if (!event.altKey || event.ctrlKey || event.metaKey || event.button !== 0 || !event.target.closest('text')) return;
        if (edit_svg_text(event.target)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }

    function delete_svg_text() {
        return pickSvg('Click the SVG label to delete', (svg, event) => {
            const label = event.target.closest('text');
            if (!label || !svg.contains(label)) return false;
            saveSnapshot();
            label.remove();
            setStatus('SVG label deleted.');
            return true;
        });
    }

    function pickGraphicsToDelete(included) {
        let first;
        return pickSvg('Click the first corner of the deletion rectangle', (svg, event) => {
            if (!first) {
                first = { svg, x: event.clientX, y: event.clientY };
                setStatus('Click the opposite corner on the same SVG. Escape cancels.');
                return false;
            }
            if (first.svg !== svg) return false;
            const [left, right] = [first.x, event.clientX].sort((a,b) => a-b);
            const [top, bottom] = [first.y, event.clientY].sort((a,b) => a-b);
            const shapes = [...svg.querySelectorAll('path,rect,circle,ellipse,line,polyline,polygon,text,image,use,foreignObject')].filter(el => {
                if (el.closest('svg') !== svg || el.closest('defs,clipPath,mask,marker,pattern,symbol')) return false;
                const r = el.getBoundingClientRect();
                if (!r.width && !r.height) return false;
                return included ? r.left >= left && r.top >= top && r.right <= right && r.bottom <= bottom
                    : r.left <= right && r.top <= bottom && r.right >= left && r.bottom >= top;
            });
            if (shapes.length) saveSnapshot();
            shapes.forEach(el => el.remove());
            setStatus('Deleted ' + shapes.length + ' SVG element(s).');
            return true;
        });
    }
    function delgraphics() { return pickGraphicsToDelete(false); }
    function delgraphics_included() { return pickGraphicsToDelete(true); }

    function handleEditorCopy(event) {
        const selection=window.getSelection();
        if(!selection||selection.isCollapsed||!selection.rangeCount)return;
        const range=selection.getRangeAt(0);
        if(!editor.contains(range.commonAncestorContainer)||!event.clipboardData)return;
        event.preventDefault();
        try{
            const copy=prepareSourceClipboardCopy(range,editor,{presentation:true});
            if(!copy){setStatus('No complete source or explanation selected; copy note prose from its popup.');return;}
            event.clipboardData.setData('text/html',copy.html);
            event.clipboardData.setData('text/plain',copy.plainText);
            setStatus('Copied selected Spectral content.');
        }catch(error){setStatus('Clipboard copy refused: '+error.message);}
    }

    function editAtCursors(operation, text) {
        if (!cursors.length) {
            return;
        }

        const offsets = cursors.map(cursor => plainOffsetForRangeStart(cursor.range))
            .filter(offset => offset >= 0)
            .sort((a, b) => b - a);

        clearAllCursors(false);
        const newRanges = [];

        offsets.forEach(offset => {
            if (operation === 'insert') {
                const inserted = insertPlainTextAtOffset(offset, text);
                if (inserted) {
                    const position = getTextPositionForPlainOffset(offset + text.length);
                    if (position) {
                        newRanges.push(createCollapsedRange(position.node, position.offset));
                    }
                }
            } else if (operation === 'backspace') {
                if (offset > 0 && deletePlainRange(offset - 1, offset)) {
                    const position = getTextPositionForPlainOffset(offset - 1);
                    if (position) {
                        newRanges.push(createCollapsedRange(position.node, position.offset));
                    }
                } else {
                    const position = getTextPositionForPlainOffset(offset);
                    if (position) {
                        newRanges.push(createCollapsedRange(position.node, position.offset));
                    }
                }
            } else if (operation === 'delete') {
                deletePlainRange(offset, offset + 1);
                const position = getTextPositionForPlainOffset(offset);
                if (position) {
                    newRanges.push(createCollapsedRange(position.node, position.offset));
                }
            }
        });

        hydrateEditorControls(editor);
        newRanges.reverse().forEach(range => addCursorAtRange(range));

        setStatus(`Edited ${cursors.length} cursor${cursors.length === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function insertPlainTextAtOffset(offset, text) {
        const position = getTextPositionForPlainOffset(offset);
        if (!position) {
            return false;
        }
        const range = document.createRange();
        range.setStart(position.node, position.offset);
        range.collapse(true);
        range.insertNode(document.createTextNode(text));
        return true;
    }

    function deletePlainRange(startOffset, endOffset) {
        const plainLength = getPlainTextForIndexing().length;
        const start = Math.max(0, Math.min(startOffset, plainLength));
        const end = Math.max(start, Math.min(endOffset, plainLength));
        if (start === end) {
            return false;
        }
        if (end === start + 1 && getPlainTextForIndexing().charAt(start) === '\n') {
            const br = findBrAtPlainOffset(start);
            if (br) {
                br.remove();
                return true;
            }
        }
        const startPosition = getTextPositionForPlainOffset(start);
        const endPosition = getTextPositionForPlainOffset(end);
        if (!startPosition || !endPosition) {
            return false;
        }
        const range = document.createRange();
        range.setStart(startPosition.node, startPosition.offset);
        range.setEnd(endPosition.node, endPosition.offset);
        range.deleteContents();
        return true;
    }

    function findBrAtPlainOffset(targetOffset) {
        const target = Math.max(0, targetOffset);
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
            acceptNode(node) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    if (node.matches && node.matches('.line-number, .cursor, .cursor-marker')) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    return node.tagName && node.tagName.toUpperCase() === 'BR'
                        ? NodeFilter.FILTER_ACCEPT
                        : NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let total = 0;
        let node = walker.nextNode();
        while (node) {
            if (node.nodeType === Node.TEXT_NODE) {
                total += node.textContent.length;
            } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toUpperCase() === 'BR') {
                if (total === target) {
                    return node;
                }
                total += 1;
            }
            node = walker.nextNode();
        }
        return null;
    }

    function enumerateCursors(countStart = 1) {
        if (!cursors.length) {
            setStatus('No multi-cursors present.');
            return;
        }

        const offsets = cursors.map(cursor => plainOffsetForRangeStart(cursor.range))
            .filter(offset => offset >= 0)
            .sort((a, b) => b - a);
        const labels = enumerateCursorLabels(offsets.length, countStart);

        clearAllCursors(false);
        const newRanges = [];
        offsets.forEach((offset, index) => {
            const position = getTextPositionForPlainOffset(offset);
            if (!position || position.node.nodeType !== Node.TEXT_NODE) {
                return;
            }
            const label = labels[index] || '';
            const node = position.node;
            const current = node.textContent || '';
            node.textContent = current.slice(0, position.offset) + label + current.slice(position.offset);
            newRanges.push(createCollapsedRange(node, position.offset + label.length));
        });

        hydrateEditorControls(editor);
        newRanges.reverse().forEach(range => addCursorAtRange(range));
        setStatus(`Enumerated ${cursors.length} cursor${cursors.length === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function enumerateCursorLabels(cursorCount, countStart) {
        const count = Math.max(0, Number.parseInt(cursorCount, 10) || 0);
        const start = Number.parseInt(countStart, 10) || 1;
        let counter = count + start - 1;
        return Array.from({ length: count }, () => `#${counter--} `);
    }

    function moveCursors(direction) {
        if (!cursors.length) {
            return;
        }

        const textLength = getPlainTextForIndexing().length;
        const offsets = cursors.map(cursor => plainOffsetForRangeStart(cursor.range))
            .filter(offset => offset >= 0)
            .map(offset => direction === 'left' ? Math.max(0, offset - 1) : Math.min(textLength, offset + 1));

        clearAllCursors(false);
        offsets.reverse().forEach(offset => {
            const position = getTextPositionForPlainOffset(offset);
            if (!position) {
                return;
            }
            const range = document.createRange();
            range.setStart(position.node, position.offset);
            range.collapse(true);
            addCursorAtRange(range);
        });

        setStatus(`Moved ${cursors.length} cursor${cursors.length === 1 ? '' : 's'} ${direction}.`);
    }

    function pasteHtmlAtCursors(html) {
        if (!cursors.length) {
            setStatus('No cursors available for HTML paste.');
            return;
        }

        const offsets = cursors.map(cursor => plainOffsetForRangeStart(cursor.range))
            .filter(offset => offset >= 0)
            .sort((a, b) => b - a);

        clearAllCursors(false);
        const newRanges = [];
        offsets.forEach(offset => {
            const position = getTextPositionForPlainOffset(offset);
            if (!position) {
                return;
            }

            const range = document.createRange();
            range.setStart(position.node, position.offset);
            range.collapse(true);

            const fragment = document.createRange().createContextualFragment(html);
            refreshInsertedSpectralNotes(fragment, editor);
            identifyInsertedSpectralMedia(fragment, editor);
            const lastNode = fragment.lastChild;
            range.insertNode(fragment);

            const newRange = document.createRange();
            if (lastNode && lastNode.parentNode) {
                if (lastNode.nodeType === Node.TEXT_NODE) {
                    newRange.setStart(lastNode, lastNode.textContent.length);
                } else {
                    newRange.setStartAfter(lastNode);
                }
                newRange.collapse(true);
                newRanges.push(newRange);
            }
        });

        hydrateEditorControls(editor);
        newRanges.reverse().forEach(range => addCursorAtRange(range));
        setStatus(`Pasted HTML into ${cursors.length} cursor${cursors.length === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    async function pasteClipboardHtmlAtCursors() {
        if (!cursors.length) {
            setStatus('No cursors available for clipboard paste.');
            return;
        }

        let token;
        try {
            const captured=[...cursors];token=richDeferredActions.begin('multi-cursor clipboard paste');
            const html=await readClipboardHtmlOrImageOrTextAsHtml();
            if(!html){setStatus('Clipboard is empty.');return;}
            if(!claimDeferredToken(token,'Clipboard paste',()=>deferredCursorCurrent(captured)))return;
            pasteHtmlAtCursors(html);
        }catch(error){setStatus(`Clipboard paste failed: ${error.message}`);}
        finally{if(token)richDeferredActions.cancel(token);}
    }

    async function pasteSegmentsAcrossLines(position) {
        if (!savedEditorRange || !editor.contains(savedEditorRange.commonAncestorContainer)) {
            setStatus('Cursor is not inside the editor.');
            return;
        }

        let context;
        try {
            // This legacy command reconstructs plain HTML. Until it is
            // made rich-aware, never flatten an enriched/structured editor.
            if(editor.querySelector('*:not(br)')){
                setStatus('Line-wise paste refused: use ordinary paste to preserve rich or structured content.');return;
            }
            context=captureDeferredEditorAction('Line-wise clipboard paste',savedEditorRange);
            const content = await readClipboardTextLikeContent();
            const segments = splitClipboardIntoSegments(content);
            if (!segments.length) {
                setStatus('Clipboard content is empty after splitting.');
                return;
            }

            const range=claimDeferredEditorAction(context);
            if(!range)return;
            const plain = getPlainText();
            const lines = plain.split('\n');
            const cursorOffset = getPlainProjectionOffsetForRange(range);
            if (cursorOffset < 0) {
                setStatus("Couldn't locate cursor in text flow.");
                return;
            }

            const lineIndex = plain.slice(0, Math.min(cursorOffset, plain.length)).split('\n').length - 1;
            segments.forEach((segment, index) => {
                const targetIndex = lineIndex + index;
                if (targetIndex >= lines.length) {
                    return;
                }
                lines[targetIndex] = position === 'start'
                    ? `${segment} ${lines[targetIndex]}`
                    : `${lines[targetIndex]} ${segment}`;
            });

            saveSnapshot();
            clearAllCursors(false);
            editor.innerHTML = textToSpectralHtml(lines.join('\n'));
            hydrateEditorControls(editor);
            setStatus(position === 'start'
                ? `Prepended ${segments.length} segment(s) at line starts.`
                : `Pasted ${segments.length} segment(s) line-wise.`);
            scheduleSend();
        } catch (error) {
            setStatus(`Error accessing clipboard: ${error.message}`);
        }finally{cancelDeferredEditorAction(context);}
    }

    async function readClipboardHtmlOrImageOrTextAsHtml() {
        if (navigator.clipboard && navigator.clipboard.read) {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                if (item.types.includes('text/html')) {
                    return (await item.getType('text/html')).text();
                }
            }
            for (const item of items) {
                const imageType = item.types.find(type => type.startsWith('image/'));
                if (imageType) {
                    const blob = await item.getType(imageType);
                    return `<img src="${escapeHtmlAttribute(await blobToDataUrl(blob))}" />`;
                }
            }
        }

        if (navigator.clipboard && navigator.clipboard.readText) {
            const text = await navigator.clipboard.readText();
            return text ? textToSpectralHtml(text) : '';
        }
        return '';
    }

    async function readClipboardTextLikeContent() {
        if (navigator.clipboard && navigator.clipboard.read) {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                if (item.types.includes('text/html')) {
                    return (await item.getType('text/html')).text();
                }
            }
        }
        if (navigator.clipboard && navigator.clipboard.readText) {
            return navigator.clipboard.readText();
        }
        return '';
    }

    function splitClipboardIntoSegments(content) {
        return String(content || '')
            .split(/\r?\n|\r|<br\s*\/?>|<\/p>|<\/div>/i)
            .map(segment => segment.replace(/<[^>]+>/g, '').trim())
            .filter(segment => segment.length > 0);
    }

    function getPlainProjectionOffsetForRange(range) {
        const preRange = document.createRange();
        preRange.selectNodeContents(editor);
        try {
            preRange.setEnd(range.startContainer, range.startOffset);
        } catch (error) {
            return -1;
        }
        return cleanInvisibleCharsForOffset(extractTextWithLineBreaks(preRange.cloneContents())).length;
    }

    function cleanInvisibleCharsForOffset(text) {
        return String(text || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
            .replace(/\r\n|\r/g, '\n')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n');
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result || '');
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }

    function escapeHtmlAttribute(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function keepCursorLines() {
        filterCursorLines(true);
    }

    function deleteCursorLines() {
        filterCursorLines(false);
    }

    function keepHighlightLines() {
        filterHighlightLines(true);
    }

    function deleteHighlightLines() {
        filterHighlightLines(false);
    }

    function indentSelectedLines(indent) {
        const selection = window.getSelection();
        const range = selection && selection.rangeCount ? selection.getRangeAt(0) : savedEditorRange;
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            setStatus('No editor selection available for indentation.');
            return;
        }

        if (range.collapsed) {
            tabPressedNoSelection(indent, range);
            scheduleSend();
            return;
        }

        const originalText = extractTextWithLineBreaks(range.cloneContents());
        if (!originalText) {
            return;
        }

        const textNode = document.createTextNode(indentTextLines(originalText, indent));
        range.deleteContents();
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        setStatus(indent ? 'Indented selected lines.' : 'Unindented selected lines.');
        scheduleSend();
    }

    function tabPressedNoSelection(indent, range) {
        if (!indent) {
            const deleteRange = getRangeBeforeCursor(range, 4);
            const content = deleteRange.toString();
            if (content === '    ') {
                deleteRange.deleteContents();
                normalizeRangeContainer(deleteRange);
                const selection = window.getSelection();
                selection.removeAllRanges();
                selection.addRange(range);
                savedEditorRange = range.cloneRange();
            }
            return;
        }

        const spaces = document.createTextNode('    ');
        range.insertNode(spaces);
        range.setStartAfter(spaces);
        range.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
    }

    function indentTextLines(text, indent) {
        return String(text || '').split(/\r?\n/).map(line => {
            if (indent) {
                return `    ${line}`;
            }
            return unindentTextLine(line);
        }).join('\n');
    }

    function unindentTextLine(line) {
        if (line.startsWith('    ')) {
            return line.slice(4);
        }
        if (line.startsWith('   ')) {
            return line.slice(3);
        }
        if (line.startsWith('  ')) {
            return line.slice(2);
        }
        if (line.startsWith(' ') || line.startsWith('\t')) {
            return line.slice(1);
        }
        return line;
    }

    function transformSelectedText(mode) {
        const selection = window.getSelection();
        const range = getEditorSelectionRange();
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            setStatus('No editor selection available for text transformation.');
            return;
        }

        const selectedText = extractTextWithLineBreaks(range.cloneContents());
        if (!selectedText) {
            setStatus('Selection is empty.');
            return;
        }

        const transformed = transformTextCase(selectedText, mode);
        const textNode = document.createTextNode(transformed);
        range.deleteContents();
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        setStatus(`Transformed selection: ${mode}.`);
        scheduleSend();
    }

    function wordCountSelection() {
        const range = getEditorSelectionRange();
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            setStatus('No editor selection available for word count.');
            return 0;
        }

        const selectedText = range.toString().trim();
        if (!selectedText) {
            setStatus('No text selected.');
            return 0;
        }

        const count = selectedText.split(/\s+/).length;
        setStatus(`Word count: ${count}`);
        return count;
    }

    function showIncrementIntegersPopup() {
        showTextPopup(raw => {
            const parsed = parseIncrementIntegerRequest(raw);
            if (!parsed) {
                setStatus('Use: regex, delta. Example: item\\d+, 1');
                return;
            }
            incrementIntegers(parsed.pattern, parsed.delta);
        }, 'Increment integers in regex matches (regex, delta):', '-?\\d+, 1');
    }

    function parseIncrementIntegerRequest(raw) {
        const text = String(raw || '').trim();
        if (!text) {
            return null;
        }
        const comma = text.lastIndexOf(',');
        if (comma < 0) {
            return { pattern: text, delta: 1 };
        }
        const pattern = text.slice(0, comma).trim();
        const delta = Number.parseInt(text.slice(comma + 1).trim(), 10);
        if (!pattern || !Number.isFinite(delta)) {
            return null;
        }
        return { pattern, delta };
    }

    function incrint(pattern, delta = 1) {
        return incrementIntegers(pattern, delta);
    }

    function incrementIntegers(pattern, delta) {
        let regex;
        try {
            regex = new RegExp(pattern, 'g');
        } catch (error) {
            setStatus(`Invalid regex: ${error.message}`);
            return;
        }

        const selection = window.getSelection();
        const range = getCurrentEditorSelectionRange();
        if (range && !range.collapsed && editor.contains(range.commonAncestorContainer)) {
            incrementIntegersInRange(range, regex, delta);
            setStatus(`Incremented integers in selected matches by ${delta}.`);
        } else {
            incrementIntegersInRoot(editor, regex, delta);
            setStatus(`Incremented integers in editor matches by ${delta}.`);
        }
        scheduleSend();
    }

    function incrementIntegersInRoot(root, regex, delta) {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                return isEditableTextNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
            }
        });
        let node = walker.nextNode();
        while (node) {
            node.textContent = incrementIntegersInMatches(node.textContent, regex, delta);
            node = walker.nextNode();
        }
    }

    function incrementIntegersInRange(range, regex, delta) {
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                return isEditableTextNode(node) && range.intersectsNode(node)
                    ? NodeFilter.FILTER_ACCEPT
                    : NodeFilter.FILTER_REJECT;
            }
        });
        let node = walker.nextNode();
        while (node) {
            const length = node.textContent.length;
            const start = range.startContainer === node ? range.startOffset : 0;
            const end = range.endContainer === node ? range.endOffset : length;
            const before = node.textContent.slice(0, start);
            const middle = node.textContent.slice(start, end);
            const after = node.textContent.slice(end);
            node.textContent = before + incrementIntegersInMatches(middle, regex, delta) + after;
            node = walker.nextNode();
        }
    }

    function incrementIntegersInMatches(text, userPattern, delta = 1) {
        const source = String(text || '');
        const amount = Number.parseInt(delta, 10) || 0;
        const regex = userPattern instanceof RegExp
            ? new RegExp(userPattern.source, userPattern.flags.includes('g') ? userPattern.flags : `${userPattern.flags}g`)
            : new RegExp(String(userPattern || '-?\\d+'), 'g');

        return source.replace(regex, match => bumpIntegersInsideString(match, amount));
    }

    function bumpIntegersInsideString(text, delta) {
        return String(text || '').replace(/-?\d+/g, numberText => {
            const negative = numberText[0] === '-';
            const digits = negative ? numberText.slice(1) : numberText;
            const padded = digits.length > 1 && digits[0] === '0';
            const next = Number.parseInt(numberText, 10) + delta;
            const absolute = Math.abs(next).toString();

            if (padded && next >= 0) {
                return absolute.length >= digits.length ? absolute : absolute.padStart(digits.length, '0');
            }
            if (negative && next >= 0) {
                return absolute;
            }
            return next < 0 ? `-${absolute}` : absolute;
        });
    }

    function isEditableTextNode(node) {
        const parent = node && node.parentElement;
        return Boolean(parent) && !parent.closest('button, a, textarea, #textPopup, .recording-popup, .js-command-popup');
    }

    function insertOrConvertHtml() {
        const handled = convertSelectionTextToHtml();
        if (handled === true) {
            return;
        }
        if (handled === null) {
            setStatus('Selection is outside the editor.');
            return;
        }
        showHtmlInsertPrompt();
    }

    function insertMediaFileAtSavedRange() {
        saveEditorRange();
        return openDeferredFilePicker('Media import',getInsertionRange(),{
            accept:'image/*,audio/*,video/*',collapseEnd:true
        },(context,files)=>{
            const file=files[0];
            readDeferredFile(context,file,'data',(result,range)=>{
                const dataURL=result||'';
                const isVideo=/^video\//i.test(file.type)||String(dataURL).startsWith('data:video/');
                const isAudio=/^audio\//i.test(file.type)||String(dataURL).startsWith('data:audio/');
                if(/^image\//i.test(file.type)||String(dataURL).startsWith('data:image/')){
                    const image=document.createElement('img');image.src=dataURL;image.alt=file.name;
                    insertCapturedMedia(image,range);
                    setStatus('Inserted image file: '+file.name);
                    return;
                }
                if(!isVideo&&!isAudio){setStatus('Unsupported media file: '+file.name);return;}
                const media=document.createElement(isVideo?'video':'audio');media.controls=true;
                media.setAttribute('data-spectral-media-name',file.name);
                if(isVideo){
                    media.preload='metadata';media.setAttribute('data-spectral-video-src',dataURL);
                    media.src=URL.createObjectURL(dataUrlToBlob(dataURL));
                    media.setAttribute('style','max-width: 100%; width: 360px; height: auto; display: inline-block; background: #000;');
                }else{
                    media.src=dataURL;media.setAttribute('style','width: 120px; height: 28px; background: #aafba2;');
                }
                insertCapturedMedia(media,range);
                setStatus('Inserted media file: '+file.name);
            });
        });
    }

    async function insertSvg(indexOrFilename, indexedFilename) {
        saveEditorRange();
        const hasIndex = arguments.length > 1;
        const filename = hasIndex ? indexedFilename : indexOrFilename;
        if (hasIndex || filename !== undefined) {
            if (typeof filename !== 'string' || !filename.trim()) {
                throw new Error('insertSvg requires a non-empty SVG file path.');
            }

            const range = hasIndex ? rangeFromIndex(indexOrFilename) : getInsertionRange() || document.createRange();
            if (!range) {
                throw new Error('Invalid index for insertSvg: ' + indexOrFilename);
            }
            if (!editor.contains(range.commonAncestorContainer)) {
                range.selectNodeContents(editor);
                range.collapse(false);
            }
            const context=captureDeferredEditorAction('SVG file read',range,{collapseEnd:true});
            try{
                const svg=parseSvgText(await readSvgFileFromHost(filename));
                const target=claimDeferredEditorAction(context);
                if(!target)throw Error('The SVG insertion position changed; retry.');
                insertCapturedMedia(svg,target);hydrateEditorControls(editor);
                const message='Inserted inline SVG: '+filename;setStatus(message);return message;
            }finally{cancelDeferredEditorAction(context);}
        }

        openDeferredFilePicker('SVG import',getInsertionRange(),{accept:'.svg,image/svg+xml',collapseEnd:true},(context,files)=>{
            const file=files[0];
            readDeferredFile(context,file,'text',(result,range)=>{
                const svg=parseSvgText(result||'');
                insertCapturedMedia(svg,range);hydrateEditorControls(editor);
                setStatus('Inserted inline SVG: '+file.name);
            });
        });
        return 'Select an SVG file to insert.';
    }

    // Trusted local plugin helper: the PlantUML plugin owns the captured
    // insertion lease across both its prompt and the asynchronous renderer.
    function beginDeferredSvgInsertion() {
        return captureDeferredEditorAction('PlantUML SVG',getInsertionRange(),{collapseEnd:true});
    }

    function completeDeferredSvgInsertion(context,svgText) {
        const svg=parseSvgText(svgText),range=claimDeferredEditorAction(context);
        if(!range)throw Error('PlantUML insertion target changed; retry.');
        insertCapturedMedia(svg,range);hydrateEditorControls(editor);
        return svg;
    }

    function insertSvgCode(index, svgText) {
        const targetRange = rangeFromIndex(index);
        if (!targetRange) {
            setStatus(`Invalid index for insertSvgCode: ${index}`);
            return null;
        }

        try {
            const svg = parseSvgText(svgText);
            giveNewSpectralMediaId(svg, editor);
            targetRange.collapse(false);
            insertNodeAtRange(svg, targetRange);
            hydrateEditorControls(editor);
            setStatus(`Inserted inline SVG at ${index}.`);
            scheduleSend();
            return svg;
        } catch (error) {
            setStatus(`Could not insert SVG code: ${error.message}`);
            return null;
        }
    }

    async function insertSvgFile(index, filename) {
        const targetIndex = String(index || '').trim();
        const original=rangeFromIndex(targetIndex);
        if(!original){setStatus(`Invalid index for insertSvgFile: ${index}`);return null;}
        let context;
        try{
            context=captureDeferredEditorAction('Indexed SVG file read',original,{collapseEnd:true});
            const svg=parseSvgText(await readSvgFileFromHost(filename));
            const range=claimDeferredEditorAction(context);
            if(!range)return null;
            insertCapturedMedia(svg,range);hydrateEditorControls(editor);
            setStatus(`Inserted inline SVG at ${targetIndex}.`);return svg;
        }catch(error){setStatus(`Could not insert SVG file: ${error.message}`);return null;}
        finally{cancelDeferredEditorAction(context);}
    }

    function readSvgFileFromHost(filename) {
        const requestId = `svg_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                pendingSvgFileReads.delete(requestId);
                reject(new Error('Timed out waiting for SVG file read.'));
            }, 15000);

            pendingSvgFileReads.set(requestId, { resolve, reject, timeout });
            vscode.postMessage({
                type: 'readSvgFile',
                requestId,
                filename: String(filename || '')
            });
        });
    }

    function handleSvgFileReadResult(message) {
        const pending = pendingSvgFileReads.get(message.requestId);
        if (!pending) {
            return;
        }
        pendingSvgFileReads.delete(message.requestId);
        window.clearTimeout(pending.timeout);
        if (message.ok) {
            pending.resolve(String(message.text || ''));
        } else {
            pending.reject(new Error(message.error || 'SVG file read failed.'));
        }
    }

    function readFileContent(filename) {
        const requestId = `file_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                pendingFileContentReads.delete(requestId);
                reject(new Error('Timed out waiting for file read.'));
            }, 15000);

            pendingFileContentReads.set(requestId, { resolve, reject, timeout });
            vscode.postMessage({
                type: 'readFileContent',
                requestId,
                filename: String(filename || '')
            });
        });
    }

    function handleFileContentReadResult(message) {
        const pending = pendingFileContentReads.get(message.requestId);
        if (!pending) {
            return;
        }
        pendingFileContentReads.delete(message.requestId);
        window.clearTimeout(pending.timeout);
        if (message.ok) {
            pending.resolve(String(message.text || ''));
        } else {
            pending.reject(new Error(message.error || 'File read failed.'));
        }
    }

    function renderPlantUmlSvg(options = {}) {
        const requestId = `plantuml_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                pendingPlantUmlRenders.delete(requestId);
                reject(new Error('Timed out waiting for PlantUML render.'));
            }, 45000);

            pendingPlantUmlRenders.set(requestId, { resolve, reject, timeout });
            vscode.postMessage({
                type: 'renderPlantUmlSvg',
                requestId,
                filename: options && options.filename ? String(options.filename) : '',
                source: options && options.source ? String(options.source) : ''
            });
        });
    }

    function handlePlantUmlSvgResult(message) {
        const pending = pendingPlantUmlRenders.get(message.requestId);
        if (!pending) {
            return;
        }
        pendingPlantUmlRenders.delete(message.requestId);
        window.clearTimeout(pending.timeout);
        if (message.ok) {
            pending.resolve(String(message.svg || ''));
        } else {
            pending.reject(new Error(message.error || 'PlantUML render failed.'));
        }
    }

    function insertNodeAtRange(node, range) {
        if (!node || !range) {
            return null;
        }
        range.deleteContents();
        range.insertNode(node);
        range.setStartAfter(node);
        range.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        return node;
    }

    function parseSvgText(svgText) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(String(svgText || ''), 'image/svg+xml');
        const parseError = doc.querySelector('parsererror');
        if (parseError) {
            throw new Error(parseError.textContent.trim() || 'Invalid SVG file.');
        }

        const svg = doc.documentElement;
        if (!svg || svg.localName.toLowerCase() !== 'svg') {
            throw new Error('Selected file does not contain an SVG root element.');
        }

        return sanitizeImportedSvg(document.importNode(svg, true));
    }

    function sanitizeImportedSvg(svg) {
        if (!svg) {
            return null;
        }
        svg.querySelectorAll('script').forEach(node => node.remove());
        [svg, ...svg.querySelectorAll('*')].forEach(element => {
            Array.from(element.attributes).forEach(attribute => {
                const name = attribute.name;
                const value = attribute.value || '';
                if (/^on/i.test(name) || (/href$/i.test(name) && /^\s*javascript:/i.test(value))) {
                    element.removeAttribute(name);
                }
            });
        });
        if (!svg.getAttribute('xmlns')) {
            svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        }
        svg.setAttribute('data-spectral-inline-svg', '1');
        svg.style.maxWidth = svg.style.maxWidth || '100%';
        svg.style.height = svg.style.height || 'auto';
        return svg;
    }

    function moveSvg(index) {
        const svg = getSvgAtOrNearestCaret();
        if (!svg) {
            setStatus('No SVG found near the current caret.');
            return null;
        }

        const targetRange = rangeFromIndex(index);
        if (!targetRange) {
            setStatus(`Invalid index for moveSvg: ${index}`);
            return null;
        }
        if (svg.contains(targetRange.startContainer)) {
            setStatus('Cannot move an SVG to a position inside itself.');
            return null;
        }

        const marker = document.createComment('spectral-move-svg-target');
        targetRange.insertNode(marker);
        marker.parentNode.insertBefore(svg, marker);
        marker.remove();

        const after = document.createRange();
        after.setStartAfter(svg);
        after.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(after);
        savedEditorRange = after.cloneRange();
        hydrateEditorControls(editor);
        setStatus(`Moved SVG to ${index}.`);
        scheduleSend();
        return svg;
    }

      function buildEditorSvgMarkup() {
        const svgs = Array.from(editor.querySelectorAll('svg')).filter(svg => !svg.parentElement.closest('svg'));
        if (!svgs.length) return { markup: '', count: 0 };

        const parseLen = (v) => {
          if (v == null) return null;
          const n = parseFloat(String(v));
          return Number.isFinite(n) ? n : null;
        };

        const cloneAndTrimSvg = (svg) => {
          const clone = svg.cloneNode(true);
          clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
          const isRenderable = (el) => {
            if (!(el instanceof SVGGraphicsElement)) return false;
            const tag = (el.tagName || '').toLowerCase();
            if (tag === 'svg' || tag === 'defs' || tag === 'clippath' || tag === 'mask' || tag === 'marker' || tag === 'pattern') return false;
            return true;
          };

          // Compute bounds from rendered client rects, then map back to SVG user units.
          // This is more robust for nested transforms/groups (e.g., Graphviz output).
          let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
          let found = false;
          const elements = svg.querySelectorAll('*');
          const screenCTM = svg.getScreenCTM();
          const inv = screenCTM ? screenCTM.inverse() : null;
          const toSvgPoint = (cx, cy) => {
            const p = svg.createSVGPoint();
            p.x = cx;
            p.y = cy;
            return p.matrixTransform(inv);
          };

          if (inv) {
            elements.forEach(el => {
              if (!isRenderable(el)) return;

              const r = el.getBoundingClientRect();
              if (!r || (!r.width && !r.height)) return;

              const p1 = toSvgPoint(r.left, r.top);
              const p2 = toSvgPoint(r.right, r.top);
              const p3 = toSvgPoint(r.left, r.bottom);
              const p4 = toSvgPoint(r.right, r.bottom);
              const xs = [p1.x, p2.x, p3.x, p4.x];
              const ys = [p1.y, p2.y, p3.y, p4.y];

              found = true;
              minX = Math.min(minX, ...xs);
              minY = Math.min(minY, ...ys);
              maxX = Math.max(maxX, ...xs);
              maxY = Math.max(maxY, ...ys);
            });
          }

          let w = null;
          let h = null;
          if (found && isFinite(minX) && isFinite(minY) && isFinite(maxX) && isFinite(maxY) && maxX > minX && maxY > minY) {
            const pad = 2;
            const x = minX - pad;
            const y = minY - pad;
            w = (maxX - minX) + pad * 2;
            h = (maxY - minY) + pad * 2;
            clone.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
            clone.setAttribute('width', String(Math.ceil(w)));
            clone.setAttribute('height', String(Math.ceil(h)));
          } else {
            w = parseLen(clone.getAttribute('width'));
            h = parseLen(clone.getAttribute('height'));
            if ((w == null || h == null) && clone.hasAttribute('viewBox')) {
              const vb = clone.getAttribute('viewBox').trim().split(/\s+|,/).map(Number);
              if (vb.length === 4) {
                w = w ?? vb[2];
                h = h ?? vb[3];
              }
            }
          }

          return { clone, width: w, height: h, found };
        };

        let markup = '';
        if (svgs.length === 1) {
          const { clone } = cloneAndTrimSvg(svgs[0]);
          markup = clone.outerHTML;
        } else {
          const combined = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          combined.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

          let yOffset = 0;
          let maxW = 0;
          const gap = 0;

          svgs.forEach(svg => {
            const { clone, width, height } = cloneAndTrimSvg(svg);
            const w = Number.isFinite(width) ? width : parseLen(svg.getAttribute('width')) || 0;
            const h = Number.isFinite(height) ? height : parseLen(svg.getAttribute('height')) || 0;

            clone.setAttribute('x', '0');
            clone.setAttribute('y', String(yOffset));
            if (w) clone.setAttribute('width', String(Math.ceil(w)));
            if (h) clone.setAttribute('height', String(Math.ceil(h)));

            combined.appendChild(clone);
            maxW = Math.max(maxW, w || 0);
            yOffset += (h || 0) + gap;
          });

          combined.setAttribute('width', String(Math.ceil(maxW)));
          combined.setAttribute('height', String(Math.ceil(Math.max(0, yOffset - gap))));
          combined.setAttribute('viewBox', `0 0 ${Math.ceil(maxW)} ${Math.ceil(Math.max(0, yOffset - gap))}`);
          markup = combined.outerHTML;
        }

        markup = markup
          .replace(/\u00A0/g, ' ')
          .replace(/&nbsp;/g, ' ');

        return { markup, count: svgs.length };
      }

    function svgNumber(value) {
      const n = parseFloat(String(value));
      return Number.isFinite(n) ? n : null;
    }

    function svgFormatNumber(value) {
      if (!Number.isFinite(value)) return '0';
      return String(Math.round(value * 1000) / 1000);
    }

    function svgMatrixToAttribute(matrix) {
      return `matrix(${[
        matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f
      ].map(svgFormatNumber).join(' ')})`;
    }

    function ensureSvgViewBox(svg) {
      if (svg.hasAttribute('viewBox')) return;

      const width = svgNumber(svg.getAttribute('width'));
      const height = svgNumber(svg.getAttribute('height'));
      if (width != null && height != null && width > 0 && height > 0) {
        svg.setAttribute('viewBox', `0 0 ${svgFormatNumber(width)} ${svgFormatNumber(height)}`);
        return;
      }

      try {
        const bbox = svg.getBBox();
        if (bbox && bbox.width > 0 && bbox.height > 0) {
          svg.setAttribute('viewBox', `${svgFormatNumber(bbox.x)} ${svgFormatNumber(bbox.y)} ${svgFormatNumber(bbox.width)} ${svgFormatNumber(bbox.height)}`);
        }
      } catch (_) {
        // Some SVGs have no measurable graphics yet; later commands will report the failure.
      }
    }

    function ensureSvgTransformRoot(svg) {
      let group = Array.from(svg.children).find(child =>
        child.namespaceURI === 'http://www.w3.org/2000/svg' &&
        child.tagName.toLowerCase() === 'g' &&
        child.getAttribute('data-spectral-svg-transform-root') === 'true'
      );
      if (group) return group;

      group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      group.setAttribute('data-spectral-svg-transform-root', 'true');

      const retainedRootTags = new Set(['defs', 'style', 'title', 'desc', 'metadata']);
      const movable = Array.from(svg.childNodes).filter(node => {
        if (node.nodeType !== Node.ELEMENT_NODE) return node.textContent && node.textContent.trim();
        return !retainedRootTags.has(node.tagName.toLowerCase());
      });

      movable.forEach(node => group.appendChild(node));
      svg.appendChild(group);
      return group;
    }

    function svgCurrentMatrix(svg, group) {
      const base = svg.createSVGMatrix();
      const consolidated = group.transform && group.transform.baseVal
        ? group.transform.baseVal.consolidate()
        : null;
      return consolidated ? consolidated.matrix : base;
    }

    function svgTransformedBounds(svg, bbox, matrix) {
      const corners = [
        [bbox.x, bbox.y],
        [bbox.x + bbox.width, bbox.y],
        [bbox.x, bbox.y + bbox.height],
        [bbox.x + bbox.width, bbox.y + bbox.height]
      ].map(([x, y]) => {
        const point = svg.createSVGPoint();
        point.x = x;
        point.y = y;
        return point.matrixTransform(matrix);
      });

      const xs = corners.map(point => point.x);
      const ys = corners.map(point => point.y);
      return {
        minX: Math.min(...xs),
        minY: Math.min(...ys),
        maxX: Math.max(...xs),
        maxY: Math.max(...ys)
      };
    }

    function setSvgBoundsToFit(svg, bounds) {
      const pad = 2;
      const x = bounds.minX - pad;
      const y = bounds.minY - pad;
      const width = (bounds.maxX - bounds.minX) + pad * 2;
      const height = (bounds.maxY - bounds.minY) + pad * 2;
      if (!(width > 0 && height > 0)) return;

      svg.setAttribute('viewBox', `${svgFormatNumber(x)} ${svgFormatNumber(y)} ${svgFormatNumber(width)} ${svgFormatNumber(height)}`);
      svg.setAttribute('width', String(Math.ceil(width)));
      svg.setAttribute('height', String(Math.ceil(height)));
    }

    function transformInlineSvgs(transformFactory, statusVerb) {
      const svgs = Array.from(document.querySelectorAll('#editor svg'))
        .filter(svg => !(svg.parentElement && svg.parentElement.closest('svg')));
      if (!svgs.length) {
        setStatus(`No inline SVG found to ${statusVerb}.`);
        return 0;
      }

      let transformed = 0;
      svgs.forEach(svg => {
        try {
          const bounds = svg.getBBox();
          if (!(bounds.width > 0 && bounds.height > 0)) return;
          if (!transformed) saveSnapshot();
          ensureSvgViewBox(svg);
          const group = ensureSvgTransformRoot(svg);
          const bbox = group.getBBox();
          if (!bbox || bbox.width <= 0 || bbox.height <= 0) return;

          const currentMatrix = svgCurrentMatrix(svg, group);
          const currentBounds = svgTransformedBounds(svg, bbox, currentMatrix);
          const cx = (currentBounds.minX + currentBounds.maxX) / 2;
          const cy = (currentBounds.minY + currentBounds.maxY) / 2;
          const additionalMatrix = transformFactory(svg, cx, cy);
          const newMatrix = additionalMatrix.multiply(currentMatrix);
          const newBounds = svgTransformedBounds(svg, bbox, newMatrix);

          group.setAttribute('transform', svgMatrixToAttribute(newMatrix));
          setSvgBoundsToFit(svg, newBounds);
          transformed++;
        } catch (err) {
          console.warn('SVG transform failed:', err, svg);
        }
      });

      if (transformed) scheduleSend();
      setStatus(transformed
        ? `${transformed} SVG(s) ${statusVerb}.`
        : `No measurable inline SVG graphics found to ${statusVerb}.`);
      return transformed;
    }

    function svgrotate(angleDegrees) {
      const angle = Number(angleDegrees);
      if (!Number.isFinite(angle)) {
        setStatus('svgrotate(angle): angle must be a number of degrees.');
        return 0;
      }

      return transformInlineSvgs((svg, cx, cy) =>
        svg.createSVGMatrix()
          .translate(cx, cy)
          .rotate(-angle)
          .translate(-cx, -cy),
        `rotated counterclockwise by ${angle} degree(s)`
      );
    }

    function svgscale(factor) {
      const scale = Number(factor);
      if (!(Number.isFinite(scale) && scale > 0)) {
        setStatus('svgscale(factor): factor must be a positive number.');
        return 0;
      }

      return transformInlineSvgs((svg, cx, cy) =>
        svg.createSVGMatrix()
          .translate(cx, cy)
          .scale(scale)
          .translate(-cx, -cy),
        `scaled by ${scale}`
      );
    }

    function getSvgAtOrNearestCaret() {
        const range = getEditorSelectionRange();
        if (!range) {
            return null;
        }

        const container = range.startContainer.nodeType === Node.ELEMENT_NODE
            ? range.startContainer
            : range.startContainer.parentNode;
        const containingSvg = container && container.closest ? container.closest('svg') : null;
        if (containingSvg && editor.contains(containingSvg)) {
            return containingSvg;
        }

        const svgs = Array.from(editor.querySelectorAll('svg'));
        if (!svgs.length) {
            return null;
        }

        const caretOffset = plainOffsetForRangeStart(range);
        let best = svgs[0];
        let bestDistance = Number.POSITIVE_INFINITY;
        svgs.forEach(svg => {
            const offset = plainOffsetBeforeNode(svg);
            const distance = offset < 0 ? Number.POSITIVE_INFINITY : Math.abs(offset - caretOffset);
            if (distance < bestDistance) {
                best = svg;
                bestDistance = distance;
            }
        });
        return best;
    }

    function plainOffsetBeforeNode(targetNode) {
        if (!targetNode || !editor.contains(targetNode)) {
            return -1;
        }
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.setEndBefore(targetNode);
        return extractTextWithLineBreaks(range.cloneContents()).replace(/\r\n|\r/g, '\n').length;
    }

    function replaceImagesInSelectionWithButtons() {
        const selection = window.getSelection();
        const range = selection && selection.rangeCount ? selection.getRangeAt(0) : savedEditorRange;
        if (!range || range.collapsed || !editor.contains(range.commonAncestorContainer)) {
            setStatus('No selected editor range with images.');
            return;
        }

        const images = Array.from(editor.querySelectorAll('img')).filter(img => {
            try {
                return range.intersectsNode(img);
            } catch {
                return false;
            }
        });
        if (!images.length) {
            setStatus('No images found in selection.');
            return;
        }

        let replaced = 0;
        images.reverse().forEach(img => {
            img.replaceWith(makeImageButtonFromImg(img));
            replaced += 1;
        });
        hydrateEditorControls(editor);
        setStatus(`Replaced ${replaced} image${replaced === 1 ? '' : 's'} with reveal button${replaced === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function showImageScalingPopup() {
        showTextPopup(value => {
            const scale = Number.parseFloat(String(value || '').trim());
            if (!Number.isFinite(scale) || scale <= 0) {
                setStatus('Image scale must be a positive number.');
                return;
            }
            applyImageScaling(scale);
        }, 'Scale images (%):', '50');
    }

    function applyImageScaling(scale) {
        const images = selectedImages();
        if (images.length) {
            images.forEach(img => scaleImageElement(img, scale));
            setStatus(`Scaled ${images.length} selected image${images.length === 1 ? '' : 's'} to ${scale}%.`);
            scheduleSend();
            return;
        }

        const nearest = nearestImageToSavedRange();
        if (!nearest) {
            setStatus('No selected or nearby image found.');
            return;
        }
        scaleImageElement(nearest, scale);
        setStatus(`Scaled nearest image to ${scale}%.`);
        scheduleSend();
    }

    function selectedImages() {
        const selection = window.getSelection();
        const range = selection && selection.rangeCount ? selection.getRangeAt(0) : savedEditorRange;
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            return [];
        }
        return Array.from(editor.querySelectorAll('img')).filter(img => {
            try {
                return range.intersectsNode(img);
            } catch {
                return false;
            }
        });
    }

    function nearestImageToSavedRange() {
        return SpectralImageAnnotation.nearest(savedEditorRange);
    }

    function editNearestImageAnnotation() {
        return SpectralImageAnnotation.open(nearestImageToSavedRange(), setStatus);
    }

    function scaleImageElement(img, scale) {
        const currentWidth = Number.parseFloat(img.getAttribute('width')) || img.naturalWidth || img.getBoundingClientRect().width;
        if (currentWidth > 0) {
            img.setAttribute('width', String(Math.max(1, Math.round(currentWidth * (scale / 100)))));
        } else {
            img.style.maxWidth = `${scale}%`;
        }
        img.removeAttribute('height');
        img.style.height = 'auto';
        syncImageMapFor(img);
    }

    function makeImageButtonFromImg(imgEl) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'image-button-reveal';
        button.title = 'Show original image';
        button.textContent = imageButtonLabel(imgEl);
        button.setAttribute('data-imghtml', base64EncodeUtf8(imgEl.outerHTML));
        button.setAttribute('onclick', 'showImageFromButton(this)');
        button.addEventListener('click', () => showImageFromButton(button));
        return button;
    }

    function imageButtonLabel(imgEl) {
        const width = imgEl.getAttribute('width') || imgEl.naturalWidth || '';
        const height = imgEl.getAttribute('height') || imgEl.naturalHeight || '';
        return width && height ? `image ${width}x${height}` : 'image';
    }

    function showImageFromButton(button) {
        ensureImageViewer();
        imageViewerBody.innerHTML = base64DecodeUtf8(button.getAttribute('data-imghtml') || '');
        imageViewerPopup.style.display = 'block';
    }

    function ensureImageViewer() {
        if (imageViewerPopup) {
            return;
        }
        imageViewerPopup = document.createElement('div');
        imageViewerPopup.className = 'image-viewer-popup';
        const header = document.createElement('div');
        header.className = 'image-viewer-header';
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', () => {
            imageViewerPopup.style.display = 'none';
        });
        header.appendChild(closeButton);
        imageViewerBody = document.createElement('div');
        imageViewerBody.className = 'image-viewer-body';
        imageViewerPopup.appendChild(header);
        imageViewerPopup.appendChild(imageViewerBody);
        document.body.appendChild(imageViewerPopup);
    }

    function showHelpPopup() {
        ensureHelpPopup();
        helpPopup.style.display = 'block';
    }

    function commandHelpSections() {
        return [
            {
                title: 'Remote content control',
                commands: [
                    ['insertHtml("end", "report.html")', 'Insert a UTF-8 HTML file; paths are relative to the source document.'],
                    ['insertHtmlString("1.0", "<p id=\"summary\">Hello</p>")', 'Insert HTML directly with a stable ID for later updates.'],
                    ['insertTextFromFile("end", "notes.txt", 3)', 'Insert literal UTF-8 text; optional background is a swatch 1–7, CSS color or RGB array.'],
                    ['getHtmlElement("summary") / listHtmlElements()', 'Read an element as outer HTML or list editor element descriptors.'],
                    ['setHtmlElement("summary", "Updated HTML") / removeHtmlElement("summary")', 'Replace inner content or remove an editor element, with snapshot undo.'],
                    ['getHtml() / getText() / getIndexedText() / getDocumentInfo()', 'Query portable HTML, source projection, index projection and document identity.'],
                    ['saveDocument() / Spectral.save()', 'Save source and companion; resolve after host writes finish. TCP save() means this too; interactive save() remains a snapshot.']
                ]
            },
            {
                title: 'Core',
                commands: [
                    ['cmdhelp()', 'Show this command reference.'],
                    ['commands(\"diff\", { includeBuiltIns: false })', 'List matching editor/plugin commands. Options: maxDepth, format: names/tagged/entries.'],
                    ['resetCommandBaseline()', 'Mark the current commands as the baseline for subsequent discovery.'],
                    ['snippetToGetGithubDiffContent()', 'Return the browser-console snippet for copying GitHub diff HTML.'],
                    ['quickfixGitHubDiff()', 'Snapshot and rebuild pasted GitHub diff rows as readable colored lines.'],
                    ['fixGitHubDiffLayout()', 'Repair the layout of a pasted diff-content-parent table without flattening it.'],
                    ['geminitolatex()', 'Copy Gemini content as LaTeX while preserving dollar-delimited math.'],
                    ['importFiles() / exportHtmlCopy()', 'Insert chosen files at the saved selection, or export a separate HTML copy.'],
                    ['svgrotate(90) / svgscale(2)', 'Rotate counterclockwise or scale all inline diagrams. Undo restores the snapshot.'],
                    ['svg2clipboard() / savesvg()', 'Copy SVG markup or choose a file for export. Multiple diagrams are stacked.'],
                    ['svgtext("label") / delete_svg_text()', 'Click an inline SVG to place or remove a text label.'],
                    ['edit_svg_text()', 'Edit selected SVG text, or Alt-click any inline SVG label to edit it.'],
                    ['delgraphics() / delgraphics_included()', 'Pick two corners to delete overlapping or fully enclosed SVG graphics. Escape cancels.'],
                    ['F8 / F9', 'Collect clicked tokens on the clipboard / annotate the nearest image. Escape cancels picking.'],
                    ['wordbridge(" -.")', 'Customize double-click token connectors. Choose a preset under Options to reset.'],
                    ['diffhl("sline", 1, 2)', 'Compare highlighter groups by line, word or character. Prefix the mode with s to sort.'],
                    ['darken() / darken(false)', 'Enable or disable the dark view.'],
                    ['tolatex()', 'Copy the editor as LaTeX.'],
                    ['slideTemplate(3, { replace: false })', 'Append three linked slide headings. The default replaces the editor.'],
                    ['instrjava(1000)', 'Snapshot the document and replace it with instrumented plain Java source.'],
                    ['link("target-id")', 'Link selected text or pick two corners on one image.'],
                    ['hideCmd()', 'Hide the bottom JS command bar.'],
                    ['scrollToTop()', 'Scroll the editor view to the top of the content.'],
                    ['placeCursorAtEnd()', 'Move the insertion caret to the end of the editor.'],
                    ['scrollToBottom()', 'Scroll the editor view to the bottom of the content.'],
                    ['Spectral.commandNames()', 'List plugin commands registered with Spectral.registerCommand().'],
                    ['yy, yy(10)', 'Yank/copy the current line or next N lines. Older form 10y also works.'],
                    ['dd, dd(10)', 'Delete and yank the current line or next N lines. Older form 10d also works.'],
                    ['py', 'Paste clipboard content at the start of the next line.'],
                    ['yp, yp(10)', 'Yank current line or next N lines, then paste them after the current line.'],
                    ['clear()', 'Clear temporary highlights.'],
                    ['reflow(60)', 'Rewrap selected text near the requested column.'],
                    ['copySelectionOuterHtmlToClipboard()', 'Copy the current editor selection as literal UTF-8 HTML source. F6 runs the same command.'],
                    ['sanitizeHtml()', 'Guarded line-break normalization; refuses source or rich changes. Not a security sanitizer.'],
                    ['normalizeEditorDom()', 'Lightly clean editor DOM after span-heavy edits without full HTML reparse.'],
                    ['deleteEmptyLines()', 'Delete whitespace-only editor lines. Alias: delete_empty_lines().']
                ]
            },
            {
                title: 'Notes',
                commands: [
                    ['createNote("3.7", "note text")', 'Create a note button at a line.character, line.end, or end index.'],
                    ['searchnotes("text", { showResults: true })', 'Search across embedded notes; click a result to jump to its note. Strings are case-insensitive by default.'],
                    ['searchnotes(/error|fail/i)', 'Search notes with a RegExp. Options: regex, caseSensitive, showResults, colid, color.'],
                    ['diffnotes()', 'Click two note buttons and compare their contents. F7 starts the same mode.'],
                    ['diffnotes({ granularity: "word" })', 'Compare notes by word; use "line", "word", or "char".'],
                    ['setDiffContext(2, 2)', 'Show changed lines plus context in line note diffs.'],
                    ['clearDiffContext()', 'Clear line-diff context.']
                ]
            },
            {
                title: 'Brace Blocks',
                commands: [
                    ['block_color(3, ["TODO"])', 'Color top-level brace blocks whose text matches every regex.'],
                    ['block_color("sel", ["TODO", "-done"])', 'Select matching brace blocks; prefix string regexes with - to negate them.'],
                    ['nested_block_color(1, 2, ["if", "return"])', 'Color matching brace blocks at nesting level 1.'],
                    ['nested_block_color(2, "#ccffdd", ["case"], 10, 80)', 'Only scan lines 10 through 80 for level-2 brace blocks.']
                ]
            },
            {
                title: 'Text',
                commands: [
                    ['insertTextAtIndex("3.7", "text")', 'Insert text at an explicit index.'],
                    ['inserText("end", "text")', 'Short alias for insertTextAtIndex().'],
                    ['getIndex()', 'Show the current caret index and copy it to the clipboard.'],
                    ['getEditorSelectionText()', 'Return selected editor text, or null when there is no saved/live selection.'],
                    ['getEditorSelectionHtml()', 'Return selected editor HTML, or null when there is no saved/live selection.'],
                    ['showTextPopup(getEditorSelectionText())', 'Show text in a searchable read-only popup with a Close button.'],
                    ['readFileContent("file.txt")', 'Read a file through the extension host and return its text.'],
                    ['processTextInput("Title", "Prompt", callback)', 'Show a multiline text input dialog and invoke callback(text).'],
                    ['processMultipleStringInputs("Title", ["a", "b"], callback)', 'Show named text fields and invoke callback(a, b).'],
                    ['hl("TODO", 2)', 'Highlight regex matches with search-bar color id 1..7.'],
                    ['sub("foo", "bar", "i", 3, 8)', 'Regex substitution, optionally constrained to inclusive line numbers. Use "s" for case-sensitive.'],
                    ['fsub(2, "foo", "bar", "s", 3, 8)', 'Substitute only inside spans highlighted with color id 2.'],
                    ['uc, lc, tc', 'Uppercase, lowercase, or titlecase selected text.'],
                    ['camel, snake, kebab', 'Convert selected text case.'],
                    ['mdrender()', 'Render Markdown in the editor.'],
                    ['incrint("-?\\\\d+", 1)', 'Increment integers inside regex matches.']
                ]
            },
            {
                title: 'Input Dialogs',
                commands: [
                    ['processTextInput("Insert Text", "Text", text => Spectral.inserText("end", text))', 'Show a multiline text area and pass its text to the callback.'],
                    ['processStringInput("Go To", "Index", index => selectRangeByIndex(index, index))', 'Show a single-line text input and pass the entered value to the callback.'],
                    ['processMultipleStringInputs("Create Note", ["index", "text", "label"], (index, text, label) => Spectral.createNote(index, text, label))', 'Show several named inputs and pass values positionally to the callback.'],
                    ['await processTextInput("Text", "Text", text => console.log(text))', 'The dialog helpers also return a Promise resolving to entered values, or null on Cancel.']
                ]
            },
            {
                title: 'SVG And Graphics',
                commands: [
                    ['insertSvg()', 'Open an SVG file and insert it inline at the current editor caret.'],
                    ['insertSvg("diagram.svg")', 'Read an SVG file and insert it inline at the current editor caret.'],
                    ['insertSvg("2.3", "diagram.svg")', 'Read an SVG file and insert it inline at a line.character index.'],
                    ['insertSvgCode("2.3", svgText)', 'Insert inline SVG markup at an explicit index.'],
                    ['insertSvgFile("2.3", "diagram.svg")', 'Read an SVG file through the extension host and insert it at an explicit index.'],
                    ['moveSvg("2.3")', 'Move the SVG containing or nearest the caret to line 2, character offset 3.'],
                    ['plantuml("diagram.puml")', 'Plugin command: render a PlantUML file, selection, or prompted text to inline SVG.']
                ]
            }
        ];
    }

    function renderCommandHelpHtml() {
        return commandHelpSections().map(section => {
            const rows = section.commands.map(([command, description]) =>
                `<tr><td><code>${escapeHtml(command)}</code></td><td>${escapeHtml(description)}</td></tr>`).join('');
            return `<h3>${escapeHtml(section.title)}</h3><table>${rows}</table>`;
        }).join('');
    }

    function cmdhelp() {
        ensureHelpPopup();
        helpPopup.querySelector('.help-popup-body').innerHTML = renderCommandHelpHtml();
        helpPopup.style.display = 'block';
        ensurePopupTextSearchControls(helpPopup, helpPopup.querySelector('.help-popup-body'), helpPopup.querySelector('.help-popup-body'));
    }

    function ensureHelpPopup() {
        if (helpPopup) {
            return;
        }
        helpPopup = document.createElement('div');
        helpPopup.className = 'help-popup';
        const header = document.createElement('div');
        header.className = 'help-popup-header';
        const title = document.createElement('strong');
        title.textContent = 'Spectral Web Commands';
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', () => {
            stopPopupSpeech('helpPopupBody');
            helpPopup.style.display = 'none';
        });
        header.appendChild(title);
        header.appendChild(closeButton);

        const body = document.createElement('div');
        body.id = 'helpPopupBody';
        body.className = 'help-popup-body';
        body.innerHTML = `<pre>${escapeHtml([
            'Ctrl+S            Save source and companion HTML layer',
            'Ctrl+Alt+Shift+R   Refresh rich view from saved source (safe merge)',
            'Ctrl+i            Insert HTML / convert selected literal HTML',
            'Ctrl+m            Insert note',
            'Ctrl+q            Open JS command popup',
            'F6                Copy selected editor HTML source',
            'F7                Diff two note buttons',
            'Ctrl+l            Record audio into the editor',
            'Ctrl+b            Toggle all toolbars',
            'Render MD         Convert editor Markdown into rich HTML',
            'Copy MD           Copy selection/editor as Markdown',
            '+ SVG             Insert an inline SVG file at the caret',
            'JS Cmd            Run JavaScript command in webview',
            'getIndex()        Show and copy current caret index',
            'cmdhelp           Show command reference',
            'Incr Int          Increment integers inside regex matches',
            'Ctrl+1..7         Send selection to regex search box',
            'Ctrl+Alt+1        Add explanation around selection',
            'Ctrl+Alt+/        Multi-regex highlight popup',
            'Ctrl+Alt+S        Save local snapshot',
            'Ctrl+Alt+z/y      Undo/redo local snapshot',
            'Ctrl+Alt+c        Clear temporary highlights',
            'Ctrl+Alt+b        Move to the nearest enclosing opening brace',
            'Ctrl+Alt+m        Match brackets and quotes',
            'Ctrl+Alt+l        Record webcam video into the editor',
            'Ctrl+Alt+n        Toggle transient line numbers',
            'Ctrl+Alt+P        Iconize selected images',
            'Ctrl+Alt+q        Attach embedded file',
            'Ctrl+Alt+r        Speak selected text',
            'Stop Speech       Cancel speech output',
            'Ctrl+Alt+v/V      Paste segments at line starts/ends',
            'Ctrl+Alt+k/d      Keep/delete cursor lines',
            'Ctrl+Alt+K/D      Keep/delete highlighted lines',
            'Yank/DD Lines     Copy or copy-delete current line',
            'Tab / Shift+Tab   Indent / unindent',
            'Enter             Smart return indentation'
        ].join('\n'))}</pre>`;

        helpPopup.appendChild(header);
        helpPopup.appendChild(body);
        document.body.appendChild(helpPopup);
        ensurePopupTextSearchControls(helpPopup, body, body);
    }

    function showHtmlInsertPrompt() {
        showTextPopup(html => {
            insertHtmlAtSavedRange(html);
        }, 'Insert HTML at cursor:', '');
    }

    function insertHtmlAtSavedRange(html) {
        const range = getInsertionRange();
        if (!range) {
            setStatus('No saved cursor position to insert HTML.');
            return;
        }
        const fragment = createFragmentFromHtml(html, range);
        refreshInsertedSpectralNotes(fragment, editor);
        identifyInsertedSpectralMedia(fragment, editor);
        const lastNode = fragment.lastChild;
        range.deleteContents();
        range.insertNode(fragment);
        if (lastNode) {
            range.setStartAfter(lastNode);
            range.collapse(true);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            savedEditorRange = range.cloneRange();
        }
        hydrateEditorControls(editor);
        setStatus('HTML inserted at cursor.');
        scheduleSend();
    }

    function convertSelectionTextToHtml() {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return false;
        }
        const range = selection.getRangeAt(0);
        if (!editor.contains(range.commonAncestorContainer)) {
            return null;
        }
        if (selection.isCollapsed) {
            return false;
        }

        const literal = range.toString();
        if (!literal) {
            return false;
        }

        const fragment = createFragmentFromHtml(literal, range);
        const lastNode = fragment.lastChild;
        range.deleteContents();
        range.insertNode(fragment);

        const after = document.createRange();
        if (lastNode) {
            after.setStartAfter(lastNode);
        } else {
            after.setStart(range.startContainer, range.startOffset);
        }
        after.collapse(true);
        selection.removeAllRanges();
        selection.addRange(after);
        savedEditorRange = after.cloneRange();
        hydrateEditorControls(editor);
        setStatus('Inserted selection as HTML.');
        scheduleSend();
        return true;
    }

    function createFragmentFromHtml(html, rangeForContext) {
        if (rangeForContext && typeof rangeForContext.createContextualFragment === 'function') {
            return rangeForContext.createContextualFragment(String(html || ''));
        }
        const template = document.createElement('template');
        template.innerHTML = String(html || '');
        return template.content;
    }

    function renderMarkdown() {
        const markdown = getPlainTextForIndexing();
        saveSnapshot();
        clearAllCursors(false);
        editor.innerHTML = markdownToHtml(markdown);
        hydrateEditorControls(editor);
        hydrateEmbeddedVideoSources(editor);
        setStatus('Rendered Markdown to HTML.');
        scheduleSend();
    }

    async function copyMarkdownToClipboard() {
        const markdown = exportSelectionOrEditorToMarkdown();
        if (!markdown) {
            setStatus('No editor content to export as Markdown.');
            return;
        }

        try {
            await navigator.clipboard.writeText(markdown);
            setStatus(`Copied Markdown (${markdown.length} chars).`);
        } catch (error) {
            setStatus(`Markdown copy failed: ${error.message}`);
        }
    }

    function exportEditorToLatex() {
        const root = editor.cloneNode(true);
        cleanExportRoot(root);
        return spectralLatex(root);
    }

    async function tolatex() {
        await navigator.clipboard.writeText(exportEditorToLatex());
    }

    function exportGeminiToLatex() {
        const root = editor.cloneNode(true);
        cleanExportRoot(root);
        return spectralLatex(root, { gemini: true });
    }

    async function geminitolatex() {
        const tex = exportGeminiToLatex();
        await navigator.clipboard.writeText(tex);
        setStatus(`Gemini LaTeX copied to clipboard (${tex.length} chars).`);
        return tex;
    }

    function exportEditorToMarkdown() {
        const root = editor.cloneNode(true);
        cleanExportRoot(root);
        return normalizeMarkdown(childrenToMarkdown(root, { inPre: false }));
    }

    function exportSelectionOrEditorToMarkdown() {
        const root = getMarkdownExportRoot();
        cleanExportRoot(root);
        return normalizeMarkdown(childrenToMarkdown(root, { inPre: false }));
    }

    function getMarkdownExportRoot() {
        const selection = window.getSelection();
        const container = document.createElement('div');
        if (selection && !selection.isCollapsed && selection.rangeCount > 0) {
            const range = selection.getRangeAt(0);
            if (editor.contains(range.commonAncestorContainer)) {
                container.appendChild(range.cloneContents());
                return container;
            }
        }
        container.appendChild(editor.cloneNode(true));
        return container;
    }

    function cleanExportRoot(root) {
        stripEditorTransientMarkers(root);
    }

    function childrenToMarkdown(node, context) {
        return Array.from(node.childNodes || []).map(child => nodeToMarkdown(child, context)).join('');
    }

    function nodeToMarkdown(node, context) {
        if (node.nodeType === Node.TEXT_NODE) {
            return context.inPre ? node.textContent || '' : escapeMarkdownText(node.textContent || '');
        }
        if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) {
            return '';
        }
        if (node.nodeType === Node.DOCUMENT_FRAGMENT_NODE) {
            return childrenToMarkdown(node, context);
        }

        if (node.matches('.cursor, .cursor-marker, .line-number')) {
            return '';
        }

        const tag = node.tagName.toUpperCase();
        if (tag === 'MATH') {
            const tex = node.querySelector('annotation[encoding="application/x-tex" i]')?.textContent;
            if (tex) return node.getAttribute('display') === 'block' || node.closest('.katex-display, mjx-container[display="true"]')
                ? block('$$\n' + tex + '\n$$') : '$' + tex + '$';
        }
        if (tag === 'SCRIPT' || tag === 'STYLE') {
            return '';
        }
        if (node.matches('.note-button')) {
            const message = base64DecodeUtf8(node.getAttribute('data-message') || '');
            return message ? `[note: ${escapeMarkdownText(message)}]` : '[note]';
        }
        if (node.matches('.image-button-reveal')) {
            const imageHtml = base64DecodeUtf8(node.getAttribute('data-imghtml') || '');
            const template = document.createElement('template');
            template.innerHTML = imageHtml;
            const image = template.content.querySelector('img');
            return image ? nodeToMarkdown(image, context) : escapeMarkdownText(node.textContent || '');
        }

        if (/^H[1-6]$/.test(tag)) {
            return block(`${'#'.repeat(Number(tag[1]))} ${childrenToMarkdown(node, context).trim()}`);
        }
        if (tag === 'BR') {
            return '\n';
        }
        if (tag === 'HR') {
            return block('---');
        }
        if (tag === 'P' || tag === 'DIV' || tag === 'SECTION' || tag === 'ARTICLE') {
            return block(childrenToMarkdown(node, context).trim());
        }
        if (tag === 'PRE') {
            return fencedCode(node.textContent || '');
        }
        if (tag === 'CODE') {
            return context.inPre ? node.textContent || '' : wrapInlineCode(node.textContent || '');
        }
        if (tag === 'STRONG' || tag === 'B') {
            return `**${childrenToMarkdown(node, context).trim()}**`;
        }
        if (tag === 'EM' || tag === 'I') {
            return `*${childrenToMarkdown(node, context).trim()}*`;
        }
        if (tag === 'DEL' || tag === 'S') {
            return `~~${childrenToMarkdown(node, context).trim()}~~`;
        }
        if (tag === 'U') {
            return `<u>${childrenToMarkdown(node, context).trim()}</u>`;
        }
        if (tag === 'A') {
            const label = childrenToMarkdown(node, context).trim() || escapeMarkdownText(node.textContent || '');
            const href = node.getAttribute('href') || (node.dataset.selectId ? `#${node.dataset.selectId}` : '');
            return href ? `[${label}](${href})` : label;
        }
        if (tag === 'IMG') {
            const alt = escapeMarkdownText(node.getAttribute('alt') || '');
            const src = node.getAttribute('src') || '';
            return src ? `![${alt}](${src})` : alt;
        }
        if (tag === 'UL' || tag === 'OL') {
            return listToMarkdown(node, tag === 'OL');
        }
        if (tag === 'LI') {
            return `- ${childrenToMarkdown(node, context).trim()}`;
        }
        if (tag === 'BLOCKQUOTE') {
            const text = childrenToMarkdown(node, context).trim();
            return block(text.split('\n').map(line => `> ${line}`).join('\n'));
        }
        if (tag === 'TABLE') {
            return tableToMarkdown(node);
        }

        return childrenToMarkdown(node, context);
    }

    function listToMarkdown(listEl, ordered, depth = 0) {
      const indent = '  '.repeat(depth);
      const items = Array.from(listEl.querySelectorAll(':scope > li'));
      let out = '';
      items.forEach((li, idx) => {
        const bullet = ordered ? `${idx + 1}. ` : '- ';
        let inline = '';
        const nestedLists = [];
        li.childNodes.forEach(child => {
          if (child.nodeType === Node.ELEMENT_NODE) {
            const tag = child.tagName.toLowerCase();
            if (tag === 'ul' || tag === 'ol') {
              nestedLists.push(child);
              return;
            }
          }
          inline += nodeToMarkdown(child, { depth });
        });
        const line = (inline || '').trim();
        out += indent + bullet + line + '\n';
        nestedLists.forEach(nested => {
          out += listToMarkdown(nested, nested.tagName.toLowerCase() === 'ol', depth + 1);
        });
      });
      return out + (depth === 0 ? '\n' : '');
    }

    function tableToMarkdown(table) {
        const rows = Array.from(table.rows).map(row =>
            Array.from(row.children).filter(cell => ['TD', 'TH'].includes(cell.tagName.toUpperCase()))
                .map(cell => tableCellMarkdown(cell))
        ).filter(row => row.length);
        if (!rows.length) {
            return '';
        }
        const width = Math.max(...rows.map(row => row.length));
        rows.forEach(row => { while (row.length < width) row.push(''); });
        const header = rows[0];
        const separator = header.map(() => '---');
        const body = rows.slice(1);
        return block([header, separator].concat(body).map(row => `| ${row.join(' | ')} |`).join('\n'));
    }

    function tableCellMarkdown(cell) {
        return childrenToMarkdown(cell, { inPre: false }).replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim();
    }

    function fencedCode(code) {
        const text = String(code || '').replace(/\r\n|\r/g, '\n');
        const fence = '`'.repeat(Math.max(3, ...(text.match(/`+/g) || []).map(run => run.length + 1)));
        return `${fence}\n${text}\n${fence}\n\n`;
    }

    function block(text) {
        const value = String(text || '').trim();
        return value ? `${value}\n\n` : '';
    }

    function normalizeMarkdown(markdown) {
        return String(markdown || '')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function escapeMarkdownText(text) {
        return String(text || '').replace(/([\\`*_{}\[\]()#+\-.!|>])/g, '\\$1');
    }

    function wrapInlineCode(text) {
        const value = String(text || '');
        const longestRun = (value.match(/`+/g) || ['']).reduce((longest, run) => Math.max(longest, run.length), 0);
        const fence = '`'.repeat(longestRun + 1);
        const pad = value.startsWith('`') || value.endsWith('`') ? ' ' : '';
        return fence + pad + value + pad + fence;
    }

    const markdownToHtml = spectralMarkdownToHtml;

    function speakSelection() {
        speakText(getSelectedTextInsideEditor());
    }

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

    function createPopupReadAloudButton(targetId) {
        const button = document.createElement('button');
        button.type = 'button';
        button.id = targetId + '-read-aloud';
        button.textContent = 'Read aloud';
        button.title = 'Read the popup text aloud; click again to stop';
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => togglePopupSpeech(targetId));
        return button;
    }

    function updateRecordingRecoveryStrip() {
        const strip=document.getElementById('recording-recovery-strip');
        if(!strip)return;
        const record=recoveredRecordings[0],button=document.getElementById('insert-recovered-recording');
        strip.hidden=!record;
        if(!record)return;
        if(button)button.disabled=!!record.recovering;
        const text=document.getElementById('recording-recovery-status');
        if(text)text.textContent=record.recoveryName
            ? 'Recording retained. Separate recovery file: '+record.recoveryName+'. Select the intended caret and insert when ready.'
            : record.recoveryError
                ? 'Recording retained in memory; separate recovery failed. Keep this editor open and insert at the intended caret.'
                : 'Recording retained in memory. Select the intended caret and insert when ready.';
    }

    function retainRecoveredRecording(record,reason) {
        if(!recoveredRecordings.includes(record))recoveredRecordings.push(record);
        if(typeof record.dataUrl==='string'&&record.dataUrl.length>Math.ceil(32*1024*1024/3)*4+128){
            record.recoveryError='Recording exceeds the 32 MiB local recovery budget; reinsert from memory.';
        }else if(record.dataUrl&&!record.recoveryRequestId){
            record.recoveryRequestId=crypto.randomUUID();
            try{vscode.postMessage({type:'recordingRecovery',requestId:record.recoveryRequestId,dataUrl:record.dataUrl});}
            catch(error){record.recoveryError=error.message;}
        }
        updateRecordingRecoveryStrip();
        setStatus(reason+' Recording retained; choose Insert retained recording at caret. Keep this editor open until reinserted or the separate recovery is confirmed.');
    }

    function handleRecordingRecoveryResult(message) {
        const record=recoveredRecordings.find(r=>r.recoveryRequestId===message.requestId);
        if(!record)return;
        if(message.ok&&typeof message.fileName==='string')record.recoveryName=message.fileName;
        else record.recoveryError=message.error||'Recovery write unconfirmed.';
        updateRecordingRecoveryStrip();
    }

    function buildRecordedMedia(record) {
        const node=document.createElement(record.kind);node.controls=true;
        if(record.kind==='video'){
            node.preload='metadata';const dataURL=normalizeVideoDataUrl(record.dataUrl);
            node.src=URL.createObjectURL(record.blob||dataUrlToBlob(dataURL));
            node.setAttribute('data-spectral-video-src',dataURL);
            if(record.recordedType)node.setAttribute('data-spectral-video-type',record.recordedType);
            if(Number.isSafeInteger(record.audioTrackCount))node.setAttribute('data-spectral-audio-tracks',String(record.audioTrackCount));
            node.setAttribute('style','max-width: 100%; width: 360px; height: auto; display: inline-block; background: #000;');
        }else{
            node.preload='metadata';node.src=record.dataUrl;
            node.setAttribute('style','width: 220px; height: 28px; vertical-align: middle;');
        }
        return node;
    }

    function finishDeferredRecording(context,record) {
        if(!record.dataUrl){
            cancelDeferredEditorAction(context);
            retainRecoveredRecording(record,'Could not convert the recorded media for insertion.');
            return false;
        }
        const range=claimDeferredEditorAction(context);
        if(!range){
            retainRecoveredRecording(record,'The recording insertion point changed or expired.');
            return false;
        }
        let node=null;
        try{
            node=buildRecordedMedia(record);editor.focus();
            insertCapturedMedia(node,range);
            if(record.kind==='video')node.load();
            const i=recoveredRecordings.indexOf(record);if(i>=0)recoveredRecordings.splice(i,1);
            updateRecordingRecoveryStrip();
            sendChangeNow();
            setStatus('Recording inserted. Press Ctrl+S to save.');
            return true;
        }catch(error){
            if(node?.src?.startsWith('blob:')&&!editor.contains(node))try{URL.revokeObjectURL(node.src);}catch{}
            retainRecoveredRecording(record,'Recording insertion was not confirmed: '+error.message+'. Inspect the rich view before retrying.');
            return false;
        }
    }

    function insertRecoveredRecording() {
        const record=recoveredRecordings[0];
        if(!record||record.recovering)return;
        let context;
        try{context=captureDeferredEditorAction('Retained recording',getInsertionRange(),{collapseEnd:true});}
        catch(error){setStatus(error.message);return;}
        if(record.dataUrl){finishDeferredRecording(context,record);return;}
        if(!record.blob){cancelDeferredEditorAction(context);setStatus('No recoverable recorded bytes.');return;}
        record.recovering=true;updateRecordingRecoveryStrip();
        const reader=new FileReader();
        reader.onload=()=>{
            record.recovering=false;record.dataUrl=String(reader.result||'');
            finishDeferredRecording(context,record);updateRecordingRecoveryStrip();
        };
        const failed=()=>{
            record.recovering=false;cancelDeferredEditorAction(context);updateRecordingRecoveryStrip();
            setStatus('Recording still retained in memory; conversion failed. Retry.');
        };
        reader.onerror=failed;reader.onabort=failed;
        try{reader.readAsDataURL(record.blob);}catch(error){failed();}
    }

    function startDeferredRecording(kind) {
        if(pendingBrowserRecording||pendingAudioRecording){setStatus('A recording is already pending. Finish or cancel it first.');return null;}
        if(recoveredRecordings.length){setStatus('Insert the retained recording before starting another recording.');return null;}
        let context;
        try{context=captureDeferredEditorAction(kind,getInsertionRange(),{collapseEnd:true});}
        catch(error){setStatus(error.message);return null;}
        const owner={context,kind,stream:null,timer:null};
        pendingBrowserRecording=owner;
        // Covers permission-prompt gap; if the prompt is never resolved,
        // a late stream is stopped instead of recording at a moved target.
        const cancel=()=>{
            if(pendingBrowserRecording!==owner)return;
            pendingBrowserRecording=null;window.clearTimeout(owner.timer);
            cancelDeferredEditorAction(context);
            owner.stream?.getTracks().forEach(t=>t.stop());
            hideRecordingPopup();setStatus(kind+' permission request cancelled or expired.');
        };
        owner.timer=window.setTimeout(cancel,120000);
        showRecordingPopup('Waiting for recording permission.',cancel);
        return owner;
    }

    function browserRecordingPermission(owner,stream) {
        window.clearTimeout(owner.timer);
        if(pendingBrowserRecording!==owner||!richDeferredActions.valid(owner.context.token)){
            stream.getTracks().forEach(t=>t.stop());
            if(pendingBrowserRecording===owner){
                pendingBrowserRecording=null;cancelDeferredEditorAction(owner.context);hideRecordingPopup();
                setStatus('Recording not started: the editor or insertion point changed. Retry.');
            }
            return false;
        }
        owner.stream=stream;return true;
    }

    function finishBrowserRecording(owner,record) {
        if(owner.finishing)return;owner.finishing=true;
        // Stop capturing immediately on recording completion; file
        // conversion may be slow but needs no live microphone/camera.
        owner.stream?.getTracks().forEach(t=>t.stop());stopVideoStreamTracks();
        let finished=false;
        const finish=(dataURL,error)=>{
            if(finished)return;finished=true;
            if(pendingBrowserRecording===owner)pendingBrowserRecording=null;
            mediaRecorder=null;videoMediaRecorder=null;hideRecordingPopup();
            record.dataUrl=dataURL||'';
            if(error){cancelDeferredEditorAction(owner.context);retainRecoveredRecording(record,error);return;}
            finishDeferredRecording(owner.context,record);
        };
        if(!record.blob||record.blob.size===0){
            if(pendingBrowserRecording===owner)pendingBrowserRecording=null;
            mediaRecorder=null;videoMediaRecorder=null;hideRecordingPopup();
            cancelDeferredEditorAction(owner.context);setStatus('Recording produced no data.');return;
        }
        const reader=new FileReader();
        reader.onload=()=>finish(String(reader.result||''),null);
        reader.onerror=reader.onabort=()=>finish('','Recorded media conversion failed.');
        try{reader.readAsDataURL(record.blob);}catch(error){finish('','Recorded media conversion failed: '+error.message);}
    }

    function failBrowserRecording(owner,error,label) {
        window.clearTimeout(owner.timer);
        if(pendingBrowserRecording===owner){
            pendingBrowserRecording=null;cancelDeferredEditorAction(owner.context);
            owner.stream?.getTracks().forEach(t=>t.stop());stopVideoStreamTracks();
            mediaRecorder=null;videoMediaRecorder=null;hideRecordingPopup();
            setStatus(explainMediaAccessError(error,label));
        }
    }

    function insertAudioRecording() {
        if(pendingAudioRecording||pendingBrowserRecording){setStatus('A recording is already pending.');return;}
        if(recoveredRecordings.length){setStatus('Insert the retained recording before starting another recording.');return;}
        let context;
        try{context=captureDeferredEditorAction('Native audio recording',getInsertionRange(),{collapseEnd:true});}
        catch(error){setStatus(error.message);return;}
        const requestId=crypto.randomUUID();
        pendingAudioRecording={requestId,context};
        document.getElementById('insert-audio-recording').disabled=true;
        setStatus('Use the Spectral recording dialog to stop and insert or cancel.');
        try{vscode.postMessage({type:'recordAudio',requestId});}
        catch(error){
            pendingAudioRecording=null;document.getElementById('insert-audio-recording').disabled=false;
            cancelDeferredEditorAction(context);setStatus('Could not open recording dialog: '+error.message);
        }
    }

    function finishAudioRecording(message) {
        if(!pendingAudioRecording||pendingAudioRecording.requestId!==message.requestId)return;
        const {context}=pendingAudioRecording;pendingAudioRecording=null;
        document.getElementById('insert-audio-recording').disabled=false;
        if(message.error||!message.dataUrl){
            cancelDeferredEditorAction(context);setStatus(message.error?'Recording failed: '+message.error:'Recording cancelled.');return;
        }
        finishDeferredRecording(context,{kind:'audio',dataUrl:message.dataUrl});
    }

    function startRecording() {
        if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||typeof MediaRecorder==='undefined'){
            setStatus('Audio recording is not available in this webview.');return;
        }
        const owner=startDeferredRecording('Audio recording');
        if(!owner)return;
        navigator.mediaDevices.getUserMedia({audio:true}).then(stream=>{
            if(!browserRecordingPermission(owner,stream))return;
            audioChunks=[];
            mediaRecorder=new MediaRecorder(stream);
            mediaRecorder.ondataavailable=event=>{if(event.data&&event.data.size>0)audioChunks.push(event.data);};
            mediaRecorder.onstop=()=>{
                if(owner.finishing)return;
                const blob=new Blob(audioChunks,{type:mediaRecorder.mimeType||'audio/webm'});audioChunks=[];
                finishBrowserRecording(owner,{kind:'audio',blob});
            };
            mediaRecorder.onerror=event=>{
                setStatus('Audio recorder error: '+(event.error?.message||event.type));
                if(mediaRecorder.state!=='inactive')try{mediaRecorder.stop();}catch(_){mediaRecorder.onstop();}
                else mediaRecorder.onstop();
            };
            mediaRecorder.start();showRecordingPopup('Recording audio.',stopRecording);setStatus('Audio recording started.');
        }).catch(error=>failBrowserRecording(owner,error,'Microphone'));
    }

    function stopRecording() {
        if (mediaRecorder && mediaRecorder.state !== 'inactive') {
            mediaRecorder.stop();
        } else {
            hideRecordingPopup();
        }
    }

    function getSupportedVideoMimeType(preferredMimeType = '') {
        if (preferredMimeType) {
            return preferredMimeType;
        }
        const types = [
            'video/webm;codecs=vp8,opus',
            'video/webm;codecs=vp9,opus',
            'video/webm;codecs=opus',
            'video/webm',
            'video/mp4'
        ];
        if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) {
            return '';
        }
        return types.find(type => MediaRecorder.isTypeSupported(type)) || '';
    }

    function getDataUrlSafeVideoMimeType(mimeType) {
        const containerType = String(mimeType || 'video/webm').split(';')[0].trim();
        return containerType || 'video/webm';
    }

    function startVideoRecording(options = {}) {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === 'undefined') {
            setStatus('Camera recording is not available in this webview.');
            return;
        }
        const constraints = options.constraints || {
            video: true,
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true
            }
        };

        const owner=startDeferredRecording('Video recording');
        if(!owner)return;
        navigator.mediaDevices.getUserMedia(constraints).then(stream => {
            if(!browserRecordingPermission(owner,stream))return;
            videoStream = stream;
            videoChunks = [];
            videoRecordingStartedAt = Date.now();
            const audioTrackCount = stream.getAudioTracks().length;
            const videoTrackCount = stream.getVideoTracks().length;
            const selectedMimeType = options.mimeType || getSupportedVideoMimeType();
            const mimeType = selectedMimeType && MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(selectedMimeType) ? selectedMimeType : '';
            videoMediaRecorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);

            videoMediaRecorder.ondataavailable = event => {
                if (event.data && event.data.size > 0) {
                    videoChunks.push(event.data);
                    setRecordingStatus(`Recording video. Last chunk ${Math.round(event.data.size / 1024)} KB.`);
                }
            };
            videoMediaRecorder.onerror=event=>{
                setStatus('Video recorder error: '+(event.error?.message||event.type||event));
                if(videoMediaRecorder.state!=='inactive')try{videoMediaRecorder.stop();}
                catch(_){finishVideoRecording(mimeType,audioTrackCount,owner);}
                else finishVideoRecording(mimeType,audioTrackCount,owner);
            };
            videoMediaRecorder.onstop = () => finishVideoRecording(mimeType,audioTrackCount,owner);

            videoMediaRecorder.start(1000);
            showRecordingPopup(`Recording video (${videoTrackCount} video, ${audioTrackCount} audio).`, stopVideoRecording);
            setStatus(`Video recording started. Recorder MIME: '${videoMediaRecorder.mimeType || 'browser default'}'.`);
        }).catch(error=>failBrowserRecording(owner,error,'Camera/microphone'));
    }

    function explainMediaAccessError(error, label) {
        const message = error && error.message ? error.message : String(error || 'unknown error');
        if (/permission|notallowed|denied|policy/i.test(message)) {
            return `${label} access denied or blocked by VS Code webview permissions policy. Use JS Cmd: insertMediaFileAtSavedRange() to embed a recorded media file instead.`;
        }
        return `${label} access unavailable: ${message}`;
    }

    function finishVideoRecording(mimeType,audioTrackCount,owner=pendingBrowserRecording) {
        if(!owner||owner.finishing)return;
        const recordedType=videoMediaRecorder?.mimeType||mimeType||'video/webm';
        const blob=new Blob(videoChunks,{type:getDataUrlSafeVideoMimeType(recordedType)});
        videoChunks=[];
        finishBrowserRecording(owner,{kind:'video',blob,recordedType,audioTrackCount});
    }

    function stopVideoStreamTracks() {
        if (videoStream) {
            videoStream.getTracks().forEach(track => track.stop());
            videoStream = null;
        }
    }

    function stopVideoRecording() {
        if (videoMediaRecorder && videoMediaRecorder.state !== 'inactive') {
            try {
                videoMediaRecorder.requestData();
            } catch (error) {
                setStatus(`Could not request final video chunk: ${error.message}`);
            }
            videoMediaRecorder.stop();
        } else {
            stopVideoStreamTracks();
            hideRecordingPopup();
        }
    }

    function showRecordingPopup(message, stopCallback) {
        ensureRecordingPopup();
        setRecordingStatus(message);
        recordingStopButton.onclick = stopCallback;
        recordingPopup.style.display = 'block';
    }

    function setRecordingStatus(message) {
        ensureRecordingPopup();
        recordingStatus.textContent = message;
    }

    function hideRecordingPopup() {
        ensureRecordingPopup();
        recordingPopup.style.display = 'none';
    }

    function ensureRecordingPopup() {
        if (recordingPopup) {
            return;
        }
        recordingPopup = document.createElement('div');
        recordingPopup.className = 'recording-popup';
        recordingStatus = document.createElement('span');
        recordingStopButton = document.createElement('button');
        recordingStopButton.type = 'button';
        recordingStopButton.textContent = 'Stop';
        recordingPopup.appendChild(recordingStatus);
        recordingPopup.appendChild(recordingStopButton);
        document.body.appendChild(recordingPopup);
    }

    function sendSelectionToSearchBox(key) {
        const input = document.getElementById(`searchBox${key}`);
        if (!input) {
            return;
        }
        const selection = window.getSelection();
        if (selection && selection.rangeCount && !selection.isCollapsed) {
            input.value = selection.toString();
        } else if (resultsByColor.has(String(key))) {
            const { source, matches } = resultsByColor.get(String(key));
            prepareSearchResults(source, key, matches);
            showSearchResults(matches);
            return;
        }
        input.focus();
        setStatus(`Search box ${key} focused${input.value ? ' with selected text' : ''}.`);
    }

    function showReflowPopup() {
        showTextPopup(value => {
            const maxColumn = Number.parseInt(value, 10);
            if (!Number.isFinite(maxColumn) || maxColumn < 1) {
                setStatus('Reflow column must be a positive integer.');
                return;
            }
            reflowSelection(maxColumn);
        }, 'Reflow selected text to column:', '72');
    }

    function reflow(maxColumn) {
        const column = Number.parseInt(maxColumn, 10);
        if (!Number.isFinite(column) || column < 1) {
            showReflowPopup();
            return;
        }
        reflowSelection(column);
    }

    function reflowSelection(maxColumn) {
        const selection = window.getSelection();
        const range = getCurrentEditorSelectionRange();
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            setStatus('No editor selection available for reflow.');
            return;
        }

        const selectedText = extractTextWithLineBreaks(range.cloneContents());
        if (!selectedText.trim()) {
            setStatus('Selection is empty.');
            return;
        }

        const textNode = document.createTextNode(reflowText(selectedText, maxColumn));
        range.deleteContents();
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        setStatus(`Reflowed selected text to ${maxColumn} columns.`);
        scheduleSend();
    }

    function reflowText(text, maxColumn) {
        const column = Number(maxColumn);
        if (!Number.isFinite(column) || column < 1) {
            return String(text || '');
        }

        const normalized = String(text || '').replace(/\s*\r?\n\s*/g, ' ');
        let output = '';
        let col = 0;

        for (let index = 0; index < normalized.length; index += 1) {
            const ch = normalized[index];
            if (ch === ' ' || ch === '\t') {
                if (col > column) {
                    output += '\n';
                    col = 0;
                } else {
                    output += ch;
                    col += 1;
                }
            } else {
                output += ch;
                col += 1;
            }
        }

        return output;
    }

    function insertAbbrevAroundSelection() {
        const selection = window.getSelection();
        if (!selection.rangeCount || selection.isCollapsed || !editor.contains(selection.getRangeAt(0).commonAncestorContainer)) {
            setStatus('Select something first to add an explanation.');
            return;
        }

        savedEditorRangeForAbbrev = selection.getRangeAt(0).cloneRange();
        showTextPopup(explanation => {
            if (!explanation || !savedEditorRangeForAbbrev) {
                return;
            }

            const range = savedEditorRangeForAbbrev;
            if (!editor.contains(range.commonAncestorContainer)) {
                setStatus('Saved selection is no longer available for explanation.');
                return;
            }

            const abbrev = document.createElement('abbrev');
            abbrev.setAttribute('title', explanation);
            abbrev.appendChild(range.extractContents());
            range.insertNode(abbrev);

            range.setStartAfter(abbrev);
            range.collapse(true);
            const sel = window.getSelection();
            sel.removeAllRanges();
            sel.addRange(range);
            savedEditorRange = range.cloneRange();
            savedEditorRangeForAbbrev = null;
            setStatus('Explanation inserted.');
            scheduleSend();
        }, 'Enter explanation:', '');
    }

    function toggleLineNumbers() {
        if (lineNumbersShown) {
            removeLineNumbers(editor);
            lineNumbersShown = false;
            setStatus('Line numbers hidden.');
            scheduleSend();
            return;
        }

        removeLineNumbers(editor);
        const lines = editor.innerHTML.split(/<br\s*\/?>/i);
        const padWidth = String(lines.length).length;
        editor.innerHTML = lines.map((line, index) => {
            const label = String(index + 1).padStart(padWidth, '0');
            return `<span class="line-number" contenteditable="false">${label} </span>${line}`;
        }).join('<br>');
        hydrateEditorControls(editor);
        lineNumbersShown = true;
        setStatus('Line numbers shown.');
        scheduleSend();
    }

    function removeLineNumbers(root) {
        stripEditorTransientMarkers(root, '.line-number');
    }

    function reverseLines() {
        if (lineNumbersShown) {
            removeLineNumbers(editor);
            lineNumbersShown = false;
        }

        const selection = window.getSelection();
        const range = selection && selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
        if (range && !range.collapsed && editor.contains(range.commonAncestorContainer)) {
            markRangeForLineOperation(range);
        }

        const result = reverseHtmlLines(editor.innerHTML);
        editor.innerHTML = result.html;
        hydrateEditorControls(editor);
        setStatus(result.selectedOnly
            ? `Reversed ${result.reversedLineCount} selected line${result.reversedLineCount === 1 ? '' : 's'}.`
            : `Reversed ${result.reversedLineCount} line${result.reversedLineCount === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    async function yankLinesFromCaret(count = 1) {
        const range=rangeForLineBlockFromCaret(count);
        if(!range){setStatus('No single caret line to yank.');return null;}
        const copy=await copyRangeToClipboard(range);
        if(copy)setStatus(copy.richWritten?`Yanked ${count} line${count===1?'':'s'}.`:'Yanked source text only; rich clipboard unavailable.');
        return copy;
    }

    async function deleteYankLinesFromCaret(count = 1) {
        const range=rangeForLineBlockFromCaret(count),captured=captureClipboardRange(editor,range);
        const caret=captureClipboardRange(editor,getEditorSelectionRange(),{allowCollapsed:true});
        if(!captured||!caret||!caret.collapsed){setStatus('No complete source line to delete; partial explanation selection refused.');return false;}
        let token;
        try{
            token=richDeferredActions.begin('Yank/delete clipboard');
            if(!await copyRangeToClipboard(range,{requireRich:true}))return false;
            if(!clipboardRangeCurrent(editor,range,captured)||!clipboardRangeCurrent(editor,getEditorSelectionRange(),caret)){
                setStatus('Lines copied, but editor or selection changed; deletion refused.');return false;
            }
            if(!claimDeferredToken(token,'Yank/delete clipboard'))return false;
            saveSnapshot();
            range.deleteContents();
            savedEditorRange=null;
            hydrateEditorControls(editor);
            setStatus(`Deleted and yanked ${count} line${count===1?'':'s'}. Ctrl+Alt+Z restores the snapshot.`);
            scheduleSend();return true;
        }catch(error){setStatus('Yank/delete failed: '+error.message);return false;}
        finally{if(token)richDeferredActions.cancel(token);}
    }

    async function yankPasteCurrentLine(count = 1) {
        const lineCount=Math.max(1,Number.parseInt(count,10)||1),origin=getEditorSelectionRange();
        const captured=captureClipboardRange(editor,origin,{allowCollapsed:true});
        if(!captured||!captured.collapsed){setStatus('No single caret line for yank and paste.');return false;}
        let token;
        try{
            token=richDeferredActions.begin('Yank/paste clipboard');
            const copy=await yankLinesFromCaret(lineCount);
            if(!copy)return false;
            if(!clipboardRangeCurrent(editor,getEditorSelectionRange(),captured)){
                setStatus('Lines copied, but editor or caret changed; paste refused.');return false;
            }
            if(!claimDeferredToken(token,'Yank/paste clipboard'))return false;
            // Use the exact captured rich content, not clipboard contents
            // that a different application may have supplied meanwhile.
            if(!await pasteClipboardAfterCurrentLine(copy.html))return false;
            setStatus(`Yanked and pasted ${lineCount} line${lineCount===1?'':'s'} after current line.`);return true;
        }catch(error){setStatus('Yank/paste failed: '+error.message);return false;}
        finally{if(token)richDeferredActions.cancel(token);}
    }

    async function pasteClipboardAfterCurrentLine(capturedHtml) {
        const sourceRange=getEditorSelectionRange();
        const captured=captureClipboardRange(editor,sourceRange,{allowCollapsed:true});
        if(!captured){setStatus('No caret line for py.');return false;}
        let token;
        try {
            token=richDeferredActions.begin('Line clipboard paste');
            const html=capturedHtml===undefined?await readClipboardHtmlOrImageOrTextAsHtml():capturedHtml;
            if(!html){setStatus('Clipboard is empty.');return false;}
            if(!clipboardRangeCurrent(editor,getEditorSelectionRange(),captured)){
                setStatus('Editor or caret changed while reading clipboard; paste refused.');return false;
            }
            if(!claimDeferredToken(token,'Line clipboard paste'))return false;
            const plain=getPlainTextForIndexing();
            const caretOffset=plainOffsetForRangeStart(sourceRange);
            const lineEnd=plain.indexOf('\n',Math.max(0,caretOffset));
            const insertOffset=lineEnd<0?plain.length:lineEnd+1;
            const position=getTextPositionForPlainOffset(insertOffset);
            if(!position){setStatus('Could not locate next line for py.');return false;}
            const range=document.createRange();
            range.setStart(position.node,position.offset);
            range.collapse(true);
            const fragment=createFragmentFromHtml(html,range);
            refreshInsertedSpectralNotes(fragment,editor);
            identifyInsertedSpectralMedia(fragment,editor);
            const lastNode=fragment.lastChild;
            if(!lastNode){setStatus('Clipboard has no insertable content.');return false;}
            saveSnapshot();
            range.insertNode(fragment);
            range.setStartAfter(lastNode);
            range.collapse(true);
            const nextSelection=window.getSelection();
            nextSelection.removeAllRanges();
            nextSelection.addRange(range);
            savedEditorRange=range.cloneRange();
            hydrateEditorControls(editor);
            setStatus('Pasted clipboard at next line.');
            scheduleSend();
            return true;
        }catch(error){setStatus(`py failed: ${error.message}`);return false;}
        finally{if(token)richDeferredActions.cancel(token);}
    }

    function rangeForLineBlockFromCaret(count) {
        const selection = window.getSelection();
        const sourceRange = getEditorSelectionRange();
        if (!sourceRange || !sourceRange.collapsed || !editor.contains(sourceRange.commonAncestorContainer)) {
            return null;
        }
        if (document.getElementById('wrapToggle').checked && typeof selection.modify === 'function') {
            const saved = selection.rangeCount ? selection.getRangeAt(0).cloneRange() : null;
            try {
                selection.removeAllRanges();
                selection.addRange(sourceRange.cloneRange());
                selection.modify('move', 'backward', 'lineboundary');
                for (let i = 0; i < count; i++) {
                    selection.modify('extend', 'forward', 'lineboundary');
                    if (!editor.contains(selection.focusNode)) break;
                    const end = selection.getRangeAt(0).cloneRange();
                    // At a hard break, include the separator as in the explicit-line workflow.
                    const ending = getPlainTextForIndexing()[plainOffsetForRangeStart(end) + extractTextWithLineBreaks(end.cloneContents()).length];
                    if (i + 1 < count || ending === '\n') selection.modify('extend', 'forward', 'character');
                }
                const visual = selection.rangeCount && selection.getRangeAt(0).cloneRange();
                if (visual && !visual.collapsed && editor.contains(visual.commonAncestorContainer)) {
                    if (visual.endContainer.nodeType === Node.TEXT_NODE && visual.endOffset === visual.endContainer.length) {
                        extendRangeEndToTrailingLineControls(visual, visual.endContainer, editor);
                    }
                    return visual;
                }
            } finally {
                selection.removeAllRanges();
                if (saved) selection.addRange(saved);
            }
        }
        const block = computeLineBlockRange(getPlainTextForIndexing(), plainOffsetForRangeStart(sourceRange), count);
        const start = getTextPositionForPlainOffset(block.start);
        const end = getTextPositionForPlainOffset(block.end);
        if (!start || !end) {
            return null;
        }
        const range = document.createRange();
        range.setStart(start.node, start.offset);
        range.setEnd(end.node, end.offset);
        if (end.node.nodeType === Node.TEXT_NODE && end.offset === end.node.textContent.length) {
            extendRangeEndToTrailingLineControls(range, end.node, editor);
        }
        return range;
    }

    function getNextNodeAfterSubtree(node, root) {
        let current = node;
        while (current && current !== root) {
            if (current.nextSibling) return current.nextSibling;
            current = current.parentNode;
        }
        return null;
    }

    function isTrailingLineControlCandidate(node) {
        if (!node) return false;
        if (node.nodeType === Node.TEXT_NODE) {
            return node.nodeValue.trim() === '';
        }
        if (node.nodeType !== Node.ELEMENT_NODE) {
            return false;
        }
        if (node.tagName === 'BR') {
            return false;
        }
        if (node.matches && node.matches('.note-button')) {
            return true;
        }
        return node.textContent.trim() === '';
    }

    function extendRangeEndToTrailingLineControls(range, anchorNode, root) {
        let endNode = anchorNode;
        let next = getNextNodeAfterSubtree(anchorNode, root);

        while (next && isTrailingLineControlCandidate(next)) {
            endNode = next;
            next = getNextNodeAfterSubtree(next, root);
        }

        if (endNode && endNode !== anchorNode) {
            range.setEndAfter(endNode);
        }
    }

    function plainOffsetForRangeStart(range) {
        const before = document.createRange();
        before.selectNodeContents(editor);
        before.setEnd(range.startContainer, range.startOffset);
        return extractTextWithLineBreaks(before.cloneContents()).replace(/\r\n|\r/g, '\n').length;
    }

    async function copyRangeToClipboard(range,{requireRich=false}={}) {
        try{
            const copy=prepareSourceClipboardCopy(range,editor);
            if(!copy){setStatus('No complete source or explanation selected.');return null;}
            const richWritten=!!(window.ClipboardItem&&navigator.clipboard.write);
            if(requireRich&&!richWritten){
                setStatus('Rich clipboard unavailable; deletion refused.');return null;
            }
            if(richWritten){
                await navigator.clipboard.write([new ClipboardItem({
                    'text/plain':new Blob([copy.plainText],{type:'text/plain'}),
                    'text/html':new Blob([copy.html],{type:'text/html'})
                })]);
            }else await navigator.clipboard.writeText(copy.plainText);
            return {...copy,richWritten};
        }catch(error){setStatus('Clipboard copy failed: '+error.message);return null;}
    }

    function markRangeForLineOperation(range) {
        const startMarker = document.createElement('span');
        const endMarker = document.createElement('span');
        startMarker.id = 'selection-start';
        endMarker.id = 'selection-end';

        const endRange = range.cloneRange();
        endRange.collapse(false);
        endRange.insertNode(endMarker);

        const startRange = range.cloneRange();
        startRange.collapse(true);
        startRange.insertNode(startMarker);
    }

    function reverseHtmlLines(html) {
        const lines = String(html || '').split(/<br\s*\/?>|\n/i);
        const startPattern = markerByIdPattern('selection-start');
        const endPattern = markerByIdPattern('selection-end');
        let startIndex = -1;
        let endIndex = -1;

        const cleanedLines = lines.map((line, index) => {
            startPattern.lastIndex = 0;
            endPattern.lastIndex = 0;
            if (startPattern.test(line)) {
                startIndex = index;
            }
            if (endPattern.test(line)) {
                endIndex = index;
            }
            return line
                .replace(markerByIdPattern('selection-start'), '')
                .replace(markerByIdPattern('selection-end'), '');
        });

        if (startIndex < 0 || endIndex < 0) {
            return {
                html: cleanedLines.reverse().join('<br>'),
                reversedLineCount: cleanedLines.length,
                selectedOnly: false
            };
        }

        if (startIndex > endIndex) {
            [startIndex, endIndex] = [endIndex, startIndex];
        }

        const before = cleanedLines.slice(0, startIndex);
        const selected = cleanedLines.slice(startIndex, endIndex + 1).reverse();
        const after = cleanedLines.slice(endIndex + 1);
        return {
            html: before.concat(selected, after).join('<br>'),
            reversedLineCount: selected.length,
            selectedOnly: true
        };
    }

    function markerByIdPattern(id) {
        const escaped = String(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        return new RegExp(`<span\\b[^>]*id=["']${escaped}["'][^>]*><\\/span>`, 'gi');
    }

    function showInsertAtIndexPopup() {
        showTextPopup(raw => {
            const parsed = parseIndexTextInput(raw);
            if (!parsed) {
                setStatus('Use first line for index, following lines for inserted text.');
                return;
            }
            insertTextAtIndex(parsed.index, parsed.text);
        }, 'Insert at index: first line is line.character, rest is text', '1.0\n');
    }

    function showCursorAtIndexPopup() {
        showTextPopup(raw => {
            const index = String(raw || '').trim();
            if (!index) {
                setStatus('No index supplied.');
                return;
            }
            addCursorAtIndex(index);
        }, 'Add cursor at index:', '1.0');
    }

    function showSelectByIndexPopup() {
        showTextPopup(raw => {
            const lines = String(raw || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
            if (lines.length < 2) {
                setStatus('Use two lines: start index, end index.');
                return;
            }
            selectRangeByIndex(lines[0], lines[1]);
        }, 'Select by indexes: first line start, second line end', '1.0\n1.end');
    }

    function parseIndexTextInput(raw) {
        const lines = String(raw || '').split(/\r?\n/);
        const index = (lines.shift() || '').trim();
        if (!index) {
            return null;
        }
        return { index, text: lines.join('\n') };
    }

    // Remote-content operations return strings/plain objects, never DOM nodes.
    function getHtml() {
        return getEditorHtmlForSave();
    }

    function getText() {
        return getPlainText();
    }

    function getIndexedText() {
        return getPlainTextForIndexing();
    }

    function getDocumentInfo() {
        return {
            sourceUri: initialState.sourceUri || null,
            sourceFileName: initialState.sourceFileName,
            companionFileName: initialState.richLayerFileName,
            textCharacters: getText().length,
            indexedTextCharacters: getIndexedText().length,
            htmlCharacters: getHtml().length,
            elementCount: editor.querySelectorAll('*').length,
            currentIndex: currentCaretIndex()
        };
    }

    function contentElement(nodeId) {
        const id = String(nodeId ?? '');
        if (!id) throw new Error('An editor element ID is required.');
        if (id === editor.id) return editor;
        const matches = Array.from(editor.querySelectorAll('[id]')).filter(element => element.id === id);
        if (matches.length !== 1) throw new Error(matches.length
            ? `More than one editor element has ID: ${id}` : `Editor element not found: ${id}`);
        return matches[0];
    }

    function getHtmlElement(nodeId) {
        const holder = document.createElement('div');
        holder.appendChild(contentElement(nodeId).cloneNode(true));
        cleanExportRoot(holder);
        materializeEmbeddedVideoSources(holder);
        return holder.innerHTML;
    }

    function listHtmlElements(selector = '[id]', limit = 200) {
        if (!Number.isInteger(limit) || limit < 1 || limit > 10000) throw new Error('Limit must be an integer from 1 to 10000.');
        return Array.from(editor.querySelectorAll(String(selector))).slice(0, limit).map(element => ({
            id: element.id || null, tagName: element.localName,
            textPreview: (element.textContent || '').slice(0, 160), childCount: element.children.length
        }));
    }

    function contentRange(index) {
        const value = String(index ?? '').trim();
        if (value === 'end') {
            const range = document.createRange();
            range.selectNodeContents(editor);
            range.collapse(false);
            return range;
        }
        const range = rangeFromIndex(value);
        if (!range) throw new Error(`Invalid index: ${index}`);
        return range;
    }

    function contentHtmlFragment(html) {
        let holder;
        if (/<(?:!doctype|html|body)\b/i.test(String(html))) {
            const doc = new DOMParser().parseFromString(String(html), 'text/html');
            holder = doc.getElementById('editor') || doc.body;
            inlineImportedPresentation(doc, holder);
        } else {
            holder = document.createElement('div');
            holder.innerHTML = String(html);
        }
        // Match file import: content is imported without application scripts.
        hydrateEditorControls(holder);
        holder.querySelectorAll('script,style,link,meta,base,iframe,object,embed,form,template,foreignObject').forEach(node => node.remove());
        for (const element of holder.querySelectorAll('*')) {
            for (const attribute of Array.from(element.attributes)) {
                if (/^on/i.test(attribute.name) || /^(?:javascript|vbscript):/i.test(attribute.value.replace(/\s/g, '')))
                    element.removeAttribute(attribute.name);
            }
        }
        cleanExportRoot(holder);
        const fragment = document.createDocumentFragment();
        while (holder.firstChild) fragment.appendChild(holder.firstChild);
        return fragment;
    }

    function finishContentEdit() {
        clearAllCursors(false);
        hydrateEditorControls(editor);
        hydrateEmbeddedVideoSources(editor);
        scheduleSend();
    }

    function insertContentFragment(index, fragment, verifiedRange = null) {
        const range=verifiedRange||contentRange(index);
        if(!editor.contains(range.commonAncestorContainer))throw Error('Insertion point is outside the rich editor.');
        refreshInsertedSpectralNotes(fragment, editor);
        identifyInsertedSpectralMedia(fragment, editor);
        const result = { index: String(index), insertedNodes: fragment.childNodes.length,
            ids: Array.from(fragment.querySelectorAll('[id]'), element => element.id) };
        const last = fragment.lastChild;
        if (!last) return result;
        saveSnapshot();
        range.insertNode(fragment);
        range.setStartAfter(last);
        range.collapse(true);
        savedEditorRange = range.cloneRange();
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        finishContentEdit();
        return result;
    }

    function insertHtmlString(index, html) {
        return insertContentFragment(index, contentHtmlFragment(html));
    }

    async function insertHtml(index, filename) {
        const context=captureDeferredEditorAction('Indexed HTML file read',contentRange(index));
        try{
            const html=await readFileContent(filename),fragment=contentHtmlFragment(html);
            const range=claimDeferredEditorAction(context);
            if(!range)throw Error('HTML insertion target changed; retry.');
            return insertContentFragment(index,fragment,range);
        }finally{cancelDeferredEditorAction(context);}
    }

    function textHighlight(value) {
        if (value === undefined || value === null || value === '') return null;
        const id = /^[1-7]$/.test(String(value)) ? Number(value) : null;
        let color = id ? colorForHighlighter(id) : value;
        if (Array.isArray(color) && color.length === 3 && color.every(c => Number.isInteger(c) && c >= 0 && c <= 255))
            color = `rgb(${color.join(',')})`;
        if (typeof color !== 'string' || !CSS.supports('background-color', color))
            throw new Error('Highlight must be a highlighter ID (1-7), a CSS color, or an RGB byte array.');
        return { id, color };
    }

    async function insertTextFromFile(index, filename, highlight) {
        const original=contentRange(index);
        const style=textHighlight(highlight);
        const context=captureDeferredEditorAction('Indexed text file read',original);
        try{
            const text=(await readFileContent(filename)).replace(/\r\n?/g,'\n');
            const fragment=document.createDocumentFragment();
            if(text){
                const node=document.createTextNode(text);
                if(style){
                    const span=document.createElement('span');
                    span.style.backgroundColor=style.color;
                    if(style.id)span.className=`highlight${style.id}`;
                    span.appendChild(node);fragment.appendChild(span);
                }else fragment.appendChild(node);
            }
            const range=claimDeferredEditorAction(context);
            if(!range)throw Error('Text insertion target changed; retry.');
            return {...insertContentFragment(index,fragment,range),textCharacters:text.length};
        }finally{cancelDeferredEditorAction(context);}
    }

    function setHtmlElement(nodeId, html) {
        const element = contentElement(nodeId);
        const fragment = contentHtmlFragment(html);
        saveSnapshot();
        element.replaceChildren(fragment);
        savedEditorRange = null;
        finishContentEdit();
        return { id: element.id, tagName: element.localName, htmlCharacters: element.innerHTML.length };
    }

    function removeHtmlElement(nodeId) {
        const element = contentElement(nodeId);
        if (element === editor) throw new Error('The editor root cannot be removed.');
        saveSnapshot();
        element.remove();
        savedEditorRange = null;
        finishContentEdit();
        return { id: String(nodeId), removed: true };
    }

    function saveDocument() {
        window.clearTimeout(sendTimer);
        const requestId = `save_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        return new Promise((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                pendingDocumentSaves.delete(requestId);
                reject(new Error('Timed out waiting for document save.'));
            }, 25000);
            pendingDocumentSaves.set(requestId, { resolve, reject, timeout });
            vscode.postMessage({ type: 'saveAll', requestId, generation: richRefreshGeneration, sipEpoch: currentSipEpoch(), plainText: getPlainText(), editorHtml: getEditorHtmlForSave() });
        });
    }

    function insertTextAtIndex(indexStr, text) {
        const range = rangeFromIndex(indexStr);
        if (!range) {
            setStatus(`Invalid index: ${indexStr}`);
            return;
        }
        const textNode = document.createTextNode(String(text || ''));
        range.insertNode(textNode);
        range.setStartAfter(textNode);
        range.collapse(true);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        setStatus(`Inserted text at ${indexStr}.`);
        scheduleSend();
    }

    function insertText(indexStr, text) {
        return insertTextAtIndex(indexStr, text);
    }

    function inserText(indexStr, text) {
        return insertTextAtIndex(indexStr, text);
    }

    function createNote(indexStr, text, label = '') {
        const range = rangeFromIndex(indexStr);
        if (!range) {
            setStatus(`Invalid index: ${indexStr}`);
            return null;
        }
        const button = makeMessageButton(label, base64EncodeUtf8(String(text || '')));
        range.insertNode(button);
        range.setStartAfter(button);
        range.collapse(true);

        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        setStatus(`Created note at ${indexStr}.`);
        scheduleSend();
        return button;
    }

    function addCursorAtIndex(indexStr) {
        const range = rangeFromIndex(indexStr);
        if (!range) {
            setStatus(`Invalid index: ${indexStr}`);
            return;
        }
        addCursorAtRange(range);
        setStatus(`Cursor added at ${indexStr}.`);
    }

    function selectRangeByIndex(fromIndex, toIndex) {
        // Both endpoints use the exact same synchronous unmodified editor
        // text; do not rebuild a megabyte-scale index for each endpoint.
        const indexedText=getPlainTextForIndexing();
        const fromRange = rangeFromIndex(fromIndex,indexedText);
        const toRange = rangeFromIndex(toIndex,indexedText);
        if (!fromRange || !toRange) {
            setStatus(`Invalid index range: ${fromIndex}, ${toIndex}`);
            return;
        }
        const range = document.createRange();
        range.setStart(fromRange.startContainer, fromRange.startOffset);
        range.setEnd(toRange.startContainer, toRange.startOffset);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        setStatus(`Selected range from ${fromIndex} to ${toIndex}.`);
    }

    function rangeFromIndex(indexStr,indexedText=getPlainTextForIndexing()) {
        const offset = indexToTextOffset(indexedText, indexStr);
        if (offset < 0) {
            return null;
        }
        const position = getTextPositionForPlainOffset(offset,indexedText.length);
        if (!position) {
            return null;
        }
        const range = document.createRange();
        range.setStart(position.node, position.offset);
        range.collapse(true);
        return range;
    }

    function indexFromTextOffset(text, offset) {
        const source = String(text || '').replace(/\r\n|\r/g, '\n');
        const safeOffset = Math.max(0, Math.min(Number.parseInt(offset, 10) || 0, source.length));
        let line=1,lastNewline=-1;
        for(let at=source.indexOf('\n');at>=0&&at<safeOffset;at=source.indexOf('\n',at+1)){
            line++;lastNewline=at;
        }
        const charOffset = safeOffset-lastNewline-1;
        return `${line}.${charOffset}`;
    }

    function currentCaretIndex() {
        const range = getEditorSelectionRange();
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            return null;
        }
        return indexFromTextOffset(getPlainTextForIndexing(), indexPlainOffsetForRangeStart(range));
    }

    function indexPlainOffsetForRangeStart(range) {
        const before = document.createRange();
        before.selectNodeContents(editor);
        before.setEnd(range.startContainer, range.startOffset);
        const fragment = before.cloneContents();
        const holder = document.createElement('div');
        holder.appendChild(fragment);
        removeLineNumbers(holder);
        stripEditorTransientMarkers(holder, '.cursor, .cursor-marker');
        return extractTextWithLineBreaks(holder).replace(/\r\n|\r/g, '\n').length;
    }

    function showIndexPopup(index) {
        const existing = document.getElementById('get-index-popup');
        if (existing) {
            existing.remove();
        }

        const popup = document.createElement('div');
        popup.id = 'get-index-popup';
        popup.className = 'text-popup';

        const header = document.createElement('div');
        header.className = 'text-popup-header';
        const title = document.createElement('strong');
        title.textContent = 'Caret Index';
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', () => popup.remove());
        header.append(title, closeButton);

        const input = document.createElement('input');
        input.type = 'text';
        input.readOnly = true;
        input.value = index;
        input.style.width = '160px';
        input.style.fontFamily = 'monospace';

        popup.append(header, input);
        document.body.appendChild(popup);
        input.focus();
        input.select();
    }

    async function getIndex() {
        const index = currentCaretIndex();
        if (!index) {
            setStatus('No editor caret position available.');
            return null;
        }

        showIndexPopup(index);
        try {
            await navigator.clipboard.writeText(index);
            setStatus(`Copied caret index: ${index}`);
        } catch (error) {
            setStatus(`Caret index: ${index} (clipboard copy failed: ${error.message})`);
        }
        return index;
    }

    function getPlainTextForIndexing() {
        // Legacy local editor coordinates intentionally include authored
        // rich labels; this is NOT the separate SIP/compiler source space.
        // Model exactly the old clone/remove line numbers/remove cursors
        // sequence using original node identities. Only topmost transient
        // markers outside rich atoms are omitted, even when authored SVG
        // or attachment content happens to use a marker class name.
        const markers=editor.querySelectorAll('.line-number, .cursor, .cursor-marker');
        let omitted=null;
        if(markers.length&&!editor.matches(sourceRichAtomSelector())){
            omitted=new Set();
            for(const node of markers){
                if(!node.matches(sourceRichAtomSelector())&&!sourceExcludedAncestor(node.parentNode,editor))
                    omitted.add(node);
            }
        }
        return sourceClipboardTreeText(editor,omitted).replace(/\r\n|\r/g, '\n');
    }

    function getTextPositionForPlainOffset(targetOffset,indexedLength=getPlainTextForIndexing().length) {
        const target = Math.max(0, targetOffset);
        if (target >= indexedLength) {
            return { node: editor, offset: editor.childNodes.length };
        }
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
            acceptNode(node) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    if (node.matches && node.matches('.line-number, .cursor, .cursor-marker')) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    return node.tagName && node.tagName.toUpperCase() === 'BR'
                        ? NodeFilter.FILTER_ACCEPT
                        : NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let total = 0;
        let lastText = null;
        let node = walker.nextNode();
        while (node) {
            if (node.nodeType === Node.TEXT_NODE) {
                const length = node.textContent.length;
                if (target <= total + length) {
                    return { node, offset: Math.max(0, Math.min(target - total, length)) };
                }
                total += length;
                lastText = node;
            } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toUpperCase() === 'BR') {
                if (target <= total + 1) {
                    const nextText = getNextTextNodeAfterElement(node);
                    if (nextText) {
                        return { node: nextText, offset: 0 };
                    }
                    if (lastText) {
                        return { node: lastText, offset: lastText.textContent.length };
                    }
                }
                total += 1;
            }
            node = walker.nextNode();
        }

        if (lastText) {
            return { node: lastText, offset: lastText.textContent.length };
        }
        const textNode = document.createTextNode('');
        editor.appendChild(textNode);
        return { node: textNode, offset: 0 };
    }

    function getNextTextNodeAfterElement(element) {
        if(!editor.contains(element))return null;
        const walker=document.createTreeWalker(editor,NodeFilter.SHOW_TEXT,null);
        // The BR already belongs to this very tree. Set the walker at
        // that known cell instead of examining all preceding text nodes.
        walker.currentNode=element;
        return walker.nextNode();
    }

    function indexToTextOffset(text, indexStr) {
        const value = String(indexStr || '').trim();
        const source = String(text || '').replace(/\r\n|\r/g, '\n');
        if (value === 'end') {
            return source.length;
        }
        const match = value.match(/^(\d+)\.(\d+|end)$/);
        if (!match) {
            return -1;
        }
        const lineNumber = Number.parseInt(match[1], 10);
        if (!Number.isFinite(lineNumber) || lineNumber < 1) {
            return -1;
        }
        if(lineNumber>source.length+1)return -1;
        let lineStart=0;
        for(let line=1;line<lineNumber;line++){
            const next=source.indexOf('\n',lineStart);
            if(next<0)return -1;
            lineStart=next+1;
        }
        const next=source.indexOf('\n',lineStart),lineEnd=next<0?source.length:next;
        if(match[2]==='end')return lineEnd;
        const charOffset=Number.parseInt(match[2],10);
        if(!Number.isFinite(charOffset)||charOffset<0)return -1;
        return lineStart+Math.min(charOffset,lineEnd-lineStart);
    }

    function smartReturnPress() {
        const selection = window.getSelection();
        const range = selection && selection.rangeCount ? selection.getRangeAt(0) : savedEditorRange;
        if (!range || !editor.contains(range.commonAncestorContainer)) {
            return;
        }

        const beforeRange = document.createRange();
        beforeRange.selectNodeContents(editor);
        beforeRange.setEnd(range.startContainer, range.startOffset);
        const beforeCursor = extractTextWithLineBreaks(beforeRange.cloneContents());

        const afterRange = document.createRange();
        afterRange.selectNodeContents(editor);
        afterRange.setStart(range.startContainer, range.startOffset);
        const afterCursor = extractTextWithLineBreaks(afterRange.cloneContents());
        const insertion = computeSmartReturnInsertion(beforeCursor, afterCursor);

        range.deleteContents();
        const textNode = document.createTextNode(insertion.text);
        range.insertNode(textNode);

        const newRange = document.createRange();
        newRange.setStart(textNode, insertion.caretOffset);
        newRange.setEnd(textNode, insertion.caretOffset);
        selection.removeAllRanges();
        selection.addRange(newRange);
        savedEditorRange = newRange.cloneRange();
        editor.scrollTop = editor.scrollHeight;
        scheduleSend();
    }

    function handleBraceKey(key) {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount) {
            return false;
        }

        const range = selection.getRangeAt(0);
        if (!editor.contains(range.commonAncestorContainer)) {
            return false;
        }

        if (key === '{') {
            range.deleteContents();
            const textNode = document.createTextNode('{}');
            range.insertNode(textNode);
            const newRange = document.createRange();
            newRange.setStart(textNode, 1);
            newRange.setEnd(textNode, 1);
            selection.removeAllRanges();
            selection.addRange(newRange);
            savedEditorRange = newRange.cloneRange();
            scheduleSend();
            return true;
        }

        if (key !== '}' || !range.collapsed) {
            return false;
        }

        const point = normalizeTextPoint(range.startContainer, range.startOffset);
        if (!point) {
            return false;
        }

        const lineStart = point.node.textContent.lastIndexOf('\n', point.offset - 1) + 1;
        const lineBeforeCaret = point.node.textContent.slice(lineStart, point.offset);
        if (!/^[ \t]*$/.test(lineBeforeCaret)) {
            return false;
        }

        const dedented = dedentClosingBraceLine(lineBeforeCaret);
        point.node.textContent = point.node.textContent.slice(0, lineStart) +
            dedented +
            '}' +
            point.node.textContent.slice(point.offset);

        const newOffset = lineStart + dedented.length + 1;
        const newRange = document.createRange();
        newRange.setStart(point.node, newOffset);
        newRange.setEnd(point.node, newOffset);
        selection.removeAllRanges();
        selection.addRange(newRange);
        savedEditorRange = newRange.cloneRange();
        scheduleSend();
        return true;
    }

    function normalizeTextPoint(container, offset) {
        if (container.nodeType === Node.TEXT_NODE) {
            return { node: container, offset };
        }

        if (container.nodeType !== Node.ELEMENT_NODE) {
            return null;
        }

        const before = container.childNodes[offset - 1];
        if (before && before.nodeType === Node.TEXT_NODE) {
            return { node: before, offset: before.textContent.length };
        }

        const after = container.childNodes[offset];
        if (after && after.nodeType === Node.TEXT_NODE) {
            return { node: after, offset: 0 };
        }

        const textNode = document.createTextNode('');
        container.insertBefore(textNode, after || null);
        return { node: textNode, offset: 0 };
    }

    function dedentClosingBraceLine(lineBeforeCaret) {
        return String(lineBeforeCaret || '').replace(/^ {1,4}/, '');
    }

    function computeSmartReturnInsertion(beforeCursor, afterCursor) {
        const before = String(beforeCursor || '');
        const inputToLeft = before.slice(before.lastIndexOf('\n') + 1);
        const trimmed = inputToLeft.trim();
        const lastChar = trimmed.charAt(trimmed.length - 1);
        const numLParen = (trimmed.match(/\(/g) || []).length;
        const numRParen = (trimmed.match(/\)/g) || []).length;
        const extraIndent = lastChar === '{' || lastChar === ':' || numLParen > numRParen ? '    ' : '';
        const lineIndentMatch = inputToLeft.match(/^\s*/);
        const lineIndent = lineIndentMatch ? lineIndentMatch[0] : '';
        const newLine = `\n${extraIndent}${lineIndent}`;

        if (String(afterCursor || '').trimStart().startsWith('}')) {
            return {
                text: `${newLine}\n${lineIndent}`,
                caretOffset: newLine.length
            };
        }

        return {
            text: newLine,
            caretOffset: newLine.length
        };
    }

    function transformTextCase(text, mode) {
        const value = String(text || '');
        if (mode === 'upper') {
            return value.toUpperCase();
        }
        if (mode === 'lower') {
            return value.toLowerCase();
        }
        if (mode === 'title') {
            return value.replace(/\w\S*/g, word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase());
        }
        if (mode === 'camel') {
            const words = splitWords(value);
            if (!words.length) {
                return '';
            }
            return words[0] + words.slice(1).map(capitalize).join('');
        }
        if (mode === 'snake') {
            return splitWords(value).join('_');
        }
        if (mode === 'kebab') {
            return splitWords(value).join('-');
        }
        return value;
    }

    function splitWords(text) {
        return String(text || '')
            .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
            .replace(/[_-]+/g, ' ')
            .toLowerCase()
            .trim()
            .split(/\s+/)
            .filter(Boolean);
    }

    function capitalize(word) {
        return word.charAt(0).toUpperCase() + word.slice(1);
    }

    function filterCursorLines(keep) {
        if (!cursors.length) {
            setStatus('No cursors available for line filtering.');
            return;
        }

        markCursors();
        const result = filterHtmlLinesByCursorMarkers(editor.innerHTML, keep);
        if (!result.cursorLineCount) {
            stripEditorTransientMarkers(editor, '.cursor-marker');
            setStatus('No cursor lines found.');
            return;
        }

        clearAllCursors(false);
        editor.innerHTML = result.html;
        hydrateEditorControls(editor);
        setStatus(keep ? 'Kept only lines containing cursors.' : 'Deleted lines containing cursors.');
        scheduleSend();
    }

    function markCursors() {
        cursors.forEach(cursor => {
            if (!cursor.range || !editor.contains(cursor.range.commonAncestorContainer)) {
                return;
            }
            const marker = document.createElement('span');
            marker.className = 'cursor-marker';
            marker.setAttribute('contenteditable', 'false');
            cursor.range.cloneRange().insertNode(marker);
        });
    }

    function filterHtmlLinesByCursorMarkers(html, keep) {
        const lines = String(html || '').split(/<br\s*\/?>|\n/i);
        const cursorLines = new Set();
        const cleanedLines = lines.map((line, index) => {
            if (containsCursorMarker(line)) {
                cursorLines.add(index);
            }
            return removeCursorMarkers(line);
        });
        return {
            html: cleanedLines.filter((_, index) => keep ? cursorLines.has(index) : !cursorLines.has(index)).join('<br>'),
            cursorLineCount: cursorLines.size
        };
    }

    function containsCursorMarker(html) {
        return cursorMarkerPattern().test(String(html || ''));
    }

    function removeCursorMarkers(html) {
        return String(html || '').replace(cursorMarkerPattern(), '');
    }

    function cursorMarkerPattern() {
        return /<span\b[^>]*class=["'][^"']*\bcursor-marker\b[^"']*["'][^>]*><\/span>/gi;
    }

    function filterHighlightLines(keep) {
        const result = filterHtmlLinesByHighlights(editor.innerHTML, keep);
        if (!result.highlightedLineCount) {
            setStatus('No highlighter spans found in any line.');
            return;
        }

        clearAllCursors(false);
        editor.innerHTML = result.html;
        hydrateEditorControls(editor);
        setStatus(keep ? 'Kept only lines containing highlights.' : 'Deleted lines containing highlights.');
        scheduleSend();
    }

    function filterHtmlLinesByHighlights(html, keep) {
        const lines = String(html || '').split(/<br\s*\/?>|\n/i);
        const highlightedLines = new Set();
        lines.forEach((line, index) => {
            if (containsHighlight(line)) {
                highlightedLines.add(index);
            }
        });
        return {
            html: lines.filter((_, index) => keep ? highlightedLines.has(index) : !highlightedLines.has(index)).join('<br>'),
            highlightedLineCount: highlightedLines.size
        };
    }

    function containsHighlight(html) {
        const value = String(html || '');
        return /<span\b[^>]*class=["'][^"']*\bhighlight\d*\b[^"']*["'][^>]*>/i.test(value) ||
            /<span\b[^>]*style=["'][^"']*background(?:-color)?\s*:/i.test(value) ||
            /<tspan\b[^>]*data-spectral-svg-hl\b/i.test(value);
    }

    function blockColorResolveColor(colorSpec) {
        const spec = String(colorSpec == null ? '' : colorSpec).trim();
        const fixed = {
            1: '#f0f583',
            2: '#fd9f9f',
            3: '#aafba2',
            4: '#a5f8f8',
            5: '#f997f9',
            7: '#e3e3e3'
        };
        if (/^\d+$/.test(spec)) {
            const n = Number.parseInt(spec, 10);
            if (n === 6) {
                return document.getElementById('colorChooser')?.value || '#ccddf7';
            }
            if (fixed[n]) return fixed[n];
        }
        return spec || '#ccddf7';
    }

    function blockColorRegexes(regexes) {
        const list = Array.isArray(regexes) ? regexes : [regexes];
        return list
            .filter(item => item != null && String(item).length > 0)
            .map(item => {
                if (item instanceof RegExp) return { regex: item, negate: false };
                let pattern = String(item);
                let negate = false;
                if (pattern.startsWith('-')) {
                    if (pattern.startsWith('--')) {
                        pattern = pattern.slice(1);
                    } else {
                        negate = true;
                        pattern = pattern.slice(1);
                    }
                }
                return { regex: new RegExp(pattern, 'm'), negate };
            });
    }

    function blockColorMatches(text, regexes) {
        return regexes.every(({ regex, negate }) => {
            regex.lastIndex = 0;
            const matched = regex.test(text);
            return negate ? !matched : matched;
        });
    }

    function blockColorLineOffsets(text, startLineNum = 1, endLineNum = 'end') {
        const lineStarts = [0];
        for (let i = 0; i < text.length; i += 1) {
            if (text[i] === '\n') lineStarts.push(i + 1);
        }
        const startLine = Math.max(1, Number.parseInt(startLineNum, 10) || 1);
        const start = lineStarts[Math.min(startLine - 1, lineStarts.length - 1)] ?? text.length;
        if (endLineNum === 'end' || endLineNum == null) {
            return { start, stop: text.length };
        }
        const endLine = Math.max(startLine, Number.parseInt(endLineNum, 10) || startLine);
        return { start, stop: lineStarts[endLine] == null ? text.length : lineStarts[endLine] };
    }

    function findBraceBlocksAtLevel(text, level, start, stop) {
        let depth = 0;
        let blockStart = null;
        const blocks = [];
        for (let pos = start; pos < stop; pos += 1) {
            const ch = text[pos];
            if (ch === '{') {
                if (depth === level) blockStart = pos;
                depth += 1;
            } else if (ch === '}') {
                if (depth > 0) {
                    const closingLevel = depth - 1;
                    depth -= 1;
                    if (closingLevel === level && blockStart != null) {
                        blocks.push({ start: blockStart, end: pos + 1, text: text.slice(blockStart, pos + 1) });
                        blockStart = null;
                    }
                }
            }
        }
        return blocks;
    }

    function rangeForPlainOffsets(startOffset, endOffset) {
        const start = getTextPositionForPlainOffset(startOffset);
        const end = getTextPositionForPlainOffset(endOffset);
        if (!start || !end) return null;
        const range = document.createRange();
        range.setStart(start.node, start.offset);
        range.setEnd(end.node, end.offset);
        return range;
    }

    function applyBlockColorRanges(ranges, color, level) {
        if (color === 'sel') {
            const selection = window.getSelection();
            selection.removeAllRanges();
            ranges.forEach(rangeInfo => {
                const range = rangeForPlainOffsets(rangeInfo.start, rangeInfo.end);
                if (range) selection.addRange(range);
            });
            if (selection.rangeCount) {
                savedEditorRange = selection.getRangeAt(selection.rangeCount - 1).cloneRange();
            }
            return;
        }

        ranges.slice().reverse().forEach(rangeInfo => {
            const range = rangeForPlainOffsets(rangeInfo.start, rangeInfo.end);
            if (!range || range.collapsed) return;
            const span = document.createElement('span');
            span.className = 'block-color-highlight';
            span.style.backgroundColor = color;
            span.dataset.blockColorLevel = String(level);
            try {
                range.surroundContents(span);
            } catch (_) {
                const fragment = range.extractContents();
                span.appendChild(fragment);
                range.insertNode(span);
            }
        });
    }

    function nested_block_color(level = 0, colorSpec = 1, regexes = [], startLineNum = 1, endLineNum = 'end') {
        const parsedLevel = Number.parseInt(level, 10);
        if (!Number.isInteger(parsedLevel) || parsedLevel < 0) {
            throw new Error('nested_block_color level must be a non-negative integer');
        }
        let compiledRegexes;
        try {
            compiledRegexes = blockColorRegexes(regexes);
        } catch (error) {
            setStatus(`nested_block_color: invalid regex: ${error.message}`);
            return 0;
        }
        const text = getPlainTextForIndexing();
        const { start, stop } = blockColorLineOffsets(text, startLineNum, endLineNum);
        const blocks = findBraceBlocksAtLevel(text, parsedLevel, start, stop);
        const matches = compiledRegexes.length === 0
            ? blocks
            : blocks.filter(block => blockColorMatches(block.text, compiledRegexes));
        const color = String(colorSpec).trim() === 'sel' ? 'sel' : blockColorResolveColor(colorSpec);
        applyBlockColorRanges(matches, color, parsedLevel);
        if (color !== 'sel') {
            hydrateEditorControls(editor);
            scheduleSend();
        }
        setStatus(`nested_block_color: ${color === 'sel' ? 'selected' : 'colored'} ${matches.length} block(s) at level ${parsedLevel}.`);
        return matches.length;
    }

    function block_color(colorSpec = 1, regexes = [], startLineNum = 1, endLineNum = 'end') {
        return nested_block_color(0, colorSpec, regexes, startLineNum, endLineNum);
    }

    function createCollapsedRange(node, offset) {
        const range = document.createRange();
        range.setStart(node, Math.max(0, Math.min(offset, node.textContent.length)));
        range.collapse(true);
        return range;
    }

    function clearAllHighlight() {
        editor.normalize();

        const selectors = [
            '.highlight',
            '.highlight1',
            '.highlight2',
            '.highlight3',
            '.highlight4',
            '.highlight5',
            '.highlight6',
            '.highlight7',
            '.block-color-highlight'
        ];
        let removed = 0;

        selectors.forEach(selector => {
            editor.querySelectorAll(selector).forEach(span => {
                unwrapElement(span);
                removed += 1;
            });
        });

        editor.querySelectorAll('span[style]').forEach(span => {
            if (span.style.backgroundColor) {
                span.style.backgroundColor = '';
                if (!span.getAttribute('style')) {
                    unwrapElement(span);
                }
                removed += 1;
            }
        });

        editor.querySelectorAll('tspan[data-spectral-svg-hl]').forEach(tspan => {
            tspan.replaceWith(document.createTextNode(tspan.textContent || ''));
            removed += 1;
        });
        editor.querySelectorAll('rect[data-spectral-svg-hl-rect]').forEach(rect => {
            rect.remove();
            removed += 1;
        });

        editor.normalize();
        setStatus(`Removed ${removed} highlight element${removed === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function unwrapElement(element) {
        element.replaceWith(...Array.from(element.childNodes));
    }

    function clearFormattingElementLooksPresentational(element) {
        if (!element || element.nodeType !== Node.ELEMENT_NODE) return false;
        const tag = element.tagName.toLowerCase();
        if (tag !== 'span') return true;

        const className = element.className || '';
        if (/\b(?:highlight|highlight[1-7]|block-color-highlight|popup-overlay-temp-highlight|popup-search-hit|popup-search-current)\b/.test(className)) {
            return true;
        }

        const styleText = element.getAttribute('style') || '';
        if (/(?:background|color|font|text-decoration|text-shadow|letter-spacing|white-space|vertical-align)/i.test(styleText)) {
            return true;
        }

        const names = element.getAttributeNames();
        return names.length === 0 || names.every(name => name === 'class' || name === 'style');
    }

    function clearFormattingInFragment(fragment) {
        const selectors = [
            'span', 'font', 'b', 'strong', 'i', 'em', 'u', 's',
            'strike', 'mark', 'small', 'big', 'sub', 'sup'
        ].join(',');

        Array.from(fragment.querySelectorAll(selectors)).reverse().forEach(element => {
            if (clearFormattingElementLooksPresentational(element)) {
                unwrapElement(element);
            }
        });
    }

    function clearFormattingInSelection() {
        const range = getCurrentEditorSelectionRange();
        if (!range) {
            setStatus('Select content in the editor before clearing formatting.');
            return;
        }

        saveSnapshot();
        // Split inline wrappers at each boundary so the selected fragment owns
        // its formatting, including when both endpoints lie in one text node.
        const start = document.createComment('format-start');
        const end = document.createComment('format-end');
        const tail = range.cloneRange();
        tail.collapse(false);
        tail.insertNode(end);
        range.collapse(true);
        range.insertNode(start);
        for (const marker of [end, start]) {
            let parent = marker.parentElement;
            while (parent !== editor && parent?.matches('span,font,b,strong,i,em,u,s,strike,mark,small,big,sub,sup')
                && !parent.hasAttribute('id') && clearFormattingElementLooksPresentational(parent)) {
                const after = parent.cloneNode(false);
                while (marker.nextSibling) after.appendChild(marker.nextSibling);
                parent.after(marker);
                if (after.hasChildNodes()) marker.after(after);
                if (!parent.hasChildNodes()) parent.remove();
                parent = marker.parentElement;
            }
        }
        range.setStartAfter(start);
        range.setEndBefore(end);
        const fragment = range.extractContents();
        clearFormattingInFragment(fragment);
        range.insertNode(fragment);

        const restored = document.createRange();
        restored.setStartAfter(start);
        restored.setEndBefore(end);
        start.remove();
        end.remove();

        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(restored);
        savedEditorRange = restored.cloneRange();

        normalizeEditorDom(editor, { quiet: true });
        setStatus('Cleared formatting from selection.');
        scheduleSend();
    }

    function findOuterBraceStart(text, caret) {
        let depth = 0;
        for (let index = caret - 1; index >= 0; index--) {
            if (text[index] === '}') {
                depth++;
            } else if (text[index] === '{') {
                if (depth === 0) return index;
                depth--;
            }
        }
        return -1;
    }

    function goToOuterBraceStart() {
        saveEditorRange();
        if (!savedEditorRange || !editor.contains(savedEditorRange.startContainer)) return;

        const caret = getTextOffsetForRangePoint(savedEditorRange.startContainer, savedEditorRange.startOffset);
        const offset = findOuterBraceStart(editor.textContent, caret);
        if (offset < 0) return;

        const highlight = highlightCharacterAtOffset(offset, randomHilightColor());
        selectFlatTextRange(offset, offset);
        highlight?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        scheduleSend();
    }

    function findDelimiterMatch(text, caret) {
        const brackets = { '(': ')', '[': ']', '{': '}', ')': '(', ']': '[', '}': '{' };
        const isQuote = char => char === '"' || char === "'";
        const isUnescapedQuote = (char, offset) => {
            if (!isQuote(char)) return false;
            let index = offset;
            while (index > 0 && text[index - 1] === '\\') index--;
            return (offset - index) % 2 === 0;
        };
        const isDelimiter = offset => brackets[text[offset]] || isUnescapedQuote(text[offset], offset);
        const start = isDelimiter(caret) ? caret : caret - 1;
        if (!isDelimiter(start)) return null;

        const char = text[start];
        const quote = isQuote(char);
        const partner = quote ? char : brackets[char];
        const forward = quote ? start === caret : '([{'.includes(char);
        const step = forward ? 1 : -1;
        let depth = 0;
        for (let index = start + step; index >= 0 && index < text.length; index += step) {
            const current = text[index];
            if (quote) {
                if (current === char && isUnescapedQuote(current, index)) return { start, end: index };
            } else if (current === char) {
                depth++;
            } else if (current === partner) {
                if (depth === 0) return { start, end: index };
                depth--;
            }
        }
        return null;
    }

    function matchAndHighlightBrackets() {
        if (!savedEditorRange || !editor.contains(savedEditorRange.commonAncestorContainer)) {
            setStatus('No saved cursor position for bracket matching.');
            return;
        }

        const text = editor.textContent || '';
        const cursorOffset = getTextOffsetForRangePoint(savedEditorRange.startContainer, savedEditorRange.startOffset);
        if (cursorOffset < 0 || text.length === 0) {
            setStatus('Could not locate cursor for bracket matching.');
            return;
        }

        const match = findDelimiterMatch(text, cursorOffset);
        if (!match) {
            setStatus('No matching bracket or quote at the cursor.');
            return;
        }
        const { start: startOffset, end: matchOffset } = match;

        const color = randomHilightColor();
        [startOffset, matchOffset].sort((a, b) => b - a).forEach(offset => {
            highlightCharacterAtOffset(offset, color);
        });
        selectFlatTextRange(Math.min(startOffset, matchOffset) + 1, Math.max(startOffset, matchOffset));
        setStatus(`Matched ${text[startOffset]} with ${text[matchOffset]}.`);
        scheduleSend();
    }

    function selectFlatTextRange(startOffset, endOffset) {
        const start = getTextPositionForOffset(startOffset);
        const end = getTextPositionForOffset(endOffset);
        if (!start || !end) return false;
        const range = document.createRange();
        range.setStart(start.node, start.offset);
        range.setEnd(end.node, end.offset);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        return true;
    }

    function highlightCharacterAtOffset(offset, color) {
        const position = getTextPositionForOffset(offset, true);
        if (!position || position.node.nodeType !== Node.TEXT_NODE || position.offset >= position.node.textContent.length) {
            return;
        }

        const range = document.createRange();
        range.setStart(position.node, position.offset);
        range.setEnd(position.node, position.offset + 1);
        const span = document.createElement('span');
        span.className = 'highlight';
        span.style.backgroundColor = color;
        range.surroundContents(span);
        return span;
    }

    function getPreviousTextNode(node) {
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
        let previous = null;
        let current = walker.nextNode();
        while (current) {
            if (current === node) {
                return previous;
            }
            previous = current;
            current = walker.nextNode();
        }
        return null;
    }

    function getRangeBeforeCursor(range, count) {
        const result = document.createRange();
        let container = range.startContainer;
        let offset = range.startOffset;
        let remaining = count;

        result.setStart(container, offset);
        result.setEnd(container, offset);

        while (remaining > 0) {
            if (container.nodeType === Node.TEXT_NODE) {
                const available = Math.min(offset, remaining);
                if (available > 0) {
                    offset -= available;
                    result.setStart(container, offset);
                    remaining -= available;
                    if (remaining === 0) {
                        break;
                    }
                }
            }

            const previous = getPreviousTextNode(container);
            if (!previous) {
                break;
            }
            container = previous;
            offset = previous.textContent.length;
        }

        return result;
    }

    function normalizeRangeContainer(range) {
        const container = range.startContainer.nodeType === Node.ELEMENT_NODE
            ? range.startContainer
            : range.startContainer.parentNode;
        if (container && container.normalize) {
            container.normalize();
        }
    }

    function getNextTextNode(node) {
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
        let current = walker.nextNode();
        while (current) {
            if (current === node) {
                return walker.nextNode();
            }
            current = walker.nextNode();
        }
        return null;
    }

    function getTextOffsetForRangePoint(container, offset) {
        if (container && container.nodeType === Node.ELEMENT_NODE) {
            const preRange = document.createRange();
            preRange.selectNodeContents(editor);
            try {
                preRange.setEnd(container, offset);
                return preRange.cloneContents().textContent.length;
            } catch (error) {
                return -1;
            }
        }

        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
        let total = 0;
        let node = walker.nextNode();
        while (node) {
            if (node === container) {
                return total + Math.min(offset, node.textContent.length);
            }
            total += node.textContent.length;
            node = walker.nextNode();
        }
        return -1;
    }

    function getTextPositionForOffset(targetOffset, preferNext = false) {
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, null);
        let total = 0;
        let last = null;
        let node = walker.nextNode();
        while (node) {
            const length = node.textContent.length;
            if (targetOffset < total + length || (!preferNext && targetOffset === total + length)) {
                return { node, offset: Math.max(0, Math.min(targetOffset - total, length)) };
            }
            total += length;
            last = node;
            node = walker.nextNode();
        }
        if (last) {
            return { node: last, offset: last.textContent.length };
        }
        const textNode = document.createTextNode('');
        editor.appendChild(textNode);
        return { node: textNode, offset: 0 };
    }

    function insertNewSpectralMediaAtSelection(node) {
        giveNewSpectralMediaId(node, editor);
        const range = getInsertionRange();
        if (!range) {
            editor.appendChild(node);
            savedEditorRange = null;
        } else {
            range.collapse(false);
            insertNodeAtRange(node, range);
        }
        scheduleSend();
    }

    function insertNodeAtSelection(node) {
        const range = getInsertionRange();
        if (!range) {
            editor.appendChild(node);
            savedEditorRange = null;
            scheduleSend();
            return;
        }

        range.deleteContents();
        range.insertNode(node);
        range.setStartAfter(node);
        range.setEndAfter(node);

        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        scheduleSend();
    }

    let sourceSubstitutePopupGeneration=0,activeSourceSubstituteSerial=null;
    function invalidateSourceSubstitutePopup(){
        sourceSubstitutePopupGeneration++;
        if(activeSourceSubstituteSerial!==null&&ownsEditorRegex(activeSourceSubstituteSerial)){
            beginEditorRegexOperation();setStatus('Substitution cancelled; no changes adopted.');
        }
    }
    function showTextPopup(callback, heading, initialText) {
        invalidateSourceSubstitutePopup();
        const outputMode = typeof callback !== 'function';
        if (typeof callback !== 'function') {
            initialText = callback == null ? '' : String(callback);
            heading = heading || 'Text';
            callback = null;
        }

        ensureTextPopup();
        stopPopupSpeech('popupTextarea');
        textPopupCallback = callback;
        popupHeading.textContent = heading || '';
        popupTextarea.value = initialText || '';
        popupTextarea.readOnly = outputMode;
        if (textPopupOkButton) textPopupOkButton.style.display = outputMode ? 'none' : '';
        if (textPopupCloseButton) textPopupCloseButton.textContent = outputMode ? 'Close' : 'Cancel';
        textPopup.style.display = 'block';
        ensurePopupTextSearchControls(textPopup, popupTextarea, popupTextarea);
        popupTextarea.focus();
    }

    function submitTextPopup() {
        ensureTextPopup();
        const text = popupTextarea.value;
        const callback = textPopupCallback;
        closeTextPopup();
        if (typeof callback === 'function') {
            callback(text);
        }
        textPopupCallback = null;
        activeNoteButton = null;
        scheduleSend();
    }

    function resolveInputDialogCallback(callback) {
        if (typeof callback === 'function') return callback;
        if (typeof callback === 'string' && typeof window[callback] === 'function') return window[callback];
        return null;
    }

    function normalizeInputDialogFields(fields, defaultMultiline = false) {
        return (Array.isArray(fields) ? fields : [fields]).map(field => {
            if (typeof field === 'string') {
                return {
                    name: field,
                    label: field,
                    multiline: defaultMultiline,
                    value: ''
                };
            }
            const name = String(field?.name || field?.label || 'input');
            return {
                name,
                label: String(field?.label || name),
                multiline: Boolean(field?.multiline ?? field?.textarea ?? defaultMultiline),
                value: String(field?.value ?? field?.initialText ?? ''),
                rows: Number.parseInt(field?.rows, 10) || 8
            };
        });
    }

    function showInputDialog(title, fields, callback = null, options = {}) {
        const existing = document.getElementById('input-popup-modal');
        if (existing) existing.remove();

        const fieldSpecs = normalizeInputDialogFields(fields, Boolean(options.multiline));
        return new Promise(resolve => {
            const overlay = document.createElement('div');
            overlay.id = 'input-popup-modal';
            overlay.className = 'input-popup-overlay';

            const modal = document.createElement('div');
            modal.className = 'input-popup-modal';

            const heading = document.createElement('h3');
            heading.textContent = title || 'Input';
            modal.appendChild(heading);

            const form = document.createElement('form');
            const controls = new Map();

            fieldSpecs.forEach(field => {
                const label = document.createElement('label');
                label.textContent = `${field.label}:`;
                label.htmlFor = `input-popup-${field.name}`;

                const input = field.multiline ? document.createElement('textarea') : document.createElement('input');
                if (!field.multiline) input.type = 'text';
                input.id = `input-popup-${field.name}`;
                input.name = field.name;
                input.value = field.value || '';
                if (field.multiline) {
                    input.rows = field.rows || 8;
                }

                controls.set(field.name, input);
                form.appendChild(label);
                form.appendChild(input);
            });

            form.addEventListener('submit', event => {
                event.preventDefault();
                const values = fieldSpecs.map(field => controls.get(field.name).value);
                overlay.remove();
                const fn = resolveInputDialogCallback(callback);
                if (fn) fn(...values);
                resolve(values);
            });

            const actions = document.createElement('div');
            actions.className = 'input-popup-actions';

            const okButton = document.createElement('button');
            okButton.type = 'submit';
            okButton.textContent = 'OK';

            const cancelButton = document.createElement('button');
            cancelButton.type = 'button';
            cancelButton.textContent = 'Cancel';
            cancelButton.addEventListener('click', () => {
                overlay.remove();
                resolve(null);
            });

            actions.appendChild(okButton);
            actions.appendChild(cancelButton);
            form.appendChild(actions);
            modal.appendChild(form);
            overlay.appendChild(modal);
            document.body.appendChild(overlay);

            const first = form.querySelector('input,textarea');
            if (first) first.focus();
        });
    }

    function processStringInput(title, prompt, callback, initialText = '') {
        return showInputDialog(title, [{ name: prompt, label: prompt, multiline: false, value: initialText }], callback)
            .then(values => values ? values[0] : null);
    }

    function processTextInput(title, prompt, callback, initialText = '') {
        return showInputDialog(title, [{ name: prompt, label: prompt, multiline: true, value: initialText, rows: 12 }], callback)
            .then(values => values ? values[0] : null);
    }

    function processMultipleStringInputs(title, prompts, callback) {
        return showInputDialog(title, normalizeInputDialogFields(prompts, false), callback);
    }

    function closeTextPopup() {
        ensureTextPopup();
        stopPopupSpeech('popupTextarea');
        textPopup.style.display = 'none';
        popupTextarea.readOnly = false;
        if (textPopupOkButton) textPopupOkButton.style.display = '';
        if (textPopupCloseButton) textPopupCloseButton.textContent = 'Cancel';
        textPopupCallback = null;
    }

    function showNoteInputPopup() {
        activeNoteButton = null;
        showTextPopup(text => {
            createMessageButton('', base64EncodeUtf8(text));
        }, 'Create Note:', '');
    }

    function showNoteEditPopup(button) {
        activeNoteButton = button;
        showTextPopup(text => {
            activeNoteButton.setAttribute('data-message', base64EncodeUtf8(text));
        }, 'Edit Note:', base64DecodeUtf8(button.getAttribute('data-message') || ''));
    }

    function noteButtonClickHandler(event) {
        event.preventDefault();
        event.stopPropagation();
        if (diffNotesPickState) {
            handleDiffNotesPickClick(event);
            return;
        }
        showNoteEditPopup(event.currentTarget || event.target);
    }

    function spectralMediaNodes(root) {
        const selector = 'img, picture, svg, audio, video, .spectral-attachment';
        return Array.from(root.querySelectorAll(selector)).filter(node =>
            !node.parentElement?.closest(selector + ', button, .image-button-reveal'));
    }

    function giveNewSpectralMediaId(node, root, used = null) {
        // Only new root-level media records; never change an authored ID,
        // including SVG roots and references inside the artwork.
        if (node.id) return node.id;
        if (!used) {
            used = spectralNoteIdSet(root);
            for (const id of spectralNoteIdSet(node)) used.add(id);
        }
        const id = freshSpectralNoteId(used, 'spectral-media-');
        if (id) node.id = id;
        return id;
    }

    function identifyInsertedSpectralMedia(fragment, root, previous = null) {
        const used = spectralNoteIdSet(root);
        for (const id of spectralNoteIdSet(fragment)) used.add(id);
        for (const node of spectralMediaNodes(fragment)) {
            if (previous && previous.has(node)) continue;
            // Copies with IDs can be referenced by rich links or styles.
            // Keep them intact; the semantic reviewer flags duplicate IDs.
            giveNewSpectralMediaId(node, root, used);
        }
    }

    function spectralNoteNodes(root) {
        return Array.from(root.querySelectorAll('button.note-button, button[data-message], button[onclick*="showText"]'));
    }

    function freshSpectralNoteId(used, prefix = 'spectral-note-') {
        // getRandomValues works on local/offline documents as well as webviews.
        // Never fall back to weak/time-derived identities or overwrite a
        // custom ID. If randomness is unavailable, leave the note anonymous.
        try {
            for (let attempt = 0; attempt < 32; attempt++) {
                const bytes = new Uint8Array(16);
                crypto.getRandomValues(bytes);
                const id = prefix + Array.from(bytes, x => x.toString(16).padStart(2, '0')).join('');
                if (!used.has(id)) { used.add(id); return id; }
            }
        } catch (_) { /* legacy browser: anonymous note remains usable */ }
        return null;
    }

    function spectralNoteIdSet(root) {
        return new Set(Array.from(root.querySelectorAll('[id]'), node => node.id).filter(Boolean));
    }

    function giveNewSpectralNoteId(button, root) {
        if (button.id) return button.id;
        const id = freshSpectralNoteId(spectralNoteIdSet(root));
        if (id) button.id = id;
        return id;
    }

    function refreshInsertedSpectralNotes(fragment, root, previous = null) {
        const used = spectralNoteIdSet(root);
        for (const id of spectralNoteIdSet(fragment)) used.add(id);
        for (const button of spectralNoteNodes(fragment)) {
            if (previous && previous.has(button)) continue;
            // A copied generated note is a new record. Preserve all authored
            // non-generated IDs, even if ambiguous; the merge reviewer will
            // explicitly flag duplicates. Never modify old saved notes.
            if (button.id && !/^spectral-note-[0-9a-f]{32}$/.test(button.id)) continue;
            const id = freshSpectralNoteId(used);
            if (id) button.id = id;
            else button.removeAttribute('id');
        }
    }


    function makeMessageButton(label, encodedMessage) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'note-button';
        giveNewSpectralNoteId(button, editor);
        button.setAttribute('data-message', encodedMessage);
        button.textContent = 'N';
        button.addEventListener('click', noteButtonClickHandler);
        return button;
    }

    function createMessageButton(label, encodedMessage) {
        const button = makeMessageButton(label, encodedMessage);
        const range = getInsertionRange();
        if (range) {
            // A note decorates the selected code; it must never replace it.
            range.collapse(false);
            insertNodeAtRange(button, range);
        } else {
            editor.appendChild(button);
            savedEditorRange = null;
        }
        scheduleSend();
    }

    function getNoteButtonFromTarget(target) {
        return target && target.closest ? target.closest('.note-button') : null;
    }

    function noteSearchRegex(searchValue, opts = {}) {
        if (searchValue instanceof RegExp) {
            return new RegExp(searchValue.source, searchValue.flags.includes('g') ? searchValue.flags : searchValue.flags + 'g');
        }
        const text = String(searchValue ?? '');
        return new RegExp(opts.regex === true ? text : escapeRegex(text), 'g' + (opts.caseSensitive === true ? '' : 'i'));
    }

    function noteMatchSnippet(text, index, length, context = 45) {
        const start = Math.max(0, index - context);
        const end = Math.min(text.length, index + length + context);
        return (start > 0 ? '...' : '') + text.slice(start, end).replace(/\s+/g, ' ') + (end < text.length ? '...' : '');
    }

    function collectEmbeddedNotes(root = editor) {
        return Array.from(root.querySelectorAll('button.note-button, button[data-message], button[onclick*="showText"]'))
            .map(btn => {
                const legacy = (btn.getAttribute('onclick') || '').match(/showText\s*\(\s*([`'"])([\s\S]*?)\1/);
                const text = base64DecodeUtf8(btn.getAttribute('data-message') || (legacy ? legacy[2] : ''));
                return { btn, text };
            }).filter(note => note.text !== '');
    }

    function searchnotes(searchValue, opts = {}) {
        if (searchValue == null || String(searchValue).length === 0) {
            setStatus('searchnotes: provide a search string or RegExp.');
            return [];
        }
        let regex;
        try {
            regex = noteSearchRegex(searchValue, opts);
        } catch (error) {
            setStatus(`searchnotes: invalid pattern: ${error.message}`);
            return [];
        }
        const notes = collectEmbeddedNotes();
        const matches = [];
        const colid = Math.max(1, Math.min(7, parseInt(opts.colid || 1, 10) || 1));
        let changed = false;
        notes.forEach((note, noteIndex) => {
            regex.lastIndex = 0;
            let match;
            let localCount = 0;
            while ((match = regex.exec(note.text)) !== null) {
                localCount++;
                matches.push({
                    button: note.btn, noteIndex, matchIndex: match.index,
                    matchText: match[0], noteText: note.text,
                    snippet: noteMatchSnippet(note.text, match.index, match[0].length)
                });
                // Advance by a full code point for Unicode zero-width matches.
                if (match[0] === '') {
                    const code = note.text.codePointAt(regex.lastIndex);
                    regex.lastIndex += (regex.unicode || regex.unicodeSets) && code > 0xffff ? 2 : 1;
                }
            }
            if (localCount && opts.color) {
                note.btn.style.backgroundColor = opts.color;
                note.btn.style.borderColor = opts.color;
                changed = true;
            }
        });
        if (opts.showResults ?? document.getElementById('showSearchResults')?.checked) {
            ensureSearchResultsPopup();
            searchResultsTitle.textContent = `Note Search Results ${colid}: ${matches.length} match(es)`;
            searchResultsList.textContent = '';
            matches.forEach((match, index) => {
                const row = document.createElement('button');
                row.type = 'button';
                row.className = 'search-result-row';
                const number = document.createElement('span');
                number.className = 'search-result-number';
                number.textContent = String(index + 1);
                const snippet = document.createElement('span');
                snippet.className = 'search-result-snippet';
                snippet.textContent = `note ${match.noteIndex + 1}: ${match.snippet}`;
                row.appendChild(number);
                row.appendChild(snippet);
                row.addEventListener('click', () => {
                    if (!editor.contains(match.button)) {
                        setStatus('Note search result is no longer available.');
                        return;
                    }
                    const range = document.createRange();
                    range.selectNode(match.button);
                    const selection = window.getSelection();
                    selection.removeAllRanges();
                    selection.addRange(range);
                    savedEditorRange = range.cloneRange();
                    match.button.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    editor.focus();
                    setStatus(`Selected note ${match.noteIndex + 1}.`);
                });
                searchResultsList.appendChild(row);
            });
            showSearchResults(matches);
        }
        if (changed) scheduleSend();
        setStatus(`searchnotes: ${matches.length} match(es) in ${notes.length} note(s).`);
        return matches;
    }

    function getDiffNoteText(noteRef) {
        const button = noteRef && noteRef.nodeType ? getNoteButtonFromTarget(noteRef) : null;
        if (button) {
            return base64DecodeUtf8(button.getAttribute('data-message') || button.dataset.message || '');
        }
        return typeof noteRef === 'string' ? noteRef : '';
    }

    function normalizedDiffOptions(opts = {}) {
        return {
            normalizeEol: opts.normalizeEol !== false,
            normalizeUnicode: opts.normalizeUnicode !== false,
            normalizeNbsp: opts.normalizeNbsp !== false,
            stripBom: opts.stripBom !== false,
            ignoreTrailingWhitespace: opts.ignoreTrailingWhitespace !== false,
            ignoreAllWhitespace: opts.ignoreAllWhitespace === true
        };
    }

    function normalizeDiffTextInput(text, opts = {}) {
        const nopts = normalizedDiffOptions(opts);
        let out = String(text ?? '');

        if (nopts.stripBom) {
            out = out.replace(/^\uFEFF/, '');
        }
        if (nopts.normalizeEol) {
            out = out.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
        }
        if (nopts.normalizeNbsp) {
            out = out.replace(/\u00A0/g, ' ');
        }
        if (nopts.normalizeUnicode && typeof out.normalize === 'function') {
            try {
                out = out.normalize('NFC');
            } catch (_) {
                // Keep the original text if the browser cannot normalize it.
            }
        }

        return out;
    }

    function diffTokenCompareKey(text, granularity, opts = {}) {
        const nopts = normalizedDiffOptions(opts);
        let key = String(text ?? '');
        const mode = String(granularity || 'line').toLowerCase();

        if (nopts.ignoreTrailingWhitespace && mode.startsWith('line')) {
            key = key.replace(/[ \t]+(?=\n?$)/, '');
        }
        if (nopts.ignoreAllWhitespace) {
            key = key.replace(/\s+/g, '');
        }

        return key;
    }

    function tokeniseDiffText(text, granularity, opts = {}) {
        text = normalizeDiffTextInput(text, opts);
        const mode = String(granularity || 'line').toLowerCase();
        let parts;
        if (mode.startsWith('char')) {
            parts = Array.from(text);
        } else if (mode.startsWith('word')) {
            parts = text.match(/\S+|\s+/g) || [];
        } else {
            parts = text.match(/[^\n]*\n|[^\n]+/g) || [];
        }

        return parts.map(part => ({
            text: part,
            key: diffTokenCompareKey(part, granularity, opts)
        }));
    }

    function lcsDiffTokens(aTokens, bTokens) {
        const aLen = aTokens.length;
        const bLen = bTokens.length;
        const cells = (aLen + 1) * (bLen + 1);
        if (cells > 4000000) {
            throw new Error('diff is too large for this in-browser comparison; try line granularity or smaller notes');
        }

        const dp = Array.from({ length: aLen + 1 }, () => new Uint32Array(bLen + 1));
        for (let i = aLen - 1; i >= 0; i--) {
            for (let j = bLen - 1; j >= 0; j--) {
                dp[i][j] = aTokens[i].key === bTokens[j].key ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
            }
        }

        const out = [];
        let i = 0;
        let j = 0;
        while (i < aLen && j < bLen) {
            if (aTokens[i].key === bTokens[j].key) {
                out.push({ type: 'same', text: aTokens[i++].text });
                j++;
            } else if (dp[i + 1][j] >= dp[i][j + 1]) {
                out.push({ type: 'delete', text: aTokens[i++].text });
            } else {
                out.push({ type: 'insert', text: bTokens[j++].text });
            }
        }
        while (i < aLen) out.push({ type: 'delete', text: aTokens[i++].text });
        while (j < bLen) out.push({ type: 'insert', text: bTokens[j++].text });

        return coalesceDiffSegments(out);
    }

    function diffTokensWithTrimmedCommonEdges(aTokens, bTokens) {
        let prefix = 0;
        const maxPrefix = Math.min(aTokens.length, bTokens.length);
        while (prefix < maxPrefix && aTokens[prefix].key === bTokens[prefix].key) {
            prefix++;
        }

        let suffix = 0;
        const maxSuffix = Math.min(aTokens.length - prefix, bTokens.length - prefix);
        while (
            suffix < maxSuffix &&
            aTokens[aTokens.length - 1 - suffix].key === bTokens[bTokens.length - 1 - suffix].key
        ) {
            suffix++;
        }

        const out = [];
        if (prefix > 0) {
            out.push({ type: 'same', text: aTokens.slice(0, prefix).map(t => t.text).join('') });
        }

        const aMiddle = aTokens.slice(prefix, aTokens.length - suffix);
        const bMiddle = bTokens.slice(prefix, bTokens.length - suffix);
        if (aMiddle.length || bMiddle.length) {
            out.push(...lcsDiffTokens(aMiddle, bMiddle));
        }

        if (suffix > 0) {
            out.push({ type: 'same', text: aTokens.slice(aTokens.length - suffix).map(t => t.text).join('') });
        }

        return coalesceDiffSegments(out);
    }

    function charDiffChangedLineRun(run, opts = {}) {
        const left = run.filter(seg => seg.type === 'delete').map(seg => seg.text).join('');
        const right = run.filter(seg => seg.type === 'insert').map(seg => seg.text).join('');

        if (!left || !right) return run;

        return diffTokensWithTrimmedCommonEdges(
            tokeniseDiffText(left, 'char', opts),
            tokeniseDiffText(right, 'char', opts)
        );
    }

    function tokenDiffChangedLineRun(run, granularity, opts = {}) {
        const left = run.filter(seg => seg.type === 'delete').map(seg => seg.text).join('');
        const right = run.filter(seg => seg.type === 'insert').map(seg => seg.text).join('');

        if (!left || !right) return run;

        return diffTokensWithTrimmedCommonEdges(
            tokeniseDiffText(left, granularity, opts),
            tokeniseDiffText(right, granularity, opts)
        );
    }

    function tokenDiffAnchoredByLines(left, right, granularity, opts = {}) {
        const anchorOpts = { ...opts, ignoreTrailingWhitespace: false };
        const lineSegments = lcsDiffTokens(
            tokeniseDiffText(left, 'line', anchorOpts),
            tokeniseDiffText(right, 'line', anchorOpts)
        );

        const out = [];
        let changedRun = [];
        const flushChangedRun = () => {
            if (!changedRun.length) return;
            out.push(...tokenDiffChangedLineRun(changedRun, granularity, opts));
            changedRun = [];
        };

        lineSegments.forEach(seg => {
            if (seg.type === 'same') {
                flushChangedRun();
                out.push(seg);
            } else {
                changedRun.push(seg);
            }
        });
        flushChangedRun();

        return coalesceDiffSegments(out);
    }

    function charDiffAnchoredByLines(left, right, opts = {}) {
        const anchorOpts = { ...opts, ignoreTrailingWhitespace: false };
        const lineSegments = lcsDiffTokens(
            tokeniseDiffText(left, 'line', anchorOpts),
            tokeniseDiffText(right, 'line', anchorOpts)
        );

        const out = [];
        let changedRun = [];
        const flushChangedRun = () => {
            if (!changedRun.length) return;
            out.push(...charDiffChangedLineRun(changedRun, opts));
            changedRun = [];
        };

        lineSegments.forEach(seg => {
            if (seg.type === 'same') {
                flushChangedRun();
                out.push(seg);
            } else {
                changedRun.push(seg);
            }
        });
        flushChangedRun();

        return coalesceDiffSegments(out);
    }

    function resolveDiffGranularity(granularity) {
        const mode = String(granularity || 'line').toLowerCase();
        if (['sline', 'sword', 'schar'].includes(mode)) return mode;
        if (mode.startsWith('char')) return 'char';
        if (mode.startsWith('word')) return 'word';
        return 'line';
    }

    function diffSortedTokens(left, right, mode, opts) {
        const granularity = mode.slice(1);
        const compareKeys = (first, second) => first.key < second.key ? -1 : first.key > second.key ? 1 : 0;
        const sortedTokens = text => {
            let tokens = tokeniseDiffText(text, granularity, opts);
            if (granularity === 'line') {
                tokens = tokens.map(token => ({
                    text: token.text.endsWith('\n') ? token.text : token.text + '\n',
                    key: token.key.replace(/\n$/, '')
                }));
            } else if (granularity === 'word') {
                tokens = tokens.filter(token => /\S/.test(token.text));
            }
            return tokens.sort(compareKeys);
        };

        const leftTokens = sortedTokens(left);
        const rightTokens = sortedTokens(right);
        const segments = [];
        const appendToken = (type, token) => {
            if (granularity === 'word' && segments.length) {
                segments.push({ type: 'same', text: ' ' });
            }
            segments.push({ type, text: token.text });
        };
        let leftIndex = 0;
        let rightIndex = 0;
        while (leftIndex < leftTokens.length && rightIndex < rightTokens.length) {
            const order = compareKeys(leftTokens[leftIndex], rightTokens[rightIndex]);
            if (order === 0) {
                appendToken('same', leftTokens[leftIndex++]);
                rightIndex++;
            } else if (order < 0) {
                appendToken('delete', leftTokens[leftIndex++]);
            } else {
                appendToken('insert', rightTokens[rightIndex++]);
            }
        }
        while (leftIndex < leftTokens.length) appendToken('delete', leftTokens[leftIndex++]);
        while (rightIndex < rightTokens.length) appendToken('insert', rightTokens[rightIndex++]);
        return coalesceDiffSegments(segments);
    }

    function diffTextSegmentsForGranularity(left, right, granularity, opts = {}) {
        const mode = resolveDiffGranularity(granularity);
        if (mode.startsWith('s')) {
            return diffSortedTokens(left, right, mode, opts);
        }
        if (mode === 'char') {
            return charDiffAnchoredByLines(left, right, opts);
        }
        if (mode === 'word') {
            return tokenDiffAnchoredByLines(left, right, 'word', opts);
        }
        return lcsDiffTokens(tokeniseDiffText(left, granularity, opts), tokeniseDiffText(right, granularity, opts));
    }

    function coalesceDiffSegments(segments) {
        const merged = [];
        segments.forEach(seg => {
            const last = merged[merged.length - 1];
            if (last && last.type === seg.type) {
                last.text += seg.text;
            } else {
                merged.push({ type: seg.type, text: seg.text });
            }
        });
        return merged;
    }

    function normaliseDiffContextValue(value) {
        const n = Number(value);
        if (!Number.isFinite(n)) return 0;
        return Math.max(0, Math.floor(n));
    }

    function setDiffContext(contextBefore, contextAfter = contextBefore) {
        if (contextBefore == null || contextBefore === '') {
            return clearDiffContext();
        }

        diffContext = {
            before: normaliseDiffContextValue(contextBefore),
            after: normaliseDiffContextValue(contextAfter)
        };
        setStatus(`diffnotes: context set to ${diffContext.before} before, ${diffContext.after} after.`);
        refreshDiffNotesPopup();
        return diffContext;
    }

    function clearDiffContext() {
        diffContext = null;
        setStatus('diffnotes: context cleared.');
        refreshDiffNotesPopup();
        return null;
    }

    function getDiffContextFromOptions(opts = {}) {
        if (opts.context === false) {
            return null;
        }
        if (opts.context == null && opts.contextBefore == null && opts.contextAfter == null) {
            return diffContext;
        }
        if (Array.isArray(opts.context)) {
            return {
                before: normaliseDiffContextValue(opts.context[0]),
                after: normaliseDiffContextValue(opts.context.length > 1 ? opts.context[1] : opts.context[0])
            };
        }
        if (opts.context && typeof opts.context === 'object') {
            const before = opts.context.before ?? opts.context.after ?? 0;
            const after = opts.context.after ?? before;
            return {
                before: normaliseDiffContextValue(before),
                after: normaliseDiffContextValue(after)
            };
        }
        if (typeof opts.context === 'number' || typeof opts.context === 'string') {
            return {
                before: normaliseDiffContextValue(opts.context),
                after: normaliseDiffContextValue(opts.context)
            };
        }
        if (opts.contextBefore != null || opts.contextAfter != null) {
            const before = opts.contextBefore ?? opts.contextAfter ?? 0;
            const after = opts.contextAfter ?? before;
            return {
                before: normaliseDiffContextValue(before),
                after: normaliseDiffContextValue(after)
            };
        }
        return diffContext;
    }

    function splitDiffSegmentIntoLines(seg) {
        const pieces = String(seg.text ?? '').match(/[^\n]*\n|[^\n]+/g);
        if (!pieces) return [];
        return pieces.map(text => ({ type: seg.type, text }));
    }

    function coalesceRenderableDiffSegments(segments) {
        const merged = [];
        segments.forEach(seg => {
            const last = merged[merged.length - 1];
            if (last && last.type === seg.type && seg.type !== 'break') {
                last.text += seg.text;
            } else {
                merged.push({ type: seg.type, text: seg.text });
            }
        });
        return merged;
    }

    function applyLineDiffContext(segments, context) {
        if (!context) return segments;

        const before = normaliseDiffContextValue(context.before);
        const after = normaliseDiffContextValue(context.after);
        const lines = segments.flatMap(splitDiffSegmentIntoLines);
        const changedIndexes = [];

        lines.forEach((line, idx) => {
            if (line.type !== 'same') changedIndexes.push(idx);
        });
        if (!changedIndexes.length || !lines.length) return segments;

        const include = new Array(lines.length).fill(false);
        changedIndexes.forEach(idx => {
            const start = Math.max(0, idx - before);
            const end = Math.min(lines.length - 1, idx + after);
            for (let i = start; i <= end; i++) {
                include[i] = true;
            }
        });

        const contextual = [];
        let lastIncluded = -1;
        lines.forEach((line, idx) => {
            if (!include[idx]) return;
            if (lastIncluded !== -1 && idx > lastIncluded + 1) {
                contextual.push({ type: 'break', text: '---------- context break ----------\n' });
            }
            contextual.push(line);
            lastIncluded = idx;
        });

        return coalesceRenderableDiffSegments(contextual);
    }

    function diffhlTextWithNewlines(el) {
        let result = '';

        function walk(node) {
            if (node.nodeType === Node.TEXT_NODE) {
                result += node.textContent || '';
                return;
            }
            if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return;

            const tag = node.tagName?.toLowerCase();
            if (['div', 'p', 'li', 'tr', 'br'].includes(tag) && result && !result.endsWith('\n')) {
                result += '\n';
            }

            node.childNodes.forEach(walk);

            if (['div', 'p', 'li', 'tr'].includes(tag) && result && !result.endsWith('\n')) {
                result += '\n';
            }
        }

        walk(el);
        return result.replace(/[ \t]+\n/g, '\n');
    }

    function diffhlRangeHasStructuralBreak(range) {
        const fragment = range.cloneContents();
        return !!fragment.querySelector?.('div,p,li,tr,br,table,section,article,blockquote,h1,h2,h3,h4,h5,h6');
    }

    function diffhlCollectText(colid) {
        const editor = document.getElementById('editor');
        const id = Number(colid);
        if (!editor || !Number.isInteger(id) || id < 1) return '';

        const normalizedColor = normalizeCssColor(colorForHighlighter(id));
        const candidates = Array.from(editor.querySelectorAll('span,mark,tspan')).filter(el =>
            el.classList.contains('highlight' + id) || el.dataset.hlColid === String(id) ||
            normalizeCssColor(el.style.backgroundColor) === normalizedColor);
        const marked = new Set(candidates);
        const elements = candidates.filter(el => {
            for (let p = el.parentElement; p && p !== editor; p = p.parentElement) {
                if (marked.has(p)) return false;
            }
            return true;
        });

        let out = '';
        let prevRange = null;

        elements.forEach(el => {
            const range = document.createRange();
            range.selectNodeContents(el);

            if (out && prevRange) {
                const between = document.createRange();
                try {
                    between.setStart(prevRange.endContainer, prevRange.endOffset);
                    between.setEnd(range.startContainer, range.startOffset);
                    if (between.toString().length > 0 || diffhlRangeHasStructuralBreak(between)) {
                        if (!out.endsWith('\n')) out += '\n';
                    }
                } catch (_) {
                    if (!out.endsWith('\n')) out += '\n';
                }
            }

            out += diffhlTextWithNewlines(el);
            prevRange = range;
        });

        return out.replace(/\n{3,}/g, '\n\n').replace(/[ \t]+\n/g, '\n').trim();
    }

    function diffhl(arg1, arg2, arg3 = null) {
        let granularity = arg1;
        let colid1 = arg2;
        let colid2 = arg3;

        if (arg3 == null && Number.isInteger(Number(arg1)) && Number.isInteger(Number(arg2))) {
            granularity = 'line';
            colid1 = arg1;
            colid2 = arg2;
        }

        granularity = granularity || 'line';
        const left = diffhlCollectText(colid1);
        const right = diffhlCollectText(colid2);
        if (!left && !right) {
            setStatus(`diffhl: no text found for highlighters ${colid1} or ${colid2}.`);
            return [];
        }
        if (!left) setStatus(`diffhl: no text found for highlighter ${colid1}.`);
        if (!right) setStatus(`diffhl: no text found for highlighter ${colid2}.`);
        return renderDiffNotesPopup(left, right, { granularity });
    }

    function ensureDiffNotesPopup() {
        if (diffNotesPopup) return;
        diffNotesPopup = document.createElement('div');
        diffNotesPopup.className = 'diff-notes-popup';
        const header = document.createElement('div');
        header.className = 'diff-notes-header';
        const title = document.createElement('strong');
        title.textContent = 'Note Diff';
        const controls = document.createElement('div');
        const modes = document.createElement('select');
        modes.setAttribute('aria-label', 'Comparison mode');
        for (const mode of ['line', 'word', 'char', 'sline', 'sword', 'schar']) {
            modes.add(new Option(mode.startsWith('s') ? 'Sorted ' + mode.slice(1) : mode, mode));
        }
        modes.addEventListener('change', () => refreshDiffNotesPopup(modes.value));
        controls.appendChild(modes);
        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', closeDiffNotesPopup);
        controls.appendChild(closeButton);
        header.appendChild(title);
        header.appendChild(controls);
        diffNotesBody = document.createElement('pre');
        diffNotesBody.id = 'diffNotesBody';
        diffNotesBody.className = 'diff-notes-body';
        popupTextSearchBindTemporaryDoubleClickHighlights(diffNotesBody);
        diffNotesPopup.appendChild(header);
        diffNotesPopup.appendChild(diffNotesBody);
        document.body.appendChild(diffNotesPopup);
        ensurePopupTextSearchControls(diffNotesPopup, diffNotesBody, diffNotesBody);
    }

    let currentComparison = null;

    function refreshDiffNotesPopup(mode) {
        if (!currentComparison || diffNotesPopup?.style.display !== 'block') return;
        const { left, right, opts } = currentComparison;
        return renderDiffNotesPopup(left, right, { ...opts, granularity: mode || opts.granularity });
    }

    function renderDiffNotesPopup(text1, text2, opts = {}) {
        const mode = resolveDiffGranularity(opts.granularity || opts.mode);
        let segments;
        try {
            segments = diffTextSegmentsForGranularity(text1, text2, mode, opts);
        } catch (err) {
            setStatus(err.message);
            return [];
        }
        ensureDiffNotesPopup();
        currentComparison = { left: text1, right: text2, opts: { ...opts, granularity: mode } };
        diffNotesGranularity = mode;
        diffNotesPopup.querySelector('select').value = mode;
        const changes = segments.reduce((acc, seg) => {
            if (seg.type === 'insert' || seg.type === 'delete') acc[seg.type] += seg.text.length;
            return acc;
        }, { insert: 0, delete: 0 });
        diffNotesPopup.querySelector('strong').textContent = 'Diff (' + mode + '): -' + changes.delete + ' +' + changes.insert;
        const visible = mode.endsWith('line') ? applyLineDiffContext(segments, getDiffContextFromOptions(opts)) : segments;
        diffNotesBody.replaceChildren();
        visible.forEach(seg => {
            const span = document.createElement('span');
            span.className = 'diff-notes-' + seg.type;
            span.textContent = seg.text;
            diffNotesBody.appendChild(span);
        });
        diffNotesPopup.style.display = 'block';
        popupTextSearchRehighlight(diffNotesBody.id);
        return segments;
    }

    function closeDiffNotesPopup() {
        stopPopupSpeech('diffNotesBody');
        if (diffNotesPopup) diffNotesPopup.style.display = 'none';
    }

    function cancelDiffNotesMode(message = 'diffnotes: note selection cancelled.') {
        diffNotesPickState = null;
        editor.classList.remove('diff-notes-picking');
        setStatus(message);
    }

    function startDiffNotesPickMode(opts = {}) {
        if (uuidPickMode) cancelUuidPickMode();
        diffNotesPickState = { first: null, opts };
        editor.classList.add('diff-notes-picking');
        setStatus('diffnotes: click the first note, then the second note. Esc cancels.');
    }

    function handleDiffNotesPickClick(event) {
        const button = getNoteButtonFromTarget(event.target);
        if (!button || !diffNotesPickState) return;
        if (!diffNotesPickState.first) {
            diffNotesPickState.first = button;
            setStatus('diffnotes: first note selected; click the second note.');
            return;
        }
        const first = diffNotesPickState.first;
        const opts = diffNotesPickState.opts;
        cancelDiffNotesMode('diffnotes: comparing selected notes.');
        diffnotes(first, button, opts);
    }

    function diffnotes(note1, note2, opts = {}) {
        if (arguments.length === 0 || (arguments.length === 1 && typeof note1 === 'object' && !note1.nodeType)) {
            startDiffNotesPickMode(note1 || {});
            return;
        }
        const options = typeof opts === 'string' ? { granularity: opts } : opts;
        const left = getDiffNoteText(note1);
        const right = getDiffNoteText(note2);
        ensureDiffNotesPopup();
        return renderDiffNotesPopup(left, right, options);
    }

    function ensureTextPopup() {
        if (textPopup) {
            return;
        }

        textPopup = document.createElement('div');
        textPopup.id = 'textPopup';
        textPopup.className = 'text-popup';

        popupHeading = document.createElement('div');
        popupHeading.id = 'popupTextAreaHeading';
        popupHeading.className = 'text-popup-heading';
        textPopup.appendChild(popupHeading);

        popupTextarea = document.createElement('textarea');
        popupTextarea.id = 'popupTextarea';
        textPopup.appendChild(popupTextarea);

        const actions = document.createElement('div');
        actions.className = 'text-popup-actions';

        textPopupOkButton = document.createElement('button');
        textPopupOkButton.type = 'button';
        textPopupOkButton.textContent = 'OK';
        textPopupOkButton.addEventListener('click', submitTextPopup);

        textPopupCloseButton = document.createElement('button');
        textPopupCloseButton.type = 'button';
        textPopupCloseButton.textContent = 'Cancel';
        textPopupCloseButton.addEventListener('click', closeTextPopup);

        actions.appendChild(createPopupReadAloudButton('popupTextarea'));
        actions.appendChild(textPopupOkButton);
        actions.appendChild(textPopupCloseButton);
        textPopup.appendChild(actions);
        document.body.appendChild(textPopup);
    }

    function ensureFindReplaceDialog() {
        if (findReplaceDialog) {
            return;
        }

        findReplaceDialog = document.createElement('div');
        findReplaceDialog.id = 'findReplaceDialog';
        findReplaceDialog.className = 'find-replace-dialog';
        findReplaceDialog.innerHTML = [
            '<h3>Find & Replace</h3>',
            '<label for="findPattern">Find (pattern):</label>',
            '<input type="text" id="findPattern">',
            '<label for="replaceText">Replace with:</label>',
            '<input type="text" id="replaceText">',
            '<label><input type="checkbox" id="useRegex" checked> Use Regular Expression</label>',
            '<label><input type="checkbox" id="caseSensitive" checked> Case Sensitive</label>',
            '<label><input type="checkbox" id="cursorOnlyMode"> Place cursors only</label>',
            '<div class="find-replace-actions">',
            '<button type="button" id="runFindReplace">Replace All</button>',
            '<button type="button" id="hideFindReplace">Cancel</button>',
            '</div>'
        ].join('');
        document.body.appendChild(findReplaceDialog);

        document.getElementById('runFindReplace').addEventListener('click', runFindReplace);
        document.getElementById('hideFindReplace').addEventListener('click', hideFindReplaceDialog);
        document.getElementById('findPattern').addEventListener('keydown', runFindReplaceOnEnter);
        document.getElementById('replaceText').addEventListener('keydown', runFindReplaceOnEnter);
    }

    function showFindReplaceDialog() {
        invalidateCursorDialog();
        ensureFindReplaceDialog();
        findReplaceDialog.style.display = 'block';
        document.getElementById('findPattern').focus();
    }

    function hideFindReplaceDialog() {
        invalidateCursorDialog();
        ensureFindReplaceDialog();
        findReplaceDialog.style.display = 'none';
    }

    function runFindReplaceOnEnter(event) {
        if (event.key === 'Enter') {
            event.preventDefault();
            runFindReplace();
        }
    }

    let cursorDialogGeneration=0,activeCursorDialogSerial=null;
    const observedCursorDialogs=new WeakSet();
    function invalidateCursorDialog(){
        cursorDialogGeneration++;
        if(activeCursorDialogSerial!==null&&ownsEditorRegex(activeCursorDialogSerial)){
            beginEditorRegexOperation();setStatus('Find/Replace operation cancelled; no changes adopted.');
        }
    }
    function observeCursorDialog(dialog){
        if(dialog&&!observedCursorDialogs.has(dialog)){
            observedCursorDialogs.add(dialog);
            dialog.addEventListener('input',invalidateCursorDialog);
            dialog.addEventListener('change',invalidateCursorDialog);
        }
    }
    async function runFindReplace() {
        const dialog=document.getElementById('findReplaceDialog');
        observeCursorDialog(dialog);invalidateCursorDialog();
        const generation=cursorDialogGeneration;
        const findPattern=document.getElementById('findPattern').value;
        const replaceText=document.getElementById('replaceText').value;
        const useRegex=document.getElementById('useRegex').checked;
        const caseSensitive=document.getElementById('caseSensitive').checked;
        const cursorOnlyMode=document.getElementById('cursorOnlyMode').checked;
        if(cursorOnlyMode){
            const inputCurrent=()=>generation===cursorDialogGeneration&&document.getElementById('findReplaceDialog')===dialog&&dialog.style.display!=='none'&&
                document.getElementById('findPattern').value===findPattern&&document.getElementById('useRegex').checked===useRegex&&
                document.getElementById('caseSensitive').checked===caseSensitive&&document.getElementById('cursorOnlyMode').checked;
            if(await addInteractiveSourceCursors(findPattern,useRegex,caseSensitive,inputCurrent)&&inputCurrent())hideFindReplaceDialog();
            return;
        }
        const inputCurrent=()=>generation===cursorDialogGeneration&&document.getElementById('findReplaceDialog')===dialog&&dialog.style.display!=='none'&&
            document.getElementById('findPattern').value===findPattern&&document.getElementById('replaceText').value===replaceText&&
            document.getElementById('useRegex').checked===useRegex&&document.getElementById('caseSensitive').checked===caseSensitive&&!document.getElementById('cursorOnlyMode').checked;
        if(await addInteractiveSourceReplacement(findPattern,replaceText,useRegex,caseSensitive,inputCurrent)&&inputCurrent())hideFindReplaceDialog();
    }

    function replace(findPattern, replaceText, useRegex = true, caseSensitive = true) {
        if (!findPattern) {
            setStatus('Please enter a pattern to find.');
            return;
        }

        const flags = caseSensitive ? 'g' : 'gi';
        let regex;
        try {
            regex = useRegex ? new RegExp(findPattern, flags) : new RegExp(escapeRegex(findPattern), flags);
        } catch (error) {
            setStatus(`Invalid regular expression: ${error.message}`);
            return;
        }

        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!parent || parent.closest('button, a, textarea, #textPopup, #findReplaceDialog')) {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });
        const replacements = [];

        let node = walker.nextNode();
        while (node) {
            regex.lastIndex = 0;
            if (regex.test(node.textContent || '')) {
                regex.lastIndex = 0;
                replacements.push({ node, newText: node.textContent.replace(regex, replaceText) });
            }
            node = walker.nextNode();
        }

        replacements.forEach(({ node: textNode, newText }) => {
            textNode.textContent = newText;
        });
        hideFindReplaceDialog();
        setStatus(`${replacements.length} node(s) replaced.`);
        scheduleSend();
    }

    function hl(pattern, colid = 1, flags = '') {
        const caseInsensitive = document.getElementById('caseInsensitive');
        const oldCaseInsensitive = caseInsensitive?.checked;
        if (caseInsensitive) caseInsensitive.checked = String(flags || '').includes('i');
        const count = highlightPattern(pattern, Number.parseInt(colid, 10) || 1, flags);
        if (caseInsensitive) caseInsensitive.checked = oldCaseInsensitive;
        if (!editorHighlightLimitRefused) {
            setStatus(`hl: highlighted ${count} match${count === 1 ? '' : 'es'}.`);
            if (count > 0) scheduleSend();
        }
        return count;
    }

    function showHighlightPopup() {
        showTextPopup(raw => {
            const lines = String(raw || '').split(/\r?\n/);
            const pattern = lines.shift() || '';
            const colid = (lines.shift() || '1').trim();
            const flags = (lines.shift() || '').trim();
            void runEditorPopupHighlight(pattern,colid,flags);
        }, 'Highlight: regex, color id, optional flags', '');
    }

    function sub(pattern, replacement, flags = '', firstLine = null, lastLine = null) {
        return substitute(pattern, replacement, flags, firstLine, lastLine);
    }

    function fsub(colid, pattern, replacement, flags = '', firstLine = null, lastLine = null) {
        return filteredSubstitute(colid, pattern, replacement, flags, firstLine, lastLine);
    }

    function showSubstitutePopup() {
        const opening=editorRegexStamp();let generation;
        showTextPopup(raw => {
            const current=()=>generation===sourceSubstitutePopupGeneration&&sameEditorRegexStamp(opening,editorRegexStamp());
            if(!current()){setStatus('Substitution document or popup changed; reopen Substitute.');return;}
            const lines=String(raw||'').split(/\r?\n/);
            const pattern=lines.shift()||'',replacement=lines.shift()||'',flags=(lines.shift()||'').trim(),
                firstLine=(lines.shift()||'').trim(),lastLine=(lines.shift()||'').trim();
            if(lines.some(x=>x.trim())){setStatus('Substitute expects pattern, replacement, flags and two line fields.');return;}
            return addInteractiveSourceReplacement(pattern,replacement,true,true,current,{flags,firstLine,lastLine});
        }, 'Substitute: pattern, replacement, optional flags, first line, last line', '');
        generation=sourceSubstitutePopupGeneration;
    }


    function substitute(pattern, replacement, flags = '', firstLine = null, lastLine = null) {
        if (!pattern) {
            setStatus('sub: pattern is required.');
            return 0;
        }

        let regex;
        try {
            regex = new RegExp(String(pattern), regexFlagsForSubstitution(flags));
        } catch (error) {
            setStatus(`sub: invalid regex: ${error.message}`);
            return 0;
        }

        const text = getPlainTextForIndexing();
        const bounds = lineBoundsForSubstitution(text, firstLine, lastLine);
        if (!bounds) {
            setStatus(`sub: invalid line range ${firstLine}, ${lastLine}.`);
            return 0;
        }

        let count = 0;
        const replacements = collectTextNodeSpansInPlainRange(bounds.start, bounds.end)
            .map(({ node, startOffset, endOffset }) => {
                const original = node.textContent || '';
                const slice = original.slice(startOffset, endOffset);
                regex.lastIndex = 0;
                const updatedSlice = slice.replace(regex, (...args) => {
                    count += 1;
                    return replacementValue(replacement, args);
                });
                return {
                    node,
                    newText: original.slice(0, startOffset) + updatedSlice + original.slice(endOffset)
                };
            });
        if (!count) {
            setStatus('sub: no matches.');
            return 0;
        }

        replacements.forEach(({ node, newText }) => {
            node.textContent = newText;
        });
        hydrateEditorControls(editor);
        setStatus(`sub: replaced ${count} match${count === 1 ? '' : 'es'}.`);
        scheduleSend();
        return count;
    }

    function filteredSubstitute(colid, pattern, replacement, flags = '', firstLine = null, lastLine = null) {
        if (!pattern) {
            setStatus('fsub: pattern is required.');
            return 0;
        }
        const parsedColid = Number.parseInt(colid, 10);
        const highlightClass = `highlight${parsedColid}`;
        if (!/^highlight[1-7]$/.test(highlightClass)) {
            setStatus(`fsub: invalid color id ${colid}.`);
            return 0;
        }
        const highlightColor = normalizeCssColor(colorForHighlighter(parsedColid));

        let regex;
        try {
            regex = new RegExp(String(pattern), regexFlagsForSubstitution(flags));
        } catch (error) {
            setStatus(`fsub: invalid regex: ${error.message}`);
            return 0;
        }

        const lineRange = parseLineRange(firstLine, lastLine);
        if (lineRange === null) {
            setStatus(`fsub: invalid line range ${firstLine}, ${lastLine}.`);
            return 0;
        }

        let count = 0;
        const replacements = collectHighlightedTextNodeSpans(highlightClass, highlightColor, lineRange)
            .map(({ node, startOffset, endOffset }) => {
                const original = node.textContent || '';
                const slice = original.slice(startOffset, endOffset);
                regex.lastIndex = 0;
                const updatedSlice = slice.replace(regex, (...args) => {
                    count += 1;
                    return replacementValue(replacement, args);
                });
                return {
                    node,
                    newText: original.slice(0, startOffset) + updatedSlice + original.slice(endOffset)
                };
            });
        if (!count) {
            setStatus('fsub: no matches.');
            return 0;
        }

        replacements.forEach(({ node, newText }) => {
            node.textContent = newText;
        });
        hydrateEditorControls(editor);
        setStatus(`fsub: replaced ${count} match${count === 1 ? '' : 'es'} inside .${highlightClass}.`);
        scheduleSend();
        return count;
    }

    function regexFlagsForSubstitution(flags) {
        const flagSet = new Set(String(flags || '').replace(/[gs]/g, '').split('').filter(Boolean));
        flagSet.add('g');
        return Array.from(flagSet).join('');
    }

    function parseLineRange(firstLine, lastLine) {
        if (firstLine == null || firstLine === '') {
            return { first: 1, last: Infinity };
        }
        const first = Number.parseInt(firstLine, 10);
        const last = lastLine == null || lastLine === '' ? first : Number.parseInt(lastLine, 10);
        if (!Number.isFinite(first) || !Number.isFinite(last) || first < 1 || last < first) {
            return null;
        }
        return { first, last };
    }

    function collectHighlightedTextNodeSpans(highlightClass, highlightColor, lineRange) {
        const spans = [];
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
            acceptNode(node) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    if (node.matches && node.matches('.line-number, .cursor, .cursor-marker, button, textarea, input, select, #textPopup, #findReplaceDialog')) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    return node.tagName && node.tagName.toUpperCase() === 'BR'
                        ? NodeFilter.FILTER_ACCEPT
                        : NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let lineNumber = 1;
        let node = walker.nextNode();
        while (node) {
            if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toUpperCase() === 'BR') {
                lineNumber += 1;
            } else if (node.nodeType === Node.TEXT_NODE) {
                const text = node.textContent || '';
                let segmentStart = 0;
                for (let index = 0; index <= text.length; index += 1) {
                    if (index === text.length || text.charAt(index) === '\n') {
                        if (lineNumber >= lineRange.first && lineNumber <= lineRange.last) {
                            const parent = node.parentElement;
                            if (parent && textNodeIsInHighlighter(parent, highlightClass, highlightColor) && segmentStart < index) {
                                spans.push({ node, startOffset: segmentStart, endOffset: index });
                            }
                        }
                        if (index < text.length && text.charAt(index) === '\n') {
                            lineNumber += 1;
                            segmentStart = index + 1;
                        }
                    }
                }
            }
            node = walker.nextNode();
        }
        return spans;
    }

    function textNodeIsInHighlighter(element, highlightClass, highlightColor) {
        let current = element;
        while (current && current !== editor) {
            if (current.classList && current.classList.contains(highlightClass)) {
                return true;
            }
            if (current.nodeType === Node.ELEMENT_NODE) {
                const inlineColor = normalizeCssColor(current.style && current.style.backgroundColor);
                if (inlineColor && inlineColor === highlightColor) {
                    return true;
                }
                const computedColor = normalizeCssColor(window.getComputedStyle(current).backgroundColor);
                if (computedColor && computedColor === highlightColor) {
                    return true;
                }
            }
            current = current.parentElement;
        }
        return false;
    }

    function normalizeCssColor(color) {
        const probe = normalizeCssColor.probe || (normalizeCssColor.probe = document.createElement('span'));
        probe.style.color = '';
        probe.style.color = String(color || '');
        if (!probe.style.color) {
            return '';
        }
        document.body.appendChild(probe);
        const normalized = window.getComputedStyle(probe).color;
        probe.remove();
        return normalized;
    }

    function collectTextNodeSpansInPlainRange(startOffset, endOffset) {
        const spans = [];
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
            acceptNode(node) {
                if (node.nodeType === Node.ELEMENT_NODE) {
                    if (node.matches && node.matches('.line-number, .cursor, .cursor-marker, button, textarea, input, select, #textPopup, #findReplaceDialog')) {
                        return NodeFilter.FILTER_REJECT;
                    }
                    return node.tagName && node.tagName.toUpperCase() === 'BR'
                        ? NodeFilter.FILTER_ACCEPT
                        : NodeFilter.FILTER_SKIP;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let total = 0;
        let node = walker.nextNode();
        while (node && total < endOffset) {
            if (node.nodeType === Node.TEXT_NODE) {
                const length = node.textContent.length;
                const nodeStart = total;
                const nodeEnd = total + length;
                if (nodeEnd > startOffset && nodeStart < endOffset) {
                    spans.push({
                        node,
                        startOffset: Math.max(0, startOffset - nodeStart),
                        endOffset: Math.min(length, endOffset - nodeStart)
                    });
                }
                total = nodeEnd;
            } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName.toUpperCase() === 'BR') {
                total += 1;
            }
            node = walker.nextNode();
        }
        return spans;
    }

    function replacementValue(replacement, regexArgs) {
        if (typeof replacement === 'function') {
            return replacement(...regexArgs);
        }
        const match = regexArgs[0] || '';
        const groups = regexArgs.slice(1, -2);
        return String(replacement || '').replace(/\$(\$|&|\d{1,2})/g, (token, ref) => {
            if (ref === '$') return '$';
            if (ref === '&') return match;
            const index = Number.parseInt(ref, 10);
            return groups[index - 1] == null ? '' : groups[index - 1];
        });
    }

    function lineBoundsForSubstitution(text, firstLine, lastLine) {
        const source = String(text || '').replace(/\r\n|\r/g, '\n');
        if (firstLine == null || firstLine === '') {
            return { start: 0, end: source.length };
        }
        const first = Number.parseInt(firstLine, 10);
        const last = lastLine == null || lastLine === '' ? first : Number.parseInt(lastLine, 10);
        if (!Number.isFinite(first) || !Number.isFinite(last) || first < 1 || last < first) {
            return null;
        }

        const lines = source.split('\n');
        if (first > lines.length) {
            return null;
        }
        const safeLast = Math.min(last, lines.length);
        const start = lines.slice(0, first - 1).reduce((sum, line) => sum + line.length + 1, 0);
        const end = lines.slice(0, safeLast).reduce((sum, line, index) => {
            const hasFollowingNewline = index < lines.length - 1;
            return sum + line.length + (hasFollowingNewline ? 1 : 0);
        }, 0);
        return { start, end };
    }

    function escapeRegex(str) {
        return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    // BEGIN SHARED SOURCE REGEX CURSORS
    // Build the same visible source projection as the source clipboard, retaining
    // exact literal Text-node spans. Rich atoms and their descendants never
    // supply cursor anchors; synthetic separators are not guessed positions.
    function sourceRegexCursorIndex(root) {
        const pieces = [];
        let size = 0, visited = 0;
        const push = (text, node = null) => {
            if (!text) return;
            size += text.length;
            if (size > 2 * 1024 * 1024) throw Error('Source exceeds the cursor-search budget.');
            pieces.push({ text, node });
        };
        function walk(parent, depth) {
            if (depth > 128) throw Error('Editor layout is too deeply nested for cursor search.');
            for (const child of parent.childNodes) {
                if (++visited > 100000) throw Error('Editor layout exceeds the cursor-search budget.');
                if (child.nodeType === Node.TEXT_NODE) {
                    push(child.textContent, child);
                } else if (child.nodeType === Node.ELEMENT_NODE) {
                    if (child.matches(sourceExcludedSelector())) continue;
                    const tag = child.tagName.toUpperCase();
                    if (tag === 'BR') { push('\n'); continue; }
                    const firstPiece = pieces.length;
                    walk(child, depth + 1);
                    if (['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag)) push('\n');
                    else if (tag === 'TR') {
                        while (pieces.length > firstPiece) {
                            const last = pieces[pieces.length - 1], trimmed = last.text.replace(/\t+$/, '');
                            if (trimmed === last.text) break;
                            size -= last.text.length - trimmed.length;
                            if (trimmed) { last.text = trimmed; break; }
                            pieces.pop();
                        }
                        push('\n');
                    } else if (tag === 'TD' || tag === 'TH') push('\t');
                }
            }
        }
        walk(root, 0);
        const source = pieces.map(p => p.text).join('');
        const clone = root.cloneNode(true);
        stripSourceExcludedNodes(clone);
        if (source !== sourceClipboardTreeText(clone)) throw Error('Source projection could not be verified.');
        const spans = [];
        let offset = 0;
        for (const { text, node } of pieces) {
            if (node) spans.push({ node, start: offset, end: offset + text.length });
            offset += text.length;
        }
        return { source, spans };
    }

    function sourceRegexCursorTextEligible(node, root) {
        if (node?.nodeType !== Node.TEXT_NODE || !root.contains(node) || sourceExcludedAncestor(node, root)) return false;
        for (let p = node.parentElement; p && p !== root; p = p.parentElement) {
            if (p.matches('a, script, style, textarea, input, select, [contenteditable="false"]')) return false;
        }
        return root.getAttribute?.('contenteditable') !== 'false';
    }

    function mapSourceCursorStarts(root, snapshot, starts) {
        const { source, spans } = snapshot;
        const points = [];
        let spanIndex = 0, skipped = 0, previous = -1;
        if (!Array.isArray(starts) || starts.length > 2000) throw Error('More than 2,000 matches; narrow the search before placing cursors.');
        for (const at of starts) {
            if (!Number.isSafeInteger(at) || at < 0 || at > source.length || at <= previous) throw Error('Invalid cursor match coordinates.');
            previous = at;
            while (spanIndex < spans.length && spans[spanIndex].end <= at) spanIndex++;
            let span = spans[spanIndex];
            if (!span && at === source.length && spans.at(-1)?.end === at) span = spans.at(-1);
            const splitsPair = at > 0 && at < source.length && /[\uD800-\uDBFF]/.test(source[at - 1]) && /[\uDC00-\uDFFF]/.test(source[at]);
            if (span && span.start <= at && at <= span.end && !splitsPair && sourceRegexCursorTextEligible(span.node, root)) {
                points.push({ node: span.node, offset: at - span.start });
            } else skipped++;
        }
        return { source, points, count: starts.length, skipped };
    }

    function planSourceRegexCursors(root, pattern, useRegex, caseSensitive) {
        pattern = String(pattern ?? '');
        if (!pattern) throw Error('Please enter a pattern for cursor placement.');
        if (pattern.length > 4096) throw Error('Cursor-search pattern exceeds the local limit.');
        const regex = new RegExp(useRegex ? pattern : pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), caseSensitive ? 'g' : 'gi');
        const snapshot = sourceRegexCursorIndex(root), starts = [];
        let match;
        while ((match = regex.exec(snapshot.source)) !== null) {
            if (starts.length >= 2000) throw Error('More than 2,000 matches; narrow the search before placing cursors.');
            const at = match.index;
            starts.push(at);
            if (!match[0].length) regex.lastIndex = at + ((snapshot.source.codePointAt(at) ?? 0) > 0xffff ? 2 : 1);
        }
        return mapSourceCursorStarts(root, snapshot, starts);
    }

    // Immutable source and node identity on each side of an async worker.
    // No arbitrary regex runs here. The cursor plan remains source-only.
    function captureSourceCursorSnapshot(root) {
        const snapshot = sourceRegexCursorIndex(root);
        return { source: snapshot.source, spans: snapshot.spans.map(p => ({ ...p, raw: p.node.textContent, eligible: sourceRegexCursorTextEligible(p.node, root) })) };
    }
    function sameSourceCursorSnapshot(a, b) {
        return a.source === b.source && a.spans.length === b.spans.length && a.spans.every((p,i) => {
            const q = b.spans[i];
            return p.node === q.node && p.start === q.start && p.end === q.end && p.raw === q.raw && p.eligible === q.eligible;
        });
    }
    async function planInteractiveSourceCursors(root, pattern, useRegex, caseSensitive, session, api, current) {
        pattern = String(pattern ?? '');
        if (!pattern || pattern.length > api.bounds.cursorPattern) return { status: 'invalid' };
        const expression = useRegex ? pattern : pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (expression.length > api.bounds.cursorPattern) return { status: 'invalid' };
        if (!current()) return { status: 'stale' };
        const before = captureSourceCursorSnapshot(root);
        if (!current()) return { status: 'stale' };
        const reply = await session.run({ mode: 'cursor', pattern: expression, flags: caseSensitive ? 'g' : 'gi', streams: [before.source] });
        if (!current()) return { status: 'stale' };
        const verifiedReply = api.validateReply(reply, [before.source], 'cursor');
        if (!verifiedReply || verifiedReply.status !== 'ok') return { status: verifiedReply?.status || (['timeout','unavailable','cancelled'].includes(reply?.status) ? reply.status : 'error') };
        const after = captureSourceCursorSnapshot(root);
        if (!current() || !sameSourceCursorSnapshot(before, after)) return { status: 'stale' };
        return { status: 'ok', plan: mapSourceCursorStarts(root, after, verifiedReply.rows[0].map(hit => hit[0])) };
    }

    // Keep prior cursors and all rich content on invalid/no-match/failed
    // preparation. Only create transient markers in proven literal Text
    // nodes, from the end backwards. Remove only the old editor markers,
    // never an authored .cursor class inside an SVG, note, or attachment.
    function installSourceRegexCursors(root, plan, previous) {
        if (!plan.points.length) return [];
        const doc = root.ownerDocument, old = new Set();
        for (const marker of root.querySelectorAll('.cursor')) {
            if (marker.tagName === 'SPAN' && !marker.matches(sourceRichAtomSelector()) && !sourceExcludedAncestor(marker.parentNode, root)) old.add(marker);
        }
        for (const cursor of previous) {
            const span = cursor.span;
            if (span && root.contains(span) && span.tagName === 'SPAN' && span.matches('.cursor') && !span.matches(sourceRichAtomSelector())) old.add(span);
        }
        for (const span of old) {
            if (span.childNodes.length) throw Error('A prior cursor contains content; remove it deliberately before bulk cursor placement.');
        }
        const ranges = plan.points.map(({ node, offset }) => {
            if (!sourceRegexCursorTextEligible(node, root) || !Number.isSafeInteger(offset) || offset < 0 || offset > node.textContent.length) {
                throw Error('A source cursor anchor is no longer available.');
            }
            const r = doc.createRange(); r.setStart(node, offset); r.collapse(true); return r;
        });
        const placed = [];
        try {
            for (const range of ranges.reverse()) {
                if (!sourceRegexCursorTextEligible(range.startContainer, root)) throw Error('Source cursor location changed.');
                const span = doc.createElement('span');
                span.className = 'cursor'; span.setAttribute('contenteditable', 'false');
                const cursor = { span, range: null }; placed.push(cursor);
                range.insertNode(span);
                const after = doc.createRange(); after.setStartAfter(span); after.collapse(true);
                cursor.range = after;
            }
            const clone = root.cloneNode(true); stripSourceExcludedNodes(clone);
            if (sourceClipboardTreeText(clone) !== plan.source) throw Error('Cursor insertion changed the source projection.');
        } catch (error) {
            for (const { span } of placed) if (span.parentNode) span.remove();
            throw error;
        }
        for (const span of old) if (span.parentNode) span.remove();
        return placed.reverse();
    }
    // END SHARED SOURCE REGEX CURSORS

    // BEGIN SHARED GUARDED SOURCE REPLACE
    function captureSourceReplaceSnapshot(root) {
        const html=root.innerHTML;
        if(html.length>16*1024*1024)throw Error('Rich editor exceeds the replacement snapshot budget.');
        const snapshot=captureSourceCursorSnapshot(root),targets=[];
        for(const [index,p] of snapshot.spans.entries()){
            // Never edit a partially projected text node (e.g. table trim).
            if(p.eligible&&p.raw.length===p.end-p.start&&p.raw===snapshot.source.slice(p.start,p.end))
                targets.push({index,...p});
        }
        return {...snapshot,html,targets};
    }
    function replacementShadowMatches(a,b){
        return a.html===b.html&&a.source===b.source&&a.spans.length===b.spans.length&&a.spans.every((p,i)=>{
            const q=b.spans[i];return p.start===q.start&&p.end===q.end&&p.raw===q.raw&&p.eligible===q.eligible;
        });
    }
    // Explicit structural source row range. The first and last rows are
    // inclusive, including a following separator when it is literal text.
    function sourceSubstituteBounds(source,firstLine,lastLine){
        if(!firstLine)return {start:0,end:source.length};
        if(!/^[1-9]\d*$/.test(firstLine)||lastLine&&!/^[1-9]\d*$/.test(lastLine))return null;
        const first=Number(firstLine),last=lastLine?Number(lastLine):first;
        if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||last<first)return null;
        let line=1,start=first===1?0:null,end=source.length;
        for(const m of source.matchAll(/\r\n?|\n/g)){
            const after=m.index+m[0].length;
            if(line===last){end=after;break;}
            if(++line===first)start=after;
        }
        return start===null?null:{start,end};
    }
    function sourceReplacementTargets(snapshot,options){
        if(!options)return snapshot.targets.map(p=>({...p,sliceStart:0,sliceEnd:p.raw.length,text:p.raw}));
        const bounds=sourceSubstituteBounds(snapshot.source,options.firstLine,options.lastLine);
        if(!bounds)return null;
        const targets=[];
        for(const p of snapshot.targets){
            if(p.end<=bounds.start||p.start>=bounds.end)continue;
            const sliceStart=Math.max(0,bounds.start-p.start),sliceEnd=Math.min(p.raw.length,bounds.end-p.start);
            if(sliceStart<sliceEnd)targets.push({...p,sliceStart,sliceEnd,text:p.raw.slice(sliceStart,sliceEnd)});
        }
        return targets;
    }
    function buildSourceReplacementPlan(snapshot,reply,api,targets=sourceReplacementTargets(snapshot),mode='replace'){
        const checked=api.validateReply(reply,targets.map(p=>p.text),mode);
        if(!checked||checked.status!=='ok')throw Error('Invalid source replacement response.');
        const changed=[];let expected='',sourceAt=0;
        for(const row of checked.rows){
            const target=targets[row.stream];let text=target.raw.slice(0,target.sliceStart),at=0;
            for(const [start,end,replacement] of row.edits){text+=target.text.slice(at,start)+replacement;at=end;}
            text+=target.text.slice(at)+target.raw.slice(target.sliceEnd);
            if(text===target.raw)continue;
            if(target.start<sourceAt)throw Error('Overlapping source replacement ranges.');
            expected+=snapshot.source.slice(sourceAt,target.start)+text;sourceAt=target.end;
            changed.push({index:target.index,node:target.node,before:target.raw,after:text});
        }
        expected+=snapshot.source.slice(sourceAt);
        if(expected.length>api.bounds.replaceUnits)throw Error('Replaced source exceeds the exact source budget.');
        return {snapshot,changed,expected,count:checked.count};
    }
    async function planInteractiveSourceReplace(root,pattern,replacement,useRegex,caseSensitive,session,api,current,options=null){
        pattern=String(pattern??'');replacement=String(replacement??'');
        const expression=useRegex?pattern:pattern.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
        if(!pattern||expression.length>api.bounds.replacePattern||replacement.length>api.bounds.replaceText)return {status:'invalid'};
        if(!current())return {status:'stale'};
        const before=captureSourceReplaceSnapshot(root);
        if(!current())return {status:'stale'};
        const targets=sourceReplacementTargets(before,options);
        if(!targets)return {status:'invalid-range'};
        const mode=options?'substitute':'replace',flags=options?Array.from(new Set(String(options.flags||'').replace(/[gs]/g,'')+'g')).join(''):caseSensitive?'g':'gi';
        const reply=await session.run({mode,pattern:expression,replacement,flags,streams:targets.map(p=>p.text)});
        if(!current())return {status:'stale'};
        if(reply?.status!=='ok')return {status:reply?.status||'error'};
        const after=captureSourceReplaceSnapshot(root);
        if(!current()||before.html!==after.html||!sameSourceCursorSnapshot(before,after))return {status:'stale'};
        return {status:'ok',plan:buildSourceReplacementPlan(after,reply,api,sourceReplacementTargets(after,options),mode)};
    }
    function commitSourceReplacement(root,plan,current){
        if(!plan.changed.length)return false;
        const {snapshot,changed,expected}=plan;
        if(!current()||root.innerHTML!==snapshot.html||!sameSourceCursorSnapshot(snapshot,captureSourceCursorSnapshot(root)))
            throw Error('Source replacement became stale.');
        const clone=root.cloneNode(true),shadow=captureSourceReplaceSnapshot(clone);
        if(!replacementShadowMatches(snapshot,shadow))throw Error('Detached replacement preview does not match original.');
        for(const edit of changed){
            const p=shadow.spans[edit.index];
            if(!p?.eligible||p.raw!==edit.before)throw Error('Detached replacement target changed.');
            p.node.textContent=edit.after;
        }
        // Verify the full visible source, including all untouched spans and
        // synthetic separators, before touching live rich material.
        const verified=captureSourceReplaceSnapshot(clone),expectedHtml=clone.innerHTML;
        if(verified.source!==expected||!current())throw Error('Detached replacement changes unexpected source material.');
        const template=root.ownerDocument.createElement('template');
        template.innerHTML=expectedHtml;
        if(template.innerHTML!==expectedHtml)throw Error('Replacement cannot round-trip exact rich markup.');
        const proof=template.content.cloneNode(true);stripSourceExcludedNodes(proof);
        if(sourceClipboardTreeText(proof)!==expected||!current()||root.innerHTML!==snapshot.html)
            throw Error('Replacement cannot round-trip exact source or document changed.');
        const applied=[];
        try{
            for(const edit of changed){
                if(!sourceRegexCursorTextEligible(edit.node,root)||edit.node.textContent!==edit.before)throw Error('Source replacement target changed.');
                applied.push(edit);edit.node.textContent=edit.after;
            }
            if(root.innerHTML!==expectedHtml||captureSourceReplaceSnapshot(root).source!==expected)
                throw Error('Live replacement differs from detached preview.');
        }catch(error){
            let restored=true;
            for(const edit of applied.reverse()){
                try{if(!root.contains(edit.node))restored=false;else edit.node.textContent=edit.before;}catch{restored=false;}
            }
            try{restored=restored&&root.innerHTML===snapshot.html&&captureSourceReplaceSnapshot(root).source===snapshot.source;}catch{restored=false;}
            if(!restored)throw Error('Replacement rollback could not be verified. Keep the editor open and inspect the draft.');
            throw Error('Replacement refused; exact original source and rich content restored.');
        }
        return true;
    }
    // END SHARED GUARDED SOURCE REPLACE


    function addCursorsAtRegex(pattern, useRegex = false, caseSensitive = false) {
        const root=editor;
        try {
            return applySourceCursorPlan(root,planSourceRegexCursors(root,pattern,useRegex,caseSensitive));
        } catch(error) {
            setStatus('Cursor placement refused: '+error.message);return 0;
        }
    }
    function applySourceCursorPlan(root,plan) {
        if (!plan.points.length) {
            setStatus(plan.count ? 'No safely addressable source matches; existing cursors kept.' : 'No source matches; existing cursors kept.');
            return 0;
        }
        const next = installSourceRegexCursors(root, plan, cursors);
        cursors = next.reverse();
        cursorInsertMode = false;
        document.getElementById('toggleCursorModeBtn').classList.remove('active');
        editor.style.cursor = '';
        setStatus(`${cursors.length} source cursor(s) placed${plan.skipped ? `; ${plan.skipped} unsupported position(s) skipped` : ''}.`);
        scheduleSend();
        return cursors.length;
    }
    async function addInteractiveSourceCursors(pattern,useRegex,caseSensitive,inputCurrent=()=>true){
        const serial=beginEditorRegexOperation(),stamp=editorRegexStamp(),root=editor,api=globalThis.SpectralRegexSearchWorker;
        const prior=cursors.slice(),priorMode=cursorInsertMode;
        const positions=prior.map(c=>({span:c.span,parent:c.span?.parentNode,before:c.span?.previousSibling,after:c.span?.nextSibling}));
        activeCursorDialogSerial=serial;
        const current=()=>ownsEditorRegex(serial)&&sameEditorRegexStamp(stamp,editorRegexStamp())&&inputCurrent()&&cursorInsertMode===priorMode&&
            prior.length===cursors.length&&prior.every((c,i)=>c===cursors[i]&&c.span===positions[i].span&&c.span?.parentNode===positions[i].parent&&
                c.span?.previousSibling===positions[i].before&&c.span?.nextSibling===positions[i].after);
        const refuse=reason=>{if(ownsEditorRegex(serial))setStatus(reason+'; existing cursors kept.');return 0;};
        try{
            if(!api)return refuse('Cursor regex worker unavailable');
            if(!current())return refuse('Cursor search or document changed');
            editorRegexSearchSession??=api.createSession();
            setStatus('Searching source for cursors in a cancellable worker…');
            const result=await planInteractiveSourceCursors(root,pattern,useRegex,caseSensitive,editorRegexSearchSession,api,current);
            if(!current()||result.status==='stale')return refuse('Cursor search or document changed');
            if(result.status!=='ok')return refuse(({timeout:'Cursor regex exceeded its time limit',limit:'More than 2,000 matches; narrow the cursor search',
                'invalid-regex':'Invalid cursor regex',invalid:'Cursor pattern or source exceeds its budget',unavailable:'Cursor regex worker unavailable',cancelled:'Cursor search cancelled',error:'Cursor regex worker failed'})[result.status]||'Cursor search refused');
            return applySourceCursorPlan(root,result.plan);
        }catch(error){return refuse('Cursor placement refused: '+error.message);}
        finally{if(activeCursorDialogSerial===serial)activeCursorDialogSerial=null;}
    }


    async function addInteractiveSourceReplacement(pattern,replacement,useRegex,caseSensitive,inputCurrent=()=>true,options=null){
        const serial=beginEditorRegexOperation(),stamp=editorRegexStamp(),root=editor,api=globalThis.SpectralRegexSearchWorker;
        if(options)activeSourceSubstituteSerial=serial;else activeCursorDialogSerial=serial;
        const current=()=>ownsEditorRegex(serial)&&sameEditorRegexStamp(stamp,editorRegexStamp())&&inputCurrent();
        const refuse=reason=>{if(ownsEditorRegex(serial))setStatus(reason+'; no replacement adopted.');return 0;};
        try{
            if(!api)return refuse('Source replacement worker unavailable');
            if(!current())return refuse('Replacement input or document changed');
            editorRegexSearchSession??=api.createSession();
            setStatus('Preparing exact source replacement in a cancellable worker…');
            const result=await planInteractiveSourceReplace(root,pattern,replacement,useRegex,caseSensitive,editorRegexSearchSession,api,current,options);
            if(!current()||result.status==='stale')return refuse('Replacement input or document changed');
            if(result.status!=='ok')return refuse(({timeout:'Replacement regex exceeded its time limit',limit:'Replacement exceeds its match or expansion budget',
                'invalid-regex':'Invalid replacement regex','invalid-range':'Invalid source line range',invalid:'Replacement pattern, source or text exceeds its budget',
                'unsafe-boundary':'Replacement would split a Unicode scalar',unavailable:'Replacement worker unavailable',cancelled:'Replacement cancelled',error:'Replacement worker failed'})[result.status]||'Source replacement refused');
            if(!result.plan.changed.length){setStatus(result.plan.count?'Matches found, but source unchanged.':'No eligible source matches.');return 0;}
            const beforeUndo={html:getEditorHtmlForSave(),selection:savedEditorRange?savedEditorRange.cloneRange():null};
            if(!commitSourceReplacement(root,result.plan,current))return 0;
            undoStack.push(beforeUndo);redoStack=[];
            setStatus(result.plan.count+' source match(es); '+result.plan.changed.length+' text node(s) changed. Rich material preserved.');
            scheduleSend();
            return result.plan.changed.length;
        }catch(error){
            if(ownsEditorRegex(serial))setStatus(error.message);
            return 0;
        }finally{if(activeCursorDialogSerial===serial)activeCursorDialogSerial=null;if(activeSourceSubstituteSerial===serial)activeSourceSubstituteSerial=null;}
    }

    function quickfixGitHubDiff(root = editor) {
        if (!root || (root !== editor && !editor.contains(root))) return 0;

        // 1. If GitHub pasted a diff table, extract row text/markers per row.
        const rows = Array.from(root.querySelectorAll('tr'));
        let lines = [];

        if (rows.length > 0) {
            lines = rows.map(tr => {
                const marker =
                    tr.querySelector('[data-code-marker]')?.getAttribute('data-code-marker') ||
                    tr.querySelector('.blob-code-marker')?.textContent?.trim() ||
                    '';
                const codeEl =
                    tr.querySelector('.blob-code-inner, .blob-code, td:last-child') || tr;
                const codeText = (codeEl.textContent || '').replace(/\r\n?/g, '\n');
                const cls = (tr.className + ' ' + (codeEl.className || '')).toLowerCase();

                let kind = 'context';
                if (cls.includes('addition') || cls.includes('insert') || marker === '+') {
                    kind = 'add';
                } else if (cls.includes('deletion') || cls.includes('delete') || marker === '-') {
                    kind = 'del';
                } else if (/^@@/.test(codeText.trim()) || cls.includes('hunk') || cls.includes('expand')) {
                    kind = 'hunk';
                }
                return { kind, marker, text: codeText };
            });
        } else {
            // 2. Fallback for non-table / line-div diff pastes.
            const raw = (root.innerText || '').replace(/\r\n?/g, '\n').split('\n');
            const looksLikeDiff = raw.some(l => /^(@@|\+|\-)/.test(l));
            if (!looksLikeDiff) return 0;

            lines = raw.map(text => {
                if (/^@@/.test(text)) return { kind: 'hunk', marker: '', text };
                if (/^\+(?!\+\+)/.test(text)) return { kind: 'add', marker: '+', text };
                if (/^\-(?!\-\-)/.test(text)) return { kind: 'del', marker: '-', text };
                return { kind: 'context', marker: '', text };
            });
        }

        if (!lines.length) return 0;

        saveSnapshot();
        const wrapper = document.createElement('div');
        wrapper.className = 'spectral-healed-diff';
        wrapper.style.cssText = 'font-family:Consolas,"Courier New",monospace;white-space:pre-wrap;';

        for (const line of lines) {
            const div = document.createElement('div');
            if (line.kind === 'add') {
                div.className = 'diffnotes-inserted';
                div.style.backgroundColor = '#aafba2';
            } else if (line.kind === 'del') {
                div.className = 'diffnotes-deleted';
                div.style.backgroundColor = '#fd9f9f';
            } else if (line.kind === 'hunk') {
                div.className = 'diffnotes-separator';
                div.style.color = '#777777';
            }
            div.textContent = line.text;
            wrapper.appendChild(div);
        }

        root.replaceChildren(wrapper);
        clearAllCursors(false);
        savedEditorRange = null;
        hydrateEditorControls(root);
        scheduleSend();
        setStatus(`Healed ${lines.length} diff line(s).`);
        return lines.length;
    }

    function fixGitHubDiffLayout(containerId = "diff-content-parent") {
        const container = document.getElementById(containerId);
        if (!container || !editor.contains(container)) return;

        const colors = {
            addition: "#D0F9CD",
            deletion: "#FFCCCC"
        };

        // 1. Fix line-number columns
        container.querySelectorAll("td.diff-line-number").forEach(td => {
            Object.assign(td.style, {
                whiteSpace: "nowrap",
                minWidth: "55px",
                width: "55px",
                boxSizing: "border-box",
                textAlign: "right",
                paddingLeft: "8px",
                paddingRight: "8px",
                verticalAlign: "top"
            });

            const code = td.querySelector("code");
            if (code) {
                Object.assign(code.style, {
                    whiteSpace: "nowrap",
                    display: "inline-block"
                });
            }
        });

        // 2. Restore table layout
        container.querySelectorAll("table").forEach(table => {
            Object.assign(table.style, {
                tableLayout: "auto",
                borderCollapse: "collapse",
                width: "100%"
            });
        });

        // 3. Keep code and +/- markers aligned
        container.querySelectorAll("td.diff-text-cell").forEach(td => {
            Object.assign(td.style, {
                whiteSpace: "pre",
                verticalAlign: "top",
                overflowWrap: "normal",
                wordBreak: "normal"
            });
        });

        container.querySelectorAll("code.diff-text").forEach(code => {
            Object.assign(code.style, {
                display: "block",
                whiteSpace: "pre",
                overflowWrap: "normal",
                wordBreak: "normal"
            });
        });

        container.querySelectorAll(".diff-text-inner").forEach(el => {
            Object.assign(el.style, {
                display: "inline",
                whiteSpace: "pre",
                overflowWrap: "normal",
                wordBreak: "normal"
            });
        });

        container.querySelectorAll(
            ".diff-text-marker, .diff-line-marker, .diff-code-marker"
        ).forEach(marker => {
            Object.assign(marker.style, {
                display: "inline",
                whiteSpace: "pre",
                verticalAlign: "baseline"
            });
        });

        // 4. Colour additions and deletions
        container.querySelectorAll("tr.diff-line-row").forEach(row => {

            const code = row.querySelector(
                "code.diff-text.addition, code.diff-text.deletion"
            );

            if (!code) return;

            const type = code.classList.contains("addition")
                ? "addition"
                : "deletion";

            const color = colors[type];

            // Colour the entire row, including line-number cells.
            row.querySelectorAll("td.diff-line-number, td.diff-text-cell")
                .forEach(td => {
                    td.style.backgroundColor = color;
                });

            // Colour the marker and code content.
            // Also override any unresolved GitHub CSS variables.
            code.style.backgroundColor = color;

            code.querySelectorAll(".diff-text-marker, .diff-text-inner")
                .forEach(el => {
                    el.style.backgroundColor = color;
                });
        });

        // 5. Allow horizontal scrolling for long source lines
        container.style.overflowX = "auto";
        scheduleSend();
    }

    // BEGIN SHARED GUARDED NORMALIZATION
    // The old "sanitize" command formatted for email and changed live tabs.
    // Accept only transformations with an exact source/annotation proof AND
    // a matching narrow in-place plan. Never rebuild the rich editor wholesale.
    function normalizationEvidence(root) {
        const sourceOnly=root.cloneNode(true);
        stripSourceExcludedNodes(sourceOnly);
        const atoms=Array.from(root.querySelectorAll(sourceExcludedSelector()+', a, [contenteditable="false"], [data-select-id]'))
            .map(node=>node.outerHTML);
        return {source:sourceClipboardTreeText(sourceOnly),atoms};
    }

    function sameNormalizationEvidence(a,b) {
        return a.source===b.source&&a.atoms.length===b.atoms.length&&a.atoms.every((x,i)=>x===b.atoms[i]);
    }

    function newlineNormalizationEdits(root) {
        const allowed=new Set(['DIV','P','SPAN','B','STRONG','I','EM','U','S','STRIKE','CODE','MARK','FONT','SMALL','BIG','SUB','SUP']);
        const edits=[];
        function visit(parent) {
            for(const node of parent.childNodes) {
                if(node.nodeType===Node.TEXT_NODE) {
                    if(node.nodeValue.includes('\n'))edits.push({node,value:node.nodeValue});
                } else if(node.nodeType===Node.ELEMENT_NODE&&allowed.has(node.tagName.toUpperCase())&&
                    !node.matches(sourceExcludedSelector()+', [contenteditable], [data-select-id]')&&
                    !node.getAttributeNames().some(a=>a==='id'||a.startsWith('data-')||a.startsWith('on'))) {
                    visit(node);
                }
                // Everything else (SVG, media, notes, links, form controls,
                // tables, custom/unknown or metadata-bearing elements) is opaque.
            }
        }
        visit(root);
        return edits;
    }

    function replaceLiteralNewlineNode(edit,ledger) {
        const node=edit.node,parent=node.parentNode,doc=node.ownerDocument;
        if(!parent||node.nodeValue!==edit.value)throw Error('Normalization text node changed.');
        const parts=edit.value.split('\n'),nodes=[],fragment=doc.createDocumentFragment();
        parts.forEach((part,i)=>{
            if(i)nodes.push(doc.createElement('br'));
            if(part)nodes.push(doc.createTextNode(part));
        });
        for(const n of nodes)fragment.appendChild(n);
        const entry={node,parent,nodes};ledger.push(entry);
        parent.replaceChild(fragment,node);
    }

    function prepareGuardedNormalization(root) {
        const refuse=reason=>({status:'refused',reason});
        if(!root||root.isConnected===false||root.isContentEditable===false)return refuse('Editor is unavailable or read-only.');
        const original=root.innerHTML;
        if(original.length>16*1024*1024)return refuse('HTML exceeds the normalization proof budget.');
        const before=normalizationEvidence(root);
        const parsed=document.createElement('template');parsed.innerHTML=original;
        if(parsed.innerHTML!==original||!sameNormalizationEvidence(before,normalizationEvidence(parsed.content)))
            return refuse('Original HTML could not be verified after inert parsing.');
        const converted=postProcessForEmail(original);
        if(converted.length>16*1024*1024)return refuse('Presentation candidate exceeds the normalization proof budget.');
        const candidate=document.createElement('template');candidate.innerHTML=converted;
        const after=normalizationEvidence(candidate.content);
        if(before.source!==after.source)return refuse('Presentation formatting would change compiler-visible source. Use Ctrl+C for a formatted rich clipboard copy.');
        if(!sameNormalizationEvidence(before,after))return refuse('Presentation candidate would change protected explanation or link markup.');
        if(candidate.innerHTML===original)return {status:'unchanged'};
        // The only live changes permitted by this command are source-text LF
        // -> BR substitutions in well-understood editable markup. Independently
        // reconstruct those changes without the regex-based email converter.
        const edits=newlineNormalizationEdits(root),model=newlineNormalizationEdits(parsed.content);
        if(!edits.length||edits.length!==model.length||edits.some((e,i)=>e.value!==model[i].value))
            return refuse('Presentation changes cannot be represented by a verified local normalization.');
        const modelLedger=[];
        for(const e of model)replaceLiteralNewlineNode(e,modelLedger);
        if(parsed.innerHTML!==candidate.innerHTML||!sameNormalizationEvidence(before,normalizationEvidence(parsed.content)))
            return refuse('Presentation changes exceed safe literal line-break normalization.');
        return {status:'verified',root,original,before,candidate:candidate.innerHTML,edits};
    }

    function commitGuardedNormalization(plan,snapshot) {
        const root=plan.root;
        const current=()=>root.isConnected!==false&&root.isContentEditable!==false&&root.innerHTML===plan.original&&
            sameNormalizationEvidence(plan.before,normalizationEvidence(root))&&
            plan.edits.every(e=>root.contains(e.node)&&e.node.nodeValue===e.value);
        if(plan.status!=='verified'||!current())return {status:'refused',reason:'Editor changed before normalization.'};
        snapshot();
        if(!current())return {status:'refused',reason:'Editor changed during snapshot; normalization refused.'};
        const ledger=[];
        try{
            for(const edit of plan.edits)replaceLiteralNewlineNode(edit,ledger);
            if(root.innerHTML!==plan.candidate||!sameNormalizationEvidence(plan.before,normalizationEvidence(root)))
                throw Error('Post-normalization proof failed.');
            return {status:'normalized',count:plan.edits.length};
        }catch(error){
            // Restore original text node objects, not a reparsed rich document.
            // If a foreign mutation interferes, report uncertainty explicitly.
            let rollback=true;
            for(const {node,parent,nodes} of ledger.reverse()){
                try{
                    if(node.parentNode===parent&&nodes.every(n=>n.parentNode!==parent))continue;
                    if(node.parentNode||nodes.some(n=>n.parentNode!==parent))throw Error('Unexpected node identity.');
                    parent.replaceChild(node,nodes[0]);
                    for(const n of nodes.slice(1))parent.removeChild(n);
                }catch{rollback=false;}
            }
            try {rollback=rollback&&root.innerHTML===plan.original&&sameNormalizationEvidence(plan.before,normalizationEvidence(root));}
            catch {rollback=false;}
            return {status:rollback?'rolled-back':'uncertain',reason:rollback?'Normalization failed; original nodes restored.':'Normalization not verified; use the saved snapshot and inspect the editor.'};
        }
    }
    // END SHARED GUARDED NORMALIZATION

    function sanitizeHtml() {
        try{
            const plan=prepareGuardedNormalization(editor);
            if(plan.status!=='verified'){
                setStatus(plan.status==='unchanged'?'HTML already normalized; no change.':plan.reason);
                return plan.status;
            }
            const result=commitGuardedNormalization(plan,saveSnapshot);
            if(result.status==='normalized'){
                savedEditorRange=null;
                setStatus('Normalized literal line breaks; source and explanations preserved.');
                scheduleSend();
            }else setStatus(result.reason);
            return result.status;
        }catch(error){setStatus('Normalization refused: '+error.message);return 'refused';}
    }

    // BEGIN SHARED PROTECTED SPAN NORMALIZATION
    // Source-neutral carriers are not generic styled spans. Clean only known
    // source/presentation text subtrees; preserve the nodes and exact markup of
    // annotations, links, transient cursors, metadata and embedded controls.
    function spanCleanupProtection(root) {
        const opaque=new WeakSet(),containsOpaque=new WeakSet();
        const known=new Set(['BODY','DIV','P','SPAN','B','STRONG','I','EM','U','S','STRIKE','CODE','PRE','MARK','FONT','SMALL','BIG',
            'SUB','SUP','BR','LI','UL','OL','DL','DT','DD','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','SECTION','ARTICLE','HEADER','FOOTER','MAIN','HR']);
        const blocked=sourceExcludedSelector()+', a, input, textarea, select, script, style, table, [data-select-id]';
        function isOpaque(node) {
            if(node.nodeType!==Node.ELEMENT_NODE)return false;
            if(!known.has(node.tagName.toUpperCase())||node.matches(blocked)||node.getAttribute('contenteditable')==='false')return true;
            // An editor or popup root normally carries its own ID/editability
            // and application metadata. They do not make its source children
            // opaque. Descendant semantic/active/identity attributes do.
            return node!==root&&(node.hasAttribute('contenteditable')||
                node.getAttributeNames().some(name=>!['class','style'].includes(name))||
            String(node.getAttribute('class')||'').split(/\s+/).some(name=>name.startsWith('spectral-')));
        }
        const stack=[root];
        while(stack.length){
            const node=stack.pop();
            if(isOpaque(node)){
                opaque.add(node);
                for(let parent=node;parent&&!containsOpaque.has(parent);parent=parent.parentNode){
                    containsOpaque.add(parent);
                    if(parent===root)break;
                }
                continue; // Do not inspect or normalize opaque descendants.
            }
            for(const child of node.childNodes)if(child.nodeType===Node.ELEMENT_NODE||child.nodeType===Node.DOCUMENT_FRAGMENT_NODE)stack.push(child);
        }
        function allowsSpan(span){
            if(!root.contains(span)||containsOpaque.has(span))return false;
            for(let parent=span;parent;parent=parent.parentNode){
                if(opaque.has(parent))return false;
                if(parent===root)break;
            }
            return true;
        }
        function normalizeSafeSubtrees(){
            const pending=[root];
            while(pending.length){
                const node=pending.pop();
                if(opaque.has(node))continue;
                if(!containsOpaque.has(node)){
                    // Native normalize updates live DOM Ranges. Do not do a
                    // manual sibling text merge or recurse through rich atoms.
                    node.normalize();
                    continue;
                }
                for(const child of node.childNodes)if(child.nodeType===Node.ELEMENT_NODE||child.nodeType===Node.DOCUMENT_FRAGMENT_NODE)pending.push(child);
            }
        }
        return {allowsSpan,normalizeSafeSubtrees};
    }

    function normalizeEditorDom(root = editor, opts = {}) {
        if (!root) return { removedEmptySpans: 0, unwrappedPlainSpans: 0, mergedSpans: 0 };

        const stats = { removedEmptySpans: 0, unwrappedPlainSpans: 0, mergedSpans: 0 };
        const protection=spanCleanupProtection(root);
        const isInlineTextSpan = span =>
            protection.allowsSpan(span) && span.tagName === 'SPAN' &&
            !span.closest('svg') &&
            !span.querySelector('svg, img, picture, audio, video, canvas, object, embed, iframe, button, input, textarea, select, table, [contenteditable]') &&
            getComputedStyle(span).display === 'inline';
        const isInertPlainSpan = span =>
            isInlineTextSpan(span) &&
            span.attributes.length === 0;
        const isMergeableSpan = span =>
            isInlineTextSpan(span) &&
            !span.id &&
            !span.getAttributeNames().some(name => name.startsWith('data-') || name.startsWith('on')) &&
            span.getAttributeNames().every(name => name === 'class' || name === 'style');
        const sameSpanPresentation = (a, b) =>
            a.className === b.className &&
            (a.getAttribute('style') || '') === (b.getAttribute('style') || '');

        protection.normalizeSafeSubtrees();

        root.querySelectorAll('span').forEach(span => {
            if (!span.parentNode) return;
            if (isInertPlainSpan(span)) {
                if (span.childNodes.length === 0) {
                    span.remove();
                    stats.removedEmptySpans++;
                } else {
                    span.replaceWith(...span.childNodes);
                    stats.unwrappedPlainSpans++;
                }
            }
        });

        protection.normalizeSafeSubtrees();

        Array.from(root.querySelectorAll('span')).reverse().forEach(span => {
            if (!span.parentNode || !isMergeableSpan(span)) return;

            let next = span.nextSibling;
            while (next && next.nodeType === Node.TEXT_NODE && next.nodeValue === '') {
                const empty = next;
                next = next.nextSibling;
                empty.remove();
            }

            if (next && next.nodeType === Node.ELEMENT_NODE && isMergeableSpan(next) && sameSpanPresentation(span, next)) {
                while (next.firstChild) {
                    span.appendChild(next.firstChild);
                }
                next.remove();
                stats.mergedSpans++;
            }
        });

        protection.normalizeSafeSubtrees();

        if (!opts.quiet) {
            setStatus(`Normalized editor DOM: removed ${stats.removedEmptySpans} empty span(s), unwrapped ${stats.unwrappedPlainSpans}, merged ${stats.mergedSpans}.`);
            if(stats.removedEmptySpans||stats.unwrappedPlainSpans||stats.mergedSpans)scheduleSend();
        }
        return stats;
    }
    // END SHARED PROTECTED SPAN NORMALIZATION

    function removeSpansWithClass(className) {
        const spans = Array.from(editor.querySelectorAll(`span.${CSS.escape(String(className || ''))}`));
        spans.forEach(span => {
            const parent = span.parentNode;
            while (span.firstChild) {
                parent.insertBefore(span.firstChild, span);
            }
            parent.removeChild(span);
        });
        setStatus(`Removed ${spans.length} span${spans.length === 1 ? '' : 's'} with class "${className}".`);
        scheduleSend();
    }

    function removeSpanContentsForClass(className) {
        const spans = Array.from(editor.querySelectorAll(`span.${CSS.escape(String(className || ''))}`));
        spans.forEach(span => span.remove());
        setStatus(`Removed ${spans.length} span${spans.length === 1 ? '' : 's'} with class "${className}" and their contents.`);
        scheduleSend();
    }

    function removeEmptyLinesFromEditor() {
        let removed = 0;
        Array.from(editor.childNodes).forEach(node => {
            if (isVisiblyEmptyNode(node)) {
                node.remove();
                removed += 1;
            }
        });
        setStatus(`Removed ${removed} visibly empty top-level node${removed === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function delete_empty_lines() {
        const html = editor.innerHTML;
        const lines = String(html || '').split(/(<br\s*\/?>|\n)/i);
        const output = [];
        let removed = 0;
        for (let i = 0; i < lines.length; i += 1) {
            const part = lines[i];
            if (/^(<br\s*\/?>|\n)$/i.test(part)) {
                output.push(part);
                continue;
            }
            const probe = document.createElement('div');
            probe.innerHTML = part;
            if (lineHtmlIsEmpty(probe)) {
                removed += 1;
                if (output.length && /^(<br\s*\/?>|\n)$/i.test(output[output.length - 1])) {
                    output.pop();
                }
            } else {
                output.push(part);
            }
        }
        editor.innerHTML = output.join('');
        hydrateEditorControls(editor);
        setStatus(`delete_empty_lines: removed ${removed} empty line${removed === 1 ? '' : 's'}.`);
        scheduleSend();
        return removed;
    }

    function deleteEmptyLines() {
        return delete_empty_lines();
    }

    function lineHtmlIsEmpty(container) {
        if (container.querySelector('img, svg, video, audio, canvas, iframe, button, input, select, textarea, table')) {
            return false;
        }
        return (container.textContent || '')
            .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
            .trim() === '';
    }

    function isVisiblyEmptyNode(node) {
        if (!node) {
            return true;
        }
        if (node.nodeType === Node.TEXT_NODE) {
            return node.textContent.trim() === '';
        }
        if (node.nodeType === Node.ELEMENT_NODE) {
            return (node.innerText || node.textContent || '').trim() === '';
        }
        return false;
    }

    function flattenParagraphsInEditor() {
        const paragraphs = Array.from(editor.querySelectorAll('p'));
        paragraphs.forEach(paragraph => {
            const span = document.createElement('span');
            while (paragraph.firstChild) {
                span.appendChild(paragraph.firstChild);
            }
            span.appendChild(document.createElement('br'));
            paragraph.replaceWith(span);
        });
        hydrateEditorControls(editor);
        setStatus(`Flattened ${paragraphs.length} paragraph${paragraphs.length === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function removeListFormattingNewlines() {
        editor.innerHTML = editor.innerHTML
            .replace(/(<li[^>]*>)\s+/gi, '$1')
            .replace(/(<[ou]l[^>]*>)\s+/gi, '$1')
            .replace(/\s+<\/li>/gi, '</li>')
            .replace(/\s+<\/ol>/gi, '</ol>')
            .replace(/\s+<\/ul>/gi, '</ul>');
        hydrateEditorControls(editor);
        setStatus('Cleaned whitespace inside and around list elements.');
        scheduleSend();
    }

    function removeAllAnnotations() {
        const annotations = Array.from(editor.querySelectorAll('annotation, comment'));
        annotations.forEach(node => node.remove());
        setStatus(`Removed ${annotations.length} annotation element${annotations.length === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function removeAllButtonsFromEditor() {
        const buttons = Array.from(editor.querySelectorAll('button'));
        buttons.forEach(button => button.remove());
        setStatus(`Removed ${buttons.length} button${buttons.length === 1 ? '' : 's'} from the editor.`);
        scheduleSend();
    }

    function instrjava(startId = 1000) {
      if (!Number.isSafeInteger(startId)) throw new TypeError('Expected an integer starting probe id.');
      let src = getPlainTextForIndexing();

      // Insert import after leading package (if any), once
      if (!/^\s*import\s+com\.mprewriter\.utils\.\*\s*;/m.test(src)) {
        const pkgMatch = src.match(/^\s*package\s+[^;]+;\s*/m);
        if (pkgMatch && pkgMatch.index === 0) {
          src = src.slice(0, pkgMatch[0].length) + "import com.mprewriter.utils.*;\n" + src.slice(pkgMatch[0].length);
        }
      }

      let i = 0, n = src.length;
      let out = '';
      let loc = startId;
      let inserted = 0;

      // simple states
      let inSL = false, inML = false, inSQ = false, inDQ = false, inChar = false, esc = false;

      // helpers
      function isWS(ch) { return /\s/.test(ch); }
      function rightUnsafeLookahead(idx) {
        // look at next non-space chunk
        let j = idx;
        while (j < n && /\s/.test(src[j])) j++;
        // unsafe: starts with digit, quote, }, "mprewriter", "super(", "this("
        if (j < n && /[0-9"}']/.test(src[j])) return true;
        if (src.slice(j, j+10) === 'mprewriter') return true;
        if (/^super\s*\(/.test(src.slice(j))) return true;
        if (/^this\s*\(/.test(src.slice(j))) return true;
        return false;
      }
      function lastBoundaryBefore(idx) {
        // last of start, ';', '{', '}', or a newline that likely delimits a label
        let k = idx - 1, best = 0;
        for (; k >= 0; k--) {
          const c = src[k];
          if (c === ';' || c === '{' || c === '}' || c === '\n') { best = k + 1; break; }
        }
        return best;
      }
      function isSkippableBlockOpener(segment) {
        // if the segment (from last boundary to '{') contains class|enum|interface|switch before the brace
        // ignore parens content roughly
        const s = segment.replace(/\/\/.*|\/\*[\s\S]*?\*\//g, ' '); // strip comments
        return /\b(class|enum|interface|switch)\b[\s\S]*\{$/.test(s);
      }
      function isCaseOrDefaultLabel(lineStartIdx, colonIdx) {
        const seg = src.slice(lineStartIdx, colonIdx);
        // remove comments
        const s = seg.replace(/\/\/.*$/m, '').replace(/\/\*[\s\S]*?\*\//g, '');
        return /\bcase\b[\s\S]*$/.test(s) || /\bdefault\b\s*$/.test(s);
      }

      while (i < n) {
        const ch = src[i], next = src[i+1];

        // handle comment/string states
        if (inSL) {
          out += ch;
          if (ch === '\n') inSL = false;
          i++; continue;
        }
        if (inML) {
          out += ch;
          if (ch === '*' && next === '/') { out += next; i += 2; inML = false; continue; }
          i++; continue;
        }
        if (inSQ) {
          out += ch;
          if (!esc && ch === "'") inSQ = false;
          esc = ch === '\\' && !esc;
          i++; continue;
        }
        if (inDQ) {
          out += ch;
          if (!esc && ch === '"') inDQ = false;
          esc = ch === '\\' && !esc;
          i++; continue;
        }

        // enter states
        if (ch === '/' && next === '/') { out += ch + next; i += 2; inSL = true; continue; }
        if (ch === '/' && next === '*') { out += ch + next; i += 2; inML = true; continue; }
        if (ch === "'") { out += ch; inSQ = true; esc = false; i++; continue; }
        if (ch === '"') { out += ch; inDQ = true; esc = false; i++; continue; }

        // CASE/DEFAULT labels: instrument after colon
        if (ch === ':') {
          const lineStart = lastBoundaryBefore(i);
          if (isCaseOrDefaultLabel(lineStart, i) && !rightUnsafeLookahead(i + 1)) {
            out += ch + 'mprewriter.scope_START(' + (loc++) + ');';
            inserted++;
            i++; continue;
          }
        }

        // Block openers: instrument after '{' if not class/enum/interface/switch
        if (ch === '{') {
          const start = lastBoundaryBefore(i);
          const segment = src.slice(start, i + 1); // include '{'
          if (!isSkippableBlockOpener(segment) && !rightUnsafeLookahead(i + 1)) {
            out += ch + 'mprewriter.scope_START(' + (loc++) + ');';
            inserted++;
            i++; continue;
          }
        }

        // default copy
        out += ch;
        i++;
      }

      // write back
      saveSnapshot();
      clearAllCursors(false);
      editor.innerHTML = textToSpectralHtml(out);
      lineNumbersShown = false;
      savedEditorRange = null;
      scheduleSend();
      return { inserted, lastId: loc - 1 };
    }

    function cleanInstrumentation() {
        const result = cleanInstrumentationHtml(editor.innerHTML);
        editor.innerHTML = result.html;
        hydrateEditorControls(editor);
        setStatus(`Removed ${result.removed} probe call${result.removed === 1 ? '' : 's'}.`);
        scheduleSend();
    }

    function tidyBlankLines() {
        editor.innerHTML = tidyBlankLinesHtml(editor.innerHTML);
        hydrateEditorControls(editor);
        setStatus('Collapsed excessive blank lines.');
        scheduleSend();
    }

    function tidyBlankLinesHtml(html) {
        return String(html || '').replace(/((?:<br\s*\/?>|\r?\n)[ \t]*){3,}/gi, '<br><br>');
    }

    function computeLineBlockRange(text, offset, count = 1) {
        const source = String(text || '').replace(/\r\n|\r/g, '\n');
        const safeOffset = Math.max(0, Math.min(Number.parseInt(offset, 10) || 0, source.length));
        const lineCount = Math.max(1, Number.parseInt(count, 10) || 1);
        let start = source.lastIndexOf('\n', Math.max(0, safeOffset - 1)) + 1;
        if (safeOffset === source.length && source.endsWith('\n') && source.length > 0) {
            start = source.lastIndexOf('\n', source.length - 2) + 1;
        }

        let end = start;
        for (let index = 0; index < lineCount; index += 1) {
            const nextBreak = source.indexOf('\n', end);
            if (nextBreak < 0) {
                end = source.length;
                break;
            }
            end = nextBreak + 1;
        }

        return {
            start,
            end,
            text: source.slice(start, end),
            lineCount
        };
    }

    function cleanInstrumentationHtml(html) {
        let removed = 0;
        const sep = '(?:\\s|<[^>]*>)*';
        const probePattern = new RegExp(
            '\\bmprewriter' + sep + '\\.' + sep + 'scope_START' + sep + '\\(' + sep + '\\d+' + sep + '\\)' + sep + ';' + sep,
            'gi'
        );
        let cleaned = String(html || '').replace(probePattern, match => {
            removed += 1;
            if (/<br\s*\/?>/i.test(match)) {
                return '<br>';
            }
            const newline = match.match(/\r?\n/);
            return newline ? newline[0] : '';
        });

        cleaned = cleaned.replace(/((?:<br\s*\/?>|\r?\n)[ \t]*){3,}/gi, '<br><br>');
        return { html: cleaned, removed };
    }

    function protectSvgBlocksForStringProcessing(html) {
        const holder = document.createElement('template');
        holder.innerHTML = String(html || '');
        const svgBlocks = [];

        holder.content.querySelectorAll('svg').forEach((svg, index) => {
            const token = `SPECTRAL_SVG_PLACEHOLDER_${index}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
            svgBlocks.push({ token, html: svg.outerHTML });
            svg.replaceWith(document.createTextNode(token));
        });

        return { html: holder.innerHTML, svgBlocks };
    }

    function restoreSvgBlocksAfterStringProcessing(html, svgBlocks) {
        let restored = String(html || '');
        svgBlocks.forEach(({ token, html: svgHtml }) => {
            restored = restored.split(token).join(svgHtml);
        });
        return restored;
    }

    function postProcessForEmail(html) {
        const protectedHtml = protectSvgBlocksForStringProcessing(html);
        const lines = protectedHtml.html.split(/(<[A-Za-z][^>]*>)|(\n)/i);
        let output = '';

        lines.forEach(part => {
            if (part === undefined) {
                return;
            }
            if (/(^<br\s*\/?>$)|(^\n$)/i.test(part)) {
                output += '<br>';
            } else {
                output += part.replace(/^\s+/, match =>
                    match.replace(/ /g, '&nbsp;').replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;')
                );
            }
        });

        return restoreSvgBlocksAfterStringProcessing(output, protectedHtml.svgBlocks);
    }

    function showMultiRegexHighlightPopup() {
        const example = [
            "# One regex per line; optional color index like '3:' or '@3'",
            'TODO',
            '3: \\bclass\\b\\s+\\w+',
            '/function\\s+\\w+/i @5',
            ''
        ].join('\n');
        const prefill = loadLastMultiRegexText() || example;

        showTextPopup(text => {
            if (!text) {
                setStatus('No patterns supplied.');
                return;
            }
            if(String(text).length>16384){setStatus('Multi-Regex: input exceeds batch budget. Nothing coloured.');return;}
            saveLastMultiRegexText(text);
            void runEditorRegexBatch(text);
        }, 'Multi-Regex Highlight (one per line)', prefill);
    }

    function loadLastMultiRegexText() {
        try {
            return window.localStorage.getItem('multiRegexHighlight.last') || '';
        } catch (error) {
            return '';
        }
    }

    function saveLastMultiRegexText(text) {
        try {
            window.localStorage.setItem('multiRegexHighlight.last', text || '');
        } catch (error) {
            // localStorage is optional in webview contexts.
        }
    }

    function runMultiRegexHighlight(raw) {
        const lines = String(raw || '').split(/\r?\n/);
        let assigned = 1;
        let patternCount = 0;
        let matchCount = 0, limitedPatterns = 0;

        function nextColId() {
            if (assigned <= 7) {
                const id = assigned;
                assigned += 1;
                return id;
            }
            return 0;
        }

        lines.forEach(line => {
            const parsed = parseMultiRegexLine(line, nextColId);
            if (!parsed) {
                return;
            }
            patternCount += 1;
            if (parsed.colid >= 1 && parsed.colid <= 7) {
                const searchBox = document.getElementById(`searchBox${parsed.colid}`);
                if (searchBox) {
                    searchBox.value = parsed.pattern;
                }
            }
            matchCount += highlightPattern(parsed.pattern, parsed.colid, parsed.flags);
            if (editorHighlightLimitRefused) limitedPatterns++;
        });

        setStatus(`Multi-Regex: highlighted ${matchCount} match${matchCount === 1 ? '' : 'es'} from ${patternCount-limitedPatterns} pattern${patternCount-limitedPatterns === 1 ? '' : 's'}.${limitedPatterns ? ' '+limitedPatterns+' too-dense pattern(s) left unchanged; use a more specific regex.' : ''}`);
        if (matchCount > 0) scheduleSend();
    }

    function parseMultiRegexLine(line, nextColId) {
        let source = String(line || '').trim();
        if (!source || source.startsWith('#')) {
            return null;
        }

        let explicitCol = null;
        const prefixMatch = source.match(/^([1-7])\s*:\s*(.*)$/);
        if (prefixMatch) {
            explicitCol = Number(prefixMatch[1]);
            source = prefixMatch[2].trim();
        }

        let tailCol = null;
        const tailMatch = source.match(/\s@([1-7])\s*$/);
        if (tailMatch) {
            tailCol = Number(tailMatch[1]);
            source = source.replace(/\s@([1-7])\s*$/, '').trim();
        }

        let pattern = source;
        let flags = '';
        const jsStyle = source.match(/^\/(.+)\/([gimuyds]*)$/);
        if (jsStyle) {
            pattern = jsStyle[1];
            flags = jsStyle[2] || '';
        }

        return {
            pattern,
            flags,
            colid: explicitCol || tailCol || nextColId()
        };
    }

    function insertDownloadLinkAtSavedRange() {
        const range=getInsertionRange();
        const selectedLabel=range?range.toString().trim():getSelectedTextInsideEditor().trim();
        return openDeferredFilePicker('Attachment import',range,{collapseEnd:true},(context,files)=>{
            const file=files[0];
            readDeferredFile(context,file,'data',(dataURL,target)=>{
                const link=document.createElement('a');
                link.href=dataURL;link.download=file.name;link.className='spectral-attachment';
                link.textContent=selectedLabel||`📎${file.name}`;
                insertCapturedMedia(link,target);
                setStatus('Inserted download link for '+file.name);
            });
        });
    }

    function firstHalfBoldWords(root) {
        boldHalfOfWords(root, 'first');
    }

    function secondHalfBoldWords(root) {
        boldHalfOfWords(root, 'second');
    }

    function boldHalfOfWords(root, half) {
        Array.from(root.childNodes).forEach(processNode);

        function processNode(node) {
            if (node.nodeType === Node.TEXT_NODE) {
                const words = node.textContent.split(/(\s+)/);
                const fragment = document.createDocumentFragment();

                words.forEach(word => {
                    if (word.trim().length > 3) {
                        const halfIndex = half === 'first' ? Math.ceil(word.length / 2) : Math.floor(word.length / 2);
                        const firstHalf = word.slice(0, halfIndex);
                        const secondHalf = word.slice(halfIndex);
                        if (half === 'first') {
                            fragment.appendChild(strongText(firstHalf));
                            fragment.appendChild(document.createTextNode(secondHalf));
                        } else {
                            fragment.appendChild(document.createTextNode(firstHalf));
                            fragment.appendChild(strongText(secondHalf));
                        }
                    } else {
                        fragment.appendChild(document.createTextNode(word));
                    }
                });

                node.replaceWith(fragment);
            } else if (node.nodeType === Node.ELEMENT_NODE && !node.closest('button, a, textarea, #textPopup')) {
                Array.from(node.childNodes).forEach(processNode);
            }
        }
    }

    function strongText(value) {
        const strong = document.createElement('strong');
        strong.textContent = value;
        return strong;
    }

    function getSelectedTextInsideEditor() {
        const selection = window.getSelection();
        if (!selection || selection.rangeCount === 0) {
            return '';
        }
        const range = selection.getRangeAt(0);
        if (!editor.contains(range.commonAncestorContainer)) {
            return '';
        }
        return selection.toString();
    }

    function getLegacyNoteMessageFromOnclick(btn) {
        const onclick = btn?.getAttribute('onclick') || '';
        const match = onclick.match(/showText\s*\(\s*([`'"])([\s\S]*?)\1/);
        if (!match) return null;

        try {
            atob(match[2]);
            return match[2];
        } catch (_) {
            return null;
        }
    }

    function hydrateEditorControls(root) {
        root.querySelectorAll('button[onclick*="showText"]').forEach(button => {
            const encoded = getLegacyNoteMessageFromOnclick(button);
            if (encoded == null) return;
            button.classList.add('note-button');
            button.dataset.message = encoded;
            button.removeAttribute('onclick');
        });
        root.querySelectorAll('.note-button').forEach(button => {
            button.textContent = 'N';
            button.removeAttribute('onclick');
            button.removeEventListener('click', noteButtonClickHandler);
            button.addEventListener('click', noteButtonClickHandler);
        });
        root.querySelectorAll('a[onclick], area[onclick]').forEach(anchor => {
            const onclick = anchor.getAttribute('onclick') || '';
            const match = onclick.match(/selectText\(['"]([^'"]+)['"]\)/);
            if (match) {
                anchor.setAttribute('data-select-id', match[1]);
                anchor.removeAttribute('onclick');
            }
        });
        root.querySelectorAll('a[data-select-id], area[data-select-id]').forEach(anchor => {
            anchor.removeEventListener('click', internalLinkClickHandler);
            anchor.addEventListener('click', internalLinkClickHandler);
        });
        root.querySelectorAll('.image-button-reveal').forEach(button => {
            button.removeAttribute('onclick');
            button.removeEventListener('click', revealImageClick);
            button.addEventListener('click', revealImageClick);
        });
    }

    function revealImageClick(event) {
        showImageFromButton(event.currentTarget);
    }

    function slideTemplate(n, opts = {}) {
      if (!Number.isInteger(n) || n < 1) {
        throw new Error('slideTemplate: n must be a positive integer');
      }

      const targetSel   = opts.target || '#editor';
      const replace     = opts.replace !== false; // default true
      const titlePrefix = opts.titlePrefix || 'Slide ';
      const topLabel    = opts.topLabel || 'TOP';

      const root = document.querySelector(targetSel);
      if (!root || !editor.contains(root)) throw new Error(`slideTemplate: cannot find ${targetSel}`);

      // Random ID generator with collision-avoidance
      const seen = new Set();
      function randId(len = 14) {
        const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let s = '';
        for (let i = 0; i < len; i++) s += chars[Math.floor(Math.random() * chars.length)];
        return s;
      }
      function uniqId() {
        let id;
        do { id = randId(); } while (seen.has(id) || document.getElementById(id));
        seen.add(id);
        return id;
      }

      // Build IDs: one for TOP + one per slide
      const topId = uniqId();
      const slideIds = Array.from({ length: n }, () => uniqId());

      // Helper to create a spacer line like your sample
      const spacer = () => '<pre><span></span> </pre>';

      // Compose HTML
      let html = '';

      // TOP anchor
      html += `</pre><span id=${topId}><pre>${escapeHtml(topLabel)}</pre></span>${spacer()}\n`;

      // Slides
      for (let i = 0; i < n; i++) {
        const thisId = slideIds[i];
        const prevId = i > 0 ? slideIds[i - 1] : null;
        const nextId = i < n - 1 ? slideIds[i + 1] : null;

        // Slide header
        html += `\n</pre><span id=${thisId}><pre>${escapeHtml(titlePrefix + (i + 1))}</pre></span>${spacer()}`;

        // Links row(s): prev (if any), next (if any), top (always)
        if (prevId) {
          html += ` <a href=#${prevId} data-select-id="${prevId}">prev</a>${spacer()}`;
        }
        if (nextId) {
          html += ` <a href=#${nextId} data-select-id="${nextId}">next</a>${spacer()}`;
        }
        html += ` <a href=#${topId} data-select-id="${topId}">top</a>${spacer()}\n`;
        html += "<br/><br/><br/>\n"
      }

      // Insert into editor
      if (replace) {
        saveSnapshot();
        clearAllCursors(false);
        root.innerHTML = html;
      } else {
        // Append in a block to avoid messing with current selection one node at a time
        const div = document.createElement('div');
        div.innerHTML = html;
        while (div.firstChild) root.appendChild(div.firstChild);
      }

      hydrateEditorControls(root);
      scheduleSend();
      return html;

      // --- helpers ---
      function escapeHtml(s) {
        return String(s)
          .replaceAll('&', '&amp;')
          .replaceAll('<', '&lt;')
          .replaceAll('>', '&gt;');
      }
    }

    function wrapSvgTextSelection(range, tag, attributes) {
        const svgNamespace = 'http://www.w3.org/2000/svg';
        const container = range.commonAncestorContainer;
        const element = container.nodeType === Node.ELEMENT_NODE ? container : container.parentElement;
        if (!element.closest('svg') && !element.querySelector('svg')) return undefined;

        const parts = [];
        const walker = document.createTreeWalker(document.getElementById('editor'), NodeFilter.SHOW_TEXT);
        let node;
        while ((node = walker.nextNode())) {
            if (node.parentElement.namespaceURI !== svgNamespace || !node.parentElement.closest('text') ||
                !range.intersectsNode(node)) continue;
            const start = node === range.startContainer ? range.startOffset : 0;
            const end = node === range.endContainer ? range.endOffset : node.length;
            if (start < end) parts.push({ node, start, end });
        }
        if (!parts.length && !element.closest('svg')) return undefined;

        // Keep the SVG text and positioning attributes on their existing ancestors.
        // Multiple fragments share a target id but only the first has the SVG id.
        const textElement = parts[0]?.node.parentElement.closest('text');
        if (!textElement || parts.some(part => part.node.parentElement.closest('text') !== textElement)
            || parts.map(part => part.node.data.slice(part.start, part.end)).join('') !== range.toString()) {
            setStatus('Select text within one SVG text label.');
            return null;
        }
        if (tag === 'a' && parts.some(part => part.node.parentElement.closest('a'))) {
            setStatus('The selected SVG text already contains a hyperlink.');
            return null;
        }

        const wrappers = [];
        for (const [index, part] of parts.entries()) {
            const wrapper = document.createElementNS(svgNamespace, tag);
            for (const [name, value] of Object.entries(attributes)) {
                if (name !== 'id' || index === 0) wrapper.setAttribute(name, value);
            }
            if (tag === 'tspan') wrapper.setAttribute('data-spectral-link-target', attributes.id);
            if (tag === 'a') {
                wrapper.setAttribute('text-decoration', 'underline');
                wrapper.style.cursor = 'pointer';
            }
            const segment = document.createRange();
            segment.setStart(part.node, part.start);
            segment.setEnd(part.node, part.end);
            segment.surroundContents(wrapper);
            wrappers.push(wrapper);
        }
        return wrappers;
    }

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

    function target(optionalId) {
        if (!savedEditorRange) {
            setStatus('No selection saved to mark as target.');
            return;
        }

        const range = savedEditorRange.cloneRange();
        if (range.collapsed) {
            setStatus('No selected text to mark as target.');
            return;
        }

        const id = optionalId || generateRandomId();
        const svgTargets = wrapSvgTextSelection(range, 'tspan', { id });
        if (svgTargets === null) return;
        if (svgTargets) {
            lastTargetId = id;
            setStatus(`Target set with id: ${id}`);
            scheduleSend();
            return;
        }
        const span = document.createElement('span');
        span.id = id;
        span.textContent = range.toString();

        range.deleteContents();
        range.insertNode(span);
        lastTargetId = id;
        setStatus(`Target set with id: ${id}`);
        scheduleSend();
    }

    let pendingImageMap = null;

    function addImageMapLink2(targetId = lastTargetId) {
        if (!targetId || !editor.contains(document.getElementById(targetId))) {
            setStatus('Set a target before linking part of an image.');
            return;
        }
        if (pendingImageMap) pendingImageMap.abort();
        svgPicker?.abort();
        const session = new AbortController();
        pendingImageMap = session;
        const previousCursor = editor.style.cursor;
        editor.style.cursor = 'crosshair';
        let first = null;
        session.signal.addEventListener('abort', () => {
            pendingImageMap = null;
            editor.style.cursor = previousCursor;
        }, { once: true });
        window.addEventListener('keydown', event => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopImmediatePropagation();
                session.abort();
                setStatus('Image link cancelled.');
            }
        }, { capture: true, signal: session.signal });
        editor.addEventListener('click', event => {
            event.preventDefault();
            event.stopImmediatePropagation();
            const img = event.target.closest('img');
            if (!img || (first && first.img !== img)) {
                setStatus('Pick both corners on the same image.');
                return;
            }
            const rect = img.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const x = (event.clientX - rect.left) / rect.width;
            const y = (event.clientY - rect.top) / rect.height;
            if (!first) {
                first = { img, x, y };
                setStatus('Pick the opposite corner. Escape cancels.');
                return;
            }
            const name = img.useMap.slice(1) || generateRandomId();
            let map = Array.from(editor.querySelectorAll('map')).find(item => item.name === name);
            if (!map) {
                map = document.createElement('map');
                map.name = name;
                img.after(map);
                img.useMap = '#' + name;
            }
            const area = document.createElement('area');
            area.shape = 'rect';
            area.dataset.norm = [Math.min(x, first.x), Math.min(y, first.y), Math.max(x, first.x), Math.max(y, first.y)].join(',');
            area.dataset.selectId = targetId;
            area.href = '#' + encodeURIComponent(targetId);
            area.alt = 'Go to ' + targetId;
            map.appendChild(area);
            syncImageMapFor(img);
            area.addEventListener('click', internalLinkClickHandler);
            session.abort();
            scheduleSend();
            setStatus('Image link added.');
        }, { capture: true, signal: session.signal });
        setStatus('Pick the first corner on the image. Escape cancels.');
        return () => session.abort();
    }

    function syncImageMapFor(img) {
        if (!img.useMap) return;
        const map = Array.from(editor.querySelectorAll('map')).find(item => '#' + item.name === img.useMap);
        if (!map || !img.clientWidth || !img.clientHeight) return;
        map.querySelectorAll('area[data-norm]').forEach(area => {
            const coords = area.dataset.norm.split(',').map(Number);
            if (coords.length === 4 && coords.every(Number.isFinite)) {
                area.coords = coords.map((v, i) => Math.round(v * (i % 2 ? img.clientHeight : img.clientWidth))).join(',');
            }
        });
    }

    window.addEventListener('resize', () => editor.querySelectorAll('img[usemap]').forEach(syncImageMapFor));
    editor.addEventListener('load', event => {
        if (event.target.matches?.('img[usemap]')) syncImageMapFor(event.target);
    }, true);

    function link(optionalId) {
        const range = getInsertionRange();
        if (!range || range.collapsed) {
            return addImageMapLink2(optionalId || lastTargetId);
        }

        const targetId = optionalId || lastTargetId;
        if (!targetId) {
            setStatus('No target ID available to link to.');
            return;
        }

        const svgLinks = wrapSvgTextSelection(range, 'a', { href: `#${targetId}`, 'data-select-id': targetId });
        if (svgLinks === null) return;
        if (svgLinks) {
            svgLinks.forEach(anchor => anchor.addEventListener('click', internalLinkClickHandler));
            setStatus(`Link created to target id: ${targetId}`);
            scheduleSend();
            return;
        }
        const anchor = document.createElement('a');
        anchor.href = `#${targetId}`;
        anchor.setAttribute('data-select-id', targetId);
        anchor.textContent = range.toString();
        anchor.addEventListener('click', internalLinkClickHandler);

        range.deleteContents();
        range.insertNode(anchor);
        setStatus(`Link created to target id: ${targetId}`);
        scheduleSend();
    }

    function xlink(optionalUrl) {
        if (!savedEditorRange || savedEditorRange.collapsed) {
            setStatus('No selection saved to create external link.');
            return;
        }

        const insertExternalLink = url => {
            if (!url) {
                setStatus('No URL provided.');
                return;
            }

            const range = savedEditorRange.cloneRange();
            const svgLinks = wrapSvgTextSelection(range, 'a', { href: url, target: '_blank', rel: 'noopener noreferrer' });
            if (svgLinks === null) return;
            if (svgLinks) {
                setStatus(`External link created to: ${url}`);
                scheduleSend();
                return;
            }
            const anchor = document.createElement('a');
            anchor.href = url;
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
            anchor.textContent = range.toString();

            range.deleteContents();
            range.insertNode(anchor);
            setStatus(`External link created to: ${url}`);
            scheduleSend();
        };

        if (optionalUrl) {
            insertExternalLink(optionalUrl);
        } else {
            showTextPopup(insertExternalLink, 'Enter URL:', 'https://');
        }
    }

    function internalLinkClickHandler(event) {
        event.preventDefault();
        const targetId = event.currentTarget.getAttribute('data-select-id');
        selectText(targetId);
    }

    function selectText(containerid) {
        const element = document.getElementById(containerid);
        if (!element) {
            setStatus(`Target not found: ${containerid}`);
            return;
        }

        const range = document.createRange();
        selectLinkTargetRange(range, element);
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        element.scrollIntoView({ behavior: 'smooth', block: 'center' });
        savedEditorRange = range.cloneRange();
        setStatus(`Selected target: ${containerid}`);
    }

    function generateRandomId(length = 12) {
        const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let id = '';
        for (let i = 0; i < length; i += 1) {
            id += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return `edz${id}`;
    }

    function handleEditorDoubleClick(event) {
        const meter=globalThis.SpectralLocalPerformance,ticket=meter?.begin('double-click-highlight');
        let count=null;
        try{
            const word = getDoubleClickHighlightText(event);
            if (!word) {count=0;return;}
            if (Array.from(word).length < 3) {
                count=0;
                setStatus('Double-click highlights words of at least 3 characters; use a search box for shorter terms.');
                return;
            }
            count = highlightRegexRobust(word, 0, false);
            if (count > 0) {
                setStatus(`${count} occurrence${count === 1 ? '' : 's'} highlighted for "${word}"`);
                scheduleSend();
            }
        }finally{meter?.finish(ticket,count);}
    }

    const doubleClickTokenOptionIds = [
        'doubleClickMultiwordMode', 'doubleClickPunctuationTokenMode', 'doubleClickHyphenatedMode'
    ];

    function wordbridge(characters = '') {
        if (typeof characters !== 'string') {
            throw new TypeError('wordbridge expects a string of connector characters.');
        }
        doubleClickWordBridge = characters;
        doubleClickTokenOptionIds.forEach(id => {
            const option = document.getElementById(id);
            if (option) option.checked = false;
        });
        const message = characters.length
            ? 'Double-click word connectors: ' + JSON.stringify(characters)
            : 'Double-click words: alphanumeric and underscore only.';
        setStatus(message);
        return message;
    }

    doubleClickTokenOptionIds.forEach(id => {
        document.getElementById(id)?.addEventListener('change', () => {
            doubleClickWordBridge = null;
        });
    });

    function getDoubleClickHighlightText(event) {
        const target=event?.target;
        const scope=target?.nodeType===Node.TEXT_NODE?target.parentElement:target;
        if(cursorInsertMode||event?.detail>2||!scope||!editor.contains(scope)||
            scope.closest?.('button,a,textarea,#textPopup,.cursor,.cursor-marker,.line-number,.spectral-attachment'))return '';
        const multiwordMode=document.getElementById('doubleClickMultiwordMode')?.checked;
        const punctuationTokenMode=document.getElementById('doubleClickPunctuationTokenMode')?.checked;
        const hyphenatedMode=document.getElementById('doubleClickHyphenatedMode')?.checked;
        const mode=doubleClickWordBridge!==null?'custom':multiwordMode?'phrase':punctuationTokenMode?'punctuation':hyphenatedMode?'hyphen':'word';
        const selection=window.getSelection(),range=selection?.rangeCount?selection.getRangeAt(0):null;
        const selected=range&&!range.collapsed&&editor.contains(range.commonAncestorContainer)?selection.toString().trim():'';
        const pointer=event.isTrusted!==false&&Number.isFinite(event.clientX)&&Number.isFinite(event.clientY);
        if(!pointer&&mode==='word'&&selected)return selected; // existing explicit synthetic/local selection workflow
        // Native WebView selection may be empty, a collapsed caret, or
        // the previous word when dblclick arrives. For actual clicks,
        // prove the hit in the editor, never choose a random first
        // descendant text node or an unrelated old selection.
        let hit=null;
        if(pointer)try{hit=rangeFromPoint(event.clientX,event.clientY);}catch{/* no point support */}
        let textNode=getTextNodeForDoubleClickRange(hit,null),offsetRange=hit;
        const svgScope=scope.closest?.('svg');
        const selectedHere=selected&&!selected.includes('\n')&&(!pointer||doubleClickRangeContainsPoint(range,event)||Boolean(svgScope&&svgScope.contains(range.commonAncestorContainer)));
        if(!textNode&&selectedHere){textNode=getTextNodeForDoubleClickRange(range,event);offsetRange=range;}
        const parent=textNode?.parentElement;
        if(textNode&&parent&&editor.contains(textNode)&&!parent.closest('button,a,textarea,#textPopup,.cursor,.cursor-marker,.line-number,.spectral-attachment')){
            const offset=getDoubleClickTextOffset(textNode,offsetRange);
            const token=getDoubleClickTokenAtOffset(textNode.nodeValue||'',offset,mode);
            if(token){
                const tokenRange=document.createRange();tokenRange.setStart(textNode,token.start);tokenRange.setEnd(textNode,token.end);
                if(!pointer||doubleClickRangeContainsPoint(tokenRange,event)){
                    // Keep a verified native selection spanning adjacent
                    // formatting nodes, or a non-ASCII browser word.
                    if(mode==='word'&&selectedHere&&!/\s/.test(selected)&&selected.includes(token.text)&&selected.length>token.text.length)
                        return selected;
                    return token.text;
                }
            }
        }
        // Preserve genuine selected Unicode/punctuation words (including
        // SVG text) when browser caret-hit APIs cannot furnish a text node.
        // Synthetic/local programmatic double-clicks retain selection use.
        return selectedHere&&(mode!=='word'||!/\s/.test(selected))?selected:'';
    }

    function doubleClickRangeContainsPoint(range,event){
        if(!range)return false;
        try{
            return Array.from(range.getClientRects()).some(r=>r.width>0&&r.height>0&&
                event.clientX>=r.left-1&&event.clientX<=r.right+1&&event.clientY>=r.top-1&&event.clientY<=r.bottom+1);
        }catch{return false;}
    }
    function getTextNodeForDoubleClickRange(range,event) {
        if(range){
            if(range.startContainer?.nodeType===Node.TEXT_NODE)return range.startContainer;
            if(range.commonAncestorContainer?.nodeType===Node.TEXT_NODE)return range.commonAncestorContainer;
        }
        return event?.target?.nodeType===Node.TEXT_NODE?event.target:null;
    }

    function getDoubleClickTextOffset(textNode, range) {
        if (!range) return 0;
        if (range.startContainer === textNode) return range.startOffset;
        if (range.endContainer === textNode) return Math.max(0, range.endOffset - 1);
        return 0;
    }

    function getDoubleClickTokenAtOffset(text,offset,mode) {
        const source=String(text||'');
        if(!source||!Number.isInteger(offset)||offset<0||offset>source.length)return null;
        // Match the same code identifier boundaries as whole-word
        // highlighting, preserving the explicit connector modes.
        const connectors=mode==='word'?'':mode==='custom'?doubleClickWordBridge:
            mode==='phrase'?' -':mode==='punctuation'?'-.,/:+*&':'-';
        const connectorClass=Array.from(new Set((connectors||'').split('')))
            .map(character=>String.fromCharCode(92)+'u'+character.charCodeAt(0).toString(16).padStart(4,'0')).join('');
        const word='[A-Za-z0-9_$]+',tokenPattern=new RegExp(word+(connectorClass?'(?:['+connectorClass+']+'+word+')*':''),'g');
        let match;
        while((match=tokenPattern.exec(source))!==null){
            const start=match.index,end=start+match[0].length;
            if(offset>=start&&offset<=end)return {text:match[0],start,end};
            if(start>offset)break;
        }
        return null;
    }
    function getTokenSequenceAtTextOffset(text,offset,mode) {
        return getDoubleClickTokenAtOffset(text,offset,mode)?.text??'';
    }

    // Keep small-document cleanup, but avoid a whole-document layout-dependent
    // normalization pass after highlighting a large editor.
    function bulkHighlightMode(visited, pieces) {
        return visited >= 4096 || pieces >= 256;
    }

    // Count actual text pieces (including split-format hits and diagram
    // labels), not only match count. A dense search must not leave a
    // partially coloured document or allocate unbounded live ranges.
    const editorPersistentHighlightPieceLimit=16000;
    let editorHighlightLimitRefused=false;
    function refuseDenseEditorHighlight(){
        editorHighlightLimitRefused=true;
        setStatus('More than '+editorPersistentHighlightPieceLimit+' persistent highlight pieces; narrow the word or regex. Nothing changed.');
        return 0;
    }

    // Search may color visible SVG labels, never metadata or definitions.
    // Keep controls, protected rich atoms and non-label SVG text outside
    // the search stream without changing the compiler-visible projection.
    function highlightExcludedSelector() {
        return 'a,button,textarea,input,select,option,style,script,#textPopup,' +
            'img,picture,audio,video,canvas,object,embed,iframe,.note-button,' +
            '.image-button-reveal,.spectral-attachment,.cursor,.cursor-marker,.line-number,' +
            'title,desc,metadata,defs,foreignObject';
    }
    function searchableHighlightText(node) {
        const parent=node.parentElement;
        return Boolean(parent && !parent.closest(highlightExcludedSelector()) &&
            (!isSvgTextNode(node) || parent.closest('text')));
    }
    function captureSvgSearchFill(fills,node) {
        if(!isSvgTextNode(node)||fills.has(node.parentNode))return;
        const parent=node.parentNode;
        // All computed-style reads precede the first mutation. Repeated
        // matches in one label must keep its original fill, not trigger a
        // layout/style flush after every inserted tspan.
        fills.set(parent,parent instanceof Element?getComputedStyle(parent).fill:'');
    }

    function highlightRegexRobust(pattern, colid, showResultsListing) {
        editorHighlightLimitRefused=false;
        void showResultsListing;
        const color = colid ? colorForHighlighter(colid) : randomHilightColor();
        const matches = [];
        let visited = 0;
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                visited++;
                if (!node.nodeValue || !node.nodeValue.includes(pattern)) {
                    return NodeFilter.FILTER_REJECT;
                }
                if (!searchableHighlightText(node)) {
                    return NodeFilter.FILTER_REJECT;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let node = walker.nextNode();
        while (node) {
            const local=collectWholeWordMatches(node,pattern,editorPersistentHighlightPieceLimit-matches.length);
            if(!local)return refuseDenseEditorHighlight();
            for(const match of local)matches.push(match);
            node = walker.nextNode();
        }

        const bulk = bulkHighlightMode(visited, matches.length);
        const toolbarStyles = highlightToolbarStyles(),svgFills=new Map();
        matches.forEach(match=>captureSvgSearchFill(svgFills,match.node));
        matches.reverse().forEach(match => wrapTextRange(match.node, match.start, match.end, color,
            {bulk, toolbarStyles, preserveSvgPrefix:true, svgFill:svgFills.get(match.node.parentNode)}));
        if (matches.length && !bulk) {
            normalizeEditorDom(editor, { quiet: true });
        }
        return matches.length;
    }

    function highlightSearchPattern(pattern, colid) {
        return highlightPattern(pattern, colid, '');
    }

    function highlightPattern(pattern, colid, explicitFlags) {
        const meter=globalThis.SpectralLocalPerformance,ticket=meter?.begin('regex-search-highlight');
        let count=null;
        try{count=highlightPatternImpl(pattern,colid,explicitFlags);return count;}
        finally{meter?.finish(ticket,count);}
    }
    function walkEditorHighlightStreams(accept,stopped=()=>false,budget=false){
        let text='',parts=[],visited=0,units=0,partCount=0,over=false,streams=0;
        const excluded=highlightExcludedSelector();
        function append(value){
            if(over||stopped())return;
            if(budget&&(units+=value.length)>4*1024*1024){over=true;return;}
            text+=value;
        }
        function flush(){
            if(over||stopped())return;
            if(text.length){
                if(budget&&++streams>4096){over=true;return;}
                accept(text,parts);
            }
            text='';parts=[];
        }
        function visit(node,depth=0) {
            if(over||stopped())return;
            visited++;
            if(budget&&(visited>500000||depth>256)){over=true;return;}
            if (node.nodeType === Node.TEXT_NODE) {
                if(isSvgTextNode(node)&&!node.parentElement?.closest('text')){flush();return;}
                const start = text.length;
                append(node.data);
                if(over||stopped())return;
                if (text.length > start) { parts.push({ node, start, end: text.length }); if(budget&&++partCount>150000)over=true; }
            } else if (node.nodeType === Node.ELEMENT_NODE) {
                // Unknown SVG text containers and data are opaque. An
                // actual text label is its own search stream; a regex must
                // not concatenate separate diagram labels.
                if (node.matches(excluded)) {
                    flush();
                    return;
                }
                if (node.matches('br')) { append('\n'); return; }
                const boundary=node.matches('svg')||node.namespaceURI==='http://www.w3.org/2000/svg'&&node.matches('text');
                if (boundary) flush();
                const block = node.matches('div,p,li,tr,h1,h2,h3,h4,h5,h6');
                if (block && text && !text.endsWith('\n')) append('\n');
                node.childNodes.forEach(child=>visit(child,depth+1));
                if (block) append('\n');
                if (boundary) flush();
            }
        }
        editor.childNodes.forEach(child=>visit(child));flush();
        return {visited,over};
    }
    function captureEditorRegexStreams(){
        const streams=[];
        const walk=walkEditorHighlightStreams((text,parts)=>streams.push({text,parts}),()=>false,true);
        if(walk.over)throw Error('Search exceeds the bounded regex snapshot size.');
        return {streams,visited:walk.visited};
    }
    function sameEditorRegexStreams(a,b){
        return a.streams.length===b.streams.length&&a.streams.every((x,i)=>{
            const y=b.streams[i];
            return x.text===y.text&&x.parts.length===y.parts.length&&x.parts.every((p,j)=>{
                const q=y.parts[j];return p.node===q.node&&p.start===q.start&&p.end===q.end;
            });
        });
    }
    let editorRegexSearchSession=null,editorRegexSearchSerial=0;
    function beginEditorRegexOperation(){
        const serial=++editorRegexSearchSerial;editorRegexSearchSession?.cancel();return serial;
    }
    function editorRegexFlags(explicit='',insensitive=false){
        const flagSet=new Set(String(explicit||'').replace(/g/g,'').split('').filter(Boolean));
        if(insensitive||flagSet.has('i'))flagSet.add('i');
        flagSet.add('g');return Array.from(flagSet).join('');
    }
    function editorRegexStamp(){return {generation:richRefreshGeneration,epoch:currentSipEpoch()};}
    function ownsEditorRegex(serial){
        return serial===editorRegexSearchSerial&&document.getElementById('editor')===editor&&editor.isConnected!==false;
    }
    function sameEditorRegexStamp(a,b){return a.generation===b.generation&&a.epoch===b.epoch;}
    async function runEditorInteractiveRegex(pattern,colid,{serial,flags,listing,inputCurrent=()=>true,label=null}){
        const source=String(pattern||'').trim(),stamp=editorRegexStamp(),api=globalThis.SpectralRegexSearchWorker;
        const current=()=>ownsEditorRegex(serial)&&sameEditorRegexStamp(stamp,editorRegexStamp())&&inputCurrent();
        function finish(status,count=0,reason=''){return {status,count,reason,stamp:editorRegexStamp()};}
        function stale(){
            if(ownsEditorRegex(serial))setStatus('Search input or document changed; rerun the search. Nothing coloured.');
            return finish('stale',0,'Search or document changed');
        }
        function refuse(status,reason){
            if(ownsEditorRegex(serial))setStatus(reason+'; no colour or results changed.');
            return finish(status,0,reason);
        }
        function report(count){
            if(editorHighlightLimitRefused)return finish('dense',0,'Too many persistent highlight pieces');
            if(label)setStatus(`${label}: ${count} match${count===1?'':'es'} highlighted.`);
            if(count>0)scheduleSend();
            return finish('ok',count);
        }
        const options={flags,listing};
        let adopting=false,count=0;
        const meter=globalThis.SpectralLocalPerformance,ticket=meter?.begin('regex-search-highlight');
        try{
            if(!current())return stale();
            if(!source)return finish('empty',0,'No pattern');
            // Use the sync path only for short literal identifiers under the
            // proven flags grammar. No arbitrary regex compilation here.
            if(api?.isFastLiteral(source,flags)??(/^[A-Za-z0-9_]{1,64}$/.test(source)&&/^[gim]{1,3}$/.test(flags)&&flags.includes('g'))){
                adopting=true;count=highlightPatternImpl(source,colid,'',null,options);return report(count);
            }
            if(!api)return refuse('unavailable','Regex worker unavailable');
            if(source.length>api.bounds.pattern)return refuse('invalid','Regex exceeds the pattern budget');
            const captured=captureEditorRegexStreams();
            if(!current())return stale();
            editorRegexSearchSession??=api.createSession();
            setStatus('Searching in a cancellable worker…');
            const reply=await editorRegexSearchSession.run({pattern:source,flags,streams:captured.streams.map(s=>s.text)});
            if(!current())return stale();
            if(reply.status!=='ok'){
                const reason={timeout:'Regex exceeded its time limit',limit:'Regex exceeded its match budget',
                    invalid:'Regex or source exceeds the worker budget','invalid-regex':'Invalid regex',unavailable:'Regex worker unavailable',
                    error:'Regex worker failed',cancelled:'Search cancelled'}[reply.status]||'Regex worker refused';
                return refuse(reply.status,reason);
            }
            const verified=captureEditorRegexStreams();
            if(!current()||!sameEditorRegexStreams(captured,verified))return stale();
            adopting=true;count=highlightPatternImpl(source,colid,'',{snapshot:verified,rows:reply.rows,flags},options);return report(count);
        }catch{
            const reason=adopting?'Search highlighting may be incomplete; inspect current editor and undo if needed.':'Regex search could not complete safely; no search result adopted.';
            if(ownsEditorRegex(serial))setStatus(reason);return finish('error',0,reason);
        }finally{meter?.finish(ticket,count);}
    }
    async function runEditorSearchBox(pattern,colid,inputCurrent=()=>true){
        const serial=beginEditorRegexOperation(),insensitive=document.getElementById('caseInsensitive').checked,
            listing=document.getElementById('showSearchResults').checked;
        const r=await runEditorInteractiveRegex(pattern,colid,{serial,flags:editorRegexFlags('',insensitive),listing,
            inputCurrent:()=>inputCurrent()&&insensitive===document.getElementById('caseInsensitive').checked&&listing===document.getElementById('showSearchResults').checked,
            label:'Search box '+colid});
        return r.count;
    }
    async function runEditorPopupHighlight(pattern,colid,explicitFlags=''){
        const serial=beginEditorRegexOperation(),listing=document.getElementById('showSearchResults').checked;
        // Legacy hl() explicitly takes its case mode from flags; do not
        // temporarily flip the checkbox while awaiting a worker.
        const r=await runEditorInteractiveRegex(pattern,Number.parseInt(colid,10)||1,{serial,
            flags:editorRegexFlags(explicitFlags,false),listing,inputCurrent:()=>listing===document.getElementById('showSearchResults').checked,label:'hl'});
        return r.count;
    }
    async function runEditorRegexBatch(raw){
        const serial=beginEditorRegexOperation(),api=globalThis.SpectralRegexSearchWorker;
        if(!api){setStatus('Regex worker unavailable; batch not started.');return null;}
        const parsed=api.parseBatch(raw);
        if(parsed.status!=='ok'){setStatus('Multi-Regex: '+parsed.reason+'. Nothing coloured.');return null;}
        const queries=parsed.queries;
        const insensitive=document.getElementById('caseInsensitive').checked,listing=document.getElementById('showSearchResults').checked;
        let stamp=editorRegexStamp();
        const optionCurrent=()=>insensitive===document.getElementById('caseInsensitive').checked&&listing===document.getElementById('showSearchResults').checked;
        const current=()=>ownsEditorRegex(serial)&&sameEditorRegexStamp(stamp,editorRegexStamp())&&optionCurrent();
        const summary=await api.runBatch(queries,{current,execute:q=>runEditorInteractiveRegex(q.pattern,q.colid,{serial,
            flags:editorRegexFlags(q.flags,insensitive),listing,inputCurrent:current}),
            accept(q,r){
                if(!ownsEditorRegex(serial)||!optionCurrent()||!sameEditorRegexStamp(r.stamp,editorRegexStamp()))return false;
                stamp=r.stamp;
                if((r.status==='ok'||r.status==='dense')&&q.colid>=1&&q.colid<=7){
                    const box=document.getElementById('searchBox'+q.colid);if(box)box.value=q.pattern;
                }
                return true;
            }});
        if(ownsEditorRegex(serial))setStatus(`Multi-Regex: ${summary.matches} matches from ${summary.completed}/${summary.total} patterns.${summary.refused?' '+summary.refused+' refused.':''}${summary.status!=='ok'||summary.reason?' '+summary.reason+'.':''}`);
        return summary;
    }
    function highlightPatternImpl(pattern, colid, explicitFlags, prepared=null, options=null) {
        editorHighlightLimitRefused=false;
        const source = String(pattern || '').trim();
        if (!source) {
            return 0;
        }

        const color = colorForHighlighter(colid);
        const flags=options?.flags??editorRegexFlags(explicitFlags,document.getElementById('caseInsensitive').checked);
        let regex;
        try {
            if(prepared){if(prepared.flags!==flags)throw Error('Stale regex flags.');}
            else regex = new RegExp(source, flags);
        } catch (error) {
            setStatus(`Invalid regex: ${error.message}`);
            return 0;
        }

        const matches = [];
        const shouldShowResults=options?.listing??document.getElementById('showSearchResults').checked;
        let visited = 0, pieceCount = 0, limited=false, denseBuilder=null;
        function* workerHits(text,rows){
            for(const [start,end] of rows)yield {0:text.slice(start,end),index:start};
        }
        function flush(text,parts,rows=null) {
            if(limited)return;
            if(denseBuilder){
                if(!denseBuilder.addStream(text,parts))limited=true;
                return;
            }
            let first = 0;
            for (const hit of rows===null?text.matchAll(regex):workerHits(text,rows)) {
                if (!hit[0].length) continue;
                const start = hit.index, end = start + hit[0].length;
                while (first < parts.length && parts[first].end <= start) first++;
                const pieces = [];
                for (let i = first; i < parts.length && parts[i].start < end; i++) {
                    if(pieceCount+pieces.length>=editorPersistentHighlightPieceLimit){limited=true;return;}
                    const part = parts[i];
                    pieces.push({ node: part.node, start: Math.max(0, start - part.start),
                        end: Math.min(part.end, end) - part.start });
                }
                if (pieces.length) {
                    pieceCount += pieces.length;
                    matches.push(shouldShowResults ? { pieces, text: hit[0],
                        beforeContext: text.slice(Math.max(0, start - 48), start).split('\n').pop(),
                        afterContext: text.slice(end, end + 48).split('\n')[0] } : {pieces});
                }
            }
        }
        if(prepared){
            visited=prepared.snapshot.visited;
            prepared.snapshot.streams.forEach((stream,i)=>{if(!limited)flush(stream.text,stream.parts,prepared.rows[i]);});
        }else visited=walkEditorHighlightStreams(flush,()=>limited).visited;
        if(limited){
            refuseDenseEditorHighlight();
            if(shouldShowResults){
                // Dense search is only a bounded read-only navigation
                // preview. No persistent colour, Range per hit or source
                // mutation. Only complete one-node matches are eligible.
                let preview=[];
                const stamp={generation:richRefreshGeneration,epoch:currentSipEpoch()};
                for(const match of matches){
                    if(preview.length>=200)break;
                    if(match.pieces.length!==1)continue;
                    const p=match.pieces[0],data=p.node.data;
                    if(data.slice(p.start,p.end)!==match.text)continue;
                    preview.push({text:match.text,beforeContext:match.beforeContext,afterContext:match.afterContext,
                        temporary:{node:p.node,start:p.start,end:p.end,data,stamp,color:String(colid),owner:preview}});
                }
                preview.temporaryPreview=true;
                // For safe literal identifiers, build a compact complete
                // single-node index with the SAME search traversal; lazily
                // render 200 rows without allocating a Range for each hit.
                // Arbitrary regexes keep their existing bounded preview.
                denseBuilder=globalThis.SpectralDenseSearchIndex?.create(source,flags);
                if(denseBuilder){
                    matches.length=0;limited=false;
                    walkEditorHighlightStreams(flush,()=>limited);
                    const index=denseBuilder.finish();
                    if(index.complete||(index.length&&index.reason.startsWith('temporary '))){
                        const owner={temporaryPreview:true,indexed:true,stamp,
                            get length(){return index.length;},get complete(){return index.complete;},get omitted(){return index.omitted;},
                            dispose:()=>index.dispose(),
                            get(i){
                                const p=index.read(i);if(!p)return null;
                                return {text:p.text,beforeContext:p.beforeText,afterContext:p.afterText,
                                    temporary:{node:p.node,start:p.start,end:p.end,data:p.data,stamp,color:String(colid),owner}};
                            }
                        };
                        preview=owner;
                    }else index.dispose();
                }
                setEditorSearchResults(colid,source,preview);
                prepareSearchResults(source,colid,preview);showSearchResults(preview);
                setStatus(preview.indexed?
                    'Nothing coloured. Temporary literal navigation: '+(preview.complete?'':'first ')+preview.length+' complete one-node matches; 200 per page. Narrow the regex to apply colour.':
                    'Too many persistent highlight pieces. Nothing coloured. Temporary preview: up to 200 complete single-node matches; narrow the regex to apply colour.');
            }else{
                setStatus('More than '+editorPersistentHighlightPieceLimit+' persistent highlight pieces; nothing changed. Enable Show search results for a temporary preview, or narrow the regex.');
            }
            return 0;
        }
        const bulk = bulkHighlightMode(visited, pieceCount);
        const toolbarStyles = highlightToolbarStyles(),svgFills=new Map();
        matches.forEach(match=>match.pieces.forEach(part=>captureSvgSearchFill(svgFills,part.node)));
        matches.slice().reverse().forEach(match => {
            let first, last;
            for (const part of match.pieces.reverse()) {
                const span = wrapTextRange(part.node, part.start, part.end, color, {
                    className: colid ? 'highlight' + colid : 'highlight', colid, bulk, toolbarStyles,
                    preserveSvgPrefix:true,svgFill:svgFills.get(part.node.parentNode)
                });
                if (span) { first = span; last ||= span; }
            }
            if (shouldShowResults && first) {
                // A live Range per hit makes subsequent DOM mutations
                // expensive. Construct and validate it only on selection.
                match.first = first;
                match.last = last;
            }
            delete match.pieces;
        });

        if (matches.length && !shouldShowResults && !bulk) {
            normalizeEditorDom(editor, { quiet: true });
        }

        if (shouldShowResults) {
            setEditorSearchResults(colid,source,matches);
            prepareSearchResults(source, colid, matches);
            showSearchResults(matches);
        }
        return matches.length;
    }

    const searchResultsPageSize = 200;
    function setEditorSearchResults(colid,source,matches){
        const old=resultsByColor.get(String(colid))?.matches;
        if(old!==matches&&old?.indexed)old.dispose();
        resultsByColor.set(String(colid),{source,matches});
    }
    function prepareSearchResults(pattern, colid, matches, page = 0) {
        ensureSearchResultsPopup();
        if(matches.indexed&&(resultsByColor.get(String(colid))?.matches!==matches||
            matches.stamp.generation!==richRefreshGeneration||matches.stamp.epoch!==currentSipEpoch())){
            searchResultsTitle.textContent='Temporary search results changed; rerun the search.';
            searchResultsList.textContent='';setStatus('Temporary search results changed. Run the search again.');return false;
        }
        searchResultsTitle.textContent = matches.temporaryPreview?
            `Search ${colid}: temporary preview (${matches.indexed&&!matches.complete?'first ':''}${matches.length} complete single-node matches; no colour${matches.indexed&&matches.omitted?'; '+matches.omitted+' cross-node hits omitted':''}) for ${pattern}`:
            `Search ${colid}: ${matches.length} match${matches.length === 1 ? '' : 'es'} for ${pattern}`;
        searchResultsList.textContent = '';
        const pages = Math.max(1, Math.ceil(matches.length / searchResultsPageSize));
        page = Math.min(Math.max(0, page), pages - 1);
        const start = page * searchResultsPageSize;
        const end = Math.min(matches.length, start + searchResultsPageSize);
        const fragment = document.createDocumentFragment();
        if (pages > 1) {
            const pager = document.createElement('div');
            pager.className = 'search-result-pager';
            const button = (label, target, disabled) => {
                const b = document.createElement('button');
                b.type = 'button'; b.textContent = label; b.disabled = disabled;
                b.addEventListener('click', () => {
                    if(matches.indexed&&resultsByColor.get(String(colid))?.matches!==matches){
                        setStatus('Temporary search results were replaced. Run the search again.');return;
                    }
                    stopPopupSpeech('searchResultsList');
                    prepareSearchResults(pattern, colid, matches, target);
                });
                return b;
            };
            const label = document.createElement('span');
            label.textContent = `${start + 1}–${end} of ${matches.length}`;
            pager.append(button('Previous', page - 1, page === 0), label,
                button('Next', page + 1, page === pages - 1));
            if(matches.indexed)pager.append(button('First',0,page===0),button('Last',pages-1,page===pages-1));
            fragment.appendChild(pager);
        }
        for (let index = start; index < end; index++) {
            const match = matches.indexed?matches.get(index):matches[index];
            if(!match)continue;
            const row = document.createElement('button');
            row.type = 'button';
            row.className = 'search-result-row';
            row.addEventListener('click', () => selectSearchResult(match));

            const number = document.createElement('span');
            number.className = 'search-result-number';
            number.textContent = String(index + 1);

            const snippet = document.createElement('span');
            snippet.className = 'search-result-snippet';

            const before = document.createElement('span');
            before.className = 'search-result-context';
            before.textContent = match.beforeContext;

            const hit = document.createElement('span');
            hit.className = 'search-result-hit';
            hit.textContent = match.text;

            const after = document.createElement('span');
            after.className = 'search-result-context';
            after.textContent = match.afterContext;

            snippet.appendChild(before);
            snippet.appendChild(hit);
            snippet.appendChild(after);
            row.appendChild(number);
            row.appendChild(snippet);
            fragment.appendChild(row);
        }
        searchResultsList.appendChild(fragment);
        searchResultsList.scrollTop = 0;
    }

    function showSearchResults(matches) {
        ensureSearchResultsPopup();
        if (!matches.length) {
            const empty = document.createElement('div');
            empty.className = 'search-result-empty';
            empty.textContent = matches.temporaryPreview?'No complete single-node preview matches; narrow the regex.':'No matches.';
            searchResultsList.appendChild(empty);
        }
        searchResultsPopup.style.display = 'block';
    }

    function ensureSearchResultsPopup() {
        if (searchResultsPopup) {
            return;
        }

        searchResultsPopup = document.createElement('div');
        searchResultsPopup.className = 'search-results-popup';

        const header = document.createElement('div');
        header.className = 'search-results-header';
        header.addEventListener('pointerdown', event => {
            if (event.button !== 0 || event.target.closest('button')) return;
            const bounds = searchResultsPopup.getBoundingClientRect();
            const dx = event.clientX - bounds.left;
            const dy = event.clientY - bounds.top;
            header.setPointerCapture(event.pointerId);
            header.onpointermove = move => {
                searchResultsPopup.style.right = 'auto';
                searchResultsPopup.style.left = Math.max(0, Math.min(innerWidth - bounds.width, move.clientX - dx)) + 'px';
                searchResultsPopup.style.top = Math.max(0, Math.min(innerHeight - header.offsetHeight, move.clientY - dy)) + 'px';
            };
            header.onlostpointercapture = () => { header.onpointermove = null; };
        });
        searchResultsTitle = document.createElement('strong');

        const closeButton = document.createElement('button');
        closeButton.type = 'button';
        closeButton.textContent = 'Close';
        closeButton.addEventListener('click', closeSearchResultsPopup);

        header.appendChild(searchResultsTitle);
        header.appendChild(closeButton);

        searchResultsList = document.createElement('div');
        searchResultsList.className = 'search-results-list';
        searchResultsList.id = 'searchResultsList';
        header.appendChild(createPopupReadAloudButton(searchResultsList.id));

        searchResultsPopup.appendChild(header);
        searchResultsPopup.appendChild(searchResultsList);
        document.body.appendChild(searchResultsPopup);
    }

    function closeSearchResultsPopup() {
        if (searchResultsPopup) {
            stopPopupSpeech('searchResultsList');
            searchResultsPopup.style.display = 'none';
        }
    }

    function selectSearchResult(match) {
        if(match.temporary){
            const p=match.temporary,n=p.node;
            if(resultsByColor.get(p.color)?.matches!==p.owner||p.stamp.generation!==richRefreshGeneration||p.stamp.epoch!==currentSipEpoch()||
               !editor.contains(n)||n.data!==p.data||!searchableHighlightText(n)||n.data.slice(p.start,p.end)!==match.text){
                setStatus('Temporary search result changed. Run the search again.');return;
            }
            const range=document.createRange();range.setStart(n,p.start);range.setEnd(n,p.end);
            editor.focus();const selection=window.getSelection();selection.removeAllRanges();selection.addRange(range);
            savedEditorRange=range.cloneRange();
            const rect=range.getBoundingClientRect?.(),box=editor.getBoundingClientRect?.();
            if(rect&&box){
                if(editor.scrollHeight>editor.clientHeight)editor.scrollTop+=rect.top-box.top-editor.clientHeight/2;
                const after=range.getBoundingClientRect();
                if(after.top<0||after.bottom>window.innerHeight)window.scrollBy(0,after.top-window.innerHeight/2);
            }else n.parentElement.scrollIntoView({block:'center',inline:'nearest'});
            return;
        }
        if (!match.first || !match.last || !editor.contains(match.first) || !editor.contains(match.last)) {
            setStatus('Text changed. Run the search again.');
            return;
        }
        const range = document.createRange();
        range.setStart(match.first, 0);
        range.setEnd(match.last, match.last.childNodes.length);
        if (range.toString().replace(/\s/g, '') !== match.text.replace(/\s/g, '')) {
            setStatus('Text changed. Run the search again.');
            return;
        }
        editor.focus();
        const selection = window.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        savedEditorRange = range.cloneRange();
        match.first.scrollIntoView({ block: 'center', inline: 'nearest' });
    }

    function collectWholeWordMatches(node, word, limit=Infinity) {
        const matches = [];
        const text = node.nodeValue || '';
        let index = text.indexOf(word);

        while (index !== -1) {
            const end = index + word.length;
            if (isWordBoundary(text, index - 1) && isWordBoundary(text, end)) {
                if(matches.length>=limit)return null;
                matches.push({ node, start: index, end });
            }
            index = text.indexOf(word, index + Math.max(word.length, 1));
        }

        return matches;
    }

    function isSvgTextNode(node) {
        return node &&
            node.nodeType === Node.TEXT_NODE &&
            node.parentNode &&
            node.parentNode.namespaceURI === 'http://www.w3.org/2000/svg';
    }

    function fontSizeFromChooserValue(value) {
        switch (String(value || '')) {
            case '1': return 'x-small';
            case '3': return 'medium';
            case '5': return 'x-large';
            case '7': return 'xx-large';
            default: return 'medium';
        }
    }

    function highlightToolbarStyles() {
        const styles = { ...highlightEmphasis };
        if (highlightForeground) styles.color = highlightForeground;
        const font = document.getElementById('fontChooser')?.value;
        const size = document.getElementById('sizeChooser')?.value;
        if (font && font !== 'No Selection') {
            styles.fontFamily = font;
        }
        if (size && size !== '0') {
            styles.fontSize = fontSizeFromChooserValue(size);
        }
        return styles;
    }

    function applyStyleToSvgSelectionIfNeeded(styles) {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount || selection.isCollapsed) {
            return false;
        }

        const ranges = [];
        for (let index = 0; index < selection.rangeCount; index += 1) {
            const range = selection.getRangeAt(index);
            if (editor.contains(range.commonAncestorContainer) && rangeIntersectsSvgText(range)) {
                ranges.push(range.cloneRange());
            }
        }
        if (!ranges.length) {
            return false;
        }

        const changed = [];
        ranges.forEach(range => {
            svgTextRangeParts(range)
                .sort((a, b) => {
                    if (a.node === b.node) {
                        return b.start - a.start;
                    }
                    return a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
                })
                .forEach(part => {
                    const tspan = createSvgTextHighlight(part.node, part.start, part.end, '', {
                        highlight: false,
                        styles
                    });
                    if (tspan) {
                        changed.push(tspan);
                    }
                });
        });

        if (changed.length) {
            const after = document.createRange();
            after.setStartAfter(changed[changed.length - 1]);
            after.collapse(true);
            selection.removeAllRanges();
            selection.addRange(after);
            savedEditorRange = after.cloneRange();
            hydrateEditorControls(editor);
            setStatus(`Styled ${changed.length} SVG text segment${changed.length === 1 ? '' : 's'}.`);
        }
        return true;
    }

    function createSvgTextHighlight(textNode, start, end, color, options = {}) {
        const styles = Object.assign({}, options.toolbarStyles || highlightToolbarStyles(), options.styles || {});
        const text = textNode.textContent || '';
        const safeStart = Math.max(0, Math.min(start, text.length));
        const safeEnd = Math.max(safeStart, Math.min(end, text.length));
        if (safeStart === safeEnd) {
            return null;
        }

        const before = options.preserveSvgPrefix?'':text.slice(0, safeStart);
        const mid = options.preserveSvgPrefix?'':text.slice(safeStart, safeEnd);
        const after = options.preserveSvgPrefix?'':text.slice(safeEnd);
        const parent = textNode.parentNode;
        if (!parent) {
            return null;
        }

        const fragment = options.preserveSvgPrefix?null:document.createDocumentFragment();
        if (fragment && before) {
            fragment.appendChild(document.createTextNode(before));
        }

        const tspan = document.createElementNS('http://www.w3.org/2000/svg', 'tspan');
        if(!options.preserveSvgPrefix)tspan.textContent = mid;
        if (options.highlight !== false) {
            tspan.setAttribute('data-spectral-svg-hl', '1');
        }
        if (options.className) {
            tspan.setAttribute('class', options.className);
        }
        if (options.id) {
            tspan.id = options.id;
        }
        if (options.colid != null) {
            tspan.setAttribute('data-hl-colid', String(options.colid));
        }
        if (color) {
            tspan.setAttribute('data-hl-color', color);
            tspan.setAttribute('stroke', color);
        }

        const fill = options.svgFill!==undefined?options.svgFill:
            parent instanceof Element ? getComputedStyle(parent).fill : '';
        if (fill && fill !== 'none') {
            tspan.setAttribute('fill', fill);
        }
        if (styles.color) {
            tspan.setAttribute('fill', styles.color);
        }
        if (styles.fontFamily) {
            tspan.setAttribute('font-family', styles.fontFamily);
        }
        if (styles.fontSize) {
            tspan.setAttribute('font-size', styles.fontSize);
        }
        if (color) {
            tspan.setAttribute('paint-order', 'stroke');
            tspan.setAttribute('stroke-width', '4px');
            tspan.setAttribute('stroke-linejoin', 'round');
        }

        if(options.preserveSvgPrefix){
            // Search visits matches in reverse order. Replacing the whole
            // Text node on the first match detached every earlier match in
            // that same SVG label, even though it was counted as a hit.
            if(safeEnd<textNode.length)textNode.splitText(safeEnd);
            const middle=safeStart?textNode.splitText(safeStart):textNode;
            parent.insertBefore(tspan,middle);
            tspan.appendChild(middle);
        }else{
            fragment.appendChild(tspan);
            if (after) fragment.appendChild(document.createTextNode(after));
            parent.replaceChild(fragment, textNode);
        }
        return tspan;
    }

    function wrapTextRange(textNode, start, end, color, options = {}) {
        if (isSvgTextNode(textNode)) {
            return createSvgTextHighlight(textNode, start, end, color, options);
        }

        const span = document.createElement('span');
        if (options.className) {
            span.className = options.className;
        }
        if (options.id) {
            span.id = options.id;
        }
        span.style.backgroundColor = color;
        Object.assign(span.style, options.toolbarStyles || highlightToolbarStyles(), options.styles || {});
        if (options.bulk && textNode.parentNode && start >= 0 && end > start && end <= textNode.length) {
            // Text-only range: split in descending match order, retaining
            // its original prefix node for previous matches. No ancestor
            // is reparsed or replaced.
            if (end < textNode.length) textNode.splitText(end);
            const middle = start ? textNode.splitText(start) : textNode;
            middle.parentNode.insertBefore(span, middle);
            span.appendChild(middle);
        } else {
            const range = document.createRange();
            range.setStart(textNode, start);
            range.setEnd(textNode, end);
            range.surroundContents(span);
        }
        return span;
    }

    function highlightSelectionIfNeeded(color, colid = null) {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount || selection.isCollapsed) {
            return false;
        }

        const parts = [];
        for (let index = 0; index < selection.rangeCount; index += 1) {
            const range = selection.getRangeAt(index);
            if (editor.contains(range.commonAncestorContainer)) {
                parts.push(...textRangeParts(range));
            }
        }
        if (!parts.length) {
            return false;
        }

        const highlighted = [];
        parts
            .sort((a, b) => {
                if (a.node === b.node) {
                    return b.start - a.start;
                }
                return a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
            })
            .forEach(part => {
                const wrapped = wrapTextRange(part.node, part.start, part.end, color, {
                    className: colid ? `highlight${colid}` : 'highlight',
                    colid
                });
                if (wrapped) {
                    highlighted.push(wrapped);
                }
            });

        if (highlighted.length) {
            const after = document.createRange();
            after.setStartAfter(highlighted[highlighted.length - 1]);
            after.collapse(true);
            selection.removeAllRanges();
            selection.addRange(after);
            savedEditorRange = after.cloneRange();
            hydrateEditorControls(editor);
            setStatus(`Highlighted ${highlighted.length} text segment${highlighted.length === 1 ? '' : 's'}.`);
        }
        return true;
    }

    function highlightSvgSelectionIfNeeded(color, colid = null) {
        const selection = window.getSelection();
        if (!selection || !selection.rangeCount || selection.isCollapsed) {
            return false;
        }

        const ranges = [];
        for (let index = 0; index < selection.rangeCount; index += 1) {
            const range = selection.getRangeAt(index);
            if (editor.contains(range.commonAncestorContainer) && rangeIntersectsSvgText(range)) {
                ranges.push(range.cloneRange());
            }
        }
        if (!ranges.length) {
            return false;
        }

        const highlighted = [];
        ranges.forEach(range => {
            svgTextRangeParts(range)
                .sort((a, b) => {
                    if (a.node === b.node) {
                        return b.start - a.start;
                    }
                    return a.node.compareDocumentPosition(b.node) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;
                })
                .forEach(part => {
                    const tspan = createSvgTextHighlight(part.node, part.start, part.end, color, {
                        className: colid ? `highlight${colid}` : 'highlight',
                        colid
                    });
                    if (tspan) {
                        highlighted.push(tspan);
                    }
                });
        });

        if (highlighted.length) {
            const after = document.createRange();
            after.setStartAfter(highlighted[highlighted.length - 1]);
            after.collapse(true);
            selection.removeAllRanges();
            selection.addRange(after);
            savedEditorRange = after.cloneRange();
            hydrateEditorControls(editor);
            setStatus(`Highlighted ${highlighted.length} SVG text segment${highlighted.length === 1 ? '' : 's'}.`);
        }
        return true;
    }

    function textRangeParts(range) {
        const parts = [];
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!node.nodeValue) {
                    return NodeFilter.FILTER_REJECT;
                }
                const parent = node.parentElement;
                if (!parent || parent.closest('button, textarea, #textPopup')) {
                    return NodeFilter.FILTER_REJECT;
                }
                try {
                    return range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
                } catch (_) {
                    return NodeFilter.FILTER_REJECT;
                }
            }
        });

        let node = walker.nextNode();
        while (node) {
            const length = node.nodeValue.length;
            let start = 0;
            let end = length;
            if (node === range.startContainer) {
                start = Math.max(0, Math.min(range.startOffset, length));
            }
            if (node === range.endContainer) {
                end = Math.max(start, Math.min(range.endOffset, length));
            }
            if (start < end) {
                parts.push({ node, start, end });
            }
            node = walker.nextNode();
        }

        return parts;
    }

    function rangeIntersectsSvgText(range) {
        return svgTextRangeParts(range).length > 0;
    }

    function svgTextRangeParts(range) {
        const parts = [];
        const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                if (!isSvgTextNode(node) || !node.nodeValue) {
                    return NodeFilter.FILTER_REJECT;
                }
                try {
                    return range.intersectsNode(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
                } catch (_) {
                    return NodeFilter.FILTER_REJECT;
                }
            }
        });

        let node = walker.nextNode();
        while (node) {
            const length = node.nodeValue.length;
            let start = 0;
            let end = length;
            if (node === range.startContainer) {
                start = Math.max(0, Math.min(range.startOffset, length));
            }
            if (node === range.endContainer) {
                end = Math.max(start, Math.min(range.endOffset, length));
            }
            if (start < end) {
                parts.push({ node, start, end });
            }
            node = walker.nextNode();
        }

        return parts;
    }

    function isWordBoundary(text, index) {
        if (index < 0 || index >= text.length) {
            return true;
        }
        return !/[A-Za-z0-9_$]/.test(text.charAt(index));
    }

    function randomHilightColor() {
        const h = 6.0 * Math.random();
        const i = Math.min(5, Math.floor(h));
        const f = h - i;
        const s = 0.32 + 0.23 * Math.random();
        const v = 0.94 + 0.06 * Math.random();
        const p = v * (1.0 - s);
        const q = v * (1.0 - s * f);
        const t = v * (1.0 - s * (1.0 - f));
        let r;
        let g;
        let b;

        switch (i) {
            case 0: r = v; g = t; b = p; break;
            case 1: r = q; g = v; b = p; break;
            case 2: r = p; g = v; b = t; break;
            case 3: r = p; g = q; b = v; break;
            case 4: r = t; g = p; b = v; break;
            default: r = v; g = p; b = q; break;
        }

        const toHex = value => Math.floor(255 * value).toString(16).padStart(2, '0');
        return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
    }

    function colorForHighlighter(colid) {
        const colors = {
            1: '#f0f583',
            2: '#fd9f9f',
            3: '#aafba2',
            4: '#a5f8f8',
            5: '#f997f9',
            6: '#ccddf7',
            7: '#e3e3e3'
        };
        return document.getElementById('hlButton' + colid)?.dataset.highlight || colors[colid] || randomHilightColor();
    }

    // BEGIN SHARED SOURCE CLIPBOARD
    // Keep the plain clipboard flavour compiler-facing. Rich HTML stays intact.
    // This selector is the same exclusion policy as getPlainText; it also
    // excludes temporary editor markers. Do not infer from contenteditable.
    function sourceRichAtomSelector() {
        return 'svg, img, picture, audio, video, canvas, object, embed, iframe, ' +
            'button, .note-button, .image-button-reveal, .spectral-attachment';
    }

    function sourceExcludedSelector() {
        return sourceRichAtomSelector() + ', .cursor, .cursor-marker, .line-number';
    }

    function stripSourceExcludedNodes(root) {
        root.querySelectorAll(sourceExcludedSelector()).forEach(node => node.remove());
    }

    function sourceExcludedAncestor(node, root) {
        let outermost = null;
        for (let current = node; current && current !== root; current = current.parentNode) {
            if (current.nodeType === Node.ELEMENT_NODE && current.matches(sourceExcludedSelector())) {
                outermost = current;
            }
        }
        return outermost;
    }

    // Remove recognized editor transients, not authored graphics or labels
    // sharing their class names inside a rich atom (or on the atom itself).
    function stripEditorTransientMarkers(root, selector = '.cursor, .cursor-marker, .line-number') {
        if (root.nodeType === Node.ELEMENT_NODE && root.matches?.(sourceRichAtomSelector())) return;
        root.querySelectorAll(selector).forEach(node => {
            if (!node.matches?.(sourceRichAtomSelector()) && !sourceExcludedAncestor(node.parentNode, root)) node.remove();
        });
    }

    function sourceClipboardTreeText(node, excluded = null) {
        let result = '';
        for (const child of node.childNodes) {
            if (excluded?.has(child)) continue;
            if (child.nodeType === Node.TEXT_NODE) {
                result += child.textContent;
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                const tag = child.tagName.toUpperCase();
                if (tag === 'BR') result += '\n';
                else if (['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag)) {
                    result += sourceClipboardTreeText(child, excluded) + '\n';
                } else if (tag === 'TR') {
                    result += sourceClipboardTreeText(child, excluded).replace(/\t+$/, '') + '\n';
                } else if (tag === 'TD' || tag === 'TH') {
                    result += sourceClipboardTreeText(child, excluded) + '\t';
                } else result += sourceClipboardTreeText(child, excluded);
            }
        }
        return result;
    }

    // Read the same projected source without cloning a large live DOM.
    // A static identity set represents exactly the descendants the old
    // clone-and-remove implementation would omit. Never mutate the source DOM.
    function sourceProjectionWithoutClone(root) {
        const omitted = root.querySelectorAll(sourceExcludedSelector());
        return sourceClipboardTreeText(root, omitted.length ? new Set(omitted) : null);
    }

    function sourceClipboardContent(range, root) {
        // A Range clone alone can orphan a selected SVG/attachment label. Use
        // the same adjusted boundaries for BOTH clipboard MIME flavours.
        const start = sourceExcludedAncestor(range.startContainer, root);
        const end = sourceExcludedAncestor(range.endContainer, root);
        if (start && start === end) return {fragment:null,plainText:''};
        const selected = range.cloneRange();
        if (start) selected.setStartAfter(start);
        if (end) selected.setEndBefore(end);
        if (selected.collapsed) return {fragment:null,plainText:''};
        const fragment = selected.cloneContents();
        stripEditorTransientMarkers(fragment);
        const sourceOnly = fragment.cloneNode(true);
        stripSourceExcludedNodes(sourceOnly);
        // A visible DOM projection, not inaccessible original on-disk bytes.
        return {fragment,plainText:sourceClipboardTreeText(sourceOnly).replace(/\r\n|\r/g, '\n')};
    }

    function sourceClipboardText(range, root) {
        return sourceClipboardContent(range, root).plainText;
    }

    // Ordinary rich clipboard HTML should display literal indentation in
    // HTML-aware apps (including email). Unlike the old NBSP/tab expansion,
    // this is presentation CSS on exact source text; pasting back into
    // Spectral must not change a single compiler-visible character.
    function styleClipboardWhitespace(container) {
        const nodes=[];
        function gather(node) {
            for(const child of Array.from(node.childNodes)) {
                if(child.nodeType===Node.TEXT_NODE) {
                    const value=child.textContent;
                    if(/^[ \t]|[ \t]$|[ \t]{2,}|[\t\r\n]/.test(value))nodes.push(child);
                } else if(child.nodeType===Node.ELEMENT_NODE &&
                    !child.matches(sourceExcludedSelector()+', script, style, textarea, select, input'))gather(child);
            }
        }
        gather(container);
        for(const node of nodes) {
            const parent=node.parentNode;if(!parent)continue;
            const span=document.createElement('span');
            // pre-wrap is the HTML rendering mechanism; mso-spacerun is a
            // presentation hint for Word/Outlook. Keep literal tabs and spaces.
            span.setAttribute('style','white-space: pre-wrap; tab-size: 4; mso-spacerun: yes;');
            const lines=node.textContent.replace(/\r\n|\r/g,'\n').split('\n');
            lines.forEach((line,i)=>{
                if(i)span.appendChild(document.createElement('br'));
                if(line)span.appendChild(document.createTextNode(line));
            });
            parent.replaceChild(span,node);
        }
    }

    function prepareSourceClipboardCopy(range, root, {presentation=false}={}) {
        const {fragment,plainText}=sourceClipboardContent(range,root);
        if(!fragment)return null;
        const container=document.createElement('div');
        container.appendChild(fragment);
        container.querySelectorAll('.note-button').forEach(button=>{
            if(button.dataset.message)button.setAttribute('data-message',button.dataset.message);
        });
        container.querySelectorAll('a[onclick]').forEach(anchor=>{
            const match=(anchor.getAttribute('onclick')||'').match(/selectText\(['"]([^'"]+)['"]\)/);
            if(match)anchor.setAttribute('data-select-id',match[1]);
            anchor.removeAttribute('onclick');
        });
        if(presentation)styleClipboardWhitespace(container);
        const html=container.innerHTML;
        const parsed=document.createElement('template');
        parsed.innerHTML=html; // inert serialization round trip, no script execution
        const proof=parsed.content.cloneNode(true);
        stripSourceExcludedNodes(proof);
        if(sourceClipboardTreeText(proof).replace(/\r\n|\r/g,'\n')!==plainText)
            throw Error('Rich clipboard source projection changed.');
        // Both ordinary presentation and exact line-yank HTML must project
        // to precisely the same code as text/plain.
        return {html,plainText};
    }

    function captureClipboardRange(root,range,{allowCollapsed=false}={}) {
        if(!range||root.isConnected===false||root.isContentEditable===false||(!allowCollapsed&&range.collapsed)||
           !root.contains(range.startContainer)||!root.contains(range.endContainer)||
           sourceExcludedAncestor(range.startContainer,root)||sourceExcludedAncestor(range.endContainer,root))return null;
        return {root,html:root.innerHTML,start:range.startContainer,end:range.endContainer,
            startOffset:range.startOffset,endOffset:range.endOffset,collapsed:range.collapsed};
    }

    function clipboardRangeCurrent(root,range,captured) {
        return !!captured&&!!range&&captured.root===root&&root.isConnected!==false&&root.isContentEditable!==false&&
            root.innerHTML===captured.html&&range.startContainer===captured.start&&range.endContainer===captured.end&&
            root.contains(range.startContainer)&&root.contains(range.endContainer)&&
            range.startOffset===captured.startOffset&&range.endOffset===captured.endOffset&&range.collapsed===captured.collapsed;
    }
    // END SHARED SOURCE CLIPBOARD

    function getPlainText() { return getPlainTextFrom(editor); }

    function getPlainTextFrom(root) {
        return cleanInvisibleChars(sourceProjectionWithoutClone(root));
    }

    function extractTextWithLineBreaks(node) {
        let text = '';

        node.childNodes.forEach(child => {
            if (child.nodeType === Node.TEXT_NODE) {
                text += child.textContent;
            } else if (child.nodeType === Node.ELEMENT_NODE) {
                const tag = child.tagName.toUpperCase();

                if (tag === 'BR') {
                    text += '\n';
                } else if (['P', 'DIV', 'LI', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag)) {
                    text += extractTextWithLineBreaks(child) + '\n';
                } else if (tag === 'TR') {
                    text += extractTextWithLineBreaks(child).replace(/\t+$/, '') + '\n';
                } else if (tag === 'TD' || tag === 'TH') {
                    text += extractTextWithLineBreaks(child) + '\t';
                } else {
                    text += extractTextWithLineBreaks(child);
                }
            }
        });

        return text;
    }

    function cleanInvisibleChars(text) {
        return text.replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
            .replace(/\r\n|\r/g, '\n')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
    }

    function cleanEditorSelectionText(text) {
        return String(text || '')
            .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, ' ')
            .replace(/\r\n|\r/g, '\n')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .replace(/^\n+|\n+$/g, '');
    }

    function textToSpectralHtml(text) {
        return escapeHtml(text)
            .replace(/\r\n/g, '<br/>')
            .replace(/\n/g, '<br/>');
    }

    function escapeHtml(text) {
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function materializeEmbeddedVideoSources(root) {
        root.querySelectorAll('video[data-spectral-video-src]').forEach(video => {
            video.setAttribute('src', normalizeVideoDataUrl(video.getAttribute('data-spectral-video-src')));
            video.removeAttribute('data-spectral-video-src');
        });
    }

    function hydrateEmbeddedVideoSources(root = document) {
        root.querySelectorAll('video[data-spectral-video-src], video[src^="data:video/"]').forEach(video => {
            const dataURL = normalizeVideoDataUrl(video.getAttribute('data-spectral-video-src') || video.getAttribute('src'));
            if (!dataURL || !dataURL.startsWith('data:video/')) {
                return;
            }
            const objectURL = URL.createObjectURL(dataUrlToBlob(dataURL));
            video.setAttribute('data-spectral-video-src', dataURL);
            video.src = objectURL;
            video.load();
        });
    }

    function normalizeVideoDataUrl(dataURL) {
        if (typeof dataURL !== 'string' || !dataURL.startsWith('data:video/')) {
            return dataURL || '';
        }
        return dataURL;
    }

    function dataUrlToBlob(dataURL) {
        const parts = String(dataURL || '').split(',');
        const mime = (parts[0].match(/:(.*?);/) || [])[1] || 'application/octet-stream';
        const binary = atob(parts[1] || '');
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
            bytes[index] = binary.charCodeAt(index);
        }
        return new Blob([bytes], { type: mime });
    }

    function base64EncodeUtf8(text) {
        return btoa(unescape(encodeURIComponent(String(text || ''))));
    }

    function base64DecodeUtf8(base64) {
        try {
            return decodeURIComponent(escape(atob(base64 || '')));
        } catch (error) {
            return '';
        }
    }

    const svgPanState = {
        enabled: false,
        active: false,
        pointerId: null,
        startX: 0,
        startY: 0,
        startScrollLeft: 0,
        startScrollTop: 0,
        startPageScrollLeft: 0,
        startPageScrollTop: 0,
        moved: false,
        button: 0,
        suppressNextMouseUp: false,
        suppressNextClick: false,
        suppressNextContextMenu: false
    };

    function editorHasInlineSvg(editor) {
        return !!(editor && editor.querySelector('svg'));
    }

    function setSvgPanMode(enabled, quiet = false) {
        const editor = document.getElementById('editor');
        svgPanState.enabled = !!enabled;
        if (editor) {
            editor.classList.toggle('svg-pan-mode', svgPanState.enabled);
            if (!svgPanState.enabled) editor.classList.remove('svg-panning');
        }
        if (quiet) return;
        if (svgPanState.enabled && !editorHasInlineSvg(editor)) {
            setStatus('SVG pan mode on. Load or insert an SVG, then drag it to pan.');
        } else {
            setStatus(svgPanState.enabled ? 'SVG pan mode on: drag SVGs to pan.' : 'SVG pan mode off: drag SVG text to select.');
        }
    }

    function handleSvgPanModeToggle(event) {
        setSvgPanMode(event.target.checked);
    }

    function getPanSvgTarget(event, editor) {
        if (!editor || svgPicker || uuidPickMode || pendingImageMap || cursorInsertMode || diffNotesPickState || (event.button !== 0 && event.button !== 2)) return null;
        if (!svgPanState.enabled) return null;
        if (event.target.closest && event.target.closest('button,input,select,textarea,a')) return null;
        const svg = event.target.closest && event.target.closest('svg');
        return svg && editor.contains(svg) ? svg : null;
    }

    function getDocumentScroller() {
        return document.scrollingElement || document.documentElement || document.body;
    }

    function elementCanScrollX(element) {
        return !!(element && element.scrollWidth > element.clientWidth);
    }

    function elementCanScrollY(element) {
        return !!(element && element.scrollHeight > element.clientHeight);
    }

    function startSvgPan(event) {
        const editor = document.getElementById('editor');
        const svg = getPanSvgTarget(event, editor);
        if (!svg) return;
        const pageScroller = getDocumentScroller();

        svgPanState.active = true;
        svgPanState.pointerId = event.pointerId;
        svgPanState.startX = event.clientX;
        svgPanState.startY = event.clientY;
        svgPanState.startScrollLeft = editor.scrollLeft;
        svgPanState.startScrollTop = editor.scrollTop;
        svgPanState.startPageScrollLeft = pageScroller ? pageScroller.scrollLeft : window.pageXOffset;
        svgPanState.startPageScrollTop = pageScroller ? pageScroller.scrollTop : window.pageYOffset;
        svgPanState.moved = false;
        svgPanState.button = event.button;
        svgPanState.suppressNextMouseUp = false;
        svgPanState.suppressNextClick = false;
        svgPanState.suppressNextContextMenu = false;
        editor.classList.add('svg-panning');

        if (event.pointerId != null && editor.setPointerCapture) {
            try { editor.setPointerCapture(event.pointerId); } catch (e) {}
        }

        const selection = window.getSelection();
        if (selection) selection.removeAllRanges();
        event.preventDefault();
        event.stopPropagation();
    }

    function moveSvgPan(event) {
        if (!svgPanState.active || event.pointerId !== svgPanState.pointerId) return;
        const editor = document.getElementById('editor');
        if (!editor) return;
        const pageScroller = getDocumentScroller();

        const dx = event.clientX - svgPanState.startX;
        const dy = event.clientY - svgPanState.startY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) svgPanState.moved = true;

        if (elementCanScrollX(editor)) {
            editor.scrollLeft = svgPanState.startScrollLeft - dx;
        } else if (pageScroller) {
            pageScroller.scrollLeft = svgPanState.startPageScrollLeft - dx;
        }

        if (elementCanScrollY(editor)) {
            editor.scrollTop = svgPanState.startScrollTop - dy;
        } else if (pageScroller) {
            pageScroller.scrollTop = svgPanState.startPageScrollTop - dy;
        }

        event.preventDefault();
        event.stopPropagation();
    }

    function endSvgPan(event) {
        if (!svgPanState.active) return;
        const editor = document.getElementById('editor');
        svgPanState.active = false;
        svgPanState.suppressNextMouseUp = svgPanState.moved;
        svgPanState.suppressNextClick = svgPanState.moved;
        svgPanState.suppressNextContextMenu = svgPanState.moved && svgPanState.button === 2;
        if (editor) {
            editor.classList.remove('svg-panning');
            if (event && event.pointerId != null && editor.releasePointerCapture) {
                try { editor.releasePointerCapture(event.pointerId); } catch (e) {}
            }
        }
        if (event) {
            event.preventDefault();
            event.stopPropagation();
        }
    }

    function suppressSvgPanClick(event) {
        if (!svgPanState.suppressNextClick) return;
        svgPanState.suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
    }

    function suppressSvgPanContextMenu(event) {
        if (!svgPanState.suppressNextContextMenu) return;
        svgPanState.suppressNextContextMenu = false;
        event.preventDefault();
        event.stopPropagation();
    }

    function installSvgPanMode(editor) {
        const toggle = document.getElementById('svgPanMode');
        if (toggle) {
            toggle.addEventListener('change', handleSvgPanModeToggle);
            setSvgPanMode(toggle.checked, true);
        }
        editor.addEventListener('pointerdown', startSvgPan, true);
        editor.addEventListener('pointermove', moveSvgPan, true);
        editor.addEventListener('pointerup', endSvgPan, true);
        editor.addEventListener('pointercancel', endSvgPan, true);
        editor.addEventListener('click', suppressSvgPanClick, true);
        editor.addEventListener('contextmenu', suppressSvgPanContextMenu, true);
    }
    installSvgPanMode(editor);

    window.Spectral = {
        version: 1,
        editor,
        registerCommand: registerPluginCommand,
        runCommand: runPluginCommand,
        commandNames: () => Array.from(pluginCommands.keys()),
        addToolbarButton: addPluginToolbarButton,
        setStatus,
        scheduleSend,
        hydrateEditorControls,
        getEditorSelectionText,
        getEditorSelectionHtml,
        insertTextAtIndex,
        insertHtml,
        insertHtmlString,
        insertTextFromFile,
        getHtml,
        getText,
        getIndexedText,
        getHtmlElement,
        listHtmlElements,
        setHtmlElement,
        removeHtmlElement,
        getDocumentInfo,
        save: saveDocument,
        saveDocument,
        saveSnapshot,
        insertText,
        inserText,
        getIndex,
        getCurrentIndex: currentCaretIndex,
        insertSvg,
        insertSvgCode,
        insertSvgFile,
        insertAudioRecording,
        readFileContent,
        renderPlantUmlSvg,
        beginDeferredSvgInsertion,
        completeDeferredSvgInsertion,
        cancelDeferredSvgInsertion:cancelDeferredEditorAction,
        startCmdServer: port => requestCmdServerControl('start', port),
        stopCmdServer: port => requestCmdServerControl('stop', port),
        moveSvg,
        svgrotate,
        svgscale,
        createNote,
        addCursorAtIndex,
        selectRangeByIndex,
        block_color,
        nested_block_color,
        diffnotes,
        diffhl,
        wordbridge,
        exportEditorToLatex,
        exportGeminiToLatex,
        geminitolatex,
        commands,
        resetCommandBaseline,
        snippetToGetGithubDiffContent,
        quickfixGitHubDiff,
        fixGitHubDiffLayout,
        exportEditorToMarkdown,
        editNearestImageAnnotation,
        searchnotes,
        setDiffContext,
        clearDiffContext,
        clearAllHighlight,
        clearFormattingInSelection,
        sanitizeHtml,
        normalizeEditorDom,
        delete_empty_lines,
        deleteEmptyLines,
        yankLinesFromCaret,
        deleteYankLinesFromCaret,
        yankPasteCurrentLine,
        pasteClipboardAfterCurrentLine,
        hl,
        sub,
        substitute,
        fsub,
        filteredSubstitute,
        renderMarkdown,
        copyMarkdownToClipboard,
        copySelectionOuterHtmlToClipboard,
        hideCmd,
        placeCursorAtEnd,
        scrollToBottom,
        scrollToTop,
        cmdhelp,
        showTextPopup,
        showInputDialog,
        processStringInput,
        processTextInput,
        processMultipleStringInputs,
        getPlainText: getPlainTextForIndexing,
        getEditorHtml: () => editor.innerHTML,
        setEditorHtml: html => {
            editor.innerHTML = String(html || '');
            hydrateEditorControls(editor);
            scheduleSend();
        },
        api: {
            get savedEditorRange() {
                return savedEditorRange;
            },
            set savedEditorRange(range) {
                savedEditorRange = range;
            },
            get cursors() {
                return cursors;
            }
        }
    };
    if(openingPerf&&openingRefreshGeneration===richRefreshGeneration){
        openingPerf.mark('mainHandlersReady');
        try{vscode.postMessage({type:'openingPerformanceResult',generation:openingRefreshGeneration,stages:openingPerf.report()});}catch{/* diagnostics cannot affect editing */}
    }
})();

(() => {
    const chooser = document.getElementById('fontChooser');
    const browse = document.getElementById('browse-fonts');
    const editor = document.getElementById('editor');
    const picker = document.createElement('dialog');
    picker.id = 'font-picker';
    picker.setAttribute('aria-labelledby', 'font-picker-heading');
    picker.innerHTML = [
        '<h2 id="font-picker-heading">Choose a font</h2>',
        '<label for="font-search">Search or enter a font family</label>',
        '<input id="font-search" type="text" autocomplete="off" autofocus>',
        '<div class="font-list" role="group" aria-label="Font previews"></div>',
        '<div class="font-actions">',
        '<button type="button" class="use-font">Use typed name</button>',
        '<button type="button" class="load-fonts">Show installed fonts</button>',
        '<button type="button" class="cancel-font">Cancel</button></div>',
        '<p role="status"></p>'
    ].join('');
    document.body.appendChild(picker);

    const search = picker.querySelector('input');
    const list = picker.querySelector('.font-list');
    const load = picker.querySelector('.load-fonts');
    const status = picker.querySelector('[role="status"]');
    const families = new Set(Array.from(chooser.options).slice(1).map(option => option.value));
    let savedRange = null;

    function chooseFont(name) {
        if (!name) {
            search.focus();
            return;
        }
        const existing = Array.from(chooser.options).find(option => option.value === name);
        if (!existing) {
            chooser.add(new Option(name, name));
        }
        families.add(name);
        chooser.value = name;
        picker.close();
        if (savedRange && editor.contains(savedRange.commonAncestorContainer)) {
            editor.focus();
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(savedRange);
        }
        chooser.dispatchEvent(new Event('change', { bubbles: true }));
    }

    function renderFonts() {
        const query = search.value.trim().toLocaleLowerCase();
        const previews = document.createDocumentFragment();
        const matches = Array.from(families)
            .filter(name => name.toLocaleLowerCase().includes(query))
            .sort((first, second) => first.localeCompare(second));
        for (const name of matches) {
            const option = document.createElement('button');
            option.type = 'button';
            option.textContent = name;
            const sample = document.createElement('span');
            sample.className = 'font-sample';
            sample.setAttribute('aria-hidden', 'true');
            sample.textContent = 'Aa 0O 1l';
            sample.style.fontFamily = '"' + CSS.escape(name) + '", sans-serif';
            option.appendChild(sample);
            option.addEventListener('click', () => chooseFont(name));
            previews.appendChild(option);
        }
        list.replaceChildren(previews);
    }

    browse.addEventListener('mousedown', event => event.preventDefault());
    browse.addEventListener('click', () => {
        const selection = window.getSelection();
        const range = selection.rangeCount ? selection.getRangeAt(0) : null;
        savedRange = range && editor.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
        search.value = '';
        status.textContent = '';
        renderFonts();
        picker.showModal();
    });
    search.addEventListener('input', renderFonts);
    picker.addEventListener('keydown', event => {
        event.stopPropagation();
        if (event.target === search && event.key === 'Enter') {
            event.preventDefault();
            chooseFont(search.value.trim());
        }
    });
    picker.querySelector('.use-font').addEventListener('click', () => chooseFont(search.value.trim()));
    picker.querySelector('.cancel-font').addEventListener('click', () => picker.close());
    load.addEventListener('click', async () => {
        if (typeof window.queryLocalFonts !== 'function') {
            status.textContent = 'Installed-font browsing is unavailable here. Enter a font family by name.';
            return;
        }
        load.disabled = true;
        try {
            const localFonts = await window.queryLocalFonts();
            for (const font of localFonts) {
                if (font.family) families.add(font.family);
            }
            renderFonts();
            status.textContent = 'Installed font families added.';
        } catch {
            status.textContent = 'Installed-font access was unavailable. Enter a font family by name.';
        } finally {
            load.disabled = false;
        }
    });
})();
