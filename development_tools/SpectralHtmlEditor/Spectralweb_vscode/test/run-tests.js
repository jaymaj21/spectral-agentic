const assert = require('node:assert/strict');
const {
    TEXT_NODE,
    ELEMENT_NODE,
    textToSpectralHtml,
    extractEditorInnerHtml,
    extractTextWithLineBreaks,
    cleanInvisibleChars,
    filterHtmlLinesByCursorMarkers,
    filterHtmlLinesByHighlights,
    indentTextLines,
    transformTextCase,
    incrementIntegersInMatches,
    computeSmartReturnInsertion,
    dedentClosingBraceLine,
    reflowText,
    reverseHtmlLines,
    enumerateCursorLabels,
    cleanInstrumentationHtml,
    indexToTextOffset,
    tidyBlankLinesHtml,
    computeLineBlockRange,
    selectedLineEdgeOffsets,
    computeAlignWhitespaceEdit,
    escapeMarkdownText,
    wrapInlineCode,
    getDataUrlSafeVideoMimeType,
    normalizeVideoDataUrl,
    markdownToHtml
} = require('../lib/spectralwebCore');

const verification=require('./webVerificationPlan.cjs');
const registry=verification.registry(),tests=registry.tests,test=registry.test;
function register(name){registry.register(name,require(name));}

function text(value) {
    return { nodeType: TEXT_NODE, textContent: value };
}

function el(tagName, children = []) {
    return { nodeType: ELEMENT_NODE, tagName, childNodes: children };
}

test('textToSpectralHtml escapes source text and preserves newlines as br tags', () => {
    assert.equal(
        textToSpectralHtml('if (a < b && c > d) {\n    return "x";\n}'),
        'if (a &lt; b &amp;&amp; c &gt; d) {<br/>    return &quot;x&quot;;<br/>}'
    );
});

test('extractEditorInnerHtml reads the saved Spectral editor div', () => {
    const html = '<html><body><style></style><div id="editor" class="editor">\nabc<br/>def\n</div><script id="spectralweb-metadata"></script></body></html>';
    assert.equal(extractEditorInnerHtml(html), 'abc<br/>def');
});

test('extractEditorInnerHtml preserves meaningful whitespace around SVG in saved layers', () => {
    const content = '  \n<svg width="100" height="50"></svg>  \n';
    const saved = '<div id="editor" class="editor" data-source-file="test.js">\n' + content
        + '\n</div><script id="spectralweb-metadata"></script>';
    assert.equal(extractEditorInnerHtml(saved), content);
    assert.equal(extractEditorInnerHtml(saved.replace(/\n/g, '\r\n')), content.replace(/\n/g, '\r\n'));
});

test('extractTextWithLineBreaks follows html2text block and br rules', () => {
    const root = el('DIV', [
        text('alpha'),
        el('BR'),
        text('beta'),
        el('DIV', [text('gamma')]),
        el('TABLE', [
            el('TR', [
                el('TD', [text('c1')]),
                el('TD', [text('c2')])
            ])
        ])
    ]);

    assert.equal(extractTextWithLineBreaks(root), 'alpha\nbetagamma\nc1\tc2\n');
});

test('cleanInvisibleChars mirrors html2text cleanup policy', () => {
    assert.equal(cleanInvisibleChars('\uFEFF a\u00A0 \n\n\n b \r\n'), 'a\n\n b');
});

test('filterHtmlLinesByCursorMarkers keeps marked rich html lines and removes markers', () => {
    const html = [
        '<strong>alpha</strong>',
        '<em>beta<span class="cursor-marker"></span></em>',
        '<span style="background: yellow">gamma</span><span class="cursor-marker" contenteditable="false"></span>'
    ].join('<br>');

    assert.deepEqual(filterHtmlLinesByCursorMarkers(html, true), {
        html: '<em>beta</em><br><span style="background: yellow">gamma</span>',
        cursorLineCount: 2,
        lineCount: 2
    });
});

test('filterHtmlLinesByCursorMarkers deletes marked rich html lines and preserves unmarked markup', () => {
    const html = '<strong>alpha</strong><br><em>beta<span class="cursor-marker"></span></em><br><code>gamma</code>';

    assert.deepEqual(filterHtmlLinesByCursorMarkers(html, false), {
        html: '<strong>alpha</strong><br><code>gamma</code>',
        cursorLineCount: 1,
        lineCount: 2
    });
});

