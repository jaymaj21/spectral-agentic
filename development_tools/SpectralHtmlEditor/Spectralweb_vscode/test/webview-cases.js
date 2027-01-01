(async () => {
    const output = document.createElement('output');
    output.id = 'test-result';
    document.body.appendChild(output);
    const checks = [];
    const check = (ok, name) => { if (!ok) throw Error(name); checks.push(name); };
    const tick = (ms = 0) => new Promise(resolve => setTimeout(resolve, ms));
    const key = (target, key, options) => target.dispatchEvent(new KeyboardEvent('keydown',
        { key, bubbles: true, cancelable: true, ...options }));
    const $ = id => document.getElementById(id);
    try {
        check(window.Spectral && !testErrors.length, 'webview startup: ' + testErrors.join(', '));
        const api = window.Spectral;
        const editor = api.editor;
        const toolbar = $('top_toolbars');
        check(getComputedStyle(editor).backgroundColor === 'rgb(227, 227, 227)'
            && getComputedStyle(editor).fontFamily.startsWith('Consolas')
            && getComputedStyle(editor).fontSize === '16px'
            && $('editorBgColor').value === '#e3e3e3', 'Editor starts with the gray background and Normal Consolas');
        check(getComputedStyle(toolbar).display === 'none', 'toolbar hidden on load');
        key(editor, 'b', { ctrlKey: true });
        check(getComputedStyle(toolbar).display !== 'none', 'Ctrl+B opens toolbar');
        const chrome = [document.body, toolbar.querySelector('.toolbar'), $('set-default-font'),
            toolbar.querySelector('.toolbar-menu-panel'), $('statusText'), $('hlButton7')];
        check(chrome.every(node => getComputedStyle(node).backgroundColor === 'rgb(227, 227, 227)'),
            'Editor chrome uses the same gray as the editor');
        editor.querySelector('.note-button').click();
        check($('popupTextarea').value === 'note', 'reopened companion note');
        check(getComputedStyle($('popupTextarea')).fontFamily === getComputedStyle(editor).fontFamily,
            'Note and output popup uses the default editor font');
        let spoken = [], cancelled = 0;
        Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
            speak: utterance => spoken.push(utterance), cancel: () => { cancelled++; }
        } });
        window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
        const readButton = $('popupTextarea-read-aloud');
        readButton.click();
        check(spoken.at(-1).text === 'note' && readButton.getAttribute('aria-pressed') === 'true', 'Note popup reads its contents aloud');
        readButton.click();
        check(cancelled === 2 && readButton.getAttribute('aria-pressed') === 'false', 'Popup read-aloud button stops speech');
        $('popupTextarea').value = 'Unsaved note edit';
        readButton.click();
        check(spoken.at(-1).text === 'Unsaved note edit', 'Popup reads current unsaved text');
        const oldUtterance = spoken.at(-1);
        oldUtterance.onend();
        check(readButton.getAttribute('aria-pressed') === 'false', 'Popup speech completion resets the button');
        readButton.click();
        $('textPopup').querySelector('.text-popup-actions button:last-child').click();
        check(readButton.getAttribute('aria-pressed') === 'false' && cancelled === 5, 'Closing the note stops speech');
        check(editor.querySelector('.note-button').getAttribute('data-message') === 'bm90ZQ==', 'Read-aloud does not alter saved note content');
        editor.focus();
        getSelection().setBaseAndExtent(editor.firstChild, 0, editor.firstChild, 3);
        check(key(editor, '}') && getSelection().toString() === 'one',
            'Closing brace allows native replacement of selected text');
        const command = async expression => {
            $('js-command').click();
            await tick(20);
            const input = $('jsCommandInput');
            input.value = expression;
            key(input, 'Enter');
            await tick();
            if ($('status').textContent.includes('JS Cmd error:')) throw Error($('status').textContent);
        };
        api.setEditorHtml('alpha<svg xmlns="http://www.w3.org/2000/svg"><defs><text>alpha</text></defs>'
            + '<text fill="navy">alpha alpha al<tspan>pha</tspan><title>alpha</title></text>'
            + '<text>al</text><text>pha</text><desc>alpha</desc></svg><span class="spectral-attachment">alpha</span>');
        const svgSearchBefore=api.getText(),svgSearchLabel=editor.querySelector('svg > text');
        const svgOpaque=[...editor.querySelectorAll('defs,title,desc,.spectral-attachment')].map(node=>[node,node.outerHTML]);
        api.hl('alpha',1);
        check(api.getText()===svgSearchBefore && svgSearchLabel.querySelectorAll('tspan[data-spectral-svg-hl]').length===4
            && svgSearchLabel.textContent==='alpha alpha alphaalpha'
            && svgOpaque.every(([node,html])=>node.outerHTML===html),
            'Regex search highlights every repeated and split SVG label match without changing code or opaque metadata');
        api.setEditorHtml('<span id="diagram-pair" contenteditable="false" style="display:flex;flex-wrap:wrap;width:600px;gap:12px">'
            + '<span style="display:block;flex:1 1 240px;min-width:0"><svg xmlns="http://www.w3.org/2000/svg"'
            + ' viewBox="0 0 528 354" width="528" height="354" style="display:block;width:100%;max-width:100%;height:auto">'
            + '<text x="20" y="35">sample</text></svg></span>'
            + '<span style="display:block;flex:1 1 240px;min-width:0"><svg xmlns="http://www.w3.org/2000/svg"'
            + ' viewBox="0 0 528 354" width="528" height="354" style="display:block;width:100%;max-width:100%;height:auto">'
            + '<text x="20" y="35">sample</text></svg></span></span>');
        const pair = $('diagram-pair');
        const diagrams = [...pair.querySelectorAll('svg')];
        const initialWidth = diagrams.map(svg => svg.getBoundingClientRect().width);
        const initialGeometry = diagrams.map(svg => [svg.getAttribute('viewBox'), svg.getAttribute('width'), svg.getAttribute('style')]);
        getSelection().selectAllChildren(diagrams[0].querySelector('text'));
        diagrams[0].querySelector('text').dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
        check(pair.children.length === 2 && initialWidth.every((width, index) =>
            Math.abs(diagrams[index].getBoundingClientRect().width - width) < 1)
            && diagrams.every((svg, index) => JSON.stringify([svg.getAttribute('viewBox'), svg.getAttribute('width'), svg.getAttribute('style')])
                === JSON.stringify(initialGeometry[index])),
            'SVG double-click highlighting preserves the two-column layout and display size');
        check(diagrams.every(svg => svg.querySelector('tspan[data-spectral-svg-hl]')), 'SVG text still highlights');
        const editedLabel = diagrams[0].querySelector('text');
        const editedSpan = editedLabel.querySelector('tspan');
        const labelBefore = editedLabel.outerHTML;
        const altClick = node => node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, altKey: true }));
        altClick(editedSpan);
        let dialog = $('input-popup-modal');
        check(dialog?.querySelector('input')?.value === 'sample', 'Alt-click edits SVG text inside a noneditable diagram wrapper');
        dialog.querySelector('input').value = 'cancelled';
        dialog.querySelector('button[type="button"]').click();
        check(editedLabel.outerHTML === labelBefore, 'Cancel preserves the SVG label');
        altClick(editedSpan);
        dialog = $('input-popup-modal');
        dialog.querySelector('input').value = 'updated <label>';
        dialog.querySelector('button[type="submit"]').click();
        check(editedSpan.textContent === 'updated <label>' && editedLabel.querySelector('tspan') === editedSpan
            && editedSpan.hasAttribute('data-spectral-svg-hl') && initialWidth.every((width, i) => Math.abs(diagrams[i].getBoundingClientRect().width - width) < 1),
            'SVG label edit preserves highlights, SVG markup and display size');
        key(editor, 's', { ctrlKey: true });
        const svgEditSave = messages.filter(message => message.type === 'saveAll').at(-1);
        check(svgEditSave.editorHtml.includes('updated &lt;label&gt;') && !svgEditSave.plainText.includes('updated'), 'Edited SVG text is saved only in the rich layer');
        await command('undo()');
        check(editor.querySelector('svg text').outerHTML === labelBefore, 'SVG text editing supports undo');
        const svgLinkFixture = '<p id="code-target">source code</p>'
            + '<svg xmlns="http://www.w3.org/2000/svg" width="360" height="85">'
            + '<text x="8" y="20">before <tspan fill="red">link</tspan> label after</text>'
            + '<text x="8" y="40">pre <tspan font-weight="bold">SVG</tspan> target post</text>'
            + '<text x="8" y="60">website</text></svg><p>jump to svg</p>';
        api.setEditorHtml(svgLinkFixture);
        const selectLinkText = (start, startOffset, end, endOffset) => {
            const range = document.createRange();
            range.setStart(start, startOffset);
            range.setEnd(end, endOffset);
            getSelection().removeAllRanges();
            getSelection().addRange(range);
            editor.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
        };
        selectLinkText(editor.querySelector('#code-target').firstChild, 0, editor.querySelector('#code-target').firstChild, 11);
        $('set-target').click();
        let labels = editor.querySelectorAll('svg text');
        selectLinkText(labels[0].querySelector('tspan').firstChild, 0, labels[0].lastChild, 6);
        $('link-target').click();
        let links = labels[0].querySelectorAll('a[data-select-id]');
        check(links.length === 2 && [...links].every(anchor => anchor.namespaceURI === 'http://www.w3.org/2000/svg')
            && [...links].map(anchor => anchor.textContent).join('') === 'link label'
            && labels[0].textContent === 'before link label after' && labels[0].querySelector('tspan').getAttribute('fill') === 'red',
            'SVG internal link spans preserve neighboring text and formatting');
        links[1].dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        check(getSelection().toString() === 'source code', 'Clicking SVG text follows a code target');

        selectLinkText(labels[1].querySelector('tspan').firstChild, 0, labels[1].lastChild, 7);
        $('set-target').click();
        const targetParts = labels[1].querySelectorAll('tspan[data-spectral-link-target]');
        check(targetParts.length === 2 && targetParts[0].id && !targetParts[1].id, 'SVG target has one ID across styled fragments');
        const codeLink = editor.querySelector('p:last-child').firstChild;
        selectLinkText(codeLink, 0, codeLink, codeLink.length);
        $('link-target').click();
        editor.querySelector('p:last-child a').click();
        check(getSelection().toString() === 'SVG target', 'Code hyperlink selects the entire SVG target');
        const website = labels[2].firstChild;
        selectLinkText(website, 0, website, website.length);
        await command('xlink("https://example.com/")');
        check(labels[2].querySelector('a')?.getAttribute('href') === 'https://example.com/'
            && labels[2].querySelector('a')?.getAttribute('target') === '_blank', 'SVG external hyperlinks use SVG anchors');
        const reopenedSvgLinks = api.getEditorHtml();
        api.setEditorHtml(reopenedSvgLinks);
        editor.querySelector('svg a[data-select-id]').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        check(getSelection().toString() === 'source code', 'SVG hyperlinks remain clickable after reload');
        editor.querySelector('p:last-child a').click();
        check(getSelection().toString() === 'SVG target', 'SVG target grouping survives reload');
        key(editor, 's', { ctrlKey: true });
        const linkedSave = messages.filter(message => message.type === 'saveAll').at(-1);
        check(linkedSave?.plainText === 'source code\njump to svg' && linkedSave.editorHtml.includes('data-spectral-link-target'),
            'SVG hyperlink text stays in the rich layer');
        api.setEditorHtml('<span class="highlight1">let </span>'
            + '<span style="background-color:rgb(240,160,80)">x = 1;</span>'
            + '<svg xmlns="http://www.w3.org/2000/svg"><text><tspan data-spectral-svg-hl="1" stroke="#ffaabb">label</tspan></text></svg>'
            + '<img alt="photo">');
        $('browse-fonts').click();
        const fontPicker = $('font-picker');
        const fontSearch = $('font-search');
        window.queryLocalFonts = async () => [{ family: 'Spectral Test Mono' }, { family: 'Spectral Test Mono' }];
        fontPicker.querySelector('.load-fonts').click();
        await tick();
        fontSearch.value = 'spectral test';
        fontSearch.dispatchEvent(new Event('input'));
        const previews = fontPicker.querySelectorAll('.font-list button');
        check(fontPicker.open && previews.length === 1 && previews[0].textContent.includes('Spectral Test Mono'),
            'Fonts picker loads unique installed families and filters live previews');
        previews[0].click();
        check(!fontPicker.open && $('fontChooser').value === 'Spectral Test Mono',
            'Fonts picker selects a locally listed family in the toolbar');
        $('fontChooser').value = 'No Selection';
        delete window.queryLocalFonts;
        const fontChooser = $('fontChooser');
        const sizeChooser = $('sizeChooser');
        const fontButton = $('set-default-font');
        const initialSize = getComputedStyle(editor).fontSize;
        const fontTestMarkup = editor.innerHTML;
        fontChooser.value = 'Verdana';
        fontButton.click();
        check(getComputedStyle(editor.firstElementChild).fontFamily === 'Verdana'
            && getComputedStyle(editor).fontSize === initialSize, 'DF applies the selected font to unstyled text');
        fontChooser.value = 'No Selection';
        sizeChooser.value = '5';
        fontButton.click();
        check(editor.style.fontSize === 'x-large' && getComputedStyle(editor).fontFamily === 'Verdana'
            && editor.innerHTML === fontTestMarkup, 'DF applies size independently and preserves rich markup');
        sizeChooser.value = '0';
        editor.style.removeProperty('font-family');
        editor.style.removeProperty('font-size');
        const darkToggle = $('toggle-dark-mode');
        const lightMarkup = api.getEditorHtml();
        const customSwatch = $('hlButton1');
        customSwatch.style.backgroundColor = '#f0a050';
        const rootFilter = () => getComputedStyle(document.documentElement).filter;
        darkToggle.click();
        check(darkToggle.getAttribute('aria-pressed') === 'true' && rootFilter() === 'invert(1)'
            && getComputedStyle(document.documentElement).backgroundColor === 'rgb(227, 227, 227)',
            'Dark mode inverts the view including CSS, custom and SVG highlights');
        check(getComputedStyle(editor.querySelector('img')).filter === 'invert(1)'
            && getComputedStyle(editor.querySelector('svg')).filter === 'none',
            'Dark mode preserves raster colors and inverts editable SVGs with the view');
        key(editor, 's', { ctrlKey: true });
        const darkSave = messages.filter(message => message.type === 'saveAll').at(-1);
        check(darkSave?.editorHtml === lightMarkup && darkSave.plainText === 'let x = 1;',
            'Dark mode keeps saved HTML colors and compiler source intact');
        await command('darken(false)');
        check(darkToggle.getAttribute('aria-pressed') === 'false' && rootFilter() === 'none'
            && customSwatch.style.backgroundColor === 'rgb(240, 160, 80)',
            'JS Cmd disables dark mode and restores display of custom swatches');
        customSwatch.style.removeProperty('background-color');

        api.setEditorHtml('toolbar');
        editor.focus();
        getSelection().collapse(editor.firstChild, 0);
        const boldButton = $('boldButton');
        boldButton.click();
        customSwatch.click();
        for (const button of [boldButton, customSwatch]) {
            check(button.getAttribute('aria-pressed') === 'true'
                && getComputedStyle(button).boxShadow.includes('rgb(255, 128, 0)'), 'Active tool shows a thin orange border');
        }
        darkToggle.click();
        check(getComputedStyle(customSwatch).boxShadow.includes('rgb(0, 127, 255)'),
            'Dark mode compensates for inversion of the orange indicator');
        darkToggle.click();
        $('removeBoldButton').click();
        customSwatch.click();
        check([boldButton, customSwatch].every(button => button.getAttribute('aria-pressed') === 'false'),
            'Deactivating a tool removes its orange border');
        api.setEditorHtml('one two three four five');
        editor.focus();
        getSelection().selectAllChildren(editor);
        await command('reflow(6)');
        check(editor.textContent.includes('\n') && editor.textContent.endsWith('five'), 'selected JS Cmd reflow');
        const slash = String.fromCharCode(92);
        const quoteCases = [
            { delimiter: '"', inside: 'a' + slash + '"b' + slash.repeat(2) },
            { delimiter: "'", inside: 'a' + slash.repeat(3) + "'b" + slash.repeat(2) }
        ];
        for (const { delimiter, inside } of quoteCases) {
            for (const fromRight of [false, true]) {
                editor.replaceChildren(
                    document.createTextNode('prefix '),
                    document.createElement('b'),
                    document.createTextNode(inside),
                    document.createElement('i'),
                    document.createTextNode(' suffix')
                );
                editor.children[0].textContent = delimiter;
                editor.children[1].textContent = delimiter;
                const quoteNode = editor.children[fromRight ? 1 : 0].firstChild;
                editor.focus();
                getSelection().collapse(quoteNode, fromRight ? 1 : 0);
                key(editor, 'm', { ctrlKey: true, altKey: true });
                check(getSelection().toString() === inside
                    && Array.from(editor.querySelectorAll('.highlight')).map(span => span.textContent).join('') === delimiter.repeat(2),
                    'Ctrl+Alt+M matches ' + delimiter + ' from ' + (fromRight ? 'the right' : 'the left') + ' across formatted nodes');
            }
        }
        editor.textContent = slash + '"unclosed';
        getSelection().collapse(editor.firstChild, 1);
        key(editor, 'm', { ctrlKey: true, altKey: true });
        check(!editor.querySelector('.highlight') && getSelection().isCollapsed, 'Escaped quote at the caret is ignored');
        editor.textContent = '(a(b)c)';
        getSelection().collapse(editor.firstChild, 0);
        key(editor, 'm', { ctrlKey: true, altKey: true });
        check(getSelection().toString() === 'a(b)c', 'Ctrl+Alt+M still matches nested brackets');
        const enclosureMarkup = '{<b>{</b>done} <i>{</i>here}}';
        api.setEditorHtml(enclosureMarkup);
        editor.focus();
        getSelection().collapse(editor.querySelector('i').nextSibling, 4);
        const enclosureOffset = () => {
            const before = document.createRange();
            before.selectNodeContents(editor);
            const caret = getSelection();
            before.setEnd(caret.anchorNode, caret.anchorOffset);
            return before.toString().length;
        };
        for (const expected of [8, 0, 0]) {
            key(editor, 'b', { ctrlKey: true, altKey: true });
            check(getSelection().isCollapsed && enclosureOffset() === expected
                && getComputedStyle(toolbar).display !== 'none', 'Ctrl+Alt+B navigates outward without toggling the toolbar');
        }
        check(editor.querySelectorAll('.highlight').length === 2
            && editor.querySelector('i .highlight')?.textContent === '{',
            'Ctrl+Alt+B marks opening braces and skips completed siblings');
        api.setEditorHtml('first<br>second<br>third');
        api.selectRangeByIndex('2.0','2.3');
        check(getSelection().toString()==='sec'&&api.getPlainText()==='first\nsecond\nthird',
            'Local indexed range keeps exact line-start and character endpoints');
        api.setEditorHtml('left<span class="line-number">hidden</span><svg class="cursor-marker" xmlns="http://www.w3.org/2000/svg"><text class="cursor">diagram</text></svg>right');
        const indexRichMarkup=editor.innerHTML;
        check(api.getPlainText()==='leftdiagramright'&&editor.innerHTML===indexRichMarkup,
            'Clone-free local indexing preserves authored rich marker classes and live DOM');
        api.setEditorHtml('al<b>pha</b> and beta');
        api.hl('alpha', 1);
        check(editor.querySelectorAll('.highlight1').length === 2 && editor.textContent === 'alpha and beta',
            'regex across a bold boundary');
        // Large native WebView smoke: persistent highlights and exact source,
        // no forced full DOM cleanup; all result pages remain navigable.
        api.setEditorHtml('if alpha if');
        const shortBefore=editor.innerHTML,shortNode=editor.firstChild;
        getSelection().setBaseAndExtent(shortNode,0,shortNode,2);
        editor.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
        check(editor.innerHTML===shortBefore,'short double-click does not mutate the rich document');
        api.setEditorHtml(Array(4200).fill('alpha beta').join('<br>'));
        const bulkBefore=api.getText();
        const firstBulk=editor.firstChild;
        getSelection().setBaseAndExtent(firstBulk,0,firstBulk,5);
        editor.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
        check(api.getText()===bulkBefore &&
            [...editor.querySelectorAll('span')].filter(x=>x.textContent==='alpha').length===4200,
            'large double-click keeps all persistent highlights and exact source');
        const resultOption=$('showSearchResults'),previousResults=resultOption.checked;
        resultOption.checked=true;
        api.hl('beta',1);
        check(api.getText()===bulkBefore && editor.querySelectorAll('.highlight1').length===4200 &&
            document.querySelectorAll('#searchResultsList .search-result-row').length===200,
            'large regex highlights all matches but renders only the first results page');
        let pager=document.querySelector('.search-result-pager');
        pager.querySelectorAll('button')[1].click();
        pager=document.querySelector('.search-result-pager');
        check(pager.textContent.includes('201–400 of 4200'),'large result page navigation');
        document.querySelector('#searchResultsList .search-result-row').click();
        check(getSelection().toString()==='beta','large result lazy selection is exact');
        document.querySelector('.search-results-header button').click();
        // Dense short explicit search: no persistent material mutation and
        // no more than 200 exact temporary navigation rows.
        api.setEditorHtml('a '.repeat(16001));
        const denseBefore=editor.innerHTML,denseNode=editor.firstChild;
        api.hl('a',1);
        const denseRows=document.querySelectorAll('#searchResultsList .search-result-row');
        check(editor.innerHTML===denseBefore&&editor.firstChild===denseNode&&denseRows.length===200&&
            document.querySelector('.search-results-header strong').textContent.includes('temporary preview'),
            'dense explicit search previews without persistent colouring');
        denseRows[0].click();check(getSelection().toString()==='a','dense preview selects exact native match');
        const densePager=document.querySelector('#searchResultsList .search-result-pager');
        [...densePager.querySelectorAll('button')].find(button=>button.textContent==='Last').click();
        const finalDense=document.querySelectorAll('#searchResultsList .search-result-row');
        check(finalDense.length===1&&document.querySelector('#searchResultsList .search-result-pager').textContent.includes('16001–16001 of 16001'),'dense literal index reaches final bounded page');
        finalDense[0].click();
        check(getSelection().toString()==='a'&&getSelection().anchorOffset===32000&&editor.innerHTML===denseBefore,'final temporary native selection exact and no colour');
        const previousRange=getSelection().getRangeAt(0).cloneRange();
        denseNode.data='b'+denseNode.data.slice(1);
        denseRows[1].click();
        check(getSelection().anchorNode===previousRange.startContainer&&getSelection().anchorOffset===previousRange.startOffset,
            'stale dense preview refuses after code changes');
        document.querySelector('.search-results-header button').click();
        resultOption.checked=previousResults;
        api.setEditorHtml('<b><span class="highlight1">abcdef</span></b>');
        const middle = editor.querySelector('span').firstChild;
        getSelection().setBaseAndExtent(middle, 2, middle, 4);
        api.clearFormattingInSelection();
        check(editor.textContent === 'abcdef' && Array.from(editor.childNodes).some(n => n.nodeType === 3 && n.textContent === 'cd')
            && editor.querySelectorAll('b').length === 2, 'partial clear preserves formatted neighbors');
        await command('undo()');
        check(editor.querySelector('b .highlight1')?.textContent === 'abcdef', 'formatting snapshot undo');
        api.setEditorHtml('<ul><li>A<ol><li>B</li></ol></li></ul><math><semantics><annotation encoding="application/x-tex">x^2</annotation></semantics></math>');
        check(api.exportEditorToMarkdown().includes('- A\n  1. B') && api.exportEditorToMarkdown().includes('$x^2$'), 'nested list and math export');
        api.setEditorHtml('beforeafter');
        getSelection().collapse(editor.firstChild, 6);
        const sendToWebview = data => window.dispatchEvent(new MessageEvent('message', { data }));
        const svgPath = 'C:/diagrams/sample diagram.svg';
        for (const ok of [false, true]) {
            const requestId = 'insert-svg-' + ok;
            sendToWebview({ type: 'cmdServerCommand', requestId,
                command: 'insertSvg(' + JSON.stringify(svgPath) + ')' });
            const request = messages.at(-1);
            check(request.type === 'readSvgFile' && request.filename === svgPath,
                'TCP insertSvg forwards the supplied path');
            sendToWebview({ type: 'svgFileReadResult', requestId: request.requestId, ok,
                error: 'SVG file missing', text: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
            await tick();
            const result = messages.find(message => message.type === 'cmdServerEvalResult'
                && message.requestId === requestId);
            check(result?.ok === ok && (ok ? result.result.includes(svgPath) : result.error === 'SVG file missing'),
                'TCP insertSvg reports ' + (ok ? 'success' : 'file read failure'));
        }
        const insertedSvg = editor.querySelector('svg');
        check(insertedSvg?.previousSibling?.textContent === 'before'
            && insertedSvg.nextSibling?.textContent === 'after', 'TCP insertSvg inserts at the caret');
        api.setEditorHtml('before<b>after</b>');
        getSelection().collapse(editor.firstChild, 0);
        sendToWebview({ type: 'cmdServerCommand', requestId: 'append-svg',
            command: 'placeCursorAtEnd(); insertSvg(' + JSON.stringify(svgPath) + ')' });
        const appendRequest = messages.at(-1);
        check(appendRequest.type === 'readSvgFile', 'TCP places caret at end before reading SVG');
        sendToWebview({ type: 'svgFileReadResult', requestId: appendRequest.requestId, ok: true,
            text: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
        await tick();
        check(editor.lastChild?.localName === 'svg' && editor.lastChild.previousSibling?.localName === 'b',
            'TCP placeCursorAtEnd appends SVG after the final element');
        api.setEditorHtml('first<br>beforeafter');
        getSelection().collapse(editor.firstChild, 0);
        sendToWebview({ type: 'cmdServerCommand', requestId: 'indexed-svg',
            command: 'insertSvg("2.6", ' + JSON.stringify(svgPath) + ')' });
        const indexedRequest = messages.at(-1);
        check(indexedRequest.type === 'readSvgFile' && indexedRequest.filename === svgPath,
            'TCP indexed insertSvg forwards the supplied filename');
        sendToWebview({ type: 'svgFileReadResult', requestId: indexedRequest.requestId, ok: true,
            text: '<svg xmlns="http://www.w3.org/2000/svg"/>' });
        await tick();
        const indexedSvg = editor.querySelector('svg');
        check(indexedSvg?.previousSibling?.textContent === 'before'
            && indexedSvg.nextSibling?.textContent === 'after', 'TCP indexed insertSvg uses the index instead of the caret');
        sendToWebview({ type: 'cmdServerCommand', requestId: 'invalid-svg-index',
            command: 'insertSvg("invalid", ' + JSON.stringify(svgPath) + ')' });
        await tick();
        check(messages.some(message => message.requestId === 'invalid-svg-index' && message.ok === false
            && message.error.includes('Invalid index')), 'TCP indexed insertSvg reports an invalid index');
        api.setEditorHtml('abcdef');
        const svg = api.insertSvgCode('1.1', '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 30 20"><rect width="30" height="20"/></svg>');
        check(svg?.getBBox().width === 30, 'SVG insertion and geometry');
        check(api.moveSvg('1.5') === svg && editor.querySelectorAll('svg').length === 1, 'SVG move');
        const beforeTransform = api.getEditorHtml();
        await command('svgrotate(90)');
        const group = svg.querySelector('[data-spectral-svg-transform-root]');
        check(group && svg.viewBox.baseVal.height > svg.viewBox.baseVal.width, 'rotation refits viewBox');
        const height = svg.viewBox.baseVal.height;
        await command('svgscale(2)');
        check(svg.viewBox.baseVal.height > height * 1.7 && svg.querySelectorAll('rect').length === 1, 'scale composes with rotation');
        await command('undo');
        await command('undo');
        check(api.getEditorHtml() === beforeTransform, 'SVG snapshot undo restores original markup');
        const live = editor.querySelector('svg');
        const clickAt = (el, x, y) => el.dispatchEvent(new MouseEvent('click', {
            bubbles: true, cancelable: true, clientX: x, clientY: y
        }));
        const r = live.querySelector('rect').getBoundingClientRect();
        await command('svgtext("sample")');
        clickAt(live, r.left + 3, r.top + 5);
        check(live.querySelector('text')?.textContent === 'sample', 'place SVG label');
        await command('delete_svg_text()');
        key(editor, 'Escape');
        check(live.querySelector('text')?.textContent === 'sample' && editor.style.cursor !== 'crosshair', 'cancel SVG picker');
        await command('delete_svg_text()');
        clickAt(live.querySelector('text'), r.left + 3, r.top + 5);
        check(!live.querySelector('text'), 'delete SVG label');
        await command('delgraphics_included()');
        const bounds = live.querySelector('rect').getBoundingClientRect();
        clickAt(live, Math.floor(bounds.left)-1, Math.floor(bounds.top)-1);
        clickAt(live, Math.ceil(bounds.right)+1, Math.ceil(bounds.bottom)+1);
        check(!live.querySelector('rect'), 'delete enclosed graphic');
        await command('undo()');
        check(editor.querySelector('svg rect'), 'undo rectangle deletion');
        await command('savesvg()');
        const exported = messages.find(m => m.format === 'svg');
        check(exported && new DOMParser().parseFromString(exported.markup, 'image/svg+xml').querySelector('svg rect'), 'export valid SVG markup');
        check(api.commandNames().some(name => /plantuml/i.test(name)), 'PlantUML plugin registration');
        const rendering = api.runCommand('plantuml', 'fixture.puml');
        await tick();
        const req = messages.find(m => m.type === 'renderPlantUmlSvg');
        window.dispatchEvent(new MessageEvent('message', { data: { type: 'plantUmlSvgResult', requestId: req.requestId,
            ok: true, svg: testDiagram } }));
        await rendering;
        check([...editor.querySelectorAll('svg text')].some(el => el.textContent === 'hello'), 'real PlantUML diagram insertion');
        $('svgPanMode').click();
        // Undo replaced the original SVG node; use the currently attached one for panning.
        const surface = editor.querySelector('svg');
        surface.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 4, bubbles: true }));
        check(editor.classList.contains('svg-panning'), 'opt-in SVG pan starts');
        surface.dispatchEvent(new PointerEvent('pointerup', { pointerId: 4, bubbles: true }));
        $('svgPanMode').click();
        check(!editor.classList.contains('svg-panning') && !editor.classList.contains('svg-pan-mode'), 'SVG pan returns to selection mode');
        editor.focus();
        getSelection().collapse(editor, editor.childNodes.length);
        const transfer = new DataTransfer();
        transfer.items.add(new File(['<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20"><rect width="20" height="20" fill="red"/></svg>'],
            'diagram.svg', { type: 'image/svg+xml' }));
        editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
        for (let i = 0; !editor.querySelector('img') && i < 100; i++) await tick(10);
        const img = editor.querySelector('img');
        check(img?.src.startsWith('data:image/svg+xml') && editor.querySelectorAll('svg').length === 2, 'SVG image paste leaves inline diagram alone');
        await img.decode();
        key(editor, 'F9');
        for (let i = 0; $('imageAnnotationPopup')?.style.display !== 'flex' && i < 100; i++) await tick(10);
        check($('imageAnnotationCanvas')?.width === 20 && $('imageAnnotationPopup').style.display === 'flex', 'F9 opens image canvas');
        $('imageAnnotationCancel').click();
        check(img.src.startsWith('data:image/svg+xml') && $('imageAnnotationPopup').style.display === 'none', 'annotation cancel preserves original SVG image');
        await tick(700);
        check(messages.some(m => m.editorHtml?.includes('<svg')), 'rich document synchronization');
        api.setEditorHtml('<span class="highlight1">left</span> <span class="highlight2">right</span>');
        const delta = api.diffhl('sword', 1, 2);
        check(delta.some(d => d.type === 'insert') && delta.some(d => d.type === 'delete'), 'sorted highlight diff');
        api.setDiffContext(1, 1);
        check(document.querySelector('.diff-notes-popup select').value === 'sword', 'context refresh retains comparison');
        api.setEditorHtml('start:');
        editor.focus();
        getSelection().collapse(editor, editor.childNodes.length);
        $('import-files').click();
        const input = document.querySelector('input[type=file][multiple]');
        const batch = new DataTransfer();
        batch.items.add(new File(['<code>'], 'a.txt'));
        batch.items.add(new File(['<style>#editor b {color:green}</style><div id="editor"><button class="note-button" data-message="bm90ZQ==">N</button><b>two</b></div>'], 'b.html'));
        input.files = batch.files;
        await input.onchange();
        check(editor.textContent === 'start:<code>Ntwo' && editor.querySelector('b').textContent === 'two', 'ordered mixed-file insertion');
        check(editor.querySelector('b').style.color === 'green' && !editor.querySelector('style'), 'portable imported color stays out of source');
        editor.querySelector('.note-button').click();
        check($('popupTextarea').value === 'note', 'imported note hydration');
        key(editor, 's', { ctrlKey: true, altKey: true });
        const copy = messages.find(m => m.type === 'exportCopy' && m.format === 'html');
        check(copy?.editorHtml.includes('&lt;code&gt;') && copy.editorHtml.includes('note-button'), 'separate HTML export');
        key(editor, 's', { ctrlKey: true });
        check(messages.some(m => m.type === 'saveAll' && m.editorHtml === copy.editorHtml), 'normal Ctrl+S still sends source and layer');
        api.setEditorHtml('int <b>answer</b>'
            + '<svg xmlns="http://www.w3.org/2000/svg"><title>Diagram title</title><text>Diagram label</text></svg>'
            + '<img alt="Image label"><audio>Audio fallback</audio><video>Video fallback</video>'
            + ' = 42;');
        key(editor, 's', { ctrlKey: true });
        const mediaSave = messages.filter(message => message.type === 'saveAll').at(-1);
        check(mediaSave?.plainText === 'int answer = 42;', 'Ctrl+S excludes media text from compiler source');
        check(['Diagram title', 'Diagram label', 'Image label', 'Audio fallback', 'Video fallback']
            .every(label => mediaSave.editorHtml.includes(label)), 'Ctrl+S retains media content in the rich HTML companion');
        const copySelected = () => {
            const transfer = new DataTransfer();
            editor.dispatchEvent(new ClipboardEvent('copy',{clipboardData:transfer,bubbles:true,cancelable:true}));
            return transfer;
        };
        api.setEditorHtml('  int <b>x</b><svg xmlns="http://www.w3.org/2000/svg"><text>DIAGRAM</text></svg>'
            + '<button type="button" class="note-button" data-message="bm90ZQ==">N</button> = 1;  <br><br><br>tail');
        editor.focus();
        getSelection().selectAllChildren(editor);
        const clipboard = copySelected();
        check(clipboard.getData('text/plain') === '  int x = 1;  \n\n\ntail'
            && clipboard.getData('text/html').includes('DIAGRAM') && clipboard.getData('text/html').includes('bm90ZQ=='),
            'ordinary copy preserves rich HTML but plain paste contains source only, including spaces and blanks');
        const partialLabel = editor.querySelector('svg text').firstChild;
        getSelection().setBaseAndExtent(partialLabel, 2, editor.lastChild, 4);
        const partialStartCopy=copySelected();
        check(partialStartCopy.getData('text/plain') === ' = 1;  \n\n\ntail' &&
            !partialStartCopy.getData('text/html').includes('DIAGRAM') && !partialStartCopy.getData('text/html').includes('<svg') &&
            partialStartCopy.getData('text/html').includes('bm90ZQ=='),
            'partial copy starting inside SVG cannot leak orphaned label into either MIME flavour');
        getSelection().setBaseAndExtent(editor.firstChild, 0, partialLabel, 3);
        const partialEndCopy=copySelected();
        check(partialEndCopy.getData('text/plain') === '  int x' && !partialEndCopy.getData('text/html').includes('DIAGRAM'), 'partial ending inside SVG cannot leak either MIME label');
        getSelection().selectAllChildren(editor.querySelector('svg text'));
        const labelOnlyCopy=copySelected();
        check(labelOnlyCopy.getData('text/plain') === '' && labelOnlyCopy.getData('text/html') === '', 'annotation-interior-only selection never becomes source in either MIME');
        api.setEditorHtml('\tint x = 1;  <br>\t\tend');
        editor.focus();getSelection().selectAllChildren(editor);
        const tabCopy=copySelected(),literalTabs=document.createElement('template');literalTabs.innerHTML=tabCopy.getData('text/html');
        check(tabCopy.getData('text/plain')==='\tint x = 1;  \n\t\tend' &&
            literalTabs.content.firstChild.textContent==='\tint x = 1;  ' &&
            literalTabs.content.lastChild.textContent==='\t\tend','rich clipboard does not convert literal indentation to email NBSP');
        const tabOriginal=editor.innerHTML;
        check(api.sanitizeHtml()==='refused' && editor.innerHTML===tabOriginal,'Normalize HTML refuses legacy email conversion of live source tabs');
        api.setEditorHtml('alpha\nbeta<svg xmlns="http://www.w3.org/2000/svg"><text>Safe diagram</text></svg>tail');
        const normalizeSvg=editor.querySelector('svg'),normalizeOriginal=editor.innerHTML;
        check(api.sanitizeHtml()==='normalized' && editor.innerHTML.startsWith('alpha<br>beta') &&
            editor.querySelector('svg')===normalizeSvg,'Verified local LF normalization preserves real SVG node identity');
        check(api.sanitizeHtml()==='unchanged','Second local normalization is a no-op');
        key(editor,'z',{ctrlKey:true,altKey:true});
        check(editor.innerHTML===normalizeOriginal,'Web snapshot undo restores original source representation after local normalization');
        api.setEditorHtml('<span class="spectral-attachment"><span>attachment A</span></span><span class="spectral-attachment">attachment B</span><div><span>source</span><span style="color:red">a</span><span style="color:red">b</span></div>');
        const attachedBefore=Array.from(editor.querySelectorAll('.spectral-attachment')),attachedRaw=attachedBefore.map(n=>n.outerHTML);
        const cleanupStats=api.normalizeEditorDom(editor,{quiet:true});
        check(cleanupStats.unwrappedPlainSpans===1&&cleanupStats.mergedSpans===1&&
            attachedBefore.every((n,i)=>editor.querySelectorAll('.spectral-attachment')[i]===n&&n.outerHTML===attachedRaw[i]),
            'Automatic span cleanup preserves complete attachment identities while cleaning ordinary inline source spans');

        api.setEditorHtml('int answer = 42;');
        editor.focus();
        getSelection().setBaseAndExtent(editor.firstChild, 4, editor.firstChild, 10);
        const record = $('insert-audio-recording');
        const requests = () => messages.filter(m => m.type === 'recordAudio');
        const recorded = (requestId, fields) => window.dispatchEvent(new MessageEvent('message',
            { data: { type: 'audioRecordingResult', requestId, ...fields } }));
        record.click();
        key(editor, 'l', { ctrlKey: true });
        check(record.disabled && requests().length === 1, 'Only one microphone request while the dialog is open');
        const firstRecording = requests()[0].requestId;
        recorded(firstRecording, {});
        check(!record.disabled && api.getHtml() === 'int answer = 42;', 'Cancel leaves the rich layer unchanged');
        key(editor, 'l', { ctrlKey: true });
        const secondRecording = requests().at(-1).requestId;
        recorded(firstRecording, { error: 'Stale result' });
        check(record.disabled && secondRecording !== firstRecording, 'Ctrl+L ignores stale recording replies');
        recorded(secondRecording, { error: 'Microphone unavailable' });
        check(!record.disabled && $('status').textContent.includes('Microphone unavailable')
            && api.getHtml() === 'int answer = 42;', 'Recorder failures are visible and do not edit the document');
        record.click();
        getSelection().collapse(editor.firstChild, 0);
        recorded(requests().at(-1).requestId, { dataUrl: 'data:audio/wav;base64,UklGRg==' });
        const player = editor.querySelector('audio');
        check(player?.controls && player.previousSibling.textContent === 'int answer'
            && player.nextSibling.textContent === ' = 42;', 'Insert at original selection end without deleting selected code');
        key(editor, 's', { ctrlKey: true });
        const audioSave = messages.filter(m => m.type === 'saveAll').at(-1);
        check(audioSave.plainText === 'int answer = 42;' && audioSave.editorHtml.includes('data:audio/wav;base64,UklGRg=='),
            'Recording is saved only in the portable HTML companion');
        await command('undo()');
        check(api.getHtml() === 'int answer = 42;', 'Snapshot undo removes the recording');
        api.setEditorHtml('int <a href="#source">answer</a>'
            + '<button class="note-button" data-message="bm90ZQ==">N</button>'
            + '<button class="image-button-reveal">Reveal image</button>'
            + '<a class="spectral-attachment" download="diagram.svg">diagram.svg</a>'
            + '<button><span>Other control</span></button>'
            + ' = 42;');
        key(editor, 's', { ctrlKey: true });
        const controlSave = messages.filter(message => message.type === 'saveAll').at(-1);
        check(controlSave?.plainText === 'int answer = 42;',
            'Ctrl+S omits control labels and keeps ordinary linked source text');
        check(['>N</button>', 'Reveal image', 'diagram.svg', 'Other control']
            .every(label => controlSave.editorHtml.includes(label)), 'Ctrl+S retains controls in the rich HTML companion');
        await command('window.catalogCheck = commands("quickfixGitHubDiff", { includeBuiltIns: false })');
        check(window.catalogCheck.includes('quickfixGitHubDiff'), 'commands discovers closure-local editor functions through JS Cmd');
        api.registerCommand('parityCatalogPlugin', () => 17);
        await command('window.catalogCheck = commands("parityCatalogPlugin", { format: "entries" })');
        check(window.catalogCheck.some(entry => entry.path === 'parityCatalogPlugin' && entry.fn() === 17),
            'commands discovers registered plugins with callable entries');
        check(api.commands('reflow').includes('reflow'), 'commands includes shorthand aliases');
        check(api.snippetToGetGithubDiffContent() === 'copy(document.getElementById("diff-content-parent").outerHTML)',
            'GitHub diff copy snippet matches standalone');

        const githubTable = '<table><tbody>'
            + '<tr class="hunk"><td>@@ heading @@</td></tr>'
            + '<tr class="addition"><td>12</td><td data-code-marker="+"><span class="blob-code-inner">  const x = &lt;value&gt;;</span></td></tr>'
            + '<tr class="deletion"><td>13</td><td data-code-marker="-"><span class="blob-code-inner">old line</span></td></tr>'
            + '<tr><td>14</td><td><span class="blob-code-inner">context</span></td></tr>'
            + '</tbody></table>';
        api.setEditorHtml(githubTable);
        const githubBefore = editor.innerHTML;
        await command('quickfixGitHubDiff()');
        check(editor.querySelector('.spectral-healed-diff')?.children.length === 4
            && editor.querySelector('.diffnotes-inserted')?.textContent === '  const x = <value>;'
            && editor.querySelector('.diffnotes-deleted')?.textContent === 'old line'
            && !editor.querySelector('table'), 'GitHub diff cleanup preserves code and identifies added/deleted/hunk rows');
        key(editor, 's', { ctrlKey: true });
        const healedSave = messages.filter(message => message.type === 'saveAll').at(-1);
        check(healedSave.editorHtml.includes('background-color:') && healedSave.plainText.includes('const x = <value>;')
            && !healedSave.plainText.includes('12'), 'GitHub diff formatting persists and line numbers are omitted from source');
        await command('undo()');
        check(editor.innerHTML === githubBefore, 'GitHub diff cleanup is snapshot-undoable');
        api.setEditorHtml('+added<br>-removed<br>@@ hunk @@<br> context');
        await command('quickfixGitHubDiff()');
        check(editor.querySelector('.diffnotes-inserted')?.textContent === '+added'
            && editor.querySelector('.diffnotes-deleted')?.textContent === '-removed', 'GitHub diff cleanup handles plain diff lines');
        api.setEditorHtml('<p>ordinary text</p>');
        const ordinaryBefore = editor.innerHTML;
        check(api.quickfixGitHubDiff() === 0 && editor.innerHTML === ordinaryBefore, 'Non-diff content is left untouched');

        api.setEditorHtml('<p>For <strong>$v_p$</strong> and $k = '
            + String.raw`\frac{2\pi}{\lambda}$</p>`
            + '<div>$$v_p = <span>' + String.raw`\frac{\omega}{k}</span>$$</div>`
            + '<p>Prices $5 and $10. Ordinary 50% &amp; $x$.</p>'
            + '<pre><code>$literal_code$</code></pre>');
        const geminiBefore = editor.innerHTML;
        const geminiLatex = api.exportGeminiToLatex();
        check(geminiLatex.includes('$v_p$') && geminiLatex.includes(String.raw`$k = \frac{2\pi}{\lambda}$`)
            && geminiLatex.includes(String.raw`\frac{\omega}{k}`) && geminiLatex.includes('\\[')
            && geminiLatex.includes('Prices \\$5 and \\$10') && geminiLatex.includes('$literal_code$'),
            'Gemini LaTeX preserves cross-inline math, display formulas, prose dollars and code');
        check(editor.innerHTML === geminiBefore && api.exportEditorToLatex().includes('\\$v\\_p\\$'),
            'Gemini export leaves the document and ordinary LaTeX export unchanged');
        const clipboardDescriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
        let geminiClipboard = null;
        try {
            Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
                writeText: async text => { geminiClipboard = text; }
            } });
            await command('geminitolatex()');
            check(geminiClipboard === geminiLatex, 'geminitolatex copies the converted text through JS Cmd');
        } finally {
            if (clipboardDescriptor) Object.defineProperty(navigator, 'clipboard', clipboardDescriptor);
            else delete navigator.clipboard;
        }
        let remoteNumber = 0;
        const beginRemote = command => {
            const requestId = 'remote-content-' + ++remoteNumber;
            sendToWebview({ type: 'cmdServerCommand', requestId, command });
            return requestId;
        };
        const remoteReply = id => messages.find(message => message.type === 'cmdServerEvalResult' && message.requestId === id);
        api.setEditorHtml('start<br>tail<img alt="last media">');
        const htmlRequestId = beginRemote('insertHtml("2.0", "section.html")');
        const htmlRead = messages.at(-1);
        check(htmlRead.type === 'readFileContent' && htmlRead.filename === 'section.html', 'TCP insertHtml requests a UTF-8 file through the host');
        sendToWebview({ type: 'fileContentReadResult', requestId: htmlRead.requestId, ok: true,
            text: '<!doctype html><html><head><style>.remote-color{color:rgb(1,2,3)}</style></head>'
                + '<body><nav>not imported</nav><div id="editor"><section id="ai-block" class="remote-color">Remote <b>HTML</b>'
                + '<script>window.remoteScriptRan=true<' + '/script></section></div></body></html>' });
        await tick();
        check(remoteReply(htmlRequestId)?.ok && JSON.parse(remoteReply(htmlRequestId).result).ids.includes('ai-block')
            && editor.querySelector('#ai-block')?.previousSibling?.localName === 'br'
            && !editor.textContent.includes('not imported') && !editor.querySelector('script') && !window.remoteScriptRan,
            'TCP HTML insertion imports companion content at its index without application chrome/scripts');
        check(editor.querySelector('#ai-block').style.color === 'rgb(1, 2, 3)', 'TCP full-document import retains presentation rules');
        const textRequestId = beginRemote('insertTextFromFile("end", "notes.txt", 3)');
        const textRead = messages.at(-1);
        sendToWebview({ type: 'fileContentReadResult', requestId: textRead.requestId, ok: true, text: '<b>literal</b>\r\n\u03bb\rnext' });
        await tick();
        const textSpan = editor.lastElementChild;
        check(remoteReply(textRequestId)?.ok && textSpan.classList.contains('highlight3')
            && textSpan.textContent === '<b>literal</b>\n\u03bb\nnext' && !textSpan.querySelector('b')
            && textSpan.previousSibling.localName === 'img', 'TCP text file insertion is literal, LF-normalized, highlighted and follows trailing media');
        check(api.getHtmlElement('ai-block').includes('<b>HTML</b>')
            && api.listHtmlElements().some(element => element.id === 'ai-block')
            && api.getDocumentInfo().htmlCharacters === api.getHtml().length, 'Remote inspection returns serializable content and document information');
        const originalBlock = api.getHtmlElement('ai-block');
        api.setHtmlElement('ai-block', '<em>Updated</em>');
        check(editor.querySelector('#ai-block em')?.textContent === 'Updated', 'Element update preserves its ID and replaces its content');
        api.removeHtmlElement('ai-block');
        check(!editor.querySelector('#ai-block'), 'Element removal affects editor content');
        await command('undo()');
        check(editor.querySelector('#ai-block em')?.textContent === 'Updated', 'Remote element removal is snapshot-undoable');
        api.setHtmlElement('ai-block', originalBlock);
        let invalidId = beginRemote('getHtmlElement("ai-block")');
        await tick();
        check(remoteReply(invalidId)?.ok === false && remoteReply(invalidId).error.includes('More than one'), 'Ambiguous IDs produce explicit remote errors');
        api.setEditorHtml('<div id="ai-block">stable</div>');
        const unchangedContent = api.getHtml();
        for (const expression of ['getHtmlElement("top_toolbars")', 'removeHtmlElement("editor")',
            'insertHtml("bad-index", "bad.html")', 'insertTextFromFile("end", "bad.txt", [300,0,0])']) {
            const id = beginRemote(expression);
            await tick();
            check(remoteReply(id)?.ok === false && api.getHtml() === unchangedContent, 'Remote invalid operation fails without changing content: ' + expression);
        }
        const missingFile = beginRemote('insertHtml("end", "missing.html")');
        const missingRead = messages.at(-1);
        sendToWebview({ type: 'fileContentReadResult', requestId: missingRead.requestId, ok: false, error: 'File missing' });
        await tick();
        check(remoteReply(missingFile)?.ok === false && remoteReply(missingFile).error === 'File missing'
            && api.getHtml() === unchangedContent, 'File-read failures are propagated over TCP without partial edits');
        const savedRequest = beginRemote('save()');
        const saveMessage = messages.at(-1);
        check(saveMessage.type === 'saveAll' && saveMessage.requestId && !remoteReply(savedRequest), 'TCP save waits for host disk acknowledgement');
        sendToWebview({ type: 'saveAllResult', requestId: saveMessage.requestId, ok: true,
            result: { sourceUri: 'file:///fixture.java', companionUri: 'file:///fixture.java.html' } });
        await tick();
        check(remoteReply(savedRequest)?.ok && JSON.parse(remoteReply(savedRequest).result).companionUri.endsWith('.html'), 'TCP save returns confirmed source/companion locations');
        const failedSave = beginRemote('saveDocument()');
        sendToWebview({ type: 'saveAllResult', requestId: messages.at(-1).requestId, ok: false, error: 'Write denied' });
        await tick();
        check(remoteReply(failedSave)?.ok === false && remoteReply(failedSave).error === 'Write denied', 'TCP save reports disk failures');
        const asyncBatch = beginRemote('await Promise.resolve(); insertHtmlString("end", '
            + JSON.stringify('<p id="batch">batch</p>') + '); return getHtmlElement("batch");');
        await tick();
        check(remoteReply(asyncBatch)?.ok && remoteReply(asyncBatch).result.includes('batch'), 'Remote async statement batches execute and return values');
        api.setEditorHtml('alpha beta');
        const initialPlain = api.getText();
        const noteA = api.createNote('end', 'note identity');
        const firstId = noteA.id;
        check(/^spectral-note-[0-9a-f]{32}$/.test(firstId) && api.getText() === initialPlain,
            'New note has durable ID and preserves source');
        api.insertHtmlString('1.0', noteA.outerHTML);
        const notes = Array.from(editor.querySelectorAll('.note-button'));
        check(notes.length === 2 && notes[0].id !== firstId && notes[1].id === firstId && api.getText() === initialPlain,
            'Copy inserted before original obtains fresh ID without relabeling or changing code');
        const noteHtml = api.getHtml();
        api.setEditorHtml(noteHtml);
        check(editor.querySelectorAll('.note-button')[1].id === firstId && api.getHtml().includes(firstId),
            'Rehydration preserves saved note identity');
        api.setEditorHtml('alpha beta<img alt="legacy anonymous">');
        const plainBeforeMedia = api.getText();
        const mediaSvg = api.insertSvgCode('end', '<svg xmlns="http://www.w3.org/2000/svg"><rect id="authored-rect" width="10" height="10"/></svg>');
        const mediaId = mediaSvg.id;
        check(/^spectral-media-[0-9a-f]{32}$/.test(mediaId) && mediaSvg.querySelector('#authored-rect')
            && api.getText() === plainBeforeMedia, 'New SVG has stable ID, authored inner ID and unchanged source');
        api.insertHtmlString('end', '<img alt="new image"><audio></audio><video></video>');
        const generatedMedia = Array.from(editor.querySelectorAll('img[alt="new image"], audio, video'));
        check(generatedMedia.length === 3 && generatedMedia.every(n => /^spectral-media-[0-9a-f]{32}$/.test(n.id))
            && new Set(generatedMedia.map(n => n.id)).size === 3 && !editor.querySelector('img[alt="legacy anonymous"]').id
            && api.getText() === plainBeforeMedia, 'Inserted anonymous media identified without retrofitting old images');
        api.setEditorHtml(api.getHtml());
        check(editor.querySelector('svg').id === mediaId && !editor.querySelector('img[alt="legacy anonymous"]').id,
            'Media identity retained on rehydration without retroactive assignment');
        api.setEditorHtml('alpha beta');
        editor.focus();
        getSelection().setBaseAndExtent(editor.firstChild,0,editor.firstChild,5);
        await tick();
        sendToWebview({type:'sipSnapshot',requestId:'sip-snapshot'});
        const sipBefore=messages.find(m=>m.type==='sipSnapshotResult'&&m.requestId==='sip-snapshot').snapshot;
        const literalNote='<script>not code</'+'script> 🦉';
        sendToWebview({type:'sipInsertNotes',requestId:'sip-batch',expected:sipBefore,items:[
            {target:{kind:'editor-edge',at:'start'},payload:{kind:'note',text:'first',id:'sip_first'}},
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'note',text:literalNote,id:'sip_last'}}
        ]});
        const sipResult=messages.find(m=>m.type==='sipInsertNotesResult'&&m.requestId==='sip-batch');
        check(sipResult?.ok && sipResult.snapshot.plainText===sipBefore.plainText
            && sipResult.snapshot.editorHtml===editor.firstChild.outerHTML+sipBefore.editorHtml+editor.lastChild.outerHTML
            && editor.firstChild.id==='sip_first' && editor.lastChild.id==='sip_last'
            && getSelection().toString()==='alpha', 'SIP native edge batch preserves selected code and exact markup');
        editor.lastChild.click();
        check($('popupTextarea').value===literalNote && !editor.querySelector('script'), 'SIP note payload is inert literal textarea content');
        $('textPopup').querySelector('.text-popup-actions button:last-child').click();
        await command('undo()');
        check(api.getHtml()===sipBefore.editorHtml && api.getText()===sipBefore.plainText,
            'One undo restores both SIP notes in a single transaction');
        sendToWebview({type:'sipInsertNotes',requestId:'sip-stale',expected:sipBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'note',text:'stale'}}
        ]});
        check(messages.find(m=>m.type==='sipInsertNotesResult'&&m.requestId==='sip-stale')?.ok===false
            && api.getHtml()===sipBefore.editorHtml,'SIP rejects ABA stale revision after undo');
        // Native-browser parity case for host-computed serialized paths.
        // Keep source positions explicit here; host planner is separately tested.
        api.setEditorHtml('alpha &amp; 🦉 beta<img id="sip_asset">!');
        await tick();
        sendToWebview({type:'sipSnapshot',requestId:'sip-index-before'});
        const indexedBefore=messages.find(m=>m.requestId==='sip-index-before').snapshot;
        const indexItems=[
            {target:{kind:'index',space:'source',index:'1.2',affinity:'before-rich'},payload:{kind:'note',id:'sip_at2',text:'two'}},
            {target:{kind:'index',space:'source',index:'1.9',affinity:'after-rich'},payload:{kind:'note',id:'sip_at9',text:'nine'}},
            {target:{kind:'index',space:'source',index:'1.14',affinity:'before-rich'},payload:{kind:'note',id:'sip_before_asset',text:'before'}},
            {target:{kind:'index',space:'source',index:'1.14',affinity:'after-rich'},payload:{kind:'note',id:'sip_after_asset',text:'after'}}
        ];
        const assetStart=indexedBefore.editorHtml.indexOf('<img'),assetEnd=indexedBefore.editorHtml.indexOf('>',assetStart)+1;
        sendToWebview({type:'sipInsertNotes',requestId:'sip-index-batch',expected:indexedBefore,items:indexItems,anchors:[
            {kind:'text',path:[0],textUtf16Offset:2,decodedLength:15,rawHtmlOffset:2},
            {kind:'text',path:[0],textUtf16Offset:10,decodedLength:15,rawHtmlOffset:14},
            {kind:'child-boundary',parentPath:[],childOffset:1,rawHtmlOffset:assetStart},
            {kind:'child-boundary',parentPath:[],childOffset:2,rawHtmlOffset:assetEnd}
        ]});
        const indexedResult=messages.find(m=>m.requestId==='sip-index-batch');
        check(indexedResult?.ok && indexedResult.snapshot.plainText===indexedBefore.plainText
            && indexedResult.snapshot.editorHtml.includes('al<button')
            && indexedResult.snapshot.editorHtml.includes('🦉<button')
            && editor.querySelector('#sip_asset').previousSibling.id==='sip_before_asset'
            && editor.querySelector('#sip_asset').nextSibling.id==='sip_after_asset',
            'SIP indexed native Range transaction preserves source, scalar boundaries and rich affinity');
        await command('undo()');
        check(api.getHtml()===indexedBefore.editorHtml,'One undo restores all four indexed notes');
        // Actual namespace DOM serialization parity, plus the same
        // source-neutral projection and one undo for native SVG and note.
        api.setEditorHtml('alpha beta');
        await tick();
        sendToWebview({type:'sipSnapshot',requestId:'sip-svg-before'});
        const svgBefore=messages.find(m=>m.requestId==='sip-svg-before').snapshot;
        const diagram=SIPStaticSvg.prepareStaticSvg({kind:'svg',
            svg:'<svg viewBox="0 0 100 20"><path d="M 0 10 H 100" stroke="#222222"/><text x="2" y="10">A &amp; 🦉</text></svg>',
            alt:'A & B',id:'sip_diagram'},'sip_diagram');
        sendToWebview({type:'sipInsertNotes',requestId:'sip-svg-batch',expected:svgBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'svg',id:'sip_diagram',tree:diagram.tree}},
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'note',id:'sip_after_diagram',text:'next'}}
        ],anchors:[
            {kind:'edge',at:'end',rawHtmlOffset:svgBefore.editorHtml.length},
            {kind:'edge',at:'end',rawHtmlOffset:svgBefore.editorHtml.length}
        ]});
        const svgResult=messages.find(m=>m.requestId==='sip-svg-batch'),svgNode=editor.querySelector('#sip_diagram');
        check(svgResult?.ok && svgResult.snapshot.plainText===svgBefore.plainText
            && svgNode.namespaceURI==='http://www.w3.org/2000/svg' && svgNode.outerHTML===diagram.markup
            && svgNode.textContent==='A & 🦉' && svgNode.nextSibling.id==='sip_after_diagram',
            'SIP static SVG uses native namespace and exact markup; mixed note/diagram is source-neutral');
        await command('undo()');
        check(api.getHtml()===svgBefore.editorHtml,'One undo restores mixed SVG and note');
        sendToWebview({type:'sipSnapshot',requestId:'sip-styled-before'});
        const styledBefore=messages.find(m=>m.requestId==='sip-styled-before').snapshot;
        sendToWebview({type:'sipInsertNotes',requestId:'sip-styled-batch',expected:styledBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:{kind:'svg',id:'sip_styled',tree:testStyledExplanation.tree}}
        ],anchors:[{kind:'edge',at:'end',rawHtmlOffset:styledBefore.editorHtml.length}]});
        const styledResult=messages.find(m=>m.requestId==='sip-styled-batch'),styledNode=editor.querySelector('#sip_styled');
        const styledLines=[...styledNode.querySelectorAll('text')],styledCss=getComputedStyle(styledLines[0]);
        check(styledResult?.ok&&styledResult.snapshot.plainText===styledBefore.plainText
            &&styledNode.outerHTML===testStyledExplanation.markup
            &&styledNode.querySelector('desc').textContent===testStyledLiteral
            &&styledLines.map(x=>x.textContent).join('\n')===testStyledLiteral,
            'SIP styled explanation preserves literal line breaks, spaces and exact source');
        check(styledCss.whiteSpace==='pre'&&styledCss.fontStyle==='italic'&&styledCss.fontWeight==='700'
            &&styledCss.textDecorationLine==='underline'&&styledCss.fill==='rgb(0, 68, 136)'
            &&styledLines[0].getComputedTextLength()>0,
            'SIP styled explanation uses visible safe typography in actual SVG');
        await command('undo()');
        check(api.getHtml()===styledBefore.editorHtml,'One undo restores styled explanation insertion');
        sendToWebview({type:'sipSnapshot',requestId:'sip-png-before'});
        const pngBefore=messages.find(m=>m.requestId==='sip-png-before').snapshot;
        sendToWebview({type:'sipInsertNotes',requestId:'sip-png-batch',expected:pngBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:testInlinePng.descriptor}
        ],anchors:[{kind:'edge',at:'end',rawHtmlOffset:pngBefore.editorHtml.length}]});
        const pngResult=messages.find(m=>m.requestId==='sip-png-batch'),pngNode=editor.querySelector('#sip_png');
        check(pngResult?.ok&&pngResult.snapshot.plainText===pngBefore.plainText&&pngNode?.outerHTML===testInlinePng.markup
            &&pngNode.alt==='Raster & "quote" 🦉','SIP PNG uses exact native inert img markup and preserves plain source');
        await pngNode.decode();
        check(pngNode.naturalWidth===1&&pngNode.naturalHeight===1,'SIP canonical PNG decodes as its verified dimensions');
        await command('undo()');
        check(api.getHtml()===pngBefore.editorHtml,'One undo restores typed PNG insertion');
        sendToWebview({type:'sipSnapshot',requestId:'sip-wav-before'});
        const wavBefore=messages.find(m=>m.requestId==='sip-wav-before').snapshot;
        sendToWebview({type:'sipInsertNotes',requestId:'sip-wav-batch',expected:wavBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:testInlineWav.descriptor}
        ],anchors:[{kind:'edge',at:'end',rawHtmlOffset:wavBefore.editorHtml.length}]});
        const wavResult=messages.find(m=>m.requestId==='sip-wav-batch'),wavNode=editor.querySelector('#sip_wav');
        check(wavResult?.ok&&wavResult.snapshot.plainText===wavBefore.plainText&&wavNode?.outerHTML===testInlineWav.markup
            &&wavNode.controls&&!wavNode.autoplay&&!wavNode.loop&&wavNode.paused&&wavNode.getAttribute('aria-label')==='Audio & "quote" 🦉',
            'SIP WAV exact native controls, literal label, no autoplay and unchanged source');
        if(wavNode.readyState<1)await new Promise((resolve,reject)=>{
            wavNode.addEventListener('loadedmetadata',resolve,{once:true});wavNode.addEventListener('error',()=>reject(Error('WAV metadata decode failed')),{once:true});
            setTimeout(()=>reject(Error('WAV metadata decode timeout')),2000);
        });
        check(Math.abs(wavNode.duration-0.1)<1e-5,'SIP PCM WAV native duration matches verified samples');
        await command('undo()');
        check(api.getHtml()===wavBefore.editorHtml,'One undo restores typed WAV insertion');
        sendToWebview({type:'sipSnapshot',requestId:'sip-staged-wav-before'});
        const stagedWavBefore=messages.find(m=>m.requestId==='sip-staged-wav-before').snapshot;
        const stagedWavAnchors=[{kind:'edge',at:'end',rawHtmlOffset:stagedWavBefore.editorHtml.length}];
        sendToWebview({type:'sipInsertNotes',requestId:'sip-staged-wav-forged',expected:stagedWavBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:{...testStagedWav.descriptor,kind:'wav'}}
        ],anchors:stagedWavAnchors});
        check(messages.find(m=>m.requestId==='sip-staged-wav-forged')?.ok===false&&api.getHtml()===stagedWavBefore.editorHtml,'SIP oversized inline descriptor rejected without mutation');
        sendToWebview({type:'sipInsertNotes',requestId:'sip-staged-wav-batch',expected:stagedWavBefore,items:[
            {target:{kind:'editor-edge',at:'end'},payload:testStagedWav.descriptor}
        ],anchors:stagedWavAnchors});
        const stagedWavResult=messages.find(m=>m.requestId==='sip-staged-wav-batch'),stagedWavNode=editor.querySelector('#sip_staged_wav');
        check(stagedWavResult?.ok&&stagedWavResult.snapshot.plainText===stagedWavBefore.plainText&&stagedWavNode?.outerHTML===testStagedWav.markup&&stagedWavNode.paused,'SIP larger staged WAV exact native controls and unchanged source');
        if(stagedWavNode.readyState<1)await new Promise((resolve,reject)=>{
            stagedWavNode.addEventListener('loadedmetadata',resolve,{once:true});stagedWavNode.addEventListener('error',()=>reject(Error('Staged WAV metadata decode failed')),{once:true});
            setTimeout(()=>reject(Error('Staged WAV metadata decode timeout')),2000);
        });
        check(Math.abs(stagedWavNode.duration-12.5)<1e-5,'SIP staged PCM native duration matches verified samples');
        await command('undo()');
        check(api.getHtml()===stagedWavBefore.editorHtml,'One undo restores larger staged WAV insertion');
        api.setEditorHtml(testLiteralLineRebase.markup);
        await tick();
        sendToWebview({type:'sipSnapshot',requestId:'literal-line-native'});
        const lineSnapshot=messages.find(m=>m.requestId==='literal-line-native').snapshot;
        check(lineSnapshot.plainText===testLiteralLineRebase.source&&lineSnapshot.editorHtml===testLiteralLineRebase.markup,
            'Rebased literal LF within one source node round-trips in the native browser DOM');


        // Source-only regex cursors use exact contiguous source text, not
        // rich labels, and preserve authored marker-like classes on save.
        api.setEditorHtml('fo<b>o</b><svg class="cursor-marker" xmlns="http://www.w3.org/2000/svg"><g class="cursor"><text>foo diagram</text></g></svg> foo<br>😀');
        const cursorBefore=api.getText(),cursorRich=editor.querySelector('svg').outerHTML;
        await command('addCursorsAtRegex("foo", false, true)');
        check(editor.querySelectorAll('span.cursor').length===2&&api.getText()===cursorBefore,'regex cursor search spans source formatting and excludes rich SVG labels');
        check(editor.querySelector('svg').outerHTML===cursorRich&&api.getHtml().includes(cursorRich),'actual rich save serialization preserves authored marker-like SVG classes');
        await command('addCursorsAtRegex("[", true, true)');
        check(editor.querySelectorAll('span.cursor').length===2,'invalid regex retains prior cursors');
        await command('addCursorsAtRegex("^", true, true)');
        check(editor.querySelectorAll('span.cursor').length===1&&api.getText()===cursorBefore,'zero-width regex terminates and places exact source cursor');
        await command('clearAllCursors()');
        check(editor.querySelector('svg').outerHTML===cursorRich&&api.getText()===cursorBefore,'actual cursor cleanup preserves authored SVG');
        check(!testErrors.length, 'no uncaught errors: ' + testErrors.join(', '));
        output.textContent = 'PASS: ' + checks.join('; ');
    } catch (err) {
        output.textContent = 'FAIL after ' + checks.length + ' checks: ' + (err.stack || err);
    }
})();
