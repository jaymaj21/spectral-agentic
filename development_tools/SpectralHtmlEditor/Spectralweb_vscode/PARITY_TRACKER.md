# Parity implementation tracker

Updated December 13, 2026. [Plan and baseline inventory](PARITY_PLAN.md). Evidence below distinguishes a port from an exercised workflow.

| Stage | Implemented | Verified / still to check |
|---|---|---|
| 1. Commands and selection | JS Cmd aliases, custom word connectors, F8 token collection, generated text at cursors, selective cursor removal and Ctrl+H. | Browser: selected reflow through JS Cmd and snapshot undo. Check F8 against the OS clipboard and shortcuts on macOS. |
| 2. Review | Highlight-group diff, sorted modes, bounded word/character comparison and context refresh. | Browser: sorted highlight diff and retained mode after context refresh. Node: note search including UTF-8 and legacy data. |
| 3. Authoring | F9 image annotation, two-corner image links, slide templates, Java instrumentation and dark view. | Browser: F9 opens a drawable canvas and Cancel retains original SVG image bytes. Still exercise pen/text save, scaled hotspots and Java probes with representative documents. |
| 4. Conversion | Shared Markdown renderer, nested lists, tables, fenced and inline code, math annotation export, LaTeX output/clipboard. | Node: common Markdown structures. Browser: nested list and math output. Not a general CommonMark parser; imported raw HTML is escaped by the Markdown renderer. |
| 5. Interaction | Swatch brush and customization, combined formatting, partial clear, cross-format regex search, per-color results, draggable results, visual-line yank/delete. | Browser: matching across bold text, clearing a partial word without disturbing its neighbors and undo. Rich snippet previews, partial replacement of overlapping SVG text highlights and OS clipboard/wrapped-line cases need further work or comparison. |
| 6. File workflows | Options > Insert files, Export HTML copy, opt-in clipboard on export; Ctrl+Alt+s exports, Ctrl+Alt+Shift+S snapshots. | Browser: ordered text/layer import, color and note hydration, export request, normal Ctrl+S. **Live VS Code registration, save and reopen passed** (below). Native export dialog cancellation/clipboard still need a manual pass. |
| 7. SVG | Ordinary SVG file paste as an image; separate command-driven inline rotate/scale, label insert/delete, overlapping/included rectangle deletion, clipboard and SVG file export; optional pan. | Browser: insert/move, geometry, undo, label pick/cancel/delete, included rectangle deletion, SVG export markup, pan entry/exit, real bundled PlantUML rendering/insertion. Combined SVG export with colliding IDs, overlap deletion and actual OS clipboard delivery are not certified. |

## Live VS Code verification

Run `npm run test:host` with an installed VS Code desktop build. Set `VSCODE_PATH` when it is not installed at the default per-user Windows location. The runner uses a temporary profile, extension directory and Java fixture, not the user's active project.

1. **Registration:** `vscode.openWith` opened a tab with view type `spectralweb.richEditor`; its actual webview sent a save request.
2. **Source save:** a test driver in the webview edited the fixture and dispatched Ctrl+S. The source on disk contained exactly the expected Java text.
3. **Companion save:** the sibling `.java.html` on disk contained the bold markup and image from that edit.
4. **Reopening:** after closing and reopening the custom editor, the fresh webview returned exactly the saved rich markup and plain text, without reinserting them.

## Other checks and differences

### Remote content control

File-based HTML/text insertion, ID-based inspection/update/removal, content and
document queries, and acknowledged disk saves are documented in
[REMOTE_CONTROL.md](REMOTE_CONTROL.md). Browser checks pass, including failed
reads, invalid inputs, scoped element access, undo and save error replies. The
live VS Code test now also uses real TCP/client calls to insert UTF-8 files,
inspect content, test a save failure, save source/companion and reopen them.

### Recent standalone additions

- Ported `commands`, `resetCommandBaseline`, `quickfixGitHubDiff`, `snippetToGetGithubDiffContent`, `exportGeminiToLatex` and `geminitolatex`. The older `fixGitHubDiffLayout` was already present.
- The command catalog includes closure-local editor functions, JS Cmd aliases, dynamic plugins and optional browser namespaces. The extension host supplies function names from the production editor script because the functions are not globals as they are in standalone.
- Node: 32 tests pass, including catalog filtering, callable entries, dynamic registration, namespace depth, cyclic/restricted objects and baseline reset.
- Browser: exercised through JS Cmd; GitHub table/plain diff cleanup, source projection, persisted inline colors, snapshot undo and non-diff no-op; Gemini inline/display math spanning formatting, currency dollars, code, clipboard dispatch and unchanged ordinary export all pass. The existing standalone interoperability checks also pass.
- Live VS Code: registration, source/companion save and reopen pass in the disposable test profile. Browser clipboard assertions stub the clipboard writer; they do not certify real OS clipboard permissions or physical shortcut routing.

