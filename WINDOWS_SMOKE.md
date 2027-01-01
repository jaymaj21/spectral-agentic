# Spectral: Windows validation handoff
Private development snapshot, 29 December 2026.

## Why this check matters
The original Windows baseline passed all 11 groups (reported by Jayanta). Since then the suite has substantially expanded and cloud headless verification covers source integrity, command protocol, visual review and merge, and application-model tests. The cloud does **not** have the native Windows/VS Code/Tk/Chromium desktop prerequisites. These steps validate the new build on your own Windows machine, if you choose, without touching your live jmtools or richcode repositories.

## 1. Extract and run the test matrix locally
Extract the ZIP into a **new disposable folder**. Do not extract over an existing checkout or import the redacted Oracle plugin placeholders. Open a PowerShell terminal at the extracted root, where `START-HERE.md` and `check-spectral.cjs` are located.

Check Node 18+ and Tcl/Tk 8.6 (with Thread for the native Tk suite). For browser tests: Java on PATH, bundled PlantUML and installed Chrome/Chromium/Edge. For host tests: installed desktop VS Code in a graphical session. If needed set literal actual paths (examples only, adjust for your installation):

```powershell
$env:VSCODE_PATH = 'C:\Program Files\Microsoft VS Code\Code.exe'
$env:CHROME_PATH = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
# Optional: $env:TCLSH = 'C:\Tcl\bin\tclsh.exe'
node check-spectral.cjs
node check-spectral.cjs --browser --optional-only
node check-spectral.cjs --tk --optional-only
node check-spectral.cjs --host --optional-only
```

Or run the complete matrix in one invocation:

```powershell
node check-spectral.cjs --browser --tk --host
```

Each invocation prints the outcome tally and sets `$LASTEXITCODE`: 0 means all requested groups passed, 1 means a test failed, 2 means at least one requested group could not start because a prerequisite was absent and none failed. SKIPPED means not requested; it is not a pass. Explicit `--optional-only` skips the core to let you retry any one optional group without waiting for the full core run. It never suppresses failures. The host uses a unique temporary VS Code profile/extensions directory and only passes after all fixture assertions report final completion. The browser and native fixtures use temporary files. Run only against trusted local files. No dependencies are fetched or installed by these commands.

## 2. Open the development extension
In ordinary VS Code, open the extracted
`development_tools\SpectralHtmlEditor\Spectralweb_vscode` folder. Run Debug → Run Extension (F5, or see [local testing instructions](development_tools/SpectralHtmlEditor/Spectralweb_vscode/TESTING.md)).
In the Extension Development Host, make a separate writable disposable test directory. Copy the shipped `development_tools\kdtree.js` and `kdtree.js.html` into it together. Keep a second untouched copy outside this directory.

No live repository use is needed for these checks. Ordinary Ctrl+S and manual rich Save are deliberately different. Record actual results before integrating modified files.

## 3. High-value smoke checks

| Test | Actions | Expected |
|---|---|---|
| Workbench open | Open copied kdtree.js in plain editor; Ctrl+Shift+P → Spectral Web: Open Workbench → Edit & explain → Open rich editor | Existing rich companion, diagrams and notes shown. No source overwrite. If focus guard refuses, focus intended source and reopen Workbench. |
| Plain source Ctrl+S | Keep rich view open, add a comment to a uniquely unannotated plain-source line and Ctrl+S. Repeat with rich tab hidden and then return to it. | Clean rich view refreshes automatically when visible if fully verified; otherwise original view and companion retained for review. No canonical HTML write until explicit rich Ctrl+S. |
| In-flight media/import | Start media/SVG/attachment/source import at a known caret; save plain source during pending conversion. Repeat with a new rich edit, cancel, and elapsed picker. | Pending work blocks automatic replacement. Successful read stays at original caret. Changed/expired target refuses, no accidental insertion at new caret. Retry works. |
| Retained recording | Record native audio or browser audio/video, change the rich draft while recording, stop recording and select new caret. | No late insertion at arbitrary location; completed recording retained in memory and supported bounded local sibling recovery; explicit Insert retained recording at caret. Source/companion unchanged until explicit rich Save. |
| Independent rich draft | Edit a note, then save a different plain source line. Choose Keep rich draft or Merge saved source into rich draft. | Neither version wins silently; keep retains draft, merge retains independently edited notes and updates preview only when verified. |
| Divergent plain and rich source | Independently edit two code locations in separate views before the rich edit reaches plain source; save the plain edit and choose Review combined version. Repeat with overlap, explicit choices, cancel, then stale review. | Disjoint exact source edits compose only in isolated copy; source diff and inert rich diff preserve notes/media; overlapping groups require explicit answer; refusal/cancel emits no pair; originals unchanged. Review and optionally deliberately adopt both unsaved editors using the separate guarded action. No implicit disk save. |
| Combined version adoption | In verified combined review, keep original rich tab visible and Auto Save off; review source and rich diff, select Use combined version in unsaved editors. Repeat with note popup/pending media, changed version/review and mixed EOL. | Detached probe must not mutate rich view before native edit. On success both buffers match candidate and previous files remain exact until explicit rich Ctrl+S; adoption receipt. On partial/uncertain failure leave native undo and recovery, rich save conflicted; no forced overwrite. |
| Uphold rich version | With Auto Save off, independently change rich source, then save a different plain source edit. Review rich version, examine isolated diff, and optionally choose Use rich version in source buffer. | Original source and HTML bytes unchanged until an explicit rich Save. Native buffer adoption is undoable and guarded; stale choices refuse. |
| Rich annotation-only save | Add or edit one note; Ctrl+S in rich view; reopen. Compare compiler-visible source with bytes immediately before the note edit. | Exact source bytes retained, including EOL, whitespace and Unicode; note changed. |
| Visual two-way | Copy saved pairs before and after an annotation change into different folders. Workbench → Review & merge → Visual diff. | Source and explanation changes separate; read-only review; safe previews. Any report must be a new JSON. |
| Visual three-way | Use three disposable copies of a saved pair; make an independent source change on one and a rich change on another; use Workbench → Review & merge → Visual merge. | Exact projection and explicit choices. If exporting a verified pair, select a different new folder. Base/left/right source and companions remain unchanged. |
| Rich clipboard | Copy source with literal tabs and complete notes/SVG; paste into a separate disposable rich editor and a plain editor. Select a partial SVG label and copy. | Tabs in the producer’s rich/plain MIME have matching source projection; partial atomic label does not become code. Complete annotations retained when copied whole. Verify actual Windows clipboard handling. |
| Line yank/delete | Run yy/dd on a disposable line with complete enrichments; if clipboard cannot write both flavours dd refuses. Try snapshot undo (Ctrl+Alt+Z in webview). | No destructive plain-only copy; async stale range/caret refusal; undo restores pre-delete content. Native Ctrl+X is not the guarded line operation. |
| Normalize HTML | In disposable rich editor containing literal tabs, click Normalize HTML (old Sanitize). Separately try an unindented literal newline and a whole note/SVG. | Tab/indentation conversion refused; verified local LF-to-BR only if source and original complete rich nodes unchanged. Check snapshot undo. Ctrl+C rich HTML preserves indentation for email with exact source-only plain MIME; no separate Email HTML button. Test actual Outlook/Gmail paste and rich-to-rich paste with tabs, spaces and SVG. |
| Native Visual Diff complete paging | Compare two saved companions with more than 180 classified changed items; select filter, search ID/preview from a later row, click Search all changes, Previous/Next and source anchor; repeat via Historical and Git-vs-Saved Working Copy. Change saved source while page open; move historical ref separately. | All matching classified changes searchable in 20-row pages, exact total, safe bounded SVG/PNG previews and host-issued source navigation. Saved/working edits invalidate, pinned historical remains read-only. No writes; native desktop behavior still needs local verification. |
| Native Visual Diff complete context paging | In a verified comparison with >180 matched annotations, change nearby source and search a late context comparison; page review/shift/all and open its source anchors; switch between rich/context pages; repeat historical/working. | Exact full matched count and bounded source previews, independent page navigation bindings, saved file drift invalidates; pinned historical remains read-only. |
| Native Tk clipboard cut | In a disposable barebones document select disjoint source ranges and a separate note/media range, Ctrl+C/Ctrl+X; copy a secondary popup selection. Use Edit → Recover last cut to clipboard after overwriting clipboard. | Exact source and HLT data; reverse-order cuts on correct widget only, no deletion on clipboard failure, recover latest captured rich content. Inspect actual native Tk undo separately. |
| Native Tk embedded clipboard | In a disposable file select source, styles and embedded note/media; Edit → Copy To Spectral, clear selection, set caret and Paste From Spectral. Also attempt empty/malformed clipboard with selections, conflicting styles, and Edit → Recover last paste input after a failed restore. | Literal source and embedded items retained, selection never deleted by this menu command, incompatible input refused before mutation. Partial restore reports uncertainty and no plain fallback. Verify native undo and sidecars separately. |
| Native Tk ordinary paste | In a disposable multiline file Ctrl+V rich source/notes/media, Ctrl+Alt+V with different plain and HLT representations, multi-select two same-line and one other-line ranges and paste multiline text. Try M multi-row data with valid/short target columns, clipboard changed during selection dialog, and a missing rich sidecar. | One captured input, reverse target order, exact intended source/items; malformed/unsupported or stale target refused; no automatic padding or fallback after partial restore. Recover last ordinary paste input. Native undo/image helper still verify locally. |
| Native Tk quick line clipboard | In disposable document, quick commands yy, 2yy, -1yy, dd with ordered line/column pairs; paste p/pn/yp before/after last line, including no-final-LF and note-only line. Compare Ctrl+V and Ctrl+Alt+V against exact clipboard source. Inject missing/foreign clipboard marker (or external app copy), then try p. | Exact HLT and STRING (no extra sentinel); local verified marker gives line-after, unmarked data caret insertion; explicit ranges reverse cut only after complete verified publication. Invalid/stale input or publication failure refuses before deletion. Test native marker ownership, undo and rich item survival separately. |
| Native Tk direct delete | Use del with two disjoint selections, delline matching two selections on same row, dellines 3 1 3, keeplines 2/no selection, delete_empty_lines with note-only row. Compare clipboard before/after; recover from Edit → Recover last direct deletion to clipboard. | Only intended native original ranges removed in descending order, half-open line selection and dedup exact; no OS clipboard mutation, note-only empty source line retained, independent deletion recovery. Invalid/stale/no-op/partial native outcomes report refusal or uncertainty. |
| AI permission/cancel | Focus the rich editor. Workbench → AI augmentation → Notes only; choose Insert only, then cancel native consent. Repeat choosing the separate current-file Save variant, cancel. | No listener started on cancellation; permission prompt distinguishes types. Repeat and accept only if you want to exercise a local typed session, then stop it. No legacy eval. |
| Audio | On a disposable rich file, select Record audio; first cancel native microphone consent, then optionally record a short sample. | Cancel changes nothing; if recording locally authorized the helper embeds audio without adding audio markup to source. Helper build/JDK/Maven may be required; see README. |

For exact source bytes, compare SHA-256 immediately before and after the **annotation-only** operation:

```powershell
Get-FileHash .\kdtree.js -Algorithm SHA256
```

If a compiler-visible edit was intended, compare against the intended edited source instead. Keep backup copies of the HTML companion and any recovery files. Do not manually overwrite original HTML to make a test pass.

## 4. Reporting
Please distinguish actual native Windows results from the cloud's headless results. Useful bug reports contain the exact test command, pass/fail/blocked summary, actual error text, disposable fixture and step that reproduces the outcome. Omit credentials, tokens, private source or sensitive paths. For rich reconciliation, include whether the source and companion hashes changed. Do not report a skipped or blocked GUI suite as passing.

See [Workbench quick-start](development_tools/SpectralHtmlEditor/Spectralweb_vscode/WORKBENCH.md) and [AI Command Client Guide](development_tools/spectral-protocol/Spectral-AI-Command-Client-Guide.md). These are user-driven local tests, not automatic access to or modification of your PC.

## Native interior line-origin refresh (29 Dec)

For an exact flat/single-source-container rich document, place a note on the
second of two identical source lines. In the native plain tab insert a third
identical line immediately before them, save, and verify the note remains on
its original line after the shift, not on the inserted text. Delete an
unannotated duplicate, save and confirm the same original note survives.
Delete the actual annotated original in a disposable test copy and verify
refresh refuses with review/recovery available. An independent rich draft
must still require its established explicit merge/keep/review decision.
Ctrl+Alt+Shift+R retries safely; normal plain Ctrl+S must leave companion bytes
unchanged, and only explicit reviewed rich Ctrl+S commits a companion.
A previously verified local context that changes due to a nearby insertion
must be review-only, even when the annotated code line survives.

## Actual multi-section walkthrough, single native interior insertion

