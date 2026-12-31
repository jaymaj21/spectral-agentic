# Complete annotation review checklist (read-only)

Spectral's visual merge review traces each selected annotation to its
mechanically verified original branch and shows up to 180 prioritized
records. Those displayed rows are a navigation aid, not an approval
checklist. Omitted records still matter. The complete annotation audit
CLI exposes a bound, reviewable record list without changing the
existing webview display budget.

## Generate the audit

From the Spectralweb_vscode directory with Node, on one line:

    node spectral-merge-annotation-audit.cjs base.html left.html right.html --base-source base.js --left-source left.js --right-source right.js --choices choices.json > audit.json

On Windows PowerShell 5.1, use a UTF-8 output method (e.g. run the
redirection in cmd.exe). The Spectral CLI writes UTF-8 JSON to stdout
and never opens a destination for writing. A UTF-8 leading BOM is
accepted when checking a declaration file.

Supply the same six exact saved files and combined choices manifest
used by Spectral's visual review. --choices may be omitted if the
verified combined preview needs no unresolved choices. If choices
remain, output is an unavailable/pending JSON response with the current
choice template where available, **not** a partial audit. Complete
source and rich choices via the ordinary merge review first.

The audit includes:

- all exact original source/HTML byte fingerprints, actual combined
  choices manifest, source and companion output SHA-256 hashes;
- full branch evidence digests and every output annotation construction
  record, including formatting, notes, diagrams, images and media,
  mechanically bound to the selected payload and anchor;
- a separate deterministic recordId per row, bound to the complete
  output provenance evidence and exact output ordinal. Identical
  anonymous notes are separate rows; a new output/source/choice
  revision makes the old checklist stale;
- the exact reviewTemplate with one entry per annotation, all
  initialized to unreviewed. No context flag pre-marks a record
  as reviewed.

Full record coverage does not mean unlimited raw note/media payloads:
existing source/annotation previews are bounded and may be abbreviated.
Inspect the original source/companion and exact verified candidate to
check the explanation. The complete evidence digest covers all records,
not just the first 180. The audit refuses rather than suppressing
records beyond 10,000 or a 32 MiB serialized JSON report. Existing
underlying analysis limits still apply.

## Declare and check a review

Copy the exact reviewTemplate object from audit.json into a separate
review.json UTF-8 file. Keep the binding, each recordId, the
outputOrdinal, entry order and every entry unchanged. For each row,
choose one status and an optional short comment (keep the comment key,
using an empty string when no comment):

- unreviewed: no review yet.
- reviewed: reviewer declares they examined this exact record.
- needs-rework: reviewer declares an explanation requires revision.

For example, **only edit the status/comment fields** in a generated row:

    {
      "recordId": "<copy exact generated recordId>",
      "outputOrdinal": 1,
      "status": "reviewed",
      "comment": "Checked this diagram against the selected source."
    }

Run the same command with --review-file review.json:

    node spectral-merge-annotation-audit.cjs base.html left.html right.html --base-source base.js --left-source left.js --right-source right.js --choices choices.json --review-file review.json > receipt.json

The tool recomputes the verified combined preview from the six original
files and chosen decisions. It does not trust a previously exported
audit as verification authority. It checks every declaration against
the current full exact evidence, refusing stale, missing, extra,
duplicated, reordered, forged or invalid rows. Duplicate JSON fields
are rejected; comments are UTF-8 text up to 1,024 UTF-16 units and no
NUL; the review file limit is 16 MiB.

The JSON receipt includes explicit counts, exact binding, canonical
declared decisions and receipt SHA-256. Exit codes:

- 0: complete audit generated, or verified declaration with every
  record marked reviewed (or no annotation records).
- 1: choices pending, or valid declaration still containing
  unreviewed or needs-rework records.
- 2: invalid input, stale/unverified output, exceeded complete
  bounds, or malformed/incorrect declaration.

**A review receipt is not a digital signature, identity/authorship
claim, correctness warrant, freshness certificate, or permission to
export.** Local unchanged context is not semantic proof. It records
only a reviewer's declared status for the exact mechanical evidence.
No source, companion, approval manifest or original file is modified
by this command. It is deliberately separate from the existing
new-only, explicitly approved export mechanism.