- `npm test` runs the dependency-free Node suite. `npm run test:browser` needs Chrome/Chromium/Edge (or `CHROME_PATH`) and Java for the bundled PlantUML jar. It exercises the production webview with a test VS Code message bridge, and loads a generated extension companion through the standalone application's actual file input and clicks its note.
- Import deliberately inserts at the current selection and keeps the VS Code document identity. It imports inline formatting and common presentation declarations, not application scripts, external stylesheets or a full browser CSS cascade. Explicit export uses a save dialog; normal Ctrl+S still saves the source and its sibling layer.
- Synthetic key events verify what happens once the event reaches the webview, not physical key routing under every VS Code keymap. Camera/microphone permissions and real clipboard behavior should be checked on the target desktop. S3 and MathML cleanup remain deliberate exclusions.

### Standalone exact source + rich companion in one download

In `spectralMultiCursor.html`, choose **Source file → Open exact source**
or bind an exact local source to the current rich view. **Download
verified pair (ZIP)** creates a single portable archive containing
the exact source basename and its conventional `.html` companion.
The companion is constructed from the same exact source bytes and
current rich tree (including notes, styles and supported static media),
not from an independently saved or guessed source. For annotation-only
changes the original UTF-8 bytes are retained. For actual source edits,
inspect the original and proposed source in the local review dialog
and explicitly approve the pair download; source and rich snapshot,
style and name are rechecked after approval. The current binding/draft
remains unchanged, the browser has only requested a download, and
nothing is claimed overwritten on disk. Extract to a separate folder
for review. The standalone separate verified source and unchanged
companion downloads remain available. Portable filename/size limits,
strict exact UTF-8 and source projection checks apply; unsafe or
unverifiable snapshots refuse rather than guessing. No external ZIP
library, network or filesystem write authority.

### Portable verified-pair read-back (1 January 2027)

After downloading the verified pair in standalone, select **Verify downloaded pair (ZIP)**.
This read-only local check accepts only the exact two-member stored archive produced by
the portable writer, validates CRC, source bytes, matching filenames, canonical metadata
and complete ZIP framing, then independently projects the unframed rich fragment in a
detached inert template. It does not open or rebind the editor, install styles, dispatch
authored handlers, load a general ZIP or authorize arbitrary imported HTML. The current
draft is untouched. Large synthetic fixture and headless model tests passed; actual
browser parsing and native Edge smoke remain separate.

### Portable exact-pair opening (1 January 2027)
**Open verified pair (ZIP)** now handles the narrow default-wrapper source + native note case, distinct from read-only verification. Only closed literal text/BR and exact native note carriers are reconstructed; archived styles beyond the existing trusted default and unsupported rich content refuse the entire opening. No authored handler or arbitrary markup is made live. Explicit confirmation and exact document-change checks precede adoption. The prior rich draft and exact bound source evidence remain recoverable; a failed adoption restores old live node identities, history/selection, binding and appearance. Notes receive the local note callback. Real browser/Windows smoke remains outstanding; broader media/style reopening is a subsequent capability.

### Portable typed AI notes and canonical static diagrams
The closed opener now also accepts canonical typed native note identities (explicit button type) and literal advisory note context and anchor declarations. Static SVG, including styled explanation SVG, is accepted only when the shared data-only parser verifies exact canonical geometry, and recreated with the shared typed SVG constructor. No authored active markup or CSS enters the editor. Exact note/declaration, diagram ID/markup and ordered material positions are checked, and duplicate IDs/aggregate limits/unsupported types refuse. Actual offline annotation batch → portable pair → guarded open → reexport is covered in the headless controller; native browser rendering remains to verify.

### Portable canonical PNG and PCM audio
The closed pair opener admits only the existing fixed typed raster and PCM carriers, with exact byte/attribute evidence and independent bounded native deflate scanline validation for PNG before any actual image node is created. Audio is fixed valid PCM with local manual controls, not autoplay or remote media. Aggregate bounds, ordered rich identity checks, draft recovery/rollback and stale asynchronous preflight guards remain. Actual offline mixed multimedia batch → conventional/ZIP pair → guarded opening → exact reexport covered by the headless controller. Native browser presentation needs the optional real browser smoke.

### Portable closed inline highlighting and passive references
Safe bounded nested inline presentation and basic DIV/P rows now preserve literal structure, styles, ordinary source IDs and independently checked source projection. A closed root style may be restored while the existing trusted base CSS is retained. CSS outside the explicit grammar, remote/hidden/positioned content, unknown classes, active attributes, unsupported tags or identity collisions refuse the entire opening. Canonical typed passive reference buttons use the existing local inspection semantics and no external navigation. Actual conventional pair + exact reexport with highlighted code, note style and passive reference passes the model; native GUI verification remains separate.
