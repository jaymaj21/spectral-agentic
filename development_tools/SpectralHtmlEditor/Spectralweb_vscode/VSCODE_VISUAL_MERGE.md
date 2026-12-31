# Spectral Web: Visual Diff and Merge Review

**Experimental extension feature.** The production VS Code command,
host handlers and authored webview UI have been exercised together
using disposable local files and a VM DOM harness. The actual native
VS Code host/Chromium test is included but still needs to pass on a
machine with VS Code desktop installed. This is not a textual HTML
diff or a replacement for the original rich editor.

## Open a two-way read-only visual diff

Press Ctrl+Shift+P and run **Spectral Web: Open Visual Diff Review**.
Choose Left source, Left Spectral HTML, Right source, Right Spectral
HTML. No ancestor needed. The conventional source-name.html sibling
is merely suggested by the native file picker when it exists; you
still explicitly select and verify the actual companion. This is
a read-only comparison, not an implicit merge or export.

Inspect exact authoritative source changes with old/new hunk context,
raw UTF-16 offsets and hashes; original snapshots; separate semantic
rich change cards (added, removed, modified, context, anchor, order,
serialization, opaque/structural) and unpaired ambiguity groups.
Filter or search displayed rich changes by ID/type/note preview,
canonical styled explanation literal text, or its style fields.
The matched source-context view distinguishes changed local context,
uncertain/candidate identity or mapping, offset-only shifts and
unchanged local context. Raw whitespace/CRLF edits may change context
even when editor-div markup is identical. Explicitly different named
IDs are different records, not inferred modifications solely from
shared positions. Repeated anonymous records remain ambiguous when
no unique correspondence can be proved. Outer companion shell changes
are visible separately, not executed. If metadata, projection,
duplicate IDs or parser confidence are incomplete, rich comparison
is provisional and source bytes remain separately inspectable.
Unchanged local context is never a correctness or authorship proof.
Long displays and exceeded diff budgets are labelled, not silently
treated as no changes.

Both diff and merge panels offer genuine native navigation to
explicitly selected original source files, displayed source hunk
or annotation anchor where the exact raw UTF-16 boundary is proven.
The host resolves the displayed ordinal against its saved report,
not a path or raw range supplied by the webview; stale input refuses.
It verifies the opened editor text and roundtrips the cursor offset
(including known leading BOM removal). If editor normalization
prevents exact positioning, opens the selected source without an
invented selection. No source edits or saving.

## Try the bundled showcase first

On Windows, double-click `launch_spectral_vscode_diff.bat` or
`launch_spectral_vscode_3way.bat` in the extension folder. For a two-HTML-only example use `launch_spectral_vscode_html_diff.bat`. The isolated
Extension Development Host opens the bundled retry-delay comparison,
with actual saved source/HTML pairs, colored formatting, explanatory
notes and SVG diagrams. **Spectral Web: Open Rich Diff/Merge Showcase**
is the fallback in the command palette, and it never asks for four or
six inputs. The three-way showcase has one real source conflict and
one note conflict, independent left/right source and enrichment edits,
and a verified lower ancestor/merged-output row after choices. See
[spectral_diff_demo_3way/README.md](spectral_diff_demo_3way/README.md).

For ordinary conventional `file.js` / `file.js.html` pairs, choose
**Spectral Web: Compare Conventional Source/HTML Pairs** (two source
picks) or **Spectral Web: Merge Conventional Source/HTML Pairs** (three
source picks). The four/six-file explicit commands deliberately allow
nonconventional pairings without guessing which on-disk source is the
authority.

## Open a three-way review

1. Install/open this extension version in VS Code's Extension
   Development Host (or local extension installation workflow).
   Open a trusted local workspace.
2. Press Ctrl+Shift+P and run **Spectral Web: Open Visual Merge Review**.
3. Choose the six saved local files in order:
   - Ancestor (base) authoritative source, then its Spectral HTML;
   - Left branch authoritative source, then its Spectral HTML;
   - Right branch authoritative source, then its Spectral HTML.

   These are explicit inputs, not magically inferred companion
   filenames or the currently unsaved rich editor. You may select
   the same saved source for branches which share identical code.
   Cancelling any dialog cancels opening. No files are changed.
   Unsaved selected source/HTML text editors are refused. This is a
   review of saved files only, not any unsaved rich-layer draft.