## Use the same checklist in the VS Code visual merge reviewer

After source/rich choices are resolved and the exact combined preview
is verified, the **Annotations in the verified output** section offers:

- **Save complete annotation audit**: choose a NEW local JSON file in the
  native Save dialog. The host recomputes full evidence from its six
  exact saved snapshots and current choices, checks the displayed
  output hashes, writes exclusively and verifies bytes/identity.
  No original or existing destination can be overwritten. If a new
  file fails verification, an incomplete file may remain; the tool
  reports that explicitly rather than deleting a possibly replaced path.
  The ordinary webview still displays only its bounded rows.
- **Check review declarations**: choose the separately completed
  review JSON in a native Open dialog. The host checks bounded regular
  lossless UTF-8 data, rejects unsaved edits or changed declarations,
  recomputes the same exact full audit and checks all rows. It shows
  only declaration counts, receipt SHA-256 and the review/approval
  limitation (no comment text is sent to the webview). Use the CLI if
  you want the full declaration receipt JSON file.

Both actions disable while choices are dirty/in flight, check
saved inputs again before and after dialogs, and cannot accept file
paths in webview messages. A changed source/input or new choice
requires fresh evidence. A checked declaration does not tick the
export checkbox, grant approval or write the merged source/HTML.
The optional native desktop test now drives both audit actions;
headless host and DOM model verification does not certify native GUI.
The file-based workflow is suitable for a person or an AI-assisted
reviewer, without claiming the AI verified the explanation merely
because it existed.

## Everyday two-way annotation review (no merge required)

For ordinary before/after code review, the complete two-way audit
extends the existing Visual Diff context view to every annotation in
the later document and every earlier annotation not otherwise
represented. It never invents a correspondence for an ambiguity.

    node spectral-diff-annotation-audit.cjs left.html right.html --left-source left.js --right-source right.js > diff-audit.json

The four exact source and companion bytes must verify, including both
editor projections and bounded balanced rich inventories, without stale
declared source metadata or duplicate IDs. If a declaration is absent,
this is explicitly recorded: supplied source/projection remains the
authority, not invented metadata. Input HTML is inert. This is an
annotation inventory review, not a claim about outer-shell behavior.

The full report includes matched records (strong identity clues and
weaker candidate correspondence distinguished), added and removed
records, changed category/kind, separate unpaired ambiguity members
with complete candidate ordinal groups, independent payload/context/
raw source/shift/order/uncertainty flags and complete coverage counts.
No removed or ambiguous-left record silently disappears. Complete
rows are right ordinal order followed by not-yet-represented left
annotations, with a distinct review ordinal and record ID bound to
the exact four inputs and full evidence digest. Copy reviewTemplate
from this audit into review.json. Use the same unreviewed / reviewed /
needs-rework statuses and bounded comments. Validate with:

    node spectral-diff-annotation-audit.cjs left.html right.html --left-source left.js --right-source right.js --review-file review.json > diff-receipt.json

Merge and diff checklists are distinct schemas: they cannot be
transferred across workflows or changed exact inputs. Limits, exit
status, all-unreviewed default, and read-only declaration disclaimer
are as above. In the Visual Diff VS Code panel, the same Save complete
annotation audit and Check review declarations native actions appear
only when classification is verified. The host recomputes four exact
saved snapshots and complete evidence, never sends the full audit to
the bounded webview, and chooses a NEW JSON file in a native dialog.
Neither comparison nor declared review can write source/companion.

### Captured note context (SIP/1 VS Code)
New native notes inserted via the authorized structured VS Code command path carry a single inert `data-spectral-note-context` attribute. It is generated by the local host from the exact live document **text** and the assigned note identity and text, not supplied by the remote client. This does not change the note's source-neutral projection, and the host's exact insertion verification includes the attribute. Existing notes and manual notes without a declaration have unknown origin/context.