Use disposable kdtree.js and its existing companion in the rich and plain
tabs. Insert a duplicate complete original code line immediately before the
first indented return; line in the native plain tab, Ctrl+S. Where the exact
native edit and editable child cut are verifiable, the rich preview should
contain the new line with all original 24 notes, 21 SVGs and line IDs, without
moving an existing annotation. Original companion still unchanged until
reviewed rich Ctrl+S. An unavailable origin, ambiguous hidden boundary,
changed declared local context, deletion or multiple native section insertions
must not be guessed; existing review/recovery and Ctrl+Alt+Shift+R remain.

## Actual multi-section walkthrough, atomic native multi-insertion

In a disposable kdtree.js with original rich companion, make two separate
native complete-line insertions at known source line boundaries (e.g. duplicate
the source line at line 14 and first indented return; at line 90, adjusting for
earlier inserts), then Ctrl+S once. If both native cuts prove exact, refresh
updates the entire clean rich preview atomically, with all 24 notes, 21 SVGs,
and line IDs preserved. The canonical HTML remains unchanged. Add another
insertion at an ambiguous layout-only blank row in a disposable case: no
partial live swap or silent annotation relocation; review/recovery available.
Ctrl+Alt+Shift+R retries safely; reviewed explicit rich Ctrl+S commits.

## PCM audio in visual diff and merge review

On a disposable pair of sources with canonical typed embedded WAV media,
open the native Spectral visual diff or merge review. Confirm waveform,
duration/rate/channels and digest; a short verified clip has explicit local
playback controls with no autoplay. Larger validated audio is waveform-only,
and arbitrary external or noncanonical audio remains inventory-only. Check
the same behavior on a late rich-change page and chosen merge output. Verify
original files remain byte-identical until a separately approved merge export.

For the existing Java native audio recorder, its known passive 16 kHz mono
G.711 μ-law voice WAV also has an exact decoded PCM preview, displaying the
original WAV hash and decoded PCM hash. Keep a short disposable recording
under playback budget for the Windows smoke; larger recordings show just
a waveform and metadata. Unsupported codecs and external audio URLs must
remain as inert inventory records, never loaded.


## Local literal source adoption (not a remote grant)

Use a disposable exact source and companion, e.g. `ab` with two existing
notes at the boundary between `a` and `b`. Clean/save both editors first;
turn off Auto Save. Select separate JSON with two source-space `1.1`
insertions: `X` with `before-rich`, `Y` with `after-rich`, both `eol`
`verbatim`. Focus the rich tab and run **Spectral Web: Review and Insert
Literal Source (Unsaved)**. Review complete modal and approve. Confirm native
source buffer is dirty `aXYb`, rich view is `aX` then the two unchanged notes
in original order then `Yb`. Disk source and canonical HTML must still be
byte-identical. Check the private recovery files reported. Native Undo should
restore source without auto-writing either file; rich stays available for
conflict/reconciliation rather than losing its draft. On a fresh fixture
review successful candidate then explicitly rich Ctrl+S to persist. Cancel
picker/modal, test dirty source, independently changed rich, Auto Save on,
external companion change and active SIP listener; all must refuse safely.
Try literal `<` and `&`, Unicode and native CRLF; code should be text, not
markup. A legacy normalized or touched annotation scope may refuse by design.
Host/VM tests are not a claim of native Windows results.


## Explicit existing-layout compatibility and scope extension

On a fresh disposable copy of the shipped annotated `kdtree.js`/`.html`,
open its rich view; ensure both source and rich layers are reviewed/saved,
Auto Save off, no command listener. Select strict JSON with two same-line
comments `/*A*/ ` at `4.3` and `/*B*/ ` at `5.3`, `space:source`,
`affinity:after-rich`, `eol:verbatim`, through **Review and Insert Literal
Source (Unsaved)**. If the old renderer is legacy normalized, choose the
explicit **Review unique legacy source positions** option; confirm the
modal shows unique-normalized-origin and affected L4/L5 source-line scopes.
The exact browser-prepared HTML must verify (if not, safely refuse). Check
both exact source additions, all 24 notes/21 SVGs, original ordering and
unchanged saved source and companion; native Undo remains explicit. For a
separate exact fixture, insert literal text inside a known source-line and
formatting span; choose explicit same-line scope extension, confirm inherited
style and unchanged nested annotations. Try newline within this scope,
unknown/link scope, ambiguous hidden document start/end, changed rich draft
or cancel; no mutation. Compatibility does not grant remote source edits.


## AI source-proposal-only session → local reviewed insertion

On a disposable, reviewed, saved named rich document with Auto Save off,
start **Spectral Web: Start SIP Source Proposal Session** and explicitly
confirm. Use the Node `sip_client.cjs` and actual token/port/revision; send
`source.propose` strict source items (see AI guide). Confirm `hello` grants
only `source.propose`, successful receipt is `pending-local-review` with
unchanged revision and `applied`, `sourceChanged`, `saveRequested` false.
No native/rich buffer or disk changes merely from submission. Replay exact
ID, second different proposal, direct `insert` or `save`: no mutation. Focus
same rich tab, choose **Review Incoming Source Proposal**, verify local
listener stopped/token revoked, review exact modal and approve. Native and
rich candidate should be unsaved; original files unchanged. Cancel/restart,
change source, replace same-byte companion physically, switch rich tab, let
proposal expire, or stop listener: refuse/clear safely. Test actual kdtree
unique legacy mode with explicit local mapping consent. Native Undo is
explicit, normal rich Ctrl+S separate. Tcl CLI/backend remain note-only or
previous rich subset, not source proposal grant.


Cross-check **the Tcl client against an actual VS Code source proposal
listener** using `tclsh sip_client.tcl PORT --json request.json` from JMWrap
(with Node available to its shipped digest helper). Exact pending receipt,
unchanged revision/no mutation, and same request replay via Node client.
If the helper is missing, Tcl client must refuse before send. Attempt the
same proposal on the Tcl/Tk note listener: it must return FORBIDDEN. Test
new compact AI client kit independently using its README and manifest.


## Audio-before/after and competing merge versions

On disposable copies, insert two brief different recorded WAV annotations
or supported bounded synthetic PCM fixtures at the same stable annotation
identity; save each copy, open visual diff and then three-way merge review.
Check original/decoded digest distinction, shared timeline and exact
sample-delta summary for short verified PCM; different duration/rate/channel
must not claim time-aligned sample comparison. Waveform-only summaries must
not imply equal audio. Open a late page and an audio conflict: comparison
must appear for verified paired records. Play one short preview, then
another: the first should pause. Collapse/hide or remove the playing
preview: it should pause, never restart automatically. Verify no original
file or annotation was modified. Native/browser execution on a physical
host remains to be checked.


## Separate experimental Native Tk notes + current companion Save

Use disposable source/HLT copies and the existing env opt-in. Start the
default note-only session: Save must be FORBIDDEN. Stop and explicitly
choose **Start authenticated notes + current companion Save**; new token
and hello grants document.save. Insert a literal Unicode/CRLF note at
a verified source index. Use either typed client with the exact returned
revision and Save request. Verify named source bytes and identity unchanged,
note reference or embedded note exact, HLT on disk and modified indicator
clean, same-ID replay and already-current no-op, no stale local latest-batch
undo. Reopen strict HLT and verify note payloads/positions. Rapid next
operation during clean bookkeeping may be conservatively refused; do not
blindly retry. External HLT or source replacement, unsupported media/layout,
unknown index or no consent must not overwrite or switch files. Inspect
explicit uncertainty/recovery, preserve note sidecar files, no automatic
retry, no Save As or arbitrary path. Actual optional native persistence
test includes this separate grant; cloud physical GUI still unavailable.


## Passive mixed-media current-name Tk Save

In a disposable native Tk source, add existing passive file and media
buttons and a default-geometry photo locally (not via remote insertion).
Use local Ctrl+S to bind exact source, enable separately consented notes +
current companion Save, send note insert and Save via actual Node client,
then replay identical request with actual Tcl client. Source bytes/identity
stay exact, HLT position/order/media payloads retained, no duplicate write,
no stale undo. Repeat in reference and embedded mode. I reference photo
requires exact file bytes equal native PNG; EI exact captured native PNG,
default Text image geometry. A differently encoded or resized/padded image,
legacy alternate .mp3 sibling, unsupported button callback, active legacy
metadata or unproved external links must refuse safely and direct local
review/ordinary Ctrl+S. Reopen both reference and embedded HLT to check
compiler source and note/file/media/photo payloads. No automatic playback
or file opens. Native physical test authored but display unavailable in
cloud.


## Strict named HLT Unicode reopen and visible tag proof

Use a disposable native Tk document containing a supplementary Unicode
character before a note/file/photo, overlapping **disjoint** foreground
and highlight style and a tag extending through EOF. Enable the separate
current-name Save, save the verified current HLT; reopen it and compare
exact source bytes, ordered rich atoms, actual styled span boundaries
around supplementary source and no inadvertent tag on a later rich
atom. Overlapping conflicting foreground tags or nonportable custom
style/binding must refuse rather than guess priority; ordinary local
review remains available. Also try malformed HLT split surrogate token
on disposable copy: strict preflight refuses before mutation. Actual
native test fixture includes this; independent scalar and UTF-16 models
are not proof of physical Tk/Windows behavior.


## Paired Visual Diff/Merge fast path

With disposable versions of example.js and their conventional
example.js.html companions, invoke **Compare Conventional Source/HTML
Pairs** (two source picks) or **Merge Conventional Source/HTML Pairs**
(three). Confirm the exact displayed pairs and digest prefixes; the
same native visual review opens read-only and recheck verifies original
snapshots. Cancel picker/modal, remove or replace companion, use dirty
input or known stale metadata, or change a selected file between
confirmation and opening: no panel using guessed/stale pair. For
nonstandard filenames use the original explicit 4/6-file review.
Check source bytes and companion remain untouched until separately
approved isolated merge export. Native desktop fixture authored, not
physically run in cloud.

## Embedded attachment/video byte evidence

In disposable pairs, insert a local embedded download then rename its
download attribute with same payload in another copy. Compare changes:
binary SHA and count identify the same payload despite metadata/label
change. A different video data payload must show changed bytes, not
automatically play, open or expose the data URL; unsupported external
or over-budget media gets an unavailable/inert warning. Compare a
late page and competing branch merge; originals stay unchanged and
export only through separately approved isolated merge. Native actual
DOM fixture authored; no native GUI claim from headless tests.

### Restart stale captured local visual review

Open a disposable explicit-file or conventional pair Visual Diff/Merge review.
Change and save an original source and (for conventional mode) its verified
companion. Recheck originals: old panel is stale and has only a fresh-review
button. Click it; confirm the NEW paths/hash prefixes in the native modal.
Check same inputs, new session, new code and rich notes; old panel closes only
after new panel opens. Cancel and try again. Dirty, missing, changed during modal,
redirected or mismatching conventional pair must refuse; select another explicit
review if needed. Old merge choices and export approvals are invalid, and no
original or prior export file is modified. Programmatic isolated combined
preview remains inert when stale. The optional native paired-review fixture
drives the real authored Recheck and fresh-review buttons; run on a physical
supported desktop separately from headless tests.

### Local offline two-way review

Run the documented `spectral-visual-diff-page.cjs` command on disposable source
and companion pairs and a new file. Verify JSON receipt hash and open locally.
Source/rich differences, safe previews and bounded counts should appear without
native navigation/recheck/export. Try occupied destination, invalid/missing or
aliased input; originals must remain unchanged. Physical browser smoke remains
separate from the authored VM tests.

### Local exclusive offline Git review

Create a disposable local repository and commit two source/companion pairs.
Use the documented two-committed-ref and saved-working Git visual report CLI
examples, selecting new HTML paths outside the repo. Change/stage a different
note from the saved note; the saved-working report must show saved bytes, not
staged or unsaved buffers. Open locally; pinned commit IDs/digests and inert
rich comparisons appear. Try existing destination or output inside repo:
refuse. Verify HEAD, index, refs and source/companion bytes unchanged. Browser
GUI smoke is separate from headless view and actual local Git checks.

### Semantic native image roundtrip and HTML export (new optional native fixture)

Run the optional Tk suite on a disposable supported desktop:
`node check-spectral.cjs --optional-only --tk`. The native image-alt fixture
creates a genuine Tk photo, applies a reserved semantic no-style tag to one
image cell, serializes and strictly restores ordinary HLT, and independently
checks protected coordinates and pixel digest. Verify direct exporter HTML
also presents the literal alt text and a stable namespaced ID with unchanged
compiler-visible source. A stale digest, clipped span, duplicate identity or
style must refuse rather than write incorrect data. This is not yet a remote
media-insertion capability; no new capability is advertised by SIP hello.

### Native semantic image comparison and merge review

Use disposable HLT companions with a verified reserved semantic image tag
over one actual referenced or embedded PNG. Compare the same pixels with
different alt text; the source should not change, but image metadata is
a reviewable difference. In Merge Preview > Inspect metadata verify the
full decoded literal alt, stable logical ID and canonical digest, including
empty alt. Change the image asset on disk after review: the captured
inspector should mark stale and guarded side/merge save must refuse.
A manually mixed stale pixel digest, malformed/clipped/duplicate/image
label must cause raw fallback rather than a falsely verified preview or
commit. A merge output cannot alias a referenced image; verify both
original HLT streams and image bytes remain unchanged. Native physical
display and actual photo behavior remain separately unverified.