test('filterHtmlLinesByHighlights keeps lines with highlight classes or background styles', () => {
    const html = [
        '<strong>alpha</strong>',
        '<span class="highlight3">beta</span>',
        '<span style="background-color: rgb(255, 255, 0);">gamma</span>'
    ].join('<br>');

    assert.deepEqual(filterHtmlLinesByHighlights(html, true), {
        html: '<span class="highlight3">beta</span><br><span style="background-color: rgb(255, 255, 0);">gamma</span>',
        highlightedLineCount: 2,
        lineCount: 2
    });
});

test('filterHtmlLinesByHighlights deletes highlighted lines', () => {
    const html = '<strong>alpha</strong><br><span class="highlight">beta</span><br><code>gamma</code>';

    assert.deepEqual(filterHtmlLinesByHighlights(html, false), {
        html: '<strong>alpha</strong><br><code>gamma</code>',
        highlightedLineCount: 1,
        lineCount: 2
    });
});

test('indentTextLines indents and unindents selected text like Spectral Tab handling', () => {
    assert.equal(indentTextLines('alpha\n  beta\n\tgamma', true), '    alpha\n      beta\n    \tgamma');
    assert.equal(indentTextLines('    alpha\n  beta\n\tgamma\nplain', false), 'alpha\nbeta\ngamma\nplain');
});

test('transformTextCase mirrors Spectral selection case helpers', () => {
    assert.equal(transformTextCase('Alpha beta', 'upper'), 'ALPHA BETA');
    assert.equal(transformTextCase('Alpha BETA', 'lower'), 'alpha beta');
    assert.equal(transformTextCase('alpha BETA', 'title'), 'Alpha Beta');
    assert.equal(transformTextCase('alpha beta_gamma-delta', 'camel'), 'alphaBetaGammaDelta');
    assert.equal(transformTextCase('alphaBeta gamma-delta', 'snake'), 'alpha_beta_gamma_delta');
    assert.equal(transformTextCase('alphaBeta gamma_delta', 'kebab'), 'alpha-beta-gamma-delta');
});

test('incrementIntegersInMatches bumps integers in regex matches and preserves padding', () => {
    assert.equal(incrementIntegersInMatches('item09 item-2 x', /item-?\d+/g, 1), 'item10 item-1 x');
    assert.equal(incrementIntegersInMatches('v007 v099 plain5', 'v\\d+', 2), 'v009 v101 plain5');
    assert.equal(incrementIntegersInMatches('n0 n-1', /n-?\d+/, -1), 'n-1 n-2');
});

test('computeSmartReturnInsertion mirrors Spectral smart Enter indentation', () => {
    assert.deepEqual(computeSmartReturnInsertion('if (ready) {', ''), {
        text: '\n    ',
        caretOffset: 5
    });
    assert.deepEqual(computeSmartReturnInsertion('    if (ready) {', '}'), {
        text: '\n        \n    ',
        caretOffset: 9
    });
    assert.deepEqual(computeSmartReturnInsertion('    value = call(', ''), {
        text: '\n        ',
        caretOffset: 9
    });
    assert.deepEqual(computeSmartReturnInsertion('    value = 1', ''), {
        text: '\n    ',
        caretOffset: 5
    });
});

test('dedentClosingBraceLine removes up to one Spectral indentation level', () => {
    assert.equal(dedentClosingBraceLine('        '), '    ');
    assert.equal(dedentClosingBraceLine('  '), '');
    assert.equal(dedentClosingBraceLine('\t'), '\t');
    assert.equal(dedentClosingBraceLine(''), '');
});

test('reflowText collapses selected newlines and wraps like Spectral reflow', () => {
    assert.equal(
        reflowText('alpha beta\ngamma delta epsilon', 10),
        'alpha beta gamma\ndelta epsilon'
    );
    assert.equal(reflowText('alpha\n    beta', 80), 'alpha beta');
    assert.equal(reflowText('alpha beta', 0), 'alpha beta');
});

test('reverseHtmlLines reverses all explicit rich html lines when no selection markers exist', () => {
    assert.deepEqual(reverseHtmlLines('<b>one</b><br><i>two</i><br>three'), {
        html: 'three<br><i>two</i><br><b>one</b>',
        reversedLineCount: 3,
        selectedOnly: false
    });
});