The v1 declaration is `sip-note-context-v1:<sourceTextSha256>:<bindingSha256>`: the SHA-256 of the UTF-8 encoding of the actual document string, and SHA-256 of the UTF-8 JSON serialization of the array `["sip-note-context-v1", sourceTextSha256, id, decodedNoteText]`. Text is not a promise about physical file encoding or a filesystem BOM. The original declaration is deliberately retained across source edits, copying and note edits rather than refreshed to masquerade as a new review.

Both complete audits and visual reviews expose source-text match/difference separately from note-ID/payload match/difference. A malformed declaration or unavailable independent source projection is unverified; legacy absence means no evidence. The same evidence is included in original/rebased branch context and the selected merge output. A mismatch warrants inspection but does not prove an explanation wrong. A match likewise does not prove semantic validity, author identity, review, attachment position, or that a historical event really happened: hashes are reproducible and saved HTML is not authenticated. Existing source, annotations and all explicit review choices remain authoritative under the earlier rules. The feature currently stamps native SIP notes only; SVG/styled text and Tk support are not implied.

### A dedicated captured-context inspection queue
Visual Diff presents a separate queue for each saved side; Merge Review shows the same queue for each original branch and for the selected output. The counts cover the entire classified note inventory, not only the visible note/media cards or rich differences. Source and payload flags can overlap; a note is counted once in the total flagged count. The summary distinguishes no declaration (unknown, not a failure), both checks matching, malformed, source drift, note identity/payload drift and unverified checks. A partial/unavailable inventory is explicitly marked as observed counts only.

This queue is independent of nearby code changes, payload changes and the human review checklist. A distant source edit can create capture drift even if the local source around the note did not change. A previously edited note can be flagged even when there is no new diff. A filter for each observation class, searchable literal note text/ID and exact original source navigation (when uniquely mapped) help inspect the flagged records. The bounded queue shows at most 120 records per input or output, taking turns across primary reasons so a rare malformed or edited note is not hidden behind hundreds of source-only drift flags. Counts and filter-specific omissions remain visible. The chosen output queue does not claim a saved file or navigate to an invented source location. A complete audit, if verified and within its independent limits, includes every classified annotation with its exact capture evidence.

The exported audits now include a derived `noteContextSummary` (left/right in Visual Diff; selected output in merge). These counts are computed from the complete bound evidence rows and are not a second review decision or authority. Existing record evidence digests, reviewed-row IDs and checklist schemas are unchanged; the derived summary can be independently recomputed from the JSON records. Nothing refreshes a capture after editing a source or note. No match, count or filter is approval, a semantic verdict or an authorship attestation.

### Optional exact local neighbourhood capture and BOM ambiguity

For new authorized native SIP notes inserted at **exact source indices** (not generic editor edges), the host can also attach one optional inert `data-spectral-note-anchor-context` declaration. It is attached only when the planned source boundary has a unique normalized inverse mapping and the bounded raw neighbourhood is representable. Hidden/ambiguous positions and oversized neighbourhoods do not acquire a local declaration. The whole-document v1 declaration remains as before. This is a backward-compatible extra attribute, not a new network or storage command.

The local format is `sip-note-anchor-context-v1:<captured UTF-16 source offset>:<contextSha256>:<bindingSha256>`. `contextSha256` is SHA-256 of UTF-8 JSON `["sip-note-anchor-context-v1", exactRawNeighborhood, relativeUtf16Offset]`; the neighbourhood consists of the previous, anchor and next raw source lines, including their original line endings and whitespace, at most 8,192 UTF-16 units. `bindingSha256` hashes UTF-8 JSON `["sip-note-anchor-context-v1", wholeNoteContextDeclaration, capturedUtf16Offset, contextSha256]`. The public source indices still count Unicode scalar offsets; the internal declaration uses the resolved exact UTF-16 boundary, not user-provided coordinates or a UTF-8 byte offset. No nearby source text or credentials are duplicated in the attribute. The exact receipt and independent projection proof cover both inert attributes.