### Native PNG foundations: transport versus exact sample identity

Run the ordinary default suite (the new PNG stage and ownership checks
are headless/proof-only; the decoded RGBA fixture is independent Node).
V1 semantic image tags still verify their canonical transport encoding;
do not infer physical Tk decoder/re-encoder equivalence from these
tests. V2 pixel-identity tags and typed bridge are not yet implemented.
Before enabling a native image grant, separately test actual Tk PNG
re-encode with changed PNG filter/compression/RGB versus RGBA, alpha,
full image and thumbnail map, old style/mark/media evidence, exact source
and companion bytes, and owned rollback. No live native PNG grant.

### Explicit v2 semantic image metadata

Use a disposable file with an explicit v2 tag over one valid PNG image
span (developer fixture only; not a SIP grant). Compare equivalent
PNG filter encodings and a changed sample. Review and HTML must show
the literal alt and distinguish v1 canonical transport from v2 decoded
RGBA hash. Strict HLT v2 restore checks input and actual decoded photo,
retains embedded transport bytes, and refuses invalid/mixed pixel
identity or partial tag-only restore. Guarded reference v2 Save can
accept equivalent transport re-encoding, not altered pixels, while
original v1 behavior remains exact. Real Tk decoding including alpha
and invisible RGB, native overview and owned rollback remain explicit
physical checks before enabling any native image insertion.

### Local native image placement and overview proof prerequisites

The default suite now exercises explicit v2 local staging/ownership,
protected scalar/UTF16 placement plans, exact 3x thumbnail pixel grid and
old overview map evidence, and local actual Text/photo hooks on independent
headless models. These hooks are not activated by the application or
advertised by SIP. On a supported physical Tk display, independently
verify actual decoder preserves decoded RGBA including alpha/invisible
RGB and actual native Text image naming/index behavior; overview copy
-subsample 3 3 must match the expected grid, including odd dimensions.
Require complete prior source/rich/overview evidence, exact local
generated names and safe undo before future capability activation.
If thumbnail/photo remains in use or any partial state cannot be proved,
keep staged assets and recovery; never delete an unrelated photo or
overwrite source.

The local-only orchestrated transaction additionally exercises a
same-anchor batch, verified clean second-placement refusal/reverse
rollback and partial-thumbnail uncertainty preservation in headless
tests. Physical supported desktop test must reproduce source and
companion byte preservation, real thumbnail and photo samples, order,
owned reverse removal and no event pumping on success/refusal. No new
listener grant is offered yet.

### Physical native v2 image proof (optional, no SIP listener)

In a disposable extracted snapshot, from its root run:

    tclsh development_tools/JMWrap/test_tk_native_v2_image_transaction.tcl

or run the complete native optional tests:

    node check-spectral.cjs --optional-only --tk

Use a real Tk display. Current cloud has no DISPLAY/Xvfb; this new
physical fixture was syntax-checked but not executed physically.
Optional-only root must mark missing prerequisites as blocked, not
pass, and a real test failure must remain a failure. The fixture checks
actual native decoder/thumbnail, generated Text image names/indices,
same-anchor local transaction, original source+companion byte equality,
guarded I/EI candidate Save and strict restore, exact clean rollback and
explicit uncertain preservation. For alpha/invisible RGB it reports
exact sample preservation or source-safe explicit refusal, never silently
changes decoded identity. A physical pass is a prerequisite (not
automatic grant) for a later native image feature.

The headless local Controller and one-shot Undo proof remain not
activated by app UI or SIP. Local controller result contains only
status/logical IDs; guarded dirty/no-pump and exact after-state are
independently checked. A later observed edit invalidates local undo;
committed sidecars stay intact.

### Moved/renamed Git source and HTML pair review

In a new disposable Git repository (not your live checkout), commit a
source and matching HTML pair. Create two branches from that commit and
move/rename each pair using Git. Keep the HTML metadata and editor
framing unchanged for this first smoke; make small distinct code or
rich-note edits that preserve exact source projection.

* In **Spectral Web: Compare Moved/Renamed Pairs in Git History**, enter
  the two revisions and independently select earlier/later source and HTML
  repository-relative paths. Both displayed source links must open the
  pinned read-only versions, not the current checkout.
* In **Spectral Web: Compare Moved/Renamed Saved Pair to Git**, choose a
  pinned baseline pair and separate saved working paths. A later local
  edit/unsaved document must invalidate review rather than retarget it.
* In **Spectral Web: Merge Moved/Renamed Pairs in Git History**, choose a
  common ancestor and both branches and confirm all six paths. Review
  source and rich conflicts; the preview must not change source, HTML,
  HEAD, index or working files. If exporting, select a fresh outside
  parent and approve the exact new pair separately. Cancel must write
  nothing. Existing metadata filename is retained rather than inferred.
* A missing pair, traversal, dirty working file or unrelated ancestor
  must be refused. A rename that also changes outer HTML metadata may
  block the ordinary merge under the existing shell guard. Use the separate
  native identity preview for the recognized path-only case below; do not
  bypass it.

These are commands added to the release's host-model coverage; the
graphical Windows smoke is not a cloud test result.


For a second disposable rename smoke, open the rich layer at each renamed
branch path in the development host and explicitly save so native identity
metadata changes. Commit the matching pair normally in each branch, then
choose **Spectral Web: Review Native Renamed Identity and Merge (Preview)**.
The initial screen must require an explicit base/left/right identity before
source/rich decisions. Choose a branch, review source and rich conflicts,
navigate to original pinned source, and inspect the verified preview. Use
Choose another identity to reset all stale choices. No audit/export
buttons or source/HTML/Git writes should occur. An additional change to
unrecognized outer HTML/CSS or an inconsistent filename/URI must block
identity normalization rather than be silently ignored. This preview
does not yet authorize output publication. Native Windows smoke pending.


For a deliberately approved new pair, use the separate **Spectral Web:
Merge Native Renamed Identity and Export Isolated Pair** command with
the same disposable branch fixture. Before completing all three choice
stages, export must be unavailable. A parent inside the repository and
a stale approval after identity reset must be refused. Choose an existing
parent outside the repository, check all exact hashes and native filename,
cancel the final modal once and confirm absence of output, then prepare
and approve a new output. Verify the receipt's original path history,
identity normalization, choices and exact source/companion hashes; ensure
HEAD/index and inputs unchanged. Historical local URI is data, not output
destination. The preview-only command should still never export.

### Explicit delete-versus-edit annotation conflict

In a disposable visual three-way merge, start from an identified rich-only
note or diagram (stable editor ID); delete it in one branch and modify its
payload in the other without moving its anchor. Select all three exact
source/HTML pairs. The competing annotation must show ancestor, changed
payload and explicit deleted alternative. Select retain and inspect preview,
then select deleted side and recompute; only that annotation may disappear,
code and other media stay exact. Prior proof/approval must be invalidated
when choices change. The isolated export modal, approval and receipt must
bind the explicit deletion proof. A moved or ambiguous restoration must
refuse rather than attach at a guessed source position.

### Ordinary source and rich save staging (reported Windows error)

If the previous build reports “Cannot stage file in its original local
directory” while an editor is dirty, use File > Save HLT File to a NEW
recovery filename in the same source directory before closing. The
standalone explicit recovery does not use the affected ordinary save
guard. Do not overwrite an existing companion. Verify the recovery first.

The patched ordinary Save creates exclusive literal sibling stages and
never relies on Tcl's platform-dependent tempfile directory template.
After safely restarting the updated editor, test on a disposable source
with and without an existing .hlt companion. Perform an annotation-only
Ctrl+S, verify source bytes and mtime unchanged, then save actual source
changes and confirm exact surrounding EOL. Check that normal subsequent
rich saves work and no .spectral-save-* stage remains after confirmed
save. A concurrently changed original must still be refused. Exercise
HLT diff on disposable paths containing spaces with explicit test temp
directory, then verify no owned capture remains.

The error was reproduced and refixed in actual headless Save dispatcher
and comparison tests under simulated wrong-directory tempfile behavior.
Please confirm actual Windows Tcl/Tk because cloud display is unavailable.

For faster focused checks, see SPECTRAL_TEST_SELECTION.md: exact suite
list and scoped receipts. Do not equate a selected-suite pass with a
complete regression run.

### Same-ID competing new annotations at one exact gap

In a disposable three-way test, make both branches add a different
source-neutral annotation payload using the same stable editor ID at
the same exact source/HTML gap (the ID is not in the ancestor). The
ancestor alternative should be clearly labelled as absent/omit; both
branch alternatives must be explicit. Choosing either keeps exactly one
selected payload; choosing ancestor omits both new payloads. Original
source/annotations stay exact. Verify proof in the review and any
separately approved isolated output receipt. Same ID at different placements still refuses. Distinct IDs at one exact
gap require an explicit ordering choice as below, never automatic order.


### Explicit order of independent new distinct-ID rich records

In a disposable merge, add different stable annotation IDs in both
branches at the same exact source/HTML gap, with no other unresolved
rich conflict. There must be no default choice. Select both in either
order and verify the exact sequence and all original source/media;
select omit/either and verify only the explicitly unselected new records
disappear. Review evidence must invalidate after any changed choice.
A normal existing-payload conflict must reject a forged both-order
choice. Different raw gaps, overlapping IDs or multiple unresolved
collision groups must be refused. In the native relocated merge route,
choose branch identity, source then order; any new isolated export
requires separate approval and receipt with selected/omitted IDs and
order digest. Do not test on live source.


For multiple distinct proven collision points, add two separate groups
of disjoint new rich IDs to each branch. Each group must offer its own
explicit sequence; choosing one leaves the other pending. Select opposite
orders/one-side in the two groups and inspect exact branch payload/sequence
and source. Reordering or omitting group decisions must be refused; the
complete audit and separately approved new-only output name each group.
Mixed competing payload or deletion conflicts with these multi-groups
remain blocked until a separate safe composition proof.

### Prepare older anonymous notes before branching (native GUI)
On a disposable original k-d tree source/companion pair, close all rich
editor panels and save/close any dirty source tab. Command Palette →
Spectral Web: Prepare Stable Note IDs in Common Ancestor, or Workbench →
Review & merge. Verify 24 eligible legacy notes, no selection by default.
Choose a subset, select a real existing isolated output parent and new
folder, inspect exact hashes, then approve. Original pair stays byte
identical; new source is byte identical, new companion differs only in
selected note ID attrs, original 21 SVGs unchanged, receipt exact. Cancel
at every picker; change source / open rich draft during approval; no
writes expected. New-only destination never overwrites existing folders.
Use one prepared pair as the future common ancestor; already-diverged
anonymous notes must not be guessed. Verify native GUI on Windows.

### Compact semantic Git textconv
In a disposable trusted repo opt in to the existing local textconv
configuration with `--compact-anchors`. Use a prepared stable-ID note
at a unique source neighborhood. Insert a line well before the note;
the source diff should show the insertion, but the unchanged rich
record should not churn. Move the note to another line; the rich record
must change. Repeated source neighborhoods or anonymous legacy notes
retain projected coordinates. Git index/HEAD stay unchanged. No automatic
Git config or attributes changes.

### HLTdiff stability – unequal layout and scroll feedback
In disposable HLT comparisons with a tall image on one side and material
line spacing on the other, scroll through the first visible image, then
scroll near bottom where one pane clamps earlier. Ensure the initiating
pane does not bounce back, gutters track actual top lines, and repeated
alignment passes settle. Enable autoselect and scroll; diff highlight may
change but the viewport must not repeatedly recenter. Test horizontal
scroll with unequal content widths; toggle sync off/on; rediff or load a
new document at the same viewport. Check original rich formatting and
source files remain unchanged. Optional native Tk alignment suite now
measures actual repeated line heights and counts callbacks; headless
model reproduces old 70/20 oscillation and fixed 22 assertions.

For HLTdiff clipped-line stability also compare a picture taller than the
viewport, scroll it through the bottom cutoff and through the top. No
repeated reflow/scroll; an unmeasurable partial line may remain unaligned
until both pane measurements are complete. Actual native oversized-image
test is included.

### Mixed independent ordering and ordinary stable payload/delete choices
In disposable source-identical base/left/right companions create
distinct same-gap new IDs at two separated code points, and edit a
different stable existing note on both branches (or delete it on one).
Stage 1 shows only two order choices. Apply all choices; Stage 2 shows
the stable ancestor alternatives. Choose and apply, compare exact source
and retained rich order and original media. Change one earlier order:
ordinary choices must clear, old preview/approval become unavailable,
and a fresh bound Stage 2 appears after applying. Try stale saved
manifest and same-point competing payload; refuse without writes.
The exact new-only audit/receipt records both stages, including native
relocated historical export. No native Windows GUI certification yet.

