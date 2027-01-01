# Spectral Web Rich Editor for VS Code

This is the HTML-native alternative to `Spectral_vscode`.

The important design choice is that the rich layer is not a JSON-HLT model. It is the Spectral HTML representation itself:

```html
<div id="editor" class="editor" contenteditable="true">
  ...
</div>
```

For a source file named:

```text
Myclass.java
```

the extension saves:

```text
Myclass.java
Myclass.java.html
```

`Myclass.java.html` contains a Spectral-style `#editor` div, inline style/script support, the text popup, and metadata. Loading reuses `#editor.innerHTML` directly.

## Start here: Spectral Workbench

Open the native Command Palette (**Ctrl+Shift+P**) and select
**Spectral Web: Open Workbench**. [Workbench quick-start](WORKBENCH.md)
groups editor actions, visual diff/merge, source proposals and narrow
secure AI augmentation sessions. The individual commands are still
available. No remote commands or permissions are created by opening the menu.

## Review and insert literal source locally (unsaved)

When an AI prepares a separate literal insertion-items JSON file, you can now
apply a small verified proposal to a clean open named Spectral rich editor:
**Spectral Web: Review and Insert Literal Source (Unsaved)** from the Command
Palette or Workbench → Source proposals. This is a **local human-confirmed**
command, not a SIP listener capability. It does not execute the inserted code.

Keep Auto Save off and save/review both layers first. The default uses the
conservative exact raw projection with no expansion of existing rich/named
scopes. Choose the JSON, inspect every literal addition and the
original/candidate source hashes in the native confirmation, then choose
**Insert in unsaved editors**. One undoable native source insertion and a
verified rich preview preserve the original note/media identities, their
order and exact anchors. Both saved files remain unchanged; explicit rich
Ctrl+S is a separate decision. A private local recovery directory contains
the exact original pair, JSON, candidate source and prepared editor fragment.
Cancel or an unverified snapshot/position leaves the editors untouched;
if a native or rich receipt is uncertain, keep both editors and recovery,
and review or use native Undo rather than automatically retrying.

Bounded scope: 1–16 source-only items, up to 4 KiB of added UTF-8 and a
complete modal preview (no clipping). If and only if the initial proof
specifically refuses an existing scope or legacy raw projection, the native
command offers a separate explicit **Review same-line source scope extension**
or **Review unique legacy source positions** choice. The broader scope is
still narrow: one existing recognized source-line or non-atomic formatting
span may extend on its original line, keeping its exact own tags, existing
styles, IDs, order and all nested original enrichments; no new newline inside
that scope. In a legacy normalized view, exact source bytes remain authority,
only uniquely proved original source and raw renderer positions qualify.
Both modes require the actual browser-prepared HTML to equal the exact
independently planned serialized candidate, plus raw/projection/identity
transport proof. No silent fallback or annotation scope changes. Ambiguous
hidden positions, arbitrary structure/link scopes, changed declared contexts,
independently edited rich drafts, dirty source, stale companion or listener
refuse. Larger and unsupported proposals can still be inspected and exported
as a separate isolated pair. See [the AI guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md)
for literal JSON examples and the distinction from remote SIP.

## Stage AI-proposed source through the structured client

**Start SIP Source Proposal Session** grants only staging one bounded literal
source proposal, not remote editing, code execution, source inspection or Save.
Use the Node or Tcl client and `source.propose` (see the [AI guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md)).
The response explicitly states pending local review. **Review Incoming Source
Proposal** stops/revokes that listener before showing locally approved exact
source insertion review for the same unchanged bound document. Explicitly
choose the local mode and approve the full modal; no implicit Save. Cancel,
expiry, changed file identity/source/rich revision all refuse safely. This is
not a new grant for the Tcl/Tk editor or existing rich explanation sessions.
Tcl command client proposal receipt verification uses the fixed shipped local
Node digest helper; ordinary Tcl client commands retain their previous runtime.

## Source-safe clipboard

Ordinary rich Copy and line yank/delete keep rich HTML and plain source separate.
[Source clipboard design and limitations](SOURCE_CLIPBOARD.md) explains the guarantee,
including selections within diagram labels and the legacy renderer's byte-fidelity limit.

## Explore the k-d tree example

Why can a nearest-neighbor search for `(6, 2)` skip two of the five points?
Compare the source in [kdtree.js](../../kdtree.js) with the illustrated walkthrough in [kdtree.js.html](../../kdtree.js.html).
Open `kdtree.js.html` locally in a browser and click the **N** buttons for notes.
To explore it in VS Code, keep both files together and open `kdtree.js` with **Spectral Web Rich Editor**.

[SPECTRAL_CODE_WALKTHROUGHS.md](../../SPECTRAL_CODE_WALKTHROUGHS.md) explains how to add diagrams,
highlights and notes while preserving the source code. The guide's Node.js example,
[companion.cjs](./companion.cjs), illustrates the branch-skipping test with one highlight, one SVG and one note.