On review, the current neighbourhood is computed only from an independently supplied source at a uniquely mapped zero-width source boundary, never by searching for matching text elsewhere. Its match/difference/unverified status, local declaration binding, and offset-shift diagnostic are separate from whole-source and note identity/payload evidence. If whole-source text changes but local context matches, the whole-source drift remains flagged; nearby context matching is not proof of correctness or that the note still refers to the same occurrence. A moved note with identical local context and unchanged whole source is still flagged by the offset observation. Malformed/orphaned declarations, binding mismatches or unverified position are distinct inspection reasons. The original declarations never refresh on normal edits. The queue and complete audits include derived counts and filters for local drift, local unverified, local binding/malformed, shifted position and whole-source drift with local match. Legacy notes without local context are not penalized merely for absence.

**Encoding:** the capture records actual VS Code document text, whereas a selected UTF-8 source snapshot retains its exact file bytes (including BOM). If the exact source byte/text hash is different but removing a single leading UTF-8 BOM from independently verified file bytes produces the captured text hash, record `sourceText:"unverified"` and `sourceTextObservation:"leading-utf8-bom-ambiguous"`. This is not a definite source-text drift or match, and a local capture is unverified in this case. Other source edits still show drift. Source byte hashes, file identity, copy/save/navigation guards and exact merge bindings remain unchanged; no BOM is removed from the original or output. Actual text-only inputs with literal U+FEFF lacking verified file bytes are not normalized. Updated evidence on previously BOM-ambiguous inputs can invalidate a prior review declaration, as intended when the evidence changes.

### Inspect one current saved document without a diff or merge

To check all captured native notes in a single saved source/companion pair, run from the active extension directory:

```text
node spectral-note-context-audit.cjs "program.js.html" --source "program.js" > "current-note-audit.json"
node spectral-note-context-audit.cjs "program.js.html" --source "program.js" --html > "current-note-review.html"
```

Choose new output names; shell redirection is controlled by the caller. The command itself only reads bounded distinct named local UTF-8 files, rechecks their identity and exact bytes, and emits to stdout. JSON contains **every classified note** (including unknown/legacy and matching captures), stable inventory ordinal, exact raw/semantic fingerprints, verified source anchor ranges, current capture observations and complete derived counts; the evidence digest binds the two exact originals, metadata, diagnostic counts and every note row. Refuses stale metadata, malformed/ambiguous inventory, duplicate IDs, invalid UTF-8 or projection/hash mismatch, over 10,000 notes or 32 MiB complete report; no partial list or success claim. Exit 0 means verified inspection of the selected snapshot only, not approval; exit 2 means invalid or unverified.

The self-contained HTML view is an inert, bounded flagged-note queue with complete counts, filter/search and visible omissions, not the full JSON. It does not execute input HTML, offer save or export of the originals, or require a second copy or ancestor. It is a saved-file snapshot rather than a live editor; native source navigation is not part of this offline view. No review/checklist decisions are created. For conflicting versions, continue using Visual Diff or three-way Merge Review instead.

In VS Code, use the command palette **Spectral Web: Inspect Captured Notes**. Select a saved authoritative source file and its saved HTML companion in two native file pickers. The active source and conventional sibling companion are suggestions only; the actual paths are explicitly selected. The view refuses dirty, stale, nonlocal, same-file, malformed or unverified inputs rather than inventing a current assessment. It displays full observed note counts and the bounded flagged queue, with exact source navigation for mapped displayed notes (or open selected original). **Save complete note inspection** selects a NEW local JSON path and rechecks both originals and the exact inspection digest before exclusive creation; no existing file is overwritten, no source or companion is edited, and no human-review checklist or merge operation is created. A changed original invalidates the inspection, including a change during a native picker; reopen the command for a fresh snapshot. If an original changes after a successful audit write, the file is historical evidence rather than the current state. Actual native desktop verification requires the optional VS Code host suite; the separate host/DOM model checks the command, guarded navigation and native-picker workflow without pretending to be Electron.

### Captured context of canonical SVG diagrams and styled explanations

New authorized native SIP static SVG diagrams and literal styled explanations also capture the whole source text that was current at insertion. The host creates a single inert root attribute `data-spectral-media-context` **after** constructing and verifying the closed typed SVG DOM; it is not a new accepted SVG attribute in the remote input grammar. The exact host receipt includes the attribute and preserves the compiler-visible source. The remote client cannot supply or update this declaration.

