# Source-safe plain clipboard, rich HTML preserved

Spectral's central invariant applies not only to Save but also to copy:
when you copy a piece of rich code and paste it into a plain editor,
the explanation's note buttons, diagram labels and media fallback text
must not become compiler-visible code.

## What this pass changes

The ordinary Copy operation and the existing line-yank/line-delete
clipboard paths in the VS Code rich webview and standalone
`spectralMultiCursor.html` now produce two deliberately different
clipboard MIME flavours:

- **text/html**: selected rich HTML, including complete note metadata,
  SVG diagrams, media and formatting. Ordinary Ctrl+C now preserves
  indentation in HTML-aware receiving applications by adding inline
  whitespace presentation to the detached source text only, including
  pre-wrap and a Word/Outlook spacerun hint. Literal tabs/spaces are
  retained; no NBSP substitution or tab expansion occurs. Literal
  line breaks become BR where needed. Line-yank/delete retains its
  exact unstyled rich HTML. Both are parsed back inertly and the raw
  source projection must match text/plain exactly before writing.
- **text/plain**: a projection of the selected DOM source only. It
  removes the same atomic media/control nodes as normal source Save:
  `svg, img, picture, audio, video, canvas, object, embed, iframe,
  button, .note-button, .image-button-reveal, .spectral-attachment`,
  plus the transient cursors and line numbers. Source text styled with
  ordinary bold, italic, highlights or other inline formatting is
  retained. Visible source whitespace, blank lines, Unicode and
  trailing spaces are retained rather than trimming the selection.
  CRLF/CR is normalized to LF; DOM block/table line-break semantics
  follow the source projection.

Selection starting or ending inside an omitted node is a subtle case:
the DOM Range clone may contain bare label text without its rich
ancestor. The helper uses the original range endpoints to identify
the outermost omitted ancestor and moves only the *cloned* clipboard
range outside it for **both** MIME flavours. Entire selected atomic
annotations remain in rich HTML; a partially selected atom is excluded
from both. If the selection is entirely inside one annotation, no
replacement clipboard data is supplied; copy note prose from its popup
instead. The live user selection stays unchanged. This avoids a partial
SVG label becoming orphan source text when pasting rich HTML into another
Spectral editor. Transient cursor/line numbers are excluded outside media;
a same-named styling class inside a complete SVG is retained.

Example: selecting `let x[SVG label: "hello"][N] = 1;` yields
`let x = 1;` in text/plain, while text/html still contains the diagram
and note button. To copy the HTML markup itself use the existing
explicit HTML-source command. To copy note prose itself use the
note popup. This change intentionally does not redefine the separate
rich-editor indexing/navigation semantics or general text extraction
commands; the standalone legacy `extractTextWithNewlines` helper is
retained.

This is a visible DOM source projection, **not** a promise to recover
every byte of the authoritative original source: normalization of
hidden whitespace, line endings, structural layout, and partial
selection can still differ from original disk bytes. Use the plain
source tab/file for an exact source copy. Native OS/browser Ctrl+X and
platform-specific clipboard interoperability are not yet certified.
Native GUI copy/paste/browser tests still require executables unavailable
in the current cloud. Headless tests exercise the actual handlers,
shared projection proof and independent DOM-model projections.

## Guarded line yank, delete-yank and yank-paste

The existing `yy`, `dd`, `py` and `yp` workflows now check the
captured DOM and exact range/caret identity at asynchronous clipboard
boundaries. A destructive line operation requires complete atomic
annotation boundaries and a successful **both-MIME** clipboard write.
If clipboard capability is plain-only or copying fails, deletion is
refused. A source/caret/range replacement or read-only change while
awaiting the clipboard leaves source and rich data untouched with a
clear copied-only/refused message. On successful deletion the existing
snapshot is taken before the DOM mutation. Use Ctrl+Alt+Z for web
snapshot undo or the existing standalone **undo()** snapshot command
(not a new promise of native Ctrl+Z). The standalone visual-line walker
excludes label text inside annotation carriers.

Yank-paste no longer pastes a prior clipboard value after failed yank.
It uses the exact captured rich HTML and rechecks the caret and editor;
ordinary py also refuses an async stale editor/caret. Ordinary web
yank may still copy source-only text if rich clipboard support is absent,
and says so. No destructive plain-only fallback. No direct canonical
file write is introduced; existing guarded save is unchanged.

## Normalize HTML is distinct from ordinary rich Copy