### HLTdiff merge choices after display movement
Open a disposable HLT comparison. Do not edit either source side.
Scroll or select a diff, then choose a merge option. The previous
false unsaved-left warning must not occur just because current
highlight, selection, mark or alignment tag changes split Tk text
dump chunks. Real source or style edits on a review side must still
refuse until explicitly saved and recomputed. Native test now checks
actual highlight/padding/mark segmentation and true side edit refusal.


### HLTdiff docked merge preview
In a disposable HLT diff, choose a merge option. The original comparison
stays above the resizable lower preview (initially about one third).
Raw and rendered HLT subpanes, metadata controls, sync and Save remain
available. Drag the horizontal divider; Dismiss and reopen using
Merge > Show Merge Preview, confirming both independent unsaved drafts
and the chosen size remain. Test rapid hide/show, resize the main window,
then repeat for ordinary source files (only raw preview). No new external
window should appear. Native display verification remains pending.

### HLTdiff conflicting styles / recovery
Open hltdiff_demo_3way/yours.hlt and theirs.hlt with ancestor.hlt.
Select right/all-right and compound choices with left metadata. Bottom
right should show the rich content, with separate todo/code branch
colours. Inspect metadata lists aliases; unresolved global metadata
still requires explicit selection before save. In a disposable raw
merge, add a conflicting style definition, malformed span and invalid
style option followed by valid text/style. Refresh: right pane is
marked Best effort (read-only), retains the later valid blocks, and
neither sync-to-raw nor Save accepts that provisional stream. Correct
raw and refresh; verified editable rich view returns. Native Tk
physical display remains outstanding.

### Explicit rich Save and missing plain source
Tcl/Tk: copy a standalone foo.java.hlt (no foo.java) into a fresh folder.
Open the HLT directly, change rich content, Ctrl+S. foo.java must be
created with literal source projection and foo.java.hlt must retain
the rich material. If foo.java already exists with competing bytes,
rich-first Save asks explicit confirmation; Cancel leaves both intact,
accept creates a distinct exact recovery of previous source. Test
external source deletion and late competing change.
VS Code: open a rich source, edit the plain tab externally/independently
then explicitly Ctrl+S in rich view. Choose Save rich version and
preserve previous copies; inspect separate previous source, unsaved
buffer, old HTML and candidate recoveries. Decline or late change must
not overwrite either original. A missing named source while rich editor
is open is recreated on explicit rich Save; ordinary plain Ctrl+S is
still source-only. From a saved plain source tab Ctrl+Alt+Shift+R opens
or reveals corresponding rich editor and requests refresh. Dirty plain
tab does not save/discard automatically.
Native Windows GUI behavior still needs actual Windows testing.

### Standalone saved VS Code HTML companion
Use disposable `prog.java.html` with valid actual Spectral metadata.
Open that companion using Open Rich Editor (or Ctrl+Alt+Shift+R).
With no prog.java, decline native create prompt and confirm no file
appears; accept and inspect exact source creation and untouched HTML.
With a different prog.java, open the companion directly and check the
saved rich original is shown, plain bytes unchanged until explicit rich
Ctrl+S confirms the competing plain version is recovered. Ordinary
opening from prog.java still reconciles. A dirty existing rich tab
must not be forcibly replaced.

### Legacy network evaluator default-off
Normal product launch without the developer-only environment gate:
legacy start request must be refused before any warning or socket bind.
Use typed SIP sessions. In an isolated deliberate developer fixture
only, explicitly enabled process still requires native default-No
consent and expiry/active-editor checks; removing the gate blocks
further commands. Do not use legacy for ordinary augmentation.

### Native rich search formatting
In a disposable native Spectral editor fixture, use rich search highlighting
(case-insensitive regexp `foo\nbar`) on a line containing FOO followed by
a line containing bar. Only the exact multiline span should be formatted;
neighboring notes/styles and compiler-visible text outside the span must
remain intact. Try mixed zero-width/positive matches, a leading-dash literal
query and a malformed regexp with Remove Previous selected. A malformed
pattern must report an error without clearing existing rich formatting.
Run the separate actual Tk fixture with:
`node check-spectral.cjs --tk --optional-only --suite "Native Tk exact rich search formatting span"`.

### Native highlighter navigation after edits
With a disposable native editor file, search for a term occurring on lines
2 and 10; format with Enter/Down, then use Ctrl+Down/Ctrl+Up in the search
field. The caret and view should follow actual hits in order and wrap. Edit
the file (or open another file), keep the same term, and navigate again:
it should find the current text, not previous cached rows or reformat code.
Change case/regexp mode, try multiline and selected-range matches, and verify
no-match or zero-width-only searches leave the current caret and rich tags
untouched. Run `node check-spectral.cjs --tk --optional-only --suite "Native Tk current document search arrow navigation"` on a machine with Tk display.

### Document-bound native highlighter result actions
Generate highlighter search results in a disposable file, then edit that
file, move an embedded image/note, or open another file (including reopening
the exact same path). The old result window should still be readable and
filterable, but its source links, Select Lines/Locations and Insert as
Notes should refuse with a rerun-search message. A filtered copy must not
silently bind to the new document. With a fresh search, Select Locations
should use exact spans, and Insert as Notes should attach at original
positions, keeping source text unchanged; repeating the same stale result
action must refuse. Try changing an address-bearing result row and note
that only original intact rows authorize source actions. For multi-search,
verify color-dialog/file-switch safety and filter out symbolic-summary rows
before bulk insertion. Native test:
`node check-spectral.cjs --tk --optional-only --suite "Native Tk original document search result action guard"`.

### Rich review Find evidence and keyboard cycling
Open a visual rich diff or merge review with the same word in a code
change and several side-specific notes. Enter a literal query in Find,
then Enter/Shift+Enter: only the currently filtered matches should cycle
and wrap without changing the query or any merge choice. The evidence
panel should identify the matching displayed field and show a short
literal excerpt (including angle brackets as text, Unicode intact).
Select a category, try a query with no results, then Escape; no stale
match evidence should remain. This is presentation-only; preview/export
source and rich payload authority is unchanged.

### Launch the extension showcase on Windows
From a fresh extracted Spectralweb_vscode folder, double-click
`launch_spectral_vscode_3way.bat`; the isolated Extension Development
Host should open the source-aligned and visually faithful rich merge
without six file dialogs. Trust only the disposable demo workspace if
prompted. If automatic opening does not happen, use Ctrl+Shift+P →
Spectral Web: Open Rich Diff/Merge Showcase. Choose Right for cap
source conflict and Right for cap-policy note. Confirm the lower
verified rich output and exact source baseMs 125, capMs 800, factor 3,
with both noncompeting notes and the changed SVG. Original six inputs
must stay unchanged. The two-way launch script opens the actual
left/right faithful diff. See the demo README for all nine alternatives.

### Standalone HTML-only diff
Double-click `launch_spectral_vscode_html_diff.bat` for the bundled
metadata-free left/right HTML samples. Or run Ctrl+Shift+P →
Spectral Web: Compare Two Standalone HTML Files and select your own
two saved Spectral HTML documents. The read-only rich layout should
label the logical source as HTML-derived (not independent compiler
source bytes), show the two metadata statuses, and show code, notes,
SVG changes, Find, and navigation. Neither HTML should change and no
source file should be created. A changed or dirty input invalidates
the review, and malformed/ambiguous editor layout is refused.

### Source-safe regex cursors and rich marker class preservation
In each web editor, try Find/Replace's Place cursors only mode on
code split across formatting spans and adjacent to an SVG whose authored
labels or groups use a class such as cursor. Matching source terms,
including whitespace and literal patterns, must not search the SVG/note
labels. Try a zero-width regular expression such as ^, a malformed
pattern, and a no-match pattern: the first must terminate, and the latter
must keep prior cursors. Clear cursors and save a disposable copy; the
rich SVG classes and content must remain intact, and plain source
unchanged. A cursor-search limit/unsupported boundary should be reported
without blindly inserting into rich material.

### HTML mode choice and coherent numeric merge
Open a disposable ordinary HTML application containing a div with id="editor" but no Spectral metadata or marker. Choose Open HTML markup as source; confirm the HTML itself is the source and no suffixless file was created. Cancel should do nothing. For a genuine legacy unmarked standalone export, choose Open as standalone Spectral HTML, verify the initial rich view, then use rich Ctrl+S to create the adjacent suffixless source deliberately. Confirm that a literal marker example within a comment or script does not skip the mode chooser.

Create a three-way source/HTML merge where the base contains cap=1000, left changes to 1500, right to 1800, and each branch changes a different independent source line. Check that one whole-number conflict offers 1000/1500/1800 and no unexpected 150 or 2500 result; choosing any of the three retains both independent edits. A source-neutral SVG using class="cursor" and inner cursor-marker/line-number labels must retain its rendered geometry and labels, appear as a real rich change when a label changes, and never insert those labels into source. Actual editor cursors still do not appear in the diff.

### Visible diff/merge note popups
Use launch_spectral_vscode_diff.bat or Open Rich Diff/Merge Showcase, click an N note in either rich pane, and select a changed note then click Compare selected notes. In both cases a fixed visible popup should appear immediately, not below the panes. Verified pairs show labelled left/right cards; unchanged notes can also be clicked. Close or Esc dismisses without moving either pane or changing the active diff. In the three-way showcase click branch notes, resolve the example choices, and click a note in the ancestor/merged output row. Only one popup should remain at a time. Confirm a long literal note scrolls inside the popup, the Close control remains visible, and no original file is modified.

### Native HLT-export note and attachment labels
Export a disposable native HLT document with embedded notes and attachments (and a second copy with copied assets); use Compare Two Standalone HTML Files. Verify the original labels (§, †, ►, or named attachment) remain visible in the rich layout even where the underlying HTML button has no text. The note popup should read the bounded inert note text. Copied attachment links remain non-navigating in review; compiler-visible source is identical and neither original HTML is changed.

### TSV note popup in a rich diff
Attach a native TSV note containing at least two rows, an empty cell, tabs and angle-bracket text, export to Spectral HTML and use standalone rich diff. Clicking N should display the complete TSV as a read-only literal cell grid. Show literal TSV preserves exact line breaks/tabs and Show table restores the grid. Excerpts and oversized tables remain explicitly literal-only; HTML note markup is never executed. Close/Escape returns to the same comparison without affecting either original.

### Large C++ source units
Use a disposable copy of a 1–2 MB source file (30,000–40,000 lines); open the rich view, type a short code insertion near the middle, wait for reconciliation, then save. Compare plain text and source bytes against the expected deliberate edit; unrelated CRLF, trailing spaces and hidden formatting must be preserved. Rich-only note/diagram edits must not replace source. Repeat with plain-to-rich update and note insertion. Assess actual startup, typing and synchronization responsiveness (cloud host benchmarks do not certify desktop UI latency). From the extension folder, optional read-only `node --expose-gc test/benchmark-large-source.cjs path/to/file.cpp` reports local reconciliation time and exact changed span without writing the file.

### Large-source highlighting responsiveness
On a disposable SmSurface.cpp copy (or similar 30,000–40,000 line input), double-click a common identifier or keyword such as if, const, or double. All matches should be highlighted persistently; check source bytes remain unchanged and ordinary editing/caret navigation works. Use a search box for the regex \bif\b (Show Search Results off, then on). With listings enabled, the total remains unchanged and rows are paged (200 at a time), Previous/Next and row selection work; note/SVG content and existing formatting remain intact. Save explicitly from Rich Editor and reopen to verify highlights persist and source stays byte-exact. Compare interaction latency to the prior build; no native timing is claimed by cloud DOM-model tests.

### Large source/HTML semantic review
For two disposable rich companions of a 1–2 MB source, use Compare Conventional Source/HTML Pairs. Annotate different lines in each companion and verify the same source changes, preserved rich annotations, exact source navigation and byte coordinates as the prior build; measure responsiveness when opening the comparison. Headless inspector timings are not native rendering measurements. In the extension directory, optional read-only `node --expose-gc test/benchmark-rich-inventory.cjs path/to/source.cpp` prints only operation timings and complete-inspection hash.

### Large plain-to-rich refresh
On a disposable rich companion for a 30,000–40,000-line source, insert a distinct comment in the middle in plain editor, save, and observe safe rich refresh or use Ctrl+Alt+Shift+R. Verify unaffected annotations and exact compiler source, and unresolved duplicate/changed anchors remain reviewable rather than guessed. Compare native refresh timing; cloud host measurements exclude webview rendering. Optional `node --expose-gc test/benchmark-plain-to-rich-reconcile.cjs path/to/source.cpp` measures read-only in-memory reconciliation.

### Large source exact native line identity
On a disposable rich copy of 30,000–40,000 lines, annotate one occurrence of a repeated line, then insert an identical complete line before that occurrence in the native plain editor and save. With exact versioned native change evidence, the note should follow the original occurrence instead of being reassigned; exact original and new source projection remain verified. Deleting the annotated occurrence should request review, never move its note to another equal line. Timing may be several seconds for large exact proof; compare quality and actual responsiveness. Ordinary reopen without verified native history stays conservative. Optional read-only `node --expose-gc test/benchmark-native-line-proof.cjs path/to/source.cpp` uses synthetic note fixtures, no writes.