To try it, copy only `kdtree.js` into a new `demo` folder beside `companion.cjs`.
From the folder containing the script, run

```sh
node companion.cjs demo/kdtree.js .
```

The final `.` selects the local extension's HTML builder. Omit it to use the standalone
version. The script creates `demo/kdtree.js.html` and refuses to overwrite an existing file.

## Current Scope

- Opens a source file in a VS Code custom editor.
- Converts initial plain text to Spectral-style escaped HTML with `<br/>` line breaks.
- Treats `#editor.innerHTML` as the canonical rich layer.
- Converts `#editor` HTML back to plain text using the same recursive rules as `html2text.js`.
- Supports bold, italic, underline, clear formatting, seven Spectral highlighter colors, notes, attachments, and double-click word highlighting.
- Rich editor `Ctrl+S` follows guarded source/companion saving. Ordinary plain-editor `Ctrl+S` saves source without destroying rich enrichments. An open, clean rich editor automatically attempts a verified preview refresh (or on returning to a hidden rich tab). See the conflict choices below.

### Audio in visual review

Native visual diff and merge panels can compare canonical embedded PCM WAV
annotations and the known passive native Java Sound voice-recording WAV profile using independently validated, bounded waveform envelopes, duration,
sample rate, channel count and payload SHA-256. Short verified clips can be
played explicitly using a new local data-only native audio control (no
autoplay and no external URL). Larger verified clips show waveform and
metadata without copying playback bytes to the review panel. The native
16 kHz mono G.711 μ-law voice profile is arithmetically decoded to a strict
PCM preview instead of loading the original audio codec; both original and
decoded PCM digests are shown. Other unknown/noncanonical, external, forged
or unsupported media stay inventory-only;
original companion and source bytes are not modified. Review budgets cap both
validation work and playback payloads, including late diff-change pages.

Where both versions have verified audio, the change card distinguishes
identical embedded audio payloads from identical decoded PCM. With matching
duration, rate and channels and two short verified playback previews, it
also shows how many aligned 16-bit samples differ, the largest absolute
sample difference and RMS difference. Waveform-only comparisons label peak
differences as advisory, not proof of equal recordings. Clips with differing
timelines are not compared sample-wise. Merge review shows the corresponding
ancestor/left/right comparisons for competing audio annotations. Playing a second
preview pauses the first, and closing or hiding a preview pauses it; nothing
plays automatically.

### Plain source and rich view: automatic reconciliation

- **Refresh shortcut:** with the rich tab active, press **Ctrl+Alt+Shift+R** (macOS Cmd+Alt+Shift+R), or run **Spectral Web: Refresh Rich View from Saved Source**. This retries the same checked reconciliation without closing the tab, saving either file, or discarding a rich draft. Save the plain source first. If the rich view was already current, it stays untouched.
- **Clean open rich view:** save the plain source. Spectral attempts to reconcile the current rich view with the saved source and refreshes the preview only if the source, companion, annotation anchors, and actual live webview snapshot all verify. A hidden tab is reconciled when visible again, including when its opening snapshot arrives late. A previously reconciled clean preview can refresh again without prematurely saving its companion; unresolved or semantically uncertain opening previews still require review. For a genuine whole-line append, Spectral can use independently replayed native, version-bound change ranges instead of guessing between duplicate lines. Every original annotation, opaque element and source-line ID must retain its logical position in the detached and accepted preview; passive empty trailing layout rows can keep their original IDs at the preceding source boundary. For native whole-line interior insertion/deletion with exact flat or single-container layouts, bounded unchanged-origin runs distinguish otherwise identical duplicate source lines. In a verified multi-section layout, bounded pure native whole-line interior insertions can resolve each editable child boundary independently against the original HTML and preserve every original serialized byte. All cuts must prove unique and nonoverlapping; one ambiguous or context-invalidating cut prevents a partial refresh. The detached proof transports all original raw anchor ranges, including intact hidden intervals; deletion or a nonunique cut is not guessed. An otherwise clean textual candidate may be used only when its native atom transport proof independently verifies in the supported insertion path. The detached preview must retain exact raw and projected source anchors, original payloads and declared local context; touched or ambiguous identities remain open for review. If the event evidence is incomplete, or any content/anchor proof fails, the ordinary conservative merge/review path remains in force. The saved HTML companion is not changed until explicit rich-editor Ctrl+S.
- **Independently edited rich view:** Spectral preserves the draft and offers **Merge saved source into rich draft** (only when the rich source projection still matches its starting source), **Keep rich draft**, or **Review rich version**. A merge retains independent notes and other safely anchored rich changes; an ambiguous or changed anchor leaves the view untouched for review.
- **Both source views independently edited:** choose **Review combined version**. Spectral uses the last synchronised logical source as ancestor, the exact saved plain source and the guarded reconstructed rich source. Nonoverlapping edits compose in a candidate; overlapping source groups require explicit ancestor/plain/rich choices after showing the complete exact alternatives. Repeated/ambiguous alignment, stale copies, unsafe projection or displaced/semantically stale annotations refuse the combined preview. The new same-directory `.spectral-live-review-…` folder contains exact isolated input copies, a source review, and (only if verified) `combined-source.txt` plus its paired HTML and receipt. The native source diff compares saved plain source with combined source; **Review combined rich layer** opens the existing inert visual diff of rich draft versus combined pair. This preview deliberately does not replace either editor or save either original. Keep the review folder until done. If you explicitly choose **Use combined version in unsaved editors**, with the original rich tab visible and VS Code Auto Save off, Spectral checks the original and isolated versions again, probes the candidate in detached HTML without touching the live view or undo history and verifies exact annotation/opaque payloads and same-source anchor positions, performs the version-bound undoable native source-buffer edit, then verifies a generation/epoch-bound rich preview replacement. Only a fully confirmed result re-enables rich editing/saving; nothing is automatically saved to disk. Mixed or non-native line endings remain isolated. If a further change, refused or uncertain rich result interrupts the operation, the source buffer may contain the intended unsaved candidate while the rich editor remains conflicted. Inspect or undo the native buffer and reopen/review; the original and combined isolated copies and latest observed rich draft stay recoverable. A successful adoption creates a separate local adoption receipt; explicit rich Ctrl+S is still the commit point. Use Review rich version separately if you want to uphold just that version.
- **Uphold the rich version:** choose Review rich version to open a native source diff of two isolated, verified copies. If you choose **Use rich version in source buffer** after reviewing, Spectral rechecks the source and rich snapshot, then makes an undoable version-bound edit of the native unsaved source buffer. Auto Save must be off. Nothing is implicitly saved. Review and save from the rich editor to commit source and companion.
- **Conservative refusal:** an unverified projection, changed companion, open note/media popup, concurrent edit, stale reply, or insufficiently unambiguous annotation anchoring prevents a live replacement. A saved original and any captured rich draft remain recoverable. Finish any active dialog or media operation and use the refresh shortcut to retry; close and reopen for the existing reconciliation/review workflow if needed.