Format: `sip-media-context-v1:<svg|styled-text>:<sourceTextSha256>:<payloadSha256>:<bindingSha256>`. The payload hash is over the exact canonical generated SVG subtree including native ID, label and presentation attributes, before adding the one capture suffix. The last hash is SHA-256 of UTF-8 JSON `["sip-media-context-v1", kind, sourceTextSha256, id, payloadSha256]`. A recognized declaration is not authenticated authorship or a certificate that it describes a real insertion.

Read-side verification only strips that one grammar-validated, exactly positioned inert generated root suffix after `contenteditable="false"`. It then requires complete closed canonical SVG reconstruction and byte equality (and for a styled card, complete literal/style/dimension/desc reconstruction through the existing styled compiler). Thumbnails remain bounded independently revalidated typed SVG, never the raw original markup. No arbitrary attribute is removed, and forged/malformed declarations cannot make active or noncanonical SVG safe. The expanded canonical payload may use the existing 2x serialized byte bound on **review reconstruction only**; the remote SVG input byte, node, geometry and text limits are not increased. A changed ID, literal, style, label or geometry can flag payload drift; a noncanonical/unsafe or misplaced declaration remains unverified. Whole-source mismatch or leading-BOM ambiguity is independent of payload match. Captures are not automatically refreshed on edits or merge.

Visual Diff and Merge Review show a separate complete **SVG/styled capture** count and bounded flagged queue for saved inputs and chosen output, plus evidence in changed cards and the complete audit records/derived summaries. Legacy diagrams without capture have unknown context; PNG/audio/other media are outside this initial SVG/styled scope. Both media observation and note observation are separate, not a substitute for human review decisions. The whole-media declaration captures whole source text and exact canonical payload; an optional separate indexed local declaration is described below. Whole-only legacy captures remain valid, without implying local evidence. The original single-file captured-note inspection remains a note-only workflow; the combined mode below includes both types.

### Optional local neighbourhood evidence for canonical SVG/styled cards

Like native notes, exact source-indexed authorised SVG diagrams and styled explanations may also carry a separate inert `data-spectral-media-anchor-context` suffix. It is generated only by the host from the precise mapped source index, limited previous/current/next raw lines and relative UTF-16 boundary, with the same 8,192 UTF-16-unit neighbourhood cap. Edge, hidden/ambiguous normalized mapping and oversized scopes get no local claim. Format `sip-media-anchor-context-v1:<original UTF-16 offset>:<contextSha256>:<bindingSha256>`; context SHA hashes UTF-8 JSON `["sip-media-anchor-context-v1", exactRawNeighborhood, relativeUtf16Offset]`, and binding SHA hashes `["sip-media-anchor-context-v1", wholeMediaContextDeclaration, originalOffset, contextSha256]`. Note-local evidence uses its original separate domain and is unchanged. The remote command schema and typed SVG input grammar are still unchanged.

Only the exact whole and optional local grammar-validated suffix at the fixed generated root position is removed by read-side recognition, then the entire canonical SVG/styled representation must still reconstruct byte-for-byte; thumbnail rendering still uses the closed independent validator. Malformed, misplaced or orphan local declarations cannot make a payload safe or assert a local match; capture binding tamper is explicit. Current local comparison requires independently supplied source and a unique zero-width source boundary, and is unverified when the whole-source check is unavailable (including leading-BOM ambiguity). Source-wide drift remains flagged even when nearby raw lines and relative position match; offset movement is independently flagged, including duplicate-looking nearby context. Normal note/diagram/source edits do not refresh declarations. Complete diff/merge audits and separate media queue counts now include local match/drift/unverified, source-wide drift with local match, and shifted offsets, without certifying authorship, meaning, actual review, or write approval. The original single-file note command retains its note-only scope.


### Inspect all captured explanations in a single saved file pair

For a conventional saved pair (such as `prog.java` and `prog.java.html`),
focus the named source or its ready rich editor and invoke **Spectral Web:
Inspect Saved Explanations for Active Pair** (also under Workbench → Edit &
explain). There are no file pickers: confirm the exact saved filenames and
SHA-256 digests once. The inspection uses those captured bytes, never a
later substitute or the unsaved rich draft. Dirty source/companion inputs,
missing pairs, aliases, unready or HTML-only editors and changed snapshots
refuse without writing. A stale or unverifiable companion is not falsely
declared current; reconcile/save the pair first. For different filenames or
explicitly chosen saved versions, use **Spectral Web: Inspect Captured
Explanations**, or the same local CLI with explicit scope:

```sh
node spectral-note-context-audit.cjs prog.java.html --source prog.java --explanations > explanation-audit.json
node spectral-note-context-audit.cjs prog.java.html --source prog.java --explanations --html > explanation-review.html
```

The original `spectral-single-captured-explanations-audit-v1` binds native note and SVG/styled records. The current distinct v2 format `spectral-single-captured-explanations-audit-v2` binds the same exact two input fingerprints, complete inventory diagnostics, derived summaries and every classified native note, SVG/styled, image and audio annotation record (including unknown legacy and unchanged captures). V2 retains per-kind image/audio/SVG counts and actual kind with every flagged row; video/formatting/other annotations remain excluded. V1 remains readable with its original scope and digest, and note-only v1 remains unchanged. It retains source mapping, observed styled text and media whole/local advisory evidence, never raw image/audio payload or any executable content. The original note-only CLI (no flag), JSON format and palette command are unchanged, with their own inspection and record identity domain. The complete combined audit refuses more than 10,000 combined records or the existing 32 MiB complete report limit rather than emitting a partial audit. No author or semantic correctness claim.

The native and offline pages independently cap each flagged queue at 120, retain rare causes, show complete overlapping counts, omitted flags, and separate local-vs-global scope. Both native commands bind the exact two local saved files and refuse changed/dirty/ambiguous inputs. Source navigation is offered only to verified mapped displayed row of the corresponding note or SVG kind, never a client-supplied path or offset. **Save complete explanation inspection** exclusively creates a new JSON via native picker, with exact original snapshot/digest rechecks before and after writing. No source/companion edits or human review decisions. The offline CLI emits to stdout, never writes the originals; exit 0 is verified snapshot evidence, not approval. Reopen/re-run after an original changes.


### Typed raster and audio capture and current v2 inspection

New authorized SIP typed PNG, PCM WAV (including larger staged PCM WAV) use distinct png/wav capture kinds within the same versioned whole/local evidence grammar. Their exact inert native markup is independently verified by strict closed canonical recognizers. Source hash and payload identity/hash are independent, and any uniquely mapped indexed insertion also has the local-neighbourhood binding. Existing unmarked images/audio are included as unknown in the current v2 combined inspector, not retrospectively marked. The current saved-file command --explanations and native Inspect Captured Explanations include separate note and media queues, per-kind counts, exact kind/ordinal guarded navigation, literal label preview and complete exact JSON report; absent declaration is not a flagged error. No image or audio content is rendered/executed in the audit. Native desktop testing pending. Existing visual diff/merge SVG/styled queue scope and their complete audit summary remain as documented until explicit expansion.

### Image/audio evidence in two-way and three-way review

Visual Diff original branches, Visual Merge original branches and verified selected output now display a separate image/audio advisory queue (same bounded round-robin inspection cap) and retain the older SVG/styled queue unchanged. Whole-source/local neighborhood and exact canonical payload observations for typed PNG/WAV are already in the existing per-record fingerprint bindings. Complete comparison and merge audit JSON adds the derived allMediaContextSummary (SVG/image/audio aggregate and exact per-kind counts), alongside the original SVG-only mediaContextSummary, note-only summary, and exact evidence/decision templates. No change to existing checklist format or decision binding keys. Derived summary is not independent review authority; recompute from exact originals. Unmarked legacy media unknown, never considered reviewed or wrong solely because no capture. Original branch context before/after selection shows separate raster/audio summary; rare flagged payloads are prioritized without conflating source changes with annotation changes. Original-source navigation from a displayed image/audio record uses the same guarded side and exact ordinal/source offset proof. Selected merge output retains exact rich payloads and source bytes. No media is played by the review UI; PNG static previews remain bounded and safe. Actual host/VM and real file audit tests verify applicable logic; native graphical verification remains pending.