### Large source proof coordinates after CPU-path optimization
Repeat large native line-preservation and semantic rich review tests. Verify line/column and raw byte navigation for CRLF, supplementary Unicode, and ordinary ASCII code; repeated notes must retain proven identities and touched notes must require review. Host profile/coordinate scan benchmarks measure exact computation, not native UI.

### Standalone browser large-source highlight
Open spectralMultiCursor.html independently of VS Code, load a disposable large C++ source. Search a common identifier/word, try double-click and regex search with and without results. All actual nonempty matches should persist in rich HTML, plain projected source remains unchanged; a note/attachment label is not overwritten. Verify repeated matches in an SVG text label and navigation to the one anchor per listed SVG match. Invalid regex and zero-width regex must return without hanging or inserting empty spans. Standalone results remain complete (not paginated); native responsiveness should be tested. Optional read-only planner benchmark: from the extension folder, `node --expose-gc test/benchmark-standalone-highlight.cjs path/to/source.cpp`.

### Standalone large result listings
Search a common word in a disposable large rich document with Show Search Results. All highlights remain persistent; listing initially shows 200 rows with absolute count. Next/Previous moves between pages; click a result for exact selected highlight. Show all restores complete-list popup Find/copy/read-aloud, Page view returns to prior page. A changed or detached highlight should report rerun rather than select another document; note-search in same color replaces the pager. Check native responsiveness and byte-exact source.

### Large native HLT merge material selection
With two disposable source-sized HLT files (roughly 35,000 logical rows and
many separated changes), choose Left/Right/Both on multiple hunks and use
Locate current in the lower rendered preview. Confirm exact raw material,
style spans, later location after earlier inserted/removed rows, and that
a manually edited or stale/unverified draft still refuses a verified marker.
Compare native responsiveness; the headless model measures material assembly,
not physical Tk rendering or actual Windows save latency.

### Highly formatted large HLT merge geometry
Test a disposable 30,000–40,000-row pair with many short styled spans and
embedded note/media controls. Choose several merge hunks and Locate current;
verify exact later rendered row after preceding inserts/removals. Empty text,
styles and note metadata must not create extra material rows; visually
occupied controls do. Manual raw edits and stale review inputs still refuse
verified markers. Measure native responsiveness separately; the synthetic
headless geometry shape benchmark does not measure Tk layout.

### Native highlighter large result list
In spectral_on_barebones.tk load a disposable source-sized file with
thousands of matches. Search a common identifier with a highlighter;
verify every persistent match and each exact result row, same final location,
selection-limited search and no-match viewport stability. Click a later row;
after editing source or adding an embedded control, old result actions must
refuse until rerun. Keep ordinary rich save and compiler-visible source
unchanged. Compare native responsiveness; headless counts only demonstrate
elimination of redundant viewport and result-widget operations.

### Native double-click large whole-word highlight
Open a disposable native rich source with thousands of repeated words.
Double-click one; every whole-word literal occurrence should get persistent
highlighting, excluding substring identifiers, retaining case and
multiword/hyphenated options and neighboring styles/links. Save rich and
verify original plain/source bytes. Repeat with an embedded note control
near a match and verify native exact count and unchanged glyph/source.
Compare actual native timing; headless operation counts are not a Windows
GUI benchmark. Optional native test now includes real Tk Text paired ranges.

### Passive references alongside notes in visual review
Use two disposable saved rich documents with the same canonical passive
reference ID but changed label and HTTPS/editor-ID target. Open the rich
layout comparison and select the reference change; Compare selected
references should show two literal labels and targets, no active link, with
a visible fixed popup. Click a reference even when unchanged; weak/one-sided
references must show only the original side. Find a unique label or target
and verify exact matching field evidence. Escape/Close restores focus without
scrolling or saving, and branch/merged shared popup behaves consistently.

### Visual capture evidence in notes and media
In a disposable rich companion insert a typed note, SVG, PNG or WAV with a
captured source context. Edit native source, open visual review and inspect
the note or selected changed media; compare whole-source declaration,
identity/payload and nearby raw lines independently. A manually authored
item without declaration must say unknown; standalone HTML must not claim
verified compiler-source context. Click image/SVG for inert details and
check audio control remains playable, never hijacked by inspection.
Close/Escape should not alter either source or rich companion.

### Capture review separate from actual changes
Capture an explanatory note/diagram on a later source row, then make a
distant same-length plain source edit and keep the annotation raw unchanged.
In a conventional saved-pair visual comparison, All changes remains a
code/content change list; Show > Capture review reveals advisory evidence
with amber dashed cues, separate counts and Find fields. Inspect the
matched note/media: whole-source declaration differs but local/payload
may match. Identical already-flagged risk and standalone-derived source
must not fabricate a new independent warning. Switching back to All
changes restores ordinary exact navigation and merge choices. No source
or rich content is changed by these controls.

### Four-pane merge capture review summary
Open a verified combined merge whose branch and output capture observations
differ. Confirm separate Left → Right and Ancestor → merged advisory totals,
distinct from unresolved source/rich choices and explicit omitted counts.
Use each row's Review capture advisories action: only that row changes
navigation/filter, no conflict choice, no save, no export. Before a
verified output exists, output card says unavailable, never zero. Switching
to an exact conflict locate still reveals the original actual change.

### Standalone passive reference interoperability
Open a disposable rich HTML exported from SpectralWeb containing a typed
passive reference. In standalone spectralMultiCursor.html, click the button:
read-only popup shows literal label and exact target, reports unique internal
editor-ID presence or ambiguous/absent target without navigating. Synthetic
or modifier clicks should not open the popup; malformed reserved link
buttons must not execute their click handler. Copy/export using verified
existing source binding; inspect the resulting companion in VS Code
semantic review, exact typed ID/label/target retained and compiler source
bytes unchanged. This is not a general imported-HTML sanitizer.

### Portable standalone insert passive reference
In a disposable exact-source-bound standalone document select some code,
click **+ Reference**, enter label and HTTPS or #unique-editor-ID. Insert
after selection; original code and other rich annotations remain byte-exact,
new canonical source-neutral button inspectable read-only. Undo once should
restore original rich view, source unchanged. Try an invalid URL, duplicate
or absent target, Cancel; edit/switch source while dialog pending (or let
expire) and ensure no stale insertion. Test exact companion download and
VS Code rich diff; label/ID/target survive and source bytes unchanged.
Do not open a link target; no remote listener implied.

### Passive reference copied identity diagnostics

In a disposable rich document, create a passive reference, copy its rich
HTML so two buttons share the same ID, then click each. Both should explain
that the identity is ambiguous and not open anything; removing the redundant
copy should restore the original click without changing its ID. Recreate
an intended separate reference using the normal insert command rather than
renaming authored IDs. Test an internal reference whose target has been
deleted, duplicated, or is the root/reference itself; VS Code explains
the reason without navigating, and standalone inspection reports the
target status with no navigation. A normal VS Code HTTPS reference still
requires a native modal confirmation; cancel leaves the document unchanged.

### Reuse a passive reference (independent annotation identity)

In a disposable source/rich pair, create a passive reference at one source
location. In VS Code run **Spectral Web: Reuse Passive Reference**; choose it
in the list, optionally edit prefilled literal label and target, and supply a
different source index. In portable standalone select a new caret, click
**+ Reference**, choose the existing reference in the reuse dropdown, then
Insert reference. The original retains its exact ID, target and label; the
new button has a distinct ID and unchanged compiler-visible source. Undo
removes only the newly inserted reference. Duplicated or missing-target
references are omitted, with counts shown rather than arbitrary reassignment.
No URL is opened; cancel or concurrent document change must not insert.

### Native HLT reference reuse

Open a disposable named verified source in spectral_on_barebones.tk, insert a
passive reference through the local Ref menu, then put the caret at a new
source location and open Insert passive reference. Click **Load existing
references** and select its literal label/target from the read-only picker.
The existing reference is not modified. The label, target kind and target
prefill while source index and affinity stay as chosen. Edit fields if
needed and Insert reference. Two N carriers should represent independent
identities, with unchanged compiler-visible source. Undo latest passive
reference removes only the newest window and retains sidecar recovery.
An ordinary N note is not reusable here; duplicate/unverified typed carrier
inventory should refuse; a native editor-ID target is literal, not a
resolved DOM location. No URL opens, and Ctrl+S remains explicit.

### Locate a passive reference target in visual diff/merge

Compare two disposable Spectral HTML/source pairs containing a typed
editor-ID reference to a known uniquely ID-labelled annotation or source
span away from the button. Click a reference in either rendered pane or
select its change and Compare selected references. Its read-only detail
shows target status. Click **Locate exact target in this pane**. Only that
pane scrolls; a blue dashed target outline (not an orange diff selection)
appears, with Return to selected change. Return or Esc restores the diff
position and clears the blue cue. No URL opens or merge choice changes.
Try a missing target, a copied duplicate (including a duplicate ID inside
an SVG) and a target hidden by layout: do not guess a location. External
HTTPS remains literal-only. Verify the same controls in four-pane merge.

### Rich review repaint performance

On a large two-way and four-pane visual diff with many dense code/enrichment
changes, scroll both directions, including over wrapped blocks; verify the
orange active outline, overview rail and connector still follow measured
positions, and linked scroll behaves as before. Resize the window or scroll
a nested diagram/overflow control, then immediately use Pick change. It
must hit the *current* geometry, not stale earlier coordinates. Locate a
passive reference target and Return to selected change; its separate blue
outline must remain precisely clipped. Record whether scrolling feels
smoother on Windows; headless operation counts are not native timings.

### Large rich review Find and paired note lookup

In a large rich review, enter a literal term into Find, switch category
filters (including Capture review and Unpaired), repeat with different
letter case, and use Enter/Shift+Enter. Counts, source-ordered jump
options, exact selected change, and matching-preview evidence must stay
correct. Select a verified paired note/reference on either side; compare
both literal branches. An unpaired or ambiguous note must not fabricate
an opposite branch. Repeated selection, scrolling, and Find category
changes should avoid needless lookup work; native GUI latency is still
to be measured on Windows.

### HLTdiff repeated exact merged material location

With a large path-independent HLT or plain-source merge, make mixed left/
right and both-side choices, then navigate several different diffs and use
Locate in merged rich view. Each highlight should cover precisely the
selected logical rows; no empty/omitted choice invents a marker. Repeated
Locate on unchanged choices can reuse the exact span proof, but must
refuse if either input, raw draft, rich draft, live side, or merged choice
has changed. A new accepted choice or fresh comparison must not reuse an
old proof. External path-dependent HLT references still use a fresh
material proof. No save or source change occurs.

### Large code visual alignment and source hunk cues

Compare two large conventional source/HTML pairs (e.g. tens of thousands
of physical lines with a few code changes). Where raw projection matches
exact source modulo EOL, both visual source change markers and up to 256
sampled unchanged-line scroll anchors should now be available even beyond
500k UTF-16 units. Verify the exact changed text, selected marker/connector,
linked scrolling before and after a changed line, and no highlighting of
rich-only note labels or explicitly hidden text. Try CRLF, a supplementary
Unicode character, and ordinary source surrounded by notes; a structural
gap without source text is not a guessed marker. Legacy lossy layouts may
remain unplaced. The read-only diff has not widened remote insertion or
save limits. Actual native timing and render density limits remain to be
tested on Windows; test on copies, never your only source.

### Dense rich linked scroll

Open a large annotated visual comparison, scroll both original panes,
resize and scroll inside an overflowing diagram, then scroll the source
again. Linked context should update after the nested geometry changes
without bouncing or jumping on the nested event itself. In a sparse
review, all verified rich pairs remain available to the scroll map; in a
dense review, bounded samples cover the full document and prioritise
notes/media (all if within their available budget), with unchanged-source
samples measured separately. Every exact change must still be selectable
and show its existing actual markers, irrespective of sampling. Toggle
Link scrolling off/on and verify no jump until the next real root scroll.
Native physical performance remains to be measured on Windows.

### Dense rich review transport
Open a rich two-way comparison with many thousands of style spans and
a verified four-pane merge preview large enough to use the compact
display format. The source and enrichment changes, original colors,
notes, reference details, selected change and conflict choices must
match the previous full typed representation. Test a sparse large
source pair too: it retains the ordinary JSON route to avoid packing
cost. If a display cannot be decoded, the panel should report that
and direct you to the source-aligned review; no file was written or
choice applied. Decoded, media and node budgets are unchanged.
Physical webview timing is not yet certified; compact is a payload-size
optimization for dense/near-budget cases, not a guaranteed speedup.

### Large exact text-heavy styled comparisons
Compare a tens-of-thousands-of-lines source/HTML pair with dense simple
color/style spans, notes and a small source edit. Verified exact raw/EOL
layouts can now exceed the ordinary 85k node limit within a separate
120k predominantly simple-source budget; a two-pane extended text-heavy
comparison may use compact transport while respecting independent
complex-node and packed page limits. Both source cues, full formatting
and note identities and linked scrolling must remain available. A
legacy lossy or highly complex document must retain the ordinary limits
and refuse safely instead of guessing. Record native render/scroll
responsiveness; the larger capacity does not yet certify native speed.