The separate webview tab shows all six names and SHA-256 hashes.
Source-only branch diffs have exact raw UTF-16 ancestor offsets,
old/new snippets and hashes, including whitespace differences;
long source/hunk excerpts are marked as abbreviated. The source
and enrichment layers are separate: notes and diagrams do not
become compiler source. The rich overview lists notes, media and
their editor order, source locations where uniquely proved.
Source and rich difference cards show ancestor/left/right; no
HTML markup from the inputs is executed. For large documents,
the display is deliberately bounded and omissions are explicit: native
rich decision display data contains at most 80 prioritized records,
with conflict and styled annotation records prioritized and total and
omitted count shown. All actual conflict alternatives, source choices,
full input hashes and output verification remain authoritative.

## Choose merge results

- Resolve source conflict radio buttons first and click **Apply
  choices to preview**. The host recomputes from its original
  six exact snapshots, not HTML or a source string supplied by the
  panel. Independent source edits compose if verified.
- Once the source choices are complete, choose competing rich
  annotation payloads and click **Apply choices to preview** again.
  Noncompeting rich changes are shown for review. Ambiguous
  identities, unsupported structural changes or unverified literal
  rebase/assembly are refused rather than guessed.
- Inspect **Verified exact output**, merged source and rich overview,
  exact source and complete HTML as inert text, output-record
  construction trace and local annotation context risk filters.
  Equal payloads need not have unchanged context, and no local
  context test proves semantic correctness. Changing a choice hides
  the previous verified output until the host recomputes.

The context panel includes the bounded original note preview and exact
styled explanation text next to the before/after raw source neighborhood.
A note that says previously reviewed is not a formal attestation: the
midpoint fixture preserves the original overflow-avoidance note after
code changes to (lo + hi) / 2, independently retains an added diagram,
and explicitly flags the changed compatible source context despite the
chosen carrier's source matching. A distant caller contract change can
leave the local neighborhood identical; that never certifies the note.

The original saved inputs are rechecked before and after each
calculation, on panel focus, and by **Recheck original files**.
A dirty selected VS Code text document invalidates the panel; an
external edit or replacement is detected on the next recheck,
not continuously watched. The stale panel loses all preview and
export controls. Reopen with fresh inputs; the tool never silently
reloads or overwrites them. A bounded regular local file is required
(strict UTF-8, source <=2 MiB, HTML <=8 MiB, total <=24 MiB).
The source line projection may normalize whitespace for legacy HTML,
but the actual source bytes and hash remain authoritative.
Whole-file and UI work is bounded but synchronous in this edition.

## Review visible styled explanations as text and diagrams

The separately granted SIP/1 styled-text payload is a source-neutral
SVG-backed explanation, not a compiler-visible formatted span. The
reviewer recognizes it only when it can recompile the exact entire
original SVG from its bounded literal description, allowed style
fields and original identity. A similar title, look, malformed
markup or changed/inconsistent visible lines is never enough. Such a
record remains a generic SVG and keeps its original bytes; it is
not labelled as a verified canonical explanation.

In the two-way comparison, an exact card displays its literal text
(including line breaks and leading/trailing spaces), booleans and
literal colors alongside the safe diagram thumbnail. The comparison
explicitly reports whether literal text changed and which style
fields changed. Search matches the visible literal and style evidence.

In a three-way review, the input overview, competing annotation
radio choices, rich-change decision cards, context after source
choices, verified merged overview and output provenance all display
the same inert literal and style evidence. Each canonical branch's
alternative is compared with the ancestor: text changed/unchanged
and exactly which style flags/color fields changed. You can choose
a text-only or style-only alternative as a complete original payload;
the merger does not invent a fourth style/text combination. Search each original or merged overview by annotation ID, kind, note or
exact styled explanation text/style; search applies only to displayed
records with omissions counted. Search output annotations by ID, kind,
selected branch, note/style or explanation text with the output
risk/media/all filter. The displayed
text is a review aid, not executable content, an edit field, proof of
correctness or an alternative source for the committed payload.
An exact card's SVG subtree and stable identity remain unchanged by
recognition, and the output trace identifies its chosen original
branch and hashes. Standalone offline merge review also presents the
literal and style choices as inert text (no active original media).