- **Asynchronous insertion safety:** media/SVG/attachment/file chooser, delayed file or clipboard reads, indexed host-file insertions and PlantUML rendering hold a local generation/DOM-epoch lease and retain an exact original target. Clean automatic refresh is deferred/refused while a valid mutating operation is pending. A changed, detached, expired or superseded target is refused with a retry message; late results cannot choose a fresh caret. Cancel, error, abort and timeout release their leases. The older line-wise clipboard command that rebuilt plain HTML now refuses enriched or structured editors instead of stripping their rich material; use ordinary paste for those documents. Native/browser recording permission and conversion remain busy until completion. If a completed recording can no longer be inserted at its original target, use the visible **Insert retained recording at caret** action after choosing a location. The editor retains the captured media in memory and attempts a separate, verified local `.spectral-recording-recovery-…` media file (bounded supported audio/video containers up to 32 MiB); it never writes source or canonical HTML. Keep the editor open until reinserted or a separate recovery copy is confirmed. This is a local recovery action, not a new SIP command.
Preview refresh never evaluates remote commands and does not extend SIP capabilities. Prior rich editor undo/range history belongs to the old source and is reset only after a verified preview replacement; pending rich editing operations prevent replacement. Source bytes (including BOM, whitespace and line endings) are not rewritten by automatic refresh.

This is intentionally a separate project from `Spectral_vscode`. That project explores a structured JSON-HLT model. This project explores the faster path: keep compatibility with `spectralMultiCursor.html` so functions from that file can be moved over incrementally.

## Insert an audio recording

When running from a source checkout, build the Java helper once with `npm run build:audio`
in this folder (Maven and a JDK are required). Packaging the extension builds the
helper automatically. Recording uses desktop Java from `JAVA_HOME` or your PATH.

1. Put the caret where you want the player. A selection stays intact, with the player inserted after it.
2. Press **Ctrl+L**, choose **Record audio** on the **Ctrl+B** toolbar, or run **Spectral Web: Insert Audio Recording** from the Command Palette.
3. Choose **Start recording** to use the default microphone. In the Java dialog, choose **Stop and insert** or **Cancel**.
4. Use the inline controls to listen. Press **Ctrl+S** to save the WAV inside the companion HTML. The recording travels with that file, leaving the source code free of audio markup.

Use **+ Media** to embed a recording from a file instead.

## Recent standalone commands

For supported AI/TCP augmentation, prefer the [typed SIP/1 runtime](SIP_RUNTIME.md)
and [AI Command Client Guide](../../spectral-protocol/Spectral-AI-Command-Client-Guide.md).
Workbench offers the narrow typed sessions and a separate current-name Save grant.
The [legacy remote control prototype](REMOTE_CONTROL.md) evaluates received code
when deliberately enabled; it is unsafe and is not a production fallback.