### Reused exact visual lexical snapshot
Open a dense rich source comparison and a standalone HTML diff, including
notes, SVG, tables/formatting and CRLF. Verify source and rich markers,
counts, exact note content and source-aligned evidence are unchanged.
Change a saved input and reopen; an old lexical snapshot must never be
reused across file revisions. Stale companion and unsupported layout
refuse as before. Only redundant host parsing is removed, not independent
rendered projection or source checks.

### Repeated style evidence in dense review
Compare two dense styled files with repeated identical formatting
around different source lines and a few code/media edits. Verify each
formatted block still has its own correct source/line context and
change status, even if styles are identical or attributes are serialized
in a different order. Native timing may vary; the verified performance
change removes redundant hashing without changing rendered content,
source, merge decisions or note/media evidence.

### Inspect saved explanations for active pair
With the saved kdtree.js / kdtree.js.html walkthrough, focus its plain
source and run **Spectral Web: Inspect Saved Explanations for Active
Pair**; one native confirmation (paths/digests) should replace both
file pickers. Cancel once and ensure no panel opens. Approve, verify
the same inspection as the explicit two-file command; repeat while
the corresponding ready rich tab is active. Existing note/media
context records should be unchanged. If an unsaved source or companion
edit exists, or another process changes either saved file while the
confirmation is open, inspection must refuse. The rich draft itself is
not inspected by this saved-only action. Verify the optional new JSON
export does not alter either input.

### HLTdiff note and attachment text previews
Compare a pair with an embedded note and a relative referenced note
whose resolved filename contains spaces. Click each note; Unicode,
leading indentation and line breaks should be readable, with no
external applications launched. Test a missing reference, a binary
attachment and a text attachment over 256 KiB; each should show
specific bounded text-preview-unavailable information without hanging
or changing any raw HLT atom. Close the popup and verify ordinary
review, save/export, and image thumbnail interactions remain intact.

### Offline AI request validation (Node and Tcl)
With an ordinary UTF-8 token-free SIP hello or note JSON template and
no running listener, run `node sip_client.cjs --check-json request.json`
or `tclsh sip_client.tcl --check-json request.json` from the respective
client directory. Exit 0 means only the local format is accepted;
there must be no connection, no document/revision/grant result and no
token requirement. Repeat with malformed JSON and with a token field:
exit 3, no payload/secret output. Then use the normal human-granted
session/hello and actual live client only if authorized.

### Standalone verified pair ZIP
Open the standalone HTML file locally, use Source file → Open exact
source for a disposable UTF-8/CRLF source; add a note, then choose
Download verified pair (ZIP). Extract the one ZIP into a separate
folder and open the plain/HTML pair in VS Code; compiler-visible bytes
must match the initial source exactly. Make a deliberate code edit in
the rich editor and request the pair again: Cancel once, then approve
after review, confirm the exact changed code and rich note in both
archive members. Modify the rich/source draft while the confirmation
is open if possible; stale confirmation must refuse. The app never
claims a download overwrote either source or HTML. Separate source and
companion controls must still behave as before.

### Actual Windows rich-highlighting performance diagnostics
Open the rich view of a disposable large source (e.g. SmSurface.cpp).
Ctrl+B → Options → Start performance diagnostics. Double-click a
common code word and use normal regex highlighting; pause about a
second after each action. Options → Stop performance diagnostics →
Show performance report. The JSON must contain only bounded counts,
fixed operation names and elapsed ms, with no source text/search
term/path/file identity. Null two-frame values are fine when hidden
or stopped; they are approximate animation frame opportunities, not
actual paint. Existing rich highlights and source bytes must remain
unchanged by diagnostics. Copy report manually if sharing desired.
Start again and verify prior records cleared; no recording by default.

### Three issues reported 31 Dec: modified marker, double-click and large opening
Open a normal saved source with companion. Change a note or apply
formatting without changing the plain source. The always-visible
Spectral rich badge should immediately show **● Unsaved rich changes**,
and rich tab title should mark after native host acknowledgement.
Ctrl+S from the rich view: badge and Spectral title marker should clear
after confirmation, and both source and .html exact contents can be
checked. Git M may remain; it does not prove an unsaved buffer. Try
undo to exact saved view, cancel/conflict and a later edit while a save
is pending; no premature clean badge. Ordinary source Save must not
overwrite the dirty companion.

For SmSurface.cpp or similar, double-click an ordinary visible word
several times (including immediately after selection changes); one
double-click per highlight, no triple click needed. Click empty space
and note controls; no guessed code word. Verify phrase/punctuation/
hyphen modes and SVG text as before. Open a new large plain source
without companion; loading indication, exact projection, no source
change merely from opening. Native latency still requires actual
desktop measurement. If slow, use Ctrl+B → Options → Start
performance diagnostics; perform double-click/search, wait briefly,
Stop → Show performance report and copy voluntarily.

### Explorer two-file visual review (native pending)

Select the two source files in the showcase Explorer with Ctrl+click, right-click the intended left source, and choose **Spectral Web: Compare Selected Source Pairs**. Verify no pickers, the actual left/right paths in the native confirmation, and the rendered diff with the correct earlier/later order. Repeat for the two HTML companions using **Spectral Web: Compare Selected HTML Files**. Decline and repeat after editing one selected file without saving; neither case should open a review or write any files. Existing palette workflows must still work.

### First-opening local performance report

On a fresh extension host, focus a large named plain source with its rich view closed. Invoke **Spectral Web: Open Rich Editor with Local Startup Timing**; once responsive choose **Spectral Web: Show Local Startup Timing Report**. The output should contain fixed host and renderer stage offsets, source length and companion status only. Inspect host snapshot acceptance and separate main editor handler setup; do not interpret either as actual compositor paint. Repeat for a missing companion and an existing rich layer. Verify source/companion bytes remain unchanged by measurement, a normal open does not collect timings, and trying to measure an already-open rich view does not close or overwrite its draft. If an opening remains unresponsive, record approximate command-to-editable time and whether the companion existed, not a full trace with source content.

### Compact large source opening

With the rich view closed, open a previously unenriched clean large source (at least 262,144 UTF-16 code units), test the local startup timing command, check literal markup characters/whitespace and verify source projection and exact unchanged file bytes. Repeat with an existing HTML companion and with unsaved plain edits to ensure the original rich content is never discarded; those paths retain full rich markup. Headless byte measurements show less startup HTML transported, not a native rendering-speed guarantee.

### Git index merge review (offline CLI first)

Use a disposable Git fixture with a genuine unmerged conventional source and HTML companion, all three stages present for each. Invoke `spectral-git-index-review.cjs --repo ROOT --source path/to/file --page` and save the output outside the fixture. Verify labels stage 1/base, 2/ours, 3/theirs; choose source conflicts, download index choices, rerun with the choices file, then choose rich conflicts. Verify the candidate remains a preview, the Git index, HEAD and working files are unchanged, and an old manifest fails after replacing or resolving a selected index stage. Do not run merge setup against a real user checkout to test this feature.

### VS Code Git index preview

In the disposable unmerged source/HTML fixture described above, right-click the source and choose **Spectral Web: Review Git Index Conflict**. Select the fixture root/source path, verify stage IDs in the native confirmation, then complete source and rich conflict choices. The panel must remain preview-only (no save/export/navigation to mutable originals). Resolve a selected stage from a separate terminal only in the disposable fixture; bringing the panel to focus or making a further choice should mark it stale. No automatic adoption or index writes.

### Faithful Git conflict stage layout

In the native index conflict preview choose **Open rich merge layout (experimental)**. Check the upper panes show rendered ours/theirs with notes, styling and correspondence cues. After resolving source/rich choices in the parent, reopen the layout and verify the lower row shows actual stage 1 versus merged rich output. A parent unapplied choice or changed selected stage must retire the child; click controls in the child may inspect rich evidence but may not apply choices, save, export or modify index. Use only a disposable fixture for merge setup.

### Direct faithful index preview choices

In the native index preview's rich merge layout choose a displayed source conflict directly, then a rich conflict. Verify the old visual layout retires and the parent/new layout show the same updated preview revision. Recheck source, HTML and index bytes in the disposable fixture. Source changes retire prior rich decisions. Clicking a retired layout, editing a parent choice without applying it, or changing a selected Git stage must never advance the preview from its old authority. No original files or index are written.

#### Offline Git index conflict export (new-only)
With the Git index review fixture (both source and conventional companion have stages 1/2/3), resolve the preview choices, save the outer index choices JSON, and follow the README offline `spectral-git-index-export.cjs` two-step workflow. Use a new folder under an existing parent outside the selected repository. Compare published bytes/hashes with the verified preview and receipt; the conflict markers, HEAD and staged entries must remain unchanged. Repeat with the same destination (must refuse), an inside-repo destination (must refuse), and after resolving one staged file on a disposable fixture (must refuse). Native visual review still does not export directly.

#### VS Code isolated Git index conflict export
After verifying a complete index review, return to the parent panel and choose Prepare export to new folder. Pick an outside-repository existing parent and review the generated new directory and exact hashes. Confirm via checkbox and native modal. Compare the pair/receipt with displayed output, verify six stages and worktree unchanged. Cancel native modal and check no files; repeat with an inside-repo parent, dirty a choice before confirmation, and modify a stage in a disposable repository during confirmation (all refuse). The faithful child should offer no export command.

#### Dense HLT large-document merge performance
On a disposable rich HLT comparison with thousands of short formatted text blocks, embedded annotations and multiple separated hunks, choose several left/right/both versions in early and late portions. Verify exact merged raw and rendered text/notes/styles and the selected material marker, including same-row annotations, blank rows and late style definitions. Repeat after an external edit or unsaved side/raw/rich draft; existing guards must still refuse stale choice/marker and publication. The cloud benchmark measures slice/merge construction only, not physical Tk layout timing.

#### Dense formatted popup Find (browser and VS Code)
Open a formatted rich note or a long search-results popup containing many repeated words, including words crossing inline formatting boundaries. Search for a literal word and move Next/Previous; all matching parts remain highlighted, current parts underlined, surrounding formatting and popup text unchanged. Clear search and verify original content; compare a small search and plain text/textarea search. Repeat with markup-like literal text (angle brackets, ampersands), and verify the editor/compiler-visible source is unchanged. Cloud model planning improvement is not a native rendering benchmark.

#### Repeated formatted popup Find navigation
Open a long formatted note/results popup containing many repeated literal words. Find and use Enter/Shift+Enter rapidly; verify current underlining (all styled parts) wraps correctly, scrolls to the last requested occurrence and does not jump back to earlier asynchronous locations. Clear query, change query/color, change note/results content or close/reopen a replacement popup while navigating; the new search must recompute, not highlight or scroll detached previous content. Confirm existing small/textarea Find, note formatting and compiler-visible source unchanged.

#### Large plain-text note popup Find
Open a long note in the textarea-based note popup and Find a frequent literal token. Use Enter/Shift+Enter repeatedly; current highlight and caret start should move to the correct occurrence, including wrapping, without recreating all overlay hits. Change the note value, query/color, or double-click temporary overlay highlights and retry; the overlay must rebuild from current literal text. Clear/reopen the popup, including a different target, and verify no old overlay scroll/focus, no change to note value or compiler source. Small notes should behave normally.

#### Stale semantic image in merged HLT preview
In a disposable HLT review, manually add a valid referenced semantic image in the raw merge and render it. Re-encode the PNG externally (same decoded pixels, different bytes), or substitute a different image. Ordinary Raw->Rich refresh must hide stale pixels and keep the exact raw draft in read-only recovery; unchanged raw retry/Save must refuse, even after restoring earlier bytes. A fresh comparison (or deliberately corrected raw merge) can reverify. Repeat without original-side image dependencies and confirm the original HLT files and target remain unchanged on refusal.

#### Native merged annotation inventory
Open the HLT three-way showcase, make left/right/both choices and obtain a verified merged rich view. Click **Merged annotations** beside Inspect metadata: the inventory should count the CHOSEN merged notes/images/media/references, not merely the originals, show semantic image labels (if present), passive literal targets and bounded record rows. Click a row to see the blue marker in the lower-right rich pane; no note, command or attachment should activate, no cursor/source/tag should be saved. Close inspector to clear marker. Change raw/rich text, make a new choice, or change a captured attachment externally; stale inspector row clicks must refuse and require a fresh verified preview. Conflicting best-effort rendering has no exact annotation inventory.

#### Exact HLT merged annotation location
In a verified rich merge put two note buttons and an image on the same logical row. Open Merged annotations and select each record; the status should identify its exact native Text index if the actual index/count/dump and retained token proof succeeds, rather than always the line start. The blue mark must not change saved HLT or activate any atom. If native index proof is unavailable, status explicitly says row only. The optional physical Tk semantic view suite includes exact ASCII image/note cell coordinate and identity checks; run it on Windows to validate real native index semantics.