test('reverseHtmlLines reverses only selected marker-bounded lines', () => {
    const html = [
        'one',
        '<span id="selection-start"></span><b>two</b>',
        '<i>three</i>',
        'four<span id="selection-end"></span>',
        'five'
    ].join('<br>');

    assert.deepEqual(reverseHtmlLines(html), {
        html: 'one<br>four<br><i>three</i><br><b>two</b><br>five',
        reversedLineCount: 3,
        selectedOnly: true
    });
});

test('enumerateCursorLabels returns right-to-left insertion labels for left-to-right numbering', () => {
    assert.deepEqual(enumerateCursorLabels(4), ['#4 ', '#3 ', '#2 ', '#1 ']);
    assert.deepEqual(enumerateCursorLabels(3, 10), ['#12 ', '#11 ', '#10 ']);
    assert.deepEqual(enumerateCursorLabels(0), []);
});

test('cleanInstrumentationHtml removes mprewriter probes and preserves line breaks', () => {
    assert.deepEqual(cleanInstrumentationHtml('alpha<br>mprewriter.scope_START(42);<br>beta'), {
        html: 'alpha<br><br>beta',
        removed: 1
    });
    assert.deepEqual(cleanInstrumentationHtml('mprewriter <b>.</b> scope_START(7); gamma'), {
        html: 'gamma',
        removed: 1
    });
});

test('indexToTextOffset maps line.character and end indexes onto plain text offsets', () => {
    const text = 'alpha\nbeta\ngamma';
    assert.equal(indexToTextOffset(text, '1.0'), 0);
    assert.equal(indexToTextOffset(text, '1.2'), 2);
    assert.equal(indexToTextOffset(text, '2.0'), 6);
    assert.equal(indexToTextOffset(text, '2.end'), 10);
    assert.equal(indexToTextOffset(text, 'end'), 16);
    assert.equal(indexToTextOffset(text, '9.0'), -1);
});

test('tidyBlankLinesHtml collapses excessive explicit blank lines', () => {
    assert.equal(tidyBlankLinesHtml('a<br><br><br>b'), 'a<br><br>b');
    assert.equal(tidyBlankLinesHtml('a\n\n\n\nb'), 'a<br><br>b');
});

test('computeLineBlockRange selects current and following plain-text lines', () => {
    assert.deepEqual(computeLineBlockRange('aa\nbb\ncc', 4, 1), {
        start: 3,
        end: 6,
        text: 'bb\n',
        lineCount: 1
    });
    assert.deepEqual(computeLineBlockRange('aa\nbb\ncc', 4, 2), {
        start: 3,
        end: 8,
        text: 'bb\ncc',
        lineCount: 2
    });
});

test('selectedLineEdgeOffsets maps selection to line starts and ends', () => {
    const text = 'alpha\n  beta\ncharlie';
    assert.deepEqual(selectedLineEdgeOffsets(text, 2, 13, 'start'), [0, 6, 13]);
    assert.deepEqual(selectedLineEdgeOffsets(text, 2, 13, 'end'), [5, 12, 20]);
});

test('computeAlignWhitespaceEdit mirrors cursor alignment whitespace rules', () => {
    assert.deepEqual(computeAlignWhitespaceEdit('ab cd', 2, 'right'), {
        changed: true,
        cursorOffset: 2,
        deleteStart: 2,
        deleteEnd: 3
    });
    assert.deepEqual(computeAlignWhitespaceEdit('ab\tcd', 3, 'left'), {
        changed: true,
        cursorOffset: 2,
        deleteStart: 2,
        deleteEnd: 3
    });
    assert.deepEqual(computeAlignWhitespaceEdit('ab\ncd', 2, 'right'), {
        changed: false,
        cursorOffset: 2,
        deleteStart: -1,
        deleteEnd: -1
    });
    assert.deepEqual(computeAlignWhitespaceEdit('ab cd', 1, 'left'), {
        changed: false,
        cursorOffset: 1,
        deleteStart: -1,
        deleteEnd: -1
    });
});

test('markdown export helpers escape text and choose inline code fences', () => {
    assert.equal(escapeMarkdownText('a_b [x](y) #1 | > done!'), 'a\\_b \\[x\\]\\(y\\) \\#1 \\| \\> done\\!');
    assert.equal(wrapInlineCode('plain'), '`plain`');
    assert.equal(wrapInlineCode('uses ` ticks'), '``uses ` ticks``');
});