Use these from **JS Cmd** (`Ctrl+Q`):

- `commands("diff", { includeBuiltIns: false })` lists matching editor commands, aliases and registered plugins. It also accepts `maxDepth` and `format: "names"`, `"tagged"`, or `"entries"`. `resetCommandBaseline()` resets the comparison baseline.
- `snippetToGetGithubDiffContent()` returns the browser DevTools snippet for copying GitHub's diff container.
- `quickfixGitHubDiff()` snapshots and rebuilds pasted GitHub diff tables or plain diff lines into colored, readable lines. `undo()` restores the snapshot. The existing `fixGitHubDiffLayout()` repairs the table layout without flattening it.
- `geminitolatex()` copies Gemini-style content as LaTeX, preserving dollar-delimited formulas across inline formatting. `exportGeminiToLatex()` returns that text without copying or changing the editor. Ordinary `tolatex()` keeps its existing behavior.

## Development orientation

Future Codex sessions should read these files first:

1. `DEVELOPMENT_LOG.md`
2. `DESIGN.md`
3. `TESTING.md`
4. [Parity plan](PARITY_PLAN.md) and [implementation tracker](PARITY_TRACKER.md)

Then inspect:

1. `extension.js`
2. `media/editor.js`
3. `media/editor.css`


## Visual diff/merge

Experimental command **Spectral Web: Open Visual Merge Review**
(Ctrl+Shift+P) opens a separate three-way VS Code webview. Choose
ancestor/left/right source and Spectral HTML pairs, compare source
and enrichments separately, resolve explicit conflicts, verify the
complete result and optionally export to a new directory with
separate local approval. Safe SVG thumbnails display only a bounded
validated subset; original multimedia stays intact. See
[VSCODE_VISUAL_MERGE.md](VSCODE_VISUAL_MERGE.md) for the user workflow,
security limits and native test status.

**Spectral Web: Open Visual Diff Review** (Ctrl+Shift+P) compares two saved source/HTML pairs without an ancestor. The visual diff has separate raw source and semantic rich changes, matched-context/ambiguity review, filters, and native navigation to verified original source anchors. Both review commands can display bounded safe re-encoded PNG previews and inert decoded-byte identity/size/MIME evidence for supported embedded downloads and videos, without opening or playing the originals.

For normal prog.java + prog.java.html companions, use **Spectral
Web: Compare Conventional Source/HTML Pairs** or **Merge Conventional
Source/HTML Pairs**. Select just the two sources (or base/left/right),
then explicitly confirm the checked, displayed companions and snapshot
fingerprints. This is a faster entry to the same read-only visual
review and separately approved isolated merge export. Known stale or
unsupported companions never get silently paired: use the original
four/six-file commands for explicit selection and review. The Review &
merge section of the Spectral Workbench includes both fast paths.


### Complete annotation review checklist

Use node spectral-merge-annotation-audit.cjs with the same six saved
inputs and verified combined merge choices to obtain every output
annotation's construction evidence and an unreviewed checklist, then
check declared decisions against a fresh exact recomputation. See
[ANNOTATION_REVIEW_AUDIT.md](ANNOTATION_REVIEW_AUDIT.md). This read-only
audit is independent of export approval; declarations do not certify
authorship or correctness. The verified visual merge panel also has
Save complete annotation audit and Check review declarations controls
for the same exact native-file workflow.

For everyday before/after review, the separate
spectral-diff-annotation-audit.cjs and Visual Diff panel cover all
matched, changed, added, removed and unpaired ambiguous annotations
with exact four-input binding and the same declaration-only checklist.

If a user-selected Visual Diff/Merge review becomes stale, save or review the
originals and choose **Start fresh review of these files**. This avoids picking
every input again, but does not silently apply old merge decisions to new bytes.
A new native path/hash confirmation is required, and conventional pairs must
still verify. See VSCODE_VISUAL_MERGE.md.

Produce a private static two-way visual comparison outside VS Code with
`spectral-visual-diff-page.cjs LEFT.html RIGHT.html --left-source LEFT.js --right-source RIGHT.js --output NEW-report.html`.
The explicit new file cannot overwrite existing source or companions. See
SEMANTIC_DIFF.md; share reports containing source and notes intentionally.

For a private offline visual snapshot from pinned Git history or saved worktree
against a baseline, use `spectral-git-visual-diff-page.cjs` (output outside
repository, no Git/source writes). See SEMANTIC_DIFF.md.