#### Native annotation navigator (barebones)
Open a disposable source/HLT pair with several N buttons (including two referencing the same note on the same line), a PNG, a file/media button and a verifier hook. Choose Navigation → Inspect annotations (read-only). Verify counts, literal safe filenames, actual native index locations (including close adjacent buttons), and that Locate or double-click scrolls/moves the caret without opening notes, playing media, invoking hooks or changing source/HLT. Change source or reopen the same file, then try an old row: it must refuse until Refresh. Confirm Close Navigation Windows also clears the navigator. Compare before/after source and HLT hashes. Optional physical Tk navigator test exercises actual Text/GUI Locate and stale state; headless tests alone do not certify native GUI.

#### Explicit native note preview
In the annotation navigator, choose an ordinary N backed by a .txt under the current document folder, press **Preview Note**, and inspect literal text in the disabled lower pane. Include UTF-8, CRLF, tabs, brackets, and existing formatting; control/bidi characters should be displayed as escapes. Confirm no note command, media, file or hook opens and no source/HLT/note bytes or caret change. Select a different row, Refresh or page: clear the preview. Try non-N, an external or symlinked note path, invalid UTF-8, a note larger than 64 KiB or a stale note mapping; refuse conservative preview without affecting the document. Ordinary human-operated N buttons remain unchanged.

#### Offline native HLT annotation utility
Follow the direct HLT guide in skills/. On a disposable pair, create a unique anchor file with literal current source (no extra BOM/newline) and note. Run the shipped tclsh candidate tool with --original and explicit noncanonical --out. Then annotate that candidate with a genuine local PNG using --png-file, both side choices, and an anchor crossing existing styled T records. Verify source/original raw hashes unchanged, output receipt verifies source and old records, candidate HLTdiff retains all original enrichments, copy candidate into a second conventional pair, open, verify actual N and raster image placement/pixels, dirty/save/reopen and repeat source hash. Refuse stale source, ambiguous/empty anchor, conflicting HLT, invalid encoding/PNG/SVG, existing output and canonical --out. Optional real Tk restore test uses actual generated EN and EI candidates; Linux headless proof alone does not certify Windows rendering.

#### Batch native annotation plan
Create a literal version-1 JSON plan with notes and a real PNG Base64, unique source excerpts (including an anchor crossing T/styles), deliberately put several at the same logical cut and order them differently from source order. Run --plan-file to a new noncanonical HLT. Review receipt IDs/positions, HLTdiff rich and plain source, actual N/PNG rendering and unchanged source/old HLT/plan bytes. One malformed/ambiguous item or an unexpected path/command key must refuse the whole candidate. Compare native open/save/reopen on a disposable canonical pair. Optional physical Tk test now includes actual batch-generated note/PNG candidate restore.

#### Offline semantic PNG labels
On a disposable pair, use native offline single PNG with --image-id and --alt-file (single-line literal UTF-8), then a batch PNG with optional alt. Verify semantic ID/alt and decoded RGBA in HLTdiff's image metadata/inventory, source projection and original bytes unaffected. Native open/Save/reopen should retain the v2 metadata on exactly the intended image and source; different valid PNG transport with identical decoded pixels is acceptable for v2. Refuse duplicate old/unused semantic ID, malformed label, changed label file, and native aggregate budget overflow. Ordinary unlabelled PNG is unchanged. Actual native optional restore test extended; cloud headless verification is separate.

#### Explicit live semantic image label inspection
In the native annotation navigator select a PNG with a valid v2 semantic label and click Inspect Image Label. Verify the ID, alt, dimensions and decoded RGBA match the selected live photo, no backing file opened, no selection/caret/source/HLT changes. Ordinary unlabeled image must refuse rather than invent a label. On a disposable fixture change its pixels, tag range, tag identity/binding or document; stale or invalid proof refuses. For a v1 canonical transport label, status identifies canonical PNG SHA-256 instead of decoded-pixel digest. Actual physical Tk navigator test exercises the button and changed photo samples; headless proof is separate.

#### Repeated SVG label search and metadata preservation (both web editors)
On a disposable rich file insert a diagram with one text label containing a repeated identifier, including one occurrence split across two tspans; add the same identifier to an SVG title/desc and a text element inside defs and to a passive attachment label. Search with the regex toolbar, then double-click a visible repeated word (VS Code). Every visible match should retain its text and original fill and show the selected highlight; metadata and hidden definitions must remain byte-for-byte as in the live DOM, with no appearance or source changes outside the intended highlights. Two separate diagram text labels must never be joined into one regex hit. Verify the result list anchors and save in a disposable source pair, compare exact source bytes and reopen. Try a dense label (hundreds of repetitions) and the large source fixtures; headless style-read counts do not measure native Chromium/Windows paint speed.

#### Clone-free local indexes in large VS Code rich editors
Use a disposable large source in the rich editor. Invoke the existing local selection-by-index/Go To command for a late line such as 35000.0, select a short range, and use a local caret-index readout. Compare the selected source and native caret with the previous build; test blank lines, end, Unicode supplementary characters, tabs and a rich diagram/note with deliberately authored cursor-marker/line-number class names in its own markup. Existing legacy editor coordinate behavior (which counts rich labels) must remain unchanged; do not confuse these local indices with SIP's independently verified compiler source coordinates. Source and rich markup must be unmodified by selecting/reading indices. Cloud clone/visit counts and model timing are not a native Windows responsiveness measure.

#### Standalone local index forward/inverse and rich identity
Open the portable browser editor in a fresh disposable document. Insert repeated literal lines in one Text node (including CRLF split across adjacent Text nodes using a local test fixture), then invoke the documented local Get Index, Insert @, Cursor @, Select @ and Move SVG. Verify 2.1 targets the second repeated line, 1.end stops before its newline, blank consecutive BR rows count, inline bold spans contribute their preceding text columns, and a local 0.0 or out-of-row index refuses. For DIV/P the prior occupied row causes a new row, empty blocks retain a row, and leading blocks do not invent a blank. Numeric columns remain UTF-16; this local rich-inclusive coordinate is not SIP's source scalar coordinate. Turn line numbers on/off, test an authored SVG marker-class and a trailing note, confirm ordinary transient labels are not counted but rich labels are, line.end of a trailing complete atom is external. Try py after consecutive blank rows, and a line end inside a multiline rich label (refuse without changing redo history). Read/select indices must not normalize or mutate live DOM, including adjacent text-node identities. On large source use late-row and document-end operations; compare source bytes after intended edits. Headless operation counts do not verify native browser timing.

#### Clone-free portable exact-source verification
Open a disposable exact UTF-8 source (BOM/CRLF, tabs, trailing whitespace and Unicode) in the standalone editor. Add a note/diagram or paste an exact source segment. Use Bind source / Download verified source and Download verified pair; compare exact source and companion metadata with the previous release. Add genuine code changes and ensure review/cancel/stale-input refusal are unchanged. A true line-number marker stays out of compiler source and saved companion, an authored SVG marker-class keeps its rich identity; no projection clone or source mutation is needed. The necessary detached rich serialization and placement transaction copies still occur. The headless timing measures projection work, not physical browser saves.

#### Portable editor repeated double-click and large openings (Edge)
In a fresh extracted copy, open `development_tools/SpectralHtmlEditor/spectralMultiCursor.html` in Edge and load a disposable large Spectral HTML (e.g. SmSurface.cpp.html). Double-click short identifiers such as a or if (no document-wide highlight), then a three-or-longer identifier such as int, then return, then return again; confirm only whole-word occurrences are highlighted, repeat does not freeze, note/media/diagram styling survives and source projection remains exact. Click whitespace, interactive controls and triple-click to confirm no unintended search. The toolbar's explicit regex remains a separate substring search. Repeat on plain large source and rich HTML with more than 65,536 direct child nodes, verify exact content and notes/links/media behavior after load. A very dense double-click should refuse visibly without changing the document. Cloud headless counts are not Edge responsiveness certification.

#### Offline HTML note batch
On a disposable conventional UTF-8 source/HTML pair with exact source metadata and projection, follow the direct HTML `skills/SPECTRAL_CODE_WALKTHROUGHS.md` note-batch instructions. Use three or more nonmonotone positions on one line, including two notes at the same cut, then preview. Confirm no files were created. Inspect the scalar columns/byte offsets and note order; approve exact output only in a new isolated non-Git folder, verify the source SHA-256 remains unchanged and original companion bytes unchanged. Open the new candidate, inspect all new and prior notes plus formatting; compare original rich view and save/reopen disposable candidate. Modify a plan or original after preview and verify old approval refuses. The CLI tests verify bytes and identity, not physical Windows browser Save timing.

For a large exact saved source/companion pair (up to 2 MiB source, 8 MiB HTML, two million UTF-16 source units), repeat the offline note-plan test with up to 32 widely separated and repeated source indices. Compare the source hash and original rich view before adopting any result. The compact offline planner does not alter the existing live SIP source limit or authorize large remote transactions. A stale/legacy mismatched HTML must be reconciled before exporting a candidate; do not derive authoritative source from its metadata.

For an older but exact-metadata companion (e.g. shipped k-d tree), default offline note export should refuse the normalized legacy projection. Explicit `--legacy` preview and publication may succeed for uniquely mapped source indices, but a hidden/ambiguous boundary or any source/metadata mismatch must refuse the entire plan. Receipt must clearly distinguish preserved legacy raw projection from exact physical source bytes. Inspect and test save/reopen only on a disposable pair; legacy mode does not reconcile source whitespace.

#### Mixed offline notes and static SVG
Follow the direct HTML guide's `spectral-html-annotation-batch-export.cjs` workflow with a disposable source/companion and at least one note and diagram at an equal original cut, plus a later-index item listed first. Preview must not write; inspect note previews and diagram alt/digests, approve the separate mixed receipt only after reviewing the plan, open the new candidate and confirm original source bytes, media and same-point order survive. Try unsafe SVG (script, external resource or foreignObject) and a stale approval; neither can publish. The note-only command must reject the mixed plan. Check original source hash again after rich save/reopen on disposable pair.

For the mixed local annotation plan, include a styled literal explanation, a small prepared PNG and a canonical PCM WAV with valid digests and alt. Verify no source hunks in rich diff, note popup, static/raster previews and bounded waveform/explicit playback; approve only to a new isolated pair. Repeat save/reopen on a disposable copy and compare source hashes. Invalid asset digests, paths, staged tokens, unsafe styles or media and pixel/duration overloads refuse. Browser smoke now also exercises short double-click refusal and repeated standalone span identity; run the optional native browser check with a working CHROME_PATH (Chrome, Edge or Chromium).

#### AI/human multimedia merge showcase
Run `launch_spectral_vscode_ai_human.bat` from a fresh complete extension extraction, or command palette **Spectral Web: Open Rich Diff/Merge Showcase** → **AI walkthrough and human code edit**. The fixed disposable three branches contain synthetic source, an independently inserted human line/note, and AI note/SVG/styled text/PNG/PCM. Inspect the exact merged source, all seven annotations (including prior/human), visual media and provenance. Export a verified pair only to a new isolated directory, compare source SHA-256 to the left branch and open on a disposable copy. This is a verified independent edit case, not a forced conflict; existing original conflict showcase remains. Trust only the intended disposable workspace. Headless actual host protocol/CLI tests do not certify physical Windows rendering.

### Native AI/human HLT walkthrough showcase
- From `development_tools/JMWrap` run `launch_hltdiff_ai_human.bat`. Check the two independent changes and choose L for the human guard and R for the AI walkthrough if not already selected.
- Open **Merge → Show Merge Preview**. The bottom-left raw HLT and bottom-right rich preview should agree; all four embedded notes should display the correct text when clicked, and the readable tax-flow PNG should render. Inspect the changed source and verify there is one of each annotation.
- Write only a distinct merged HLT output. In a fresh folder copy it as `lesson.js.hlt`, open in the native editor and explicitly Save. A new `lesson.js` should project identically to the demo left branch. Compare exact bytes, and ensure the original six files stay unchanged. Native GUI verification is distinct from the headless test.

### Portable pair verification
- In the standalone browser editor bind an exact source, add notes and/or static media, and choose **Source file → Download verified pair (ZIP)**. Then select that same ZIP with **Verify downloaded pair (ZIP)**. The status should show matching exact archive/metadata/source projection, without opening or altering the current editor or source binding.
- Change one byte in a disposable copy of the ZIP (or choose an unrelated ZIP) and verify refusal with an explanatory status. After verification, continue editing the original rich view and check its source/companion download still works. Verification is read-only, not an import or permission to activate arbitrary authored content.

### Portable closed pair opening
- In standalone, open a plain source via **Source file → Open exact source**, add a native note, choose **Download verified pair (ZIP)**. Open a different exact source, optionally edit it. Select **Open verified pair (ZIP)** and choose the prior ZIP. Cancel first (unchanged editor), then reselect and confirm. The original source and note should reopen; clicking the note opens its text. Download a verified pair again and compare exact plain source bytes, including BOM/CRLF/trailing whitespace.
- **Download previous rich recovery** must contain the replaced rich draft and exact original bound source (and candidate source when independently verified). Input files on disk are unchanged. A pair with unsupported styling, noncanonical SVG/PNG/audio, noncanonical references or arbitrary embedded markup is outside the closed opener and should refuse without losing any current data; **Verify downloaded pair** remains read-only.