The default SIP Note and Diagram sessions do not grant styled-text;
use the separately disclosed Explanation Session, optionally its
clean-source + Save variant, only when the person grants it. See
SIP_STYLED_TEXT.md and the shared AI command-client guide.

## Safe visual diagram previews

The review has actual static SVG thumbnails alongside literal note
previews, including competing SVG choices and verified merged output.
It does **not** embed or execute the input HTML or SVG. A proven raw
atomic SVG subtree is lexically normalized only for a small explicit
subset, and passed through the existing closed static SVG validator
in the host to produce a bounded typed tree. The same validator
checks it again in the webview before creating detached namespace
DOM elements and checking their serialization. No href/use,
script, event handler, animation, foreignObject, external reference,
arbitrary CSS, entity trick or embedded active HTML. IDs are stripped
from the preview only (new local display IDs assigned); original
bytes are always retained. A precise known layout style and the
walkthrough's exact typography pattern can be approximated using
generic fonts and normal/bold presentation attributes, never
arbitrary stylesheet processing. Previews may differ in layout
or typography and are labelled as such. Unsupported SVGs or active/unknown markup,
video and unverified images/audio are shown as safe inventory placeholders;
no playback or network fetch from unsupported content.

A supported inline non-interlaced RGB/RGBA 8-bit PNG can also be
previewed. The original img markup is never interpreted: exact raw
subtree digest, strict quoted attributes, canonical base64 PNG MIME,
signature, chunk CRC/length, bounded dimensions and exact bounded
inflated scanline/filter bytes are verified. The host strips all
ancillary metadata and re-encodes new IHDR/IDAT/IEND bytes only;
APNG, transparency chunks requiring palette/color-key semantics,
unsupported bit depth/interlacing, corrupt data and decompression
bombs refused. The UI revalidates the canonical three-chunk structure,
dimensions and CRCs before constructing a fresh img node with literal
alt and its own PNG data URI. CSP permits img-src data: only (not
network, scripts or frames); no original source URL, srcset, style
or event attributes copied. Original PNG bytes remain unchanged.
Preview color metadata is omitted, so this is a safe approximation.
Limits: original <=1 MiB, canonical <=512 KiB, dimensions <=2048,
<=1.5M pixels; at most four previews, 768 KiB canonical bytes and
3M pixels per overview. The shipped 1056×648 kdtree embedded PNG
qualifies with identical independently verified filtered pixel
scanlines. JPEG and other unsupported media remain placeholders.
The supplied k-d tree walkthrough has 21 SVGs; 11 currently qualify
for this safe preview subset. Other 10 are preserved, not rendered.
Thumbnail budget: raw <=64 KiB, <=256 nodes each, at most 16 diagrams,
1536 typed nodes and 256 KiB typed data per overview; explicit
fallback rather than partially rendering unsafe content.

## Export a verified new pair (optional)

1. With verified source and rich choices, click **Prepare export to
   new folder**. Choose an existing local parent folder using the
   native file picker. Spectral proposes a new unique
   Spectral-merge-... child folder. If metadata lacks a source
   filename, choose it via the native input box. The HTML filename
   is the exact source name plus .html. The prepare step
   recomputes and verifies the pair against the displayed source,
   companion, review and construction evidence; still no writes.
2. Inspect the exact output and displayed destination, check
   **I reviewed both exact outputs and the new destination**, then
   click **Export verified pair**.
3. A separate native modal shows the exact new directory, filenames
   and source/companion hashes. Confirm **Export verified pair**
   in that modal. The host rechecks source snapshots/dirtiness,
   recomputes the existing guarded new-directory export and writes
   only a new pair plus spectral-merge-receipt.json (written last).
   Output and receipt are reread and verified. Existing directory,
   changed original, cancellation, changed choices or stale approval
   cannot authorize overwriting. **Choose another export folder**
   creates a fresh proposal, not a write.

No original input file is modified. No filesystem path, arbitrary
host command, evaluator, raw HTML or file content can be passed from
the webview as a write instruction. Message types are fixed, exact
keys and displayed full choice IDs/review IDs/session/revision
validated, old replies ignored. Webview CSP allows only exact
authored scripts/styles, no resource roots, command URIs disabled;
input values appear in inert JSON or typed data. Prepared output
HTML preserves original active markup as data: this tool is **not**
a sanitizer for opening the exported companion itself.