test('video data-url helpers keep saved media portable', () => {
    assert.equal(getDataUrlSafeVideoMimeType('video/webm;codecs=vp8,opus'), 'video/webm');
    assert.equal(getDataUrlSafeVideoMimeType(''), 'video/webm');
    assert.equal(normalizeVideoDataUrl('data:video/webm;base64,AAAA'), 'data:video/webm;base64,AAAA');
    assert.equal(normalizeVideoDataUrl('blob:vscode-webview://x'), 'blob:vscode-webview://x');
});

test('markdownToHtml renders common Spectral markdown structures', () => {
    const markdown = [
        '# Title',
        '',
        'Some **bold** and `code`.',
        '',
        '- one',
        '- two',
        '',
        '```js',
        'const x = 1 < 2;',
        '```'
    ].join('\n');

    assert.equal(markdownToHtml(markdown), [
        '<h1>Title</h1>',
        '<p>Some <strong>bold</strong> and <code>code</code>.</p>',
        '<ul>',
        '<li>one</li>',
        '<li>two</li>',
        '</ul>',
        '<pre><code class="language-js">const x = 1 &lt; 2;</code></pre>'
    ].join('\n'));
});

register('./note-search-tests');
register('./command-catalog-tests');
register('./stale-companion-tests');
register('./native-append-evidence-tests');
register('./native-line-origin-tests');
register('./native-section-splice-tests');
register('./rich-refresh-tests');
register('./live-rich-three-way-tests');
register('./deferred-editor-actions-tests');
register('./local-recording-recovery-tests');
register('./source-projection-tests');
register('./semantic-diff-tests');
register('./reconcile-parse-reuse-tests');
register('./spectral-textconv-tests');
register('./git-review-objects-tests');
register('./git-merge-review-tests');
register('./git-index-review-tests');
register('./git-index-export-tests');
register('./vscode-index-conflict-review-tests');
register('./explicit-git-path-merge-tests');
register('./semantic-identity-shell-tests');
register('./historical-merge-export-tests');
register('./vscode-historical-diff-tests');
register('./vscode-working-diff-tests');
register('./git-working-review-cli-tests');
register('./explicit-git-path-review-tests');
register('./vscode-historical-merge-tests');
register('./semantic-three-way-tests');
register('./semantic-merge-preview-tests');
register('./semantic-companion-envelope-tests');
register('./semantic-merge-review-tests');
register('./semantic-rich-review-tests');
register('./anonymous-note-slot-proof-tests');
register('./semantic-ordered-additions-tests');
register('./semantic-multi-ordered-additions-tests');
register('./mixed-order-atomic-tests');
register('./mixed-order-atomic-ui-tests');
register('./legacy-note-identity-promotion-tests');
register('./legacy-note-identity-cli-tests');
register('./legacy-note-identity-export-tests');
register('./offline-html-note-batch-tests');
register('./offline-html-annotation-batch-tests');
register('./offline-html-multimedia-batch-tests');
register('./offline-ai-human-merge-tests');
register('./legacy-note-identity-native-tests');
register('./compact-textconv-anchor-tests');
register('./semantic-combined-review-tests');
register('./annotation-context-review-tests');
register('./output-annotation-provenance-tests');
register('./annotation-review-audit-tests');
register('./diff-annotation-review-audit-tests');
register('./vscode-annotation-audit-files-tests');
register('./vscode-merge-review-tests');
register('./vscode-visual-diff-tests');
register('./rendered-source-lane-tests');
register('./fidelity-review-tree-tests');
register('./fidelity-review-wire-tests');
register('./fidelity-review-budget-tests');
register('./standalone-html-diff-tests');
register('./fidelity-review-frame-tests');
register('./fidelity-review-geometry-tests');
register('./fidelity-review-direct-pick-tests');
register('./fidelity-note-detail-tests');
register('./fidelity-review-navigation-tests');
register('./fidelity-merge-choice-action-tests');
register('./fidelity-merge-choice-controls-tests');
register('./fidelity-conflict-location-tests');
register('./fidelity-stable-rich-output-location-tests');
register('./fidelity-anonymous-slot-location-tests');
register('./passive-typed-link-tests');
register('./vscode-paired-review-tests');
register('./vscode-showcase-tests');
register('./stale-review-restart-tests');
register('./offline-visual-diff-tests');
register('./offline-git-visual-report-tests');
register('./tk-png-preflight-helper-tests');
register('./web-verification-plan-tests');
register('./review-png-thumbnail-tests');
register('./review-audio-preview-tests');
register('./review-audio-comparison-tests');
register('./review-embedded-payload-tests');
register('./merge-svg-thumbnail-tests');
register('./semantic-merge-export-tests');
register('./semantic-review-page-tests');
register('./note-identity-tests');
register('./note-context-evidence-tests');
register('./note-context-review-tests');
register('./note-anchor-context-tests');
register('./media-context-evidence-tests');
register('./typed-media-context-tests');
register('./media-anchor-context-tests');
register('./single-note-context-audit-tests');
register('./single-explanation-context-tests');
register('./all-media-inspector-tests');
register('./literal-line-rebase-tests');
register('./vscode-single-note-context-tests');
register('./media-identity-tests');
register('./sip-runtime-tests');
register('./sip-editor-adapter-tests');
register('./legacy-command-consent-tests');
register('./sip-client-tests');
register('./sip-source-anchor-tests');
register('./sip-current-save-tests');
register('./sip-static-svg-tests');
register('./sip-styled-text-tests');
register('./sip-inline-png-tests');
register('./sip-inline-wav-tests');
register('./sip-prepare-wav-tests');
register('./sip-asset-store-tests');
register('./sip-stage-client-tests');
register('./sip-literal-source-preview-tests');
register('./sip-legacy-source-preview-tests');
register('./sip-source-preview-cli-tests');
register('./literal-source-companion-tests');
register('./literal-annotation-impact-tests');
register('./literal-source-export-tests');
register('./vscode-literal-source-export-tests');
register('./vscode-source-proposal-tests');
register('./vscode-literal-impact-audit-tests');
register('./vscode-workbench-tests');
register('./optional-prerequisites-tests');
register('./qa-suite-selection-tests');
register('./vscode-literal-source-plan-tests');
register('./literal-anchor-transport-tests');
register('./literal-adoption-transaction-tests');
register('./vscode-literal-source-adoption-tests');
register('./literal-scope-transport-tests');
register('./vscode-literal-scope-adoption-tests');
register('./sip-source-proposal-session-tests');
register('./vscode-source-proposal-adapter-tests');
register('./vscode-source-proposal-session-tests');
register('./sip-prepare-png-tests');
register('./source-clipboard-tests');
register('./source-regex-cursor-tests');
register('./standalone-save-load-tests');
register('./standalone-deferred-media-tests');
register('./standalone-clipboard-guard-tests');
register('./standalone-native-clipboard-tests');
register('./standalone-source-authority-tests');
register('./standalone-source-mode-tests');
register('./standalone-s3-offline-tests');
register('./clipboard-line-transaction-tests');
register('./guarded-normalization-tests');
register('./protected-span-normalization-tests');
register('./bulk-highlight-tests');
register('./dense-search-index-tests');
register('./regex-search-worker-tests');
register('./local-editor-indexing-tests');
register('./standalone-local-index-tests');
register('./local-performance-tests');
register('./opening-performance-tests');
register('./double-click-hit-tests');
register('./rich-persistence-feedback-tests');
register('./large-opening-tests');
register('./plain-opening-transport-tests');
register('./standalone-bulk-highlight-tests');
register('./popup-search-dense-tests');
register('./popup-search-navigation-tests');