### Explicit rich save and refresh shortcut
Press **Ctrl+Alt+Shift+R** (macOS **Cmd+Alt+Shift+R**) while viewing a
saved plain source to open/reveal its matching rich editor and request a
safe refresh. The same shortcut refreshes an active rich editor.
Save a dirty plain source first; refresh never silently saves it.
Ordinary plain Ctrl+S still saves only the source. Press **Ctrl+S in the
rich view** to commit both representations. If the plain source has
competing changes, the native confirmation offers the rich version
with exact saved-source, unsaved-buffer, old-companion and rich-draft
recovery copies. Cancel leaves the originals untouched. A missing
named source is exclusively created from verified rich content.
The existing typed remote Save and legacy request/response save do not
get this local human override. Review any partial-save warning and
keep the recovery files.

### Opening a standalone saved HTML companion
Select a proper saved Spectral HTML companion (for example
`prog.java.html`) and use **Open Rich Editor** or the refresh shortcut.
If its adjacent source already exists but differs, this explicitly
selected companion opens its own verified rich content without
overwriting either file. Rich Ctrl+S then provides the deliberate
rich-first save with recovery. If the source is absent, Spectral opens a
dedicated HTML-only rich editor without creating a backing file. Edit the
rich document as usual, then press its **Ctrl+S** (or use **Save Rich
Layer**). This explicitly creates the adjacent suffixless plain source
and commits the companion; when successful the normal paired rich editor
opens for subsequent edits and source-save reconciliation. The exact
stored source and its hidden whitespace/line endings are retained where
the renderer's inverse is unambiguous. Ordinary standalone browser
exports, including legacy unmarked exports with one structurally verified
editor div, can also open in this mode; their initial source is
HTML-derived logical text, not verified compiler bytes. For an unmarked HTML file
with a generic editor ID, the local mode dialog distinguishes **Open HTML markup
as source** from **Open as standalone Spectral HTML**. The former edits the HTML
code itself, the latter verifies the editor layout, and Cancel opens neither.
No mode creates a suffixless source on opening. No path from HTML metadata is used. A competing source
created while the HTML-only editor is open, external companion changes,
dirty input buffers or unverifiable source edits prevent replacement.
Recovery copies of the original HTML and saved draft are created only
during an explicit Save. A verified original bound companion shell is
preserved on the first Save (including outer styles; only editor content,
plain-text metadata and an existing save timestamp are updated). Custom
outer styles are not injected into the trusted editing view, and later
normal rich saves use the standard shell. If the original shell cannot
be verified, the HTML-only editor explicitly warns before Save that
the new companion will use the standard shell and original outer content
will remain only in the recovery copy. Before Save, the HTML-only draft
is in memory; an asterisk in the tab title denotes changes from the actual
opening snapshot. Save desired changes before closing. Remote Save,
native source proposal/session operations, and automatic plain-source refresh are
unavailable until the first successful paired save. Opening from an
ordinary plain source retains the normal reconciliation workflow.

### Reading notes in rich diff / merge review

Click any visible note button in either pane, even when the note is unchanged.
Its literal content appears in a floating, dismissible popup. A verified
opposite note is shown beside it; an unpaired note is shown on its own.
**Compare selected notes** (or **Read selected note**) opens the same popup
for the selected rich change. This works in the two-way and standalone
HTML views, and in both the branch and ancestor/merged-output rows.
Close or press Esc to return to the same review position. Note content
is inert plain text; very large or unsupported bodies are explicitly
marked as excerpts or unavailable, with original files unchanged.

Native TSV notes use a bounded, inert table in the popup when the complete
note is available. **Show literal TSV** displays the exact original text
including empty cells, tabs and line endings; **Show table** returns to the
visual grid. Large or partial notes remain literal-only, explicitly labelled.
HTML-formatted notes are displayed as literal markup rather than executed.

### Large-source performance benchmark (read-only)

From this extension directory, run:
`node --expose-gc test/benchmark-large-source.cjs path/to/source.cpp`

It measures source projection and reconciliation for a small simulated
insertion, checks exact replay, and reports the size of the native edit range.
It does not write the source or print source text. This is a host-side
benchmark, not an end-to-end measurement of your VS Code GUI.

### Large-document highlighting
Double-click and regex searches keep real saved rich highlights. Bulk searches avoid a full-document normalization and per-hit general range extraction; the explicit Normalize command remains available. Search listings show all hits across pages of 200 and construct a verified navigation range when a result is clicked. A local read-only operation-count check is available as `node test/bulk-highlight-tests.js path/to/source.cpp`; it runs an editor DOM model, not a native browser benchmark.

### Large rich-review inventory diagnostics
The semantic inventory uses compact, projection-checked typed source origin offsets rather than per-character objects; the exact anchor/ambiguity and source-byte-coordinate semantics are unchanged. Optional `node --expose-gc test/benchmark-rich-inventory.cjs path/to/source.cpp [reference-extension-folder]` generates a synthetic rich layer in memory and reports wall time, heap and array-buffer deltas, annotation count, and complete inventory result hash without printing or writing the source. This measures the host inspector, not the VS Code webview UI.