## Tests

node check-spectral.cjs includes actual registered extension
command + mock VS Code host/VM checks, real disposable filesystem,
safe diagram thumbnail normalization, original source/companion
hash preservation, exact choices roundtrip, cancellation,
unsupported/forged messages, dirty and external edits, bounded
read, explicit export preparation and separate modal approval,
stale/late edit and occupied destination refusal. The independent
Python/lxml merge audit drives the actual host on synthetic variants
of the shipped kdtree, verifying 44 static diagram and four re-encoded PNG previews across
base/left/right/output, exact raw payloads, original text labels and filtered pixel scanlines,
exact raw source diff replay, provenance, CSP, new-only export
and receipt. The additional test/audit-styled-review.py independently
validates a synthetic styled three-way conflict with a differing source
threshold: exact selected source/full companion, original literal and
style SVGs, changed raw context, guarded export/receipt and inert CSP.
No live browser execution claim from VM or lxml.
node test/run-host.js includes an optional genuine WebviewPanel
fixture with six disposable inputs, native Chromium script and
radio/apply controls, safe thumbnail, exact composed result and
untouched originals. Requires VS Code desktop executable and
a working graphical environment; unavailable in current Linux
cloud. Existing Windows user-reported baseline is separate.

Additional actual two-way host/VM and independent Python/lxml diff
audit cover explicit four saved files, raw source replay, annotation
changes, context and ambiguity, strict CSP, static SVG and canonical
PNG preview, source navigation and no file writes. Optional genuine
two-way native host fixture added, including expected real PNG decode,
not certified in cloud yet. Additional actual host/VM tests cover canonical styled literal/style
review in both panels, searchable output provenance, guarded exact
export, raw context after a code change, and all nine source/rich
choice alternatives without mutating originals. The native merge
fixture checks competing styled choices, real DOM text/style summary
and final output search if the desktop host can run. Next: efficient review navigation, actual Windows GUI
certification, broader safe media preview and secure command parity. No
automatic save to originals.

Supplementary Unicode characters are indivisible source diff units.
Offsets remain UTF-16 for native editor positioning: competing edits
to different surrogate halves are now one whole-character conflict,
not two changes that can silently make another character.


## Windows first-run handoff

Start with a **fresh extraction** of the delivered complete source ZIP
into a new folder, not an overwrite of either a live jmtools monorepo
checkout or a standalone richcode mirror. The cumulative patch is
against the exact uploaded Spectral-Dot baseline in jmtools layout;
it includes paths outside this extension. It is not a drop-in
standalone richcode patch. Do not apply it to a newer checkout without
independent review of the delta and a backup. No local checkout or
installation has been modified by the private cloud development.

From the freshly extracted archive root, run:
- node check-spectral.cjs (headless supported core)
- node check-spectral.cjs --browser --tk --host with installed local
  prerequisites; alternatively --host alone for the actual VS Code
  WebviewPanel tests, setting VSCODE_PATH if autodetection fails.

Open/launch the extension from that same fresh extraction, not another
VS Code extension copy. Test a disposable source/HTML pair, including
ordinary source Ctrl+S and rich reopen, explicit staged visual merge,
styled explanations and clean-source Save. Optional audio check:
only on a disposable pair with Java/Maven and the helper available
(build with npm run build:audio if needed), record a brief
non-sensitive Ctrl+L sample, save and reopen; require recording
persistence and identical compiler-visible source bytes. This is a
recommended manual check, not a new audio verification claim.

### Complete annotation review audit

When the exact output is verified and choices are applied, the
output annotation section offers Save complete annotation audit and
Check review declarations. The host recomputes the exact complete
construction evidence from its six saved inputs; the 180-row
webview remains bounded, and no complete record list is sent back.
Native Save chooses a new local .json path; exclusive open and byte/
identity proof prevent overwrites, with honest incomplete-file
warning if verification fails. Native Open reads a saved bounded
review declaration, rejects dirty/changed files or stale output and
checks complete row identities. Host sends only inert summary
counts/receipt digest, not declaration comments. No path is accepted
from a webview message. Dirty choices disable actions; changed inputs
invalidate review. Declaration results do not authorize source/HTML
export or certify semantic correctness. See ANNOTATION_REVIEW_AUDIT.md
for the format, CLI and native workflows. The optional native desktop
runner exercises these controls on disposable files; cloud VM/host
model tests are not actual desktop GUI verification.