let failures = 0;
(async () => {
const flags=process.argv.slice(2);
let selected=tests,plan=null,shard=null;
if(flags.length){
    try{
        plan=registry.plan();
        if(flags.length===1&&flags[0]==='--plan-json'){console.log(JSON.stringify(plan));return;}
        if(flags.length!==4||flags[0]!=='--shard'||flags[2]!=='--plan-sha256')throw Error('Usage: run-tests.js [--plan-json | --shard ID --plan-sha256 DIGEST]');
        shard=flags[1];
        const wanted=verification.shardCases(plan,shard,flags[3]),byId=new Map(tests.map(t=>[t.id,t]));
        selected=wanted.map(c=>byId.get(c.id));
        if(selected.some(x=>!x))throw Error('Web shard registration missing.');
    }catch(e){console.error(e.message);process.exitCode=2;return;}
}
const outcomes=[];
for (const { id,name, fn } of selected) {
    try {
        await fn();
        console.log(`ok - ${name}`);
        if(shard)outcomes.push({id,status:'passed'});
    } catch (error) {
        failures += 1;
        console.error(`not ok - ${name}`);
        console.error(error);
        if(shard)outcomes.push({id,status:'failed'});
    }
}
if (failures > 0) {
    process.exitCode = 1;
} else {
    console.log(`${selected.length} tests passed`);
}
if(shard)console.log(verification.PREFIX+JSON.stringify(verification.receipt(plan,shard,outcomes)));
})();