### Large plain-to-rich reconciliation diagnostics
The conservative layout probes now reuse one input parse; the candidate is independently projected and verified as before. Optional `node --expose-gc test/benchmark-plain-to-rich-reconcile.cjs path/to/source.cpp [reference-extension-folder]` measures a synthetic in-memory middle-line insertion with distributed notes, prints only counts, hash and timings, and never writes the source. Ambiguous annotation placement continues to require review.

### Large source native line identity
Exact versioned native whole-line change proof supports up to 50,000 lines within unchanged 2 MiB source, event and work limits. This preserves notes on original repeated lines without matching by ordinal when the exact native change proves their identity. Touched or ambiguous notes remain review-required. Full identity verification may take longer than a textual fallback on large sources. Optional read-only `node --expose-gc test/benchmark-native-line-proof.cjs path/to/source.cpp [reference-extension-folder]` measures synthetic exact native insertion and prints only result counts, status, timing and digest.

### Portable standalone passive reference inspection

The standalone `spectralMultiCursor.html` now embeds the same exact canonical
passive-link recognizer as SpectralWeb. Open a saved rich document exported
by the extension or copied to the standalone editor; a normal human click
on a canonical Spectral passive-reference button displays its literal label
and exact HTTPS or editor-ID target in a read-only popup. For an editor ID,
the popup reports whether one exact target is present, not a guessed match.
This portable inspection deliberately does not navigate or open an external
URL. Duplicate identities or malformed typed-link lookalikes refuse;
synthetic/modifier clicks never display a popup, and the reserved button
click handler prevents its authored click action. It is not a general
sanitizer for arbitrary imported HTML. Canonical markup stays untouched
through exact source binding and companion download, and the reference label
never becomes compiler source. No remote grant or standalone listener is
introduced.

**Create a passive reference in the portable standalone editor:** choose a
caret or selection in editable code, then click **+ Reference**. Enter a
literal label and literal HTTPS URL or `#exact-editor-ID`. The dialog
holds the original collapsed selection endpoint and one-shot document/DOM
epoch lease; changes, expiry, closed rich controls and invalid/ambiguous
targets refuse. Internal targets must already be unique. The shared
canonical constructor uses a fresh secure ID. A detached insert/reparse and
inverse prove that the exact compiler-source projection and every unrelated
rich byte are preserved. The live insert must match that exact preview,
and an uncertain failure only removes its own node; retain recovery and
inspect if exact rollback cannot be proved. Normal undo gets one checkpoint.
No URL opens, and there is no remote command or Save grant. Save/download
the rich and exact source files as usual.

### Measure actual VS Code highlighting responsiveness locally

For a large source file such as SmSurface.cpp, open its rich view,
press **Ctrl+B** to show the toolbar if hidden, and open **Options →
Start performance diagnostics**. Double-click a typical code word
and run a normal regex/highlighter search. Allow the view a moment
to finish its deferred rich-change serialization after each action.
Choose **Stop performance diagnostics**, then **Show performance
report**. Copy the read-only JSON if you want to share the numbers.

This is an explicit, per-webview, default-off local measurement.
It stores only the most recent 32 fixed operation names, elapsed
integer milliseconds and bounded match counts (where applicable):
`double-click-highlight`, `regex-search-highlight` and
`rich-change-serialization`. Two animation frame opportunities are
an estimate of visible scheduling progress, not actual compositor
paint or host synchronization completion. Null means unavailable;
hidden, stopped, reset and evicted frame callbacks do not report
later. No source, searched word/regex, filename, path, document
identity, absolute timestamp, telemetry or automatic sharing.
Starting again clears the previous local measurements. Collecting
or viewing diagnostics never changes the editor's source or rich
data; finish/cancel any currently open note edit before viewing.

### Rich-save status and double-click word highlighting