## Complete native Visual Diff search and paging

Large verified comparisons initially show the priority slice (up to
180 rich changes). Use the rich change filter/search and **Search all N
changes** to find changes beyond that slice. Previous/Next show 20
matching records per page, with the exact complete match count;
Back to initial changes returns to the local slice. Search uses
bounded note text, styled explanations, IDs and style summaries, not
full media payload. The full JSON audit remains separate and includes
ambiguities and all matched and unmatched annotation records.

This is enabled in saved-file, Historical and Git-vs-Saved Working Copy
Visual Diff. Exact page anchors are resolved against host-captured
inputs, never arbitrary paths. Changing saved sources/companions
or trust invalidates a working comparison; historical source links
open pinned read-only committed documents. Each page has independent
safe-preview limits (up to 8 SVGs/2 PNGs, plus node/byte/pixel caps);
later notes and media can be inspected without injecting original
active markup. Offline examples remain fixed bounded illustrative
snapshots with no live paging bridge. No canonical write is performed.


The matched annotation source-context lane also supports complete
context search and 20-record pages for large verified comparisons.
Use its independent filter and Search all N context records; search
covers bounded raw neighborhoods, IDs, kind/status/method. Context and
rich-change pages have independent host-issued anchor registries;
uncertain correspondence remains labelled. The actual source/companion
and full context evidence digest remain unchanged. Offline/context
ambiguity displays retain explicit bounds.


## Comparing embedded audio in visual diff and merge

For two safely verified canonical PCM WAV or supported Java Sound G.711
voice annotations, review the original embedded audio and decoded PCM
digest, duration, rate and channels. Equal decoded PCM can coexist with
different embedded WAV bytes. When both bounded playback previews share
a timeline, the comparison reports differing sample count, maximum and
RMS sample delta in 16-bit units. If only aligned waveform envelopes fit
the review budget, their peak-bin difference is advisory; matching peaks
cannot prove equal recordings. For differing timelines no direct sample
or envelope difference is asserted. Merge conflict/decision cards compare
available ancestor, left and right records; all labels are read-only
evidence, not an automatic merge decision. Playback is explicit and
data-only. Starting another player pauses the previous one; collapsed,
removed or hidden preview players pause. No scripts or external media
URLs from an input companion are executed/loaded, and original source
and companion files remain unchanged.

## Fewer file picks for conventional saved pairs

Use **Spectral Web: Compare Conventional Source/HTML Pairs** for two
saved source versions, or **Spectral Web: Merge Conventional Source/HTML
Pairs** for base/left/right, also available from the Workbench. Select
only the explicitly chosen authoritative source files. Each exact
conventional sibling is the selected source's full name plus ".html"
(e.g. prog.java.html). The host takes bounded local file snapshots,
refuses symlink/nonregular/remote/dirty inputs, source-vs-companion
physical aliases, missing or projection-mismatched siblings and any
known stale companion source metadata. Legacy metadata-free companion
with agreeing renderer projection is separately labelled; projection
agreement is not raw source identity or proof that an annotation is
current. One native modal displays the full literal source and companion
names, source/HTML digest prefixes and that evidence. You explicitly
confirm the complete set. Changed physical file identity, bytes, dirty
state or trust during the modal refuses; the opened existing panel uses
the same confirmed immutable snapshots. No original is written. The
usual merge export remains independently staged and approved.

The original four/six-file explicit review commands are unchanged; use
them for nonstandard companion names, uncertain layouts or to inspect
a stale companion. Actual registered-command host tests exercise both
paired and explicit flows, cancellation, alias/hardlink and symlink
refusal, literal filenames, BOM/CRLF authority, modal stale race, and
untouched originals. An optional actual VS Code desktop fixture drives
the paired native confirmation and real webview recheck; native GUI
remains a separate check.


### Inert embedded attachment and video byte comparison