The old **Sanitize** button used the email formatter to replace the
live editor, including replacing source tabs with multiple NBSPs. It is
now labelled **Normalize HTML** (compatibility function `sanitizeHtml()`).
The formatter runs on an inert detached candidate. Exact raw source
projection, ordered protected annotation/link markup, and a separate
locally reconstructed candidate must agree before a live change is
allowed. Only literal text LF-to-BR replacements in known editable markup
are currently permitted. Original element/media objects stay in place;
a verified snapshot precedes the local text-node changes. Recheck after
the operation, restore original text nodes if validation fails, and
report uncertainty if rollback cannot be verified. No-op if unchanged;
refuse indentation conversion or any uncertain/metadata-bearing change.
This is **not a security sanitizer** and does not sanitize arbitrary
untrusted HTML. Actual native GUI/undo still needs verification.

For email, Word, and other HTML-aware applications, simply select
the desired rich code and press **Ctrl+C**. The former Email HTML
button and literal-markup clipboard command are removed. No markup
is written as the plain clipboard flavour. Rich HTML presentation
retains source whitespace via inline CSS, not NBSP/tab expansion;
the exact raw source projection is verified. Browser/email formatting
and the native OS clipboard still require Windows confirmation,
especially clients that strip inline styles.

## Why this comes before additional explanatory payloads

The current format's existing atomic source-neutral elements (in
particular SVG and native notes) are compatible with the current and
older source projections. A simple `<span contenteditable="false">`
with visible text is **not** neutral: ordinary text under it turns into
compiler source. A new class on a normal span is unsafe to introduce
unilaterally, because older writers can ignore its special meaning.
A button or attachment class used solely to hide prose would misstate
its semantics and interfere with existing controls.

For short explicit labels, static SVG text is already available with
the existing Diagram session. For native styled explanatory paragraphs
and restricted rich HTML, investigate a *fixed, typed* construction
inside an already-omitted atomic carrier. One possibility is a
deliberately generated SVG with a tightly controlled XHTML
`foreignObject` subtree, **separate** from the accepted untrusted SVG
grammar (which continues to reject foreignObject). This could provide
normal rich text wrapping, but sizing, clipping, accessibility,
selection, copy, export, serialization and receiving-client behaviour
are real risks. No raw markup or CSS should be passed to this constructor.
Another possibility is a versioned native annotation carrier, but
only with a proven compatibility/migration guard that prevents an
older writer from treating it as code. Never weaken the source
invariant to gain visual expressivity.

Before advertising styled-text or rich-html through SIP: verify
schema/typed styles, exact source+annotation projections, stable
identity, before/after-rich source anchors, save/reopen, partial
clipboard selection, three-way merge and native renderer support.
The current pass adds no SIP payload, no new annotation format and no
remote grant. No arbitrary evaluation is introduced.

## Tests

`node test/run-tests.js` includes the shared helper and direct ordinary/line-handler VM
regressions, including exact rich/source tabs, partial label removal,
whole media retention, inert serialization mismatch refusal, stale
range/caret, failed clipboard and snapshot-before-delete,
large native exclusion set, outermost annotation ancestry, whitespace
and structural line-break preservation, and all five call sites.
`python test/audit-source-clipboard.py` independently parses the real
kdtree walkthrough with lxml and 256 deterministic mixed rich/source
fixtures, compares their exact raw projection to the helper, and
checks the normalized kdtree projection equals the supplied source.
Browser parity includes real Copy events, partial SVG selections and
pure annotation selections in both clients; run with a working
`CHROME_PATH`. Full OS clipboard/Ctrl+X testing remains pending.


## Protected automatic span cleanup

The existing `normalizeEditorDom()` also runs quietly after some span-heavy
formatting operations. It previously merged adjacent class-only
`spectral-attachment` spans as if they were ordinary styled code, losing
an annotation boundary while leaving the source projection unchanged. Now
computed inline cleanup operates only on known unprotected source/presentation
spans: ordinary empty/plain spans and adjacent equal styles still normalize.
Whole annotations/media/notes, links, transient cursors, metadata-bearing
children, editable islands, form controls, tables and unknown elements are
opaque; wrappers containing them are not unwrapped or merged. Native DOM
text normalization runs only on subtrees with no protected descendants.
A mixed parent may keep adjacent text siblings separate rather than risk
changing rich/editor node identities. No live HTML reparse, no new save
capability. Quiet automatic operations still do not independently send a
change; explicit no-op cleanup does not send one. Actual browser fixture
extended; native GUI behavior is not certified in the current cloud.