The rich view now has a separate always-visible persistence indicator.
A rich-only edit (notes, styling, diagrams) can leave compiler source
unchanged, so VS Code's ordinary TextDocument unsaved dot alone cannot
represent it. **● Unsaved rich changes** appears immediately, and the
rich tab title is marked after the host receives the edit. A confirmed
explicit rich Ctrl+S clears the marker only for the exact saved
generation and mutation epoch; cancellation, error, stale acknowledgement
or newer edits stay unsaved/review-required. An opened source with no
companion is labelled source-only. A reconciliation preview explicitly
needs Save. No artificial source edits to force the native dot.
VS Code's own **M** signifies a Git-modified file, independent of disk
Save (see [VS Code staging and committing changes](https://code.visualstudio.com/docs/sourcecontrol/staging-commits)).
Do not commit or otherwise alter a repository merely to dismiss M.

A real double-click now resolves a clicked source token by caret hit
and its actual text rectangle if native word selection is collapsed,
missing or still points at the preceding word. The normal native
verified selection and configured phrase/punctuation/hyphen/connector
modes remain available, including selectable diagram text. Whitespace,
unrelated/stale selection, editor controls, cursor insertion mode or
a third click must not invent a word.

Opening a large new source shows a loading message before companion
read/initialization and validates the generated flat text/BR DOM in
one read-only pass. It avoids redundant control hydration and a second
initial projection; existing rich or unexpected markup uses the
ordinary verified path. Exact source/companion checks remain intact.
Native desktop startup timing and real mouse routing still require
the Windows user smoke check.

### Compare two selected files directly from Explorer

Select exactly two saved files in the VS Code Explorer (Ctrl+click on Windows/Linux, Cmd+click on macOS), then right-click the file you want on the left. Choose **Spectral Web: Compare Selected Source Pairs** when each selected source has a conventional suffix `source.html` companion, or **Spectral Web: Compare Selected HTML Files** when the selected files are standalone Spectral HTMLs. No individual file pickers are needed. An explicit native confirmation identifies the exact left/right paths and digest prefixes; only then does the existing verified read-only visual review open. The HTML-only route derives logical source from the two saved editor layouts, with no independently authoritative plain-source assumption. Unsaved, changed, nonlocal, malformed or physically aliased selections are refused instead of guessing. If either command reports that the selection is not two distinct files, use the existing palette commands and select the inputs explicitly.

### Local startup timing for a slow first rich opening

For a large named plain source file (such as a C++ file), close its existing rich view, focus the plain source tab, and run **Spectral Web: Open Rich Editor with Local Startup Timing** from the command palette. This one-shot command follows the normal verified opening path and does not save or change either file. It does not measure HTML-only/companion openings; those use the ordinary open command.

Once the editor is responsive, run **Spectral Web: Show Local Startup Timing Report**. A local read-only Output panel displays fixed phase offsets in milliseconds: host command/target/companion/state/HTML handoff, actual verified host snapshot acceptance, and separate renderer main-script parse/DOM/projection/snapshot/handler offsets. It also records the source character-unit count and whether the companion was absent, present or required review. If readiness was never accepted, the report stays incomplete rather than claiming the editor was ready. The two process clocks are independent; the offsets are not compositor paint times, and auxiliary scripts/plugins are outside the main-script timing. If the extension host is blocked, the report command itself may have to wait until it is responsive.

Measurements are disabled for ordinary opens, never saved into source/HTML, never sent by remote command clients or telemetry, and only the last explicitly requested opening is retained in memory until the extension host restarts. No source, filename, path, query or generation identity appears in the report. If you share the report for troubleshooting, you choose to copy it yourself.

### Smaller first-open transport for large plain sources

When a large (at least 262,144 UTF-16 code units) clean named source has no saved HTML companion, and the direct plain-layout generator observed the same source and native document version that the provider is about to open, the host keeps its normal generated rich snapshot but omits the redundant copy of that markup from the webview startup payload. The renderer derives the same escaped text/BR layout from the exact source and independently verifies its actual DOM projection before acknowledging readiness. Existing rich companions, changed/dirty sources, review-required previews, HTML-first and smaller sources retain the existing full-markup transport. No saved format or source-authority change.

### Review a real Git merge conflict from the index (offline CLI)

When Git marks **both** a named source and its conventional `source.html` companion unmerged, Spectral can capture their actual index stages 1 (base), 2 (ours), and 3 (theirs). This reads six verified immutable Git blobs, not the conflict-marked working files or guessed HEAD/MERGE_HEAD names. The stage 1 blob may be a synthesized merge base; it is not a claimed common-ancestor commit.

From this extension folder, run (choose an output location outside the repository if saving the offline HTML page):

```
node spectral-git-index-review.cjs --repo "C:/Git/my-project" --source "src/example.cpp" --page > conflict-review.html
```

Open the generated local page, review source conflicts, download **index-conflict-choices.json**, and rerun:

```
node spectral-git-index-review.cjs --repo "C:/Git/my-project" --source "src/example.cpp" --choices index-conflict-choices.json --page > conflict-review-next.html
```

After source choices, repeat for any rich annotation choices. The resulting page can display a verified exact candidate as inert text. It never applies the merge, stages files, writes source/companion, invokes a merge driver or makes a commit. The command rechecks selected index stages before returning; an old choice manifest is refused if the exact stage identity changes, and a missing stage, stage 0, symlink/submodule, renamed or nonconventional path is not guessed. Use `--json` for the exact review/outer choice template or `--audit` for bounded audit output. Native VS Code preview and deliberate isolated offline export are described below; applying to the repository remains separate.

### VS Code preview of actual Git index conflicts

Choose **Spectral Web: Review Git Index Conflict** from the command palette or the source file's Explorer context menu. Select the explicit local worktree root and confirm the repository-relative source path; the conventional .html companion is specified automatically. A native confirmation lists both exact paths and all six stage blob IDs before the semantic review opens. The panel supports source choices followed by rich annotation choices, recomputed against the captured inputs and rechecked against the live selected index before and after each round. Focusing or checking the panel after a stage changes invalidates the preview.

The native index panel never navigates into mutable originals, saves an audit file, stages, resolves Git or alters original source/companion. Once the verified output is complete, the parent panel offers separately approved isolated export only. The offline CLI remains available for an audit or portable preview. Use **Open rich merge layout (experimental)** to inspect the faithfully rendered stage layouts and apply bounded conflict choices to the preview only. Any explicitly reviewed adoption is separate future work.

### Visually faithful Git index conflict view

From a verified native index preview choose **Open rich merge layout (experimental)**. The upper row renders ours (index stage 2) versus theirs (stage 3), including supported rich formatting and inert note/media previews, with correspondence cues and linked navigation. Once the parent choices yield a verified combined source/companion, the lower row compares actual index stage 1 (not an assumed ancestor commit) with the exact merged output. The separate rich layout can apply a bounded conflict choice to the parent preview; the parent rechecks exact selected stages before and after recomputing, retires the old layout, and opens the newly verified revision. Choices can also be made in the parent. It retires on dirty/revised parent choices, stage identity changes or lost trust, and rechecks the current selected stages when focused. No child file or index write, navigation into working files, export or automatic resolution. Unsupported rich layouts retain the source-aligned semantic fallback.

### Deliberate, verified export of an index-conflict preview (offline CLI)

After all source and rich choices are complete, use the **outer** index choice manifest downloaded from the offline review page. Inspect the final verified preview before requesting export:

```
node spectral-git-index-export.cjs --repo "C:/Git/my-project" --source "src/example.cpp" --choices index-conflict-choices.json --output-dir "C:/ReviewOutput/new-pair" --source-name example.cpp
```

The parent `C:/ReviewOutput` must exist, while `new-pair` must not. The directory must be outside the selected worktree and Git administrative directories; resolved directory aliases are checked. The portable source name must match any preserved `sourceFileName` metadata. The command prints JSON with `status: "approval-required"` (exit 1), without writing anything. Copy its exact **approvalTemplate** object into a separate local approval JSON file, change only `approved` to the Boolean `true` if you deliberately approve the displayed source and companion hashes, index binding, choices and destination, then rerun the same command with `--approve approval.json`.

A successful export (exit 0) exclusively creates a new directory containing the exact source, its HTML companion, and `spectral-merge-receipt.json`. This receipt explicitly identifies index stages, choices, annotation provenance and output digests, not ancestor commits. Selection/repository identity is rechecked before creating output, before the receipt and after publication; any observed drift refuses export or rolls back only verified owned output. Existing destinations are never overwritten. The receipt is a verification of the captured stage snapshot at publication, not a lock against future Git operations. No originals, Git index, branch, HEAD, merge drivers or working-file conflict markers are modified; active markup in the exported original-format companion is not a sanitization guarantee. The same isolated export is available in the native parent review. A blocked or stale review returns exit 2 with no usable new pair.

### Export a verified Git index conflict from VS Code

After you apply all source and rich choices, return to the parent **Spectral Git Index Conflict Review** panel (not the faithful rich-layout child). In Next action, choose **Prepare export to new folder**, pick an existing local parent outside the selected repository, and accept or enter the portable source filename. Spectral proposes a new unique subfolder and displays its exact verified destination and output approval. Review both outputs and the new location, tick the review checkbox, and choose **Export verified pair**. The separate native confirmation shows the exact destination, index binding, choice and source/companion hashes. Until this confirmation succeeds, nothing is written. Cancel, a revised or dirty parent, trust loss, a changed stage table or a collision refuses publication. The generated pair and receipt remain separate, not an application to Git; the rich-layout child cannot export.

### Large formatted popup search
Note/search-results popup Find uses the same ordered literal match-to-text-node intersection in the VS Code and standalone browser editors. Dense ordinary HTML popups render each matched Text node once, preserving its parent formatting and cross-style match pieces; small or non-HTML nodes retain the ordinary Range rendering. No query semantics change and no compiler source change. This optimization is specific to formatted popups, separate from editor source highlighting and plain textarea search.

Repeated Next/Previous in a sufficiently large formatted popup now reuses the same exact live hit group elements while the target, literal query, colors and DOM are unchanged. Only the prior and current underline/class are updated. The bounded local weak-key session is invalidated by content/formatting mutation, clear or explicit rehighlight and target replacement; ordinary recomputation remains the fallback without a trustworthy observation. This is not a cache of source or a change in save authority.

The textarea note overlay also reuses bounded live hit groups when the exact current textarea value, literal offsets and generated overlay identity are unchanged. Value/DOM edits or replacement invalidate it, so a programmatic value change cannot keep stale match offsets. Only a popup-owned generated overlay may be cleared or relocated, and the caret stays at the exact current literal match without editing the note value.