The native Visual Diff/Merge and paged change rows now expose bounded,
independently verified decoded bytes (SHA-256 and count) and declared
MIME/download name for supported direct embedded base64 attachments
and video URLs. Before/after or competing branch cards distinguish
identical binary payload with a renamed attachment or changed markup
from changed payload bytes. No file/media bytes, executable markup,
clickable download, video decoder, playback or external URL are loaded
by these evidence cards. Declared MIME is not a verified file format
or safety classification. Hash binds the captured raw subtree; malformed
or noncanonical base64, unsupported attributes/nested sources, external
URLs, or exhausted review budget fail closed. Original annotation and
source bytes are unchanged, and exact semantic matching/export and
complete annotation audit identities are unaltered: this evidence is
an additional bounded view descriptor only. Native actual DOM test
authored; physical host remains pending.

### Start fresh when an explicitly selected review becomes stale

An old review cannot be safely recomputed with yesterday's choices: its input
identity and annotation positions may have changed. A local, user-selected
visual diff/merge that becomes stale disables every previous action and displays
**Start fresh review of these files**. Save or review the original documents
first, then press the button. It recaptures only the original explicitly chosen
file names (including a nonconventional companion if selected), refuses
untrusted, dirty, missing, unsafe, redirected or cross-role aliased inputs, and
shows the exact fresh saved paths and SHA-256 prefixes in a native confirmation.
A conventional-pair review still requires verified conventional projection and
compatible metadata; it will not silently downgrade to the explicit review.
Cancel or retry after any refusal. No old merge choice, approval, output or
paging state transfers; a new independent review opens before the old one is
closed. No original or earlier exported file is written. Captured programmatic
combined-preview panels are not live file selections and remain inert on staleness.

For a portable offline two-way visual snapshot of exact saved pairs, use
`spectral-visual-diff-page.cjs` with the four explicit file paths and a new
HTML report filename; see SEMANTIC_DIFF.md. It has no native actions,
live recheck or complete paging.

A portable local Git visual snapshot can also be created with the standalone
exclusive-new-file command `spectral-git-visual-diff-page.cjs`, selecting two
committed refs or a pinned baseline against saved working files. Output must
be outside the repository. See SEMANTIC_DIFF.md.

### Source-aligned rich document preview (saved-file two-way diff)
Open the normal two-way visual diff and click **Open source-aligned preview**. The two columns show exact physical source lines and safely reconstructed rich cards anchored to those lines. Use each side's source line input, previous/next lines, next record page and the explicit unplaced view. The underlying source text and selected-file hashes remain authoritative; arbitrary companion HTML/CSS/scripts are not rendered. If metadata/projection/identity cannot certify placement, source still displays but rich records stay in the unplaced lane. Unknown/nonvisual media remain explicit evidence cards; only bounded verified static SVG and re-encoded PNG are drawn. This is not a byte-for-byte HTML layout renderer and it grants no changes, export, remote navigation or merge adoption. Native host revalidates all selected saved inputs before and after requesting a page; stale revisions, forged messages and duplicate identities cannot place arbitrary content or write files. Historical panels and full three-way merge are next.

The local saved-file three-way panel now also offers **Open original source-aligned previews** (ancestor, left, right) throughout conflict review and **Open merged source-aligned preview** inside a verified complete output. The merged lane is not available until choices produce a verified pair, is hidden when choices change, and each new review revision retires the old pager. All four lanes are read-only; they do not alter the established guarded export rules. The source lane can render a closed approximate style subset (canonical foreground/background color, bold, italic, underline, strikethrough) at verified raw source spans. Unsupported, unsafe, ambiguous or budget-limited formatting remains explicitly unrendered evidence. No original CSS is applied; typed values are revalidated before any CSSOM property is set. Historical panels and adoption remain future extensions.

### Experimental original-layout rich comparison

This opt-in view is separate from the exact source-aligned review. It is a
read-only, isolated preview of the saved editor trees rather than a generic
HTML diff or an editable document. It retains safe original HTML structure,
styles, SVG geometry, re-encoded bounded PNG and verified canonical PCM WAV; active content, external
resources, unsupported raster/audio/video codecs and animated styling are omitted and counted. Original bytes are preserved. A note
button opens a bounded literal note preview in the trusted parent pane.
The existing source-aligned review and the original files remain authoritative
for exact source text and complete annotation evidence.