### Closed typed AI note/static SVG pair
- In the closed portable pair opener, a pair with typed native notes and canonical SIP static diagrams (including styled explanation SVG) may now open. Verify that the notes click, the diagrams render without active HTML, and reexported source bytes and rich material/IDs/contexts match. Try a deliberately unsupported active SVG, duplicate note/diagram ID, foreign style, noncanonical PNG/audio or arbitrary SVG: closed open must refuse the whole file and retain current editor. Read-only verification remains separate and does not certify active content.

### Portable direct conventional pair
- Select the source and matching portable-generated `.html` companion together via **Open source + HTML companion (2 files)**, in either order. Confirm open, verify exact source and notes/canonical static diagrams; reexport and compare. Choose mismatched names, stale source or a companion with an unsupported shell and confirm refusal without any current draft loss. No ZIP repack is necessary.

### Portable closed canonical PNG + PCM
- From an isolated portable default pair, use the offline typed annotation batch to add a real canonical static PNG and a bounded PCM WAV alongside notes/diagrams. Open the pair directly or as verified ZIP. Confirm exact compiler source, image dimensions/appearance and manual audio controls (no autoplay or loop). Reexport and compare canonical material. A structurally valid image with invalid scanline/filter/truncated/overlong deflate output, noncanonical markup, audio autoplay/loop, external URL or foreign style must refuse without replacing the current draft. A browser without native deflate streaming must refuse PNG opening, not claim decode proof.

### Portable closed highlighting and passive references
- Open a verified portable pair with ordinary nested bold/italic/highlight spans (e.g. background-color, font-weight), basic DIV/P code rows, safe root font/background, styled native note and canonical passive reference to an inline ID. Confirm exact visible formatting, note popup, passive inspection without navigation and exact source/HTML reexport. Try unsupported CSS display:none, position:fixed, url(...), extra event attributes or duplicate target IDs; whole open should refuse and preserve current draft.

### Dense editor search boxes (both browser editors)
On a disposable large file (e.g. SmSurface.cpp), search a very common
single character in a coloured regex box (not double-click). For a search
requiring more than 16,000 persistent text pieces, no source, SVG or prior
colour is modified. With Show search results off, the status explains the
limit; enable it and repeat for a temporary, clearly labelled preview of up
to 200 complete single-node matches, without persisting highlights. Click
one to select and scroll to the exact text, then edit any source or switch
documents and click an old preview: it must refuse as stale. A narrower
regex or less frequent short term still colours and lists all matches
normally. Test a combination of source and multiple formatted SVG labels
whose aggregate exceeds the limit; the whole request must refuse colouring,
not partially colour the first stream. Native paint and arbitrary regex
run-time are not certified by headless tests.

### Exact VS Code-native pair in the portable editor
In SpectralMultiCursor.html choose Open source + HTML companion (2 files),
and select an exact saved VS Code pair with the original export shell,
ordinary supported inline formatting and notes. The confirmation explains
local styling and exclusion of the archived scripts and outer interface.
Verify notes/open/reexport and compare raw source bytes. A stale companion
or custom outer shell must refuse and leave the current editor unchanged.
This route requires local Web Crypto and exact detached HTML round-trip;
legacy HTML whose stored source metadata disagrees with its source file
cannot be silently paired.

### Native Tk dense search preview and whole-word cap
Open a disposable large source or HLT (e.g. SmSurface.cpp) in
spectral_on_barebones.tk. Choose a common single-character search box query
with Remove Previous enabled. If the search requires more than 16,000 native
result ranges, prior persistent styles, result history and source must remain
unchanged; a separate temporary list shows at most 200 original exact matches.
Double-click or select a row and press Enter/Select match to select its exact
span, with no persistent colour. Change the source, insert a note/image or
reopen a different file, then click an old row; it must refuse. Close the
preview, narrow the query, and verify ordinary formatting, result rows,
selection-only, multiline/-count and Next/Previous work normally. Short
double-click words are already refused; a repeated three-character word
above 16,000 hits must leave the native rich tags and modified state unchanged.
A failed preflight should not partially colour. Run the optional native Tk
search formatting, result binding, arrow navigation and double-click groups
with a real display; the headless model does not certify Windows paint latency.

### HLTdiff large changed lines and alignment blocks
Compare two disposable files with a 4,001-character line differing in its
middle, then files with an insertion of at least 1,200 lines. Check the
current-diff status says "conservative inline ranges" for the long/dense
case, the exact shared edges and ordinary small inline differences remain
visible, and the orange current-block outline/linked scroll remain stable.
Try byte inline mode with a short unmatched tail and confirm that tail
is highlighted. Choose L/R and save to a separate test output; compare the
exact input/output bytes, with no visual alignment rows added.
Optional actual native Text padding check:
`node check-spectral.cjs --tk --optional-only --suite "Native Tk HLT large alignment padding and inline budget"`.
The synthetic Tcl algorithm benchmark is not a native layout/paint benchmark.

### Dense literal search pagination (both browser editors)
On the large SmSurface source, enable Show search results and enter a very
frequent literal short identifier/character (for example a). The temporary
list reports the complete bounded one-node match count, and has 200 rows
per page; Previous/Next and First/Last navigate without persistent colouring.
Select the final hit and verify its exact selected characters and location.
A source or embedded-material change must invalidate the page and its old
links. A regex with metacharacters keeps the deliberately limited first-200
preview. A literal index that exceeds its 100,000-hit / 4 MiB / 150,000-part
bound is explicitly partial or uses the first-200 fallback, never labelled
complete. Cross-format multi-node hits are explicitly omitted in this
temporary one-node navigation mode. Normal-sized persistent searches are
unchanged. Browser/Edge responsiveness requires actual native checking.

### Native Tk complete dense literal paging
In the native editor, search an unrestricted short literal term with empty
left/right contexts (e.g. a on SmSurface.cpp). Dense temporary results now
include all exact native Text matches up to 100,000, with 200 rows per page
and First/Previous/Next/Last controls. Select the final visible row; verify
the original native source span and unchanged rich formatting. Change the
document or embedded object coordinate layout, then request another page:
the original temporary proof must be revoked. A query with regexp
metacharacters, active context or selection restriction retains the
first-200-only temporary preview. A literal above 100,000 is explicitly
labelled partial. The no-colour behavior and ordinary manageable
persistent search remain unchanged.

### Portable HTML-only declared source
In spectralMultiCursor.html choose Source file → Open HTML only (declared
source) with a disposable canonical source.html. Cancel once, then accept;
check the provenance status, original notes and exact downloaded UTF-8 bytes.
The independent two-file command should still refuse a mismatched physical
source. No silent fallback or original file overwrite.

### Cancellable explicit regex search (both web editors)
In a disposable rich file containing `alpha beta` and `alpha gamma`, enable
or disable result listing, then enter `alpha\s+\w+` in a coloured search box.
Two exact matches should be coloured and the compiler source must not change.
Try `^(a+)+$` against a line of 50 a's followed by !; the search should return
no match or a time-limit message within about two seconds on an otherwise idle
computer, without freezing the editor or replacing previous results. While a
search is pending, enter a new pattern or edit/switch document; old results
must not appear. Test an invalid regex and then a literal; the latter should
remain responsive, including one- and two-letter explicit search. This smoke
test is for the explicit Enter-in-search-box route, not all regex commands.

### Interactive Highlight and Multi-Regex popups (both web editors)
On a disposable rich file with `Alpha`, `beta` on the next line and
`GAMMA`, use the Highlight popup with `Alpha.*?beta`, colour 1 and flag
`s`. The cross-line colour should appear without changing source or the
case checkbox. Then use Multi-Regex with lines `alpha`,
`/beta+/ @2`, and `/gamma/i @3`; check ordered colour/results and the
case mode from each pattern. Try a pathological or invalid second regex in
a batch; earlier deliberate colours stay, later patterns stop on timeout,
and the report distinguishes refused and completed patterns. Start another
search or edit/switch documents during a batch: obsolete remaining patterns
must not appear. Try 33 lines; no colour changes. These tests concern the
interactive popups, not synchronous local script compatibility commands.

### Exact selected source navigation in the rendered merged layout
Open the three-way rich merge showcase or a disposable exact source
conflict. Select a source alternative and resolve remaining rich choices
until verified merged output appears. Choose the source conflict again
and press **Locate selected result in merged pane**: the ancestor and
merged row should outline the precise selected edit, without changing a
choice or saving. If the ancestor is retained and exact unchanged evidence
is available, the control explicitly says there is no changed output
marker. Ambiguous/coalesced/multi-hunk changes should instead defer to the
verified output/original source review. Change a choice while an old
layout is open; its old navigation action must retire. Compare input file
hashes before and after. The physical VS Code optional host smoke now
also locates the selected result, then chooses ancestor via a separate
deliberate choice; it remains unexecuted in the Linux cloud without VS Code.

### Rebase an ordinary C++ edit beside escaped operators
Create disposable exact paired versions of `int foo(int &a);` with
`&amp;` in the rich HTML and an existing nearby note. Independently change
the identifier to fooL and fooR, open three-way rich review and select one
source choice. The chosen identifier, original escaped operator and note
should appear in verified merged output; the source is unchanged until
explicit export. Compare exact saved source and companion bytes. Attempt
an insertion directly against an entity or a change crossing a note or
markup boundary: the narrow fallback must refuse rather than normalize
the HTML or guess a location.

### Selected stable-ID annotation in rich merged output
Using a disposable paired three-way fixture, give the same existing note ID
different contents in the left and right branches (same exact source/anchor).
Resolve that choice, open the rich layout, select the rich conflict and
click **Locate selected result in merged pane**. The ancestor/actual merged
note should be outlined, not the branch conflict marker. Change the choice
to ancestor: if unchanged, the control says the ancestor annotation was
retained without a changed marker. If the chosen source moved the note anchor,
the actual anchor-change stop may be located. Include a separate earlier note
in one branch: the selected note must not be confused with the new note even
when its output ordinal shifts. No originals or export destination should
change during navigation. This native smoke is pending physical VS Code.

### Large legacy literal HTML source cue
Create a disposable pair with a 500,000+ character source and conventional
Spectral HTML with the entire escaped source as one visible literal text
node in an unframed editor div. Include a terminal CRLF and an ordinary
interior C++ identifier edit in one branch. Compare or run a three-way
preview; the raw source choice should locate its precise visible interior
change, and unchanged physical row anchors should allow linked scrolling.
Change only hidden leading/trailing whitespace or touch the trimmed
boundary: no invented cue. The exact source and original HTML must remain
unchanged; this is a navigation-only change, not SIP permission.

### Cancellable source-only Find/Replace cursors (both web editors)
In a disposable rich document, include the same word in code, an SVG label,
a note and an ordinary hyperlink. Open Find/Replace and select **Place
cursors only**. A regex for that word should install cursors in eligible
source only, preserve SVG/note/link and compiler-visible source, and close
the current dialog after success. Try a zero-width pattern and a Unicode
supplementary scalar, an invalid pattern and a pattern with more than
2,000 matches: no split scalar/partial cursor set or lost existing cursors.
Use a catastrophic regex against a long nonmatching input; the UI should
remain responsive and the worker should stop after about two seconds.
Change pattern/case/mode, edit/switch file, or close and reopen the dialog
while searching; obsolete results must not install or hide a new dialog.
This smoke is not a claim of native Windows/Edge verification.

### Guarded interactive Replace All (both web editors)
In a disposable document place the same word in ordinary code, a diagram
label, note and hyperlink. Open Find/Replace with **Place cursors only**
unchecked; replace an eligible code match with a literal word or a regex
capture reference. Only eligible source text nodes should change, with rich
material and existing styles retained; a match split across differently
formatted text nodes is not joined by this per-node replacement. Verify
one undo restores the original content. Try invalid/catastrophic or huge
expansion regex, an edit splitting a Unicode supplementary scalar, no
match, and changing document or closing/reopening the dialog while it
runs. No partial or obsolete edit should be applied. Test with actual
large file and use Ctrl+S only if the changed source is desired. This
native smoke is pending physical Windows/Edge/VS Code.

### Interactive Substitute row range (both web editors)
In a disposable three-row source add the same word on all three rows and
inside a rich diagram or note. Open Substitute and enter a regex on line
one of the popup, numeric capture expression on line two, optional flags
on line three, and row numbers 2 and 2 on lines four and five. Only eligible
literal text on the middle source row should change. One undo restores the
prior content. Include a multiline literal source node and verify both
CRLF neighbors stay byte-exact. Try invalid row range, invalid regex,
large expansion, or a new popup/document while the old worker is busy:
no outdated or partially applied edit. This is still pending native
Windows/Edge/VS Code verification.