- **Two-way:** run `Spectral Web: Open Visual Diff Review` (or conventional pairs),
  then **Open rich layout comparison (experimental)**. Previous/Next
  moves through source and rich changes. Red/green cues show changed regions;
  the selected pair gets a thick orange outline and a short orange connector
  across the gutter if both exact visual markers are visible. Toggle Link
  scrolling to navigate independently. A weak match is reviewable as separate
  before/after stops, never a guessed paired identity. Exact unchanged-line
  replay provides additional scroll hints where no rich records exist.
- **Change overview rails:** the narrow outside rails show measured
  document-relative change locations and the current viewport. Red/green
  identify the side, orange the selected region. Clicking a marker locates
  the corresponding existing exact change; a grouped marker opens the
  explicit choice list. Unplaced changes and weak opposite-side candidates
  receive no fabricated marker. Jump to change remains keyboard accessible.
  Filter changes affect the rails as well as the displayed cues.
- **Pick a visible change:** select **Pick change**, then click its highlighted
  region in either rich pane. If markers overlap, choose the intended exact
  change from the list; an unhighlighted point does not guess a change.
  Escape, Cancel pick, normal navigation or a filter change ends picking.
  Outside this explicit mode, ordinary clicks still show note/reference
  details. Picking only navigates and never selects a merge alternative,
  edits or saves a file. It is available in both branch and output rows.
- **Read note details:** normal note clicks show literal text where the local
  base64/UTF-8 payload can be verified, with complete or excerpt byte counts.
  **Compare selected notes** shows each exact matched note separately in the
  trusted parent panel. An unpaired candidate has only its own detail, never
  a guessed counterpart. Content is displayed as text, not executed or
  interpreted as HTML. Large, unverified or missing notes are labeled, and
  originals remain intact.
- **Three-way:** open the normal saved-file merge review and choose **Open
  rich merge layout (experimental)**. Left and Right appear above Ancestor
  and Merged (bottom right), the lower row only if the current choices yield
  a verified combined source and companion. Apply choices in the original
  merge review; changing them retires the old preview. Reopen the experimental
  panel for the new verified revision. If a layout cannot be verified, use
  the existing source-aligned preview. The exact output is not saved.
- These views accept no remote editor commands, no active author links
  or scripts, and no arbitrary file writes; the existing native guarded
  export workflow is the only route to export a merge.

Native Chromium / VS Code GUI verification is an explicit remaining
platform check when unavailable on the cloud. The focused host and typed
DOM tests are not a claim of pixel-identical native rendering.
### Passive reference links
Literal source-neutral reference buttons are recognized by exact canonical markup and stable identity, with HTTPS or exact editor-ID target. Semantic diff/merge and source-aligned review display target evidence as inert text (never navigate). Use explicit local Insert Passive Reference or separately approved typed link-only session. In native rich editor a trusted human click resolves unique target; opening external HTTPS requires separately confirmed native exact URL and fresh snapshot. No remote link-open or Save grant from reference session.

### Linked scroll scope
The link follows vertical movement of the document viewport, not horizontal scrolling or an inner scrollable diagram. Inner scrolling repaints the marks and invalidates the measured anchor map for the next genuine vertical linked movement without immediately repositioning its peer. Programmatic scroll bookkeeping uses the actual reached position rather than an assumed requested offset, preventing feedback after viewport rounding or a refused scroll. Turning linking back on does not itself jump to a different location. This controls review navigation only and never changes either document or a merge choice.

### Find displayed changes
Type a literal query in **Find**. Case-insensitive matching covers the displayed change label, bounded code hunk text and surrounding context, validated note excerpts/labels, and passive reference preview text. It combines with the change-type filter; Previous/Next, Jump, overview marks and Pick change use the resulting stop set. The search does not inspect omitted stops or hidden/unavailable payloads, and it never creates correspondence or changes a source or merge choice. Enter in Find cycles through the currently filtered matching changes (Shift+Enter cycles backwards, wrapping in both directions). Escape clears the text. Under the toolbar, **Why this change matches** names the matching displayed fields (code preview, left/right note or reference, or change label) and shows up to three bounded literal excerpts. Excerpts are inert text, not additional source anchors, and ambiguous Unicode excerpt boundaries fall back to the truthful field label. A deliberate exact Locate action can reveal a hidden verified stop by restoring all changes and clearing the query.

### Two standalone HTML exports (no source files required)

For an ordinary exported Spectral document, use **Ctrl+Shift+P → Spectral Web:
Compare Two Standalone HTML Files**. Pick the left HTML, then the right HTML.
The comparison opens directly as a read-only rich-layout panel with visual
changes, synchronized navigation and rendered safe formatting/media. No source
files are requested or created, and neither HTML file is changed.

The code comparison is based on **logical text derived from each serialized
editor** (including its line breaks and whitespace), not verified independent
compiler-source bytes. Exact bound companion metadata, when present, is
checked against derived logical text after EOL normalization; metadata is not
proof that a separate source file exists or matches. A genuine embedded
metadata disagreement is conspicuously labelled and the read-only comparison
uses actual editor-derived logical text; ambiguous or invalid metadata is
refused, rather than silently promoting it to source authority. The comparison
labels each side's metadata status. For the stronger
source/companion verification or merge/export functions, use the conventional
source/HTML pair commands instead.

Supported inputs are bounded saved local UTF-8 HTML exports with one complete
editor div, not arbitrary websites. The panel renders inert typed layout,
not the original HTML page or its scripts. Unsafe or unsupported styles and
media are omitted with diagnostics; ambiguous/malformed editor boundaries
are refused. Open files with unsaved edits are refused; changing the selected
files invalidates the frozen review on file notifications or when the panel
becomes visible. Reopen the command to compare freshly saved copies.

### Compare passive reference details

In the rich-layout two-way review or either pair in multi-pane merge review,
select a changed canonical Spectral passive reference, then **Compare selected
references** (or **Read selected reference** for a one-sided change). The
same fixed read-only popup displays literal labels and full exact HTTPS or
editor-ID targets. Clicking an unchanged reference also opens its details;
only a unique strong verified rendered counterpart supplies a second card.
Weak, duplicate, unpaired or mixed note/reference matches cannot manufacture
a counterpart. Older target-only evidence remains one-sided. Neither the
child document nor the parent popup navigates or opens a URL; controls use
literal text only. Find now includes canonical displayed reference labels and
exact targets, showing which field matched. Close/Escape restores focus
without changing review position.

### Advisory capture context in the rich-layout popup

Note details now include the bounded source-text, identity/payload and
local-neighbourhood capture observations computed by the host, where a
declaration exists. Missing declarations mean unknown context, not a proven
error. The source observation and local matching are independent: a whole
file may change while nearby raw lines remain the same. A standalone HTML
comparison has no independent compiler source, so source and local checks
remain explicitly unverified even if the derived text matches. The current
payload/declaration and local binding observations remain separate.

Select a changed SVG/styled card, image or audio item and choose **Compare
selected media contexts** or **Read selected media context**. Click a
diagram/image directly for its details, including unchanged items; audio
controls still retain their ordinary playback action. The popup shows only
bounded literal label previews and closed context statuses, not raw media or
capture hashes. Unique strong same-kind correspondence is required for a
paired popup. These are advisory observations, not proof of correctness,
authorship or permission to save. The existing technical review remains
the complete capture queue; capture drift is not a content change.


### Capture review: newly changed advisory evidence

Choose **Capture review** in the faithful viewer's Show filter. New/changed
capture risk in a strongly and uniquely matched same-kind note/media record
is surfaced here even if its raw enrichment content has not changed. For
example, a distant code edit can leave a diagram's local neighbourhood and
identity intact but change its whole-source capture observation. The default
All changes list and exact merge choice navigation retain their original
indices and counts. Capture advisories have their own amber dashed cues,
review labels, Find evidence and omitted count (up to 1,000 advisory stops);
they are not read/write controls or a correctness verdict. Identical old
risk, unpaired or mixed-kind records, missing declarations and standalone
derived-only source cannot manufacture a new independent advisory. The
complete technical capture review remains available for all flags, including
preexisting and unpaired evidence.

The four-pane merge view also has a **Capture review (advisory, separate
from conflicts)** section above its actual merge choices. It gives separate
directional counts for Left → Right and Ancestor → verified merged output,
including omissions. The output card explicitly remains unavailable before
a verified output rather than reporting zero. **Review branch capture
advisories** and **Review merged output capture advisories** open their own
row's Capture review filter and scroll/focus that row, without calling the
merge choice bridge. A later navigation supersedes a pending earlier one;
closed/unavailable rows refuse. Counts do not contribute to unresolved
conflict counts or authorize Save/export.
